'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { commands } = require('../lib/commands');
const { fakeApi, runCli } = require('./helpers');

async function help(...argv) {
  const api = fakeApi();
  const result = await runCli(argv, api);
  assert.deepEqual(api.calls, [], 'help must not contact Portmaster');
  return result;
}

test('general help lists every command and marks the modifying ones', async () => {
  const { out, code } = await help('--help');
  assert.equal(code, 0);
  for (const [name, command] of commands) {
    const line = out.split('\n').find((l) => l.trim().startsWith(`${name} `));
    assert.ok(line && line.includes(command.summary), name);
    assert.equal(line.includes('[modifies]'), Object.hasOwn(command.options, '--apply'), name);
  }
});

test('no arguments, help and -h all print the general help', async () => {
  const { out } = await help('--help');
  for (const argv of [[], ['help'], ['-h']]) assert.equal((await help(...argv)).out, out);
});

for (const [name, command] of commands) {
  test(`${name} --help describes the command and all its options`, async () => {
    const { out, code } = await help(name, '--help');
    assert.equal(code, 0);
    assert.ok(out.includes(command.summary));
    assert.ok(out.includes(command.details));
    for (const [option, text] of Object.entries(command.options)) {
      assert.ok(text, option);
      assert.ok(out.includes(option), option);
      assert.ok(out.includes(text), option);
    }
    assert.equal((await help('help', name)).out, out);
  });
}

test('help for an unknown command is an error', async () => {
  assert.equal((await help('nope', '--help')).code, 2);
  assert.equal((await help('help', 'nope')).code, 2);
});

test('a usage error points to the help of that command', async () => {
  const { err, code } = await help('clean', '--name', 'x');
  assert.equal(code, 2);
  assert.match(err, /clean --help/);
});

test('help never prints the API key', async () => {
  const { out } = await help('--help', '--token', 'secret-key-value');
  assert.ok(!out.includes('secret-key-value'));
});
