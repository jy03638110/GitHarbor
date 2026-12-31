import { useEffect, useRef, useState, useCallback } from 'react';
import {
  Search, Star, GitFork, RefreshCw, Bookmark, BookmarkCheck, ExternalLink, SlidersHorizontal, Users, Calendar, Code2,
} from 'lucide-react';
import { api, AbortToken, isAbort, openGithubInBrowser } from '../api.js';
import { Avatar } from '../components/Avatar.jsx';
import { ErrorState, EmptyState, SkeletonList } from '../components/ErrorState.jsx';
import { compactNumber, formatNumber, timeAgo, formatDate, languageColor, splitRepo } from '../shared/format.js';
import { tr } from '../i18n.js';

const SORTS = [
  { id: 'best', label: '最佳匹配', sort: '' },
  { id: 'stars', label: '星标最多', sort: 'stars' },
  { id: 'updated', label: '最近更新', sort: 'updated' },
  { id: 'new', label: '最新创建', sort: '' },
];

function buildQuery(q, filters, sortId) {
  const parts = [q];
  if (filters.lang) parts.push(`language:${filters.lang.includes(' ') ? `"${filters.lang}"` : filters.lang}`);
  if (filters.minStars) parts.push(`stars:>=${filters.minStars}`);
  if (filters.createdAfter) parts.push(`created:>=${filters.createdAfter}`);
  return parts.join(' ');
}

