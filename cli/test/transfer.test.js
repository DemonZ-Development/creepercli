 

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const {
  cpush, cpull, csync, joinRemote, relativeRemotePath, replaceFile, walkLocal, validateTransferStart,
  isRecoverable, parsePushArgs,
} = require('../src/transfer');
const { ProtocolError, ERR } = require('../src/protocol');

function quietConsole() {
  const origLog = console.log;
  console.log = () => {};
  return () => { console.log = origLog; };
}

test('joinRemote', async (t) => {
  await t.test('joins base path without trailing slash and relative path', () => {
    assert.equal(joinRemote('/var/minecraft', 'plugins/config.yml'), '/var/minecraft/plugins/config.yml');
    assert.equal(joinRemote('logs', 'latest.log'), 'logs/latest.log');
  });

  await t.test('joins base path with trailing slash and relative path', () => {
    assert.equal(joinRemote('/var/minecraft/', 'plugins/config.yml'), '/var/minecraft/plugins/config.yml');
    assert.equal(joinRemote('logs/', 'latest.log'), 'logs/latest.log');
  });

  await t.test('handles root or empty base paths', () => {
    assert.equal(joinRemote('/', 'server.properties'), '/server.properties');
  });
});

test('relativeRemotePath', () => {
  assert.equal(relativeRemotePath('/plugins', '/plugins/config.yml'), 'config.yml');
  assert.equal(relativeRemotePath('/plugins', '/plugins/sub/a.yml'), 'sub/a.yml');
  assert.equal(relativeRemotePath('/', '/plugins/config.yml'), 'plugins/config.yml');
  assert.throws(() => relativeRemotePath('/plugins', '/world/config.yml'), /outside sync root/);
});

test('csync uses the server-resolved directory for downloads and uploads', async (t) => {
  const cases = [
    { requested: '.', cwd: '/', root: '/' },
    { requested: '.', cwd: '/plugins', root: '/plugins' },
    { requested: 'plugins', cwd: '/world', root: '/world/plugins' },
    { requested: '/plugins/../world', cwd: '/plugins', root: '/world' },
    { requested: '~/plugins', cwd: '/world', root: '/plugins' },
  ];
  for (const { requested, cwd, root } of cases) {
    await t.test(`${requested} from ${cwd}`, async () => {
      const localDir = fs.mkdtempSync(path.join(os.tmpdir(), 'creeper-sync-test-'));
      const download = Buffer.from('remote config');
      const upload = Buffer.from('local config');
      const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');
      const downloadPath = joinRemote(root, 'sub/config.yml');
      const uploadPath = joinRemote(root, 'upload.txt');
      const received = [];
      const calls = [];
      const ctx = {
        cwd,
        client: {
          async request(action, params) {
            calls.push({ action, params });
            switch (action) {
              case 'fs.mkdir': throw new Error('Directory already exists');
              case 'fs.info': return { path: root, isDir: true };
              case 'xfer.list': return {
                entries: [
                  { path: root, isDir: true },
                  { path: downloadPath, isDir: false, size: download.length, mtime: 1, sha256: sha256(download) },
                ],
              };
              case 'xfer.pull.start': return {
                transferId: 'pull', size: download.length, sha256: sha256(download), chunkSize: 1024,
              };
              case 'xfer.pull.chunk': return { data: params.index === 0 ? download.toString('base64') : '' };
              case 'xfer.pull.finish':
                assert.equal(params.sha256, sha256(download));
                return { sha256: sha256(download) };
              case 'xfer.push.start': return { transferId: 'push', chunkSize: 1024 };
              case 'xfer.push.chunk':
                received.push(Buffer.from(params.data, 'base64'));
                return {};
              case 'xfer.push.finish': return { target: uploadPath, size: upload.length, sha256: sha256(upload) };
              default: throw new Error(`Unexpected request: ${action}`);
            }
          },
        },
      };
      try {
        fs.writeFileSync(path.join(localDir, 'upload.txt'), upload);
        await csync(ctx, [requested, localDir, '--yes']);
        assert.deepEqual(fs.readFileSync(path.join(localDir, 'sub', 'config.yml')), download);
        assert.deepEqual(Buffer.concat(received), upload);
        assert.equal(calls.find((call) => call.action === 'fs.info').params.path, requested);
        assert.equal(calls.find((call) => call.action === 'xfer.list').params.path, root);
        assert.equal(calls.find((call) => call.action === 'xfer.pull.start').params.path, downloadPath);
        assert.equal(calls.find((call) => call.action === 'xfer.push.start').params.path, uploadPath);
      } finally {
        fs.rmSync(localDir, { recursive: true, force: true });
      }
    });
  }
});

