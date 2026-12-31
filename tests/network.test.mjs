import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { createNetworkEngine } = require('../electron/network.cjs');
const routesLib = require('../electron/lib/routes.cjs');

const ALL_ROUTES = routesLib.BUILTIN_ROUTES.map((r) => ({ ...r, enabled: true }));

function jsonResponse(obj, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...extraHeaders } });
}
function textResponse(text, status = 200, contentType = 'text/plain; charset=utf-8', extraHeaders = {}) {
  return new Response(text, { status, headers: { 'content-type': contentType, ...extraHeaders } });
}
function htmlRateLimited(resetAt) {
  return new Response('{"message":"API rate limit exceeded"}', {
    status: 403,
    headers: { 'content-type': 'application/json', 'x-ratelimit-limit': '60', 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(resetAt / 1000)) },
  });
}
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeEngine(fetchImpl, config = {}, extra = {}) {
  const events = [];
  const engine = createNetworkEngine({
    fetchImpl,
    getConfig: () => ({
      routes: config.routes || ALL_ROUTES,
      token: config.token || null,
      routeMode: config.routeMode || 'auto',
      manualRoute: config.manualRoute || null,
      ...config,
    }),
    cacheDir: extra.cacheDir || null,
    emit: (channel, payload) => events.push({ channel, payload }),
    now: extra.now,
  });
  return { engine, events };
}

test('direct 403 rate limit falls back to mirror API and returns data with route meta', async () => {
  const resetAt = Date.now() + 30 * 60 * 1000;
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url.startsWith('https://api.github.com/')) return htmlRateLimited(resetAt);
    if (url === 'https://gh-proxy.com/https://api.github.com/repos/electron/electron') {
      return jsonResponse({ full_name: 'electron/electron', stargazers_count: 123 }, 200, { 'content-type': 'application/json' });
    }
    throw new Error('unexpected ' + url);
  };
  const { engine, events } = makeEngine(fetchImpl);
  const res = await engine.fetchResource('api', { path: '/repos/electron/electron' }, { fresh: true });
  const body = JSON.parse(res.buffer.toString('utf8'));
  assert.equal(body.full_name, 'electron/electron');
  assert.equal(res.meta.routeId, 'ghproxy');
  assert.equal(calls[0], 'https://api.github.com/repos/electron/electron');
  assert.equal(calls[1], 'https://gh-proxy.com/https://api.github.com/repos/electron/electron');
  // Authorization must never be sent to the mirror even when a token exists
  const authLog = [];
  const engine2 = makeEngine(async (url, init) => {
    authLog.push({ url, auth: init.headers.Authorization || null });
    if (url.startsWith('https://api.github.com/')) return htmlRateLimited(resetAt);
    return jsonResponse({ ok: true });
  }, { token: 'ghp_secret_token_value' }).engine;
  await engine2.fetchResource('api', { path: '/repos/a/b' }, { fresh: true });
  assert.equal(authLog[0].auth, 'Bearer ghp_secret_token_value');
  assert.equal(authLog[1].auth, null);
  // quota event was emitted for the direct limit
  assert.ok(events.some((e) => e.channel === 'quota' && e.payload.limited === true));
});

test('all routes rate-limited produces RATE_LIMITED with reset info and attempt detail', async () => {
  const resetAt = Math.ceil((Date.now() + 25 * 60 * 1000) / 1000) * 1000;
  const fetchImpl = async () => htmlRateLimited(resetAt);
  const { engine } = makeEngine(fetchImpl);
  await assert.rejects(
    () => engine.fetchResource('api', { path: '/search/repositories?q=x' }, { fresh: true }),
    (err) => {
      assert.equal(err.ghError.code, 'RATE_LIMITED');
      assert.equal(err.ghError.rateLimit.resetAt, resetAt);
      assert.match(err.ghError.message, /重置/);
      assert.equal(err.ghError.attempts.length, 2);
      assert.ok(err.ghError.attempts.every((a) => a.code === 'RATE_LIMITED'));
      return true;
    },
  );
});

