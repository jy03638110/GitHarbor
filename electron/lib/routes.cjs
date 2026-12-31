'use strict';

/**
 * Route definitions, URL building, route planning and repo input parsing.
 * Pure (no Electron / Node network APIs) so it can be unit tested in plain Node.
 */

const GITHUB_API = 'https://api.github.com';
const GITHUB_WEB = 'https://github.com';
const GITHUB_RAW = 'https://raw.githubusercontent.com';
const GITHUB_AVATARS = 'https://avatars.githubusercontent.com';

const BUILTIN_ROUTES = [
  {
    id: 'direct',
    name: 'GitHub 官方直连',
    kind: 'direct',
    base: '',
    description: '官方 API、网页与原始文件，不经过任何第三方',
    official: true,
    // Present in `enabled` UI config, but intentionally excluded from route
    // planning: official endpoints answer directly (and fast) without a mirror
    // prefix, so prefix-based mirror routes must never wrap them.
    direct: true,
  },
  {
    id: 'ghproxy',
    name: 'GH Proxy',
    kind: 'proxy',
    base: 'https://gh-proxy.com',
    description: '多用途公益加速节点（API / Raw / Web / 发布包）',
  },
  {
    id: 'ghproxy2',
    name: 'GHProxy.net',
    kind: 'proxy',
    base: 'https://ghproxy.net',
    description: '备用公益加速节点（Raw / Web / 发布包）',
  },
  {
    id: 'jsdelivr',
    name: 'jsDelivr CDN',
    kind: 'jsdelivr',
    base: 'https://gcore.jsdelivr.net',
    description: '全球 CDN，仅用于公开仓库的普通原始文件',
  },
];

/** Built-in route ids usable for a given resource kind, in default order. */
const ROUTE_USAGE = {
  api: ['direct', 'ghproxy'],
  raw: ['direct', 'ghproxy', 'ghproxy2', 'jsdelivr'],
  web: ['direct', 'ghproxy', 'ghproxy2'],
  avatar: ['direct', 'ghproxy'],
  asset: ['direct', 'ghproxy', 'ghproxy2'],
};

function getBuiltinRoute(id) {
  return BUILTIN_ROUTES.find((r) => r.id === id) || null;
}

function normalizeBaseUrl(base) {
  if (typeof base !== 'string') return '';
  return base.trim().replace(/\/+$/, '');
}

/**
 * Turn the renderer-facing routes config into the internal route list.
 * config = { routes: [{ id, name, base, kind, enabled, custom?, api? }] }
 * Disabled routes are kept out; unknown/malformed entries are dropped.
 */
function resolveRoutes(config) {
  const list = [];
  const seen = new Set();
  const input = config && Array.isArray(config.routes) ? config.routes : [];
  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id || '').trim().slice(0, 60);
    if (!id || seen.has(id)) continue;
    if (item.enabled === false) continue;
    const builtin = getBuiltinRoute(id);
    if (builtin) {
      seen.add(id);
      list.push({ ...builtin });
      continue;
    }
    const base = normalizeBaseUrl(item.base);
    if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(base)) continue;
    seen.add(id);
    list.push({
      id,
      name: String(item.name || id).trim().slice(0, 40) || id,
      kind: item.kind === 'jsdelivr' ? 'jsdelivr' : 'proxy',
      base,
      description: '自定义加速线路',
      custom: true,
      api: item.api === true,
    });
  }
  return list;
}

