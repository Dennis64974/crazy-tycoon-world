'use strict';
// Automated tests for Wave 3D Prestige & Meta-Progression Depth:
// B6 (P1-P8 Unlocks), B7/T36 (12 Prestige Challenges), B8/T27 (Floor Blueprints),
// B9 (3-Branch Prestige Skill Tree + Tier-4 Capstones + Keeper restore), B17/T35 (3 Archetypes).
const path = require('path');
const assert = require('assert');
const ROOT = path.join(__dirname, '..');

const G = require(path.join(ROOT, 'shared', 'game.js'));
const PADS = require(path.join(ROOT, 'shared', 'pads.js'));
const CHALLENGES = require(path.join(ROOT, 'shared', 'challenges.js'));
const makePads = require(path.join(ROOT, 'pads-server.js'));

let passed = 0;
let failed = 0;

function check(name, fn) {
  try {
    fn();
    console.log('  ✓ ' + name);
    passed++;
  } catch (e) {
    console.error('  ✗ ' + name + ': ' + (e && e.stack ? e.stack : e));
    failed++;
  }
}

function makeHarness() {
  const sent = [];
  const errors = [];
  const toasts = [];
  const pads = makePads({
    G,
    send: (_s, msg) => sent.push(msg),
    err: (_s, msg) => errors.push(msg),
    toast: (_s, msg, kind) => toasts.push({ msg, kind }),
    meState: () => ({ t: 'me' }),
    getRobotMult: () => 1,
    getCostMult: () => 1,
  });
  const s = {
    inPads: true,
    padX: PADS.ROOM.spawn[0],
    padZ: PADS.ROOM.spawn[1],
    p: { id: 'test1', floors: 1, shop: {} },
  };
  pads.ensure(s.p);
  const clear = () => { sent.length = 0; errors.length = 0; toasts.length = 0; };
  const last = () => sent[sent.length - 1];
  return { pads, s, sent, errors, toasts, clear, last };
}

function makePrestigeReady(pr, prestige = 0) {
  pr.prestige = prestige;
  pr.unlockedFloors = PADS.PRESTIGE_MIN_FLOORS + 1;
  pr.maxFloors = PADS.PRESTIGE_FLOORS * (prestige + 1);
  for (let fi = 0; fi < pr.unlockedFloors; fi++) {
    const meta = PADS.floorMeta(fi);
    const th = PADS.THEMES[meta.themeId];
    pr.floors[fi] = { owned: fi < pr.unlockedFloors - 1 ? th.pads.map((p) => p.id) : [] };
  }
}

console.log('=== 1. CHALLENGES pure unit tests (B7/T36) ===');
check('CHALLENGES defines all 12 mutators with expected goalFloor & rewards', () => {
  assert.strictEqual(CHALLENGES.LIST.length, 12);
  const expected = [
    ['no_boosts', 'Pure Steel', 6],
    ['half_speed', 'Heavy Gravity', 6],
    ['minimalist', 'Minimalist', 6],
    ['solo_bot', 'Lone Automaton', 8],
    ['no_skip', 'Fresh Ground', 8],
    ['inflation', 'Hyperinflation', 10],
    ['speedrun_blitz', 'Speedrun Blitz', 6],
    ['glass_economy', 'Glass Economy', 6],
    ['ironman_solo', 'Ironman Solo', 6],
    ['mutation_madness', 'Mutation Madness', 8],
    ['tax_collector', 'Tax Collector', 8],
    ['ascetic_climb', 'Ascetic Climb', 8],
  ];
  for (const [id, name, goal] of expected) {
    const def = CHALLENGES.BY_ID[id];
    assert(def, `missing ${id}`);
    assert.strictEqual(def.name, name);
    assert.strictEqual(def.goalFloor, goal);
  }
});

