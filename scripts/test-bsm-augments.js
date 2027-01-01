'use strict';
// 🎯 Automated unit + mock-server tests for Basement Time-Warpers Depth (R52, R53, B43).
// Covers: all 12 gun augments, 3-slot equip cap, Tactical Core boss drops, Orbital Tactical Strike
// charge & 45s cooldown validation, Deployable Auto-Turret 10 tiers & toggle, active-play +50% bonus,
// and old-save compatibility.
const assert = require('assert');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const BSM_AUG = require(path.join(ROOT, 'shared', 'bsm-augments.js'));
const makeBsmAugments = require(path.join(ROOT, 'bsm-augments-server.js'));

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
  const ctx = {
    now: () => clock,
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
    advance: (ms) => { clock += ms; },
    lastSent: () => sent[sent.length - 1],
    lastErr: () => errs[errs.length - 1],
    clear: () => { sent.length = 0; errs.length = 0; toasts.length = 0; },
  };
}

console.log('=== 1. shared/bsm-augments.js pure data & helper tests ===');

check('Defines all 12 behavior-changing gun augments with exact specs', () => {
  const expectedIds = [
    'pierce', 'ricochet', 'chain', 'homing', 'cryo', 'splash',
    'vampiric', 'shatter', 'overcharge', 'gravity', 'venom', 'rail_echo',
  ];
  assert.deepStrictEqual(BSM_AUG.AUGMENT_IDS, expectedIds);
  assert.strictEqual(BSM_AUG.AUGMENT_LIST.length, 12);
  assert.strictEqual(BSM_AUG.MAX_EQUIPPED, 3);

  assert.strictEqual(BSM_AUG.AUGMENTS.pierce.effect.pierce, 2);
  assert.strictEqual(BSM_AUG.AUGMENTS.ricochet.effect.ricochet, 1);
  assert.strictEqual(BSM_AUG.AUGMENTS.ricochet.effect.ricochetDmg, 0.65);
  assert.strictEqual(BSM_AUG.AUGMENTS.chain.effect.chainTargets, 2);
  assert.strictEqual(BSM_AUG.AUGMENTS.chain.effect.chainDmg, 0.5);
  assert.strictEqual(BSM_AUG.AUGMENTS.homing.effect.homingRadius, 3);
  assert.strictEqual(BSM_AUG.AUGMENTS.cryo.effect.slowPct, 0.35);
  assert.strictEqual(BSM_AUG.AUGMENTS.cryo.effect.slowMs, 2500);
  assert.strictEqual(BSM_AUG.AUGMENTS.splash.effect.splashPct, 0.4);
  assert.strictEqual(BSM_AUG.AUGMENTS.splash.effect.splashRadius, 2.2);

  assert.strictEqual(BSM_AUG.AUGMENTS.vampiric.effect.vampiricHealPct, 0.04);
  assert.strictEqual(BSM_AUG.AUGMENTS.shatter.effect.critChanceBonus, 0.25);
  assert.strictEqual(BSM_AUG.AUGMENTS.shatter.effect.critDmgBonus, 0.4);
  assert.strictEqual(BSM_AUG.AUGMENTS.overcharge.effect.fireRateBonus, 0.22);
  assert.strictEqual(BSM_AUG.AUGMENTS.gravity.effect.gravityPullRadius, 3.5);
  assert.strictEqual(BSM_AUG.AUGMENTS.venom.effect.venomDotPct, 0.3);
  assert.strictEqual(BSM_AUG.AUGMENTS.venom.effect.venomDotMs, 3000);
  assert.strictEqual(BSM_AUG.AUGMENTS.rail_echo.effect.echoChance, 0.3);

  for (const id of expectedIds) {
    const a = BSM_AUG.AUGMENTS[id];
    assert(a.name && a.icon && a.desc && a.cost > 0, `augment ${id} missing metadata`);
  }
});

