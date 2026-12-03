import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from './lib';
import { Icon, Spinner } from './components';

const Ctx = createContext(null);
export const useStore = () => useContext(Ctx);

export function StoreProvider({ children }) {
  const [live, setLive] = useState(null);
  const [processes, setProcesses] = useState([]);
  const [suggestions, setSuggestions] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [elevated, setElevated] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);

  useEffect(() => {
    api.snapshot().then((s) => s?.live && setLive(s)).catch(() => {});
    api.processes().then(setProcesses).catch(() => {});
    api.isElevated().then(setElevated).catch(() => {});
    const a = api.onLive(setLive);
    const b = api.onProcesses(setProcesses);
    return () => { a(); b(); };
  }, []);

  const refreshSuggestions = useCallback(async () => {
    try { setSuggestions(await api.suggestions()); } catch { setSuggestions([]); }
  }, []);
  useEffect(() => {
    const first = setTimeout(refreshSuggestions, 6000); // let CPU averages settle
    const t = setInterval(refreshSuggestions, 20000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [refreshSuggestions]);

  const toast = useCallback((t) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((x) => [...x, { id, ...t }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), t.undoId ? 9000 : 5000);
  }, []);

  // Tell the user once when an update is found or ready, wherever they are in the app.
  const seenUpdate = useRef('');
  useEffect(() => api.onUpdate((u) => {
    const key = `${u.status}:${u.available?.version}`;
    if (seenUpdate.current === key) return;
    if (u.status === 'available' || u.status === 'ready') {
      seenUpdate.current = key;
      toast(u.status === 'available'
        ? { title: `Version ${u.available.version} is available`, msg: 'Download it from Settings › Updates.' }
        : { tone: 'good', title: 'Update ready', msg: 'Restart from Settings › Updates, or it installs when you quit.' });
    }
  }), [toast]);

  const undo = useCallback(async (id) => {
    try {
      const r = await api.undo(id);
      toast({ tone: 'good', title: 'Undone', msg: r.message });
    } catch (e) { toast({ tone: 'bad', title: "Couldn't undo", msg: e.message }); }
    setHistoryVersion((v) => v + 1);
    refreshSuggestions();
  }, [toast, refreshSuggestions]);

  /**
   * Every change goes through here: a confirmation sheet that says exactly
   * what will happen, then the action, then a toast with Undo.
   */
  const perform = useCallback((req) => new Promise((resolve) => {
    setConfirm({ ...req, resolve });
  }), []);

  const runConfirmed = async () => {
    const req = confirm;
    setConfirm((c) => ({ ...c, busy: true }));
    try {
      const r = await api.execute(req.action, { title: req.title, source: req.source });
      toast({ tone: 'good', title: req.title, msg: r.message, undoId: r.entry?.undo ? r.entry.id : null });
      req.resolve(r);
    } catch (e) {
      toast({ tone: 'bad', title: "Couldn't complete that", msg: e.message });
      req.resolve(null);
    }
    setConfirm(null);
    setHistoryVersion((v) => v + 1);
    refreshSuggestions();
  };

  const value = { live: live?.live, history: live?.history, perCoreHistory: live?.perCoreHistory, processes, suggestions, refreshSuggestions, perform, toast, undo, elevated, historyVersion };
  return (
    <Ctx.Provider value={value}>
      {children}
      {confirm && (
        <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && !confirm.busy && (confirm.resolve(null), setConfirm(null))}>
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
            <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <div className="sugg-icon" style={{ background: confirm.danger ? 'var(--bad-soft)' : 'var(--accent-soft)', color: confirm.danger ? 'var(--bad)' : 'var(--accent)' }}>
                <Icon name={confirm.icon || 'optimize'} size={18} />
              </div>
              <div style={{ flex: 1 }}>
                <h2 id="sheet-title">{confirm.title}</h2>
                {confirm.detail && <p>{confirm.detail}</p>}
                <div className="row-gap" style={{ marginTop: 6 }}>
                  {confirm.admin && !elevated && <span className="pill warn"><Icon name="shield" size={11} /> Windows will ask for administrator approval</span>}
                  {confirm.noUndo ? <span className="pill neutral">No undo needed</span> : <span className="pill accent"><Icon name="undo" size={11} /> Can be undone from History</span>}
                </div>
              </div>
            </div>
            <div className="acts">
              <button className="btn" disabled={confirm.busy} onClick={() => { confirm.resolve(null); setConfirm(null); }}>Cancel</button>
              <button className={`btn ${confirm.danger ? 'danger-fill' : 'primary'}`} disabled={confirm.busy} onClick={runConfirmed} autoFocus>
                {confirm.busy ? <><Spinner /> Working…</> : confirm.confirmLabel || 'Apply'}
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div className="toast" key={t.id}>
            <span style={{ color: t.tone === 'bad' ? 'var(--bad)' : 'var(--good)' }}><Icon name={t.tone === 'bad' ? 'info' : 'check'} size={18} /></span>
            <div className="t-body"><div className="t-title">{t.title}</div><div className="t-msg">{t.msg}</div></div>
            {t.undoId && <button className="btn sm" onClick={() => { undo(t.undoId); setToasts((x) => x.filter((y) => y.id !== t.id)); }}><Icon name="undo" size={12} /> Undo</button>}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
