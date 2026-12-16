'use strict';
// 🚀 Automated unit + mock-server tests for Phase 4 Existing-Tower Conversion & One-Time Restart Card.
// Covers: switch-off gating, fresh vs veteran needsPrompt, deterministic & idempotent convertTowerToPads
// with income >= oldIncomePerSec guarantee, choice='keep' one-time flow, choice='restart' confirmation
// guards (RESTART exact caps or heldMs >= 2800), pre-reset JSON backup & abort-on-backup-failure,
// fullResetPlayer erasure & identity preservation, and close/disconnect non-consent.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PADS = require(path.join(ROOT, 'shared', 'pads.js'));
const makePads = require(path.join(ROOT, 'pads-server.js'));
const makePadsLaunch = require(path.join(ROOT, 'pads-launch-server.js'));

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

function makeVeteranPlayer(overrides = {}) {
  return {
    // Identity & plot (MUST be kept on full reset)
    id: 'usr-vet/42:alpha',
    name: 'VeteranTycoon',
    pwHash: 'scrypt$deadbeef',
    pass: 'legacy-hash',
    tokens: ['tok_abc', 'tok_xyz'],
    created: 1690000000000,
    mod: true,
    home: [3, -2],
    claims: ['3,-2'],
    plotPicked: true,
    color: 'hsl(210,75%,60%)',

    // Tower progress (erased on restart, converted on keep)
    floors: 8,
    asc: 1,
    machines: [
      { k: 'dropper', f: 0, lv: 5 },
      { k: 'belt', f: 0 },
      { k: 'export', f: 0 },
      { k: 'dropper', f: 1, lv: 4 },
      { k: 'dropper', f: 2, lv: 3 },
      { k: 'dropper', f: 3, lv: 2 },
    ],
    cash: 125000,
    lifetime: 9500000,
    net: 12000000,
    stars: 42,
    starFloor: 5,
    shop: { speed: 3, value: 2 },
    pledge: 'works_a',
    run: { a: 1, d: { g1: 1, g2: 1 } },
    runBest: { f: { 5: 12000 } },
    runLast: { f: 8 },
    medals: { 0: 3, 1: 2 },
    codex: { g: { iron: 1 }, ck: { 1: 1 } },
    quest: 14,
    crates: 7,
    keys: { common: 5, rare: 2, legendary: 1, bsm: 3 },
    boosts: { cash2x: 9999999999999 },
    boostInv: { 'xp2x:15': 3 },
    level: 27,
    xp: 4200,
    streak: 9,
    lastDaily: '2026-12-15',
    guild: 'g_titans',

    // Side modes (preserved on keep, erased on restart)
    mine: { rank: 12, prestige: 2, shards: 8400, ptok: 5, ench: { fortune: 4 }, pshop: { autosell: 1 }, mined: 45000 },
    purr: { b: 99999, e: 500000, asc: 3, pets: 1200, a: ['a1', 'a2'] },
    robots: {
      slots: 6,
      inv: [{ uid: 'r_1', id: 'omega_mech', tier: 2 }, { uid: 'r_2', id: 'smelter_bot', tier: 1 }],
      equipped: ['r_1', 'r_2'],
    },
    bsm: { v2: true, cur: 18, scrap: 5500, rank: 4, best: 18, guns: { pistol: { d: 3, r: 2, c: 1 }, rifle: { d: 2, r: 2, c: 2 } }, gun: 'rifle', cores: 15 },
    pkr: { coins: 900, stars: 12, lv: { l1: { t: 14200 } } },
    cos: { own: ['hat_crown', 'trail_fire'], eq: { hat: 'hat_crown' } },
    tcos: { own: ['wall_gold'], eq: { wall: 'wall_gold' } },
    ach: { rich1: 3, floors1: 2 },
    playtime: 7200,
    stats: { produced: { iron: 5000 }, sold: 4000, crates: 12, playtime: 7200, c: { floorsBuilt: 57 } },
    ...overrides,
  };
}

