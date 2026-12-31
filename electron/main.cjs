'use strict';

const {
  app, BrowserWindow, ipcMain, shell, clipboard, dialog, Menu, net, session, nativeTheme,
} = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const routesLib = require('./lib/routes.cjs');
const { JsonStore } = require('./lib/store.cjs');
const { createNetworkEngine } = require('./network.cjs');

const APP_NAME = 'GitHarbor';
const isDev = process.env.GITHUBHARBOR_DEV === '1';
const DEV_URL = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5173';

// ------------------------------------------------------------------ paths
// Portable builds set PORTABLE_EXECUTABLE_DIR; use a sibling data folder there.
const portableDir = process.env.PORTABLE_EXECUTABLE_DIR;
if (portableDir) {
  app.setPath('userData', path.join(portableDir, 'GitHarbor-Data'));
} else {
  app.setPath('userData', path.join(app.getPath('appData'), APP_NAME));
}
app.setAppUserModelId('com.githarbor.desktop');

// Remote debugging port is opt-in (E2E tests / diagnostics) and never enabled by default.
if (process.env.GITHARBOR_E2E_PORT) {
  app.commandLine.appendSwitch('remote-debugging-port', String(Number(process.env.GITHARBOR_E2E_PORT) || 9333));
  app.commandLine.appendSwitch('remote-allow-origins', '*');
  // E2E runs use the isolated profile directory set by the harness.
  if (process.env.GITHARBOR_TEST_USERDATA) {
    app.setPath('userData', process.env.GITHARBOR_TEST_USERDATA);
  }
}

const userDataDir = process.env.GITHARBOR_TEST_USERDATA || app.getPath('userData');
const settingsStore = new JsonStore(path.join(userDataDir, 'settings.json'), {
  settings: null,
});
const cacheStore = new JsonStore(path.join(userDataDir, 'downloads.json'), {
  history: [],
});

// --------------------------------------------------------------- settings
const DEFAULT_SETTINGS = {
  token: '',
  routes: routesLib.BUILTIN_ROUTES.map((r) => ({
    id: r.id,
    name: r.name,
    kind: r.kind,
    base: r.base,
    enabled: true,
    custom: false,
    api: r.id === 'direct' || r.id === 'ghproxy',
    builtin: true,
  })),
  routeMode: 'auto',
  manualRoute: null,
  fastMode: true, // background prefetch + stale-while-revalidate
  pageSize: 20,
  defaultFeed: 'trending',
  externalOpen: 'auto', // 'auto' = prefer a healthy general mirror; 'official' = always github.com
  windowBounds: null,
  bookmarks: [],
  downloads: [], // lightweight records { id, file, repo, tag, size, path, ts }
  recent: [],
  sidebarCollapsed: false,
  language: 'auto', // 'auto' follows the OS locale; 'zh-CN' / 'en-US' override it
  onboarded: false, // first-run welcome strip / guide dismissed
};

function sanitizeRoutes(raw) {
  const input = Array.isArray(raw) ? raw : [];
  const byId = new Map(input.filter((r) => r && r.id).map((r) => [r.id, r]));
  const out = [];
  for (const b of routesLib.BUILTIN_ROUTES) {
    const cur = byId.get(b.id) || {};
    out.push({
      id: b.id,
      name: b.name,
      kind: b.kind,
      base: b.base,
      enabled: cur.enabled !== false,
      custom: false,
      api: cur.api !== undefined ? Boolean(cur.api) : true,
      builtin: true,
    });
  }
  for (const r of input) {
    if (!r || typeof r !== 'object' || r.builtin) continue;
    if (routesLib.BUILTIN_ROUTES.some((b) => b.id === r.id)) continue;
    const id = String(r.id || '').trim();
    if (!id || out.some((o) => o.id === id)) continue;
    const base = routesLib.normalizeBaseUrl(String(r.base || ''));
    if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(base)) continue;
    if (out.length >= 9) break;
    out.push({
      id,
      name: String(r.name || '自定义线路').trim().slice(0, 30) || '自定义线路',
      kind: 'proxy',
      base,
      enabled: r.enabled !== false,
      custom: true,
      api: r.api !== false,
      builtin: false,
    });
  }
  return out;
}

