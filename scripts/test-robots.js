'use strict';
// 🤖 Automated unit + mock-server tests for Phase 3 Tower-Wide Robot Team.
// Covers: 36 robots & 5 rarities, 12 perk cards, powerOf tier scaling, equipBest, findMergeable, teamMult,
// rollConveyor, switch-off gating, conveyor buy validation & settlement, targeted & all-merge
// with equipped integrity, slot unlocks 3->12, old-save compatibility, and prestige survival.
const assert = require('assert');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const ROBOTS = require(path.join(ROOT, 'shared', 'robots.js'));
const PADS = require(path.join(ROOT, 'shared', 'pads.js'));
const makeRobots = require(path.join(ROOT, 'robots-server.js'));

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
  let seed = opts.seed || 42;
  const rng = opts.rng || (() => {
    // Deterministic LCG
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  });
  const sent = [];
  const errs = [];
  const toasts = [];
  const ctx = {
    enabled: opts.enabled,
    noTimer: true,
    now: () => clock,
    rng,
    send: (_s, msg) => sent.push(msg),
    err: (_s, text) => errs.push(text),
    toast: (_s, text, kind) => toasts.push({ text, kind }),
  };
  return {
    ctx,
    sent,
    errs,
    toasts,
    advance: (ms) => { clock += ms; },
    lastSent: () => sent[sent.length - 1],
    lastErr: () => errs[errs.length - 1],
    clear: () => { sent.length = 0; errs.length = 0; toasts.length = 0; },
  };
}

console.log('=== 1. shared/robots.js pure data & math tests ===');

check('Catalog has exactly 36 unique robots across all 10 themes + all, and 5 rarities summing to 100%', () => {
  assert.strictEqual(ROBOTS.CATALOG.length, 36);
  assert.strictEqual(ROBOTS.THEME_IDS.length, 10);
  assert.deepStrictEqual(ROBOTS.THEME_IDS, [
    'foundry', 'crystal', 'arcade', 'garden', 'ice',
    'quantum', 'magma', 'biolume', 'clockwork', 'cyber',
  ]);
  assert.strictEqual(ROBOTS.RARITY_ORDER.length, 5);
  assert.deepStrictEqual(ROBOTS.RARITY_ORDER, ['common', 'rare', 'epic', 'legendary', 'mythic']);

  const expectedWeights = { common: 55, rare: 27, epic: 12, legendary: 5, mythic: 1 };
  let totalW = 0;
  for (const r of ROBOTS.RARITY_ORDER) {
    const def = ROBOTS.RARITIES[r];
    assert(def, `missing rarity ${r}`);
    assert.strictEqual(def.weight, expectedWeights[r]);
    assert(def.color && def.icon && def.basePower > 0);
    assert(ROBOTS.BY_RARITY[r].length >= 1, `rarity ${r} has no robots`);
    totalW += def.weight;
  }
  assert.strictEqual(totalW, 100);

  // Verify all 18 original robot IDs remain intact for save compatibility
  const originalIds = [
    'smelter_bot', 'prism_drone', 'pixel_unit', 'sprout_bot', 'cryo_droid', 'quark_core',
    'slag_hauler', 'facet_scanner', 'synth_hopper', 'pollen_drone', 'relay_scout',
    'glacier_mech', 'flux_weaver', 'tower_marshal',
    'forge_titan', 'aegis_prime',
    'omega_mech', 'singularity_core',
  ];
  for (const id of originalIds) {
    assert(ROBOTS.robotById(id), `missing original robot id ${id}`);
  }

  const ids = new Set();
  const themesSeen = new Set();
  const newerThemeCounts = { magma: 0, biolume: 0, clockwork: 0, cyber: 0 };
  for (const bot of ROBOTS.CATALOG) {
    assert(!ids.has(bot.id), `duplicate robot id ${bot.id}`);
    ids.add(bot.id);
    themesSeen.add(bot.theme);
    if (Object.prototype.hasOwnProperty.call(newerThemeCounts, bot.theme)) {
      newerThemeCounts[bot.theme]++;
    }
    assert(ROBOTS.RARITIES[bot.rarity], `bad rarity ${bot.rarity}`);
    assert(bot.basePower > 0 && bot.cost > 0 && bot.name && bot.icon);
  }
  for (const t of [...ROBOTS.THEME_IDS, 'all']) {
    assert(themesSeen.has(t), `missing theme ${t} in robot catalog`);
  }
  for (const [t, cnt] of Object.entries(newerThemeCounts)) {
    assert.strictEqual(cnt, 3, `expected 3 dedicated robots for theme ${t}, got ${cnt}`);
  }
});

check('Slot rules: starts at 3, max 12, 9 ascending SLOT_COSTS', () => {
  assert.strictEqual(ROBOTS.MIN_SLOTS, 3);
  assert.strictEqual(ROBOTS.MAX_SLOTS, 12);
  assert.strictEqual(ROBOTS.SLOT_COSTS.length, 9);
  for (let i = 1; i < ROBOTS.SLOT_COSTS.length; i++) {
    assert(ROBOTS.SLOT_COSTS[i] > ROBOTS.SLOT_COSTS[i - 1], 'slot costs must ascend');
  }
  assert.strictEqual(ROBOTS.nextSlotCost(3), ROBOTS.SLOT_COSTS[0]);
  assert.strictEqual(ROBOTS.nextSlotCost(11), ROBOTS.SLOT_COSTS[8]);
  assert.strictEqual(ROBOTS.nextSlotCost(12), null);
});

