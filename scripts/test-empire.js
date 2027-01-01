'use strict';
// 🏛️ Automated unit + mock-server tests for Empire Systems (B11, B16/T38, B29/T37, B32).
// Covers: 20 R&D tech nodes & prereqs, Robot Biome Expeditions (8 biomes, 15m/1h/4h, equipped/busy
// validation, early-claim & double-claim rejection, robot release), Co-Op Tower Contracts (create,
// join, max-4, solo path, 24h expiry, 6 tiered claims & anti-duplicate), Achievement Polish +35% cap,
// and old-save compatibility.
const assert = require('assert');
process.env.SOCIAL_TEST = '1';   // 🤝 FUN-E: coopContribute is test-only now (real progress comes from play)
const path = require('path');

const ROOT = path.join(__dirname, '..');
const EMPIRE = require(path.join(ROOT, 'shared', 'empire.js'));
const ROBOTS = require(path.join(ROOT, 'shared', 'robots.js'));
const makeEmpire = require(path.join(ROOT, 'empire-server.js'));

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
  let seed = opts.seed || 1337;
  const rng = opts.rng || (() => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  });
  const sent = [];
  const errs = [];
  const toasts = [];
  const ctx = {
    now: () => clock,
    rng,
    send: (s, msg) => sent.push({ pid: s && s.p ? s.p.id : null, msg }),
    err: (s, text) => errs.push({ pid: s && s.p ? s.p.id : null, text }),
    toast: (s, text, kind) => toasts.push({ pid: s && s.p ? s.p.id : null, text, kind }),
  };
  return {
    ctx,
    sent,
    errs,
    toasts,
    now: () => clock,
    advance: (ms) => { clock += ms; },
    lastSent: () => (sent.length ? sent[sent.length - 1].msg : null),
    lastErr: () => (errs.length ? errs[errs.length - 1].text : null),
    clear: () => { sent.length = 0; errs.length = 0; toasts.length = 0; },
  };
}

function makePlayer(id, extra = {}) {
  return {
    id,
    name: 'Player_' + id,
    cash: 0,
    dust: 0,
    stars: 0,
    keys: { common: 0, rare: 0, epic: 0, mythic: 0 },
    mine: { shards: 0 },
    ach: {},
    stats: { produced: {} },
    codex: { g: {}, ck: {} },
    robots: { slots: 3, inv: [], equipped: [] },
    ...extra,
  };
}

// =========================================================================
// 1. shared/empire.js pure unit tests
// =========================================================================
console.log('=== 1. shared/empire.js pure data & math tests ===');

check('R&D Tech Tree has exactly 20 unique nodes with valid DAG prereqs', () => {
  assert.strictEqual(EMPIRE.RD_NODES.length, 20);
  const ids = new Set();
  for (const n of EMPIRE.RD_NODES) {
    assert(!ids.has(n.id), `duplicate node id ${n.id}`);
    ids.add(n.id);
    assert(n.name && n.icon && n.desc, `missing metadata on ${n.id}`);
    assert(Number.isInteger(n.cost) && n.cost > 0, `bad cost on ${n.id}`);
    assert(Array.isArray(n.prereqs), `prereqs must be array on ${n.id}`);
    assert(n.effect && typeof n.effect === 'object', `missing effect on ${n.id}`);
  }
  for (const n of EMPIRE.RD_NODES) {
    for (const pre of n.prereqs) {
      assert(ids.has(pre), `missing prereq ${pre} referenced by ${n.id}`);
      assert.notStrictEqual(pre, n.id, `self-prereq on ${n.id}`);
    }
  }
  // Verify acyclic topological order exists (all 20 unlockable)
  const owned = {};
  let progress = true;
  while (progress) {
    progress = false;
    for (const n of EMPIRE.RD_NODES) {
      if (owned[n.id]) continue;
      if (EMPIRE.rdCanBuy(owned, n.id, 999999).ok) {
        owned[n.id] = true;
        progress = true;
      }
    }
  }
  assert.strictEqual(Object.keys(owned).length, 20, 'all 20 R&D nodes must be reachable');
});