check('STRIKE and TURRET specs match R52/R53/B43 + 10-tier expansion requirements', () => {
  assert.strictEqual(BSM_AUG.STRIKE.killsToCharge, 25);
  assert.strictEqual(BSM_AUG.STRIKE.cooldownMs, 45000);
  assert.strictEqual(BSM_AUG.STRIKE.normalDmgPct, 0.6);
  assert.strictEqual(BSM_AUG.STRIKE.bossDmgPct, 0.25);

  assert.strictEqual(BSM_AUG.TURRET.maxTier, 10);
  assert.strictEqual(BSM_AUG.TURRET.tiers.length, 10);
  assert.strictEqual(BSM_AUG.TURRET.activeBonusPct, 0.5);
  assert.strictEqual(BSM_AUG.TURRET.activeBonusMult, 1.5);

  for (let i = 1; i < BSM_AUG.TURRET.tiers.length; i++) {
    const prev = BSM_AUG.TURRET.tiers[i - 1];
    const cur = BSM_AUG.TURRET.tiers[i];
    assert(cur.scrapCost > prev.scrapCost, 'turret scrap costs must ascend');
    assert(cur.coreCost > prev.coreCost, 'turret core costs must ascend');
    assert(cur.fireRate > prev.fireRate, 'turret fireRate must ascend');
    assert(cur.dmgMult > prev.dmgMult, 'turret dmgMult must ascend');
    assert(cur.range > prev.range, 'turret range must ascend');
  }
});

check('newBsmAug() returns clean default state', () => {
  const a = BSM_AUG.newBsmAug();
  assert.strictEqual(a.cores, 0);
  assert.deepStrictEqual(a.owned, []);
  assert.deepStrictEqual(a.equipped, []);
  assert.strictEqual(a.strikeCharge, 0);
  assert.strictEqual(a.strikeKills, 0);
  assert.strictEqual(a.strikeLastAt, 0);
  assert.strictEqual(a.turretTier, 0);
  assert.strictEqual(a.turretOn, false);
});

check('activeAugEffects() aggregates all 12 augments, enforces 3-slot cap, ignores unowned', () => {
  const empty = BSM_AUG.activeAugEffects(BSM_AUG.newBsmAug());
  assert.strictEqual(empty.pierce, 0);
  assert.strictEqual(empty.ricochet, 0);
  assert.strictEqual(empty.chainTargets, 0);
  assert.strictEqual(empty.homingRadius, 0);
  assert.strictEqual(empty.slowPct, 0);
  assert.strictEqual(empty.splashPct, 0);
  assert.strictEqual(empty.vampiricHealPct, 0);
  assert.strictEqual(empty.critChanceBonus, 0);
  assert.strictEqual(empty.critDmgBonus, 0);
  assert.strictEqual(empty.fireRateBonus, 0);
  assert.strictEqual(empty.gravityPullRadius, 0);
  assert.strictEqual(empty.venomDotPct, 0);
  assert.strictEqual(empty.venomDotMs, 0);
  assert.strictEqual(empty.echoChance, 0);
  assert.deepStrictEqual(empty.activeIds, []);

  // Test triples covering all 12 augments
  const e1 = BSM_AUG.activeAugEffects({
    owned: ['pierce', 'ricochet', 'chain'],
    equipped: ['pierce', 'ricochet', 'chain'],
  });
  assert.strictEqual(e1.pierce, 2);
  assert.strictEqual(e1.ricochet, 1);
  assert.strictEqual(e1.ricochetDmg, 0.65);
  assert.strictEqual(e1.chainTargets, 2);
  assert.strictEqual(e1.chainDmg, 0.5);
  assert.deepStrictEqual(e1.activeIds, ['pierce', 'ricochet', 'chain']);

  const e2 = BSM_AUG.activeAugEffects({
    owned: ['homing', 'cryo', 'splash'],
    equipped: ['homing', 'cryo', 'splash'],
  });
  assert.strictEqual(e2.homingRadius, 3);
  assert.strictEqual(e2.slowPct, 0.35);
  assert.strictEqual(e2.slowMs, 2500);
  assert.strictEqual(e2.splashPct, 0.4);
  assert.strictEqual(e2.splashRadius, 2.2);

  const e3 = BSM_AUG.activeAugEffects({
    owned: ['vampiric', 'shatter', 'overcharge'],
    equipped: ['vampiric', 'shatter', 'overcharge'],
  });
  assert.strictEqual(e3.vampiricHealPct, 0.04);
  assert.strictEqual(e3.critChanceBonus, 0.25);
  assert.strictEqual(e3.critDmgBonus, 0.4);
  assert.strictEqual(e3.fireRateBonus, 0.22);

  const e4 = BSM_AUG.activeAugEffects({
    owned: ['gravity', 'venom', 'rail_echo'],
    equipped: ['gravity', 'venom', 'rail_echo'],
  });
  assert.strictEqual(e4.gravityPullRadius, 3.5);
  assert.strictEqual(e4.venomDotPct, 0.3);
  assert.strictEqual(e4.venomDotMs, 3000);
  assert.strictEqual(e4.echoChance, 0.3);

  // Unowned and >3 equipped should be ignored
  const eCap = BSM_AUG.activeAugEffects({
    owned: ['pierce', 'cryo', 'splash', 'vampiric'],
    equipped: ['homing', 'pierce', 'cryo', 'splash', 'vampiric'],
  });
  assert.deepStrictEqual(eCap.activeIds, ['pierce', 'cryo', 'splash']);
  assert.strictEqual(eCap.homingRadius, 0);
  assert.strictEqual(eCap.vampiricHealPct, 0);
});