check('powerOf scales tiers x1 / x1.8 / x3.2 and handles invalid inputs', () => {
  const base = ROBOTS.robotById('smelter_bot').basePower;
  assert.strictEqual(ROBOTS.powerOf({ id: 'smelter_bot', tier: 1 }), base);
  assert.strictEqual(ROBOTS.powerOf({ id: 'smelter_bot', tier: 2 }), Math.round(base * 1.8 * 10000) / 10000);
  assert.strictEqual(ROBOTS.powerOf({ id: 'smelter_bot', tier: 3 }), Math.round(base * 3.2 * 10000) / 10000);
  assert.strictEqual(ROBOTS.powerOf({ id: 'nonexistent', tier: 1 }), 0);
  assert.strictEqual(ROBOTS.powerOf(null), 0);
});

check('teamMult boosts matching theme & tower-wide ("all"), ignores other themes', () => {
  const team = [
    { uid: 'u1', id: 'smelter_bot', tier: 1 }, // foundry +0.16
    { uid: 'u2', id: 'prism_drone', tier: 1 }, // crystal +0.16
    { uid: 'u3', id: 'omega_mech', tier: 2 },  // all +3.60 * 1.8 = +6.48
  ];
  const expectedFoundry = Math.round((1 + 0.16 + 3.60 * 1.8) * 10000) / 10000;
  const expectedIce = Math.round((1 + 3.60 * 1.8) * 10000) / 10000;
  assert.strictEqual(ROBOTS.teamMult(team, 'foundry'), expectedFoundry);
  assert.strictEqual(ROBOTS.teamMult(team, 'crystal'), expectedFoundry);
  assert.strictEqual(ROBOTS.teamMult(team, 'ice'), expectedIce);
  assert.strictEqual(ROBOTS.teamMult(team, 'all'), expectedIce);
  assert.strictEqual(ROBOTS.teamMult([], 'foundry'), 1);

  // Also accepts { inv, equipped } state object directly
  const stateObj = { inv: team, equipped: ['u1', 'u3'] };
  assert.strictEqual(ROBOTS.teamMult(stateObj, 'foundry'), expectedFoundry);
  assert.strictEqual(ROBOTS.teamMult(stateObj, 'crystal'), expectedIce);

  // Verify teamMult boosts every one of the 10 themes with its dedicated specialist + tower-wide robot
  const themeSamples = {
    foundry: 'smelter_bot',
    crystal: 'prism_drone',
    arcade: 'pixel_unit',
    garden: 'sprout_bot',
    ice: 'cryo_droid',
    quantum: 'quark_core',
    magma: 'caldera_colossus',
    biolume: 'abyssal_leviathan',
    clockwork: 'chronos_automaton',
    cyber: 'mainframe_sentinel',
  };
  for (const tid of ROBOTS.THEME_IDS) {
    const botId = themeSamples[tid];
    const def = ROBOTS.robotById(botId);
    assert(def && def.theme === tid, `sample robot ${botId} should match theme ${tid}`);
    const single = [{ uid: 't1', id: botId, tier: 1 }];
    assert.strictEqual(ROBOTS.teamMult(single, tid), Math.round((1 + def.basePower) * 10000) / 10000);
    const otherTid = tid === 'foundry' ? 'cyber' : 'foundry';
    assert.strictEqual(ROBOTS.teamMult(single, otherTid), 1);
  }
});

check('equipBest picks highest power up to maxSlots without duplicates', () => {
  const inv = [
    { uid: 'a', id: 'smelter_bot', tier: 1 },      // 0.16
    { uid: 'b', id: 'omega_mech', tier: 1 },       // 3.60
    { uid: 'c', id: 'forge_titan', tier: 2 },      // 1.75 * 1.8 = 3.15
    { uid: 'd', id: 'glacier_mech', tier: 1 },     // 0.80
    { uid: 'e', id: 'singularity_core', tier: 1 }, // 4.20
  ];
  const best3 = ROBOTS.equipBest(inv, 3);
  assert.deepStrictEqual(best3, ['e', 'b', 'c']);
  const best2 = ROBOTS.equipBest(inv, 2);
  assert.deepStrictEqual(best2, ['e', 'b']);
  assert.deepStrictEqual(ROBOTS.equipBest([], 3), []);
});

check('findMergeable groups 3+ identical (id, tier < 3) and ignores tier 3', () => {
  const inv = [
    { uid: 's1', id: 'smelter_bot', tier: 1 },
    { uid: 's2', id: 'smelter_bot', tier: 1 },
    { uid: 's3', id: 'smelter_bot', tier: 1 },
    { uid: 's4', id: 'smelter_bot', tier: 1 },
    { uid: 'p1', id: 'prism_drone', tier: 1 },
    { uid: 'p2', id: 'prism_drone', tier: 1 },
    { uid: 'm1', id: 'omega_mech', tier: 3 },
    { uid: 'm2', id: 'omega_mech', tier: 3 },
    { uid: 'm3', id: 'omega_mech', tier: 3 },
  ];
  const groups = ROBOTS.findMergeable(inv);
  assert.strictEqual(groups.length, 1);
  assert.strictEqual(groups[0].id, 'smelter_bot');
  assert.strictEqual(groups[0].tier, 1);
  assert.strictEqual(groups[0].nextTier, 2);
  assert.strictEqual(groups[0].count, 4);
  assert.strictEqual(groups[0].mergesPossible, 1);
});