function sanitizeSettings(patch, prev) {
  const next = { ...prev };
  if (!patch || typeof patch !== 'object') return next;
  if (typeof patch.token === 'string') next.token = patch.token.trim().slice(0, 512);
  if (Array.isArray(patch.routes)) next.routes = sanitizeRoutes(patch.routes);
  if (patch.routeMode === 'auto' || patch.routeMode === 'manual') next.routeMode = patch.routeMode;
  if (patch.manualRoute === null || typeof patch.manualRoute === 'string') next.manualRoute = patch.manualRoute;
  if (typeof patch.fastMode === 'boolean') next.fastMode = patch.fastMode;
  if ([10, 20, 30, 50].includes(patch.pageSize)) next.pageSize = patch.pageSize;
  if (['trending', 'popular', 'recent'].includes(patch.defaultFeed)) next.defaultFeed = patch.defaultFeed;
  if (patch.externalOpen === 'auto' || patch.externalOpen === 'official') next.externalOpen = patch.externalOpen;
  if (typeof patch.sidebarCollapsed === 'boolean') next.sidebarCollapsed = patch.sidebarCollapsed;
  if (['auto', 'zh-CN', 'en-US'].includes(patch.language)) next.language = patch.language;
  if (typeof patch.onboarded === 'boolean') next.onboarded = patch.onboarded;
  if (patch.windowBounds && typeof patch.windowBounds === 'object') {
    const { width, height, x, y, maximized } = patch.windowBounds;
    if (Number.isFinite(width) && Number.isFinite(height)) {
      next.windowBounds = {
        width: Math.min(3840, Math.max(980, Math.round(width))),
        height: Math.min(2400, Math.max(640, Math.round(height))),
        ...(Number.isFinite(x) && Number.isFinite(y) ? { x: Math.round(x), y: Math.round(y) } : {}),
        maximized: Boolean(maximized),
      };
    }
  }
  if (Array.isArray(patch.bookmarks)) {
    next.bookmarks = patch.bookmarks
      .filter((b) => b && typeof b.owner === 'string' && typeof b.repo === 'string')
      .slice(0, 60)
      .map((b) => ({
        owner: String(b.owner).slice(0, 60),
        repo: String(b.repo).slice(0, 100),
        addedAt: Number(b.addedAt) || Date.now(),
      }));
  }
  if (Array.isArray(patch.recent)) {
    next.recent = patch.recent
      .filter((r) => r && typeof r.owner === 'string' && typeof r.repo === 'string')
      .slice(0, 8)
      .map((r) => ({
        owner: String(r.owner).slice(0, 60),
        repo: String(r.repo).slice(0, 100),
        ts: Number(r.ts) || Date.now(),
      }));
  }
  if (Array.isArray(patch.downloads)) {
    next.downloads = patch.downloads.slice(0, 40).map((d) => ({
      id: String(d.id || '').slice(0, 40),
      file: String(d.file || '').slice(0, 200),
      repo: String(d.repo || '').slice(0, 160),
      tag: String(d.tag || '').slice(0, 80),
      size: Number(d.size) || 0,
      path: String(d.path || '').slice(0, 400),
      ts: Number(d.ts) || Date.now(),
    }));
  }
  return next;
}

let settings = sanitizeSettings(settingsStore.get('settings', null) || {}, DEFAULT_SETTINGS);
// Ensure a fresh install gets defaults with built-ins.
if (!settings.routes) settings.routes = DEFAULT_SETTINGS.routes;

function persistSettings() {
  settingsStore.setMany({ settings });
}

function publicSettings() {
  return {
    ...settings,
    tokenConfigured: Boolean(settings.token),
    tokenMasked: settings.token ? `${settings.token.slice(0, 4)}••••••${settings.token.slice(-4)}` : '',
    routes: settings.routes,
  };
}

// ------------------------------------------------------------- network engine
let mainWindow = null;
let engine = null;

function emitToRenderer(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
    mainWindow.webContents.send(channel, payload);
  }
}

function engineConfig() {
  return {
    routes: settings.routes.filter((r) => r.enabled !== false).map((r) => ({
      id: r.id,
      name: r.name,
      kind: r.kind,
      base: r.base,
      custom: !r.builtin,
      api: r.api !== false,
    })),
    token: settings.token || null,
    routeMode: settings.routeMode,
    manualRoute: settings.manualRoute,
    fastMode: settings.fastMode,
  };
}

