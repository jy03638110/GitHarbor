/**
 * Renderer-side API client. Talks to the main process through window.gh.
 * Every network read flows through here so caching, cancellation and error
 * shaping stay consistent across views.
 */
import { base64ToBytes, base64ToText } from './shared/format.js';
import { parseRepoPair } from './shared/url.js';
import { tr } from './i18n.js';

export class GhError extends Error {
  constructor(info) {
    super((info && info.message) || tr('请求失败'));
    this.name = 'GhError';
    this.info = info || { code: 'UNKNOWN', title: tr('出现未知错误'), message: tr('请求失败'), hint: '' };
  }
  get code() {
    return this.info.code;
  }
}

export class CancelledError extends Error {
  constructor() {
    super('cancelled');
    this.name = 'CancelledError';
    this.cancelled = true;
  }
}

function bridge() {
  if (typeof window === 'undefined' || !window.gh) {
    throw new GhError({
      code: 'REQUEST_FAILED',
      title: tr('未连接桌面服务'),
      message: tr('请通过 GitHarbor 桌面应用启动，而不是直接在浏览器中打开。'),
      hint: tr('运行 GitHarbor.exe，或在开发模式下使用 npm run dev。'),
    });
  }
  return window.gh;
}

let seq = 0;
const activeIds = new Set();

export function isGhError(e) {
  return e instanceof GhError || (e && e.info && typeof e.code === 'string');
}
export function isAbort(e) {
  return e instanceof CancelledError || (e && (e.cancelled || e.name === 'CancelledError')) || (e && e.info && e.info.code === 'CANCELLED');
}

/** Normalize the optional abort handle: only a real AbortToken has `.add`. */
function asAbortToken(handle) {
  return handle && typeof handle.add === 'function' && typeof handle.remove === 'function' ? handle : null;
}

/**
 * Low-level request with an optional abort handle (AbortToken).
 * The auth token never passes through here: the main process reads it from
 * settings, so a stray string can never be mistaken for an abort handle.
 */
async function netRequest(kind, target, options = {}, abortHandle = null) {
  const gh = bridge();
  const requestId = `r${Date.now().toString(36)}-${++seq}`;
  const handle = asAbortToken(abortHandle);
  handle?.add(requestId);
  try {
    const res = await gh.net.request({ requestId, kind, target, options });
    if (handle?.cancelled) throw new CancelledError();
    if (res.cancelled) throw new CancelledError();
    if (!res.ok) throw new GhError(res.error);
    return res;
  } catch (e) {
    if (handle?.cancelled) throw new CancelledError();
    if (isGhError(e)) throw e;
    throw new GhError({
      code: 'UNKNOWN',
      title: tr('出现未知错误'),
      message: tr('请求在本地处理时出现异常。'),
      hint: tr('请重试；若问题持续出现，请重启 GitHarbor。'),
      detail: String((e && e.message) || e),
    });
  } finally {
    handle?.remove(requestId);
    activeIds.delete(requestId);
  }
}

/** Abort token: lets a view cancel all in-flight requests when it unmounts or reloads. */
export class AbortToken {
  constructor() {
    this.ids = new Set();
    this.cancelled = false;
  }
  add(id) {
    if (this.cancelled) {
      bridge().net.cancel(id).catch(() => {});
      return;
    }
    this.ids.add(id);
  }
  remove(id) {
    this.ids.delete(id);
  }
  cancel() {
    this.cancelled = true;
    const ids = [...this.ids];
    this.ids.clear();
    return Promise.all(ids.map((id) => bridge().net.cancel(id).catch(() => {})));
  }
}

/** API GET: parses JSON and returns { data, meta, fromCache, stale }. */
export async function apiGet(path, options = {}, abortHandle = null) {
  const clean = path.startsWith('/') ? path : `/${path}`;
  const res = await netRequest('api', { path: clean }, {
    fresh: options.fresh === true,
    background: options.background,
    race: options.race === true,
    sequential: options.sequential === true,
    ...(options.ttlMs != null ? { ttlMs: options.ttlMs } : {}),
  }, abortHandle);
  let data = null;
  try {
    const text = base64ToText(res.dataBase64);
    data = JSON.parse(text);
  } catch {
    throw new GhError({
      code: 'INVALID_RESPONSE',
      title: tr('线路返回了无效内容'),
      message: tr('收到的数据无法解析，可能被镜像错误页或网络劫持替换。'),
      hint: tr('请在「线路与设置」中切换或重新测速线路后重试。'),
    });
  }
  return { data, meta: res.meta, fromCache: res.fromCache, stale: res.stale, revalidated: res.revalidated };
}

