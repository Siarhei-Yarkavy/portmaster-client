'use strict';

const fs = require('fs');
const path = require('path');

const PROFILES_QUERY = 'core:profiles/';

function writeJson(file, value) {
  const target = path.resolve(file);
  fs.writeFileSync(target, JSON.stringify(value, null, 2), 'utf8');
  return target;
}

function printJson(value) {
  console.log(JSON.stringify(value, null, 2));
}

module.exports = { PROFILES_QUERY, writeJson, printJson };
