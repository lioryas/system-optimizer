// Opt-in updates from GitHub Releases (see docs/decisions/0007-opt-in-auto-update.md).
// Nothing is checked unless the user turns automatic checks on, or clicks "Check now".
// Downloads start only when the user clicks Download; installing happens on restart.
const fs = require('fs');
const path = require('path');

const SIX_HOURS = 6 * 60 * 60 * 1000;

class Updater {
  constructor({ app, send }) {
    this.app = app;
    this.send = send;
    this.file = path.join(app.getPath('userData'), 'settings.json');
    this.settings = this.load();
    this.state = { status: 'idle', available: null, percent: 0, error: null, lastChecked: this.settings.lastChecked || null };
    this.timer = null;
    this.au = null;

    // Only an installed build can update itself; a dev run has no installer to replace.
    // SYSOPT_UPDATE_URL points an installed build at a test feed (generic provider).
    this.supported = app.isPackaged || !!process.env.SYSOPT_UPDATE_URL;
    if (!this.supported) { this.state.status = 'unsupported'; return; }

    const { autoUpdater } = require('electron-updater');
    this.au = autoUpdater;
    autoUpdater.autoDownload = false;
    // A test feed never installs on quit, so a test run can't replace the real app.
    autoUpdater.autoInstallOnAppQuit = !process.env.SYSOPT_UPDATE_URL;
    autoUpdater.allowPrerelease = false;
    autoUpdater.logger = null;
    if (process.env.SYSOPT_UPDATE_URL) {
      autoUpdater.forceDevUpdateConfig = !app.isPackaged;
      autoUpdater.setFeedURL({ provider: 'generic', url: process.env.SYSOPT_UPDATE_URL });
    }
    autoUpdater.on('checking-for-update', () => this.set({ status: 'checking', error: null }));
    autoUpdater.on('update-available', (i) => this.set({ status: 'available', available: { version: i.version, date: i.releaseDate } }));
    autoUpdater.on('update-not-available', () => this.set({ status: 'current', available: null }));
    autoUpdater.on('download-progress', (p) => this.set({ status: 'downloading', percent: Math.round(p.percent || 0) }));
    autoUpdater.on('update-downloaded', (i) => this.set({ status: 'ready', percent: 100, available: { version: i.version, date: i.releaseDate } }));
    autoUpdater.on('error', (e) => this.set({ status: 'error', error: friendly(e) }));
  }

  load() {
    try { return { autoUpdate: false, ...JSON.parse(fs.readFileSync(this.file, 'utf8')) }; }
    catch { return { autoUpdate: false }; }
  }
  save() {
    try { fs.writeFileSync(this.file, JSON.stringify(this.settings, null, 2)); } catch {}
  }
  set(patch) {
    Object.assign(this.state, patch);
    this.send(this.info());
  }
  info() {
    return { ...this.state, auto: !!this.settings.autoUpdate, supported: this.supported, current: this.app.getVersion() };
  }

  start() {
    clearInterval(this.timer);
    this.timer = null;
    if (!this.supported || !this.settings.autoUpdate) return;
    setTimeout(() => this.check().catch(() => {}), 15000);
    this.timer = setInterval(() => this.check().catch(() => {}), SIX_HOURS);
  }

  setAuto(on) {
    this.settings.autoUpdate = !!on;
    this.save();
    this.start();
    if (on && this.supported) this.check().catch(() => {});
    return this.info();
  }

  async check() {
    if (!this.supported) throw new Error('Updates work only in the installed app.');
    if (['checking', 'downloading', 'ready'].includes(this.state.status)) return this.info();
    this.settings.lastChecked = Date.now();
    this.state.lastChecked = this.settings.lastChecked;
    this.save();
    try { await this.au.checkForUpdates(); }
    catch (e) { this.set({ status: 'error', error: friendly(e) }); }
    return this.info();
  }

  async download() {
    if (this.state.status !== 'available') throw new Error('No update to download.');
    this.set({ status: 'downloading', percent: 0 });
    try { await this.au.downloadUpdate(); }
    catch (e) { this.set({ status: 'error', error: friendly(e) }); }
    return this.info();
  }

  install() {
    if (this.state.status !== 'ready') throw new Error('The update has not finished downloading.');
    this.app.isQuitting = true;
    // Silent install, then relaunch the updated app.
    setImmediate(() => this.au.quitAndInstall(true, true));
  }
}

function friendly(e) {
  const m = String((e && e.message) || e || '');
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::ERR/i.test(m)) return 'Could not reach GitHub. Check the internet connection.';
  if (/404|latest\.yml/i.test(m)) return 'No update information found for this version.';
  return m.split('\n')[0].slice(0, 200);
}

module.exports = { Updater };
