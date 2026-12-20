const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bv', {
  state: () => ipcRenderer.invoke('state'),
  setActive: (f) => ipcRenderer.invoke('set-active', f),
  setDefault: () => ipcRenderer.invoke('set-default'),
  addFromDownloads: (f) => ipcRenderer.invoke('add-from-downloads', f),
  dismissDownload: (f) => ipcRenderer.invoke('dismiss-download', f),
  importDialog: () => ipcRenderer.invoke('import-dialog'),
  fit: (f) => ipcRenderer.invoke('fit', f),
  remove: (f) => ipcRenderer.invoke('remove', f),
  openFolder: () => ipcRenderer.invoke('open-folder'),
  setMuted: (m) => ipcRenderer.invoke('set-muted', m),
  toggleFullscreen: () => ipcRenderer.invoke('toggle-fullscreen'),
  quit: () => ipcRenderer.invoke('quit'),
  browseList: (force) => ipcRenderer.invoke('browse-list', force),
  browseDownload: (post) => ipcRenderer.invoke('browse-download', post),
  openExternal: (u) => ipcRenderer.invoke('open-external', u),
  version: () => ipcRenderer.invoke('app-version'),
  checkUpdate: () => ipcRenderer.invoke('update-check'),
  installUpdate: () => ipcRenderer.invoke('update-install'),
  onUpdate: (cb) => ipcRenderer.on('update', (_e, u) => cb(u)),
  onProgress: (cb) => ipcRenderer.on('progress', (_e, p) => cb(p)),
});
