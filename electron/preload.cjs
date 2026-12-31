'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * Minimal, explicit bridge between the sandboxed renderer and the main process.
 * The renderer never gets Node/Electron primitives, only this typed API.
 */
const api = {
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    update: (patch) => ipcRenderer.invoke('settings:update', patch),
    reset: () => ipcRenderer.invoke('settings:reset'),
  },
  net: {
    request: (payload) => ipcRenderer.invoke('net:request', payload),
    cancel: (requestId) => ipcRenderer.invoke('net:cancel', requestId),
    avatar: (payload) => ipcRenderer.invoke('net:avatar', payload),
    health: () => ipcRenderer.invoke('net:health'),
    status: () => ipcRenderer.invoke('net:status'),
    cacheInfo: () => ipcRenderer.invoke('net:cache-info'),
  },
  app: {
    openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),
    copyText: (text) => ipcRenderer.invoke('app:copyText', text),
    readClipboard: () => ipcRenderer.invoke('app:readClipboard'),
    info: () => ipcRenderer.invoke('app:info'),
    openDataFolder: () => ipcRenderer.invoke('app:openDataFolder'),
  },
  win: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('window:toggleMaximize'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
    close: () => ipcRenderer.invoke('window:close'),
  },
  downloads: {
    start: (payload) => ipcRenderer.invoke('download:start', payload),
    cancel: (requestId) => ipcRenderer.invoke('download:cancel', requestId),
    history: () => ipcRenderer.invoke('download:history'),
    remove: (payload) => ipcRenderer.invoke('download:remove', payload),
    clearHistory: (payload) => ipcRenderer.invoke('download:clearHistory', payload),
    openFolder: () => ipcRenderer.invoke('download:openFolder'),
    showInFolder: (filePath) => ipcRenderer.invoke('shell:showInFolder', filePath),
    openPath: (filePath) => ipcRenderer.invoke('shell:openPath', filePath),
  },
  events: {
    on: (channel, listener) => {
      const allowed = new Set([
        'route:status', 'quota', 'cache:updated', 'settings:changed',
        'download:progress', 'download:done', 'download:failed',
        'nav:back', 'nav:forward',
      ]);
      if (!allowed.has(channel) || typeof listener !== 'function') return () => {};
      const wrapped = (_event, payload) => listener(payload);
      ipcRenderer.on(channel, wrapped);
      return () => ipcRenderer.removeListener(channel, wrapped);
    },
  },
};

contextBridge.exposeInMainWorld('gh', api);