check('CHALLENGES.newChallenge(), completedBonuses() and isComplete() math', () => {
  const ch = CHALLENGES.newChallenge();
  assert.strictEqual(ch.active, null);
  assert.deepStrictEqual(ch.completed, []);

  const emptyBon = CHALLENGES.completedBonuses([]);
  assert.strictEqual(emptyBon.valueMult, 1);
  assert.strictEqual(emptyBon.speedMult, 1);
  assert.strictEqual(emptyBon.costMult, 1);
  assert.strictEqual(emptyBon.extraRobotSlots, 0);
  assert.strictEqual(emptyBon.starGainMult, 1);
  assert.strictEqual(emptyBon.lifetimeCapMult, 1);
  assert.strictEqual(emptyBon.mutationLuckMult, 1);
  assert.strictEqual(emptyBon.robotPowerMult, 1);
  assert.strictEqual(emptyBon.goldWireframe, false);
  assert.strictEqual(emptyBon.completedCount, 0);

  const allBon = CHALLENGES.completedBonuses(CHALLENGES.LIST.map((c) => c.id));
  assert.strictEqual(allBon.valueMult, 1.13);
  assert.strictEqual(allBon.speedMult, 1.2);
  assert.strictEqual(allBon.costMult, 0.82);
  assert.strictEqual(allBon.extraRobotSlots, 1);
  assert.strictEqual(allBon.starGainMult, 1.35);
  assert.strictEqual(allBon.lifetimeCapMult, 1.1);
  assert.strictEqual(allBon.mutationLuckMult, 1.15);
  assert.strictEqual(allBon.robotPowerMult, 1.12);
  assert.strictEqual(allBon.goldWireframe, true);
  assert.strictEqual(allBon.completedCount, 12);

  assert.strictEqual(CHALLENGES.isComplete({ active: 'minimalist' }, 5), false);
  assert.strictEqual(CHALLENGES.isComplete({ active: 'minimalist' }, 6), true);
  assert.strictEqual(CHALLENGES.isComplete({ active: 'inflation' }, 9), false);
  assert.strictEqual(CHALLENGES.isComplete({ active: 'inflation' }, 10), true);
  assert.strictEqual(CHALLENGES.isComplete({ active: 'ascetic_climb' }, 7), false);
  assert.strictEqual(CHALLENGES.isComplete({ active: 'ascetic_climb' }, 8), true);
  // speedrun_blitz enforces 15-minute window when startedAt is set
  const t0 = 1000000;
  assert.strictEqual(CHALLENGES.isComplete({ active: 'speedrun_blitz', startedAt: t0 }, 6, t0 + 14 * 60 * 1000), true);
  assert.strictEqual(CHALLENGES.isComplete({ active: 'speedrun_blitz', startedAt: t0 }, 6, t0 + 16 * 60 * 1000), false);
});

console.log('=== 2. PRESTIGE_SHOP 3-branch tree & Tier-4 capstones (B9) ===');
check('G.PRESTIGE_SHOP preserves all 13 legacy IDs + adds 3 Tier-4 capstones with branch/tier metadata', () => {
  const legacyIds = ['linesMenu', 'station', 'ore', 'drill', 'gild', 'night', 'core', 'mk', 'belts', 'study', 'keys', 'holdBuy', 'robot'];
  const byId = Object.fromEntries(G.PRESTIGE_SHOP.map((p) => [p.id, p]));
  for (const id of legacyIds) {
    assert(byId[id], `missing legacy perk ${id}`);
    assert(['velocity', 'wealth', 'automation'].includes(byId[id].branch), `invalid branch on ${id}`);
    assert(byId[id].tier >= 1 && byId[id].tier <= 3, `invalid tier on ${id}`);
  }
  assert.strictEqual(G.PRESTIGE_SHOP.length, 16);

  const oc = byId.overdrive_chain;
  assert(oc && oc.branch === 'velocity' && oc.tier === 4 && oc.max === 1 && oc.cost(0) === 18);
  const ml = byId.midas_ledger;
  assert(ml && ml.branch === 'wealth' && ml.tier === 4 && ml.max === 1 && ml.cost(0) === 20);
  const kv = byId.keeper_vault;
  assert(kv && kv.branch === 'automation' && kv.tier === 4 && kv.max === 2 && kv.cost(0) === 12 && kv.cost(1) === 24);
});

