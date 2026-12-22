'use strict';

const fsCmds = require('./fs');
const searchCmds = require('./search');
const execCmds = require('./exec');
const monitorCmds = require('./monitor');
const authCmds = require('./auth');
const uiCmds = require('./ui');
const doctorCmds = require('./doctor');
const { cpush, cpull, csync, transfers } = require('../transfer');
const { friendly } = require('../protocol');
const { paint, bold, dim, icon } = require('../theme');
const { closestMatch } = require('../suggest');

const GROUPS = [
  { name: 'Files', commands: [
    { name: 'pwd', run: fsCmds.pwd, desc: 'Print working directory', usage: 'pwd' },
    {
      name: 'ls', run: fsCmds.ls, desc: 'List directory (flags: -l, -a)', usage: 'ls [-l] [-a] [path]',
      flags: ['-l', '-a'],
      options: [{ flag: '-l', desc: 'Long format with permissions, size, and modified time' }, { flag: '-a', desc: 'Include dotfiles' }],
    },
    { name: 'cd', run: fsCmds.cd, desc: 'Change directory', usage: 'cd [path]', examples: ['cd /plugins', 'cd ..', 'cd ~'] },
    {
      name: 'tree', run: fsCmds.tree, desc: 'Show directory tree (flag: --depth N)', usage: 'tree [--depth N] [path]',
      flags: ['--depth', '-d'], options: [{ flag: '--depth, -d N', desc: 'Maximum depth to descend (default 3)' }],
    },
    { name: 'cat', run: fsCmds.cat, desc: 'Print file contents', usage: 'cat <path>' },
    {
      name: 'head', run: fsCmds.head, desc: 'Print first lines of a file (-n N)', usage: 'head [-n N] <path>',
      flags: ['-n'], options: [{ flag: '-n N', desc: 'Number of lines (default 10)' }],
    },
    {
      name: 'tail', run: fsCmds.tail, desc: 'Print last lines of a file (-n N)', usage: 'tail [-n N] <path>',
      flags: ['-n'], options: [{ flag: '-n N', desc: 'Number of lines (default 10)' }],
    },
    { name: 'wc', run: fsCmds.wc, desc: 'Count lines/words/chars of a file', usage: 'wc <path>' },
    { name: 'touch', run: fsCmds.touch, desc: 'Create or update a file', usage: 'touch <path>' },
    {
      name: 'mkdir', run: fsCmds.mkdir, desc: 'Create directory (flag: -p)', usage: 'mkdir [-p] <path>',
      flags: ['-p', '--parents'], options: [{ flag: '-p, --parents', desc: 'Create parent directories as needed' }],
    },
    {
      name: 'rm', run: fsCmds.rm, desc: 'Remove file/directory (flag: -r)', usage: 'rm [-r] <path>',
      flags: ['-r', '-R', '--recursive'], options: [{ flag: '-r, -R, --recursive', desc: 'Remove directories recursively' }],
    },
    {
      name: 'cp', run: fsCmds.cp, desc: 'Copy file/directory (flag: -r)', usage: 'cp [-r] <src> <dst>',
      flags: ['-r', '-R', '--recursive'], options: [{ flag: '-r, -R, --recursive', desc: 'Copy directories recursively' }],
    },
    { name: 'mv', run: fsCmds.mv, desc: 'Move/rename a file', usage: 'mv <src> <dst>' },
    { name: 'info', run: fsCmds.info, desc: 'Show file info (perms, size, mtime)', usage: 'info <path>' },
    { name: 'sha256', run: fsCmds.hash, desc: 'Compute SHA-256 checksum of a file', usage: 'sha256 <path>', examples: ['sha256 plugins/CreeperCLI.jar'] },
    { name: 'hash', run: fsCmds.hash, desc: 'Alias of sha256', usage: 'hash <path>' },
    { name: 'du', run: fsCmds.du, desc: 'Show disk usage of a file or directory', usage: 'du [path]', examples: ['du /world', 'du plugins'] },
    { name: 'diff', run: fsCmds.diff, desc: 'Show unified diff between two remote files', usage: 'diff <a> <b>', examples: ['diff server.properties server.properties.bak'] },
    { name: 'edit', run: fsCmds.edit, desc: 'Edit a remote file in your local $EDITOR', usage: 'edit <path>', examples: ['edit server.properties', 'edit config/paper-global.yml'] },
  ] },
  { name: 'Search', commands: [
    {
      name: 'grep', run: searchCmds.grep, desc: 'Search file contents (flags: -i, --max-depth N)', usage: 'grep [options] <pattern> [path]',
      flags: ['-i', '--ignore-case', '-r', '-n', '--max-depth', '--max-results'],
      options: [
        { flag: '-i, --ignore-case', desc: 'Case-insensitive search' },
        { flag: '-n, --line-number', desc: 'Show line numbers' },
        { flag: '--max-depth N', desc: 'Directory recursion depth (default 6)' },
        { flag: '--max-results N', desc: 'Stop after N matches (default 1000)' },
      ],
    },
    {
      name: 'find', run: searchCmds.find, desc: 'Find files by glob (flag: --glob "**/*.jar")', usage: 'find [path] [--glob <pattern>] [--max-depth N]',
      flags: ['--glob', '-g', '--max-depth'],
      options: [
        { flag: '--glob, -g <pattern>', desc: 'Glob pattern to match (default *)' },
        { flag: '--max-depth N', desc: 'Maximum depth (default 12)' },
      ],
    },
  ] },
  { name: 'Server', commands: [
    { name: 'players', run: monitorCmds.players, desc: 'List online players with ping and server', usage: 'players' },
    { name: 'exec', run: execCmds.exec, desc: 'Run a Minecraft console command (allowlisted)', usage: 'exec <minecraft command>', examples: ['exec list', 'exec tps'] },
    { name: 'say', run: execCmds.say, desc: 'Shortcut for "exec say ..."', usage: 'say <message>' },
    { name: 'restart', run: execCmds.restart, desc: 'Shortcut for "exec restart"', usage: 'restart' },
  ] },
  { name: 'Monitoring', commands: [
    { name: 'stats', run: monitorCmds.stats, desc: 'Server CPU/RAM/disk stats', usage: 'stats' },
    { name: 'tps', run: monitorCmds.tps, desc: 'Server TPS (1m/5m/15m)', usage: 'tps' },
    { name: 'disk', run: monitorCmds.disk, desc: 'Show disk usage for the server filesystem', usage: 'disk [path]', examples: ['disk', 'disk /plugins'] },
    {
      name: 'log', run: monitorCmds.log, desc: 'Follow the server console (flag: --grep <regex>)', usage: 'log [--grep <regex>]',
      flags: ['--grep'], options: [{ flag: '--grep <regex>', desc: 'Only show lines matching the pattern' }],
      examples: ['log', 'log --grep ERROR'],
    },
    { name: 'top', run: monitorCmds.top, desc: 'Live dashboard (q to quit)', usage: 'top [--refresh <ms>]', examples: ['top', 'creepercli top --refresh 1000'] },
    { name: 'doctor', run: doctorCmds.doctor, desc: 'Check connectivity, session, and server health', usage: 'doctor' },
  ] },
  { name: 'Transfers', commands: [
    {
      name: 'cpush', run: cpush, desc: 'Upload a local file to the server',
      usage: 'cpush [--force] [--resume [id]] <local-file> <remote-path>',
      flags: ['--force', '--resume'],
      options: [
        { flag: '--force', desc: 'Overwrite an existing remote file' },
        { flag: '--resume [id]', desc: 'Resume an active server upload by transfer id' },
      ],
    },
    { name: 'cpull', run: cpull, desc: 'Download a server file locally', usage: 'cpull <remote-path> <local-file>' },
    { name: 'transfers', run: transfers, desc: 'List active transfers that can be resumed', usage: 'transfers' },
    {
      name: 'csync', run: csync, desc: 'Synchronize local/remote directories (flag: --yes)', usage: 'csync [--yes] <remote-dir> <local-dir>',
      flags: ['--yes', '-y'], options: [{ flag: '--yes, -y', desc: 'Skip confirmation prompts' }],
    },
  ] },
  { name: 'Account', commands: [
    { name: 'login', run: authCmds.login, desc: 'Authenticate and store a session token', usage: 'login' },
    { name: 'logout', run: authCmds.logout, desc: 'Invalidate session and clear local credentials', usage: 'logout' },
    { name: 'passwd', run: authCmds.passwd, desc: 'Change your password', usage: 'passwd' },
    {
      name: 'totp', run: authCmds.totp, desc: 'Manage 2FA: totp setup | totp disable', usage: 'totp <setup|disable>',
      completions: ['setup', 'disable'],
    },
    { name: 'whoami', run: authCmds.whoami, desc: 'Show current session info', usage: 'whoami' },
    { name: 'ping', run: authCmds.ping, desc: 'Check server connectivity', usage: 'ping' },
  ] },
  { name: 'Interface', commands: [
    { name: 'help', run: help, desc: 'Show this help (help <command> for details)', usage: 'help [command]' },
    { name: 'theme', run: uiCmds.theme, desc: 'List or switch color themes', usage: 'theme [name]', examples: ['theme', 'theme nether', 'theme end'] },
    { name: 'banner', run: uiCmds.banner, desc: 'Show the CreeperCLI banner', usage: 'banner' },
    { name: 'clear', run: uiCmds.clear, desc: 'Clear the terminal screen', usage: 'clear' },
    { name: 'cls', run: uiCmds.clear, desc: 'Clear the terminal screen (alias of clear)', usage: 'cls' },
    { name: 'version', run: uiCmds.version, desc: 'Show CLI and protocol version', usage: 'version' },
    { name: 'exit', run: exitCmd, desc: 'Leave the REPL', usage: 'exit' },
    { name: 'quit', run: exitCmd, desc: 'Leave the REPL', usage: 'quit' },
    { name: 'q', run: exitCmd, desc: 'Leave the REPL', usage: 'q' },
  ] },
];

