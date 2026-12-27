'use strict';
// 🔥 Automated unit + mock-server tests for Pad Streak & Hyper-Fever Combo Engine.
// Covers: constants & charge weights, combo escalation, 12 s expiry reset, MAX_COMBO cap,
// Hyper-Fever auto-trigger at 100 charge, 30 s active multiplier (up to x4.5), expiry,
// manual feverTrigger, feverState, feverOrbClaim 20 s rate-limit + orb cash hook,
// and old-save / corrupted-save compatibility.
const assert = require('assert');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const FEVER = require(path.join(ROOT, 'shared', 'fever.js'));
const makeFever = require(path.join(ROOT, 'fever-server.js'));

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
  let clock = opts.startTime || 1_700_000_000_000;
  const sent = [];
  const errs = [];
  const toasts = [];
  let orbCashCalls = 0;
  const ctx = {
    now: () => clock,
    send: (_s, msg) => sent.push(msg),
    err: (_s, text) => errs.push(text),
    toast: (_s, text, kind) => toasts.push({ text, kind }),
    grantOrbCash: (s) => {
      orbCashCalls++;
      const bonus = opts.orbCashAmount !== undefined ? opts.orbCashAmount : 500;
      if (s && s.p) s.p.cash = (s.p.cash || 0) + bonus;
      return bonus;
    },
  };
  return {
    ctx,
    sent,
    errs,
    toasts,
    getOrbCashCalls: () => orbCashCalls,
    now: () => clock,
    advance: (ms) => { clock += ms; },
    lastSent: () => sent[sent.length - 1],
    lastErr: () => errs[errs.length - 1],
    clear: () => { sent.length = 0; errs.length = 0; toasts.length = 0; },
  };
}

console.log('=== 1. shared/fever.js pure data & math tests ===');

check('Constants and charge weights match specification', () => {
  assert.strictEqual(FEVER.COMBO_WINDOW_MS, 12000);
  assert.strictEqual(FEVER.MAX_COMBO, 50);
  assert.strictEqual(FEVER.FEVER_CHARGE_MAX, 100);
  assert.strictEqual(FEVER.FEVER_DURATION_MS, 30000);
  assert.strictEqual(FEVER.FEVER_MULT, 3.0);
  assert.deepStrictEqual(FEVER.CHARGE_WEIGHTS, {
    padBuy: 3,
    orbCollect: 20,
    robotBuy: 25,
    vipGreet: 30,
    floorUnlock: 50,
    bossKill: 35,
  });
});

check('comboMult scales 1.0 -> 1.5 cleanly and clamps extremes', () => {
  assert.strictEqual(FEVER.comboMult(0), 1);
  assert.strictEqual(FEVER.comboMult(1), 1.01);
  assert.strictEqual(FEVER.comboMult(10), 1.1);
  assert.strictEqual(FEVER.comboMult(25), 1.25);
  assert.strictEqual(FEVER.comboMult(50), 1.5);
  assert.strictEqual(FEVER.comboMult(999), 1.5);
  assert.strictEqual(FEVER.comboMult(-5), 1);
  assert.strictEqual(FEVER.comboMult(NaN), 1);
});

check('isFeverActive & activeMult stack up to x4.5 peak and drop cleanly on expiry', () => {
  const t0 = 1_700_000_000_000;
  const f = FEVER.newFever();
  assert.strictEqual(FEVER.isFeverActive(f, t0), false);
  assert.strictEqual(FEVER.activeMult(f, t0), 1);

  f.combo = 50;
  f.lastActionAt = t0;
  assert.strictEqual(FEVER.activeMult(f, t0 + 1000), 1.5);

  f.feverEndsAt = t0 + FEVER.FEVER_DURATION_MS;
  assert.strictEqual(FEVER.isFeverActive(f, t0 + 1000), true);
  assert.strictEqual(FEVER.activeMult(f, t0 + 1000), 4.5);

  // Combo expires after 12 s, Fever still active -> x3.0
  assert.strictEqual(FEVER.activeMult(f, t0 + 12001), 3.0);

  // Fever expires at t0 + 30000 -> x1.0
  assert.strictEqual(FEVER.isFeverActive(f, t0 + 30000), false);
  assert.strictEqual(FEVER.activeMult(f, t0 + 30000), 1);
});

check('stateView returns complete UI snapshot', () => {
  const t0 = 1_700_000_000_000;
  const f = FEVER.newFever();
  f.combo = 10;
  f.bestCombo = 15;
  f.lastActionAt = t0 - 2000;
  f.charge = 42;
  f.feverEndsAt = t0 + 20000;
  f.totalFevers = 2;

  const v = FEVER.stateView(f, t0);
  assert.strictEqual(v.combo, 10);
  assert.strictEqual(v.bestCombo, 15);
  assert.strictEqual(v.comboMult, 1.1);
  assert.strictEqual(v.comboLeftMs, 10000);
  assert.strictEqual(v.charge, 42);
  assert.strictEqual(v.chargePct, 42);
  assert.strictEqual(v.feverActive, true);
  assert.strictEqual(v.feverLeftMs, 20000);
  assert.strictEqual(v.feverMult, 3.0);
  assert.strictEqual(v.activeMult, 3.3);
  assert.strictEqual(v.totalFevers, 2);
});

