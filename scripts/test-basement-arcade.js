// node scripts/test-basement-arcade.js
// Tests CoD-Zombies arcade loop features in The Basement: combos, power-up drops, Pack-a-Punch, Chain mode.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
const G = require(path.join(ROOT, 'shared', 'game.js'));

const PORT = +process.env.TEST_PORT || 4653;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-bsm-arc-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let srvLog = '';
const srv = spawn(process.execPath, ['server.js'], {
  cwd: ROOT,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, PORT: String(PORT), SAVE_FILE: path.join(TMP, 'world.json'), DEV_CASH: '1e9', BSM_TEST: '1' },
});
srv.stdout.on('data', (d) => (srvLog += d));
srv.stderr.on('data', (d) => (srvLog += d));

const cleanup = (code) => {
  try { srv.kill(); } catch {}
  setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} process.exit(code); }, 300);
};

// 1. Unit checks for shared arcade helpers
assert.equal(G.bsmComboMult(0), 1);
assert.equal(G.bsmComboMult(3), 1.25);
assert.equal(G.bsmComboMult(6), 1.5);
assert.equal(G.bsmComboMult(12), 2);
assert.equal(G.bsmComboMult(25), 2.5);
assert.equal(G.bsmComboLabel(25), 'UNSTOPPABLE!');
assert.equal(G.bsmPapBonus(0).dmg, 1);
assert.equal(G.bsmPapBonus(3).dmg, 2.35);
assert.equal(G.bsmPapBonus(3).rate, 1.45);
assert.ok(G.BSM_DROP_IDS.includes('instakill') && G.BSM_DROP_IDS.includes('nuke'));

(async () => {
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('server start timeout\n' + srvLog)), 10000);
    srv.stdout.on('data', (d) => { if (String(d).includes(String(PORT))) { clearTimeout(t); resolve(); } });
    srv.on('exit', (c) => { clearTimeout(t); reject(new Error('server exited ' + c + '\n' + srvLog)); });
  });

  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
  const b = { me: null, bt: null, floor: null, msgs: [], toasts: [] };
  ws.on('message', (buf) => {
    const m = JSON.parse(String(buf));
    if (m.t === 'me') b.me = { ...(b.me || {}), ...m };
    else if (m.t === 'bt') b.bt = m;
    else if (m.t === 'toast') b.toasts.push(m);
    else { if (m.t === 'bsmFloor') b.floor = m; b.msgs.push(m); }
  });
  await new Promise((r) => ws.on('open', r));
  const send = (m) => ws.send(JSON.stringify(m));
  send({ t: 'signup', user: 'arcbot' + (Date.now() % 1e5), pass: 'pass1234' });
  await wait(2200);
  send({ t: 'pickPlot', keep: true });
  await wait(400);
  send({ t: 'enterBsm' });
  await wait(600);
  assert.ok(b.floor && !b.floor.room.box && b.floor.room.pap, 'only Pack-a-Punch at the start');
  assert.deepEqual(Object.keys(b.me.bsm.guns), ['pistol']);

  send({ t: 'bsmDev', god: true, scrap: 1e9, best: 9, floor: 3 });
  await wait(500);
  send({ t: 'bsmGun', id: 'voidray' });
  send({ t: 'bsmBuyGun', id: 'shotgun' });
  send({ t: 'bsmDev', best: 10, floor: 3, release: true });
  await wait(1600);
  assert.equal(b.me.bsm.scrap, 1e9);
  assert.equal(b.me.bsm.gun, 'pistol');
  assert.ok(!('box' in b.floor.room) && b.floor.room.pap, 'only Pack-a-Punch after B10');
  send({ t: 'bsmBuyGun', id: 'smg' });
  await wait(400);
  assert.deepEqual(Object.keys(b.me.bsm.guns), ['pistol', 'smg']);
  assert.equal(b.me.bsm.gun, 'smg');

  // Move to Pack-a-Punch and upgrade equipped gun to Tier I -> III
  const pap = b.floor.room.pap;
  let px = b.floor.x, py = b.floor.y;
  for (let i = 0; i < 45; i++) {
    const dx = pap[0] - px, dy = pap[1] - py, d = Math.hypot(dx, dy);
    if (d > 0.2) { px += dx / d * Math.min(d, 0.5); py += dy / d * Math.min(d, 0.5); }
    send({ t: 'bsmMove', x: px, y: py, z: 0 });
    await wait(90);
  }
  b.msgs = [];
  for (let t = 1; t <= 4; t++) { send({ t: 'bsmPack' }); await wait(250); }
  const packs = b.msgs.filter((m) => m.t === 'bsmPack').map((m) => m.lv);
  assert.deepEqual(packs, [1, 2, 3], 'Pack-a-Punch upgrades gun Tiers 1 -> 2 -> 3');

  // Test real shooting -> kill combo streak + Chain round transition
  assert.equal(b.me.bsm.pap.smg, 3);
  assert.ok(!b.me.bsm.pap.pistol);
  send({ t: 'bsmChain', on: true });
  await wait(200);
  assert.ok(b.msgs.some((m) => m.t === 'bsmChain' && m.on === true), 'bsmChain toggled ON');
  const IDS = Object.keys(G.ENEMIES);
  const shootAt = (e) => {
    const dx = e[2] - px, dy = e[3] - py, d = Math.hypot(dx, dy) || 1;
    const E = G.ENEMIES[IDS[e[1]]], yaw = Math.atan2(-dx, -dy), pitch = Math.atan(((E.h[0] + E.h[1]) / 2 - G.BSM_EYE) / d);
    send({ t: 'shoot', yaw, pitch, x: px, y: py, d: [[yaw, pitch]] });
  };
  let maxCombo = 0;
  b.msgs = [];
  const d0 = b.floor.d;
  for (let i = 0; i < 40 && !maxCombo && !b.msgs.some((m) => m.t === 'bsmClear'); i++) {
    const e = b.bt && b.bt.e.find((x) => !(x[7] & 96));
    if (e) shootAt(e);
    if (b.bt && b.bt.cb > maxCombo) maxCombo = b.bt.cb;
    await wait(220);
  }
  assert.ok(maxCombo >= 1, 'bt reports live kill combo streak');
  // Once combat is verified, finish any remaining waves with the test server hook.
  for (let i = 0; i < 8 && !b.msgs.some((m) => m.t === 'bsmClear'); i++) {
    send({ t: 'bsmDev', kill: 'all' });
    await wait(1200);
  }
  const clearM = b.msgs.find((m) => m.t === 'bsmClear');
  assert.ok(clearM && clearM.nextIn > 0, 'bsmClear schedules next chained round');
  await wait(5200);
  assert.equal(b.floor.d, d0 + 1, 'auto-chained into the next floor');
  assert.equal(b.floor.auto, true, 'auto-chained floor marked auto=true');

  // Permanent unlocks survive leaving.
  send({ t: 'leaveBsm' });
  await wait(400);
  assert.deepEqual(Object.keys(b.me.bsm.guns), ['pistol', 'smg']);

  ws.close();
  console.log('Basement Arcade tests passed');
  cleanup(0);
})().catch((e) => {
  console.error(e);
  cleanup(1);
});
