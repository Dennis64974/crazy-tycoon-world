// 🏭 TOWER PAD REWORK RULES (shared by server and client; global PADS).
// Source of truth: TOWER-LOOP-DESIGN.md + TOWER-BUILD-INSTRUCTIONS.md (Phase 1 + Phase 2).
// Pure data & pure math: every pad's `effect` is data (never code), and `income()` / `totalIncome()`
// are used by both server settlement and client HUD so displayed income always matches server payouts.
(function (root) {
  'use strict';

  const ROOM = { W: 24, D: 22, H: 6.4, spawn: [0, 8.2], elevator: [0, 10.1] };
  const START_CASH = 100;   // covers starter dropper ($25) + belt ($35) + collector ($40) -> first sale
  const BASE_ORE = 10;      // $10 per base unit on Floor 1
  const BUY_RADIUS = 2.6;   // server-authoritative max distance (m) from pad center
  const PRESTIGE_FLOORS = 50;     // each prestige raises max tower height by +50 floors (50 -> 100 -> 150...)
  const PRESTIGE_MIN_FLOORS = 6;  // must complete 6 floors to prestige
  const AUTOBUILD_COST = 25000000;  // FUN-H: $2.5M -> $25M one-time upgrade (Floor 5); survives prestige & cascades remembered pads
  const FLOOR_SKIP_BASE_COST = 10000000; // R51: $10M base (×8/lvl) prestige upgrade to start future prestiges higher
  const FLOOR_SKIP_MAX = 10;           // max 10 auto-completed starting floors (start on Floor 11)

  function floorSkipCost(currentSkip, maxSkip) {
    const lvl = Math.max(0, Math.floor(Number(currentSkip) || 0));
    const cap = Number.isInteger(maxSkip) && maxSkip > 0 ? maxSkip : FLOOR_SKIP_MAX;
    if (lvl >= cap) return null;
    return Math.round(FLOOR_SKIP_BASE_COST * Math.pow(8, lvl));
  }

  function prestigeMult(prestige) {
    const p = Math.max(0, Math.floor(Number(prestige) || 0));
    return Math.round((1 + 0.75 * p) * 100) / 100;
  }

  // =========================================================================
  // B6: New Rule per Prestige (P1, P2, P3, P5, P8)
  // =========================================================================
  function prestigeUnlocks(prestige) {
    const p = Math.max(0, Math.floor(Number(prestige) || 0));
    return {
      prestige: p,
      archetypes: p >= 1,
      challenges: p >= 1,
      bonusRobotSlot: p >= 1 ? 1 : 0,
      blueprints: p >= 2,
      keeper1: p >= 2,
      robotAbilities: p >= 3,
      autoMerge: p >= 3,
      extraHotTheme: p >= 5,
      keeper2: p >= 5,
      challengeT2: p >= 5,
      skyline: p >= 8,
      floorSkipMax: p >= 8 ? 15 : FLOOR_SKIP_MAX,
      keeperSlots: p >= 5 ? 2 : (p >= 2 ? 1 : 0),
    };
  }

  // =========================================================================
  // B17/T35: Tower Specialization Archetypes (unlocked at P1+)
  // =========================================================================
  const ARCHETYPES = {
    speed_syndicate: {
      id: 'speed_syndicate',
      name: 'Speed Syndicate',
      icon: '⚡',
      color: '#38bdf8',
      desc: '+35% belt speed, −20% ability cooldowns · ×0.92 ore value',
      mods: { speedMult: 1.35, cdMult: 0.80, valueMult: 0.92, costMult: 1, offlineMult: 1, hotMult: 1, rareBotMult: 1, checkinMult: 1, surgeDurMult: 1 },
    },
    gilded_guild: {
      id: 'gilded_guild',
      name: 'Gilded Guild',
      icon: '👑',
      color: '#facc15',
      desc: '+45% ore value, +25% Hot/Gilded, +20% rare bots · +10% pad cost',
      mods: { speedMult: 1, cdMult: 1, valueMult: 1.45, costMult: 1.10, offlineMult: 1, hotMult: 1.25, rareBotMult: 1.20, checkinMult: 1, surgeDurMult: 1 },
    },
    vault_baron: {
      id: 'vault_baron',
      name: 'Vault Baron',
      icon: '🏦',
      color: '#4ade80',
      desc: '+50% offline, +30% check-ins & expeditions, −15% pad cost · −20% surge duration',
      mods: { speedMult: 1, cdMult: 1, valueMult: 1, costMult: 0.85, offlineMult: 1.50, hotMult: 1, rareBotMult: 1, checkinMult: 1.30, surgeDurMult: 0.80 },
    },
  };

  const NEUTRAL_ARCH_MODS = {
    speedMult: 1, cdMult: 1, valueMult: 1, costMult: 1, offlineMult: 1,
    hotMult: 1, rareBotMult: 1, checkinMult: 1, surgeDurMult: 1,
  };

  function archetypeMods(id) {
    const a = typeof id === 'string' && ARCHETYPES[id] ? ARCHETYPES[id] : null;
    return a ? { ...a.mods } : { ...NEUTRAL_ARCH_MODS };
  }

  // =========================================================================
  // THEME 1: 🏭 THE FOUNDRY (24 pads — Phase 1 baseline, preserved intact)
  // Choice: more droppers vs Smelting Furnace; Set piece: Molten Casting Bay
  // =========================================================================
  const FOUNDRY_PADS = [
    // --- Opening sequence to first sale ($100 total) ---
    { id: 'dropper1', label: 'Starter Dropper', kind: 'dropper', cost: 25, requires: [],
      effect: { rate: 1 }, pos: [-7.5, 3.2],
      desc: 'Drops raw iron chunks onto the line',
      build: { at: [-7.2, 0.0], kind: 'dropper', prop: 'kHopper', color: '#64748b' } },
    { id: 'belt1', label: 'Main Conveyor', kind: 'belt', cost: 35, requires: ['dropper1'],
      effect: { belt: 1 }, pos: [-1.5, 3.2],
      desc: 'Carries ore across the Foundry floor',
      build: { at: [0.0, 0.0], kind: 'belt', len: 15.2 } },
    { id: 'collector', label: 'Stamp Collector', kind: 'collector', cost: 40, requires: ['belt1'],
      effect: { collect: 1 }, pos: [5.0, 3.2],
      desc: 'Stamps & sells every ore that arrives',
      build: { at: [7.6, 0.0], kind: 'collector', prop: 'kMachineF', color: '#22c55e' } },

    // --- THE CHOICE (group: 'opening') — both stay buyable ---
    { id: 'dropper2', label: 'Iron Dropper #2', kind: 'dropper', cost: 120, requires: ['collector'],
      group: 'opening', effect: { rate: 1 }, pos: [-4.5, 3.2],
      desc: 'Doubles early ore volume (+1 ore/s)',
      build: { at: [-4.4, 0.0], kind: 'dropper', prop: 'kHopper', color: '#94a3b8' } },
    { id: 'furnace', label: 'Smelting Furnace', kind: 'furnace', cost: 165, requires: ['collector'],
      group: 'opening', effect: { valueMult: 1.75 }, pos: [1.5, 3.2],
      desc: 'Melts chunks into glowing ingots (x1.75 value)',
      build: { at: [0.2, 0.0], kind: 'furnace', prop: 'kMachineW', color: '#f97316' } },

    // --- Mid-floor production & upgraders ---
    { id: 'dropper3', label: 'Heavy Dropper #3', kind: 'dropper', cost: 260, requires: ['dropper2'],
      effect: { rate: 1 }, pos: [-7.6, -3.4],
      desc: 'Feeds a third stream of raw iron (+1 ore/s)',
      build: { at: [-1.8, 0.0], kind: 'dropper', prop: 'kSilo', color: '#cbd5e1' } },
    { id: 'polisher', label: 'Slag Polisher', kind: 'upgrader', cost: 380, requires: ['furnace'],
      effect: { valueMult: 1.45 }, pos: [8.0, 3.2],
      desc: 'Buffs ingots to mirror grade (x1.45 value)',
      build: { at: [2.6, 0.0], kind: 'upgrader', prop: 'kMachine', color: '#38bdf8' } },
    { id: 'belt2', label: 'Turbo Rollers', kind: 'belt', cost: 460, requires: ['dropper3'],
      effect: { rate: 0.6 }, pos: [-1.6, -3.4],
      desc: 'High-speed belt drive (+0.6 ore/s)',
      build: { at: [0.0, 0.0], kind: 'turboBelt', prop: 'kCog' } },
    { id: 'press', label: 'Forging Press', kind: 'upgrader', cost: 580, requires: ['polisher'],
      effect: { valueMult: 1.4 }, pos: [-4.6, -3.4],
      desc: 'Compresses glowing ingots (x1.4 value)',
      build: { at: [4.4, 0.0], kind: 'upgrader', prop: 'kMachineF', color: '#eab308' } },
    { id: 'dropper4', label: 'Alloy Dropper #4', kind: 'dropper', cost: 720, requires: ['belt2'],
      effect: { rate: 1.4 }, pos: [4.8, -3.4],
      desc: 'High-grade alloy feed (+1.4 ore/s)',
      build: { at: [-5.8, -1.55], kind: 'dropperSide', prop: 'kHopper', color: '#f59e0b' } },
    { id: 'quench', label: 'Oil Quench Bath', kind: 'upgrader', cost: 850, requires: ['press'],
      effect: { valueMult: 1.35 }, pos: [1.6, -3.4],
      desc: 'Tempers steel for premium buyers (x1.35 value)',
      build: { at: [5.9, 0.0], kind: 'upgrader', prop: 'kTank', color: '#06b6d4' } },
    { id: 'stamping', label: 'Hydraulic Stamper', kind: 'upgrader', cost: 1250, requires: ['quench'],
      effect: { valueMult: 1.35 }, pos: [8.0, -3.4],
      desc: 'Hallmarks bars for export (x1.35 value)',
      build: { at: [6.7, -1.55], kind: 'upgraderSide', prop: 'kMachineW', color: '#a855f7' } },
    { id: 'dropper5', label: 'Molten Hopper #5', kind: 'dropper', cost: 1600, requires: ['dropper4'],
      effect: { rate: 2.0 }, pos: [-5.8, -6.4],
      desc: 'Heavy industrial ore hopper (+2.0 ore/s)',
      build: { at: [-3.2, -1.55], kind: 'dropperSide', prop: 'kSilo', color: '#ef4444' } },
    { id: 'overclock', label: 'Induction Core', kind: 'upgrader', cost: 2400, requires: ['stamping', 'dropper5'],
      effect: { valueMult: 1.4 }, pos: [5.8, -6.4],
      desc: 'Superheats the entire belt (x1.4 value)',
      build: { at: [1.4, -1.55], kind: 'upgraderSide', prop: 'generator', color: '#fb7185' } },

    // --- Room wakes up (9 decor/atmosphere pads, each with a meaningful perk!) ---
    { id: 'walls_n', label: 'Steel Bulkheads', kind: 'decor', cost: 180, requires: ['furnace'],
      effect: { decorMult: 0.08 }, pos: [-9.8, 1.4],
      desc: 'Riveted foundry wall plating (+8% floor value · wakes up room)',
      build: { at: [-11.4, 0.0], kind: 'wallsN' } },
    { id: 'walls_side', label: 'Foundry Framing', kind: 'decor', cost: 220, requires: ['walls_n'],
      effect: { decorMult: 0.08 }, pos: [9.8, 1.4],
      desc: 'Reinforced girders & safety rails (+8% floor value · wakes up room)',
      build: { at: [11.4, 0.0], kind: 'wallsSide' } },
    { id: 'overhead_lights', label: 'Sodium Floodlights', kind: 'decor', cost: 260, requires: ['walls_n'],
      effect: { decorMult: 0.09 }, pos: [-9.4, 5.8],
      desc: 'Warms the whole foundry hall (+9% floor value · wakes up room)',
      build: { at: [0.0, 0.0], kind: 'lights' } },
    { id: 'floor_markings', label: 'Hazard Stripes', kind: 'decor', cost: 300, requires: ['collector'],
      effect: { decorMult: 0.07, speedMult: 0.08 }, pos: [3.2, 6.2],
      desc: 'Painted safety lanes (+7% value & +8% belt speed)',
      build: { at: [0.0, 0.0], kind: 'markings' } },
    { id: 'exhaust_stacks', label: 'Exhaust Stacks', kind: 'decor', cost: 340, requires: ['furnace'],
      effect: { decorMult: 0.08, speedMult: 0.06 }, pos: [-6.0, 6.2],
      desc: 'Spinning vents & steam draft (+8% value & +6% belt speed)',
      build: { at: [-9.2, -8.5], kind: 'exhaust' } },
    { id: 'steam_pipes', label: 'Overhead Pipes', kind: 'decor', cost: 420, requires: ['exhaust_stacks'],
      effect: { decorMult: 0.08, speedMult: 0.06 }, pos: [-2.8, 6.2],
      desc: 'Copper steam manifolds (+8% value & +6% belt speed)',
      build: { at: [0.0, -4.5], kind: 'pipes' } },
    { id: 'tool_bay', label: 'Blacksmith Bay', kind: 'decor', cost: 480, requires: ['polisher'],
      effect: { decorMult: 0.09, robotSynergy: 0.12 }, pos: [6.4, 6.2],
      desc: 'Anvil & tune-up bench (+9% value & +12% Robot synergy)',
      build: { at: [9.5, 6.8], kind: 'toolBay', prop: 'sAnvil' } },
    { id: 'ingot_racks', label: 'Ingot Pallets', kind: 'decor', cost: 640, requires: ['press'],
      effect: { decorMult: 0.09, robotSynergy: 0.12 }, pos: [9.4, 5.8],
      desc: 'Export staging pallets (+9% value & +12% Robot synergy)',
      build: { at: [9.6, -2.0], kind: 'ingotRacks', prop: 'rGoldBig' } },
    { id: 'control_desk', label: 'Control Console', kind: 'decor', cost: 950, requires: ['quench'],
      effect: { decorMult: 0.10, robotSynergy: 0.15 }, pos: [9.4, -6.4],
      desc: 'Foundry telemetry console (+10% value & +15% Robot synergy)',
      build: { at: [-9.2, 6.8], kind: 'controlDesk', prop: 'kScreen' } },

    // --- Final pad: the big Set Piece (first molten pour + lights up elevator) ---
    { id: 'casting_bay', label: 'Molten Casting Bay', kind: 'setpiece', cost: 4500,
      requires: ['overclock', 'exhaust_stacks', 'ingot_racks'],
      effect: { setpieceMult: 2.0 }, pos: [0.0, -6.4],
      desc: 'Triggers the first molten pour & doubles floor output (x2)',
      build: { at: [0.0, -9.2], kind: 'castingBay' } },
  ];

  // =========================================================================
  // THEME 2: 💎 CRYSTAL LAB (22 pads)
  // Choice: rapid small crystal shards vs slow giant harmonic harvest
  // Set piece: Prismatic Resonator Chamber
  // =========================================================================
  const CRYSTAL_PADS = [
    // Opening ($100 total)
    { id: 'seed_emitter', label: 'Seed Emitter', kind: 'dropper', cost: 25, requires: [],
      effect: { rate: 1 }, pos: [-7.5, 3.2],
      desc: 'Seeds raw amethyst shards onto the track',
      build: { at: [-7.2, 0.0], kind: 'dropper', prop: 'pkDiamond', color: '#7c3aed' } },
    { id: 'quartz_track', label: 'Quartz Conveyor', kind: 'belt', cost: 35, requires: ['seed_emitter'],
      effect: { belt: 1 }, pos: [-1.5, 3.2],
      desc: 'Carries crystal clusters through the lab',
      build: { at: [0.0, 0.0], kind: 'belt', len: 15.2 } },
    { id: 'prism_collector', label: 'Prism Collector', kind: 'collector', cost: 40, requires: ['quartz_track'],
      effect: { collect: 1 }, pos: [5.0, 3.2],
      desc: 'Assays & sells every harvested crystal',
      build: { at: [7.6, 0.0], kind: 'collector', prop: 'kMachineW', color: '#a855f7' } },

    // THE CHOICE (group: 'opening')
    { id: 'shard_spitter', label: 'Rapid Shard Spitter', kind: 'dropper', cost: 115, requires: ['prism_collector'],
      group: 'opening', effect: { rate: 1.2 }, pos: [-4.5, 3.2],
      desc: 'Rapid small crystal shards (+1.2 shards/s)',
      build: { at: [-4.4, 0.0], kind: 'dropper', prop: 'kHopper', color: '#c084fc' } },
    { id: 'harmonic_tuner', label: 'Harmonic Harvester', kind: 'furnace', cost: 170, requires: ['prism_collector'],
      group: 'opening', effect: { valueMult: 1.85 }, pos: [1.5, 3.2],
      desc: 'Grows giant resonant crystals (x1.85 value)',
      build: { at: [0.2, 0.0], kind: 'furnace', prop: 'kMachineW', color: '#a855f7' } },

    // Mid-floor production & upgraders
    { id: 'amethyst_feeder', label: 'Geode Feeder', kind: 'dropper', cost: 270, requires: ['shard_spitter'],
      effect: { rate: 1.1 }, pos: [-7.6, -3.4],
      desc: 'Splits raw geodes into crystal streams (+1.1/s)',
      build: { at: [-1.8, 0.0], kind: 'dropper', prop: 'kSilo', color: '#9333ea' } },
    { id: 'laser_cleaver', label: 'Laser Faceter', kind: 'upgrader', cost: 390, requires: ['harmonic_tuner'],
      effect: { valueMult: 1.45 }, pos: [8.0, 3.2],
      desc: 'Cuts precision optical facets (x1.45 value)',
      build: { at: [2.6, 0.0], kind: 'upgrader', prop: 'kMachine', color: '#38bdf8' } },
    { id: 'crystal_accel', label: 'Pulse Drive', kind: 'belt', cost: 480, requires: ['amethyst_feeder'],
      effect: { rate: 0.7 }, pos: [-1.6, -3.4],
      desc: 'Accelerates crystal transport (+0.7/s)',
      build: { at: [0.0, 0.0], kind: 'turboBelt', prop: 'kCog' } },
    { id: 'uv_curing', label: 'UV Curing Arch', kind: 'upgrader', cost: 620, requires: ['laser_cleaver'],
      effect: { valueMult: 1.4 }, pos: [-4.6, -3.4],
      desc: 'Locks luminescent clarity (x1.4 value)',
      build: { at: [4.4, 0.0], kind: 'upgrader', prop: 'kMachineF', color: '#e879f9' } },
    { id: 'geode_dropper', label: 'Deep Vein Emitter', kind: 'dropper', cost: 760, requires: ['crystal_accel'],
      effect: { rate: 1.5 }, pos: [4.8, -3.4],
      desc: 'Extracts high-purity violet quartz (+1.5/s)',
      build: { at: [-5.8, -1.55], kind: 'dropperSide', prop: 'pkDiamond', color: '#818cf8' } },
    { id: 'resonance_amp', label: 'Harmonic Amplifier', kind: 'upgrader', cost: 920, requires: ['uv_curing'],
      effect: { valueMult: 1.38 }, pos: [1.6, -3.4],
      desc: 'Tunes crystal lattice resonance (x1.38 value)',
      build: { at: [5.9, 0.0], kind: 'upgrader', prop: 'kTank', color: '#22d3ee' } },
    { id: 'diamond_emitter', label: 'Prismatic Hopper', kind: 'dropper', cost: 1550, requires: ['geode_dropper'],
      effect: { rate: 2.0 }, pos: [-5.8, -6.4],
      desc: 'High-volume synthetic diamond feed (+2.0/s)',
      build: { at: [-3.2, -1.55], kind: 'dropperSide', prop: 'kSilo', color: '#f0abfc' } },
    { id: 'quantum_prism', label: 'Refraction Matrix', kind: 'upgrader', cost: 2350, requires: ['resonance_amp', 'diamond_emitter'],
      effect: { valueMult: 1.42 }, pos: [5.8, -6.4],
      desc: 'Splits light into rainbow spectra (x1.42 value)',
      build: { at: [1.4, -1.55], kind: 'upgraderSide', prop: 'generator', color: '#c084fc' } },

    // Decor / room wakes up (8 pads)
    { id: 'glass_bulkheads', label: 'Quartz Bulkheads', kind: 'decor', cost: 185, requires: ['harmonic_tuner'],
      effect: { decorMult: 0.08 }, pos: [-9.8, 1.4],
      desc: 'Cleanroom crystal lab panels (+8% floor value · wakes up room)',
      build: { at: [-11.4, 0.0], kind: 'wallsN' } },
    { id: 'lab_pillars', label: 'Prism Framing', kind: 'decor', cost: 230, requires: ['glass_bulkheads'],
      effect: { decorMult: 0.08 }, pos: [9.8, 1.4],
      desc: 'Glowing fiber-optic wall ribs (+8% floor value · wakes up room)',
      build: { at: [11.4, 0.0], kind: 'wallsSide' } },
    { id: 'uv_floodlights', label: 'UV Ceiling Array', kind: 'decor', cost: 270, requires: ['glass_bulkheads'],
      effect: { decorMult: 0.09 }, pos: [-9.4, 5.8],
      desc: 'Bathes the lab in violet light (+9% floor value · wakes up room)',
      build: { at: [0.0, 0.0], kind: 'lights' } },
    { id: 'prism_lanes', label: 'Refraction Lanes', kind: 'decor', cost: 310, requires: ['prism_collector'],
      effect: { decorMult: 0.07, speedMult: 0.08 }, pos: [3.2, 6.2],
      desc: 'Luminous alignment guides (+7% value & +8% belt speed)',
      build: { at: [0.0, 0.0], kind: 'markings' } },
    { id: 'crystal_vats', label: 'Growth Towers', kind: 'decor', cost: 360, requires: ['harmonic_tuner'],
      effect: { decorMult: 0.09, speedMult: 0.06 }, pos: [-6.0, 6.2],
      desc: 'Spinning solution agitators (+9% value & +6% belt speed)',
      build: { at: [-9.2, -8.5], kind: 'exhaust' } },
    { id: 'conduit_arches', label: 'Photon Conduits', kind: 'decor', cost: 440, requires: ['crystal_vats'],
      effect: { decorMult: 0.08, speedMult: 0.06 }, pos: [-2.8, 6.2],
      desc: 'Overhead optical conduits (+8% value & +6% belt speed)',
      build: { at: [0.0, -4.5], kind: 'pipes' } },
    { id: 'specimen_bench', label: 'Assay Console', kind: 'decor', cost: 680, requires: ['laser_cleaver'],
      effect: { decorMult: 0.09, robotSynergy: 0.14 }, pos: [9.4, 5.8],
      desc: 'Spectrometer & gem desk (+9% value & +14% Robot synergy)',
      build: { at: [-9.2, 6.8], kind: 'controlDesk', prop: 'kScreen' } },
    { id: 'crystal_racks', label: 'Vault Specimens', kind: 'decor', cost: 880, requires: ['uv_curing'],
      effect: { decorMult: 0.10, robotSynergy: 0.14 }, pos: [9.4, -6.4],
      desc: 'Prized crystal vaults (+10% value & +14% Robot synergy)',
      build: { at: [9.6, -2.0], kind: 'ingotRacks', prop: 'pkDiamond' } },

    // Set piece
    { id: 'resonator_chamber', label: 'Prismatic Resonator', kind: 'setpiece', cost: 4800,
      requires: ['quantum_prism', 'crystal_vats', 'crystal_racks'],
      effect: { setpieceMult: 2.0 }, pos: [0.0, -6.4],
      desc: 'Grows a giant harmonic spire & doubles floor output (x2)',
      build: { at: [0.0, -9.2], kind: 'resonatorChamber' } },
  ];

  // =========================================================================
  // THEME 3: 🕹️ NEON ARCADE (22 pads)
  // Choice: finish cabinet bank A for set bonus vs open bank B early
  // Set piece: Holo-Stage Equalizer
  // =========================================================================
  const ARCADE_PADS = [
    // Opening ($100 total)
    { id: 'cab_a1', label: 'Cabinet A1: Blaster', kind: 'dropper', cost: 25, requires: [],
      effect: { rate: 1 }, pos: [-7.5, 3.2],
      desc: 'First arcade cabinet pumping out neon tokens',
      build: { at: [-7.2, 0.0], kind: 'dropper', prop: 'kScreen', color: '#ec4899' } },
    { id: 'token_track', label: 'Neon Token Track', kind: 'belt', cost: 35, requires: ['cab_a1'],
      effect: { belt: 1 }, pos: [-1.5, 3.2],
      desc: 'Slides glowing arcade tokens to the counter',
      build: { at: [0.0, 0.0], kind: 'belt', len: 15.2 } },
    { id: 'prize_counter', label: 'Prize Counter', kind: 'collector', cost: 40, requires: ['token_track'],
      effect: { collect: 1 }, pos: [5.0, 3.2],
      desc: 'Cashes in every arcade token stream',
      build: { at: [7.6, 0.0], kind: 'collector', prop: 'kMachineF', color: '#22d3ee' } },

    // THE CHOICE (group: 'opening'): finish Bank A set bonus vs open Bank B early
    { id: 'cab_b1', label: 'Open Bank B Early', kind: 'dropper', cost: 115, requires: ['prize_counter'],
      group: 'opening', effect: { rate: 1.25 }, pos: [-4.5, 3.2],
      desc: 'Opens second cabinet row early (+1.25 tokens/s)',
      build: { at: [-4.4, 0.0], kind: 'dropper', prop: 'kMachine', color: '#06b6d4' } },
    { id: 'cab_a_set', label: 'Bank A Set Bonus', kind: 'furnace', cost: 170, requires: ['prize_counter'],
      group: 'opening', effect: { valueMult: 1.85 }, pos: [1.5, 3.2],
      desc: 'Completes Bank A linked bonus (x1.85 token value)',
      build: { at: [0.2, 0.0], kind: 'furnace', prop: 'kScreen', color: '#ec4899' } },

    // Mid-floor production & upgraders
    { id: 'cab_b2', label: 'Bank B: Drift Racer', kind: 'dropper', cost: 265, requires: ['cab_b1'],
      effect: { rate: 1.15 }, pos: [-7.6, -3.4],
      desc: 'Adds twin racing cabinets (+1.15/s)',
      build: { at: [-1.8, 0.0], kind: 'dropper', prop: 'kMachineW', color: '#38bdf8' } },
    { id: 'jackpot_boost', label: 'Jackpot Gate', kind: 'upgrader', cost: 390, requires: ['cab_a_set'],
      effect: { valueMult: 1.45 }, pos: [8.0, 3.2],
      desc: 'Multiplies passing token streaks (x1.45 value)',
      build: { at: [2.6, 0.0], kind: 'upgrader', prop: 'pkStar', color: '#facc15' } },
    { id: 'turbo_tokens', label: 'Hyper Rail', kind: 'belt', cost: 470, requires: ['cab_b2'],
      effect: { rate: 0.7 }, pos: [-1.6, -3.4],
      desc: 'Overdrives token conveyor (+0.7/s)',
      build: { at: [0.0, 0.0], kind: 'turboBelt', prop: 'kCog' } },
    { id: 'pinball_row', label: 'Combo Bumper Gate', kind: 'upgrader', cost: 610, requires: ['jackpot_boost'],
      effect: { valueMult: 1.4 }, pos: [-4.6, -3.4],
      desc: 'Stacks pinball combo bonuses (x1.4 value)',
      build: { at: [4.4, 0.0], kind: 'upgrader', prop: 'kMachineF', color: '#f472b6' } },
    { id: 'vr_pod', label: 'Bank C: VR Pods', kind: 'dropper', cost: 750, requires: ['turbo_tokens'],
      effect: { rate: 1.5 }, pos: [4.8, -3.4],
      desc: 'Next-gen VR arena pods (+1.5/s)',
      build: { at: [-5.8, -1.55], kind: 'dropperSide', prop: 'sfCrate', color: '#a855f7' } },
    { id: 'combo_mult', label: 'High-Score Link', kind: 'upgrader', cost: 910, requires: ['pinball_row'],
      effect: { valueMult: 1.38 }, pos: [1.6, -3.4],
      desc: 'Links leaderboards across rows (x1.38 value)',
      build: { at: [5.9, 0.0], kind: 'upgrader', prop: 'kScreen', color: '#22d3ee' } },
    { id: 'rhythm_deck', label: 'Rhythm Dance Deck', kind: 'dropper', cost: 1580, requires: ['vr_pod'],
      effect: { rate: 2.0 }, pos: [-5.8, -6.4],
      desc: 'Packed dance floor token generator (+2.0/s)',
      build: { at: [-3.2, -1.55], kind: 'dropperSide', prop: 'pkPower', color: '#fb7185' } },
    { id: 'fever_mode', label: 'Fever Overdrive', kind: 'upgrader', cost: 2380, requires: ['combo_mult', 'rhythm_deck'],
      effect: { valueMult: 1.42 }, pos: [5.8, -6.4],
      desc: 'Triggers floor-wide fever bonus (x1.42 value)',
      build: { at: [1.4, -1.55], kind: 'upgraderSide', prop: 'generator', color: '#facc15' } },

    // Decor (8 pads)
    { id: 'neon_walls', label: 'Synthwave Panels', kind: 'decor', cost: 180, requires: ['cab_a_set'],
      effect: { decorMult: 0.08 }, pos: [-9.8, 1.4],
      desc: 'Hot-pink neon wall strips (+8% floor value · wakes up room)',
      build: { at: [-11.4, 0.0], kind: 'wallsN' } },
    { id: 'arcade_trim', label: 'Cyan Side Rails', kind: 'decor', cost: 225, requires: ['neon_walls'],
      effect: { decorMult: 0.08 }, pos: [9.8, 1.4],
      desc: 'Electric blue arcade framing (+8% floor value · wakes up room)',
      build: { at: [11.4, 0.0], kind: 'wallsSide' } },
    { id: 'blacklight_rig', label: 'Blacklight Rig', kind: 'decor', cost: 265, requires: ['neon_walls'],
      effect: { decorMult: 0.09 }, pos: [-9.4, 5.8],
      desc: 'Neon ceiling strobes & glow (+9% floor value · wakes up room)',
      build: { at: [0.0, 0.0], kind: 'lights' } },
    { id: 'glow_lanes', label: 'Laser Floor Grid', kind: 'decor', cost: 305, requires: ['prize_counter'],
      effect: { decorMult: 0.07, speedMult: 0.08 }, pos: [3.2, 6.2],
      desc: 'Retro synth floor stripes (+7% value & +8% belt speed)',
      build: { at: [0.0, 0.0], kind: 'markings' } },
    { id: 'speaker_towers', label: 'Subwoofer Towers', kind: 'decor', cost: 355, requires: ['cab_a_set'],
      effect: { decorMult: 0.09, speedMult: 0.06 }, pos: [-6.0, 6.2],
      desc: 'Bass stacks & rhythm drive (+9% value & +6% belt speed)',
      build: { at: [-9.2, -8.5], kind: 'exhaust' } },
    { id: 'cable_truss', label: 'Neon Truss', kind: 'decor', cost: 430, requires: ['speaker_towers'],
      effect: { decorMult: 0.08, speedMult: 0.06 }, pos: [-2.8, 6.2],
      desc: 'Overhead light rigging pipes (+8% value & +6% belt speed)',
      build: { at: [0.0, -4.5], kind: 'pipes' } },
    { id: 'dj_booth', label: 'DJ Control Booth', kind: 'decor', cost: 670, requires: ['jackpot_boost'],
      effect: { decorMult: 0.09, robotSynergy: 0.14 }, pos: [9.4, 5.8],
      desc: 'Chiptune synth deck (+9% value & +14% Robot synergy)',
      build: { at: [-9.2, 6.8], kind: 'controlDesk', prop: 'kScreen' } },
    { id: 'prize_wall', label: 'Trophy Showcase', kind: 'decor', cost: 870, requires: ['pinball_row'],
      effect: { decorMult: 0.10, robotSynergy: 0.14 }, pos: [9.4, -6.4],
      desc: 'Golden prize trophies (+10% value & +14% Robot synergy)',
      build: { at: [9.6, -2.0], kind: 'ingotRacks', prop: 'pkStar' } },

    // Set piece
    { id: 'holo_stage', label: 'Holo-Stage Equalizer', kind: 'setpiece', cost: 4800,
      requires: ['fever_mode', 'speaker_towers', 'prize_wall'],
      effect: { setpieceMult: 2.0 }, pos: [0.0, -6.4],
      desc: 'Launches the live neon holo-stage & doubles output (x2)',
      build: { at: [0.0, -9.2], kind: 'holoStage' } },
  ];

  // =========================================================================
  // THEME 4: 🌿 SKY GARDEN (22 pads)
  // Choice: sprinkler speed vs botanical grafting value
  // Set piece: Floating Glass Conservatory
  // =========================================================================
  const GARDEN_PADS = [
    // Opening ($100 total)
    { id: 'planter1', label: 'Seedling Bed', kind: 'dropper', cost: 25, requires: [],
      effect: { rate: 1 }, pos: [-7.5, 3.2],
      desc: 'Sprouts fresh botanical blooms onto the flume',
      build: { at: [-7.2, 0.0], kind: 'dropper', prop: 'hPlanter', color: '#22c55e' } },
    { id: 'moss_conveyor', label: 'Garden Water Flume', kind: 'belt', cost: 35, requires: ['planter1'],
      effect: { belt: 1 }, pos: [-1.5, 3.2],
      desc: 'Gently floats blossoms across the terrace',
      build: { at: [0.0, 0.0], kind: 'belt', len: 15.2 } },
    { id: 'harvest_basket', label: 'Botanical Packer', kind: 'collector', cost: 40, requires: ['moss_conveyor'],
      effect: { collect: 1 }, pos: [5.0, 3.2],
      desc: 'Bundles & sells every bloom that arrives',
      build: { at: [7.6, 0.0], kind: 'collector', prop: 'ccBush', color: '#16a34a' } },

    // THE CHOICE (group: 'opening')
    { id: 'sprinkler_rig', label: 'Mist Sprinklers', kind: 'dropper', cost: 115, requires: ['harvest_basket'],
      group: 'opening', effect: { rate: 1.25 }, pos: [-4.5, 3.2],
      desc: 'Boosts sprout speed (+1.25 blooms/s)',
      build: { at: [-4.4, 0.0], kind: 'dropper', prop: 'hPlanter', color: '#4ade80' } },
    { id: 'grafting_station', label: 'Botanical Grafting', kind: 'furnace', cost: 170, requires: ['harvest_basket'],
      group: 'opening', effect: { valueMult: 1.85 }, pos: [1.5, 3.2],
      desc: 'Grafts rare golden hybrids (x1.85 value)',
      build: { at: [0.2, 0.0], kind: 'furnace', prop: 'hTreeS', color: '#84cc16' } },

    // Mid-floor
    { id: 'orchid_bed', label: 'Orchid Terrace', kind: 'dropper', cost: 265, requires: ['sprinkler_rig'],
      effect: { rate: 1.15 }, pos: [-7.6, -3.4],
      desc: 'Cultivates exotic sky orchids (+1.15/s)',
      build: { at: [-1.8, 0.0], kind: 'dropper', prop: 'ccBush', color: '#10b981' } },
    { id: 'sun_prism', label: 'Sunlight Lens', kind: 'upgrader', cost: 390, requires: ['grafting_station'],
      effect: { valueMult: 1.45 }, pos: [8.0, 3.2],
      desc: 'Focuses golden sunlight on blooms (x1.45 value)',
      build: { at: [2.6, 0.0], kind: 'upgrader', prop: 'kSolar', color: '#facc15' } },
    { id: 'stream_boost', label: 'Hydro Wheel', kind: 'belt', cost: 475, requires: ['orchid_bed'],
      effect: { rate: 0.7 }, pos: [-1.6, -3.4],
      desc: 'Quickens the garden flume (+0.7/s)',
      build: { at: [0.0, 0.0], kind: 'turboBelt', prop: 'kCog' } },
    { id: 'nectar_press', label: 'Nectar Infuser', kind: 'upgrader', cost: 615, requires: ['sun_prism'],
      effect: { valueMult: 1.4 }, pos: [-4.6, -3.4],
      desc: 'Enriches blossoms with pure nectar (x1.4 value)',
      build: { at: [4.4, 0.0], kind: 'upgrader', prop: 'kTank', color: '#f59e0b' } },
    { id: 'bonsai_tier', label: 'Bonsai Nursery', kind: 'dropper', cost: 755, requires: ['stream_boost'],
      effect: { rate: 1.5 }, pos: [4.8, -3.4],
      desc: 'Produces prized miniature trees (+1.5/s)',
      build: { at: [-5.8, -1.55], kind: 'dropperSide', prop: 'hTreeS', color: '#22c55e' } },
    { id: 'pollen_infuser', label: 'Pollen Chamber', kind: 'upgrader', cost: 915, requires: ['nectar_press'],
      effect: { valueMult: 1.38 }, pos: [1.6, -3.4],
      desc: 'Cross-pollinates rare strains (x1.38 value)',
      build: { at: [5.9, 0.0], kind: 'upgrader', prop: 'kMachineW', color: '#a3e635' } },
    { id: 'golden_vine', label: 'Canopy Trellis', kind: 'dropper', cost: 1560, requires: ['bonsai_tier'],
      effect: { rate: 2.0 }, pos: [-5.8, -6.4],
      desc: 'Drops abundant sun-ripened fruit (+2.0/s)',
      build: { at: [-3.2, -1.55], kind: 'dropperSide', prop: 'hTree', color: '#eab308' } },
    { id: 'biolum_bloom', label: 'Biolum Dew Arch', kind: 'upgrader', cost: 2360, requires: ['pollen_infuser', 'golden_vine'],
      effect: { valueMult: 1.42 }, pos: [5.8, -6.4],
      desc: 'Infuses twilight glow essence (x1.42 value)',
      build: { at: [1.4, -1.55], kind: 'upgraderSide', prop: 'kSolar', color: '#34d399' } },

    // Decor (8 pads)
    { id: 'trellis_walls', label: 'Living Trellis', kind: 'decor', cost: 180, requires: ['grafting_station'],
      effect: { decorMult: 0.08 }, pos: [-9.8, 1.4],
      desc: 'Vine-draped botanical walls (+8% floor value · wakes up room)',
      build: { at: [-11.4, 0.0], kind: 'wallsN' } },
    { id: 'timber_arches', label: 'Cedar Framing', kind: 'decor', cost: 225, requires: ['trellis_walls'],
      effect: { decorMult: 0.08 }, pos: [9.8, 1.4],
      desc: 'Warm timber conservatory ribs (+8% floor value · wakes up room)',
      build: { at: [11.4, 0.0], kind: 'wallsSide' } },
    { id: 'sun_skylights', label: 'Sunlit Skylights', kind: 'decor', cost: 265, requires: ['trellis_walls'],
      effect: { decorMult: 0.09 }, pos: [-9.4, 5.8],
      desc: 'Floods the terrace with warm sun (+9% floor value · wakes up room)',
      build: { at: [0.0, 0.0], kind: 'lights' } },
    { id: 'stone_paths', label: 'Garden Pathways', kind: 'decor', cost: 305, requires: ['harvest_basket'],
      effect: { decorMult: 0.07, speedMult: 0.08 }, pos: [3.2, 6.2],
      desc: 'Sunlit moss-edged walkways (+7% value & +8% belt speed)',
      build: { at: [0.0, 0.0], kind: 'markings' } },
    { id: 'koi_fountains', label: 'Windmill Aerators', kind: 'decor', cost: 355, requires: ['grafting_station'],
      effect: { decorMult: 0.09, speedMult: 0.06 }, pos: [-6.0, 6.2],
      desc: 'Gentle breeze turbines (+9% value & +6% belt speed)',
      build: { at: [-9.2, -8.5], kind: 'exhaust' } },
    { id: 'vine_canopy', label: 'Irrigation Arches', kind: 'decor', cost: 430, requires: ['koi_fountains'],
      effect: { decorMult: 0.08, speedMult: 0.06 }, pos: [-2.8, 6.2],
      desc: 'Overhead misting copper rails (+8% value & +6% belt speed)',
      build: { at: [0.0, -4.5], kind: 'pipes' } },
    { id: 'potting_bench', label: 'Botanist Desk', kind: 'decor', cost: 675, requires: ['sun_prism'],
      effect: { decorMult: 0.09, robotSynergy: 0.14 }, pos: [9.4, 5.8],
      desc: 'Seed ledger & climate monitor (+9% value & +14% Robot synergy)',
      build: { at: [-9.2, 6.8], kind: 'controlDesk', prop: 'sBench' } },
    { id: 'bloom_crates', label: 'Harvest Planters', kind: 'decor', cost: 875, requires: ['nectar_press'],
      effect: { decorMult: 0.10, robotSynergy: 0.14 }, pos: [9.4, -6.4],
      desc: 'Lush export flower crates (+10% value & +14% Robot synergy)',
      build: { at: [9.6, -2.0], kind: 'ingotRacks', prop: 'hPlanter' } },

    // Set piece
    { id: 'glass_conservatory', label: 'Glass Conservatory', kind: 'setpiece', cost: 4800,
      requires: ['biolum_bloom', 'koi_fountains', 'bloom_crates'],
      effect: { setpieceMult: 2.0 }, pos: [0.0, -6.4],
      desc: 'Raises a floating glass dome & doubles output (x2)',
      build: { at: [0.0, -9.2], kind: 'glassConservatory' } },
  ];

  // =========================================================================
  // THEME 5: ❄️ ICE VAULT (22 pads)
  // Choice: cryo-compressor throughput vs permafrost purity
  // Set piece: Aurora Cryo-Core
  // =========================================================================
  const ICE_PADS = [
    // Opening ($100 total)
    { id: 'frost_dropper', label: 'Glacier Extractor', kind: 'dropper', cost: 25, requires: [],
      effect: { rate: 1 }, pos: [-7.5, 3.2],
      desc: 'Cuts raw glacier blocks onto the ice slide',
      build: { at: [-7.2, 0.0], kind: 'dropper', prop: 'kHopper', color: '#38bdf8' } },
    { id: 'ice_chute', label: 'Frictionless Slide', kind: 'belt', cost: 35, requires: ['frost_dropper'],
      effect: { belt: 1 }, pos: [-1.5, 3.2],
      desc: 'Glides ice blocks across the cryo floor',
      build: { at: [0.0, 0.0], kind: 'belt', len: 15.2 } },
    { id: 'cryo_vault', label: 'Sub-Zero Sealer', kind: 'collector', cost: 40, requires: ['ice_chute'],
      effect: { collect: 1 }, pos: [5.0, 3.2],
      desc: 'Vacuum-seals & ships cryo cores',
      build: { at: [7.6, 0.0], kind: 'collector', prop: 'kMachineF', color: '#0ea5e9' } },

    // THE CHOICE (group: 'opening')
    { id: 'cryo_compressor', label: 'Cryo-Compressor', kind: 'dropper', cost: 120, requires: ['cryo_vault'],
      group: 'opening', effect: { rate: 1.2 }, pos: [-4.5, 3.2],
      desc: 'Boosts cryo throughput (+1.2 blocks/s)',
      build: { at: [-4.4, 0.0], kind: 'dropper', prop: 'kTank', color: '#7dd3fc' } },
    { id: 'permafrost_refiner', label: 'Permafrost Purifier', kind: 'furnace', cost: 165, requires: ['cryo_vault'],
      group: 'opening', effect: { valueMult: 1.8 }, pos: [1.5, 3.2],
      desc: 'Refines pure diamond-clear ice (x1.8 value)',
      build: { at: [0.2, 0.0], kind: 'furnace', prop: 'kMachineW', color: '#06b6d4' } },

    // Mid-floor
    { id: 'hail_injector', label: 'Hail Injector', kind: 'dropper', cost: 270, requires: ['cryo_compressor'],
      effect: { rate: 1.15 }, pos: [-7.6, -3.4],
      desc: 'Feeds dense compressed frost (+1.15/s)',
      build: { at: [-1.8, 0.0], kind: 'dropper', prop: 'kSilo', color: '#bae6fd' } },
    { id: 'frost_laser', label: 'Cryo-Sculptor', kind: 'upgrader', cost: 390, requires: ['permafrost_refiner'],
      effect: { valueMult: 1.45 }, pos: [8.0, 3.2],
      desc: 'Carves pristine cryo-prisms (x1.45 value)',
      build: { at: [2.6, 0.0], kind: 'upgrader', prop: 'kMachine', color: '#67e8f9' } },
    { id: 'glacier_boost', label: 'Liquid N2 Jets', kind: 'belt', cost: 480, requires: ['hail_injector'],
      effect: { rate: 0.7 }, pos: [-1.6, -3.4],
      desc: 'Super-chills the slide track (+0.7/s)',
      build: { at: [0.0, 0.0], kind: 'turboBelt', prop: 'kCog' } },
    { id: 'crystal_temper', label: 'Deep-Freeze Arch', kind: 'upgrader', cost: 620, requires: ['frost_laser'],
      effect: { valueMult: 1.4 }, pos: [-4.6, -3.4],
      desc: 'Hardens ice to steel strength (x1.4 value)',
      build: { at: [4.4, 0.0], kind: 'upgrader', prop: 'kMachineF', color: '#38bdf8' } },
    { id: 'blizzard_hopper', label: 'Blizzard Hopper', kind: 'dropper', cost: 760, requires: ['glacier_boost'],
      effect: { rate: 1.5 }, pos: [4.8, -3.4],
      desc: 'High-pressure arctic feed (+1.5/s)',
      build: { at: [-5.8, -1.55], kind: 'dropperSide', prop: 'kHopper', color: '#0284c7' } },
    { id: 'zero_chamber', label: 'Kelvin Chamber', kind: 'upgrader', cost: 920, requires: ['crystal_temper'],
      effect: { valueMult: 1.38 }, pos: [1.6, -3.4],
      desc: 'Drops cores near absolute zero (x1.38 value)',
      build: { at: [5.9, 0.0], kind: 'upgrader', prop: 'kTank', color: '#2dd4bf' } },
    { id: 'arctic_silo', label: 'Polar Core Silo', kind: 'dropper', cost: 1580, requires: ['blizzard_hopper'],
      effect: { rate: 2.0 }, pos: [-5.8, -6.4],
      desc: 'Massive permafrost core dispenser (+2.0/s)',
      build: { at: [-3.2, -1.55], kind: 'dropperSide', prop: 'kSilo', color: '#e0f2fe' } },
    { id: 'absolute_zero', label: 'Aurora Condenser', kind: 'upgrader', cost: 2380, requires: ['zero_chamber', 'arctic_silo'],
      effect: { valueMult: 1.42 }, pos: [5.8, -6.4],
      desc: 'Captures northern lights in ice (x1.42 value)',
      build: { at: [1.4, -1.55], kind: 'upgraderSide', prop: 'generator', color: '#34d399' } },

    // Decor (8 pads)
    { id: 'ice_bulkheads', label: 'Glacier Bulkheads', kind: 'decor', cost: 185, requires: ['permafrost_refiner'],
      effect: { decorMult: 0.08 }, pos: [-9.8, 1.4],
      desc: 'Insulated arctic vault walls (+8% floor value · wakes up room)',
      build: { at: [-11.4, 0.0], kind: 'wallsN' } },
    { id: 'frost_pillars', label: 'Cryo Ribbing', kind: 'decor', cost: 230, requires: ['ice_bulkheads'],
      effect: { decorMult: 0.08 }, pos: [9.8, 1.4],
      desc: 'Frosted titanium wall struts (+8% floor value · wakes up room)',
      build: { at: [11.4, 0.0], kind: 'wallsSide' } },
    { id: 'aurora_lamps', label: 'Polar Ceiling Bars', kind: 'decor', cost: 270, requires: ['ice_bulkheads'],
      effect: { decorMult: 0.09 }, pos: [-9.4, 5.8],
      desc: 'Crisp glacial overhead lighting (+9% floor value · wakes up room)',
      build: { at: [0.0, 0.0], kind: 'lights' } },
    { id: 'frost_lanes', label: 'Cryo Safety Lanes', kind: 'decor', cost: 310, requires: ['cryo_vault'],
      effect: { decorMult: 0.07, speedMult: 0.08 }, pos: [3.2, 6.2],
      desc: 'Icy cyan thermal lanes (+7% value & +8% belt speed)',
      build: { at: [0.0, 0.0], kind: 'markings' } },
    { id: 'cryo_vents', label: 'Chiller Turbines', kind: 'decor', cost: 360, requires: ['permafrost_refiner'],
      effect: { decorMult: 0.09, speedMult: 0.06 }, pos: [-6.0, 6.2],
      desc: 'Spinning frost-mist vents (+9% value & +6% belt speed)',
      build: { at: [-9.2, -8.5], kind: 'exhaust' } },
    { id: 'coolant_pipes', label: 'Coolant Manifolds', kind: 'decor', cost: 440, requires: ['cryo_vents'],
      effect: { decorMult: 0.08, speedMult: 0.06 }, pos: [-2.8, 6.2],
      desc: 'Frosted overhead coolant pipes (+8% value & +6% belt speed)',
      build: { at: [0.0, -4.5], kind: 'pipes' } },
    { id: 'thermal_console', label: 'Thermal Telemetry', kind: 'decor', cost: 680, requires: ['frost_laser'],
      effect: { decorMult: 0.09, robotSynergy: 0.14 }, pos: [9.4, 5.8],
      desc: 'Sub-zero monitor desk (+9% value & +14% Robot synergy)',
      build: { at: [-9.2, 6.8], kind: 'controlDesk', prop: 'kScreen' } },
    { id: 'ice_crates', label: 'Cryo Canisters', kind: 'decor', cost: 880, requires: ['crystal_temper'],
      effect: { decorMult: 0.10, robotSynergy: 0.14 }, pos: [9.4, -6.4],
      desc: 'Pressurized nitrogen cells (+10% value & +14% Robot synergy)',
      build: { at: [9.6, -2.0], kind: 'ingotRacks', prop: 'rFuel' } },

    // Set piece
    { id: 'aurora_core', label: 'Aurora Cryo-Core', kind: 'setpiece', cost: 4800,
      requires: ['absolute_zero', 'cryo_vents', 'ice_crates'],
      effect: { setpieceMult: 2.0 }, pos: [0.0, -6.4],
      desc: 'Ignites aurora beams & doubles floor output (x2)',
      build: { at: [0.0, -9.2], kind: 'auroraCore' } },
  ];

  // =========================================================================
  // THEME 6: ⚡ QUANTUM REACTOR (22 pads)
  // Choice: parallel particle injectors vs containment amplification
  // Set piece: Singularity Containment Ring
  // =========================================================================
  const QUANTUM_PADS = [
    // Opening ($100 total)
    { id: 'quark_emitter', label: 'Quark Emitter', kind: 'dropper', cost: 25, requires: [],
      effect: { rate: 1 }, pos: [-7.5, 3.2],
      desc: 'Fires ionized energy orbs onto the flux rail',
      build: { at: [-7.2, 0.0], kind: 'dropper', prop: 'kMachine', color: '#facc15' } },
    { id: 'maglev_rail', label: 'Maglev Flux Rail', kind: 'belt', cost: 35, requires: ['quark_emitter'],
      effect: { belt: 1 }, pos: [-1.5, 3.2],
      desc: 'Suspends plasma orbs in a magnetic beam',
      build: { at: [0.0, 0.0], kind: 'belt', len: 15.2 } },
    { id: 'photon_sink', label: 'Photon Collector', kind: 'collector', cost: 40, requires: ['maglev_rail'],
      effect: { collect: 1 }, pos: [5.0, 3.2],
      desc: 'Harvests & monetizes quantum charge',
      build: { at: [7.6, 0.0], kind: 'collector', prop: 'kMachineF', color: '#38bdf8' } },

    // THE CHOICE (group: 'opening')
    { id: 'particle_injector', label: 'Parallel Injector', kind: 'dropper', cost: 120, requires: ['photon_sink'],
      group: 'opening', effect: { rate: 1.25 }, pos: [-4.5, 3.2],
      desc: 'Adds parallel particle stream (+1.25 orbs/s)',
      build: { at: [-4.4, 0.0], kind: 'dropper', prop: 'kHopper', color: '#fde047' } },
    { id: 'containment_amp', label: 'Containment Amp', kind: 'furnace', cost: 170, requires: ['photon_sink'],
      group: 'opening', effect: { valueMult: 1.85 }, pos: [1.5, 3.2],
      desc: 'Amplifies every orb in flight (x1.85 value)',
      build: { at: [0.2, 0.0], kind: 'furnace', prop: 'kMachineW', color: '#f59e0b' } },

    // Mid-floor
    { id: 'muon_feeder', label: 'Muon Accelerator', kind: 'dropper', cost: 275, requires: ['particle_injector'],
      effect: { rate: 1.2 }, pos: [-7.6, -3.4],
      desc: 'Injects high-energy muons (+1.2/s)',
      build: { at: [-1.8, 0.0], kind: 'dropper', prop: 'kSilo', color: '#60a5fa' } },
    { id: 'phase_shifter', label: 'Phase Shifter', kind: 'upgrader', cost: 400, requires: ['containment_amp'],
      effect: { valueMult: 1.45 }, pos: [8.0, 3.2],
      desc: 'Aligns quantum phase states (x1.45 value)',
      build: { at: [2.6, 0.0], kind: 'upgrader', prop: 'kMachine', color: '#a855f7' } },
    { id: 'tachyon_rail', label: 'Tachyon Boosters', kind: 'belt', cost: 490, requires: ['muon_feeder'],
      effect: { rate: 0.75 }, pos: [-1.6, -3.4],
      desc: 'Pushes flux rail near light speed (+0.75/s)',
      build: { at: [0.0, 0.0], kind: 'turboBelt', prop: 'kCog' } },
    { id: 'boson_lens', label: 'Boson Focusing Lens', kind: 'upgrader', cost: 630, requires: ['phase_shifter'],
      effect: { valueMult: 1.4 }, pos: [-4.6, -3.4],
      desc: 'Concentrates particle density (x1.4 value)',
      build: { at: [4.4, 0.0], kind: 'upgrader', prop: 'kMachineF', color: '#fbbf24' } },
    { id: 'antimatter_pod', label: 'Antimatter Pod', kind: 'dropper', cost: 780, requires: ['tachyon_rail'],
      effect: { rate: 1.55 }, pos: [4.8, -3.4],
      desc: 'Synthesizes stable positrons (+1.55/s)',
      build: { at: [-5.8, -1.55], kind: 'dropperSide', prop: 'sfChest', color: '#f43f5e' } },
    { id: 'entangler', label: 'Entanglement Gate', kind: 'upgrader', cost: 940, requires: ['boson_lens'],
      effect: { valueMult: 1.4 }, pos: [1.6, -3.4],
      desc: 'Doubles paired quantum spins (x1.4 value)',
      build: { at: [5.9, 0.0], kind: 'upgrader', prop: 'kTank', color: '#22d3ee' } },
    { id: 'neutron_silo', label: 'Neutron Core Silo', kind: 'dropper', cost: 1620, requires: ['antimatter_pod'],
      effect: { rate: 2.1 }, pos: [-5.8, -6.4],
      desc: 'Ultra-dense particle dispenser (+2.1/s)',
      build: { at: [-3.2, -1.55], kind: 'dropperSide', prop: 'kSilo', color: '#facc15' } },
    { id: 'zero_point_amp', label: 'Zero-Point Coupler', kind: 'upgrader', cost: 2450, requires: ['entangler', 'neutron_silo'],
      effect: { valueMult: 1.45 }, pos: [5.8, -6.4],
      desc: 'Taps vacuum energy across the belt (x1.45 value)',
      build: { at: [1.4, -1.55], kind: 'upgraderSide', prop: 'generator', color: '#38bdf8' } },

    // Decor (8 pads)
    { id: 'shield_walls', label: 'Faraday Bulkheads', kind: 'decor', cost: 190, requires: ['containment_amp'],
      effect: { decorMult: 0.08 }, pos: [-9.8, 1.4],
      desc: 'Magnetic shielding wall plates (+8% floor value · wakes up room)',
      build: { at: [-11.4, 0.0], kind: 'wallsN' } },
    { id: 'reactor_ribs', label: 'Reactor Ribs', kind: 'decor', cost: 235, requires: ['shield_walls'],
      effect: { decorMult: 0.08 }, pos: [9.8, 1.4],
      desc: 'Gold-trimmed containment ribs (+8% floor value · wakes up room)',
      build: { at: [11.4, 0.0], kind: 'wallsSide' } },
    { id: 'plasma_lights', label: 'Plasma Arc Lamps', kind: 'decor', cost: 275, requires: ['shield_walls'],
      effect: { decorMult: 0.09 }, pos: [-9.4, 5.8],
      desc: 'High-energy ceiling illumination (+9% floor value · wakes up room)',
      build: { at: [0.0, 0.0], kind: 'lights' } },
    { id: 'flux_lanes', label: 'Flux Grid Lines', kind: 'decor', cost: 315, requires: ['photon_sink'],
      effect: { decorMult: 0.07, speedMult: 0.08 }, pos: [3.2, 6.2],
      desc: 'Luminous gold containment guides (+7% value & +8% belt speed)',
      build: { at: [0.0, 0.0], kind: 'markings' } },
    { id: 'cooling_coils', label: 'Gyro Coolers', kind: 'decor', cost: 365, requires: ['containment_amp'],
      effect: { decorMult: 0.09, speedMult: 0.06 }, pos: [-6.0, 6.2],
      desc: 'Spinning magnetic heat sinks (+9% value & +6% belt speed)',
      build: { at: [-9.2, -8.5], kind: 'exhaust' } },
    { id: 'power_bus', label: 'Superconductor Bus', kind: 'decor', cost: 445, requires: ['cooling_coils'],
      effect: { decorMult: 0.08, speedMult: 0.06 }, pos: [-2.8, 6.2],
      desc: 'Overhead gold power conduits (+8% value & +6% belt speed)',
      build: { at: [0.0, -4.5], kind: 'pipes' } },
    { id: 'telemetry_hub', label: 'Reactor Telemetry', kind: 'decor', cost: 690, requires: ['phase_shifter'],
      effect: { decorMult: 0.09, robotSynergy: 0.14 }, pos: [9.4, 5.8],
      desc: 'Quantum waveform desk (+9% value & +14% Robot synergy)',
      build: { at: [-9.2, 6.8], kind: 'controlDesk', prop: 'kScreen' } },
    { id: 'capacitor_banks', label: 'Capacitor Banks', kind: 'decor', cost: 890, requires: ['boson_lens'],
      effect: { decorMult: 0.10, robotSynergy: 0.14 }, pos: [9.4, -6.4],
      desc: 'High-voltage storage cells (+10% value & +14% Robot synergy)',
      build: { at: [9.6, -2.0], kind: 'ingotRacks', prop: 'sfCrate' } },

    // Set piece
    { id: 'singularity_ring', label: 'Singularity Ring', kind: 'setpiece', cost: 5000,
      requires: ['zero_point_amp', 'cooling_coils', 'capacitor_banks'],
      effect: { setpieceMult: 2.0 }, pos: [0.0, -6.4],
      desc: 'Spins up the singularity ring & doubles output (x2)',
      build: { at: [0.0, -9.2], kind: 'singularityRing' } },
  ];

  // =========================================================================
  // THEME 7: 🌋 MAGMA FORGE (22 pads)
  // Choice: dual lava vents throughput vs superheated crucible value
  // Set piece: Volcanic Conduit
  // =========================================================================
  const MAGMA_PADS = [
    // Opening ($100 total)
    { id: 'magma_tap', label: 'Magma Tap', kind: 'dropper', cost: 25, requires: [],
      effect: { rate: 1 }, pos: [-7.5, 3.2],
      desc: 'Taps raw volcanic magma slugs onto the basalt channel',
      build: { at: [-7.2, 0.0], kind: 'dropper', prop: 'kHopper', color: '#ef4444' } },
    { id: 'basalt_trough', label: 'Basalt Conveyor', kind: 'belt', cost: 35, requires: ['magma_tap'],
      effect: { belt: 1 }, pos: [-1.5, 3.2],
      desc: 'Channels molten slag across the forge floor',
      build: { at: [0.0, 0.0], kind: 'belt', len: 15.2 } },
    { id: 'obsidian_press', label: 'Obsidian Collector', kind: 'collector', cost: 40, requires: ['basalt_trough'],
      effect: { collect: 1 }, pos: [5.0, 3.2],
      desc: 'Casts & ships volcanic obsidian cores',
      build: { at: [7.6, 0.0], kind: 'collector', prop: 'kMachineF', color: '#f97316' } },

    // THE CHOICE (group: 'opening')
    { id: 'vent_booster', label: 'Dual Lava Vents', kind: 'dropper', cost: 120, requires: ['obsidian_press'],
      group: 'opening', effect: { rate: 1.25 }, pos: [-4.5, 3.2],
      desc: 'Opens pressurized lava vents (+1.25 slugs/s)',
      build: { at: [-4.4, 0.0], kind: 'dropper', prop: 'kSilo', color: '#fb7185' } },
    { id: 'crucible_kiln', label: 'Crucible Kiln', kind: 'furnace', cost: 170, requires: ['obsidian_press'],
      group: 'opening', effect: { valueMult: 1.85 }, pos: [1.5, 3.2],
      desc: 'Superheats magma into pure fire-glass (x1.85 value)',
      build: { at: [0.2, 0.0], kind: 'furnace', prop: 'kMachineW', color: '#dc2626' } },

    // Mid-floor production & upgraders
    { id: 'fissure_injector', label: 'Fissure Injector', kind: 'dropper', cost: 275, requires: ['vent_booster'],
      effect: { rate: 1.2 }, pos: [-7.6, -3.4],
      desc: 'Pumps deep mantle ore streams (+1.2/s)',
      build: { at: [-1.8, 0.0], kind: 'dropper', prop: 'kTank', color: '#f97316' } },
    { id: 'obsidian_cutter', label: 'Obsidian Cutter', kind: 'upgrader', cost: 400, requires: ['crucible_kiln'],
      effect: { valueMult: 1.45 }, pos: [8.0, 3.2],
      desc: 'Carves razor-edged volcanic shards (x1.45 value)',
      build: { at: [2.6, 0.0], kind: 'upgrader', prop: 'kMachine', color: '#fb923c' } },
    { id: 'pyro_rollers', label: 'Pyro Drive Rollers', kind: 'belt', cost: 490, requires: ['fissure_injector'],
      effect: { rate: 0.75 }, pos: [-1.6, -3.4],
      desc: 'Thermal-jet conveyor acceleration (+0.75/s)',
      build: { at: [0.0, 0.0], kind: 'turboBelt', prop: 'kCog' } },
    { id: 'magma_temper', label: 'Brimstone Temper', kind: 'upgrader', cost: 635, requires: ['obsidian_cutter'],
      effect: { valueMult: 1.4 }, pos: [-4.6, -3.4],
      desc: 'Tempers volcanic alloys in flame (x1.4 value)',
      build: { at: [4.4, 0.0], kind: 'upgrader', prop: 'kMachineF', color: '#f59e0b' } },
    { id: 'caldera_hopper', label: 'Caldera Hopper', kind: 'dropper', cost: 790, requires: ['pyro_rollers'],
      effect: { rate: 1.55 }, pos: [4.8, -3.4],
      desc: 'High-pressure caldera ore feed (+1.55/s)',
      build: { at: [-5.8, -1.55], kind: 'dropperSide', prop: 'kHopper', color: '#ef4444' } },
    { id: 'sulfur_bath', label: 'Sulfur Quench Arch', kind: 'upgrader', cost: 950, requires: ['magma_temper'],
      effect: { valueMult: 1.4 }, pos: [1.6, -3.4],
      desc: 'Infuses crystalline brimstone glaze (x1.4 value)',
      build: { at: [5.9, 0.0], kind: 'upgrader', prop: 'kTank', color: '#facc15' } },
    { id: 'lava_silo', label: 'Mantle Core Silo', kind: 'dropper', cost: 1640, requires: ['caldera_hopper'],
      effect: { rate: 2.1 }, pos: [-5.8, -6.4],
      desc: 'Colossal subterranean magma hopper (+2.1/s)',
      build: { at: [-3.2, -1.55], kind: 'dropperSide', prop: 'kSilo', color: '#b91c1c' } },
    { id: 'core_overheat', label: 'Solar-Core Kiln', kind: 'upgrader', cost: 2480, requires: ['sulfur_bath', 'lava_silo'],
      effect: { valueMult: 1.45 }, pos: [5.8, -6.4],
      desc: 'Ignites white-hot geothermal surge (x1.45 value)',
      build: { at: [1.4, -1.55], kind: 'upgraderSide', prop: 'generator', color: '#fb7185' } },

    // Decor (8 pads)
    { id: 'basalt_walls', label: 'Basalt Bulkheads', kind: 'decor', cost: 190, requires: ['crucible_kiln'],
      effect: { decorMult: 0.08 }, pos: [-9.8, 1.4],
      desc: 'Heat-shielded volcanic wall armor (+8% floor value · wakes up room)',
      build: { at: [-11.4, 0.0], kind: 'wallsN' } },
    { id: 'forge_girders', label: 'Obsidian Girders', kind: 'decor', cost: 235, requires: ['basalt_walls'],
      effect: { decorMult: 0.08 }, pos: [9.8, 1.4],
      desc: 'Glowing ember-veined side struts (+8% floor value · wakes up room)',
      build: { at: [11.4, 0.0], kind: 'wallsSide' } },
    { id: 'ember_lamps', label: 'Ember Floodlights', kind: 'decor', cost: 275, requires: ['basalt_walls'],
      effect: { decorMult: 0.09 }, pos: [-9.4, 5.8],
      desc: 'Radiant volcanic ceiling lamps (+9% floor value · wakes up room)',
      build: { at: [0.0, 0.0], kind: 'lights' } },
    { id: 'lava_lanes', label: 'Thermal Safety Lanes', kind: 'decor', cost: 315, requires: ['obsidian_press'],
      effect: { decorMult: 0.07, speedMult: 0.08 }, pos: [3.2, 6.2],
      desc: 'Glowing magma guide tracks (+7% value & +8% belt speed)',
      build: { at: [0.0, 0.0], kind: 'markings' } },
    { id: 'thermal_vents', label: 'Geothermal Vents', kind: 'decor', cost: 370, requires: ['crucible_kiln'],
      effect: { decorMult: 0.09, speedMult: 0.06 }, pos: [-6.0, 6.2],
      desc: 'Spinning volcanic draft turbines (+9% value & +6% belt speed)',
      build: { at: [-9.2, -8.5], kind: 'exhaust' } },
    { id: 'magma_pipes', label: 'Lava Manifolds', kind: 'decor', cost: 450, requires: ['thermal_vents'],
      effect: { decorMult: 0.08, speedMult: 0.06 }, pos: [-2.8, 6.2],
      desc: 'Overhead pressurized magma pipes (+8% value & +6% belt speed)',
      build: { at: [0.0, -4.5], kind: 'pipes' } },
    { id: 'seismic_console', label: 'Seismic Console', kind: 'decor', cost: 700, requires: ['obsidian_cutter'],
      effect: { decorMult: 0.09, robotSynergy: 0.14 }, pos: [9.4, 5.8],
      desc: 'Volcanic pressure telemetry desk (+9% value & +14% Robot synergy)',
      build: { at: [-9.2, 6.8], kind: 'controlDesk', prop: 'kScreen' } },
    { id: 'slag_racks', label: 'Obsidian Vaults', kind: 'decor', cost: 900, requires: ['magma_temper'],
      effect: { decorMult: 0.10, robotSynergy: 0.14 }, pos: [9.4, -6.4],
      desc: 'Refined volcanic ingot stacks (+10% value & +14% Robot synergy)',
      build: { at: [9.6, -2.0], kind: 'ingotRacks', prop: 'kBox' } },

    // Set piece
    { id: 'volcanic_conduit', label: 'Volcanic Conduit', kind: 'setpiece', cost: 5100,
      requires: ['core_overheat', 'thermal_vents', 'slag_racks'],
      effect: { setpieceMult: 2.0 }, pos: [0.0, -6.4],
      desc: 'Ignites a glowing magma pillar & lava rings (x2 floor output)',
      build: { at: [0.0, -9.2], kind: 'volcanicConduit' } },
  ];

  // =========================================================================
  // THEME 8: 🍄 BIOLUME GROTTO (22 pads)
  // Choice: rapid spore clusters vs bioluminescent fermenter value
  // Set piece: Biolume Canopy
  // =========================================================================
  const BIOLUME_PADS = [
    // Opening ($100 total)
    { id: 'spore_cap', label: 'Spore Cap Emitter', kind: 'dropper', cost: 25, requires: [],
      effect: { rate: 1 }, pos: [-7.5, 3.2],
      desc: 'Drops glowing cavern spores onto the mycelium line',
      build: { at: [-7.2, 0.0], kind: 'dropper', prop: 'kHopper', color: '#14b8a6' } },
    { id: 'mycelium_track', label: 'Mycelium Flume', kind: 'belt', cost: 35, requires: ['spore_cap'],
      effect: { belt: 1 }, pos: [-1.5, 3.2],
      desc: 'Carries luminous fungi pods through the grotto',
      build: { at: [0.0, 0.0], kind: 'belt', len: 15.2 } },
    { id: 'nectar_siphon', label: 'Spore Siphon', kind: 'collector', cost: 40, requires: ['mycelium_track'],
      effect: { collect: 1 }, pos: [5.0, 3.2],
      desc: 'Extracts & sells pure bioluminescent nectar',
      build: { at: [7.6, 0.0], kind: 'collector', prop: 'kMachineW', color: '#2dd4bf' } },

    // THE CHOICE (group: 'opening')
    { id: 'spore_cluster', label: 'Spore Cluster Bed', kind: 'dropper', cost: 115, requires: ['nectar_siphon'],
      group: 'opening', effect: { rate: 1.25 }, pos: [-4.5, 3.2],
      desc: 'Sprouts dense twin spore clusters (+1.25 spores/s)',
      build: { at: [-4.4, 0.0], kind: 'dropper', prop: 'kTank', color: '#2dd4bf' } },
    { id: 'lumen_fermenter', label: 'Lumen Fermenter', kind: 'furnace', cost: 170, requires: ['nectar_siphon'],
      group: 'opening', effect: { valueMult: 1.85 }, pos: [1.5, 3.2],
      desc: 'Cultures glowing rare truffle strains (x1.85 value)',
      build: { at: [0.2, 0.0], kind: 'furnace', prop: 'kMachineW', color: '#0d9488' } },

    // Mid-floor production & upgraders
    { id: 'glow_fungi', label: 'Cavern Toadstools', kind: 'dropper', cost: 270, requires: ['spore_cluster'],
      effect: { rate: 1.2 }, pos: [-7.6, -3.4],
      desc: 'Harvests giant glowing cavern caps (+1.2/s)',
      build: { at: [-1.8, 0.0], kind: 'dropper', prop: 'kSilo', color: '#34d399' } },
    { id: 'enzyme_arch', label: 'Enzyme Mist Arch', kind: 'upgrader', cost: 395, requires: ['lumen_fermenter'],
      effect: { valueMult: 1.45 }, pos: [8.0, 3.2],
      desc: 'Catalyzes neon bio-luminescence (x1.45 value)',
      build: { at: [2.6, 0.0], kind: 'upgrader', prop: 'kMachine', color: '#38bdf8' } },
    { id: 'drift_current', label: 'Spore Current Drive', kind: 'belt', cost: 485, requires: ['glow_fungi'],
      effect: { rate: 0.75 }, pos: [-1.6, -3.4],
      desc: 'Accelerates cavern mist flow (+0.75/s)',
      build: { at: [0.0, 0.0], kind: 'turboBelt', prop: 'kCog' } },
    { id: 'phosphor_mist', label: 'Phosphor Chamber', kind: 'upgrader', cost: 630, requires: ['enzyme_arch'],
      effect: { valueMult: 1.4 }, pos: [-4.6, -3.4],
      desc: 'Coats pods in radiant phosphor dew (x1.4 value)',
      build: { at: [4.4, 0.0], kind: 'upgrader', prop: 'kMachineF', color: '#a855f7' } },
    { id: 'deep_mycelium', label: 'Deep Mycelium Pod', kind: 'dropper', cost: 785, requires: ['drift_current'],
      effect: { rate: 1.55 }, pos: [4.8, -3.4],
      desc: 'Taps ancient underground fungal veins (+1.55/s)',
      build: { at: [-5.8, -1.55], kind: 'dropperSide', prop: 'kHopper', color: '#06b6d4' } },
    { id: 'biolum_distiller', label: 'Biolum Distiller', kind: 'upgrader', cost: 945, requires: ['phosphor_mist'],
      effect: { valueMult: 1.4 }, pos: [1.6, -3.4],
      desc: 'Concentrates glowing elixir essence (x1.4 value)',
      build: { at: [5.9, 0.0], kind: 'upgrader', prop: 'kTank', color: '#22d3ee' } },
    { id: 'canopy_pod', label: 'Giant Spore Silo', kind: 'dropper', cost: 1630, requires: ['deep_mycelium'],
      effect: { rate: 2.1 }, pos: [-5.8, -6.4],
      desc: 'Rains high-yield luminescent spores (+2.1/s)',
      build: { at: [-3.2, -1.55], kind: 'dropperSide', prop: 'kSilo', color: '#10b981' } },
    { id: 'aurora_bloom_amp', label: 'Twilight Bloom Gate', kind: 'upgrader', cost: 2470, requires: ['biolum_distiller', 'canopy_pod'],
      effect: { valueMult: 1.45 }, pos: [5.8, -6.4],
      desc: 'Triggers full-grotto biolum bloom (x1.45 value)',
      build: { at: [1.4, -1.55], kind: 'upgraderSide', prop: 'generator', color: '#c084fc' } },

    // Decor (8 pads)
    { id: 'cavern_walls', label: 'Grotto Stone Walls', kind: 'decor', cost: 190, requires: ['lumen_fermenter'],
      effect: { decorMult: 0.08 }, pos: [-9.8, 1.4],
      desc: 'Luminous moss-veined cavern walls (+8% floor value · wakes up room)',
      build: { at: [-11.4, 0.0], kind: 'wallsN' } },
    { id: 'moss_ribs', label: 'Fungal Arches', kind: 'decor', cost: 235, requires: ['cavern_walls'],
      effect: { decorMult: 0.08 }, pos: [9.8, 1.4],
      desc: 'Bioluminescent side ribs (+8% floor value · wakes up room)',
      build: { at: [11.4, 0.0], kind: 'wallsSide' } },
    { id: 'spore_lanterns', label: 'Spore Lanterns', kind: 'decor', cost: 275, requires: ['cavern_walls'],
      effect: { decorMult: 0.09 }, pos: [-9.4, 5.8],
      desc: 'Bathes the grotto in teal twilight (+9% floor value · wakes up room)',
      build: { at: [0.0, 0.0], kind: 'lights' } },
    { id: 'glow_trails', label: 'Mycelium Trails', kind: 'decor', cost: 315, requires: ['nectar_siphon'],
      effect: { decorMult: 0.07, speedMult: 0.08 }, pos: [3.2, 6.2],
      desc: 'Glowing floor root pathways (+7% value & +8% belt speed)',
      build: { at: [0.0, 0.0], kind: 'markings' } },
    { id: 'gill_fans', label: 'Spore Aerators', kind: 'decor', cost: 365, requires: ['lumen_fermenter'],
      effect: { decorMult: 0.09, speedMult: 0.06 }, pos: [-6.0, 6.2],
      desc: 'Spinning spore-draft fans (+9% value & +6% belt speed)',
      build: { at: [-9.2, -8.5], kind: 'exhaust' } },
    { id: 'root_conduits', label: 'Nectar Conduits', kind: 'decor', cost: 445, requires: ['gill_fans'],
      effect: { decorMult: 0.08, speedMult: 0.06 }, pos: [-2.8, 6.2],
      desc: 'Overhead glowing sap conduits (+8% value & +6% belt speed)',
      build: { at: [0.0, -4.5], kind: 'pipes' } },
    { id: 'mycology_desk', label: 'Mycology Desk', kind: 'decor', cost: 695, requires: ['enzyme_arch'],
      effect: { decorMult: 0.09, robotSynergy: 0.14 }, pos: [9.4, 5.8],
      desc: 'Spore lab telemetry terminal (+9% value & +14% Robot synergy)',
      build: { at: [-9.2, 6.8], kind: 'controlDesk', prop: 'kScreen' } },
    { id: 'spore_jars', label: 'Elixir Specimen Racks', kind: 'decor', cost: 895, requires: ['phosphor_mist'],
      effect: { decorMult: 0.10, robotSynergy: 0.14 }, pos: [9.4, -6.4],
      desc: 'Prized glowing spore canisters (+10% value & +14% Robot synergy)',
      build: { at: [9.6, -2.0], kind: 'ingotRacks', prop: 'kBox' } },

    // Set piece
    { id: 'biolume_canopy', label: 'Biolume Canopy', kind: 'setpiece', cost: 5200,
      requires: ['aurora_bloom_amp', 'gill_fans', 'spore_jars'],
      effect: { setpieceMult: 2.0 }, pos: [0.0, -6.4],
      desc: 'Blooms a giant glowing mushroom tree & floating spores (x2 output)',
      build: { at: [0.0, -9.2], kind: 'biolumeCanopy' } },
  ];

  // =========================================================================
  // THEME 9: ⚙️ CLOCKWORK SPIRE (22 pads)
  // Choice: escapement speed vs tourbillon precision value
  // Set piece: Grand Orrery
  // =========================================================================
  const CLOCKWORK_PADS = [
    // Opening ($100 total)
    { id: 'spring_hopper', label: 'Mainspring Hopper', kind: 'dropper', cost: 25, requires: [],
      effect: { rate: 1 }, pos: [-7.5, 3.2],
      desc: 'Dispenses stamped brass gears onto the track',
      build: { at: [-7.2, 0.0], kind: 'dropper', prop: 'kHopper', color: '#d97706' } },
    { id: 'gear_belt', label: 'Cogwheel Track', kind: 'belt', cost: 35, requires: ['spring_hopper'],
      effect: { belt: 1 }, pos: [-1.5, 3.2],
      desc: 'Drives precision clockwork across the spire',
      build: { at: [0.0, 0.0], kind: 'belt', len: 15.2 } },
    { id: 'chronometer_bin', label: 'Chronometer Vault', kind: 'collector', cost: 40, requires: ['gear_belt'],
      effect: { collect: 1 }, pos: [5.0, 3.2],
      desc: 'Assembles & sells fine brass timepieces',
      build: { at: [7.6, 0.0], kind: 'collector', prop: 'kMachineF', color: '#f59e0b' } },

    // THE CHOICE (group: 'opening')
    { id: 'escapement_feed', label: 'Escapement Feeder', kind: 'dropper', cost: 120, requires: ['chronometer_bin'],
      group: 'opening', effect: { rate: 1.25 }, pos: [-4.5, 3.2],
      desc: 'Ticks out rapid twin cog streams (+1.25 cogs/s)',
      build: { at: [-4.4, 0.0], kind: 'dropper', prop: 'kCog', color: '#fbbf24' } },
    { id: 'tourbillon_press', label: 'Tourbillon Press', kind: 'furnace', cost: 170, requires: ['chronometer_bin'],
      group: 'opening', effect: { valueMult: 1.85 }, pos: [1.5, 3.2],
      desc: 'Crafts masterwork golden movements (x1.85 value)',
      build: { at: [0.2, 0.0], kind: 'furnace', prop: 'kMachineW', color: '#b45309' } },

    // Mid-floor production & upgraders
    { id: 'pendulum_dropper', label: 'Pendulum Dispenser', kind: 'dropper', cost: 280, requires: ['escapement_feed'],
      effect: { rate: 1.2 }, pos: [-7.6, -3.4],
      desc: 'Swings precision brass springs onto the line (+1.2/s)',
      build: { at: [-1.8, 0.0], kind: 'dropper', prop: 'kSilo', color: '#f59e0b' } },
    { id: 'brass_polisher', label: 'Filigree Polisher', kind: 'upgrader', cost: 405, requires: ['tourbillon_press'],
      effect: { valueMult: 1.45 }, pos: [8.0, 3.2],
      desc: 'Engraves ornate watchmaker filigree (x1.45 value)',
      build: { at: [2.6, 0.0], kind: 'upgrader', prop: 'kMachine', color: '#fde047' } },
    { id: 'mainspring_drive', label: 'Flywheel Overdrive', kind: 'belt', cost: 495, requires: ['pendulum_dropper'],
      effect: { rate: 0.75 }, pos: [-1.6, -3.4],
      desc: 'Spins brass flywheels at high torque (+0.75/s)',
      build: { at: [0.0, 0.0], kind: 'turboBelt', prop: 'kCog' } },
    { id: 'jewel_setter', label: 'Ruby Jewel Setter', kind: 'upgrader', cost: 640, requires: ['brass_polisher'],
      effect: { valueMult: 1.4 }, pos: [-4.6, -3.4],
      desc: 'Mounts frictionless ruby bearings (x1.4 value)',
      build: { at: [4.4, 0.0], kind: 'upgrader', prop: 'kMachineF', color: '#f43f5e' } },
    { id: 'automaton_chute', label: 'Automaton Chute', kind: 'dropper', cost: 800, requires: ['mainspring_drive'],
      effect: { rate: 1.55 }, pos: [4.8, -3.4],
      desc: 'Drops intricate clockwork cores (+1.55/s)',
      build: { at: [-5.8, -1.55], kind: 'dropperSide', prop: 'kHopper', color: '#ca8a04' } },
    { id: 'balance_wheel', label: 'Balance Wheel Arch', kind: 'upgrader', cost: 960, requires: ['jewel_setter'],
      effect: { valueMult: 1.4 }, pos: [1.6, -3.4],
      desc: 'Calibrates atomic-grade tick accuracy (x1.4 value)',
      build: { at: [5.9, 0.0], kind: 'upgrader', prop: 'kTank', color: '#38bdf8' } },
    { id: 'grand_hopper', label: 'Belfry Gear Silo', kind: 'dropper', cost: 1660, requires: ['automaton_chute'],
      effect: { rate: 2.1 }, pos: [-5.8, -6.4],
      desc: 'Towering cathedral clockwork hopper (+2.1/s)',
      build: { at: [-3.2, -1.55], kind: 'dropperSide', prop: 'kSilo', color: '#eab308' } },
    { id: 'chrono_resonator', label: 'Chrono Synchronizer', kind: 'upgrader', cost: 2520, requires: ['balance_wheel', 'grand_hopper'],
      effect: { valueMult: 1.45 }, pos: [5.8, -6.4],
      desc: 'Harmonizes every gear in the spire (x1.45 value)',
      build: { at: [1.4, -1.55], kind: 'upgraderSide', prop: 'generator', color: '#fbbf24' } },

    // Decor (8 pads)
    { id: 'brass_bulkheads', label: 'Brass Bulkheads', kind: 'decor', cost: 195, requires: ['tourbillon_press'],
      effect: { decorMult: 0.08 }, pos: [-9.8, 1.4],
      desc: 'Riveted bronze clocktower paneling (+8% floor value · wakes up room)',
      build: { at: [-11.4, 0.0], kind: 'wallsN' } },
    { id: 'cog_framing', label: 'Watchtower Arches', kind: 'decor', cost: 240, requires: ['brass_bulkheads'],
      effect: { decorMult: 0.08 }, pos: [9.8, 1.4],
      desc: 'Gilded brass side ribs (+8% floor value · wakes up room)',
      build: { at: [11.4, 0.0], kind: 'wallsSide' } },
    { id: 'gaslight_lamps', label: 'Amber Gaslights', kind: 'decor', cost: 280, requires: ['brass_bulkheads'],
      effect: { decorMult: 0.09 }, pos: [-9.4, 5.8],
      desc: 'Warm golden workshop lanterns (+9% floor value · wakes up room)',
      build: { at: [0.0, 0.0], kind: 'lights' } },
    { id: 'gear_lanes', label: 'Brass Inlay Lanes', kind: 'decor', cost: 320, requires: ['chronometer_bin'],
      effect: { decorMult: 0.07, speedMult: 0.08 }, pos: [3.2, 6.2],
      desc: 'Precision gilded floor tracks (+7% value & +8% belt speed)',
      build: { at: [0.0, 0.0], kind: 'markings' } },
    { id: 'bellows_stacks', label: 'Steam Bellows', kind: 'decor', cost: 375, requires: ['tourbillon_press'],
      effect: { decorMult: 0.09, speedMult: 0.06 }, pos: [-6.0, 6.2],
      desc: 'Spinning brass turbine vents (+9% value & +6% belt speed)',
      build: { at: [-9.2, -8.5], kind: 'exhaust' } },
    { id: 'copper_tubes', label: 'Pneumatic Tubes', kind: 'decor', cost: 455, requires: ['bellows_stacks'],
      effect: { decorMult: 0.08, speedMult: 0.06 }, pos: [-2.8, 6.2],
      desc: 'Overhead copper steam conduits (+8% value & +6% belt speed)',
      build: { at: [0.0, -4.5], kind: 'pipes' } },
    { id: 'horology_desk', label: 'Horology Console', kind: 'decor', cost: 710, requires: ['brass_polisher'],
      effect: { decorMult: 0.09, robotSynergy: 0.14 }, pos: [9.4, 5.8],
      desc: 'Master clockmaker tuning bench (+9% value & +14% Robot synergy)',
      build: { at: [-9.2, 6.8], kind: 'controlDesk', prop: 'kScreen' } },
    { id: 'chronometer_racks', label: 'Timepiece Vaults', kind: 'decor', cost: 910, requires: ['jewel_setter'],
      effect: { decorMult: 0.10, robotSynergy: 0.14 }, pos: [9.4, -6.4],
      desc: 'Cased golden chronometers (+10% value & +14% Robot synergy)',
      build: { at: [9.6, -2.0], kind: 'ingotRacks', prop: 'kBox' } },

    // Set piece
    { id: 'grand_orrery', label: 'Grand Orrery', kind: 'setpiece', cost: 5400,
      requires: ['chrono_resonator', 'bellows_stacks', 'chronometer_racks'],
      effect: { setpieceMult: 2.0 }, pos: [0.0, -6.4],
      desc: 'Meshes giant brass gears & orbiting planets (x2 floor output)',
      build: { at: [0.0, -9.2], kind: 'grandOrrery' } },
  ];

  // =========================================================================
  // THEME 10: 🌐 CYBER VAULT (22 pads)
  // Choice: parallel thread spawners vs cipher compiler value
  // Set piece: Mainframe Core
  // =========================================================================
  const CYBER_PADS = [
    // Opening ($100 total)
    { id: 'packet_emitter', label: 'Packet Emitter', kind: 'dropper', cost: 25, requires: [],
      effect: { rate: 1 }, pos: [-7.5, 3.2],
      desc: 'Streams raw encrypted data cubes onto the bus',
      build: { at: [-7.2, 0.0], kind: 'dropper', prop: 'kScreen', color: '#06b6d4' } },
    { id: 'fiber_bus', label: 'Fiber-Optic Bus', kind: 'belt', cost: 35, requires: ['packet_emitter'],
      effect: { belt: 1 }, pos: [-1.5, 3.2],
      desc: 'Routes glowing packets across the cyber vault',
      build: { at: [0.0, 0.0], kind: 'belt', len: 15.2 } },
    { id: 'data_sink', label: 'Vault Uplink', kind: 'collector', cost: 40, requires: ['fiber_bus'],
      effect: { collect: 1 }, pos: [5.0, 3.2],
      desc: 'Decrypts & monetizes every incoming data block',
      build: { at: [7.6, 0.0], kind: 'collector', prop: 'kMachineF', color: '#22d3ee' } },

    // THE CHOICE (group: 'opening')
    { id: 'thread_spawner', label: 'Thread Spawner', kind: 'dropper', cost: 120, requires: ['data_sink'],
      group: 'opening', effect: { rate: 1.25 }, pos: [-4.5, 3.2],
      desc: 'Spawns parallel packet threads (+1.25 packets/s)',
      build: { at: [-4.4, 0.0], kind: 'dropper', prop: 'kMachine', color: '#38bdf8' } },
    { id: 'cipher_compiler', label: 'Cipher Compiler', kind: 'furnace', cost: 170, requires: ['data_sink'],
      group: 'opening', effect: { valueMult: 1.85 }, pos: [1.5, 3.2],
      desc: 'Compiles premium encrypted blocks (x1.85 value)',
      build: { at: [0.2, 0.0], kind: 'furnace', prop: 'kMachineW', color: '#0891b2' } },

    // Mid-floor production & upgraders
    { id: 'node_injector', label: 'Edge Node Feed', kind: 'dropper', cost: 285, requires: ['thread_spawner'],
      effect: { rate: 1.2 }, pos: [-7.6, -3.4],
      desc: 'Streams high-bandwidth edge nodes (+1.2/s)',
      build: { at: [-1.8, 0.0], kind: 'dropper', prop: 'kSilo', color: '#06b6d4' } },
    { id: 'hash_accelerator', label: 'Hash Accelerator', kind: 'upgrader', cost: 410, requires: ['cipher_compiler'],
      effect: { valueMult: 1.45 }, pos: [8.0, 3.2],
      desc: 'Boosts cryptographic block value (x1.45 value)',
      build: { at: [2.6, 0.0], kind: 'upgrader', prop: 'kMachine', color: '#a855f7' } },
    { id: 'overclock_bus', label: 'Optical Overclock', kind: 'belt', cost: 500, requires: ['node_injector'],
      effect: { rate: 0.75 }, pos: [-1.6, -3.4],
      desc: 'Pushes fiber bus to terabit speed (+0.75/s)',
      build: { at: [0.0, 0.0], kind: 'turboBelt', prop: 'kCog' } },
    { id: 'neural_router', label: 'Neural Router Arch', kind: 'upgrader', cost: 650, requires: ['hash_accelerator'],
      effect: { valueMult: 1.4 }, pos: [-4.6, -3.4],
      desc: 'Optimizes packet routing weights (x1.4 value)',
      build: { at: [4.4, 0.0], kind: 'upgrader', prop: 'kMachineF', color: '#22d3ee' } },
    { id: 'shard_cluster', label: 'Data Shard Cluster', kind: 'dropper', cost: 810, requires: ['overclock_bus'],
      effect: { rate: 1.55 }, pos: [4.8, -3.4],
      desc: 'Generates sharded ledger blocks (+1.55/s)',
      build: { at: [-5.8, -1.55], kind: 'dropperSide', prop: 'kHopper', color: '#10b981' } },
    { id: 'crypto_vault_gate', label: 'Zero-Knowledge Gate', kind: 'upgrader', cost: 980, requires: ['neural_router'],
      effect: { valueMult: 1.4 }, pos: [1.6, -3.4],
      desc: 'Seals blocks with pristine proofs (x1.4 value)',
      build: { at: [5.9, 0.0], kind: 'upgrader', prop: 'kTank', color: '#ec4899' } },
    { id: 'quantum_cache', label: 'Quantum Cache Silo', kind: 'dropper', cost: 1690, requires: ['shard_cluster'],
      effect: { rate: 2.1 }, pos: [-5.8, -6.4],
      desc: 'Floods the bus with hyper-dense shards (+2.1/s)',
      build: { at: [-3.2, -1.55], kind: 'dropperSide', prop: 'kSilo', color: '#38bdf8' } },
    { id: 'hyper_compiler', label: 'Hyper-Net Compiler', kind: 'upgrader', cost: 2580, requires: ['crypto_vault_gate', 'quantum_cache'],
      effect: { valueMult: 1.45 }, pos: [5.8, -6.4],
      desc: 'Overclocks the entire cyber vault (x1.45 value)',
      build: { at: [1.4, -1.55], kind: 'upgraderSide', prop: 'generator', color: '#22d3ee' } },

    // Decor (8 pads)
    { id: 'server_walls', label: 'Server Rack Walls', kind: 'decor', cost: 195, requires: ['cipher_compiler'],
      effect: { decorMult: 0.08 }, pos: [-9.8, 1.4],
      desc: 'LED-lit server rack bulkheads (+8% floor value · wakes up room)',
      build: { at: [-11.4, 0.0], kind: 'wallsN' } },
    { id: 'fiber_ribs', label: 'Holo Wall Rails', kind: 'decor', cost: 240, requires: ['server_walls'],
      effect: { decorMult: 0.08 }, pos: [9.8, 1.4],
      desc: 'Cyan fiber-optic framing (+8% floor value · wakes up room)',
      build: { at: [11.4, 0.0], kind: 'wallsSide' } },
    { id: 'holo_ceiling', label: 'Matrix Grid Lamps', kind: 'decor', cost: 280, requires: ['server_walls'],
      effect: { decorMult: 0.09 }, pos: [-9.4, 5.8],
      desc: 'Crisp cybernetic ceiling arrays (+9% floor value · wakes up room)',
      build: { at: [0.0, 0.0], kind: 'lights' } },
    { id: 'circuit_lanes', label: 'Circuit Trace Lanes', kind: 'decor', cost: 320, requires: ['data_sink'],
      effect: { decorMult: 0.07, speedMult: 0.08 }, pos: [3.2, 6.2],
      desc: 'Glowing PCB floor traces (+7% value & +8% belt speed)',
      build: { at: [0.0, 0.0], kind: 'markings' } },
    { id: 'liquid_coolers', label: 'Cryo Blade Coolers', kind: 'decor', cost: 375, requires: ['cipher_compiler'],
      effect: { decorMult: 0.09, speedMult: 0.06 }, pos: [-6.0, 6.2],
      desc: 'Spinning server cooling towers (+9% value & +6% belt speed)',
      build: { at: [-9.2, -8.5], kind: 'exhaust' } },
    { id: 'optic_trunks', label: 'Fiber Optic Trunks', kind: 'decor', cost: 455, requires: ['liquid_coolers'],
      effect: { decorMult: 0.08, speedMult: 0.06 }, pos: [-2.8, 6.2],
      desc: 'Overhead high-speed data trunks (+8% value & +6% belt speed)',
      build: { at: [0.0, -4.5], kind: 'pipes' } },
    { id: 'sysadmin_desk', label: 'Mainframe Console', kind: 'decor', cost: 720, requires: ['hash_accelerator'],
      effect: { decorMult: 0.09, robotSynergy: 0.14 }, pos: [9.4, 5.8],
      desc: 'Holographic command desk (+9% value & +14% Robot synergy)',
      build: { at: [-9.2, 6.8], kind: 'controlDesk', prop: 'kScreen' } },
    { id: 'drive_racks', label: 'Cold-Storage Arrays', kind: 'decor', cost: 920, requires: ['neural_router'],
      effect: { decorMult: 0.10, robotSynergy: 0.14 }, pos: [9.4, -6.4],
      desc: 'Encrypted vault blade arrays (+10% value & +14% Robot synergy)',
      build: { at: [9.6, -2.0], kind: 'ingotRacks', prop: 'kBox' } },

    // Set piece
    { id: 'mainframe_core', label: 'Mainframe Core', kind: 'setpiece', cost: 5600,
      requires: ['hyper_compiler', 'liquid_coolers', 'drive_racks'],
      effect: { setpieceMult: 2.0 }, pos: [0.0, -6.4],
      desc: 'Activates holographic cube matrix & data streams (x2 output)',
      build: { at: [0.0, -9.2], kind: 'mainframeCore' } },
  ];

  // Ordered cycle of the 10 distinct floor themes (Floor 11 / floorIdx = 10 enters Tier 2!)
  const THEME_ORDER = [
    'foundry', 'crystal', 'arcade', 'garden', 'ice',
    'quantum', 'magma', 'biolume', 'clockwork', 'cyber',
  ];

  const TIER_STYLES = [
    { name: 'Tier 1', trim: null, bonus: 1.00 },
    { name: 'Tier 2 · Gold', trim: '#fbbf24', bonus: 1.15 },
    { name: 'Tier 3 · Prismatic', trim: '#c084fc', bonus: 1.30 },
    { name: 'Tier 4 · Solar', trim: '#fb7185', bonus: 1.50 },
    { name: 'Tier 5 · Cosmic', trim: '#22d3ee', bonus: 1.75 },
  ];

  const THEMES = {
    foundry: {
      id: 'foundry',
      name: 'The Foundry',
      icon: '🏭',
      accent: '#f97316',
      startCash: START_CASH,
      baseOre: BASE_ORE,
      room: ROOM,
      pads: FOUNDRY_PADS,
      palette: {
        floor: '#334155', wall: '#1e293b', ceil: '#0f172a',
        rail: '#f59e0b', stripe: '#f97316', sideRail: '#fb923c', lamp: '#fed7aa',
        pipe: '#b45309', marking: '#eab308',
        lightBase: '#cbd5e1', lightWarm: '#fdba74', furnaceGlow: '#ff6a00',
        oreRaw: '#64748b', oreStage1: '#ff7a00', oreStage2: '#38bdf8', oreShape: 'rock',
        hudBorder: 'rgba(249,115,22,.50)',
        setpieceToast: '🔥 MOLTEN CASTING BAY ONLINE! First pour started — Elevator is now lit!',
      },
    },
    crystal: {
      id: 'crystal',
      name: 'Crystal Lab',
      icon: '💎',
      accent: '#a855f7',
      startCash: START_CASH,
      baseOre: BASE_ORE,
      room: ROOM,
      pads: CRYSTAL_PADS,
      palette: {
        floor: '#2e1f47', wall: '#1a1230', ceil: '#0f0a1f',
        rail: '#c084fc', stripe: '#a855f7', sideRail: '#38bdf8', lamp: '#e9d5ff',
        pipe: '#7c3aed', marking: '#c084fc',
        lightBase: '#d8b4fe', lightWarm: '#c084fc', furnaceGlow: '#c026d3',
        oreRaw: '#a78bfa', oreStage1: '#e879f9', oreStage2: '#22d3ee', oreShape: 'crystal',
        hudBorder: 'rgba(168,85,247,.55)',
        setpieceToast: '💎 PRISMATIC RESONATOR ONLINE! Harmonic spire pulsing — Elevator is now lit!',
      },
    },
    arcade: {
      id: 'arcade',
      name: 'Neon Arcade',
      icon: '🕹️',
      accent: '#ec4899',
      startCash: START_CASH,
      baseOre: BASE_ORE,
      room: ROOM,
      pads: ARCADE_PADS,
      palette: {
        floor: '#171c36', wall: '#0f1228', ceil: '#070917',
        rail: '#ec4899', stripe: '#f43f5e', sideRail: '#22d3ee', lamp: '#fbcfe8',
        pipe: '#06b6d4', marking: '#ec4899',
        lightBase: '#93c5fd', lightWarm: '#f472b6', furnaceGlow: '#ec4899',
        oreRaw: '#f472b6', oreStage1: '#facc15', oreStage2: '#22d3ee', oreShape: 'token',
        hudBorder: 'rgba(236,72,153,.55)',
        setpieceToast: '🕹️ HOLO-STAGE EQUALIZER ONLINE! Beat dropped — Elevator is now lit!',
      },
    },
    garden: {
      id: 'garden',
      name: 'Sky Garden',
      icon: '🌿',
      accent: '#22c55e',
      startCash: START_CASH,
      baseOre: BASE_ORE,
      room: ROOM,
      pads: GARDEN_PADS,
      palette: {
        floor: '#334a3c', wall: '#1f3328', ceil: '#163547',
        rail: '#84cc16', stripe: '#22c55e', sideRail: '#a3e635', lamp: '#fef08a',
        pipe: '#ca8a04', marking: '#84cc16',
        lightBase: '#dcfce7', lightWarm: '#fef08a', furnaceGlow: '#84cc16',
        oreRaw: '#4ade80', oreStage1: '#facc15', oreStage2: '#34d399', oreShape: 'bloom',
        hudBorder: 'rgba(34,197,94,.55)',
        setpieceToast: '🌿 FLOATING GLASS CONSERVATORY ONLINE! Sunlit canopy blooming — Elevator is now lit!',
      },
    },
    ice: {
      id: 'ice',
      name: 'Ice Vault',
      icon: '❄️',
      accent: '#38bdf8',
      startCash: START_CASH,
      baseOre: BASE_ORE,
      room: ROOM,
      pads: ICE_PADS,
      palette: {
        floor: '#1e3a52', wall: '#10253a', ceil: '#081829',
        rail: '#38bdf8', stripe: '#0ea5e9', sideRail: '#2dd4bf', lamp: '#e0f2fe',
        pipe: '#0284c7', marking: '#67e8f9',
        lightBase: '#bae6fd', lightWarm: '#67e8f9', furnaceGlow: '#06b6d4',
        oreRaw: '#bae6fd', oreStage1: '#38bdf8', oreStage2: '#2dd4bf', oreShape: 'ice',
        hudBorder: 'rgba(56,189,248,.55)',
        setpieceToast: '❄️ AURORA CRYO-CORE ONLINE! Northern lights ignited — Elevator is now lit!',
      },
    },
    quantum: {
      id: 'quantum',
      name: 'Quantum Reactor',
      icon: '⚡',
      accent: '#facc15',
      startCash: START_CASH,
      baseOre: BASE_ORE,
      room: ROOM,
      pads: QUANTUM_PADS,
      palette: {
        floor: '#1e1b2e', wall: '#110f20', ceil: '#080712',
        rail: '#facc15', stripe: '#eab308', sideRail: '#38bdf8', lamp: '#fef9c3',
        pipe: '#d97706', marking: '#facc15',
        lightBase: '#fde68a', lightWarm: '#fbbf24', furnaceGlow: '#f59e0b',
        oreRaw: '#fde047', oreStage1: '#f59e0b', oreStage2: '#38bdf8', oreShape: 'orb',
        hudBorder: 'rgba(250,204,21,.55)',
        setpieceToast: '⚡ SINGULARITY CONTAINMENT RING ONLINE! Core stabilized — Elevator is now lit!',
      },
    },
    magma: {
      id: 'magma',
      name: 'Magma Forge',
      icon: '🌋',
      accent: '#ef4444',
      startCash: START_CASH,
      baseOre: BASE_ORE,
      room: ROOM,
      pads: MAGMA_PADS,
      palette: {
        floor: '#2b1816', wall: '#1a0e0d', ceil: '#0e0706',
        rail: '#f97316', stripe: '#ef4444', sideRail: '#fb923c', lamp: '#fecaca',
        pipe: '#b91c1c', marking: '#f97316',
        lightBase: '#fca5a5', lightWarm: '#fb923c', furnaceGlow: '#dc2626',
        oreRaw: '#7f1d1d', oreStage1: '#f97316', oreStage2: '#facc15', oreShape: 'lava',
        hudBorder: 'rgba(239,68,68,.55)',
        setpieceToast: '🌋 VOLCANIC CONDUIT ONLINE! Magma pillar ignited — Elevator is now lit!',
      },
    },
    biolume: {
      id: 'biolume',
      name: 'Biolume Grotto',
      icon: '🍄',
      accent: '#14b8a6',
      startCash: START_CASH,
      baseOre: BASE_ORE,
      room: ROOM,
      pads: BIOLUME_PADS,
      palette: {
        floor: '#132a2c', wall: '#0a1b1e', ceil: '#061114',
        rail: '#2dd4bf', stripe: '#14b8a6', sideRail: '#a855f7', lamp: '#ccfbf1',
        pipe: '#0d9488', marking: '#2dd4bf',
        lightBase: '#99f6e4', lightWarm: '#5eead4', furnaceGlow: '#14b8a6',
        oreRaw: '#2dd4bf', oreStage1: '#a855f7', oreStage2: '#34d399', oreShape: 'spore',
        hudBorder: 'rgba(20,184,166,.55)',
        setpieceToast: '🍄 BIOLUME CANOPY ONLINE! Giant glowing mushroom tree blooming — Elevator is now lit!',
      },
    },
    clockwork: {
      id: 'clockwork',
      name: 'Clockwork Spire',
      icon: '⚙️',
      accent: '#d97706',
      startCash: START_CASH,
      baseOre: BASE_ORE,
      room: ROOM,
      pads: CLOCKWORK_PADS,
      palette: {
        floor: '#2c2216', wall: '#1b140c', ceil: '#100c07',
        rail: '#f59e0b', stripe: '#d97706', sideRail: '#fbbf24', lamp: '#fef3c7',
        pipe: '#b45309', marking: '#f59e0b',
        lightBase: '#fde68a', lightWarm: '#fbbf24', furnaceGlow: '#d97706',
        oreRaw: '#b45309', oreStage1: '#fbbf24', oreStage2: '#38bdf8', oreShape: 'gear',
        hudBorder: 'rgba(217,119,6,.55)',
        setpieceToast: '⚙️ GRAND ORRERY ONLINE! Brass planets in motion — Elevator is now lit!',
      },
    },
    cyber: {
      id: 'cyber',
      name: 'Cyber Vault',
      icon: '🌐',
      accent: '#06b6d4',
      startCash: START_CASH,
      baseOre: BASE_ORE,
      room: ROOM,
      pads: CYBER_PADS,
      palette: {
        floor: '#0e1b29', wall: '#07101c', ceil: '#030810',
        rail: '#06b6d4', stripe: '#22d3ee', sideRail: '#a855f7', lamp: '#cffafe',
        pipe: '#0891b2', marking: '#22d3ee',
        lightBase: '#a5f3fc', lightWarm: '#38bdf8', furnaceGlow: '#06b6d4',
        oreRaw: '#06b6d4', oreStage1: '#a855f7', oreStage2: '#4ade80', oreShape: 'cube',
        hudBorder: 'rgba(6,182,212,.55)',
        setpieceToast: '🌐 MAINFRAME CORE ONLINE! Holographic matrix streaming — Elevator is now lit!',
      },
    },
  };

  // =========================================================================
  // B3: Floor Traits (fixed F2–F10, deterministically re-rolled per Prestige F11+)
  // =========================================================================
  const FLOOR_TRAITS = {
    rich_vein: {
      id: 'rich_vein',
      name: 'Rich Vein',
      icon: '💎',
      color: '#facc15',
      short: '×1.30 Val',
      desc: '×1.30 ore value on this floor',
      effect: { valueMult: 1.30 },
    },
    magnetic: {
      id: 'magnetic',
      name: 'Magnetic Rails',
      icon: '🧲',
      color: '#38bdf8',
      short: '+25% Spd',
      desc: '+25% belt speed on this floor',
      effect: { speedBonus: 0.25 },
    },
    lucky_seam: {
      id: 'lucky_seam',
      name: 'Lucky Seam',
      icon: '🍀',
      color: '#4ade80',
      short: '+12% Mut',
      desc: '+12% mutation luck on this floor',
      effect: { mutLuck: 0.12 },
    },
    overcharged: {
      id: 'overcharged',
      name: 'Overcharged',
      icon: '⚡',
      color: '#f97316',
      short: '×1.40 Val · +15% Cost',
      desc: '×1.40 ore value & +15% pad cost on this floor',
      effect: { valueMult: 1.40, costMult: 1.15 },
    },
    echo: {
      id: 'echo',
      name: 'Echo Chamber',
      icon: '🔊',
      color: '#c084fc',
      short: '+20% Bot Syn',
      desc: '+20% robot synergy on this floor',
      effect: { robotSynergy: 0.20 },
    },
  };
  const FLOOR_TRAIT_ORDER = ['rich_vein', 'magnetic', 'lucky_seam', 'overcharged', 'echo'];
  const FIXED_FLOOR_TRAITS = [
    null,          // Floor 1 (idx 0): no trait
    'rich_vein',   // Floor 2 (idx 1)
    'magnetic',    // Floor 3 (idx 2)
    'lucky_seam',  // Floor 4 (idx 3)
    'overcharged', // Floor 5 (idx 4)
    'echo',        // Floor 6 (idx 5)
    'rich_vein',   // Floor 7 (idx 6)
    'magnetic',    // Floor 8 (idx 7)
    'lucky_seam',  // Floor 9 (idx 8)
    'overcharged', // Floor 10 (idx 9)
  ];

  function resolveTrait(trait) {
    if (!trait) return null;
    if (typeof trait === 'string') return FLOOR_TRAITS[trait] || null;
    if (typeof trait === 'object' && trait.id && FLOOR_TRAITS[trait.id]) return FLOOR_TRAITS[trait.id];
    return typeof trait === 'object' && trait.effect ? trait : null;
  }

  function floorTrait(floorIdx, prestigeSeed = 0) {
    const fi = Math.max(0, Math.floor(Number(floorIdx) || 0));
    if (fi === 0) return null;
    if (fi <= 9) return FLOOR_TRAITS[FIXED_FLOOR_TRAITS[fi]] || null;
    const seed = Math.max(0, Math.floor(Number(prestigeSeed) || 0));
    let h = ((fi + 1) * 2654435761) ^ ((seed + 1) * 2246822519);
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489917);
    h = (h ^ (h >>> 16)) >>> 0;
    return FLOOR_TRAITS[FLOOR_TRAIT_ORDER[h % FLOOR_TRAIT_ORDER.length]];
  }

  // =========================================================================
  // B5: Theme Pair Synergies (Option B: 5 complementary pairs, +15% each)
  // =========================================================================
  const SYNERGY_PAIRS = [
    { id: 'thermal_chain',  themes: ['foundry', 'magma'],    icon: '🔥', name: 'Thermal Chain',  bonus: 0.15, color: '#f97316' },
    { id: 'resonance',      themes: ['crystal', 'quantum'],  icon: '🔮', name: 'Resonance',      bonus: 0.15, color: '#c084fc' },
    { id: 'living_canopy',  themes: ['garden', 'biolume'],   icon: '🌿', name: 'Living Canopy',  bonus: 0.15, color: '#4ade80' },
    { id: 'cryo_compute',   themes: ['ice', 'cyber'],        icon: '❄️', name: 'Cryo-Compute',   bonus: 0.15, color: '#38bdf8' },
    { id: 'precision_sync', themes: ['arcade', 'clockwork'], icon: '⚙️', name: 'Precision Sync', bonus: 0.15, color: '#facc15' },
  ];

  function activeSynergies(pr) {
    const completedThemes = new Set();
    if (pr && pr.floors && typeof pr.floors === 'object') {
      const keys = Object.keys(pr.floors);
      for (let i = 0; i < keys.length; i++) {
        const fi = Number(keys[i]);
        if (!Number.isInteger(fi) || fi < 0) continue;
        const fl = pr.floors[keys[i]];
        if (!fl || !Array.isArray(fl.owned) || !fl.owned.length) continue;
        const themeId = THEME_ORDER[fi % THEME_ORDER.length];
        if (fl.owned.includes(setpieceId(themeId))) completedThemes.add(themeId);
      }
    }
    const pairs = [];
    let bonusSum = 0;
    for (let i = 0; i < SYNERGY_PAIRS.length; i++) {
      const pair = SYNERGY_PAIRS[i];
      if (completedThemes.has(pair.themes[0]) && completedThemes.has(pair.themes[1])) {
        pairs.push(pair);
        bonusSum += pair.bonus;
      }
    }
    const mult = Math.round((1 + bonusSum) * 10000) / 10000;
    return { pairs, mult, completedThemes: [...completedThemes] };
  }

  // Floor metadata: cycles through the 10 themes and escalates into Tier 2+ on Floor 11 (index 10+).
  // U11-3 / B1 polynomial payback dilation curve (F10 ~ 25m, F50 ~ 4.4h); supports +50 floors / prestige seamlessly.
  function floorMeta(floorIdx) {
    const floor = Math.max(0, Math.floor(Number(floorIdx) || 0));
    const themeId = THEME_ORDER[floor % THEME_ORDER.length];
    const tier = Math.floor(floor / THEME_ORDER.length) + 1;
    const th = THEMES[themeId] || THEMES.foundry;
    const tierStyle = TIER_STYLES[Math.min(tier - 1, TIER_STYLES.length - 1)];
    // FUN-C 2026-12-22: retuned so an active player using Floor Focus hits the approved targets (F6 ~11 min, F50 ~4.3 h;
    // the old curve gave F2-F4 with zero waiting and ~2 h to F50 once Focus exists). Sim: scripts/sim-pads-focus.js.
    // FUN-H: 50/10/0.30 -> 58/10.5/0.32 (+14% on Floor 2, +7% high up) pays for the ways (WAYS, ~x1.07 on average), so the pace stays the same.
    const costScale = floor === 0 ? 1 : Math.round(Math.pow(2.884, floor) * (58 + 10.5 * floor + 0.32 * floor * floor) * 100) / 100;
    const incomeScale = floor === 0 ? 1 : Math.round(Math.pow(2.8, floor) * tierStyle.bonus * 100) / 100;
    const tint = tierStyle.trim || th.accent;
    const label = tier > 1
      ? `Floor ${floor + 1} · ${th.name} (Tier ${tier})`
      : `Floor ${floor + 1} · ${th.name}`;
    return { floor, themeId, tier, costScale, incomeScale, tint, label };
  }

  // =========================================================================
  // FUN-C Floor Focus (2026-12-22 @fun-c): one real decision on every floor.
  // After a floor's first sale you choose how it runs. The best pick depends on where you are:
  // Overdrive only pays while you stand on that floor, Steady pays always, Supply Chain feeds the floor above.
  // pr._here (floor you stand on, set by the server, never saved) drives Overdrive.
  // =========================================================================
  const FOCUS = {
    steady:    { id: 'steady', icon: '⚙️', name: 'Steady Line', short: '×1.4 always', self: 1.4,
      desc: '×1.4 on this floor, online or offline. Best for a floor you leave running.' },
    overdrive: { id: 'overdrive', icon: '🔥', name: 'Overdrive', short: '×2.5 while you are here', here: 2.5,
      desc: '×2.5 while you stand on this floor, ×1 when you are elsewhere or offline.' },
    chain:     { id: 'chain', icon: '🔗', name: 'Supply Chain', short: 'Floor above +35%', up: 0.35,
      desc: 'This floor ×1, but the floor above earns +35%. Chains stack up the tower.' },
  };
  const FOCUS_ORDER = ['steady', 'overdrive', 'chain'];
  const REFOCUS_SECONDS = 60;   // changing a focus costs 60 s of tower income (the first pick is free)

  function focusOf(pr, fi) {
    const fl = pr && pr.floors && pr.floors[fi];
    const id = fl && fl.focus;
    return FOCUS[id] ? id : null;
  }

  function focusMult(pr, fi) {
    const id = focusOf(pr, fi);
    let m = 1;
    if (id === 'steady') m = FOCUS.steady.self;
    else if (id === 'overdrive' && pr && pr._here === fi) m = FOCUS.overdrive.here;
    if (fi > 0 && focusOf(pr, fi - 1) === 'chain') m *= 1 + FOCUS.chain.up;
    return m * wayMult(pr, fi);   // FUN-H: the theme's own decision
  }

  // =========================================================================
  // FUN-H Ways (2026-12-22 @fun-h): every theme asks its own question. Option 'a' goes with the theme's first CHOICE pad
  // (the extra dropper), 'b' with the second (the furnace); the first one you walk onto sets fl.way, switching later costs
  // REFOCUS_SECONDS like a focus. A floor without a way (every floor from before this) stays exactly x1.
  // One rule for all ten: floor x (base + per * min(max, count of `by`)); `adj` also gives +adj to both neighbour floors.
  // `by` counts live in WAY_COUNT. `look` drives the belt in public/pads.js: size, rate, speed of the items plus
  // burst (come in groups), lanes, grow (swell along the belt), bob, tick (stop-and-go), vary (mixed sizes), spin.
  // =========================================================================
  const WAYS = {
    foundry: { ask: 'What feeds the fire?',
      a: { icon: '⛏️', name: 'Pour More', short: 'Best while few machines stand', by: 'droppers', base: 1.06, per: 0.012, max: 5,
        desc: '+1.2% per dropper here. Strong from the first minute.', look: { size: 0.72, rate: 1.7, speed: 1.15 } },
      b: { icon: '🔥', name: 'Pour Purer', short: '+3% per furnace & upgrader', by: 'upgraders', base: 0.98, per: 0.03, max: 6,
        desc: 'Weak at first, best once the machines on the line are built.', look: { size: 1.35, rate: 0.6, speed: 0.8, spin: 1 } } },
    crystal: { ask: 'Small crystals or one big harvest?',
      a: { icon: '✨', name: 'Small Crystals', short: '×1.14 while you are here', by: 'here', base: 0.98, per: 0.16, max: 1,
        desc: 'Many quick shards that need someone to pick them.', look: { size: 0.5, rate: 2.2, speed: 1.3, spin: 3 } },
      b: { icon: '💎', name: 'Big Harvest', short: '×1.14 while you are away', by: 'away', base: 0.98, per: 0.16, max: 1,
        desc: 'Giant crystals grow best undisturbed, also while you are offline.', look: { size: 2.1, rate: 0.28, speed: 0.55, grow: 1, spin: 0.6 } } },
    arcade: { ask: 'Second bank now, or finish the set?',
      a: { icon: '🕹️', name: 'Open Bank B', short: '×1.14 until the line is full', by: 'lineDone', base: 1.14, per: -0.10, max: 1,
        desc: 'Two banks earn early. Only ×1.04 once every line pad is built.', look: { size: 0.75, rate: 1.7, lanes: 2 } },
      b: { icon: '🎰', name: 'Set Bonus', short: '×1.15 when the line is full', by: 'lineDone', base: 0.98, per: 0.17, max: 1,
        desc: 'One perfect bank. Pays out when every line pad is built.', look: { size: 1.05, rate: 0.9, burst: 5, bob: 0.12 } } },
    garden: { ask: 'Quick crops or long blooms?',
      a: { icon: '🥬', name: 'Quick Crops', short: '×1.06 from day one', by: 'above', base: 1.06, per: 0, max: 0,
        desc: 'Ready right away, always the same.', look: { size: 0.65, rate: 1.8, speed: 1.2 } },
      b: { icon: '🌸', name: 'Long Blooms', short: '+4% per floor above (max 4)', by: 'above', base: 0.98, per: 0.04, max: 4,
        desc: 'Slow start. Every floor you build above gives them more to climb.', look: { size: 1.8, rate: 0.38, speed: 0.6, grow: 1, bob: 0.08 } } },
    ice: { ask: 'Share the cold or seal it in?',
      a: { icon: '🌬️', name: 'Cold Spill', short: '×0.98 here, +3% floors next door', by: 'here', base: 0.98, per: 0, max: 0, adj: 0.03,
        desc: 'Cools the floors directly above and below. Great under a big floor.', look: { size: 0.6, rate: 1.9, lanes: 3, bob: 0.1, spin: 2 } },
      b: { icon: '🧊', name: 'Sealed Vault', short: '×1.06 on this floor', by: 'here', base: 1.06, per: 0, max: 0,
        desc: 'Big clear blocks, all for this floor. Best on your top floor.', look: { size: 1.55, rate: 0.55, speed: 0.75 } } },
    quantum: { ask: 'Entangle with the floor below?',
      a: { icon: '🔗', name: 'Entangled Twins', short: '×1.14 if same Focus as floor below', by: 'twin', base: 0.98, per: 0.16, max: 1,
        desc: 'Orbs travel in pairs. Needs this floor and the one below on the same Focus.', look: { size: 0.85, rate: 1.4, lanes: 2, burst: 2, spin: 4 } },
      b: { icon: '🛡️', name: 'Stable Core', short: '×1.06 whatever happens', by: 'twin', base: 1.06, per: 0, max: 0,
        desc: 'One calm beam. No conditions.', look: { size: 1.3, rate: 0.7 } } },
    magma: { ask: 'Let it erupt or cast it cold?',
      a: { icon: '🌋', name: 'Eruption', short: '×1.14 with Overdrive focus', by: 'hot', base: 0.98, per: 0.16, max: 1,
        desc: 'Pressure builds, then lava jumps out. Wants an Overdrive floor.', look: { size: 0.95, rate: 1.3, burst: 6, bob: 0.3, speed: 1.25 } },
      b: { icon: '⚫', name: 'Obsidian Cast', short: '×1.12 with Steady or Supply Chain', by: 'cool', base: 0.98, per: 0.14, max: 1,
        desc: 'Heavy slabs cooled slowly. Wants a calm floor.', look: { size: 1.6, rate: 0.5, speed: 0.6 } } },
    biolume: { ask: 'Wild spores or prize truffles?',
      a: { icon: '🍃', name: 'Wild Spores', short: '×1.14, less per decor pad', by: 'decor', base: 1.14, per: -0.0125, max: 8,
        desc: 'Spores fill an empty room. Each decor pad takes some of their space.', look: { size: 0.5, rate: 2.1, lanes: 3, bob: 0.28, speed: 0.85 } },
      b: { icon: '🍄', name: 'Prize Truffles', short: '+2% per decor pad (max 8)', by: 'decor', base: 0.98, per: 0.02, max: 8,
        desc: 'Truffles love a finished, cosy room.', look: { size: 1.75, rate: 0.42, speed: 0.6, grow: 0.6 } } },
    clockwork: { ask: 'One rhythm or many?',
      a: { icon: '🕰️', name: 'One Rhythm', short: '+4% per floor below, same Focus', by: 'same', base: 0.98, per: 0.04, max: 4,
        desc: 'Counts the 4 floors below. Best in a tower that all runs one way.', look: { size: 0.8, rate: 1.4, tick: 1, spin: 3 } },
      b: { icon: '⚙️', name: 'Complications', short: '+8% per extra Focus type nearby', by: 'mixed', base: 0.98, per: 0.08, max: 2,
        desc: 'Counts different Focuses on this floor and the 4 below. Best in a mixed tower.', look: { size: 1.15, rate: 0.8, vary: 1, spin: 1.5 } } },
    cyber: { ask: 'Join the network or lock the vault?',
      a: { icon: '📡', name: 'Botnet', short: '+3.4% per mastered floor below', by: 'mastered', base: 0.98, per: 0.034, max: 5,
        desc: 'Counts 100% Mastered floors among the 5 below. Rewards finishing floors.', look: { size: 0.55, rate: 2.1, lanes: 3, speed: 1.4 } },
      b: { icon: '🔐', name: 'Cold Storage', short: '×1.07 on its own', by: 'mastered', base: 1.07, per: 0, max: 0,
        desc: 'Encrypted blocks that need nobody. Best if you rush upwards.', look: { size: 1.45, rate: 0.55, tick: 0.6, speed: 0.8 } } },
  };
  const flOwned = (pr, fi) => { const f = pr && pr.floors && pr.floors[fi]; return f && Array.isArray(f.owned) ? f.owned : []; };
  const countKind = (pr, fi, kinds) => {
    const th = THEMES[THEME_ORDER[fi % THEME_ORDER.length]], own = ownedSet(flOwned(pr, fi));
    let n = 0; for (const p of th.pads) if (kinds.includes(p.kind) && own.has(p.id)) n++; return n;
  };
  const WAY_COUNT = {
    here: (pr, fi) => (pr._here === fi ? 1 : 0),
    away: (pr, fi) => (pr._here === fi ? 0 : 1),
    droppers: (pr, fi) => countKind(pr, fi, ['dropper']),
    upgraders: (pr, fi) => countKind(pr, fi, ['furnace', 'upgrader']),
    decor: (pr, fi) => countKind(pr, fi, ['decor']),
    lineDone: (pr, fi) => (floorBreakpoints(flOwned(pr, fi), THEME_ORDER[fi % THEME_ORDER.length]).lineDone ? 1 : 0),
    above: (pr, fi) => { let n = 0; for (let f = fi + 1; f <= fi + 4; f++) if (focusReady(flOwned(pr, f), THEME_ORDER[f % THEME_ORDER.length])) n++; return n; },
    twin: (pr, fi) => { const a = focusOf(pr, fi); return a && fi > 0 && focusOf(pr, fi - 1) === a ? 1 : 0; },
    hot: (pr, fi) => (focusOf(pr, fi) === 'overdrive' ? 1 : 0),
    cool: (pr, fi) => { const a = focusOf(pr, fi); return a === 'steady' || a === 'chain' ? 1 : 0; },
    same: (pr, fi) => { const a = focusOf(pr, fi); let n = 0; for (let f = fi - 4; a && f < fi; f++) if (f >= 0 && focusOf(pr, f) === a) n++; return n; },
    mixed: (pr, fi) => { const u = new Set(); for (let f = fi - 4; f <= fi; f++) { const a = f >= 0 && focusOf(pr, f); if (a) u.add(a); } return Math.max(0, u.size - 1); },
    mastered: (pr, fi) => { let n = 0; for (let f = fi - 5; f < fi; f++) if (f >= 0 && flOwned(pr, f).length >= THEMES[THEME_ORDER[f % THEME_ORDER.length]].pads.length) n++; return n; },
  };
  const wayThemeOf = (fi) => WAYS[THEME_ORDER[fi % THEME_ORDER.length]];

  function wayOf(pr, fi) {
    const fl = pr && pr.floors && pr.floors[fi];
    return fl && (fl.way === 'a' || fl.way === 'b') ? fl.way : null;
  }

  // What option k is worth on floor fi right now (own floor only). Used for the payout and for the card's "now x1.14".
  function wayValue(pr, fi, k) {
    const w = wayThemeOf(fi)[k];
    return Math.round((w.base + (w.per ? w.per * Math.min(w.max, WAY_COUNT[w.by](pr, fi)) : 0)) * 10000) / 10000;
  }

  function wayMult(pr, fi) {
    const k = wayOf(pr, fi);
    let m = k ? wayValue(pr, fi, k) : 1;
    for (const f of [fi - 1, fi + 1]) {
      const n = f >= 0 ? wayOf(pr, f) : null, adj = n && wayThemeOf(f)[n].adj;
      if (adj) m *= 1 + adj;
    }
    return m;
  }

  // The first CHOICE pad: pads[] order is [a, b] in every theme.
  function wayOfPad(pad, themeId) {
    if (!pad || pad.group !== 'opening') return null;
    return THEMES[themeId].pads.find((p) => p.group === 'opening') === pad ? 'a' : 'b';
  }

  // Focus unlocks with the floor's first sale (its collector).
  function focusReady(owned, themeId) {
    const th = THEMES[themeId || 'foundry'] || THEMES.foundry;
    const set = ownedSet(owned);
    return th.pads.some((p) => p.effect && p.effect.collect && set.has(p.id));
  }

  function padById(id, themeId) {
    const th = THEMES[themeId || 'foundry'];
    return th ? th.pads.find((p) => p.id === id) || null : null;
  }

  function setpieceId(themeId) {
    const th = THEMES[themeId || 'foundry'] || THEMES.foundry;
    const sp = th.pads.find((p) => p.kind === 'setpiece');
    return sp ? sp.id : 'casting_bay';
  }

  function padCost(pad, floorIdx, trait) {
    if (!pad) return 0;
    const fi = Math.max(0, Math.floor(Number(floorIdx) || 0));
    const tr = resolveTrait(trait);
    const costMult = tr && tr.effect && tr.effect.costMult ? tr.effect.costMult : 1;
    if (fi === 0 && costMult === 1) return pad.cost;
    const scale = fi === 0 ? 1 : floorMeta(fi).costScale;
    return Math.round(pad.cost * scale * costMult);
  }

  function ownedSet(owned) {
    return owned instanceof Set ? owned : new Set(Array.isArray(owned) ? owned : []);
  }

  function reqsMet(pad, owned) {
    const set = ownedSet(owned);
    for (let i = 0; i < pad.requires.length; i++) if (!set.has(pad.requires[i])) return false;
    return true;
  }

  // =========================================================================
  // B19: Stacking Ore Mutations (independent rolls, capped at x25)
  // =========================================================================
  const MUTATION_CAP = 25;
  const MUTATIONS = [
    { id: 'frozen',    name: 'Frozen',    icon: '❄️', mult: 1.8, chance: 0.04, color: '#38bdf8', affinityThemes: ['ice', 'crystal'] },
    { id: 'molten',    name: 'Molten',    icon: '🔥', mult: 2.2, chance: 0.03, color: '#f97316', affinityThemes: ['foundry', 'magma'] },
    { id: 'prismatic', name: 'Prismatic', icon: '🌈', mult: 4.0, chance: 0.01, color: '#e879f9', affinityThemes: ['quantum', 'cyber', 'arcade', 'biolume'] },
  ];
  const MUTATION_BY_ID = Object.fromEntries(MUTATIONS.map((m) => [m.id, m]));

  function mutationChance(mut, themeId, luckBonus) {
    if (!mut) return 0;
    const hasAff = Array.isArray(mut.affinityThemes) && mut.affinityThemes.includes(themeId || 'foundry');
    const luck = (typeof luckBonus === 'number' && Number.isFinite(luckBonus) && luckBonus > 0) ? luckBonus : 0;
    return Math.min(0.5, mut.chance * (hasAff ? 1.5 : 1) * (1 + luck));
  }

  // Exact expected multiplier across all independent mutation combinations (respecting MUTATION_CAP).
  function mutationEV(themeId, luckBonus) {
    const tid = themeId || 'foundry';
    const probs = MUTATIONS.map((m) => mutationChance(m, tid, luckBonus));
    const n = MUTATIONS.length;
    let ev = 0;
    for (let mask = 0; mask < (1 << n); mask++) {
      let p = 1;
      let mult = 1;
      for (let i = 0; i < n; i++) {
        if (mask & (1 << i)) {
          p *= probs[i];
          mult *= MUTATIONS[i].mult;
        } else {
          p *= (1 - probs[i]);
        }
      }
      ev += p * Math.min(MUTATION_CAP, mult);
    }
    return Math.round(ev * 10000) / 10000;
  }

  function rollOreMutations(themeId, rng, luckBonus) {
    const tid = themeId || 'foundry';
    const rand = typeof rng === 'function' ? rng : Math.random;
    const ids = [];
    const icons = [];
    let rawMult = 1;
    let color = null;
    for (let i = 0; i < MUTATIONS.length; i++) {
      const m = MUTATIONS[i];
      if (rand() < mutationChance(m, tid, luckBonus)) {
        ids.push(m.id);
        icons.push(m.icon);
        rawMult *= m.mult;
        color = m.color;
      }
    }
    const mult = Math.round(Math.min(MUTATION_CAP, rawMult) * 100) / 100;
    return {
      ids,
      icons,
      label: icons.join(''),
      mult,
      mutated: ids.length > 0,
      color: ids.includes('prismatic') ? '#e879f9' : (color || '#4ade80'),
    };
  }

  // =========================================================================
  // B2: Per-Floor Upgrade Breakpoints
  // Full Production Line (x1.5), All Decor (x1.35), 100% Mastered (x2.0)
  // =========================================================================
  function floorBreakpoints(owned, themeId) {
    const th = THEMES[themeId || 'foundry'] || THEMES.foundry;
    const set = ownedSet(owned);
    let lineCount = 0, lineTotal = 0, decorCount = 0, decorTotal = 0, ownedCount = 0;
    const totalCount = th.pads.length;
    for (let i = 0; i < totalCount; i++) {
      const p = th.pads[i];
      const has = set.has(p.id);
      if (has) ownedCount++;
      if (p.kind === 'decor') {
        decorTotal++;
        if (has) decorCount++;
      } else if (p.kind !== 'setpiece') {
        lineTotal++;
        if (has) lineCount++;
      }
    }
    const lineDone = lineTotal > 0 && lineCount >= lineTotal;
    const decorDone = decorTotal > 0 && decorCount >= decorTotal;
    const mastered = totalCount > 0 && ownedCount >= totalCount;
    const mult = Math.round(((lineDone ? 1.5 : 1) * (decorDone ? 1.35 : 1) * (mastered ? 2.0 : 1)) * 10000) / 10000;
    let nextHint = '';
    if (mastered) {
      nextHint = '👑 100% Mastered (×4.05 breakpoints active)';
    } else if (!lineDone) {
      nextHint = `⚙️ Full Line: ${lineCount}/${lineTotal} (×1.5)`;
    } else if (!decorDone) {
      nextHint = `🎨 All Decor: ${decorCount}/${decorTotal} (×1.35)`;
    } else {
      nextHint = '👑 Build Set Piece for 100% Mastered (×2.0)';
    }
    return {
      lineDone, decorDone, mastered,
      lineCount, lineTotal, decorCount, decorTotal,
      ownedCount, totalCount,
      mult, nextHint,
    };
  }

  // Exact income breakdown used by BOTH server settlement and client HUD/labels.
  // Production only pays once starter dropper + belt + collector are all owned.
  // Backwards-compatible: 1-arg / 2-arg / 3-arg / 4-arg calls default to floorIdx = 0, extraMult = 1, trait = null.
  function incomeBreakdown(owned, themeId, floorIdx, extraMult, trait) {
    const th = THEMES[themeId || 'foundry'] || THEMES.foundry;
    const fi = Math.max(0, Math.floor(Number(floorIdx) || 0));
    const scale = fi === 0 ? 1 : floorMeta(fi).incomeScale;
    const rMult = (typeof extraMult === 'number' && Number.isFinite(extraMult) && extraMult > 0) ? extraMult : 1;
    const tr = resolveTrait(trait);
    const tEff = (tr && tr.effect) || {};
    const traitValueMult = tEff.valueMult || 1;
    const traitSpeedBonus = tEff.speedBonus || 0;
    const traitRobotSynergy = tEff.robotSynergy || 0;
    const traitMutLuck = tEff.mutLuck || 0;
    const set = ownedSet(owned);
    let rate = 0, speedBonus = traitSpeedBonus, belt = false, collect = false, mult = 1, decorBonus = 0, robotSynergy = traitRobotSynergy, setpieceMult = 1;
    for (let i = 0; i < th.pads.length; i++) {
      const pad = th.pads[i];
      if (!set.has(pad.id)) continue;
      const e = pad.effect || {};
      if (e.rate) rate += e.rate;
      if (e.speedMult) speedBonus += e.speedMult;
      if (e.belt) belt = true;
      if (e.collect) collect = true;
      if (e.valueMult) mult *= e.valueMult;
      if (e.decorMult) decorBonus += e.decorMult;
      if (e.robotSynergy) robotSynergy += e.robotSynergy;
      if (e.setpieceMult) setpieceMult *= e.setpieceMult;
    }
    const breakpoints = floorBreakpoints(set, th.id);
    const mutEV = mutationEV(th.id, traitMutLuck);
    const active = rate > 0 && belt && collect;
    const effectiveRate = rate * (1 + speedBonus);
    const effectiveExtraMult = rMult > 1 ? 1 + (rMult - 1) * (1 + robotSynergy) : rMult;
    const oreValue = th.baseOre * mult * (1 + decorBonus) * setpieceMult * breakpoints.mult * traitValueMult * scale * effectiveExtraMult;
    const perSec = active ? Math.round(effectiveRate * oreValue * 100) / 100 : 0;
    const expectedPerSec = active ? Math.round(effectiveRate * oreValue * mutEV * 100) / 100 : 0;
    return {
      rate, speedBonus, effectiveRate, belt, collect, mult, decorBonus, robotSynergy,
      setpieceMult, breakpoints, trait: tr, traitValueMult, mutationEV: mutEV, scale, extraMult: rMult, effectiveExtraMult,
      active, oreValue, perSec, expectedPerSec,
    };
  }

  function income(owned, themeId, floorIdx, extraMult, trait) {
    return incomeBreakdown(owned, themeId, floorIdx, extraMult, trait).perSec;
  }

  // Combined income across all built floors in a multi-floor padProto save.
  // Optional getMult(themeId, floorIdx) supports Phase 3 Robot Team multipliers.
  // Includes permanent prestigeMult(pr.prestige || 0), per-floor B3 traits, and B5 theme pair synergies.
  function totalIncome(pr, getMult) {
    if (!pr) return 0;
    const pMult = prestigeMult(pr.prestige || 0);
    const tSeed = pr.traitSeed || 0;
    if (pr.floors && typeof pr.floors === 'object') {
      let sum = 0;
      const keys = Object.keys(pr.floors);
      for (let i = 0; i < keys.length; i++) {
        const fi = Number(keys[i]);
        if (!Number.isInteger(fi) || fi < 0) continue;
        const fl = pr.floors[keys[i]];
        if (!fl || !Array.isArray(fl.owned) || !fl.owned.length) continue;
        const meta = floorMeta(fi);
        const em = (typeof getMult === 'function' ? getMult(meta.themeId, fi) : 1) * pMult;
        const tr = floorTrait(fi, tSeed);
        sum += income(fl.owned, meta.themeId, fi, em, tr) * focusMult(pr, fi);   // FUN-C Floor Focus (outside extraMult: no robot-synergy amplification)
      }
      const syn = activeSynergies(pr);
      return Math.round(sum * syn.mult * 100) / 100;
    }
    // Phase 1 single-floor fallback
    const em = (typeof getMult === 'function' ? getMult(pr.theme || 'foundry', 0) : 1) * pMult;
    return income(pr.owned, pr.theme, 0, em, null);
  }

  // Phase 5 Auto-Build pure helper:
  // Given pr.prevOwned (map of floorIdx -> pad IDs owned before prestige) and current pr.floors,
  // returns the next { floor, id, cost } pad that was previously owned, is not yet owned this run,
  // sits on an unlocked floor, has all `requires` met, and is affordable (pr.cash >= cost) — or null.
  function nextAutoBuildTarget(pr) {
    if (!pr || !pr.prevOwned || typeof pr.prevOwned !== 'object') return null;
    const unlocked = Math.max(1, Math.floor(Number(pr.unlockedFloors) || 1));
    const cash = Number(pr.cash) || 0;
    const tSeed = pr.traitSeed || 0;
    for (let fi = 0; fi < unlocked; fi++) {
      const prevList = pr.prevOwned[fi] || pr.prevOwned[String(fi)];
      if (!Array.isArray(prevList) || !prevList.length) continue;
      const prevSet = new Set(prevList);
      const meta = floorMeta(fi);
      const th = THEMES[meta.themeId] || THEMES.foundry;
      const tr = floorTrait(fi, tSeed);
      const curList = (pr.floors && pr.floors[fi] && pr.floors[fi].owned) || [];
      const curSet = ownedSet(curList);
      for (let i = 0; i < th.pads.length; i++) {
        const pad = th.pads[i];
        if (!prevSet.has(pad.id) || curSet.has(pad.id)) continue;
        if (!reqsMet(pad, curSet)) continue;
        const cost = padCost(pad, fi, tr);
        if (cash + 1e-6 >= cost) {
          return { floor: fi, id: pad.id, cost };
        }
      }
    }
    return null;
  }

  // Exact marginal gain of buying `padId` from current `owned` state.
  function padDelta(owned, padId, themeId, floorIdx, extraMult, trait) {
    const pad = padById(padId, themeId);
    if (!pad) return { dPerSec: 0, pct: 0, payback: Infinity };
    const cost = padCost(pad, floorIdx, trait);
    const before = income(owned, themeId, floorIdx, extraMult, trait);
    const next = new Set(ownedSet(owned));
    next.add(padId);
    const after = income(next, themeId, floorIdx, extraMult, trait);
    const dPerSec = Math.round((after - before) * 100) / 100;
    const pct = before > 0 ? Math.round(((after - before) / before) * 100) : 0;
    const payback = dPerSec > 0 ? Math.round((cost / dPerSec) * 100) / 100 : Infinity;
    return { before, after, dPerSec, pct, payback, cost };
  }

  function availablePads(owned, themeId) {
    const th = THEMES[themeId || 'foundry'] || THEMES.foundry;
    const set = ownedSet(owned);
    return th.pads.filter((p) => !set.has(p.id) && reqsMet(p, set));
  }

  // =========================================================================
  // B8/T27: Floor Blueprints (CTBP1:<b64> encode / decode)
  // =========================================================================
  const BLUEPRINT_PREFIX = 'CTBP1:';
  const BLUEPRINT_MAX = 12;

  function toBase64Utf8(str) {
    if (typeof Buffer !== 'undefined') return Buffer.from(str, 'utf8').toString('base64');
    return btoa(unescape(encodeURIComponent(str)));
  }

  function fromBase64Utf8(b64) {
    if (typeof Buffer !== 'undefined') return Buffer.from(b64, 'base64').toString('utf8');
    return decodeURIComponent(escape(atob(b64)));
  }

  function encodeBlueprint(bp) {
    if (!bp || typeof bp !== 'object') return null;
    const theme = typeof bp.theme === 'string' && THEMES[bp.theme] ? bp.theme : null;
    if (!theme) return null;
    const rawOrder = Array.isArray(bp.order) ? bp.order : [];
    const seen = new Set();
    const order = [];
    for (let i = 0; i < rawOrder.length; i++) {
      const id = rawOrder[i];
      if (typeof id !== 'string' || !padById(id, theme) || seen.has(id)) continue;
      seen.add(id);
      order.push(id);
    }
    if (!order.length) return null;
    const rawName = typeof bp.name === 'string' ? bp.name.trim() : '';
    const name = (rawName || `${THEMES[theme].name} Plan`).slice(0, 32);
    const payload = JSON.stringify({ v: 1, name, theme, order });
    return BLUEPRINT_PREFIX + toBase64Utf8(payload);
  }

  function decodeBlueprint(code) {
    if (typeof code !== 'string') return null;
    const trimmed = code.trim();
    if (!trimmed.startsWith(BLUEPRINT_PREFIX) || trimmed.length > 4096) return null;
    const b64 = trimmed.slice(BLUEPRINT_PREFIX.length);
    if (!b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) return null;
    let obj;
    try {
      obj = JSON.parse(fromBase64Utf8(b64));
    } catch (_) {
      return null;
    }
    if (!obj || typeof obj !== 'object' || obj.v !== 1) return null;
    if (typeof obj.theme !== 'string' || !THEMES[obj.theme]) return null;
    if (!Array.isArray(obj.order) || !obj.order.length) return null;
    const seen = new Set();
    const order = [];
    for (let i = 0; i < obj.order.length; i++) {
      const id = obj.order[i];
      if (typeof id !== 'string' || !padById(id, obj.theme)) return null;
      if (!seen.has(id)) {
        seen.add(id);
        order.push(id);
      }
    }
    if (!order.length) return null;
    const rawName = typeof obj.name === 'string' ? obj.name.trim() : '';
    const name = (rawName || `${THEMES[obj.theme].name} Plan`).slice(0, 32);
    return { v: 1, name, theme: obj.theme, order };
  }

  function newProto(now) {
    const owned0 = [];
    return {
      floor: 0,
      unlockedFloors: 1,
      floors: { 0: { owned: owned0 } },
      theme: 'foundry',
      cash: START_CASH,
      owned: owned0,
      earned: 0,
      t: now || Date.now(),
      complete: false,
      prestige: 0,
      traitSeed: 0,
      maxFloors: PRESTIGE_FLOORS,
      autoBuild: false,
      autoBuildOn: false,
      prevOwned: {},
      skipFloors: 0,
      archetype: null,
      blueprints: [],
      buyOrder: {},
      mutStats: { frozen: 0, molten: 0, prismatic: 0, combos: 0, bestMult: 1, totalMutated: 0 },
      trophy: null,
    };
  }

  function settle(pr, now, getMult) {
    if (!pr) return 0;
    const tNow = now || Date.now();
    const night = (pr._walletOf && pr._walletOf.shop && pr._walletOf.shop.night) || 0;   // ⭐ Night Shift: +3 h per level
    const dt = Math.max(0, Math.min(86400 + 10800 * night, (tNow - (pr.t || tNow)) / 1000));
    pr.t = tNow;
    if (dt <= 0) return 0;
    const rate = totalIncome(pr, getMult);
    if (rate <= 0) return 0;
    const gain = rate * dt;
    pr.cash = (pr.cash || 0) + gain;
    pr.earned = (pr.earned || 0) + gain;
    if (PADS.onSettle) PADS.onSettle(gain);   // server telemetry
    if (pr._walletOf) pr._walletOf.lifetime = (pr._walletOf.lifetime || 0) + gain;
    return gain;
  }

  // 💰 One wallet: p.padProto.cash is a live, unsaved view of p.cash, so every mode pays into the money that buys pads.
  // Call after p.padProto is (re)placed. First call per save merges the two old wallets (keeps the larger, never loses cash).
  function linkWallet(p) {
    const pr = p && p.padProto; if (!pr || typeof pr !== 'object' || pr._walletOf === p) return;
    const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
    if (!p.walletV1) {
      p.cash = Math.max(num(p.cash), num(pr.cash));
      if (p.padLaunchChoice && num(p.vault)) { p.cash += p.vault; p.vault = 0; }   // the old Tower Core is gone in pad towers
      p.walletV1 = true;
    }
    Object.defineProperty(pr, '_walletOf', { value: p, writable: true, configurable: true, enumerable: false });
    Object.defineProperty(pr, 'cash', { get: () => p.cash, set: (v) => { p.cash = v; }, configurable: true, enumerable: false });
  }

  const PADS = {
    ROOM, START_CASH, BASE_ORE, BUY_RADIUS,
    PRESTIGE_FLOORS, PRESTIGE_MIN_FLOORS, AUTOBUILD_COST,
    FLOOR_SKIP_BASE_COST, FLOOR_SKIP_MAX,
    BLUEPRINT_PREFIX, BLUEPRINT_MAX,
    THEME_ORDER, TIER_STYLES, THEMES,
    FLOOR_TRAITS, FLOOR_TRAIT_ORDER, floorTrait,
    SYNERGY_PAIRS, activeSynergies,
    ARCHETYPES, archetypeMods,
    prestigeUnlocks, encodeBlueprint, decodeBlueprint,
    MUTATIONS, MUTATION_BY_ID, MUTATION_CAP,
    mutationChance, mutationEV, rollOreMutations,
    floorBreakpoints,
    WAYS, wayOf, wayValue, wayMult, wayOfPad,
    FOCUS, FOCUS_ORDER, REFOCUS_SECONDS, focusOf, focusMult, focusReady,
    prestigeMult, floorSkipCost, nextAutoBuildTarget,
    floorMeta, padById, setpieceId, padCost, reqsMet,
    incomeBreakdown, income, totalIncome, padDelta, availablePads,
    newProto, settle, linkWallet,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = PADS;
  else root.PADS = PADS;
})(typeof globalThis !== 'undefined' ? globalThis : window);
