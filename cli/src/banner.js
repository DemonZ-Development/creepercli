'use strict';

const { paint, bold, dim, icon, isColor, isAscii } = require('./theme');
const pkg = require('../package.json');

const FACE_UNICODE = [
  '  ▄▄▄▄▄▄▄▄▄▄▄▄▄▄',
  ' █▀▀▀▀▀▀▀▀▀▀▀▀▀▀█',
  ' █   ███  ███   █',
  ' █   ███  ███   █',
  ' █▄   ▀▀▀▀▀▀   ▄█',
  '  ▀▀▀▀▀▀▀▀▀▀▀▀▀▀',
];

const FACE_ASCII = [
  '  +--------------+',
  '  |  ###   ###   |',
  '  |  ###   ###   |',
  '  |     #####    |',
  '  |     #   #    |',
  '  +--------------+',
];

function bannerLines(version = pkg.version) {
  const face = isAscii() ? FACE_ASCII : FACE_UNICODE;
  const sep = isAscii() ? ' | ' : ' · ';
  const side = [
    `${bold(paint('primary', 'CREEPERCLI'))} ${paint('accent', `v${version}`)}`,
    paint('muted', 'Remote Minecraft administration'),
    paint('muted', ['Paper', 'Spigot', 'BungeeCord', 'Velocity'].join(sep)),
  ];
  return face.map((line, index) => {
    const faceLine = side[index] ? line.trimEnd() : line;
    const facePart = paint('primary', faceLine);
    if (!side[index]) return isColor() ? facePart : faceLine;
    return `${facePart}   ${side[index]}`;
  });
}

function formatBanner(version = pkg.version) {
  return bannerLines(version).join('\n');
}

function formatWelcome(info = {}) {
  const sep = isAscii() ? ' | ' : ' · ';
  const lines = [];
  const status = [];
  if (info.username) {
    status.push(`${paint('muted', 'signed in as ')}${bold(paint('primary', info.username))}`);
  }
  const session = info.session || {};
  if (session.totpEnabled != null) {
    status.push(paint(session.totpEnabled ? 'success' : 'muted', session.totpEnabled ? '2FA on' : '2FA off'));
  }
  let expiry = null;
  if (Number.isFinite(session.expiresInMinutes)) expiry = `${Math.max(1, Math.round(session.expiresInMinutes))}m`;
  else if (Number.isFinite(session.expiresInSeconds)) expiry = `${Math.max(1, Math.floor(session.expiresInSeconds / 60))}m`;
  if (expiry) status.push(`${paint('muted', 'session ')}${paint('accent', expiry)}`);
  if (status.length) lines.push(`  ${paint('success', icon('check'))} ${status.join(dim(sep))}`);

  const where = [];
  if (info.host) {
    const endpoint = `${paint('accent', info.host)}${info.port ? dim(':') + paint('accent', String(info.port)) : ''}`;
    where.push(`${paint('muted', 'server ')}${endpoint}`);
  }
  if (info.cwd) where.push(`${paint('muted', 'sandbox ')}${paint('path', info.cwd)}`);
  if (where.length) lines.push(`  ${paint('accent', icon('arrow'))} ${where.join(dim(sep))}`);

  const meta = [];
  if (info.pluginVersion) meta.push(`${paint('muted', 'plugin ')}${paint('info', `v${info.pluginVersion}`)}`);
  if (info.protocol != null) meta.push(`${paint('muted', 'protocol ')}${paint('info', `v${info.protocol}`)}`);
  if (meta.length) lines.push(`  ${paint('info', icon('info'))} ${meta.join(dim(sep))}`);

  lines.push(dim('  "help" lists commands · Tab completes commands, flags, and themes · "q" quits'));
  return lines.join('\n');
}

module.exports = { bannerLines, formatBanner, formatWelcome };
