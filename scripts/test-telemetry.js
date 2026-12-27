// Bot test for T3 telemetry:  TEST_PORT=4662 node scripts/test-telemetry.js
// Throwaway server (temp save, TEL_MS=3000 flushes every 3 s). Your real save and data/telemetry.jsonl are never touched.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
const PORT = +process.env.TEST_PORT || 4662;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-tel-')), TEL = path.join(TMP, 'telemetry.jsonl');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0, srvLog = '';
const check = (ok, name, info = '') => { if (ok) { pass++; console.log('  ✅ ' + name); } else { fail++; console.log('  ❌ ' + name + (info ? '\n     ' + info : '')); } };
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, PORT: String(PORT), SAVE_FILE: path.join(TMP, 'world.json'), DEV_CASH: '1e9', LEGACY_LINES: '1', TEL_MS: '3000' } });
srv.stdout.on('data', (d) => (srvLog += d)); srv.stderr.on('data', (d) => (srvLog += d));
const finish = (code) => { try { srv.kill(); } catch {} setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} process.exit(code); }, 300); };
(async () => {
  await wait(2500);
  const ws = new WebSocket(`ws://localhost:${PORT}`), me = {};
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'me') Object.assign(me, m); });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  const send = (m) => ws.send(JSON.stringify(m));
  send({ t: 'signup', user: 'tel' + (Date.now() % 1e6), pass: 'testpass123' }); await wait(2500);
  send({ t: 'pickPlot', keep: true }); await wait(600);
  send({ t: 'buyLine', f: 0 }); await wait(300); send({ t: 'buildFloor' }); await wait(300); send({ t: 'upgradeMany', scope: 'floor', f: 0 }); await wait(4500);
  check(fs.existsSync(TEL), 'telemetry.jsonl is written next to the save', srvLog.slice(-500));
  const rows = fs.existsSync(TEL) ? fs.readFileSync(TEL, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  const sum = {}; for (const r of rows) for (const [k, v] of Object.entries(r.c)) sum[k] = (sum[k] || 0) + v;
  check(rows.length >= 1 && rows.every((r) => r.t && r.players >= 1 && typeof r.cash === 'number'), 'each line has the hour, players and money held', JSON.stringify(rows[0]));
  check(sum['cash+tower'] > 0, 'tower sales are counted as a faucet', JSON.stringify(sum));
  check(sum['cash-buyLine'] > 0 && sum['cash-buildFloor'] > 0 && sum['cash-upgradeMany'] > 0, 'line, floor and upgrade spending are counted by sink');
  check(sum.linesBought >= 1 && sum.floorsBuilt >= 1, 'stat counters ride along');
  const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'telemetry.js'), TEL, '24'], { encoding: 'utf8' });
  check(/Cash created/.test(out) && /tower/.test(out) && /buildFloor/.test(out), 'the report script reads it', out);
  console.log(out);
  console.log(`\n${pass} passed, ${fail} failed`); finish(fail ? 1 : 0);
})().catch((e) => { console.log(e, srvLog); finish(1); });
