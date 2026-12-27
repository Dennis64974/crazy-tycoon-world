'use strict';
// 🛡️ Automated unit + mock-server tests for Guilds 2.0: Weekly Guild Wars, Guild Level Perks & Shared Trophies.
// Covers:
//   - Weekly UTC War Cycle (currentWeekId W_YYYY_WW, weekRemainingMs, Monday 00:00 UTC rollover)
//   - Guild Levels 1..10 (xpForGuildLevel, leveling up, cap at Lv 10, permanent perk caps)
//   - Guild Perks: incomeMult (+3%/lv, max +30%), robotLuckBonus (+2%/lv, max +20%), xpMult (+2%/lv, max +20%)
//   - Member contribution & action points (floor, prestige, boss, expedition, coop, padBulk)
//   - Top-10 weekly guild leaderboard sorting & stale-week rollover exclusion
//   - Weekly War Tiers (500 / 1500 / 3500 / 7000 / 12000), Dust/Keys/Spin Tokens/Trophy awards, anti-double-claim
//   - Solo / no-guild safety & old-save / corrupted-save compatibility
const assert = require('assert');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const GUILD_WARS = require(path.join(ROOT, 'shared', 'guild-wars.js'));
const makeGuildWars = require(path.join(ROOT, 'guild-wars-server.js'));

let passed = 0;
let failed = 0;

function check(name, fn) {
  try {
    fn();
    console.log('  ✓ ' + name);
    passed++;
  } catch (e) {
    console.error('  ✗ ' + name + ': ' + (e && e.stack ? e.message : e));
    failed++;
  }
}

function makeMockCtx(opts = {}) {
  // Default: Monday 2026-05-04T12:00:00Z (ISO week 19 of 2026)
  let clock = opts.startTime !== undefined ? opts.startTime : Date.UTC(2026, 4, 4, 12, 0, 0);
  const world = opts.world || { guilds: {} };
  const sent = [];
  const errs = [];
  const toasts = [];
  const ctx = {
    enabled: opts.enabled,
    now: () => clock,
    getWorld: () => world,
    send: (_s, msg) => sent.push(msg),
    err: (_s, text) => errs.push(text),
    toast: (_s, text, kind) => toasts.push({ text, kind }),
  };
  return {
    ctx,
    world,
    sent,
    errs,
    toasts,
    now: () => clock,
    setTime: (t) => { clock = t; },
    advance: (ms) => { clock += ms; },
    lastSent: () => sent[sent.length - 1],
    lastErr: () => errs[errs.length - 1],
    clear: () => { sent.length = 0; errs.length = 0; toasts.length = 0; },
  };
}

function makePlayer(overrides = {}) {
  return {
    id: 'p_1',
    name: 'Tester',
    guild: null,
    dust: 0,
    spinTokens: 0,
    keys: { common: 0, rare: 0, legendary: 0 },
    ...overrides,
  };
}

console.log('=== 1. Weekly UTC War Cycle ===');

check('currentWeekId formats W_YYYY_WW and weekRemainingMs aligns with Monday 00:00 UTC', () => {
  const monStart = Date.UTC(2026, 4, 4, 0, 0, 0); // Monday 2026-05-04 00:00:00 UTC (ISO W19)
  const sunEnd = monStart + GUILD_WARS.WEEK_MS - 1;
  const nextMon = monStart + GUILD_WARS.WEEK_MS;

  assert.strictEqual(GUILD_WARS.currentWeekId(monStart), 'W_2026_19');
  assert.strictEqual(GUILD_WARS.weekRemainingMs(monStart), GUILD_WARS.WEEK_MS);
  assert.strictEqual(GUILD_WARS.currentWeekId(sunEnd), 'W_2026_19');
  assert.strictEqual(GUILD_WARS.weekRemainingMs(sunEnd), 1);

  assert.strictEqual(GUILD_WARS.currentWeekId(nextMon), 'W_2026_20');
  assert.strictEqual(GUILD_WARS.weekRemainingMs(nextMon), GUILD_WARS.WEEK_MS);
});

