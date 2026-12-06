'use strict';
// Hooks the arena into the http server: WebSocket route /ws/play, rooms, and the game loop.
const { attach } = require('./ws.js');
const P = require('./parts.js');
const { Room, DT, MAX_CARS } = require('./sim.js');
const MAX_PER_IP = 6;

function install(server) {
  const rooms = []; let nextRoom = 1; const perIp = new Map(); let loop = null;
  function start() { if (!loop) loop = setInterval(tick, DT * 1000); }
  function tick() {
    for (const r of rooms) {
      r.step(); r.tick++;
      if (r.tick % 2 === 0) { const s = JSON.stringify(r.snapshot()); for (const p of r.players.values()) if (p.conn) p.conn.send(s); }
    }
    for (let i = rooms.length - 1; i >= 0; i--) if (!rooms[i].humans().length && rooms[i].state === 'lobby') rooms.splice(i, 1);
    if (!rooms.length) { clearInterval(loop); loop = null; }
  }
  function roomFor() {
    let r = rooms.find((x) => x.hasRoom() && x.humans().length < MAX_CARS);
    if (!r) { r = new Room(nextRoom++); rooms.push(r); }
    start(); return r;
  }
  attach(server, '/ws/play', (conn, req) => {
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    if ((perIp.get(ip) || 0) >= MAX_PER_IP) return conn.close(1008);
    perIp.set(ip, (perIp.get(ip) || 0) + 1);
    let room = null, me = null, msgs = 0;
    const meter = setInterval(() => { msgs = 0; }, 1000);
    conn.on('message', (text) => {
      if (++msgs > 80) return conn.close(1008);
      let m; try { m = JSON.parse(text); } catch (e) { return; }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'join' && !me) {
        const build = P.validate(m.build) || P.DEFAULT;
        room = roomFor(); me = room.addPlayer(m.name, build, conn);
        conn.send(JSON.stringify({ t: 'hello', id: me.id }));
      } else if (m.t === 'in' && me) room.setInput(me, m);
      else if (m.t === 'build' && me) { const b = P.validate(m.build); if (b) me.build = b; } // takes effect next round
    });
    conn.on('close', () => { clearInterval(meter); perIp.set(ip, Math.max(0, (perIp.get(ip) || 1) - 1)); if (room && me) room.removePlayer(me.id); });
  });
  return { rooms };
}
module.exports = { install };
