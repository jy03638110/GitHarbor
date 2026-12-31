import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search, Compass, Bookmark, Settings, Minus, Square, X, ArrowLeft, ArrowRight, Home, RefreshCw, Wifi, WifiOff, Copy,
  Check, CircleAlert, Info, KeyRound, Route, Sparkles, ChevronRight, ExternalLink, Clock, BookmarkCheck, Trash2, Activity, PlugZap,
  PanelLeftClose, PanelLeftOpen, Download,
} from 'lucide-react';
import { BrandMark, BrandLockup } from './components/brand.jsx';
import { Avatar } from './components/Avatar.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { SearchPage } from './pages/SearchPage.jsx';
import { RepoPage } from './pages/RepoPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';
import { DownloadsPage } from './pages/DownloadsPage.jsx';
import { Modal } from './components/Modal.jsx';
import { parseSmartInput, smartToEntry } from './shared/url.js';
import { formatResetShort } from './shared/format.js';
import { updateRouteStatus, subscribeRouteStatus, getRouteStatus, openGithubInBrowser } from './api.js';
import { useDownloadHistory } from './downloads.js';

const EMPTY_SETTINGS = {
  token: '', routes: [], routeMode: 'auto', manualRoute: null, fastMode: true, pageSize: 20, defaultFeed: 'trending',
  externalOpen: 'auto', bookmarks: [], recent: [], downloads: [], windowBounds: null, tokenConfigured: false, sidebarCollapsed: false,
};

const VIEW_TITLES = { home: '发现', search: '搜索', repo: '仓库', settings: '线路与设置', downloads: '下载管理' };

function routeKeyFor(entry, pages) {
  if (!entry) return '';
  if (entry.key) return entry.key;
  const { view, owner, repo, q, tab, issueNumber, releaseTag, openFile, ref, path, navNonce } = entry;
  if (view === 'repo') {
    return `repo:${owner}/${repo}:${tab || 'repo'}:${issueNumber || ''}:${releaseTag || ''}:${openFile || ''}:${tab === 'files' ? `${ref || ''}:${path || ''}:${navNonce || ''}` : ''}`;
  }
  if (view === 'search') return `search:${q}`;
  return view;
}

function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  // Smart-input descriptors carry their own `view` namespace; map them first.
  const mapped = raw.type === 'repo' ? smartToEntry(raw) : raw;
  const out = { ...mapped };
  if (!out.view || !['home', 'search', 'repo', 'settings', 'downloads'].includes(out.view)) out.view = 'home';
  if (out.view === 'repo') {
    if (!out.owner || !out.repo) return null;
    if (!out.tab && (out.issueNumber || out.issueAction || out.issuesTab)) out.tab = 'issues';
    if (!out.tab && out.releaseTag) out.tab = 'releases';
    if (!out.tab && (out.openFile || out.ref || out.path)) out.tab = 'files';
  }
  if (out.view === 'search' && !out.q) return null;
  return out;
}

