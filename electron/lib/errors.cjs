'use strict';

/**
 * Pure error classification + human-friendly Chinese copy for GitHarbor.
 * No Electron / Node network dependencies so it can be unit tested directly.
 */

const ERROR_TITLES = {
  OFFLINE: '网络已断开',
  TIMEOUT: '请求超时',
  NETWORK: '无法连接到 GitHub 线路',
  RATE_LIMITED: 'GitHub API 额度已用完',
  NOT_FOUND: '没有找到对应内容',
  FORBIDDEN: '访问被拒绝',
  UNAUTHORIZED: 'GitHub Token 无效',
  UNAVAILABLE: '内容受地区限制',
  SERVER_ERROR: 'GitHub 服务暂时异常',
  INVALID_RESPONSE: '线路返回了无效内容',
  TOO_LARGE: '内容过大，无法在线预览',
  REQUEST_FAILED: '请求未能完成',
  UNKNOWN: '出现未知错误',
};

const RETRYABLE_CODES = new Set([
  'OFFLINE', 'TIMEOUT', 'NETWORK', 'SERVER_ERROR', 'INVALID_RESPONSE', 'UNKNOWN', 'RATE_LIMITED',
]);

/** Extract `message` from a GitHub JSON error body (if any). */
function extractGithubMessage(bodyText) {
  if (!bodyText || typeof bodyText !== 'string') return '';
  try {
    const parsed = JSON.parse(bodyText);
    if (parsed && typeof parsed.message === 'string') return parsed.message;
  } catch {
    /* body is not JSON */
  }
  // Plain text mirror errors are capped so they do not pollute the UI.
  const clean = bodyText.replace(/\s+/g, ' ').trim();
  return clean.length > 200 ? `${clean.slice(0, 200)}…` : clean;
}

function readHeader(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === 'function') return headers.get(name);
  const lower = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) return headers[key];
  }
  return null;
}

