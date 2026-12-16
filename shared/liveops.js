// 🔥 LIVE OPS, MARKET TRENDS & RETENTION RULES (shared by server and client; UMD global LIVEOPS).
// Covers:
// - B14 / T28 "🔥 Hot Ores" Rotating Server Market Trends (+40% sell value on 2 rotating ore families/themes every 30 min)
// - B15 / T32 Optional Floor Mini-Emergencies (⚡ Power Surge 45s x3, 🎩 VIP Rush 60s x2.5 + crate key chance; 6m cooldown; never punitive)
// - B34 Daily Login Streak Protection (streak, lastDay, earnable shields max 3, auto-consume 1 shield on 1-day gap)
// - B35 Asymmetric Check-In Clocks (1h Quick Crate, 4h Shard/Cash Cache, 12h Mega Supply Drop)
// - R50 Spend-Without-Regret Lifetime Prestige Multiplier (1 + min(2.5, lifetimeStars * 0.02))
(function (root) {
  'use strict';

  // ---------------- Constants ----------------
  const HOT_WINDOW_MS = 30 * 60 * 1000;          // 30 minutes
  const HOT_COUNT = 2;                           // 2 rotating ore families/themes per window
  const HOT_BONUS = 0.40;                        // +40% sell value
  const HOT_MULT = 1 + HOT_BONUS;                // 1.4

  const SURGE_COOLDOWN_MS = 6 * 60 * 1000;       // 6-minute cooldown between opt-in bursts

  const MAX_SHIELDS = 3;                         // max 3 grace tokens
  const SHIELD_COST_CASH = 2500;                 // cash cost to buy a Streak Shield
  const SHIELD_MILESTONE_DAYS = 7;               // earn +1 free shield every 7-day streak milestone

  const PRESTIGE_PER_STAR = 0.02;                // +2% per lifetime star
  const PRESTIGE_MAX_BONUS = 2.5;                // cap at +250% (x3.5 total)

  const DAY_MS = 86400000;

  // ---------------- B14 / T28: Hot Ores Themes & Ore Families ----------------
  const THEMES = [
    { id: 'foundry', name: 'Foundry',     oreFamily: 'metals',   icon: '🔥', color: '#f97316', aliases: ['iron', 'iron_ore', 'copper', 'copper_ore', 'steel', 'coal', 'metal', 'metals', 'smelter'] },
    { id: 'crystal', name: 'Crystal Lab', oreFamily: 'gems',     icon: '💎', color: '#38bdf8', aliases: ['gem', 'gems', 'quartz', 'ruby', 'sapphire', 'prism', 'diamond'] },
    { id: 'arcade',  name: 'Neon Arcade', oreFamily: 'circuits', icon: '🕹️', color: '#e879f9', aliases: ['neon', 'circuit', 'circuits', 'silicon', 'pixel', 'chip'] },
    { id: 'garden',  name: 'Sky Garden',  oreFamily: 'botanical',icon: '🌱', color: '#4ade80', aliases: ['bio', 'flora', 'amber', 'resin', 'botanical', 'wood', 'pollen'] },
    { id: 'ice',     name: 'Ice Vault',   oreFamily: 'cryo',     icon: '❄️', color: '#67e8f9', aliases: ['cryo', 'frost', 'glacier', 'cobalt', 'ice_ore'] },
    { id: 'quantum', name: 'Quantum Core',oreFamily: 'exotic',   icon: '⚛️', color: '#a78bfa', aliases: ['exotic', 'quark', 'plasma', 'dark_matter', 'void', 'quantum_ore'] },
  ];

  const THEME_IDS = THEMES.map((t) => t.id);
  const THEME_BY_ID = {};
  const ALIAS_TO_THEME = {};

  for (let i = 0; i < THEMES.length; i++) {
    const t = THEMES[i];
    THEME_BY_ID[t.id] = t;
    ALIAS_TO_THEME[t.id] = t.id;
    ALIAS_TO_THEME[t.oreFamily] = t.id;
    ALIAS_TO_THEME[t.name.toLowerCase()] = t.id;
    for (let j = 0; j < t.aliases.length; j++) {
      ALIAS_TO_THEME[t.aliases[j]] = t.id;
    }
  }

  // All unordered distinct pairs of theme indices (15 pairs for 6 themes) for clean rotation.
  const THEME_PAIRS = [];
  for (let i = 0; i < THEMES.length; i++) {
    for (let j = i + 1; j < THEMES.length; j++) {
      THEME_PAIRS.push([i, j]);
    }
  }

  function safeNow(now) {
    return (typeof now === 'number' && Number.isFinite(now)) ? now : Date.now();
  }

  function round4(n) {
    return Math.round(n * 10000) / 10000;
  }

  function normalizeTheme(themeOrFamily) {
    if (typeof themeOrFamily !== 'string') return null;
    const key = themeOrFamily.trim().toLowerCase();
    if (!key) return null;
    return Object.prototype.hasOwnProperty.call(ALIAS_TO_THEME, key) ? ALIAS_TO_THEME[key] : null;
  }

  // Deterministic 32-bit integer hash for window index.
  function hashWindow(w) {
    let h = (w | 0) ^ 0x9e3779b9;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
  }

  // Deterministic shuffled order of all 15 theme pairs for a given cycle index.
  function cycleOrder(cycle) {
    const arr = [];
    for (let i = 0; i < THEME_PAIRS.length; i++) arr.push(i);
    for (let i = arr.length - 1; i > 0; i--) {
      const j = hashWindow(cycle * 31 + i) % (i + 1);
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function pickPairIndex(windowIndex) {
    const total = THEME_PAIRS.length;
    const cycle = Math.floor(windowIndex / total);
    const pos = ((windowIndex % total) + total) % total;
    const order = cycleOrder(cycle);
    // Prevent a boundary repeat between the last window of cycle-1 and pos 0 of cycle.
    if (pos === 0 && cycle > 0) {
      const prevOrder = cycleOrder(cycle - 1);
      if (order[0] === prevOrder[total - 1]) {
        return order[1];
      }
    }
    if (pos === 1 && cycle > 0) {
      const prevOrder = cycleOrder(cycle - 1);
      if (order[0] === prevOrder[total - 1]) {
        return order[0];
      }
    }
    return order[pos];
  }

  // Returns the active 30-minute Hot Ores market window & 2 boosted themes.
  function hotThemes(now) {
    const tNow = safeNow(now);
    const windowIndex = Math.floor(tNow / HOT_WINDOW_MS);
    const startsAt = windowIndex * HOT_WINDOW_MS;
    const endsAt = startsAt + HOT_WINDOW_MS;
    const remainingMs = Math.max(0, endsAt - tNow);
    const pair = THEME_PAIRS[pickPairIndex(windowIndex)];
    const first = THEMES[pair[0]];
    const second = THEMES[pair[1]];
    return {
      windowIndex,
      startsAt,
      endsAt,
      remainingMs,
      bonus: HOT_BONUS,
      mult: HOT_MULT,
      ids: [first.id, second.id],
      oreFamilies: [first.oreFamily, second.oreFamily],
      themes: [
        { id: first.id, name: first.name, oreFamily: first.oreFamily, icon: first.icon, color: first.color },
        { id: second.id, name: second.name, oreFamily: second.oreFamily, icon: second.icon, color: second.color },
      ],
    };
  }

  // Returns 1.4 if themeOrFamily matches either currently hot theme/ore family, else 1.0.
  function hotMult(themeOrFamily, now) {
    const canonical = normalizeTheme(themeOrFamily);
    if (!canonical) return 1;
    const active = hotThemes(now);
    return (active.ids[0] === canonical || active.ids[1] === canonical) ? HOT_MULT : 1;
  }

  // ---------------- B15 / T32: Optional Floor Mini-Emergencies ----------------
  const SURGES = {
    power_surge: {
      id: 'power_surge',
      name: 'Power Surge',
      icon: '⚡',
      durationMs: 45 * 1000,         // 45 s
      mult: 3.0,                     // x3 floor output
      crateKeyChance: 0,
      desc: 'Overcharge all tower floors for 45 s (x3 output).',
    },
    vip_rush: {
      id: 'vip_rush',
      name: 'VIP Rush',
      icon: '🎩',
      durationMs: 60 * 1000,         // 60 s
      mult: 2.5,                     // x2.5 payout
      crateKeyChance: 0.15,          // +15% bonus crate key chance
      desc: 'High-rollers flood your tower for 60 s (x2.5 payout + bonus crate key chance).',
    },
  };
  const SURGE_KINDS = Object.keys(SURGES);

  function surgeByKind(kind) {
    return (typeof kind === 'string' && Object.prototype.hasOwnProperty.call(SURGES, kind)) ? SURGES[kind] : null;
  }

  function surgeStatus(lo, now) {
    const tNow = safeNow(now);
    const s = (lo && typeof lo === 'object' && lo.surge && typeof lo.surge === 'object') ? lo.surge : null;
    const def = s ? surgeByKind(s.kind) : null;
    const endsAt = (s && Number.isFinite(s.endsAt)) ? s.endsAt : 0;
    const cooldownUntil = (s && Number.isFinite(s.cooldownUntil)) ? s.cooldownUntil : 0;
    const active = !!(def && endsAt > tNow);
    const remainingMs = active ? Math.max(0, endsAt - tNow) : 0;
    const cooldownMs = Math.max(0, cooldownUntil - tNow);
    return {
      active,
      kind: active ? def.id : null,
      name: active ? def.name : null,
      icon: active ? def.icon : null,
      mult: active ? def.mult : 1,
      crateKeyChance: active ? def.crateKeyChance : 0,
      startedAt: active && Number.isFinite(s.startedAt) ? s.startedAt : 0,
      endsAt: active ? endsAt : 0,
      remainingMs,
      cooldownUntil,
      cooldownMs,
      canTrigger: !active && cooldownMs === 0,
      triggers: (s && Number.isInteger(s.triggers) && s.triggers >= 0) ? s.triggers : 0,
    };
  }

  function surgeMult(lo, now) {
    return surgeStatus(lo, now).mult;
  }

  // ---------------- B35: Asymmetric Check-In Clocks ----------------
  const CLOCKS = [
    {
      id: '1h',
      name: 'Quick Crate',
      icon: '📦',
      cooldownMs: 1 * 60 * 60 * 1000,   // 1 hour
      reward: { cash: 500, shards: 15, keys: { common: 1 } },
      desc: 'Fast hourly drop with cash, shards, and a Common Key.',
    },
    {
      id: '4h',
      name: 'Shard/Cash Cache',
      icon: '💎',
      cooldownMs: 4 * 60 * 60 * 1000,   // 4 hours
      reward: { cash: 2500, shards: 75, keys: { common: 1 } },
      desc: 'Mid-day cache packed with cash and Prison Mine shards.',
    },
    {
      id: '12h',
      name: 'Mega Supply Drop',
      icon: '🎁',
      cooldownMs: 12 * 60 * 60 * 1000,  // 12 hours
      reward: { cash: 10000, shards: 250, keys: { rare: 1 } },
      desc: 'Twice-daily mega shipment with a Rare Key and big payout.',
    },
  ];
  const CLOCK_IDS = CLOCKS.map((c) => c.id);
  const CLOCK_BY_ID = {};
  for (let i = 0; i < CLOCKS.length; i++) CLOCK_BY_ID[CLOCKS[i].id] = CLOCKS[i];

  function clockById(id) {
    return (typeof id === 'string' && Object.prototype.hasOwnProperty.call(CLOCK_BY_ID, id)) ? CLOCK_BY_ID[id] : null;
  }

  function cloneReward(r) {
    return {
      cash: r.cash || 0,
      shards: r.shards || 0,
      keys: r.keys ? { ...r.keys } : {},
    };
  }

  // Returns exact countdowns, readiness, and reward tables for all 3 asymmetric check-in clocks.
  function clockStatus(lo, now) {
    const tNow = safeNow(now);
    const saved = (lo && typeof lo === 'object' && lo.clocks && typeof lo.clocks === 'object') ? lo.clocks : {};
    const clocks = [];
    const byId = {};
    const readyIds = [];

    for (let i = 0; i < CLOCKS.length; i++) {
      const def = CLOCKS[i];
      const rec = (saved[def.id] && typeof saved[def.id] === 'object') ? saved[def.id] : {};
      const lastClaimAt = (typeof rec.lastClaimAt === 'number' && Number.isFinite(rec.lastClaimAt) && rec.lastClaimAt > 0)
        ? rec.lastClaimAt
        : 0;
      const claims = (Number.isInteger(rec.claims) && rec.claims >= 0) ? rec.claims : 0;
      const nextReadyAt = lastClaimAt > 0 ? lastClaimAt + def.cooldownMs : 0;
      const remainingMs = lastClaimAt > 0 ? Math.max(0, nextReadyAt - tNow) : 0;
      const ready = remainingMs === 0;
      if (ready) readyIds.push(def.id);

      const entry = {
        id: def.id,
        name: def.name,
        icon: def.icon,
        desc: def.desc,
        cooldownMs: def.cooldownMs,
        lastClaimAt,
        nextReadyAt,
        remainingMs,
        ready,
        claims,
        reward: cloneReward(def.reward),
      };
      clocks.push(entry);
      byId[def.id] = entry;
    }

    return {
      now: tNow,
      readyCount: readyIds.length,
      readyIds,
      clocks,
      byId,
    };
  }

  // ---------------- B34: Daily Login Streak Protection ----------------
  const DAILY_REWARDS = [
    { day: 1, cash: 400,  shards: 10,  keys: {} },
    { day: 2, cash: 750,  shards: 20,  keys: {} },
    { day: 3, cash: 1200, shards: 35,  keys: { common: 1 } },
    { day: 4, cash: 1800, shards: 50,  keys: {} },
    { day: 5, cash: 2600, shards: 75,  keys: { common: 1 } },
    { day: 6, cash: 3600, shards: 110, keys: {} },
    { day: 7, cash: 5500, shards: 175, keys: { rare: 1 } },
  ];

  function dayStringUTC(now) {
    const d = new Date(safeNow(now));
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseDayUTC(dayStr) {
    if (typeof dayStr !== 'string') return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayStr.trim());
    if (!match) return null;
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const ms = Date.UTC(y, m - 1, d);
    const check = new Date(ms);
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
    return Math.floor(ms / DAY_MS);
  }

  function dailyRewardForStreak(streak) {
    const s = Math.max(1, Number.isInteger(streak) ? streak : 1);
    const idx = (s - 1) % DAILY_REWARDS.length;
    const cycle = Math.floor((s - 1) / DAILY_REWARDS.length);
    const base = DAILY_REWARDS[idx];
    const scale = 1 + Math.min(2, cycle * 0.25); // gentle +25% per completed week, capped at x3
    return {
      day: base.day,
      streak: s,
      cash: Math.round(base.cash * scale),
      shards: Math.round(base.shards * scale),
      keys: { ...base.keys },
    };
  }

  function cloneLiveOps(lo) {
    const base = newLiveOps(0);
    if (!lo || typeof lo !== 'object') return base;
    base.streak = (Number.isInteger(lo.streak) && lo.streak >= 0) ? lo.streak : 0;
    base.lastDay = (typeof lo.lastDay === 'string') ? lo.lastDay : '';
    base.shields = (Number.isInteger(lo.shields) && lo.shields >= 0) ? Math.min(MAX_SHIELDS, lo.shields) : 0;
    base.lifetimeStars = (typeof lo.lifetimeStars === 'number' && Number.isFinite(lo.lifetimeStars) && lo.lifetimeStars >= 0)
      ? lo.lifetimeStars
      : 0;
    if (lo.surge && typeof lo.surge === 'object') {
      base.surge = {
        kind: surgeByKind(lo.surge.kind) ? lo.surge.kind : null,
        startedAt: Number.isFinite(lo.surge.startedAt) ? lo.surge.startedAt : 0,
        endsAt: Number.isFinite(lo.surge.endsAt) ? lo.surge.endsAt : 0,
        cooldownUntil: Number.isFinite(lo.surge.cooldownUntil) ? lo.surge.cooldownUntil : 0,
        triggers: (Number.isInteger(lo.surge.triggers) && lo.surge.triggers >= 0) ? lo.surge.triggers : 0,
      };
    }
    if (lo.clocks && typeof lo.clocks === 'object') {
      for (let i = 0; i < CLOCK_IDS.length; i++) {
        const cid = CLOCK_IDS[i];
        const rec = lo.clocks[cid];
        if (rec && typeof rec === 'object') {
          base.clocks[cid] = {
            lastClaimAt: (typeof rec.lastClaimAt === 'number' && Number.isFinite(rec.lastClaimAt) && rec.lastClaimAt > 0)
              ? rec.lastClaimAt
              : 0,
            claims: (Number.isInteger(rec.claims) && rec.claims >= 0) ? rec.claims : 0,
          };
        }
      }
    }
    return base;
  }

  // Pure daily login processor with B34 Streak Shield protection.
  // - dayDiff === 1: consecutive day -> streak + 1
  // - dayDiff === 2 (missed 1 day): auto-consumes 1 shield if available to preserve & advance streak; otherwise resets to 1
  // - dayDiff >= 3 (missed 2+ days): resets streak to 1 without wasting shields
  // - Every 7th streak day grants +1 shield (up to MAX_SHIELDS = 3)
  function applyDailyLogin(lo, dayStr) {
    const next = cloneLiveOps(lo);
    const targetDay = typeof dayStr === 'string' && parseDayUTC(dayStr) !== null
      ? dayStr.trim()
      : dayStringUTC(Date.now());
    const curDayNum = parseDayUTC(targetDay);
    const lastDayNum = parseDayUTC(next.lastDay);
    const prevStreak = next.streak;

    if (lastDayNum !== null && curDayNum <= lastDayNum) {
      return {
        changed: false,
        status: 'same_day',
        day: targetDay,
        prevStreak,
        streak: next.streak,
        shields: next.shields,
        shieldUsed: false,
        shieldEarned: false,
        reward: null,
        liveOps: next,
      };
    }

    let status = 'first_login';
    let shieldUsed = false;

    if (lastDayNum === null || prevStreak <= 0) {
      next.streak = 1;
      status = 'first_login';
    } else {
      const gap = curDayNum - lastDayNum;
      if (gap === 1) {
        next.streak = prevStreak + 1;
        status = 'continued';
      } else if (gap === 2 && next.shields > 0) {
        next.shields -= 1;
        next.streak = prevStreak + 1;
        shieldUsed = true;
        status = 'shield_saved';
      } else {
        next.streak = 1;
        status = 'reset';
      }
    }

    next.lastDay = targetDay;

    let shieldEarned = false;
    if (next.streak > 0 && next.streak % SHIELD_MILESTONE_DAYS === 0 && next.shields < MAX_SHIELDS) {
      next.shields += 1;
      shieldEarned = true;
    }

    const reward = dailyRewardForStreak(next.streak);
    return {
      changed: true,
      status,
      day: targetDay,
      prevStreak,
      streak: next.streak,
      shields: next.shields,
      shieldUsed,
      shieldEarned,
      reward,
      liveOps: next,
    };
  }

  // ---------------- R50: Spend-Without-Regret Lifetime Prestige Multiplier ----------------
  function lifetimePrestigeMult(lifetimeStars) {
    const stars = (typeof lifetimeStars === 'number' && Number.isFinite(lifetimeStars) && lifetimeStars > 0)
      ? lifetimeStars
      : 0;
    return round4(1 + Math.min(PRESTIGE_MAX_BONUS, stars * PRESTIGE_PER_STAR));
  }

  function updateLifetimeStars(currentLifetime, currentStars, deltaEarned) {
    const cur = (typeof currentLifetime === 'number' && Number.isFinite(currentLifetime) && currentLifetime > 0) ? currentLifetime : 0;
    const held = (typeof currentStars === 'number' && Number.isFinite(currentStars) && currentStars > 0) ? currentStars : 0;
    const delta = (typeof deltaEarned === 'number' && Number.isFinite(deltaEarned) && deltaEarned > 0) ? deltaEarned : 0;
    return Math.max(cur, held, cur + delta);
  }

  // ---------------- Factory ----------------
  function newLiveOps(now) {
    // now is accepted for API symmetry; fresh clocks start immediately claimable (lastClaimAt: 0).
    void now;
    const clocks = {};
    for (let i = 0; i < CLOCK_IDS.length; i++) {
      clocks[CLOCK_IDS[i]] = { lastClaimAt: 0, claims: 0 };
    }
    return {
      streak: 0,
      lastDay: '',
      shields: 0,
      lifetimeStars: 0,
      surge: {
        kind: null,
        startedAt: 0,
        endsAt: 0,
        cooldownUntil: 0,
        triggers: 0,
      },
      clocks,
    };
  }

  const LIVEOPS = {
    // Constants
    HOT_WINDOW_MS, HOT_COUNT, HOT_BONUS, HOT_MULT,
    SURGE_COOLDOWN_MS, MAX_SHIELDS, SHIELD_COST_CASH, SHIELD_MILESTONE_DAYS,
    PRESTIGE_PER_STAR, PRESTIGE_MAX_BONUS, DAY_MS,
    // Tables
    THEMES, THEME_IDS, THEME_BY_ID,
    SURGES, SURGE_KINDS,
    CLOCKS, CLOCK_IDS, CLOCK_BY_ID,
    DAILY_REWARDS,
    // Pure helpers
    newLiveOps,
    normalizeTheme,
    hotThemes,
    hotMult,
    surgeByKind,
    surgeStatus,
    surgeMult,
    clockById,
    clockStatus,
    dayStringUTC,
    parseDayUTC,
    dailyRewardForStreak,
    applyDailyLogin,
    lifetimePrestigeMult,
    updateLifetimeStars,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = LIVEOPS;
  else root.LIVEOPS = LIVEOPS;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this));
