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
  const LINE_SLOTS = []; for (const row of LINES.ROWS) for (const x0 of LINES.X0) LINE_SLOTS.push({ row, x0 });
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
  const ERA_ORES = ERA_SETS.map((set, si) => ORE_BASE.map((o, ti) => {
    const base = set.tint ? mixHex(o.color, set.tint, 0.45) : o.color;
    for (let g = 0; g < GRADES.length; g++) {
      const id = g ? `${o.id}_${si}_${g}` : `${o.id}_${si}`, idx = (si * ORE_BASE.length + ti) * GRADES.length + g;   // grade 0 keeps the old id
      ITEMS[id] = { name: set.prefix + o.name + GRADES[g], idx, price: +(ORE_BASE_PRICE * Math.pow(ORE_STEP, idx % (ORE_BASE.length * GRADES.length)) * Math.pow(ERA_PRICE_MULT, si)).toPrecision(4), color: g ? mixHex(base, '#ffffff', 0.1 * g) : base, shape: 'gem', era: si, tier: ti, grade: g, floor: idx };
      ORE_LIST[idx] = id;
    }
    return `${o.id}_${si}`;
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
  const sideMult = (p) => 1 + (masteryMult(p.mine) - 1) + (bsmTowerMult(p) - 1) + (labTowerMult(p) - 1);
  const oreValue = (t, p) => ITEMS[t].price * (p ? ascSellMult(p.asc) * sideMult(p) * (1 + 0.1 * shopLv(p, 'ore')) * medalMult(p) : 1);
  // what the next floor costs you, with the Architect perk (server + client)
  const floorPrice = (p, f) => Math.round(TOWER.floorCost(absF(p.asc, f)) * 1);   /* Architect (cheaper floors) was removed: refunded once (archV1) */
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

  const claimCost = (owned) => Math.round(2500 * Math.pow(2.6, owned - 1)); // cost of the next chunk when you own `owned`

  // ---------------- Prison mine ----------------
  const MINE = { W: 20, D: 20, H: 32, resetAt: 0.7, expandMax: 6, expandStep: 2 };
  const mineSize = (M) => MINE.W + MINE.expandStep * Math.min(MINE.expandMax, (M && M.size) || 0);   /* 20, 22 ... 32 blocks wide and deep */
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
  const rankCost = (r, pr) => Math.round(250 * Math.pow(1.5, r) * prestigeScale(pr));
  const prestigeCost = (pr) => Math.round(250 * Math.pow(1.5, 25) * prestigeScale(pr) * 4);
  // Prestige tiers: 10 prestiges each, then Eternal forever
  const PRESTIGE_TIERS = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Master', 'Grandmaster', 'Champion', 'Legend', 'Mythic', 'Eternal'];
  const prestigeTier = (pr) => { if (!pr) return 'Unranked'; const i = Math.min(PRESTIGE_TIERS.length - 1, Math.floor((pr - 1) / 10)); return i === PRESTIGE_TIERS.length - 1 ? `Eternal ${pr - 100}` : `${PRESTIGE_TIERS[i]} ${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][(pr - 1) % 10]}`; };
  // ---- Mining skill (RuneScape's XP curve: level 99 = 13,034,431 XP) ----
  const MINING_MAX = 99, MINE_XP_RATE = 0.4;   // block XP x0.4: 99 Mining is a 100h+ grind, like the real thing
  const SKILL_XP = [0, 0]; { let pts = 0; for (let L = 1; L < 120; L++) { pts += Math.floor(L + 300 * Math.pow(2, L / 7)); SKILL_XP[L + 1] = Math.floor(pts / 4); } }
  const skillLevel = (xp) => { let L = 1; while (L < MINING_MAX && (xp || 0) >= SKILL_XP[L + 1]) L++; return L; };
  const mineSellMult = (rank, prestige, level) => (1 + 0.12 * rank) * (1 + 0.5 * prestige) * (1 + 0.01 * ((level || 1) - 1));
  // Mine Mastery = every rank you have ever climbed (a prestige is worth 26 ranks). It only ever goes UP:
  // +2% tower sales per rank up to Z (+50%), then diminishing returns: P1 +60%, P10 x3, P100 x9, P1000 x33.
  const MASTERY_PER = 0.02;
  const mineMastery = (M) => (M ? (M.prestige || 0) * 26 + (M.rank || 0) : 0);
  const masteryMult = (M) => { const m = mineMastery(M), b = m <= 25 ? MASTERY_PER * m : 0.5 + 0.5 * Math.log10(1 + (m - 25) / 52);   /* slow growth after Z: P10 +87%, P100 +135% */ return 1 + b * (1 + 0.04 * ((M && M.pshop && M.pshop.link) || 0)); };   /* Tower Link perk grows the bonus */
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
    efficiency: { name: 'Efficiency', icon: '⚡', max: 25, cost: (l) => Math.round(600 * Math.pow(1.45, l)), desc: '+20% mining speed per level' },
    fortune:    { name: 'Fortune',    icon: '🍀', max: 60, cost: (l) => Math.round(1200 * Math.pow(1.55, l)), desc: '+25% block drops per level' },
    explosive:  { name: 'Explosive',  icon: '💥', max: 10, cost: (l) => Math.round(3000 * Math.pow(1.8, l)), desc: '+4% chance to blast a 3×3 area' },
    greed:      { name: 'Shard Greed', icon: '💠', max: 60, cost: (l) => Math.round(1600 * Math.pow(1.6, l)), desc: '+25% Shards per level' },
    // proc enchants (Prison 2.0): a chance per mined block, shown with their own effects
    quake:      { name: 'Quake',       icon: '🌋', max: 15, proc: 0.001, prestige: 1, cost: (l) => Math.round(6000 * Math.pow(1.75, l)),  desc: '0.1% per level to shatter the layer around you (radius 4, +0.3 per level). Unlocks at mine Prestige 1' },
    beam:       { name: 'Ore Beam',    icon: '🔆', max: 25, proc: 0.005,  cost: (l) => Math.round(2500 * Math.pow(1.6, l)),  desc: '0.5% per level to fire beams across the layer through the block' },
    meteor:     { name: 'Meteor',      icon: '☄️', max: 10, proc: 0.0005, cost: (l) => Math.round(20000 * Math.pow(2, l)),   desc: '0.05% per level to call down a meteor that craters a big sphere' },
    pouch:      { name: 'Shard Pouch', icon: '👝', max: 30, proc: 0.006,  cost: (l) => Math.round(1500 * Math.pow(1.55, l)), desc: "0.6% per level to find a pouch of Shards (a slice of your next rank's cost)" },
    keysmith:   { name: 'Keysmith',    icon: '🗝️', max: 15, proc: 0.0003, cost: (l) => Math.round(5000 * Math.pow(1.8, l)),  desc: "0.03% per level to find a ⛏️ Miner's key" },
    frenzy:     { name: 'Frenzy',      icon: '🔥', max: 10,               cost: (l) => Math.round(3000 * Math.pow(1.9, l)),  desc: 'Combo cap +10% and the combo window +0.15 s per level' },
    rushhour:   { name: 'Rush Hour',   icon: '⚡', max: 15,               cost: (l) => Math.round(2e5 * Math.pow(1.7, l)),   desc: 'Ore Rushes last +4 s and come 6 s sooner per level' },
    foreman:    { name: 'Foreman',     icon: '📜', max: 25,               cost: (l) => Math.round(3e5 * Math.pow(1.6, l)),   desc: '+10% Mine Contract rewards per level' },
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
  const prod = (p, ...ks) => ks.reduce((a, k) => a + ((p.stats.produced || {})[k] || 0), 0);
  // The quest chain walks a new player through every system, then keeps going for a long time
  const lvlOf = (p, k) => p.machines.reduce((a, m) => (m.k === k ? Math.max(a, m.lv || 0) : a), 0);
  const QUESTS = [
    { text: 'Buy a second conveyor line (B, or the 🛒 console on your floor)', reward: 150, check: (p) => countOf(p.machines, 'dropper') >= 2 },
    { text: "Upgrade a Dropper to Mk II (the 🏭 button on a line's console)", reward: 150, check: (p) => lvlOf(p, 'dropper') >= 1 },
    { text: 'Add an Ore Upgrader to a line (the ➕ button on its console)', reward: 250, check: (p) => countOf(p.machines, 'upgrader') > 0 },
    { text: 'Upgrade a Dropper to Mk VI: its conveyors speed up to Fast by themselves', reward: 300, check: (p) => lvlOf(p, 'belt') >= 1 },
    { text: 'Upgrade an Export Dock (the 📦 button)', reward: 400, check: (p) => lvlOf(p, 'export') >= 1 },
    { text: 'Own 5 conveyor lines', reward: 600, check: (p) => countOf(p.machines, 'dropper') >= 5 },
    { text: 'Pull the ⚡ Overdrive lever on the Tower Core (middle of your ground floor, F)', reward: 500, check: (p) => (p.stats.overdrives || 0) > 0 },
    { text: 'Visit your Prison Mine (2) and mine 30 blocks', reward: 400, check: (p) => (p.mine.mined || 0) >= 30 },
    { text: 'Rank up your mine to B: Mine Mastery makes your tower sell for more', reward: 600, check: (p) => p.mine.rank >= 1 || p.mine.prestige > 0 },
    { text: 'Reach Mining level 10 (every block you mine trains it)', reward: 2000, check: (p) => skillLevel(p.mine.xp || 0) >= 10 },
    { text: 'Upgrade a Dropper to Mk III', reward: 3000, check: (p) => lvlOf(p, 'dropper') >= 2 },
    { text: 'Build floor 2 (the 🏗️ console on your top floor, or V): every floor drops a richer ore', reward: 1500, check: (p) => (p.floors || 1) >= 2 },
    { text: 'Pick a Great Work for your tower to build (L)', reward: 1500, check: (p) => !!p.pledgeChosen },
    { text: 'Climb to floor 6: a new, richer ore (Frostshard)', reward: 2500, check: (p) => (p.floors || 1) >= 6 },
    { text: 'Own 15 conveyor lines', reward: 3500, check: (p) => countOf(p.machines, 'dropper') >= 15 },
    { text: 'Reach mine rank F', reward: 5000, check: (p) => p.mine.rank >= 5 || p.mine.prestige > 0 },
    { text: 'Upgrade a Dropper to Mk V', reward: 8000, check: (p) => lvlOf(p, 'dropper') >= 4 },
    { text: 'Help defeat the Scrap Titan in the Capital', reward: 10000, check: (p) => (p.stats.bossKills || 0) > 0 },
    { text: 'Build a 10-floor tower', reward: 25000, check: (p) => (p.floors || 1) >= 10 || (p.asc || 0) > 0 },
    { text: 'Build a 20-floor tower', reward: 60000, check: (p) => (p.floors || 1) >= 20 || (p.asc || 0) > 0 },
    { text: 'Reach mine rank Z (+50% tower income from Mine Mastery)', reward: 50000, check: (p) => p.mine.rank >= 25 || p.mine.prestige > 0 },
    { text: 'Reach floor 50 and Ascend your tower (Tower panel, V): your first ⭐ Prestige Stars', reward: 250000, check: (p) => (p.asc || 0) >= 1 },
    { text: 'Spend your Prestige Stars on a perk in the Prestige Shop (K)', reward: 100000, check: (p) => Object.keys(p.shop || {}).length > 0 },
    { text: 'Earn a 🥇 Gold Floor Medal: buy 70% of every upgrade on one floor (V → Medals)', reward: 150000, check: (p) => Object.values(p.medals || {}).some((t) => t >= 3) },
    { text: 'Buy a cosmetic for your tower in the Style menu (G → Tower)', reward: 150000, check: (p) => sc(p, 'towerCosBought') >= 1 },
    { text: 'Prestige your mine for the first time (rank Z, then Prestige): a 🔶 Prison Token', reward: 300000, check: (p) => (p.mine.prestige || 0) >= 1 },
    { text: 'Unbox an Epic (or better) cosmetic from a crate', reward: 300000, check: (p) => sc(p, 'cos_epic') + sc(p, 'cos_legendary') + sc(p, 'cos_mythic') >= 1 },
    { text: 'Walk 10 km around the world', reward: 400000, check: (p) => sc(p, 'distance') >= 10000 },
    { text: 'Ascend your tower 5 times', reward: 2000000, check: (p) => (p.asc || 0) >= 5 },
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
  const niceRound = (v) => { const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 1)); return Math.round(v / p) * p; };
  // Cumulative points per stage: 50M, x1.45 each (the last stage is ~370B). With the daily cap below, stage 1 is ~10
  // player-days and the final stages need hundreds of players for months.
  const WORK_TARGETS = Array.from({ length: WORK_STAGES }, (_, i) => niceRound(1e8 * Math.pow(1.45, i)));
  // Each player's first WORK_DAILY_FULL points per (UTC) day count fully, the rest only 5%: no single grinder finishes a Work
  const WORK_DAILY_FULL = 5e6, WORK_OVER_CAP = 0.05;
  const workStage = (pts) => { let i = 0; while (i < WORK_STAGES && pts >= WORK_TARGETS[i]) i++; return i; };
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
  // ⭐ Tower perks (Perks menu, K → Tower), bought with Prestige Stars from Ascending. Levels live in p.shop.
  const PRESTIGE_SHOP = [
    { id: 'linesMenu', icon: '📋', name: 'Lines Menu',     max: 1,  cost: () => 1,                     desc: () => 'Open the Lines menu from anywhere (B): buy, upgrade and max every line remotely.' },
    { id: 'station',   icon: '🔧', name: 'Upgrade Station', max: 1,  cost: () => 2,                     desc: () => 'Unlocks the Upgrade Station on the north wall of every floor: upgrade a whole floor (or every dropper / upgrader / export) in one press.' },
    { id: 'ore',       icon: '💰', name: 'Golden Ore',     max: 30, cost: (l) => 1 + Math.floor(l / 3), desc: (l) => `+10% ore value per level (now +${l * 10}%)` },
    { id: 'drill',     icon: '⚙️', name: 'Turbo Droppers', max: 20, cost: (l) => 1 + Math.floor(l / 3), desc: (l) => `Droppers run +5% faster per level (now +${l * 5}%)` },
    { id: 'gild',      icon: '✨', name: 'Gilded Touch',   max: 10, cost: (l) => 2 + Math.floor(l / 2), desc: (l) => `+10% gilded-ore chance per level (now +${l * 10}%)` },
    { id: 'night',     icon: '🌙', name: 'Night Shift',    max: 8,  cost: (l) => 1 + Math.floor(l / 2), desc: (l) => `Your tower earns ${15 + l * 10}% while you're offline (+10% per level)` },
    { id: 'core',      icon: '⚡', name: 'Core Tuning',    max: 5,  cost: (l) => 2 + l,                desc: (l) => `Overdrive lasts +30 s and recharges 1 min faster per level (now +${l * 30} s, -${l} min)` },
    { id: 'mk',        icon: '🏭', name: 'Head Start',     max: 5,  cost: (l) => 2 + 2 * l,            desc: (l) => `New lines start with a dropper ${l + 1} Mk higher (now +${l})` },
    { id: 'belts',     icon: '➡️', name: 'Greased Belts',  max: 3,  cost: (l) => 3 + 3 * l,            desc: (l) => `New lines start with faster conveyors (now tier ${l})` },
    { id: 'study',     icon: '📚', name: 'Fast Learner',   max: 10, cost: (l) => 1 + Math.floor(l / 2), desc: (l) => `+10% XP from everything per level (now +${l * 10}%)` },
    { id: 'keys',      icon: '🗝️', name: 'Key Collector',  max: 10, cost: (l) => 1 + Math.floor(l / 2), desc: (l) => `${l * 8}% chance per level-up for a bonus 📦 crate key (+8% per level)` },
    { id: 'robot',     icon: '🤖', name: 'Line Robot',     max: 1,  cost: () => 25,                    desc: () => 'Buys the next line on your highest floor by itself whenever you can afford it.' },
  ];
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
  const medalMult = (p) => 1 + MEDAL_BONUS * ((p && p.medalN) || 0);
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
    // sky isles
    // the Lab
    lprod50:   { name: 'Volts +50%',           icon: '⚡', mins: 15, zone: 'lab', stat: 'lprod',   mult: 1.5,  w: 10 },
    lprod2x:   { name: 'Volts x2',             icon: '⚡', mins: 10, zone: 'lab', stat: 'lprod',   mult: 2,    w: 4 },
    ldata2x:   { name: 'Recharge x2',          icon: '🔋', mins: 15, zone: 'lab', stat: 'lprint',  mult: 2,    w: 6 },
    icoin50:   { name: 'Isle Coins +50%',      icon: '🪙', mins: 15, zone: 'isle', stat: 'icoins',  mult: 1.5,  w: 0, isle: true },
    icoin2x:   { name: 'Isle Coins x2',        icon: '🤑', mins: 10, zone: 'isle', stat: 'icoins',  mult: 2,    w: 0,  isle: true },
    iluck50:   { name: 'Hatch Luck +50%',      icon: '🍀', mins: 15, zone: 'isle', stat: 'iluck',   mult: 1.5,  w: 0,  isle: true },
    iluck2x:   { name: 'Super Luck x2',        icon: '🌈', mins: 10, zone: 'isle', stat: 'iluck',   mult: 2,    w: 0,  isle: true },
    idmg50:    { name: 'Pet Frenzy +50%',      icon: '🐾', mins: 15, zone: 'isle', stat: 'idmg',    mult: 1.5,  w: 0,  isle: true },
    igem2x:    { name: 'Gem Rush x2',          icon: '💎', mins: 10, zone: 'isle', stat: 'igems',   mult: 2,    w: 0,  isle: true },
  };
  const BOOST_DESC = { lprod: 'Rush Volts', lprint: 'fuel per orb in the Rush', xp: 'XP', prod: 'factory speed', cash: 'tower sales', works: 'Great Works points', boss: 'World Boss damage', shards: 'Shards from mining', mxp: 'Mining XP', lucky: 'Lucky Block bursts', scrap: 'Scrap from kills', cxp: 'Combat XP', dmg: 'gun damage', armor: 'damage taken', regen: 'health regen', icoins: 'Isle Coins', iluck: 'hatch luck', idmg: 'pet damage', igems: 'Isle Gems' };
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
      { id: 'key_lab',  n: '⚡ Rush Crate key',              r: 'uncommon',  w: [1.5, 1.5, 1.5] },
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
    lab: [
      { id: 'en_s',     n: '⚡ Volts (a short run)',  r: 'common',    w: 30 },
      { id: 'en_l',     n: '⚡ Volts (a big run)',  r: 'uncommon',  w: 10 },
      { id: 'en_m',     n: '⚡ Volts (a good run)',  r: 'common',    w: 22 },
      { id: 'en_x',     n: '⚡ Volts (three big runs)', r: 'rare',      w: 5 },
      { id: 'iso',      n: '⚛️ Cores',                    r: 'rare',      w: 4 },
      { id: 'iso_l',    n: '⚛️ CORE CACHE',                r: 'legendary', w: 0.4 },
      { id: 'boost',    n: '🚀 Rush boost',                   r: 'uncommon',  w: 7 },
      { id: 'xp',       n: '✨ XP',                          r: 'common',    w: 5 },
      { id: 'key_up',   n: '🔑 Rare crate key',              r: 'rare',      w: 2 },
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
      { id: 'en_s',     n: '⚡ Rush Volts',                 r: 'common',    w: 10 },
      { id: 'boost_x',  n: '🚀 Boost for any mode',         r: 'uncommon',  w: 8 },
      { id: 'key_mine', n: "⛏️ Miner's key",                r: 'uncommon',  w: 5 },
      { id: 'key_bsm',  n: '🔩 Scrap Crate key',            r: 'uncommon',  w: 5 },
      { id: 'key_lab',  n: '⚡ Rush Crate key',              r: 'uncommon',  w: 5 },
      { id: 'cos',      n: '🎨 Cosmetic',                   r: 'rare',      w: 8 },
    ],
    mythic: [
      { id: 'cos',      n: '🎨 Cosmetic (epic or better)',  r: 'legendary', w: 45 },
      { id: 'star3',    n: '⭐ 3 Prestige Stars',           r: 'legendary', w: 10 },
      { id: 'ptok3',    n: '🔶 3 Prison Tokens',            r: 'legendary', w: 10 },
      { id: 'core3',    n: '🔥 3 Boss Cores',               r: 'legendary', w: 10 },
      { id: 'iso_l',    n: '⚛️ CORE CACHE',               r: 'legendary', w: 10 },
      { id: 'jackpot',  n: '🎰 MEGA JACKPOT',               r: 'legendary', w: 12 },
      { id: 'bpack',    n: '🎁 Boost Pack (3 long boosts)', r: 'legendary', w: 5 },
    ],
    isle: [
      { id: 'ic_s',     n: '🪙 Isle Coins',              r: 'common',    w: 38 },
      { id: 'ic_m',     n: '🪙 Coin sack',                r: 'uncommon',  w: 12 },
      { id: 'ic_l',     n: '🪙 Coin hoard',               r: 'rare',      w: 3 },
      { id: 'gem_s',    n: '💎 Gems',                    r: 'common',    w: 12 },
      { id: 'gem_l',    n: '💎 Gem stash',                r: 'rare',      w: 2.5 },
      { id: 'egg',      n: '🥚 Free hatch (best egg)',     r: 'uncommon',  w: 10 },
      { id: 'egg3',     n: '🥚 3 free hatches',            r: 'rare',      w: 2.5 },
      { id: 'golden',   n: '✨ Turn a pet Golden',          r: 'rare',      w: 1.5 },
      { id: 'huge',     n: '🐉 HUGE PET',                 r: 'legendary', w: 0.15 },
      { id: 'boost',    n: '🚀 Isle boost',               r: 'uncommon',  w: 12 },
      { id: 'bpack',    n: '🎁 Isle Boost Pack (3)',       r: 'rare',      w: 0.8 },
      { id: 'cash',     n: '💵 Tower cash',               r: 'common',    w: 3 },
      { id: 'key_c',    n: '📦 Common Crate key',          r: 'uncommon',  w: 2 },
    ],
  };
  const poolOf = (kind) => (CRATE_POOLS[kind] && kind !== 'tower' ? CRATE_POOLS[kind] : CRATE_POOLS.tower);
  const poolW = (kind, e) => (Array.isArray(e.w) ? e.w[{ common: 0, rare: 1, legendary: 2 }[kind] ?? 0] : e.w);
  const rollPool = (kind, rnd = Math.random) => { const P = poolOf(kind).filter((e) => poolW(kind, e) > 0), tot = P.reduce((a, e) => a + poolW(kind, e), 0); let x = rnd() * tot; for (const e of P) { x -= poolW(kind, e); if (x < 0) return e; } return P[P.length - 1]; };
  const poolOdds = (kind) => { const P = poolOf(kind).filter((e) => poolW(kind, e) > 0), tot = P.reduce((a, e) => a + poolW(kind, e), 0); return P.map((e) => ({ ...e, pct: (poolW(kind, e) / tot) * 100 })); };
  // Tower crates (keys from levels, quests, achievements, bosses, medals) give tower rewards: cash, tower boosts, cosmetics.
  // The Miner's Crate (keys only from mining: Lucky Blocks, rank-ups, mining levels, prestiges) gives mine rewards, sized
  // to your NEXT mine rank so it speeds you up but never skips ranks for you.
  const CRATES = {
    common:    { name: 'Common Crate',    color: '#94a3b8', icon: '📦', mult: 1 },
    rare:      { name: 'Rare Crate',      color: '#3b82f6', icon: '💎', mult: 4 },
    legendary: { name: 'Legendary Crate', color: '#f59e0b', icon: '👑', mult: 15 },
    mine:      { name: "Miner's Crate",   color: '#22d3ee', icon: '⛏️', mult: 1, mine: true },
    bsm:       { name: 'Scrap Crate',     color: '#f97316', icon: '🔩', mult: 1, bsm: true },
    lab:       { name: 'Rush Crate',      color: '#22d3ee', icon: '⚡', mult: 1, lab: true },        // Reactor Rush: runs, Overcharges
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
    { id: 'lmelt',    cat: '⚡ Rush',  icon: '⚛️', name: 'Overcharger',        desc: (n) => `Overcharge the Rush ${n} time${n > 1 ? 's' : ''}`, stat: (p) => (p.lab && p.lab.melts) || 0, tiers: [1, 3, 10, 25, 50, 100, 250, 500] },
    { id: 'liso',     cat: '⚡ Rush',  icon: '🧪', name: 'Core Collector',     desc: (n) => `Earn ${fmt(n)} Cores in total`, stat: (p) => (p.lab && p.lab.isoTotal) || 0, tiers: [5, 50, 500, 5000, 5e4, 5e5, 5e6, 5e7] },
    { id: 'lruns',    cat: '⚡ Rush',  icon: '🏃', name: 'Marathon',           desc: (n) => `Finish ${fmt(n)} Rush runs`, stat: (p) => (p.lab && p.lab.runs) || 0, tiers: [5, 25, 100, 300, 1000, 3000] },
    { id: 'ldist',    cat: '⚡ Rush',  icon: '📏', name: 'Long Haul',          desc: (n) => `Run ${fmt(n)} m in one Rush`, stat: (p) => (p.lab && p.lab.best) || 0, tiers: [500, 1000, 2000, 3000, 5000, 8000, 12000, 20000] },
    { id: 'mined',    cat: 'Mine',    icon: '⛏️', name: 'Deep Delver',        desc: (n) => `Mine ${fmt(n)} blocks`,                    stat: (p) => p.mine.mined || 0,             tiers: [100, 1e3, 5e3, 2.5e4, 1e5, 5e5, 2e6, 1e7, 5e7] },
    { id: 'mastery',  cat: 'Mine',    icon: '🏅', name: 'Mine Master',        desc: (n) => `Reach Mine Mastery ${n}`,                  stat: (p) => mineMastery(p.mine),           tiers: [5, 10, 15, 20, 25, 51, 77, 129, 259, 519] },
    { id: 'prestige', cat: 'Mine',    icon: '🌀', name: 'Born Again',         desc: (n) => `Prestige your mine ${n} time${n > 1 ? 's' : ''}`, stat: (p) => p.mine.prestige || 0,      tiers: [1, 3, 5, 10, 25, 50, 100, 200, 350, 500, 750, 1000] },
    { id: 'overdrive', cat: 'Tower', icon: '⚡', name: 'Overclocker',       desc: (n) => `Pull the Overdrive lever ${n} time${n > 1 ? 's' : ''}`, stat: (p) => p.stats.overdrives || 0, tiers: [1, 10, 50, 200, 1000, 3000] },
    { id: 'mlevel',   cat: 'Mine',    icon: '⛏️', name: 'Miner',              desc: (n) => `Reach Mining level ${n}`,                  stat: (p) => skillLevel(p.mine.xp || 0),     tiers: [10, 20, 30, 40, 50, 60, 70, 80, 90, 99] },
    { id: 'lucky',    cat: 'Mine',    icon: '🍀', name: 'Lucky Strike',       desc: (n) => n > 1 ? `Break ${n} Lucky Blocks` : 'Break a Lucky Block',                  stat: (p) => p.stats.lucky || 0,            tiers: [1, 10, 50, 250, 1000, 5000] },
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
    { id: 'lucky',    text: (n) => `Break ${n} Lucky Blocks`,               stat: (p) => p.stats.lucky || 0,         target: () => 3 },
    { id: 'upgrades', text: (n) => `Buy ${n} upgrade levels`,               stat: (p) => sc(p, 'upgradesBought'),    target: (L) => 10 + Math.floor(L / 3) },
    { id: 'lines',    text: (n) => `Buy ${n} conveyor line${n > 1 ? 's' : ''}`, stat: (p) => sc(p, 'linesBought'),   target: () => 2 },
    { id: 'floor',    text: () => 'Build a new floor',                         stat: (p) => sc(p, 'floorsBuilt'),       target: () => 1 },
    { id: 'vault',    text: (n) => `Collect your Tower Core vault ${n} times`, stat: (p) => sc(p, 'vaultCollects'),   target: () => 2 },
    { id: 'overdrive',text: () => 'Pull the ⚡ Overdrive lever',                stat: (p) => sc(p, 'coreOverdrives'),    target: () => 1 },
    { id: 'shards',   text: (n) => `Earn ${fmt(n)} Shards`,                  stat: (p) => sc(p, 'shardsEarned'),      target: (L, p) => Math.max(200, Math.round(rankCost((p && p.mine.rank) || 0, (p && p.mine.prestige) || 0) * 0.6)) },
    { id: 'sell',     text: (n) => `Sell your backpack ${n} times`,          stat: (p) => sc(p, 'backpackSales'),     target: () => 3 },
    { id: 'walk',     text: (n) => `Walk ${fmt(n)} m`,                        stat: (p) => sc(p, 'distance'),          target: () => 1500 },
    { id: 'jump',     text: (n) => `Jump ${n} times`,                        stat: (p) => sc(p, 'jumps'),             target: () => 30 },
    { id: 'ragdoll',  text: (n) => `Ragdoll ${n} times (double-jump!)`,       stat: (p) => sc(p, 'ragdolls'),          target: () => 3 },
    { id: 'elevator', text: (n) => `Ride the elevator ${n} times`,            stat: (p) => sc(p, 'elevatorRides'),     target: () => 6 },
    { id: 'travel',   text: (n) => `Fast-travel ${n} times (keys 1 and 5)`,              stat: (p) => sc(p, 'travels'),           target: () => 2 },
    { id: 'trade',    text: () => 'Buy a deal from a Hub Trader',               stat: (p) => sc(p, 'tradesMade'),        target: () => 1 },
    { id: 'chat',     text: (n) => `Say hi in chat (${n} messages)`,           stat: (p) => sc(p, 'chatMessages'),      target: () => 2 },
    { id: 'mtrips',   text: (n) => `Visit your mine ${n} times`,               stat: (p) => sc(p, 'mineTrips'),         target: () => 2 },
    { id: 'rush_dist', text: (n) => `Run ${fmt(n)} m in Reactor Rush`,          stat: (p) => sc(p, 'rushMetres'),        target: () => 1000 },
    { id: 'rush_runs', text: (n) => `Complete ${n} runs in Reactor Rush`,       stat: (p) => sc(p, 'rushRuns'),          target: () => 2 },
    { id: 'rush_orbs', text: (n) => `Collect ${fmt(n)} energy orbs in Rush`,   stat: (p) => sc(p, 'rushOrbs'),          target: () => 60 },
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
    hp: 100, hurt: { stomp: 34, charge: 45, rain: 22 }, rageHurt: 1.3, regen: 6, regenDelay: 4000, koMs: 10000, koHeal: 0.05,
    // ways to attack: F smash; Z (hold, release) heavy slam; F in mid-air: slam; X: throw scrap picked up from Scrap Rain
    atk: { heavy: { mult: 3.5, cd: 2500, stag: 18, hold: 700 }, air: { mult: 2, cd: 1200, stag: 10, reach: 1 }, throw: { mult: 2.2, cd: 600, stag: 8, range: 22 } },
    backMult: 1.5, stagDecay: 3, scrapLife: 20000, scrapMax: 3 };
  const bossComboMult = (n) => 1 + Math.min(n, BOSS.comboMax) * BOSS.comboPer;

  // ===================== THE BASEMENT =====================
  // A shooter side mode under your tower, built like the Prison: Scrap (currency, banked on every kill), Clearance ranks
  // (rank up with Scrap once you've been deep enough: your checkpoint moves 5 floors down, Scrap +8%, tower sales +2%),
  // a Combat level (XP from kills: +damage, +HP), an Armory (guns + perks), a Bestiary (kill milestones per enemy type)
  // and daily Bounties. Dying sends you back to your checkpoint; you never lose Scrap.
  const BSM = { W: 24, D: 24, playerR: 0.4, baseHp: 100, speed: 5.2, jumpV: 7.4, gravity: 22, slideMult: 1.75, slideMs: 600, slideCd: 900, regenDelay: 4000, shotLeeway: 0.8, maxEnemies: 22,
    tickMs: 100, contactCd: 900, boltSpeed: 9, boltR: 0.45, hatch: [12, 2.2], spawn: [12, 21] };
  const ENEMIES = {
    rat:     { name: 'Rust Rat',      icon: '🐀', hp: 26,   spd: 4.4, dmg: 5,  r: 0.45, scrap: 2,   xp: 3,   color: '#a16207', from: 1, w: 30, h: [0, 0.65] },
    crawler: { name: 'Pipe Crawler',  icon: '🕷️', hp: 60,   spd: 2.7, dmg: 9,  r: 0.6,  scrap: 4,   xp: 6,   color: '#475569', from: 1, w: 24, h: [0, 0.95] },
    wisp:    { name: 'Spark Wisp',    icon: '⚡', hp: 40,   spd: 2.3, dmg: 7,  r: 0.5,  scrap: 5,   xp: 7,   color: '#22d3ee', from: 3, w: 16, h: [0.95, 1.85], ranged: { every: 2300, keep: 7 } },
    brute:   { name: 'Boiler Brute',  icon: '🔥', hp: 240,  spd: 1.7, dmg: 20, r: 0.9,  scrap: 12,  xp: 18,  color: '#c2410c', from: 5, w: 9, h: [0, 2.3] },
    warden:  { name: 'Furnace Warden', icon: '👹', hp: 1800, spd: 1.9, dmg: 28, r: 1.4,  scrap: 120, xp: 150, color: '#7f1d1d', from: 10, h: [0, 3.9], boss: true, ranged: { every: 1400, keep: 5, burst: 5 } },
    spitter: { name: 'Sludge Spitter', icon: '🟢', hp: 70,   spd: 2.0, dmg: 9,  r: 0.6,  scrap: 7,   xp: 9,   color: '#65a30d', from: 7,  w: 12, h: [0, 1.3], ranged: { every: 2600, keep: 9, burst: 3, spread: 0.32, bs: 6.5, c: 1 } },
    drone:   { name: 'Rivet Drone',    icon: '🛸', hp: 34,   spd: 5.0, dmg: 8,  r: 0.45, scrap: 6,   xp: 8,   color: '#eab308', from: 9,  w: 12, h: [1.45, 2.35], fly: true },
    bomber:  { name: 'Boom Bot',       icon: '💣', hp: 55,   spd: 3.7, dmg: 34, r: 0.5,  scrap: 8,   xp: 10,  color: '#dc2626', from: 11, w: 10, h: [0, 1.0], bomb: { fuse: 650, r: 2.6 } },
    knight:  { name: 'Plate Knight',   icon: '🛡️', hp: 300,  spd: 2.0, dmg: 18, r: 0.75, scrap: 16,  xp: 22,  color: '#64748b', from: 14, w: 7,  h: [0, 2.2], shield: 0.2, turn: 1.6 },
    queen:   { name: 'Rivet Queen',    icon: '👑', hp: 1500, spd: 1.4, dmg: 24, r: 1.3,  scrap: 140, xp: 170, color: '#ca8a04', from: 20, h: [0, 3.4], boss: true, ranged: { every: 2600, keep: 8, ring: 12, bs: 7, c: 2 }, summon: { every: 6000, k: 'drone', n: 2, cap: 6 } },
  };
  // Every 10th floor is a boss floor: the Furnace Warden (B10, B30, B50...) and the Rivet Queen (B20, B40, B60...)
  const bsmBoss = (d) => (d % 20 === 0 ? 'queen' : 'warden');
  // Room layouts: cover blocks (x0, y0, x1, y1, height). Low ones (1.1-1.2) you can jump over and shoot across; tall ones block
  // shots and bolts. The hatch, your arrival spot and the chest stay clear.
  const BSM_LAYOUTS = [
    { name: 'Open Hall', obs: [] },
    { name: 'Pillar Hall', obs: [[5.3, 7.3, 6.7, 8.7, 2.6], [17.3, 7.3, 18.7, 8.7, 2.6], [5.3, 14.3, 6.7, 15.7, 2.6], [17.3, 14.3, 18.7, 15.7, 2.6]] },
    { name: 'Barricades', obs: [[3, 11.6, 8.5, 12.4, 1.1], [15.5, 11.6, 21, 12.4, 1.1], [10.8, 7, 13.2, 8, 1.1]] },
    { name: 'Crate Yard', obs: [[4.4, 5.4, 5.6, 6.6, 1.2], [18.4, 5.4, 19.6, 6.6, 1.2], [8.4, 9.4, 9.6, 10.6, 1.2], [14.4, 9.4, 15.6, 10.6, 1.2], [4.4, 15.4, 5.6, 16.6, 1.2], [18.4, 15.4, 19.6, 16.6, 1.2], [11.3, 13.3, 12.7, 14.7, 1.2]] },
    { name: 'Three Lanes', obs: [[7.6, 6, 8.4, 16, 2.6], [15.6, 6, 16.4, 16, 2.6]] },
    { name: 'The Ring', obs: [[9, 9, 10.2, 10.2, 2.6], [13.8, 9, 15, 10.2, 2.6], [9, 13.8, 10.2, 15, 2.6], [13.8, 13.8, 15, 15, 2.6], [11.4, 11.4, 12.6, 12.6, 1.1]] },
  ];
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
  const bsmHpMult = (d) => Math.pow(1.16, d - 1), bsmDmgMult = (d) => Math.pow(1.08, d - 1), bsmScrapMult = (d) => Math.pow(1.14, d - 1);
  const bsmBossFloor = (d) => d % 10 === 0;
  // what a floor holds: more and tougher enemies the deeper you go; every 10th floor is the Furnace Warden + guards
  function bsmFloorPlan(d, rnd = Math.random) {
    const pool = Object.keys(ENEMIES).filter((k) => !ENEMIES[k].boss && ENEMIES[k].from <= d), tot = pool.reduce((a, k) => a + ENEMIES[k].w, 0);
    const pick = () => { let x = rnd() * tot; for (const k of pool) { x -= ENEMIES[k].w; if (x < 0) return k; } return pool[0]; };
    if (bsmBossFloor(d)) { const boss = bsmBoss(d), guards = Array.from({ length: Math.min(10, 3 + Math.floor(d / 10)) }, () => (boss === 'queen' && rnd() < 0.4 ? 'spitter' : rnd() < 0.5 ? 'rat' : 'crawler'));
      return { waves: [[boss], guards], lay: rnd() < 0.5 ? 0 : 1, mod: null, boss }; }
    const lay = d <= 2 ? 0 : Math.floor(rnd() * BSM_LAYOUTS.length), mk = Object.keys(BSM_MODS), mod = d >= 3 && rnd() < 0.4 ? mk[Math.floor(rnd() * mk.length)] : null;
    const n = Math.min(mod === 'swarm' ? 30 : BSM.maxEnemies, Math.round((5 + Math.floor(d * 0.7)) * ((mod && BSM_MODS[mod].count) || 1)));
    const all = Array.from({ length: n }, pick), parts = n > 14 ? 3 : 2, per = Math.ceil(n / parts), waves = [];
    for (let i = 0; i < n; i += per) waves.push(all.slice(i, i + per));
    return { waves, lay, mod, elite: mod === 'elite' };
  }
  // Guns: unlock with Scrap (and a depth record), then level them up (+15% damage per level)
  // Guns 4.0: every gun has its own job (ids stay the same so saves keep working: 'pistol' is the Carbine, 'rifle' the Boom Tube)
  const GUNS = {
    pistol:  { name: 'Rivet Carbine',    icon: '🔫', dmg: 28, rate: 3.4, pellets: 1, spread: 0.004, range: 42, pierce: 1, crit: 0.08, unlock: 0, depth: 0, color: '#94a3b8', role: 'Accurate semi-auto: hits hard at any range, +8% crit' },
    smg:     { name: 'Steam Spinner',    icon: '🌀', dmg: 8,  rate: 4, rateMax: 15, spinTime: 2.0, pellets: 1, spread: 0.06, range: 24, pierce: 1, unlock: 400, depth: 5, color: '#38bdf8', role: 'Spins up fast: 4 shots/s, most of the way to 15/s within a second of holding the trigger' },
    shotgun: { name: 'Scrap Scattergun', icon: '💥', dmg: 16, rate: 1.2, pellets: 8, spread: 0.15, range: 15, pierce: 1, close: 4, closeMult: 1.4, unlock: 2500, depth: 12, color: '#f97316', role: '8 pellets, +40% damage within 4 m' },
    rifle:   { name: 'Boom Tube',        icon: '💣', dmg: 150, rate: 0.9, pellets: 1, spread: 0, range: 40, pierce: 1, nade: { speed: 19, grav: 13, lift: 0.14, fuse: 2.6, r: 0.22 }, blast: 3.2, unlock: 15000, depth: 20, color: '#fb923c', role: 'Lobs grenades that blow up on impact: area damage around the blast' },
    plasma:  { name: 'Plasma Lance',     icon: '🟣', dmg: 25, rate: 5,   pellets: 1, spread: 0.02, range: 28, pierce: 1, splash: 1.8, unlock: 90000, depth: 32, color: '#e879f9', role: 'Splash: half damage to everything near the hit' },
  };
  const gunRangeMult = (Gn, t) => (Gn.close && t <= Gn.close ? Gn.closeMult : 1);
  const OLD_MODCOST = (unlock, mod, lv) => Math.round((30 + unlock * 0.2) * { d: 1, r: 2.5, c: 2 }[mod] * Math.pow({ d: 1.27, r: 1.42, c: 1.4 }[mod], lv));
  const GUN_IDS = Object.keys(GUNS);
  // One shot ray, used by the server (damage) and the client (tracers): horizontal aim (yaw) + vertical aim (pitch) from eye
  // height. An enemy is hit if the ray passes within its radius AND at a height inside its body; it can also match where the
  // enemy was a tick ago (px/py: what you saw on screen). The floor, ceiling and walls stop the ray.
  const BSM_EYE = 1.6, BSM_CEIL = 4.6;
  function bsmRay(ox, oy, yaw, pitch, ents, range, eye = BSM_EYE, obs = null) {
    const dx = -Math.sin(yaw), dy = -Math.cos(yaw), tp = Math.tan(Math.max(-1.45, Math.min(1.45, pitch)));
    let end = range, n = 0; const cut = (t, k) => { if (t < end) { end = t; n = k; } };
    if (tp < -1e-4) cut(eye / -tp, 1); else if (tp > 1e-4) cut((BSM_CEIL - eye) / tp, 2);
    if (dx > 0) cut((BSM.W - ox) / dx, 3); else if (dx < 0) cut(-ox / dx, 4);
    if (dy > 0) cut((BSM.D - oy) / dy, 5); else if (dy < 0) cut(-oy / dy, 6);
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
    pistol:  { d: ['Damage', '💥', '+12% damage per level'], r: ['Fire rate', '⚡', '+4% shots per second per level'], c: ['Crit chance', '🎯', '+1.5% crit chance per level'] },
    smg:     { d: ['Damage', '💥', '+12% damage per level'], r: ['Spin-up', '🌀', 'Reaches top speed 8% faster per level'], c: ['Top speed', '⚡', '+4% top fire rate per level'] },
    shotgun: { d: ['Damage', '💥', '+12% damage per level'], r: ['Fire rate', '⚡', '+4% shots per second per level'], c: ['Choke', '🎯', '3% tighter spread per level'] },
    rifle:   { d: ['Damage', '💥', '+12% damage per level'], r: ['Blast radius', '💣', '+5% blast radius per level'], c: ['Reload', '⚡', '+4% shots per second per level'] },
    plasma:  { d: ['Damage', '💥', '+12% damage per level'], r: ['Fire rate', '⚡', '+4% shots per second per level'], c: ['Splash', '🌊', '+5% splash radius per level'] },
  };
  const gunMod = (id, k) => { const [name, icon, desc] = (GUN_MODSET[id] || GUN_MODSET.pistol)[k]; return { ...GUN_MODS[k], name, icon, desc }; };
  const gunLv = (g) => (typeof g === 'number' ? { d: g, r: 0, c: 0 } : { d: 0, r: 0, c: 0, ...(g || {}) });
  const modCost = (id, mod, lv) => Math.round((50 + GUNS[id].unlock * 0.002) * GUN_MODS[mod].mult * Math.pow(GUN_MODS[mod].grow, lv));
  const gunDmg = (id, g) => GUNS[id].dmg * Math.pow(1.12, gunLv(g).d);
  // shots per second; the Spinner's depends on how spun up it is (0..1)
  const gunRate = (id, g, spin = 0) => { const Gn = GUNS[id], L = gunLv(g); if (Gn.rateMax) return Gn.rate + (Gn.rateMax * (1 + 0.04 * L.c) - Gn.rate) * Math.sqrt(Math.max(0, Math.min(1, spin)));   /* sqrt: fast early spin-up */ return Gn.rate * (1 + 0.04 * (id === 'rifle' ? L.c : L.r)); };
  const gunSpinUp = (id, g) => (GUNS[id].spinTime ? (1 / GUNS[id].spinTime) * (1 + 0.08 * gunLv(g).r) : 0);   // spin gained per second of firing
  const gunSpread = (id, g) => GUNS[id].spread * (id === 'shotgun' ? Math.max(0.3, 1 - 0.03 * gunLv(g).c) : 1);
  const gunBlast = (id, g) => (GUNS[id].blast || 0) * (1 + 0.05 * gunLv(g).r);
  const gunSplash = (id, g) => (GUNS[id].splash || 0) * (1 + 0.05 * (id === 'plasma' ? gunLv(g).c : 0));
  const PERKS = {
    vitality:  { name: 'Vitality',      icon: '❤️', max: 30, base: 60,   grow: 1.35, desc: '+20 max HP per level' },
    plating:   { name: 'Plating',       icon: '🛡️', max: 15, base: 120,  grow: 1.45, desc: '-3% damage taken per level' },
    regen:     { name: 'Field Repair',  icon: '🩹', max: 20, base: 90,   grow: 1.4,  desc: '+0.6 HP/s per level (after 4 s without a hit)' },
    leech:     { name: 'Leech',         icon: '🩸', max: 15, base: 250,  grow: 1.5,  desc: 'Heal 1.5% of max HP per kill per level' },
    medic:     { name: 'Medic',         icon: '💉', max: 10, base: 300,  grow: 1.6,  desc: 'Heal 10% of max HP per level when you clear a floor' },
    critdmg:   { name: 'Hollow Points', icon: '🔥', max: 20, base: 180,  grow: 1.42, desc: '+10% crit damage per level (crits start at x2.5)' },
    scavenger: { name: 'Scavenger',     icon: '🧲', max: 25, base: 150,  grow: 1.4,  desc: '+10% Scrap per level' },
    swift:     { name: 'Light Boots',   icon: '👟', max: 15, base: 200,  grow: 1.45, desc: '+3% move speed per level' },
    quick:     { name: 'Quick Step',    icon: '💨', max: 10, base: 350,  grow: 1.55, desc: '-6% dodge-roll cooldown per level' },
    springs:   { name: 'Spring Boots',  icon: '🦘', max: 2,  base: 5000, grow: 12,   desc: '+1 mid-air jump per level' },
  };
  const perkCost = (k, lv) => Math.round(PERKS[k].base * Math.pow(PERKS[k].grow, lv));
  // Your floor is saved: leave and come back to it; a cleared floor saves the next one; a knock-out sends you back to the
  // last 5-floor checkpoint (B1, B6, B11...).
  const bsmCheckpoint = (d) => Math.max(1, Math.floor((Math.max(1, d) - 1) / 5) * 5 + 1);
  // You can revisit any floor from B1 to one past your best (Armory -> Floors).
  const bsmMaxFloor = (b) => ((b && b.best) || 0) + 1;
  // Basement Mastery: your deepest floor lifts everything your tower sells, like Mine Mastery. +2% per floor up to B25 (+50%),
  // then it keeps growing more slowly with no cap: B50 +76%, B100 +115%, B250 +199%.
  // 🔥 Basement perks (Perks menu → Basement), bought with Boss Cores: one per boss (every 10th floor) the first time you beat it.
  const BSM_SHOP = [
    { id: 'fire',   icon: '🔥', name: 'Firepower',    max: 30, cost: (l) => 1 + Math.floor(l / 3), desc: (l) => `+6% damage with every gun per level (now +${l * 6}%)` },
    { id: 'armor',  icon: '🛡️', name: 'Plating',      max: 15, cost: (l) => 1 + Math.floor(l / 3), desc: (l) => `+10% max health per level (now +${l * 10}%)` },
    { id: 'scav',   icon: '🔩', name: 'Scrap Magnet', max: 30, cost: (l) => 1 + Math.floor(l / 3), desc: (l) => `+10% Scrap per level (now +${l * 10}%)` },
    { id: 'eye',    icon: '🎯', name: 'Deadeye',      max: 10, cost: (l) => 2 + Math.floor(l / 2), desc: (l) => `+1.5% crit chance per level (now +${(l * 1.5).toFixed(1)}%)` },
    { id: 'boots',  icon: '👟', name: 'Light Boots',  max: 10, cost: (l) => 1 + Math.floor(l / 2), desc: (l) => `+3% move speed per level (now +${l * 3}%)` },
    { id: 'magnet', icon: '🧲', name: 'Key Magnet',   max: 8,  cost: (l) => 2 + l,                desc: (l) => `Scrap Crate keys drop +25% more often from kills and Elites per level (now +${l * 25}%)` },
    { id: 'medic',  icon: '💉', name: 'Field Medic',  max: 5,  cost: (l) => 2 + l,                desc: (l) => `Heal ${l * 10}% of your max health every time you clear a floor (+10% per level)` },
    { id: 'link',   icon: '🏙️', name: 'Tower Link',   max: 25, cost: (l) => 2 + Math.floor(l / 2), desc: (l) => `Your Basement tower bonus is +4% bigger per level (now +${l * 4}%)` },
  ];
  const bsmLv = (b, id) => (b && b.cshop && b.cshop[id]) || 0;
  const bsmTowerMult = (p) => { const b = p && p.bsm, d = (b && b.best) || 0, x = d <= 25 ? 0.02 * d : 0.5 + 0.5 * Math.log10(1 + (d - 25) / 10); return 1 + x * (1 + 0.04 * bsmLv(b, 'link')); };
  const bsmCrit = (g, id) => 0.03 + (id === 'pistol' || !id ? 0.015 * gunLv(g).c : 0) + ((id && GUNS[id] && GUNS[id].crit) || 0);   /* only the Carbine has a crit track */
  const bsmCritMult = (b) => 2.5 + 0.1 * ((b.perks && b.perks.critdmg) || 0);
  const bsmSpeed = (b) => BSM.speed * (1 + 0.03 * ((b && b.perks && b.perks.swift) || 0)) * (1 + 0.03 * bsmLv(b, 'boots'));
  const bsmDodgeCd = (b) => BOSS.dodgeCd * (1 - 0.06 * ((b && b.perks && b.perks.quick) || 0));
  const bsmJumps = (b) => 2 + ((b && b.perks && b.perks.springs) || 0);
  const combatLevel = (xp) => skillLevel(xp);
  const bsmMaxHp = (b) => Math.round((BSM.baseHp + 20 * ((b.perks && b.perks.vitality) || 0) + 5 * (combatLevel(b.xp) - 1)) * (1 + 0.1 * bsmLv(b, 'armor')));
  const bsmDmgBonus = (b) => (1 + 0.02 * (combatLevel(b.xp) - 1)) * (1 + 0.06 * bsmLv(b, 'fire'));
  // Bestiary: kill milestones per enemy type: each tier +5% damage against it and +5% Scrap from it
  const BEST_TIERS = [25, 100, 500, 2000, 10000, 50000];
  const bestTier = (n) => { let t = 0; while (t < BEST_TIERS.length && (n || 0) >= BEST_TIERS[t]) t++; return t; };
  const bestReward = (t) => Math.round(80 * Math.pow(4, t));                       // Scrap paid when you reach tier t (1-based)
  // Daily Bounties: three contracts, the same kinds for everyone, sized to your best depth
  const BOUNTY_KINDS = [
    { k: 'kill', type: 'rat', n: 60 }, { k: 'kill', type: 'crawler', n: 40 }, { k: 'kill', type: 'wisp', n: 25 }, { k: 'kill', type: 'brute', n: 12 },
    { k: 'floors', n: 10 }, { k: 'floors', n: 20 }, { k: 'nohit', n: 3 }, { k: 'scrap', n: 1 }, { k: 'warden', n: 1 },
  ];
  function bountyText(b) {
    if (b.k === 'kill') return `Defeat ${b.n} ${ENEMIES[b.type].name}s`;
    if (b.k === 'floors') return `Clear ${b.n} floors`;
    if (b.k === 'nohit') return `Clear ${b.n} floors without taking a hit`;
    if (b.k === 'scrap') return `Earn ${fmt(b.n)} Scrap`;
    return 'Defeat a Basement boss (every 10th floor)';
  }

  // ===================== SKY ISLES =====================
  // A pet-collecting incremental side mode (the classic "simulator" loop, our own content): break coin piles, crates and
  // chests with your pets and taps -> Coins buy Eggs (pets) and open the next isle -> Gems buy permanent upgrades ->
  // Rebirth resets Coins and isles for a permanent Coin multiplier and Rebirth Tokens (Rebirth Shop). Pets fuse 5 -> Golden
  // -> Rainbow; the Index pays for collecting; your rebirths lift your tower's sales (Isle Mastery); Isle Crates and isle boosts.
  const ISLE = { R: 27, speed: 6.2, jumpV: 7, gravity: 22, eye: 1.6, slots: 3, maxPets: 300, alive: 16, respawnMs: 550, tapRange: 9, petRange: 18,
    egg: [0, -17], gate: [0, 21], altar: [-15, 9], chest: [15, 9], spawn: [0, 12], tickMs: 200, hatchMs: 900, tapsPerSec: 12 };
  const ISLES = [
    { name: 'Meadow Isle',    color: '#4ade80', sky: '#93c5fd', ground: '#3f8f3a', egg: 'Sprout Egg' },
    { name: 'Coral Cove',     color: '#22d3ee', sky: '#67e8f9', ground: '#d6c08a', egg: 'Tide Egg' },
    { name: 'Ember Peaks',    color: '#f97316', sky: '#fdba74', ground: '#57534e', egg: 'Cinder Egg' },
    { name: 'Frost Fjord',    color: '#93c5fd', sky: '#e0f2fe', ground: '#e2e8f0', egg: 'Frost Egg' },
    { name: 'Candy Clouds',   color: '#f9a8d4', sky: '#fbcfe8', ground: '#f0abfc', egg: 'Sugar Egg' },
    { name: 'Clockwork Keep', color: '#facc15', sky: '#fde68a', ground: '#78716c', egg: 'Cog Egg' },
    { name: 'Mystic Grove',   color: '#a78bfa', sky: '#c4b5fd', ground: '#4c1d95', egg: 'Rune Egg' },
    { name: 'Starlight Rift', color: '#e879f9', sky: '#1e1b4b', ground: '#312e81', egg: 'Nova Egg' },
  ];
  const ISLE_RAR = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic', 'huge'];
  const ISLE_RAR_INFO = { common: { mult: 1, w: 50, color: '#94a3b8' }, uncommon: { mult: 1.6, w: 20, color: '#22c55e' }, rare: { mult: 2.6, w: 9.5, color: '#3b82f6' },
    epic: { mult: 4.4, w: 3.6, color: '#a855f7' }, legendary: { mult: 8, w: 0.8, color: '#f59e0b' }, mythic: { mult: 16, w: 0.09, color: '#ef4444' }, huge: { mult: 45, w: 0.01, color: '#ec4899' } };
  // 8 pets per egg: two commons, then one of each rarity up to a Huge. shape = how the model is built, c = colour
  const PET_LIST = [
    [['Puffling', 'blob', '#fde68a'], ['Mossbun', 'quad', '#86efac'], ['Pebblepup', 'quad', '#a8a29e'], ['Dewmouse', 'quad', '#93c5fd'], ['Clover Fox', 'quad', '#4ade80'], ['Sunpup Drake', 'dragon', '#fbbf24'], ['Petal Wyrm', 'dragon', '#f472b6'], ['Huge Puffling', 'blob', '#fde047']],
    [['Shellbit', 'bug', '#fca5a5'], ['Bubblefin', 'fish', '#67e8f9'], ['Kelp Kitten', 'quad', '#4d7c0f'], ['Tide Otter', 'quad', '#a16207'], ['Pearl Seal', 'blob', '#e2e8f0'], ['Reef Serpent', 'dragon', '#14b8a6'], ['Abyss Ray', 'fish', '#1e3a8a'], ['Huge Bubblefin', 'fish', '#22d3ee']],
    [['Cinderling', 'blob', '#f97316'], ['Ashmole', 'quad', '#44403c'], ['Lava Toad', 'blob', '#dc2626'], ['Flare Hound', 'quad', '#fb923c'], ['Magma Ram', 'quad', '#7f1d1d'], ['Blaze Phoenix', 'bird', '#f59e0b'], ['Inferno Hydra', 'dragon', '#b91c1c'], ['Huge Cinderling', 'blob', '#ea580c']],
    [['Snowpip', 'bird', '#f8fafc'], ['Icicle Imp', 'blob', '#bae6fd'], ['Frost Fawn', 'quad', '#e0f2fe'], ['Glacier Bear', 'quad', '#cbd5e1'], ['Aurora Owl', 'bird', '#5eead4'], ['Blizzard Lynx', 'quad', '#93c5fd'], ['Polar Titan', 'golem', '#e2e8f0'], ['Huge Snowpip', 'bird', '#ffffff']],
    [['Gumdrop', 'blob', '#f472b6'], ['Taffy Pup', 'quad', '#fda4af'], ['Cocoa Cub', 'quad', '#78350f'], ['Sprinkle Cat', 'quad', '#f9a8d4'], ['Lolli Llama', 'quad', '#c084fc'], ['Sugar Dragon', 'dragon', '#fb7185'], ['Bonbon Kraken', 'fish', '#a21caf'], ['Huge Gumdrop', 'blob', '#ec4899']],
    [['Cogbug', 'bug', '#ca8a04'], ['Bolt Beetle', 'bug', '#71717a'], ['Spring Hare', 'quad', '#d4d4d8'], ['Gear Hound', 'quad', '#a16207'], ['Brass Owl', 'bird', '#eab308'], ['Tick-Tock Tiger', 'quad', '#f59e0b'], ['Chrono Golem', 'golem', '#854d0e'], ['Huge Cogbug', 'bug', '#facc15']],
    [['Wisplet', 'blob', '#c4b5fd'], ['Rune Moth', 'bird', '#8b5cf6'], ['Glow Newt', 'quad', '#34d399'], ['Moon Stag', 'quad', '#e9d5ff'], ['Arcane Cat', 'quad', '#7c3aed'], ['Spirit Wolf', 'quad', '#a5b4fc'], ['Starseer Sphinx', 'dragon', '#fde68a'], ['Huge Wisplet', 'blob', '#a78bfa']],
    [['Stardust', 'blob', '#fef9c3'], ['Comet Pup', 'quad', '#bfdbfe'], ['Nebula Kit', 'quad', '#e879f9'], ['Void Fox', 'quad', '#312e81'], ['Galaxy Whale', 'fish', '#6366f1'], ['Cosmic Dragon', 'dragon', '#c026d3'], ['Singularity', 'golem', '#0f172a'], ['Huge Stardust', 'blob', '#fde047']],
  ];
  const PETS = {}, EGGS = [];
  PET_LIST.forEach((list, z) => { const ids = [];
    list.forEach(([name, shape, c], i) => { const r = ['common', 'common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic', 'huge'][i], id = 'p' + z + '_' + i;
      PETS[id] = { id, name, shape, c, r, z, pow: Math.round(4 * Math.pow(5, z) * ISLE_RAR_INFO[r].mult * (i === 1 ? 1.15 : 1)) }; ids.push(id); });
    EGGS.push({ z, name: ISLES[z].egg, pets: ids, cost: Math.round(80 * Math.pow(6.5, z)) }); });
  // 💎 Prism Egg: exclusive pets bought with Gems (power of isle 5 pets, so they carry you through the middle isles)
  const PRISM_LIST = [['Prism Pup', 'quad', '#a5f3fc', 'rare'], ['Opal Owl', 'bird', '#f5d0fe', 'epic'], ['Crystal Kitsune', 'quad', '#c4b5fd', 'legendary'], ['Diamond Drake', 'dragon', '#e0f2fe', 'legendary'], ['Aurora Serpent', 'dragon', '#5eead4', 'mythic'], ['Huge Prism Pup', 'quad', '#67e8f9', 'huge']];
  const GEM_EGG = { name: 'Prism Egg', gems: 600, pets: PRISM_LIST.map(([name, shape, c, r], i) => { const id = 'gx_' + i; PETS[id] = { id, name, shape, c, r, z: 4, prism: true, pow: Math.round(4 * Math.pow(5, 4) * ISLE_RAR_INFO[r].mult * 1.2) }; return id; }) };
  const eggPets = (z) => (z === 'gem' ? GEM_EGG.pets : EGGS[z].pets);
  const PET_TIERS = [{ name: '', mult: 1 }, { name: 'Golden', mult: 3 }, { name: 'Rainbow', mult: 9 }];
  const SHINY_CHANCE = 1 / 200, SHINY_MULT = 1.5;
  // Pet levels: every treasure your team breaks feeds XP to the equipped pets; +4% power per level, max 30
  const PET_LV_MAX = 30, petLvXp = (lv) => Math.round(8 * Math.pow(lv, 1.6));
  // Enchants (one per pet, rolled with Gems; tiers I-V). "Strength" helps that pet; the rest add up across your equipped team
  const ISLE_ENCH = {
    power:  { name: 'Strength',         icon: '💪', per: 0.10, team: false, text: (l) => `+${10 * l}% this pet's power` },
    coins:  { name: 'Coin Hoarder',     icon: '🪙', per: 0.04, team: true,  text: (l) => `+${4 * l}% Coins (team)` },
    gems:   { name: 'Gem Finder',       icon: '💎', per: 0.05, team: true,  text: (l) => `+${5 * l}% Gems (team)` },
    luck:   { name: 'Lucky',            icon: '🍀', per: 0.03, team: true,  text: (l) => `+${3 * l}% hatch luck (team)` },
    crit:   { name: 'Critical',         icon: '🎯', per: 0.02, team: true,  text: (l) => `${2 * l}% chance for triple pet hits (team)` },
    hunter: { name: 'Treasure Hunter',  icon: '🧭', per: 0.03, team: true,  text: (l) => `+${3 * l}% richer treasure spawns (team)` },
  };
  const ENCH_TIERS = [50, 28, 14, 6, 2];   // % for tier I..V
  const enchCost = (pet) => Math.round(20 * Math.pow(2, (PETS[pet.k] && PETS[pet.k].z) || 0) * (1 + (pet.t || 0)));
  const romanN = (n) => ['', 'I', 'II', 'III', 'IV', 'V'][n] || String(n);
  const FUSE_N = 5;
  const petPow = (pet) => (PETS[pet.k] ? PETS[pet.k].pow * PET_TIERS[pet.t || 0].mult * (pet.sh ? SHINY_MULT : 1) * (1 + 0.04 * ((pet.lv || 1) - 1)) * (pet.en && pet.en.k === 'power' ? 1 + ISLE_ENCH.power.per * pet.en.l : 1) : 0);
  const petName = (pet) => (pet.sh ? 'Shiny ' : '') + (PET_TIERS[pet.t || 0].name ? PET_TIERS[pet.t || 0].name + ' ' : '') + (PETS[pet.k] ? PETS[pet.k].name : '?');
  // egg odds: each rarity's weight is shared by that egg's pets of that rarity; luck multiplies rare and better
  function eggOdds(z, luck = 1) {
    const ids = eggPets(z), n = {}; for (const id of ids) n[PETS[id].r] = (n[PETS[id].r] || 0) + 1;
    const w = ids.map((id) => { const r = PETS[id].r; return (ISLE_RAR_INFO[r].w / n[r]) * (ISLE_RAR.indexOf(r) >= 2 ? luck : 1); }), tot = w.reduce((a, b) => a + b, 0);
    return ids.map((id, i) => ({ id, pct: (w[i] / tot) * 100 }));
  }
  const rollEgg = (z, luck = 1, rnd = Math.random) => { let x = rnd() * 100; for (const o of eggOdds(z, luck)) { x -= o.pct; if (x < 0) return o.id; } return eggPets(z)[0]; };
  // breakables: what lies around each isle (hp / coins scale x5 / x6.5 per isle)
  const BREAKS = {
    pile:  { name: 'Coin Pile', w: 70, hp: 1,  coins: 1,  gem: [0.01, 1] },
    crate: { name: 'Coin Crate', w: 22, hp: 3.5, coins: 4.5, gem: [0.05, 1] },
    chest: { name: 'Treasure Chest', w: 7, hp: 12, coins: 16, gem: [1, 2] },
    vault: { name: 'Sky Vault', w: 1, hp: 60, coins: 90, gem: [1, 15], key: 0.3 },
    mega:  { name: 'MEGA CHEST', w: 0, hp: 250, coins: 400, gem: [1, 40], key: 1 },   // event only
  };
  const breakHp = (z, k) => Math.round(12 * Math.pow(5, z) * BREAKS[k].hp);
  const breakCoins = (z, k) => Math.round(5 * Math.pow(6.5, z) * BREAKS[k].coins);
  const breakGems = (z, k) => Math.max(1, Math.round(BREAKS[k].gem[1] * (k === 'chest' ? 2 + z : 1 + z)));
  const gateCost = (z) => Math.round(1500 * Math.pow(6.5, z - 1));      // to open isle z (z >= 1)
  const rebirthCost = (r) => Math.round(20000 * Math.pow(4, r));
  // Gem upgrades (permanent, they survive rebirths)
  const ISLE_UPS = {
    tap:   { name: 'Tap Power',     icon: '👆', max: 30, cost: (l) => Math.round(5 * Math.pow(1.45, l)),  desc: '+50% tap damage per level' },
    power: { name: 'Pet Power',     icon: '💪', max: 40, cost: (l) => Math.round(10 * Math.pow(1.38, l)), desc: '+10% pet damage per level' },
    slots: { name: 'Pet Slots',     icon: '🐾', max: 5,  cost: (l) => [60, 200, 600, 1800, 5000][l],     desc: '+1 pet you can equip' },
    luck:  { name: 'Hatch Luck',    icon: '🍀', max: 25, cost: (l) => Math.round(12 * Math.pow(1.42, l)), desc: '+4% chance for rare and better pets per level' },
    speed: { name: 'Walk Speed',    icon: '👟', max: 10, cost: (l) => Math.round(8 * Math.pow(1.5, l)),   desc: '+5% walk speed per level' },
    multi: { name: 'Multi-Hatch',   icon: '🥚', max: 2,  cost: (l) => [80, 1200][l],                     desc: 'Hatch 3, then 5 eggs at once' },
    auto:  { name: 'Auto-Tapper',   icon: '🤖', max: 1,  cost: () => 300,                                desc: 'Taps your target 4 times a second for you' },
    autoh: { name: 'Auto-Hatcher',  icon: '🥚', max: 1,  cost: () => 500,                                desc: 'Stand at the egg and switch it on: it keeps hatching for you' },
  };
  // Rebirth Shop (Rebirth Tokens: 1 per rebirth, +1 every 5th)
  const REB_SHOP = {
    coins: { name: 'Coin Fortune',  icon: '🪙', max: 25, cost: (l) => 1 + l,          desc: '+10% Coins per level' },
    luck:  { name: 'Lucky Charm',   icon: '🍀', max: 20, cost: (l) => 1 + Math.floor(l / 2), desc: '+5% hatch luck per level' },
    gems:  { name: 'Gem Sense',     icon: '💎', max: 20, cost: (l) => 1 + l,          desc: '+10% Gems per level' },
    slot:  { name: 'Extra Leash',   icon: '🐾', max: 3,  cost: (l) => 3 * (l + 1),    desc: '+1 pet slot' },
    start: { name: 'Head Start',    icon: '🚀', max: 3,  cost: (l) => 4 * (l + 1),    desc: 'Rebirths keep one more isle open' },
    claws: { name: 'Pet Training',  icon: '🐾', max: 20, cost: (l) => 1 + Math.floor(l / 2), desc: '+10% pet damage per level' },
    tap:   { name: 'Strong Fingers', icon: '👆', max: 10, cost: (l) => 1 + Math.floor(l / 2), desc: '+25% tap damage per level' },
  };
  // 🌌 Transcend (the second prestige layer): from rebirth 10, reset your rebirths too for Stardust (1 per 5 rebirths)
  const TRANSCEND_REB = 10, stardustFor = (reb) => Math.floor(reb / 5);
  const TRANS_SHOP = {
    coinx: { name: 'Star Coins',     icon: '🌟', max: 10, cost: (l) => 1 + l,     desc: 'x1.5 Coins per level (multiplies)' },
    dmg:   { name: 'Star Claws',     icon: '🐾', max: 10, cost: (l) => 1 + l,     desc: '+25% pet damage per level' },
    luck:  { name: 'Star Luck',      icon: '🍀', max: 10, cost: (l) => 1 + l,     desc: '+10% hatch luck per level' },
    gems:  { name: 'Star Gems',      icon: '💎', max: 10, cost: (l) => 1 + l,     desc: '+25% Gems per level' },
    rebx:  { name: 'Reborn Stronger', icon: '♻️', max: 4, cost: (l) => 3 * (l + 1), desc: 'Each rebirth gives +25% more Coin bonus per level' },
    slot:  { name: 'Star Leash',     icon: '🔗', max: 2,  cost: (l) => 6 * (l + 1), desc: '+1 pet slot' },
  };
  // Daily Isle quests (3 a day, the same kinds for everyone) and playtime gifts (minutes in the isles today)
  const ISLE_QUESTS = [
    { k: 'break', n: 250, text: (n) => `Break ${n} treasures` }, { k: 'chest', n: 20, text: (n) => `Break ${n} chests or vaults` }, { k: 'hatch', n: 30, text: (n) => `Hatch ${n} eggs` },
    { k: 'fuse', n: 1, text: () => 'Fuse a pet' }, { k: 'tap', n: 400, text: (n) => `Tap ${n} times` }, { k: 'mega', n: 1, text: () => 'Crack a Mega Chest' }, { k: 'enchant', n: 2, text: (n) => `Enchant ${n} pets` },
  ];
  const PLAYTIME = [{ m: 3, r: 'gems', n: '💎 Gems' }, { m: 8, r: 'boost', n: '🚀 Isle boost' }, { m: 15, r: 'key', n: '☁️ Isle Crate key' }, { m: 25, r: 'gems2', n: '💎 Big Gem bag' }, { m: 40, r: 'egg', n: '🥚 3 free hatches' }, { m: 60, r: 'key2', n: '☁️ 2 Isle Crate keys' }];
  const isleLv = (I, k) => ((I && I.up && I.up[k]) || 0), rebLv = (I, k) => ((I && I.shop && I.shop[k]) || 0), trLv = (I, k) => ((I && I.tshop && I.tshop[k]) || 0);
  // what the enchants on your equipped team add up to
  const isleTeam = (I) => { const t = { coins: 0, gems: 0, luck: 0, crit: 0, hunter: 0 }; for (const p of (I && I.pets) || []) if (p.eq && p.en && ISLE_ENCH[p.en.k] && ISLE_ENCH[p.en.k].team) t[p.en.k] += ISLE_ENCH[p.en.k].per * p.en.l; return t; };
  const isleSlots = (I) => ISLE.slots + isleLv(I, 'slots') + rebLv(I, 'slot') + trLv(I, 'slot');
  const isleLuck = (I) => (1 + 0.04 * isleLv(I, 'luck')) * (1 + 0.05 * rebLv(I, 'luck')) * (1 + 0.1 * trLv(I, 'luck')) * (1 + isleTeam(I).luck);
  const isleHatchN = (I) => [1, 3, 5][isleLv(I, 'multi')];
  const isleSpeed = (I) => ISLE.speed * (1 + 0.05 * isleLv(I, 'speed'));
  const indexCount = (I) => Object.keys((I && I.idx) || {}).length;
  const INDEX_STEP = 5;   // every 5 pets discovered: +3% Coins forever and an Isle Crate key
  const isleCoinMult = (I) => (1 + 0.5 * ((I && I.reb) || 0) * (1 + 0.25 * trLv(I, 'rebx'))) * (1 + 0.1 * rebLv(I, 'coins')) * (1 + 0.03 * Math.floor(indexCount(I) / INDEX_STEP)) * Math.pow(1.5, trLv(I, 'coinx')) * (1 + isleTeam(I).coins);
  const isleGemMult = (I) => (1 + 0.1 * rebLv(I, 'gems')) * (1 + 0.25 * trLv(I, 'gems')) * (1 + isleTeam(I).gems);
  const isleDps = (I) => { let d = 0; for (const pet of (I && I.pets) || []) if (pet.eq) d += petPow(pet); return d * (1 + 0.1 * isleLv(I, 'power')) * (1 + 0.1 * rebLv(I, 'claws')) * (1 + 0.25 * trLv(I, 'dmg')) * (1 + 2 * Math.min(1, isleTeam(I).crit)); };
  const isleTap = (I) => Math.max(5 * (1 + 0.5 * isleLv(I, 'tap')), 0.25 * isleDps(I)) * (1 + 0.25 * rebLv(I, 'tap'));
  // Isle Mastery: your rebirths lift your tower's sales (like Mine and Basement Mastery)
  const isleTowerMult = (p) => { const r = (p && p.isle && (p.isle.rebTotal ?? p.isle.reb)) || 0;   /* lifetime rebirths: Transcending never lowers it */ return r <= 20 ? 1 + 0.025 * r : 1 + 0.5 * Math.pow(r / 20, 0.6); };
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


  // ======================= ⚡ Reactor Rush (Lab 3.0) =======================
  // An ACTIVE incremental (the user: no idle walls, every gain comes from playing): sprint down a reactor tunnel, switch lanes,
  // jump and slide past barriers, grab energy orbs. Fuel drains; orbs refill it; hits cost fuel. Every run pays ⚡ Volts for
  // upgrades, so each run goes further. ⚛️ Overcharge (prestige, once a run reaches RR.overAt metres) resets Volts and
  // upgrades for Cores: permanent perks, and lifetime Cores raise what your tower sells. Internals keep the old 'lab' names:
  // p.lab, L.iso = Cores, L.isoTotal = lifetime Cores, L.melts = Overcharges, L.up = Core perks (LAB_SHOP), L.vu = Volt upgrades.
  const THIRD_MODE_OPEN = true;
  const RR = { lanes: 3, laneW: 2.2, rowGap: 6, firstRow: 30, overAt: 2000, fuel: 20, drain: 1, hitFuel: 3, refill: 0.25, base: 12 };
  const rushSpeed = (d) => RR.base * (1 + Math.min(1.5, Math.max(0, d) / 2500));   // m/s: 12 at the start, 30 at 3750 m
  // ⚡ Volt upgrades (reset by Overcharge)
  const RUSH_UPS = [
    { id: 'tank',   icon: '🛢️', name: 'Fuel Tank',    max: 40, cost: (l) => Math.round(60 * Math.pow(1.7, l)),  desc: (l) => `+15% fuel per level (now ${Math.round(rushFuelMax({ vu: { tank: l } }))} s)` },
    { id: 'value',  icon: '💠', name: 'Orb Value',    max: 60, cost: (l) => Math.round(80 * Math.pow(1.62, l)),   desc: (l) => `+25% Volts per orb per level (now +${l * 25}%)` },
    { id: 'refill', icon: '🔋', name: 'Recharge',     max: 25, cost: (l) => Math.round(150 * Math.pow(1.75, l)),   desc: (l) => `Each orb refills +10% more fuel per level (now ${(RR.refill * (1 + 0.1 * l)).toFixed(2)} s)` },
    { id: 'magnet', icon: '🧲', name: 'Magnet',       max: 6,  cost: (l) => Math.round(1500 * Math.pow(3, l)),    desc: (l) => (l ? `Pulls orbs from ${l >= 3 ? 'every lane' : 'the next lane'} (${l}/6: wider and earlier)` : 'Pulls in orbs from the lanes next to you') },
    { id: 'shield', icon: '🛡️', name: 'Shields',      max: 5,  cost: (l) => Math.round(2500 * Math.pow(4, l)),    desc: (l) => `Start every run with ${l} shield${l === 1 ? '' : 's'} (a shield eats one hit)` },
    { id: 'combo',  icon: '🔥', name: 'Combo',        max: 20, cost: (l) => Math.round(250 * Math.pow(1.8, l)),  desc: (l) => `Orb combo caps at x${(1 + rushComboCap({ vu: { combo: l } }) * 0.02).toFixed(1)} (+10 orbs per level)` },
    { id: 'gold',   icon: '🌟', name: 'Gold Orbs',    max: 15, cost: (l) => Math.round(600 * Math.pow(1.9, l)),  desc: (l) => `${(2 + l).toFixed(0)}% of orbs are gold (x10 Volts)` },
  ];
  // ⚛️ Core perks (permanent; Perks menu → Lab tab too)
  const LAB_SHOP = [
    { id: 'volt',  icon: '⚡', name: 'High Voltage',  max: 30, cost: (l) => Math.ceil(Math.pow(1.35, l)),        desc: (l) => `Every Volt x1.5 per level (now x${fmt(Math.pow(1.5, l))})` },
    { id: 'fuel',  icon: '⛽', name: 'Reserve Tank',  max: 20, cost: (l) => Math.ceil(2 * Math.pow(1.4, l)),      desc: (l) => `+10% fuel per level, on top of upgrades (now +${l * 10}%)` },
    { id: 'yield', icon: '⚛️', name: 'Core Yield',    max: 20, cost: (l) => Math.ceil(3 * Math.pow(1.5, l)),      desc: (l) => `+20% Cores from every Overcharge per level (now +${l * 20}%)` },
    { id: 'start', icon: '🚀', name: 'Head Start',    max: 10, cost: (l) => 3 + 3 * l,                            desc: (l) => `After an Overcharge, Fuel Tank and Orb Value start at level ${l * 3}` },
    { id: 'luck',  icon: '🍀', name: 'Lucky Spark',   max: 10, cost: (l) => 2 + 2 * l,                            desc: (l) => `+1% gold orbs per level (now +${l}%)` },
    { id: 'link',  icon: '🏙️', name: 'Tower Link',    max: 20, cost: (l) => Math.ceil(5 * Math.pow(1.3, l)),      desc: (l) => `Your Rush tower bonus is +5% bigger per level (now +${l * 5}%)` },
  ];
  const labLv = (L, id) => (L && L.up && L.up[id]) || 0;
  const rushLv = (L, id) => (L && L.vu && L.vu[id]) || 0;
  const rushFuelMax = (L) => RR.fuel * (1 + 0.15 * rushLv(L, 'tank')) * (1 + 0.1 * labLv(L, 'fuel'));
  const rushRefill = (L) => RR.refill * (1 + 0.1 * rushLv(L, 'refill'));
  const rushComboCap = (L) => 50 + 10 * rushLv(L, 'combo');
  const rushGold = (L) => (2 + rushLv(L, 'gold') + labLv(L, 'luck')) / 100;
  const rushMagnet = (L) => rushLv(L, 'magnet');   // 0 none, 1-2 the next lane, 3+ every lane (and from further ahead)
  const rushVoltMult = (L) => Math.pow(1.5, labLv(L, 'volt'));
  const rushOrbValue = (L, rowDist, combo, gold) => (1 + 0.25 * rushLv(L, 'value')) * (1 + rowDist / 800) * (1 + Math.min(combo, rushComboCap(L)) * 0.02) * (gold ? 10 : 1) * rushVoltMult(L);
  const rushDistBonus = (L, d) => Math.floor(d / 10) * (1 + 0.25 * rushLv(L, 'value')) * rushVoltMult(L);
  const labMeltGain = (L) => { const b = (L && L.cBest) || 0; return b < RR.overAt ? 0 : Math.floor(Math.pow(b / RR.overAt, 2) * (1 + 0.2 * labLv(L, 'yield'))); };   /* 2000 m -> 1, 4000 m -> 4, 6000 m -> 9 */
  const labTowerMult = (p) => { const L = p && p.lab, t = (L && L.isoTotal) || 0; return 1 + 0.15 * Math.log10(1 + t) * (1 + 0.05 * labLv(L, 'link')); };
  // the track: rows every 6 m from a seed (server and client build the same one). Each row: per lane 0 empty, 1 orb, 2 wall
  // (switch lanes), 3 low barrier (jump), 4 laser bar (slide). Orbs come in lines; never all three lanes blocked.
  function rushRng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function rushRows(seed, n, goldChance) {
    const r = rushRng(seed), rows = []; let orbLane = 1, orbLeft = 0;
    for (let i = 0; i < n; i++) {
      const d = RR.firstRow + i * RR.rowGap, hard = Math.min(0.75, 0.3 + d / 6000), row = { d, lanes: [0, 0, 0], gold: [0, 0, 0] };
      if (i % 2 === 0 && r() < hard) { const free = Math.floor(r() * 3); for (let l = 0; l < 3; l++) if (l !== free && r() < 0.7) row.lanes[l] = 2 + Math.floor(r() * 3); if (row.lanes.every((x) => x === 2)) row.lanes[free] = 0; }
      if (orbLeft <= 0) { orbLane = Math.floor(r() * 3); orbLeft = 3 + Math.floor(r() * 5); }
      if (row.lanes[orbLane] === 0) { row.lanes[orbLane] = 1; row.gold[orbLane] = r() < goldChance ? 1 : 0; } orbLeft--;
      rows.push(row);
    }
    return rows;
  }
  const newLab = () => ({ volts: 0, vTotal: 0, vu: {}, iso: 0, isoTotal: 0, melts: 0, up: {}, cBest: 0, best: 0, runs: 0 });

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
  const TOWER_SLOTS = ['glass', 'trim', 'floor', 'roof', 'beacon', 'banner', 'sign'];
  const SLOT_INFO = {
    hat: ['🎩', 'Hats'], face: ['🕶️', 'Face'], top: ['👕', 'Tops'], legs: ['👖', 'Legs'], shoes: ['👟', 'Shoes'], back: ['🎒', 'Back'], aura: ['💫', 'Auras'], trail: ['✨', 'Trails'], hand: ['🧤', 'Hands'],
    glass: ['🪟', 'Glass'], trim: ['💡', 'Neon trim'], floor: ['🟫', 'Floors'], roof: ['🏛️', 'Rooftops'], beacon: ['🔆', 'Beacons'], banner: ['🚩', 'Banners'], sign: ['🔤', 'Name signs'],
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
  const rar = (i, n, list) => list[Math.min(list.length - 1, Math.floor((i / n) * list.length))];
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
  // ---- tower (shop): every slot spans the whole climb ----
  const towerLine = (slot, items) => items.forEach((o, i) => cosAdd(`tw_${slot}_${i}`, { slot, ...o, shop: true, k: i, n: items.length, rarity: rar(i, items.length, ['common', 'rare', 'epic', 'legendary']) }));
  towerLine('glass', [...COLORS.map(([n, c]) => ({ name: n + ' Glass', col: c, op: 0.3 })), ...COLORS.map(([n, c]) => ({ name: 'Deep ' + n + ' Glass', col: c, op: 0.55 }))]);
  towerLine('trim', [...COLORS.map(([n, c]) => ({ name: n + ' Neon', col: c, ei: 1.4 })), ...COLORS.map(([n, c]) => ({ name: 'Blazing ' + n + ' Neon', col: c, ei: 3 }))]);
  towerLine('floor', [...COLORS.map(([n, c]) => ({ name: n + ' Tiles', col: c })), ...COLORS.map(([n, c]) => ({ name: 'Polished ' + n + ' Tiles', col: c, shine: true }))]);
  const ROOFS = ['Spire', 'Dome', 'Antenna Mast', 'Helipad', 'Pyramid', 'Satellite Dish', 'Roof Garden', 'Clock Tower', 'Wind Turbine', 'Obelisk'];
  towerLine('roof', ROOFS.flatMap((n, i) => [['Steel', '#94a3b8'], ['Bronze', '#b87333'], ['Golden', '#fbbf24']].map(([m, c]) => ({ name: m + ' ' + n, kind: i, col: c }))).sort((a, b) => (a.col === '#94a3b8' ? 0 : a.col === '#b87333' ? 1 : 2) - (b.col === '#94a3b8' ? 0 : b.col === '#b87333' ? 1 : 2) || a.kind - b.kind));
  towerLine('beacon', COLORS.map(([n, c], i) => ({ name: n + ' Beacon', col: c, size: 1 + (i / COLORS.length) * 1.2 })));
  towerLine('banner', [...COLORS.slice(0, 30).map(([n, c], i) => ({ name: n + ' Banners', col: c, col2: COLORS[(i * 7 + 3) % 40][1], pat: 0 })), ...COLORS.slice(10, 40).map(([n, c], i) => ({ name: n + ' Royal Banners', col: c, col2: '#fbbf24', pat: 1 }))]);
  towerLine('sign', COLORS.map(([n, c]) => ({ name: n + ' Sign', col: c })));
  // ---- tower exclusives: only from crates, animated ----
  [['glass', 'prism', 'Prism Glass', '#ff3d7f', 'rainbow'], ['glass', 'galaxy', 'Galaxy Glass', '#4c1d95', 'galaxy'], ['glass', 'molten', 'Molten Glass', '#f97316', 'pulse'],
   ['trim', 'rainbow', 'Rainbow Neon', '#ff3d7f', 'rainbow'], ['trim', 'plasma', 'Plasma Neon', '#22d3ee', 'pulse'], ['trim', 'star', 'Starlight Neon', '#fef08a', 'pulse'],
   ['floor', 'gold', 'Gold Leaf Floors', '#fbbf24', null], ['floor', 'void', 'Void Floors', '#1e1b4b', 'pulse'],
   ['roof', 'holo', 'Holo Crown', '#22d3ee', 'rainbow'], ['roof', 'hole', 'Black Hole', '#7c3aed', 'galaxy'],
   ['beacon', 'nova', 'Supernova Beacon', '#ffffff', 'rainbow'], ['banner', 'aurora', 'Aurora Banners', '#14b8a6', 'rainbow'], ['sign', 'prism', 'Prismatic Sign', '#ff3d7f', 'rainbow']]
    .forEach(([slot, k, n, c, anim]) => cosAdd(`twx_${slot}_${k}`, { slot, name: n, col: c, col2: '#ffffff', anim, rarity: 'mythic', exclusive: true, kind: slot === 'roof' ? (k === 'holo' ? 10 : 11) : undefined, size: 2.6, op: 0.4, ei: 3, pat: 1 }));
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
   ['aura', 'aura_ms_lab', 'Isotope Aura', null, '#84cc16', 21, 'epic'], ['trail', 'trail_ms_gold', 'Golden Trail', null, '#fbbf24', 26, 'legendary'], ['face', 'face_ms_visor', 'Architect Visor', 'visor', '#38bdf8', 30, 'legendary'],
   ['back', 'back_ms_wings', 'Ascended Wings', 'wings', '#fef08a', 34, 'legendary'], ['top', 'top_ms_suit', 'Tycoon Suit', 'suit', '#111827', 38, 'legendary'], ['hat', 'hat_ms_crown', 'Crown of the Tower', 'crown', '#fbbf24', 42, 'mythic'],
   ['aura', 'aura_ms_eternal', 'Eternal Aura', null, '#ff3d7f', 46, 'mythic'], ['hand', 'hand_ms_star', 'Star Gauntlet', 'goldg', '#fde68a', 44, 'mythic'], ['shoes', 'shoes_ms_rocket', 'Prestige Rockets', null, '#a855f7', 40, 'mythic']]
    .forEach(([slot, id, name, kind, col, mil, rarity]) => cosAdd(id, { slot, name, col, rarity, mil, ...(slot === 'top' ? { style: kind, col2: '#fbbf24', pattern: rarity === 'mythic' ? 'glow' : undefined } : slot === 'shoes' ? { style: 'rocket' } : kind ? { kind } : {}), ...(slot === 'aura' && rarity === 'mythic' ? { anim: 'rainbow' } : {}), ...(slot === 'hand' ? { metal: 0.9 } : {}) }));
  [['roof', 'crown', 'Milestone Crown', '#fbbf24', 'pulse', 33, 10], ['beacon', 'star', 'Star Beacon', '#fef08a', 'rainbow', 37, null], ['banner', 'legend', 'Legend Banners', '#a855f7', 'rainbow', 41, null], ['glass', 'diamond', 'Diamond Glass', '#a5f3fc', 'rainbow', 45, null], ['trim', 'eternal', 'Eternal Neon', '#ff3d7f', 'rainbow', 47, null]]
    .forEach(([slot, k, n, c, anim, mil, kind]) => cosAdd(`twm_${slot}_${k}`, { slot, name: n, col: c, col2: '#ffffff', anim, rarity: 'mythic', mil, kind: kind ?? undefined, size: 2.8, op: 0.45, ei: 3, pat: 1 }));
  const COS_LIST = Object.values(COS);
  const cosOfSlot = (slot) => COS_LIST.filter((c) => c.slot === slot);
  // ---- tower shop gates and prices ----
  // Your climb as one number: absolute floors built (Ascension a, floor f -> a*50 + f). Shop item k of n in a slot unlocks
  // at an even share of the climb, from floor 1 of the first set to floor 1 of the 51st set (Ascension 50).
  const CLIMB_MAX = 50 * 50 + 1;
  const climbOf = (p) => ((p && p.asc) || 0) * TOWER.SET + Math.min(TOWER.SET, (p && p.floors) || 1);
  const cosGate = (c) => (c.shop ? 1 + Math.round(Math.pow(c.k / Math.max(1, c.n - 1), 1.15) * (CLIMB_MAX - 1)) : 0);
  const gateText = (g) => { const a = Math.floor((g - 1) / TOWER.SET), f = ((g - 1) % TOWER.SET) + 1; return a ? `Ascension ${a} · floor ${f}` : `floor ${f}`; };
  // currency: most cost cash, some Shards, some Prestige Stars; prices follow what that point of the climb is worth
  const cosCurrency = (c) => (!c.shop ? null : (c.k * 7 + c.slot.length) % 9 < 5 ? 'cash' : (c.k * 7 + c.slot.length) % 9 < 8 ? 'shards' : 'stars');
  function cosPrice(c) {
    if (!c.shop) return 0; const g = cosGate(c), t = (g - 1) / (CLIMB_MAX - 1), cur = cosCurrency(c);
    const asc = Math.floor((g - 1) / TOWER.SET);   // floor prices restart each set while income keeps growing: scale cash by the set's ore value and Ascension bonus
    if (cur === 'cash') return Math.round(1.5 * TOWER.floorCost((g - 1) % TOWER.SET) * Math.pow(ERA_PRICE_MULT, asc) * ascSellMult(asc) * (1 + (c.k % 3) * 0.25));
    if (cur === 'stars') return Math.max(1, Math.round(1 + t * 59));
    const m = Math.round(t * 50 * 26), pr = Math.floor(m / 26), rk = m % 26;   // as if your mine climbed alongside your tower
    return Math.max(50, Math.round(pr ? 0.15 * prestigeCost(pr - 1) * (0.3 + 0.7 * rk / 25) : 0.6 * rankCost(rk, 0)));
  }
  // ---- 🏅 Milestones: one ladder across every mode. Tower shop pieces and milestone rewards unlock (free) as you climb it ----
  const achTiers = (p) => ACH_TRACKS.reduce((a, t) => a + Math.min(t.tiers.length, ((p && p.ach) || {})[t.id] || 0), 0);
  const MS_STAT = {
    climb: (p) => climbOf(p), asc: (p) => (p && p.asc) || 0, level: (p) => (p && p.level) || 1, mine: (p) => mineMastery(p && p.mine), bsm: (p) => (p && p.bsm && p.bsm.best) || 0,
    medals: (p) => (p && p.medalN) || 0, lab: (p) => (p && p.lab && p.lab.isoTotal) || 0, crates: (p) => (p && p.stats && p.stats.crates) || 0, ach: (p) => achTiers(p),
  };
  const MS_TEXT = { climb: (n) => gateText(n), asc: (n) => `Ascension ${n}`, level: (n) => `Level ${n}`, mine: (n) => (n < 26 ? `Mine rank ${RANKS[n]}` : `Mine Prestige ${Math.floor(n / 26)}`), bsm: (n) => `Basement B${n}`,
    medals: (n) => `${n} Floor Medals`, lab: (n) => `${fmt(n)} lifetime Rush Cores`, crates: (n) => `Open ${n} crates`, ach: (n) => `${n} achievement tiers` };
  const MILESTONES = [
    ['climb', 2], ['level', 5], ['mine', 4], ['climb', 4], ['crates', 10], ['bsm', 5], ['medals', 3], ['level', 12], ['climb', 8], ['mine', 12], ['bsm', 10], ['lab', 1], ['ach', 15], ['climb', 12],
    ['mine', 26], ['bsm', 15], ['crates', 50], ['medals', 10], ['climb', 18], ['level', 25], ['lab', 5], ['bsm', 20], ['mine', 78], ['climb', 25], ['ach', 40], ['medals', 25], ['bsm', 30], ['climb', 35],
    ['mine', 260], ['lab', 50], ['level', 45], ['crates', 250], ['climb', 50], ['asc', 1], ['bsm', 40], ['mine', 650], ['medals', 60], ['asc', 2], ['bsm', 60], ['lab', 500], ['asc', 5], ['mine', 1300],
    ['ach', 90], ['asc', 10], ['bsm', 100], ['lab', 5000], ['asc', 25], ['asc', 50],
  ].map(([k, n]) => ({ k, n, text: MS_TEXT[k](n) }));
  const msDone = (p, i) => { const m = MILESTONES[i]; return !!m && MS_STAT[m.k](p) >= m.n; };
  const msCount = (p) => MILESTONES.reduce((a, m, i) => a + (msDone(p, i) ? 1 : 0), 0);
  // which milestone a cosmetic waits for: milestone rewards say so; shop piece k of n spreads over the ladder
  const cosMilestone = (c) => (c.mil !== undefined ? c.mil : c.shop ? Math.min(MILESTONES.length - 1, Math.round(Math.pow(c.k / Math.max(1, c.n - 1), 1.1) * (MILESTONES.length - 1))) : -1);
  const cosUnlocked = (p, c) => { const i = cosMilestone(c); return i >= 0 && msDone(p, i); };
  // what a crate can drop: player items + hand items + tower exclusives (not the shop's tower pieces)
  const CRATE_POOL = COS_LIST.filter((c) => !c.shop && !c.base && c.mil === undefined);
  // 🎰 Casino: Slots (RTP ~97.9%), Wheel of Fortune (~96.5%), Coin Flip (pays x1.94 = 97%). Bets: up to 25% of your cash.
  const CASINO = {
    maxShare: 0.25, minBet: 10, gapMs: 1100,
    slots: { sym: [['🍒', 30], ['🍋', 24], ['🔔', 18], ['⭐', 12], ['💎', 7], ['7️⃣', 4]], three: { '🍒': 4, '🍋': 8, '🔔': 15, '⭐': 30, '💎': 100, '7️⃣': 500 }, twoCherry: 1.5, oneCherry: 0.4, ms: 2400 },
    wheel: { segs: [0, 1.2, 0, 0.5, 0, 2, 0, 1.2, 0, 6, 0, 0.5, 0, 1.2, 0, 3, 0, 0.5, 2, 1.2], ms: 3600 },   // 20 segments: 9 x0, 3 x0.5, 4 x1.2, 2 x2, 1 x3, 1 x6
    coin: { pay: 1.94, ms: 1300 },
    // European roulette: 37 pockets, pays like the real table (RTP 36/37 = 97.3%)
    roulette: { ms: 4600, order: [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26],
      red: [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36] },
    // Crash: the multiplier grows e^(k t); the crash point is 0.97 / (1 - u) (3% of rounds crash at once), capped at 1000x
    crash: { k: 0.09, edge: 0.97, max: 1000 },
    // Blackjack: infinite shoe, dealer stands on all 17s, blackjack pays 3:2, double on any first two cards
    bj: { bjPay: 2.5 },
    // one free spin a day on the wheel: these prizes instead of multipliers
    free: [['🔑 Common key', 'key_c', 6], ['💎 Rare key', 'key_r', 3], ['🎰 Cash (2 min of income)', 'cash', 6], ['🚀 Boost', 'boost', 4], ['👑 Legendary key', 'key_l', 1]],
  };
  const casinoMaxBet = (cash) => Math.max(0, Math.floor((cash || 0) * CASINO.maxShare));
  // roulette bets: what a pick covers and what it pays (stake included)
  const rouletteWin = (pick, n) => { const R = CASINO.roulette.red, t = pick && pick.type;
    if (t === 'num') return (pick.n | 0) === n ? 36 : 0; if (n === 0) return 0;
    if (t === 'red') return R.includes(n) ? 2 : 0; if (t === 'black') return !R.includes(n) ? 2 : 0; if (t === 'odd') return n % 2 ? 2 : 0; if (t === 'even') return n % 2 ? 0 : 2;
    if (t === 'low') return n <= 18 ? 2 : 0; if (t === 'high') return n >= 19 ? 2 : 0; if (t === 'd1') return n <= 12 ? 3 : 0; if (t === 'd2') return n >= 13 && n <= 24 ? 3 : 0; if (t === 'd3') return n >= 25 ? 3 : 0; return 0; };
  const crashMult = (ms) => Math.min(CASINO.crash.max, Math.exp(CASINO.crash.k * Math.max(0, ms) / 1000));
  const bjValue = (cards) => { let v = 0, a = 0; for (const c of cards) { const r = c.slice(0, -1); if (r === 'A') { a++; v += 11; } else v += ['J', 'Q', 'K'].includes(r) ? 10 : +r; } while (v > 21 && a) { v -= 10; a--; } return v; };
  // 📰 What's new: shown once after each update (newest first). Add an entry at the TOP with a new id for every update.
  const CHANGELOG = [
    { id: '2026-11-13d', date: 'Nov 13, 2026', title: '⚡ Reactor Rush is back & fully upgraded!', items: [
      '⚡ Key 4 / Toolbar ⚡ Rush: sprint down the reactor tunnel, switch lanes (A / D), jump (Space) and slide (S) past barriers and lasers, and grab energy orbs.',
      '📱 Touch & trackpad friendly: mobile/touch players can swipe left/right to change lanes, swipe up to jump, and swipe down to dive/slide.',
      '🔋 Full integration: Rush Crates drop from gameplay, Great Works gains points from your runs, and daily quests feature Rush challenges.',
      '⚛️ Reach 2,000 m to Overcharge for Cores and permanent tower sell bonuses (Perks → Rush).',
    ] },
    { id: '2026-11-13c', date: 'Nov 13, 2026', title: '🧍 Character upgrade: new bodies, new gear', items: [
      '🧍 Better characters: knees and elbows that bend, hands with fingers and a thumb, ears, a belt, blinking painted eyes, plus four new hair styles (Ponytail, Afro, Waves, Undercut) and six new hair colours.',
      '🪞 The Style menu (G) now has a live, rotating 3D preview of your character, and two new buttons: 🎲 Random outfit and 🧺 Take everything off.',
      '🎩 90+ new cosmetics to find in crates: samurai, tricorn, jester, cat ears, fox ears, mushroom, headset, pumpkin, sombrero and laurel hats; goggles, cyber mask, scarf, war paint, laser eye, gas mask, VR headset and blush faces.',
      '👕 New clothes: steel/gilded/obsidian armour, tactical vests, robes, ponchos, jerseys, kimonos, greaves, cargo pants, kilts, plated boots, light-up sneakers and winged sandals.',
      '🎒 New backs (shields, quiver, parasol, hoverboard, banner, butterfly wings), auras that orbit, form a pillar or bloom, trails that rise, fall or burst as confetti, and claws, boxing gloves, mittens and wristbands for your hands.',
      '🎁 Everything new drops from the same crates. 🧤 Hand items stay the rarest.',
    ] },
    { id: '2026-11-13b', date: 'Nov 13, 2026', title: 'Reactor Rush is closed for now', items: [
      '🚧 The third mode (key 4) is closed while we work out something better. Nothing is lost: your ⚛️ Cores and the tower bonus they give stay.',
      '🔑 Leftover Rush Crate keys became Common Crate keys.',
    ] },
    { id: '2026-11-13a', date: 'Nov 13, 2026', title: '⚡ Reactor Rush replaces the Lab', items: [
      '⚡ The Lab is gone. Key 4 is now REACTOR RUSH: sprint down a neon reactor tunnel, switch lanes (A / D), jump (Space) and slide (S) past barriers and lasers, and grab energy orbs.',
      '⛽ Fuel drains as you run; orbs refill it, hits cost fuel. Every run pays ⚡ Volts for upgrades (fuel tank, orb value, recharge, magnet, shields, combo, gold orbs), so every run goes further.',
      '⚛️ Reach 2,000 m in a run to Overcharge: trade your Volts and upgrades for Cores (permanent perks, and your tower sells for more).',
      '🔁 Your old Lab progress: lifetime Isotopes became lifetime Cores (your tower bonus stays), and everything you spent on Lab perks came back as Cores.',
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
      '⚛️ THE LAB IS NEW: a walk-in Merge Reactor (key 4). Pick up energy cores and drop them on a core of the same tier to fuse them; a printer drops free cores, ☢️ Meltdowns still give Isotopes. Old Data became Isotopes.',
      '⛏️ Mine Expansion (Workshop → gear): make your mine wider and deeper, up to 32 × 32 blocks.',
      '🏗️ The Architect perk is gone: everyone who had it got their ⭐ Stars back.',
      '📰 This changelog! Find it again any time on the toolbar or in the Menu.',
    ] },
    { id: '2026-11-12b', date: 'Nov 12, 2026', title: 'Sky Climb, cameras and more', items: [
      '🧗 Sky Climb: a spiral of floating platforms in the Capital. Reach the top once a day for a rare key, cash and XP.',
      '📷 Third person: scroll out in first person (or F5). 🎥 Free camera: N. Right mouse frees the cursor.',
      '👥 Players tab on the leaderboard: everyone, online first, and where they are.',
      '🏛️ Every mode builds the Great Works now: mined blocks, Basement kills and Lab Meltdowns add points.',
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

  // 🧗 Sky Climb: 40 platforms spiralling up to ~29 m (each step 0.72 m up, a jump reaches 1.08 m); the top pays a daily reward
  const PARKOUR = (() => { const c = hubSites(0, 0).center, ax = c.x + 30, ay = c.y + 20, N = 40, P = [];
    for (let i = 0; i < N; i++) { const a = i * 0.52, r = 6.5; P.push({ x: ax + Math.cos(a) * r, y: ay + Math.sin(a) * r, h: 0.55 + i * 0.72, s: i === N - 1 ? 3.4 : 2.1 }); }
    return { ax, ay, P, top: P[N - 1] }; })();
  /* the highest platform top under (x, y) that is at or below height z (0 = the ground) */
  const pkGround = (x, y, z) => { let g = 0; for (const q of PARKOUR.P) if (q.h <= z + 0.001 && q.h > g && Math.abs(x - q.x) <= q.s / 2 && Math.abs(y - q.y) <= q.s / 2) g = q.h; return g; };
  return {
    CASINO, casinoMaxBet, rouletteWin, crashMult, bjValue, CHANGELOG, PARKOUR, pkGround,
    MILESTONES, msDone, msCount, cosMilestone, cosUnlocked, achTiers,
    COS, COS_LIST, COS_RARITY, RARITY_ORDER, PLAYER_SLOTS, TOWER_SLOTS, SLOT_INFO, SKIN_TONES, HAIR_STYLES, HAIR_COLORS, cosOfSlot, climbOf, cosGate, gateText, cosCurrency, cosPrice, CRATE_POOL,
    TICK_MS, TICK, CHUNK, AOI, DIRS, ck, parseCk, chunkOf, districtOfChunk, dk, isHubChunk, hubSites, spiral, districtName,
    hash2, vnoise, RAWS, tileInfo, chunkTiles, vaultOf, inVault, TOWER, footOf, inFoot, isElevTile, wallBlocks,
    ITEMS, ITEM_IDS, LINES, LINE_SLOTS, lineMachines, slotAt, usedSlots, lineCost, addonCost,
    absF, topFloorLines, topFloorReady, floorReqLv, floorReqUpg, floorReqExp, floorReqText, linePos, lineValueMult, floorOreMult, orePriceAt, beltTierFor, ORE_BASE, ERA_SETS, ORE_STEP, oreOfFloor, floorsInSet, maxFloorsFor, ascSellMult, oreValue, MACHINES, MACHINE_ORDER, machineCost, GILD_MULT, BELT_TIERS, TIER_COLORS, UPGRADER_MAX_PASSES, upgraderMult, exportBonus,
    canUpgrade, maxLevel, tierName, tierStat, upgradeCost, levelOf, upgradesSpent, countOf, claimCost,
    THIRD_MODE_OPEN, RR, rushSpeed, RUSH_UPS, LAB_SHOP, labLv, rushLv, rushFuelMax, rushRefill, rushComboCap, rushGold, rushMagnet, rushVoltMult, rushOrbValue, rushDistBonus, labMeltGain, labTowerMult, rushRng, rushRows, newLab, sideMult,
    PRISON_SHOP, OLD_TOWER_PERKS, BSM_SHOP, bsmLv, prisonLv, pmShards, pmDrops, pmSpeed, enchMax, COMBO, comboMult, MINE_CONTRACTS, contractTarget, RUSH, pickCost, MINE, BLOCKS, RANKS, rankCost, prestigeCost, prestigeTier, MINING_MAX, MINE_XP_RATE, SKILL_XP, skillLevel, mineSellMult, mineMastery, masteryMult, mineComposition, ENCHANTS, BACKPACK, bpCap, mineSize, mineExpandCost, breakTime,
    QUESTS, walkSpeed, SPRINT, CORE, STAR_FLOOR_EVERY, ascendStars, PRESTIGE_SHOP, shopLv, offlineRate, floorPrice,
    MEDALS, MEDAL_BONUS, lineProgress, floorProgress, medalOfProgress, medalCount, mineTheme, blockColor, sc, xpForLevel, FLOOR_XP, levelReward, PICKAXES, BOOSTS, BOOST_DESC, boostText, boostMult, pickBoost, CRATE_POOLS, poolOf, poolW, rollPool, poolOdds, CRATES, LEVEL_UNLOCKS, ACH_TRACKS, achReward, ACH_TIERS, achPoints, DAILY_POOL, sumProduced, GUILD, BOSS, bossHitDamage, DAY_MS,
    fmt, bossComboMult,
    ISLE, ISLES, ISLE_RAR, ISLE_RAR_INFO, PETS, EGGS, PET_TIERS, FUSE_N, GEM_EGG, eggPets, SHINY_CHANCE, SHINY_MULT, PET_LV_MAX, petLvXp, ISLE_ENCH, ENCH_TIERS, enchCost, romanN, TRANSCEND_REB, stardustFor, TRANS_SHOP, ISLE_QUESTS, PLAYTIME, trLv, isleTeam, petPow, petName, eggOdds, rollEgg, BREAKS, breakHp, breakCoins, breakGems, gateCost, rebirthCost, ISLE_UPS, REB_SHOP, isleLv, rebLv, isleSlots, isleLuck, isleHatchN, isleSpeed, indexCount, INDEX_STEP, isleCoinMult, isleGemMult, isleDps, isleTap, isleTowerMult,
    BSM, ENEMIES, bsmRay, BSM_EYE, bsmHpMult, bsmDmgMult, bsmScrapMult, bsmBossFloor, bsmBoss, BSM_LAYOUTS, BSM_MODS, bsmPush, bsmBlocked, bsmInObs, bsmFloorPlan, GUNS, GUN_IDS, GUN_MODS, GUN_MODSET, gunMod, gunSpinUp, gunSpread, gunBlast, gunSplash, gunRangeMult, OLD_MODCOST, gunLv, modCost, gunDmg, gunRate, PERKS, perkCost, bsmMaxFloor, bsmCheckpoint, bsmTowerMult, bsmCrit, bsmCritMult, bsmSpeed, bsmDodgeCd, bsmJumps,
    combatLevel, bsmMaxHp, bsmDmgBonus, BEST_TIERS, bestTier, bestReward, BOUNTY_KINDS, bountyText, bountyReward,
    WORKS, WORK_IDS, WORK_STAGES, WORK_TARGETS, WORK_DAILY_FULL, WORK_OVER_CAP, workStage, workPoints, worksEffects, WORK_POINT_RATE, WORK_SHARE_DEFAULT, CONTRIB_RANKS, contribRank,
  };
});
