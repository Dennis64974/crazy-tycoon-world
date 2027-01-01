'use strict';
// ☄️ Automated unit + mock-server tests for:
//   Server-Wide Rotating Live Hype Events & Collective Server Goals
//   (shared/world-events.js, world-events-server.js)
const assert = require('assert');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const WORLD_EVENTS = require(path.join(ROOT, 'shared', 'world-events.js'));
const makeWorldEvents = require(path.join(ROOT, 'world-events-server.js'));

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
  let clock = opts.startTime !== undefined ? opts.startTime : 0;
  const sent = [];
  const errs = [];
  const toasts = [];
  const broadcasts = [];
  const sysChats = [];
  const ctx = {
    enabled: opts.enabled,
    goal: opts.goal,
    now: () => clock,
    send: (s, msg) => sent.push({ pid: s && s.p ? s.p.id : null, msg }),
    err: (s, text) => errs.push({ pid: s && s.p ? s.p.id : null, text }),
    toast: (s, text, kind) => toasts.push({ pid: s && s.p ? s.p.id : null, text, kind }),
    broadcast: (msg) => broadcasts.push(msg),
    sysChat: (text, kind) => sysChats.push({ text, kind }),
    getIncomeRate: opts.getIncomeRate || (() => 100),
  };
  return {
    ctx,
    sent,
    errs,
    toasts,
    broadcasts,
    sysChats,
    now: () => clock,
    setTime: (t) => { clock = t; },
    advance: (ms) => { clock += ms; },
    lastSent: () => sent.length ? sent[sent.length - 1].msg : null,
    lastErr: () => errs.length ? errs[errs.length - 1].text : null,
    clear: () => {
      sent.length = 0;
      errs.length = 0;
      toasts.length = 0;
      broadcasts.length = 0;
      sysChats.length = 0;
    },
  };
}

function makeSession(id, name) {
  return {
    p: {
      id,
      name: name || id,
      cash: 0,
      dust: 0,
      keys: { common: 0, rare: 0, legendary: 0 },
    },
  };
}

console.log('☄️ Testing shared/world-events.js & world-events-server.js...');

// ---- 1. Deterministic 20-min cycle & 8-min active window ----
check('constants match 20-min cycle / 8-min active / 12-min countdown / 12s CD / 100 goal', () => {
  assert.strictEqual(WORLD_EVENTS.CYCLE_MS, 20 * 60 * 1000);
  assert.strictEqual(WORLD_EVENTS.EVENT_DURATION_MS, 8 * 60 * 1000);
  assert.strictEqual(WORLD_EVENTS.COOLDOWN_DURATION_MS, 12 * 60 * 1000);
  assert.strictEqual(WORLD_EVENTS.COLLECT_COOLDOWN_MS, 12 * 1000);
  assert.strictEqual(WORLD_EVENTS.COLLECT_POINTS, 5);
  assert.strictEqual(WORLD_EVENTS.COMMUNITY_GOAL, 100);
  assert.strictEqual(WORLD_EVENTS.LIST.length, 8);
});

check('deterministic 20-min cycle & 8-min active window boundaries', () => {
  const C = WORLD_EVENTS.CYCLE_MS;
  const D = WORLD_EVENTS.EVENT_DURATION_MS;

  // Cycle 0 start (t = 0): active meteor_shower
  const w0 = WORLD_EVENTS.currentWindow(0);
  assert.strictEqual(w0.active, true);
  assert.strictEqual(w0.event.id, 'meteor_shower');
  assert.strictEqual(w0.nextEvent.id, 'prismatic_rush');
  assert.strictEqual(w0.endsInMs, D);
  assert.strictEqual(w0.nextInMs, C);

  // Just before active ends (t = 8m - 1ms)
  const wAlmostEnd = WORLD_EVENTS.currentWindow(D - 1);
  assert.strictEqual(wAlmostEnd.active, true);
  assert.strictEqual(wAlmostEnd.event.id, 'meteor_shower');
  assert.strictEqual(wAlmostEnd.endsInMs, 1);
  assert.strictEqual(wAlmostEnd.nextInMs, C - D + 1);

  // Exactly at 8m: inactive 12-min countdown
  const wCool = WORLD_EVENTS.currentWindow(D);
  assert.strictEqual(wCool.active, false);
  assert.strictEqual(wCool.event, null);
  assert.strictEqual(wCool.endsInMs, 0);
  assert.strictEqual(wCool.nextInMs, 12 * 60 * 1000);
  assert.strictEqual(wCool.nextEvent.id, 'prismatic_rush');
  assert.strictEqual(wCool.windowId, w0.windowId);

  // Cycle 8 wraps back to meteor_shower deterministically
  const w8 = WORLD_EVENTS.currentWindow(8 * C + 5000);
  assert.strictEqual(w8.active, true);
  assert.strictEqual(w8.event.id, 'meteor_shower');
  assert.strictEqual(w8.nextEvent.id, 'prismatic_rush');
  assert.notStrictEqual(w8.windowId, w0.windowId);
});

