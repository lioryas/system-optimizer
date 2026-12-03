// Optimizer: inventories (services, startup apps, power plans), the action
// executor (validated, logged, undoable) and the suggestion engine.
const fs = require('fs');
const path = require('path');

// Never offered for ending/trimming/deprioritizing, and refused if requested.
const PROTECTED = /^(system|registry|smss|csrss|wininit|winlogon|services|lsass|lsaiso|svchost|fontdrvhost|dwm|memory compression|secure system|explorer|sihost|ctfmon|audiodg|msmpeng|nissrv|securityhealthservice|mssense|sense.*|sentinel.*|csfalcon.*|cyserver|cytray|zsa.*|zscaler.*|vpnagent|vpnui|pangp.*|forti.*|intunemanagementextension|a1agent|action1.*|ccmexec|wudfhost|spoolsv|conhost|ai task manager|system optimizer)$/i;
// Startup entries that are drivers, security or corporate agents: not suggested.
const STARTUP_KEEP = /(securityhealth|windows ?defender|realtek|rtk|rthdvcpl|igfx|intel|nvidia|amd|radeon|synaptics|elan|etd|bluetooth|sentinel|crowdstrike|zscaler|cisco|anyconnect|globalprotect|forti|intune|onedrive|teams|okta|vpn|warp|cloudflare|anydesk|globalprotect|netskope|dell|lenovo|hp |hpaudio|waves|maxxaudio|dolby)/i;
// Security and IT-management software: the executor refuses to weaken it
// (disable at startup, stop, or change its startup type), even on a direct request.
const SECURITY_AGENT = /(securityhealth|windows ?defender|msmpeng|sentinel|crowdstrike|csfalcon|cyserver|cortex|zscaler|zsa|cisco|anyconnect|vpnagent|globalprotect|pangp|forti|intune|netskope|okta|cloudflare ?warp|warp ?svc|action1|a1agent|ccmexec)/i;
// Windows security services, matched by exact service name.
const SECURITY_SERVICES = /^(windefend|wdnissvc|wdfilter|wdboot|sense|securityhealthservice|wscsvc|mpssvc|bfe|sgrmbroker)$/i;
const isSecurityService = (name) => SECURITY_SERVICES.test(name) || SECURITY_AGENT.test(name);

const SERVICE_CANDIDATES = {
  DiagTrack: { why: 'Sends diagnostic and usage telemetry to Microsoft.', risk: 'low', note: 'Your company may manage this through policy.' },
  dmwappushservice: { why: 'Routes WAP push messages used by telemetry.', risk: 'low' },
  MapsBroker: { why: 'Updates offline maps for the Maps app.', risk: 'low' },
  Fax: { why: 'Fax sending and receiving.', risk: 'low' },
  RetailDemo: { why: 'Store demo mode, unused on a work PC.', risk: 'low' },
  XblAuthManager: { why: 'Xbox Live sign-in.', risk: 'low' },
  XblGameSave: { why: 'Xbox cloud game saves.', risk: 'low' },
  XboxNetApiSvc: { why: 'Xbox Live networking.', risk: 'low' },
  XboxGipSvc: { why: 'Xbox accessory management.', risk: 'low' },
  WMPNetworkSvc: { why: 'Windows Media Player network sharing.', risk: 'low' },
  wisvc: { why: 'Windows Insider program.', risk: 'low' },
  WerSvc: { why: 'Windows Error Reporting uploads crash data.', risk: 'low' },
  PcaSvc: { why: 'Program Compatibility Assistant monitors older apps.', risk: 'medium' },
  WSearch: { why: 'Search indexer. Uses CPU and disk while indexing.', risk: 'medium', note: 'Start menu and Outlook search get slower.' },
  SysMain: { why: 'Preloads apps into RAM (SuperFetch). Mostly unneeded on SSDs.', risk: 'medium', note: 'Some apps may open a bit slower.' },
};

const PRIORITIES = ['Idle', 'BelowNormal', 'Normal', 'AboveNormal', 'High'];
const START_MODES = ['Automatic', 'AutomaticDelayed', 'Manual', 'Disabled'];

