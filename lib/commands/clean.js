'use strict';

const { analyze, group, selectCleanTargets } = require('../domain/stale');
const { applyChanges } = require('./apply-changes');
const { PROFILES_QUERY } = require('./shared');

async function clean({ args, api }) {
  const profiles = await api.query(PROFILES_QUERY);

  const stale = analyze(profiles);
  const targets = selectCleanTargets(stale, args.key, args.includeSystem);
  const counts = group(targets);
  const countParts = [`removed: ${counts.removed.length}`, `temp: ${counts.temp.length}`];
  if (counts.system.length > 0) countParts.push(`system/versioned: ${counts.system.length}`);

  console.log(`Profiles: ${profiles.length} total, ${stale.length} with missing paths`);
  console.log(`Clean targets: ${targets.length} (${countParts.join(', ')})`);
  console.log(`Skipped system/versioned: ${args.includeSystem ? 0 : group(stale).system.length}\n`);

  if (targets.length === 0) {
    if (args.key) console.log(`No removable profile with key: ${args.key}`);
    else console.log('Nothing to clean.');
    return;
  }

  for (const t of targets) {
    console.log(`- ${t.category.toUpperCase()}: ${t.name}  ${t.key}`);
    for (const m of t.missing) console.log(`    ${m.path}`);
  }

  const byKey = new Map(profiles.map((p) => [p.data._meta ? p.data._meta.Key : p.key, p.data]));
  await applyChanges({
    targets,
    originals: targets.map((t) => byKey.get(t.key)),
    args,
    backupPrefix: 'deleted_profiles',
    verb: 'delete',
    change: (t) => api.remove(t.key)
  });
}

module.exports = { clean };
