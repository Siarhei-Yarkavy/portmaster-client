'use strict';

const { HOST, PORT } = require('../config');

async function netquery(payload, token, timeout) {
  const res = await fetch(`http://${HOST}:${PORT}/api/v1/netquery/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeout)
  });

  if (!res.ok) {
    const body = (await res.text()).trim();
    throw new Error(`netquery HTTP ${res.status}${body ? `: ${body}` : ''}`);
  }

  return res.json();
}

module.exports = {
  netquery
};
