// node scripts/test-freight.js
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { WebSocket } = require('ws');
const G = require('../shared/game.js');

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log('  ✓', name);
}

console.log('=== Mountain Express pure-math & forecast fixtures ===');

check('1. Existing freightOffer & freightTick rules (exact deadline, Ascension, no duplicate payout)', () => {
  const rates = { iron_ore: 2, coal: 1, sand: 0 };
  assert.equal(G.freightOffer({}, 0, false), null);
  const local = G.freightOffer(rates, 0, false);
  assert.deepEqual(local, { ore: 'coal', target: 135, seconds: 180, rush: false });
  assert.equal(G.freightOffer(rates, 600000, true).ore, 'iron_ore');
  assert.equal(G.freightOffer(rates, 600000, true).target, 300);
  const start = () => ({ ...local, count: 0, asc: 0, end: 180000 });
  const job = start();
  assert.equal(G.freightTick(job, 100000, 100, 0), undefined);
  assert.equal(job.count, 100);
  const resumed = JSON.parse(JSON.stringify(job));
  assert.equal(G.freightTick(resumed, 179999, 40, 0), 'paid');
  assert.equal(resumed.count, 135);
  assert.equal(G.freightTick(resumed, 179999, 40, 0), undefined); // no duplicate reward
  assert.equal(G.freightTick(job, 180000, 35, 0), 'missed');      // exact deadline misses
  assert.equal(G.freightTick(job, 180001, 50, 0), undefined);     // no late payout
  assert.equal(G.freightTick(start(), 1000, 135, 1), 'missed');   // Ascension misses
});

check('2. Fixture: 120 left, 50s, steady 2/s -> ~20 short; +30% Speed -> ~46.2s ETA, ~3.8s spare', () => {
  const now = 100000, end = now + 50000;
  // Shiny Mk IV dropper: 1.6 * 1.25 = 2.0 ore/s, Conveyor cap = 3.0 ore/s
  const dropper = { lv: 3, sh: 1, mod: null };
  const lines = [{ t: 'iron_ore', f: 0, slot: 0, af: 0, dropper, rate: G.lineSpec(dropper).rate, cap: G.beltCap(0) }];
  const fc = G.freightForecast(lines, { ore: 'iron_ore', target: 120, count: 0, end, rush: true }, now, { cash: 1e6 });
  assert.equal(fc.liveRate, 2);
  assert.equal(fc.neededRate, 2.4);
  assert.equal(fc.projected, 100);
  assert.equal(fc.shortBy, 20);
  assert.equal(fc.status, 'short');
  assert.equal(fc.speedOpt.newRate, 2.6);
  assert.ok(Math.abs(fc.speedOpt.proj.etaSec - 120 / 2.6) < 0.01, 'expected ~46.15s ETA');
  assert.ok(Math.abs(fc.speedOpt.proj.spareSec - (50 - 120 / 2.6)) < 0.01, 'expected ~3.85s spare');
  assert.equal(fc.speedOpt.proj.status, 'likely');
  assert.equal(fc.canSave, true);
});

check('3. Fixture: line already at belt capacity -> Speed adds 0 output & identifies cap', () => {
  const now = 100000, end = now + 50000;
  // Mk V dropper (2.5/s) with baseDrill 1.2 = 3.0/s raw, Conveyor cap = 3.0/s (100% full)
  const dropper = { lv: 4, sh: 0, mod: null };
  const lines = [{ t: 'iron_ore', f: 0, slot: 0, af: 0, dropper, rate: G.lineSpec(dropper).rate, cap: G.beltCap(0) }];
  const fc = G.freightForecast(lines, { ore: 'iron_ore', target: 170, count: 0, end, rush: true }, now, { baseDrill: 1.2, cash: 1e6 });
  assert.equal(fc.liveRate, 3);
  assert.equal(fc.speedOpt.addedRate, 0);
  assert.equal(fc.speedOpt.newRate, 3);
  assert.equal(fc.speedOpt.capped, true);
  assert.equal(fc.speedOpt.lostPct, 100);
  assert.ok(fc.speedOpt.wastedRate > 0.8);
});

check('4. Fixture: two lines at 1/s each, only one gains 30% -> 2.3/s, still short', () => {
  const now = 100000, end = now + 50000;
  const d1 = { lv: 2, sh: 0, mod: null }, d2 = { lv: 2, sh: 0, mod: null }; // Mk III = 1.0 ore/s each
  const lines = [
    { t: 'iron_ore', f: 0, slot: 0, af: 0, dropper: d1, rate: G.lineSpec(d1).rate, cap: G.beltCap(0) },
    { t: 'iron_ore', f: 0, slot: 1, af: 0, dropper: d2, rate: G.lineSpec(d2).rate, cap: G.beltCap(0) }
  ];
  const fc = G.freightForecast(lines, { ore: 'iron_ore', target: 120, count: 0, end, rush: true }, now, { cash: 1e6 });
  assert.equal(fc.liveRate, 2);
  assert.ok(Math.abs(fc.speedOpt.newRate - 2.3) < 1e-9);
  assert.ok(Math.abs(fc.speedOpt.proj.projected - 115) < 1e-9);
  assert.ok(Math.abs(fc.speedOpt.proj.shortBy - 5) < 1e-9);
  assert.equal(fc.speedOpt.proj.status, 'short');
});

