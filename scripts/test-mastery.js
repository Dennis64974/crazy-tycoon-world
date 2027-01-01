'use strict';
// 🏆 Automated unit + mock-server tests for Account Mastery Level & Next-Unlock Tracker.
// Covers:
//   - Smooth infinite XP curve (xpForLevel) & XP_ACTIONS table
//   - Permanent global income boost (masteryMult, +3%/lv, capped <= 5.0)
//   - Multi-level-up handling, leftover XP, and masteryState emission
//   - Milestone Titles & Rewards (16 titles up to Lv 200) + equip/unequip validation
//   - masteryClaim batch rewards (Dust, Keys, Spin Tokens, Stars) & strict anti-double-claim
//   - nextUnlockGoal(snap) across mastery, floors, robots, spin tokens, prestige, and empty snapshots
//   - Old-save compatibility & corrupted-save sanitization
const assert = require('assert');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const MASTERY = require(path.join(ROOT, 'shared', 'mastery.js'));
const makeMastery = require(path.join(ROOT, 'mastery-server.js'));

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
  const sent = [];
  const errs = [];
  const toasts = [];
  const starsLog = [];
  const ctx = {
    enabled: opts.enabled,
    send: (_s, msg) => sent.push(msg),
    err: (_s, text) => errs.push(text),
    toast: (_s, text, kind) => toasts.push({ text, kind }),
    onStarsEarned: (_p, n) => starsLog.push(n),
  };
  return {
    ctx,
    sent,
    errs,
    toasts,
    starsLog,
    lastSent: () => sent[sent.length - 1],
    lastErr: () => errs[errs.length - 1],
    clear: () => { sent.length = 0; errs.length = 0; toasts.length = 0; starsLog.length = 0; },
  };
}

function makePlayer(overrides = {}) {
  return {
    id: 'p_mastery_test',
    name: 'MasteryTester',
    cash: 500,
    dust: 0,
    stars: 0,
    spinTokens: 0,
    floors: 1,
    keys: { common: 0, rare: 0, legendary: 0 },
    ...overrides,
  };
}

console.log('=== 1. XP Curve, Multiplier Cap & Tables ===');

check('xpForLevel matches Math.round(100 * Math.pow(lv, 1.45)) and scales infinitely', () => {
  assert.strictEqual(MASTERY.xpForLevel(1), 100);
  assert.strictEqual(MASTERY.xpForLevel(2), Math.round(100 * Math.pow(2, 1.45)));
  assert.strictEqual(MASTERY.xpForLevel(10), Math.round(100 * Math.pow(10, 1.45)));
  assert.strictEqual(MASTERY.xpForLevel(100), Math.round(100 * Math.pow(100, 1.45)));
  assert.strictEqual(MASTERY.xpForLevel(250), Math.round(100 * Math.pow(250, 1.45)));

  // Strictly increasing across Lv 1..150
  for (let lv = 1; lv < 150; lv++) {
    assert.ok(MASTERY.xpForLevel(lv + 1) > MASTERY.xpForLevel(lv), `Lv ${lv + 1} should exceed Lv ${lv}`);
  }

  // Invalid inputs clamp safely to Lv 1
  assert.strictEqual(MASTERY.xpForLevel(0), 100);
  assert.strictEqual(MASTERY.xpForLevel(-5), 100);
  assert.strictEqual(MASTERY.xpForLevel(NaN), 100);
  assert.strictEqual(MASTERY.xpForLevel(null), 100);
});

check('masteryMult gives +3%/lv and is strictly capped at <= 5.0', () => {
  assert.strictEqual(MASTERY.MULT_CAP, 5.0);
  assert.strictEqual(MASTERY.masteryMult(1), 1);
  assert.strictEqual(MASTERY.masteryMult(2), 1.03);
  assert.strictEqual(MASTERY.masteryMult(10), 1.27);
  assert.strictEqual(MASTERY.masteryMult(50), 2.47);
  assert.strictEqual(MASTERY.masteryMult(100), 3.97);
  assert.strictEqual(MASTERY.masteryMult(101), 4);
  assert.strictEqual(MASTERY.masteryMult(134), 4.99);
  assert.strictEqual(MASTERY.masteryMult(135), 5);
  assert.strictEqual(MASTERY.masteryMult(200), 5);
  assert.strictEqual(MASTERY.masteryMult(9999), 5);

  for (let lv = 1; lv <= 250; lv++) {
    const mult = MASTERY.masteryMult(lv);
    assert.ok(mult >= 1 && mult <= 5.0, `Lv ${lv} mult ${mult} out of [1, 5.0]`);
  }
});

