import * as THREE from 'three';
const P = window.SKParts, $ = (id) => document.getElementById(id);
const store = { get(k, d) { try { const v = localStorage.getItem('sk-' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('sk-' + k, JSON.stringify(v)); } catch (e) {} } };
let build = P.validate(store.get('build')) || { chassis: P.DEFAULT.chassis, parts: P.DEFAULT.parts.slice() };
let scrap = +store.get('scrap', 0) || 0;
$('name').value = store.get('name', '') || '';
const PART_COLOR = { armor: 0x8a8f99, spike: 0xd9d9d9, saw: 0xc0c0c8, rocket: 0xc0392b, mine: 0x2d2d33, boost: 0x2e86de };
const CAR_COLORS = [0xe74c3c, 0x3498db, 0x2ecc71, 0xf1c40f, 0x9b59b6, 0xe67e22, 0x1abc9c, 0xec407a, 0x95a5a6, 0x8d6e63];

/* ---------- scene ---------- */
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x15151a); scene.fog = new THREE.Fog(0x15151a, 500, 1800);
const camera = new THREE.PerspectiveCamera(60, 1, 1, 4000);
scene.add(new THREE.HemisphereLight(0xffffff, 0x333344, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 1.1); sun.position.set(300, 600, 200); scene.add(sun);
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const arena = new THREE.Group(); scene.add(arena);
const R0 = 900;
const floor = new THREE.Mesh(new THREE.CircleGeometry(R0, 64), new THREE.MeshStandardMaterial({ color: 0x2a2a31, roughness: 1 })); floor.rotation.x = -Math.PI / 2; arena.add(floor);
for (let r = 150; r < R0; r += 150) { const g = new THREE.Mesh(new THREE.RingGeometry(r - 1, r + 1, 64), new THREE.MeshBasicMaterial({ color: 0x3c3c45 })); g.rotation.x = -Math.PI / 2; g.position.y = 0.2; arena.add(g); }
const wall = new THREE.Mesh(new THREE.CylinderGeometry(R0 + 6, R0 + 6, 40, 64, 1, true), new THREE.MeshStandardMaterial({ color: 0x6b4a2b, side: THREE.DoubleSide })); wall.position.y = 20; arena.add(wall);
let zone = null, zoneR = -1;
function setZone(r) {
  if (r === zoneR) return; zoneR = r;
  if (zone) { arena.remove(zone); zone.geometry.dispose(); }
  if (r >= R0 - 1) { zone = null; return; }
  zone = new THREE.Mesh(new THREE.RingGeometry(r, R0, 96), new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.28, side: THREE.DoubleSide }));
  zone.rotation.x = -Math.PI / 2; zone.position.y = 0.4; arena.add(zone);
}

/* ---------- car models: the build decides what you see ---------- */
const box = (w, h, d, c) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.2 }));
const cyl = (r, h, c, seg) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg || 16), new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.4 }));
function buildCar(b, color) {
  const C = P.CHASSIS[b.chassis], r = C.radius, g = new THREE.Group(), spin = [];
  const L = r * 2.2, W = r * 1.45, H = r * 0.6;
  const body = box(L, H, W, color); body.position.y = r * 0.55; g.add(body);
  const cab = box(L * 0.42, H * 0.8, W * 0.8, 0x222228); cab.position.set(-L * 0.08, r * 0.55 + H * 0.7, 0); g.add(cab);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const w = cyl(r * 0.42, r * 0.3, 0x111111, 14); w.rotation.x = Math.PI / 2; w.position.set(sx * L * 0.33, r * 0.42, sz * (W / 2 + 1)); g.add(w); }
  const n = (k) => b.parts.filter((p) => p === k).length;
  let ai = 0, si = 0, ri = 0;
  b.parts.forEach((p) => {
    if (p === 'armor') { const side = ai % 2 ? 1 : -1, k = Math.floor(ai / 2); ai++; const m = box(L * 0.5, H * 1.1, 3, PART_COLOR.armor); m.position.set(L * (0.2 - k * 0.3), r * 0.6, side * (W / 2 + 2)); g.add(m); }
    else if (p === 'spike') { const k = ri === 0 ? 0 : (ri % 2 ? 1 : -1) * Math.ceil(ri / 2); ri++; const m = new THREE.Mesh(new THREE.ConeGeometry(r * 0.2, r * 0.9, 10), new THREE.MeshStandardMaterial({ color: PART_COLOR.spike, metalness: 0.7, roughness: 0.3 })); m.rotation.z = -Math.PI / 2; m.position.set(L / 2 + r * 0.4, r * 0.55, k * r * 0.35); g.add(m); }
    else if (p === 'saw') { const side = si % 2 ? 1 : -1; si++; const m = cyl(r * 0.55, 2.5, PART_COLOR.saw, 18); m.rotation.x = Math.PI / 2; m.position.set(L * 0.05, r * 0.45, side * (W / 2 + r * 0.45)); g.add(m); spin.push(m); }
    else if (p === 'rocket') { const m = cyl(r * 0.2, r * 0.9, PART_COLOR.rocket, 10); m.rotation.z = Math.PI / 2; m.position.set(L * 0.1, r * 1.35, (n('rocket') > 1 && g.userData.rk ? 1 : -1) * r * 0.3); g.userData.rk = 1; g.add(m); }
    else if (p === 'mine') { const m = box(r * 0.7, r * 0.3, W * 0.6, PART_COLOR.mine); m.position.set(-L / 2 - r * 0.2, r * 0.5, 0); g.add(m); }
    else if (p === 'boost') { const m = cyl(r * 0.22, r * 0.8, PART_COLOR.boost, 10); m.rotation.z = Math.PI / 2; m.position.set(-L / 2 - r * 0.3, r * 0.85, (g.userData.bt ? 1 : -1) * r * 0.35); g.userData.bt = 1; g.add(m); }
  });
  g.userData.spin = spin; return g;
}

