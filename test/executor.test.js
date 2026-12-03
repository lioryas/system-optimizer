// Decision 0005: every change is validated, refused when it would touch
// protected software, and logged with its undo.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { makeOptimizer, proc } = require('./helpers');

const refuses = async (opt, ps, action, pattern) => {
  await assert.rejects(opt.execute(action), pattern);
  assert.equal(ps.calls.length, 0, 'nothing should run when an action is refused');
};

test('refuses to end protected processes', async () => {
  for (const name of ['lsass', 'MsMpEng', 'SentinelAgent', 'CSFalconService', 'System Optimizer']) {
    const { opt, ps } = makeOptimizer();
    await refuses(opt, ps, { type: 'endProcess', params: { pid: 1234, name } }, /protected/);
  }
});

test('refuses to end the app itself or its parent, whatever the name', async () => {
  const { opt, ps } = makeOptimizer();
  await refuses(opt, ps, { type: 'endProcess', params: { pid: process.pid, name: 'renamed' } }, /protected/);
});

test('refuses to end a group that includes a protected process', async () => {
  const { opt, ps } = makeOptimizer();
  const items = [{ pid: 2001, name: 'chrome' }, { pid: 2002, name: 'SentinelAgent' }];
  await refuses(opt, ps, { type: 'endGroup', params: { items } }, /SentinelAgent is a protected/);
});

test('refuses to change the priority of protected processes', async () => {
  const { opt, ps } = makeOptimizer();
  await refuses(opt, ps, { type: 'setPriority', params: { pid: 1234, name: 'csrss', priority: 'Idle' } }, /protected/);
});

test('memory trim skips protected processes', async () => {
  const processes = [proc(3001, 'chrome'), proc(3002, 'MsMpEng'), proc(3003, 'slack')];
  const { opt, ps } = makeOptimizer({ processes });
  await opt.execute({ type: 'trimMemory', params: { pids: [3001, 3002, 3003, 4, 0] } });
  assert.deepEqual(ps.calls[0].args.pids, [3001, 3003]);
});

test('memory trim with only protected processes does nothing', async () => {
  const { opt, ps } = makeOptimizer({ processes: [proc(3002, 'MsMpEng')] });
  await refuses(opt, ps, { type: 'trimMemory', params: { pids: [3002] } }, /No eligible/);
});

test('rejects malformed requests before running anything', async () => {
  const bad = [
    [{ type: 'endProcess', params: { pid: 4, name: 'x' } }, /Invalid process/],
    [{ type: 'endProcess', params: { pid: '1234', name: 'x' } }, /Invalid process/],
    [{ type: 'setPriority', params: { pid: 1234, name: 'x', priority: 'Realtime' } }, /Invalid priority/],
    [{ type: 'service', params: { name: "x'; Remove-Item C:\\ -Recurse #", state: 'stop' } }, /Invalid service/],
    [{ type: 'service', params: { name: 'Fax', startMode: 'Boot' } }, /Invalid service/],
    [{ type: 'setStartup', params: { location: 'HKLM-Evil', name: 'x', enabled: false } }, /Invalid startup/],
    [{ type: 'setStartup', params: { location: 'HKCU-Run', name: 'x', enabled: 'no' } }, /Invalid startup/],
    [{ type: 'setPowerPlan', params: { guid: 'not-a-guid; shutdown /s' } }, /Invalid power plan/],
    [{ type: 'launch', params: { path: 'C:\\Windows\\System32\\cmd.bat' } }, /Invalid path/],
    [{ type: 'formatDisk', params: {} }, /Unknown action/],
    [null, /Unknown action/],
  ];
  for (const [action, pattern] of bad) {
    const { opt, ps } = makeOptimizer();
    await refuses(opt, ps, action, pattern);
  }
});

