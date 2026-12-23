'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  extractRequestedConnections,
  selectRequestedConnections,
  normalizeRequestedConnection,
  buildRulesReport,
  renderRulesMarkdown,
  analyze,
  selectCleanTargets,
  buildPublicIpStrip,
  countPublicIpRules,
  buildVersionedFix,
  parseArgs
} = require('./portMasterClient.js');

const NOW = 1792505435;

function promptRecord(overrides = {}) {
  const data = {
    EventID: 'filter:prompt-PTY-docs.safing.io.',
    Type: 2,
    Message: 'Bun wants to connect to docs.safing.io.',
    EventData: {
      Entity: {
        IP: '185.199.109.153',
        Protocol: 6,
        Port: 443,
        Domain: 'docs.safing.io.',
        Country: 'US',
        ASN: 54113,
        ASOrg: 'Fastly, Inc.'
      },
      Profile: {
        Source: 'local',
        ID: 'PTY',
        LinkedPath: 'C:\\Users\\nk\\AppData\\Roaming\\npm\\node_modules\\opencode-ai\\bin\\opencode.exe'
      }
    },
    Expires: NOW + 52,
    State: 'active',
    AvailableActions: [
      { ID: 'allow-domain-all', Text: 'Allow' },
      { ID: 'block-domain-all', Text: 'Block' }
    ],
    _meta: { Created: NOW - 68 }
  };
  const merged = { ...data, ...overrides };
  return { key: `notifications:all/${merged.EventID}`, data: merged };
}

test('returns active connection prompts as normalized connections', () => {
  const list = extractRequestedConnections([promptRecord()], NOW);

  assert.equal(list.length, 1);
  assert.deepEqual(list[0], {
    key: 'notifications:all/filter:prompt-PTY-docs.safing.io.',
    id: 'filter:prompt-PTY-docs.safing.io.',
    message: 'Bun wants to connect to docs.safing.io.',
    process: 'opencode.exe',
    path: 'C:\\Users\\nk\\AppData\\Roaming\\npm\\node_modules\\opencode-ai\\bin\\opencode.exe',
    profile: { source: 'local', id: 'PTY' },
    domain: 'docs.safing.io.',
    ip: '185.199.109.153',
    port: 443,
    protocol: 'TCP',
    country: 'US',
    asn: 54113,
    asOwner: 'Fastly, Inc.',
    actions: [
      { id: 'allow-domain-all', text: 'Allow' },
      { id: 'block-domain-all', text: 'Block' }
    ],
    createdAt: new Date((NOW - 68) * 1000).toISOString(),
    expiresAt: new Date((NOW + 52) * 1000).toISOString(),
    expiresIn: 52
  });
});

test('ignores responded, expired and non-prompt notifications', () => {
  const records = [
    promptRecord({ State: 'responded' }),
    promptRecord({ EventID: 'filter:prompt-old', Expires: NOW }),
    { key: 'notifications:all/update:x', data: { EventID: 'update:x', State: 'active', Expires: NOW + 60 } },
    promptRecord()
  ];

  const list = extractRequestedConnections(records, NOW);

  assert.equal(list.length, 1);
  assert.equal(list[0].id, 'filter:prompt-PTY-docs.safing.io.');
});

test('sorts requests by expiry, soonest first', () => {
  const records = [
    promptRecord({ EventID: 'filter:prompt-later', Expires: NOW + 90 }),
    promptRecord({ EventID: 'filter:prompt-sooner', Expires: NOW + 10 })
  ];

  const list = extractRequestedConnections(records, NOW);

  assert.deepEqual(list.map((r) => r.id), ['filter:prompt-sooner', 'filter:prompt-later']);
});

