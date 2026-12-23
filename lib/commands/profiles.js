'use strict';

const fs = require('fs');
const path = require('path');
const { analyze } = require('../domain/stale');
const { iprulesResult } = require('../domain/ip-rules');
const { buildRulesReport } = require('../domain/filter-rules');
const { printIpRules, printStale } = require('../report/console');
const { renderRulesMarkdown } = require('../report/markdown');
const { PROFILES_QUERY, writeJson, printJson } = require('./shared');

async function stale({ args, api }) {
  const profiles = await api.query(PROFILES_QUERY);
  const found = analyze(profiles);
  const result = { total: profiles.length, stale: found };
  if (args.json) {
    printJson(result);
    return;
  }
  printStale(profiles, found);
  if (args.out) console.log(`\nJSON written to ${writeJson(args.out, result)}`);
}

async function dump({ args, api }) {
  const data = (await api.query(PROFILES_QUERY)).map((x) => x.data);
  const file = args.out ? writeJson(args.out, data) : '';
  if (args.json) printJson(data);
  else console.log(`Dumped ${data.length} profiles${file ? ` to ${file}` : ''}.`);
}

async function query({ args, api }) {
  const text = args._[1];
  if (!text) {
    console.error('Missing query.');
    process.exitCode = 2;
    return;
  }
  const result = await api.query(text);
  const file = args.out ? writeJson(args.out, result) : '';
  if (!file || args.json) printJson(result);
  else console.log(`JSON written to ${file}`);
}

async function iprules({ args, api }) {
  const profiles = await api.query(PROFILES_QUERY);
  const found = iprulesResult(profiles);
  const result = { total: profiles.length, profiles: found };
  if (args.out) writeJson(args.out, result);
  if (args.json) printJson(result);
  else printIpRules(profiles, found);
}

async function rules({ args, api }) {
  const report = buildRulesReport(await api.query(PROFILES_QUERY));
  const outFile = path.resolve(args.out || 'portmaster_rules.md');
  fs.writeFileSync(outFile, renderRulesMarkdown(report), 'utf8');
  const allowCount = report.reduce((n, p) => n + p.allow.length, 0);
  const denyCount = report.reduce((n, p) => n + p.deny.length, 0);
  console.log(`Wrote ${report.length} applications (${allowCount} allow, ${denyCount} deny rules) to ${outFile}`);
}

module.exports = { stale, dump, query, iprules, rules };
