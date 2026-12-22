 

'use strict';

const { formatStats, formatTps, formatDisk, formatPlayers, formatLogLine } = require('../formatters');
const { runTop } = require('../top');
const { EVENT_LOG_LINE } = require('../protocol');
const { paint, dim, icon } = require('../theme');

async function stats(ctx) {
  const res = await ctx.client.request('monitor.stats');
  console.log(formatStats(res));
}

async function tps(ctx) {
  const res = await ctx.client.request('monitor.tps');
  console.log(formatTps(res));
}

async function disk(ctx, args) {
  const path = args.find((a) => !a.startsWith('-')) || '.';
  const res = await ctx.client.request('monitor.disk', { path });
  console.log(formatDisk(res));
}

async function players(ctx) {
  const res = await ctx.client.request('server.players');
  console.log(formatPlayers(res));
}

async function top(ctx) {
  await runTop(ctx.client, ctx.cfg.topRefreshMs);
}

async function log(ctx, args) {
  let grep = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--grep') grep = args[++i];
    else if (args[i].startsWith('--grep=')) grep = args[i].slice(7);
  }
  const res = await ctx.client.request('monitor.log.start', { grep });
  const filter = res.grep ? ` ${dim('filtered by')} ${paint('highlight', `"${res.grep}"`)}` : '';
  console.log(`${paint('warn', icon('warn'))} Streaming console log ${dim('(Ctrl+C to stop)')}${filter}`);
  if (res.buffer && res.buffer.length) console.log(res.buffer.map(formatLogLine).join('\n'));
  let stop = null;
  let stopped = false;
  try {
    await new Promise((resolve) => {
      const onLine = (event, data) => {
        if (event === EVENT_LOG_LINE) console.log(formatLogLine(data.message != null ? data.message : data.line));
      };
      ctx.client.on('event', onLine);
      stop = () => {
        if (stopped) return;
        stopped = true;
        ctx.client.removeListener('event', onLine);
        ctx.client.request('monitor.log.stop').catch(() => {});
        resolve();
      };
      process.once('SIGINT', stop);
      ctx.interruptHandler = stop;
      ctx.logTeardown = stop;
    });
  } finally {
    if (stop) {
      process.removeListener('SIGINT', stop);
      if (ctx.interruptHandler === stop) ctx.interruptHandler = null;
      if (ctx.logTeardown === stop) ctx.logTeardown = null;
    }
  }
}

module.exports = { stats, tps, disk, players, top, log };