function encodeRepoPath(path) {
  if (!path) return '';
  return String(path)
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

/**
 * Build the upstream URL for a logical GitHub target, or null when the route
 * does not support the target.
 * target = { kind: 'api'|'raw'|'web'|'avatar'|'asset', ... }
 */
function buildUpstreamUrl(target, route) {
  const proxyPrefix = `${route.base}/`;
  switch (target.kind) {
    case 'api': {
      if (route.kind !== 'direct' && route.kind !== 'proxy') return null;
      if (!target.path) return null;
      const apiPath = target.path.startsWith('/') ? target.path : `/${target.path}`;
      if (route.kind === 'direct') return `${GITHUB_API}${apiPath}`;
      return `${proxyPrefix}${GITHUB_API}${apiPath}`;
    }
    case 'raw': {
      const ref = encodeURIComponent(target.ref);
      const path = encodeRepoPath(target.path);
      const rawUrl = `${GITHUB_RAW}/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/${ref}/${path}`;
      if (route.kind === 'direct') return rawUrl;
      if (route.kind === 'proxy') return `${proxyPrefix}${rawUrl}`;
      if (route.kind === 'jsdelivr') {
        // jsDelivr only serves public repositories and cannot resolve arbitrary commit SHAs.
        if (target.private || target.refType === 'sha') return null;
        if (!target.owner || !target.repo || !target.ref) return null;
        return `${route.base}/gh/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}@${encodeURIComponent(target.ref)}/${path}`;
      }
      return null;
    }
    case 'web': {
      const webUrl = `${GITHUB_WEB}/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}${target.suffix || ''}`;
      if (route.kind === 'direct') return webUrl;
      if (route.kind === 'proxy') return `${proxyPrefix}${webUrl}`;
      return null;
    }
    case 'avatar': {
      const avatarUrl = `${GITHUB_AVATARS}/${target.login ? encodeURIComponent(target.login) : `u/${Number(target.id) || 0}`}${target.size ? `?s=${Number(target.size)}` : ''}`;
      if (route.kind === 'direct') return avatarUrl;
      if (route.kind === 'proxy') return `${proxyPrefix}${avatarUrl}`;
      return null;
    }
    case 'asset': {
      const assetUrl = `${GITHUB_WEB}/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/releases/download/${encodeURIComponent(target.tag)}/${encodeURIComponent(target.file)}`;
      if (route.kind === 'direct') return assetUrl;
      if (route.kind === 'proxy') return `${proxyPrefix}${assetUrl}`;
      return null;
    }
    default:
      return null;
  }
}

/**
 * Routes eligible for a target, in configured priority order.
 * Custom routes are optional candidates for raw/web/asset, and for api only
 * when the user explicitly marked them as API-capable.
 */
function eligibleRoutes(routes, kind, target = {}) {
  const order = ROUTE_USAGE[kind] || [];
  const out = [];
  for (const r of routes) {
    // The official direct route is a native fetch, not a prefix-based mirror;
    // it is never a candidate for prefix wrapping or for `buildUpstreamUrl`.
    if (!r.custom && (r.kind === 'direct' || r.id === 'direct')) continue;
    let ok = false;
    if (!r.custom) {
      ok = order.includes(r.id);
    } else {
      ok = kind === 'api' ? r.api === true : kind !== 'avatar';
    }
    if (!ok) continue;
    if (kind === 'raw' && r.kind === 'jsdelivr' && (target.private || target.refType === 'sha')) continue;
    // Resource kinds without enough target info (e.g. api planning with only a path)
    // still qualify by kind; concrete URL building happens at request time.
    if ((kind === 'raw' && (!target.owner || !target.repo || !target.ref)) || (kind === 'api' && !target.path)) {
      out.push(r);
      continue;
    }
    if (buildUpstreamUrl({ kind, ...target }, r) == null) continue;
    out.push(r);
  }
  // Built-in routes keep the canonical usage order; customs keep user order.
  const rank = (r) => (r.custom ? order.length + 1 : order.indexOf(r.id));
  return out.sort((a, b) => rank(a) - rank(b));
}

function buildHeaders(kind, route, options = {}) {
  const headers = {
    'User-Agent': 'GitHarbor/1.0 (Windows desktop client)',
  };
  if (kind === 'api') {
    headers.Accept = 'application/vnd.github+json';
    headers['X-GitHub-Api-Version'] = '2022-11-28';
  } else {
    headers.Accept = '*/*';
  }
  // Only official direct API requests ever receive credentials; never sent to mirrors.
  if (kind === 'api' && route.kind === 'direct' && options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.ifNoneMatch) headers['If-None-Match'] = options.ifNoneMatch;
  return headers;
}

function cacheKeyFor(kind, target) {
  const seg = (v) => encodeURIComponent(String(v ?? ''));
  switch (kind) {
    case 'api':
      return `api:${target.path}`;
    case 'raw':
      return `raw:${seg(target.owner)}/${seg(target.repo)}@${seg(target.ref)}/${target.path || ''}`;
    case 'web':
      return `web:${seg(target.owner)}/${seg(target.repo)}${target.suffix || ''}`;
    case 'avatar':
      return `avatar:${target.login ? seg(target.login) : `id:${Number(target.id) || 0}`}:${Number(target.size) || 0}`;
    default:
      return null;
  }
}

const OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;

function parseRepoParam(param) {
  if (typeof param !== 'string') return null;
  const parts = param.split('/').filter(Boolean);
  if (parts.length !== 2) return null;
  const [owner, repoRaw] = parts;
  const repo = repoRaw.replace(/\.git$/i, '');
  if (!OWNER_RE.test(owner) || !REPO_RE.test(repo)) return null;
  if (repo === '.' || repo === '..') return null;
  return { owner, repo };
}

/**
 * Parse flexible user input (search box / address bar / pasted link).
 * Returns { type: 'view'|'search'|'repo', ... } or null when not URL-like.
 */
function parseSmartInput(raw) {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;

  // Unwrap known proxy prefixes: https://gh-proxy.com/https://github.com/...
  const unwrapped = text.replace(/^https?:\/\/(?:gh-proxy\.com|ghproxy\.net)\//i, '');
  if (/^https?:\/\//i.test(unwrapped)) {
    let url;
    try {
      url = new URL(unwrapped);
    } catch {
      return null;
    }
    const host = url.hostname.toLowerCase();
    if (host !== 'github.com' && host !== 'www.github.com') return null;
    const segs = url.pathname.split('/').filter(Boolean).map((s) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return s;
      }
    });
    if (segs.length < 2) return null;
    const parsed = parseRepoParam(`${segs[0]}/${segs[1]}`);
    if (!parsed) return null;
    const rest = segs.slice(2);
    const base = { type: 'repo', owner: parsed.owner, repo: parsed.repo, view: 'repo' };
    if (!rest.length) return base;
    const section = rest[0];
    if (section === 'issues' || section === 'pull' || section === 'pulls') {
      const isPulls = section !== 'issues';
      if (rest[1] === 'new') return { ...base, view: 'issues', ...(isPulls ? { issuesTab: 'pulls' } : {}), issueAction: 'new' };
      const num = Number(rest[1]);
      if (Number.isInteger(num) && num > 0) {
        return { ...base, view: 'issues', issueNumber: num, ...(isPulls ? { issuesTab: 'pulls' } : {}) };
      }
      return { ...base, view: 'issues', ...(isPulls ? { issuesTab: 'pulls' } : {}) };
    }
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

  // Full GitHub URL without protocol: github.com/owner/repo...
  if (/^github\.com\//i.test(text)) return parseSmartInput(`https://${text}`);

  // owner/repo or owner/repo/issues etc. (no whitespace)
  if (!/\s/.test(text) && text.includes('/')) {
    const parts = text.split('/').filter(Boolean);
    if (parts.length >= 2) {
      const parsed = parseRepoParam(`${parts[0]}/${parts[1]}`);
      if (parsed) return parseSmartInput(`https://github.com/${parts.join('/')}`);
    }
  }
  return null;
}

/** Extract pagination URLs from a Link header. */
function parseLinkHeader(link) {
  const out = { next: null, last: null, prev: null, first: null };
  if (!link) return out;
  for (const part of String(link).split(',')) {
    const m = part.match(/<([^>]+)>\s*;\s*rel="([^"]+)"/);
    if (m && Object.prototype.hasOwnProperty.call(out, m[2])) out[m[2]] = m[1];
  }
  return out;
}

/** Extract the numeric page from a GitHub `page=N` query param in a Link URL. */
function pageFromLink(url) {
  if (!url) return null;
  try {
    const page = Number(new URL(url).searchParams.get('page'));
    return Number.isFinite(page) && page > 0 ? page : null;
  } catch {
    return null;
  }
}

module.exports = {
  GITHUB_API,
  GITHUB_WEB,
  GITHUB_RAW,
  GITHUB_AVATARS,
  BUILTIN_ROUTES,
  ROUTE_USAGE,
  normalizeBaseUrl,
  resolveRoutes,
  encodeRepoPath,
  buildUpstreamUrl,
  eligibleRoutes,
  buildHeaders,
  cacheKeyFor,
  parseRepoParam,
  parseSmartInput,
  parseLinkHeader,
  pageFromLink,
};
