'use strict';

const { collectPaths } = require('../domain/paths');
const { group } = require('../domain/stale');

function printRequestedConnections(list) {
  if (list.length === 0) {
    console.log('No pending connection requests.');
    return;
  }

  console.log(`Pending connection requests: ${list.length}\n`);
  for (const r of list) {
    console.log(`- ${r.message || r.process || r.id}`);
    const host = r.domain || r.ip;
    const target = r.port ? `${host}:${r.port}` : host;
    const meta = [r.protocol, r.country, r.asn ? `AS${r.asn}` : '', r.asOwner].filter(Boolean).join(', ');
    console.log(`  target: ${target}${meta ? ` (${meta})` : ''}`);
    console.log(`  profile: ${r.profile.source}/${r.profile.id}`);
    if (r.path) console.log(`  process: ${r.path}`);
    console.log(`  expires in ${r.expiresIn}s`);
    if (r.actions.length > 0) {
      console.log(`  actions: ${r.actions.map((a) => `${a.text || a.id} (${a.id})`).join(', ')}`);
    }
    console.log(`  key: ${r.key}`);
  }
}

function formatLocalTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function formatDuration(start, end) {
  if (!start || !end) return '';
  const seconds = Math.round((new Date(end).getTime() - new Date(start).getTime()) / 1000);
  if (!Number.isFinite(seconds) || seconds < 0) return '';
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function printRecentRequestedConnections(list) {
  if (list.length === 0) {
    console.log('No requested connections found.');
    return;
  }

  console.log(`Requested connections: ${list.length} (newest first)\n`);
  list.forEach((r, index) => {
    const profileName = r.profileName || r.profile;
    const target = `${r.domain || r.ip || '?'}${r.port ? `:${r.port}` : ''}`;
    const meta = [r.protocol, r.direction, r.type].filter(Boolean).join(', ');
    console.log(`[${index + 1}] ${formatLocalTime(r.started)}  ${profileName}  [${r.profile}]`);
    console.log(`    target: ${target}${meta ? ` (${meta})` : ''}`);
    console.log(`    request: ${r.decision}`);

    const geo = [r.country, r.asn ? `AS${r.asn}` : '', r.asOwner].filter(Boolean).join(', ');
    if (geo) console.log(`    geo: ${geo}`);
    if (r.processPath) console.log(`    process: ${r.processPath}`);
    else if (r.pid) console.log(`    process: PID ${r.pid}`);

    const elapsed = formatDuration(r.started, r.ended);
    const state = r.active ? 'active' : `ended ${formatLocalTime(r.ended)}${elapsed ? ` (${elapsed})` : ''}`;
    console.log(`    state: ${state}`);
    console.log(`    id: ${r.id}`);
  });
}

function printIpRules(profiles, result) {
  const counts = { loopback: 0, private: 0, multicast: 0, public: 0, reserved: 0 };
  for (const p of result) for (const r of p.rules) counts[r.category]++;

  console.log(`Profiles: ${profiles.length} total, ${result.length} with direct IP rules`);
  console.log(`Rules: loopback ${counts.loopback}, private/LAN ${counts.private}, multicast ${counts.multicast}, public ${counts.public}, reserved ${counts.reserved}`);

  result.sort((a, b) => a.name.localeCompare(b.name));
  for (const p of result) {
    const cats = [...new Set(p.rules.map((r) => r.category))].join(', ');
    console.log(`\n- ${p.name}  [${p.source}/${p.id}]  (${p.rules.length} rules; ${cats})`);
    console.log(`  key: ${p.key}`);
    for (const r of p.rules) {
      console.log(`  ${r.list === 'serviceEndpoints' ? 'service' : 'endpoint'}  ${r.rule}  [${r.category}]`);
    }
  }
}

function printStale(profiles, stale) {
  const withPaths = profiles.filter((p) => collectPaths(p.data).length > 0).length;
  const g = group(stale);
  console.log(`Profiles: ${profiles.length} total, ${withPaths} with paths, ${stale.length} with missing paths`);
  console.log(`  removed: ${g.removed.length}  temp-installers: ${g.temp.length}  system/versioned: ${g.system.length}`);

  const sections = [
    ['REMOVED PROGRAMS', g.removed],
    ['TEMP INSTALLERS', g.temp],
    ['SYSTEM / VERSIONED PATHS', g.system]
  ];
  for (const [title, list] of sections) {
    if (list.length === 0) continue;
    console.log(`\n=== ${title} (${list.length}) ===`);
    for (const s of list) {
      console.log(`\n- ${s.name} [${s.source}/${s.id}, created ${s.created}]`);
      console.log(`  key: ${s.key}`);
      for (const m of s.missing) console.log(`  MISSING ${m.kind}: ${m.path}`);
    }
  }
}

module.exports = {
  printRequestedConnections,
  printRecentRequestedConnections,
  printIpRules,
  printStale
};