check('turretDps() scales across all 10 tiers and returns 0 when off/unbuilt/invalid', () => {
  assert.strictEqual(BSM_AUG.turretDps(null, 100), 0);
  assert.strictEqual(BSM_AUG.turretDps({ turretTier: 0, turretOn: true }, 100), 0);
  assert.strictEqual(BSM_AUG.turretDps({ turretTier: 3, turretOn: false }, 100), 0);
  assert.strictEqual(BSM_AUG.turretDps({ turretTier: 3, turretOn: true }, 0), 0);

  let prev = 0;
  for (let t = 1; t <= 10; t++) {
    const dps = BSM_AUG.turretDps({ turretTier: t, turretOn: true }, 100);
    assert(dps > prev, `tier ${t} DPS (${dps}) should exceed tier ${t - 1} (${prev})`);
    prev = dps;
  }
  // Exact check for Tier 1: 100 * 0.30 * 1.2 = 36
  assert.strictEqual(BSM_AUG.turretDps({ turretTier: 1, turretOn: true }, 100), 36);
  // Exact check for Tier 10: 100 * 2.40 * 9.2 = 2208
  assert.strictEqual(BSM_AUG.turretDps({ turretTier: 10, turretOn: true }, 100), 2208);
});

check('strikeReady() validates 100% charge and 45s cooldown', () => {
  const t0 = 1_700_000_000_000;
  assert.strictEqual(BSM_AUG.strikeReady({ strikeCharge: 99, strikeLastAt: 0 }, t0), false);
  assert.strictEqual(BSM_AUG.strikeReady({ strikeCharge: 100, strikeLastAt: 0 }, t0), true);
  assert.strictEqual(BSM_AUG.strikeReady({ strikeCharge: 100, strikeLastAt: t0 }, t0 + 44999), false);
  assert.strictEqual(BSM_AUG.strikeReady({ strikeCharge: 100, strikeLastAt: t0 }, t0 + 45000), true);
});

check('bossCoreDrop(depth) returns 0 for invalid depth and scales with boss depth', () => {
  assert.strictEqual(BSM_AUG.bossCoreDrop(0), 0);
  assert.strictEqual(BSM_AUG.bossCoreDrop(-5), 0);
  assert.strictEqual(BSM_AUG.bossCoreDrop(NaN), 0);
  assert.strictEqual(BSM_AUG.bossCoreDrop(1), 1);
  assert.strictEqual(BSM_AUG.bossCoreDrop(10), 2);
  assert.strictEqual(BSM_AUG.bossCoreDrop(20), 3);
  assert.strictEqual(BSM_AUG.bossCoreDrop(50), 6);
  assert.strictEqual(BSM_AUG.bossCoreDrop(100), 11);
});

console.log('\n=== 2. bsm-augments-server.js mock-server tests ===');

