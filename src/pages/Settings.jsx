import React, { useEffect, useState } from 'react';
import { useStore } from '../store';
import { Icon, Segmented } from '../components';
import { api } from '../lib';

export default function Settings({ theme, setTheme }) {
  const { elevated, toast } = useStore();
  return (
    <>
      <div className="page-head"><div><h1>Settings</h1></div></div>
      <div className="grid" style={{ maxWidth: 720 }}>
        <div className="card">
          <div className="card-title">Appearance</div>
          <div className="row-gap" style={{ justifyContent: 'space-between' }}>
            <div><div>Theme</div><div className="hint">System follows Windows light/dark mode.</div></div>
            <Segmented value={theme} onChange={setTheme} options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
          </div>
        </div>
        <div className="card">
          <div className="card-title"><Icon name="shield" size={15} /> Permissions</div>
          <div className="row-gap" style={{ justifyContent: 'space-between' }}>
            <div>
              <div>{elevated ? 'Running as administrator' : 'Running as a standard user'}</div>
              <div className="hint">{elevated ? 'Admin actions run without extra prompts.' : 'Service and all-users startup changes ask for approval each time. Restart as administrator to approve once per session.'}</div>
            </div>
            {!elevated && <button className="btn" onClick={() => api.restartAsAdmin().catch((e) => toast({ tone: 'bad', title: "Couldn't restart", msg: e.message }))}><Icon name="shield" size={13} /> Restart as administrator</button>}
          </div>
        </div>
        <div className="card">
          <div className="card-title">Optimizer</div>
          <div className="row-gap" style={{ justifyContent: 'space-between' }}>
            <div><div>Dismissed suggestions</div><div className="hint">Bring back suggestions you've hidden.</div></div>
            <button className="btn" onClick={async () => { await api.resetDismissed(); toast({ title: 'Restored', msg: 'Dismissed suggestions will show again.' }); }}>Restore all</button>
          </div>
          <ul className="hint" style={{ margin: '14px 0 0', paddingLeft: 18 }}>
            <li>System, security and VPN agents (Defender, SentinelOne, CrowdStrike, Zscaler and others) are never offered for ending or trimming.</li>
            <li>Services are set to Manual, never Disabled, by suggestions, so Windows can still start them on demand.</li>
            <li>Every applied change is logged in Optimize › History with its undo.</li>
          </ul>
        </div>
        <UpdatesCard toast={toast} />
        <div className="card">
          <div className="card-title">Window</div>
          <div className="hint">Closing the window keeps System Optimizer running in the tray. To quit, right-click the tray icon and choose Quit. Version and developer details are on the About page.</div>
        </div>
      </div>
    </>
  );
}

const when = (t) => (t ? new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'never');

function UpdatesCard({ toast }) {
  const [u, setU] = useState(null);
  useEffect(() => {
    api.updateInfo().then(setU).catch(() => {});
    return api.onUpdate(setU);
  }, []);
  if (!u) return null;
  const run = (fn) => fn().then((r) => r && setU(r)).catch((e) => toast({ tone: 'bad', title: 'Update', msg: e.message }));
  const busy = u.status === 'checking' || u.status === 'downloading';

  let line, pill = null, action = null;
  switch (u.status) {
    case 'unsupported': line = 'Updates work only in the installed app, not in a development run.'; break;
    case 'checking': line = 'Checking GitHub for a newer version…'; break;
    case 'current': line = `You have the latest version (${u.current}).`; pill = <span className="pill good">Up to date</span>; break;
    case 'available':
      line = `Version ${u.available.version} is available. You have ${u.current}.`;
      pill = <span className="pill accent">New version</span>;
      action = <button className="btn primary" onClick={() => run(api.updateDownload)}><Icon name="down" size={13} /> Download</button>;
      break;
    case 'downloading': line = `Downloading version ${u.available?.version || ''}… ${u.percent}%`; break;
    case 'ready':
      line = `Version ${u.available?.version} is ready. It installs when the app restarts (or next time you quit).`;
      pill = <span className="pill good">Ready</span>;
      action = <button className="btn primary" onClick={() => run(api.updateInstall)}><Icon name="refresh" size={13} /> Restart and update</button>;
      break;
    case 'error': line = u.error || 'The update check failed.'; pill = <span className="pill bad">Failed</span>; break;
    default: line = `Version ${u.current}. Last checked: ${when(u.lastChecked)}.`;
  }

  return (
    <div className="card">
      <div className="card-title"><Icon name="refresh" size={15} /> Updates {pill && <span className="right">{pill}</span>}</div>
      <div className="row-gap" style={{ justifyContent: 'space-between' }}>
        <div>
          <div>Check for updates automatically</div>
          <div className="hint">Off by default. When on, the app asks GitHub for a newer release at startup and every 6 hours. Nothing else is sent, and nothing downloads until you click Download.</div>
        </div>
        <Segmented value={u.auto ? 'on' : 'off'} onChange={(v) => run(() => api.updateSetAuto(v === 'on'))} options={[{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }]} />
      </div>
      <div className="row-gap" style={{ justifyContent: 'space-between', marginTop: 14 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div>{line}</div>
          {u.status === 'downloading' && <div className="meter" style={{ marginTop: 8, maxWidth: 320 }}><i style={{ width: `${u.percent}%` }} /></div>}
          {u.status !== 'unsupported' && <div className="hint">Last checked: {when(u.lastChecked)}</div>}
        </div>
        <div className="row-gap">
          {action}
          {u.supported && !['available', 'ready'].includes(u.status) && <button className="btn" disabled={busy} onClick={() => run(api.updateCheck)}><Icon name="refresh" size={13} /> Check now</button>}
        </div>
      </div>
    </div>
  );
}