check('codexSampleBudget computes samples from produced ores, codex, bonus, minus spent', () => {
  const p = makePlayer('s1', {
    stats: { produced: { iron: 500, gold: 250 } }, // 750 / 25 = 30
    codex: { g: { iron: 1, gold: 1 }, ck: { p1: 1 } }, // 2*5 + 1*10 = 20
    empire: { ...EMPIRE.newEmpire(), bonusSamples: 15, samplesSpent: 20 },
  });
  const b = EMPIRE.codexSampleBudget(p);
  assert.strictEqual(b.earned, 30 + 20 + 15);
  assert.strictEqual(b.spent, 20);
  assert.strictEqual(b.available, 45);
});

check('Expeditions define 8 exotic biomes (valid keys, ascending power/rewards) and 3 durations (15m / 1h / 4h)', () => {
  assert.strictEqual(EMPIRE.BIOMES.length, 8);
  const names = EMPIRE.BIOMES.map((b) => b.id);
  assert.deepStrictEqual(names, [
    'magma_caverns', 'aether_peaks', 'cryo_trench', 'void_sector',
    'solar', 'biolume_abyss', 'clockwork_nexus', 'quantum_rift',
  ]);
  const validKeys = new Set(['common', 'rare', 'legendary']);
  for (let i = 0; i < EMPIRE.BIOMES.length; i++) {
    const b = EMPIRE.BIOMES[i];
    assert(validKeys.has(b.keyKind), `invalid keyKind ${b.keyKind} on biome ${b.id}`);
    if (i > 0) {
      const prev = EMPIRE.BIOMES[i - 1];
      assert(b.minPower > prev.minPower, `${b.id} minPower must exceed ${prev.id}`);
      assert(b.baseCash > prev.baseCash, `${b.id} baseCash must exceed ${prev.id}`);
      assert(b.baseShards > prev.baseShards, `${b.id} baseShards must exceed ${prev.id}`);
      assert(b.baseDust > prev.baseDust, `${b.id} baseDust must exceed ${prev.id}`);
      assert(b.baseRobotXp > prev.baseRobotXp, `${b.id} baseRobotXp must exceed ${prev.id}`);
    }
  }
  assert.deepStrictEqual(EMPIRE.EXPEDITION_DURATION_KEYS, ['15m', '1h', '4h']);
  assert.strictEqual(EMPIRE.EXPEDITION_DURATIONS['15m'].ms, 15 * 60 * 1000);
  assert.strictEqual(EMPIRE.EXPEDITION_DURATIONS['1h'].ms, 60 * 60 * 1000);
  assert.strictEqual(EMPIRE.EXPEDITION_DURATIONS['4h'].ms, 4 * 60 * 60 * 1000);
});

check('calcExpeditionRewards scales with biome, duration, and teamPower deterministically', () => {
  const fixedRng = () => 0.5;
  const r15 = EMPIRE.calcExpeditionRewards('magma_caverns', '15m', 0.5, fixedRng);
  const r4h = EMPIRE.calcExpeditionRewards('magma_caverns', '4h', 0.5, fixedRng);
  const rVoid = EMPIRE.calcExpeditionRewards('void_sector', '4h', 3.0, fixedRng);
  const rQuantum = EMPIRE.calcExpeditionRewards('quantum_rift', '4h', 25.0, fixedRng);
  assert(r4h.cash > r15.cash * 10, '4h should pay substantially more cash than 15m');
  assert(rVoid.shards > r4h.shards, 'void sector should pay more shards than magma');
  assert(rVoid.robotXp > r15.robotXp, 'void 4h should award more Robot XP');
  assert.strictEqual(rVoid.keyKind, 'legendary');
  assert(rQuantum.cash > rVoid.cash * 10, 'quantum_rift should pay far more cash than void_sector');
  assert(rQuantum.dust > rVoid.dust * 10, 'quantum_rift should pay far more dust than void_sector');
  assert.strictEqual(rQuantum.keyKind, 'legendary');
});

check('B11 Achievement Polish Multiplier scales cleanly and caps strictly at +35% (1.35)', () => {
  assert.strictEqual(EMPIRE.polishMult(0), 1.0);
  assert.strictEqual(EMPIRE.polishMult(-5), 1.0);
  assert.strictEqual(EMPIRE.polishMult(null), 1.0);
  assert.strictEqual(EMPIRE.polishMult(10), 1.05);
  assert.strictEqual(EMPIRE.polishMult(40), 1.20);
  assert.strictEqual(EMPIRE.polishMult(70), 1.35);
  assert.strictEqual(EMPIRE.polishMult(999), 1.35);
  assert.strictEqual(EMPIRE.polishBonus(999), 0.35);
  // Supports p.ach object map as well
  assert.strictEqual(EMPIRE.polishMult({ mined: 4, floors: 6, quests: 10 }), 1.10);
  assert.strictEqual(EMPIRE.polishMult({ a: 50, b: 50 }), 1.35);
});

