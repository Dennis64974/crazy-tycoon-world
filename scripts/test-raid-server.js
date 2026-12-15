// Bot test for raids (raid-server.js, shared/raid.js):  TEST_PORT=4523 node scripts/test-raid-server.js
// Starts a throwaway server (temp save, dev cash, RAID_TEST=1 for the raidDev cheat), signs up two bots (A defends, B raids)
// and plays a raid end to end. Your real save is never touched.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
const G = require(path.join(ROOT, 'shared', 'game.js')), RAID = require(path.join(ROOT, 'shared', 'raid.js'));
const PORT = +process.env.TEST_PORT || 4523;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-raid-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0, srvLog = '';
const check = (ok, name, info = '') => { if (ok) { pass++; console.log('  ✅ ' + name); } else { fail++; console.log('  ❌ ' + name + (info ? '\n     ' + info : '')); } };
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, PORT: String(PORT), SAVE_FILE: path.join(TMP, 'world.json'), DEV_CASH: '1e12', RAID_TEST: '1' } });
srv.stdout.on('data', (d) => (srvLog += d)); srv.stderr.on('data', (d) => (srvLog += d));
const finish = (code) => { try { srv.kill(); } catch {} setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} process.exit(code); }, 300); };

async function bot(name, login) {
  const ws = new WebSocket(`ws://localhost:${PORT}`), b = { ws, me: null, toasts: [], tp: null, zaps: 0 };
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'welcome') b.id = m.id; if (m.t === 'me') b.me = { ...b.me, ...m }; else if (m.t === 'toast') b.toasts.push(m); else if (m.t === 'tp') b.tp = m; else if (m.t === 'zap') b.zaps++; });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  b.send = (m) => ws.send(JSON.stringify(m));
  b.act = async (m, ms = 350) => { b.toasts = []; b.send(m); await wait(ms); return b.toasts; };
  b.user = login || name + (Date.now() % 1e6); b.send({ t: login ? 'login' : 'signup', user: b.user, pass: 'testpass123' }); await wait(2500);
  if (!login) await b.act({ t: 'pickPlot', keep: true }, 600);
  return b;
}
const errs = (t) => t.filter((x) => x.kind === 'err').length;

