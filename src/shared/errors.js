/**
 * Localize error objects produced by the main process (electron/lib/errors.cjs)
 * or client helpers. Static source strings go through tr(); the few dynamic
 * messages are rebuilt so numbers and reset times read naturally in English.
 */
import { tr, getLanguage } from '../i18n.js';
import { formatResetTime } from './format.js';

export function localizeErrorInfo(info) {
  if (!info || typeof info !== 'object' || getLanguage() !== 'en-US') return info;
  const out = { ...info };
  const msg = String(info.message || '');
  const n = Array.isArray(info.attempts) ? info.attempts.length : 0;
  if (info.code === 'TIMEOUT' && n > 1 && /^已尝试 \d+ 条线路/.test(msg)) {
    out.message = tr('已尝试 {n} 条线路，均未在规定时间内响应。', { n });
  } else if (info.code === 'NETWORK' && n > 1 && /^已尝试 \d+ 条可用线路/.test(msg)) {
    out.message = tr('已尝试 {n} 条可用线路，仍无法建立连接。', { n });
  } else if (info.code === 'RATE_LIMITED' && /^当前线路的 GitHub API 请求额度已用完/.test(msg)) {
    const resetAt = info.rateLimit && info.rateLimit.resetAt;
    out.message = resetAt
      ? tr('当前线路的 GitHub API 请求额度已用完，{reset}。', { reset: formatResetTime(resetAt) })
      : tr('当前线路的 GitHub API 请求额度已用完。');
  } else if (/^GitHub 返回：/.test(msg)) {
    out.message = tr('GitHub 返回：{message}', { message: msg.replace(/^GitHub 返回：/, '') });
  } else if (msg) {
    out.message = tr(msg);
  }
  if (out.title) out.title = tr(out.title);
  if (out.hint) out.hint = tr(out.hint);
  return out;
}
