// Live metrics. CPU per core comes from os.cpus() deltas (free); everything
// else comes from Windows performance counters through one persistent
// PowerShell worker, so the monitor itself stays light on CPU.
const os = require('os');
const path = require('path');

const HISTORY = 60; // samples kept for charts

const SYSTEM_SCRIPT = `
$m = Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory -Property AvailableBytes,CommittedBytes,CommitLimit,CacheBytes,PoolPagedBytes,PoolNonpagedBytes,ModifiedPageListBytes,StandbyCacheCoreBytes,StandbyCacheNormalPriorityBytes,StandbyCacheReserveBytes,PagesPersec
$d = @(Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk -Property Name,PercentIdleTime,DiskReadBytesPersec,DiskWriteBytesPersec,AvgDiskQueueLength)
$n = @(Get-CimInstance Win32_PerfFormattedData_Tcpip_NetworkInterface -Property Name,BytesReceivedPersec,BytesSentPersec)
$s = Get-CimInstance Win32_PerfFormattedData_PerfOS_System -Property Processes,Threads,SystemUpTime
$pi = Get-CimInstance Win32_PerfFormattedData_Counters_ProcessorInformation -Filter "Name='_Total'" -Property PercentProcessorPerformance,ProcessorFrequency
$g = 0; $gm = 0
try { $g = (@(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -Property Name,UtilizationPercentage -ErrorAction Stop | Where-Object { $_.Name -like '*engtype_3D' }) | Measure-Object UtilizationPercentage -Sum).Sum } catch {}
try { $gm = (@(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory -Property DedicatedUsage -ErrorAction Stop) | Measure-Object DedicatedUsage -Sum).Sum } catch {}
$bat = $null; try { $b = Get-CimInstance Win32_Battery -ErrorAction Stop | Select-Object -First 1; if ($b) { $bat = @{ pct = $b.EstimatedChargeRemaining; status = $b.BatteryStatus } } } catch {}
@{
  mem = @{ avail=$m.AvailableBytes; committed=$m.CommittedBytes; commitLimit=$m.CommitLimit; cache=$m.CacheBytes; paged=$m.PoolPagedBytes; nonpaged=$m.PoolNonpagedBytes; modified=$m.ModifiedPageListBytes; standby=($m.StandbyCacheCoreBytes + $m.StandbyCacheNormalPriorityBytes + $m.StandbyCacheReserveBytes); pagesPerSec=$m.PagesPersec }
  disks = @($d | Where-Object { $_.Name -ne '_Total' } | ForEach-Object { @{ name=($_.Name -replace '^\\d+\\s+',''); active=[math]::Max(0, 100 - $_.PercentIdleTime); read=$_.DiskReadBytesPersec; write=$_.DiskWriteBytesPersec; queue=$_.AvgDiskQueueLength } })
  netRx = ($n | Measure-Object BytesReceivedPersec -Sum).Sum
  netTx = ($n | Measure-Object BytesSentPersec -Sum).Sum
  processes = $s.Processes; threads = $s.Threads; uptime = $s.SystemUpTime
  cpuPerf = $pi.PercentProcessorPerformance; cpuBaseMHz = $pi.ProcessorFrequency
  gpu = [math]::Min(100, [double]$g); gpuMem = $gm
  battery = $bat
}`;

// Raw counters: CPU time is cumulative, so we compute exact % from deltas.
const PROCESS_SCRIPT = `
$win = @{}
Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle } | ForEach-Object { $win[[string]$_.Id] = $_.MainWindowTitle }
$wp = @{}
Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,ExecutablePath,SessionId,Priority | ForEach-Object { $wp[[string]$_.ProcessId] = $_ }
$rows = foreach ($p in (Get-CimInstance Win32_PerfRawData_PerfProc_Process -Property Name,IDProcess,PercentProcessorTime,WorkingSetPrivate,WorkingSet,IODataBytesPersec,ThreadCount,HandleCount,Timestamp_Sys100NS)) {
  if ($p.Name -eq '_Total' -or $p.Name -eq 'Idle') { continue }
  $w = $wp[[string]$p.IDProcess]
  ,@($p.IDProcess, ($p.Name -replace '#\\d+$',''), [double]$p.PercentProcessorTime, [double]$p.WorkingSetPrivate, [double]$p.WorkingSet, [double]$p.IODataBytesPersec, $p.ThreadCount, $p.HandleCount, [double]$p.Timestamp_Sys100NS,
     $(if ($w) { $w.ExecutablePath } else { $null }), $(if ($w) { $w.ParentProcessId } else { $null }), $(if ($w) { $w.SessionId } else { $null }), $(if ($w) { $w.Priority } else { $null }), $win[[string]$p.IDProcess])
}
@($rows)`;

