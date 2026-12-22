'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const theme = require('../src/theme');
const {
  formatHash,
  formatDu,
  formatDisk,
  formatPlayers,
  formatTransfers,
  formatDiff,
} = require('../src/formatters');
const { COMMANDS, find, runCommand } = require('../src/commands/index');

function resetTheme() {
  theme.configure({ theme: 'creeper', color: false, ascii: false, stream: null });
}

function captureConsole() {
  const logs = [];
  const errors = [];
  const origLog = console.log;
  const origError = console.error;
  console.log = (...args) => logs.push(args.join(' '));
  console.error = (...args) => errors.push(args.join(' '));
  return {
    logs,
    errors,
    restore() {
      console.log = origLog;
      console.error = origError;
    },
  };
}

test('v1.3 formatters', async (t) => {
  t.beforeEach(resetTheme);

  await t.test('formatHash prints checksum and size', () => {
    const out = formatHash({ path: '/a.txt', size: 2048, sha256: 'ab'.repeat(32) });
    assert.match(out, /^abab/);
    assert.match(out, /\/a\.txt/);
    assert.match(out, /\(2\.0K\)/);
  });

  await t.test('formatDu prints totals and truncation marker', () => {
    const out = formatDu({ path: '/world', bytes: 1536, files: 4, directories: 2, truncated: false });
    assert.match(out, /1\.5K/);
    assert.match(out, /Files 4/);
    assert.match(out, /Dirs 2/);
    assert.doesNotMatch(out, /truncated/);
    const truncated = formatDu({ path: '/world', bytes: 0, files: 1, directories: 0, truncated: true });
    assert.match(truncated, /truncated/);
  });

  await t.test('formatDisk prints usage bar and store', () => {
    const out = formatDisk({
      path: '/', total: 1000, usable: 250, used: 750, percentUsed: 75, fileStore: 'ext4',
    });
    assert.match(out, /\/\s*$/m);
    assert.match(out, /75\.0%/);
    assert.match(out, /ext4/);
    assert.match(out, /250B/);
  });

  await t.test('formatDisk handles missing store info', () => {
    const out = formatDisk({ path: '/', total: 0, usable: 0, used: 0 });
    assert.match(out, /n\/a/);
  });

  await t.test('formatPlayers renders table and empty state', () => {
    const out = formatPlayers({
      count: 1,
      max: 20,
      software: 'Paper',
      players: [{ name: 'Steve', ping: 30, world: 'world', gameMode: 'SURVIVAL' }],
    });
    assert.match(out, /1 \/ 20/);
    assert.match(out, /Paper/);
    assert.match(out, /Steve\s+30ms\s+world\s+SURVIVAL/);
    const empty = formatPlayers({ count: 0, max: 20, players: [] });
    assert.match(empty, /no players online/);
  });

  await t.test('formatTransfers renders progress and empty state', () => {
    const out = formatTransfers({
      transfers: [
        { transferId: 'abcdef123456', direction: 'push', path: '/a.bin', size: 2048, received: 1024 },
        { transferId: 'ghijkl654321', direction: 'pull', path: '/b.bin', size: 0 },
      ],
    });
    assert.match(out, /\/a\.bin/);
    assert.match(out, /1\.0K\/2\.0K/);
    assert.match(out, /\/b\.bin/);
    assert.match(formatTransfers({ transfers: [] }), /no active transfers/);
  });

  await t.test('formatDiff renders identical, binary, and text diffs', () => {
    assert.match(formatDiff({ identical: true, aSize: 8 }), /identical/);
    const binary = formatDiff({ identical: false, binary: true, aSize: 4, bSize: 5 });
    assert.match(binary, /Binary files differ/);
    const eolOnly = formatDiff({ identical: false, binary: false, added: 0, removed: 0, aSize: 10, bSize: 12, a: '/a', b: '/b', diff: '--- /a\n+++ /b' });
    assert.match(eolOnly, /Line endings differ/);
    const text = formatDiff({
      identical: false, binary: false, added: 1, removed: 1, a: '/a', b: '/b',
      diff: '--- /a\n+++ /b\n@@ -1,1 +1,1 @@\n-old\n+new',
    });
    assert.match(text, /\+1 -1/);
    assert.match(text, /-old/);
    assert.match(text, /\+new/);
    theme.configure({ theme: 'creeper', color: true, ascii: false, stream: null });
    const colored = formatDiff({
      identical: false, binary: false, added: 1, removed: 1, a: '/a', b: '/b',
      diff: '--- /a\n+++ /b\n@@ -1,1 +1,1 @@\n---bar\n+++foo',
    });
    const lines = colored.split('\n');
    assert.match(lines[4], /\x1b\[38;2;248;113;113m---bar/);
    assert.match(lines[5], /\x1b\[38;2;74;222;128m\+\+\+foo/);
  });
});

test('v1.3 commands are registered and dispatch', async (t) => {
  await t.test('registry includes new commands in expected groups', () => {
    const expected = {
      sha256: 'Files',
      hash: 'Files',
      du: 'Files',
      diff: 'Files',
      players: 'Server',
      disk: 'Monitoring',
      transfers: 'Transfers',
    };
    for (const [name, group] of Object.entries(expected)) {
      const cmd = find(name);
      assert.ok(cmd, `missing command ${name}`);
      assert.equal(cmd.group, group);
    }
    assert.ok(COMMANDS.length > 0);
  });

  await t.test('runCommand routes new actions to protocol calls', async () => {
    const calls = [];
    const responses = {
      'fs.hash': { path: '/a.txt', size: 5, sha256: 'a'.repeat(64) },
      'fs.du': { path: '/', bytes: 10, files: 1, directories: 0, truncated: false },
      'fs.diff': { identical: true, aSize: 5, a: '/a', b: '/b' },
      'monitor.disk': { path: '/', total: 100, usable: 50, used: 50, percentUsed: 50 },
      'server.players': { count: 0, max: 20, players: [] },
      'xfer.active': { transfers: [] },
    };
    const ctx = {
      cfg: {},
      client: {
        async request(action, params) {
          calls.push({ action, params });
          return responses[action];
        },
      },
    };
    const capture = captureConsole();
    try {
      assert.equal(await runCommand(ctx, 'sha256 /a.txt'), 0);
      assert.equal(await runCommand(ctx, 'hash /a.txt'), 0);
      assert.equal(await runCommand(ctx, 'du /'), 0);
      assert.equal(await runCommand(ctx, 'diff /a /b'), 0);
      assert.equal(await runCommand(ctx, 'disk /'), 0);
      assert.equal(await runCommand(ctx, 'players'), 0);
      assert.equal(await runCommand(ctx, 'transfers'), 0);
    } finally {
      capture.restore();
    }
    assert.deepEqual(calls.map((c) => c.action), [
      'fs.hash', 'fs.hash', 'fs.du', 'fs.diff', 'monitor.disk', 'server.players', 'xfer.active',
    ]);
    assert.equal(calls[3].params.a, '/a');
    assert.equal(calls[3].params.b, '/b');
    assert.equal(calls[4].params.path, '/');
  });
});
