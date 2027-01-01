// node scripts/test-lucky.js
'use strict';

const assert = require('node:assert/strict');
const LUCKY = require('../shared/lucky.js');
const makeLucky = require('../lucky-server.js');

// Deterministic PRNG (Mulberry32) for reproducible distribution checks
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeHarness(opts = {}) {
  let clock = opts.startAt || 1_700_000_000_000;
  let rngFn = opts.rng || mulberry32(42);
  const sent = [];
  const errors = [];
  const toasts = [];
  const lucky = makeLucky({
    send: (s, msg) => sent.push(msg),
    err: (s, msg) => errors.push(msg),
    toast: (s, msg, kind) => toasts.push({ msg, kind }),
    now: () => clock,
    rng: () => rngFn(),
    getIncome: opts.getIncome || (() => 100),
    applyReward: opts.applyReward,
  });
  return {
    lucky,
    sent,
    errors,
    toasts,
    getNow: () => clock,
    setNow: (v) => { clock = v; },
    advance: (ms) => { clock += ms; },
    setRng: (fn) => { rngFn = fn; },
  };
}

// =========================================================================
// 1. Constants & 12 Weighted Slices
// =========================================================================
assert.equal(LUCKY.FREE_SPIN_CD_MS, 15 * 60 * 1000);
assert.equal(LUCKY.PADS_PER_TOKEN, 20);
assert.equal(LUCKY.MAX_TOKENS, 25);
assert.equal(LUCKY.PITY_JACKPOT_AT, 12);
assert.equal(LUCKY.SLICES.length, 12);
assert.equal(LUCKY.TOTAL_WEIGHT, 100);
assert.equal(LUCKY.JACKPOT_INDEX, 11);

const expectedSlices = [
  ['cash_small', '💵 Quick Cash', 18, '#4ade80'],
  ['cash_big', '💰 Cash Rain', 14, '#22c55e'],
  ['fever_full', '🔥 Instant Hyper-Fever', 12, '#f97316'],
  ['key_common', '📦 Crate Key', 11, '#38bdf8'],
  ['surge_2x', '⚡ 3-Min ×2 Surge', 9, '#eab308'],
  ['dust_pack', '✨ Cosmetic Dust +150', 8, '#c084fc'],
  ['key_rare', '💎 Rare Crate Key', 6, '#818cf8'],
  ['dust_mega', '✨ Mega Dust +350', 6, '#a855f7'],
  ['surge_mega', '⚡ 5-Min ×3 Overdrive', 5, '#f59e0b'],
  ['stars_pack', '⭐ Prestige Stars +3', 5, '#fde047'],
  ['key_legendary', '🏆 Legendary Crate Key', 3, '#ec4899'],
  ['jackpot', '👑 MEGA JACKPOT', 3, '#facc15'],
];
expectedSlices.forEach(([id, name, weight, color], idx) => {
  const sl = LUCKY.SLICES[idx];
  assert.equal(sl.id, id);
  assert.equal(sl.name, name);
  assert.equal(sl.weight, weight);
  assert.equal(sl.color, color);
});

// =========================================================================
// 2. Weighted Distribution Check (20,000 spins)
// =========================================================================
{
  const rng = mulberry32(1337);
  const counts = Object.fromEntries(LUCKY.SLICES.map((s) => [s.id, 0]));
  const N = 20000;
  for (let i = 0; i < N; i++) {
    const res = LUCKY.rollSlice(rng, 0);
    assert.equal(res.pityTriggered, false);
    assert.equal(res.slice, LUCKY.SLICES[res.sliceIndex]);
    counts[res.slice.id] += 1;
  }
  for (const sl of LUCKY.SLICES) {
    const actualPct = (counts[sl.id] / N) * 100;
    const diff = Math.abs(actualPct - sl.weight);
    assert.ok(
      diff < 1.0,
      `Slice ${sl.id} expected ~${sl.weight}%, got ${actualPct.toFixed(2)}% (diff ${diff.toFixed(2)}%)`
    );
  }
}

