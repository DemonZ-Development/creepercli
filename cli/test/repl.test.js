'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { prompt, completeLine } = require('../src/repl');
const { formatBanner, formatWelcome } = require('../src/banner');
const theme = require('../src/theme');

test('repl prompt reflects user, host, cwd, and last exit status', async (t) => {
  await t.test('renders plain prompt without color', () => {
    theme.configure({ theme: 'creeper', color: false, ascii: false, stream: null });
    const ctx = { username: 'admin', cfg: { host: 'localhost' }, cwd: '/plugins' };
    assert.equal(prompt(ctx), 'admin@localhost:/plugins ❯ ');
    ctx.lastExit = 1;
    assert.equal(prompt(ctx), 'admin@localhost:/plugins ❯ ');
    assert.ok(!prompt(ctx).includes('\x1b['));
  });

  await t.test('renders ASCII prompt glyph when ascii mode is enabled', () => {
    theme.configure({ theme: 'creeper', color: false, ascii: true, stream: null });
    const ctx = { username: 'admin', cfg: { host: 'localhost' }, cwd: '/' };
    assert.equal(prompt(ctx), 'admin@localhost:/ > ');
    theme.configure({ theme: 'creeper', color: false, ascii: false, stream: null });
  });

  await t.test('colors the glyph red after a failed command', () => {
    theme.configure({ theme: 'creeper', color: true, ascii: false, stream: null });
    const ctx = { username: 'admin', cfg: { host: 'localhost' }, cwd: '/' };
    const ok = prompt(ctx);
    assert.match(ok, /\x1b\[38;2;74;222;128m❯\x1b\[39m/);
    ctx.lastExit = 2;
    const bad = prompt(ctx);
    assert.match(bad, /\x1b\[38;2;248;113;113m❯\x1b\[39m/);
    theme.setTheme('mono');
    assert.equal(theme.isColor(), false);
    assert.ok(!prompt(ctx).includes('\x1b['));
    theme.configure({ theme: 'creeper', color: false, ascii: false, stream: null });
  });
});

test('completeLine suggests commands, flags, themes, and subcommands', async (t) => {
  theme.configure({ theme: 'creeper', color: false, ascii: false, stream: null });

  await t.test('completes command names on the first token', () => {
    const [hits, token] = completeLine('th');
    assert.deepEqual(hits, ['theme']);
    assert.equal(token, 'th');
    const [all, empty] = completeLine('');
    assert.equal(empty, '');
    assert.ok(all.includes('ls'));
    assert.ok(all.includes('doctor'));
    const [partial, partialToken] = completeLine('l');
    assert.equal(partialToken, 'l');
    assert.ok(partial.includes('ls'));
    assert.ok(partial.includes('log'));
    assert.ok(partial.includes('login'));
  });

  await t.test('completes flags and subcommands', () => {
    assert.deepEqual(completeLine('ls ')[0], ['-l', '-a']);
    assert.deepEqual(completeLine('ls -')[0], ['-l', '-a']);
    assert.deepEqual(completeLine('totp ')[0], ['setup', 'disable']);
    assert.deepEqual(completeLine('totp d'), [['disable'], 'd']);
    assert.deepEqual(completeLine('grep --')[0].includes('--max-depth'), true);
    assert.deepEqual(completeLine('cat '), [[], '']);
  });

  await t.test('completes theme names and help targets', () => {
    assert.deepEqual(completeLine('theme ')[0], ['creeper', 'nether', 'end', 'mono']);
    assert.deepEqual(completeLine('theme n'), [['nether'], 'n']);
    const [helpHits, helpToken] = completeLine('help l');
    assert.equal(helpToken, 'l');
    assert.ok(helpHits.includes('ls'));
    assert.ok(helpHits.includes('log'));
  });
});

test('banner and welcome card', async (t) => {
  theme.configure({ theme: 'creeper', color: false, ascii: false, stream: null });

  await t.test('renders unicode and ascii banners', () => {
    const banner = formatBanner('1.2.0');
    assert.match(banner, /CREEPERCLI v1\.2\.0/);
    assert.match(banner, /Remote Minecraft administration/);
    assert.ok(banner.includes('█'));
    theme.configure({ theme: 'creeper', color: false, ascii: true, stream: null });
    const ascii = formatBanner('1.2.0');
    assert.ok(ascii.includes('+--------------+'));
    assert.ok(!ascii.includes('█'));
    theme.configure({ theme: 'creeper', color: false, ascii: false, stream: null });
  });

  await t.test('renders welcome card details', () => {
    const card = formatWelcome({
      username: 'admin',
      host: '10.0.0.5',
      port: 45678,
      cwd: '/plugins',
      pluginVersion: '1.2.0',
      protocol: 1,
      session: { totpEnabled: true, expiresInSeconds: 1200 },
    });
    assert.match(card, /signed in as admin/);
    assert.match(card, /2FA on/);
    assert.match(card, /session 20m/);
    assert.match(card, /server 10\.0\.0\.5:45678/);
    assert.match(card, /sandbox \/plugins/);
    assert.match(card, /plugin v1\.2\.0/);
    assert.match(card, /protocol v1/);
    const plain = formatWelcome({ username: 'admin' });
    assert.match(plain, /signed in as admin/);
    assert.ok(!plain.includes('\x1b['));
  });
});
