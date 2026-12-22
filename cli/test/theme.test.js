'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const theme = require('../src/theme');

test('detectColorLevel', async (t) => {
  await t.test('disables color for non-TTY streams', () => {
    assert.equal(theme.detectColorLevel({ env: {}, stream: { isTTY: false } }), 0);
    assert.equal(theme.detectColorLevel({ env: {}, stream: null }), 0);
  });

  await t.test('detects truecolor terminals', () => {
    assert.equal(theme.detectColorLevel({ env: { COLORTERM: 'truecolor' }, stream: { isTTY: true } }), 3);
    assert.equal(theme.detectColorLevel({ env: { WT_SESSION: 'abc' }, stream: { isTTY: true } }), 3);
    assert.equal(theme.detectColorLevel({ env: { TERM: 'xterm-direct' }, stream: { isTTY: true } }), 3);
  });

  await t.test('detects 256-color and basic terminals', () => {
    assert.equal(theme.detectColorLevel({ env: { TERM: 'xterm-256color' }, stream: { isTTY: true } }), 2);
    assert.equal(theme.detectColorLevel({ env: { TERM: 'xterm-color' }, stream: { isTTY: true } }), 1);
    assert.equal(theme.detectColorLevel({ env: {}, stream: { isTTY: true } }), 1);
  });

  await t.test('honors NO_COLOR, TERM=dumb, and FORCE_COLOR', () => {
    assert.equal(theme.detectColorLevel({ env: { NO_COLOR: '1' }, stream: { isTTY: true } }), 0);
    assert.equal(theme.detectColorLevel({ env: { TERM: 'dumb' }, stream: { isTTY: true } }), 0);
    assert.equal(theme.detectColorLevel({ env: { FORCE_COLOR: '1' }, stream: null }), 1);
    assert.equal(theme.detectColorLevel({ env: { FORCE_COLOR: '0' }, stream: { isTTY: true } }), 0);
    assert.equal(theme.detectColorLevel({ env: { FORCE_COLOR: '3' }, stream: null }), 3);
  });
});

test('theme configuration and painting', async (t) => {
  await t.test('lists available themes', () => {
    assert.deepEqual(theme.themeNames(), ['creeper', 'nether', 'end', 'mono']);
    assert.equal(theme.themeInfo('nether').label, 'Nether');
    assert.equal(theme.themeInfo('missing'), null);
    assert.equal(theme.hasTheme('end'), true);
    assert.equal(theme.hasTheme('missing'), false);
  });

  await t.test('emits no ANSI codes when colors are disabled', () => {
    theme.configure({ theme: 'creeper', color: false, ascii: false, stream: null });
    assert.equal(theme.isColor(), false);
    assert.equal(theme.paint('primary', 'hello'), 'hello');
    assert.equal(theme.bold('x'), 'x');
    assert.equal(theme.icon('check'), '✔');
    assert.equal(theme.icon('prompt'), '❯');
    assert.equal(theme.bar(0.5, 4), '██░░');
  });

  await t.test('paints truecolor roles and supports switching themes', () => {
    theme.configure({ theme: 'creeper', color: true, ascii: false, stream: null });
    assert.equal(theme.isColor(), true);
    const green = theme.paint('primary', 'ok');
    assert.match(green, /\x1b\[38;2;74;222;128mok\x1b\[39m/);
    assert.match(theme.bold('b'), /\x1b\[1mb\x1b\[22m/);
    assert.equal(theme.setTheme('nether'), true);
    assert.match(theme.paint('primary', 'ok'), /\x1b\[38;2;249;115;22mok\x1b\[39m/);
    assert.equal(theme.activeTheme(), 'nether');
    assert.equal(theme.setTheme('end'), true);
    assert.match(theme.paint('primary', 'ok'), /\x1b\[38;2;167;139;250mok\x1b\[39m/);
    assert.equal(theme.setTheme('mono'), true);
    assert.equal(theme.isColor(), false);
    assert.equal(theme.paint('primary', 'ok'), 'ok');
    assert.equal(theme.setTheme('creeper'), true);
    assert.equal(theme.isColor(), true);
    assert.equal(theme.setTheme('bogus'), false);
    assert.equal(theme.activeTheme(), 'creeper');
  });

  await t.test('uses 256-color codes on 256-color terminals', () => {
    theme.configure({ theme: 'creeper', color: true, ascii: false, stream: null });
    const result = theme.configure({
      theme: 'creeper',
      env: { TERM: 'xterm-256color' },
      stream: { isTTY: true },
    });
    assert.equal(result.level, 2);
    assert.match(theme.paint('primary', 'ok'), /^\x1b\[38;5;\d+mok\x1b\[39m$/);
    assert.match(theme.paint('error', 'bad'), /^\x1b\[38;5;\d+mbad\x1b\[39m$/);
  });

  await t.test('falls back to creeper for unknown theme names', () => {
    const result = theme.configure({ theme: 'bogus', color: false, ascii: false, stream: null });
    assert.equal(result.theme, 'creeper');
    assert.equal(theme.activeTheme(), 'creeper');
  });

  await t.test('supports ASCII glyphs and glyph toggles', () => {
    theme.configure({ theme: 'creeper', color: false, ascii: true, stream: null });
    assert.equal(theme.isAscii(), true);
    assert.equal(theme.icon('check'), '+');
    assert.equal(theme.icon('cross'), 'x');
    assert.equal(theme.icon('prompt'), '>');
    assert.equal(theme.bar(0.5, 4), '##--');
    assert.equal(theme.rule(3), '---');
    assert.equal(theme.sparkline([0, 10, 20], { min: 0, max: 20, width: 3 }), '_+@');
    theme.configure({ theme: 'creeper', color: false, ascii: false, stream: null });
    assert.equal(theme.icon('check'), '✔');
  });

  await t.test('reads CREEPERCLI_THEME and CREEPERCLI_ASCII from env', () => {
    const result = theme.configure({ env: { CREEPERCLI_THEME: 'end', CREEPERCLI_ASCII: '1' }, color: false, stream: null });
    assert.equal(result.theme, 'end');
    assert.equal(result.ascii, true);
    assert.equal(theme.activeTheme(), 'end');
    theme.configure({ theme: 'creeper', color: false, ascii: false, stream: null });
  });
});

test('bars, sparklines, and ratios', async (t) => {
  theme.configure({ theme: 'creeper', color: false, ascii: false, stream: null });

  await t.test('renders bars with clamped ratios', () => {
    assert.equal(theme.bar(0, 5), '░░░░░');
    assert.equal(theme.bar(1, 5), '█████');
    assert.equal(theme.bar(2, 5), '█████');
    assert.equal(theme.bar(-1, 5), '░░░░░');
    assert.equal(theme.bar(Number.NaN, 3), '░░░');
    assert.equal(theme.bar(0.5, 4), '██░░');
  });

  await t.test('renders sparklines with bounds and width', () => {
    assert.equal(theme.sparkline([], { min: 0, max: 20 }), '');
    const line = theme.sparkline([0, 5, 10, 15, 20], { min: 0, max: 20, width: 5 });
    assert.equal(line, '▁▃▅▆█');
    assert.equal(theme.sparkline([0, 5, 10, 15, 20], { min: 0, max: 20, width: 2 }), '▆█');
    assert.equal(Array.from(line).length, 5);
  });

  await t.test('maps ratios to semantic roles', () => {
    assert.equal(theme.ratioRole(0.2), 'success');
    assert.equal(theme.ratioRole(0.7), 'warn');
    assert.equal(theme.ratioRole(0.9), 'error');
  });
});