function connection(overrides = {}) {
  return {
    id: 'c1',
    started: '2026-10-20T14:18:13Z',
    ended: '2026-10-20T14:20:39Z',
    active: false,
    profile: 'local/_unidentified',
    profile_name: 'Other Connections',
    type: 'ip',
    direction: 'outbound',
    domain: 'mgts.by.',
    remote_ip: '82.209.245.153',
    remote_port: 0,
    ip_protocol: 1,
    country: 'BY',
    asn: 6697,
    as_owner: 'Beltelecom',
    path: '',
    verdict: 3,
    bytes_sent: 0,
    bytes_received: 0,
    extra_data: { pid: -2, reason: { Msg: 'prompting in progress, please respond to prompt' } },
    ...overrides
  };
}

test('selects only prompted connections, newest first', () => {
  const older = connection({ id: 'old', started: '2026-10-20T14:00:00Z' });
  const newer = connection({ id: 'new', started: '2026-10-20T15:00:00Z' });
  const regular = connection({
    id: 'regular',
    started: '2026-10-20T16:00:00Z',
    extra_data: { reason: { Msg: 'allowed by rule' } }
  });

  const list = selectRequestedConnections([older, regular, newer], 20);

  assert.deepEqual(list.map((c) => c.id), ['new', 'old']);
});

test('applies the limit after sorting and removes duplicate connections', () => {
  const a = connection({ id: 'a', started: '2026-10-20T12:00:00Z' });
  const b = connection({ id: 'b', started: '2026-10-20T13:00:00Z' });
  const duplicate = connection({ id: 'a', started: '2026-10-20T14:00:00Z' });

  const list = selectRequestedConnections([a, b, duplicate], 2);

  assert.deepEqual(list.map((c) => c.id), ['a', 'b']);
});

function profileRecord(name, linkedPath, filter = {}) {
  return {
    key: `core:profiles/local/${name}`,
    data: {
      ID: name.replace(/\s+/g, '-'),
      Source: 'local',
      Name: name,
      LinkedPath: linkedPath,
      PresentationPath: linkedPath,
      Config: { filter }
    }
  };
}

test('builds public IP strip targets for all profiles by default', () => {
  const targets = buildPublicIpStrip([
    profileRecord('A', 'C:\\a\\a.exe', { endpoints: ['+ 8.8.8.8', '+ example.com'] }),
    profileRecord('B', 'C:\\b\\b.exe', { endpoints: ['+ 1.1.1.1'] })
  ]);

  assert.deepEqual(targets.map((t) => t.name), ['A', 'B']);
  assert.deepEqual(targets[0].modified.Config.filter.endpoints, ['+ example.com']);
});

test('limits public IP strip targets to selected profile names', () => {
  const profiles = [
    profileRecord('A', 'C:\\a\\a.exe', { endpoints: ['+ 8.8.8.8'] }),
    profileRecord('B', 'C:\\b\\b.exe', { endpoints: ['+ 1.1.1.1'] }),
    profileRecord('C', 'C:\\c\\c.exe', { endpoints: ['+ 9.9.9.9'] })
  ];

  const targets = buildPublicIpStrip(profiles, ['A', 'C']);

  assert.deepEqual(targets.map((t) => t.name), ['A', 'C']);
});

test('counts public IP rules for selected profile names', () => {
  const profiles = [
    profileRecord('A', 'C:\\a\\a.exe', { endpoints: ['+ 8.8.8.8', '+ example.com'] }),
    profileRecord('B', 'C:\\b\\b.exe', { endpoints: ['+ 1.1.1.1'] })
  ];

  assert.equal(countPublicIpRules(profiles, ['A']), 1);
  assert.equal(countPublicIpRules(profiles), 2);
});

test('parses repeated public IP strip name filters', () => {
  const args = parseArgs(['strip-public-ips', '--name', 'A', '--name', 'B']);

  assert.deepEqual(args.names, ['A', 'B']);
});