check('Co-Op tiers define 24h duration, max 4 players, solo path, and 6 ascending milestones', () => {
  assert.strictEqual(EMPIRE.COOP_DURATION_MS, 24 * 60 * 60 * 1000);
  assert.strictEqual(EMPIRE.COOP_MAX_PLAYERS, 4);
  for (const tid of EMPIRE.COOP_TIER_IDS) {
    const t = EMPIRE.coopTierById(tid);
    assert(t, `missing tier ${tid}`);
    assert.strictEqual(t.milestones.length, 6);
    for (let i = 0; i < t.milestones.length; i++) {
      assert.strictEqual(t.milestones[i].idx, i);
      if (i > 0) {
        assert(t.milestones[i - 1].target < t.milestones[i].target, `${tid} milestone ${i} target must ascend`);
        assert(t.milestones[i - 1].rewards.dust < t.milestones[i].rewards.dust, `${tid} milestone ${i} dust must ascend`);
        assert(t.milestones[i - 1].rewards.stars < t.milestones[i].rewards.stars, `${tid} milestone ${i} stars must ascend`);
      }
    }
    assert.strictEqual(t.milestones[5].target, t.goal);
  }
  assert.strictEqual(EMPIRE.coopTierById('solo').solo, true);
  assert.strictEqual(EMPIRE.coopTierById('solo').maxPlayers, 1);
  assert.strictEqual(EMPIRE.coopTierById('bronze').maxPlayers, 4);
});

// =========================================================================
// 2. empire-server.js mock-server tests
// =========================================================================
console.log('\n=== 2. empire-server.js R&D, Expeditions, Co-Op & Old-Save tests ===');

check('Old-save compatibility: ensure(p) initializes missing and sanitizes corrupt p.empire', () => {
  const m = makeMockCtx();
  const emp = makeEmpire(m.ctx);

  const legacy = { id: 'old1', name: 'OldSave' };
  emp.ensure(legacy);
  assert(legacy.empire && typeof legacy.empire === 'object');
  assert.deepStrictEqual(legacy.empire.rd, {});
  assert.strictEqual(legacy.empire.samplesSpent, 0);
  assert.deepStrictEqual(legacy.empire.expeditions, []);
  assert.strictEqual(legacy.empire.coopId, null);

  const corrupt = {
    id: 'bad1',
    empire: {
      rd: { turbo_elevator: true, fake_node: true, vip_magnet: false },
      samplesSpent: -10,
      bonusSamples: 'NaN',
      expeditions: [{ bad: true }, null],
      expCompleted: -5,
      coopId: '  ab12cd  ',
    },
  };
  emp.ensure(corrupt);
  assert.deepStrictEqual(corrupt.empire.rd, { turbo_elevator: true });
  assert.strictEqual(corrupt.empire.samplesSpent, 0);
  assert.strictEqual(corrupt.empire.bonusSamples, 0);
  assert.deepStrictEqual(corrupt.empire.expeditions, []);
  assert.strictEqual(corrupt.empire.expCompleted, 0);
  assert.strictEqual(corrupt.empire.coopId, 'AB12CD');
});

