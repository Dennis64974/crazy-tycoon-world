// 🏆 ACCOUNT MASTERY LEVEL (Lv 1 -> 200+) & "ALWAYS 1 MINUTE AWAY" NEXT-UNLOCK TRACKER
// Shared by server and client (UMD global MASTERY).
// Pure data & pure math: smooth infinite XP curve, +3%/lv permanent global boost (capped at x5.0),
// milestone titles & chest rewards, XP action table, and nextUnlockGoal(snap) HUD recommender.
(function (root) {
  'use strict';

  // ---------------- Core Curve & Multiplier Constants ----------------
  const XP_BASE = 100;
  const XP_EXP = 1.45;
  const MULT_PER_LEVEL = 0.03;        // +3% global income per Mastery level above Lv 1
  const MULT_MAX_BONUS = 4.0;         // +400% max bonus => x5.0 permanent global income cap
  const MULT_CAP = 1 + MULT_MAX_BONUS; // 5.0
  const PRESTIGE_MIN_FLOORS = 6;      // matches shared/pads.js PRESTIGE_MIN_FLOORS

  function round4(n) {
    return Math.round(n * 10000) / 10000;
  }

  function clampLevel(lv) {
    const n = Math.floor(Number(lv));
    return Number.isFinite(n) && n >= 1 ? n : 1;
  }

  // Smooth, addictive infinite XP curve:
  // Lv 1 -> 2 = 100 XP (~1-2 min of play), Lv 10 -> 11 = 2,818 XP, scales infinitely.
  function xpForLevel(lv) {
    const L = clampLevel(lv);
    return Math.round(XP_BASE * Math.pow(L, XP_EXP));
  }

  // Cumulative XP required to reach `lv` starting from Lv 1 (0 XP at Lv 1).
  function totalXpForLevel(lv) {
    const L = clampLevel(lv);
    let total = 0;
    for (let i = 1; i < L; i++) total += xpForLevel(i);
    return total;
  }

  // Permanent global income multiplier: 1 + min(4.0, (lv - 1) * 0.03) -> capped at x5.0.
  function masteryMult(lv) {
    const L = clampLevel(lv);
    return round4(1 + Math.min(MULT_MAX_BONUS, (L - 1) * MULT_PER_LEVEL));
  }

  // ---------------- XP Action Table ----------------
  const XP_ACTIONS = Object.freeze({
    padBuy: 12,
    floorUnlock: 120,
    robotBuy: 45,
    robotMerge: 80,
    prestige: 350,
    mineBlock: 2,
    mineSell: 30,
    bsmKill: 6,
    bsmBoss: 150,
    vipGreet: 50,
    spinWheel: 25,
    coopClaim: 100,
  });

  // ---------------- Milestone Titles & Rewards (16 Titles up to Lv 200) ----------------
  const MILESTONES = Object.freeze([
    Object.freeze({ lv: 5,   id: 'tinkerer',           icon: '⚙️', name: 'Tinkerer',           title: '⚙️ Tinkerer',           dust: 60,    keys: Object.freeze({ common: 2 }),               spinTokens: 2,  stars: 1   }),
    Object.freeze({ lv: 10,  id: 'foreman',            icon: '🏭', name: 'Foreman',            title: '🏭 Foreman',            dust: 120,   keys: Object.freeze({ common: 2, rare: 1 }),      spinTokens: 3,  stars: 2   }),
    Object.freeze({ lv: 15,  id: 'magnate',            icon: '⚡', name: 'Magnate',            title: '⚡ Magnate',            dust: 200,   keys: Object.freeze({ rare: 2 }),                 spinTokens: 4,  stars: 3   }),
    Object.freeze({ lv: 20,  id: 'mogul',              icon: '💎', name: 'Mogul',              title: '💎 Mogul',              dust: 320,   keys: Object.freeze({ rare: 2, legendary: 1 }),   spinTokens: 5,  stars: 5   }),
    Object.freeze({ lv: 25,  id: 'industrialist',      icon: '🏗️', name: 'Industrialist',      title: '🏗️ Industrialist',      dust: 400,   keys: Object.freeze({ rare: 2, legendary: 1 }),   spinTokens: 6,  stars: 6   }),
    Object.freeze({ lv: 30,  id: 'tycoon_lord',        icon: '👑', name: 'Tycoon Lord',        title: '👑 Tycoon Lord',        dust: 500,   keys: Object.freeze({ rare: 3, legendary: 1 }),   spinTokens: 6,  stars: 8   }),
    Object.freeze({ lv: 40,  id: 'venture_baron',      icon: '🚀', name: 'Venture Baron',      title: '🚀 Venture Baron',      dust: 750,   keys: Object.freeze({ rare: 3, legendary: 2 }),   spinTokens: 8,  stars: 12  }),
    Object.freeze({ lv: 50,  id: 'cosmic_architect',   icon: '🌌', name: 'Cosmic Architect',   title: '🌌 Cosmic Architect',   dust: 1000,  keys: Object.freeze({ legendary: 2 }),            spinTokens: 10, stars: 15  }),
    Object.freeze({ lv: 60,  id: 'quantum_sovereign',  icon: '💠', name: 'Quantum Sovereign',  title: '💠 Quantum Sovereign',  dust: 1350,  keys: Object.freeze({ rare: 2, legendary: 2 }),   spinTokens: 12, stars: 20  }),
    Object.freeze({ lv: 75,  id: 'mythic_overlord',    icon: '🔥', name: 'Mythic Overlord',    title: '🔥 Mythic Overlord',    dust: 1800,  keys: Object.freeze({ legendary: 3 }),            spinTokens: 15, stars: 25  }),
    Object.freeze({ lv: 85,  id: 'apex_titan',         icon: '⚡', name: 'Apex Titan',         title: '⚡ Apex Titan',         dust: 2300,  keys: Object.freeze({ legendary: 4 }),            spinTokens: 20, stars: 35  }),
    Object.freeze({ lv: 100, id: 'eternal_legend',     icon: '✨', name: 'Eternal Legend',     title: '✨ Eternal Legend',     dust: 3000,  keys: Object.freeze({ legendary: 5 }),            spinTokens: 25, stars: 50  }),
    Object.freeze({ lv: 125, id: 'starforged',         icon: '🌠', name: 'Starforged',         title: '🌠 Starforged',         dust: 4200,  keys: Object.freeze({ legendary: 6 }),            spinTokens: 30, stars: 65  }),
    Object.freeze({ lv: 150, id: 'ascendant_emperor',  icon: '🔥', name: 'Ascendant Emperor',  title: '🔥 Ascendant Emperor',  dust: 5800,  keys: Object.freeze({ legendary: 8 }),            spinTokens: 40, stars: 85  }),
    Object.freeze({ lv: 175, id: 'omniscient_mogul',   icon: '👁️', name: 'Omniscient Mogul',   title: '👁️ Omniscient Mogul',   dust: 7800,  keys: Object.freeze({ legendary: 10 }),           spinTokens: 50, stars: 110 }),
    Object.freeze({ lv: 200, id: 'infinite_sovereign', icon: '🌟', name: 'Infinite Sovereign', title: '🌟 Infinite Sovereign', dust: 10000, keys: Object.freeze({ legendary: 15 }),           spinTokens: 75, stars: 150 }),
  ]);

  const MILESTONE_BY_LV = {};
  const MILESTONE_BY_KEY = {};
  for (let i = 0; i < MILESTONES.length; i++) {
    const ms = MILESTONES[i];
    MILESTONE_BY_LV[ms.lv] = ms;
    MILESTONE_BY_KEY[ms.title.toLowerCase()] = ms;
    MILESTONE_BY_KEY[ms.id.toLowerCase()] = ms;
    MILESTONE_BY_KEY[ms.name.toLowerCase()] = ms;
  }

  function milestoneByLevel(lv) {
    const L = Math.floor(Number(lv));
    return (Number.isInteger(L) && Object.prototype.hasOwnProperty.call(MILESTONE_BY_LV, L))
      ? MILESTONE_BY_LV[L]
      : null;
  }

  function milestoneByTitle(titleOrId) {
    if (typeof titleOrId !== 'string') return null;
    const key = titleOrId.trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(MILESTONE_BY_KEY, key) ? MILESTONE_BY_KEY[key] : null;
  }

  function nextMilestoneAfter(lv) {
    const L = clampLevel(lv);
    for (let i = 0; i < MILESTONES.length; i++) {
      if (MILESTONES[i].lv > L) return MILESTONES[i];
    }
    return null;
  }

  // Reward table for any level-up chest (lv >= 2).
  // Named MILESTONES award their big signature chest + title; every other 5th level awards a bonus
  // 5-level cache; standard levels award Dust, Spin Tokens, and alternating Common Keys.
  function rewardForLevel(lv) {
    const L = Math.floor(Number(lv));
    if (!Number.isInteger(L) || L < 2) {
      return { lv: Math.max(1, L || 1), dust: 0, keys: {}, spinTokens: 0, stars: 0, milestone: null };
    }
    const ms = milestoneByLevel(L);
    if (ms) {
      return {
        lv: L,
        dust: ms.dust,
        keys: Object.assign({}, ms.keys),
        spinTokens: ms.spinTokens,
        stars: ms.stars,
        milestone: ms,
      };
    }
    if (L % 5 === 0) {
      const keys = L >= 40 ? { rare: 1, legendary: 1 } : { rare: 1 };
      return {
        lv: L,
        dust: 40 + L * 10,
        keys,
        spinTokens: 3,
        stars: Math.max(1, Math.floor(L / 10)),
        milestone: null,
      };
    }
    return {
      lv: L,
      dust: 15 + L * 3,
      keys: (L % 2 === 0) ? { common: 1 } : {},
      spinTokens: 1,
      stars: 0,
      milestone: null,
    };
  }

  // Aggregate rewards across an array of unclaimed levels.
  function sumRewards(levels) {
    const totals = { dust: 0, keys: {}, spinTokens: 0, stars: 0, titles: [] };
    if (!Array.isArray(levels)) return totals;
    const seen = new Set();
    for (let i = 0; i < levels.length; i++) {
      const lv = Math.floor(Number(levels[i]));
      if (!Number.isInteger(lv) || lv < 2 || seen.has(lv)) continue;
      seen.add(lv);
      const r = rewardForLevel(lv);
      totals.dust += r.dust;
      totals.spinTokens += r.spinTokens;
      totals.stars += r.stars;
      const kinds = Object.keys(r.keys);
      for (let k = 0; k < kinds.length; k++) {
        const kind = kinds[k];
        if (r.keys[kind] > 0) totals.keys[kind] = (totals.keys[kind] || 0) + r.keys[kind];
      }
      if (r.milestone && !totals.titles.includes(r.milestone.title)) {
        totals.titles.push(r.milestone.title);
      }
    }
    return totals;
  }

  function newMastery() {
    return {
      lv: 1,
      xp: 0,
      totalXp: 0,
      unclaimedLevels: [],
      claimedLevels: [],
      unlockedTitles: [],
      equippedTitle: null,
      sources: {},
    };
  }

  // ---------------- "Always 1 Minute Away" Next-Unlock Tracker ----------------
  function clampPct(n) {
    if (!Number.isFinite(n) || n <= 0) return 0;
    if (n >= 100) return 100;
    return Math.round(n * 10) / 10;
  }

  function readFloors(snap) {
    if (!snap || typeof snap !== 'object') return 1;
    const candidates = [
      snap.floors,
      snap.floorsUnlocked,
      snap.padProto && snap.padProto.floors,
    ];
    for (let i = 0; i < candidates.length; i++) {
      const v = Number(candidates[i]);
      if (Number.isFinite(v) && v >= 1) return Math.floor(v);
    }
    return 1;
  }

  function readPrestige(snap) {
    if (!snap || typeof snap !== 'object') return 0;
    const candidates = [
      snap.prestige,
      snap.padProto && snap.padProto.prestige,
      snap.asc,
    ];
    for (let i = 0; i < candidates.length; i++) {
      const v = Number(candidates[i]);
      if (Number.isFinite(v) && v >= 0) return Math.floor(v);
    }
    return 0;
  }

  function readSpinTokens(snap) {
    if (!snap || typeof snap !== 'object') return 0;
    const candidates = [
      snap.spinTokens,
      snap.wheel && snap.wheel.tokens,
    ];
    for (let i = 0; i < candidates.length; i++) {
      const v = Number(candidates[i]);
      if (Number.isFinite(v) && v >= 0) return Math.floor(v);
    }
    return 0;
  }

  function inspectRobots(snap) {
    if (!snap || typeof snap !== 'object') return null;
    const r = snap.robots;
    let owned = null;
    let equippedCount = 0;
    let slots = 3;
    let count = 0;

    if (Array.isArray(r)) {
      owned = r;
      count = r.length;
    } else if (r && typeof r === 'object') {
      if (Array.isArray(r.owned)) {
        owned = r.owned;
        count = r.owned.length;
      } else if (Number.isFinite(Number(r.count))) {
        count = Math.max(0, Math.floor(Number(r.count)));
      }
      if (Array.isArray(r.equipped)) equippedCount = r.equipped.length;
      else if (Number.isFinite(Number(r.equippedCount))) equippedCount = Math.max(0, Math.floor(Number(r.equippedCount)));
      if (Number.isFinite(Number(r.slots)) && Number(r.slots) > 0) slots = Math.floor(Number(r.slots));
    } else if (Number.isFinite(Number(snap.robotCount))) {
      count = Math.max(0, Math.floor(Number(snap.robotCount)));
    } else {
      return null;
    }

    // Check if player has 2+ copies of the same robot id & tier (1 copy away from merging, or ready to merge!)
    if (Array.isArray(owned) && owned.length > 0) {
      const groups = {};
      let bestPair = null;
      for (let i = 0; i < owned.length; i++) {
        const bot = owned[i];
        if (!bot || typeof bot !== 'object') continue;
        const tier = Math.max(1, Math.floor(Number(bot.tier) || 1));
        if (tier >= 3) continue;
        const id = bot.id || bot.robotId || bot.name || 'robot';
        const key = id + ':' + tier;
        const rec = (groups[key] ||= { id, name: bot.name || id, tier, count: 0 });
        rec.count += 1;
        if (!bestPair || rec.count > bestPair.count) bestPair = rec;
      }
      if (bestPair && bestPair.count >= 2) {
        const ready = bestPair.count >= 3;
        return {
          icon: '🤖',
          label: ready
            ? `Merge ${bestPair.name} → Tier ${bestPair.tier + 1}!`
            : `Merge ${bestPair.name} → Tier ${bestPair.tier + 1}`,
          cur: Math.min(3, bestPair.count),
          target: 3,
          pct: clampPct((Math.min(3, bestPair.count) / 3) * 100),
          hint: ready
            ? '3 copies ready! Merge now for +80 Mastery XP & huge power!'
            : '1 more copy to merge for +80 Mastery XP!',
          priority: ready ? 85 : 55,
        };
      }
    }

    // Open robot slot to fill
    if (slots > 0 && equippedCount < slots && (r && typeof r === 'object' && !Array.isArray(r))) {
      const pct = clampPct((equippedCount / slots) * 100);
      return {
        icon: '🤖',
        label: `Fill Robot Team (${equippedCount}/${slots})`,
        cur: equippedCount,
        target: slots,
        pct,
        hint: `Equip ${slots - equippedCount} more robot${slots - equippedCount > 1 ? 's' : ''} for bonus tower income!`,
        priority: 45,
      };
    }

    // Next robot collection milestone
    const targets = [3, 6, 10, 15, 25, 40, 60];
    let target = targets[targets.length - 1];
    for (let i = 0; i < targets.length; i++) {
      if (count < targets[i]) { target = targets[i]; break; }
    }
    if (count >= target) target = count + 10;
    return {
      icon: '🤖',
      label: `Collect ${target} Robots`,
      cur: count,
      target,
      pct: clampPct((count / target) * 100),
      hint: `${target - count} more robot${target - count > 1 ? 's' : ''} to expand your squad!`,
      priority: 30,
    };
  }

  // Inspects a player snapshot and returns the single closest exciting unlock:
  //   { icon, label, cur, target, pct, hint }
  function nextUnlockGoal(snap) {
    const s = (snap && typeof snap === 'object') ? snap : {};
    const candidates = [];

    // 1. Mastery XP & Unclaimed Level Chests
    const m = (s.mastery && typeof s.mastery === 'object') ? s.mastery : null;
    const lv = clampLevel(m ? m.lv : s.masteryLv);
    const xp = Math.max(0, Math.floor(Number(m ? m.xp : s.masteryXp) || 0));
    const needed = xpForLevel(lv);
    const unclaimed = (m && Array.isArray(m.unclaimedLevels)) ? m.unclaimedLevels : [];

    if (unclaimed.length > 0) {
      candidates.push({
        icon: '🎁',
        label: unclaimed.length === 1
          ? `Claim Mastery Lv ${unclaimed[0]} Chest!`
          : `Claim ${unclaimed.length} Mastery Chests!`,
        cur: unclaimed.length,
        target: unclaimed.length,
        pct: 100,
        hint: 'Open now for Dust, Keys, Spin Tokens & Titles!',
        priority: 100,
      });
    }

    const nextLv = lv + 1;
    const nextMs = milestoneByLevel(nextLv);
    const xpCur = Math.min(xp, needed);
    const xpRem = Math.max(1, needed - xpCur);
    candidates.push({
      icon: nextMs ? nextMs.icon : '🏆',
      label: nextMs ? `Mastery Lv ${nextLv} (${nextMs.title})` : `Mastery Lv ${nextLv}`,
      cur: xpCur,
      target: needed,
      pct: clampPct((xpCur / needed) * 100),
      hint: nextMs
        ? `${xpRem} XP to unlock ${nextMs.title} + milestone chest!`
        : `${xpRem} XP to +3% permanent global income!`,
      priority: 60,
    });

    // 2. Spin Tokens (Lucky Wheel)
    const spinTokens = readSpinTokens(s);
    if (spinTokens >= 1) {
      candidates.push({
        icon: '🎡',
        label: 'Spin the Lucky Wheel!',
        cur: spinTokens,
        target: 1,
        pct: 100,
        hint: `${spinTokens} Spin Token${spinTokens > 1 ? 's' : ''} ready to spin (+25 Mastery XP)!`,
        priority: 95,
      });
    }

    // 3. Floors (pad progress on current floor, cash toward next floor, or next Perk Draft every 3 floors)
    const floors = readFloors(s);
    const padsOwned = Number.isFinite(Number(s.floorPadsOwned)) ? Math.max(0, Math.floor(Number(s.floorPadsOwned))) : null;
    const padsTotal = Number.isFinite(Number(s.floorPadsTotal)) ? Math.max(1, Math.floor(Number(s.floorPadsTotal))) : null;
    const nextFloorCost = Number.isFinite(Number(s.nextFloorCost)) && Number(s.nextFloorCost) > 0 ? Number(s.nextFloorCost) : null;
    const cash = Number.isFinite(Number(s.cash)) && Number(s.cash) >= 0 ? Number(s.cash) : null;

    if (padsOwned !== null && padsTotal !== null) {
      const cur = Math.min(padsOwned, padsTotal);
      const rem = Math.max(0, padsTotal - cur);
      candidates.push({
        icon: '🏗️',
        label: rem === 0 ? `Unlock Floor ${floors + 1}!` : `Complete Floor ${floors}`,
        cur,
        target: padsTotal,
        pct: clampPct((cur / padsTotal) * 100),
        hint: rem === 0
          ? `Floor ${floors + 1} is ready (+120 Mastery XP)!`
          : `${rem} more pad${rem > 1 ? 's' : ''} to unlock Floor ${floors + 1}!`,
        priority: rem === 0 ? 90 : 50,
      });
    } else if (nextFloorCost !== null && cash !== null) {
      const cur = Math.min(cash, nextFloorCost);
      const ready = cash >= nextFloorCost;
      candidates.push({
        icon: '🏗️',
        label: ready ? `Unlock Floor ${floors + 1}!` : `Save for Floor ${floors + 1}`,
        cur: Math.floor(cur),
        target: Math.ceil(nextFloorCost),
        pct: clampPct((cur / nextFloorCost) * 100),
        hint: ready
          ? `Buy Floor ${floors + 1} now for +120 Mastery XP!`
          : `Earn $${Math.ceil(nextFloorCost - cur).toLocaleString('en-US')} more for Floor ${floors + 1}!`,
        priority: ready ? 90 : 50,
      });
    } else if (s.floors !== undefined || s.floorsUnlocked !== undefined || (s.padProto && s.padProto.floors !== undefined)) {
      const nextDraft = Math.ceil((floors + 1) / 3) * 3;
      candidates.push({
        icon: '🃏',
        label: `Floor ${nextDraft} Perk Draft`,
        cur: floors,
        target: nextDraft,
        pct: clampPct((floors / nextDraft) * 100),
        hint: `${nextDraft - floors} more floor${nextDraft - floors > 1 ? 's' : ''} for a permanent Team Perk Card!`,
        priority: 40,
      });
    }

    // 4. Robots
    const robotGoal = inspectRobots(s);
    if (robotGoal) candidates.push(robotGoal);

    // 5. Prestige
    const prestige = readPrestige(s);
    if (floors >= 3 || s.prestige !== undefined || (s.padProto && s.padProto.prestige !== undefined)) {
      const cur = Math.min(floors, PRESTIGE_MIN_FLOORS);
      const ready = floors >= PRESTIGE_MIN_FLOORS;
      const nextP = prestige + 1;
      const nextMult = (1 + 0.75 * nextP).toFixed(2);
      candidates.push({
        icon: '⭐',
        label: ready ? `Prestige ${nextP} Ready!` : `Unlock Prestige ${nextP}`,
        cur,
        target: PRESTIGE_MIN_FLOORS,
        pct: clampPct((cur / PRESTIGE_MIN_FLOORS) * 100),
        hint: ready
          ? `Ascend now for ×${nextMult} income + 350 Mastery XP!`
          : `${PRESTIGE_MIN_FLOORS - cur} more floor${PRESTIGE_MIN_FLOORS - cur > 1 ? 's' : ''} to Prestige ${nextP}!`,
        priority: ready ? 88 : 35,
      });
    }

    // Pick the single closest exciting unlock: highest pct first, tie-break by priority.
    candidates.sort((a, b) => {
      if (b.pct !== a.pct) return b.pct - a.pct;
      return (b.priority || 0) - (a.priority || 0);
    });

    const best = candidates[0];
    return {
      icon: best.icon,
      label: best.label,
      cur: best.cur,
      target: best.target,
      pct: best.pct,
      hint: best.hint,
    };
  }

  const MASTERY = {
    // Constants
    XP_BASE,
    XP_EXP,
    MULT_PER_LEVEL,
    MULT_MAX_BONUS,
    MULT_CAP,
    PRESTIGE_MIN_FLOORS,
    // Tables
    XP_ACTIONS,
    MILESTONES,
    // Pure functions
    xpForLevel,
    totalXpForLevel,
    masteryMult,
    milestoneByLevel,
    milestoneByTitle,
    nextMilestoneAfter,
    rewardForLevel,
    sumRewards,
    newMastery,
    nextUnlockGoal,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = MASTERY;
  else root.MASTERY = MASTERY;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this));