// ---- 2. All 8 rotating events & activeModifiers ----
check('all 8 rotating events have exact names, colors, and active modifiers', () => {
  const C = WORLD_EVENTS.CYCLE_MS;

  // Cycle 0: meteor_shower
  const m0 = WORLD_EVENTS.activeModifiers(0 * C + 1000);
  assert.strictEqual(m0.active, true);
  assert.strictEqual(m0.event.id, 'meteor_shower');
  assert.strictEqual(m0.event.name, '☄️ Capital Meteor Shower');
  assert.strictEqual(m0.event.color, '#f97316');
  assert.strictEqual(m0.incomeMult, 1.5);
  assert.strictEqual(m0.xpMult, 1);
  assert.strictEqual(m0.mutLuckMult, 1);
  assert.strictEqual(m0.robotRareMult, 1);
  assert.strictEqual(m0.conveyorCostMult, 1);

  // Cycle 1: prismatic_rush
  const m1 = WORLD_EVENTS.activeModifiers(1 * C + 1000);
  assert.strictEqual(m1.active, true);
  assert.strictEqual(m1.event.id, 'prismatic_rush');
  assert.strictEqual(m1.event.name, '🌈 Prismatic Mutation Rush');
  assert.strictEqual(m1.event.color, '#e879f9');
  assert.strictEqual(m1.incomeMult, 1.4);
  assert.strictEqual(m1.xpMult, 1);
  assert.strictEqual(m1.mutLuckMult, 3);
  assert.strictEqual(m1.robotRareMult, 1);
  assert.strictEqual(m1.conveyorCostMult, 1);

  // Cycle 2: mythic_surge
  const m2 = WORLD_EVENTS.activeModifiers(2 * C + 1000);
  assert.strictEqual(m2.active, true);
  assert.strictEqual(m2.event.id, 'mythic_surge');
  assert.strictEqual(m2.event.name, '🤖 Mythic Conveyor Surge');
  assert.strictEqual(m2.event.color, '#38bdf8');
  assert.strictEqual(m2.incomeMult, 1);
  assert.strictEqual(m2.xpMult, 1);
  assert.strictEqual(m2.mutLuckMult, 1);
  assert.strictEqual(m2.robotRareMult, 3);
  assert.strictEqual(m2.conveyorCostMult, 0.85);

  // Cycle 3: golden_hour
  const m3 = WORLD_EVENTS.activeModifiers(3 * C + 1000);
  assert.strictEqual(m3.active, true);
  assert.strictEqual(m3.event.id, 'golden_hour');
  assert.strictEqual(m3.event.name, '👑 Golden Vault Hour');
  assert.strictEqual(m3.event.color, '#facc15');
  assert.strictEqual(m3.incomeMult, 2.0);
  assert.strictEqual(m3.xpMult, 2);
  assert.strictEqual(m3.mutLuckMult, 1);
  assert.strictEqual(m3.robotRareMult, 1);
  assert.strictEqual(m3.conveyorCostMult, 1);

  // Cycle 4: magma_surge
  const m4 = WORLD_EVENTS.activeModifiers(4 * C + 1000);
  assert.strictEqual(m4.active, true);
  assert.strictEqual(m4.event.id, 'magma_surge');
  assert.strictEqual(m4.event.name, '🌋 Magma Surge');
  assert.strictEqual(m4.event.color, '#ef4444');
  assert.strictEqual(m4.incomeMult, 1.75);
  assert.strictEqual(m4.xpMult, 1.5);
  assert.strictEqual(m4.mutLuckMult, 1);
  assert.strictEqual(m4.robotRareMult, 1);
  assert.strictEqual(m4.conveyorCostMult, 1);

  // Cycle 5: turbo_fever
  const m5 = WORLD_EVENTS.activeModifiers(5 * C + 1000);
  assert.strictEqual(m5.active, true);
  assert.strictEqual(m5.event.id, 'turbo_fever');
  assert.strictEqual(m5.event.name, '⚡ Turbo Fever Hour');
  assert.strictEqual(m5.event.color, '#22d3ee');
  assert.strictEqual(m5.incomeMult, 1.6);
  assert.strictEqual(m5.xpMult, 2.0);
  assert.strictEqual(m5.mutLuckMult, 1);
  assert.strictEqual(m5.robotRareMult, 1);
  assert.strictEqual(m5.conveyorCostMult, 1);

  // Cycle 6: crate_rain
  const m6 = WORLD_EVENTS.activeModifiers(6 * C + 1000);
  assert.strictEqual(m6.active, true);
  assert.strictEqual(m6.event.id, 'crate_rain');
  assert.strictEqual(m6.event.name, '🎁 Crate Key Rain');
  assert.strictEqual(m6.event.color, '#a855f7');
  assert.strictEqual(m6.event.collectible, true);
  assert.strictEqual(m6.incomeMult, 1.35);
  assert.strictEqual(m6.xpMult, 1);
  assert.strictEqual(m6.mutLuckMult, 1);
  assert.strictEqual(m6.robotRareMult, 1);
  assert.strictEqual(m6.conveyorCostMult, 1);

  // crate_rain collectReward grants bonus collector rewards (cash + 25 dust + 1 common key)
  const crReward = WORLD_EVENTS.collectReward('crate_rain', 100);
  assert.strictEqual(crReward.cash, 1500);
  assert.strictEqual(crReward.dust, 25);
  assert.deepStrictEqual(crReward.keys, { common: 1 });

  // Cycle 7: cosmic_overdrive
  const m7 = WORLD_EVENTS.activeModifiers(7 * C + 1000);
  assert.strictEqual(m7.active, true);
  assert.strictEqual(m7.event.id, 'cosmic_overdrive');
  assert.strictEqual(m7.event.name, '🌌 Cosmic Overdrive');
  assert.strictEqual(m7.event.color, '#f472b6');
  assert.strictEqual(m7.incomeMult, 2.25);
  assert.strictEqual(m7.xpMult, 2.0);
  assert.strictEqual(m7.mutLuckMult, 2.0);
  assert.strictEqual(m7.robotRareMult, 1);
  assert.strictEqual(m7.conveyorCostMult, 1);

  // Inactive countdown after cycle 7 returns neutral modifiers (all 1) and wraps nextEvent to meteor_shower
  const mIdle = WORLD_EVENTS.activeModifiers(7 * C + WORLD_EVENTS.EVENT_DURATION_MS + 60000);
  assert.strictEqual(mIdle.active, false);
  assert.strictEqual(mIdle.event, null);
  assert.strictEqual(mIdle.nextEvent.id, 'meteor_shower');
  assert.strictEqual(mIdle.endsInMs, 0);
  assert.strictEqual(mIdle.nextInMs, 11 * 60 * 1000);
  assert.strictEqual(mIdle.incomeMult, 1);
  assert.strictEqual(mIdle.xpMult, 1);
  assert.strictEqual(mIdle.mutLuckMult, 1);
  assert.strictEqual(mIdle.robotRareMult, 1);
  assert.strictEqual(mIdle.conveyorCostMult, 1);
});

