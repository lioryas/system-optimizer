// Decision 0003 and risks R4/R5: system, security and IT-management software
// is recognized and never offered for ending, trimming or startup removal.
const test = require('node:test');
const assert = require('node:assert/strict');
const { PROTECTED, STARTUP_KEEP, SECURITY_AGENT, SERVICE_CANDIDATES, isSecurityService } = require('../electron/optimizer');

test('the app protects its own processes (R5 regression)', () => {
  assert.ok(PROTECTED.test('System Optimizer'));
  assert.ok(PROTECTED.test('system optimizer'));
});

test('Windows core processes are protected', () => {
  for (const n of ['System', 'Registry', 'smss', 'csrss', 'wininit', 'winlogon', 'services', 'lsass', 'svchost', 'dwm', 'explorer', 'Memory Compression', 'audiodg', 'spoolsv']) {
    assert.ok(PROTECTED.test(n), `${n} should be protected`);
  }
});

test('security, VPN and IT-management agents are protected', () => {
  const agents = [
    'MsMpEng', 'NisSrv', 'SecurityHealthService', 'MsSense', 'SenseIR', // Microsoft Defender
    'SentinelAgent', 'SentinelServiceHost', 'SentinelUI', // SentinelOne
    'CSFalconService', 'CSFalconContainer', // CrowdStrike
    'ZSATunnel', 'ZSAService', 'Zscaler', // Zscaler
    'vpnagent', 'vpnui', 'PanGPS', 'PanGPA', 'FortiClient', 'FortiTray', // VPN clients
    'IntuneManagementExtension', 'CcmExec', 'A1Agent', 'action1_agent', // device management
  ];
  for (const n of agents) assert.ok(PROTECTED.test(n), `${n} should be protected`);
});

test('ordinary apps are not protected', () => {
  for (const n of ['chrome', 'msedge', 'slack', 'Spotify', 'notepad', 'Code', 'OneDrive', 'node']) {
    assert.ok(!PROTECTED.test(n), `${n} should not be protected`);
  }
});

test('the list matches whole names only', () => {
  // "explorer" is protected; an app whose name merely contains it is not.
  assert.ok(!PROTECTED.test('explorer-helper'));
  assert.ok(!PROTECTED.test('mysvchost'));
});

test('startup entries for drivers, security and company tools are kept', () => {
  for (const entry of ['SecurityHealth', 'SentinelAgent "C:\\Program Files\\SentinelOne\\Sentinel Agent\\SentinelUI.exe"', 'OneDrive', 'Teams', 'RtkAudUService', 'Zscaler', 'GlobalProtect', 'Cisco AnyConnect']) {
    assert.ok(STARTUP_KEEP.test(entry), `${entry} should be kept`);
  }
  for (const entry of ['Spotify', 'Discord', 'Steam', 'EpicGamesLauncher']) {
    assert.ok(!STARTUP_KEEP.test(entry), `${entry} may be suggested`);
  }
});

test('security agents are recognized by name', () => {
  for (const n of ['SentinelOne', 'CrowdStrike Falcon', 'Zscaler', 'GlobalProtect', 'FortiClient', 'Netskope', 'Windows Defender']) {
    assert.ok(SECURITY_AGENT.test(n), `${n} should be a security agent`);
  }
});

test('Windows security services are recognized', () => {
  for (const n of ['WinDefend', 'WdNisSvc', 'Sense', 'SecurityHealthService', 'wscsvc', 'mpssvc', 'SentinelAgent', 'CSFalconService']) {
    assert.ok(isSecurityService(n), `${n} should be a security service`);
  }
});

test('no suggested service is a security service', () => {
  for (const name of Object.keys(SERVICE_CANDIDATES)) {
    assert.ok(!isSecurityService(name), `${name} is on the suggestion list but looks like a security service`);
  }
});