check('rollConveyor returns valid offers and matches weighted rarity distribution', () => {
  const t0 = 1_700_000_000_000;
  const offer = ROBOTS.rollConveyor(() => 0.995, t0); // 99.5 -> mythic!
  assert(offer.cid && typeof offer.cid === 'string');
  assert.strictEqual(offer.rarity, 'mythic');
  assert(ROBOTS.robotById(offer.id));
  assert.strictEqual(offer.cost, ROBOTS.robotById(offer.id).cost);
  assert.strictEqual(offer.expiresAt, t0 + ROBOTS.CONVEYOR_TTL_MS);

  const commonOffer = ROBOTS.rollConveyor(() => 0.1, t0);
  assert.strictEqual(commonOffer.rarity, 'common');
});

console.log('\n=== 2. robots-server.js mock-server tests ===');

check('Switch off (enabled=false): all handlers rejected & multFor returns 1', () => {
  const mock = makeMockCtx({ enabled: false });
  const srv = makeRobots(mock.ctx);
  assert.strictEqual(srv.enabled, false);
  const s = { p: { robots: { slots: 3, inv: [{ uid: 'x', id: 'omega_mech', tier: 3 }], equipped: ['x'] } } };
  assert.strictEqual(srv.multFor(s.p, 'foundry'), 1);

  for (const [name, msg] of [
    ['roboState', {}],
    ['roboBuy', { cid: 'abc' }],
    ['roboEquipBest', {}],
    ['roboMerge', { all: true }],
    ['roboUnlockSlot', {}],
  ]) {
    mock.clear();
    srv.handlers[name](s, msg);
    assert.strictEqual(mock.sent.length, 0, `${name} should not send state when disabled`);
    assert(mock.lastErr() && mock.lastErr().toLowerCase().includes('disabled'), `${name} should err disabled`);
  }
});

check('Conveyor offers, buy validation (invalid cid / no cash / valid buy / auto-equip / replacement)', () => {
  const mock = makeMockCtx({ enabled: true });
  const srv = makeRobots(mock.ctx);
  const s = { p: { padProto: PADS.newProto(mock.ctx.now()) } };
  s.p.padProto.cash = 50; // too low for any robot (min cost $120)

  srv.handlers.roboState(s);
  const st0 = mock.lastSent();
  assert.strictEqual(st0.t, 'roboState');
  assert.strictEqual(st0.slots, 3);
  assert.strictEqual(st0.conveyor.length, 4);
  assert.strictEqual(st0.nextSlotCost, ROBOTS.SLOT_COSTS[0]);

  // Invalid cid rejected
  mock.clear();
  srv.handlers.roboBuy(s, { cid: 'not_a_real_cid' });
  assert(mock.lastErr().toLowerCase().includes('no longer'));

  // Insufficient cash rejected
  mock.clear();
  const offer0 = st0.conveyor[0];
  srv.handlers.roboBuy(s, { cid: offer0.cid });
  assert(mock.lastErr().toLowerCase().includes('need $'));

  // Give plenty of cash and buy 4 robots: first 3 auto-equip, 4th stays in inv
  s.p.padProto.cash = 100000;
  for (let i = 0; i < 4; i++) {
    const offers = srv.getConveyor();
    const pick = offers[0];
    const cashBefore = s.p.padProto.cash;
    mock.clear();
    srv.handlers.roboBuy(s, { cid: pick.cid });
    const res = mock.lastSent();
    assert.strictEqual(res.t, 'roboState');
    assert.strictEqual(res.action, 'buy');
    assert.strictEqual(res.bought.id, pick.id);
    assert.strictEqual(res.autoEquipped, i < 3);
    assert.strictEqual(s.p.padProto.cash, cashBefore - pick.cost);
    assert.strictEqual(res.conveyor.length, 4, 'conveyor stays refilled to 4');
    assert(!res.conveyor.some((o) => o.cid === pick.cid), 'bought cid removed from conveyor');
  }
  assert.strictEqual(s.p.robots.inv.length, 4);
  assert.strictEqual(s.p.robots.equipped.length, 3);

  // Conveyor rotates expired offers when clock advances
  const beforeCids = srv.getConveyor().map((o) => o.cid);
  mock.advance(ROBOTS.CONVEYOR_TTL_MS + 60000);
  const afterCids = srv.getConveyor().map((o) => o.cid);
  assert.strictEqual(afterCids.length, 4);
  for (const cid of beforeCids) {
    assert(!afterCids.includes(cid), 'expired offer should rotate out');
  }
});

check('roboBuy settles elapsed padProto income before checking affordability', () => {
  const mock = makeMockCtx({ enabled: true });
  const srv = makeRobots(mock.ctx);
  const s = { p: { padProto: PADS.newProto(mock.ctx.now()) } };
  // Give player an active Foundry line ($10/s) and $0 cash
  s.p.padProto.owned = ['dropper1', 'belt1', 'collector'];
  if (s.p.padProto.floors && s.p.padProto.floors[0]) s.p.padProto.floors[0].owned = ['dropper1', 'belt1', 'collector'];
  s.p.padProto.cash = 0;
  const offers = srv.getConveyor();
  const cheapest = offers.slice().sort((a, b) => a.cost - b.cost)[0];

  // Advance enough seconds for $10/s to cover cheapest offer
  const secsNeeded = Math.ceil(cheapest.cost / 10) + 1;
  mock.advance(secsNeeded * 1000);

  mock.clear();
  srv.handlers.roboBuy(s, { cid: cheapest.cid });
  assert.strictEqual(mock.errs.length, 0, 'settled income should pay for the robot');
  assert.strictEqual(s.p.robots.inv.length, 1);
});

