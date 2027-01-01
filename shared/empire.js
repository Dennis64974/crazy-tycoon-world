// 🏛️ EMPIRE SYSTEMS: R&D Tech Tree (B16/T38), Robot Biome Expeditions (B32),
// Small-Group Co-Op Tower Contracts (B29/T37), and Achievement Polish Multiplier (B11/T12).
// Shared by server and client; UMD global EMPIRE. Pure data & pure math only.
(function (root) {
  'use strict';

  // =========================================================================
  // 1. B16 / T38 — R&D Tech Tree (20 Permanent QoL & Cross-Mode Nodes)
  // =========================================================================
  const ORE_PER_SAMPLE = 25;
  const CODEX_GILD_SAMPLES = 5;
  const CODEX_CHECKPOINT_SAMPLES = 10;

  const RD_NODES = [
    {
      id: 'turbo_elevator',
      name: 'Turbo Elevator',
      tier: 1,
      cost: 25,
      prereqs: [],
      icon: '🛗',
      desc: 'Crews reach any floor faster: changing a floor\'s Focus or theme choice costs half.',
      effect: { elevatorSpeedMult: 1.35, refocusCostMult: 0.5 },
    },
    {
      id: 'drone_radar',
      name: 'Drone Radar',
      tier: 1,
      cost: 35,
      prereqs: [],
      icon: '📡',
      desc: '+20% supply drone spawn rate.',
      effect: { droneRadarRange: 1.5, droneSpawnBonus: 0.2 },
    },
    {
      id: 'vip_magnet',
      name: 'VIP Magnet',
      tier: 1,
      cost: 45,
      prereqs: [],
      icon: '🧲',
      desc: '+25% VIP guest attraction rate in the Tower lobby.',
      effect: { vipChanceBonus: 0.25 },
    },
    {
      id: 'auto_collector_eff',
      name: 'Auto-Collector Efficiency',
      tier: 2,
      cost: 75,
      prereqs: ['turbo_elevator'],
      icon: '⚡',
      desc: '+5% income on every tower floor, online and offline.',
      effect: { collectorSpeedMult: 1.25, padIncomeMult: 1.05 },
    },
    {
      id: 'robot_merge_discount',
      name: 'Robot Merge Discount',
      tier: 2,
      cost: 90,
      prereqs: ['drone_radar'],
      icon: '🤖',
      desc: '-20% robot slot fees and +15% faster Robot Expeditions.',
      effect: { mergeCashDiscount: 0.20, expeditionSpeedMult: 1.15 },
    },
    {
      id: 'mine_scanner_range',
      name: 'Mine Scanner Range',
      tier: 2,
      cost: 100,
      prereqs: ['drone_radar'],
      icon: '⛏️',
      desc: '+12% Prison Mine Shards.',
      effect: { mineScannerRadius: 2, mineShardBonus: 0.12 },
    },
    {
      id: 'basement_scrap_bonus',
      name: 'Basement Scrap Bonus',
      tier: 2,
      cost: 110,
      prereqs: ['vip_magnet'],
      icon: '🔧',
      desc: '+25% Basement Arcade scrap & salvage payouts.',
      effect: { basementScrapMult: 1.25 },
    },
    {
      id: 'purr_synergy_boost',
      name: 'Purr Synergy Boost',
      tier: 3,
      cost: 160,
      prereqs: ['vip_magnet', 'basement_scrap_bonus'],
      icon: '🐾',
      desc: '+20% Purr Rescue & Tower cross-mode synergy bonus.',
      effect: { purrSynergyMult: 1.20 },
    },
    {
      id: 'prestige_headstart',
      name: 'Prestige Headstart',
      tier: 3,
      cost: 220,
      prereqs: ['auto_collector_eff', 'robot_merge_discount'],
      icon: '🚀',
      desc: 'Start every pad prestige with 2x seed cash.',
      effect: { prestigeStartCashMult: 2.0, prestigeStartFloor: 1 },
    },
    {
      id: 'global_value_lab',
      name: 'Global Value Lab',
      tier: 4,
      cost: 350,
      prereqs: ['prestige_headstart', 'purr_synergy_boost', 'mine_scanner_range'],
      icon: '🧬',
      desc: '+15% permanent global ore & production value multiplier.',
      effect: { globalValueMult: 1.15 },
    },
    {
      id: 'fever_amplifier',
      name: 'Fever Amplifier',
      tier: 2,
      cost: 85,
      prereqs: ['turbo_elevator'],
      icon: '🔥',
      desc: '+25% Fever Rush duration and +15% Fever payout bonus.',
      effect: { feverDurationMult: 1.25, feverPayoutMult: 1.15 },
    },
    {
      id: 'spin_forge',
      name: 'Spin Forge',
      tier: 2,
      cost: 95,
      prereqs: ['vip_magnet'],
      icon: '🎰',
      desc: '+1 daily bonus wheel spin and +15% wheel reward payouts.',
      effect: { bonusDailySpins: 1, wheelRewardMult: 1.15 },
    },
    {
      id: 'vault_interest',
      name: 'Vault Interest',
      tier: 2,
      cost: 105,
      prereqs: ['auto_collector_eff'],
      icon: '🏦',
      desc: '+20% offline earnings cap and +10% passive vault yield.',
      effect: { offlineCapMult: 1.20, vaultYieldMult: 1.10 },
    },
    {
      id: 'auto_drill_oc',
      name: 'Auto-Drill Overclock',
      tier: 2,
      cost: 115,
      prereqs: ['mine_scanner_range'],
      icon: '🔩',
      desc: '+25% Prison Mine auto-drill speed and +10% Mine Shards.',
      effect: { autoDrillSpeedMult: 1.25, mineShardBonus: 0.10 },
    },
    {
      id: 'mutation_catalyst',
      name: 'Mutation Catalyst',
      tier: 3,
      cost: 150,
      prereqs: ['fever_amplifier', 'auto_collector_eff'],
      icon: '🧪',
      desc: '+20% rare ore mutation chance across all conveyor belts.',
      effect: { mutationChanceBonus: 0.20 },
    },
    {
      id: 'mastery_accelerator',
      name: 'Mastery Accelerator',
      tier: 3,
      cost: 170,
      prereqs: ['robot_merge_discount', 'auto_drill_oc'],
      icon: '📈',
      desc: '+30% Robot XP & floor mastery gain from all activities.',
      effect: { masteryXpMult: 1.30 },
    },
    {
      id: 'mythic_radar',
      name: 'Mythic Radar',
      tier: 3,
      cost: 195,
      prereqs: ['drone_radar', 'spin_forge'],
      icon: '🌟',
      desc: '+25% Mythic & Legendary drop luck on conveyors and crates.',
      effect: { mythicLuckMult: 1.25 },
    },
    {
      id: 'skyline_beacon',
      name: 'Skyline Beacon',
      tier: 3,
      cost: 210,
      prereqs: ['purr_synergy_boost', 'vault_interest'],
      icon: '🗼',
      desc: '+10% tower floor income and +15% faster Robot Expeditions.',
      effect: { padIncomeMult: 1.10, expeditionSpeedMult: 1.15 },
    },
    {
      id: 'pity_shaver',
      name: 'Pity Shaver',
      tier: 4,
      cost: 290,
      prereqs: ['mythic_radar', 'mutation_catalyst'],
      icon: '🎯',
      desc: '-15% crate & conveyor pity thresholds for guaranteed rare hits.',
      effect: { pityThresholdMult: 0.85 },
    },
    {
      id: 'guild_banner',
      name: 'Guild Banner',
      tier: 4,
      cost: 320,
      prereqs: ['skyline_beacon', 'mastery_accelerator'],
      icon: '🚩',
      desc: '+20% Co-Op contract credit rate and +10% global production value.',
      effect: { coopCreditMult: 1.20, globalValueMult: 1.10 },
    },
  ];

  const RD_BY_ID = {};
  for (let i = 0; i < RD_NODES.length; i++) {
    RD_BY_ID[RD_NODES[i].id] = RD_NODES[i];
  }

  function rdNodeById(id) {
    return (typeof id === 'string' && Object.prototype.hasOwnProperty.call(RD_BY_ID, id))
      ? RD_BY_ID[id]
      : null;
  }

  function rdCanBuy(ownedMap, id, availableSamples) {
    const node = rdNodeById(id);
    if (!node) return { ok: false, reason: 'Unknown R&D tech node.' };
    const owned = (ownedMap && typeof ownedMap === 'object') ? ownedMap : {};
    if (owned[node.id]) return { ok: false, reason: 'Tech node already researched.', node };
    const missingPrereqs = [];
    for (let i = 0; i < node.prereqs.length; i++) {
      const pre = node.prereqs[i];
      if (!owned[pre]) missingPrereqs.push(pre);
    }
    if (missingPrereqs.length > 0) {
      return { ok: false, reason: 'Missing prerequisite tech.', node, missingPrereqs };
    }
    const avail = Number.isFinite(Number(availableSamples)) ? Math.max(0, Math.floor(Number(availableSamples))) : 0;
    if (avail < node.cost) {
      return { ok: false, reason: 'Not enough Ore Codex samples.', node, cost: node.cost, available: avail };
    }
    return { ok: true, node, cost: node.cost };
  }

  function rdEffects(ownedMap) {
    const owned = (ownedMap && typeof ownedMap === 'object') ? ownedMap : {};
    const out = {
      elevatorSpeedMult: 1,
      droneRadarRange: 1,
      droneSpawnBonus: 0,
      vipChanceBonus: 0,
      collectorSpeedMult: 1,
      mergeCashDiscount: 0,
      expeditionSpeedMult: 1,
      mineScannerRadius: 0,
      mineShardBonus: 0,
      basementScrapMult: 1,
      purrSynergyMult: 1,
      prestigeStartCashMult: 1,
      prestigeStartFloor: 0,
      globalValueMult: 1,
      refocusCostMult: 1,
      padIncomeMult: 1,
      feverDurationMult: 1,
      feverPayoutMult: 1,
      bonusDailySpins: 0,
      wheelRewardMult: 1,
      offlineCapMult: 1,
      vaultYieldMult: 1,
      autoDrillSpeedMult: 1,
      mutationChanceBonus: 0,
      masteryXpMult: 1,
      mythicLuckMult: 1,
      pityThresholdMult: 1,
      coopCreditMult: 1,
    };
    for (let i = 0; i < RD_NODES.length; i++) {
      const n = RD_NODES[i];
      if (!owned[n.id] || !n.effect) continue;
      const e = n.effect;
      if (e.elevatorSpeedMult) out.elevatorSpeedMult *= e.elevatorSpeedMult;
      if (e.droneRadarRange) out.droneRadarRange *= e.droneRadarRange;
      if (e.droneSpawnBonus) out.droneSpawnBonus += e.droneSpawnBonus;
      if (e.vipChanceBonus) out.vipChanceBonus += e.vipChanceBonus;
      if (e.collectorSpeedMult) out.collectorSpeedMult *= e.collectorSpeedMult;
      if (e.mergeCashDiscount) out.mergeCashDiscount = Math.min(0.5, out.mergeCashDiscount + e.mergeCashDiscount);
      if (e.expeditionSpeedMult) out.expeditionSpeedMult *= e.expeditionSpeedMult;
      if (e.mineScannerRadius) out.mineScannerRadius += e.mineScannerRadius;
      if (e.mineShardBonus) out.mineShardBonus += e.mineShardBonus;
      if (e.basementScrapMult) out.basementScrapMult *= e.basementScrapMult;
      if (e.purrSynergyMult) out.purrSynergyMult *= e.purrSynergyMult;
      if (e.prestigeStartCashMult) out.prestigeStartCashMult *= e.prestigeStartCashMult;
      if (e.prestigeStartFloor) out.prestigeStartFloor += e.prestigeStartFloor;
      if (e.globalValueMult) out.globalValueMult *= e.globalValueMult;
      if (e.refocusCostMult) out.refocusCostMult *= e.refocusCostMult;   /* FUN-H: pads-server refocusCost */
      if (e.padIncomeMult) out.padIncomeMult *= e.padIncomeMult;         /* FUN-H: server.js linkTowerMult */
      if (e.feverDurationMult) out.feverDurationMult *= e.feverDurationMult;
      if (e.feverPayoutMult) out.feverPayoutMult *= e.feverPayoutMult;
      if (e.bonusDailySpins) out.bonusDailySpins += e.bonusDailySpins;
      if (e.wheelRewardMult) out.wheelRewardMult *= e.wheelRewardMult;
      if (e.offlineCapMult) out.offlineCapMult *= e.offlineCapMult;
      if (e.vaultYieldMult) out.vaultYieldMult *= e.vaultYieldMult;
      if (e.autoDrillSpeedMult) out.autoDrillSpeedMult *= e.autoDrillSpeedMult;
      if (e.mutationChanceBonus) out.mutationChanceBonus += e.mutationChanceBonus;
      if (e.masteryXpMult) out.masteryXpMult *= e.masteryXpMult;
      if (e.mythicLuckMult) out.mythicLuckMult *= e.mythicLuckMult;
      if (e.pityThresholdMult) out.pityThresholdMult *= e.pityThresholdMult;
      if (e.coopCreditMult) out.coopCreditMult *= e.coopCreditMult;
    }
    return out;
  }

  // Computes total earned, spent, and available Ore Codex R&D samples for a player.
  function codexSampleBudget(p) {
    if (!p || typeof p !== 'object') return { earned: 0, spent: 0, available: 0 };
    let totalProduced = 0;
    const prod = p.stats && p.stats.produced;
    if (prod && typeof prod === 'object') {
      const keys = Object.keys(prod);
      for (let i = 0; i < keys.length; i++) {
        const v = Number(prod[keys[i]]);
        if (Number.isFinite(v) && v > 0) totalProduced += v;
      }
    }
    let codexBonus = 0;
    if (p.codex && typeof p.codex === 'object') {
      if (p.codex.g && typeof p.codex.g === 'object') {
        codexBonus += Object.keys(p.codex.g).length * CODEX_GILD_SAMPLES;
      }
      if (p.codex.ck && typeof p.codex.ck === 'object') {
        codexBonus += Object.keys(p.codex.ck).length * CODEX_CHECKPOINT_SAMPLES;
      }
    }
    const bonus = (p.empire && Number.isFinite(Number(p.empire.bonusSamples)))
      ? Math.max(0, Math.floor(Number(p.empire.bonusSamples)))
      : 0;
    const earned = Math.floor(totalProduced / ORE_PER_SAMPLE) + codexBonus + bonus;
    const spent = (p.empire && Number.isFinite(Number(p.empire.samplesSpent)))
      ? Math.max(0, Math.floor(Number(p.empire.samplesSpent)))
      : 0;
    return { earned, spent, available: Math.max(0, earned - spent) };
  }

  // =========================================================================
  // 2. B32 — Timed Exotic Robot Biome Expeditions
  // =========================================================================
  const MAX_ACTIVE_EXPEDITIONS = 3;
  const MIN_ROBOTS_PER_EXP = 1;
  const MAX_ROBOTS_PER_EXP = 4;

  const BIOMES = [
    {
      id: 'magma_caverns',
      name: 'Magma Caverns',
      icon: '🌋',
      minPower: 0.15,
      rewardFocus: 'cash',
      cashSecs: 60, shardShare: 0.004,   /* FUN-I: per reward unit: seconds of your income, share of your next mine rank */
      baseCash: 600,
      baseShards: 40,
      baseDust: 8,
      keyKind: 'common',
      keyChance: 0.25,
      baseRobotXp: 30,
      desc: 'Scorching basalt tunnels rich in molten cash veins.',
    },
    {
      id: 'aether_peaks',
      name: 'Aether Peaks',
      icon: '☁️',
      minPower: 0.50,
      rewardFocus: 'dust',
      cashSecs: 40, shardShare: 0.004,
      baseCash: 1250,
      baseShards: 85,
      baseDust: 20,
      keyKind: 'common',
      keyChance: 0.40,
      baseRobotXp: 55,
      desc: 'High-altitude crystal spires teeming with luminous Dust.',
    },
    {
      id: 'cryo_trench',
      name: 'Cryo Trench',
      icon: '🧊',
      minPower: 1.20,
      rewardFocus: 'shards',
      cashSecs: 40, shardShare: 0.012,
      baseCash: 2500,
      baseShards: 185,
      baseDust: 32,
      keyKind: 'rare',
      keyChance: 0.50,
      baseRobotXp: 95,
      desc: 'Sub-zero abyss packed with dense Prison Mine Shards.',
    },
    {
      id: 'void_sector',
      name: 'Void Sector',
      icon: '🌌',
      minPower: 2.50,
      rewardFocus: 'keys',
      cashSecs: 40, shardShare: 0.004,
      baseCash: 5200,
      baseShards: 360,
      baseDust: 58,
      keyKind: 'legendary',   // 🤝 FUN-E: there is no 'epic' crate (the key was unusable)
      keyChance: 0.70,
      baseRobotXp: 165,
      desc: 'Uncharted rift yielding rare Crate Keys and elite Robot XP.',
    },
    {
      id: 'solar',
      name: 'Solar Corona',
      icon: '☀️',
      minPower: 4.50,
      rewardFocus: 'cash',
      cashSecs: 90, shardShare: 0.008,
      baseCash: 11000,
      baseShards: 720,
      baseDust: 105,
      keyKind: 'rare',
      keyChance: 0.75,
      baseRobotXp: 280,
      desc: 'Blazing plasma flares overflowing with superheated cash streams.',
    },
    {
      id: 'biolume_abyss',
      name: 'Biolume Abyss',
      icon: '🍄',
      minPower: 8.00,
      rewardFocus: 'dust',
      cashSecs: 60, shardShare: 0.010,
      baseCash: 22000,
      baseShards: 1400,
      baseDust: 210,
      keyKind: 'rare',
      keyChance: 0.80,
      baseRobotXp: 460,
      desc: 'Deep glowing caverns saturated with hyper-dense luminous Dust.',
    },
    {
      id: 'clockwork_nexus',
      name: 'Clockwork Nexus',
      icon: '⚙️',
      minPower: 13.50,
      rewardFocus: 'shards',
      cashSecs: 75, shardShare: 0.020,
      baseCash: 45000,
      baseShards: 2900,
      baseDust: 360,
      keyKind: 'legendary',
      keyChance: 0.82,
      baseRobotXp: 760,
      desc: 'Colossal brass gears grinding out massive Prison Mine Shard caches.',
    },
    {
      id: 'quantum_rift',
      name: 'Quantum Singularity',
      icon: '🌌',
      minPower: 22.00,
      rewardFocus: 'keys',
      cashSecs: 100, shardShare: 0.025,
      baseCash: 95000,
      baseShards: 6000,
      baseDust: 640,
      keyKind: 'legendary',
      keyChance: 0.90,
      baseRobotXp: 1300,
      desc: 'Apex space-time anomaly rich in Legendary Keys and supreme Robot XP.',
    },
  ];

  const BIOME_BY_ID = {};
  for (let i = 0; i < BIOMES.length; i++) BIOME_BY_ID[BIOMES[i].id] = BIOMES[i];

  const EXPEDITION_DURATIONS = {
    '15m': { key: '15m', label: '15 min',  ms: 15 * 60 * 1000,     rewardMult: 1.0,  xpMult: 1.0,  keyBonus: 0.00 },
    '1h':  { key: '1h',  label: '1 hour',  ms: 60 * 60 * 1000,     rewardMult: 3.4,  xpMult: 3.2,  keyBonus: 0.15 },
    '4h':  { key: '4h',  label: '4 hours', ms: 4 * 60 * 60 * 1000, rewardMult: 11.5, xpMult: 10.5, keyBonus: 0.35 },
  };
  const EXPEDITION_DURATION_KEYS = ['15m', '1h', '4h'];

  function biomeById(id) {
    return (typeof id === 'string' && Object.prototype.hasOwnProperty.call(BIOME_BY_ID, id))
      ? BIOME_BY_ID[id]
      : null;
  }

  function durationByKey(key) {
    return (typeof key === 'string' && Object.prototype.hasOwnProperty.call(EXPEDITION_DURATIONS, key))
      ? EXPEDITION_DURATIONS[key]
      : null;
  }

  function expeditionDurationMs(durationKey, ownedRd) {
    const dur = durationByKey(durationKey);
    if (!dur) return 0;
    const fx = rdEffects(ownedRd);
    return Math.max(1000, Math.round(dur.ms / Math.max(1, fx.expeditionSpeedMult)));
  }

  function expeditionTeamPower(robotInstances, robotsMod) {
    if (!Array.isArray(robotInstances) || robotInstances.length === 0) return 0;
    const mod = robotsMod || (typeof root !== 'undefined' && root.ROBOTS) || null;
    let total = 0;
    for (let i = 0; i < robotInstances.length; i++) {
      const bot = robotInstances[i];
      if (!bot || typeof bot !== 'object') continue;
      if (mod && typeof mod.powerOf === 'function') {
        total += mod.powerOf(bot);
      } else {
        const tier = Number.isInteger(bot.tier) ? Math.max(1, Math.min(3, bot.tier)) : 1;
        const tMult = tier === 3 ? 3.2 : tier === 2 ? 1.8 : 1.0;
        const base = Number.isFinite(Number(bot.basePower)) ? Number(bot.basePower) : 0.16;
        total += base * tMult;
      }
    }
    return Math.round(total * 10000) / 10000;
  }

  /* FUN-I: what a team of this power will bring back (middle of the range), for the Expeditions screen. The roll is ±8%.
     units = how many "reward units" the trip is worth; cash = the fixed amount, cashSecs = seconds of your income (the server pays by both). */
  const expUnits = (dur, power) => dur.rewardMult * (1 + Math.min(4.0, Math.sqrt(Math.max(0, Number(power) || 0)) * 0.85));
  function expeditionKeyChance(biome, dur, power) { return Math.min(1.0, biome.keyChance + dur.keyBonus + Math.min(0.20, Math.max(0, Number(power) || 0) * 0.04)); }
  function expeditionPreview(biomeId, durationKey, teamPower, rankCost) {
    const b = biomeById(biomeId), d = durationByKey(durationKey); if (!b || !d) return null;
    const u = expUnits(d, teamPower);
    return { units: u, cash: Math.round(b.baseCash * u), cashSecs: b.cashSecs * u, shards: Math.round(Math.max(b.baseShards, b.shardShare * (rankCost || 0)) * u),
      dust: Math.round(b.baseDust * u), keyKind: b.keyKind, keyChance: expeditionKeyChance(b, d, teamPower), robotXp: Math.max(5, Math.round(b.baseRobotXp * d.xpMult * (1 + Math.min(2.0, (Number(teamPower) || 0) * 0.25)))) };
  }

  function calcExpeditionRewards(biomeId, durationKey, teamPower, rng) {
    const biome = biomeById(biomeId);
    const dur = durationByKey(durationKey);
    if (!biome || !dur) return null;
    const rand = typeof rng === 'function' ? rng : Math.random;
    const pwr = Number.isFinite(Number(teamPower)) ? Math.max(0, Number(teamPower)) : 0;
    // Softly diminishing power multiplier so stronger spare teams always feel rewarding without exploding economy.
    const powerMult = 1 + Math.min(4.0, Math.sqrt(pwr) * 0.85);
    const variance = 0.92 + rand() * 0.16;

    const cash = Math.max(1, Math.round(biome.baseCash * dur.rewardMult * powerMult * variance));
    const shards = Math.max(1, Math.round(biome.baseShards * dur.rewardMult * powerMult * variance));
    const dust = Math.max(1, Math.round(biome.baseDust * dur.rewardMult * powerMult * variance));
    const robotXp = Math.max(5, Math.round(biome.baseRobotXp * dur.xpMult * (1 + Math.min(2.0, pwr * 0.25))));

    const keyProb = Math.min(1.0, biome.keyChance + dur.keyBonus + Math.min(0.20, pwr * 0.04));
    let keys = 0;
    if (rand() < keyProb) {
      keys = durationKey === '4h' && rand() < 0.35 ? 2 : 1;
    }

    return {
      biomeId: biome.id,
      durationKey: dur.key,
      cash,
      shards,
      dust,
      keyKind: biome.keyKind,
      keys,
      robotXp,
    };
  }

  // =========================================================================
  // 3. B29 / T37 — Small-Group Co-Op Tower Contracts (2–4 Players + Solo Path)
  // =========================================================================
  const COOP_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours
  const COOP_MAX_PLAYERS = 4;
  const COOP_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  const COOP_TIERS = {
    solo: {
      id: 'solo',
      name: 'Solo Contract',
      solo: true,
      maxPlayers: 1,
      goal: 10500,
      milestones: [
        { idx: 0, pct: 0.10, target: 1050,  rewards: { keyKind: 'common',    keys: 1, dust: 15,  stars: 0 } },
        { idx: 1, pct: 0.22, target: 2275,  rewards: { keyKind: 'rare',      keys: 1, dust: 30,  stars: 1 } },
        { idx: 2, pct: 0.33, target: 3500,  rewards: { keyKind: 'rare',      keys: 2, dust: 55,  stars: 2 } },
        { idx: 3, pct: 0.50, target: 5250,  rewards: { keyKind: 'rare',      keys: 3, dust: 85,  stars: 3 } },
        { idx: 4, pct: 0.71, target: 7500,  rewards: { keyKind: 'legendary', keys: 1, dust: 130, stars: 5 } },
        { idx: 5, pct: 1.00, target: 10500, rewards: { keyKind: 'legendary', keys: 2, dust: 195, stars: 8 } },
      ],
    },
    bronze: {
      id: 'bronze',
      name: 'Bronze Crew Contract',
      solo: false,
      maxPlayers: COOP_MAX_PLAYERS,
      goal: 30000,
      milestones: [
        { idx: 0, pct: 0.10, target: 3000,  rewards: { keyKind: 'common',    keys: 1, dust: 25,  stars: 0 } },
        { idx: 1, pct: 0.22, target: 6500,  rewards: { keyKind: 'rare',      keys: 1, dust: 50,  stars: 1 } },
        { idx: 2, pct: 0.33, target: 10000, rewards: { keyKind: 'legendary', keys: 1, dust: 90,  stars: 3 } },
        { idx: 3, pct: 0.50, target: 15000, rewards: { keyKind: 'rare',      keys: 3, dust: 140, stars: 5 } },
        { idx: 4, pct: 0.73, target: 22000, rewards: { keyKind: 'legendary', keys: 2, dust: 210, stars: 8 } },
        { idx: 5, pct: 1.00, target: 30000, rewards: { keyKind: 'legendary', keys: 3, dust: 310, stars: 12 } },
      ],
    },
    silver: {
      id: 'silver',
      name: 'Silver Crew Contract',
      solo: false,
      maxPlayers: COOP_MAX_PLAYERS,
      goal: 120000,
      milestones: [
        { idx: 0, pct: 0.10, target: 12000,  rewards: { keyKind: 'common',    keys: 2, dust: 45,  stars: 1 } },
        { idx: 1, pct: 0.22, target: 26000,  rewards: { keyKind: 'rare',      keys: 2, dust: 95,  stars: 2 } },
        { idx: 2, pct: 0.33, target: 40000,  rewards: { keyKind: 'legendary', keys: 2, dust: 160, stars: 5 } },
        { idx: 3, pct: 0.50, target: 60000,  rewards: { keyKind: 'rare',      keys: 4, dust: 245, stars: 8 } },
        { idx: 4, pct: 0.73, target: 88000,  rewards: { keyKind: 'legendary', keys: 3, dust: 360, stars: 13 } },
        { idx: 5, pct: 1.00, target: 120000, rewards: { keyKind: 'legendary', keys: 4, dust: 520, stars: 19 } },
      ],
    },
    gold: {
      id: 'gold',
      name: 'Gold Crew Contract',
      solo: false,
      maxPlayers: COOP_MAX_PLAYERS,
      goal: 450000,
      milestones: [
        { idx: 0, pct: 0.10, target: 45000,  rewards: { keyKind: 'rare',      keys: 2, dust: 80,  stars: 2 } },
        { idx: 1, pct: 0.22, target: 97500,  rewards: { keyKind: 'legendary', keys: 2, dust: 160, stars: 4 } },
        { idx: 2, pct: 0.33, target: 150000, rewards: { keyKind: 'mythic',    keys: 1, dust: 280, stars: 8 } },
        { idx: 3, pct: 0.50, target: 225000, rewards: { keyKind: 'legendary', keys: 3, dust: 420, stars: 13 } },
        { idx: 4, pct: 0.73, target: 330000, rewards: { keyKind: 'legendary', keys: 4, dust: 620, stars: 20 } },
        { idx: 5, pct: 1.00, target: 450000, rewards: { keyKind: 'legendary', keys: 6, dust: 900, stars: 30 } },
      ],
    },
  };
  const COOP_TIER_IDS = ['solo', 'bronze', 'silver', 'gold'];

  function coopTierById(tierId) {
    return (typeof tierId === 'string' && Object.prototype.hasOwnProperty.call(COOP_TIERS, tierId))
      ? COOP_TIERS[tierId]
      : null;
  }

  function makeContractCode(rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    let code = '';
    for (let i = 0; i < 6; i++) {
      const idx = Math.min(COOP_CODE_ALPHABET.length - 1, Math.floor(rand() * COOP_CODE_ALPHABET.length));
      code += COOP_CODE_ALPHABET[idx];
    }
    return code;
  }

  function coopMilestoneStatus(contract, playerId) {
    if (!contract || typeof contract !== 'object') return [];
    const tierDef = coopTierById(contract.tier);
    if (!tierDef) return [];
    const prog = Number.isFinite(Number(contract.progress)) ? Number(contract.progress) : 0;
    const claimedMap = (contract.claimed && playerId && contract.claimed[playerId]) ? contract.claimed[playerId] : {};
    return tierDef.milestones.map((m) => ({
      idx: m.idx,
      pct: m.pct,
      target: m.target,
      unlocked: prog >= m.target,
      claimed: Boolean(claimedMap[m.idx]),
      rewards: { ...m.rewards },
    }));
  }

  // =========================================================================
  // 4. B11 — Achievement "Polish" Multiplier (T12-safe, capped at +35%)
  // =========================================================================
  const POLISH_PER_ACH = 0.005;   // +0.5% per completed achievement tier
  const POLISH_MAX_BONUS = 0.35;  // Hard cap: +35% (max multiplier = 1.35)

  function countAchievements(achOrCount) {
    if (typeof achOrCount === 'number') {
      return Number.isFinite(achOrCount) && achOrCount > 0 ? Math.floor(achOrCount) : 0;
    }
    if (Array.isArray(achOrCount)) {
      return achOrCount.length;
    }
    if (achOrCount && typeof achOrCount === 'object') {
      let sum = 0;
      const keys = Object.keys(achOrCount);
      for (let i = 0; i < keys.length; i++) {
        const v = achOrCount[keys[i]];
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) sum += Math.floor(v);
        else if (v === true) sum += 1;
      }
      return sum;
    }
    return 0;
  }

  function polishBonus(achOrCount) {
    const n = countAchievements(achOrCount);
    const raw = Math.min(POLISH_MAX_BONUS, n * POLISH_PER_ACH);
    return Math.round(raw * 1000000) / 1000000;
  }

  function polishMult(achOrCount) {
    return Math.round((1 + polishBonus(achOrCount)) * 1000000) / 1000000;
  }

  // =========================================================================
  // 5. Default Player Empire State (old-save safe)
  // =========================================================================
  function newEmpire() {
    return {
      rd: {},
      samplesSpent: 0,
      bonusSamples: 0,
      expeditions: [],
      claimedExpIds: [],
      expCompleted: 0,
      coopId: null,
    };
  }

  const EMPIRE = {
    // R&D Tech Tree (B16/T38)
    ORE_PER_SAMPLE,
    CODEX_GILD_SAMPLES,
    CODEX_CHECKPOINT_SAMPLES,
    RD_NODES,
    RD_BY_ID,
    rdNodeById,
    rdCanBuy,
    rdEffects,
    codexSampleBudget,

    // Robot Biome Expeditions (B32)
    MAX_ACTIVE_EXPEDITIONS,
    MIN_ROBOTS_PER_EXP,
    MAX_ROBOTS_PER_EXP,
    BIOMES,
    BIOME_BY_ID,
    EXPEDITION_DURATIONS,
    EXPEDITION_DURATION_KEYS,
    biomeById,
    durationByKey,
    expeditionDurationMs,
    expeditionTeamPower,
    expeditionPreview,
    calcExpeditionRewards,

    // Co-Op Tower Contracts (B29/T37)
    COOP_DURATION_MS,
    COOP_MAX_PLAYERS,
    COOP_TIERS,
    COOP_TIER_IDS,
    coopTierById,
    makeContractCode,
    coopMilestoneStatus,

    // Achievement Polish Multiplier (B11)
    POLISH_PER_ACH,
    POLISH_MAX_BONUS,
    countAchievements,
    polishBonus,
    polishMult,

    // State factory
    newEmpire,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = EMPIRE;
  else root.EMPIRE = EMPIRE;
})(typeof globalThis !== 'undefined' ? globalThis : window);
