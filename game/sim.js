'use strict';
// The authoritative arena. Everything happens on a flat ground plane (x, y); the browser draws it in 3D.
const P = require('./parts.js');
const DT = 1 / 30, R0 = 900, GRACE = 15, SHRINK = 8, R_MIN = 120, ZONE_DPS = 15;
const LOBBY_SECS = 8, OVER_SECS = 6, MIN_CARS = 6, MAX_CARS = 10;
const ROCKET_SPEED = 640, ROCKET_LIFE = 1.2, ROCKET_DMG = 22, MINE_DMG = 45, MINE_ARM = 1, MINE_LIFE = 30, SAW_DPS = 24;
const BOT_NAMES = ['Rusty', 'Sparks', 'Crusher', 'Gizmo', 'Hubcap', 'Bolt', 'Axle', 'Scrapper', 'Dozer', 'Clunker'];
const BOT_BUILDS = [
  { chassis: 'light', parts: ['rocket', 'boost', 'mine'] },
  { chassis: 'light', parts: ['spike', 'spike', 'boost'] },
  { chassis: 'medium', parts: ['armor', 'spike', 'rocket', 'boost', 'saw'] },
  { chassis: 'medium', parts: ['saw', 'saw', 'armor', 'mine', 'rocket'] },
  { chassis: 'heavy', parts: ['armor', 'armor', 'armor', 'spike', 'spike', 'rocket', 'saw'] },
  { chassis: 'heavy', parts: ['armor', 'saw', 'saw', 'rocket', 'rocket', 'mine', 'boost'] }
];
const clamp = P.clamp;

class Room {
  constructor(id, rng) {
    this.id = id; this.rng = rng || Math.random;
    this.players = new Map(); // id -> { id, name, build, bot, conn, input, car, kills }
    this.state = 'lobby'; this.timer = LOBBY_SECS; this.t = 0; this.tick = 0; this.nextId = 1;
    this.proj = []; this.mines = []; this.events = []; this.result = null;
  }
  humans() { return [...this.players.values()].filter((p) => !p.bot); }
  size() { return this.players.size; }
  hasRoom() { return this.humans().length < MAX_CARS; }

  addPlayer(name, build, conn) {
    const p = { id: this.nextId++, name: String(name || 'Driver').replace(/[^\w .-]/g, '').slice(0, 14) || 'Driver', build, bot: false, conn: conn || null, input: { thr: 0, steer: 0, fire: false, mine: false, boost: false }, car: null, kills: 0 };
    this.players.set(p.id, p);
    return p;
  }
  removePlayer(id) {
    const p = this.players.get(id); if (!p) return;
    if (p.car && p.car.alive) this.kill(p.car, 0);
    this.players.delete(id);
  }
  setInput(p, m) {
    const n = (v) => clamp(+v || 0, -1, 1);
    p.input = { thr: n(m.thr), steer: n(m.steer), fire: !!m.fire, mine: !!m.mine, boost: !!m.boost };
  }

  startRound() {
    for (const p of [...this.players.values()]) if (p.bot) this.players.delete(p.id);
    const humans = this.humans();
    const botsNeeded = Math.max(0, Math.min(MAX_CARS, MIN_CARS) - humans.length);
    for (let i = 0; i < botsNeeded; i++) {
      const id = this.nextId++;
      this.players.set(id, { id, name: BOT_NAMES[(id + i) % BOT_NAMES.length], build: BOT_BUILDS[Math.floor(this.rng() * BOT_BUILDS.length)], bot: true, conn: null, input: { thr: 0, steer: 0, fire: false, mine: false, boost: false }, car: null, kills: 0 });
    }
    const all = [...this.players.values()];
    all.forEach((p, i) => {
      const ang = (i / all.length) * Math.PI * 2, s = P.stats(p.build);
      p.kills = 0;
      p.car = { id: p.id, x: Math.cos(ang) * 650, y: Math.sin(ang) * 650, a: ang + Math.PI, vx: 0, vy: 0, hp: s.hp, s, alive: true, cd: { rocket: 0, mine: 0, boost: 0 }, boostT: 0, last: 0 };
    });
    this.proj = []; this.mines = []; this.events = []; this.result = null;
    this.state = 'run'; this.t = 0;
  }
  alive() { return [...this.players.values()].filter((p) => p.car && p.car.alive); }
  hurt(car, amount, by) {
    if (!car.alive || amount <= 0) return;
    car.hp -= amount * (1 - car.s.armor);
    if (by) car.last = by;
    if (car.hp <= 0) this.kill(car, by || car.last);
  }
  kill(car, by) {
    if (!car.alive) return;
    car.alive = false; car.hp = 0;
    this.events.push(['boom', Math.round(car.x), Math.round(car.y), 1]);
    const k = by && this.players.get(by); if (k && k.id !== car.id) k.kills++;
  }
  radius() { return Math.max(R_MIN, R0 - Math.max(0, this.t - GRACE) * SHRINK); }