check('roboEquipBest updates equipped to highest power robots', () => {
  const mock = makeMockCtx({ enabled: true });
  const srv = makeRobots(mock.ctx);
  const s = {
    p: {
      padProto: PADS.newProto(mock.ctx.now()),
      robots: {
        slots: 3,
        inv: [
          { uid: 'u1', id: 'smelter_bot', tier: 1 },
          { uid: 'u2', id: 'prism_drone', tier: 1 },
          { uid: 'u3', id: 'pixel_unit', tier: 1 },
          { uid: 'u4', id: 'omega_mech', tier: 1 },
          { uid: 'u5', id: 'forge_titan', tier: 1 },
        ],
        equipped: ['u1', 'u2', 'u3'],
      },
    },
  };
  srv.handlers.roboEquipBest(s, {});
  const res = mock.lastSent();
  assert.strictEqual(res.action, 'equipBest');
  assert.strictEqual(s.p.robots.equipped.length, 3);
  assert(s.p.robots.equipped.includes('u4'));
  assert(s.p.robots.equipped.includes('u5'));
  assert(srv.multFor(s.p, 'foundry') > 6.0);
});

check('roboMerge turns 3x Tier 1 into 1x Tier 2 and preserves equipped integrity; all:true cascades to Tier 3', () => {
  const mock = makeMockCtx({ enabled: true });
  const srv = makeRobots(mock.ctx);
  const s = {
    p: {
      padProto: PADS.newProto(mock.ctx.now()),
      robots: {
        slots: 3,
        inv: [
          { uid: 's1', id: 'smelter_bot', tier: 1 },
          { uid: 's2', id: 'smelter_bot', tier: 1 },
          { uid: 's3', id: 'smelter_bot', tier: 1 },
          { uid: 'o1', id: 'omega_mech', tier: 1 },
        ],
        equipped: ['s1', 's2', 'o1'],
      },
    },
  };

  // Targeted merge of 3x smelter_bot Tier 1 -> 1x Tier 2
  srv.handlers.roboMerge(s, { id: 'smelter_bot', tier: 1 });
  const res = mock.lastSent();
  assert.strictEqual(res.action, 'merge');
  assert.strictEqual(res.merged.length, 1);
  assert.strictEqual(res.merged[0].id, 'smelter_bot');
  assert.strictEqual(res.merged[0].tier, 2);
  assert.strictEqual(s.p.robots.inv.length, 2);
  // Equipped must contain the new Tier 2 uid and o1, and NO consumed uids
  const newUid = res.merged[0].uid;
  assert(s.p.robots.equipped.includes(newUid), 'new merged robot should replace consumed equipped slot');
  assert(s.p.robots.equipped.includes('o1'), 'unrelated equipped robot stays equipped');
  assert(!s.p.robots.equipped.includes('s1') && !s.p.robots.equipped.includes('s2') && !s.p.robots.equipped.includes('s3'));

  // Merging when < 3 fails
  mock.clear();
  srv.handlers.roboMerge(s, { id: 'smelter_bot', tier: 2 });
  assert(mock.lastErr().toLowerCase().includes('need 3'));

  // Merge All cascading: 9x prism_drone Tier 1 -> 3x Tier 2 -> 1x Tier 3
  for (let i = 0; i < 9; i++) {
    s.p.robots.inv.push({ uid: 'p' + i, id: 'prism_drone', tier: 1 });
  }
  mock.clear();
  srv.handlers.roboMerge(s, { all: true });
  const resAll = mock.lastSent();
  assert.strictEqual(resAll.action, 'merge');
  const prisms = s.p.robots.inv.filter((it) => it.id === 'prism_drone');
  assert.strictEqual(prisms.length, 1);
  assert.strictEqual(prisms[0].tier, 3);

  // Merge All when nothing is mergeable rejects
  mock.clear();
  srv.handlers.roboMerge(s, { all: true });
  assert(mock.lastErr().toLowerCase().includes('no robots'));
});

check('roboUnlockSlot unlocks slots 3 -> 12 with exact SLOT_COSTS and rejects at cap / low cash', () => {
  const mock = makeMockCtx({ enabled: true });
  const srv = makeRobots(mock.ctx);
  const s = { p: { padProto: PADS.newProto(mock.ctx.now()) } };
  s.p.padProto.cash = 100; // less than SLOT_COSTS[0] = 500

  // Insufficient cash rejected
  srv.handlers.roboUnlockSlot(s);
  assert(mock.lastErr().toLowerCase().includes('need $500'));
  assert.strictEqual(s.p.robots.slots, 3);

  // Unlock all 9 slots (3 -> 12)
  const totalCost = ROBOTS.SLOT_COSTS.reduce((a, b) => a + b, 0);
  s.p.padProto.cash = totalCost;
  for (let expected = 4; expected <= 12; expected++) {
    mock.clear();
    srv.handlers.roboUnlockSlot(s);
    const res = mock.lastSent();
    assert.strictEqual(res.action, 'unlockSlot');
    assert.strictEqual(res.unlockedSlot, expected);
    assert.strictEqual(s.p.robots.slots, expected);
  }
  assert.strictEqual(s.p.padProto.cash, 0);
  assert.strictEqual(mock.lastSent().nextSlotCost, null);

  // Rejects beyond 12
  s.p.padProto.cash = 1e9;
  mock.clear();
  srv.handlers.roboUnlockSlot(s);
  assert(mock.lastErr().toLowerCase().includes('already unlocked'));
  assert.strictEqual(s.p.robots.slots, 12);
});

