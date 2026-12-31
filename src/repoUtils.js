/** Repo-view shared helpers: README resolution, prefetch plan, markdown URL resolver. */
import { api } from './api.js';

export function resolveReadmeUrl(initialOwner, initialRepo, ref, path, rawUrl) {
  // rawUrl examples:
  //   absolute -> return as-is
  //   ./docs/x.png, docs/x.png, /owner/repo/blob/main/x -> resolve against repo/ref/path
  if (!rawUrl) return null;
  let href = rawUrl.trim();
  if (/^https?:\/\//i.test(href)) return href;
  if (href.startsWith('//')) return `https:${href}`;
  if (href.startsWith('#')) return null;

  // GitHub web absolute paths: /owner/repo/blob|raw|tree/ref/...
  const ghAbs = href.match(/^\/([^/]+)\/([^/]+)\/(?:blob|raw|tree)\/([^/]+)\/(.+)$/);
  if (ghAbs) {
    return buildRawUrl(ghAbs[1], ghAbs[2], ghAbs[3], ghAbs[4]);
  }
  if (href.startsWith('/')) {
    // site-absolute link (e.g. /docs/guide.md) -> GitHub web
    return `https://github.com${href}`;
  }
  // Strip leading "./"
  href = href.replace(/^\.\//, '');
  // Resolve relative to the README location
  const baseParts = String(path || '').split('/').filter(Boolean);
  const segments = [...baseParts, ...href.split('/')];
  const out = [];
  for (const seg of segments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') out.pop();
    else out.push(seg);
  }
  const resolvedPath = out.join('/');
  const isLink = !/\.(png|jpe?g|gif|webp|svg|bmp|avif|ico)(\?.*)?$/i.test(resolvedPath);
  if (isLink) {
    return `https://github.com/${initialOwner}/${initialRepo}/blob/${encodeURIComponent(ref)}/${resolvedPath.split('/').map(encodeURIComponent).join('/')}`;
  }
  return buildRawUrl(initialOwner, initialRepo, ref, resolvedPath);
}

export function buildRawUrl(owner, repo, ref, filePath) {
  const clean = String(filePath || '').replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/');
  return `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(ref)}/${clean}`;
}

/** Prefetch README + first tree page right after repo loads. */
export function buildRepoPrefetchTasks({ owner, repo, repoData, contents, token, path, ref }) {
  const tasks = [];
  const defaultBranch = (repoData && repoData.default_branch) || '';
  // Full file tree for instant file-panel rendering
  if (defaultBranch) {
    tasks.push(async () => {
      await api.tree(owner, repo, defaultBranch, { background: false }, token);
    });
  }
  // Directory currently displayed
  if (Array.isArray(contents) && contents.length) {
    for (const item of contents.filter((c) => c.type === 'dir').slice(0, 3)) {
      tasks.push(async () => {
        await api.contents(owner, repo, path ? `${path}/${item.name}` : item.name, ref || defaultBranch, { background: false }, token);
      });
    }
  }
  return tasks;
}

export function contentsToEntries(list, dirPath) {
  if (!Array.isArray(list)) return [];
  const cleanDir = String(dirPath || '').replace(/^\/+|\/+$/g, '');
  return list
    .map((item) => ({
      name: item.name,
      path: cleanDir ? `${cleanDir}/${item.name}` : item.name,
      type: item.type,
      size: item.size || 0,
      sha: item.sha,
    }))
    .sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });
}

/** Flatten git tree into entries of the form { path, name, type, size, parent }. */
export function flattenTree(tree) {
  if (!Array.isArray(tree)) return [];
  return tree
    .filter((t) => t.type === 'blob' || t.type === 'tree')
    .map((t) => {
      const path = t.path;
      const idx = path.lastIndexOf('/');
      return {
        name: idx >= 0 ? path.slice(idx + 1) : path,
        path,
        parent: idx >= 0 ? path.slice(0, idx) : '',
        type: t.type === 'tree' ? 'dir' : 'file',
        size: t.size || 0,
      };
    });
}

export function buildFullTree(tree, dirPath) {
  // Returns immediate children of dirPath from a flat entry list, sorted dirs-first.
  const cleanDir = String(dirPath || '').replace(/^\/+|\/+$/g, '');
  const children = tree.filter((e) => e.parent === cleanDir);
  children.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  });
  return children;
}
