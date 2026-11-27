import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { nameColor } from './lib';

// ---------- Icons (SF Symbols-style strokes) ----------
const P = {
  overview: 'M3 13h4v7H3zM10 9h4v11h-4zM17 4h4v16h-4z',
  performance: 'M3 12h4l3-7 4 14 3-7h4',
  processes: 'M4 6h16M4 12h16M4 18h16M2 6h.01M2 12h.01M2 18h.01',
  apps: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  startup: 'M12 3v9M6.3 7.3a8 8 0 1 0 11.4 0',
  services: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  system: 'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 7h6v6H9zM9 17h6',
  chip: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
  optimize: 'M12 3l1.8 4.9L19 9.5l-4.3 3 1.4 5.3L12 15l-4.1 2.8 1.4-5.3L5 9.5l5.2-1.6z',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 3',
  settings: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.3-4.3',
  refresh: 'M20 11a8 8 0 0 0-14.9-4M4 4v4h4M4 13a8 8 0 0 0 14.9 4M20 20v-4h-4',
  memory: 'M3 8h18v9H3zM7 8v9M11 8v9M15 8v9M5 17v3M19 17v3',
  disk: 'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0M4 6v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
  network: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18',
  gpu: 'M3 7h18v10H3zM7 17v3M17 17v3M8 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M15 10h3M15 14h3',
  battery: 'M3 8h15v8H3zM21 11v2M6 11h6',
  check: 'M5 12l5 5L20 7',
  x: 'M6 6l12 12M18 6L6 18',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  stop: 'M6 6h12v12H6z',
  play: 'M7 4l13 8-13 8z',
  chevron: 'M9 6l6 6-6 6',
  down: 'M6 9l6 6 6-6',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
  about: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01',
  rocket:'M5 15c-1.5 1.3-2 5-2 5s3.7-.5 5-2M14 4c3-1 6-1 6-1s0 3-1 6l-6 6-5-5zM9 10l-3 1-2 3 4 1M14 15l-1 3-3 2-1-4',
};
export function Icon({ name, size = 16, stroke = 1.7, style }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" style={style} aria-hidden="true">
      <path d={P[name] || P.info} />
    </svg>
  );
}

// ---------- App icons: one batched request per frame, cached for the session ----------
const iconCache = new Map(); // path -> dataURL | null
const iconWaiters = new Map(); // path -> Set<setState>
let iconQueue = new Set();
let iconTimer = null;
function requestIcon(p, notify) {
  if (!iconWaiters.has(p)) iconWaiters.set(p, new Set());
  iconWaiters.get(p).add(notify);
  iconQueue.add(p);
  if (!iconTimer) iconTimer = setTimeout(flushIcons, 30);
  return () => iconWaiters.get(p)?.delete(notify);
}
async function flushIcons() {
  const all = [...iconQueue];
  iconQueue = new Set();
  iconTimer = null;
  // Small batches in parallel so the first rows fill in right away.
  const batches = [];
  for (let i = 0; i < all.length; i += 12) batches.push(all.slice(i, i + 12));
  await Promise.all(batches.map(async (batch) => {
    let res = {};
    try { res = await window.api.icons(batch); } catch {}
    for (const p of batch) {
      iconCache.set(p, res[p] || null);
      iconWaiters.get(p)?.forEach((fn) => fn(res[p] || null));
      iconWaiters.delete(p);
    }
  }));
}
function useIcon(p) {
  const [url, setUrl] = useState(() => (p ? iconCache.get(p) : null));
  useEffect(() => {
    if (!p) { setUrl(null); return; }
    if (iconCache.has(p)) { setUrl(iconCache.get(p)); return; }
    return requestIcon(p, setUrl);
  }, [p]);
  return url;
}

/** The app's real icon when its file is known; a colored letter otherwise. */
export function AppIcon({ name, path, size = 20 }) {
  const url = useIcon(path);
  if (url) return <img className="app-icon-img" src={url} width={size} height={size} alt="" draggable={false} />;
  const letter = (name || '?').replace(/[^a-z0-9]/gi, '').slice(0, 1).toUpperCase() || '?';
  return <span className="app-icon" style={{ background: nameColor(name), width: size, height: size }}>{letter}</span>;
}

// ---------- Charts ----------
function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/**
 * Area/line chart with a recessive grid and a crosshair tooltip.
 * series: [{ label, color, values }]; times: ms timestamps aligned to values.
 */
