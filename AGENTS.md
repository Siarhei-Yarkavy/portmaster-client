# portMasterClient

CLI for inspecting and maintaining app profiles of Portmaster (application firewall) on this Windows PC.
Node.js, no dependencies, no build step.

## Using it

Help is the only command reference; this file deliberately lists no commands. Start with:

    portMasterClient.cmd --help

    node portMasterClient.js --help

Then read `<command> --help` before running a command: it gives behaviour, options, defaults and JSON shape.
Help works offline and without a key. On Windows use `portMasterClient.cmd`; in Git Bash run `portMasterClient.js`
with `node` instead of the `.cmd`.

Working rules:
- This changes a live firewall. Modifying commands only preview by default. Show the user the preview and get
  their approval before applying, and limit the scope to the profiles they meant.
- After applying, check the exit code and the verification output. Report the backup file; there is no restore command.
- Prefer JSON output for parsing. Write large output to a temp file and extract what you need.
- Never print, copy or commit the API key. Profile dumps and backups in this folder are private data.

## Concepts

- A profile holds the rules of one app. Fingerprints decide which processes it matches; the presentation path is display only.
- Match priority: exact > prefix > regex. A weaker fingerprint silently loses to another profile's stronger one.
- The profile key is derived from the fingerprints and changes with them. Look profiles up again; do not store keys.
- Profile IDs starting with `_` are built in. Leave them alone.

## Changing the code

Dependencies point one way: `cli` -> `commands` -> `domain`, `report`; `cli` creates `api` and passes it to commands.
- `lib/commands/index.js` is the registry and single source for dispatch, option checks and help. A new command or
  option is declared there, with its help text.
- `lib/domain` holds the decisions and knows nothing about the network or console.
- Commands reach Portmaster only through the `api` they receive, so tests can pass a fake one.
- Modifying commands use the shared preview/backup/apply cycle and reject ambiguity instead of guessing.
- Tests: `node --test`. Use the fake API from `test/helpers.js`; never apply changes to the live database in a test.
- This folder is a git repository. Never commit `portMasterClient.key`, `backup/` or generated profile dumps;
  `.gitignore` lists them. Keep it that way when adding files or changing output defaults.
