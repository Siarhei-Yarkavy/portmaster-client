'use strict';

const { UsageError, parseArgs, checkCommandArgs } = require('./args');
const { generalHelp, commandHelp } = require('./help');
const { createApi: createRealApi } = require('../api');
const { commands } = require('../commands');

function findCommand(name) {
  const command = commands.get(name);
  if (!command) throw new UsageError(`Unknown command: ${name}`);
  return command;
}

async function dispatch(argv, createApi) {
  const args = parseArgs(argv);
  const asksHelp = args._[0] === 'help';
  const name = args._[asksHelp ? 1 : 0];
  if (name === undefined) { console.log(generalHelp(commands)); return; }

  const command = findCommand(name);
  if (asksHelp || args.help) { console.log(commandHelp(name, command)); return; }

  checkCommandArgs(name, command, args);
  if (!args.token) throw new UsageError('No API key. The general help lists the key sources.');

  await command.run({ args, api: createApi(args.token, args.timeout) });
}

async function main(argv, { createApi = createRealApi } = {}) {
  try {
    await dispatch(argv, createApi);
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    const topic = argv.find((arg) => commands.has(arg));
    console.error(`${e.message}\nSee: portMasterClient ${topic ? `${topic} ` : ''}--help`);
    process.exitCode = 2;
  }
}

module.exports = { main };
