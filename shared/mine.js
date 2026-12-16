// ⛏️ MINE v2 (U10-P1 Vertical Slice, MINE_V2=1) — shared pure math, strata, ores, gear & deterministic 3D block generator.
// UMD module: works in Node (require('./shared/mine.js')) and Browser (window.MINE).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MINE = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // ---------------- Shaft & Stratum Constants ----------------
  const SHAFT = {
    W: 20,
    D: 20,
    STRATUM_H: 50,
    MAX_DEPTH: 400,
  };
  const PHASE1_MAX_DEPTH = 150; // Phase 1 playable depth: Strata 1–3 (0–150 m)
  const CELLS_PER_STRATUM = SHAFT.W * SHAFT.D * SHAFT.STRATUM_H; // 20,000 cells per 50m stratum

  const BULK_THRESHOLD = 0.90;
  const BULK_BONUS = 0.25;
  const PACK_MAX_LV = 25;
  const LAMP_MAX_LV = 8;
  const RECALL_CD_MS = 15000;
  const REFRESH_CD_MS = 60000;
  const SUIT_KEEP_RATIO = 0.85; // Approved default 2A: Soft Suit Shield keeps 85% cargo

  // ---------------- Blocks & Ore Table (Phase 1: Strata 1–3) ----------------
  // kind: 0 = rock/dirt, 1 = metallic ore, 2 = crystal/gem, 3 = dense volcanic stone (matches mineVoxelMat aKind)
  const BLOCKS = [
    { id: 0, key: 'air',    name: 'Air',           hardness: 0,   value: 0,   xp: 0,  reqTier: 0, color: '#000000', kind: 0 },
    { id: 1, key: 'dirt',   name: 'Dirt',          hardness: 1.0, value: 2,   xp: 2,  reqTier: 1, color: '#8d6748', kind: 0 },
    { id: 2, key: 'stone',  name: 'Stone',         hardness: 1.5, value: 4,   xp: 3,  reqTier: 1, color: '#7c818a', kind: 0 },
    { id: 3, key: 'coal',   name: 'Coal',          hardness: 1.8, value: 9,   xp: 5,  reqTier: 1, color: '#2b2e35', kind: 1 },
    { id: 4, key: 'copper', name: 'Copper',        hardness: 2.4, value: 18,  xp: 8,  reqTier: 1, color: '#c87442', kind: 1 },
    { id: 5, key: 'iron',   name: 'Iron',          hardness: 3.2, value: 32,  xp: 12, reqTier: 2, color: '#b8bec8', kind: 1 },
    { id: 6, key: 'quartz', name: 'Quartz',        hardness: 3.8, value: 55,  xp: 18, reqTier: 2, color: '#eef2ff', kind: 2 },
    { id: 7, key: 'basalt', name: 'Basalt',        hardness: 5.0, value: 14,  xp: 10, reqTier: 3, color: '#3a3d46', kind: 3 },
    { id: 8, key: 'silver', name: 'Silver',        hardness: 6.2, value: 95,  xp: 28, reqTier: 3, color: '#d6e2f0', kind: 1 },
    { id: 9, key: 'geode',  name: 'Geode Crystal', hardness: 8.5, value: 260, xp: 65, reqTier: 3, color: '#c05cff', kind: 2 },
  ];

  const BLOCK_BY_KEY = Object.create(null);
  const BLOCK_ID = Object.create(null);
  for (let i = 0; i < BLOCKS.length; i++) {
    BLOCK_BY_KEY[BLOCKS[i].key] = BLOCKS[i];
    BLOCK_ID[BLOCKS[i].key] = BLOCKS[i].id;
  }

  function blockInfo(idOrKey) {
    if (typeof idOrKey === 'number') return BLOCKS[idOrKey] || BLOCKS[0];
    return BLOCK_BY_KEY[idOrKey] || BLOCKS[0];
  }

  // ---------------- Phase 1 Strata (0–150 m) ----------------
  const STRATA = [
    {
      index: 0,
      id: 'topsoil',
      name: 'Topsoil & Quarry',
      minY: 0,
      maxY: 50,
      reqTool: 1,
      badgeColor: '#c9975b',
      fogColor: '#8fb4cc',
      ambient: 0.72,
      ores: ['dirt', 'stone', 'coal', 'copper', 'iron', 'quartz'],
    },
    {
      index: 1,
      id: 'copper',
      name: 'Copper Cavern',
      minY: 50,
      maxY: 100,
      reqTool: 2,
      badgeColor: '#d47c46',
      fogColor: '#364454',
      ambient: 0.36,
      ores: ['stone', 'basalt', 'copper', 'iron', 'quartz', 'silver'],
    },
    {
      index: 2,
      id: 'basalt',
      name: 'Basalt Shelf',
      minY: 100,
      maxY: 150,
      reqTool: 3,
      badgeColor: '#9b6bff',
      fogColor: '#1a1c26',
      ambient: 0.14,
      ores: ['basalt', 'iron', 'quartz', 'silver', 'geode'],
    },
  ];

  // ---------------- Tools Tier 1–3 ----------------
  const TOOLS = [
    { tier: 1, id: 'iron_pick',        name: 'Iron-Tipped Pick',  power: 1.0, reach: 4.5, cost: 0,    desc: 'Reliable starter pick for Topsoil & Quarry.' },
    { tier: 2, id: 'reinforced_auger', name: 'Reinforced Auger',  power: 2.2, reach: 5.0, cost: 450,  desc: '2.2x dig power. Cuts through Copper Cavern rock.' },
    { tier: 3, id: 'rotary_bore',      name: 'Rotary Bore',       power: 4.5, reach: 5.5, cost: 2400, desc: '4.5x dig power. Cracks Basalt Shelf & Geode Vaults.' },
  ];

  function toolSpec(tier) {
    const t = Math.max(1, Math.min(TOOLS.length, Math.floor(Number(tier) || 1)));
    return TOOLS[t - 1];
  }

  // ---------------- Cargo Pack (Lv 1–25) ----------------
  function packCap(packLv) {
    const lv = Math.max(1, Math.min(PACK_MAX_LV, Math.floor(Number(packLv) || 1)));
    return Math.round(25 + (lv - 1) * 15 + Math.floor((lv - 1) * (lv - 1) * 0.6));
  }

  function packUpgradeCost(packLv) {
    const lv = Math.max(1, Math.min(PACK_MAX_LV, Math.floor(Number(packLv) || 1)));
    if (lv >= PACK_MAX_LV) return 0;
    return Math.round(60 * Math.pow(1.42, lv - 1));
  }

  // ---------------- Headlamp (Lv 1–8) ----------------
  function lampSpec(lampLv) {
    const lv = Math.max(1, Math.min(LAMP_MAX_LV, Math.floor(Number(lampLv) || 1)));
    return {
      level: lv,
      radius: 7 + (lv - 1) * 2.5,
      intensity: +(1.2 + (lv - 1) * 0.45).toFixed(2),
      cost: lv >= LAMP_MAX_LV ? 0 : Math.round(90 * Math.pow(1.65, lv - 1)),
    };
  }

  function lampUpgradeCost(lampLv) {
    return lampSpec(lampLv).cost;
  }

  // ---------------- Elevator Stops (0 m, 50 m, 100 m) ----------------
  const ELEVATOR_STOPS = [
    { depth: 0,   stratum: 0, name: 'Surface Outpost (0 m)', cost: 0 },
    { depth: 50,  stratum: 1, name: 'Copper Cavern (50 m)',  cost: 350 },
    { depth: 100, stratum: 2, name: 'Basalt Shelf (100 m)',  cost: 1600 },
  ];

  function elevatorStop(depth) {
    const d = Number(depth);
    for (let i = 0; i < ELEVATOR_STOPS.length; i++) {
      if (ELEVATOR_STOPS[i].depth === d) return ELEVATOR_STOPS[i];
    }
    return null;
  }

  // ---------------- Deterministic 3D Hash & Value Noise (Zero Allocation) ----------------
  function hashInt(seed, x, y, z) {
    let h = (seed | 0) ^ 0x9e3779b9;
    h = Math.imul(h ^ (x | 0), 0x85ebca6b);
    h = Math.imul(h ^ (y | 0), 0xc2b2ae35);
    h = Math.imul(h ^ (z | 0), 0x27d4eb2f);
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d);
    h ^= h >>> 12;
    return h >>> 0;
  }

  function hash01(seed, x, y, z) {
    return hashInt(seed, x, y, z) / 4294967296;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smooth(t) {
    return t * t * (3 - 2 * t);
  }

  // Fast trilinear value noise in [0, 1), zero heap allocations
  function valueNoise3(seed, x, y, z, scale) {
    const sx = x / scale;
    const sy = y / scale;
    const sz = z / scale;
    const x0 = Math.floor(sx), y0 = Math.floor(sy), z0 = Math.floor(sz);
    const fx = smooth(sx - x0), fy = smooth(sy - y0), fz = smooth(sz - z0);
    const x1 = x0 + 1, y1 = y0 + 1, z1 = z0 + 1;

    const c000 = hash01(seed, x0, y0, z0);
    const c100 = hash01(seed, x1, y0, z0);
    const c010 = hash01(seed, x0, y1, z0);
    const c110 = hash01(seed, x1, y1, z0);
    const c001 = hash01(seed, x0, y0, z1);
    const c101 = hash01(seed, x1, y0, z1);
    const c011 = hash01(seed, x0, y1, z1);
    const c111 = hash01(seed, x1, y1, z1);

    const x00 = lerp(c000, c100, fx);
    const x10 = lerp(c010, c110, fx);
    const x01 = lerp(c001, c101, fx);
    const x11 = lerp(c011, c111, fx);
    return lerp(lerp(x00, x10, fy), lerp(x01, x11, fy), fz);
  }

  // ---------------- Pure Deterministic Block Generator ----------------
  // Leaves y = 0 surface clear (0 = air); generates Strata 1–3 with ore veins,
  // Stratum 2 micro-caverns, and Stratum 3 Geode Vaults (basalt shell + geode crystal core).
  function blockAt(seed, x, y, z) {
    const ix = x | 0, iy = y | 0, iz = z | 0;
    if (ix < 0 || ix >= SHAFT.W || iz < 0 || iz >= SHAFT.D) return 0;
    if (iy <= 0 || iy >= SHAFT.MAX_DEPTH) return 0;

    const s = seed | 0;
    const n1 = hash01(s + 17, ix, iy, iz);
    const vein = valueNoise3(s + 101, ix, iy, iz, 3.2);

    // Stratum 1: Topsoil & Quarry (1..49)
    if (iy < 50) {
      if (iy <= 4) {
        if (n1 < 0.08) return 3; // coal
        if (n1 < 0.22) return 2; // stone
        return 1;                // dirt
      }
      const depthFrac = iy / 50;
      if (vein > 0.78 && n1 < 0.10 + depthFrac * 0.14) return 6; // quartz
      if (vein > 0.72 && n1 < 0.18 + depthFrac * 0.16) return 5; // iron
      if (vein > 0.65 && n1 < 0.30 + depthFrac * 0.12) return 4; // copper
      if (vein > 0.58 && n1 < 0.42) return 3;                    // coal
      if (iy < 18 && valueNoise3(s + 313, ix, iy, iz, 4.5) < 0.42) return 1; // dirt pocket
      return 2; // stone
    }

    // Stratum 2: Copper Cavern (50..99)
    if (iy < 100) {
      // Small hollow micro-caverns (keep floor/ceiling near 50m elevator solid)
      if (iy > 52 && iy < 98) {
        const cav = valueNoise3(s + 409, ix, iy, iz, 4.0);
        if (cav > 0.81) return 0; // hollow pocket
      }
      const depthFrac = (iy - 50) / 50;
      if (vein > 0.79 && n1 < 0.08 + depthFrac * 0.16) return 8; // silver
      if (vein > 0.73 && n1 < 0.20 + depthFrac * 0.14) return 6; // quartz
      if (vein > 0.65 && n1 < 0.32 + depthFrac * 0.10) return 5; // iron
      if (vein > 0.56 && n1 < 0.45) return 4;                    // copper
      if (iy > 82 && valueNoise3(s + 521, ix, iy, iz, 3.8) > 0.52) return 7; // basalt transition
      return 2; // stone
    }

    // Stratum 3: Basalt Shelf + Geode Vaults (100..149, and fallback >=150)
    // Check coarse 8x8x8 grid for Geode Vault pockets
    const cx = Math.floor(ix / 8);
    const cy = Math.floor(iy / 8);
    const cz = Math.floor(iz / 8);
    if (iy > 103 && iy < 147 && hash01(s + 733, cx, cy, cz) < 0.34) {
      const gx = cx * 8 + 2 + Math.floor(hash01(s + 739, cx, cy, cz) * 4);
      const gy = cy * 8 + 2 + Math.floor(hash01(s + 743, cx, cy, cz) * 4);
      const gz = cz * 8 + 2 + Math.floor(hash01(s + 751, cx, cy, cz) * 4);
      const dx = ix - gx, dy = iy - gy, dz = iz - gz;
      const dist2 = dx * dx + dy * dy + dz * dz;
      if (dist2 <= 2) return 9; // Geode Crystal core
      if (dist2 <= 5) return 7; // Hard Basalt outer shell
    }

    const depthFrac = Math.min(1, (iy - 100) / 50);
    if (vein > 0.82 && n1 < 0.08 + depthFrac * 0.10) return 9; // stray geode crystal
    if (vein > 0.72 && n1 < 0.24 + depthFrac * 0.14) return 8; // silver
    if (vein > 0.64 && n1 < 0.32) return 6;                    // quartz
    if (vein > 0.57 && n1 < 0.38) return 5;                    // iron
    return 7; // basalt
  }

  // ---------------- Pure Math Helpers ----------------
  function stratumIndex(y) {
    const d = Math.max(0, Math.floor(Number(y) || 0));
    return Math.max(0, Math.min(STRATA.length - 1, Math.floor(d / SHAFT.STRATUM_H)));
  }

  function stratumOf(y) {
    return STRATA[stratumIndex(y)];
  }

  function breakTime(blockId, toolTier) {
    const b = blockInfo(blockId);
    if (!b || b.id === 0 || b.hardness <= 0) return 0;
    const tool = toolSpec(toolTier);
    const penalty = b.reqTier > tool.tier ? Math.pow(1.75, b.reqTier - tool.tier) : 1;
    const t = (b.hardness * 0.45 * penalty) / tool.power;
    return Math.max(0.08, Math.round(t * 1000) / 1000);
  }

  function cargoCount(cargo) {
    if (!cargo || typeof cargo !== 'object') return 0;
    let total = 0;
    for (const k in cargo) {
      const n = Number(cargo[k]) || 0;
      if (n > 0) total += Math.floor(n);
    }
    return total;
  }

  function sellBreakdown(cargo, packLv) {
    const cap = packCap(packLv);
    let raw = 0;
    let count = 0;
    if (cargo && typeof cargo === 'object') {
      for (const k in cargo) {
        const n = Math.floor(Number(cargo[k]) || 0);
        if (n <= 0) continue;
        const b = blockInfo(k);
        if (!b || b.value <= 0) continue;
        count += n;
        raw += n * b.value;
      }
    }
    const fill = cap > 0 ? count / cap : 0;
    const bulk = count > 0 && fill >= BULK_THRESHOLD;
    const bonus = bulk ? Math.round(raw * BULK_BONUS) : 0;
    const total = raw + bonus;
    return { raw, bonus, total, bulk, fill, count, cap };
  }

  function sellValue(cargo, packLv) {
    return sellBreakdown(cargo, packLv).total;
  }

  // Tower sideMult contribution (compatible with G.sideMult(p) in shared/game.js)
  // +3% per unique stratum reached (up to 8 strata = +24%), +4% per Core Prestige up to P5 (+20%),
  // then logarithmic scaling beyond P5; preserves optional legacyMastery floor.
  function masteryMultV2(m) {
    if (!m || typeof m !== 'object') return 1;
    const maxDepth = Math.max(0, Number(m.maxDepth) || 0);
    const blocksMined = Math.max(0, Number(m.blocksMined) || 0);
    const strataReached = maxDepth > 0 || blocksMined > 0
      ? Math.min(8, Math.floor(maxDepth / SHAFT.STRATUM_H) + 1)
      : 0;
    const stratumBonus = strataReached * 0.03;

    const prestige = Math.max(0, Math.floor(Number(m.prestige) || 0));
    const prestigeBonus = prestige <= 5
      ? prestige * 0.04
      : 0.20 + 0.30 * Math.log10(1 + ((prestige - 5) / 5) * 9);

    const computed = 1 + stratumBonus + prestigeBonus;
    const floor = Number(m.legacyMastery) || 1;
    return Math.round(Math.max(computed, floor) * 10000) / 10000;
  }

  // Cell index inside a single 50-layer stratum [0..19999]
  function cellIndex(x, y, z) {
    const ly = ((y | 0) % SHAFT.STRATUM_H + SHAFT.STRATUM_H) % SHAFT.STRATUM_H;
    return ly * SHAFT.W * SHAFT.D + (z | 0) * SHAFT.W + (x | 0);
  }

  return {
    SHAFT,
    PHASE1_MAX_DEPTH,
    CELLS_PER_STRATUM,
    BULK_THRESHOLD,
    BULK_BONUS,
    PACK_MAX_LV,
    LAMP_MAX_LV,
    RECALL_CD_MS,
    REFRESH_CD_MS,
    SUIT_KEEP_RATIO,
    BLOCKS,
    BLOCK_BY_KEY,
    BLOCK_ID,
    blockInfo,
    STRATA,
    TOOLS,
    toolSpec,
    packCap,
    packUpgradeCost,
    lampSpec,
    lampUpgradeCost,
    ELEVATOR_STOPS,
    elevatorStop,
    blockAt,
    stratumIndex,
    stratumOf,
    breakTime,
    cargoCount,
    sellBreakdown,
    sellValue,
    masteryMultV2,
    cellIndex,
  };
});
