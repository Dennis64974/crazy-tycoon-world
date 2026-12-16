// 🔥 LIVE OPS, MARKET TRENDS & RETENTION — server side (B14, B15, B34, B35, R50).
// Pattern matches robots-server.js & pads-server.js:
//   makeLiveOps(ctx) -> { enabled, ensure, onLogin, recordStarsEarned, activeMult, activeMultBreakdown, statePayload, handlers }.
// Server-authoritative: validates check-in clock cooldowns, streak shield purchases & caps,
// optional mini-emergency surge cooldowns, and spend-without-regret lifetime prestige high-water mark.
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

  function grantReward(p, reward) {
    if (!p || !reward || typeof reward !== 'object') return;
    if (typeof reward.cash === 'number' && Number.isFinite(reward.cash) && reward.cash > 0) {
      p.cash = (Number(p.cash) || 0) + reward.cash;
    }
    if (typeof reward.shards === 'number' && Number.isFinite(reward.shards) && reward.shards > 0) {
      if (!p.mine || typeof p.mine !== 'object') p.mine = { shards: 0 };
      p.mine.shards = (Number(p.mine.shards) || 0) + reward.shards;
    }
    if (reward.keys && typeof reward.keys === 'object') {
      const kinds = Object.keys(reward.keys);
      for (let i = 0; i < kinds.length; i++) {
        grantKey(p, kinds[i], reward.keys[kinds[i]]);
      }
    }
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

    return lo;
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

  // ---- Combined Multiplier Hook (Hot Ores x Active Surge x Lifetime Prestige) ----
  function activeMultBreakdown(p, themeId, tNow) {
    const t = (typeof tNow === 'number' && Number.isFinite(tNow)) ? tNow : now();
    if (!enabled) {
      return { total: 1, hot: 1, surge: 1, prestige: 1, crateKeyChance: 0 };
    }
    const hot = process.env.LIVEOPS_HOT === '0' ? 1 : LIVEOPS.hotMult(themeId, t);
    const lo = (p && typeof p === 'object' && p.liveOps && typeof p.liveOps === 'object') ? p.liveOps : null;
    const heldStars = (p && typeof p.stars === 'number' && Number.isFinite(p.stars) && p.stars > 0) ? p.stars : 0;
    const lifetimeStars = lo ? LIVEOPS.updateLifetimeStars(lo.lifetimeStars, heldStars, 0) : heldStars;
    const surgeInfo = LIVEOPS.surgeStatus(lo, t);
    const surge = surgeInfo.mult;
    const prestige = LIVEOPS.lifetimePrestigeMult(lifetimeStars);
    return {
      total: round4(hot * surge * prestige),
      hot,
      surge,
      prestige,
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

      const reward = entry.reward;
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
  };

  return {
    enabled,
    ensure,
    onLogin,
    recordStarsEarned,
    activeMult,
    activeMultBreakdown,
    statePayload,
    handlers,
  };
};