test('refuses to remove security software from startup, but allows turning it back on', async () => {
  const { opt, ps } = makeOptimizer();
  await refuses(opt, ps, { type: 'setStartup', params: { location: 'HKLM-Run', name: 'SentinelOne', enabled: false } }, /security/);
  await opt.execute({ type: 'setStartup', params: { location: 'HKLM-Run', name: 'SentinelOne', enabled: true } });
  assert.equal(ps.calls.length, 1);
});

test('refuses to stop or weaken security services, but allows starting them', async () => {
  for (const params of [
    { name: 'WinDefend', state: 'stop' },
    { name: 'Sense', startMode: 'Disabled' },
    { name: 'SentinelAgent', startMode: 'Manual' },
    { name: 'mpssvc', state: 'restart' },
  ]) {
    const { opt, ps } = makeOptimizer();
    await refuses(opt, ps, { type: 'service', params }, /security service/);
  }
  const { opt, ps } = makeOptimizer();
  await opt.execute({ type: 'service', params: { name: 'WinDefend', state: 'start', startMode: 'Automatic' } });
  assert.ok(ps.calls.some((c) => c.kind === 'serviceSet'));
});

test('a service change records how to restore the previous state', async () => {
  const { opt, ps } = makeOptimizer({ responses: { serviceGet: { state: 'Running', startMode: 'AutomaticDelayed' } } });
  const r = await opt.execute({ type: 'service', params: { name: 'SysMain', startMode: 'Manual', state: 'stop' } });
  assert.deepEqual(r.entry.undo.params, { name: 'SysMain', startMode: 'AutomaticDelayed', state: 'start' });
  assert.equal(r.entry.admin, true);
  assert.ok(ps.calls.find((c) => c.kind === 'serviceSet').elevated, 'service changes run elevated');
});

test('startup changes undo by flipping back, and machine-wide ones ask for admin', async () => {
  const { opt, ps } = makeOptimizer();
  const user = await opt.execute({ type: 'setStartup', params: { location: 'HKCU-Run', name: 'Spotify', enabled: false } });
  assert.deepEqual(user.entry.undo.params, { location: 'HKCU-Run', name: 'Spotify', enabled: true });
  assert.equal(ps.calls[0].elevated, false);
  const machine = await opt.execute({ type: 'setStartup', params: { location: 'HKLM-Run', name: 'Steam', enabled: false } });
  assert.equal(machine.entry.admin, true);
  assert.equal(ps.calls[1].elevated, true);
});

test('ending an app outside Windows can be undone by reopening it', async () => {
  const { opt } = makeOptimizer({ responses: { getProc: { name: 'slack', priority: 'Normal', path: 'C:\\Users\\me\\AppData\\Local\\slack\\slack.exe' } } });
  const r = await opt.execute({ type: 'endProcess', params: { pid: 5000, name: 'slack' } });
  assert.equal(r.entry.undo.type, 'launch');
});

test('every change is saved to history, newest first, capped at 500', async () => {
  const { opt, dataDir } = makeOptimizer();
  opt.history = Array.from({ length: 500 }, (_, i) => ({ id: `old-${i}` }));
  await opt.execute({ type: 'setStartup', params: { location: 'HKCU-Run', name: 'Discord', enabled: false } });
  assert.equal(opt.history.length, 500);
  assert.match(opt.history[0].title, /Discord/);
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'history.json'), 'utf8'));
  assert.equal(saved[0].id, opt.history[0].id);
});

test('undo runs the recorded action once and marks the entry undone', async () => {
  const { opt, ps } = makeOptimizer();
  const r = await opt.execute({ type: 'setStartup', params: { location: 'HKCU-Run', name: 'Discord', enabled: false } });
  await opt.undo(r.entry.id);
  assert.equal(ps.calls[1].args.enabled, true);
  assert.equal(opt.history[0].undone, true);
  assert.equal(opt.history.length, 1, 'undo itself is not logged as a new change');
  await assert.rejects(opt.undo(r.entry.id), /Nothing to undo/);
});
