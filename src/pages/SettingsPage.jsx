import { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyRound, Route, Gauge, Zap, Plus, Trash2, RefreshCw, Eye, EyeOff, Check, Copy, ExternalLink, ShieldCheck, Info, AlertTriangle,
  Settings, Globe, Lock, FolderOpen, Clock, RotateCcw, Bookmark, History, CircleAlert, Wifi, Server, Laptop, Download, Rocket,
} from 'lucide-react';
import { api, copyText, appInfo, getRouteStatus, subscribeRouteStatus } from '../api.js';
import { Avatar } from '../components/Avatar.jsx';
import { Modal } from '../components/Modal.jsx';
import { ErrorState, InlineNotice, Spinner } from '../components/ErrorState.jsx';
import { formatResetTime, formatNumber, formatDate, timeAgo } from '../shared/format.js';
import { repoUrl } from '../shared/url.js';
import { clearDownloadHistory } from '../downloads.js';
import { tr } from '../i18n.js';

const KIND_LABEL = { direct: '官方', proxy: '代理', jsdelivr: 'CDN' };

function maskToken(t) {
  if (!t) return '';
  if (t.length <= 10) return `${t.slice(0, 2)}••••`;
  return `${t.slice(0, 4)}••••••${t.slice(-4)}`;
}

