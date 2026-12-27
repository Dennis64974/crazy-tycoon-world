// 🎰 LUCKY SPIN WHEEL & PAD JACKPOT SYSTEM — server side
// Pattern matches bsm-augments-server.js & empire-server.js:
//   makeLucky(ctx) -> { ensure, onPadBought, statePayload, handlers }.
// Player state p.lucky = LUCKY.newLucky() lives at top-level on the player and is old-save safe.
'use strict';

const LUCKY = require('./shared/lucky.js');

module.exports = function makeLucky(ctx) {
  const c = ctx || {};
  const send = typeof c.send === 'function' ? c.send : () => {};
  const err = typeof c.err === 'function' ? c.err : () => {};
  const toast = typeof c.toast === 'function' ? c.toast : () => {};
  const now = typeof c.now === 'function' ? c.now : () => Date.now();
  const rng = typeof c.rng === 'function' ? c.rng : Math.random;
  const getIncome = typeof c.getIncome === 'function'
    ? c.getIncome
    : (p) => {
        if (!p || typeof p !== 'object') return 10;
        const rate = Number(p.incomePerSec || p.prodRate || 0);
        return Number.isFinite(rate) && rate > 0 ? rate : 10;
      };
  const giveKey = typeof c.giveKey === 'function'
    ? c.giveKey
    : (p, kind, n = 1) => {
        if (!p.keys || typeof p.keys !== 'object') p.keys = { common: 0, rare: 0, legendary: 0 };
        p.keys[kind] = (p.keys[kind] || 0) + n;
      };
  const customApplyReward = typeof c.applyReward === 'function' ? c.applyReward : null;

  // ---- Old-save safe initializer & sanitizer ----
  function ensure(p) {
    if (!p || typeof p !== 'object') return null;
    if (!p.lucky || typeof p.lucky !== 'object') {
      p.lucky = LUCKY.newLucky();
      return p.lucky;
    }

    const l = p.lucky;
    const rawTokens = Number(l.tokens);
    l.tokens = Number.isFinite(rawTokens)
      ? Math.max(0, Math.min(LUCKY.MAX_TOKENS, Math.floor(rawTokens)))
      : 0;

    const rawPads = Number(l.padsProgress);
    l.padsProgress = Number.isFinite(rawPads) && rawPads > 0
      ? Math.floor(rawPads) % LUCKY.PADS_PER_TOKEN
      : 0;

    const rawLast = Number(l.lastFreeSpinAt);
    l.lastFreeSpinAt = Number.isFinite(rawLast) && rawLast > 0 ? rawLast : 0;

    const rawPity = Number(l.pity);
    l.pity = Number.isFinite(rawPity) && rawPity > 0
      ? Math.min(LUCKY.PITY_JACKPOT_AT - 1, Math.floor(rawPity))
      : 0;

    const rawTotal = Number(l.totalSpins);
    l.totalSpins = Number.isFinite(rawTotal) && rawTotal > 0 ? Math.floor(rawTotal) : 0;

    const rawJackpots = Number(l.jackpots);
    l.jackpots = Number.isFinite(rawJackpots) && rawJackpots > 0 ? Math.floor(rawJackpots) : 0;

    const cleanHistory = [];
    if (Array.isArray(l.history)) {
      const start = Math.max(0, l.history.length - LUCKY.MAX_HISTORY);
      for (let i = start; i < l.history.length; i++) {
        const h = l.history[i];
        if (!h || typeof h !== 'object') continue;
        if (typeof h.sliceId !== 'string' || !LUCKY.sliceById(h.sliceId)) continue;
        cleanHistory.push({
          at: Number.isFinite(Number(h.at)) ? Number(h.at) : 0,
          sliceId: h.sliceId,
          name: typeof h.name === 'string' ? h.name : LUCKY.sliceById(h.sliceId).name,
          rewardText: typeof h.rewardText === 'string' ? h.rewardText : '',
          usedFree: Boolean(h.usedFree),
          pityTriggered: Boolean(h.pityTriggered),
        });
      }
    }
    l.history = cleanHistory;

    const rawSessionStart = Number(l.sessionStartAt);
    l.sessionStartAt = Number.isFinite(rawSessionStart) && rawSessionStart > 0 ? rawSessionStart : 0;

    const rawSessionTier = Number(l.sessionTierClaimed);
    l.sessionTierClaimed = Number.isFinite(rawSessionTier) && rawSessionTier > 0
      ? Math.min(LUCKY.SESSION_DROPS.length, Math.floor(rawSessionTier))
      : 0;

    l.sessionDay = typeof l.sessionDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(l.sessionDay)
      ? l.sessionDay
      : '';

    return l;
  }

  // ---- Start or rollover Active-Play Session Drop clock cleanly (UTC day reset) ----
  function syncSession(l, tNow) {
    if (!l || typeof l !== 'object') return;
    const day = LUCKY.utcDayKey(tNow);
    if (l.sessionDay !== day) {
      l.sessionDay = day;
      l.sessionStartAt = tNow;
      l.sessionTierClaimed = 0;
    } else if (!Number.isFinite(l.sessionStartAt) || l.sessionStartAt <= 0 || l.sessionStartAt > tNow) {
      l.sessionStartAt = tNow;
    }
  }

  function formatCash(amount) {
    const n = Math.max(0, Math.floor(Number(amount) || 0));
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + n;
  }

  // ---- Safe default reward application on s.p ----
  function applyDefaultReward(s, slice, tNow) {
    const p = s.p;
    const r = slice.reward || {};
    const income = Math.max(1, Number(getIncome(p)) || 10);

    switch (slice.id) {
      case 'cash_small': {
        const cash = Math.max(10, Math.round(income * (r.secs || 30)));
        p.cash = (Number(p.cash) || 0) + cash;
        return `+${formatCash(cash)} Cash (30s income)`;
      }
      case 'cash_big': {
        const cash = Math.max(30, Math.round(income * (r.secs || 90)));
        p.cash = (Number(p.cash) || 0) + cash;
        return `+${formatCash(cash)} Cash (90s income)`;
      }
      case 'fever_full': {
        if (p.fever && typeof p.fever === 'object') {
          p.fever.charge = 100;
          p.fever.pct = 100;
        } else {
          p.fever = 100;
        }
        return '🔥 Hyper-Fever filled to 100%!';
      }
      case 'key_common': {
        giveKey(p, 'common', r.count || 1);
        return '+1 📦 Common Crate Key';
      }
      case 'surge_2x': {
        if (!p.boosts || typeof p.boosts !== 'object') p.boosts = {};
        const dur = r.durationMs || LUCKY.SURGE_DURATION_MS;
        p.boosts.overdrive = Math.max(tNow, Number(p.boosts.overdrive) || 0) + dur;
        return '⚡ 3-Min ×2 Production Surge!';
      }
      case 'dust_pack': {
        const amt = r.amount || 150;
        p.dust = (Number(p.dust) || 0) + amt;
        return `+${amt} ✨ Cosmetic Dust`;
      }
      case 'key_rare': {
        giveKey(p, 'rare', r.count || 1);
        return '+1 💎 Rare Crate Key';
      }
      case 'jackpot': {
        const cash = Math.max(100, Math.round(income * (r.secs || 300)));
        const keys = r.keyCount || 2;
        const dust = r.dust || 300;
        const stars = r.stars || 5;
        p.cash = (Number(p.cash) || 0) + cash;
        giveKey(p, r.key || 'rare', keys);
        p.dust = (Number(p.dust) || 0) + dust;
        p.stars = (Number(p.stars) || 0) + stars;
        return `👑 MEGA JACKPOT: +${formatCash(cash)}, +${keys} Rare Keys, +${dust} Dust, +${stars}⭐ Stars!`;
      }
      default:
        return slice.desc || slice.name;
    }
  }

  function statePayload(s, extra) {
    const p = s && s.p;
    const l = ensure(p);
    const tNow = now();
    syncSession(l, tNow);
    const payload = {
      t: 'luckyState',
      ...LUCKY.stateView(l, tNow),
    };
    if (extra && typeof extra === 'object') Object.assign(payload, extra);
    return payload;
  }

  // ---- Pad-purchase hook: earn +1 Spin Token every PADS_PER_TOKEN pads ----
  function onPadBought(s, count = 1) {
    if (!s || !s.p) return { added: 0, tokens: 0, padsProgress: 0 };
    const l = ensure(s.p);
    const n = Number.isFinite(Number(count)) ? Math.max(0, Math.floor(Number(count))) : 0;
    if (n <= 0) return { added: 0, tokens: l.tokens, padsProgress: l.padsProgress };

    l.padsProgress += n;
    const earned = Math.floor(l.padsProgress / LUCKY.PADS_PER_TOKEN);
    l.padsProgress = l.padsProgress % LUCKY.PADS_PER_TOKEN;

    let added = 0;
    if (earned > 0) {
      const room = Math.max(0, LUCKY.MAX_TOKENS - l.tokens);
      added = Math.min(earned, room);
      l.tokens += added;

      if (added > 0) {
        toast(
          s,
          `🎰 +${added} Lucky Spin Token${added > 1 ? 's' : ''}! (${l.tokens}/${LUCKY.MAX_TOKENS})`,
          'good'
        );
        send(s, statePayload(s, { action: 'padToken', added }));
      } else {
        send(s, statePayload(s, { action: 'padTokenCap', added: 0 }));
      }
    }

    return { added, tokens: l.tokens, padsProgress: l.padsProgress };
  }

  // ---- Server-authoritative handlers ----
  const handlers = {
    luckyState(s) {
      if (!s || !s.p) return null;
      ensure(s.p);
      const payload = statePayload(s);
      send(s, payload);
      return payload;
    },

    luckySpin(s) {
      if (!s || !s.p) return null;
      const l = ensure(s.p);
      const tNow = now();
      const freeReady = LUCKY.freeSpinReady(l, tNow);

      if (!freeReady && l.tokens < 1) {
        const leftSec = Math.ceil(LUCKY.freeSpinInMs(l, tNow) / 1000);
        err(s, `No Spin Tokens left. Next Free Spin in ${leftSec}s.`);
        return null;
      }

      if (freeReady) {
        l.lastFreeSpinAt = tNow;
      } else {
        l.tokens -= 1;
      }

      const nextPity = l.pity + 1;
      const { sliceIndex, slice, pityTriggered } = LUCKY.rollSlice(rng, nextPity);

      l.totalSpins += 1;
      if (slice.id === 'jackpot' || pityTriggered) {
        l.pity = 0;
        l.jackpots += 1;
      } else {
        l.pity = nextPity;
      }

      let rewardText = '';
      if (customApplyReward) {
        const res = customApplyReward(s, slice);
        if (typeof res === 'string' && res.trim()) {
          rewardText = res;
        } else if (res && typeof res === 'object' && typeof res.rewardText === 'string' && res.rewardText.trim()) {
          rewardText = res.rewardText;
        } else {
          rewardText = slice.desc || slice.name;
        }
      } else {
        rewardText = applyDefaultReward(s, slice, tNow);
      }

      l.history.push({
        at: tNow,
        sliceId: slice.id,
        name: slice.name,
        rewardText,
        usedFree: freeReady,
        pityTriggered,
      });
      if (l.history.length > LUCKY.MAX_HISTORY) {
        l.history = l.history.slice(-LUCKY.MAX_HISTORY);
      }

      const result = {
        t: 'luckySpinResult',
        sliceIndex,
        slice,
        rewardText,
        usedFree: freeReady,
        pityTriggered,
        lucky: LUCKY.stateView(l, tNow),
      };
      send(s, result);
      return result;
    },

    luckyClaimSession(s) {
      if (!s || !s.p) return null;
      const p = s.p;
      const l = ensure(p);
      const tNow = now();
      syncSession(l, tNow);

      const status = LUCKY.sessionStatus(l, tNow);
      if (status.sessionTier >= LUCKY.SESSION_DROPS.length || !status.nextDrop) {
        err(s, 'All 3 Active-Play Session Drops already claimed today! Resets at 00:00 UTC.');
        return null;
      }
      if (!status.sessionClaimable) {
        const leftSec = Math.ceil(status.sessionNextMs / 1000);
        err(s, `Session Drop Tier ${status.nextDrop.tier} unlocks in ${leftSec}s of active play.`);
        return null;
      }

      const drop = status.nextDrop;
      const room = Math.max(0, LUCKY.MAX_TOKENS - l.tokens);
      const tokensAdded = Math.min(drop.tokens || 0, room);
      l.tokens += tokensAdded;

      const dustAdded = drop.dust || 0;
      if (dustAdded > 0) {
        p.dust = (Number(p.dust) || 0) + dustAdded;
      }

      if (drop.key && drop.keyCount > 0) {
        giveKey(p, drop.key, drop.keyCount);
      }

      l.sessionTierClaimed = drop.tier;

      toast(s, `🎁 Active-Play Tier ${drop.tier} Drop: ${drop.desc}!`, 'good');
      const payload = statePayload(s, {
        action: 'sessionDrop',
        claimedTier: drop.tier,
        drop,
        tokensAdded,
        dustAdded,
      });
      send(s, payload);
      return payload;
    },
  };

  return {
    ensure,
    onPadBought,
    statePayload,
    handlers,
  };
};