check('XP_ACTIONS contains all 12 expected sources with exact values', () => {
  const expected = {
    padBuy: 12,
    floorUnlock: 120,
    robotBuy: 45,
    robotMerge: 80,
    prestige: 350,
    mineBlock: 2,
    mineSell: 30,
    bsmKill: 6,
    bsmBoss: 150,
    vipGreet: 50,
    spinWheel: 25,
    coopClaim: 100,
  };
  assert.deepStrictEqual(MASTERY.XP_ACTIONS, expected);
});

check('MILESTONES includes all 16 named titles up to Lv 200 with Dust, Keys, Spin Tokens, and Stars', () => {
  const expected = [
    [5,   '⚙️ Tinkerer'],
    [10,  '🏭 Foreman'],
    [15,  '⚡ Magnate'],
    [20,  '💎 Mogul'],
    [25,  '🏗️ Industrialist'],
    [30,  '👑 Tycoon Lord'],
    [40,  '🚀 Venture Baron'],
    [50,  '🌌 Cosmic Architect'],
    [60,  '💠 Quantum Sovereign'],
    [75,  '🔥 Mythic Overlord'],
    [85,  '⚡ Apex Titan'],
    [100, '✨ Eternal Legend'],
    [125, '🌠 Starforged'],
    [150, '🔥 Ascendant Emperor'],
    [175, '👁️ Omniscient Mogul'],
    [200, '🌟 Infinite Sovereign'],
  ];
  assert.strictEqual(MASTERY.MILESTONES.length, expected.length);
  for (let i = 0; i < expected.length; i++) {
    const [lv, title] = expected[i];
    assert.strictEqual(MASTERY.MILESTONES[i].lv, lv, `Milestone index ${i} should be Lv ${lv}`);
    const ms = MASTERY.milestoneByLevel(lv);
    assert.ok(ms, `Missing milestone at Lv ${lv}`);
    assert.strictEqual(ms.title, title);
    assert.strictEqual(MASTERY.milestoneByTitle(title), ms);
    assert.strictEqual(MASTERY.milestoneByTitle(ms.id), ms);
    assert.ok(ms.dust > 0, `Lv ${lv} should award dust`);
    assert.ok(Object.keys(ms.keys).length > 0, `Lv ${lv} should award keys`);
    assert.ok(ms.spinTokens > 0, `Lv ${lv} should award spinTokens`);
    assert.ok(ms.stars > 0, `Lv ${lv} should award stars`);
  }
  assert.strictEqual(MASTERY.nextMilestoneAfter(100).lv, 125);
  assert.strictEqual(MASTERY.nextMilestoneAfter(175).lv, 200);
  assert.strictEqual(MASTERY.nextMilestoneAfter(200), null);
});

console.log('=== 2. Server grantXp, Multi-Level-Up & multFor ===');

check('grantXp adds XP from XP_ACTIONS with default and custom multiplier', () => {
  const mock = makeMockCtx();
  const mastery = makeMastery(mock.ctx);
  const s = { p: makePlayer() };

  const r1 = mastery.grantXp(s, 'padBuy'); // 12 XP
  assert.strictEqual(r1.gained, 12);
  assert.strictEqual(r1.lv, 1);
  assert.strictEqual(r1.xp, 12);
  assert.strictEqual(r1.leveledUp.length, 0);

  const r2 = mastery.grantXp(s, 'padBuy', 2); // 24 XP
  assert.strictEqual(r2.gained, 24);
  assert.strictEqual(s.p.mastery.xp, 36);
  assert.strictEqual(s.p.mastery.totalXp, 36);

  const msg = mock.lastSent();
  assert.strictEqual(msg.t, 'masteryState');
  assert.strictEqual(msg.lv, 1);
  assert.strictEqual(msg.xp, 36);
  assert.strictEqual(msg.gained, 24);
  assert.deepStrictEqual(msg.leveledUp, []);
});

