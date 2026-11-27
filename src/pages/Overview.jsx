import React, { useEffect, useState } from 'react';
import { useStore } from '../store';
import { AppIcon, Icon, Meter, Sparkline } from '../components';
import { api, fmtBytes, fmtBytesRate, fmtPct, fmtUptime } from '../lib';
import { useSpecs } from './System';

export default function Overview({ go }) {
  const { live, history, suggestions } = useStore();
  const specs = useSpecs();
  const [apps, setApps] = useState([]);
  useEffect(() => {
    const load = () => api.appUsage().then(setApps).catch(() => {});
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, []);

  if (!live || !history) return <Loading />;
  const memPct = (100 * live.mem.used) / live.mem.total;
  const disk = live.disks.reduce((a, d) => (d.active > (a?.active ?? -1) ? d : a), null);
  const actionable = (suggestions || []).filter((s) => s.action);
  const ramGain = actionable.reduce((a, s) => a + (s.impact?.ramBytes || 0), 0);
  const cpuName = specs?.cpu ? `${specs.cpu.manufacturer} ${specs.cpu.brand}` : '';
  const hostname = specs?.windows?.computerName || specs?.osInfo?.hostname || '';

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Overview</h1>
          <p>{hostname ? `${hostname} · ` : ''}Up {fmtUptime(live.uptime)} · {live.processCount} processes · {live.threads.toLocaleString()} threads</p>
        </div>
      </div>

      {actionable.length > 0 && (
        <div className="banner">
          <div className="sugg-icon" style={{ background: 'var(--accent)', color: '#fff' }}><Icon name="optimize" size={18} /></div>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 600 }}>{actionable.length} optimization{actionable.length === 1 ? '' : 's'} available</div>
            <div className="hint">{ramGain > 0 ? `Could free about ${fmtBytes(ramGain)} of RAM and ease CPU load. ` : ''}Each one is explained and can be undone.</div>
          </div>
          <button className="btn primary" onClick={() => go('optimize')}>Review</button>
        </div>
      )}

      <div className="grid cols-4">
        <Tile label="CPU" color="var(--s-cpu)" value={fmtPct(live.cpu)} sub={`${live.cores} logical cores${live.cpuMHz ? ` · ${(live.cpuMHz / 1000).toFixed(2)} GHz` : ''}`} values={history.cpu} onClick={() => go('performance', 'cpu')} />
        <Tile label="Memory" color="var(--s-mem)" value={fmtPct(memPct)} sub={`${fmtBytes(live.mem.used)} of ${fmtBytes(live.mem.total)}`} values={history.mem} onClick={() => go('performance', 'mem')} />
        <Tile label="Disk" color="var(--s-disk)" value={fmtPct(disk?.active ?? 0)} sub={disk ? `${disk.name} · R ${fmtBytesRate(disk.read)} · W ${fmtBytesRate(disk.write)}` : 'No activity'} values={history.disk} onClick={() => go('performance', 'disk')} />
        <Tile label="GPU" color="var(--s-gpu)" value={fmtPct(live.gpu)} sub={`${fmtBytes(live.gpuMem)} dedicated in use`} values={history.gpu} onClick={() => go('performance', 'gpu')} />
      </div>

      <div className="grid cols-2" style={{ marginTop: 14 }}>
        <MemoryBreakdown live={live} />
        <div className="card">
          <div className="card-title">Top apps by memory <span className="right"><button className="btn ghost sm" onClick={() => go('processes')}>See all <Icon name="chevron" size={12} /></button></span></div>
          <table className="t" style={{ fontSize: 12.5 }}>
            <thead><tr><th style={{ paddingLeft: 0 }}>App</th><th className="num">CPU</th><th className="num">Memory</th><th className="num">Session avg CPU</th></tr></thead>
            <tbody>
              {apps.slice(0, 7).map((a) => (
                <tr key={a.name}>
                  <td style={{ paddingLeft: 0 }}><div className="name"><AppIcon name={a.desc || a.name} path={a.path} /><span>{a.desc || a.name}</span></div></td>
                  <td className="num">{fmtPct(a.curCpu, 1)}</td>
                  <td className="num">{fmtBytes(a.curMem)}</td>
                  <td className="num muted">{fmtPct(a.avgCpu, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid cols-3" style={{ marginTop: 14 }}>
        <div className="card">
          <div className="card-title"><Icon name="network" size={15} /> Network</div>
          <div className="row-gap" style={{ gap: 24 }}>
            <div className="stat"><span className="stat-label"><i className="dot" style={{ background: 'var(--s-rx)' }} />Download</span><span className="stat-value" style={{ fontSize: 20 }}>{fmtBytesRate(live.netRx)}</span></div>
            <div className="stat"><span className="stat-label"><i className="dot" style={{ background: 'var(--s-tx)' }} />Upload</span><span className="stat-value" style={{ fontSize: 20 }}>{fmtBytesRate(live.netTx)}</span></div>
          </div>
        </div>
        <div className="card">
          <div className="card-title"><Icon name="chip" size={15} /> This PC</div>
          <dl className="kv">
            <dt>Processor</dt><dd>{cpuName || '…'}</dd>
            <dt>Graphics</dt><dd>{[...new Set(specs?.graphics?.controllers?.map((c) => c.model) || [])].join(', ') || '…'}</dd>
            <dt>Windows</dt><dd>{specs?.windows ? `${specs.windows.osCaption?.replace('Microsoft ', '')} ${specs.windows.displayVersion || ''}` : '…'}</dd>
          </dl>
          <button className="btn sm" style={{ marginTop: 12 }} onClick={() => go('system')}>Full specifications</button>
        </div>
        <div className="card">
          <div className="card-title"><Icon name="battery" size={15} /> Power</div>
          {live.battery ? (
            <>
              <div className="stat"><span className="stat-value">{live.battery.pct}<small>%</small></span><span className="stat-sub">{live.battery.status === 2 ? 'Plugged in' : 'On battery'}</span></div>
              <div style={{ marginTop: 10 }}><Meter value={live.battery.pct} tone={live.battery.pct < 20 ? 'bad' : ''} /></div>
            </>
          ) : <div className="hint">Desktop power, no battery.</div>}
        </div>
      </div>
    </>
  );
}

function Tile({ label, color, value, sub, values, onClick }) {
  return (
    <button className="card" onClick={onClick} style={{ textAlign: 'left', cursor: 'default', padding: '14px 16px 10px' }}>
      <div className="stat">
        <span className="stat-label"><i className="dot" style={{ background: color }} />{label}</span>
        <span className="stat-value">{value}</span>
        <span className="stat-sub" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub}</span>
      </div>
      <div style={{ marginTop: 8 }}><Sparkline values={values} color={color} /></div>
    </button>
  );
}

export function MemoryBreakdown({ live }) {
  const m = live.mem;
  const standby = m.standby || 0;
  const inUse = m.used;
  const free = Math.max(0, m.total - inUse - standby);
  const parts = [
    { label: 'In use', v: inUse, color: 'var(--s-mem)' },
    { label: 'Standby (cache)', v: standby, color: 'var(--s-cpu)' },
    { label: 'Free', v: free, color: 'var(--track)' },
  ];
  const commitPct = m.commitLimit ? (100 * m.committed) / m.commitLimit : 0;
  return (
    <div className="card">
      <div className="card-title">Memory composition <span className="right">{fmtBytes(m.total)} installed</span></div>
      <div style={{ display: 'flex', gap: 2, height: 14, borderRadius: 4, overflow: 'hidden' }}>
        {parts.map((p) => <div key={p.label} title={`${p.label}: ${fmtBytes(p.v)}`} style={{ flex: Math.max(p.v, 1), background: p.color }} />)}
      </div>
      <div className="legend" style={{ marginTop: 10, flexWrap: 'wrap' }}>
        {parts.map((p) => <span key={p.label}><i style={{ background: p.color, height: 8, width: 8, borderRadius: 2 }} />{p.label} <b style={{ color: 'var(--text)', fontWeight: 600 }}>{fmtBytes(p.v)}</b></span>)}
      </div>
      <dl className="kv" style={{ marginTop: 14 }}>
        <dt>Committed</dt><dd>{fmtBytes(m.committed)} of {fmtBytes(m.commitLimit)} ({fmtPct(commitPct)})</dd>
        <dt>Paged / non-paged pool</dt><dd>{fmtBytes(m.paged)} / {fmtBytes(m.nonpaged)}</dd>
        <dt>Modified</dt><dd>{fmtBytes(m.modified)}</dd>
        <dt>Hard faults</dt><dd>{Math.round(m.pagesPerSec || 0)} pages/s</dd>
      </dl>
    </div>
  );
}

export function Loading() {
  return <div className="empty"><span className="spin" /><h3>Reading performance counters…</h3></div>;
}
