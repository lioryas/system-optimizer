// Real app icons, read from the files on this PC: no internet, no icon pack.
// - Classic apps (.exe/.lnk): Windows extracts the icon embedded in the file.
// - Store apps (under \WindowsApps\): the logo PNG declared in AppxManifest.xml.
const { app, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const cache = new Map(); // path -> data URL | null

function storeAppLogo(exePath) {
  const m = exePath.match(/^(.*\\WindowsApps\\[^\\]+)\\/i);
  if (!m) return null;
  const pkg = m[1];
  let manifest;
  try { manifest = fs.readFileSync(path.join(pkg, 'AppxManifest.xml'), 'utf8'); } catch { return null; }
  const logo = (manifest.match(/Square44x44Logo="([^"]+)"/i) || manifest.match(/<Logo>([^<]+)<\/Logo>/i) || [])[1];
  if (!logo) return null;
  const dir = path.join(pkg, path.dirname(logo));
  const stem = path.basename(logo, path.extname(logo)).toLowerCase();
  let files;
  try { files = fs.readdirSync(dir).filter((f) => f.toLowerCase().startsWith(stem) && f.toLowerCase().endsWith('.png')); } catch { return null; }
  if (!files.length) return null;
  // Prefer an unplated 32px asset, then any 32/48px, then scale-200, then anything.
  const rank = (f) => {
    const l = f.toLowerCase();
    return (l.includes('targetsize-32_altform-unplated') ? 0 : l.includes('targetsize-32') ? 1 : l.includes('targetsize-48') ? 2 : l.includes('scale-200') ? 3 : 4) + (l.includes('contrast') ? 10 : 0);
  };
  files.sort((a, b) => rank(a) - rank(b));
  try { return 'data:image/png;base64,' + fs.readFileSync(path.join(dir, files[0])).toString('base64'); } catch { return null; }
}

async function iconFor(p) {
  if (cache.has(p)) return cache.get(p);
  let url = null;
  try {
    if (/\\WindowsApps\\/i.test(p)) url = storeAppLogo(p);
    // A .lnk shortcut's own icon is a blank page: use the program it points to.
    let target = p;
    if (/\.lnk$/i.test(p)) { try { target = shell.readShortcutLink(p).target || p; } catch {} }
    if (!url && fs.existsSync(target)) {
      const img = await app.getFileIcon(target, { size: 'normal' });
      if (!img.isEmpty()) url = img.toDataURL();
    }
  } catch { url = null; }
  cache.set(p, url);
  return url;
}

async function getIcons(paths) {
  const list = (Array.isArray(paths) ? paths : []).filter((p) => typeof p === 'string' && p.length < 1024).slice(0, 300);
  const out = {};
  await Promise.all(list.map(async (p) => { out[p] = await iconFor(p); }));
  return out;
}

module.exports = { getIcons };
