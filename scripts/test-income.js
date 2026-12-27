// T12 multiplier categories + income breakdown:  TEST_PORT=4664 node scripts/test-income.js
// Part 1 checks the formula against the old one (pure, no server). Part 2 asks a throwaway server for the breakdown.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const G = require(path.join(ROOT, 'shared', 'game.js'));
let pass = 0, fail = 0;
const check = (ok, name, info = '') => { if (ok) { pass++; console.log('  ✅ ' + name); } else { fail++; console.log('  ❌ ' + name + (info ? '\n     ' + info : '')); } };
const old = (p, t, w) => G.ascSellMult(p.asc) * G.sideMult(p) * (1 + 0.1 * G.shopLv(p, 'ore')) * (1 + G.MEDAL_BONUS * (p.medalN || 0)) * (1 + w.sell + G.codexFamBonus(t, p)) * w.boom;
const P = (asc, ore, medalN, best = 0) => ({ asc, shop: { ore }, medalN, mine: {}, bsm: { best }, stats: { produced: {} } });
const t = G.ORE_LIST[3], w = { sell: 0.05, boom: 1 };
for (const [a, o, m, b] of [[0, 0, 0, 0], [1, 5, 50, 10], [2, 10, 245, 25], [3, 20, 600, 40]]) {
  const p = P(a, o, m, b), r = G.valueMult(p, t, w) / old(p, t, w);
  check(Math.abs(r - 1) < 0.002, `Asc ${a}, Golden Ore ${o}, ${m} medals: same ore value as before (x${r.toFixed(4)})`);
}
for (const [a, o, m] of [[5, 30, 2000], [10, 30, 4000], [30, 30, 20000]]) {
  const p = P(a, o, m), r = G.valueMult(p, t, w) / old(p, t, w);
  check(r < 0.95, `runaway Asc ${a}, ${m} medals: soft-capped (x${r.toFixed(2)} of before)`);
}
{ let ok = true; for (let v = 1; v < 200; v *= 1.1) for (const T of [3, 4, 8]) if (G.softCap(v * 1.1, T) < G.softCap(v, T)) ok = false; check(ok, 'soft cap never goes down as a bonus grows'); }
{ const p = P(2, 10, 245), c = G.valueCats(p, t, { sell: 0.05, boom: 1.5 }), prod = c.reduce((a, x) => a * x.val, 1);
  check(Math.abs(prod / G.valueMult(p, t, { sell: 0.05, boom: 1.5 }) - 1) < 1e-9, 'the panel categories multiply to the real ore value');
  check(c.find((x) => x.id === 'prestige').parts.length === 2 && c.find((x) => x.id === 'event').val === 1.5, 'parts and events listed', JSON.stringify(c)); }

const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
const PORT = +process.env.TEST_PORT || 4664, TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-inc-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let srvLog = '';
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, LEGACY_LINES: '1', PORT: String(PORT), SAVE_FILE: path.join(TMP, 'world.json'), DEV_CASH: '1e9' } });
srv.stdout.on('data', (d) => (srvLog += d)); srv.stderr.on('data', (d) => (srvLog += d));
const finish = (code) => { try { srv.kill(); } catch {} setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} process.exit(code); }, 300); };
(async () => {
  await wait(2500);
  const ws = new WebSocket(`ws://localhost:${PORT}`), got = [];
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'incomeInfo') got.push(m); });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  const send = (m) => ws.send(JSON.stringify(m));
  send({ t: 'signup', user: 'inc' + (Date.now() % 1e6), pass: 'testpass123' }); await wait(2500);
  send({ t: 'pickPlot', keep: true }); await wait(600);
  send({ t: 'incomeInfo' }); send({ t: 'incomeInfo' }); await wait(600);
  check(got.length === 1, 'incomeInfo answers (rate-limited to 1/s)', String(got.length));
  const I = got[0] || {};
  check(I.cats && I.cats.length === 5 && I.total >= 1 && I.base > 0 && typeof I.prod === 'number' && I.speed, 'breakdown has categories, total, base price, speed', JSON.stringify(I));
  console.log(`\n${pass} passed, ${fail} failed`); finish(fail ? 1 : 0);
})().catch((e) => { console.log(e, srvLog); finish(1); });
