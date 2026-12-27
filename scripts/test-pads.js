'use strict';
// 🏭 Automated tests for Tower Pad Rework — Phase 1 + Phase 2 (TOWER-BUILD-INSTRUCTIONS.md §1.6 & §2).
// Covers: all 13 Phase 1 checks + all 6 themes (valid acyclic DAGs, set piece doubles output),
// Tier 2 scaling on Floor 6 (and 50+ floors), income() extraMult backwards-compatibility,
// multi-floor elevator climbing (Floor 0 -> Floor 1), combined multi-floor income settlement,
// and Phase 1 save auto-migration.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const assert = require('assert');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
const PADS = require(path.join(ROOT, 'shared', 'pads.js'));

const PORT_OFF = +(process.env.PADS_TEST_PORT_OFF || 4682);
const PORT_ON = +(process.env.PADS_TEST_PORT || 4683);
const PORT_P2 = +(process.env.PADS_TEST_PORT_P2 || 4684);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0, failed = 0;

function check(name, fn) {
  try { fn(); console.log('  ✓ ' + name); passed++; }
  catch (e) { console.error('  ✗ ' + name + ': ' + e.message); failed++; }
}
async function checkAsync(name, fn) {
  try { await fn(); console.log('  ✓ ' + name); passed++; }
  catch (e) { console.error('  ✗ ' + name + ': ' + e.message); failed++; }
}

function startServer(port, saveFile, extraEnv = {}) {
  const srv = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), SAVE_FILE: saveFile, LIVEOPS_HOT: '0', ...extraEnv },
  });
  let log = '';
  srv.stdout.on('data', (d) => (log += d));
  srv.stderr.on('data', (d) => (log += d));
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('server start timeout:\n' + log)), 12000);
    const poll = setInterval(() => {
      if (log.includes('listening') || log.includes('http://localhost:' + port)) {
        clearTimeout(t); clearInterval(poll); res({ srv, getLog: () => log });
      }
    }, 100);
    srv.on('exit', (code) => { clearTimeout(t); clearInterval(poll); rej(new Error('server exited ' + code + ':\n' + log)); });
  });
}

function connectBot(port) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const q = [];
    const waiters = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      for (let i = 0; i < waiters.length; i++) {
        if (waiters[i].pred(m)) { const w = waiters.splice(i, 1)[0]; clearTimeout(w.tm); w.res(m); return; }
      }
      q.push(m);
    });
    ws.on('open', () => res({
      ws,
      send: (m) => ws.send(JSON.stringify(m)),
      next: (pred, ms = 4000) => {
        const idx = q.findIndex(pred);
        if (idx >= 0) return Promise.resolve(q.splice(idx, 1)[0]);
        return new Promise((r, j) => {
          const tm = setTimeout(() => j(new Error('timeout waiting for message')), ms);
          waiters.push({ pred, res: r, tm });
        });
      },
      drain: () => { q.length = 0; },
      close: () => ws.close(),
    }));
    ws.on('error', rej);
  });
}

// Helper to mutate a player's saved JSON across both live player files and world snapshot
function patchSavedPlayers(saveFile, liveDir, seed) {
  // one wallet: the pad cash a test seeds is the player's cash
  const fn = (p) => { seed(p); p.cash = p.padProto && typeof p.padProto.cash === 'number' ? p.padProto.cash : PADS.START_CASH; };
  if (fs.existsSync(liveDir)) {
    for (const f of fs.readdirSync(liveDir)) {
      const fp = path.join(liveDir, f);
      const obj = JSON.parse(fs.readFileSync(fp, 'utf8'));
      fn(obj);
      fs.writeFileSync(fp, JSON.stringify(obj));
    }
  }
  if (fs.existsSync(saveFile)) {
    const w = JSON.parse(fs.readFileSync(saveFile, 'utf8'));
    for (const p of Object.values(w.players || {})) fn(p);
    fs.writeFileSync(saveFile, JSON.stringify(w));
  }
}

