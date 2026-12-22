'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');
const { DIR } = require('./session');
const { paint, bold, dim, icon } = require('./theme');
const pkg = require('../package.json');

const UPDATE_FILE = path.join(DIR, 'update.json');
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const API_BASE = 'https://demonz.org/api/projects/creepercli/updates';

function platformKey(platform = process.platform) {
  if (platform === 'win32') return 'windows';
  if (platform === 'darwin') return 'mac';
  return platform;
}

function buildUpdateUrl(options = {}) {
  const currentVersion = options.currentVersion || pkg.version;
  const platform = platformKey(options.platform || process.platform);
  const arch = options.arch || process.arch;
  const channel = options.channel || 'stable';
  const params = new URLSearchParams({
    current_version: currentVersion,
    platform,
    arch,
    channel,
  });
  return `${API_BASE}?${params.toString()}`;
}

function isUpdateEnabled(env = process.env) {
  const value = env && env.CREEPERCLI_NO_UPDATE_CHECK;
  return !(value != null && /^(1|true|yes|on)$/i.test(String(value).trim()));
}

function parseVersion(value) {
  if (value == null) return null;
  let cleaned = String(value).trim().replace(/^v/i, '');
  const plus = cleaned.indexOf('+');
  if (plus >= 0) cleaned = cleaned.slice(0, plus);
  if (!cleaned) return null;
  const dash = cleaned.indexOf('-');
  const core = dash >= 0 ? cleaned.slice(0, dash) : cleaned;
  const pre = dash >= 0 ? cleaned.slice(dash + 1) : '';
  const nums = core.split('.');
  if (!nums.length || nums.length > 4) return null;
  const coreNums = [0, 0, 0];
  for (let i = 0; i < Math.min(3, nums.length); i++) {
    if (!/^\d+$/.test(nums[i])) return null;
    coreNums[i] = parseInt(nums[i], 10);
  }
  const prerelease = pre ? pre.split('.').filter(Boolean) : [];
  if (pre && !prerelease.length) return null;
  return { core: coreNums, prerelease };
}

function compareSemVer(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return null;
  for (let i = 0; i < 3; i++) {
    if (left.core[i] !== right.core[i]) {
      return left.core[i] > right.core[i] ? 1 : -1;
    }
  }
  const lPre = left.prerelease;
  const rPre = right.prerelease;
  if (!lPre.length && !rPre.length) return 0;
  if (!lPre.length) return 1;
  if (!rPre.length) return -1;
  const max = Math.max(lPre.length, rPre.length);
  for (let i = 0; i < max; i++) {
    if (i >= lPre.length) return -1;
    if (i >= rPre.length) return 1;
    const ap = lPre[i];
    const bp = rPre[i];
    if (ap === bp) continue;
    const aNum = /^\d+$/.test(ap);
    const bNum = /^\d+$/.test(bp);
    if (aNum && bNum) {
      const an = parseInt(ap, 10);
      const bn = parseInt(bp, 10);
      if (an !== bn) return an > bn ? 1 : -1;
    } else if (aNum) {
      return -1;
    } else if (bNum) {
      return 1;
    } else {
      const cmp = ap.toLowerCase().localeCompare(bp.toLowerCase());
      if (cmp !== 0) return cmp > 0 ? 1 : -1;
    }
  }
  return 0;
}

function isNewerVersion(current, latest) {
  if (!current || !latest) return false;
  const cmp = compareSemVer(latest, current);
  return cmp === 1;
}

function extractUpdateInfo(data, current = pkg.version) {
  if (!data || typeof data !== 'object') return null;
  const latest = data.latest_version || (data.release && data.release.version) || null;
  if (!latest) return null;
  return {
    current,
    latest,
    hasUpdate: isNewerVersion(current, latest),
    release: data.release || null,
    download: data.download || null,
    changelog: data.changelog || null,
  };
}

function formatUpdateNotice(info = {}) {
  const current = info.current || info.currentVersion || pkg.version;
  const latest = info.latest || info.latestVersion;
  const arrow = paint('highlight', icon('arrow'));
  const title = paint('warn', bold('Update available:'));
  const version = bold(paint('primary', `creepercli v${latest}`));
  const now = dim(`(current v${current})`);
  const hint = dim('Run "npm install -g creepercli@latest" to upgrade.');
  return `${arrow} ${title} ${version} ${now}\n  ${hint}`;
}

function checkUpdate() {
  try {
    if (!isUpdateEnabled(process.env)) return;
    if (!process.stderr.isTTY) return;
    const now = Date.now();
    let cache = {};
    try {
      cache = JSON.parse(fs.readFileSync(UPDATE_FILE, 'utf8'));
    } catch {
    }

    if (cache.lastCheck && now - cache.lastCheck < CHECK_INTERVAL_MS) {
      if (cache.latest && isNewerVersion(pkg.version, cache.latest)) {
        process.stderr.write(formatUpdateNotice({ current: pkg.version, latest: cache.latest }) + '\n');
      }
      return;
    }

    const url = buildUpdateUrl({ currentVersion: pkg.version });
    const req = https.get(url, {
      timeout: 2500,
      headers: {
        'User-Agent': `creepercli/${pkg.version}`,
        Accept: 'application/json',
      },
    }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        return;
      }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        if (body.length < 64 * 1024) body += chunk;
      });
      res.on('end', () => {
        try {
          const info = extractUpdateInfo(JSON.parse(body), pkg.version);
          if (!info) return;
          fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
          fs.writeFileSync(UPDATE_FILE, JSON.stringify({ lastCheck: now, latest: info.latest }), { mode: 0o600 });
          if (info.hasUpdate) {
            process.stderr.write(formatUpdateNotice({ current: pkg.version, latest: info.latest, changelog: info.changelog }) + '\n');
          }
        } catch {
        }
      });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => {});
    req.on('socket', (socket) => socket.unref());
  } catch {
  }
}

module.exports = {
  checkUpdate,
  isNewerVersion,
  compareSemVer,
  platformKey,
  buildUpdateUrl,
  formatUpdateNotice,
  extractUpdateInfo,
  isUpdateEnabled,
  UPDATE_FILE,
};
