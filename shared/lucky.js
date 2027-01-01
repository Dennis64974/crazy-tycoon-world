// 🎰 LUCKY SPIN WHEEL & PAD JACKPOT SYSTEM
// Shared by server and client; UMD global LUCKY. Pure data & pure math only.
(function (root) {
  'use strict';

  const FREE_SPIN_CD_MS = 15 * 60 * 1000; // 1 free spin every 15 min active play
  const PADS_PER_TOKEN = 20;              // 1 bonus Spin Token every 20 pads bought
  const MAX_TOKENS = 25;                  // max banked Spin Tokens
  const PITY_JACKPOT_AT = 12;             // guaranteed Jackpot every 12 spins
  const MAX_HISTORY = 10;                 // keep last 10 spin results
  const SURGE_DURATION_MS = 3 * 60 * 1000;
  const SURGE_MULT = 2;

  // Active-Play Session Drops: 6 escalating in-session gifts (reset each UTC day)
  const SESSION_DROPS = [
    {
      tier: 1,
      delayMs: 5 * 60 * 1000, // 5 min active
      label: '5m Active Gift',
      tokens: 1,
      dust: 50,
      key: null,
      keyCount: 0,
      desc: '+1 🎰 Spin Token + 50 ✨ Dust',
    },
    {
      tier: 2,
      delayMs: 15 * 60 * 1000, // 15 min active
      label: '15m Active Gift',
      tokens: 2,
      dust: 100,
      key: 'common',
      keyCount: 1,
      desc: '+2 🎰 Spin Tokens + 100 ✨ Dust + 1 📦 Common Key',
    },
    {
      tier: 3,
      delayMs: 30 * 60 * 1000, // 30 min active
      label: '30m Active Gift',
      tokens: 3,
      dust: 250,
      key: 'rare',
      keyCount: 1,
      desc: '+3 🎰 Spin Tokens + 250 ✨ Dust + 1 💎 Rare Key',
    },
    {
      tier: 4,
      delayMs: 60 * 60 * 1000, // 60 min active
      label: '60m Active Gift',
      tokens: 4,
      dust: 400,
      key: 'rare',
      keyCount: 1,
      desc: '+4 🎰 Spin Tokens + 400 ✨ Dust + 1 💎 Rare Key',
    },
    {
      tier: 5,
      delayMs: 90 * 60 * 1000, // 90 min active
      label: '90m Active Gift',
      tokens: 5,
      dust: 600,
      key: 'rare',
      keyCount: 2,
      desc: '+5 🎰 Spin Tokens + 600 ✨ Dust + 2 💎 Rare Keys',
    },
    {
      tier: 6,
      delayMs: 120 * 60 * 1000, // 120 min active
      label: '120m Active Gift',
      tokens: 6,
      dust: 1000,
      key: 'legendary',
      keyCount: 1,
      desc: '+6 🎰 Spin Tokens + 1,000 ✨ Dust + 1 🏆 Legendary Key',
    },
  ];

  const SLICES = [
    {
      id: 'cash_small',
      name: '💵 Quick Cash',
      weight: 18,
      color: '#4ade80',
      rarity: 'common',
      desc: '30 s tower income',
      reward: { type: 'cash_secs', secs: 30 },
    },
    {
      id: 'cash_big',
      name: '💰 Cash Rain',
      weight: 14,
      color: '#22c55e',
      rarity: 'common',
      desc: '90 s tower income',
      reward: { type: 'cash_secs', secs: 90 },
    },
    {
      id: 'fever_full',
      name: '🔥 Instant Hyper-Fever',
      weight: 12,
      color: '#f97316',
      rarity: 'uncommon',
      desc: 'Fills Fever to 100%',
      reward: { type: 'fever_full' },
    },
    {
      id: 'key_common',
      name: '📦 Crate Key',
      weight: 11,
      color: '#38bdf8',
      rarity: 'uncommon',
      desc: '+1 Common Crate Key',
      reward: { type: 'key', key: 'common', count: 1 },
    },
    {
      id: 'surge_2x',
      name: '⚡ 3-Min ×2 Surge',
      weight: 9,
      color: '#eab308',
      rarity: 'rare',
      desc: '3 min ×2 boost',
      reward: { type: 'surge', durationMs: SURGE_DURATION_MS, mult: SURGE_MULT },
    },
    {
      id: 'dust_pack',
      name: '✨ Cosmetic Dust +150',
      weight: 8,
      color: '#c084fc',
      rarity: 'rare',
      desc: '+150 Dust',
      reward: { type: 'dust', amount: 150 },
    },
    {
      id: 'key_rare',
      name: '💎 Rare Crate Key',
      weight: 6,
      color: '#818cf8',
      rarity: 'epic',
      desc: '+1 Rare Crate Key',
      reward: { type: 'key', key: 'rare', count: 1 },
    },
    {
      id: 'dust_mega',
      name: '✨ Mega Dust +350',
      weight: 6,
      color: '#a855f7',
      rarity: 'epic',
      desc: '+350 Dust',
      reward: { type: 'dust', amount: 350 },
    },
    {
      id: 'surge_mega',
      name: '⚡ 5-Min ×3 Overdrive',
      weight: 5,
      color: '#f59e0b',
      rarity: 'epic',
      desc: '5 min ×3 boost',
      reward: { type: 'surge', durationMs: 5 * 60 * 1000, mult: 3 },
    },
    {
      id: 'stars_pack',
      name: '⭐ Prestige Stars +3',
      weight: 5,
      color: '#fde047',
      rarity: 'epic',
      desc: '+3 Prestige Stars',
      reward: { type: 'stars', amount: 3 },
    },
    {
      id: 'key_legendary',
      name: '🏆 Legendary Crate Key',
      weight: 3,
      color: '#ec4899',
      rarity: 'legendary',
      desc: '+1 Legendary Crate Key',
      reward: { type: 'key', key: 'legendary', count: 1 },
    },
    {
      id: 'jackpot',
      name: '👑 MEGA JACKPOT',
      weight: 3,
      color: '#facc15',
      rarity: 'jackpot',
      isJackpot: true,
      desc: '5 min income + 2 Rare Keys + 300 Dust + 5⭐ Stars',
      reward: { type: 'jackpot', secs: 300, key: 'rare', keyCount: 2, dust: 300, stars: 5 },
    },
  ];

  const TOTAL_WEIGHT = SLICES.reduce((acc, s) => acc + s.weight, 0);
  const JACKPOT_INDEX = SLICES.findIndex((s) => s.id === 'jackpot');

  const SLICE_BY_ID = {};
  for (let i = 0; i < SLICES.length; i++) {
    SLICE_BY_ID[SLICES[i].id] = SLICES[i];
  }

  function sliceById(id) {
    return (typeof id === 'string' && Object.prototype.hasOwnProperty.call(SLICE_BY_ID, id))
      ? SLICE_BY_ID[id]
      : null;
  }

  function safeNow(now) {
    const n = Number(now);
    return Number.isFinite(n) && n >= 0 ? n : Date.now();
  }

  function utcDayKey(now) {
    return new Date(safeNow(now)).toISOString().slice(0, 10);
  }

  function newLucky() {
    return {
      tokens: 0,
      padsProgress: 0,
      lastFreeSpinAt: 0,
      pity: 0,
      totalSpins: 0,
      jackpots: 0,
      history: [],
      sessionStartAt: 0,
      sessionTierClaimed: 0,
      sessionDay: '',
    };
  }

  function rollSlice(rng, pityCount) {
    const pity = Number.isFinite(Number(pityCount)) ? Math.max(0, Math.floor(Number(pityCount))) : 0;
    if (pity >= PITY_JACKPOT_AT) {
      return {
        sliceIndex: JACKPOT_INDEX,
        slice: SLICES[JACKPOT_INDEX],
        pityTriggered: true,
      };
    }

    const randFn = typeof rng === 'function' ? rng : Math.random;
    let r = Number(randFn());
    if (!Number.isFinite(r) || r < 0) r = 0;
    if (r >= 1) r = 1 - 1e-12;

    let cursor = r * TOTAL_WEIGHT;
    for (let i = 0; i < SLICES.length; i++) {
      cursor -= SLICES[i].weight;
      if (cursor < 0) {
        return {
          sliceIndex: i,
          slice: SLICES[i],
          pityTriggered: false,
        };
      }
    }

    const lastIdx = SLICES.length - 1;
    return {
      sliceIndex: lastIdx,
      slice: SLICES[lastIdx],
      pityTriggered: false,
    };
  }

  function freeSpinReady(l, now) {
    if (!l || typeof l !== 'object') return true;
    const last = Number(l.lastFreeSpinAt);
    if (!Number.isFinite(last) || last <= 0) return true;
    const tNow = safeNow(now);
    return (tNow - last) >= FREE_SPIN_CD_MS;
  }

  function freeSpinInMs(l, now) {
    if (freeSpinReady(l, now)) return 0;
    const last = Number(l.lastFreeSpinAt);
    const tNow = safeNow(now);
    return Math.max(0, FREE_SPIN_CD_MS - (tNow - last));
  }

  function sessionStatus(l, now) {
    const src = (l && typeof l === 'object') ? l : newLucky();
    const tNow = safeNow(now);
    const curDay = utcDayKey(tNow);
    const storedDay = typeof src.sessionDay === 'string' ? src.sessionDay : '';
    const sameDay = storedDay === curDay;

    const rawTier = Number(src.sessionTierClaimed);
    let sessionTier = (Number.isFinite(rawTier) && rawTier > 0)
      ? Math.min(SESSION_DROPS.length, Math.floor(rawTier))
      : 0;
    if (storedDay !== '' && !sameDay) {
      sessionTier = 0;
    }

    const rawStart = Number(src.sessionStartAt);
    const hasStart = Number.isFinite(rawStart) && rawStart > 0 && (sameDay || storedDay === '');
    const elapsedMs = hasStart ? Math.max(0, tNow - rawStart) : 0;

    if (sessionTier >= SESSION_DROPS.length) {
      return {
        sessionTier: SESSION_DROPS.length,
        sessionElapsedMs: elapsedMs,
        sessionNextMs: 0,
        sessionClaimable: false,
        nextDrop: null,
      };
    }

    const nextDrop = SESSION_DROPS[sessionTier];
    const remaining = hasStart ? Math.max(0, nextDrop.delayMs - elapsedMs) : nextDrop.delayMs;
    return {
      sessionTier,
      sessionElapsedMs: elapsedMs,
      sessionNextMs: remaining,
      sessionClaimable: hasStart && remaining === 0,
      nextDrop,
    };
  }

  function stateView(l, now) {
    const src = (l && typeof l === 'object') ? l : newLucky();
    const tNow = safeNow(now);
    const rawTokens = Number(src.tokens);
    const tokens = Number.isFinite(rawTokens)
      ? Math.max(0, Math.min(MAX_TOKENS, Math.floor(rawTokens)))
      : 0;
    const rawPads = Number(src.padsProgress);
    const padsProgress = Number.isFinite(rawPads)
      ? Math.max(0, Math.min(PADS_PER_TOKEN - 1, Math.floor(rawPads)))
      : 0;
    const rawPity = Number(src.pity);
    const pity = Number.isFinite(rawPity) && rawPity > 0 ? Math.floor(rawPity) : 0;
    const rawTotal = Number(src.totalSpins);
    const totalSpins = Number.isFinite(rawTotal) && rawTotal > 0 ? Math.floor(rawTotal) : 0;
    const rawJackpots = Number(src.jackpots);
    const jackpots = Number.isFinite(rawJackpots) && rawJackpots > 0 ? Math.floor(rawJackpots) : 0;
    const history = Array.isArray(src.history) ? src.history.slice(-MAX_HISTORY) : [];
    const freeReady = freeSpinReady(src, tNow);
    const cdLeft = freeReady ? 0 : freeSpinInMs(src, tNow);
    const sess = sessionStatus(src, tNow);

    return {
      tokens,
      maxTokens: MAX_TOKENS,
      padsProgress,
      padsPerToken: PADS_PER_TOKEN,
      freeSpinInMs: cdLeft,
      freeReady,
      freeSpinCdMs: FREE_SPIN_CD_MS,
      pity,
      pityAt: PITY_JACKPOT_AT,
      totalSpins,
      jackpots,
      history,
      slices: SLICES,
      sessionTier: sess.sessionTier,
      sessionNextMs: sess.sessionNextMs,
      sessionClaimable: sess.sessionClaimable,
      sessionDrops: SESSION_DROPS,
    };
  }

  const LUCKY = {
    FREE_SPIN_CD_MS,
    PADS_PER_TOKEN,
    MAX_TOKENS,
    PITY_JACKPOT_AT,
    MAX_HISTORY,
    SURGE_DURATION_MS,
    SURGE_MULT,
    SESSION_DROPS,
    SLICES,
    TOTAL_WEIGHT,
    JACKPOT_INDEX,
    SLICE_BY_ID,
    sliceById,
    utcDayKey,
    newLucky,
    rollSlice,
    freeSpinReady,
    freeSpinInMs,
    sessionStatus,
    stateView,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = LUCKY;
  else root.LUCKY = LUCKY;
})(typeof globalThis !== 'undefined' ? globalThis : window);
