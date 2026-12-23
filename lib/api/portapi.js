'use strict';

const net = require('net');
const crypto = require('crypto');
const { HOST, PORT, WS_PATH } = require('../config');
const { wsFrame, controlFrame } = require('./frames');

class PortAPI {
  constructor() {
    this.sock = null;
    this.buffer = Buffer.alloc(0);
    this.handshaken = false;
    this.queue = [];
    this.waiter = null;
    this.closed = false;
    this.closeError = null;
    this.fragment = null;
    this.fragmentOpcode = 0;
  }

  connect(token, timeout) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) reject(err);
        else resolve();
      };
      const timer = setTimeout(() => done(new Error(`connection timeout after ${timeout}ms`)), timeout);

      const sock = net.connect(PORT, HOST);
      this.sock = sock;
      sock.on('error', (e) => { this._fail(e); done(e); });
      sock.on('close', () => {
        this.closed = true;
        const e = this.closeError || new Error('connection closed');
        this._fail(e);
        done(e);
      });

      sock.on('connect', () => {
        const wsKey = crypto.randomBytes(16).toString('base64');
        const lines = [
          `GET ${WS_PATH} HTTP/1.1`,
          `Host: ${HOST}:${PORT}`,
          'Upgrade: websocket',
          'Connection: Upgrade',
          `Sec-WebSocket-Key: ${wsKey}`,
          'Sec-WebSocket-Version: 13'
        ];
        if (token) lines.push(`Authorization: Bearer ${token}`);
        sock.write(lines.join('\r\n') + '\r\n\r\n');
      });

      sock.on('data', (chunk) => {
        this.buffer = Buffer.concat([this.buffer, chunk]);

        if (!this.handshaken) {
          const idx = this.buffer.indexOf('\r\n\r\n');
          if (idx === -1) return;
          const head = this.buffer.slice(0, idx).toString('utf8');
          this.buffer = this.buffer.slice(idx + 4);
          const status = head.split('\r\n')[0];
          if (!/ 101 /.test(status)) {
            const hint = / 401 /.test(status)
              ? ' (API key missing or permissions too low; database API requires read=admin)'
              : '';
            done(new Error(`websocket handshake failed: ${status}${hint}`));
            return;
          }
          this.handshaken = true;
          done();
        }

        this._parseFrames();
      });
    });
  }

  _fail(err) {
    this.closed = true;
    if (!this.closeError) this.closeError = err;
    if (this.waiter) {
      const w = this.waiter;
      this.waiter = null;
      w.reject(err);
    }
  }

  _parseFrames() {
    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (this.buffer.length < 4) return;
        len = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (this.buffer.length < 10) return;
        len = Number(this.buffer.readBigUInt64BE(2));
        offset = 10;
      }
      const maskLen = masked ? 4 : 0;
      if (this.buffer.length < offset + maskLen + len) return;
      const mask = masked ? this.buffer.slice(offset, offset + 4) : null;
      let payload = this.buffer.slice(offset + maskLen, offset + maskLen + len);
      if (mask) {
        const p = Buffer.from(payload);
        for (let i = 0; i < p.length; i++) p[i] ^= mask[i % 4];
        payload = p;
      }
      this.buffer = this.buffer.slice(offset + maskLen + len);

      if (opcode === 0x9) { this.sock.write(controlFrame(0xa, payload)); continue; }
      if (opcode === 0xa) continue;
      if (opcode === 0x8) { this._fail(new Error('server closed connection')); return; }

      if (opcode === 0x1 || opcode === 0x2) {
        this.fragment = payload;
        this.fragmentOpcode = opcode;
      } else if (opcode === 0x0) {
        this.fragment = this.fragment ? Buffer.concat([this.fragment, payload]) : payload;
      }

      const isFinal = (b0 & 0x80) !== 0;
      if (isFinal && this.fragment) {
        const text = this.fragment.toString('utf8');
        this.fragment = null;
        this.fragmentOpcode = 0;
        this._dispatch(text);
      }
    }
  }

  _dispatch(text) {
    const parts = text.split('|');
    const msg = { id: parts[0], type: parts[1], raw: text };
    if (msg.type === 'ok' || msg.type === 'upd' || msg.type === 'new' ||
        msg.type === 'insert' || msg.type === 'update' || msg.type === 'create') {
      msg.key = parts[2];
      let raw = parts.slice(3).join('|');
      if (raw[0] === 'J') raw = raw.slice(1);
      try { msg.data = JSON.parse(raw); } catch { msg.data = raw; }
    } else if (msg.type === 'del' || msg.type === 'get' || msg.type === 'delete') {
      msg.key = parts[2];
    } else if (msg.type === 'error' || msg.type === 'warning') {
      msg.message = parts[2];
    }
    if (this.waiter) {
      const w = this.waiter;
      this.waiter = null;
      w.resolve(msg);
    } else {
      this.queue.push(msg);
    }
  }

  send(text) {
    if (!this.sock || !this.handshaken) throw new Error('not connected');
    this.sock.write(wsFrame(text));
  }

  next(timeoutMs) {
    if (this.queue.length > 0) return Promise.resolve(this.queue.shift());
    if (this.closed) return Promise.reject(this.closeError || new Error('connection closed'));
    return new Promise((resolve, reject) => {
      let timer = null;
      const waiter = { resolve: (m) => { if (timer) clearTimeout(timer); resolve(m); },
                       reject: (e) => { if (timer) clearTimeout(timer); reject(e); } };
      this.waiter = waiter;
      if (timeoutMs) {
        timer = setTimeout(() => {
          if (this.waiter === waiter) {
            this.waiter = null;
            reject(new Error(`response timeout after ${timeoutMs}ms`));
          }
        }, timeoutMs);
      }
    });
  }

  close() {
    if (this.sock) {
      try { this.sock.destroy(); } catch {}
    }
    this.closed = true;
  }
}

async function withConnection(token, timeout, action) {
  const api = new PortAPI();
  try {
    await api.connect(token, timeout);
    return await action(api);
  } finally {
    api.close();
  }
}

function portapiQuery(query, token, timeout) {
  return withConnection(token, timeout, async (api) => {
    api.send(`1|qsub|query ${query}`);
    const items = [];
    while (true) {
      const msg = await api.next(timeout);
      if (msg.type === 'done') return items;
      if (msg.type === 'error') throw new Error(`server: ${msg.message || 'error'}`);
      if (msg.type === 'warning') continue;
      if (msg.type === 'ok' || msg.type === 'upd' || msg.type === 'new') {
        items.push({ key: msg.key, data: msg.data });
      } else {
        throw new Error(`unexpected message type: ${msg.type} (${msg.raw.slice(0, 200)})`);
      }
    }
  });
}

function portapiWrite(command, failure, token, timeout) {
  return withConnection(token, timeout, async (api) => {
    api.send(command);
    while (true) {
      const msg = await api.next(timeout);
      if (msg.type === 'success' || msg.type === 'done') return;
      if (msg.type === 'error') throw new Error(msg.message || failure);
    }
  });
}

function portapiDelete(key, token, timeout) {
  return portapiWrite(`1|delete|${key}`, 'delete failed', token, timeout);
}

function portapiUpdate(key, data, token, timeout) {
  return portapiWrite(`1|update|${key}|J${JSON.stringify(data)}`, 'update failed', token, timeout);
}

module.exports = {
  portapiQuery,
  portapiDelete,
  portapiUpdate
};
