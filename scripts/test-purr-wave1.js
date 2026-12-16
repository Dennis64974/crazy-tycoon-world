// node scripts/test-purr-wave1.js — Tests for Purr Tycoon B38 (pacing), B39 (discount hook), B40 (34 garden plants + 17 market goods).
// Uses TEST_PORT (default 4656). Never touches data/world3.json.
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawn } = require('node:child_process');
const WebSocket = require('ws');
const P = require('../shared/purr.js');

let passed = 0;
const ok = (c, msg) => { assert.ok(c, msg); passed++; };
const approx = (a, b, msg) => ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${msg}: got ${a}, expected ${b}`);

// ---- B38: Pacing smoothing (no ~1000x cliff) ----
{
  const r = P.newPurr(0);
  r.n = [150, 75, 75, 75, 75, 50, 25, 10];
  r.u = ['lp0', 'lp1', 'lp2', 'b2', 'b3', 'b4', 'b5', 'b6'];
  const before = P.basePps(r);
  // Buying lp3 + b7 + s5 together should be a smooth step, nowhere near 1000x
  r.u.push('lp3', 'b7', 's5');
  const after = P.basePps(r);
  const ratio = after / before;
  ok(ratio > 1.2 && ratio < 25, `B38 combined lp3+b7+s5 jump is smooth (${ratio.toFixed(2)}x, well below 1000x)`);
  ok(P.UP.lp3.mult === 5 && P.UP.lp3.cost === 1e11, 'lp3 smoothed to 5x at 1e11');
  ok(P.UP.lp4 && P.UP.lp4.mult === 5 && P.UP.lp4.at === 200, 'lp4 Quadrillion Paws added at 200 pointers');
  ok(P.UP.s5.ap === 0.02 && P.UP.s5.cost === 2.5e11, 's5 Feral Gardeners smoothed to +2%/farm at 2.5e11');
  ok(P.UP.b7.div === 8 && P.UP.b7.cost === 5e10, 'b7 Sphynx Engineers smoothed to div 8 at 5e10');
}

// ---- B39: Unit cost discount hook ----
{
  const r = P.newPurr(0);
  approx(P.costMult(r), 1, 'no discount by default');
  const raw0 = P.bulkCost(3, 10, 10);
  approx(P.bulkCost(3, 10, 10, r), raw0, 'bulkCost(r) matches undiscounted when no discounts active');

  // Santa Claws: -1% per stage
  r.sc = 10;
  approx(P.costMult(r), 0.9, 'Santa Claws stage 10 gives -10% unit cost');
  ok(P.bulkCost(3, 10, 10, r) < raw0, 'Santa discount reduces bulkCost');

  // Pantheon Spirit of the Bargain (thrift): -7% Diamond, -10% dot freq
  r.lv[6] = 1;
  r.pa = ['thrift', '', ''];
  approx(P.costMult(r), 0.9 * 0.93, 'Santa 10 + Diamond thrift stacks multiplicatively');
  ok(P.goldBoost(r) < 0 && P.goldGap(() => 0, r) > P.GOLD.min, 'thrift spirit trade-off slows golden dots');

  // Fortune coupon (fd): -2%
  r.fo = ['fd'];
  approx(P.costMult(r), 0.9 * 0.93 * 0.98, 'Fortune fd adds -2% unit cost');

  // Garden discount herbs (crown: -1.5% each)
  r.lv[4] = 5; // 6x6 garden
  r.t = 100 * 60e3;
  r.gn = Array(36).fill(null).map(() => ['crown', 0]);
  approx(P.costMult(r), Math.max(0.5, 0.9 * 0.93 * 0.98 * 0.75), 'garden discount capped at -25% and total floored at 0.5x');

  // Anti-arbitrage check: sellValue must always be strictly less than buy cost
  const buy10 = P.bulkCost(0, 0, 10, r);
  const sell10 = P.sellValue(0, 10, 10, r);
  ok(sell10 < buy10, `sellValue (${sell10}) < bulkCost (${buy10}) even at max discount`);
}

// ---- B40: 34 Catnip Garden plants + 17 Meow-ket goods ----
{
  const plantIds = Object.keys(P.PLANTS);
  ok(plantIds.length === 34, `Catnip Garden has 34 species (got ${plantIds.length})`);
  ok(P.GOODS.length === 17, `Meow-ket has 17 commodities (got ${P.GOODS.length})`);

  // BFS reachability: every single one of the 34 species must be reachable from the 3 starters!
  const known = new Set(plantIds.filter((id) => !P.PLANTS[id].seed));
  ok(known.size === 3, '3 starter seeds (nip, valer, silver)');
  let changed = true;
  while (changed) {
    changed = false;
    for (const id of plantIds) {
      if (known.has(id)) continue;
      const pr = P.PLANTS[id].parents;
      if (pr && pr.every((p) => known.has(p))) { known.add(id); changed = true; }
    }
  }
  ok(known.size === 34, `All 34 garden species are reachable via crossbreeding (reached ${known.size})`);

  // Old save compatibility: r.gs = 1 unlocks gold even without r.gds
  const oldSave = P.newPurr(0);
  delete oldSave.gds;
  oldSave.gs = 1;
  ok(P.hasSeed(oldSave, 'gold'), 'old save r.gs=1 still unlocks gold');

  // Crossbreeding test: silver + nip -> gold
  const r = P.newPurr(0);
  r.lv[4] = 2; // 3x3
  r.gn = [['silver', 0], ['nip', 0], null, null, null, null, null, null, null];
  const now = 60 * 60e3;
  const cand = P.crossesFor(r, 0, now);
  ok(cand.includes('gold'), 'silver next to ripe nip can cross into gold');
  const got = P.tryCross(r, 0, now, () => 0);
  ok(got.includes('gold') && r.gs === 1 && r.gds.includes('gold'), 'tryCross unlocks gold and syncs r.gs');

  // Garden bonuses for new species
  r.t = 120 * 60e3;
  r.gn = [['cosmic', 0], ['ember', 0], ['penny', 0]];
  approx(P.gardenBonus(r, 'pps'), 0.08, 'cosmic gives +8% PpS');
  approx(P.gardenBonus(r, 'ppc'), 0.06, 'ember gives +6% PpC');
  approx(P.gardenBonus(r, 'gold'), 0.03, 'cosmic gives +3% dot freq');
  approx(P.gardenBonus(r, 'disc'), 0.005, 'penny gives -0.5% unit cost');

  // Achievements gseed10 / gseed34
  r.gds = plantIds.filter((id) => P.PLANTS[id].seed);
  const ach = P.newAch(r);
  ok(ach.includes('gseed10') && ach.includes('gseed34'), 'gseed10 and gseed34 achievements unlock');
}

// ---- Live server test (PORT=4656) ----
async function live() {
  const port = +(process.env.TEST_PORT || 4656);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'purr-w1-'));
  let log = '';
  const srv = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, PORT: String(port), SAVE_FILE: path.join(tmp, 'save.json'), DEV_CASH: '1e16', DEV_PURR_E: '1e21', PURR_TUNA_MS: '200' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  srv.stdout.on('data', (d) => (log += d));
  srv.stderr.on('data', (d) => (log += d));
  await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('start timeout\n' + log)), 15000);
    srv.stdout.on('data', (d) => { if (String(d).includes(String(port))) { clearTimeout(t); res(); } });
    srv.on('exit', (c) => rej(new Error('exit ' + c + '\n' + log)));
  });

  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  const queue = []; let waiter = null;
  ws.on('message', (b) => { const m = JSON.parse(String(b)); if (waiter) { const w = waiter; waiter = null; w(m); } else queue.push(m); });
  const next = () => (queue.length ? Promise.resolve(queue.shift()) : new Promise((r) => { waiter = r; }));
  const until = async (pred, label, ms = 6000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const m = await Promise.race([next(), new Promise((r) => setTimeout(() => r(null), end - Date.now()))]);
      if (m && pred(m)) return m;
    }
    throw new Error('timeout ' + label);
  };
  const tx = (m) => ws.send(JSON.stringify(m));
  const purr = async (m, label) => { tx(m); return until((x) => x.t === 'purr' || (x.t === 'toast' && x.kind === 'err'), label); };

  try {
    await new Promise((r) => ws.on('open', r));
    tx({ t: 'signup', user: 'purrw1_' + (Date.now() % 1e5), pass: 'pass1234' });
    await until((m) => m.t === 'me', 'me');
    tx({ t: 'pickPlot', keep: true });

    let m = await purr({ t: 'purrOpen' }, 'open');
    ok(m.t === 'purr' && m.mkt.length === 17 && m.r.mk.h.length === 17, 'live server sends 17 market goods');

    // Trigger first settle to start r.tt, wait for tuna cans, unlock Pantheon & Market
    await new Promise((r) => setTimeout(r, 50));
    m = await purr({ t: 'purrBuy', u: 3, k: 10 }, 'buy cafe');
    await new Promise((r) => setTimeout(r, 1200));
    m = await purr({ t: 'purrBuy', u: 0, k: 1 }, 'settle tuna');
    ok(m.r.tc >= 3, 'tuna cans earned');
    m = await purr({ t: 'purrLevel', u: 6 }, 'lv6 pantheon');
    m = await purr({ t: 'purrLevel', u: 3 }, 'lv3 market');
    m = await purr({ t: 'purrGod', i: 0, id: 'thrift' }, 'slot thrift spirit');
    ok(m.t === 'purr' && m.r.pa[0] === 'thrift', 'thrift spirit slotted on server');

    // Verify server charges exact discounted cost
    const bankBefore = m.r.b;
    const expectedCost = P.bulkCost(5, 0, 10, m.r);
    const fullCost = P.bulkCost(5, 0, 10);
    ok(expectedCost < fullCost, `discounted cost (${expectedCost}) < full cost (${fullCost})`);
    m = await purr({ t: 'purrBuy', u: 5, k: 10 }, 'buy discounted mills');
    const spent = bankBefore - m.r.b;
    // Allow tiny settle earnings during the few ms round-trip
    ok(spent <= expectedCost + 1 && spent >= expectedCost - 1e6, `server charged discounted cost (spent ~${Math.round(spent)}, expected ${expectedCost})`);

    // Trade commodity #16 (Nebula Cream) on Meow-ket
    m = await purr({ t: 'purrMk', g: 16, k: 5 }, 'buy nebula cream');
    ok(m.t === 'purr' && m.r.mk.h[16] === 5, 'bought 5 Nebula Cream (#16)');
    m = await purr({ t: 'purrMk', g: 16, k: -1000000000 }, 'sell nebula cream');
    ok(m.t === 'purr' && m.r.mk.h[16] === 0, 'sold all Nebula Cream (#16)');
  } finally {
    ws.close();
    srv.kill();
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
}

live().then(() => {
  console.log(`test-purr-wave1: ${passed} checks passed`);
  process.exit(0);
}, (e) => {
  console.error(e);
  process.exit(1);
});