const COMMANDS = GROUPS.flatMap((group) => group.commands.map((cmd) => ({ ...cmd, group: group.name })));

function find(name) {
  return COMMANDS.find((c) => c.name === name);
}

function splitArgs(input) {
  const args = [];
  let cur = '';
  let quote = null;
  let escaped = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (escaped) {
      cur += ch;
      escaped = false;
    } else if (ch === '\\') {
      const next = input[i + 1];
      const escapable = next != null && (next === '\\' || next === '"' || next === "'" || /\s/.test(next));
      if (escapable) escaped = true;
      else cur += ch;
    } else if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (cur) {
        args.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (escaped) cur += '\\';
  if (cur) args.push(cur);
  return args;
}

async function runCommand(ctx, input) {
  let trimmed = input.trim();
  if (!trimmed || trimmed.startsWith('#')) return 0;

  if (trimmed.startsWith('creepercli.exe ')) {
    trimmed = trimmed.slice(15).trim();
  } else if (trimmed.startsWith('creepercli ')) {
    trimmed = trimmed.slice(11).trim();
  }

  const args = splitArgs(trimmed);
  if (!args.length) return 0;
  const cmd = find(args[0]);
  if (!cmd) {
    const suggestion = closestMatch(args[0], COMMANDS.map((c) => c.name));
    const hint = suggestion ? `did you mean "${suggestion}"?` : 'try "help"';
    console.error(`${paint('error', icon('cross'))} ${paint('error', `Unknown command: ${args[0]}`)} ${dim(`(${hint})`)}`);
    if (ctx) ctx.lastExit = 1;
    return 1;
  }
  try {
    const rc = await cmd.run(ctx, args.slice(1));
    const code = rc == null ? 0 : rc;
    if (ctx) ctx.lastExit = code;
    return code;
  } catch (err) {
    console.error(`${paint('error', icon('cross'))} ${paint('error', `Error: ${friendly(err)}`)}`);
    if (ctx) ctx.lastExit = 1;
    return 1;
  }
}

function formatCommandHelp(cmd) {
  const lines = [];
  lines.push(`${bold(paint('primary', cmd.name))} ${dim('—')} ${cmd.desc}`);
  lines.push(`${paint('muted', 'Usage:')}   ${paint('accent', cmd.usage || cmd.name)}`);
  if (Array.isArray(cmd.options) && cmd.options.length) {
    lines.push('');
    lines.push(paint('muted', 'Options:'));
    const width = Math.max(...cmd.options.map((o) => o.flag.length)) + 2;
    for (const option of cmd.options) {
      lines.push(`  ${paint('accent', option.flag.padEnd(width))} ${paint('file', option.desc)}`);
    }
  }
  if (Array.isArray(cmd.examples) && cmd.examples.length) {
    lines.push('');
    lines.push(paint('muted', 'Examples:'));
    for (const example of cmd.examples) {
      lines.push(`  ${dim('$')} ${paint('path', example)}`);
    }
  }
  return lines.join('\n');
}

function formatHelp() {
  const lines = [];
  lines.push(`${bold(paint('primary', 'CreeperCLI commands'))} ${dim('· type "help <command>" for usage and examples')}`);
  for (const group of GROUPS) {
    lines.push('');
    lines.push(paint('accent', group.name));
    const width = Math.max(...group.commands.map((c) => c.name.length)) + 2;
    for (const cmd of group.commands) {
      lines.push(`  ${paint('primary', cmd.name.padEnd(width))} ${paint('file', cmd.desc)}`);
    }
  }
  return lines.join('\n');
}

function help(ctx, args = []) {
  const target = args && args[0];
  if (target) {
    const cmd = find(target);
    if (!cmd) {
      const suggestion = closestMatch(target, COMMANDS.map((c) => c.name));
      const hint = suggestion ? ` Did you mean "${suggestion}"?` : '';
      console.error(`${paint('error', icon('cross'))} ${paint('error', `Unknown command: ${target}.${hint}`)}`);
      return 1;
    }
    console.log(formatCommandHelp(cmd));
    return 0;
  }
  console.log(formatHelp());
  return 0;
}

function exitCmd(ctx) {
  ctx.exit = true;
  return 0;
}

module.exports = { COMMANDS, GROUPS, find, splitArgs, runCommand, help, formatHelp, formatCommandHelp };