/* ---------- garage ---------- */
let preview = null;
function showPreview() { if (preview) scene.remove(preview); preview = buildCar(build, 0xe74c3c); scene.add(preview); }
function renderGarage() {
  const ch = $('chassis'); ch.innerHTML = '';
  for (const k of Object.keys(P.CHASSIS)) { const C = P.CHASSIS[k], b = document.createElement('button'); b.className = 'card' + (build.chassis === k ? ' on' : ''); b.innerHTML = '<b>' + C.name + '</b><small>' + C.desc + '</small>'; b.onclick = () => { build.chassis = k; build.parts = build.parts.slice(0, C.slots); save(); }; ch.appendChild(b); }
  const C = P.CHASSIS[build.chassis]; $('slotinfo').textContent = '(' + build.parts.length + '/' + C.slots + ' slots)';
  const sl = $('slots'); sl.innerHTML = '';
  for (let i = 0; i < C.slots; i++) { const p = build.parts[i], b = document.createElement('button'); b.className = 'slot' + (p ? '' : ' empty'); b.textContent = p ? P.PARTS[p].name.split(' ')[0] : '+'; b.title = p ? 'Remove' : 'Empty slot'; if (p) b.onclick = () => { build.parts.splice(i, 1); save(); }; sl.appendChild(b); }
  const pal = $('palette'); pal.innerHTML = '';
  for (const k of Object.keys(P.PARTS)) { const b = document.createElement('button'); b.className = 'card'; b.innerHTML = '<b>' + P.PARTS[k].name + '</b><small>' + P.PARTS[k].desc + '</small>'; b.disabled = build.parts.length >= C.slots; b.onclick = () => { if (build.parts.length < C.slots) { build.parts.push(k); save(); } }; pal.appendChild(b); }
  const s = P.stats(build), row = (a, v) => '<div class="stat"><span>' + a + '</span><span>' + v + '</span></div>';
  $('stats').innerHTML = row('Health', s.hp) + row('Top speed', Math.round(s.speed)) + row('Weight', s.mass.toFixed(1)) + row('Damage taken', Math.round((1 - s.armor) * 100) + '%') + row('Ram power', s.spike ? '+' + Math.round(s.spike * 70) + '%' : '-') + row('Saw damage', s.saw ? Math.round(s.saw * 24) + '/s' : '-') + row('Rockets', s.rocket ? s.rocket + ' pod' + (s.rocket > 1 ? 's' : '') : '-') + row('Mines', s.mine || '-') + row('Nitro', s.boost || '-');
  $('scrap').textContent = scrap; showPreview();
}
function save() { store.set('build', build); renderGarage(); }

