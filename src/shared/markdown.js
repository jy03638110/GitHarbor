import { marked } from 'marked';
import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/common';
import { tr } from '../i18n.js';

/**
 * Render GitHub-flavored Markdown safely:
 *  - marked -> HTML -> DOMPurify (strips scripts, event handlers, javascript: URLs)
 *  - links are rewritten to absolute https URLs with a data-external marker
 *  - relative image paths are resolved by the caller-supplied resolver
 */

let configured = false;
function ensureMarked() {
  if (configured) return;
  configured = true;
  const renderer = new marked.Renderer();
  const origCode = renderer.code.bind(renderer);
  renderer.code = function code(token) {
    const text = typeof token === 'string' ? token : token.text || '';
    const lang = typeof token === 'object' ? token.lang || '' : arguments[1] || '';
    const cleanLang = String(lang).split(/\s+/)[0].toLowerCase();
    let html;
    try {
      if (cleanLang && hljs.getLanguage(cleanLang)) {
        html = hljs.highlight(text, { language: cleanLang, ignoreIllegals: true }).value;
      } else if (text.length < 12000) {
        html = hljs.highlightAuto(text).value;
      } else {
        html = escapeHtml(text);
      }
    } catch {
      html = escapeHtml(text);
    }
    return `<pre class="md-code"><div class="md-code-head"><span>${escapeHtml(cleanLang || 'text')}</span><button type="button" class="md-copy" data-copy-code="1">复制</button></div><code class="hljs">${html}</code></pre>`;
  };
  renderer.link = function link(token) {
    const href = typeof token === 'string' ? token : token.href || '';
    const title = typeof token === 'object' ? token.title || '' : arguments[2] || '';
    const text = typeof token === 'object' ? this.parser.parseInline(token.tokens) : arguments[1] || '';
    return `<a href="${escapeAttr(href)}"${title ? ` title="${escapeAttr(title)}"` : ''} data-external="1">${text}</a>`;
  };
  renderer.image = function image(token) {
    const href = typeof token === 'string' ? token : token.href || '';
    const title = typeof token === 'object' ? token.title || '' : arguments[2] || '';
    const alt = typeof token === 'string' ? arguments[1] || '' : token.text || '';
    return `<img src="${escapeAttr(href)}" alt="${escapeAttr(alt)}"${title ? ` title="${escapeAttr(title)}"` : ''} loading="lazy" />`;
  };
  marked.setOptions({ gfm: true, breaks: false, renderer });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function escapeAttr(s) {
  return escapeHtml(s);
}

/**
 * @param {string} markdown
 * @param {{resolveUrl?: (href: string, kind: 'link'|'image', defaultBranch?: string) => string|null}} opts
 */
export function renderMarkdown(markdown, opts = {}) {
  ensureMarked();
  const src = typeof markdown === 'string' ? markdown : '';
  let rawHtml = '';
  try {
    rawHtml = marked.parse(src);
  } catch {
    rawHtml = `<p>${escapeHtml(src).replace(/\n/g, '<br/>')}</p>`;
  }
  const clean = DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['target', 'rel', 'loading', 'data-external', 'data-copy-code', 'data-task-list-item', 'align', 'colspan', 'rowspan'],
    FORBID_TAGS: ['style', 'form', 'input', 'iframe', 'object', 'embed', 'base', 'meta', 'link'],
    FORBID_ATTR: ['style', 'srcset', 'formaction'],
  });
  const doc = new DOMParser().parseFromString(`<div id="md-root">${clean}</div>`, 'text/html');
  const root = doc.getElementById('md-root');
  if (!root) return '';

  // Links: normalize and mark
  root.querySelectorAll('a[href]').forEach((a) => {
    const raw = a.getAttribute('href') || '';
    let resolved = raw;
    if (opts.resolveUrl) {
      resolved = opts.resolveUrl(raw, 'link') || raw;
    }
    if (/^https?:\/\//i.test(resolved) || /^mailto:/i.test(resolved)) {
      a.setAttribute('href', resolved.replace(/^http:\/\/((www\.)?github\.com)/i, 'https://$1'));
      a.setAttribute('data-external', '1');
      a.setAttribute('rel', 'noopener noreferrer');
      a.removeAttribute('target');
    } else {
      a.removeAttribute('href');
    }
  });

  // Images: resolve relative paths to raw URLs
  root.querySelectorAll('img').forEach((img) => {
    const raw = img.getAttribute('src') || '';
    let resolved = raw;
    if (opts.resolveUrl) resolved = opts.resolveUrl(raw, 'image') || raw;
    if (/^https?:\/\//i.test(resolved) || /^data:image\//i.test(resolved)) {
      img.setAttribute('src', resolved.replace(/^http:\/\/((www\.)?github\.com)/i, 'https://$1'));
    } else {
      img.remove();
    }
  });

  // Localize the copy button on every render so language switches apply to
  // already-rendered code blocks as well.
  root.querySelectorAll('[data-copy-code]').forEach((btn) => { btn.textContent = tr('复制'); });

  // Task list checkboxes -> static marks (no live inputs in sanitized HTML)
  root.querySelectorAll('input[type="checkbox"]').forEach((input) => {
    const mark = doc.createElement('span');
    mark.className = input.hasAttribute('checked') ? 'md-task md-task-done' : 'md-task';
    mark.textContent = input.hasAttribute('checked') ? '✓' : '';
    input.replaceWith(mark);
  });

  return root.innerHTML;
}

export function sanitizeHtml(html) {
  return DOMPurify.sanitize(html, { USE_PROFILES: { html: true } });
}
