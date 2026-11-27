import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '../store';
import { AppIcon, Icon, Menu, Search, Segmented, Spinner } from '../components';
import { api, fmtBytes } from '../lib';

export default function Services({ sub = 'startup', setSub }) {
  return (
    <>
      <div className="page-head">
        <div><h1>Startup & Services</h1><p>What launches with Windows, and every background service.</p></div>
        <div className="spacer" />
        <Segmented value={sub} onChange={setSub} options={[{ value: 'startup', label: 'Startup apps' }, { value: 'services', label: 'Services' }]} />
      </div>
      {sub === 'startup' ? <Startup /> : <ServiceList />}
    </>
  );
}

// The file a startup command launches: a quoted path, a bare path up to .exe, or a .lnk shortcut.
function commandPath(cmd = '') {
  const c = String(cmd).trim();
  const q = c.match(/^"([^"]+)"/);
  if (q) return q[1];
  const exe = c.match(/^(.+?\.exe)\b/i);
  if (exe) return exe[1];
  return /\.lnk$/i.test(c) ? c : null;
}

function useLoader(fn, deps) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const load = async (force) => { try { setData(await fn(force)); setErr(null); } catch (e) { setErr(e.message); } };
  useEffect(() => { load(); }, deps); // eslint-disable-line
  return [data, load, err];
}

