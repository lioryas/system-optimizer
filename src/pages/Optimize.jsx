import React, { useEffect, useState } from 'react';
import { useStore } from '../store';
import { Empty, Icon, Ring, Segmented, Spinner } from '../components';
import { api, fmtAgo, fmtBytes, fmtPct } from '../lib';

const CAT = {
  memory: { icon: 'memory', label: 'Memory', color: 'var(--s-mem)' },
  cpu: { icon: 'chip', label: 'CPU', color: 'var(--s-cpu)' },
  startup: { icon: 'startup', label: 'Startup', color: 'var(--s-disk)' },
  services: { icon: 'services', label: 'Services', color: 'var(--s-gpu)' },
};
const RISK = { low: 'Low risk', medium: 'Medium risk', info: 'Advice' };

export default function Optimize({ sub = 'suggestions', setSub }) {
  const { suggestions, live, history } = useStore();
  return (
    <>
      <div className="page-head">
        <div><h1>Optimize</h1><p>Recommendations from live usage. Nothing changes until you click Apply, and every change can be undone.</p></div>
        <div className="spacer" />
        <Segmented value={sub} onChange={setSub} options={[{ value: 'suggestions', label: 'Suggestions', count: suggestions?.length }, { value: 'history', label: 'History' }]} />
      </div>
      {sub === 'suggestions' ? <Suggestions /> : <History />}
    </>
  );
}