test('validateTransferStart rejects unsafe server metadata', () => {
  assert.doesNotThrow(() => validateTransferStart({ transferId: 'x', chunkSize: 65536 }));
  assert.throws(() => validateTransferStart({ transferId: 'x', chunkSize: 0 }), /chunk size/);
  assert.throws(() => validateTransferStart({ transferId: 'x', chunkSize: 2 * 1024 * 1024 }), /chunk size/);
  assert.throws(() => validateTransferStart({ transferId: 'x', chunkSize: 65536, size: -1, sha256: '0'.repeat(64) }, true), /file size/);
  assert.throws(() => validateTransferStart({ transferId: 'x', chunkSize: 65536, size: 1, sha256: 'bad' }, true), /checksum/);
});

test('replaceFile overwrites an existing destination', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'creeper-replace-test-'));
  try {
    const destination = path.join(tmpDir, 'output.txt');
    const part = path.join(tmpDir, 'output.txt.part');
    fs.writeFileSync(destination, 'old');
    fs.writeFileSync(part, 'new');
    replaceFile(part, destination);
    assert.equal(fs.readFileSync(destination, 'utf8'), 'new');
    assert.equal(fs.existsSync(part), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('transfer recovery classification', () => {
  assert.equal(isRecoverable(new ProtocolError(ERR.INTERNAL, 'Connection closed')), true);
  assert.equal(isRecoverable(new ProtocolError(ERR.TIMEOUT, 'Request timed out')), true);
  assert.equal(isRecoverable(new ProtocolError(ERR.SESSION_EXPIRED, 'expired')), true);
  assert.equal(isRecoverable(Object.assign(new Error('reset'), { code: 'ECONNRESET' })), true);
  assert.equal(isRecoverable(new ProtocolError(ERR.NOT_FOUND, 'missing')), false);
  assert.equal(isRecoverable(new ProtocolError(ERR.CHECKSUM_MISMATCH, 'bad')), false);
});

test('cpush resumes from the server offset after a dropped connection', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'creeper-push-resume-'));
  const restore = quietConsole();
  try {
    const local = path.join(dir, 'upload.bin');
    const data = crypto.randomBytes(2500);
    fs.writeFileSync(local, data);
    const sha = crypto.createHash('sha256').update(data).digest('hex');
    const received = [];
    let serverBytes = 0;
    let chunkAttempts = 0;
    const calls = [];
    const client = {
      socket: { destroyed: false, writable: true },
      reconnectCalls: 0,
      async reconnect() {
        this.reconnectCalls++;
        this.socket = { destroyed: false, writable: true };
      },
      async request(action, params) {
        calls.push({ action, params });
        switch (action) {
          case 'xfer.push.start':
            if (params.transferId) {
              return { transferId: params.transferId, chunkSize: 1024, received: serverBytes, resumed: true };
            }
            return { transferId: 'push-1', chunkSize: 1024, received: 0, resumed: false };
          case 'xfer.push.chunk': {
            chunkAttempts++;
            if (chunkAttempts === 2) {
              this.socket = { destroyed: true, writable: false };
              throw new ProtocolError(ERR.INTERNAL, 'Connection closed');
            }
            const chunk = Buffer.from(params.data, 'base64');
            received.push(chunk);
            serverBytes += chunk.length;
            return { received: serverBytes };
          }
          case 'auth.resume':
            assert.equal(params.token, 'tok');
            return { username: 'admin', cwd: '/', expiresInSeconds: 600 };
          case 'xfer.push.finish':
            return { target: '/remote.bin', size: data.length, sha256: sha };
          default:
            throw new Error(`Unexpected request: ${action}`);
        }
      },
    };
    const ctx = { cfg: { host: '127.0.0.1', port: 45678 }, sessionToken: 'tok', transfersFile: path.join(dir, 'transfers.json'), client };
    await cpush(ctx, [local, '/remote.bin']);
    assert.equal(client.reconnectCalls, 1);
    assert.deepEqual(Buffer.concat(received), data);
    const starts = calls.filter((c) => c.action === 'xfer.push.start');
    assert.equal(starts.length, 2);
    assert.equal(starts[1].params.transferId, 'push-1');
    assert.equal(chunkAttempts, 4);
    assert.deepEqual(JSON.parse(fs.readFileSync(ctx.transfersFile, 'utf8')), {});
  } finally {
    restore();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('cpush aborts when a non-recoverable chunk error occurs', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'creeper-push-fail-'));
  const restore = quietConsole();
  try {
    const local = path.join(dir, 'upload.bin');
    fs.writeFileSync(local, 'payload');
    const aborted = [];
    const client = {
      socket: { destroyed: false, writable: true },
      async reconnect() { throw new Error('should not reconnect'); },
      async request(action) {
        if (action === 'xfer.push.start') return { transferId: 'push-2', chunkSize: 1024, received: 0 };
        if (action === 'xfer.push.chunk') throw new ProtocolError(ERR.CHECKSUM_MISMATCH, 'bad chunk');
        if (action === 'xfer.abort') { aborted.push(true); return {}; }
        throw new Error(`Unexpected request: ${action}`);
      },
    };
    const ctx = { cfg: { host: '127.0.0.1', port: 45678 }, sessionToken: 'tok', transfersFile: path.join(dir, 'transfers.json'), client };
    await assert.rejects(() => cpush(ctx, [local, '/remote.bin']), /bad chunk/);
    assert.equal(aborted.length, 1);
  } finally {
    restore();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('cpush preserves server upload on exhausted recoverable failures and resumes on next run', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'creeper-push-persist-'));
  const restore = quietConsole();
  const origError = console.error;
  console.error = () => {};
  try {
    const local = path.join(dir, 'big.bin');
    const transfersFile = path.join(dir, 'transfers.json');
    const data = crypto.randomBytes(2048);
    fs.writeFileSync(local, data);
    const sha = crypto.createHash('sha256').update(data).digest('hex');
    const aborted = [];
    let failAllChunks = true;
    const received = [];
    let serverBytes = 0;
    const client = {
      socket: { destroyed: false, writable: true },
      async reconnect() {
        this.socket = { destroyed: false, writable: true };
      },
      async request(action, params) {
        if (action === 'auth.resume') return { username: 'admin', cwd: '/', expiresInSeconds: 600 };
        if (action === 'xfer.abort') {
          aborted.push(params.transferId);
          return {};
        }
        if (action === 'xfer.push.start') {
          if (params.transferId === 'push-persist') {
            return { transferId: 'push-persist', chunkSize: 1024, received: serverBytes, resumed: true };
          }
          return { transferId: 'push-persist', chunkSize: 1024, received: 0, resumed: false };
        }
        if (action === 'xfer.push.chunk') {
          if (failAllChunks && params.index === 1) {
            throw new ProtocolError(ERR.TIMEOUT, 'chunk timed out');
          }
          const chunk = Buffer.from(params.data, 'base64');
          received.push(chunk);
          serverBytes += chunk.length;
          return { received: serverBytes };
        }
        if (action === 'xfer.push.finish') {
          return { target: '/big.bin', size: data.length, sha256: sha };
        }
        throw new Error(`Unexpected request: ${action}`);
      },
    };
    const ctx = { cfg: { host: '127.0.0.1', port: 45678 }, sessionToken: 'tok', transfersFile, client };
    await assert.rejects(() => cpush(ctx, [local, '/big.bin']), /timed out/);
    assert.equal(aborted.length, 0);
    const saved = JSON.parse(fs.readFileSync(transfersFile, 'utf8'));
    assert.equal(saved['127.0.0.1:45678:/big.bin'].transferId, 'push-persist');

    failAllChunks = false;
    await cpush(ctx, [local, '/big.bin']);
    assert.deepEqual(Buffer.concat(received), data);
    assert.deepEqual(JSON.parse(fs.readFileSync(transfersFile, 'utf8')), {});
  } finally {
    console.error = origError;
    restore();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('parsePushArgs handles --force and --resume variants', () => {
  assert.deepEqual(parsePushArgs(['a.bin', '/a.bin']), {
    force: false, resumeRequested: false, resumeId: null, positional: ['a.bin', '/a.bin'],
  });
  assert.deepEqual(parsePushArgs(['--resume', 'id-1', 'a.bin', '/a.bin']), {
    force: false, resumeRequested: true, resumeId: 'id-1', positional: ['a.bin', '/a.bin'],
  });
  assert.deepEqual(parsePushArgs(['--resume', 'a.bin', '/a.bin']), {
    force: false, resumeRequested: true, resumeId: null, positional: ['a.bin', '/a.bin'],
  });
  assert.deepEqual(parsePushArgs(['--force', '--resume=id-2', 'a.bin', '/a.bin']), {
    force: true, resumeRequested: true, resumeId: 'id-2', positional: ['a.bin', '/a.bin'],
  });
});

test('cpull retries a timed-out chunk and verifies checksum', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'creeper-pull-resume-'));
  const restore = quietConsole();
  try {
    const local = path.join(dir, 'output.bin');
    const data = crypto.randomBytes(2500);
    const sha = crypto.createHash('sha256').update(data).digest('hex');
    let failedOnce = false;
    let resumeCalls = 0;
    const chunkIndices = [];
    const client = {
      socket: { destroyed: false, writable: true },
      async reconnect() { throw new Error('should not reconnect'); },
      async request(action, params) {
        switch (action) {
          case 'xfer.pull.start':
            return { transferId: 'pull-1', size: data.length, sha256: sha, chunkSize: 1024 };
          case 'xfer.pull.chunk': {
            chunkIndices.push(params.index);
            if (params.index === 1 && !failedOnce) {
              failedOnce = true;
              throw new ProtocolError(ERR.TIMEOUT, 'Request timed out (xfer.pull.chunk)');
            }
            const start = params.index * 1024;
            return { index: params.index, data: data.subarray(start, start + 1024).toString('base64') };
          }
          case 'xfer.pull.finish':
            return { ok: true, sha256: sha };
          case 'auth.resume':
            resumeCalls++;
            return { username: 'admin', cwd: '/', expiresInSeconds: 600 };
          default:
            throw new Error(`Unexpected request: ${action}`);
        }
      },
    };
    const ctx = { cfg: { host: '127.0.0.1', port: 45678 }, sessionToken: 'tok', client };
    await cpull(ctx, ['/remote.bin', local]);
    assert.equal(resumeCalls, 1);
    assert.deepEqual(chunkIndices, [0, 1, 1, 2, 3]);
    assert.deepEqual(fs.readFileSync(local), data);
    const leftovers = fs.readdirSync(dir).filter((n) => n.includes('creepercli-part'));
    assert.deepEqual(leftovers, []);
  } finally {
    restore();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('walkLocal', async (t) => {
  let tmpDir;

  t.beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'creeper-walk-test-'));
  });

  t.afterEach(() => {
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await t.test('returns a map of files with normalized relative paths using "/"', () => {
    const subDir = path.join(tmpDir, 'subdir');
    const nestedDir = path.join(subDir, 'nested');
    fs.mkdirSync(nestedDir, { recursive: true });

    fs.writeFileSync(path.join(tmpDir, 'file1.txt'), 'content 1');
    fs.writeFileSync(path.join(subDir, 'file2.txt'), 'content 2');
    fs.writeFileSync(path.join(nestedDir, 'file3.txt'), 'content 3');

    const result = walkLocal(tmpDir);

    assert.ok(result instanceof Map);
    assert.equal(result.size, 3);

    
    assert.ok(result.has('file1.txt'));
    assert.ok(result.has('subdir/file2.txt'));
    assert.ok(result.has('subdir/nested/file3.txt'));

    
    const file1Info = result.get('file1.txt');
    assert.equal(file1Info.size, 'content 1'.length);
    assert.equal(typeof file1Info.mtime, 'number');

    const file2Info = result.get('subdir/file2.txt');
    assert.equal(file2Info.size, 'content 2'.length);
    assert.equal(typeof file2Info.mtime, 'number');

    const file3Info = result.get('subdir/nested/file3.txt');
    assert.equal(file3Info.size, 'content 3'.length);
    assert.equal(typeof file3Info.mtime, 'number');
  });

  await t.test('returns empty map for empty directory', () => {
    const result = walkLocal(tmpDir);
    assert.ok(result instanceof Map);
    assert.equal(result.size, 0);
  });

  await t.test('returns empty map for non-existent directory', () => {
    const nonExistent = path.join(tmpDir, 'does-not-exist');
    const result = walkLocal(nonExistent);
    assert.ok(result instanceof Map);
    assert.equal(result.size, 0);
  });
});