// =========================================================================
// 3. Pity Guarantee at Spin 12 (pure & server-side)
// =========================================================================
{
  // Pure rollSlice: rng()=0 would normally hit cash_small, but pity=12 forces jackpot
  const normal = LUCKY.rollSlice(() => 0, 11);
  assert.equal(normal.slice.id, 'cash_small');
  assert.equal(normal.pityTriggered, false);

  const forced = LUCKY.rollSlice(() => 0, 12);
  assert.equal(forced.slice.id, 'jackpot');
  assert.equal(forced.sliceIndex, 11);
  assert.equal(forced.pityTriggered, true);

  // Server-side 12-spin sequence with rng always returning 0 (non-jackpot)
  const h = makeHarness({ rng: () => 0 });
  const s = { p: { id: 'p_pity', cash: 0, dust: 0, stars: 0, keys: { common: 0, rare: 0 } } };
  h.lucky.ensure(s.p);
  s.p.lucky.tokens = 15; // plenty of tokens

  for (let i = 1; i <= 11; i++) {
    const res = h.lucky.handlers.luckySpin(s);
    assert.ok(res, `Spin ${i} should succeed`);
    assert.equal(res.t, 'luckySpinResult');
    assert.equal(res.slice.id, 'cash_small');
    assert.equal(res.pityTriggered, false);
    assert.equal(s.p.lucky.pity, i);
  }

  // 12th spin MUST guarantee MEGA JACKPOT and reset pity to 0
  const spin12 = h.lucky.handlers.luckySpin(s);
  assert.ok(spin12);
  assert.equal(spin12.slice.id, 'jackpot');
  assert.equal(spin12.sliceIndex, 11);
  assert.equal(spin12.pityTriggered, true);
  assert.equal(s.p.lucky.pity, 0);
  assert.equal(s.p.lucky.jackpots, 1);
  assert.equal(s.p.lucky.totalSpins, 12);
  // History is capped at last 10
  assert.equal(s.p.lucky.history.length, 10);
  assert.equal(s.p.lucky.history[9].sliceId, 'jackpot');
  assert.equal(s.p.lucky.history[9].pityTriggered, true);
  // Jackpot rewards applied: +300s income (30,000), +2 rare keys, +300 dust, +5 stars
  assert.equal(s.p.keys.rare, 2);
  assert.equal(s.p.dust, 300);
  assert.equal(s.p.stars, 5);
  assert.equal(s.p.cash, 11 * 3000 + 30000);

  // Natural jackpot also resets pity
  s.p.lucky.pity = 5;
  h.setRng(() => 0.999); // lands on jackpot naturally
  const nat = h.lucky.handlers.luckySpin(s);
  assert.equal(nat.slice.id, 'jackpot');
  assert.equal(nat.pityTriggered, false);
  assert.equal(s.p.lucky.pity, 0);
  assert.equal(s.p.lucky.jackpots, 2);
}

// =========================================================================
// 4. 15-Min Free Spin Cooldown & Spin Rejection When 0 Tokens + CD Active
// =========================================================================
{
  const h = makeHarness({ rng: () => 0.01 });
  const s = { p: { id: 'p_cd', cash: 0 } };

  // Snapshot before any spin: free spin ready!
  const snap0 = h.lucky.handlers.luckyState(s);
  assert.equal(snap0.t, 'luckyState');
  assert.equal(snap0.tokens, 0);
  assert.equal(snap0.freeReady, true);
  assert.equal(snap0.freeSpinInMs, 0);
  assert.equal(snap0.pity, 0);
  assert.equal(snap0.totalSpins, 0);
  assert.equal(snap0.slices.length, 12);

  // 1st spin uses free spin
  const r1 = h.lucky.handlers.luckySpin(s);
  assert.ok(r1);
  assert.equal(r1.usedFree, true);
  assert.equal(r1.lucky.freeReady, false);
  assert.equal(r1.lucky.freeSpinInMs, LUCKY.FREE_SPIN_CD_MS);
  assert.equal(s.p.lucky.tokens, 0);

  // Immediate 2nd spin with 0 tokens & CD active MUST be rejected
  const sentBefore = h.sent.length;
  const r2 = h.lucky.handlers.luckySpin(s);
  assert.equal(r2, null);
  assert.equal(h.errors.length, 1);
  assert.equal(h.sent.length, sentBefore);
  assert.equal(s.p.lucky.totalSpins, 1);

  // At 14m 59s, still on cooldown
  h.advance(LUCKY.FREE_SPIN_CD_MS - 1000);
  assert.equal(LUCKY.freeSpinReady(s.p.lucky, h.getNow()), false);
  assert.equal(LUCKY.freeSpinInMs(s.p.lucky, h.getNow()), 1000);
  const r3 = h.lucky.handlers.luckySpin(s);
  assert.equal(r3, null);
  assert.equal(h.errors.length, 2);

  // Advance final 1s -> 15m elapsed -> free spin ready again!
  h.advance(1000);
  assert.equal(LUCKY.freeSpinReady(s.p.lucky, h.getNow()), true);
  assert.equal(LUCKY.freeSpinInMs(s.p.lucky, h.getNow()), 0);
  const r4 = h.lucky.handlers.luckySpin(s);
  assert.ok(r4);
  assert.equal(r4.usedFree, true);
  assert.equal(s.p.lucky.totalSpins, 2);
}

