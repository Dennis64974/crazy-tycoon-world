// Bot test for T19 Titan revives:  TEST_PORT=4672 node scripts/test-titan-revive.js
// Throwaway server (temp save, BOSS_SOON=1 spawns the Titan in 4 s, BOSS_TEST=1 for the bossDev cheat). Your real save is never touched.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
const G = require(path.join(ROOT, 'shared', 'game.js'));
const PORT = +process.env.TEST_PORT || 4672;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-titan-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0, srvLog = '';
const check = (ok, name, info = '') => { if (ok) { pass++; console.log('  ✅ ' + name); } else { fail++; console.log('  ❌ ' + name + (info ? '\n     ' + info : '')); } };
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, PORT: String(PORT), SAVE_FILE: path.join(TMP, 'world.json'), DEV_CASH: '1e9', BOSS_SOON: '1', BOSS_TEST: '1' } });
srv.stdout.on('data', (d) => (srvLog += d)); srv.stderr.on('data', (d) => (srvLog += d));
const finish = (code) => { try { srv.kill(); } catch {} setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} process.exit(code); }, 300); };
async function bot(name) {
  const ws = new WebSocket(`ws://localhost:${PORT}`), b = { ws, me: null, toasts: [], msgs: [], bme: null };
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'welcome') b.id = m.id; if (m.t === 'me') b.me = { ...b.me, ...m }; else if (m.t === 'toast') b.toasts.push(m); else if (m.t === 'bossMe') b.bme = m; if (/^boss/.test(m.t) || m.t === 'tp') b.msgs.push(m); });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  b.send = (m) => ws.send(JSON.stringify(m)); b.got = (t, f = () => true) => b.msgs.filter((m) => m.t === t && f(m));
  b.user = name + (Date.now() % 1e6); b.send({ t: 'signup', user: b.user, pass: 'testpass123' }); await wait(2500);
  b.send({ t: 'pickPlot', keep: true }); await wait(600);
  return b;
}
(async () => {
  await wait(2500);
  const A = await bot('down'), B = await bot('medic');
  if (!A.id || !B.id) { console.log('❌ bots could not sign up\n' + srvLog); return finish(1); }
  await wait(3000);
  A.send({ t: 'bossDev', calm: 1, dx: 8, dy: 0 }); B.send({ t: 'bossDev', dx: 9, dy: 1 }); await wait(500);
  A.send({ t: 'bossDev', ko: 1 }); await wait(500);
  const ko = B.got('bossKO', (m) => m.id === A.id)[0];
  check(ko && typeof ko.x === 'number', 'teammates hear who went down and where', JSON.stringify(B.msgs.slice(-3)));
  check(A.bme && A.bme.ko > 0, 'the KO\'d player is down');
  check(!A.got('tp').some((m) => m.y < ko.y - 20), 'the KO\'d player stays where they fell (no instant throw-back)');
  A.send({ t: 'bossRevive', id: A.id, on: 1 }); await wait(300);
  check(!A.got('bossRev').length, 'you can\'t revive yourself');
  B.send({ t: 'bossDev', dx: 25, dy: 0 }); await wait(300); B.send({ t: 'bossRevive', id: A.id, on: 1 }); await wait(300);
  check(!B.got('bossRev').length, 'too far away: no revive');
  B.send({ t: 'bossDev', dx: 9, dy: 1 }); await wait(300); B.send({ t: 'bossRevive', id: A.id, on: 1 }); await wait(300);
  check(B.got('bossRev', (m) => m.id === A.id).length === 1, 'next to them: the revive starts');
  B.send({ t: 'bossRevive', id: A.id, on: 1 }); await wait(200);
  check(B.got('bossRev', (m) => m.id === A.id).length === 1, 'holding again does not restart the timer');
  await wait(G.BOSS.reviveMs + 400);
  check(A.bme && A.bme.ko === 0 && A.bme.hp === Math.round(G.BOSS.hp * G.BOSS.reviveHp), 'after 3 s the teammate is back up with half HP', JSON.stringify(A.bme));
  check(B.got('bossUp', (m) => m.id === A.id && m.by).length === 1 && B.toasts.some((t) => /revived/.test(t.text)), 'everyone sees the revive, the medic gets a toast + XP');
  console.log('letting go and bleeding out');
  A.send({ t: 'bossDev', dx: 8, dy: 0, ko: 1 }); await wait(400);
  B.send({ t: 'bossRevive', id: A.id, on: 1 }); await wait(500); B.send({ t: 'bossRevive', on: 0 }); await wait(G.BOSS.reviveMs);
  check(A.bme.ko > 0, 'letting go of F cancels the revive');
  A.msgs.length = 0; await wait(G.BOSS.koMs - G.BOSS.reviveMs);
  const sp = G.hubSites(0, 0).spawn;
  check(A.got('tp', (m) => Math.abs(m.x - sp.x) < 0.1 && Math.abs(m.y - sp.y) < 0.1).length === 1 && A.bme.ko === 0, 'nobody came: back at the plaza edge when the timer ends', JSON.stringify(A.msgs));
  console.log(`\n${pass} passed, ${fail} failed`); finish(fail ? 1 : 0);
})().catch((e) => { console.log(e, srvLog); finish(1); });