check('R&D Tech Tree: prereq gating, sample deduction, anti-duplicate, and full 20-node purchase', () => {
  const m = makeMockCtx();
  const emp = makeEmpire(m.ctx);
  const p = makePlayer('rd1');
  const s = { p };
  emp.ensure(p);

  // Insufficient samples on tier-1 node
  emp.handlers.rdBuy(s, { id: 'turbo_elevator' });
  assert(m.lastErr().includes('Not enough'), 'should reject insufficient samples');
  assert(!p.empire.rd.turbo_elevator);

  // Give plenty of samples via produced ores + bonus
  p.stats.produced = { iron: 50000 }; // 2000 samples
  p.empire.bonusSamples = 2000;       // total 4000 samples

  // Missing prerequisite on capstone & new Tier-4 nodes
  m.clear();
  emp.handlers.rdBuy(s, { id: 'global_value_lab' });
  assert(m.lastErr().includes('prerequisite'), 'should reject missing prereqs');
  m.clear();
  emp.handlers.rdBuy(s, { id: 'guild_banner' });
  assert(m.lastErr().includes('prerequisite'), 'should reject missing prereqs on guild_banner');

  // Unknown node
  m.clear();
  emp.handlers.rdBuy(s, { id: 'nonexistent_tech' });
  assert(m.lastErr().includes('Unknown'), 'should reject unknown node');

  // Buy all 20 nodes in valid topological order
  const order = [
    'turbo_elevator',
    'drone_radar',
    'vip_magnet',
    'auto_collector_eff',
    'robot_merge_discount',
    'mine_scanner_range',
    'basement_scrap_bonus',
    'purr_synergy_boost',
    'prestige_headstart',
    'global_value_lab',
    'fever_amplifier',
    'spin_forge',
    'vault_interest',
    'auto_drill_oc',
    'mutation_catalyst',
    'mastery_accelerator',
    'mythic_radar',
    'skyline_beacon',
    'pity_shaver',
    'guild_banner',
  ];
  let expectedSpent = 0;
  for (const id of order) {
    m.clear();
    emp.handlers.rdBuy(s, { id });
    assert.strictEqual(m.errs.length, 0, `expected no error buying ${id}, got ${m.lastErr()}`);
    assert.strictEqual(p.empire.rd[id], true);
    expectedSpent += EMPIRE.rdNodeById(id).cost;
  }
  assert.strictEqual(p.empire.samplesSpent, expectedSpent);

  // Reject duplicate buy
  m.clear();
  emp.handlers.rdBuy(s, { id: 'turbo_elevator' });
  assert(m.lastErr().includes('already researched'));

  // Verify aggregated effects across all 20 nodes
  const fx = emp.rdEffects(p);
  assert.strictEqual(fx.elevatorSpeedMult, 1.35);
  assert.strictEqual(fx.refocusCostMult, 0.5, 'Turbo Elevator halves focus/way changes');
  assert(Math.abs(fx.padIncomeMult - 1.05 * 1.10) < 1e-9, 'Auto-Collector + Skyline Beacon pad income');
  assert.strictEqual(fx.mergeCashDiscount, 0.20);
  assert(Math.abs(fx.expeditionSpeedMult - 1.15 * 1.15) < 1e-9, 'Robot Merge Discount + Skyline Beacon exp speed');
  assert(Math.abs(fx.globalValueMult - 1.15 * 1.10) < 1e-9, 'Global Value Lab + Guild Banner global value');
  assert.strictEqual(fx.prestigeStartCashMult, 2.0);
  assert.strictEqual(fx.feverDurationMult, 1.25);
  assert.strictEqual(fx.feverPayoutMult, 1.15);
  assert.strictEqual(fx.bonusDailySpins, 1);
  assert.strictEqual(fx.wheelRewardMult, 1.15);
  assert.strictEqual(fx.offlineCapMult, 1.20);
  assert.strictEqual(fx.vaultYieldMult, 1.10);
  assert.strictEqual(fx.autoDrillSpeedMult, 1.25);
  assert(Math.abs(fx.mineShardBonus - 0.22) < 1e-9);
  assert.strictEqual(fx.mutationChanceBonus, 0.20);
  assert.strictEqual(fx.masteryXpMult, 1.30);
  assert.strictEqual(fx.mythicLuckMult, 1.25);
  assert.strictEqual(fx.pityThresholdMult, 0.85);
  assert.strictEqual(fx.coopCreditMult, 1.20);
});