engine = createNetworkEngine({
  fetchImpl: (url, init) => net.fetch(url, init),
  getConfig: engineConfig,
  cacheDir: path.join(userDataDir, 'cache'),
  emit: emitToRenderer,
});

// apiCache store shared across restarts (persist only api GET snapshots, bounded)
const apiDiskCachePath = path.join(userDataDir, 'api-cache.json');
let apiDiskCache = {};
try {
  apiDiskCache = JSON.parse(fs.readFileSync(apiDiskCachePath, 'utf8')) || {};
} catch { apiDiskCache = {}; }
let apiDiskDirty = false;
let apiDiskTimer = null;
function scheduleApiDiskFlush() {
  apiDiskDirty = true;
  if (apiDiskTimer) return;
  apiDiskTimer = setTimeout(() => {
    apiDiskTimer = null;
    if (!apiDiskDirty) return;
    apiDiskDirty = false;
    try {
      fs.mkdirSync(path.dirname(apiDiskCachePath), { recursive: true });
      fs.writeFileSync(apiDiskCachePath, JSON.stringify(apiDiskCache), 'utf8');
    } catch { /* best effort */ }
  }, 1500);
  if (apiDiskTimer.unref) apiDiskTimer.unref();
}

function persistApiSnapshot(cacheKey, meta, dataBase64) {
  if (!cacheKey || !meta || meta.kind !== 'api') return;
  // Do not persist search/paginated feeds; keep stable resource snapshots only.
  if (/\/(search|events|notifications)\b/.test(cacheKey)) return;
  if (dataBase64.length > 512 * 1024) return;
  apiDiskCache[cacheKey] = { meta, dataBase64 };
  const keys = Object.keys(apiDiskCache);
  if (keys.length > 60) {
    keys.sort((a, b) => (apiDiskCache[a].meta.ts || 0) - (apiDiskCache[b].meta.ts || 0));
    for (const k of keys.slice(0, keys.length - 60)) delete apiDiskCache[k];
  }
  scheduleApiDiskFlush();
}

function hydrateDiskCache() {
  const now = Date.now();
  const MAX_AGE = 24 * 60 * 60 * 1000;
  let count = 0;
  for (const [key, entry] of Object.entries(apiDiskCache)) {
    if (!entry || !entry.meta || !entry.dataBase64) continue;
    if (now - (entry.meta.ts || 0) > MAX_AGE) continue;
    try {
      engine._internals.cache.set(key, {
        buffer: Buffer.from(entry.dataBase64, 'base64'),
        headers: { 'content-type': 'application/json; charset=utf-8' },
        meta: { ...entry.meta, persisted: true },
      });
      count += 1;
    } catch { /* ignore */ }
  }
  return count;
}

// -------------------------------------------------------------------- history
const MAX_DL_HISTORY = 100;
let dlHistory = Array.isArray(cacheStore.get('history', [])) ? cacheStore.get('history', []) : [];
let dlCounter = 0;
const dlActive = new Map(); // requestId -> { canceled, destPath }

// History items carry live filesystem facts so the UI can show whether the
// downloaded file is still on disk and how much space it really takes.
function downloadItems() {
  return dlHistory.map((d) => {
    let exists = false;
    let actualSize = null;
    try {
      if (d.path) {
        const st = fs.statSync(d.path);
        exists = st.isFile();
        if (exists) actualSize = st.size;
      }
    } catch { exists = false; }
    return { ...d, exists, actualSize: actualSize != null ? actualSize : (Number(d.size) || 0) };
  });
}

