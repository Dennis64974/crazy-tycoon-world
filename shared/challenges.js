// 🏆 OPT-IN PRESTIGE CHALLENGE RUNS (B7/T36) — shared by server and client (UMD global CHALLENGES).
// Pure data & pure math: 6 opt-in Prestige Challenge mutators with permanent completion rewards.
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
    let goldWireframe = false;

    for (const id of set) {
      const r = BY_ID[id].reward || {};
      if (r.valueBonus) valueBonus += r.valueBonus;
      if (r.speedBonus) speedBonus += r.speedBonus;
      if (r.costDiscount) costDiscount += r.costDiscount;
      if (r.extraRobotSlots) extraRobotSlots += r.extraRobotSlots;
      if (r.starGainBonus) starGainBonus += r.starGainBonus;
      if (r.lifetimeCapBonus) lifetimeCapBonus += r.lifetimeCapBonus;
      if (r.goldWireframe) goldWireframe = true;
    }

    return {
      valueMult: Math.round((1 + valueBonus) * 10000) / 10000,
      speedMult: Math.round((1 + speedBonus) * 10000) / 10000,
      costMult: Math.round(Math.max(0.25, 1 - costDiscount) * 10000) / 10000,
      extraRobotSlots,
      starGainMult: Math.round((1 + starGainBonus) * 10000) / 10000,
      lifetimeCapMult: Math.round((1 + lifetimeCapBonus) * 10000) / 10000,
      goldWireframe,
      completedCount: set.size,
    };
  }

  function isComplete(ch, unlockedFloors) {
    if (!ch || !ch.active) return false;
    const def = BY_ID[ch.active];
    if (!def) return false;
    const floors = Math.max(0, Math.floor(Number(unlockedFloors) || 0));
    return floors >= def.goalFloor;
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