check('5. Fixture: Value only leaves time unchanged, wrong ore excluded, boost ending halfway splits projection', () => {
  const now = 100000, end = now + 50000;
  const d1 = { lv: 2, sh: 0, mod: null }; // 1.0/s iron_ore
  const dWrong = { lv: 9, sh: 0, mod: null }; // 12.0/s coal (must be excluded!)
  const lines = [
    { t: 'iron_ore', f: 0, slot: 0, af: 0, dropper: d1, rate: G.lineSpec(d1).rate, cap: G.beltCap(1) }, // cap 6/s
    { t: 'coal', f: 1, slot: 0, af: 1, dropper: dWrong, rate: G.lineSpec(dWrong).rate, cap: G.beltCap(3) }
  ];
  // 2x Overdrive ends at halfway (now + 25000): 25s @ 2.0/s = 50, then 25s @ 1.0/s = 25 => 75 projected
  const fc = G.freightForecast(lines, { ore: 'iron_ore', target: 90, count: 0, end, rush: true }, now, {
    prodBoosts: { overdrive: now + 25000 }, cash: 1e6
  });
  assert.equal(fc.lines, 1, 'wrong ore line must be excluded');
  assert.equal(fc.boostSplit, true, 'must split projection at boost expiry');
  assert.equal(fc.liveRate, 2);
  assert.ok(Math.abs(fc.projected - 75) < 1e-9, `expected 75 projected, got ${fc.projected}`);
  assert.ok(Math.abs(fc.shortBy - 15) < 1e-9);
  assert.equal(fc.valueOpt.moreCashOnly, true);
  assert.equal(fc.valueOpt.newRate, fc.liveRate);
  assert.equal(fc.valueOpt.etaSec, fc.etaSec);
});

check('6. Fixture: zero output has no Infinity/NaN ETA & "Too close to call" inside uncertainty window', () => {
  const now = 100000, end = now + 50000;
  const zeroFc = G.freightForecast([], { ore: 'iron_ore', target: 120, count: 0, end, rush: false }, now);
  assert.equal(zeroFc.status, 'zero');
  assert.equal(zeroFc.etaSec, null);
  assert.equal(Number.isFinite(zeroFc.liveRate), true);

  // Marginal rate: 2.41/s over 50s = 120.5 ore vs 120 remaining (+0.5 ore < uncertainty 2.41) -> 'close'
  const closeLines = [{ t: 'iron_ore', f: 0, slot: 0, af: 0, rate: 2.41, cap: 6 }];
  const closeProj = G.freightProject(closeLines, 'iron_ore', 120, now, end);
  assert.equal(closeProj.status, 'close', 'marginal finish must be Too close to call');
});

check('7. B12 Floor throughput & bottleneck meter math', () => {
  const d1 = { lv: 3, sh: 1, mod: 'speed' }; // 1.6 * 1.25 * 1.3 = 2.6/s on cap 3/s (uncapped)
  const d2 = { lv: 4, sh: 0, mod: 'speed' }; // 2.5 * 1.3 = 3.25/s on cap 3/s (capped, 0.25 wasted)
  const tp1 = G.lineThroughput(d1, 0, 1);
  assert.equal(tp1.capped, false);
  assert.ok(Math.abs(tp1.eff - 2.6) < 1e-9);
  const tp2 = G.lineThroughput(d2, 0, 1);
  assert.equal(tp2.capped, true);
  assert.equal(tp2.eff, 3);
  assert.ok(Math.abs(tp2.wasted - 0.25) < 1e-9);
  const floorTp = G.floorThroughput([{ dropper: d1, beltLv: 0 }, { dropper: d2, beltLv: 0 }], 1);
  assert.equal(floorTp.cappedCount, 1);
  assert.ok(Math.abs(floorTp.eff - 5.6) < 1e-9);
  assert.equal(floorTp.cap, 6);
});

check('8. Offer preview compares Valley vs Summit read-only', () => {
  const now = 100000, ore0 = G.oreOfFloor(0);
  const d = { lv: 2, sh: 0, mod: null }; // 1.0/s
  const lines = [{ t: ore0, f: 0, slot: 0, af: 0, dropper: d, rate: 1, cap: 3 }];
  const offer = {
    local: G.freightOffer({ [ore0]: 1 }, now, false),
    summit: G.freightOffer({ [ore0]: 1 }, now, true),
    pay: 500
  };
  const fc = G.freightForecast(lines, offer, now);
  assert.equal(fc.ore, ore0);
  assert.equal(fc.liveRate, 1);
  assert.equal(fc.local.status, 'likely');   // 180s @ 1/s = 180 vs 135 target
  assert.equal(fc.summit.status, 'short');   // 120s @ 1/s = 120 vs 150 target
});