check('Old-save compatibility: missing & corrupted p.robots sanitize cleanly in ensure(p)', () => {
  const mock = makeMockCtx({ enabled: true });
  const srv = makeRobots(mock.ctx);

  // 1. Old save with no p.robots field at all
  const oldPlayer = { user: 'veteran', cash: 5000 };
  srv.ensure(oldPlayer);
  assert.deepStrictEqual(oldPlayer.robots, { slots: 3, inv: [], equipped: [], cards: [], pendingDraft: null, draftsClaimed: 0, abilities: {} });

  // 2. Corrupted p.robots (bad slots, unknown robot id, out-of-range tier, duplicate/stale equipped)
  const badPlayer = {
    robots: {
      slots: 99,
      inv: [
        { uid: 'ok1', id: 'smelter_bot', tier: 5 },
        { uid: 'bad1', id: 'not_a_robot', tier: 1 },
        { uid: '', id: 'omega_mech', tier: 0 },
      ],
      equipped: ['ok1', 'ok1', 'ghost_uid'],
    },
  };
  srv.ensure(badPlayer);
  assert.strictEqual(badPlayer.robots.slots, 12);
  assert.strictEqual(badPlayer.robots.inv.length, 2);
  assert.strictEqual(badPlayer.robots.inv[0].tier, 3);
  assert(badPlayer.robots.inv[1].uid.length > 0);
  assert.strictEqual(badPlayer.robots.inv[1].tier, 1);
  assert.deepStrictEqual(badPlayer.robots.equipped, ['ok1']);
});

check('Prestige survival: resetting p.padProto preserves p.robots slots, inv, equipped, and multFor', () => {
  const mock = makeMockCtx({ enabled: true });
  const srv = makeRobots(mock.ctx);
  const p = {
    padProto: PADS.newProto(mock.ctx.now()),
    robots: {
      slots: 6,
      inv: [
        { uid: 'm1', id: 'omega_mech', tier: 2 },
        { uid: 'f1', id: 'forge_titan', tier: 1 },
      ],
      equipped: ['m1', 'f1'],
    },
  };
  const multBefore = srv.multFor(p, 'foundry');
  assert(multBefore > 8);

  // Simulate prestige / pad prototype reset
  p.padProto = PADS.newProto(mock.ctx.now() + 1000);
  srv.ensure(p);

  assert.strictEqual(p.robots.slots, 6);
  assert.strictEqual(p.robots.inv.length, 2);
  assert.deepStrictEqual(p.robots.equipped, ['m1', 'f1']);
  assert.strictEqual(srv.multFor(p, 'foundry'), multBefore);
});

console.log('\n=== 3. R49 Milestone Team Perk Card Drafts tests ===');

check('R49 pure math: 12 perk cards, cardTotals, conveyorCostFor (-50% cap), rollDraftChoices & teamMult stacking', () => {
  assert.strictEqual(ROBOTS.DRAFT_EVERY_FLOORS, 3);
  assert.strictEqual(ROBOTS.PERK_CARDS.length, 12);
  const originalCardIds = [
    'overclocked_servos', 'golden_chassis', 'bargain_circuits',
    'quantum_link', 'lucky_scanner', 'hyper_capacitors',
  ];
  for (const id of originalCardIds) {
    assert(ROBOTS.perkById(id), `missing original perk card ${id}`);
  }
  const seenCardIds = new Set();
  for (const c of ROBOTS.PERK_CARDS) {
    assert(!seenCardIds.has(c.id), `duplicate perk card ${c.id}`);
    seenCardIds.add(c.id);
    assert(c.id && c.name && c.icon && c.color && c.desc && c.effect);
    assert.strictEqual(ROBOTS.perkById(c.id), c);
  }

  const pick3 = ROBOTS.rollDraftChoices();
  assert.strictEqual(pick3.length, 3);
  assert.strictEqual(new Set(pick3).size, 3, 'draft choices must be 3 distinct cards');
  for (const id of pick3) assert(ROBOTS.perkById(id));

  // Bargain Circuits stacks -10% each, capped at -50%
  assert.strictEqual(ROBOTS.conveyorCostFor(1000, []), 1000);
  assert.strictEqual(ROBOTS.conveyorCostFor(1000, ['bargain_circuits']), 900);
  assert.strictEqual(ROBOTS.conveyorCostFor(1000, ['bargain_circuits', 'bargain_circuits']), 800);
  assert.strictEqual(ROBOTS.conveyorCostFor(1000, Array(8).fill('bargain_circuits')), 500);
  // Golden Blueprint also stacks costDiscount (-6%) cleanly with Bargain Circuits
  assert.strictEqual(ROBOTS.conveyorCostFor(1000, ['bargain_circuits', 'golden_blueprint']), 840);

  // New 6 expansion perk cards aggregate cleanly in cardTotals
  const newCards = [
    'fever_injector', 'mutation_prism', 'expedition_compass',
    'prestige_magnifier', 'overdrive_capacitor', 'golden_blueprint',
  ];
  const newCt = ROBOTS.cardTotals(newCards);
  assert.strictEqual(newCt.total, 6);
  assert.strictEqual(newCt.feverBoost, 0.15);
  assert.strictEqual(newCt.mutationBonus, 0.18);
  assert.strictEqual(newCt.expeditionBonus, 0.20);
  assert.strictEqual(newCt.abilityPower, 0.20);
  assert.strictEqual(newCt.beltSpeed, 0.18);
  assert.strictEqual(newCt.allValue, 0.25);
  assert.strictEqual(newCt.rareOdds, 0.12);
  assert.strictEqual(newCt.prestigeBonus, 0.18);
  assert.strictEqual(newCt.robotSynergy, 0.10);
  assert.strictEqual(newCt.costDiscount, 0.06);

  // teamMult applies Golden Chassis (+20%), Overclocked Servos (+15%), Hyper Capacitors (+12%), Quantum Link (+25% robot synergy)
  const baseTeam = {
    inv: [{ uid: 'r1', id: 'forge_titan', tier: 1 }], // foundry +1.75
    equipped: ['r1'],
    cards: [],
  };
  assert.strictEqual(ROBOTS.teamMult(baseTeam, 'foundry'), 2.75);
  const boostedTeam = {
    ...baseTeam,
    cards: ['golden_chassis', 'overclocked_servos', 'quantum_link', 'hyper_capacitors'],
  };
  // robotBonus = 1.75 * 1.25 = 2.1875 -> 3.1875 * 1.20 * 1.15 * 1.12 = 4.9266
  const expected = Math.round((1 + 1.75 * 1.25) * 1.20 * 1.15 * 1.12 * 10000) / 10000;
  assert.strictEqual(ROBOTS.teamMult(boostedTeam, 'foundry'), expected);
});

