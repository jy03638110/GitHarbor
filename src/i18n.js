/**
 * Lightweight renderer-side i18n.
 *
 * Source strings are Simplified Chinese: `tr('刷新')` returns "刷新" in zh-CN and
 * looks up the English copy in `src/locales/en.js` for en-US. Missing entries
 * fall back to the Chinese source string, so the app never shows blank labels.
 *
 * - `tr(key, vars)` replaces `{name}` placeholders, e.g.
 *     tr('已下载 {n} 个文件', { n: 3 })
 * - Dictionary values may be functions for pluralization:
 *     '{n} 个文件': ({ n }) => (n === 1 ? '1 file' : `${n} files`)
 * - The active language is a module-level value updated by <App /> whenever
 *   `settings.language` changes; switching language re-renders the whole tree.
 */
import en from './locales/en.js';

export const UI_LANGUAGES = [
  { id: 'auto', label: '跟随系统' },
  { id: 'zh-CN', label: '简体中文' },
  { id: 'en-US', label: 'English' },
];

const DICTS = { 'en-US': en };

/** Resolve the `language` setting ('auto' | 'zh-CN' | 'en-US') to a concrete locale. */
export function resolveLanguage(setting) {
  if (setting === 'zh-CN' || setting === 'en-US') return setting;
  try {
    const nav = (typeof navigator !== 'undefined' && ((navigator.languages && navigator.languages[0]) || navigator.language)) || 'zh-CN';
    return /^zh\b/i.test(nav) ? 'zh-CN' : 'en-US';
  } catch {
    return 'zh-CN';
  }
}

let currentLang = 'zh-CN';

export function setLanguage(lang) {
  currentLang = lang === 'en-US' ? 'en-US' : 'zh-CN';
}

export function getLanguage() {
  return currentLang;
}

export function translate(lang, key, vars) {
  const dict = DICTS[lang];
  let str = dict && Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : key;
  if (typeof str === 'function') str = str(vars || {});
  if (typeof str !== 'string') str = String(key);
  if (vars && str.indexOf('{') !== -1) {
    str = str.replace(/\{(\w+)\}/g, (m, name) => (vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : m));
  }
  return str;
}

/** Translate a source string with the current UI language. */
export function tr(key, vars) {
  return translate(currentLang, key, vars);
}