// ---------- PowerShell scripts ----------
const PS_SERVICES = `
@(Get-CimInstance Win32_Service -Property Name,DisplayName,State,StartMode,ProcessId,Description,DelayedAutoStart,StartName | ForEach-Object {
  @{ name=$_.Name; display=$_.DisplayName; state=$_.State; startMode=$(if ($_.StartMode -eq 'Auto' -and $_.DelayedAutoStart) { 'AutomaticDelayed' } elseif ($_.StartMode -eq 'Auto') { 'Automatic' } else { $_.StartMode }); pid=$_.ProcessId; desc=$_.Description; account=$_.StartName } })`;

const STARTUP_LOCATIONS = `
$base = 'SOFTWARE\\Microsoft\\Windows\\CurrentVersion'
$L = @(
  @{ id='HKCU-Run'; scope='user'; kind='reg'; key="HKCU:\\$base\\Run"; approved="HKCU:\\$base\\Explorer\\StartupApproved\\Run" },
  @{ id='HKLM-Run'; scope='machine'; kind='reg'; key="HKLM:\\$base\\Run"; approved="HKLM:\\$base\\Explorer\\StartupApproved\\Run" },
  @{ id='HKLM-Run32'; scope='machine'; kind='reg'; key="HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run"; approved="HKLM:\\$base\\Explorer\\StartupApproved\\Run32" },
  @{ id='User-Folder'; scope='user'; kind='folder'; key=[Environment]::GetFolderPath('Startup'); approved="HKCU:\\$base\\Explorer\\StartupApproved\\StartupFolder" },
  @{ id='Common-Folder'; scope='machine'; kind='folder'; key=[Environment]::GetFolderPath('CommonStartup'); approved="HKLM:\\$base\\Explorer\\StartupApproved\\StartupFolder" }
)`;

const PS_STARTUP = STARTUP_LOCATIONS + `
$out = @()
foreach ($l in $L) {
  $entries = @()
  if ($l.kind -eq 'reg') {
    $p = Get-ItemProperty -LiteralPath $l.key -ErrorAction SilentlyContinue
    if ($p) { $entries = @($p.PSObject.Properties | Where-Object { $_.Name -notmatch '^PS(Path|ParentPath|ChildName|Drive|Provider)$' } | ForEach-Object { @{ name=$_.Name; command=[string]$_.Value } }) }
  } else {
    $entries = @(Get-ChildItem -LiteralPath $l.key -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne 'desktop.ini' } | ForEach-Object { @{ name=$_.Name; command=$_.FullName } })
  }
  foreach ($e in $entries) {
    $st = $null; try { $st = (Get-ItemProperty -LiteralPath $l.approved -Name $e.name -ErrorAction Stop).($e.name) } catch {}
    $enabled = -not ($st -and ($st[0] % 2 -eq 1))
    $out += @{ location=$l.id; scope=$l.scope; name=$e.name; command=$e.command; enabled=$enabled }
  }
}
$out`;

const PS_SET_STARTUP = STARTUP_LOCATIONS + `
$l = $L | Where-Object { $_.id -eq $A.location } | Select-Object -First 1
if (-not $l) { throw 'Unknown startup location' }
if (-not (Test-Path -LiteralPath $l.approved)) { New-Item -Path $l.approved -Force | Out-Null }
$bytes = [byte[]](@($(if ($A.enabled) { 2 } else { 3 })) + @(0,0,0) + [BitConverter]::GetBytes([DateTime]::Now.ToFileTime()))
Set-ItemProperty -LiteralPath $l.approved -Name $A.name -Value $bytes -Type Binary
'ok'`;

const PS_POWER = `
$cur = (powercfg /getactivescheme) -join ' '
$curGuid = if ($cur -match '([0-9a-fA-F-]{36})') { $Matches[1] } else { $null }
@(powercfg /list | ForEach-Object { if ($_ -match '([0-9a-fA-F-]{36})\\s+\\((.+?)\\)') { @{ guid=$Matches[1]; name=$Matches[2]; active=($Matches[1] -eq $curGuid) } } })`;

