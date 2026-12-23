'use strict';

const { KEY_FILE } = require('../config');
const { VALUE_OPTIONS } = require('./args');

const PROGRAM = 'portMasterClient';

const COMMON_OPTIONS = {
  '--token': 'API key; overrides the other key sources',
  '--timeout': 'Timeout in milliseconds (default 30000)',
  '--help': 'Show help; never contacts Portmaster (also -h)'
};

function table(rows) {
  const width = Math.max(...rows.map(([name]) => name.length)) + 2;
  return rows.map(([name, text]) => `  ${name.padEnd(width)}${text}`).join('\n');
}

function optionTable(options) {
  return table(Object.entries(options).map(([option, text]) => {
    const value = VALUE_OPTIONS[option];
    return [value ? `${option} ${value.placeholder}` : option, text];
  }));
}

function generalHelp(commands) {
  const rows = [...commands].map(([name, { summary, options }]) =>
    [name, options['--apply'] ? `${summary} [modifies]` : summary]);
  return `${PROGRAM} - inspect and maintain Portmaster app profiles through its local API

Usage:
  ${PROGRAM} <command> [options]
  ${PROGRAM} <command> --help    Behaviour, options and output of one command

Commands:
${table(rows)}

Commands marked [modifies] only preview the changes. With --apply they write a backup first and then
change Portmaster. All other commands never change Portmaster.

Common options:
${optionTable(COMMON_OPTIONS)}

An option the command does not support is an error, never ignored.

API key, first match wins: --token, env PORTMASTER_API_KEY, file ${KEY_FILE}
Accepted form: <key> or <key>?read=admin&write=admin. Reading needs read=admin, --apply needs write=admin.

Exit codes: 0 success, also when there is nothing to do; 1 request, change or verification failed; 2 wrong usage.
`;
}

function commandHelp(name, { summary, details, operand, options }) {
  return `${PROGRAM} ${name} - ${summary}

Usage:
  ${PROGRAM} ${name}${operand ? ` ${operand}` : ''} [options]

${details}

Options:
${optionTable({ ...options, ...COMMON_OPTIONS })}
`;
}

module.exports = { generalHelp, commandHelp };
