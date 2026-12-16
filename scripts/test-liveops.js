'use strict';
// 🔥 Automated unit + mock-server tests for Live Ops, Market Trends & Retention (B14, B15, B34, B35, R50).
// Covers:
//   - B14/T28 30-min Hot Ores deterministic rotation & +40% sell multiplier (theme & ore family aliases)
//   - B15/T32 Optional Floor Mini-Emergencies (power_surge 45s x3, vip_rush 60s x2.5 + key chance, 6m cooldown, never punitive)
//   - B34 Daily Login Streak Protection (shield auto-save on 1-day gap, reset on 1-day gap w/o shield, reset on 2-day gap, 7-day shield earn, buy shield)
//   - B35 Asymmetric Check-In Clocks (1h / 4h / 12h claims, exact countdowns, double-claim rejection)
//   - R50 Spend-Without-Regret Lifetime Prestige Multiplier (formula, cap, retention after spending stars)
//   - Combined activeMult(p, themeId, now), old-save compatibility, corrupted-save sanitization, disabled gating.
const assert = require('assert');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const LIVEOPS = require(path.join(ROOT, 'shared', 'liveops.js'));
const makeLiveOps = require(path.join(ROOT, 'liveops-server.js'));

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
  let clock = opts.startTime !== undefined ? opts.startTime : Date.UTC(2026, 4, 10, 12, 0, 0); // 2026-05-10T12:00:00Z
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

function makePlayer(overrides = {}) {
  return {
    id: 'p_test',
    name: 'Tester',
    cash: 10000,
    stars: 0,
    streak: 0,
    lastDaily: '',
    keys: { common: 0, rare: 0, legendary: 0 },
    mine: { shards: 0 },
    ...overrides,
  };
}

console.log('=== 1. B14 / T28 Hot Ores 30-min Market Trends ===');

check('hotThemes is deterministic within a 30-min window and picks 2 distinct themes', () => {
  const base = Date.UTC(2026, 4, 10, 12, 0, 0);
  const a = LIVEOPS.hotThemes(base);
  const b = LIVEOPS.hotThemes(base + 15 * 60 * 1000);
  const c = LIVEOPS.hotThemes(base + LIVEOPS.HOT_WINDOW_MS - 1);

  assert.strictEqual(a.ids.length, 2);
  assert.notStrictEqual(a.ids[0], a.ids[1]);
  assert.deepStrictEqual(a.ids, b.ids);
  assert.deepStrictEqual(a.ids, c.ids);
  assert.strictEqual(a.mult, 1.4);
  assert.strictEqual(a.bonus, 0.4);
  assert.strictEqual(a.remainingMs, LIVEOPS.HOT_WINDOW_MS);
  assert.strictEqual(b.remainingMs, 15 * 60 * 1000);
  assert.strictEqual(c.remainingMs, 1);
});

check('hotThemes rotates across consecutive 30-min windows and covers all 6 themes over 24h', () => {
  const base = Date.UTC(2026, 4, 10, 0, 0, 0);
  const seen = new Set();
  let prevKey = '';
  for (let w = 0; w < 48; w++) {
    const h = LIVEOPS.hotThemes(base + w * LIVEOPS.HOT_WINDOW_MS);
    const key = h.ids.join(',');
    assert.notStrictEqual(key, prevKey, `consecutive window ${w} repeated pair ${key}`);
    prevKey = key;
    seen.add(h.ids[0]);
    seen.add(h.ids[1]);
  }
  assert.strictEqual(seen.size, LIVEOPS.THEME_IDS.length);
});

check('hotMult returns 1.4 for hot theme IDs & ore-family aliases, 1.0 otherwise', () => {
  const t = Date.UTC(2026, 4, 10, 12, 5, 0);
  const h = LIVEOPS.hotThemes(t);
  const hotId = h.ids[0];
  const hotFamily = h.oreFamilies[0];
  const coldId = LIVEOPS.THEME_IDS.find((id) => !h.ids.includes(id));

  assert.strictEqual(LIVEOPS.hotMult(hotId, t), 1.4);
  assert.strictEqual(LIVEOPS.hotMult(hotId.toUpperCase(), t), 1.4);
  assert.strictEqual(LIVEOPS.hotMult(hotFamily, t), 1.4);
  assert.strictEqual(LIVEOPS.hotMult(coldId, t), 1);
  assert.strictEqual(LIVEOPS.hotMult('unknown_ore', t), 1);
  assert.strictEqual(LIVEOPS.hotMult(null, t), 1);
});

console.log('=== 2. B15 / T32 Optional Floor Mini-Emergencies ===');