check('R49 server: roboDraft & roboPickCard enforce floor milestones (3, 6, 9…), discount conveyor & survive prestige', () => {
  const mock = makeMockCtx({ enabled: true });
  const srv = makeRobots(mock.ctx);
  const s = { p: { padProto: PADS.newProto(mock.ctx.now()) } };
  s.p.padProto.cash = 50000;

  // Floor 1 (unlockedFloors=1) -> cannot draft yet
  srv.handlers.roboDraft(s);
  assert(mock.lastErr().includes('Floor 3'), `expected Floor 3 requirement, got: ${mock.lastErr()}`);

  // Unlock Floor 3 -> 1 draft available!
  s.p.padProto.unlockedFloors = 3;
  mock.clear();
  srv.handlers.roboDraft(s);
  const stDraft = mock.lastSent();
  assert.strictEqual(stDraft.action, 'draft');
  assert(Array.isArray(stDraft.pendingDraft) && stDraft.pendingDraft.length === 3);
  assert.strictEqual(stDraft.draftsAvailable, 1);

  // Invalid card choice rejected
  mock.clear();
  srv.handlers.roboPickCard(s, { cardId: 'not_a_real_card' });
  assert(mock.lastErr().toLowerCase().includes('invalid'));

  // Pick a valid card from pendingDraft
  const chosenId = stDraft.pendingDraft[0];
  mock.clear();
  srv.handlers.roboPickCard(s, { cardId: chosenId });
  const stPicked = mock.lastSent();
  assert.strictEqual(stPicked.action, 'pickCard');
  assert.strictEqual(stPicked.pickedCard, chosenId);
  assert.deepStrictEqual(stPicked.cards, [chosenId]);
  assert.strictEqual(stPicked.pendingDraft, null);
  assert.strictEqual(stPicked.draftsAvailable, 0);
  assert.strictEqual(stPicked.nextDraftFloor, 6);

  // Cannot draft again until Floor 6
  mock.clear();
  srv.handlers.roboDraft(s);
  assert(mock.lastErr().includes('Floor 6'));

  // Test Bargain Circuits conveyor discount in roboBuy
  s.p.robots.cards.push('bargain_circuits', 'bargain_circuits'); // -20% robot cost
  const offersBefore = srv.getConveyor();
  const targetOffer = offersBefore[0];
  const expectedCost = Math.round(targetOffer.cost * 0.8);
  const cashBefore = s.p.padProto.cash;
  mock.clear();
  srv.handlers.roboBuy(s, { cid: targetOffer.cid });
  assert.strictEqual(mock.errs.length, 0);
  assert.strictEqual(s.p.padProto.cash, cashBefore - expectedCost, 'roboBuy must apply Bargain Circuits discount');

  // Prestige survival: resetting padProto preserves p.robots.cards & draftsClaimed
  const cardsBefore = s.p.robots.cards.slice();
  s.p.padProto = PADS.newProto(mock.ctx.now() + 5000);
  srv.ensure(s.p);
  assert.deepStrictEqual(s.p.robots.cards, cardsBefore);
  assert(srv.multFor(s.p, 'magma') >= 1, 'multFor supports new 10th-cycle themes');
});

console.log('\n=== 4. B13/T33 Active Robot Cooldown Abilities tests ===');

