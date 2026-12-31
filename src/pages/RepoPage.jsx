import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  Star, GitFork, Eye, Bookmark, BookmarkCheck, ExternalLink, Copy, Check, ChevronRight, RefreshCw, CircleDot,
  Tag, FolderTree, Info, Scale, Clock, GitBranch, Users, CircleAlert, Rocket, CircleHelp, ArrowUpRight,
  BookOpen, FileText as FileTextIcon,
} from 'lucide-react';
import { api, rawGet, AbortToken, isAbort, openGithubInBrowser, copyText, runPrefetch } from '../api.js';
import { Avatar } from '../components/Avatar.jsx';
import { Markdown } from '../components/Markdown.jsx';
import { ErrorState, EmptyState, SkeletonList, InlineNotice, Spinner } from '../components/ErrorState.jsx';
import { compactNumber, formatNumber, timeAgo, formatDate, licenseName, decodeGithubContent, languageColor, base64ToText, safeJsonParse } from '../shared/format.js';
import { repoUrl, issueUrl, releaseUrl, parseSmartInput } from '../shared/url.js';
import { FilesTab } from './FilesTab.jsx';
import { IssuesTab } from './IssuesTab.jsx';
import { ReleasesTab } from './ReleasesTab.jsx';
import { resolveReadmeUrl, buildRepoPrefetchTasks } from '../repoUtils.js';
import { tr } from '../i18n.js';

const TABS = [
  { id: 'repo', label: '概览', icon: CircleHelp },
  { id: 'files', label: '文件', icon: FolderTree },
  { id: 'issues', label: '问题', icon: CircleDot },
  { id: 'releases', label: '版本发布', icon: Tag },
];

