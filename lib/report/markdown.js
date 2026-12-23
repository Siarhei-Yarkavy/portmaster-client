'use strict';

function escapeTableCell(value) {
  return String(value).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function renderRuleCell(rules) {
  if (!rules || rules.length === 0) return '—';
  return rules.map((r) => escapeTableCell(r.label)).join('<br>');
}

function renderRulesMarkdown(report, options = {}) {
  const generatedAt = options.generatedAt || new Date().toISOString();
  const allowCount = report.reduce((n, p) => n + p.allow.length, 0);
  const denyCount = report.reduce((n, p) => n + p.deny.length, 0);
  const lines = [
    '# Portmaster Application Rules',
    '',
    `Generated: ${generatedAt}`,
    '',
    `Applications with rules: ${report.length}`,
    '',
    `Allow rules: ${allowCount}; deny rules: ${denyCount}`,
    '',
    'Legend: `any` = wildcard `*`; `(+subdomains)` = leading-dot domain rule; `[service]` = inbound service endpoint rule; `—` = no rules.',
    '',
    '| Application | Path | Allow rules | Deny rules |',
    '| --- | --- | --- | --- |'
  ];
  for (const row of report) {
    const path = row.path ? escapeTableCell(row.path) : '—';
    lines.push(`| ${escapeTableCell(row.name)} | ${path} | ${renderRuleCell(row.allow)} | ${renderRuleCell(row.deny)} |`);
  }
  lines.push('');
  return lines.join('\n');
}

module.exports = {
  renderRulesMarkdown
};