test('direct 404 is authoritative: no mirror fallback, NOT_FOUND surfaced', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    return jsonResponse({ message: 'Not Found' }, 404);
  };
  const { engine } = makeEngine(fetchImpl);
  await assert.rejects(
    () => engine.fetchResource('api', { path: '/repos/nope/nope' }, { fresh: true }),
    (err) => err.ghError.code === 'NOT_FOUND' && /私有/.test(err.ghError.hint),
  );
  assert.equal(calls.length, 1);
});

test('mirror 403 (non-authoritative) triggers fallback to the next route', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url.startsWith('https://api.github.com/')) return htmlRateLimited(Date.now() + 600000);
    if (url.startsWith('https://gh-proxy.com/')) return textResponse('forbidden', 403);
    return jsonResponse({ name: 'fallback-ok' });
  };
  const { engine } = makeEngine(fetchImpl, {
    routes: [...ALL_ROUTES, { id: 'custom-c', name: 'Custom C', kind: 'proxy', base: 'https://mirror-c.example.com', enabled: true, custom: true, api: true }],
  });
  const res = await engine.fetchResource('api', { path: '/repos/a/b' }, { fresh: true });
  assert.equal(JSON.parse(res.buffer.toString()).name, 'fallback-ok');
  assert.equal(res.meta.routeId, 'custom-c');
  assert.equal(calls.length, 3);
});

test('raw file race falls back when direct times out, returning mirror content', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push(url);
    if (url.startsWith('https://raw.githubusercontent.com/')) {
      // Simulate the blocked direct route: hangs until aborted.
      await new Promise((resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      });
    }
    if (url.startsWith('https://gh-proxy.com/')) {
      return textResponse('# Hello from mirror', 200, 'text/plain');
    }
    return textResponse('slow', 200);
  };
  const { engine } = makeEngine(fetchImpl);
  const started = Date.now();
  const res = await engine.fetchResource('raw', { owner: 'a', repo: 'b', ref: 'main', path: 'README.md' }, { fresh: true });
  const took = Date.now() - started;
  assert.equal(res.buffer.toString(), '# Hello from mirror');
  assert.equal(res.meta.routeId, 'ghproxy');
  assert.ok(took < 3000, `race should resolve quickly, took ${took}ms`);
});

test('race rejects with TIMEOUT when every route hangs', async () => {
  const fetchImpl = async (_url, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' })));
  });
  const { engine } = makeEngine(fetchImpl);
  await assert.rejects(
    () => engine.fetchResource('raw', { owner: 'a', repo: 'b', ref: 'main', path: 'x.txt' }, { fresh: true, timeoutMs: 150, overallTimeoutMs: 1500 }),
    (err) => err.ghError.code === 'TIMEOUT' && err.ghError.attempts.length >= 2,
  );
});

test('cache serves snapshots instantly, dedupes concurrent requests, and refreshes in background', async () => {
  let hits = 0;
  let version = 1;
  const fetchImpl = async () => {
    hits += 1;
    await delay(15);
    return jsonResponse({ version: version++ });
  };
  let clock = 1_000_000;
  const { engine, events } = makeEngine(fetchImpl, {}, { now: () => clock });
  const target = { path: '/repos/a/b' };
  const [a, b] = await Promise.all([
    engine.fetchResource('api', target, { fresh: true }),
    engine.fetchResource('api', target, { fresh: true }),
  ]);
  assert.equal(hits, 1);
  assert.equal(JSON.parse(a.buffer.toString()).version, 1);
  assert.equal(JSON.parse(b.buffer.toString()).version, 1);

  // Fresh within TTL: served from cache
  clock += 10_000;
  const c = await engine.fetchResource('api', target);
  assert.equal(c.fromCache, true);
  assert.equal(c.stale, false);
  assert.equal(hits, 1);

  // Stale: immediate snapshot + background refresh event
  clock += 10 * 60 * 1000;
  const d = await engine.fetchResource('api', target);
  assert.equal(d.fromCache, true);
  assert.equal(d.stale, true);
  assert.equal(JSON.parse(d.buffer.toString()).version, 1);
  await delay(60);
  assert.equal(hits, 2);
  assert.ok(events.some((e) => e.channel === 'cache:updated' && e.payload.cacheKey === 'api:/repos/a/b'));

  const e2 = await engine.fetchResource('api', target);
  assert.equal(e2.fromCache, true);
  assert.equal(e2.stale, false);
  assert.equal(JSON.parse(e2.buffer.toString()).version, 2);
});

