'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { profile, fakeApi, runCli } = require('./helpers');

// If a rejected command ever runs, its backup must not land in the project.
process.chdir(os.tmpdir());

const GONE = { LinkedPath: 'C:\\pmc-test-gone\\a.exe' };

for (const [title, argv] of [
  ['a mistyped option', ['clean', '--kye', 'x', '--apply']],
  ['an option of another command', ['clean', '--name', 'x', '--apply']],
  ['--key for strip-public-ips', ['strip-public-ips', '--key', 'x', '--apply']],
  ['--name for fix-versioned', ['fix-versioned', '--name', 'x', '--apply']],
  ['an extra positional argument', ['clean', 'x', '--apply']],
  ['a single-dash option', ['clean', '-key', 'x', '--apply']],
  ['an option swallowed as a value', ['clean', '--key', '--apply']],
  ['a missing option value', ['clean', '--apply', '--key']],
  ['an empty option value', ['strip-public-ips', '--name', '', '--apply']],
  ['a non-numeric timeout', ['stale', '--timeout', 'abc']],
  ['a zero limit', ['requested', '--limit', '0']],
  ['a partly numeric limit', ['requested', '--limit', '5x']],
  ['an unknown command', ['cleen', '--apply']]
]) {
  test(`rejects ${title} before any request`, async () => {
    const api = fakeApi([profile('gone', GONE)]);
    const result = await runCli(argv, api);

    assert.equal(result.code, 2);
    assert.notEqual(result.err, '');
    assert.deepEqual(api.calls, []);
  });
}

test('names the offending option in the error', async () => {
  const result = await runCli(['clean', '--kye', 'x'], fakeApi());
  assert.match(result.err, /--kye/);
});

test('accepts every documented option of clean', async () => {
  const result = await runCli(
    ['clean', '--key', 'k', '--include-system', '--backup', 'b.json', '--timeout', '10'], fakeApi());
  assert.equal(result.code, 0, result.err);
});

test('query writes its result to --out', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pmc-query-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'q.json');
  const p = profile('a');

  const result = await runCli(['query', 'core:profiles/', '--out', file], fakeApi([p]));

  assert.equal(result.code, 0, result.err);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), [p]);
});
