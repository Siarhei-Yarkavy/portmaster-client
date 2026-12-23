'use strict';

const path = require('path');

const PROTOCOL_NAMES = { 1: 'ICMP', 6: 'TCP', 17: 'UDP', 58: 'ICMPv6' };

function extractRequestedConnections(records, now = Math.floor(Date.now() / 1000)) {
  const list = [];
  for (const { key, data } of records || []) {
    if (!data) continue;
    if (!String(data.EventID || '').startsWith('filter:prompt-')) continue;
    if (data.State !== 'active') continue;
    if (!data.Expires || data.Expires <= now) continue;

    const event = data.EventData || {};
    const entity = event.Entity || {};
    const profile = event.Profile || {};
    const linkedPath = profile.LinkedPath || '';

    list.push({
      key,
      id: data.EventID,
      message: data.Message || '',
      process: linkedPath ? path.basename(linkedPath) : '',
      path: linkedPath,
      profile: { source: profile.Source || '', id: profile.ID || '' },
      domain: entity.Domain || '',
      ip: entity.IP || '',
      port: entity.Port || 0,
      protocol: PROTOCOL_NAMES[entity.Protocol] || String(entity.Protocol || ''),
      country: entity.Country || '',
      asn: entity.ASN || 0,
      asOwner: entity.ASOrg || '',
      actions: (data.AvailableActions || []).map((a) => ({ id: a.ID, text: a.Text })),
      createdAt: data._meta && data._meta.Created ? new Date(data._meta.Created * 1000).toISOString() : null,
      expiresAt: new Date(data.Expires * 1000).toISOString(),
      expiresIn: data.Expires - now
    });
  }

  list.sort((a, b) => a.expiresIn - b.expiresIn);
  return list;
}

function isPromptedConnection(conn) {
  const message = conn && conn.extra_data && conn.extra_data.reason && conn.extra_data.reason.Msg;
  return typeof message === 'string' && /prompt/i.test(message);
}

function requestedDecision(message) {
  if (/allowed via prompt/i.test(message)) return 'allowed via prompt';
  if (/blocked via prompt/i.test(message)) return 'blocked via prompt';
  if (/prompting in progress/i.test(message)) return 'prompt (no response)';
  if (/prompting canceled/i.test(message)) return 'prompt canceled';
  return message;
}

function normalizeRequestedConnection(conn) {
  const extra = conn.extra_data || {};
  const reason = extra.reason || {};
  const pid = Number(extra.pid);

  return {
    id: conn.id,
    started: conn.started,
    ended: conn.ended || null,
    active: Boolean(conn.active),
    profile: conn.profile || '',
    profileName: conn.profile_name || '',
    processPath: conn.path || '',
    pid: Number.isInteger(pid) && pid > 0 ? pid : null,
    type: conn.type || '',
    direction: conn.direction || '',
    domain: conn.domain || '',
    ip: conn.remote_ip || '',
    port: conn.remote_port || 0,
    protocol: PROTOCOL_NAMES[conn.ip_protocol] || String(conn.ip_protocol || ''),
    country: conn.country || '',
    asn: conn.asn || 0,
    asOwner: conn.as_owner || '',
    decision: requestedDecision(reason.Msg || ''),
    verdict: conn.verdict,
    bytesSent: conn.bytes_sent || 0,
    bytesReceived: conn.bytes_received || 0
  };
}

function selectRequestedConnections(connections, limit = 20) {
  const max = Number.isInteger(limit) && limit > 0 ? limit : 20;
  const sorted = (connections || [])
    .filter((conn) => conn && isPromptedConnection(conn))
    .sort((a, b) => {
      const at = Date.parse(a.started);
      const bt = Date.parse(b.started);
      return (Number.isNaN(bt) ? 0 : bt) - (Number.isNaN(at) ? 0 : at);
    });

  const seen = new Set();
  const list = [];
  for (const conn of sorted) {
    if (seen.has(conn.id)) continue;
    seen.add(conn.id);
    list.push(conn);
    if (list.length >= max) break;
  }

  return list;
}

module.exports = {
  extractRequestedConnections,
  isPromptedConnection,
  selectRequestedConnections,
  normalizeRequestedConnection
};