check('Expeditions: blocks equipped/missing/busy robots, blocks early & double claim, frees robots on claim', () => {
  const m = makeMockCtx();
  const emp = makeEmpire(m.ctx);
  const p = makePlayer('exp1', {
    robots: {
      slots: 3,
      inv: [
        { uid: 'r_eq',    id: 'forge_titan',   tier: 2 }, // equipped
        { uid: 'r_spare1', id: 'smelter_bot',  tier: 1 }, // power 0.16
        { uid: 'r_spare2', id: 'glacier_mech', tier: 2 }, // power 1.44
      ],
      equipped: ['r_eq'],
    },
  });
  const s = { p };
  emp.ensure(p);

  // Cannot send equipped robot
  emp.handlers.expStart(s, { biomeId: 'magma_caverns', durationKey: '15m', robotUids: ['r_eq'] });
  assert(m.lastErr().includes('Equipped'), 'must reject equipped robot');

  // Cannot send nonexistent robot
  m.clear();
  emp.handlers.expStart(s, { biomeId: 'magma_caverns', durationKey: '15m', robotUids: ['r_ghost'] });
  assert(m.lastErr().includes('not found'), 'must reject unknown robot');

  // Cannot send duplicate UIDs
  m.clear();
  emp.handlers.expStart(s, { biomeId: 'magma_caverns', durationKey: '15m', robotUids: ['r_spare1', 'r_spare1'] });
  assert(m.lastErr().includes('Duplicate'), 'must reject duplicate robot uid');

  // Cannot enter Void Sector with too-low team power (0.16 < 2.50)
  m.clear();
  emp.handlers.expStart(s, { biomeId: 'void_sector', durationKey: '15m', robotUids: ['r_spare1'] });
  assert(m.lastErr().includes('requires at least'), 'must enforce biome minPower');

  // Start valid 15m Magma Caverns expedition with r_spare1
  m.clear();
  emp.handlers.expStart(s, { biomeId: 'magma_caverns', durationKey: '15m', robotUids: ['r_spare1'] });
  assert.strictEqual(m.errs.length, 0, `unexpected error: ${m.lastErr()}`);
  const expId = m.lastSent().startedExpId;
  assert(expId, 'should return startedExpId');
  assert.strictEqual(p.empire.expeditions.length, 1);

  // Cannot send r_spare1 on a second expedition while busy
  m.clear();
  emp.handlers.expStart(s, { biomeId: 'magma_caverns', durationKey: '15m', robotUids: ['r_spare1'] });
  assert(m.lastErr().includes('already on an expedition'), 'must block busy robot');

  // Cannot claim early (after 10 minutes)
  m.advance(10 * 60 * 1000);
  m.clear();
  emp.handlers.expClaim(s, { expId });
  assert(m.lastErr().includes('in progress'), 'must reject early claim');

  // Advance past 15m and claim
  m.advance(5 * 60 * 1000);
  m.clear();
  emp.handlers.expClaim(s, { expId });
  assert.strictEqual(m.errs.length, 0, `unexpected claim error: ${m.lastErr()}`);
  assert(p.cash > 0, 'cash should be awarded');
  assert(p.mine.shards > 0, 'shards should be awarded to p.mine.shards');
  assert(p.dust > 0, 'dust should be awarded');
  assert(p.robots.inv[1].xp > 0, 'participating robot should receive XP');
  assert.strictEqual(p.empire.expCompleted, 1);
  assert.strictEqual(p.empire.expeditions.length, 0, 'completed expedition removed');

  // Cannot double-claim
  const cashBefore = p.cash;
  m.clear();
  emp.handlers.expClaim(s, { expId });
  assert(m.lastErr().includes('already claimed'), 'must reject double claim');
  assert.strictEqual(p.cash, cashBefore, 'no extra cash on double claim');

  // Robot r_spare1 is now freed and can be sent again!
  m.clear();
  emp.handlers.expStart(s, { biomeId: 'cryo_trench', durationKey: '1h', robotUids: ['r_spare1', 'r_spare2'] });
  assert.strictEqual(m.errs.length, 0, `freed robot should be reusable, got ${m.lastErr()}`);
  assert.strictEqual(p.empire.expeditions.length, 1);
});

