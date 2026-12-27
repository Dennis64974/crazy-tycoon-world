// 🔥 LIVE OPS, MARKET TRENDS & RETENTION — server side (B14, B15, B31, B33/U4, B34, B35, R50).
// Pattern matches robots-server.js & pads-server.js:
//   makeLiveOps(ctx) -> { enabled, ensure, onLogin, recordStarsEarned, recordSeasonAction, activeMult, activeMultBreakdown, statePayload, handlers }.
// Server-authoritative: validates check-in clock cooldowns, streak shield purchases & caps,
// optional mini-emergency surge cooldowns, quarterly event floor progression & trophies,
// track-only seasonal ladder claims/rollover, and spend-without-regret lifetime prestige high-water mark.
'use strict';

const LIVEOPS = require('./shared/liveops.js');

module.exports = function makeLiveOps(ctx) {
  const send = (ctx && typeof ctx.send === 'function') ? ctx.send : () => {};
  const err = (ctx && typeof ctx.err === 'function') ? ctx.err : () => {};
  const toast = (ctx && typeof ctx.toast === 'function') ? ctx.toast : null;
  const enabled = typeof (ctx && ctx.enabled) === 'boolean' ? ctx.enabled : true;
  const now = (ctx && typeof ctx.now === 'function') ? ctx.now : () => Date.now();
  const rng = (ctx && typeof ctx.rng === 'function') ? ctx.rng : Math.random;
  const giveKeyFn = (ctx && typeof ctx.giveKey === 'function') ? ctx.giveKey : null;

  function round4(n) {
    return Math.round(n * 10000) / 10000;
  }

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

  const rewardCash = ctx && typeof ctx.rewardCash === 'function' ? ctx.rewardCash : null;   // (p, fixed, secs) => cash scaled to tower income
  function grantReward(p, reward) {
    if (!p || !reward || typeof reward !== 'object') return;
    if (typeof reward.cash === 'number' && Number.isFinite(reward.cash) && reward.cash > 0) {
      p.cash = (Number(p.cash) || 0) + reward.cash;
    }
    if (typeof reward.shards === 'number' && Number.isFinite(reward.shards) && reward.shards > 0) {
      if (!p.mine || typeof p.mine !== 'object') p.mine = { shards: 0 };
      p.mine.shards = (Number(p.mine.shards) || 0) + reward.shards;
    }
    if (typeof reward.dust === 'number' && Number.isFinite(reward.dust) && reward.dust > 0) {
      p.dust = (Number(p.dust) || 0) + reward.dust;
    }
    if (reward.keys && typeof reward.keys === 'object') {
      const kinds = Object.keys(reward.keys);
      for (let i = 0; i < kinds.length; i++) {
        grantKey(p, kinds[i], reward.keys[kinds[i]]);
      }
    }
    if (typeof reward.cosmetic === 'string' && reward.cosmetic.trim()) {
      if (!Array.isArray(p.cosmetics)) p.cosmetics = [];
      if (!p.cosmetics.includes(reward.cosmetic.trim())) {
        p.cosmetics.push(reward.cosmetic.trim());
      }
    }
  }

  function uniqueStrings(arr) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      if (typeof arr[i] === 'string') {
        const s = arr[i].trim();
        if (s && !seen.has(s)) {
          seen.add(s);
          out.push(s);
        }
      }
    }
    return out;
  }

  function settleEventFloor(lo, tNow) {
    if (!lo || !lo.eventFloor) return;
    const ef = lo.eventFloor;
    const cur = LIVEOPS.currentEventFloor(tNow);
    if (ef.quarter !== cur.quarter) return;
    const last = (typeof ef.lastSettleAt === 'number' && Number.isFinite(ef.lastSettleAt) && ef.lastSettleAt > 0)
      ? ef.lastSettleAt
      : tNow;
    const dtSec = Math.max(0, Math.min(86400, (tNow - last) / 1000));
    if (dtSec > 0 && Array.isArray(ef.owned) && ef.owned.length > 0) {
      const rate = LIVEOPS.eventFloorIncome(ef.owned, cur);
      ef.cash = Math.round((ef.cash + rate * dtSec) * 100) / 100;
    }
    ef.lastSettleAt = tNow;
  }

  // ---- Old-save safe default & sanitizer ----
  function ensure(p) {
    if (!p || typeof p !== 'object') return null;
    const tNow = now();
    const heldStars = (typeof p.stars === 'number' && Number.isFinite(p.stars) && p.stars > 0) ? p.stars : 0;

    if (!p.liveOps || typeof p.liveOps !== 'object') {
      const fresh = LIVEOPS.newLiveOps(tNow);
      // Migrate legacy top-level streak/lastDaily/stars from older saves safely.
      if (Number.isInteger(p.streak) && p.streak > 0) fresh.streak = p.streak;
      if (typeof p.lastDaily === 'string' && LIVEOPS.parseDayUTC(p.lastDaily) !== null) {
        fresh.lastDay = p.lastDaily.trim();
      }
      fresh.lifetimeStars = heldStars;
      p.liveOps = fresh;
      return p.liveOps;
    }

    const lo = p.liveOps;
    lo.streak = (Number.isInteger(lo.streak) && lo.streak >= 0) ? lo.streak : 0;
    lo.lastDay = (typeof lo.lastDay === 'string' && LIVEOPS.parseDayUTC(lo.lastDay) !== null)
      ? lo.lastDay.trim()
      : '';
    lo.shields = (Number.isInteger(lo.shields) && lo.shields >= 0)
      ? Math.min(LIVEOPS.MAX_SHIELDS, lo.shields)
      : 0;
    lo.lifetimeStars = LIVEOPS.updateLifetimeStars(lo.lifetimeStars, heldStars, 0);

    if (!lo.surge || typeof lo.surge !== 'object') {
      lo.surge = { kind: null, startedAt: 0, endsAt: 0, cooldownUntil: 0, triggers: 0 };
    } else {
      lo.surge.kind = LIVEOPS.surgeByKind(lo.surge.kind) ? lo.surge.kind : null;
      lo.surge.startedAt = Number.isFinite(lo.surge.startedAt) && lo.surge.startedAt > 0 ? lo.surge.startedAt : 0;
      lo.surge.endsAt = Number.isFinite(lo.surge.endsAt) && lo.surge.endsAt > 0 ? lo.surge.endsAt : 0;
      lo.surge.cooldownUntil = Number.isFinite(lo.surge.cooldownUntil) && lo.surge.cooldownUntil > 0 ? lo.surge.cooldownUntil : 0;
      lo.surge.triggers = (Number.isInteger(lo.surge.triggers) && lo.surge.triggers >= 0) ? lo.surge.triggers : 0;
    }

    if (!lo.clocks || typeof lo.clocks !== 'object') lo.clocks = {};
    for (let i = 0; i < LIVEOPS.CLOCK_IDS.length; i++) {
      const cid = LIVEOPS.CLOCK_IDS[i];
      const rec = lo.clocks[cid];
      if (!rec || typeof rec !== 'object') {
        lo.clocks[cid] = { lastClaimAt: 0, claims: 0 };
      } else {
        rec.lastClaimAt = (typeof rec.lastClaimAt === 'number' && Number.isFinite(rec.lastClaimAt) && rec.lastClaimAt > 0)
          ? rec.lastClaimAt
          : 0;
        rec.claims = (Number.isInteger(rec.claims) && rec.claims >= 0) ? rec.claims : 0;
      }
    }

    // B31: Quarterly Event Floor & Trophies (auto-rolls over on new quarter, preserves trophies)
    lo.eventTrophies = uniqueStrings(lo.eventTrophies);
    const curEvent = LIVEOPS.currentEventFloor(tNow);
    if (!lo.eventFloor || typeof lo.eventFloor !== 'object' || lo.eventFloor.quarter !== curEvent.quarter) {
      lo.eventFloor = LIVEOPS.newEventFloor(tNow);
    } else {
      const ef = lo.eventFloor;
      ef.cash = (typeof ef.cash === 'number' && Number.isFinite(ef.cash) && ef.cash >= 0)
        ? ef.cash
        : LIVEOPS.EVENT_START_CASH;
      const seenPads = new Set();
      const cleanOwned = [];
      if (Array.isArray(ef.owned)) {
        for (let i = 0; i < ef.owned.length; i++) {
          const idx = ef.owned[i];
          if (Number.isInteger(idx) && idx >= 0 && idx < LIVEOPS.EVENT_PAD_COUNT && !seenPads.has(idx)) {
            seenPads.add(idx);
            cleanOwned.push(idx);
          }
        }
      }
      cleanOwned.sort((a, b) => a - b);
      ef.owned = cleanOwned;
      ef.claimedTier = (Number.isInteger(ef.claimedTier) && ef.claimedTier >= 0)
        ? Math.min(LIVEOPS.EVENT_TIERS.length, ef.claimedTier)
        : 0;
      ef.lastSettleAt = (typeof ef.lastSettleAt === 'number' && Number.isFinite(ef.lastSettleAt) && ef.lastSettleAt > 0)
        ? ef.lastSettleAt
        : tNow;
    }

    // B33 / U4: Track-Only Seasonal Ladder (auto-rolls over on new UTC month without touching main tower)
    lo.seasonTrophies = uniqueStrings(lo.seasonTrophies);
    const curSeason = LIVEOPS.currentSeason(tNow);
    if (!lo.season || typeof lo.season !== 'object' || lo.season.id !== curSeason.id) {
      lo.season = LIVEOPS.newSeason(tNow);
    } else {
      const sn = lo.season;
      sn.score = (typeof sn.score === 'number' && Number.isFinite(sn.score) && sn.score >= 0) ? Math.floor(sn.score) : 0;
      sn.floors = (Number.isInteger(sn.floors) && sn.floors >= 0) ? sn.floors : 0;
      sn.prestiges = (Number.isInteger(sn.prestiges) && sn.prestiges >= 0) ? sn.prestiges : 0;
      sn.contracts = (Number.isInteger(sn.contracts) && sn.contracts >= 0) ? sn.contracts : 0;
      sn.challenges = (Number.isInteger(sn.challenges) && sn.challenges >= 0) ? sn.challenges : 0;
      const seenTiers = new Set();
      const cleanTiers = [];
      if (Array.isArray(sn.claimedTiers)) {
        for (let i = 0; i < sn.claimedTiers.length; i++) {
          const tid = sn.claimedTiers[i];
          if (LIVEOPS.seasonTierById(tid) && !seenTiers.has(tid)) {
            seenTiers.add(tid);
            cleanTiers.push(tid);
          }
        }
      }
      cleanTiers.sort((a, b) => a - b);
      sn.claimedTiers = cleanTiers;
    }

    return lo;
  }

  // ---- B33 / U4: Automatic Seasonal Score Tracker ----
  function recordSeasonAction(p, kind, amount) {
    if (!enabled || !p || typeof p !== 'object') return null;
    const field = LIVEOPS.normalizeSeasonAction(kind);
    if (!field) return null;
    const lo = ensure(p);
    if (!lo || !lo.season) return null;
    const amt = (typeof amount === 'number' && Number.isFinite(amount) && amount > 0)
      ? Math.floor(amount)
      : 1;
    const pts = amt * LIVEOPS.SEASON_ACTION_POINTS[field];
    lo.season[field] += amt;
    lo.season.score += pts;
    return {
      id: lo.season.id,
      kind: field,
      amount: amt,
      pointsAdded: pts,
      score: lo.season.score,
    };
  }

  // ---- R50: Credit newly earned prestige stars to lifetime high-water mark ----
  function recordStarsEarned(p, delta) {
    const lo = ensure(p);
    if (!lo) return 0;
    lo.lifetimeStars = LIVEOPS.updateLifetimeStars(lo.lifetimeStars, p.stars || 0, delta);
    return lo.lifetimeStars;
  }

  // ---- B34 + R50: Daily Login Hook ----
  function onLogin(p, s) {
    const lo = ensure(p);
    if (!lo) return null;

    // Sync lifetimeStars high-water mark before applying login.
    lo.lifetimeStars = LIVEOPS.updateLifetimeStars(lo.lifetimeStars, p.stars || 0, 0);

    const dayStr = LIVEOPS.dayStringUTC(now());
    const res = LIVEOPS.applyDailyLogin(lo, dayStr);
    p.liveOps = res.liveOps;
    p.streak = p.liveOps.streak;
    p.lastDaily = p.liveOps.lastDay;

    if (res.changed && res.reward) {
      if (rewardCash) res.reward = { ...res.reward, cash: rewardCash(p, res.reward.cash, res.reward.cash / 10) };
      grantReward(p, res.reward);
    }

    if (s && toast && res.changed) {
      if (res.shieldUsed) {
        toast(s, `🛡️ Streak Shield saved your ${res.streak}-day login streak! (${res.shields}/${LIVEOPS.MAX_SHIELDS} left)`, 'good');
      } else if (res.shieldEarned) {
        toast(s, `🔥 Day ${res.streak} streak! Earned +1 🛡️ Streak Shield!`, 'good');
      } else if (res.status === 'reset') {
        toast(s, `📅 Welcome back! Starting a fresh Day 1 login streak.`, 'info');
      } else {
        toast(s, `🔥 Daily Login Day ${res.streak}: +$${res.reward.cash}, +${res.reward.shards} Shards`, 'good');
      }
    }

    return res;
  }

  // ---- Combined Multiplier Hook (Hot Ores x Active Surge x Lifetime Prestige x Event Trophies) ----
  function activeMultBreakdown(p, themeId, tNow) {
    const t = (typeof tNow === 'number' && Number.isFinite(tNow)) ? tNow : now();
    if (!enabled) {
      return { total: 1, hot: 1, surge: 1, prestige: 1, eventTrophy: 1, crateKeyChance: 0 };
    }
    const hot = process.env.LIVEOPS_HOT === '0' ? 1 : LIVEOPS.hotMult(themeId, t);
    const lo = (p && typeof p === 'object' && p.liveOps && typeof p.liveOps === 'object') ? p.liveOps : null;
    const heldStars = (p && typeof p.stars === 'number' && Number.isFinite(p.stars) && p.stars > 0) ? p.stars : 0;
    const lifetimeStars = lo ? LIVEOPS.updateLifetimeStars(lo.lifetimeStars, heldStars, 0) : heldStars;
    const surgeInfo = LIVEOPS.surgeStatus(lo, t);
    const surge = surgeInfo.mult;
    const prestige = LIVEOPS.lifetimePrestigeMult(lifetimeStars);
    const eventTrophy = LIVEOPS.eventTrophyMult(lo && lo.eventTrophies);
    return {
      total: round4(hot * surge * prestige * eventTrophy),
      hot,
      surge,
      prestige,
      eventTrophy,
      crateKeyChance: surgeInfo.crateKeyChance,
    };
  }

  function activeMult(p, themeId, tNow) {
    return activeMultBreakdown(p, themeId, tNow).total;
  }

  function statePayload(s, extra) {
    const p = s && s.p ? s.p : null;
    const lo = ensure(p);
    const tNow = now();
    const hot = LIVEOPS.hotThemes(tNow);
    const surge = LIVEOPS.surgeStatus(lo, tNow);
    const clocks = LIVEOPS.clockStatus(lo, tNow);
    const lifetimeStars = lo ? lo.lifetimeStars : 0;
    const prestigeMult = LIVEOPS.lifetimePrestigeMult(lifetimeStars);
    const curEvent = LIVEOPS.currentEventFloor(tNow);
    const curSeason = LIVEOPS.currentSeason(tNow);
    if (lo) settleEventFloor(lo, tNow);
    const eventTrophies = lo && Array.isArray(lo.eventTrophies) ? lo.eventTrophies.slice() : [];
    const eventTrophyMult = LIVEOPS.eventTrophyMult(eventTrophies);
    const ef = lo && lo.eventFloor ? lo.eventFloor : LIVEOPS.newEventFloor(tNow);
    const sn = lo && lo.season ? lo.season : LIVEOPS.newSeason(tNow);
    const seasonTrophies = lo && Array.isArray(lo.seasonTrophies) ? lo.seasonTrophies.slice() : [];

    const mults = {};
    for (let i = 0; i < LIVEOPS.THEME_IDS.length; i++) {
      const tid = LIVEOPS.THEME_IDS[i];
      mults[tid] = activeMult(p, tid, tNow);
    }

    return {
      t: 'liveOps',
      enabled,
      now: tNow,
      hot,
      surge,
      clocks,
      streak: lo ? lo.streak : 0,
      lastDay: lo ? lo.lastDay : '',
      shields: lo ? lo.shields : 0,
      maxShields: LIVEOPS.MAX_SHIELDS,
      shieldCost: LIVEOPS.SHIELD_COST_CASH,
      lifetimeStars,
      prestigeMult,
      eventFloor: {
        quarter: curEvent.quarter,
        id: curEvent.id,
        name: curEvent.name,
        icon: curEvent.icon,
        color: curEvent.color,
        startsAt: curEvent.startsAt,
        endsAt: curEvent.endsAt,
        remainingMs: curEvent.remainingMs,
        cash: ef.cash,
        income: LIVEOPS.eventFloorIncome(ef.owned, curEvent),
        owned: ef.owned.slice(),
        claimedTier: ef.claimedTier,
        pads: curEvent.pads,
        tiers: curEvent.tiers,
      },
      eventTrophies,
      eventTrophyMult,
      season: {
        id: curSeason.id,
        startsAt: curSeason.startsAt,
        endsAt: curSeason.endsAt,
        remainingMs: curSeason.remainingMs,
        score: sn.score,
        floors: sn.floors,
        prestiges: sn.prestiges,
        contracts: sn.contracts,
        challenges: sn.challenges,
        claimedTiers: sn.claimedTiers.slice(),
        tiers: curSeason.tiers,
      },
      seasonTrophies,
      mults,
      ...(extra || {}),
    };
  }

  // ---- Server-Authoritative Message Handlers ----
  const handlers = {
    liveOpsState(s) {
      if (!enabled) return err(s, 'Live Ops is disabled on this server.');
      if (!s || !s.p) return err(s, 'Not signed in.');
      ensure(s.p);
      send(s, statePayload(s));
    },

    liveOpsClaimClock(s, m) {
      if (!enabled) return err(s, 'Live Ops is disabled on this server.');
      if (!s || !s.p) return err(s, 'Not signed in.');
      const id = m && typeof m.id === 'string' ? m.id.trim() : '';
      const def = LIVEOPS.clockById(id);
      if (!def) return err(s, 'Unknown check-in clock.');

      const lo = ensure(s.p);
      const tNow = now();
      const status = LIVEOPS.clockStatus(lo, tNow);
      const entry = status.byId[id];
      if (!entry || !entry.ready) {
        const mins = Math.ceil((entry ? entry.remainingMs : def.cooldownMs) / 60000);
        return err(s, `${def.name} is not ready yet (${mins}m remaining).`);
      }

      lo.clocks[id].lastClaimAt = tNow;
      lo.clocks[id].claims += 1;

      const reward = rewardCash ? { ...entry.reward, cash: rewardCash(s.p, entry.reward.cash, entry.reward.cash / 10) } : entry.reward;
      grantReward(s.p, reward);

      if (toast) {
        toast(s, `${def.icon} Claimed ${def.name}: +$${reward.cash}, +${reward.shards} Shards!`, 'good');
      }
      send(s, statePayload(s, { action: 'claimClock', claimed: id, reward }));
    },

    liveOpsBuyShield(s) {
      if (!enabled) return err(s, 'Live Ops is disabled on this server.');
      if (!s || !s.p) return err(s, 'Not signed in.');
      const lo = ensure(s.p);

      if (lo.shields >= LIVEOPS.MAX_SHIELDS) {
        return err(s, `Streak Shields are full (${LIVEOPS.MAX_SHIELDS}/${LIVEOPS.MAX_SHIELDS}).`);
      }

      const cost = LIVEOPS.SHIELD_COST_CASH;
      const cash = Number(s.p.cash) || 0;
      if (cash + 1e-6 < cost) {
        return err(s, `Need $${cost} to buy a Streak Shield (you have $${Math.floor(cash)}).`);
      }

      s.p.cash = Math.max(0, cash - cost);
      lo.shields += 1;

      if (toast) {
        toast(s, `🛡️ Bought a Streak Shield! (${lo.shields}/${LIVEOPS.MAX_SHIELDS})`, 'good');
      }
      send(s, statePayload(s, { action: 'buyShield', cost, shields: lo.shields }));
    },

    liveOpsTriggerSurge(s, m) {
      if (!enabled) return err(s, 'Live Ops is disabled on this server.');
      if (!s || !s.p) return err(s, 'Not signed in.');
      const kind = m && typeof m.kind === 'string' ? m.kind.trim() : '';
      const def = LIVEOPS.surgeByKind(kind);
      if (!def) return err(s, 'Unknown surge kind (use power_surge or vip_rush).');

      const lo = ensure(s.p);
      const tNow = now();
      const st = LIVEOPS.surgeStatus(lo, tNow);
      if (st.active) {
        return err(s, `${st.name} is already active (${Math.ceil(st.remainingMs / 1000)}s left).`);
      }
      if (st.cooldownMs > 0) {
        return err(s, `Mini-emergency is on cooldown (${Math.ceil(st.cooldownMs / 1000)}s remaining).`);
      }

      lo.surge = {
        kind: def.id,
        startedAt: tNow,
        endsAt: tNow + def.durationMs,
        cooldownUntil: tNow + LIVEOPS.SURGE_COOLDOWN_MS,
        triggers: (lo.surge && Number.isInteger(lo.surge.triggers) ? lo.surge.triggers : 0) + 1,
      };

      let bonusKey = null;
      if (def.crateKeyChance > 0 && rng() < def.crateKeyChance) {
        grantKey(s.p, 'common', 1);
        bonusKey = 'common';
      }

      if (toast) {
        const keyMsg = bonusKey ? ' +1 🗝️ Common Key!' : '';
        toast(s, `${def.icon} ${def.name} activated for ${Math.round(def.durationMs / 1000)}s (x${def.mult})!${keyMsg}`, 'good');
      }
      send(s, statePayload(s, { action: 'triggerSurge', kind: def.id, bonusKey }));
    },

    // ---- B31: Quarterly Event Floor Handlers ----
    liveOpsEventBuy(s, m) {
      if (!enabled) return err(s, 'Live Ops is disabled on this server.');
      if (!s || !s.p) return err(s, 'Not signed in.');
      const lo = ensure(s.p);
      const tNow = now();
      settleEventFloor(lo, tNow);

      const cur = LIVEOPS.currentEventFloor(tNow);
      const ef = lo.eventFloor;
      const idx = Number(m && m.idx);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cur.pads.length) {
        return err(s, 'Invalid event floor pad index.');
      }
      if (ef.owned.includes(idx)) {
        return err(s, 'Event pad already built.');
      }
      if (idx !== ef.owned.length) {
        return err(s, `Build event pad #${ef.owned.length + 1} first.`);
      }

      const pad = cur.pads[idx];
      if (ef.cash + 1e-6 < pad.cost) {
        return err(s, `Need $${pad.cost} Event Cash for ${pad.name} (you have $${Math.floor(ef.cash)}).`);
      }

      ef.cash = Math.max(0, Math.round((ef.cash - pad.cost) * 100) / 100);
      ef.owned.push(idx);

      if (toast) {
        toast(s, `${cur.icon} Built ${pad.name} (${ef.owned.length}/${cur.pads.length})!`, 'good');
      }
      send(s, statePayload(s, { action: 'eventBuy', idx, pad }));
    },

    liveOpsEventClaim(s) {
      if (!enabled) return err(s, 'Live Ops is disabled on this server.');
      if (!s || !s.p) return err(s, 'Not signed in.');
      const lo = ensure(s.p);
      const tNow = now();
      const cur = LIVEOPS.currentEventFloor(tNow);
      const ef = lo.eventFloor;

      const nextTier = ef.claimedTier + 1;
      if (nextTier > LIVEOPS.EVENT_TIERS.length) {
        return err(s, 'All Event Floor milestones for this quarter have already been claimed.');
      }
      const tierDef = LIVEOPS.EVENT_TIERS[nextTier - 1];
      if (ef.owned.length < tierDef.pads) {
        return err(s, `Build ${tierDef.pads} event pads to claim Tier ${nextTier} (${ef.owned.length}/${tierDef.pads}).`);
      }

      const cosmeticId = tierDef.cosmeticSuffix ? `${cur.id}_${tierDef.cosmeticSuffix}` : null;
      const reward = {
        dust: tierDef.dust || 0,
        keys: tierDef.keys ? { ...tierDef.keys } : {},
        cosmetic: cosmeticId,
        trophy: !!tierDef.trophy,
      };
      grantReward(s.p, reward);
      ef.claimedTier = nextTier;

      if (tierDef.trophy && !lo.eventTrophies.includes(cur.quarter)) {
        lo.eventTrophies.push(cur.quarter);
      }

      if (toast) {
        const trophyNote = tierDef.trophy ? ' + 🏆 Permanent +1% Event Trophy!' : '';
        toast(s, `${cur.icon} Claimed ${cur.name} Tier ${nextTier}!${trophyNote}`, 'good');
      }
      send(s, statePayload(s, { action: 'eventClaim', tier: nextTier, reward }));
    },

    // ---- B33 / U4: Track-Only Seasonal Ladder Claim Handler ----
    liveOpsSeasonClaim(s, m) {
      if (!enabled) return err(s, 'Live Ops is disabled on this server.');
      if (!s || !s.p) return err(s, 'Not signed in.');
      const lo = ensure(s.p);
      const tierNum = Number(m && m.tier);
      const tierDef = LIVEOPS.seasonTierById(tierNum);
      if (!tierDef) return err(s, 'Unknown season tier.');

      const sn = lo.season;
      if (sn.claimedTiers.includes(tierDef.tier)) {
        return err(s, `Season Tier ${tierDef.tier} has already been claimed.`);
      }
      if (sn.score < tierDef.score) {
        return err(s, `Need ${tierDef.score} Season Score for Tier ${tierDef.tier} (you have ${sn.score}).`);
      }

      const reward = {
        dust: tierDef.dust || 0,
        keys: tierDef.keys ? { ...tierDef.keys } : {},
        trophy: !!tierDef.trophy,
      };
      grantReward(s.p, reward);
      sn.claimedTiers.push(tierDef.tier);
      sn.claimedTiers.sort((a, b) => a - b);

      if (tierDef.trophy && !lo.seasonTrophies.includes(sn.id)) {
        lo.seasonTrophies.push(sn.id);
      }

      if (toast) {
        const trophyNote = tierDef.trophy ? ` + 🏆 ${sn.id} Season Trophy!` : '';
        toast(s, `🏆 Claimed Season Tier ${tierDef.tier} (${tierDef.name})!${trophyNote}`, 'good');
      }
      send(s, statePayload(s, { action: 'seasonClaim', tier: tierDef.tier, reward }));
    },
  };

  return {
    enabled,
    ensure,
    onLogin,
    recordStarsEarned,
    recordSeasonAction,
    activeMult,
    activeMultBreakdown,
    statePayload,
    handlers,
  };
};
