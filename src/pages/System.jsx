import React, { useEffect, useState } from 'react';
import { Icon, Spinner } from '../components';
import { api, fmtBytes, fmtDate } from '../lib';

let specsPromise = null;
let specsValue = null;
const subs = new Set();
function loadSpecs(force) {
  if (!specsPromise || force) {
    specsPromise = api.specs(force).then((s) => { specsValue = s; subs.forEach((f) => f(s)); return s; });
  }
  return specsPromise;
}
export function useSpecs() {
  const [s, setS] = useState(specsValue);
  useEffect(() => { subs.add(setS); loadSpecs().catch(() => {}); return () => subs.delete(setS); }, []);
  return s;
}

const v = (x, suffix = '') => (x === undefined || x === null || x === '' ? null : `${x}${suffix}`);
const mhz = (ghz) => (ghz ? `${Number(ghz).toFixed(2)} GHz` : null);
// systeminformation reports some cache levels in KB and others in bytes on Windows.
const cacheSize = (v) => (!v ? null : fmtBytes(v < 65536 ? v * 1024 : v));

function Section({ icon, title, children, right }) {
  return (
    <div className="card">
      <div className="card-title"><Icon name={icon} size={15} /> {title}{right && <span className="right">{right}</span>}</div>
      {children}
    </div>
  );
}
function KV({ rows }) {
  const r = rows.filter(([, val]) => val !== null && val !== undefined && val !== '');
  if (!r.length) return <div className="hint">Not reported by this device.</div>;
  return <dl className="kv">{r.map(([k, val]) => <React.Fragment key={k}><dt>{k}</dt><dd>{val}</dd></React.Fragment>)}</dl>;
}