const DESC_SCRIPT = `
$out = @{}
foreach ($p in $A) { try { $v = (Get-Item -LiteralPath $p -ErrorAction Stop).VersionInfo; $out[$p] = @{ desc = $v.FileDescription; company = $v.CompanyName } } catch { $out[$p] = @{ desc = $null; company = $null } } }
$out`;

const SYSTEM_NAMES = new Set(['system', 'registry', 'smss', 'csrss', 'wininit', 'winlogon', 'services', 'lsass', 'lsaiso', 'svchost', 'fontdrvhost', 'dwm', 'memory compression', 'secure system', 'sihost', 'taskhostw', 'ctfmon', 'spoolsv', 'wudfhost', 'dllhost', 'conhost', 'runtimebroker', 'searchhost', 'searchindexer', 'startmenuexperiencehost', 'shellexperiencehost', 'textinputhost', 'audiodg', 'msmpeng', 'nissrv', 'securityhealthservice', 'wmiprvse', 'smartscreen', 'lockapp', 'explorer']);

class Metrics {
  constructor(worker) {
    this.worker = worker;
    this.cores = os.cpus().length;
    this.prevCpus = os.cpus();
    this.history = { cpu: [], mem: [], disk: [], gpu: [], netRx: [], netTx: [], t: [] };
    this.perCore = [];
    this.perCoreHistory = [];
    this.latest = null;
    this.system = null;
    this.processes = [];
    this.prevRaw = new Map();      // pid -> {cpu, io, ts}
    this.procCpuHistory = new Map(); // pid -> [cpu%]
    this.appUsage = new Map();     // app key -> aggregate stats
    this.descCache = new Map();
    this.descPending = new Set();
    this.listeners = new Set();
  }

