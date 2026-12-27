// 🛡️ GUILDS 2.0: WEEKLY GUILD WARS, GUILD LEVEL PERKS & SHARED TROPHIES
// Shared by server and client (UMD global GUILD_WARS).
// - Weekly UTC War Cycle (Monday 00:00:00 UTC rollover, ISO-8601 week ID: W_YYYY_WW)
// - Guild Levels 1..10 with permanent stacking Guild Perks for all members:
//     * incomeMult(lv):     +3% per level (Lv 10 = +30% global tower income)
//     * robotLuckBonus(lv): +2% per level (Lv 10 = +20% robot luck)
//     * xpMult(lv):         +2% per level (Lv 10 = +20% Mastery XP)
// - 5 Weekly Guild War Tiers (500 / 1500 / 3500 / 7000 / 12000 War Points)
//   awarding Dust, Crate Keys, Spin Tokens, and a Weekly Guild Trophy badge.
(function (root) {
  'use strict';

  const DAY_MS = 86400000;
  const WEEK_MS = 7 * DAY_MS;

  const MIN_GUILD_LEVEL = 1;
  const MAX_GUILD_LEVEL = 10;

  const INCOME_PER_LEVEL = 0.03;      // +3% per guild level (max +30%)
  const ROBOT_LUCK_PER_LEVEL = 0.02;  // +2% per guild level (max +20%)
  const XP_PER_LEVEL = 0.02;          // +2% per guild level (max +20%)

  const ACTION_POINTS = {
    floor: 15,
    prestige: 120,
    boss: 40,
    expedition: 35,
    coop: 60,
    padBulk: 5,
  };

  const ACTION_ALIASES = {
    floor: 'floor',
    floors: 'floor',
    prestige: 'prestige',
    prestiges: 'prestige',
    boss: 'boss',
    bosses: 'boss',
    expedition: 'expedition',
    expeditions: 'expedition',
    coop: 'coop',
    'co-op': 'coop',
    padbulk: 'padBulk',
    pad_bulk: 'padBulk',
    padBulk: 'padBulk',
  };

  const WAR_TIERS = [
    { tier: 1, name: 'Bronze Skirmish', points: 500,   dust: 60,   keys: { common: 1 },    spinTokens: 1, trophy: false },
    { tier: 2, name: 'Silver Assault',  points: 1500,  dust: 150,  keys: { common: 2 },    spinTokens: 2, trophy: false },
    { tier: 3, name: 'Gold Vanguard',   points: 3500,  dust: 300,  keys: { rare: 1 },      spinTokens: 3, trophy: false },
    { tier: 4, name: 'Platinum Siege',  points: 7000,  dust: 600,  keys: { rare: 2 },      spinTokens: 4, trophy: false },
    { tier: 5, name: 'Mythic Dominion', points: 12000, dust: 1200, keys: { legendary: 1 }, spinTokens: 5, trophy: true  },
  ];

  function safeNow(nowMs) {
    return (typeof nowMs === 'number' && Number.isFinite(nowMs)) ? nowMs : Date.now();
  }

  function round4(n) {
    return Math.round(n * 10000) / 10000;
  }

  function clampPerkLevel(lv) {
    const n = Number(lv);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.min(MAX_GUILD_LEVEL, Math.floor(n));
  }

  // ---------------- Weekly UTC War Cycle (ISO-8601 Monday 00:00 UTC) ----------------
  function weekWindow(nowMs) {
    const tNow = safeNow(nowMs);
    const d = new Date(tNow);
    const dow = (d.getUTCDay() + 6) % 7; // Monday = 0 .. Sunday = 6
    const startsAt = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow, 0, 0, 0);
    const endsAt = startsAt + WEEK_MS;

    // ISO-8601 week year is the year of Thursday in the same week
    const thursday = new Date(startsAt + 3 * DAY_MS);
    const isoYear = thursday.getUTCFullYear();
    const jan4 = Date.UTC(isoYear, 0, 4, 0, 0, 0);
    const jan4Dow = (new Date(jan4).getUTCDay() + 6) % 7;
    const week1Monday = jan4 - jan4Dow * DAY_MS;
    const weekNum = Math.floor((startsAt - week1Monday) / WEEK_MS) + 1;
    const weekId = `W_${isoYear}_${String(weekNum).padStart(2, '0')}`;

    return {
      weekId,
      isoYear,
      weekNum,
      startsAt,
      endsAt,
      remainingMs: Math.max(0, endsAt - tNow),
    };
  }

  function currentWeekId(nowMs) {
    return weekWindow(nowMs).weekId;
  }

  function weekRemainingMs(nowMs) {
    return weekWindow(nowMs).remainingMs;
  }

  // ---------------- Guild Levels & Perks (1..10) ----------------
  function xpForGuildLevel(lv) {
    const n = Math.max(MIN_GUILD_LEVEL, Math.floor(Number(lv) || MIN_GUILD_LEVEL));
    return Math.round(500 * Math.pow(n, 1.5));
  }

  function incomeMult(lv) {
    return round4(1 + clampPerkLevel(lv) * INCOME_PER_LEVEL);
  }

  function robotLuckBonus(lv) {
    return round4(clampPerkLevel(lv) * ROBOT_LUCK_PER_LEVEL);
  }

  function xpMult(lv) {
    return round4(1 + clampPerkLevel(lv) * XP_PER_LEVEL);
  }

  function guildPerks(lv) {
    const level = clampPerkLevel(lv);
    return {
      level,
      incomeMult: incomeMult(level),
      robotLuckBonus: robotLuckBonus(level),
      xpMult: xpMult(level),
    };
  }

  // ---------------- Actions & Weekly Tiers ----------------
  function normalizeAction(kind) {
    if (typeof kind !== 'string') return null;
    const trimmed = kind.trim();
    if (Object.prototype.hasOwnProperty.call(ACTION_ALIASES, trimmed)) {
      return ACTION_ALIASES[trimmed];
    }
    const lower = trimmed.toLowerCase();
    return Object.prototype.hasOwnProperty.call(ACTION_ALIASES, lower)
      ? ACTION_ALIASES[lower]
      : null;
  }

  function tierById(tier) {
    const n = Number(tier);
    if (!Number.isInteger(n)) return null;
    for (let i = 0; i < WAR_TIERS.length; i++) {
      if (WAR_TIERS[i].tier === n) return WAR_TIERS[i];
    }
    return null;
  }

  function tierProgress(points) {
    const pts = (typeof points === 'number' && Number.isFinite(points) && points > 0)
      ? Math.floor(points)
      : 0;

    let reachedTier = 0;
    let prevPoints = 0;
    let nextTier = null;
    const tiers = [];

    for (let i = 0; i < WAR_TIERS.length; i++) {
      const t = WAR_TIERS[i];
      const unlocked = pts >= t.points;
      if (unlocked) {
        reachedTier = t.tier;
        prevPoints = t.points;
      } else if (!nextTier) {
        nextTier = t;
      }
      tiers.push({
        tier: t.tier,
        name: t.name,
        points: t.points,
        dust: t.dust,
        keys: { ...t.keys },
        spinTokens: t.spinTokens,
        trophy: t.trophy,
        unlocked,
      });
    }

    const maxPoints = WAR_TIERS[WAR_TIERS.length - 1].points;
    const nextPoints = nextTier ? nextTier.points : maxPoints;
    const pointsToNext = nextTier ? Math.max(0, nextTier.points - pts) : 0;
    const span = nextTier ? Math.max(1, nextTier.points - prevPoints) : 1;
    const pct = nextTier ? round4(Math.max(0, Math.min(1, (pts - prevPoints) / span))) : 1;

    return {
      points: pts,
      reachedTier,
      maxTier: WAR_TIERS.length,
      nextTier: nextTier ? {
        tier: nextTier.tier,
        name: nextTier.name,
        points: nextTier.points,
        dust: nextTier.dust,
        keys: { ...nextTier.keys },
        spinTokens: nextTier.spinTokens,
        trophy: nextTier.trophy,
      } : null,
      nextPoints,
      pointsToNext,
      pct,
      tiers,
    };
  }

  // ---------------- State Factory ----------------
  function newGuildWarState(nowMs) {
    return {
      level: MIN_GUILD_LEVEL,
      xp: 0,
      totalXp: 0,
      weekId: currentWeekId(nowMs),
      weekPoints: 0,
      lifetimePoints: 0,
      contributions: {},
      trophies: [],
      history: [],
    };
  }

  const GUILD_WARS = {
    // Constants
    DAY_MS,
    WEEK_MS,
    MIN_GUILD_LEVEL,
    MAX_GUILD_LEVEL,
    INCOME_PER_LEVEL,
    ROBOT_LUCK_PER_LEVEL,
    XP_PER_LEVEL,
    // Tables
    ACTION_POINTS,
    WAR_TIERS,
    // Weekly cycle
    weekWindow,
    currentWeekId,
    weekRemainingMs,
    // Levels & perks
    xpForGuildLevel,
    incomeMult,
    robotLuckBonus,
    xpMult,
    guildPerks,
    // Actions & tiers
    normalizeAction,
    tierById,
    tierProgress,
    // State factory
    newGuildWarState,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = GUILD_WARS;
  else root.GUILD_WARS = GUILD_WARS;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this));
