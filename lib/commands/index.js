'use strict';

const { stale, dump, query, iprules, rules } = require('./profiles');
const { clean } = require('./clean');
const { fixVersioned } = require('./fix-versioned');
const { stripPublicIps } = require('./strip-public-ips');
const { requests, requested } = require('./requests');

const OUTPUT = {
  '--json': 'Print JSON instead of a human report',
  '--out': 'Write the result as JSON to a file'
};

function applyOptions(backupPrefix) {
  return {
    '--apply': 'Write the changes to Portmaster; without it nothing is changed',
    '--backup': `Backup file (default ${backupPrefix}_<timestamp>.json in the current directory)`
  };
}

// Single source for dispatch, argument checks and help:
//   summary   one line for the general help
//   details   behaviour, printed by "<command> --help"
//   options   supported options with their meaning; anything else is rejected.
//             A command with --apply is shown as modifying.
//   operand   name of the positional argument, if there is one
const commands = new Map([
  ['stale', {
    run: stale,
    summary: 'Find app profiles whose executable is missing',
    details: 'A profile is stale when none of its paths exist on disk.\n' +
      'Categories: removed (app is gone), temp (temporary installer), system (Windows or versioned path).\n' +
      'JSON: { total, stale: [{ key, name, category, missing, ... }] }',
    options: OUTPUT
  }],
  ['dump', {
    run: dump,
    summary: 'Dump all app profiles with their complete settings',
    details: 'Without --json or --out it prints only the number of profiles. The output is large; prefer --out.\n' +
      'JSON: array of Portmaster profile records.',
    options: OUTPUT
  }],
  ['query', {
    run: query,
    summary: 'Run a raw read-only database query',
    details: 'The operand is a Portmaster database key prefix, for example "core:profiles/" or "notifications:all/".\n' +
      'JSON: [{ key, data }]',
    operand: '<query>',
    options: { ...OUTPUT, '--json': 'Print JSON (the default unless --out is given)' }
  }],
  ['iprules', {
    run: iprules,
    summary: 'List profiles whose rules use IP addresses instead of domains',
    details: 'Address categories: loopback, private, multicast, public, reserved.\n' +
      'JSON: { total, profiles: [{ key, name, rules: [{ rule, category, ... }] }] }',
    options: OUTPUT
  }],
  ['rules', {
    run: rules,
    summary: 'Export allow/deny rules of all apps as a Markdown table',
    details: 'Always writes a file and overwrites an existing one.',
    options: { '--out': 'Target file (default portmaster_rules.md in the current directory)' }
  }],
  ['requests', {
    run: requests,
    summary: 'List connection prompts waiting for a decision now',
    details: 'Only shows the prompts; it cannot answer them.\n' +
      'JSON: array sorted by expiry, soonest first.',
    options: OUTPUT
  }],
  ['requested', {
    run: requested,
    summary: 'List recent connections that triggered a prompt',
    details: 'Reads the connection history, newest first, including the decision that was made.\n' +
      'JSON: array of connections.',
    options: { ...OUTPUT, '--limit': 'Number of connections (default 20, max 100)' }
  }],
  ['clean', {
    run: clean,
    summary: 'Delete stale profiles',
    details: 'Deletes the removed and temp categories reported by "stale", with all rules of those profiles.\n' +
      'Without --key it processes every such profile.',
    options: {
      ...applyOptions('deleted_profiles'),
      '--key': 'Process only the profile with this exact key',
      '--include-system': 'Also delete the system category'
    }
  }],
  ['fix-versioned', {
    run: fixVersioned,
    summary: 'Keep profiles matching after an app updates into a new version folder',
    details: 'Replaces the version folder in exact path fingerprints with a regex. The rest of the path and the\n' +
      'executable name stay exact. Profiles that another profile would override are skipped with a reason.\n' +
      'Portmaster assigns a new key to every changed profile.',
    options: {
      ...applyOptions('fixed_versioned'),
      '--key': 'Process only this profile, and also narrow its folder-wide prefix to the executable'
    }
  }],
  ['strip-public-ips', {
    run: stripPublicIps,
    summary: 'Remove rules for public IP addresses',
    details: 'Removes allow and deny rules alike; domain rules and local addresses are kept.\n' +
      'Without --name it processes every profile. Preview the rules with "iprules".',
    options: {
      ...applyOptions('stripped_public_ips'),
      '--name': 'Process only profiles with this exact app name (repeatable)'
    }
  }]
]);

module.exports = { commands };