check('grantXp handles multi-level-ups cleanly in a single call and queues unclaimedLevels', () => {
  const mock = makeMockCtx();
  const mastery = makeMastery(mock.ctx);
  const s = { p: makePlayer() };

  // Compute exact XP to jump from Lv 1 to Lv 6 with +55 leftover XP
  const neededForLv6 = MASTERY.totalXpForLevel(6);
  const res = mastery.grantXp(s, 'customBonus', neededForLv6 + 55);

  assert.strictEqual(res.gained, neededForLv6 + 55);
  assert.strictEqual(res.lv, 6);
  assert.strictEqual(res.xp, 55);
  assert.strictEqual(res.leveledUp.length, 5);
  assert.deepStrictEqual(res.leveledUp.map((u) => u.lv), [2, 3, 4, 5, 6]);
  assert.strictEqual(res.leveledUp[3].milestone.title, '⚙️ Tinkerer');
  assert.deepStrictEqual(s.p.mastery.unclaimedLevels, [2, 3, 4, 5, 6]);
  assert.strictEqual(mastery.multFor(s.p), MASTERY.masteryMult(6));

  const msg = mock.lastSent();
  assert.strictEqual(msg.t, 'masteryState');
  assert.strictEqual(msg.lv, 6);
  assert.strictEqual(msg.unclaimedCount, 5);
  assert.strictEqual(msg.leveledUp.length, 5);
  assert.ok(mock.toasts.length >= 1, 'should emit level-up toast');
});

console.log('=== 3. masteryClaim, Milestone Title Unlocks & Anti-Double-Claim ===');

