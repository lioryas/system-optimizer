const { app, BrowserWindow, ipcMain, nativeTheme, shell, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const si = require('systeminformation');
const { PSWorker, isElevated, runJson } = require('./ps');
const { Metrics } = require('./metrics');
const { collectSpecs } = require('./specs');
const { Optimizer } = require('./optimizer');
const { getIcons } = require('./icons');
const { Updater } = require('./updater');

const DEV = !!process.env.VITE_DEV;
// Screenshot mode uses its own profile so it can run beside a normal instance.
if (process.env.SYSOPT_SNAP) app.setPath('userData', path.join(process.env.SYSOPT_SNAP, 'profile'));
if (!app.requestSingleInstanceLock()) { app.quit(); }

let win, tray, worker, metrics, optimizer, updater, specsCache = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1320, height: 860, minWidth: 980, minHeight: 640,
    title: 'System Optimizer',
    backgroundColor: '#00000000',
    backgroundMaterial: 'mica',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: nativeTheme.shouldUseDarkColors ? '#ffffff' : '#1d1d1f', height: 44 },
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.once('ready-to-show', () => {
    win.show();
    if (process.env.SYSOPT_SNAP) require('./snap')(win, app, process.env.SYSOPT_SNAP);
  });
  win.webContents.on('console-message', (e) => { if (process.env.SYSOPT_SNAP && (e.level === 'error' || e.level === 'warning')) console.log('[renderer]', e.message); });
  if (DEV) win.loadURL('http://localhost:5173');
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('http://localhost:5173') && !url.startsWith('file://')) e.preventDefault(); });
}

function syncTitleBar() {
  if (!win || win.isDestroyed()) return;
  try { win.setTitleBarOverlay({ color: '#00000000', symbolColor: nativeTheme.shouldUseDarkColors ? '#ffffff' : '#1d1d1f', height: 44 }); } catch {}
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip('System Optimizer');
  const update = () => {
    const l = metrics.latest;
    if (l) tray.setToolTip(`System Optimizer\nCPU ${l.cpu.toFixed(0)}%  ·  Memory ${((100 * l.mem.used) / l.mem.total).toFixed(0)}%`);
  };
  setInterval(update, 2000);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open System Optimizer', click: () => { win.show(); win.focus(); } },
    { type: 'separator' },
    { label: 'Quit', click: () => { app.isQuitting = true; app.quit(); } },
  ]));
  tray.on('click', () => { win.show(); win.focus(); });
}

// Wrap IPC handlers so the renderer always gets {ok, data|error}.
function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, ...args) => {
    try { return { ok: true, data: await fn(...args) }; }
    catch (err) { return { ok: false, error: String(err && err.message || err) }; }
  });
}

app.whenReady().then(async () => {
  worker = new PSWorker();
  metrics = new Metrics(worker);
  metrics.start();
  optimizer = new Optimizer({ metrics, dataDir: app.getPath('userData') });
  updater = new Updater({ app, send: (info) => { if (win && !win.isDestroyed()) win.webContents.send('update', info); } });

  handle('snapshot', () => metrics.snapshot());
  handle('processes', () => metrics.processes);
  handle('appUsage', () => metrics.getAppUsage());
  handle('specs', async (force) => { if (!specsCache || force) specsCache = await collectSpecs(); return specsCache; });
  handle('services', (force) => optimizer.services(force));
  handle('startup', (force) => optimizer.startup(force));
  handle('powerPlans', (force) => optimizer.powerPlans(force));
  handle('suggestions', () => optimizer.suggestions());
  handle('execute', (action, meta) => optimizer.execute(action, meta));
  handle('undo', (id) => optimizer.undo(id));
  handle('history', () => optimizer.history);
  handle('dismiss', (id) => optimizer.dismiss(id));
  handle('resetDismissed', () => optimizer.resetDismissed());
  handle('isElevated', () => isElevated());
  handle('icons', (paths) => getIcons(paths));
  handle('setTheme', (mode) => { nativeTheme.themeSource = ['light', 'dark', 'system'].includes(mode) ? mode : 'system'; syncTitleBar(); return nativeTheme.shouldUseDarkColors; });
  handle('revealPath', (p) => { if (typeof p === 'string' && p) shell.showItemInFolder(p); });
  handle('appInfo', () => {
    const pkg = require('../package.json');
    return {
      name: pkg.productName || app.getName(), version: app.getVersion(), description: pkg.description,
      author: typeof pkg.author === 'object' ? pkg.author.name : pkg.author,
      copyright: pkg.build?.copyright, packaged: app.isPackaged,
      electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node,
      os: `${process.getSystemVersion()} ${process.arch}`, dataDir: app.getPath('userData'),
    };
  });
  // Only the developer's profile sites may be opened from the About page.
  handle('openExternal', (url) => {
    if (typeof url === 'string' && /^https:\/\/(www\.)?(linkedin\.com|github\.com)\//i.test(url)) return shell.openExternal(url);
    throw new Error('Link not allowed');
  });
  handle('updateInfo', () => updater.info());
  handle('updateSetAuto', (on) => updater.setAuto(on));
  handle('updateCheck', () => updater.check());
  handle('updateDownload', () => updater.download());
  handle('updateInstall', () => updater.install());
  handle('openDataFolder', () => shell.openPath(app.getPath('userData')));
  handle('searchOnline', (q) => { if (typeof q === 'string' && q.length < 200) shell.openExternal('https://www.bing.com/search?q=' + encodeURIComponent(q + ' process')); });
  handle('restartAsAdmin', async () => {
    const exe = process.execPath;
    const args = process.argv.slice(1);
    await runJson(`Start-Process -FilePath $A.exe -ArgumentList $A.args -Verb RunAs -WorkingDirectory $A.cwd`, { exe, args: args.length ? args : [' '], cwd: process.cwd() });
    app.isQuitting = true;
    app.quit();
  });

  nativeTheme.on('updated', syncTitleBar);
  createWindow();
  createTray();
  updater.start();

  // Push live metrics to the renderer instead of polling.
  metrics.onUpdate((kind) => {
    if (!win || win.isDestroyed() || !win.isVisible()) return;
    if (kind === 'live') win.webContents.send('live', { live: metrics.latest, history: metrics.history, perCoreHistory: metrics.perCoreHistory });
    else if (kind === 'processes') win.webContents.send('processes', metrics.processes);
  });

  // Close to tray, like Task Manager's "hide when minimized".
  win.on('close', (e) => { if (!app.isQuitting) { e.preventDefault(); win.hide(); } });
});

app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });
app.on('before-quit', () => { app.isQuitting = true; metrics && metrics.stop(); worker && worker.close(); try { si.powerShellRelease && si.powerShellRelease(); } catch {} });
app.on('window-all-closed', () => {});