export function SearchPage({ q, settings, navigate, toast, savedState, rememberState }) {
  const initialSort = (savedState && savedState.sort) || 'best';
  const initialFilters = (savedState && savedState.filters) || { lang: '', minStars: '', createdAfter: '' };
  const [input, setInput] = useState(q || '');
  const [filters, setFilters] = useState(initialFilters);
  const [showFilters, setShowFilters] = useState(false);
  const [sort, setSort] = useState(initialSort);
  const [page, setPage] = useState((savedState && savedState.page) || 1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const tokenRef = useRef(null);
  const seqRef = useRef(0);
  const token = settings.token;
  const perPage = settings.pageSize || 20;

  const bookmarked = (owner, repo) => (settings.bookmarks || []).some((b) => b.owner === owner && b.repo === repo);
  const toggleBookmark = (owner, repo) => {
    const exists = bookmarked(owner, repo);
    const next = exists
      ? settings.bookmarks.filter((b) => !(b.owner === owner && b.repo === repo))
      : [{ owner, repo, addedAt: Date.now() }, ...(settings.bookmarks || [])].slice(0, 60);
    window.gh.settings.update({ bookmarks: next });
    toast(exists ? tr('已取消收藏') : tr('已收藏 {repo}', { repo: `${owner}/${repo}` }), 'ok');
  };

  const load = useCallback(async ({ fresh = false, targetPage = page } = {}) => {
    if (!q) return;
    if (tokenRef.current) tokenRef.current.cancel();
    tokenRef.current = new AbortToken();
    const seq = ++seqRef.current;
    if (fresh) setRefreshing(true);
    setLoading(true);
    setError(null);
    const fullQuery = buildQuery(q, filters, sort);
    const sortDef = SORTS.find((s) => s.id === sort) || SORTS[0];
    try {
      const res = await api.searchRepos(fullQuery, {
        sort: sortDef.sort,
        order: 'desc',
        page: targetPage,
        perPage,
      }, { fresh }, token);
      if (seq !== seqRef.current) return;
      setData(res.data);
    } catch (e) {
      if (isAbort(e) || seq !== seqRef.current) return;
      setError(e);
    } finally {
      if (seq === seqRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [q, filters, sort, page, perPage, token]);

  // Reset when the query changes (new search from top bar)
  useEffect(() => {
    setInput(q);
    setPage(1);
    setData(null);
    if (savedState && savedState.q === q) {
      setSort(savedState.sort || 'best');
      setFilters(savedState.filters || { lang: '', minStars: '', createdAfter: '' });
    } else {
      setSort('best');
      setFilters({ lang: '', minStars: '', createdAfter: '' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  useEffect(() => {
    load();
    return () => { seqRef.current += 1; if (tokenRef.current) tokenRef.current.cancel(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, page, sort, filters.lang, filters.minStars, filters.createdAfter, perPage, token]);

  useEffect(() => {
    rememberState({ q, page, sort, filters });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, page, sort, filters]);

  const submit = (e) => {
    e?.preventDefault?.();
    const text = input.trim();
    if (!text) return;
    if (text !== q) navigate({ view: 'search', q: text });
    else load({ fresh: true });
  };

  const total = data ? data.total_count || 0 : 0;
  const totalPages = Math.min(100, Math.max(1, Math.ceil(total / perPage)));
  const items = data && Array.isArray(data.items) ? data.items : [];
  const activeFilterCount = [filters.lang, filters.minStars, filters.createdAfter].filter(Boolean).length;

  const goPage = (p) => {
    if (p < 1 || p > totalPages || p === page) return;
    setPage(p);
  };

  return (
    <div className="page">
      <div className="breadcrumb" style={{ marginBottom: 12 }}>
        <button type="button" onClick={() => navigate({ view: 'home' })}>{tr('发现')}</button>
        <span>/</span>
        <span className="cur">{tr('搜索')}</span>
      </div>
      <div className="section-head" style={{ margin: '0 2px 16px', alignItems: 'center' }}>
        <div style={{ minWidth: 0 }}>
          <h2 style={{ fontSize: 24, wordBreak: 'break-all' }}>
            <Search size={20} color="var(--amber-deep)" /> “{q}”
          </h2>
          <div className="sub">
            {data
              ? tr('在 GitHub 上找到约 {total} 个仓库{incomplete}', {
                total: formatNumber(total),
                incomplete: data.incomplete_results ? tr('（结果可能不完整）') : '',
              })
              : tr('正在搜索 GitHub 仓库…')}
          </div>
        </div>
        <button type="button" className="btn sm" onClick={() => load({ fresh: true })} disabled={loading || refreshing}>
          <RefreshCw size={13} className={loading || refreshing ? 'spin' : ''} /> {tr('刷新')}
        </button>
      </div>

      <form onSubmit={submit} className="card card-pad" style={{ padding: '14px 16px', marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="row gap-8 wrap">
          <div style={{ position: 'relative', flex: '1 1 280px', minWidth: 220 }}>
            <Search size={15} style={{ position: 'absolute', left: 12, top: 11, color: 'var(--faint)' }} />
            <input
              className="input"
              style={{ paddingLeft: 34 }}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={tr('搜索仓库名称、描述或关键词，支持 language:rust 等限定')}
              spellCheck={false}
              aria-label={tr('搜索关键词')}
            />
          </div>
          <button type="submit" className="btn primary"><Search size={14} /> {tr('搜索')}</button>
          <button type="button" className={`btn ${showFilters ? 'amber' : ''}`} onClick={() => setShowFilters((v) => !v)}>
            <SlidersHorizontal size={14} /> {tr('筛选')}{activeFilterCount > 0 ? ` · ${activeFilterCount}` : ''}
          </button>
        </div>
        {showFilters && (
          <div className="form-grid" style={{ gridTemplateColumns: '1.2fr 1fr 1fr', paddingTop: 4, borderTop: '1px dashed var(--line)' }}>
            <div className="field">
              <label><Code2 size={11} style={{ verticalAlign: -1 }} /> {tr('编程语言')}</label>
              <input className="input" value={filters.lang} onChange={(e) => setFilters((f) => ({ ...f, lang: e.target.value }))} placeholder={tr('例如 Rust、TypeScript')} />
            </div>
            <div className="field">
              <label><Star size={11} style={{ verticalAlign: -1 }} /> {tr('最低星标数')}</label>
              <input className="input" type="number" min="0" value={filters.minStars} onChange={(e) => setFilters((f) => ({ ...f, minStars: e.target.value }))} placeholder={tr('例如 1000')} />
            </div>
            <div className="field">
              <label><Calendar size={11} style={{ verticalAlign: -1 }} /> {tr('创建于之后')}</label>
              <input className="input" type="date" value={filters.createdAfter} onChange={(e) => setFilters((f) => ({ ...f, createdAfter: e.target.value }))} />
            </div>
          </div>
        )}
        <div className="row gap-10 wrap" style={{ justifyContent: 'space-between' }}>
          <div className="seg" role="tablist" aria-label={tr('排序方式')}>
            {SORTS.map((s) => (
              <button key={s.id} type="button" className={sort === s.id ? 'active' : ''} onClick={() => { setSort(s.id); setPage(1); }}>{tr(s.label)}</button>
            ))}
          </div>
          <div className="row gap-8">
            <span className="small muted">{tr('每页')}</span>
            <select className="select" value={perPage} onChange={(e) => window.gh.settings.update({ pageSize: Number(e.target.value) })} aria-label={tr('每页条数')}>
              {[10, 20, 30, 50].map((n) => <option key={n} value={n}>{tr('{n} 条', { n })}</option>)}
            </select>
            {activeFilterCount > 0 && (
              <button type="button" className="btn ghost sm" onClick={() => setFilters({ lang: '', minStars: '', createdAfter: '' })}>{tr('清除筛选')}</button>
            )}
          </div>
        </div>
      </form>

      {loading && !data && <SkeletonList rows={5} height={112} />}
      {error && (
        <ErrorState
          error={error}
          onRetry={() => load({ fresh: true })}
          onOpenSettings={() => navigate({ view: 'settings' })}
          extraActions={(
            <button type="button" className="btn sm" onClick={() => openGithubInBrowser(`https://github.com/search?q=${encodeURIComponent(buildQuery(q, filters, sort))}&type=repositories`, settings)}>
              <ExternalLink size={13} /> {tr('在 GitHub 网页搜索')}
            </button>
          )}
        />
      )}
      {!loading && !error && items.length === 0 && data && (
        <div className="card">
          <EmptyState
            icon={Search}
            title={tr('没有找到匹配的仓库')}
            description={tr('可以尝试缩短关键词、减少筛选条件，或检查拼写后重试。')}
            action={<button type="button" className="btn sm" style={{ marginTop: 8 }} onClick={() => { setFilters({ lang: '', minStars: '', createdAfter: '' }); setInput(q.split(/\s+/)[0]); navigate({ view: 'search', q: q.split(/\s+/)[0] }); }}>{tr('清除筛选重新搜索')}</button>}
          />
        </div>
      )}
      {items.length > 0 && (
        <>
          {error && (
            <ErrorState compact error={error} onRetry={() => load({ fresh: true })} style={{ marginBottom: 12 }} />
          )}
          <div className="repo-grid">
            {items.map((repo) => {
              const { owner, repo: name } = splitRepo(repo.full_name);
              const saved = bookmarked(owner, name);
              return (
                <article key={repo.id} className="repo-card" onClick={() => navigate({ view: 'repo', owner, repo: name })}>
                  <div className="repo-card-top">
                    <Avatar id={repo.owner.id} login={repo.owner.login} size="sm" />
                    <span className="repo-card-name truncate"><span className="owner">{owner} / </span>{name}</span>
                    <button
                      type="button"
                      className="icon-btn sm"
                      style={{ marginLeft: 'auto', color: saved ? 'var(--amber-deep)' : 'var(--faint)' }}
                      title={saved ? tr('取消收藏') : tr('收藏仓库')}
                      aria-label={saved ? tr('取消收藏') : tr('收藏仓库')}
                      onClick={(e) => { e.stopPropagation(); toggleBookmark(owner, name); }}
                    >
                      {saved ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
                    </button>
                  </div>
                  <div className="repo-card-desc clamp-2">{repo.description || tr('这个仓库的主人还没有填写简介。')}</div>
                  {Array.isArray(repo.topics) && repo.topics.length > 0 && (
                    <div className="row gap-6 wrap" style={{ marginTop: -2 }}>
                      {repo.topics.slice(0, 4).map((t) => <span key={t} className="topic-tag"># {t}</span>)}
                    </div>
                  )}
                  <div className="repo-card-meta">
                    {repo.language && <span className="meta-stat"><span className="lang-dot" style={{ background: languageColor(repo.language) }} /> {repo.language}</span>}
                    <span className="meta-stat"><Star size={13} /> <strong>{compactNumber(repo.stargazers_count)}</strong></span>
                    <span className="meta-stat"><GitFork size={13} /> <strong>{compactNumber(repo.forks_count)}</strong></span>
                    <span className="meta-stat" style={{ marginLeft: 'auto' }}>{repo.pushed_at ? tr('{time}更新', { time: timeAgo(repo.pushed_at) }) : ''}</span>
                  </div>
                </article>
              );
            })}
          </div>
          <div className="pagination">
            <button type="button" disabled={page <= 1} onClick={() => goPage(page - 1)} aria-label={tr('上一页')}>‹</button>
            {(() => {
              const nums = [];
              const maxShow = 5;
              let start = Math.max(1, page - Math.floor(maxShow / 2));
              const end = Math.min(totalPages, start + maxShow - 1);
              start = Math.max(1, end - maxShow + 1);
              for (let i = start; i <= end; i += 1) nums.push(i);
              const out = [];
              if (start > 1) out.push(<button key="first" type="button" onClick={() => goPage(1)}>1</button>, start > 2 ? <span key="e1" className="p-info">…</span> : null);
              for (const n of nums) out.push(<button key={n} type="button" className={n === page ? 'active' : ''} onClick={() => goPage(n)}>{n}</button>);
              if (end < totalPages) out.push(end < totalPages - 1 ? <span key="e2" className="p-info">…</span> : null, <button key="last" type="button" onClick={() => goPage(totalPages)}>{totalPages}</button>);
              return out;
            })()}
            <button type="button" disabled={page >= totalPages} onClick={() => goPage(page + 1)} aria-label={tr('下一页')}>›</button>
            <span className="p-info">{tr('第 {page} / {totalPages} 页', { page, totalPages })}</span>
          </div>
          <div className="row gap-6" style={{ justifyContent: 'center', marginTop: 8 }}>
            <span className="tiny faint"><Users size={11} style={{ verticalAlign: -1 }} /> {tr('搜索结果由 GitHub Search API 提供，单页上限 100 条 · 数据截至 {date}', { date: formatDate(Date.now()) })}</span>
          </div>
        </>
      )}
    </div>
  );
}
