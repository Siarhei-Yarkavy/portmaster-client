'use strict';

const fs = require('fs');
const path = require('path');

// Syntax shared by Go (Portmaster) and JavaScript regexes.
const VERSION_PATTERN = String.raw`\d+(?:\.\d+)+(?:[.-]\d+)*`;
const SEPARATOR = String.raw`\\`;

function isVersionFolder(name) {
  return new RegExp(`^${VERSION_PATTERN}$`).test(name);
}

function escapeRegex(text) {
  return text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
}

// Portmaster searches for a regex anywhere in the path, hence the anchors.
function versionedPathRegex(parts) {
  const last = parts.length - 1;
  const pattern = parts.map((part, i) =>
    (i > 0 && i < last && isVersionFolder(part) ? VERSION_PATTERN : escapeRegex(part)));
  return `^${pattern.join(SEPARATOR)}$`;
}

function collectPaths(profile) {
  const out = [];
  if (profile.PresentationPath) out.push(['PresentationPath', profile.PresentationPath]);
  if (profile.LinkedPath) out.push(['LinkedPath', profile.LinkedPath]);
  return [...out, ...fingerprintPaths(profile)];
}

function fingerprintPaths(profile) {
  const out = [];
  for (const f of profile.Fingerprints || []) {
    if (f.Type === 'path' && f.Value) {
      if (f.Operation === 'equals') out.push(['Fingerprint', f.Value]);
      else if (f.Operation === 'prefix') out.push(['FingerprintPrefix', f.Value]);
      else if (f.Operation === 'regex') out.push(['FingerprintRegex', f.Value]);
    }
  }
  return out;
}

// Paths Portmaster matches processes by: LinkedPath counts only without fingerprints.
function matchingPaths(profile) {
  if ((profile.Fingerprints || []).length > 0) return fingerprintPaths(profile);
  return profile.LinkedPath ? [['LinkedPath', profile.LinkedPath]] : [];
}

function normalizePath(p) {
  // The lookbehind keeps the double backslash that starts a UNC path.
  return p.trim().replace(/\//g, '\\').replace(/(?<=.)\\{2,}/g, '\\');
}

function prefixExists(prefix) {
  if (fs.existsSync(prefix)) return true;
  if (prefix.endsWith('\\')) return false;
  const parent = path.win32.dirname(prefix);
  const base = path.win32.basename(prefix).toLowerCase();
  if (!base || parent === prefix) return false;
  try {
    return fs.readdirSync(parent).some((name) => name.toLowerCase().startsWith(base));
  } catch {
    return false;
  }
}

function listVersionFolders(dir) {
  try { return fs.readdirSync(dir).filter(isVersionFolder); } catch { return []; }
}

// Looks for a file matching a regex made by versionedPathRegex. Any other regex
// cannot be checked on disk and counts as existing, so its profile is kept.
function regexExists(regex) {
  const pieces = regex.replace(/^\^|\$$/g, '').split(VERSION_PATTERN);
  const literals = pieces.map((piece) => piece.replace(/\\(.)/g, '$1'));
  const rebuilt = `^${literals.map(escapeRegex).join(VERSION_PATTERN)}$`;
  if (pieces.length < 2 || rebuilt !== regex) return true;

  let found = [literals[0]];
  for (const literal of literals.slice(1)) {
    found = found.flatMap((dir) => listVersionFolders(dir).map((version) => dir + version + literal));
  }
  return found.some((file) => fs.existsSync(file));
}

function pathExists(kind, value) {
  if (kind === 'FingerprintRegex') return regexExists(value);
  const n = normalizePath(value);
  return kind === 'FingerprintPrefix' ? prefixExists(n) : fs.existsSync(n);
}

module.exports = {
  collectPaths,
  matchingPaths,
  normalizePath,
  isVersionFolder,
  versionedPathRegex,
  pathExists
};
