'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  checkUpdate,
  isNewerVersion,
  platformKey,
  buildUpdateUrl,
  formatUpdateNotice,
  extractUpdateInfo,
  isUpdateEnabled,
} = require('../src/update');
const theme = require('../src/theme');

test('update version comparison', async (t) => {
  await t.test('compares semantic versions', () => {
    assert.equal(isNewerVersion('1.1.1', '1.2.0'), true);
    assert.equal(isNewerVersion('1.2.0', '1.2.0'), false);
    assert.equal(isNewerVersion('1.2.0', '1.1.9'), false);
    assert.equal(isNewerVersion('1.2', '1.2.0'), false);
    assert.equal(isNewerVersion('1.10.0', '1.9.0'), false);
    assert.equal(isNewerVersion('v1.0.0', 'v1.0.1'), true);
    assert.equal(isNewerVersion('1.2.0-rc1', '1.2.0'), true);
    assert.equal(isNewerVersion('1.2.0-alpha.1', '1.2.0-beta.1'), true);
    assert.equal(isNewerVersion('1.2.0-beta.2', '1.2.0-beta.10'), true);
    assert.equal(isNewerVersion('1.2.0', '1.2.0-rc.1'), false);
    assert.equal(isNewerVersion('1.2.0+build.1', '1.2.0+build.2'), false);
    assert.equal(isNewerVersion('1.2.0', 'bad-version'), false);
    assert.equal(isNewerVersion(null, '1.2.0'), false);
    assert.equal(isNewerVersion('1.2.0', null), false);
  });
});

test('DemonZ update URL and platform mapping', async (t) => {
  await t.test('maps Node platforms to API platform keys', () => {
    assert.equal(platformKey('win32'), 'windows');
    assert.equal(platformKey('darwin'), 'mac');
    assert.equal(platformKey('linux'), 'linux');
    assert.equal(platformKey('freebsd'), 'freebsd');
  });

  await t.test('builds updates URL with query parameters', () => {
    const url = new URL(buildUpdateUrl({ currentVersion: '1.2.0', platform: 'win32', arch: 'x64', channel: 'stable' }));
    assert.equal(url.origin + url.pathname, 'https://demonz.org/api/projects/creepercli/updates');
    assert.equal(url.searchParams.get('current_version'), '1.2.0');
    assert.equal(url.searchParams.get('platform'), 'windows');
    assert.equal(url.searchParams.get('arch'), 'x64');
    assert.equal(url.searchParams.get('channel'), 'stable');
    const mac = new URL(buildUpdateUrl({ currentVersion: '1.2.0', platform: 'darwin', arch: 'arm64' }));
    assert.equal(mac.searchParams.get('platform'), 'mac');
    assert.equal(mac.searchParams.get('channel'), 'stable');
  });

  await t.test('parses DemonZ update payloads', () => {
    const info = extractUpdateInfo({
      has_update: true,
      latest_version: '1.3.0',
      release: { version: '1.3.0' },
      download: { url: 'https://example.test' },
      changelog: 'notes',
    }, '1.2.0');
    assert.equal(info.hasUpdate, true);
    assert.equal(info.latest, '1.3.0');
    assert.equal(info.changelog, 'notes');
    const fallback = extractUpdateInfo({ release: { version: '1.3.0' } }, '1.2.0');
    assert.equal(fallback.hasUpdate, true);
    assert.equal(extractUpdateInfo({ has_update: false, latest_version: '1.2.0' }, '1.2.0').hasUpdate, false);
    assert.equal(extractUpdateInfo({ has_update: true, latest_version: '1.1.0' }, '1.2.0').hasUpdate, false);
    assert.equal(extractUpdateInfo(null, '1.2.0'), null);
    assert.equal(extractUpdateInfo({}, '1.2.0'), null);
  });
});

test('update notice formatting and opt-out', async (t) => {
  await t.test('formats a plain notice without color', () => {
    theme.configure({ theme: 'creeper', color: false, ascii: false, stream: null });
    const notice = formatUpdateNotice({ current: '1.2.0', latest: '1.3.0' });
    assert.match(notice, /→ Update available:/);
    assert.match(notice, /creepercli v1\.3\.0/);
    assert.match(notice, /current v1\.2\.0/);
    assert.match(notice, /npm install -g creepercli@latest/);
    assert.ok(!notice.includes('\x1b['));
  });

  await t.test('styles the notice when color is enabled', () => {
    theme.configure({ theme: 'creeper', color: true, ascii: false, stream: null });
    const notice = formatUpdateNotice({ current: '1.2.0', latest: '1.3.0' });
    assert.match(notice, /\x1b\[38;2;/);
    theme.configure({ theme: 'creeper', color: false, ascii: false, stream: null });
  });

  await t.test('honors CREEPERCLI_NO_UPDATE_CHECK', () => {
    assert.equal(isUpdateEnabled({}), true);
    assert.equal(isUpdateEnabled({ CREEPERCLI_NO_UPDATE_CHECK: '1' }), false);
    assert.equal(isUpdateEnabled({ CREEPERCLI_NO_UPDATE_CHECK: 'true' }), false);
    assert.equal(isUpdateEnabled({ CREEPERCLI_NO_UPDATE_CHECK: '0' }), true);
    const previous = process.env.CREEPERCLI_NO_UPDATE_CHECK;
    process.env.CREEPERCLI_NO_UPDATE_CHECK = '1';
    try {
      assert.doesNotThrow(() => checkUpdate());
    } finally {
      if (previous === undefined) delete process.env.CREEPERCLI_NO_UPDATE_CHECK;
      else process.env.CREEPERCLI_NO_UPDATE_CHECK = previous;
    }
  });
});