test('conditional revalidation: direct 304 reuses snapshot without consuming quota', async () => {
  let calls = [];
  let clock = 5_000_000;
  const fetchImpl = async (url, init) => {
    calls.push({ url, inm: init.headers['If-None-Match'] || null });
    if (calls.length === 1) {
      return jsonResponse({ id: 1, name: 'repo' }, 200, {
        etag: 'W/"abc123"',
        'x-ratelimit-limit': '5000',
        'x-ratelimit-remaining': '4999',
        'x-ratelimit-reset': String(Math.floor((clock + 3600000) / 1000)),
      });
    }
    if (init.headers['If-None-Match'] === 'W/"abc123"') {
      return new Response(null, { status: 304, headers: { 'x-ratelimit-remaining': '4999' } });
    }
    return jsonResponse({ id: 1, name: 'repo-v2' });
  };
  const { engine } = makeEngine(fetchImpl, { token: 'ghp_aaaaaaaaaaaaaaaaaaaaaaaa' }, { now: () => clock });
  const target = { path: '/repos/a/b' };
  const first = await engine.fetchResource('api', target, { fresh: true });
  assert.equal(first.meta.etag, 'W/"abc123"');
  clock += 3000;
  const second = await engine.fetchResource('api', target, { fresh: true });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].inm, 'W/"abc123"');
  assert.equal(calls[1].url, 'https://api.github.com/repos/a/b');
  assert.equal(second.fromCache, true);
  assert.equal(second.revalidated, true);
  assert.equal(JSON.parse(second.buffer.toString()).name, 'repo');
});

test('validateResult rejects HTML error pages on API routes instead of returning garbage', async () => {
  const { engine: e1 } = makeEngine(async () => textResponse('<html>blocked by mirror</html>', 200, 'text/html'), {
    token: 'ghp_bbbbbbbbbbbbbbbbbbbbbbbb',
  });
  await assert.rejects(
    () => e1.fetchResource('api', { path: '/repos/a/b' }, { fresh: true, sequential: true }),
    (err) => err.ghError.code === 'INVALID_RESPONSE'
      && err.ghError.attempts.some((a) => a.routeId === 'direct' && a.code === 'INVALID_RESPONSE')
      && err.ghError.attempts.some((a) => a.routeId === 'ghproxy' && a.code === 'INVALID_RESPONSE'),
  );
});

test('anonymous API: once direct fails or is rate-limited, mirror API is tried first', async () => {
  const calls = [];
  const resetAt = Date.now() + 30 * 60 * 1000;
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url.startsWith('https://api.github.com/')) return htmlRateLimited(resetAt);
    return jsonResponse({ items: [], total_count: 0 });
  };
  const { engine } = makeEngine(fetchImpl);
  const first = await engine.fetchResource('api', { path: '/search/repositories?q=a' }, { fresh: true });
  assert.equal(first.meta.routeId, 'ghproxy');
  assert.equal(calls.length, 2);
  calls.length = 0;
  const second = await engine.fetchResource('api', { path: '/search/repositories?q=b' }, { fresh: true });
  assert.equal(second.meta.routeId, 'ghproxy');
  // Direct was quota-limited, so the second call should go straight to the mirror.
  assert.deepEqual(calls, ['https://gh-proxy.com/https://api.github.com/search/repositories?q=b']);
});

test('manual route mode prefers the locked route but still falls back', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url.startsWith('https://ghproxy.net/')) return textResponse('file', 200);
    return textResponse('from other', 200);
  };
  const { engine } = makeEngine(fetchImpl, { routeMode: 'manual', manualRoute: 'ghproxy2' });
  const res = await engine.fetchResource('raw', { owner: 'a', repo: 'b', ref: 'main', path: 'f.txt' }, { fresh: true, sequential: true });
  assert.equal(res.buffer.toString(), 'file');
  assert.equal(calls[0], 'https://ghproxy.net/https://raw.githubusercontent.com/a/b/main/f.txt');
});

