// PowerShell helpers: a persistent worker shell for frequent queries, one-off
// shells for actions, and an elevated (UAC) runner for admin-only actions.
// All user-supplied values are passed as base64 JSON, never spliced into code.
const { spawn, execFile } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PS = 'powershell.exe';
const BASE_ARGS = ['-NoProfile', '-NoLogo', '-NonInteractive', '-ExecutionPolicy', 'Bypass'];

const b64u16 = (s) => Buffer.from(s, 'utf16le').toString('base64');
const b64json = (o) => Buffer.from(JSON.stringify(o ?? null), 'utf8').toString('base64');

// Prelude that decodes params into $A for every script.
function withArgs(script, args) {
  return `$ProgressPreference='SilentlyContinue'; $ErrorActionPreference='Stop';
$A = ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64json(args)}')) | ConvertFrom-Json)
${script}`;
}

class PSWorker {
  constructor() {
    this.queue = [];
    this.busy = false;
    this.buf = '';
    this.current = null;
    this.start();
  }
  start() {
    this.proc = spawn(PS, [...BASE_ARGS, '-Command', '-'], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdin.write("[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ProgressPreference='SilentlyContinue'\n");
    this.proc.stdout.on('data', (d) => this.onData(d));
    this.proc.stderr.on('data', () => {});
    this.proc.on('exit', () => {
      const cur = this.current;
      this.current = null;
      this.busy = false;
      if (cur) cur.reject(new Error('PowerShell worker exited'));
      if (!this.closed) setTimeout(() => { this.start(); this.pump(); }, 500);
    });
  }
  onData(d) {
    this.buf += d;
    if (!this.current) return;
    const idx = this.buf.indexOf(this.current.marker);
    if (idx === -1) return;
    const out = this.buf.slice(0, idx);
    this.buf = this.buf.slice(idx + this.current.marker.length).replace(/^\r?\n/, '');
    const cur = this.current;
    clearTimeout(cur.timer);
    this.current = null;
    this.busy = false;
    try {
      const t = out.trim();
      const parsed = t ? JSON.parse(t) : null;
      if (parsed && parsed.__error) cur.reject(new Error(parsed.__error));
      else cur.resolve(parsed && '__data' in parsed ? parsed.__data : parsed);
    } catch (e) {
      cur.reject(new Error('Bad JSON from PowerShell: ' + out.slice(0, 300)));
    }
    this.pump();
  }
  json(script, args, timeout = 30000) {
    return new Promise((resolve, reject) => {
      this.queue.push({ script, args, timeout, resolve, reject });
      this.pump();
    });
  }
  pump() {
    if (this.busy || !this.queue.length || !this.proc || this.proc.exitCode !== null) return;
    const job = this.queue.shift();
    const marker = `<<<SYSOPT-${crypto.randomBytes(6).toString('hex')}>>>`;
    const body = `try { $__r = & { ${withArgs(job.script, job.args)} }; @{ __data = $__r } | ConvertTo-Json -Depth 8 -Compress } catch { @{ __error = $_.Exception.Message } | ConvertTo-Json -Compress }`;
    this.busy = true;
    this.buf = '';
    job.marker = marker;
    job.timer = setTimeout(() => {
      // Hung query: kill the worker; exit handler rejects and restarts.
      try { this.proc.kill(); } catch {}
    }, job.timeout);
    this.current = job;
    const line = `Invoke-Expression ([Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('${b64u16(body)}'))); Write-Output '${marker}'\n`;
    this.proc.stdin.write(line);
  }
  close() {
    this.closed = true;
    try { this.proc.kill(); } catch {}
  }
}

// One-off shell (used for actions so a slow action never blocks live metrics).
function runJson(script, args, timeout = 60000) {
  const body = `try { $__r = & { ${withArgs(script, args)} }; @{ __data = $__r } | ConvertTo-Json -Depth 8 -Compress } catch { @{ __error = $_.Exception.Message } | ConvertTo-Json -Compress }`;
  return new Promise((resolve, reject) => {
    execFile(PS, [...BASE_ARGS, '-EncodedCommand', b64u16(`[Console]::OutputEncoding=[Text.Encoding]::UTF8; ${body}`)],
      { windowsHide: true, timeout, maxBuffer: 64 * 1024 * 1024 },
      (err, stdout, stderr) => {
        const t = (stdout || '').trim();
        if (!t) return reject(new Error((stderr || (err && err.message) || 'No output').trim()));
        try {
          const p = JSON.parse(t);
          if (p && p.__error) reject(new Error(p.__error)); else resolve(p ? p.__data : null);
        } catch { reject(new Error('Bad JSON: ' + t.slice(0, 300))); }
      });
  });
}

let elevatedCache = null;
async function isElevated() {
  if (elevatedCache === null) {
    try {
      elevatedCache = !!(await runJson("([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)"));
    } catch { elevatedCache = false; }
  }
  return elevatedCache;
}

// Runs a script as administrator. If the app is already elevated it runs
// directly; otherwise Windows shows a UAC prompt for this one action.
async function runElevatedJson(script, args) {
  if (await isElevated()) return runJson(script, args);
  const resultFile = path.join(os.tmpdir(), `aitm-${crypto.randomBytes(8).toString('hex')}.json`);
  const rf = resultFile.replace(/'/g, "''");
  const inner = `[Console]::OutputEncoding=[Text.Encoding]::UTF8
try { $__r = & { ${withArgs(script, args)} }; @{ __data = $__r } | ConvertTo-Json -Depth 8 -Compress | Set-Content -Encoding UTF8 -LiteralPath '${rf}' }
catch { @{ __error = $_.Exception.Message } | ConvertTo-Json -Compress | Set-Content -Encoding UTF8 -LiteralPath '${rf}' }`;
  const launcher = `try { $p = Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand','${b64u16(inner)}'; $p.ExitCode } catch { throw 'Administrator permission was declined.' }`;
  await runJson(launcher, null, 180000);
  let raw;
  try { raw = fs.readFileSync(resultFile, 'utf8').replace(/^﻿/, '').trim(); } catch { throw new Error('The elevated action did not report a result.'); }
  try { fs.unlinkSync(resultFile); } catch {}
  const p = JSON.parse(raw);
  if (p && p.__error) throw new Error(p.__error);
  return p ? p.__data : null;
}

module.exports = { PSWorker, runJson, runElevatedJson, isElevated };
