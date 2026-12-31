import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  Folder, FolderOpen, FileText, FileCode, FileImage, FileArchive, FileAudio, FileVideo, FileCog, FileJson, FileTerminal,
  Search, ChevronRight, Copy, Check, RefreshCw, ExternalLink, Download, FolderTree, Info, WrapText, Eye, CircleAlert,
} from 'lucide-react';
import { api, rawGet, AbortToken, isAbort, openRawInBrowser, copyText, openGithubInBrowser } from '../api.js';
import { ErrorState, EmptyState, Spinner } from '../components/ErrorState.jsx';
import { Markdown } from '../components/Markdown.jsx';
import { formatBytes, formatDate, safeJsonParse, base64ToBytes, detectBinaryFromBytes } from '../shared/format.js';
import { languageFromPath, previewKind, renderMime } from '../shared/language.js';
import { repoPathUrl, treeUrl, assetUrl } from '../shared/url.js';
import hljs from 'highlight.js/lib/common';
import { flattenTree, buildFullTree, resolveReadmeUrl } from '../repoUtils.js';
import { tr } from '../i18n.js';

function iconForEntry(entry, open = false) {
  if (entry.type === 'dir') return <FolderOpen size={15} />;
  const ext = entry.name.split('.').pop().toLowerCase();
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico', 'bmp', 'avif'].includes(ext)) return <FileImage size={14} />;
  if (['zip', 'tar', 'gz', 'tgz', '7z', 'rar', 'xz', 'bz2'].includes(ext)) return <FileArchive size={14} />;
  if (['mp3', 'wav', 'ogg', 'flac', 'm4a'].includes(ext)) return <FileAudio size={14} />;
  if (['mp4', 'webm', 'mov', 'mkv', 'avi'].includes(ext)) return <FileVideo size={14} />;
  if (['json', 'jsonc', 'yaml', 'yml', 'toml'].includes(ext)) return <FileJson size={14} />;
  if (['md', 'markdown', 'txt', 'rst'].includes(ext)) return <FileText size={14} />;
  if (['sh', 'bash', 'bat', 'cmd', 'ps1'].includes(ext)) return <FileTerminal size={14} />;
  if (['js', 'ts', 'jsx', 'tsx', 'py', 'rs', 'go', 'java', 'c', 'cpp', 'h', 'cs', 'rb', 'php', 'html', 'css', 'vue', 'kt', 'swift', 'lua', 'sql'].includes(ext)) return <FileCode size={14} />;
  if (['ini', 'cfg', 'conf', 'env', 'xml', 'cmake'].includes(ext) || entry.name.startsWith('.')) return <FileCog size={14} />;
  return <FileText size={14} />;
}

const MAX_LINES_FOR_NUMBERS = 4000;

