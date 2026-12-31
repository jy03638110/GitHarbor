/**
 * Download store: lives in the renderer as a tiny observable so progress keeps
 * updating even when the user navigates away from the Releases tab.
 * The actual transfer runs in the main process and emits progress events.
 */
import { useEffect, useState } from 'react';
import { tr } from './i18n.js';

let state = { byRequest: {}, byKey: {} }; // byKey: `${owner}/${repo}@${tag}::${file}` -> requestId
let historyState = { items: [], loaded: false, loading: false };
let historyPromise = null;
const listeners = new Set();
let initialized = false;

function emit() {
  for (const fn of listeners) fn();
}

function setState(next) {
  state = next;
  emit();
}

export function assetKey(owner, repo, tag, file) {
  return `${owner}/${repo}@${tag}::${file}`;
}

function ensureInit() {
  if (initialized || typeof window === 'undefined' || !window.gh) return;
  initialized = true;
  window.gh.events.on('download:progress', (p) => {
    const cur = state.byRequest[p.requestId];
    if (!cur) return;
    setState({
      ...state,
      byRequest: {
        ...state.byRequest,
        [p.requestId]: { ...cur, status: 'downloading', received: p.received, total: p.total || cur.total, routeName: p.routeName || cur.routeName },
      },
    });
  });
  window.gh.events.on('download:done', (p) => {
    const cur = state.byRequest[p.requestId];
    // Keep the shared history store (sidebar badge + download manager) in sync
    // the moment a transfer finishes, even if the user has left the Releases tab.
    if (p.record && p.record.path) {
      const rec = { ...p.record, exists: true, actualSize: Number(p.record.size) || 0 };
      const exists = historyState.items.some((h) => h.path === rec.path || h.id === rec.id);
      const items = exists
        ? historyState.items.map((h) => (h.path === rec.path || h.id === rec.id ? { ...h, ...rec } : h))
        : [rec, ...historyState.items].slice(0, 100);
      historyState = { ...historyState, items, loaded: true, loading: false };
    }
    if (!cur) { emit(); return; }
    setState({
      ...state,
      byRequest: {
        ...state.byRequest,
        [p.requestId]: {
          ...cur,
          status: 'done',
          received: p.record.size,
          total: p.record.size,
          path: p.record.path,
          record: p.record,
          routeName: p.routeName || cur.routeName,
        },
      },
    });
  });
  window.gh.events.on('download:failed', (p) => {
    const cur = state.byRequest[p.requestId];
    if (!cur) return;
    setState({
      ...state,
      byRequest: {
        ...state.byRequest,
        [p.requestId]: {
          ...cur,
          status: p.cancelled ? 'cancelled' : 'error',
          error: p.error || null,
        },
      },
    });
  });
}

