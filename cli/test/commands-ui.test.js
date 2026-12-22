'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { closestMatch, levenshtein } = require('../src/suggest');
const { runCommand, formatHelp, formatCommandHelp, find, COMMANDS } = require('../src/commands/index');
const theme = require('../src/theme');
const pkg = require('../package.json');
const config = require('../src/config');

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

test('suggestion helpers', () => {
  assert.equal(levenshtein('ls', 'ls'), 0);
  assert.equal(levenshtein('ls', 'lst'), 1);
  assert.equal(closestMatch('lst', ['ls', 'lp', 'cat']), 'ls');
  assert.equal(closestMatch('pign', ['ping', 'pong', 'help']), 'ping');
  assert.equal(closestMatch('nonexistent-xyz', ['ls', 'cat']), null);
  assert.equal(closestMatch('', ['ls']), null);
});

test('categorized help and detailed command help', async (t) => {
  theme.configure({ theme: 'creeper', color: false, ascii: false, stream: null });

  await t.test('groups all commands with descriptions', () => {
    const text = formatHelp();
    for (const group of ['Files', 'Search', 'Server', 'Monitoring', 'Transfers', 'Account', 'Interface']) {
      assert.ok(text.includes(group), `missing group ${group}`);
    }
    for (const name of ['ls', 'grep', 'doctor', 'theme', 'banner', 'clear', 'version']) {
      assert.ok(find(name), `missing command ${name}`);
    }
    for (const cmd of COMMANDS) {
      assert.equal(typeof cmd.desc, 'string');
      assert.ok(cmd.category || cmd.group);
    }
  });

  await t.test('shows usage, options, and examples for a command', () => {
    const lsHelp = formatCommandHelp(find('ls'));
    assert.match(lsHelp, /Usage:/);
    assert.match(lsHelp, /ls \[-l\] \[-a\] \[path\]/);
    assert.match(lsHelp, /-l/);
    const cdHelp = formatCommandHelp(find('cd'));
    assert.match(cdHelp, /Examples:/);
    assert.match(cdHelp, /cd \/plugins/);
  });

  await t.test('help command prints details and flags unknown targets', async () => {
    const capture = captureConsole();
    try {
      const ctx = {};
      assert.equal(await runCommand(ctx, 'help ls'), 0);
      assert.match(capture.logs.join('\n'), /List directory/);
      assert.equal(await runCommand(ctx, 'help lst'), 1);
      assert.match(capture.errors.join('\n'), /Unknown command: lst/);
      assert.match(capture.errors.join('\n'), /Did you mean "ls"/);
      assert.equal(ctx.lastExit, 1);
    } finally {
      capture.restore();
    }
  });
});

test('runCommand suggestion and exit tracking', async (t) => {
  theme.configure({ theme: 'creeper', color: false, ascii: false, stream: null });

  await t.test('suggests a close command for typos', async () => {
    const capture = captureConsole();
    try {
      const ctx = {};
      const rc = await runCommand(ctx, 'lst');
      assert.equal(rc, 1);
      assert.equal(ctx.lastExit, 1);
      assert.match(capture.errors.join('\n'), /Unknown command: lst/);
      assert.match(capture.errors.join('\n'), /did you mean "ls"\?/);
    } finally {
      capture.restore();
    }
  });

  await t.test('falls back to help hint when nothing is close', async () => {
    const capture = captureConsole();
    try {
      const ctx = {};
      const rc = await runCommand(ctx, 'zzzzzzzz');
      assert.equal(rc, 1);
      assert.match(capture.errors.join('\n'), /try "help"/);
    } finally {
      capture.restore();
    }
  });

  await t.test('tracks successful and failing command results', async () => {
    const capture = captureConsole();
    try {
      const ctx = {};
      assert.equal(await runCommand(ctx, 'version'), 0);
      assert.equal(ctx.lastExit, 0);
      assert.match(capture.logs.join('\n'), new RegExp(pkg.version.replace(/\./g, '\\.')));
      assert.match(capture.logs.join('\n'), /protocol v1/);
    } finally {
      capture.restore();
    }
  });
});

test('local ui commands', async (t) => {
  theme.configure({ theme: 'creeper', color: false, ascii: false, stream: null });
  const origSave = config.save;

  t.afterEach(() => {
    config.save = origSave;
    theme.configure({ theme: 'creeper', color: false, ascii: false, stream: null });
  });

  await t.test('theme lists and switches themes', async () => {
    const saved = [];
    config.save = (patch) => saved.push(patch);
    const capture = captureConsole();
    try {
      const ctx = { cfg: { host: 'localhost' } };
      assert.equal(await runCommand(ctx, 'theme'), 0);
      assert.match(capture.logs[0], /Themes:/);
      assert.match(capture.logs[0], /creeper/);
      assert.match(capture.logs[0], /nether/);
      assert.equal(await runCommand(ctx, 'theme nether'), 0);
      assert.equal(theme.activeTheme(), 'nether');
      assert.equal(ctx.cfg.theme, 'nether');
      assert.deepEqual(saved, [{ theme: 'nether' }]);
      assert.match(capture.logs[1], /Theme set to nether/);
    } finally {
      capture.restore();
    }
  });

  await t.test('theme list aligns active row with ANSI colors enabled', async () => {
    config.save = () => {};
    theme.configure({ theme: 'creeper', color: true, ascii: false, stream: null });
    const capture = captureConsole();
    try {
      await runCommand({ cfg: { host: 'localhost' } }, 'theme');
      const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
      const lines = capture.logs[0].split('\n').slice(1, 5).map(strip);
      const positions = lines.map((line) => {
        const match = line.match(/^\s+[✔+ ]?\s*\S+(\s+)/);
        return match ? line.indexOf(match[0]) + match[0].length : -1;
      });
      assert.equal(new Set(positions).size, 1);
    } finally {
      capture.restore();
    }
  });

  await t.test('theme rejects unknown names with a suggestion', async () => {
    config.save = () => {};
    const capture = captureConsole();
    try {
      const ctx = {};
      assert.equal(await runCommand(ctx, 'theme netherr'), 1);
      assert.match(capture.errors.join('\n'), /Unknown theme "netherr"/);
      assert.match(capture.errors.join('\n'), /Did you mean "nether"/);
      assert.equal(ctx.lastExit, 1);
    } finally {
      capture.restore();
    }
  });

  await t.test('banner and clear run locally', async () => {
    const capture = captureConsole();
    try {
      const ctx = {};
      assert.equal(await runCommand(ctx, 'banner'), 0);
      assert.match(capture.logs.join('\n'), /CREEPERCLI/);
      assert.equal(await runCommand(ctx, 'clear'), 0);
      assert.equal(await runCommand(ctx, 'cls'), 0);
    } finally {
      capture.restore();
    }
  });
});