check('Power Surge grants 45s x3 output, enforces 6-min cooldown, and is never punitive when ignored', () => {
  const mock = makeMockCtx();
  const srv = makeLiveOps(mock.ctx);
  const s = { p: makePlayer() };
  srv.ensure(s.p);

  // Never triggered -> neutral x1 (never punitive)
  assert.strictEqual(LIVEOPS.surgeMult(s.p.liveOps, mock.now()), 1);
  assert.strictEqual(LIVEOPS.surgeStatus(s.p.liveOps, mock.now()).canTrigger, true);

  // Trigger power_surge
  srv.handlers.liveOpsTriggerSurge(s, { kind: 'power_surge' });
  assert.strictEqual(mock.errs.length, 0);
  assert.strictEqual(LIVEOPS.surgeMult(s.p.liveOps, mock.now()), 3.0);
  assert.strictEqual(mock.lastSent().action, 'triggerSurge');
  assert.strictEqual(mock.lastSent().surge.remainingMs, 45000);

  // Reject re-trigger while active
  mock.advance(20000);
  assert.strictEqual(LIVEOPS.surgeMult(s.p.liveOps, mock.now()), 3.0);
  srv.handlers.liveOpsTriggerSurge(s, { kind: 'vip_rush' });
  assert.strictEqual(mock.errs.length, 1);

  // At 45s buff ends -> returns to x1, still on 6-min cooldown
  mock.advance(25000);
  assert.strictEqual(LIVEOPS.surgeMult(s.p.liveOps, mock.now()), 1);
  srv.handlers.liveOpsTriggerSurge(s, { kind: 'vip_rush' });
  assert.strictEqual(mock.errs.length, 2);

  // Advance to 6-min cooldown boundary -> vip_rush succeeds!
  mock.advance(LIVEOPS.SURGE_COOLDOWN_MS - 45000);
  assert.strictEqual(LIVEOPS.surgeStatus(s.p.liveOps, mock.now()).canTrigger, true);
  srv.handlers.liveOpsTriggerSurge(s, { kind: 'vip_rush' });
  assert.strictEqual(mock.errs.length, 2);
  assert.strictEqual(LIVEOPS.surgeMult(s.p.liveOps, mock.now()), 2.5);
  assert.strictEqual(LIVEOPS.surgeStatus(s.p.liveOps, mock.now()).remainingMs, 60000);
  assert.strictEqual(LIVEOPS.surgeStatus(s.p.liveOps, mock.now()).crateKeyChance, 0.15);
});

check('VIP Rush awards bonus crate key when rng rolls under crateKeyChance', () => {
  const mock = makeMockCtx({ rng: () => 0.05 }); // < 0.15
  const srv = makeLiveOps(mock.ctx);
  const s = { p: makePlayer() };

  srv.handlers.liveOpsTriggerSurge(s, { kind: 'vip_rush' });
  assert.strictEqual(mock.errs.length, 0);
  assert.strictEqual(mock.lastSent().bonusKey, 'common');
  assert.strictEqual(s.p.keys.common, 1);
});

check('Unknown surge kind is rejected cleanly', () => {
  const mock = makeMockCtx();
  const srv = makeLiveOps(mock.ctx);
  const s = { p: makePlayer() };
  srv.handlers.liveOpsTriggerSurge(s, { kind: 'meteor_crash' });
  assert.strictEqual(mock.errs.length, 1);
});

console.log('=== 3. B34 Daily Login Streak Protection ===');

check('Daily login advances streak, ignores same-day relogin, and earns shield on day 7', () => {
  let lo = LIVEOPS.newLiveOps(0);

  let r = LIVEOPS.applyDailyLogin(lo, '2026-05-01');
  assert.strictEqual(r.changed, true);
  assert.strictEqual(r.status, 'first_login');
  assert.strictEqual(r.streak, 1);
  lo = r.liveOps;

  // Same-day login -> no change
  const same = LIVEOPS.applyDailyLogin(lo, '2026-05-01');
  assert.strictEqual(same.changed, false);
  assert.strictEqual(same.status, 'same_day');
  assert.strictEqual(same.streak, 1);
  assert.strictEqual(same.reward, null);

  // Days 2..7 consecutive
  for (let d = 2; d <= 7; d++) {
    r = LIVEOPS.applyDailyLogin(lo, `2026-05-0${d}`);
    assert.strictEqual(r.changed, true);
    assert.strictEqual(r.status, 'continued');
    assert.strictEqual(r.streak, d);
    lo = r.liveOps;
  }
  assert.strictEqual(r.shieldEarned, true);
  assert.strictEqual(lo.shields, 1);
});

