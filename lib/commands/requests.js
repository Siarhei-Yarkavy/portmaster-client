'use strict';

const {
  extractRequestedConnections,
  isPromptedConnection,
  selectRequestedConnections,
  normalizeRequestedConnection
} = require('../domain/requests');
const { printRequestedConnections, printRecentRequestedConnections } = require('../report/console');
const { writeJson, printJson } = require('./shared');

async function fetchRequestedConnections(api) {
  return extractRequestedConnections(await api.query('notifications:all/'));
}

async function fetchRecentRequestedConnections(api, limit = 20) {
  const max = Number.isInteger(limit) && limit > 0 ? limit : 20;
  const pageSize = 100;
  const maxPages = 50;
  const collected = [];
  const seen = new Set();

  for (let page = 0; page < maxPages && collected.length < max; page++) {
    const response = await api.netquery({
      select: '*',
      orderBy: { field: 'started', desc: true },
      pageSize,
      page,
      databases: ['main', 'history']
    });

    const results = Array.isArray(response.results) ? response.results : [];
    if (results.length === 0) break;

    for (const conn of results) {
      if (!isPromptedConnection(conn)) continue;
      if (seen.has(conn.id)) continue;
      seen.add(conn.id);
      collected.push(conn);
      if (collected.length >= max) break;
    }

    if (results.length < pageSize) break;
  }

  return selectRequestedConnections(collected, max).map(normalizeRequestedConnection);
}

function output(list, args, print) {
  if (args.out) writeJson(args.out, list);
  if (args.json) printJson(list);
  else print(list);
}

async function requests({ args, api }) {
  output(await fetchRequestedConnections(api), args, printRequestedConnections);
}

async function requested({ args, api }) {
  const limit = Math.min(args.limit || 20, 100);
  output(await fetchRecentRequestedConnections(api, limit), args, printRecentRequestedConnections);
}

module.exports = {
  fetchRequestedConnections,
  requests,
  requested
};
