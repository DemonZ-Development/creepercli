'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  humanSize,
  formatDate,
  formatLs,
  formatTree,
  formatStats,
  formatTps,
  tpsBar,
  tpsRole,
  tpsGrade,
  formatMatches,
  formatInfo,
  formatLogLine,
  formatDuration,
  formatSpeed,
  formatEta,
  wrap,
  visibleLength,
} = require('../src/formatters');
const theme = require('../src/theme');

function resetTheme() {
  theme.configure({ theme: 'creeper', color: false, ascii: false, stream: null });
}

test('basic formatting helpers', async (t) => {
  await t.test('humanSize and dates', () => {
    assert.equal(humanSize(-1), '-');
    assert.equal(humanSize(0), '0B');
    assert.equal(humanSize(1024), '1.0K');
    assert.equal(humanSize(1536), '1.5K');
    assert.equal(humanSize(1024 * 1024 * 3.5), '3.5M');
    assert.equal(formatDate(0), '-');
    assert.match(formatDate(Date.UTC(2026, 0, 2, 3, 4)), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  });

  await t.test('duration, speed, and ETA', () => {
    assert.equal(formatDuration(500), '500ms');
    assert.equal(formatDuration(2500), '2.50s');
    assert.equal(formatDuration(65000), '1m 5s');
    assert.equal(formatDuration(-1), '-');
    assert.equal(formatSpeed(2048), '2.0K/s');
    assert.equal(formatSpeed(0), '-');
    assert.equal(formatEta(0.5), '<1s');
    assert.equal(formatEta(30), '30s');
    assert.equal(formatEta(90), '1m 30s');
    assert.equal(formatEta(-1), '-');
  });

  await t.test('wrap respects visible width and ignores ANSI codes', () => {
    assert.equal(visibleLength('\x1b[31mabc\x1b[39m'), 3);
    assert.equal(wrap(['aa', 'bb', 'cc'], 6), 'aa  bb\ncc');
    assert.equal(wrap(['\x1b[31maa\x1b[39m', 'bb'], 6), '\x1b[31maa\x1b[39m  bb');
  });
});

test('file formatters', async (t) => {
  t.afterEach(resetTheme);

  await t.test('ls renders directories, executables, and symlinks', () => {
    resetTheme();
    const entries = [
      { name: 'plugins', isDir: true },
      { name: 'start.sh', perms: '-rwxr-xr-x' },
      { name: 'server.properties', perms: '-rw-r--r--' },
      { name: 'latest.log', link: '/logs/latest.log', perms: '-rw-r--r--' },
    ];
    const short = formatLs(entries, { longFormat: false });
    assert.match(short, /plugins\//);
    assert.match(short, /start\.sh/);
    assert.match(short, /latest\.log -> \/logs\/latest\.log/);
    assert.equal(formatLs([], { longFormat: false }), '(empty)');
    const long = formatLs(entries, { longFormat: true });
    assert.equal(long.split('\n').length, 4);
    assert.match(long, /-rwxr-xr-x/);
    theme.configure({ theme: 'creeper', color: true, ascii: false, stream: null });
    const colored = formatLs(entries, { longFormat: false });
    assert.match(colored, /\x1b\[38;2;/);
    assert.match(colored, /\x1b\[1m/);
  });

  await t.test('tree renders nested nodes and ascii branches', () => {
    resetTheme();
    const nodes = [
      { name: 'plugins', isDir: true, children: [{ name: 'config.yml', isDir: false }] },
      { name: 'server.properties', isDir: false },
    ];
    const unicode = formatTree(nodes);
    assert.equal(unicode, '├── plugins/\n│   └── config.yml\n└── server.properties');
    theme.configure({ theme: 'creeper', color: false, ascii: true, stream: null });
    const ascii = formatTree(nodes);
    assert.equal(ascii, '|-- plugins/\n|   `-- config.yml\n`-- server.properties');
  });

  await t.test('info shows labels', () => {
    resetTheme();
    const info = formatInfo({ path: '/server.properties', isDir: false, perms: '-rw-r--r--', size: 2048, mtime: 0, link: null });
    assert.match(info, /Path/);
    assert.match(info, /server\.properties/);
    assert.match(info, /Perms/);
    assert.match(info, /2\.0K/);
  });
});

test('stats and TPS formatting', async (t) => {
  t.afterEach(resetTheme);

  await t.test('stats includes memory and disk bars when ratios exist', () => {
    resetTheme();
    const out = formatStats({
      uptimeMs: 90061000,
      memory: { heapUsed: 512 * 1024 * 1024, heapTotal: 1024 * 1024 * 1024, heapMax: 2048 * 1024 * 1024 },
      disk: { used: 50, total: 100, usable: 50 },
      cpu: { load: 2.5, processCpuPercent: 12.3 },
      jvm: { javaVersion: '21', availableProcessors: 4 },
    });
    assert.match(out, /Uptime\s+1d 1h 1m/);
    assert.match(out, /Memory heap/);
    assert.match(out, /50%/);
    assert.match(out, /Disk \(root\)/);
    assert.match(out, /Java\s+21/);
    assert.ok(out.includes('█'));
    assert.ok(out.includes('░'));
    theme.configure({ theme: 'creeper', color: true, ascii: false, stream: null });
    const colored = formatStats({ memory: { heapUsed: 900, heapTotal: 900, heapMax: 1000 }, disk: {} });
    assert.match(colored, /\x1b\[38;2;/);
    assert.match(colored, /90%/);
  });

  await t.test('tps grades and bars', () => {
    resetTheme();
    assert.equal(tpsRole(20), 'success');
    assert.equal(tpsRole(16), 'warn');
    assert.equal(tpsRole(12), 'error');
    assert.equal(tpsRole(Number.NaN), 'muted');
    assert.equal(tpsGrade(20), 'Smooth');
    assert.equal(tpsGrade(16), 'Okay');
    assert.equal(tpsGrade(12), 'Lagging');
    assert.equal(tpsGrade(5), 'Critical');
    assert.equal(tpsGrade(Number.NaN), 'Unknown');
    assert.equal(tpsBar(20), '█'.repeat(20));
    assert.equal(tpsBar(0), '░'.repeat(20));
    const line = formatTps({ tps1m: 19.8, tps5m: 19.5, tps15m: 19.2, tickMs: 4.2 });
    assert.match(line, /TPS:/);
    assert.match(line, /19\.8/);
    assert.match(line, /Smooth/);
    assert.match(line, /4\.2ms/);
  });
});

test('matches and log line styling', async (t) => {
  t.afterEach(resetTheme);

  await t.test('highlights grep matches and survives invalid regex', () => {
    resetTheme();
    const plain = formatMatches([{ path: '/a.txt', line: 3, text: 'needle in haystack' }], { pattern: 'needle' });
    assert.equal(plain, '/a.txt:3: needle in haystack');
    theme.configure({ theme: 'creeper', color: true, ascii: false, stream: null });
    const colored = formatMatches([{ path: '/a.txt', line: 3, text: 'Needle needle' }], { pattern: 'needle', caseInsensitive: true });
    assert.match(colored, /\x1b\[38;2;244;114;182m/);
    assert.match(colored, /Needle/);
    assert.doesNotThrow(() => formatMatches([{ path: '/a', line: 1, text: 'data' }], { pattern: '[' }));
    const invalid = formatMatches([{ path: '/a', line: 1, text: 'data' }], { pattern: '[' });
    assert.match(invalid, /data/);
  });

  await t.test('colors log levels and dims stack traces', () => {
    resetTheme();
    const plainError = '[12:00:00] [ERROR] boom';
    assert.equal(formatLogLine(plainError), plainError);
    theme.configure({ theme: 'creeper', color: true, ascii: false, stream: null });
    assert.match(formatLogLine('[ERROR] boom'), /\x1b\[38;2;248;113;113m/);
    assert.match(formatLogLine('[WARN] careful'), /\x1b\[38;2;251;191;36m/);
    assert.match(formatLogLine('    at com.example.Main.run(Main.java:10)'), /\x1b\[2m/);
    assert.match(formatLogLine('Caused by: java.lang.IllegalStateException'), /\x1b\[2m/);
    assert.equal(formatLogLine('plain info line'), 'plain info line');
  });
});