  start() {
    this.fastTimer = setInterval(() => this.sampleFast(), 1000);
    const loopSys = async () => { await this.sampleSystem().catch(() => {}); this.sysTimer = setTimeout(loopSys, 1500); };
    const loopProc = async () => { await this.sampleProcesses().catch(() => {}); this.procTimer = setTimeout(loopProc, 2500); };
    loopSys();
    loopProc();
  }
  stop() { clearInterval(this.fastTimer); clearTimeout(this.sysTimer); clearTimeout(this.procTimer); }
  onUpdate(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(kind) { for (const fn of this.listeners) fn(kind); }

  push(key, v) { const a = this.history[key]; a.push(v); if (a.length > HISTORY) a.shift(); }

  sampleFast() {
    const cpus = os.cpus();
    let idleT = 0, totalT = 0;
    this.perCore = cpus.map((c, i) => {
      const p = this.prevCpus[i] || c;
      const tot = (o) => o.user + o.nice + o.sys + o.idle + o.irq;
      const dt = tot(c.times) - tot(p.times);
      const di = c.times.idle - p.times.idle;
      idleT += di; totalT += dt;
      return dt > 0 ? Math.max(0, Math.min(100, 100 * (1 - di / dt))) : 0;
    });
    this.prevCpus = cpus;
    const cpu = totalT > 0 ? 100 * (1 - idleT / totalT) : 0;
    this.perCore.forEach((v, i) => {
      const h = (this.perCoreHistory[i] ||= []);
      h.push(v); if (h.length > HISTORY) h.shift();
    });
    const total = os.totalmem();
    const avail = this.system?.mem?.avail ?? os.freemem();
    const used = total - avail;
    const s = this.system || {};
    const diskActive = Math.max(0, ...((s.disks || []).map((d) => d.active || 0)), 0);
    this.push('cpu', cpu);
    this.push('mem', (100 * used) / total);
    this.push('disk', diskActive);
    this.push('gpu', s.gpu || 0);
    this.push('netRx', s.netRx || 0);
    this.push('netTx', s.netTx || 0);
    this.push('t', Date.now());
    const mhz = s.cpuBaseMHz && s.cpuPerf ? Math.round((s.cpuBaseMHz * s.cpuPerf) / 100) : null;
    this.latest = {
      t: Date.now(), cpu, perCore: this.perCore, cores: this.cores, cpuMHz: mhz,
      mem: { total, used, avail, ...(s.mem || {}) },
      disks: s.disks || [], netRx: s.netRx || 0, netTx: s.netTx || 0,
      gpu: s.gpu || 0, gpuMem: s.gpuMem || 0,
      processCount: s.processes || this.processes.length, threads: s.threads || 0, uptime: s.uptime || os.uptime(),
      battery: s.battery || null,
    };
    this.emit('live');
  }

  async sampleSystem() {
    const r = await this.worker.json(SYSTEM_SCRIPT, null, 20000);
    if (r) this.system = r;
  }

  async sampleProcesses() {
    let rows = await this.worker.json(PROCESS_SCRIPT, null, 30000);
    if (!rows) return;
    if (!Array.isArray(rows[0])) rows = [rows];
    const nextRaw = new Map();
    const list = [];
    const windowNames = new Set();
    for (const r of rows) {
      const [pid, name, cpuRaw, priv, ws, ioRaw, threads, handles, ts, exe, ppid, session, priority, title] = r;
      if (!pid) continue;
      const prev = this.prevRaw.get(pid);
      let cpu = 0, io = 0;
      if (prev && ts > prev.ts) {
        cpu = Math.max(0, Math.min(100, ((cpuRaw - prev.cpu) / (ts - prev.ts) / this.cores) * 100));
        io = Math.max(0, ((ioRaw - prev.io) / (ts - prev.ts)) * 1e7);
      }
      nextRaw.set(pid, { cpu: cpuRaw, io: ioRaw, ts });
      const h = this.procCpuHistory.get(pid) || [];
      h.push(cpu); if (h.length > 24) h.shift();
      this.procCpuHistory.set(pid, h);
      if (title) windowNames.add(name.toLowerCase());
      list.push({ pid, name, cpu, mem: priv, ws, io, threads, handles, path: exe || null, ppid, session, priority, title: title || null });
    }
    for (const pid of this.procCpuHistory.keys()) if (!nextRaw.has(pid)) this.procCpuHistory.delete(pid);
    this.prevRaw = nextRaw;

    const winDir = (process.env.SystemRoot || 'C:\\Windows').toLowerCase();
    const newPaths = [];
    this.tick = (this.tick || 0) + 1;
    for (const p of list) {
      const lname = p.name.toLowerCase();
      const lpath = (p.path || '').toLowerCase();
      if (windowNames.has(lname)) p.kind = 'app';
      else if (SYSTEM_NAMES.has(lname) || p.session === 0 && !p.path || lpath.startsWith(winDir)) p.kind = 'windows';
      else p.kind = 'background';
      if (lname === 'explorer') p.kind = 'app';
      const h = this.procCpuHistory.get(p.pid);
      p.cpuAvg = h ? h.reduce((a, b) => a + b, 0) / h.length : p.cpu;
      if (p.path) {
        const d = this.descCache.get(p.path);
        if (d) { p.desc = d.desc; p.company = d.company; }
        else if (!this.descPending.has(p.path)) { this.descPending.add(p.path); newPaths.push(p.path); }
      }
      // Session-long usage per app (by executable name)
      const key = lname;
      const u = this.appUsage.get(key) || { name: p.name, kind: p.kind, firstSeen: Date.now(), samples: 0, cpuSum: 0, peakMem: 0, curMem: 0, curCpu: 0, lastSeen: 0, seenAt: 0, desc: null };
      if (u.seenAt !== ts0(this)) { u.curMem = 0; u.curCpu = 0; u.seenAt = ts0(this); u.samples++; }
      u.curMem += p.mem; u.curCpu += p.cpu; u.kind = p.kind; u.lastSeen = Date.now();
      u.desc = u.desc || p.desc || null;
      u.path = u.path || p.path || null;
      this.appUsage.set(key, u);
    }
    for (const u of this.appUsage.values()) {
      if (u.seenAt === ts0(this)) { u.cpuSum += u.curCpu; u.peakMem = Math.max(u.peakMem, u.curMem); }
    }
    this.processes = list;
    this.emit('processes');
    if (newPaths.length) this.fetchDescriptions(newPaths);
  }

  async fetchDescriptions(paths) {
    try {
      const r = await this.worker.json(DESC_SCRIPT, paths, 30000);
      for (const p of paths) this.descCache.set(p, (r && r[p]) || { desc: null, company: null });
    } catch {
      for (const p of paths) this.descCache.set(p, { desc: null, company: null });
    } finally { for (const p of paths) this.descPending.delete(p); }
  }

  getAppUsage() {
    const now = Date.now();
    return [...this.appUsage.values()]
      .filter((u) => now - u.lastSeen < 10000)
      .map((u) => ({ name: u.name, desc: u.desc, path: u.path, kind: u.kind, avgCpu: u.samples ? u.cpuSum / u.samples : 0, peakMem: u.peakMem, curMem: u.curMem, curCpu: u.curCpu, since: u.firstSeen }))
      .sort((a, b) => b.curMem - a.curMem);
  }

  snapshot() {
    return { live: this.latest, history: this.history, perCoreHistory: this.perCoreHistory };
  }
}

// Per-sample identity (process loop counter) used to reset per-app sums.
function ts0(m) { return m.tick || 0; }

module.exports = { Metrics };
