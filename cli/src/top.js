'use strict';

const readline = require('readline');
const { paint, bold, dim, sparkline, isAscii } = require('./theme');
const { formatStats, formatTps, tpsRole, visibleLength } = require('./formatters');

function sampleMetrics(snapshot) {
  const tps = snapshot && snapshot.tps && Number.isFinite(snapshot.tps.tps1m) ? snapshot.tps.tps1m : null;
  const cpu = snapshot && snapshot.stats && snapshot.stats.cpu && Number.isFinite(snapshot.stats.cpu.processCpuPercent)
    ? snapshot.stats.cpu.processCpuPercent
    : null;
  return { tps, cpu };
}

function pushSample(history, snapshot, max = 48) {
  const sample = sampleMetrics(snapshot);
  if (sample.tps != null) {
    history.tps.push(sample.tps);
    if (history.tps.length > max) history.tps.splice(0, history.tps.length - max);
  }
  if (sample.cpu != null) {
    history.cpu.push(sample.cpu);
    if (history.cpu.length > max) history.cpu.splice(0, history.cpu.length - max);
  }
  return sample;
}

function frameChars() {
  if (isAscii()) {
    return { tl: '+', tr: '+', bl: '+', br: '+', h: '-', v: '|', capL: '+', capR: '+' };
  }
  return { tl: '╭', tr: '╮', bl: '╰', br: '╯', h: '─', v: '│', capL: '├', capR: '┤' };
}

function truncateVisible(text, max) {
  if (visibleLength(text) <= max) return text;
  if (max <= 1) return '…'.slice(0, Math.max(0, max));
  const value = String(text);
  let out = '';
  let cols = 0;
  let i = 0;
  while (i < value.length && cols < max - 1) {
    if (value[i] === '\x1b') {
      const end = value.indexOf('m', i);
      if (end !== -1) {
        out += value.slice(i, end + 1);
        i = end + 1;
        continue;
      }
    }
    out += value[i];
    cols++;
    i++;
  }
  out += '…';
  if (out.includes('\x1b[')) out += '\x1b[0m';
  return out;
}

function buildLine(content, inner, chars) {
  const fitted = truncateVisible(content, inner);
  const pad = Math.max(0, inner - visibleLength(fitted));
  return `${dim(chars.v)} ${fitted}${' '.repeat(pad)} ${dim(chars.v)}`;
}

function renderTop(snapshot, state = {}) {
  const data = snapshot || {};
  const stats = data.stats || {};
  const tps = data.tps || {};
  const history = state.history || {};
  const tpsHistory = Array.isArray(history.tps) ? history.tps : [];
  const cpuHistory = Array.isArray(history.cpu) ? history.cpu : [];
  const width = Math.max(48, Math.min(120, Number.isFinite(state.width) ? Math.floor(state.width) : 80));
  const inner = width - 4;
  const chars = frameChars();
  const sep = isAscii() ? ' | ' : ' · ';
  const title = `CreeperCLI top${state.endpoint ? `${sep}${state.endpoint}` : ''}`;
  const styledTitle = bold(paint('primary', title));
  const titleFill = Math.max(0, width - 5 - visibleLength(styledTitle));
  const lines = [];
  lines.push(`${dim(chars.tl + chars.h + ' ')}${styledTitle}${dim(' ' + chars.h.repeat(titleFill) + chars.tr)}`);

  const sparkWidth = Math.max(12, Math.min(40, inner - 22));
  const cpuValue = stats.cpu && Number.isFinite(stats.cpu.processCpuPercent) ? stats.cpu.processCpuPercent : null;
  const body = [];
  body.push(formatTps(tps, { barWidth: 14 }));
  const tpsSpark = sparkline(tpsHistory, { min: 0, max: 20, width: sparkWidth, role: tpsRole(tps.tps1m) });
  body.push(`${paint('muted', 'TPS history'.padEnd(12))} ${tpsSpark || dim('collecting...')}`);
  const cpuRole = cpuValue == null ? 'muted' : cpuValue >= 85 ? 'error' : cpuValue >= 60 ? 'warn' : 'success';
  const cpuSpark = sparkline(cpuHistory, { min: 0, max: 100, width: sparkWidth, role: cpuRole });
  const cpuLabel = cpuValue == null ? dim('n/a') : paint(cpuRole, `${cpuValue.toFixed(1)}%`);
  body.push(`${paint('muted', 'Process CPU'.padEnd(12))} ${cpuSpark || dim('collecting...')} ${cpuLabel}`);
  body.push('');
  body.push(...formatStats(stats).split('\n'));
  body.push('');
  const hints = [
    `${paint('accent', 'q')} ${dim('quit')}`,
    `${paint('accent', String(state.refreshMs || 2000))}${dim('ms refresh')}`,
    `${dim('history ')}${paint('info', String(tpsHistory.length))}`,
  ];
  body.push(hints.join(dim(sep)));

  for (const line of body) lines.push(buildLine(line, inner, chars));
  lines.push(dim(chars.bl + chars.h.repeat(width - 2) + chars.br));
  return lines.join('\n');
}

async function runTop(client, refreshMs, io = {}) {
  const output = io.output || process.stdout;
  const input = io.input || process.stdin;
  const interval = Number.isFinite(refreshMs) && refreshMs > 0 ? Math.max(200, refreshMs) : 2000;
  const endpoint = client && client.host ? `${client.host}${client.port ? `:${client.port}` : ''}` : '';
  const history = { tps: [], cpu: [] };

  if (!output.isTTY) {
    const snapshot = await client.request('monitor.top', {});
    pushSample(history, snapshot);
    output.write(renderTop(snapshot, { history, endpoint, refreshMs: interval, width: 80 }) + '\n');
    return;
  }

  let stopped = false;
  let wake = null;
  let redraw = false;

  function interruptibleSleep(ms) {
    return new Promise((resolve) => {
      const timer = setTimeout(done, ms);
      function done() {
        clearTimeout(timer);
        if (wake === done) wake = null;
        resolve();
      }
      wake = done;
    });
  }

  const onKey = (str, key) => {
    if (!key) return;
    if (key.name === 'q' || key.name === 'escape' || (key.ctrl && key.name === 'c')) {
      stopped = true;
      if (wake) wake();
      return;
    }
    if (key.name === 'r' || key.name === 'c') {
      redraw = true;
      if (wake) wake();
    }
  };

  const onResize = () => {
    redraw = true;
    if (wake) wake();
  };

  readline.emitKeypressEvents(input);
  if (typeof input.setRawMode === 'function') input.setRawMode(true);
  input.on('keypress', onKey);
  if (typeof output.on === 'function') output.on('resize', onResize);
  output.write('\x1b[?25l');
  try {
    while (!stopped) {
      redraw = false;
      const snapshot = await client.request('monitor.top', {});
      pushSample(history, snapshot);
      const width = output.columns || 80;
      output.write('\x1b[H\x1b[2J' + renderTop(snapshot, { history, endpoint, refreshMs: interval, width }) + '\n');
      if (!stopped && !redraw) await interruptibleSleep(interval);
    }
  } finally {
    input.removeListener('keypress', onKey);
    if (typeof output.removeListener === 'function') output.removeListener('resize', onResize);
    if (typeof input.setRawMode === 'function') input.setRawMode(false);
    output.write('\x1b[?25h');
  }
}

module.exports = { runTop, renderTop, sampleMetrics, pushSample };
