// Shared rules for Crazy Tycoon World v3, loaded by the Node server and the browser client.
// The world is infinite and procedural: 32x32-tile chunks grouped into 8x8-chunk districts.
(function (root, factory) {
  const G = factory();
  if (typeof module === 'object' && module.exports) module.exports = G;
  else root.G = G;
})(typeof self !== 'undefined' ? self : this, function () {
  const TICK_MS = 333, TICK = TICK_MS / 1000;
  const CHUNK = 32, DISTRICT = 8;          // tiles per chunk, chunks per district
  const DTILES = CHUNK * DISTRICT;         // 256 tiles per district side
  const AOI = 2;                           // chunk radius a client is subscribed to
  const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const ck = (cx, cy) => cx + ',' + cy;
  const parseCk = (k) => k.split(',').map(Number);
  const chunkOf = (x, y) => [Math.floor(x / CHUNK), Math.floor(y / CHUNK)];
  const districtOfChunk = (cx, cy) => [Math.floor(cx / DISTRICT), Math.floor(cy / DISTRICT)];
  const dk = (dx, dy) => dx + ':' + dy;
  function isHubChunk(cx, cy) {
    const [dx, dy] = districtOfChunk(cx, cy), lx = cx - dx * DISTRICT, ly = cy - dy * DISTRICT;
    return dx === 0 && dy === 0 && lx >= 2 && lx <= 5 && ly >= 2 && ly <= 5;   // the Capital (4x4 chunks) is the only hub
  }
  /* 🛣️ Streets: every third chunk row and column is a street nobody can build on, so towers stand in 2x2 blocks
     with a 40-tile avenue around each block (32-tile street chunk + the 4-tile yards on both sides). */
  const ROAD_EVERY = 3, ROAD_W = 12, WALK_W = 2;   /* road 12 tiles wide in the middle of the street chunk, 2-tile sidewalks */
  const mod3 = (v) => ((v % ROAD_EVERY) + ROAD_EVERY) % ROAD_EVERY;
  const isRoadChunk = (cx, cy) => !isHubChunk(cx, cy) && (mod3(cx) === ROAD_EVERY - 1 || mod3(cy) === ROAD_EVERY - 1);
  /* what lies at local tile (lx, ly) of a street chunk: 0 verge (grass), 1 sidewalk, 2 road */
  function roadAt(cx, cy, lx, ly) {
    const a = (CHUNK - ROAD_W) / 2, b = a + ROAD_W, band = (v) => (v >= a && v < b ? 2 : v >= a - WALK_W && v < b + WALK_W ? 1 : 0);
    return Math.max(mod3(cx) === ROAD_EVERY - 1 ? band(lx) : 0, mod3(cy) === ROAD_EVERY - 1 ? band(ly) : 0);
  }
  // Hub sites (world tile coords) for a district
  function hubSites(dx, dy) {
    if (dx === 0 && dy === 0) {   // the Capital: 128x128 tiles, three Great Works around a big plaza
      const ox = 2 * CHUNK, oy = 2 * CHUNK, c = { x: ox + 64, y: oy + 64 };
      return { capital: true, ox, oy, size: 128, center: c, market: { x: c.x - 26, y: c.y + 36 }, board: { x: c.x + 26, y: c.y + 36 }, spawn: { x: c.x, y: c.y + 48 },
        works: { spire: { x: c.x, y: c.y - 42 }, rail: { x: c.x - 42, y: c.y - 2 }, forge: { x: c.x + 42, y: c.y - 2 } } };
    }
    const ox = dx * DTILES + 3 * CHUNK, oy = dy * DTILES + 3 * CHUNK; // hub = 64x64 tiles
    return { ox, oy, size: 64, center: { x: ox + 32, y: oy + 32 }, market: { x: ox + 16, y: oy + 32 }, board: { x: ox + 48, y: oy + 32 }, spawn: { x: ox + 32, y: oy + 50 } };
  }
  // Spiral order for opening districts: 0,0 then rings outward
  function spiral(n) {
    if (n === 0) return [0, 0];
    let x = 0, y = 0, dx = 1, dy = 0, seg = 1, segPassed = 0, turns = 0;
    for (let i = 0; i < n; i++) {
      x += dx; y += dy; segPassed++;
      if (segPassed === seg) { segPassed = 0; [dx, dy] = [-dy, dx]; turns++; if (turns % 2 === 0) seg++; }
    }
    return [x, y];
  }
  const SYL_A = ['Copper', 'Iron', 'Gold', 'Ember', 'Frost', 'Sun', 'Moon', 'Coal', 'Glass', 'Steel', 'Thunder', 'Willow', 'Raven', 'Amber', 'Stone', 'Silver'];
  const SYL_B = ['hollow', 'ridge', 'vale', 'ford', 'haven', 'reach', 'field', 'mere', 'crest', 'wick', 'gate', 'brook', 'fall', 'stead', 'moor', 'port'];
  function districtName(i) { if (i === 0) return 'Capital'; const h = (i * 2654435761) >>> 0; return SYL_A[h % 16] + SYL_B[(h >>> 8) % 16]; }

  // ---------------- Procedural terrain ----------------
  function hash2(x, y, s) { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 982451653)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
  function vnoise(x, y, s) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  const fbm = (x, y, s) => vnoise(x, y, s) * 0.6 + vnoise(x * 2.1, y * 2.1, s + 7) * 0.3 + vnoise(x * 4.3, y * 4.3, s + 13) * 0.1;
  const RAWS = ['iron_ore', 'copper_ore', 'coal', 'sand'];
  // Returns { biome (index), dep (0 none, 1..4 = RAWS index+1) }
  function tileInfo(x, y) {
    const [cx, cy] = chunkOf(x, y);
    if (isHubChunk(cx, cy)) return { biome: 4, dep: 0 };
    const b = fbm(x / 90, y / 90, 1), m = fbm(x / 70, y / 70, 2);
    const biome = m > 0.6 ? 2 : b > 0.6 ? 3 : b < 0.42 ? 1 : 0;
    // Ore deposits were replaced by the Dropper Tower; terrain is now scenery only.
    return { biome, dep: 0 };
  }
  // Chunk tile data: two Uint8Arrays [biome, dep] of CHUNK*CHUNK
  function chunkTiles(cx, cy) {
    const biome = new Uint8Array(CHUNK * CHUNK), dep = new Uint8Array(CHUNK * CHUNK);
    for (let ly = 0; ly < CHUNK; ly++) for (let lx = 0; lx < CHUNK; lx++) {
      const t = tileInfo(cx * CHUNK + lx, cy * CHUNK + ly); biome[ly * CHUNK + lx] = t.biome; dep[ly * CHUNK + lx] = t.dep;
    }
    return { biome, dep };
  }
  // Vault sits at the centre of a player's homestead chunk (2x2 tiles)
  const vaultOf = (home) => ({ x: home[0] * CHUNK + 15, y: home[1] * CHUNK + 15, w: 2, h: 2, cx: home[0] * CHUNK + 16, cy: home[1] * CHUNK + 16 });
  const inVault = (v, x, y) => x >= v.x && x < v.x + 2 && y >= v.y && y < v.y + 2;

  // ---------------- Tower plots ----------------
  // Every player's plot is a multi-floor tower: a 24x24 interior inside their home chunk.
  // Floor 0 has the vault and a front door (south wall); an elevator pad links all floors.
  const TOWER = {
    size: 24, FH: 3.2,
    // Floors come in sets of 50. Topping out a set lets you Ascend (prestige) to unlock the next 50, up to 5 sets.
    SET: 50, MAX_ASC: 30, RUN: 10000,   /* run k (after k Ascensions) is 50 x (k+1) floors tall; absF = asc x RUN + floor */
    // cost to build floor index f (absolute): what a FINISHED floor used to cost: the old floor price plus 10 lines brought up
    // to the old floor requirement. Floors no longer need the one below to be complete, so the price carries that cost
    // (a much steeper curve); finishing floors is now optional and earns Floor Medals.
    floorCost: (f) => finishedFloorCost(f),
    // Dropper tiers: drop rate, and the chance each drop comes out "gilded" (worth GILD_MULT x when sold)
    tiers: [
      { name: 'Mk I', rate: 0.35, gild: 0 },     { name: 'Mk II', rate: 0.6, gild: 0.01 },  { name: 'Mk III', rate: 1.0, gild: 0.02 },
      { name: 'Mk IV', rate: 1.6, gild: 0.03 },  { name: 'Mk V', rate: 2.5, gild: 0.05 },   { name: 'Mk VI', rate: 3.6, gild: 0.07 },
      { name: 'Mk VII', rate: 5, gild: 0.09 },   { name: 'Mk VIII', rate: 7, gild: 0.12 },  { name: 'Mk IX', rate: 9.5, gild: 0.15 },
      { name: 'Mk X', rate: 12, gild: 0.2 },
    ],
    upgradeCost: (tier, owned) => upgradeCost('dropper', tier, owned),
  };
  const GILD_MULT = 2.5;
  // Conveyor tiers: how many tiles an item moves per sim tick (3 ticks a second)
  const BELT_TIERS = [
    { name: 'Conveyor', speed: 1, color: '#f5c542' }, { name: 'Fast Conveyor', speed: 2, color: '#ff4d4d' },
    { name: 'Express Conveyor', speed: 3, color: '#3b9bff' }, { name: 'Hyper Conveyor', speed: 4, color: '#c084fc' },
  ];
  // Colours for upgrade levels (the glowing band on upgraded machines)
  const TIER_COLORS = ['#94a3b8', '#4ade80', '#38bdf8', '#a78bfa', '#f472b6', '#facc15', '#fb923c', '#ef4444', '#e879f9', '#fff27a'];
  const UPGRADER_MAX_PASSES = 3;                       // an item can be boosted by at most this many Ore Upgraders
  const upgraderMult = (lv) => +(1.25 + 0.15 * lv).toFixed(2);
  const exportBonus = (lv) => 0.06 * lv;               // extra cash per shipped item, as a share of its sell price
  // Every upgradable machine: max level, cost curve, tier names and a one-line stat for the UI
  const UPGRADES = {
    dropper:   { max: 9, base: 720,   grow: 2.2,  tier: (l) => TOWER.tiers[l].name, stat: (l) => `${TOWER.tiers[l].rate} ore/s${TOWER.tiers[l].gild ? ` · ${Math.round(TOWER.tiers[l].gild * 100)}% gilded` : ''}` },
    belt:      { auto: true, max: 3, base: 48,    grow: 5,    tier: (l) => BELT_TIERS[l].name, stat: (l) => `${BELT_TIERS[l].speed * 3} tiles/s` },
    upgrader:  { max: 5, base: 3600,  grow: 2.6,  stat: (l) => `ore value ×${upgraderMult(l)}` },
    export:    { max: 5, base: 1440,   grow: 2.8,  stat: (l) => `+${Math.round(exportBonus(l) * 100)}% bonus cash per item` },
  };
  const canUpgrade = (k) => !!UPGRADES[k] && !UPGRADES[k].auto;   // conveyors aren't bought: they keep up with their dropper
  // Conveyor tier a dropper needs (a tier carries 3 x speed ore/s): belts upgrade themselves when the dropper does
  const beltTierFor = (dlv) => Math.max(0, Math.min(BELT_TIERS.length - 1, Math.ceil(TOWER.tiers[Math.min(dlv || 0, TOWER.tiers.length - 1)].rate / 3) - 1));
  const maxLevel = (k) => (UPGRADES[k] ? UPGRADES[k].max : 0);
  const tierName = (k, lv) => (UPGRADES[k] && UPGRADES[k].tier ? UPGRADES[k].tier(lv) : `Lv ${lv + 1}`);
  const tierStat = (k, lv) => (UPGRADES[k] ? UPGRADES[k].stat(lv) : '');
  // (owned is ignored now: more lines no longer make every dropper upgrade dearer)
  const upgradeCost = (k, lv, owned, f) => Math.round(UPGRADES[k].base * Math.pow(UPGRADES[k].grow, lv) * floorScale(f || 0));
  const levelOf = (m) => m.lv || 0;
  // What all the upgrades on a machine cost together (used for the 50% refund on removal)
  const upgradesSpent = (k, lv, owned) => { let c = 0; for (let l = 0; l < lv; l++) c += upgradeCost(k, l, owned); return c; };
  function footOf(home) {
    const x0 = home[0] * CHUNK + 4, y0 = home[1] * CHUNK + 4, S = TOWER.size;
    return { x0, y0, x1: x0 + S, y1: y0 + S, doorX0: x0 + 10, doorX1: x0 + 14, elev: { x: x0 + 1, y: y0 + 1 }, spawn: { x: x0 + 12, y: y0 + S - 1.5 } };
  }
  // ---------------- Conveyor lines ----------------
  // There is no free building. Every floor has 10 fixed line slots (5 rows x 2 halves). A line is
  // dropper -> 7 conveyors -> export dock, flowing east, and can take up to 2 Ore Upgraders in fixed spots.
  const LINES = {
    // 5 rows x 2 columns, 3 free tiles between rows and a 4-wide centre aisle (the vault sits in it on the ground floor).
    // Each line's upgrade console stands on the tile row just south of it, at the dropper end.
    ROWS: [4, 8, 12, 16, 20], X0: [1, 14], LEN: 9, UPG_AT: [3, 5],
    OLD_ROWS: [4, 7, 10, 14, 17], OLD_X0: [2, 13],   // layout before linesV2 (save migration)
    get PER_FLOOR() { return this.ROWS.length * this.X0.length; },
  };
  /* slots fill the west column north → south, then the east column, so a floor's consoles stand in two straight rows (linesV3) */
  const LINE_SLOTS = []; for (const x0 of LINES.X0) for (const row of LINES.ROWS) LINE_SLOTS.push({ row, x0 });
  const V2_SLOTS = []; for (const row of LINES.ROWS) for (const x0 of LINES.X0) V2_SLOTS.push({ row, x0 });   /* the old zig-zag order (save migration) */
  // The machines of a fresh line in slot `slot` on floor f (tile coordinates)
  function lineMachines(F, f, slot, ore) {
    const S = LINE_SLOTS[slot], y = F.y0 + S.row, x = F.x0 + S.x0, out = [{ k: 'dropper', x, y, d: 0, f, r: ore }];
    for (let i = 1; i < LINES.LEN - 1; i++) out.push({ k: 'belt', x: x + i, y, d: 0, f });
    out.push({ k: 'export', x: x + LINES.LEN - 1, y, d: 0, f });
    return out;
  }
  // Which slot (if any) a tile belongs to, and the index along the line
  function slotAt(F, x, y) {
    const lx = x - F.x0, ly = y - F.y0;
    for (let i = 0; i < LINE_SLOTS.length; i++) { const S = LINE_SLOTS[i]; if (ly === S.row && lx >= S.x0 && lx < S.x0 + LINES.LEN) return { slot: i, at: lx - S.x0 }; }
    return null;
  }
  // Slots with a line on floor f
  // The next floor unlocks once every line slot on your current top floor is bought
  // A line's place in the whole tower: floor + slot/10. Every line is a step up from the one before it: its ore is worth
  // ORE_STEP^(slot/10) x the floor's ore, and its upgrades cost floorScale(linePos) (so line 10 costs more than line 1).
  const linePos = (home, m, asc) => { const sl = slotAt(footOf(home), m.x, m.y); return absF(asc, m.f) + (sl ? sl.slot : 0) / 10; };
  // floors past 50 in a run reuse that run's 50 ores, worth x1.3 per floor on top (so value keeps climbing smoothly from floor 50)
  const floorOreMult = (f) => Math.pow(ORE_STEP, TOWER.SET * Math.floor(Math.max(0, f || 0) / TOWER.SET));
  const lineValueMult = (slot, f) => Math.pow(ORE_STEP, (slot || 0) / 10) * floorOreMult(f);
  // The next floor needs this one COMPLETE (like a Roblox tycoon). Every line: its Dropper at the floor's Mk (IV on floors
  // 1-7, one tier higher every 7 floors), both Ore Upgraders in and upgraded (Lv 2+ from floor 9, +1 every 8 floors), and its
  // Export Dock upgraded (Lv 2 on floors 1-10, +1 every 10 floors). Levels shown to players are 1-based (lv 0 = "Lv 1").
  const floorReqLv = (f) => Math.min(UPGRADES.dropper.max, 3 + Math.floor(Math.max(0, f) / 7));
  const floorReqUpg = (f) => Math.min(UPGRADES.upgrader.max, Math.floor(Math.max(0, f) / 8));
  const floorReqExp = (f) => Math.min(UPGRADES.export.max, 1 + Math.floor(Math.max(0, f) / 10));
  function lineState(machines, F, f, slot) {
    const S0 = LINE_SLOTS[slot], y = F.y0 + S0.row, x0 = F.x0 + S0.x0; let d = null, e = null; const ups = [];
    for (const m of machines) if ((m.f || 0) === f && m.y === y && m.x >= x0 && m.x < x0 + LINES.LEN) { if (m.k === 'dropper') d = m; else if (m.k === 'upgrader') ups.push(levelOf(m)); else if (m.k === 'export') e = m; }
    const lv = d ? levelOf(d) : -1, need = floorReqLv(f), upgNeed = floorReqUpg(f), expNeed = floorReqExp(f), expLv = e ? levelOf(e) : -1;
    const upsOk = ups.filter((l) => l >= upgNeed).length;
    return { owned: !!d, lv, need, ups: ups.length, upsNeed: LINES.UPG_AT.length, upsOk, upgNeed, expLv, expNeed,
      ready: !!d && lv >= need && upsOk >= LINES.UPG_AT.length && expLv >= expNeed };
  }
  // one line of text for what a floor needs
  const floorReqText = (f) => `${TOWER.tiers[floorReqLv(f)].name} Dropper, ${LINES.UPG_AT.length} Ore Upgraders${floorReqUpg(f) ? ` at Lv ${floorReqUpg(f) + 1}` : ''} and an Export Dock at Lv ${floorReqExp(f) + 1}`;
  const topFloorReady = (p) => { const F = footOf(p.home), f = (p.floors || 1) - 1; let n = 0; for (let s = 0; s < LINES.PER_FLOOR; s++) if (lineState(p.machines || [], F, f, s).ready) n++; return n; };
  const topFloorLines = (p) => usedSlots(p.machines || [], footOf(p.home), (p.floors || 1) - 1).size;
  function usedSlots(machines, F, f) { const u = new Set(); for (const m of machines) if (m.k === 'dropper' && (m.f || 0) === f) { const s = slotAt(F, m.x, m.y); if (s && s.at === 0) u.add(s.slot); } return u; }
  // Everything on a floor costs in proportion to what its ore is worth, so every floor pays back on the same curve
  const COST_STEP = 1.06;   // costs grow this much faster than ore value per floor (2026-11-11: 1.125 -> 1.06 with side-mode bonuses made additive; sim: first Ascension ~190 h pure tower, ~65 h with a typical x3 side bonus)
  // Beginner ramp: everything costs 1/4 on floor 1, blending to full price by floor 12 (quick first purchases, like any tycoon)
  // Costs restart with every Ascension: they follow the floor WITHIN the current set (callers pass the absolute floor, absF)
  const setFloor = (f) => { const v = Math.max(0, f || 0); return v - Math.floor(v / TOWER.RUN) * TOWER.RUN; };   /* the floor within this run: costs keep climbing all the way up and restart each Ascension */
  const costRamp = (f) => 0.25 + 0.75 * Math.min(1, setFloor(f) / 12);
  const floorScale = (f) => Math.pow(ORE_STEP * COST_STEP, setFloor(f)) * costRamp(f);
  // Cost of the next line on floor f when it already has `n` lines
  // Line prices climb smoothly through the whole tower: each line ~4% dearer than the last, floor after floor (no resets)
  const lineCost = (f, n) => Math.round(300 * floorScale(f + (n || 0) / 10));
  // ===== Line modules. A socket belongs to the dropper and resets with its line.
  const MODULES = {
    speed: { name: 'Speed', icon: '»', color: '#67e8f9', desc: '+30% ore rate, up to the belt limit' },
    value: { name: 'Value', icon: '◆', color: '#c4b5fd', desc: '+22% ore value before export bonuses' },
    luck: { name: 'Luck', icon: '✦', color: '#fcd34d', desc: '+18 percentage points of gilded chance before buffs' }
  };
  const moduleFee = (af, slot, current) => current ? Math.ceil(lineCost(af, slot) * .05) : 0;
  function lineSpec(d, id = d.mod) {
    const tier = TOWER.tiers[Math.min(levelOf(d), TOWER.tiers.length - 1)];
    return { rate: tier.rate * (d.sh ? SHINY.rate : 1) * (id === 'speed' ? 1.3 : 1),
      gild: tier.gild + (id === 'luck' ? .18 : 0), value: id === 'value' ? 1.22 : 1 };
  }
  function beltCap(beltLv) {
    return BELT_TIERS[Math.min(Math.max(0, beltLv | 0), BELT_TIERS.length - 1)].speed * 3;
  }
  function lineThroughput(d, beltLv, drill = 1, id = d.mod) {
    const spec = lineSpec(d, id), cap = beltCap(beltLv), raw = spec.rate * Math.max(0, drill || 0);
    const eff = Math.min(raw, cap), wasted = Math.max(0, raw - cap);
    return { raw, cap, eff, wasted, capped: wasted > 1e-9, util: cap > 0 ? Math.min(1, raw / cap) : 0, spec };
  }
  function floorThroughput(lines, drill = 1) {
    let raw = 0, cap = 0, eff = 0, wasted = 0, cappedCount = 0;
    for (const L of lines || []) {
      const c = L.cap != null ? L.cap : beltCap(L.beltLv || 0);
      const r = (L.rate != null ? L.rate : lineSpec(L.dropper, L.mod).rate) * Math.max(0, drill || 0);
      const e = Math.min(r, c), w = Math.max(0, r - c);
      raw += r; cap += c; eff += e; wasted += w;
      if (w > 1e-9) cappedCount++;
    }
    return { raw, cap, eff, wasted, cappedCount, capped: cappedCount > 0, util: cap > 0 ? Math.min(1, eff / cap) : 0, count: (lines || []).length };
  }
  // Cost of an Ore Upgrader add-on for a line that already has `n` of them
  // what a finished floor costs at absolute floor f: the floor itself + 10 lines with the old requirement bought (see TOWER.floorCost)
  const _ffc = new Map();
  function finishedFloorCost(f) {
    if (_ffc.has(f)) return _ffc.get(f);
    const loc = Math.floor(setFloor(f)), pos = f + 0.45; let line = lineCost(f, 4.5);
    for (let l = 0; l < floorReqLv(loc); l++) line += upgradeCost('dropper', l, 0, pos);
    for (let n = 0; n < LINES.UPG_AT.length; n++) { line += addonCost(pos, n); for (let l = 0; l < floorReqUpg(loc); l++) line += upgradeCost('upgrader', l, 0, pos); }
    for (let l = 0; l < floorReqExp(loc); l++) line += upgradeCost('export', l, 0, pos);
    const c = Math.round(3600 * floorScale(f) + LINES.PER_FLOOR * line); _ffc.set(f, c); return c;
  }
  const addonCost = (f, n) => Math.round(1800 * Math.pow(3, n) * floorScale(f));
  const inFoot = (F, x, y) => x >= F.x0 && x < F.x1 && y >= F.y0 && y < F.y1;
  const isElevTile = (F, x, y) => x >= F.elev.x && x < F.elev.x + 2 && y >= F.elev.y && y < F.elev.y + 2;
  // Can a walker move from (ax,ay) to (bx,by) on floor f? Walls are the footprint edge; floor 0 has a door gap.
  function wallBlocks(F, f, ax, ay, bx, by) {
    const ina = inFoot(F, ax, ay), inb = inFoot(F, bx, by);
    if (f > 0) return !inb;
    if (ina === inb) return false;
    const x = ina ? bx : ax, y = ina ? by : ay; // the outside point must be in front of the door
    return !(x >= F.doorX0 && x < F.doorX1 && y >= F.y1 - 0.5 && y < F.y1 + 1.5);
  }

  // ---------------- Items & recipes ----------------
  const ITEMS = {
    iron_ore:     { name: 'Iron Ore',     price: 2,   color: '#9aa3ad', shape: 'ore',   target: 400 },
    copper_ore:   { name: 'Copper Ore',   price: 2,   color: '#e07a35', shape: 'ore',   target: 400 },
    coal:         { name: 'Coal',         price: 2.5, color: '#2d2d33', shape: 'ore',   target: 400 },
    sand:         { name: 'Quartz Sand',  price: 1.5, color: '#efe2b4', shape: 'ore',   target: 400 },
    star_ore:     { name: 'Star Ore',     price: 250, color: '#fff27a', shape: 'star',  target: 50 },
  };
  // ---- Floor ores: a floor's droppers always drop that floor's ore, and EVERY floor has its own, richer ore (x ORE_STEP).
  // 10 ore families x 5 grades (Emberite, Emberite II..V, Frostshard, ...) = 50 per floor set; each set re-tints them.
  const ORE_BASE = [
    { id: 'emberite',   name: 'Emberite',   color: '#ff6b3d' }, { id: 'frostshard', name: 'Frostshard', color: '#7dd3fc' },
    { id: 'verdantium', name: 'Verdantium', color: '#4ade80' }, { id: 'duskstone',  name: 'Duskstone',  color: '#a78bfa' },
    { id: 'sunstone',   name: 'Sunstone',   color: '#fbbf24' }, { id: 'tidepearl',  name: 'Tidepearl',  color: '#22d3ee' },
    { id: 'stormglass', name: 'Stormglass', color: '#cbd5e1' }, { id: 'bloodruby',  name: 'Bloodruby',  color: '#ef4444' },
    { id: 'voidshard',  name: 'Voidshard',  color: '#7c3aed' }, { id: 'starheart',  name: 'Starheart',  color: '#fef08a' },
  ];
  // every floor set's ores are worth ERA_PRICE_MULT x the set before (on top of the Ascension sell bonus), while prices restart:
  // so each trip up the tower is faster than the last (sim: 44d, ~12d, ~5d to floor 50 unboosted)
  const ERA_PRICE_MULT = 2.5;
  const ORE_STEP = 1.3, ORE_BASE_PRICE = 3, GRADES = ['', ' II', ' III', ' IV', ' V'];
  const ERA_SETS = [
    { name: 'Foundation', prefix: '',             tint: null,      glass: '#a5d8ff', trim: null },
    { name: 'Radiant',     prefix: 'Radiant ',     tint: '#ffd23f', glass: '#fde68a', trim: '#facc15' },
    { name: 'Prismatic',   prefix: 'Prismatic ',   tint: '#5eead4', glass: '#99f6e4', trim: '#2dd4bf' },
    { name: 'Voidtouched', prefix: 'Voidtouched ', tint: '#d946ef', glass: '#f5d0fe', trim: '#e879f9' },
    { name: 'Celestial',   prefix: 'Celestial ',   tint: '#f8fafc', glass: '#e0e7ff', trim: '#ffffff' },
    // sets 6..51: generated, each with its own name and colour (golden-angle hues so neighbours never look alike)
    ...['Ascendant', 'Eternal', 'Mythic', 'Arcane', 'Solar', 'Lunar', 'Astral', 'Quantum', 'Nebula', 'Infernal', 'Glacial', 'Tempest', 'Obsidian', 'Aurora', 'Gilded', 'Ethereal',
      'Primal', 'Cosmic', 'Divine', 'Runic', 'Spectral', 'Titanic', 'Verdant', 'Abyssal', 'Crystalline', 'Volcanic', 'Thunderous', 'Shadowed', 'Luminous', 'Ancient', 'Infinite', 'Paradox',
      'Stellar', 'Molten', 'Frozen', 'Hallowed', 'Chaotic', 'Harmonic', 'Phantom', 'Sovereign', 'Fabled', 'Zenith', 'Exalted', 'Transcendent', 'Omega', 'Genesis'].map((name, i) => {
      const h = ((i * 137.508) % 360) / 360, hex = (l, s) => { const f = (n) => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return '#' + ((f(0) << 16) | (f(8) << 8) | f(4)).toString(16).padStart(6, '0'); };
      return { name, prefix: name + ' ', tint: hex(0.6, 0.85), glass: hex(0.82, 0.7), trim: hex(0.6, 0.95) };
    }),
  ];
  const mixHex = (a, b, t) => { const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16); const c = (sh) => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t); return '#' + ((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0'); };
  const ORE_LIST = [];   // ORE_LIST[floor] = item id
  ERA_SETS.forEach((set, si) => ORE_BASE.forEach((o, ti) => {   /* fills ITEMS and ORE_LIST */
    const base = set.tint ? mixHex(o.color, set.tint, 0.45) : o.color;
    for (let g = 0; g < GRADES.length; g++) {
      const id = g ? `${o.id}_${si}_${g}` : `${o.id}_${si}`, idx = (si * ORE_BASE.length + ti) * GRADES.length + g;   // grade 0 keeps the old id
      ITEMS[id] = { name: set.prefix + o.name + GRADES[g], idx, price: +(ORE_BASE_PRICE * Math.pow(ORE_STEP, idx % (ORE_BASE.length * GRADES.length)) * Math.pow(ERA_PRICE_MULT, si)).toPrecision(4), color: g ? mixHex(base, '#ffffff', 0.1 * g) : base, shape: 'gem', era: si, tier: ti, grade: g, floor: idx };
      ORE_LIST[idx] = id;
    }
  }));
  const oreIndexOfFloor = (f) => { const v = Math.max(0, Math.floor(f)), a = Math.floor(v / TOWER.RUN), loc = v - a * TOWER.RUN; return Math.min(ORE_LIST.length - 1, a * TOWER.SET + (loc % TOWER.SET)); };
  const oreOfFloor = (f) => ORE_LIST[oreIndexOfFloor(f)];
  // Floors are numbered PER ASCENSION: after an Ascension the tower starts again at floor 1 (p.floors is the local count,
  // machines' f is local). Ore and prices use the absolute floor absF = 50 x ascensions + f, so the new floor 1 drops the
  // next set's first ore at its proper value; floor requirements use the local floor (you work your way back up).
  const absF = (asc, f) => (asc || 0) * TOWER.RUN + (f || 0);
  const floorsInSet = (p) => Math.max(0, p.floors || 1);
  const maxFloorsFor = (asc) => TOWER.SET * ((asc || 0) + 1);
  const orePriceAt = (asc, f) => ITEMS[oreOfFloor(absF(asc, f))].price * floorOreMult(f);   /* what one ore from local floor f is worth (before bonuses) */
  const ascSellMult = (asc) => 1 + 0.5 * (asc || 0);
  // Fixed ore value (no market): base price x Ascensions x Mine Mastery x Golden Touch (world buffs are added on the server)
  // every side mode adds its own bonus to what the tower sells; they ADD (not multiply), so no single mode runs away with it
  /* 🏃 Runner Mastery (Parkour, same formula as shared/parkour.js towerMult): +0.5% per star (120: +60%), +0.4% per trial medal tier,
     Endless Spire: 15% x log10(1 + best m / 50). parkour-server.js keeps p.pkr.stars / .med / .end. */
  const pkrTowerMult = (p) => { const r = p && p.pkr; return 1 + 0.005 * ((r && r.stars) || 0) + 0.004 * ((r && r.med) || 0) + 0.15 * Math.log10(1 + ((r && r.end) || 0) / 50); };
  const purrTowerMult = (p) => { const l = (p && ((p.purr && p.purr.pl) || p.purrPl)) || 0, a = (p && p.purr && p.purr.a && p.purr.a.length) || 0; return 1 + Math.min(0.2, 0.005 * Math.floor(l / 10) + 0.001 * a); };   /* 🐱 +0.5% per 10 Purr prestige levels + 0.1% per Purr achievement (FUN-D: pays from the first minutes), max +20% */
  const sideMult = (p) => 1 + (masteryMult(p.mine) - 1) + (bsmTowerMult(p) - 1) + (pkrTowerMult(p) - 1) + (purrTowerMult(p) - 1);
  /* 🔗 FUN-B: the PAD tower gets the same side-mode bonuses (Mine, Basement, Parkour, Purr x R&D synergy), but their SUM is capped at
     +LINK_SIDE_CAP so every mode helps and none is required. server.js linkTowerMult; shown in the 🔗 Links panel (public/links.js). */
  const LINK_SIDE_CAP = 0.5;
  const padSideMult = (p, purrSyn) => 1 + Math.min(LINK_SIDE_CAP, (masteryMult(p.mine) - 1) + (bsmTowerMult(p) - 1) + (pkrTowerMult(p) - 1) + (purrTowerMult(p) - 1) * (purrSyn || 1));
  const oreValue = (t, p, w) => ITEMS[t].price * (p ? valueMult(p, t, w) : 1);   /* 📊 T12: one factor per multiplier category (valueCats), w = server world buffs */
  // what the next floor costs you, with the Architect perk (server + client)
  const floorPrice = (p, f) => Math.round(TOWER.floorCost(absF(p.asc, f)) * 1);   /* Architect (cheaper floors) was removed: refunded once (archV1) */
  // ===================== Ore Codex (F2) =====================
  // 📖 Every tower ore (10 families x 5 grades per floor set, sets 1..MAX_ASC+1) plus its gilded variant. Shipped counts are
  // p.stats.produced[id] (lifetime, never reset). Each ore has 5 mastery stars; a family with all 5 grades at ★3 sells for
  // +2% (server sellPrice, added to the Sky Spire bonus). Each set is one Codex page of 100 entries (50 ores + 50 gilded):
  // 10/25/50/95% of a page pay once (server codexCheck; p.codex = { g: { oreIdx: 1 } gilded seen, ck: { set: paid } }).
  const CODEX = {
    STARS: [1e3, 1e5, 1e7, 1e9, 1e11], FAM_STAR: 3, FAM_BONUS: 0.02, SETS: TOWER.MAX_ASC + 1, PER: ORE_BASE.length * GRADES.length,
    CKS: [{ at: 0.1, key: 'common', n: 2 }, { at: 0.25, key: 'rare', n: 1 }, { at: 0.5, stars: 1 }, { at: 0.95, key: 'mythic', n: 1 }],
  };
  CODEX.PAGE = CODEX.PER * 2;
  const codexStars = (n) => { let k = 0; while (k < CODEX.STARS.length && (n || 0) >= CODEX.STARS[k]) k++; return k; };
  const codexFamIds = (era, tier) => GRADES.map((_, g) => ORE_LIST[(era * ORE_BASE.length + tier) * GRADES.length + g]);
  const codexFamDone = (prod, era, tier) => !!prod && codexFamIds(era, tier).every((id) => (prod[id] || 0) >= CODEX.STARS[CODEX.FAM_STAR - 1]);
  const codexFamBonus = (t, p) => { const it = ITEMS[t]; return it && it.era !== undefined && p && p.stats && codexFamDone(p.stats.produced, it.era, it.tier) ? CODEX.FAM_BONUS : 0; };
  /* entries found on one page (0..CODEX.PAGE): ores shipped at least once + gilded variants seen */
  const codexPage = (prod, gild, era) => { let n = 0; for (let i = era * CODEX.PER; i < (era + 1) * CODEX.PER; i++) n += ((prod && prod[ORE_LIST[i]]) > 0 ? 1 : 0) + (gild && gild[i] ? 1 : 0); return n; };
  const codexNeed = (i) => Math.ceil(CODEX.CKS[i].at * CODEX.PAGE);
  const codexReward = (c) => (c.stars ? `⭐ ${c.stars} Prestige Star${c.stars > 1 ? 's' : ''}` : `${c.n > 1 ? c.n + '× ' : ''}${CRATES[c.key].icon} ${CRATES[c.key].name} key${c.n > 1 ? 's' : ''}`);
  const ITEM_IDS = Object.keys(ITEMS);
  const ITEM_INDEX = {}; ITEM_IDS.forEach((k, i) => (ITEM_INDEX[k] = i));
  // ---------------- Machines ----------------
  const MACHINES = {
    dropper:   { name: 'Dropper',      cost: 80,   esc: 1.15,  color: '#facc15', desc: 'Drops ore onto its line. Upgrade it Mk I → X for faster drops and a chance of gilded ore (worth 2.5×).' },
    belt:      { name: 'Conveyor',     cost: 2,    esc: 1,     color: '#3b4250', desc: 'Carries ore to the Export Dock. Upgrade a whole line to Fast, Express and Hyper.' },
    upgrader:  { name: 'Ore Upgrader', cost: 1500, esc: 1.25,  color: '#e879f9', desc: 'Ore that passes through comes out worth ×1.25 or more (up to 3 upgraders per ore).' },
    export:    { name: 'Export Dock',  cost: 40,   esc: 1.08,  color: '#22c55e', desc: 'Sells, stockpiles or donates the ore it receives. Upgrades pay bonus cash per item.' },
  };
  const MACHINE_ORDER = Object.keys(MACHINES);
  const machineCost = (k, owned) => Math.round(MACHINES[k].cost * Math.pow(MACHINES[k].esc, owned || 0));
  const countOf = (machines, k) => { let n = 0; for (const m of machines) if (m.k === k) n++; return n; };


  // ---------------- Prison mine ----------------
  /* Prison-server style (user 2026-11-13): the mine starts small (W = 12 x 12) and grows +2 every 3 ranks (28 x 28 at rank Z),
     +2 per prestige (up to 4), and +2 per bought Mine Expansion, capped at maxSize. A prestige drops you back to rank A, so the
     mine shrinks again, a bit bigger than last time. Depth H stays 32. */
  const MINE = { W: 12, D: 12, H: 32, maxSize: 40, resetAt: 0.7, expandMax: 6, expandStep: 2, rankStep: 3, presMax: 4 };
  const mineSize = (M) => Math.min(MINE.maxSize, MINE.W + 2 * Math.floor(((M && M.rank) || 0) / MINE.rankStep) + 2 * Math.min(MINE.presMax, (M && M.prestige) || 0)
    + MINE.expandStep * Math.min(MINE.expandMax, (M && M.size) || 0));
  const mineExpandCost = (l, pr) => Math.round(rankCost(8 + 3 * l, pr || 0) * 2);   /* Shards; scales with your prestige */   // 20 x 20 x 32: twice the old mine   // 32 layers: the deeper you dig, the richer the blocks
  const BLOCKS = [
    null,
    { name: 'Stone',       color: '#7c7f86', hard: 0.6, value: 0.4, tokens: 0.05, xp: 5 },
    { name: 'Coal Ore',    color: '#33343a', hard: 0.9, value: 2.5, item: 'coal', tokens: 0.1, xp: 10 },
    { name: 'Iron Ore',    color: '#c9a98f', hard: 1.1, value: 2.5, item: 'iron_ore', tokens: 0.1, xp: 12 },
    { name: 'Copper Ore',  color: '#e07a35', hard: 1.1, value: 2.5, item: 'copper_ore', tokens: 0.1, xp: 12 },
    { name: 'Quartz',      color: '#f1e8cf', hard: 0.8, value: 1.8, item: 'sand', tokens: 0.1, xp: 9 },
    { name: 'Gold Ore',    color: '#ffd23f', hard: 1.6, value: 14, tokens: 0.4, xp: 30 },
    { name: 'Diamond',     color: '#5ef2ff', hard: 2.2, value: 55, tokens: 1, xp: 65 },
    { name: 'Emerald',     color: '#2ee56b', hard: 2.8, value: 190, tokens: 2.5, xp: 120 },
    { name: 'Amethyst',    color: '#c06cff', hard: 3.4, value: 700, tokens: 6, xp: 220 },
    { name: 'Lucky Block', color: '#ffcc00', hard: 0.8, value: 0, tokens: 2, lucky: true, xp: 40 },
    // Mine 3.0 blocks (ids 11-17)
    { name: 'Gravel',          color: '#8d8478', hard: 0.35, value: 0.25, tokens: 0.02, xp: 3 },
    { name: 'Cobalt Ore',      color: '#3b6fd8', hard: 1.9, value: 30, tokens: 0.6, xp: 42 },
    { name: 'Ruby',            color: '#e0245e', hard: 3.1, value: 420, tokens: 4, xp: 170 },
    { name: 'Shard Crystal',   color: '#5eead4', hard: 1.2, value: 0, tokens: 1, xp: 30, crystal: true },
    { name: 'TNT',             color: '#dc2626', hard: 0.5, value: 0, tokens: 0, xp: 8, tnt: true },
    { name: 'Fossil',          color: '#6b6560', hard: 1.4, value: 8, tokens: 0.3, xp: 400 },
    { name: 'Buried Treasure', color: '#9a6a32', hard: 1.0, value: 0, tokens: 3, xp: 60, treasure: true },
  ];
  const RANKS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  // The mine runs on its own currency, 💠 Shards: blocks sell for Shards, and everything in the mine costs Shards
  // Each prestige makes blocks worth more (+50%), and costs grow a little faster than that (x1.025 per prestige), so
  // prestiges keep coming for hundreds of levels: P100 is ~12x the effort of P1, P500 a lifetime goal.
  const prestigeScale = (pr) => (1 + 0.5 * (pr || 0)) * Math.pow(1.04, pr || 0);
  /* MINE_PACE: every rank-up and prestige costs this many times the original price (user 2026-11-13: "mining progression needs to be slowed down some") */
  const MINE_PACE = 1.6;
  const rankCost = (r, pr) => Math.round(250 * MINE_PACE * Math.pow(1.5, r) * prestigeScale(pr));
  const prestigeCost = (pr) => Math.round(250 * MINE_PACE * Math.pow(1.5, 25) * prestigeScale(pr) * 4);
  /* ⛏️ Rank quota (user 2026-11-24: "prestige shouldnt take shards away, we need a different way to balance progression"):
     every rank-up (and the prestige at Z) also needs this many blocks mined since the last one, so a big Shard pile can no longer
     skip the mine. Extra blocks carry over. P0: ~3.9k blocks per prestige, P50 x2, P200+ x5. */
  const rankQuota = (r, pr) => Math.round((60 + 8 * (r || 0)) * (1 + 0.02 * Math.min(200, pr || 0)));
  const rankReady = (M) => (M.rq || 0) >= rankQuota(M.rank, M.prestige) && (M.shards || 0) >= (M.rank >= 25 ? prestigeCost(M.prestige) : rankCost(M.rank, M.prestige));
  // Prestige tiers: 10 prestiges each, then Eternal forever
  const PRESTIGE_TIERS = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Master', 'Grandmaster', 'Champion', 'Legend', 'Mythic', 'Eternal'];
  const prestigeTier = (pr) => { if (!pr) return 'Unranked'; const i = Math.min(PRESTIGE_TIERS.length - 1, Math.floor((pr - 1) / 10)); return i === PRESTIGE_TIERS.length - 1 ? `Eternal ${pr - 100}` : `${PRESTIGE_TIERS[i]} ${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][(pr - 1) % 10]}`; };
  // ---- Mining skill (RuneScape's XP curve up to 99: level 99 = 13,034,431 XP) ----
  // Cap raised to 500 (user 2026-11-13). Past 99 the RuneScape curve doubles every 7 levels (level 500 would need ~1e21 XP),
  // so every level after 99 costs the same as 98 -> 99 (~1.23M XP): level 500 is ~38x the XP of 99.
  // Combat (Basement) uses the same table but keeps its cap of 99 (COMBAT_MAX).
  const MINING_MAX = 500, COMBAT_MAX = 99, MINE_XP_RATE = 0.3;   // block XP x0.3 (was 0.4 until 2026-11-13)
  const SKILL_XP = [0, 0]; { let pts = 0; for (let L = 1; L < 99; L++) { pts += Math.floor(L + 300 * Math.pow(2, L / 7)); SKILL_XP[L + 1] = Math.floor(pts / 4); }
    const step = SKILL_XP[99] - SKILL_XP[98]; for (let L = 100; L <= MINING_MAX + 1; L++) SKILL_XP[L] = SKILL_XP[L - 1] + step; }
  const skillLevel = (xp, max = MINING_MAX) => { let lo = 1, hi = max; xp = xp || 0; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (xp >= SKILL_XP[m]) lo = m; else hi = m - 1; } return lo; };
  const mineSellMult = (rank, prestige, level) => (1 + 0.12 * rank) * (1 + 0.5 * prestige) * (1 + 0.01 * ((level || 1) - 1));
  // Mine Mastery = every rank you have ever climbed (a prestige is worth 26 ranks). It only ever goes UP:
  // +2% tower sales per rank up to Z (+50%), then diminishing returns: P1 +60%, P10 x3, P100 x9, P1000 x33.
  const MASTERY_PER = 0.02;
  const mineMastery = (M) => (M ? Math.max((M.prestige || 0) * 26 + (M.rank || 0), M.mp || 0) : 0);   /* M.mp: points from the dig-deeper Mine (shared/mine.js masteryPoints): 1 per 16 m, 26 per Core Prestige */
  const mineRank = (M) => Math.max((M && M.rank) || 0, Math.min(25, (M && M.mp) || 0));
  let MINE2 = true; const setMineV2 = (on) => { MINE2 = !!on; for (const q of QUESTS) { if (q.old === undefined) q.old = q.text; q.text = MINE2 && q.v2 ? q.v2 : q.old; } };
  const mineTag = (M, V) => (MINE2 && V ? `${V.bestDepth || 0} m${V.prestige ? ` · P${V.prestige}` : ''}` : RANKS[M.rank] + (M.prestige ? ` P${M.prestige}` : ''));
  const masteryMult = (M) => { const m = mineMastery(M), b = m <= 25 ? MASTERY_PER * m : 0.5 + 0.5 * Math.log10(1 + (m - 25) / 52);   /* slow growth after Z: P10 +87%, P100 +135% */ return 1 + b * (1 + 0.04 * Math.max((M && M.pshop && M.pshop.link) || 0, (M && M.mlk) || 0)); };   /* Tower Link perk grows the bonus */
  // Every rank is a new mine: its own rock (name + colour) and a featured ore that shows up far more often there.
  const MINE_THEMES = [
    ['Stone', '#7c7f86', 2], ['Cobblestone', '#6b6e75', 3], ['Sandstone', '#c9b27c', 5], ['Red Sand', '#c2703d', 4], ['Clay', '#9c6b55', 2],
    ['Limestone', '#d6d0be', 5], ['Granite', '#a07a72', 6], ['Slate', '#4b5563', 3], ['Mossy Stone', '#5f7a55', 4], ['Marble', '#e5e1da', 5],
    ['Basalt', '#3f3f46', 6], ['Tuff', '#8b8b7a', 2], ['Deepslate', '#383a45', 7], ['Obsidian', '#241f36', 6], ['Frost Rock', '#a5c8e1', 5],
    ['Packed Ice', '#8ec5ff', 7], ['Amber Rock', '#c98a2e', 6], ['Coral Stone', '#e07a7a', 8], ['Jade Rock', '#3fa37a', 7], ['Prismarine', '#4fb8a8', 8],
    ['Netherrack', '#7a2e2e', 6], ['Magma Rock', '#b4441c', 9], ['Soul Sand', '#5a4636', 8], ['Blackstone', '#2b2a33', 9], ['End Stone', '#e8e3a8', 8], ['Void Rock', '#3a2160', 9],
  ].map(([name, color, ore]) => ({ name, color, ore }));
  const mineTheme = (rank) => MINE_THEMES[Math.max(0, Math.min(MINE_THEMES.length - 1, rank | 0))];
  const blockColor = (id, rank) => (id === 1 ? mineTheme(rank).color : BLOCKS[id].color);
  function mineComposition(rank) {
    // weights per block id 1..17 (11 gravel, 12 cobalt, 13 ruby, 14 shard crystal, 15 TNT, 16 fossil, 17 buried treasure)
    const w = [0, 60, 12, 10, 10, 8, 0, 0, 0, 0, 0.7, Math.max(2, 10 - rank * 0.3), rank >= 6 ? 2 + (rank - 6) * 0.3 : 0, rank >= 18 ? 0.5 + (rank - 18) * 0.25 : 0, 0.35, 0.3, 0.25, 0.1];
    if (rank >= 3) w[6] = 4 + rank * 0.6;
    if (rank >= 9) w[7] = 2 + (rank - 9) * 0.5;
    if (rank >= 15) w[8] = 1 + (rank - 15) * 0.4;
    if (rank >= 21) w[9] = 0.6 + (rank - 21) * 0.3;
    w[1] = Math.max(15, 60 - rank * 1.8);
    const fo = mineTheme(rank).ore; if (fo >= 2 && fo <= 9) w[fo] = Math.max(w[fo], 1.2) * 2.5 + (fo >= 6 ? 0 : 6);   // this mine's featured ore
    return w;
  }
  const ENCHANTS = {
    efficiency: { name: 'Efficiency', icon: '⚡', max: 25, cost: (l) => Math.round(600 * Math.pow(1.45, l)), desc: '+20% mining speed per level (faster breaks & higher combos)' },
    fortune:    { name: 'Fortune',    icon: '🍀', max: 60, cost: (l) => Math.round(1200 * Math.pow(1.55, l)), desc: '+25% block drops per level (more value per swing)' },
    explosive:  { name: 'Explosive',  icon: '💥', max: 10, cost: (l) => Math.round(3000 * Math.pow(1.8, l)), desc: '+4% chance per block to blast a 3×3 area for instant extra drops' },
    greed:      { name: 'Shard Greed', icon: '💠', max: 60, cost: (l) => Math.round(1600 * Math.pow(1.6, l)), desc: '+25% 💠 Shards from every block sold per level' },
    // proc enchants (Prison 2.0): a chance per mined block, shown with their own effects
    quake:      { name: 'Quake',       icon: '🌋', max: 15, proc: 0.001, prestige: 1, cost: (l) => Math.round(6000 * Math.pow(1.75, l)),  desc: '0.1% per level to shatter the layer around you (radius 4, +0.3 per level). Unlocks at mine Prestige 1' },
    beam:       { name: 'Ore Beam',    icon: '🔆', max: 25, proc: 0.005,  cost: (l) => Math.round(2500 * Math.pow(1.6, l)),  desc: '0.5% per level to fire beams across the layer through the block' },
    meteor:     { name: 'Meteor',      icon: '☄️', max: 10, proc: 0.0005, cost: (l) => Math.round(20000 * Math.pow(2, l)),   desc: '0.05% per level to call down a meteor that craters a big sphere' },
    pouch:      { name: 'Shard Pouch', icon: '👝', max: 30, proc: 0.006,  cost: (l) => Math.round(1500 * Math.pow(1.55, l)), desc: "0.6% per level to find a pouch of Shards (a slice of your next rank's cost)" },
    keysmith:   { name: 'Keysmith',    icon: '🗝️', max: 15, proc: 0.0003, cost: (l) => Math.round(5000 * Math.pow(1.8, l)),  desc: "0.03% per level to find a ⛏️ Miner's key" },
    frenzy:     { name: 'Frenzy',      icon: '🔥', max: 10,               cost: (l) => Math.round(3000 * Math.pow(1.9, l)),  desc: 'Combo cap +10% bonus drops and combo window +0.15 s per level' },
    rushhour:   { name: 'Rush Hour',   icon: '⚡', max: 15,               cost: (l) => Math.round(2e5 * Math.pow(1.7, l)),   desc: 'Ore Rushes (×3 drops, +50% speed) last +4 s and arrive 6 s sooner per level' },
    foreman:    { name: 'Foreman',     icon: '📜', max: 25,               cost: (l) => Math.round(3e5 * Math.pow(1.6, l)),   desc: '+10% Mine Contract Shard & XP rewards per level' },
  };
  // Prison Prestige Shop (Prestige Shop -> Prison tab): permanent mine perks bought with 🔶 Prison Tokens,
  // 1 token per mine prestige (rank Z -> P). Levels live in p.mine.pshop.
  const PRISON_SHOP = [
    { id: 'autosell', icon: '💸', name: 'Auto-Sell', max: 1, cost: () => 500, desc: () => 'Blocks sell the instant you mine them and your backpack never fills up. A late-game luxury: a full backpack sells for +25% (Bulk Sale), Auto-Sell does not.' },
    { id: 'autorank', icon: '🔁', name: 'Auto-Rank', max: 1, cost: () => 1, desc: () => 'Ranks you up by itself whenever you can afford the next rank.' },
    { id: 'ghost',     icon: '👻', name: 'Ghost Miner',   max: 10, cost: (l) => 2 + l, desc: (l) => `Mines for you while you're online in ANY mode: ${(l * 0.04).toFixed(2)}% of your next rank's cost in 💠 Shards every second (+0.04% per level; with Auto-Rank it ranks you up too)` },
    { id: 'pockets',   icon: '🎒', name: 'Deep Pockets',  max: 6,  cost: (l) => 1 + l, desc: (l) => `+100% backpack space per level (now +${l * 100}%)` },
    { id: 'crystal',   icon: '🔷', name: 'Crystal Hunter', max: 10, cost: (l) => 1 + Math.floor(l / 2), desc: (l) => `Shard Crystals, Buried Treasure and Shard Pouches pay +25% per level (now +${l * 25}%)` },
    // Deep Mine perks (late game): many levels each, so every prestige token keeps buying something
    { id: 'shardx',    icon: '💎', name: 'Shard Press',   max: 40, cost: (l) => 1 + Math.floor(l / 3), desc: (l) => `+10% Shards from everything you sell and your Ghost Miner, per level (now +${l * 10}%)` },
    { id: 'deepfort',  icon: '🍀', name: 'Deep Fortune',  max: 40, cost: (l) => 1 + Math.floor(l / 3), desc: (l) => `+10% block drops per level, on top of Fortune (now +${l * 10}%)` },
    { id: 'grip',      icon: '✊', name: 'Steel Grip',    max: 20, cost: (l) => 1 + Math.floor(l / 4), desc: (l) => `+5% mining speed per level (now +${l * 5}%)` },
    { id: 'link',      icon: '🏙️', name: 'Tower Link',    max: 25, cost: (l) => 2 + Math.floor(l / 2), desc: (l) => `Your Mine Mastery tower bonus is +4% bigger per level (now +${l * 4}%)` },
    { id: 'overcharge', icon: '⚡', name: 'Overcharge',   max: 10, cost: (l) => 3 + l, desc: (l) => `+5 max levels for Efficiency, Fortune and Shard Greed per level (now +${l * 5})` },
    { id: 'strikes',   icon: '🎯', name: 'Lucky Strikes', max: 20, cost: (l) => 1 + Math.floor(l / 3), desc: (l) => `Proc enchants (Quake, Ore Beam, Meteor, Pouch, Keysmith) trigger +5% more often per level (now +${l * 5}%)` },
    { id: 'combo',     icon: '🔥', name: 'Combo Master',  max: 20, cost: (l) => 1 + Math.floor(l / 4), desc: (l) => `Combo cap +5% per level (now +${l * 5}%)` },
    { id: 'scholar',   icon: '📚', name: 'Scholar',       max: 20, cost: (l) => 1 + Math.floor(l / 4), desc: (l) => `+5% Mining XP per level (now +${l * 5}%)` },
    { id: 'headstart', icon: '🚀', name: 'Head Start',    max: 10, cost: (l) => 3 + 2 * l, desc: (l) => `Start every prestige at a higher rank (now ${RANKS[l]})` },
    { id: 'press',     icon: '🔶', name: 'Token Press',   max: 10, cost: (l) => 2 + l, desc: (l) => `${l * 10}% chance per prestige to earn a second Prison Token (+10% per level)` },
  ];
  const prisonLv = (p, id) => (p && p.mine && p.mine.pshop && p.mine.pshop[id]) || 0;
  const pmShards = (p) => 1 + 0.1 * prisonLv(p, 'shardx');
  const pmDrops = (p) => 1 + 0.1 * prisonLv(p, 'deepfort');
  const pmSpeed = (p) => 1 + 0.05 * prisonLv(p, 'grip');
  const enchMax = (p, k) => ENCHANTS[k].max + (['efficiency', 'fortune', 'greed'].includes(k) ? 5 * prisonLv(p, 'overcharge') : 0);
  // Combo: blocks mined in quick succession build a multiplier on block drops (Frenzy raises the cap and the window)
  // ⚡ Ore Rush: every few minutes in your mine, 45 s of x3 block drops and +50% mining speed
  const RUSH = { len: (M) => 45 + 4 * ((M.ench && M.ench.rushhour) || 0), gap: (M) => [150 - 6 * ((M.ench && M.ench.rushhour) || 0), 240 - 6 * ((M.ench && M.ench.rushhour) || 0)], drops: 3, speed: 1.5 };
  // 📜 Mine Contracts: always 3 open; finishing one pays Shards (a slice of your next rank), Mining XP and sometimes a token or key, and a new one takes its place
  const MINE_CONTRACTS = [
    { k: 'blocks', text: (n) => `Mine ${fmt(n)} blocks`,                    n: [250, 600] },
    { k: 'rich',   text: (n) => `Mine ${fmt(n)} Gold Ore or richer`,        n: [40, 120] },
    { k: 'deep',   text: (n) => `Mine ${fmt(n)} blocks in the bottom 8 layers`, n: [80, 200] },
    { k: 'combo',  text: (n) => `Reach a ${n}-block combo`,                 n: [40, 110] },
    { k: 'procs',  text: (n) => `Trigger ${n} enchant procs`,              n: [3, 10] },
    { k: 'lucky',  text: (n) => `Open ${n} Lucky Block${n > 1 ? 's' : ''}`, n: [2, 6] },
    { k: 'rush',   text: (n) => `Mine ${fmt(n)} blocks during Ore Rushes`,   n: [150, 400] },
    { k: 'shards', text: (n) => `Earn 💠 ${fmt(n)} Shards`,                 n: [2, 5] },   // x your next rank's cost
  ];
  const contractTarget = (k, M, rnd = Math.random) => { const C = MINE_CONTRACTS.find((c) => c.k === k), v = C.n[0] + rnd() * (C.n[1] - C.n[0]); return k === 'shards' ? Math.round(v * rankCost(M.rank || 0, M.prestige || 0)) : Math.round(v); };
  const COMBO = { per: 0.004, cap: (fr) => 0.4 + 0.1 * (fr || 0), window: (fr) => 1.8 + 0.15 * (fr || 0) };
  const comboMult = (n, fr) => 1 + Math.min(COMBO.cap(fr), Math.max(0, n - 1) * COMBO.per);
  const BACKPACK = { base: 100, cost: (l) => Math.round(120 * Math.pow(1.85, l)), grow: 1.5, max: 40, bulk: 0.25, bulkAt: 0.9 };   /* each level +50% (compounding); a bag 90%+ full sells for +25% (Bulk Sale) */
  const bpCap = (M) => Math.round(BACKPACK.base * Math.pow(BACKPACK.grow, Math.min(BACKPACK.max, (M && M.bpLvl) || 0)) * (1 + ((M && M.pshop && M.pshop.pockets) || 0)));
  const breakTime = (blockId, eff, pick, mult = 1) => BLOCKS[blockId].hard / ((1 + 0.2 * (eff || 0)) * (PICKAXES[pick || 0] || PICKAXES[0]).speed * mult);

  // ---------------- Quests ----------------
  // The quest chain walks a new player through every system, then keeps going for a long time
  const lvlOf = (p, k) => p.machines.reduce((a, m) => (m.k === k ? Math.max(a, m.lv || 0) : a), 0);
  // FUN-A: pad tower progress for the objective chain (old conveyor-line checks still count for veterans)
  const padF = (p) => (p.padProto && p.padProto.unlockedFloors) || 1;
  const padN = (p, f) => { const fl = p.padProto && p.padProto.floors; if (!fl || typeof fl !== 'object') return 0; return f == null ? Object.values(fl).reduce((a, x) => a + ((x && Array.isArray(x.owned) && x.owned.length) || 0), 0) : ((fl[f] && Array.isArray(fl[f].owned) && fl[f].owned.length) || 0); };   /* floors is { '0': { owned } } */
  const robN = (p) => (p.robots && Array.isArray(p.robots.inv) ? p.robots.inv.length : 0);
  const padP = (p) => (p.padProto && p.padProto.prestige) || 0;
  const QUESTS = [
    { text: 'Build a working line on Floor 1: walk onto the glowing Dropper, Conveyor and Collector pads', reward: 150, check: (p) => padN(p) >= 3 || countOf(p.machines, 'dropper') >= 2 },
    { text: 'Hire a Robot at the Robot Conveyor kiosk (corner of your floor, F): robots boost your whole tower', reward: 150, check: (p) => robN(p) >= 1 || lvlOf(p, 'dropper') >= 1 },
    { text: 'Build 10 pads on Floor 1 (a pad lights up green when you can afford it)', reward: 250, check: (p) => padN(p, 0) >= 10 || countOf(p.machines, 'upgrader') > 0 },
    { text: "Open Floor 2: build Floor 1's big set piece, then ride the elevator up", reward: 300, check: (p) => padF(p) >= 2 || lvlOf(p, 'belt') >= 1 },
    { text: 'Open a crate (C): quests, dailies and achievements give you keys', reward: 400, check: (p) => (p.stats.crates || 0) >= 1 || lvlOf(p, 'export') >= 1 },
    { text: 'Reach Floor 3 of your tower: every floor is a new theme with richer ore', reward: 600, check: (p) => padF(p) >= 3 || countOf(p.machines, 'dropper') >= 5 },
    { text: 'Own 3 Robots (merge 3 of a kind into a better one)', reward: 500, check: (p) => robN(p) >= 3 || (p.stats.overdrives || 0) > 0 },
    { text: 'Visit your Prison Mine (2) and mine 30 blocks', v2: 'Go to the Mine (2) and dig 30 blocks', reward: 400, check: (p) => (p.mine.mined || 0) >= 30 },
    { text: 'Rank up your mine to B: Mine Mastery makes your tower sell for more', v2: 'Dig 16 m deep in the Mine: every 16 m makes your tower sell for +2% more', reward: 600, check: (p) => mineMastery(p.mine) >= 1 },
    { text: 'Reach Mining level 10 (every block you mine trains it)', reward: 2000, check: (p) => skillLevel(p.mine.xp || 0) >= 10 },
    { text: 'Reach Floor 5 of your tower', reward: 3000, check: (p) => padF(p) >= 5 || lvlOf(p, 'dropper') >= 2 },
    { text: 'Fight your way to Basement floor B3 (3): Basement depth lifts your tower sales', reward: 1500, check: (p) => (p.bsm && p.bsm.best >= 3) || (p.floors || 1) >= 2 },
    { text: 'Pick a Great Work for your tower to build (L)', reward: 1500, check: (p) => !!p.pledgeChosen },
    { text: 'Climb to floor 6: Prestige opens up (Tower panel, V)', reward: 2500, check: (p) => padF(p) >= 6 || (p.floors || 1) >= 6 },
    { text: 'Reach Floor 8 of your tower', reward: 3500, check: (p) => padF(p) >= 8 || countOf(p.machines, 'dropper') >= 15 },
    { text: 'Reach mine rank F', v2: 'Dig 80 m deep in the Mine (Copper Cavern)', reward: 5000, check: (p) => mineMastery(p.mine) >= 5 },
    { text: 'Own 8 Robots', reward: 8000, check: (p) => robN(p) >= 8 || lvlOf(p, 'dropper') >= 4 },
    { text: 'Help defeat the Scrap Titan in the Capital', reward: 10000, check: (p) => (p.stats.bossKills || 0) > 0 },
    { text: 'Build a 10-floor tower', reward: 25000, check: (p) => padF(p) >= 10 || padP(p) > 0 || (p.floors || 1) >= 10 || (p.asc || 0) > 0 },
    { text: 'Build a 20-floor tower', reward: 60000, check: (p) => padF(p) >= 20 || padP(p) > 0 || (p.floors || 1) >= 20 || (p.asc || 0) > 0 },
    { text: 'Reach mine rank Z (+50% tower income from Mine Mastery)', v2: 'Reach the Core: 400 m deep in the Mine (+50% tower income)', reward: 50000, check: (p) => mineMastery(p.mine) >= 25 },
    { text: 'Prestige your tower (Tower panel, V): every run after that climbs faster', reward: 250000, check: (p) => padP(p) >= 1 || (p.asc || 0) >= 1 },
    { text: 'Spend your Prestige Stars on a perk in the Prestige Shop (K)', reward: 100000, check: (p) => Object.keys(p.shop || {}).length > 0 },
    { text: 'Earn a 🥇 Gold Floor Medal: buy 70% of every upgrade on one floor (V → Medals)', reward: 150000, check: (p) => Object.values(p.medals || {}).some((t) => t >= 3) },
    { text: 'Buy a cosmetic for your tower in the Style menu (G → Tower)', reward: 150000, check: (p) => sc(p, 'towerCosBought') >= 1 },
    { text: 'Prestige your mine for the first time (rank Z, then Prestige): a 🔶 Prison Token', v2: 'Crack the Core Heart at 400 m and Core Prestige in the Mine', reward: 300000, check: (p) => mineMastery(p.mine) >= 26 },
    { text: 'Unbox an Epic (or better) cosmetic from a crate', reward: 300000, check: (p) => sc(p, 'cos_epic') + sc(p, 'cos_legendary') + sc(p, 'cos_mythic') >= 1 },
    { text: 'Walk 10 km around the world', reward: 400000, check: (p) => sc(p, 'distance') >= 10000 },
    { text: 'Prestige your tower 5 times', reward: 2000000, check: (p) => padP(p) >= 5 || (p.asc || 0) >= 5 },
  ];

  // ---------------- Hub Traders: every district hub has a stall with 3 daily deals ----------------
  // Same deals for everyone (seeded by district + UTC day). Districts take turns specialising: keys, boosts, the mine.
  // Prices are minutes of the buyer's own production (with a floor), so a deal is worth the trip at floor 1 and floor 50.

  // ---------------- Great Works (the Capital's server-wide megaprojects) ----------------
  // Three monuments, 25 stages each. Stage targets grow x1.8 per stage: the first few need a handful of players, the
  // last ones need hundreds of players working for weeks. Every stage completed boosts the whole server permanently.
  const WORKS = [
    { id: 'spire', name: 'The Sky Spire',     icon: '🗼', color: '#fde047', buff: 'sell',  per: 0.01, buffText: (n) => `+${n}% sell prices` },
    { id: 'rail',  name: 'The Grand Railway', icon: '🚂', color: '#38bdf8', buff: 'drill', per: 0.02, buffText: (n) => `+${n * 2}% dropper speed` },
    { id: 'forge', name: 'The Star Forge',    icon: '🌟', color: '#f472b6', buff: 'gild',  per: 0.04, buffText: (n) => `+${n * 4}% gilded-ore chance` },
  ];
  const WORK_IDS = WORKS.map((w) => w.id), WORK_STAGES = 50;   /* feedback: double the stages and requirements */
  // Each player picks how much of their tower's profit goes to the Works (p.workShare, 0..1). That share of every sale is
  // taken out of their cash and becomes WORK_POINT_RATE x the ore's points (x its value bonus: gilded, upgraded, docks).
  const WORK_POINT_RATE = 2, WORK_SHARE_DEFAULT = 0;   // nobody gives anything until they choose to
  /* T17 (R18): when a stage finishes, players who built a floor vote (10 min) on the next focus: the winner counts every server floor x1.25 until the next vote. At most one vote an hour. */
  const WORK_VOTE = { ms: 10 * 60000, gap: 60 * 60000, focus: 1.25 };
  const niceRound = (v) => { const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 1)); return Math.round(v / p) * p; };
  // Cumulative points per stage: 50M, x1.45 each (the last stage is ~370B). With the daily cap below, stage 1 is ~10
  // player-days and the final stages need hundreds of players for months.
  const WORK_TARGETS = Array.from({ length: WORK_STAGES }, (_, i) => niceRound(1e8 * Math.pow(1.45, i)));
  // Each player's first WORK_DAILY_FULL points per (UTC) day count fully, the rest only 5%: no single grinder finishes a Work
  const WORK_DAILY_FULL = 5e6, WORK_OVER_CAP = 0.05;
  const workStage = (pts) => { let i = 0; while (i < WORK_STAGES && pts >= WORK_TARGETS[i]) i++; return i; };
  /* 🏗️ Floors Works (user 2026-11-24: "make the great works requirements total floors built across the whole server and make the progression longer"):
     every stage of every Work needs a number of floors built by ALL players together (every floor ever built, Ascensions included).
     Same server total for all three Works, each its own pace: the Spire first, then the Railway (x1.3), the Forge last (x1.7).
     x1.182 per stage: stage 1 at 12 floors, stage 20 ~290, stage 30 ~1.5k, stage 50 ~43k (Forge ~73k): years of building. */
  const WORK_FLOOR_K = { spire: 1, rail: 1.3, forge: 1.7 };
  const workFloorTarget = (id, i) => Math.round(12 * (WORK_FLOOR_K[id] || 1) * Math.pow(1.182, i));   /* floors for stage i + 1 */
  const workFloorStage = (id, floors) => { let i = 0; while (i < WORK_STAGES && floors >= workFloorTarget(id, i)) i++; return i; };
  /* every floor a player has ever built (also before an Ascension); the first floor of each run is free and not counted */
  const floorsBuiltOf = (p) => (p && p.stats && p.stats.c && p.stats.c.floorsBuilt) || 0;
  // Points per item: gem ores by base value x3 per floor set (gentler than their x9 price, so everyone's ore counts)
  // Points per shipped ore: x1.25 per ore step (gentler than its price), so every player's production matters
  const workPoints = (t) => { const it = ITEMS[t]; if (!it) return 0; if (it.idx !== undefined) return 1 + 0.05 * it.idx; return t === 'star_ore' ? 20 : 1; };
  function worksEffects(stages) { const e = { sell: 0, drill: 0, craft: 0, gild: 0 }; for (const w of WORKS) e[w.buff] += w.per * ((stages && stages[w.id]) || 0); return e; }
  const CONTRIB_RANKS = [
    { name: 'Helper', pts: 1e5, key: 'common' }, { name: 'Builder', pts: 1e6, key: 'common' }, { name: 'Architect', pts: 1e7, key: 'rare' },
    { name: 'Master Builder', pts: 5e7, key: 'rare' }, { name: 'Wonder Maker', pts: 2.5e8, key: 'legendary' }, { name: 'Legend of the Capital', pts: 1e9, key: 'legendary' },
  ];
  const contribRank = (pts) => { let r = -1; for (let i = 0; i < CONTRIB_RANKS.length; i++) if ((pts || 0) >= CONTRIB_RANKS[i].pts) r = i; return r; };
  // Where an item goes when an Export Dock ships it

  // ---------------- Tower style: cosmetics bought with cash, kept forever (like Roblox tycoon decorations) ----------------

  // ---------------- Prestige: ⭐ Stars, earned for climbing (every 10th floor, first time) and for Ascending ----------------
  // Spent in the Prestige Shop on permanent perks. The Lines menu (B) and the Upgrade Station live here: until you buy
  // them you run your tower with the in-world consoles.
  const STAR_FLOOR_EVERY = 10;
  // Tower Core (the machine in the middle of your ground floor): offline earnings wait in its vault until you collect
  // them, and its Overdrive lever doubles production for a while, then needs to recharge.
  const CORE = { boostMs: 120000, rechargeMs: 15 * 60000, reach: 3.8 };
  const ascendStars = (asc) => 10 + 5 * asc;   // stars for your (asc+1)-th Ascension: the ONLY way to earn Prestige Stars
  /* ⭐ F1 run bonus on top of ascendStars, shown live ("Ascend now: +X"): +1 per 1000x the run's first floor price (floor 2, 81.4K) earned
     this run, +1 per 10 Floor Medals on this run's floors; the total bonus is at most half the base. Floor prices are the same in every run,
     so the cash part lands at ~+3 at floor 50 and ~+5 at floor 100 (run 1), ~+10 at floor 200 (run 3); medals fill the rest.
     earned = p.lifetime - p.rs.l (server run tracking), medals = this run's medal tiers. Server and client both call this. */
  const ASC_BONUS = { earnStep: 1000, medalStep: 10, cap: 0.5 };
  function ascendBonus(asc, earned, medals) {
    const base = ascendStars(asc || 0), cap = Math.floor(base * ASC_BONUS.cap), s0 = TOWER.floorCost(absF(asc || 0, 1));
    const e = Math.floor(Math.log10(Math.max(1, (earned || 0) / s0)) / Math.log10(ASC_BONUS.earnStep) + 1e-9), m = Math.floor((medals || 0) / ASC_BONUS.medalStep), bonus = Math.min(cap, e + m);
    return { base, earn: e, medal: m, bonus, cap, total: base + bonus, nextCash: bonus < cap ? s0 * Math.pow(ASC_BONUS.earnStep, e + 1) : 0, nextMedals: bonus < cap ? ASC_BONUS.medalStep * (m + 1) : 0 };
  }
  const RUN_MARKS = (asc) => [10, 25, ...Array.from({ length: (asc || 0) + 1 }, (_, i) => 50 * (i + 1))];   /* F5: floors whose time-to-reach the run report compares */
  // 🏁 Run milestones (T8/R4): goals for the CURRENT run only. They reset every Ascension and each pays once per run
  // (server checkRunGoals; p.run = { a: asc, d: { goalId: 1 } }). Floors 5, 10, 25, then every 25 up to the run's top
  // (every 50th: 👑 key + 1 ⭐); lines standing in the tower 10 → 2000 (only goals the run has room for).
  const _rg = new Map();
  function runGoals(asc) {
    const a = asc || 0; if (_rg.has(a)) return _rg.get(a);
    const cap = maxFloorsFor(a), out = [];
    for (const n of [5, 10, 25, ...Array.from({ length: Math.floor(cap / 25) - 1 }, (_, i) => 50 + 25 * i)]) if (n <= cap)
      out.push({ id: 'f' + n, kind: 'floors', n, icon: '🏗️', text: `Reach floor ${n}`, key: n % 50 === 0 ? 'legendary' : n >= 25 ? 'rare' : 'common', stars: n % 50 === 0 ? 1 : 0 });
    [10, 50, 100, 250, 500, 1000, 2000].forEach((n, i) => { if (n <= cap * LINES.PER_FLOOR) out.push({ id: 'l' + n, kind: 'lines', n, icon: '🛒', text: `Have ${n} lines`, key: i < 2 ? 'common' : i < 4 ? 'rare' : 'legendary', stars: 0 }); });
    _rg.set(a, out); return out;
  }
  const runGoalVal = (g, floors, lines) => (g.kind === 'floors' ? floors : lines) || 0;
  // ⭐ Tower perks (Perks menu, K → Tower), bought with Prestige Stars from Ascending. Levels live in p.shop.
  const holdBuyGap = (l) => +(1.0 * Math.pow(0.7, l || 0)).toFixed(3);   /* 1 s (slower than clicking) → 0.058 s at Lv 8 (~17 buys/s, faster than anyone clicks) */   /* seconds between buys while you hold click on a tower button (Quick Fingers perk) */
  const PRESTIGE_BRANCHES = {
    velocity:   { id: 'velocity',   name: 'Velocity',   icon: '⚡', color: '#38bdf8' },
    wealth:     { id: 'wealth',     name: 'Wealth',     icon: '💰', color: '#facc15' },
    automation: { id: 'automation', name: 'Automation', icon: '🤖', color: '#4ade80' },
  };
  const PRESTIGE_SHOP = [
    { id: 'linesMenu',       branch: 'automation', tier: 3, icon: '📋', name: 'Lines Menu',      max: 1,  cost: () => 15,                    desc: () => 'Open the Lines menu from anywhere (B): buy, upgrade and max every line remotely.' },
    { id: 'station',         branch: 'automation', tier: 1, icon: '🔧', name: 'Upgrade Station', max: 1,  cost: () => 2,                     desc: () => 'Unlocks the Upgrade Station on the north wall of every floor: upgrade a whole floor (or every dropper / upgrader / export) in one press.' },
    { id: 'ore',             branch: 'wealth',     tier: 1, icon: '💰', name: 'Golden Ore',      max: 30, cost: (l) => 1 + Math.floor(l / 3), desc: (l) => `Permanent +10% ore sell value across all floors per level (now +${l * 10}%)` },
    { id: 'drill',           branch: 'velocity',   tier: 1, icon: '⚙️', name: 'Turbo Droppers',  max: 20, cost: (l) => 1 + Math.floor(l / 3), desc: (l) => `All Droppers drop ore +5% faster per level (now +${l * 5}%)` },
    { id: 'gild',            branch: 'wealth',     tier: 2, icon: '✨', name: 'Gilded Touch',    max: 10, cost: (l) => 2 + Math.floor(l / 2), desc: (l) => `+10% gilded-ore chance per level — gilded ore sells for 2.5× (now +${l * 10}%)` },
    { id: 'night',           branch: 'automation', tier: 2, icon: '🌙', name: 'Night Shift',     max: 8,  cost: (l) => 1 + Math.floor(l / 2), desc: (l) => `Your tower earns ${15 + l * 10}% while you're offline (+10% per level)` },
    { id: 'core',            branch: 'velocity',   tier: 2, icon: '⚡', name: 'Core Tuning',     max: 5,  cost: (l) => 2 + l,                desc: (l) => `Tower Core Overdrive (×2 output) lasts +30 s and recharges 1 min faster per level (now +${l * 30} s, -${l} min)` },
    { id: 'mk',              branch: 'velocity',   tier: 2, icon: '🏭', name: 'Head Start',      max: 5,  cost: (l) => 2 + 2 * l,            desc: (l) => `New lines start at ${TOWER.tiers[Math.min(l, TOWER.tiers.length - 1)].name} (+1 Mk per level, skipping early upgrades)` },
    { id: 'belts',           branch: 'velocity',   tier: 3, icon: '➡️', name: 'Greased Belts',   max: 3,  cost: (l) => 3 + 3 * l,            desc: (l) => `New lines start with ${BELT_TIERS[Math.min(l, BELT_TIERS.length - 1)].name}s (higher belt speed cap right away)` },
    { id: 'study',           branch: 'wealth',     tier: 1, icon: '📚', name: 'Fast Learner',    max: 10, cost: (l) => 1 + Math.floor(l / 2), desc: (l) => `+10% player XP from every mode per level — faster level-ups & keys (now +${l * 10}%)` },
    { id: 'keys',            branch: 'wealth',     tier: 3, icon: '🗝️', name: 'Key Collector',   max: 10, cost: (l) => 1 + Math.floor(l / 2), desc: (l) => `${l * 8}% chance per level-up for a bonus 📦 crate key (+8% per level)` },
    { id: 'holdBuy',         branch: 'automation', tier: 1, icon: '👆', name: 'Quick Fingers',   max: 8,  cost: (l) => 1 + l,                desc: (l) => `Hold click on a tower button to keep buying: ${(1 / holdBuyGap(l)).toFixed(1)} buys/s${l < 8 ? ` (next level: ${(1 / holdBuyGap(l + 1)).toFixed(1)}/s)` : ''}` },
    { id: 'robot',           branch: 'automation', tier: 3, icon: '🤖', name: 'Line Robot',      max: 1,  cost: () => 25,                    desc: () => 'Buys the next line on your highest floor by itself whenever you can afford it.' },
    // Tier-4 Capstones (B9)
    { id: 'overdrive_chain', branch: 'velocity',   tier: 4, icon: '⚡', name: 'Overdrive Chain', max: 1,  cost: () => 18,                    desc: () => 'Capstone: All active Robot & Tower Core ability cooldowns recharge 25% faster.' },
    { id: 'midas_ledger',    branch: 'wealth',     tier: 4, icon: '👑', name: 'Midas Ledger',    max: 1,  cost: () => 20,                    desc: () => 'Capstone: Earn +15% more Prestige Stars on every Ascension & Prestige.' },
    { id: 'keeper_vault',    branch: 'automation', tier: 4, icon: '🏛️', name: 'Keeper Vault',    max: 2,  cost: (l) => (l === 0 ? 12 : 24),  desc: (l) => `Capstone: Preserves ${l || 1} chosen floor${(l || 1) > 1 ? 's' : ''} across Prestige (up to 2 Keeper Slots).` },
  ];
  // 🏭 What the ⭐ Tower perks do on a pad tower (server: padPerkMult, Fever, offline cap). Perks not listed in PAD_PERKS and not in
  // PAD_KEEP only made sense for the old conveyor lines: they are hidden there and refunded once (padPerksV1).
  const PAD_PERKS = {
    ore:   (l) => `+10% tower income per level (now +${l * 10}%)`,
    drill: (l) => `Everything on your floors runs faster: +5% tower income per level (now +${l * 5}%)`,
    gild:  (l) => `+4% tower income per level from gilded ore (now +${l * 4}%)`,
    night: (l) => `Your tower keeps earning for ${24 + l * 3} hours while you're away (+3 h per level)`,
    core:  (l) => `Hyper-Fever lasts 2 s longer per level (now ${30 + l * 2} s)`,
    overdrive_chain: () => 'Capstone: Hyper-Fever charges 25% faster.',
    midas_ledger: () => 'Capstone: +15% more Prestige Stars at Floor 50, 100, 150… (at least +1).',
  };
  const PAD_KEEP = ['study', 'keys', 'keeper_vault'];
  const padPerkOk = (id) => !!PAD_PERKS[id] || PAD_KEEP.includes(id);
  const padPerkMult = (p) => (1 + 0.1 * shopLv(p, 'ore')) * (1 + 0.05 * shopLv(p, 'drill')) * (1 + 0.04 * shopLv(p, 'gild'));
  const OLD_TOWER_PERKS = { sell: (l) => 1 + l, headStart: (l) => 2 + 2 * l, greased: (l) => 3 + 3 * l, architect: (l) => 1 + l, nightShift: (l) => 1 + l, lineRobot: () => 8 };   // refunded once (perksV2)
  const shopLv = (p, id) => (p && p.shop && p.shop[id]) || 0;
  // ---------------- Floor Medals: earned by FINISHING floors ----------------
  // A floor's progress = every upgrade bought on it: each of its 10 lines counts the line itself, its Dropper Mk, both Ore
  // Upgraders (adding them and every level) and its Export Dock levels. Bronze when all 10 lines are built, then Silver /
  // Gold / Platinum / Diamond at 40 / 70 / 90 / 100% of everything bought. Medals are kept per absolute floor
  // (asc * 50 + floor) as the best tier ever reached, so Ascension (which clears machines) keeps them.
  // Every medal adds MEDAL_BONUS to everything you sell, forever.
  const MEDALS = [
    { name: 'Bronze', icon: '🥉', at: 0, col: '#c8692c', need: 'all 10 lines built' }, { name: 'Silver', icon: '🥈', at: 0.4, col: '#dbe4ee', need: '40% of the floor upgraded' },
    { name: 'Gold', icon: '🥇', at: 0.7, col: '#f5a50b', need: '70% upgraded' }, { name: 'Platinum', icon: '💠', at: 0.9, col: '#14d3b8', need: '90% upgraded' },
    { name: 'Diamond', icon: '💎', at: 1, col: '#9b6bff', need: 'every upgrade bought' },
  ];
  const MEDAL_BONUS = 0.005;
  const LINE_PTS = () => 1 + UPGRADES.dropper.max + LINES.UPG_AT.length * (1 + UPGRADES.upgrader.max) + UPGRADES.export.max;
  // one line's progress: { owned, pts, max }
  function lineProgress(machines, F, f, slot) {
    const S0 = LINE_SLOTS[slot], y = F.y0 + S0.row, x0 = F.x0 + S0.x0; let pts = 0, owned = false;
    for (const m of machines) if ((m.f || 0) === f && m.y === y && m.x >= x0 && m.x < x0 + LINES.LEN) {
      if (m.k === 'dropper') { owned = true; pts += 1 + levelOf(m); } else if (m.k === 'upgrader') pts += 1 + levelOf(m); else if (m.k === 'export') pts += levelOf(m);
    }
    return { owned, pts, max: LINE_PTS() };
  }
  // a floor's progress: { lines built, pts, max, frac 0..1 }. Pass only that floor's machines when calling it a lot.
  function floorProgress(machines, F, f) {
    let lines = 0, pts = 0; for (let s = 0; s < LINES.PER_FLOOR; s++) { const l = lineProgress(machines, F, f, s); if (l.owned) lines++; pts += l.pts; }
    const max = LINES.PER_FLOOR * LINE_PTS(); return { lines, pts, max, frac: pts / max };
  }
  const medalOfProgress = (pr) => { if (pr.lines < LINES.PER_FLOOR) return 0; let t = 1; while (t < MEDALS.length && pr.frac >= MEDALS[t].at - 1e-9) t++; return t; };
  const medalCount = (med) => { let c = 0; for (const k in med || {}) c += Math.min(MEDALS.length, med[k] | 0); return c; };
  // ===== 📊 Multiplier categories (T12 / R2). Ore value = base price x one factor per category; categories multiply.
  // Inside a category the bonuses ADD (Side modes, Collection, World), except Prestige, which keeps its old product
  // (Ascension x Golden Ore) so nobody's income drops. A category past its soft cap grows only by log:
  // softCap(v, T) = T x (1 + ln(v / T)) (same value and slope at T). The caps sit past today's players (sim: Ascension 3-4,
  // ~600 medals), so only the runaway late game slows down. Events and boosts are temporary: never capped.
  // w = { sell: Sky Spire share, boom: event factor } (server: worldBuffs()); t = the ore (Codex family bonus).
  const VALUE_CAPS = { prestige: 8, side: 3, collect: 4 };
  const softCap = (v, T) => (!T || v <= T ? v : T * (1 + Math.log(v / T)));
  function valueRaw(p, t, w) {
    const side = sideMult(p), fam = t ? codexFamBonus(t, p) : 0;
    return { prestige: ascSellMult(p.asc) * (1 + 0.1 * shopLv(p, 'ore')), side, collect: 1 + MEDAL_BONUS * ((p && p.medalN) || 0) + fam, world: 1 + ((w && w.sell) || 0), event: (w && w.boom) || 1 };
  }
  const valueMult = (p, t, w) => { const r = valueRaw(p, t, w); return softCap(r.prestige, VALUE_CAPS.prestige) * softCap(r.side, VALUE_CAPS.side) * softCap(r.collect, VALUE_CAPS.collect) * r.world * r.event; };
  /* the Tower panel's "Why am I earning this?" list: [{ id, icon, name, raw, val, cap, parts: [[label, text]] }] */
  function valueCats(p, t, w) {
    const r = valueRaw(p, t, w), pc = (x) => `+${+(x * 100).toFixed(1)}%`, fam = t ? codexFamBonus(t, p) : 0;
    const cat = (id, icon, name, parts) => ({ id, icon, name, raw: r[id], val: softCap(r[id], VALUE_CAPS[id]), cap: VALUE_CAPS[id] || 0, parts: parts.filter((x) => x[1]) });
    return [
      cat('prestige', '⭐', 'Prestige', [['Ascension', p.asc ? `×${ascSellMult(p.asc)}` : ''], ['💰 Golden Ore perk', shopLv(p, 'ore') ? `×${(1 + 0.1 * shopLv(p, 'ore')).toFixed(1)}` : '']]),
      cat('side', '🎮', 'Side modes', [['⛏️ Mine Mastery', masteryMult(p.mine) > 1 ? pc(masteryMult(p.mine) - 1) : ''], ['🧟 Basement', bsmTowerMult(p) > 1 ? pc(bsmTowerMult(p) - 1) : ''], ['🏃 Parkour', pkrTowerMult(p) > 1 ? pc(pkrTowerMult(p) - 1) : ''], ['🐱 Purr Tycoon', purrTowerMult(p) > 1 ? pc(purrTowerMult(p) - 1) : '']]),
      cat('collect', '🏅', 'Collection', [['🏅 Floor Medals', p.medalN ? pc(MEDAL_BONUS * p.medalN) : ''], ['📖 Codex family', fam ? pc(fam) : '']]),
      cat('world', '🌍', 'World', [['🗼 Sky Spire', r.world > 1 ? pc(r.world - 1) : '']]),
      cat('event', '🎉', 'Event', [['💥 Boom event', r.event > 1 ? `×${r.event}` : '']]),
    ];
  }
  const offlineRate = (p) => 0.15 + 0.1 * shopLv(p, 'night');   // 15% while you're away, +10% per Night Shift level

  const walkSpeed = 9, SPRINT = 1.6;

  // ---------------- Progression: levels, pickaxes, boosts, crates, cosmetics ----------------
  const xpForLevel = (L) => Math.round(120 * Math.pow(L, 1.6));
  const FLOOR_XP = 0.4;   // each floor you build is worth 40% of your current level
  const levelReward = (L) => ({ cash: 25 * L, key: L % 50 === 0 ? 'legendary' : L % 10 === 0 ? 'rare' : L % 4 === 0 ? 'common' : null });   /* nerfed 2026-11-11: floors give 40% of a level, so keys came too fast */
  const PICKAXES = [
    { name: 'Wooden Pickaxe',     color: '#a0522d', speed: 1,   cost: 0 },
    { name: 'Stone Pickaxe',      color: '#9ca3af', speed: 1.5, cost: 300,   lvl: 5 },
    { name: 'Iron Pickaxe',       color: '#e5e7eb', speed: 2.2, cost: 2500,  lvl: 15 },
    { name: 'Gold Pickaxe',       color: '#ffd23f', speed: 3.2, cost: 20000, lvl: 30 },
    { name: 'Diamond Pickaxe',    color: '#5ef2ff', speed: 4.6, cost: 160000, lvl: 50 },
    { name: 'Obsidian Pickaxe',   color: '#7c3aed', speed: 6.5, cost: 1.3e6, lvl: 70 },
    { name: 'Starforged Pickaxe', color: '#fff27a', speed: 10,  cost: 1e7,   lvl: 90 },
    // ⭐ Prestige pickaxes: need a mine prestige too, and cost a slice of that prestige's price
    { name: 'Void Pickaxe',        color: '#7c3aed', speed: 14, lvl: 92, pr: 5 },
    { name: 'Nova Pickaxe',        color: '#f472b6', speed: 19, lvl: 95, pr: 15 },
    { name: 'Celestial Pickaxe',   color: '#93c5fd', speed: 26, lvl: 97, pr: 30 },
    { name: 'Eternal Pickaxe',     color: '#fbbf24', speed: 35, lvl: 99, pr: 60 },
    { name: 'Singularity Pickaxe', color: '#f8fafc', speed: 48, lvl: 99, pr: 100 },
  ];
  const pickCost = (def) => (def.pr ? Math.round(prestigeCost(def.pr) * 0.75) : def.cost);
  // Boosts: stored when won, started from the Boosts tab in Crates (C). Each one lifts one stat for a while. Different boosts on the
  // same stat don't stack: the strongest running one counts. zone = where it helps (tower / mine / basement); w = how often
  // crates pick it among its zone (the strong ones are rare). The four original ids keep their keys (stored boosts stay valid).
  const BOOSTS = {
    // tower
    xp50:      { name: 'XP +50%',              icon: '🌟', mins: 20, zone: 'tower', stat: 'xp',     mult: 1.5,  w: 10 },
    xp2x:      { name: 'XP x2',                icon: '✨', mins: 15, zone: 'tower', stat: 'xp',     mult: 2,    w: 5 },
    prod25:    { name: 'Factory +25%',         icon: '🔌', mins: 20, zone: 'tower', stat: 'prod',   mult: 1.25, w: 10 },
    prod50:    { name: 'Factory +50%',         icon: '🔋', mins: 15, zone: 'tower', stat: 'prod',   mult: 1.5,  w: 6 },
    overdrive: { name: 'Factory Overdrive x2', icon: '⚡', mins: 10, zone: 'tower', stat: 'prod',   mult: 2,    w: 3 },
    cash25:    { name: 'Sales +25%',           icon: '💵', mins: 15, zone: 'tower', stat: 'cash',   mult: 1.25, w: 10 },
    cash50:    { name: 'Sales +50%',           icon: '💸', mins: 10, zone: 'tower', stat: 'cash',   mult: 1.5,  w: 5 },
    cash3x:    { name: 'Gold Rush x3',         icon: '🤑', mins: 5,  zone: 'tower', stat: 'cash',   mult: 3,    w: 1 },
    works2x:   { name: 'Builder Spirit x2',    icon: '🏛️', mins: 20, zone: 'tower', stat: 'works',  mult: 2,    w: 6 },
    boss2x:    { name: 'Boss Slayer x2',       icon: '🗡️', mins: 10, zone: 'tower', stat: 'boss',   mult: 2,    w: 5 },
    // mine
    shard25:   { name: 'Shards +25%',          icon: '💠', mins: 20, zone: 'mine', stat: 'shards',  mult: 1.25, w: 10, mine: true },
    shard50:   { name: 'Shards +50%',          icon: '💎', mins: 15, zone: 'mine', stat: 'shards',  mult: 1.5,  w: 6,  mine: true },
    sell2x:    { name: 'Mine Sell x2',         icon: '💰', mins: 10, zone: 'mine', stat: 'shards',  mult: 2,    w: 3,  mine: true },
    mxp50:     { name: 'Mining XP +50%',       icon: '📘', mins: 20, zone: 'mine', stat: 'mxp',     mult: 1.5,  w: 9,  mine: true },
    mxp2x:     { name: 'Mining XP x2',         icon: '⛏️', mins: 15, zone: 'mine', stat: 'mxp',     mult: 2,    w: 4,  mine: true },
    lucky:     { name: 'Lucky Streak',         icon: '🍀', mins: 10, zone: 'mine', stat: 'lucky',   mult: 2,    w: 5,  mine: true },
    // basement
    scrap25:   { name: 'Scrap +25%',           icon: '🔩', mins: 20, zone: 'bsm',  stat: 'scrap',   mult: 1.25, w: 10, bsm: true },
    scrap50:   { name: 'Scrap +50%',           icon: '⚙️', mins: 15, zone: 'bsm',  stat: 'scrap',   mult: 1.5,  w: 6,  bsm: true },
    scrap2x:   { name: 'Scrap x2',             icon: '🧲', mins: 10, zone: 'bsm',  stat: 'scrap',   mult: 2,    w: 3,  bsm: true },
    cxp2x:     { name: 'Combat XP x2',         icon: '⚔️', mins: 15, zone: 'bsm',  stat: 'cxp',     mult: 2,    w: 7,  bsm: true },
    dmg25:     { name: 'Hollow Points +25%',   icon: '🎯', mins: 10, zone: 'bsm',  stat: 'dmg',     mult: 1.25, w: 7,  bsm: true },
    armor:     { name: 'Riveted Plating',      icon: '🛡️', mins: 10, zone: 'bsm',  stat: 'armor',   mult: 0.75, w: 6,  bsm: true },
    regen3x:   { name: 'Field Medic x3',       icon: '🩹', mins: 10, zone: 'bsm',  stat: 'regen',   mult: 3,    w: 6,  bsm: true },
  };
  const BOOST_DESC = { xp: 'XP', prod: 'factory speed', cash: 'tower sales', works: 'Great Works points', boss: 'World Boss damage', shards: 'Shards from mining', mxp: 'Mining XP', lucky: 'Lucky Block bursts', scrap: 'Scrap from kills', cxp: 'Combat XP', dmg: 'gun damage', armor: 'damage taken', regen: 'health regen' };
  const boostText = (id) => { const B = BOOSTS[id]; if (!B) return ''; return B.mult < 1 ? `-${Math.round((1 - B.mult) * 100)}% ${BOOST_DESC[B.stat]}` : B.mult >= 2 ? `x${B.mult} ${BOOST_DESC[B.stat]}` : `+${Math.round((B.mult - 1) * 100)}% ${BOOST_DESC[B.stat]}`; };
  // the strongest running boost on a stat (running = { id: endTime } on the server)
  const boostMult = (running, stat, now = Date.now()) => { let m = 1; for (const [id, end] of Object.entries(running || {})) { const B = BOOSTS[id]; if (!B || B.stat !== stat || !(end > now)) continue; if (Math.abs(B.mult - 1) > Math.abs(m - 1)) m = B.mult; } return m; };
  const pickBoost = (zone, rnd = Math.random) => { const ids = Object.keys(BOOSTS).filter((k) => BOOSTS[k].zone === zone), tot = ids.reduce((a, k) => a + BOOSTS[k].w, 0); let x = rnd() * tot; for (const k of ids) { x -= BOOSTS[k].w; if (x < 0) return k; } return ids[0]; };
  // Crate reward tables. w = weight (per crate kind for the tower crates: [common, rare, legendary]); r = rarity colour; n = name in
  // the odds list. Lots of small varied rewards; the big ones (Jackpot, Mother Lode, Scrap Cache, Prison Token...) stay rare.
  const CRATE_POOLS = {
    tower: [
      { id: 'cash_s',   n: '💵 Pocket change',          r: 'common',    w: [16, 6, 0] },
      { id: 'cash',     n: '💵 Cash',                   r: 'common',    w: [14, 12, 6] },
      { id: 'cash_l',   n: '💰 Cash bundle (x3)',        r: 'uncommon',  w: [4, 8, 6] },
      { id: 'jackpot',  n: '🎰 JACKPOT (x25 cash)',      r: 'legendary', w: [0.15, 0.5, 1] },
      { id: 'boost',    n: '🚀 Tower boost',             r: 'uncommon',  w: [9, 9, 8] },
      { id: 'boost_x',  n: '🚀 Mine / Basement boost',    r: 'uncommon',  w: [3, 3, 3] },
      { id: 'bpack',    n: '🎁 Boost Pack (3 boosts)',    r: 'rare',      w: [0.4, 1, 2.5] },
      { id: 'xp',       n: '✨ XP (part of a level)',     r: 'common',    w: [10, 8, 6] },
      { id: 'lvl',      n: '🆙 A whole level',            r: 'rare',      w: [0.6, 2, 4] },
      { id: 'shards',   n: '💠 Shards',                  r: 'common',    w: [6, 5, 4] },
      { id: 'scrap',    n: '🔩 Scrap',                   r: 'common',    w: [4, 4, 3] },
      { id: 'key_up',   n: '🔑 Better crate key',         r: 'rare',      w: [6, 6, 0] },
      { id: 'key_mine', n: "⛏️ Miner's key",              r: 'uncommon',  w: [2, 2, 2] },
      { id: 'key_bsm',  n: '🔩 Scrap Crate key',          r: 'uncommon',  w: [1.5, 1.5, 1.5] },
      { id: 'cos',      n: '🎨 Cosmetic',                r: 'rare',      w: [15, 30, 45] },
      { id: 'key_myth', n: '🌈 MYTHIC CRATE KEY',           r: 'legendary', w: [0, 0.15, 1.2] },
    ],
    mine: [
      { id: 'sh_s',     n: '💠 Shards (a bit of your next rank)', r: 'common',   w: 40 },
      { id: 'sh_m',     n: '💠 Shard pile',              r: 'uncommon',  w: 14 },
      { id: 'sh_l',     n: '💠 Shard heap',              r: 'rare',      w: 4 },
      { id: 'lode',     n: '🌋 MOTHER LODE (3 ranks)',    r: 'legendary', w: 0.5 },
      { id: 'mxp',      n: '⛏️ Mining XP',               r: 'common',    w: 9 },
      { id: 'mxp_l',    n: '📘 Big Mining XP',            r: 'rare',      w: 2 },
      { id: 'ctr',      n: '📜 A Mine Contract done for you', r: 'uncommon', w: 5 },
      { id: 'rushnow',  n: '⚡ Instant Ore Rush',          r: 'rare',      w: 1.5 },
      { id: 'boost',    n: '🚀 Mine boost',               r: 'uncommon',  w: 7 },
      { id: 'bpack',    n: '🎁 Mine Boost Pack (3)',      r: 'rare',      w: 0.8 },
      { id: 'ptok',     n: '🔶 PRISON TOKEN',             r: 'legendary', w: 0.25 },
      { id: 'cash',     n: '💵 Tower cash',               r: 'common',    w: 4 },
      { id: 'xp',       n: '✨ XP',                      r: 'common',    w: 3 },
      { id: 'key_c',    n: '📦 Common Crate key',          r: 'uncommon',  w: 2 },
      { id: 'key_bsm',  n: '🔩 Scrap Crate key',          r: 'uncommon',  w: 1 },
    ],
    bsm: [
      { id: 'sc_s',     n: '🔩 Scrap',                   r: 'common',    w: 40 },
      { id: 'sc_m',     n: '🔩 Scrap pile',               r: 'uncommon',  w: 12 },
      { id: 'sc_l',     n: '🔩 Scrap heap',               r: 'rare',      w: 3 },
      { id: 'cache',    n: '🔩 SCRAP CACHE (x30)',        r: 'legendary', w: 0.5 },
      { id: 'cxp',      n: '⚔️ Combat XP',               r: 'common',    w: 8 },
      { id: 'cxp_l',    n: '⚔️ Big Combat XP',            r: 'rare',      w: 2 },
      { id: 'gunup',    n: '⬆️ Free gun upgrade',          r: 'rare',      w: 4 },
      { id: 'gunup3',   n: '⏫ 3 free gun upgrades',       r: 'legendary', w: 0.6 },
      { id: 'perk',     n: '🧰 Free perk level',          r: 'rare',      w: 1.5 },
      { id: 'boost',    n: '🚀 Basement boost',           r: 'uncommon',  w: 7 },
      { id: 'bpack',    n: '🎁 Basement Boost Pack (3)',   r: 'rare',      w: 0.8 },
      { id: 'cash',     n: '💵 Tower cash',               r: 'common',    w: 4 },
      { id: 'shards',   n: '💠 Shards',                  r: 'common',    w: 2 },
      { id: 'key_c',    n: '📦 Common Crate key',          r: 'uncommon',  w: 2 },
      { id: 'key_mine', n: "⛏️ Miner's key",              r: 'uncommon',  w: 1 },
    ],
    titan: [
      { id: 'cash_l',   n: '💰 Big cash bundle',           r: 'common',    w: 26 },
      { id: 'jackpot',  n: '🎰 JACKPOT',                    r: 'legendary', w: 1.2 },
      { id: 'bpack',    n: '🎁 Boost Pack (3 boosts)',      r: 'uncommon',  w: 14 },
      { id: 'lvl',      n: '🆙 A whole level',              r: 'uncommon',  w: 10 },
      { id: 'star',     n: '⭐ Prestige Star',              r: 'rare',      w: 4 },
      { id: 'core',     n: '🔥 Boss Core',                  r: 'rare',      w: 4 },
      { id: 'ptok',     n: '🔶 Prison Token',               r: 'rare',      w: 3 },
      { id: 'key_leg',  n: '👑 Legendary key',              r: 'rare',      w: 5 },
      { id: 'cos',      n: '🎨 Cosmetic (rare or better)',  r: 'rare',      w: 20 },
    ],
    builder: [
      { id: 'cash',     n: '💵 Cash',                       r: 'common',    w: 30 },
      { id: 'cash_l',   n: '💰 Cash bundle',                r: 'uncommon',  w: 12 },
      { id: 'boost',    n: '🚀 Tower boost',                r: 'uncommon',  w: 12 },
      { id: 'works',    n: '🏛️ Great Works points',         r: 'uncommon',  w: 14 },
      { id: 'star',     n: '⭐ Prestige Star',              r: 'rare',      w: 2 },
      { id: 'key_up',   n: '🔑 Better crate key',           r: 'rare',      w: 6 },
      { id: 'cos',      n: '🎨 Cosmetic',                   r: 'rare',      w: 14 },
    ],
    daily: [
      { id: 'cash',     n: '💵 Cash',                       r: 'common',    w: 20 },
      { id: 'xp',       n: '✨ XP',                         r: 'common',    w: 16 },
      { id: 'shards',   n: '💠 Shards',                     r: 'common',    w: 12 },
      { id: 'scrap',    n: '🔩 Scrap',                      r: 'common',    w: 10 },
      { id: 'boost_x',  n: '🚀 Boost for any mode',         r: 'uncommon',  w: 8 },
      { id: 'key_mine', n: "⛏️ Miner's key",                r: 'uncommon',  w: 5 },
      { id: 'key_bsm',  n: '🔩 Scrap Crate key',            r: 'uncommon',  w: 5 },
      { id: 'cos',      n: '🎨 Cosmetic',                   r: 'rare',      w: 8 },
    ],
    mythic: [
      { id: 'cos',      n: '🎨 Cosmetic (epic or better)',  r: 'legendary', w: 45 },
      { id: 'star3',    n: '⭐ 3 Prestige Stars',           r: 'legendary', w: 10 },
      { id: 'ptok3',    n: '🔶 3 Prison Tokens',            r: 'legendary', w: 10 },
      { id: 'core3',    n: '🔥 3 Boss Cores',               r: 'legendary', w: 10 },
      { id: 'jackpot',  n: '🎰 MEGA JACKPOT',               r: 'legendary', w: 12 },
      { id: 'bpack',    n: '🎁 Boost Pack (3 long boosts)', r: 'legendary', w: 5 },
    ],
  };
  const poolOf = (kind) => (CRATE_POOLS[kind] && kind !== 'tower' ? CRATE_POOLS[kind] : CRATE_POOLS.tower);
  const poolW = (kind, e) => (Array.isArray(e.w) ? e.w[{ common: 0, rare: 1, legendary: 2 }[kind] ?? 0] : e.w);
  // The server draw, reel and player's odds list use the same eligible rewards.
  function eligiblePool(kind,p) {
    return poolOf(kind).filter(e=>{
      if (!poolW(kind,e)) return false;
      if (!p) return true;
      if (e.id==='ptok'||e.id==='ptok3') return mineMastery(p.mine)>=26;
      if (e.id==='core'||e.id==='core3') return p.bsm.best>=10;
      if (e.id==='star'||e.id==='star3') return p.asc>0;
      return true;
    });
  }
  const rollPool = (kind, rnd = Math.random, p) => { const P = eligiblePool(kind,p), tot = P.reduce((a, e) => a + poolW(kind, e), 0); let x = rnd() * tot; for (const e of P) { x -= poolW(kind, e); if (x < 0) return e; } return P[P.length - 1]; };
  const poolOdds = (kind,p) => { const P = eligiblePool(kind,p), tot = P.reduce((a, e) => a + poolW(kind, e), 0); return P.map((e) => ({ ...e, pct: (poolW(kind, e) / tot) * 100 })); };
  const PITY_MAX = 40;
  // Cosmetic tier weights are percentages in RARITY_ORDER, conditional on a cosmetic roll.
  const COS_ODDS = {
    common:[80,17,2.7,.28,.02], rare:[0,62,30,7.5,.5], legendary:[0,0,45,50,5],
    titan:[0,55,33,10,2], builder:[40,42,14,3.6,.4], daily:[55,33,10,1.8,.2], mythic:[0,0,40,45,15]
  };
  const keyChance = misses => misses >= PITY_MAX-1 ? 1 : Math.max(0,misses-29)*.02;
  function crateProgress(p,kind,rarity,rnd=Math.random) {
    const pity = p.pity ??= {}, n = pity[kind] || 0;
    p.dust = (p.dust || 0)+1;
    const bonus = rarity !== 'legendary' && rnd()<keyChance(n);
    pity[kind] = bonus || rarity==='legendary' ? 0 : n+1;
    return bonus;
  }
  // Tower crates (keys from levels, quests, achievements, bosses, medals) give tower rewards: cash, tower boosts, cosmetics.
  // The Miner's Crate (keys only from mining: Lucky Blocks, rank-ups, mining levels, prestiges) gives mine rewards, sized
  // to your NEXT mine rank so it speeds you up but never skips ranks for you.
  const CRATES = {
    common:    { name: 'Common Crate',    color: '#94a3b8', icon: '📦', mult: 1 },
    rare:      { name: 'Rare Crate',      color: '#3b82f6', icon: '💎', mult: 4 },
    legendary: { name: 'Legendary Crate', color: '#f59e0b', icon: '👑', mult: 15 },
    mine:      { name: "Miner's Crate",   color: '#22d3ee', icon: '⛏️', mult: 1, mine: true },
    bsm:       { name: 'Scrap Crate',     color: '#f97316', icon: '🔩', mult: 1, bsm: true },
    titan:     { name: 'Titan Crate',     color: '#ef4444', icon: '🤖', mult: 6 },                   // everyone who fights the Scrap Titan
    builder:   { name: "Builder's Crate", color: '#eab308', icon: '🏗️', mult: 3 },                   // Great Works stages you helped build
    daily:     { name: 'Daily Crate',     color: '#10b981', icon: '📅', mult: 2 },                   // all three daily quests, 7-day streaks
    mythic:    { name: 'Mythic Crate',    color: '#ff3d7f', icon: '🌈', mult: 40 },                  // very rare: legendary crates, top achievements   // Sky Isles keys: rebirths, new isles, Index milestones, Sky Vaults   // Basement keys: every new 5th floor, Furnace Wardens, Bounties, rare drops
  };
  const LEVEL_UNLOCKS = { 3: 'hat:hardhat', 5: 'trail:sparkle', 8: 'hat:party', 12: 'trail:frost', 18: 'hat:tophat', 25: 'trail:flame', 40: 'hat:crown' };

  // ---------------- Achievements & daily quests ----------------
  const sumProduced = (p) => Object.values(p.stats.produced || {}).reduce((a, b) => a + b, 0);
  // ---------------- Achievements: long tiered tracks across every system ----------------
  // Every tier pays XP and achievement points (AP); bigger tiers pay crate keys. Early tiers come fast, the last ones take
  // months. Progress is tracked per track as "the highest tier reached" in p.ach[trackId].
  const countMaxed = (p) => p.machines.reduce((a, m) => a + (UPGRADES[m.k] && (m.lv || 0) >= UPGRADES[m.k].max ? 1 : 0), 0);
  const maxLevelOf = (p, k) => p.machines.reduce((a, m) => (m.k === k ? Math.max(a, m.lv || 0) : a), 0);
  const sc = (p, k) => (p && p.stats && p.stats.c && p.stats.c[k]) || 0;   // a stats counter (server bump(); Profile -> Stats)
  const ACH_TRACKS = [
    { id: 'produce',  cat: 'Tower',   icon: '🏭', name: 'Ore Shipper',        desc: (n) => `Ship ${fmt(n)} ore`,                       stat: (p) => sumProduced(p),                tiers: [100, 1e3, 1e4, 5e4, 2.5e5, 1e6, 5e6, 2.5e7, 1e8, 1e9] },
    { id: 'lines',    cat: 'Tower',   icon: '🛒', name: 'Line Builder',       desc: (n) => `Own ${n} conveyor lines at once`,          stat: (p) => countOf(p.machines, 'dropper'), tiers: [2, 5, 10, 20, 40, 75, 125, 200, 350, 500] },
    { id: 'floors',   cat: 'Tower',   icon: '🏙️', name: 'Skyscraper',         desc: (n) => `Build a ${n}-floor tower`,                stat: (p) => absF(p.asc, p.floors || 1),                 tiers: [2, 5, 10, 20, 35, 50, 100, 150, 200, 250] },
    { id: 'dropper',  cat: 'Tower',   icon: '⚙️', name: 'Dropper Engineer',   desc: (n) => `Upgrade a Dropper to ${TOWER.tiers[n].name}`, stat: (p) => maxLevelOf(p, 'dropper'),    tiers: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
    { id: 'upgraders',cat: 'Tower',   icon: '✨', name: 'Ore Alchemist',      desc: (n) => n > 1 ? `Own ${n} Ore Upgraders at once` : 'Install an Ore Upgrader',           stat: (p) => countOf(p.machines, 'upgrader'), tiers: [1, 5, 10, 25, 50, 100, 250, 500] },
    { id: 'maxed',    cat: 'Tower',   icon: '💯', name: 'Perfectionist',      desc: (n) => n > 1 ? `Have ${n} fully upgraded machines` : 'Fully upgrade a machine',        stat: (p) => countMaxed(p),                 tiers: [1, 10, 50, 150, 400, 1000, 2500] },
    { id: 'gilded',   cat: 'Tower',   icon: '🌟', name: 'Gold Rush',          desc: (n) => `Ship ${fmt(n)} gilded or boosted ore`,      stat: (p) => p.stats.boosted || 0,          tiers: [10, 100, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8] },
    { id: 'asc',      cat: 'Tower',   icon: '⭐', name: 'Ascended',           desc: (n) => `Ascend your tower ${n} time${n > 1 ? 's' : ''}`, stat: (p) => p.asc || 0,                   tiers: [1, 2, 3, 4] },
    { id: 'earn',     cat: 'Wealth',  icon: '💰', name: 'Money Maker',        desc: (n) => `Earn $${fmt(n)} in total`,                 stat: (p) => p.lifetime || 0,               tiers: [1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e15] },
    { id: 'stars',    cat: 'Tower',   icon: '⭐', name: 'Star Collector',     desc: (n) => `Earn ${n} Prestige Stars in total`,          stat: (p) => (p.stars || 0) + Object.entries(p.shop || {}).reduce((a, [id, l]) => { const d = PRESTIGE_SHOP.find((x) => x.id === id); for (let i = 0; d && i < l; i++) a += d.cost(i); return a; }, 0), tiers: [1, 5, 10, 25, 50, 100, 200] },
    { id: 'sold',     cat: 'Wealth',  icon: '📈', name: 'Big Seller',         desc: (n) => `Sell ${fmt(n)} ore`,                     stat: (p) => p.stats.sold || 0,             tiers: [100, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9] },
    { id: 'works',    cat: 'Capital', icon: '🏛️', name: 'Builder of Wonders', desc: (n) => `Give ${fmt(n)} points to the Great Works`,  stat: (p) => p.contrib || 0,                tiers: [100, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9] },
    { id: 'boss',     cat: 'Capital', icon: '🤖', name: 'Titan Slayer',       desc: (n) => `Help defeat ${n} World Boss${n > 1 ? 'es' : ''}`, stat: (p) => p.stats.bossKills || 0,    tiers: [1, 5, 25, 100, 500] },
    { id: 'bossDmg',  cat: 'Capital', icon: '💥', name: 'Heavy Hitter',       desc: (n) => `Deal ${fmt(n)} damage to World Bosses`,     stat: (p) => p.stats.bossDmg || 0,          tiers: [1e3, 1e4, 1e5, 1e6, 1e7, 1e8] },
    { id: 'mined',    cat: 'Mine',    icon: '⛏️', name: 'Deep Delver',        desc: (n) => `Mine ${fmt(n)} blocks`,                    stat: (p) => p.mine.mined || 0,             tiers: [100, 1e3, 5e3, 2.5e4, 1e5, 5e5, 2e6, 1e7, 5e7] },
    { id: 'mastery',  cat: 'Mine',    icon: '🏅', name: 'Mine Master',        desc: (n) => `Reach Mine Mastery ${n}`,                  stat: (p) => mineMastery(p.mine),           tiers: [5, 10, 15, 20, 25, 51, 77, 129, 259, 519] },
    { id: 'prestige', cat: 'Mine',    icon: '🌀', name: 'Born Again',         desc: (n) => `Prestige your mine ${n} time${n > 1 ? 's' : ''}`, stat: (p) => Math.floor(mineMastery(p.mine) / 26), tiers: [1, 3, 5, 10, 25, 50, 100, 200, 350, 500, 750, 1000] },
    { id: 'overdrive', cat: 'Tower', icon: '⚡', name: 'Overclocker',       desc: (n) => `Pull the Overdrive lever ${n} time${n > 1 ? 's' : ''}`, stat: (p) => p.stats.overdrives || 0, tiers: [1, 10, 50, 200, 1000, 3000] },
    { id: 'mlevel',   cat: 'Mine',    icon: '⛏️', name: 'Miner',              desc: (n) => `Reach Mining level ${n}`,                  stat: (p) => skillLevel(p.mine.xp || 0),     tiers: [10, 20, 30, 40, 50, 60, 70, 80, 90, 99, 150, 250, 500] },
    { id: 'lucky',    cat: 'Mine',    icon: '🍀', name: 'Lucky Strike',       desc: (n) => MINE2 ? `Open ${n} Supply Crate${n > 1 ? 's' : ''} in the Mine` : n > 1 ? `Break ${n} Lucky Blocks` : 'Break a Lucky Block',                  stat: (p) => p.stats.lucky || 0,            tiers: [1, 10, 50, 250, 1000, 5000] },
    { id: 'level',    cat: 'Player',  icon: '🎖️', name: 'Veteran',            desc: (n) => `Reach level ${n}`,                         stat: (p) => p.level || 1,                  tiers: [5, 10, 25, 50, 75, 100, 150, 200, 300] },
    { id: 'crates',   cat: 'Player',  icon: '🎁', name: 'Unboxer',            desc: (n) => n > 1 ? `Open ${n} crates` : 'Open a crate',                         stat: (p) => p.stats.crates || 0,           tiers: [1, 10, 50, 250, 1000, 5000] },
    { id: 'cosmetics',cat: 'Player',  icon: '🎩', name: 'Fashionista',        desc: (n) => n > 1 ? `Collect ${n} cosmetics` : 'Collect a cosmetic',             stat: (p) => ((p.cos && p.cos.own) || []).length + ((p.tcos && p.tcos.own) || []).length, tiers: [1, 5, 15, 40, 100, 250] },
    { id: 'streak',   cat: 'Player',  icon: '📅', name: 'Regular',            desc: (n) => `Play ${n} days in a row`,                  stat: (p) => p.streak || 0,                 tiers: [3, 7, 14, 30, 60, 100, 365] },
    { id: 'playtime', cat: 'Player',  icon: '⏱️', name: 'Dedicated',          desc: (n) => n > 1 ? `Play for ${n} hours` : 'Play for an hour',                      stat: (p) => Math.floor((p.playtime || 0) / 3600), tiers: [1, 5, 25, 100, 250, 500, 1000] },
    { id: 'guild',    cat: 'Player',  icon: '🛡️', name: 'Better Together',    desc: () => 'Join a guild',                               stat: (p) => (p.guild ? 1 : 0),             tiers: [1] },
    // ---- from the stats counters ----
    ...[
      ['floorsBuilt', 'Tower', '🏗️', 'Architect', (n) => `Build ${fmt(n)} floors in total`, 'floorsBuilt', [1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500]],
      ['linesBought', 'Tower', '🧱', 'Line Tycoon', (n) => `Buy ${fmt(n)} conveyor lines in total`, 'linesBought', [5, 25, 100, 250, 500, 1000, 2500, 10000]],
      ['upgradesBought', 'Tower', '🔧', 'Tinkerer', (n) => `Buy ${fmt(n)} upgrade levels`, 'upgradesBought', [10, 100, 500, 2500, 10000, 50000, 250000]],
      ['shinies', 'Tower', '✨', 'Shiny Hunter', (n) => n > 1 ? `Find ${fmt(n)} Shiny Droppers` : 'Find a Shiny Dropper', 'shiniesFound', [1, 3, 10, 25, 50]],
      ['vips', 'Tower', '🎩', 'Host', (n) => `Welcome ${fmt(n)} tower VIPs`, 'vipsMet', [1, 10, 50, 200, 1000, 5000]],
      ['upgradersAdded', 'Tower', '🔮', 'Gatekeeper', (n) => `Add ${fmt(n)} Ore Upgraders`, 'upgradersAdded', [5, 25, 100, 500, 2000, 5000]],
      ['vaultCollects', 'Tower', '🏦', 'Collector', (n) => `Collect your Tower Core vault ${fmt(n)} times`, 'vaultCollects', [1, 10, 50, 200, 1000]],
      ['offlineCash', 'Wealth', '🌙', 'Sleep Earner', (n) => `Earn $${fmt(n)} while away`, 'offlineCash', [1e4, 1e6, 1e8, 1e10, 1e12, 1e15, 1e18]],
      ['cashSpent', 'Wealth', '💸', 'Big Spender', (n) => `Spend $${fmt(n)}`, 'cashSpent', [1e4, 1e6, 1e8, 1e10, 1e12, 1e15, 1e18, 1e21]],
      ['tradesMade', 'Wealth', '🛒', 'Haggler', (n) => `Make ${fmt(n)} trader deals`, 'tradesMade', [1, 10, 50, 200, 1000]],
      ['towerCos', 'Wealth', '🏙️', 'Interior Designer', (n) => `Buy ${fmt(n)} tower cosmetics`, 'towerCosBought', [1, 5, 15, 40, 100, 250, 410]],
      ['shardsEarned', 'Mine', '💠', 'Shard Hoarder', (n) => `Earn ${fmt(n)} Shards`, 'shardsEarned', [1e3, 1e5, 1e7, 1e9, 1e11, 1e13]],
      ['rankUps', 'Mine', '🪜', 'Climber', (n) => `Rank up your mine ${fmt(n)} times`, 'rankUps', [1, 10, 26, 100, 500, 2600]],
      ['enchants', 'Mine', '✨', 'Enchanter', (n) => `Buy ${fmt(n)} enchant levels`, 'enchantsBought', [1, 10, 50, 150]],
      ['backpacks', 'Mine', '🎒', 'Ore Merchant', (n) => `Sell your backpack ${fmt(n)} times`, 'backpackSales', [1, 25, 100, 500, 2500]],
      ['mineTrips', 'Mine', '🚪', 'Commuter', (n) => `Enter your mine ${fmt(n)} times`, 'mineTrips', [1, 10, 50, 250, 1000]],
      ['bedrock', 'Mine', '🕳️', 'Rock Bottom', (n) => `Mine ${fmt(n)} blocks at the very bottom of the mine`, 'bedrockReached', [1, 50, 500, 5000]],
      ['pkrStars', 'Parkour', '⭐', 'Star Runner', (n) => `Earn ${fmt(n)} Parkour stars`, (p) => (p.pkr && p.pkr.stars) || 0, [3, 10, 25, 50, 80, 120]],
      ['pkrLevels', 'Parkour', '🏃', 'Freerunner', (n) => `Beat ${fmt(n)} Parkour levels`, 'pkrLevels', [1, 5, 10, 20, 30, 40]],
      ['pkrSpire', 'Parkour', '🗼', 'Spire Climber', (n) => `Climb ${fmt(n)} m up the Endless Spire`, (p) => (p.pkr && p.pkr.end) || 0, [25, 50, 100, 200, 400, 800]],
      ['pkrMedals', 'Parkour', '🥇', 'Medalist', (n) => `Earn ${fmt(n)} time-trial medal tiers (bronze 1, silver 2, gold 3)`, (p) => (p.pkr && p.pkr.med) || 0, [1, 3, 6, 10, 15]],
      ['pkrRuns', 'Parkour', '👟', 'Marathoner', (n) => `Finish ${fmt(n)} Parkour runs`, 'pkrRuns', [10, 50, 200, 1000]],
      ['keys', 'Player', '🗝️', 'Key Keeper', (n) => `Earn ${fmt(n)} crate keys`, (p) => sc(p, 'keys_common') + sc(p, 'keys_rare') + sc(p, 'keys_legendary') + sc(p, 'keys_mine'), [10, 50, 250, 1000, 5000, 25000]],
      ['unboxed', 'Player', '📦', 'Unboxing Star', (n) => `Unbox ${fmt(n)} cosmetics`, 'cosUnboxed', [1, 10, 50, 150, 300]],
      ['legendaryCos', 'Player', '👑', 'Legendary Luck', (n) => `Unbox ${fmt(n)} Legendary cosmetics`, 'cos_legendary', [1, 5, 15, 40]],
      ['mythicCos', 'Player', '🌈', 'Mythical', (n) => `Unbox ${fmt(n)} Mythic cosmetic${n > 1 ? 's' : ''}`, 'cos_mythic', [1, 3, 10, 25]],
      ['outfits', 'Player', '🪞', 'Stylist', (n) => `Change your outfit ${fmt(n)} times`, 'outfitChanges', [1, 25, 100, 500]],
      ['days', 'Player', '📆', 'Old Friend', (n) => `Play on ${fmt(n)} different days`, 'daysPlayed', [2, 7, 30, 100, 365, 1000]],
      ['logins', 'Player', '👋', 'Welcome Back', (n) => `Log in ${fmt(n)} times`, 'logins', [5, 25, 100, 500, 2000]],
      ['chat', 'Player', '💬', 'Chatterbox', (n) => `Send ${fmt(n)} chat messages`, 'chatMessages', [1, 25, 100, 500, 2500]],
      ['dailyDone', 'Player', '📋', 'Taskmaster', (n) => `Complete ${fmt(n)} daily quests`, 'dailyDone', [1, 10, 50, 150, 500, 1500]],
      ['distance', 'World', '🧭', 'Explorer', (n) => `Walk ${n >= 1000 ? fmt(n / 1000) + ' km' : n + ' m'}`, 'distance', [500, 2000, 10000, 50000, 250000, 1e6]],
      ['jumps', 'World', '🦘', 'Bunny Hop', (n) => `Jump ${fmt(n)} times`, 'jumps', [10, 100, 1000, 10000, 100000]],
      ['ragdolls', 'World', '🫠', 'Ragdoll Physics', (n) => `Ragdoll ${fmt(n)} time${n > 1 ? 's' : ''}`, 'ragdolls', [1, 10, 100, 1000, 5000]],
      ['travels', 'World', '🧳', 'Globetrotter', (n) => `Fast-travel ${fmt(n)} times`, 'travels', [1, 10, 50, 250, 1000]],
      ['elevator', 'World', '🛗', 'Going Up', (n) => `Ride the elevator ${fmt(n)} times`, 'elevatorRides', [5, 50, 250, 1000, 5000]],
      ['starOre', 'World', '☄️', 'Stargazer', (n) => `Catch ${fmt(n)} Star Ore in Meteor Showers`, 'starOre', [5, 50, 250, 1000, 5000]],
      ['keysCaught', 'World', '🗝️', 'Key Catcher', (n) => `Catch ${fmt(n)} keys in a Key Fall`, 'keysCaught', [1, 10, 50, 200]],
      ['bossSwings', 'World', '🗡️', 'Relentless', (n) => `Swing at World Bosses ${fmt(n)} times`, 'bossSwings', [50, 500, 5000, 50000]],
      ['gems', 'Mine', '💎', 'Gem Hunter', (n) => `Mine ${fmt(n)} Diamonds, Emeralds or Amethysts`, (p) => sc(p, 'mined_7') + sc(p, 'mined_8') + sc(p, 'mined_9'), [1, 25, 250, 2500, 25000, 250000]],
    ].map(([id, cat, icon, name, desc, key, tiers]) => ({ id, cat: cat === 'World' ? 'Capital' : cat, icon, name, desc, stat: typeof key === 'function' ? key : (p) => sc(p, key), tiers })),
  ];
  // Reward for reaching tier i (0-based) of a track
  const achReward = (i) => ({ xp: Math.round(200 * Math.pow(1.8, i)), ap: 10 * (i + 1), key: i >= 8 ? 'mythic' : i >= 6 ? 'legendary' : i >= 3 ? 'rare' : i >= 1 ? 'common' : null });
  const ACH_TIERS = ACH_TRACKS.reduce((a, t) => a + t.tiers.length, 0);
  const achPoints = (ach) => ACH_TRACKS.reduce((a, t) => { const n = (ach && ach[t.id]) || 0; for (let i = 0; i < n; i++) a += achReward(i).ap; return a; }, 0);
  // Daily quests: 3 a day from a big pool, measured as how much a stat grew since the day's quests were rolled
  // (target(L, p): L = your level). Finish all three for a bonus.
  const DAILY_POOL = [
    { id: 'mine',     text: (n) => `Mine ${fmt(n)} blocks`,                stat: (p) => sc(p, 'blocksMined') || p.mine.mined, target: (L) => 150 + L * 10 },
    { id: 'produce',  text: (n) => `Ship ${fmt(n)} ore`,                   stat: (p) => sumProduced(p),             target: (L) => 100 + L * 15 },
    { id: 'works',    text: (n) => `Give ${fmt(n)} points to the Great Works`, stat: (p) => p.contrib || 0,          target: (L) => 300 + L * 60 },
    { id: 'crates',   text: (n) => `Open ${n} crate${n > 1 ? 's' : ''}`,      stat: (p) => p.stats.crates,             target: () => 2 },
    { id: 'boss',     text: (n) => `Deal ${fmt(n)} damage to a World Boss`,  stat: (p) => p.stats.bossDmg,            target: (L) => 300 + L * 20 },
    { id: 'lucky',    text: (n) => (MINE2 ? `Open ${n} Supply Crates in the Mine` : `Break ${n} Lucky Blocks`),               stat: (p) => p.stats.lucky || 0,         target: () => 3 },
    { id: 'upgrades', text: (n) => `Buy ${n} upgrade levels`,               stat: (p) => sc(p, 'upgradesBought'),    target: (L) => 10 + Math.floor(L / 3) },
    { id: 'lines',    text: (n) => `Buy ${n} conveyor line${n > 1 ? 's' : ''}`, stat: (p) => sc(p, 'linesBought'),   target: () => 2 },
    { id: 'floor',    text: () => 'Build a new floor',                         stat: (p) => sc(p, 'floorsBuilt'),       target: () => 1 },
    { id: 'vault',    text: (n) => `Collect your Tower Core vault ${n} times`, stat: (p) => sc(p, 'vaultCollects'),   target: () => 2 },
    { id: 'overdrive',text: () => 'Pull the ⚡ Overdrive lever',                stat: (p) => sc(p, 'coreOverdrives'),    target: () => 1 },
    { id: 'shards',   text: (n) => `Earn ${fmt(n)} Shards`,                  stat: (p) => sc(p, 'shardsEarned'),      target: (L, p) => Math.max(200, Math.round((MINE2 && p && p.mine.v2n ? p.mine.v2n : rankCost((p && p.mine.rank) || 0, (p && p.mine.prestige) || 0)) * 0.6)) },
    { id: 'sell',     text: (n) => `Sell your backpack ${n} times`,          stat: (p) => sc(p, 'backpackSales'),     target: () => 3 },
    { id: 'walk',     text: (n) => `Walk ${fmt(n)} m`,                        stat: (p) => sc(p, 'distance'),          target: () => 1500 },
    { id: 'jump',     text: (n) => `Jump ${n} times`,                        stat: (p) => sc(p, 'jumps'),             target: () => 30 },
    { id: 'ragdoll',  text: (n) => `Ragdoll ${n} times (double-jump!)`,       stat: (p) => sc(p, 'ragdolls'),          target: () => 3 },
    { id: 'elevator', text: (n) => `Ride the elevator ${n} times`,            stat: (p) => sc(p, 'elevatorRides'),     target: () => 6 },
    { id: 'travel',   text: (n) => `Fast-travel ${n} times (keys 1 and 5)`,              stat: (p) => sc(p, 'travels'),           target: () => 2 },
    { id: 'trade',    text: () => 'Buy a deal from a Hub Trader',               stat: (p) => sc(p, 'tradesMade'),        target: () => 1 },
    { id: 'chat',     text: (n) => `Say hi in chat (${n} messages)`,           stat: (p) => sc(p, 'chatMessages'),      target: () => 2 },
    { id: 'mtrips',   text: (n) => `Visit your mine ${n} times`,               stat: (p) => sc(p, 'mineTrips'),         target: () => 2 },
    /* FUN-D: one daily for each side mode, so every mode has a reason to drop in today */
    { id: 'bsmKills', text: (n) => `Defeat ${n} enemies in the Basement (key 3)`, stat: (p) => sc(p, 'bsmKills'),      target: (L) => 30 + Math.min(70, L * 2) },
    { id: 'pkrRuns',  text: (n) => `Finish ${n} Parkour runs (key 8)`,          stat: (p) => sc(p, 'pkrRuns'),           target: () => 3 },
    { id: 'purrPets', text: (n) => `Pet the cat ${fmt(n)} times in Purr Tycoon (key 4)`, stat: (p) => (p.purr && p.purr.pets) || 0, target: () => 150 },
  ];

  // ---------------- Guilds & World Boss ----------------
  const GUILD = { cost: 10000, max: 30 };
  // World boss. Attacks are telegraphed (red ring / red lane / red circles); a Dodge Roll (R) gives a moment of invulnerability,
  // and dodging an attack at the last moment ("perfect dodge") adds to your hit combo. After a charge the Titan is dazed:
  // its core is exposed and takes double damage. Below half HP it enrages: faster, and attacks come quicker.
  const BOSS = { name: 'Scrap Titan', baseHp: 8000, perPlayer: 4500, duration: 5 * 60000, stompWarn: 1500, stompRadius: 6.5, hitRange: 4.5, hitCooldown: 330, every: [10 * 60000, 16 * 60000],
    speed: 2.6, rageSpeed: 3.9, leash: 26, gap: [3000, 4800], rageGap: [1900, 3000],
    chargeWarn: 1200, chargeLen: 18, chargeSpeed: 22, chargeWidth: 2.2, daze: 3200, dazeMult: 2,
    rainWarn: 1400, rainR: 2.4, rainN: [3, 5], rageRainN: [5, 8],
    comboWindow: 1500, comboPer: 0.04, comboMax: 30, dodgeCd: 1100, dodgeIframes: 380, dodgeDist: 5,
    // you can lose now: fighters have HP; a knock-out heals the Titan and benches you; if time runs out the Titan wins
    hp: 100, hurt: { stomp: 34, charge: 45, rain: 22 }, rageHurt: 1.3, regen: 6, regenDelay: 4000, koMs: 12000, koHeal: 0.05, reviveMs: 3000, reviveRange: 2.5, reviveHp: 0.5, reviveXp: 150,   /* T19 revives */
    // ways to attack: F smash; Z (hold, release) heavy slam; F in mid-air: slam; X: throw scrap picked up from Scrap Rain
    atk: { heavy: { mult: 3.5, cd: 2500, stag: 18, hold: 700 }, air: { mult: 2, cd: 1200, stag: 10, reach: 1 }, throw: { mult: 2.2, cd: 600, stag: 8, range: 22 } },
    backMult: 1.5, stagDecay: 3, scrapLife: 20000, scrapMax: 3 };
  const bossComboMult = (n) => 1 + Math.min(n, BOSS.comboMax) * BOSS.comboPer;

  // ===================== THE BASEMENT =====================
  // A shooter side mode under your tower, built like the Prison: Scrap (currency, banked on every kill), Clearance ranks
  // (rank up with Scrap once you've been deep enough: your checkpoint moves 5 floors down, Scrap +8%, tower sales +2%),
  // a Combat level (XP from kills: +damage, +HP), an Armory (guns + perks), a Bestiary (kill milestones per enemy type)
  // and daily Bounties. Dying restarts the floor you fell on; you never lose Scrap.
  const BSM = { W: 24, D: 24, playerR: 0.4, baseHp: 100, speed: 5.2, jumpV: 7.4, gravity: 22, slideMult: 1.75, slideMs: 600, slideCd: 900, regenDelay: 4000, shotLeeway: 0.8, maxEnemies: 22,
    tickMs: 100, contactCd: 900, boltSpeed: 9, boltR: 0.45, hatch: [12, 2.2], spawn: [12, 21] };
  /* ===== 🔫 Basement 2.0 (2026-11-22): ten zones of ten floors. Every zone has its own look, room layouts (some with floor
     hazards), its own enemy types and a unique boss on its 10th floor. Past B100 the zones come round again, tougher
     (bsmLoop). Enemy fields: hp / dmg / spd are B1 values (bsmHpMult / bsmDmgMult scale them), r = radius, h = body height
     band [feet, top], w = spawn weight, at = the zone floor (1-9) it starts showing up on, z = zone index.
     Behaviours (any mix): ranged (bolts: burst / ring / spread, slow = slows you, home = homing), lob (mortar circle on you),
     leap (pounce circle), charge (red lane, then a dash), beam (sniper line), blink (teleports next to you), burrow (hides
     underground, can't be hit), phase (ghost: can't be hit while faded, floats through cover), split (into smaller ones on
     death), heal (mends its friends), trail (leaves burning puddles), bomb (blows up next to you), still (a turret),
     shield (front shield), slowHit (melee slows you). */
  const ENEMIES = {
    /* ⚙️ Zone 1 · Scrapworks (B1-B10) */
    mite:     { z: 0, at: 1, name: 'Scrap Mite',      icon: '🪳', hp: 18,  spd: 5.0, dmg: 4,  r: 0.38, scrap: 2,  xp: 3,  color: '#a16207', w: 30, h: [0, 0.5] },
    welder:   { z: 0, at: 1, name: 'Welder Bot',      icon: '🔧', hp: 45,  spd: 2.3, dmg: 7,  r: 0.5,  scrap: 4,  xp: 6,  color: '#f59e0b', w: 18, h: [0, 1.5], ranged: { every: 2500, keep: 7, burst: 3, spread: 0.2, c: 5 } },
    hound:    { z: 0, at: 4, name: 'Rivet Hound',     icon: '🐕', hp: 60,  spd: 3.4, dmg: 10, r: 0.55, scrap: 5,  xp: 8,  color: '#78716c', w: 14, h: [0, 1.0], leap: { every: 3600, range: 8, warn: 750, r: 1.5, m: 1.4 } },
    krank:    { z: 0, name: 'Foreman Krank',  icon: '🦾', hp: 2200, spd: 1.9, dmg: 26, r: 1.4, scrap: 120, xp: 150, color: '#b45309', h: [0, 3.6], boss: { move: 'chase', title: 'The scrapyard boss: charges, stomps, and calls in mites',
      phases: [
        { hp: 1, gap: [1700, 2600], pats: [{ k: 'charge', warn: 1000, len: 17, speed: 17, w: 2.2, m: 1.5 }, { k: 'nova', r: 3.6, warn: 1100, m: 1.3 }, { k: 'fan', n: 5, spread: 0.24, bs: 8, c: 5, m: 0.8 }] },
        { hp: 0.6, gap: [1500, 2300], text: 'Krank vents the boilers! Jump the steam rings.', pats: [{ k: 'charge', warn: 900, len: 17, speed: 19, w: 2.2, m: 1.5 }, { k: 'wave', n: 2, v: 7, max: 16, gap: 700, m: 1 }, { k: 'summon', mk: 'mite', n: 4, cap: 8 }, { k: 'fan', n: 7, spread: 0.2, bs: 8.5, c: 5, m: 0.8 }] },
        { hp: 0.3, gap: [1200, 1900], spd: 1.3, text: 'Krank is overheating!', pats: [{ k: 'rain', n: 6, r: 2, warn: 1300, m: 1.1 }, { k: 'charge', warn: 800, len: 18, speed: 21, w: 2.2, m: 1.6 }, { k: 'wave', n: 3, v: 8, max: 17, gap: 600, m: 1 }] },
      ] } },
    /* 🚰 Zone 2 · Flooded Sewers (B11-B20) */
    blob:     { z: 1, at: 1, name: 'Sludge Blob',     icon: '🫧', hp: 110, spd: 1.9, dmg: 10, r: 0.7,  scrap: 5,  xp: 8,  color: '#65a30d', w: 18, h: [0, 1.2], split: { k: 'blobling', n: 2 } },
    blobling: { z: 1, spawnOnly: true, name: 'Blobling', icon: '🟢', hp: 28, spd: 3.3, dmg: 5, r: 0.4, scrap: 1, xp: 2, color: '#84cc16', h: [0, 0.6] },
    leech:    { z: 1, at: 1, name: 'Leech Fly',       icon: '🦟', hp: 38,  spd: 4.2, dmg: 7,  r: 0.45, scrap: 4,  xp: 6,  color: '#a3e635', w: 14, h: [1.3, 2.2], fly: true, ranged: { every: 2900, keep: 6, c: 1, slow: { k: 0.35, ms: 1500 } } },
    eel:      { z: 1, at: 4, name: 'Pipe Eel',        icon: '🐍', hp: 75,  spd: 3.0, dmg: 9,  r: 0.55, scrap: 6,  xp: 9,  color: '#0e7490', w: 12, h: [0, 1.4], burrow: { every: 5200, ms: 2200 }, ranged: { every: 2700, keep: 6, burst: 2, spread: 0.25, c: 1 } },
    maw:      { z: 1, name: 'The Drowned Maw', icon: '🐙', hp: 2400, spd: 1.6, dmg: 26, r: 1.5, scrap: 130, xp: 160, color: '#0f766e', h: [0, 3.2], boss: { move: 'kite', keep: 8, title: 'It swims under the floor and bursts up beneath you',
      phases: [
        { hp: 1, gap: [1700, 2500], pats: [{ k: 'burrow', warn: 1100, r: 3, m: 1.5, ms: 1600 }, { k: 'fan', n: 7, spread: 0.2, bs: 6.5, c: 1, m: 0.7, slow: { k: 0.3, ms: 1400 } }, { k: 'ring', n: 12, bs: 6, c: 1, m: 0.7 }] },
        { hp: 0.6, gap: [1500, 2200], text: 'The Maw floods the room! Sludge everywhere.', pats: [{ k: 'burrow', warn: 1000, r: 3.2, m: 1.5, ms: 1400 }, { k: 'pools', n: 4, r: 1.8, ms: 7000, m: 0.6, c: 'acid' }, { k: 'wave', n: 3, v: 6.5, max: 16, gap: 800, m: 0.9 }, { k: 'summon', mk: 'blobling', n: 4, cap: 8 }] },
        { hp: 0.3, gap: [1200, 1900], spd: 1.25, text: 'The Maw thrashes in a frenzy!', pats: [{ k: 'spiral', arms: 3, ms: 3200, every: 140, turn: 0.22, bs: 6.5, c: 1, m: 0.6 }, { k: 'burrow', warn: 850, r: 3.4, m: 1.6, ms: 1200 }, { k: 'pools', n: 5, r: 1.8, ms: 7000, m: 0.6, c: 'acid' }] },
      ] } },
    /* 🪦 Zone 3 · Graveyard Crypt (B21-B30) */
    zombie:   { z: 2, at: 1, name: 'Shambler',        icon: '🧟', hp: 190, spd: 1.6, dmg: 16, r: 0.5,  scrap: 7,  xp: 11, color: '#4d7c0f', w: 20, h: [0, 1.75], slowHit: { k: 0.35, ms: 1200 } },
    skeleton: { z: 2, at: 1, name: 'Bone Archer',     icon: '🏹', hp: 70,  spd: 2.3, dmg: 10, r: 0.45, scrap: 6,  xp: 9,  color: '#e7e5e4', w: 16, h: [0, 1.75], ranged: { every: 2200, keep: 9, bs: 11, c: 7 } },
    ghost:    { z: 2, at: 4, name: 'Wailing Ghost',   icon: '👻', hp: 60,  spd: 2.8, dmg: 10, r: 0.5,  scrap: 7,  xp: 10, color: '#c4b5fd', w: 12, h: [0.2, 1.9], phase: { on: 1600, off: 2600 } },
    vampire:  { z: 2, at: 6, name: 'Night Stalker',   icon: '🧛', hp: 115, spd: 3.6, dmg: 14, r: 0.5,  scrap: 9,  xp: 13, color: '#991b1b', w: 9,  h: [0, 1.8], blink: { every: 4600, warn: 650 } },
    keeper:   { z: 2, name: 'The Gravekeeper', icon: '🏮', hp: 2600, spd: 1.7, dmg: 28, r: 1.3, scrap: 140, xp: 170, color: '#6d28d9', h: [0, 4.2], boss: { move: 'chase', title: 'Raises the dead and sweeps the room with his lantern',
      phases: [
        { hp: 1, gap: [1700, 2600], pats: [{ k: 'home', n: 4, bs: 5.5, turn: 1.8, c: 4, m: 0.9 }, { k: 'sweep', warn: 900, ms: 3400, av: 1.1, len: 20, w: 0.7, m: 0.9, beams: 1 }, { k: 'summon', mk: 'zombie', n: 3, cap: 6 }] },
        { hp: 0.55, gap: [1600, 2400], text: 'The Gravekeeper hides behind the dead! Destroy his bone archers.', shield: { mk: 'skeleton', n: 5 }, pats: [{ k: 'rain', n: 5, r: 1.8, warn: 1300, m: 1.1 }, { k: 'home', n: 6, bs: 5.5, turn: 1.9, c: 4, m: 0.9 }, { k: 'sweep', warn: 900, ms: 3400, av: 1.3, len: 20, w: 0.7, m: 0.9, beams: 2 }] },
        { hp: 0.25, gap: [1200, 1900], spd: 1.3, text: 'The lantern burns bright: he is coming for you!', pats: [{ k: 'blink', warn: 700 }, { k: 'nova', r: 4, warn: 1000, m: 1.4 }, { k: 'home', n: 8, bs: 6, turn: 2, c: 4, m: 0.9 }] },
      ] } },
    /* 🍄 Zone 4 · Fungal Grotto (B31-B40) */
    puff:     { z: 3, at: 1, name: 'Spore Puff',      icon: '🎈', hp: 50,  spd: 3.4, dmg: 28, r: 0.5,  scrap: 7,  xp: 10, color: '#a3e635', w: 16, h: [0, 1.0], bomb: { fuse: 650, r: 2.4, pool: { r: 1.6, ms: 4500, m: 0.4, c: 'acid' } } },
    shroom:   { z: 3, at: 1, name: 'Cap Mortar',      icon: '🍄', hp: 95,  spd: 1.2, dmg: 14, r: 0.6,  scrap: 8,  xp: 11, color: '#dc2626', w: 14, h: [0, 1.4], lob: { every: 3300, r: 1.6, warn: 1300, range: 16, m: 1.2 }, keep: 10 },
    mossbrute:{ z: 3, at: 4, name: 'Moss Brute',      icon: '🌿', hp: 330, spd: 1.8, dmg: 22, r: 0.9,  scrap: 14, xp: 20, color: '#3f6212', w: 8,  h: [0, 2.3], charge: { every: 5200, warn: 900, len: 12, speed: 14, w: 1.8, m: 1.3 } },
    spores:   { z: 3, name: 'Sporemother', icon: '🍄', hp: 2600, spd: 0, dmg: 26, r: 1.6, scrap: 150, xp: 180, color: '#84cc16', h: [0, 3.8], boss: { move: 'still', title: 'Rooted in place: she fills the cave with spores and jumps between her mushrooms',
      phases: [
        { hp: 1, gap: [1600, 2400], pats: [{ k: 'rain', n: 5, r: 2, warn: 1400, m: 1.1 }, { k: 'pools', n: 3, r: 1.8, ms: 6500, m: 0.6, c: 'acid', onPlayer: true }, { k: 'ring', n: 14, bs: 6, c: 1, m: 0.7 }] },
        { hp: 0.6, gap: [1500, 2200], text: 'The Sporemother uproots herself!', pats: [{ k: 'blink', warn: 800 }, { k: 'summon', mk: 'puff', n: 4, cap: 7 }, { k: 'rain', n: 7, r: 2, warn: 1300, m: 1.1 }, { k: 'ring', n: 18, bs: 6.5, c: 1, m: 0.7 }] },
        { hp: 0.3, gap: [1200, 1800], text: 'The whole cave is blooming!', pats: [{ k: 'spiral', arms: 4, ms: 3000, every: 160, turn: 0.18, bs: 6, c: 1, m: 0.6 }, { k: 'blink', warn: 700 }, { k: 'pools', n: 5, r: 1.8, ms: 6500, m: 0.6, c: 'acid', onPlayer: true }] },
      ] } },
    /* 👾 Zone 5 · Alien Hive (B41-B50) */
    scolitex: { z: 4, at: 1, name: 'Scolitex',        icon: '🦂', hp: 80,  spd: 4.6, dmg: 12, r: 0.55, scrap: 8,  xp: 11, color: '#a21caf', w: 18, h: [0, 1.1], leap: { every: 3100, range: 9, warn: 650, r: 1.5, m: 1.3 } },
    ocul:     { z: 4, at: 1, name: 'Oculichrysalis',  icon: '🪲', hp: 70,  spd: 2.6, dmg: 9,  r: 0.55, scrap: 8,  xp: 11, color: '#f0abfc', w: 14, h: [1.0, 2.2], fly: true, ranged: { every: 3300, keep: 7, ring: 8, bs: 6, c: 4 } },
    cyclop:   { z: 4, at: 4, name: 'Cyclops Sniper',  icon: '👁️', hp: 95,  spd: 1.8, dmg: 22, r: 0.6,  scrap: 10, xp: 14, color: '#86efac', w: 9,  h: [0, 1.9], beam: { every: 4300, warn: 1100, w: 0.55, range: 24, m: 1.3 }, keep: 12 },
    empress:  { z: 4, name: 'Hive Empress', icon: '👑', hp: 2800, spd: 2.0, dmg: 28, r: 1.6, scrap: 160, xp: 190, color: '#c026d3', h: [0, 3.2], boss: { move: 'chase', title: 'Leaps across the hive, burrows, and lays eggs',
      phases: [
        { hp: 1, gap: [1600, 2400], pats: [{ k: 'leap', warn: 950, r: 3.2, m: 1.5 }, { k: 'fan', n: 6, spread: 0.22, bs: 7.5, c: 4, m: 0.8 }, { k: 'summon', mk: 'scolitex', n: 3, cap: 6 }] },
        { hp: 0.6, gap: [1500, 2200], text: 'The Empress digs into the hive floor!', pats: [{ k: 'burrow', warn: 1000, r: 3.2, m: 1.5, ms: 1500 }, { k: 'spiral', arms: 2, ms: 3000, every: 120, turn: 0.25, bs: 7, c: 4, m: 0.6 }, { k: 'leap', warn: 850, r: 3.2, m: 1.5 }, { k: 'pools', n: 3, r: 1.7, ms: 6000, m: 0.6, c: 'acid' }] },
        { hp: 0.3, gap: [1100, 1700], spd: 1.35, text: 'The Empress shrieks: the hive answers!', pats: [{ k: 'leap', warn: 700, r: 3.4, m: 1.6, n: 2 }, { k: 'summon', mk: 'ocul', n: 3, cap: 5 }, { k: 'spiral', arms: 3, ms: 3000, every: 120, turn: 0.25, bs: 7, c: 4, m: 0.6 }] },
      ] } },
    /* ❄️ Zone 6 · Frost Vault (B51-B60) */
    imp:      { z: 5, at: 1, name: 'Frost Imp',       icon: '🧊', hp: 60,  spd: 5.0, dmg: 9,  r: 0.45, scrap: 7,  xp: 10, color: '#7dd3fc', w: 20, h: [0, 1.0], slowHit: { k: 0.4, ms: 1500 } },
    turret:   { z: 5, at: 1, name: 'Cryo Turret',     icon: '🗼', hp: 170, spd: 0,   dmg: 10, r: 0.6,  scrap: 10, xp: 13, color: '#e0f2fe', w: 10, h: [0, 1.6], still: true, ranged: { every: 1500, keep: 99, bs: 9, c: 3, slow: { k: 0.3, ms: 1200 } } },
    golem:    { z: 5, at: 4, name: 'Glacier Golem',   icon: '🗿', hp: 430, spd: 1.5, dmg: 24, r: 1.0,  scrap: 16, xp: 22, color: '#93c5fd', w: 8,  h: [0, 2.4], shield: 0.25, turn: 1.4, lob: { every: 5000, r: 2.2, warn: 1300, range: 12, m: 1.2 } },
    colossus: { z: 5, name: 'Cryo Colossus', icon: '❄️', hp: 3000, spd: 1.3, dmg: 30, r: 1.7, scrap: 170, xp: 200, color: '#38bdf8', h: [0, 4.4], boss: { move: 'chase', title: 'Freezing beams sweep the floor: jump over them',
      phases: [
        { hp: 1, gap: [1700, 2500], pats: [{ k: 'sweep', warn: 1000, ms: 3600, av: 1.0, len: 21, w: 0.7, m: 0.9, beams: 1 }, { k: 'wave', n: 2, v: 6.5, max: 16, gap: 800, m: 0.9, slow: { k: 0.4, ms: 1800 } }, { k: 'rain', n: 5, r: 1.8, warn: 1200, m: 1.1 }] },
        { hp: 0.6, gap: [1500, 2300], text: 'The Colossus splits its beam in two!', pats: [{ k: 'sweep', warn: 1000, ms: 3800, av: 1.1, len: 21, w: 0.7, m: 0.9, beams: 2 }, { k: 'summon', mk: 'imp', n: 4, cap: 8 }, { k: 'fan', n: 9, spread: 0.18, bs: 8, c: 3, m: 0.7, slow: { k: 0.3, ms: 1200 } }] },
        { hp: 0.3, gap: [1200, 1900], spd: 1.3, text: 'Absolute zero!', pats: [{ k: 'sweep', warn: 900, ms: 3600, av: 1.4, len: 21, w: 0.7, m: 1, beams: 4 }, { k: 'nova', r: 4.5, warn: 1100, m: 1.4 }, { k: 'spiral', arms: 4, ms: 2800, every: 150, turn: 0.2, bs: 7, c: 3, m: 0.6 }] },
      ] } },
    /* 🌋 Zone 7 · Magma Forge (B61-B70) */
    ember:    { z: 6, at: 1, name: 'Ember Sprite',    icon: '✨', hp: 45,  spd: 5.2, dmg: 26, r: 0.45, scrap: 8,  xp: 11, color: '#fb923c', w: 16, h: [1.0, 1.9], fly: true, bomb: { fuse: 500, r: 2.0 } },
    slug:     { z: 6, at: 1, name: 'Magma Slug',      icon: '🐌', hp: 210, spd: 1.7, dmg: 14, r: 0.7,  scrap: 11, xp: 15, color: '#ea580c', w: 14, h: [0, 1.0], trail: { every: 900, r: 1.0, ms: 4200, m: 0.5 } },
    ashknight:{ z: 6, at: 4, name: 'Forge Knight',    icon: '🛡️', hp: 350, spd: 2.1, dmg: 20, r: 0.75, scrap: 16, xp: 22, color: '#7c2d12', w: 8,  h: [0, 2.2], shield: 0.2, turn: 1.6, charge: { every: 5600, warn: 800, len: 11, speed: 15, w: 1.6, m: 1.3 } },
    titan:    { z: 6, name: 'Magma Titan', icon: '🌋', hp: 3200, spd: 1.6, dmg: 32, r: 1.7, scrap: 180, xp: 210, color: '#dc2626', h: [0, 4.4], boss: { move: 'chase', title: 'Meteors, lava trails and an unstoppable charge',
      phases: [
        { hp: 1, gap: [1700, 2500], pats: [{ k: 'rain', n: 6, r: 2, warn: 1300, m: 1.2 }, { k: 'charge', warn: 1000, len: 18, speed: 17, w: 2.4, m: 1.5, trail: true }, { k: 'wave', n: 2, v: 7, max: 17, gap: 700, m: 1 }] },
        { hp: 0.6, gap: [1500, 2200], text: 'The forge floor cracks open!', pats: [{ k: 'pools', n: 6, r: 1.6, ms: 8000, m: 0.7, c: 'lava' }, { k: 'fan', n: 9, spread: 0.18, bs: 8.5, c: 5, m: 0.8 }, { k: 'rain', n: 8, r: 2, warn: 1200, m: 1.2 }, { k: 'charge', warn: 900, len: 18, speed: 19, w: 2.4, m: 1.5, trail: true }] },
        { hp: 0.3, gap: [1100, 1700], spd: 1.35, text: 'The Titan erupts!', pats: [{ k: 'charge', warn: 700, len: 18, speed: 22, w: 2.4, m: 1.6, trail: true, n: 3 }, { k: 'nova', r: 5, warn: 1100, m: 1.5 }, { k: 'rain', n: 10, r: 2, warn: 1100, m: 1.2 }] },
      ] } },
    /* 💠 Zone 8 · Neon Grid (B71-B80) */
    glitch:   { z: 7, at: 1, name: 'Glitch Drone',    icon: '💠', hp: 70,  spd: 4.0, dmg: 10, r: 0.45, scrap: 9,  xp: 12, color: '#22d3ee', w: 16, h: [1.2, 2.2], fly: true, blink: { every: 3200, warn: 450 }, ranged: { every: 2400, keep: 7, burst: 2, spread: 0.15, c: 6 } },
    laser:    { z: 7, at: 1, name: 'Laser Turret',    icon: '🔺', hp: 190, spd: 0,   dmg: 22, r: 0.6,  scrap: 12, xp: 15, color: '#f472b6', w: 10, h: [0, 1.7], still: true, beam: { every: 3200, warn: 1000, w: 0.5, range: 26, m: 1.2 } },
    wraith:   { z: 7, at: 4, name: 'Data Wraith',     icon: '👤', hp: 130, spd: 3.1, dmg: 15, r: 0.55, scrap: 12, xp: 16, color: '#a855f7', w: 10, h: [0, 2.0], phase: { on: 1400, off: 2800 }, charge: { every: 4800, warn: 700, len: 11, speed: 16, w: 1.4, m: 1.2 } },
    overclock:{ z: 7, name: 'The Overclock', icon: '🖥️', hp: 3300, spd: 0, dmg: 30, r: 1.6, scrap: 190, xp: 220, color: '#06b6d4', h: [0, 3.6], boss: { move: 'still', title: 'A rogue AI core: lasers, turrets and a firewall',
      phases: [
        { hp: 1, gap: [1600, 2400], pats: [{ k: 'sweep', warn: 900, ms: 3600, av: 1.2, len: 21, w: 0.6, m: 0.9, beams: 2 }, { k: 'ring', n: 16, bs: 7, c: 6, m: 0.7 }, { k: 'beam', n: 3, warn: 900, w: 0.6, m: 1.2 }] },
        { hp: 0.6, gap: [1500, 2300], text: 'FIREWALL UP: destroy the Laser Turrets!', shield: { mk: 'laser', n: 4 }, pats: [{ k: 'blink', warn: 600 }, { k: 'ring', n: 20, bs: 7, c: 6, m: 0.7 }, { k: 'home', n: 5, bs: 6, turn: 2, c: 6, m: 0.8 }] },
        { hp: 0.3, gap: [1100, 1700], text: 'OVERCLOCKING: 300%', pats: [{ k: 'spiral', arms: 4, ms: 3200, every: 110, turn: 0.2, bs: 7.5, c: 6, m: 0.6 }, { k: 'sweep', warn: 800, ms: 3400, av: 1.6, len: 21, w: 0.6, m: 1, beams: 3 }, { k: 'beam', n: 4, warn: 750, w: 0.6, m: 1.2 }] },
      ] } },
    /* 🏰 Zone 9 · Bone Citadel (B81-B90) */
    minion:   { z: 8, at: 1, name: 'Bone Minion',     icon: '💀', hp: 70,  spd: 3.6, dmg: 10, r: 0.45, scrap: 7,  xp: 10, color: '#d6d3d1', w: 24, h: [0, 1.7] },
    bmage:    { z: 8, at: 1, name: 'Bone Mage',       icon: '🔮', hp: 105, spd: 2.0, dmg: 14, r: 0.45, scrap: 10, xp: 14, color: '#a78bfa', w: 12, h: [0, 1.8], lob: { every: 3400, r: 1.8, warn: 1200, range: 16, m: 1.2 }, heal: { every: 4200, r: 6, pct: 0.15 }, keep: 9 },
    rogue:    { z: 8, at: 4, name: 'Bone Rogue',      icon: '🗡️', hp: 125, spd: 4.4, dmg: 16, r: 0.45, scrap: 11, xp: 15, color: '#78716c', w: 12, h: [0, 1.7], blink: { every: 3900, warn: 500 } },
    warrior:  { z: 8, at: 6, name: 'Bone Warrior',    icon: '⚔️', hp: 400, spd: 2.0, dmg: 22, r: 0.6,  scrap: 17, xp: 23, color: '#a8a29e', w: 8,  h: [0, 1.9], shield: 0.2, turn: 1.5 },
    tyrant:   { z: 8, name: 'Bone Tyrant', icon: '☠️', hp: 3500, spd: 2.0, dmg: 34, r: 1.5, scrap: 200, xp: 230, color: '#e7e5e4', h: [0, 4.8], boss: { move: 'chase', title: 'Leads the bone legion: shield walls, charges and grave magic',
      phases: [
        { hp: 1, gap: [1600, 2400], pats: [{ k: 'charge', warn: 900, len: 17, speed: 18, w: 2.2, m: 1.5 }, { k: 'nova', r: 4, warn: 1000, m: 1.4 }, { k: 'summon', mk: 'minion', n: 5, cap: 10 }] },
        { hp: 0.55, gap: [1500, 2300], text: 'SHIELD WALL! Kill the Bone Mages to break it.', shield: { mk: 'bmage', n: 4 }, pats: [{ k: 'rain', n: 7, r: 1.9, warn: 1200, m: 1.2 }, { k: 'fan', n: 7, spread: 0.2, bs: 9, c: 7, m: 0.8 }, { k: 'summon', mk: 'minion', n: 3, cap: 10 }] },
        { hp: 0.25, gap: [1100, 1700], spd: 1.35, text: 'The Tyrant draws his greatsword!', pats: [{ k: 'charge', warn: 700, len: 18, speed: 21, w: 2.4, m: 1.6, n: 2 }, { k: 'wave', n: 3, v: 8, max: 17, gap: 600, m: 1 }, { k: 'home', n: 6, bs: 6.5, turn: 2, c: 7, m: 0.9 }] },
      ] } },
    /* 🌀 Zone 10 · Void Rift (B91-B100) */
    voidmite: { z: 9, at: 1, name: 'Void Mite',       icon: '🌑', hp: 55,  spd: 4.8, dmg: 10, r: 0.42, scrap: 8,  xp: 11, color: '#7c3aed', w: 20, h: [0, 0.8], blink: { every: 3600, warn: 450 }, split: { k: 'voidling', n: 2 } },
    voidling: { z: 9, spawnOnly: true, name: 'Voidling', icon: '🟣', hp: 22, spd: 5.2, dmg: 6, r: 0.32, scrap: 2, xp: 3, color: '#a78bfa', h: [0, 0.5] },
    rifteye:  { z: 9, at: 1, name: 'Rift Eye',        icon: '🧿', hp: 115, spd: 2.0, dmg: 20, r: 0.6,  scrap: 12, xp: 16, color: '#c084fc', w: 12, h: [1.2, 2.4], fly: true, beam: { every: 4200, warn: 1000, w: 0.55, range: 24, m: 1.2 }, ranged: { every: 3000, keep: 9, burst: 2, spread: 0.3, c: 4, home: 1.2 } },
    nullknight:{ z: 9, at: 4, name: 'Null Knight',    icon: '⚔️', hp: 380, spd: 2.3, dmg: 24, r: 0.7,  scrap: 18, xp: 24, color: '#4c1d95', w: 9,  h: [0, 2.3], phase: { on: 1400, off: 3200 }, charge: { every: 5000, warn: 750, len: 12, speed: 16, w: 1.6, m: 1.3 } },
    herald:   { z: 9, name: 'The Void Herald', icon: '🌀', hp: 3800, spd: 1.8, dmg: 34, r: 1.4, scrap: 220, xp: 250, color: '#8b5cf6', h: [0.6, 4.4], fly: true, boss: { move: 'kite', keep: 9, title: 'Bends space: blinks, pulls you in and fills the rift with stars',
      phases: [
        { hp: 1, gap: [1600, 2400], pats: [{ k: 'blink', warn: 600 }, { k: 'home', n: 6, bs: 6, turn: 2, c: 4, m: 0.9 }, { k: 'pull', ms: 2600, str: 4.5, r: 3.6, m: 1.4 }, { k: 'ring', n: 18, bs: 7, c: 4, m: 0.7 }] },
        { hp: 0.6, gap: [1400, 2100], text: 'The rift tears wider!', pats: [{ k: 'spiral', arms: 4, ms: 3400, every: 120, turn: 0.2, bs: 7, c: 4, m: 0.6 }, { k: 'sweep', warn: 900, ms: 3400, av: 1.3, len: 21, w: 0.6, m: 0.9, beams: 2 }, { k: 'summon', mk: 'voidmite', n: 4, cap: 8 }, { k: 'blink', warn: 500 }] },
        { hp: 0.3, gap: [1000, 1600], spd: 1.3, text: 'THE VOID HERALD UNLEASHES THE VOID', pats: [{ k: 'pull', ms: 2400, str: 5.5, r: 4.2, m: 1.5 }, { k: 'rain', n: 9, r: 2, warn: 1100, m: 1.2 }, { k: 'spiral', arms: 5, ms: 3000, every: 110, turn: 0.22, bs: 7.5, c: 4, m: 0.6 }, { k: 'home', n: 8, bs: 6.5, turn: 2.2, c: 4, m: 0.9 }] },
      ] } },
  };
  for (const E of Object.values(ENEMIES)) { E.from = E.z * 10 + (E.boss ? 10 : E.at || 1); if (E.boss) E.ranged = E.ranged || null; }
  // Floor hazards (rectangles in a layout's haz list): water slows you, ice is slippery, acid / lava / void hurt every
  // moment you stand in them (jump over them!). dps = base damage per second at B1 (scaled like enemy damage).
  const BSM_HAZ = {
    water: { name: 'Water', slow: 0.45, color: '#0ea5e9' },
    ice:   { name: 'Ice',   slide: true, color: '#bae6fd' },
    acid:  { name: 'Sludge', dps: 9,  color: '#84cc16' },
    lava:  { name: 'Lava',  dps: 16, color: '#f97316' },
    void:  { name: 'Void',  dps: 13, color: '#7c3aed' },
  };
  // Room layouts: cover blocks (x0, y0, x1, y1, height) + floor hazards (x0, y0, x1, y1, kind). Low cover (1.1-1.2 m) you can
  // jump on and shoot over; tall cover (2.6 m) blocks shots and bolts. The hatch (north), your arrival spot (south) and the
  // chest stay clear. Indexes are saved in the run, so only ever ADD layouts at the end.
  const BSM_LAYOUTS = [
    { name: 'Open Hall', obs: [] },
    { name: 'Pillar Hall', obs: [[5.3, 7.3, 6.7, 8.7, 2.6], [17.3, 7.3, 18.7, 8.7, 2.6], [5.3, 14.3, 6.7, 15.7, 2.6], [17.3, 14.3, 18.7, 15.7, 2.6]] },
    { name: 'Barricades', obs: [[3, 11.6, 8.5, 12.4, 1.1], [15.5, 11.6, 21, 12.4, 1.1], [10.8, 7, 13.2, 8, 1.1]] },
    { name: 'Crate Yard', obs: [[4.4, 5.4, 5.6, 6.6, 1.2], [18.4, 5.4, 19.6, 6.6, 1.2], [8.4, 9.4, 9.6, 10.6, 1.2], [14.4, 9.4, 15.6, 10.6, 1.2], [4.4, 15.4, 5.6, 16.6, 1.2], [18.4, 15.4, 19.6, 16.6, 1.2], [11.3, 13.3, 12.7, 14.7, 1.2]] },
    { name: 'Three Lanes', obs: [[7.6, 6, 8.4, 16, 2.6], [15.6, 6, 16.4, 16, 2.6]] },
    { name: 'The Ring', obs: [[9, 9, 10.2, 10.2, 2.6], [13.8, 9, 15, 10.2, 2.6], [9, 13.8, 10.2, 15, 2.6], [13.8, 13.8, 15, 15, 2.6], [11.4, 11.4, 12.6, 12.6, 1.1]] },
    /* 6-8 🚰 sewers */
    { name: 'Canal Crossing', obs: [[5, 6.6, 6.4, 8, 2.6], [17.6, 6.6, 19, 8, 2.6], [5, 16, 6.4, 17.4, 2.6], [17.6, 16, 19, 17.4, 2.6], [9.5, 9, 14.5, 9.8, 1.1]], haz: [[1, 10.8, 23, 13.4, 'water']] },
    { name: 'Sluice Gates', obs: [[1.5, 8, 9.2, 8.8, 2.6], [14.8, 8, 22.5, 8.8, 2.6], [6, 14.8, 18, 15.6, 1.1]], haz: [[2, 10, 22, 13.6, 'water']] },
    { name: 'Drain Pits', obs: [[11.2, 6.4, 12.8, 8, 2.6], [4, 12.6, 5.4, 14, 1.2], [18.6, 12.6, 20, 14, 1.2]], haz: [[4, 5, 8, 9, 'acid'], [16, 5, 20, 9, 'acid'], [10, 11, 14, 15, 'acid']] },
    /* 9-11 🪦 crypt */
    { name: 'Tomb Rows', obs: [[4, 7, 7, 7.7, 1.1], [10.5, 7, 13.5, 7.7, 1.1], [17, 7, 20, 7.7, 1.1], [4, 11.6, 7, 12.3, 1.1], [10.5, 11.6, 13.5, 12.3, 1.1], [17, 11.6, 20, 12.3, 1.1], [6.5, 16, 9.5, 16.7, 1.1], [14.5, 16, 17.5, 16.7, 1.1]] },
    { name: 'Mausoleum', obs: [[9.6, 9.4, 14.4, 13.6, 2.6], [3.8, 5, 5.2, 6.4, 2.6], [18.8, 5, 20.2, 6.4, 2.6], [3.8, 16.4, 5.2, 17.8, 2.6], [18.8, 16.4, 20.2, 17.8, 2.6]] },
    { name: 'Ossuary Halls', obs: [[7, 5, 8, 10, 2.6], [7, 13.4, 8, 18.4, 2.6], [16, 5, 17, 10, 2.6], [16, 13.4, 17, 18.4, 2.6], [11, 11.3, 13, 12.1, 1.1]] },
    /* 12-14 🍄 grotto */
    { name: 'Mushroom Ring', obs: [[11.3, 6, 12.7, 7.4, 2.6], [6, 9.3, 7.4, 10.7, 2.6], [16.6, 9.3, 18, 10.7, 2.6], [7.6, 15.3, 9, 16.7, 2.6], [15, 15.3, 16.4, 16.7, 2.6]], haz: [[10.2, 10.6, 13.8, 14.2, 'acid']] },
    { name: 'Spore Bog', obs: [[3, 9, 7, 9.7, 1.1], [17, 9, 21, 9.7, 1.1], [9.5, 14.5, 14.5, 15.2, 1.1]], haz: [[2, 11, 9, 13.5, 'acid'], [15, 11, 22, 13.5, 'acid'], [9.5, 5.6, 14.5, 7.6, 'acid']] },
    { name: 'Root Maze', obs: [[4, 6, 10, 6.8, 2.6], [14, 6, 20, 6.8, 2.6], [8, 10.5, 16, 11.3, 1.1], [4, 15, 10, 15.8, 2.6], [14, 15, 20, 15.8, 2.6]] },
    /* 15-17 👾 hive */
    { name: 'Egg Chamber', obs: [[5, 7, 6.4, 8.4, 1.2], [17.6, 7, 19, 8.4, 1.2], [8.6, 12, 10, 13.4, 1.2], [14, 12, 15.4, 13.4, 1.2], [5, 16, 6.4, 17.4, 1.2], [17.6, 16, 19, 17.4, 1.2]], haz: [[10.5, 7.5, 13.5, 10, 'acid']] },
    { name: 'Resin Pillars', obs: [[6, 6, 7.6, 7.6, 2.6], [16.4, 6, 18, 7.6, 2.6], [11.2, 11.2, 12.8, 12.8, 2.6], [6, 15.6, 7.6, 17.2, 2.6], [16.4, 15.6, 18, 17.2, 2.6]] },
    { name: 'Burrow Tunnels', obs: [[3, 8, 11, 8.8, 2.6], [13, 13, 21, 13.8, 2.6], [5, 15.5, 6, 18, 1.1], [18, 5.5, 19, 8, 1.1]], haz: [[14, 9.5, 18, 11.5, 'acid'], [6, 10, 10, 12, 'acid']] },
    /* 18-20 ❄️ frost */
    { name: 'Ice Rink', obs: [[4.4, 5.4, 5.8, 6.8, 2.6], [18.2, 5.4, 19.6, 6.8, 2.6], [4.4, 16.2, 5.8, 17.6, 2.6], [18.2, 16.2, 19.6, 17.6, 2.6]], haz: [[7, 7, 17, 16.5, 'ice']] },
    { name: 'Glacier Cracks', obs: [[3, 7.4, 9, 8.2, 1.1], [15, 7.4, 21, 8.2, 1.1], [9, 12, 15, 12.8, 1.1], [3, 16, 7, 16.8, 1.1], [17, 16, 21, 16.8, 1.1]], haz: [[2, 9.2, 10, 11.2, 'ice'], [14, 13.6, 22, 15.4, 'ice'], [9, 4.8, 15, 6.6, 'ice']] },
    { name: 'Frozen Columns', obs: [[5, 6, 5.9, 6.9, 2.6], [11.55, 6, 12.45, 6.9, 2.6], [18.1, 6, 19, 6.9, 2.6], [8.3, 10.6, 9.2, 11.5, 2.6], [14.8, 10.6, 15.7, 11.5, 2.6], [5, 15.2, 5.9, 16.1, 2.6], [11.55, 15.2, 12.45, 16.1, 2.6], [18.1, 15.2, 19, 16.1, 2.6]], haz: [[2, 12.4, 22, 14, 'ice']] },
    /* 21-23 🌋 forge */
    { name: 'Lava Channels', obs: [[5, 5.6, 6.4, 7, 2.6], [17.6, 5.6, 19, 7, 2.6], [11, 12, 13, 12.8, 1.1]], haz: [[1, 9.2, 23, 10.4, 'lava'], [1, 14.6, 23, 15.8, 'lava']] },
    { name: 'Anvil Floor', obs: [[6, 8, 8, 9.6, 1.2], [16, 8, 18, 9.6, 1.2], [10.8, 13, 13.2, 14.6, 2.6], [5, 15, 6.4, 16.4, 2.6], [17.6, 15, 19, 16.4, 2.6]], haz: [[1, 4.5, 4.5, 8.5, 'lava'], [19.5, 4.5, 23, 8.5, 'lava'], [1, 17, 4.5, 19, 'lava'], [19.5, 17, 23, 19, 'lava']] },
    { name: 'Crucible', obs: [[7, 7, 17, 7.8, 1.1], [7, 16.2, 10.5, 17, 1.1], [13.5, 16.2, 17, 17, 1.1], [7, 7.8, 7.8, 13, 1.1], [16.2, 7.8, 17, 13, 1.1]], haz: [[9.5, 9.5, 14.5, 14.2, 'lava']] },
    /* 24-26 💠 neon */
    { name: 'The Grid', obs: [[5, 6, 6.6, 7.6, 1.2], [11.2, 6, 12.8, 7.6, 1.2], [17.4, 6, 19, 7.6, 1.2], [8, 10.6, 9.6, 12.2, 1.2], [14.4, 10.6, 16, 12.2, 1.2], [5, 15.2, 6.6, 16.8, 1.2], [11.2, 15.2, 12.8, 16.8, 1.2], [17.4, 15.2, 19, 16.8, 1.2]] },
    { name: 'Firewall', obs: [[2, 9.4, 10.4, 10.2, 2.6], [13.6, 9.4, 22, 10.2, 2.6], [6, 14.6, 18, 15.4, 1.1]] },
    { name: 'Server Racks', obs: [[5.6, 5.6, 6.6, 11, 2.6], [10, 5.6, 11, 11, 2.6], [13, 13, 14, 18.4, 2.6], [17.4, 13, 18.4, 18.4, 2.6]] },
    /* 27-29 🏰 citadel */
    { name: 'Courtyard', obs: [[5, 5.6, 6.6, 7.2, 2.6], [17.4, 5.6, 19, 7.2, 2.6], [5, 15.6, 6.6, 17.2, 2.6], [17.4, 15.6, 19, 17.2, 2.6], [9.5, 11.2, 14.5, 12, 1.1]] },
    { name: 'Throne Hall', obs: [[7, 5, 8.2, 6.2, 2.6], [15.8, 5, 17, 6.2, 2.6], [7, 9.6, 8.2, 10.8, 2.6], [15.8, 9.6, 17, 10.8, 2.6], [7, 14.2, 8.2, 15.4, 2.6], [15.8, 14.2, 17, 15.4, 2.6]] },
    { name: 'Battlements', obs: [[3, 8, 5, 8.8, 1.1], [7, 8, 9, 8.8, 1.1], [15, 8, 17, 8.8, 1.1], [19, 8, 21, 8.8, 1.1], [9, 13, 11, 13.8, 1.1], [13, 13, 15, 13.8, 1.1], [3, 16.5, 7, 17.3, 2.6], [17, 16.5, 21, 17.3, 2.6]] },
    /* 30-32 🌀 void */
    { name: 'Shattered Floor', obs: [[11.2, 11.2, 12.8, 12.8, 1.2]], haz: [[3, 5, 7, 8, 'void'], [17, 5, 21, 8, 'void'], [7.5, 9.5, 10.5, 14, 'void'], [13.5, 9.5, 16.5, 14, 'void'], [3, 15.5, 7, 18.5, 'void'], [17, 15.5, 21, 18.5, 'void']] },
    { name: 'Monoliths', obs: [[6, 8, 7.4, 9.4, 2.6], [16.6, 8, 18, 9.4, 2.6], [11.3, 14, 12.7, 15.4, 2.6]], haz: [[9, 5.6, 15, 7, 'void'], [2, 12, 5, 14, 'void'], [19, 12, 22, 14, 'void']] },
    { name: 'The Rift', obs: [[4, 6, 5.4, 7.4, 1.2], [18.6, 6, 20, 7.4, 1.2], [4, 16, 5.4, 17.4, 1.2], [18.6, 16, 20, 17.4, 1.2]], haz: [[5, 9, 9, 11, 'void'], [9, 10.5, 15, 12.5, 'void'], [15, 12, 19, 14, 'void']] },
    /* 33 boss arena: four pillars in the corners, the middle wide open */
    { name: 'Arena', obs: [[3.6, 4.8, 5, 6.2, 2.6], [19, 4.8, 20.4, 6.2, 2.6], [3.6, 16.6, 5, 18, 2.6], [19, 16.6, 20.4, 18, 2.6]] },
  ];
  // The ten zones. lays = the layouts normal floors pick from, bossLay = the boss room. Colours drive the client's look.
  const BSM_ZONES = [
    { id: 'scrap',   name: 'Scrapworks',      icon: '⚙️', lays: [0, 1, 2, 3, 4, 5], bossLay: 33, boss: 'krank',     wall: '#57534e', trim: '#b45309', light: '#fcd34d', floor: '#3f3f46', fog: '#1a1410', desc: 'Rusty boiler rooms full of scrap bots' },
    { id: 'sewer',   name: 'Flooded Sewers',  icon: '🚰', lays: [6, 7, 8, 1],          bossLay: 6,  boss: 'maw',       wall: '#2f3e46', trim: '#0e7490', light: '#67e8f9', floor: '#1e293b', fog: '#061419', desc: 'Water slows you down; sludge burns' },
    { id: 'crypt',   name: 'Graveyard Crypt', icon: '🪦', lays: [9, 10, 11],           bossLay: 10, boss: 'keeper',    wall: '#3b3a4a', trim: '#6d28d9', light: '#c4b5fd', floor: '#27272a', fog: '#0d0a16', desc: 'The dead walk, ghosts drift through walls' },
    { id: 'grotto',  name: 'Fungal Grotto',   icon: '🍄', lays: [12, 13, 14],          bossLay: 12, boss: 'spores',    wall: '#2d3b2a', trim: '#65a30d', light: '#bef264', floor: '#1f2a1c', fog: '#08120a', desc: 'Spore bombs and poison bogs' },
    { id: 'hive',    name: 'Alien Hive',      icon: '👾', lays: [15, 16, 17],          bossLay: 16, boss: 'empress',   wall: '#3b1f3f', trim: '#c026d3', light: '#f0abfc', floor: '#2a1530', fog: '#14061a', desc: 'Leaping aliens and one-eyed snipers' },
    { id: 'frost',   name: 'Frost Vault',     icon: '❄️', lays: [18, 19, 20],          bossLay: 18, boss: 'colossus',  wall: '#64748b', trim: '#38bdf8', light: '#e0f2fe', floor: '#94a3b8', fog: '#1b2a38', desc: 'Slippery ice and freezing turrets' },
    { id: 'forge',   name: 'Magma Forge',     icon: '🌋', lays: [21, 22, 23],          bossLay: 33, boss: 'titan',     wall: '#3a1d14', trim: '#ea580c', light: '#fdba74', floor: '#1c1210', fog: '#1f0a04', desc: 'Lava channels: jump them or burn' },
    { id: 'neon',    name: 'Neon Grid',       icon: '💠', lays: [24, 25, 26],          bossLay: 33, boss: 'overclock', wall: '#111827', trim: '#06b6d4', light: '#f0abfc', floor: '#0b1020', fog: '#050816', desc: 'Laser turrets and glitching drones' },
    { id: 'citadel', name: 'Bone Citadel',    icon: '🏰', lays: [27, 28, 29],          bossLay: 27, boss: 'tyrant',    wall: '#57534e', trim: '#a8a29e', light: '#fde68a', floor: '#44403c', fog: '#120f0c', desc: 'The skeleton legion holds the walls' },
    { id: 'void',    name: 'Void Rift',       icon: '🌀', lays: [30, 31, 32],          bossLay: 33, boss: 'herald',    wall: '#1e1033', trim: '#8b5cf6', light: '#c084fc', floor: '#0f0a1a', fog: '#06030c', desc: 'Space is broken here: mind the void' },
  ];
  const bsmZoneIdx = (d) => Math.floor((Math.max(1, d) - 1) / 10) % BSM_ZONES.length;
  const bsmZone = (d) => BSM_ZONES[bsmZoneIdx(d)];
  const bsmLoop = (d) => Math.floor((Math.max(1, d) - 1) / (10 * BSM_ZONES.length));   /* 0 for B1-B100, 1 for B101-B200 ... */
  // Every 10th floor is the zone's boss
  const bsmBoss = (d) => bsmZone(d).boss;
  // Floor modifiers (40% of normal floors from B3): they change the fight and pay for it
  const BSM_MODS = {
    swarm: { name: 'Swarm',       icon: '🐀', desc: '60% more enemies, each a bit weaker', count: 1.6, hp: 0.65 },
    elite: { name: 'Elite',       icon: '⭐', desc: 'A golden elite: 4x health, 6x Scrap, 8% key drop' },
    dark:  { name: 'Blackout',    icon: '🌑', desc: 'The lights are out. Scrap +40%', scrap: 1.4 },
    haste: { name: 'Overclocked', icon: '⚡', desc: 'Enemies move 30% faster. Scrap +30%', spd: 1.3, scrap: 1.3 },
    rush:  { name: 'Scrap Rush',  icon: '🔩', desc: 'Enemies are 30% tougher. Scrap x2', hp: 1.3, scrap: 2 },
  };
  // 2D ray vs one cover block: [entry t, side code] or null (side codes match bsmRay's: 3/4 = x faces, 5/6 = y faces)
  function rayBox(ox, oy, dx, dy, o) {
    let t0 = -Infinity, t1 = Infinity, ax = 0;
    if (Math.abs(dx) < 1e-9) { if (ox < o[0] || ox > o[2]) return null; } else { let a = (o[0] - ox) / dx, b = (o[2] - ox) / dx; if (a > b) [a, b] = [b, a]; if (a > t0) { t0 = a; ax = dx > 0 ? 3 : 4; } t1 = Math.min(t1, b); }
    if (Math.abs(dy) < 1e-9) { if (oy < o[1] || oy > o[3]) return null; } else { let a = (o[1] - oy) / dy, b = (o[3] - oy) / dy; if (a > b) [a, b] = [b, a]; if (a > t0) { t0 = a; ax = dy > 0 ? 5 : 6; } t1 = Math.min(t1, b); }
    if (t0 > t1 || t0 < 0) return null; return [t0, ax];
  }
  // push a circle out of the cover blocks taller than z (feet height)
  function bsmPush(x, y, r, obs, z = 0) {
    for (const o of obs || []) {
      if (z >= o[4]) continue;
      const cx = Math.max(o[0], Math.min(o[2], x)), cy = Math.max(o[1], Math.min(o[3], y)), dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
      if (d >= r) continue;
      if (d > 1e-6) { x = cx + (dx / d) * r; y = cy + (dy / d) * r; }
      else { const l = x - o[0], rr = o[2] - x, t = y - o[1], b = o[3] - y, m = Math.min(l, rr, t, b); if (m === l) x = o[0] - r; else if (m === rr) x = o[2] + r; else if (m === t) y = o[1] - r; else y = o[3] + r; }
    }
    return [x, y];
  }
  // is the straight line a -> b cut by a cover block taller than h?
  const bsmBlocked = (ax, ay, bx, by, obs, h = 0) => (obs || []).some((o) => { if (o[4] <= h) return false; const r = rayBox(ax, ay, bx - ax, by - ay, o); return r && r[0] <= 1; });
  const bsmInObs = (x, y, obs, h = 0) => (obs || []).some((o) => o[4] > h && x > o[0] && x < o[2] && y > o[1] && y < o[3]);
  // the hazard kind under a point (or null)
  const bsmHazAt = (x, y, haz) => { for (const h of haz || []) if (x > h[0] && x < h[2] && y > h[1] && y < h[3]) return h[4]; return null; };
  const bsmHpMult = (d) => Math.pow(1.16, d - 1), bsmDmgMult = (d) => Math.pow(1.08, d - 1), bsmScrapMult = (d) => Math.pow(1.14, d - 1);
  const bsmBossFloor = (d) => d % 10 === 0;
  // what a floor holds: the zone's own enemies (new types join on their zone floor `at`), more and tougher the deeper you go;
  // every 10th floor is the zone's boss + a few of its guards
  /* ===== 🗺️ Room generator (Basement 2.1): every floor gets its own room. Size 18-32 m x 18-30 m, a shape made of solid wall
     blocks that reach the ceiling (L-hall, twin halls with doorways, ring hall, octagon, zig-zag halls, four chambers, long
     hall...), then cover and floor hazards in the zone's style. About 1 in 4 floors still uses one of the zone's hand-made
     24 x 24 layouts. A room = { W, D, obs, haz, name, spawn, hatch, chest }: obs/haz as in BSM_LAYOUTS, h >= BSM_WALL = a wall.
     Every room is checked: the arrival spot, the hatch and the chest are clear and you can walk to every open spot. */
  const BSM_WALL = 4.6;
  const roomBase = (W, D) => ({ W, D, spawn: [W / 2, D - 3], hatch: [W / 2, 2.2], chest: [W / 2 + 4.5, D - 0.75], pap: [W / 2 - 4.2, 2.2] });
  const roomFromLayout = (i) => { const L = BSM_LAYOUTS[i] || BSM_LAYOUTS[0]; return { ...roomBase(24, 24), obs: L.obs.map((o) => o.slice()), haz: (L.haz || []).map((h) => h.slice()), name: L.name, lay: i }; };
  // where you can stand (0.5 m grid, cover blocks a player's circle; hazards don't). Returns { ok, cells } (cells = reachable [x, y])
  function bsmRoomCheck(R) {
    const S = 0.5, nx = Math.floor(R.W / S), ny = Math.floor(R.D / S), pr = BSM.playerR + 0.05, free = new Uint8Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = (i + 0.5) * S, y = (j + 0.5) * S; if (x < pr || y < pr || x > R.W - pr || y > R.D - pr) continue;
      let ok = true; for (const o of R.obs) if (x > o[0] - pr && x < o[2] + pr && y > o[1] - pr && y < o[3] + pr) { ok = false; break; } free[j * nx + i] = ok ? 1 : 0; }
    const at = (x, y) => Math.min(ny - 1, Math.max(0, Math.floor(y / S))) * nx + Math.min(nx - 1, Math.max(0, Math.floor(x / S)));
    const clearAround = (p, r) => !R.obs.some((o) => { const cx = Math.max(o[0], Math.min(o[2], p[0])), cy = Math.max(o[1], Math.min(o[3], p[1])); return Math.hypot(p[0] - cx, p[1] - cy) < r; });
    if (!clearAround(R.spawn, 2.2) || !clearAround(R.hatch, 2.0) || !clearAround(R.chest, 1.2) || R.chest[0] > R.W - 0.8) return { ok: false };
    if (R.pap && !clearAround(R.pap, 1.1)) return { ok: false };
    if ((R.haz || []).some((h) => Math.hypot(Math.max(h[0], Math.min(h[2], R.spawn[0])) - R.spawn[0], Math.max(h[1], Math.min(h[3], R.spawn[1])) - R.spawn[1]) < 2.2 || Math.hypot(Math.max(h[0], Math.min(h[2], R.hatch[0])) - R.hatch[0], Math.max(h[1], Math.min(h[3], R.hatch[1])) - R.hatch[1]) < 2)) return { ok: false };
    const seen = new Uint8Array(nx * ny), q = [at(R.spawn[0], R.spawn[1])]; if (!free[q[0]]) return { ok: false }; seen[q[0]] = 1;
    for (let k = 0; k < q.length; k++) { const c = q[k], i = c % nx, j = (c - i) / nx; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= ny) continue; const n = b * nx + a; if (free[n] && !seen[n]) { seen[n] = 1; q.push(n); } } }
    let nFree = 0; for (let k = 0; k < free.length; k++) nFree += free[k];
    if (!seen[at(R.hatch[0], R.hatch[1])] || q.length < nFree * 0.97 || q.length * S * S < R.W * R.D * 0.42) return { ok: false };
    return { ok: true, cells: q.map((c) => [((c % nx) + 0.5) * S, (Math.floor(c / nx) + 0.5) * S]) };
  }
  const ZONE_HAZ = { 1: ['water', 'acid'], 3: ['acid'], 4: ['acid'], 5: ['ice'], 6: ['lava'], 9: ['void'] };
  function bsmRoomGen(d, rnd = Math.random) {
    const Z = bsmZone(d), zi = bsmZoneIdx(d), boss = bsmBossFloor(d), R2 = (a, b) => a + rnd() * (b - a), pickOf = (a) => a[Math.floor(rnd() * a.length)];
    for (let tries = 0; tries < 40; tries++) {
      let R;
      if (tries >= 30) R = roomFromLayout(boss ? Z.bossLay : 0);
      else if (d <= 2) R = { ...roomBase(20 + 2 * Math.floor(rnd() * 3), 20 + 2 * Math.floor(rnd() * 3)), obs: [], haz: [], name: 'Entry Hall' };
      else if (!boss && rnd() < 0.25) R = roomFromLayout(pickOf(Z.lays));
      else {
        const W = boss ? 26 + 2 * Math.floor(rnd() * 4) : 18 + 2 * Math.floor(rnd() * 8), D = boss ? 24 + 2 * Math.floor(rnd() * 4) : 18 + 2 * Math.floor(rnd() * 7);
        R = { ...roomBase(W, D), obs: [], haz: [] }; const wall = (x0, y0, x1, y1) => { if (x1 - x0 > 0.3 && y1 - y0 > 0.3) R.obs.push([x0, y0, x1, y1, BSM_WALL]); };
        const shapes = boss ? ['hall', 'octagon', 'cross', 'pillars'] : ['hall', 'L', 'twin', 'ring', 'octagon', 'cross', 'zigzag', 'chambers', 'pillars', 'long'];
        const shape = pickOf(shapes); let name = '';
        if (shape === 'hall') name = 'Hall';
        else if (shape === 'L') { const cw = R2(0.28, 0.42) * W, cd = R2(0.3, 0.45) * D, left = rnd() < 0.5, top = rnd() < 0.5; if (left) wall(0, top ? 0 : D - cd, Math.min(cw, W / 2 - 2.6), top ? cd : D); else wall(Math.max(W - cw, W / 2 + (top ? 2.6 : 6)), top ? 0 : D - cd, W, top ? cd : D); name = 'L-Hall'; }
        else if (shape === 'twin') { const y = R2(0.42, 0.58) * D, t = 0.8, doors = 1 + Math.floor(rnd() * 2), gaps = [], dw = 2.6 + rnd(); for (let i = 0; i < doors + 1; i++) gaps.push(R2(2.5, W - 2.5));
          gaps.sort((a, b) => a - b); let x = 0; for (const g of gaps.slice(0, doors + 1)) { wall(x, y - t / 2, Math.max(x, g - dw / 2), y + t / 2); x = g + dw / 2; } wall(x, y - t / 2, W, y + t / 2); name = 'Twin Halls'; }
        else if (shape === 'ring') { const bw = R2(0.22, 0.34) * W, bd = R2(0.22, 0.32) * D, cx = W / 2 + R2(-1, 1), cy = D / 2 + R2(-1, 1); wall(cx - bw / 2, cy - bd / 2, cx + bw / 2, cy + bd / 2); name = 'Ring Hall'; R.ring = [cx - bw / 2, cy - bd / 2, cx + bw / 2, cy + bd / 2]; }
        else if (shape === 'octagon') { const c = Math.min(W, D) * R2(0.18, 0.26), st = 3; for (const [sx, sy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) for (let k = 0; k < st; k++) { const w = (c * (st - k)) / st, h = (c * (k + 1)) / st, x0 = sx ? W - w : 0, y0 = sy ? D - h : 0; wall(x0, y0, x0 + w, y0 + h); } name = 'Octagon'; }
        else if (shape === 'cross') { const cw = R2(0.22, 0.3) * W, cd = R2(0.22, 0.3) * D; for (const [sx, sy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) wall(sx ? W - cw : 0, sy ? D - cd : 0, sx ? W : cw, sy ? D : cd); name = 'Crossroads'; }
        else if (shape === 'zigzag') { const t = 0.8, a = W * R2(0.64, 0.72), b = W * R2(0.28, 0.36); wall(a - t / 2, 0, a + t / 2, D * R2(0.55, 0.68)); wall(b - t / 2, D * R2(0.32, 0.45), b + t / 2, D);   /* from the top on the right, from the bottom on the left: hatch, arrival and chest stay clear */ name = 'Zig-Zag Halls'; }
        else if (shape === 'chambers') { const t = 0.8, cx = W / 2 + (rnd() < 0.5 ? -1 : 1) * R2(3, 4.5), cy = D / 2 + R2(-1.5, 1.5), dw = 2.8;
          wall(cx - t / 2, 0, cx + t / 2, Math.max(0, cy - D * 0.18 - dw / 2)); wall(cx - t / 2, cy - D * 0.18 + dw / 2, cx + t / 2, cy + D * 0.18 - dw / 2); wall(cx - t / 2, cy + D * 0.18 + dw / 2, cx + t / 2, D);
          wall(0, cy - t / 2, cx - W * 0.22 - dw / 2, cy + t / 2); wall(cx - W * 0.22 + dw / 2, cy - t / 2, cx + W * 0.22 - dw / 2, cy + t / 2); wall(cx + W * 0.22 + dw / 2, cy - t / 2, W, cy + t / 2); name = 'Four Chambers'; }
        else if (shape === 'pillars') { const n = 2 + Math.floor(rnd() * 2), m = 2 + Math.floor(rnd() * 2), s = 1 + rnd() * 0.6; for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) { const x = (W * i) / (n + 1), y = (D * j) / (m + 1); wall(x - s / 2, y - s / 2, x + s / 2, y + s / 2); } name = 'Pillar Hall'; }
        else if (shape === 'long') { const side = R2(0.2, 0.3) * W; wall(0, D * 0.2, side, D * 0.8); wall(W - side, D * 0.2, W, D * 0.8); name = 'Long Hall'; }
        R.name = (W * D < 420 ? 'Cramped ' : W * D > 760 ? 'Vast ' : '') + name;
        // cover: zone style from its own layouts (low crates / barricades, tall pillars); fewer in small rooms
        const nCov = Math.round((W * D) / (boss ? 110 : 55) * R2(0.7, 1.2)), lowH = zi === 0 ? 1.2 : 1.1;
        for (let i = 0, made = 0; i < nCov * 6 && made < nCov; i++) {
          const tall = rnd() < 0.35, long = !tall && rnd() < 0.4, w = tall ? R2(0.9, 1.6) : long ? R2(2.5, 5) : R2(1.0, 1.6), h0 = tall ? w * R2(0.8, 1.2) : long ? 0.8 : R2(1.0, 1.6), rot = long && rnd() < 0.5;
          const bw = rot ? h0 : w, bd = rot ? w : h0, x = R2(1.2, W - 1.2 - bw), y = R2(3.6, D - 4.4 - bd), o = [x, y, x + bw, y + bd, tall ? 2.6 : lowH];
          if (R.obs.some((p) => o[0] < p[2] + 1.5 && o[2] > p[0] - 1.5 && o[1] < p[3] + 1.5 && o[3] > p[1] - 1.5)) continue;
          R.obs.push(o); made++;
        }
        // floor hazards in the zone's style: rivers across the room, pools, a moat round a ring
        const HZ = ZONE_HAZ[zi]; if (HZ && !boss) { const k = pickOf(HZ), hurts = !!BSM_HAZ[k].dps, style = R.ring && rnd() < 0.5 ? 'moat' : pickOf(['river', 'pools', 'pools', 'river2']);
          if (style === 'moat') { const [x0, y0, x1, y1] = R.ring, m = hurts ? 1.1 : 2; R.haz.push([x0 - m, y0 - m, x1 + m, y0, k], [x0 - m, y1, x1 + m, y1 + m, k], [x0 - m, y0, x0, y1, k], [x1, y0, x1 + m, y1, k]); }
          else if (style === 'river' || style === 'river2') { for (let i = 0; i < (style === 'river2' ? 2 : 1); i++) { const w = hurts ? R2(0.9, 1.3) : R2(2, 3.5), y = style === 'river2' ? D * (i ? R2(0.58, 0.68) : R2(0.3, 0.4)) : D * R2(0.38, 0.6); R.haz.push([0.4, y, W - 0.4, y + w, k]); } }
          else for (let i = 0; i < 2 + Math.floor(rnd() * 3); i++) { const w = R2(2, 4), h = R2(2, 4), x = R2(1, W - 1 - w), y = R2(4, D - 6 - h); R.haz.push([x, y, x + w, y + h, k]); }
          R.name += ' · ' + BSM_HAZ[k].name; }
      }
      const c = bsmRoomCheck(R); if (c.ok) { R.cells = c.cells; return R; }
    }
    const R = roomFromLayout(0); R.cells = bsmRoomCheck(R).cells || []; return R;
  }
  // the nearest standing spot (radius r, not inside cover) to x, y; null if the room has none
  function bsmFreeSpot(R, x, y, r, minFrom) {
    let best = null, bd = Infinity;
    for (const c of R.cells || []) { const dd = Math.hypot(c[0] - x, c[1] - y); if (dd >= bd || c[0] < r + 0.3 || c[1] < r + 0.3 || c[0] > R.W - r - 0.3 || c[1] > R.D - r - 0.3) continue;
      if (minFrom && Math.hypot(c[0] - minFrom[0], c[1] - minFrom[1]) < minFrom[2]) continue;
      if (R.obs.some((o) => { const cx = Math.max(o[0], Math.min(o[2], c[0])), cy = Math.max(o[1], Math.min(o[3], c[1])); return Math.hypot(c[0] - cx, c[1] - cy) < r; })) continue; bd = dd; best = c; }
    return best;
  }
  function bsmFloorPlan(d, rnd = Math.random) {
    const Z = bsmZone(d), zi = bsmZoneIdx(d), zf = ((d - 1) % 10) + 1, loop = bsmLoop(d);
    const pool = Object.keys(ENEMIES).filter((k) => { const E = ENEMIES[k]; return !E.boss && !E.spawnOnly && E.z === zi && (loop > 0 || (E.at || 1) <= zf); });
    const tot = pool.reduce((a, k) => a + ENEMIES[k].w, 0);
    const pick = () => { let x = rnd() * tot; for (const k of pool) { x -= ENEMIES[k].w; if (x < 0) return k; } return pool[0]; };
    if (bsmBossFloor(d)) { const guards = Array.from({ length: Math.min(8, 3 + Math.floor(zi / 2) + loop) }, pick);
      return { waves: [[Z.boss], guards], room: bsmRoomGen(d, rnd), mod: null, boss: Z.boss, zone: zi }; }
    const room = bsmRoomGen(d, rnd), areaK = Math.max(0.7, Math.min(1.35, ((room.cells || []).length * 0.25) / 420)), mk = Object.keys(BSM_MODS), mod = d >= 3 && rnd() < 0.4 ? mk[Math.floor(rnd() * mk.length)] : null;   /* bigger rooms, more enemies */
    const n = Math.min(mod === 'swarm' ? 30 : BSM.maxEnemies, Math.max(3, Math.round((5 + Math.floor(Math.min(d, 60) * 0.25) + zf) * ((mod && BSM_MODS[mod].count) || 1) * areaK)));
    const all = Array.from({ length: n }, pick), parts = n > 14 ? 3 : 2, per = Math.ceil(n / parts), waves = [];
    for (let i = 0; i < n; i += per) waves.push(all.slice(i, i + per));
    return { waves, room, mod, elite: mod === 'elite', zone: zi };
  }
  // Guns: unlock with Scrap (and a depth record), then level them up (+15% damage per level)
  // Guns 4.0: every gun has its own job (ids stay the same so saves keep working: 'pistol' is the Carbine, 'rifle' the Boom Tube)
  /* Guns 5.0 (ids stay the same so saves keep working: 'pistol' is the Revolver, 'rifle' the Grenade Launcher, 'plasma' the
     Storm Coil). Balanced so every gun maxed out (Damage 50, Fire rate 20, its third track 20) does about the same damage per
     second to ONE target (~170 x the Damage multiplier); the Launcher (~85%) and the Storm Coil (~95%) trade a little of that
     for hitting groups. See gunDps(). */
  const GUNS = {
    pistol:  { name: 'Iron Hand Revolver', icon: '🔫', dmg: 43, rate: 1.5, pellets: 1, spread: 0, range: 55, pierce: 2, crit: 0.10, unlock: 0, depth: 0, color: '#e2e8f0', role: 'Big slow shots: dead accurate at any range, each bullet goes through 2 enemies, +10% crit' },
    smg:     { name: 'Buzz SMG',          icon: '💨', dmg: 7.5, rate: 12, pellets: 1, spread: 0.045, range: 26, pierce: 1, unlock: 400, depth: 5, color: '#38bdf8', role: '12 shots a second: weak bullets, a little spray, never stops' },
    shotgun: { name: 'Scrap Scattergun',  icon: '💥', dmg: 8.2, rate: 1.1, pellets: 10, spread: 0.2, range: 10, pierce: 1, close: 4, closeMult: 1.3, unlock: 2500, depth: 12, color: '#f97316', role: '10 pellets in a wide cone: only reaches 10 m, +30% damage within 4 m' },
    rifle:   { name: 'Thumper Launcher',  icon: '💣', dmg: 96, rate: 0.8, pellets: 1, spread: 0, range: 40, pierce: 1, nade: { speed: 19, grav: 13, lift: 0.14, fuse: 2.6, r: 0.22 }, blast: 3.2, unlock: 15000, depth: 20, color: '#fb923c', role: 'Lobs grenades that blow up on impact: full damage to everything in the blast, less at the edge' },
    plasma:  { name: 'Storm Coil',        icon: '🌩️', dmg: 34, rate: 2.5, pellets: 1, spread: 0, range: 32, pierce: 1, chain: { n: 3, r: 6, fall: 0.75 }, wonder: true, unlock: 90000, depth: 30, color: '#22d3ee', role: 'Wonder weapon: lightning jumps from enemy to enemy (3 jumps, each 75% of the last)' },
    /* Basement 2.0: seven more (Kenney Blaster Kit bodies on the client) */
    rail:    { name: 'Rail Lance',        icon: '⚡', dmg: 190, rate: 0.55, pellets: 1, spread: 0, range: 60, pierce: 99, rail: true, crit: 0.05, unlock: 40000, depth: 15, color: '#a78bfa', role: 'A charged slug through every enemy in line AND through walls: +30% damage for each enemy it passes' },
    minigun: { name: 'Hornet Minigun',    icon: '🐝', dmg: 7, rate: 4, rateMax: 18, spinTime: 1.6, pellets: 1, spread: 0.06, range: 30, pierce: 1, unlock: 150000, depth: 25, color: '#facc15', role: 'Spins up from 4 to 18 shots a second while you hold the trigger' },
    flamer:  { name: "Dragon's Breath",   icon: '🔥', dmg: 1.9, rate: 10, pellets: 5, spread: 0.15, range: 8, pierce: 3, burn: 0.5, unlock: 400000, depth: 35, color: '#fb923c', role: 'A short cone of fire (8 m) that goes through 3 enemies and sets them burning (+50% over 3 s)' },
    frost:   { name: 'Cryo Caster',       icon: '❄️', dmg: 15, rate: 6, pellets: 1, spread: 0.01, range: 20, pierce: 1, slow: { k: 0.45, ms: 1600 }, shatter: 0.5, unlock: 1.2e6, depth: 45, color: '#7dd3fc', role: 'A freezing ray: slows what it hits by 45%, and frozen enemies take +50% damage' },
    swarm:   { name: 'Swarm Pod',         icon: '🚀', dmg: 28, rate: 0.9, pellets: 1, spread: 0, range: 40, pierce: 1, rockets: 4, blast: 1.4, home: 3.2, unlock: 4e6, depth: 55, color: '#f87171', role: 'Fires 4 homing rockets at once: they find their own targets and blow up' },
    saw:     { name: 'Buzzsaw Launcher',  icon: '🪚', dmg: 70, rate: 1.0, pellets: 1, spread: 0, range: 40, pierce: 99, saw: { speed: 15, life: 2.6, bounce: 2 }, unlock: 1.2e7, depth: 65, color: '#d4d4d8', role: 'A spinning blade that cuts through everything in its way and bounces off walls' },
    voidray: { name: 'Void Ray',          icon: '🌌', dmg: 9, rate: 10, pellets: 1, spread: 0, range: 26, pierce: 1, ramp: { per: 0.08, max: 2.2 }, unlock: 4e7, depth: 80, color: '#c084fc', role: 'A beam that grows stronger the longer it stays on one target (up to x2.2)' },
  };
  /* the wonder weapon is built from parts: one from each of the first three Wardens (B10, B20, B30 bosses) */
  const WONDER_PARTS = [{ icon: '⚙️', name: 'Tesla Coil', d: 10 }, { icon: '🔋', name: 'Capacitor', d: 20 }, { icon: '🌩️', name: 'Storm Heart', d: 30 }];
  const wonderParts = (b) => WONDER_PARTS.filter((w) => ((b && b.coreAt) || 0) >= w.d);
  const gunRangeMult = (Gn, t) => (Gn.close && t <= Gn.close ? Gn.closeMult : 1);
  const OLD_MODCOST = (unlock, mod, lv) => Math.round((30 + unlock * 0.2) * { d: 1, r: 2.5, c: 2 }[mod] * Math.pow({ d: 1.27, r: 1.42, c: 1.4 }[mod], lv));
  const GUN_IDS = Object.keys(GUNS);
  // One shot ray, used by the server (damage) and the client (tracers): horizontal aim (yaw) + vertical aim (pitch) from eye
  // height. An enemy is hit if the ray passes within its radius AND at a height inside its body; it can also match where the
  // enemy was a tick ago (px/py: what you saw on screen). The floor, ceiling and walls stop the ray.
  const BSM_EYE = 1.6, BSM_CEIL = 4.6;
  function bsmRay(ox, oy, yaw, pitch, ents, range, eye = BSM_EYE, obs = null, W = BSM.W, D = BSM.D) {
    const dx = -Math.sin(yaw), dy = -Math.cos(yaw), tp = Math.tan(Math.max(-1.45, Math.min(1.45, pitch)));
    let end = range, n = 0; const cut = (t, k) => { if (t < end) { end = t; n = k; } };
    if (tp < -1e-4) cut(eye / -tp, 1); else if (tp > 1e-4) cut((BSM_CEIL - eye) / tp, 2);
    if (dx > 0) cut((W - ox) / dx, 3); else if (dx < 0) cut(-ox / dx, 4);
    if (dy > 0) cut((D - oy) / dy, 5); else if (dy < 0) cut(-oy / dy, 6);
    for (const o of obs || []) {
      const hb = rayBox(ox, oy, dx, dy, o); if (!hb) continue;
      if (eye + tp * hb[0] < o[4]) { cut(hb[0], hb[1]); continue; }
      if (tp < -1e-4) { const t = (eye - o[4]) / -tp, x = ox + dx * t, y = oy + dy * t; if (x >= o[0] && x <= o[2] && y >= o[1] && y <= o[3]) cut(t, 1); }   /* lands on top */
    }
    const hits = [];
    for (const e of ents) {
      const E = ENEMIES[e.k]; let best = Infinity;
      for (const [x, y] of e.px !== undefined ? [[e.x, e.y], [e.px, e.py]] : [[e.x, e.y]]) {
        const ex = x - ox, ey = y - oy, t = ex * dx + ey * dy; if (t < 0.1 || t > end) continue;
        if (Math.abs(ex * dy - ey * dx) > E.r + 0.2) continue;
        const hy = eye + tp * t; if (hy < E.h[0] - 0.2 || hy > E.h[1] + 0.2) continue;
        best = Math.min(best, t);
      }
      if (best < Infinity) hits.push([best, e]);
    }
    hits.sort((a, b) => a[0] - b[0]);
    return { hits, end, dx, dy, tp, n };
  }
  // Every gun has three upgrade tracks
  const GUN_MODS = {
    d: { name: 'Damage',      icon: '💥', max: 50, mult: 1,   grow: 1.27, desc: '+12% damage per level' },
    r: { name: 'Fire rate',   icon: '⚡', max: 20, mult: 2.5, grow: 1.42, desc: '+4% shots per second per level' },
    c: { name: 'Crit chance', icon: '🎯', max: 20, mult: 2,   grow: 1.4,  desc: '+1.5% crit chance per level' },
  };
  const GUN_MODSET = {
    pistol:  { d: ['Damage', '💥', '+12% damage per level'], r: ['Hammer', '⚡', '+4% shots per second per level'], c: ['Crit chance', '🎯', '+1% crit chance per level'] },
    smg:     { d: ['Damage', '💥', '+12% damage per level'], r: ['Fire rate', '⚡', '+4% shots per second per level'], c: ['Grip', '🎯', '3% tighter spray per level'] },
    shotgun: { d: ['Damage', '💥', '+12% damage per level'], r: ['Fire rate', '⚡', '+4% shots per second per level'], c: ['Choke', '🎯', '3% tighter spread per level'] },
    rifle:   { d: ['Damage', '💥', '+12% damage per level'], r: ['Blast radius', '💣', '+5% blast radius per level'], c: ['Reload', '⚡', '+4% shots per second per level'] },
    plasma:  { d: ['Damage', '💥', '+12% damage per level'], r: ['Fire rate', '⚡', '+4% shots per second per level'], c: ['Arc', '🌩️', '+1 lightning jump every 4 levels'] },
    rail:    { d: ['Damage', '💥', '+12% damage per level'], r: ['Capacitor', '⚡', '+4% shots per second per level'], c: ['Crit chance', '🎯', '+1% crit chance per level'] },
    minigun: { d: ['Damage', '💥', '+12% damage per level'], r: ['Spin-up', '🌀', '+8% faster spin-up per level'], c: ['Top speed', '⚡', '+4% top fire rate per level'] },
    flamer:  { d: ['Damage', '💥', '+12% damage per level'], r: ['Fire rate', '⚡', '+4% shots per second per level'], c: ['Napalm', '🔥', '+6% burn damage per level'] },
    frost:   { d: ['Damage', '💥', '+12% damage per level'], r: ['Fire rate', '⚡', '+4% shots per second per level'], c: ['Deep Freeze', '🧊', '+4% bonus damage to frozen enemies per level'] },
    swarm:   { d: ['Damage', '💥', '+12% damage per level'], r: ['Fire rate', '⚡', '+4% shots per second per level'], c: ['Payload', '🚀', '+1 rocket every 5 levels'] },
    saw:     { d: ['Damage', '💥', '+12% damage per level'], r: ['Fire rate', '⚡', '+4% shots per second per level'], c: ['Ricochet', '↩️', '+1 bounce every 5 levels'] },
    voidray: { d: ['Damage', '💥', '+12% damage per level'], r: ['Fire rate', '⚡', '+4% shots per second per level'], c: ['Resonance', '🌌', '+4% more ramp-up per level'] },
  };
  const gunMod = (id, k) => { const [name, icon, desc] = (GUN_MODSET[id] || GUN_MODSET.pistol)[k]; return { ...GUN_MODS[k], name, icon, desc }; };
  const gunLv = (g) => (typeof g === 'number' ? { d: g, r: 0, c: 0 } : { d: 0, r: 0, c: 0, ...(g || {}) });
  const modCost = (id, mod, lv) => Math.round((50 + GUNS[id].unlock * 0.002) * GUN_MODS[mod].mult * Math.pow(GUN_MODS[mod].grow, lv));
  const gunDmg = (id, g) => GUNS[id].dmg * Math.pow(1.12, gunLv(g).d);
  // shots per second; the Spinner's depends on how spun up it is (0..1)
  const gunRate = (id, g, spin = 0) => { const Gn = GUNS[id], L = gunLv(g); if (Gn.rateMax) return Gn.rate + (Gn.rateMax * (1 + 0.04 * L.c) - Gn.rate) * Math.sqrt(Math.max(0, Math.min(1, spin)));   /* sqrt: fast early spin-up */ return Gn.rate * (1 + 0.04 * (id === 'rifle' ? L.c : L.r)); };
  const gunSpinUp = (id, g) => (GUNS[id].spinTime ? (1 / GUNS[id].spinTime) * (1 + 0.08 * gunLv(g).r) : 0);   // spin gained per second of firing
  const gunSpread = (id, g) => GUNS[id].spread * (id === 'shotgun' || id === 'smg' ? Math.max(0.3, 1 - 0.03 * gunLv(g).c) : 1);
  const gunBlast = (id, g) => (GUNS[id].blast || 0) * (1 + 0.05 * gunLv(g).r);
  /* ===== 🔫 Guns 6.0 (Basement 2.0): seven new guns, gun kill tiers and gun variants =====
     🏅 Kill tiers: every gun counts its own kills (b.gk). Each tier: +10% damage with that gun and +10 more Damage levels
     you can buy (Overcharge); Silver adds +5% fire rate, Diamond +5% crit chance, Mythic the gun's own Mastery.
     🎨 Variants: beat the boss on B10, B30, B50, B70 and B90 to unlock two variants each. A variant is a reworked version of
     a gun you own (same upgrades and kill tier, new trick + new look); pick it per gun in the Armory. */
  const GUN_TIERS = [
    { n: 100,   name: 'Bronze',  icon: '🥉', color: '#d08a4c' },
    { n: 500,   name: 'Silver',  icon: '🥈', color: '#cbd5e1' },
    { n: 2000,  name: 'Gold',    icon: '🥇', color: '#facc15' },
    { n: 7500,  name: 'Diamond', icon: '💎', color: '#67e8f9' },
    { n: 25000, name: 'Mythic',  icon: '🌈', color: '#f472b6' },
  ];
  const gunKills = (b, id) => (b && b.gk && b.gk[id]) || 0;
  const gunTier = (b, id) => { const n = gunKills(b, id); let t = 0; while (t < GUN_TIERS.length && n >= GUN_TIERS[t].n) t++; return t; };
  const tierPerks = (t) => [`+${10 * t}% damage`, t >= 2 ? '+5% fire rate' : null, t >= 4 ? '+5% crit chance' : null, `+${10 * t} Damage levels`].filter(Boolean);
  // 🌈 Mythic mastery: what a gun gains at 25,000 kills
  const GUN_MASTERY = {
    pistol:  { desc: 'Bullets go through 2 more enemies',      mods: (D) => { D.pierce += 2; } },
    smg:     { desc: 'Half the spray, bullets pierce 1 more',   mods: (D) => { D.spreadK = (D.spreadK || 1) * 0.5; D.pierce += 1; } },
    shotgun: { desc: '+4 pellets per shot',                     mods: (D) => { D.pellets += 4; } },
    rifle:   { desc: '+25% blast radius',                       mods: (D) => { D.blastK = (D.blastK || 1) * 1.25; } },
    plasma:  { desc: '+2 lightning jumps',                      mods: (D) => { D.chainAdd = (D.chainAdd || 0) + 2; } },
    rail:    { desc: '+20% fire rate',                          mods: (D) => { D.rateK *= 1.2; } },
    minigun: { desc: 'Spins up twice as fast',                  mods: (D) => { D.spinK = (D.spinK || 1) * 2; } },
    flamer:  { desc: '+3 m range, burns 50% harder',            mods: (D) => { D.range += 3; D.burn = (D.burn || 0) * 1.5; } },
    frost:   { desc: 'Slows 65%, frozen enemies take +75%',     mods: (D) => { D.slow = { ...D.slow, k: 0.65 }; D.shatter = 0.75; } },
    swarm:   { desc: '+2 rockets per shot',                     mods: (D) => { D.rockets += 2; } },
    saw:     { desc: '+2 bounces, blades fly 50% longer',       mods: (D) => { D.saw = { ...D.saw, bounce: D.saw.bounce + 2, life: D.saw.life * 1.5 }; } },
    voidray: { desc: 'Ramps up to +80% more',                   mods: (D) => { D.ramp = { ...D.ramp, max: D.ramp.max + 0.8 }; } },
  };
  // 🎨 Gun variants (floor = the boss floor you must have beaten; cost in Scrap). mods change a copy of the gun's stats.
  const GUN_VARIANTS = {
    blaze:       { base: 'pistol',  floor: 10, name: 'Blaze Revolver',          icon: '🔥', color: '#f97316', desc: 'Every bullet sets enemies on fire: they burn for 60% of the hit over 3 s',               mods: (D) => { D.burn = 0.6; } },
    scrapstorm:  { base: 'smg',     floor: 10, name: 'Scrapstorm SMG',          icon: '🌪️', color: '#fbbf24', desc: 'Bullets burst into shrapnel: 35% damage to enemies within 1.5 m of the hit',            mods: (D) => { D.splash = 1.5; D.splashK = 0.35; } },
    thunderclap: { base: 'shotgun', floor: 30, name: 'Thunderclap Scattergun',  icon: '⚡', color: '#60a5fa', desc: 'Every pellet that hits arcs on to one more enemy nearby (60%)',                          mods: (D) => { D.chain = { n: 1, r: 4, fall: 0.6 }; } },
    cluster:     { base: 'rifle',   floor: 30, name: 'Cluster Thumper',         icon: '🎆', color: '#f43f5e', desc: 'Each grenade throws out 4 bomblets that blow up a moment later (40% each)',               mods: (D) => { D.cluster = 4; } },
    glacier:     { base: 'rail',    floor: 50, name: 'Glacier Lance',           icon: '🧊', color: '#7dd3fc', desc: 'Freezes everything it goes through (60% slower for 2 s); frozen enemies take +50%',      mods: (D) => { D.slow = { k: 0.6, ms: 2000 }; D.shatter = 0.5; } },
    hivepod:     { base: 'swarm',   floor: 50, name: 'Hive Pod',                icon: '🐝', color: '#facc15', desc: '+3 rockets per shot and much tighter homing',                                           mods: (D) => { D.rockets += 3; D.home *= 1.6; } },
    magma:       { base: 'minigun', floor: 70, name: 'Magma Minigun',           icon: '🌋', color: '#ef4444', desc: 'Molten bullets: every hit burns for 35% more over 3 s',                                 mods: (D) => { D.burn = 0.35; } },
    reaper:      { base: 'saw',     floor: 70, name: 'Twin Reaper',             icon: '☠️', color: '#e11d48', desc: 'Throws two blades at once in a V',                                                     mods: (D) => { D.saws = 2; } },
    voidcoil:    { base: 'plasma',  floor: 90, name: 'Void Coil',               icon: '🌀', color: '#a855f7', desc: 'Lightning jumps 4 more times and never gets weaker',                                   mods: (D) => { D.chainAdd = (D.chainAdd || 0) + 4; D.chain = { ...D.chain, fall: 1 }; } },
    singularity: { base: 'voidray', floor: 90, name: 'Singularity Ray',         icon: '🕳️', color: '#e879f9', desc: 'Ramps up to x4, and every kill implodes: 25% of its max health to enemies around it',   mods: (D) => { D.ramp = { ...D.ramp, max: 4 }; D.implode = 0.25; } },
  };
  const VARIANT_IDS = Object.keys(GUN_VARIANTS), VARIANT_FLOORS = [10, 30, 50, 70, 90];
  const variantCost = (vid) => Math.round(1500 * bsmScrapMult(GUN_VARIANTS[vid].floor));
  const variantOpen = (b, vid) => ((b && b.best) || 0) >= GUN_VARIANTS[vid].floor;
  // the gun as you fire it: base stats + your variant + tier bonuses + Mythic mastery
  function gunDef(id, b) {
    const B0 = GUNS[id]; if (!B0) return null;
    const vid = b && b.gv && b.gv[id], V = vid && GUN_VARIANTS[vid] && GUN_VARIANTS[vid].base === id && b.vars && b.vars[vid] ? GUN_VARIANTS[vid] : null, t = gunTier(b, id);
    const D = { ...B0, id, vid: V ? vid : null, tier: t, dmgK: 1 + 0.1 * t, rateK: t >= 2 ? 1.05 : 1, critAdd: t >= 4 ? 0.05 : 0, spreadK: 1, blastK: 1, spinK: 1, chainAdd: 0,
      chain: B0.chain && { ...B0.chain }, saw: B0.saw && { ...B0.saw }, ramp: B0.ramp && { ...B0.ramp }, slow: B0.slow && { ...B0.slow }, rockets: B0.rockets || 0, saws: B0.saw ? 1 : 0 };
    if (V) { V.mods(D); D.name = V.name; D.icon = V.icon; D.color = V.color; D.vdesc = V.desc; }
    if (t >= GUN_TIERS.length && GUN_MASTERY[id]) GUN_MASTERY[id].mods(D);
    return D;
  }
  // how many levels a track can go to (kill tiers raise the Damage cap)
  const gunCap = (b, id, k) => GUN_MODS[k].max + (k === 'd' ? 10 * gunTier(b, id) : 0);
  const PERKS = {
    vitality:  { name: 'Vitality',      icon: '❤️', max: 30, base: 60,   grow: 1.35, desc: '+20 max HP per level (survive deeper floors & boss hits)' },
    plating:   { name: 'Plating',       icon: '🛡️', max: 15, base: 120,  grow: 1.45, desc: '-3% damage taken from all enemies & hazards per level' },
    regen:     { name: 'Field Repair',  icon: '🩹', max: 20, base: 90,   grow: 1.4,  desc: '+0.6 HP/s passive heal per level (starts 4 s without taking a hit)' },
    leech:     { name: 'Leech',         icon: '🩸', max: 15, base: 250,  grow: 1.5,  desc: 'Heal 1.5% of max HP on every kill per level' },
    medic:     { name: 'Medic',         icon: '💉', max: 10, base: 300,  grow: 1.6,  desc: 'Heal 10% of max HP per level whenever you clear a floor' },
    critdmg:   { name: 'Hollow Points', icon: '🔥', max: 20, base: 180,  grow: 1.42, desc: '+10% critical hit damage per level (crits start at ×2.5)' },
    scavenger: { name: 'Scavenger',     icon: '🧲', max: 25, base: 150,  grow: 1.4,  desc: '+10% Scrap from every kill, boss & crate per level' },
    swift:     { name: 'Light Boots',   icon: '👟', max: 15, base: 200,  grow: 1.45, desc: '+3% move speed per level (easier dodging & kiting)' },
    quick:     { name: 'Quick Step',    icon: '💨', max: 10, base: 350,  grow: 1.55, desc: '-6% dodge-roll cooldown per level' },
    springs:   { name: 'Spring Boots',  icon: '🦘', max: 2,  base: 5000, grow: 12,   desc: '+1 mid-air jump per level (dodge floor hazards & boss slams)' },
  };
  const perkCost = (k, lv) => Math.round(PERKS[k].base * Math.pow(PERKS[k].grow, lv));
  // Your floor is saved: leave and come back to it; a cleared floor saves the next one; a knock-out sends you back to the
  // last 5-floor checkpoint (B1, B6, B11...).
  const bsmCheckpoint = (d) => Math.max(1, Math.floor((Math.max(1, d) - 1) / 5) * 5 + 1);
  // You can revisit any floor from B1 to one past your best (Armory -> Floors).
  const bsmMaxFloor = (b) => ((b && b.best) || 0) + 1;
  // Basement Mastery: your deepest floor lifts everything your tower sells, like Mine Mastery. +2% per floor up to B25 (+50%),
  // then it keeps growing more slowly with no cap: B50 +76%, B100 +115%, B250 +199%.
  // 🔥 Basement perks (Perks menu → Basement), bought with Boss Cores: 5 for every new 5th-floor record (B5, B10, B15...; BSM_CORES).
  //    2026-11-27 (user): every perk's max level doubled, and 5 cores per 5 floors (was 1 per boss, every 10th floor).
  const BSM_CORES = { every: 5, n: 5 };
  const BSM_SHOP = [
    { id: 'fire',   icon: '🔥', name: 'Firepower',    max: 60, cost: (l) => 1 + Math.floor(l / 3), desc: (l) => `+6% damage with every gun per level (now +${l * 6}%)` },
    { id: 'armor',  icon: '🛡️', name: 'Plating',      max: 30, cost: (l) => 1 + Math.floor(l / 3), desc: (l) => `+10% max health per level (now +${l * 10}%)` },
    { id: 'scav',   icon: '🔩', name: 'Scrap Magnet', max: 60, cost: (l) => 1 + Math.floor(l / 3), desc: (l) => `+10% Scrap per level (now +${l * 10}%)` },
    { id: 'eye',    icon: '🎯', name: 'Deadeye',      max: 20, cost: (l) => 2 + Math.floor(l / 2), desc: (l) => `+1.5% crit chance per level (now +${(l * 1.5).toFixed(1)}%)` },
    { id: 'boots',  icon: '👟', name: 'Light Boots',  max: 20, cost: (l) => 1 + Math.floor(l / 2), desc: (l) => `+3% move speed per level (now +${l * 3}%)` },
    { id: 'magnet', icon: '🧲', name: 'Key Magnet',   max: 16, cost: (l) => 2 + l,                desc: (l) => `Scrap Crate keys drop +25% more often from kills and Elites per level (now +${l * 25}%)` },
    { id: 'medic',  icon: '💉', name: 'Field Medic',  max: 10, cost: (l) => 2 + l,                desc: (l) => `Heal ${l * 10}% of your max health every time you clear a floor (+10% per level)` },
    { id: 'link',   icon: '🏙️', name: 'Tower Link',   max: 50, cost: (l) => 2 + Math.floor(l / 2), desc: (l) => `Your Basement tower bonus is +4% bigger per level (now +${l * 4}%)` },
  ];
  const bsmLv = (b, id) => (b && b.cshop && b.cshop[id]) || 0;
  const bsmTowerMult = (p) => { const b = p && p.bsm, d = (b && b.best) || 0, x = d <= 25 ? 0.02 * d : 0.5 + 0.5 * Math.log10(1 + (d - 25) / 10); return 1 + x * (1 + 0.04 * bsmLv(b, 'link')); };
  const bsmCrit = (g, id) => 0.03 + (id === 'pistol' || id === 'rail' || !id ? 0.01 * gunLv(g).c : 0) + ((id && GUNS[id] && GUNS[id].crit) || 0);   /* the Revolver and the Rail Lance have a crit track */
  /* damage per second to one target with every pellet landing (no close-range bonus, no chain/blast extras), crits averaged */
  const gunDps = (id, g, b) => { const D = gunDef(id, b) || GUNS[id], L = gunLv(g);
    const extra = (D.burn ? 1 + D.burn * (1 + (id === 'flamer' ? 0.06 * L.c : 0)) : 1) * (D.shatter && D.slow ? 1 + D.shatter + (id === 'frost' ? 0.04 * L.c : 0) : 1) * (D.ramp ? (1 + Math.min(D.ramp.max + (id === 'voidray' ? 0.04 * L.c : 0), 3 + D.ramp.max)) / 2 : 1);
    const shots = D.rockets ? D.rockets + (id === 'swarm' ? Math.floor(L.c / 5) : 0) : (D.saws || 1);
    return D.dmg * Math.pow(1.12, L.d) * (D.dmgK || 1) * D.pellets * shots * gunRate(id, g, 1) * (D.rateK || 1) * (1 + Math.min(1, bsmCrit(g, id) + (D.critAdd || 0)) * ((b ? bsmCritMult(b) : 2.5) - 1)) * (b ? bsmDmgBonus(b) : 1) * extra; };
  const bsmCritMult = (b) => 2.5 + 0.1 * ((b.perks && b.perks.critdmg) || 0);
  const bsmSpeed = (b) => BSM.speed * (1 + 0.03 * ((b && b.perks && b.perks.swift) || 0)) * (1 + 0.03 * bsmLv(b, 'boots'));
  const bsmDodgeCd = (b) => BOSS.dodgeCd * (1 - 0.06 * ((b && b.perks && b.perks.quick) || 0));
  const bsmJumps = (b) => 2 + ((b && b.perks && b.perks.springs) || 0);
  const combatLevel = (xp) => skillLevel(xp, COMBAT_MAX);
  const bsmMaxHp = (b) => Math.round((BSM.baseHp + 20 * ((b.perks && b.perks.vitality) || 0) + 5 * (combatLevel(b.xp) - 1)) * (1 + 0.1 * bsmLv(b, 'armor')));
  const bsmDmgBonus = (b) => (1 + 0.02 * (combatLevel(b.xp) - 1)) * (1 + 0.06 * bsmLv(b, 'fire'));
  // ===== Basement Arcade (CoD Zombies loop: kill combos, power-up drops, Pack-a-Punch) =====
  const BSM_COMBO = { ms: 4500, bossMs: 6000, tiers: [[3, 1.25, 'STREAK'], [6, 1.5, 'RAMPAGE'], [12, 2.0, 'MAYHEM'], [25, 2.5, 'UNSTOPPABLE!']] };
  const bsmComboMult = (n) => { let m = 1; for (const [k, v] of BSM_COMBO.tiers) if ((n || 0) >= k) m = v; return m; };
  const bsmComboLabel = (n) => { let l = ''; for (const [k, , s] of BSM_COMBO.tiers) if ((n || 0) >= k) l = s; return l; };
  const BSM_DROPS = {
    instakill: { id: 'instakill', name: 'Insta-Kill',   icon: '💀', color: '#ef4444', ms: 15000, desc: 'One-shot normal enemies, ×3 vs bosses' },
    double:    { id: 'double',    name: 'Double Scrap', icon: '💰', color: '#facc15', ms: 20000, desc: '×2 Scrap and ×2 Combat XP' },
    overdrive: { id: 'overdrive', name: 'Overdrive',    icon: '⚡', color: '#38bdf8', ms: 15000, desc: '+50% fire rate and +25% move speed' },
    nuke:      { id: 'nuke',      name: 'Kaboom!',      icon: '💥', color: '#fb923c', ms: 0,     desc: 'Vaporizes non-boss enemies + bonus Scrap' },
    medkit:    { id: 'medkit',    name: 'Max Health',   icon: '❤️', color: '#4ade80', ms: 4000,  desc: 'Full heal + 4 s shield' },
  };
  const BSM_DROP_IDS = Object.keys(BSM_DROPS);
  const BSM_PAP_MAX = 3;
  const bsmPapBonus = (lv) => ({ dmg: 1 + 0.45 * (lv || 0), rate: 1 + 0.15 * (lv || 0) });
  const bsmPackCost = (d, lv) => Math.round(250 * bsmScrapMult(Math.max(1, d || 1)) * Math.pow(2.2, lv || 0));
  // Bestiary: kill milestones per enemy type: each tier +5% damage against it and +5% Scrap from it
  const BEST_TIERS = [25, 100, 500, 2000, 10000, 50000];
  const bestTier = (n) => { let t = 0; while (t < BEST_TIERS.length && (n || 0) >= BEST_TIERS[t]) t++; return t; };
  const bestReward = (t) => Math.round(80 * Math.pow(4, t));                       // Scrap paid when you reach tier t (1-based)
  // Daily Bounties: three contracts, the same kinds for everyone, sized to your best depth
  const BOUNTY_KINDS = [
    { k: 'kill', n: 120 }, { k: 'kill', n: 250 }, { k: 'elite', n: 2 }, { k: 'hazard', n: 5 },
    { k: 'floors', n: 10 }, { k: 'floors', n: 20 }, { k: 'nohit', n: 3 }, { k: 'scrap', n: 1 }, { k: 'warden', n: 1 },
  ];
  function bountyText(b) {
    if (b.k === 'kill') return b.type && ENEMIES[b.type] ? `Defeat ${b.n} ${ENEMIES[b.type].name}s` : `Defeat ${b.n} enemies`;
    if (b.k === 'elite') return `Defeat ${b.n} golden Elites`;
    if (b.k === 'hazard') return `Clear ${b.n} floors that have a floor hazard (water, ice, sludge, lava, void)`;
    if (b.k === 'floors') return `Clear ${b.n} floors`;
    if (b.k === 'nohit') return `Clear ${b.n} floors without taking a hit`;
    if (b.k === 'scrap') return `Earn ${fmt(b.n)} Scrap`;
    return 'Defeat a Basement boss (every 10th floor)';
  }

  const bountyReward = (best) => Math.round(150 * bsmScrapMult(Math.max(1, best)) );
  const bossHitDamage = (level, pick) => 10 * (1 + level * 0.05) * Math.min(10, PICKAXES[pick || 0].speed);   /* prestige pickaxes don't change boss damage */
  const DAY_MS = 12 * 60000;

  const SUFFIX = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc', 'Ud', 'Dd', 'Td', 'Qad', 'Qid', 'Sxd', 'Spd', 'Ocd', 'Nod', 'Vg', 'Uvg', 'Dvg', 'Tvg', 'Qavg', 'Qivg', 'Sxvg', 'Spvg', 'Ocvg', 'Novg', 'Tg'];
  function fmt(n) {
    if (!isFinite(n)) return '∞';
    if (n < 0) return '-' + fmt(-n);
    if (n < 1000) return n < 100 && n % 1 !== 0 ? n.toFixed(n < 10 ? 2 : 1) : String(Math.floor(n));
    if (n >= Math.pow(1000, SUFFIX.length)) { const e = Math.floor(Math.log10(n)); return (n / Math.pow(10, e)).toFixed(2) + 'e' + e; }   /* past the last suffix: 1.23e129 */
    let i = 0; while (n >= 1000 && i < SUFFIX.length - 1) { n /= 1000; i++; }
    return (n < 10 ? n.toFixed(2) : n < 100 ? n.toFixed(1) : String(Math.floor(n))) + SUFFIX[i];
  }


  // ======================= Cosmetics =======================
  // One catalogue for everything you can wear or put on your tower: COS[id] = { id, slot, name, rarity, col, ... }.
  // Player slots are earned from crates (and a few from levels); tower slots are bought in the Style menu's Tower tab with
  // cash, Shards or Prestige Stars, each unlocking at a point of your climb (floor 1 of the first set up to Ascension 50).
  // A few animated tower pieces and every hand cosmetic only come from crates, and they are rare.
  const COS_RARITY = {
    common: { name: 'Common', col: '#94a3b8' }, rare: { name: 'Rare', col: '#3b82f6' }, epic: { name: 'Epic', col: '#a855f7' },
    legendary: { name: 'Legendary', col: '#f59e0b' }, mythic: { name: 'Mythic', col: '#ff3d7f' },
  };
  const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary', 'mythic'];
  const PLAYER_SLOTS = ['hat', 'face', 'top', 'legs', 'shoes', 'back', 'aura', 'trail', 'hand'];
  const TOWER_SLOTS = ['glass', 'trim', 'floor', 'roof', 'beacon', 'banner', 'sign', 'lights'];
  const SLOT_INFO = {
    hat: ['🎩', 'Hats'], face: ['🕶️', 'Face'], top: ['👕', 'Tops'], legs: ['👖', 'Legs'], shoes: ['👟', 'Shoes'], back: ['🎒', 'Back'], aura: ['💫', 'Auras'], trail: ['✨', 'Trails'], hand: ['🧤', 'Hands'],
    glass: ['🪟', 'Glass'], trim: ['💡', 'Neon trim'], floor: ['🟫', 'Floors'], roof: ['🏛️', 'Rooftops'], beacon: ['🔆', 'Beacons'], banner: ['🚩', 'Banners'], sign: ['🔤', 'Name signs'], lights: ['🔦', 'Searchlights'],
  };
  const SKIN_TONES = ['#f9dcc4', '#f1c27d', '#e0ac69', '#c68642', '#a86b3c', '#8d5524', '#6b3e26', '#4a2b1a'];
  const HAIR_STYLES = ['Buzz', 'Short', 'Spiky', 'Long', 'Bun', 'Mohawk', 'Curly', 'Bald', 'Ponytail', 'Afro', 'Waves', 'Undercut'];
  const HAIR_COLORS = ['#1c1917', '#3f2a1d', '#6b4423', '#a16207', '#e5c07b', '#f5f5f4', '#b91c1c', '#2563eb', '#16a34a', '#db2777',
    '#0ea5e9', '#f97316', '#a3e635', '#e879f9', '#94a3b8', '#fbbf24'];
  // 40 colours, roughly from plain to precious (tower items unlock in this order)
  const COLORS = [
    ['Ash', '#9ca3af'], ['Snow', '#f8fafc'], ['Coal', '#27272a'], ['Sand', '#d6c08a'], ['Brick', '#b45309'], ['Moss', '#4d7c0f'], ['Navy', '#1e3a8a'], ['Clay', '#c2703d'],
    ['Crimson', '#dc2626'], ['Tangerine', '#f97316'], ['Lemon', '#facc15'], ['Lime', '#84cc16'], ['Grass', '#22c55e'], ['Teal', '#14b8a6'], ['Sky', '#38bdf8'], ['Cobalt', '#2563eb'],
    ['Violet', '#7c3aed'], ['Grape', '#9333ea'], ['Pink', '#ec4899'], ['Rose', '#fb7185'], ['Mint', '#6ee7b7'], ['Peach', '#fdba74'], ['Lilac', '#c4b5fd'], ['Aqua', '#22d3ee'],
    ['Cherry', '#be123c'], ['Forest', '#166534'], ['Ocean', '#0e7490'], ['Plum', '#6b21a8'], ['Bronze', '#b87333'], ['Copper', '#d97745'], ['Silver', '#cbd5e1'], ['Steel', '#64748b'],
    ['Jade', '#10b981'], ['Sapphire', '#1d4ed8'], ['Ruby', '#e11d48'], ['Amethyst', '#a855f7'], ['Emerald', '#059669'], ['Pearl', '#f1f5f9'], ['Gold', '#fbbf24'], ['Platinum', '#e2e8f0'],
  ];
  const COS = {};
  const cosAdd = (id, o) => { COS[id] = { id, ...o }; };
  // ---- player: tops ----
  COLORS.slice(0, 24).forEach(([n, c], i) => cosAdd('top_tee_' + i, { slot: 'top', style: 'tee', name: n + ' Tee', col: c, rarity: i < 16 ? 'common' : 'rare' }));
  COLORS.slice(0, 12).forEach(([n, c], i) => cosAdd('top_tank_' + i, { slot: 'top', style: 'tank', name: n + ' Tank Top', col: c, rarity: 'common' }));
  COLORS.slice(8, 20).forEach(([n, c], i) => cosAdd('top_long_' + i, { slot: 'top', style: 'long', name: n + ' Long Sleeve', col: c, rarity: 'rare' }));
  COLORS.slice(4, 20).forEach(([n, c], i) => cosAdd('top_hoodie_' + i, { slot: 'top', style: 'hoodie', name: n + ' Hoodie', col: c, rarity: i < 10 ? 'rare' : 'epic' }));
  [[0, 8], [6, 1], [2, 38], [16, 30], [25, 1], [27, 38], [33, 1], [24, 2], [12, 1], [28, 2]].forEach(([a, b], i) => cosAdd('top_jacket_' + i, { slot: 'top', style: 'jacket', name: COLORS[a][0] + ' Jacket', col: COLORS[a][1], col2: COLORS[b][1], rarity: 'epic' }));
  [[2, 1, 'Midnight'], [1, 2, 'Ivory'], [6, 1, 'Admiral'], [27, 38, 'Velvet'], [38, 2, 'Golden'], [24, 1, 'Scarlet']].forEach(([a, b, n], i) => cosAdd('top_suit_' + i, { slot: 'top', style: 'suit', name: n + ' Suit', col: COLORS[a][1], col2: COLORS[b][1], rarity: 'legendary' }));
  [[8, 1], [6, 1], [12, 2], [17, 10], [2, 9], [14, 1], [18, 1], [3, 4], [16, 23], [0, 2]].forEach(([a, b], i) => cosAdd('top_stripe_' + i, { slot: 'top', style: 'tee', pattern: 'stripes', name: COLORS[a][0] + '-' + COLORS[b][0] + ' Stripes', col: COLORS[a][1], col2: COLORS[b][1], rarity: 'rare' }));
  [['galaxy', 'Galaxy Hoodie', '#312e81', '#c084fc'], ['lava', 'Lava Jacket', '#7f1d1d', '#fb923c'], ['aurora', 'Aurora Tee', '#0f766e', '#a78bfa']].forEach(([k, n, c, c2]) => cosAdd('top_' + k, { slot: 'top', style: k === 'lava' ? 'jacket' : k === 'galaxy' ? 'hoodie' : 'tee', pattern: 'glow', name: n, col: c, col2: c2, rarity: 'mythic' }));
  // ---- legs / shoes ----
  [['Blue Jeans', '#2b4c7e'], ['Dark Jeans', '#1e293b'], ['Black Jeans', '#18181b'], ['Light Jeans', '#7aa2d6'], ['Khakis', '#c8b38a'], ['Grey Slacks', '#6b7280']].forEach(([n, c], i) => cosAdd('legs_jeans_' + i, { slot: 'legs', style: 'pants', name: n, col: c, rarity: 'common' }));
  COLORS.slice(0, 12).forEach(([n, c], i) => cosAdd('legs_shorts_' + i, { slot: 'legs', style: 'shorts', name: n + ' Shorts', col: c, rarity: 'common' }));
  COLORS.slice(8, 20).forEach(([n, c], i) => cosAdd('legs_jog_' + i, { slot: 'legs', style: 'joggers', name: n + ' Joggers', col: c, rarity: i < 6 ? 'rare' : 'epic' }));
  [['Gold Trousers', '#fbbf24', 'legendary'], ['Starlight Pants', '#1e1b4b', 'mythic']].forEach(([n, c, r], i) => cosAdd('legs_fancy_' + i, { slot: 'legs', style: 'pants', name: n, col: c, rarity: r, glow: r === 'mythic' }));
  COLORS.slice(0, 16).forEach(([n, c], i) => cosAdd('shoes_snk_' + i, { slot: 'shoes', style: 'sneakers', name: n + ' Sneakers', col: c, rarity: i < 10 ? 'common' : 'rare' }));
  [['Work Boots', '#78350f'], ['Black Boots', '#1c1917'], ['Snow Boots', '#e2e8f0'], ['Cowboy Boots', '#92400e']].forEach(([n, c], i) => cosAdd('shoes_boot_' + i, { slot: 'shoes', style: 'boots', name: n, col: c, rarity: 'epic' }));
  [['Golden Kicks', '#fbbf24', 'legendary'], ['Rocket Shoes', '#ef4444', 'mythic']].forEach(([n, c, r], i) => cosAdd('shoes_fancy_' + i, { slot: 'shoes', style: i ? 'rocket' : 'sneakers', name: n, col: c, rarity: r }));
  // ---- hats (the 9 classics keep their models) ----
  [['hardhat', 'Hard Hat', 'common'], ['cowboy', 'Cowboy Hat', 'common'], ['party', 'Party Hat', 'common'], ['cone', 'Traffic Cone', 'common'], ['tophat', 'Top Hat', 'rare'], ['wizard', 'Wizard Hat', 'rare'], ['horns', 'Devil Horns', 'rare'], ['crown', 'Crown', 'legendary'], ['halo', 'Halo', 'legendary']]
    .forEach(([k, n, r]) => cosAdd('hat_' + k, { slot: 'hat', kind: k, name: n, rarity: r }));
  COLORS.slice(0, 12).forEach(([n, c], i) => cosAdd('hat_cap_' + i, { slot: 'hat', kind: 'cap', name: n + ' Cap', col: c, rarity: 'common' }));
  COLORS.slice(8, 18).forEach(([n, c], i) => cosAdd('hat_beanie_' + i, { slot: 'hat', kind: 'beanie', name: n + ' Beanie', col: c, rarity: 'common' }));
  COLORS.slice(8, 14).forEach(([n, c], i) => cosAdd('hat_bandana_' + i, { slot: 'hat', kind: 'bandana', name: n + ' Bandana', col: c, rarity: 'rare' }));
  COLORS.slice(14, 20).forEach(([n, c], i) => cosAdd('hat_phones_' + i, { slot: 'hat', kind: 'phones', name: n + ' Headphones', col: c, rarity: 'rare' }));
  [['viking', 'Viking Helmet', 'epic'], ['chef', 'Chef Hat', 'rare'], ['pirate', 'Pirate Hat', 'epic'], ['flower', 'Flower Crown', 'epic'], ['antenna', 'Bug Antennae', 'rare'], ['propeller', 'Propeller Cap', 'epic'], ['astro', 'Space Helmet', 'legendary'], ['santa', 'Winter Hat', 'rare'], ['bunny', 'Bunny Ears', 'epic'], ['saturn', 'Ringed Planet', 'mythic'], ['flame', 'Living Flame', 'mythic']]
    .forEach(([k, n, r]) => cosAdd('hat_' + k, { slot: 'hat', kind: k, name: n, rarity: r }));
  // ---- face ----
  COLORS.slice(0, 6).forEach(([n, c], i) => cosAdd('face_shades_' + i, { slot: 'face', kind: 'shades', name: n + ' Sunglasses', col: c, rarity: 'common' }));
  [['glasses', 'Round Glasses', 'common', '#1f2937'], ['monocle', 'Monocle', 'epic', '#fbbf24'], ['eyepatch', 'Eye Patch', 'rare', '#111827'], ['stache', 'Mustache', 'rare', '#3f2a1d'], ['beard', 'Full Beard', 'rare', '#3f2a1d'], ['grayb', 'Grey Beard', 'epic', '#d4d4d8'], ['mask', 'Face Mask', 'common', '#e2e8f0'], ['ninja', 'Ninja Mask', 'epic', '#111827'], ['clown', 'Clown Nose', 'rare', '#ef4444'], ['gold3d', '3D Glasses', 'rare', '#ef4444']]
    .forEach(([k, n, r, c]) => cosAdd('face_' + k, { slot: 'face', kind: k, name: n, col: c, rarity: r }));
  COLORS.slice(12, 20).forEach(([n, c], i) => cosAdd('face_visor_' + i, { slot: 'face', kind: 'visor', name: n + ' Neon Visor', col: c, rarity: i < 4 ? 'epic' : 'legendary' }));
  cosAdd('face_cyber', { slot: 'face', kind: 'visor', name: 'Cyber Eyes', col: '#ff3d7f', rarity: 'mythic', anim: 'rainbow' });
  // ---- back ----
  COLORS.slice(8, 20).forEach(([n, c], i) => cosAdd('back_cape_' + i, { slot: 'back', kind: 'cape', name: n + ' Cape', col: c, rarity: i < 6 ? 'rare' : 'epic' }));
  COLORS.slice(0, 8).forEach(([n, c], i) => cosAdd('back_pack_' + i, { slot: 'back', kind: 'pack', name: n + ' Backpack', col: c, rarity: 'common' }));
  [['angel', 'Angel Wings', '#f8fafc', 'legendary'], ['bat', 'Bat Wings', '#27272a', 'epic'], ['fairy', 'Fairy Wings', '#f9a8d4', 'epic'], ['dragon', 'Dragon Wings', '#b91c1c', 'legendary'], ['gold', 'Golden Wings', '#fbbf24', 'mythic'], ['crystal', 'Crystal Wings', '#67e8f9', 'mythic']]
    .forEach(([k, n, c, r]) => cosAdd('back_wings_' + k, { slot: 'back', kind: 'wings', name: n, col: c, rarity: r }));
  [['jet', 'Jetpack', '#94a3b8', 'legendary'], ['sword', 'Greatsword', '#cbd5e1', 'epic'], ['guitar', 'Guitar', '#b45309', 'rare'], ['tank', 'Oxygen Tank', '#22d3ee', 'rare']]
    .forEach(([k, n, c, r]) => cosAdd('back_' + k, { slot: 'back', kind: k, name: n, col: c, rarity: r }));
  // ---- auras / trails ----
  COLORS.slice(8, 20).forEach(([n, c], i) => cosAdd('aura_' + i, { slot: 'aura', name: n + ' Aura', col: c, rarity: i < 6 ? 'epic' : 'legendary' }));
  [['rainbow', 'Rainbow Aura'], ['void', 'Void Aura'], ['inferno', 'Inferno Aura']].forEach(([k, n]) => cosAdd('aura_' + k, { slot: 'aura', name: n, col: k === 'void' ? '#7c3aed' : k === 'inferno' ? '#f97316' : '#ff3d7f', anim: k === 'rainbow' ? 'rainbow' : 'pulse', rarity: 'mythic' }));
  [['sparkle', 'Sparkles', '#ffffff', 'common'], ['frost', 'Frost', '#9be7ff', 'common'], ['flame', 'Flames', '#ff7a18', 'rare'], ['coins', 'Coin Shower', '#ffd23f', 'rare'], ['rainbow', 'Rainbow', 'rainbow', 'legendary'], ['void', 'Void', '#8b5cf6', 'legendary']]
    .forEach(([k, n, c, r]) => cosAdd('trail_' + k, { slot: 'trail', name: n, col: c, rarity: r }));
  COLORS.slice(8, 22).forEach(([n, c], i) => cosAdd('trail_c' + i, { slot: 'trail', name: n + ' Dust', col: c, rarity: i < 8 ? 'common' : 'rare' }));
  // ---- hands (crate-only, the rarest player items) ----
  COLORS.slice(0, 12).forEach(([n, c], i) => cosAdd('hand_glove_' + i, { slot: 'hand', kind: 'glove', name: n + ' Gloves', col: c, rarity: i < 6 ? 'rare' : 'epic' }));
  [['fingerless', 'Fingerless Gloves', '#27272a', 'epic'], ['leather', 'Leather Gloves', '#78350f', 'epic'], ['iron', 'Iron Gauntlet', '#94a3b8', 'legendary', 0.9], ['goldg', 'Gold Gauntlet', '#fbbf24', 'legendary', 0.95],
    ['ring', 'Gold Ring', '#fbbf24', 'legendary'], ['watch', 'Smart Watch', '#22d3ee', 'legendary'], ['diamond', 'Diamond Hand', '#a5f3fc', 'mythic', 0.3], ['crystal', 'Crystal Hand', '#c084fc', 'mythic', 0.2],
    ['void', 'Void Hand', '#4c1d95', 'mythic'], ['lava', 'Lava Hand', '#f97316', 'mythic'], ['robot', 'Robot Hand', '#64748b', 'mythic', 0.85], ['ghost', 'Ghost Hand', '#e0f2fe', 'mythic']]
    .forEach(([k, n, c, r, metal]) => cosAdd('hand_' + k, { slot: 'hand', kind: k, name: n, col: c, rarity: r, metal: metal || 0 }));
  // ---- 🏙️ tower pieces v2 (2026-11-18): every piece has its own look (a pattern / shape AND a palette), granted for free
  // at 🏅 milestones. Ids t2_<slot>_<i>; ordered plain -> fancy, so the climb unlocks them in that order. Old tw_* ids are
  // migrated once by the server (tcosV2). ----
  const TPAL = [
    ['Sunset', ['#f97316', '#ec4899', '#7c3aed']], ['Ocean', ['#0e7490', '#22d3ee', '#e0f2fe']], ['Forest', ['#14532d', '#22c55e', '#bef264']],
    ['Ember', ['#7f1d1d', '#ef4444', '#fbbf24']], ['Glacier', ['#1e3a8a', '#60a5fa', '#f0f9ff']], ['Candy', ['#f472b6', '#fde68a', '#a5f3fc']],
    ['Royal', ['#312e81', '#7c3aed', '#fbbf24']], ['Neon', ['#22d3ee', '#a3e635', '#f0abfc']], ['Desert', ['#92400e', '#d6c08a', '#fef3c7']],
    ['Toxic', ['#365314', '#84cc16', '#facc15']], ['Midnight', ['#020617', '#1e3a8a', '#38bdf8']], ['Sakura', ['#be185d', '#f472b6', '#fff1f2']],
    ['Gold Rush', ['#78350f', '#f59e0b', '#fef08a']], ['Lagoon', ['#065f46', '#14b8a6', '#a7f3d0']], ['Volcano', ['#1c1917', '#dc2626', '#f97316']],
    ['Aurora', ['#0f766e', '#22d3ee', '#a78bfa']], ['Mono', ['#18181b', '#71717a', '#f4f4f5']], ['Cyber', ['#0f172a', '#e879f9', '#22d3ee']],
  ];
  const TIER_RAR = ['common', 'rare', 'epic', 'legendary'];
  /* styles: [key, name, tier, extra]; every style is crossed with a window of palettes */
  const towerSet = (slot, styles, pals, mk) => {
    const items = []; for (const [st, sn, tier, ex] of styles) for (const [pn, pal] of pals) items.push({ ...mk(st, sn, pn, pal, ex), rarity: TIER_RAR[tier], tier });
    items.sort((a, b) => a.tier - b.tier); items.forEach((o, i) => cosAdd(`t2_${slot}_${i}`, { slot, ...o, shop: true, k: i, n: items.length }));
  };
  const palWin = (a, n) => Array.from({ length: n }, (_, i) => TPAL[(a + i) % TPAL.length]);
  /* glass / neon trim / floors: per-floor patterns (solid, fade up the tower, stripes, 5-floor bands) and animated ones */
  towerSet('glass', [['solid', 'Tinted', 0], ['fade', 'Fade', 1], ['stripes', 'Striped', 1], ['bands', 'Banded', 2], ['wave', 'Tidal', 3, 'wave']], palWin(0, 12),
    (st, sn, pn, pal, anim) => ({ name: `${pn} ${sn} Glass`, pat: st, pal, col: pal[1], col2: pal[2], anim }));
  towerSet('trim', [['solid', 'Neon', 0], ['fade', 'Fade Neon', 1], ['bands', 'Band Neon', 2], ['chase', 'Chaser', 3, 'chase'], ['twinkle', 'Twinkle', 3, 'twinkle']], palWin(6, 12),
    (st, sn, pn, pal, anim) => ({ name: `${pn} ${sn}`, pat: st, pal, col: pal[1], col2: pal[2], anim, ei: st === 'solid' ? 1.6 : 2.4 }));
  towerSet('floor', [['solid', 'Tiles', 0], ['stripes', 'Striped Tiles', 1], ['fade', 'Fade Tiles', 1], ['bands', 'Banded Tiles', 2], ['polished', 'Marble', 2]], palWin(3, 12),
    (st, sn, pn, pal) => ({ name: `${pn} ${sn}`, pat: st === 'polished' ? 'fade' : st, pal, col: pal[1], col2: pal[2], shine: st === 'polished' }));
  /* rooftops: 20 shapes (10 classic + 10 new) in Steel / Bronze / Gold, with a palette accent on the glowing bits */
  const ROOFS = ['Spire', 'Dome', 'Antenna Mast', 'Helipad', 'Pyramid', 'Satellite Dish', 'Roof Garden', 'Clock Tower', 'Wind Turbine', 'Obelisk'];
  const ROOFS2 = ['Crown', 'Lighthouse', 'Pagoda', 'Rocket', 'Castle', 'Ferris Wheel', 'Globe', 'Water Tower', 'Giant Gem', 'Flagpole'];
  { const roofs = []; const metals = [['Steel', '#94a3b8', 0], ['Bronze', '#b87333', 1], ['Golden', '#fbbf24', 2]];
    for (const [m, c, tier] of metals) { ROOFS.forEach((n, i) => roofs.push({ name: `${m} ${n}`, kind: i, col: c, col2: TPAL[(i * 5) % TPAL.length][1][2], tier }));
      ROOFS2.forEach((n, i) => roofs.push({ name: `${m} ${n}`, kind: 12 + i, col: c, col2: TPAL[(i * 7 + 3) % TPAL.length][1][1], tier: tier + 1 })); }
    roofs.sort((a, b) => a.tier - b.tier || a.kind - b.kind); roofs.forEach((o, i) => cosAdd(`t2_roof_${i}`, { slot: 'roof', ...o, rarity: TIER_RAR[o.tier], shop: true, k: i, n: roofs.length })); }
  /* beacons: shapes x palettes */
  towerSet('beacon', [['orb', 'Orb', 0], ['cube', 'Cube', 0], ['diamond', 'Diamond', 1], ['crystal', 'Crystal', 1], ['halo', 'Halo', 2], ['twin', 'Twin Orbs', 2], ['flame', 'Flame', 3], ['skybeam', 'Sky Beam', 3]], palWin(0, 6),
    (st, sn, pn, pal) => ({ name: `${pn} ${sn} Beacon`, kind: st, pal, col: pal[1], col2: pal[2], size: 1.3 }));
  /* banners: patterns x palettes */
  towerSet('banner', [['edge', 'Banners', 0], ['split', 'Split Banners', 1], ['stripes', 'Striped Banners', 1], ['emblem', 'Emblem Banners', 2], ['royal', 'Royal Banners', 3]], palWin(8, 10),
    (st, sn, pn, pal) => ({ name: `${pn} ${sn}`, pat: st, pal, col: pal[1], col2: st === 'royal' ? '#fbbf24' : pal[2], col3: pal[0] }));
  /* name signs: an icon + a coloured plate */
  towerSet('sign', [['', 'Sign', 0], ['⚡', 'Volt Sign', 1], ['🔥', 'Blaze Sign', 1], ['💎', 'Gem Sign', 2], ['👑', 'Crown Sign', 2], ['🌟', 'Star Sign', 3]], palWin(2, 9),
    (icon, sn, pn, pal) => ({ name: `${pn} ${sn}`, icon, pal, col: pal[2], col2: pal[0], bg: pal[0] }));
  /* 🔦 searchlights from the roof corners */
  towerSet('lights', [['up', 'Spotlights', 0], ['sweep', 'Sweepers', 1], ['cross', 'Crossbeams', 2], ['spin', 'Lighthouse Beams', 2], ['party', 'Party Lights', 3]], palWin(10, 8),
    (st, sn, pn, pal) => ({ name: `${pn} ${sn}`, kind: st, pal, col: pal[1], col2: pal[2] }));
  // ---- tower exclusives: only from crates, animated ----
  [['glass', 'prism', 'Prism Glass', '#ff3d7f', 'rainbow'], ['glass', 'galaxy', 'Galaxy Glass', '#4c1d95', 'galaxy'], ['glass', 'molten', 'Molten Glass', '#f97316', 'pulse'],
   ['trim', 'rainbow', 'Rainbow Neon', '#ff3d7f', 'rainbow'], ['trim', 'plasma', 'Plasma Neon', '#22d3ee', 'pulse'], ['trim', 'star', 'Starlight Neon', '#fef08a', 'pulse'],
   ['floor', 'gold', 'Gold Leaf Floors', '#fbbf24', null], ['floor', 'void', 'Void Floors', '#1e1b4b', 'pulse'],
   ['roof', 'holo', 'Holo Crown', '#22d3ee', 'rainbow'], ['roof', 'hole', 'Black Hole', '#7c3aed', 'galaxy'],
   ['beacon', 'nova', 'Supernova Beacon', '#ffffff', 'rainbow'], ['banner', 'aurora', 'Aurora Banners', '#14b8a6', 'rainbow'], ['sign', 'prism', 'Prismatic Sign', '#ff3d7f', 'rainbow'],
   ['lights', 'aurora', 'Aurora Beams', '#22d3ee', 'rainbow']]
    .forEach(([slot, k, n, c, anim]) => cosAdd(`twx_${slot}_${k}`, { slot, name: n, col: c, col2: '#ffffff', anim, rarity: 'mythic', exclusive: true, kind: slot === 'roof' ? (k === 'holo' ? 10 : 11) : slot === 'lights' ? 'party' : undefined, size: 2.6, op: 0.4, ei: 3, pat: 1 }));
  // ---- more player items (crates) ----
  COLORS.slice(20, 40).forEach(([n, c], i) => cosAdd('hat_cap2_' + i, { slot: 'hat', kind: 'cap', name: n + ' Cap', col: c, rarity: i < 10 ? 'rare' : 'epic' }));
  COLORS.slice(20, 32).forEach(([n, c], i) => cosAdd('top_glowtee_' + i, { slot: 'top', style: 'tee', pattern: 'glow', name: n + ' Glow Tee', col: '#111827', col2: c, rarity: i < 6 ? 'epic' : 'legendary' }));
  COLORS.slice(20, 32).forEach(([n, c], i) => cosAdd('top_hood2_' + i, { slot: 'top', style: 'hoodie', pattern: 'stripes', name: n + ' Striped Hoodie', col: c, col2: '#f8fafc', rarity: 'epic' }));
  COLORS.slice(20, 30).forEach(([n, c], i) => cosAdd('back_cape2_' + i, { slot: 'back', kind: 'cape', name: n + ' Royal Cape', col: c, rarity: 'legendary' }));
  COLORS.slice(20, 30).forEach(([n, c], i) => cosAdd('aura2_' + i, { slot: 'aura', name: n + ' Halo Aura', col: c, rarity: 'legendary' }));
  COLORS.slice(22, 34).forEach(([n, c], i) => cosAdd('trail_c2_' + i, { slot: 'trail', name: n + ' Comet', col: c, rarity: i < 6 ? 'rare' : 'epic' }));
  COLORS.slice(20, 32).forEach(([n, c], i) => cosAdd('shoes_snk2_' + i, { slot: 'shoes', style: 'sneakers', name: n + ' High-tops', col: c, rarity: i < 6 ? 'rare' : 'epic' }));
  COLORS.slice(20, 30).forEach(([n, c], i) => cosAdd('legs_jog2_' + i, { slot: 'legs', style: 'joggers', name: n + ' Track Pants', col: c, rarity: 'rare' }));
  // ---- 🧵 player upgrade (2026-11-13): gear that the upgraded body can show off ----
  // hats
  [['samurai', 'Samurai Kabuto', 'legendary', '#7f1d1d', '#fbbf24'], ['tricorn', 'Tricorn Hat', 'epic', '#1e293b', '#fbbf24'], ['jester', 'Jester Hat', 'epic', '#7c3aed', '#fde047'],
   ['catears', 'Cat Ears', 'rare', '#f59e0b', '#fbcfe8'], ['foxears', 'Fox Ears', 'epic', '#ea580c', '#fef3c7'], ['mushroom', 'Mushroom Cap', 'epic', '#dc2626', '#fef3c7'],
   ['headset', 'Gaming Headset', 'rare', '#22d3ee', '#1f2937'], ['pumpkin', 'Pumpkin Head', 'legendary', '#f97316', '#4d7c0f'], ['sombrero', 'Sombrero', 'rare', '#d6c08a', '#b91c1c'],
   ['laurel', 'Laurel Wreath', 'legendary', '#fbbf24', '#4d7c0f']]
    .forEach(([k, n, r, c, c2]) => cosAdd('hat2_' + k, { slot: 'hat', kind: k, name: n, col: c, col2: c2, rarity: r }));
  // faces
  [['goggles', 'Steampunk Goggles', 'epic', '#b87333'], ['cybermask', 'Cyber Mask', 'legendary', '#22d3ee'], ['scarf', 'Face Scarf', 'rare', '#ef4444'],
   ['warpaint', 'War Paint', 'rare', '#dc2626'], ['lasereye', 'Laser Eye', 'legendary', '#ef4444'], ['gasmask', 'Gas Mask', 'epic', '#4d7c0f'],
   ['vr', 'VR Headset', 'epic', '#111827'], ['blush', 'Blush & Sparkle', 'common', '#fb7185']]
    .forEach(([k, n, r, c]) => cosAdd('face2_' + k, { slot: 'face', kind: k, name: n, col: c, rarity: r }));
  // tops
  [['armour', 'Steel Armour', '#94a3b8', 'legendary'], ['armour_gold', 'Gilded Armour', '#fbbf24', 'mythic'], ['armour_obsidian', 'Obsidian Armour', '#1f2937', 'legendary']]
    .forEach(([k, n, c, r]) => cosAdd('top2_' + k, { slot: 'top', style: 'armour', name: n, col: c, col2: '#e2e8f0', rarity: r }));
  [['vest', 'Tactical Vest', '#166534'], ['vest2', 'Desert Vest', '#a16207'], ['vest3', 'Urban Vest', '#334155']]
    .forEach(([k, n, c], i) => cosAdd('top2_' + k, { slot: 'top', style: 'vest', name: n, col: c, col2: '#111827', rarity: i ? 'rare' : 'epic' }));
  [['robe', 'Arcane Robe', '#4c1d95', '#c084fc', 'mythic'], ['robe2', 'Monk Robe', '#b45309', '#fde68a', 'legendary'], ['robe3', 'Moon Robe', '#1e1b4b', '#a5f3fc', 'legendary']]
    .forEach(([k, n, c, c2, r]) => cosAdd('top2_' + k, { slot: 'top', style: 'robe', name: n, col: c, col2: c2, rarity: r }));
  [['poncho', 'Fiesta Poncho', '#dc2626', '#fbbf24', 'epic'], ['poncho2', 'Rain Poncho', '#0e7490', '#a5f3fc', 'rare'], ['poncho3', 'Void Poncho', '#1e1b4b', '#7c3aed', 'legendary']]
    .forEach(([k, n, c, c2, r]) => cosAdd('top2_' + k, { slot: 'top', style: 'poncho', name: n, col: c, col2: c2, rarity: r }));
  [['jersey', 'Racing Jersey', '#dc2626', '#f8fafc', 'rare'], ['jersey2', 'Home Jersey', '#2563eb', '#f8fafc', 'rare'], ['jersey3', 'Away Jersey', '#facc15', '#111827', 'rare'], ['jersey4', 'Neon Jersey', '#111827', '#22d3ee', 'epic']]
    .forEach(([k, n, c, c2, r]) => cosAdd('top2_' + k, { slot: 'top', style: 'jersey', name: n, col: c, col2: c2, rarity: r }));
  [['kimono', 'Silk Kimono', '#be123c', '#fde68a', 'legendary'], ['kimono2', 'Sakura Kimono', '#f9a8d4', '#7c3aed', 'epic'], ['kimono3', 'Night Kimono', '#1e1b4b', '#e2e8f0', 'legendary']]
    .forEach(([k, n, c, c2, r]) => cosAdd('top2_' + k, { slot: 'top', style: 'kimono', name: n, col: c, col2: c2, rarity: r }));
  // legs / shoes
  [['greaves', 'Steel Greaves', '#94a3b8', 'legendary'], ['greaves_gold', 'Gilded Greaves', '#fbbf24', 'mythic'], ['greaves_obsidian', 'Obsidian Greaves', '#1f2937', 'legendary']]
    .forEach(([k, n, c, r]) => cosAdd('legs2_' + k, { slot: 'legs', style: 'greaves', name: n, col: c, rarity: r }));
  [['cargo', 'Cargo Pants', '#4d7c0f'], ['cargo2', 'Black Cargo', '#18181b'], ['cargo3', 'Sand Cargo', '#c8b38a'], ['cargo4', 'Navy Cargo', '#1e3a8a']]
    .forEach(([k, n, c], i) => cosAdd('legs2_' + k, { slot: 'legs', style: 'cargo', name: n, col: c, rarity: i ? 'rare' : 'common' }));
  [['kilt', 'Highland Kilt', '#166534', '#dc2626', 'epic'], ['kilt2', 'Royal Kilt', '#7c3aed', '#fbbf24', 'legendary'], ['kilt3', 'Plaid Kilt', '#b91c1c', '#111827', 'rare']]
    .forEach(([k, n, c, c2, r]) => cosAdd('legs2_' + k, { slot: 'legs', style: 'kilt', name: n, col: c, col2: c2, rarity: r }));
  [['plated', 'Plated Boots', '#94a3b8', 'legendary'], ['plated_gold', 'Gilded Sabatons', '#fbbf24', 'mythic'], ['plated_obsidian', 'Obsidian Boots', '#1f2937', 'legendary']]
    .forEach(([k, n, c, r]) => cosAdd('shoes2_' + k, { slot: 'shoes', style: 'plated', name: n, col: c, rarity: r }));
  [['lightup', 'Light-up Sneakers', '#22d3ee'], ['lightup2', 'Neon Kicks', '#f43f5e'], ['lightup3', 'Lime Lights', '#84cc16'], ['lightup4', 'Violet Lights', '#a855f7']]
    .forEach(([k, n, c], i) => cosAdd('shoes2_' + k, { slot: 'shoes', style: 'lightup', name: n, col: c, rarity: i < 2 ? 'rare' : 'epic' }));
  [['winged', 'Winged Sandals', '#f8fafc', '#fbbf24', 'legendary'], ['winged2', 'Hermes Boots', '#38bdf8', '#fde68a', 'mythic']]
    .forEach(([k, n, c, c2, r]) => cosAdd('shoes2_' + k, { slot: 'shoes', style: 'winged', name: n, col: c, col2: c2, rarity: r }));
  // backs
  [['shield', 'Round Shield', '#94a3b8', '#dc2626', 'epic'], ['shield_gold', 'Aegis Shield', '#fbbf24', '#1e3a8a', 'legendary']]
    .forEach(([k, n, c, c2, r]) => cosAdd('back2_' + k, { slot: 'back', kind: 'shield', name: n, col: c, col2: c2, rarity: r }));
  cosAdd('back2_quiver', { slot: 'back', kind: 'quiver', name: 'Ranger Quiver', col: '#78350f', col2: '#e2e8f0', rarity: 'rare' });
  cosAdd('back2_parasol', { slot: 'back', kind: 'parasol', name: 'Silk Parasol', col: '#ec4899', col2: '#fde68a', rarity: 'legendary' });
  cosAdd('back2_hover', { slot: 'back', kind: 'hoverboard', name: 'Hoverboard', col: '#22d3ee', col2: '#7c3aed', rarity: 'epic' });
  cosAdd('back2_banner', { slot: 'back', kind: 'banner', name: 'Guild Banner', col: '#dc2626', col2: '#fbbf24', rarity: 'epic' });
  [['butterfly', 'Butterfly Wings', '#f9a8d4', '#a855f7', 'legendary'], ['moth', 'Moth Wings', '#d6c08a', '#78350f', 'epic']]
    .forEach(([k, n, c, c2, r]) => cosAdd('back2_' + k, { slot: 'back', kind: 'butterfly', name: n, col: c, col2: c2, rarity: r }));
  // auras (kind: orbit / pillar / bloom)
  [['orbit_gold', 'Orbiting Gold', '#fbbf24', 'orbit', 'legendary'], ['orbit_ice', 'Frost Shards', '#a5f3fc', 'orbit', 'epic'], ['orbit_fire', 'Ember Sparks', '#f97316', 'orbit', 'epic'], ['orbit_void', 'Void Orbs', '#7c3aed', 'orbit', 'mythic']]
    .forEach(([k, n, c, kind, r]) => cosAdd('aura3_' + k, { slot: 'aura', kind, name: n, col: c, rarity: r }));
  [['pillar_light', 'Radiant Pillar', '#fef08a', 'pillar', 'legendary'], ['pillar_shadow', 'Shadow Column', '#4c1d95', 'pillar', 'epic'], ['pillar_prism', 'Prism Pillar', 'rainbow', 'pillar', 'mythic']]
    .forEach(([k, n, c, kind, r]) => cosAdd('aura3_' + k, { slot: 'aura', kind, name: n, col: c, rarity: r, anim: c === 'rainbow' ? 'rainbow' : undefined }));
  [['bloom_petals', 'Petal Bloom', '#f472b6', 'bloom', 'epic'], ['bloom_stars', 'Star Bloom', '#fde047', 'bloom', 'legendary'], ['bloom_toxic', 'Toxic Bloom', '#84cc16', 'bloom', 'epic']]
    .forEach(([k, n, c, kind, r]) => cosAdd('aura3_' + k, { slot: 'aura', kind, name: n, col: c, rarity: r }));
  // trails (anim: rise / fall / confetti)
  [['bubbles', 'Bubbles', '#a5f3fc', 'rise', 'common'], ['embers', 'Embers', '#f97316', 'rise', 'rare'], ['stardust', 'Stardust', '#c084fc', 'rise', 'epic'],
   ['leaves', 'Autumn Leaves', '#84cc16', 'fall', 'common'], ['snow', 'Snowfall', '#f8fafc', 'fall', 'rare'],
   ['confetti', 'Confetti', 'rainbow', 'confetti', 'legendary'], ['candy', 'Candy Confetti', '#f472b6', 'confetti', 'epic']]
    .forEach(([k, n, c, anim, r]) => cosAdd('trail2_' + k, { slot: 'trail', name: n, col: c, rarity: r, anim }));
  // hands (crate-only, the rarest player items)
  [['claw', 'Steel Claw', '#cbd5e1', 'epic', 0.9], ['dragon', 'Dragon Claw', '#ef4444', 'legendary', 0.5], ['power', 'Power Fist', '#fbbf24', 'legendary', 0.9]]
    .forEach(([k, n, c, r, metal]) => cosAdd('hand2_' + k, { slot: 'hand', kind: k, name: n, col: c, rarity: r, metal }));
  [['mitten', 'Red Mittens', '#ef4444'], ['mitten2', 'Blue Mittens', '#3b82f6'], ['mitten3', 'Green Mittens', '#22c55e']]
    .forEach(([k, n, c]) => cosAdd('hand2_' + k, { slot: 'hand', kind: 'mitten', name: n, col: c, rarity: 'rare' }));
  [['boxing', 'Boxing Gloves', '#dc2626'], ['boxing2', 'Blue Boxing Gloves', '#2563eb']]
    .forEach(([k, n, c]) => cosAdd('hand2_' + k, { slot: 'hand', kind: 'boxing', name: n, col: c, rarity: 'epic' }));
  [['wrist', 'Neon Wristband', '#22d3ee'], ['wrist2', 'Golden Cuff', '#fbbf24', 0.8]]
    .forEach(([k, n, c, metal]) => cosAdd('hand2_' + k, { slot: 'hand', kind: 'wrist', name: n, col: c, rarity: metal ? 'legendary' : 'rare', metal: metal || 0 }));

  // ---- more tower exclusives (crates) ----
  [['glass', 'ember', 'Ember Glass', '#ef4444', 'pulse'], ['glass', 'ice', 'Frozen Glass', '#a5f3fc', 'pulse'], ['trim', 'toxic', 'Toxic Neon', '#84cc16', 'pulse'], ['trim', 'aurora', 'Aurora Neon', '#14b8a6', 'rainbow'],
   ['floor', 'lava', 'Lava Floors', '#f97316', 'pulse'], ['floor', 'starfield', 'Starfield Floors', '#312e81', 'galaxy'], ['beacon', 'void', 'Void Beacon', '#7c3aed', 'galaxy'], ['banner', 'flame', 'Flame Banners', '#f97316', 'pulse'], ['sign', 'gold', 'Gilded Sign', '#fbbf24', 'pulse']]
    .forEach(([slot, k, n, c, anim]) => cosAdd(`twx_${slot}_${k}`, { slot, name: n, col: c, col2: '#ffffff', anim, rarity: 'mythic', exclusive: true, size: 2.6, op: 0.4, ei: 3, pat: 1 }));
  // ---- 🏅 milestone rewards: never in crates, unlocked for free when you reach the milestone (index into MILESTONES) ----
  [['hat', 'hat_ms_builder', "Foreman's Cap", 'cap', '#facc15', 8, 'rare'], ['top', 'top_ms_miner', "Miner's Hoodie", 'hoodie', '#0e7490', 14, 'epic'], ['back', 'back_ms_delver', "Delver's Cape", 'cape', '#7f1d1d', 17, 'epic'],
   ['aura', 'aura_ms_lab', 'Emerald Aura', null, '#84cc16', 21, 'epic'], ['trail', 'trail_ms_gold', 'Golden Trail', null, '#fbbf24', 26, 'legendary'], ['face', 'face_ms_visor', 'Architect Visor', 'visor', '#38bdf8', 30, 'legendary'],
   ['back', 'back_ms_wings', 'Ascended Wings', 'wings', '#fef08a', 34, 'legendary'], ['top', 'top_ms_suit', 'Tycoon Suit', 'suit', '#111827', 38, 'legendary'], ['hat', 'hat_ms_crown', 'Crown of the Tower', 'crown', '#fbbf24', 42, 'mythic'],
   ['aura', 'aura_ms_eternal', 'Eternal Aura', null, '#ff3d7f', 46, 'mythic'], ['hand', 'hand_ms_star', 'Star Gauntlet', 'goldg', '#fde68a', 44, 'mythic'], ['shoes', 'shoes_ms_rocket', 'Prestige Rockets', null, '#a855f7', 40, 'mythic']]
    .forEach(([slot, id, name, kind, col, mil, rarity]) => cosAdd(id, { slot, name, col, rarity, mil, ...(slot === 'top' ? { style: kind, col2: '#fbbf24', pattern: rarity === 'mythic' ? 'glow' : undefined } : slot === 'shoes' ? { style: 'rocket' } : kind ? { kind } : {}), ...(slot === 'aura' && rarity === 'mythic' ? { anim: 'rainbow' } : {}), ...(slot === 'hand' ? { metal: 0.9 } : {}) }));
  [['roof', 'crown', 'Milestone Crown', '#fbbf24', 'pulse', 33, 10], ['beacon', 'star', 'Star Beacon', '#fef08a', 'rainbow', 37, null], ['banner', 'legend', 'Legend Banners', '#a855f7', 'rainbow', 41, null], ['glass', 'diamond', 'Diamond Glass', '#a5f3fc', 'rainbow', 45, null], ['trim', 'eternal', 'Eternal Neon', '#ff3d7f', 'rainbow', 47, null]]
    .forEach(([slot, k, n, c, anim, mil, kind]) => cosAdd(`twm_${slot}_${k}`, { slot, name: n, col: c, col2: '#ffffff', anim, rarity: 'mythic', mil, kind: kind ?? undefined, size: 2.8, op: 0.45, ei: 3, pat: 1 }));
  // ---- 🏃 Parkour cosmetics: never in crates; bought with 🪙 Run Coins in the Parkour shop (pk: price, pkStars: stars needed) ----
  [['shoes_pk_run', 'shoes', 'Freerunner Sneakers', '#f97316', 'rare', 300, 0, { style: 'sneakers' }], ['trail_pk_speed', 'trail', 'Speedline Trail', '#38bdf8', 'rare', 400, 0, {}],
   ['back_pk_cape', 'back', "Runner's Cape", '#ef4444', 'epic', 900, 10, { kind: 'cape' }], ['trail_pk_neon', 'trail', 'Neon Runner Trail', '#a3e635', 'epic', 1200, 20, {}],
   ['top_pk_hoodie', 'top', 'Freerun Hoodie', '#111827', 'epic', 1500, 30, { style: 'hoodie', pattern: 'stripes', col2: '#f97316' }], ['aura_pk_wind', 'aura', 'Tailwind Aura', '#67e8f9', 'legendary', 2500, 45, {}],
   ['trail_pk_comet', 'trail', 'Rift Comet Trail', '#c084fc', 'legendary', 3500, 60, {}], ['back_pk_wings', 'back', 'Glider Wings', '#e0f2fe', 'legendary', 5000, 75, { kind: 'wings' }],
   ['shoes_pk_jets', 'shoes', 'Jump Jets', '#22d3ee', 'mythic', 8000, 100, { style: 'rocket' }], ['aura_pk_star', 'aura', 'Hundred-Star Aura', '#fde047', 'mythic', 12000, 120, { anim: 'rainbow' }]]
    .forEach(([id, slot, name, col, rarity, pk, pkStars, o]) => cosAdd(id, { slot, name, col, rarity, pk, pkStars, ...o }));
  const COS_LIST = Object.values(COS);
  const cosOfSlot = (slot) => COS_LIST.filter((c) => c.slot === slot);
  // ---- tower shop gates and prices ----
  // Your climb as one number: absolute floors built (Ascension a, floor f -> a*50 + f).
  const climbOf = (p) => ((p && p.asc) || 0) * TOWER.SET + Math.min(TOWER.SET, (p && p.floors) || 1);
  const gateText = (g) => { const a = Math.floor((g - 1) / TOWER.SET), f = ((g - 1) % TOWER.SET) + 1; return a ? `Ascension ${a} · floor ${f}` : `floor ${f}`; };
  // ---- 🏅 Milestones: one ladder across every mode. Tower shop pieces and milestone rewards unlock (free) as you climb it ----
  const achTiers = (p) => ACH_TRACKS.reduce((a, t) => a + Math.min(t.tiers.length, ((p && p.ach) || {})[t.id] || 0), 0);
  const MS_STAT = {
    climb: (p) => climbOf(p), asc: (p) => (p && p.asc) || 0, level: (p) => (p && p.level) || 1, mine: (p) => mineMastery(p && p.mine), bsm: (p) => (p && p.bsm && p.bsm.best) || 0,
    medals: (p) => (p && p.medalN) || 0, crates: (p) => (p && p.stats && p.stats.crates) || 0, ach: (p) => achTiers(p),
  };
  const MS_TEXT = { climb: (n) => gateText(n), asc: (n) => `Ascension ${n}`, level: (n) => `Level ${n}`, mine: (n) => (n < 26 ? `Mine rank ${RANKS[n]}` : `Mine Prestige ${Math.floor(n / 26)}`), bsm: (n) => `Basement B${n}`,
    medals: (n) => `${n} Floor Medals`, crates: (n) => `Open ${n} crates`, ach: (n) => `${n} achievement tiers` };
  const MILESTONES = [
    ['climb', 2], ['level', 5], ['mine', 4], ['climb', 4], ['crates', 10], ['bsm', 5], ['medals', 3], ['level', 12], ['climb', 8], ['mine', 12], ['bsm', 10], ['crates', 25], ['ach', 15], ['climb', 12],
    ['mine', 26], ['bsm', 15], ['crates', 50], ['medals', 10], ['climb', 18], ['level', 25], ['level', 30], ['bsm', 20], ['mine', 78], ['climb', 25], ['ach', 40], ['medals', 25], ['bsm', 30], ['climb', 35],
    ['mine', 260], ['crates', 150], ['level', 45], ['crates', 250], ['climb', 50], ['asc', 1], ['bsm', 40], ['mine', 650], ['medals', 60], ['asc', 2], ['bsm', 60], ['medals', 40], ['asc', 5], ['mine', 1300],
    ['ach', 90], ['asc', 10], ['bsm', 100], ['ach', 120], ['asc', 25], ['asc', 50],
  ].map(([k, n]) => ({ k, n, text: MS_TEXT[k](n) }));
  const msDone = (p, i) => { const m = MILESTONES[i]; return !!m && MS_STAT[m.k](p) >= m.n; };
  const msCount = (p) => MILESTONES.reduce((a, m, i) => a + (msDone(p, i) ? 1 : 0), 0);
  // which milestone a cosmetic waits for: milestone rewards say so; shop piece k of n spreads over the ladder
  const cosMilestone = (c) => (c.mil !== undefined ? c.mil : c.shop ? Math.min(MILESTONES.length - 1, Math.round(Math.pow(c.k / Math.max(1, c.n - 1), 1.1) * (MILESTONES.length - 1))) : -1);
  const cosUnlocked = (p, c) => { const i = cosMilestone(c); return i >= 0 && msDone(p, i); };
  // what a crate can drop: player items + hand items + tower exclusives (not the shop's tower pieces)
  const CRATE_POOL = COS_LIST.filter((c) => !c.shop && !c.base && c.mil === undefined && !c.pk);
  function crateCosmetic(p,kind,rnd=Math.random) {
    const odds = COS_ODDS[kind], roll = rnd()*100;
    let i=0, cut=odds[0];
    while(i<odds.length-1 && roll>=cut) cut+=odds[++i];
    const rarity=RARITY_ORDER[i], owned=new Set([...p.cos.own,...p.tcos.own]);
    const pool=CRATE_POOL.filter(c=>c.rarity===rarity && !owned.has(c.id) && (c.slot!=='hand'||i>=1) && (!c.exclusive||i>=4));
    if (!pool.length) return {dust:[5,12,30,75,150][i],rarity};
    const weight = c => c.slot === 'hand' ? 0.05 : c.exclusive ? 0.5 : 1;
    let x=rnd()*pool.reduce((sum,c)=>sum+weight(c),0);
    for(const c of pool) if ((x-=weight(c))<0) return c;
    return pool[pool.length-1];
  }
  const DUST_PRICES = {common:20,rare:50,epic:120,legendary:300};
  const DUST_ITEMS = CRATE_POOL.filter(c=>!c.exclusive && c.slot!=='hand' && DUST_PRICES[c.rarity]);
  function craftStyle(p,id) {
    const c = DUST_ITEMS.find(x=>x.id===id);
    if (!c || !(p.dust>=DUST_PRICES[c.rarity]) || p.cos.own.includes(id) || p.tcos.own.includes(id)) return;
    p.dust -= DUST_PRICES[c.rarity];
    (TOWER_SLOTS.includes(c.slot) ? p.tcos : p.cos).own.push(id);
    return c;
  }
  // 📰 What's new: shown once after each update (newest first). Add an entry at the TOP with a new id for every update.
  const FEEDBACK_MIN_PLAY = 15 * 60;   /* 💌 seconds of playtime before a player can send feedback (keeps out drive-by spam) */
  // 📰 What's new list is below.
  // ---------------- Tower VIPs & Shiny machines (F3/F4, @claude-e) ----------------
  // F4: every dropper bought or upgraded has a small chance to turn Shiny (m.sh = 1): +25% drop rate, rainbow band. Gone on Ascension.
  const SHINY = { chance: 1 / 400, rate: 1.25 };
  // F3: while you're online a VIP turns up by the elevator of one of your floors every 4-7 min (up to 3 wait). Walk up and press E.
  const VIP = {
    every: [4 * 60000, 7 * 60000], max: 3, reach: 3,
    gildMs: 60000, gildMult: 5, gildMin: 0.05,   /* Prospector: x5 gilded chance (at least 5%) on that floor for 60 s */
    spendSecs: 90, keyChance: 0.25,
    TYPES: {
      spender: { icon: '💼', name: 'Big Spender', col: '#22c55e', hat: '#14532d', desc: 'pays 90 s of your tower income at once' },
      prospector: { icon: '⛏️', name: 'Surge Tech', col: '#f59e0b', hat: '#78350f', desc: '60 s ×2 tower surge & gilded boost' },
      inspector: { icon: '📋', name: 'Pad Engineer', col: '#3b82f6', hat: '#1e3a8a', desc: 'builds the next pad on this floor for free' },
      locksmith: { icon: '🗝️', name: 'Keymaster', col: '#a855f7', hat: '#4c1d95', desc: 'chance for a crate key (25%), or a cash bonus' },
    },
  };
  const VIP_IDS = Object.keys(VIP.TYPES);
  /* where VIP number i (0-2 in the queue) stands on a floor: in a row just east of the elevator, north of the first line */
  const vipSpot = (F, i) => ({ x: F.elev.x + 3.6 + (i || 0) * 1.4, y: F.elev.y + 1.2 });
  // ===== Mountain Express. Rotate among the newest producing ores.
  function freightOffer(rates, now, rush) {
    const ores = Object.keys(rates).filter(t => ITEMS[t] && rates[t] > 0)
      .sort((a, b) => ITEMS[b].price - ITEMS[a].price).slice(0, 3);
    if (!ores.length) return null;
    const ore = ores[Math.floor(now / 600000) % ores.length];
    return { ore, rush, target: Math.ceil(rates[ore] * (rush ? 150 : 135)), seconds: rush ? 120 : 180 };
  }
  function freightTick(job, now, shipped, asc) {
    if (job.result) return;
    if (job.asc !== asc || now >= job.end) return job.result = 'missed';
    job.count = Math.min(job.target, job.count + shipped);
    if (job.count === job.target) return job.result = 'paid';
  }
  // ===== Mountain Express forecast helpers (B12/B21): read-only, server-aligned throughput & deadline math
  function freightSegments(now, endMs, opts = {}) {
    const worksDrill = opts.worksDrill || 0, turboMult = opts.turboMult ?? 1, ocEnd = opts.overclockEnd || 0;
    const baseStatic = opts.baseDrill != null ? opts.baseDrill : null;
    const prodList = [];
    if (Array.isArray(opts.boostList)) {
      for (const b of opts.boostList) if (b && b.mult > 1 && b.end > now) prodList.push({ mult: b.mult, end: b.end });
    } else if (opts.prodBoosts) {
      for (const [k, end] of Object.entries(opts.prodBoosts)) {
        const b = BOOSTS[k];
        if (b && b.stat === 'prod' && end > now) prodList.push({ mult: b.mult, end });
      }
    }
    const drillAt = (t) => {
      let od = 1;
      for (const b of prodList) if (b.end > t && b.mult > od) od = b.mult;
      if (baseStatic != null) return baseStatic * od;
      return (1 + worksDrill + (ocEnd > t ? 0.5 : 0)) * od * turboMult;
    };
    if (!(endMs > now)) return { segments: [{ durSec: 0, drill: drillAt(now) }], boostSplit: false };
    const cuts = [now, endMs];
    for (const b of prodList) if (b.end > now && b.end < endMs) cuts.push(b.end);
    if (ocEnd > now && ocEnd < endMs) cuts.push(ocEnd);
    cuts.sort((a, b) => a - b);
    const segments = [];
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = cuts[i], b = cuts[i + 1];
      if (b - a < 1) continue;
      const d = drillAt((a + b) / 2);
      if (segments.length && Math.abs(segments[segments.length - 1].drill - d) < 1e-9) {
        segments[segments.length - 1].durSec += (b - a) / 1000;
      } else segments.push({ durSec: (b - a) / 1000, drill: d });
    }
    if (!segments.length) segments.push({ durSec: (endMs - now) / 1000, drill: drillAt(now) });
    return { segments, boostSplit: segments.length > 1 };
  }
  function freightProject(lines, ore, remaining, now, endMs, opts = {}) {
    const rem = Math.max(0, remaining || 0);
    const qual = (lines || []).filter((L) => (L.ore || L.t) === ore);
    const secLeft = Math.max(0, (endMs - now) / 1000);
    const neededRate = secLeft > 0 ? rem / secLeft : (rem > 0 ? null : 0);
    const { segments, boostSplit } = freightSegments(now, endMs, opts);
    const rateFor = (drill) => {
      let eff = 0, raw = 0, cap = 0, capped = false;
      for (const L of qual) {
        const c = L.cap != null ? L.cap : beltCap(L.beltLv || 0);
        const r = (L.rate != null ? L.rate : lineSpec(L.dropper, L.mod).rate) * Math.max(0, drill);
        raw += r; cap += c; eff += Math.min(r, c);
        if (r > c + 1e-9) capped = true;
      }
      return { eff, raw, cap, capped };
    };
    const r0 = rateFor(segments[0].drill);
    let projected = 0, elapsed = 0, needLeft = rem, etaSec = rem <= 0 ? 0 : null, lastRate = r0.eff;
    for (const seg of segments) {
      const sr = rateFor(seg.drill).eff;
      lastRate = sr;
      const produced = sr * seg.durSec;
      if (etaSec === null && sr > 0 && needLeft <= produced + 1e-9) {
        etaSec = elapsed + needLeft / sr;
      }
      needLeft = Math.max(0, needLeft - produced);
      projected += produced;
      elapsed += seg.durSec;
    }
    if (etaSec === null && rem > 0 && lastRate > 0) etaSec = elapsed + needLeft / lastRate;
    const spareSec = etaSec != null ? secLeft - etaSec : null;
    const shortBy = Math.max(0, rem - projected);
    const uncertainty = Math.max(1.5, r0.eff * 1.0);
    let status;
    if (rem <= 0) status = 'done';
    else if (!qual.length || r0.eff <= 0) status = 'zero';
    else if (secLeft <= 0) status = 'short';
    else if (projected > rem + uncertainty && etaSec != null && etaSec < secLeft - 0.5) status = 'likely';
    else if (projected < rem - uncertainty) status = 'short';
    else status = 'close';
    return {
      ore, remaining: rem, secLeft, neededRate,
      liveRate: r0.eff, rawRate: r0.raw, capRate: r0.cap, capped: r0.capped,
      projected, shortBy, etaSec, spareSec, status, boostSplit, uncertainty, lines: qual.length
    };
  }
  function freightForecast(lines, jobOrOffer, now, opts = {}) {
    if (!jobOrOffer) return null;
    const cash = opts.cash ?? Infinity;
    const allLines = lines || [];
    if (jobOrOffer.local) {
      const loc = jobOrOffer.local, sum = jobOrOffer.summit;
      const qual = allLines.filter((L) => (L.ore || L.t) === loc.ore).sort((a, b) => (b.f - a.f) || (a.slot - b.slot));
      const local = freightProject(allLines, loc.ore, loc.target, now, now + loc.seconds * 1000, opts);
      const summit = freightProject(allLines, sum.ore, sum.target, now, now + sum.seconds * 1000, opts);
      return {
        ore: loc.ore, liveRate: local.liveRate, rawRate: local.rawRate, capRate: local.capRate,
        capped: local.capped, lines: local.lines, floor: qual.length ? qual[0].f : null, slot: qual.length ? qual[0].slot : null,
        boostSplit: local.boostSplit || summit.boostSplit, local, summit
      };
    }
    const job = jobOrOffer, rem = Math.max(0, (job.target || 0) - (job.count || 0));
    const qual = allLines.filter((L) => (L.ore || L.t) === job.ore).sort((a, b) => (b.f - a.f) || (a.slot - b.slot));
    const base = freightProject(allLines, job.ore, rem, now, job.end, opts);
    const drill0 = freightSegments(now, job.end, opts).segments[0].drill;
    const floor = qual.length ? qual[0].f : null, slot = qual.length ? qual[0].slot : null;
    let speedOpt = null, valueOpt = null, dropperOpt = null;
    if (qual.length) {
      const nonSpeed = qual.filter((L) => (L.mod || L.dropper?.mod) !== 'speed');
      if (!nonSpeed.length) {
        speedOpt = { alreadyFitted: true, newRate: base.liveRate, addedRate: 0, wastedRate: 0, lostPct: 0, capped: base.capped, proj: base, affordable: false, fee: 0 };
      } else {
        let best = null;
        for (const cand of nonSpeed) {
          const d = cand.dropper || { lv: cand.lv || 0, sh: cand.sh || 0, mod: cand.mod || null };
          const curMod = cand.mod !== undefined ? cand.mod : d.mod;
          const nextRate = lineSpec(d, 'speed').rate;
          const modLines = allLines.map((L) => (L === cand ? { ...L, rate: nextRate, mod: 'speed' } : L));
          const proj = freightProject(modLines, job.ore, rem, now, job.end, opts);
          const addedRate = Math.max(0, proj.liveRate - base.liveRate);
          const curBase = cand.rate != null ? cand.rate : lineSpec(d, curMod).rate;
          const rawGain = Math.max(0, (nextRate - curBase) * drill0);
          const wastedRate = Math.max(0, rawGain - addedRate);
          const lostPct = rawGain > 1e-9 ? Math.round((wastedRate / rawGain) * 100) : 0;
          const fee = cand.af != null ? moduleFee(cand.af, cand.slot || 0, curMod) : (cand.fee ?? 0);
          const entry = { f: cand.f, slot: cand.slot, fee, affordable: cash >= fee, newRate: proj.liveRate, addedRate, wastedRate, lostPct, capped: wastedRate > 1e-9, proj };
          if (!best || entry.addedRate > best.addedRate + 1e-9 || (Math.abs(entry.addedRate - best.addedRate) <= 1e-9 && entry.fee < best.fee)) best = entry;
        }
        speedOpt = best;
      }
      const valCand = qual.find((L) => (L.mod || L.dropper?.mod) !== 'value') || qual[0];
      const vMod = valCand.mod !== undefined ? valCand.mod : valCand.dropper?.mod;
      const vFee = valCand.af != null ? moduleFee(valCand.af, valCand.slot || 0, vMod) : (valCand.fee ?? 0);
      valueOpt = {
        f: valCand.f, slot: valCand.slot, fee: vFee, affordable: cash >= vFee,
        alreadyFitted: vMod === 'value', newRate: base.liveRate, addedRate: 0, etaSec: base.etaSec, moreCashOnly: true
      };
      let bestDrop = null;
      for (const cand of qual) {
        const d = cand.dropper;
        if (!d) continue;
        const lv = levelOf(d);
        if (lv >= maxLevel('dropper')) continue;
        const nextD = { ...d, lv: lv + 1 };
        const curCap = cand.cap != null ? cand.cap : beltCap(cand.beltLv || 0);
        const nextCap = Math.max(curCap, beltCap(beltTierFor(lv + 1)));
        const nextRate = lineSpec(nextD, cand.mod !== undefined ? cand.mod : d.mod).rate;
        const modLines = allLines.map((L) => (L === cand ? { ...L, rate: nextRate, cap: nextCap } : L));
        const proj = freightProject(modLines, job.ore, rem, now, job.end, opts);
        const addedRate = Math.max(0, proj.liveRate - base.liveRate);
        const cost = cand.af != null ? upgradeCost('dropper', lv, 0, cand.af + (cand.slot || 0) / 10) : 0;
        const entry = { f: cand.f, slot: cand.slot, lv: lv + 1, cost, affordable: cash >= cost, newRate: proj.liveRate, addedRate, proj };
        if (!bestDrop || (entry.affordable && !bestDrop.affordable) || (entry.affordable === bestDrop.affordable && entry.cost < bestDrop.cost)) bestDrop = entry;
      }
      dropperOpt = bestDrop;
    }
    const canSave = base.status === 'likely' || base.status === 'done'
      || !!(speedOpt && speedOpt.affordable && speedOpt.addedRate > 0 && (speedOpt.proj.status === 'likely' || (base.status === 'short' && speedOpt.proj.status === 'close')))
      || !!(dropperOpt && dropperOpt.affordable && dropperOpt.addedRate > 0 && (dropperOpt.proj.status === 'likely' || (base.status === 'short' && dropperOpt.proj.status === 'close')));
    return { ...base, floor, slot, speedOpt, valueOpt, dropperOpt, canSave };
  }
  // ===== Weekly server order. Weeks start Monday 00:00 UTC.
  const WEEK_TIERS = [{goal:75,key:'common'},{goal:400,key:'builder'},{goal:1500,key:'legendary'}];
  const WEEK_JOBS = [
    { id:'ore', name:'Freight festival', label:'100 ore shipped online', pts:1 },
    { id:'mine', name:'Crystal expedition', label:'5 direct mining hits', pts:1 },
    { id:'floor', name:'Skyline builders', label:'New tower floor', pts:10 },
    { id:'express', name:'Summit supply run', label:'Valley / Summit delivery', pts:15 }
  ];
  const weekId = now => Math.floor((now + 3*86400000)/604800000);
  const weekEnd = id => (id+1)*604800000 - 3*86400000;
  function weeklyOrder(players, reward) {
    let week, members, total, top;
    function refresh(now) {
      const id = weekId(now);
      if (week === id) return;
      week = id; total = 0; members = new Set(); top = null;
      for (const p of Object.values(players)) if (p.weekly?.week === week && p.weekly.score > 0) {
        total += p.weekly.score; members.add(p);
      }
      for (const p of members) award(p);
    }
    function award(p) {
      const w = p.weekly;
      for (let i=w.paid; i<WEEK_TIERS.length && total>=WEEK_TIERS[i].goal; i++) {
        w.paid = i+1; reward(p,WEEK_TIERS[i].key);
      }
    }
    function add(p, kind, n, now) {
      refresh(now);
      if (p.weekly?.week !== week) p.weekly = {week,score:0,paid:0,ore:0,mine:0,cargo:0};
      const w = p.weekly;
      if (kind === 0) {
        const day = Math.floor(now/86400000);
        if (w.day !== day) { w.day = day; w.cargo = 0; }
        if (w.cargo >= 40) return;
        w.ore += n; n = Math.min(40-w.cargo,Math.floor(w.ore/100)); w.ore %= 100; w.cargo += n;
      } else if (kind === 1) {
        w.mine += n; n = Math.floor(w.mine/5); w.mine %= 5;
      }
      if (!n) return;
      const pts = n*WEEK_JOBS[kind].pts*(kind===week%4 ? 2 : 1), old = total;
      w.score += pts; total += pts; members.add(p); top = null;
      if (WEEK_TIERS.some(t=>old<t.goal && total>=t.goal)) {
        for (const helper of members) award(helper);
      } else award(p);
    }
    function view(p, now) {
      refresh(now);
      if (!top) top = [...members].sort((a,b)=>b.weekly.score-a.weekly.score || a.name.localeCompare(b.name))
        .slice(0,5).map(x=>[x.name,x.weekly.score]);
      const w = p.weekly?.week===week ? p.weekly : null;
      return { week,total,count:members.size,top,score:w?.score||0,paid:w?.paid||0,ore:w?.ore||0,mine:w?.mine||0,
        cargo:w?.day===Math.floor(now/86400000)?w.cargo:0, left:weekEnd(week)-now };
    }
    return {add,view};
  }
  // ===== T18: Social (likes, tips, Tower of the Week — R19)
  const SOCIAL = {
    tipBoostMs: 5 * 60000,
    tipBoostMaxMs: 30 * 60000,
    tipBoostMult: 1.25,
    tipXp: 75,
    likeXp: 50,
    dailyTips: 5,
    dailyLikes: 5,
    totwKey: 'legendary',
    totwMin: 3,                // 🤝 FUN-E: likes a tower needs last week to place in the weekly payout
    likeMinPlay: 900,          // 🤝 FUN-E: seconds played before your likes count (no throwaway-account voting)
    coopTogether: 1.5,         // 🤝 FUN-E: Co-Op points x1.5 while a crewmate is online too
    // 🤝 FUN-E: Co-Op contract points per stat bump (server.js bump): every mode fills the same contract
    coopPts: { blocksMined: 1, mineContracts: 60, rankUps: 30, treasures: 40, bsmKills: 5, bsmElites: 25, bsmBounties: 80, bsmWardens: 150,
      floorsBuilt: 60, linesBought: 25, upgradersAdded: 12, upgradesBought: 4, vipsMet: 40, shiniesFound: 100, skyClimbs: 150, dailyDone: 150 },
  };
  const CHANGELOG = [
    { id: '2026-12-23-home-button', date: 'Dec 23, 2026', title: '🏠 My Tower button', items: ['Travel now has a My Tower button. It (and key 1) takes you home from anywhere, even from the Mine, the Basement or a Parkour course.'] },
    { id: '2026-12-23-deep-mine', date: 'Dec 23, 2026', title: '⛏️ The Mine is a real mine now: dig to the Core', items: [
      'Dig down through 8 strata, 400 m deep: ore-lined caves, shattering ice, spore rushes, gas blasts, living embers and more. Every one plays differently.',
      'Fill your pack with ore, press R to go up, sell it, buy a better drill, ride the lift back down. The bar at the top always shows your next goal.',
      'New gear: 10 drills and beams, a jet and shield suit, satchel charges (G), an ore scanner (Q), lift stops (E) and Auto-Drills that dig while you are away.',
      'Crack the Core Heart at 400 m for Core Prestige, talents and a bigger tower bonus. Below it the Deep Abyss never ends.',
      'Your old mine came with you: ranks became depth and gear, prestiges became Core Prestiges, Prison Tokens became Core Tokens. Your Shards and tower bonus did not drop.'
    ] },
    { id: '2026-12-23-everything-counts', date: 'Dec 23, 2026', title: '⭐ Perks, boosts and the Great Works count on your tower', items: [
      'Prestige Star perks now work on pad towers: Golden Ore, Turbo Droppers and Gilded Touch raise your income, Night Shift lets it earn longer while you are away, Core Tuning makes Hyper-Fever longer. Perks that only helped the old conveyor lines are gone and their Stars are back in your pocket.',
      'Factory and Sales boosts from crates, tips from other players and world events now speed up your pads.',
      'New pad floors count toward the Great Works again, and finished stages raise everyone\'s income.',
      'Tower panel (V): "Why am I earning this?" lists every bonus on your pad tower.'
    ] },
    { id: '2026-12-23-floor-ways', date: 'Dec 23, 2026', title: '🎛️ Every floor theme asks its own question', items: [
      'Small crystals or one big harvest? Erupt or cast it cold? Share the cold or seal it in? Each of the 10 themes now has its own choice, and the machines visibly work differently.',
      'The first CHOICE pad you walk onto decides. The best answer depends on whether you stay, your Focus, the floors around it and how far the floor is built. Switch later on the Floor card.',
      'Your existing floors keep their income. Pick a way for them free, whenever you like.',
      'Auto-Build now costs $25M (you keep it if you own it), and new pads from Floor 2 up cost 7 to 14% more to match the extra income.',
      'R&D Lab: Turbo Elevator halves the price of changing a floor, Auto-Collector gives +5% tower income.'
    ] },
    { id: '2026-12-22-raids-expeditions', date: 'Dec 22, 2026', title: '⚔️ Raids and 🧭 Expeditions', items: [
      'Your cash crates are visible again: they land in the gold Vault Bay by your front door on Floor 1. Walk over them to bank the cash.',
      'The Raid menu (Travel → Raid) lists who you can raid, what you would get, and takes you to their door. Loot depends on your own income, new towers are protected until Floor 5, and nobody can rob the same tower twice in 2 hours.',
      'Laser Doors and Blasters cost less. Every door level makes your crates 10% bigger, and knocking out a raider pays a minute of income.',
      'Nobody online? Solo raids: five computer-run vaults with guard robots (Travel → Raid). Shoot the shield, dodge the red circles, grab the crate and get out.',
      'Visiting a tower now shows the floors its owner really built.',
      'New: Robot Expeditions (Travel → Explore, or the robot menu). Send spare robots away for 15 minutes to 4 hours and claim cash, Shards, Dust and keys.'
    ] },
    { id: '2026-12-22-one-wallet', date: 'Dec 22, 2026', title: '💰 One wallet for everything', items: [
      'Cash is cash: raids, crates, quests, drones, expeditions and daily rewards now go into the same money that buys your pads. You kept the bigger of your two balances.',
      'Those rewards grow with your tower income, so they stay worth doing on Floor 50.',
      'Hyper-Fever no longer refills while it is burning, so it is a real burst again. Early floors take a little longer and matter more.',
      'Reaching Floor 50, 100, 150 and so on for the first time now pays ⭐ Prestige Stars for Perks.'
    ] },
    { id: '2026-12-22-qa-fixes', date: 'Dec 22, 2026', title: '🔧 Fixes', items: [
      'Robots away on an Expedition can no longer be merged or equipped at the same time.',
      'R&D Robot Merge Discount now really makes robot slots 20% cheaper; R&D descriptions list only what each node does.',
      'Phones: the tutorial banner no longer covers your stats panel or open menus. The Mountain Express card no longer shows a stray "null".',
    ] },
    { id: '2026-12-22-floor-focus', date: 'Dec 22, 2026', title: '⚡ Floor Focus: a real choice on every floor', items: [
      'After a floor makes its first sale, pick its Focus (card on the right): ⚙️ Steady Line ×1.4 always, 🔥 Overdrive ×2.5 while you stand on that floor, or 🔗 Supply Chain (+35% to the floor above).',
      'First pick is free; changing costs 1 minute of income. Overdrive belts run visibly faster. The elevator list shows every floor\'s focus, so old floors are worth a visit.',
      'Tower floors are now paced for this: prices from Floor 2 up are higher, so each floor takes a few minutes and your choices matter.',
    ] },
    { id: '2026-12-22-things-to-do', date: 'Dec 22, 2026', title: '🧭 Things to do', items: [
      'New in Goals (J): Things to do. Every side mode with what it gives your tower and a Go button. The first time you try each one you get a crate key and cash, and a bonus for trying them all.',
      'Objectives now follow the pad tower (pads, robots, floors, Prestige) and pay cash. On your tower, the HUD shows how far the floor is built and your current objective.'
    ] },
    { id: '2026-12-22-links', date: 'Dec 22, 2026', title: '🔗 Everything connects', items: [
      'Every mode now levels your 🏆 Account Mastery (+3% tower income per level) and earns 🧪 R&D Samples: mine, Basement, Parkour, Purr Tycoon, raids, expeditions, the Titan, dailies and VIPs.',
      'New 🔗 Links panel (L): see what every mode gives you and spend Samples in the R&D Lab.'
    ] },
    { id: '2026-12-22-side-modes-pay', date: 'Dec 22, 2026', title: 'Side modes power your tower', items: [
      'Your Mine, Basement, Parkour and Purr Tycoon bonuses now boost your pad tower income too (they used to only count for the old tower). Together they add up to +50% at most, so no mode is required.',
      'Purr Tycoon: every achievement adds +0.1% tower income (up to +20% with prestige levels). Your bonus shows next to Affection.',
      'New daily quests for the Basement, Parkour and Purr Tycoon.',
    ] },
    { id: '2026-12-22-together', date: 'Dec 22, 2026', title: '🤝 Co-Op Contracts & Tower of the Week prizes', items: [
      '🤝 Co-Op Contracts are open: Fast Travel > Co-Op. Start a Solo contract or a Crew contract for up to 4 friends, or join an open crew. Mining, Basement kills, building floors, upgrades, Sky Climbs and dailies all fill the SAME contract, so everyone helps in the mode they like. x1.5 points while a crewmate is online.',
      '🏆 Tower of the Week now pays out every week (3+ likes to place): #1 gets a Legendary key, #2-#5 Rare or Common keys, all plus cash. Liked the winner? You get a 💎 Rare key for your good eye.',
      '🎲 Next tower: one click takes you to a tower you have not liked yet (Fast Travel and the visitor bar).'
    ] },
    { id: '2026-12-15-workshop-light', date: 'Dec 15, 2026', title: 'Factory lighting and materials', items: [
      'Numbered production bays, marked aisles, recessed work lights and brushed floors give your tower a new look. Planar reflections now follow your floor.',
      'New skies, stronger contact shadows and sharper surface detail. The HUD has a matching industrial finish.'
    ] },
    { id: '2026-12-15-works-vote', date: 'Dec 15, 2026', title: '🗳️ Great Works Vote', items: [
      '🗳️ When a Great Work finishes a stage, the server votes (10 minutes, in the Great Works menu, L) on which Work to focus on next.',
      '🎯 The winning Work counts every floor x1.25 until the next vote. Buffs already earned never go away.',
    ] },
    { id: '2026-12-15-web-graphics', date: 'Dec 15, 2026', title: '🎛️ Graphics studio', items: [
      'Open Settings → Graphics studio for live previews, handheld presets, camera comfort, estimated memory use and a 60-second local performance test.'
    ] },
    { id: '2026-12-15-pom-relief', date: 'Dec 15, 2026', title: '🧱 High-Res PBR Textures & Extreme Surface Relief (POM)', items: [
      '🧱 Full-resolution PBR textures & Parallax Occlusion Mapping (POM) now give every floor, road, sidewalk, wall, machine, and mine block chunky 3D bumpiness, deep mortar grooves, and crevice shading.',
      '⛏️ Mine blocks upgraded with 6-step POM, chiseled stone relief, raised pebbles, and protruding glossy 3D ore veins that catch the light.',
      '⚙️ Adjust the new Surface relief (POM) slider in Menu → Graphics → Effects from Off (Flat) up to 250% Extreme in real time.'
    ] },
    { id: '2026-12-15-social-totw', date: 'Dec 15, 2026', title: '❤️ Tower Likes, Tips & Tower of the Week', items: [
      '❤️ Visit another player\'s tower to Like it (once per week) and earn XP, helping them climb toward Tower of the Week.',
      '💡 Tip a tower (once per tower per day, up to 5/day) to give its owner 5 min of +25% tower value (stacks up to 30 min) plus a cash tip — and earn XP!',
      '🏆 Check out the current Tower of the Week spotlight in Fast Travel and Ranks, and teleport straight to its front door in one click.'
    ] },
    { id: '2026-12-15-purr-owned', date: 'Dec 15, 2026', title: '🐾 Your Purr Tycoon upgrades', items: [
      'Open Owned beside Upgrades to compare your purrs with and without each purchase. Tap the per-pet total for petting bonuses. Keepsake slots now show what each saved upgrade does.'
    ] },
    { id: '2026-12-15-map-pick', date: 'Dec 15, 2026', title: '🌍 Pick a tower', items: [
      'Click or tap a tower on the World Map to see it from base to roof. Use the rotation arrows or right-drag to look around it.'
    ] },
    { id: '2026-12-15-purr6', date: 'Dec 15, 2026', title: '🎄 Purr Tycoon: seasons, fortunes and 12 new units', items: [
      '🚀 12 new units up to the Feline Singularity: Catnip Rocket, Purr-chemy Lab, Litter Portal, Time-Traveling Tabby, Antimatter Yarn, Prism Laser, Lucky Cat Shrine, Fractal Fur Engine, Cat Console, Purr-iverse, Cortex Kitty.',
      '📅 The Calendar Scratcher star starts a 24-hour season: Cattitude Christmas (Reindeer Mice and Santa Claws, 14 stages), Spooky Black Cat, Bunny Ears or Valentine\'s. 20 seasonal treats drop from dots, +2% each forever.',
      '🔮 Fortune Whiskers: a news ticker now runs above your cat; now and then a green fortune appears — tap it for a permanent +7%.',
      '🌑 Shadow achievements: hidden until you earn them.'
    ] },
    { id: '2026-12-15-big-moments', date: 'Dec 15, 2026', title: '✨ Big Moments Feel Big', items: [
      '💎 A Diamond medal, a Great Works stage and your first legendary crate pull now get a short ceremony: a burst of light, a fanfare and a big title.',
      '🌟 Others nearby see a light beam rise from your tower when you earn a Diamond medal.',
    ] },
    { id: '2026-12-15-purr5', date: 'Dec 15, 2026', title: '🥫 Purr Tycoon: Golden Tuna Cans & 4 minigames', items: [
      '🥫 Once you have earned a billion purrs, a Golden Tuna Can ripens every real day (even while you are offline). Spend cans to level up units: +1% each level, kept through ascensions.',
      '📖 Level 1 Laser Factory opens the Spellbook of Meow-gic: Summon the Red Dot, Conjure Purrs, Hasty Paws.',
      '⛩️ Level 1 Cat Tree Tower opens the Litterbox Pantheon: put 5 spirits in Diamond, Ruby and Jade slots (Sunbeam, Pounce, Zoomies, Fresh Cream, Chaos).',
      '🪴 Level 1 Catnip Farm opens the Catnip Garden (bigger with each level): Catnip, Valerian, Silvervine and a secret Golden Catnip cross. 🐟 Level 1 Cat Café opens the Meow-ket: trade 6 fish whose prices move every minute, hire Siamese Brokers to cut the fee.'
    ] },
    { id: '2026-12-15-highpoly-body-cosmetics', date: 'Dec 15, 2026', title: '✨ High-Poly Character, Clean Hand & Physical Cosmetics', items: [
      '🧍 Full character body rebuilt as high-poly sculpted anatomy (head, jaw, ears, nose, neck, athletic torso, limbs, belt & 12 swept-strand hairstyles).',
      '🧤 First-person hand completely resculpted as continuous parametric geometry with zero pasted spheres or knuckle balls.',
      '👑 All 153 cosmetics redesigned with physical harnesses, curved face temples, articulated armor plates, and 3-point Style Studio lighting.',
    ] },
    { id: '2026-12-15-audio-variety', date: 'Dec 15, 2026', title: '🔊 Less Repetitive Sounds', items: [
      '🔁 Frequent sounds (digging, hits, drops, footsteps…) now rotate through several variations instead of repeating the same one.',
      '🎵 Sell chimes from your docks now land on the beat of the music, so a busy tower sounds musical instead of noisy.',
    ] },
    { id: '2026-12-15-gun-feel', date: 'Dec 15, 2026', title: '🔫 Basement: Punchier Shooting', items: [
      '⚪ Enemies flash white when your shots land (brighter on crits).',
      '⏸️ Kills land with a tiny freeze-frame, a bit longer on elites and bosses.',
      '🥉 Spent casings now bounce on the floor.',
    ] },
    { id: '2026-12-15-purr4', date: 'Dec 15, 2026', title: '😼 Purr Tycoon: Research Lab & the Catpocalypse', items: [
      '🔬 Own all 6 Breed Specializations to open the Feline Research Lab: 7 research steps, one every 30 minutes (3 with the new Quick Study star).',
      '😼 The Pact research wakes the Catpocalypse: Red Laser Dots (Hissy Fit, Knocked Off the Shelf, Feral Frenzy ×666) and Hairball Gremlins that latch onto your cat.',
      '👀 Each gremlin eats 5% of your purrs but digests far more: pop them for 1.1× what they ate. A full ring of 12 is worth about 8× your production.',
      '🌿 Catnip Spray calms the cats for 30 minutes; the Cone of Shame calms them for the whole run at −5% production.'
    ] },
    { id: '2026-12-15-titan-revives', date: 'Dec 15, 2026', title: '💚 Titan Fight: Revive Your Teammates', items: [
      '💚 Knocked out by the Scrap Titan? You now stay down where you fell. A teammate can hold F next to you for 3 seconds to get you back into the fight with half HP (and earns XP for it).',
      '⏱️ If nobody comes, you are back at the plaza edge after 12 seconds, as before.',
    ] },
    { id: '2026-12-15-map-height', date: 'Dec 15, 2026', title: '🌍 See the whole tower', items: [
      'Open the World Map and tap Fit tower to frame the tower nearest the center. Rotate with the arrows, zoom with the wheel or pinch, and tap Overhead to look down again.'
    ] },
    { id: '2026-12-15-income', date: 'Dec 15, 2026', title: '📊 Why am I earning this?', items: [
      '📊 The Tower panel (V) has a new "Why am I earning this?" card: your ore value split into categories (⭐ Prestige, 🎮 Side modes, 🏅 Collection, 🌍 World, 🎉 Event), what is inside each one, your dropper speed, Shiny droppers and boosts.',
      '⚖️ Categories multiply; the bonuses inside one add up. Each category has a soft cap far past where players are today (Prestige x8, Side modes x3, Collection x4): past it, it keeps growing, just more slowly. Below the caps your ore is worth exactly what it was.',
    ] },
    { id: '2026-12-15-purr3', date: 'Dec 15, 2026', title: '🌟 Purr Tycoon: Nine-Lives Ascension', items: [
      '🌟 Earn a trillion purrs in total to reach prestige level 1 (level = cube root of all-time purrs ÷ 1 trillion). Ascend to restart your cats for Golden Hairballs; achievements stay.',
      '🌌 Spend Golden Hairballs in the Astral Cat Tree: prestige potency (+1% purrs per level), Keepsake slots that keep an upgrade forever, a Kitten Starter Kit, Buy All, faster Golden Laser Dots and better away production.',
      '🐈‍⬛ The Bastet Shrine grants one aura: Purr of Plenty, Bowl of Cream, Mighty Paw or Gilded Gaze.',
      '🏙️ Every 10 Purr prestige levels also add +0.5% to your tower\'s ore value (up to +10%).'
    ] },
    { id: '2026-12-15-safety', date: 'Dec 15, 2026', title: '🛡️ A safer world', items: [
      'Chat hides bad words and links. Type /report name what happened to tell the moderators about someone (/mods shows who they are).',
      'Type /hidechat to hide other players\' chat, /showchat to bring it back. /help lists the commands.',
      'New Rules, Privacy and Credits pages, linked from the login screen.'
    ] },
    { id: '2026-12-15-basement-armory', date: 'Dec 15, 2026', title: '⚡ Basement Armory', items: [
      'Start with the Iron Hand Revolver and earn new guns in the Armory. The Mystery Box is gone. Use Pack-a-Punch beside the hatch to upgrade your equipped gun for the rest of the run.'
    ] },
    { id: '2026-12-15-cosmetics-hand-ui', date: 'Dec 15, 2026', title: '🧤 Sculpted Hand, Remade Cosmetics & Progression Tabs', items: [
      '🧤 First-person hand rebuilt from scratch with sculpted anatomy, articulated fingers, tactical knuckle armor, ribbed cuff and a natural camera angle.',
      '👑 Every 3D character cosmetic (all hats, face gear, capes, wings, swords, back items, auras, hands and outfits) has been remade with richer detail.',
      '🎨 Style & Progression tabs refreshed: drag-to-rotate 3D preview with Full/Head/Back focus, rarity filters, one-click Claim All, Dust Studio shortcut, and a unified Tower / Perks / Goals / Profile bar.'
    ] },
    { id: '2026-12-15-purr-fm', date: 'Dec 15, 2026', title: '🐱 Purr FM', items: [
      'In Purr Tycoon, your first helper starts a purr soundtrack. It follows production and blends into a steady rumble at high speeds. Tap ♫ beneath the title to switch back to music.'
    ] },
    { id: '2026-12-15-dust', date: 'Dec 15, 2026', title: '✧ Crate guarantees & the Dust Studio', items: [
      'Each crate type tracks its own streak. Open 40 without a legendary reward and get a bonus Legendary key. The bonus chance starts climbing on opening 31.',
      'Every opening earns 1 Dust. A completed cosmetic tier pays extra Dust. Pick a style you want in Crates → Dust Studio. The odds list now follows your unlocks.'
    ] },
    { id: '2026-12-15-orders', date: 'Dec 15, 2026', title: '📦 Weekly server orders', items: [
      'Help the whole server earn three crate keys each. Ship ore online, mine by hand, build floors or finish Mountain Express. One activity scores double each week.',
      'Check Goals or the Calendar for the leading helpers and your rewards. Earn a point to collect every tier your team reaches, even if you join late.'
    ] },
    { id: '2026-12-15-modules', date: 'Dec 15, 2026', title: '◆ Tune your production lines', items: [
      'Open Tower → Modules or visit a line console. Compare Speed, Value and Luck using your current buffs and belt limits. Each line gets one free first fitting.',
      'Speed helps with Mountain Express. Luck fills the gilded Codex faster. Value can beat both on a busy belt. Swapping costs 5% of the line price, rounded up. Ascending clears sockets with the tower.'
    ] },
    { id: '2026-12-15-mode-cleanup', date: 'Dec 15, 2026', title: 'Retired modes and refunds', items: [
      'We removed the Farm, Critter Ranch, Fishing and Casino from the game. Older saves still get the one-time refund for Farm Coins, Shells, Farm Crate keys and level progress on login.'
    ] },
    { id: '2026-12-15-map-view', date: 'Dec 15, 2026', title: 'World map', items: ['Panning the map now loads the area you’re looking at.'] },
    { id: '2026-12-15-bsm-arcade', date: 'Dec 15, 2026', title: '🧟 The Basement: Arcade Survival Overhaul', items: [
      '💀 Power-Up Drops: enemies drop Insta-Kill, Double Scrap, Overdrive (+50% fire rate & +25% speed), Kaboom! Nukes and Full Medkits right in the arena.',
      '🔥 Kill Combo & Chain Rounds: chain rapid kills up to ×2.5 Scrap, track the last stragglers with the target radar, and auto-chain straight into the next round (or toggle Chain off to pause).',
      '⚡ Spend Scrap at Pack-a-Punch to upgrade your weapon up to Tier III (+135% dmg, +45% fire rate).'
    ] },
    { id: '2026-12-15-deepworks', date: 'Dec 15, 2026', title: '⛏ Deepworks • Prison Mine', items: [
      'Open Deepworks in the mine to switch charged strikes, train three flying companions and build your pickaxe skill tree. Redistribute points for free.',
      'Mine glowing targets for triple charge and pick XP. Every miner helps crack the server geode for a minute of double Tokens. Your build survives Prestige.'
    ] },
    { id: '2026-12-15-purr2', date: 'Dec 15, 2026', title: '🐾 Purr Tycoon: Synergies, Breeds & Thousand Paws', items: [
      '🤝 Synergy upgrades (Vol. I at 15 & Vol. II at 75 of paired units) link units together with cross-production bonuses.',
      '🐈 Breed Specializations unlock at 15 Alley Cats + 1 of a unit, doubling Alley Cats and boosting that unit per Alley Cat owned.',
      '🔴 Thousand Paws (+0.1 per non-pointer unit, ×5 / ×10 / ×20) scales Laser Pointers and petting together, plus 5 new petting tools and 5 achievements.'
    ] },
    { id: '2026-12-15-express', date: 'Dec 15, 2026', title: '🚂 Mountain Express', items: [
      'Open Goals (J) after building a line. Take a steady delivery or race the summit train for double pay. Upgrade your droppers and belts or use Overdrive to beat the clock.',
      'Sales still pay normally. Stay online to load the train. A new contract opens ten minutes after departure.'
    ] },
    { id: '2026-12-15-purr1', date: 'Dec 15, 2026', title: '🐱 New: Purr Tycoon', items: [
      '🐱 Press 4 (or Travel → Purr Tycoon) for a cosy clicker: pet the big cat for purrs, adopt Laser Pointers, Alley Cats, Cardboard Boxes, Cat Cafés and 4 more tiers that purr for you, even while you are away (at your offline rate).',
      '🎁 Upgrades double each unit at 1, 5, 25, 50, 100, 150 and 200 owned; petting tools, treats and Yarn Balls (stronger with every achievement: +4% Affection each).',
      '✨ Catch the Golden Laser Dot when it bounces by: Lucky purrs, Zoomies (×7 production) or Laser Frenzy (×777 petting). Buffs multiply when they overlap.',
      '🏆 42 achievements to start with. More depth (synergies, Nine-Lives Ascension, minigames) is coming in stages.',
    ] },
    { id: '2026-12-15-retire', date: 'Dec 15, 2026', title: '🪦 Farm, Fishing and the Casino have closed', items: [
      '🪦 The Farm, the Fishing Lake and the Casino are retired, so the game can focus on your tower, the Mine, the Basement and Parkour. Their doors, buttons and hotkeys are gone.',
      '🏙️ Farm Mastery and Angler Mastery no longer add to tower sales, and the Farmers and Anglers leaderboards are closed.',
      '💵 Refund (once, on your next login): leftover 🪙 Farm Coins and 🐚 Shells become cash (1 second of your tower production per 100, up to 2 hours), every 🌾 Farm Crate key becomes a Common Crate key, and you get 1 Rare Crate key per 10 Farm or Fishing levels.',
      '💾 Your farm and fishing progress is kept in your save, just not playable.'
    ] },
    { id: '2026-12-14-mobile', date: 'Dec 14, 2026', title: '📱 Better on phones', items: [
      '📱 The ⛶ ☰ 💬 buttons moved to the top-right corner: they no longer cover your cash panel or the mine / Basement / casino counters.',
      '📱 Mode panels (mine, Basement, casino, farm, fishing) are bigger and readable on phones, sit below the counters and scroll instead of hiding under the action buttons.',
      '📱 Parkour and fishing buttons sit beside the action buttons in landscape; the Basement health bar is back on screen in portrait; fishing tells you to tap instead of click.',
      '⚡ Auto graphics now starts phones, tablets and weak graphics chips on Medium: smoother and cooler phones. Pick High in Menu → Graphics if yours can take it.',
    ] },
    { id: '2026-12-14-codex', date: 'Dec 14, 2026', title: '📖 The Ore Codex', items: [
      '📖 New Ore Codex (Tower panel → 📖 Codex, or Menu): every tower ore of every floor set and its ✨ gilded variant. Ship an ore to discover it; unknown ones wait as dark ??? slots.',
      '★ Each ore earns up to 5 mastery stars (1K / 100K / 10M / 1B / 100B shipped). All 5 grades of a family at ★3: +2% value for that family.',
      '🎁 Every floor set is a Codex page: 10%, 25%, 50% and 95% of a page pay crate keys, a ⭐ Prestige Star and a 🌈 Mythic key, once each. The Codex is kept through Ascension.',
    ] },
    { id: '2026-12-14-juice', date: 'Dec 14, 2026', title: '✨ Juicier tower: rolling cash, shimmering buttons, floor and medal effects', items: [
      '💵 Your cash counter now rolls up smoothly, and big one-off gains (vault, rewards, wins) make it pulse gold.',
      '🎵 Quick purchases climb the scale: every buy within 1.5 s rings a semitone higher (up to an octave), held buys too.',
      '✨ A button, console or Lines-menu row shimmers once the moment you can afford it.',
      '🏗️ Building a floor sweeps a band of light up the glass, its ceiling lights flicker on and a rising chord plays. Every 10th floor fires a gold beacon from your roof.',
      '🏅 New Floor Medals fly from you to their slots on the tower walls; Diamond medals keep the big fanfare.',
    ] },
    { id: '2026-12-14-ascend', date: 'Dec 14, 2026', title: '⭐ Bigger Ascensions: bonus Stars, run report and a ceremony', items: [
      '⭐ Ascending now pays bonus Stars for how far your run got: +1 for every 1000x cash earned this run and +1 per 10 Floor Medals on this run\'s floors (up to +50% of the normal payout). The Tower panel (V) shows "Ascend now: +X ⭐" live and what gets you the next one.',
      '📜 After every Ascension you get a run report: run time, cash earned, medals, every Star you got (base, bonus, run milestones) and your time to floor 10 / 25 / 50 against your last run and your personal best.',
      '🌟 Ascending is a moment now: a flash, a rising fanfare and a beam of light from your tower into the sky that everyone nearby can see.',
    ] },
    { id: '2026-12-14-vip', date: 'Dec 14, 2026', title: '🎩 Tower VIPs and ✨ Shiny Droppers', items: [
      '🎩 VIPs now visit your tower while you play: every few minutes one waits by the elevator on one of your floors. Walk up and press E. Big Spender pays 90 s of that floor\'s income, Prospector makes the floor\'s ore ×5 more likely to be gilded for a minute, Inspector upgrades a machine for free, Locksmith might hand you a crate key.',
      '🎩 Up to 3 VIPs wait for you, so you never miss one by being busy. They don\'t pile up while you\'re offline.',
      '✨ Every dropper you buy or upgrade has a 1 in 400 chance to turn Shiny: +25% drop rate and a rainbow band. The whole server hears about it! Shinies found is in Stats and has its own achievement.',
    ] },
    { id: '2026-12-14-goal', date: 'Dec 14, 2026', title: '🎯 Next goal and richer sales', items: [
      '🎯 A new Next goal line under Next floor shows the cheapest thing left to buy in your tower (a machine level, an Ore Upgrader or a new line) and how long until you can afford it. Click it for the Tower panel.',
      '💰 Higher lines sound and look richer: their ore glows brighter, their Export Docks pop more and bigger coins and ring a higher ka-ching. Gilded ore sparkles when it sells.',
    ] },
    { id: '2026-12-14-run', date: 'Dec 14, 2026', title: '🏁 Run milestones', items: [
      '🏁 Every run now has its own milestones: reach floor 5, 10, 25 and every 25 floors after that, and have 10 → 2000 lines standing. Each pays a crate key, and every 50th floor also pays ⭐ 1 Prestige Star.',
      '🔁 They start over every time you Ascend, so rewards keep coming after an Ascension. Progress shows in the Tower panel (V).',
    ] },
    { id: '2026-12-14-away', date: 'Dec 14, 2026', title: '👋 Welcome-back report and 📅 event calendar', items: [
      'When you log in after a while, a report shows what your tower did while you were away: cash, ore shipped, Great Works points and keys. One button collects your Tower Core vault.',
      'New 📅 Event calendar (Menu → Event calendar): the next world event and what it will be, the Scrap Titan\u2019s next attack and when the new day starts.',
    ] },
    { id: '2026-12-11a', date: 'Dec 11, 2026', title: '🎨 A cleaner look', items: [
      'The whole world has one clean, stylized look: smooth colours instead of photo textures, a clear sky, softer tower floors and a tidier mine with round ore spots.',
      'A lighter screen: the places (Mine, Basement, Farm, Casino, Fish, Run, Works, Raid) sit under one 🧭 Travel button, News and Feedback are in the Menu, and hotkeys show when you hover a button.',
      'Chat fades away while nobody is talking (hover it or press Enter), and the leaderboard starts folded (Tab shows every board).',
      'New icons everywhere in the menus and panels, all drawn in one style.',
      'You no longer see your own nametag, and other players\u2019 tags are smaller.',
    ] },
    { id: '2026-12-06b', date: 'Dec 6, 2026', title: '🚪 Portal doors in your tower', items: [
      'Six doors now line the front wall of your tower’s ground floor: Prison Mine, Basement, Farm, Casino, Fishing Lake and Sky Run.',
      'Walk up and a door swings open onto a portal: a live window into that place. Move around and the view shifts like a real doorway.',
      'Walk into the portal (or press F) to go there.',
      'Your hand and pickaxe got a makeover too: a rounder hand, and a proper pickaxe that points at what you mine.',
    ] },
    { id: '2026-12-06a', date: 'Dec 6, 2026', title: '🌿 The world comes alive', items: [
      'Townsfolk stroll the sidewalks and the hub plazas. Walk up to one and they stop and wave.',
      'Pigeons peck around the Capital and the streets, and scatter with a flutter when you run at them.',
      'Bird flocks circle overhead and butterflies flit about by day; at night fireflies glow and bats come out.',
      'Every place has its own air now: dust in the Mine and inside towers, embers in the Basement, gold sparkles in the Casino, gulls and sea spray at Fishing, birds and butterflies on the Farm.',
      'Too busy for your computer? Menu → Settings → Ambient life turns it off (it also thins out on lower graphics).',
    ] },
    { id: '2026-12-05a', date: 'Dec 5, 2026', title: '🏃 Smoother movement', items: [
      'Other players glide smoothly instead of stepping, even on a shaky connection.',
      'Walking has a bit of weight now: you speed up and slow down over a split second instead of snapping.',
      'First person: a light head bob in step with your footsteps, a wider view while sprinting, a small lean when you strafe and a springy dip when you land. Turn it off in Menu → Settings → Camera motion.',
      'Pressing Space just before you land now jumps again instead of ragdolling you (double-tap in the air still ragdolls).',
      'Fewer hitches: the game prepares its shaders in the background right after you log in.',
    ] },
    { id: '2026-11-29a', date: 'Nov 29, 2026', title: '📦 New props everywhere', items: [
      'Streets: fire hydrants, traffic lights and bollards at the crossings. Tower yards: fuel drums, plank and brick stacks, bushes by the door; tower floors: spare parts and fuel drums.',
      'The Mine camp has lit torches, a grindstone, an ale keg, tools and a stack of gold bars. The Casino has a cabinet, a shelf of coins and standing lamps. The Farm has planks, an axe, a saw and a chair by the fire.',
      'Fishing islands, the Parkour Park, the Capital market and the Basement (Scrapworks, Magma Forge, Neon Grid, Bone Citadel) got new decorations too. Raid supply drops are now sci-fi chests and Collector Pad loot is sci-fi crates.',
    ] },
    { id: '2026-11-27e', date: 'Nov 27, 2026', title: '📷 Parkour cameras', items: [
      'Parkour has six camera views: first person, behind, over the shoulder, far chase, high view and a front view to look at yourself. Press V or F5 to switch (Shift goes back), or tap 📷 on a phone. Your choice is remembered.',
    ] },
    { id: '2026-11-27d', date: 'Nov 27, 2026', title: '🎨 New icons and sounds', items: [
      'The toolbar and your cash counter have colourful new icons; the Menu, close buttons, minimap zoom and phone buttons got new icons too.',
      'New sounds for clicks, menus, tabs, coins, level-ups, achievements, quests, crates, purchases and Ascending.',
      'Parkour: real checkpoint flags (red, then green), FINISH signs, diamond gems and a dressed-up Parkour Park.',
      'Mine camp ore piles and bar stacks, casino gold, farm logs and harbour crates, barrels, rope and a bucket.',
      'Tower floors now hum with real factory machinery and a soft money trickle that grow with how many droppers run on your floor.',
    ] },
    { id: '2026-11-27c', date: 'Nov 27, 2026', title: '🏃 NEW MODE: Parkour', items: [
      '🏃 Press 8 (or 🏃 Run on the toolbar) for the Parkour Park: walk into a portal or press I for the menu.',
      '🗺️ 40 courses in 5 worlds (🏙️ Rooftop Run, 🏭 Rust Works, ❄️ Frostpeak, 🌋 Ember Spires, 🌌 Starlight Rift). 3 ⭐ each: finish, beat the star time, find all 3 💎 gems.',
      '🦘 Learn moves as you go: Double Jump (1-4), Wall Jump (1-8), Dash that smashes glass (2-8), Glide (3-8) and Grapple (4-8). Moving platforms, crumbling bridges, conveyors, ice, bounce pads, phase blocks, fire jets and more.',
      '⏱️ Time Trials with 🥉🥈🥇 medal times and a top-10 board, and the 🗼 Endless Spire: a climb that never ends (3 hearts, best height on the board).',
      '🪙 Run Coins buy upgrades (speed, jump, air control, coin magnet, dash, glide, grapple, hearts) and parkour-only cosmetics (never in crates).',
      '🏙️ Runner Mastery: every star, medal and Spire metre lifts your tower sales. New 🏃 Runners leaderboard, 🏃 HUD chip and Parkour achievements.',
    ] },
    { id: '2026-11-27b', date: 'Nov 27, 2026', title: '🔥 Basement perks doubled', items: [
      '🔥 Every Basement perk (Perks → Basement) can go twice as high now: Firepower 60, Plating 30, Scrap Magnet 60, Deadeye 20, Light Boots 20, Key Magnet 16, Field Medic 10, Tower Link 50.',
      '🔥 Boss Cores: +5 for every new 5-floor record (B5, B10, B15...) instead of 1 per boss. Floors you already beat were paid out: check your cores!',
    ] },
    { id: '2026-11-27a', date: 'Nov 27, 2026', title: '🎣 Faster Fishing', items: [
      '⏱️ Fish bite about twice as fast (the wait before a bite is halved; Fishing Speed still cuts it further).',
      '📈 Fishing levels need much less XP, especially from level 15 on (level 60 needs about a quarter of the old total). Your XP is kept, so you may jump up a few levels right away.',
    ] },
    { id: '2026-11-25c', date: 'Nov 25, 2026', title: '🧗 Sky Climb: real falls', items: [
      '🧗 Stepping off a platform on the Sky Climb now always makes you fall. You no longer snap straight down onto a platform below; you drop onto it (lifts going down still carry you).',
    ] },
    { id: '2026-11-25b', date: 'Nov 25, 2026', title: '🎣 Fishing fights back', items: [
      '🎯 Hooking a fish now starts a FIGHT: a ring closes on a key (A, D, W, S or Space; tap the buttons on a phone). Press it while the ring is on the target.',
      '✨ Perfect hits give +5% XP and Shells each, +25% more when every hit is perfect. Miss more than your 🧵 line allows and it snaps (a spare miss at Fishing level 20 and 45).',
      '🏆 Trophies and 💰 treasure fight longer and faster; later islands are quicker too. Sea creatures still jump straight out.',
      '🎣 A new rod that bends: wind-up and whip on the cast, nibbles, a deep bend on the bite, a spinning reel, and your catch flies out of the water into your hands.',
    ] },
    { id: '2026-11-25a', date: 'Nov 25, 2026', title: '🎣 Fishing grows your tower', items: [
      '🏙️ Angler Mastery now works like the farm and the Basement: +2% tower sales per Fishing level (slower after level 26, about +95% at level 60).',
      '🏆 Every trophy fish tier you catch (bronze, silver, gold, diamond) adds another +1% tower sales: up to +80%.',
      '🎣 New 🎣 chip on the HUD and a new 🎣 Anglers leaderboard (Fishing level, fish caught, creatures slain, trophies).',
    ] },
    { id: '2026-11-24c', date: 'Nov 24, 2026', title: '🎣 Fishing', items: [
      '🎣 NEW MODE: Fishing (key 7, menu I). Cast at the water, wait for the wake and the splash, then click to reel in: fish, 💰 treasure, 🏆 trophies or 🦑 sea creatures that climb out and attack (right click throws your 🔱 harpoon, it pierces 3).',
      '⛵ Four islands: ⚓ Driftwood Harbor, 🌿 Mudreed Marsh (rain, junk, drifting 🔆 Hotspots, the Rigger), 🪷 Lilyglass Lagoon (12 trophy frogs, bronze to diamond with pity) and 🌋 Ember Caldera (lava fishing with lava rods, fire trophy fish and three bosses).',
      '📈 Fishing levels 1-60 (+1 Health, +0.5 Fishing Speed and +1% tower sales per level). Stats: Fishing Speed (capped per island), Sea Creature, Double Hook, Treasure and Trophy Chance, Wisdom.',
      '🛠️ 10 rods, 6 armor sets, 5 equipment sets (necklace, cloak, belt, gloves), charms, 6 pets that level with you, rod parts (hooks, lines, sinkers) and 7 baits. Buy them with 🐚 Shells and materials; collections unlock the recipes.',
      '🧭 Recruit 7 crewmates through quests for permanent stats and boat routes; 📖 the Bestiary gives Health; 🛟 Net Buoys fish while you are away. Weather changes every 10 minutes and an event (🦈 Fin Frenzy, 👻 Ghost Tide, ❄️ Deep Freeze) runs every 4 hours.',
    ] },
    { id: '2026-11-24b', date: 'Nov 24, 2026', title: '🏗️ Great Works need floors', items: [
      '🏗️ Great Works stages are now built with floors: every tower floor anyone on the server builds counts for all three Works. The Sky Spire comes first, the Grand Railway and the Star Forge need more.',
      '📈 Longer road: stage 50 needs tens of thousands of floors from the whole server. Every stage already finished stays finished.',
      '🔢 New stat: total floors built (all runs), separate from the floor you are on now. Ascending never takes it away. See it in the Tower panel (V) and Great Works (L).',
      '🏅 Points from your profit share, mining and the Basement still raise your builder rank; stage rewards go to everyone who has built a floor.',
    ] },
    { id: '2026-11-24a', date: 'Nov 24, 2026', title: '⛏️ Prestige keeps your Shards', items: [
      '🌟 A mine prestige no longer wipes your Shards: it only costs its price, the rest stays.',
      '⛏️ New rank quota: every rank-up (and the prestige at Z) also needs a number of blocks mined since the last one (shown next to the Shards on the mine panel). Extra blocks carry over.',
      '✨ "Upgrade everything" now also adds every line’s missing Ore Upgraders (cheapest first), after filling empty floors and before the +1 upgrades.',
    ] },
    { id: '2026-11-23a', date: 'Nov 23, 2026', title: '⬆️ Upgrade everything', items: [
      '⬆️ "Upgrade everything" in the Tower panel now also buys lines on floors that have none yet (cheapest first, as far as your cash goes), then upgrades the rest.',
    ] },
    { id: '2026-11-22c', date: 'Nov 22, 2026', title: '🗺️ Basement rooms', items: [
      '🗺️ Every Basement floor now builds its own room: from cramped 18 m rooms to vast 32 m halls, in shapes like L-halls, twin halls joined by doorways, ring halls, octagons, zig-zag halls, crossroads, four chambers and long halls.',
      '🌋 Zone hazards run through the new rooms as rivers, pools and moats; the zones’ hand-made rooms still turn up now and then.',
      '👾 Bigger rooms hold more enemies, smaller rooms fewer. Boss rooms are big and open.',
    ] },
    { id: '2026-11-22b', date: 'Nov 22, 2026', title: '🔫 Basement 2.0', items: [
      '🗺️ Ten zones, ten floors each: Scrapworks, Flooded Sewers, Graveyard Crypt, Fungal Grotto, Alien Hive, Frost Vault, Magma Forge, Neon Grid, Bone Citadel and the Void Rift. Every zone has its own look, its own room layouts and its own enemies.',
      '👾 32 brand new enemies with new models and new tricks: pouncing hounds, slimes that split, burrowing eels, ghosts that fade through walls, blinking vampires, one-eyed snipers, freezing turrets, lava slugs, a skeleton legion and more.',
      '👑 A unique boss on every 10th floor (B10 to B100), each with three phases and its own attacks: charges, shockwaves you jump over, sweeping laser beams, meteor rain, burrowing, shields you break by killing its guards. Red marks on the floor show where an attack will land.',
      '⚠️ Floor hazards: water slows you, ice is slippery, sludge, lava and the void burn while you stand in them. Jump over them!',
      '🔁 Boss replays: Armory → Floors & bosses lets you fight any boss you have beaten again. Your saved floor stays put; each boss drops its key once a day.',
      '🔫 Seven new guns: Rail Lance (B15), Hornet Minigun (B25), Dragon’s Breath flamethrower (B35), Cryo Caster (B45), Swarm Pod homing rockets (B55), Buzzsaw Launcher (B65) and the Void Ray (B80).',
      '🏅 Gun kill tiers: every gun counts its own kills. Bronze 100, Silver 500, Gold 2,000, Diamond 7,500 and Mythic 25,000 kills each give +10% damage and +10 more Damage upgrade levels; Mythic unlocks the gun’s Mastery. Your old kills already count.',
      '🎨 Gun variants: beat the bosses on B10, B30, B50, B70 and B90 to unlock two new variants each (Blaze Revolver, Scrapstorm SMG, Thunderclap Scattergun, Cluster Thumper, Glacier Lance, Hive Pod, Magma Minigun, Twin Reaper, Void Coil, Singularity Ray).',
      '📜 Bounties now ask for any enemies, golden Elites and hazard floors instead of the old enemy types.',
    ] },
    { id: '2026-11-19f', date: 'Nov 19, 2026', title: '🌾 Farm Crates', items: [
      '🌟 Prestiges now reset your money: a mine prestige sets your Shards to 0, and ascending your tower empties the Tower Core vault too (cash already went back to $500).',
      '🌾 Farm Mastery: every farm level now boosts what your tower sells (+2% per level up to level 26, then a bit more each level), like mine ranks and Basement floors.',
      '🔫 Basement: getting knocked out now restarts the floor you were on instead of sending you back to the last 5-floor checkpoint.',
      '🌾 New Farm Crate! Every new farm level gives a key (two on every 5th level), and big hauls to the 🎪 Capital market can drop one too.',
      '🎁 Inside: Farm Coins (up to a 🌽 Bumper Harvest), every crop ripening at once, full coops, free animals, free farmhand training, farm XP, and now and then a cosmetic.',
      '🐔 Farms that started empty now get their starter chicken and 🪙 60 Farm Coins.',
    ] },
    { id: '2026-11-18t', date: 'Nov 18, 2026', title: '🏙️ Brand-new tower cosmetics', items: [
      '🏙️ Every tower piece was redone: glass, neon and floors now come in patterns (fades up the tower, stripes, bands) and animations (tides, chasers, twinkles), in 18 palettes.',
      '🏛️ 10 new rooftops: Crown, Lighthouse (with a turning light), Pagoda, Rocket, Castle, Ferris Wheel, Globe, Water Tower, Giant Gem and Flagpole.',
      '🔆 Beacons come in 8 shapes (orb, cube, diamond, crystal, halo, twin orbs, flame, sky beam); banners in split, striped, emblem and royal styles; name signs get an icon and a coloured plate.',
      '🔦 New slot: Searchlights on your roof corners (spotlights, sweepers, crossbeams, lighthouse beams, party lights).',
      '🏅 Milestone cosmetics are now yours the moment you reach the milestone: no more clicking to claim. Your equipped tower pieces moved to the new pieces at the same point of the climb.',
    ] },
    { id: '2026-11-18p', date: 'Nov 18, 2026', title: '👆 Hold to buy, tidier floors and a Playtime board', items: [
      '👆 Hold click on a tower button to keep buying. It starts slow; the new ⭐ Quick Fingers perk (8 levels) speeds it up to about 17 buys a second.',
      '🏭 Lines fill your floor one column at a time, so the consoles stand in straight rows. Your lines moved to match and kept everything.',
      '🏷️ Each button shows what it changes under its price, and the line sign shows its Mk and how much it earns per second.',
      '📋 The Lines Menu perk now costs ⭐ 15 (you keep it if you already own it).',
      '⏱️ New ⏱️ Playtime leaderboard (Tab): who has played the longest.',
      '☁️ Clouds no longer drift through tall towers.',
    ] },
    { id: '2026-11-16l', date: 'Nov 16, 2026', title: '🎮 A HUD for every mode', items: [
      '🎮 The farm, the mine, the Basement, the casino and the Sky Climb each have their own HUD at the bottom of the screen with what matters there: what you carry, your backpack, the floor and enemies, your bet, your climb time and checkpoint. The tower panel stays in the world.',
      '🧺 Farm: you can only pick up as many eggs as your hands (or vehicle) hold. A full load shows in red, and the eggs stay on the ground until you have room.',
    ] },
    { id: '2026-11-16k', date: 'Nov 16, 2026', title: '🐔 One big chicken yard', items: [
      '🐔 Your farm now has one big area per animal: a chicken yard, a duck pond, a goat pen, a cow pasture and a sheep field. Each opens at its farm level.',
      '🪧 Grow an area by adding animals at its sign, up to 30. Every animal lays on its own, so more animals means more eggs (or milk, or wool) on the ground.',
      '🪙 Had several coops? They were merged into these areas, with the Farm Coins you spent on extra coops paid back.',
    ] },
    { id: '2026-11-16j', date: 'Nov 16, 2026', title: '🖥️ A cleaner graphics menu', items: [
      '🖥️ Menu → Graphics is rebuilt: pick a preset (Auto, Low … Extreme, or 🔥 Max) and every option below shows what it really is set to. Change any one and you are on ✏️ Custom.',
      '🎨 Brightness, colour and field of view moved to their own Look section: presets never change them. If you had changed settings before, they carried over as Custom.',
    ] },
    { id: '2026-11-16i', date: 'Nov 16, 2026', title: '🎵 Real music + hands-on farming', items: [
      '🎵 A brand-new soundtrack: real music loops with a playlist for each place (the world by day and by night, the mine, the Basement, the farm, the casino and up on the Sky Climb). Tracks crossfade as you move around.',
      '🐔 Farm pens are now real yards: buy animals one at a time at each pen’s 🪧 sign (up to 10), watch them wander, and every one of them lays eggs (or milk, or wool) on the ground. Walk over them to pick them up.',
      '🧺 What you pick up and harvest goes into your arms (or your vehicle) first. Walk to the 🏪 stand and click it to sell what you carry.',
      '🚜 Own a tractor? Drive it over your fields: it harvests ripe plots, plants your chosen seed in empty ones and waters the rest as you pass.',
    ] },
    { id: '2026-11-16h', date: 'Nov 16, 2026', title: '🧗 A new Sky Climb every day', items: [
      '🧗 The Sky Climb is now built from 11 modular sections, and every day it picks 5 of them in a new order. Same course for everyone that day.',
      '✨ 5 new sections: 🗿 Pillars (tiny posts), 🎢 Swingers (platforms that swing along the path), 🛟 Bobbers (bob up and down), 💡 Blinkers (every other tile is on) and 〰️ Switchbacks (steep hops in and out).',
      '🏆 New 🧗 Climbers leaderboard: Sky Climbs beaten, plus who beat today’s course and today’s best time. ⏱️ Best times now count for today’s course only.',
    ] },
    { id: '2026-11-16g', date: 'Nov 16, 2026', title: '🧗 Sky Climb fix', items: [
      '🧗 No more getting pulled back down on the Sky Climb without falling. Platform edges are friendlier: you can stand right on the edge instead of sliding down the side, you pull yourself up onto ledges just above your feet, and you can still jump a split second after stepping off.',
      '🛡️ The Titan’s attacks can’t reach you up on the climb, and if the game corrects your position you land on the platform under you.',
    ] },
    { id: '2026-11-16f', date: 'Nov 16, 2026', title: '🎨 Colour-coded buttons', items: [
      '🎨 Every tower button is now the same push button, colour-coded by what it upgrades: 🏭 orange Dropper, ✨ purple Ore Upgrader, ➕ cyan new upgrader, 📦 yellow Export Dock, each with its icon on top.',
    ] },
    { id: '2026-11-16e', date: 'Nov 16, 2026', title: '🔘 New tower buttons', items: [
      '🔘 The upgrade desks in your tower are now chunky factory machines with real push buttons (still green when you can afford it, red when you can’t, gold when maxed).',
      '🕹️ Line desks get a lever, the line-for-sale kiosk a traffic light and Build Floor orange warning posts.',
    ] },
    { id: '2026-11-16d', date: 'Nov 16, 2026', title: '🎛️ Crank the graphics', items: [
      '🎛️ Lots of new Advanced graphics options (Menu): shadow distance, edges and update rate, Ultra ambient occlusion, prop draw distance, surface detail, sharpening, colour, brightness, field of view, clouds and dynamic resolution.',
      '🔥 Push it further: render scale up to 300%, view distance up to 300%, 16K shadows, strong bloom, FPS limits up to 240.',
      '🔥 One button, "Crank everything", sets Extreme with every option near the top. Too slow? ↺ Reset advanced.',
    ] },
    { id: '2026-11-16c', date: 'Nov 16, 2026', title: '✨ A fresh look', items: [
      '✨ New look for the HUD: glass panels, one toolbar dock that lights up, raised buttons that press down, smoother menus and toasts, and a new cursor.',
      '📦 The Basement has ammo crates, barrels and practice targets in its corners.',
      '🛠️ Fixed: props in the mine and the Basement could stay invisible after coming in from the world.',
    ] },
    { id: '2026-11-16b', date: 'Nov 16, 2026', title: '🏡 Neighbourhoods, cars and a new pickaxe', items: [
      '🚗 Cars are parked along the streets, and houses with gardens fill some of the lots beside the roads.',
      '⛏️ A new pickaxe model in the mine (its head still shows your pickaxe tier), and the miners now have a camp: tent, camp fire, anvil bench and a woodpile.',
      '🚜 The farm’s Small Tractor, Combine and Mega Tractor have new models.',
      '🌾 Hay bales and pumpkins on the farm, plus a farm dog, a cat and some bunnies.',
    ] },
    { id: '2026-11-16a', date: 'Nov 16, 2026', title: '🔑 Password recovery', items: [
      '🔑 Every account can have a recovery code. Forgot your password? Login screen → “Forgot your password?” → your name, the code and a new password.',
      '🔒 Make your code (or a new one) and change your password in Your Base → Account security. Both ask for your current password.',
      '⚠️ Already playing? You don’t have a code yet: make one now so a forgotten password can never lock you out.',
    ] },
    { id: '2026-11-15e', date: 'Nov 15, 2026', title: '🔫 New Basement guns', items: [
      '🔫 All five Basement guns have new models (Kenney Blaster Kit): the Revolver, Buzz SMG, Scattergun, Thumper Launcher and the Storm Coil with its glowing core.',
      '🎯 How they shoot is unchanged.',
    ] },
    { id: '2026-11-15d', date: 'Nov 15, 2026', title: '🌅 A livelier world', items: [
      '🌅 A painted sky with clouds that changes from day to sunset to a starry night.',
      '🛣️ Streets have street lights, power lines, road signs, dumpsters and the odd roadworks.',
      '🏭 Empty lots along the roads have water towers, windmills, fuel tanks, shipping containers, solar farms and small factories.',
      '⛏️ The mine has timber supports, a treasure chest, barrels and a banner.',
    ] },
    { id: '2026-11-15c', date: 'Nov 15, 2026', title: '🏭 New machine models', items: [
      '🏭 Droppers are now tall factory hoppers, Export Docks have a round intake hopper and Ore Upgraders are scanner gates (Kenney Factory Kit).',
      '✨ Level bands, gems, ore colours, gears, lights and the upgrader scan ring all still show which machine is which.',
    ] },
    { id: '2026-11-15b', date: 'Nov 15, 2026', title: '🎨 Real textures & props', items: [
      '🎨 Every machine, wall and prop now has real photo-scanned surface detail (metal plate, painted plaster) instead of flat plastic.',
      '🎰 The Casino got a patterned carpet, dark wood panelling, a lounge with sofas and armchairs, a bar table with stools and plants.',
      '🌾 The Farm has tilled soil, barrels, compost bags, a ladder, a watering can, tools and a picnic table. 🌲 Trees have bark.',
      '🏭 Every tower has a factory yard: silos, machines, pipes and crates, with warning lights by the door. Factory machines and screens inside too (Kenney Factory Kit).',
      '🏙️ Tower floors have tool chests, metal racks, fire extinguishers and oil tins. ⛏️ The mine has a little miners’ camp. 🔫 The Basement has concrete panel walls and a tread-plate floor.',
    ] },
    { id: '2026-11-15a', date: 'Nov 15, 2026', title: '⚔️ Raids & base defence', items: [
      '💰 While you are online your tower drops a Cash Crate on its Collector Pad (the gold ring in front of the Tower Core) every 3 min. Walk onto it to bank them.',
      '🏃 Sneak into someone else’s tower, grab a crate off their pad and run it out the front door to keep it. Banked cash is never at risk, and crates go into your vault when you log off.',
      '🚪 Laser Doors keep everyone but you and your guild out. ⚡ Blasters (Q, or ⚡ on touch) shoot doors down, and zap raiders inside your tower: 3 hits send them home and the crate goes back.',
      '📦 Supply Drops fall into the Capital every few minutes (orange on the map): first one there takes it.',
      '🔒 Raids unlock at level 10. Open ⚔️ Raid in the toolbar.',
    ] },
    { id: '2026-11-14k', date: 'Nov 14, 2026', title: '📱 Phone fixes', items: [
      '📱 The login page scrolls on phones and the username box sits near the top.',
      '📱 The ☰ menu scrolls (and uses 6 columns in landscape), so every button is reachable. Menus scroll too.',
      '📱 The world event banner is small on phones and no longer covers the buttons.',
      '⛶ Full screen: the first tap hides the browser bar (Android), or tap ⛶. On iPhone: Share → Add to Home Screen opens the game without the URL bar.',
    ] },
    { id: '2026-11-14j', date: 'Nov 14, 2026', title: '🚜 Farm 2.0: from farmer to tycoon', items: [
      '🐾 Critters have retired. Working critters became hired farmhands with the same job; the rest were refunded in Farm Coins. Your Critter Index bonus stays.',
      '🚜 Field equipment: Hoe, Push Seeder, Small Tractor, Combine, Mega Tractor. One click plants, waters or harvests a whole sweep of plots (up to 30), and you drive the tractor around your farm.',
      '👷 Hire farmhands with Farm Coins (farm level 6), train them, and build a bigger Bunkhouse. New job: 🚛 Driver, who trucks barn goods to the Capital market while you are away (15% wage).',
      '🏪 Your roadside stand now buys eggs and cheap produce at 60%. Everything else has to be hauled to the 🎪 Capital market: batch your trips!',
      '🧭 Three eras: Manual Farmer, Mechanized Hauler, Automated Tycoon. The Farm menu shows yours and what to aim for next. New farms start with a chicken coop and 🪙 60 seed money.',
    ] },
    { id: '2026-11-14i', date: 'Nov 14, 2026', title: '🚀 Same looks, about half the work', items: [
      '🌑 Soft baked shadows under every machine and along the foot of every tower wall. They replace the real-time ambient occlusion, which drew the whole world a second time every frame.',
      '⚡ Machines, the Capital decor and the trees are now drawn in big batches: about half as many draw calls per frame, on every graphics setting.',
      '⚡ Grass tufts, bushes and flowers far away (too small to see) are skipped. Extreme uses 4x anti-aliasing instead of 8x.',
      '🎛️ Want the old real-time ambient occlusion anyway? Menu → Settings → Graphics → Advanced → Ambient occlusion (it now runs at half resolution).',
      '🌷 The planters in the Capital show their soil again.',
    ] },
    { id: '2026-11-14h', date: 'Nov 14, 2026', title: '⚡ Smoother frames', items: [
      '⚡ Towers behind you are no longer drawn, and shadows are only redrawn when something needs it: about a third less work per frame.',
      '⚡ Render scale Auto now lowers the resolution a little while the game is slow (and raises it again when it is smooth) before it drops your graphics quality.',
      '🔋 New in Menu → Settings → Graphics: FPS limit (120 / 60 / 30). 30 FPS saves a lot of battery on phones and laptops.',
    ] },
    { id: '2026-11-14g', date: 'Nov 14, 2026', title: '📱 Better phone controls, graphics options', items: [
      '📱 Phones and tablets: put your thumb down anywhere on the left side and the walking stick appears under it. Push it a little to walk slowly, all the way to walk, past the ring to sprint, in any direction.',
      '📱 Hold the fire / mine button and slide your thumb to aim at the same time. Tap casino tables and ranch things to use them, pinch to zoom the camera out to third person.',
      '📱 New phone buttons: ☢️ Nuke in the mine, ⏫ back to the top of the mine, 📷 camera, ▲▼ tower floors. Menu → Settings → Controls sets the button size and vibration. The mine panel no longer covers the buttons.',
      '🎛️ Extreme graphics runs much faster (it was drawing at 4K). Menu → Settings → Graphics → Advanced lets you set anti-aliasing, ambient occlusion, shadows, view distance and bloom yourself.',
      '🐛 The Momentum bar no longer stays on screen after you leave the mine.',
    ] },
    { id: '2026-11-14f', date: 'Nov 14, 2026', title: '⚡ Faster game, saved logins, Windows app', items: [
      '⚡ Much smoother: shaders now compile in the background (no more freezes while loading in), and the world draws about a third of the triangles it used to (street props only near you, painted manholes, lighter shadows).',
      '🔑 No more automatic log-in when you open the site: your browser can now save your username and password and fill them in for you.',
      '🖥️ Download the game for Windows from the login screen: same game, same account, its own window.',
      '📰 The latest updates are on the login page too.',
    ] },
    { id: '2026-11-14e', date: 'Nov 14, 2026', title: '⛓️ Prison 3.0: Momentum, Nuke and Runes', items: [
      '🎯 Momentum: one block in your mine glows yellow. Mine THAT block to build a streak: more drops, faster swings and Mana. Mine a different one or wait too long and the streak resets.',
      '🎟️ Tokens drop from every block. Spend them in Workshop → Tokens on Momentum, Mana Well, Token Finder and the ☢️ Nuke (press N to spend 100 Mana and blow a huge hole).',
      '🔮 The Infuser (a cauldron next to the Workshop): spend ✳️ Infuser XP (you earn it with all your Mining XP, your level never drops) on Mystery Tomes. Each rune rolls its own success, fail and CRITICAL FAIL odds.',
      '⛏️ Socket runes into your pickaxe: Swift, Bounty, Shard Soul, Tokenizer, Surge, Wellspring, Scholar, Keyfinder. More sockets at Prestige 1, 5 and 15. 🛡️ Protection Charms save you from a critical fail.',
      '🗳️ YOU decide: how harsh should a critical fail be? Vote in News or at the Infuser. The winning rule switches on when the poll closes.',
    ] },
    { id: '2026-11-14d', date: 'Nov 14, 2026', title: '🌾 The Ranch is a Farm now', items: [
      '🌾 Press 4 for your farm: plant seeds in your plots (pick the seed top right), water them for double speed and harvest when they glow. 7 crops from Wheat to Golden Melons.',
      '🐔 Build coops and buy chickens, ducks, goats, cows and sheep: they fill up with eggs, milk and wool. Everything goes into your barn.',
      '🏪 Sell at your roadside stand for half price, or load your vehicle at the dock and HAUL it to the 🎪 Capital market for full price. No fast travel with a load!',
      '🎪 Market prices are shared by the whole server: the more everyone sells of one thing, the lower it goes. Check the board in the Capital and the Market tab.',
      '🛻 Buy a wheelbarrow, hand cart, farm quad, truck or tractor rig: more cargo and faster hauling. Everyone sees you drive into town with your load.',
      '👷 Your critters are farmhands now: field hands plant/water/harvest, coop hands collect, stand hands sell, even while you are away. Treats are now 🪙 Farm Coins.',
      '💠 Waiting on crops? Go mining: trade Shards for Farm Coins in the Market tab. The Ranchers board is now 🌾 Farmers.',
    ] },
    { id: '2026-11-14c', date: 'Nov 14, 2026', title: '🏭 Detailed lines, consoles and streets', items: [
      '🏭 Every conveyor in a line has its own look now: a guarded feed, drive motors with spinning fans, bolted upgrader mounts, a red scanner arch and a green light curtain at the dock.',
      '🔘 Each button has its own shape and a little 3D icon (hopper, upgrader ring, plus, crate, conveyor, tower, arrow), and every console type has its own pedestal: line desks with a status lamp, a sale kiosk with a beacon, Build Floor pylons and a glowing Upgrade Station.',
      '🛣️ Streets have bins, trash bags, benches, utility boxes and manholes. 🏢 Tower floors have shelves, crates, gas tanks, a hand truck, jerrycans and the odd wet-floor sign.',
    ] },
    { id: '2026-11-14b', date: 'Nov 14, 2026', title: '📦 Real textures and 3D props', items: [
      '🛣️ Streets are real asphalt now, with concrete sidewalks.',
      '⛏️ The mine walls and rocks are real rock, and the cavern has real crates, TNT barrels, lanterns and a sledgehammer by the Workshop.',
      '🐾 Your Ranch got wooden planks on the fence and barn, a camp fire with benches, crates, buckets, planters, lanterns, bushes and ferns.',
      '🎪 The Capital market stalls have real crates. All models and textures are free CC0 art from Poly Haven.',
    ] },
    { id: '2026-11-14a', date: 'Nov 14, 2026', title: '🐾 Ranchers leaderboard', items: [
      '🐾 New Ranchers board on the leaderboard: ranked by Critter Index entries (every species at every star you have owned).',
      '📋 It shows each player’s tower bonus, critters (and how many work in the tower), best stars, shinies and eggs hatched. The Tab screen player details now list their Ranch too.',
    ] },
    { id: '2026-11-13t', date: 'Nov 13, 2026', title: '🐾 Walk into your Ranch', items: [
      '🐾 Press 4 to walk into your own Critter Ranch: a fenced meadow with a barn, a pond and your resting critters wandering around.',
      '🥚 Click the Incubator to hatch, the 🍖 Feed trough for your critters, the 🏭 Job board for jobs, the 🏡 Barn for upgrades and the 📖 lectern for the Index. Click a critter to see it.',
      '🐣 New hatches pop out of the incubator. Press 4 again (or 🚪 Leave) to go back.',
    ] },
    { id: '2026-11-13s', date: 'Nov 13, 2026', title: '🐾 The Critter Ranch is open!', items: [
      '🐾 Press 4 (or the Ranch button): hatch critters from eggs. Your first 3 Meadow Eggs are free.',
      '🍖 Resting critters gather Treats. Spend them on more eggs, on feeding critters XP, and on ranch upgrades.',
      '🏭 Put critters to work on your tower lines: each one raises its line value by its power. ⚡ Auto-assign puts the best ones on your richest lines.',
      '⭐ Merge 3 of the same critter for +1 star. Every species and star you find fills the 📖 Index: +0.25% tower sales each, forever.',
      '🔥 Better eggs (Ember, Frost, Bog, Storm, Void) unlock as your tower climbs.',
    ] },
    { id: '2026-11-13r', date: 'Nov 13, 2026', title: '🧹 Menu tidy-up', items: [
      '🗺️ Fast Travel lists every place now (Mine, Basement, Ranch, Casino, Home, Capital) with its number key.',
      '❔ How to play covers the Ranch, the Casino, the new guns, your growing mine and moving your tower.',
      '✨ Smaller fixes: tabs no longer slide under the ✕, the crate reel tells you what to do, streets only show on open land in Your Base, old names are gone.',
    ] },
    { id: '2026-11-13q', date: 'Nov 13, 2026', title: '🏆 Bigger leaderboard', items: [
      '🏆 The leaderboard in the top right shows the top 10 now.',
      '💰 Tycoons shows the level, tower floors and cash of each player under their name.',
      '📋 Tab: 👥 Players shows everything about everyone (cash, earned, floors, mine, Basement, playtime, last seen). Click any player on any board for their full info.',
    ] },
    { id: '2026-11-13p', date: 'Nov 13, 2026', title: '🔫 New Basement guns', items: [
      '🔫 Iron Hand Revolver (your starter): big slow shots, dead accurate, goes through 2 enemies. 💨 Buzz SMG: 12 weak shots a second.',
      '💥 Scrap Scattergun: 10 pellets in a wide cone, only 10 m of reach. 💣 Thumper Launcher: grenades with area damage.',
      '🌩️ Storm Coil, a wonder weapon: lightning that jumps between enemies. Build it from 3 parts the B10, B20 and B30 Wardens drop.',
      '⚖️ Maxed out, every gun now does about the same damage per second, so pick the one that fits the fight. Your upgrade levels stay.',
    ] },
    { id: '2026-11-13o', date: 'Nov 13, 2026', title: '🛣️ The city got streets', items: [
      '🛣️ Every third row and column of plots is now a street with sidewalks, so towers stand in blocks of 4 with wide avenues between them.',
      '🏗️ Move your tower any time: Menu → Account → Move my tower. Every floor, line and upgrade comes along (free, once every 10 minutes).',
      '🏡 Towers that stood where a street now runs moved to the closest free plot, with everything in them.',
      '🗺️ The minimap shows the streets too, and zooming it out no longer blanks the ground.',
    ] },
    { id: '2026-11-13n', date: 'Nov 13, 2026', title: '⛏️ Your mine grows with you', items: [
      '⛏️ Like a prison server: your mine starts small (12 × 12) and grows 2 blocks wider every 3 ranks, up to 28 × 28 at rank Z.',
      '🌟 Every prestige (up to 4) makes it 2 blocks bigger for good, and Mine Expansions from the Workshop still add on top (up to 40 × 40).',
      '🔁 It grows right where you stand: no more reloading the page when your mine changes size.',
    ] },
    { id: '2026-11-13m', date: 'Nov 13, 2026', title: '⛏️ Mine balance', items: [
      '🏔️ The Mining level cap is now 500 (was 99)! Every level past 99 takes the same XP as 98 to 99, and each one still adds +1% block value and a ⛏️ Miner key every 5 levels.',
      '⛏️ Mine rank-ups and prestiges now cost 60% more 💠 Shards, and Mining XP comes a bit slower. The mine was being cleared too fast.',
      "🗝️ Miner's keys from blocks (Lucky Blocks, Buried Treasure, Keysmith): at most one every 20 seconds. Big explosions were raining keys.",
      '🔊 Fewer sounds can play at the same time, so busy moments stay clear.',
      '🧱 Basement: enemy bolts now stop at pillars and walls, and bosses can no longer shoot through them.',
    ] },
    { id: '2026-11-13h', date: 'Nov 13, 2026', title: '🎨 Big graphics update', items: [
      '🧑 New cartoon characters: real 3D eyes that blink, eyebrows, a nose and a smile, hair with a proper hairline, a shaped chest and rounder hands and shoes.',
      '☀️ New lighting: warmer sunshine, a soft bright rim around characters and machines, a deeper blue sky and puffier clouds.',
      '💡 Tower floors are brighter, with a lit ceiling panel above every floor.',
      '🏭 Machines got detail: Droppers have a turning gear, hazard stripes, rivets and an exhaust pipe; Upgraders have glowing coils; Export Docks have a $ badge.',
    ] },
    { id: '2026-11-13g', date: 'Nov 13, 2026', title: '🧍 Rounder characters, machines and trees', items: [
      '🧍 Characters are no longer boxes: a rounded head with the face wrapped onto it, hair that fits, rounded arms, legs, hands and shoes.',
      '🏭 Droppers, Ore Upgraders and Export Docks have round posts and legs and softer bodies.',
      '🌳 Broad-leaf trees now grow among the pines; the Capital board stands on round legs.',
    ] },
    { id: '2026-11-13f', date: 'Nov 13, 2026', title: '🧗 A new, harder Sky Climb', items: [
      '🧗 The Sky Climb is rebuilt: 48 platforms in 6 sections (Steps, Beams, Sliders, Ghost Tiles, Long Jumps, Lifts) up to 33 m.',
      '🧱 Real collision: platforms and the pole are solid from the side and below (you bump your head), and you land on the edge of a platform, not only its middle.',
      '🚩 A checkpoint after every section: fall off and press E at the foot of the climb to go back up to it.',
      '⏱️ Runs from the start pad are timed; your best time is kept. Sprint (Shift) for the Long Jumps!',
    ] },
    { id: '2026-11-13e', date: 'Nov 13, 2026', title: '🛠️ Sky Isles and Reactor Rush are gone', items: [
      '🛠️ The old third modes (Sky Isles, the Lab, Reactor Rush) have been removed completely, including the tower bonus they gave.',
      '🔑 Leftover Rush or Isle crate keys became Common Crate keys.',
      '🐾 A brand-new side mode is being built from scratch for key 4.',
    ] },
    { id: '2026-11-13c', date: 'Nov 13, 2026', title: '🧍 Character upgrade: new bodies, new gear', items: [
      '🧍 Better characters: knees and elbows that bend, hands with fingers and a thumb, ears, a belt, blinking painted eyes, plus four new hair styles (Ponytail, Afro, Waves, Undercut) and six new hair colours.',
      '🪞 The Style menu (G) now has a live, rotating 3D preview of your character, and two new buttons: 🎲 Random outfit and 🧺 Take everything off.',
      '🎩 90+ new cosmetics to find in crates: samurai, tricorn, jester, cat ears, fox ears, mushroom, headset, pumpkin, sombrero and laurel hats; goggles, cyber mask, scarf, war paint, laser eye, gas mask, VR headset and blush faces.',
      '👕 New clothes: steel/gilded/obsidian armour, tactical vests, robes, ponchos, jerseys, kimonos, greaves, cargo pants, kilts, plated boots, light-up sneakers and winged sandals.',
      '🎒 New backs (shields, quiver, parasol, hoverboard, banner, butterfly wings), auras that orbit, form a pillar or bloom, trails that rise, fall or burst as confetti, and claws, boxing gloves, mittens and wristbands for your hands.',
      '🎁 Everything new drops from the same crates. 🧤 Hand items stay the rarest.',
    ] },
    { id: '2026-11-12d', date: 'Nov 12, 2026', title: 'The Casino opens', items: [
      '🎰 New: the Casino (toolbar or key 6). Walk in and play Slots, the Wheel of Fortune and Coin Flip with your tower cash.',
      '🎡 One FREE spin a day on the wheel for crate keys, cash or a boost.',
      '🎲 Roulette (European, bet colours, dozens or a number), 📈 Crash (cash out before it crashes!) and 🃏 Blackjack (3:2, double down).',
      '⚠️ The house always has a small edge: bet only what you can lose (max 25% of your cash per bet).',
    ] },
    { id: '2026-11-12c', date: 'Nov 12, 2026', title: 'Merge Reactor, bigger mines, a Titan that fights back', items: [
      '🤖 World Boss rework: you have HP now. Get knocked out and the Titan heals, and if time runs out the Titan wins (no rewards).',
      '⚔️ New attacks: hold Z for a Heavy Slam, press F in mid-air to slam, pick up scrap from Scrap Rain and throw it with X.',
      '🎯 Hit the Titan from behind for +50% damage. Heavy, air and thrown hits fill a stagger meter that knocks it dizzy.',
      '⛏️ Mine Expansion (Workshop → gear): make your mine wider and deeper, up to 32 × 32 blocks.',
      '🏗️ The Architect perk is gone: everyone who had it got their ⭐ Stars back.',
      '📰 This changelog! Find it again any time on the toolbar or in the Menu.',
    ] },
    { id: '2026-11-12b', date: 'Nov 12, 2026', title: 'Sky Climb, cameras and more', items: [
      '🧗 Sky Climb: a spiral of floating platforms in the Capital. Reach the top once a day for a rare key, cash and XP.',
      '📷 Third person: scroll out in first person (or F5). 🎥 Free camera: N. Right mouse frees the cursor.',
      '👥 Players tab on the leaderboard: everyone, online first, and where they are.',
      '🏛️ Every mode builds the Great Works now: mined blocks and Basement kills add points.',
      '🌍 Four new world events (Scrap Surge, Fusion Hour, Builders\' Rally, Combo Frenzy), and events come more often.',
      '🔫 Basement floors wait until you step forward or fire. Aiming shows a red holo sight.',
      '🎵 New songs for day, night and the mine, and sound effects that vary more.',
    ] },
    { id: '2026-11-12a', date: 'Nov 12, 2026', title: 'Prestige fixes and balance', items: [
      '🏢 Ascensions grow your tower: 50 floors, then 100, then 150 and so on.',
      '🔧 The Upgrade Station is a ⭐ perk again. 👻 Ghost Miner perk: Shards while you play any mode.',
      '💸 Auto-Sell costs 500 tokens; backpacks grow +50% per level and a full bag sells for +25%.',
      '🌋 Quake is rarer and smaller (unlocks at mine Prestige 1). Boosts drop less often. Great Works have 50 stages.',
      '🛡️ Plate Knight shields break. 🔥 Boss Cores can be spent from anywhere. 💌 Feedback button on the toolbar.',
    ] },
  ];

  // 🧗 Sky Climb v3: a daily course. Eleven modular sections (PK_SECTIONS); every UTC day 5 of them are picked and shuffled
  // (seeded by the date, so the server and every client build the same course), winding up a pole in the Capital with a
  // 🚩 checkpoint pad after each section but the last, then the top. Jump: 7.2 m/s up with gravity 24 -> 1.08 m high,
  // 0.6 s in the air; walk 9 m/s, sprint 14.4.
  // A platform: { x, y, h (top), sx (along the path), sy (across), ro (yaw), c/s (cos/sin ro), mv?: { dx, dy, dz, per, ph }, bl?: { per, on, ph }, cp?, sec, kind }
  // Each section tries a few radii / lead gaps and keeps the first layout that doesn't sit under an earlier platform or
  // open a shortcut. scripts/test-parkour.js checks a year of daily courses (every jump can be made, nothing hits your head).
  const PK = { T: 0.3, R: 0.3, HEAD: 1.75, LAND: 0.4, STEP: 0.5, CEIL: -0.15, POLE: 0.7 };   /* LAND > R: if a side stops you, you can stand there; STEP: ledges you pull yourself onto; CEIL: head bumps only well inside the underside */
  const PK_PER_DAY = 5;
  /* put(o): { r, sx, sy, gap (edge to edge from the last platform), up (rise from its top), slide? (in/out from the pole), swing? (along the path), lift? (up/down), per, ph, bl? } */
  const PK_SECTIONS = [
    { id: 'steps', name: 'Steps', icon: '🪜', col: '#38bdf8', rs: [7, 8.5, 10], cp: [1.4, 0.6], build: (put, r) => { for (let i = 0; i < 7; i++) put({ r, sx: 2.1, sy: 2.1, gap: 1.3 + (i % 3) * 0.3, up: 0.7 }); } },
    { id: 'beams', name: 'Beams', icon: '🪵', col: '#a78bfa', rs: [7.5, 9, 10.5], cp: [1.5, 0.5], build: (put, r) => { for (let i = 0; i < 6; i++) put({ r: r + (i % 2 ? 0.7 : -0.7), sx: 3, sy: 0.55, gap: 1.5, up: 0.45 }); } },   /* narrow and zig-zagging */
    { id: 'sliders', name: 'Sliders', icon: '↔️', col: '#f472b6', rs: [8, 9.5, 11], cp: [1.8, 0.6], build: (put, r) => { for (let i = 0; i < 5; i++) put({ r, sx: 1.9, sy: 1.9, gap: 1.8, up: 0.6, slide: 1.9, per: 3.6, ph: i * 0.27 }); } },   /* slide in and out from the pole */
    { id: 'ghost', name: 'Ghost Tiles', icon: '👻', col: '#e2e8f0', rs: [7, 8.5, 10], cp: [1.7, 0.5], build: (put, r) => { for (let i = 0; i < 6; i++) put({ r, sx: 1.7, sy: 1.7, gap: 1.7, up: 0.55, bl: { per: 3, on: 0.62, ph: 1 - i * 0.16 } }); } },   /* fade out in a wave */
    { id: 'long', name: 'Long Jumps', icon: '🦘', col: '#fb923c', rs: [10, 11.5, 8.5], cp: [6.2, 0.15], build: (put, r) => { for (let i = 0; i < 4; i++) put({ r, sx: 2, sy: 1.5, gap: i ? 6.2 : 4.5, up: 0.15 }); } },   /* sprint (Shift) or you won't make it */
    { id: 'lifts', name: 'Lifts', icon: '🛗', col: '#4ade80', rs: [10, 8.5, 11.5], cp: [1.6, 0.7], build: (put, r) => { for (let i = 0; i < 3; i++) { put({ r, sx: 1, sy: 1, gap: 1.6, up: 0.75 }); put({ r, sx: 1, sy: 1, gap: 1.8, up: 0.75 }); put({ r, sx: 2, sy: 2, gap: 1.6, up: 0.2 + 1.3, lift: 1.3, per: 5, ph: i * 0.3 }); } } },   /* two pillars, then a lift up to the next */
    /* ✨ new pieces */
    { id: 'pillars', name: 'Pillars', icon: '🗿', col: '#facc15', rs: [8, 9.5, 7], cp: [1.3, 0.5], build: (put, r) => { for (let i = 0; i < 7; i++) put({ r, sx: 0.9, sy: 0.9, gap: 1.2 + (i % 2) * 0.4, up: 0.5 + (i % 3) * 0.15 }); } },   /* tiny posts: land precisely */
    { id: 'swingers', name: 'Swingers', icon: '🎢', col: '#22d3ee', rs: [8.5, 10, 7.5], cp: [2.8, 0.4], build: (put, r) => { for (let i = 0; i < 5; i++) put({ r, sx: 1.8, sy: 1.8, gap: 2.8, up: 0.4, swing: 1.0, per: 3.2, ph: i * 0.31 }); } },   /* swing back and forth along the path: jump when the next one comes close */
    { id: 'bobbers', name: 'Bobbers', icon: '🛟', col: '#f87171', rs: [8, 9.5, 7], cp: [1.5, 0.5], build: (put, r) => { for (let i = 0; i < 5; i++) put({ r, sx: 1.8, sy: 1.8, gap: 1.5, up: 0.1, lift: 0.45, per: 2.6, ph: i * 0.37 }); } },   /* bob up and down out of step */
    { id: 'blinkers', name: 'Blinkers', icon: '💡', col: '#c084fc', rs: [7.5, 9, 10.5], cp: [1.5, 0.5], build: (put, r) => { for (let i = 0; i < 6; i++) put({ r, sx: 2.4, sy: 1.3, gap: 1.4, up: 0.45, bl: { per: 2.4, on: 0.6, ph: (i % 2) * 0.5 } }); } },   /* every other tile is on: keep moving */
    { id: 'switch', name: 'Switchbacks', icon: '〰️', col: '#86efac', rs: [8.5, 10, 7.5], cp: [1.4, 0.6], build: (put, r) => { for (let i = 0; i < 6; i++) put({ r: r + (i % 2 ? 1.2 : -1.2), sx: 1.6, sy: 1.6, gap: 1.7, up: 0.75 }); } },   /* hop in and out from the pole, steeply */
  ];
  const pkDayKey = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10);   /* UTC, same as the server's daily reward day */
  /* the sections for a day: 5 of PK_SECTIONS, shuffled, seeded by the date */
  const pkPick = (day) => {
    let h = 2166136261; for (const ch of String(day)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    let a = h >>> 0; const rnd = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const ids = PK_SECTIONS.map((x) => x.id); for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    return ids.slice(0, PK_PER_DAY);
  };
  const PK_APEX = (7.2 * 7.2) / 48, pkAir = (rise) => (rise > PK_APEX - 0.05 ? -1 : 0.3 + Math.sqrt((2 * (PK_APEX - rise)) / 24));
  function pkBuild(day) {
    const c = hubSites(0, 0).center, ax = c.x + 30, ay = c.y + 20, P = [], CP = [], order = pkPick(day), SECS = order.map((id) => PK_SECTIONS.find((x) => x.id === id).name);
    let a = 0, h = 0, half = 0, pr = 0, sec = 0, kind = 'start';
    const put = (o) => {
      const r = o.r, first = !P.length, D = half + o.gap + o.sx / 2;
      if (!first) { const cs = (pr * pr + r * r - D * D) / (2 * pr * r); a += Math.acos(Math.max(-1, Math.min(1, cs))); }   /* centre-to-centre distance D, even when the radius changes */
      h = first ? o.h : h + o.up; half = o.sx / 2; pr = r;
      const ro = a + Math.PI / 2, q = { x: ax + Math.cos(a) * r, y: ay + Math.sin(a) * r, h: +h.toFixed(3), sx: o.sx, sy: o.sy, ro, c: Math.cos(ro), s: Math.sin(ro), sec, kind };
      if (o.slide) q.mv = { dx: Math.cos(a) * o.slide, dy: Math.sin(a) * o.slide, dz: 0, per: o.per, ph: o.ph };
      if (o.swing) q.mv = { dx: -Math.sin(a) * o.swing, dy: Math.cos(a) * o.swing, dz: 0, per: o.per, ph: o.ph };
      if (o.lift) { q.mv = { dx: 0, dy: 0, dz: o.lift, per: o.per, ph: o.ph }; h += o.lift; }   /* the next jump is from its top */
      if (o.bl) q.bl = o.bl;
      if (o.cp) { q.cp = CP.length + 1; CP.push(q); }
      P.push(q); return q;
    };
    /* two platforms' footprints overlap (one grown by m)? separating-axis test on the rotated rectangles */
    const obb = (a, sa, b, sb, m) => { const dx = sb.x - sa.x, dy = sb.y - sa.y;
      for (const [ux, uy] of [[a.c, a.s], [-a.s, a.c], [b.c, b.s], [-b.s, b.c]]) {
        const ext = (q, mm) => (Math.abs(ux * q.c + uy * q.s) * (q.sx / 2 + mm) + Math.abs(-ux * q.s + uy * q.c) * (q.sy / 2 + mm));
        if (Math.abs(dx * ux + dy * uy) > ext(a, m) + ext(b, 0)) return false; }
      return true; };
    const TS = Array.from({ length: 64 }, (_, i) => i * 0.2);
    /* does platform j clash with an earlier one: sits under/over it without headroom (at any moment), or a jump to it skips 3+ platforms? */
    const reach = (q) => Math.hypot(q.sx, q.sy) / 2 + (q.mv ? Math.hypot(q.mv.dx, q.mv.dy) : 0), dz = (q) => (q.mv ? Math.abs(q.mv.dz) : 0);
    const clash = (j) => { const b = P[j];
      if (Math.hypot(b.x - ax, b.y - ay) - reach(b) < PK.POLE + PK.R + 0.1) return true;
      for (let i = 0; i < j; i++) { const q = P[i], d = Math.hypot(b.x - q.x, b.y - q.y), gap = d - reach(b) - reach(q);
        if (gap < PK.R + 0.2) for (const t of q.mv || b.mv ? TS : [0]) { const sq = pkAt(q, t), sb = pkAt(b, t);
          if (Math.abs(sb.h - sq.h) < PK.HEAD + PK.T + 0.1 && obb(q, sq, b, sb, PK.R + 0.1)) return true; }
        if (i <= j - 4) { const rise = b.h - dz(b) - (q.h + dz(q)), at = pkAir(rise); if (at > 0 && gap - PK.LAND <= 14.4 * at * 0.95) return true; } }
      return false; };
    put({ r: 7, sx: 3, sy: 3, h: 0.55 });   /* start pad */
    order.forEach((id, k) => {
      const S0 = PK_SECTIONS.find((x) => x.id === id), last = k === order.length - 1; sec = k; kind = id;
      const snap = { n: P.length, ncp: CP.length, a, h, half, pr }; let ok = false;
      for (const lead of [0, 1.2, 2.4, 3.6, 4.8]) { for (const r of [...S0.rs, ...[7, 8.5, 10, 11.5, 12.5].filter((x) => !S0.rs.includes(x))]) {   /* its own radii first, then any */
        let firstPut = true; const wrap = (o) => { const g = firstPut ? o.gap + lead : o.gap; firstPut = false; return put({ ...o, gap: g }); };
        S0.build(wrap, r);
        if (last) { kind = 'top'; put({ r, sx: 3.6, sy: 3.6, gap: Math.max(1.6, S0.cp[0]), up: Math.max(0.4, S0.cp[1]) }); kind = id; } else put({ r, sx: 3, sy: 3, gap: S0.cp[0], up: S0.cp[1], cp: 1 });
        let bad = false; for (let j = snap.n; j < P.length && !bad; j++) bad = clash(j);
        if (!bad) { ok = true; break; }
        P.length = snap.n; CP.length = snap.ncp; ({ a, h, half, pr } = snap);
      } if (ok) break; }
      if (!ok) { S0.build(put, S0.rs[0]); if (last) put({ r: S0.rs[0], sx: 3.6, sy: 3.6, gap: Math.max(1.6, S0.cp[0]), up: Math.max(0.4, S0.cp[1]) }); else put({ r: S0.rs[0], sx: 3, sy: 3, gap: S0.cp[0], up: S0.cp[1], cp: 1 }); }   /* nothing fits: the test reports it */
    });
    P[P.length - 1].kind = 'top';
    return { day, order, ax, ay, P, CP, SECS, top: P[P.length - 1], start: P[0] };
  }
  /* where a platform is at time t (seconds); on === false while a ghost tile is faded out */
  const pkAt = (q, t) => { if (!q.mv && !q.bl) return q; const M = q.mv, k = M ? Math.sin((t / M.per + M.ph) * 2 * Math.PI) : 0;
    return { x: q.x + (M ? M.dx * k : 0), y: q.y + (M ? M.dy * k : 0), h: q.h + (M ? M.dz * k : 0), on: !q.bl || ((((t / q.bl.per + q.bl.ph) % 1) + 1) % 1) < q.bl.on }; };
  /* the live course: one object whose fields are swapped when the day changes (code keeps a reference to G.PARKOUR) */
  const PARKOUR = pkBuild(pkDayKey());
  const pkSetDay = (day) => { if (day && day !== PARKOUR.day) { Object.keys(PARKOUR).forEach((k) => delete PARKOUR[k]); Object.assign(PARKOUR, pkBuild(day)); return true; } return false; };
  const pkIn = (q, st, x, y, m) => { const dx = x - st.x, dy = y - st.y; return Math.abs(dx * q.c + dy * q.s) <= q.sx / 2 + m && Math.abs(-dx * q.s + dy * q.c) <= q.sy / 2 + m; };
  /* the platform you stand on: the highest top under (x, y) at or below height z ({ i: -1, h: 0 } = the ground) */
  const pkSupport = (x, y, z, t) => { let i = -1, g = 0; PARKOUR.P.forEach((q, j) => { const st = pkAt(q, t); if (st.on !== false && st.h <= z + 0.001 && st.h > g && pkIn(q, st, x, y, PK.LAND)) { g = st.h; i = j; } }); return { i, h: g }; };
  const pkGround = (x, y, z, t = 0) => pkSupport(x, y, z, t).h;
  /* does a body with its feet at z, standing at (x, y), overlap a platform's side or the pole? */
  const pkHit = (x, y, z, t) => {
    if (Math.hypot(x - PARKOUR.ax, y - PARKOUR.ay) < PK.POLE + PK.R && z < PARKOUR.top.h) return true;
    for (const q of PARKOUR.P) { const st = pkAt(q, t); if (st.on !== false && z < st.h - 0.05 && z + PK.HEAD > st.h - PK.T && pkIn(q, st, x, y, PK.R)) return true; }
    return false;
  };
  /* jumping from feet z0 up to z1: the feet height where your head hits a platform's underside, or null */
  const pkCeil = (x, y, z0, z1, t) => { let b = null; for (const q of PARKOUR.P) { const st = pkAt(q, t), u = st.h - PK.T - PK.HEAD; if (st.on !== false && z0 <= u + 0.01 && z1 > u && (b === null || u < b) && pkIn(q, st, x, y, PK.CEIL)) b = u; } return b; };
  /* a ledge you can pull yourself onto from feet height z: the highest top a little above your feet that you're touching, with room above it */
  const pkStep = (x, y, z, t) => { let i = -1, g = -1; PARKOUR.P.forEach((q, j) => { const st = pkAt(q, t); if (st.on !== false && st.h > z && st.h <= z + PK.STEP && st.h > g && pkIn(q, st, x, y, PK.R)) { g = st.h; i = j; } });
    return i < 0 || pkHit(x, y, g, t) ? null : { i, h: g }; };
  /* the checkpoint pad you're standing on (1...), or 0 */
  const pkCpAt = (x, y, z) => { for (const q of PARKOUR.CP) if (Math.abs(z - q.h) < 0.4 && pkIn(q, q, x, y, 0.6)) return q.cp; return 0; };
  return {
    CHANGELOG, FEEDBACK_MIN_PLAY, PARKOUR, PK, PK_SECTIONS, PK_PER_DAY, pkDayKey, pkSetDay, pkAt, pkSupport, pkGround, pkHit, pkCeil, pkStep, pkCpAt,
    MILESTONES, msDone, msCount, cosMilestone, cosUnlocked,
    COS, COS_LIST, COS_RARITY, RARITY_ORDER, PLAYER_SLOTS, TOWER_SLOTS, SLOT_INFO, SKIN_TONES, HAIR_STYLES, HAIR_COLORS, cosOfSlot, climbOf, gateText, CRATE_POOL,
    PITY_MAX, keyChance, crateProgress, COS_ODDS, crateCosmetic, DUST_ITEMS, DUST_PRICES, craftStyle,
    TICK_MS, TICK, CHUNK, AOI, DIRS, ck, parseCk, chunkOf, districtOfChunk, dk, isHubChunk, isRoadChunk, roadAt, hubSites, spiral, districtName,
    hash2, vnoise, RAWS, tileInfo, chunkTiles, vaultOf, inVault, TOWER, footOf, inFoot, isElevTile, wallBlocks,
    CODEX, codexStars, codexFamIds, codexFamBonus, codexPage, codexNeed, codexReward, ORE_LIST,
    ITEMS, ITEM_IDS, LINES, LINE_SLOTS, V2_SLOTS, lineMachines, slotAt, usedSlots, lineCost, addonCost, MODULES, moduleFee, lineSpec, beltCap, lineThroughput, floorThroughput,
    absF, topFloorLines, topFloorReady, floorReqLv, floorReqUpg, floorReqExp, floorReqText, linePos, lineValueMult, floorOreMult, orePriceAt, beltTierFor, ORE_BASE, ERA_SETS, ORE_STEP, oreOfFloor, floorsInSet, maxFloorsFor, ascSellMult, oreValue, MACHINES, MACHINE_ORDER, machineCost, GILD_MULT, BELT_TIERS, TIER_COLORS, UPGRADER_MAX_PASSES, upgraderMult, exportBonus, holdBuyGap,
    canUpgrade, maxLevel, tierName, tierStat, upgradeCost, levelOf, upgradesSpent, countOf,
    sideMult, pkrTowerMult, purrTowerMult, LINK_SIDE_CAP, padSideMult, VALUE_CAPS, softCap, valueMult, valueCats,
    PRISON_SHOP, OLD_TOWER_PERKS, BSM_SHOP, BSM_CORES, bsmLv, prisonLv, mineRank, mineTag, setMineV2, pmShards, pmDrops, pmSpeed, enchMax, COMBO, comboMult, MINE_CONTRACTS, contractTarget, RUSH, pickCost, MINE, BLOCKS, RANKS, rankCost, prestigeCost, rankQuota, rankReady, MINE_PACE, prestigeTier, MINING_MAX, MINE_XP_RATE, SKILL_XP, skillLevel, mineSellMult, mineMastery, masteryMult, mineComposition, ENCHANTS, BACKPACK, bpCap, mineSize, mineExpandCost, breakTime,
    WEEK_TIERS, WEEK_JOBS, weekId, weekEnd, weeklyOrder, SOCIAL, freightOffer, freightTick, freightProject, freightForecast, QUESTS, walkSpeed, SPRINT, CORE, STAR_FLOOR_EVERY, ascendStars, ascendBonus, RUN_MARKS, runGoals, runGoalVal, PRESTIGE_BRANCHES, PRESTIGE_SHOP, PAD_PERKS, padPerkOk, padPerkMult, shopLv, offlineRate, floorPrice,
    MEDALS, MEDAL_BONUS, lineProgress, floorProgress, medalOfProgress, medalCount, mineTheme, blockColor, sc, xpForLevel, FLOOR_XP, levelReward, PICKAXES, BOOSTS, boostText, boostMult, pickBoost, CRATE_POOLS, rollPool, poolOdds, CRATES, LEVEL_UNLOCKS, ACH_TRACKS, achReward, ACH_TIERS, achPoints, DAILY_POOL, sumProduced, GUILD, BOSS, bossHitDamage, DAY_MS,
    fmt, bossComboMult,
    SHINY, VIP, VIP_IDS, vipSpot,
    BSM_WALL, bsmFreeSpot, BSM_ZONES, bsmZone, bsmZoneIdx, bsmLoop, BSM_HAZ, bsmHazAt, GUN_TIERS, gunKills, gunTier, tierPerks, GUN_MASTERY, GUN_VARIANTS, VARIANT_IDS, VARIANT_FLOORS, variantCost, variantOpen, gunDef, gunCap,
    BSM, ENEMIES, bsmRay, BSM_EYE, bsmHpMult, bsmDmgMult, bsmScrapMult, bsmBossFloor, bsmBoss, BSM_LAYOUTS, BSM_MODS, bsmPush, bsmBlocked, bsmInObs, bsmRayBox: rayBox, bsmFloorPlan, GUNS, GUN_IDS, GUN_MODS, WONDER_PARTS, wonderParts, gunDps, gunMod, gunSpinUp, gunSpread, gunBlast, gunRangeMult, OLD_MODCOST, gunLv, modCost, gunDmg, gunRate, PERKS, perkCost, bsmMaxFloor, bsmCheckpoint, bsmTowerMult, bsmCrit, bsmCritMult, bsmSpeed, bsmDodgeCd, bsmJumps,
    combatLevel, bsmMaxHp, bsmDmgBonus, BSM_COMBO, bsmComboMult, bsmComboLabel, BSM_DROPS, BSM_DROP_IDS, BSM_PAP_MAX, bsmPapBonus, bsmPackCost, BEST_TIERS, bestTier, bestReward, BOUNTY_KINDS, bountyText, bountyReward,
    WORKS, WORK_IDS, WORK_STAGES, WORK_TARGETS, workFloorTarget, workFloorStage, floorsBuiltOf, WORK_DAILY_FULL, WORK_OVER_CAP, workStage, workPoints, worksEffects, WORK_POINT_RATE, WORK_SHARE_DEFAULT, WORK_VOTE, CONTRIB_RANKS, contribRank,
  };
});