// Live server integration test (stale offer rejection, active forecast, reconnect preservation)
async function runServerCheck() {
  console.log('\n=== Mountain Express live server & reconnect check (PORT=4652) ===');
  const PORT = +(process.env.FREIGHT_TEST_PORT || 4652);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-freight-'));
  const saveFile = path.join(tmpDir, 'world.json');
  const srv = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(PORT), SAVE_FILE: saveFile, DEV_CASH: '50000' }
  });
  let srvOut = '';
  srv.stdout.on('data', (d) => (srvOut += d));
  srv.stderr.on('data', (d) => (srvOut += d));

  const waitReady = async () => {
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${PORT}/health`);
        if (res.ok) return;
      } catch {}
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error('Server did not start:\n' + srvOut);
  };

  const connect = () => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
    const queue = [];
    let waiter = null;
    ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      if (waiter && waiter.pred(m)) { const w = waiter; waiter = null; w.res(m); }
      else queue.push(m);
    });
    ws.on('open', () => resolve({
      ws,
      send: (obj) => ws.send(JSON.stringify(obj)),
      next: (pred, ms = 5000) => new Promise((res, rej) => {
        const idx = queue.findIndex(pred);
        if (idx >= 0) return res(queue.splice(idx, 1)[0]);
        const t = setTimeout(() => { waiter = null; rej(new Error('Timeout waiting for WS message')); }, ms);
        waiter = { pred, res: (m) => { clearTimeout(t); res(m); } };
      }),
      close: () => new Promise((r) => { ws.once('close', r); ws.close(); })
    }));
    ws.on('error', reject);
  });

  try {
    await waitReady();
    const c1 = await connect();
    c1.send({ t: 'signup', user: 'freightbot', pass: 'testpass123' });
    const w1 = await c1.next((m) => m.t === 'welcome');
    assert.ok(w1.token, 'expected auth token');
    const me0 = await c1.next((m) => m.t === 'me');
    c1.send({ t: 'pickPlot', keep: true });
    c1.send({ t: 'buyLine', f: 0 });
    // Wait for a me message with freight offer + forecast
    const meOffer = await c1.next((m) => m.t === 'me' && m.freight && m.freight.local && m.freight.forecast, 6000);
    const offer = meOffer.freight;
    assert.equal(offer.forecast.ore, offer.local.ore);
    assert.ok(offer.forecast.liveRate > 0, 'offer forecast liveRate > 0');
    assert.ok(offer.forecast.local && offer.forecast.summit, 'offer forecast has Valley & Summit');
    passed++;
    console.log('  ✓ Server freightView returns offer forecast (Valley vs Summit + liveRate)');

    // Stale offer must be rejected (no silent start)
    c1.send({ t: 'freight', rush: false, ore: offer.local.ore, target: offer.local.target + 999 });
    const staleErr = await c1.next((m) => m.t === 'toast' && m.kind === 'err' && /Departure changed/i.test(m.text || ''));
    assert.ok(staleErr, 'stale offer rejected');
    passed++;
    console.log('  ✓ Stale offer rejected without silent start');

    // Start valid Summit run
    c1.send({ t: 'freight', rush: true, ore: offer.summit.ore, target: offer.summit.target });
    const meActive = await c1.next((m) => m.t === 'me' && m.freight && !m.freight.local && m.freight.forecast);
    const active = meActive.freight;
    assert.equal(active.rush, true);
    assert.equal(active.ore, offer.summit.ore);
    assert.ok(active.forecast.speedOpt && active.forecast.valueOpt, 'active forecast includes Speed & Value previews');
    assert.equal(active.forecast.floor, 0, 'producing floor identified');
    const origEnd = active.end;
    passed++;
    console.log('  ✓ Active job returns live forecast, Speed/Value previews & producing floor');

    // Reconnect restores authoritative progress & same deadline (no timer restart)
    await c1.close();
    const c2 = await connect();
    c2.send({ t: 'resume', token: w1.token });
    await c2.next((m) => m.t === 'welcome');
    const meRecon = await c2.next((m) => m.t === 'me' && m.freight && !m.freight.local);
    assert.equal(meRecon.freight.end, origEnd, 'deadline preserved across reconnect');
    assert.equal(meRecon.freight.ore, offer.summit.ore);
    assert.ok(meRecon.freight.forecast, 'forecast restored on reconnect');
    await c2.close();
    passed++;
    console.log('  ✓ Reconnect restores authoritative freight deadline & forecast without timer restart');
  } finally {
    srv.kill();
    await new Promise((r) => setTimeout(r, 250));
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}

runServerCheck().then(() => {
  console.log(`\nMountain Express tests passed (${passed}/${passed})`);
}).catch((err) => {
  console.error('\nMountain Express test FAILED:', err);
  process.exit(1);
});
