'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { profile, exactPath, fakeApi, runCli } = require('./helpers');

function backupFile(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pmc-apply-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'backup.json');
}

const gone = (id) => profile(id, { LinkedPath: `C:\\pmc-test-gone\\${id}.exe` });

test('dry-run changes nothing and writes no backup', async (t) => {
  const file = backupFile(t);
  const api = fakeApi([gone('a')]);
  const result = await runCli(['clean', '--backup', file], api);

  assert.match(result.out, /Dry-run only/);
  assert.deepEqual(api.calls, ['query core:profiles/']);
  assert.equal(fs.existsSync(file), false);
});

test('clean backs up and deletes only the selected key', async (t) => {
  const file = backupFile(t);
  const [a, b] = [gone('a'), gone('b')];
  const api = fakeApi([a, b]);
  const result = await runCli(['clean', '--key', a.key, '--apply', '--backup', file], api);

  assert.equal(result.code, 0, result.err);
  assert.deepEqual([...api.db.keys()], [b.key]);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), [a.data]);
});

test('a failed change is reported and the others still run', async (t) => {
  const [a, b] = [gone('a'), gone('b')];
  const api = fakeApi([a, b], { failKeys: [a.key] });
  const result = await runCli(['clean', '--apply', '--backup', backupFile(t)], api);

  assert.equal(result.code, 1);
  assert.match(result.out, /Done: 1 deleted, 1 failed/);
  assert.deepEqual([...api.db.keys()], [a.key]);
});

test('strip-public-ips updates the profile and verifies the result', async (t) => {
  const p = profile('a', { Config: { filter: { endpoints: ['+ 8.8.8.8', '+ fd00::1', '+ example.com'] } } });
  const api = fakeApi([p]);
  const result = await runCli(['strip-public-ips', '--apply', '--backup', backupFile(t)], api);

  assert.equal(result.code, 0, result.err);
  assert.deepEqual(api.db.get(p.key).Config.filter.endpoints, ['+ fd00::1', '+ example.com']);
  assert.match(result.out, /remaining in app profiles: 0/);
});

test('fix-versioned updates the profile and verifies the result', async (t) => {
  const p = profile('a', { Fingerprints: [exactPath('C:\\V\\App\\1.2.3\\a.exe')] });
  const api = fakeApi([p]);
  const result = await runCli(['fix-versioned', '--apply', '--backup', backupFile(t)], api);

  assert.equal(result.code, 0, result.err);
  const [fingerprint] = api.db.get(p.key).Fingerprints;
  assert.equal(fingerprint.Operation, 'regex');
  assert.match('C:\\V\\App\\1.2.4\\a.exe', new RegExp(fingerprint.Value));
  assert.match(result.out, /Verification: 1 of 1/);
});