check('FUN-I: the preview matches what a claim pays (±8%), scales with income and mine rank; me.exp counts trips', () => {
  let t = 1e12; const rate = 1e6, mk = makeEmpire({ now: () => t, rng: () => 0.5, send() {}, err(s, x) { throw new Error(x); }, toast() {}, giveKey() {}, rankCost: () => 50000, rewardCash: (p, f, secs) => Math.round(Math.max(f, rate * secs)) });
  for (const b of EMPIRE.BIOMES) {
    const p = { id: 'x', cash: 0, dust: 0, mine: { shards: 0 }, robots: { equipped: [], inv: [1, 2, 3, 4].map((i) => ({ uid: 'q' + i, id: 'omega_mech', tier: 3 })) } }, s = { p };
    mk.handlers.expStart(s, { biomeId: b.id, durationKey: '1h', robotUids: ['q1', 'q2', 'q3', 'q4'] }); const ex = p.empire.expeditions[0], pv = EMPIRE.expeditionPreview(b.id, '1h', ex.teamPower, 50000);
    assert.strictEqual(mk.meOf(p).n, 1); assert.strictEqual(mk.meOf(p).ready, 0); t += 3600e3; assert.strictEqual(mk.meOf(p).ready, 1);
    mk.handlers.expClaim(s, { expId: ex.expId }); assert.ok(Math.abs(p.cash / (rate * pv.cashSecs) - 1) < 0.01, b.id + ' cash'); assert.ok(Math.abs(p.mine.shards / pv.shards - 1) < 0.02, b.id + ' shards ' + p.mine.shards + ' ' + pv.shards); assert.ok(Math.abs(p.dust / pv.dust - 1) < 0.02);
  }
});

check('R&D robot_merge_discount shortens expedition duration by 15% speed boost', () => {
  const m = makeMockCtx();
  const emp = makeEmpire(m.ctx);
  const p = makePlayer('rdexp', {
    robots: { slots: 3, inv: [{ uid: 'b1', id: 'smelter_bot', tier: 1 }], equipped: [] },
  });
  const s = { p };
  emp.ensure(p);
  p.empire.rd.drone_radar = true;
  p.empire.rd.robot_merge_discount = true;

  emp.handlers.expStart(s, { biomeId: 'magma_caverns', durationKey: '1h', robotUids: ['b1'] });
  const ex = p.empire.expeditions[0];
  const expectedMs = Math.round((60 * 60 * 1000) / 1.15);
  assert.strictEqual(ex.endsAt - ex.startedAt, expectedMs);
});

check('Co-Op Contracts: create, join up to 4 (reject 5th), contribute, tiered claim & anti-duplicate', () => {
  const m = makeMockCtx();
  const emp = makeEmpire(m.ctx);

  const players = [1, 2, 3, 4, 5].map((i) => makePlayer('p' + i));
  const sessions = players.map((p) => ({ p }));

  // p1 creates Bronze contract
  emp.handlers.coopCreate(sessions[0], { tier: 'bronze' });
  assert.strictEqual(m.errs.length, 0);
  const code = m.lastSent().createdCoop;
  assert(code && code.length === 6);

  // p2, p3, p4 join (total 4)
  for (let i = 1; i <= 3; i++) {
    m.clear();
    emp.handlers.coopJoin(sessions[i], { code });
    assert.strictEqual(m.errs.length, 0, `p${i + 1} join failed: ${m.lastErr()}`);
  }

  // p5 is rejected (max 4 players)
  m.clear();
  emp.handlers.coopJoin(sessions[4], { code });
  assert(m.lastErr().includes('full'), '5th player must be rejected');

  // Duplicate join rejected
  m.clear();
  emp.handlers.coopJoin(sessions[1], { code });
  assert(m.lastErr().includes('already in this'), 'duplicate join must be rejected');

  // Cannot claim tier 0 before target (3000)
  m.clear();
  emp.handlers.coopClaim(sessions[0], { tierIdx: 0 });
  assert(m.lastErr().includes('not yet reached'));

  // p1 contributes 10000 (unlocks tiers 0..2), p2 contributes 20000 (total 30000: unlocks all 6 tiers)
  m.clear();
  emp.handlers.coopContribute(sessions[0], { amount: 10000 });
  emp.handlers.coopContribute(sessions[1], { amount: 20000 });
  assert.strictEqual(emp.getContract(code).progress, 30000);

  // p1 claims all 6 tiers
  for (let tierIdx = 0; tierIdx < 6; tierIdx++) {
    m.clear();
    emp.handlers.coopClaim(sessions[0], { tierIdx });
    assert.strictEqual(m.errs.length, 0, `p1 tier ${tierIdx} claim failed: ${m.lastErr()}`);
  }
  assert.strictEqual(players[0].keys.common, 1);
  assert.strictEqual(players[0].keys.rare, 1 + 3);
  assert.strictEqual(players[0].keys.legendary, 1 + 2 + 3);
  assert.strictEqual(players[0].dust, 25 + 50 + 90 + 140 + 210 + 310);
  assert.strictEqual(players[0].stars, 0 + 1 + 3 + 5 + 8 + 12);

  // Out-of-bounds tier 6 rejected
  m.clear();
  emp.handlers.coopClaim(sessions[0], { tierIdx: 6 });
  assert(m.lastErr().includes('Invalid milestone'), 'tierIdx 6 must be rejected');

  // Anti-duplicate: p1 cannot claim tier 0 again
  const p1Dust = players[0].dust;
  m.clear();
  emp.handlers.coopClaim(sessions[0], { tierIdx: 0 });
  assert(m.lastErr().includes('already claimed'));
  assert.strictEqual(players[0].dust, p1Dust);

  // p2 can independently claim tier 5 (the 6th tier)
  m.clear();
  emp.handlers.coopClaim(sessions[1], { tierIdx: 5 });
  assert.strictEqual(m.errs.length, 0);
  assert.strictEqual(players[1].stars, 12);
  assert.strictEqual(players[1].dust, 310);
  assert.strictEqual(players[1].keys.legendary, 3);
});