check('B13 pure math: ABILITIES specs, unlock reqs (equipped count & Rare+/Epic+), abilityStatus & abilityMults', () => {
  assert.deepStrictEqual(ROBOTS.ABILITY_ORDER, ['overclock', 'appraise', 'bargain']);
  assert.strictEqual(ROBOTS.ABILITIES.overclock.speedMult, 2.5);
  assert.strictEqual(ROBOTS.ABILITIES.overclock.durMs, 20000);
  assert.strictEqual(ROBOTS.ABILITIES.overclock.cdMs, 180000);
  assert.strictEqual(ROBOTS.ABILITIES.appraise.valueMult, 2.0);
  assert.strictEqual(ROBOTS.ABILITIES.appraise.durMs, 30000);
  assert.strictEqual(ROBOTS.ABILITIES.appraise.cdMs, 300000);
  assert.strictEqual(ROBOTS.ABILITIES.bargain.costMult, 0.75);
  assert.strictEqual(ROBOTS.ABILITIES.bargain.durMs, 25000);
  assert.strictEqual(ROBOTS.ABILITIES.bargain.cdMs, 420000);

  // Empty team: all locked
  const empty = ROBOTS.newRobots();
  assert.strictEqual(ROBOTS.abilityUnlocked(empty, 'overclock'), false);
  assert.strictEqual(ROBOTS.abilityUnlocked(empty, 'appraise'), false);
  assert.strictEqual(ROBOTS.abilityUnlocked(empty, 'bargain'), false);

  // 1 common equipped -> only overclock unlocked
  const oneCommon = {
    inv: [{ uid: 'c1', id: 'smelter_bot', tier: 1 }],
    equipped: ['c1'],
    abilities: {},
  };
  assert.strictEqual(ROBOTS.abilityUnlocked(oneCommon, 'overclock'), true);
  assert.strictEqual(ROBOTS.abilityUnlocked(oneCommon, 'appraise'), false);
  assert.strictEqual(ROBOTS.abilityUnlocked(oneCommon, 'bargain'), false);

  // 2 commons equipped -> overclock + appraise unlocked, bargain still locked
  const twoCommons = {
    inv: [
      { uid: 'c1', id: 'smelter_bot', tier: 1 },
      { uid: 'c2', id: 'prism_drone', tier: 1 },
    ],
    equipped: ['c1', 'c2'],
    abilities: {},
  };
  assert.strictEqual(ROBOTS.abilityUnlocked(twoCommons, 'overclock'), true);
  assert.strictEqual(ROBOTS.abilityUnlocked(twoCommons, 'appraise'), true);
  assert.strictEqual(ROBOTS.abilityUnlocked(twoCommons, 'bargain'), false);

  // 1 Rare owned (even unequipped) unlocks appraise; 1 Epic owned unlocks bargain
  const oneRare = { inv: [{ uid: 'r1', id: 'slag_hauler', tier: 1 }], equipped: [], abilities: {} };
  assert.strictEqual(ROBOTS.abilityUnlocked(oneRare, 'overclock'), false);
  assert.strictEqual(ROBOTS.abilityUnlocked(oneRare, 'appraise'), true);
  assert.strictEqual(ROBOTS.abilityUnlocked(oneRare, 'bargain'), false);

  const oneEpic = { inv: [{ uid: 'e1', id: 'glacier_mech', tier: 1 }], equipped: ['e1'], abilities: {} };
  assert.strictEqual(ROBOTS.abilityUnlocked(oneEpic, 'overclock'), true);
  assert.strictEqual(ROBOTS.abilityUnlocked(oneEpic, 'appraise'), true);
  assert.strictEqual(ROBOTS.abilityUnlocked(oneEpic, 'bargain'), true);

  // 3 commons equipped unlocks all 3
  const threeCommons = {
    inv: [
      { uid: 'c1', id: 'smelter_bot', tier: 1 },
      { uid: 'c2', id: 'prism_drone', tier: 1 },
      { uid: 'c3', id: 'pixel_unit', tier: 1 },
    ],
    equipped: ['c1', 'c2', 'c3'],
    abilities: {
      overclock: { endsAt: 20000, cdUntil: 180000, uses: 1 },
      appraise: { endsAt: 30000, cdUntil: 300000, uses: 1 },
      bargain: { endsAt: 25000, cdUntil: 420000, uses: 1 },
    },
  };
  const mActive = ROBOTS.abilityMults(threeCommons, 10000);
  assert.strictEqual(mActive.speedMult, 2.5);
  assert.strictEqual(mActive.valueMult, 2.0);
  assert.strictEqual(mActive.costMult, 0.75);
  assert.deepStrictEqual(mActive.activeIds, ['overclock', 'appraise', 'bargain']);

  const stAt10 = ROBOTS.abilityStatus(threeCommons, 10000);
  assert.strictEqual(stAt10.overclock.active, true);
  assert.strictEqual(stAt10.overclock.ready, false);
  assert.strictEqual(stAt10.overclock.remMs, 10000);
  assert.strictEqual(stAt10.overclock.cdRemMs, 170000);

  // After 25s: overclock & bargain expired, appraise still active
  const mAt26 = ROBOTS.abilityMults(threeCommons, 26000);
  assert.strictEqual(mAt26.speedMult, 1);
  assert.strictEqual(mAt26.valueMult, 2.0);
  assert.strictEqual(mAt26.costMult, 1);
  assert.deepStrictEqual(mAt26.activeIds, ['appraise']);

  // conveyorCostFor applies both card discount and bargain costMult
  assert.strictEqual(ROBOTS.conveyorCostFor(1000, ['bargain_circuits'], 0.75), 675);
});