test('ALL routes unreachable yields NETWORK / OFFLINE codes with friendly error', async () => {
  const fetchImpl = async () => {
    throw new Error('net::ERR_INTERNET_DISCONNECTED');
  };
  const { engine } = makeEngine(fetchImpl);
  await assert.rejects(
    () => engine.fetchResource('api', { path: '/repos/a/b' }, { fresh: true }),
    (err) => {
      assert.equal(err.ghError.code, 'OFFLINE');
      assert.equal(err.ghError.attempts.length, 2);
      assert.match(err.ghError.hint, /Wi-Fi/);
      return true;
    },
  );
});

test('avatar: caches data URL to disk, serves from disk when network fails', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-avatar-'));
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5]);
  let fail = false;
  const fetchImpl = async (url) => {
    if (fail) throw new Error('net::ERR_CONNECTION_RESET');
    if (url.startsWith('https://gh-proxy.com/')) return new Response(pngBytes, { status: 200, headers: { 'content-type': 'image/png' } });
    return new Response('<html>not image</html>', { status: 200, headers: { 'content-type': 'text/html' } });
  };
  const { engine: e1 } = makeEngine(fetchImpl, {}, { cacheDir: dir });
  const first = await e1.getAvatar(123, 'octocat');
  assert.equal(first.ok, true);
  assert.equal(first.cached, false);
  assert.ok(first.dataUrl.startsWith('data:image/png;base64,'));
  // New engine instance (fresh memory cache, same disk cache) with network failure
  fail = true;
  const { engine: e2 } = makeEngine(fetchImpl, {}, { cacheDir: dir });
  const disk = await e2.getAvatar(123, 'octocat');
  assert.equal(disk.ok, true);
  assert.equal(disk.source, 'disk');
  assert.equal(disk.dataUrl, first.dataUrl);
});

test('download: streams to disk, rejects truncated transfers, and cleans up temp files', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-dl-'));
  const content = Buffer.alloc(64 * 1024, 7);
  let mode = 'truncated';
  const fetchImpl = async (url) => {
    if (mode === 'truncated') {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(content.subarray(0, 1000)));
          controller.close();
        },
      });
      return new Response(stream, { status: 200, headers: { 'content-length': String(content.length), 'content-type': 'application/octet-stream' } });
    }
    if (mode === 'good') {
      if (url.startsWith('https://gh-proxy.com/')) {
        return new Response(content, { status: 200, headers: { 'content-length': String(content.length), 'content-type': 'application/octet-stream' } });
      }
      return new Response('rate limited', { status: 403, headers: { 'x-ratelimit-remaining': '0' } });
    }
    return new Response('nope', { status: 404 });
  };
  const { engine } = makeEngine(fetchImpl);
  const dest = path.join(dir, 'release.zip');
  // First route truncated, second route returns 403 -> fails after trying all routes, no files left
  await assert.rejects(
    () => engine.download({ owner: 'a', repo: 'b', tag: 'v1', file: 'release.zip', destPath: dest }),
    (err) => ['RATE_LIMITED', 'NETWORK', 'FORBIDDEN'].includes(err.ghError.code),
  );
  assert.equal(fs.existsSync(dest), false);
  assert.equal(fs.existsSync(`${dest}.part`), false);

  mode = 'good';
  const progress = [];
  const res = await engine.download({ owner: 'a', repo: 'b', tag: 'v1', file: 'release.zip', destPath: dest, onProgress: (p) => progress.push(p) });
  assert.equal(res.ok, true);
  assert.equal(res.routeId, 'ghproxy');
  assert.equal(fs.statSync(dest).size, content.length);
  assert.ok(progress.length >= 1);
});

test('cancel aborts an in-flight request and reports CANCELLED / cancelled', async () => {
  const fetchImpl = async (_url, init) => {
    await new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    });
  };
  const { engine } = makeEngine(fetchImpl);
  const p = engine.request('req-1', 'api', { path: '/repos/a/b' }, { fresh: true });
  await delay(40);
  const cancelled = engine.cancel('req-1');
  assert.equal(cancelled, true);
  await assert.rejects(() => p, (err) => err.code === 'CANCELLED');
  assert.equal(engine.cancel('not-active'), false);
});
