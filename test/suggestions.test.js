// The suggestion rules: what the Optimize page offers for a given PC state.
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeOptimizer, proc } = require('./helpers');

const byPrefix = (list, prefix) => list.filter((s) => s.id.startsWith(prefix));

test('services are only ever suggested for Manual, never Disabled (decision 0004)', async () => {
  const services = [
    { name: 'SysMain', display: 'SysMain', state: 'Running', startMode: 'Automatic', pid: 900 },
    { name: 'DiagTrack', display: 'Connected User Experiences', state: 'Stopped', startMode: 'Automatic' },
    { name: 'Fax', display: 'Fax', state: 'Stopped', startMode: 'Manual' }, // already Manual: skipped
    { name: 'WinDefend', display: 'Microsoft Defender', state: 'Running', startMode: 'Automatic' }, // not a candidate
  ];
  const { opt } = makeOptimizer({ processes: [proc(100, 'chrome')], responses: { services } });
  const svc = byPrefix(await opt.suggestions(), 'svc-');
  assert.deepEqual(svc.map((s) => s.id).sort(), ['svc-DiagTrack', 'svc-SysMain']);
  for (const s of svc) assert.equal(s.action.params.startMode, 'Manual');
  assert.equal(svc.find((s) => s.id === 'svc-SysMain').action.params.state, 'stop');
});

test('startup suggestions skip security, drivers and company tools', async () => {
  const startup = [
    { location: 'HKCU-Run', scope: 'user', name: 'Spotify', command: '"C:\\Users\\me\\AppData\\Roaming\\Spotify\\Spotify.exe" /background', enabled: true },
    { location: 'HKLM-Run', scope: 'machine', name: 'SentinelAgent', command: 'C:\\Program Files\\SentinelOne\\SentinelUI.exe', enabled: true },
    { location: 'HKCU-Run', scope: 'user', name: 'OneDrive', command: 'OneDrive.exe /background', enabled: true },
    { location: 'HKCU-Run', scope: 'user', name: 'Discord', command: 'Update.exe --processStart Discord.exe', enabled: false }, // already off
  ];
  const { opt } = makeOptimizer({ processes: [proc(100, 'chrome')], responses: { startup } });
  const st = byPrefix(await opt.suggestions(), 'startup-');
  assert.deepEqual(st.map((s) => s.action.params.name), ['Spotify']);
  assert.equal(st[0].action.params.enabled, false);
});

test('suggests quitting a heavy idle background app, never a protected one', async () => {
  const processes = [
    proc(200, 'SentinelAgent', { mem: 900e6 }),
    proc(201, 'System Optimizer', { mem: 600e6 }),
    proc(202, 'GameLauncher', { mem: 700e6 }),
    proc(203, 'slack', { mem: 800e6, title: 'Slack' }), // has a window: not background
  ];
  const { opt } = makeOptimizer({ processes });
  const quit = byPrefix(await opt.suggestions(), 'end-');
  assert.deepEqual(quit.map((s) => s.action.params.name), ['GameLauncher']);
  assert.equal(quit[0].risk, 'medium');
});

test('memory trim is offered only when memory is high, and never lists protected processes', async () => {
  const processes = [proc(300, 'helper', { mem: 250e6 }), proc(301, 'updater', { mem: 200e6 }), proc(302, 'MsMpEng', { mem: 400e6 })];
  const low = makeOptimizer({ processes, memUsedPct: 40 });
  assert.equal(byPrefix(await low.opt.suggestions(), 'trim-').length, 0);
  const high = makeOptimizer({ processes, memUsedPct: 80 });
  const [trim] = byPrefix(await high.opt.suggestions(), 'trim-');
  assert.deepEqual(trim.action.params.pids.sort(), [300, 301]);
});

test('dismissed suggestions stay hidden until restored', async () => {
  const processes = [proc(202, 'GameLauncher', { mem: 700e6 })];
  const { opt } = makeOptimizer({ processes });
  const [first] = byPrefix(await opt.suggestions(), 'end-');
  opt.dismiss(first.id);
  assert.equal(byPrefix(await opt.suggestions(), 'end-').length, 0);
  opt.resetDismissed();
  assert.equal(byPrefix(await opt.suggestions(), 'end-').length, 1);
});

test('every suggested action passes the executor\'s own validation', async () => {
  const processes = [proc(202, 'GameLauncher', { mem: 700e6 }), proc(300, 'helper', { mem: 400e6 })];
  const responses = {
    services: [{ name: 'SysMain', display: 'SysMain', state: 'Running', startMode: 'Automatic' }],
    startup: [{ location: 'HKCU-Run', scope: 'user', name: 'Spotify', command: 'Spotify.exe', enabled: true }],
    powerPlans: [{ guid: 'a1841308-3541-4fab-bc81-f71556f20b4a', name: 'Power saver', active: true }, { guid: '381b4222-f694-41f0-9685-ff5bb260df2e', name: 'Balanced', active: false }],
  };
  const { opt } = makeOptimizer({ processes, responses, memUsedPct: 80 });
  const list = (await opt.suggestions()).filter((s) => s.action);
  assert.ok(list.length >= 5, `expected several suggestions, got ${list.map((s) => s.id)}`);
  for (const s of list) {
    // Run each one against a fresh optimizer with the same state; none may be refused.
    const fresh = makeOptimizer({ processes, responses, memUsedPct: 80 });
    await assert.doesNotReject(fresh.opt.execute(s.action), `${s.id} was refused`);
  }
});