test('converts a versioned WebView2 exact fingerprint to a regex for the same executable', () => {
  const profile = profileRecord(
    'Microsoft Edge WebView2',
    'C:\\Program Files (x86)\\Microsoft\\EdgeWebView\\Application\\159.0.4402.72\\msedgewebview2.exe',
    { endpoints: ['- .edge.microsoft.com.'] }
  );
  profile.data.Fingerprints = [{
    Type: 'path',
    Key: '',
    Operation: 'equals',
    Value: 'C:\\Program Files (x86)\\Microsoft\\EdgeWebView\\Application\\159.0.4402.72\\msedgewebview2.exe',
    MergedFrom: ''
  }];

  const targets = buildVersionedFix([profile]);

  assert.equal(targets.length, 1);
  assert.deepEqual(targets[0].modified.Fingerprints, [{
    Type: 'path',
    Key: '',
    Operation: 'regex',
    Value: String.raw`^C:\\Program Files \(x86\)\\Microsoft\\EdgeWebView\\Application\\\d+(?:\.\d+)+(?:[.-]\d+)*\\msedgewebview2\.exe$`,
    MergedFrom: ''
  }]);
  assert.deepEqual(targets[0].modified.Config, { filter: { endpoints: ['- .edge.microsoft.com.'] } });
  assert.equal(profile.data.Fingerprints[0].Operation, 'equals');
});

test('leaves non-versioned and already-prefixed fingerprints unchanged', () => {
  const plain = profileRecord('App', 'C:\\Apps\\app.exe', {});
  plain.data.Fingerprints = [{
    Type: 'path', Key: '', Operation: 'equals', Value: 'C:\\Apps\\app.exe', MergedFrom: ''
  }];
  const prefixed = profileRecord('Defender', 'C:\\ProgramData\\Microsoft\\Windows Defender\\Platform\\4.18.26100.4-0\\MpDefenderCoreService.exe', {});
  prefixed.data.Fingerprints = [{
    Type: 'path', Key: '', Operation: 'prefix', Value: 'C:\\ProgramData\\Microsoft\\Windows Defender\\Platform\\', MergedFrom: ''
  }];

  assert.deepEqual(buildVersionedFix([plain, prefixed]), []);
});

test('formats domain rules as readable labels with subdomain and port markers', () => {
  const report = buildRulesReport([
    profileRecord('App', 'C:\\Apps\\app.exe', {
      endpoints: ['+ .github.com.', '- .ads.example.:443']
    })
  ]);

  assert.deepEqual(report[0].allow.map((r) => r.label), ['github.com (+subdomains)']);
  assert.deepEqual(report[0].deny.map((r) => r.label), ['ads.example:443 (+subdomains)']);
});

test('formats wildcard, LAN, localhost and IP rules in readable order', () => {
  const report = buildRulesReport([
    profileRecord('App', 'C:\\Apps\\app.exe', {
      endpoints: ['+ *', '+ LAN', '+ Localhost', '+ 192.168.56.100', '- 8.8.8.8', '+ ff02::2']
    })
  ]);

  assert.deepEqual(report[0].allow.map((r) => r.label), ['any', 'LAN', 'localhost', '192.168.56.100', 'ff02::2']);
  assert.deepEqual(report[0].deny.map((r) => r.label), ['8.8.8.8']);
});

test('marks service endpoint rules and deduplicates repeated targets', () => {
  const report = buildRulesReport([
    profileRecord('App', 'C:\\Apps\\app.exe', {
      endpoints: ['+ example.com', '+ example.com'],
      serviceEndpoints: ['+ example.com', '+ LAN', '- *']
    })
  ]);

  assert.deepEqual(report[0].allow.map((r) => r.label), ['LAN [service]', 'example.com', 'example.com [service]']);
  assert.deepEqual(report[0].deny.map((r) => r.label), ['any [service]']);
});

