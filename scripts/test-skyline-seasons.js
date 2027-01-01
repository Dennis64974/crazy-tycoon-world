'use strict';
// 🏙️ Automated unit + mock-server tests for:
//   - B10 Skyline Second Prestige Layer & Relics (shared/skyline.js, skyline-server.js)
//   - B31 Quarterly Limited-Time Event Floor (shared/liveops.js, liveops-server.js)
//   - B33 / U4 Track-Only Seasonal Ladder (shared/liveops.js, liveops-server.js)
const assert = require('assert');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SKYLINE = require(path.join(ROOT, 'shared', 'skyline.js'));
const makeSkyline = require(path.join(ROOT, 'skyline-server.js'));
const LIVEOPS = require(path.join(ROOT, 'shared', 'liveops.js'));
const makeLiveOps = require(path.join(ROOT, 'liveops-server.js'));
const PADS = require(path.join(ROOT, 'shared', 'pads.js'));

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
  let clock = opts.startTime !== undefined ? opts.startTime : Date.UTC(2026, 4, 10, 12, 0, 0); // 2026-05-10T12:00:00Z (Q2, S_2026_05)
  const sent = [];
  const errs = [];
  const toasts = [];
  const ctx = {
    enabled: opts.enabled,
    now: () => clock,
    rng: opts.rng || (() => 0.5),
    send: (_s, msg) => sent.push(msg),
    err: (_s, text) => errs.push(text),
    toast: (_s, text, kind) => toasts.push({ text, kind }),
  };
  return {
    ctx,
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

function makeRichPlayer(overrides = {}) {
  const pr = PADS.newProto(Date.UTC(2026, 4, 10, 12, 0, 0));
  pr.prestige = 8;
  pr.unlockedFloors = 100;
  pr.maxFloors = 150;
  pr.floor = 99;
  pr.cash = 9999999;
  pr.earned = 50000000;
  pr.floors[0] = { owned: ['dropper1', 'belt1'] };
  pr.blueprints = [{ name: 'Fast Foundry', theme: 'foundry', order: ['dropper1'] }];
  pr.challenge = { active: 'minimalist', startedAt: 123, completed: ['no_boosts'], bestFloors: { no_boosts: 50 } };

  return {
    id: 'p_sky',
    name: 'SkylineTester',
    cash: 9999999,
    vault: 50000,
    floors: 100,
    stars: 40,
    dust: 0,
    keys: { common: 0, rare: 0, legendary: 0 },
    mine: { shards: 200 },
    shop: { speed_boost: 3, keeper_vault: 1 },
    robots: { owned: [{ id: 'r1', rarity: 'mythic' }], slots: 4 },
    cards: { unlocked: ['c1', 'c2'] },
    rnd: { level: 5, points: 42 },
    ach: { first_prestige: true, floor_50: true },
    cosmetics: ['gold_frame'],
    padProto: pr,
    ...overrides,
  };
}

console.log('=== 1. B10 Skyline Second Prestige Layer & Relics ===');

check('SKYLINE threshold gating & relicsFor formula match spec', () => {
  assert.strictEqual(SKYLINE.MIN_PRESTIGE, 8);
  assert.strictEqual(SKYLINE.MIN_FLOORS, 100);
  assert.strictEqual(SKYLINE.canAscend(7, 100), false);
  assert.strictEqual(SKYLINE.canAscend(8, 99), false);
  assert.strictEqual(SKYLINE.canAscend(8, 100), true);
  assert.strictEqual(SKYLINE.canAscend(12, 200), true);

  // Formula: Math.max(1, Math.floor(Math.pow(Math.max(0, P - 6), 1.35) + Math.floor(F / 25)))
  // P8, F100 => floor(2^1.35 + 4) = floor(2.5491 + 4) = 6
  assert.strictEqual(SKYLINE.relicsFor(8, 100), 6);
  // P10, F150 => floor(4^1.35 + 6) = floor(6.4980 + 6) = 12
  assert.strictEqual(SKYLINE.relicsFor(10, 150), 12);
  // Minimum 1
  assert.strictEqual(SKYLINE.relicsFor(0, 0), 1);
});

check('SKYLINE.relicEffects & incomeMult compute all 10 relics and cap incomeMult at x5.0', () => {
  assert.strictEqual(SKYLINE.RELICS.length, 10);
  assert.strictEqual(SKYLINE.incomeMult({}), 1);
  assert.strictEqual(SKYLINE.incomeMult({ skyline_spire: 1 }), 1.5);
  assert.strictEqual(SKYLINE.incomeMult({ skyline_spire: 4 }), 3.0);
  assert.strictEqual(SKYLINE.incomeMult({ skyline_spire: 8 }), 5.0);
  // Hard cap even with corrupted save level
  assert.strictEqual(SKYLINE.incomeMult({ skyline_spire: 99 }), 5.0);

  const emptyFx = SKYLINE.relicEffects({});
  assert.strictEqual(emptyFx.feverDurationBonusSec, 0);
  assert.strictEqual(emptyFx.offlineCapMult, 1);
  assert.strictEqual(emptyFx.offlineRateMult, 1);
  assert.strictEqual(emptyFx.masteryXpMult, 1);
  assert.strictEqual(emptyFx.sideModeCapBonus, 0);
  assert.strictEqual(emptyFx.sideModeCapMult, 1);
  assert.strictEqual(emptyFx.prestigeSpinTokens, 0);

  const fx = SKYLINE.relicEffects({
    skyline_spire: 8,
    blueprint_memory: 1,
    mythic_magnet: 3,
    chrono_core: 2,
    relic_showcase: 1,
    eternal_fever: 3,
    quantum_vault: 4,
    mastery_crown: 4,
    titan_conduit: 3,
    fortune_prism: 3,
  });
  assert.strictEqual(fx.incomeMult, 5.0);
  assert.strictEqual(fx.blueprintMemory, true);
  assert.strictEqual(fx.startAutoBuild, true);
  assert.strictEqual(fx.startSkipFloors, 3);
  assert.strictEqual(fx.legendaryMythicWeightMult, 2.5);
  assert.strictEqual(fx.extraExpeditionSlots, 2);
  assert.strictEqual(fx.expeditionDurationMult, 0.6);
  assert.strictEqual(fx.spireTrim, true);
  assert.strictEqual(fx.crownBadge, true);
  assert.strictEqual(fx.eternalFeverLevel, 3);
  assert.strictEqual(fx.feverDurationBonusSec, 45);
  assert.strictEqual(fx.quantumVaultLevel, 4);
  assert.strictEqual(fx.offlineCapMult, 1.6);
  assert.strictEqual(fx.offlineRateMult, 1.6);
  assert.strictEqual(fx.masteryCrownLevel, 4);
  assert.strictEqual(fx.masteryXpMult, 2);
  assert.strictEqual(fx.titanConduitLevel, 3);
  assert.strictEqual(fx.sideModeCapBonus, 0.3);
  assert.strictEqual(fx.sideModeCapMult, 1.3);
  assert.strictEqual(fx.fortunePrismLevel, 3);
  assert.strictEqual(fx.prestigeSpinTokens, 3);
});

check('skylineAscend enforces P8+F100 & confirm:true, awards relics, resets run, preserves meta', () => {
  const mock = makeMockCtx();
  const srv = makeSkyline(mock.ctx);
  const s = { p: makeRichPlayer() };

  // Missing confirm: true -> rejected
  srv.handlers.skylineAscend(s, {});
  assert.strictEqual(mock.errs.length, 1);

  // Below threshold (P7, F100) -> rejected
  s.p.padProto.prestige = 7;
  srv.handlers.skylineAscend(s, { confirm: true });
  assert.strictEqual(mock.errs.length, 2);

  // Below threshold (P8, F99) -> rejected
  s.p.padProto.prestige = 8;
  s.p.padProto.unlockedFloors = 99;
  srv.handlers.skylineAscend(s, { confirm: true });
  assert.strictEqual(mock.errs.length, 3);

  // Meet P8 + F100 -> succeeds!
  s.p.padProto.unlockedFloors = 100;
  srv.handlers.skylineAscend(s, { confirm: true });
  assert.strictEqual(mock.errs.length, 3);
  assert.strictEqual(s.p.skyline.count, 1);
  assert.strictEqual(s.p.skyline.relics, 6);
  assert.strictEqual(s.p.skyline.lifetimeRelics, 6);

  // Run state reset
  assert.strictEqual(s.p.padProto.prestige, 0);
  assert.strictEqual(s.p.padProto.unlockedFloors, 1);
  assert.strictEqual(s.p.padProto.floor, 0);
  assert.strictEqual(s.p.padProto.cash, PADS.START_CASH);
  assert.strictEqual(s.p.padProto.autoBuild, false);
  assert.strictEqual(s.p.padProto.skipFloors, 0);
  assert.strictEqual(s.p.cash, PADS.START_CASH);
  assert.strictEqual(s.p.vault, 0);

  // Meta-progression preserved intact!
  assert.deepStrictEqual(s.p.shop, { speed_boost: 3, keeper_vault: 1 });
  assert.strictEqual(s.p.robots.owned.length, 1);
  assert.deepStrictEqual(s.p.cards, { unlocked: ['c1', 'c2'] });
  assert.deepStrictEqual(s.p.rnd, { level: 5, points: 42 });
  assert.deepStrictEqual(s.p.ach, { first_prestige: true, floor_50: true });
  assert.deepStrictEqual(s.p.cosmetics, ['gold_frame']);
  assert.strictEqual(s.p.padProto.blueprints.length, 1);
  assert.deepStrictEqual(s.p.padProto.challenge.completed, ['no_boosts']);
});

check('skylineBuy upgrades relics, enforces costs/caps, and blueprint_memory applies on next ascend', () => {
  const mock = makeMockCtx();
  const srv = makeSkyline(mock.ctx);
  const s = { p: makeRichPlayer() };

  // Ascend #1 -> 6 relics
  srv.handlers.skylineAscend(s, { confirm: true });
  assert.strictEqual(s.p.skyline.relics, 6);

  // Buy skyline_spire (cost 2) + blueprint_memory (cost 3) -> 1 relic left
  srv.handlers.skylineBuy(s, { id: 'skyline_spire' });
  srv.handlers.skylineBuy(s, { id: 'blueprint_memory' });
  assert.strictEqual(mock.errs.length, 0);
  assert.strictEqual(s.p.skyline.relics, 1);
  assert.strictEqual(srv.incomeMult(s.p), 1.5);

  // Buying blueprint_memory again -> max level rejected
  srv.handlers.skylineBuy(s, { id: 'blueprint_memory' });
  assert.strictEqual(mock.errs.length, 1);

  // Buying skyline_spire Lv2 (cost 4, have 1) -> insufficient relics rejected
  srv.handlers.skylineBuy(s, { id: 'skyline_spire' });
  assert.strictEqual(mock.errs.length, 2);

  // Ascend #2 with blueprint_memory owned -> starts with autoBuild + skip 3 (floors 0..2 built, on floor 3, unlockedFloors 4)
  s.p.padProto.prestige = 10;
  s.p.padProto.unlockedFloors = 125;
  srv.handlers.skylineAscend(s, { confirm: true });
  assert.strictEqual(s.p.skyline.count, 2);
  assert.strictEqual(s.p.padProto.autoBuild, true);
  assert.strictEqual(s.p.padProto.autoBuildOn, true);
  assert.strictEqual(s.p.padProto.skipFloors, 3);
  assert.strictEqual(s.p.padProto.floor, 3);
  assert.strictEqual(s.p.padProto.unlockedFloors, 4);
  assert(s.p.padProto.floors[0].owned.length > 0, 'floor 0 pre-built by blueprint_memory');
  assert(s.p.padProto.floors[1].owned.length > 0, 'floor 1 pre-built by blueprint_memory');
  assert(s.p.padProto.floors[2].owned.length > 0, 'floor 2 pre-built by blueprint_memory');
  assert.deepStrictEqual(s.p.padProto.floors[3].owned, []);

  // Buy relic_showcase -> grants crown cosmetic
  srv.handlers.skylineBuy(s, { id: 'relic_showcase' });
  assert(s.p.cosmetics.includes('skyline_crown'), 'relic_showcase adds skyline_crown cosmetic');
});

console.log('=== 2. B31 Quarterly Limited-Time Event Floor ===');

check('currentEventFloor rotates all 4 quarterly themes with 18 pads each', () => {
  const q1 = LIVEOPS.currentEventFloor(Date.UTC(2026, 0, 15));
  const q2 = LIVEOPS.currentEventFloor(Date.UTC(2026, 4, 15));
  const q3 = LIVEOPS.currentEventFloor(Date.UTC(2026, 7, 15));
  const q4 = LIVEOPS.currentEventFloor(Date.UTC(2026, 10, 15));

  assert.strictEqual(q1.id, 'frost_forge');
  assert.strictEqual(q1.quarter, '2026_Q1');
  assert.strictEqual(q1.pads.length, 18);

  assert.strictEqual(q2.id, 'sakura_foundry');
  assert.strictEqual(q2.quarter, '2026_Q2');
  assert.strictEqual(q2.pads.length, 18);

  assert.strictEqual(q3.id, 'solar_spire');
  assert.strictEqual(q3.quarter, '2026_Q3');
  assert.strictEqual(q3.pads.length, 18);

  assert.strictEqual(q4.id, 'haunted_foundry');
  assert.strictEqual(q4.quarter, '2026_Q4');
  assert.strictEqual(q4.pads.length, 18);
});

check('Event Floor 18-pad progression, time-settled cash, 3 tier claims, and +10% trophy cap', () => {
  const mock = makeMockCtx({ startTime: Date.UTC(2026, 4, 10, 12, 0, 0) }); // 2026_Q2
  const srv = makeLiveOps(mock.ctx);
  const s = { p: makeRichPlayer({ stars: 0, dust: 0, cosmetics: [] }) };
  srv.ensure(s.p);

  // Starts with $100 event cash -> buy pad 0 ($50)
  srv.handlers.liveOpsEventBuy(s, { idx: 0 });
  assert.strictEqual(mock.errs.length, 0);
  assert.deepStrictEqual(s.p.liveOps.eventFloor.owned, [0]);
  assert.strictEqual(s.p.liveOps.eventFloor.cash, 50);

  // Out-of-order buy rejected
  srv.handlers.liveOpsEventBuy(s, { idx: 2 });
  assert.strictEqual(mock.errs.length, 1);

  // Advance 10s -> pad 0 produces $12/s * 10s = $120 -> cash becomes $170 -> buy pad 1 ($83)
  mock.advance(10000);
  srv.handlers.liveOpsEventBuy(s, { idx: 1 });
  assert.strictEqual(mock.errs.length, 1);
  assert.deepStrictEqual(s.p.liveOps.eventFloor.owned, [0, 1]);

  // Claiming Tier 1 early (only 2 pads) -> rejected
  srv.handlers.liveOpsEventClaim(s);
  assert.strictEqual(mock.errs.length, 2);

  // Fund event cash and buy pads 2..5 (total 6 pads) -> claim Tier 1
  s.p.liveOps.eventFloor.cash = 1e9;
  for (let i = 2; i < 6; i++) srv.handlers.liveOpsEventBuy(s, { idx: i });
  srv.handlers.liveOpsEventClaim(s);
  assert.strictEqual(s.p.liveOps.eventFloor.claimedTier, 1);
  assert.strictEqual(s.p.keys.common, 2);
  assert.strictEqual(s.p.dust, 50);

  // Buy pads 6..11 (total 12 pads) -> claim Tier 2
  for (let i = 6; i < 12; i++) srv.handlers.liveOpsEventBuy(s, { idx: i });
  srv.handlers.liveOpsEventClaim(s);
  assert.strictEqual(s.p.liveOps.eventFloor.claimedTier, 2);
  assert.strictEqual(s.p.keys.rare, 1);
  assert.strictEqual(s.p.dust, 200);

  // Buy pads 12..17 (total 18 pads) -> claim Tier 3 -> awards Event Trophy!
  for (let i = 12; i < 18; i++) srv.handlers.liveOpsEventBuy(s, { idx: i });
  srv.handlers.liveOpsEventClaim(s);
  assert.strictEqual(s.p.liveOps.eventFloor.claimedTier, 3);
  assert.strictEqual(s.p.keys.legendary, 1);
  assert.strictEqual(s.p.dust, 500);
  assert.deepStrictEqual(s.p.liveOps.eventTrophies, ['2026_Q2']);

  // +1% Event Trophy folded into activeMultBreakdown
  const hot = LIVEOPS.hotThemes(mock.now());
  const coldId = LIVEOPS.THEME_IDS.find((id) => !hot.ids.includes(id));
  const bd = srv.activeMultBreakdown(s.p, coldId, mock.now());
  assert.strictEqual(bd.eventTrophy, 1.01);
  assert.strictEqual(bd.total, 1.01);

  // Cap check: 15 trophies must cap at +10% (1.10)
  const manyTrophies = Array.from({ length: 15 }, (_, i) => `202${Math.floor(i / 4)}_Q${(i % 4) + 1}`);
  assert.strictEqual(LIVEOPS.eventTrophyMult(manyTrophies), 1.1);
  s.p.liveOps.eventTrophies = manyTrophies;
  assert.strictEqual(srv.activeMult(s.p, coldId, mock.now()), 1.1);

  // Quarter rollover (Q2 -> Q3) resets eventFloor cleanly while preserving eventTrophies!
  mock.setTime(Date.UTC(2026, 6, 1, 0, 0, 0)); // 2026_Q3
  srv.onLogin(s.p, s);
  assert.strictEqual(s.p.liveOps.eventFloor.quarter, '2026_Q3');
  assert.deepStrictEqual(s.p.liveOps.eventFloor.owned, []);
  assert.strictEqual(s.p.liveOps.eventFloor.claimedTier, 0);
  assert.strictEqual(s.p.liveOps.eventTrophies.length, 15, 'eventTrophies preserved across quarter rollover & onLogin');
});

console.log('=== 3. B33 / U4 Track-Only Seasonal Ladder ===');

check('currentSeason produces UTC S_YYYY_MM id and exact month bounds', () => {
  const sMay = LIVEOPS.currentSeason(Date.UTC(2026, 4, 10, 12, 0, 0));
  assert.strictEqual(sMay.id, 'S_2026_05');
  assert.strictEqual(sMay.startsAt, Date.UTC(2026, 4, 1, 0, 0, 0));
  assert.strictEqual(sMay.endsAt, Date.UTC(2026, 5, 1, 0, 0, 0));
  assert.strictEqual(sMay.tiers.length, 5);

  const sDec = LIVEOPS.currentSeason(Date.UTC(2026, 11, 20, 0, 0, 0));
  assert.strictEqual(sDec.id, 'S_2026_12');
  assert.strictEqual(sDec.endsAt, Date.UTC(2027, 0, 1, 0, 0, 0));
});

check('recordSeasonAction, 5-tier claims, permanent trophy, and zero-wipe season rollover', () => {
  const mock = makeMockCtx({ startTime: Date.UTC(2026, 4, 10, 12, 0, 0) }); // S_2026_05
  const srv = makeLiveOps(mock.ctx);
  const s = { p: makeRichPlayer({ dust: 0 }) };
  srv.ensure(s.p);

  // Track actions across all 4 categories
  srv.recordSeasonAction(s.p, 'floor', 10);       // +100
  srv.recordSeasonAction(s.p, 'prestige', 5);     // +500
  srv.recordSeasonAction(s.p, 'contract', 4);     // +100
  srv.recordSeasonAction(s.p, 'challenge', 2);    // +300
  // Total = 1000
  assert.strictEqual(s.p.liveOps.season.score, 1000);
  assert.strictEqual(s.p.liveOps.season.floors, 10);
  assert.strictEqual(s.p.liveOps.season.prestiges, 5);
  assert.strictEqual(s.p.liveOps.season.contracts, 4);
  assert.strictEqual(s.p.liveOps.season.challenges, 2);

  // Claim Tiers 1..3 (100, 300, 750) -> succeed; Tier 4 (1500) -> rejected
  srv.handlers.liveOpsSeasonClaim(s, { tier: 1 });
  srv.handlers.liveOpsSeasonClaim(s, { tier: 2 });
  srv.handlers.liveOpsSeasonClaim(s, { tier: 3 });
  assert.strictEqual(mock.errs.length, 0);
  assert.deepStrictEqual(s.p.liveOps.season.claimedTiers, [1, 2, 3]);
  assert.strictEqual(s.p.dust, 50 + 120 + 250);
  assert.strictEqual(s.p.keys.common, 3);
  assert.strictEqual(s.p.keys.rare, 1);

  // Double-claim rejected
  srv.handlers.liveOpsSeasonClaim(s, { tier: 2 });
  assert.strictEqual(mock.errs.length, 1);

  // Insufficient score for Tier 4 rejected
  srv.handlers.liveOpsSeasonClaim(s, { tier: 4 });
  assert.strictEqual(mock.errs.length, 2);

  // Reach 3000+ score and claim Tiers 4 & 5 -> awards permanent Season Trophy!
  srv.recordSeasonAction(s.p, 'prestige', 20); // +2000 => 3000
  srv.handlers.liveOpsSeasonClaim(s, { tier: 4 });
  srv.handlers.liveOpsSeasonClaim(s, { tier: 5 });
  assert.strictEqual(mock.errs.length, 2);
  assert.deepStrictEqual(s.p.liveOps.season.claimedTiers, [1, 2, 3, 4, 5]);
  assert.strictEqual(s.p.keys.legendary, 1);
  assert.deepStrictEqual(s.p.liveOps.seasonTrophies, ['S_2026_05']);

  // Snapshot main tower before season rollover
  const towerBefore = {
    prestige: s.p.padProto.prestige,
    unlockedFloors: s.p.padProto.unlockedFloors,
    cash: s.p.cash,
    robots: s.p.robots.owned.length,
  };

  // Roll over to June (S_2026_06) -> resets season progress, preserves seasonTrophies, ZERO tower wipe!
  mock.setTime(Date.UTC(2026, 5, 1, 0, 0, 0));
  srv.ensure(s.p);
  assert.strictEqual(s.p.liveOps.season.id, 'S_2026_06');
  assert.strictEqual(s.p.liveOps.season.score, 0);
  assert.strictEqual(s.p.liveOps.season.floors, 0);
  assert.deepStrictEqual(s.p.liveOps.season.claimedTiers, []);
  assert.deepStrictEqual(s.p.liveOps.seasonTrophies, ['S_2026_05']);

  // Verify zero tower wipe
  assert.strictEqual(s.p.padProto.prestige, towerBefore.prestige);
  assert.strictEqual(s.p.padProto.unlockedFloors, towerBefore.unlockedFloors);
  assert.strictEqual(s.p.cash, towerBefore.cash);
  assert.strictEqual(s.p.robots.owned.length, towerBefore.robots);
});

console.log(`\nSkyline & Seasons tests finished: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
