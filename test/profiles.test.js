'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { analyze } = require('../lib/domain/stale');
const { normalizePath } = require('../lib/domain/paths');
const { profile, exactPath } = require('./helpers');

const LIVE = process.execPath;
const GONE = 'C:\\pmc-test-gone\\old.exe';

test('a profile with any existing path is not stale', () => {
  assert.deepEqual(analyze([
    profile('presentation', { LinkedPath: LIVE, PresentationPath: GONE }),
    profile('merged', { Fingerprints: [exactPath(GONE), exactPath(LIVE)] })
  ]), []);
});

test('a profile whose paths are all missing is stale', () => {
  assert.deepEqual(analyze([profile('gone', { LinkedPath: GONE })]).map((s) => s.category), ['removed']);
});

test('built-in profiles are never stale', () => {
  assert.deepEqual(analyze([profile('_unidentified', { PresentationPath: GONE })]), []);
});

test('normalizing keeps the UNC prefix', () => {
  assert.equal(normalizePath('\\\\server\\share\\\\app.exe'), '\\\\server\\share\\app.exe');
  assert.equal(normalizePath('C:/a//b.exe'), 'C:\\a\\b.exe');
});