// =========================================================================
// 5. Pad-Buy Token Earning & MAX_TOKENS Cap
// =========================================================================
{
  const h = makeHarness();
  const s = { p: { id: 'p_pads' } };

  // Buy 19 pads: no token yet
  const b1 = h.lucky.onPadBought(s, 19);
  assert.equal(b1.added, 0);
  assert.equal(b1.tokens, 0);
  assert.equal(b1.padsProgress, 19);
  assert.equal(h.toasts.length, 0);

  // Buy 1 more pad (20 total): +1 token, toast + luckyState emitted
  const b2 = h.lucky.onPadBought(s, 1);
  assert.equal(b2.added, 1);
  assert.equal(b2.tokens, 1);
  assert.equal(b2.padsProgress, 0);
  assert.equal(h.toasts.length, 1);
  assert.equal(h.sent[h.sent.length - 1].t, 'luckyState');
  assert.equal(h.sent[h.sent.length - 1].tokens, 1);

  // Buy 45 pads at once: +2 tokens, padsProgress = 5
  const b3 = h.lucky.onPadBought(s, 45);
  assert.equal(b3.added, 2);
  assert.equal(b3.tokens, 3);
  assert.equal(b3.padsProgress, 5);
  assert.equal(h.toasts.length, 2);

  // Buy 1000 pads: tokens capped at MAX_TOKENS (25)
  const b4 = h.lucky.onPadBought(s, 1000);
  assert.equal(b4.added, 22);
  assert.equal(b4.tokens, LUCKY.MAX_TOKENS);
  assert.equal(s.p.lucky.tokens, 25);

  // Buy 40 more pads while capped: 0 added, stays at 25
  const toastsBefore = h.toasts.length;
  const b5 = h.lucky.onPadBought(s, 40);
  assert.equal(b5.added, 0);
  assert.equal(b5.tokens, LUCKY.MAX_TOKENS);
  assert.equal(h.toasts.length, toastsBefore);
}

