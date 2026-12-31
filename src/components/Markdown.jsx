import { useMemo, useEffect, useRef } from 'react';
import { renderMarkdown } from '../shared/markdown.js';
import { normalizeExternalUrl } from '../shared/url.js';
import { tr, getLanguage } from '../i18n.js';

/**
 * Sanitized GitHub-flavored Markdown with safe external-link and code-copy handling.
 * resolveUrl(raw, kind) lets parents rewrite relative links/images.
 */
export function Markdown({ source, resolveUrl, onOpenLink, onCopyCode, className = '' }) {
  const ref = useRef(null);
  const lang = getLanguage();
  const html = useMemo(() => {
    try {
      return renderMarkdown(source || '', { resolveUrl });
    } catch {
      return '';
    }
  }, [source, resolveUrl, lang]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const onClick = (ev) => {
      const copyBtn = ev.target.closest('[data-copy-code]');
      if (copyBtn) {
        ev.preventDefault();
        const pre = copyBtn.closest('pre');
        const code = pre ? pre.querySelector('code') : null;
        if (code && onCopyCode) onCopyCode(code.innerText || code.textContent || '');
        return;
      }
      const link = ev.target.closest('a');
      if (link) {
        ev.preventDefault();
        const href = link.getAttribute('href');
        if (!href) return;
        const external = link.getAttribute('data-external') === '1';
        if (external) {
          const url = normalizeExternalUrl(href);
          if (url && onOpenLink) onOpenLink(url);
        }
      }
    };
    el.addEventListener('click', onClick);
    return () => el.removeEventListener('click', onClick);
  }, [html, onOpenLink, onCopyCode]);

  if (!source || !String(source).trim()) {
    return <div className={`markdown-body ${className}`}><p className="muted">{tr('（暂无正文）')}</p></div>;
  }
  return <div ref={ref} className={`markdown-body ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
}