check('Co-Op Solo Path: blocks external joins, completes all 6 tiers solo, respects 24h expiry', () => {
  const m = makeMockCtx();
  const emp = makeEmpire(m.ctx);
  const soloP = makePlayer('solo1');
  const otherP = makePlayer('other1');
  const sSolo = { p: soloP };
  const sOther = { p: otherP };

  emp.handlers.coopCreate(sSolo, { tier: 'solo' });
  const code = m.lastSent().createdCoop;
  assert.strictEqual(emp.getContract(code).solo, true);

  // Other player cannot join solo contract
  m.clear();
  emp.handlers.coopJoin(sOther, { code });
  assert(m.lastErr().includes('solo contract'));

  // Solo player contributes full 10500 goal and claims tier 2 & tier 5
  m.clear();
  emp.handlers.coopContribute(sSolo, { amount: 10500 });
  emp.handlers.coopClaim(sSolo, { tierIdx: 2 });
  assert.strictEqual(m.errs.length, 0);
  assert.strictEqual(soloP.stars, 2);
  assert.strictEqual(soloP.keys.rare, 2);
  emp.handlers.coopClaim(sSolo, { tierIdx: 5 });
  assert.strictEqual(m.errs.length, 0);
  assert.strictEqual(soloP.stars, 2 + 8);
  assert.strictEqual(soloP.keys.legendary, 2);

  // Advance 24h -> contract expires, further contributions rejected, but player can start a new contract
  m.advance(EMPIRE.COOP_DURATION_MS + 1000);
  m.clear();
  emp.handlers.coopContribute(sSolo, { amount: 100 });
  assert(m.lastErr().includes('expired'));

  m.clear();
  emp.handlers.coopCreate(sSolo, { tier: 'solo' });
  assert.strictEqual(m.errs.length, 0, 'should allow creating a new contract after expiry');
  assert.notStrictEqual(m.lastSent().createdCoop, code);
});

check('New high-tier biomes (quantum_rift) & new R&D effects (mastery_accelerator, guild_banner) work end-to-end', () => {
  const m = makeMockCtx();
  const emp = makeEmpire(m.ctx);
  const p = makePlayer('hi1', {
    robots: {
      slots: 3,
      inv: [
        { uid: 'm1', id: 'omega_mech', tier: 3 },       // 11.52
        { uid: 'm2', id: 'singularity_core', tier: 3 }, // 13.44 -> total 24.96 >= 22.00
      ],
      equipped: [],
    },
  });
  const s = { p };
  emp.ensure(p);

  // Send to Quantum Singularity with mastery_accelerator owned
  p.empire.rd.mastery_accelerator = true;
  emp.handlers.expStart(s, { biomeId: 'quantum_rift', durationKey: '15m', robotUids: ['m1', 'm2'] });
  assert.strictEqual(m.errs.length, 0, `quantum_rift start failed: ${m.lastErr()}`);
  const expId = m.lastSent().startedExpId;
  m.advance(15 * 60 * 1000);
  m.clear();
  emp.handlers.expClaim(s, { expId });
  assert.strictEqual(m.errs.length, 0, `quantum_rift claim failed: ${m.lastErr()}`);
  assert(p.cash > 0 && p.dust > 0 && p.mine.shards > 0, 'quantum_rift rewards awarded');
  assert(p.robots.inv[0].xp > 0 && p.robots.inv[1].xp > 0, 'quantum_rift XP awarded');

  // Verify guild_banner boosts coopCredit by +20%
  p.empire.rd.guild_banner = true;
  m.clear();
  emp.handlers.coopCreate(s, { tier: 'solo' });
  const res = emp.coopCredit(p, 1000);
  assert(res && res.ct.progress === 1200, `expected 1200 with guild_banner +20%, got ${res && res.ct.progress}`);
  assert.deepStrictEqual(res.crossed, [0], 'should cross tier 0 (1050) with boosted credit');
});

