import React, { useEffect, useState } from 'react';
import { Icon } from '../components';
import { api } from '../lib';
import { DEVELOPER } from '../about.config';

export default function About() {
  const [info, setInfo] = useState(null);
  useEffect(() => { api.appInfo().then(setInfo).catch(() => {}); }, []);
  const initials = DEVELOPER.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const copyDetails = () => {
    if (!info) return;
    navigator.clipboard.writeText(
      `${info.name} ${info.version}\nWindows ${info.os}\nElectron ${info.electron} · Chromium ${info.chrome} · Node ${info.node}`,
    );
  };

  return (
    <>
      <div className="page-head"><div><h1>About</h1></div></div>
      <div className="grid" style={{ maxWidth: 760 }}>
        <div className="card about-hero">
          <div className="about-mark"><Icon name="performance" size={40} stroke={2.2} style={{ color: '#fff' }} /></div>
          <h2>{info?.name || 'System Optimizer'}</h2>
          <div className="row-gap" style={{ justifyContent: 'center' }}>
            <span className="pill accent">Version {info?.version || '…'}</span>
            <span className="pill neutral">Windows {info?.os?.split(' ').pop() || ''}</span>
          </div>
          <p>Maps your PC's hardware, monitors CPU, memory, disk, network and GPU live, and suggests optimizations you can apply and undo with one click.</p>
        </div>

        <div className="card">
          <div className="card-title">Developer</div>
          <div className="about-dev">
            <div className="about-avatar" aria-hidden="true">{initials}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="about-dev-name">{DEVELOPER.name}</div>
              <div className="hint">Designed and developed by {DEVELOPER.name}</div>
            </div>
            <div className="row-gap">
              <button className="btn" onClick={() => api.openExternal(DEVELOPER.linkedin)} title={DEVELOPER.linkedin}>
                <Icon name="person" size={14} /> LinkedIn
              </button>
              {DEVELOPER.github
                ? <button className="btn" onClick={() => api.openExternal(DEVELOPER.github)} title={DEVELOPER.github}><Icon name="code" size={14} /> GitHub</button>
                : <button className="btn" disabled title="Coming soon"><Icon name="code" size={14} /> GitHub · soon</button>}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-title">Version details <span className="right"><button className="btn ghost sm" onClick={copyDetails}>Copy</button></span></div>
          <dl className="kv">
            <dt>Version</dt><dd>{info?.version}{info && !info.packaged ? ' (development build)' : ''}</dd>
            <dt>Windows</dt><dd>{info?.os}</dd>
            <dt>Electron</dt><dd>{info?.electron}</dd>
            <dt>Chromium</dt><dd>{info?.chrome}</dd>
            <dt>Node.js</dt><dd>{info?.node}</dd>
            <dt>Settings & history</dt><dd><button className="btn sm" onClick={() => api.openDataFolder()}><Icon name="folder" size={12} /> Open folder</button></dd>
          </dl>
        </div>

        <div className="card">
          <div className="card-title">Built with</div>
          <div className="hint">Electron, React and systeminformation, plus Windows performance counters and PowerShell. All data stays on this PC. The only network request is the optional update check against GitHub, which is off unless you turn it on in Settings.</div>
          <div className="hint" style={{ marginTop: 8 }}>Developed with Claude Code as an AI pair programmer.</div>
        </div>

        <div className="hint" style={{ textAlign: 'center', padding: '6px 0 12px' }}>{info?.copyright || `Copyright © 2026 ${DEVELOPER.name}`}. All rights reserved.</div>
      </div>
    </>
  );
}
