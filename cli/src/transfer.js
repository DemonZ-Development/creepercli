'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { confirm } = require('./prompts');
const { Progress } = require('./progress');
const { ProtocolError, ERR } = require('./protocol');
const { paint, dim, icon } = require('./theme');
const { formatTransfers } = require('./formatters');
const session = require('./session');
const { doLogin } = require('./commands/auth');

const MAX_TRANSFER_CHUNK_BYTES = 1024 * 1024;
const RECOVERY_LIMIT = 5;
const TRANSFERS_FILE = path.join(session.DIR, 'transfers.json');
const NETWORK_CODES = new Set([
  'ECONNRESET', 'EPIPE', 'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'EHOSTUNREACH', 'EAI_AGAIN',
]);

function transferStoreFile(ctx) {
  return (ctx && ctx.transfersFile) || TRANSFERS_FILE;
}

function transferKey(ctx, remote) {
  const host = (ctx && ctx.cfg && ctx.cfg.host) || '';
  const port = (ctx && ctx.cfg && ctx.cfg.port) || '';
  return `${host}:${port}:${remote}`;
}

function loadSavedTransfers(filePath) {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSavedTransfers(filePath, data) {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), { mode: 0o600 });
  } catch {
  }
}

function saveTransferState(filePath, key, entry) {
  const data = loadSavedTransfers(filePath);
  data[key] = entry;
  writeSavedTransfers(filePath, data);
}

function removeTransferState(filePath, key) {
  const data = loadSavedTransfers(filePath);
  if (!Object.prototype.hasOwnProperty.call(data, key)) return;
  delete data[key];
  writeSavedTransfers(filePath, data);
}

function parsePushArgs(args) {
  let force = false;
  let resumeRequested = false;
  let resumeId = null;
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--force') {
      force = true;
    } else if (arg.startsWith('--resume=')) {
      resumeRequested = true;
      resumeId = arg.slice(9) || null;
    } else if (arg === '--resume') {
      resumeRequested = true;
      const next = args[i + 1];
      if (next && !next.startsWith('--') && positional.length === 0 && i + 3 < args.length) {
        resumeId = args[++i];
      }
    } else {
      positional.push(arg);
    }
  }
  return { force, resumeRequested, resumeId, positional };
}

function validateTransferStart(start, expectFileMetadata = false) {
  if (!start || typeof start.transferId !== 'string' || !start.transferId) {
    throw new Error('Server returned an invalid transfer id');
  }
  if (!Number.isInteger(start.chunkSize) || start.chunkSize < 1024
      || start.chunkSize > MAX_TRANSFER_CHUNK_BYTES) {
    throw new Error('Server returned an invalid transfer chunk size');
  }
  if (expectFileMetadata) {
    if (!Number.isSafeInteger(start.size) || start.size < 0) {
      throw new Error('Server returned an invalid file size');
    }
    if (typeof start.sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(start.sha256)) {
      throw new Error('Server returned an invalid file checksum');
    }
  }
}

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(file);
    stream.on('data', (d) => hash.update(d));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function isRecoverable(err) {
  if (!err) return false;
  if (NETWORK_CODES.has(err.code)) return true;
  if (err.code === ERR.TIMEOUT || err.code === ERR.SESSION_EXPIRED) return true;
  if (err.code === ERR.INTERNAL) {
    return /connection|socket|closed|reset|epipe|broken pipe/i.test(err.message || '');
  }
  return false;
}

async function ensureAuthenticated(ctx) {
  if (!ctx || !ctx.client || !ctx.cfg) {
    throw new ProtocolError(ERR.INTERNAL, 'Connection context is unavailable');
  }
  if (!ctx.client.socket || ctx.client.socket.destroyed || ctx.client.socket.writable === false) {
    await ctx.client.reconnect();
    console.log(`${paint('warn', icon('warn'))} Connection lost, reconnected to ${ctx.cfg.host}:${ctx.cfg.port}.`);
  }
  const creds = ctx.sessionToken ? null : session.load(ctx.cfg.host, ctx.cfg.port);
  const token = ctx.sessionToken || (creds && creds.token);
  if (!token) {
    throw new ProtocolError(ERR.SESSION_EXPIRED, 'Session expired and no stored credentials; run "creepercli login" first');
  }
  try {
    const res = await ctx.client.request('auth.resume', { token }, { timeoutMs: 15000 });
    ctx.username = res.username;
    ctx.cwd = res.cwd || ctx.cwd;
    ctx.sessionToken = token;
    if (creds) session.save({ ...creds, expiresAt: Date.now() + (res.expiresInSeconds || 0) * 1000 });
    return;
  } catch (err) {
    if (err.code !== ERR.SESSION_EXPIRED && err.code !== ERR.UNAUTHORIZED) throw err;
  }
  if (!process.stdin.isTTY) {
    throw new ProtocolError(ERR.SESSION_EXPIRED, 'Session expired during transfer; run "creepercli login" and retry');
  }
  session.clear();
  console.log(`${paint('warn', icon('warn'))} Session expired, log in again to resume the transfer.`);
  await doLogin(ctx);
}

