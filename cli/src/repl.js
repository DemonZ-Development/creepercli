'use strict';

const fs = require('fs');
const readline = require('readline');
const { COMMANDS, find, runCommand } = require('./commands');
const { paint, bold, dim, icon, themeNames } = require('./theme');
const { formatBanner, formatWelcome } = require('./banner');

const COMMAND_NAMES = COMMANDS.map((c) => c.name);

function prompt(ctx) {
  const cfg = ctx.cfg || {};
  const user = ctx.username || '?';
  const host = cfg.host || '?';
  const cwd = ctx.cwd || '/';
  const failed = ctx.lastExit != null && ctx.lastExit !== 0;
  const glyph = paint(failed ? 'error' : 'primary', icon('prompt'));
  return `${bold(paint('primary', user))}${dim('@')}${paint('accent', host)}${dim(':')}${paint('path', cwd)} ${glyph} `;
}

function completeLine(line) {
  const endsWithSpace = /\s$/.test(line);
  const trimmed = line.replace(/^\s+/, '');
  if (!trimmed) return [COMMAND_NAMES, ''];
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1 && !endsWithSpace) {
    const token = parts[0];
    return [COMMAND_NAMES.filter((name) => name.startsWith(token)), token];
  }
  const cmdName = parts[0];
  const cmd = find(cmdName);
  const token = endsWithSpace ? '' : parts[parts.length - 1];
  let pool = [];
  if (cmdName === 'help') pool = COMMAND_NAMES;
  else if (cmdName === 'theme') pool = themeNames();
  else if (cmd && Array.isArray(cmd.completions)) pool = cmd.completions;
  else if (cmd && Array.isArray(cmd.flags)) {
    pool = token === '' || token.startsWith('-') ? cmd.flags : [];
  }
  if (!pool.length) return [[], token];
  const hits = token === '' ? pool.slice() : pool.filter((item) => item.startsWith(token));
  return [hits, token];
}

async function gatherWelcome(ctx) {
  const cfg = ctx.cfg || {};
  const info = {
    username: ctx.username,
    host: cfg.host,
    port: cfg.port,
    cwd: ctx.cwd || '/',
  };
  const client = ctx.client;
  if (client && typeof client.request === 'function') {
    const probes = await Promise.allSettled([
      client.request('ping', {}, { timeoutMs: 3000 }),
      client.request('auth.whoami', {}, { timeoutMs: 3000 }),
    ]);
    const pong = probes[0].status === 'fulfilled' ? probes[0].value : null;
    const who = probes[1].status === 'fulfilled' ? probes[1].value : null;
    if (pong) {
      info.pluginVersion = pong.pluginVersion;
      info.protocol = pong.protocol;
    }
    if (who) {
      if (who.username) info.username = who.username;
      if (who.cwd) info.cwd = who.cwd;
      info.session = { totpEnabled: who.totpEnabled, expiresInSeconds: who.expiresInSeconds };
    }
  }
  return info;
}

function startRepl(ctx, io = {}) {
  const input = io.input || process.stdin;
  const output = io.output || process.stdout;
  const cfg = ctx.cfg || {};

  const rl = readline.createInterface({
    input,
    output,
    terminal: Boolean(output.isTTY),
    historySize: 1000,
    completer: (line) => completeLine(line),
  });

  let closed = false;
  const showIntro = Boolean(output.isTTY);
  let promptReady = !showIntro;

  try {
    const history = fs.readFileSync(cfg.historyFile, 'utf8').split('\n').filter(Boolean).reverse();
    rl.history = history;
  } catch {
  }
  rl.on('history', (history) => {
    try {
      fs.writeFileSync(cfg.historyFile, history.filter(Boolean).join('\n') + '\n', { mode: 0o600 });
    } catch {
    }
  });

  function renderPrompt() {
    if (closed || !promptReady) return;
    rl.setPrompt(prompt(ctx));
    rl.prompt();
  }

  if (showIntro) {
    (async () => {
      if (cfg.banner !== false && !ctx.bannerShown) {
        output.write(formatBanner() + '\n\n');
      }
      ctx.bannerShown = true;
      const info = await gatherWelcome(ctx);
      if (closed) return;
      output.write(formatWelcome(info) + '\n\n');
      promptReady = true;
      renderPrompt();
    })().catch(() => {
      promptReady = true;
      renderPrompt();
    });
  } else {
    renderPrompt();
  }

  const queue = [];
  let running = false;
  async function pump() {
    if (running) return;
    running = true;
    while (queue.length) {
      const line = queue.shift();
      await runCommand(ctx, line);
      if (ctx.exit) {
        queue.length = 0;
        running = false;
        rl.close();
        return;
      }
      renderPrompt();
    }
    running = false;
  }

  rl.on('line', (line) => {
    queue.push(line);
    pump();
  });

  rl.on('SIGINT', () => {
    if (running) {
      if (ctx.interruptHandler) {
        output.write(`\n${paint('warn', '(interrupted)')}\n`);
        ctx.interruptHandler();
      } else {
        output.write(`\n${dim('(interrupt)')}\n`);
      }
      return;
    }
    rl.question(`${paint('warn', 'Really quit?')} [y/N] `, (answer) => {
      if (/^y/i.test(answer.trim())) rl.close();
      else rl.prompt();
    });
  });

  rl.on('close', async () => {
    closed = true;
    await ctx.client.flush();
    ctx.client.close();
  });

  return rl;
}

module.exports = { startRepl, prompt, completeLine };