check('currentWeekId handles ISO year boundaries cleanly', () => {
  // 2026-01-01 is Thursday -> ISO W_2026_01
  assert.strictEqual(GUILD_WARS.currentWeekId(Date.UTC(2026, 0, 1, 0, 0, 0)), 'W_2026_01');
  // 2026-12-31 is Thursday -> ISO W_2026_53
  assert.strictEqual(GUILD_WARS.currentWeekId(Date.UTC(2026, 11, 31, 23, 59, 59)), 'W_2026_53');
});

console.log('=== 2. Guild Levels, Perks & Tier Progress ===');

check('guildPerks scales +3% income, +2% robot luck, +2% xp per level and caps at Lv 10', () => {
  const neutral = GUILD_WARS.guildPerks(0);
  assert.deepStrictEqual(neutral, { level: 0, incomeMult: 1, robotLuckBonus: 0, xpMult: 1 });

  const lv1 = GUILD_WARS.guildPerks(1);
  assert.deepStrictEqual(lv1, { level: 1, incomeMult: 1.03, robotLuckBonus: 0.02, xpMult: 1.02 });

  const lv5 = GUILD_WARS.guildPerks(5);
  assert.deepStrictEqual(lv5, { level: 5, incomeMult: 1.15, robotLuckBonus: 0.1, xpMult: 1.1 });

  const lv10 = GUILD_WARS.guildPerks(10);
  assert.deepStrictEqual(lv10, { level: 10, incomeMult: 1.3, robotLuckBonus: 0.2, xpMult: 1.2 });

  // Above max level stays capped at Lv 10
  const lv99 = GUILD_WARS.guildPerks(99);
  assert.deepStrictEqual(lv99, lv10);

  // xpForGuildLevel is strictly increasing across 1..10
  for (let lv = 1; lv < 10; lv++) {
    assert.ok(GUILD_WARS.xpForGuildLevel(lv + 1) > GUILD_WARS.xpForGuildLevel(lv));
  }
});

check('tierProgress evaluates 500 / 1500 / 3500 / 7000 / 12000 milestones accurately', () => {
  assert.deepStrictEqual(GUILD_WARS.WAR_TIERS.map((t) => t.points), [500, 1500, 3500, 7000, 12000]);

  const p0 = GUILD_WARS.tierProgress(0);
  assert.strictEqual(p0.reachedTier, 0);
  assert.strictEqual(p0.nextTier.tier, 1);
  assert.strictEqual(p0.pointsToNext, 500);
  assert.strictEqual(p0.pct, 0);

  const p1000 = GUILD_WARS.tierProgress(1000);
  assert.strictEqual(p1000.reachedTier, 1);
  assert.strictEqual(p1000.nextTier.tier, 2);
  assert.strictEqual(p1000.pointsToNext, 500);
  assert.strictEqual(p1000.pct, 0.5);

  const pMax = GUILD_WARS.tierProgress(15000);
  assert.strictEqual(pMax.reachedTier, 5);
  assert.strictEqual(pMax.nextTier, null);
  assert.strictEqual(pMax.pointsToNext, 0);
  assert.strictEqual(pMax.pct, 1);
});

console.log('=== 3. Member Contributions, Guild Leveling & Weekly Rollover ===');