async function requestWithRecovery(ctx, action, params, timeoutMs, maxRecoveries = RECOVERY_LIMIT) {
  let recoveries = 0;
  while (true) {
    try {
      return await ctx.client.request(action, params, { timeoutMs });
    } catch (err) {
      if (!isRecoverable(err) || ++recoveries > maxRecoveries) throw err;
      await ensureAuthenticated(ctx);
    }
  }
}

function validateUploadOffset(received, chunkSize, total) {
  if (!Number.isSafeInteger(received) || received < 0 || received > total) {
    throw new Error('Server returned an invalid upload offset');
  }
  if (received % chunkSize !== 0 && received !== total) {
    throw new Error('Server returned an unsupported upload offset');
  }
}

async function findResumeCandidate(ctx, storeFile, key, explicitId, remote, size, sha) {
  if (explicitId) return explicitId;
  const saved = loadSavedTransfers(storeFile)[key];
  if (saved && saved.transferId && saved.size === size && saved.sha256 === sha) {
    return saved.transferId;
  }
  try {
    const active = await ctx.client.request('xfer.active', {}, { timeoutMs: 15000 });
    const list = active && Array.isArray(active.transfers) ? active.transfers : [];
    const match = list.find((entry) => entry.direction === 'push'
      && entry.size === size
      && typeof entry.path === 'string'
      && (entry.path === remote || entry.path === `/${remote.replace(/^\/+/, '')}`));
    return match && match.transferId ? match.transferId : null;
  } catch {
    return null;
  }
}

async function startOrResumePush(ctx, startParams, candidateId, maxRecoveries = RECOVERY_LIMIT) {
  if (candidateId) {
    try {
      return await requestWithRecovery(
        ctx,
        'xfer.push.start',
        { ...startParams, transferId: candidateId },
        60000,
        maxRecoveries,
      );
    } catch (err) {
      if (err.code !== ERR.NO_TRANSFER) throw err;
    }
  }
  return await requestWithRecovery(ctx, 'xfer.push.start', startParams, 60000, maxRecoveries);
}

async function cpush(ctx, args) {
  const { force, resumeRequested, resumeId, positional } = parsePushArgs(args);
  let [local, remote] = positional;
  if (!local || !remote) throw new Error('Usage: cpush [--force] [--resume [id]] <local-file> <remote-path>');
  remote = remote.replace(/\\/g, '/');
  const stat = fs.statSync(local);
  if (!stat.isFile()) throw new Error('Local path must be a file');
  const sha = await sha256File(local);
  const startParams = {
    path: remote,
    size: stat.size,
    sha256: sha,
    force,
  };
  const storeFile = transferStoreFile(ctx);
  const key = transferKey(ctx, remote);
  const saved = loadSavedTransfers(storeFile)[key];
  let candidateId = resumeId || (saved && saved.size === stat.size && saved.sha256 === sha ? saved.transferId : null);
  if (!candidateId && resumeRequested) {
    candidateId = await findResumeCandidate(ctx, storeFile, key, null, remote, stat.size, sha);
  }
  const start = await startOrResumePush(ctx, startParams, candidateId);
  validateTransferStart(start);
  let transferId = start.transferId;
  let chunkSize = start.chunkSize;
  let transferred = Number.isSafeInteger(start.received) && start.received >= 0 ? start.received : 0;
  validateUploadOffset(transferred, chunkSize, stat.size);
  saveTransferState(storeFile, key, {
    transferId,
    remote,
    size: stat.size,
    sha256: sha,
    updatedAt: Date.now(),
  });
  if (start.resumed && transferred > 0) {
    console.log(dim(`Resuming upload at ${transferred} of ${stat.size} bytes.`));
  }
  const progress = new Progress({
    label: path.basename(remote),
    direction: 'up',
    total: stat.size,
    startOffset: transferred,
  });
  let fd = null;
  let buf = Buffer.alloc(chunkSize);
  let index = Math.floor(transferred / chunkSize);
  let recoveries = 0;
  try {
    fd = fs.openSync(local, 'r');
    while (transferred < stat.size) {
      const n = fs.readSync(fd, buf, 0, Math.min(chunkSize, stat.size - transferred), transferred);
      if (n === 0) throw new Error('Local file changed during upload');
      try {
        await ctx.client.request('xfer.push.chunk', {
          transferId,
          index,
          data: buf.subarray(0, n).toString('base64'),
        }, { timeoutMs: 120000 });
        transferred += n;
        index++;
        recoveries = 0;
        progress.update(transferred);
      } catch (err) {
        if (!isRecoverable(err) || ++recoveries > RECOVERY_LIMIT) throw err;
        progress.finish();
        await ensureAuthenticated(ctx);
        const resumed = await startOrResumePush(ctx, startParams, transferId, RECOVERY_LIMIT);
        validateTransferStart(resumed);
        transferId = resumed.transferId;
        chunkSize = resumed.chunkSize;
        if (buf.length !== chunkSize) buf = Buffer.alloc(chunkSize);
        const received = Number.isSafeInteger(resumed.received) && resumed.received >= 0
          ? resumed.received
          : transferred;
        validateUploadOffset(received, chunkSize, stat.size);
        transferred = received;
        index = Math.floor(transferred / chunkSize);
        saveTransferState(storeFile, key, {
          transferId,
          remote,
          size: stat.size,
          sha256: sha,
          updatedAt: Date.now(),
        });
        progress.rebase(transferred);
        progress.update(transferred);
      }
    }
    const finish = await requestWithRecovery(ctx, 'xfer.push.finish', { transferId, sha256: sha }, 300000);
    progress.finish();
    if (!finish || typeof finish.sha256 !== 'string' || finish.sha256.toLowerCase() !== sha) {
      throw new Error('Server reported an unexpected upload checksum');
    }
    removeTransferState(storeFile, key);
    console.log(`Pushed ${local} -> ${finish.target} (${finish.size} bytes, sha256 ${finish.sha256})`);
  } catch (err) {
    progress.finish();
    if (isRecoverable(err)) {
      console.error(dim(`Upload paused at ${transferred}/${stat.size} bytes (id ${transferId}). Re-run cpush to resume.`));
    } else {
      removeTransferState(storeFile, key);
      await ctx.client.request('xfer.abort', { transferId }).catch(() => {});
    }
    throw err;
  } finally {
    if (fd !== null) fs.closeSync(fd);
  }
}

