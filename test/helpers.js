'use strict';

const { main } = require('../lib/cli/run');

function profile(id, data = {}) {
  return { key: `core:profiles/local/${id}`, data: { ID: id, Source: 'local', Name: id, ...data } };
}

function exactPath(value) {
  return { Type: 'path', Key: '', Operation: 'equals', Value: value, MergedFrom: '' };
}

// In-memory replacement for lib/api: nothing here can reach a real Portmaster.
function fakeApi(profiles = [], { failKeys = [] } = {}) {
  const db = new Map(profiles.map((p) => [p.key, p.data]));
  const calls = [];
  const write = (type, key, change) => {
    calls.push(`${type} ${key}`);
    if (failKeys.includes(key)) throw new Error('nope');
    change();
  };
  return {
    calls,
    db,
    query: async (query) => {
      calls.push(`query ${query}`);
      return [...db].map(([key, data]) => ({ key, data }));
    },
    update: async (key, data) => write('update', key, () => db.set(key, data)),
    remove: async (key) => write('remove', key, () => db.delete(key)),
    netquery: async () => ({ results: [] })
  };
}

// Runs the CLI against a fake API and captures output and exit code.
async function runCli(argv, api) {
  const saved = { log: console.log, error: console.error, exitCode: process.exitCode };
  let out = '';
  let err = '';
  console.log = (...a) => { out += `${a.join(' ')}\n`; };
  console.error = (...a) => { err += `${a.join(' ')}\n`; };
  process.exitCode = undefined;
  try {
    await main(['--token', 'fake', ...argv], { createApi: () => api });
    return { out, err, code: process.exitCode || 0 };
  } finally {
    console.log = saved.log;
    console.error = saved.error;
    process.exitCode = saved.exitCode;
  }
}

module.exports = { profile, exactPath, fakeApi, runCli };
