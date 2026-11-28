// Dev-only: SYSOPT_SNAP=<dir> electron .  → screenshots every page in light and
// dark mode into <dir>, then quits. Used to verify the UI without clicking.
const fs = require('fs');
const path = require('path');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async function snap(win, app, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const js = (code) => win.webContents.executeJavaScript(code, true);
  await wait(9000);
  const pages = (process.env.SYSOPT_PAGES || 'Overview,Performance,Processes,Startup & Services,System,Optimize,Settings').split(',');
  for (const theme of (process.env.SYSOPT_THEMES || 'light,dark').split(',')) {
    await js(`localStorage.setItem('theme','${theme}'); location.reload()`);
    await wait(7000);
    for (const p of pages) {
      await js(`[...document.querySelectorAll('.nav button')].find(b => b.textContent.trim().startsWith(${JSON.stringify(p)}))?.click()`);
      await wait(p === 'System' || p === 'Optimize' || p === 'Startup & Services' ? 6000 : 2500);
      const img = await win.webContents.capturePage();
      fs.writeFileSync(path.join(dir, `${theme}-${p.replace(/\W+/g, '_')}.png`), img.toPNG());
      const errs = await js(`document.body.innerText.slice(0, 0)`);
    }
  }
  app.isQuitting = true;
  app.quit();
};