console.log('=== 2. fever-server.js combo, auto-trigger & multiplier tests ===');

check('Combo escalates within 12 s window and sends combo sfx', () => {
  const m = makeMockCtx();
  const fever = makeFever(m.ctx);
  const s = { p: { cash: 0 } };

  fever.recordAction(s, 'padBuy');
  assert.strictEqual(s.p.fever.combo, 1);
  assert.strictEqual(s.p.fever.charge, 3);
  assert.strictEqual(m.lastSent().t, 'feverState');
  assert.strictEqual(m.lastSent().combo, 1);
  assert.strictEqual(m.lastSent().sfx, 'combo');
  assert.strictEqual(m.lastSent().triggered, false);

  // Advance exactly 12,000 ms (boundary still alive)
  m.advance(12000);
  fever.recordAction(s, 'padBuy');
  assert.strictEqual(s.p.fever.combo, 2);
  assert.strictEqual(s.p.fever.charge, 6);
  assert.strictEqual(fever.multFor(s.p), 1.02);
});

check('Combo resets to 1 after >12 s inactivity', () => {
  const m = makeMockCtx();
  const fever = makeFever(m.ctx);
  const s = { p: {} };

  fever.recordAction(s, 'padBuy');
  m.advance(3000);
  fever.recordAction(s, 'padBuy');
  m.advance(3000);
  fever.recordAction(s, 'padBuy');
  assert.strictEqual(s.p.fever.combo, 3);
  assert.strictEqual(s.p.fever.bestCombo, 3);

  // Expire past 12 s
  m.advance(12001);
  assert.strictEqual(fever.multFor(s.p), 1);

  fever.recordAction(s, 'padBuy');
  assert.strictEqual(s.p.fever.combo, 1);
  assert.strictEqual(s.p.fever.bestCombo, 3);
});

check('Combo caps at MAX_COMBO (50) and reaches x1.5 streak mult', () => {
  const m = makeMockCtx();
  const fever = makeFever(m.ctx);
  const s = { p: {} };

  // Use unknown kind so we test combo cap without triggering fever
  fever.recordAction(s, 'comboTick', 48);
  assert.strictEqual(s.p.fever.combo, 48);
  m.advance(1000);
  fever.recordAction(s, 'comboTick', 10);
  assert.strictEqual(s.p.fever.combo, 50);
  assert.strictEqual(s.p.fever.bestCombo, 50);
  assert.strictEqual(fever.multFor(s.p), 1.5);
});

check('Hyper-Fever auto-triggers at 100 charge, lasts 30 s, stacks to x4.5, then expires', () => {
  const m = makeMockCtx();
  const fever = makeFever(m.ctx);
  const s = { p: {} };

  // Build combo to 49 first
  fever.recordAction(s, 'comboTick', 49);
  m.advance(500);
  // floorUnlock = +50 charge (combo -> 50)
  fever.recordAction(s, 'floorUnlock');
  assert.strictEqual(s.p.fever.charge, 50);
  assert.strictEqual(s.p.fever.totalFevers, 0);
  assert.strictEqual(m.toasts.length, 0);

  m.advance(500);
  // Second floorUnlock -> 100 charge -> auto-trigger Hyper-Fever!
  fever.recordAction(s, 'floorUnlock');
  assert.strictEqual(s.p.fever.charge, 0);
  assert.strictEqual(s.p.fever.totalFevers, 1);
  assert.strictEqual(s.p.fever.feverEndsAt, m.now() + 30000);
  assert.strictEqual(m.toasts.length, 1);
  assert.strictEqual(m.lastSent().t, 'feverState');
  assert.strictEqual(m.lastSent().triggered, true);
  assert.strictEqual(m.lastSent().sfx, 'feverStart');
  assert.strictEqual(m.lastSent().feverActive, true);
  assert.strictEqual(m.lastSent().activeMult, 4.5);
  assert.strictEqual(fever.multFor(s.p), 4.5);

  // Keep streak alive near end of 30 s fever
  m.advance(10000);
  fever.recordAction(s, 'comboTick', 1);
  m.advance(10000);
  fever.recordAction(s, 'comboTick', 1);
  // Now at t+20000 (10 s left in fever, combo still 50)
  assert.strictEqual(fever.multFor(s.p), 4.5);

  // Advance 10000 ms -> exact expiry of 30 s fever (combo still alive within 12 s)
  m.advance(10000);
  assert.strictEqual(FEVER.isFeverActive(s.p.fever, m.now()), false);
  assert.strictEqual(fever.multFor(s.p), 1.5);

  // Advance another 12001 ms -> combo also expired -> x1.0
  m.advance(12001);
  assert.strictEqual(fever.multFor(s.p), 1);
});