check('recordGuildAction scores all 6 action kinds, tracks member contributions, and levels guild to Lv 10', () => {
  const mock = makeMockCtx();
  mock.world.guilds.g1 = { id: 'g1', name: 'Iron Forge', tag: 'IRON', members: ['p1', 'p2'] };
  const srv = makeGuildWars(mock.ctx);
  const p1 = makePlayer({ id: 'p1', guild: 'g1' });
  const p2 = makePlayer({ id: 'p2', guild: 'g1' });

  const rFloor = srv.recordGuildAction(p1, 'floor', 2);       // 30
  const rPrest = srv.recordGuildAction(p1, 'prestige', 1);    // 120
  const rBoss  = srv.recordGuildAction(p2, 'boss', 1);        // 40
  const rExp   = srv.recordGuildAction(p2, 'expedition', 1);  // 35
  const rCoop  = srv.recordGuildAction(p1, 'coop', 1);        // 60
  const rBulk  = srv.recordGuildAction(p2, 'padBulk', 3);     // 15

  assert.strictEqual(rFloor.pointsAdded, 30);
  assert.strictEqual(rPrest.pointsAdded, 120);
  assert.strictEqual(rBoss.pointsAdded, 40);
  assert.strictEqual(rExp.pointsAdded, 35);
  assert.strictEqual(rCoop.pointsAdded, 60);
  assert.strictEqual(rBulk.pointsAdded, 15);

  const gw = mock.world.guildWars.g1;
  assert.strictEqual(gw.weekPoints, 300);
  assert.strictEqual(gw.contributions.p1, 210);
  assert.strictEqual(gw.contributions.p2, 90);
  assert.strictEqual(gw.level, 1);

  // Push past Lv 1 -> Lv 2 (needs 500 XP)
  const rLvUp = srv.recordGuildAction(p1, 'prestige', 2); // +240 => 540 total
  assert.strictEqual(rLvUp.leveledUp, true);
  assert.strictEqual(rLvUp.level, 2);
  assert.deepStrictEqual(srv.memberPerks(p1), { level: 2, incomeMult: 1.06, robotLuckBonus: 0.04, xpMult: 1.04 });

  // Push all the way to Lv 10 cap
  srv.recordGuildAction(p1, 'prestige', 1000); // +120,000 pts
  assert.strictEqual(gw.level, 10);
  assert.strictEqual(gw.xp, 0);
  assert.deepStrictEqual(srv.memberPerks(p2), { level: 10, incomeMult: 1.3, robotLuckBonus: 0.2, xpMult: 1.2 });
  // Guild also earned weekly trophy upon crossing 12,000 pts
  assert.ok(gw.trophies.includes('W_2026_19'));
});

check('weekly cycle rollover resets weekPoints/contributions/claims while preserving guild level & trophies', () => {
  const mock = makeMockCtx();
  mock.world.guilds.g1 = { id: 'g1', name: 'Sky Titans', tag: 'SKY', members: ['p1'] };
  const srv = makeGuildWars(mock.ctx);
  const s = { p: makePlayer({ id: 'p1', guild: 'g1' }) };

  srv.recordGuildAction(s.p, 'prestige', 100); // 12,000 pts -> Tier 5 reached & leveled up
  const lvBefore = mock.world.guildWars.g1.level;
  assert.ok(lvBefore > 1);

  // Claim Tier 1 in W_2026_19
  srv.handlers.guildWarClaim(s, { tier: 1 });
  assert.strictEqual(mock.errs.length, 0);
  assert.deepStrictEqual(s.p.guildWarClaimed.tiers, [1]);

  // Advance 7 days into W_2026_20
  mock.advance(GUILD_WARS.WEEK_MS);

  const res = srv.recordGuildAction(s.p, 'floor', 1); // 15 pts in new week
  assert.strictEqual(res.weekId, 'W_2026_20');
  assert.strictEqual(res.weekPoints, 15);

  const gw = mock.world.guildWars.g1;
  assert.strictEqual(gw.level, lvBefore);
  assert.strictEqual(gw.trophies.includes('W_2026_19'), true);
  assert.strictEqual(gw.history.length, 1);
  assert.strictEqual(gw.history[0].weekId, 'W_2026_19');
  assert.strictEqual(gw.history[0].points, 12000);
  assert.strictEqual(gw.contributions.p1, 15);

  // Player claims reset for new week
  srv.ensure(s.p);
  assert.strictEqual(s.p.guildWarClaimed.weekId, 'W_2026_20');
  assert.deepStrictEqual(s.p.guildWarClaimed.tiers, []);
});