function makeMockCtx(opts = {}) {
  let clock = opts.startTime || 1_750_000_000_000;
  const sent = [];
  const errs = [];
  const toasts = [];
  const ctx = {
    enabled: opts.enabled,
    now: () => clock,
    backupDir: opts.backupDir,
    getOldIncome: opts.getOldIncome,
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

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pads-launch-test-'));

try {
  console.log('=== 1. Exports & Copy Truth ===');

  check('Exports RESET_ERASED_LIST, RESET_KEPT_LIST, and exact design copy', () => {
    assert(Array.isArray(makePadsLaunch.RESET_ERASED_LIST) && makePadsLaunch.RESET_ERASED_LIST.length >= 5);
    assert(Array.isArray(makePadsLaunch.RESET_KEPT_LIST) && makePadsLaunch.RESET_KEPT_LIST.length >= 3);
    assert.strictEqual(makePadsLaunch.LAUNCH_COPY.title, 'RESTART FOR THE BEST EXPERIENCE?');
    assert.strictEqual(makePadsLaunch.LAUNCH_COPY.confirmTitle, 'FULL RESET — ERASE ALL GAME PROGRESS?');
    assert.strictEqual(makePadsLaunch.LAUNCH_COPY.yesLabel, 'YES, RESTART');
    assert.strictEqual(makePadsLaunch.LAUNCH_COPY.noLabel, 'NO, KEEP MY TOWER');
    assert.strictEqual(makePadsLaunch.CONFIRM_WORD, 'RESTART');
    assert.strictEqual(makePadsLaunch.HOLD_CONFIRM_MS, 2800);

    const launch = makePadsLaunch({ enabled: true });
    assert.deepStrictEqual(launch.RESET_ERASED_LIST, makePadsLaunch.RESET_ERASED_LIST);
    assert.deepStrictEqual(launch.RESET_KEPT_LIST, makePadsLaunch.RESET_KEPT_LIST);
  });

  console.log('=== 2. Switch-Off Gating ===');

  check('Switch off (enabled=false): needsPrompt is false and padLaunchChoice rejects', () => {
    const m = makeMockCtx({ enabled: false, backupDir: path.join(tmpRoot, 'off') });
    const launch = makePadsLaunch(m.ctx);
    const p = makeVeteranPlayer();
    const s = { p };

    assert.strictEqual(launch.enabled, false);
    assert.strictEqual(launch.needsPrompt(p), false);
    assert.strictEqual(p.padLaunchChoice, undefined, 'must not mutate choice when switch is off');

    const okKeep = launch.handlers.padLaunchChoice(s, { choice: 'keep' });
    assert.strictEqual(okKeep, false);
    assert(m.errs.length === 1 && /disabled/i.test(m.lastErr()));

    const okRestart = launch.handlers.padLaunchChoice(s, { choice: 'restart', confirmText: 'RESTART' });
    assert.strictEqual(okRestart, false);
    assert.strictEqual(m.sent.length, 0);
    assert.strictEqual(p.floors, 8);
  });

  console.log('=== 3. ensure() & needsPrompt() (Fresh vs Veteran) ===');

  check('ensure(p) initializes padLaunchChoice=null safely for old saves', () => {
    const launch = makePadsLaunch({ enabled: true });
    const p = { id: 'old-1', floors: 4 };
    launch.ensure(p);
    assert.strictEqual(p.padLaunchChoice, null);

    p.padLaunchChoice = 'bogus_value';
    launch.ensure(p);
    assert.strictEqual(p.padLaunchChoice, null);

    p.padLaunchChoice = 'keep';
    launch.ensure(p);
    assert.strictEqual(p.padLaunchChoice, 'keep');
  });

  check('Fresh player skips prompt and gets padLaunchChoice="new"', () => {
    const launch = makePadsLaunch({ enabled: true });
    const fresh = { id: 'new-1', floors: 1, asc: 0, playtime: 12, stats: { playtime: 12 } };
    assert.strictEqual(launch.needsPrompt(fresh), false);
    assert.strictEqual(fresh.padLaunchChoice, 'new');
    // Calling again stays false
    assert.strictEqual(launch.needsPrompt(fresh), false);
  });

  check('Veteran players (by floors>1, asc>0, or stats.playtime>60) trigger needsPrompt === true', () => {
    const launch = makePadsLaunch({ enabled: true });

    const byFloors = { id: 'v1', floors: 2, asc: 0, stats: { playtime: 0 } };
    assert.strictEqual(launch.needsPrompt(byFloors), true);
    assert.strictEqual(byFloors.padLaunchChoice, null);

    const byAsc = { id: 'v2', floors: 1, asc: 1, stats: { playtime: 0 } };
    assert.strictEqual(launch.needsPrompt(byAsc), true);

    const byTime = { id: 'v3', floors: 1, asc: 0, stats: { playtime: 61 } };
    assert.strictEqual(launch.needsPrompt(byTime), true);

    const alreadyDone = { id: 'v4', floors: 10, padLaunchChoice: 'keep' };
    assert.strictEqual(launch.needsPrompt(alreadyDone), false);
  });

  console.log('=== 4. convertTowerToPads() Determinism, Idempotency & Income Guarantee ===');

  check('convertTowerToPads guarantees totalIncome >= oldIncomePerSec across scales and valid prereqs', () => {
    const m = makeMockCtx({ enabled: true });
    const launch = makePadsLaunch(m.ctx);
    const padsSrv = makePads({ send: () => {}, err: () => {} });

    const cases = [
      { floors: 1, asc: 0, oldIncome: 0 },
      { floors: 2, asc: 0, oldIncome: 50 },
      { floors: 3, asc: 0, oldIncome: 25000 },
      { floors: 5, asc: 0, oldIncome: 750000 },
      { floors: 12, asc: 1, oldIncome: 50_000_000 },
      { floors: 4, asc: 0, oldIncome: 1e12 },
    ];

    for (const tc of cases) {
      const p = makeVeteranPlayer({ floors: tc.floors, asc: tc.asc });
      const pr = launch.convertTowerToPads(p, tc.oldIncome);
      const total = PADS.totalIncome(pr);
      assert(
        total + 1e-9 >= tc.oldIncome,
        `expected totalIncome (${total}) >= oldIncome (${tc.oldIncome}) for floors=${tc.floors}`
      );

      // Verify every owned pad on every floor is valid and meets prerequisites
      for (const [key, fl] of Object.entries(pr.floors)) {
        const fi = Number(key);
        const meta = PADS.floorMeta(fi);
        const builtSoFar = new Set();
        for (const id of fl.owned) {
          const pad = PADS.padById(id, meta.themeId);
          assert(pad, `invalid pad id ${id} on floor ${fi} (${meta.themeId})`);
          assert(!builtSoFar.has(id), `duplicate pad id ${id} on floor ${fi}`);
          assert(PADS.reqsMet(pad, builtSoFar), `prereqs not met for ${id} on floor ${fi}`);
          builtSoFar.add(id);
        }
      }

      // Verify pads-server.js ensure() accepts converted state without dropping pads
      const beforeFloors = JSON.stringify(pr.floors);
      padsSrv.ensure(p);
      assert.strictEqual(JSON.stringify(p.padProto.floors), beforeFloors);
    }
  });

  check('convertTowerToPads is strictly deterministic and idempotent (even as clock advances)', () => {
    const m = makeMockCtx({ enabled: true });
    const launch = makePadsLaunch(m.ctx);
    const p = makeVeteranPlayer({ floors: 6, asc: 0 });

    const robotsBefore = JSON.stringify(p.robots);
    const mineBefore = JSON.stringify(p.mine);
    const purrBefore = JSON.stringify(p.purr);
    const cosBefore = JSON.stringify(p.cos);
    const achBefore = JSON.stringify(p.ach);

    launch.convertTowerToPads(p, 180000);
    const firstSnapshot = JSON.parse(JSON.stringify(p.padProto));

    m.advance(60000); // advance clock 60 seconds
    launch.convertTowerToPads(p, 180000);
    const secondSnapshot = JSON.parse(JSON.stringify(p.padProto));

    assert.deepStrictEqual(secondSnapshot, firstSnapshot, 'running convertTowerToPads twice must produce identical padProto');

    // Side modes, cosmetics, achievements must be untouched
    assert.strictEqual(JSON.stringify(p.robots), robotsBefore);
    assert.strictEqual(JSON.stringify(p.mine), mineBefore);
    assert.strictEqual(JSON.stringify(p.purr), purrBefore);
    assert.strictEqual(JSON.stringify(p.cos), cosBefore);
    assert.strictEqual(JSON.stringify(p.ach), achBefore);
  });

  console.log('=== 5. choice: "keep" One-Time Handler Flow ===');

  check('choice="keep" converts once, sets flag, never asks again, rejects second attempt', () => {
    const m = makeMockCtx({
      enabled: true,
      getOldIncome: () => 420000,
    });
    const launch = makePadsLaunch(m.ctx);
    const p = makeVeteranPlayer({ floors: 5, asc: 0 });
    const s = { p };

    assert.strictEqual(launch.needsPrompt(p), true);

    const ok = launch.handlers.padLaunchChoice(s, { choice: 'keep' });
    assert.strictEqual(ok, true);
    assert.strictEqual(p.padLaunchChoice, 'keep');
    assert.strictEqual(launch.needsPrompt(p), false);
    assert(PADS.totalIncome(p.padProto) >= 420000);

    const msg = m.lastSent();
    assert.strictEqual(msg.t, 'padLaunchDone');
    assert.strictEqual(msg.choice, 'keep');
    assert(msg.income >= 420000);

    // Second attempt must be rejected (even trying 'restart'!)
    m.clear();
    const ok2 = launch.handlers.padLaunchChoice(s, { choice: 'restart', confirmText: 'RESTART' });
    assert.strictEqual(ok2, false);
    assert.strictEqual(p.padLaunchChoice, 'keep');
    assert.strictEqual(p.floors, 5, 'second attempt must not reset player');
    assert(m.errs.length === 1 && /already/i.test(m.lastErr()));
  });

  console.log('=== 6. choice: "restart" Guardrails & Failure Handling ===');

  check('choice="restart" rejects missing confirmation, lowercase text, short hold, and unknown choices', () => {
    const bdir = path.join(tmpRoot, 'reject-test');
    const m = makeMockCtx({ enabled: true, backupDir: bdir });
    const launch = makePadsLaunch(m.ctx);
    const p = makeVeteranPlayer();
    const s = { p };
    const snapBefore = JSON.stringify(p);

    const badMessages = [
      { choice: 'restart' },
      { choice: 'restart', confirmText: 'restart' },       // lowercase must fail
      { choice: 'restart', confirmText: 'Restart' },
      { choice: 'restart', confirmText: 'RESTART ' },      // trailing space must fail
      { choice: 'restart', heldMs: 0 },
      { choice: 'restart', heldMs: 2799 },                 // < 2800ms must fail
      { choice: 'restart', heldMs: '3000' },               // non-number must fail
      { choice: 'restart', heldMs: NaN },
      { choice: 'yes' },
      { choice: 'cancel' },
      { choice: '' },
      {},
      null,
    ];

    for (const payload of badMessages) {
      m.clear();
      const ok = launch.handlers.padLaunchChoice(s, payload);
      assert.strictEqual(ok, false, `expected reject for ${JSON.stringify(payload)}`);
      assert.strictEqual(m.sent.length, 0, 'must not send padLaunchDone on reject');
      assert.strictEqual(p.padLaunchChoice, null, 'must keep padLaunchChoice=null on reject');
    }

    // No backup file should have been created, and player state must be untouched
    assert.strictEqual(fs.existsSync(bdir), false, 'backup dir must not be created on rejected restart');
    const pAfter = { ...p };
    delete pAfter.padLaunchChoice;
    assert.strictEqual(JSON.stringify(pAfter), snapBefore);
  });

  check('choice="restart" aborts reset cleanly if backupPlayer fails', () => {
    // Point backupDir through a regular file so fs.mkdirSync fails
    const blockerFile = path.join(tmpRoot, 'not-a-dir');
    fs.writeFileSync(blockerFile, 'block', 'utf8');
    const badBackupDir = path.join(blockerFile, 'nested');

    const m = makeMockCtx({ enabled: true, backupDir: badBackupDir });
    const launch = makePadsLaunch(m.ctx);
    const p = makeVeteranPlayer();
    const s = { p };

    const ok = launch.handlers.padLaunchChoice(s, { choice: 'restart', confirmText: 'RESTART' });
    assert.strictEqual(ok, false);
    assert.strictEqual(p.padLaunchChoice, null);
    assert.strictEqual(p.floors, 8, 'player floors must remain untouched when backup fails');
    assert.strictEqual(p.cash, 125000, 'player cash must remain untouched when backup fails');
    assert(m.errs.length === 1 && /backup/i.test(m.lastErr()));
    assert.strictEqual(m.sent.length, 0);
  });

  console.log('=== 7. choice: "restart" Full Backup + Reset + Identity Preservation ===');

  check('choice="restart" with confirmText="RESTART" backs up first, wipes progress, keeps identity', () => {
    const bdir = path.join(tmpRoot, 'restart-text');
    const m = makeMockCtx({ enabled: true, backupDir: bdir });
    const launch = makePadsLaunch(m.ctx);
    const p = makeVeteranPlayer();
    const s = { p };

    const ok = launch.handlers.padLaunchChoice(s, { choice: 'restart', confirmText: 'RESTART' });
    assert.strictEqual(ok, true);
    assert.strictEqual(p.padLaunchChoice, 'restart');
    assert.strictEqual(launch.needsPrompt(p), false);

    const msg = m.lastSent();
    assert.strictEqual(msg.t, 'padLaunchDone');
    assert.strictEqual(msg.choice, 'restart');
    assert(typeof msg.backupPath === 'string' && fs.existsSync(msg.backupPath), 'backup file must exist');
    assert(/^pre-reset-usr-vet_42_alpha-\d+\.json$/.test(path.basename(msg.backupPath)));

    // Verify backup JSON contains the pre-reset veteran progress
    const backupData = JSON.parse(fs.readFileSync(msg.backupPath, 'utf8'));
    assert.strictEqual(backupData.playerId, 'usr-vet/42:alpha');
    assert.strictEqual(backupData.player.floors, 8);
    assert.strictEqual(backupData.player.cash, 125000);
    assert.strictEqual(backupData.player.mine.rank, 12);
    assert.strictEqual(backupData.player.robots.slots, 6);
    assert.strictEqual(backupData.player.purr.asc, 3);

    // Verify ALL game progress was erased
    assert.strictEqual(p.floors, 1);
    assert.deepStrictEqual(p.machines, []);
    assert.strictEqual(p.cash, 500);
    assert.strictEqual(p.lifetime, 0);
    assert.strictEqual(p.net, 0);
    assert.strictEqual(p.stars, 0);
    assert.strictEqual(p.asc, 0);
    assert.deepStrictEqual(p.medals, {});
    assert.strictEqual(p.quest, 0);
    assert.strictEqual(p.crates, 0);
    assert.deepStrictEqual(p.boosts, {});
    assert.deepStrictEqual(p.boostInv, {});
    assert.strictEqual(p.padProto.floor, 0);
    assert.strictEqual(p.padProto.unlockedFloors, 1);
    assert.deepStrictEqual(p.padProto.owned, []);
    assert.strictEqual(p.padProto.cash, PADS.START_CASH);
    assert.strictEqual(p.mine.rank, 0);
    assert.strictEqual(p.mine.prestige, 0);
    assert.strictEqual(p.mine.shards, 0);
    assert.strictEqual(p.purr, undefined);
    assert.strictEqual(p.robots.slots, 3);
    assert.deepStrictEqual(p.robots.inv, []);
    assert.deepStrictEqual(p.robots.equipped, []);
    assert.strictEqual(p.bsm.cur, 1);
    assert.strictEqual(p.bsm.scrap, 0);
    assert.strictEqual(p.pkr, undefined);
    assert.deepStrictEqual(p.cos.own, []);
    assert.deepStrictEqual(p.ach, {});
    assert.strictEqual(p.stats.playtime, 0);

    // Verify login identity & plot were preserved
    assert.strictEqual(p.id, 'usr-vet/42:alpha');
    assert.strictEqual(p.name, 'VeteranTycoon');
    assert.strictEqual(p.pwHash, 'scrypt$deadbeef');
    assert.strictEqual(p.pass, 'legacy-hash');
    assert.deepStrictEqual(p.tokens, ['tok_abc', 'tok_xyz']);
    assert.strictEqual(p.created, 1690000000000);
    assert.strictEqual(p.mod, true);
    assert.deepStrictEqual(p.home, [3, -2]);
    assert.deepStrictEqual(p.claims, ['3,-2']);
    assert.strictEqual(p.plotPicked, true);

    // Second attempt must be rejected
    m.clear();
    assert.strictEqual(launch.handlers.padLaunchChoice(s, { choice: 'keep' }), false);
  });

  check('choice="restart" with heldMs=3000 (and boundary 2800) backs up and resets', () => {
    const bdir = path.join(tmpRoot, 'restart-hold');
    const m = makeMockCtx({ enabled: true, backupDir: bdir });
    const launch = makePadsLaunch(m.ctx);

    const p1 = makeVeteranPlayer({ id: 'hold-3000' });
    assert.strictEqual(launch.handlers.padLaunchChoice({ p: p1 }, { choice: 'restart', heldMs: 3000 }), true);
    assert.strictEqual(p1.padLaunchChoice, 'restart');
    assert.strictEqual(p1.floors, 1);
    assert(fs.existsSync(m.lastSent().backupPath));

    m.advance(1000);
    const p2 = makeVeteranPlayer({ id: 'hold-2800' });
    assert.strictEqual(launch.handlers.padLaunchChoice({ p: p2 }, { choice: 'restart', heldMs: 2800 }), true);
    assert.strictEqual(p2.padLaunchChoice, 'restart');
    assert.strictEqual(p2.floors, 1);
    assert(fs.existsSync(m.lastSent().backupPath));
  });

  console.log('=== 8. Closing / Disconnecting Without Choice ===');

  check('Closing modal or disconnecting without sending padLaunchChoice leaves player 100% untouched', () => {
    const m = makeMockCtx({ enabled: true, backupDir: path.join(tmpRoot, 'disconnect') });
    const launch = makePadsLaunch(m.ctx);
    const p = makeVeteranPlayer();

    // Simulate login: ensure + needsPrompt check, then player disconnects without sending padLaunchChoice
    launch.ensure(p);
    assert.strictEqual(launch.needsPrompt(p), true);
    const snapshot = JSON.stringify(p);

    // Simulate reconnect on next login: still prompted, data 100% untouched
    assert.strictEqual(p.padLaunchChoice, null);
    assert.strictEqual(launch.needsPrompt(p), true);
    assert.strictEqual(JSON.stringify(p), snapshot);
  });
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
console.log('ALL PADS LAUNCH TESTS PASSED');