/** Raw file fetch; returns { bytes, text, contentType, meta, fromCache } */
export async function rawGet(owner, repo, ref, path, options = {}, abortHandle = null) {
  const res = await netRequest('raw', {
    owner, repo, ref, path: path || '',
    ...(options.refType ? { refType: options.refType } : {}),
    ...(options.private ? { private: true } : {}),
  }, {
    fresh: options.fresh === true,
    background: options.background,
    sequential: options.sequential === true,
    ...(options.ttlMs != null ? { ttlMs: options.ttlMs } : {}),
  }, abortHandle);
  const bytes = base64ToBytes(res.dataBase64);
  return {
    bytes,
    dataBase64: res.dataBase64,
    text: new TextDecoder('utf-8', { fatal: false }).decode(bytes),
    contentType: (res.headers && res.headers['content-type']) || (res.meta && res.meta.headers && res.meta.headers['content-type']) || '',
    meta: res.meta,
    fromCache: res.fromCache,
  };
}

// ------------------------------------------------------------- endpoints
export const api = {
  repo(owner, repo, opts = {}, token) {
    return apiGet(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, opts, token);
  },
  readme(owner, repo, opts = {}, token) {
    return apiGet(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`, opts, token);
  },
  latestRelease(owner, repo, opts = {}, token) {
    return apiGet(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases/latest`, opts, token);
  },
  languages(owner, repo, opts = {}, token) {
    return apiGet(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/languages`, opts, token);
  },
  contents(owner, repo, path, ref, opts = {}, token) {
    const clean = String(path || '').replace(/^\/+/, '');
    const suffix = clean ? `/${clean.split('/').map(encodeURIComponent).join('/')}` : '';
    const q = ref ? `?ref=${encodeURIComponent(ref)}` : '';
    return apiGet(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents${suffix}${q}`, opts, token);
  },
  branches(owner, repo, opts = {}, token) {
    return apiGet(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches?per_page=100`, opts, token);
  },
  tags(owner, repo, opts = {}, token) {
    return apiGet(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/tags?per_page=48`, opts, token);
  },
  tree(owner, repo, ref, opts = {}, token) {
    return apiGet(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(ref)}?recursive=1`, opts, token);
  },
  releases(owner, repo, page = 1, perPage = 10, opts = {}, token) {
    return apiGet(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases?per_page=${perPage}&page=${page}`, opts, token);
  },
  releaseByTag(owner, repo, tag, opts = {}, token) {
    return apiGet(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases/tags/${encodeURIComponent(tag)}`, opts, token);
  },
  issues(owner, repo, { state = 'open', sort = 'created', page = 1, perPage = 20 } = {}, opts = {}, token) {
    return apiGet(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?state=${state}&sort=${sort}&direction=desc&per_page=${perPage}&page=${page}`, opts, token);
  },
  pulls(owner, repo, { state = 'open', sort = 'created', page = 1, perPage = 20 } = {}, opts = {}, token) {
    return apiGet(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?state=${state}&sort=${sort}&direction=desc&per_page=${perPage}&page=${page}`, opts, token);
  },
  issue(owner, repo, number, opts = {}, token) {
    return apiGet(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${Number(number)}`, opts, token);
  },
  pull(owner, repo, number, opts = {}, token) {
    return apiGet(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${Number(number)}`, opts, token);
  },
  issueComments(owner, repo, number, page = 1, perPage = 100, opts = {}, token) {
    return apiGet(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${Number(number)}/comments?per_page=${perPage}&page=${page}`, opts, token);
  },
  searchRepos(query, { sort = '', order = 'desc', page = 1, perPage = 20 } = {}, opts = {}, token) {
    const sortPart = sort ? `&sort=${encodeURIComponent(sort)}&order=${order}` : '';
    return apiGet(`/search/repositories?q=${encodeURIComponent(query)}&per_page=${perPage}&page=${page}${sortPart}`, opts, token);
  },
  user(opts = {}, token) {
    return apiGet('/user', opts, token);
  },
  rateLimit(opts = {}, token) {
    return apiGet('/rate_limit', opts, token);
  },
};

export function parseRepoOrThrow(owner, repo) {
  const pair = parseRepoPair(`${owner}/${repo}`);
  if (!pair) throw new GhError({ code: 'REQUEST_FAILED', title: tr('仓库名称无效'), message: tr('仓库名应形如 owner/repo，仅可包含字母、数字、点、连字符与下划线。'), hint: tr('请返回首页重新输入。') });
  return pair;
}