check('empireState reports polishMult, samples, rdEffects, expeditions, and coop cleanly', () => {
  const m = makeMockCtx();
  const emp = makeEmpire(m.ctx);
  const p = makePlayer('st1', { ach: { floors: 10, mined: 10 } }); // 20 tiers -> +10% -> 1.10
  const s = { p };
  emp.handlers.empireState(s);
  const msg = m.lastSent();
  assert.strictEqual(msg.t, 'empireState');
  assert.strictEqual(msg.polishMult, 1.10);
  assert.strictEqual(msg.achCount, 20);
  assert.strictEqual(emp.polishMult(p), 1.10);
});

// FUN-F: robots away on an Expedition can't be merged or equipped; R&D Robot Merge Discount cuts slot fees by 20%.
{
  const makeRobots = require(path.join(ROOT, 'robots-server.js'));
  const out = [];
  const rb = makeRobots({ send: (s, m) => out.push(m), err: (s, t) => out.push({ err: t }), toast: () => {} });
  const mk = () => { const p = { cash: 0, robots: ROBOTS.newRobots(), empire: { expeditions: [], rd: {} } }; rb.ensure(p); return p; };
  const id = ROBOTS.CATALOG[0].id;
  check('FUN-F: robots on an expedition are not merged', () => {
    const p = mk(); p.robots.inv = [1, 2, 3].map((n) => ({ uid: 'u' + n, id, tier: 1 })); p.robots.equipped = [];
    p.empire.expeditions.push({ expId: 'e1', robotUids: ['u1'], claimed: false });
    rb.handlers.roboMerge({ p }, { id, tier: 1 });
    assert.strictEqual(p.robots.inv.length, 3, 'busy robot was merged');
    rb.handlers.roboMerge({ p }, { all: true });
    assert.strictEqual(p.robots.inv.length, 3, 'merge-all consumed a busy robot');
    p.empire.expeditions[0].claimed = true; rb.handlers.roboMerge({ p }, { id, tier: 1 });
    assert.strictEqual(p.robots.inv.length, 1, 'merge works once the expedition is over');
  });
  check('FUN-F: Equip Best skips robots on an expedition', () => {
    const p = mk(); p.robots.inv = [{ uid: 'a', id, tier: 3 }, { uid: 'b', id, tier: 1 }]; p.robots.equipped = [];
    p.empire.expeditions.push({ expId: 'e2', robotUids: ['a'], claimed: false });
    rb.handlers.roboEquipBest({ p }, {});
    assert.ok(!p.robots.equipped.includes('a'), 'busy robot equipped');
  });
  check('FUN-F: Robot Merge Discount node cuts the slot fee by 20%', () => {
    const p1 = mk(), p2 = mk(); p2.empire.rd = { drone_radar: true, robot_merge_discount: true };
    p1.padProto = null; p2.padProto = null; rb.ensure(p1); rb.ensure(p2);
    const big = 1e15; p1.padProto = require(path.join(ROOT, 'shared', 'pads.js')).newProto(Date.now()); p2.padProto = require(path.join(ROOT, 'shared', 'pads.js')).newProto(Date.now());
    p1.padProto.cash = big; p2.padProto.cash = big;
    rb.handlers.roboUnlockSlot({ p: p1 }); rb.handlers.roboUnlockSlot({ p: p2 });
    const c1 = big - p1.padProto.cash, c2 = big - p2.padProto.cash;
    assert.ok(c1 > 0 && Math.abs(c2 - c1 * 0.8) <= 1, `fees ${c1} vs ${c2}`);
  });
}
console.log(`\nDone: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