// ---- 3. Community goal progression & milestone broadcast ----
check('community goal progression & single milestone broadcast at 100%', () => {
  const mock = makeMockCtx({ startTime: 1000 });
  const we = makeWorldEvents(mock.ctx);
  const s1 = makeSession('p1', 'Alice');
  const s2 = makeSession('p2', 'Bob');

  const r1 = we.contribute(s1, 60);
  assert.strictEqual(r1.ok, true);
  assert.strictEqual(r1.points, 60);
  assert.strictEqual(r1.goalReached, false);
  assert.strictEqual(r1.justReached, false);
  assert.strictEqual(mock.broadcasts.length, 0);

  const r2 = we.contribute(s2, 40);
  assert.strictEqual(r2.ok, true);
  assert.strictEqual(r2.points, 100);
  assert.strictEqual(r2.goalReached, true);
  assert.strictEqual(r2.justReached, true);
  assert.strictEqual(mock.broadcasts.length, 1);
  assert.strictEqual(mock.broadcasts[0].t, 'worldEventMilestone');
  assert.strictEqual(mock.broadcasts[0].points, 100);
  assert.strictEqual(mock.sysChats.length, 1);

  // Further contributions don't re-broadcast the milestone
  const r3 = we.contribute(s1, 10);
  assert.strictEqual(r3.points, 110);
  assert.strictEqual(r3.justReached, false);
  assert.strictEqual(mock.broadcasts.length, 1);
  assert.strictEqual(mock.sysChats.length, 1);

  // During inactive countdown, contribute is a no-op
  mock.setTime(WORLD_EVENTS.EVENT_DURATION_MS + 1000);
  const rIdle = we.contribute(s1, 5);
  assert.strictEqual(rIdle.ok, false);
  assert.strictEqual(rIdle.active, false);
  assert.strictEqual(rIdle.points, 110);
});

