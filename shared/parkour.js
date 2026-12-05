// 🏃 PARKOUR: rules shared by the server (parkour-server.js) and the client (public/parkour.js). Design: PARKOUR-DESIGN.md.
// Node: const PKR = require('./shared/parkour.js').  Browser: loaded by index.html as a plain script -> global PKR.
//
// Courses are generated from a seed (the same on server and client), so the server can check a run without seeing it.
// Coordinates: x right, y forward (you start facing -y), z up, in metres. A box is [x0, y0, z0, x1, y1, z1] (axis aligned).
// Course: { P: boxes, coins: [[x, y, z]], gems: [[x, y, z]], cps: [[x, y, z]], anchors: [[x, y, z]], start, fin, est, minZ, segZ, theme }
//   box: { b, k, mv?, ph?, cv?, th }   k: s solid · c crumbles · i ice · b bounce pad · v conveyor (cv: [vx, vy]) · p phase (ph: [period, on, offset])
//                                       x hazard (kills) · g glass (breaks when you dash into it)   mv: [dx, dy, dz, period s, phase]
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PKR = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // ---------------- movement (base numbers; shop upgrades scale them) ----------------
  const PHYS = {
    R: 0.3, H: 1.7, EYE: 1.55, STEP: 0.45, G: 26, JUMP: 9.2, DJUMP: 8.4, WJUMP: 9.0, WPUSH: 6.5, RUN: 8, SPRINT: 10.5,
    ACC: 70, ICE_ACC: 9, AIR_ACC: 22, DASH_V: 19, DASH_T: 0.17, DASH_CD: 1.0, GLIDE_VZ: -2.0, GLIDE_V: 10.5, SLIDE_VZ: -3,
    GRAP_RANGE: 20, GRAP_V: 21, GRAP_T: 1.3, BOUNCE: 17.5, COYOTE: 0.12, BUFFER: 0.12, MAXFALL: -32, PICK: 0.9,
  };
  const MOVES = {
    dj:      { name: 'Double Jump', icon: '🦘', from: '1-4', key: 'Space in the air',   desc: 'Jump again in mid-air.' },
    wj:      { name: 'Wall Jump',   icon: '🧱', from: '1-8', key: 'Space on a wall',    desc: 'Kick off walls; slide down them slowly. Refills your double jump.' },
    dash:    { name: 'Dash',        icon: '💨', from: '2-8', key: 'F or left click',    desc: 'A quick burst where you look, once per jump. Smashes 🧊 glass walls.' },
    glide:   { name: 'Glide',       icon: '🪂', from: '3-8', key: 'double jump, then hold Space', desc: 'After your double jump, keep holding Space to glide far.' },
    grapple: { name: 'Grapple',     icon: '🪝', from: '4-8', key: 'E or right click',   desc: 'Zip up to a glowing anchor you look at.' },
  };
  const MOVE_IDS = Object.keys(MOVES);

  // ---------------- worlds + levels ----------------
  const WORLDS = [
    { id: 'roof',  name: 'Rooftop Run',    icon: '🏙️', gk: 1,   desc: 'City rooftops: gaps, ledges and crumbling cornices.',
      look: { sky: '#8ec5ff', fog: '#b9dcff', top: '#e5e7eb', side: '#64748b', acc: '#f97316', ground: '#475569' },
      names: ['First Steps', 'Gap Hopper', 'Skyline Stairs', 'Ledge Dancer', 'Double Up', 'Antenna Alley', 'Crumbling Cornice', 'Rooftop Gauntlet'] },
    { id: 'rust',  name: 'Rust Works',     icon: '🏭', gk: 1,   desc: 'A factory in the clouds: conveyors, pistons and wall-jump shafts.',
      look: { sky: '#d6a77a', fog: '#c89a73', top: '#a8a29e', side: '#78350f', acc: '#facc15', ground: '#44403c' },
      names: ['Factory Floor', 'Conveyor Chaos', 'Wall Kicker', 'Piston Push', 'Smokestack Shaft', 'Grinder Lane', 'Rivet Ridge', 'Foundry Gauntlet'] },
    { id: 'frost', name: 'Frostpeak',      icon: '❄️', gk: 1,   desc: 'Icy peaks: slippery ice and glass walls only a dash can break.',
      look: { sky: '#cfe8ff', fog: '#e8f4ff', top: '#f8fafc', side: '#7dd3fc', acc: '#38bdf8', ground: '#e2e8f0' },
      names: ['Slippery Start', 'Glass Breaker', 'Icicle Run', 'Frozen Falls', 'Avalanche Dash', 'Shatter Steps', 'Blizzard Bridge', 'Summit Gauntlet'] },
    { id: 'ember', name: 'Ember Spires',   icon: '🌋', gk: 1,   desc: 'Spires over a lava sea: fire jets, bounce pads and wide gorges to glide.',
      look: { sky: '#3b1a14', fog: '#4a1d12', top: '#57534e', side: '#292524', acc: '#f97316', ground: '#ff5a1a' },
      names: ['Hot Feet', 'Flame Jets', 'Glider Gorge', 'Magma Hop', 'Bounce Caldera', 'Ashen Updraft', 'Firewall', 'Inferno Gauntlet'] },
    { id: 'rift',  name: 'Starlight Rift', icon: '🌌', gk: 0.8, desc: 'Floating rocks in space: low gravity, phase blocks and grapple anchors.',
      look: { sky: '#0b1026', fog: '#141a3a', top: '#c4b5fd', side: '#4c1d95', acc: '#22d3ee', ground: '#1e1b4b' },
      names: ['Zero Point', 'Hook Shot', 'Phase Shift', 'Orbit Hop', 'Comet Trail', 'Void Swing', 'Nebula Climb', 'Rift Gauntlet'] },
  ];
  const PER_WORLD = 8;
  const LEVELS = [];
  WORLDS.forEach((W, w) => W.names.forEach((name, i) => LEVELS.push({ id: `${w + 1}-${i + 1}`, w, i, name, segs: i === 7 ? 13 + w : 6 + Math.floor(i * 0.8) + w })));
  const LEVEL_IDS = LEVELS.map((L) => L.id), levelById = (id) => LEVELS.find((L) => L.id === id) || null;
  const TRIALS = WORLDS.map((W, w) => ({ id: 't' + (w + 1), w, name: ['Rooftop Marathon', 'Rust Rally', 'Frostpeak Descent', 'Ember Rush', 'Rift Odyssey'][w], segs: 20 + w * 2 }));
  const TRIAL_IDS = TRIALS.map((T) => T.id), trialById = (id) => TRIALS.find((T) => T.id === id) || null;
  const MEDALS = [{ id: 'b', name: 'Bronze', icon: '🥉', k: 1.9 }, { id: 's', name: 'Silver', icon: '🥈', k: 1.4 }, { id: 'g', name: 'Gold', icon: '🥇', k: 1.1 }];

  // ---------------- progress (p.pkr) ----------------
  const newPkr = () => ({ coins: 0, earned: 0, lv: {}, gems: {}, up: {}, tr: {}, end: 0, endRuns: 0, stars: 0, med: 0, st: {}, seen: 0 });
  const beaten = (pr, id) => !!(pr && pr.lv && pr.lv[id] && pr.lv[id].t);
  /* the moves you have: each comes from beating one level */
  const moves = (pr) => { const o = {}; for (const id of MOVE_IDS) o[id] = beaten(pr, MOVES[id].from); return o; };
  /* the moves a world's courses may use (what you are sure to have when you get there) */
  const movesFor = (w, i = 99) => ({ dj: w > 0 || i >= 4, wj: w >= 1, dash: w >= 2, glide: w >= 3, grapple: w >= 4 });
  const levelOpen = (pr, L) => (L.i === 0 ? L.w === 0 || beaten(pr, `${L.w}-${PER_WORLD}`) : beaten(pr, `${L.w + 1}-${L.i}`));
  const worldOpen = (pr, w) => w === 0 || beaten(pr, `${w}-${PER_WORLD}`);
  const trialOpen = (pr, T) => beaten(pr, `${T.w + 1}-${PER_WORLD}`);
  const endlessOpen = (pr) => beaten(pr, '1-3');
  const starsOf = (pr, id) => { const r = pr && pr.lv && pr.lv[id]; return r ? (r.t ? 1 : 0) + (r.s2 ? 1 : 0) + (r.s3 ? 1 : 0) : 0; };
  const starCount = (pr) => LEVEL_IDS.reduce((a, id) => a + starsOf(pr, id), 0);
  const medalOf = (T, ms) => { if (!ms) return 0; const est = trialCourse(T).est * 1000; let m = 0; MEDALS.forEach((M, i) => { if (ms <= est * M.k) m = i + 1; }); return m; };   /* 0 none · 1 bronze · 2 silver · 3 gold */
  const medalTiers = (pr) => TRIALS.reduce((a, T) => a + medalOf(T, pr && pr.tr && pr.tr[T.id]), 0);
  /* 🏙️ Runner Mastery: +0.5% tower sales per star, +0.4% per medal tier, Endless height on a log curve */
  const towerMult = (pr) => 1 + 0.005 * ((pr && pr.stars) || 0) + 0.004 * ((pr && pr.med) || 0) + 0.15 * Math.log10(1 + ((pr && pr.end) || 0) / 50);

  // ---------------- 🛒 shop ----------------
  const UPGRADES = {
    speed:  { name: 'Sprint Shoes', icon: '👟', max: 10, base: 60,  grow: 1.5,  per: 0.03, desc: (l) => `+3% run speed per level (now +${l * 3}%)` },
    jump:   { name: 'Spring Soles', icon: '🦵', max: 8,  base: 80,  grow: 1.55, per: 0.02, desc: (l) => `+2% jump power per level (now +${l * 2}%)` },
    air:    { name: 'Air Control',  icon: '🌀', max: 5,  base: 90,  grow: 1.6,  per: 0.1,  desc: (l) => `+10% steering in the air per level (now +${l * 10}%)` },
    magnet: { name: 'Coin Magnet',  icon: '🧲', max: 6,  base: 70,  grow: 1.55, per: 0.35, desc: (l) => `Grab coins from +0.35 m further per level (now +${(l * 0.35).toFixed(2)} m)` },
    dashcd: { name: 'Quick Dash',   icon: '💨', max: 6,  base: 150, grow: 1.6,  per: 0.08, need: 'dash',    desc: (l) => `-8% dash cooldown per level (now -${l * 8}%)` },
    glide:  { name: 'Wing Suit',    icon: '🪂', max: 5,  base: 200, grow: 1.6,  per: 0.12, need: 'glide',   desc: (l) => `Glide falls 12% slower per level (now -${l * 12}%)` },
    line:   { name: 'Long Line',    icon: '🪝', max: 4,  base: 260, grow: 1.7,  per: 0.12, need: 'grapple', desc: (l) => `+12% grapple range per level (now +${l * 12}%)` },
    heart:  { name: 'Extra Heart',  icon: '❤️', max: 3,  base: 500, grow: 3,    per: 1,    desc: (l) => `+1 heart in the Endless Spire per level (now ${3 + l} hearts)` },
  };
  const UP_IDS = Object.keys(UPGRADES), upLv = (pr, id) => (pr && pr.up && pr.up[id]) || 0;
  const upCost = (id, l) => Math.round(UPGRADES[id].base * Math.pow(UPGRADES[id].grow, l));
  /* the movement numbers with your upgrades */
  function physFor(pr, w = 0) {
    const u = (id) => upLv(pr, id) * UPGRADES[id].per, W = WORLDS[w] || WORLDS[0];
    return { ...PHYS, G: PHYS.G * W.gk, RUN: PHYS.RUN * (1 + u('speed')), SPRINT: PHYS.SPRINT * (1 + u('speed')), GLIDE_V: PHYS.GLIDE_V * (1 + u('speed') * 0.5),
      JUMP: PHYS.JUMP * (1 + u('jump')), DJUMP: PHYS.DJUMP * (1 + u('jump')), AIR_ACC: PHYS.AIR_ACC * (1 + u('air')), PICK: PHYS.PICK + u('magnet'),
      DASH_CD: PHYS.DASH_CD * (1 - u('dashcd')), GLIDE_VZ: PHYS.GLIDE_VZ * (1 - u('glide')), GRAP_RANGE: PHYS.GRAP_RANGE * (1 + u('line')), hearts: 3 + upLv(pr, 'heart') };
  }
  /* 🎽 parkour cosmetics: defined in shared/game.js (COS entries with pk: cost, pkStars: stars needed), sold here */

  // ---------------- rewards ----------------
  const REWARD = {
    finish: (w) => 5 + 3 * w, first: (w) => 25 * (w + 1), star: (w) => 20 * (w + 1),
    trial: (w) => 20 * (w + 1), medal: (w, m) => [0, 50, 100, 200][m] * (w + 1),
    endless: (h) => Math.floor(h / 5), endBest: (h0, h1) => Math.max(0, Math.floor(h1 / 10) - Math.floor(h0 / 10)) * 15,
  };

  // ---------------- the course generator ----------------
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const DIR = [[0, -1], [1, 0], null, [-1, 0]];   /* heading: 0 forward (-y), 1 right (+x), 3 left (-x); never backwards */

  function builder(seed, th, x0 = 0, y0 = 0, z0 = 0, h0 = 0) {
    const C = { P: [], coins: [], gems: [], cps: [], anchors: [], start: null, fin: null, est: 0, minZ: z0, maxZ: z0, segZ: [], segAt: [], th };
    let x = x0, y = y0, z = z0, h = h0;
    const rnd = mulberry(seed), R = (a, b) => a + rnd() * (b - a), pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    const W = (u, v) => { const f = DIR[h], r = [-f[1], f[0]]; return [x + f[0] * u + r[0] * v, y + f[1] * u + r[1] * v]; };
    /* a box in the cursor's frame: u along the heading, v to the right, z relative to the cursor */
    const box = (u0, u1, v0, v1, z0, z1, k = 's', o = {}) => {
      const a = W(u0, v0), b = W(u1, v1), B = { b: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), z + z0, Math.max(a[0], b[0]), Math.max(a[1], b[1]), z + z1], k, th: C.th, ...o };
      if (o.mvl) { const f = DIR[h], r = [-f[1], f[0]], [du, dv, dz, per, ph] = o.mvl; B.mv = [f[0] * du + r[0] * dv, f[1] * du + r[1] * dv, dz, per, ph]; delete B.mvl; }
      if (o.cvl) { const f = DIR[h], r = [-f[1], f[0]], [cu, cvv] = o.cvl; B.cv = [f[0] * cu + r[0] * cvv, f[1] * cu + r[1] * cvv]; delete B.cvl; }
      C.P.push(B); C.minZ = Math.min(C.minZ, B.b[2]); C.maxZ = Math.max(C.maxZ, B.b[5]); return B;
    };
    /* a platform whose top is dz above the cursor, from u0 to u0 + len, w wide (centred on v) */
    const plat = (u0, len, w, dz, k = 's', o = {}, v = 0) => box(u0, u0 + len, v - w / 2, v + w / 2, dz - 0.6, dz, k, o);
    const coin = (u, v, dz) => { const [cx, cy] = W(u, v); C.coins.push([+cx.toFixed(2), +cy.toFixed(2), +(z + dz).toFixed(2)]); };
    const coinsOn = (u0, len, dz, v = 0, n = 0) => { n = n || Math.max(1, Math.round(len / 1.6)); for (let i = 0; i < n; i++) coin(u0 + (len * (i + 0.5)) / n, v, dz + 1.0); };
    const gem = (u, v, dz) => { const [gx, gy] = W(u, v); C.gems.push([+gx.toFixed(2), +gy.toFixed(2), +(z + dz).toFixed(2)]); };
    const anchor = (u, v, dz) => { const [ax, ay] = W(u, v); C.anchors.push([+ax.toFixed(2), +ay.toFixed(2), +(z + dz).toFixed(2)]); };
    const adv = (u, dz) => { const [nx, ny] = W(u, 0); x = nx; y = ny; z += dz; C.est += Math.abs(u) / 7.2 + Math.max(0, dz) * 0.12; };
    const turn = (to) => { h = to; };
    const at = () => ({ x, y, z, h });
    return { C, rnd, R, pick, box, plat, coin, coinsOn, gem, anchor, adv, turn, at, get h() { return h; }, setTh(t) { C.th = t; } };
  }

  /* every piece: needs (a move), min (difficulty 0..1 before it shows up), w (weight), fn(B, d, mv) builds it and ends with
     the cursor at the far edge of its last platform. d: difficulty 0 (first level) .. 1 (last world's gauntlet) */
  const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
  const PIECES = {
    gaps: { w: 10, fn(B, d) { const n = 3 + Math.floor(B.rnd() * 3); for (let i = 0; i < n; i++) { const g = lerp(2, 4.3, d) + B.R(0, 0.8), len = B.R(lerp(3.5, 2.2, d), lerp(4.5, 3.2, d)), dz = B.R(-0.6, 0.9); B.plat(g, len, B.R(2.2, 3.2), dz); B.coinsOn(g, len, dz); B.adv(g + len, dz); } } },
    stairs: { w: 7, fn(B, d) { const n = 4 + Math.floor(B.rnd() * 3); for (let i = 0; i < n; i++) { const g = B.R(1.0, lerp(2, 3, d)), len = B.R(2, 3), dz = B.R(0.7, 1.15); B.plat(g, len, B.R(2, 3), dz); B.coinsOn(g, len, dz, 0, 1); B.adv(g + len, dz); } } },
    zigzag: { w: 7, fn(B, d) { const n = 4 + Math.floor(B.rnd() * 3); let s = B.rnd() < 0.5 ? 1 : -1; for (let i = 0; i < n; i++) { const g = B.R(1.4, lerp(2.4, 3.4, d)), len = 2, v = s * B.R(1.8, 2.8), dz = B.R(-0.3, 0.6); B.plat(g, len, 2, dz, 's', {}, v); B.coin(g + 1, v, dz + 1); B.adv(g + len, dz); s = -s; } B.plat(1.2, 3, 3, 0); B.adv(4.2, 0); } },
    pillars: { w: 6, min: 0.08, fn(B, d) { const n = 5 + Math.floor(B.rnd() * 3); for (let i = 0; i < n; i++) { const g = B.R(1.5, lerp(2.4, 3.3, d)), s = lerp(1.6, 1.1, d), dz = B.R(-0.4, 0.6), v = B.R(-0.8, 0.8); B.plat(g, s, s, dz, 's', {}, v); B.coin(g + s / 2, v, dz + 1); B.adv(g + s, dz); } } },
    mover: { w: 6, min: 0.05, fn(B, d) { const g = B.R(9, 12), amp = g / 2 - 2.2, per = lerp(4.5, 2.8, d) + B.R(0, 0.6); B.plat(g / 2 - 1.5, 3, 3, 0, 's', { mvl: [amp, 0, 0, per, B.rnd() * 6.28] }); B.coin(g / 2, 0, 1.2); B.plat(g, 3, 3, 0); B.adv(g + 3, 0); B.C.est += per * 0.6; } },
    slider: { w: 4, min: 0.25, fn(B, d) { const n = 2 + Math.floor(B.rnd() * 2); for (let i = 0; i < n; i++) { const g = B.R(2.5, 3.2), per = lerp(3.2, 2.2, d); B.plat(g, 2.4, 2.4, 0, 's', { mvl: [0, B.R(2.5, 3.5), 0, per, i * 1.7] }); B.coin(g + 1.2, 0, 1); B.adv(g + 2.4, 0); } B.plat(2.5, 3, 3, 0); B.adv(5.5, 0); B.C.est += 1.5; } },
    crumble: { w: 5, min: 0.1, fn(B, d) { const n = 6 + Math.floor(B.rnd() * 4); B.plat(1.5, 1, 2.6, 0); for (let i = 0; i < n; i++) B.plat(2.5 + i * 1.7, 1.4, 2.6, 0, 'c'); B.coinsOn(2.5, n * 1.7, 0); B.adv(2.5 + n * 1.7, 0); B.plat(1, 3, 3, 0); B.adv(4, 0); } },
    sweeper: { w: 4, min: 0.25, fn(B, d) { const len = B.R(14, 20), n = 2 + Math.floor(d * 3); B.plat(0.8, len, 3.4, 0); for (let i = 0; i < n; i++) { const u = 3 + (i + 0.5) * ((len - 4) / n); B.box(u - 0.4, u + 0.4, -0.45, 0.45, 0, 1.3, 'x', { mvl: [0, 1.4, 0, lerp(2.4, 1.6, d), i * 2.1] }); } B.coinsOn(0.8, len, 0, 0, 6); B.adv(0.8 + len, 0); B.C.est += 1.5; } },
    conveyor: { w: 4, min: 0.15, world: [1, 2, 3, 4], fn(B, d) { const n = 2 + Math.floor(B.rnd() * 2); for (let i = 0; i < n; i++) { const g = B.R(1.5, 2.5), len = B.R(6, 9), side = B.rnd() < 0.5 ? -1 : 1; B.plat(g, len, 3, 0, 'v', { cvl: [B.rnd() < 0.4 ? -lerp(2.5, 4, d) : 0, side * lerp(2, 3.5, d)] }); B.coinsOn(g, len, 0); B.adv(g + len, 0); } } },
    ice: { w: 6, min: 0.2, world: [2], fn(B, d) { const n = 3 + Math.floor(B.rnd() * 3); for (let i = 0; i < n; i++) { const g = B.R(2, lerp(3, 4.2, d)), len = B.R(3, 5), dz = B.R(-0.5, 0.4); B.plat(g, len, B.R(2, 3), dz, 'i'); B.coinsOn(g, len, dz); B.adv(g + len, dz); } } },
    bounce: { w: 5, min: 0.3, world: [3, 4], fn(B, d) { B.plat(1.5, 2.4, 2.4, 0); B.box(2.0, 3.4, -0.7, 0.7, 0, 0.12, 'b'); const up = B.R(4.5, 5.3); B.plat(6.5, 3.5, 3, up); for (let i = 0; i < 3; i++) B.coin(2.7, 0, 1.6 + i * 1.4); B.coinsOn(6.5, 3.5, up); B.adv(10, up); } },
    phase: { w: 5, min: 0.3, world: [2, 4], fn(B, d) { const n = 4 + Math.floor(B.rnd() * 3), per = lerp(3, 2.2, d); for (let i = 0; i < n; i++) { const g = B.R(1.5, 2.6); B.plat(g, 2.4, 2.4, 0, 'p', { ph: [per, per * 0.62, (i * per) / 3] }); B.coin(g + 1.2, 0, 1); B.adv(g + 2.4, 0); } B.plat(1.5, 3, 3, 0); B.adv(4.5, 0); B.C.est += 2; } },
    fire: { w: 5, min: 0.3, world: [3], fn(B, d) { const len = B.R(14, 18), n = 3 + Math.floor(d * 2); B.plat(0.8, len, 3.4, 0); for (let i = 0; i < n; i++) { const u = 3 + (i + 0.5) * ((len - 4) / n); B.box(u - 0.5, u + 0.5, -1.7, 1.7, 0, 2.4, 'x', { ph: [2.2, 0.9, i * 0.7], fire: 1 }); } B.coinsOn(0.8, len, 0, 0, 6); B.adv(0.8 + len, 0); B.C.est += 2; } },
    high: { w: 6, need: 'dj', fn(B, d) { const n = 2 + Math.floor(B.rnd() * 2); for (let i = 0; i < n; i++) { const g = B.R(1, 1.8), dz = B.R(2.1, 2.6); B.plat(g, 3, 3, dz); B.coin(g + 0.4, 0, dz - 0.8); B.coin(g + 1.5, 0, dz + 1); B.adv(g + 3, dz); } } },
    longgap: { w: 4, need: 'dj', min: 0.15, fn(B, d) { const g = B.R(6.5, lerp(8, 10, d)); B.plat(g, 3, 3, B.R(-0.5, 0.5)); for (let i = 1; i < 4; i++) B.coin((g * i) / 4, 0, 2.2); B.adv(g + 3, 0); } },
    walls: { w: 7, need: 'wj', fn(B, d) { const hgt = lerp(5.5, 7.5, d) + B.R(0, 1); B.plat(0.5, 3, 4, 0); B.box(3.5, 7.5, -2.2, -1.5, -0.6, hgt + 0.5); B.box(3.5, 7.5, 1.5, 2.2, -0.6, hgt + 0.5); B.plat(3.5, 4, 3, 0); B.box(7.5, 10.5, -2, 2, -0.6, hgt); for (let i = 1; i < 4; i++) B.coin(5.5, (i % 2 ? -1 : 1) * 0.8, (hgt * i) / 4 + 0.5); B.coinsOn(7.5, 3, hgt); B.adv(10.5, hgt); B.C.est += 2.5; } },
    wallrun: { w: 4, need: 'wj', min: 0.35, fn(B, d) { const n = 3; B.plat(0.5, 2.5, 3, 0); let u = 3; for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1; B.box(u, u + 3, s * 2.3, s * 2.3 + s * 0.6, -1, 5.5); B.coin(u + 1.5, s * 1.4, 2.8); u += 3.2; } B.plat(u + 0.5, 3, 3, 1.2); B.adv(u + 3.5, 1.2); B.C.est += 1.5; } },
    glass: { w: 7, need: 'dash', fn(B, d) { const len = B.R(14, 19), n = 2 + Math.floor(d * 2); B.plat(0.5, len, 3.4, 0); B.box(0.5, 0.5 + len, -1.7, -1.4, 0, 6, 's'); B.box(0.5, 0.5 + len, 1.4, 1.7, 0, 6, 's'); B.box(0.5, 0.5 + len, -1.7, 1.7, 6, 6.4, 's'); for (let i = 0; i < n; i++) { const u = 3 + (i + 0.5) * ((len - 4) / n); B.box(u - 0.2, u + 0.2, -1.4, 1.4, 0, 6, 'g'); } B.coinsOn(0.5, len, 0, 0, 5); B.adv(0.5 + len, 0); } },
    dashgap: { w: 3, need: 'dash', min: 0.5, fn(B, d) { const g = B.R(11, 13); B.plat(g, 3, 3, -1); for (let i = 1; i < 5; i++) B.coin((g * i) / 5, 0, 1.2); B.adv(g + 3, -1); } },
    glide: { w: 7, need: 'glide', fn(B, d) { const g = B.R(26, 30), drop = B.R(3.5, 4.5); B.plat(1, 2.5, 3, 0.8); B.plat(1 + 2.5 + g, 4, 4, 0.8 - drop); for (let i = 1; i < 7; i++) B.coin(3.5 + (g * i) / 7, 0, 0.8 - (drop * i) / 7 + 1.4); B.adv(1 + 2.5 + g + 4, 0.8 - drop); B.C.est += 2; } },
    grapple: { w: 7, need: 'grapple', fn(B, d) { const up = B.R(6.5, 8), g = B.R(10, 13); B.plat(0.5, 3, 3, 0); B.plat(3.5 + g, 4, 4, up); B.anchor(3.5 + g - 1.5, 0, up + 3.2); B.coin(3.5 + g * 0.5, 0, up * 0.5 + 1.5); B.coinsOn(3.5 + g, 4, up); B.adv(3.5 + g + 4, up); B.C.est += 1.5; } },
    swing: { w: 4, need: 'grapple', min: 0.6, fn(B, d) { B.plat(0.5, 3, 3, 0); let u = 3.5; for (let i = 0; i < 2; i++) { const g = B.R(9, 11), up = B.R(2.5, 4); B.anchor(u + g * 0.7, 0, up + 4); B.plat(u + g, 3, 3, up); B.coin(u + g * 0.5, 0, up + 2); u += g + 3; B.adv(u, up); u = 0; } B.C.est += 2; } },
  };
  const PIECE_IDS = Object.keys(PIECES);

  /* build a course: n pieces at difficulty d (0..1), with the moves mv allowed, world th (look), checkpoints every cpEvery */
  function course(seed, n, d, mv, th, opt = {}) {
    const B = builder(seed, th), C = B.C;
    B.plat(-3, 7, 7, 0, 's', { role: 'start' }); C.start = [0, 0.5, 0]; B.adv(4, 0);
    const want = opt.focus, pool = PIECE_IDS.filter((id) => { const P = PIECES[id]; return (!P.need || mv[P.need]) && (P.min || 0) <= d + 0.05 && (!P.world || P.world.includes(th)); });
    const gemAt = new Set(); while (gemAt.size < Math.min(3, n)) gemAt.add(1 + Math.floor(B.rnd() * Math.max(1, n - 1)));
    let since = 0, lastTurn = -9;
    for (let k = 0; k < n; k++) {
      // a 90° corner now and then (never backwards: left / right only from forward, then back to forward)
      if (k > 0 && k - lastTurn > 2 && B.rnd() < 0.28) { const to = B.h === 0 ? (B.rnd() < 0.5 ? 1 : 3) : 0; B.plat(1.2, 4, 4, 0); B.coin(3.2, 0, 1); B.adv(3.2, 0); B.turn(to); B.adv(2, 0); lastTurn = k; }
      // what comes next: the world's newest move shows up often, then any other piece by weight
      let id; if (want && mv[want] && B.rnd() < 0.42) { const own = PIECE_IDS.filter((p) => PIECES[p].need === want); id = B.pick(own); }
      if (!id) { const tot = pool.reduce((a, p) => a + PIECES[p].w, 0); let r = B.rnd() * tot; for (const p of pool) { r -= PIECES[p].w; if (r <= 0) { id = p; break; } } id ||= pool[0]; }
      C.segAt.push(C.P.length); PIECES[id].fn(B, d, mv); C.segZ.push(+B.at().z.toFixed(2));
      if (gemAt.has(k) && id === 'glass') gemAt.add(k + 1);   /* no ledge beside a glass tunnel */
      else if (gemAt.has(k) && C.gems.length < 3) {   /* 💎 a gem on a side ledge next to the last platform (later: higher, needs a double jump) */
        const s = B.rnd() < 0.5 ? -1 : 1, hi = mv.dj && d > 0.15 && B.rnd() < 0.5 ? 2.3 : 0.9; B.box(-2.2, -0.2, s * 3.6, s * 5.6, hi - 0.6, hi); B.gem(-1.2, s * 4.6, hi + 1.0);
      }
      if (++since >= (opt.cpEvery || 3) && k < n - 1) { since = 0; B.plat(1.2, 4, 4, 0, 's', { role: 'cp' }); const p = B.at(); B.adv(3.2, 0); const q = B.at(); C.cps.push([+((p.x + q.x) / 2).toFixed(2), +((p.y + q.y) / 2).toFixed(2), +p.z.toFixed(2)]); B.adv(2, 0); }
    }
    B.plat(1.5, 6, 6, 0, 's', { role: 'fin' }); B.adv(4.5, 0); const f = B.at(); C.fin = [+f.x.toFixed(2), +f.y.toFixed(2), +f.z.toFixed(2)];
    C.est = Math.round(C.est * 10) / 10 + 2;
    return C;
  }
  const cache = new Map();
  const memo = (key, fn) => { if (!cache.has(key)) { if (cache.size > 80) cache.delete(cache.keys().next().value); cache.set(key, fn()); } return cache.get(key); };
  const FOCUS = ['dj', 'wj', 'dash', 'glide', 'grapple'];
  const levelCourse = (L) => memo('L' + L.id, () => course(hash('pkr-level-' + L.id), L.segs, (L.w * PER_WORLD + L.i) / (WORLDS.length * PER_WORLD - 1), movesFor(L.w, L.i), L.w, { focus: L.w === 0 ? (L.i >= 4 ? 'dj' : null) : FOCUS[L.w], cpEvery: L.i === 7 ? 3 : 4 }));
  const trialCourse = (T) => memo('T' + T.id, () => course(hash('pkr-trial-' + T.id), T.segs, 0.25 + T.w * 0.17, movesFor(T.w), T.w, { focus: T.w ? FOCUS[T.w] : 'dj', cpEvery: 4 }));
  /* the star time: generous on purpose (your first clean run should get close) */
  const starTime = (C) => Math.round((C.est * 1.25 + 4) * 10) / 10;
  const minTime = (C) => Math.max(3, C.est * 0.35);   /* faster than this is not a real run (server check) */

  /* 🗼 Endless Spire: built in chunks of 6 pieces; chunk k gets its own seed and starts where chunk k-1 ended. It only rises,
     gets harder as you climb and changes look every 10 pieces. A checkpoint ends every chunk. */
  const END_CHUNK = 6;
  function endlessChunk(seed, k, mv, cur) {
    const d = Math.min(1, 0.12 + k * 0.035), th = Math.floor((k * END_CHUNK) / 10) % WORLDS.length;
    const B = builder(hash('pkr-end-' + seed + '-' + k), th, cur.x, cur.y, cur.z, cur.h), C = B.C;
    const pool = PIECE_IDS.filter((id) => { const P = PIECES[id]; return (!P.need || mv[P.need]) && (P.min || 0) <= d + 0.05 && id !== 'glide'; });
    const rise = pool.filter((id) => ['stairs', 'high', 'walls', 'bounce', 'grapple', 'wallrun', 'swing'].includes(id));
    for (let j = 0; j < END_CHUNK; j++) {
      const id = rise.length && B.rnd() < 0.55 ? B.pick(rise) : B.pick(pool); C.segAt.push(C.P.length); PIECES[id].fn(B, d, mv);
      const dz = B.R(0.6, 1.1), last = j === END_CHUNK - 1; B.plat(1.2, 4, 4, dz, 's', last ? { role: 'cp' } : {}); B.adv(3.2, dz);
      if (last) { const p = B.at(); C.cps.push([+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)]); }
      if (B.rnd() < 0.35) B.turn(B.h === 0 ? (B.rnd() < 0.5 ? 1 : 3) : 0);   /* turn on the square's centre, like course() */
      B.adv(2, 0); C.segZ.push(+B.at().z.toFixed(2));
    }
    C.end = B.at(); return C;
  }
  /* the whole Endless course up to chunk n */
  function endless(seed, n, mv) {
    return memo(`E${seed}:${n}:${MOVE_IDS.map((m) => (mv[m] ? 1 : 0)).join('')}`, () => {
      const C = { P: [{ b: [-3.5, -4, -0.6, 3.5, 3, 0], k: 's', th: 0, role: 'start' }], coins: [], gems: [], cps: [], anchors: [], start: [0, 0.5, 0], fin: null, est: 0, minZ: -0.6, maxZ: 0, segZ: [], segAt: [], th: 0, chunks: [] };
      let cur = { x: 0, y: -4, z: 0, h: 0 };
      for (let k = 0; k < n; k++) {
        const K = endlessChunk(seed, k, mv, cur);
        C.chunks.push({ at: C.P.length, coins: C.coins.length, z: cur.z, th: K.th });
        C.P.push(...K.P); C.coins.push(...K.coins); C.anchors.push(...K.anchors); C.cps.push(...K.cps); C.segZ.push(...K.segZ);
        C.maxZ = Math.max(C.maxZ, K.maxZ); C.minZ = Math.min(C.minZ, K.minZ); cur = K.end;
      }
      return C;
    });
  }
  /* height score of a point (metres above the start) */
  const heightAt = (z) => Math.max(0, Math.round(z * 10) / 10);
  /* the highest platform top in the first n chunks: the most an honest run can score */
  const endlessMaxH = (seed, n, mv) => endless(seed, Math.max(1, n), mv).maxZ;

  return { PHYS, MOVES, MOVE_IDS, WORLDS, PER_WORLD, LEVELS, LEVEL_IDS, levelById, TRIALS, TRIAL_IDS, trialById, MEDALS, newPkr, beaten, moves, movesFor,
    levelOpen, worldOpen, trialOpen, endlessOpen, starsOf, starCount, medalOf, medalTiers, towerMult, UPGRADES, UP_IDS, upLv, upCost, physFor, REWARD,
    PIECES, PIECE_IDS, course, levelCourse, trialCourse, starTime, minTime, END_CHUNK, endlessChunk, endless, heightAt, endlessMaxH, hash };
});