check('Streak Shield auto-saves on 1-day missed gap; missing 1 day without shield resets; missing 2+ days resets without wasting shield', () => {
  // Case A: 1-day gap WITH shield -> auto-consumes 1 shield, preserves & increments streak
  let lo = LIVEOPS.newLiveOps(0);
  lo.streak = 5;
  lo.lastDay = '2026-05-10';
  lo.shields = 2;

  const saved = LIVEOPS.applyDailyLogin(lo, '2026-05-12'); // missed May 11 (gap = 2)
  assert.strictEqual(saved.changed, true);
  assert.strictEqual(saved.status, 'shield_saved');
  assert.strictEqual(saved.shieldUsed, true);
  assert.strictEqual(saved.streak, 6);
  assert.strictEqual(saved.shields, 1);

  // Case B: 1-day gap WITHOUT shield -> resets to 1
  const noShield = LIVEOPS.newLiveOps(0);
  noShield.streak = 5;
  noShield.lastDay = '2026-05-10';
  noShield.shields = 0;

  const reset1 = LIVEOPS.applyDailyLogin(noShield, '2026-05-12');
  assert.strictEqual(reset1.status, 'reset');
  assert.strictEqual(reset1.shieldUsed, false);
  assert.strictEqual(reset1.streak, 1);

  // Case C: 2-day missed gap (gap = 3) -> resets to 1 and does NOT waste shields
  const bigGap = LIVEOPS.newLiveOps(0);
  bigGap.streak = 10;
  bigGap.lastDay = '2026-05-10';
  bigGap.shields = 2;

  const reset2 = LIVEOPS.applyDailyLogin(bigGap, '2026-05-13'); // missed May 11 & 12
  assert.strictEqual(reset2.status, 'reset');
  assert.strictEqual(reset2.shieldUsed, false);
  assert.strictEqual(reset2.streak, 1);
  assert.strictEqual(reset2.shields, 2);
});

check('liveOpsBuyShield validates cash, caps at 3, and onLogin integrates auto-save + rewards', () => {
  const mock = makeMockCtx({ startTime: Date.UTC(2026, 4, 10, 12, 0, 0) });
  const srv = makeLiveOps(mock.ctx);
  const s = { p: makePlayer({ cash: 8000 }) };

  // Day 1 login
  const d1 = srv.onLogin(s.p, s);
  assert.strictEqual(d1.streak, 1);
  assert.strictEqual(s.p.cash, 8000 + d1.reward.cash);

  // Buy 3 shields (max)
  s.p.cash = 10000;
  srv.handlers.liveOpsBuyShield(s);
  srv.handlers.liveOpsBuyShield(s);
  srv.handlers.liveOpsBuyShield(s);
  assert.strictEqual(s.p.liveOps.shields, 3);
  assert.strictEqual(s.p.cash, 10000 - 3 * LIVEOPS.SHIELD_COST_CASH);

  // 4th shield rejected (cap = 3)
  srv.handlers.liveOpsBuyShield(s);
  assert.strictEqual(mock.errs.length, 1);

  // Skip 1 day (May 10 -> May 12): onLogin consumes 1 shield automatically
  mock.setTime(Date.UTC(2026, 4, 12, 12, 0, 0));
  const d2 = srv.onLogin(s.p, s);
  assert.strictEqual(d2.status, 'shield_saved');
  assert.strictEqual(d2.shieldUsed, true);
  assert.strictEqual(s.p.liveOps.streak, 2);
  assert.strictEqual(s.p.liveOps.shields, 2);

  // Insufficient cash rejection
  s.p.cash = 100;
  srv.handlers.liveOpsBuyShield(s);
  assert.strictEqual(mock.errs.length, 2);
});

console.log('=== 4. B35 Asymmetric Check-In Clocks (1h / 4h / 12h) ===');

