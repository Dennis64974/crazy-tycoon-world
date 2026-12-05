// 🎣 FISHING: rules shared by the server (fish-server.js) and the client (public/fish.js).
// Node: const FISH = require('./shared/fish.js').  Browser: loaded by index.html as a plain script -> global FISH.
//
// Built from the user's pasted design (2026-11-24), with our own islands, creatures and gear:
//   stats  FS (fishing speed, capped per island) · SCC (sea creature chance) · DHC (double hook) · TC (treasure) · TFC (trophy) · FW (wisdom)
//   loop   cast -> wait (base 50-300 ticks x (1 - min(FS, cap) / 300)) -> bite -> reel in the window ->
//          trophy roll (trophy islands) -> sea creature roll (weighted pool: island, liquid, weather, event, hotspot, level; hooks/bait/pet)
//          -> treasure / junk roll -> normal catch.  XP x (1 + FW / 100), to the skill AND the active pet.
//   gear   rods (water, then lava), 4 armor pieces, 4 equipment slots, charms (all stack), a pet, rod parts (hook / line / sinker), bait.
//   meta   crew (quests -> permanent stats, boat travel), bestiary (kills -> health), collections (-> recipes), net buoys (offline catches).
// Player save: p.fish (see newFish). Shells (🐚) are the fishing money.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FISH = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const TICK = 50;   /* ms: 20 ticks = 1 s, like the design */
  const MAX_LV = 60, MAX_ENTS = 20, REEL_WINDOW = 1300, REEL_EARLY = 200;

  // ---------------- XP curve: gentle to 20, steeper after 26, ~26M for level 60 (2026-11-27: was x1.45 / x1.081, ~111M: too slow) ----------------
  const XP_REQ = [0]; for (let L = 1; L < MAX_LV; L++) XP_REQ[L] = Math.round(L <= 26 ? 60 * Math.pow(1.38, L - 1) : 60 * Math.pow(1.38, 25) * Math.pow(1.07, L - 26));
  const XP_AT = [0, 0]; for (let L = 1; L < MAX_LV; L++) XP_AT[L + 1] = XP_AT[L] + XP_REQ[L];   /* XP_AT[L] = total XP to BE level L */
  const levelOf = (xp) => { let L = 1; while (L < MAX_LV && (xp || 0) >= XP_AT[L + 1]) L++; return L; };

  // ---------------- islands ----------------
  // land: walkable rectangles [x0, y0, x1, y1] (y < 0 is out on the water; you face -y). cap = Fishing Speed cap.
  const ZONES = [
    { id: 'harbor',  name: 'Driftwood Harbor', icon: '⚓', lv: 0,  cap: 300, liquid: 'water', trophy: false, junk: false, hot: 0, shellK: 1,
      desc: 'A calm harbour to learn the ropes: cast, wait for the splash, reel in. Small sea creatures.', look: { water: '#2f7fb0', deep: '#14476b', sky: '#9fd3f5', fog: '#bfe3f7', land: '#c9b27c' },
      land: [[-16, 3, 16, 14], [-2, -16, 2, 3], [-7, -16, 2, -12]] },
    { id: 'marsh',   name: 'Mudreed Marsh',    icon: '🌿', lv: 5,  cap: 200, liquid: 'water', trophy: false, junk: true, hot: 3, shellK: 4,
      desc: 'Murky water, rain, junk and glowing 🔆 Hotspots that drift around. The Rigger fits rod parts here.', look: { water: '#3d5a3a', deep: '#1f3322', sky: '#8a9a86', fog: '#7d8f7a', land: '#4a3f2b' },
      land: [[-18, 3, 18, 14], [-2, -12, 2, 3], [-12, -1, -2, 3], [2, -8, 12, -4]] },
    { id: 'lagoon',  name: 'Lilyglass Lagoon', icon: '🪷', lv: 15, cap: 250, liquid: 'water', trophy: true, junk: false, hot: 2, shellK: 15,
      desc: 'Warm shallows full of 🐸 trophy frogs (bronze to diamond) and tougher sea creatures. Needs 3 crewmates and a boat.', look: { water: '#2bb5a8', deep: '#0f6d74', sky: '#a7e8f0', fog: '#c7f2ee', land: '#e8d9a8' },
      land: [[-14, 3, 14, 13], [-2, -14, 2, 3], [-10, -14, 10, -10]] },
    { id: 'caldera', name: 'Ember Caldera',    icon: '🌋', lv: 27, cap: 350, liquid: 'lava', trophy: true, junk: false, hot: 2, shellK: 60,
      desc: 'You fish in LAVA here (lava rods only). Huge sea creatures, fire trophy fish and the island bosses.', look: { water: '#ff6a1a', deep: '#7a1c05', sky: '#3a1a14', fog: '#3b1d14', land: '#2b2421' },
      land: [[-16, 3, 16, 13], [-2.5, -10, 2.5, 3], [-9, -6, -2.5, -2], [2.5, -12, 9, -8]] },
  ];
  const ZONE_IDS = ZONES.map((z) => z.id), zoneOf = (id) => ZONES.find((z) => z.id === id) || ZONES[0];
  const W = 44, D0 = -40;   /* the water reaches x -44..44, y -40..3 */
  const onLand = (zid, x, y) => zoneOf(zid).land.some(([a, b, c, d]) => x >= a && x <= c && y >= b && y <= d);
  const isWater = (zid, x, y) => !onLand(zid, x, y) && Math.abs(x) <= W && y <= 3 && y >= D0;
  /* walkable spot nearest to (x, y) */
  function clampLand(zid, x, y) {
    if (onLand(zid, x, y)) return [x, y]; let best = null, bd = Infinity;
    for (const [a, b, c, d] of zoneOf(zid).land) { const cx = Math.max(a, Math.min(c, x)), cy = Math.max(b, Math.min(d, y)), dd = Math.hypot(cx - x, cy - y); if (dd < bd) { bd = dd; best = [cx, cy]; } }
    return best;
  }

  // ---------------- weather + events (the same for everyone, from the clock: no messages needed) ----------------
  const hash = (n) => { let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; };
  const WEATHER = { clear: { name: 'Clear', icon: '☀️' }, rain: { name: 'Rain', icon: '🌧️', scc: 3 }, storm: { name: 'Thunderstorm', icon: '⛈️', scc: 6 } };
  const weatherAt = (t) => { const r = hash(Math.floor(t / 600000) + 17); return r < 0.6 ? 'clear' : r < 0.9 ? 'rain' : 'storm'; };   /* a new roll every 10 min */
  const EVENTS = {
    finfrenzy: { name: 'Fin Frenzy',  icon: '🦈', desc: 'Sharks bite in every water island (+5 sea creature chance).', scc: 5 },
    ghosttide: { name: 'Ghost Tide',  icon: '👻', desc: 'Drowned spirits rise from every water island.', scc: 3 },
    deepfreeze:{ name: 'Deep Freeze', icon: '❄️', desc: 'Ice creatures crawl out of every water island (+20 fishing speed).', fs: 20 },
  };
  const EVENT_IDS = Object.keys(EVENTS);
  /* every 4 hours (UTC) one event runs for the first 40 minutes, in turn */
  const eventAt = (t) => { const h = Math.floor(t / 3600000); if (h % 4 !== 0 || (t % 3600000) > 40 * 60000) return null; return EVENT_IDS[Math.floor(h / 4) % EVENT_IDS.length]; };
  const nextEventAt = (t) => { let h = Math.floor(t / 3600000) + 1; while (h % 4) h++; return h * 3600000; };

  // ---------------- 🔆 hotspots: drifting circles; a new spot every 3 minutes ----------------
  const HOT = { r: 3.5, life: 180000, fs: 20, scc: 10, tc: 5 };
  function hotspots(zid, t) {
    const Z = zoneOf(zid), out = []; if (!Z.hot) return out; const ep = Math.floor(t / HOT.life);
    for (let i = 0; i < Z.hot; i++) {
      const s = ep * 31 + i * 7 + ZONE_IDS.indexOf(zid) * 1000; let x = 0, y = -10;
      for (let k = 0; k < 12; k++) { x = (hash(s + k * 3) - 0.5) * 36; y = -6 - hash(s + k * 3 + 1) * 24; if (isWater(zid, x, y) && isWater(zid, x + 3, y) && isWater(zid, x - 3, y)) break; }
      const ph = (t % HOT.life) / HOT.life; out.push({ x: x + Math.sin(ph * 6.28 + i) * 2.5, y: y + Math.cos(ph * 6.28 + i * 2) * 1.5, r: HOT.r, left: HOT.life - (t % HOT.life) });
    }
    return out;
  }
  const inHot = (zid, x, y, t) => hotspots(zid, t).some((h) => Math.hypot(h.x - x, h.y - y) <= h.r);

  // ---------------- items: fish, junk, materials ----------------
  // k: fish | junk | mat · z: island · sell: Shells each · xp: base XP for catching it
  const ITEMS = {
    minnow:   { name: 'Minnow',        icon: '🐟', k: 'fish', z: 'harbor',  sell: 2,   xp: 3,   w: 50 },
    cod:      { name: 'Cod',           icon: '🐟', k: 'fish', z: 'harbor',  sell: 4,   xp: 5,   w: 30 },
    perch:    { name: 'Perch',         icon: '🐠', k: 'fish', z: 'harbor',  sell: 7,   xp: 7,   w: 15 },
    seagrass: { name: 'Seagrass',      icon: '🌱', k: 'mat',  z: 'harbor',  sell: 3,   xp: 4,   w: 5 },
    mudfish:  { name: 'Mudfish',       icon: '🐟', k: 'fish', z: 'marsh',   sell: 9,   xp: 11,  w: 45 },
    catfish:  { name: 'Catfish',       icon: '🐡', k: 'fish', z: 'marsh',   sell: 16,  xp: 15,  w: 30 },
    reedpike: { name: 'Reed Pike',     icon: '🐟', k: 'fish', z: 'marsh',   sell: 28,  xp: 20,  w: 15 },
    bogmoss:  { name: 'Bog Moss',      icon: '🌿', k: 'mat',  z: 'marsh',   sell: 12,  xp: 12,  w: 10 },
    lilykoi:  { name: 'Lily Koi',      icon: '🎏', k: 'fish', z: 'lagoon',  sell: 45,  xp: 42,  w: 45 },
    snapper:  { name: 'Reef Snapper',  icon: '🐠', k: 'fish', z: 'lagoon',  sell: 70,  xp: 55,  w: 30 },
    glasseel: { name: 'Glass Eel',     icon: '🪱', k: 'fish', z: 'lagoon',  sell: 110, xp: 75,  w: 15 },
    coral:    { name: 'Coral Shard',   icon: '🪸', k: 'mat',  z: 'lagoon',  sell: 60,  xp: 50,  w: 10 },
    embercarp:{ name: 'Ember Carp',    icon: '🔥', k: 'fish', z: 'caldera', sell: 220, xp: 160, w: 45 },
    magmafish:{ name: 'Magmafish',     icon: '🌋', k: 'fish', z: 'caldera', sell: 340, xp: 230, w: 30 },
    cinderscale:{ name: 'Cinderscale', icon: '🐉', k: 'fish', z: 'caldera', sell: 520, xp: 320, w: 15 },
    obsidian: { name: 'Obsidian Chip', icon: '🪨', k: 'mat',  z: 'caldera', sell: 260, xp: 200, w: 10 },
    // junk (Mudreed Marsh treasure rolls)
    boot:     { name: 'Old Boot',      icon: '🥾', k: 'junk', sell: 6 },
    tincan:   { name: 'Rusty Can',     icon: '🥫', k: 'junk', sell: 4 },
    driftwood:{ name: 'Driftwood',     icon: '🪵', k: 'junk', sell: 8 },
    bottle:   { name: 'Message Bottle',icon: '🍾', k: 'junk', sell: 40 },
    // sea creature drops
    ink:      { name: 'Squid Ink',     icon: '🦑', k: 'mat', sell: 6 },
    chitin:   { name: 'Crab Chitin',   icon: '🦀', k: 'mat', sell: 10 },
    fang:     { name: 'Leech Fang',    icon: '🦷', k: 'mat', sell: 25 },
    hide:     { name: 'Gator Hide',    icon: '🐊', k: 'mat', sell: 45 },
    glowscale:{ name: 'Glowscale',     icon: '✨', k: 'mat', sell: 90 },
    hagcharm: { name: "Hag's Knot",    icon: '🧿', k: 'mat', sell: 400 },
    pearl:    { name: 'Lagoon Pearl',  icon: '⚪', k: 'mat', sell: 180 },
    sharktooth:{ name: 'Shark Tooth',  icon: '🦈', k: 'mat', sell: 150 },
    beak:     { name: 'Kraken Beak',   icon: '🐙', k: 'mat', sell: 2500 },
    cinder:   { name: 'Cinder Gel',    icon: '🟠', k: 'mat', sell: 300 },
    magmacore:{ name: 'Magma Core',    icon: '🔴', k: 'mat', sell: 900 },
    ashes:    { name: 'Wraith Ash',    icon: '🌫️', k: 'mat', sell: 700 },
    stormscale:{ name: 'Storm Scale',  icon: '⚡', k: 'mat', sell: 15000 },
    magmawfang:{ name: 'Magmaw Fang',  icon: '🦴', k: 'mat', sell: 40000 },
    pyreheart:{ name: 'Pyre Heart',    icon: '❤️‍🔥', k: 'mat', sell: 120000 },
    finbone:  { name: 'Fin Bone',      icon: '🦴', k: 'mat', sell: 120 },
    ectoplasm:{ name: 'Ectoplasm',     icon: '👻', k: 'mat', sell: 140 },
    frostshard:{ name: 'Frost Shard',  icon: '🧊', k: 'mat', sell: 130 },
  };
  const ITEM_IDS = Object.keys(ITEMS);
  const COL_TIERS = [10, 50, 250, 1000, 5000, 25000];
  const colTier = (f, id) => { const n = (f.col && f.col[id]) || 0; let t = 0; while (t < COL_TIERS.length && n >= COL_TIERS[t]) t++; return t; };

  // ---------------- sea creatures ----------------
  // z: island ('*' = any water island, for events) · lv: Fishing level needed · w: weight · hp / dmg (per hit, 1 a second) / spd (m/s)
  // xp / sh (Shells) on kill · drops [[item, n, chance]] · if: { rain, storm, hot, ev } · shape + color + sz for the model
  // range: shoots from that far (else melee) · boss: slams around it every few seconds (telegraphed)
  const CREATURES = {
    bogsquid:  { name: 'Bog Squid',        icon: '🦑', z: 'harbor', lv: 1,  w: 60, hp: 30,     dmg: 3,   spd: 1.6, xp: 18,    sh: 6,     drops: [['ink', 2, 1]], shape: 'squid', color: '#4b5563', sz: 0.9 },
    tidewalker:{ name: 'Tidewalker',       icon: '🧟', z: 'harbor', lv: 2,  w: 40, hp: 55,     dmg: 5,   spd: 1.8, xp: 26,    sh: 9,     drops: [['seagrass', 3, 1]], shape: 'walker', color: '#2f855a', sz: 1.1 },
    reefcrab:  { name: 'Reef Crab',        icon: '🦀', z: 'harbor', lv: 3,  w: 30, hp: 80,     dmg: 6,   spd: 2.2, xp: 34,    sh: 12,    drops: [['chitin', 2, 1]], shape: 'crab', color: '#dc2626', sz: 0.9 },
    brute:     { name: 'Barnacle Brute',   icon: '🗿', z: 'harbor', lv: 5,  w: 8,  hp: 260,    dmg: 10,  spd: 1.2, xp: 110,   sh: 40,    drops: [['chitin', 6, 1], ['pearl', 1, 0.05]], shape: 'golem', color: '#78716c', sz: 1.6 },
    mireleech: { name: 'Mire Leech',       icon: '🪱', z: 'marsh',  lv: 5,  w: 50, hp: 160,    dmg: 10,  spd: 2.4, xp: 70,    sh: 25,    drops: [['fang', 1, 1]], shape: 'eel', color: '#57534e', sz: 0.9 },
    lurker:    { name: 'Swamp Lurker',     icon: '🧌', z: 'marsh',  lv: 7,  w: 35, hp: 280,    dmg: 14,  spd: 1.7, xp: 100,   sh: 35,    drops: [['bogmoss', 4, 1]], shape: 'walker', color: '#4d7c0f', sz: 1.3 },
    drizzletoad:{ name: 'Drizzle Toad',    icon: '🐸', z: 'marsh',  lv: 8,  w: 30, hp: 220,    dmg: 12,  spd: 2.6, xp: 120,   sh: 40,    drops: [['bogmoss', 3, 1]], if: { rain: 1 }, shape: 'frog', color: '#65a30d', sz: 1.0, range: 10 },
    gatorgrub: { name: 'Gator Grub',       icon: '🐊', z: 'marsh',  lv: 9,  w: 25, hp: 420,    dmg: 18,  spd: 2.0, xp: 150,   sh: 55,    drops: [['hide', 1, 1]], shape: 'gator', color: '#3f6212', sz: 1.2 },
    glowfin:   { name: 'Glowfin Eel',      icon: '⚡', z: 'marsh',  lv: 10, w: 40, hp: 380,    dmg: 16,  spd: 2.8, xp: 190,   sh: 70,    drops: [['glowscale', 1, 1]], if: { hot: 1 }, shape: 'eel', color: '#22d3ee', sz: 1.1 },
    junkgolem: { name: 'Junk Golem',       icon: '🤖', z: 'marsh',  lv: 12, w: 12, hp: 900,    dmg: 22,  spd: 1.3, xp: 300,   sh: 120,   drops: [['boot', 2, 1], ['tincan', 3, 1], ['bottle', 1, 0.1]], shape: 'golem', color: '#a16207', sz: 1.7 },
    boghag:    { name: 'Bog Hag',          icon: '🧙', z: 'marsh',  lv: 14, w: 4,  hp: 2200,   dmg: 30,  spd: 1.6, xp: 900,   sh: 400,   drops: [['hagcharm', 1, 1]], if: { rain: 1 }, shape: 'walker', color: '#7c3aed', sz: 1.5, range: 12 },
    lilyserpent:{ name: 'Lily Serpent',    icon: '🐍', z: 'lagoon', lv: 15, w: 50, hp: 900,    dmg: 32,  spd: 2.6, xp: 420,   sh: 160,   drops: [['coral', 2, 1]], shape: 'eel', color: '#16a34a', sz: 1.4 },
    coralknight:{ name: 'Coral Knight',    icon: '🛡️', z: 'lagoon', lv: 17, w: 35, hp: 1500,   dmg: 40,  spd: 1.8, xp: 560,   sh: 220,   drops: [['coral', 4, 1], ['pearl', 1, 0.3]], shape: 'walker', color: '#fb7185', sz: 1.5 },
    reefshark: { name: 'Reef Shark',       icon: '🦈', z: 'lagoon', lv: 19, w: 30, hp: 1900,   dmg: 52,  spd: 3.2, xp: 720,   sh: 280,   drops: [['sharktooth', 2, 1]], shape: 'shark', color: '#64748b', sz: 1.6 },
    pearlmimic:{ name: 'Pearl Mimic',      icon: '🐚', z: 'lagoon', lv: 21, w: 35, hp: 2400,   dmg: 48,  spd: 2.0, xp: 900,   sh: 600,   drops: [['pearl', 3, 1]], if: { hot: 1 }, shape: 'crab', color: '#f5f5f4', sz: 1.3 },
    tidecaller:{ name: 'Tidecaller',       icon: '🌊', z: 'lagoon', lv: 24, w: 20, hp: 3200,   dmg: 60,  spd: 1.9, xp: 1200,  sh: 500,   drops: [['coral', 6, 1], ['glowscale', 3, 1]], if: { storm: 1 }, shape: 'walker', color: '#0ea5e9', sz: 1.7, range: 14 },
    kraken:    { name: 'Atoll Kraken',     icon: '🐙', z: 'lagoon', lv: 26, w: 3,  hp: 16000,  dmg: 90,  spd: 1.4, xp: 6000,  sh: 3000,  drops: [['beak', 1, 1]], shape: 'squid', color: '#9d174d', sz: 2.6, boss: { every: 7000, r: 6, dmg: 160 } },
    cinderslug:{ name: 'Cinder Slug',      icon: '🐌', z: 'caldera',lv: 27, w: 50, hp: 5000,   dmg: 95,  spd: 1.6, xp: 2000,  sh: 700,   drops: [['cinder', 2, 1]], shape: 'slug', color: '#ea580c', sz: 1.3 },
    magmacrab: { name: 'Magma Crab',       icon: '🦀', z: 'caldera',lv: 29, w: 40, hp: 7000,   dmg: 120, spd: 2.4, xp: 2600,  sh: 900,   drops: [['obsidian', 3, 1]], shape: 'crab', color: '#b91c1c', sz: 1.4 },
    ashwraith: { name: 'Ash Wraith',       icon: '🌫️', z: 'caldera',lv: 31, w: 30, hp: 8000,   dmg: 130, spd: 2.8, xp: 3200,  sh: 1100,  drops: [['ashes', 1, 1]], shape: 'wisp', color: '#a8a29e', sz: 1.4, range: 14 },
    lavaserpent:{ name: 'Lava Serpent',    icon: '🐉', z: 'caldera',lv: 34, w: 30, hp: 12000,  dmg: 160, spd: 3.0, xp: 4200,  sh: 1500,  drops: [['cinder', 4, 1], ['magmacore', 1, 0.4]], shape: 'eel', color: '#f97316', sz: 1.8 },
    fireeel:   { name: 'Fire Eel',         icon: '🔥', z: 'caldera',lv: 37, w: 25, hp: 15000,  dmg: 190, spd: 3.4, xp: 5200,  sh: 1800,  drops: [['magmacore', 1, 1]], if: { hot: 1 }, shape: 'eel', color: '#fde047', sz: 1.5 },
    obsgolem:  { name: 'Obsidian Golem',   icon: '🪨', z: 'caldera',lv: 40, w: 14, hp: 30000,  dmg: 240, spd: 1.2, xp: 9000,  sh: 3500,  drops: [['obsidian', 12, 1], ['magmacore', 2, 1]], shape: 'golem', color: '#1c1917', sz: 2.2 },
    stormcoil: { name: 'Stormcoil Leviathan', icon: '⚡', z: 'caldera', lv: 42, w: 5, hp: 220000, dmg: 320, spd: 1.5, xp: 45000, sh: 20000, drops: [['stormscale', 1, 1]], if: { storm: 1 }, shape: 'eel', color: '#60a5fa', sz: 3.4, boss: { every: 6000, r: 7, dmg: 600 } },
    magmaw:    { name: 'Magmaw the Undying', icon: '💀', z: 'caldera', lv: 45, w: 1.2, hp: 400000, dmg: 380, spd: 1.3, xp: 90000, sh: 45000, drops: [['magmawfang', 1, 1]], shape: 'golem', color: '#7f1d1d', sz: 3.6, boss: { every: 5500, r: 8, dmg: 800 } },
    pyrecolossus:{ name: 'Pyre Colossus',  icon: '👹', z: 'caldera', lv: 50, w: 0.5, hp: 900000, dmg: 480, spd: 1.1, xp: 160000, sh: 100000, drops: [['pyreheart', 1, 1]], shape: 'golem', color: '#f59e0b', sz: 4.2, boss: { every: 5000, r: 9, dmg: 1100 } },
    // event creatures: any water island while the event runs (level-scaled by the island they bite in)
    bluefin:   { name: 'Bluefin Shark',    icon: '🦈', z: '*', lv: 5,  w: 40, hp: 400,   dmg: 15, spd: 3.0, xp: 260,   sh: 90,    drops: [['finbone', 1, 1]], if: { ev: 'finfrenzy' }, shape: 'shark', color: '#3b82f6', sz: 1.4 },
    tigerfin:  { name: 'Tigerfin Shark',   icon: '🦈', z: '*', lv: 15, w: 25, hp: 2400,  dmg: 50, spd: 3.3, xp: 1100,  sh: 400,   drops: [['finbone', 3, 1]], if: { ev: 'finfrenzy' }, shape: 'shark', color: '#f59e0b', sz: 1.8 },
    whitefang: { name: 'Great Whitefang',  icon: '🦈', z: '*', lv: 24, w: 8,  hp: 9000,  dmg: 90, spd: 3.0, xp: 4500,  sh: 2000,  drops: [['finbone', 10, 1], ['sharktooth', 4, 1]], if: { ev: 'finfrenzy' }, shape: 'shark', color: '#e5e7eb', sz: 2.6, boss: { every: 7000, r: 6, dmg: 160 } },
    wisp:      { name: 'Drowned Wisp',     icon: '👻', z: '*', lv: 6,  w: 40, hp: 350,   dmg: 12, spd: 2.4, xp: 230,   sh: 80,    drops: [['ectoplasm', 1, 1]], if: { ev: 'ghosttide' }, shape: 'wisp', color: '#a78bfa', sz: 1.0, range: 10 },
    grimangler:{ name: 'Grim Angler',      icon: '💀', z: '*', lv: 18, w: 20, hp: 3000,  dmg: 55, spd: 1.8, xp: 1300,  sh: 500,   drops: [['ectoplasm', 4, 1]], if: { ev: 'ghosttide' }, shape: 'walker', color: '#1f2937', sz: 1.6, range: 12 },
    frostseal: { name: 'Frost Seal',       icon: '🦭', z: '*', lv: 5,  w: 40, hp: 380,   dmg: 13, spd: 2.2, xp: 240,   sh: 85,    drops: [['frostshard', 1, 1]], if: { ev: 'deepfreeze' }, shape: 'seal', color: '#bae6fd', sz: 1.2 },
    icewyrm:   { name: 'Ice Wyrm',         icon: '🐲', z: '*', lv: 20, w: 15, hp: 5000,  dmg: 70, spd: 2.4, xp: 2200,  sh: 900,   drops: [['frostshard', 6, 1]], if: { ev: 'deepfreeze' }, shape: 'eel', color: '#7dd3fc', sz: 2.2, range: 12 },
  };
  const CREATURE_IDS = Object.keys(CREATURES);
  const BEST_TIERS = [1, 10, 50, 250, 1000];
  const bestTier = (f, id) => { const n = (f.best && f.best[id]) || 0; let t = 0; while (t < BEST_TIERS.length && n >= BEST_TIERS[t]) t++; return t; };
  const bestTiersTotal = (f) => CREATURE_IDS.reduce((a, id) => a + bestTier(f, id), 0);

  // ---------------- 🏆 trophies (Lilyglass frogs, Ember Caldera fire fish) ----------------
  // r: 0 common .. 3 legendary (weights 40 / 15 / 5 / 1) · if: conditions (rain, storm, hot, ev)
  const TROPHIES = {
    pondhopper: { name: 'Pondhopper',    icon: '🐸', z: 'lagoon', r: 0 }, lilyleaper: { name: 'Lily Leaper', icon: '🐸', z: 'lagoon', r: 0 },
    reedcroaker:{ name: 'Reed Croaker',  icon: '🐸', z: 'lagoon', r: 0 }, mossback:   { name: 'Mossback',    icon: '🐸', z: 'lagoon', r: 1 },
    sunspot:    { name: 'Sunspot Frog',  icon: '🐸', z: 'lagoon', r: 1 }, rainbell:   { name: 'Rainbell Frog', icon: '🐸', z: 'lagoon', r: 1, if: { rain: 1 } },
    glimmer:    { name: 'Glimmer Frog',  icon: '🐸', z: 'lagoon', r: 2, if: { hot: 1 } }, thundertoad: { name: 'Thunder Toad', icon: '🐸', z: 'lagoon', r: 2, if: { storm: 1 } },
    jadeking:   { name: 'Jade King',     icon: '🐸', z: 'lagoon', r: 2 }, ghostfrog:  { name: 'Ghost Frog',  icon: '🐸', z: 'lagoon', r: 2, if: { ev: 'ghosttide' } },
    rainbowfrog:{ name: 'Rainbow Frog',  icon: '🐸', z: 'lagoon', r: 3 }, ancientfrog: { name: 'Ancient Toad', icon: '🐸', z: 'lagoon', r: 3, if: { storm: 1 } },
    emberling:  { name: 'Emberling',     icon: '🐟', z: 'caldera', r: 0 }, sootfin:   { name: 'Sootfin',     icon: '🐟', z: 'caldera', r: 0 },
    flarefish:  { name: 'Flarefish',     icon: '🐟', z: 'caldera', r: 1 }, slagback:  { name: 'Slagback',    icon: '🐟', z: 'caldera', r: 1 },
    volcaneel:  { name: 'Volcaneel',     icon: '🐟', z: 'caldera', r: 2, if: { hot: 1 } }, ashjaw: { name: 'Ashjaw', icon: '🐟', z: 'caldera', r: 2 },
    phoenixkoi: { name: 'Phoenix Koi',   icon: '🐟', z: 'caldera', r: 3 }, magmaking: { name: 'Magma King',  icon: '🐟', z: 'caldera', r: 3, if: { storm: 1 } },
  };
  const TROPHY_IDS = Object.keys(TROPHIES);
  const T_TIERS = [{ id: 'b', name: 'Bronze', icon: '🥉', w: 85, xp: 1 }, { id: 's', name: 'Silver', icon: '🥈', w: 12, xp: 3 }, { id: 'g', name: 'Gold', icon: '🥇', w: 2.7, xp: 10 }, { id: 'd', name: 'Diamond', icon: '💎', w: 0.3, xp: 40 }];
  const T_PITY = { g: 120, d: 700 };   /* catches of a species without that tier before it is guaranteed */
  const T_RW = [40, 15, 5, 1];
  const trophyCount = (f) => TROPHY_IDS.reduce((a, id) => a + ((f.tro && f.tro[id]) || [0, 0, 0, 0]).filter((n) => n > 0).length, 0);

  // ---------------- gear ----------------
  // cost: Shells · mats: { item: n } · lv: Fishing level · col: [item, collection tier] needed
  const RODS = {
    twig:      { name: 'Twig Rod',         icon: '🎣', lv: 0,  cost: 0,        fs: 0,   scc: 0,  dmg: 8,    range: 14, parts: false },
    reed:      { name: 'Reed Rod',         icon: '🎣', lv: 3,  cost: 150,      fs: 10,  scc: 1,  dmg: 14,   range: 16, parts: true, mats: { seagrass: 10 } },
    angler:    { name: "Angler's Rod",     icon: '🎣', lv: 8,  cost: 1200,     fs: 25,  scc: 3,  dmg: 26,   range: 18, parts: true, mats: { chitin: 20, ink: 20 }, col: ['cod', 2] },
    champion:  { name: 'Champion Rod',     icon: '🎣', lv: 15, cost: 9000,     fs: 45,  scc: 5,  dmg: 48,   range: 20, parts: true, mats: { fang: 30, hide: 15 }, col: ['mudfish', 3] },
    legend:    { name: 'Legend Rod',       icon: '🎣', lv: 20, cost: 45000,    fs: 65,  scc: 7,  dmg: 85,   range: 22, parts: true, mats: { coral: 60, glowscale: 20 }, col: ['lilykoi', 2] },
    tidebreaker:{ name: 'Tidebreaker Rod', icon: '🔱', lv: 24, cost: 160000,   fs: 85,  scc: 9,  dmg: 135,  range: 24, parts: true, mats: { sharktooth: 40, pearl: 25 }, col: ['snapper', 3] },
    cinder:    { name: 'Cinder Rod',       icon: '🔥', lv: 27, cost: 400000,   fs: 40,  scc: 4,  dmg: 220,  range: 18, parts: true, lava: true, mats: { obsidian: 10 } },
    magma:     { name: 'Magma Rod',        icon: '🔥', lv: 32, cost: 1500000,  fs: 80,  scc: 7,  dmg: 380,  range: 20, parts: true, lava: true, mats: { cinder: 60, obsidian: 40 }, col: ['embercarp', 2] },
    inferno:   { name: 'Inferno Rod',      icon: '🔥', lv: 38, cost: 6000000,  fs: 120, scc: 10, dmg: 650,  range: 22, parts: true, lava: true, mats: { magmacore: 40, ashes: 30 }, col: ['magmafish', 3] },
    pyreheart: { name: 'Pyreheart Rod',    icon: '☄️', lv: 45, cost: 30000000, fs: 160, scc: 14, dmg: 1100, range: 24, parts: true, lava: true, mats: { stormscale: 2, magmawfang: 1, magmacore: 100 }, col: ['cinderscale', 4] },
  };
  const ROD_IDS = Object.keys(RODS);
  const ARMOR_SLOTS = ['head', 'chest', 'legs', 'feet'], SLOT_NAME = { head: 'Helmet', chest: 'Chestplate', legs: 'Leggings', feet: 'Boots' };
  const SLOT_K = { head: 0.2, chest: 0.35, legs: 0.28, feet: 0.17 };   /* each piece's share of the set's stats */
  // set totals (all 4 pieces) + full-set bonus
  const ARMOR = {
    deckhand: { name: 'Deckhand',     icon: '🧥', lv: 0,  cost: 120,      hp: 40,   def: 15,  scc: 0, fs: 4,  mats: { seagrass: 4 }, set: { fs: 6, text: '+6 Fishing Speed' } },
    wader:    { name: 'Marsh Wader',  icon: '🥾', lv: 8,  cost: 2400,     hp: 120,  def: 45,  scc: 2, fs: 8,  mats: { hide: 3, bogmoss: 10 }, set: { tc: 2, text: '+2 Treasure Chance' } },
    coralplate:{ name: 'Coralplate',  icon: '🪸', lv: 18, cost: 30000,    hp: 320,  def: 110, scc: 4, fs: 10, mats: { coral: 25, pearl: 3 }, set: { def: 60, text: '+60 Defense' } },
    sharkskin:{ name: 'Sharkskin',    icon: '🦈', lv: 24, cost: 120000,   hp: 520,  def: 170, scc: 6, fs: 12, mats: { sharktooth: 15, finbone: 10 }, set: { scc: 3, text: '+3 Sea Creature Chance' } },
    cinderhide:{ name: 'Cinderhide',  icon: '🔥', lv: 30, cost: 800000,   hp: 900,  def: 260, scc: 6, fs: 15, mats: { cinder: 30, obsidian: 20 }, set: { hp: 400, text: '+400 Health in lava' } },
    magmaforged:{ name: 'Magmaforged',icon: '🌋', lv: 45, cost: 12000000, hp: 2200, def: 480, scc: 10, fs: 20, mats: { magmacore: 30, magmawfang: 1 }, set: { dmg: 0.25, text: '+25% harpoon damage' } },
  };
  const ARMOR_IDS = Object.keys(ARMOR);
  const armorPieceCost = (id, slot) => Math.round(ARMOR[id].cost * SLOT_K[slot] * 4 / 4);
  const EQUIP_SLOTS = ['neck', 'cloak', 'belt', 'gloves'], EQUIP_NAME = { neck: 'Necklace', cloak: 'Cloak', belt: 'Belt', gloves: 'Gloves' };
  // per-piece stats (each slot gets them; the slot flavours one stat)
  const EQUIP = {
    driftwood:{ name: 'Driftwood',  icon: '🪵', lv: 5,  cost: 600,      hp: 15,  def: 5,  fs: 3,  scc: 0.5, fw: 1, mats: { driftwood: 4 } },
    mirewoven:{ name: 'Mirewoven',  icon: '🧶', lv: 12, cost: 7000,     hp: 40,  def: 12, fs: 5,  scc: 1,   fw: 2, mats: { bogmoss: 20, fang: 6 } },
    pearlshine:{ name: 'Pearlshine',icon: '⚪', lv: 20, cost: 60000,    hp: 90,  def: 25, fs: 7,  scc: 1.5, fw: 3, mats: { pearl: 8 } },
    emberlink:{ name: 'Emberlink',  icon: '🔗', lv: 35, cost: 1800000,  hp: 220, def: 55, fs: 10, scc: 2,   fw: 4, mats: { magmacore: 8, ashes: 6 } },
    gillflare:{ name: 'Gillflare',  icon: '🌟', lv: 50, cost: 20000000, hp: 500, def: 110,fs: 14, scc: 3,   fw: 6, mats: { stormscale: 1, pyreheart: 1 } },
  };
  const EQUIP_IDS = Object.keys(EQUIP);
  const SLOT_FLAVOR = { neck: 'scc', cloak: 'hp', belt: 'def', gloves: 'fs' };   /* that stat x2 on this slot */
  const CHARMS = {
    quickreel:{ name: 'Quickreel Charm',   icon: '⏱️', lv: 3,  cost: 400,     fs: 10,  desc: '+10 Fishing Speed' },
    clover:   { name: 'Lucky Clover Charm',icon: '🍀', lv: 5,  cost: 900,     tc: 2,   desc: '+2 Treasure Chance' },
    owl:      { name: 'Wise Owl Charm',    icon: '🦉', lv: 10, cost: 5000,    fw: 10,  desc: '+10 Fishing Wisdom' },
    froggy:   { name: 'Froggy Charm',      icon: '🐸', lv: 15, cost: 20000,   tfc: 3,  desc: '+3 Trophy Fish Chance' },
    tooth:    { name: 'Shark Tooth Charm', icon: '🦷', lv: 18, cost: 50000,   scc: 2,  desc: '+2 Sea Creature Chance', mats: { sharktooth: 5 } },
    twinhook: { name: 'Twinhook Charm',    icon: '🪝', lv: 22, cost: 150000,  dhc: 2,  desc: '+2 Double Hook Chance', mats: { pearl: 10 } },
    ember:    { name: 'Ember Charm',       icon: '🔥', lv: 30, cost: 1000000, scc: 3, fw: 5, lavaOnly: true, desc: '+3 Sea Creature Chance and +5 Wisdom in lava', mats: { cinder: 20 } },
    abyss:    { name: 'Abyss Charm',       icon: '🌀', lv: 40, cost: 8000000, dhc: 3, scc: 2, desc: '+3 Double Hook, +2 Sea Creature Chance', mats: { magmacore: 25 } },
  };
  const CHARM_IDS = Object.keys(CHARMS);
  // pets: per level (1..50) stats · xp: half of your Fishing XP goes to the active pet
  const PETS = {
    otter:    { name: 'Otter',      icon: '🦦', lv: 3,  cost: 800,     per: { fs: 0.6 },              desc: '+0.6 Fishing Speed per level' },
    pelican:  { name: 'Pelican',    icon: '🦩', lv: 8,  cost: 6000,    per: { tc: 0.08, fw: 0.1 },    desc: '+0.08 Treasure Chance, +0.1 Wisdom per level' },
    seal:     { name: 'Seal',       icon: '🦭', lv: 14, cost: 30000,   per: { scc: 0.1, hp: 4 },      desc: '+0.1 Sea Creature Chance, +4 Health per level' },
    axolotl:  { name: 'Axolotl',    icon: '🦎', lv: 16, cost: 60000,   per: { tfc: 0.12, fs: 0.2 },   desc: '+0.12 Trophy Chance, +0.2 Fishing Speed per level' },
    turtle:   { name: 'Sea Turtle', icon: '🐢', lv: 22, cost: 200000,  per: { def: 3, hp: 8 },        desc: '+3 Defense, +8 Health per level' },
    salamander:{ name: 'Fire Salamander', icon: '🦎', lv: 28, cost: 1500000, per: { scc: 0.12, dhc: 0.04, fw: 0.2 }, lavaOnly: true, desc: 'In lava: +0.12 Sea Creature, +0.04 Double Hook, +0.2 Wisdom per level' },
  };
  const PET_IDS = Object.keys(PETS), PET_MAX = 50;
  const PET_REQ = [0]; for (let L = 1; L < PET_MAX; L++) PET_REQ[L] = Math.round(200 * Math.pow(1.22, L - 1));
  const petLevel = (xp) => { let L = 1, need = 0; while (L < PET_MAX && (xp || 0) >= need + PET_REQ[L]) { need += PET_REQ[L]; L++; } return L; };

  // ---------------- rod parts (the Rigger in Mudreed Marsh) ----------------
  const PARTS = {
    // 🪝 hooks: change WHICH creature bites (weights)
    hotspothook: { slot: 'hook', name: 'Hotspot Hook',  icon: '🔆', lv: 6,  cost: 2000,    desc: 'Hotspot-only creatures bite 3x as often',            hot: 3 },
    rarehook:    { slot: 'hook', name: 'Deepdweller Hook', icon: '🪝', lv: 12, cost: 15000, desc: 'Rare creatures (low weight) bite 2x as often',        rare: 2 },
    eventhook:   { slot: 'hook', name: 'Festival Hook', icon: '🎪', lv: 10, cost: 8000,    desc: 'Event creatures bite 3x as often',                    ev: 3 },
    trophyhook:  { slot: 'hook', name: 'Trophy Hook',   icon: '🏆', lv: 15, cost: 25000,   desc: '+8 Trophy Fish Chance',                               tfc: 8 },
    // 🧵 lines: flat stats anywhere
    silkline:    { slot: 'line', name: 'Silk Line',     icon: '🧵', lv: 4,  cost: 1200,    desc: '+15 Fishing Speed',  fs: 15 },
    titanline:   { slot: 'line', name: 'Titan Line',    icon: '🪢', lv: 12, cost: 18000,   desc: '+4 Sea Creature Chance', scc: 4 },
    twinline:    { slot: 'line', name: 'Twin Line',     icon: '➰', lv: 18, cost: 60000,   desc: '+4 Double Hook Chance', dhc: 4 },
    goldline:    { slot: 'line', name: 'Gilded Line',   icon: '✨', lv: 9,  cost: 9000,    desc: '+4 Treasure Chance', tc: 4 },
    // ⚓ sinkers: perks
    stingy:      { slot: 'sinker', name: 'Stingy Sinker',  icon: '🪙', lv: 6,  cost: 3000,  desc: '40% chance to keep your bait',      save: 0.4 },
    bountysinker:{ slot: 'sinker', name: 'Bounty Sinker',  icon: '🎁', lv: 10, cost: 10000, desc: '25% chance of a bonus island material on every catch', mat: 0.25 },
    hotsinker:   { slot: 'sinker', name: 'Hotspot Sinker', icon: '🔥', lv: 14, cost: 30000, desc: 'Hotspot buffs x2',                  hotK: 2 },
    deepsinker:  { slot: 'sinker', name: 'Lead Sinker',    icon: '⚓', lv: 20, cost: 80000, desc: '+15% Fishing XP',                   fw: 15 },
  };
  const PART_IDS = Object.keys(PARTS), PART_SLOTS = ['hook', 'line', 'sinker'];
  // bait: consumed one per catch (sold in bundles of 10)
  const BAITS = {
    worm:    { name: 'Worm',        icon: '🪱', lv: 0,  cost: 20,    fs: 15,  desc: '+15 Fishing Speed' },
    glowworm:{ name: 'Glowworm',    icon: '💡', lv: 5,  cost: 80,    scc: 4,  desc: '+4 Sea Creature Chance' },
    shiny:   { name: 'Shiny Lure',  icon: '💎', lv: 7,  cost: 120,   tc: 6,   desc: '+6 Treasure Chance' },
    wise:    { name: 'Wise Bait',   icon: '📘', lv: 10, cost: 200,   fw: 15,  desc: '+15 Fishing Wisdom' },
    frogbait:{ name: 'Frog Bait',   icon: '🦗', lv: 15, cost: 400,   tfc: 6,  desc: '+6 Trophy Fish Chance' },
    stormbait:{ name: 'Storm Bait', icon: '⚡', lv: 20, cost: 900,   storm: 3, scc: 2, desc: 'Storm creatures 3x, +2 Sea Creature Chance' },
    emberbait:{ name: 'Ember Bait', icon: '🔥', lv: 27, cost: 3000,  scc: 6, fs: 10, lavaOnly: true, desc: 'In lava: +6 Sea Creature Chance, +10 Fishing Speed' },
  };
  const BAIT_IDS = Object.keys(BAITS);

  // ---------------- 🧭 crew (quests -> permanent stats + boat routes) ----------------
  // need(f, lv): [have, goal] progress · bonus stats (account-wide, forever)
  const st = (f, k) => (f.st && f.st[k]) || 0;
  const CREW = {
    brine:  { name: 'Captain Brine',     icon: '🧔', role: 'Skipper: sails you to Mudreed Marsh', quest: 'Reach Fishing 5 and catch 40 fish',   ok: (f, lv) => lv >= 5 && st(f, 'fish') >= 40, prog: (f, lv) => `Lv ${Math.min(lv, 5)}/5 · fish ${Math.min(st(f, 'fish'), 40)}/40`, bonus: { fs: 5 }, btext: '+5 Fishing Speed · boat to the Marsh' },
    nettie: { name: 'Nettie Netmaker',   icon: '👩‍🔧', role: 'Builds 🛟 Net Buoys for your harbour', quest: 'Fish up 15 treasures',             ok: (f) => st(f, 'treasure') >= 15, prog: (f) => `${Math.min(st(f, 'treasure'), 15)}/15 treasures`, bonus: { tc: 1 }, btext: '+1 Treasure Chance · unlocks Net Buoys' },
    gill:   { name: 'Old Gill',          icon: '👴', role: 'Knows where the big ones bite',        quest: 'Kill 40 Mudreed Marsh sea creatures', ok: (f) => st(f, 'k_marsh') >= 40, prog: (f) => `${Math.min(st(f, 'k_marsh'), 40)}/40 Marsh kills`, bonus: { scc: 2 }, btext: '+2 Sea Creature Chance' },
    coralie:{ name: 'Coralie the Diver', icon: '🤿', role: 'Charts the reef: route to Lilyglass Lagoon', quest: 'Reach Fishing 15 and defeat a Bog Hag', ok: (f, lv) => lv >= 15 && ((f.best && f.best.boghag) || 0) >= 1, prog: (f, lv) => `Lv ${Math.min(lv, 15)}/15 · Bog Hag ${Math.min((f.best && f.best.boghag) || 0, 1)}/1`, bonus: { dhc: 1 }, btext: '+1 Double Hook Chance · route to the Lagoon (with 3 crew)' },
    kelp:   { name: 'Professor Kelp',    icon: '🧑‍🔬', role: 'Studies everything you catch',      quest: 'Reach 20 Bestiary tiers',             ok: (f) => bestTiersTotal(f) >= 20, prog: (f) => `${Math.min(bestTiersTotal(f), 20)}/20 tiers`, bonus: { fw: 10 }, btext: '+10 Fishing Wisdom' },
    jack:   { name: 'Ember Jack',        icon: '👨‍🚒', role: 'Fireproofs your boat: route to Ember Caldera', quest: 'Reach Fishing 27 and catch 20 Lilyglass trophies', ok: (f, lv) => lv >= 27 && st(f, 't_lagoon') >= 20, prog: (f, lv) => `Lv ${Math.min(lv, 27)}/27 · trophies ${Math.min(st(f, 't_lagoon'), 20)}/20`, bonus: { fs: 10 }, btext: '+10 Fishing Speed · route to the Caldera' },
    mira:   { name: 'Mira Stormwatch',   icon: '🧝', role: 'Reads the sky over the caldera',      quest: 'Defeat the Stormcoil Leviathan',      ok: (f) => ((f.best && f.best.stormcoil) || 0) >= 1, prog: (f) => `${Math.min((f.best && f.best.stormcoil) || 0, 1)}/1`, bonus: { scc: 2, dhc: 1 }, btext: '+2 Sea Creature, +1 Double Hook' },
  };
  const CREW_IDS = Object.keys(CREW);
  const crewN = (f) => CREW_IDS.filter((id) => f.crew && f.crew[id]).length;
  /* can you sail there? (Harbor always; Marsh: level 5 + Captain Brine; Lagoon: level 15 + 3 crew incl. Coralie; Caldera: 27 + Ember Jack) */
  function canSail(f, lv, zid) {
    const Z = zoneOf(zid), c = f.crew || {};
    if (lv < Z.lv) return `Needs Fishing ${Z.lv}`;
    if (zid === 'marsh' && !c.brine) return 'Recruit Captain Brine first (Crew tab)';
    if (zid === 'lagoon' && (!c.coralie || crewN(f) < 3)) return 'Needs Coralie the Diver and 3 crewmates';
    if (zid === 'caldera' && !c.jack) return 'Recruit Ember Jack first';
    return null;
  }

  // ---------------- 🛟 net buoys (Nettie): offline catches ----------------
  const BUOY = { max: 6, cost: (n) => Math.round(2500 * Math.pow(3, n)), upCost: (lv) => Math.round(6000 * Math.pow(3.2, lv - 1)), maxLv: 6, perHour: (lv) => 24 * lv, cap: 12 * 3600 };
  /* the best island your buoys can fish: harbor/marsh/lagoon (no lava) */
  const buoyZone = (f) => (f.crew && f.crew.coralie && crewN(f) >= 3 ? 'lagoon' : f.crew && f.crew.brine ? 'marsh' : 'harbor');

  // ---------------- player save ----------------
  const newFish = () => ({ xp: 0, shells: 0, zone: 'harbor', rod: 'twig', rods: { twig: 1 }, armor: {}, arm: {}, equip: {}, eq: {}, charms: {}, pets: {}, pet: null,
    parts: {}, rig: {}, bag: { worm: 10 }, bait: 'worm', inv: {}, col: {}, best: {}, tro: {}, pity: {}, crew: {}, buoys: { n: 0, lv: 1, at: 0 }, st: {}, seen: 0 });

  // ---------------- stats ----------------
  // ctx: { zone, hot, weather, ev, bait (id or null) } -> every stat. lava: the island is lava (lava-only bonuses).
  function stats(f, ctx = {}) {
    const lv = levelOf(f.xp), Z = zoneOf(ctx.zone || f.zone), lava = Z.liquid === 'lava', R = RODS[f.rod] || RODS.twig;
    const s = { fs: 0.5 * (lv - 1), scc: 4, dhc: 0, tc: 1, tfc: Z.trophy ? 5 : 0, fw: 0, hp: 100 + lv, def: 0, dmg: R.dmg, dmgK: 1, range: R.range, save: 0, matCh: 0, hotK: 1, w: { hot: 1, rare: 1, ev: 1, storm: 1 } };
    const add = (o, k = 1) => { for (const q of ['fs', 'scc', 'dhc', 'tc', 'tfc', 'fw', 'hp', 'def']) if (o[q]) s[q] += o[q] * k; };
    s.fs += R.fs; s.scc += R.scc;
    // armor: owned pieces you wear (f.arm[slot] = set id)
    const sets = {};
    for (const sl of ARMOR_SLOTS) { const id = f.arm && f.arm[sl]; const A = id && ARMOR[id]; if (!A) continue; add(A, SLOT_K[sl]); sets[id] = (sets[id] || 0) + 1; }
    for (const [id, n] of Object.entries(sets)) if (n >= 4) { const B = ARMOR[id].set; if (B.hp && id === 'cinderhide' && !lava) continue; add(B); if (B.dmg) s.dmgK += B.dmg; }
    for (const sl of EQUIP_SLOTS) { const id = f.eq && f.eq[sl]; const E = id && EQUIP[id]; if (!E) continue; add(E); const fl = SLOT_FLAVOR[sl]; if (E[fl]) s[fl] += E[fl]; }
    for (const id of CHARM_IDS) if (f.charms && f.charms[id]) { const C = CHARMS[id]; if (C.lavaOnly && !lava) continue; add(C); }
    if (f.pet && PETS[f.pet] && f.pets && f.pets[f.pet] !== undefined) { const P = PETS[f.pet]; if (!P.lavaOnly || lava) add(P.per, petLevel(f.pets[f.pet])); }
    for (const id of CREW_IDS) if (f.crew && f.crew[id]) add(CREW[id].bonus);
    const rig = (R.parts && f.rig) || {};
    for (const sl of PART_SLOTS) { const P = PARTS[rig[sl]]; if (!P) continue; add(P); if (P.save) s.save += P.save; if (P.mat) s.matCh += P.mat; if (P.hotK) s.hotK = P.hotK; if (P.hot) s.w.hot *= P.hot; if (P.rare) s.w.rare *= P.rare; if (P.ev) s.w.ev *= P.ev; }
    const B = ctx.bait !== undefined ? BAITS[ctx.bait] : BAITS[f.bait]; if (B && (!B.lavaOnly || lava) && (ctx.bait !== undefined || (f.bag && f.bag[f.bait] > 0))) { add(B); if (B.storm) s.w.storm *= B.storm; }
    // bestiary: +2 health per tier · trophies: +1 health per (species, tier), +1 Trophy Chance per 4
    s.hp += 2 * bestTiersTotal(f); const tn = trophyCount(f); s.hp += tn; s.tfc += Math.floor(tn / 4);
    if (ctx.weather && WEATHER[ctx.weather].scc && !lava) s.scc += WEATHER[ctx.weather].scc;
    if (ctx.ev && EVENTS[ctx.ev] && !lava) { s.scc += EVENTS[ctx.ev].scc || 0; s.fs += EVENTS[ctx.ev].fs || 0; }
    if (ctx.hot) { s.fs += HOT.fs * s.hotK; s.scc += HOT.scc * s.hotK; s.tc += HOT.tc * s.hotK; }
    if (!Z.trophy) s.tfc = 0;
    s.cap = Z.cap; s.lv = lv;
    return s;
  }
  /* the wait before a bite: base 50-300 ticks (2.5-15 s), minus Fishing Speed (capped per island) */
  const waitMs = (fs, cap, rnd = Math.random) => Math.max(800, Math.round((50 + rnd() * 250) * Math.max(0.04, 1 - Math.min(fs, cap) / 300) * TICK));
  const xpGain = (base, fw) => base * (1 + fw / 100);
  /* harpoon: hits on every creature its line passes through (pierce), nearest first */
  function harpoonHits(px, py, yaw, look, ents, range, eye = 1.6) {
    const cl = Math.cos(look), dx = -Math.sin(yaw) * cl, dy = -Math.cos(yaw) * cl, dz = Math.sin(look), out = [];
    for (const e of ents) { const C = CREATURES[e.k]; if (!C) continue; const r = C.sz * 0.75 + 0.35, cz = C.sz * 0.45;
      const ox = e.x - px, oy = e.y - py, oz = cz - eye, t = ox * dx + oy * dy + oz * dz; if (t < 0 || t > range) continue;
      const qx = ox - dx * t, qy = oy - dy * t, qz = oz - dz * t; if (qx * qx + qy * qy + qz * qz <= r * r) out.push([t, e]); }
    return out.sort((a, b) => a[0] - b[0]);
  }
  const harpoonRate = 2.6, PIERCE = 3;
  const towerMult = (lv) => 1 + 0.01 * Math.max(0, (lv || 1) - 1);   /* 🏙️ Angler Mastery: +1% tower sales per Fishing level (+59% at 60) */
  /* 🎣 THE FIGHT (quick time event) after you hook something that is not a sea creature.
     A row of key prompts: each one shows a ring that shrinks onto the target; press its key while the ring is on it.
     plan: { steps: [[key, hitAt ms, ring ms]], win (± ms for a hit), perf (± ms for a perfect), miss (misses you may make), end (ms) }.
     Harder for trophies and treasure, faster on later islands; Fishing level widens the window and gives a spare miss at 20 and 45. */
  const FIGHT_KEYS = ['A', 'D', 'W', 'S', 'SPACE'];
  const FIGHT_HINT = { A: '⬅️ It pulls right: pull LEFT', D: '➡️ It pulls left: pull RIGHT', W: '⬆️ It dives: pull UP', S: '⬇️ It jumps: dip DOWN', SPACE: '💥 YANK!' };
  function fightPlan(kind, zi, lv, rnd = Math.random) {
    const n = kind === 'trophy' ? 6 : kind === 'treasure' ? 4 + (zi >= 2 ? 1 : 0) : 3 + (zi >= 2 ? 1 : 0) + (rnd() < 0.3 ? 1 : 0);
    const ring = Math.max(520, 980 - zi * 90 - (kind === 'trophy' ? 140 : kind === 'treasure' ? 60 : 0)), keys = zi === 0 ? 3 : 5, steps = [];
    let t = 700; for (let i = 0; i < n; i++) { t += ring; steps.push([FIGHT_KEYS[Math.floor(rnd() * keys)], t, ring]); t += 260 + Math.round(rnd() * 240); }
    const win = Math.round(150 + Math.min(90, (lv || 1) * 1.6)), miss = 1 + ((lv || 1) >= 20 ? 1 : 0) + ((lv || 1) >= 45 ? 1 : 0);
    return { steps, win, perf: Math.round(win * 0.4), miss, end: steps[n - 1][1] + win };
  }
  /* a fight you won: perfects add XP and Shells (+5% each, +25% more when every prompt was perfect) */
  const fightBonus = (hits) => { const p = hits.filter((h) => h === 2).length; return 1 + 0.05 * p + (p === hits.length ? 0.25 : 0); };
  const condOk = (c, ctx) => !c || ((!c.rain || ctx.weather === 'rain' || ctx.weather === 'storm') && (!c.storm || ctx.weather === 'storm') && (!c.hot || ctx.hot) && (!c.ev || ctx.ev === c.ev));

  return { TICK, MAX_LV, MAX_ENTS, REEL_WINDOW, REEL_EARLY, XP_REQ, XP_AT, levelOf, ZONES, ZONE_IDS, zoneOf, onLand, isWater, clampLand, W, D0,
    WEATHER, weatherAt, EVENTS, EVENT_IDS, eventAt, nextEventAt, HOT, hotspots, inHot, hash, ITEMS, ITEM_IDS, COL_TIERS, colTier,
    CREATURES, CREATURE_IDS, BEST_TIERS, bestTier, bestTiersTotal, TROPHIES, TROPHY_IDS, T_TIERS, T_PITY, T_RW, trophyCount,
    RODS, ROD_IDS, ARMOR, ARMOR_IDS, ARMOR_SLOTS, SLOT_NAME, SLOT_K, armorPieceCost, EQUIP, EQUIP_IDS, EQUIP_SLOTS, EQUIP_NAME, SLOT_FLAVOR,
    CHARMS, CHARM_IDS, PETS, PET_IDS, PET_MAX, PET_REQ, petLevel, PARTS, PART_IDS, PART_SLOTS, BAITS, BAIT_IDS, CREW, CREW_IDS, crewN, canSail,
    BUOY, buoyZone, newFish, stats, waitMs, xpGain, harpoonHits, harpoonRate, PIERCE, towerMult, condOk, FIGHT_KEYS, FIGHT_HINT, fightPlan, fightBonus };
});