function Startup() {
  const { perform, processes, historyVersion } = useStore();
  const [items, reload, err] = useLoader(api.startup, [historyVersion]);
  if (err) return <div className="empty">Couldn't read startup apps: {err}</div>;
  if (!items) return <div className="empty"><Spinner /></div>;

  // RAM of the background copy this entry launched. If the app is open in a
  // window, its RAM is your working session, not startup cost.
  const ramFor = (cmd) => {
    const exe = (String(cmd).match(/([^\\/"]+?)\.exe/i) || [])[1];
    if (!exe) return { ram: 0 };
    const ps = processes.filter((p) => p.name.toLowerCase() === exe.toLowerCase());
    if (ps.some((p) => p.title)) return { open: true };
    return { ram: ps.reduce((a, p) => a + p.mem, 0) };
  };
  const toggle = (s) => perform({
    title: `${s.enabled ? 'Disable' : 'Enable'} ${s.name} at sign-in`, icon: 'startup',
    detail: s.enabled ? `${s.name} won't start automatically next time you sign in. It isn't uninstalled and you can still open it yourself.` : `${s.name} will start automatically when you sign in.`,
    admin: s.scope === 'machine',
    action: { type: 'setStartup', params: { location: s.location, name: s.name, enabled: !s.enabled } },
  }).then((r) => r && reload(true));

  const sorted = [...items].sort((a, b) => Number(b.enabled) - Number(a.enabled) || a.name.localeCompare(b.name));
  return (
    <div className="table-wrap">
      <table className="t">
        <thead><tr><th>Name</th><th>Status</th><th>Scope</th><th className="num">RAM now</th><th>Command</th><th style={{ width: 110 }} /></tr></thead>
        <tbody>
          {sorted.map((s) => {
            const { ram, open } = ramFor(s.command);
            return (
              <tr key={`${s.location}-${s.name}`}>
                <td title={s.name}><div className="name" style={{ maxWidth: 260 }}><AppIcon name={s.name} path={commandPath(s.command)} /><span>{s.name}</span></div></td>
                <td><span className={`pill ${s.enabled ? 'good' : 'neutral'}`}>{s.enabled ? 'Enabled' : 'Disabled'}</span></td>
                <td className="muted">{s.scope === 'machine' ? 'All users' : 'You'}</td>
                <td className="num">{open ? <span className="muted">Open in a window</span> : ram ? fmtBytes(ram) : <span className="muted">Not running</span>}</td>
                <td className="muted" title={s.command} style={{ maxWidth: 0, width: '100%' }}><span className="clip">{s.command}</span></td>
                <td style={{ textAlign: 'right' }}><button className="btn sm" onClick={() => toggle(s)}>{s.scope === 'machine' && <Icon name="shield" size={11} />}{s.enabled ? 'Disable' : 'Enable'}</button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!items.length && <div className="empty">No startup apps found.</div>}
    </div>
  );
}

const MODE_LABEL = { Automatic: 'Automatic', AutomaticDelayed: 'Automatic (delayed)', Manual: 'Manual', Disabled: 'Disabled' };

function ServiceList() {
  const { perform, processes, historyVersion } = useStore();
  const [svcs, reload, err] = useLoader(api.services, [historyVersion]);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('running');
  const [menu, setMenu] = useState(null);

  const mem = useMemo(() => new Map(processes.map((p) => [p.pid, p])), [processes]);
  const shared = useMemo(() => {
    const c = new Map();
    for (const s of svcs || []) if (s.pid) c.set(s.pid, (c.get(s.pid) || 0) + 1);
    return c;
  }, [svcs]);

  if (err) return <div className="empty">Couldn't read services: {err}</div>;
  if (!svcs) return <div className="empty"><Spinner /></div>;
  const s = q.trim().toLowerCase();
  const list = svcs
    .filter((x) => filter === 'all' || (filter === 'running' ? x.state === 'Running' : x.state !== 'Running'))
    .filter((x) => !s || `${x.name} ${x.display} ${x.desc || ''}`.toLowerCase().includes(s))
    .sort((a, b) => a.display.localeCompare(b.display));

  const act = (svc, params, title, detail) => perform({ title, detail, admin: true, icon: 'services', action: { type: 'service', params: { name: svc.name, ...params } } }).then((r) => r && reload(true));

  return (
    <>
      <div className="row-gap" style={{ marginBottom: 12 }}>
        <Search value={q} onChange={setQ} placeholder="Search services" />
        <Segmented value={filter} onChange={setFilter} options={[
          { value: 'running', label: 'Running', count: svcs.filter((x) => x.state === 'Running').length },
          { value: 'stopped', label: 'Stopped', count: svcs.filter((x) => x.state !== 'Running').length },
          { value: 'all', label: 'All', count: svcs.length },
        ]} />
        <span className="hint" style={{ marginLeft: 'auto' }}><Icon name="shield" size={12} /> Changing a service needs administrator approval.</span>
      </div>
      <div className="table-wrap">
        <div className="table-scroll" style={{ maxHeight: 'calc(100vh - 240px)' }}>
          <table className="t">
            <thead><tr><th>Service</th><th>Status</th><th>Startup type</th><th className="num">PID</th><th className="num">Memory (host)</th><th>Description</th><th style={{ width: 40 }} /></tr></thead>
            <tbody>
              {list.map((x) => {
                const p = x.pid ? mem.get(x.pid) : null;
                return (
                  <tr key={x.name} onContextMenu={(e) => { e.preventDefault(); setMenu({ at: { x: e.clientX, y: e.clientY }, svc: x }); }}>
                    <td title={x.name}><div className="name"><span>{x.display}</span><span className="muted" style={{ fontSize: 11 }}>{x.name}</span></div></td>
                    <td><span className={`pill ${x.state === 'Running' ? 'good' : 'neutral'}`}>{x.state}</span></td>
                    <td className="muted">{MODE_LABEL[x.startMode] || x.startMode}</td>
                    <td className="num muted">{x.pid || ''}</td>
                    <td className="num">{p ? <>{fmtBytes(p.mem)}{shared.get(x.pid) > 1 && <span className="muted" title="This host process runs several services"> · shared</span>}</> : ''}</td>
                    <td className="muted" title={x.desc} style={{ maxWidth: 0, width: '100%' }}><span className="clip">{x.desc}</span></td>
                    <td><button className="btn ghost sm icon-btn" aria-label="Actions" onClick={(e) => setMenu({ at: { x: e.clientX, y: e.clientY }, svc: x })}><Icon name="more" size={14} /></button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      {menu && (
        <Menu at={menu.at} onClose={() => setMenu(null)}>
          <div className="label">{menu.svc.display}</div>
          {menu.svc.state === 'Running'
            ? <>
              <button onClick={() => act(menu.svc, { state: 'stop' }, `Stop ${menu.svc.display}`, 'Stops the service now. Its startup type is unchanged, so it may start again later.')}><Icon name="stop" size={14} /> Stop</button>
              <button onClick={() => act(menu.svc, { state: 'restart' }, `Restart ${menu.svc.display}`, 'Stops and starts the service.')}><Icon name="refresh" size={14} /> Restart</button>
            </>
            : <button onClick={() => act(menu.svc, { state: 'start' }, `Start ${menu.svc.display}`, 'Starts the service now.')}><Icon name="play" size={14} /> Start</button>}
          <hr /><div className="label">Startup type</div>
          {Object.keys(MODE_LABEL).map((m) => (
            <button key={m} disabled={menu.svc.startMode === m} onClick={() => act(menu.svc, { startMode: m }, `Set ${menu.svc.display} to ${MODE_LABEL[m]}`, m === 'Disabled' ? 'Disabled services cannot be started by Windows or apps until you change this back. Only do this if you know the service is not needed.' : `Windows will treat this service as ${MODE_LABEL[m]}.`)}>
              {menu.svc.startMode === m ? <Icon name="check" size={14} /> : <span style={{ width: 14 }} />} {MODE_LABEL[m]}
            </button>
          ))}
          <hr />
          <button onClick={() => api.searchOnline(`${menu.svc.name} windows service`)}><Icon name="search" size={14} /> Search online</button>
        </Menu>
      )}
    </>
  );
}