const PS_TRIM = `
if (-not ('SysOpt.Mem' -as [type])) { Add-Type -Namespace SysOpt -Name Mem -MemberDefinition @'
[DllImport("kernel32.dll", SetLastError=true)] public static extern IntPtr OpenProcess(int a, bool b, int pid);
[DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);
[DllImport("psapi.dll")] public static extern bool EmptyWorkingSet(IntPtr h);
'@ }
$freed = 0; $ok = 0; $fail = 0
foreach ($id in $A.pids) {
  try {
    $p = Get-Process -Id $id -ErrorAction Stop; $before = $p.WorkingSet64
    $h = [SysOpt.Mem]::OpenProcess(0x0500, $false, $id)
    if ($h -eq [IntPtr]::Zero) { $fail++; continue }
    if ([SysOpt.Mem]::EmptyWorkingSet($h)) { $ok++ } else { $fail++ }
    [void][SysOpt.Mem]::CloseHandle($h)
    $p.Refresh(); $freed += [math]::Max(0, $before - $p.WorkingSet64)
  } catch { $fail++ }
}
@{ freed=$freed; ok=$ok; fail=$fail }`;

const PS_GET_PROC = `$p = Get-Process -Id $A.pid -ErrorAction Stop; @{ name=$p.ProcessName; priority=[string]$p.PriorityClass; path=$p.Path }`;
const PS_SET_PRIORITY = `$p = Get-Process -Id $A.pid -ErrorAction Stop; if ($p.ProcessName -ne $A.name) { throw 'Process has changed since it was selected.' }; $p.PriorityClass = $A.priority; 'ok'`;
const PS_END = `$p = Get-Process -Id $A.pid -ErrorAction Stop; if ($p.ProcessName -ne $A.name) { throw 'Process has changed since it was selected.' }; Stop-Process -Id $A.pid -Force -ErrorAction Stop; 'ok'`;
const PS_END_MANY = `$ok = 0; $path = $null
foreach ($i in $A.items) { try { $p = Get-Process -Id $i.pid -ErrorAction Stop; if ($p.ProcessName -ne $i.name) { continue }; if (-not $path) { $path = $p.Path }; Stop-Process -Id $i.pid -Force -ErrorAction Stop; $ok++ } catch {} }
@{ ok = $ok; path = $path }`;
const PS_LAUNCH = `Start-Process -FilePath $A.path; 'ok'`;
const PS_SERVICE_GET = `$s = Get-CimInstance Win32_Service -Filter ("Name='" + ($A.name -replace "'", "''") + "'"); if (-not $s) { throw 'Service not found' }; @{ state=$s.State; startMode=$(if ($s.StartMode -eq 'Auto' -and $s.DelayedAutoStart) { 'AutomaticDelayed' } elseif ($s.StartMode -eq 'Auto') { 'Automatic' } else { $s.StartMode }) }`;
const PS_SERVICE_SET = `
$n = $A.name
if ($A.startMode) {
  $map = @{ Automatic='auto'; AutomaticDelayed='delayed-auto'; Manual='demand'; Disabled='disabled' }
  $r = & sc.exe config $n start= $map[$A.startMode]; if ($LASTEXITCODE -ne 0) { throw ($r -join ' ') }
}
if ($A.state -eq 'stop') { Stop-Service -Name $n -Force -ErrorAction Stop }
elseif ($A.state -eq 'start') { Start-Service -Name $n -ErrorAction Stop }
elseif ($A.state -eq 'restart') { Restart-Service -Name $n -Force -ErrorAction Stop }
'ok'`;
const PS_SET_POWER = `& powercfg /setactive $A.guid; if ($LASTEXITCODE -ne 0) { throw 'powercfg failed' }; 'ok'`;

// ---------- helpers ----------
const isInt = (n) => Number.isInteger(n) && n > 4;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SVC = /^[\w.\-$@ ]{1,128}$/;
const fmtMB = (b) => (b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.round(b / 1e6) + ' MB');

class Optimizer {
  // `ps` runs PowerShell; tests pass a fake so nothing touches Windows.
  constructor({ metrics, dataDir, ps }) {
    this.metrics = metrics;
    this.ps = ps || require('./ps');
    this.historyFile = path.join(dataDir, 'history.json');
    this.settingsFile = path.join(dataDir, 'optimizer.json');
    this.history = readJson(this.historyFile, []);
    this.settings = readJson(this.settingsFile, { dismissed: [] });
    this.cache = {};
  }

