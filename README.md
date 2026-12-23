# portMasterClient

Command-line tool for inspecting and maintaining the app profiles of the
[Portmaster](https://safing.io/portmaster/) application firewall on Windows.
Plain Node.js, no dependencies, no build step.

## Requirements

- Windows with Portmaster installed (the tool talks to the local Portmaster API)
- Node.js

## Getting started

    portMasterClient.cmd --help

or, in Git Bash / any shell:

    node portMasterClient.js --help

Help is the only command reference. Read `<command> --help` before running a command;
it gives behaviour, options, defaults and JSON shape. Help works offline and without a key.

## API key

The key is read from the first source that is set:

1. `--token <key>`
2. the `PORTMASTER_API_KEY` environment variable
3. the file `portMasterClient.key` in the project root

## Safety

This tool changes a live firewall. Modifying commands only preview by default; with
`--apply` they write a backup first and then change Portmaster.

- Never commit `portMasterClient.key`, the `backup/` folder or generated profile dumps
  (`portmaster_rules.md`, `deleted_profiles_*.json`, `fixed_versioned_*.json`,
  `stripped_public_ips_*.json`); they are listed in `.gitignore` and contain private data.
- Profile IDs starting with `_` are built in; leave them alone.

## Tests

    node --test