console.log('=== 4. Top-10 Weekly Guild Leaderboard ===');

check('guildWarState returns top 10 weekly guilds sorted by weekPoints desc (excluding stale weeks)', () => {
  const mock = makeMockCtx();
  const srv = makeGuildWars(mock.ctx);

  // Create 12 guilds with distinct scores
  for (let i = 1; i <= 12; i++) {
    const gid = `g_${String(i).padStart(2, '0')}`;
    mock.world.guilds[gid] = { id: gid, name: `Guild ${i}`, tag: `G${i}`, members: [`p_${i}`] };
    const p = makePlayer({ id: `p_${i}`, guild: gid });
    srv.recordGuildAction(p, 'prestige', i); // i * 120 pts
  }

  const viewer = { p: makePlayer({ id: 'p_12', guild: 'g_12' }) };
  srv.handlers.guildWarState(viewer);
  const msg = mock.lastSent();
  assert.strictEqual(msg.t, 'guildWarState');
  assert.strictEqual(msg.leaderboard.length, 10);
  assert.strictEqual(msg.leaderboard[0].guildId, 'g_12');
  assert.strictEqual(msg.leaderboard[0].rank, 1);
  assert.strictEqual(msg.leaderboard[0].weekPoints, 1440);
  assert.strictEqual(msg.leaderboard[9].guildId, 'g_03');
  assert.strictEqual(msg.leaderboard[9].rank, 10);
  assert.strictEqual(msg.leaderboard[9].weekPoints, 360);

  // Roll over to next week: only g_01 scores -> g_01 must be #1 and old scores must be 0
  mock.advance(GUILD_WARS.WEEK_MS);
  srv.recordGuildAction(makePlayer({ id: 'p_1', guild: 'g_01' }), 'coop', 1); // 60 pts
  srv.handlers.guildWarState(viewer);
  const msg2 = mock.lastSent();
  assert.strictEqual(msg2.leaderboard[0].guildId, 'g_01');
  assert.strictEqual(msg2.leaderboard[0].weekPoints, 60);
  assert.strictEqual(msg2.leaderboard[1].weekPoints, 0);
});

console.log('=== 5. Tier Claims, Rewards & Anti-Double-Claim ===');

check('guildWarClaim awards Dust, Crate Keys, Spin Tokens, Trophy and blocks double-claims & unmet tiers', () => {
  const mock = makeMockCtx();
  mock.world.guilds.g1 = { id: 'g1', name: 'Apex', tag: 'APX', members: ['p1'] };
  const srv = makeGuildWars(mock.ctx);
  const s = { p: makePlayer({ id: 'p1', guild: 'g1' }) };

  // Reject claim before reaching Tier 1 (500 pts)
  srv.recordGuildAction(s.p, 'prestige', 4); // 480 pts
  srv.handlers.guildWarClaim(s, { tier: 1 });
  assert.strictEqual(mock.errs.length, 1);

  // Reach 500+ pts and claim Tier 1
  srv.recordGuildAction(s.p, 'boss', 1); // 520 pts
  srv.handlers.guildWarClaim(s, { tier: 1 });
  assert.strictEqual(mock.errs.length, 1);
  assert.strictEqual(s.p.dust, 60);
  assert.strictEqual(s.p.keys.common, 1);
  assert.strictEqual(s.p.spinTokens, 1);
  assert.deepStrictEqual(s.p.guildWarClaimed.tiers, [1]);

  // Reject double-claim of Tier 1
  srv.handlers.guildWarClaim(s, { tier: 1 });
  assert.strictEqual(mock.errs.length, 2);
  assert.strictEqual(s.p.dust, 60);

  // Reach Tier 5 (12,000 pts) and claim Tier 5 -> legendary key, spin tokens, dust, and weekly trophy!
  srv.recordGuildAction(s.p, 'prestige', 100); // +12,000 pts
  srv.handlers.guildWarClaim(s, { tier: 5 });
  assert.strictEqual(mock.errs.length, 2);
  assert.strictEqual(s.p.dust, 60 + 1200);
  assert.strictEqual(s.p.keys.legendary, 1);
  assert.strictEqual(s.p.spinTokens, 1 + 5);
  assert.deepStrictEqual(s.p.guildWarTrophies, ['W_2026_19']);
  assert.deepStrictEqual(s.p.guildWarClaimed.tiers, [1, 5]);

  // Reject invalid tier
  srv.handlers.guildWarClaim(s, { tier: 99 });
  assert.strictEqual(mock.errs.length, 3);
});