// =========================================================================
// 6. All 12 Slice Rewards + Custom ctx.applyReward Hook
// =========================================================================
{
  // Test each slice via targeted rng values (cumulative weights: 18, 32, 44, 55, 64, 72, 78, 84, 89, 94, 97, 100)
  const midpoints = [0.09, 0.25, 0.38, 0.49, 0.59, 0.68, 0.75, 0.81, 0.865, 0.915, 0.955, 0.985];
  const h = makeHarness({ getIncome: () => 50 });
  const s = { p: { id: 'p_rewards', cash: 0, dust: 0, stars: 0, keys: { common: 0, rare: 0, legendary: 0 }, boosts: {} } };
  h.lucky.ensure(s.p);
  s.p.lucky.tokens = 25;

  // cash_small (30 * 50 = 1500)
  h.setRng(() => midpoints[0]);
  assert.equal(h.lucky.handlers.luckySpin(s).slice.id, 'cash_small');
  assert.equal(s.p.cash, 1500);

  // cash_big (90 * 50 = 4500)
  h.setRng(() => midpoints[1]);
  assert.equal(h.lucky.handlers.luckySpin(s).slice.id, 'cash_big');
  assert.equal(s.p.cash, 6000);

  // fever_full
  h.setRng(() => midpoints[2]);
  assert.equal(h.lucky.handlers.luckySpin(s).slice.id, 'fever_full');
  assert.equal(s.p.fever, 100);

  // key_common
  h.setRng(() => midpoints[3]);
  assert.equal(h.lucky.handlers.luckySpin(s).slice.id, 'key_common');
  assert.equal(s.p.keys.common, 1);

  // surge_2x
  h.setRng(() => midpoints[4]);
  assert.equal(h.lucky.handlers.luckySpin(s).slice.id, 'surge_2x');
  assert.equal(s.p.boosts.overdrive, h.getNow() + 3 * 60 * 1000);

  // dust_pack
  h.setRng(() => midpoints[5]);
  assert.equal(h.lucky.handlers.luckySpin(s).slice.id, 'dust_pack');
  assert.equal(s.p.dust, 150);

  // key_rare
  h.setRng(() => midpoints[6]);
  assert.equal(h.lucky.handlers.luckySpin(s).slice.id, 'key_rare');
  assert.equal(s.p.keys.rare, 1);

  // dust_mega (new slice #8)
  h.setRng(() => midpoints[7]);
  const rDustMega = h.lucky.handlers.luckySpin(s);
  assert.equal(rDustMega.slice.id, 'dust_mega');
  assert.deepEqual(rDustMega.slice.reward, { type: 'dust', amount: 350 });

  // surge_mega (new slice #9)
  h.setRng(() => midpoints[8]);
  const rSurgeMega = h.lucky.handlers.luckySpin(s);
  assert.equal(rSurgeMega.slice.id, 'surge_mega');
  assert.deepEqual(rSurgeMega.slice.reward, { type: 'surge', durationMs: 5 * 60 * 1000, mult: 3 });

  // stars_pack (new slice #10)
  h.setRng(() => midpoints[9]);
  const rStarsPack = h.lucky.handlers.luckySpin(s);
  assert.equal(rStarsPack.slice.id, 'stars_pack');
  assert.deepEqual(rStarsPack.slice.reward, { type: 'stars', amount: 3 });

  // key_legendary (new slice #11)
  h.setRng(() => midpoints[10]);
  const rKeyLeg = h.lucky.handlers.luckySpin(s);
  assert.equal(rKeyLeg.slice.id, 'key_legendary');
  assert.deepEqual(rKeyLeg.slice.reward, { type: 'key', key: 'legendary', count: 1 });

  // jackpot (+300*50=15000 cash, +2 rare keys, +300 dust, +5 stars)
  h.setRng(() => midpoints[11]);
  assert.equal(h.lucky.handlers.luckySpin(s).slice.id, 'jackpot');
  assert.equal(s.p.cash, 21000);
  assert.equal(s.p.keys.rare, 3);
  assert.equal(s.p.dust, 450);
  assert.equal(s.p.stars, 5);

  // Custom ctx.applyReward hook
  let customCalled = null;
  const hCustom = makeHarness({
    rng: () => midpoints[10],
    applyReward: (sess, slice) => {
      customCalled = slice.id;
      sess.p.customAwarded = true;
      return { rewardText: 'Custom Legendary Key Bonus!' };
    },
  });
  const sc = { p: { id: 'p_custom' } };
  const rc = hCustom.lucky.handlers.luckySpin(sc);
  assert.equal(customCalled, 'key_legendary');
  assert.equal(sc.p.customAwarded, true);
  assert.equal(rc.rewardText, 'Custom Legendary Key Bonus!');
}

// =========================================================================
// 7. Old-Save Compatibility & Sanitization
// =========================================================================
{
  const h = makeHarness();

  // Brand-new / legacy player with no `lucky` field
  const legacy = { id: 'p_old', cash: 500 };
  const l1 = h.lucky.ensure(legacy);
  assert.deepEqual(l1, LUCKY.newLucky());
  assert.equal(LUCKY.freeSpinReady(l1, h.getNow()), true);

  // Corrupted / out-of-range fields
  const dirty = {
    id: 'p_dirty',
    lucky: {
      tokens: 9999,
      padsProgress: 45,
      lastFreeSpinAt: -50,
      pity: 99,
      totalSpins: NaN,
      jackpots: -3,
      history: [
        null,
        { sliceId: 'nonexistent', name: 'bad' },
        { sliceId: 'cash_small', name: '💵 Quick Cash', rewardText: '+$300', at: 123, usedFree: 1 },
      ],
    },
  };
  const l2 = h.lucky.ensure(dirty);
  assert.equal(l2.tokens, LUCKY.MAX_TOKENS);
  assert.equal(l2.padsProgress, 5); // 45 % 20
  assert.equal(l2.lastFreeSpinAt, 0);
  assert.equal(l2.pity, LUCKY.PITY_JACKPOT_AT - 1);
  assert.equal(l2.totalSpins, 0);
  assert.equal(l2.jackpots, 0);
  assert.equal(l2.history.length, 1);
  assert.equal(l2.history[0].sliceId, 'cash_small');
  assert.equal(l2.history[0].usedFree, true);
}

