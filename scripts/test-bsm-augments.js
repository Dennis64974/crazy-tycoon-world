'use strict';
// 🎯 Automated unit + mock-server tests for Basement Time-Warpers Depth (R52, R53, B43).
// Covers: all 6 gun augments, 2-slot equip cap, Tactical Core boss drops, Orbital Tactical Strike
// charge & 45s cooldown validation, Deployable Auto-Turret 5 tiers & toggle, active-play +50% bonus,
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

check('Defines all 6 behavior-changing gun augments with exact specs', () => {
  const expectedIds = ['pierce', 'ricochet', 'chain', 'homing', 'cryo', 'splash'];
  assert.deepStrictEqual(BSM_AUG.AUGMENT_IDS, expectedIds);
  assert.strictEqual(BSM_AUG.AUGMENT_LIST.length, 6);
  assert.strictEqual(BSM_AUG.MAX_EQUIPPED, 2);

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

  for (const id of expectedIds) {
    const a = BSM_AUG.AUGMENTS[id];
    assert(a.name && a.icon && a.desc && a.cost > 0, `augment ${id} missing metadata`);
  }
});

check('STRIKE and TURRET specs match R52/R53/B43 requirements', () => {
  assert.strictEqual(BSM_AUG.STRIKE.killsToCharge, 25);
  assert.strictEqual(BSM_AUG.STRIKE.cooldownMs, 45000);
  assert.strictEqual(BSM_AUG.STRIKE.normalDmgPct, 0.6);
  assert.strictEqual(BSM_AUG.STRIKE.bossDmgPct, 0.25);

  assert.strictEqual(BSM_AUG.TURRET.maxTier, 5);
  assert.strictEqual(BSM_AUG.TURRET.tiers.length, 5);
  assert.strictEqual(BSM_AUG.TURRET.activeBonusPct, 0.5);
  assert.strictEqual(BSM_AUG.TURRET.activeBonusMult, 1.5);

  for (let i = 1; i < BSM_AUG.TURRET.tiers.length; i++) {
    const prev = BSM_AUG.TURRET.tiers[i - 1];
    const cur = BSM_AUG.TURRET.tiers[i];
    assert(cur.scrapCost > prev.scrapCost, 'turret scrap costs must ascend');
    assert(cur.fireRate > prev.fireRate, 'turret fireRate must ascend');
    assert(cur.dmgMult > prev.dmgMult, 'turret dmgMult must ascend');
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

check('activeAugEffects() aggregates all 6 augments, enforces 2-slot cap, ignores unowned', () => {
  const empty = BSM_AUG.activeAugEffects(BSM_AUG.newBsmAug());
  assert.strictEqual(empty.pierce, 0);
  assert.strictEqual(empty.ricochet, 0);
  assert.strictEqual(empty.chainTargets, 0);
  assert.strictEqual(empty.homingRadius, 0);
  assert.strictEqual(empty.slowPct, 0);
  assert.strictEqual(empty.splashPct, 0);
  assert.deepStrictEqual(empty.activeIds, []);

  // Test pairs covering all 6 augments
  const e1 = BSM_AUG.activeAugEffects({ owned: ['pierce', 'ricochet'], equipped: ['pierce', 'ricochet'] });
  assert.strictEqual(e1.pierce, 2);
  assert.strictEqual(e1.ricochet, 1);
  assert.strictEqual(e1.ricochetDmg, 0.65);
  assert.deepStrictEqual(e1.activeIds, ['pierce', 'ricochet']);

  const e2 = BSM_AUG.activeAugEffects({ owned: ['chain', 'homing'], equipped: ['chain', 'homing'] });
  assert.strictEqual(e2.chainTargets, 2);
  assert.strictEqual(e2.chainDmg, 0.5);
  assert.strictEqual(e2.homingRadius, 3);

  const e3 = BSM_AUG.activeAugEffects({ owned: ['cryo', 'splash'], equipped: ['cryo', 'splash'] });
  assert.strictEqual(e3.slowPct, 0.35);
  assert.strictEqual(e3.slowMs, 2500);
  assert.strictEqual(e3.splashPct, 0.4);
  assert.strictEqual(e3.splashRadius, 2.2);

  // Unowned and >2 equipped should be ignored
  const eCap = BSM_AUG.activeAugEffects({
    owned: ['pierce', 'cryo', 'splash'],
    equipped: ['homing', 'pierce', 'cryo', 'splash'],
  });
  assert.deepStrictEqual(eCap.activeIds, ['pierce', 'cryo']);
  assert.strictEqual(eCap.homingRadius, 0);
  assert.strictEqual(eCap.splashPct, 0);
});

check('turretDps() scales across all 5 tiers and returns 0 when off/unbuilt/invalid', () => {
  assert.strictEqual(BSM_AUG.turretDps(null, 100), 0);
  assert.strictEqual(BSM_AUG.turretDps({ turretTier: 0, turretOn: true }, 100), 0);
  assert.strictEqual(BSM_AUG.turretDps({ turretTier: 3, turretOn: false }, 100), 0);
  assert.strictEqual(BSM_AUG.turretDps({ turretTier: 3, turretOn: true }, 0), 0);

  let prev = 0;
  for (let t = 1; t <= 5; t++) {
    const dps = BSM_AUG.turretDps({ turretTier: t, turretOn: true }, 100);
    assert(dps > prev, `tier ${t} DPS (${dps}) should exceed tier ${t - 1} (${prev})`);
    prev = dps;
  }
  // Exact check for Tier 1: 100 * 0.30 * 1.2 = 36
  assert.strictEqual(BSM_AUG.turretDps({ turretTier: 1, turretOn: true }, 100), 36);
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
      owned: ['pierce', 'pierce', 'fake_aug', 'cryo', 'splash'],
      equipped: ['homing', 'pierce', 'cryo', 'splash'],
      strikeCharge: 250,
      strikeKills: 999,
      strikeLastAt: -5,
      turretTier: 0,
      turretOn: true,
    },
  };
  srv.ensure(badPlayer);
  assert.strictEqual(badPlayer.bsmAug.cores, 0);
  assert.deepStrictEqual(badPlayer.bsmAug.owned, ['pierce', 'cryo', 'splash']);
  assert.deepStrictEqual(badPlayer.bsmAug.equipped, ['pierce', 'cryo']);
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

check('bsmAugBuy & bsmAugEquip validate costs, ownership, and 2-slot equip cap', () => {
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

  // Give plenty of Tactical Cores and buy all 6 augments
  s.p.bsmAug.cores = 30;
  m.clear();
  srv.handlers.bsmAugBuy(s, { id: 'pierce' });
  assert.strictEqual(s.p.bsmAug.cores, 28);
  assert.deepStrictEqual(s.p.bsmAug.owned, ['pierce']);
  assert.deepStrictEqual(s.p.bsmAug.equipped, ['pierce']);

  // Duplicate buy rejected
  m.clear();
  srv.handlers.bsmAugBuy(s, { id: 'pierce' });
  assert(m.lastErr().includes('already unlocked'));

  // Buy 2nd augment (auto-equips into slot 2)
  m.clear();
  srv.handlers.bsmAugBuy(s, { id: 'ricochet' });
  assert.deepStrictEqual(s.p.bsmAug.equipped, ['pierce', 'ricochet']);

  // Buy 3rd augment (does NOT exceed 2-slot cap)
  m.clear();
  srv.handlers.bsmAugBuy(s, { id: 'chain' });
  assert.strictEqual(s.p.bsmAug.owned.length, 3);
  assert.deepStrictEqual(s.p.bsmAug.equipped, ['pierce', 'ricochet']);
  assert.strictEqual(m.lastSent().autoEquipped, false);

  // Trying to equip 3rd augment while 2 are equipped -> rejected
  m.clear();
  srv.handlers.bsmAugEquip(s, { id: 'chain' });
  assert(m.lastErr().includes('up to 2 augments'));
  assert.deepStrictEqual(s.p.bsmAug.equipped, ['pierce', 'ricochet']);

  // Trying to equip unowned augment -> rejected
  m.clear();
  srv.handlers.bsmAugEquip(s, { id: 'splash' });
  assert(m.lastErr().includes('Unlock'));

  // Unequip 'pierce' then equip 'chain' -> succeeds
  m.clear();
  srv.handlers.bsmAugEquip(s, { id: 'pierce' });
  assert.deepStrictEqual(s.p.bsmAug.equipped, ['ricochet']);
  srv.handlers.bsmAugEquip(s, { id: 'chain' });
  assert.deepStrictEqual(s.p.bsmAug.equipped, ['ricochet', 'chain']);
  assert.strictEqual(m.lastSent().effects.ricochet, 1);
  assert.strictEqual(m.lastSent().effects.chainTargets, 2);

  // Buy remaining 3 augments ('homing', 'cryo', 'splash')
  srv.handlers.bsmAugBuy(s, { id: 'homing' });
  srv.handlers.bsmAugBuy(s, { id: 'cryo' });
  srv.handlers.bsmAugBuy(s, { id: 'splash' });
  assert.strictEqual(s.p.bsmAug.owned.length, 6);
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

check('bsmTurretBuy (5 tiers) & bsmTurretToggle validate Scrap/Cores and toggle state', () => {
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

  // Give exact Scrap + Cores for all 5 tiers
  const totalScrap = BSM_AUG.TURRET.tiers.reduce((sum, t) => sum + t.scrapCost, 0);
  const totalCores = BSM_AUG.TURRET.tiers.reduce((sum, t) => sum + t.coreCost, 0);
  s.p.bsm.scrap = totalScrap;
  srv.ensure(s.p).cores = totalCores;

  for (let tier = 1; tier <= 5; tier++) {
    m.clear();
    srv.handlers.bsmTurretBuy(s);
    assert.strictEqual(s.p.bsmAug.turretTier, tier);
    assert.strictEqual(s.p.bsmAug.turretOn, true);
    assert.strictEqual(m.lastSent().action, 'turretBuy');
    assert.strictEqual(m.lastSent().tier, tier);
  }
  assert.strictEqual(s.p.bsm.scrap, 0);
  assert.strictEqual(s.p.bsmAug.cores, 0);

  // Buying past Tier 5 rejected
  m.clear();
  srv.handlers.bsmTurretBuy(s);
  assert(m.lastErr().includes('max Tier 5'));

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