check('1h, 4h, 12h clocks claim rewards, reject double-claim, and refresh on staggered schedules', () => {
  const mock = makeMockCtx({ startTime: Date.UTC(2026, 4, 10, 8, 0, 0) });
  const srv = makeLiveOps(mock.ctx);
  const s = { p: makePlayer({ cash: 0 }) };
  srv.ensure(s.p);

  // Initially all 3 ready
  let st = LIVEOPS.clockStatus(s.p.liveOps, mock.now());
  assert.strictEqual(st.readyCount, 3);
  assert.deepStrictEqual(st.readyIds, ['1h', '4h', '12h']);

  // Claim all 3
  srv.handlers.liveOpsClaimClock(s, { id: '1h' });
  srv.handlers.liveOpsClaimClock(s, { id: '4h' });
  srv.handlers.liveOpsClaimClock(s, { id: '12h' });
  assert.strictEqual(mock.errs.length, 0);
  assert.strictEqual(s.p.cash, 500 + 2500 + 10000);
  assert.strictEqual(s.p.mine.shards, 15 + 75 + 250);
  assert.strictEqual(s.p.keys.common, 2);
  assert.strictEqual(s.p.keys.rare, 1);

  // Double-claim rejected immediately
  const cashBefore = s.p.cash;
  srv.handlers.liveOpsClaimClock(s, { id: '1h' });
  srv.handlers.liveOpsClaimClock(s, { id: '4h' });
  srv.handlers.liveOpsClaimClock(s, { id: '12h' });
  assert.strictEqual(mock.errs.length, 3);
  assert.strictEqual(s.p.cash, cashBefore);

  // After 1h: only 1h is ready
  mock.advance(60 * 60 * 1000);
  st = LIVEOPS.clockStatus(s.p.liveOps, mock.now());
  assert.deepStrictEqual(st.readyIds, ['1h']);
  assert.strictEqual(st.byId['4h'].remainingMs, 3 * 60 * 60 * 1000);
  assert.strictEqual(st.byId['12h'].remainingMs, 11 * 60 * 60 * 1000);

  // Claim 1h again succeeds
  srv.handlers.liveOpsClaimClock(s, { id: '1h' });
  assert.strictEqual(mock.errs.length, 3);
  assert.strictEqual(s.p.liveOps.clocks['1h'].claims, 2);

  // After 3 more hours (total 4h): 1h and 4h ready, 12h still 8h away
  mock.advance(3 * 60 * 60 * 1000);
  st = LIVEOPS.clockStatus(s.p.liveOps, mock.now());
  assert.deepStrictEqual(st.readyIds, ['1h', '4h']);
  assert.strictEqual(st.byId['12h'].remainingMs, 8 * 60 * 60 * 1000);

  // After 8 more hours (total 12h): 12h ready
  mock.advance(8 * 60 * 60 * 1000);
  st = LIVEOPS.clockStatus(s.p.liveOps, mock.now());
  assert.strictEqual(st.byId['12h'].ready, true);

  // Invalid clock ID rejected
  srv.handlers.liveOpsClaimClock(s, { id: '24h' });
  assert.strictEqual(mock.errs.length, 4);
});

console.log('=== 5. R50 Spend-Without-Regret Lifetime Prestige Multiplier ===');

check('lifetimePrestigeMult matches 1 + min(2.5, lifetimeStars * 0.02) and never drops when stars are spent', () => {
  assert.strictEqual(LIVEOPS.lifetimePrestigeMult(0), 1);
  assert.strictEqual(LIVEOPS.lifetimePrestigeMult(-5), 1);
  assert.strictEqual(LIVEOPS.lifetimePrestigeMult(10), 1.2);
  assert.strictEqual(LIVEOPS.lifetimePrestigeMult(40), 1.8);
  assert.strictEqual(LIVEOPS.lifetimePrestigeMult(50), 2.0);
  assert.strictEqual(LIVEOPS.lifetimePrestigeMult(125), 3.5);
  assert.strictEqual(LIVEOPS.lifetimePrestigeMult(999), 3.5);

  const mock = makeMockCtx();
  const srv = makeLiveOps(mock.ctx);
  const p = makePlayer({ stars: 40 });
  srv.onLogin(p);
  assert.strictEqual(p.liveOps.lifetimeStars, 40);

  // Player spends ALL 40 stars in the prestige shop!
  p.stars = 0;
  mock.advance(LIVEOPS.DAY_MS);
  srv.onLogin(p);
  assert.strictEqual(p.liveOps.lifetimeStars, 40, 'lifetimeStars must not decrease after spending stars');
  assert.strictEqual(LIVEOPS.lifetimePrestigeMult(p.liveOps.lifetimeStars), 1.8);

  // Earning 10 more stars increases lifetimeStars to 50 even if current balance is only 10
  p.stars = 10;
  srv.recordStarsEarned(p, 10);
  assert.strictEqual(p.liveOps.lifetimeStars, 50);
  assert.strictEqual(LIVEOPS.lifetimePrestigeMult(p.liveOps.lifetimeStars), 2.0);
});

console.log('=== 6. Combined activeMult & Old-Save Compatibility ===');