  botThink(p) {
    const car = p.car, foes = this.alive().filter((o) => o.id !== p.id);
    const inp = p.input; inp.fire = inp.mine = inp.boost = false;
    if (!foes.length) { inp.thr = 0; inp.steer = 0; return; }
    let tgt = null, best = 1e12;
    for (const o of foes) { const d = (o.car.x - car.x) ** 2 + (o.car.y - car.y) ** 2; if (d < best) { best = d; tgt = o.car; } }
    let tx = tgt.x, ty = tgt.y;
    const dc = Math.hypot(car.x, car.y);
    if (dc > this.radius() - 80) { tx = 0; ty = 0; } // stay inside the ring
    let want = Math.atan2(ty - car.y, tx - car.x) - car.a;
    want = Math.atan2(Math.sin(want), Math.cos(want));
    inp.steer = clamp(want * 2, -1, 1); inp.thr = Math.abs(want) > 1.8 ? -0.4 : 1;
    const dist = Math.sqrt(best);
    if (Math.abs(want) < 0.15 && dist < 520 && car.s.rocket) inp.fire = true;
    if (dist > 450 && car.s.boost && Math.abs(want) < 0.4 && this.rng() < 0.05) inp.boost = true;
    if (car.s.mine && dist < 160 && this.rng() < 0.05) inp.mine = true;
  }

  stepCar(car, inp) {
    const s = car.s, f = [Math.cos(car.a), Math.sin(car.a)], n = [-f[1], f[0]];
    let vf = car.vx * f[0] + car.vy * f[1], vl = car.vx * n[0] + car.vy * n[1];
    car.cd.rocket = Math.max(0, car.cd.rocket - DT); car.cd.mine = Math.max(0, car.cd.mine - DT); car.cd.boost = Math.max(0, car.cd.boost - DT); car.boostT = Math.max(0, car.boostT - DT);
    if (inp.boost && s.boost && car.cd.boost <= 0) { car.boostT = 1 + 0.3 * (s.boost - 1); car.cd.boost = 5; }
    const top = s.speed * (car.boostT > 0 ? 1.7 : 1), acc = top * (car.boostT > 0 ? 4 : 2.2);
    vf += inp.thr * acc * DT;
    if (!inp.thr) vf *= 1 - Math.min(1, 1.2 * DT);
    vf = clamp(vf, -top * 0.5, top);
    vl *= 1 - Math.min(1, 8 * DT);
    car.a += inp.steer * s.turn * DT * clamp(vf / 120, -1, 1);
    const f2 = [Math.cos(car.a), Math.sin(car.a)], n2 = [-f2[1], f2[0]];
    car.vx = f2[0] * vf + n2[0] * vl; car.vy = f2[1] * vf + n2[1] * vl;
    car.x += car.vx * DT; car.y += car.vy * DT;
    if (inp.fire && s.rocket && car.cd.rocket <= 0) {
      car.cd.rocket = 1.3 / Math.sqrt(s.rocket);
      this.proj.push({ x: car.x + f2[0] * (s.radius + 8), y: car.y + f2[1] * (s.radius + 8), vx: f2[0] * ROCKET_SPEED + car.vx * 0.3, vy: f2[1] * ROCKET_SPEED + car.vy * 0.3, life: ROCKET_LIFE, owner: car.id });
    }
    if (inp.mine && s.mine && car.cd.mine <= 0) {
      car.cd.mine = 3 / s.mine;
      this.mines.push({ x: car.x - f2[0] * (s.radius + 12), y: car.y - f2[1] * (s.radius + 12), age: 0, owner: car.id });
    }
  }

  step() {
    this.events = [];
    if (this.state === 'lobby') {
      if (this.humans().length) { this.timer -= DT; if (this.timer <= 0) this.startRound(); } else this.timer = LOBBY_SECS;
      return;
    }
    if (this.state === 'over') { this.timer -= DT; if (this.timer <= 0) { this.state = 'lobby'; this.timer = LOBBY_SECS; for (const p of this.players.values()) p.car = null; } return; }
    this.t += DT;
    const live = this.alive().map((p) => p.car);
    for (const p of this.alive()) { if (p.bot) this.botThink(p); this.stepCar(p.car, p.input); }

    for (const c of live) { // wall and ring
      const d = Math.hypot(c.x, c.y), lim = R0 - c.s.radius;
      if (d > lim) { const nx = c.x / d, ny = c.y / d; c.x = nx * lim; c.y = ny * lim; const vn = c.vx * nx + c.vy * ny; if (vn > 0) { c.vx -= 1.4 * vn * nx; c.vy -= 1.4 * vn * ny; } }
      if (c.alive && d > this.radius()) this.hurt(c, ZONE_DPS * DT, 0);
    }
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) this.collide(live[i], live[j]);