// ---- 4. Rate-limited worldEventCollect ----
check('worldEventCollect enforces 12s CD, grants cash + Dust + +5 points, rejects when inactive', () => {
  const mock = makeMockCtx({ startTime: 5000, getIncomeRate: () => 50 });
  const we = makeWorldEvents(mock.ctx);
  const s1 = makeSession('p1', 'Alice');
  const s2 = makeSession('p2', 'Bob');

  // First collect during meteor_shower succeeds
  we.handlers.worldEventCollect(s1);
  assert.strictEqual(mock.errs.length, 0);
  assert.ok(s1.p.cash > 0, 'cash granted');
  assert.strictEqual(s1.p.dust, 20, 'meteor_shower grants 20 dust');
  const firstMsg = mock.lastSent();
  assert.strictEqual(firstMsg.action, 'collect');
  assert.strictEqual(firstMsg.pointsAdded, 5);
  assert.strictEqual(firstMsg.community.points, 5);
  assert.strictEqual(firstMsg.canCollect, false);
  assert.strictEqual(firstMsg.collectCooldownMs, 12000);

  // Too soon (+11.999s) -> rejected
  mock.advance(11999);
  we.handlers.worldEventCollect(s1);
  assert.strictEqual(mock.errs.length, 1);
  assert.ok(/cooldown/i.test(mock.lastErr()));

  // Another player can collect independently right now
  we.handlers.worldEventCollect(s2);
  assert.strictEqual(mock.errs.length, 1);
  assert.strictEqual(s2.p.dust, 20);
  assert.strictEqual(mock.lastSent().community.points, 10);

  // At exactly +12.000s from s1's first collect -> succeeds
  mock.advance(1);
  const cashBefore = s1.p.cash;
  we.handlers.worldEventCollect(s1);
  assert.strictEqual(mock.errs.length, 1);
  assert.ok(s1.p.cash > cashBefore);
  assert.strictEqual(s1.p.dust, 40);
  assert.strictEqual(mock.lastSent().community.points, 15);

  // During inactive countdown -> rejected
  mock.setTime(WORLD_EVENTS.EVENT_DURATION_MS + 5000);
  we.handlers.worldEventCollect(s1);
  assert.strictEqual(mock.errs.length, 2);
  assert.ok(/no server-wide hype event/i.test(mock.lastErr()));
});