export default function System() {
  const s = useSpecs();
  const [busy, setBusy] = useState(false);
  const refresh = async () => { setBusy(true); try { await loadSpecs(true); } finally { setBusy(false); } };

  if (!s) return <div className="empty"><Spinner /><h3>Mapping your hardware…</h3><div>This takes a few seconds the first time.</div></div>;
  const w = s.windows || {};
  const c = s.cpu || {};
  const totalSlots = (s.memLayout || []).length;
  const usedSlots = (s.memLayout || []).filter((m) => m.size > 0).length;
  const copy = () => navigator.clipboard.writeText(JSON.stringify(s, null, 2));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>System</h1>
          <p>{[s.system?.manufacturer, s.system?.model].filter(Boolean).join(' ')} · collected {new Date(s.collectedAt).toLocaleTimeString()}</p>
        </div>
        <div className="spacer" />
        <button className="btn" onClick={copy}>Copy as JSON</button>
        <button className="btn" onClick={refresh} disabled={busy}>{busy ? <Spinner /> : <Icon name="refresh" size={14} />} Refresh</button>
      </div>

      <div className="grid cols-2">
        <Section icon="system" title="Device">
          <KV rows={[
            ['Computer name', w.computerName], ['Manufacturer', s.system?.manufacturer], ['Model', s.system?.model], ['Version', s.system?.version],
            ['Serial number', s.system?.serial], ['SKU', s.system?.sku], ['UUID', s.system?.uuid], ['Chassis', s.chassis?.type],
            ['Domain', w.partOfDomain ? w.domain : `${w.domain || ''} (workgroup)`], ['Signed-in user', w.userName], ['Virtual machine', s.system?.virtual ? `Yes (${s.system.virtualHost || 'unknown host'})` : 'No'],
          ]} />
        </Section>
        <Section icon="info" title="Windows">
          <KV rows={[
            ['Edition', w.osCaption], ['Version', [w.displayVersion, w.osBuild && `build ${w.osBuild}${w.ubr ? '.' + w.ubr : ''}`].filter(Boolean).join(' · ')],
            ['Architecture', s.osInfo?.arch], ['Installed', fmtDate(w.installDate)], ['Last boot', fmtDate(w.lastBoot)],
            ['UEFI', s.osInfo?.uefi ? 'Yes' : 'No'], ['TPM', w.tpm ? `${w.tpm.manufacturer || ''} · spec ${w.tpm.version || '?'}` : 'Not visible without admin'],
            ['Virtualization-based security', w.vbsStatus === 2 ? 'Running' : w.vbsStatus === 1 ? 'Enabled, not running' : w.vbsStatus === 0 ? 'Off' : null],
            ['Hypervisor', w.hypervisorPresent ? 'Present' : 'Not present'],
          ]} />
        </Section>

        <Section icon="chip" title="Processor">
          <KV rows={[
            ['Model', `${c.manufacturer || ''} ${c.brand || ''}`.trim()], ['Cores', c.physicalCores && `${c.physicalCores} physical · ${c.cores} logical${c.efficiencyCores ? ` (${c.performanceCores}P + ${c.efficiencyCores}E)` : ''}`],
            ['Base speed', mhz(c.speed)], ['Max speed', c.speedMax && c.speedMax !== c.speed ? mhz(c.speedMax) : null], ['Socket', c.socket && c.socket !== 'Other' ? c.socket : null], ['Family / model / stepping', [c.family, c.model, c.stepping].filter((x) => x !== '' && x != null).join(' / ')],
            ['L1d / L1i', s.cache && s.cache.l1d ? `${cacheSize(s.cache.l1d)} / ${cacheSize(s.cache.l1i)}` : null], ['L2', s.cache && cacheSize(s.cache.l2)], ['L3', s.cache && cacheSize(s.cache.l3)],
            ['Virtualization', c.virtualization ? 'Supported' : 'Not reported'],
          ]} />
          {s.cpuFlags && <details style={{ marginTop: 10 }}><summary className="hint">Instruction set flags</summary><div className="hint" style={{ userSelect: 'text', marginTop: 6, wordBreak: 'break-word' }}>{s.cpuFlags}</div></details>}
        </Section>

        <Section icon="memory" title="Memory" right={totalSlots ? `${usedSlots} of ${totalSlots} slots used` : null}>
          <KV rows={[
            ['Installed', fmtBytes(s.mem?.total)], ['Usable virtual memory', w.totalVirtualMB && `${(w.totalVirtualMB / 1024).toFixed(1)} GB`],
            ['Page files', (w.pageFiles || []).map((p) => `${p.path} · ${p.allocatedMB} MB (peak ${p.peakMB} MB)`).join('; ') || null],
          ]} />
          {(s.memLayout || []).length > 0 && (
            <div style={{ overflowX: 'auto', marginTop: 12 }}><table className="t">
              <thead><tr><th>Slot</th><th className="num">Size</th><th>Type</th><th className="num">Speed</th><th>Maker / part</th></tr></thead>
              <tbody>{s.memLayout.map((m, i) => (
                <tr key={i}><td>{m.bank || `#${i + 1}`}</td><td className="num">{m.size ? fmtBytes(m.size) : 'Empty'}</td><td>{[m.type, m.formFactor].filter(Boolean).join(' ')}</td><td className="num">{m.clockSpeed ? `${m.clockSpeed} MT/s` : ''}</td><td className="muted" title={[m.manufacturer, m.partNum].filter(Boolean).join(' ')} style={{ maxWidth: 0, width: '100%' }}><span className="clip">{[m.manufacturer, m.partNum].filter(Boolean).join(' ')}</span></td></tr>
              ))}</tbody>
            </table></div>
          )}
        </Section>

        <Section icon="gpu" title="Graphics & displays">
          {(s.graphics?.controllers || []).map((g, i) => (
            <KV key={i} rows={[[`GPU ${i + 1}`, g.model], ['Vendor', g.vendor], ['VRAM', g.vram ? `${g.vram >= 1024 ? (g.vram / 1024).toFixed(0) + ' GB' : g.vram + ' MB'}${g.vramDynamic ? ' (shared)' : ''}` : null], ['Driver', g.driverVersion]]} />
          ))}
          <div style={{ height: 10 }} />
          {(s.graphics?.displays || []).map((d, i) => {
            const mon = (w.monitors || [])[i];
            return <KV key={i} rows={[[`Display ${i + 1}`, [mon?.manufacturer, mon?.model || d.model].filter(Boolean).join(' ') || d.deviceName], ['Resolution', d.currentResX && `${d.currentResX} × ${d.currentResY} @ ${d.currentRefreshRate} Hz`], ['Connection', d.connection], ['Main', d.main ? 'Yes' : 'No']]} />;
          })}
        </Section>

        <Section icon="system" title="Motherboard & firmware">
          <KV rows={[
            ['Board', [s.baseboard?.manufacturer, s.baseboard?.model].filter(Boolean).join(' ')], ['Board version', s.baseboard?.version], ['Board serial', s.baseboard?.serial],
            ['Max memory', s.baseboard?.memMax ? fmtBytes(s.baseboard.memMax) : null], ['Memory slots', s.baseboard?.memSlots],
            ['BIOS vendor', s.bios?.vendor], ['BIOS version', s.bios?.version], ['BIOS date', s.bios?.releaseDate], ['BIOS revision', s.bios?.revision],
          ]} />
        </Section>
      </div>

      <h2 className="section-title">Storage</h2>
      <div className="grid cols-2">
        <Section icon="disk" title="Physical drives">
          <table className="t">
            <thead><tr><th>Drive</th><th>Type</th><th>Interface</th><th className="num">Size</th><th>Health</th></tr></thead>
            <tbody>{(s.diskLayout || []).map((d, i) => (
              <tr key={i}><td title={d.serialNum}>{d.name || d.vendor}</td><td>{d.type}</td><td>{d.interfaceType}</td><td className="num">{fmtBytes(d.size)}</td><td><span className={`pill ${/ok/i.test(d.smartStatus) ? 'good' : 'neutral'}`}>{d.smartStatus || 'Unknown'}</span></td></tr>
            ))}</tbody>
          </table>
        </Section>
        <Section icon="folder" title="Volumes">
          <table className="t">
            <thead><tr><th>Volume</th><th>File system</th><th className="num">Used</th><th className="num">Free</th><th style={{ width: 110 }}></th></tr></thead>
            <tbody>{(s.fsSize || []).map((f, i) => (
              <tr key={i}><td>{f.mount}</td><td>{f.type}</td><td className="num">{fmtBytes(f.used)}</td><td className="num">{fmtBytes(f.available)}</td><td><div className="meter"><i className={f.use >= 90 ? 'bad' : f.use >= 80 ? 'warn' : ''} style={{ width: `${f.use}%` }} /></div></td></tr>
            ))}</tbody>
          </table>
        </Section>
      </div>

      <h2 className="section-title">Network</h2>
      <div className="table-wrap">
        <table className="t">
          <thead><tr><th>Adapter</th><th>Type</th><th>Status</th><th className="num">Speed</th><th>IPv4</th><th>MAC</th></tr></thead>
          <tbody>{s.network.filter((n) => !n.internal).map((n, i) => (
            <tr key={i}><td title={n.ifaceName}>{n.ifaceName || n.iface}</td><td>{n.type}</td><td><span className={`pill ${n.operstate === 'up' ? 'good' : 'neutral'}`}>{n.operstate}</span></td><td className="num">{n.speed ? `${n.speed >= 1000 ? n.speed / 1000 + ' Gbps' : n.speed + ' Mbps'}` : ''}</td><td>{n.ip4}</td><td className="muted">{n.mac}</td></tr>
          ))}</tbody>
        </table>
      </div>

      <h2 className="section-title">Peripherals</h2>
      <div className="grid cols-3">
        <Section icon="battery" title="Battery">
          {s.battery?.hasBattery ? <KV rows={[['Model', s.battery.model], ['Maker', s.battery.manufacturer], ['Charge', `${s.battery.percent}%`], ['Design capacity', s.battery.designedCapacity && `${s.battery.designedCapacity} ${s.battery.capacityUnit}`], ['Full charge capacity', s.battery.maxCapacity && `${s.battery.maxCapacity} ${s.battery.capacityUnit}`], ['Wear', s.battery.designedCapacity && s.battery.maxCapacity ? `${Math.max(0, 100 - (100 * s.battery.maxCapacity) / s.battery.designedCapacity).toFixed(0)}%` : null], ['Cycle count', s.battery.cycleCount || null]]} /> : <div className="hint">No battery.</div>}
        </Section>
        <Section icon="info" title="Audio">
          {(s.audio || []).length ? <ul style={{ margin: 0, paddingLeft: 16 }}>{s.audio.map((a, i) => <li key={i}>{a.name}<span className="hint"> · {a.manufacturer}</span></li>)}</ul> : <div className="hint">None reported.</div>}
        </Section>
        <Section icon="info" title="USB & Bluetooth">
          <ul style={{ margin: 0, paddingLeft: 16, maxHeight: 200, overflow: 'auto' }}>
            {(s.usb || []).filter((u) => u.name).map((u, i) => <li key={`u${i}`}>{u.name}</li>)}
            {(s.bluetooth || []).map((b, i) => <li key={`b${i}`}>{b.name} <span className="hint">(Bluetooth{b.connected ? ', connected' : ''})</span></li>)}
          </ul>
        </Section>
      </div>
    </>
  );
}
