// 🤖 TOWER-WIDE ROBOT TEAM RULES (shared by server and client; global ROBOTS).
// Source of truth: TOWER-LOOP-DESIGN.md (Workers: robots) + TOWER-BUILD-INSTRUCTIONS.md (§2 Phase 3).
// Pure data & pure math: 5 rarities, 36 original robots across 10 floor themes + tower-wide ('all') elites,
// 3 -> 12 tower-wide slots (never 1/floor), tier merging (x1 / x1.8 / x3.2), Equip Best, and lobby conveyor rolls.
(function (root) {
  'use strict';

  const MIN_SLOTS = 3;
  const MAX_SLOTS = 12;
  const MAX_TIER = 3;
  const MERGE_COUNT = 3;
  const CONVEYOR_SIZE = 4;
  const CONVEYOR_TTL_MS = 45000;
  const DRAFT_EVERY_FLOORS = 3;
  const DRAFT_CHOICES = 3;

  // R49 Milestone Team Perk Cards (earned every 3 unlocked floors: Floors 3, 6, 9, …; stackable; survive prestige)
  const PERK_CARDS = [
    { id: 'overclocked_servos', name: 'Overclocked Servos', icon: '⚡', color: '#38bdf8',
      desc: '+15% Belt Speed across all floors', effect: { beltSpeed: 0.15 } },
    { id: 'golden_chassis', name: 'Golden Chassis', icon: '🏆', color: '#facc15',
      desc: '+20% All Floor Value', effect: { allValue: 0.20 } },
    { id: 'bargain_circuits', name: 'Bargain Circuits', icon: '🏷️', color: '#4ade80',
      desc: '−10% Robot Cost (up to −50%)', effect: { costDiscount: 0.10 } },
    { id: 'quantum_link', name: 'Quantum Link', icon: '🔗', color: '#a855f7',
      desc: '+25% Robot Synergy power', effect: { robotSynergy: 0.25 } },
    { id: 'lucky_scanner', name: 'Lucky Scanner', icon: '🍀', color: '#ec4899',
      desc: '+20% Rare/Epic Conveyor Odds', effect: { rareOdds: 0.20 } },
    { id: 'hyper_capacitors', name: 'Hyper Capacitors', icon: '🔋', color: '#f97316',
      desc: '+12% Prestige Mult bonus', effect: { prestigeBonus: 0.12 } },
    { id: 'fever_injector', name: 'Fever Injector', icon: '🔥', color: '#ef4444',
      desc: '+15% Fever Boost & +8% Belt Speed', effect: { feverBoost: 0.15, beltSpeed: 0.08 } },
    { id: 'mutation_prism', name: 'Mutation Prism', icon: '🌈', color: '#e879f9',
      desc: '+18% Mutation Power & +10% All Floor Value', effect: { mutationBonus: 0.18, allValue: 0.10 } },
    { id: 'expedition_compass', name: 'Expedition Compass', icon: '🧭', color: '#14b8a6',
      desc: '+20% Expedition Yield & +12% Rare/Epic Odds', effect: { expeditionBonus: 0.20, rareOdds: 0.12 } },
    { id: 'prestige_magnifier', name: 'Prestige Magnifier', icon: '🔮', color: '#8b5cf6',
      desc: '+18% Prestige Mult & +10% Robot Synergy', effect: { prestigeBonus: 0.18, robotSynergy: 0.10 } },
    { id: 'overdrive_capacitor', name: 'Overdrive Capacitor', icon: '⚙️', color: '#06b6d4',
      desc: '+20% Ability Power & +10% Belt Speed', effect: { abilityPower: 0.20, beltSpeed: 0.10 } },
    { id: 'golden_blueprint', name: 'Golden Blueprint', icon: '📐', color: '#eab308',
      desc: '+15% All Floor Value & −6% Robot Cost', effect: { allValue: 0.15, costDiscount: 0.06 } },
  ];
  const PERK_BY_ID = {};
  for (let i = 0; i < PERK_CARDS.length; i++) PERK_BY_ID[PERK_CARDS[i].id] = PERK_CARDS[i];

  function perkById(id) {
    return (typeof id === 'string' && Object.prototype.hasOwnProperty.call(PERK_BY_ID, id)) ? PERK_BY_ID[id] : null;
  }

  function cardTotals(cards) {
    const counts = {};
    let beltSpeed = 0, allValue = 0, costDiscount = 0, robotSynergy = 0, rareOdds = 0, prestigeBonus = 0;
    let feverBoost = 0, mutationBonus = 0, expeditionBonus = 0, abilityPower = 0, total = 0;
    if (Array.isArray(cards)) {
      for (let i = 0; i < cards.length; i++) {
        const def = perkById(cards[i]);
        if (!def) continue;
        counts[def.id] = (counts[def.id] || 0) + 1;
        total++;
        const e = def.effect || {};
        if (e.beltSpeed) beltSpeed += e.beltSpeed;
        if (e.allValue) allValue += e.allValue;
        if (e.costDiscount) costDiscount += e.costDiscount;
        if (e.robotSynergy) robotSynergy += e.robotSynergy;
        if (e.rareOdds) rareOdds += e.rareOdds;
        if (e.prestigeBonus) prestigeBonus += e.prestigeBonus;
        if (e.feverBoost) feverBoost += e.feverBoost;
        if (e.mutationBonus) mutationBonus += e.mutationBonus;
        if (e.expeditionBonus) expeditionBonus += e.expeditionBonus;
        if (e.abilityPower) abilityPower += e.abilityPower;
      }
    }
    return {
      beltSpeed: Math.round(beltSpeed * 10000) / 10000,
      allValue: Math.round(allValue * 10000) / 10000,
      costDiscount: Math.min(0.5, Math.round(costDiscount * 10000) / 10000),
      robotSynergy: Math.round(robotSynergy * 10000) / 10000,
      rareOdds: Math.round(rareOdds * 10000) / 10000,
      prestigeBonus: Math.round(prestigeBonus * 10000) / 10000,
      feverBoost: Math.round(feverBoost * 10000) / 10000,
      mutationBonus: Math.round(mutationBonus * 10000) / 10000,
      expeditionBonus: Math.round(expeditionBonus * 10000) / 10000,
      abilityPower: Math.round(abilityPower * 10000) / 10000,
      counts,
      total,
    };
  }

  function conveyorCostFor(baseCost, cards, costMult) {
    const base = Math.max(0, Number(baseCost) || 0);
    const disc = cardTotals(cards).costDiscount;
    const cm = (typeof costMult === 'number' && Number.isFinite(costMult) && costMult > 0) ? costMult : 1;
    return Math.max(1, Math.round(base * (1 - disc) * cm));
  }

  function rollDraftChoices(rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const pool = PERK_CARDS.map((c) => c.id);
    const out = [];
    const n = Math.min(DRAFT_CHOICES, pool.length);
    for (let i = 0; i < n; i++) {
      const idx = Math.min(pool.length - 1, Math.floor(rand() * pool.length));
      out.push(pool.splice(idx, 1)[0]);
    }
    return out;
  }

  // Costs to unlock slots 4 through 12 (index = currentSlots - 3).
  const SLOT_COSTS = [
    500,     // Slot 4
    1200,    // Slot 5
    2800,    // Slot 6
    6500,    // Slot 7
    15000,   // Slot 8
    35000,   // Slot 9
    80000,   // Slot 10
    180000,  // Slot 11
    400000,  // Slot 12
  ];

  // Tier scaling via 3-of-a-kind merging: Tier 1 = x1, Tier 2 = x1.8, Tier 3 = x3.2.
  const TIER_MULTS = { 1: 1.0, 2: 1.8, 3: 3.2 };

  const THEME_IDS = [
    'foundry', 'crystal', 'arcade', 'garden', 'ice',
    'quantum', 'magma', 'biolume', 'clockwork', 'cyber',
  ];

  // 5 Rarities with drop weights summing to 100 (55% / 27% / 12% / 5% / 1%).
  const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary', 'mythic'];
  const RARITIES = {
    common:    { id: 'common',    name: 'Common',    weight: 55, chance: 0.55, color: '#94a3b8', icon: '⚙️', basePower: 0.16, costBase: 120 },
    rare:      { id: 'rare',      name: 'Rare',      weight: 27, chance: 0.27, color: '#38bdf8', icon: '🔷', basePower: 0.38, costBase: 350 },
    epic:      { id: 'epic',      name: 'Epic',      weight: 12, chance: 0.12, color: '#a855f7', icon: '💜', basePower: 0.80, costBase: 950 },
    legendary: { id: 'legendary', name: 'Legendary', weight: 5,  chance: 0.05, color: '#f59e0b', icon: '🌟', basePower: 1.70, costBase: 2600 },
    mythic:    { id: 'mythic',    name: 'Mythic',    weight: 1,  chance: 0.01, color: '#fb7185', icon: '👑', basePower: 3.80, costBase: 8500 },
  };
  const TOTAL_WEIGHT = RARITY_ORDER.reduce((sum, k) => sum + RARITIES[k].weight, 0);

  // 36 distinct robots across all 10 themes (foundry, crystal, arcade, garden, ice, quantum, magma, biolume, clockwork, cyber) + tower-wide ('all') elites.
  // basePower is the additive multiplier bonus at Tier 1 (e.g. 0.16 = +16% income on matching floors).
  const CATALOG = [
    // --- Common (10: one starter specialist per theme) ---
    { id: 'smelter_bot',      name: 'Smelter Bot',      theme: 'foundry',   rarity: 'common',    icon: '🤖', basePower: 0.16, cost: 120,
      desc: 'Stokes Foundry belts and speeds up iron pours.' },
    { id: 'prism_drone',      name: 'Prism Drone',      theme: 'crystal',   rarity: 'common',    icon: '🛸', basePower: 0.16, cost: 125,
      desc: 'Aligns refraction lenses across Crystal Lab chambers.' },
    { id: 'pixel_unit',       name: 'Pixel Unit',       theme: 'arcade',    rarity: 'common',    icon: '👾', basePower: 0.16, cost: 130,
      desc: 'Keeps Neon Arcade cabinets humming at peak combo.' },
    { id: 'sprout_bot',       name: 'Sprout Bot',       theme: 'garden',    rarity: 'common',    icon: '🌱', basePower: 0.16, cost: 125,
      desc: 'Mists Sky Garden planters on an exact solar rhythm.' },
    { id: 'cryo_droid',       name: 'Cryo Droid',       theme: 'ice',       rarity: 'common',    icon: '🧊', basePower: 0.16, cost: 130,
      desc: 'Stabilizes sub-zero rails inside the Ice Vault.' },
    { id: 'quark_core',       name: 'Quark Core',       theme: 'quantum',   rarity: 'common',    icon: '⚛️', basePower: 0.17, cost: 140,
      desc: 'Calibrates particle emitters on Quantum floors.' },
    { id: 'ember_drone',      name: 'Ember Drone',      theme: 'magma',     rarity: 'common',    icon: '🌋', basePower: 0.17, cost: 135,
      desc: 'Skims lava ducts to keep Magma Forge crucibles flowing.' },
    { id: 'spore_glider',     name: 'Spore Glider',     theme: 'biolume',   rarity: 'common',    icon: '🍄', basePower: 0.17, cost: 135,
      desc: 'Cultivates glowing spores along Biolume Reef trays.' },
    { id: 'cog_tinker',       name: 'Cog Tinker',       theme: 'clockwork', rarity: 'common',    icon: '⚙️', basePower: 0.17, cost: 140,
      desc: 'Winds brass mainsprings on Clockwork Spire belts.' },
    { id: 'neon_courier',     name: 'Neon Courier',     theme: 'cyber',     rarity: 'common',    icon: '💾', basePower: 0.18, cost: 145,
      desc: 'Routes data-packets along high-speed Cyber Grid rails.' },

    // --- Rare (9: eight theme upgrades + one tower-wide scout) ---
    { id: 'slag_hauler',      name: 'Slag Hauler',      theme: 'foundry',   rarity: 'rare',      icon: '🦾', basePower: 0.38, cost: 340,
      desc: 'Heavy-duty Foundry loader that doubles ingot throughput.' },
    { id: 'facet_scanner',    name: 'Facet Scanner',    theme: 'crystal',   rarity: 'rare',      icon: '💎', basePower: 0.38, cost: 350,
      desc: 'Grades raw gems for maximum Crystal Lab harvest value.' },
    { id: 'synth_hopper',     name: 'Synth Hopper',     theme: 'arcade',    rarity: 'rare',      icon: '🕹️', basePower: 0.38, cost: 360,
      desc: 'Syncs light banks to boost Neon Arcade payouts.' },
    { id: 'pollen_drone',     name: 'Pollen Drone',     theme: 'garden',    rarity: 'rare',      icon: '🐝', basePower: 0.38, cost: 350,
      desc: 'Cross-pollinates rare blooms throughout Sky Garden.' },
    { id: 'relay_scout',      name: 'Relay Scout',      theme: 'all',       rarity: 'rare',      icon: '📡', basePower: 0.32, cost: 420,
      desc: 'Links elevator telemetry to boost every floor in the tower.' },
    { id: 'basalt_crusher',   name: 'Basalt Crusher',   theme: 'magma',     rarity: 'rare',      icon: '🪨', basePower: 0.40, cost: 375,
      desc: 'Pulverizes volcanic slag into high-grade Magma ingots.' },
    { id: 'coral_harvester',  name: 'Coral Harvester',  theme: 'biolume',   rarity: 'rare',      icon: '🪸', basePower: 0.40, cost: 380,
      desc: 'Extracts luminescent nectar from deep Biolume vats.' },
    { id: 'pendulum_warden',  name: 'Pendulum Warden',  theme: 'clockwork', rarity: 'rare',      icon: '🕰️', basePower: 0.41, cost: 390,
      desc: 'Locks Clockwork escapements into ultra-precise payout ticks.' },
    { id: 'holo_slicer',      name: 'Holo Slicer',      theme: 'cyber',     rarity: 'rare',      icon: '📟', basePower: 0.42, cost: 410,
      desc: 'Compresses holo-credits for bigger Cyber Grid payouts.' },

    // --- Epic (9: six theme specialists + three tower-wide commanders) ---
    { id: 'glacier_mech',       name: 'Glacier Mech',       theme: 'ice',       rarity: 'epic', icon: '❄️', basePower: 0.80, cost: 950,
      desc: 'Deep-freeze walker that supercools Ice Vault collectors.' },
    { id: 'flux_weaver',        name: 'Flux Weaver',        theme: 'quantum',   rarity: 'epic', icon: '🌀', basePower: 0.82, cost: 1000,
      desc: 'Entangles Quantum lines for synchronized payout surges.' },
    { id: 'tower_marshal',      name: 'Tower Marshal',      theme: 'all',       rarity: 'epic', icon: '🛡️', basePower: 0.72, cost: 1150,
      desc: 'Coordinates logistics across every themed floor at once.' },
    { id: 'caldera_colossus',   name: 'Caldera Colossus',   theme: 'magma',     rarity: 'epic', icon: '☄️', basePower: 0.84, cost: 1020,
      desc: 'Superheats Magma Forge lines with tectonic pressure surges.' },
    { id: 'abyssal_leviathan',  name: 'Abyssal Leviathan',  theme: 'biolume',   rarity: 'epic', icon: '🪼', basePower: 0.85, cost: 1050,
      desc: 'Synchronizes bioluminescent pulses across reef collectors.' },
    { id: 'chronos_automaton',  name: 'Chronos Automaton',  theme: 'clockwork', rarity: 'epic', icon: '⏳', basePower: 0.86, cost: 1080,
      desc: 'Bends gear ratios to accelerate every Clockwork assembly.' },
    { id: 'mainframe_sentinel', name: 'Mainframe Sentinel', theme: 'cyber',     rarity: 'epic', icon: '🖥️', basePower: 0.88, cost: 1120,
      desc: 'Overclocks neural buses across every Cyber Grid floor.' },
    { id: 'overseer_nexus',     name: 'Overseer Nexus',     theme: 'all',       rarity: 'epic', icon: '🛰️', basePower: 0.76, cost: 1200,
      desc: 'Relays orbital telemetry to optimize every tower floor.' },
    { id: 'vanguard_architect', name: 'Vanguard Architect', theme: 'all',       rarity: 'epic', icon: '🏛️', basePower: 0.78, cost: 1250,
      desc: 'Auto-tunes blueprints across all 10 themed floor lines.' },

    // --- Legendary (4: one Foundry titan + three tower-wide primes) ---
    { id: 'forge_titan',      name: 'Forge Titan',      theme: 'foundry', rarity: 'legendary', icon: '🔥', basePower: 1.75, cost: 2600,
      desc: 'Colossal molten-core walker built to dominate the Foundry.' },
    { id: 'aegis_prime',      name: 'Aegis Prime',      theme: 'all',     rarity: 'legendary', icon: '⚡', basePower: 1.55, cost: 3200,
      desc: 'Overcharges the entire tower grid with resonant power.' },
    { id: 'solar_sovereign',  name: 'Solar Sovereign',  theme: 'all',     rarity: 'legendary', icon: '☀️', basePower: 1.65, cost: 3400,
      desc: 'Channels radiant fusion energy through the entire tower.' },
    { id: 'astral_paragon',   name: 'Astral Paragon',   theme: 'all',     rarity: 'legendary', icon: '🌠', basePower: 1.85, cost: 3800,
      desc: 'Harnesses starlight harmonics for massive tower-wide yield.' },

    // --- Mythic (4: tower-wide apex elites) ---
    { id: 'omega_mech',        name: 'Omega Mech',        theme: 'all', rarity: 'mythic', icon: '👑', basePower: 3.60, cost: 8500,
      desc: 'Mythic flagship automaton revered across every prestige.' },
    { id: 'singularity_core',  name: 'Singularity Core',  theme: 'all', rarity: 'mythic', icon: '🌌', basePower: 4.20, cost: 11000,
      desc: 'Bends tower-wide production into an unstoppable cascade.' },
    { id: 'celestial_emperor', name: 'Celestial Emperor', theme: 'all', rarity: 'mythic', icon: '🔱', basePower: 4.50, cost: 12500,
      desc: 'Commands cosmic logistics across every prestige cycle.' },
    { id: 'infinity_engine',   name: 'Infinity Engine',   theme: 'all', rarity: 'mythic', icon: '♾️', basePower: 4.80, cost: 14000,
      desc: 'Perpetual prestige core that compounds all tower output.' },
  ];

  const BY_ID = {};
  const BY_RARITY = {};
  for (let i = 0; i < RARITY_ORDER.length; i++) BY_RARITY[RARITY_ORDER[i]] = [];
  for (let i = 0; i < CATALOG.length; i++) {
    const r = CATALOG[i];
    BY_ID[r.id] = r;
    if (BY_RARITY[r.rarity]) BY_RARITY[r.rarity].push(r);
  }

  function robotById(id) {
    return (typeof id === 'string' && Object.prototype.hasOwnProperty.call(BY_ID, id)) ? BY_ID[id] : null;
  }

  function nextSlotCost(slots) {
    const cur = Number.isInteger(slots) ? slots : MIN_SLOTS;
    if (cur >= MAX_SLOTS) return null;
    const idx = Math.max(0, cur - MIN_SLOTS);
    return idx < SLOT_COSTS.length ? SLOT_COSTS[idx] : null;
  }

  // Effective additive power boost for a robot instance { id, tier }.
  // Tier 1 = x1, Tier 2 = x1.8, Tier 3 = x3.2.
  function powerOf(inst) {
    if (!inst || typeof inst !== 'object') return 0;
    const def = robotById(inst.id);
    if (!def) return 0;
    const rawTier = Number(inst.tier);
    const tier = Number.isInteger(rawTier) ? Math.max(1, Math.min(MAX_TIER, rawTier)) : 1;
    const mult = TIER_MULTS[tier] || 1;
    return Math.round(def.basePower * mult * 10000) / 10000;
  }

  // Resolve equipped robot instances from either an array of instances or a { inv, equipped } state object.
  function resolveTeamInstances(team) {
    if (!team) return [];
    if (Array.isArray(team)) return team;
    if (Array.isArray(team.inv) && Array.isArray(team.equipped)) {
      const byUid = new Map();
      for (let i = 0; i < team.inv.length; i++) {
        const it = team.inv[i];
        if (it && typeof it.uid === 'string') byUid.set(it.uid, it);
      }
      const out = [];
      for (let i = 0; i < team.equipped.length; i++) {
        const inst = byUid.get(team.equipped[i]);
        if (inst) out.push(inst);
      }
      return out;
    }
    return [];
  }

  // Total income multiplier contributed by equipped team (+ R49 perk cards) to a given themeId.
  // Returns >= 1 (e.g. 1.0 with no matching robots/cards, 1.16 with +16%, 4.6 with +360%).
  function teamMult(team, themeId) {
    const list = resolveTeamInstances(team);
    const target = typeof themeId === 'string' && themeId ? themeId : 'all';
    let bonus = 0;
    for (let i = 0; i < list.length; i++) {
      const inst = list[i];
      const def = inst && robotById(inst.id);
      if (!def) continue;
      if (def.theme === 'all' || (target !== 'all' && def.theme === target)) {
        bonus += powerOf(inst);
      }
    }
    const cards = (team && !Array.isArray(team) && Array.isArray(team.cards)) ? team.cards : null;
    if (!cards || !cards.length) {
      return Math.round((1 + bonus) * 10000) / 10000;
    }
    const ct = cardTotals(cards);
    const boostedBonus = bonus * (1 + ct.robotSynergy);
    const mult = (1 + boostedBonus) * (1 + ct.allValue) * (1 + ct.beltSpeed) * (1 + ct.prestigeBonus);
    return Math.round(mult * 10000) / 10000;
  }

  // Picks the optimal `maxSlots` robot instance UIDs sorted by highest power (zero inventory chores).
  // Optional `themeId` gives matching-theme and 'all' robots priority when optimizing for a specific floor.
  function equipBest(inv, maxSlots, themeId) {
    if (!Array.isArray(inv) || inv.length === 0) return [];
    const cap = Math.max(0, Math.min(MAX_SLOTS, Number.isInteger(maxSlots) ? maxSlots : MIN_SLOTS));
    if (cap === 0) return [];
    const target = typeof themeId === 'string' && themeId && themeId !== 'all' ? themeId : null;

    const scored = [];
    const seen = new Set();
    for (let i = 0; i < inv.length; i++) {
      const inst = inv[i];
      if (!inst || typeof inst.uid !== 'string' || !inst.uid || seen.has(inst.uid)) continue;
      const def = robotById(inst.id);
      if (!def) continue;
      seen.add(inst.uid);
      const pwr = powerOf(inst);
      const applies = !target || def.theme === 'all' || def.theme === target;
      scored.push({
        uid: inst.uid,
        effPower: applies ? pwr : 0,
        rawPower: pwr,
        isAll: def.theme === 'all' ? 1 : 0,
        tier: inst.tier || 1,
      });
    }

    scored.sort((a, b) =>
      (b.effPower - a.effPower) ||
      (b.rawPower - a.rawPower) ||
      (b.isAll - a.isAll) ||
      (b.tier - a.tier) ||
      (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0)
    );

    return scored.slice(0, cap).map((s) => s.uid);
  }

  // Groups 3+ identical (id, tier < MAX_TIER) robots ready to merge into tier + 1.
  function findMergeable(inv) {
    if (!Array.isArray(inv) || inv.length < MERGE_COUNT) return [];
    const buckets = new Map();
    for (let i = 0; i < inv.length; i++) {
      const inst = inv[i];
      if (!inst || typeof inst.uid !== 'string' || !robotById(inst.id)) continue;
      const tier = Number.isInteger(inst.tier) ? inst.tier : 1;
      if (tier < 1 || tier >= MAX_TIER) continue;
      const key = inst.id + ':' + tier;
      let b = buckets.get(key);
      if (!b) {
        b = { id: inst.id, tier, nextTier: tier + 1, uids: [] };
        buckets.set(key, b);
      }
      b.uids.push(inst.uid);
    }

    const groups = [];
    buckets.forEach((b) => {
      if (b.uids.length >= MERGE_COUNT) {
        groups.push({
          id: b.id,
          tier: b.tier,
          nextTier: b.nextTier,
          count: b.uids.length,
          mergesPossible: Math.floor(b.uids.length / MERGE_COUNT),
          uids: b.uids.slice(),
        });
      }
    });

    groups.sort((a, b) => powerOf({ id: b.id, tier: b.nextTier }) - powerOf({ id: a.id, tier: a.nextTier }));
    return groups;
  }

  function rollRarity(rng, rareOddsBonus) {
    const bonus = (typeof rareOddsBonus === 'number' && Number.isFinite(rareOddsBonus) && rareOddsBonus > 0) ? rareOddsBonus : 0;
    let totalW = TOTAL_WEIGHT;
    const weights = {};
    if (bonus > 0) {
      totalW = 0;
      for (let i = 0; i < RARITY_ORDER.length; i++) {
        const k = RARITY_ORDER[i];
        const w = (k === 'rare' || k === 'epic') ? RARITIES[k].weight * (1 + bonus) : RARITIES[k].weight;
        weights[k] = w;
        totalW += w;
      }
    }
    const r = (typeof rng === 'function' ? rng : Math.random)() * totalW;
    let acc = 0;
    for (let i = 0; i < RARITY_ORDER.length; i++) {
      const key = RARITY_ORDER[i];
      acc += bonus > 0 ? weights[key] : RARITIES[key].weight;
      if (r < acc) return key;
    }
    return RARITY_ORDER[RARITY_ORDER.length - 1];
  }

  let _conveyorSeq = 0;

  // Generates a live Lobby Robot Conveyor offer { cid, id, rarity, cost, expiresAt, ... }.
  function rollConveyor(rng, now, rareOddsBonus) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const tNow = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
    const rarity = rollRarity(rand, rareOddsBonus);
    const pool = BY_RARITY[rarity] && BY_RARITY[rarity].length ? BY_RARITY[rarity] : CATALOG;
    const idx = Math.min(pool.length - 1, Math.floor(rand() * pool.length));
    const def = pool[idx];
    _conveyorSeq = (_conveyorSeq + 1) % 1000000;
    const suffix = Math.floor(rand() * 0xffff).toString(16).padStart(4, '0');
    return {
      cid: 'c_' + tNow.toString(36) + '_' + _conveyorSeq + '_' + suffix,
      id: def.id,
      name: def.name,
      rarity: def.rarity,
      theme: def.theme,
      icon: def.icon,
      power: powerOf({ id: def.id, tier: 1 }),
      cost: def.cost,
      expiresAt: tNow + CONVEYOR_TTL_MS,
    };
  }

  // B13/T33 Active Robot Cooldown Abilities (triggered from HUD dock #padsAbilityBar / hotkeys Z, X, V).
  const ABILITY_ORDER = ['overclock', 'appraise', 'bargain'];
  const ABILITIES = {
    overclock: {
      id: 'overclock',
      name: 'Overclock',
      icon: '⚡',
      hotkey: 'Z',
      color: '#38bdf8',
      desc: '×2.5 speed for 20s',
      reqText: 'Equip ≥1 robot',
      durMs: 20000,
      cdMs: 180000,
      speedMult: 2.5,
      valueMult: 1,
      costMult: 1,
    },
    appraise: {
      id: 'appraise',
      name: 'Appraise',
      icon: '💎',
      hotkey: 'X',
      color: '#facc15',
      desc: '×2.0 value for 30s',
      reqText: 'Equip ≥2 robots or own ≥1 Rare+',
      durMs: 30000,
      cdMs: 300000,
      speedMult: 1,
      valueMult: 2.0,
      costMult: 1,
    },
    bargain: {
      id: 'bargain',
      name: 'Bargain',
      icon: '🏷️',
      hotkey: 'V',
      color: '#4ade80',
      desc: '−25% pad, slot & conveyor costs for 25s',
      reqText: 'Equip ≥3 robots or own ≥1 Epic+',
      durMs: 25000,
      cdMs: 420000,
      speedMult: 1,
      valueMult: 1,
      costMult: 0.75,
    },
  };

  function abilityById(id) {
    return (typeof id === 'string' && Object.prototype.hasOwnProperty.call(ABILITIES, id)) ? ABILITIES[id] : null;
  }

  function abilityUnlocked(r, id) {
    if (!r || !abilityById(id)) return false;
    const eq = resolveTeamInstances(r);
    const eqCount = eq.length;
    if (id === 'overclock') return eqCount >= 1;
    let maxRarity = -1;
    const pool = Array.isArray(r.inv) ? r.inv : eq;
    for (let i = 0; i < pool.length; i++) {
      const def = pool[i] && robotById(pool[i].id);
      if (!def) continue;
      const rank = RARITY_ORDER.indexOf(def.rarity);
      if (rank > maxRarity) maxRarity = rank;
    }
    if (id === 'appraise') return eqCount >= 2 || maxRarity >= 1; // Rare+ (rank >= 1)
    if (id === 'bargain') return eqCount >= 3 || maxRarity >= 2;  // Epic+ (rank >= 2)
    return false;
  }

  function abilityStatus(r, now) {
    const tNow = (typeof now === 'number' && Number.isFinite(now)) ? now : Date.now();
    const abMap = (r && r.abilities && typeof r.abilities === 'object') ? r.abilities : {};
    const out = {};
    for (let i = 0; i < ABILITY_ORDER.length; i++) {
      const id = ABILITY_ORDER[i];
      const def = ABILITIES[id];
      const st = (abMap[id] && typeof abMap[id] === 'object') ? abMap[id] : {};
      const endsAt = Number.isFinite(Number(st.endsAt)) ? Number(st.endsAt) : 0;
      const cdUntil = Number.isFinite(Number(st.cdUntil)) ? Number(st.cdUntil) : 0;
      const uses = Number.isInteger(Number(st.uses)) && Number(st.uses) >= 0 ? Number(st.uses) : 0;
      const unlocked = abilityUnlocked(r, id);
      const active = endsAt > tNow;
      const remMs = Math.max(0, endsAt - tNow);
      const cdRemMs = Math.max(0, cdUntil - tNow);
      out[id] = {
        id: def.id,
        name: def.name,
        icon: def.icon,
        hotkey: def.hotkey,
        color: def.color,
        desc: def.desc,
        reqText: def.reqText,
        durMs: def.durMs,
        cdMs: def.cdMs,
        unlocked,
        active,
        ready: unlocked && !active && cdRemMs <= 0,
        endsAt,
        cdUntil,
        remMs,
        cdRemMs,
        uses,
      };
    }
    return out;
  }

  function abilityMults(r, now) {
    const tNow = (typeof now === 'number' && Number.isFinite(now)) ? now : Date.now();
    const abMap = (r && r.abilities && typeof r.abilities === 'object') ? r.abilities : {};
    let speedMult = 1;
    let valueMult = 1;
    let costMult = 1;
    const activeIds = [];
    for (let i = 0; i < ABILITY_ORDER.length; i++) {
      const id = ABILITY_ORDER[i];
      const st = abMap[id];
      if (st && Number(st.endsAt) > tNow) {
        const def = ABILITIES[id];
        speedMult *= def.speedMult;
        valueMult *= def.valueMult;
        costMult *= def.costMult;
        activeIds.push(id);
      }
    }
    return {
      speedMult: Math.round(speedMult * 10000) / 10000,
      valueMult: Math.round(valueMult * 10000) / 10000,
      costMult: Math.round(costMult * 10000) / 10000,
      activeIds,
    };
  }

  function newRobots() {
    return { slots: MIN_SLOTS, inv: [], equipped: [], cards: [], pendingDraft: null, draftsClaimed: 0, abilities: {} };
  }

  const ROBOTS = {
    MIN_SLOTS, MAX_SLOTS, MAX_TIER, MERGE_COUNT,
    CONVEYOR_SIZE, CONVEYOR_TTL_MS,
    DRAFT_EVERY_FLOORS, DRAFT_CHOICES,
    PERK_CARDS, PERK_BY_ID,
    ABILITY_ORDER, ABILITIES,
    SLOT_COSTS, THEME_IDS,
    RARITY_ORDER, RARITIES, CATALOG, BY_ID, BY_RARITY,
    robotById, perkById, cardTotals, conveyorCostFor, rollDraftChoices,
    abilityById, abilityUnlocked, abilityStatus, abilityMults,
    nextSlotCost, powerOf, teamMult, equipBest, findMergeable,
    rollRarity, rollConveyor, newRobots,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = ROBOTS;
  else root.ROBOTS = ROBOTS;
})(typeof globalThis !== 'undefined' ? globalThis : window);
