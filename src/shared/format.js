/** Pure formatting helpers shared across the renderer. */
import { tr } from '../i18n.js';

export function compactNumber(n) {
  const num = Number(n) || 0;
  if (num < 1000) return String(num);
  if (num < 10000) return `${(num / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  if (num < 1000000) return `${Math.round(num / 1000)}k`;
  if (num < 10000000) return `${(num / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
  return `${Math.round(num / 1000000)}M`;
}

export function formatNumber(n) {
  return Number(n || 0).toLocaleString('en-US');
}

export function formatBytes(bytes) {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(b < 10240 ? 1 : 0)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1)} MB`;
  return `${(b / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function timeAgo(input, now = Date.now()) {
  const ts = typeof input === 'number' ? input : Date.parse(input);
  if (!Number.isFinite(ts)) return '';
  const diff = Math.max(0, now - ts);
  const min = 60 * 1000;
  const hour = 60 * min;
  const day = 24 * hour;
  if (diff < 45 * 1000) return tr('刚刚');
  if (diff < hour) return tr('{n} 分钟前', { n: Math.max(1, Math.round(diff / min)) });
  if (diff < day) return tr('{n} 小时前', { n: Math.round(diff / hour) });
  if (diff < 30 * day) return tr('{n} 天前', { n: Math.round(diff / day) });
  if (diff < 365 * day) return tr('{n} 个月前', { n: Math.round(diff / (30 * day)) });
  return tr('{n} 年前', { n: Math.round(diff / (365 * day)) });
}

export function formatDate(input, withTime = false) {
  const ts = typeof input === 'number' ? input : Date.parse(input);
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  if (!withTime) return `${y}-${m}-${day}`;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

export function formatResetTime(ts, now = Date.now()) {
  if (!ts) return '';
  const diff = ts - now;
  if (diff <= 2000) return tr('即将重置');
  const mins = Math.ceil(diff / 60000);
  const d = new Date(ts);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (mins < 60) return tr('约 {n} 分钟后重置（{time}）', { n: mins, time: hm });
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return tr('约 {h} 小时 {m} 分钟后重置（{time}）', { h, m, time: hm });
}

/**
 * Compact "time until reset" for narrow spaces (sidebar card, chips):
 *   < 2s            -> 即将重置
 *   < 60 min        -> 约 34 分钟后重置
 *   otherwise       -> 约 2 小时后重置
 */
export function formatResetShort(ts, now = Date.now()) {
  if (!ts) return '';
  const diff = ts - now;
  if (diff <= 2000) return tr('即将重置');
  const mins = Math.max(1, Math.round(diff / 60000));
  if (mins <= 1) return tr('约 1 分钟后重置');
  if (mins < 60) return tr('约 {n} 分钟后重置', { n: mins });
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m >= 10 ? tr('约 {h} 小时 {m} 分钟后重置', { h, m }) : tr('约 {h} 小时后重置', { h });
}

export function splitRepo(fullName) {
  const [owner = '', repo = ''] = String(fullName || '').split('/');
  return { owner, repo };
}

const LANG_COLORS = {
  JavaScript: '#d7b23a', TypeScript: '#3b82c4', Python: '#3572a5', Rust: '#c66a2c', Go: '#00a3a3',
  Java: '#b07219', 'C++': '#c0349a', C: '#6b7280', 'C#': '#2f8f46', Ruby: '#cc342d', PHP: '#6b5fb5',
  Swift: '#e46b3f', Kotlin: '#8a5cd6', Dart: '#1c9fb4', Shell: '#5b9b3a', HTML: '#d9562c', CSS: '#3453c9',
  Vue: '#3fa36f', Svelte: '#dc4a26', Lua: '#274b8f', Zig: '#c98a20', Elixir: '#6a3f8f', Scala: '#b8332c',
  Haskell: '#5e4a8a', Objective: '#3a6aa8', 'Objective-C': '#3a6aa8', Jupyter: '#d97706', Dockerfile: '#2f7ec9',
  Makefile: '#b3443d', Nix: '#6a7bd6', OCaml: '#c2721f', Clojure: '#4a7a3a', R: '#2563ac', Perl: '#4a6f8a',
};

export function languageColor(lang) {
  if (!lang) return '#9aa3aa';
  if (LANG_COLORS[lang]) return LANG_COLORS[lang];
  let hash = 0;
  for (let i = 0; i < lang.length; i += 1) hash = (hash * 31 + lang.charCodeAt(i)) % 360;
  return `hsl(${hash} 38% 46%)`;
}

export const LICENSE_SHORT = {
  'mit': 'MIT',
  'apache-2.0': 'Apache-2.0',
  'gpl-3.0': 'GPL-3.0',
  'gpl-2.0': 'GPL-2.0',
  'agpl-3.0': 'AGPL-3.0',
  'lgpl-3.0': 'LGPL-3.0',
  'bsd-3-clause': 'BSD-3-Clause',
  'bsd-2-clause': 'BSD-2-Clause',
  'mpl-2.0': 'MPL-2.0',
  'unlicense': 'Unlicense',
  'isc': 'ISC',
  'cc0-1.0': 'CC0-1.0',
};

export function licenseName(license) {
  if (!license) return '';
  const key = String(license.spdx_id || license.key || '').toLowerCase();
  return LICENSE_SHORT[key] || license.spdx_id || license.name || license.key || '';
}

export function safeJsonParse(text, fallback = null) {
  if (typeof text !== 'string') return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

export function base64ToBytes(b64) {
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function base64ToText(b64) {
  const bytes = base64ToBytes(b64);
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

export function normalizeRepoFullName(input) {
  return String(input || '').trim();
}

/** GitHub's contents API returns base64 split across lines. */
export function decodeGithubContent(content) {
  if (!content) return '';
  const clean = content.replace(/\s+/g, '');
  try {
    return base64ToText(clean);
  } catch {
    return '';
  }
}

export function detectBinaryFromBytes(bytes) {
  const n = Math.min(bytes.length, 8000);
  let suspicious = 0;
  for (let i = 0; i < n; i += 1) {
    const b = bytes[i];
    if (b === 0) return true;
    if (b < 7 || (b > 13 && b < 32 && b !== 27)) suspicious += 1;
  }
  return suspicious / Math.max(1, n) > 0.05;
}
