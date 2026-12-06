// Scrap Kings parts and builds. Shared by the server (which checks every build) and the browser (garage and drawing).
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.SKParts = make(); })(this, function () {
  const CHASSIS = {
    light:  { name: 'Buggy',  hp: 80,  mass: 1.0, speed: 330, turn: 3.0, slots: 3, radius: 18, desc: 'Fast and fragile' },
    medium: { name: 'Muscle', hp: 140, mass: 1.7, speed: 270, turn: 2.5, slots: 5, radius: 22, desc: 'Balanced brawler' },
    heavy:  { name: 'Tank',   hp: 230, mass: 2.6, speed: 210, turn: 2.0, slots: 7, radius: 27, desc: 'Slow and brutal' }
  };
  const PARTS = {
    armor:  { name: 'Armor plate',  mass: 0.45, desc: 'Takes 12% less damage each (max 60%)' },
    spike:  { name: 'Ram spike',    mass: 0.30, desc: 'Head-on rams hurt much more' },
    saw:    { name: 'Saw blade',    mass: 0.50, desc: 'Shreds anything touching you' },
    rocket: { name: 'Rocket pod',   mass: 0.40, desc: 'Fires rockets forward (Space)' },
    mine:   { name: 'Mine layer',   mass: 0.30, desc: 'Drops a mine behind you (E)' },
    boost:  { name: 'Nitro',        mass: 0.20, desc: 'Short speed burst (Shift)' }
  };
  const DEFAULT = { chassis: 'medium', parts: ['armor', 'spike', 'rocket', 'boost'] };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // Returns a clean build, or null if it is not a legal one.
  function validate(b) {
    if (!b || typeof b !== 'object' || !CHASSIS[b.chassis] || !Array.isArray(b.parts)) return null;
    if (b.parts.length > CHASSIS[b.chassis].slots) return null;
    if (!b.parts.every((p) => typeof p === 'string' && PARTS[p])) return null;
    return { chassis: b.chassis, parts: b.parts.slice() };
  }
  function stats(b) {
    const c = CHASSIS[b.chassis], n = (k) => b.parts.filter((p) => p === k).length;
    const extra = b.parts.reduce((s, p) => s + PARTS[p].mass, 0), mass = c.mass + extra;
    const armorN = n('armor');
    return {
      hp: c.hp, mass, radius: c.radius, turn: c.turn,
      speed: c.speed * (1 - Math.min(0.45, extra * 0.07)),
      armor: Math.min(0.6, armorN * 0.12), spike: n('spike'), saw: n('saw'),
      rocket: n('rocket'), mine: n('mine'), boost: n('boost')
    };
  }
  return { CHASSIS, PARTS, DEFAULT, validate, stats, clamp };
});
