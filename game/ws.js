'use strict';
// A small WebSocket server (RFC 6455), text messages only, so the game needs no packages.
const crypto = require('crypto');
const { EventEmitter } = require('events');
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11', MAX_PAYLOAD = 16 * 1024;

class Conn extends EventEmitter {
  constructor(socket) {
    super(); this.socket = socket; this.buf = Buffer.alloc(0); this.open = true;
    socket.setNoDelay(true);
    socket.on('data', (d) => this.onData(d));
    socket.on('close', () => this.finish());
    socket.on('error', () => this.finish());
  }
  finish() { if (!this.open) return; this.open = false; this.emit('close'); }
  onData(d) {
    this.buf = Buffer.concat([this.buf, d]);
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      const fin = (b[0] & 0x80) !== 0, op = b[0] & 15, masked = (b[1] & 0x80) !== 0;
      let len = b[1] & 0x7f, off = 2;
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
      else if (len === 127) return this.close(1009); // too big for this game
      if (!masked || !fin || len > MAX_PAYLOAD) return this.close(1002);
      if (b.length < off + 4 + len) return;
      const mask = b.subarray(off, off + 4), data = Buffer.from(b.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      this.buf = b.subarray(off + 4 + len);
      if (op === 1) this.emit('message', data.toString('utf8'));
      else if (op === 8) return this.close(1000);
      else if (op === 9) this.frame(10, data);
      else if (op !== 10) return this.close(1002);
    }
  }
  frame(op, payload) {
    if (!this.open) return;
    const n = payload.length, head = n < 126 ? Buffer.from([0x80 | op, n]) : Buffer.from([0x80 | op, 126, n >> 8, n & 255]);
    this.socket.write(Buffer.concat([head, payload]));
  }
  send(text) {
    if (!this.open || this.socket.writableLength > 1 << 20) return; // a slow client just misses frames
    this.frame(1, Buffer.from(text, 'utf8'));
  }
  close(code) {
    if (!this.open) return;
    try { this.frame(8, Buffer.from([(code || 1000) >> 8, (code || 1000) & 255])); this.socket.end(); } catch (e) {}
    this.finish();
  }
}

// Attaches to an http.Server. onConnection(conn, req) runs for each accepted socket on `route`.
function attach(server, route, onConnection) {
  server.on('upgrade', (req, socket) => {
    const url = new URL(req.url, 'http://x'), key = req.headers['sec-websocket-key'];
    const origin = req.headers.origin;
    let sameOrigin = true;
    if (origin) { try { sameOrigin = new URL(origin).host === req.headers.host; } catch (e) { sameOrigin = false; } }
    if (url.pathname !== route || !key || String(req.headers.upgrade).toLowerCase() !== 'websocket' || !sameOrigin) { socket.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return; }
    const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
    onConnection(new Conn(socket), req);
  });
}
module.exports = { attach };