/** Parse GitHub rate limit / retry-after headers. Pure. */
function parseRateHeaders(headers) {
  const limit = readHeader(headers, 'x-ratelimit-limit');
  const remaining = readHeader(headers, 'x-ratelimit-remaining');
  const reset = readHeader(headers, 'x-ratelimit-reset');
  const retryAfter = readHeader(headers, 'retry-after');
  if (limit == null && remaining == null && reset == null && retryAfter == null) return null;
  const toNumber = (v) => {
    if (v == null) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  return {
    limit: toNumber(limit),
    remaining: toNumber(remaining),
    resetAt: reset != null && Number.isFinite(Number(reset)) ? Number(reset) * 1000 : null,
    retryAfterSec: toNumber(retryAfter),
  };
}

/**
 * Classify a non-2xx HTTP response.
 * `direct` tells whether the response came from the official GitHub endpoint:
 * a plain 403 from a third-party mirror usually means "mirror refused this
 * request", while from GitHub itself it is an authoritative permission error.
 */
function classifyHttpError({ status, headers, bodyText = '', direct = false }) {
  const rate = parseRateHeaders(headers);
  const githubMessage = extractGithubMessage(bodyText);
  const lower = (githubMessage || bodyText || '').toLowerCase();

  const rateLimited =
    (status === 403 || status === 429) &&
    ((rate && rate.remaining === 0) ||
      status === 429 ||
      lower.includes('rate limit') ||
      lower.includes('too many requests'));

  if (rateLimited) {
    return {
      code: 'RATE_LIMITED',
      authoritative: false,
      retryable: true,
      status,
      githubMessage,
      rate: rate || null,
      rateLimited: true,
    };
  }
  if (status === 401) {
    return { code: 'UNAUTHORIZED', authoritative: true, retryable: false, status, githubMessage };
  }
  if (status === 404) {
    return { code: 'NOT_FOUND', authoritative: true, retryable: false, status, githubMessage };
  }
  if (status === 451) {
    return { code: 'UNAVAILABLE', authoritative: true, retryable: false, status, githubMessage };
  }
  if (status === 403) {
    return {
      code: 'FORBIDDEN',
      authoritative: direct,
      retryable: true,
      status,
      githubMessage: direct ? githubMessage : '',
      routeRejected: !direct,
    };
  }
  if (status === 408 || status === 504) {
    return { code: 'TIMEOUT', authoritative: false, retryable: true, status, githubMessage };
  }
  if (status >= 500) {
    return { code: 'SERVER_ERROR', authoritative: false, retryable: true, status, githubMessage };
  }
  if (status === 400 || status === 422) {
    return { code: 'REQUEST_FAILED', authoritative: true, retryable: false, status, githubMessage };
  }
  return { code: 'REQUEST_FAILED', authoritative: direct, retryable: true, status, githubMessage };
}

/**
 * Turn a thrown fetch/abort error into a stable code + technical detail.
 * Works with Electron net.fetch (message "net::ERR_…") and undici (cause.code).
 */
function classifyFetchError(err) {
  const name = (err && err.name) || '';
  const message = String((err && err.message) || err || '');
  const causeCode = err && err.cause && err.cause.code ? String(err.cause.code) : '';
  const raw = `${causeCode} ${message}`;

  if (name === 'AbortError' || name === 'TimeoutError' || /aborted|timed? ?out/i.test(raw)) {
    return { code: 'TIMEOUT', detail: causeCode || message || 'AbortError' };
  }
  if (/ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ENOTFOUND|EAI_AGAIN|ERR_NETWORK_CHANGED|ERR_NAME_RESOLUTION_FAILED/i.test(raw)) {
    return { code: 'OFFLINE', detail: causeCode || message };
  }
  if (/ERR_CONNECTION_TIMED_OUT|ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT/i.test(raw)) {
    return { code: 'TIMEOUT', detail: causeCode || message };
  }
  const netCode = raw.match(/ERR_[A-Z_]+/);
  return { code: 'NETWORK', detail: netCode ? netCode[0] : (causeCode || message || 'Network error') };
}

function formatQuotaReset(resetAt, now = Date.now()) {
  if (!resetAt) return '';
  const diffMs = resetAt - now;
  const diffMin = Math.max(0, Math.ceil(diffMs / 60000));
  const d = new Date(resetAt);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (diffMs <= 2000) return '即将重置';
  if (diffMin < 60) return `约 ${diffMin} 分钟后重置（${hh}:${mm}）`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return `约 ${hours} 小时 ${mins} 分钟后重置（${hh}:${mm}）`;
}

/**
 * Build the final, UI-ready error object.
 * @param {object} p
 * @param {string} p.code primary error code
 * @param {Array} p.attempts per-route attempts
 * @param {object} p.context { tokenConfigured, resetAt, now }
 * @param {string} p.messageOverride
 * @param {string} p.hintOverride
 * @param {string} p.detailOverride
 * @param {number|null} p.status
 */
function buildError({
  code = 'UNKNOWN',
  attempts = [],
  context = {},
  messageOverride,
  hintOverride,
  detailOverride,
  status = null,
} = {}) {
  const safeCode = ERROR_TITLES[code] ? code : 'UNKNOWN';
  const title = ERROR_TITLES[safeCode];
  const now = context.now || Date.now();
  const token = Boolean(context.tokenConfigured);
  const resetAt = context.resetAt || null;
  const routeCount = attempts.length;
  let message = '';
  let hint = '';

  switch (safeCode) {
    case 'OFFLINE':
      message = '无法连接到任何 GitHub 线路，网络似乎不可用。';
      hint = '请确认 Wi-Fi 或网线已连接，并检查系统代理、VPN 或防火墙设置。恢复网络后点击「重试」。';
      break;
    case 'TIMEOUT':
      message = routeCount > 1
        ? `已尝试 ${routeCount} 条线路，均未在规定时间内响应。`
        : '请求在规定时间内没有响应。';
      hint = '当前网络可能较拥堵或线路暂时不可用。点击「重试」，或到「线路与设置」重新测速、切换线路。';
      break;
    case 'NETWORK':
      message = routeCount > 1
        ? `已尝试 ${routeCount} 条可用线路，仍无法建立连接。`
        : '无法建立到 GitHub 的网络连接。';
      hint = '可能是网络受限或代理异常。请检查网络后在「线路与设置」测速，也可以添加自定义加速线路。';
      break;
    case 'RATE_LIMITED': {
      const resetText = formatQuotaReset(resetAt, now);
      message = resetText
        ? `当前线路的 GitHub API 请求额度已用完，${resetText}。`
        : '当前线路的 GitHub API 请求额度已用完。';
      hint = token
        ? 'Token 对应的额度已耗尽，请等待重置，或在「线路与设置」更换另一个 Token。镜像线路通常有独立且更充足的额度。'
        : '在「线路与设置」配置 GitHub Token，可将官方直连额度从 60 次/小时提升到 5,000 次/小时；也可以稍后重试或添加其他加速线路。';
      break;
    }
    case 'NOT_FOUND':
      message = '仓库、文件或资源不存在，可能名称有误、已被删除或设为私有。';
      hint = '请检查仓库名和路径是否正确；私有仓库需要先在「线路与设置」配置有权限的 GitHub Token（仅直连时发送）。';
      break;
    case 'FORBIDDEN':
      message = 'GitHub 拒绝了本次请求，当前身份没有访问权限。';
      hint = '如果访问的是私有或受限资源，请在「线路与设置」配置有权限的 GitHub Token；否则请稍后重试。';
      break;
    case 'UNAUTHORIZED':
      message = 'GitHub 返回 401：当前配置的 Token 无效、已过期或已被撤销。';
      hint = '请到「线路与设置」重新填写有效的 GitHub Token，或清除 Token 后继续匿名访问。';
      break;
    case 'UNAVAILABLE':
      message = '该资源因法律或地区原因无法访问（HTTP 451）。';
      hint = '请尝试切换网络环境后重试。';
      break;
    case 'SERVER_ERROR':
      message = 'GitHub 或镜像线路返回了服务器错误。';
      hint = '这通常是暂时性的，请稍等片刻后点击「重试」。';
      break;
    case 'INVALID_RESPONSE':
      message = '收到响应，但内容不是预期格式，可能被镜像错误页或网络劫持替换。';
      hint = '请在「线路与设置」中切换或重新测速线路后重试。';
      break;
    case 'TOO_LARGE':
      message = '该内容体积过大，无法在应用内完整加载。';
      hint = '可以返回目录，使用「在 GitHub 打开」，或下载到本地后查看。';
      break;
    case 'REQUEST_FAILED':
      message = '请求未能完成，请检查输入内容后重试。';
      hint = '若问题持续出现，可以到「线路与设置」切换线路。';
      break;
    default:
      message = '发生了意外错误，操作没有完成。';
      hint = '请重试；若问题持续出现，可以在「线路与设置」中测速并切换线路。';
  }

  const detailParts = [];
  if (status) detailParts.push(`HTTP ${status}`);
  for (const a of attempts) {
    const bits = [`${a.routeName || a.routeId || '线路'}: ${a.code}`];
    if (a.status) bits.push(`HTTP ${a.status}`);
    if (typeof a.ms === 'number') bits.push(`${a.ms}ms`);
    if (a.detail) bits.push(String(a.detail).slice(0, 120));
    detailParts.push(bits.join(' · '));
  }

  return {
    code: safeCode,
    title,
    message: messageOverride || message,
    hint: hintOverride || hint,
    detail: detailOverride != null ? detailOverride : detailParts.join('\n'),
    retryable: RETRYABLE_CODES.has(safeCode),
    status,
    attempts,
    rateLimit: resetAt ? { resetAt } : undefined,
  };
}

module.exports = {
  ERROR_TITLES,
  extractGithubMessage,
  parseRateHeaders,
  classifyHttpError,
  classifyFetchError,
  formatQuotaReset,
  buildError,
};
