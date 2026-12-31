import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  Search, Star, GitFork, Flame, Clock, Sparkles, ChevronRight, RefreshCw, TrendingUp, Bookmark, ArrowUpRight, Layers, Activity,
} from 'lucide-react';
import { api, AbortToken, isAbort, trendingQuery, popularQuery } from '../api.js';
import { Avatar } from '../components/Avatar.jsx';
import { ErrorState, EmptyState, SkeletonList } from '../components/ErrorState.jsx';
import { compactNumber, formatNumber, timeAgo, languageColor, splitRepo } from '../shared/format.js';
import { parseSmartInput } from '../shared/url.js';
import { tr } from '../i18n.js';

const QUICK_SEARCHES = ['electron/electron', 'microsoft/vscode', 'ollama/ollama', 'langgenius/dify'];

const FEEDS = [
  { id: 'trending', label: '近期热门', icon: Flame, desc: '最近 30 天创建且增长迅速的新项目' },
  { id: 'popular', label: '经典高星', icon: Sparkles, desc: 'GitHub 上星标最多的常青项目' },
  { id: 'recent', label: '最近更新', icon: Clock, desc: '最近一周活跃更新的仓库' },
];

function feedQuery(feed) {
  if (feed === 'popular') return popularQuery();
  if (feed === 'recent') {
    const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    return `pushed:>${since} stars:>2000`;
  }
  return trendingQuery();
}

