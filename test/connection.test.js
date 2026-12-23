'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('net');
const { portapiQuery } = require('../lib/api/portapi');

// Starts a local server and redirects the client's net.connect to it.
async function redirect(t, onData) {
  const sockets = new Set();
  let markClosed;
  const closed = new Promise((resolve) => { markClosed = resolve; });
  const server = net.createServer((s) => {
    sockets.add(s);
    s.on('error', () => {});
    s.on('close', () => markClosed('closed'));
    s.on('data', () => onData(s));
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const { port } = server.address();
  const connect = net.connect;
  net.connect = () => connect(port, '127.0.0.1');
  t.after(() => {
    net.connect = connect;
    for (const s of sockets) s.destroy();
    server.close();
  });
  return () => Promise.race([
    closed,
    new Promise((resolve) => { setTimeout(resolve, 1000, 'still open').unref(); })
  ]);
}

test('closes the socket after a rejected handshake', async (t) => {
  const state = await redirect(t, (s) => s.write('HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\n\r\n'));
  await assert.rejects(portapiQuery('x', 'k', 5000), /401.*read=admin/);
  assert.equal(await state(), 'closed');
});

test('closes the socket after a connection timeout', async (t) => {
  const state = await redirect(t, () => {});
  await assert.rejects(portapiQuery('x', 'k', 100), /connection timeout/);
  assert.equal(await state(), 'closed');
});