export default function App() {
  const [settings, setSettings] = useState(EMPTY_SETTINGS);
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [address, setAddress] = useState('');
  const [addressFocused, setAddressFocused] = useState(false);
  const [searchFocusSignal, setSearchFocusSignal] = useState(0);
  const [toasts, setToasts] = useState([]);
  const [routeStatus, setRouteStatus] = useState({ quota: null, lastGood: null, routes: [] });
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [maximized, setMaximized] = useState(false);
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const [pageRetry, setPageRetry] = useState(0);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const pageCacheRef = useRef({});
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const historyRef = useRef({ entries: [], index: -1 });
  const addressInputRef = useRef(null);
  const contentRef = useRef(null);
  const navSeqRef = useRef(0);
  const pointerNavRef = useRef(0);
  const downloadHistory = useDownloadHistory();

  // ------------------------------------------------------------ toasts
  const toast = useCallback((message, kind = 'info') => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, kind }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3200);
  }, []);

  // Normalized route-status updates: callers may pass null (e.g. "stale, refetch"),
  // which must never leave the shared status object in an invalid shape.
  const applyRouteStatus = useCallback((status) => {
    if (!status || typeof status !== 'object') {
      window.gh?.net.status().then((st) => {
        if (st && st.ok && st.status) applyRouteStatus(st.status);
      }).catch(() => {});
      return;
    }
    const norm = {
      quota: status.quota || null,
      lastGood: status.lastGood || null,
      routes: Array.isArray(status.routes) ? status.routes : [],
    };
    updateRouteStatus(norm);
    setRouteStatus(norm);
  }, []);

  // ------------------------------------------------------------ boot
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (!window.gh) {
          setBootError('未检测到桌面服务。请通过 GitHarbor.exe 启动应用，而不是在浏览器中直接打开页面。');
          setReady(true);
          return;
        }
        const res = await window.gh.settings.get();
        if (!alive) return;
        if (res && res.ok && res.settings) {
          setSettings({ ...EMPTY_SETTINGS, ...res.settings });
        }
        const st = await window.gh.net.status().catch(() => null);
        if (alive && st && st.ok && st.status) {
          applyRouteStatus(st.status);
        }
        window.gh.win.isMaximized().then((r) => { if (alive && r && r.ok) setMaximized(r.maximized); }).catch(() => {});
      } catch (e) {
        if (alive) setBootError('读取本地设置失败：' + String((e && e.message) || e));
      } finally {
        if (alive) setReady(true);
      }
    })();
    return () => { alive = false; };
  }, []);

  // Subscribe to main-process events
  useEffect(() => {
    if (!window.gh) return undefined;
    const offs = [
      window.gh.events.on('settings:changed', (p) => {
        if (p && p.settings) setSettings({ ...EMPTY_SETTINGS, ...p.settings });
      }),
      window.gh.events.on('quota', (q) => {
        setRouteStatus((prev) => {
          const next = { ...prev, quota: q };
          updateRouteStatus(next);
          return next;
        });
      }),
      window.gh.events.on('route:status', (ev) => {
        setRouteStatus((prev) => {
          const routes = Array.isArray(prev.routes) ? prev.routes : [];
          const idx = routes.findIndex((r) => r.id === ev.routeId);
          const nextRoutes = idx >= 0
            ? routes.map((r, i) => (i === idx ? { ...r, stat: { ms: ev.ms, ok: ev.ok, ts: ev.ts, code: ev.code } } : r))
            : routes;
          const next = { ...prev, routes: nextRoutes };
          updateRouteStatus(next);
          return next;
        });
      }),
      window.gh.events.on('cache:updated', () => {
        // Snapshot freshness improved silently; views own their rendering.
      }),
    ];
    return () => offs.forEach((off) => { try { off(); } catch { /* ignore */ } });
  }, []);

  // Track online/offline
  useEffect(() => {
    const on = () => { setOnline(true); toast('网络已恢复连接', 'ok'); };
    const off = () => { setOnline(false); toast('网络连接已断开，部分内容可能无法加载', 'warn'); };
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, [toast]);

  // ------------------------------------------------------------ navigation
  const currentEntry = historyIndex >= 0 && historyIndex < history.length ? history[historyIndex] : null;

  const navigate = useCallback((raw, opts = {}) => {
    const entry = normalizeEntry(raw);
    if (!entry) return;
    const h = historyRef.current;
    let newEntries;
    let newIndex;
    if (opts.replace && h.index >= 0) {
      newEntries = h.entries.slice(0, h.index).concat([entry], h.entries.slice(h.index + 1));
      newIndex = h.index;
    } else if (h.index >= 0 && routeKeyFor(h.entries[h.index], pageCacheRef.current) === routeKeyFor(entry, pageCacheRef.current) && !opts.force) {
      // Same logical view: still allow tab/deep-link focus changes.
      newEntries = h.entries.slice(0, h.index).concat([entry], h.entries.slice(h.index + 1));
      newIndex = h.index;
    } else {
      newEntries = h.entries.slice(0, h.index + 1).concat([entry]);
      newIndex = newEntries.length - 1;
      // Cap history depth to keep memory bounded
      if (newEntries.length > 80) newEntries = newEntries.slice(newEntries.length - 80);
      newIndex = newEntries.length - 1;
    }
    historyRef.current = { entries: newEntries, index: newIndex };
    setHistory(newEntries);
    setHistoryIndex(newIndex);
    if (!opts.keepScroll && contentRef.current) contentRef.current.scrollTop = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goBack = useCallback(() => {
    const h = historyRef.current;
    if (h.index <= 0) return;
    const idx = h.index - 1;
    historyRef.current = { entries: h.entries, index: idx };
    setHistory(h.entries);
    setHistoryIndex(idx);
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, []);

  const goForward = useCallback(() => {
    const h = historyRef.current;
    if (h.index >= h.entries.length - 1) return;
    const idx = h.index + 1;
    historyRef.current = { entries: h.entries, index: idx };
    setHistory(h.entries);
    setHistoryIndex(idx);
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, []);

  // Mouse side buttons can reach us through two channels (main-process
  // 'app-command' and DOM mouseup button 3/4); collapse duplicates within 150ms
  // so one physical click never skips two history entries.
  const triggerPointerNav = useCallback((dir) => {
    const now = Date.now();
    if (now - pointerNavRef.current < 150) return;
    pointerNavRef.current = now;
    if (dir === 'back') goBack();
    else goForward();
  }, [goBack, goForward]);

  useEffect(() => {
    if (!window.gh) return undefined;
    const offBack = window.gh.events.on('nav:back', () => triggerPointerNav('back'));
    const offForward = window.gh.events.on('nav:forward', () => triggerPointerNav('forward'));
    return () => {
      try { offBack(); } catch { /* ignore */ }
      try { offForward(); } catch { /* ignore */ }
    };
  }, [triggerPointerNav]);

  useEffect(() => {
    const isSideButton = (e) => e.button === 3 || e.button === 4;
    const onMouseDown = (e) => { if (isSideButton(e)) e.preventDefault(); };
    const onMouseUp = (e) => {
      if (!isSideButton(e)) return;
      e.preventDefault();
      e.stopPropagation();
      triggerPointerNav(e.button === 3 ? 'back' : 'forward');
    };
    const onAuxClick = (e) => { if (isSideButton(e)) { e.preventDefault(); e.stopPropagation(); } };
    window.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('mouseup', onMouseUp, true);
    window.addEventListener('auxclick', onAuxClick, true);
    return () => {
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('mouseup', onMouseUp, true);
      window.removeEventListener('auxclick', onAuxClick, true);
    };
  }, [triggerPointerNav]);

  const sidebarCollapsed = Boolean(settings.sidebarCollapsed);
  const toggleSidebar = useCallback(() => {
    const next = !settingsRef.current.sidebarCollapsed;
    setSettings((prev) => ({ ...prev, sidebarCollapsed: next }));
    window.gh?.settings.update({ sidebarCollapsed: next }).catch(() => {});
  }, []);

  // Initial route: default to home
  useEffect(() => {
    if (!ready || historyRef.current.index >= 0) return;
    const h = historyRef.current;
    historyRef.current = { entries: [{ view: 'home' }], index: 0 };
    setHistory(historyRef.current.entries);
    setHistoryIndex(0);
  }, [ready]);

  // Reload current entry
  const reloadCurrent = useCallback(() => {
    if (!currentEntry) return;
    // Clear cached page state so the view mounts fresh and re-fetches from the network.
    const h = historyRef.current;
    const entries = h.entries.map((e, i) => (i === h.index ? { ...e, navNonce: `reload-${Date.now()}` } : e));
    historyRef.current = { entries, index: h.index };
    setHistory(entries);
    setPageRetry((n) => n + 1);
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [currentEntry]);

  // Sync address bar with current entry (skip while user is typing)
  useEffect(() => {
    if (addressFocused) return;
    if (!currentEntry) { setAddress(''); return; }
    if (currentEntry.view === 'home') setAddress('');
    else if (currentEntry.view === 'search') setAddress(currentEntry.q || '');
    else if (currentEntry.view === 'settings') setAddress('githarbor://settings');
    else if (currentEntry.view === 'downloads') setAddress('githarbor://downloads');
    else if (currentEntry.view === 'repo') {
      let suffix = '';
      if (currentEntry.issueNumber) suffix = `/issues/${currentEntry.issueNumber}`;
      else if (currentEntry.releaseTag) suffix = `/releases/tag/${encodeURIComponent(currentEntry.releaseTag)}`;
      else if (currentEntry.openFile) suffix = `/blob/${encodeURIComponent(currentEntry.ref || '')}/${currentEntry.openFile}`;
      else if (currentEntry.tab === 'files') suffix = `/tree/${encodeURIComponent(currentEntry.ref || '')}${currentEntry.path ? `/${currentEntry.path}` : ''}`;
      else if (currentEntry.tab === 'issues') suffix = '/issues';
      else if (currentEntry.tab === 'releases') suffix = '/releases';
      setAddress(`https://github.com/${currentEntry.owner}/${currentEntry.repo}${suffix}`);
    }
  }, [currentEntry, addressFocused]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      const target = e.target;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (currentEntry && currentEntry.view === 'home') {
          setSearchFocusSignal((n) => n + 1);
        } else {
          navigate({ view: 'home' });
          setTimeout(() => setSearchFocusSignal((n) => n + 1), 60);
        }
        return;
      }
      if (mod && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        addressInputRef.current?.focus();
        addressInputRef.current?.select();
        return;
      }
      if (mod && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleSidebar();
        return;
      }
      if (e.key === 'F5' || (mod && e.key.toLowerCase() === 'r')) {
        e.preventDefault();
        reloadCurrent();
        return;
      }
      if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); goBack(); return; }
      if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); goForward(); return; }
      if (e.key === 'Escape' && typing && target === addressInputRef.current) {
        target.blur();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentEntry, navigate, goBack, goForward, reloadCurrent, toggleSidebar]);

  const submitAddress = (raw) => {
    const text = String(raw || '').trim();
    if (!text) return;
    if (/^githarbor:\/\/settings\/?$/i.test(text)) {
      navigate({ view: 'settings' });
      addressInputRef.current?.blur();
      return;
    }
    if (/^githarbor:\/\/downloads\/?$/i.test(text)) {
      navigate({ view: 'downloads' });
      addressInputRef.current?.blur();
      return;
    }
    const smart = parseSmartInput(text);
    if (smart) {
      navigate({ ...smartToEntry(smart), navNonce: `nav-${++navSeqRef.current}` });
    } else {
      navigate({ view: 'search', q: text });
    }
    addressInputRef.current?.blur();
  };

  // ------------------------------------------------------------ derived UI data
  const token = settings.token;
  const quota = routeStatus.quota;
  const enabledRouteCount = (settings.routes || []).filter((r) => r.enabled !== false).length;
  const activeRouteName = useMemo(() => {
    const lg = routeStatus.lastGood;
    if (lg && lg.routeName) return lg.routeName;
    if (settings.routeMode === 'manual' && settings.manualRoute) {
      const r = (settings.routes || []).find((x) => x.id === settings.manualRoute);
      if (r) return r.name;
    }
    return null;
  }, [routeStatus.lastGood, settings.routeMode, settings.manualRoute, settings.routes]);
  const lastGoodMs = routeStatus.lastGood ? routeStatus.lastGood.ms : null;
  const lastGoodOk = routeStatus.lastGood ? true : null;

  // Unused warning: enabled routes but all disabled
  const canNavigateBack = historyIndex > 0;
  const canNavigateForward = historyIndex >= 0 && historyIndex < history.length - 1;

  // Compute history for sidebar (last 5 distinct repos)
  const recentFromSettings = (settings.recent || []).slice(0, 5);
  const favoriteList = settings.bookmarks || [];

  const rememberPageState = useCallback((key, updater) => {
    const cache = pageCacheRef.current;
    const prev = cache[key] || {};
    cache[key] = typeof updater === 'function' ? updater(prev) : updater;
  }, []);

  const viewKey = `${historyIndex}:${pageRetry}`;

  const renderPage = () => {
    if (!currentEntry) {
      return (
        <div className="page">
          <div className="skeleton" style={{ height: 260, borderRadius: 26, marginBottom: 20 }} />
          <div className="repo-grid">{[1, 2, 3, 4].map((i) => <div key={i} className="skeleton sk-card" style={{ height: 138 }} />)}</div>
        </div>
      );
    }
    const entry = currentEntry;
    const cache = pageCacheRef.current;
    const navToken = token;
    if (entry.view === 'home') {
      return (
        <HomePage
          key="home"
          settings={settings}
          navigate={navigate}
          toast={toast}
          searchFocusSignal={searchFocusSignal}
        />
      );
    }
    if (entry.view === 'search') {
      const key = `search:${entry.q}`;
      return (
        <SearchPage
          key={key}
          q={entry.q}
          settings={settings}
          navigate={navigate}
          toast={toast}
          savedState={cache[key] || null}
          rememberState={(s) => rememberPageState(key, s)}
        />
      );
    }
    if (entry.view === 'settings') {
      return (
        <SettingsPage
          key="settings"
          settings={settings}
          navigate={navigate}
          toast={toast}
          routeStatus={routeStatus}
          setRouteStatus={applyRouteStatus}
        />
      );
    }
    if (entry.view === 'downloads') {
      return (
        <DownloadsPage
          key="downloads"
          navigate={navigate}
          toast={toast}
        />
      );
    }
    if (entry.view === 'repo') {
      const key = `repo:${entry.owner}/${entry.repo}`;
      return (
        <RepoPage
          key={`${key}:${navToken || 'anon'}:${pageRetry}`}
          owner={entry.owner}
          repo={entry.repo}
          settings={settings}
          navigate={navigate}
          toast={toast}
          pageState={{ ...(cache[key] || {}), owner: entry.owner, repo: entry.repo, ...entry, navNonce: entry.navNonce || `open-${entry.owner}/${entry.repo}` }}
          rememberState={(s) => rememberPageState(key, s)}
        />
      );
    }
    return null;
  };

  if (bootError) {
    return (
      <div className="window">
        <TitleBar minimized={false} onMin={() => window.gh?.win.minimize()} />
        <div style={{ flex: 1, display: 'grid', placeItems: 'center', padding: 32 }}>
          <div className="error-state" style={{ maxWidth: 560 }} role="alert">
            <div className="error-icon"><CircleAlert size={21} /></div>
            <div className="error-body">
              <div className="error-title">无法启动 GitHarbor</div>
              <div className="error-message">{bootError}</div>
              <div className="error-hint">请关闭此窗口，运行 GitHarbor 安装版或便携版可执行文件。</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="window">
      <TitleBar
        maximized={maximized}
        onMin={() => window.gh.win.minimize()}
        onMax={async () => { const r = await window.gh.win.toggleMaximize(); if (r && r.ok) setMaximized(r.maximized); }}
        onClose={() => window.gh.win.close()}
      />

      <div className={`app-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
        {/* ============ Sidebar ============ */}
        <aside className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''}`} aria-label="侧边栏">
          <div className="sidebar-head">
            <div className="brand" onClick={() => navigate({ view: 'home' })} role="button" tabIndex={-1} title="回到发现页">
              <BrandLockup />
            </div>
            <button
              type="button"
              className="sidebar-toggle"
              onClick={toggleSidebar}
              title={sidebarCollapsed ? '展开侧边栏（Ctrl + B）' : '折叠侧边栏（Ctrl + B）'}
              aria-label={sidebarCollapsed ? '展开侧边栏' : '折叠侧边栏'}
              aria-expanded={!sidebarCollapsed}
              aria-controls="sidebar-nav"
            >
              {sidebarCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </button>
          </div>

          <nav className="sidebar-nav" id="sidebar-nav" aria-label="主导航">
            <SideNavItem icon={Compass} label="发现" collapsed={sidebarCollapsed} active={currentEntry && currentEntry.view === 'home'} onClick={() => navigate({ view: 'home' })} />
            <SideNavItem
              icon={Search}
              label="搜索"
              collapsed={sidebarCollapsed}
              active={currentEntry && currentEntry.view === 'search'}
              onClick={() => {
                navigate({ view: 'home' });
                setTimeout(() => setSearchFocusSignal((n) => n + 1), 50);
              }}
            />
            <SideNavItem icon={Bookmark} label="我的收藏" collapsed={sidebarCollapsed} active={bookmarksOpen} badge={favoriteList.length} onClick={() => setBookmarksOpen(true)} />
            <SideNavItem icon={Download} label="下载管理" collapsed={sidebarCollapsed} active={currentEntry && currentEntry.view === 'downloads'} badge={downloadHistory.items.length > 0 ? downloadHistory.items.length : null} onClick={() => navigate({ view: 'downloads' })} />
            <SideNavItem icon={Settings} label="线路与设置" collapsed={sidebarCollapsed} active={currentEntry && currentEntry.view === 'settings'} onClick={() => navigate({ view: 'settings' })} />
          </nav>

          <div className="side-section-label" style={{ flex: 'none' }}>最近访问</div>
          <div className="sidebar-recent" aria-label="最近访问的仓库">
            {recentFromSettings.length === 0 && (
              <div className="tiny faint" style={{ padding: '2px 10px', lineHeight: 1.6 }}>打开过的仓库会出现在这里</div>
            )}
            {recentFromSettings.map((r) => (
              <button key={`${r.owner}/${r.repo}`} type="button" className="nav-item" style={{ padding: '6px 10px', fontSize: 12.5 }} onClick={() => navigate({ view: 'repo', owner: r.owner, repo: r.repo })} title={`${r.owner}/${r.repo}`}>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--amber)', flex: 'none', margin: '0 5px' }} />
                <span className="truncate" style={{ fontWeight: 600, minWidth: 0 }}>{r.repo}</span>
                <span className="tiny faint truncate" style={{ maxWidth: 56, flex: 'none' }}>{r.owner}</span>
              </button>
            ))}
          </div>

          <div className="sidebar-foot">
            <button
              type="button"
              className="route-mini"
              onClick={() => navigate({ view: 'settings' })}
              title={!online
                ? '网络已断开 · 点击打开线路与设置'
                : `当前线路：${activeRouteName || (settings.routeMode === 'manual' ? '手动线路' : '自动选线')}${activeRouteName && lastGoodMs != null ? ` · 上次响应 ${lastGoodMs} ms` : ''} · ${enabledRouteCount} 条已启用 · 点击打开线路与设置`}
            >
              <div className="route-mini-head">
                <span className="route-mini-label">当前线路</span>
                <span className={`live-dot ${!online ? 'off' : activeRouteName ? '' : 'warn'}`} />
              </div>
              <div className="route-mini-name">
                {activeRouteName || (settings.routeMode === 'manual' ? '手动线路' : '自动选线')}
              </div>
              <div className="route-mini-meta">
                {!online ? (
                  <span style={{ color: 'var(--red)' }}>网络已断开</span>
                ) : activeRouteName ? (
                  <>
                    <Wifi size={12} />
                    <span>上次响应 <strong>{lastGoodMs != null ? lastGoodMs + " ms" : "—"}</strong></span>
                    <span>· {enabledRouteCount} 条已启用</span>
                  </>
                ) : (
                  <>
                    <Route size={12} />
                    <span>{enabledRouteCount} 条线路待命</span>
                  </>
                )}
              </div>
              {quota && quota.limited && !settings.tokenConfigured && (
                <div
                  className="route-mini-meta"
                  style={{ color: 'var(--amber-deep)', marginTop: 5 }}
                  title={`官方直连 API 匿名额度已用完（60 次/小时）。镜像线路已自动接管。${quota.resetAt ? `额度${formatResetShort(quota.resetAt)}。` : ''}在「线路与设置」配置 GitHub Token 可提升至 5,000 次/小时。`}
                >
                  <KeyRound size={11} />
                  <span>
                    <strong className="route-mini-quota-lead" style={{ color: 'inherit', fontFamily: 'inherit', fontSize: 'inherit', whiteSpace: 'normal' }}>官方额度已用完</strong>
                    {quota.resetAt ? ` · ${formatResetShort(quota.resetAt)}` : ''}
                  </span>
                </div>
              )}
            </button>
            <div className="sidebar-version">
              <span>GitHarbor v1.0.0</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span className={`live-dot ${online ? '' : 'off'}`} style={{ width: 6, height: 6 }} /> {online ? '在线' : '离线'}</span>
            </div>
          </div>
        </aside>

        {/* ============ Main column ============ */}
        <div className="main-col">
          <header className="topbar">
            <div className="nav-arrows">
              <button type="button" className="icon-btn" disabled={!canNavigateBack} onClick={goBack} title="后退（Alt + ← 或鼠标侧键）" aria-label="后退"><ArrowLeft size={18} /></button>
              <button type="button" className="icon-btn" disabled={!canNavigateForward} onClick={goForward} title="前进（Alt + → 或鼠标侧键）" aria-label="前进"><ArrowRight size={18} /></button>
              <button type="button" className="icon-btn" onClick={reloadCurrent} title="刷新当前页面（F5）" aria-label="刷新当前页面"><RefreshCw size={16} className={pageRetry && !ready ? 'spin' : ''} /></button>
              <button type="button" className="icon-btn" onClick={() => navigate({ view: 'home' })} title="回到发现页" aria-label="回到发现页"><Home size={17} /></button>
            </div>

            <div className="address-wrap">
              <form onSubmit={(e) => { e.preventDefault(); submitAddress(address); }}>
                <span className="address-icon"><Search size={15} /></span>
                <input
                  ref={addressInputRef}
                  className="address-input"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  onFocus={(e) => { setAddressFocused(true); e.target.select(); }}
                  onBlur={() => { setAddressFocused(false); }}
                  placeholder="搜索仓库，或粘贴 GitHub 链接 / owner/repo…"
                  spellCheck={false}
                  aria-label="地址与搜索栏"
                />
                <span className="address-kbd">Ctrl K</span>
              </form>
            </div>

            <div className="topbar-right">
              {quota && !quota.limited && !settings.tokenConfigured && typeof quota.remaining === 'number' && (
                <button type="button" className="top-chip" onClick={() => navigate({ view: 'settings' })} title="官方 API 匿名额度，配置 Token 可提升至 5,000 次/小时">
                  <Wifi size={13} color="var(--green)" />
                  <span className="mono">{quota.remaining}/{quota.limit || 60} 额度</span>
                </button>
              )}
              {quota && quota.limited && (
                <button type="button" className="top-chip top-chip--limited" onClick={() => navigate({ view: 'settings' })} title="官方直连额度已用完，已自动改用镜像 API 线路。点击打开线路与设置。" style={{ borderColor: 'var(--amber-soft-2)', background: 'var(--amber-soft)', color: '#8a5310' }}>
                  <KeyRound size={13} />
                  <span>官方额度用尽 · 镜像接管</span>
                </button>
              )}
              {settings.tokenConfigured && (
                <button type="button" className="top-chip" onClick={() => navigate({ view: 'settings' })} title="Token 已配置，官方额度 5,000 次/小时。点击打开线路与设置。">
                  <KeyRound size={13} color="var(--green)" />
                  <span>Token 已启用</span>
                </button>
              )}
              <button type="button" className="top-chip top-chip--route" onClick={() => navigate({ view: 'settings' })} title={`当前线路：${activeRouteName || '自动选线'} · 点击打开线路与设置`}>
                <Route size={13} />
                <span className="top-chip-route-label">{activeRouteName || '自动选线'}</span>
              </button>
            </div>
          </header>

      {(!online || (enabledRouteCount === 0) || !ready || (settings.routes || []).length === 0) && (
        <div className="top-banner">
          {online && (enabledRouteCount === 0 || (ready && (settings.routes || []).length === 0)) && (
            <div className="banner warn" role="status">
              <Route size={15} />
              <div style={{ flex: 1 }}><strong>还没有启用的访问线路。</strong> {!(settings.routes || []).length ? '应用需要至少一条线路才能访问 GitHub。' : '前往「线路与设置」启用或添加一条线路即可恢复访问。'}</div>
              <button type="button" className="btn sm" onClick={() => navigate({ view: 'settings' })}>去设置</button>
            </div>
          )}
        </div>
      )}
          {bannerDismissed === false && quota && quota.limited && !settings.tokenConfigured && (
            <div className="top-banner">
              <div className="banner warn" role="status">
                <KeyRound size={15} />
                <div style={{ flex: 1 }}>
                  <strong>官方直连 API 匿名额度已用完</strong>（60 次/小时）。镜像 API 线路已自动接管，应用仍可继续浏览；配置 GitHub Token 可获得 5,000 次/小时官方额度。
                </div>
                <button type="button" className="btn sm" onClick={() => navigate({ view: 'settings' })}>配置 Token</button>
                <button type="button" className="icon-btn sm" title="不再提示" aria-label="不再提示" onClick={() => setBannerDismissed(true)}><X size={14} /></button>
              </div>
            </div>
          )}

          <main className="content" ref={contentRef} id="content">
            {!ready ? (
              <div className="page">
                <div className="skeleton" style={{ height: 300, borderRadius: 26, marginBottom: 20 }} />
                <div className="repo-grid">{[1, 2, 3, 4].map((i) => <div key={i} className="skeleton sk-card" style={{ height: 138 }} />)}</div>
              </div>
            ) : (
              <div key={viewKey} style={{ minHeight: '100%' }}>
                {renderPage()}
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Toasts */}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.kind === 'ok' ? <Check size={15} /> : t.kind === 'err' ? <CircleAlert size={15} /> : t.kind === 'warn' ? <CircleAlert size={15} /> : <Info size={15} />}
            <span>{t.message}</span>
          </div>
        ))}
      </div>

      {bookmarksOpen && (
        <Modal
          title="我的收藏"
          icon={Bookmark}
          width={560}
          onClose={() => setBookmarksOpen(false)}
          footer={<button type="button" className="btn" onClick={() => setBookmarksOpen(false)}>关闭</button>}
        >
          {favoriteList.length === 0 ? (
            <div style={{ padding: '18px 4px', color: 'var(--muted)' }}>
              还没有收藏的仓库。在仓库页点击「收藏」，或在搜索结果里点击书签图标即可加入收藏。
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {favoriteList.map((b) => (
                <div key={`${b.owner}/${b.repo}`} className="row gap-8" style={{ background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius: 11, padding: '9px 10px 9px 12px' }}>
                  <Avatar id={0} login={b.owner} size="sm" />
                  <button type="button" onClick={() => { setBookmarksOpen(false); navigate({ view: 'repo', owner: b.owner, repo: b.repo }); }} style={{ flex: 1, minWidth: 0, textAlign: 'left', border: 0, background: 'transparent', padding: 0 }}>
                    <div className="truncate" style={{ fontWeight: 700, fontSize: 13.5 }}>{b.owner} / {b.repo}</div>
                    <div className="tiny faint">收藏于 {new Date(b.addedAt).toLocaleDateString()}</div>
                  </button>
                  <button type="button" className="icon-btn sm" title="在浏览器打开" aria-label="在浏览器打开" onClick={() => openGithubInBrowser(`https://github.com/${b.owner}/${b.repo}`, settings)}><ExternalLink size={14} /></button>
                  <button type="button" className="icon-btn sm" title="取消收藏" aria-label="取消收藏" onClick={() => window.gh.settings.update({ bookmarks: favoriteList.filter((x) => !(x.owner === b.owner && x.repo === b.repo)) })}><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

function SideNavItem({ icon: Icon, label, active, onClick, badge, collapsed }) {
  return (
    <button
      type="button"
      className={`nav-item ${active ? 'active' : ''} ${badge != null ? 'has-count' : ''}`}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      aria-label={collapsed ? label : undefined}
      title={collapsed ? label : undefined}
    >
      <Icon size={17} /> <span className="nav-label">{label}</span>
      {badge != null && <span className="nav-count">{badge}</span>}
    </button>
  );
}

function TitleBar({ maximized, onMin, onMax, onClose }) {
  return (
    <div className="titlebar">
      <span className="titlebar-name">
        <BrandMark size={14} /> GitHarbor
      </span>
      <div className="win-controls">
        <button type="button" className="win-btn" onClick={onMin} title="最小化" aria-label="最小化"><Minus size={15} /></button>
        <button type="button" className="win-btn" onClick={onMax} title={maximized ? '还原' : '最大化'} aria-label={maximized ? '还原窗口' : '最大化窗口'}>
          {maximized ? (
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
            </svg>
          ) : <Square size={12} />}
        </button>
        <button type="button" className="win-btn close" onClick={onClose} title="关闭" aria-label="关闭窗口"><X size={17} /></button>
      </div>
    </div>
  );
}
