'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { versionedRegexFor, findVersionedFixes } = require('../lib/domain/versioned');
const { analyze } = require('../lib/domain/stale');
const { profile, exactPath, fakeApi, runCli } = require('./helpers');

const versioned = (id, value) => profile(id, { Fingerprints: [exactPath(value)] });
const withPrint = (id, Operation, Value, data) =>
  profile(id, { Fingerprints: [{ ...exactPath(Value), Operation }], ...data });
const fix = (profiles, key) => {
  const { targets, skipped } = findVersionedFixes(profiles, key);
  return { targets: targets.map((t) => t.name), skipped: skipped.map((s) => s.name), reason: skipped[0]?.reason };
};

test('the regex matches only the same executable in any version folder', () => {
  const re = new RegExp(versionedRegexFor('C:\\V (x86)\\App+\\4.18.1-0\\a.exe'));
  assert.match('C:\\V (x86)\\App+\\4.18.1-0\\a.exe', re);
  assert.match('C:\\V (x86)\\App+\\159.0.4402.78\\a.exe', re);
  for (const other of [
    'C:\\V (x86)\\App+\\4.18.2-0\\b.exe',
    'C:\\V (x86)\\App+\\4.18.2-0\\sub\\a.exe',
    'C:\\V (x86)\\App+\\Temp\\a.exe',
    'C:\\V (x86)\\App+\\a.exe',
    'C:\\V (x86)\\App+\\4.18.2-0\\a.exe.bak',
    'C:\\V (x86)\\App+\\4.18.2-0\\aXexe',
    'D:\\C:\\V (x86)\\App+\\4.18.2-0\\a.exe'
  ]) assert.doesNotMatch(other, re);
});

test('every version folder in the path is generalized', () => {
  const re = new RegExp(versionedRegexFor('C:\\App\\1.2.3\\rt\\4.5\\a.exe'));
  assert.match('C:\\App\\1.3.0\\rt\\5.0\\a.exe', re);
});

test('a path without a version folder has no regex', () => {
  assert.equal(versionedRegexFor('C:\\App\\a.exe'), null);
  assert.equal(versionedRegexFor('C:\\App\\1.2.3.exe'), null);
});

test('different executables of one version folder are converted separately', () => {
  assert.deepEqual(fix([versioned('cmd', 'C:\\P\\4.18.1\\Cmd.exe'), versioned('core', 'C:\\P\\4.18.1\\Core.exe')]).targets,
    ['cmd', 'core']);
});

test('skips profiles that would end up with the same regex', () => {
  const result = fix([versioned('v1', 'C:\\P\\1.0\\a.exe'), versioned('v2', 'C:\\P\\2.0\\a.exe')]);
  assert.deepEqual(result.targets, []);
  assert.deepEqual(result.skipped, ['v1', 'v2']);
  assert.match(result.reason, /v2/);
});

test('skips a profile covered by another prefix, which outranks a regex', () => {
  for (const prefix of ['C:\\P\\', 'C:\\P\\2.', 'c:\\p\\']) {
    const result = fix([versioned('app', 'C:\\P\\1.0\\a.exe'), withPrint('folder', 'prefix', prefix)]);
    assert.deepEqual(result.targets, [], prefix);
    assert.match(result.reason, /folder/);
  }
  assert.deepEqual(fix([versioned('app', 'C:\\P\\1.0\\a.exe'), withPrint('x', 'prefix', 'C:\\P2\\')]).targets, ['app']);
});

test('narrows a folder prefix only when that profile is selected by key', () => {
  const exe = 'C:\\P\\1.0\\a.exe';
  const app = withPrint('app', 'prefix', 'C:\\P\\', { LinkedPath: exe });
  const other = versioned('other', 'C:\\Q\\1.0\\b.exe');

  assert.deepEqual(fix([app, other]).targets, ['other']);
  const { targets } = findVersionedFixes([app, other], app.key);
  assert.deepEqual(targets.map((t) => t.name), ['app']);
  assert.deepEqual(targets[0].modified.Fingerprints[0],
    { Type: 'path', Key: '', Operation: 'regex', Value: versionedRegexFor(exe), MergedFrom: '' });
});

test('does not narrow a prefix that is not the folder of the version', () => {
  const app = withPrint('app', 'prefix', 'C:\\', { LinkedPath: 'C:\\P\\1.0\\a.exe' });
  assert.deepEqual(fix([app], app.key).targets, []);
});

test('fix-versioned lists folder prefixes that can be narrowed', async () => {
  const app = withPrint('app', 'prefix', 'C:\\P\\', { LinkedPath: 'C:\\P\\1.0\\a.exe' });
  const { out } = await runCli(['fix-versioned'], fakeApi([app]));
  assert.ok(out.includes(`--key ${app.key}`), out);
});

test('verification survives the profile being renamed by Portmaster', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pmc-rename-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const p = versioned('app', 'C:\\P\\1.0\\a.exe');
  const api = fakeApi([p]);
  api.update = async (key, data) => { api.db.delete(key); api.db.set('core:profiles/local/new', { ...data, ID: 'new' }); };

  const result = await runCli(['fix-versioned', '--key', p.key, '--apply', '--backup', path.join(dir, 'b.json')], api);
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /Verification: 1 of 1/);
});

test('clean understands regex fingerprints', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pmc-regex-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const oldExe = path.join(root, '1.0', 'a.exe');
  const app = withPrint('app', 'regex', versionedRegexFor(oldExe), { LinkedPath: oldExe });

  fs.mkdirSync(path.join(root, '2.0'));
  assert.equal(analyze([app]).length, 1, 'no version contains the executable');
  fs.writeFileSync(path.join(root, '2.0', 'a.exe'), '');
  assert.deepEqual(analyze([app]), []);
});

test('a profile with a foreign regex is never reported as stale', () => {
  assert.deepEqual(analyze([withPrint('x', 'regex', '(?i)foo', { LinkedPath: 'C:\\pmc-test-gone\\a.exe' })]), []);
});

test('only paths that Portmaster matches by count as a conflict', () => {
  const app = versioned('app', 'C:\\P\\1.0\\a.exe');
  const shown = profile('_portmaster-app', { PresentationPath: 'C:\\P\\1.0\\a.exe', Fingerprints: null });
  const moved = withPrint('moved', 'equals', 'C:\\Q\\a.exe', { LinkedPath: 'C:\\P\\1.0\\a.exe' });
  const legacy = profile('legacy', { LinkedPath: 'C:\\P\\2.0\\a.exe' });

  assert.deepEqual(fix([app, shown, moved]).targets, ['app']);
  assert.match(fix([app, legacy]).reason, /legacy/);
});