check('B13 server: roboAbility validation, cooldown rejection, multFor boost, bargain discount & expiry', () => {
  const mock = makeMockCtx({ enabled: true });
  const srv = makeRobots(mock.ctx);
  const s = {
    p: {
      padProto: PADS.newProto(mock.ctx.now()),
      robots: {
        slots: 3,
        inv: [{ uid: 'c1', id: 'smelter_bot', tier: 1 }],
        equipped: ['c1'],
        cards: [],
        abilities: {},
      },
    },
  };
  s.p.padProto.cash = 100000;

  // Unknown ability rejected
  srv.handlers.roboAbility(s, { id: 'nope' });
  assert(mock.lastErr().toLowerCase().includes('unknown'));

  // Locked abilities rejected (only 1 common equipped)
  mock.clear();
  srv.handlers.roboAbility(s, { id: 'appraise' });
  assert(mock.lastErr().toLowerCase().includes('locked'));
  mock.clear();
  srv.handlers.roboAbility(s, { id: 'bargain' });
  assert(mock.lastErr().toLowerCase().includes('locked'));

  // Activate overclock (x2.5 speed, 20s dur / 180s CD)
  const baseFoundryMult = srv.multFor(s.p, 'foundry');
  assert.strictEqual(baseFoundryMult, 1.16);
  mock.clear();
  srv.handlers.roboAbility(s, { id: 'overclock' });
  assert.strictEqual(mock.errs.length, 0);
  const stOc = mock.lastSent();
  assert.strictEqual(stOc.t, 'roboState');
  assert.strictEqual(stOc.action, 'ability');
  assert.strictEqual(stOc.abilityId, 'overclock');
  assert.strictEqual(stOc.sfx, 'overdrive');
  assert.strictEqual(stOc.abilities.overclock.active, true);
  assert.strictEqual(stOc.abilities.overclock.uses, 1);
  assert.strictEqual(mock.toasts.length, 1);

  // multFor boosted x2.5 during active window
  const expectedOcMult = Math.round(1.16 * 2.5 * 10000) / 10000;
  assert.strictEqual(srv.multFor(s.p, 'foundry'), expectedOcMult);
  assert.strictEqual(stOc.mults.foundry, expectedOcMult);

  // Re-activating while active is rejected
  mock.clear();
  srv.handlers.roboAbility(s, { id: 'overclock' });
  assert(mock.lastErr().toLowerCase().includes('already active'));

  // Equip 2 more robots (total 3) to unlock appraise + bargain; activate appraise while overclock is still running
  s.p.robots.inv.push(
    { uid: 'c2', id: 'prism_drone', tier: 1 },
    { uid: 'c3', id: 'pixel_unit', tier: 1 }
  );
  s.p.robots.equipped.push('c2', 'c3');
  mock.advance(5000); // t + 5s (overclock still has 15s left)
  mock.clear();
  srv.handlers.roboAbility(s, { id: 'appraise' });
  assert.strictEqual(mock.errs.length, 0);
  // Both overclock (x2.5) and appraise (x2.0) stack -> x5.0
  assert.strictEqual(srv.multFor(s.p, 'foundry'), Math.round(1.16 * 2.5 * 2.0 * 10000) / 10000);

  // Advance 16s (total 21s since overclock cast): overclock expired, appraise still active
  mock.advance(16000);
  assert.strictEqual(srv.multFor(s.p, 'foundry'), Math.round(1.16 * 2.0 * 10000) / 10000);

  // Overclock still on cooldown (159s left) -> rejected
  mock.clear();
  srv.handlers.roboAbility(s, { id: 'overclock' });
  assert(mock.lastErr().toLowerCase().includes('cooldown'));

  // Activate bargain (-25% cost for 25s) and verify slot unlock, conveyor, and abilityMults(p)
  mock.clear();
  srv.handlers.roboAbility(s, { id: 'bargain' });
  assert.strictEqual(mock.errs.length, 0);
  assert.strictEqual(srv.abilityMults(s.p).costMult, 0.75);
  const stBarg = mock.lastSent();
  // Slot 4 base cost is 500 -> discounted 25% to 375
  assert.strictEqual(stBarg.nextSlotCost, 375);

  // Unlock slot #4 uses discounted cost (375)
  const cashBeforeSlot = s.p.padProto.cash;
  mock.clear();
  srv.handlers.roboUnlockSlot(s);
  assert.strictEqual(mock.errs.length, 0);
  assert.strictEqual(s.p.robots.slots, 4);
  assert.strictEqual(s.p.padProto.cash, cashBeforeSlot - 375);

  // roboBuy uses discounted cost (-25%)
  const offer = srv.getConveyor()[0];
  const expectedRoboCost = Math.round(offer.cost * 0.75);
  const cashBeforeBuy = s.p.padProto.cash;
  mock.clear();
  srv.handlers.roboBuy(s, { cid: offer.cid });
  assert.strictEqual(mock.errs.length, 0);
  assert.strictEqual(s.p.padProto.cash, cashBeforeBuy - expectedRoboCost);

  // Advance 26s: appraise (30s total from +5s = +35s, we are at +21+26 = +47s) and bargain (+21+25 = +46s) both expired
  mock.advance(26000);
  assert.strictEqual(srv.abilityMults(s.p).costMult, 1);
  assert.strictEqual(srv.abilityMults(s.p).activeIds.length, 0);
  assert.strictEqual(srv.multFor(s.p, 'foundry'), ROBOTS.teamMult(s.p.robots, 'foundry'));

  // Advance past overclock 180s CD -> overclock can be activated again (uses === 2)
  mock.advance(140000);
  mock.clear();
  srv.handlers.roboAbility(s, { id: 'overclock' });
  assert.strictEqual(mock.errs.length, 0);
  assert.strictEqual(mock.lastSent().abilities.overclock.uses, 2);
});

console.log(`\nRobot team tests: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
