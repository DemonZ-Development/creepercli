'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { renderTop, runTop, sampleMetrics, pushSample } = require('../src/top');
const { visibleLength } = require('../src/formatters');
const theme = require('../src/theme');

const SNAPSHOT = {
  stats: {
    uptimeMs: 3723000,
    memory: { heapUsed: 536870912, heapTotal: 1073741824, heapMax: 2147483648 },
    disk: { used: 10737418240, total: 107374182400, usable: 96636764160 },
    cpu: { load: 2.5, processCpuPercent: 12.3 },
    jvm: { javaVersion: '21', availableProcessors: 4 },
  },
  tps: { tps1m: 19.8, tps5m: 19.5, tps15m: 19.2, tickMs: 4.2 },
};

function resetTheme() {
  theme.configure({ theme: 'creeper', color: false, ascii: false, stream: null });
}

test('sampleMetrics and pushSample', async (t) => {
  await t.test('extracts numeric metrics', () => {
    assert.deepEqual(sampleMetrics(SNAPSHOT), { tps: 19.8, cpu: 12.3 });
    assert.deepEqual(sampleMetrics({ stats: {}, tps: {} }), { tps: null, cpu: null });
    assert.deepEqual(sampleMetrics(null), { tps: null, cpu: null });
  });

  await t.test('caps history length', () => {
    const history = { tps: [], cpu: [] };
    for (let i = 0; i < 5; i++) {
      pushSample(history, { tps: { tps1m: 18 + i * 0.1 }, stats: { cpu: { processCpuPercent: 10 + i } } }, 3);
    }
    assert.deepEqual(history.tps, [18.2, 18.3, 18.4]);
    assert.deepEqual(history.cpu, [12, 13, 14]);
    pushSample(history, { tps: {}, stats: {} }, 3);
    assert.equal(history.tps.length, 3);
  });
});

test('renderTop framed dashboard', async (t) => {
  t.afterEach(resetTheme);

  await t.test('renders aligned dashboard with history sparklines', () => {
    resetTheme();
    const out = renderTop(SNAPSHOT, {
      history: { tps: [18, 19, 20, 19.5, 19.8], cpu: [10, 20, 15, 12.3] },
      endpoint: 'localhost:45678',
      refreshMs: 2000,
      width: 80,
    });
    const lines = out.split('\n');
    for (const line of lines) {
      assert.equal(visibleLength(line), 80, `misaligned line: ${line}`);
    }
    assert.match(out, /CreeperCLI top · localhost:45678/);
    assert.match(out, /TPS:/);
    assert.match(out, /Smooth/);
    assert.match(out, /TPS history/);
    assert.match(out, /Process CPU/);
    assert.match(out, /12\.3%/);
    assert.match(out, /Uptime/);
    assert.match(out, /Memory heap/);
    assert.match(out, /Disk \(root\)/);
    assert.match(out, /q quit/);
    assert.match(out, /2000ms refresh/);
    assert.ok(out.includes('█'));
    assert.ok(!out.includes('\x1b['));
  });

  await t.test('supports narrow widths, ASCII frames, and missing metrics', () => {
    theme.configure({ theme: 'creeper', color: false, ascii: true, stream: null });
    const out = renderTop({ stats: {}, tps: {} }, { history: { tps: [], cpu: [] }, width: 60 });
    for (const line of out.split('\n')) {
      assert.equal(visibleLength(line), 60);
    }
    assert.match(out, /CreeperCLI top/);
    assert.match(out, /collecting/);
    for (const line of out.split('\n')) {
      const plain = line.replace(/─/g, '-');
      assert.equal(plain, line);
    }
    assert.ok(out.includes('+'));
    assert.ok(out.includes('|'));
  });

  await t.test('renders colored output when enabled', () => {
    theme.configure({ theme: 'nether', color: true, ascii: false, stream: null });
    const out = renderTop(SNAPSHOT, { history: { tps: [19], cpu: [10] }, width: 80 });
    assert.match(out, /\x1b\[38;2;/);
    assert.match(out, /\x1b\[1m/);
  });
});

test('runTop prints one snapshot when output is not a TTY', async () => {
  resetTheme();
  let calls = 0;
  const client = {
    host: 'srv',
    port: 45678,
    async request(action) {
      assert.equal(action, 'monitor.top');
      calls++;
      return SNAPSHOT;
    },
  };
  let written = '';
  const output = {
    isTTY: false,
    write(chunk) {
      written += chunk;
      return true;
    },
  };
  await runTop(client, 1000, { output });
  assert.equal(calls, 1);
  assert.match(written, /CreeperCLI top · srv:45678/);
  assert.match(written, /TPS:/);
  assert.match(written, /Memory heap/);
});
