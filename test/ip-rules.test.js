'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ipCategory, parseIpRule, countPublicIpRules } = require('../lib/domain/ip-rules');
const { parseFilterRule } = require('../lib/domain/filter-rules');
const { profile } = require('./helpers');

const CATEGORIES = {
  loopback: ['127.0.0.1', '::1', '::ffff:127.0.0.1'],
  private: ['10.0.0.1', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.1.1', '100.64.0.1',
    '100.127.255.255', 'fc00::1', 'fd12:3456::1', 'fe80::1', 'febf::1', 'fe80::1%12', '::ffff:192.168.1.5'],
  multicast: ['224.0.0.1', '239.255.255.255', 'ff02::2'],
  reserved: ['0.0.0.0', '240.0.0.1', '255.255.255.255', '::'],
  public: ['8.8.8.8', '100.63.255.255', '100.128.0.0', '172.15.0.1', '172.32.0.1', '192.169.0.1',
    '2001:4860:4860::8888', 'fec0::1', '::ffff:8.8.8.8']
};

for (const [category, addresses] of Object.entries(CATEGORIES)) {
  test(`classifies ${category} addresses`, () => {
    for (const a of addresses) assert.equal(ipCategory(a, a.includes(':') ? 6 : 4), category, a);
  });
}

test('strip keeps local and catch-all rules', () => {
  const endpoints = ['+ fd00::/8', '+ 100.64.1.2', '- ::/0', '- 0.0.0.0/0', '+ example.com', '+ 8.8.8.8 TCP/443'];
  assert.equal(countPublicIpRules([profile('a', { Config: { filter: { endpoints } } })]), 1);
});

test('parses addresses with ports and rejects malformed prefixes', () => {
  assert.equal(parseIpRule('+ 8.8.8.8:443').ip, '8.8.8.8');
  assert.equal(parseIpRule('+ [2001:db8::1]:443').ip, '2001:db8::1');
  assert.equal(parseIpRule('- 1.1.1.0/24 TCP/443').ip, '1.1.1.0/24');
  assert.equal(parseIpRule('+ 8.8.8.8/'), null);
  assert.equal(parseIpRule('+ 8.8.8.8/33'), null);
});

test('rules report separates the protocol and port from the target', () => {
  const view = (rule) => { const { kind, label } = parseFilterRule(rule); return { kind, label }; };
  assert.deepEqual(view('+ 8.8.8.8 TCP/443'), { kind: 3, label: '8.8.8.8 TCP/443' });
  assert.deepEqual(view('+ 2001:db8::1 TCP/443'), { kind: 3, label: '2001:db8::1 TCP/443' });
  assert.deepEqual(view('+ example.com. TCP/443'), { kind: 2, label: 'example.com TCP/443' });
  assert.deepEqual(view('+ .example.com. TCP/443'), { kind: 2, label: 'example.com TCP/443 (+subdomains)' });
  assert.deepEqual(view('+ lan TCP/80'), { kind: 1, label: 'LAN TCP/80' });
  assert.deepEqual(view('+ * TCP/80'), { kind: 0, label: 'any TCP/80' });
});