/** Build a query for the "trending" collection: repos created in the last 30 days. */
export function trendingQuery(now = Date.now()) {
  const since = new Date(now - 30 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  return `created:>${since} stars:>80`;
}

export function popularQuery() {
  return 'stars:>30000';
}

// ------------------------------------------------------------- avatars
const avatarState = new Map(); // key -> { status: 'loading'|'done'|'error', dataUrl }
const avatarSubs = new Set();
const avatarQueue = [];
let avatarActive = 0;
const AVATAR_CONCURRENCY = 8;

function avatarKey(id, login) {
  return `${Number(id) || 0}:${login || ''}`;
}

export function subscribeAvatars(fn) {
  avatarSubs.add(fn);
  return () => avatarSubs.delete(fn);
}

function notifyAvatars() {
  for (const fn of avatarSubs) fn();
}

function pumpAvatars() {
  while (avatarActive < AVATAR_CONCURRENCY && avatarQueue.length) {
    const job = avatarQueue.shift();
    const key = avatarKey(job.id, job.login);
    const cur = avatarState.get(key);
    // Only jobs still waiting in the queue should be started.
    if (!cur || cur.status !== 'queued') continue;
    avatarActive += 1;
    avatarState.set(key, { status: 'loading', dataUrl: cur.dataUrl || null });
    bridge().net.avatar({ id: job.id, login: job.login })
      .then((res) => {
        if (res && res.ok && res.dataUrl) {
          avatarState.set(key, { status: 'done', dataUrl: res.dataUrl });
        } else {
          avatarState.set(key, { status: 'error', dataUrl: cur.dataUrl || null });
        }
      })
      .catch(() => {
        avatarState.set(key, { status: 'error', dataUrl: cur.dataUrl || null });
      })
      .finally(() => {
        avatarActive -= 1;
        notifyAvatars();
        pumpAvatars();
      });
  }
}

/** Ensure an avatar is queued; returns the current cached state (queued/loading/done/error). */
export function requestAvatar(id, login) {
  const key = avatarKey(id, login);
  const cur = avatarState.get(key);
  if (cur && cur.status !== 'error') return cur;
  if (cur && cur.status === 'error') {
    // Retry a previously failed avatar once a component mounts again.
    avatarState.set(key, { status: 'queued', dataUrl: cur.dataUrl || null });
    avatarQueue.push({ id, login });
    pumpAvatars();
    return avatarState.get(key);
  }
  avatarState.set(key, { status: 'queued', dataUrl: null });
  avatarQueue.push({ id, login });
  pumpAvatars();
  return avatarState.get(key);
}

export function peekAvatar(id, login) {
  return avatarState.get(avatarKey(id, login)) || null;
}

export function resetAvatarFailures() {
  for (const [key, st] of avatarState) {
    if (st.status === 'error') avatarState.delete(key);
  }
}

// ------------------------------------------------------- external opening
let routeStatus = { quota: null, lastGood: null, routes: [] };
const statusSubs = new Set();

export function updateRouteStatus(status) {
  if (!status) return;
  routeStatus = { ...routeStatus, ...status };
  for (const fn of statusSubs) fn(routeStatus);
}
export function getRouteStatus() {
  return routeStatus;
}
export function subscribeRouteStatus(fn) {
  statusSubs.add(fn);
  return () => statusSubs.delete(fn);
}

const GENERAL_PROXIES = new Set(['ghproxy', 'ghproxy2']);

/** Open a github.com URL in the system browser, via mirror when appropriate. */
export async function openGithubInBrowser(url, settings, { forceOfficial = false } = {}) {
  const gh = bridge();
  const isGithub = /^https:\/\/github\.com\//i.test(url);
  let target = url;
  if (isGithub && !forceOfficial && settings && settings.externalOpen !== 'official') {
    try {
      const st = await gh.net.status();
      const nextStatus = st && st.ok ? st.status : null;
      if (nextStatus) updateRouteStatus(nextStatus);
      const lg = routeStatus.lastGood;
      const routes = (nextStatus && nextStatus.routes) || [];
      const proxy = GENERAL_PROXIES.has(lg && lg.routeId) ? routes.find((r) => r.id === lg.routeId) : null;
      if (proxy && !(lg && lg.routeId === 'direct')) {
        const base = proxy.base || (proxy.id === 'ghproxy' ? 'https://gh-proxy.com' : 'https://ghproxy.net');
        target = `${base}/${url}`;
      }
    } catch { /* fall back to official URL */ }
  }
  return gh.app.openExternal(target);
}

export function openRawInBrowser(url) {
  return bridge().app.openExternal(url);
}

export function copyText(text) {
  return bridge().app.copyText(text);
}

export function appInfo() {
  return bridge().app.info();
}

/** Smart prefetch helper: runs tasks sequentially after idle, never throws. */
export function runPrefetch(tasks) {
  const start = () => {
    let i = 0;
    const next = () => {
      if (i >= tasks.length) return;
      const task = tasks[i++];
      Promise.resolve()
        .then(task)
        .catch(() => {})
        .finally(() => setTimeout(next, 60));
    };
    next();
  };
  if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
    window.requestIdleCallback(start, { timeout: 1800 });
  } else {
    setTimeout(start, 350);
  }
}
