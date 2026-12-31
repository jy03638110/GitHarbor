/** GitHub web URL builders + smart input parsers (mirror of main-process parser for UI hints). */

export const WEB = 'https://github.com';

export function repoUrl(owner, repo) {
  return `${WEB}/${owner}/${repo}`;
}
export function repoPathUrl(owner, repo, ref, path) {
  const clean = String(path || '').replace(/^\/+|\/+$/g, '');
  if (!clean) return `${WEB}/${owner}/${repo}/tree/${encodeURIComponent(ref)}`;
  return `${WEB}/${owner}/${repo}/blob/${encodeURIComponent(ref)}/${clean.split('/').map(encodeURIComponent).join('/')}`;
}
export function treeUrl(owner, repo, ref, path) {
  const clean = String(path || '').replace(/^\/+|\/+$/g, '');
  return `${WEB}/${owner}/${repo}/tree/${encodeURIComponent(ref)}${clean ? `/${clean.split('/').map(encodeURIComponent).join('/')}` : ''}`;
}
export function issueUrl(owner, repo, number) {
  return `${WEB}/${owner}/${repo}/issues/${number}`;
}
export function releaseUrl(owner, repo, tag) {
  return tag ? `${WEB}/${owner}/${repo}/releases/tag/${encodeURIComponent(tag)}` : `${WEB}/${owner}/${repo}/releases`;
}
export function avatarUrl(login) {
  return `${WEB}/${login}.png?size=120`;
}
export function assetUrl(owner, repo, tag, file) {
  return `${WEB}/${owner}/${repo}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(file)}`;
}
export function newIssueUrl(owner, repo) {
  return `${WEB}/${owner}/${repo}/issues/new`;
}

const OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;

export function parseRepoPair(param) {
  if (!param || typeof param !== 'string') return null;
  const parts = param.split('/').filter(Boolean);
  if (parts.length !== 2) return null;
  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, '');
  if (!OWNER_RE.test(owner) || !REPO_RE.test(repo) || repo === '.' || repo === '..') return null;
  return { owner, repo };
}

/**
 * Recognize GitHub URLs or owner/repo shorthand pasted into the search bar.
 * Returns a route descriptor or null (meaning: treat input as search keywords).
 */
export function parseSmartInput(raw) {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;

  const unwrapped = text.replace(/^https?:\/\/(?:gh-proxy\.com|ghproxy\.net)\//i, '');
  if (/^https?:\/\//i.test(unwrapped) || /^github\.com\//i.test(text)) {
    let url;
    try {
      url = new URL(/^https?:\/\//i.test(unwrapped) ? unwrapped : `https://${text}`);
    } catch {
      return null;
    }
    if (!/^(www\.)?github\.com$/i.test(url.hostname)) return null;
    const segs = url.pathname.split('/').filter(Boolean).map((s) => {
      try { return decodeURIComponent(s); } catch { return s; }
    });
    if (segs.length < 2) return null;
    const pair = parseRepoPair(`${segs[0]}/${segs[1]}`);
    if (!pair) return null;
    const rest = segs.slice(2);
    const base = { type: 'repo', owner: pair.owner, repo: pair.repo, view: 'repo' };
    if (!rest.length) return base;
    const section = rest[0];
    if (section === 'issues' || section === 'pull') {
      if (rest[1] === 'new') return { ...base, view: 'issues', issueAction: 'new' };
      const num = Number(rest[1]);
      if (Number.isInteger(num) && num > 0) return { ...base, view: 'issues', issueNumber: num };
      return { ...base, view: 'issues', ...(section === 'pull' ? { issuesTab: 'pulls' } : {}) };
    }
    if (section === 'pulls') return { ...base, view: 'issues', issuesTab: 'pulls' };
    if (section === 'releases') {
      const tag = rest[1] === 'tag' && rest[2] ? rest.slice(2).join('/') : null;
      return { ...base, view: 'releases', ...(tag ? { releaseTag: tag } : {}) };
    }
    if ((section === 'tree' || section === 'blob') && rest.length >= 2) {
      const ref = rest[1];
      const filePath = rest.slice(2).join('/');
      return {
        ...base,
        view: 'files',
        ref,
        path: section === 'tree' ? filePath : filePath.split('/').slice(0, -1).join('/'),
        ...(section === 'blob' && filePath ? { openFile: filePath } : {}),
      };
    }
    return base;
  }

  if (!/\s/.test(text) && text.includes('/')) {
    const parts = text.split('/').filter(Boolean);
    if (parts.length >= 2) {
      const pair = parseRepoPair(`${parts[0]}/${parts[1]}`);
      if (pair) {
        const tail = parts.slice(2).join('/');
        return parseSmartInput(`https://github.com/${parts[0]}/${parts[1]}${tail ? `/${tail}` : ''}`);
      }
    }
  }
  return null;
}

/**
 * Convert the smart-input descriptor into an App route entry.
 * The parser's `view` field names the GitHub page kind (repo/files/issues/releases),
 * which must not be confused with the app-level `view` ('home'|'search'|'repo'|'settings').
 */
export function smartToEntry(smart) {
  if (!smart || typeof smart !== 'object') return null;
  if (smart.type !== 'repo') return smart;
  const entry = { view: 'repo', owner: smart.owner, repo: smart.repo };
  if (smart.issueAction) {
    entry.tab = 'issues';
    entry.issueAction = smart.issueAction;
    if (smart.issuesTab) entry.issuesTab = smart.issuesTab;
  } else if (smart.issueNumber) {
    entry.tab = 'issues';
    entry.issueNumber = smart.issueNumber;
    if (smart.issuesTab) entry.issuesTab = smart.issuesTab;
  } else if (smart.issuesTab) {
    entry.tab = 'issues';
    entry.issuesTab = smart.issuesTab;
  } else if (smart.releaseTag) {
    entry.tab = 'releases';
    entry.releaseTag = smart.releaseTag;
  } else if (smart.view === 'issues') {
    entry.tab = 'issues';
  } else if (smart.view === 'releases') {
    entry.tab = 'releases';
  } else if (smart.view === 'files') {
    entry.tab = 'files';
    entry.ref = smart.ref;
    entry.path = smart.path || '';
    if (smart.openFile) entry.openFile = smart.openFile;
  }
  return entry;
}

/** Determine whether a renderer-side extension link is safe to open in browser. */
export function isSafeExternalUrl(raw) {
  try {
    const url = new URL(raw, 'https://github.com');
    const isHttp = url.protocol === 'https:' || url.protocol === 'http:';
    const isMail = url.protocol === 'mailto:';
    return isHttp || isMail;
  } catch {
    return false;
  }
}

export function normalizeExternalUrl(href, base = 'https://github.com') {
  try {
    const url = new URL(href, base);
    if (url.protocol === 'mailto:') return url.href;
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    // Force https for github.com family links
    if (url.protocol === 'http:' && /(^|\.)(github\.com|githubusercontent\.com|github\.io)$/i.test(url.hostname)) {
      url.protocol = 'https:';
    }
    return url.href;
  } catch {
    return null;
  }
}
