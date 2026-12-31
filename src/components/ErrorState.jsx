import { AlertTriangle, RotateCw, Settings, Copy, ChevronDown, WifiOff, Clock, KeyRound, SearchX, ServerCrash, FileQuestion, Lock, DownloadCloud, CircleAlert } from 'lucide-react';
import { copyText } from '../api.js';
import { tr } from '../i18n.js';
import { localizeErrorInfo } from '../shared/errors.js';

const ICONS = {
  OFFLINE: WifiOff,
  TIMEOUT: Clock,
  RATE_LIMITED: KeyRound,
  UNAUTHORIZED: KeyRound,
  FORBIDDEN: Lock,
  UNAVAILABLE: Lock,
  NOT_FOUND: FileQuestion,
  SERVER_ERROR: ServerCrash,
  INVALID_RESPONSE: AlertTriangle,
  TOO_LARGE: DownloadCloud,
  NETWORK: WifiOff,
  REQUEST_FAILED: CircleAlert,
  UNKNOWN: AlertTriangle,
};
const RETRY_LABEL = {
  TIMEOUT: '立即重试',
  NETWORK: '重新连接',
  OFFLINE: '网络恢复后重试',
  RATE_LIMITED: '重新检查额度',
  SERVER_ERROR: '稍后重试',
  INVALID_RESPONSE: '换一条线路重试',
};

export function describeError(err) {
  const info = err && (err.info || err.ghError || err);
  if (!info || !info.code) {
    return { code: 'UNKNOWN', title: tr('出现未知错误'), message: String((err && err.message) || tr('请求失败')), hint: '', detail: '' };
  }
  return info;
}

/**
 * Friendly full/compact error card: what happened, why, what to do next.
 */
export function ErrorState({
  error,
  onRetry,
  onOpenSettings,
  onBack,
  backLabel = tr('返回'),
  compact = false,
  extraActions = null,
  retrying = false,
  style,
}) {
  const info = localizeErrorInfo(describeError(error));
  const Icon = ICONS[info.code] || AlertTriangle;
  const retryLabel = tr(RETRY_LABEL[info.code] || '重试');
  const copyDiagnostics = () => {
    const text = [
      tr('GitHarbor 诊断信息'),
      tr('错误类型: {code} ({title})', { code: info.code, title: info.title || '' }),
      tr('说明: {message}', { message: info.message || '' }),
      info.detail ? tr('详情:\n{detail}', { detail: info.detail }) : '',
      tr('时间: {time}', { time: new Date().toLocaleString() }),
    ].filter(Boolean).join('\n');
    copyText(text);
  };
  return (
    <div className={`error-state ${compact ? 'compact' : ''}`} style={style} role="alert">
      <div className="error-icon"><Icon size={compact ? 18 : 21} strokeWidth={2.1} /></div>
      <div className="error-body">
        <div className="error-title">
          {info.title || tr('请求失败')}
          {info.code && <span className="error-code">{info.code}</span>}
        </div>
        <div className="error-message">{info.message}</div>
        {info.hint && <div className="error-hint">{info.hint}</div>}
        <div className="error-actions">
          {onRetry && (
            <button type="button" className="btn primary sm" onClick={onRetry} disabled={retrying}>
              <RotateCw size={13} className={retrying ? 'spin' : ''} /> {retrying ? tr('正在重试…') : retryLabel}
            </button>
          )}
          {onOpenSettings && info.code !== 'NOT_FOUND' && (
            <button type="button" className="btn sm" onClick={onOpenSettings}>
              <Settings size={13} /> {tr('线路与设置')}
            </button>
          )}
          {onBack && (
            <button type="button" className="btn ghost sm" onClick={onBack}>{backLabel}</button>
          )}
          {extraActions}
          <button type="button" className="btn ghost sm" onClick={copyDiagnostics} title={tr('复制错误类型、线路尝试记录与时间，便于排查')}>
            <Copy size={13} /> {tr('复制诊断')}
          </button>
        </div>
        {info.detail && (
          <details className="error-details">
            <summary><ChevronDown size={13} /> {tr('详细信息')}</summary>
            <pre>{info.detail}</pre>
          </details>
        )}
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="empty-state">
      {Icon && <div className="empty-icon"><Icon size={25} strokeWidth={1.8} /></div>}
      <div className="empty-title">{title}</div>
      {description && <div className="empty-desc">{description}</div>}
      {action}
    </div>
  );
}

export function SkeletonList({ rows = 4, card = true, height = 118 }) {
  const items = Array.from({ length: rows });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} aria-busy="true" aria-label={tr('加载中')}>
      {items.map((_, i) => (
        card ? (
          <div key={i} className="skeleton" style={{ height, borderRadius: 16, opacity: 1 - i * 0.12 }} />
        ) : (
          <div key={i} style={{ padding: '6px 0' }}>
            <div className="skeleton sk-line" style={{ width: `${48 + ((i * 17) % 30)}%`, height: 14 }} />
            <div className="skeleton sk-line" style={{ width: '82%' }} />
            <div className="skeleton sk-line" style={{ width: '38%', marginBottom: 0 }} />
          </div>
        )
      ))}
    </div>
  );
}

export function Spinner({ size = 16, className = '' }) {
  return (
    <svg className={`spin ${className}`} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.22" strokeWidth="2.6" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function InlineNotice({ kind = 'info', icon: Icon, children, style, action }) {
  return (
    <div className={`banner ${kind}`} style={style} role={kind === 'error' ? 'alert' : 'status'}>
      {Icon && <Icon size={15} />}
      <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
      {action}
    </div>
  );
}