export function AreaChart({ series, times, height = 180, max, format = (v) => v.toFixed(0), yTicks = 4, fill = true, grid = true, hover = true, capacity = 60 }) {
  const [ref, width] = useWidth();
  const [hi, setHi] = useState(null);
  const all = series.flatMap((s) => s.values);
  const top = max ?? niceMax(Math.max(1, ...all));
  const n = capacity;
  const padL = grid ? 0 : 0;
  const w = Math.max(10, width);
  const x = (i, len) => padL + ((n - len + i) / (n - 1)) * (w - padL);
  const y = (v) => height - (Math.min(v, top) / top) * (height - 2) - 1;
  const path = (vals) => vals.map((v, i) => `${i ? 'L' : 'M'}${x(i, vals.length).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const onMove = (e) => {
    if (!hover) return;
    const r = e.currentTarget.getBoundingClientRect();
    const len = series[0]?.values.length || 0;
    if (!len) return;
    const rel = ((e.clientX - r.left) / r.width) * (n - 1) - (n - len);
    const i = Math.max(0, Math.min(len - 1, Math.round(rel)));
    setHi(i);
  };
  const len = series[0]?.values.length || 0;
  return (
    <div className="chart" ref={ref} onMouseMove={onMove} onMouseLeave={() => setHi(null)}>
      {width > 0 && (
        <svg width={w} height={height} role="img" aria-label={series.map((s) => s.label).join(', ')}>
          {grid && Array.from({ length: yTicks + 1 }, (_, k) => {
            const yy = Math.round((k / yTicks) * (height - 1)) + 0.5;
            return <line key={k} x1={0} x2={w} y1={yy} y2={yy} stroke="var(--grid)" strokeWidth="1" />;
          })}
          {series.map((s) => s.values.length > 1 && (
            <g key={s.label}>
              {fill && <path d={`${path(s.values)}L${x(s.values.length - 1, s.values.length)},${height}L${x(0, s.values.length)},${height}Z`} fill={s.color} opacity="0.1" />}
              <path d={path(s.values)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            </g>
          ))}
          {hi != null && len > 0 && (
            <g>
              <line x1={x(hi, len)} x2={x(hi, len)} y1={0} y2={height} stroke="var(--text-3)" strokeWidth="1" />
              {series.map((s) => <circle key={s.label} cx={x(hi, len)} cy={y(s.values[hi] ?? 0)} r="4" fill={s.color} stroke="var(--card)" strokeWidth="2" />)}
            </g>
          )}
        </svg>
      )}
      {grid && <div style={{ position: 'absolute', right: 4, top: 2, fontSize: 10.5, color: 'var(--text-3)' }}>{format(top)}</div>}
      {hi != null && len > 0 && (
        <div className="tip" style={{ left: Math.min(Math.max(x(hi, len), 70), w - 70), top: Math.min(...series.map((s) => y(s.values[hi] ?? 0))) }}>
          {times && times[times.length - len + hi] && <div className="time">{Math.round((Date.now() - times[times.length - len + hi]) / 1000)}s ago</div>}
          {series.map((s) => (
            <div className="row" key={s.label}><i className="dot" style={{ background: s.color }} />{s.label}<b style={{ marginLeft: 'auto', paddingLeft: 10 }}>{format(s.values[hi] ?? 0)}</b></div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Sparkline({ values, color, height = 34, max = 100 }) {
  return <AreaChart series={[{ label: '', color, values }]} height={height} max={max} grid={false} hover={false} />;
}

function niceMax(v) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

export function Meter({ value, max = 100, tone }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const t = tone ?? (pct >= 90 ? 'bad' : pct >= 75 ? 'warn' : '');
  return <div className="meter" role="meter" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><i className={t} style={{ width: `${pct}%` }} /></div>;
}

/** Ring gauge for a single headline percentage. */
export function Ring({ value, size = 92, stroke = 9, color = 'var(--accent)', label }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value || 0));
  return (
    <svg width={size} height={size} role="img" aria-label={`${label} ${pct.toFixed(0)}%`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(pct / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: 'stroke-dasharray .6s ease' }} />
      <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central" fill="var(--text)" style={{ font: '600 20px var(--font-display)' }}>{pct.toFixed(0)}%</text>
    </svg>
  );
}

// ---------- Controls ----------
export function Segmented({ options, value, onChange }) {
  return (
    <div className="segmented" role="tablist">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}{o.count != null && <span style={{ color: 'var(--text-3)', marginLeft: 6 }}>{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Search({ value, onChange, placeholder = 'Search' }) {
  return (
    <label className="search">
      <Icon name="search" size={14} />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} spellCheck={false} />
      {value && <button className="btn ghost sm icon-btn" style={{ width: 18, height: 18 }} onClick={() => onChange('')} aria-label="Clear"><Icon name="x" size={12} /></button>}
    </label>
  );
}

export function Menu({ at, onClose, children }) {
  const ref = useRef(null);
  const [pos, setPos] = useState(at);
  useLayoutEffect(() => {
    const r = ref.current.getBoundingClientRect();
    setPos({ x: Math.min(at.x, window.innerWidth - r.width - 8), y: Math.min(at.y, window.innerHeight - r.height - 8) });
  }, [at]);
  useEffect(() => {
    const close = (e) => { if (!ref.current?.contains(e.target)) onClose(); };
    const esc = (e) => e.key === 'Escape' && onClose();
    setTimeout(() => window.addEventListener('mousedown', close));
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc); };
  }, [onClose]);
  return <div className="menu" ref={ref} style={{ left: pos.x, top: pos.y }} onClick={(e) => { if (e.target.closest('button')) onClose(); }}>{children}</div>;
}

export function Spinner() { return <span className="spin" />; }

export function Empty({ icon = 'check', title, children }) {
  return (
    <div className="empty">
      <div style={{ color: 'var(--good)' }}><Icon name={icon} size={30} /></div>
      <h3>{title}</h3>
      <div>{children}</div>
    </div>
  );
}