  async cached(key, ttl, fn) {
    const c = this.cache[key];
    if (c && Date.now() - c.t < ttl) return c.v;
    const v = await fn();
    this.cache[key] = { t: Date.now(), v };
    return v;
  }
  invalidate(...keys) { for (const k of keys) delete this.cache[k]; }

  services(force) { if (force) this.invalidate('services'); return this.cached('services', 10000, async () => toArr(await this.ps.runJson(PS_SERVICES))); }
  startup(force) { if (force) this.invalidate('startup'); return this.cached('startup', 10000, async () => toArr(await this.ps.runJson(PS_STARTUP))); }
  powerPlans(force) { if (force) this.invalidate('power'); return this.cached('power', 10000, async () => toArr(await this.ps.runJson(PS_POWER))); }

  // ---------- actions ----------
  // Returns { ok, message, entry }. Every successful action is logged with
  // its undo (or null when nothing needs undoing).
  async execute(action, meta = {}) {
    const { type, params = {} } = action || {};
    let result, undo = null, title = meta.title, admin = false;
    switch (type) {
      case 'trimMemory': {
        const pids = (params.pids || []).filter(isInt).filter((pid) => !this.isProtectedPid(pid)).slice(0, 200);
        if (!pids.length) throw new Error('No eligible processes to trim.');
        const r = await this.ps.runJson(PS_TRIM, { pids });
        result = `Freed ${fmtMB(r.freed || 0)} of working memory from ${r.ok} process${r.ok === 1 ? '' : 'es'}` + (r.fail ? ` (${r.fail} skipped)` : '') + '.';
        title ||= `Trim memory of ${pids.length} process${pids.length === 1 ? '' : 'es'}`;
        break;
      }
      case 'endProcess': {
        const { pid, name } = params;
        if (!isInt(pid) || typeof name !== 'string') throw new Error('Invalid process.');
        if (PROTECTED.test(name) || this.isProtectedPid(pid)) throw new Error(`${name} is a protected system or security process.`);
        const before = await this.ps.runJson(PS_GET_PROC, { pid });
        await this.ps.runJson(PS_END, { pid, name });
        if (before.path && !/\\windows\\/i.test(before.path)) undo = { type: 'launch', params: { path: before.path }, label: `Reopen ${name}` };
        result = `Ended ${name} (PID ${pid}).`;
        title ||= `End ${name}`;
        break;
      }
      case 'endGroup': {
        const items = (params.items || []).filter((i) => isInt(i.pid) && typeof i.name === 'string').slice(0, 300);
        if (!items.length) throw new Error('No processes selected.');
        const bad = items.find((i) => PROTECTED.test(i.name) || this.isProtectedPid(i.pid));
        if (bad) throw new Error(`${bad.name} is a protected system or security process.`);
        const r = await this.ps.runJson(PS_END_MANY, { items });
        const ok = r.ok || 0;
        const relaunch = r.path && !/\\windows\\/i.test(r.path) ? r.path : null;
        if (relaunch) undo = { type: 'launch', params: { path: relaunch }, label: `Reopen ${items[0].name}` };
        result = `Ended ${ok} ${items[0].name} process${ok === 1 ? '' : 'es'}.`;
        title ||= `End ${items[0].name}`;
        break;
      }
      case 'setPriority': {
        const { pid, name, priority } = params;
        if (!isInt(pid) || typeof name !== 'string' || !PRIORITIES.includes(priority)) throw new Error('Invalid priority request.');
        if (PROTECTED.test(name)) throw new Error(`${name} is a protected process.`);
        const before = await this.ps.runJson(PS_GET_PROC, { pid });
        await this.ps.runJson(PS_SET_PRIORITY, { pid, name, priority });
        if (PRIORITIES.includes(before.priority)) undo = { type: 'setPriority', params: { pid, name, priority: before.priority }, label: `Restore ${before.priority} priority` };
        result = `${name} now runs at ${priority} priority (was ${before.priority}).`;
        title ||= `Set ${name} priority to ${priority}`;
        break;
      }
      case 'setStartup': {
        const { location, name, enabled } = params;
        if (!/^(HKCU-Run|HKLM-Run|HKLM-Run32|User-Folder|Common-Folder)$/.test(location) || typeof name !== 'string' || typeof enabled !== 'boolean') throw new Error('Invalid startup item.');
        if (!enabled && SECURITY_AGENT.test(name)) throw new Error(`${name} is security or IT-management software and stays on at sign-in.`);
        admin = /^HKLM|Common/.test(location);
        await (admin ? this.ps.runElevatedJson : this.ps.runJson)(PS_SET_STARTUP, { location, name, enabled });
        this.invalidate('startup');
        undo = { type: 'setStartup', params: { location, name, enabled: !enabled }, label: enabled ? 'Disable again' : 'Re-enable at sign-in' };
        result = `${name} will ${enabled ? 'now' : 'no longer'} start when you sign in.`;
        title ||= `${enabled ? 'Enable' : 'Disable'} startup app ${name}`;
        break;
      }
      case 'service': {
        const { name, startMode, state } = params;
        if (!SVC.test(name || '') || (startMode && !START_MODES.includes(startMode)) || (state && !['stop', 'start', 'restart'].includes(state))) throw new Error('Invalid service request.');
        const weakens = state === 'stop' || state === 'restart' || (startMode && startMode !== 'Automatic' && startMode !== 'AutomaticDelayed');
        if (weakens && isSecurityService(name)) throw new Error(`${name} is a security service and can't be stopped or changed here.`);
        const before = await this.ps.runJson(PS_SERVICE_GET, { name });
        admin = true;
        await this.ps.runElevatedJson(PS_SERVICE_SET, { name, startMode, state });
        this.invalidate('services');
        const wasRunning = before.state === 'Running';
        undo = { type: 'service', params: { name, startMode: startMode ? before.startMode : undefined, state: state === 'stop' && wasRunning ? 'start' : state === 'start' && !wasRunning ? 'stop' : undefined }, label: 'Restore previous service state' };
        result = `${name}: ${[state && `${state === 'stop' ? 'stopped' : state === 'start' ? 'started' : 'restarted'}`, startMode && `startup type ${startMode}`].filter(Boolean).join(', ')}.`;
        title ||= `Change service ${name}`;
        break;
      }
      case 'setPowerPlan': {
        const { guid } = params;
        if (!GUID.test(guid || '')) throw new Error('Invalid power plan.');
        const plans = await this.powerPlans(true);
        const prev = plans.find((p) => p.active);
        await this.ps.runJson(PS_SET_POWER, { guid });
        this.invalidate('power');
        const next = plans.find((p) => p.guid.toLowerCase() === guid.toLowerCase());
        if (prev) undo = { type: 'setPowerPlan', params: { guid: prev.guid }, label: `Switch back to ${prev.name}` };
        result = `Power plan set to ${next ? next.name : guid}.`;
        title ||= `Switch power plan to ${next ? next.name : 'selected plan'}`;
        break;
      }
      case 'launch': {
        if (typeof params.path !== 'string' || !/\.exe$/i.test(params.path)) throw new Error('Invalid path.');
        await this.ps.runJson(PS_LAUNCH, { path: params.path });
        result = `Started ${path.basename(params.path)}.`;
        title ||= `Open ${path.basename(params.path)}`;
        break;
      }
      default:
        throw new Error('Unknown action.');
    }
    const entry = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, t: Date.now(), title, result, action: { type, params }, undo, admin, undone: false, source: meta.source || 'manual' };
    if (!meta.isUndo) { this.history.unshift(entry); this.history = this.history.slice(0, 500); this.saveHistory(); }
    return { ok: true, message: result, entry };
  }

  async undo(id) {
    const e = this.history.find((h) => h.id === id);
    if (!e || !e.undo || e.undone) throw new Error('Nothing to undo for this entry.');
    const r = await this.execute(e.undo, { isUndo: true, title: e.undo.label });
    e.undone = true; e.undoneAt = Date.now();
    this.saveHistory();
    return { ok: true, message: `Undone: ${r.message}` };
  }

  isProtectedPid(pid) {
    if (pid <= 4 || pid === process.pid || pid === process.ppid) return true;
    const p = this.metrics.processes.find((x) => x.pid === pid);
    return p ? PROTECTED.test(p.name) : false;
  }

  dismiss(id) { if (!this.settings.dismissed.includes(id)) this.settings.dismissed.push(id); this.saveSettings(); }
  resetDismissed() { this.settings.dismissed = []; this.saveSettings(); }
  saveHistory() { writeJson(this.historyFile, this.history); }
  saveSettings() { writeJson(this.settingsFile, this.settings); }

  // ---------- suggestions ----------
  async suggestions() {
    const m = this.metrics;
    const live = m.latest;
    const procs = m.processes || [];
    const out = [];
    if (!live || !procs.length) return out;
    const memPct = (100 * live.mem.used) / live.mem.total;
    const cpuHist = m.history.cpu;
    const cpuAvg = cpuHist.length ? cpuHist.reduce((a, b) => a + b, 0) / cpuHist.length : 0;
    const eligible = (p) => !PROTECTED.test(p.name) && !this.isProtectedPid(p.pid);

    // 1. Trim background memory
    const idleBg = procs.filter((p) => eligible(p) && !p.title && p.mem >= 150e6 && p.cpuAvg < 2 && p.session !== 0);
    const idleBytes = idleBg.reduce((a, p) => a + p.mem, 0);
    if (memPct >= 55 && idleBytes >= 300e6) {
      const names = [...new Set(idleBg.sort((a, b) => b.mem - a.mem).map((p) => p.desc || p.name))].slice(0, 4);
      out.push({
        id: 'trim-background', category: 'memory', risk: 'low', admin: false,
        title: 'Free memory held by idle background processes',
        detail: `${idleBg.length} processes are idle but hold ${fmtMB(idleBytes)} of RAM (${names.join(', ')}…). Windows moves their unused pages out of RAM and reloads them if they're needed again. Nothing closes.`,
        impact: { ramBytes: idleBytes * 0.5, label: `Up to ${fmtMB(idleBytes * 0.6)} RAM` },
        action: { type: 'trimMemory', params: { pids: idleBg.map((p) => p.pid) } },
      });
    }

    // 2. Heavy idle background apps you could quit
    const heavy = procs.filter((p) => eligible(p) && p.kind === 'background' && !p.title && p.mem >= 400e6 && p.cpuAvg < 1);
    for (const p of heavy.sort((a, b) => b.mem - a.mem).slice(0, 3)) {
      out.push({
        id: `end-${p.name}-${p.pid}`, category: 'memory', risk: 'medium', admin: false,
        title: `Quit ${p.desc || p.name}`,
        detail: `${p.name} (PID ${p.pid}) has no window, is idle, and uses ${fmtMB(p.mem)}. Ending it releases that RAM. Any unsaved work in it is lost; you can reopen it from the history.`,
        impact: { ramBytes: p.mem, label: `${fmtMB(p.mem)} RAM` },
        action: { type: 'endProcess', params: { pid: p.pid, name: p.name } },
      });
    }

    // 3. Sustained CPU hogs → lower priority
    const hogThreshold = Math.max(8, 100 / live.cores * 1.5);
    for (const p of procs.filter((p) => eligible(p) && p.cpuAvg >= hogThreshold && (m.procCpuHistory.get(p.pid) || []).length >= 6 && (p.priority == null || p.priority >= 8)).sort((a, b) => b.cpuAvg - a.cpuAvg).slice(0, 3)) {
      out.push({
        id: `prio-${p.name}-${p.pid}`, category: 'cpu', risk: 'low', admin: false,
        title: `Lower the priority of ${p.desc || p.name}`,
        detail: `${p.name} has averaged ${p.cpuAvg.toFixed(0)}% of total CPU for the last minute. Below Normal priority keeps it running but lets the apps you're using go first.`,
        impact: { cpu: p.cpuAvg, label: `Smoother foreground (${p.cpuAvg.toFixed(0)}% CPU)` },
        action: { type: 'setPriority', params: { pid: p.pid, name: p.name, priority: 'BelowNormal' } },
      });
    }

    // 4. Power plan
    try {
      const plans = await this.powerPlans();
      const active = plans.find((p) => p.active);
      const onAC = !live.battery || live.battery.status === 2;
      if (active && /saver/i.test(active.name) && onAC) {
        const bal = plans.find((p) => /balanced/i.test(p.name));
        if (bal) out.push({ id: 'power-balanced', category: 'cpu', risk: 'low', admin: false, title: 'Switch from Power saver to Balanced', detail: 'You are plugged in but the CPU is held back by the Power saver plan.', impact: { label: 'Higher CPU clock' }, action: { type: 'setPowerPlan', params: { guid: bal.guid } } });
      } else if (active && /balanced/i.test(active.name) && onAC && cpuAvg > 60) {
        const hp = plans.find((p) => /high performance|ultimate/i.test(p.name));
        if (hp) out.push({ id: 'power-high', category: 'cpu', risk: 'medium', admin: false, title: `Switch to ${hp.name}`, detail: `CPU load has averaged ${cpuAvg.toFixed(0)}%. ${hp.name} keeps clocks up, at the cost of more power and heat.`, impact: { label: 'Faster under load' }, action: { type: 'setPowerPlan', params: { guid: hp.guid } } });
      }
    } catch {}

    // 5. Startup apps
    try {
      const items = await this.startup();
      for (const s of items.filter((s) => s.enabled && !STARTUP_KEEP.test(`${s.name} ${s.command}`))) {
        const exe = (String(s.command).match(/([^\\/"]+?\.exe)/i) || [])[1];
        const running = exe ? procs.filter((p) => p.name.toLowerCase() === exe.replace(/\.exe$/i, '').toLowerCase()) : [];
        // If you have it open in a window, its RAM is your session, not startup cost.
        const open = running.some((p) => p.title);
        const ram = open ? 0 : running.reduce((a, p) => a + p.mem, 0);
        out.push({
          id: `startup-${s.location}-${s.name}`, category: 'startup', risk: 'low', admin: s.scope === 'machine',
          title: `Don't launch ${s.name} at sign-in`,
          detail: `Starts automatically from ${s.location.replace('-', ' ')}${ram ? ` and its background copy uses ${fmtMB(ram)}` : open ? ' (you have it open right now; this only stops the automatic launch)' : ''}. You can still open it yourself.`,
          impact: { ramBytes: 0, label: ram ? `${fmtMB(ram)} RAM at sign-in` : 'Faster sign-in' },
          action: { type: 'setStartup', params: { location: s.location, name: s.name, enabled: false } },
        });
      }
    } catch {}

    // 6. Non-essential services
    try {
      const svcs = await this.services();
      for (const s of svcs) {
        const c = SERVICE_CANDIDATES[s.name];
        if (!c || (s.state !== 'Running' && !/^Automatic/.test(s.startMode))) continue;
        const proc = s.pid ? procs.find((p) => p.pid === s.pid) : null;
        out.push({
          id: `svc-${s.name}`, category: 'services', risk: c.risk, admin: true,
          title: s.state === 'Running' ? `Stop ${s.display} and set it to Manual` : `Set ${s.display} to Manual start`,
          detail: `${c.why}${c.note ? ' ' + c.note : ''} Manual means Windows can still start it when something needs it.`,
          impact: { label: s.state === 'Running' ? `Background ${proc && proc.name !== 'svchost' ? fmtMB(proc.mem) : 'CPU/RAM'}` : 'Not started at boot' },
          action: { type: 'service', params: { name: s.name, startMode: 'Manual', state: s.state === 'Running' ? 'stop' : undefined } },
        });
      }
    } catch {}

    // 7. Advice without an action
    if (live.mem.commitLimit && live.mem.committed / live.mem.commitLimit > 0.85) {
      out.push({ id: 'commit-high', category: 'memory', risk: 'info', admin: false, title: 'Committed memory is close to the limit', detail: `Apps have reserved ${fmtMB(live.mem.committed)} of ${fmtMB(live.mem.commitLimit)}. Close apps you're not using or restart long-running ones, otherwise Windows grows the page file and slows down.`, impact: { label: 'Stability' }, action: null });
    }

    const dismissed = new Set(this.settings.dismissed);
    return out.filter((s) => !dismissed.has(s.id));
  }
}

function toArr(v) { return v == null ? [] : Array.isArray(v) ? v : [v]; }
function readJson(f, d) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } }
function writeJson(f, v) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 2)); } catch {} }

module.exports = { Optimizer, PRIORITIES, START_MODES, PROTECTED, STARTUP_KEEP, SECURITY_AGENT, SERVICE_CANDIDATES, isSecurityService };