async function cpull(ctx, args) {
  let [remote, local] = args.filter((a) => !a.startsWith('--'));
  if (!remote || !local) throw new Error('Usage: cpull <remote-path> <local-file>');
  remote = remote.replace(/\\/g, '/');
  const start = await requestWithRecovery(ctx, 'xfer.pull.start', { path: remote }, 60000);
  const { transferId, size, sha256: expectedSha, chunkSize } = start;
  const part = `${local}.creepercli-part-${process.pid}-${Date.now()}`;
  const hash = crypto.createHash('sha256');
  const progress = new Progress({ label: path.basename(remote), direction: 'down', total: size });
  let fd = null;
  let transferred = 0;
  let index = 0;
  try {
    validateTransferStart(start, true);
    const parent = path.dirname(path.resolve(local));
    fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
    fd = fs.openSync(part, 'w');
    while (true) {
      const res = await requestWithRecovery(ctx, 'xfer.pull.chunk', { transferId, index }, 120000, RECOVERY_LIMIT);
      const data = Buffer.from(res.data || '', 'base64');
      if (data.length === 0) break;
      if (data.length > chunkSize || transferred + data.length > size) {
        throw new Error('Server sent an invalid transfer chunk');
      }
      fs.writeSync(fd, data, 0, data.length);
      hash.update(data);
      transferred += data.length;
      index++;
      progress.update(transferred);
    }
    fs.closeSync(fd);
    fd = null;
    if (transferred !== size) {
      throw new Error(`Transfer ended early: expected ${size} bytes, received ${transferred}`);
    }
    const actual = await requestWithRecovery(ctx, 'xfer.pull.finish', { transferId, sha256: hash.digest('hex') }, 60000);
    progress.finish();
    if (!actual || typeof actual.sha256 !== 'string'
        || actual.sha256.toLowerCase() !== expectedSha.toLowerCase()) {
      throw new Error('Checksum mismatch: transfer aborted');
    }
    replaceFile(part, local);
    console.log(`Pulled ${remote} -> ${local} (${transferred} bytes, sha256 ${actual.sha256})`);
  } catch (err) {
    if (fd !== null) {
      fs.closeSync(fd);
      fd = null;
    }
    await ctx.client.request('xfer.abort', { transferId }).catch(() => {});
    try { fs.unlinkSync(part); } catch {}
    progress.finish();
    throw err;
  } finally {
    if (fd !== null) fs.closeSync(fd);
  }
}

async function transfers(ctx) {
  const res = await ctx.client.request('xfer.active');
  console.log(formatTransfers(res));
}

