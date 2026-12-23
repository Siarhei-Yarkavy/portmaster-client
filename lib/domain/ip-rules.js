'use strict';

const net = require('net');

function subnets(...list) {
  const block = new net.BlockList();
  for (const cidr of list) {
    const [address, prefix] = cidr.split('/');
    block.addSubnet(address, Number(prefix), net.isIPv6(address) ? 'ipv6' : 'ipv4');
  }
  return block;
}

// BlockList also matches IPv4-mapped IPv6 addresses against the IPv4 subnets.
const CATEGORIES = [
  ['loopback', subnets('127.0.0.0/8', '::1/128')],
  ['private', subnets('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '169.254.0.0/16',
    '100.64.0.0/10', 'fc00::/7', 'fe80::/10')],
  ['multicast', subnets('224.0.0.0/4', 'ff00::/8')],
  ['reserved', subnets('0.0.0.0/8', '240.0.0.0/4', '::/128')]
];

function ipCategory(addr, family) {
  const address = addr.split('%')[0];
  const found = CATEGORIES.find(([, block]) => block.check(address, family === 4 ? 'ipv4' : 'ipv6'));
  return found ? found[0] : 'public';
}

// Splits "<sign> <entity> [protocol/port]", for example "+ example.com TCP/443".
function splitRule(rule) {
  const text = String(rule).trim();
  const signed = text[0] === '+' || text[0] === '-';
  const target = signed ? text.slice(1).trim() : text;
  const [entity, ...rest] = target.split(/\s+/);
  return { text, sign: signed ? text[0] : '+', target, entity, spec: rest.join(' ') };
}

function stripPort(entity) {
  const match = entity.match(/^\[([^\]]+)\](?::\d+)?$/) || entity.match(/^(\d+(?:\.\d+){3}):\d+$/);
  return match ? match[1] : entity;
}

function parseIpRule(rule) {
  const { text, sign, entity } = splitRule(rule);
  const ip = stripPort(entity);
  const [addr, prefix, ...rest] = ip.split('/');
  const family = net.isIP(addr);
  if (!family || rest.length > 0) return null;
  if (prefix !== undefined && (!/^\d+$/.test(prefix) || Number(prefix) > (family === 4 ? 32 : 128))) return null;
  return { rule: text, sign, ip, version: family, category: ipCategory(addr, family) };
}

function extractIpRules(profile) {
  const filter = (profile.Config || {}).filter || {};
  const out = [];
  for (const list of ['endpoints', 'serviceEndpoints']) {
    for (const rule of filter[list] || []) {
      const parsed = parseIpRule(rule);
      if (parsed) out.push({ list, ...parsed });
    }
  }
  return out;
}

function iprulesResult(profiles) {
  const result = [];
  for (const { key, data } of profiles) {
    const rules = extractIpRules(data);
    if (rules.length === 0) continue;
    result.push({
      key: data._meta ? data._meta.Key : key,
      name: data.Name,
      source: data.Source,
      id: data.ID,
      rules
    });
  }
  return result;
}

function buildPublicIpStrip(profiles, names = []) {
  const wanted = names.length > 0 ? new Set(names) : null;
  const targets = [];
  for (const { key, data } of profiles) {
    if (wanted && !wanted.has(data.Name)) continue;
    if (String(data.ID || '').startsWith('_')) continue;
    const filter = (data.Config || {}).filter || {};
    const removed = [];
    const replacements = {};
    for (const list of ['endpoints', 'serviceEndpoints']) {
      const kept = [];
      for (const rule of filter[list] || []) {
        const parsed = parseIpRule(rule);
        if (parsed && parsed.category === 'public') removed.push({ list, rule });
        else kept.push(rule);
      }
      if (kept.length !== (filter[list] || []).length) replacements[list] = kept;
    }
    if (removed.length === 0) continue;

    const modified = JSON.parse(JSON.stringify(data));
    delete modified._meta;
    modified.LastEdited = Math.floor(Date.now() / 1000);
    for (const [list, kept] of Object.entries(replacements)) {
      if (kept.length === 0) delete modified.Config.filter[list];
      else modified.Config.filter[list] = kept;
    }
    targets.push({
      key: data._meta ? data._meta.Key : key,
      name: data.Name,
      source: data.Source,
      id: data.ID,
      original: data,
      modified,
      removed
    });
  }
  return targets;
}

function countPublicIpRules(profiles, names = []) {
  return buildPublicIpStrip(profiles, names).reduce((n, t) => n + t.removed.length, 0);
}

module.exports = {
  ipCategory,
  splitRule,
  parseIpRule,
  iprulesResult,
  buildPublicIpStrip,
  countPublicIpRules
};