check('activeMult combines Hot Ores x Active Surge x Lifetime Prestige accurately', () => {
  const mock = makeMockCtx({ startTime: Date.UTC(2026, 4, 10, 12, 0, 0) });
  const srv = makeLiveOps(mock.ctx);
  const s = { p: makePlayer({ stars: 40 }) }; // lifetime prestige = 1.8
  srv.onLogin(s.p);

  const hot = LIVEOPS.hotThemes(mock.now());
  const hotId = hot.ids[0];
  const coldId = LIVEOPS.THEME_IDS.find((id) => !hot.ids.includes(id));

  // No surge active: hot = 1.4 * 1.8 = 2.52, cold = 1.0 * 1.8 = 1.8
  assert.strictEqual(srv.activeMult(s.p, hotId, mock.now()), 2.52);
  assert.strictEqual(srv.activeMult(s.p, coldId, mock.now()), 1.8);

  // Trigger Power Surge (x3.0): hot = 1.4 * 3.0 * 1.8 = 7.56, cold = 1.0 * 3.0 * 1.8 = 5.4
  srv.handlers.liveOpsTriggerSurge(s, { kind: 'power_surge' });
  assert.strictEqual(srv.activeMult(s.p, hotId, mock.now()), 7.56);
  assert.strictEqual(srv.activeMult(s.p, coldId, mock.now()), 5.4);

  // After 45s surge expires: back to 2.52 / 1.8
  mock.advance(45000);
  assert.strictEqual(srv.activeMult(s.p, hotId, mock.now()), 2.52);
  assert.strictEqual(srv.activeMult(s.p, coldId, mock.now()), 1.8);
});

check('Old-save compatibility: migrates legacy fields and sanitizes corrupted saves cleanly', () => {
  const mock = makeMockCtx();
  const srv = makeLiveOps(mock.ctx);

  // Legacy save without p.liveOps
  const legacy = { id: 'old_1', cash: 500, stars: 25, streak: 6, lastDaily: '2026-05-09' };
  srv.ensure(legacy);
  assert(legacy.liveOps, 'liveOps initialized');
  assert.strictEqual(legacy.liveOps.streak, 6);
  assert.strictEqual(legacy.liveOps.lastDay, '2026-05-09');
  assert.strictEqual(legacy.liveOps.lifetimeStars, 25);
  assert.strictEqual(legacy.liveOps.shields, 0);
  assert.strictEqual(LIVEOPS.clockStatus(legacy.liveOps, mock.now()).readyCount, 3);

  // Corrupted save
  const broken = {
    id: 'bad_1',
    stars: 10,
    liveOps: {
      streak: -99,
      lastDay: 'not-a-date',
      shields: 999,
      lifetimeStars: -50,
      surge: { kind: 'bogus', endsAt: NaN },
      clocks: { '1h': { lastClaimAt: -10, claims: 'nope' } },
    },
  };
  srv.ensure(broken);
  assert.strictEqual(broken.liveOps.streak, 0);
  assert.strictEqual(broken.liveOps.lastDay, '');
  assert.strictEqual(broken.liveOps.shields, LIVEOPS.MAX_SHIELDS);
  assert.strictEqual(broken.liveOps.lifetimeStars, 10);
  assert.strictEqual(broken.liveOps.surge.kind, null);
  assert.strictEqual(broken.liveOps.clocks['1h'].lastClaimAt, 0);
  assert.strictEqual(broken.liveOps.clocks['4h'].lastClaimAt, 0);
  assert.strictEqual(broken.liveOps.clocks['12h'].lastClaimAt, 0);
});

check('liveOpsState returns complete payload and disabled server gates handlers', () => {
  const mock = makeMockCtx();
  const srv = makeLiveOps(mock.ctx);
  const s = { p: makePlayer({ stars: 20 }) };
  srv.handlers.liveOpsState(s);
  const msg = mock.lastSent();
  assert.strictEqual(msg.t, 'liveOps');
  assert.strictEqual(msg.enabled, true);
  assert.strictEqual(msg.lifetimeStars, 20);
  assert.strictEqual(msg.prestigeMult, 1.4);
  assert.strictEqual(Object.keys(msg.mults).length, LIVEOPS.THEME_IDS.length);

  const offMock = makeMockCtx({ enabled: false });
  const offSrv = makeLiveOps(offMock.ctx);
  offSrv.handlers.liveOpsState(s);
  assert.strictEqual(offMock.errs.length, 1);
  assert.strictEqual(offSrv.activeMult(s.p, 'foundry', offMock.now()), 1);
});

console.log(`\nLive Ops tests finished: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
