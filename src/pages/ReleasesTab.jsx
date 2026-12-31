import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  Package, Tag, Calendar, Clock, Download, Check, Copy, ExternalLink, RefreshCw, Archive, FileArchive, X, Play, FolderOpen,
  AlertCircle, ChevronDown, ChevronUp, CircleAlert, Rocket, History, Trash2, RotateCw, CircleStop,
} from 'lucide-react';
import { api, AbortToken, isAbort, openGithubInBrowser, copyText, openRawInBrowser, appInfo } from '../api.js';
import { Avatar } from '../components/Avatar.jsx';
import { Markdown } from '../components/Markdown.jsx';
import { ErrorState, EmptyState, SkeletonList, Spinner, InlineNotice } from '../components/ErrorState.jsx';
import { formatBytes, formatDate, timeAgo, formatNumber, compactNumber } from '../shared/format.js';
import { releaseUrl, assetUrl } from '../shared/url.js';
import { startDownload, cancelDownload, useDownloadFor, assetKey, clearDownloadHistory } from '../downloads.js';
import { tr } from '../i18n.js';

const ASSET_GROUPS = [
  { id: 'all', label: '全部' },
  { id: 'win', label: 'Windows', test: (n) => /\.(exe|msi|msix|appx|zip|7z)$/i.test(n) && /(win|windows|x64|amd64|x86|setup|portable)/i.test(n) || /\.(exe|msi|msix|appx)$/i.test(n) },
  { id: 'mac', label: 'macOS', test: (n) => /\.(dmg|pkg)$/i.test(n) || /(macos|darwin|osx|mac[-_.])/i.test(n) },
  { id: 'linux', label: 'Linux', test: (n) => /\.(deb|rpm|appimage|snap|flatpak)$/i.test(n) || /(linux|ubuntu|fedora)/i.test(n) },
  { id: 'src', label: '源码包', test: (n) => /(source|src|\.tar\.gz$|\.tar\.xz$|\.zip$)/i.test(n) && /(source|src|code)/i.test(n) || /^(source code)/i.test(n) },
];

