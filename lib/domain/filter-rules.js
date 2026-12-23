'use strict';

const { splitRule, parseIpRule } = require('./ip-rules');

const KIND = { ANY: 0, LOCAL: 1, DOMAIN: 2, IP: 3, OTHER: 4 };

function ruleKind(entity) {
  if (entity === '*') return KIND.ANY;
  if (/^(lan|localhost)$/i.test(entity)) return KIND.LOCAL;
  if (parseIpRule(entity)) return KIND.IP;
  if (entity.includes('.')) return KIND.DOMAIN;
  return KIND.OTHER;
}

function formatRuleTarget(kind, entity, spec, service) {
  let label = entity;
  let subdomains = false;

  if (kind === KIND.ANY) {
    label = 'any';
  } else if (kind === KIND.LOCAL) {
    label = entity.toLowerCase() === 'lan' ? 'LAN' : 'localhost';
  } else if (kind === KIND.DOMAIN) {
    const [, host, port] = entity.match(/^(.*?)(:[^:]*)?$/);
    subdomains = host.startsWith('.');
    label = host.replace(/^\.+/, '').replace(/\.+$/, '') + (port || '');
  }

  if (spec) label += ` ${spec}`;
  if (subdomains) label += ' (+subdomains)';
  return service ? `${label} [service]` : label;
}

function parseFilterRule(rule, service) {
  const { sign, target, entity, spec } = splitRule(rule);
  if (!target) return null;
  const kind = ruleKind(entity);
  return {
    sign,
    target,
    service: Boolean(service),
    kind,
    label: formatRuleTarget(kind, entity, spec, Boolean(service))
  };
}

function compareText(a, b) {
  const al = a.toLowerCase();
  const bl = b.toLowerCase();
  if (al < bl) return -1;
  if (al > bl) return 1;
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function sortRuleEntries(entries) {
  return entries.slice().sort((a, b) => {
    const kindDiff = a.kind - b.kind;
    if (kindDiff !== 0) return kindDiff;
    return compareText(a.label, b.label);
  });
}

function buildRulesReport(profiles) {
  const report = [];
  for (const { data } of profiles || []) {
    if (!data) continue;
    const filter = (data.Config || {}).filter || {};
    const allow = [];
    const deny = [];
    for (const [list, service] of [['endpoints', false], ['serviceEndpoints', true]]) {
      for (const rule of filter[list] || []) {
        const parsed = parseFilterRule(rule, service);
        if (!parsed) continue;
        const bucket = parsed.sign === '-' ? deny : allow;
        if (!bucket.some((r) => r.label === parsed.label)) bucket.push(parsed);
      }
    }
    if (allow.length === 0 && deny.length === 0) continue;
    report.push({
      name: data.Name || data.ID || '(unknown)',
      path: data.LinkedPath || data.PresentationPath || '',
      allow: sortRuleEntries(allow),
      deny: sortRuleEntries(deny)
    });
  }

  report.sort((a, b) => {
    if (!a.path && !b.path) return compareText(a.name, b.name);
    if (!a.path) return 1;
    if (!b.path) return -1;
    return compareText(a.path, b.path) || compareText(a.name, b.name);
  });
  return report;
}

module.exports = {
  parseFilterRule,
  buildRulesReport
};
