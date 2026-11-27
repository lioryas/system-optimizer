import React from 'react';
import { useStore } from '../store';
import { AreaChart, Sparkline } from '../components';
import { fmtBytes, fmtBytesRate, fmtPct, fmtUptime } from '../lib';
import { MemoryBreakdown, Loading } from './Overview';
import { useSpecs } from './System';

const pct = (v) => `${v.toFixed(0)}%`;

export default function Performance({ sub = 'cpu', setSub }) {
  const { live, history, perCoreHistory } = useStore();
  const specs = useSpecs();
  if (!live || !history) return <Loading />;
  const memPct = (100 * live.mem.used) / live.mem.total;
  const diskMax = live.disks.reduce((a, d) => Math.max(a, d.active), 0);
  const netMax = Math.max(1, ...history.netRx, ...history.netTx);

  const items = [
    { id: 'cpu', name: 'CPU', v: `${fmtPct(live.cpu)}${live.cpuMHz ? ` · ${(live.cpuMHz / 1000).toFixed(2)} GHz` : ''}`, values: history.cpu, color: 'var(--s-cpu)' },
    { id: 'mem', name: 'Memory', v: `${fmtBytes(live.mem.used)} / ${fmtBytes(live.mem.total)} (${memPct.toFixed(0)}%)`, values: history.mem, color: 'var(--s-mem)' },
    { id: 'disk', name: 'Disk', v: `${fmtPct(diskMax)} active`, values: history.disk, color: 'var(--s-disk)' },
    { id: 'net', name: 'Network', v: `↓ ${fmtBytesRate(live.netRx)} ↑ ${fmtBytesRate(live.netTx)}`, values: history.netRx, color: 'var(--s-rx)', max: netMax },
    { id: 'gpu', name: 'GPU', v: `${fmtPct(live.gpu)} · ${fmtBytes(live.gpuMem)}`, values: history.gpu, color: 'var(--s-gpu)' },
  ];

  return (
    <>
      <div className="page-head"><div><h1>Performance</h1><p>Live, sampled every second. Hover any chart for exact values.</p></div></div>
      <div className="perf">
        <div className="perf-list">
          {items.map((it) => (
            <button key={it.id} className={`perf-item ${sub === it.id ? 'on' : ''}`} onClick={() => setSub(it.id)}>
              <div><div className="n">{it.name}</div><div className="v">{it.v}</div></div>
              <Sparkline values={it.values} color={it.color} height={30} max={it.max ?? 100} />
            </button>
          ))}
        </div>
        <div style={{ minWidth: 0 }}>
          {sub === 'cpu' && (
            <div className="card">
              <div className="card-title">CPU <span className="sub">{specs?.cpu ? `${specs.cpu.manufacturer} ${specs.cpu.brand}` : ''}</span><span className="right">% utilization · last 60 s</span></div>
              <AreaChart series={[{ label: 'CPU', color: 'var(--s-cpu)', values: history.cpu }]} times={history.t} max={100} format={pct} height={220} />
              <div className="grid cols-4" style={{ margin: '16px 0' }}>
                <Stat label="Utilization" value={fmtPct(live.cpu)} />
                <Stat label="Speed" value={live.cpuMHz ? `${(live.cpuMHz / 1000).toFixed(2)} GHz` : '—'} />
                <Stat label="Processes / threads" value={`${live.processCount} / ${live.threads.toLocaleString()}`} />
                <Stat label="Up time" value={fmtUptime(live.uptime)} />
              </div>
              <div className="card-title" style={{ marginTop: 8 }}>Logical processors <span className="right">{live.cores} cores</span></div>
              <div className="cores">
                {perCoreHistory.map((h, i) => (
                  <div className="core" key={i}>
                    <div className="lbl"><span>CPU {i}</span><b>{pct(live.perCore[i] || 0)}</b></div>
                    <Sparkline values={h} color="var(--s-cpu)" height={30} />
                  </div>
                ))}
              </div>
            </div>
          )}
          {sub === 'mem' && (
            <>
              <div className="card">
                <div className="card-title">Memory <span className="right">% in use · last 60 s</span></div>
                <AreaChart series={[{ label: 'Memory in use', color: 'var(--s-mem)', values: history.mem }]} times={history.t} max={100} format={pct} height={220} />
                <div className="grid cols-4" style={{ marginTop: 16 }}>
                  <Stat label="In use" value={fmtBytes(live.mem.used)} />
                  <Stat label="Available" value={fmtBytes(live.mem.avail)} />
                  <Stat label="Cached (standby)" value={fmtBytes(live.mem.standby)} />
                  <Stat label="Committed" value={`${fmtBytes(live.mem.committed)} / ${fmtBytes(live.mem.commitLimit)}`} />
                </div>
              </div>
              <div style={{ marginTop: 14 }}><MemoryBreakdown live={live} /></div>
            </>
          )}
          {sub === 'disk' && (
            <div className="card">
              <div className="card-title">Disk <span className="right">% active time · busiest disk</span></div>
              <AreaChart series={[{ label: 'Active time', color: 'var(--s-disk)', values: history.disk }]} times={history.t} max={100} format={pct} height={220} />
              <table className="t" style={{ marginTop: 16 }}>
                <thead><tr><th>Disk</th><th className="num">Active</th><th className="num">Read</th><th className="num">Write</th><th className="num">Queue</th></tr></thead>
                <tbody>{live.disks.map((d) => <tr key={d.name}><td>{d.name}</td><td className="num">{fmtPct(d.active)}</td><td className="num">{fmtBytesRate(d.read)}</td><td className="num">{fmtBytesRate(d.write)}</td><td className="num">{d.queue}</td></tr>)}</tbody>
              </table>
            </div>
          )}
          {sub === 'net' && (
            <div className="card">
              <div className="card-title">Network <span className="right legend"><span><i style={{ background: 'var(--s-rx)' }} />Download</span><span><i style={{ background: 'var(--s-tx)' }} />Upload</span></span></div>
              <AreaChart series={[{ label: 'Download', color: 'var(--s-rx)', values: history.netRx }, { label: 'Upload', color: 'var(--s-tx)', values: history.netTx }]} times={history.t} format={(v) => fmtBytesRate(v)} height={220} />
              <div className="grid cols-4" style={{ marginTop: 16 }}>
                <Stat label="Download" value={fmtBytesRate(live.netRx)} />
                <Stat label="Upload" value={fmtBytesRate(live.netTx)} />
                <Stat label="Peak download (60 s)" value={fmtBytesRate(Math.max(...history.netRx))} />
                <Stat label="Peak upload (60 s)" value={fmtBytesRate(Math.max(...history.netTx))} />
              </div>
            </div>
          )}
          {sub === 'gpu' && (
            <div className="card">
              <div className="card-title">GPU <span className="sub">{specs?.graphics?.controllers?.map((c) => c.model).join(' + ')}</span><span className="right">% 3D engine · all adapters</span></div>
              <AreaChart series={[{ label: 'GPU 3D', color: 'var(--s-gpu)', values: history.gpu }]} times={history.t} max={100} format={pct} height={220} />
              <div className="grid cols-4" style={{ marginTop: 16 }}>
                <Stat label="Utilization" value={fmtPct(live.gpu)} />
                <Stat label="Dedicated memory in use" value={fmtBytes(live.gpuMem)} />
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function Stat({ label, value }) {
  return <div className="stat"><span className="stat-label">{label}</span><span className="stat-value" style={{ fontSize: 18 }}>{value}</span></div>;
}