function Suggestions() {
  const { suggestions, refreshSuggestions, perform, live, history } = useStore();
  const [cat, setCat] = useState('all');
  const [busy, setBusy] = useState(false);
  const refresh = async () => { setBusy(true); await refreshSuggestions(); setBusy(false); };

  if (!suggestions || !live) return <div className="empty"><Spinner /><h3>Analyzing usage…</h3><div>Watching CPU and memory for a few seconds first.</div></div>;
  const memPct = (100 * live.mem.used) / live.mem.total;
  const cpuAvg = history?.cpu?.length ? history.cpu.reduce((a, b) => a + b, 0) / history.cpu.length : live.cpu;
  const list = suggestions.filter((s) => cat === 'all' || s.category === cat);
  const counts = suggestions.reduce((m, s) => ((m[s.category] = (m[s.category] || 0) + 1), m), {});
  const ramGain = suggestions.reduce((a, s) => a + (s.action ? s.impact?.ramBytes || 0 : 0), 0);

  const apply = (s) => perform({
    title: s.title, detail: s.detail, admin: s.admin, icon: CAT[s.category]?.icon,
    danger: s.action.type === 'endProcess', confirmLabel: s.action.type === 'endProcess' ? 'End process' : 'Apply',
    noUndo: s.action.type === 'trimMemory', action: s.action, source: 'suggestion',
  });
  const dismiss = async (s) => { await api.dismiss(s.id); refreshSuggestions(); };

  return (
    <>
      <div className="grid cols-3" style={{ marginBottom: 14 }}>
        <div className="card ring-wrap">
          <Ring value={memPct} color={memPct >= 90 ? 'var(--bad-mark)' : memPct >= 75 ? 'var(--warn-mark)' : 'var(--s-mem)'} label="Memory" />
          <div className="stat"><span className="stat-label">Memory pressure</span><span className="stat-value" style={{ fontSize: 18 }}>{memPct >= 85 ? 'High' : memPct >= 70 ? 'Elevated' : 'Normal'}</span><span className="stat-sub">{fmtBytes(live.mem.avail)} available</span></div>
        </div>
        <div className="card ring-wrap">
          <Ring value={cpuAvg} color={cpuAvg >= 90 ? 'var(--bad-mark)' : cpuAvg >= 75 ? 'var(--warn-mark)' : 'var(--s-cpu)'} label="CPU" />
          <div className="stat"><span className="stat-label">CPU load, last minute</span><span className="stat-value" style={{ fontSize: 18 }}>{cpuAvg >= 80 ? 'Heavy' : cpuAvg >= 50 ? 'Moderate' : 'Light'}</span><span className="stat-sub">Now {fmtPct(live.cpu)}</span></div>
        </div>
        <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <div className="stat"><span className="stat-label">Potential gain</span><span className="stat-value">{ramGain > 0 ? `~${fmtBytes(ramGain)}` : '—'}</span><span className="stat-sub">RAM, across {suggestions.filter((s) => s.action).length} actions</span></div>
        </div>
      </div>

      <div className="row-gap" style={{ marginBottom: 12 }}>
        <Segmented value={cat} onChange={setCat} options={[{ value: 'all', label: 'All', count: suggestions.length }, ...Object.entries(CAT).filter(([k]) => counts[k]).map(([k, v]) => ({ value: k, label: v.label, count: counts[k] }))]} />
        <span style={{ flex: 1 }} />
        <button className="btn ghost sm" onClick={async () => { await api.resetDismissed(); refresh(); }}>Show dismissed</button>
        <button className="btn sm" onClick={refresh} disabled={busy}>{busy ? <Spinner /> : <Icon name="refresh" size={12} />} Re-analyze</button>
      </div>

      <div className="card" style={{ padding: 0 }}>
        {list.length === 0 && <Empty title="Nothing to optimize right now">Memory and CPU look healthy. Suggestions refresh every 20 seconds.</Empty>}
        {list.map((s) => {
          const c = CAT[s.category] || CAT.memory;
          return (
            <div className="sugg" key={s.id}>
              <div className="sugg-icon" style={{ background: `color-mix(in srgb, ${c.color} 15%, transparent)`, color: c.color }}><Icon name={c.icon} size={18} /></div>
              <div>
                <h3>{s.title}</h3>
                <p>{s.detail}</p>
                <div className="meta">
                  <span className={`pill ${s.risk}`}>{RISK[s.risk] || s.risk}</span>
                  {s.impact?.label && <span className="pill accent">{s.impact.label}</span>}
                  {s.admin && <span className="pill warn"><Icon name="shield" size={11} /> Admin</span>}
                </div>
              </div>
              <div className="acts">
                <button className="btn ghost sm" onClick={() => dismiss(s)}>Dismiss</button>
                {s.action && <button className={`btn sm ${s.action.type === 'endProcess' ? '' : 'primary'}`} onClick={() => apply(s)}>{s.action.type === 'endProcess' ? 'End…' : 'Apply…'}</button>}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function History() {
  const { undo, historyVersion } = useStore();
  const [h, setH] = useState(null);
  useEffect(() => { api.history().then(setH); }, [historyVersion]);
  if (!h) return <div className="empty"><Spinner /></div>;
  if (!h.length) return <div className="card"><Empty icon="history" title="No changes yet">Everything you apply from this app is listed here with an Undo button.</Empty></div>;
  return (
    <div className="table-wrap">
      <table className="t">
        <thead><tr><th>When</th><th>Change</th><th>Result</th><th>Source</th><th style={{ width: 200 }} /></tr></thead>
        <tbody>
          {h.map((e) => (
            <tr key={e.id}>
              <td className="muted" title={new Date(e.t).toLocaleString()}>{fmtAgo(e.t)}</td>
              <td>{e.title}{e.admin && <span className="pill warn" style={{ marginLeft: 6 }}>Admin</span>}</td>
              <td className="muted" title={e.result}><span className="clip" style={{ maxWidth: 360 }}>{e.result}</span></td>
              <td className="muted">{e.source === 'suggestion' ? 'Suggestion' : 'Manual'}</td>
              <td style={{ textAlign: 'right' }}>
                {e.undone ? <span className="pill neutral">Undone {fmtAgo(e.undoneAt)}</span>
                  : e.undo ? <button className="btn sm" onClick={() => undo(e.id)}><Icon name="undo" size={12} /> {e.undo.label}</button>
                  : <span className="hint">No undo needed</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