// --------------------------------------------------------------------- window
function createWindow() {
  const saved = settings.windowBounds || {};
  const bounds = {
    width: saved.width || 1340,
    height: saved.height || 860,
  };
  const win = new BrowserWindow({
    ...bounds,
    ...(Number.isFinite(saved.x) && Number.isFinite(saved.y) ? { x: saved.x, y: saved.y } : {}),
    minWidth: 980,
    minHeight: 640,
    show: false,
    frame: false,
    backgroundColor: '#f4f1ea',
    title: 'GitHarbor',
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  mainWindow = win;
  if (saved.maximized) win.maximize();

  // F11 toggles fullscreen; Ctrl+Shift+I opens DevTools only in dev mode.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    } else if (isDev && input.control && input.shift && input.key.toLowerCase() === 'i') {
      win.webContents.toggleDevTools();
    }
  });

  let saveTimer = null;
  // Mouse side buttons (X1 = back, X2 = forward) arrive as app commands on
  // Windows; forward them to the renderer's in-app history navigation.
  win.on('app-command', (event, command) => {
    if (command === 'browser-backward') {
      if (event && event.preventDefault) event.preventDefault();
      emitToRenderer('nav:back', { source: 'app-command' });
    } else if (command === 'browser-forward') {
      if (event && event.preventDefault) event.preventDefault();
      emitToRenderer('nav:forward', { source: 'app-command' });
    }
  });
  const rememberBounds = () => {
    if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (win.isDestroyed()) return;
      const b = win.getNormalBounds();
      settings.windowBounds = {
        width: b.width,
        height: b.height,
        x: b.x,
        y: b.y,
        maximized: win.isMaximized(),
      };
      persistSettings();
    }, 400);
  };
  win.on('resize', rememberBounds);
  win.on('move', rememberBounds);
  win.on('maximize', rememberBounds);
  win.on('unmaximize', rememberBounds);
  win.on('close', () => {
    if (saveTimer) clearTimeout(saveTimer);
    if (!win.isDestroyed()) {
      const b = win.getMaximized() ? win.getNormalBounds() : win.getBounds();
      settings.windowBounds = { ...b, maximized: win.isMaximized() };
      persistSettings();
    }
  });

  win.once('ready-to-show', () => {
    win.show();
  });

  // External links always open in the system browser; the app window never navigates away.
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafe(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    const allowed = isDev ? url.startsWith(DEV_URL) : url.startsWith('file://');
    if (!allowed) {
      event.preventDefault();
      openExternalSafe(url);
    }
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    if (details && details.reason && details.reason !== 'clean-exit' && !win.isDestroyed()) {
      let en = false;
      try {
        if (settings.language === 'en-US') en = true;
        else if (settings.language === 'auto') en = !/^zh/i.test(app.getLocale() || 'zh-CN');
      } catch { en = false; }
      dialog.showMessageBox(win, {
        type: 'error',
        title: 'GitHarbor',
        message: en ? 'The interface process exited unexpectedly' : '界面进程意外退出',
        detail: en
          ? `Reason: ${details.reason}. Click "OK" to reload the interface.`
          : `原因：${details.reason}。点击「确定」重新载荷界面。`,
        buttons: en ? ['Reload', 'Quit'] : ['重新加载', '退出'],
        defaultId: 0,
        cancelId: 1,
      }).then(({ response }) => {
        if (response === 0 && !win.isDestroyed()) win.reload();
        else app.quit();
      }).catch(() => {});
    }
  });
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  if (isDev) {
    win.loadURL(DEV_URL);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
  return win;
}

function openExternalSafe(rawUrl) {
  try {
    const url = new URL(String(rawUrl));
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    if (url.protocol === 'http:' && !/^localhost|^127\.0\.0\.1/.test(url.hostname)) return false;
    shell.openExternal(url.href).catch(() => {});
    return true;
  } catch {
    return false;
  }
}

// ----------------------------------------------------------------------- IPC
function ok(payload) {
  return { ok: true, ...payload };
}
function fail(err) {
  if (err && err.ghError) return { ok: false, error: err.ghError, cancelled: err.ghError.code === 'CANCELLED' || undefined };
  if (err && err.code === 'CANCELLED') return { ok: false, cancelled: true };
  const built = require('./lib/errors.cjs').buildError({ code: 'UNKNOWN', detailOverride: String((err && err.message) || err || '') });
  return { ok: false, error: built };
}