console.log('=== 3. Handlers: feverState, feverTrigger, feverOrbClaim ===');

check('feverState handler returns live snapshot', () => {
  const m = makeMockCtx();
  const fever = makeFever(m.ctx);
  const s = { p: {} };

  fever.recordAction(s, 'vipGreet'); // +30 charge, combo 1
  m.clear();
  m.advance(2000);
  fever.handlers.feverState(s);

  assert.strictEqual(m.sent.length, 1);
  const msg = m.lastSent();
  assert.strictEqual(msg.t, 'feverState');
  assert.strictEqual(msg.combo, 1);
  assert.strictEqual(msg.charge, 30);
  assert.strictEqual(msg.comboLeftMs, 10000);
});

check('feverTrigger validates charge & active state, triggers manually when banked', () => {
  const m = makeMockCtx();
  const fever = makeFever(m.ctx);
  const s = { p: {} };

  // Rejects when charge < 100
  fever.handlers.feverTrigger(s);
  assert.strictEqual(m.errs.length, 1);

  // Trigger Fever via actions, then bank 100 charge while Fever is active
  fever.recordAction(s, 'floorUnlock', 2); // auto-triggers Fever #1
  assert.strictEqual(s.p.fever.totalFevers, 1);

  // Cannot manually trigger while already active
  m.clear();
  fever.recordAction(s, 'floorUnlock', 2); // no charging while Fever burns, or it would never end
  assert.strictEqual(s.p.fever.charge, 0);
  assert.strictEqual(s.p.fever.totalFevers, 1);
  fever.handlers.feverTrigger(s);
  assert.strictEqual(m.errs.length, 1);

  // Once Fever #1 expires, manual trigger activates Fever #2
  m.advance(30000);
  m.clear();
  s.p.fever.charge = 100;
  fever.handlers.feverTrigger(s);
  assert.strictEqual(m.errs.length, 0);
  assert.strictEqual(s.p.fever.totalFevers, 2);
  assert.strictEqual(s.p.fever.charge, 0);
  assert.strictEqual(m.lastSent().triggered, true);
  assert.strictEqual(m.lastSent().sfx, 'feverStart');
  assert.strictEqual(m.toasts.length, 1);
});

check('feverOrbClaim awards +20 charge, calls grantOrbCash, and enforces 20 s rate-limit', () => {
  const m = makeMockCtx({ orbCashAmount: 750 });
  const fever = makeFever(m.ctx);
  const s = { p: { cash: 100 } };

  fever.handlers.feverOrbClaim(s);
  assert.strictEqual(m.errs.length, 0);
  assert.strictEqual(s.p.fever.charge, 20);
  assert.strictEqual(s.p.fever.combo, 1);
  assert.strictEqual(s.p.cash, 850);
  assert.strictEqual(m.getOrbCashCalls(), 1);
  assert.strictEqual(m.lastSent().orbClaimed, true);
  assert.strictEqual(m.lastSent().orbCash, 750);

  // Blocked at +19,999 ms
  m.advance(19999);
  m.clear();
  fever.handlers.feverOrbClaim(s);
  assert.strictEqual(m.errs.length, 1);
  assert.strictEqual(s.p.fever.charge, 20);
  assert.strictEqual(m.getOrbCashCalls(), 1);

  // Allowed at +20,000 ms
  m.advance(1);
  m.clear();
  fever.handlers.feverOrbClaim(s);
  assert.strictEqual(m.errs.length, 0);
  assert.strictEqual(s.p.fever.charge, 40);
  assert.strictEqual(s.p.cash, 1600);
  assert.strictEqual(m.getOrbCashCalls(), 2);
});

console.log('=== 4. Old-save & corrupted-save compatibility ===');

check('ensure initializes missing p.fever on legacy saves and sanitizes corrupted fields', () => {
  const m = makeMockCtx();
  const fever = makeFever(m.ctx);

  const legacyPlayer = { name: 'OldTycoon', cash: 9999 };
  const f1 = fever.ensure(legacyPlayer);
  assert.deepStrictEqual(f1, FEVER.newFever());
  assert.strictEqual(fever.multFor(legacyPlayer), 1);

  const corruptPlayer = {
    fever: {
      combo: 999,
      bestCombo: -50,
      lastActionAt: 'bad',
      charge: 500,
      feverEndsAt: NaN,
      totalFevers: -3,
      lastOrbAt: Infinity,
    },
  };
  const f2 = fever.ensure(corruptPlayer);
  assert.strictEqual(f2.combo, FEVER.MAX_COMBO);
  assert.strictEqual(f2.bestCombo, FEVER.MAX_COMBO);
  assert.strictEqual(f2.lastActionAt, 0);
  assert.strictEqual(f2.charge, FEVER.FEVER_CHARGE_MAX);
  assert.strictEqual(f2.feverEndsAt, 0);
  assert.strictEqual(f2.totalFevers, 0);
  assert.strictEqual(f2.lastOrbAt, 0);
});

console.log(`\nFever tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
