import React, { useMemo, useState } from 'react';
import { useStore } from '../store';
import { AppIcon, Icon, Menu, Search, Segmented } from '../components';
import { api, fmtBytes, fmtBytesRate, fmtPct, PRIORITY_NAMES } from '../lib';

const KIND_LABEL = { app: 'Apps', background: 'Background processes', windows: 'Windows processes' };
const PROTECTED = /^(system|registry|smss|csrss|wininit|winlogon|services|lsass|lsaiso|svchost|fontdrvhost|dwm|memory compression|secure system|explorer|sihost|ctfmon|audiodg|msmpeng|nissrv|securityhealthservice|mssense|sentinel.*|csfalcon.*|zscaler.*|spoolsv|conhost)$/i;

const COLS = [
  { key: 'name', label: 'Name' },
  { key: 'count', label: 'Processes', num: true, groupOnly: true },
  { key: 'pid', label: 'PID', num: true, flatOnly: true },
  { key: 'cpu', label: 'CPU', num: true },
  { key: 'mem', label: 'Memory', num: true },
  { key: 'io', label: 'Disk + net I/O', num: true },
  { key: 'threads', label: 'Threads', num: true },
  { key: 'priority', label: 'Priority', flatOnly: true },
];

export default function Processes() {
  const { processes, perform, live } = useStore();
  const [view, setView] = useState('grouped');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState({ key: 'mem', dir: -1 });
  const [sel, setSel] = useState(null);
  const [menu, setMenu] = useState(null);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? processes.filter((p) => `${p.name} ${p.desc || ''} ${p.pid} ${p.title || ''}`.toLowerCase().includes(s)) : processes;
  }, [processes, q]);

  const rows = useMemo(() => {
    if (view === 'flat') return filtered.map((p) => ({ ...p, id: `p${p.pid}`, label: p.desc || p.name, pids: [p.pid], items: [p] }));
    const m = new Map();
    for (const p of filtered) {
      const k = `${p.kind}|${p.name.toLowerCase()}`;
      const g = m.get(k) || { id: k, kind: p.kind, name: p.name, label: p.desc || p.name, path: p.path, title: null, cpu: 0, mem: 0, io: 0, threads: 0, count: 0, pids: [], items: [] };
      g.cpu += p.cpu; g.mem += p.mem; g.io += p.io; g.threads += p.threads; g.count++; g.pids.push(p.pid); g.items.push(p);
      g.title = g.title || p.title; g.path = g.path || p.path; if (p.desc) g.label = p.desc;
      m.set(k, g);
    }
    return [...m.values()];
  }, [filtered, view]);

  const sorted = useMemo(() => {
    const k = sort.key;
    const cmp = (a, b) => (k === 'name' ? a.label.localeCompare(b.label) : (a[k] ?? 0) - (b[k] ?? 0)) * (k === 'name' ? 1 : 1);
    return [...rows].sort((a, b) => cmp(a, b) * sort.dir);
  }, [rows, sort]);

  const sections = ['app', 'background', 'windows'].map((k) => ({ kind: k, rows: sorted.filter((r) => r.kind === k) })).filter((s) => s.rows.length);
  const totals = { cpu: live?.cpu ?? 0, mem: live ? (100 * live.mem.used) / live.mem.total : 0 };

  const header = (c) => (
    <th key={c.key} className={`${c.num ? 'num' : ''} ${sort.key === c.key ? 'sorted' : ''}`} onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? -s.dir : c.key === 'name' ? 1 : -1 }))}>
      {c.label}{c.key === 'cpu' && <span className="muted"> {fmtPct(totals.cpu)}</span>}{c.key === 'mem' && <span className="muted"> {fmtPct(totals.mem)}</span>}
      {sort.key === c.key && <span style={{ marginLeft: 4 }}>{sort.dir > 0 ? '▲' : '▼'}</span>}
    </th>
  );
  const cols = COLS.filter((c) => (view === 'flat' ? !c.groupOnly : !c.flatOnly));

  // ---- actions ----
  const endTask = (r) => perform({
    title: r.count > 1 ? `End ${r.count} ${r.label} processes?` : `End ${r.label}?`,
    detail: `${r.name}${r.count > 1 ? '' : ` (PID ${r.pid})`} will close immediately. Unsaved work in it will be lost.`,
    danger: true, icon: 'stop', confirmLabel: 'End task',
    action: r.items.length > 1 ? { type: 'endGroup', params: { items: r.items.map((p) => ({ pid: p.pid, name: p.name })) } } : { type: 'endProcess', params: { pid: r.items[0].pid, name: r.items[0].name } },
  });
  const trim = (r) => perform({
    title: `Free memory from ${r.label}`, icon: 'memory', noUndo: true, confirmLabel: 'Free memory',
    detail: `Asks Windows to move ${r.count > 1 ? `these ${r.count} processes'` : "this process's"} unused memory pages out of RAM (${fmtBytes(r.mem)} now). Nothing closes; pages reload if needed.`,
    action: { type: 'trimMemory', params: { pids: r.pids } },
  });
  const setPriority = (r, priority) => perform({
    title: `Set ${r.label} to ${priority.replace(/([a-z])([A-Z])/g, '$1 $2')} priority`, icon: 'bolt',
    detail: priority === 'High' ? 'High priority can make other apps less responsive. The change lasts until the process restarts.' : 'The change lasts until the process restarts.',
    action: { type: 'setPriority', params: { pid: r.items[0].pid, name: r.items[0].name, priority } },
  });

  const openMenu = (e, r) => { e.preventDefault(); e.stopPropagation(); setSel(r.id); setMenu({ at: { x: e.clientX, y: e.clientY }, r }); };
  const isProt = (r) => PROTECTED.test(r.name);

  return (
    <>
      <div className="page-head">
        <div><h1>Processes</h1><p>{processes.length} running. Right-click a row for actions.</p></div>
        <div className="spacer" />
        <Search value={q} onChange={setQ} placeholder="Search name, PID, window" />
        <Segmented value={view} onChange={setView} options={[{ value: 'grouped', label: 'By app' }, { value: 'flat', label: 'All processes' }]} />
      </div>
      <div className="table-wrap">
        <div className="table-scroll">
          <table className="t">
            <thead><tr>{cols.map(header)}<th style={{ width: 40 }} /></tr></thead>
            <tbody>
              {sections.map((s) => (
                <React.Fragment key={s.kind}>
                  <tr className="group-row"><td colSpan={cols.length + 1}>{KIND_LABEL[s.kind]} ({s.rows.length})</td></tr>
                  {s.rows.map((r) => (
                    <tr key={r.id} className={sel === r.id ? 'sel' : ''} onClick={() => setSel(r.id)} onContextMenu={(e) => openMenu(e, r)} onDoubleClick={(e) => openMenu(e, r)}>
                      {cols.map((c) => <Cell key={c.key} c={c} r={r} />)}
                      <td><button className="btn ghost sm icon-btn" aria-label="Actions" onClick={(e) => openMenu(e, r)}><Icon name="more" size={14} /></button></td>
                    </tr>
                  ))}
                </React.Fragment>
              ))}
            </tbody>
          </table>
          {!sections.length && <div className="empty">No processes match "{q}".</div>}
        </div>
      </div>

      {menu && (
        <Menu at={menu.at} onClose={() => setMenu(null)}>
          <div className="label">{menu.r.label}{menu.r.count > 1 ? ` · ${menu.r.count} processes` : ` · PID ${menu.r.pid}`}</div>
          {isProt(menu.r) ? <div className="label" style={{ color: 'var(--warn)' }}>Protected system or security process</div> : (
            <>
              <button onClick={() => trim(menu.r)}><Icon name="memory" size={14} /> Free memory</button>
              {menu.r.count === 1 || view === 'flat' ? (
                <>
                  <hr /><div className="label">Priority</div>
                  {['BelowNormal', 'Normal', 'AboveNormal', 'High'].map((p) => <button key={p} onClick={() => setPriority(menu.r, p)}>{p.replace(/([a-z])([A-Z])/g, '$1 $2')}</button>)}
                </>
              ) : null}
              <hr />
              <button className="danger" onClick={() => endTask(menu.r)}><Icon name="stop" size={14} /> End task</button>
            </>
          )}
          <hr />
          {menu.r.path && <button onClick={() => api.revealPath(menu.r.path)}><Icon name="folder" size={14} /> Open file location</button>}
          <button onClick={() => api.searchOnline(menu.r.name)}><Icon name="search" size={14} /> Search online</button>
        </Menu>
      )}
    </>
  );
}