async function csync(ctx, args) {
  let [remoteDir, localDir] = args.filter((a) => a !== '-y' && !a.startsWith('--'));
  if (!remoteDir || !localDir) throw new Error('Usage: csync <remote-dir> <local-dir> [--yes]');
  remoteDir = remoteDir.replace(/\\/g, '/');
  const yes = args.includes('--yes') || args.includes('-y') || !!(ctx.flags && ctx.flags.yes);
  await ctx.client.request('fs.mkdir', { path: remoteDir, parents: true }).catch(() => {});

  const remoteInfo = await ctx.client.request('fs.info', { path: remoteDir });
  if (!remoteInfo.isDir || typeof remoteInfo.path !== 'string' || !remoteInfo.path.startsWith('/')) {
    throw new Error('Server returned an invalid sync directory');
  }
  remoteDir = remoteInfo.path;

  const remote = await ctx.client.request('xfer.list', { path: remoteDir }, { timeoutMs: 600000 });
  const remoteMap = new Map();
  for (const e of remote.entries) {
    if (!e.isDir) {
      const rel = relativeRemotePath(remoteDir, e.path);
      if (rel) remoteMap.set(rel, e);
    }
  }
  if (remote.truncated) console.error('(remote listing truncated)');

  const localMap = walkLocal(localDir);

  const toDownload = [];
  const toUpload = [];
  for (const [rel, e] of remoteMap) {
    const local = localMap.get(rel);
    if (!local) {
      toDownload.push(rel);
      continue;
    }
    if (local.size === e.size && local.mtime === e.mtime) continue;
    if (local.size === e.size) {
      let localSha;
      try {
        localSha = await sha256File(path.join(localDir, rel));
      } catch {
        toUpload.push(rel);
        continue;
      }
      if (localSha === e.sha256) continue;
    }
    if (e.mtime > local.mtime) toDownload.push(rel);
    else toUpload.push(rel);
  }
  for (const rel of localMap.keys()) {
    if (!remoteMap.has(rel)) toUpload.push(rel);
  }

  if (!toDownload.length && !toUpload.length) {
    console.log('Directories are in sync.');
    return;
  }
  console.log(`Download: ${toDownload.length} file(s), Upload: ${toUpload.length} file(s)`);
  if (!yes && toUpload.length) {
    const ok = await confirm(`Upload ${toUpload.length} local file(s)?`, false);
    if (!ok) toUpload.length = 0;
  }
  if (!yes && toDownload.length) {
    const ok = await confirm(`Download ${toDownload.length} remote file(s)?`, false);
    if (!ok) toDownload.length = 0;
  }
  for (const rel of toDownload) {
    await cpull(ctx, [joinRemote(remoteDir, rel), path.join(localDir, rel)]);
  }
  for (const rel of toUpload) {
    await cpush(ctx, [path.join(localDir, rel), joinRemote(remoteDir, rel)]);
  }
  console.log('Sync complete.');
}

function joinRemote(base, rel) {
  const cleanBase = base.replace(/\\/g, '/');
  const cleanRel = rel.replace(/\\/g, '/');
  return (cleanBase.endsWith('/') ? cleanBase : cleanBase + '/') + cleanRel;
}

function relativeRemotePath(base, absolutePath) {
  const cleanBase = ('/' + base.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')).replace(/^\/$/, '');
  const cleanPath = '/' + absolutePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleanBase) return cleanPath.replace(/^\//, '');
  if (cleanPath === cleanBase) return '';
  if (!cleanPath.startsWith(cleanBase + '/')) {
    throw new Error(`Server returned path outside sync root: ${absolutePath}`);
  }
  return cleanPath.slice(cleanBase.length + 1);
}

function replaceFile(part, destination) {
  if (!fs.existsSync(destination)) {
    fs.renameSync(part, destination);
    return;
  }
  const backup = `${destination}.creepercli-backup-${process.pid}-${Date.now()}`;
  fs.renameSync(destination, backup);
  try {
    fs.renameSync(part, destination);
  } catch (err) {
    try { fs.renameSync(backup, destination); } catch {}
    throw err;
  }
  try { fs.rmSync(backup, { force: true }); } catch {}
}

function walkLocal(dir) {
  const map = new Map();
  function walk(d, prefix) {
    let names;
    try {
      names = fs.readdirSync(d);
    } catch {
      return;
    }
    for (const name of names) {
      const p = path.join(d, name);
      let st;
      try {
        st = fs.lstatSync(p);
      } catch {
        continue;
      }
      const rel = ((prefix ? prefix + '/' : '') + name).replace(/\\/g, '/');
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) walk(p, rel);
      else if (st.isFile()) map.set(rel, { size: st.size, mtime: Math.floor(st.mtimeMs) });
    }
  }
  walk(dir, '');
  return map;
}

module.exports = {
  cpush,
  cpull,
  csync,
  transfers,
  joinRemote,
  relativeRemotePath,
  replaceFile,
  walkLocal,
  validateTransferStart,
  isRecoverable,
  parsePushArgs,
};
