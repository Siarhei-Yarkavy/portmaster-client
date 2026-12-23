#!/usr/bin/env node
'use strict';

const { main } = require('./lib/cli/run');
const { parseArgs } = require('./lib/cli/args');
const { createApi } = require('./lib/api');
const { portapiQuery, portapiUpdate } = require('./lib/api/portapi');
const {
  extractRequestedConnections,
  selectRequestedConnections,
  normalizeRequestedConnection
} = require('./lib/domain/requests');
const { parseFilterRule, buildRulesReport } = require('./lib/domain/filter-rules');
const { analyze, selectCleanTargets } = require('./lib/domain/stale');
const { buildPublicIpStrip, countPublicIpRules } = require('./lib/domain/ip-rules');
const { buildVersionedFix } = require('./lib/domain/versioned');
const { renderRulesMarkdown } = require('./lib/report/markdown');
const { fetchRequestedConnections } = require('./lib/commands/requests');

if (require.main === module) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`Error: ${e.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  extractRequestedConnections,
  selectRequestedConnections,
  normalizeRequestedConnection,
  getRequestedConnections: (token, timeout) => fetchRequestedConnections(createApi(token, timeout)),
  parseFilterRule,
  buildRulesReport,
  renderRulesMarkdown,
  analyze,
  selectCleanTargets,
  buildPublicIpStrip,
  countPublicIpRules,
  buildVersionedFix,
  parseArgs,
  portapiQuery,
  portapiUpdate
};
