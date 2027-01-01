// 🏆 OPT-IN PRESTIGE CHALLENGE RUNS (B7/T36) — shared by server and client (UMD global CHALLENGES).
// Pure data & pure math: 12 opt-in Prestige Challenge mutators with permanent completion rewards.
(function (root) {
  'use strict';

  const LIST = [
    {
      id: 'no_boosts',
      name: 'Pure Steel',
      icon: '🛡️',
      tier: 1,
      goalFloor: 6,
      mutator: 'External boosts disabled for this run',
      rewardText: '+5% permanent base ore value',
      effect: { disableBoosts: true },
      reward: { valueBonus: 0.05 },
    },
    {
      id: 'half_speed',
      name: 'Heavy Gravity',
      icon: '🪨',
      tier: 1,
      goalFloor: 6,
      mutator: 'Conveyor & drop speed ×0.5',
      rewardText: '+10% permanent belt speed',
      effect: { rateMult: 0.5 },
      reward: { speedBonus: 0.10 },
    },
    {
      id: 'minimalist',
      name: 'Minimalist',
      icon: '✂️',
      tier: 1,
      goalFloor: 6,
      mutator: 'Max 12 pads per floor',
      rewardText: '−8% permanent pad cost',
      effect: { maxPadsPerFloor: 12 },
      reward: { costDiscount: 0.08 },
    },
    {
      id: 'solo_bot',
      name: 'Lone Automaton',
      icon: '🤖',
      tier: 2,
      goalFloor: 8,
      mutator: 'Max 1 equipped Robot slot',
      rewardText: '+1 permanent Robot slot',
      effect: { maxRobots: 1 },
      reward: { extraRobotSlots: 1 },
    },
    {
      id: 'no_skip',
      name: 'Fresh Ground',
      icon: '🌱',
      tier: 2,
      goalFloor: 8,
      mutator: 'Starting-Floor Skip disabled',
      rewardText: '+15% permanent Prestige Star gain',
      effect: { disableSkip: true },
      reward: { starGainBonus: 0.15 },
    },
    {
      id: 'inflation',
      name: 'Hyperinflation',
      icon: '📈',
      tier: 2,
      goalFloor: 10,
      mutator: 'Pad costs compound +12% per owned pad on floor',
      rewardText: 'Gold Wireframe trim + +10% lifetime cap',
      effect: { inflationRate: 0.12 },
      reward: { goldWireframe: true, lifetimeCapBonus: 0.10 },
    },
    {
      id: 'speedrun_blitz',
      name: 'Speedrun Blitz',
      icon: '⏱️',
      tier: 1,
      goalFloor: 6,
      mutator: 'Reach Floor 6 in under 15 minutes',
      rewardText: '+10% permanent global speed',
      effect: { timeLimitMs: 15 * 60 * 1000 },
      reward: { speedBonus: 0.10 },
    },
    {
      id: 'glass_economy',
      name: 'Glass Economy',
      icon: '💎',
      tier: 1,
      goalFloor: 6,
      mutator: 'Starting cash $100 and offline catchup disabled',
      rewardText: '+8% permanent base ore value',
      effect: { startCash: 100, disableOffline: true },
      reward: { valueBonus: 0.08 },
    },
    {
      id: 'ironman_solo',
      name: 'Ironman Solo',
      icon: '🔨',
      tier: 1,
      goalFloor: 6,
      mutator: 'Auto-Build and Bulk Buy disabled',
      rewardText: '−10% permanent pad cost',
      effect: { disableAutoBuild: true, disableBulkBuy: true },
      reward: { costDiscount: 0.10 },
    },
    {
      id: 'mutation_madness',
      name: 'Mutation Madness',
      icon: '🧬',
      tier: 2,
      goalFloor: 8,
      mutator: 'Base income ×0.6, ore mutation odds ×4',
      rewardText: '+15% permanent mutation luck',
      effect: { incomeMult: 0.6, mutationOddsMult: 4 },
      reward: { mutationLuckBonus: 0.15 },
    },
    {
      id: 'tax_collector',
      name: 'Tax Collector',
      icon: '🧾',
      tier: 2,
      goalFloor: 8,
      mutator: '25% income tax on all earnings',
      rewardText: '+20% permanent Prestige Star gain',
      effect: { incomeTaxRate: 0.25 },
      reward: { starGainBonus: 0.20 },
    },
    {
      id: 'ascetic_climb',
      name: 'Ascetic Climb',
      icon: '🏔️',
      tier: 2,
      goalFloor: 8,
      mutator: 'Max 10 pads per floor up to Floor 8',
      rewardText: '+12% permanent Robot power',
      effect: { maxPadsPerFloor: 10 },
      reward: { robotPowerBonus: 0.12 },
    },
  ];

  const BY_ID = Object.fromEntries(LIST.map((c) => [c.id, c]));

  function newChallenge() {
    return {
      active: null,
      completed: [],
      startedAt: 0,
      bestFloors: {},
    };
  }

  function completedBonuses(completed) {
    const set = new Set();
    if (Array.isArray(completed)) {
      for (let i = 0; i < completed.length; i++) {
        if (typeof completed[i] === 'string' && BY_ID[completed[i]]) set.add(completed[i]);
      }
    } else if (completed instanceof Set) {
      for (const id of completed) {
        if (typeof id === 'string' && BY_ID[id]) set.add(id);
      }
    }
    let valueBonus = 0;
    let speedBonus = 0;
    let costDiscount = 0;
    let extraRobotSlots = 0;
    let starGainBonus = 0;
    let lifetimeCapBonus = 0;
    let mutationLuckBonus = 0;
    let robotPowerBonus = 0;
    let goldWireframe = false;

    for (const id of set) {
      const r = BY_ID[id].reward || {};
      if (r.valueBonus) valueBonus += r.valueBonus;
      if (r.speedBonus) speedBonus += r.speedBonus;
      if (r.costDiscount) costDiscount += r.costDiscount;
      if (r.extraRobotSlots) extraRobotSlots += r.extraRobotSlots;
      if (r.starGainBonus) starGainBonus += r.starGainBonus;
      if (r.lifetimeCapBonus) lifetimeCapBonus += r.lifetimeCapBonus;
      if (r.mutationLuckBonus) mutationLuckBonus += r.mutationLuckBonus;
      if (r.robotPowerBonus) robotPowerBonus += r.robotPowerBonus;
      if (r.goldWireframe) goldWireframe = true;
    }

    return {
      valueMult: Math.round((1 + valueBonus) * 10000) / 10000,
      speedMult: Math.round((1 + speedBonus) * 10000) / 10000,
      costMult: Math.round(Math.max(0.25, 1 - costDiscount) * 10000) / 10000,
      extraRobotSlots,
      starGainMult: Math.round((1 + starGainBonus) * 10000) / 10000,
      lifetimeCapMult: Math.round((1 + lifetimeCapBonus) * 10000) / 10000,
      mutationLuckMult: Math.round((1 + mutationLuckBonus) * 10000) / 10000,
      robotPowerMult: Math.round((1 + robotPowerBonus) * 10000) / 10000,
      goldWireframe,
      completedCount: set.size,
    };
  }

  function isComplete(ch, unlockedFloors, nowMs) {
    if (!ch || !ch.active) return false;
    const def = BY_ID[ch.active];
    if (!def) return false;
    const floors = Math.max(0, Math.floor(Number(unlockedFloors) || 0));
    if (floors < def.goalFloor) return false;
    if (def.effect && def.effect.timeLimitMs && ch.startedAt > 0) {
      const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
      if (now - ch.startedAt > def.effect.timeLimitMs) return false;
    }
    return true;
  }

  const CHALLENGES = {
    LIST,
    BY_ID,
    newChallenge,
    completedBonuses,
    isComplete,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = CHALLENGES;
  else root.CHALLENGES = CHALLENGES;
})(typeof globalThis !== 'undefined' ? globalThis : window);