export function RepoPage({ owner, repo, settings, navigate, toast, pageState, rememberState }) {
  const token = settings.token;
  const saved = pageState || {};
  const sameRepo = saved.owner === owner && saved.repo === repo;
  const [data, setData] = useState(sameRepo && saved.data ? saved.data : null);
  const [loading, setLoading] = useState(!(sameRepo && saved.data));
  const [error, setError] = useState(null);
  const [tab, setTab] = useState(sameRepo && saved.tab ? saved.tab : 'repo');
  const [readme, setReadme] = useState(sameRepo ? saved.readme : null); // { status, text, path, source }
  const [readmeError, setReadmeError] = useState(null);
  const [readmeReload, setReadmeReload] = useState(0);
  const [languages, setLanguages] = useState(sameRepo ? saved.languages : null);
  const [latestRelease, setLatestRelease] = useState(sameRepo ? saved.latestRelease : null);
  const [rootContents, setRootContents] = useState(sameRepo ? saved.rootContents : null);
  const [rootError, setRootError] = useState(null);
  const [logoData, setLogoData] = useState(null);
  const [bookmarkBusy, setBookmarkBusy] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [prefetching, setPrefetching] = useState(false);
  const [filesOpenRequest, setFilesOpenRequest] = useState(null);
  const [issuesAction, setIssuesAction] = useState(null);
  const [releasesFocusTag, setReleasesFocusTag] = useState(null);
  const [tabStates, setTabStates] = useState(sameRepo && saved.tabStates ? saved.tabStates : {});
  const seqRef = useRef(0);
  const tokenRef = useRef(null);
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const initialTabRef = useRef({ tab: sameRepo && saved.tab ? saved.tab : 'repo', issueNumber: sameRepo ? saved.issueNumber : null, issuesTab: sameRepo ? saved.issuesTab : null, releaseTag: sameRepo ? saved.releaseTag : null });
  const scrollRef = useRef(typeof document !== 'undefined' ? document.getElementById('content') : null);

  const resetForRepo = () => {
    setData(null);
    setLanguages(null);
    setLatestRelease(null);
    setRootContents(null);
    setReadme(null);
    setLogoData(null);
    setReadmeError(null);
    setRootError(null);
    setFilesOpenRequest(null);
    setIssuesAction(null);
    setReleasesFocusTag(null);
    setTabStates({});
  };

  const handleDeepLink = useCallback((ps) => {
    if (!ps) return;
    if (ps.tab && TABS.some((t) => t.id === ps.tab) && ps.tab !== 'repo') setTab(ps.tab);
    else if (ps.issueNumber || ps.issueAction || ps.issuesTab) setTab('issues');
    else if (ps.releaseTag) setTab('releases');
    if (ps.issueNumber || ps.issueAction) setIssuesAction({ number: Number(ps.issueNumber) || null, isPull: ps.issuesTab === 'pulls', nonce: ps.navNonce || Date.now() });
    if (ps.releaseTag) setReleasesFocusTag(ps.releaseTag);
    if (ps.tab === 'files' && (ps.openFile || ps.path != null || ps.ref)) {
      const dir = ps.openFile ? '' : (ps.path || '');
      setFilesOpenRequest({
        dirPath: dir,
        ref: ps.ref || null,
        file: ps.openFile || null,
        dirOnly: !ps.openFile,
        nonce: ps.navNonce || Date.now(),
      });
    }
  }, []);

  const loadAll = useCallback(async ({ fresh = false, isRefresh = false } = {}) => {
    if (tokenRef.current) tokenRef.current.cancel();
    tokenRef.current = new AbortToken();
    const myToken = tokenRef.current;
    const seq = ++seqRef.current;
    if (!isRefresh) {
      setLoading((prev) => {
        if (!data) return true;
        return prev;
      });
    }
    setError(null);
    // If cache exists and fresh requested, keep old content while refreshing quietly.
    try {
      const repoRes = await api.repo(owner, repo, { fresh }, myToken);
      if (seq !== seqRef.current) return;
      setData(repoRes.data);
      setError(null);
      setLoading(false);
      setReadmeReload((n) => n + 1);
    } catch (e) {
      if (isAbort(e) || seq !== seqRef.current) return;
      if (!data || fresh) setError(e);
      setLoading(false);
      return;
    }
    // Secondary resources run in parallel and fail independently.
    const [langRes, relRes, rootRes] = await Promise.allSettled([
      api.languages(owner, repo, {}, myToken),
      api.latestRelease(owner, repo, {}, myToken),
      api.contents(owner, repo, '', null, {}, myToken),
    ]);
    if (seq !== seqRef.current || myToken.cancelled) return;
    if (langRes.status === 'fulfilled') setLanguages(langRes.value.data || {});
    if (relRes.status === 'fulfilled') {
      // Some repos return 404 here when no release exists, or invalid JSON for empty bodies.
      const r = relRes.value.data;
      setLatestRelease(r && typeof r === 'object' && r.tag_name ? r : null);
    } else {
      setLatestRelease(null);
    }
    if (rootRes.status === 'fulfilled') {
      setRootContents(Array.isArray(rootRes.value.data) ? rootRes.value.data : []);
      setRootError(null);
    } else {
      setRootError(rootRes.reason);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, repo, token]);

  // Primary load on repo/token change
  useEffect(() => {
    resetForRepo();
    setError(null);
    setLoading(true);
    loadAll();
    return () => {
      seqRef.current += 1;
      if (tokenRef.current) tokenRef.current.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, repo, token, retryTick]);

  // Apply deep links after repo data is known
  const appliedNonceRef = useRef(null);
  useEffect(() => {
    if (pageState && pageState.navNonce && pageState.navNonce !== appliedNonceRef.current) {
      appliedNonceRef.current = pageState.navNonce;
      handleDeepLink(pageState);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageState && pageState.navNonce]);

  // README loading: API first (supports private), fallback to common raw filenames.
  useEffect(() => {
    if (!data) return undefined;
    let alive = true;
    const myToken = new AbortToken();
    const branch = data.default_branch || 'main';
    setReadmeError(null);
    setReadme((prev) => ({ ...(prev || {}), status: prev && prev.text ? 'refreshing' : 'loading' }));
    (async () => {
      try {
        const res = await api.readme(owner, repo, {}, myToken);
        if (!alive) return;
        const r = res.data;
        let text = decodeGithubContent(r && r.content);
        let path = (r && r.path) || 'README.md';
        // Very large READMEs or missing content field: fetch raw
        if (!text && r && r.download_url) {
          const raw = await rawGet(owner, repo, branch, path, {}, myToken);
          if (!alive) return;
          text = raw.text;
        }
        setReadme({ status: 'ready', text, path, source: 'api', branch });
      } catch (e) {
        if (!alive || isAbort(e)) return;
        const code = e.info && e.info.code;
        if (code === 'NOT_FOUND') {
          // Try raw common README filenames (works even when contents API returns 404 for odd cases)
          const candidates = ['README.md', 'README.markdown', 'readme.md', 'README.rst', 'README.txt', 'README'];
          let found = null;
          for (const cand of candidates) {
            try {
              const raw = await rawGet(owner, repo, branch, cand, {}, myToken);
              if (raw.bytes.length > 0) { found = { path: cand, text: raw.text }; break; }
            } catch (err) {
              if (err && err.info && err.info.code === 'NOT_FOUND') continue;
            }
          }
          if (!alive) return;
          if (found) setReadme({ status: 'ready', text: found.text, path: found.path, source: 'raw', branch });
          else setReadme({ status: 'none' });
        } else {
          // Network error: show friendly inline error inside the README card, never blocks the repo header.
          setReadmeError(e);
          setReadme({ status: 'error', branch });
        }
      }
    })();
    return () => { alive = false; myToken.cancel(); };
  }, [owner, repo, data, readmeReload, token]);

  // Repository logo (optional, best effort): .github/logo.png or logo.png at root
  useEffect(() => {
    if (!data) return undefined;
    let alive = true;
    const branch = data.default_branch || 'main';
    (async () => {
      const candidates = ['.github/logo.png', 'assets/logo.png', 'logo.png'];
      for (const p of candidates) {
        try {
          const raw = await rawGet(owner, repo, branch, p, { maxBytes: 200 * 1024, private: data.private === true, ttlMs: 30 * 60 * 1000 }, null);
          if (!alive) return;
          if (raw.bytes.length > 0 && raw.bytes.length < 200 * 1024) {
            const ct = raw.contentType.startsWith('image/') ? raw.contentType.split(';')[0] : 'image/png';
            setLogoData(`data:${ct};base64,${raw.dataBase64}`);
            return;
          }
        } catch { /* try next candidate */ }
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, repo, data]);

  // Idle prefetch: README + recursive file tree so tab switches feel instant
  useEffect(() => {
    if (!data) return undefined;
    let cancelled = false;
    setPrefetching(true);
    const branch = data.default_branch || 'main';
    const tasks = [
      async () => { await api.readme(owner, repo, {}, token); },
      ...buildRepoPrefetchTasks({ owner, repo, repoData: data, contents: rootContents, token, path: '', ref: branch }),
      async () => { await api.releases(owner, repo, 1, 15, {}, token); },
      async () => { await api.issues(owner, repo, { state: 'open', sort: 'created', page: 1, perPage: 15 }, {}, token); },
    ];
    const run = () => {
      let i = 0;
      const next = () => {
        if (cancelled || i >= tasks.length) { if (!cancelled) setPrefetching(false); return; }
        const task = tasks[i++];
        Promise.resolve().then(task).catch(() => {}).finally(() => setTimeout(next, 80));
      };
      next();
    };
    let idleId = null;
    if ('requestIdleCallback' in window) idleId = window.requestIdleCallback(run, { timeout: 1200 });
    else idleId = setTimeout(run, 300);
    return () => {
      cancelled = true;
      if (idleId && 'cancelIdleCallback' in window) window.cancelIdleCallback(idleId);
      else clearTimeout(idleId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data && data.id, rootContents && rootContents.length, token]);

  // Save state for back/forward navigation
  useEffect(() => {
    rememberState({
      owner, repo, data, readme, languages, latestRelease, rootContents, tab, tabStates,
      issueNumber: initialTabRef.current.issueNumber || null,
      issuesTab: initialTabRef.current.issuesTab || null,
      releaseTag: initialTabRef.current.releaseTag || null,
      navNonce: pageState && pageState.navNonce ? pageState.navNonce : undefined,
      openFile: pageState ? pageState.openFile : undefined,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, repo, data, readme, languages, latestRelease, rootContents, tab, tabStates]);

  // Record recent visited repos in settings (debounced, deduped)
  useEffect(() => {
    if (!data) return undefined;
    const t = setTimeout(() => {
      const list = (settings.recent || []).filter((r) => !(r.owner === owner && r.repo === repo));
      const next = [{ owner, repo, ts: Date.now() }, ...list].slice(0, 8);
      window.gh.settings.update({ recent: next }).catch(() => {});
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, repo, data && data.id]);

  const setTabState = useCallback((key, value) => {
    setTabStates((prev) => {
      const next = { ...prev, [key]: value };
      return next;
    });
  }, []);

  if (loading && !data) {
    return (
      <div className="page">
        <div className="skeleton" style={{ height: 168, borderRadius: 18, marginBottom: 14 }} />
        <div className="repo-tab-body">
          <div className="card card-pad">
            <div className="skeleton sk-title" />
            <div className="skeleton sk-line" style={{ width: '94%' }} />
            <div className="skeleton sk-line" style={{ width: '88%' }} />
            <div className="skeleton sk-line" style={{ width: '70%' }} />
            <div className="skeleton" style={{ height: 160, borderRadius: 12, marginTop: 16 }} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="skeleton" style={{ height: 150, borderRadius: 14 }} />
            <div className="skeleton" style={{ height: 110, borderRadius: 14 }} />
          </div>
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="page">
        <div className="breadcrumb" style={{ marginBottom: 12 }}>
          <button type="button" onClick={() => navigate({ view: 'home' })}>{tr('发现')}</button>
          <ChevronRight size={12} className="sep" />
          <span className="cur">{owner} / {repo}</span>
        </div>
        <ErrorState
          error={error}
          onRetry={() => setRetryTick((n) => n + 1)}
          onOpenSettings={() => navigate({ view: 'settings' })}
          onBack={() => navigate({ view: 'home' })}
          backLabel={tr('返回发现')}
          extraActions={(
            <button type="button" className="btn sm" onClick={() => openGithubInBrowser(repoUrl(owner, repo), settings, { forceOfficial: false })}><ExternalLink size={13} /> {tr('在浏览器打开仓库页')}</button>
          )}
        />
      </div>
    );
  }
  if (!data) return null;

  const defaultBranch = data.default_branch || 'main';
  const isBookmarked = (settings.bookmarks || []).some((b) => b.owner === owner && b.repo === repo);
  const toggleBookmark = async () => {
    if (bookmarkBusy) return;
    setBookmarkBusy(true);
    try {
      const next = isBookmarked
        ? settings.bookmarks.filter((b) => !(b.owner === owner && b.repo === repo))
        : [{ owner, repo, addedAt: Date.now() }, ...(settings.bookmarks || [])].slice(0, 60);
      await window.gh.settings.update({ bookmarks: next });
      toast(tr(isBookmarked ? '已取消收藏' : '已收藏该仓库'), 'ok');
    } finally {
      setBookmarkBusy(false);
    }
  };

  const langEntries = Object.entries(languages || {}).sort((a, b) => b[1] - a[1]);
  const totalLangBytes = langEntries.reduce((sum, [, v]) => sum + v, 0) || 1;
  const currentTabMeta = TABS.find((t) => t.id === tab) || TABS[0];

  const scrollToTop = () => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    const el = document.getElementById('content');
    if (el) el.scrollTop = 0;
  };

  const openDeepFile = (ps) => {
    handleDeepLink({ ...ps, navNonce: `local-${Date.now()}-${Math.random()}` });
    if (ps.tab === 'files') setTab('files');
    scrollToTop();
  };

  const onMarkdownLink = async (url) => {
    // Keep users in-app for repository files/issues/releases links.
    const smart = parseSmartInput(url);
    if (smart && smart.owner && smart.repo) {
      const same = smart.owner.toLowerCase() === owner.toLowerCase() && smart.repo.toLowerCase() === repo.toLowerCase();
      if (same && smart.view === 'files') {
        openDeepFile({ tab: 'files', ref: smart.ref, openFile: smart.openFile || null, path: smart.path || '' });
        return;
      }
      if (same && smart.view === 'issues') {
        if (smart.issueNumber) setIssuesAction({ number: smart.issueNumber, isPull: smart.issuesTab === 'pulls', nonce: Date.now() });
        setTab('issues');
        scrollToTop();
        return;
      }
      if (same && smart.view === 'releases') {
        if (smart.releaseTag) setReleasesFocusTag(smart.releaseTag);
        setTab('releases');
        scrollToTop();
        return;
      }
      if (same) { setTab('repo'); return; }
    }
    openGithubInBrowser(url, settings);
  };

  const resolveReadme = (href) => resolveReadmeUrl(owner, repo, defaultBranch, (readme && readme.path) || 'README.md', href);

  return (
    <div className="page">
      <div className="breadcrumb" style={{ marginBottom: 12 }}>
        <button type="button" onClick={() => navigate({ view: 'home' })}>{tr('发现')}</button>
        <ChevronRight size={12} className="sep" />
        <button type="button" onClick={() => navigate({ view: 'search', q: owner })}>{owner}</button>
        <ChevronRight size={12} className="sep" />
        <span className="cur">{repo}</span>
        <span className="spacer" />
        {prefetching && <span className="tiny faint" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><Spinner size={11} /> {tr('正在后台预载文件树与 Issues…')}</span>}
      </div>

      <section className="repo-header">
        <div className="repo-header-main">
          <Avatar id={data.owner && data.owner.id} login={data.owner && data.owner.login} size="xl" className="repo-card-avatar" />
          <div className="repo-title-wrap">
            <div className="repo-title">
              <span className="owner">{data.owner ? data.owner.login : owner} /</span>
              <span>{data.name || repo}</span>
              {data.private && <span className="chip" style={{ height: 22 }}>{tr('私有')}</span>}
              {data.fork && <span className="chip" style={{ height: 22 }}>Fork</span>}
              {data.archived && <span className="chip red" style={{ height: 22 }}>{tr('已归档')}</span>}
            </div>
            {data.description && <div className="repo-desc">{data.description}</div>}
            <div className="row gap-12 wrap" style={{ marginTop: 11, fontSize: 12.5, color: 'var(--muted)' }}>
              {data.owner && (
                <button type="button" className="btn ghost sm" style={{ height: 24, padding: '0 6px', marginLeft: -6, fontWeight: 600 }} onClick={() => openGithubInBrowser(repoUrl(owner, repo), settings)} title={tr('查看所有者主页')}>
                  <Users size={13} /> {data.owner.login}
                </button>
              )}
              {data.homepage && /^https?:\/\//i.test(data.homepage) && (
                <button type="button" className="btn ghost sm" style={{ height: 24, padding: '0 6px', fontWeight: 600 }} onClick={() => openGithubInBrowser(data.homepage, settings)}>
                  <ExternalLink size={13} /> {String(data.homepage).replace(/^https?:\/\//, '').replace(/\/$/, '')}
                </button>
              )}
              {data.created_at && <span>{tr('创建于 {date}', { date: formatDate(data.created_at) })}</span>}
            </div>
            {Array.isArray(data.topics) && data.topics.length > 0 && (
              <div className="repo-topics">
                {data.topics.slice(0, 10).map((t) => (
                  <button key={t} type="button" className="topic-tag" style={{ border: 0, cursor: 'pointer' }} onClick={() => navigate({ view: 'search', q: `topic:${t}` })} title={tr('搜索主题 {topic}', { topic: t })}># {t}</button>
                ))}
              </div>
            )}
          </div>
          <div className="repo-actions">
            <button type="button" className={`btn ${isBookmarked ? 'amber' : ''}`} onClick={toggleBookmark} disabled={bookmarkBusy}>
              {isBookmarked ? <BookmarkCheck size={15} /> : <Bookmark size={15} />} {tr(isBookmarked ? '已收藏' : '收藏')}
            </button>
            <button type="button" className="btn" onClick={() => openGithubInBrowser(repoUrl(owner, repo), settings)}>
              <ExternalLink size={15} /> {tr('在 GitHub 打开')}
            </button>
          </div>
        </div>
        <div className="stat-strip">
          <div className="stat-cell">
            <span className="k"><Star size={12} /> {tr('星标')}</span>
            <span className="v"><Star size={15} color="var(--amber-deep)" /> {formatNumber(data.stargazers_count)}</span>
            <span className="sub">{tr('GitHub 用户收藏')}</span>
          </div>
          <div className="stat-cell">
            <span className="k"><Eye size={12} /> {tr('关注')}</span>
            <span className="v"><Eye size={15} color="var(--muted)" /> {formatNumber(data.subscribers_count || 0)}</span>
            <span className="sub">{tr('Watch 该仓库')}</span>
          </div>
          <div className="stat-cell">
            <span className="k"><GitFork size={12} /> {tr('分叉')}</span>
            <span className="v"><GitFork size={15} color="var(--muted)" /> {formatNumber(data.forks_count)}</span>
            <span className="sub">{tr('Fork 数量')}</span>
          </div>
          <div className="stat-cell">
            <span className="k"><CircleDot size={12} /> {tr('开放问题')}</span>
            <span className="v"><CircleDot size={15} color="var(--green)" /> {formatNumber(data.open_issues_count)}</span>
            <span className="sub">{tr('包含 Pull Requests')}</span>
          </div>
          <div className="stat-cell">
            <span className="k"><GitBranch size={12} /> {tr('默认分支')}</span>
            <span className="v small mono">{defaultBranch}</span>
            <span className="sub">{data.license ? tr('许可证 {name}', { name: licenseName(data.license) }) : tr('未声明许可证')}</span>
          </div>
        </div>
      </section>

      <div className="repo-tabs" role="tablist" aria-label={tr('仓库内容')}>
        {TABS.map((t) => {
          const Icon = t.icon;
          let badge = null;
          if (t.id === 'issues' && data.open_issues_count > 0) badge = compactNumber(data.open_issues_count);
          if (t.id === 'releases' && latestRelease) badge = latestRelease.tag_name.slice(0, 12);
          return (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`repo-tab ${tab === t.id ? 'active' : ''}`} onClick={() => { setTab(t.id); if (scrollRef.current) scrollRef.current.scrollTop = 0; }}>
              <Icon size={15} /> {tr(t.label)}
              {badge != null && <span className="tab-n">{badge}</span>}
            </button>
          );
        })}
      </div>

      {tab === 'repo' && (
        <div className="repo-tab-body">
          <div className="repo-main">
            {latestRelease && (
              <button type="button" className="release-banner" onClick={() => { setReleasesFocusTag(latestRelease.tag_name); setTab('releases'); }}>
                <span className="icon-wrap"><Rocket size={19} /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className="tag" style={{ display: 'block' }}>{tr('最新发布 · {tag}', { tag: latestRelease.tag_name })} {latestRelease.prerelease ? tr('（预发布）') : ''}</span>
                  <span className="name" style={{ display: 'block' }}>{latestRelease.name || latestRelease.tag_name}</span>
                </span>
                <span className="when">{latestRelease.published_at ? timeAgo(latestRelease.published_at) : ''}</span>
                <ChevronRight size={17} color="var(--amber-deep)" />
              </button>
            )}

            <div className="card readme-card">
              <div className="readme-head">
                <BookOpen size={15} className="readme-ic" />
                <span>{readme && readme.path ? readme.path : 'README'}</span>
                {readme && readme.source === 'raw' && <span className="chip" style={{ height: 21, fontSize: 11 }}>{tr('原始文件回退')}</span>}
                <span className="spacer" />
                {readme && readme.path && (
                  <button type="button" className="btn ghost sm" onClick={() => openDeepFile({ tab: 'files', ref: defaultBranch, openFile: readme.path })}>
                    <FolderTree size={13} /> {tr('在文件标签中查看')}
                  </button>
                )}
              </div>
              <div className="readme-body">
                {(!readme || readme.status === 'loading') && (
                  <div>
                    <div className="skeleton sk-title" />
                    <div className="skeleton sk-line" style={{ width: '94%' }} />
                    <div className="skeleton sk-line" style={{ width: '88%' }} />
                    <div className="skeleton sk-line" style={{ width: '62%' }} />
                    <div className="skeleton" style={{ height: 110, borderRadius: 12, marginTop: 14 }} />
                  </div>
                )}
                {readme && readme.status === 'error' && (
                  <ErrorState
                    compact
                    error={readmeError}
                    onRetry={() => setReadmeReload((n) => n + 1)}
                    onOpenSettings={() => navigate({ view: 'settings' })}
                    extraActions={<button type="button" className="btn sm" onClick={() => openGithubInBrowser(repoUrl(owner, repo), settings)}><ExternalLink size={13} /> {tr('在浏览器查看 README')}</button>}
                  />
                )}
                {readme && readme.status === 'none' && (
                  <EmptyState
                    icon={BookOpen}
                    title={tr('这个仓库没有 README')}
                    description={tr('维护者没有在根目录放置说明文档。你可以切换到「文件」标签浏览源码，或查看下方仓库信息。')}
                    action={<button type="button" className="btn sm" style={{ marginTop: 8 }} onClick={() => setTab('files')}><FolderTree size={13} /> {tr('浏览源码文件')}</button>}
                  />
                )}
                {readme && readme.text && (
                  <Markdown
                    source={readme.text}
                    resolveUrl={resolveReadme}
                    onOpenLink={onMarkdownLink}
                    onCopyCode={async (code) => { await copyText(code); toast(tr('已复制代码块'), 'ok'); }}
                  />
                )}
              </div>
            </div>
          </div>

          <aside className="repo-aside">
            <div className="side-card">
              <h4>{tr('关于')}</h4>
              <div className="about-text">{data.description || tr('这个仓库还没有填写简介。')}</div>
              {langEntries.length > 0 && (
                <>
                  <div className="lang-bar">
                    {langEntries.slice(0, 8).map(([name, bytes]) => (
                      <span key={name} style={{ width: `${Math.max(1.5, (bytes / totalLangBytes) * 100)}%`, background: languageColor(name) }} title={`${name} ${((bytes / totalLangBytes) * 100).toFixed(1)}%`} />
                    ))}
                  </div>
                  <div className="lang-legends">
                    {langEntries.slice(0, 5).map(([name, bytes]) => (
                      <div key={name} className="lang-legend">
                        <span className="lang-dot" style={{ background: languageColor(name) }} />
                        <span>{name}</span>
                        <span className="pct">{((bytes / totalLangBytes) * 100).toFixed(1)}%</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
              <div style={{ marginTop: 12 }}>
                {data.license && (
                  <div className="info-row"><Scale size={14} /><span className="k">{tr('许可证')}</span><span className="v">{licenseName(data.license)}</span></div>
                )}
                {data.homepage && <div className="info-row"><ExternalLink size={14} /><span className="k">{tr('主页')}</span><span className="v">{String(data.homepage).replace(/^https?:\/\//, '')}</span></div>}
                <div className="info-row"><Star size={14} /><span className="k">{tr('星标')}</span><span className="v">{formatNumber(data.stargazers_count)}</span></div>
                <div className="info-row"><GitFork size={14} /><span className="k">{tr('分叉')}</span><span className="v">{formatNumber(data.forks_count)}</span></div>
                <div className="info-row"><GitBranch size={14} /><span className="k">{tr('分支')}</span><span className="v mono">{defaultBranch}</span></div>
                <div className="info-row"><Clock size={14} /><span className="k">{tr('更新')}</span><span className="v">{data.pushed_at ? tr('{ago}（{date}）', { ago: timeAgo(data.pushed_at), date: formatDate(data.pushed_at) }) : '—'}</span></div>
                <div className="info-row"><Clock size={14} /><span className="k">{tr('创建')}</span><span className="v">{formatDate(data.created_at)}</span></div>
                <div className="info-row"><Info size={14} /><span className="k">{tr('大小')}</span><span className="v">{compactNumber(data.size)} KB</span></div>
              </div>
            </div>

            <div className="side-card">
              <h4>{tr('克隆与链接')}</h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {[
                  ['HTTPS', data.clone_url || `${repoUrl(owner, repo)}.git`],
                  ['SSH', data.ssh_url || `git@github.com:${owner}/${repo}.git`],
                ].map(([label, value]) => (
                  <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius: 9, padding: '7px 8px 7px 11px' }}>
                    <span className="tiny strong" style={{ width: 44, color: 'var(--muted)' }}>{label}</span>
                    <span className="mono truncate" style={{ flex: 1, fontSize: 11, color: 'var(--ink-2)' }} title={value}>{value}</span>
                    <button type="button" className="icon-btn sm" title={tr('复制 {label} 地址', { label })} aria-label={tr('复制 {label} 地址', { label })} onClick={async () => { await copyText(value); toast(tr('已复制 {label} 地址', { label }), 'ok'); }}><Copy size={13} /></button>
                  </div>
                ))}
                <button type="button" className="btn sm" style={{ marginTop: 3 }} onClick={async () => { await copyText(repoUrl(owner, repo)); setCopiedUrl(true); setTimeout(() => setCopiedUrl(false), 1500); toast(tr('已复制仓库链接'), 'ok'); }}>
                  {copiedUrl ? <Check size={13} /> : <Copy size={13} />} {tr('复制仓库链接')}
                </button>
              </div>
            </div>

            {rootContents && rootContents.length > 0 && (
              <div className="side-card">
                <h4>{tr('根目录速览')}</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {rootContents.slice(0, 7).map((item) => (
                    <button key={item.sha || item.name} type="button" className="tree-row" style={{ padding: '5px 7px' }} onClick={() => openDeepFile(item.type === 'dir' ? { tab: 'files', ref: defaultBranch, path: item.path } : { tab: 'files', ref: defaultBranch, openFile: item.path })}>
                      <span className={`tree-ic ${item.type === 'dir' ? 'dir' : ''}`}>{item.type === 'dir' ? <FolderTree size={14} /> : <FileTextIcon />}</span>
                      <span className="tree-name">{item.name}</span>
                      <ChevronRight size={13} color="var(--faint)" />
                    </button>
                  ))}
                </div>
                {rootContents.length > 7 && (
                  <button type="button" className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => setTab('files')}>{tr('查看全部 {n} 项', { n: rootContents.length })} <ArrowUpRight size={13} /></button>
                )}
              </div>
            )}
          </aside>
        </div>
      )}

      {tab === 'files' && (
        <FilesTab
          key={`files:${owner}/${repo}`}
          owner={owner}
          repo={repo}
          repoData={data}
          defaultBranch={defaultBranch}
          settings={settings}
          toast={toast}
          navigate={navigate}
          openRequest={filesOpenRequest}
          onRequestHandled={() => setFilesOpenRequest(null)}
          savedState={tabStates.files || (sameRepo && saved.filesState) || null}
          rememberState={(s) => setTabState('files', s)}
        />
      )}
      {tab === 'issues' && (
        <IssuesTab
          key={`issues:${owner}/${repo}`}
          owner={owner}
          repo={repo}
          repoData={data}
          settings={settings}
          navigate={navigate}
          toast={toast}
          issueAction={issuesAction}
          onActionHandled={() => setIssuesAction(null)}
          savedState={tabStates.issues || null}
          rememberState={(s) => setTabState('issues', s)}
        />
      )}
      {tab === 'releases' && (
        <ReleasesTab
          key={`releases:${owner}/${repo}`}
          owner={owner}
          repo={repo}
          settings={settings}
          navigate={navigate}
          toast={toast}
          focusTag={releasesFocusTag}
          onFocusHandled={() => {}}
          savedState={tabStates.releases || null}
          rememberState={(s) => setTabState('releases', s)}
        />
      )}
    </div>
  );
}

