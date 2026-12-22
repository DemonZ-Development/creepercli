'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { doctor, runDoctor, formatDoctor } = require('../src/commands/doctor');
const theme = require('../src/theme');

function makeClient(overrides = {}) {
  const responses = {
    ping: () => ({ protocol: 1, pluginVersion: '1.2.0' }),
    'auth.whoami': () => ({ username: 'admin', cwd: '/', totpEnabled: true, expiresInSeconds: 1200 }),
    'monitor.stats': () => ({
      uptimeMs: 90061000,
      memory: { heapUsed: 512, heapMax: 1024 },
      disk: { used: 30, total: 100 },
    }),
    'monitor.tps': () => ({ tps1m: 20, tps5m: 20, tps15m: 20, tickMs: 4 }),
    ...overrides,
  };
  return {
    async request(action) {
      const fn = responses[action];
      if (!fn) throw new Error(`Unexpected request: ${action}`);
      return fn();
    },
  };
}

function resetTheme() {
  theme.configure({ theme: 'creeper', color: false, ascii: false, stream: null });
}

test('runDoctor passes all probes with a healthy server', async () => {
  resetTheme();
  const report = await runDoctor({ client: makeClient(), cfg: { host: 'localhost', port: 45678 } });
  assert.equal(report.ok, true);
  assert.equal(report.passed, 4);
  assert.equal(report.failed, 0);
  assert.deepEqual(report.results.map((r) => r.name), ['Connectivity', 'Session', 'Stats', 'TPS']);
  assert.ok(report.results.every((r) => r.ok));
  assert.match(report.results[0].detail, /protocol v1/);
  assert.match(report.results[0].detail, /plugin v1\.2\.0/);
  assert.match(report.results[1].detail, /admin/);
  assert.match(report.results[1].detail, /2FA on/);
  assert.match(report.results[2].detail, /50%/);
  assert.match(report.results[3].detail, /20\.0/);
  assert.ok(report.results.every((r) => typeof r.ms === 'number'));
});

test('runDoctor reports protocol mismatch and failing probes', async () => {
  resetTheme();
  const report = await runDoctor({
    client: makeClient({
      ping: () => ({ protocol: 2, pluginVersion: '2.0.0' }),
      'monitor.tps': () => { throw new Error('tps unavailable'); },
    }),
  });
  assert.equal(report.ok, false);
  assert.equal(report.failed, 2);
  assert.equal(report.passed, 2);
  const ping = report.results.find((r) => r.name === 'Connectivity');
  assert.equal(ping.ok, false);
  assert.match(ping.detail, /Protocol mismatch/);
  const tps = report.results.find((r) => r.name === 'TPS');
  assert.equal(tps.ok, false);
  assert.match(tps.detail, /tps unavailable/);
});

test('formatDoctor renders checklist with marks', () => {
  resetTheme();
  const okReport = {
    ok: true,
    passed: 1,
    failed: 0,
    results: [{ name: 'Connectivity', ok: true, detail: 'protocol v1', ms: 5 }],
  };
  const okText = formatDoctor(okReport, { cfg: { host: 'localhost', port: 45678 } });
  assert.match(okText, /CreeperCLI doctor · localhost:45678/);
  assert.match(okText, /✔/);
  assert.match(okText, /Connectivity/);
  assert.match(okText, /All 1 checks passed/);

  const badReport = {
    ok: false,
    passed: 0,
    failed: 1,
    results: [{ name: 'TPS', ok: false, detail: 'boom', ms: 3 }],
  };
  const badText = formatDoctor(badReport, {});
  assert.match(badText, /✖/);
  assert.match(badText, /1 of 1 checks failed/);
  assert.match(badText, /\(3ms\)/);
  assert.ok(!badText.includes('\x1b['));
});

test('doctor command prints report and returns status code', async () => {
  resetTheme();
  const logs = [];
  const orig = console.log;
  console.log = (...args) => logs.push(args.join(' '));
  try {
    const healthy = await doctor({ client: makeClient(), cfg: { host: 'localhost', port: 45678 } });
    assert.equal(healthy, 0);
    assert.match(logs.join('\n'), /All 4 checks passed/);
    const failing = await doctor({
      client: makeClient({ 'monitor.stats': () => { throw new Error('no stats'); } }),
      cfg: { host: 'localhost', port: 45678 },
    });
    assert.equal(failing, 1);
    assert.match(logs.join('\n'), /1 of 4 checks failed/);
  } finally {
    console.log = orig;
  }
});
