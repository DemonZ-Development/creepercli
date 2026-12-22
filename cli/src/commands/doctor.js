'use strict';

const { paint, bold, dim, icon, ratioRole } = require('../theme');
const { friendly, PROTOCOL_VERSION } = require('../protocol');
const { formatTps, formatUptime, humanSize } = require('../formatters');

async function runDoctor(ctx) {
  const results = [];
  const client = ctx && ctx.client;

  async function probe(name, fn) {
    const startedAt = Date.now();
    try {
      const detail = await fn();
      results.push({ name, ok: true, detail, ms: Date.now() - startedAt });
      return true;
    } catch (err) {
      results.push({ name, ok: false, detail: friendly(err), ms: Date.now() - startedAt });
      return false;
    }
  }

  await probe('Connectivity', async () => {
    const startedAt = Date.now();
    const res = await client.request('ping', {}, { timeoutMs: 5000 });
    const latency = Date.now() - startedAt;
    if (!res || typeof res.protocol !== 'number') throw new Error('Server did not report a protocol version');
    if (res.protocol !== PROTOCOL_VERSION) {
      throw new Error(`Protocol mismatch: server speaks v${res.protocol}, CLI expects v${PROTOCOL_VERSION}`);
    }
    const plugin = res.pluginVersion ? `plugin v${res.pluginVersion}` : 'plugin unknown';
    return `${paint('info', `protocol v${res.protocol}`)} ${dim('·')} ${paint('info', plugin)} ${dim('·')} ${paint('accent', `${latency}ms`)}`;
  });

  await probe('Session', async () => {
    const res = await client.request('auth.whoami', {}, { timeoutMs: 5000 });
    const user = bold(paint('primary', res.username || ctx.username || 'unknown'));
    const totp = res.totpEnabled ? paint('success', '2FA on') : paint('warn', '2FA off');
    const minutes = Number.isFinite(res.expiresInSeconds) ? Math.max(1, Math.floor(res.expiresInSeconds / 60)) : null;
    const expiry = minutes != null ? ` ${dim('·')} ${paint('accent', `expires in ${minutes}m`)}` : '';
    return `user ${user} ${dim('·')} ${totp}${expiry}`;
  });

  await probe('Stats', async () => {
    const res = await client.request('monitor.stats', {}, { timeoutMs: 10000 });
    const parts = [];
    if (Number.isFinite(res.uptimeMs)) parts.push(`uptime ${paint('info', formatUptime(res.uptimeMs))}`);
    const mem = res.memory || {};
    if (Number.isFinite(mem.heapUsed) && Number.isFinite(mem.heapMax) && mem.heapMax > 0) {
      const ratio = Math.max(0, Math.min(1, mem.heapUsed / mem.heapMax));
      parts.push(`heap ${paint(ratioRole(ratio), `${humanSize(mem.heapUsed)} / ${humanSize(mem.heapMax)} (${Math.round(ratio * 100)}%)`)}`);
    }
    const disk = res.disk || {};
    if (Number.isFinite(disk.used) && Number.isFinite(disk.total) && disk.total > 0) {
      const ratio = Math.max(0, Math.min(1, disk.used / disk.total));
      parts.push(`disk ${paint(ratioRole(ratio), `${Math.round(ratio * 100)}%`)}`);
    }
    if (!parts.length) throw new Error('Server returned no stats');
    return parts.join(` ${dim('·')} `);
  });

  await probe('TPS', async () => {
    const res = await client.request('monitor.tps', {}, { timeoutMs: 10000 });
    if (!Number.isFinite(res.tps1m)) throw new Error('Server returned no TPS data');
    return formatTps(res);
  });

  const failed = results.filter((r) => !r.ok).length;
  return { ok: failed === 0, failed, passed: results.length - failed, results };
}

function formatDoctor(report, ctx = {}) {
  const lines = [];
  const host = ctx.cfg ? `${ctx.cfg.host}${ctx.cfg.port ? `:${ctx.cfg.port}` : ''}` : '';
  lines.push(
    host
      ? `${bold(paint('primary', 'CreeperCLI doctor'))} ${dim(`· ${host}`)}`
      : bold(paint('primary', 'CreeperCLI doctor')),
  );
  const width = Math.max(...report.results.map((r) => r.name.length), 12) + 2;
  for (const item of report.results) {
    const mark = item.ok ? paint('success', icon('check')) : paint('error', icon('cross'));
    const label = item.ok ? paint('file', item.name.padEnd(width)) : paint('error', item.name.padEnd(width));
    const suffix = item.ms != null && item.name !== 'Connectivity' ? dim(` (${item.ms}ms)`) : '';
    lines.push(`  ${mark} ${label} ${item.detail}${suffix}`);
  }
  const summary = report.ok
    ? paint('success', `All ${report.passed} checks passed.`)
    : paint('error', `${report.failed} of ${report.results.length} checks failed.`);
  lines.push('');
  lines.push(`  ${report.ok ? paint('info', icon('info')) : paint('warn', icon('warn'))} ${summary}`);
  return lines.join('\n');
}

async function doctor(ctx) {
  const report = await runDoctor(ctx);
  console.log(formatDoctor(report, ctx));
  return report.ok ? 0 : 1;
}

module.exports = { doctor, runDoctor, formatDoctor };