console.log('=== 3. PADS.prestigeUnlocks, ARCHETYPES & Blueprints (B6/B8/B17) ===');
check('PADS.prestigeUnlocks unlocks P1, P2, P3, P5, P8 milestones accurately', () => {
  const u0 = PADS.prestigeUnlocks(0);
  assert.strictEqual(u0.archetypes, false);
  assert.strictEqual(u0.challenges, false);
  assert.strictEqual(u0.blueprints, false);
  assert.strictEqual(u0.floorSkipMax, 10);

  const u1 = PADS.prestigeUnlocks(1);
  assert.strictEqual(u1.archetypes, true);
  assert.strictEqual(u1.challenges, true);
  assert.strictEqual(u1.blueprints, false);

  const u2 = PADS.prestigeUnlocks(2);
  assert.strictEqual(u2.blueprints, true);
  assert.strictEqual(u2.keeper1, true);
  assert.strictEqual(u2.robotAbilities, false);

  const u3 = PADS.prestigeUnlocks(3);
  assert.strictEqual(u3.robotAbilities, true);
  assert.strictEqual(u3.autoMerge, true);
  assert.strictEqual(u3.extraHotTheme, false);

  const u5 = PADS.prestigeUnlocks(5);
  assert.strictEqual(u5.extraHotTheme, true);
  assert.strictEqual(u5.keeper2, true);
  assert.strictEqual(u5.challengeT2, true);
  assert.strictEqual(u5.skyline, false);

  const u8 = PADS.prestigeUnlocks(8);
  assert.strictEqual(u8.skyline, true);
  assert.strictEqual(u8.floorSkipMax, 15);
  assert(PADS.floorSkipCost(10, u8.floorSkipMax) > 0, 'P8 allows skip Lv.11');
  assert.strictEqual(PADS.floorSkipCost(15, u8.floorSkipMax), null);
});

check('PADS.ARCHETYPES & archetypeMods return exact modifiers and safe fallback', () => {
  assert(PADS.ARCHETYPES.speed_syndicate && PADS.ARCHETYPES.gilded_guild && PADS.ARCHETYPES.vault_baron);
  const ss = PADS.archetypeMods('speed_syndicate');
  assert.strictEqual(ss.speedMult, 1.35);
  assert.strictEqual(ss.cdMult, 0.80);
  assert.strictEqual(ss.valueMult, 0.92);

  const gg = PADS.archetypeMods('gilded_guild');
  assert.strictEqual(gg.valueMult, 1.45);
  assert.strictEqual(gg.costMult, 1.10);

  const vb = PADS.archetypeMods('vault_baron');
  assert.strictEqual(vb.offlineMult, 1.50);
  assert.strictEqual(vb.costMult, 0.85);

  const none = PADS.archetypeMods('nonexistent');
  assert.strictEqual(none.speedMult, 1);
  assert.strictEqual(none.valueMult, 1);
  assert.strictEqual(none.costMult, 1);
});

check('PADS.encodeBlueprint & decodeBlueprint roundtrip and reject invalid payloads', () => {
  const code = PADS.encodeBlueprint({
    name: 'Fast Foundry',
    theme: 'foundry',
    order: ['dropper1', 'belt1', 'collector', 'dropper2', 'furnace'],
  });
  assert(code && code.startsWith('CTBP1:'), 'expected CTBP1: prefix');
  const dec = PADS.decodeBlueprint(code);
  assert(dec);
  assert.strictEqual(dec.v, 1);
  assert.strictEqual(dec.name, 'Fast Foundry');
  assert.strictEqual(dec.theme, 'foundry');
  assert.deepStrictEqual(dec.order, ['dropper1', 'belt1', 'collector', 'dropper2', 'furnace']);

  assert.strictEqual(PADS.decodeBlueprint('BADPREFIX:abc'), null);
  assert.strictEqual(PADS.decodeBlueprint('CTBP1:not_valid_json!!!'), null);
  const badTheme = 'CTBP1:' + Buffer.from(JSON.stringify({ v: 1, name: 'X', theme: 'nope', order: ['dropper1'] })).toString('base64');
  assert.strictEqual(PADS.decodeBlueprint(badTheme), null);
  const badPad = 'CTBP1:' + Buffer.from(JSON.stringify({ v: 1, name: 'X', theme: 'foundry', order: ['dropper1', 'bogus_pad'] })).toString('base64');
  assert.strictEqual(PADS.decodeBlueprint(badPad), null);
});

console.log('=== 4. Server handlers: Archetypes, Blueprints, Challenges & Keeper ===');
check('padSetArchetype is gated at P0, works at P1+, and modifies income', () => {
  const { pads, s, errors, clear, last } = makeHarness();
  const pr = s.p.padProto;
  pr.floors[0].owned = ['dropper1', 'belt1', 'collector'];
  pr.owned = pr.floors[0].owned;

  pads.handlers.padSetArchetype(s, { id: 'gilded_guild' });
  assert(errors.length === 1 && /Prestige 1/i.test(errors[0]));

  clear();
  pr.prestige = 1;
  pads.handlers.padSync(s);
  const baseInc = last().floorIncome;

  clear();
  pads.handlers.padSetArchetype(s, { id: 'gilded_guild' });
  assert.strictEqual(errors.length, 0);
  const res = last();
  assert.strictEqual(res.archetype, 'gilded_guild');
  assert(res.floorIncome > baseInc * 1.4, `expected gilded_guild boost (${res.floorIncome} vs ${baseInc})`);
});