export function HomePage({ settings, navigate, toast, searchFocusSignal }) {
  const [query, setQuery] = useState('');
  const [feed, setFeed] = useState(settings.defaultFeed || 'trending');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [featured, setFeatured] = useState(null);
  const [featuredErr, setFeaturedErr] = useState(null);
  const [featuredLoading, setFeaturedLoading] = useState(true);
  const [recentList, setRecentList] = useState([]);
  const inputRef = useRef(null);
  const tokenRef = useRef(null);
  const reqSeq = useRef(0);
  const hasDataRef = useRef(false);
  const dataRef = useRef(null);
  dataRef.current = data;
  const token = settings.token;

  useEffect(() => {
    if (searchFocusSignal > 0 && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [searchFocusSignal]);

  const loadFeed = useCallback(async (targetFeed, { fresh = false, silent = false } = {}) => {
    if (!tokenRef.current) tokenRef.current = new AbortToken();
    const seq = ++reqSeq.current;
    if (!silent) {
      if (!hasDataRef.current) setLoading(true);
      if (fresh) setRefreshing(true);
      setError(null);
    }
    try {
      const isRecent = targetFeed === 'recent';
      const res = await api.searchRepos(feedQuery(targetFeed), {
        sort: isRecent ? 'updated' : 'stars',
        order: 'desc',
        page: 1,
        perPage: 12,
      }, { fresh }, tokenRef.current);
      if (seq !== reqSeq.current) return;
      setData(res.data);
      hasDataRef.current = true;
      setError(null);
      // A cached snapshot was painted immediately: revalidate quietly in the background.
      if (res.fromCache || res.stale) {
        api.searchRepos(feedQuery(targetFeed), {
          sort: isRecent ? 'updated' : 'stars',
          order: 'desc',
          page: 1,
          perPage: 12,
        }, { fresh: true }, token).then((freshRes) => {
          if (seq !== reqSeq.current) return;
          setData((prev) => {
            // Do not replace newer data if the manual refresh already finished.
            if (prev && freshRes.meta && prev === dataRef.current) return freshRes.data;
            return prev;
          });
        }).catch(() => { /* keep painted snapshot */ });
      }
    } catch (e) {
      if (isAbort(e) || seq !== reqSeq.current) return;
      if (silent && hasDataRef.current) return; // keep stale feed on background refresh failure
      setError(e);
    } finally {
      if (seq === reqSeq.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [token]);

  // Initial + feed change: cached snapshots return instantly from the main
  // process, followed by a silent fresh revalidation.
  useEffect(() => {
    setData(null);
    hasDataRef.current = false;
    setError(null);
    setLoading(true);
    loadFeed(feed);
    return () => {
      // Cancel this view's in-flight work; a newer request always wins.
      reqSeq.current += 1;
      if (tokenRef.current) tokenRef.current.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feed, token]);

  // Featured "popular" collection + curated picks (loaded once, lightly cached in main)
  useEffect(() => {
    let alive = true;
    const localToken = new AbortToken();
    (async () => {
      setFeaturedLoading(true);
      setFeaturedErr(null);
      try {
        const res = await api.searchRepos('stars:>90000', { sort: 'stars', order: 'desc', page: 1, perPage: 4 }, {}, localToken);
        if (alive) setFeatured(res.data);
      } catch (e) {
        if (alive && !isAbort(e)) setFeaturedErr(e);
      } finally {
        if (alive) setFeaturedLoading(false);
      }
    })();
    return () => { alive = false; localToken.cancel(); };
  }, [token]);

  useEffect(() => {
    setRecentList(Array.isArray(settings.recent) ? settings.recent.slice(0, 5) : []);
  }, [settings.recent]);

  const submit = (raw) => {
    const text = String(raw ?? '').trim();
    if (!text) {
      inputRef.current?.focus();
      return;
    }
    const smart = parseSmartInput(text);
    if (smart) {
      navigate(smart);
      return;
    }
    navigate({ view: 'search', q: text });
  };

  const items = useMemo(() => (data && Array.isArray(data.items) ? data.items : []), [data]);

  return (
    <div className="page">
      <section className="home-hero">
        <div className="hero-content">
          <span className="hero-eyebrow"><span className="dot" />{tr('GitHub Harbor · 稳定抵达每一个仓库')}</span>
          <h1>{tr('跨过网络波动，')}<br /><em>{tr('直达')}</em>{tr(' GitHub 的核心内容。')}</h1>
          <p className="hero-sub">
            {tr('智能选择最快可用线路，稳定浏览仓库、源码文件、Issues 与 Releases。输入仓库名、粘贴链接，或直接搜索。')}
          </p>
          <div className="hero-search">
            <Search size={19} className="search-ic" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') submit(query); }}
              placeholder={tr('搜索仓库，或粘贴 github.com 链接 / owner/repo…')}
              spellCheck={false}
              aria-label={tr('搜索仓库或粘贴链接')}
            />
            <kbd>Enter</kbd>
            <button type="button" className="btn amber" onClick={() => submit(query)}>
              {tr('搜索')}
            </button>
          </div>
          <div className="hero-quick">
            <span className="label">{tr('试试看')}</span>
            {QUICK_SEARCHES.map((q) => (
              <button key={q} type="button" onClick={() => submit(q)}>{q}</button>
            ))}
          </div>
        </div>
      </section>

      {featured && (
        <section>
          <div className="section-head">
            <div>
              <h2><Sparkles size={19} color="var(--amber-deep)" /> {tr('高星精选')}</h2>
              <div className="sub">{tr('GitHub 上星标最多的项目，适合作为探索起点')}</div>
            </div>
          </div>
          <div className="featured-grid">
            {featured.items.slice(0, 4).map((repo, idx) => {
              const { owner, repo: name } = splitRepo(repo.full_name);
              return (
                <article key={repo.id} className="featured-card" onClick={() => navigate({ view: 'repo', owner, repo: name })}>
                  <span className="featured-rank">{String(idx + 1).padStart(2, '0')}</span>
                  <div className="featured-label"><TrendingUp size={13} /> No.{idx + 1} · {repo.language || tr('多语言')}</div>
                  <div className="featured-name"><span className="owner">{owner} / </span>{name}</div>
                  <div className="featured-desc clamp-3">{repo.description || tr('这个仓库的主人还没有填写简介。')}</div>
                  <div className="featured-stats">
                    <span className="meta-stat"><Star size={13} /> <strong>{formatNumber(repo.stargazers_count)}</strong></span>
                    <span className="meta-stat"><GitFork size={13} /> <strong>{compactNumber(repo.forks_count)}</strong></span>
                    <span className="meta-stat"><span className="lang-dot" style={{ background: languageColor(repo.language) }} /> {repo.language || tr('未知语言')}</span>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
      {featuredErr && !featured && (
        <ErrorState compact error={featuredErr} onOpenSettings={() => navigate({ view: 'settings' })} onRetry={() => { setFeaturedErr(null); setFeatured(null); }} style={{ marginTop: 18 }} />
      )}

      <div className="section-head">
        <div>
          <h2><Layers size={19} color="var(--amber-deep)" /> {tr('发现仓库')}</h2>
          <div className="sub">{tr(FEEDS.find((f) => f.id === feed)?.desc || '')}</div>
        </div>
        <div className="filter-row">
          <div className="seg" role="tablist" aria-label={tr('仓库榜单')}>
            {FEEDS.map((f) => {
              const Icon = f.icon;
              return (
                <button key={f.id} role="tab" aria-selected={feed === f.id} className={feed === f.id ? 'active' : ''} onClick={() => { if (feed !== f.id) setFeed(f.id); }}>
                  <Icon size={13} /> {tr(f.label)}
                </button>
              );
            })}
          </div>
          <button type="button" className="btn sm" onClick={() => loadFeed(feed, { fresh: true })} disabled={loading || refreshing} title={tr('跳过缓存重新获取')}>
            <RefreshCw size={13} className={refreshing ? 'spin' : ''} /> {tr('刷新')}
          </button>
        </div>
      </div>

      {loading && !data && <SkeletonList rows={4} height={128} />}
      {error && !loading && (
        <ErrorState
          error={error}
          onRetry={() => loadFeed(feed, { fresh: true })}
          onOpenSettings={() => navigate({ view: 'settings' })}
        />
      )}
      {!loading && !error && items.length === 0 && (
        <div className="card"><EmptyState icon={Search} title={tr('暂时没有可展示的仓库')} description={tr('GitHub 暂未返回结果，请点击刷新重试。')} /></div>
      )}
      {items.length > 0 && (
        <div className="repo-grid">
          {items.map((repo) => {
            const { owner, repo: name } = splitRepo(repo.full_name);
            const isNew = feed === 'trending';
            return (
              <article key={repo.id} className={`repo-card ${isNew ? 'is-new' : ''}`} onClick={() => navigate({ view: 'repo', owner, repo: name })}>
                <div className="repo-card-top">
                  <Avatar id={repo.owner.id} login={repo.owner.login} size="sm" />
                  {isNew && <span className="trend-badge"><Flame size={11} /> {tr('新星')}</span>}
                  <span className="repo-card-name truncate"><span className="owner">{owner} / </span>{name}</span>
                </div>
                <div className="repo-card-desc clamp-2">{repo.description || tr('这个仓库的主人还没有填写简介。')}</div>
                {Array.isArray(repo.topics) && repo.topics.length > 0 && (
                  <div className="row gap-6 wrap" style={{ marginTop: -2 }}>
                    {repo.topics.slice(0, 3).map((t) => <span key={t} className="topic-tag"># {t}</span>)}
                  </div>
                )}
                <div className="repo-card-meta">
                  {repo.language && (
                    <span className="meta-stat"><span className="lang-dot" style={{ background: languageColor(repo.language) }} /> {repo.language}</span>
                  )}
                  <span className="meta-stat"><Star size={13} /> <strong>{compactNumber(repo.stargazers_count)}</strong></span>
                  <span className="meta-stat"><GitFork size={13} /> <strong>{compactNumber(repo.forks_count)}</strong></span>
                  <span className="meta-stat" style={{ marginLeft: 'auto' }}>{repo.pushed_at ? tr('{time}更新', { time: timeAgo(repo.pushed_at) }) : ''}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="home-lower">
        <div className="card">
          <div className="card-head">
            <Activity size={16} color="var(--amber-deep)" />
            <h3>{tr('最近访问')}</h3>
            <span className="count">{recentList.length}/5</span>
          </div>
          {recentList.length === 0 ? (
            <div style={{ padding: '20px 20px 22px', color: 'var(--muted)', fontSize: 13 }}>
              {tr('还没有访问记录。打开任意仓库后，它会出现在这里，方便下次快速返回。')}
            </div>
          ) : (
            <div className="mini-list">
              {recentList.map((r, i) => (
                <button key={`${r.owner}/${r.repo}`} type="button" className="mini-row" onClick={() => navigate({ view: 'repo', owner: r.owner, repo: r.repo })}>
                  <span className="idx">{String(i + 1).padStart(2, '0')}</span>
                  <span className="name" style={{ flex: 1 }}>{r.owner} / {r.repo}</span>
                  <span className="meta">{timeAgo(r.ts)}</span>
                  <ChevronRight size={15} color="var(--faint)" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="card" style={{ background: 'linear-gradient(160deg, #fffdf9, #faf4e6)' }}>
          <div className="card-head" style={{ borderBottomColor: 'transparent', paddingBottom: 4 }}>
            <Bookmark size={16} color="var(--amber-deep)" />
            <h3>{tr('使用小贴士')}</h3>
          </div>
          <div style={{ padding: '8px 22px 22px', display: 'flex', flexDirection: 'column', gap: 13 }}>
            {[
              ['粘贴即达', '在顶部地址栏粘贴 github.com 的仓库、Issue 或 Release 链接，回车即可直达对应视图。'],
              ['先看文件，再看发布', '仓库页的文件树支持按路径搜索文件；Releases 支持在应用内直接下载发布包。'],
              ['线路不稳时', '到「线路与设置」一键测速，或启用「手动锁定线路」指定某一条线路。'],
            ].map(([title, desc]) => (
              <div key={title} style={{ display: 'flex', gap: 11 }}>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--amber)', marginTop: 7, flex: 'none' }} />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>{tr(title)}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.65, marginTop: 1 }}>{tr(desc)}</div>
                </div>
              </div>
            ))}
            <button type="button" className="btn sm" style={{ alignSelf: 'flex-start', marginTop: 2 }} onClick={() => navigate({ view: 'settings' })}>
              {tr('打开线路与设置')} <ArrowUpRight size={13} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
