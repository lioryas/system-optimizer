export const api = window.api;

export function fmtBytes(b, digits = 1) {
  if (b == null || isNaN(b)) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = Math.abs(b);
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(i === 0 ? 0 : v >= 100 ? 0 : digits)} ${u[i]}`;
}
export const fmtRate = (b) => (b == null ? '—' : b < 1024 ? `${Math.round(b * 8)} bps` : `${fmtBytes(b * 8).replace('B', 'b')}ps`);
export const fmtBytesRate = (b) => `${fmtBytes(b)}/s`;
export const fmtPct = (v, d = 0) => (v == null || isNaN(v) ? '—' : `${v.toFixed(d)}%`);
export function fmtUptime(s) {
  if (!s) return '—';
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h ${m}m` : h ? `${h}h ${m}m` : `${m}m`;
}
export function fmtAgo(t) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(t).toLocaleString();
}
export const fmtDate = (v) => {
  if (!v) return '—';
  const d = typeof v === 'string' && v.startsWith('/Date(') ? new Date(parseInt(v.slice(6), 10)) : new Date(v);
  return isNaN(d) ? String(v) : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};
export const severity = (pct) => (pct >= 90 ? 'bad' : pct >= 75 ? 'warn' : '');

// Stable color per app name for the letter icon.
const ICON_COLORS = ['#0a84ff', '#5e5ce6', '#30b0c7', '#34c759', '#ff9f0a', '#ff375f', '#bf5af2', '#64d2ff', '#ac8e68'];
export function nameColor(name = '') {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return ICON_COLORS[h % ICON_COLORS.length];
}

export const PRIORITY_NAMES = { 4: 'Idle', 6: 'Below normal', 8: 'Normal', 10: 'Above normal', 13: 'High', 24: 'Realtime' };