(async () => {
  console.log('=== 1. Pure-math, Foundry balance & 6-theme Phase 2 tests ===');
  const th = PADS.THEMES.foundry;

  check('Foundry has 24 valid pads with acyclic requires & starting cash reaches first sale', () => {
    assert.strictEqual(th.pads.length, 24);
    const ids = new Set(th.pads.map((p) => p.id));
    assert.strictEqual(ids.size, 24, 'duplicate pad ids');
    for (const p of th.pads) {
      for (const req of p.requires) assert(ids.has(req), `missing req ${req} on ${p.id}`);
    }
    const openCost = PADS.padById('dropper1').cost + PADS.padById('belt1').cost + PADS.padById('collector').cost;
    assert(PADS.START_CASH >= openCost, `START_CASH ${PADS.START_CASH} < opening cost ${openCost}`);
    assert.strictEqual(PADS.income(['dropper1', 'belt1']), 0, 'no income before collector');
    assert.strictEqual(PADS.income(['dropper1', 'belt1', 'collector']), 10, 'first sale = $10/s');
  });

  check('Balance test: with 1 dropper, dropper2 beats furnace on payback; with 3 droppers, furnace beats another dropper', () => {
    const base1 = ['dropper1', 'belt1', 'collector'];
    const dDrop1 = PADS.padDelta(base1, 'dropper2');
    const dFurn1 = PADS.padDelta(base1, 'furnace');
    assert(dDrop1.payback < dFurn1.payback, `1-dropper expected dropper2 (${dDrop1.payback}s) < furnace (${dFurn1.payback}s)`);

    const base3 = ['dropper1', 'belt1', 'collector', 'dropper2', 'dropper3'];
    const inc3 = PADS.income(base3);
    const extraDropperPayback = PADS.padById('dropper2').cost / PADS.BASE_ORE;
    const dFurn3 = PADS.padDelta(base3, 'furnace');
    assert.strictEqual(inc3, 30);
    assert(dFurn3.payback < extraDropperPayback, `3-dropper expected furnace (${dFurn3.payback}s) < dropper (${extraDropperPayback}s)`);
    console.log(`     (1 dropper: dropper2=${dDrop1.payback}s vs furnace=${dFurn1.payback}s; 3 droppers: furnace=${dFurn3.payback}s vs +1/s=${extraDropperPayback}s)`);
  });

  check('All pads can be bought in sequence and casting_bay doubles final floor output', () => {
    const owned = new Set();
    let guard = 0;
    while (owned.size < th.pads.length && guard++ < 100) {
      const avail = PADS.availablePads(owned);
      assert(avail.length > 0, 'deadlock in pad requires graph');
      owned.add(avail[0].id);
    }
    assert.strictEqual(owned.size, 24);
    // Setpiece alone doubles output (before 100% mastered); adding setpiece as the final pad triggers setpiece (x2) + 100% mastered (x2) = x4
    const withoutSetpiece = [...owned].filter((id) => id !== 'casting_bay');
    assert(Math.abs(PADS.income(owned) - PADS.income(withoutSetpiece) * 4) <= 0.05);
    const noDecorNoSp = withoutSetpiece.filter((id) => id !== 'control_desk');
    const noDecorWithSp = [...noDecorNoSp, 'casting_bay'];
    assert(Math.abs(PADS.income(noDecorWithSp) - PADS.income(noDecorNoSp) * 2) <= 0.05);
  });

  check('All 10 themes exist in THEME_ORDER with 20-24 valid acyclic pads and setpiece doubling output', () => {
    assert.deepStrictEqual(PADS.THEME_ORDER, [
      'foundry', 'crystal', 'arcade', 'garden', 'ice',
      'quantum', 'magma', 'biolume', 'clockwork', 'cyber',
    ]);
    for (const tid of PADS.THEME_ORDER) {
      const theme = PADS.THEMES[tid];
      assert(theme, `missing theme ${tid}`);
      assert(theme.pads.length >= 20 && theme.pads.length <= 24, `${tid} pad count ${theme.pads.length} out of 20..24`);
      const ids = new Set(theme.pads.map((p) => p.id));
      assert.strictEqual(ids.size, theme.pads.length, `${tid} duplicate pad ids`);
      for (const p of theme.pads) {
        for (const req of p.requires) assert(ids.has(req), `${tid}: missing req ${req} on ${p.id}`);
      }
      // Opening 3 pads <= START_CASH
      const open3 = theme.pads.slice(0, 3);
      const openCost = open3.reduce((s, p) => s + p.cost, 0);
      assert(openCost <= theme.startCash, `${tid} opening cost ${openCost} > startCash ${theme.startCash}`);
      // Has an opening choice group with 2 pads
      const choices = theme.pads.filter((p) => p.group === 'opening');
      assert.strictEqual(choices.length, 2, `${tid} expected 2 opening choice pads`);
      // Acyclic DAG: all pads buyable in sequence
      const owned = new Set();
      let guard = 0;
      while (owned.size < theme.pads.length && guard++ < 100) {
        const avail = PADS.availablePads(owned, tid);
        assert(avail.length > 0, `${tid}: deadlock in pad requires graph`);
        owned.add(avail[0].id);
      }
      assert.strictEqual(owned.size, theme.pads.length, `${tid} could not buy all pads`);
      // Set piece doubles floor output (and completing the final pad also awards 100% Mastered x2 -> x4 total)
      const spId = PADS.setpieceId(tid);
      const withoutSp = [...owned].filter((id) => id !== spId);
      const fullInc = PADS.income(owned, tid);
      const preInc = PADS.income(withoutSp, tid);
      assert(fullInc > 0 && Math.abs(fullInc - preInc * 4) <= 0.1, `${tid} setpiece + mastered did not quadruple output (${preInc} -> ${fullInc})`);
    }
  });

  check('floorMeta cycles 10 themes, enters Tier 2 on Floor 11 (index 10) with higher scale, and supports Floor 50+', () => {
    const f0 = PADS.floorMeta(0);
    const f1 = PADS.floorMeta(1);
    const f5 = PADS.floorMeta(5);
    const f6 = PADS.floorMeta(6);
    const f7 = PADS.floorMeta(7);
    const f8 = PADS.floorMeta(8);
    const f9 = PADS.floorMeta(9);
    const f10 = PADS.floorMeta(10);
    const f55 = PADS.floorMeta(55);
    assert.strictEqual(f0.themeId, 'foundry'); assert.strictEqual(f0.tier, 1); assert.strictEqual(f0.costScale, 1);
    assert.strictEqual(f1.themeId, 'crystal'); assert.strictEqual(f1.tier, 1); assert(f1.costScale > f0.costScale);
    assert.strictEqual(f5.themeId, 'quantum'); assert.strictEqual(f5.tier, 1);
    assert.strictEqual(f6.themeId, 'magma'); assert.strictEqual(f6.tier, 1);
    assert.strictEqual(f7.themeId, 'biolume'); assert.strictEqual(f7.tier, 1);
    assert.strictEqual(f8.themeId, 'clockwork'); assert.strictEqual(f8.tier, 1);
    assert.strictEqual(f9.themeId, 'cyber'); assert.strictEqual(f9.tier, 1);
    assert.strictEqual(f10.themeId, 'foundry'); assert.strictEqual(f10.tier, 2);
    assert(f10.costScale > f9.costScale, 'Tier 2 costScale must exceed Floor 9');
    const expectedF10Cost = Math.round(Math.pow(2.884, 10) * (58 + 10.5 * 10 + 0.32 * 10 * 10) * 100) / 100;   // FUN-H curve
    const expectedF10Inc = Math.round(Math.pow(2.8, 10) * 1.15 * 100) / 100;
    assert.strictEqual(f10.costScale, expectedF10Cost, 'Floor 10 uses polynomial costScale');
    assert.strictEqual(f10.incomeScale, expectedF10Inc, 'Tier 2 incomeScale includes 1.15x Tier 2 bonus');
    assert(f10.label.includes('Tier 2'), `expected Tier 2 in label: ${f10.label}`);
    assert(f55.tier === 6 && Number.isFinite(f55.costScale) && Number.isFinite(f55.incomeScale));
  });

  check('Every decor pad across all 10 themes has meaningful perks (decorMult, speedMult, robotSynergy)', () => {
    for (const tid of PADS.THEME_ORDER) {
      const theme = PADS.THEMES[tid];
      const decors = theme.pads.filter((p) => p.kind === 'decor');
      assert(decors.length >= 8, `${tid} expected >= 8 decor pads`);
      let hasSpeed = false, hasSynergy = false;
      for (const d of decors) {
        assert(d.effect && d.effect.decorMult > 0, `${tid}:${d.id} missing decorMult`);
        if (d.effect.speedMult > 0) hasSpeed = true;
        if (d.effect.robotSynergy > 0) hasSynergy = true;
      }
      assert(hasSpeed, `${tid} should have belt-speed decor perks`);
      assert(hasSynergy, `${tid} should have robot-synergy decor perks`);
    }
    const open = ['dropper1', 'belt1', 'collector'];
    const baseInc = PADS.income(open, 'foundry', 0, 1);
    const withSpeed = PADS.income([...open, 'floor_markings'], 'foundry', 0, 1);
    // +7% decorMult and +8% speedMult -> 10 * 1.07 * 1.08 = 11.56
    assert(withSpeed > baseInc * 1.14, `expected speedMult + decorMult boost, got ${withSpeed}`);
    const withSynNoRobot = PADS.income([...open, 'control_desk'], 'foundry', 0, 1);
    const withSynRobot = PADS.income([...open, 'control_desk'], 'foundry', 0, 2);
    // With 2x robot mult and +15% robotSynergy, effective extraMult = 1 + 1 * 1.15 = 2.15 > 2.0
    assert(withSynRobot > withSynNoRobot * 2.10, `expected robotSynergy to amplify robot bonus, got ${withSynRobot} vs ${withSynNoRobot}`);
  });

  check('income() supports optional floorIdx & extraMult while keeping 1-arg / 2-arg backwards-compatible', () => {
    const base = ['dropper1', 'belt1', 'collector'];
    assert.strictEqual(PADS.income(base), 10);
    assert.strictEqual(PADS.income(base, 'foundry'), 10);
    assert.strictEqual(PADS.income(base, 'foundry', 0), 10);
    assert.strictEqual(PADS.income(base, 'foundry', 0, 2.5), 25);
    const f10Inc = PADS.income(base, 'foundry', 10, 1);
    const f10RobotInc = PADS.income(base, 'foundry', 10, 2);
    assert(f10Inc > 10000, `Floor 10 Tier 2 income should scale up, got ${f10Inc}`);
    assert(Math.abs(f10RobotInc - f10Inc * 2) <= 0.05);
  });

  check('R51 pure math: Starting-Floor Skip constants & ascending floorSkipCost (x8/lvl)', () => {
    assert.strictEqual(PADS.FLOOR_SKIP_BASE_COST, 10000000);
    assert.strictEqual(PADS.FLOOR_SKIP_MAX, 10);
    assert.strictEqual(PADS.floorSkipCost(0), 10000000);
    assert.strictEqual(PADS.floorSkipCost(1), 80000000);
    assert.strictEqual(PADS.floorSkipCost(2), 640000000);
    assert.strictEqual(PADS.floorSkipCost(PADS.FLOOR_SKIP_MAX), null);
  });

  check('Phase 5 pure math: prestige constants, prestigeMult (1+0.75*p), totalIncome scaling & nextAutoBuildTarget order', () => {
    assert.strictEqual(PADS.PRESTIGE_FLOORS, 50);
    assert.strictEqual(PADS.PRESTIGE_MIN_FLOORS, 6);
    assert.strictEqual(PADS.AUTOBUILD_COST, 25000000);
    assert.strictEqual(PADS.prestigeMult(0), 1);
    assert.strictEqual(PADS.prestigeMult(1), 1.75);
    assert.strictEqual(PADS.prestigeMult(2), 2.5);
    assert.strictEqual(PADS.prestigeMult(4), 4);

    const basePr = { floors: { 0: { owned: ['dropper1', 'belt1', 'collector'] } } };
    assert.strictEqual(PADS.totalIncome(basePr), 10, 'prestige undefined -> x1.0');
    assert.strictEqual(PADS.totalIncome({ ...basePr, prestige: 0 }), 10, 'prestige 0 -> x1.0');
    assert.strictEqual(PADS.totalIncome({ ...basePr, prestige: 1 }), 17.5, 'prestige 1 -> x1.75');
    assert.strictEqual(PADS.totalIncome({ ...basePr, prestige: 2 }), 25, 'prestige 2 -> x2.5');

    // nextAutoBuildTarget respects prevOwned, requires order, unlockedFloors & cash
    const simPr = {
      unlockedFloors: 1,
      cash: 100,
      floors: { 0: { owned: [] } },
      prevOwned: { 0: ['belt1', 'dropper1', 'collector', 'dropper2'], 1: ['seed_emitter'] },
    };
    const t1 = PADS.nextAutoBuildTarget(simPr);
    assert.deepStrictEqual(t1, { floor: 0, id: 'dropper1', cost: 25 });
    simPr.floors[0].owned.push('dropper1'); simPr.cash -= 25;
    const t2 = PADS.nextAutoBuildTarget(simPr);
    assert.deepStrictEqual(t2, { floor: 0, id: 'belt1', cost: 35 });
    simPr.floors[0].owned.push('belt1'); simPr.cash -= 35;
    const t3 = PADS.nextAutoBuildTarget(simPr);
    assert.deepStrictEqual(t3, { floor: 0, id: 'collector', cost: 40 });
    simPr.floors[0].owned.push('collector'); simPr.cash -= 40;
    // Now cash is 0 -> dropper2 ($120) is unaffordable, Floor 1 is locked -> null
    assert.strictEqual(PADS.nextAutoBuildTarget(simPr), null);
    simPr.cash = 120;
    assert.deepStrictEqual(PADS.nextAutoBuildTarget(simPr), { floor: 0, id: 'dropper2', cost: 120 });
  });

  check('B2 pure math: floorBreakpoints (x1.5 line, x1.35 decor, x2.0 mastered) keeps starter pads at x1.0', () => {
    const starter = ['dropper1', 'belt1', 'collector'];
    const bp0 = PADS.floorBreakpoints(starter, 'foundry');
    assert.strictEqual(bp0.lineDone, false);
    assert.strictEqual(bp0.decorDone, false);
    assert.strictEqual(bp0.mastered, false);
    assert.strictEqual(bp0.mult, 1);

    const prodIds = PADS.THEMES.foundry.pads.filter((p) => p.kind !== 'decor' && p.kind !== 'setpiece').map((p) => p.id);
    const bpLine = PADS.floorBreakpoints(prodIds, 'foundry');
    assert.strictEqual(bpLine.lineDone, true);
    assert.strictEqual(bpLine.decorDone, false);
    assert.strictEqual(bpLine.mastered, false);
    assert.strictEqual(bpLine.mult, 1.5);

    const decorIds = PADS.THEMES.foundry.pads.filter((p) => p.kind === 'decor').map((p) => p.id);
    const bpBoth = PADS.floorBreakpoints([...prodIds, ...decorIds], 'foundry');
    assert.strictEqual(bpBoth.lineDone, true);
    assert.strictEqual(bpBoth.decorDone, true);
    assert.strictEqual(bpBoth.mastered, false);
    assert.strictEqual(bpBoth.mult, 2.025);

    const allIds = PADS.THEMES.foundry.pads.map((p) => p.id);
    const bpAll = PADS.floorBreakpoints(allIds, 'foundry');
    assert.strictEqual(bpAll.mastered, true);
    assert.strictEqual(bpAll.mult, 4.05);
  });

  check('B19 pure math: MUTATIONS stacking, theme affinity, mutationEV > 1, and cap <= 25', () => {
    assert.strictEqual(PADS.MUTATIONS.length, 3);
    assert.strictEqual(PADS.MUTATION_CAP, 25);
    const evFoundry = PADS.mutationEV('foundry');
    const evIce = PADS.mutationEV('ice');
    assert(evFoundry > 1.05 && evFoundry < 2, `unexpected foundry EV: ${evFoundry}`);
    assert(evIce > 1.05 && evIce < 2, `unexpected ice EV: ${evIce}`);

    // Guaranteed all-3 roll (rng returns 0)
    const all3 = PADS.rollOreMutations('foundry', () => 0);
    assert.strictEqual(all3.mutated, true);
    assert.deepStrictEqual(all3.ids, ['frozen', 'molten', 'prismatic']);
    // 1.8 * 2.2 * 4.0 = 15.84 <= 25
    assert.strictEqual(all3.mult, 15.84);
    assert(all3.mult <= PADS.MUTATION_CAP);

    // Guaranteed no-mutation roll (rng returns 0.99)
    const none = PADS.rollOreMutations('foundry', () => 0.99);
    assert.strictEqual(none.mutated, false);
    assert.strictEqual(none.mult, 1);

    // incomeBreakdown exposes breakpoints & mutationEV cleanly while keeping base income = $10/s
    const bd = PADS.incomeBreakdown(['dropper1', 'belt1', 'collector'], 'foundry', 0, 1);
    assert.strictEqual(bd.perSec, 10);
    assert.strictEqual(bd.breakpoints.mult, 1);
    assert.strictEqual(bd.mutationEV, evFoundry);
    assert(bd.expectedPerSec > bd.perSec);
  });

  check('B1/U11-3 pure math: TIER_STYLES bonuses & polynomial costScale dilation across floors', () => {
    assert.deepStrictEqual(PADS.TIER_STYLES.map((t) => t.bonus), [1.00, 1.15, 1.30, 1.50, 1.75]);
    for (const fi of [1, 5, 10, 25, 49]) {
      const m = PADS.floorMeta(fi);
      const expCost = Math.round(Math.pow(2.884, fi) * (58 + 10.5 * fi + 0.32 * fi * fi) * 100) / 100;   // FUN-H curve
      const tierBonus = PADS.TIER_STYLES[Math.min(m.tier - 1, PADS.TIER_STYLES.length - 1)].bonus;
      const expInc = Math.round(Math.pow(2.8, fi) * tierBonus * 100) / 100;
      assert.strictEqual(m.costScale, expCost, `floor ${fi} costScale mismatch`);
      assert.strictEqual(m.incomeScale, expInc, `floor ${fi} incomeScale mismatch`);
    }
  });

  check('B3 pure math: floorTrait (null F1, fixed F2-F10, seeded F11+) & padCost/incomeBreakdown wiring', () => {
    assert.strictEqual(PADS.floorTrait(0, 0), null, 'Floor 1 (idx 0) has no trait');
    assert.strictEqual(PADS.floorTrait(0, 7), null, 'Floor 1 has no trait regardless of seed');

    // Floors 2-10 (idx 1..9) are fixed regardless of prestigeSeed
    for (let fi = 1; fi <= 9; fi++) {
      const t0 = PADS.floorTrait(fi, 0);
      const t5 = PADS.floorTrait(fi, 5);
      assert(t0 && PADS.FLOOR_TRAITS[t0.id], `floor ${fi} should have a valid trait`);
      assert.strictEqual(t0.id, t5.id, `floor ${fi} trait must stay fixed across prestige seeds`);
    }

    // Floors 11+ (idx 10+) are deterministic for a given seed and re-roll across seeds
    let anyChanged = false;
    for (let fi = 10; fi < 25; fi++) {
      const a = PADS.floorTrait(fi, 0);
      const a2 = PADS.floorTrait(fi, 0);
      const b = PADS.floorTrait(fi, 1);
      assert(a && PADS.FLOOR_TRAITS[a.id]);
      assert.strictEqual(a.id, a2.id, 'same seed must be deterministic');
      if (a.id !== b.id) anyChanged = true;
    }
    assert(anyChanged, 'Floors 11+ should re-roll traits when prestigeSeed changes');

    // Verify all 5 trait effects on padCost & incomeBreakdown
    const open = ['dropper1', 'belt1', 'collector'];
    const base = PADS.incomeBreakdown(open, 'foundry', 0, 1, null);
    const rv = PADS.incomeBreakdown(open, 'foundry', 0, 1, PADS.FLOOR_TRAITS.rich_vein);
    assert.strictEqual(rv.perSec, 13, 'rich_vein grants x1.30 value');

    const mag = PADS.incomeBreakdown(open, 'foundry', 0, 1, PADS.FLOOR_TRAITS.magnetic);
    assert.strictEqual(mag.perSec, 12.5, 'magnetic grants +25% speed');

    const ls = PADS.incomeBreakdown(open, 'foundry', 0, 1, PADS.FLOOR_TRAITS.lucky_seam);
    assert(ls.mutationEV > base.mutationEV, 'lucky_seam boosts mutationEV');

    const oc = PADS.incomeBreakdown(open, 'foundry', 0, 1, PADS.FLOOR_TRAITS.overcharged);
    assert.strictEqual(oc.perSec, 14, 'overcharged grants x1.40 value');
    const pad = PADS.padById('dropper2', 'foundry');
    assert.strictEqual(PADS.padCost(pad, 0, PADS.FLOOR_TRAITS.overcharged), Math.round(pad.cost * 1.15), 'overcharged adds +15% cost');

    const echoBase = PADS.incomeBreakdown(open, 'foundry', 0, 2, null);
    const echoOn = PADS.incomeBreakdown(open, 'foundry', 0, 2, PADS.FLOOR_TRAITS.echo);
    assert.strictEqual(echoBase.perSec, 20);
    assert.strictEqual(echoOn.perSec, 22, 'echo adds +20% robot synergy (1 + 1*1.2 = 2.2x)');
  });

  check('B5 pure math: SYNERGY_PAIRS & activeSynergies fold +15%/pair into totalIncome', () => {
    assert.strictEqual(PADS.SYNERGY_PAIRS.length, 5);
    const openFoundry = ['dropper1', 'belt1', 'collector'];
    const prNone = { floors: { 0: { owned: [...openFoundry, PADS.setpieceId('foundry')] } } };
    const s0 = PADS.activeSynergies(prNone);
    assert.strictEqual(s0.pairs.length, 0);
    assert.strictEqual(s0.mult, 1);

    // Complete magma (floor 6) alongside foundry (floor 0) -> Thermal Chain (+15%)
    const prThermal = {
      floors: {
        0: { owned: [...openFoundry, PADS.setpieceId('foundry')] },
        6: { owned: [PADS.setpieceId('magma')] },
      },
    };
    const s1 = PADS.activeSynergies(prThermal);
    assert.strictEqual(s1.pairs.length, 1);
    assert.strictEqual(s1.pairs[0].id, 'thermal_chain');
    assert.strictEqual(s1.mult, 1.15);
    const incNoSyn = PADS.totalIncome(prNone);
    const incWithSyn = PADS.totalIncome(prThermal);
    assert(Math.abs(incWithSyn - Math.round(incNoSyn * 1.15 * 100) / 100) <= 0.05,
      `expected Thermal Chain +15% (${incNoSyn} -> ${incWithSyn})`);

    // Complete all 10 themes -> all 5 pairs active (x1.75)
    const allFloors = {};
    for (let fi = 0; fi < 10; fi++) {
      const tid = PADS.THEME_ORDER[fi];
      allFloors[fi] = { owned: [PADS.setpieceId(tid)] };
    }
    const sAll = PADS.activeSynergies({ floors: allFloors });
    assert.strictEqual(sAll.pairs.length, 5);
    assert.strictEqual(sAll.mult, 1.75);
  });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-pads-test-'));

  console.log('\n=== 2. Switch-off server check (PADS_PROTO unset) ===');
  {
    const saveOff = path.join(tmpDir, 'off.json');
    const { srv } = await startServer(PORT_OFF, saveOff, { PADS_PROTO: '0' });
    try {
      const bot = await connectBot(PORT_OFF);
      bot.send({ t: 'signup', user: 'padOffUser', pass: 'testpass123' });
      const me = await bot.next((m) => m.t === 'me');
      await checkAsync('PADS_PROTO off: me.padsProto is false and padEnter/padBuy rejected', async () => {
        assert.strictEqual(me.padsProto, false);
        bot.send({ t: 'padEnter' });
        const e1 = await bot.next((m) => m.t === 'toast' && m.kind === 'err');
        assert(e1.text.toLowerCase().includes('disabled'));
        bot.send({ t: 'padBuy', id: 'dropper1' });
        const e2 = await bot.next((m) => m.t === 'toast' && m.kind === 'err');
        assert(e2.text.toLowerCase().includes('disabled'));
      });
      bot.close();
    } finally {
      srv.kill();
      await wait(300);
    }
  }

  console.log('\n=== 3. Live server checks (Phase 1 baseline, PADS_PROTO=1) ===');
  const saveOn = path.join(tmpDir, 'on.json');
  let srvWrap = await startServer(PORT_ON, saveOn, { PADS_PROTO: '1' });
  try {
    const bot = await connectBot(PORT_ON);
    bot.send({ t: 'signup', user: 'padTester', pass: 'testpass123' });
    const w = await bot.next((m) => m.t === 'welcome');
    const me = await bot.next((m) => m.t === 'me');
    const token = w.token;

    await checkAsync('me.padsProto is true; cannot buy before entering Foundry', async () => {
      assert.strictEqual(me.padsProto, true);
      bot.send({ t: 'padBuy', id: 'dropper1' });
      const e = await bot.next((m) => m.t === 'toast' && m.kind === 'err');
      assert(e.text.toLowerCase().includes('enter'));
    });

    await checkAsync('padEnter opens private Foundry with $100 starting cash and justEntered=true', async () => {
      bot.send({ t: 'padEnter' });
      const ps = await bot.next((m) => m.t === 'padState');
      assert.strictEqual(ps.inPads, true);
      assert(ps.cash >= 100 && ps.cash <= 160, 'cash ' + ps.cash);   // + the first daily login reward
      assert.strictEqual(ps.owned.length, 0);
      assert.strictEqual(ps.justEntered, true);
      assert.strictEqual(ps.floor, 0);
      assert.strictEqual(ps.unlockedFloors, 1);
    });

    await checkAsync('Cannot buy from far away', async () => {
      bot.send({ t: 'padBuy', id: 'dropper1' });
      const e = await bot.next((m) => m.t === 'toast' && m.kind === 'err');
      assert(e.text.toLowerCase().includes('closer'));
    });

    await checkAsync('Cannot skip requires (belt1 before dropper1)', async () => {
      const b1 = PADS.padById('belt1');
      bot.send({ t: 'padMove', x: b1.pos[0], z: b1.pos[1] });
      bot.send({ t: 'padBuy', id: 'belt1' });
      const e = await bot.next((m) => m.t === 'toast' && m.kind === 'err');
      assert(e.text.toLowerCase().includes('earlier'));
    });

    await checkAsync('Buy dropper1 -> belt1 -> collector reaches first sale ($10/s) and blocks duplicate buy', async () => {
      for (const id of ['dropper1', 'belt1', 'collector']) {
        const p = PADS.padById(id);
        bot.send({ t: 'padMove', x: p.pos[0], z: p.pos[1] });
        bot.send({ t: 'padBuy', id });
        const got = await bot.next((m) => m.t === 'padGot' && m.id === id);
        assert(got.owned.includes(id));
      }
      const d1 = PADS.padById('dropper1');
      bot.send({ t: 'padMove', x: d1.pos[0], z: d1.pos[1] });
      bot.send({ t: 'padBuy', id: 'dropper1' });
      const e = await bot.next((m) => m.t === 'toast' && m.kind === 'err');
      assert(e.text.toLowerCase().includes('already'));
    });

    await checkAsync('Cannot buy dropper2 without enough cash', async () => {
      const d2 = PADS.padById('dropper2');
      bot.send({ t: 'padMove', x: d2.pos[0], z: d2.pos[1] });
      bot.send({ t: 'padBuy', id: 'dropper2' });
      const e = await bot.next((m) => m.t === 'toast' && m.kind === 'err');
      assert(e.text.toLowerCase().includes('need $120'));
    });

    await checkAsync('PADS.income(owned) matches what the server pays over elapsed time', async () => {
      let expected = 0, actual = 0;
      for (let k = 0; k < 3; k++) {   // FUN-F: a one-off quest / first-try Tower Cash reward can land in a window; retry
        bot.send({ t: 'padSync' });
        const s0 = await bot.next((m) => m.t === 'padState');
        await wait(1200);
        bot.send({ t: 'padSync' });
        const s1 = await bot.next((m) => m.t === 'padState');
        const dt = (s1.tNow - s0.tNow) / 1000;
        expected = PADS.income(s1.owned) * dt; actual = s1.cash - s0.cash;
        if (Math.abs(actual - expected) < 0.35) break;
      }
      assert(Math.abs(actual - expected) < 0.35, `expected ~${expected.toFixed(2)}, got ${actual.toFixed(2)}`);
    });

    await checkAsync('Reconnecting while standing on a pad does NOT buy anything', async () => {
      const d2 = PADS.padById('dropper2');
      bot.send({ t: 'padMove', x: d2.pos[0], z: d2.pos[1] });
      bot.close();
      await wait(300);
      const bot2 = await connectBot(PORT_ON);
      bot2.send({ t: 'resume', token });
      const me2 = await bot2.next((m) => m.t === 'me');
      assert.strictEqual(me2.inPads, false, 'reconnect starts outside pad prototype');
      bot2.send({ t: 'padEnter' });
      const ps2 = await bot2.next((m) => m.t === 'padState');
      assert.strictEqual(ps2.owned.length, 3, 'owned count unchanged on reconnect');
      assert.strictEqual(ps2.justEntered, true, 'justEntered flag guards edge-trigger');

      // Reset works
      bot2.send({ t: 'padReset' });
      const psR = await bot2.next((m) => m.t === 'padState' && m.reset);
      assert.strictEqual(psR.owned.length, 0);
      assert.strictEqual(psR.cash, PADS.START_CASH);
      bot2.close();
    });
  } finally {
    srvWrap.srv.kill();
    await wait(400);
  }

  console.log('\n=== 4. Old-save compatibility (missing padProto) & Phase 1 save auto-migration ===');
  {
    const liveDir = path.join(tmpDir, 'on-live', 'players');
    patchSavedPlayers(saveOn, liveDir, (p) => { delete p.padProto; });

    const srv2 = await startServer(PORT_ON, saveOn, { PADS_PROTO: '1' });
    try {
      const bot = await connectBot(PORT_ON);
      bot.send({ t: 'login', user: 'padTester', pass: 'testpass123' });
      await bot.next((m) => m.t === 'me');
      await checkAsync('Old save without padProto loads cleanly and enters Foundry with $100', async () => {
        bot.send({ t: 'padEnter' });
        const ps = await bot.next((m) => m.t === 'padState');
        assert.strictEqual(ps.inPads, true);
        assert.strictEqual(ps.cash, PADS.START_CASH);
        assert.strictEqual(ps.owned.length, 0);
      });
      bot.close();
    } finally {
      srv2.srv.kill();
      await wait(300);
    }

    // Now write a legacy Phase 1 padProto (no floors/floor/unlockedFloors) and verify auto-migration!
    patchSavedPlayers(saveOn, liveDir, (p) => {
      p.padProto = {
        theme: 'foundry',
        cash: 321,
        owned: ['dropper1', 'belt1', 'collector'],
        earned: 50,
        t: Date.now(),
        complete: false,
      };
    });

    const srv3 = await startServer(PORT_ON, saveOn, { PADS_PROTO: '1' });
    try {
      const bot = await connectBot(PORT_ON);
      bot.send({ t: 'login', user: 'padTester', pass: 'testpass123' });
      await bot.next((m) => m.t === 'me');
      await checkAsync('Phase 1 save auto-migrates pr.owned into floors[0].owned cleanly', async () => {
        bot.send({ t: 'padEnter' });
        const ps = await bot.next((m) => m.t === 'padState');
        assert.strictEqual(ps.floor, 0);
        assert.strictEqual(ps.unlockedFloors, 1);
        assert.strictEqual(ps.theme, 'foundry');
        assert.deepStrictEqual(ps.owned, ['dropper1', 'belt1', 'collector']);
        assert(ps.cash >= 321, `expected cash >= 321, got ${ps.cash}`);
        assert.strictEqual(ps.totalIncome, 10);
      });
      bot.close();
    } finally {
      srv3.srv.kill();
      await wait(300);
    }
  }

  console.log('\n=== 5. Phase 2 Multi-Floor Elevator Climbing & Combined Income Settlement ===');
  {
    const saveP2 = path.join(tmpDir, 'p2.json');
    const liveDirP2 = path.join(tmpDir, 'p2-live', 'players');

    // Step A: create player so save file exists
    let sA = await startServer(PORT_P2, saveP2, { PADS_PROTO: '1' });
    try {
      const bot = await connectBot(PORT_P2);
      bot.send({ t: 'signup', user: 'climber', pass: 'testpass123' });
      await bot.next((m) => m.t === 'me');
      bot.send({ t: 'padEnter' });
      await bot.next((m) => m.t === 'padState');
      bot.close();
    } finally {
      sA.srv.kill();
      await wait(400);
    }

    // Fund climber with $50,000 in padProto so we can buy all 24 Foundry pads & climb to Crystal Lab
    patchSavedPlayers(saveP2, liveDirP2, (p) => {
      p.padProto = PADS.newProto(Date.now());
      p.padProto.cash = 50000;
    });

    const sB = await startServer(PORT_P2, saveP2, { PADS_PROTO: '1' });
    try {
      const bot = await connectBot(PORT_P2);
      bot.send({ t: 'login', user: 'climber', pass: 'testpass123' });
      await bot.next((m) => m.t === 'me');
      bot.send({ t: 'padEnter' });
      const initPs = await bot.next((m) => m.t === 'padState');
      assert.strictEqual(initPs.floor, 0);
      assert.strictEqual(initPs.unlockedFloors, 1);

      await checkAsync('Cannot padGotoFloor to Floor 1 before Floor 0 set piece is built', async () => {
        bot.send({ t: 'padGotoFloor', floor: 1 });
        const e = await bot.next((m) => m.t === 'toast' && m.kind === 'err');
        assert(e.text.toLowerCase().includes('not unlocked'));
      });

      let floor0Income = 0;
      await checkAsync('Completing Floor 0 (casting_bay) unlocks Floor 1 without auto-teleporting', async () => {
        const owned = new Set();
        let lastGot = null;
        while (owned.size < PADS.THEMES.foundry.pads.length) {
          const avail = PADS.availablePads(owned, 'foundry');
          const p = avail[0];
          bot.send({ t: 'padMove', x: p.pos[0], z: p.pos[1] });
          bot.send({ t: 'padBuy', id: p.id });
          lastGot = await bot.next((m) => m.t === 'padGot' && m.id === p.id);
          owned.add(p.id);
        }
        assert.strictEqual(lastGot.isSetpiece, true);
        assert.strictEqual(lastGot.unlockedNext, true);
        assert.strictEqual(lastGot.floor, 0, 'must NOT auto-teleport when setpiece is bought');
        assert.strictEqual(lastGot.unlockedFloors, 2);
        floor0Income = lastGot.floorIncome;
        assert(floor0Income > 1000, `expected full Foundry income > $1000/s, got ${floor0Income}`);
      });

      await checkAsync('padGotoFloor(1) climbs to Crystal Lab (Floor 1), resets spawn, and keeps Floor 0 income running', async () => {
        bot.send({ t: 'padGotoFloor', floor: 1 });
        const ps = await bot.next((m) => m.t === 'padState' && m.floorChanged);
        assert.strictEqual(ps.floor, 1);
        assert.strictEqual(ps.theme, 'crystal');
        assert.strictEqual(ps.themeMeta.themeId, 'crystal');
        assert.strictEqual(ps.justEntered, true);
        assert.strictEqual(ps.owned.length, 0);
        assert.strictEqual(ps.x, PADS.ROOM.spawn[0]);
        assert.strictEqual(ps.z, PADS.ROOM.spawn[1]);
        assert.strictEqual(ps.floorIncome, 0);
        assert(Math.abs(ps.totalIncome - floor0Income) < 0.05, `totalIncome ${ps.totalIncome} != floor0Income ${floor0Income}`);
      });

      await checkAsync('Buying Floor 1 opening pads combines Floor 0 + Floor 1 scaled income & settles accurately', async () => {
        let lastGot = null;
        for (const id of ['seed_emitter', 'quartz_track', 'prism_collector']) {
          const p = PADS.padById(id, 'crystal');
          bot.send({ t: 'padMove', x: p.pos[0], z: p.pos[1] });
          bot.send({ t: 'padBuy', id });
          lastGot = await bot.next((m) => m.t === 'padGot' && m.id === id);
        }
        const expectedF1 = PADS.income(['seed_emitter', 'quartz_track', 'prism_collector'], 'crystal', 1, 1, PADS.floorTrait(1, 0));
        assert(lastGot.trait && lastGot.trait.id === 'rich_vein', 'Floor 2 (idx 1) has rich_vein trait');
        assert.strictEqual(lastGot.floorIncome, expectedF1);
        assert(Math.abs(lastGot.totalIncome - (floor0Income + expectedF1)) < 0.05);

        // Verify combined elapsed-time payout on server!
        let expectedGain = 0, actualGain = 0;
        for (let k = 0; k < 3; k++) {   // FUN-F: retry past a one-off reward payout
          bot.send({ t: 'padSync' });
          const s0 = await bot.next((m) => m.t === 'padState');
          await wait(1100);
          bot.send({ t: 'padSync' });
          const s1 = await bot.next((m) => m.t === 'padState');
          const dt = (s1.tNow - s0.tNow) / 1000;
          expectedGain = s1.totalIncome * dt; actualGain = s1.cash - s0.cash;
          if (Math.abs(actualGain - expectedGain) < expectedGain * 0.12 + 5) break;
        }
        assert(Math.abs(actualGain - expectedGain) < expectedGain * 0.12 + 5,
          `combined settlement mismatch: expected ~${expectedGain.toFixed(1)}, got ${actualGain.toFixed(1)}`);

        // Ride back down to Floor 0 and verify Floor 0 pads remain intact
        bot.send({ t: 'padGotoFloor', floor: 0 });
        const back0 = await bot.next((m) => m.t === 'padState' && m.floorChanged);
        assert.strictEqual(back0.floor, 0);
        assert.strictEqual(back0.theme, 'foundry');
        assert.strictEqual(back0.owned.length, 24);
        assert.strictEqual(back0.complete, true);
      });

      bot.close();
    } finally {
      sB.srv.kill();
      await wait(400);
    }
  }

  console.log('\n=== 6. Phase 5 Prestige (+50 Floors) & Auto-Build Cascade ===');
  {
    const saveP5 = path.join(tmpDir, 'p5.json');
    const liveDirP5 = path.join(tmpDir, 'p5-live', 'players');

    // Step A: create player
    const s1 = await startServer(PORT_P2, saveP5, { PADS_PROTO: '1' });
    try {
      const bot = await connectBot(PORT_P2);
      bot.send({ t: 'signup', user: 'prestiger', pass: 'testpass123' });
      await bot.next((m) => m.t === 'me');
      bot.send({ t: 'padEnter' });
      await bot.next((m) => m.t === 'padState');
      bot.close();
    } finally {
      s1.srv.kill();
      await wait(400);
    }

    // Step B: test early prestige rejection & Auto-Build rejection without $250K
    const s2 = await startServer(PORT_P2, saveP5, { PADS_PROTO: '1' });
    try {
      const bot = await connectBot(PORT_P2);
      bot.send({ t: 'login', user: 'prestiger', pass: 'testpass123' });
      await bot.next((m) => m.t === 'me');
      bot.send({ t: 'padEnter' });
      const ps0 = await bot.next((m) => m.t === 'padState');
      assert.strictEqual(ps0.prestige, 0);
      assert.strictEqual(ps0.maxFloors, 50);
      assert.strictEqual(ps0.canPrestige, false);
      assert.strictEqual(ps0.autoBuild, false);

      await checkAsync('Cannot prestige before completing 6 floors (unlockedFloors <= 6)', async () => {
        bot.send({ t: 'padPrestige' });
        const e = await bot.next((m) => m.t === 'toast' && m.kind === 'err');
        assert(e.text.toLowerCase().includes('6 floors') || e.text.toLowerCase().includes('prestige'));
      });

      await checkAsync('Cannot buy Auto-Build without $25,000,000', async () => {
        bot.send({ t: 'padBuyAutoBuild' });
        const e = await bot.next((m) => m.t === 'toast' && m.kind === 'err');
        assert(e.text.includes('25,000,000'));
      });

      bot.close();
    } finally {
      s2.srv.kill();
      await wait(400);
    }

    // Step C: seed 6 completed floors (unlockedFloors = 7), $300K cash, and a Robot Team to verify preservation
    const allFoundryIds = PADS.THEMES.foundry.pads.map((p) => p.id);
    const allCrystalIds = PADS.THEMES.crystal.pads.map((p) => p.id);
    const seedRobots = {
      slots: 4,
      inv: [{ uid: 'r_keep_1', id: 'smelter_bot', tier: 2 }],
      equipped: ['r_keep_1'],
      conveyor: [],
      nextUid: 2,
      conveyorAt: Date.now(),
    };
    patchSavedPlayers(saveP5, liveDirP5, (p) => {
      p.robots = JSON.parse(JSON.stringify(seedRobots));
      const pr = PADS.newProto(Date.now());
      pr.cash = 30000000;
      pr.unlockedFloors = 7;
      pr.floors = {
        0: { owned: allFoundryIds.slice() },
        1: { owned: allCrystalIds.slice() },
        2: { owned: [PADS.setpieceId('arcade')] },
        3: { owned: [PADS.setpieceId('garden')] },
        4: { owned: [PADS.setpieceId('ice')] },
        5: { owned: [PADS.setpieceId('quantum')] },
        6: { owned: [] },
      };
      p.padProto = pr;
    });

    const s3 = await startServer(PORT_P2, saveP5, { PADS_PROTO: '1' });
    try {
      const bot = await connectBot(PORT_P2);
      bot.send({ t: 'login', user: 'prestiger', pass: 'testpass123' });
      await bot.next((m) => m.t === 'me');
      bot.send({ t: 'padEnter' });
      const psReady = await bot.next((m) => m.t === 'padState');
      assert.strictEqual(psReady.canPrestige, true);
      assert.strictEqual(psReady.unlockedFloors, 7);

      await checkAsync('Buy Auto-Build deducts $25,000,000 and enables toggle ON/OFF', async () => {
        const cashBefore = psReady.cash;
        bot.send({ t: 'padBuyAutoBuild' });
        const psAuto = await bot.next((m) => m.t === 'padState' && m.autoBuildBought);
        assert.strictEqual(psAuto.autoBuild, true);
        assert.strictEqual(psAuto.autoBuildOn, true);
        assert(psAuto.cash <= cashBefore - 24900000, `expected ~$25M deducted (${cashBefore} -> ${psAuto.cash})`);

        // Toggle OFF then ON
        bot.send({ t: 'padToggleAutoBuild' });
        const psOff = await bot.next((m) => m.t === 'padState');
        assert.strictEqual(psOff.autoBuildOn, false);
        bot.send({ t: 'padToggleAutoBuild' });
        const psOn = await bot.next((m) => m.t === 'padState');
        assert.strictEqual(psOn.autoBuildOn, true);
      });

      await checkAsync('padPrestige increments prestige, adds +50 maxFloors, resets floors to $100, preserves Auto-Build & Robots', async () => {
        bot.send({ t: 'padPrestige' });
        const psP = await bot.next((m) => m.t === 'padState' && m.prestiged);
        assert.strictEqual(psP.prestige, 1);
        assert.strictEqual(psP.traitSeed, 1);
        assert.strictEqual(psP.prestigeMult, 1.75);
        assert.strictEqual(psP.maxFloors, 100);
        assert.strictEqual(psP.floor, 0);
        assert.strictEqual(psP.unlockedFloors, 1);
        assert.strictEqual(psP.owned.length, 0);
        assert.strictEqual(psP.cash, PADS.START_CASH);
        assert.strictEqual(psP.justEntered, true);
        assert.strictEqual(psP.autoBuild, true, 'autoBuild must survive prestige');
        assert.strictEqual(psP.autoBuildOn, true, 'autoBuildOn must survive prestige');

        // Verify p.robots survived prestige intact via roboState
        bot.send({ t: 'roboState' });
        const rb = await bot.next((m) => m.t === 'roboState');
        assert.strictEqual(rb.slots, 4, 'robot slots must survive prestige');
        assert.strictEqual(rb.inv.length, 1, 'robot inventory must survive prestige');
        assert.strictEqual(rb.inv[0].uid, 'r_keep_1');
      });

      await checkAsync('padAutoStep cascades remembered pads in valid requires order, deducts exact cost, and applies ×1.75 prestige boost', async () => {
        // Turn OFF first: padAutoStep should do nothing
        bot.send({ t: 'padToggleAutoBuild' });
        const offSt = await bot.next((m) => m.t === 'padState');
        assert.strictEqual(offSt.autoBuildOn, false);
        bot.send({ t: 'padAutoStep' });
        await wait(150);
        bot.send({ t: 'padSync' });
        const afterOff = await bot.next((m) => m.t === 'padState');
        assert.strictEqual(afterOff.owned.length, 0, 'padAutoStep must not buy while Auto-Build is OFF');

        // Turn ON and step through opening 3 pads ($25 + $35 + $40 = $100)
        bot.send({ t: 'padToggleAutoBuild' });
        await bot.next((m) => m.t === 'padState');

        const expectedOrder = ['dropper1', 'belt1', 'collector'];
        const expectedCashAfter = [75, 40, 0];
        let lastGot = null;
        for (let i = 0; i < expectedOrder.length; i++) {
          bot.send({ t: 'padAutoStep' });
          const got = await bot.next((m) => m.t === 'padGot');
          assert.strictEqual(got.autoBuilt, true);
          assert.strictEqual(got.id, expectedOrder[i], `step ${i} expected ${expectedOrder[i]}, got ${got.id}`);
          assert(Math.abs(got.cash - expectedCashAfter[i]) < 0.5, `step ${i} cash ${got.cash} != ${expectedCashAfter[i]}`);
          lastGot = got;
        }
        // Opening 3 pads base income is $10/s; with Prestige 1 (x1.75) and our equipped robot, income must be >= $17.5/s
        assert(lastGot.totalIncome >= 17.5, `expected prestige-boosted income >= $17.5/s, got ${lastGot.totalIncome}`);
        // Confirm exact prestige multiplier without robot by checking PADS.totalIncome directly
        assert.strictEqual(PADS.totalIncome({ prestige: 1, floors: { 0: { owned: expectedOrder } } }), 17.5);
      });

      bot.close();
    } finally {
      s3.srv.kill();
      await wait(400);
    }

    // Step D: R51 Starting-Floor Skip upgrade & Prestige auto-completion of earlier floors
    patchSavedPlayers(saveP5, liveDirP5, (p) => {
      const pr = PADS.newProto(Date.now());
      pr.cash = 100000000; // covers Skip Lv.1 ($10M) + Lv.2 ($80M)
      pr.unlockedFloors = 7;
      pr.floors = {
        0: { owned: allFoundryIds.slice() },
        1: { owned: allCrystalIds.slice() },
        2: { owned: [PADS.setpieceId('arcade')] },
        3: { owned: [PADS.setpieceId('garden')] },
        4: { owned: [PADS.setpieceId('ice')] },
        5: { owned: [PADS.setpieceId('quantum')] },
        6: { owned: [] },
      };
      p.padProto = pr;
    });

    const s4 = await startServer(PORT_P2, saveP5, { PADS_PROTO: '1' });
    try {
      const bot = await connectBot(PORT_P2);
      bot.send({ t: 'login', user: 'prestiger', pass: 'testpass123' });
      await bot.next((m) => m.t === 'me');
      bot.send({ t: 'padEnter' });
      const psInit = await bot.next((m) => m.t === 'padState');
      assert.strictEqual(psInit.skipFloors, 0);
      assert.strictEqual(psInit.nextSkipCost, 10000000);

      await checkAsync('R51: padBuyFloorSkip purchases Lv.1 ($10M) & Lv.2 ($80M), rejects Lv.3 ($640M) without cash', async () => {
        bot.send({ t: 'padBuyFloorSkip' });
        const s1st = await bot.next((m) => m.t === 'padState' && m.floorSkipBought);
        assert.strictEqual(s1st.skipFloors, 1);
        assert.strictEqual(s1st.nextSkipCost, 80000000);

        bot.send({ t: 'padBuyFloorSkip' });
        const s2nd = await bot.next((m) => m.t === 'padState' && m.floorSkipBought);
        assert.strictEqual(s2nd.skipFloors, 2);
        assert.strictEqual(s2nd.nextSkipCost, 640000000);

        bot.send({ t: 'padBuyFloorSkip' });
        const errMsg = await bot.next((m) => m.t === 'toast' && m.kind === 'err');
        assert(errMsg.text.includes('640,000,000'), `expected $640,000,000 error, got: ${errMsg.text}`);
      });

      await checkAsync('R51: padPrestige with skipFloors=2 starts on Floor 3 (arcade) with Floors 1-2 auto-completed', async () => {
        bot.send({ t: 'padPrestige' });
        const psSkip = await bot.next((m) => m.t === 'padState' && m.prestiged);
        assert.strictEqual(psSkip.skipFloors, 2, 'skipFloors must survive prestige');
        assert.strictEqual(psSkip.floor, 2, 'should start on floor index 2 (Floor 3)');
        assert.strictEqual(psSkip.unlockedFloors, 3, 'Floors 1-3 unlocked');
        assert.strictEqual(psSkip.theme, 'arcade');
        assert.strictEqual(psSkip.owned.length, 0, 'starting floor itself starts fresh');
        assert.strictEqual(psSkip.floorSummaries.length, 3);
        assert.strictEqual(psSkip.floorSummaries[0].complete, true, 'Floor 1 auto-completed');
        assert.strictEqual(psSkip.floorSummaries[0].ownedCount, PADS.THEMES.foundry.pads.length);
        assert.strictEqual(psSkip.floorSummaries[1].complete, true, 'Floor 2 auto-completed');
        assert.strictEqual(psSkip.floorSummaries[1].ownedCount, PADS.THEMES.crystal.pads.length);
        assert(psSkip.totalIncome > 1000, `auto-completed floors must immediately generate income, got ${psSkip.totalIncome}`);
      });

      await checkAsync('B18/B19/B21 live: padBuyBulk, padRareOre trophy tracking & padPinTrophy', async () => {
        // Wait briefly for auto-completed Floors 1-2 (> $1000/s) to settle cash for Floor 3's scaled opening pads
        await wait(2500);   // FUN-C curve: Floor 3's opening costs ~$59k
        bot.send({ t: 'padBuyBulk', floor: 2, maxCount: 3 });
        const psBulk = await bot.next((m) => m.t === 'padState' && Array.isArray(m.bulkBought));
        assert.strictEqual(psBulk.bulkBought.length, 3, `expected 3 opening pads bulk-bought, got ${psBulk.bulkBought.length}`);
        assert.deepStrictEqual(psBulk.bulkBought.map((b) => b.id), ['cab_a1', 'token_track', 'prize_counter']);
        assert(psBulk.breakpoints && psBulk.breakpoints.mult === 1);

        // Log a rare mutated ore (frozen + molten) -> sets trophy & increments mutStats
        bot.send({ t: 'padRareOre', mutations: ['frozen', 'molten'] });
        const psRare1 = await bot.next((m) => m.t === 'padState' && m.rareOreLogged);
        assert.strictEqual(psRare1.newTrophy, true);
        assert(psRare1.trophy && psRare1.trophy.mult === 3.96, `expected 3.96x trophy, got ${psRare1.trophy && psRare1.trophy.mult}`);
        assert.strictEqual(psRare1.mutStats.frozen, 1);
        assert.strictEqual(psRare1.mutStats.molten, 1);
        assert.strictEqual(psRare1.mutStats.combos, 1);

        // Pin the trophy -> subsequent higher-mult ore should NOT overwrite pinned trophy
        bot.send({ t: 'padPinTrophy' });
        const psPin = await bot.next((m) => m.t === 'padState' && m.trophyUpdated);
        assert.strictEqual(psPin.trophy.pinned, true);

        bot.send({ t: 'padRareOre', mutations: ['frozen', 'molten', 'prismatic'] });
        const psRare2 = await bot.next((m) => m.t === 'padState' && m.rareOreLogged);
        assert.strictEqual(psRare2.newTrophy, false, 'pinned trophy must not be overwritten');
        assert.strictEqual(psRare2.trophy.mult, 3.96);
        assert.strictEqual(psRare2.mutStats.prismatic, 1);
        assert.strictEqual(psRare2.mutStats.bestMult, 15.84);
      });

      bot.close();
    } finally {
      s4.srv.kill();
      await wait(400);
    }
  }

  // Small simulation printout estimating when a normal player can first afford Auto-Build ($25M)
  console.log('\n=== 7. Auto-Build ($25M) Economy Affordability Simulation ===');
  {
    let cash = PADS.START_CASH;
    let totalSec = 0;
    let firstAffordAt = null;
    const floors = {};
    let unlocked = 1;

    for (let fi = 0; fi < 10 && !firstAffordAt; fi++) {
      const meta = PADS.floorMeta(fi);
      const th = PADS.THEMES[meta.themeId];
      floors[fi] = { owned: [] };
      const owned = floors[fi].owned;

      while (owned.length < th.pads.length) {
        const avail = PADS.availablePads(owned, meta.themeId);
        // Normal player picks the cheapest available pad (greedy)
        avail.sort((a, b) => PADS.padCost(a, fi) - PADS.padCost(b, fi));
        const nextPad = avail[0];
        const cost = PADS.padCost(nextPad, fi);
        const rate = PADS.totalIncome({ floors, prestige: 0 });

        if (cash >= PADS.AUTOBUILD_COST && !firstAffordAt) {
          firstAffordAt = { floor: fi + 1, label: meta.label, totalSec, rate, cash };
          break;
        }
        if (rate > 0 && cash < PADS.AUTOBUILD_COST) {
          // Check if saving right now reaches $250K faster than 60s
          const secToAuto = (PADS.AUTOBUILD_COST - cash) / rate;
          if (secToAuto <= 60) {
            totalSec += secToAuto;
            cash = PADS.AUTOBUILD_COST;
            firstAffordAt = { floor: fi + 1, label: meta.label, totalSec, rate, cash };
            break;
          }
        }
        if (cash < cost) {
          const dt = (cost - cash) / Math.max(rate, 1e-6);
          totalSec += dt;
          cash = cost;
        }
        cash -= cost;
        owned.push(nextPad.id);
        if (nextPad.kind === 'setpiece') unlocked = fi + 2;
      }
    }
    if (firstAffordAt) {
      const mins = (firstAffordAt.totalSec / 60).toFixed(1);
      console.log(`  📊 First affordable Auto-Build ($${PADS.AUTOBUILD_COST.toLocaleString()}): Floor ${firstAffordAt.floor} (${firstAffordAt.label}), ~${mins} min into run 1 at +$${Math.round(firstAffordAt.rate).toLocaleString()}/s.`);
      console.log(`  📊 Context: 250 floors × ~22 pads = ~5,500 manual buys (~3h+ by hand) vs ~20 min visible cascade at 220ms/pad.`);
    }
  }

  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  console.log(`\nPad prototype tests: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
