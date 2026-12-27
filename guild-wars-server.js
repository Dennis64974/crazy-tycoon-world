// 🛡️ GUILDS 2.0: WEEKLY GUILD WARS, GUILD LEVEL PERKS & SHARED TROPHIES — server side.
// Factory pattern matches liveops-server.js / empire-server.js:
//   makeGuildWars(ctx) -> { enabled, ensure, recordGuildAction, memberPerks, statePayload, handlers }
// Server-authoritative: manages world.guildWars state, weekly UTC rollover, guild leveling & perks,
// top-10 weekly guild leaderboard, and anti-double-claim per week & tier for Dust, Crate Keys,
// Spin Tokens, and Weekly Guild Trophy badges.
'use strict';

const GUILD_WARS = require('./shared/guild-wars.js');

const MAX_HISTORY_WEEKS = 8;
const LEADERBOARD_LIMIT = 10;

module.exports = function makeGuildWars(ctx) {
  const send = (ctx && typeof ctx.send === 'function') ? ctx.send : () => {};
  const err = (ctx && typeof ctx.err === 'function') ? ctx.err : () => {};
  const toast = (ctx && typeof ctx.toast === 'function') ? ctx.toast : null;
  const enabled = typeof (ctx && ctx.enabled) === 'boolean' ? ctx.enabled : true;
  const now = (ctx && typeof ctx.now === 'function') ? ctx.now : () => Date.now();
  const giveKeyFn = (ctx && typeof ctx.giveKey === 'function') ? ctx.giveKey : null;
  const giveSpinTokensFn = (ctx && typeof ctx.giveSpinTokens === 'function') ? ctx.giveSpinTokens : null;

  const fallbackWorld = { guilds: {}, guildWars: {} };
  const getWorld = (ctx && typeof ctx.getWorld === 'function')
    ? ctx.getWorld
    : () => fallbackWorld;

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

  function sanitizeTiers(arr) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      const n = Number(arr[i]);
      if (GUILD_WARS.tierById(n) && !seen.has(n)) {
        seen.add(n);
        out.push(n);
      }
    }
    out.sort((a, b) => a - b);
    return out;
  }

  function ensureWorldStore() {
    const W = getWorld();
    if (!W || typeof W !== 'object') return fallbackWorld;
    if (!W.guildWars || typeof W.guildWars !== 'object' || Array.isArray(W.guildWars)) {
      W.guildWars = {};
    }
    return W;
  }

  function ensureGuild(guildId, tNow) {
    if (typeof guildId !== 'string' || !guildId.trim()) return null;
    const W = ensureWorldStore();
    const curWeek = GUILD_WARS.currentWeekId(tNow);
    let gw = W.guildWars[guildId];

    if (!gw || typeof gw !== 'object' || Array.isArray(gw)) {
      gw = GUILD_WARS.newGuildWarState(tNow);
      W.guildWars[guildId] = gw;
      return gw;
    }

    // Sanitize numeric fields for old-save / corrupted-save safety
    const rawLv = Number(gw.level);
    gw.level = Number.isFinite(rawLv)
      ? Math.max(GUILD_WARS.MIN_GUILD_LEVEL, Math.min(GUILD_WARS.MAX_GUILD_LEVEL, Math.floor(rawLv)))
      : GUILD_WARS.MIN_GUILD_LEVEL;

    gw.xp = (typeof gw.xp === 'number' && Number.isFinite(gw.xp) && gw.xp >= 0) ? Math.floor(gw.xp) : 0;
    if (gw.level >= GUILD_WARS.MAX_GUILD_LEVEL) gw.xp = 0;

    gw.totalXp = (typeof gw.totalXp === 'number' && Number.isFinite(gw.totalXp) && gw.totalXp >= 0)
      ? Math.floor(gw.totalXp)
      : gw.xp;

    gw.weekPoints = (typeof gw.weekPoints === 'number' && Number.isFinite(gw.weekPoints) && gw.weekPoints >= 0)
      ? Math.floor(gw.weekPoints)
      : 0;

    gw.lifetimePoints = (typeof gw.lifetimePoints === 'number' && Number.isFinite(gw.lifetimePoints) && gw.lifetimePoints >= 0)
      ? Math.floor(gw.lifetimePoints)
      : gw.weekPoints;

    gw.trophies = uniqueStrings(gw.trophies);
    gw.history = Array.isArray(gw.history) ? gw.history.slice(-MAX_HISTORY_WEEKS) : [];

    if (!gw.contributions || typeof gw.contributions !== 'object' || Array.isArray(gw.contributions)) {
      gw.contributions = {};
    } else {
      const cleanContrib = {};
      const ids = Object.keys(gw.contributions);
      for (let i = 0; i < ids.length; i++) {
        const val = Number(gw.contributions[ids[i]]);
        if (Number.isFinite(val) && val > 0) cleanContrib[ids[i]] = Math.floor(val);
      }
      gw.contributions = cleanContrib;
    }

    // Auto-rollover on new UTC week while preserving Guild Level, XP, lifetime points, and Trophies
    if (typeof gw.weekId !== 'string' || gw.weekId !== curWeek) {
      if (typeof gw.weekId === 'string' && gw.weekId.trim() && gw.weekPoints > 0) {
        gw.history.push({
          weekId: gw.weekId.trim(),
          points: gw.weekPoints,
          reachedTier: GUILD_WARS.tierProgress(gw.weekPoints).reachedTier,
        });
        if (gw.history.length > MAX_HISTORY_WEEKS) {
          gw.history = gw.history.slice(-MAX_HISTORY_WEEKS);
        }
      }
      gw.weekId = curWeek;
      gw.weekPoints = 0;
      gw.contributions = {};
    }

    return gw;
  }

  // ---- Old-save safe player + guild sanitizer ----
  function ensure(p) {
    const tNow = now();
    ensureWorldStore();
    if (!p || typeof p !== 'object') return null;

    const curWeek = GUILD_WARS.currentWeekId(tNow);
    if (!p.guildWarClaimed || typeof p.guildWarClaimed !== 'object' || p.guildWarClaimed.weekId !== curWeek) {
      p.guildWarClaimed = { weekId: curWeek, tiers: [] };
    } else {
      p.guildWarClaimed.tiers = sanitizeTiers(p.guildWarClaimed.tiers);
    }

    p.guildWarTrophies = uniqueStrings(p.guildWarTrophies);

    if (typeof p.guild === 'string' && p.guild.trim()) {
      ensureGuild(p.guild, tNow);
    }

    return p.guildWarClaimed;
  }

  // ---- Reward Grants ----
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

  function grantTierReward(p, tierDef, weekId) {
    const reward = {
      dust: tierDef.dust || 0,
      keys: tierDef.keys ? { ...tierDef.keys } : {},
      spinTokens: tierDef.spinTokens || 0,
      trophy: !!tierDef.trophy,
    };
    if (reward.dust > 0) {
      p.dust = (Number(p.dust) || 0) + reward.dust;
    }
    const keyKinds = Object.keys(reward.keys);
    for (let i = 0; i < keyKinds.length; i++) {
      grantKey(p, keyKinds[i], reward.keys[keyKinds[i]]);
    }
    if (reward.spinTokens > 0) {
      grantSpinTokens(p, reward.spinTokens);
    }
    if (reward.trophy) {
      p.guildWarTrophies = uniqueStrings(p.guildWarTrophies);
      if (!p.guildWarTrophies.includes(weekId)) {
        p.guildWarTrophies.push(weekId);
      }
    }
    return reward;
  }

  // ---- Action Tracking & Guild Leveling ----
  function recordGuildAction(p, kind, count = 1) {
    if (!enabled || !p || typeof p !== 'object') return null;
    if (typeof p.guild !== 'string' || !p.guild.trim()) return null;

    const canonKind = GUILD_WARS.normalizeAction(kind);
    if (!canonKind) return null;

    const n = (typeof count === 'number' && Number.isFinite(count) && count > 0)
      ? Math.floor(count)
      : 0;
    if (n <= 0) return null;

    const tNow = now();
    const guildId = p.guild;
    const gw = ensureGuild(guildId, tNow);
    if (!gw) return null;

    const pointsAdded = n * GUILD_WARS.ACTION_POINTS[canonKind];
    gw.weekPoints += pointsAdded;
    gw.lifetimePoints += pointsAdded;

    if (typeof p.id === 'string' && p.id) {
      gw.contributions[p.id] = (gw.contributions[p.id] || 0) + pointsAdded;
    }

    // Add Guild XP and process level-ups (capped at MAX_GUILD_LEVEL)
    const prevLevel = gw.level;
    gw.totalXp += pointsAdded;
    if (gw.level < GUILD_WARS.MAX_GUILD_LEVEL) {
      gw.xp += pointsAdded;
      while (gw.level < GUILD_WARS.MAX_GUILD_LEVEL) {
        const needed = GUILD_WARS.xpForGuildLevel(gw.level);
        if (gw.xp < needed) break;
        gw.xp -= needed;
        gw.level += 1;
      }
      if (gw.level >= GUILD_WARS.MAX_GUILD_LEVEL) {
        gw.level = GUILD_WARS.MAX_GUILD_LEVEL;
        gw.xp = 0;
      }
    }

    // Award guild-level weekly trophy badge when Tier 5 milestone is reached
    const topTier = GUILD_WARS.WAR_TIERS[GUILD_WARS.WAR_TIERS.length - 1];
    if (gw.weekPoints >= topTier.points && !gw.trophies.includes(gw.weekId)) {
      gw.trophies.push(gw.weekId);
    }

    return {
      guildId,
      weekId: gw.weekId,
      kind: canonKind,
      count: n,
      pointsAdded,
      weekPoints: gw.weekPoints,
      level: gw.level,
      xp: gw.xp,
      xpNext: gw.level >= GUILD_WARS.MAX_GUILD_LEVEL ? 0 : GUILD_WARS.xpForGuildLevel(gw.level),
      leveledUp: gw.level > prevLevel,
      levelsGained: gw.level - prevLevel,
      perks: GUILD_WARS.guildPerks(gw.level),
    };
  }

  // ---- Member Perks ----
  function memberPerks(p) {
    if (!p || typeof p !== 'object' || typeof p.guild !== 'string' || !p.guild.trim()) {
      return GUILD_WARS.guildPerks(0);
    }
    const gw = ensureGuild(p.guild, now());
    return GUILD_WARS.guildPerks(gw ? gw.level : 0);
  }

  // ---- Weekly Top-10 Guild Leaderboard ----
  function buildLeaderboard(tNow, limit = LEADERBOARD_LIMIT) {
    const W = ensureWorldStore();
    const guildsMeta = (W.guilds && typeof W.guilds === 'object') ? W.guilds : {};
    const rows = [];
    const ids = Object.keys(W.guildWars);

    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const gw = ensureGuild(id, tNow);
      if (!gw) continue;
      const meta = guildsMeta[id] || null;
      rows.push({
        guildId: id,
        name: meta && typeof meta.name === 'string' ? meta.name : id,
        tag: meta && typeof meta.tag === 'string' ? meta.tag : '',
        level: gw.level,
        weekPoints: gw.weekPoints,
        lifetimePoints: gw.lifetimePoints,
        trophies: gw.trophies.length,
      });
    }

    rows.sort((a, b) => {
      if (b.weekPoints !== a.weekPoints) return b.weekPoints - a.weekPoints;
      if (b.level !== a.level) return b.level - a.level;
      if (b.lifetimePoints !== a.lifetimePoints) return b.lifetimePoints - a.lifetimePoints;
      return a.guildId < b.guildId ? -1 : (a.guildId > b.guildId ? 1 : 0);
    });

    return rows.slice(0, limit).map((row, idx) => ({
      rank: idx + 1,
      guildId: row.guildId,
      name: row.name,
      tag: row.tag,
      level: row.level,
      weekPoints: row.weekPoints,
      trophies: row.trophies,
    }));
  }

  // ---- Client State Payload ----
  function statePayload(s, extra) {
    const p = s && s.p ? s.p : null;
    const tNow = now();
    const win = GUILD_WARS.weekWindow(tNow);
    const W = ensureWorldStore();
    const claimed = p ? ensure(p) : { weekId: win.weekId, tiers: [] };
    const inGuild = !!(p && typeof p.guild === 'string' && p.guild.trim());
    const gw = inGuild ? ensureGuild(p.guild, tNow) : null;
    const meta = (inGuild && W.guilds && W.guilds[p.guild]) ? W.guilds[p.guild] : null;

    let guildInfo = null;
    if (gw) {
      const topContributors = Object.keys(gw.contributions)
        .map((playerId) => ({ playerId, points: gw.contributions[playerId] }))
        .sort((a, b) => (b.points - a.points) || (a.playerId < b.playerId ? -1 : 1))
        .slice(0, 10);

      guildInfo = {
        id: p.guild,
        name: meta && typeof meta.name === 'string' ? meta.name : p.guild,
        tag: meta && typeof meta.tag === 'string' ? meta.tag : '',
        level: gw.level,
        maxLevel: GUILD_WARS.MAX_GUILD_LEVEL,
        xp: gw.xp,
        xpNext: gw.level >= GUILD_WARS.MAX_GUILD_LEVEL ? 0 : GUILD_WARS.xpForGuildLevel(gw.level),
        totalXp: gw.totalXp,
        weekPoints: gw.weekPoints,
        lifetimePoints: gw.lifetimePoints,
        myPoints: (p && p.id && gw.contributions[p.id]) ? gw.contributions[p.id] : 0,
        tierProgress: GUILD_WARS.tierProgress(gw.weekPoints),
        trophies: gw.trophies.slice(),
        topContributors,
      };
    }

    return {
      t: 'guildWarState',
      weekId: win.weekId,
      remainingMs: win.remainingMs,
      inGuild,
      guild: guildInfo,
      perks: GUILD_WARS.guildPerks(gw ? gw.level : 0),
      claimedTiers: claimed ? claimed.tiers.slice() : [],
      playerTrophies: p && Array.isArray(p.guildWarTrophies) ? p.guildWarTrophies.slice() : [],
      leaderboard: buildLeaderboard(tNow, LEADERBOARD_LIMIT),
      ...(extra && typeof extra === 'object' ? extra : {}),
    };
  }

  // ---- WebSocket Handlers ----
  const handlers = {
    guildWarState(s) {
      if (!enabled) return err(s, 'Guild Wars are disabled on this server.');
      if (!s || !s.p) return err(s, 'Not signed in.');
      ensure(s.p);
      send(s, statePayload(s));
    },

    guildWarClaim(s, m) {
      if (!enabled) return err(s, 'Guild Wars are disabled on this server.');
      if (!s || !s.p) return err(s, 'Not signed in.');
      const p = s.p;
      if (typeof p.guild !== 'string' || !p.guild.trim()) {
        return err(s, 'Join a guild to claim Guild War rewards.');
      }

      const tierDef = GUILD_WARS.tierById(m && m.tier);
      if (!tierDef) return err(s, 'Unknown Guild War tier.');

      const tNow = now();
      const claimed = ensure(p);
      const gw = ensureGuild(p.guild, tNow);
      if (!gw) return err(s, 'Guild War state unavailable.');

      if (claimed.tiers.includes(tierDef.tier)) {
        return err(s, `Guild War Tier ${tierDef.tier} has already been claimed this week.`);
      }
      if (gw.weekPoints < tierDef.points) {
        return err(s, `Your guild needs ${tierDef.points} War Points for Tier ${tierDef.tier} (currently ${gw.weekPoints}).`);
      }

      const reward = grantTierReward(p, tierDef, gw.weekId);
      claimed.tiers.push(tierDef.tier);
      claimed.tiers.sort((a, b) => a - b);

      if (tierDef.trophy && !gw.trophies.includes(gw.weekId)) {
        gw.trophies.push(gw.weekId);
      }

      if (toast) {
        const trophyNote = tierDef.trophy ? ` + 🏆 ${gw.weekId} Guild Trophy!` : '';
        toast(s, `🛡️ Claimed Guild War Tier ${tierDef.tier} (${tierDef.name})!${trophyNote}`, 'good');
      }
      send(s, statePayload(s, { action: 'claim', tier: tierDef.tier, reward }));
    },
  };

  return {
    enabled,
    ensure,
    recordGuildAction,
    memberPerks,
    statePayload,
    handlers,
  };
};
