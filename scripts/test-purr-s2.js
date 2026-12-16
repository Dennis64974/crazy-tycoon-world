// node scripts/test-purr-s2.js
// Unit + live WebSocket server tests for Purr Tycoon S2 (shared/purr.js + purr-server.js).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const WebSocket = require('ws');
const P = require('../shared/purr.js');

const approx = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${msg}: got ${a}, expected ${b}`);

// ---- 1. Thousand Paws ----
{
  const r = P.newPurr(1000);
  r.n = [25, 10]; // 25 pointers, 10 Alley Cats
  assert.equal(P.available(r, 'lp0'), true, 'lp0 available at 25 pointers');
  assert.equal(P.available(r, 'lp1'), false, 'lp1 locked without lp0');
  r.n[0] = 50;
  assert.equal(P.available(r, 'lp1'), false, 'lp1 still requires lp0');

  r.u.push('lp0');
  approx(P.pawsBonus(r), 1.0, 'lp0 gives +0.1 per non-pointer (10 * 0.1)');
  assert.equal(P.available(r, 'lp1'), true, 'lp1 unlocks once lp0 is owned at 50 pointers');
  approx(P.ppc(r, 1000), 2.0, 'lp0 adds flat +1.0 to ppc (1 + 1.0)');

  r.u.push('p0'); // Warm Hands (2x PpC)
  approx(P.ppc(r, 1000), 4.0, 'pet mult scales Thousand Paws flat PpC');

  r.n[0] = 150;
  r.u.push('lp1', 'lp2', 'lp3'); // B38 smoothed: x4 * x5 * x5 = 100x
  approx(P.pawsBonus(r), 100, 'lp0..lp3 = 0.1 * 100 * 10 = 100');
  approx(P.unitEachPps(r, 0), 0.1 + 100, 'Laser Pointer unitEachPps includes pawsBonus');
  const sumUnits = P.UNITS.reduce((s, _, i) => s + P.unitPps(r, i), 0);
  approx(sumUnits, P.basePps(r), 'sum(unitPps) === basePps');
}

// ---- 2. Breed Specializations ----
{
  const r = P.newPurr(1000);
  r.n = [0, 14, 1];
  assert.equal(P.available(r, 'b2'), false, 'b2 requires 15 Alley Cats');
  r.n[1] = 15;
  assert.equal(P.available(r, 'b2'), true, 'b2 unlocks at 15 Alley Cats + 1 Box');
  assert.equal(P.available(r, 'b3'), false, 'b3 needs 1 Cafe');

  r.n = [0, 20, 1, 1, 1, 1, 1, 1];
  r.u.push('b2', 'b3', 'b4', 'b5', 'b6', 'b7');
  approx(P.unitMult(r, 1), 64, 'all 6 breeds give 2^6 = 64x Alley Cats');
  approx(P.unitMult(r, 2), 1 + 0.01 * 20 / 1, 'b2 gives +20% at 20 Alley Cats (div 1)');
  approx(P.unitMult(r, 3), 1 + 0.01 * 20 / 2, 'b3 gives +10% at 20 Alley Cats (div 2)');
  approx(P.unitMult(r, 7), 1 + 0.01 * 20 / 8, 'b7 gives +20/8% at 20 Alley Cats (div 8)');
}

// ---- 3. Synergy Upgrades Vol I & II ----
{
  const r = P.newPurr(1000);
  r.n = [15, 15, 15, 14, 15, 15, 15, 15];
  assert.equal(P.available(r, 's0'), false, 's0 needs 15 Alley Cats and 15 Cafes');
  r.n[3] = 15;
  assert.equal(P.available(r, 's0'), true, 's0 unlocks at 15/15');
  assert.equal(P.available(r, 's4'), false, 'Vol II s4 locked at 15');

  r.n = [75, 75, 75, 75, 75, 75, 75, 75];
  assert.equal(P.available(r, 's4'), true, 'Vol II s4 unlocks at 75/75');
  r.u.push('s0', 's4');
  // s0: a=1 (Alley) +5%/Cafe, b=3 (Cafe) +0.1%/Alley
  // s4: a=0 (Pointer) +5%/Cafe, b=3 (Cafe) +0.1%/Pointer
  approx(P.unitMult(r, 0), 1 + 0.05 * 75, 's4 boosts Laser Pointers +5% per Cafe');
  approx(P.unitMult(r, 1), 1 + 0.05 * 75, 's0 boosts Alley Cats +5% per Cafe');
  approx(P.unitMult(r, 3), (1 + 0.001 * 75) * (1 + 0.001 * 75), 'Cafes get both +0.1% synergies multiplicatively');
}

// ---- 4. Petting tools + S2 Achievements ----
{
  const r = P.newPurr(1000);
  r.pets = 2500;
  r.pp = 1e13;
  for (const id of ['p7', 'p8', 'p9', 'p10', 'p11']) assert.equal(P.available(r, id), true, `${id} available`);
  r.u.push('p7', 'p8', 'p9', 'p10', 'p11', 'lp0', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 's0', 's1', 's2', 's3');
  const got = P.newAch(r);
  for (const id of ['paws1', 'breed1', 'breed6', 'syn1', 'syn4']) {
    assert.ok(got.includes(id), `achievement ${id} unlocked`);
  }
  r.n = [1, 1];
  approx(P.ppc(r, 1000), (1 + 0.1 + P.basePps(r) * 0.05) * 2, 'new petting tools apply pct + mult');
}

// ---- 5. Live server integration test (port 4652) ----
async function testServer() {
  const port = +(process.env.TEST_PORT || 4652);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'purr-s2-'));
  const saveFile = path.join(tmpDir, 'save.json');
  let srvLog = '';
  const srv = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, PORT: String(port), SAVE_FILE: saveFile, DEV_CASH: '1e16' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  srv.stdout.on('data', (d) => { srvLog += d; });
  srv.stderr.on('data', (d) => { srvLog += d; });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('server start timeout\n' + srvLog)), 10000);
    srv.stdout.on('data', (d) => {
      if (String(d).includes('listening') || String(d).includes(String(port))) { clearTimeout(timer); resolve(); }
    });
    srv.on('exit', (code) => { clearTimeout(timer); reject(new Error('server exited early: ' + code + '\n' + srvLog)); });
  });

  try {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const queue = [];
    let waiter = null;
    ws.on('message', (buf) => {
      const m = JSON.parse(String(buf));
      if (waiter) { const w = waiter; waiter = null; w(m); } else queue.push(m);
    });
    const next = () => queue.length ? Promise.resolve(queue.shift()) : new Promise((r) => { waiter = r; });
    const until = async (pred, label = 'message') => {
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        const m = await next();
        if (pred(m)) return m;
      }
      throw new Error('timeout waiting for ' + label);
    };
    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ t: 'signup', user: 'purrtester' + (Date.now() % 1e5), pass: 'pass1234' }));
    await until((m) => m.t === 'me', 'me');
    ws.send(JSON.stringify({ t: 'pickPlot', keep: true }));

    ws.send(JSON.stringify({ t: 'purrOpen' }));
    let pm = await until((m) => m.t === 'purr', 'purrOpen');
    assert.ok(pm.r.b >= 1e16, 'DEV_CASH funded Purr bank');

    // Buy 100 pointers, 100 Alley Cats, 100 Cafes
    for (const u of [0, 1, 3]) {
      ws.send(JSON.stringify({ t: 'purrBuy', u, k: 100 }));
      pm = await until((m) => m.t === 'purr' || m.t === 'err', 'purrBuy ' + u);
      assert.equal(pm.t, 'purr', 'purrBuy failed: ' + pm.m);
    }

    // Locked upgrade should fail cleanly
    ws.send(JSON.stringify({ t: 'purrUp', id: 'lp1' }));
    const errM = await until((m) => m.t === 'toast' && m.kind === 'err', 'lp1 err');
    assert.ok((errM.text || errM.msg || errM.m || '').includes('not available'), 'lp1 blocked before lp0');

    // Buy lp0, lp1, b3, s0, s4
    for (const id of ['lp0', 'lp1', 'b3', 's0', 's4']) {
      ws.send(JSON.stringify({ t: 'purrUp', id }));
      pm = await until((m) => (m.t === 'purr' && m.up === id) || (m.t === 'toast' && m.kind === 'err'), 'purrUp ' + id);
      assert.equal(pm.t, 'purr', `purrUp ${id} failed: ${pm.text || pm.msg || pm.m}`);
      assert.ok(pm.r.u.includes(id), `server granted ${id}`);
    }
    assert.ok(pm.r.a.includes('paws1') && pm.r.a.includes('breed1') && pm.r.a.includes('syn1'), 'server awarded S2 achievements');

    ws.close();
  } finally {
    try { srv.kill(); } catch {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}

testServer().then(() => {
  console.log('Purr Tycoon S2 tests passed');
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