function registerIpc() {
  // ---- settings
  ipcMain.handle('settings:get', () => ok({ settings: publicSettings() }));

  ipcMain.handle('settings:update', (_e, patch) => {
    try {
      const prevManual = settings.manualRoute;
      const prevRoutes = JSON.stringify(settings.routes);
      settings = sanitizeSettings(patch, settings);
      if (settings.routeMode === 'manual') {
        const enabledIds = settings.routes.filter((r) => r.enabled !== false).map((r) => r.id);
        if (!settings.manualRoute || !enabledIds.includes(settings.manualRoute)) {
          settings.manualRoute = prevManual && enabledIds.includes(prevManual) ? prevManual : (enabledIds[0] || null);
        }
      }
      if (JSON.stringify(settings.routes) !== prevRoutes) {
        // Routes changed: latency history may reference removed routes; keep stats, engine resolves current list dynamically.
      }
      persistSettings();
      emitToRenderer('settings:changed', { settings: publicSettings(), engineConfig: engineConfig() });
      return ok({ settings: publicSettings() });
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('settings:reset', () => {
    const keep = { token: settings.token, windowBounds: settings.windowBounds, bookmarks: settings.bookmarks, recent: settings.recent, downloads: settings.downloads, sidebarCollapsed: settings.sidebarCollapsed, language: settings.language, onboarded: settings.onboarded };
    settings = sanitizeSettings({ ...DEFAULT_SETTINGS, ...keep }, {});
    persistSettings();
    emitToRenderer('settings:changed', { settings: publicSettings(), engineConfig: engineConfig() });
    return ok({ settings: publicSettings() });
  });

  // ---- network
  ipcMain.handle('net:request', async (_e, payload) => {
    try {
      const { requestId, kind, target, options } = payload || {};
      if (!['api', 'raw', 'web'].includes(kind)) {
        return { ok: false, error: require('./lib/errors.cjs').buildError({ code: 'REQUEST_FAILED', messageOverride: '无效的请求类型。', hintOverride: '请返回首页后重试。' }) };
      }
      const t = target || {};
      if (kind === 'api' && (typeof t.path !== 'string' || !t.path.startsWith('/'))) {
        return { ok: false, error: require('./lib/errors.cjs').buildError({ code: 'REQUEST_FAILED', messageOverride: '无效的 API 路径。', hintOverride: '请返回首页后重试。' }) };
      }
      if ((kind === 'raw' || kind === 'web') && (!routesLib.parseRepoParam(`${t.owner}/${t.repo}`))) {
        return { ok: false, error: require('./lib/errors.cjs').buildError({ code: 'REQUEST_FAILED', messageOverride: '无效的仓库名称。', hintOverride: '仓库名应形如 owner/repo。' }) };
      }
      if (kind === 'raw' && !t.ref) {
        return { ok: false, error: require('./lib/errors.cjs').buildError({ code: 'REQUEST_FAILED', messageOverride: '缺少分支或提交信息。', hintOverride: '请刷新仓库后重试。' }) };
      }
      const opts = {};
      if (options && typeof options === 'object') {
        if (options.fresh === true) opts.fresh = true;
        if (options.background === false) opts.background = false;
        if (options.sequential === true) opts.sequential = true;
        if (options.race === true) opts.race = true;
        if (Number.isFinite(options.timeoutMs)) opts.timeoutMs = Math.min(20000, Math.max(1500, options.timeoutMs));
        if (options.ttlMs === 0) opts.ttlMs = 0;
        if (options.refType === 'sha') opts.refType = 'sha';
        if (options.private === true) opts.private = true;
      }
      const result = await engine.request(requestId, kind, t, opts);
      if (result.ok && result.meta && result.meta.kind === 'api' && !result.fromCache) {
        const key = routesLib.cacheKeyFor('api', t);
        persistApiSnapshot(key, result.meta, result.dataBase64);
      }
      return { ok: true, ...result };
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('net:cancel', (_e, requestId) => ok({ cancelled: engine.cancel(String(requestId || '')) }));

  ipcMain.handle('net:avatar', async (_e, payload) => {
    try {
      const { id, login } = payload || {};
      const res = await engine.getAvatar(Number(id) || 0, login ? String(login).slice(0, 60) : null);
      return ok(res);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('net:health', async () => {
    try {
      const routes = engine.benchmark();
      const results = await routes;
      return ok({ results, status: engine.snapshotStatus() });
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('net:status', () => ok({ status: engine.snapshotStatus() }));

  ipcMain.handle('net:cache-info', () => ok({ entries: engine._internals.cache.size, hydrated: hydrateCount }));

  // ---- links / clipboard / external
  ipcMain.handle('app:openExternal', (_e, url) => {
    const opened = openExternalSafe(url);
    return ok({ opened });
  });

  ipcMain.handle('app:copyText', (_e, text) => {
    try {
      clipboard.writeText(String(text ?? '').slice(0, 20000));
      return ok({ copied: true });
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('app:readClipboard', () => {
    try {
      return ok({ text: String(clipboard.readText() || '').slice(0, 2000) });
    } catch {
      return ok({ text: '' });
    }
  });

  ipcMain.handle('app:info', () => ok({
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    platform: process.platform,
    isPortable: Boolean(portableDir),
    userData: userDataDir,
    downloadsDir: getDownloadsDir(),
    cacheEntries: engine._internals.cache.size,
    defaultDownloadsPath: app.getPath('downloads'),
  }));

  ipcMain.handle('app:openDataFolder', () => {
    try {
      fs.mkdirSync(userDataDir, { recursive: true });
      shell.openPath(userDataDir);
      return ok({});
    } catch (err) {
      return fail(err);
    }
  });

  // ---- window controls
  ipcMain.handle('window:minimize', () => {
    if (mainWindow) mainWindow.minimize();
    return ok({});
  });
  ipcMain.handle('window:toggleMaximize', () => {
    if (!mainWindow) return ok({ maximized: false });
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
    return ok({ maximized: mainWindow.isMaximized() });
  });
  ipcMain.handle('window:isMaximized', () => ok({ maximized: Boolean(mainWindow && mainWindow.isMaximized()) }));
  ipcMain.handle('window:close', () => {
    if (mainWindow) mainWindow.close();
    return ok({});
  });

  // ---- downloads
  ipcMain.handle('download:start', async (_e, payload) => {
    const { owner, repo, tag, file, size } = payload || {};
    const requestId = String((payload && payload.requestId) || crypto.randomUUID());
    try {
      const parsed = routesLib.parseRepoParam(`${owner}/${repo}`);
      if (!parsed || !tag || !file || /[\\/:*?"<>|]/.test(tag) || file.includes('..') || /[\\/]/.test(file)) {
        const e = require('./lib/errors.cjs').buildError({ code: 'REQUEST_FAILED', messageOverride: '下载参数无效。', hintOverride: '请返回版本发布页后重新点击下载。' });
        return { ok: false, error: e };
      }
      // Filename comes from GitHub's asset metadata; strip all path separators defensively.
      const safeFile = String(file).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/^\.+/, '_').slice(0, 180) || 'download.bin';
      const destDir = getDownloadsDir();
      fs.mkdirSync(destDir, { recursive: true });
      let destPath = path.join(destDir, safeFile);
      if (fs.existsSync(destPath)) {
        const ext = path.extname(safeFile);
        const stem = safeFile.slice(0, safeFile.length - ext.length);
        destPath = path.join(destDir, `${stem} (${Date.now().toString().slice(-6)})${ext}`);
      }
      const controller = { canceled: false, destPath };
      dlActive.set(requestId, controller);
      try {
        const result = await engine.download({
          owner: parsed.owner,
          repo: parsed.repo,
          tag: String(tag),
          file: String(file),
          destPath,
          requestId,
          onProgress: (p) => emitToRenderer('download:progress', { requestId, file: safeFile, ...p }),
        });
        dlCounter += 1;
        const record = {
          id: `${Date.now()}-${dlCounter}`,
          file: safeFile,
          repo: `${parsed.owner}/${parsed.repo}`,
          tag: String(tag),
          size: result.size || Number(size) || 0,
          path: result.path,
          ts: Date.now(),
        };
        dlHistory = [record, ...dlHistory.filter((d) => d.path !== record.path)].slice(0, MAX_DL_HISTORY);
        cacheStore.setMany({ history: dlHistory });
        emitToRenderer('download:done', { requestId, record, routeName: result.routeName });
        return ok({ record, routeName: result.routeName });
      } finally {
        dlActive.delete(requestId);
      }
    } catch (err) {
      const isCancel = err && err.ghError && /下载已取消/.test(err.ghError.message || '');
      emitToRenderer('download:failed', { requestId, file: String(file || ''), error: err && err.ghError ? err.ghError : null, cancelled: isCancel });
      return fail(err);
    }
  });

  ipcMain.handle('download:cancel', (_e, requestId) => {
    engine.cancel(String(requestId || ''));
    return ok({});
  });

  ipcMain.handle('download:history', () => ok({ items: downloadItems() }));

  ipcMain.handle('download:remove', async (_e, payload) => {
    try {
      const id = String((payload && payload.id) || '');
      const deleteFile = Boolean(payload && payload.deleteFile);
      const record = dlHistory.find((d) => d.id === id);
      if (!record) return ok({ removed: false, deletedFile: false, fileMissing: false, items: downloadItems() });
      if (deleteFile && record.path) {
        try {
          await fs.promises.unlink(record.path);
        } catch (err) {
          if (!err || err.code !== 'ENOENT') {
            const e = require('./lib/errors.cjs').buildError({
              code: 'REQUEST_FAILED',
              messageOverride: '无法删除本地文件。',
              hintOverride: '文件可能正被其他程序占用，请关闭后重试；也可以先只移除下载记录。',
            });
            return { ok: false, error: e, items: downloadItems() };
          }
        }
      }
      dlHistory = dlHistory.filter((d) => d.id !== id);
      cacheStore.setMany({ history: dlHistory });
      return ok({ removed: true, deletedFile: Boolean(deleteFile), fileMissing: false, items: downloadItems() });
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('download:clearHistory', async (_e, payload) => {
    try {
      const deleteFiles = Boolean(payload && payload.deleteFiles);
      let deletedFiles = 0;
      if (deleteFiles) {
        // Only paths recorded by this app are ever touched; unlink each one and
        // ignore files the user already moved or removed outside GitHarbor.
        for (const d of dlHistory) {
          if (!d || !d.path) continue;
          try {
            await fs.promises.unlink(d.path);
            deletedFiles += 1;
          } catch { /* already missing or locked: still clear the record */ }
        }
      }
      dlHistory = [];
      cacheStore.setMany({ history: [] });
      return ok({ items: [], deletedFiles });
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('download:openFolder', async () => {
    try {
      const dir = getDownloadsDir();
      fs.mkdirSync(dir, { recursive: true });
      const errMsg = await shell.openPath(dir);
      return ok({ opened: !errMsg, error: errMsg || null });
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('shell:showInFolder', (_e, filePath) => {
    try {
      if (typeof filePath === 'string' && filePath && fs.existsSync(filePath)) {
        shell.showItemInFolder(filePath);
        return ok({ shown: true });
      }
      return ok({ shown: false });
    } catch {
      return ok({ shown: false });
    }
  });

  ipcMain.handle('shell:openPath', async (_e, filePath) => {
    try {
      if (typeof filePath === 'string' && filePath && fs.existsSync(filePath)) {
        const errMsg = await shell.openPath(filePath);
        return ok({ opened: !errMsg, error: errMsg || null });
      }
      return ok({ opened: false, error: 'file-missing' });
    } catch {
      return ok({ opened: false, error: 'open-failed' });
    }
  });
}

function getDownloadsDir() {
  // Optional override for automated tests and advanced deployments.
  if (process.env.GITHARBOR_DOWNLOADS_DIR) return path.resolve(process.env.GITHARBOR_DOWNLOADS_DIR);
  // Default: the OS "Downloads/GitHarbor" folder.
  const base = app.getPath('downloads') || app.getPath('documents');
  return path.join(base, 'GitHarbor');
}

// ------------------------------------------------------------------ lifecycle
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    try {
      const hydrated = hydrateDiskCache();
      hydrateCount = hydrated;
    } catch { /* cache hydration is optional */ }
    Menu.setApplicationMenu(null);
    registerIpc();
    createWindow();
    // Pre-warm network routes right after the window appears: probes populate
    // latency history so the first real query picks the fastest path.
    setTimeout(() => {
      engine.benchmark().catch(() => {});
    }, 900);
  }).catch((err) => {
    dialog.showErrorBox(settings.language === 'en-US' ? 'GitHarbor failed to start' : 'GitHarbor 启动失败', String((err && err.stack) || err));
    app.quit();
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('before-quit', () => {
    try {
      persistSettings();
      if (apiDiskDirty) {
        fs.mkdirSync(path.dirname(apiDiskCachePath), { recursive: true });
        fs.writeFileSync(apiDiskCachePath, JSON.stringify(apiDiskCache), 'utf8');
      }
    } catch { /* ignore */ }
  });
}

let hydrateCount = 0;

// Surface unhandled errors without silently dying.
process.on('uncaughtException', (err) => {
  console.error('[GitHarbor] uncaughtException:', err);
});
process.on('unhandledRejection', (err) => {
  console.error('[GitHarbor] unhandledRejection:', err);
});