check('masteryClaim claims all pending chests at once, awards Dust/Keys/SpinTokens/Stars & unlocks titles', () => {
  const mock = makeMockCtx();
  const mastery = makeMastery(mock.ctx);
  const s = { p: makePlayer() };

  // Level up straight to Lv 10 (crosses Lv 5 Tinkerer + Lv 10 Foreman)
  const xpTo10 = MASTERY.totalXpForLevel(10);
  mastery.grantXp(s, 'customJump', xpTo10);
  assert.strictEqual(s.p.mastery.lv, 10);
  assert.deepStrictEqual(s.p.mastery.unclaimedLevels, [2, 3, 4, 5, 6, 7, 8, 9, 10]);

  const expected = MASTERY.sumRewards([2, 3, 4, 5, 6, 7, 8, 9, 10]);
  mock.clear();

  mastery.handlers.masteryClaim(s);

  assert.strictEqual(mock.errs.length, 0);
  assert.strictEqual(s.p.dust, expected.dust);
  assert.strictEqual(s.p.spinTokens, expected.spinTokens);
  assert.strictEqual(s.p.stars, expected.stars);
  assert.strictEqual(s.p.keys.common, expected.keys.common || 0);
  assert.strictEqual(s.p.keys.rare, expected.keys.rare || 0);
  assert.deepStrictEqual(s.p.mastery.unclaimedLevels, []);
  assert.deepStrictEqual(s.p.mastery.claimedLevels, [2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepStrictEqual(s.p.mastery.unlockedTitles, ['⚙️ Tinkerer', '🏭 Foreman']);
  assert.deepStrictEqual(mock.starsLog, [expected.stars]);

  const msg = mock.lastSent();
  assert.strictEqual(msg.t, 'masteryState');
  assert.strictEqual(msg.action, 'claim');
  assert.deepStrictEqual(msg.claimed, [2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

check('masteryClaim blocks double-claim on immediate retry and tampered unclaimedLevels', () => {
  const mock = makeMockCtx();
  const mastery = makeMastery(mock.ctx);
  const s = { p: makePlayer() };

  mastery.grantXp(s, 'prestige'); // 350 XP -> Lv 2 (100) + Lv 3 (273) -> Lv 2 with 250 left -> actually 100 + 273 = 373, so Lv 2
  assert.strictEqual(s.p.mastery.lv, 2);
  mastery.handlers.masteryClaim(s);

  const dustAfter = s.p.dust;
  const tokensAfter = s.p.spinTokens;
  const keysAfter = s.p.keys.common;

  // Immediate second claim must fail and award nothing
  mock.clear();
  mastery.handlers.masteryClaim(s);
  assert.strictEqual(mock.errs.length, 1);
  assert.strictEqual(s.p.dust, dustAfter);
  assert.strictEqual(s.p.spinTokens, tokensAfter);
  assert.strictEqual(s.p.keys.common, keysAfter);

  // Even if unclaimedLevels is tampered with to re-insert already-claimed level 2
  s.p.mastery.unclaimedLevels.push(2);
  mock.clear();
  mastery.handlers.masteryClaim(s);
  assert.strictEqual(mock.errs.length, 1);
  assert.strictEqual(s.p.dust, dustAfter);
  assert.deepStrictEqual(s.p.mastery.unclaimedLevels, []);
});

check('masteryEquipTitle equips unlocked titles (by full title or id), rejects locked titles, and supports unequip', () => {
  const mock = makeMockCtx();
  const mastery = makeMastery(mock.ctx);
  const s = { p: makePlayer() };

  mastery.grantXp(s, 'jump', MASTERY.totalXpForLevel(5));
  mastery.handlers.masteryClaim(s);

  // Reject locked title
  mock.clear();
  mastery.handlers.masteryEquipTitle(s, { title: '🏭 Foreman' });
  assert.strictEqual(mock.errs.length, 1);
  assert.strictEqual(s.p.mastery.equippedTitle, null);

  // Equip unlocked title by full string
  mock.clear();
  mastery.handlers.masteryEquipTitle(s, { title: '⚙️ Tinkerer' });
  assert.strictEqual(mock.errs.length, 0);
  assert.strictEqual(s.p.mastery.equippedTitle, '⚙️ Tinkerer');

  // Unequip with null
  mock.clear();
  mastery.handlers.masteryEquipTitle(s, { title: null });
  assert.strictEqual(mock.errs.length, 0);
  assert.strictEqual(s.p.mastery.equippedTitle, null);

  // Equip by milestone id
  mock.clear();
  mastery.handlers.masteryEquipTitle(s, { title: 'tinkerer' });
  assert.strictEqual(mock.errs.length, 0);
  assert.strictEqual(s.p.mastery.equippedTitle, '⚙️ Tinkerer');
});

console.log('=== 4. nextUnlockGoal(snap) "Always 1 Minute Away" Tracker ===');

check('nextUnlockGoal always returns a valid { icon, label, cur, target, pct, hint } even on empty/null input', () => {
  for (const snap of [null, undefined, {}]) {
    const g = MASTERY.nextUnlockGoal(snap);
    assert.strictEqual(typeof g.icon, 'string');
    assert.strictEqual(typeof g.label, 'string');
    assert.strictEqual(typeof g.cur, 'number');
    assert.strictEqual(typeof g.target, 'number');
    assert.strictEqual(typeof g.pct, 'number');
    assert.strictEqual(typeof g.hint, 'string');
    assert.ok(g.pct >= 0 && g.pct <= 100);
  }
});

check('nextUnlockGoal picks the single closest exciting unlock across mastery, floors, robots, spin tokens, and prestige', () => {
  // 1. Nearly finished Mastery Lv 4 -> Lv 5 milestone (90%) beats Floor 2/3 (67%)
  const gMastery = MASTERY.nextUnlockGoal({
    mastery: { lv: 4, xp: Math.floor(MASTERY.xpForLevel(4) * 0.9), unclaimedLevels: [] },
    floors: 2,
    spinTokens: 0,
  });
  assert.strictEqual(gMastery.icon, '⚙️');
  assert.ok(gMastery.label.includes('Tinkerer'));
  assert.ok(gMastery.pct >= 89);

  // 2. Unclaimed Mastery Chest (100%, top priority) wins immediately
  const gChest = MASTERY.nextUnlockGoal({
    mastery: { lv: 3, xp: 10, unclaimedLevels: [2, 3] },
    spinTokens: 2,
    floors: 6,
  });
  assert.strictEqual(gChest.icon, '🎁');
  assert.strictEqual(gChest.pct, 100);

  // 3. Spin Token ready (100%) beats 50% Mastery
  const gSpin = MASTERY.nextUnlockGoal({
    mastery: { lv: 2, xp: 50, unclaimedLevels: [] },
    spinTokens: 1,
    floors: 2,
  });
  assert.strictEqual(gSpin.icon, '🎡');
  assert.strictEqual(gSpin.pct, 100);

  // 4. Floor pads almost done (9/10 = 90%) beats 20% Mastery
  const gFloor = MASTERY.nextUnlockGoal({
    mastery: { lv: 2, xp: 20, unclaimedLevels: [] },
    floors: 2,
    floorPadsOwned: 9,
    floorPadsTotal: 10,
  });
  assert.strictEqual(gFloor.icon, '🏗️');
  assert.strictEqual(gFloor.cur, 9);
  assert.strictEqual(gFloor.target, 10);
  assert.strictEqual(gFloor.pct, 90);

  // 5. Robot 2/3 merge (66.7%) beats 10% Mastery
  const gRobot = MASTERY.nextUnlockGoal({
    mastery: { lv: 2, xp: 10, unclaimedLevels: [] },
    robots: {
      slots: 3,
      equipped: ['u1', 'u2', 'u3'],
      owned: [
        { id: 'bot_spark', name: 'Spark Bot', tier: 1 },
        { id: 'bot_spark', name: 'Spark Bot', tier: 1 },
      ],
    },
  });
  assert.strictEqual(gRobot.icon, '🤖');
  assert.ok(gRobot.label.includes('Merge'));
  assert.strictEqual(gRobot.cur, 2);
  assert.strictEqual(gRobot.target, 3);

  // 6. Prestige ready at Floor 6 (100%) beats 40% Mastery
  const gPrestige = MASTERY.nextUnlockGoal({
    mastery: { lv: 5, xp: 100, unclaimedLevels: [] },
    floors: 6,
    prestige: 0,
    spinTokens: 0,
  });
  assert.strictEqual(gPrestige.icon, '⭐');
  assert.strictEqual(gPrestige.pct, 100);
  assert.ok(gPrestige.label.includes('Prestige 1 Ready'));
});

console.log('=== 5. Old-Save Compatibility & Corrupted-Save Sanitization ===');

check('ensure(p) initializes old saves without p.mastery cleanly and multFor is safe on raw old saves', () => {
  const mock = makeMockCtx();
  const mastery = makeMastery(mock.ctx);
  const oldSave = { id: 'legacy_1', name: 'OldPlayer', cash: 99999, floors: 4 };

  // multFor works even before ensure()
  assert.strictEqual(mastery.multFor(oldSave), 1);

  const m = mastery.ensure(oldSave);
  assert.ok(m && oldSave.mastery === m);
  assert.strictEqual(m.lv, 1);
  assert.strictEqual(m.xp, 0);
  assert.strictEqual(m.totalXp, 0);
  assert.deepStrictEqual(m.unclaimedLevels, []);
  assert.deepStrictEqual(m.claimedLevels, []);
  assert.deepStrictEqual(m.unlockedTitles, []);
  assert.strictEqual(m.equippedTitle, null);

  // masteryState handler works cleanly on old save
  mastery.handlers.masteryState({ p: oldSave });
  assert.strictEqual(mock.lastSent().t, 'masteryState');
  assert.strictEqual(mock.lastSent().lv, 1);
});

check('ensure(p) sanitizes corrupted mastery fields, out-of-range levels, and invalid titles', () => {
  const mock = makeMockCtx();
  const mastery = makeMastery(mock.ctx);
  const broken = makePlayer({
    mastery: {
      lv: 5,
      xp: -50,
      totalXp: 'not-a-number',
      unclaimedLevels: [1, 2, 2, 5, 99, 'bad', 3],
      claimedLevels: [2, 5, 5, 100],
      unlockedTitles: ['Fake Title', '⚙️ Tinkerer', 'tinkerer'],
      equippedTitle: '✨ Eternal Legend', // not unlocked!
      sources: { padBuy: 24, bad: -10, nope: NaN },
    },
  });

  const m = mastery.ensure(broken);
  assert.strictEqual(m.lv, 5);
  assert.strictEqual(m.xp, 0);
  assert.strictEqual(m.totalXp, 0);
  assert.deepStrictEqual(m.claimedLevels, [2, 5]);
  // 2 and 5 stripped because already claimed; 1 and 99 stripped as out of range
  assert.deepStrictEqual(m.unclaimedLevels, [3]);
  assert.deepStrictEqual(m.unlockedTitles, ['⚙️ Tinkerer']);
  assert.strictEqual(m.equippedTitle, null);
  assert.deepStrictEqual(m.sources, { padBuy: 24 });
});

check('disabled mastery server safely no-ops grantXp and rejects handlers', () => {
  const mock = makeMockCtx({ enabled: false });
  const mastery = makeMastery(mock.ctx);
  const s = { p: makePlayer() };

  const res = mastery.grantXp(s, 'prestige');
  assert.strictEqual(res.gained, 0);
  assert.strictEqual(mock.sent.length, 0);

  mastery.handlers.masteryState(s);
  assert.strictEqual(mock.errs.length, 1);
});

console.log(`\nResult: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
