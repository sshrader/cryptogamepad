'use strict';
// Arena rules and the WebSocket path, no packages needed.
const http = require('http');
const P = require('../game/parts.js');
const { Room } = require('../game/sim.js');
const { install } = require('../game/server.js');
let failed = 0;
const check = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };

(async () => {
  check('default build is legal', !!P.validate(P.DEFAULT));
  check('too many parts is refused', P.validate({ chassis: 'light', parts: ['armor', 'armor', 'armor', 'armor'] }) === null);
  check('unknown part is refused', P.validate({ chassis: 'light', parts: ['laser'] }) === null);
  check('armor is capped at 60%', P.stats({ chassis: 'heavy', parts: Array(7).fill('armor') }).armor === 0.6);

  // a whole round, bots only plus one idle human
  let seed = 7; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const r = new Room(1, rng); const me = r.addPlayer('Me', P.DEFAULT, null);
  let ticks = 0; while (r.state !== 'over' && ticks++ < 30 * 400) r.step();
  const snap = r.snapshot();
  check('a round ends with a result', r.state === 'over' && !!r.result);
  check('no car has a broken position', snap.cars.every((c) => Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.a)));
  check('bots fill the room to six', snap.cars.length === 6);
  check('at most one car is left', snap.cars.filter((c) => c.al).length <= 1);
  check('the idle player does not win', r.result.winner !== me.id);
  for (let i = 0; i < 30 * 7; i++) r.step();
  check('the room returns to the lobby', r.state === 'lobby');

  // rocket and ram damage
  const q = new Room(2, rng); const a = q.addPlayer('A', { chassis: 'medium', parts: ['rocket'] }, null), b = q.addPlayer('B', { chassis: 'medium', parts: [] }, null);
  q.startRound(); const ca = a.car, cb = b.car; for (const p of [...q.players.values()]) if (p.bot) p.car.alive = false;
  ca.x = 0; ca.y = 0; ca.a = 0; ca.vx = ca.vy = 0; cb.x = 200; cb.y = 0; cb.a = 0; cb.vx = cb.vy = 0;
  q.setInput(a, { fire: true }); for (let i = 0; i < 20; i++) q.step();
  check('a rocket hurts the car it hits', cb.hp < cb.s.hp);

  // over a real socket
  const server = http.createServer((req, res) => res.end('ok')); install(server);
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const port = server.address().port;
  const got = await new Promise((ok) => {
    const ws = new WebSocket('ws://127.0.0.1:' + port + '/ws/play'); const seen = { hello: false, snap: null };
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', name: 'Tester', build: P.DEFAULT }));
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'hello') seen.hello = true; if (m.t === 's') { seen.snap = m; ws.send(JSON.stringify({ t: 'in', thr: 1, steer: 0 })); ws.close(); ok(seen); } };
    ws.onerror = () => ok(seen); setTimeout(() => ok(seen), 4000);
  });
  check('the socket says hello', got.hello);
  check('the socket streams snapshots', !!got.snap && got.snap.st === 'lobby' && got.snap.n === 1);
  const bad = await new Promise((ok) => { const ws = new WebSocket('ws://127.0.0.1:' + port + '/elsewhere'); ws.onerror = () => ok(true); ws.onopen = () => ok(false); setTimeout(() => ok(false), 3000); });
  check('other paths are refused', bad);
  server.close(); setTimeout(() => process.exit(failed ? 1 : 0), 100);
})();