function CodeView({ code, lang, path }) {
  const [copied, setCopied] = useState(false);
  const [wrap, setWrap] = useState(false);
  const { html, lineCount } = useMemo(() => {
    let out;
    try {
      const l = lang && lang !== 'plaintext' && hljs.getLanguage(lang) ? lang : null;
      if (l) out = hljs.highlight(code, { language: l, ignoreIllegals: true }).value;
      else if (code.length < 60000) out = hljs.highlightAuto(code).value;
      else out = code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    } catch {
      out = code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
    return { html: out, lineCount: code.split('\n').length };
  }, [code, lang]);

  const lines = lineCount <= MAX_LINES_FOR_NUMBERS ? Array.from({ length: lineCount }, (_, i) => i + 1) : null;

  return (
    <>
      <div className="code-box">
        {lines && (
          <div className="gutter" aria-hidden="true">
            {lines.map((n) => <span key={n}>{n}</span>)}
          </div>
        )}
        <pre>
          <code
            className={`hljs language-${lang}`}
            style={wrap ? { whiteSpace: 'pre-wrap', wordBreak: 'break-word' } : undefined}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </pre>
      </div>
      <div className="code-note">
        <Info size={13} />
        <span>{tr('共 {lines} 行 · 语法高亮：{lang}。代码已做安全过滤（只读渲染）。', { lines: lineCount.toLocaleString(), lang })}</span>
        <span className="spacer" />
        <button type="button" className="btn ghost sm" onClick={() => setWrap((w) => !w)} title={tr('自动换行')}>
          <WrapText size={13} /> {tr(wrap ? '取消换行' : '自动换行')}
        </button>
        <button type="button" className="btn ghost sm" onClick={async () => { await copyText(code); setCopied(true); setTimeout(() => setCopied(false), 1600); }} title={tr('复制全部内容')}>
          {copied ? <Check size={13} /> : <Copy size={13} />} {tr(copied ? '已复制' : '复制代码')}
        </button>
      </div>
    </>
  );
}

function ImageView({ src, alt, downloadUrl }) {
  return (
    <div className="image-preview">
      <img src={src} alt={alt} draggable="false" />
      <span className="cap">{tr('原始文件直链加载 · {alt}', { alt })}</span>
    </div>
  );
}

/**
 * Files tab: full repository tree (recursive API, instant local filtering),
 * directory browsing fallback, and a multi-format preview panel.
 */
export function FilesTab({ owner, repo, repoData, defaultBranch, settings, toast, navigate, openRequest, onRequestHandled, savedState, rememberState }) {
  const token = settings.token;
  const [ref, setRef] = useState((savedState && savedState.ref) || defaultBranch || '');
  const [refType, setRefType] = useState('branch');
  const [branches, setBranches] = useState([]);
  const [tags, setTags] = useState([]);
  const [tree, setTree] = useState(savedState && savedState.tree ? savedState.tree : null);
  const [treeLoading, setTreeLoading] = useState(!tree);
  const [treeError, setTreeError] = useState(null);
  const [treeTruncated, setTreeTruncated] = useState(false);
  const [dirPath, setDirPath] = useState((savedState && savedState.dirPath) || '');
  const [dirEntries, setDirEntries] = useState(null);
  const [dirLoading, setDirLoading] = useState(false);
  const [dirError, setDirError] = useState(null);
  const [filter, setFilter] = useState('');
  const [selectedPath, setSelectedPath] = useState((savedState && savedState.selectedPath) || '');
  // preview state
  const [fileInfo, setFileInfo] = useState(null); // { name, path, size, sha, html_url, download_url }
  const [preview, setPreview] = useState({ status: 'empty' }); // idle|loading|ready|error|binary|toolarge
  const [previewError, setPreviewError] = useState(null);
  const [previewReload, setPreviewReload] = useState(0);
  const abortRef = useRef(null);
  const [refOpen, setRefOpen] = useState(false);
  const refBoxRef = useRef(null);

  const initialRefSet = useRef(false);
  useEffect(() => {
    if (!initialRefSet.current && defaultBranch && !savedState?.ref) {
      initialRefSet.current = true;
      setRef(defaultBranch);
    }
  }, [defaultBranch, savedState]);

  // Load branches + tags once per repo
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [b, t] = await Promise.all([
          api.branches(owner, repo, {}, token).catch(() => null),
          api.tags(owner, repo, {}, token).catch(() => null),
        ]);
        if (!alive) return;
        if (b && Array.isArray(b.data)) setBranches(b.data.map((x) => x.name));
        if (t && Array.isArray(t.data)) setTags(t.data.map((x) => x.name));
      } catch { /* branch list is optional */ }
    })();
    return () => { alive = false; };
  }, [owner, repo, token]);

  const loadTree = useCallback(async (targetRef, { fresh = false } = {}) => {
    if (!targetRef) return;
    setTreeLoading(true);
    setTreeError(null);
    try {
      const res = await api.tree(owner, repo, targetRef, { fresh }, token);
      const entries = flattenTree(res.data && res.data.tree);
      setTree(entries);
      setTreeTruncated(Boolean(res.data && res.data.truncated));
    } catch (e) {
      if (!isAbort(e)) setTreeError(e);
      setTree(null);
    } finally {
      setTreeLoading(false);
    }
  }, [owner, repo, token]);

  useEffect(() => {
    setTree(null);
    setTreeError(null);
    setTreeTruncated(false);
    if (ref) loadTree(ref);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, repo, ref]);

  // Load directory entries (fallback path, and for accurate size/type metadata)
  const loadDir = useCallback(async (targetPath) => {
    setDirLoading(true);
    setDirError(null);
    try {
      const res = await api.contents(owner, repo, targetPath, ref, {}, token);
      let list = res.data;
      if (!Array.isArray(list)) list = [list];
      setDirEntries(list.map((item) => ({
        name: item.name,
        path: targetPath ? `${targetPath}/${item.name}` : item.name,
        type: item.type === 'dir' ? 'dir' : 'file',
        size: item.size || 0,
        sha: item.sha,
      })).sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1)));
    } catch (e) {
      if (!isAbort(e)) setDirError(e);
      setDirEntries(null);
    } finally {
      setDirLoading(false);
    }
  }, [owner, repo, ref, token]);

  // Full tree present -> no need for directory API; truncated trees fall back per-directory.
  const useDirApi = treeTruncated || (!tree && treeError);
  useEffect(() => {
    if (tree) {
      // Sync truncation flag from refreshed tree
      if (treeTruncated) loadDir(dirPath);
      return;
    }
    if (treeLoading) return;
    if (treeError || treeTruncated) loadDir(dirPath);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree, treeTruncated, treeError, treeLoading, dirPath]);

  const entries = useMemo(() => {
    if (tree && !treeTruncated) return buildFullTree(tree, dirPath);
    if (dirEntries) return dirEntries;
    return null;
  }, [tree, treeTruncated, dirPath, dirEntries]);

  const filteredEntries = useMemo(() => {
    if (!entries) return [];
    const q = filter.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) => e.name.toLowerCase().includes(q) || e.path.toLowerCase().includes(q));
  }, [entries, filter]);

  const breadcrumbs = useMemo(() => {
    const parts = String(dirPath || '').split('/').filter(Boolean);
    const out = [{ name: '', path: '' }];
    let acc = '';
    for (const p of parts) {
      acc = acc ? `${acc}/${p}` : p;
      out.push({ name: p, path: acc });
    }
    return out;
  }, [dirPath]);

  // Open a file: fetch metadata + preview
  const openFile = useCallback(async (filePath) => {
    if (!filePath) return;
    setSelectedPath(filePath);
    const name = filePath.split('/').pop();
    const info = fileInfo && fileInfo.path === filePath ? fileInfo : null;
    setPreview({ status: 'loading', path: filePath, name });
    setPreviewError(null);
    if (abortRef.current) abortRef.current.cancel();
    abortRef.current = new AbortToken();
    const myToken = abortRef.current;
    try {
      // Metadata (size/sha) straight from the tree when available
      const treeEntry = tree && tree.find((e) => e.path === filePath);
      const kind = previewKind(filePath);
      const isSha = refType === 'sha';
      const rawRes = await rawGet(owner, repo, ref, filePath, { refType: isSha ? 'sha' : 'branch' }, myToken);
      if (myToken.cancelled) return;
      const bytes = rawRes.bytes;
      const contentType = rawRes.contentType || '';
      if (kind.type === 'image') {
        const mime = contentType.startsWith('image/') && !contentType.includes('svg') ? contentType.split(';')[0] : renderMime(filePath);
        const dataUrl = `data:${mime};base64,${rawRes.dataBase64}`;
        setPreview({ status: 'ready', type: 'image', dataUrl, path: filePath, name, size: bytes.length, fromCache: rawRes.fromCache });
      } else if (kind.type === 'audio' || kind.type === 'video') {
        const mime = contentType.startsWith(kind.type + '/') ? contentType.split(';')[0] : kind.mime;
        const dataUrl = `data:${mime};base64,${rawRes.dataBase64}`;
        setPreview({ status: 'ready', type: kind.type, dataUrl, path: filePath, name, size: bytes.length, fromCache: rawRes.fromCache });
      } else if (kind.type === 'pdf') {
        setPreview({ status: 'pdf', path: filePath, name, size: bytes.length, rawUrl: assetUrl(owner, repo, ref, filePath) });
      } else {
        if (detectBinaryFromBytes(bytes)) {
          setPreview({ status: 'binary', path: filePath, name, size: bytes.length, fromCache: rawRes.fromCache });
        } else {
          let text = rawRes.text;
          const limit = 400 * 1024;
          let truncated = false;
          if (text.length > limit) { text = text.slice(0, limit); truncated = true; }
          setPreview({ status: 'ready', type: 'text', text, path: filePath, name, size: bytes.length, truncated, fromCache: rawRes.fromCache });
        }
      }
      setFileInfo({ path: filePath, name, treeEntry });
    } catch (e) {
      if (isAbort(e) || myToken.cancelled) return;
      setPreviewError(e);
      setPreview({ status: 'error', path: filePath, name });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, repo, ref, refType, tree, token]);

  // A pending openFile request arrived from RepoPage (deep-link or folder click)
  useEffect(() => {
    if (!openRequest) return;
    if (openRequest.ref && openRequest.ref !== ref && defaultBranch) {
      // Defer until ref updates; handled in the next effect pass.
      const isBranch = branches.includes(openRequest.ref) || tags.includes(openRequest.ref) || openRequest.ref === defaultBranch || branches.length === 0;
      setRef(openRequest.ref);
      setRefType(isBranch ? 'branch' : 'sha');
    }
    if (openRequest.dirPath != null && openRequest.dirPath !== dirPath) setDirPath(openRequest.dirPath);
    if (openRequest.file) {
      openFile(openRequest.file);
    }
    if (openRequest.dirOnly && openRequest.dirPath != null) setDirPath(openRequest.dirPath);
    onRequestHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRequest]);

  // Restore saved selection quietly when returning to Files tab
  useEffect(() => {
    if (savedState && savedState.selectedPath && !selectedPath && tree) {
      openFile(savedState.selectedPath);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree]);

  useEffect(() => {
    rememberState({ ref, dirPath, selectedPath, tree: tree && !treeTruncated ? tree : null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, dirPath, selectedPath, tree, treeTruncated]);

  // Reset when repo changes
  useEffect(() => {
    setSelectedPath('');
    setPreview({ status: 'empty' });
    setFileInfo(null);
    setDirPath('');
    setFilter('');
  }, [owner, repo]);

  // Close ref dropdown on outside click
  useEffect(() => {
    if (!refOpen) return undefined;
    const onDoc = (e) => { if (refBoxRef.current && !refBoxRef.current.contains(e.target)) setRefOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [refOpen]);

  const changeRef = (newRef, type) => {
    setRef(newRef);
    setRefType(type);
    setRefOpen(false);
    setSelectedPath('');
    setPreview({ status: 'empty' });
    setDirEntries(null);
    setFileInfo(null);
  };

  const handleTreeRow = (entry) => {
    if (entry.type === 'dir') {
      setDirPath(entry.path);
      setFilter('');
      return;
    }
    const idx = entry.path.lastIndexOf('/');
    setDirPath(idx >= 0 ? entry.path.slice(0, idx) : '');
    openFile(entry.path);
  };

  // Filter over the FULL tree when searching files
  const searchHits = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q || !tree) return null;
    return tree.filter((e) => e.type === 'file' && e.path.toLowerCase().includes(q)).slice(0, 60);
  }, [filter, tree]);

  const flatTreeList = useMemo(() => {
    if (!tree || treeTruncated) return [];
    const q = filter.trim().toLowerCase();
    return tree
      .filter((e) => !q || e.path.toLowerCase().includes(q))
      .sort((a, b) => (a.type === b.type ? a.path.localeCompare(b.path, undefined, { numeric: true }) : a.type === 'dir' ? -1 : 1))
      .slice(0, 800);
  }, [tree, treeTruncated, filter]);

  const previewSource = useMemo(() => {
    if (preview.status !== 'ready' || preview.type !== 'text') return null;
    return preview.text;
  }, [preview]);

  const externalFileUrl = selectedPath ? repoPathUrl(owner, repo, ref, selectedPath) : treeUrl(owner, repo, ref, dirPath);
  const rawExternalUrl = selectedPath ? `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(ref)}/${selectedPath.split('/').map(encodeURIComponent).join('/')}` : null;

  const renderTreeCard = () => (
    <div className="card tree-card">
      <div className="tree-head">
        <FolderTree size={15} color="var(--amber-deep)" />
        <span className="title">{tr('文件树')}</span>
        <div className="tree-search">
          <Search size={12} />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={tr('筛选文件路径…')} spellCheck={false} aria-label={tr('筛选文件路径')} />
        </div>
      </div>
      {filter.trim() && tree ? (
        <div className="tree-list" role="listbox" aria-label={tr('搜索结果')}>
          <div style={{ padding: '2px 8px 7px', fontSize: 11.5, color: 'var(--faint)' }}>
            {tr('在全部 {total} 个文件中找到 {hits} 个匹配', { total: tree.filter((e) => e.type === 'file').length.toLocaleString(), hits: searchHits ? searchHits.length : 0 })}
          </div>
          {searchHits.map((entry) => {
            const idx = entry.path.toLowerCase().indexOf(filter.trim().toLowerCase());
            const before = entry.path.slice(0, idx);
            const hit = entry.path.slice(idx, idx + filter.trim().length);
            const after = entry.path.slice(idx + filter.trim().length);
            return (
              <button key={entry.path} type="button" className={`tree-row ${selectedPath === entry.path ? 'active' : ''}`} onClick={() => { const di = entry.path.lastIndexOf('/'); setDirPath(di >= 0 ? entry.path.slice(0, di) : ''); openFile(entry.path); }} role="option" aria-selected={selectedPath === entry.path}>
                <span className="tree-ic">{iconForEntry(entry)}</span>
                <span className="tree-name"><span className="dir">{before}</span><mark style={{ background: 'var(--amber-soft-2)', color: '#5e3a0c', borderRadius: 3, padding: '0 1px' }}>{hit}</mark><span className="dir">{after}</span></span>
                <span className="size">{formatBytes(entry.size)}</span>
              </button>
            );
          })}
          {searchHits.length === 0 && <div style={{ padding: '18px 10px', fontSize: 12.5, color: 'var(--muted)' }}>{tr('没有匹配该路径的文件，换个关键词试试。')}</div>}
        </div>
      ) : (
        <div className="tree-list" role="listbox" aria-label={tr('目录列表')}>
          <div className="tree-crumb">
            {breadcrumbs.map((b, i) => (
              <span key={b.path} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                {i > 0 && <ChevronRight size={10} className="sep" />}
                {i === breadcrumbs.length - 1 ? <span className="cur">{b.path === '' ? tr('根目录') : b.name}</span> : <button type="button" onClick={() => setDirPath(b.path)}>{b.path === '' ? tr('根目录') : b.name}</button>}
              </span>
            ))}
          </div>
          {treeLoading && !tree && (
            <div style={{ padding: '14px 10px', display: 'flex', alignItems: 'center', gap: 8, color: 'var(--muted)', fontSize: 12.5 }}><Spinner size={14} /> {tr('正在加载文件树…')}</div>
          )}
          {!treeLoading && (filteredEntries || []).length === 0 && !treeError && !dirError && (
            <div style={{ padding: '18px 10px', fontSize: 12.5, color: 'var(--muted)' }}>
              {(entries && entries.length === 0) ? tr('这个目录是空的。') : tr('暂无目录内容。')}
            </div>
          )}
          {!treeLoading && !tree && (treeError || dirError) && (
            <div style={{ padding: '12px 8px' }}>
              <div className="banner error" style={{ marginBottom: 8 }}><CircleAlert size={14} /><div>{tr('文件树加载失败')}</div></div>
              <button type="button" className="btn sm" onClick={() => (treeError ? loadTree(ref, { fresh: true }) : loadDir(dirPath))}><RefreshCw size={13} /> {tr('重新加载')}</button>
            </div>
          )}
          {!treeLoading && !filter && dirPath && (
            <button type="button" className="tree-row" onClick={() => { const parent = dirPath.split('/').slice(0, -1).join('/'); setDirPath(parent); }}>
              <span className="tree-ic"><FolderOpen size={15} /></span>
              <span className="tree-name" style={{ color: 'var(--muted)' }}>{tr('.. 返回上级')}</span>
            </button>
          )}
          {!treeLoading && (filteredEntries || []).map((entry) => (
            <button key={`${entry.type}:${entry.path}`} type="button" className={`tree-row ${selectedPath === entry.path ? 'active' : ''}`} onClick={() => handleTreeRow(entry)} title={entry.path} role="option" aria-selected={selectedPath === entry.path}>
              <span className={`tree-ic ${entry.type === 'dir' ? 'dir' : ''}`}>{iconForEntry(entry)}</span>
              <span className="tree-name">{entry.name}</span>
              {entry.type === 'file' && entry.size > 0 && <span className="size">{formatBytes(entry.size)}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  const renderPreview = () => {
    if (preview.status === 'empty') {
      return (
        <div className="preview-empty">
          <div className="big-ic"><Eye size={25} /></div>
          <div style={{ fontWeight: 750, fontSize: 15, color: 'var(--ink)' }}>{tr('选择一个文件开始阅读')}</div>
          <div style={{ maxWidth: 320, fontSize: 13, lineHeight: 1.65 }}>{tr('支持语法高亮的源码、Markdown 渲染、图片与音视频预览；内容经主进程多线路获取。')}</div>
        </div>
      );
    }
    if (preview.status === 'loading') {
      return (
        <div className="preview-empty">
          <Spinner size={24} /><div style={{ marginTop: 4 }}>{tr('正在获取 {name}…', { name: preview.name })}</div>
        </div>
      );
    }
    if (preview.status === 'error') {
      return (
        <div style={{ padding: 18 }}>
          <ErrorState
            error={previewError}
            compact
            onRetry={() => openFile(preview.path)}
            onOpenSettings={() => navigate({ view: 'settings' })}
            extraActions={(
              <button type="button" className="btn sm" onClick={() => openRawInBrowser(rawExternalUrl)}><ExternalLink size={13} /> {tr('在浏览器查看原始文件')}</button>
            )}
          />
        </div>
      );
    }
    if (preview.status === 'binary') {
      return (
        <div className="preview-empty">
          <div className="big-ic"><FileArchive size={25} /></div>
          <div style={{ fontWeight: 750, fontSize: 15, color: 'var(--ink)' }}>{tr('二进制文件（{size}）', { size: formatBytes(preview.size) })}</div>
          <div style={{ maxWidth: 340, fontSize: 13 }}>{tr('该文件不是文本，无法在线显示预览。可以复制原始文件直链在浏览器中打开。')}</div>
          <button type="button" className="btn sm" style={{ marginTop: 6 }} onClick={async () => { await copyText(rawExternalUrl); toast(tr('已复制原始文件直链'), 'ok'); }}><Copy size={13} /> {tr('复制直链')}</button>
        </div>
      );
    }
    if (preview.status === 'pdf') {
      return (
        <div className="preview-empty">
          <div className="big-ic"><FileText size={25} /></div>
          <div style={{ fontWeight: 750, fontSize: 15, color: 'var(--ink)' }}>{tr('PDF 文档（{size}）', { size: formatBytes(preview.size) })}</div>
          <div style={{ maxWidth: 340, fontSize: 13 }}>{tr('PDF 内容在应用内以只读方式打开，原始文件可在浏览器中查看。')}</div>
          <button type="button" className="btn sm" style={{ marginTop: 6 }} onClick={async () => { const ok = await openRawInBrowser(preview.rawUrl); if (!ok) toast(tr('无法打开链接'), 'err'); }}>
            <ExternalLink size={13} /> {tr('打开 PDF 原始文件')}
          </button>
        </div>
      );
    }
    if (preview.type === 'image') {
      return (
        <>
          <div className="image-preview">
            <img src={preview.dataUrl} alt={preview.name} draggable="false" />
            <span className="cap">{tr('{name} · {size} · 图片预览', { name: preview.name, size: formatBytes(preview.size) })}</span>
          </div>
          <div className="file-facts">
            <span><FileImage size={13} /> {tr('类型：图片')}</span>
            <span>{tr('大小：{size}', { size: formatBytes(preview.size) })}</span>
            <span>{tr('来源：{source}', { source: preview.fromCache ? tr('本地缓存') : tr('在线获取') })}</span>
            <button type="button" className="btn ghost sm" style={{ marginLeft: 'auto' }} onClick={async () => { await copyText(preview.dataUrl); toast(tr('已复制图片（Base64 Data URL）'), 'ok'); }}><Copy size={13} /> {tr('复制图片')}</button>
          </div>
        </>
      );
    }
    if (preview.type === 'audio') {
      return (
        <div className="media-preview">
          <audio controls src={preview.dataUrl} />
          <span className="cap small muted">{preview.name} · {formatBytes(preview.size)}</span>
        </div>
      );
    }
    if (preview.type === 'video') {
      return (
        <div className="media-preview">
          <video controls src={preview.dataUrl} style={{ maxHeight: 460 }} />
          <span className="cap small muted">{preview.name} · {formatBytes(preview.size)}</span>
        </div>
      );
    }
    // Markdown file: show rendered + raw toggle
    const isMd = /\.(md|markdown|mdx)$/i.test(preview.name);
    return (
      <>
        {isMd ? (
          <div style={{ padding: '20px 24px' }}>
            <Markdown
              source={preview.text}
              resolveUrl={(href, kind) => {
                if (/^https?:\/\//i.test(href)) return href;
                const dir = preview.path.split('/').slice(0, -1).join('/');
                return resolveReadmeUrl(owner, repo, ref, dir ? `${dir}/README.md` : 'README.md', href);
              }}
              onOpenLink={(url) => openGithubInBrowser(url, settings)}
              onCopyCode={async (code) => { await copyText(code); toast(tr('已复制代码块'), 'ok'); }}
            />
          </div>
        ) : (
          <CodeView code={preview.text} lang={languageFromPath(preview.path)} path={preview.path} />
        )}
        <div className="file-facts">
          {preview.truncated && <span style={{ color: 'var(--red)' }}><CircleAlert size={13} /> {tr('文件较大，仅显示前 400 KB')}</span>}
          <span className="spacer" />
          <button type="button" className="btn ghost sm" onClick={async () => { await copyText(preview.text); toast(tr('已复制文件内容'), 'ok'); }}><Copy size={13} /> {tr('复制全文')}</button>
          <button type="button" className="btn ghost sm" onClick={() => openRawInBrowser(rawExternalUrl)}><ExternalLink size={13} /> {tr('查看原始文件')}</button>
        </div>
      </>
    );
  };

  const currentRefIsBranch = branches.includes(ref) || tags.includes(ref) || ref === defaultBranch || (!branches.length && refType === 'branch');

  return (
    <div>
      <div className="files-toolbar">
        <div className="ref-select-wrap" ref={refBoxRef}>
          <FolderTree size={14} className="ref-ic" />
          <button type="button" className="btn sm" style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }} onClick={() => setRefOpen((v) => !v)} title={tr('切换分支或标签')}>
            {ref || tr('选择分支')} <span className="faint">▾</span>
          </button>
          {refOpen && (
            <div className="card" style={{ position: 'absolute', top: 36, left: 0, zIndex: 30, width: 280, maxHeight: 360, overflowY: 'auto', padding: 6, boxShadow: 'var(--shadow-pop)' }}>
              {branches.length > 0 && <div style={{ padding: '5px 8px', fontSize: 11, fontWeight: 700, color: 'var(--faint)', letterSpacing: '0.06em' }}>{tr('分支')}</div>}
              {branches.map((b) => (
                <button key={b} type="button" className={`tree-row ${ref === b ? 'active' : ''}`} onClick={() => changeRef(b, 'branch')}>
                  <span className="tree-ic">{b === defaultBranch ? <FolderOpen size={14} /> : <Folder size={14} />}</span>
                  <span className="tree-name mono">{b}</span>
                  {b === defaultBranch && <span className="tiny" style={{ color: 'var(--amber-deep)', fontWeight: 700 }}>{tr('默认')}</span>}
                </button>
              ))}
              {tags.length > 0 && <div style={{ padding: '8px 8px 4px', fontSize: 11, fontWeight: 700, color: 'var(--faint)', letterSpacing: '0.06em', borderTop: '1px dashed var(--line)', marginTop: 4 }}>{tr('标签')}</div>}
              {tags.map((t) => (
                <button key={t} type="button" className={`tree-row ${ref === t ? 'active' : ''}`} onClick={() => changeRef(t, 'branch')}>
                  <span className="tree-ic">🏷</span>
                  <span className="tree-name mono">{t}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <span className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          {tree && !treeTruncated ? tr('共 {dirs} 个目录 · {files} 个文件', { dirs: tree.filter((e) => e.type === 'dir').length, files: tree.filter((e) => e.type === 'file').length }) : (treeLoading ? tr('正在索引文件树…') : (treeTruncated ? tr('目录较大，已按需加载') : ''))}
        </span>
        <span className="spacer" />
        <button type="button" className="btn ghost sm" onClick={() => { loadTree(ref, { fresh: true }); if (useDirApi) loadDir(dirPath); }} title={tr('刷新文件树')}>
          <RefreshCw size={13} className={treeLoading ? 'spin' : ''} /> {tr('刷新')}
        </button>
        <button type="button" className="btn sm" onClick={async () => { await copyText(externalFileUrl); toast(tr('已复制 GitHub 链接'), 'ok'); }}><ExternalLink size={13} /> {tr('复制 GitHub 链接')}</button>
        <button type="button" className="btn sm" onClick={() => openGithubInBrowser(externalFileUrl, settings)}><ExternalLink size={13} /> {tr('在浏览器打开')}</button>
      </div>

      <div className="files-layout">
        {renderTreeCard()}
        <div className="card preview-card">
          <div className="preview-head">
            <div className="preview-title">
              {selectedPath ? (
                <>
                  <FileCode size={15} color="var(--amber-deep)" />
                  <span>{preview.name || selectedPath.split('/').pop()}</span>
                  <span className="path" title={selectedPath}>{selectedPath}</span>
                </>
              ) : (
                <>
                  <FolderOpen size={15} color="var(--amber-deep)" />
                  <span>{tr('预览')}</span>
                </>
              )}
            </div>
            <span className="spacer" />
            {preview.status === 'ready' && (
              <>
                {preview.fromCache && <span className="chip" style={{ height: 22, fontSize: 11 }}>{tr('缓存快照')}</span>}
                <button type="button" className="btn ghost sm" title={tr('重新获取该文件')} onClick={() => openFile(selectedPath)}><RefreshCw size={13} /></button>
              </>
            )}
          </div>
          <div className="preview-body">{renderPreview()}</div>
        </div>
      </div>
    </div>
  );
}

