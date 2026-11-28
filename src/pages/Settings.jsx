import React from 'react';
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
        <div className="card">
          <div className="card-title">Window</div>
          <div className="hint">Closing the window keeps System Optimizer running in the tray. To quit, right-click the tray icon and choose Quit. Version and developer details are on the About page.</div>
        </div>
      </div>
    </>
  );
}