export function SettingsPage({ settings, navigate, toast, routeStatus, setRouteStatus }) {
  const [tokenInput, setTokenInput] = useState(settings.token || '');
  const [showToken, setShowToken] = useState(false);
  const [tokenBusy, setTokenBusy] = useState(false);
  const [tokenCheck, setTokenCheck] = useState(null); // { ok, text, user? }
  const [bench, setBench] = useState({}); // routeId -> { ok, ms, code } | { running: true }
  const [benching, setBenching] = useState(false);
  const [quota, setQuota] = useState(routeStatus && routeStatus.quota ? routeStatus.quota : null);
  const [quotaLoading, setQuotaLoading] = useState(false);
  const [quotaError, setQuotaError] = useState(null);
  const [info, setInfo] = useState(null);
  const [history, setHistory] = useState([]);
  const [adding, setAdding] = useState(false);
  const [custom, setCustom] = useState({ name: '', base: '', api: true });
  const [customError, setCustomError] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const tokenDirty = tokenInput.trim() !== (settings.token || '');
  const tokenTimer = useRef(null);

  useEffect(() => {
    setTokenInput(settings.token || '');
  }, [settings.token]);

  useEffect(() => {
    appInfo().then((r) => { if (r && r.ok) setInfo(r); }).catch(() => {});
    window.gh.downloads.history().then((r) => { if (r && r.ok) setHistory(r.items || []); }).catch(() => {});
  }, []);

  useEffect(() => {
    const off = subscribeRouteStatus((st) => { if (st.quota) setQuota(st.quota); });
    return off;
  }, []);

  // Refresh quota info when entering the page (direct API, stale-while-revalidate handled in main)
  const loadQuota = async () => {
    setQuotaLoading(true);
    setQuotaError(null);
    try {
      const [rl, st] = await Promise.all([
        api.rateLimit({ fresh: false }, settings.token),
        window.gh.net.status(),
      ]);
      setRouteStatus(st && st.ok ? st.status : null);
      const core = rl.data && rl.data.resources && rl.data.resources.core;
      if (core) {
        const fromStatus = st && st.ok && st.status.quota && st.status.quota.routeId === 'direct' ? st.status.quota : null;
        const candidate = fromStatus && typeof fromStatus.remaining === 'number' ? fromStatus.remaining : null;
        // GitHub documents that /rate_limit may return a cached value; the live
        // remaining count seen on real responses is the better number to show.
        const remaining = candidate != null ? candidate : core.remaining;
        const limited = remaining === 0;
        setQuota({
          limited,
          remaining,
          limit: core.limit,
          resetAt: core.reset * 1000,
          routeId: 'direct',
          fromApi: true,
          apiRemaining: core.remaining,
          candidate,
        });
      }
    } catch (e) {
      if (e && e.info && e.info.code === 'RATE_LIMITED' && e.info.rateLimit) {
        setQuota({ limited: true, remaining: 0, limit: null, resetAt: e.info.rateLimit.resetAt, routeId: 'direct', fromApi: false });
      } else {
        setQuotaError(e);
      }
    } finally {
      setQuotaLoading(false);
    }
  };

  useEffect(() => {
    loadQuota();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.token]);

  // ---------- token actions
  const saveToken = async () => {
    const value = tokenInput.trim();
    if (value && !/^(gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,})$/.test(value)) {
      setTokenCheck({ ok: false, text: tr('Token 格式看起来不正确：经典 Token 以 ghp_ 开头，细粒度 Token 以 github_pat_ 开头。') });
      return;
    }
    setTokenBusy(true);
    setTokenCheck(null);
    try {
      const res = await window.gh.settings.update({ token: value });
      if (!res || !res.ok) throw new Error(tr('保存失败'));
      if (!value) {
        setTokenCheck({ ok: true, text: tr('已清除 Token，当前使用匿名访问（官方直连 60 次/小时）。') });
      } else {
        try {
          const me = await api.user({ fresh: true }, value);
          const u = me.data;
          const login = `${u.login}${u.name ? tr('（{name}）', { name: u.name }) : ''}`;
          setTokenCheck({ ok: true, text: tr('Token 有效，已登录为 {login}。', { login }), user: u });
        } catch (e) {
          if (e && e.info && e.info.code === 'UNAUTHORIZED') {
            await window.gh.settings.update({ token: '' });
            setTokenInput('');
            setTokenCheck({ ok: false, text: tr('GitHub 返回 401：这个 Token 无效、已过期或已被撤销，未保存。') });
          } else {
            setTokenCheck({ ok: true, text: tr('Token 已保存。暂时无法连接 GitHub 校验，将在下次请求时生效。') });
          }
        }
      }
      loadQuota();
    } catch (e) {
      setTokenCheck({ ok: false, text: tr('保存 Token 时出错，请重试。') });
    } finally {
      setTokenBusy(false);
    }
  };

  const pasteToken = async () => {
    try {
      const res = await window.gh.app.readClipboard();
      if (res && res.text) setTokenInput(res.text.trim());
      else toast(tr('剪贴板中没有文本'), 'warn');
    } catch { toast(tr('无法读取剪贴板'), 'err'); }
  };

  // ---------- route actions
  // Serialize route mutations so rapid toggles always build on the latest
  // saved state instead of clobbering each other with stale closures.
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const routeSaveChain = useRef(Promise.resolve());
  const updateRoutes = (updater) => {
    routeSaveChain.current = routeSaveChain.current.then(async () => {
      const base = settingsRef.current.routes || [];
      const next = typeof updater === 'function' ? updater(base) : updater;
      try {
        await window.gh.settings.update({ routes: next });
      } catch { /* surfaced by the caller's toast */ }
      setRouteStatus(null);
    });
    return routeSaveChain.current;
  };

  const toggleRoute = (id, enabled) => {
    updateRoutes((routes) => routes.map((r) => (r.id === id ? { ...r, enabled } : r)));
  };

  const setManual = async (routeId) => {
    await window.gh.settings.update({ routeMode: 'manual', manualRoute: routeId });
    toast(tr('已切换到手动线路锁定'), 'ok');
  };
  const setAuto = async () => {
    await window.gh.settings.update({ routeMode: 'auto', manualRoute: null });
    toast(tr('已切换为自动选线'), 'ok');
  };

  const runBench = async () => {
    setBenching(true);
    const running = {};
    for (const r of settings.routes) running[r.id] = { running: true };
    setBench(running);
    try {
      const res = await window.gh.net.health();
      if (res && res.ok) {
        const next = {};
        for (const r of res.results) next[r.routeId] = { ok: r.ok, ms: r.ms, code: r.code };
        setBench(next);
        setRouteStatus(res.status);
        const okCount = res.results.filter((r) => r.ok).length;
        toast(tr('{ok} / {total} 条线路可用', { ok: okCount, total: res.results.length }), okCount > 0 ? 'ok' : 'warn');
      } else {
        toast(tr('测速失败，请重试'), 'err');
        setBench({});
      }
    } catch {
      toast(tr('测速失败，请重试'), 'err');
      setBench({});
    } finally {
      setBenching(false);
    }
  };

  const addCustom = async () => {
    const base = custom.base.trim().replace(/\/+$/, '');
    const name = custom.name.trim() || tr('自定义线路');
    if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(base)) {
      setCustomError(tr('请输入以 https:// 开头、不带路径的镜像地址，例如 https://ghproxy.example.com'));
      return;
    }
    // Validate against the freshest saved routes (the ref is updated on every render).
    await routeSaveChain.current;
    const currentRoutes = settingsRef.current.routes || [];
    if (currentRoutes.some((r) => r.base === base)) {
      setCustomError(tr('这条线路已经添加过了。'));
      return;
    }
    if (currentRoutes.length >= 9) {
      setCustomError(tr('最多可配置 9 条线路（内置 4 条 + 自定义 5 条）。'));
      return;
    }
    const id = `custom-${Date.now().toString(36)}`;
    setCustomError('');
    await updateRoutes((routes) => [...routes, { id, name: name.slice(0, 30), kind: 'proxy', base, enabled: true, custom: true, api: custom.api, builtin: false }]);
    setCustom({ name: '', base: '', api: true });
    setAdding(false);
    toast(tr('已添加自定义线路「{name}」', { name }), 'ok');
  };

  const removeCustom = (id) => {
    updateRoutes((routes) => routes.filter((r) => r.id !== id));
    toast(tr('已移除自定义线路'), 'ok');
  };

  const onReset = async () => {
    setResetOpen(false);
    const res = await window.gh.settings.reset();
    if (res && res.ok) {
      setRouteStatus(null);
      toast(tr('已恢复默认设置（Token、收藏与收藏夹保留）'), 'ok');
    }
  };

  const directQuota = useMemo(() => {
    const q = quota;
    if (!q) return null;
    const limit = q.limit || 60;
    const remaining = typeof q.remaining === 'number' ? q.remaining : null;
    return { limit, remaining, resetAt: q.resetAt, limited: q.limited };
  }, [quota]);

  const enabledRoutes = settings.routes.filter((r) => r.enabled !== false).length;

  return (
    <div className="page">
      <div className="page-head">
        <span className="eyebrow">{tr('偏好设置')}</span>
        <h1>{tr('线路与设置')}</h1>
        <p>{tr('配置 GitHub 访问线路、个人 Token、列表加载量等。所有设置仅保存在本机；Token 仅发送给 github.com 官方地址，绝不会传给任何加速镜像。')}</p>
      </div>

      <div className="settings-stack">
        {/* ---------------- Routes ---------------- */}
        <section className="card set-card">
          <div className="set-card-head">
            <span className="set-ic"><Route size={19} /></span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h3>{tr('访问线路')}</h3>
              <p>{tr('按健康度与延迟自动排序；主线路失败会在毫秒级回退到其余线路。当前启用 {enabled} / {total} 条。', { enabled: enabledRoutes, total: settings.routes.length })}</p>
            </div>
            <button type="button" className="btn primary sm" onClick={runBench} disabled={benching}>
              {benching ? <Spinner size={13} /> : <Gauge size={14} />} {benching ? tr('正在测速…') : tr('一键测速')}
            </button>
          </div>
          <div className="set-card-body">
            {enabledRoutes === 0 && (
              <InlineNotice kind="warn" icon={AlertTriangle} style={{ marginBottom: 14 }}>
                {tr('当前')}<strong>{tr('没有启用任何访问线路')}</strong>{tr('，所有请求都会失败。开启下方任意一条线路，或点击「添加自定义线路」添加可用镜像。')}
              </InlineNotice>
            )}
            <div className="row gap-10" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
              <div className="seg" role="tablist" aria-label={tr('选线模式')}>
                <button type="button" className={settings.routeMode !== 'manual' ? 'active' : ''} onClick={setAuto}>{tr('自动选线（推荐）')}</button>
                <button type="button" className={settings.routeMode === 'manual' ? 'active' : ''} onClick={() => { if (enabledRoutes > 0) setManual(settings.manualRoute || settings.routes.find((r) => r.enabled !== false)?.id); }}>{tr('手动锁定线路')}</button>
              </div>
              <span className="small muted" style={{ lineHeight: 1.5 }}>
                {settings.routeMode === 'manual' ? tr('优先使用锁定的线路，仅在它不可用时自动回退。') : tr('根据实时延迟和最近成功率自动选择最快的可用线路。')}
              </span>
            </div>

            {settings.routes.map((r) => {
              const b = bench[r.id];
              const stat = routeStatus && routeStatus.routes ? routeStatus.routes.find((x) => x.id === r.id)?.stat : null;
              const locked = settings.routeMode === 'manual' && settings.manualRoute === r.id;
              const disabled = r.enabled === false;
              let latClass = '';
              let latText = tr('未测速');
              if (b && b.running) { latText = tr('测速中…'); }
              else if (b) {
                if (b.ok) { latText = `${b.ms} ms`; latClass = b.ms < 900 ? 'fast' : b.ms < 2000 ? 'mid' : 'slow'; }
                else { latText = b.code === 'TIMEOUT' ? tr('超时') : b.code === 'RATE_LIMITED' ? tr('限流') : b.code === 'NOT_FOUND' ? tr('异常') : tr('不可用'); latClass = 'slow'; }
              } else if (stat) {
                if (stat.ok) { latText = `~${stat.ms} ms`; latClass = stat.ms < 900 ? 'fast' : stat.ms < 2000 ? 'mid' : 'slow'; }
                else { latText = tr('最近失败'); latClass = 'slow'; }
              }
              return (
                <div key={r.id} className={`route-row ${disabled ? 'off' : ''} ${locked ? 'locked' : ''}`}>
                  <button type="button" className={`switch ${!disabled ? 'on' : ''}`} role="switch" aria-checked={!disabled} aria-label={tr('启用或停用 {name}', { name: tr(r.name) })} onClick={() => toggleRoute(r.id, disabled)} />
                  <div className="route-main">
                    <div className="route-title">
                      {r.builtin ? (r.kind === 'direct' ? <ShieldCheck size={14} color="var(--ink)" /> : r.kind === 'jsdelivr' ? <Globe size={14} color="var(--muted)" /> : <Server size={14} color="var(--muted)" />) : <Zap size={14} color="var(--violet)" />}
                      <span>{tr(r.name)}</span>
                      <span className={`route-kind ${r.builtin ? r.kind : 'custom'}`}>{r.builtin ? tr(KIND_LABEL[r.kind]) : tr('自定义')}</span>
                      {r.id === 'direct' && <span className="chip" style={{ height: 20, fontSize: 10.5, padding: '0 7px' }}>{tr('可发送 Token')}</span>}
                      {locked && <span className="chip amber" style={{ height: 20, fontSize: 10.5, padding: '0 7px' }}>{tr('当前锁定')}</span>}
                    </div>
                    <div className="route-base" title={r.base || 'api.github.com · github.com · raw.githubusercontent.com'}>{r.base || 'api.github.com · github.com · raw.githubusercontent.com'}</div>
                  </div>
                  <span className={`route-lat ${latClass}`}>{latText}</span>
                  {settings.routeMode === 'manual' && !disabled && !locked && (
                    <button type="button" className="btn sm" onClick={() => setManual(r.id)}>{tr('锁定')}</button>
                  )}
                  {!r.builtin && (
                    <button type="button" className="icon-btn sm" title={tr('移除自定义线路')} aria-label={tr('移除自定义线路')} onClick={() => removeCustom(r.id)}><Trash2 size={14} /></button>
                  )}
                </div>
              );
            })}

            {settings.routeMode === 'manual' && settings.manualRoute && (
              <InlineNotice kind="info" icon={Lock} style={{ marginTop: 10 }}>
                {tr('已手动锁定线路：')}<strong>{tr(settings.routes.find((r) => r.id === settings.manualRoute)?.name || settings.manualRoute)}</strong>{tr('。它不可用时仍会自动回退到其他已启用线路。')}
              </InlineNotice>
            )}

            {adding ? (
              <div className="custom-form">
                <div className="row gap-8" style={{ justifyContent: 'space-between' }}>
                  <strong style={{ fontSize: 13.5 }}>{tr('添加自定义加速线路')}</strong>
                  <button type="button" className="btn ghost sm" onClick={() => { setAdding(false); setCustomError(''); }}>{tr('取消')}</button>
                </div>
                <div className="form-grid" style={{ gridTemplateColumns: '0.9fr 1.6fr' }}>
                  <div className="field">
                    <label>{tr('线路名称')}</label>
                    <input className="input" value={custom.name} onChange={(e) => setCustom((c) => ({ ...c, name: e.target.value }))} placeholder={tr('例如 我的镜像')} maxLength={30} />
                  </div>
                  <div className="field">
                    <label>{tr('镜像地址（前缀式，与 gh-proxy.com 相同的拼接规则）')}</label>
                    <input className="input mono" value={custom.base} onChange={(e) => setCustom((c) => ({ ...c, base: e.target.value }))} placeholder="https://ghproxy.example.com" spellCheck={false} />
                  </div>
                </div>
                <label className="row gap-8 small" style={{ cursor: 'pointer' }}>
                  <input type="checkbox" checked={custom.api} onChange={(e) => setCustom((c) => ({ ...c, api: e.target.checked }))} />
                  {tr('也用于 GitHub API 请求（镜像需支持 ')}<code className="mono">{tr('<前缀>/https://api.github.com/…')}</code>{tr(' 的转发方式）')}
                </label>
                {customError && <div className="banner error"><CircleAlert size={14} /><div>{customError}</div></div>}
                <div className="row gap-8">
                  <button type="button" className="btn primary sm" onClick={addCustom}><Plus size={14} /> {tr('添加线路')}</button>
                  <span className="tiny faint">{tr('添加后可点击「一键测速」确认该线路是否可用。')}</span>
                </div>
              </div>
            ) : (
              <button type="button" className="btn sm" style={{ marginTop: 10 }} onClick={() => setAdding(true)} disabled={settings.routes.length >= 9}>
                <Plus size={14} /> {tr('添加自定义线路')}
              </button>
            )}
          </div>
        </section>

        {/* ---------------- Token ---------------- */}
        <section className="card set-card">
          <div className="set-card-head">
            <span className="set-ic"><KeyRound size={19} /></span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h3>{tr('GitHub Token 与 API 额度')}</h3>
              <p>{tr('匿名访问官方 API 每小时仅 60 次。配置个人访问令牌后，官方直连额度提升至每小时 5,000 次，并可访问你的私有仓库。')}</p>
            </div>
          </div>
          <div className="set-card-body">
            <div className="field">
              <label>{tr('个人访问令牌（Personal Access Token）')}</label>
              <div className="input-wrap">
                <input
                  className="input mono"
                  type={showToken ? 'text' : 'password'}
                  value={tokenInput}
                  onChange={(e) => { setTokenInput(e.target.value); setTokenCheck(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter' && tokenDirty && !tokenBusy) saveToken(); }}
                  placeholder={tr('ghp_… 或 github_pat_…（只读公开仓库可留空）')}
                  spellCheck={false}
                  autoComplete="off"
                  aria-label="GitHub Token"
                />
                <div className="suffix">
                  <button type="button" className="icon-btn sm" title={showToken ? tr('隐藏 Token') : tr('显示 Token')} aria-label={showToken ? tr('隐藏 Token') : tr('显示 Token')} onClick={() => setShowToken((v) => !v)}>
                    {showToken ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                  <button type="button" className="btn ghost sm" style={{ height: 28, padding: '0 7px' }} onClick={pasteToken}>{tr('粘贴')}</button>
                </div>
              </div>
            </div>
            <div className="row gap-8 wrap" style={{ marginTop: 11 }}>
              <button type="button" className="btn primary sm" onClick={saveToken} disabled={!tokenDirty || tokenBusy}>
                {tokenBusy ? <Spinner size={13} /> : <Check size={14} />} {tokenBusy ? tr('正在校验…') : tr('保存并校验')}
              </button>
              {settings.token && (
                <button type="button" className="btn danger sm" onClick={async () => { setTokenInput(''); setTokenBusy(true); await window.gh.settings.update({ token: '' }); setTokenInput(''); setTokenCheck({ ok: true, text: tr('已清除 Token，当前使用匿名访问。') }); setTokenBusy(false); loadQuota(); }} disabled={tokenBusy}>
                  <Trash2 size={13} /> {tr('清除 Token')}
                </button>
              )}
              {tokenDirty && !tokenBusy && <span className="tiny" style={{ color: 'var(--amber-deep)' }}>{tr('有未保存的修改')}</span>}
              <span className="spacer" />
              <button type="button" className="btn ghost sm" onClick={() => window.gh.app.openExternal('https://github.com/settings/tokens/new?scopes=repo&description=GitHarbor')} title={tr('在浏览器中创建 Token，公开只读无需勾选任何权限')}>
                <ExternalLink size={13} /> {tr('去 GitHub 创建 Token')}
              </button>
            </div>

            {tokenCheck && (
              <div className={`token-status ${tokenCheck.ok ? 'ok' : 'err'}`} style={{ marginTop: 12 }}>
                <span className="dot" />
                {tokenCheck.user && <Avatar id={tokenCheck.user.id} login={tokenCheck.user.login} size="sm" />}
                <div style={{ flex: 1, minWidth: 0, fontSize: 13 }}>{tokenCheck.text}</div>
                {tokenCheck.user && (
                  <a className="btn ghost sm" style={{ cursor: 'pointer' }} onClick={() => window.gh.app.openExternal(tokenCheck.user.html_url)}>{tr('主页')} <ExternalLink size={12} /></a>
                )}
              </div>
            )}
            {!tokenCheck && settings.token && (
              <div className="token-status ok">
                <span className="dot" />
                <div style={{ flex: 1, fontSize: 13 }}>{tr('已保存 Token：')}<span className="mono">{maskToken(settings.token)}</span></div>
              </div>
            )}

            <div className="quota-card">
              <div className="quota-top">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 700 }}><Zap size={14} color="var(--amber-deep)" /> {tr('官方直连 API 额度（Core）')}</span>
                <button type="button" className="btn ghost sm" onClick={loadQuota} disabled={quotaLoading}>
                  <RefreshCw size={12} className={quotaLoading ? 'spin' : ''} /> {tr('刷新额度')}
                </button>
              </div>
              {quotaError && !directQuota && (
                <div className="small" style={{ color: 'var(--red)' }}>{tr('额度信息获取失败：{reason}。不影响已启用的镜像线路。', { reason: quotaError.info ? quotaError.info.title : tr('网络异常') })}</div>
              )}
              {directQuota ? (
                <>
                  <div className="row" style={{ gap: 10 }}>
                    <div className="quota-bar" style={{ flex: 1 }}>
                      <i
                        style={{ width: `${directQuota.remaining != null ? Math.min(100, (directQuota.remaining / directQuota.limit) * 100) : 0}%` }}
                        className={directQuota.remaining == null ? '' : directQuota.remaining === 0 ? 'empty' : directQuota.remaining < directQuota.limit * 0.15 ? 'low' : ''}
                      />
                    </div>
                    <span className="mono small" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                      {directQuota.remaining != null ? `${formatNumber(directQuota.remaining)} / ${formatNumber(directQuota.limit)}` : '—'}
                    </span>
                  </div>
                  <div className="row gap-8 wrap tiny muted" style={{ justifyContent: 'space-between' }}>
                    <span>
                      {directQuota.limited ? tr('官方额度已用完，已自动切换到镜像 API 线路。') : directQuota.limit > 100 ? tr('已使用 Token 额度。') : tr('匿名额度，可在上方配置 Token 提升到 5,000 次/小时。')}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Clock size={11} /> {tr('重置：')}{formatResetTime(directQuota.resetAt)}{quota && quota.fromApi === false && quota.candidate != null && quota.candidate !== quota.remaining ? tr(' · 实际可用约 {n} 次', { n: quota.candidate }) : ''}</span>
                  </div>
                  {quota && quota.limited && (
                    <div className="tiny" style={{ color: 'var(--red)' }}>{tr('官方额度已用完：界面会自动改用镜像 API 线路，额度重置后自动恢复直连。也可以立即配置 GitHub Token 获得 5,000 次/小时。')}</div>
                  )}
                </>
              ) : quotaLoading ? (
                <div className="small muted">{tr('正在读取额度…')}</div>
              ) : null}
            </div>
            <div className="banner info" style={{ marginTop: 12 }}>
              <ShieldCheck size={15} />
              <div>
                {tr('Token 仅保存在本机设置文件中，仅用于向 ')}<strong>api.github.com</strong>{tr(' 官方直连发送 ')}<code className="mono">Authorization</code>{tr(' 请求头；所有加速镜像请求都不携带 Token。公开仓库只读访问无需任何权限（创建时什么都不勾选即可）；需要访问私有仓库时勾选 ')}<code className="mono">repo</code>{tr('。')}
              </div>
            </div>
          </div>
        </section>

        {/* ---------------- Preferences ---------------- */}
        <section className="card set-card">
          <div className="set-card-head">
            <span className="set-ic"><Zap size={19} /></span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h3>{tr('浏览偏好')}</h3>
              <p>{tr('调整首页默认榜单、列表条数与浏览器打开方式。')}</p>
            </div>
          </div>
          <div className="set-card-body">
            <div className="set-row">
              <div className="grow">
                <div className="k">{tr('界面语言')}</div>
                <div className="d">{tr('选择应用界面的显示语言；「跟随系统」会根据操作系统语言自动选择简体中文或 English。')}</div>
              </div>
              <div className="seg">
                {[['auto', tr('跟随系统')], ['zh-CN', '简体中文'], ['en-US', 'English']].map(([id, label]) => (
                  <button key={id} type="button" className={(settings.language || 'auto') === id ? 'active' : ''} onClick={() => window.gh.settings.update({ language: id })}>{label}</button>
                ))}
              </div>
            </div>
            <div className="set-row">
              <div className="grow">
                <div className="k">{tr('首页默认榜单')}</div>
                <div className="d">{tr('打开应用时「发现仓库」默认展示的榜单。')}</div>
              </div>
              <div className="seg">
                {[['trending', '近期热门'], ['popular', '经典高星'], ['recent', '最近更新']].map(([id, label]) => (
                  <button key={id} type="button" className={settings.defaultFeed === id ? 'active' : ''} onClick={() => window.gh.settings.update({ defaultFeed: id })}>{tr(label)}</button>
                ))}
              </div>
            </div>
            <div className="set-row">
              <div className="grow">
                <div className="k">{tr('搜索结果每页条数')}</div>
                <div className="d">{tr('每条结果都会占用一次 API 请求额度，条数越多单页数据量越大。')}</div>
              </div>
              <div className="seg">
                {[10, 20, 30, 50].map((n) => (
                  <button key={n} type="button" className={settings.pageSize === n ? 'active' : ''} onClick={() => window.gh.settings.update({ pageSize: n })}>{tr('{n} 条', { n })}</button>
                ))}
              </div>
            </div>
            <div className="set-row">
              <div className="grow">
                <div className="k">{tr('在浏览器中打开 GitHub 链接时')}</div>
                <div className="d">{tr('当加速镜像可用时，用镜像打开可在浏览器里也保持稳定访问；选择「始终使用官方地址」则直接打开 github.com。')}</div>
              </div>
              <div className="seg">
                <button type="button" className={settings.externalOpen !== 'official' ? 'active' : ''} onClick={() => window.gh.settings.update({ externalOpen: 'auto' })}>{tr('优先可用镜像')}</button>
                <button type="button" className={settings.externalOpen === 'official' ? 'active' : ''} onClick={() => window.gh.settings.update({ externalOpen: 'official' })}>{tr('始终官方地址')}</button>
              </div>
            </div>
          </div>
        </section>

        {/* ---------------- Bookmarks & Downloads ---------------- */}
        <section className="card set-card">
          <div className="set-card-head">
            <span className="set-ic"><Bookmark size={19} /></span>
            <div style={{ flex: 1 }}>
              <h3>{tr('收藏与下载')}</h3>
              <p>{tr('收藏的仓库会同步保存在本机；下载文件默认保存在「下载/GitHarbor」目录。')}</p>
            </div>
          </div>
          <div className="set-card-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}>
            <div>
              <div className="row gap-8" style={{ marginBottom: 8, fontWeight: 750, fontSize: 13 }}>
                <Bookmark size={14} color="var(--amber-deep)" /> {tr('我的收藏')} <span className="count faint mono tiny">{(settings.bookmarks || []).length}</span>
              </div>
              {(settings.bookmarks || []).length === 0 ? (
                <div className="small muted" style={{ padding: '10px 0' }}>{tr('还没有收藏的仓库。在仓库页或搜索结果中点击「收藏」即可加入。')}</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {(settings.bookmarks || []).map((b) => (
                    <div key={`${b.owner}/${b.repo}`} className="row gap-8" style={{ background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius: 9, padding: '6px 8px 6px 10px' }}>
                      <button type="button" className="truncate" style={{ flex: 1, border: 0, background: 'transparent', textAlign: 'left', fontWeight: 650, fontSize: 12.5, padding: 0 }} onClick={() => navigate({ view: 'repo', owner: b.owner, repo: b.repo })} title={tr('打开 {repo}', { repo: `${b.owner}/${b.repo}` })}>
                        {b.owner} / {b.repo}
                      </button>
                      <span className="tiny faint">{timeAgo(b.addedAt)}</span>
                      <button type="button" className="icon-btn sm" title={tr('取消收藏')} aria-label={tr('取消收藏')} onClick={() => window.gh.settings.update({ bookmarks: settings.bookmarks.filter((x) => !(x.owner === b.owner && x.repo === b.repo)) })}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <div className="row gap-8" style={{ marginBottom: 8, fontWeight: 750, fontSize: 13 }}>
                <History size={14} color="var(--amber-deep)" /> {tr('最近下载')} <span className="count faint mono tiny">{history.length}</span>
                <button type="button" className="btn ghost sm" style={{ marginLeft: 'auto' }} onClick={() => navigate({ view: 'downloads' })}><Download size={12} /> {tr('管理全部')}</button>
                {history.length > 0 && <button type="button" className="btn ghost sm" onClick={async () => { const r = await clearDownloadHistory(); setHistory((r && r.items) || []); if (r && r.ok) toast(tr('已清空下载记录'), 'ok'); }}><Trash2 size={12} /> {tr('清空')}</button>}
              </div>
              {history.length === 0 ? (
                <div className="small muted" style={{ padding: '10px 0' }}>{tr('暂无下载记录。在仓库的「版本发布」标签页中，可直接下载 Release 附件。')}</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {history.slice(0, 6).map((h) => (
                    <div key={h.id} className="row gap-8" style={{ background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius: 9, padding: '7px 8px 7px 10px' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="truncate" style={{ fontWeight: 650, fontSize: 12.5 }} title={h.file}>{h.file}</div>
                        <div className="tiny muted truncate">{h.repo} · {h.tag} · {formatDate(h.ts)}</div>
                      </div>
                      <button type="button" className="icon-btn sm" title={tr('在文件夹中显示')} aria-label={tr('在文件夹中显示')} onClick={() => window.gh.downloads.showInFolder(h.path)}><FolderOpen size={14} /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ---------------- About ---------------- */}
        <section className="card set-card">
          <div className="set-card-head">
            <span className="set-ic"><Info size={19} /></span>
            <div style={{ flex: 1 }}>
              <h3>{tr('关于 GitHarbor')}</h3>
              <p>{tr('本地缓存、速率限制与运行环境信息。')}</p>
            </div>
            <button type="button" className="btn danger sm" onClick={() => setResetOpen(true)}><RotateCcw size={13} /> {tr('恢复默认设置')}</button>
          </div>
          <div className="set-card-body">
            <div className="about-grid">
              <div className="about-cell"><div className="k">{tr('版本')}</div><div className="v">GitHarbor {info ? info.version : '1.0.0'}</div></div>
              <div className="about-cell"><div className="k">{tr('运行模式')}</div><div className="v">{info ? (info.isPortable ? tr('便携版（数据存于程序旁）') : tr('安装版')) : '—'}</div></div>
              <div className="about-cell"><div className="k">{tr('缓存条目')}</div><div className="v">{info ? tr('{n} 条接口 / 文件快照', { n: info.cacheEntries }) : '—'}</div></div>
            </div>
            <div className="row gap-8 wrap" style={{ marginTop: 12 }}>
              <button type="button" className="btn sm" onClick={() => window.gh.app.openDataFolder()}><FolderOpen size={13} /> {tr('打开数据目录')}</button>
              <button type="button" className="btn ghost sm" onClick={async () => { await navigator.clipboard?.writeText?.(info ? info.userData : '').catch(() => {}); toast(tr('数据目录路径已尝试复制'), 'ok'); }}><Copy size={13} /> {tr('复制数据路径')}</button>
              <span className="tiny faint mono truncate" style={{ maxWidth: 420 }} title={info ? info.userData : ''}>{info ? info.dataPath || info.userData : ''}</span>
            </div>
            {tokenDirty && (
              <InlineNotice kind="warn" icon={AlertTriangle} style={{ marginTop: 14 }}>
                {tr('Token 输入框有尚未保存的修改。离开本页不会自动保存。')}
              </InlineNotice>
            )}
          </div>
        </section>
      </div>

      {resetOpen && (
        <Modal
          title={tr('恢复默认设置')}
          icon={RotateCcw}
          onClose={() => setResetOpen(false)}
          footer={(
            <>
              <button type="button" className="btn" onClick={() => setResetOpen(false)}>{tr('取消')}</button>
              <button type="button" className="btn primary" onClick={onReset}>{tr('确认恢复')}</button>
            </>
          )}
        >
          {tr('将把线路配置、选线模式、浏览偏好恢复为默认值。你的 ')}<strong>{tr('Token、收藏的仓库与下载记录会被保留')}</strong>{tr('。确定继续吗？')}
        </Modal>
      )}
    </div>
  );
}
