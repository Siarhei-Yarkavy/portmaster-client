'use strict';

const { matchingPaths, normalizePath, isVersionFolder, versionedPathRegex } = require('./paths');

function versionedRegexFor(value) {
  const parts = normalizePath(value).split('\\');
  return parts.slice(1, -1).some(isVersionFolder) ? versionedPathRegex(parts) : null;
}

// Folder that contains the first version folder, with a trailing backslash.
function versionParent(value) {
  const parts = normalizePath(value).split('\\');
  const index = parts.findIndex((part, i) => i > 0 && isVersionFolder(part));
  return `${parts.slice(0, index).join('\\')}\\`;
}

// Executable of a profile whose folder-wide prefix can be narrowed to a regex.
function narrowableExe(profile, fingerprint) {
  if (fingerprint.Type !== 'path' || fingerprint.Operation !== 'prefix') return null;
  const wanted = normalizePath(fingerprint.Value).toLowerCase();
  return [profile.LinkedPath, profile.PresentationPath].find((exe) =>
    exe && versionedRegexFor(exe) && versionParent(exe).toLowerCase() === wanted) || null;
}

function matches(regex, value) {
  // Portmaster uses Go regexes; one that JavaScript cannot parse is not comparable.
  try { return new RegExp(regex, 'i').test(value); } catch { return false; }
}

// Portmaster ranks equals > prefix > regex and derives the profile ID from its
// fingerprints. So another profile covering the same executable would take over
// or, with an identical regex, be merged into this one.
function findConflict(exe, regex, profile, profiles) {
  const parent = versionParent(exe).toLowerCase();
  return profiles.find(({ data }) => data !== profile && matchingPaths(data).some(([kind, value]) => {
    if (kind === 'FingerprintRegex') return value === regex || matches(value, exe);
    if (kind !== 'FingerprintPrefix') return matches(regex, normalizePath(value));
    const prefix = normalizePath(value).toLowerCase();
    return parent.startsWith(prefix) || prefix.startsWith(parent);
  }));
}

function profileKey({ key, data }) {
  return data._meta ? data._meta.Key : key;
}

// Replaces the version folder of exact path fingerprints with a regex, keeping
// the profile bound to the same executable. With a key only that profile is
// processed, and its folder-wide prefix is narrowed as well.
function findVersionedFixes(profiles, key) {
  const targets = [];
  const skipped = [];
  for (const record of profiles) {
    const { data } = record;
    if (String(data.ID || '').startsWith('_')) continue;
    if (key && profileKey(record) !== key) continue;

    const about = { key: profileKey(record), name: data.Name, source: data.Source, id: data.ID };
    const changes = [];
    const fingerprints = (data.Fingerprints || []).map((f) => {
      if (f.Type !== 'path' || !f.Value) return f;
      const exe = f.Operation === 'equals' ? f.Value : (key && narrowableExe(data, f));
      const regex = exe && versionedRegexFor(exe);
      if (!regex) return f;

      const change = { operation: f.Operation, from: f.Value, to: regex };
      const conflict = findConflict(exe, regex, data, profiles);
      if (conflict) {
        skipped.push({ ...about, ...change, reason: `profile "${conflict.data.Name}" covers the same executable` });
        return f;
      }
      changes.push(change);
      return { ...f, Operation: 'regex', Value: regex };
    });
    if (changes.length === 0) continue;

    const modified = JSON.parse(JSON.stringify(data));
    delete modified._meta;
    modified.LastEdited = Math.floor(Date.now() / 1000);
    modified.Fingerprints = fingerprints;
    targets.push({ ...about, original: data, modified, changes });
  }
  return { targets, skipped };
}

function buildVersionedFix(profiles, key) {
  return findVersionedFixes(profiles, key).targets;
}

function findNarrowable(profiles) {
  return profiles
    .filter(({ data }) => (data.Fingerprints || []).some((f) => narrowableExe(data, f)))
    .map((record) => ({ key: profileKey(record), name: record.data.Name }));
}

module.exports = {
  versionedRegexFor,
  findVersionedFixes,
  buildVersionedFix,
  findNarrowable
};