test('excludes profiles without rules and sorts rows by path with empty paths last', () => {
  const report = buildRulesReport([
    profileRecord('No Rules', 'C:\\no\\app.exe', {}),
    profileRecord('Zeta', 'C:\\b\\zeta.exe', { endpoints: ['+ zeta.example'] }),
    profileRecord('Other Connections', '', { endpoints: ['+ 1.1.1.1'] }),
    profileRecord('Alpha', 'C:\\a\\alpha.exe', { endpoints: ['+ alpha.example'] })
  ]);

  assert.deepEqual(report.map((r) => r.name), ['Alpha', 'Zeta', 'Other Connections']);
});

test('sorts paths by case-insensitive codepoint order', () => {
  const report = buildRulesReport([
    profileRecord('Editors Helper', 'C:\\x\\editors_helper.exe', { endpoints: ['+ helper.example'] }),
    profileRecord('Editors', 'C:\\x\\editors.exe', { endpoints: ['+ editors.example'] })
  ]);

  assert.deepEqual(report.map((r) => r.name), ['Editors', 'Editors Helper']);
});

test('renders an English Markdown table with readable rule labels', () => {
  const report = buildRulesReport([
    profileRecord('App', 'C:\\Apps\\app.exe', {
      endpoints: ['+ .github.com.', '+ 127.0.0.1', '- .ads.example.'],
      serviceEndpoints: ['+ Localhost']
    })
  ]);
  const md = renderRulesMarkdown(report, { generatedAt: '2026-11-14T12:00:00.000Z' });

  assert.match(md, /^# Portmaster Application Rules/m);
  assert.match(md, /^Generated: 2026-11-14T12:00:00\.000Z/m);
  assert.match(md, /^\| Application \| Path \| Allow rules \| Deny rules \|$/m);
  assert.ok(md.includes('Applications with rules: 1'));
  assert.ok(md.includes('Allow rules: 3; deny rules: 1'));
  assert.ok(md.includes('`any` = wildcard `*`'));
  assert.ok(md.includes('| App | C:\\Apps\\app.exe | localhost [service]<br>github.com (+subdomains)<br>127.0.0.1 | ads.example (+subdomains) |'));
});

test('shows an em dash for empty rule columns', () => {
  const report = buildRulesReport([
    profileRecord('App', 'C:\\Apps\\app.exe', { endpoints: ['+ example.com'] })
  ]);
  const md = renderRulesMarkdown(report, { generatedAt: '2026-11-14T12:00:00.000Z' });

  assert.ok(md.includes('| App | C:\\Apps\\app.exe | example.com | — |'));
});

test('escapes pipe characters in table cells', () => {
  const report = buildRulesReport([
    profileRecord('App | Pro', 'C:\\a|b\\app.exe', { endpoints: ['+ weird|host.example'] })
  ]);
  const md = renderRulesMarkdown(report, { generatedAt: '2026-11-14T12:00:00.000Z' });

  assert.ok(md.includes('| App \\| Pro | C:\\a\\|b\\app.exe |'));
  assert.ok(md.includes('weird\\|host.example'));
});

test('selects only removed and temp profiles as clean targets', () => {
  const stale = [
    { key: 'removed-1', category: 'removed' },
    { key: 'temp-1', category: 'temp' },
    { key: 'system-1', category: 'system' }
  ];

  assert.deepEqual(selectCleanTargets(stale).map((t) => t.key), ['removed-1', 'temp-1']);
});

test('limits clean targets to one exact profile key', () => {
  const stale = [
    { key: 'removed-1', category: 'removed' },
    { key: 'temp-1', category: 'temp' },
    { key: 'system-1', category: 'system' }
  ];

  assert.deepEqual(selectCleanTargets(stale, 'temp-1').map((t) => t.key), ['temp-1']);
  assert.deepEqual(selectCleanTargets(stale, 'system-1'), []);
});

test('parses a clean key filter', () => {
  const args = parseArgs(['clean', '--key', 'core:profiles/local/abc']);

  assert.equal(args.key, 'core:profiles/local/abc');
});

test('includes system profiles when clean explicitly allows them', () => {
  const stale = [
    { key: 'removed-1', category: 'removed' },
    { key: 'temp-1', category: 'temp' },
    { key: 'system-1', category: 'system' }
  ];

  assert.deepEqual(
    selectCleanTargets(stale, undefined, true).map((t) => t.key),
    ['removed-1', 'temp-1', 'system-1']
  );
});

test('limits included system clean targets to one exact key', () => {
  const stale = [
    { key: 'removed-1', category: 'removed' },
    { key: 'temp-1', category: 'temp' },
    { key: 'system-1', category: 'system' }
  ];

  assert.deepEqual(selectCleanTargets(stale, 'system-1', true).map((t) => t.key), ['system-1']);
});

test('parses the include-system flag', () => {
  assert.equal(parseArgs(['clean', '--include-system']).includeSystem, true);
});

function staleProfile(linkedPath, fingerprints) {
  return {
    key: 'core:profiles/local/test',
    data: {
      ID: 'test',
      Source: 'local',
      Name: 'Test App',
      LinkedPath: linkedPath,
      PresentationPath: linkedPath,
      Fingerprints: fingerprints
    }
  };
}

test('analyze keeps a profile alive when a prefix fingerprint has a newer version on disk', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'portmaster-analyze-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const platform = path.join(root, 'Platform');
  const oldExe = path.join(platform, '4.18.26090.9-0', 'MpCmdRun.exe');
  const newExe = path.join(platform, '4.18.26100.4-0', 'MpDefenderCoreService.exe');
  fs.mkdirSync(path.dirname(newExe), { recursive: true });
  fs.writeFileSync(newExe, '');

  const profile = staleProfile(oldExe, [
    { Type: 'path', Operation: 'prefix', Value: platform + path.sep }
  ]);

  assert.deepEqual(analyze([profile]), []);
});

