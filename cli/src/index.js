'use strict';

const { CreeperClient } = require('./client');
const { load: loadConfig, applyFlags } = require('./config');
const session = require('./session');
const { startRepl } = require('./repl');
const { runCommand, formatHelp } = require('./commands');
const { doLogin } = require('./commands/auth');
const { friendly, PROTOCOL_VERSION } = require('./protocol');
const { checkUpdate } = require('./update');
const { configure, paint, bold, dim, icon } = require('./theme');
const { formatBanner } = require('./banner');
const pkg = require('../package.json');

const LOCAL_COMMANDS = new Set(['help', 'theme', 'banner', 'clear', 'cls', 'version']);

function configureTheme(flags, cfg) {
  return configure({
    theme: flags.theme || process.env.CREEPERCLI_THEME || cfg.theme || 'creeper',
    color: flags.color,
    ascii: flags.ascii,
    stream: process.stdout,
  });
}

function printVersion() {
  console.log(`${bold(paint('primary', `creepercli v${pkg.version}`))} ${dim(`(protocol v${PROTOCOL_VERSION})`)}`);
}

async function main(argv) {
  const flags = parseFlags(argv);
  const cfg = applyFlags(loadConfig(), flags);
  configureTheme(flags, cfg);
  if (flags.help) {
    printUsage();
    return 0;
  }
  if (flags.version) {
    printVersion();
    return 0;
  }
  const args = flags.args;
  const cmd = args[0];

  if (LOCAL_COMMANDS.has(cmd)) {
    const ctx = { client: null, cfg, username: null, cwd: '/', exit: false, flags };
    return await runCommand(ctx, args.join(' '));
  }

  if (cmd === 'login') {
    const client = await connect(cfg);
    const bannerShown = Boolean(process.stdout.isTTY && cfg.banner !== false);
    if (bannerShown) console.log(formatBanner() + '\n');
    const ctx = { client, cfg, username: null, cwd: '/', exit: false, flags, bannerShown };
    try {
      const res = await doLogin(ctx);
      if (res && res.token && process.stdout.isTTY) {
        startRepl(ctx);
        return 0;
      }
    } catch (err) {
      console.error(`\n${paint('error', `${icon('cross')} Error: ${friendly(err)}`)}\n`);
      client.close();
      return 1;
    } finally {
      if (!ctx.exit && !process.stdout.isTTY) {
        client.close();
      }
    }
    return 0;
  }

  checkUpdate();

  if (cmd === 'logout') {
    const client = await connect(cfg);
    try {
      const creds = session.load(cfg.host, cfg.port);
      if (creds) {
        await runCommand({ client, cfg, username: creds.username, cwd: '/' }, 'logout');
      } else {
        console.log('No local session to clear.');
      }
    } finally {
      client.close();
    }
    return 0;
  }

  const client = await connect(cfg);
  const ctx = { client, cfg, username: null, cwd: '/', exit: false, flags, bannerShown: false };
  let creds = session.load(cfg.host, cfg.port);
  if (creds) {
    ctx.username = creds.username;
    try {
      const resume = await client.request('auth.resume', { token: creds.token }, { timeoutMs: 15000 });
      ctx.username = resume.username;
      ctx.cwd = resume.cwd || '/';
      ctx.sessionToken = creds.token;
      session.save({ ...creds, expiresAt: Date.now() + (resume.expiresInSeconds || 0) * 1000 });
    } catch (err) {
      if (err.code === 'E_SESSION_EXPIRED' || err.code === 'E_UNAUTHORIZED') {
        session.clear();
        creds = null;
        ctx.sessionToken = null;
        console.log(paint('warn', `${icon('warn')} Session expired, please log in.`));
      } else {
        throw err;
      }
    }
  }
  if (!creds) {
    if (!process.stdout.isTTY) {
      console.error(paint('error', `${icon('cross')} Not authenticated and no interactive terminal is attached. Run "creepercli login" first.`));
      client.close();
      return 1;
    }
    if (cfg.banner !== false) {
      console.log(formatBanner() + '\n');
      ctx.bannerShown = true;
    }
    await doLogin(ctx);
  }
  if (!cmd || cmd === 'repl' || cmd === 'shell') {
    startRepl(ctx);
    return 0;
  }
  try {
    return await runCommand(ctx, args.join(' '));
  } finally {
    client.close();
  }
}

function parseFlags(argv) {
  const flags = {
    args: [],
    host: null,
    port: null,
    editor: null,
    refresh: null,
    theme: null,
    color: undefined,
    ascii: undefined,
    banner: true,
    yes: false,
    help: false,
    version: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--host') {
      if (i + 1 < argv.length) flags.host = argv[++i];
    } else if (a === '--port') {
      if (i + 1 < argv.length) flags.port = parseInt(argv[++i], 10);
    } else if (a === '--editor') {
      if (i + 1 < argv.length) flags.editor = argv[++i];
    } else if (a === '--refresh') {
      if (i + 1 < argv.length) flags.refresh = parseInt(argv[++i], 10);
    } else if (a === '--theme') {
      if (i + 1 < argv.length) flags.theme = argv[++i];
    } else if (a.startsWith('--host=')) {
      flags.host = a.slice(7);
    } else if (a.startsWith('--port=')) {
      flags.port = parseInt(a.slice(7), 10);
    } else if (a.startsWith('--editor=')) {
      flags.editor = a.slice(9);
    } else if (a.startsWith('--refresh=')) {
      flags.refresh = parseInt(a.slice(10), 10);
    } else if (a.startsWith('--theme=')) {
      flags.theme = a.slice(8);
    } else if (a === '--yes' || a === '-y') {
      flags.yes = true;
    } else if (a === '--no-color' || a === '--color=never') {
      flags.color = false;
    } else if (a === '--color' || a === '--color=always') {
      flags.color = true;
    } else if (a === '--ascii') {
      flags.ascii = true;
    } else if (a === '--no-banner') {
      flags.banner = false;
    } else if (a === '--help' || a === '-h') {
      flags.help = true;
    } else if (a === '--version' || a === '-v') {
      flags.version = true;
    } else {
      flags.args.push(a);
    }
  }
  return flags;
}