check('ensure(p) provides old-save safe defaults and sanitizes malformed state', () => {
  const m = makeMockCtx();
  const srv = makeBsmAugments(m.ctx);

  // Old save without p.bsmAug at all
  const oldPlayer = { id: 'old1', bsm: { scrap: 500, best: 12 } };
  srv.ensure(oldPlayer);
  assert.deepStrictEqual(oldPlayer.bsmAug, BSM_AUG.newBsmAug());

  // Malformed / tampered save
  const badPlayer = {
    id: 'bad1',
    bsmAug: {
      cores: -10,
      owned: ['pierce', 'pierce', 'fake_aug', 'cryo', 'splash', 'vampiric'],
      equipped: ['homing', 'pierce', 'cryo', 'splash', 'vampiric'],
      strikeCharge: 250,
      strikeKills: 999,
      strikeLastAt: -5,
      turretTier: 0,
      turretOn: true,
    },
  };
  srv.ensure(badPlayer);
  assert.strictEqual(badPlayer.bsmAug.cores, 0);
  assert.deepStrictEqual(badPlayer.bsmAug.owned, ['pierce', 'cryo', 'splash', 'vampiric']);
  assert.deepStrictEqual(badPlayer.bsmAug.equipped, ['pierce', 'cryo', 'splash']);
  assert.strictEqual(badPlayer.bsmAug.strikeCharge, 100);
  assert.strictEqual(badPlayer.bsmAug.strikeKills, 25);
  assert.strictEqual(badPlayer.bsmAug.strikeLastAt, 0);
  assert.strictEqual(badPlayer.bsmAug.turretTier, 0);
  assert.strictEqual(badPlayer.bsmAug.turretOn, false);
});

check('onBossKill() awards Tactical Cores, sends toast and bsmAugState', () => {
  const m = makeMockCtx();
  const srv = makeBsmAugments(m.ctx);
  const s = { p: { id: 'p1', bsm: { scrap: 0 } } };

  const r1 = srv.onBossKill(s, 10);
  assert.strictEqual(r1.drop, 2);
  assert.strictEqual(r1.cores, 2);
  assert.strictEqual(s.p.bsmAug.cores, 2);
  assert.strictEqual(m.toasts.length, 1);
  assert(m.toasts[0].text.includes('Tactical Core'));
  assert.strictEqual(m.lastSent().t, 'bsmAugState');
  assert.strictEqual(m.lastSent().action, 'bossDrop');
  assert.strictEqual(m.lastSent().drop, 2);

  const r2 = srv.onBossKill(s, 30);
  assert.strictEqual(r2.drop, 4);
  assert.strictEqual(r2.cores, 6);
});

