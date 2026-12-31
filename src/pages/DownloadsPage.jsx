import { useEffect, useMemo, useState } from 'react';
import {
  History, Trash2, FolderOpen, Play, Search, RefreshCw, FileArchive, CircleAlert, CircleCheck, FileX,
  Download, Copy, HardDriveDownload, FolderSearch, X,
} from 'lucide-react';
import { Modal } from '../components/Modal.jsx';
import { EmptyState, InlineNotice, Spinner } from '../components/ErrorState.jsx';
import { formatBytes, formatDate, timeAgo } from '../shared/format.js';
import { copyText, appInfo } from '../api.js';
import {
  useDownloadHistory, refreshDownloadHistory, removeDownload, clearDownloadHistory, openDownloadsFolder,
} from '../downloads.js';
import { tr } from '../i18n.js';
import { localizeErrorInfo } from '../shared/errors.js';

const FILTERS = [
  { id: 'all', label: '全部' },
  { id: 'present', label: '本地存在' },
  { id: 'missing', label: '文件已移除' },
];

export function DownloadsPage({ navigate, toast }) {
  const { items, loaded, loading, refresh } = useDownloadHistory();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [info, setInfo] = useState(null);
  const [confirm, setConfirm] = useState(null); // { kind: 'deleteFile' | 'clear' | 'clearFiles', item? }
  const [busy, setBusy] = useState(null); // id being removed / 'bulk'
  const [actionError, setActionError] = useState(null);

  useEffect(() => {
    refreshDownloadHistory();
    appInfo().then((r) => { if (r && r.ok) setInfo(r); }).catch(() => {});
    // Returning from Explorer after moving/deleting a file should refresh the
    // on-disk existence flags without a manual click.
    const onFocus = () => { refreshDownloadHistory(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  const stats = useMemo(() => {
    const present = items.filter((h) => h.exists);
    const totalSize = present.reduce((sum, h) => sum + (Number(h.actualSize) || Number(h.size) || 0), 0);
    return { total: items.length, present: present.length, missing: items.length - present.length, totalSize };
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((h) => {
      if (filter === 'present' && !h.exists) return false;
      if (filter === 'missing' && h.exists) return false;
      if (!q) return true;
      return `${h.file || ''} ${h.repo || ''} ${h.tag || ''} ${h.path || ''}`.toLowerCase().includes(q);
    });
  }, [items, query, filter]);

  const showError = (error, fallback) => {
    setActionError(error || { title: tr('操作失败'), message: fallback || tr('请稍后重试。'), hint: '' });
  };

  const handleOpen = async (h) => {
    const res = await window.gh.downloads.openPath(h.path).catch(() => null);
    if (!res || !res.ok || !res.opened) {
      showError(null, tr('无法打开该文件，可能已被移动或删除。'));
      refreshDownloadHistory();
    }
  };

  const handleShowInFolder = async (h) => {
    const res = await window.gh.downloads.showInFolder(h.path).catch(() => null);
    if (!res || !res.ok || !res.shown) {
      showError(null, tr('找不到该文件所在位置，可能已被移动或删除。'));
      refreshDownloadHistory();
    }
  };

  const handleCopyPath = async (h) => {
    await copyText(h.path);
    toast(tr('已复制文件路径'), 'ok');
  };

  const handleRemoveRecord = async (h) => {
    if (busy) return;
    setBusy(h.id);
    setActionError(null);
    const res = await removeDownload(h.id, { deleteFile: false });
    setBusy(null);
    if (res && res.ok) {
      toast(h.exists ? tr('已移除下载记录，本地文件仍保留') : tr('已移除下载记录'), 'ok');
    } else {
      showError(res && res.error, tr('移除记录失败，请稍后重试。'));
    }
  };

  const handleOpenFolder = async () => {
    const res = await openDownloadsFolder();
    if (!res || !res.ok || !res.opened) {
      showError(null, tr('无法打开下载目录，请检查目录权限。'));
      toast(tr('无法打开下载目录'), 'err');
    }
  };

  const closeConfirm = () => { if (busy !== 'bulk') setConfirm(null); };

  const runConfirm = async () => {
    if (!confirm || busy === 'bulk') return;
    setActionError(null);
    if (confirm.kind === 'deleteFile') {
      const h = confirm.item;
      setBusy('bulk');
      const res = await removeDownload(h.id, { deleteFile: true });
      setBusy(null);
      setConfirm(null);
      if (res && res.ok) {
        toast(tr('已删除本地文件并移除记录'), 'ok');
      } else {
        showError(res && res.error, tr('删除本地文件失败，请稍后重试。'));
        if (res && res.error) setConfirm(null);
      }
      return;
    }
    if (confirm.kind === 'clear') {
      setBusy('bulk');
      const res = await clearDownloadHistory();
      setBusy(null);
      setConfirm(null);
      if (res && res.ok) toast(tr('已清空下载记录，本地文件未受影响'), 'ok');
      else showError(res && res.error, tr('清空下载记录失败，请稍后重试。'));
      return;
    }
    if (confirm.kind === 'clearFiles') {
      setBusy('bulk');
      const res = await clearDownloadHistory({ deleteFiles: true });
      setBusy(null);
      setConfirm(null);
      if (res && res.ok) {
        const n = Number(res.deletedFiles) || 0;
        toast(n > 0 ? tr('已清空下载记录，并删除 {n} 个本地文件', { n }) : tr('已清空下载记录'), 'ok');
      } else {
        showError(res && res.error, tr('清空下载记录失败，请稍后重试。'));
      }
    }
  };

  const renderConfirmTitle = () => {
    if (!confirm) return '';
    if (confirm.kind === 'deleteFile') return tr('删除本地文件');
    if (confirm.kind === 'clearFiles') return tr('清空记录并删除本地文件');
    return tr('清空下载记录');
  };

  return (
    <div className="page downloads-page">
      <div className="page-head downloads-head">
        <div style={{ minWidth: 0 }}>
          <span className="eyebrow"><Download size={13} /> {tr('下载管理')}</span>
          <h1>{tr('历史下载文件')}</h1>
          <p>{tr('集中管理通过 GitHarbor 下载过的版本发布文件：快速打开、定位所在文件夹，或清理不再需要的记录与本地文件。')}</p>
        </div>
        <div className="row gap-8 wrap downloads-head-actions">
          <button type="button" className="btn" onClick={handleOpenFolder}><FolderSearch size={14} /> {tr('打开下载目录')}</button>
          <button type="button" className="btn" onClick={() => refresh()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} /> {tr('刷新')}
          </button>
        </div>
      </div>

      <div className="dl-dir card">
        <span className="dl-dir-ic"><HardDriveDownload size={16} /></span>
        <div className="dl-dir-main">
          <div className="dl-dir-k">{tr('默认保存位置')}</div>
          <div className="dl-dir-path mono truncate" title={info ? info.downloadsDir : ''}>{info ? info.downloadsDir : tr('读取中…')}</div>
        </div>
        <button
          type="button"
          className="icon-btn sm"
          title={tr('复制下载目录路径')}
          aria-label={tr('复制下载目录路径')}
          disabled={!info || !info.downloadsDir}
          onClick={async () => { await copyText(info.downloadsDir); toast(tr('已复制下载目录路径'), 'ok'); }}
        >
          <Copy size={14} />
        </button>
        <button type="button" className="btn sm" onClick={handleOpenFolder}><FolderOpen size={13} /> {tr('打开文件夹')}</button>
      </div>

      <div className="dl-stats">
        <div className="dl-stat">
          <span className="dl-stat-ic"><History size={17} /></span>
          <div>
            <div className="dl-stat-k">{tr('下载记录')}</div>
            <div className="dl-stat-v">{stats.total}<span className="unit">{tr('条', { n: stats.total })}</span></div>
          </div>
        </div>
        <div className="dl-stat">
          <span className="dl-stat-ic ok"><CircleCheck size={17} /></span>
          <div>
            <div className="dl-stat-k">{tr('本地仍存在')}</div>
            <div className="dl-stat-v">{stats.present}<span className="unit">{tr('个文件', { n: stats.present })}</span></div>
          </div>
        </div>
        <div className="dl-stat">
          <span className="dl-stat-ic amber"><HardDriveDownload size={17} /></span>
          <div>
            <div className="dl-stat-k">{tr('占用空间')}</div>
            <div className="dl-stat-v">{formatBytes(stats.totalSize)}</div>
          </div>
        </div>
        <div className="dl-stat">
          <span className="dl-stat-ic muted"><CircleAlert size={17} /></span>
          <div>
            <div className="dl-stat-k">{tr('已被移除')}</div>
            <div className="dl-stat-v">{stats.missing}<span className="unit">{tr('个', { n: stats.missing })}</span></div>
          </div>
        </div>
      </div>

      {items.length > 0 && (
        <div className="card dl-toolbar">
          <div className="dl-search">
            <Search size={14} />
            <input
              className="input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr('搜索文件名、仓库、版本标签或路径…')}
              spellCheck={false}
              aria-label={tr('搜索下载记录')}
            />
          </div>
          <div className="seg" role="tablist" aria-label={tr('按本地文件状态筛选')}>
            {FILTERS.map((f) => {
              const n = f.id === 'all' ? stats.total : f.id === 'present' ? stats.present : stats.missing;
              return (
                <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className={filter === f.id ? 'active' : ''} onClick={() => setFilter(f.id)}>
                  {tr(f.label)} <span className="n">{n}</span>
                </button>
              );
            })}
          </div>
          <span className="spacer" />
          <div className="row gap-6 wrap">
            <button type="button" className="btn sm" onClick={() => setConfirm({ kind: 'clear' })} disabled={busy === 'bulk'}>
              <Trash2 size={13} /> {tr('清空记录')}
            </button>
            <button type="button" className="btn sm danger" onClick={() => setConfirm({ kind: 'clearFiles' })} disabled={busy === 'bulk'}>
              <FileX size={13} /> {tr('清空并删除文件')}
            </button>
          </div>
        </div>
      )}

      {actionError && (() => {
        const err = localizeErrorInfo(actionError);
        return (
          <InlineNotice
            kind="error"
            icon={CircleAlert}
            style={{ marginBottom: 12 }}
            action={<button type="button" className="icon-btn sm" title={tr('关闭提示')} aria-label={tr('关闭提示')} onClick={() => setActionError(null)}><X size={14} /></button>}
          >
            <strong>{err.title || tr('操作失败')}</strong>{tr('：')}{err.message}
            {err.hint ? <div style={{ opacity: 0.85, marginTop: 2 }}>{err.hint}</div> : null}
          </InlineNotice>
        );
      })()}

      {!loaded && loading ? (
        <div className="card card-pad">
          <div className="row gap-8" style={{ color: 'var(--muted)', fontSize: 13 }}><Spinner size={14} /> {tr('正在读取下载记录…')}</div>
        </div>
      ) : items.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={History}
            title={tr('还没有下载记录')}
            description={tr('在仓库的「版本发布」标签页中下载 Release 附件后，文件会记录在这里，方便随时打开、定位文件夹或清理本地文件。')}
            action={<button type="button" className="btn sm" style={{ marginTop: 10 }} onClick={() => navigate({ view: 'home' })}><Download size={13} /> {tr('去发现仓库')}</button>}
          />
        </div>
      ) : filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Search}
            title={tr('没有符合条件的下载记录')}
            description={query.trim() ? tr('试试更换关键词，或切换上方的状态筛选。') : tr('当前筛选条件下没有记录，切换为「全部」即可查看所有下载。')}
            action={<button type="button" className="btn sm" style={{ marginTop: 10 }} onClick={() => { setQuery(''); setFilter('all'); }}>{tr('清除筛选条件')}</button>}
          />
        </div>
      ) : (
        <div className="card dl-list" role="list" aria-label={tr('历史下载文件')}>
          {filtered.map((h) => {
            const [owner, repo] = String(h.repo || '').split('/');
            const rowBusy = busy === h.id;
            return (
              <div key={h.id || h.path} className={`dl-row ${h.exists ? '' : 'is-missing'}`} role="listitem">
                <span className="dl-file-ic"><FileArchive size={16} /></span>
                <div className="dl-main">
                  <div className="dl-file-line">
                    <span className="dl-name truncate" title={h.file}>{h.file}</span>
                    {h.exists ? (
                      <span className="chip green dl-badge"><CircleCheck size={11} /> {tr('本地存在')}</span>
                    ) : (
                      <span className="chip dl-badge dl-badge--missing"><CircleAlert size={11} /> {tr('文件已移除')}</span>
                    )}
                  </div>
                  <div className="dl-meta">
                    {owner && repo ? (
                      <button
                        type="button"
                        className="dl-repo-link"
                        title={tr('打开所属仓库的版本发布')}
                        onClick={() => navigate({ view: 'repo', owner, repo, tab: 'releases', releaseTag: h.tag })}
                      >
                        {h.repo}
                      </button>
                    ) : (
                      <span>{h.repo || tr('未知仓库')}</span>
                    )}
                    <span className="sep">·</span>
                    <span className="mono dl-tag" title={h.tag}>{h.tag}</span>
                    <span className="sep">·</span>
                    <span>{formatBytes(h.actualSize != null ? h.actualSize : h.size)}</span>
                    <span className="sep">·</span>
                    <span title={formatDate(h.ts, true)}>{timeAgo(h.ts)}</span>
                  </div>
                  <div className="dl-path mono truncate" title={h.path}>{h.path}</div>
                </div>
                <div className="dl-actions">
                  <button type="button" className="btn sm" disabled={!h.exists || rowBusy} onClick={() => handleOpen(h)} title={h.exists ? tr('使用系统默认程序打开') : tr('本地文件已不存在')}>
                    <Play size={13} /> {tr('打开')}
                  </button>
                  <button type="button" className="icon-btn sm" disabled={!h.exists || rowBusy} onClick={() => handleShowInFolder(h)} title={tr('在文件夹中显示')} aria-label={tr('在文件夹中显示')}>
                    <FolderOpen size={15} />
                  </button>
                  <button type="button" className="icon-btn sm" disabled={rowBusy} onClick={() => handleCopyPath(h)} title={tr('复制文件路径')} aria-label={tr('复制文件路径')}>
                    <Copy size={14} />
                  </button>
                  <button type="button" className="icon-btn sm" disabled={rowBusy || busy === 'bulk'} onClick={() => handleRemoveRecord(h)} title={tr('移除下载记录（保留本地文件）')} aria-label={tr('移除下载记录')}>
                    {rowBusy ? <Spinner size={13} /> : <Trash2 size={15} />}
                  </button>
                  {h.exists && (
                    <button type="button" className="icon-btn sm dl-danger" disabled={rowBusy || busy === 'bulk'} onClick={() => setConfirm({ kind: 'deleteFile', item: h })} title={tr('删除本地文件')} aria-label={tr('删除本地文件')}>
                      <FileX size={15} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {confirm && (
        <Modal
          title={renderConfirmTitle()}
          icon={confirm.kind === 'deleteFile' ? FileX : Trash2}
          width={520}
          onClose={closeConfirm}
          footer={(
            <>
              <button type="button" className="btn" onClick={closeConfirm} disabled={busy === 'bulk'}>{tr('取消')}</button>
              <button type="button" className={`btn ${confirm.kind === 'clear' ? 'primary' : 'danger solid'}`} onClick={runConfirm} disabled={busy === 'bulk'}>
                {busy === 'bulk' ? <><Spinner size={13} /> {tr('正在处理…')}</> : confirm.kind === 'deleteFile' ? tr('删除文件并移除记录') : confirm.kind === 'clearFiles' ? tr('删除文件并清空记录') : tr('清空记录')}
              </button>
            </>
          )}
        >
          {confirm.kind === 'deleteFile' && (
            <div className="dl-confirm">
              <p style={{ margin: 0 }}>{tr('将永久删除下面这个本地文件，并同时移除它的下载记录，操作不可撤销：')}</p>
              <div className="dl-confirm-file">
                <FileArchive size={14} />
                <div style={{ minWidth: 0 }}>
                  <div className="truncate" style={{ fontWeight: 700 }} title={confirm.item.file}>{confirm.item.file}</div>
                  <div className="tiny faint mono truncate" title={confirm.item.path}>{confirm.item.path}</div>
                </div>
              </div>
            </div>
          )}
          {confirm.kind === 'clear' && (
            <p style={{ margin: 0 }}>
              {tr('将清空全部 ')}<strong>{stats.total}</strong>{tr(' 条下载记录。本地已下载的 ')}<strong>{stats.present}</strong>{tr(' 个文件会继续保留在下载目录中，不会被删除。')}
            </p>
          )}
          {confirm.kind === 'clearFiles' && (
            <div className="dl-confirm">
              <p style={{ margin: 0 }}>
                {tr('将清空全部 ')}<strong>{stats.total}</strong>{tr(' 条下载记录，并')}<strong>{tr('永久删除')}</strong>{tr('其中仍存在的 ')}<strong>{stats.present}</strong>{tr(' 个本地文件（共 {size}）。', { size: formatBytes(stats.totalSize) })}
              </p>
              <div className="banner error" style={{ marginTop: 10, padding: '8px 12px', fontSize: 12.5 }}>
                <CircleAlert size={14} />
                <div>{tr('此操作不可撤销；正在被其他程序占用的文件可能无法删除，其记录仍会被清空。')}</div>
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