function AssetRow({ asset, owner, repo, tag, settings, toast }) {
  const dl = useDownloadFor(owner, repo, tag, asset.name);
  const [copied, setCopied] = useState(false);
  const [localError, setLocalError] = useState(null);
  const external = assetUrl(owner, repo, tag, asset.name);
  const running = dl && (dl.status === 'queued' || dl.status === 'downloading');
  const pct = dl && dl.total > 0 ? Math.min(100, Math.round((dl.received / dl.total) * 100)) : (dl && dl.status === 'done' ? 100 : 0);

  const begin = async () => {
    setLocalError(null);
    const res = await startDownload({ owner, repo, tag, file: asset.name, size: asset.size });
    if (res && res.ok === false) {
      if (res.error) setLocalError(res.error);
      else toast(tr('下载未能启动，请重试'), 'err');
    }
  };

  let stateNode;
  if (dl && dl.status === 'queued') {
    stateNode = <span className="asset-state"><Spinner size={12} /> {tr('准备中…')}</span>;
  } else if (dl && dl.status === 'downloading') {
    stateNode = (
      <>
        <span className="asset-progress" title={tr('下载进度')}><i style={{ width: `${pct}%` }} /></span>
        <span className="asset-state mono" style={{ minWidth: 62, justifyContent: 'flex-end' }}>{pct}%{dl.total ? '' : ''}</span>
        <button type="button" className="icon-btn sm" title={tr('取消下载')} aria-label={tr('取消下载')} onClick={() => cancelDownload(dl.requestId)}><CircleStop size={15} /></button>
      </>
    );
  } else if (dl && dl.status === 'done') {
    stateNode = (
      <>
        <span className="chip green" style={{ height: 24, fontSize: 11.5 }}><Check size={12} /> {tr('已下载')}</span>
        <button type="button" className="icon-btn sm" title={tr('在文件夹中显示')} aria-label={tr('在文件夹中显示')} onClick={() => window.gh.downloads.showInFolder(dl.path)}><FolderOpen size={15} /></button>
        <button type="button" className="icon-btn sm" title={tr('打开文件')} aria-label={tr('打开文件')} onClick={() => window.gh.downloads.openPath(dl.path)}><Play size={15} /></button>
      </>
    );
  } else {
    stateNode = (
      <button type="button" className="btn sm" onClick={begin} title={tr('通过可用的加速线路下载到本机')}>
        {dl && dl.status === 'error' ? <><RotateCw size={13} /> {tr('重试')}</> : <><Download size={13} /> {tr('下载')}</>}
      </button>
    );
  }

  const errInfo = (dl && dl.error) || localError;

  return (
    <>
      <div className="asset-row">
        <span className="asset-ic"><FileArchive size={15} /></span>
        <span className="asset-name" title={asset.name}>{asset.name}</span>
        <span className="asset-size">{formatBytes(asset.size)}</span>
        {stateNode}
        <button type="button" className="icon-btn sm" title={tr('复制下载直链')} aria-label={tr('复制下载直链')} onClick={async () => { await copyText(external); setCopied(true); setTimeout(() => setCopied(false), 1400); }}>
          {copied ? <Check size={14} /> : <Copy size={14} />}
        </button>
        <button type="button" className="icon-btn sm" title={tr('在浏览器中下载')} aria-label={tr('在浏览器中下载')} onClick={() => openRawInBrowser(external)}>
          <ExternalLink size={14} />
        </button>
      </div>
      {dl && dl.status === 'error' && errInfo && (
        <div className="banner error" style={{ marginTop: -2, marginBottom: 6, padding: '8px 12px', fontSize: 12 }}>
          <CircleAlert size={14} />
          <div style={{ flex: 1 }}>
            <strong>{errInfo.title || tr('下载失败')}</strong>{tr('：')}{errInfo.message}
            {errInfo.hint ? <div style={{ opacity: 0.85, marginTop: 1 }}>{errInfo.hint}</div> : null}
          </div>
          <button type="button" className="btn ghost sm" onClick={() => openRawInBrowser(external)}>{tr('浏览器下载')}</button>
        </div>
      )}
      {localError && !(dl && dl.status === 'error') && (
        <div className="banner error" style={{ marginTop: -2, marginBottom: 6, padding: '8px 12px', fontSize: 12 }}>
          <CircleAlert size={14} /><div>{localError.title}{tr('：')}{localError.message}</div>
        </div>
      )}
    </>
  );
}

