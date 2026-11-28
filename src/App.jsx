import React, { useEffect, useState } from 'react';
import { StoreProvider, useStore } from './store';
import { Icon, Meter } from './components';
import { api, fmtPct } from './lib';
import Overview from './pages/Overview';
import Performance from './pages/Performance';
import Processes from './pages/Processes';
import Services from './pages/Services';
import System from './pages/System';
import Optimize from './pages/Optimize';
import Settings from './pages/Settings';
import About from './pages/About';

const NAV = [
  { group: 'Monitor', items: [
    { id: 'overview', label: 'Overview', icon: 'overview' },
    { id: 'performance', label: 'Performance', icon: 'performance' },
    { id: 'processes', label: 'Processes', icon: 'processes' },
    { id: 'services', label: 'Startup & Services', icon: 'services' },
    { id: 'system', label: 'System', icon: 'system' },
    { id: 'about', label: 'About', icon: 'about' },
  ] },
  { group: 'Improve', items: [{ id: 'optimize', label: 'Optimize', icon: 'optimize' }] },
  { group: '', items: [{ id: 'settings', label: 'Settings', icon: 'settings' }] },
];

function readTheme() { try { return localStorage.getItem('theme') || 'system'; } catch { return 'system'; } }

export default function App() {
  const [theme, setThemeState] = useState(readTheme);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
    api.setTheme(theme).catch(() => {});
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
  const setTheme = (t) => { setThemeState(t); try { localStorage.setItem('theme', t); } catch {} };
  return <StoreProvider><Shell theme={theme} setTheme={setTheme} /></StoreProvider>;
}

function Shell({ theme, setTheme }) {
  const [page, setPage] = useState('overview');
  const [subs, setSubs] = useState({});
  const { suggestions, live } = useStore();
  const go = (p, sub) => { setPage(p); if (sub) setSubs((s) => ({ ...s, [p]: sub })); };
  const setSub = (v) => setSubs((s) => ({ ...s, [page]: v }));
  const count = (suggestions || []).filter((s) => s.action).length;
  const memPct = live ? (100 * live.mem.used) / live.mem.total : 0;

  const props = { go, sub: subs[page], setSub };
  const Page = { overview: Overview, performance: Performance, processes: Processes, services: Services, system: System, optimize: Optimize, settings: Settings, about: About }[page];

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><Icon name="performance" size={17} stroke={2.2} style={{ color: '#fff' }} /></div>
          <div><div className="brand-name">System Optimizer</div><div className="brand-sub">Monitor · Optimize</div></div>
        </div>
        {NAV.map((g, i) => (
          <React.Fragment key={i}>
            {g.group && <div className="nav-label">{g.group}</div>}
            {!g.group && <div style={{ height: 14 }} />}
            <nav className="nav">
              {g.items.map((it) => (
                <button key={it.id} className={page === it.id ? 'active' : ''} onClick={() => setPage(it.id)} aria-current={page === it.id ? 'page' : undefined}>
                  <Icon name={it.icon} size={16} /> {it.label}
                  {it.id === 'optimize' && count > 0 && <span className="badge">{count}</span>}
                </button>
              ))}
            </nav>
          </React.Fragment>
        ))}
        {live && (
          <div className="sidebar-foot">
            <div className="mini-meter"><span>CPU</span><Meter value={live.cpu} /><b>{fmtPct(live.cpu)}</b></div>
            <div className="mini-meter"><span>RAM</span><Meter value={memPct} /><b>{fmtPct(memPct)}</b></div>
          </div>
        )}
      </aside>
      <main className="main">
        <div className="titlebar" />
        <div className="page" key={page}>
          <Page {...props} theme={theme} setTheme={setTheme} />
        </div>
      </main>
    </div>
  );
}