async function connect(cfg) {
  const client = new CreeperClient({ host: cfg.host, port: cfg.port });
  try {
    await client.connect();
    return client;
  } catch (err) {
    const codeStr = err.code || err.message;
    console.error(`\n${paint('error', `${icon('cross')} Error: Cannot connect to server at ${cfg.host}:${cfg.port} (${codeStr})`)}\n`);
    console.error(dim('--------------------------------------------------------------------------------'));
    console.error(bold(paint('primary', 'CREEPER CLI SETUP & TROUBLESHOOTING GUIDE')));
    console.error(dim('--------------------------------------------------------------------------------\n'));
    console.error(bold(paint('accent', '1. INSTALL THE PLUGIN ON YOUR MINECRAFT SERVER:')));
    console.error(`   * Place ${paint('path', `CreeperCLI-${pkg.version}.jar`)} inside your server's 'plugins/' folder.`);
    console.error(`   * Start or restart your server (Paper / Spigot 26.x, Velocity, or BungeeCord).\n`);
    console.error(bold(paint('accent', '2. CREATE YOUR ADMIN USER IN SERVER CONSOLE:')));
    console.error(`   * Open your server console (or run in-game as OP):`);
    console.error(`     ${paint('path', '/creepercli user add <username> <password>')}\n`);
    console.error(bold(paint('accent', '3. VERIFY NETWORK & PORT FORWARDING:')));
    console.error(`   * CreeperCLI listens on TCP port ${paint('accent', String(cfg.port))} by default.`);
    console.error(`   * If connecting to a remote server, specify host & port flags:`);
    console.error(`     ${paint('path', `creepercli login --host <your-server-ip> --port ${cfg.port}`)}`);
    console.error(`   * Or set up an SSH tunnel:`);
    console.error(`     ${paint('path', `ssh -L ${cfg.port}:127.0.0.1:${cfg.port} user@<your-server-ip>`)}\n`);
    console.error(dim('--------------------------------------------------------------------------------'));
    console.error(`Documentation: ${paint('accent', 'https://github.com/DemonZ-Development/creepercli')}\n`);
    err.creepercliReported = true;
    throw err;
  }
}

function printUsage() {
  const lines = [];
  lines.push(formatBanner());
  lines.push('');
  lines.push(bold(paint('primary', 'Usage')));
  const usage = [
    ['creepercli login', 'Authenticate with the server'],
    ['creepercli logout', 'Clear the local session'],
    ['creepercli <command> [args...]', 'Run a single command'],
    ['creepercli repl', 'Interactive shell (default)'],
  ];
  const usageWidth = Math.max(...usage.map(([left]) => left.length)) + 2;
  for (const [left, right] of usage) {
    lines.push(`  ${paint('accent', left.padEnd(usageWidth))} ${paint('file', right)}`);
  }
  lines.push('');
  lines.push(bold(paint('primary', 'Options')));
  const options = [
    ['--host <ip>', 'server address (default 127.0.0.1)'],
    ['--port <port>', 'server port (default 45678)'],
    ['--editor <cmd>', 'editor for "edit" (default $EDITOR or vi)'],
    ['--refresh <ms>', 'dashboard refresh rate for "top"'],
    ['--theme <name>', 'color theme: creeper, nether, end, mono'],
    ['--no-color', 'disable ANSI colors (also honors NO_COLOR)'],
    ['--color', 'force ANSI colors'],
    ['--ascii', 'use ASCII-only glyphs (also CREEPERCLI_ASCII=1)'],
    ['--no-banner', 'hide the banner on startup'],
    ['--yes / -y', 'auto-confirm transfers (csync)'],
    ['--version / -v', 'print version and exit'],
    ['--help / -h', 'show this help'],
  ];
  const optionWidth = Math.max(...options.map(([left]) => left.length)) + 2;
  for (const [left, right] of options) {
    lines.push(`  ${paint('accent', left.padEnd(optionWidth))} ${paint('file', right)}`);
  }
  lines.push('');
  lines.push(formatHelp());
  lines.push('');
  lines.push(bold(paint('primary', 'Examples')));
  const examples = [
    'creepercli login --host 10.0.0.5 --port 45678',
    'creepercli ls -l /plugins',
    'creepercli edit server.properties',
    'creepercli csync /plugins ./plugins --yes',
    'creepercli top --refresh 1000',
  ];
  for (const example of examples) {
    lines.push(`  ${dim('$')} ${paint('path', example)}`);
  }
  lines.push('');
  lines.push(bold(paint('primary', 'Environment')));
  const env = [
    ['CREEPERCLI_THEME', 'default theme name'],
    ['CREEPERCLI_ASCII=1', 'use ASCII-only glyphs'],
    ['CREEPERCLI_NO_UPDATE_CHECK=1', 'skip the DemonZ update check'],
    ['NO_COLOR=1', 'disable ANSI colors'],
  ];
  const envWidth = Math.max(...env.map(([left]) => left.length)) + 2;
  for (const [left, right] of env) {
    lines.push(`  ${paint('accent', left.padEnd(envWidth))} ${paint('file', right)}`);
  }
  lines.push('');
  lines.push(dim('Run "help" inside the REPL for the full command reference, or "help <command>" for details.'));
  console.log(lines.join('\n'));
}

module.exports = { main, parseFlags, configureTheme };
