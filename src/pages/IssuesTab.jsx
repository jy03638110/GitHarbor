import { useEffect, useRef, useState, useCallback } from 'react';
import {
  CircleDot, CircleCheck, CircleX, GitPullRequest, GitMerge, MessageCircle, ChevronLeft, ArrowLeft, RefreshCw, ExternalLink, Copy,
  Clock, User, Tag, AlertCircle, Link2, Plus, CircleSlash,
} from 'lucide-react';
import { api, AbortToken, isAbort, openGithubInBrowser, copyText } from '../api.js';
import { Avatar } from '../components/Avatar.jsx';
import { Markdown } from '../components/Markdown.jsx';
import { ErrorState, EmptyState, SkeletonList, InlineNotice } from '../components/ErrorState.jsx';
import { timeAgo, formatDate, formatNumber } from '../shared/format.js';
import { issueUrl, repoUrl } from '../shared/url.js';
import { tr } from '../i18n.js';

const STATES = [
  { id: 'open', label: '开启中' },
  { id: 'closed', label: '已关闭' },
  { id: 'all', label: '全部' },
];

function labelStyle(label) {
  const hex = (label.color || '888888').replace('#', '').padStart(6, '0');
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return {
    background: `#${hex}22`,
    color: luma > 0.55 ? '#1f2a33' : `rgb(${Math.round(r * 0.62)}, ${Math.round(g * 0.62)}, ${Math.round(b * 0.62)})`,
    border: `1px solid #${hex}55`,
  };
}

function scrollContentTop() {
  const el = document.getElementById('content');
  if (el) el.scrollTop = 0;
}

function IssueRow({ item, isPull, owner, repo, onOpen }) {
  const state = isPull ? (item.merged_at ? 'merged' : item.state === 'open' ? 'open' : 'closed') : (item.state === 'open' ? 'open' : 'closed');
  const StateIcon = state === 'open' ? CircleDot : state === 'merged' ? GitMerge : (isPull ? GitPullRequest : CircleX);
  const labels = Array.isArray(item.labels) ? item.labels : [];
  const kindText = isPull ? (state === 'open' ? tr('开启中的 Pull Request') : state === 'merged' ? tr('已合并的 Pull Request') : tr('已关闭的 Pull Request')) : (state === 'open' ? tr('开启中的 Issue') : tr('已关闭的 Issue'));
  return (
    <button
      type="button"
      className="issue-row"
      onClick={() => onOpen(item)}
    >
      <span className={`issue-ic ${state}`}>
        <StateIcon size={18} strokeWidth={2.1} />
      </span>
      <span className="issue-main">
        <span className="issue-title" style={{ display: 'block' }}>{item.title}</span>
        <span className="issue-sub">
          <span className="num">#{item.number}</span>
          <span>{tr('{kind} · 由', { kind: kindText })}</span>
          <span style={{ fontWeight: 650, color: 'var(--ink-2)' }}>{item.user ? item.user.login : 'ghost'}</span>
          <span>{tr('创建于 {time}', { time: timeAgo(item.created_at) })}</span>
          {item.comments > 0 && <span>{tr('· {n} 条评论', { n: item.comments })}</span>}
        </span>
        {labels.length > 0 && (
          <span className="issue-labels">
            {labels.slice(0, 5).map((l) => (
              <span key={l.id || l.name} className="chip" style={{ height: 21, fontSize: 11, padding: '0 8px', ...labelStyle(l) }}>{l.name}</span>
            ))}
            {labels.length > 5 && <span className="tiny faint" style={{ alignSelf: 'center' }}>+{labels.length - 5}</span>}
          </span>
        )}
      </span>
      {item.comments > 0 && (
        <span className="issue-comments" title={tr('{n} 条评论', { n: item.comments })}>
          <MessageCircle size={13} /> {item.comments}
        </span>
      )}
    </button>
  );
}

