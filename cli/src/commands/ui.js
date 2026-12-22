'use strict';

const {
  themeNames,
  hasTheme,
  themeInfo,
  setTheme,
  activeTheme,
  paint,
  bold,
  dim,
  icon,
} = require('../theme');
const { closestMatch } = require('../suggest');
const { formatBanner } = require('../banner');
const config = require('../config');
const pkg = require('../../package.json');
const { PROTOCOL_VERSION } = require('../protocol');

async function theme(ctx, args) {
  const requested = args[0];
  if (!requested || requested === 'list' || requested === 'ls') {
    const active = activeTheme();
    const lines = ['Themes:'];
    for (const name of themeNames()) {
      const info = themeInfo(name);
      const marker = name === active ? paint('success', icon('check')) : ' ';
      const padded = name.padEnd(12);
      const label = name === active ? bold(paint('primary', padded)) : paint('file', padded);
      const suffix = name === active ? dim(' (active)') : '';
      lines.push(`  ${marker} ${label} ${dim(info.description)}${suffix}`);
    }
    lines.push('');
    lines.push(dim('Use "theme <name>" to switch. Your choice is saved to config.'));
    console.log(lines.join('\n'));
    return 0;
  }
  const key = String(requested).trim().toLowerCase();
  if (!hasTheme(key)) {
    const suggestion = closestMatch(key, themeNames());
    const hint = suggestion ? ` Did you mean "${suggestion}"?` : '';
    throw new Error(`Unknown theme "${requested}".${hint}`);
  }
  setTheme(key);
  if (ctx && ctx.cfg) ctx.cfg.theme = key;
  config.save({ theme: key });
  console.log(`${paint('success', icon('check'))} Theme set to ${bold(paint('primary', key))} ${dim(`(${themeInfo(key).description})`)}`);
  return 0;
}

async function banner() {
  console.log(formatBanner());
  return 0;
}

async function clear() {
  if (process.stdout.isTTY) {
    process.stdout.write('\x1b[2J\x1b[3J\x1b[H');
  }
  return 0;
}

async function version() {
  console.log(`${bold(paint('primary', `creepercli v${pkg.version}`))} ${dim(`(protocol v${PROTOCOL_VERSION})`)}`);
  return 0;
}

module.exports = { theme, banner, clear, version };