export function ReleasesTab({ owner, repo, settings, navigate, toast, savedState, rememberState, focusTag, onFocusHandled }) {
  const token = settings.token;
  const saved = savedState || {};
  const [releases, setReleases] = useState(saved.releases || null);
  const [selectedTag, setSelectedTag] = useState(saved.selectedTag || null);
  const [loading, setLoading] = useState(!saved.releases);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  const [hasMore, setHasMore] = useState(Boolean(saved.hasMore));
  const [pageLoaded, setPageLoaded] = useState(saved.pageLoaded || 1);
  const [assetFilter, setAssetFilter] = useState('all');
  const [assetQuery, setAssetQuery] = useState('');
  const [showAllAssets, setShowAllAssets] = useState(false);
  const [history, setHistory] = useState([]);
  const [historyError, setHistoryError] = useState(null);
  const [highlightTag, setHighlightTag] = useState(null);
  const seqRef = useRef(0);
  const tokenRef = useRef(null);
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const loadHistory = useCallback(async () => {
    try {
      const res = await window.gh.downloads.history();
      if (res && res.ok) setHistory(res.items || []);
    } catch { /* history is optional */ }
  }, []);

  const loadFirst = useCallback(async ({ fresh = false } = {}) => {
    if (tokenRef.current) tokenRef.current.cancel();
    tokenRef.current = new AbortToken();
    const seq = ++seqRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await api.releases(owner, repo, 1, 15, { fresh }, tokenRef.current);
      if (seq !== seqRef.current) return [];
      const list = Array.isArray(res.data) ? res.data : [];
      setReleases(list);
      setHasMore(list.length >= 15);
      setPageLoaded(1);
      // Prefer a deep-linked tag; otherwise keep previous selection when it still exists
      let keep = selectedTag;
      if (focusTag) keep = focusTag;
      if (!keep || !list.some((r) => r.tag_name === keep)) {
        const preferred = focusTag ? list.find((r) => r.tag_name === focusTag) : null;
        keep = preferred ? preferred.tag_name : (list[0] ? list[0].tag_name : null);
      }
      // If the deep-linked tag is older than the first page, fetch it explicitly.
      if (focusTag && !list.some((r) => r.tag_name === focusTag)) {
        try {
          const one = await api.releaseByTag(owner, repo, focusTag, { fresh: true }, tokenRef.current);
          if (one && one.data && one.data.tag_name) {
            setReleases((prev) => [one.data, ...(prev || [])]);
            keep = one.data.tag_name;
          }
        } catch (e) {
          if (!isAbort(e) && e.info && e.info.code === 'NOT_FOUND') {
            toastRef.current(tr('未找到标签为 {tag} 的版本发布', { tag: focusTag }), 'warn');
          }
        }
      }
      setSelectedTag(keep);
      return list;
    } catch (e) {
      if (seq !== seqRef.current || isAbort(e)) return [];
      setError(e);
      return [];
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, [owner, repo, token, focusTag, selectedTag]);

  useEffect(() => {
    loadFirst();
    loadHistory();
    return () => { seqRef.current += 1; if (tokenRef.current) tokenRef.current.cancel(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, repo, token]);

  // Deep link to a specific release tag (navigated from repo/release links)
  useEffect(() => {
    if (!focusTag) return;
    setHighlightTag(focusTag);
    if (releases && releases.some((r) => r.tag_name === focusTag)) {
      setSelectedTag(focusTag);
      onFocusHandled?.();
    } else if (!loading) {
      setSelectedTag(focusTag);
      api.releaseByTag(owner, repo, focusTag, {}, tokenRef.current).then((one) => {
        if (one && one.data && one.data.tag_name) {
          setReleases((prev) => [one.data, ...(prev || []).filter((r) => r.tag_name !== one.data.tag_name)]);
        }
      }).catch((e) => {
        if (e && e.info && e.info.code === 'NOT_FOUND') toastRef.current(tr('未找到标签为 {tag} 的版本发布', { tag: focusTag }), 'warn');
      });
      onFocusHandled?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTag]);

  useEffect(() => {
    rememberState({ releases, selectedTag, hasMore, pageLoaded });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [releases, selectedTag, hasMore, pageLoaded]);

  // Refresh download history when a selected release changes or after a download is started
  useEffect(() => {
    const t = setInterval(() => { loadHistory(); }, 4000);
    return () => clearInterval(t);
  }, [loadHistory]);

  const loadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const nextPage = pageLoaded + 1;
      const res = await api.releases(owner, repo, nextPage, 15, {}, token);
      const list = Array.isArray(res.data) ? res.data : [];
      setReleases((prev) => {
        const seen = new Set((prev || []).map((r) => r.id));
        return [...(prev || []), ...list.filter((r) => !seen.has(r.id))];
      });
      setHasMore(list.length >= 15);
      setPageLoaded(nextPage);
    } catch (e) {
      if (!isAbort(e)) toast(tr('加载更多版本失败：{detail}', { detail: e.info ? e.info.title : tr('网络异常') }), 'err');
    } finally {
      setLoadingMore(false);
    }
  };

  const selected = useMemo(() => {
    if (!releases || !releases.length) return null;
    if (selectedTag) {
      const hit = releases.find((r) => r.tag_name === selectedTag);
      if (hit) return hit;
    }
    return releases[0];
  }, [releases, selectedTag]);

  // Reset filters when switching releases
  useEffect(() => {
    setAssetFilter('all');
    setAssetQuery('');
    setShowAllAssets(false);
  }, [selected && selected.tag_name]);

  if (loading && !releases) {
    return (
      <div className="release-layout">
        <div className="card card-pad"><SkeletonList rows={4} card={false} /></div>
        <div className="card card-pad">
          <div className="skeleton sk-title" />
          <div className="skeleton sk-line" style={{ width: '92%' }} />
          <div className="skeleton sk-line" style={{ width: '84%' }} />
          <div className="skeleton sk-line" style={{ width: '60%' }} />
        </div>
      </div>
    );
  }
  if (error && !releases) {
    return (
      <ErrorState
        error={error}
        onRetry={() => loadFirst({ fresh: true })}
        onOpenSettings={() => navigate({ view: 'settings' })}
        extraActions={<button type="button" className="btn sm" onClick={() => openGithubInBrowser(releaseUrl(owner, repo), settings)}><ExternalLink size={13} /> {tr('在 GitHub 查看发布页')}</button>}
      />
    );
  }
  if (!releases || releases.length === 0) {
    return (
      <div className="card">
        <EmptyState
          icon={Package}
          title={tr('这个仓库还没有发布版本')}
          description={tr('维护者尚未创建 Release。你可以查看 README 或浏览源码了解项目进展。')}
          action={(
            <div className="row gap-8" style={{ marginTop: 10 }}>
              <button type="button" className="btn sm" onClick={() => navigate({ view: 'repo', owner, repo, tab: 'files' })}>{tr('浏览源码文件')}</button>
              <button type="button" className="btn sm" onClick={() => openGithubInBrowser(`${releaseUrl(owner, repo)}`, settings)}><ExternalLink size={13} /> {tr('在 GitHub 查看')}</button>
            </div>
          )}
        />
      </div>
    );
  }

  const assets = Array.isArray(selected.assets) ? selected.assets : [];
  const filteredAssets = assets.filter((a) => {
    const g = ASSET_GROUPS.find((x) => x.id === assetFilter);
    const passGroup = !g || !g.test || g.test(a.name);
    const passQuery = !assetQuery.trim() || a.name.toLowerCase().includes(assetQuery.trim().toLowerCase());
    return passGroup && passQuery;
  });
  const shownAssets = showAllAssets ? filteredAssets : filteredAssets.slice(0, 8);
  const repoHistory = history.filter((h) => h.repo === `${owner}/${repo}`);

  return (
    <div>
      {highlightTag && (
        <InlineNotice kind="info" icon={Tag} style={{ marginBottom: 12 }} action={<button type="button" className="btn ghost sm" onClick={() => setHighlightTag(null)}><X size={13} /></button>}>
          {tr('已定位到版本')} <strong>{highlightTag}</strong>{tr('。')}
        </InlineNotice>
      )}
      <div className="release-layout">
        <div>
          <div className="card release-list" role="listbox" aria-label={tr('版本列表')}>
            {releases.map((rel) => {
              const isSel = selected && selected.id === rel.id;
              return (
                <button key={rel.id} type="button" role="option" aria-selected={isSel} className={`release-item ${isSel ? 'active' : ''}`} onClick={() => setSelectedTag(rel.tag_name)}>
                  <span className="tag">
                    <Tag size={13} color="var(--amber-deep)" />
                    <span className="truncate" style={{ maxWidth: 190 }}>{rel.tag_name}</span>
                    {rel.draft ? <span className="release-pill pre">{tr('草稿')}</span> : rel.prerelease ? <span className="release-pill pre">{tr('预发布')}</span> : <span className="release-pill">{tr('正式版')}</span>}
                  </span>
                  <span className="name">{rel.name && rel.name !== rel.tag_name ? rel.name : tr('未命名发布')}</span>
                  <span className="when"><Calendar size={11} /> {formatDate(rel.published_at || rel.created_at)} {rel.published_at ? `· ${timeAgo(rel.published_at)}` : ''}</span>
                </button>
              );
            })}
            {hasMore && (
              <div style={{ padding: 12, textAlign: 'center' }}>
                <button type="button" className="btn sm" onClick={loadMore} disabled={loadingMore}>
                  {loadingMore ? <><Spinner size={13} /> {tr('正在加载…')}</> : <><ChevronDown size={14} /> {tr('加载更多版本')}</>}
                </button>
              </div>
            )}
          </div>
          <button type="button" className="btn ghost sm block" style={{ marginTop: 8 }} onClick={() => loadFirst({ fresh: true })} disabled={loading}>
            <RefreshCw size={13} className={loading ? 'spin' : ''} /> {tr('刷新版本列表')}
          </button>
        </div>

        <div style={{ minWidth: 0 }}>
          <div className="card release-detail">
            <div className="release-detail-head">
              <div className="top">
                <span className="chip amber"><Rocket size={13} /> {selected.prerelease ? tr('预发布版本') : tr('正式版本')}</span>
                {selected.tag_name === releases[0].tag_name && <span className="chip green"><Check size={12} /> {tr('最新版本')}</span>}
                {selected.draft && <span className="chip">{tr('草稿')}</span>}
                <span className="spacer" />
                <button type="button" className="btn ghost sm" onClick={async () => { await copyText(releaseUrl(owner, repo, selected.tag_name)); toast(tr('已复制版本链接'), 'ok'); }}><Copy size={13} /> {tr('复制链接')}</button>
                <button type="button" className="btn sm" onClick={() => openGithubInBrowser(releaseUrl(owner, repo, selected.tag_name), settings)}><ExternalLink size={13} /> {tr('在 GitHub 打开')}</button>
              </div>
              <h2>{selected.name || selected.tag_name}</h2>
              <div className="meta">
                <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><Tag size={13} /> {selected.tag_name}</span>
                {selected.author && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Avatar id={selected.author.id} login={selected.author.login} size="xs" />
                    <span>{tr('由')} <strong style={{ color: 'var(--ink-2)' }}>{selected.author.login}</strong>{tr(' 发布')}</span>
                  </span>
                )}
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><Calendar size={13} /> {formatDate(selected.published_at || selected.created_at, true)}</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><Clock size={13} /> {timeAgo(selected.published_at || selected.created_at)}</span>
              </div>
            </div>
            <div className="release-notes">
              <Markdown
                source={selected.body || ''}
                resolveUrl={(href) => (/^https?:\/\//i.test(href) ? href : (href.startsWith('#') ? releaseUrl(owner, repo, selected.tag_name) + href : null))}
                onOpenLink={(url) => openGithubInBrowser(url, settings)}
                onCopyCode={async (code) => { await copyText(code); toast(tr('已复制代码块'), 'ok'); }}
              />
            </div>
            <div className="assets-box">
              <div className="assets-head">
                <Archive size={15} color="var(--amber-deep)" />
                <span>{tr('发布资源')}</span>
                <span className="n">{tr('{n} 个文件', { n: assets.length })}</span>
                <span className="spacer" />
                <button type="button" className="btn sm" onClick={async () => {
                  // Start downloads sequentially for Windows assets, or the first asset if none match.
                  const win = assets.filter((a) => ASSET_GROUPS[1].test(a.name));
                  const targets = (win.length ? win : assets.slice(0, 1)).slice(0, 3);
                  for (const a of targets) await startDownload({ owner, repo, tag: selected.tag_name, file: a.name, size: a.size });
                  toast(tr('已加入下载队列（{n} 个）', { n: targets.length }), 'ok');
                }} disabled={assets.length === 0}>
                  <Download size={13} /> {tr('下载推荐文件')}
                </button>
              </div>
              {assets.length === 0 ? (
                <div className="small muted" style={{ padding: '8px 2px' }}>{tr('此版本没有附带可下载的二进制文件，源码可在 GitHub 页面获取。')}</div>
              ) : (
                <>
                  <div className="row gap-8 wrap" style={{ marginBottom: 10 }}>
                    <div className="seg" role="tablist" aria-label={tr('资源类型筛选')}>
                      {ASSET_GROUPS.map((g) => (
                        <button key={g.id} type="button" className={assetFilter === g.id ? 'active' : ''} onClick={() => { setAssetFilter(g.id); setShowAllAssets(false); }}>
                          {tr(g.label)}{g.id === 'all' ? ` ${assets.length}` : ''}
                        </button>
                      ))}
                    </div>
                    <input className="input" style={{ height: 32, width: 190, fontSize: 12.5 }} value={assetQuery} onChange={(e) => { setAssetQuery(e.target.value); setShowAllAssets(false); }} placeholder={tr('筛选文件名…')} aria-label={tr('筛选资源文件名')} />
                  </div>
                  {filteredAssets.length === 0 ? (
                    <div className="small muted" style={{ padding: '10px 2px' }}>{tr('没有符合筛选条件的资源，试试其他类别或清空关键词。')}</div>
                  ) : (
                    <div className="asset-list">
                      {shownAssets.map((a) => (
                        <AssetRow key={a.id || a.name} asset={a} owner={owner} repo={repo} tag={selected.tag_name} settings={settings} toast={toast} />
                      ))}
                    </div>
                  )}
                  {filteredAssets.length > 8 && (
                    <div style={{ textAlign: 'center', marginTop: 8 }}>
                      <button type="button" className="btn ghost sm" onClick={() => setShowAllAssets((v) => !v)}>
                        {showAllAssets ? <><ChevronUp size={14} /> {tr('收起，仅显示前 8 个')}</> : <><ChevronDown size={14} /> {tr('显示全部 {n} 个文件', { n: filteredAssets.length })}</>}
                      </button>
                    </div>
                  )}
                  <div className="asset-note">
                    {tr('下载会保存到「下载/GitHarbor」目录，自动按当前可用线路传输，失败时自动切换其他线路。大型文件建议使用支持断点续传的下载工具。')}
                  </div>
                </>
              )}
            </div>
          </div>

          {repoHistory.length > 0 && (
            <div className="card" style={{ marginTop: 14 }}>
              <div className="card-head">
                <History size={15} color="var(--amber-deep)" />
                <h3>{tr('本仓库的下载记录')}</h3>
                <span className="count">{repoHistory.length}</span>
                <span className="spacer" />
                <button type="button" className="btn ghost sm" onClick={() => navigate({ view: 'downloads' })}><Download size={13} /> {tr('管理全部下载')}</button>
                <button type="button" className="btn ghost sm" onClick={async () => { const r = await clearDownloadHistory(); setHistory((r && r.items) || []); if (r && r.ok) toast(tr('已清空下载记录'), 'ok'); }}><Trash2 size={13} /> {tr('清空记录')}</button>
              </div>
              <div className="mini-list">
                {repoHistory.slice(0, 5).map((h) => (
                  <div key={h.id} className="mini-row" style={{ cursor: 'default' }}>
                    <span className="asset-ic"><FileArchive size={14} /></span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="truncate" style={{ fontWeight: 650, fontSize: 13 }} title={h.file}>{h.file}</div>
                      <div className="tiny muted">{h.tag} · {formatBytes(h.size)} · {timeAgo(h.ts)} · {h.path}</div>
                    </div>
                    <button type="button" className="btn ghost sm" onClick={() => window.gh.downloads.showInFolder(h.path)}><FolderOpen size={13} /> {tr('文件夹')}</button>
                    <button type="button" className="btn sm" onClick={() => window.gh.downloads.openPath(h.path)}><Play size={13} /> {tr('打开')}</button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