check('bsmAugBuy & bsmAugEquip validate costs, ownership, and 3-slot equip cap across all 12 augments', () => {
  const m = makeMockCtx();
  const srv = makeBsmAugments(m.ctx);
  const s = { p: { id: 'p2', bsm: { scrap: 0 } } };

  // Unknown augment
  srv.handlers.bsmAugBuy(s, { id: 'nonexistent' });
  assert(m.lastErr().includes('Unknown'));

  // Insufficient cores
  m.clear();
  srv.handlers.bsmAugBuy(s, { id: 'pierce' });
  assert(m.lastErr().includes('Need 2 Tactical Cores'));
  assert.strictEqual(s.p.bsmAug.owned.length, 0);

  // Give plenty of Tactical Cores and buy all 12 augments
  s.p.bsmAug.cores = 100;
  m.clear();
  srv.handlers.bsmAugBuy(s, { id: 'pierce' });
  assert.strictEqual(s.p.bsmAug.cores, 98);
  assert.deepStrictEqual(s.p.bsmAug.owned, ['pierce']);
  assert.deepStrictEqual(s.p.bsmAug.equipped, ['pierce']);

  // Duplicate buy rejected
  m.clear();
  srv.handlers.bsmAugBuy(s, { id: 'pierce' });
  assert(m.lastErr().includes('already unlocked'));

  // Buy 2nd & 3rd augments (auto-equip into slots 2 and 3)
  m.clear();
  srv.handlers.bsmAugBuy(s, { id: 'ricochet' });
  assert.deepStrictEqual(s.p.bsmAug.equipped, ['pierce', 'ricochet']);
  srv.handlers.bsmAugBuy(s, { id: 'chain' });
  assert.deepStrictEqual(s.p.bsmAug.equipped, ['pierce', 'ricochet', 'chain']);
  assert.strictEqual(m.lastSent().autoEquipped, true);

  // Buy 4th augment (does NOT exceed 3-slot cap)
  m.clear();
  srv.handlers.bsmAugBuy(s, { id: 'vampiric' });
  assert.strictEqual(s.p.bsmAug.owned.length, 4);
  assert.deepStrictEqual(s.p.bsmAug.equipped, ['pierce', 'ricochet', 'chain']);
  assert.strictEqual(m.lastSent().autoEquipped, false);

  // Trying to equip 4th augment while 3 are equipped -> rejected
  m.clear();
  srv.handlers.bsmAugEquip(s, { id: 'vampiric' });
  assert(m.lastErr().includes('up to 3 augments'));
  assert.deepStrictEqual(s.p.bsmAug.equipped, ['pierce', 'ricochet', 'chain']);

  // Trying to equip unowned augment -> rejected
  m.clear();
  srv.handlers.bsmAugEquip(s, { id: 'splash' });
  assert(m.lastErr().includes('Unlock'));

  // Unequip 'pierce' then equip 'vampiric' -> succeeds
  m.clear();
  srv.handlers.bsmAugEquip(s, { id: 'pierce' });
  assert.deepStrictEqual(s.p.bsmAug.equipped, ['ricochet', 'chain']);
  srv.handlers.bsmAugEquip(s, { id: 'vampiric' });
  assert.deepStrictEqual(s.p.bsmAug.equipped, ['ricochet', 'chain', 'vampiric']);
  assert.strictEqual(m.lastSent().effects.ricochet, 1);
  assert.strictEqual(m.lastSent().effects.chainTargets, 2);
  assert.strictEqual(m.lastSent().effects.vampiricHealPct, 0.04);

  // Buy remaining 8 augments
  for (const id of ['homing', 'cryo', 'splash', 'shatter', 'overcharge', 'gravity', 'venom', 'rail_echo']) {
    srv.handlers.bsmAugBuy(s, { id });
  }
  assert.strictEqual(s.p.bsmAug.owned.length, 12);
});

check('onKill() charges Orbital Strike in 25 kills (capped at 100%) and bsmStrikeFire validates cooldown', () => {
  const m = makeMockCtx();
  const srv = makeBsmAugments(m.ctx);
  const s = { p: { id: 'p3', bsm: { scrap: 0 } } };

  // 24 kills -> 96%, cannot fire yet
  for (let i = 0; i < 24; i++) srv.onKill(s);
  assert.strictEqual(s.p.bsmAug.strikeCharge, 96);
  assert.strictEqual(BSM_AUG.strikeReady(s.p.bsmAug, m.now()), false);
  const resEarly = srv.handlers.bsmStrikeFire(s);
  assert.strictEqual(resEarly, null);
  assert(m.lastErr().includes('100% charge'));

  // 25th kill -> 100%, toast + ready
  m.clear();
  const k25 = srv.onKill(s);
  assert.strictEqual(k25.strikeCharge, 100);
  assert.strictEqual(k25.ready, true);
  assert.strictEqual(m.toasts.length, 1);
  assert.strictEqual(m.lastSent().action, 'strikeCharged');

  // Extra kills stay capped at 100%
  srv.onKill(s);
  srv.onKill(s);
  assert.strictEqual(s.p.bsmAug.strikeCharge, 100);

  // Fire strike -> returns damage payload and resets charge
  m.clear();
  const payload = srv.handlers.bsmStrikeFire(s);
  assert(payload && payload.normalDmgPct === 0.6 && payload.bossDmgPct === 0.25);
  assert.strictEqual(payload.cooldownMs, 45000);
  assert.strictEqual(s.p.bsmAug.strikeCharge, 0);
  assert.strictEqual(s.p.bsmAug.strikeKills, 0);
  assert.strictEqual(m.lastSent().action, 'strikeFire');
  assert.strictEqual(m.lastSent().strike.normalDmgPct, 0.6);

  // Re-charge immediately with 25 kills, try firing at +20s -> blocked by 45s cooldown
  for (let i = 0; i < 25; i++) srv.onKill(s);
  assert.strictEqual(s.p.bsmAug.strikeCharge, 100);
  m.advance(20000);
  m.clear();
  const resCd = srv.handlers.bsmStrikeFire(s);
  assert.strictEqual(resCd, null);
  assert(m.lastErr().includes('cooldown'));

  // Advance another 25s (total 45s) -> fires cleanly
  m.advance(25000);
  m.clear();
  const payload2 = srv.handlers.bsmStrikeFire(s);
  assert(payload2 && payload2.normalDmgPct === 0.6 && payload2.bossDmgPct === 0.25);
  assert.strictEqual(s.p.bsmAug.strikeCharge, 0);
});

