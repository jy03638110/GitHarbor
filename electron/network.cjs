'use strict';

/**
 * GitHarbor network engine (main process).
 *
 * - Route planning + ordered failover with short per-route timeouts
 * - Staggered parallel race for latency-sensitive reads (raw files, avatars)
 * - In-memory snapshot cache with single-flight dedupe and background refresh
 * - Avatar memory cache + on-disk offline fallback
 * - Conditional requests (ETag) on the official direct route
 * - Route health benchmarking, typed errors for every failure path
 * - Streamed downloads with automatic route failover
 */

const fs = require('fs');
const path = require('path');
const { Readable, Transform } = require('stream');
const { pipeline } = require('stream/promises');

const errors = require('./lib/errors.cjs');
const routesLib = require('./lib/routes.cjs');

/** Authoritative failures: retrying on another route cannot change the outcome. */
const AUTHORITATIVE_CODES = new Set(['NOT_FOUND', 'UNAUTHORIZED', 'UNAVAILABLE']);

const AVATAR_MAX_BYTES = 512 * 1024;
const RAW_MAX_BYTES = 1.5 * 1024 * 1024;
const WEB_MAX_BYTES = 2 * 1024 * 1024;
const API_MAX_BYTES = 16 * 1024 * 1024;

class NoActiveRequestError extends Error {
  constructor() {
    super('cancelled');
    this.code = 'CANCELLED';
  }
}

class HttpStatusError extends Error {
  constructor(status, headers, bodyText, direct) {
    super(`HTTP ${status}`);
    this.http = true;
    this.status = status;
    this.headers = headers || null;
    this.info = errors.classifyHttpError({ status, headers: this.headers, bodyText: bodyText || '', direct });
  }
}

function isGithubJsonError(info) {
  return Boolean(info && (info.code === 'NOT_FOUND' || info.code === 'UNAUTHORIZED' || info.code === 'UNAVAILABLE' || info.code === 'REQUEST_FAILED' || info.code === 'FORBIDDEN'));
}

/** Carry a pre-classified failure from validation helpers. */
function preError(code, detail) {
  return Object.assign(new Error(detail || code), { preError: { code, detail: detail || '' } });
}

function describeAttempt(route, outcome) {
  return {
    routeId: route.id,
    routeName: route.name,
    ok: Boolean(outcome.ok),
    code: outcome.code || null,
    status: outcome.status || null,
    ms: outcome.ms,
    detail: outcome.detail || '',
  };
}

/** Choose the most informative error code across failed attempts. */
function pickFinalCode(attempts, lastError) {
  const failed = attempts.filter((a) => !a.ok);
  const codes = failed.map((a) => a.code);
  if (!codes.length) return 'UNKNOWN';
  const uniq = [...new Set(codes)];
  if (uniq.length === 1) return uniq[0];

  // Authoritative field-level errors from GitHub itself outrank route noise.
  const authoritativeLatest = failed.slice().reverse().find((a) => ['REQUEST_FAILED', 'NOT_FOUND', 'UNAUTHORIZED', 'UNAVAILABLE', 'FORBIDDEN'].includes(a.code) && (a.status === 400 || a.status === 422 || a.status === 401 || a.status === 404 || a.status === 451));
  if (authoritativeLatest && authoritativeLatest.code === 'REQUEST_FAILED') return 'REQUEST_FAILED';
  if (uniq.every((c) => c === 'RATE_LIMITED' || c === 'FORBIDDEN')) return 'RATE_LIMITED';
  if (uniq.every((c) => c === 'TIMEOUT' || c === 'NETWORK' || c === 'OFFLINE' || c === 'FORBIDDEN')) {
    if (uniq.includes('OFFLINE') && !uniq.includes('TIMEOUT') && !uniq.includes('NETWORK')) return 'OFFLINE';
    if (uniq.includes('TIMEOUT') && !uniq.includes('NETWORK') && !uniq.includes('OFFLINE')) return 'TIMEOUT';
    return 'NETWORK';
  }
  if (uniq.every((c) => c === 'SERVER_ERROR' || c === 'FORBIDDEN')) return 'SERVER_ERROR';
  if (uniq.every((c) => c === 'INVALID_RESPONSE' || c === 'FORBIDDEN')) return 'INVALID_RESPONSE';
  if (uniq.every((c) => c === 'TOO_LARGE')) return 'TOO_LARGE';
  if (uniq.includes('RATE_LIMITED')) return 'RATE_LIMITED';
  if (uniq.includes('TIMEOUT')) return 'TIMEOUT';
  if (uniq.includes('NETWORK')) return 'NETWORK';
  if (uniq.includes('SERVER_ERROR')) return 'SERVER_ERROR';
  if (uniq.includes('INVALID_RESPONSE')) return 'INVALID_RESPONSE';
  return lastError && lastError.code ? lastError.code : codes[codes.length - 1];
}