check('padBpSave, padBpImport, padBpApply, padBpDelete work at P2+ and obey theme matching', () => {
  const { pads, s, errors, clear, last } = makeHarness();
  const pr = s.p.padProto;
  pr.prestige = 1;
  pr.floors[0].owned = ['dropper1', 'belt1', 'collector'];
  pr.buyOrder[0] = ['dropper1', 'belt1', 'collector'];

  // Gated below P2
  pads.handlers.padBpSave(s, { floor: 0, name: 'Starter' });
  assert(errors.length === 1 && /Prestige 2/i.test(errors[0]));

  // Unlock P2
  clear();
  pr.prestige = 2;
  pads.handlers.padBpSave(s, { floor: 0, name: 'Starter' });
  assert.strictEqual(errors.length, 0);
  const savedState = last();
  assert.strictEqual(savedState.blueprints.length, 1);
  const bp = savedState.blueprints[0];
  assert(bp.code.startsWith('CTBP1:'));

  // Import another blueprint
  clear();
  const importCode = PADS.encodeBlueprint({
    name: 'Imported Foundry',
    theme: 'foundry',
    order: ['dropper1', 'belt1', 'collector', 'dropper2', 'furnace'],
  });
  pads.handlers.padBpImport(s, { code: importCode });
  assert.strictEqual(errors.length, 0);
  assert.strictEqual(pr.blueprints.length, 2);
  const importedId = last().bpImported;

  // Reset floor 0 owned and apply imported blueprint
  clear();
  pr.floors[0].owned = [];
  pr.owned = pr.floors[0].owned;
  pr.cash = 10000;
  pads.handlers.padBpApply(s, { id: importedId, floor: 0 });
  assert.strictEqual(errors.length, 0);
  assert.deepStrictEqual(pr.floors[0].owned, ['dropper1', 'belt1', 'collector', 'dropper2', 'furnace']);

  // Delete blueprint
  clear();
  pads.handlers.padBpDelete(s, { id: importedId });
  assert.strictEqual(errors.length, 0);
  assert.strictEqual(pr.blueprints.length, 1);
});

check('padPrestige with minimalist enforces 12-pad cap in padBuy & padBuyBulk', () => {
  const { pads, s, errors, clear } = makeHarness();
  const pr = s.p.padProto;
  makePrestigeReady(pr, 0);

  pads.handlers.padPrestige(s, { challengeId: 'minimalist' });
  assert.strictEqual(errors.length, 0);
  assert.strictEqual(pr.challenge.active, 'minimalist');

  clear();
  pr.cash = 1e9;
  pads.handlers.padBuyBulk(s, { floor: 0, maxCount: 30 });
  assert.strictEqual(pr.floors[0].owned.length, 12, 'padBuyBulk must cap at 12 pads during minimalist');

  // Next single padBuy must be rejected
  clear();
  const avail = PADS.availablePads(pr.floors[0].owned, 'foundry');
  assert(avail.length > 0);
  s.padX = avail[0].pos[0];
  s.padZ = avail[0].pos[1];
  pads.handlers.padBuy(s, { id: avail[0].id });
  assert(errors.length === 1 && /12 pads/i.test(errors[0]));
});

check('padPrestige with inflation compounds pad cost by +12%/pad', () => {
  const { pads, s, errors, clear } = makeHarness();
  const pr = s.p.padProto;
  makePrestigeReady(pr, 0);

  pads.handlers.padPrestige(s, { challengeId: 'inflation' });
  assert.strictEqual(errors.length, 0);
  assert.strictEqual(pr.challenge.active, 'inflation');

  clear();
  pr.cash = 1000;
  const p1 = PADS.padById('dropper1', 'foundry'); // base 25, owned=0 -> 25
  s.padX = p1.pos[0]; s.padZ = p1.pos[1];
  pads.handlers.padBuy(s, { id: 'dropper1' });
  assert.strictEqual(Math.round(pr.cash), 975);

  const p2 = PADS.padById('belt1', 'foundry'); // base 35, owned=1 -> round(35 * 1.12) = 39
  s.padX = p2.pos[0]; s.padZ = p2.pos[1];
  pads.handlers.padBuy(s, { id: 'belt1' });
  assert.strictEqual(Math.round(pr.cash), 975 - Math.round(35 * 1.12));

  const p3 = PADS.padById('collector', 'foundry'); // base 40, owned=2 -> round(40 * 1.12^2) = 50
  s.padX = p3.pos[0]; s.padZ = p3.pos[1];
  pads.handlers.padBuy(s, { id: 'collector' });
  assert.strictEqual(Math.round(pr.cash), 975 - Math.round(35 * 1.12) - Math.round(40 * Math.pow(1.12, 2)));
});

