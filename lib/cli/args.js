'use strict';

const fs = require('fs');
const { KEY_FILE } = require('../config');

class UsageError extends Error {}

const VALUE_OPTIONS = {
  '--token': { name: 'token', placeholder: '<key>' },
  '--out': { name: 'out', placeholder: '<file>' },
  '--backup': { name: 'backup', placeholder: '<file>' },
  '--timeout': { name: 'timeout', placeholder: '<ms>', numeric: true },
  '--limit': { name: 'limit', placeholder: '<n>', numeric: true },
  '--key': { name: 'key', placeholder: '<key>' },
  '--name': { name: 'names', placeholder: '<name>', repeatable: true }
};
const FLAG_OPTIONS = {
  '--include-system': 'includeSystem',
  '--json': 'json',
  '--apply': 'apply',
  '--help': 'help',
  '-h': 'help'
};
const COMMON_OPTIONS = ['--token', '--timeout', '--help', '-h'];

function readValue(option, value) {
  if (!value || value.startsWith('--')) throw new UsageError(`${option} requires a value`);
  if (!VALUE_OPTIONS[option].numeric) return value;
  const number = /^\d+$/.test(value) ? Number(value) : 0;
  if (number < 1) throw new UsageError(`${option} requires a positive integer, got: ${value}`);
  return number;
}

function parseArgs(argv) {
  const args = { _: [], given: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (Object.hasOwn(VALUE_OPTIONS, a)) {
      const value = readValue(a, argv[++i]);
      const { name, repeatable } = VALUE_OPTIONS[a];
      args[name] = repeatable ? [...(args[name] || []), value] : value;
      args.given.push(a);
    } else if (Object.hasOwn(FLAG_OPTIONS, a)) {
      args[FLAG_OPTIONS[a]] = true;
      args.given.push(a);
    } else if (a.startsWith('-')) {
      throw new UsageError(`Unknown option: ${a}`);
    } else {
      args._.push(a);
    }
  }
  let fileKey = '';
  try { fileKey = fs.readFileSync(KEY_FILE, 'utf8').trim(); } catch {}
  args.token = args.token || process.env.PORTMASTER_API_KEY || fileKey;
  // Accept both a bare key and the config entry form "<key>?read=...&write=...".
  args.token = args.token.split('?')[0].trim();
  args.timeout = args.timeout || 30000;
  return args;
}

// An ignored filter would make --apply process every profile, so anything the
// command does not support is an error.
function checkCommandArgs(name, command, args) {
  const allowed = [...COMMON_OPTIONS, ...Object.keys(command.options)];
  const wrong = args.given.find((option) => !allowed.includes(option));
  if (wrong) throw new UsageError(`${wrong} is not supported by ${name}`);
  const extra = args._[command.operand ? 2 : 1];
  if (extra !== undefined) throw new UsageError(`Unexpected argument for ${name}: ${extra}`);
}

module.exports = {
  VALUE_OPTIONS,
  UsageError,
  parseArgs,
  checkCommandArgs
};