console.log('=== 6. Solo / No-Guild Safety & Old-Save Compatibility ===');

check('solo players (no guild) get neutral perks, no-op action recording, and clean claim rejection', () => {
  const mock = makeMockCtx();
  const srv = makeGuildWars(mock.ctx);
  const s = { p: makePlayer({ id: 'solo', guild: null }) };

  assert.strictEqual(srv.recordGuildAction(s.p, 'prestige', 5), null);
  assert.deepStrictEqual(srv.memberPerks(s.p), { level: 0, incomeMult: 1, robotLuckBonus: 0, xpMult: 1 });

  srv.handlers.guildWarState(s);
  const state = mock.lastSent();
  assert.strictEqual(state.inGuild, false);
  assert.strictEqual(state.guild, null);
  assert.strictEqual(state.perks.incomeMult, 1);

  srv.handlers.guildWarClaim(s, { tier: 1 });
  assert.strictEqual(mock.errs.length, 1);
});

check('old-save & corrupted-save world/player data initializes and sanitizes cleanly', () => {
  const legacyWorld = { guilds: { oldG: { id: 'oldG', name: 'Legacy', tag: 'LEG', members: ['oldP'] } } };
  // Note: legacyWorld.guildWars is undefined!
  const mock = makeMockCtx({ world: legacyWorld });
  const srv = makeGuildWars(mock.ctx);

  // Legacy player with no guildWarClaimed, no keys, no dust, no spinTokens
  const legacyPlayer = { id: 'oldP', name: 'Veteran', guild: 'oldG' };
  srv.ensure(legacyPlayer);
  assert.ok(legacyWorld.guildWars && legacyWorld.guildWars.oldG);
  assert.strictEqual(legacyPlayer.guildWarClaimed.weekId, 'W_2026_19');
  assert.deepStrictEqual(legacyPlayer.guildWarClaimed.tiers, []);

  // Corrupt existing guildWar entry & player claim entry
  legacyWorld.guildWars.oldG = {
    level: 999,
    xp: -50,
    weekId: 'W_2026_19',
    weekPoints: NaN,
    contributions: 'broken',
    trophies: ['W_2026_10', 'W_2026_10', 123, ''],
  };
  legacyPlayer.guildWarClaimed = { weekId: 'W_2026_19', tiers: [1, 1, 99, 'bad', 3] };

  srv.ensure(legacyPlayer);
  const gw = legacyWorld.guildWars.oldG;
  assert.strictEqual(gw.level, 10);
  assert.strictEqual(gw.xp, 0);
  assert.strictEqual(gw.weekPoints, 0);
  assert.deepStrictEqual(gw.contributions, {});
  assert.deepStrictEqual(gw.trophies, ['W_2026_10']);
  assert.deepStrictEqual(legacyPlayer.guildWarClaimed.tiers, [1, 3]);

  // Unknown action kind and zero/negative count are rejected safely
  assert.strictEqual(srv.recordGuildAction(legacyPlayer, 'invalid_action', 1), null);
  assert.strictEqual(srv.recordGuildAction(legacyPlayer, 'floor', 0), null);
  assert.strictEqual(srv.recordGuildAction(legacyPlayer, 'floor', -5), null);
});

console.log(`\nGuild Wars tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
