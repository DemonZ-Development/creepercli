'use strict';

const {
  paint,
  bold,
  dim,
  icon,
  bar,
  ratioRole,
  isAscii,
} = require('./theme');

const ANSI_PATTERN = /\x1b\[[0-9;]*m/g;

function visibleLength(text) {
  return String(text).replace(ANSI_PATTERN, '').length;
}

function humanSize(bytes) {
  if (bytes == null || bytes < 0) return '-';
  const units = ['B', 'K', 'M', 'G', 'T'];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return (i === 0 ? String(bytes) : v.toFixed(1)) + units[i];
}

function formatDate(ms) {
  if (!ms) return '-';
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function styleEntryName(entry) {
  const suffix = entry.isDir ? '/' : '';
  const link = entry.link ? dim(' -> ') + paint('accent', entry.link) : '';
  if (entry.isDir) {
    return bold(paint('dir', entry.name + suffix)) + link;
  }
  const perms = entry.perms || '';
  if (perms.includes('x')) return bold(paint('success', entry.name)) + link;
  return paint('file', entry.name) + link;
}

function formatLs(entries, { longFormat }) {
  if (!entries.length) return dim('(empty)');
  if (!longFormat) {
    return wrap(entries.map(styleEntryName));
  }
  return entries.map((e) => {
    const perms = e.perms || '----------';
    const size = e.isDir ? '-' : humanSize(e.size);
    return `${dim(perms)} ${dim(String(size).padStart(8))} ${dim(formatDate(e.mtime))} ${styleEntryName(e)}`;
  }).join('\n');
}

function wrap(items, width = 100) {
  let line = '';
  let lineWidth = 0;
  const out = [];
  for (const it of items) {
    const itemWidth = visibleLength(it);
    if (line && lineWidth + itemWidth + 2 > width) {
      out.push(line);
      line = '';
      lineWidth = 0;
    }
    line = line ? line + '  ' + it : it;
    lineWidth = lineWidth ? lineWidth + 2 + itemWidth : itemWidth;
  }
  if (line) out.push(line);
  return out.join('\n');
}

function formatTree(nodes, prefix = '') {
  const out = [];
  const ascii = isAscii();
  nodes.forEach((node, i) => {
    const last = i === nodes.length - 1;
    const branch = ascii
      ? (last ? '`-- ' : '|-- ')
      : (last ? '└── ' : '├── ');
    const childPrefix = prefix + (ascii
      ? (last ? '    ' : '|   ')
      : (last ? '    ' : '│   '));
    const name = node.isDir ? bold(paint('dir', node.name + '/')) : paint('file', node.name);
    out.push(dim(prefix + branch) + name);
    if (node.children && node.children.length) {
      out.push(formatTree(node.children, childPrefix));
    }
  });
  return out.join('\n');
}

function formatUptime(ms) {
  const total = Math.floor((Number.isFinite(ms) ? ms : 0) / 1000);
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  return `${d}d ${h}h ${m}m`;
}

function clampRatio(value) {
  if (!Number.isFinite(value)) return null;
  return Math.max(0, Math.min(1, value));
}

function formatStats(s) {
  const data = s || {};
  const mem = data.memory || {};
  const cpu = data.cpu || {};
  const disk = data.disk || {};
  const jvm = data.jvm || {};
  const loadValue = Number.isFinite(cpu.load) && cpu.load >= 0 ? cpu.load : null;
  const load = loadValue != null ? loadValue.toFixed(2) : 'n/a';
  const loadRole = loadValue == null ? 'muted' : loadValue >= 12 ? 'error' : loadValue >= 4 ? 'warn' : 'success';
  const proc = Number.isFinite(cpu.processCpuPercent) && cpu.processCpuPercent >= 0
    ? cpu.processCpuPercent.toFixed(1) + '%'
    : 'n/a';

  const rows = [
    `${paint('muted', 'Uptime'.padEnd(12))} ${bold(paint('info', formatUptime(data.uptimeMs || 0)))}`,
    `${paint('muted', 'CPU load'.padEnd(12))} ${bold(paint(loadRole, load))}  ${dim('process')} ${paint('info', proc)}`,
  ];

  const memRatio = Number.isFinite(mem.heapMax) && mem.heapMax > 0 && Number.isFinite(mem.heapUsed)
    ? clampRatio(mem.heapUsed / mem.heapMax)
    : null;
  const memBar = memRatio != null ? `  ${bar(memRatio, 10)} ${paint(ratioRole(memRatio), Math.round(memRatio * 100) + '%')}` : '';
  rows.push(`${paint('muted', 'Memory heap'.padEnd(12))} ${bold(humanSize(mem.heapUsed))} ${dim('/')} ${humanSize(mem.heapTotal)} ${dim(`(max ${humanSize(mem.heapMax)})`)}${memBar}`);

  const diskRatio = Number.isFinite(disk.total) && disk.total > 0 && Number.isFinite(disk.used)
    ? clampRatio(disk.used / disk.total)
    : null;
  const diskBar = diskRatio != null ? `  ${bar(diskRatio, 10)} ${paint(ratioRole(diskRatio), Math.round(diskRatio * 100) + '%')}` : '';
  rows.push(`${paint('muted', 'Disk (root)'.padEnd(12))} ${bold(humanSize(disk.used))} ${dim('/')} ${humanSize(disk.total)} ${dim(`(usable ${humanSize(disk.usable)})`)}${diskBar}`);

  if (jvm.javaVersion) {
    rows.push(`${paint('muted', 'Java'.padEnd(12))} ${paint('info', jvm.javaVersion)} ${dim('·')} ${jvm.availableProcessors} cores`);
  }
  return rows.join('\n');
}

function tpsRole(tps) {
  if (!Number.isFinite(tps)) return 'muted';
  if (tps >= 18) return 'success';
  if (tps >= 15) return 'warn';
  return 'error';
}

function tpsGrade(tps) {
  if (!Number.isFinite(tps)) return 'Unknown';
  if (tps >= 18) return 'Smooth';
  if (tps >= 15) return 'Okay';
  if (tps >= 10) return 'Lagging';
  return 'Critical';
}

function tpsBar(tps, width = 20) {
  const ratio = Number.isFinite(tps) ? Math.max(0, Math.min(1, tps / 20)) : 0;
  return bar(ratio, width, { role: tpsRole(tps) });
}

function formatTps(t, options = {}) {
  const data = t || {};
  const tps1m = Number.isFinite(data.tps1m) ? data.tps1m : 0;
  const tps5m = Number.isFinite(data.tps5m) ? data.tps5m : 0;
  const tps15m = Number.isFinite(data.tps15m) ? data.tps15m : 0;
  const role = tpsRole(tps1m);
  const value = (v) => bold(paint(tpsRole(v), v.toFixed(1)));
  const tick = Number.isFinite(data.tickMs) ? data.tickMs : '-';
  const barWidth = Number.isFinite(options.barWidth) && options.barWidth > 0 ? Math.floor(options.barWidth) : 20;
  return `${paint('muted', 'TPS:')} 1m ${value(tps1m)} ${dim('|')} 5m ${value(tps5m)} ${dim('|')} 15m ${value(tps15m)}  [${tpsBar(tps1m, barWidth)}] ${dim('tick')} ${paint(role, `${tick}ms`)}  ${paint(role, icon('bullet'))} ${paint(role, tpsGrade(tps1m))}`;
}

function highlightPattern(text, pattern, caseInsensitive) {
  if (!pattern) return text;
  try {
    const expression = new RegExp(pattern, caseInsensitive ? 'gi' : 'g');
    return String(text).replace(expression, (match) => paint('match', bold(match)));
  } catch {
    return text;
  }
}

function formatMatches(matches, options = {}) {
  const { pattern = null, caseInsensitive = false } = options;
  return matches.map((m) => {
    const location = paint('accent', m.path) + (m.line ? dim(':') + paint('path', String(m.line)) : '');
    const text = pattern ? highlightPattern(m.text, pattern, caseInsensitive) : paint('file', m.text);
    return `${location}${dim(':')} ${text}`;
  }).join('\n');
}

function formatInfo(e) {
  const type = e.isDir ? paint('dir', 'directory') : paint('file', 'file');
  const link = e.link ? dim(' (symlink -> ') + paint('accent', e.link) + dim(')') : '';
  return [
    `${paint('muted', 'Path'.padEnd(10))} ${paint('path', e.path)}`,
    `${paint('muted', 'Type'.padEnd(10))} ${type}${link}`,
    `${paint('muted', 'Perms'.padEnd(10))} ${paint('muted', e.perms || '-')}`,
    `${paint('muted', 'Size'.padEnd(10))} ${e.isDir ? '-' : bold(humanSize(e.size))}`,
    `${paint('muted', 'Modified'.padEnd(10))} ${paint('muted', formatDate(e.mtime))}`,
  ].join('\n');
}

function formatHash(res) {
  return `${paint('accent', res.sha256)}  ${paint('path', res.path)} ${dim(`(${humanSize(res.size)})`)}`;
}

function formatDu(res) {
  const truncated = res.truncated ? ` ${paint('warn', '(truncated)')}` : '';
  return [
    `${paint('muted', 'Size'.padEnd(6))} ${bold(humanSize(res.bytes))}  ${paint('muted', 'Files')} ${paint('info', String(res.files))}  ${paint('muted', 'Dirs')} ${paint('info', String(res.directories))}`,
    `${paint('muted', 'Path'.padEnd(6))} ${paint('path', res.path)}${truncated}`,
  ].join('\n');
}

function formatDisk(res) {
  const ratio = Number.isFinite(res.total) && res.total > 0 && Number.isFinite(res.used)
    ? clampRatio(res.used / res.total)
    : null;
  const percent = Number.isFinite(res.percentUsed)
    ? res.percentUsed
    : (ratio != null ? ratio * 100 : null);
  const barText = ratio != null && percent != null
    ? `${bar(ratio, 20)} ${paint(ratioRole(ratio), `${percent.toFixed(1)}%`)}`
    : paint('muted', 'n/a');
  const store = res.fileStore ? `  ${dim(`(${res.fileStore})`)}` : '';
  return [
    `${paint('muted', 'Path'.padEnd(6))} ${paint('path', res.path)}`,
    `${paint('muted', 'Used'.padEnd(6))} ${bold(humanSize(res.used))} ${dim('/')} ${humanSize(res.total)}  ${barText}`,
    `${paint('muted', 'Free'.padEnd(6))} ${paint('success', humanSize(res.usable))}${store}`,
  ].join('\n');
}

function formatPlayers(res) {
  const players = Array.isArray(res.players) ? res.players : [];
  const limit = Number.isFinite(res.max) && res.max > 0 ? ` / ${res.max}` : '';
  const software = res.software ? `  ${dim(res.software)}` : '';
  const header = `${paint('muted', 'Players'.padEnd(8))} ${bold(paint('info', `${res.count}${limit}`))}${software}`;
  if (!players.length) return `${header}\n${dim('(no players online)')}`;
  const rows = players.map((player) => {
    const where = player.server || player.world || '-';
    const mode = player.gameMode ? `  ${dim(player.gameMode)}` : '';
    const ping = Number.isFinite(player.ping) ? `${player.ping}ms` : '-';
    const pingRole = !Number.isFinite(player.ping) ? 'muted'
      : player.ping <= 80 ? 'success' : player.ping <= 200 ? 'warn' : 'error';
    return `  ${paint('file', String(player.name).padEnd(16))} ${paint(pingRole, ping.padStart(6))}  ${paint('accent', where)}${mode}`;
  });
  return [header, ...rows].join('\n');
}

function formatTransfers(res) {
  const list = Array.isArray(res.transfers) ? res.transfers : [];
  if (!list.length) return dim('(no active transfers)');
  return list.map((transfer) => {
    const size = Number.isFinite(transfer.size) ? transfer.size : 0;
    const received = Number.isFinite(transfer.received) ? transfer.received : null;
    const ratio = received != null && size > 0 ? clampRatio(received / size) : null;
    const barText = ratio != null ? ` ${bar(ratio, 10)}` : '';
    const amount = received != null && size > 0
      ? `${humanSize(received)}/${humanSize(size)}`
      : humanSize(size);
    const direction = transfer.direction === 'push' ? icon('up') : icon('down');
    const id = String(transfer.transferId || '').slice(0, 8);
    return `${paint('accent', direction)} ${paint('path', transfer.path)} ${dim(amount)}${barText} ${dim(`id ${id}`)}`;
  }).join('\n');
}

function formatDiff(res) {
  if (res.identical) {
    return `${paint('success', icon('check'))} Files are identical ${dim(`(${humanSize(res.aSize)})`)}`;
  }
  if (res.binary) {
    return `${paint('warn', icon('warn'))} Binary files differ ${dim(`(${humanSize(res.aSize)} vs ${humanSize(res.bSize)})`)}`;
  }
  if (res.added === 0 && res.removed === 0) {
    return `${paint('info', icon('info'))} Line endings differ ${dim(`(${humanSize(res.aSize)} vs ${humanSize(res.bSize)})`)}`;
  }
  const header = `${paint('muted', 'Changed:')} ${paint('success', `+${res.added}`)} ${paint('error', `-${res.removed}`)}  ${dim(`${res.a} -> ${res.b}`)}`;
  const body = String(res.diff || '').split('\n').map((line, index) => {
    if (index < 2 && (line.startsWith('+++ ') || line.startsWith('--- '))) return paint('muted', line);
    if (line.startsWith('@@')) return paint('accent', line);
    if (line.startsWith('+')) return paint('success', line);
    if (line.startsWith('-')) return paint('error', line);
    return dim(line);
  }).join('\n');
  return body ? `${header}\n${body}` : header;
}

function formatLogLine(line) {
  const text = String(line == null ? '' : line);
  if (/^\s+at\s/.test(text) || /^\s*\.\.\.\s*\d+\s+more/.test(text) || /^Caused by:/.test(text) || /^[\w.$]+(?:Exception|Error)\b/.test(text)) {
    return dim(text);
  }
  if (/\[(?:ERROR|SEVERE|FATAL)\]|\b(?:ERROR|SEVERE|FATAL)\b/.test(text)) return paint('error', text);
  if (/\[WARN(?:ING)?\]|\bWARNING\b/.test(text)) return paint('warn', text);
  return text;
}

function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '-';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)}s`;
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.round((ms % 60000) / 1000);
  return `${minutes}m ${seconds}s`;
}

function formatSpeed(bytesPerSecond) {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '-';
  return `${humanSize(Math.round(bytesPerSecond))}/s`;
}

function formatEta(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '-';
  if (seconds < 1) return '<1s';
  if (seconds < 60) return `${Math.ceil(seconds)}s`;
  return `${Math.floor(seconds / 60)}m ${Math.ceil(seconds % 60)}s`;
}

module.exports = {
  humanSize,
  formatDate,
  formatLs,
  formatTree,
  formatStats,
  formatTps,
  formatUptime,
  tpsBar,
  tpsRole,
  tpsGrade,
  formatMatches,
  formatInfo,
  formatHash,
  formatDu,
  formatDisk,
  formatPlayers,
  formatTransfers,
  formatDiff,
  formatLogLine,
  formatDuration,
  formatSpeed,
  formatEta,
  wrap,
  visibleLength,
};