function IssueDetail({ owner, repo, number, isPull, settings, navigate, toast, onBack, savedState, rememberState }) {
  const token = settings.token;
  const [item, setItem] = useState(savedState && savedState.item && savedState.item.number === number ? savedState.item : null);
  const [comments, setComments] = useState((savedState && savedState.comments) || null);
  const [commentsError, setCommentsError] = useState(null);
  const [loading, setLoading] = useState(!item);
  const [error, setError] = useState(null);
  const [commentsLoading, setCommentsLoading] = useState(true);
  const [retryTick, setRetryTick] = useState(0);
  const tokenRef = useRef(null);

  useEffect(() => {
    let alive = true;
    if (tokenRef.current) tokenRef.current.cancel();
    tokenRef.current = new AbortToken();
    const myToken = tokenRef.current;
    setLoading(!item);
    setError(null);
    setCommentsLoading(true);
    setCommentsError(null);
    (async () => {
      try {
        const res = isPull ? await api.pull?.(owner, repo, number, { fresh: true }, myToken) : await api.issue(owner, repo, number, { fresh: false }, myToken);
        if (alive && res) {
          setItem(res.data);
          setError(null);
          setLoading(false);
        }
      } catch (e) {
        if (alive && !isAbort(e)) {
          setError(e);
          setLoading(false);
        }
      }
      try {
        const cRes = await api.issueComments(owner, repo, number, 1, 100, {}, myToken);
        if (alive) {
          setComments(Array.isArray(cRes.data) ? cRes.data : []);
          setCommentsLoading(false);
        }
      } catch (e) {
        if (alive && !isAbort(e)) {
          setCommentsError(e);
          setCommentsLoading(false);
        }
      }
    })();
    return () => { alive = false; myToken.cancel(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, repo, number, isPull, token, retryTick]);

  useEffect(() => {
    rememberState({ item, comments });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item, comments]);

  if (loading && !item) {
    return (
      <div className="card card-pad">
        <div className="skeleton sk-line" style={{ width: '60%', height: 20 }} />
        <div className="skeleton sk-line" style={{ width: '30%' }} />
        <div className="skeleton" style={{ height: 180, marginTop: 16, borderRadius: 12 }} />
      </div>
    );
  }
  if (error && !item) {
    return (
      <ErrorState
        error={error}
        onRetry={() => setRetryTick((n) => n + 1)}
        onBack={onBack}
        backLabel={tr('返回列表')}
        onOpenSettings={() => navigate({ view: 'settings' })}
        extraActions={<button type="button" className="btn sm" onClick={() => openGithubInBrowser(issueUrl(owner, repo, number), settings)}><ExternalLink size={13} /> {tr('在 GitHub 打开')}</button>}
      />
    );
  }
  if (!item) return null;

  const state = item.merged_at ? 'merged' : item.state === 'open' ? 'open' : 'closed';
  const StateIcon = state === 'open' ? CircleDot : state === 'merged' ? GitMerge : CircleX;
  const stateText = isPull ? (state === 'open' ? tr('开启中') : state === 'merged' ? tr('已合并') : tr('已关闭')) : (state === 'open' ? tr('开启中') : tr('已关闭'));
  const labels = Array.isArray(item.labels) ? item.labels : [];
  const assignees = Array.isArray(item.assignees) ? item.assignees : [];
  const seen = new Set();
  const timeline = [];
  const add = (c, kind) => {
    const k = `${kind}:${c.id}`;
    if (!c || seen.has(k)) return;
    seen.add(k);
    timeline.push({ ...c, _kind: kind });
  };
  add(item, 'body');
  if (Array.isArray(item.comments_data)) item.comments_data.forEach((c) => add(c, 'comment'));
  if (Array.isArray(comments)) comments.forEach((c) => add(c, 'comment'));
  timeline.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));

  const link = issueUrl(owner, repo, number);
  const cleanBody = String(item.body || '').replace(/\r\n/g, '\n');
  const mentions = [...new Set((cleanBody.match(/(^|\s)@([A-Za-z0-9-]{1,39})/g) || []).map((m) => m.trim().slice(1)))].slice(0, 8);
  const refs = [...new Set((cleanBody.match(/#\d+/g) || []))].slice(0, 10);

  return (
    <div>
      <div className="row gap-8" style={{ marginBottom: 10, flexWrap: 'wrap' }}>
        <button type="button" className="btn sm" onClick={onBack}><ArrowLeft size={14} /> {tr('返回列表')}</button>
        <span className="spacer" />
        <button type="button" className="btn ghost sm" onClick={async () => { await copyText(link); toast(tr('已复制 Issue 链接'), 'ok'); }}><Copy size={13} /> {tr('复制链接')}</button>
        <button type="button" className="btn sm" onClick={() => openGithubInBrowser(link, settings)}><ExternalLink size={13} /> {tr('在 GitHub 打开')}</button>
      </div>
      <div className="card">
        <div className="issue-detail-head">
          <div className="issue-detail-title">
            <span className={`issue-ic ${state}`} style={{ marginTop: 3 }}><StateIcon size={22} /></span>
            <span>{item.title}</span>
            <span className="idx">#{item.number}</span>
          </div>
          <div className="issue-detail-meta">
            <span className={`pill ${state}`}>{stateText}</span>
            {labels.map((l) => <span key={l.id || l.name} className="chip" style={{ height: 22, fontSize: 11.5, ...labelStyle(l) }}>{l.name}</span>)}
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Avatar id={item.user && item.user.id} login={item.user && item.user.login} size="xs" />
              <strong style={{ color: 'var(--ink-2)' }}>{item.user ? item.user.login : 'ghost'}</strong> {tr('创建于 {date}', { date: formatDate(item.created_at, true) })}
            </span>
            {assignees.length > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><User size={12} /> {tr('指派给 {names}', { names: assignees.map((a) => a.login).join(tr('、')) })}</span>
            )}
          </div>
        </div>
        <div className="thread" style={{ padding: '18px 22px 22px' }}>
          {timeline.map((c) => {
            const isOwner = item.user && c.user && c.user.login === item.user.login;
            const isBody = c._kind === 'body';
            return (
              <article key={`${c._kind}:${c.id}`} className="comment-card">
                <div className="comment-head">
                  <Avatar id={c.user && c.user.id} login={c.user && c.user.login} size="sm" />
                  <strong>{c.user ? c.user.login : 'ghost'}</strong>
                  {isBody && <span className={`badge ${isOwner ? 'owner' : ''}`}>{tr('正文')}</span>}
                  {c.author_association === 'OWNER' && !isBody && <span className="badge owner">{tr('维护者')}</span>}
                  {c.author_association === 'MEMBER' && <span className="badge">{tr('成员')}</span>}
                  <span className="when" title={formatDate(c.created_at, true)}>{timeAgo(c.created_at)}</span>
                </div>
                <div className="comment-body">
                  <Markdown
                    source={c.body || ''}
                    resolveUrl={(href) => (href.startsWith('#') ? `${link}${href}` : undefined)}
                    onOpenLink={(url) => openGithubInBrowser(url, settings)}
                    onCopyCode={async (code) => { await copyText(code); toast(tr('已复制代码块'), 'ok'); }}
                  />
                </div>
              </article>
            );
          })}
          {item.pull_request && (
            <div className="banner info">
              <GitPullRequest size={15} />
              <div>{tr('这是一个拉取请求（Pull Request）。合并状态与代码差异请在 GitHub 页面查看完整信息。')}</div>
            </div>
          )}
          {commentsError && (
            <InlineNotice kind="warn" icon={AlertCircle}>
              {tr('部分评论未能加载（{reason}）。正文与已加载的评论仍可阅读。', { reason: commentsError.info ? commentsError.info.title : tr('网络异常') })}
              <button type="button" className="btn ghost sm" style={{ marginLeft: 6 }} onClick={() => setRetryTick((n) => n + 1)}><RefreshCw size={12} /> {tr('重试')}</button>
            </InlineNotice>
          )}
          {commentsLoading && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--muted)', fontSize: 12.5, padding: '4px 4px' }}>{tr('正在加载评论…')}</div>
          )}
        </div>
        {(mentions.length > 0 || refs.length > 0) && (
          <div style={{ padding: '12px 22px 16px', borderTop: '1px solid var(--line)', display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12.5, color: 'var(--muted)', background: 'var(--surface-2)' }}>
            {refs.length > 0 && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Link2 size={13} /> {tr('关联引用：')}{refs.map((r) => <span key={r} className="chip" style={{ height: 22, fontSize: 11 }}>{r}</span>)}</span>}
            {mentions.length > 0 && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><User size={13} /> {tr('提到：')}{mentions.map((m) => <span key={m} className="chip" style={{ height: 22, fontSize: 11 }}>@{m}</span>)}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

export function IssuesTab({ owner, repo, repoData, settings, navigate, toast, savedState, rememberState, issueAction, onActionHandled }) {
  const token = settings.token;
  const saved = savedState || {};
  const [kind, setKind] = useState(saved.kind || 'issues');
  const [state, setState] = useState(saved.state || 'open');
  const [sort, setSort] = useState(saved.sort || 'created');
  const [page, setPage] = useState(saved.page || 1);
  const [data, setData] = useState(saved.data || null);
  const [loading, setLoading] = useState(!saved.data);
  const [error, setError] = useState(null);
  const [activeNumber, setActiveNumber] = useState(null);
  const [activeIsPull, setActiveIsPull] = useState(false);
  const [detailState, setDetailState] = useState(null);
  const seqRef = useRef(0);
  const tokenRef = useRef(null);
  const perPage = 15;

  // Deep link: open a specific issue/PR number
  useEffect(() => {
    if (!issueAction) return;
    if (issueAction.tab === 'pulls' && kind !== 'pulls') {
      setKind('pulls');
      setPage(1);
      setData(null);
      load({ kind: 'pulls', page: 1 }).catch(() => {});
    }
    if (Number.isInteger(issueAction.number)) {
      setActiveNumber(issueAction.number);
      setActiveIsPull(Boolean(issueAction.isPull) || issueAction.tab === 'pulls');
      setDetailState(null);
      scrollContentTop();
    }
    onActionHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issueAction]);

  const openIssue = (item) => {
    setActiveIsPull(kind === 'pulls');
    setActiveNumber(item.number);
    setDetailState(null);
    scrollContentTop();
  };

  const load = useCallback(async (opts = {}) => {
    const targetKind = opts.kind ?? kind;
    const targetState = opts.state ?? state;
    const targetSort = opts.sort ?? sort;
    const targetPage = opts.page ?? page;
    if (tokenRef.current) tokenRef.current.cancel();
    tokenRef.current = new AbortToken();
    const seq = ++seqRef.current;
    setLoading(true);
    setError(null);
    try {
      const stateParam = targetState === 'all' ? 'all' : targetState;
      const res = targetKind === 'pulls'
        ? await api.pulls(owner, repo, { state: stateParam, sort: targetSort, page: targetPage, perPage }, { fresh: opts.fresh === true }, tokenRef.current)
        : await api.issues(owner, repo, { state: stateParam, sort: targetSort, page: targetPage, perPage }, { fresh: opts.fresh === true }, tokenRef.current);
      if (seq !== seqRef.current) return;
      const items = Array.isArray(res.data) ? res.data.filter((x) => targetKind === 'pulls' || !x.pull_request) : [];
      setData({ items, rawCount: Array.isArray(res.data) ? res.data.length : 0, hasNext: Boolean(res.meta && res.meta.headers && res.meta.headers.link && /rel="next"/.test(res.meta.headers.link)) });
    } catch (e) {
      if (isAbort(e) || seq !== seqRef.current) return;
      setError(e);
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, [owner, repo, kind, state, sort, page, token]);

  useEffect(() => {
    if (!data) load();
    return () => { seqRef.current += 1; if (tokenRef.current) tokenRef.current.cancel(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, repo]);

  // Reset when repo changes (state is local to this tab instance, which is keyed by owner/repo)
  useEffect(() => {
    rememberState(activeNumber ? { ...saved, kind, state, sort, page, data } : { kind, state, sort, page, data });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, state, sort, page, data, activeNumber]);

  const changeKind = (k) => {
    if (k === kind) return;
    setKind(k);
    setPage(1);
    setData(null);
    load({ kind: k, page: 1 });
  };
  const changeState = (s) => {
    if (s === state) return;
    setState(s);
    setPage(1);
    setData(null);
    load({ state: s, page: 1 });
  };
  const changeSort = (s) => {
    if (s === sort) return;
    setSort(s);
    setPage(1);
    setData(null);
    load({ sort: s, page: 1 });
  };

  const counts = repoData ? repoData.open_issues_count : null;

  if (activeNumber) {
    return (
      <IssueDetail
        key={`${owner}/${repo}#${activeNumber}`}
        owner={owner}
        repo={repo}
        number={activeNumber}
        isPull={activeIsPull}
        settings={settings}
        navigate={navigate}
        toast={toast}
        savedState={detailState}
        rememberState={setDetailState}
        onBack={() => { setActiveNumber(null); setDetailState(null); scrollContentTop(); }}
      />
    );
  }

  const items = (data && data.items) || [];
  const hasNext = Boolean(data && data.hasNext);

  return (
    <div>
      <div className="issues-toolbar">
        <div className="seg" role="tablist" aria-label={tr('问题或拉取请求')}>
          <button type="button" role="tab" aria-selected={kind === 'issues'} className={kind === 'issues' ? 'active' : ''} onClick={() => changeKind('issues')}>
            <CircleDot size={13} /> Issues <span className="n">{repoData ? formatNumber(repoData.open_issues_count || 0) : '—'}</span>
          </button>
          <button type="button" role="tab" aria-selected={kind === 'pulls'} className={kind === 'pulls' ? 'active' : ''} onClick={() => changeKind('pulls')}>
            <GitPullRequest size={13} /> Pull Requests
          </button>
        </div>
        <div className="seg" role="tablist" aria-label={tr('状态筛选')}>
          {STATES.map((s) => (
            <button key={s.id} type="button" className={state === s.id ? 'active' : ''} onClick={() => changeState(s.id)}>{tr(s.label)}</button>
          ))}
        </div>
        <select className="select" value={sort} onChange={(e) => changeSort(e.target.value)} aria-label={tr('排序方式')}>
          <option value="created">{tr('最新创建')}</option>
          <option value="updated">{tr('最近更新')}</option>
          <option value="comments">{tr('评论最多')}</option>
        </select>
        <span className="spacer" />
        <button type="button" className="btn ghost sm" onClick={() => load({ fresh: true })} disabled={loading} title={tr('刷新列表')}>
          <RefreshCw size={13} className={loading ? 'spin' : ''} /> {tr('刷新')}
        </button>
        <button type="button" className="btn sm" onClick={() => openGithubInBrowser(kind === 'pulls' ? `${repoUrl(owner, repo)}/pulls` : `${repoUrl(owner, repo)}/issues`, settings)}>
          <ExternalLink size={13} /> {tr('GitHub 查看')}
        </button>
        <button type="button" className="btn primary sm" onClick={() => openGithubInBrowser(`${repoUrl(owner, repo)}/issues/new`, settings)} title={tr('新建 Issue 需要在 GitHub 登录后提交')}>
          <Plus size={13} /> {tr('新建 Issue')}
        </button>
      </div>

      {loading && !data && (
        <div className="card card-pad"><SkeletonList rows={5} card={false} /></div>
      )}
      {error && (
        <ErrorState
          error={error}
          onRetry={() => load({ fresh: true })}
          onOpenSettings={() => navigate({ view: 'settings' })}
          extraActions={<button type="button" className="btn sm" onClick={() => openGithubInBrowser(kind === 'pulls' ? `${repoUrl(owner, repo)}/pulls` : `${repoUrl(owner, repo)}/issues`, settings)}><ExternalLink size={13} /> {tr('在 GitHub 网页查看')}</button>}
        />
      )}
      {!loading && !error && data && items.length === 0 && (
        <div className="card">
          <EmptyState
            icon={CircleCheck}
            title={kind === 'pulls' ? tr('没有符合条件的 Pull Request') : tr('没有符合条件的 Issue')}
            description={state === 'open' ? tr('当前筛选条件下没有开启中的条目，可以切换到「已关闭」或「全部」查看。') : tr('可以更换状态筛选或排序方式后再试。')}
            action={<button type="button" className="btn sm" style={{ marginTop: 8 }} onClick={() => changeState('all')}>{tr('查看全部')}</button>}
          />
        </div>
      )}
      {error && data && (
        <ErrorState compact error={error} onRetry={() => load({ fresh: true })} style={{ marginBottom: 10 }} />
      )}
      {data && items.length > 0 && (
        <>
          <div className="card issue-list">
            {items.map((item) => (
              <IssueRow key={`${kind}:${item.id}`} item={item} isPull={kind === 'pulls'} owner={owner} repo={repo} onOpen={openIssue} />
            ))}
          </div>
          <div className="pagination">
            <button type="button" disabled={page <= 1 || loading} onClick={() => { const p = page - 1; setPage(p); load({ page: p }); }} aria-label={tr('上一页')}>‹</button>
            <span className="p-info">{tr('第 {page} 页', { page })}{counts != null && kind === 'issues' && state === 'open' ? tr(' · 开启中 {n} 项', { n: formatNumber(counts) }) : ''}</span>
            <button type="button" disabled={!hasNext || loading} onClick={() => { const p = page + 1; setPage(p); load({ page: p }); }} aria-label={tr('下一页')}>›</button>
          </div>
          <div className="row gap-6" style={{ justifyContent: 'center', marginTop: 6 }}>
            <span className="tiny faint"><Clock size={11} style={{ verticalAlign: -1 }} /> {tr('列表最多可翻阅至第 1000 条结果，更多内容请在 GitHub 查看')}</span>
          </div>
        </>
      )}
    </div>
  );
}