// ---- 5. Collective Server Bonus Chest & anti-double-claim ----
check('worldEventClaim requires 100 pts, prevents double-claim, allows other players', () => {
  const mock = makeMockCtx({ startTime: 2000, getIncomeRate: () => 100 });
  const we = makeWorldEvents(mock.ctx);
  const s1 = makeSession('p1', 'Alice');
  const s2 = makeSession('p2', 'Bob');

  // Cannot claim before goal reached
  we.contribute(s1, 95);
  we.handlers.worldEventClaim(s1);
  assert.strictEqual(mock.errs.length, 1);
  assert.ok(/not reached/i.test(mock.lastErr()));
  assert.strictEqual(s1.p.cash, 0);

  // Reach 100 points via collect (+5)
  we.handlers.worldEventCollect(s1);
  assert.strictEqual(mock.broadcasts.length, 1);
  assert.strictEqual(mock.lastSent().community.goalReached, true);
  assert.strictEqual(mock.lastSent().canClaim, true);

  // Claim Server Bonus Chest
  const cashPreClaim = s1.p.cash;
  const dustPreClaim = s1.p.dust;
  we.handlers.worldEventClaim(s1);
  assert.strictEqual(mock.errs.length, 1);
  assert.strictEqual(s1.p.cash, cashPreClaim + 6000);
  assert.strictEqual(s1.p.dust, dustPreClaim + 75);
  assert.strictEqual(s1.p.keys.rare, 1);
  assert.strictEqual(mock.lastSent().action, 'claim');
  assert.strictEqual(mock.lastSent().claimed, true);
  assert.strictEqual(mock.lastSent().canClaim, false);

  // Anti-double-claim in same window
  we.handlers.worldEventClaim(s1);
  assert.strictEqual(mock.errs.length, 2);
  assert.ok(/already claimed/i.test(mock.lastErr()));
  assert.strictEqual(s1.p.keys.rare, 1);

  // Player 2 can still claim even during the 12-min cooldown grace period of the same window
  mock.setTime(WORLD_EVENTS.EVENT_DURATION_MS + 30000);
  we.handlers.worldEventClaim(s2);
  assert.strictEqual(mock.errs.length, 2);
  assert.strictEqual(s2.p.cash, 6000);
  assert.strictEqual(s2.p.dust, 75);
  assert.strictEqual(s2.p.keys.rare, 1);
});

// ---- 6. Window rollover reset ----
check('window rollover resets points, claimedIds, and collect cooldowns cleanly', () => {
  const mock = makeMockCtx({ startTime: 1000 });
  const we = makeWorldEvents(mock.ctx);
  const s1 = makeSession('p1', 'Alice');

  // Complete & claim in cycle 0 (meteor_shower)
  we.contribute(s1, 100);
  we.handlers.worldEventCollect(s1);
  we.handlers.worldEventClaim(s1);
  assert.strictEqual(mock.errs.length, 0);
  const prevWindowId = mock.lastSent().windowId;

  // Roll over to cycle 1 (prismatic_rush)
  mock.setTime(WORLD_EVENTS.CYCLE_MS + 1000);
  we.handlers.worldEventState(s1);
  const st = mock.lastSent();
  assert.notStrictEqual(st.windowId, prevWindowId);
  assert.strictEqual(st.active, true);
  assert.strictEqual(st.event.id, 'prismatic_rush');
  assert.strictEqual(st.mods.mutLuckMult, 3);
  assert.strictEqual(st.mods.incomeMult, 1.4);
  assert.strictEqual(st.community.points, 0);
  assert.strictEqual(st.community.goalReached, false);
  assert.strictEqual(st.claimed, false);
  assert.strictEqual(st.canClaim, false);
  assert.strictEqual(st.canCollect, true);

  // Collect & reach goal again in cycle 1 -> milestone broadcasts again & claim succeeds again
  we.handlers.worldEventCollect(s1);
  assert.strictEqual(mock.errs.length, 0);
  we.contribute(s1, 95);
  assert.strictEqual(mock.broadcasts.length, 2);
  we.handlers.worldEventClaim(s1);
  assert.strictEqual(mock.errs.length, 0);
  assert.strictEqual(s1.p.keys.rare, 2);
});

// ---- 7. activeMods & disabled/auth guards ----
check('activeMods delegates to clock and guards reject unsigned/disabled calls', () => {
  const mock = makeMockCtx({ startTime: 2 * WORLD_EVENTS.CYCLE_MS + 5000, enabled: false });
  const we = makeWorldEvents(mock.ctx);
  const mods = we.activeMods();
  assert.strictEqual(mods.event.id, 'mythic_surge');
  assert.strictEqual(mods.robotRareMult, 3);
  assert.strictEqual(mods.conveyorCostMult, 0.85);

  const s1 = makeSession('p1', 'Alice');
  we.handlers.worldEventState(s1);
  we.handlers.worldEventCollect(s1);
  we.handlers.worldEventClaim(s1);
  assert.strictEqual(mock.errs.length, 3);

  const mockOn = makeMockCtx({ startTime: 1000 });
  const weOn = makeWorldEvents(mockOn.ctx);
  weOn.handlers.worldEventState({});
  weOn.handlers.worldEventCollect(null);
  weOn.handlers.worldEventClaim({});
  assert.strictEqual(mockOn.errs.length, 3);
});

console.log(`\nResult: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
