// 🏙️ SKYLINE SECOND PRESTIGE LAYER & RELICS (B10 — shared by server and client; UMD global SKYLINE).
// Unlocks at P8 + Floor 100. Awards permanent Relics while preserving Robots, Perk Cards, R&D,
// Achievements, Prestige Shop (p.shop), and Cosmetics.
(function (root) {
  'use strict';

  const MIN_PRESTIGE = 8;
  const MIN_FLOORS = 100;
  const MAX_INCOME_MULT = 5.0;
  const BLUEPRINT_MEMORY_SKIP = 3;

  function round4(n) {
    return Math.round(n * 10000) / 10000;
  }

  // ---------------- 10 Permanent Relics ----------------
  const RELICS = [
    {
      id: 'skyline_spire',
      name: 'Skyline Spire',
      icon: '🗼',
      maxLevel: 8,
      baseCost: 2,
      costStep: 2,
      desc: '+50% tower income multiplier per level (max 8, capped at x5.0).',
    },
    {
      id: 'blueprint_memory',
      name: 'Blueprint Memory',
      icon: '📐',
      maxLevel: 1,
      baseCost: 3,
      costStep: 0,
      desc: 'Start every Skyline run with Auto-Build unlocked and Floor Skip 3.',
    },
    {
      id: 'mythic_magnet',
      name: 'Mythic Magnet',
      icon: '🧲',
      maxLevel: 3,
      baseCost: 3,
      costStep: 3,
      desc: '+50% Legendary & Mythic robot weight per level (max 3).',
    },
    {
      id: 'chrono_core',
      name: 'Chrono Core',
      icon: '⏳',
      maxLevel: 2,
      baseCost: 4,
      costStep: 4,
      desc: '+1 Robot Expedition slot and -20% expedition duration per level (max 2).',
    },
    {
      id: 'relic_showcase',
      name: 'Relic Showcase',
      icon: '👑',
      maxLevel: 1,
      baseCost: 5,
      costStep: 0,
      desc: 'Unlocks the Skyline Penthouse spire trim and permanent Crown badge.',
    },
    {
      id: 'eternal_fever',
      name: 'Eternal Fever',
      icon: '🔥',
      maxLevel: 3,
      baseCost: 3,
      costStep: 3,
      desc: '+15s Fever duration per level (max 3).',
    },
    {
      id: 'quantum_vault',
      name: 'Quantum Vault',
      icon: '🏦',
      maxLevel: 4,
      baseCost: 2,
      costStep: 2,
      desc: '+15% offline earnings cap & rate per level (max 4).',
    },
    {
      id: 'mastery_crown',
      name: 'Mastery Crown',
      icon: '🎓',
      maxLevel: 4,
      baseCost: 3,
      costStep: 3,
      desc: '+25% Mastery XP gain per level (max 4).',
    },
    {
      id: 'titan_conduit',
      name: 'Titan Conduit',
      icon: '⚡',
      maxLevel: 3,
      baseCost: 4,
      costStep: 4,
      desc: '+10% side-mode cap bonus per level (max 3).',
    },
    {
      id: 'fortune_prism',
      name: 'Fortune Prism',
      icon: '🔮',
      maxLevel: 3,
      baseCost: 4,
      costStep: 4,
      desc: '+1 free Spin Token on every Prestige per level (max 3).',
    },
  ];

  const RELIC_IDS = RELICS.map((r) => r.id);
  const RELIC_BY_ID = {};
  for (let i = 0; i < RELICS.length; i++) {
    RELIC_BY_ID[RELICS[i].id] = RELICS[i];
  }

  function relicById(id) {
    return (typeof id === 'string' && Object.prototype.hasOwnProperty.call(RELIC_BY_ID, id))
      ? RELIC_BY_ID[id]
      : null;
  }

  function relicLevel(shop, id) {
    const def = relicById(id);
    if (!def || !shop || typeof shop !== 'object') return 0;
    const raw = Number(shop[id]);
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    return Math.min(def.maxLevel, Math.floor(raw));
  }

  function relicCost(id, currentLevel) {
    const def = relicById(id);
    if (!def) return null;
    const lvl = (typeof currentLevel === 'number' && Number.isFinite(currentLevel) && currentLevel >= 0)
      ? Math.floor(currentLevel)
      : 0;
    if (lvl >= def.maxLevel) return null;
    return def.baseCost + lvl * def.costStep;
  }

  // ---------------- Threshold & Relic Formula ----------------
  function canAscend(prestige, unlockedFloors) {
    const p = (typeof prestige === 'number' && Number.isFinite(prestige)) ? prestige : 0;
    const f = (typeof unlockedFloors === 'number' && Number.isFinite(unlockedFloors)) ? unlockedFloors : 0;
    return p >= MIN_PRESTIGE && f >= MIN_FLOORS;
  }

  function relicsFor(prestige, unlockedFloors) {
    const p = (typeof prestige === 'number' && Number.isFinite(prestige) && prestige > 0) ? prestige : 0;
    const f = (typeof unlockedFloors === 'number' && Number.isFinite(unlockedFloors) && unlockedFloors > 0) ? unlockedFloors : 0;
    return Math.max(1, Math.floor(Math.pow(Math.max(0, p - 6), 1.35) + Math.floor(f / 25)));
  }

  // ---------------- Pure Relic Effects & Income Multiplier ----------------
  function relicEffects(shop) {
    const spireLevel = relicLevel(shop, 'skyline_spire');
    const blueprintLevel = relicLevel(shop, 'blueprint_memory');
    const magnetLevel = relicLevel(shop, 'mythic_magnet');
    const chronoLevel = relicLevel(shop, 'chrono_core');
    const showcaseLevel = relicLevel(shop, 'relic_showcase');
    const feverLevel = relicLevel(shop, 'eternal_fever');
    const vaultLevel = relicLevel(shop, 'quantum_vault');
    const masteryLevel = relicLevel(shop, 'mastery_crown');
    const conduitLevel = relicLevel(shop, 'titan_conduit');
    const prismLevel = relicLevel(shop, 'fortune_prism');

    const incomeMultVal = Math.min(MAX_INCOME_MULT, round4(1 + 0.5 * spireLevel));
    return {
      incomeMult: incomeMultVal,
      spireLevel,
      blueprintMemory: blueprintLevel >= 1,
      startAutoBuild: blueprintLevel >= 1,
      startSkipFloors: blueprintLevel >= 1 ? BLUEPRINT_MEMORY_SKIP : 0,
      mythicMagnetLevel: magnetLevel,
      legendaryMythicWeightMult: round4(1 + 0.5 * magnetLevel),
      chronoCoreLevel: chronoLevel,
      extraExpeditionSlots: chronoLevel,
      expeditionDurationMult: round4(Math.max(0.5, 1 - 0.2 * chronoLevel)),
      relicShowcase: showcaseLevel >= 1,
      spireTrim: showcaseLevel >= 1,
      crownBadge: showcaseLevel >= 1,
      eternalFeverLevel: feverLevel,
      feverDurationBonusSec: 15 * feverLevel,
      quantumVaultLevel: vaultLevel,
      offlineCapMult: round4(1 + 0.15 * vaultLevel),
      offlineRateMult: round4(1 + 0.15 * vaultLevel),
      masteryCrownLevel: masteryLevel,
      masteryXpMult: round4(1 + 0.25 * masteryLevel),
      titanConduitLevel: conduitLevel,
      sideModeCapBonus: round4(0.10 * conduitLevel),
      sideModeCapMult: round4(1 + 0.10 * conduitLevel),
      fortunePrismLevel: prismLevel,
      prestigeSpinTokens: prismLevel,
    };
  }

  function incomeMult(shop) {
    return relicEffects(shop).incomeMult;
  }

  function newSkyline() {
    return {
      count: 0,
      relics: 0,
      lifetimeRelics: 0,
      shop: {},
    };
  }

  const SKYLINE = {
    MIN_PRESTIGE,
    MIN_FLOORS,
    MAX_INCOME_MULT,
    BLUEPRINT_MEMORY_SKIP,
    RELICS,
    RELIC_IDS,
    RELIC_BY_ID,
    relicById,
    relicLevel,
    relicCost,
    canAscend,
    relicsFor,
    relicEffects,
    incomeMult,
    newSkyline,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = SKYLINE;
  else root.SKYLINE = SKYLINE;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this));