check('bsmTurretBuy (10 tiers) & bsmTurretToggle validate Scrap/Cores and toggle state', () => {
  const m = makeMockCtx();
  const srv = makeBsmAugments(m.ctx);
  const s = { p: { id: 'p4', bsm: { scrap: 100 } } };

  // Cannot toggle before building Tier 1
  srv.handlers.bsmTurretToggle(s);
  assert(m.lastErr().includes('Build'));

  // Cannot buy Tier 1 with only 100 Scrap (needs 250)
  m.clear();
  srv.handlers.bsmTurretBuy(s);
  assert(m.lastErr().includes('Need 250 Scrap'));

  // Give exact Scrap + Cores for all 10 tiers
  const totalScrap = BSM_AUG.TURRET.tiers.reduce((sum, t) => sum + t.scrapCost, 0);
  const totalCores = BSM_AUG.TURRET.tiers.reduce((sum, t) => sum + t.coreCost, 0);
  s.p.bsm.scrap = totalScrap;
  srv.ensure(s.p).cores = totalCores;

  for (let tier = 1; tier <= 10; tier++) {
    m.clear();
    srv.handlers.bsmTurretBuy(s);
    assert.strictEqual(s.p.bsmAug.turretTier, tier);
    assert.strictEqual(s.p.bsmAug.turretOn, true);
    assert.strictEqual(m.lastSent().action, 'turretBuy');
    assert.strictEqual(m.lastSent().tier, tier);
  }
  assert.strictEqual(s.p.bsm.scrap, 0);
  assert.strictEqual(s.p.bsmAug.cores, 0);

  // Buying past Tier 10 rejected
  m.clear();
  srv.handlers.bsmTurretBuy(s);
  assert(m.lastErr().includes('max Tier 10'));

  // Toggle off, then explicit on, then implicit flip
  m.clear();
  srv.handlers.bsmTurretToggle(s);
  assert.strictEqual(s.p.bsmAug.turretOn, false);
  assert.strictEqual(BSM_AUG.turretDps(s.p.bsmAug, 50), 0);

  srv.handlers.bsmTurretToggle(s, { on: true });
  assert.strictEqual(s.p.bsmAug.turretOn, true);
  assert(BSM_AUG.turretDps(s.p.bsmAug, 50) > 0);

  srv.handlers.bsmTurretToggle(s, { on: false });
  assert.strictEqual(s.p.bsmAug.turretOn, false);
});

check('bsmAugState handler returns complete snapshot for client HUD', () => {
  const m = makeMockCtx();
  const srv = makeBsmAugments(m.ctx);
  const s = { p: { id: 'p5', bsm: { scrap: 999 } } };

  srv.handlers.bsmAugState(s);
  const msg = m.lastSent();
  assert.strictEqual(msg.t, 'bsmAugState');
  assert.strictEqual(msg.scrap, 999);
  assert.strictEqual(msg.activeBonusMult, 1.5);
  assert.strictEqual(msg.strikeReady, false);
  assert.strictEqual(msg.strikeCooldownLeft, 0);
  assert.deepStrictEqual(msg.bsmAug, BSM_AUG.newBsmAug());
});

console.log(`\nResult: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
