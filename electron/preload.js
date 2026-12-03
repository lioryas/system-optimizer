const { contextBridge, ipcRenderer } = require('electron');

const call = async (ch, ...args) => {
  const r = await ipcRenderer.invoke(ch, ...args);
  if (!r.ok) throw new Error(r.error);
  return r.data;
};
const on = (ch) => (fn) => {
  const h = (_e, d) => fn(d);
  ipcRenderer.on(ch, h);
  return () => ipcRenderer.removeListener(ch, h);
};

contextBridge.exposeInMainWorld('api', {
  snapshot: () => call('snapshot'),
  processes: () => call('processes'),
  appUsage: () => call('appUsage'),
  specs: (force) => call('specs', force),
  services: (force) => call('services', force),
  startup: (force) => call('startup', force),
  powerPlans: (force) => call('powerPlans', force),
  suggestions: () => call('suggestions'),
  execute: (action, meta) => call('execute', action, meta),
  undo: (id) => call('undo', id),
  history: () => call('history'),
  dismiss: (id) => call('dismiss', id),
  resetDismissed: () => call('resetDismissed'),
  isElevated: () => call('isElevated'),
  icons: (paths) => call('icons', paths),
  appInfo: () => call('appInfo'),
  openExternal: (url) => call('openExternal', url),
  openDataFolder: () => call('openDataFolder'),
  setTheme: (m) => call('setTheme', m),
  revealPath: (p) => call('revealPath', p),
  searchOnline: (q) => call('searchOnline', q),
  restartAsAdmin: () => call('restartAsAdmin'),
  updateInfo: () => call('updateInfo'),
  updateSetAuto: (on) => call('updateSetAuto', on),
  updateCheck: () => call('updateCheck'),
  updateDownload: () => call('updateDownload'),
  updateInstall: () => call('updateInstall'),
  onUpdate: on('update'),
  onLive: on('live'),
  onProcesses: on('processes'),
});
