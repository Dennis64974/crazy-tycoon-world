// ⛏️ MINE v2 (U10-P2 Full 8-Stratum Deep-Mining Loop, 0–400m+ endless Deep Abyss)
// Shared pure math, strata, ores, tools, overclock, scanner, satchels, talents, auto-drills, prestige & deterministic 3D generator.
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
    ENDLESS_DEPTH: 2000,
  };
  const PHASE1_MAX_DEPTH = 150;
  const CORE_PRESTIGE_DEPTH = 400;
  const MAX_ENDLESS_DEPTH = SHAFT.ENDLESS_DEPTH;
  const CELLS_PER_STRATUM = SHAFT.W * SHAFT.D * SHAFT.STRATUM_H; // 20,000 cells per 50m stratum

  const BULK_THRESHOLD = 0.90;
  const BULK_BONUS = 0.25;
  const PACK_MAX_LV = 25;
  const LAMP_MAX_LV = 8;
  const OVERCLOCK_MAX = 5, OVERCLOCK_ENDLESS = 60;   // the last drill (tier 10) keeps going past +5
  const SUIT_MAX_LV = 8, SHIELD_REGEN = 9, SHIELD_WAIT_MS = 3500;
  const STREAK_MS = 5000, STREAK_PER = 0.05, STREAK_CAP = 20;   // same ore again within 5 s: +5% value each, up to +100%
  const SURGE = { ms: 30000, gap: [150000, 240000], speed: 1.5, ore: 2 };   // ⚡ Vein Surge (counts only time spent digging)
  const SPORE = { ms: 10000, speed: 1.6 };
  const STATIONS = { sell: [10.5, -6], forge: [16, -5], lift: [4, -5], core: [10.5, -10.6] };   // surface pads: x, z
  const ARRIVE = { x: 10.5, y: 0, z: -3.2 };   // where the tether and the front door put you
  const RECALL_CD_MS = 15000;
  const REFRESH_CD_MS = 60000;
  const SCAN_CD_MS = 12000;
  const SCAN_DURATION_MS = 6000;
  const SCAN_BASE_RADIUS = 16;
  const SATCHEL_BASE_MAX = 2;
  const SATCHEL_HARD_MAX = 5;
  const SATCHEL_REGEN_MS = 30000;
  const SATCHEL_BLAST_RADIUS = 1; // 3x3x3 cube ([-1..1]^3)
  const AUTO_DRILL_MAX = 6;
  const AUTO_DRILL_MAX_ACCUM_SEC = 8 * 3600; // cap idle accrual at 8 hours
  const SUIT_KEEP_RATIO = 0.85; // Soft Suit Shield keeps 85% cargo

  // ---------------- Blocks & Ore Table (Strata 1–8 + Endless Deep Abyss) ----------------
  // kind: 0 = rock/dirt, 1 = metallic ore, 2 = crystal/gem, 3 = dense volcanic/void stone (matches mineVoxelMat aKind)
  const BLOCKS = [
    { id: 0,  key: 'air',           name: 'Air',            hardness: 0,     value: 0,    xp: 0,    reqTier: 0, color: '#000000', kind: 0, valuable: false },
    { id: 1,  key: 'dirt',          name: 'Dirt',           hardness: 1.0,   value: 2,    xp: 2,    reqTier: 1, color: '#8d6748', kind: 0, valuable: false },
    { id: 2,  key: 'stone',         name: 'Stone',          hardness: 1.5,   value: 4,    xp: 3,    reqTier: 1, color: '#7c818a', kind: 0, valuable: false },
    { id: 3,  key: 'coal',          name: 'Coal',           hardness: 1.8,   value: 9,    xp: 5,    reqTier: 1, color: '#2b2e35', kind: 1, valuable: false },
    { id: 4,  key: 'copper',        name: 'Copper',         hardness: 2.4,   value: 18,   xp: 8,    reqTier: 1, color: '#c87442', kind: 1, valuable: false },
    { id: 5,  key: 'iron',          name: 'Iron',           hardness: 3.2,   value: 32,   xp: 12,   reqTier: 2, color: '#b8bec8', kind: 1, valuable: false },
    { id: 6,  key: 'quartz',        name: 'Quartz',         hardness: 3.8,   value: 55,   xp: 18,   reqTier: 2, color: '#eef2ff', kind: 2, valuable: true },
    { id: 7,  key: 'basalt',        name: 'Basalt',         hardness: 5.0,   value: 14,   xp: 10,   reqTier: 3, color: '#3a3d46', kind: 3, valuable: false },
    { id: 8,  key: 'silver',        name: 'Silver',         hardness: 6.2,   value: 95,   xp: 28,   reqTier: 3, color: '#d6e2f0', kind: 1, valuable: true },
    { id: 9,  key: 'geode',         name: 'Geode Crystal',  hardness: 8.5,   value: 260,  xp: 65,   reqTier: 3, color: '#c05cff', kind: 2, valuable: true },
    // Stratum 4: Frostbite Seam (150–200 m)
    { id: 10, key: 'permafrost',    name: 'Permafrost',     hardness: 10.0,  value: 28,   xp: 18,   reqTier: 4, color: '#7ec8e3', kind: 0, valuable: false },
    { id: 11, key: 'cryo_shard',    name: 'Cryo Shard',     hardness: 13.5,  value: 420,  xp: 95,   reqTier: 4, color: '#38e8ff', kind: 2, valuable: true },
    // Stratum 5: Biolume Grotto (200–250 m)
    { id: 12, key: 'fungal_stone',  name: 'Fungal Stone',   hardness: 17.0,  value: 52,   xp: 28,   reqTier: 5, color: '#2b544c', kind: 0, valuable: false },
    { id: 13, key: 'lumen_crystal', name: 'Lumen Crystal',  hardness: 22.0,  value: 720,  xp: 145,  reqTier: 5, color: '#4affc3', kind: 2, valuable: true },
    // Stratum 6: Obsidian Rift (250–300 m)
    { id: 14, key: 'obsidian',      name: 'Obsidian',       hardness: 29.0,  value: 95,   xp: 45,   reqTier: 6, color: '#241938', kind: 3, valuable: false },
    { id: 15, key: 'obsidian_core', name: 'Obsidian Core',  hardness: 37.0,  value: 1350, xp: 240,  reqTier: 6, color: '#a855f7', kind: 2, valuable: true },
    // Stratum 7: Magma Mantle (300–350 m)
    { id: 16, key: 'magma_rock',    name: 'Magma Rock',     hardness: 48.0,  value: 170,  xp: 72,   reqTier: 7, color: '#5c2218', kind: 3, valuable: false },
    { id: 17, key: 'magma_ruby',    name: 'Magma Ruby',     hardness: 62.0,  value: 2400, xp: 380,  reqTier: 7, color: '#ff4d2e', kind: 2, valuable: true },
    // Stratum 8: Abyssal Core (350 m+ & Endless Deep Abyss)
    { id: 18, key: 'void_basalt',   name: 'Void Basalt',    hardness: 78.0,  value: 310,  xp: 115,  reqTier: 8, color: '#160d24', kind: 3, valuable: false },
    { id: 19, key: 'void_prism',    name: 'Void Prism',     hardness: 98.0,  value: 4400, xp: 620,  reqTier: 8, color: '#e040fb', kind: 2, valuable: true },
    { id: 20, key: 'abyssal_star',  name: 'Abyssal Star',   hardness: 128.0, value: 8500, xp: 1100, reqTier: 8, color: '#ffd740', kind: 2, valuable: true },
    // Special blocks: each stratum has its own trick (sp = what happens when it breaks, see mine-server.js)
    { id: 21, key: 'crate',         name: 'Supply Crate',   hardness: 2.0,   value: 0,    xp: 40,   reqTier: 1, color: '#9a6a32', kind: 0, valuable: true,  sp: 'crate' },
    { id: 22, key: 'brittle_ice',   name: 'Brittle Ice',    hardness: 5.0,   value: 0,    xp: 14,   reqTier: 4, color: '#dff6ff', kind: 0, valuable: false, sp: 'ice' },
    { id: 23, key: 'spore_pod',     name: 'Spore Pod',      hardness: 9.0,   value: 0,    xp: 90,   reqTier: 5, color: '#b6ff5c', kind: 2, valuable: true,  sp: 'spore' },
    { id: 24, key: 'gas_pocket',    name: 'Gas Pocket',     hardness: 14.0,  value: 0,    xp: 120,  reqTier: 6, color: '#e8ff3a', kind: 3, valuable: false, sp: 'gas' },
    { id: 25, key: 'ember',         name: 'Living Ember',   hardness: 26.0,  value: 3900, xp: 300,  reqTier: 7, color: '#ff8a1f', kind: 2, valuable: true,  sp: 'lava' },
    { id: 26, key: 'conduit',       name: 'Core Conduit',   hardness: 84.0,  value: 5600, xp: 520,  reqTier: 8, color: '#ff4fd8', kind: 2, valuable: true,  sp: 'conduit' },
    { id: 27, key: 'core_heart',    name: 'Core Heart',     hardness: 400.0, value: 60000, xp: 9000, reqTier: 8, color: '#fff3b0', kind: 2, valuable: true, sp: 'heart' },
  ];
  // Plain rock crumbles away: only ore (and other finds) takes pack space. 'look' = the aKind code of the voxel shader in client.js
  const LOOK = { coal: 2, copper: 4, iron: 3, quartz: 5, silver: 6, geode: 14, cryo_shard: 14, lumen_crystal: 14, obsidian_core: 9, magma_ruby: 13, void_prism: 14, abyssal_star: 14, crate: 17, spore_pod: 14, gas_pocket: 10, ember: 14, conduit: 14, core_heart: 14 };
  for (const b of BLOCKS) { b.look = LOOK[b.key] || 1; b.rock = b.id > 0 && b.value < 400 && ['dirt', 'stone', 'basalt', 'permafrost', 'fungal_stone', 'obsidian', 'magma_rock', 'void_basalt', 'brittle_ice', 'gas_pocket', 'spore_pod', 'crate'].includes(b.key); }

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

  // ---------------- All 8 Strata (0–400 m+ Endless Deep Abyss) ----------------
  const STRATA = [
    {
      index: 0,
      id: 'topsoil',
      trick: "Supply Crates",
      tip: "Coloured blocks are ore: they fill your pack. Plain rock just crumbles.",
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
      trick: "Ore-lined caves",
      tip: "Hollow caves: ore lines their walls, so break into them.",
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
      trick: "Geode vaults",
      tip: "Purple geodes hide inside round basalt shells.",
      name: 'Basalt Shelf',
      minY: 100,
      maxY: 150,
      reqTool: 3,
      badgeColor: '#9b6bff',
      fogColor: '#1a1c26',
      ambient: 0.16,
      ores: ['basalt', 'iron', 'quartz', 'silver', 'geode'],
    },
    {
      index: 3,
      id: 'frostbite',
      trick: "Shattering ice",
      tip: "Hit white Brittle Ice: the whole seam shatters at once.",
      name: 'Frostbite Seam',
      minY: 150,
      maxY: 200,
      reqTool: 4,
      badgeColor: '#38e8ff',
      fogColor: '#102a3c',
      ambient: 0.20,
      ores: ['permafrost', 'silver', 'geode', 'cryo_shard'],
    },
    {
      index: 4,
      id: 'biolume',
      trick: "Spore rush",
      tip: "Green Spore Pods speed up your digging for 10 s.",
      name: 'Biolume Grotto',
      minY: 200,
      maxY: 250,
      reqTool: 5,
      badgeColor: '#4affc3',
      fogColor: '#0e2824',
      ambient: 0.22,
      ores: ['fungal_stone', 'geode', 'cryo_shard', 'lumen_crystal'],
    },
    {
      index: 5,
      id: 'obsidian',
      trick: "Gas blasts",
      tip: "Yellow Gas Pockets explode: a big free hole, but they burn your suit.",
      name: 'Obsidian Rift',
      minY: 250,
      maxY: 300,
      reqTool: 6,
      badgeColor: '#a855f7',
      fogColor: '#180d29',
      ambient: 0.14,
      ores: ['obsidian', 'cryo_shard', 'lumen_crystal', 'obsidian_core'],
    },
    {
      index: 6,
      id: 'magma',
      trick: "Risky embers",
      tip: "Living Embers are worth a fortune but scorch your suit. Watch the shield.",
      name: 'Magma Mantle',
      minY: 300,
      maxY: 350,
      reqTool: 7,
      badgeColor: '#ff5722',
      fogColor: '#2d110c',
      ambient: 0.24,
      ores: ['magma_rock', 'obsidian_core', 'magma_ruby'],
    },
    {
      index: 7,
      id: 'abyss',
      trick: "Conduits + the Core Heart",
      tip: "Pink Core Conduits: one hit brings down the whole pillar. The Core Heart waits at 400 m, in the middle.",
      name: 'Abyssal Core',
      minY: 350,
      maxY: 400,
      reqTool: 8,
      badgeColor: '#ffd740',
      fogColor: '#0c0617',
      ambient: 0.12,
      ores: ['void_basalt', 'magma_ruby', 'void_prism', 'abyssal_star'],
    },
  ];

  // ---------------- Tools Tier 1–8 + Prestige Drills (Mk IX–X) ----------------
  const TOOLS = [
    { tier: 1,  id: 'iron_pick',         name: 'Iron-Tipped Pick',     power: 1.0,   reach: 4.5, cost: 0,        footprint: '1x1',   veinResonance: 0, reqPrestige: 0, desc: 'Reliable starter pick for Topsoil & Quarry.' },
    { tier: 2,  id: 'reinforced_auger',  name: 'Reinforced Auger',     power: 2.2,   reach: 5.0, cost: 450,      footprint: '1x1',   veinResonance: 0, reqPrestige: 0, desc: '2.2x dig power. Cuts through Copper Cavern rock.' },
    { tier: 3,  id: 'rotary_bore',       name: 'Rotary Bore',          power: 4.5,   reach: 5.5, cost: 2400,     footprint: '1x1',   veinResonance: 0, reqPrestige: 0, desc: '4.5x dig power. Cracks Basalt Shelf & Geode Vaults.' },
    { tier: 4,  id: 'thermal_auger',     name: 'Thermal Auger',        power: 9.0,   reach: 5.5, cost: 12000,    footprint: '1x2',   veinResonance: 0, reqPrestige: 0, desc: '1x2 vertical bore. Melts through Frostbite Seam.' },
    { tier: 5,  id: 'sonic_bore',        name: 'Sonic Bore',           power: 18.0,  reach: 6.0, cost: 55000,    footprint: '1x2',   veinResonance: 0, reqPrestige: 0, desc: 'High-speed 1x2 bore built for Biolume Grotto.' },
    { tier: 6,  id: 'plasma_cutter',     name: 'Plasma Cutter',        power: 36.0,  reach: 6.0, cost: 220000,   footprint: 'cross', veinResonance: 0, reqPrestige: 0, desc: 'Cross-cut energy arc clears 5 blocks at once.' },
    { tier: 7,  id: 'dual_beam',         name: 'Dual-Beam Splitter',   power: 72.0,  reach: 6.5, cost: 850000,   footprint: '2x2',   veinResonance: 0, reqPrestige: 0, desc: '2x2 twin mining beams with extended 6.5m reach.' },
    { tier: 8,  id: 'core_resonator',    name: 'Core Resonator',       power: 145.0, reach: 7.0, cost: 3200000,  footprint: '2x2',   veinResonance: 4, reqPrestige: 0, desc: '2x2 bore + Vein Resonance chains 4 matching ores.' },
    { tier: 9,  id: 'prestige_drill_ix', name: 'Singularity Drill IX', power: 280.0, reach: 7.5, cost: 12000000, footprint: '2x2',   veinResonance: 6, reqPrestige: 1, desc: 'Prestige Drill (P1+). 2x2 bore + 6-chain Resonance.' },
    { tier: 10, id: 'prestige_drill_x',  name: 'Astral Resonator X',   power: 550.0, reach: 8.0, cost: 45000000, footprint: '2x2',   veinResonance: 8, reqPrestige: 2, desc: 'Prestige Drill (P2+). 2x2 bore + 8-chain Resonance.' },
  ];

  function toolSpec(tier) {
    const t = Math.max(1, Math.min(TOOLS.length, Math.floor(Number(tier) || 1)));
    return TOOLS[t - 1];
  }

  // A tool is sold once you have been deep enough to need it (so a big Shard pile can't skip the dig)
  function toolDepth(tier) { return tier <= 1 ? 0 : tier <= 8 ? (tier - 1) * 50 - 10 : 400; }
  // Every Core Prestige makes the whole run (prices AND ore) worth more, so old Shards never buy the next run outright
  function runScale(prestige) { return 1 + 0.5 * Math.min(40, Math.max(0, Math.floor(Number(prestige) || 0))); }
  function priceOf(base, prestige) { return Math.round(base * runScale(prestige)); }

  function boreOffsets(footprint) {
    if (footprint === '1x2') return [[0, 0, 0], [0, 1, 0]];
    if (footprint === 'cross') return [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
    if (footprint === '2x2') return [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]];
    return [[0, 0, 0]];
  }

  // ---------------- Tool Overclock (+1..+5) ----------------
  function overclockMult(overclockLv) {
    const lv = Math.max(0, Math.min(OVERCLOCK_ENDLESS, Math.floor(Number(overclockLv) || 0)));
    return +((1 + Math.min(OVERCLOCK_MAX, lv) * 0.18) * Math.pow(1.1, Math.max(0, lv - OVERCLOCK_MAX))).toFixed(4);
  }
  function overclockMax(toolTier) {
    return toolTier >= TOOLS.length ? OVERCLOCK_ENDLESS : OVERCLOCK_MAX;
  }

  function overclockCost(toolTier, currentLv) {
    const lv = Math.max(0, Math.min(OVERCLOCK_ENDLESS, Math.floor(Number(currentLv) || 0)));
    if (lv >= overclockMax(toolTier)) return 0;
    const spec = toolSpec(toolTier);
    const base = Math.max(180, Math.round((spec.cost || 250) * 0.25));
    return Math.round(base * Math.pow(1.75, lv));
  }

  // ---------------- 3-Branch Core Talent Tree (9 Nodes) ----------------
  const TALENTS = [
    // Excavation branch
    { id: 'exc_speed',   branch: 'excavation', name: 'Overdrive Motors',   maxRank: 5, baseCost: 1, stepCost: 1, desc: '+15% mining speed per rank.' },
    { id: 'exc_vein',    branch: 'excavation', name: 'Resonance Matrix',   maxRank: 3, baseCost: 2, stepCost: 2, desc: '+1 Vein Resonance ore chain per rank.' },
    { id: 'exc_satchel', branch: 'excavation', name: 'Demolition Rig',     maxRank: 3, baseCost: 2, stepCost: 2, desc: '+1 Satchel Charge (2 → 5). The last rank also makes the blast 5×5×5.' },
    // Logistics branch
    { id: 'log_cargo',    branch: 'logistics', name: 'Compressed Hold',    maxRank: 5, baseCost: 1, stepCost: 1, desc: '+20% Cargo Pack capacity per rank.' },
    { id: 'log_refinery', branch: 'logistics', name: 'Pure Smelting',      maxRank: 5, baseCost: 1, stepCost: 1, desc: '+15% Refinery Shard payout per rank.' },
    { id: 'log_bulk',     branch: 'logistics', name: 'Bulk Mastery',       maxRank: 3, baseCost: 2, stepCost: 2, desc: '+10% Bulk Haul bonus & -3% fill threshold per rank.' },
    // Spelunking branch
    { id: 'spl_scanner',  branch: 'spelunking', name: 'Deep Sonar',        maxRank: 3, baseCost: 1, stepCost: 1, desc: '+4m Scanner radius & -1.5s cooldown per rank.' },
    { id: 'spl_recall',   branch: 'spelunking', name: 'Quantum Tether',    maxRank: 3, baseCost: 1, stepCost: 1, desc: '-20% Recall cooldown per rank.' },
    { id: 'spl_drills',   branch: 'spelunking', name: 'Drill Overclocking', maxRank: 4, baseCost: 2, stepCost: 2, desc: '+25% Auto-Drill passive Shard output per rank.' },
    { id: 'core_link',    branch: 'core', name: 'Tower Link', maxRank: 25, baseCost: 2, stepCost: 1, desc: 'Your Mine Mastery tower bonus is +4% bigger per rank.' },
    // Endless: something to put Core Tokens in forever
    { id: 'core_attune',  branch: 'core', name: 'Core Attunement', maxRank: 500, baseCost: 3, stepCost: 1, desc: '+2% dig speed and +2% Shards per rank. No end.' },
  ];

  const TALENT_BY_ID = Object.create(null);
  for (let i = 0; i < TALENTS.length; i++) TALENT_BY_ID[TALENTS[i].id] = TALENTS[i];

  function talentSpec(id) {
    return TALENT_BY_ID[id] || null;
  }

  function talentCost(id, currentRank) {
    const node = talentSpec(id);
    if (!node) return 0;
    const r = Math.max(0, Math.floor(Number(currentRank) || 0));
    if (r >= node.maxRank) return 0;
    return node.baseCost + r * node.stepCost;
  }

  function talentBonuses(talents) {
    const t = talents && typeof talents === 'object' ? talents : {};
    const rank = (id) => {
      const node = TALENT_BY_ID[id];
      if (!node) return 0;
      return Math.max(0, Math.min(node.maxRank, Math.floor(Number(t[id]) || 0)));
    };
    const rSpeed = rank('exc_speed');
    const rVein = rank('exc_vein');
    const rSatchel = rank('exc_satchel');
    const rCargo = rank('log_cargo');
    const rRefinery = rank('log_refinery');
    const rBulk = rank('log_bulk');
    const rScan = rank('spl_scanner');
    const rRecall = rank('spl_recall');
    const rDrills = rank('spl_drills'), att = 1 + 0.02 * rank('core_attune');

    return {
      digSpeedMult: +((1 + rSpeed * 0.15) * att).toFixed(4),
      veinBonus: rVein,
      satchelMax: Math.min(SATCHEL_HARD_MAX, SATCHEL_BASE_MAX + rSatchel),
      cargoMult: +(1 + rCargo * 0.20).toFixed(4),
      sellMult: +((1 + rRefinery * 0.15) * att).toFixed(4),
      bulkBonusAdd: +(rBulk * 0.10).toFixed(4),
      bulkThresholdSub: +(rBulk * 0.03).toFixed(4),
      scanRadiusAdd: rScan * 4,
      scanCdSubMs: rScan * 1500,
      recallCdMult: Math.max(0.4, +(1 - rRecall * 0.20).toFixed(4)),
      drillOutputMult: +(1 + rDrills * 0.25).toFixed(4),
    };
  }

  // ---------------- Cargo Pack (Lv 1–25) ----------------
  function packCap(packLv, talents) {
    const lv = Math.max(1, Math.min(PACK_MAX_LV, Math.floor(Number(packLv) || 1)));
    const base = Math.round(25 + (lv - 1) * 15 + Math.floor((lv - 1) * (lv - 1) * 0.6));
    if (!talents) return base;
    return Math.round(base * talentBonuses(talents).cargoMult);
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
      cost: lv >= LAMP_MAX_LV ? 0 : Math.round(90 * Math.pow(3, lv - 1)),
    };
  }

  function lampUpgradeCost(lampLv) {
    return lampSpec(lampLv).cost;
  }

  // ---------------- Rocket Suit (Lv 1–8): jet fuel (hold jump) + shield against gas and lava ----------------
  function suitSpec(suitLv) {
    const lv = Math.max(1, Math.min(SUIT_MAX_LV, Math.floor(Number(suitLv) || 1)));
    return { level: lv, fuel: +(1.0 + (lv - 1) * 0.35).toFixed(2), shield: 100 + (lv - 1) * 25, cost: lv >= SUIT_MAX_LV ? 0 : Math.round(140 * Math.pow(3.1, lv - 1)) };
  }

  // ---------------- Elevator Stops (0 m .. 350 m) ----------------
  const ELEVATOR_STOPS = [
    { depth: 0,   stratum: 0, name: 'Surface Outpost (0 m)',  cost: 0 },
    { depth: 50,  stratum: 1, name: 'Copper Cavern (50 m)',   cost: 350 },
    { depth: 100, stratum: 2, name: 'Basalt Shelf (100 m)',   cost: 1600 },
    { depth: 150, stratum: 3, name: 'Frostbite Seam (150 m)', cost: 8500 },
    { depth: 200, stratum: 4, name: 'Biolume Grotto (200 m)', cost: 35000 },
    { depth: 250, stratum: 5, name: 'Obsidian Rift (250 m)',  cost: 140000 },
    { depth: 300, stratum: 6, name: 'Magma Mantle (300 m)',   cost: 550000 },
    { depth: 350, stratum: 7, name: 'Abyssal Core (350 m)',   cost: 2000000 },
  ];

  function elevatorStop(depth) {
    const d = Number(depth);
    for (let i = 0; i < ELEVATOR_STOPS.length; i++) {
      if (ELEVATOR_STOPS[i].depth === d) return ELEVATOR_STOPS[i];
    }
    return null;
  }

  // ---------------- Auto-Drills (Passive Shard Rigs at Elevator Landings) ----------------
  const AUTO_DRILL_SPECS = {
    50:  { depth: 50,  name: 'Copper Rig',    cost: 600,     shardsPerMin: 60 },
    100: { depth: 100, name: 'Basalt Rig',    cost: 2800,    shardsPerMin: 180 },
    150: { depth: 150, name: 'Cryo Rig',      cost: 14000,   shardsPerMin: 550 },
    200: { depth: 200, name: 'Biolume Rig',   cost: 60000,   shardsPerMin: 1600 },
    250: { depth: 250, name: 'Obsidian Rig',  cost: 240000,  shardsPerMin: 4500 },
    300: { depth: 300, name: 'Magma Rig',     cost: 900000,  shardsPerMin: 12000 },
    350: { depth: 350, name: 'Abyssal Rig',   cost: 3400000, shardsPerMin: 32000 },
  };

  function autoDrillSpec(depth) {
    return AUTO_DRILL_SPECS[Number(depth)] || null;
  }

  function autoDrillRatePerSec(drills, talents, prestige) {
    if (!Array.isArray(drills) || drills.length === 0) return 0;
    let perMin = 0;
    for (let i = 0; i < drills.length; i++) {
      const spec = autoDrillSpec(drills[i] && drills[i].depth);
      if (spec) perMin += spec.shardsPerMin;
    }
    const mult = talents ? talentBonuses(talents).drillOutputMult : 1;
    return (perMin * mult * runScale(prestige)) / 60;
  }

  function pendingDrillShards(m, nowMs) {
    if (!m || !Array.isArray(m.drills) || m.drills.length === 0) return 0;
    const rate = autoDrillRatePerSec(m.drills, m.talents, m.prestige);
    if (rate <= 0) return 0;
    const last = Math.max(0, Number(m.drillsCollectedAt) || 0);
    if (last <= 0 || nowMs <= last) return 0;
    const elapsedSec = Math.min(AUTO_DRILL_MAX_ACCUM_SEC, (nowMs - last) / 1000);
    return Math.floor(elapsedSec * rate);
  }

  // ---------------- Satchel Stock Regeneration ----------------
  function settleSatchelStock(m, nowMs, maxStock) {
    const cap = Math.max(SATCHEL_BASE_MAX, Math.min(SATCHEL_HARD_MAX, Math.floor(Number(maxStock) || SATCHEL_BASE_MAX)));
    let stock = Number.isFinite(Number(m.satchelStock)) ? Math.floor(Number(m.satchelStock)) : cap;
    let regenAt = Math.max(0, Number(m.satchelRegenAt) || 0);

    if (stock >= cap) {
      m.satchelStock = cap;
      m.satchelRegenAt = 0;
      return cap;
    }
    if (regenAt <= 0) {
      regenAt = nowMs + SATCHEL_REGEN_MS;
    } else if (nowMs >= regenAt) {
      const gained = 1 + Math.floor((nowMs - regenAt) / SATCHEL_REGEN_MS);
      stock = Math.min(cap, stock + gained);
      if (stock >= cap) {
        regenAt = 0;
      } else {
        regenAt = regenAt + gained * SATCHEL_REGEN_MS;
      }
    }
    m.satchelStock = stock;
    m.satchelRegenAt = regenAt;
    return stock;
  }

  // ---------------- Core Prestige at 400 m ----------------
  function corePrestigeReward(maxDepth, prestigeCount) {
    const d = Math.max(0, Math.floor(Number(maxDepth) || 0));
    if (d < CORE_PRESTIGE_DEPTH) return 0;
    const p = Math.max(0, Math.floor(Number(prestigeCount) || 0));
    const depthBonus = Math.floor((d - CORE_PRESTIGE_DEPTH) / SHAFT.STRATUM_H) * 2;
    return 3 + depthBonus + Math.min(7, Math.floor(p * 0.5));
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

  // ---------------- Pure Deterministic Block Generator (All 8 Strata + Endless Deep Abyss) ----------------
  // Lift landings are carved out at every stop: a 5×5 room, 3 high
  function isLanding(x, y, z) {
    return y >= 50 && y <= 352 && y % 50 <= 2 && x >= 8 && x <= 12 && z >= 8 && z <= 12;
  }
  function blockAt(seed, x, y, z) {
    const ix = x | 0, iy = y | 0, iz = z | 0;
    if (ix < 0 || ix >= SHAFT.W || iz < 0 || iz >= SHAFT.D || iy <= 0 || iy >= MAX_ENDLESS_DEPTH) return 0;
    if (isLanding(ix, iy, iz)) return 0;
    if (iy >= 397 && iy <= 403) {   // the Core Heart: a star-crystal ball in the middle of the shaft at 400 m
      const d2 = (ix - 10) * (ix - 10) + (iy - 400) * (iy - 400) + (iz - 10) * (iz - 10);
      if (d2 === 0) return 27; if (d2 <= 2) return 20; if (d2 <= 9) return 18;
    }
    const s = seed | 0;
    if (iy > 3 && hash01(s + 991, ix, iy, iz) < 0.0032) return 21;   // supply crate
    const b = baseBlockAt(seed, ix, iy, iz); if (!b) return 0;
    if (iy < 150) return b;
    if (iy < 200) return b === 10 && valueNoise3(s + 907, ix, iy, iz, 3.4) > 0.70 ? 22 : b;          // seams of brittle ice
    if (iy < 250) return b === 12 && hash01(s + 911, ix, iy, iz) < 0.011 ? 23 : b;                   // spore pods
    if (iy < 300) return b === 14 && hash01(s + 919, ix, iy, iz) < 0.013 ? 24 : b;                   // gas pockets
    if (iy < 350) return b === 16 && valueNoise3(s + 929, ix, iy, iz, 2.6) > 0.85 ? 25 : b;          // ember veins
    if (hash01(s + 937, ix, 0, iz) < 0.05 && hash01(s + 941, ix, Math.floor(iy / 7), iz) < 0.45) return 26;   // conduit pillars
    return b;
  }

  function baseBlockAt(seed, x, y, z) {
    const ix = x | 0, iy = y | 0, iz = z | 0;
    if (ix < 0 || ix >= SHAFT.W || iz < 0 || iz >= SHAFT.D) return 0;
    if (iy <= 0 || iy >= MAX_ENDLESS_DEPTH) return 0;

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
      if (iy > 52 && iy < 98) {
        const cav = valueNoise3(s + 409, ix, iy, iz, 4.0);
        if (cav > 0.79) return 0; // hollow pocket
        if (cav > 0.70 && n1 < 0.30) return iy > 75 ? 8 : 6; // ore lines the walls
      }
      const depthFrac = (iy - 50) / 50;
      if (vein > 0.79 && n1 < 0.08 + depthFrac * 0.16) return 8; // silver
      if (vein > 0.73 && n1 < 0.20 + depthFrac * 0.14) return 6; // quartz
      if (vein > 0.65 && n1 < 0.32 + depthFrac * 0.10) return 5; // iron
      if (vein > 0.56 && n1 < 0.45) return 4;                    // copper
      if (iy > 82 && valueNoise3(s + 521, ix, iy, iz, 3.8) > 0.52) return 7; // basalt transition
      return 2; // stone
    }

    // Stratum 3: Basalt Shelf + Geode Vaults (100..149)
    if (iy < 150) {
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
      const depthFrac = (iy - 100) / 50;
      if (vein > 0.82 && n1 < 0.08 + depthFrac * 0.10) return 9; // stray geode crystal
      if (vein > 0.72 && n1 < 0.24 + depthFrac * 0.14) return 8; // silver
      if (vein > 0.64 && n1 < 0.32) return 6;                    // quartz
      if (vein > 0.57 && n1 < 0.38) return 5;                    // iron
      return 7; // basalt
    }

    // Stratum 4: Frostbite Seam (150..199)
    if (iy < 200) {
      const depthFrac = (iy - 150) / 50;
      if (vein > 0.76 && n1 < 0.14 + depthFrac * 0.14) return 11; // cryo_shard
      if (vein > 0.70 && n1 < 0.20 + depthFrac * 0.10) return 9;  // geode
      if (vein > 0.62 && n1 < 0.30) return 8;                     // silver
      return 10; // permafrost
    }

    // Stratum 5: Biolume Grotto (200..249) — glowing spore caverns + Lumen Crystal
    if (iy < 250) {
      if (iy > 202 && iy < 248) {
        const cav = valueNoise3(s + 811, ix, iy, iz, 4.4);
        if (cav > 0.80) return 0; // bioluminescent grotto pocket
        if (cav > 0.72 && n1 < 0.25) return 13;
      }
      const depthFrac = (iy - 200) / 50;
      if (vein > 0.76 && n1 < 0.14 + depthFrac * 0.14) return 13; // lumen_crystal
      if (vein > 0.69 && n1 < 0.22 + depthFrac * 0.10) return 11; // cryo_shard
      if (vein > 0.62 && n1 < 0.26) return 9;                     // geode
      return 12; // fungal_stone
    }

    // Stratum 6: Obsidian Rift (250..299)
    if (iy < 300) {
      const depthFrac = (iy - 250) / 50;
      if (vein > 0.74 && n1 < 0.20 + depthFrac * 0.15) return 15; // obsidian_core
      if (vein > 0.66 && n1 < 0.32 + depthFrac * 0.10) return 13; // lumen_crystal
      if (vein > 0.60 && n1 < 0.38) return 11;                    // cryo_shard
      return 14; // obsidian
    }

    // Stratum 7: Magma Mantle (300..349)
    if (iy < 350) {
      const depthFrac = (iy - 300) / 50;
      if (vein > 0.77 && n1 < 0.13 + depthFrac * 0.15) return 17; // magma_ruby
      if (vein > 0.68 && n1 < 0.24 + depthFrac * 0.10) return 15; // obsidian_core
      if (vein > 0.61 && n1 < 0.24) return 13;                    // lumen_crystal
      return 16; // magma_rock
    }

    // Stratum 8: Abyssal Core (350..399) & Endless Deep Abyss (400m+)
    const abyssExtra = iy >= 400 ? Math.min(0.18, Math.floor((iy - 400) / 50) * 0.03) : 0;
    const depthFrac = Math.min(1, (iy - 350) / 50);
    if (vein > 0.78 && n1 < 0.14 + depthFrac * 0.08 + abyssExtra) return 20; // abyssal_star
    if (vein > 0.70 && n1 < 0.26 + depthFrac * 0.12 + abyssExtra) return 19; // void_prism
    if (vein > 0.62 && n1 < 0.36) return 17;                                 // magma_ruby
    return 18; // void_basalt
  }

  // ---------------- Ore Scanner Helper ----------------
  function scanNearbyOres(seed, isMinedFn, px, py, pz, radius, maxResults) {
    const r = Math.max(4, Math.min(32, Math.floor(Number(radius) || SCAN_BASE_RADIUS)));
    const limit = Math.max(1, Math.min(48, Math.floor(Number(maxResults) || 24)));
    const cx = Math.floor(Number(px) || 0);
    const cy = Math.floor(Number(py) || 0);
    const cz = Math.floor(Number(pz) || 0);
    const r2 = r * r;

    const xMin = Math.max(0, cx - r);
    const xMax = Math.min(SHAFT.W - 1, cx + r);
    const yMin = Math.max(1, cy - r);
    const yMax = Math.min(MAX_ENDLESS_DEPTH - 1, cy + r);
    const zMin = Math.max(0, cz - r);
    const zMax = Math.min(SHAFT.D - 1, cz + r);

    const found = [];
    for (let y = yMin; y <= yMax; y++) {
      const dy = y - cy;
      for (let z = zMin; z <= zMax; z++) {
        const dz = z - cz;
        for (let x = xMin; x <= xMax; x++) {
          const dx = x - cx;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > r2) continue;
          if (isMinedFn && isMinedFn(x, y, z)) continue;
          const bid = blockAt(seed, x, y, z);
          if (!bid) continue;
          const b = BLOCKS[bid];
          if (!b || !b.valuable) continue;
          found.push({ x, y, z, blockId: bid, key: b.key, name: b.name, color: b.color, value: b.value, dist: Math.round(Math.sqrt(d2) * 10) / 10 });
        }
      }
    }

    // Prioritize highest-value ores, then closest
    found.sort((a, b) => (b.value - a.value) || (a.dist - b.dist));
    return found.slice(0, limit);
  }

  // ---------------- Pure Math Helpers ----------------
  // Unclamped 50m chunk index used as delta storage key (supports endless depth >= 400m)
  function chunkIndex(y) {
    const d = Math.max(0, Math.floor(Number(y) || 0));
    return Math.floor(d / SHAFT.STRATUM_H);
  }

  function stratumIndex(y) {
    const d = Math.max(0, Math.floor(Number(y) || 0));
    return Math.max(0, Math.min(STRATA.length - 1, Math.floor(d / SHAFT.STRATUM_H)));
  }

  function stratumOf(y) {
    return STRATA[stratumIndex(y)];
  }

  function deepAbyssMult(y) {
    const d = Math.floor(Number(y) || 0);
    if (d < CORE_PRESTIGE_DEPTH) return 1;
    const extraBands = Math.floor((d - CORE_PRESTIGE_DEPTH) / SHAFT.STRATUM_H) + 1;
    return +Math.pow(1.3, extraBands).toFixed(4);
  }

  function breakTime(blockId, toolTier, overclockLv, talents, y) {
    const b = blockInfo(blockId);
    if (!b || b.id === 0 || b.hardness <= 0) return 0;
    const tool = toolSpec(toolTier);
    const penalty = b.reqTier > tool.tier ? Math.pow(1.75, b.reqTier - tool.tier) : 1;
    const oc = overclockLv ? overclockMult(overclockLv) : 1;
    const tMult = talents ? talentBonuses(talents).digSpeedMult : 1;
    const t = (b.hardness * 0.45 * penalty * deepAbyssMult(y || 0)) / (tool.power * oc * tMult);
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

  function sellBreakdown(cargo, packLv, talents, extra, mult) {   // extra = bonus Shards collected with the ore (streaks, surges, deep ore)
    const cap = packCap(packLv, talents);
    const tb = talents ? talentBonuses(talents) : null;
    const sellMult = tb ? tb.sellMult : 1;
    const bulkThresh = tb ? Math.max(0.75, BULK_THRESHOLD - tb.bulkThresholdSub) : BULK_THRESHOLD;
    const bulkRate = tb ? BULK_BONUS + tb.bulkBonusAdd : BULK_BONUS;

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
    if (count > 0) raw += Math.max(0, Number(extra) || 0);
    raw = Math.round(raw * sellMult * (mult || 1));
    const fill = cap > 0 ? count / cap : 0;
    const bulk = count > 0 && fill >= bulkThresh;
    const bonus = bulk ? Math.round(raw * bulkRate) : 0;
    const total = raw + bonus;
    return { raw, bonus, total, bulk, fill, count, cap };
  }

  function sellValue(cargo, packLv, talents) {
    return sellBreakdown(cargo, packLv, talents).total;
  }

  // Mine Mastery points (G.mineMastery scale: +2% tower sales each up to 25, then slower; see G.masteryMult).
  // One point per 16 m of this run's depth (max 25), 26 per Core Prestige: a full run is worth the same as an old A→Z prestige.
  function masteryPoints(m) {
    if (!m) return 0;
    return Math.max(0, Math.floor(Number(m.prestige) || 0)) * 26 + Math.min(25, Math.floor(Math.max(0, Number(m.maxDepth) || 0) / 16));
  }

  // What the old mine is worth here (called once per player, on a COPY of nothing: it only reads p.mine)
  function convertOld(M) {
    const rank = Math.max(0, Math.min(25, Math.floor(Number(M && M.rank) || 0))), pr = Math.max(0, Math.floor(Number(M && M.prestige) || 0));
    const depth = Math.min(384, rank * 16), str = Math.min(7, Math.floor(depth / 50)), ench = (M && M.ench) || {}, elev = [0];
    for (let i = 1; i <= str; i++) elev.push(i * 50);
    return {
      maxDepth: depth, tool: Math.min(8, str + 1), elev, prestige: pr,
      overclock: Math.min(OVERCLOCK_MAX, Math.floor((ench.efficiency || 0) / 5)),
      pack: Math.max(1, Math.min(PACK_MAX_LV, 1 + str * 2 + Math.floor(((M && M.bpLvl) || 0) / 2))),
      lamp: Math.min(LAMP_MAX_LV, 1 + str), suit: Math.min(SUIT_MAX_LV, 1 + str),
      satchelLv: 0,
    };
  }

  // ---------------- The one next goal (HUD) ----------------
  // m = view-like { tool, pack, lamp, suit, elev, maxDepth, prestige, heart, shards, cargoCount, packCap, y }
  function nextGoal(m) {
    const pr = m.prestige || 0, P = (c) => priceOf(c, pr), out = (o) => ({ cost: 0, ...o });
    if (m.packCap > 0 && m.cargoCount >= m.packCap) return out({ k: 'sell', icon: '🎒', text: (m.y || 0) > 1 ? 'Pack full: recall and sell it' : 'Sell your pack at the Refinery' });
    if (m.heart) return out({ k: 'prestige', icon: '🔶', text: 'You cracked the Core Heart: Core Prestige is ready' });
    const next = m.tool < TOOLS.length ? toolSpec(m.tool + 1) : null, cand = [];
    const deepest = Math.max(...(m.elev || [0])), stop = ELEVATOR_STOPS.find((e) => e.depth > deepest && e.depth <= m.maxDepth);
    if (next && !(next.reqPrestige > pr) && m.maxDepth >= toolDepth(next.tier)) cand.push(out({ k: 'tool', icon: '⛏️', cost: P(next.cost), text: `Buy the ${next.name}` }));
    if (stop) cand.push(out({ k: 'elev', icon: '🛗', depth: stop.depth, cost: P(stop.cost), text: `Unlock the lift to ${stop.depth} m` }));
    const packC = packUpgradeCost(m.pack); if (packC && (!cand.length || P(packC) < cand[0].cost * 0.45)) cand.push(out({ k: 'pack', icon: '🎒', cost: P(packC), text: `Get a bigger Cargo Pack (${packCap(m.pack)} → ${packCap(m.pack + 1)} ore)` }));
    cand.sort((a, b) => a.cost - b.cost);
    if ((m.y || 0) > 1 && cand.length && m.shards + (m.packValue || 0) >= cand[0].cost && (cand[0].k !== 'pack' || m.cargoCount > m.packCap * 0.5)) return out({ k: 'sell', icon: cand[0].icon, text: `Recall: you can ${cand[0].text[0].toLowerCase() + cand[0].text.slice(1)}` });
    if (cand.length && !(m.tool >= Math.min(8, stratumIndex(m.maxDepth) + 1) && !stop && cand[0].k === 'pack' && m.shards < cand[0].cost)) return cand[0];
    if (m.maxDepth < 400) { const to = m.tool >= 8 ? 400 : Math.max(toolDepth(m.tool + 1), 0) > m.maxDepth ? toolDepth(m.tool + 1) : Math.min(400, (Math.floor(m.maxDepth / 50) + 1) * 50);
      return out({ k: 'dig', icon: '⛏️', depth: to, text: to >= 400 ? 'Dig to 400 m and crack the Core Heart' : `Dig down to ${to} m` }); }
    return out({ k: 'heart', icon: '💛', depth: 400, text: 'Crack the Core Heart: 400 m, middle of the shaft' });
  }
  // The price other systems size their Shard rewards by (crates, contracts, drones, daily quests)
  function nextCost(m) {
    const t = Math.min(m.tool + 1, 8 + Math.min(2, m.prestige || 0), TOOLS.length); return priceOf(toolSpec(Math.max(2, t)).cost, m.prestige);
  }

  // ---------------- Contracts ----------------
  const CONTRACTS = [
    { k: 'blocks', n: [250, 500], text: (n) => `Dig ${n} blocks` },
    { k: 'ore',    n: [70, 130],   text: (n) => `Collect ${n} ore` },
    { k: 'best',   n: [18, 36],    text: (n, c) => `Collect ${n} ${blockInfo(c.key).name}` },
    { k: 'bulk',   n: [3, 5],     text: (n) => `Sell ${n} full packs (Bulk Haul)` },
    { k: 'crate',  n: [3, 6],     text: (n) => `Open ${n} Supply Crate${n > 1 ? 's' : ''}` },
    { k: 'blast',  n: [40, 80],   text: (n) => `Blast ${n} blocks with Satchel Charges` },
    { k: 'streak', n: [9, 16],    text: (n) => `Reach a ×${n} vein streak` },
  ];
  function contractText(c) { const d = CONTRACTS.find((x) => x.k === c.k); return d ? d.text(c.n, c) : ''; }
  function newContract(m, skip, rnd) {
    const R = rnd || Math.random, pool = CONTRACTS.filter((c) => !(skip || []).includes(c.k)), d = pool[Math.floor(R() * pool.length)];
    const c = { k: d.k, n: Math.round(d.n[0] + R() * (d.n[1] - d.n[0])), prog: 0 };
    if (d.k === 'best') { const ores = STRATA[Math.min(STRATA.length - 1, Math.max(0, Math.min(m.tool - 1, stratumIndex(m.maxDepth))))].ores.filter((o) => !BLOCK_BY_KEY[o].rock); c.key = ores[Math.max(0, ores.length - 1 - Math.floor(R() * 2))]; }
    return c;
  }

  // Cell index inside a single 50-layer stratum [0..19999]
  function cellIndex(x, y, z) {
    const ly = ((y | 0) % SHAFT.STRATUM_H + SHAFT.STRATUM_H) % SHAFT.STRATUM_H;
    return ly * SHAFT.W * SHAFT.D + (z | 0) * SHAFT.W + (x | 0);
  }

  return {
    SHAFT,
    PHASE1_MAX_DEPTH,
    CORE_PRESTIGE_DEPTH,
    MAX_ENDLESS_DEPTH,
    CELLS_PER_STRATUM,
    BULK_THRESHOLD,
    BULK_BONUS,
    PACK_MAX_LV,
    LAMP_MAX_LV,
    OVERCLOCK_MAX,
    RECALL_CD_MS,
    REFRESH_CD_MS,
    SCAN_CD_MS,
    SCAN_DURATION_MS,
    SCAN_BASE_RADIUS,
    SATCHEL_BASE_MAX,
    SATCHEL_HARD_MAX,
    SATCHEL_REGEN_MS,
    SATCHEL_BLAST_RADIUS,
    AUTO_DRILL_MAX,
    AUTO_DRILL_MAX_ACCUM_SEC,
    SUIT_KEEP_RATIO,
    BLOCKS,
    BLOCK_BY_KEY,
    BLOCK_ID,
    blockInfo,
    STRATA,
    TOOLS,
    toolSpec,
    boreOffsets,
    overclockMult,
    overclockCost,
    TALENTS,
    TALENT_BY_ID,
    talentSpec,
    talentCost,
    talentBonuses,
    packCap,
    packUpgradeCost,
    lampSpec,
    lampUpgradeCost,
    ELEVATOR_STOPS,
    elevatorStop,
    AUTO_DRILL_SPECS,
    autoDrillSpec,
    autoDrillRatePerSec,
    pendingDrillShards,
    settleSatchelStock,
    corePrestigeReward,
    blockAt,
    scanNearbyOres,
    chunkIndex,
    stratumIndex,
    stratumOf,
    deepAbyssMult,
    breakTime,
    cargoCount,
    sellBreakdown,
    sellValue,
    masteryPoints, convertOld, nextGoal, nextCost, CONTRACTS, contractText, newContract,
    OVERCLOCK_ENDLESS, overclockMax, SUIT_MAX_LV, SHIELD_REGEN, SHIELD_WAIT_MS, suitSpec, STREAK_MS, STREAK_PER, STREAK_CAP, SURGE, SPORE, STATIONS, ARRIVE,
    toolDepth, runScale, priceOf, isLanding,
    cellIndex,
  };
});