    for (const r of this.proj) {
      r.x += r.vx * DT; r.y += r.vy * DT; r.life -= DT;
      for (const c of live) {
        if (!c.alive || c.id === r.owner || Math.hypot(c.x - r.x, c.y - r.y) > c.s.radius + 6) continue;
        this.hurt(c, ROCKET_DMG, r.owner); c.vx += r.vx * 0.05 / c.s.mass; c.vy += r.vy * 0.05 / c.s.mass;
        this.events.push(['boom', Math.round(r.x), Math.round(r.y), 0]); r.life = 0; break;
      }
      if (Math.hypot(r.x, r.y) > R0) r.life = 0;
    }
    this.proj = this.proj.filter((r) => r.life > 0);
    for (const m of this.mines) {
      m.age += DT;
      if (m.age < MINE_ARM) continue;
      for (const c of live) {
        if (!c.alive || Math.hypot(c.x - m.x, c.y - m.y) > c.s.radius + 10) continue;
        this.hurt(c, MINE_DMG, m.owner); const d = Math.hypot(c.x - m.x, c.y - m.y) || 1; c.vx += (c.x - m.x) / d * 260 / c.s.mass; c.vy += (c.y - m.y) / d * 260 / c.s.mass;
        this.events.push(['boom', Math.round(m.x), Math.round(m.y), 0]); m.age = 1e9; break;
      }
    }
    this.mines = this.mines.filter((m) => m.age < MINE_LIFE);

    const left = this.alive();
    if (left.length <= 1) {
      const w = left[0] || null;
      this.result = { winner: w ? w.id : 0, name: w ? w.name : '', kills: Object.fromEntries([...this.players.values()].map((p) => [p.id, p.kills])) };
      this.state = 'over'; this.timer = OVER_SECS;
    }
  }

  collide(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = a.s.radius + b.s.radius;
    if (!a.alive || !b.alive || d >= min || d < 1e-3) return;
    const nx = dx / d, ny = dy / d, ma = a.s.mass, mb = b.s.mass, over = min - d;
    a.x -= nx * over * mb / (ma + mb); a.y -= ny * over * mb / (ma + mb); b.x += nx * over * ma / (ma + mb); b.y += ny * over * ma / (ma + mb);
    const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (closing > 0) {
      const j = 1.5 * closing / (1 / ma + 1 / mb);
      a.vx -= j / ma * nx; a.vy -= j / ma * ny; b.vx += j / mb * nx; b.vy += j / mb * ny;
      if (closing > 40) {
        const base = closing * 0.045 * 2;
        let da = base * (mb / (ma + mb)), db = base * (ma / (ma + mb));
        if (a.s.spike && Math.cos(a.a) * nx + Math.sin(a.a) * ny > 0.8) db += closing * 0.07 * a.s.spike;
        if (b.s.spike && Math.cos(b.a) * -nx + Math.sin(b.a) * -ny > 0.8) da += closing * 0.07 * b.s.spike;
        this.hurt(b, db, a.id); this.hurt(a, da, b.id);
        this.events.push(['hit', Math.round((a.x + b.x) / 2), Math.round((a.y + b.y) / 2), 0]);
      }
    }
    if (a.s.saw) this.hurt(b, a.s.saw * SAW_DPS * DT, a.id);
    if (b.s.saw) this.hurt(a, b.s.saw * SAW_DPS * DT, b.id);
  }

  snapshot() {
    const r1 = (v) => Math.round(v * 10) / 10;
    return {
      t: 's', k: this.tick, st: this.state, tm: Math.max(0, Math.round(this.timer * 10) / 10), clock: Math.round(this.t), ring: Math.round(this.radius()), r0: R0,
      cars: [...this.players.values()].filter((p) => p.car).map((p) => ({ id: p.id, n: p.name, bot: p.bot ? 1 : 0, x: r1(p.car.x), y: r1(p.car.y), a: Math.round(p.car.a * 100) / 100, hp: Math.ceil(p.car.hp), mh: p.car.s.hp, al: p.car.alive ? 1 : 0, k: p.kills, bo: p.car.boostT > 0 ? 1 : 0, b: p.build })),
      pr: this.proj.map((r) => [Math.round(r.x), Math.round(r.y), Math.round(Math.atan2(r.vy, r.vx) * 100) / 100]),
      mn: this.mines.map((m) => [Math.round(m.x), Math.round(m.y), m.age >= MINE_ARM ? 1 : 0]),
      ev: this.events, res: this.state === 'over' ? this.result : null, n: this.humans().length
    };
  }
}
module.exports = { Room, DT, R0, MAX_CARS };