/* ---------- networking and play ---------- */
let ws = null, myId = 0, snap = null, mode = 'garage', overHandled = false;
const cars = new Map(), tags = new Map(), projMeshes = [], mineMeshes = [], booms = [];
const keys = {};
let sent = '', lastSend = 0;
function connect() {
  const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
  ws = new WebSocket(proto + location.host + '/ws/play');
  ws.onopen = () => ws.send(JSON.stringify({ t: 'join', name: $('name').value.trim() || 'Driver', build }));
  ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } if (m.t === 'hello') myId = m.id; else if (m.t === 's') onSnap(m); };
  ws.onclose = () => { if (mode === 'play') { mode = 'garage'; show('garage'); $('substatus').textContent = 'Disconnected.'; } };
}
function show(m) {
  mode = m; const play = m === 'play';
  $('garage').classList.toggle('hidden', play); for (const id of ['hud', 'me', 'board', 'help']) $(id).classList.toggle('hidden', !play);
  arena.visible = play; if (preview) preview.visible = !play;
  if (!play) { clearWorld(); renderGarage(); }
}
function clearWorld() { for (const [, c] of cars) scene.remove(c.g); cars.clear(); for (const [, t] of tags) t.remove(); tags.clear(); for (const m of projMeshes.concat(mineMeshes)) scene.remove(m); projMeshes.length = mineMeshes.length = 0; snap = null; }
$('enter').onclick = () => { store.set('name', $('name').value.trim()); show('play'); connect(); };
$('back').onclick = () => { if (ws) ws.close(); ws = null; show('garage'); };

function onSnap(s) {
  snap = s;
  for (const c of s.cars) {
    let o = cars.get(c.id);
    if (!o) { const g = buildCar(c.b, CAR_COLORS[c.id % CAR_COLORS.length]); g.position.set(c.x, 0, c.y); g.rotation.y = -c.a; scene.add(g); o = { g, a: c.a }; cars.set(c.id, o);
      const t = document.createElement('div'); t.className = 'tag'; t.innerHTML = '<span></span><i><u></u></i>'; $('tags').appendChild(t); tags.set(c.id, t); }
    o.d = c;
  }
  for (const [id, o] of cars) if (!s.cars.some((c) => c.id === id)) { scene.remove(o.g); cars.delete(id); tags.get(id).remove(); tags.delete(id); }
  for (const e of s.ev) { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: e[0] === 'hit' ? 0xffe28a : 0xff7a2e, transparent: true, opacity: 0.9 })); m.position.set(e[1], 14, e[2]); m.userData = { age: 0, big: e[3] ? 70 : 28 }; scene.add(m); booms.push(m); }
  setZone(s.ring);
  hud(s);
}
function hud(s) {
  const me = s.cars.find((c) => c.id === myId), aliveN = s.cars.filter((c) => c.al).length;
  $('status').textContent = s.st === 'lobby' ? 'Next round in ' + Math.ceil(s.tm) : s.st === 'over' ? (s.res && s.res.winner ? s.res.name + ' wins!' : 'Draw') : aliveN + ' left';
  $('substatus').textContent = s.st === 'run' ? (me && me.al ? 'Stay inside the ring' : 'You are out. Watching...') : s.st === 'lobby' ? 'Bots fill empty seats' : 'Scrap awarded';
  if (me) { $('myname').textContent = me.n; $('myhp').textContent = me.hp + ' / ' + me.mh; const b = $('mybar'); b.style.width = Math.max(0, me.hp / me.mh * 100) + '%'; b.style.background = me.hp / me.mh > 0.5 ? '#4cd964' : me.hp / me.mh > 0.25 ? '#ffcc00' : '#ff3b30'; }
  $('board').innerHTML = '<b>Drivers</b>' + s.cars.slice().sort((a, b) => b.k - a.k || b.al - a.al).map((c) => '<div class="stat"><span>' + (c.al ? '' : '✖ ') + esc(c.n) + (c.id === myId ? ' (you)' : '') + '</span><span>' + c.k + '</span></div>').join('');
  if (s.st === 'over' && !overHandled && s.res) { overHandled = true; const k = s.res.kills[myId] || 0, win = s.res.winner === myId; if (me) { scrap += 10 + k * 15 + (win ? 50 : 0); store.set('scrap', scrap); } }
  if (s.st !== 'over') overHandled = false;
}
const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