export async function startDownload({ owner, repo, tag, file, size, token }) {
  ensureInit();
  const key = assetKey(owner, repo, tag, file);
  const existingId = state.byKey[key];
  const existing = existingId ? state.byRequest[existingId] : null;
  if (existing && (existing.status === 'queued' || existing.status === 'downloading')) {
    return { ok: true, already: true };
  }
  const requestId = `dl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const entry = {
    requestId,
    key,
    owner, repo, tag, file,
    size: Number(size) || 0,
    total: Number(size) || 0,
    received: 0,
    status: 'queued',
    routeName: '',
    path: null,
    error: null,
    ts: Date.now(),
  };
  setState({
    byRequest: { ...state.byRequest, [requestId]: entry },
    byKey: { ...state.byKey, [key]: requestId },
  });
  try {
    const res = await window.gh.downloads.start({ requestId, owner, repo, tag, file, size });
    if (!res || !res.ok) {
      const cur = state.byRequest[requestId];
      if (cur && cur.status === 'queued') {
        setState({
          ...state,
          byRequest: { ...state.byRequest, [requestId]: { ...cur, status: 'error', error: (res && res.error) || null } },
        });
      }
      return { ok: false, error: res && res.error };
    }
    return res;
  } catch (e) {
    const cur = state.byRequest[requestId];
    if (cur && (cur.status === 'queued' || cur.status === 'downloading')) {
      setState({
        ...state,
        byRequest: {
          ...state.byRequest,
          [requestId]: {
            ...cur, status: 'error',
            error: { code: 'REQUEST_FAILED', title: tr('下载未能启动'), message: tr('无法与桌面服务通信。'), hint: tr('请重试，或重启 GitHarbor。') },
          },
        },
      });
    }
    return { ok: false, error: null };
  }
}

export async function cancelDownload(requestId) {
  ensureInit();
  await window.gh.downloads.cancel(requestId);
}

export function useDownloadFor(owner, repo, tag, file) {
  ensureInit();
  const [, force] = useState(0);
  useEffect(() => {
    const fn = () => force((n) => n + 1);
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, []);
  const requestId = state.byKey[assetKey(owner, repo, tag, file)];
  return requestId ? state.byRequest[requestId] : null;
}

export function useAllDownloads() {
  ensureInit();
  const [, force] = useState(0);
  useEffect(() => {
    const fn = () => force((n) => n + 1);
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, []);
  return state.byRequest;
}

// ------------------------------------------------------------------ history

function applyHistory(items) {
  historyState = { ...historyState, items: Array.isArray(items) ? items : [], loaded: true, loading: false };
  emit();
}

/** Re-read the persisted download history (with live on-disk existence flags). */
export async function refreshDownloadHistory() {
  ensureInit();
  if (typeof window === 'undefined' || !window.gh) return historyState.items;
  if (historyPromise) return historyPromise;
  historyState = { ...historyState, loading: true };
  emit();
  historyPromise = (async () => {
    try {
      const res = await window.gh.downloads.history();
      if (res && res.ok) applyHistory(res.items || []);
      else { historyState = { ...historyState, loaded: true, loading: false }; emit(); }
    } catch {
      historyState = { ...historyState, loaded: true, loading: false };
      emit();
    } finally {
      historyPromise = null;
    }
    return historyState.items;
  })();
  return historyPromise;
}

/**
 * Remove one record; with `deleteFile: true` the local file on disk is deleted
 * too (main process resolves the path from its own record, never from renderer).
 */
export async function removeDownload(id, opts = {}) {
  ensureInit();
  if (typeof window === 'undefined' || !window.gh) return { ok: false, items: historyState.items };
  try {
    const res = await window.gh.downloads.remove({ id, deleteFile: Boolean(opts.deleteFile) });
    if (res && res.items) applyHistory(res.items);
    return res || { ok: false, items: historyState.items };
  } catch (e) {
    return {
      ok: false,
      items: historyState.items,
      error: { code: 'REQUEST_FAILED', title: tr('操作失败'), message: tr('无法与桌面服务通信。'), hint: tr('请重试，或重启 GitHarbor。') },
    };
  }
}

/** Clear every record; with `deleteFiles: true` also delete the recorded files. */
export async function clearDownloadHistory(opts = {}) {
  ensureInit();
  if (typeof window === 'undefined' || !window.gh) return { ok: false, items: [] };
  try {
    const res = await window.gh.downloads.clearHistory(opts && opts.deleteFiles ? { deleteFiles: true } : undefined);
    if (res && res.ok) applyHistory(res.items || []);
    return res || { ok: false, items: historyState.items };
  } catch (e) {
    return { ok: false, items: historyState.items };
  }
}

export async function openDownloadsFolder() {
  ensureInit();
  if (typeof window === 'undefined' || !window.gh) return { ok: false, opened: false };
  try {
    return await window.gh.downloads.openFolder();
  } catch (e) {
    return { ok: false, opened: false, error: String((e && e.message) || e) };
  }
}

export function useDownloadHistory() {
  ensureInit();
  const [, force] = useState(0);
  useEffect(() => {
    const fn = () => force((n) => n + 1);
    listeners.add(fn);
    if (!historyState.loaded && !historyState.loading) refreshDownloadHistory();
    return () => listeners.delete(fn);
  }, []);
  return {
    items: historyState.items,
    loaded: historyState.loaded,
    loading: historyState.loading,
    refresh: refreshDownloadHistory,
  };
}