function createNetworkEngine(options) {
  const getConfig = options.getConfig; // () => { routes, token, routeMode, manualRoute }
  const cacheDir = options.cacheDir || null;
  const emit = options.emit || (() => {});
  const now = options.now || (() => Date.now());
  let netFetch = options.fetchImpl;

  // ---------------------------------------------------------------- state
  const cache = new Map(); // key -> { buffer, headers, meta }
  const MAX_CACHE_ENTRIES = 160;
  const STALE_MS = 2 * 60 * 1000;

  const avatarCache = new Map(); // key -> { ts, payload }
  const AVATAR_TTL = 30 * 60 * 1000;
  const AVATAR_MEMORY_LIMIT = 240;

  const inflight = new Map(); // flightKey -> Promise
  const activeRequests = new Map(); // requestId -> AbortController
  const bgRefreshed = new Map(); // stampKey -> ts

  const routeStats = new Map(); // routeId -> { ms, ok, ts, code }
  const latencyHistory = new Map(); // routeId -> number[]
  let quota = null; // { limited, remaining, limit, resetAt, routeId, ts }
  let lastGood = null; // { routeId, routeName, ms, ts, kind }

  // ------------------------------------------------------------- helpers
  function currentRoutes() {
    const cfg = getConfig() || {};
    return routesLib.resolveRoutes({ routes: cfg.routes || routesLib.BUILTIN_ROUTES });
  }

  function abortSignal(ms) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    if (timer.unref) timer.unref();
    return { ctrl, clear: () => clearTimeout(timer) };
  }

  function recordRoute(id, ok, ms, code) {
    const prev = routeStats.get(id);
    routeStats.set(id, { ms, ok, ts: now(), code: code || null });
    if (ok) {
      const arr = latencyHistory.get(id) || [];
      arr.push(ms);
      if (arr.length > 8) arr.shift();
      latencyHistory.set(id, arr);
    }
    if (!prev || prev.ok !== ok || (ok && code)) {
      emit('route:status', { routeId: id, ok, ms, code: code || null, ts: now() });
    }
  }

  function avgLatency(route) {
    const hist = (latencyHistory.get(route.id) || []).slice(-3);
    if (hist.length) return hist.reduce((a, b) => a + b, 0) / hist.length;
    return route.kind === 'direct' ? 850 : 1100;
  }

  /**
   * Order candidate routes for a request kind.
   * - manual mode: locked route first, then remaining routes as fallback
   * - auto: health + latency ordering; anonymous API drops direct behind mirrors
   *   once direct has failed recently, while a configured Token always prefers direct
   */
  function orderRoutes(kind, target = {}) {
    const cfg = getConfig() || {};
    const all = currentRoutes();
    const eligible = routesLib.eligibleRoutes(all, kind, target);
    const directRoute = all.find((r) => r.kind === 'direct');
    const nowTs = now();
    const directStat = routeStats.get('direct');
    const directLimited = Boolean(quota && quota.limited && quota.resetAt > nowTs);
    // Direct only serves the resources it natively supports (api / raw / web / asset).
    const directSupports = directRoute && ['api', 'raw', 'web', 'asset'].includes(kind);
    // Auto ordering score for mirror routes: health + latency.
    const scored = [...eligible].sort((a, b) => {
      const sa = routeStats.get(a.id);
      const sb = routeStats.get(b.id);
      const va = avgLatency(a) + (sa && sa.ok === false && nowTs - sa.ts < 120000 ? 6000 : 0);
      const vb = avgLatency(b) + (sb && sb.ok === false && nowTs - sb.ts < 120000 ? 6000 : 0);
      return va - vb;
    });
    let ordered;
    if (cfg.routeMode === 'manual' && cfg.manualRoute) {
      const locked = scored.filter((r) => r.id === cfg.manualRoute);
      ordered = [...locked, ...scored.filter((r) => r.id !== cfg.manualRoute)];
      // Manual lock on a mirror: still allow direct as the last resort for supported kinds.
      if (directSupports) ordered.push(directRoute);
      return ordered;
    }
    if (!directSupports) return scored;
    if (cfg.token) return [directRoute, ...scored];
    if (directLimited) return [...scored, directRoute];
    const failedRecently = Boolean(directStat && directStat.ok === false && nowTs - directStat.ts < 10 * 60 * 1000);
    if (failedRecently) return [...scored, directRoute];
    // Default: try direct first (fast native API in healthy networks); all other
    // resources fall back to mirrors when direct hangs or gets blocked.
    return [directRoute, ...scored];
  }

  async function readLimited(res, maxBytes) {
    const len = Number(res.headers.get('content-length'));
    if (Number.isFinite(len) && len > maxBytes) throw preError('TOO_LARGE', `content-length=${len}`);
    const chunks = [];
    let total = 0;
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.byteLength;
        if (total > maxBytes) {
          try { await reader.cancel(); } catch { /* ignore */ }
          throw preError('TOO_LARGE', `body exceeds ${maxBytes} bytes`);
        }
        chunks.push(Buffer.from(value));
      }
      return Buffer.concat(chunks);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > maxBytes) throw preError('TOO_LARGE', `body exceeds ${maxBytes} bytes`);
    return buf;
  }

  /** Single HTTP attempt on one route. Returns {status, headers, buffer} or throws typed error. */
  async function attempt(kind, target, route, opts = {}) {
    const url = routesLib.buildUpstreamUrl({ kind, ...target }, route);
    if (!url) throw preError('NETWORK', 'route does not support this resource');

    const cfg = getConfig() || {};
    const defaultMax = kind === 'avatar' ? AVATAR_MAX_BYTES : kind === 'raw' ? RAW_MAX_BYTES : kind === 'web' ? WEB_MAX_BYTES : kind === 'api' ? API_MAX_BYTES : 1024;
    const maxBytes = opts.maxBytes || defaultMax;
    const hasToken = Boolean(cfg.token && route.kind === 'direct');
    const defaultTimeout = kind === 'avatar' ? 5500 : kind === 'api' ? (hasToken ? 9000 : 5000) : 8000;
    const timeoutMs = opts.timeoutMs || defaultTimeout;

    const headers = routesLib.buildHeaders(kind, route, {
      token: kind === 'api' ? cfg.token : null,
      ifNoneMatch: route.kind === 'direct' && opts.etag ? opts.etag : undefined,
    });
    const { ctrl, clear } = abortSignal(timeoutMs);
    const outer = opts.signal || null;
    const onOuterAbort = () => ctrl.abort();
    if (outer) {
      if (outer.aborted) {
        clear();
        throw new NoActiveRequestError();
      }
      outer.addEventListener('abort', onOuterAbort, { once: true });
    }
    const detach = () => {
      clear();
      if (outer) outer.removeEventListener('abort', onOuterAbort);
    };

    let res;
    try {
      res = await netFetch(url, { method: opts.method || 'GET', headers, signal: ctrl.signal, redirect: 'follow' });
    } catch (err) {
      detach();
      if (outer && outer.aborted) throw new NoActiveRequestError();
      const info = errors.classifyFetchError(err);
      throw preError(info.code, info.detail);
    }

    try {
      const direct = route.kind === 'direct';
      if (kind === 'api') {
        const rate = errors.parseRateHeaders(res.headers);
        if (direct && rate) {
          const limited = rate.remaining === 0;
          quota = {
            limited,
            remaining: rate.remaining,
            limit: rate.limit,
            resetAt: rate.resetAt || (limited ? now() + 15 * 60 * 1000 : null),
            routeId: 'direct',
            ts: now(),
          };
          emit('quota', { ...quota });
        }
        if (direct && res.ok && !rate) {
          // Direct answered successfully without rate headers; clear any stale limit flag.
          if (quota && quota.limited) {
            quota = { ...quota, limited: false, resetAt: null, ts: now() };
            emit('quota', { ...quota });
          }
        }
      }
      if (res.status === 304 && opts.etag) {
        detach();
        return { status: 304, headers: res.headers, buffer: Buffer.alloc(0), url, route };
      }
      if (!res.ok) {
        let text = '';
        try {
          if (res.body && typeof res.body.getReader === 'function') {
            const reader = res.body.getReader();
            const first = await reader.read();
            text = first.value ? Buffer.from(first.value).subarray(0, 2000).toString('utf8') : '';
            await reader.cancel().catch(() => {});
          } else {
            text = (await res.text()).slice(0, 2000);
          }
        } catch { /* keep empty body */ }
        // Undici / Node fetch based tests expose headers via Headers#get; Electron does too.
        throw new HttpStatusError(res.status, res.headers, text, direct);
      }
      const buffer = opts.method === 'HEAD' ? Buffer.alloc(0) : await readLimited(res, maxBytes);
      detach();
      return { status: res.status, headers: res.headers, buffer, url, route };
    } catch (err) {
      detach();
      if (err instanceof HttpStatusError) throw err;
      if (outer && outer.aborted) throw new NoActiveRequestError();
      if (err && err.preError) throw err;
      const info = errors.classifyFetchError(err);
      throw preError(info.code, info.detail || err.message);
    }
  }

  function validateResult(kind, result) {
    const { buffer, headers } = result;
    if (kind === 'api') {
      const ct = (headers.get('content-type') || '').toLowerCase();
      if (!ct.includes('json')) {
        const preview = buffer.subarray(0, 300).toString('utf8').trim();
        if (!preview.startsWith('{') && !preview.startsWith('[')) {
          throw preError('INVALID_RESPONSE', `content-type=${ct || 'unknown'}`);
        }
      }
    }
    if (kind === 'avatar') {
      if (!buffer || buffer.length === 0) throw preError('INVALID_RESPONSE', 'empty image payload');
      const ct = (headers.get('content-type') || '').toLowerCase();
      if (!ct.startsWith('image/')) {
        const b = buffer;
        const isPng = b.length > 8 && b[0] === 0x89 && b[1] === 0x50;
        const isJpg = b.length > 3 && b[0] === 0xff && b[1] === 0xd8;
        const isWebp = b.length > 12 && b.subarray(0, 4).toString('ascii') === 'RIFF';
        const isGif = b.length > 6 && b.subarray(0, 3).toString('ascii') === 'GIF';
        const isSvg = b.subarray(0, 200).toString('utf8').trim().toLowerCase().includes('<svg');
        if (!isPng && !isJpg && !isWebp && !isGif && !isSvg) {
          throw preError('INVALID_RESPONSE', `content-type=${ct || 'unknown'}`);
        }
      }
    }
  }

  /** Build the final UI-ready error from failed attempts. */
  function finalizeError(attempts, lastError) {
    const cfg = getConfig() || {};
    if (!attempts.length) {
      const built = errors.buildError({
        code: 'NETWORK',
        attempts: [],
        context: { tokenConfigured: Boolean(cfg.token), now: now() },
        messageOverride: '没有已启用的访问线路，无法发起请求。',
        hintOverride: '请前往「线路与设置」启用至少一条线路，或让当前手动锁定的线路保持启用状态，然后重试。',
      });
      return Object.assign(new Error(built.message), { ghError: built });
    }
    const code = pickFinalCode(attempts, lastError);
    const resetAt = code === 'RATE_LIMITED'
      ? (lastError && lastError.rate && lastError.rate.resetAt) || (quota && quota.limited ? quota.resetAt : null)
      : null;
    const built = errors.buildError({
      code,
      attempts,
      status: lastError ? lastError.status : null,
      context: { tokenConfigured: Boolean(cfg.token), resetAt, now: now() },
    });
    const ghMsg = lastError && lastError.githubMessage ? String(lastError.githubMessage).trim() : '';
    if (code === 'REQUEST_FAILED' && ghMsg) {
      // Surface GitHub's own validation wording (e.g. "Validation Failed") with context.
      built.message = `GitHub 返回：${ghMsg}`;
    }
    return Object.assign(new Error(built.message), { ghError: built });
  }

  /** Ordered failover execution. */
  async function executeSequential(kind, target, opts = {}) {
    let candidates = opts.routes
      ? opts.routes
      : opts.routeId
        ? currentRoutes().filter((r) => r.id === opts.routeId)
        : orderRoutes(kind, target);
    if (opts.maxAttempts) candidates = candidates.slice(0, opts.maxAttempts);
    const attempts = [];
    let lastError = null;

    for (const route of candidates) {
      if (opts.signal && opts.signal.aborted) throw new NoActiveRequestError();
      const started = now();
      try {
        const res = await attempt(kind, target, route, opts);
        const elapsed = now() - started;
        if (res.status === 304 && opts.etag) {
          recordRoute(route.id, true, elapsed);
          attempts.push(describeAttempt(route, { ok: true, ms: elapsed, status: 304 }));
          return { notModified: true, ok: true, route, ms: elapsed, attempts };
        }
        validateResult(kind, res);
        recordRoute(route.id, true, elapsed);
        if (kind === 'api' && route.kind === 'direct' && quota && !quota.limited && typeof quota.remaining === 'number') {
          quota.remaining = Math.max(0, quota.remaining - 1);
        }
        lastGood = { routeId: route.id, routeName: route.name, ms: elapsed, ts: now(), kind };
        attempts.push(describeAttempt(route, { ok: true, ms: elapsed, status: res.status }));
        return { ok: true, route, buffer: res.buffer, headers: res.headers, ms: elapsed, attempts, status: res.status };
      } catch (err) {
        if (err instanceof NoActiveRequestError || (opts.signal && opts.signal.aborted)) throw new NoActiveRequestError();
        const elapsed = now() - started;
        const isHttp = err instanceof HttpStatusError;
        let code;
        let status = null;
        let detail = '';
        let authoritative = false;
        let rate = null;
        let githubMessage = '';
        if (isHttp) {
          code = err.info.code;
          status = err.status;
          authoritative = Boolean(err.info.authoritative);
          rate = err.info.rate || null;
          githubMessage = err.info.githubMessage || '';
          detail = [githubMessage, rate && rate.remaining === 0 ? `remaining=0${rate.resetAt ? `, reset=${new Date(rate.resetAt).toISOString()}` : ''}` : ''].filter(Boolean).join(' · ') || `HTTP ${err.status}`;
        } else if (err && err.preError) {
          code = err.preError.code;
          detail = err.preError.detail || '';
        } else {
          const info = errors.classifyFetchError(err);
          code = info.code;
          detail = info.detail || err.message || '';
        }
        recordRoute(route.id, false, elapsed, code);
        attempts.push(describeAttempt(route, { ok: false, code, status, ms: elapsed, detail }));
        lastError = { code, status, detail, authoritative, rate, githubMessage };
        if (authoritative && AUTHORITATIVE_CODES.has(code)) break;
        // A Forbidden from GitHub itself (direct) is authoritative for that resource.
        if (isHttp && code === 'FORBIDDEN' && authoritative) break;
      }
    }
    throw finalizeError(attempts, lastError);
  }

  /**
   * Staggered parallel race: the first valid response wins, the rest are aborted.
   * Keeps total time close to the fastest healthy route in both healthy and
   * restricted networks.
   */
  function executeRace(kind, target, opts = {}) {
    const cfg = getConfig() || {};
    let candidates = opts.routeId ? currentRoutes().filter((r) => r.id === opts.routeId) : orderRoutes(kind, target);
    if (opts.maxRoutes) candidates = candidates.slice(0, opts.maxRoutes);

    return new Promise((resolve, reject) => {
      if (!candidates.length) {
        reject(finalizeError([], null));
        return;
      }
      const startedAll = now();
      const controllers = [];
      const timers = [];
      const attempts = [];
      let settled = false;
      let pending = candidates.length;
      let lastError = null;
      let failTimer = null;

      const cleanup = () => {
        for (const c of controllers) {
          try { c.abort(); } catch { /* ignore */ }
        }
        for (const t of timers) clearTimeout(t);
        if (failTimer) clearTimeout(failTimer);
        if (opts.signal) opts.signal.removeEventListener('abort', onOuterAbort);
      };
      const finishResolve = (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      };
      const finishReject = (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };
      const onOuterAbort = () => finishReject(new NoActiveRequestError());
      if (opts.signal) {
        if (opts.signal.aborted) {
          reject(new NoActiveRequestError());
          return;
        }
        opts.signal.addEventListener('abort', onOuterAbort, { once: true });
      }

      const stagger = opts.staggerMs ?? 160;
      candidates.forEach((route, idx) => {
        const delay = idx === 0 ? 0 : stagger * idx;
        const timer = setTimeout(() => {
          if (settled) return;
          const started = now();
          const ctrl = new AbortController();
          controllers.push(ctrl);
          attempt(kind, target, route, { ...opts, signal: ctrl.signal })
            .then((res) => {
              const elapsed = now() - started;
              if (res.status === 304 && opts.etag) {
                recordRoute(route.id, true, elapsed);
                attempts.push(describeAttempt(route, { ok: true, ms: elapsed, status: 304 }));
                finishResolve({ notModified: true, ok: true, route, ms: elapsed, attempts });
                return;
              }
              validateResult(kind, res);
              recordRoute(route.id, true, elapsed);
              lastGood = { routeId: route.id, routeName: route.name, ms: elapsed, ts: now(), kind };
              attempts.push(describeAttempt(route, { ok: true, ms: elapsed, status: res.status }));
              finishResolve({ ok: true, route, buffer: res.buffer, headers: res.headers, ms: now() - startedAll, attempts });
            })
            .catch((err) => {
              if (settled) return;
              const elapsed = now() - started;
              if (err instanceof NoActiveRequestError) return; // losing racer, ignore
              const isHttp = err instanceof HttpStatusError;
              const code = isHttp ? err.info.code : err && err.preError ? err.preError.code : errors.classifyFetchError(err).code;
              const status = isHttp ? err.status : null;
              const detail = isHttp ? (err.info.githubMessage || `HTTP ${err.status}`) : err && err.preError ? err.preError.detail : err.message;
              const authoritative = isHttp ? Boolean(err.info.authoritative) : false;
              recordRoute(route.id, false, elapsed, code);
              attempts.push(describeAttempt(route, { ok: false, code, status, ms: elapsed, detail }));
              lastError = { code, status, detail, authoritative, rate: isHttp ? err.info.rate : null, githubMessage: isHttp ? err.info.githubMessage : '' };
              pending -= 1;
              if (authoritative && AUTHORITATIVE_CODES.has(code)) {
                // 404 / 401 / 451 are conclusive regardless of other racers.
                finishReject(finalizeError(attempts, lastError));
                return;
              }
              if (pending <= 0) finishReject(finalizeError(attempts, lastError));
            });
        }, delay);
        if (timer.unref) timer.unref();
        timers.push(timer);
      });

      failTimer = setTimeout(() => {
        finishReject(finalizeError(attempts, lastError || { code: 'TIMEOUT', status: null }));
      }, opts.overallTimeoutMs || 20000);
    });
  }

  // -------------------------------------------------------------- cache
  function getCached(key) {
    return cache.get(key) || null;
  }

  function setCached(key, entry) {
    if (cache.has(key)) cache.delete(key);
    cache.set(key, entry);
    while (cache.size > MAX_CACHE_ENTRIES) {
      const oldest = cache.keys().next().value;
      cache.delete(oldest);
    }
  }

  function snapshotMeta(result, kind) {
    return {
      routeId: result.route.id,
      routeName: result.route.name,
      ms: result.ms,
      ts: now(),
      kind,
      etag: result.headers && result.headers.get ? result.headers.get('etag') : null,
    };
  }

  function collectHeaders(headers) {
    const out = {};
    if (!headers || !headers.get) return out;
    for (const h of ['content-type', 'etag', 'last-modified', 'x-ratelimit-remaining', 'x-ratelimit-limit', 'x-ratelimit-reset', 'link', 'content-length']) {
      const v = headers.get(h);
      if (v) out[h] = v;
    }
    return out;
  }

  /**
   * Unified cache-aware GET.
   *  - fresh: true        bypass snapshot and hit the network
   *  - background: false  never trigger background revalidation
   */
  async function fetchResource(kind, target, opts = {}) {
    const key = routesLib.cacheKeyFor(kind, target);
    const cached = key ? getCached(key) : null;
    const age = cached ? now() - cached.meta.ts : Infinity;
    const ttl = opts.ttlMs ?? STALE_MS;
    const isFresh = Boolean(cached && age < ttl);

    if (cached && !opts.fresh) {
      if (opts.background !== false && kind === 'api' && !isFresh) {
        refreshInBackground(kind, target, key, opts);
      }
      return {
        ok: true,
        fromCache: true,
        stale: !isFresh,
        buffer: cached.buffer,
        headers: cached.headers,
        meta: cached.meta,
      };
    }

    const flightKey = `${kind}:${key || 'anon'}`;
    if (key && inflight.has(flightKey)) return inflight.get(flightKey);

    const promise = (async () => {
      try {
        let res = null;
        const directOnly = currentRoutes().filter((r) => r.kind === 'direct');
        // Conditional revalidation for cached official API snapshots: a 304 costs 0 quota.
        if (cached && cached.meta && cached.meta.etag && cached.meta.routeId === 'direct' && kind === 'api' && opts.fresh && directOnly.length) {
          try {
            res = await executeSequential(kind, target, { ...opts, etag: cached.meta.etag, routes: directOnly });
            if (res.notModified) {
              const refreshedMeta = { ...cached.meta, ts: now() };
              setCached(key, { ...cached, meta: refreshedMeta });
              return { ok: true, fromCache: true, stale: false, revalidated: true, buffer: cached.buffer, headers: cached.headers, meta: refreshedMeta };
            }
          } catch (err) {
            const code = err && err.ghError ? err.ghError.code : null;
            if (code && AUTHORITATIVE_CODES.has(code)) throw err;
            res = null; // inconclusive revalidation: fall through to the regular path
          }
        }
        if (!res) {
          const useRace = !opts.sequential && !opts.forceSequential && (kind === 'raw' || kind === 'avatar' || (kind === 'api' && opts.race === true));
          res = useRace ? await executeRace(kind, target, opts) : await executeSequential(kind, target, opts);
        }
        const meta = snapshotMeta(res, kind);
        const headers = collectHeaders(res.headers);
        if (key) setCached(key, { buffer: res.buffer, headers, meta });
        return { ok: true, fromCache: false, stale: false, buffer: res.buffer, headers, meta, attempts: res.attempts };
      } finally {
        if (key) inflight.delete(flightKey);
      }
    })();
    if (key) inflight.set(flightKey, promise);
    return promise;
  }

  function refreshInBackground(kind, target, key, opts) {
    if (bgRefreshed.has(key) && now() - bgRefreshed.get(key) < 20000) return;
    bgRefreshed.set(key, now());
    fetchResource(kind, target, { ...opts, fresh: true, sequential: true })
      .then((res) => {
        if (res && res.meta) {
          emit('cache:updated', {
            kind,
            cacheKey: key,
            meta: res.meta,
            fromCache: Boolean(res.fromCache),
            revalidated: Boolean(res.revalidated),
          });
        }
      })
      .catch(() => { /* keep stale snapshot silently */ });
  }

  // ------------------------------------------------------------- public
  async function request(requestId, kind, target, opts = {}) {
    const controller = new AbortController();
    if (requestId) activeRequests.set(requestId, controller);
    try {
      const result = await fetchResource(kind, target, { ...opts, signal: controller.signal });
      const meta = result.meta ? { ...result.meta } : null;
      if (result.revalidated) meta.revalidated = true;
      return {
        ok: true,
        dataBase64: result.buffer.toString('base64'),
        contentType: (result.headers && result.headers['content-type']) || (meta && meta.headers && meta.headers['content-type']) || '',
        headers: result.headers || {},
        fromCache: Boolean(result.fromCache),
        stale: Boolean(result.stale),
        revalidated: Boolean(result.revalidated),
        meta,
      };
    } catch (err) {
      // A request cancelled by the renderer (view switch, reload) is not an
      // application error. Flag it explicitly so IPC reports `cancelled: true`.
      if (err instanceof NoActiveRequestError || controller.signal.aborted) {
        throw Object.assign(new Error('cancelled'), { code: 'CANCELLED' });
      }
      throw err;
    } finally {
      if (requestId) activeRequests.delete(requestId);
    }
  }

  function cancel(requestId) {
    const ctrl = activeRequests.get(requestId);
    if (ctrl) ctrl.abort();
    return Boolean(ctrl);
  }

  // ------------------------------------------------------------- avatars
  function avatarDiskPath(id, login) {
    if (!cacheDir) return null;
    const raw = login ? `login-${login}` : `id-${id}`;
    const safe = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
    return path.join(cacheDir, 'avatars', `${safe}.bin`);
  }

  function sniffImageContentType(buf) {
    if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50) return 'image/png';
    if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
    if (buf.length > 6 && buf.subarray(0, 3).toString('ascii') === 'GIF') return 'image/gif';
    if (buf.length > 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF') return 'image/webp';
    if (buf.subarray(0, 200).toString('utf8').trim().toLowerCase().includes('<svg')) return 'image/svg+xml';
    return 'image/png';
  }

  function avatarPayload(buf, source) {
    const ct = sniffImageContentType(buf);
    return { dataUrl: `data:${ct};base64,${buf.toString('base64')}`, source };
  }

  async function getAvatar(id, login) {
    const key = `id:${Number(id) || 0}:${login || ''}`;
    const hit = avatarCache.get(key);
    if (hit && now() - hit.ts < AVATAR_TTL) return { ok: true, cached: true, ...hit.payload };

    const disk = avatarDiskPath(id, login);
    let diskPayload = null;
    let diskFresh = false;
    if (disk && fs.existsSync(disk)) {
      try {
        const stat = fs.statSync(disk);
        const buf = fs.readFileSync(disk);
        if (buf.length > 0 && buf.length <= AVATAR_MAX_BYTES) {
          diskPayload = avatarPayload(buf, 'disk');
          diskFresh = now() - stat.mtimeMs < (AVATAR_TTL * 2) / 3;
        }
      } catch { /* ignore unreadable cache entry */ }
    }
    if (diskPayload && diskFresh) {
      avatarCache.set(key, { ts: now(), payload: diskPayload });
      return { ok: true, cached: true, ...diskPayload };
    }
    try {
      const res = await fetchResource('avatar', { kind: 'avatar', id, login }, { maxBytes: AVATAR_MAX_BYTES, ttlMs: AVATAR_TTL, background: false });
      const payload = avatarPayload(res.buffer, 'network');
      avatarCache.set(key, { ts: now(), payload });
      if (avatarCache.size > AVATAR_MEMORY_LIMIT) {
        avatarCache.delete(avatarCache.keys().next().value);
      }
      if (disk) {
        try {
          fs.mkdirSync(path.dirname(disk), { recursive: true });
          fs.writeFileSync(disk, res.buffer);
        } catch { /* best-effort */ }
      }
      return { ok: true, cached: false, ...payload };
    } catch (err) {
      if (diskPayload) {
        avatarCache.set(key, { ts: now(), payload: diskPayload });
        return { ok: true, cached: true, ...diskPayload };
      }
      return { ok: false, error: err && err.ghError ? err.ghError.code : 'NETWORK', dataUrl: null };
    }
  }

  // -------------------------------------------------------------- health
  async function probeRoute(route, timeoutMs = 5000) {
    const started = now();
    const isDirect = route.kind === 'direct';
    const target = isDirect
      ? { kind: 'api', path: '/rate_limit' }
      : { kind: 'raw', owner: 'github', repo: 'gitignore', ref: 'main', path: 'Node.gitignore' };
    const kind = isDirect ? 'api' : 'raw';
    try {
      const res = await attempt(kind, target, route, { timeoutMs, maxBytes: 48 * 1024 });
      if (kind === 'raw' && (!res.buffer || res.buffer.length < 32)) throw preError('INVALID_RESPONSE', 'empty probe response');
      if (kind === 'api') {
        const text = res.buffer.toString('utf8');
        if (!text.trim().startsWith('{')) throw preError('INVALID_RESPONSE', 'non-JSON probe response');
      }
      recordRoute(route.id, true, now() - started);
      return { routeId: route.id, ok: true, ms: now() - started };
    } catch (err) {
      const code = err instanceof HttpStatusError ? err.info.code : err && err.preError ? err.preError.code : 'NETWORK';
      recordRoute(route.id, false, now() - started, code);
      return { routeId: route.id, ok: false, ms: now() - started, code };
    }
  }

  async function benchmark() {
    const routes = currentRoutes();
    const results = await Promise.all(routes.map((r) => probeRoute(r, 5000)));
    return results.map((r) => {
      const def = routes.find((x) => x.id === r.routeId);
      return { ...r, name: def ? def.name : r.routeId, kind: def ? def.kind : 'proxy' };
    });
  }

  function snapshotStatus() {
    const routes = currentRoutes().map((r) => ({
      id: r.id,
      name: r.name,
      kind: r.kind,
      custom: Boolean(r.custom),
      stat: routeStats.get(r.id) || null,
    }));
    return {
      routes,
      quota: quota ? { ...quota } : null,
      lastGood,
    };
  }

  // ------------------------------------------------------------ downloads
  async function download({ owner, repo, tag, file, destPath, requestId, onProgress }) {
    const cfg = getConfig() || {};
    const routes = orderRoutes('asset', { owner, repo, tag, file }).filter((r) => r.kind === 'direct' || r.kind === 'proxy');
    const attempts = [];
    let lastError = null;
    let userController = null;
    if (requestId) {
      userController = new AbortController();
      activeRequests.set(requestId, userController);
    }
    try {
      for (const route of routes) {
        if (userController && userController.signal.aborted) break;
        const url = routesLib.buildUpstreamUrl({ kind: 'asset', owner, repo, tag, file }, route);
        if (!url) continue;
        const started = now();
        // No overall timeout on the body (large files); a connect/headers timeout guards the handshake.
        const { ctrl, clear } = abortSignal(30000);
        const onUserAbort = () => ctrl.abort();
        if (userController) userController.signal.addEventListener('abort', onUserAbort, { once: true });
        const tmpPath = `${destPath}.part`;
        try {
          const res = await netFetch(url, { method: 'GET', headers: routesLib.buildHeaders('asset', route), signal: ctrl.signal, redirect: 'follow' });
          if (!res.ok) {
            let text = '';
            try { text = (await res.text()).slice(0, 500); } catch { /* ignore */ }
            throw new HttpStatusError(res.status, res.headers, text, route.kind === 'direct');
          }
          clear();
          if (!res.body) throw preError('DOWNLOAD_FAILED', 'empty response body');
          fs.mkdirSync(path.dirname(destPath), { recursive: true });
          const total = Number(res.headers.get('content-length')) || 0;
          let received = 0;
          let lastEmit = 0;
          const counter = new Transform({
            transform(chunk, _enc, cb) {
              received += chunk.length;
              const t = now();
              if (onProgress && t - lastEmit > 120) {
                lastEmit = t;
                onProgress({ received, total, routeId: route.id, routeName: route.name });
              }
              cb(null, chunk);
            },
          });
          const fileStream = fs.createWriteStream(tmpPath);
          await pipeline(Readable.fromWeb(res.body), counter, fileStream);
          if (onProgress) onProgress({ received, total: total || received, routeId: route.id, routeName: route.name });
          if (received === 0) throw preError('DOWNLOAD_FAILED', 'server returned zero bytes');
          if (total > 0 && received !== total) {
            throw preError('NETWORK', `incomplete transfer ${received}/${total} bytes`);
          }
          fs.renameSync(tmpPath, destPath);
          if (userController) userController.signal.removeEventListener('abort', onUserAbort);
          const st = fs.statSync(destPath);
          recordRoute(route.id, true, now() - started);
          return { ok: true, path: destPath, size: st.size, routeId: route.id, routeName: route.name, attempts };
        } catch (err) {
          clear();
          if (userController) userController.signal.removeEventListener('abort', onUserAbort);
          try { fs.rmSync(tmpPath, { force: true }); } catch { /* ignore */ }
          if (userController && userController.signal.aborted) {
            const built = errors.buildError({
              code: 'REQUEST_FAILED', attempts, context: { tokenConfigured: Boolean(cfg.token), now: now() },
              messageOverride: '下载已取消。', hintOverride: '未完成的临时文件已清理，你可以随时重新下载。',
            });
            throw Object.assign(new Error(built.message), { ghError: built });
          }
          const isHttp = err instanceof HttpStatusError;
          const code = isHttp ? err.info.code : err && err.preError ? err.preError.code : errors.classifyFetchError(err).code;
          const detail = isHttp ? `HTTP ${err.status}` : err && err.preError ? err.preError.detail : err.message;
          recordRoute(route.id, false, now() - started, code);
          attempts.push(describeAttempt(route, { ok: false, code, status: isHttp ? err.status : null, ms: now() - started, detail }));
          lastError = { code, status: isHttp ? err.status : null, detail, authoritative: isHttp ? err.info.authoritative : false, rate: null, githubMessage: '' };
          if (isHttp && err.info.authoritative && (AUTHORITATIVE_CODES.has(code) || code === 'FORBIDDEN')) break;
        }
      }
      throw finalizeError(attempts, lastError || { code: 'NETWORK', status: null });
    } finally {
      if (requestId) activeRequests.delete(requestId);
    }
  }

  return {
    request,
    cancel,
    getAvatar,
    benchmark,
    probeRoute,
    download,
    snapshotStatus,
    fetchResource,
    _internals: {
      get cache() { return cache; },
      get routeStats() { return routeStats; },
      get inflight() { return inflight; },
      get quota() { return quota; },
      clearAll() {
        cache.clear();
        inflight.clear();
        avatarCache.clear();
        routeStats.clear();
        latencyHistory.clear();
        bgRefreshed.clear();
        quota = null;
        lastGood = null;
      },
      setNetFetch(fn) { netFetch = fn; },
      orderRoutes,
      STALE_MS,
    },
  };
}

module.exports = { createNetworkEngine, NoActiveRequestError };