/* ---------- input ---------- */
const MAP = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', Space: 'f', KeyE: 'm', ShiftLeft: 'b', ShiftRight: 'b' };
addEventListener('keydown', (e) => { if (mode !== 'play' || e.target.tagName === 'INPUT') return; const k = MAP[e.code]; if (k) { keys[k] = true; e.preventDefault(); } });
addEventListener('keyup', (e) => { const k = MAP[e.code]; if (k) keys[k] = false; });
function sendInput(now) {
  if (!ws || ws.readyState !== 1 || mode !== 'play') return;
  const m = { t: 'in', thr: (keys.u ? 1 : 0) - (keys.d ? 1 : 0), steer: (keys.r ? 1 : 0) - (keys.l ? 1 : 0), fire: !!keys.f, mine: !!keys.m, boost: !!keys.b };
  const j = JSON.stringify(m);
  if (j !== sent || now - lastSend > 150) { ws.send(j); sent = j; lastSend = now; }
}

/* ---------- frame loop ---------- */
const clock = new THREE.Clock(), camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), v = new THREE.Vector3();
function angLerp(a, b, t) { const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + d * t; }
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta());
  if (mode === 'garage') {
    if (preview) { preview.rotation.y += dt * 0.6; for (const s of preview.userData.spin) s.rotation.y += dt * 20; }
    camera.position.set(0, 70, 150); camera.lookAt(0, 20, 0);
  } else {
    sendInput(now);
    const k = 1 - Math.pow(0.0005, dt);
    for (const [, o] of cars) {
      const c = o.d; if (!c) continue;
      o.g.position.x += (c.x - o.g.position.x) * k; o.g.position.z += (c.y - o.g.position.z) * k; o.a = angLerp(o.a, c.a, k); o.g.rotation.y = -o.a;
      o.g.visible = !!c.al; for (const s of o.g.userData.spin) s.rotation.y += dt * 25;
    }
    if (snap) {
      const mine = cars.get(myId), tgt = mine && mine.d && mine.d.al ? mine : [...cars.values()].find((o) => o.d && o.d.al && !o.d.bot) || [...cars.values()].find((o) => o.d && o.d.al);
      if (tgt) {
        const fx = Math.cos(tgt.a), fz = Math.sin(tgt.a), p = tgt.g.position;
        v.set(p.x - fx * 150, 85, p.z - fz * 150); camPos.lerp(v, 1 - Math.pow(0.002, dt)); camera.position.copy(camPos);
        v.set(p.x + fx * 70, 10, p.z + fz * 70); camLook.lerp(v, 1 - Math.pow(0.002, dt)); camera.lookAt(camLook);
      }
      while (projMeshes.length < snap.pr.length) { const m = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 18, 8), new THREE.MeshBasicMaterial({ color: 0xffd23f })); m.rotation.z = Math.PI / 2; const w = new THREE.Group(); w.add(m); scene.add(w); projMeshes.push(w); }
      projMeshes.forEach((w, i) => { const r = snap.pr[i]; w.visible = !!r; if (r) { w.position.set(r[0], 16, r[1]); w.rotation.y = -r[2]; } });
      while (mineMeshes.length < snap.mn.length) { const m = cyl(9, 4, 0x555555, 12); scene.add(m); mineMeshes.push(m); }
      mineMeshes.forEach((m, i) => { const r = snap.mn[i]; m.visible = !!r; if (r) { m.position.set(r[0], 3, r[1]); m.material.color.setHex(r[2] ? (Math.floor(now / 250) % 2 ? 0xff3b30 : 0x550000) : 0x555555); } });
    }
    for (let i = booms.length - 1; i >= 0; i--) { const m = booms[i], u = m.userData; u.age += dt; const t = u.age / 0.45; m.scale.setScalar(1 + t * u.big); m.material.opacity = Math.max(0, 0.9 - t); if (t >= 1) { scene.remove(m); booms.splice(i, 1); } }
    for (const [id, o] of cars) { // name tags
      const t = tags.get(id), c = o.d; if (!t || !c) continue;
      v.set(o.g.position.x, 55, o.g.position.z).project(camera);
      const on = c.al && v.z < 1; t.style.display = on ? '' : 'none';
      if (on) { t.style.left = (v.x * 0.5 + 0.5) * innerWidth + 'px'; t.style.top = (-v.y * 0.5 + 0.5) * innerHeight + 'px'; t.firstChild.textContent = c.n; t.querySelector('u').style.width = Math.max(0, c.hp / c.mh * 100) + '%'; }
    }
  }
  renderer.render(scene, camera);
}
show('garage'); requestAnimationFrame(frame);