check('padPrestige with no_skip ignores skipFloors and auto-awards completion at goalFloor', () => {
  const { pads, s, errors, clear, last } = makeHarness();
  const pr = s.p.padProto;
  makePrestigeReady(pr, 1);
  pr.skipFloors = 3;

  pads.handlers.padPrestige(s, { challengeId: 'no_skip' });
  assert.strictEqual(errors.length, 0);
  assert.strictEqual(pr.challenge.active, 'no_skip');
  assert.strictEqual(pr.unlockedFloors, 1, 'no_skip must disable Starting-Floor Skip');
  assert.strictEqual(pr.floor, 0);

  // Reach Floor 7 (index 6) and buy its setpiece to unlock Floor 8 (unlockedFloors === 8 === goalFloor)
  clear();
  pr.unlockedFloors = 7;
  for (let fi = 0; fi < 7; fi++) {
    const meta = PADS.floorMeta(fi);
    const th = PADS.THEMES[meta.themeId];
    const sp = PADS.setpieceId(meta.themeId);
    pr.floors[fi] = { owned: fi < 6 ? th.pads.map((p) => p.id) : th.pads.filter((p) => p.id !== sp).map((p) => p.id) };
  }
  pr.floor = 6;
  pr.cash = 1e15;
  const f6Meta = PADS.floorMeta(6);
  const f6Sp = PADS.padById(PADS.setpieceId(f6Meta.themeId), f6Meta.themeId);
  s.padX = f6Sp.pos[0]; s.padZ = f6Sp.pos[1];
  pads.handlers.padBuy(s, { id: f6Sp.id });
  assert.strictEqual(errors.length, 0);
  const got = last();
  assert.strictEqual(got.challengeCompleted, 'no_skip');
  assert.strictEqual(pr.challenge.active, null);
  assert(pr.challenge.completed.includes('no_skip'));
  assert.strictEqual(got.challengeBonuses.starGainMult, 1.15);
});

check('half_speed halves income and padAbandonChallenge restores normal rate', () => {
  const { pads, s, errors, clear, last } = makeHarness();
  const pr = s.p.padProto;
  makePrestigeReady(pr, 0);

  pads.handlers.padPrestige(s, { challengeId: 'half_speed' });
  assert.strictEqual(errors.length, 0);
  pr.floors[0].owned = ['dropper1', 'belt1', 'collector'];
  pr.owned = pr.floors[0].owned;

  clear();
  pads.handlers.padSync(s);
  const halfInc = last().floorIncome;

  clear();
  pads.handlers.padAbandonChallenge(s);
  assert.strictEqual(errors.length, 0);
  const normalInc = last().floorIncome;
  assert.strictEqual(pr.challenge.active, null);
  assert(Math.abs(normalInc - halfInc * 2) < 0.05, `expected normalInc (${normalInc}) == 2 * halfInc (${halfInc})`);
});

check('p.keeper.saved restores saved floor across padPrestige (B9)', () => {
  const { pads, s, errors, last } = makeHarness();
  const pr = s.p.padProto;
  makePrestigeReady(pr, 2);
  const savedPads = ['seed_emitter', 'quartz_track', 'prism_collector', 'harmonic_tuner'];
  s.p.keeper = {
    slots: 1,
    saved: [{ floor: 1, owned: savedPads }],
  };

  pads.handlers.padPrestige(s, {});
  assert.strictEqual(errors.length, 0);
  const res = last();
  assert.deepStrictEqual(res.keeperRestored, [1]);
  assert.deepStrictEqual(pr.floors[1].owned, savedPads);
  assert(pr.unlockedFloors >= 2, 'unlockedFloors should include restored floor');
});

console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
