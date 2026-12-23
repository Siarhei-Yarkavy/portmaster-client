'use strict';

const { buildPublicIpStrip, countPublicIpRules } = require('../domain/ip-rules');
const { applyChanges } = require('./apply-changes');
const { PROFILES_QUERY } = require('./shared');

async function stripPublicIps({ args, api }) {
  const profiles = await api.query(PROFILES_QUERY);
  const names = args.names || [];

  const targets = buildPublicIpStrip(profiles, names);
  const rules = targets.reduce((n, t) => n + t.removed.length, 0);

  console.log(`Profiles: ${profiles.length} total`);
  console.log(`Public IP rules to remove: ${rules} in ${targets.length} profiles\n`);

  for (const t of targets) {
    console.log(`- ${t.name}  [${t.source}/${t.id}]  (${t.removed.length} rules)`);
    for (const r of t.removed) console.log(`  ${r.list}  ${r.rule}`);
  }

  if (targets.length === 0) { console.log('\nNothing to strip.'); return; }

  const applied = await applyChanges({
    targets,
    originals: targets.map((t) => t.original),
    args,
    backupPrefix: 'stripped_public_ips',
    verb: 'update',
    change: (t) => api.update(t.key, t.modified)
  });
  if (!applied) return;

  const remaining = countPublicIpRules(await api.query(PROFILES_QUERY), names);
  const scope = names.length > 0 ? 'targeted app profiles' : 'app profiles';
  console.log(`Verification: public IP rules remaining in ${scope}: ${remaining}`);
  if (remaining !== 0) process.exitCode = 1;
}

module.exports = { stripPublicIps };
