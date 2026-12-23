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

## Enabling API access in Portmaster

The tool talks to the local Portmaster database API at `ws://127.0.0.1:817/api/database/v1`.
That API requires an API key with admin read and write permissions. By default Portmaster
listens on localhost only, so there is no need to expose it on the network.

1. **Switch the UI to Developer Interface.** Open the Portmaster UI, go to Settings and
   set **UI Mode** to **Developer Interface** (search for "UI Mode", or use the mode
   selector in the top-right corner of the Settings page).
2. **Create an API key.** In Settings, search for **API Keys** and add an entry in the form
   `<key>?read=admin&write=admin`, where `<key>` is a long random string. To generate one:

       node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"

   Reading profiles needs `read=admin`; applying changes (`--apply`) needs `write=admin`.
3. **Give the key to the tool** (see [API key](#api-key) below), for example save it to
   `portMasterClient.key` in the project root. The file is git-ignored.

Do not enable Development Mode (`core/devMode`): it disables API authentication entirely,
and the tool does not need it. The **API Listen Address** (`core/listenAddress`) must stay
`127.0.0.1:817`; changing it to `0.0.0.0:817` enables remote access and is not required here.

See the Portmaster docs for the [API Keys](https://docs.safing.io/portmaster/settings#core/apiKeys)
and [API Listen Address](https://docs.safing.io/portmaster/settings#core/listenAddress) settings.

## API key

The key is read from the first source that is set:

1. `--token <key>`
2. the `PORTMASTER_API_KEY` environment variable
3. the file `portMasterClient.key` in the project root

The plain `<key>` and the config entry form `<key>?read=admin&write=admin` are both accepted;
only the part before `?` is sent to Portmaster.

## Safety

This tool changes a live firewall. Modifying commands only preview by default; with
`--apply` they write a backup first and then change Portmaster.

- Never commit `portMasterClient.key`, the `backup/` folder or generated profile dumps
  (`portmaster_rules.md`, `deleted_profiles_*.json`, `fixed_versioned_*.json`,
  `stripped_public_ips_*.json`); they are listed in `.gitignore` and contain private data.
- Profile IDs starting with `_` are built in; leave them alone.

## Tests

    node --test
