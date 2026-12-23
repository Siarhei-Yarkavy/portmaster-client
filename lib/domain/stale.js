'use strict';

const { collectPaths, normalizePath, pathExists } = require('./paths');

function classify(missingPath) {
  const p = missingPath.toLowerCase();
  if (p.includes('\\temp\\') || p.includes('\\tmp\\') || p.endsWith('.tmp')) return 'temp';
  if (p.includes('\\windows\\') || p.includes('\\windowsapps\\') || p.includes('\\winsxs\\') ||
      p.includes('\\programdata\\microsoft\\windows defender\\') ||
      p.includes('\\microsoft\\edgewebview\\')) return 'system';
  return 'removed';
}

function worstCategory(missing) {
  const found = new Set(missing.map((m) => m.category));
  return ['system', 'removed', 'temp'].find((c) => found.has(c));
}

// A profile is stale only when none of its paths exist: it may hold several,
// for example after merging profiles in Portmaster.
function analyze(profiles) {
  const result = [];
  for (const { key, data } of profiles) {
    if (String(data.ID || '').startsWith('_')) continue;
    const paths = collectPaths(data);
    if (paths.length === 0 || paths.some(([kind, value]) => pathExists(kind, value))) continue;

    const unique = new Map();
    for (const [kind, value] of paths) {
      const n = normalizePath(value);
      if (!unique.has(n)) unique.set(n, { kind, path: value, category: classify(n) });
    }
    const missing = [...unique.values()];
    result.push({
      key: data._meta ? data._meta.Key : key,
      name: data.Name,
      source: data.Source,
      id: data.ID,
      internal: data.Internal,
      created: data.Created,
      paths: paths.map(([k, v]) => ({ kind: k, path: v })),
      missing,
      category: worstCategory(missing)
    });
  }
  return result;
}

function group(stale) {
  const groups = { removed: [], temp: [], system: [] };
  for (const s of stale) groups[s.category].push(s);
  return groups;
}

function selectCleanTargets(stale, key, includeSystem = false) {
  const targets = includeSystem
    ? stale.slice()
    : stale.filter((s) => s.category === 'removed' || s.category === 'temp');
  return key ? targets.filter((t) => t.key === key) : targets;
}

module.exports = {
  analyze,
  group,
  selectCleanTargets
};
