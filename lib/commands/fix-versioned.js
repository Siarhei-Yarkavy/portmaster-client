'use strict';

const { findVersionedFixes, findNarrowable } = require('../domain/versioned');
const { applyChanges } = require('./apply-changes');
const { PROFILES_QUERY } = require('./shared');

function printChange({ operation, from, to }) {
  console.log(`  ${operation.padEnd(6)}  ${from}`);
  console.log(`  regex   ${to}`);
}

function printSkipped(skipped) {
  if (skipped.length === 0) return;
  console.log(`\nSkipped: ${skipped.length}`);
  for (const s of skipped) {
    console.log(`- ${s.name}  [${s.source}/${s.id}]: ${s.reason}`);
    printChange(s);
  }
}

function printNarrowable(list) {
  if (list.length === 0) return;
  console.log('\nThese profiles cover a whole folder. To bind one to its executable, run:');
  for (const p of list) console.log(`- ${p.name}: fix-versioned --key ${p.key}`);
}

// Portmaster renames a profile when its fingerprints change, so the result is
// looked up by fingerprint and not by key.
function countApplied(changes, profiles) {
  const present = new Set(profiles.flatMap(({ data }) => (data.Fingerprints || [])
    .filter((f) => f.Type === 'path' && f.Operation === 'regex')
    .map((f) => f.Value)));
  return changes.filter((c) => present.has(c.to)).length;
}

async function fixVersioned({ args, api }) {
  const profiles = await api.query(PROFILES_QUERY);
  const { targets, skipped } = findVersionedFixes(profiles, args.key);
  const changes = targets.flatMap((t) => t.changes);

  console.log(`Profiles: ${profiles.length} total`);
  console.log(`Versioned path fingerprints to convert: ${changes.length} in ${targets.length} profiles`);
  if (targets.length > 0) console.log('');
  for (const t of targets) {
    console.log(`- ${t.name}  [${t.source}/${t.id}]`);
    t.changes.forEach(printChange);
  }
  printSkipped(skipped);
  if (!args.key) printNarrowable(findNarrowable(profiles));

  if (targets.length === 0) {
    console.log(args.key ? `\nNothing to fix for key: ${args.key}` : '\nNothing to fix.');
    return;
  }

  const applied = await applyChanges({
    targets,
    originals: targets.map((t) => t.original),
    args,
    backupPrefix: 'fixed_versioned',
    verb: 'update',
    change: (t) => api.update(t.key, t.modified)
  });
  if (!applied) return;

  const done = countApplied(changes, await api.query(PROFILES_QUERY));
  console.log(`Verification: ${done} of ${changes.length} regex fingerprints present`);
  if (done !== changes.length) process.exitCode = 1;
}

module.exports = { fixVersioned };
