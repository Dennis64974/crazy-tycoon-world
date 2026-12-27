// 🏆 ACCOUNT MASTERY LEVEL & NEXT-UNLOCK TRACKER — server side.
// Pattern matches liveops-server.js & empire-server.js:
//   makeMastery(ctx) -> { enabled, ensure, grantXp, multFor, statePayload, handlers }.
// Player state p.mastery = MASTERY.newMastery() lives at top-level on the player and is old-save safe.
'use strict';

const MASTERY = require('./shared/mastery.js');

module.exports = function makeMastery(ctx) {
  const c = ctx || {};
  const send = typeof c.send === 'function' ? c.send : () => {};
  const err = typeof c.err === 'function' ? c.err : () => {};
  const toast = typeof c.toast === 'function' ? c.toast : null;
  const enabled = typeof c.enabled === 'boolean' ? c.enabled : true;
  const giveKeyFn = typeof c.giveKey === 'function' ? c.giveKey : null;
  const giveSpinTokensFn = typeof c.giveSpinTokens === 'function' ? c.giveSpinTokens : null;
  const onStarsEarned = typeof c.onStarsEarned === 'function' ? c.onStarsEarned : null;

  function grantKey(p, kind, count) {
    const n = Number.isInteger(count) && count > 0 ? count : 0;
    if (!p || !kind || n <= 0) return;
    if (giveKeyFn) {
      giveKeyFn(p, kind, n);
      return;
    }
    if (!p.keys || typeof p.keys !== 'object') {
      p.keys = { common: 0, rare: 0, legendary: 0 };
    }
    p.keys[kind] = (Number(p.keys[kind]) || 0) + n;
  }

  function grantSpinTokens(p, count) {
    const n = Number.isInteger(count) && count > 0 ? count : 0;
    if (!p || n <= 0) return;
    if (giveSpinTokensFn) {
      giveSpinTokensFn(p, n);
      return;
    }
    p.spinTokens = (Number(p.spinTokens) || 0) + n;
  }

  function uniqueSortedLevels(arr, maxLv) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      const lv = Math.floor(Number(arr[i]));
      if (Number.isInteger(lv) && lv >= 2 && lv <= maxLv && !seen.has(lv)) {
        seen.add(lv);
        out.push(lv);
      }
    }
    out.sort((a, b) => a - b);
    return out;
  }

  // ---- Old-save safe initializer & sanitizer ----
  function ensure(p) {
    if (!p || typeof p !== 'object') return null;
    if (!p.mastery || typeof p.mastery !== 'object') {
      p.mastery = MASTERY.newMastery();
      return p.mastery;
    }

    const m = p.mastery;
    const rawLv = Math.floor(Number(m.lv));
    m.lv = (Number.isFinite(rawLv) && rawLv >= 1) ? rawLv : 1;

    const rawXp = Math.floor(Number(m.xp));
    m.xp = (Number.isFinite(rawXp) && rawXp >= 0) ? rawXp : 0;

    const rawTotal = Math.floor(Number(m.totalXp));
    m.totalXp = (Number.isFinite(rawTotal) && rawTotal >= 0) ? rawTotal : 0;

    m.claimedLevels = uniqueSortedLevels(m.claimedLevels, m.lv);
    const claimedSet = new Set(m.claimedLevels);

    // Anti-double-claim: strip any already-claimed level from unclaimedLevels.
    m.unclaimedLevels = uniqueSortedLevels(m.unclaimedLevels, m.lv)
      .filter((lv) => !claimedSet.has(lv));

    // Sanitize unlockedTitles (only valid canonical milestone titles, deduplicated).
    const titleSet = new Set();
    const cleanTitles = [];
    if (Array.isArray(m.unlockedTitles)) {
      for (let i = 0; i < m.unlockedTitles.length; i++) {
        const ms = MASTERY.milestoneByTitle(m.unlockedTitles[i]);
        if (ms && !titleSet.has(ms.title)) {
          titleSet.add(ms.title);
          cleanTitles.push(ms.title);
        }
      }
    }
    // Ensure titles for any already-claimed milestone levels are present.
    for (let i = 0; i < m.claimedLevels.length; i++) {
      const ms = MASTERY.milestoneByLevel(m.claimedLevels[i]);
      if (ms && !titleSet.has(ms.title)) {
        titleSet.add(ms.title);
        cleanTitles.push(ms.title);
      }
    }
    m.unlockedTitles = cleanTitles;

    // Equipped title must be null or one of the unlocked titles.
    const eqMs = MASTERY.milestoneByTitle(m.equippedTitle);
    m.equippedTitle = (eqMs && titleSet.has(eqMs.title)) ? eqMs.title : null;

    // Sanitize XP source counters.
    const cleanSources = {};
    if (m.sources && typeof m.sources === 'object' && !Array.isArray(m.sources)) {
      const keys = Object.keys(m.sources);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const v = Math.floor(Number(m.sources[k]));
        if (typeof k === 'string' && k && Number.isFinite(v) && v > 0) {
          cleanSources[k] = v;
        }
      }
    }
    m.sources = cleanSources;

    return m;
  }

  // ---- Permanent global income multiplier ----
  function multFor(p) {
    if (!p || typeof p !== 'object') return 1;
    const lv = (p.mastery && typeof p.mastery === 'object') ? p.mastery.lv : 1;
    return MASTERY.masteryMult(lv);
  }

  // ---- Client payload builder ----
  function statePayload(s, extra) {
    const p = s && s.p ? s.p : null;
    const m = p ? ensure(p) : MASTERY.newMastery();
    const xpNeeded = MASTERY.xpForLevel(m.lv);
    const pct = xpNeeded > 0 ? Math.min(100, Math.round((m.xp / xpNeeded) * 1000) / 10) : 0;
    const nextMs = MASTERY.nextMilestoneAfter(m.lv);

    return Object.assign({
      t: 'masteryState',
      lv: m.lv,
      xp: m.xp,
      xpNeeded,
      pct,
      totalXp: m.totalXp,
      mult: MASTERY.masteryMult(m.lv),
      unclaimedLevels: m.unclaimedLevels.slice(),
      unclaimedCount: m.unclaimedLevels.length,
      pendingRewards: MASTERY.sumRewards(m.unclaimedLevels),
      unlockedTitles: m.unlockedTitles.slice(),
      equippedTitle: m.equippedTitle,
      nextMilestone: nextMs ? {
        lv: nextMs.lv,
        id: nextMs.id,
        icon: nextMs.icon,
        name: nextMs.name,
        title: nextMs.title,
      } : null,
      nextGoal: MASTERY.nextUnlockGoal(p),
      milestones: MASTERY.MILESTONES,
    }, extra || {});
  }

  // ---- Grant XP & handle multi-level-ups ----
  // If `source` is in MASTERY.XP_ACTIONS, `amountOrMult` acts as a multiplier (default 1).
  // Otherwise, `amountOrMult` is treated as a direct XP amount.
  function grantXp(s, source, amountOrMult = 1) {
    if (!enabled || !s || !s.p) {
      return { gained: 0, leveledUp: [], lv: 1, xp: 0 };
    }
    const m = ensure(s.p);
    const srcKey = (typeof source === 'string' && source.trim()) ? source.trim() : 'bonus';
    const hasAction = Object.prototype.hasOwnProperty.call(MASTERY.XP_ACTIONS, srcKey);

    let gained = 0;
    if (hasAction) {
      const mult = (typeof amountOrMult === 'number' && Number.isFinite(amountOrMult)) ? amountOrMult : 1;
      if (mult > 0) gained = Math.round(MASTERY.XP_ACTIONS[srcKey] * mult);
    } else if (typeof amountOrMult === 'number' && Number.isFinite(amountOrMult) && amountOrMult > 0) {
      gained = Math.round(amountOrMult);
    }

    if (gained <= 0) {
      return { gained: 0, leveledUp: [], lv: m.lv, xp: m.xp };
    }

    m.xp += gained;
    m.totalXp += gained;
    m.sources[srcKey] = (m.sources[srcKey] || 0) + gained;

    const leveledUp = [];
    while (m.xp >= MASTERY.xpForLevel(m.lv)) {
      m.xp -= MASTERY.xpForLevel(m.lv);
      m.lv += 1;
      if (!m.claimedLevels.includes(m.lv) && !m.unclaimedLevels.includes(m.lv)) {
        m.unclaimedLevels.push(m.lv);
      }
      const ms = MASTERY.milestoneByLevel(m.lv);
      leveledUp.push({
        lv: m.lv,
        mult: MASTERY.masteryMult(m.lv),
        milestone: ms ? { lv: ms.lv, id: ms.id, icon: ms.icon, name: ms.name, title: ms.title } : null,
      });
    }

    send(s, statePayload(s, {
      action: 'xp',
      source: srcKey,
      gained,
      leveledUp,
    }));

    if (leveledUp.length > 0 && toast) {
      const top = leveledUp[leveledUp.length - 1];
      const msNote = top.milestone ? ` — ${top.milestone.title} unlocked!` : '';
      toast(s, `🏆 Mastery Level ${top.lv}! (×${top.mult.toFixed(2)} global income)${msNote}`, 'good');
    }

    return { gained, leveledUp, lv: m.lv, xp: m.xp };
  }

  // ---- Socket Message Handlers ----
  const handlers = {
    masteryState(s) {
      if (!enabled) return err(s, 'Mastery is disabled on this server.');
      if (!s || !s.p) return err(s, 'Not signed in.');
      ensure(s.p);
      send(s, statePayload(s));
    },

    masteryClaim(s) {
      if (!enabled) return err(s, 'Mastery is disabled on this server.');
      if (!s || !s.p) return err(s, 'Not signed in.');
      const m = ensure(s.p);
      const claimedSet = new Set(m.claimedLevels);
      const toClaim = m.unclaimedLevels.filter((lv) => Number.isInteger(lv) && lv >= 2 && lv <= m.lv && !claimedSet.has(lv));

      if (toClaim.length === 0) {
        m.unclaimedLevels = [];
        return err(s, 'No unclaimed Mastery chests right now.');
      }

      const rewards = { dust: 0, keys: {}, spinTokens: 0, stars: 0 };
      const newlyUnlockedTitles = [];

      for (let i = 0; i < toClaim.length; i++) {
        const lv = toClaim[i];
        const r = MASTERY.rewardForLevel(lv);
        rewards.dust += r.dust;
        rewards.spinTokens += r.spinTokens;
        rewards.stars += r.stars;

        const kinds = Object.keys(r.keys);
        for (let k = 0; k < kinds.length; k++) {
          const kind = kinds[k];
          if (r.keys[kind] > 0) {
            rewards.keys[kind] = (rewards.keys[kind] || 0) + r.keys[kind];
          }
        }

        if (r.milestone && !m.unlockedTitles.includes(r.milestone.title)) {
          m.unlockedTitles.push(r.milestone.title);
          newlyUnlockedTitles.push(r.milestone.title);
        }

        m.claimedLevels.push(lv);
        claimedSet.add(lv);
      }

      m.claimedLevels.sort((a, b) => a - b);
      m.unclaimedLevels = [];

      // Award resources to player
      if (rewards.dust > 0) {
        s.p.dust = (Number(s.p.dust) || 0) + rewards.dust;
      }
      const keyKinds = Object.keys(rewards.keys);
      for (let i = 0; i < keyKinds.length; i++) {
        grantKey(s.p, keyKinds[i], rewards.keys[keyKinds[i]]);
      }
      if (rewards.spinTokens > 0) {
        grantSpinTokens(s.p, rewards.spinTokens);
      }
      if (rewards.stars > 0) {
        s.p.stars = (Number(s.p.stars) || 0) + rewards.stars;
        if (onStarsEarned) onStarsEarned(s.p, rewards.stars);
      }

      if (toast) {
        const parts = [];
        if (rewards.dust > 0) parts.push(`+${rewards.dust} Dust`);
        if (rewards.spinTokens > 0) parts.push(`+${rewards.spinTokens} Spin Tokens`);
        if (rewards.stars > 0) parts.push(`+${rewards.stars} ⭐`);
        if (newlyUnlockedTitles.length > 0) parts.push(`Title: ${newlyUnlockedTitles.join(', ')}`);
        toast(s, `🎁 Claimed ${toClaim.length} Mastery chest${toClaim.length > 1 ? 's' : ''}! ${parts.join(' · ')}`, 'good');
      }

      send(s, statePayload(s, {
        action: 'claim',
        claimed: toClaim,
        rewards,
        newlyUnlockedTitles,
      }));
    },

    masteryEquipTitle(s, msg) {
      if (!enabled) return err(s, 'Mastery is disabled on this server.');
      if (!s || !s.p) return err(s, 'Not signed in.');
      const m = ensure(s.p);
      const raw = msg && msg.title;

      if (raw === null || raw === '') {
        m.equippedTitle = null;
        send(s, statePayload(s, { action: 'equipTitle', equippedTitle: null }));
        return;
      }

      const ms = MASTERY.milestoneByTitle(raw);
      if (!ms || !m.unlockedTitles.includes(ms.title)) {
        return err(s, 'You have not unlocked that Mastery title yet.');
      }

      m.equippedTitle = ms.title;
      send(s, statePayload(s, { action: 'equipTitle', equippedTitle: ms.title }));
    },
  };

  return {
    enabled,
    ensure,
    grantXp,
    multFor,
    statePayload,
    handlers,
  };
};