(async () => {
  await wait(2500);
  const A = await bot('def'), B = await bot('rad');
  if (!A.me || !B.me) { console.log('❌ bots could not sign up\n' + srvLog); return finish(1); }
  const F = G.footOf(A.me.home), pad = RAID.padOf(G.vaultOf(A.me.home)), dx = (F.doorX0 + F.doorX1) / 2;

  console.log('R1 unlocks and buying');
  check(A.me.raid && A.me.raid.door === 0 && A.me.raid.gun === 0, 'new players have no door and no blaster');
  check(errs(await A.act({ t: 'raidBuy', what: 'door' })) === 1 && A.me.raid.door === 0, `buying is locked below level ${RAID.RAID_LV}`);
  await A.act({ t: 'raidDev', level: 12 }); await B.act({ t: 'raidDev', level: 12 });
  const c0 = A.me.cash; await A.act({ t: 'raidBuy', what: 'door' }); await A.act({ t: 'raidBuy', what: 'gun' });
  check(A.me.raid.door === 1 && A.me.raid.gun === 1 && A.me.cash < c0, 'a Laser Door I and a Zap Pistol, paid in cash', JSON.stringify(A.me.raid));
  check(errs(await A.act({ t: 'raidBuy', what: '__proto__' })) === 0 && A.me.raid.door === 1, 'made-up purchases do nothing');
  await B.act({ t: 'raidBuy', what: 'gun' }); await B.act({ t: 'raidBuy', what: 'gun' });
  check(B.me.raid.gun === 2, 'the raider buys an Arc Blaster (2 damage)');

  console.log('R2 the laser door');
  await B.act({ t: 'raidDev', tp: [dx, F.y1 + 0.8] }); B.tp = null; await B.act({ t: 'move', x: dx, y: F.y1 - 0.6 });
  check(B.tp && B.tp.y > F.y1, 'the door blocks a stranger', JSON.stringify(B.tp));
  await A.act({ t: 'raidDev', tp: [dx, F.y1 + 0.8] }); A.tp = null; await A.act({ t: 'move', x: dx, y: F.y1 - 0.6 });
  check(!A.tp, 'the owner walks through');
  check(errs(await B.act({ t: "zap", door: A.id }, 500)) === 0 && B.zaps === 1, 'a zap hits the door');
  const hits = Math.ceil(RAID.DOORS[1].hp / RAID.GUNS[2].dmg) - 1; for (let i = 0; i < hits; i++) await B.act({ t: 'zap', door: A.id }, 500);
  check(A.toasts.some((t) => /broke your Laser Door/.test(t.text)) || B.toasts.some((t) => /door is down/.test(t.text)), `${hits + 1} hits break a ${RAID.DOORS[1].hp} hp door`);
  await B.act({ t: 'raidDev', tp: [dx, F.y1 + 0.8] }); B.tp = null; await B.act({ t: 'move', x: dx, y: F.y1 - 0.6 });
  check(!B.tp, 'a broken door lets raiders in');
  await B.act({ t: 'zap', door: A.id }, 300); check(B.zaps === hits + 1, 'a broken door can\'t be shot again');

  console.log('R3 stealing a crate');
  await A.act({ t: 'raidDev', crates: 2, tp: [pad.x + 3, pad.y] });
  await B.act({ t: 'raidDev', tp: [pad.x, pad.y] }, 500);
  check(B.me.raid.carry > 0 && A.me.raid.crates === 1, 'the raider grabs one crate off the pad', JSON.stringify({ b: B.me.raid.carry, a: A.me.raid.crates }));
  check(A.toasts.some((t) => /grabbed a cash crate/.test(t.text)), 'the owner is warned');
  check(errs(await B.act({ t: 'zap', id: A.id })) === 1, 'raiders can\'t zap the defender');
  for (let i = 0; i < RAID.KO_HITS; i++) await A.act({ t: 'zap', id: B.id }, 520);
  await wait(300);
  check(!B.me.raid.carry && A.me.raid.crates === 2, `${RAID.KO_HITS} zaps knock the raider out and the crate goes back`, JSON.stringify({ b: B.me.raid.carry, a: A.me.raid.crates }));
  check(B.tp && !G.inFoot(F, B.tp.x, B.tp.y), 'the raider is sent home');
  await wait(1600); await B.act({ t: 'raidDev', tp: [pad.x, pad.y] }, 500);
  const bc = B.me.cash; await B.act({ t: 'raidDev', tp: [dx, F.y1 + 1] }, 500);
  check(!B.me.raid.carry && B.me.cash > bc && B.me.raid.steals === 1, 'out the door with it: the raider keeps the cash', `cash +${B.me.cash - bc}`);
  check(A.me.raid.lost > 0, 'the owner sees what they lost');

  console.log('R4 banking and guilds');
  const ac = A.me.cash; await A.act({ t: 'raidDev', tp: [pad.x, pad.y] }, 500);
  check(A.me.raid.crates === 0 && A.me.cash > ac, 'the owner walks onto the pad and banks the crates');
  await A.act({ t: 'raidDev', crates: 3, tp: [pad.x + 3, pad.y] }, 500); const v0 = A.me.vault || 0; A.ws.close(); await wait(600);
  const A2 = await bot('def', A.user);
  check(A2.me && (A2.me.vault || 0) >= v0 + 3000 && A2.me.raid.crates === 0, 'crates on the pad go into the Tower Core vault on log-off', JSON.stringify({ v0, v: A2.me && A2.me.vault }));
  A2.ws.close();

  console.log('R5 supply drops');
  const c1 = B.me.cash; await B.act({ t: 'raidDev', drop: [B.me.home[0] * 32 + 2, B.me.home[1] * 32 + 2] }, 200); await B.act({ t: 'raidDev', tp: [B.me.home[0] * 32 + 2, B.me.home[1] * 32 + 2] }, 500);
  check(B.me.cash > c1 && B.me.raid.drops === 1, 'first one to a supply drop takes it', `cash +${B.me.cash - c1}`);

  B.ws.close(); await wait(300);
  if (/Error/.test(srvLog)) { fail++; console.log('❌ server log has errors:\n' + srvLog.split('\n').filter((l) => /Error|error/.test(l)).slice(0, 10).join('\n')); }
  console.log(`\n${pass} passed, ${fail} failed`); finish(fail ? 1 : 0);
})().catch((e) => { console.log('❌ test crashed: ' + e.stack); finish(1); });