function heat(v, max, color) {
  const a = Math.min(1, v / max);
  return a > 0.02 ? { background: `color-mix(in srgb, ${color} ${Math.round(6 + a * 30)}%, transparent)` } : undefined;
}

function Cell({ c, r }) {
  switch (c.key) {
    case 'name':
      return (
        <td title={r.path || r.name}>
          <div className="name" style={{ maxWidth: 520 }}><AppIcon name={r.label} path={r.path} /><span style={{ flex: 'none', maxWidth: 260 }}>{r.label}</span>{r.title && r.label !== r.title && <span className="muted" style={{ fontSize: 11.5 }}>— {r.title}</span>}</div>
        </td>
      );
    case 'cpu': return <td className="num"><span className="heat" style={heat(r.cpu, 25, 'var(--s-cpu)')}>{fmtPct(r.cpu, 1)}</span></td>;
    case 'mem': return <td className="num"><span className="heat" style={heat(r.mem, 2e9, 'var(--s-mem)')}>{fmtBytes(r.mem)}</span></td>;
    case 'io': return <td className="num muted">{r.io > 1 ? fmtBytesRate(r.io) : '0 B/s'}</td>;
    case 'priority': return <td className="muted">{PRIORITY_NAMES[r.priority] || ''}</td>;
    default: return <td className={c.num ? 'num' : ''}>{r[c.key]}</td>;
  }
}
