import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const errors = require('../electron/lib/errors.cjs');

function headers(obj) {
  return new Headers(obj);
}

test('classifyHttpError: 404 is authoritative NOT_FOUND', () => {
  const info = errors.classifyHttpError({
    status: 404,
    headers: headers({}),
    bodyText: JSON.stringify({ message: 'Not Found' }),
    direct: true,
  });
  assert.equal(info.code, 'NOT_FOUND');
  assert.equal(info.authoritative, true);
  assert.equal(info.githubMessage, 'Not Found');
});

test('classifyHttpError: rate limit detected by remaining=0 or 429 or message', () => {
  const a = errors.classifyHttpError({
    status: 403,
    headers: headers({ 'x-ratelimit-limit': '60', 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1798077512' }),
    bodyText: '{"message":"API rate limit exceeded"}',
    direct: true,
  });
  assert.equal(a.code, 'RATE_LIMITED');
  assert.equal(a.authoritative, false);
  assert.equal(a.rate.remaining, 0);
  assert.equal(a.rate.resetAt, 1798077512 * 1000);

  const b = errors.classifyHttpError({ status: 429, headers: headers({}), bodyText: '', direct: false });
  assert.equal(b.code, 'RATE_LIMITED');

  const c = errors.classifyHttpError({ status: 403, headers: headers({}), bodyText: 'Too Many Requests', direct: false });
  assert.equal(c.code, 'RATE_LIMITED');
});

test('classifyHttpError: mirror 403 without rate info is non-authoritative FORBIDDEN', () => {
  const mirror = errors.classifyHttpError({ status: 403, headers: headers({}), bodyText: 'blocked', direct: false });
  assert.equal(mirror.code, 'FORBIDDEN');
  assert.equal(mirror.authoritative, false);
  assert.equal(mirror.routeRejected, true);

  const direct = errors.classifyHttpError({ status: 403, headers: headers({}), bodyText: '{"message":"Resource not accessible"}', direct: true });
  assert.equal(direct.code, 'FORBIDDEN');
  assert.equal(direct.authoritative, true);
});

test('classifyHttpError: 401, 451, 5xx, 400', () => {
  assert.equal(errors.classifyHttpError({ status: 401, headers: headers({}), bodyText: '', direct: true }).code, 'UNAUTHORIZED');
  assert.equal(errors.classifyHttpError({ status: 451, headers: headers({}), bodyText: '', direct: true }).code, 'UNAVAILABLE');
  assert.equal(errors.classifyHttpError({ status: 502, headers: headers({}), bodyText: '', direct: false }).code, 'SERVER_ERROR');
  assert.equal(errors.classifyHttpError({ status: 422, headers: headers({}), bodyText: '{"message":"Validation Failed"}', direct: true }).code, 'REQUEST_FAILED');
  assert.equal(errors.classifyHttpError({ status: 504, headers: headers({}), bodyText: '', direct: false }).code, 'TIMEOUT');
});

test('classifyFetchError: abort/timeout, offline, network', () => {
  const abortErr = Object.assign(new Error('This operation was aborted'), { name: 'AbortError' });
  assert.equal(errors.classifyFetchError(abortErr).code, 'TIMEOUT');

  const offline = new Error('net::ERR_INTERNET_DISCONNECTED');
  assert.equal(errors.classifyFetchError(offline).code, 'OFFLINE');

  const offline2 = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
  assert.equal(errors.classifyFetchError(offline2).code, 'OFFLINE');

  const reset = new Error('net::ERR_CONNECTION_RESET');
  assert.equal(errors.classifyFetchError(reset).code, 'NETWORK');
  assert.equal(errors.classifyFetchError(reset).detail, 'ERR_CONNECTION_RESET');

  const connTimeout = new Error('net::ERR_CONNECTION_TIMED_OUT');
  assert.equal(errors.classifyFetchError(connTimeout).code, 'TIMEOUT');
});

test('formatQuotaReset returns readable durations', () => {
  const now = Date.parse('2026-12-24T10:00:00Z');
  assert.equal(errors.formatQuotaReset(now + 1000, now), '即将重置');
  assert.match(errors.formatQuotaReset(now + 12000, now), /^约 1 分钟后重置（\d\d:\d\d）$/);
  assert.match(errors.formatQuotaReset(now + 25 * 60000, now), /^约 25 分钟后重置（\d\d:\d\d）$/);
  assert.match(errors.formatQuotaReset(now + 125 * 60000, now), /^约 2 小时 5 分钟后重置（\d\d:\d\d）$/);
  assert.equal(errors.formatQuotaReset(null, now), '');
});

test('buildError produces user-facing Chinese fields with code-specific guidance', () => {
  const err = errors.buildError({
    code: 'RATE_LIMITED',
    attempts: [{ routeId: 'direct', routeName: 'GitHub 官方直连', code: 'RATE_LIMITED', status: 403, ms: 420, detail: 'API rate limit exceeded' }],
    context: { tokenConfigured: false, resetAt: Date.parse('2026-12-24T10:30:00Z'), now: Date.parse('2026-12-24T10:00:00Z') },
  });
  assert.equal(err.code, 'RATE_LIMITED');
  assert.equal(err.title, 'GitHub API 额度已用完');
  assert.match(err.message, /约 30 分钟后重置/);
  assert.match(err.hint, /Token/);
  assert.match(err.detail, /GitHub 官方直连: RATE_LIMITED · HTTP 403 · 420ms/);
  assert.equal(err.retryable, true);
});

test('buildError: token hint changes when token already configured; offline is actionable', () => {
  const limited = errors.buildError({ code: 'RATE_LIMITED', attempts: [], context: { tokenConfigured: true, resetAt: Date.now() + 600000 } });
  assert.match(limited.hint, /Token 对应的额度已耗尽/);
  const offline = errors.buildError({ code: 'OFFLINE', attempts: [] });
  assert.match(offline.message, /无法连接/);
  assert.match(offline.hint, /Wi-Fi/);
  const unknown = errors.buildError({ code: 'WEIRD' });
  assert.equal(unknown.code, 'UNKNOWN');
  assert.equal(unknown.title, '出现未知错误');
});
