'use strict';

const fs = require('fs');
const path = require('path');

// Shared "dry-run -> backup -> apply -> report" cycle of all modifying commands.
// Returns true only when changes were applied without failures.
async function applyChanges({ targets, originals, args, backupPrefix, verb, change }) {
  if (!args.apply) {
    console.log(`\nDry-run only. Re-run with --apply to ${verb} these profiles.`);
    return false;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.resolve(args.backup || `${backupPrefix}_${stamp}.json`);
  fs.writeFileSync(backupFile, JSON.stringify(originals, null, 2), 'utf8');
  console.log(`\nBackup written: ${backupFile}`);

  const past = `${verb}d`;
  let ok = 0;
  const failed = [];
  for (const t of targets) {
    try {
      await change(t);
      ok++;
      console.log(`${past.toUpperCase()}  ${t.name}  (${t.key})`);
    } catch (e) {
      failed.push({ key: t.key, name: t.name, error: e.message });
      console.log(`FAILED   ${t.name}  (${t.key}): ${e.message}`);
    }
  }

  console.log(`\nDone: ${ok} ${past}, ${failed.length} failed.`);
  if (failed.length > 0) {
    console.log(JSON.stringify(failed, null, 2));
    process.exitCode = 1;
    return false;
  }
  return true;
}

module.exports = { applyChanges };