// =========================================================================
// 8. Active-Play Session Drops (Tiers 1-6, Time Gating, Anti-Double-Claim, UTC Reset & Old-Save)
// =========================================================================
{
  assert.equal(LUCKY.SESSION_DROPS.length, 6);
  assert.equal(LUCKY.SESSION_DROPS[0].delayMs, 5 * 60 * 1000);
  assert.equal(LUCKY.SESSION_DROPS[1].delayMs, 15 * 60 * 1000);
  assert.equal(LUCKY.SESSION_DROPS[2].delayMs, 30 * 60 * 1000);
  assert.equal(LUCKY.SESSION_DROPS[3].delayMs, 60 * 60 * 1000);
  assert.equal(LUCKY.SESSION_DROPS[4].delayMs, 90 * 60 * 1000);
  assert.equal(LUCKY.SESSION_DROPS[5].delayMs, 120 * 60 * 1000);

  // Start at 2026-06-15T10:00:00Z
  const startAt = Date.UTC(2026, 5, 15, 10, 0, 0);
  const h = makeHarness({ startAt });
  const s = { p: { id: 'p_sess', dust: 0, keys: { common: 0, rare: 0, legendary: 0 } } };

  // Initial statePayload initializes session clock
  const st0 = h.lucky.handlers.luckyState(s);
  assert.equal(st0.sessionTier, 0);
  assert.equal(st0.sessionClaimable, false);
  assert.equal(st0.sessionNextMs, 5 * 60 * 1000);
  assert.equal(st0.sessionDrops.length, 6);

  // Too early (at 4m 59s) -> rejected
  h.advance(5 * 60 * 1000 - 1000);
  assert.equal(h.lucky.handlers.luckyClaimSession(s), null);
  assert.equal(h.errors.length, 1);
  assert.equal(s.p.lucky.sessionTierClaimed, 0);
  assert.equal(s.p.lucky.tokens, 0);
  assert.equal(s.p.dust, 0);

  // Tier 1 ready at 5m 00s: +1 Token, +50 Dust
  h.advance(1000);
  const st1Pre = h.lucky.statePayload(s);
  assert.equal(st1Pre.sessionClaimable, true);
  assert.equal(st1Pre.sessionNextMs, 0);

  const c1 = h.lucky.handlers.luckyClaimSession(s);
  assert.ok(c1);
  assert.equal(c1.t, 'luckyState');
  assert.equal(c1.action, 'sessionDrop');
  assert.equal(c1.claimedTier, 1);
  assert.equal(c1.sessionTier, 1);
  assert.equal(c1.sessionClaimable, false);
  assert.equal(c1.sessionNextMs, 10 * 60 * 1000);
  assert.equal(s.p.lucky.tokens, 1);
  assert.equal(s.p.dust, 50);
  assert.equal(h.toasts.length, 1);

  // Immediate double-claim attempt for Tier 1 / early Tier 2 -> rejected
  assert.equal(h.lucky.handlers.luckyClaimSession(s), null);
  assert.equal(h.errors.length, 2);
  assert.equal(s.p.lucky.sessionTierClaimed, 1);

  // Tier 2 ready at 15m total (+10m more): +2 Tokens, +100 Dust, +1 Common Key
  h.advance(10 * 60 * 1000);
  const c2 = h.lucky.handlers.luckyClaimSession(s);
  assert.ok(c2);
  assert.equal(c2.claimedTier, 2);
  assert.equal(c2.sessionTier, 2);
  assert.equal(c2.sessionClaimable, false);
  assert.equal(c2.sessionNextMs, 15 * 60 * 1000);
  assert.equal(s.p.lucky.tokens, 3);
  assert.equal(s.p.dust, 150);
  assert.equal(s.p.keys.common, 1);

  // Anti-double-claim before 30m
  h.advance(14 * 60 * 1000);
  assert.equal(h.lucky.handlers.luckyClaimSession(s), null);
  assert.equal(h.errors.length, 3);

  // Tier 3 ready at 30m total (+1m more): +3 Tokens, +250 Dust, +1 Rare Key
  h.advance(60 * 1000);
  const c3 = h.lucky.handlers.luckyClaimSession(s);
  assert.ok(c3);
  assert.equal(c3.claimedTier, 3);
  assert.equal(c3.sessionTier, 3);
  assert.equal(c3.sessionClaimable, false);
  assert.equal(c3.sessionNextMs, 30 * 60 * 1000);
  assert.equal(s.p.lucky.tokens, 6);
  assert.equal(s.p.dust, 400);
  assert.equal(s.p.keys.rare, 1);

  // Tier 4 ready at 60m total (+30m more): +4 Tokens, +400 Dust, +1 Rare Key
  h.advance(30 * 60 * 1000);
  const c4 = h.lucky.handlers.luckyClaimSession(s);
  assert.ok(c4);
  assert.equal(c4.claimedTier, 4);
  assert.equal(c4.sessionTier, 4);
  assert.equal(c4.sessionClaimable, false);
  assert.equal(c4.sessionNextMs, 30 * 60 * 1000);
  assert.equal(s.p.lucky.tokens, 10);
  assert.equal(s.p.dust, 800);
  assert.equal(s.p.keys.rare, 2);

  // Tier 5 ready at 90m total (+30m more): +5 Tokens, +600 Dust, +2 Rare Keys
  h.advance(30 * 60 * 1000);
  const c5 = h.lucky.handlers.luckyClaimSession(s);
  assert.ok(c5);
  assert.equal(c5.claimedTier, 5);
  assert.equal(c5.sessionTier, 5);
  assert.equal(c5.sessionClaimable, false);
  assert.equal(c5.sessionNextMs, 30 * 60 * 1000);
  assert.equal(s.p.lucky.tokens, 15);
  assert.equal(s.p.dust, 1400);
  assert.equal(s.p.keys.rare, 4);

  // Tier 6 ready at 120m total (+30m more): +6 Tokens, +1000 Dust, +1 Legendary Key
  h.advance(30 * 60 * 1000);
  const c6 = h.lucky.handlers.luckyClaimSession(s);
  assert.ok(c6);
  assert.equal(c6.claimedTier, 6);
  assert.equal(c6.sessionTier, 6);
  assert.equal(c6.sessionClaimable, false);
  assert.equal(c6.sessionNextMs, 0);
  assert.equal(s.p.lucky.tokens, 21);
  assert.equal(s.p.dust, 2400);
  assert.equal(s.p.keys.legendary, 1);

  // Anti-double-claim after all 6 claimed
  h.advance(60 * 60 * 1000);
  assert.equal(h.lucky.handlers.luckyClaimSession(s), null);
  assert.equal(h.errors.length, 4);
  assert.equal(s.p.lucky.tokens, 21);
  assert.equal(s.p.dust, 2400);

  // Next UTC day rollover resets sessionTier to 0 and restarts timer
  h.setNow(Date.UTC(2026, 5, 16, 0, 5, 0));
  const stNextDay = h.lucky.handlers.luckyState(s);
  assert.equal(stNextDay.sessionTier, 0);
  assert.equal(stNextDay.sessionClaimable, false);
  assert.equal(stNextDay.sessionNextMs, 5 * 60 * 1000);

  h.advance(5 * 60 * 1000);
  const cNextDay1 = h.lucky.handlers.luckyClaimSession(s);
  assert.ok(cNextDay1);
  assert.equal(cNextDay1.claimedTier, 1);
  assert.equal(s.p.lucky.tokens, 22);
  assert.equal(s.p.dust, 2450);

  // Old-save compatibility: existing p.lucky object missing session fields + corrupted session fields
  const oldSave = {
    p: {
      id: 'p_old_sess',
      dust: 0,
      lucky: {
        tokens: 2,
        padsProgress: 4,
        lastFreeSpinAt: 0,
        pity: 1,
        totalSpins: 3,
        jackpots: 0,
        history: [],
      },
    },
  };
  const lOld = h.lucky.ensure(oldSave.p);
  assert.equal(lOld.sessionStartAt, 0);
  assert.equal(lOld.sessionTierClaimed, 0);
  assert.equal(lOld.sessionDay, '');
  const stOld = h.lucky.statePayload(oldSave);
  assert.equal(stOld.sessionTier, 0);
  assert.equal(stOld.sessionClaimable, false);
  assert.equal(stOld.sessionNextMs, 5 * 60 * 1000);

  const corruptSave = {
    id: 'p_corrupt_sess',
    lucky: {
      tokens: 1,
      sessionStartAt: -999,
      sessionTierClaimed: 99,
      sessionDay: 'not-a-date',
    },
  };
  const lCorrupt = h.lucky.ensure(corruptSave);
  assert.equal(lCorrupt.sessionStartAt, 0);
  assert.equal(lCorrupt.sessionTierClaimed, 6);
  assert.equal(lCorrupt.sessionDay, '');
}

console.log('🎰 Lucky Spin Wheel & Pad Jackpot tests passed 100%!');
