// Test doubles: a fake PowerShell runner and fake live metrics, so the
// optimizer's rules can be tested without touching Windows.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Optimizer } = require('../electron/optimizer');

// Recognize which PowerShell script the optimizer is trying to run.
function kindOf(script) {
  if (script.includes('sc.exe config')) return 'serviceSet';
  if (script.includes('Service not found')) return 'serviceGet';
  if (script.includes('Win32_Service -Property')) return 'services';
  if (script.includes('Set-ItemProperty')) return 'startupSet';
  if (script.includes('$out = @()')) return 'startup';
  if (script.includes('powercfg /setactive')) return 'powerSet';
  if (script.includes('powercfg /list')) return 'powerPlans';
  if (script.includes('SysOpt.Mem')) return 'trim';
  if (script.includes('Stop-Process') && script.includes('$A.items')) return 'endMany';
  if (script.includes('Stop-Process')) return 'end';
  if (script.includes('PriorityClass = $A.priority')) return 'setPriority';
  if (script.includes('Get-Process -Id $A.pid')) return 'getProc';
  if (script.includes('Start-Process -FilePath $A.path')) return 'launch';
  return 'unknown';
}

const DEFAULTS = {
  services: [],
  startup: [],
  powerPlans: [{ guid: '381b4222-f694-41f0-9685-ff5bb260df2e', name: 'Balanced', active: true }],
  serviceGet: { state: 'Running', startMode: 'Automatic' },
  getProc: { name: 'app', priority: 'Normal', path: 'C:\\Program Files\\App\\app.exe' },
  trim: { freed: 200e6, ok: 2, fail: 0 },
  endMany: { ok: 1, path: 'C:\\Program Files\\App\\app.exe' },
};

function fakePs(responses = {}) {
  const calls = [];
  const run = (elevated) => async (script, args) => {
    const kind = kindOf(script);
    calls.push({ kind, args, elevated });
    const r = kind in responses ? responses[kind] : DEFAULTS[kind];
    return typeof r === 'function' ? r(args) : r === undefined ? 'ok' : r;
  };
  return { calls, runJson: run(false), runElevatedJson: run(true) };
}

// A process row as metrics.js produces it.
const proc = (pid, name, extra = {}) => ({ pid, name, mem: 50e6, cpuAvg: 0, title: '', kind: 'background', session: 1, priority: 8, ...extra });

function fakeMetrics({ processes = [], memUsedPct = 70, cores = 8, cpu = [] } = {}) {
  const total = 16e9;
  return {
    latest: { cores, mem: { total, used: (total * memUsedPct) / 100, committed: 10e9, commitLimit: 30e9 }, battery: null },
    processes,
    history: { cpu },
    procCpuHistory: new Map(),
  };
}

function makeOptimizer({ processes, responses, memUsedPct } = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sysopt-test-'));
  const ps = fakePs(responses);
  const metrics = fakeMetrics({ processes, memUsedPct });
  const opt = new Optimizer({ metrics, dataDir, ps });
  return { opt, ps, metrics, dataDir };
}

module.exports = { fakePs, fakeMetrics, makeOptimizer, proc };