test('analyze matches a prefix fingerprint against existing entry names', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'portmaster-analyze-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const platform = path.join(root, 'Platform');
  const newDir = path.join(platform, '4.18.26100.4-0');
  fs.mkdirSync(newDir, { recursive: true });
  fs.writeFileSync(path.join(newDir, 'MpDefenderCoreService.exe'), '');

  const profile = staleProfile(path.join(platform, '4.18.26090.9-0', 'MpCmdRun.exe'), [
    { Type: 'path', Operation: 'prefix', Value: path.join(platform, '4.18.261') }
  ]);

  assert.deepEqual(analyze([profile]), []);
});

test('analyze reports a missing prefix fingerprint when nothing matches it', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'portmaster-analyze-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const missingPlatform = path.join(root, 'MissingPlatform');
  const missingExe = path.join(missingPlatform, '4.18.26090.9-0', 'MpCmdRun.exe');

  const profile = staleProfile(missingExe, [
    { Type: 'path', Operation: 'prefix', Value: missingPlatform + path.sep }
  ]);

  const stale = analyze([profile]);
  assert.equal(stale.length, 1);
  assert.ok(stale[0].missing.some((m) => m.kind === 'FingerprintPrefix'));
});

test('normalizes requested connection details', () => {
  const result = normalizeRequestedConnection(connection());

  assert.deepEqual(result, {
    id: 'c1',
    started: '2026-10-20T14:18:13Z',
    ended: '2026-10-20T14:20:39Z',
    active: false,
    profile: 'local/_unidentified',
    profileName: 'Other Connections',
    processPath: '',
    pid: null,
    type: 'ip',
    direction: 'outbound',
    domain: 'mgts.by.',
    ip: '82.209.245.153',
    port: 0,
    protocol: 'ICMP',
    country: 'BY',
    asn: 6697,
    asOwner: 'Beltelecom',
    decision: 'prompt (no response)',
    verdict: 3,
    bytesSent: 0,
    bytesReceived: 0
  });
});
