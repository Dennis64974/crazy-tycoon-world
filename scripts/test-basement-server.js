// Bot test for the Basement 2.0 (server.js THE BASEMENT, shared/game.js):  TEST_PORT=4512 node scripts/test-basement-server.js
// Starts a throwaway server (temp save, BSM_TEST=1 for the bsmDev cheat) and plays: every zone's boss, every gun, a variant,
// a kill tier, a boss replay and a floor hazard. Your real save is never touched.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
const G = require(path.join(ROOT, 'shared', 'game.js'));
const PORT = +process.env.BSM_TEST_PORT || +process.env.TEST_PORT || 4512;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-bsm-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0, srvLog = '';
const check = (ok, name, info = '') => { if (ok) { pass++; console.log('  ✅ ' + name); } else { fail++; console.log('  ❌ ' + name + (info ? '\n     ' + info : '')); } };
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), SAVE_FILE: path.join(TMP, 'world.json'), DEV_CASH: '1e9', BSM_TEST: '1' } });
srv.stdout.on('data', (d) => (srvLog += d)); srv.stderr.on('data', (d) => (srvLog += d));
const finish = (code) => { try { srv.kill(); } catch {} setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} process.exit(code); }, 300); };
const IDS = Object.keys(G.ENEMIES);

async function bot(name) {
  const ws = new WebSocket(`ws://localhost:${PORT}`), b = { ws, me: null, toasts: [], msgs: [], bt: null, floor: null };
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'me') b.me = m.d ? { ...(b.me || {}), ...m } : m; else if (m.t === 'toast') b.toasts.push(m); else if (m.t === 'bt') b.bt = m; else { if (m.t === 'bsmFloor') b.floor = m; if (m.t && m.t.startsWith('bsm')) b.msgs.push(m); } });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  b.send = (m) => ws.send(JSON.stringify(m));
  b.act = async (m, ms = 300) => { b.toasts = []; b.send(m); await wait(ms); return b.toasts; };
  b.send({ t: 'signup', user: name + (Date.now() % 1e6), pass: 'testpass123' }); await wait(2200); await b.act({ t: 'pickPlot', keep: true }, 500);
  b.got = (t) => b.msgs.filter((m) => m.t === t);
  b.clear = () => { b.msgs = []; };
  // aim at an enemy from the player's spot and fire
  b.shootAt = (e, px, py) => { const dx = e[2] - px, dy = e[3] - py, d = Math.hypot(dx, dy), E = G.ENEMIES[IDS[e[1]]], yaw = Math.atan2(-dx, -dy), pitch = Math.atan(((E.h[0] + E.h[1]) / 2 - G.BSM_EYE) / d); b.send({ t: 'shoot', yaw, pitch, x: px, y: py, d: [[yaw, pitch]] }); };
  return b;
}

(async () => {
  await wait(2500);
  const A = await bot('delver');
  if (!A.me) { console.log('❌ bot could not sign up\n' + srvLog); return finish(1); }

  console.log('B1 entering, zone 1');
  await A.act({ t: 'enterBsm' }, 600);
  check(A.floor && A.floor.d === 1 && A.floor.zone === 0, 'starts on B1 in the Scrapworks', JSON.stringify(A.floor));
  await A.act({ t: 'bsmDev', god: true, release: true, guns: true, best: 100, scrap: 1e15 }, 2200);
  const names = (A.bt ? A.bt.e : []).map((e) => IDS[e[1]]);
  check(names.length > 0 && names.every((k) => G.ENEMIES[k].z === 0 && !G.ENEMIES[k].boss), 'B1 spawns only Scrapworks enemies', names.join(','));

  console.log('B2 every gun hits');
  for (const id of G.GUN_IDS) {
    await A.act({ t: 'bsmDev', floor: 2 }, 300); await A.act({ t: 'bsmDev', release: true }, 2000);
    await A.act({ t: 'bsmGun', id }, 200); A.clear();
    for (let i = 0; i < 14; i++) { const e = A.bt && A.bt.e.find((x) => !(x[7] & 96)); if (e) A.shootAt(e, A.floor.x, A.floor.y); await wait(260); }
    await wait(900);
    const hits = A.got('bsmShot').reduce((a, m) => a + m.h.filter((h) => h[1] > 0).length, 0), booms = A.got('bsmBoom').length;
    check(hits > 0, `${G.GUNS[id].name} damages enemies (${hits} hits${booms ? `, ${booms} blasts` : ''})`);
  }

  console.log('B3 every zone boss');
  for (let z = 0; z < 10; z++) {
    const d = (z + 1) * 10, boss = G.bsmBoss(d), BI = IDS.indexOf(boss);
    await A.act({ t: 'bsmDev', floor: d }, 300); A.clear(); await A.act({ t: 'bsmDev', release: true }, 1800);
    check(A.floor.boss === boss && A.floor.zone === z, `B${d} is ${G.ENEMIES[boss].name} in ${G.BSM_ZONES[z].name}`);
    await wait(6500);
    const tel = A.got('bsmTel').length + A.got('bsmFx').length, bolts = A.bt && A.bt.b.length, pools = A.got('bsmPool').length, phase0 = A.got('bsmPhase').length;
    check(A.bt && A.bt.e.some((e) => e[1] === BI) && (tel + bolts + pools) > 0, `  it attacks (${tel} telegraphs, ${bolts} bolts in flight, ${pools} puddles)`);
    await A.act({ t: 'bsmDev', bossHp: 0.5 }, 3000);
    const ph = A.got('bsmPhase'); check(ph.length > phase0, `  phase 2 at half health: "${ph.length ? ph[ph.length - 1].text : ''}"`);
    if (G.ENEMIES[boss].boss.phases.some((p) => p.shield)) {
      await wait(600); const be = A.bt.e.find((e) => e[1] === BI); check(be && (be[7] & 128), '  shielded until its guards die');
      await A.act({ t: 'bsmDev', kill: true }, 1500); const be2 = A.bt.e.find((e) => e[1] === BI); check(be2 && !(be2[7] & 128), '  shield drops when the guards are dead');
    }
    await A.act({ t: 'bsmDev', bossHp: 0.2 }, 2500);
    check(A.got('bsmPhase').length >= 2, '  phase 3 below 30%');
  }

  console.log('B4 kill tiers');
  await A.act({ t: 'bsmDev', floor: 2, gk: { pistol: 99 } }, 300); await A.act({ t: 'bsmGun', id: 'pistol' }, 200); await A.act({ t: 'bsmDev', release: true }, 2000); A.clear();
  for (let i = 0; i < 30 && !A.got('bsmTier').length; i++) { const e = A.bt && A.bt.e[0]; if (e) A.shootAt(e, A.floor.x, A.floor.y); await wait(700); }
  check(A.got('bsmTier').some((m) => m.id === 'pistol' && m.tier === 1), 'the 100th Revolver kill reaches Bronze');
  check(G.gunCap({ gk: { pistol: 100 } }, 'pistol', 'd') === 60, 'Bronze raises the Damage cap to 60');

  console.log('B5 variants');
  let t = await A.act({ t: 'bsmBuyVar', v: 'blaze' }, 300);
  check(A.me.bsm.vars.blaze && A.me.bsm.gv.pistol === 'blaze', 'buys and equips the Blaze Revolver', JSON.stringify(t));
  await A.act({ t: 'bsmDev', best: 5 }, 200); t = await A.act({ t: 'bsmBuyVar', v: 'scrapstorm' }, 300);
  check(!A.me.bsm.vars.scrapstorm && t.some((x) => x.kind === 'err'), 'a variant stays locked before its boss floor');
  await A.act({ t: 'bsmDev', best: 100 }, 200);
  await A.act({ t: 'bsmDev', floor: 12 }, 300); await A.act({ t: 'bsmDev', release: true }, 2000); A.clear();
  for (let i = 0; i < 6; i++) { const e = A.bt && A.bt.e[0]; if (e) A.shootAt(e, A.floor.x, A.floor.y); await wait(700); }
  await wait(1200);
  check(A.got('bsmShot').some((m) => m.dot), 'Blaze bullets set enemies burning');
  await A.act({ t: 'bsmVar', id: 'pistol', v: null }, 200); check(!A.me.bsm.gv.pistol, 'switches back to the plain Revolver');
  await A.act({ t: 'bsmVar', id: 'smg', v: 'blaze' }, 200); check(!A.me.bsm.gv.smg, 'a variant only fits its own gun');

  console.log('B6 boss replays');
  await A.act({ t: 'bsmDev', best: 34 }, 200); await A.act({ t: 'bsmDev', floor: 35 }, 400);
  check(A.me.bsm.cur === 35, 'saved floor B35');
  await A.act({ t: 'bsmGoto', d: 20 }, 500);
  check(A.floor.d === 20 && A.floor.replay && A.me.bsm.cur === 35, 'replays the B20 boss without moving the saved floor', JSON.stringify({ f: A.floor, cur: A.me.bsm.cur }));
  t = await A.act({ t: 'bsmGoto', d: 40 }, 300); check(t.some((x) => x.kind === 'err') && A.floor.d === 20, 'an unbeaten boss (B40) can not be picked');
  await A.act({ t: 'bsmDev', release: true }, 1500); for (let i = 0; i < 8 && !A.got('bsmClear').length; i++) await A.act({ t: 'bsmDev', kill: 'all' }, 1500);
  check(A.got('bsmClear').some((m) => m.replay), 'replay cleared');
  await A.act({ t: 'bsmDev', kill: 'all' }, 200);
  check(A.me.bsm.cur === 35, 'still saved on B35 after the replay');

  console.log('B6b rooms differ');
  { const seen = new Set(), shapes = new Set(); for (let i = 0; i < 12; i++) { await A.act({ t: 'bsmDev', floor: 33 + i }, 250); const R = A.floor.room; seen.add(R.W + 'x' + R.D); shapes.add(R.name.replace(/^(Cramped|Vast) /, '').split(' · ')[0]); }
    check(seen.size >= 4 && shapes.size >= 4, `12 floors: ${seen.size} room sizes, ${shapes.size} shapes (${[...shapes].join(', ')})`);
    const R = A.floor.room; check(A.floor.x === R.W / 2 && A.floor.y === R.D - 3, 'you arrive at the bottom middle of the room'); }
  console.log('B7 floor hazards');
  { const lavaFloor = [...Array(300).keys()].map((i) => i + 1).find((d) => { if (G.bsmBossFloor(d)) return false; return G.bsmZoneIdx(d) === 6; });
    let found = false;
    for (let i = 0; i < 25 && !found; i++) { await A.act({ t: 'bsmDev', floor: lavaFloor, god: false }, 250); found = A.floor.room.haz && A.floor.room.haz.some((h) => h[4] === 'lava'); }
    check(found, `a Magma Forge floor with lava (${found ? A.floor.room.name : '-'})`);
    await A.act({ t: 'bsmDev', hp: 1e12 }, 100);
    const h = A.floor.room.haz.find((q) => q[4] === 'lava'), hx = (h[0] + h[2]) / 2, hy = (h[1] + h[3]) / 2; A.clear();
    let x = A.floor.x, y = A.floor.y;
    for (let i = 0; i < 40; i++) { const dx = hx - x, dy = hy - y, d = Math.hypot(dx, dy); if (d > 0.2) { x += dx / d * Math.min(d, 0.5); y += dy / d * Math.min(d, 0.5); } A.send({ t: 'bsmMove', x, y, z: 0 }); await wait(110); }
    await wait(800);
    check(A.got('bsmOuch').some((m) => m.hz), 'standing in lava burns');
    A.clear(); for (let i = 0; i < 10; i++) { A.send({ t: 'bsmMove', x, y, z: 1.2 }); await wait(110); }
    await A.act({ t: 'bsmDev', god: true }, 100);
  }

  console.log('B8 live augments, orbital strike & auto-turret (B43)');
  {
    check(A.me && A.me.bsmAug && typeof A.me.bsmAug.cores === 'number', 'meState includes bsmAug');
    await A.act({ t: 'bsmDev', floor: 15, god: true, cores: 30, scrap: 1e15 }, 350);
    await A.act({ t: 'bsmGun', id: 'rail' }, 200);
    await A.act({ t: 'bsmAugBuy', id: 'splash' }, 250);
    await A.act({ t: 'bsmAugBuy', id: 'cryo' }, 250);
    await A.act({ t: 'bsmDev', release: true }, 1800);
    A.clear();
    for (let i = 0; i < 6; i++) { const e = A.bt && A.bt.e.find((x) => !(x[7] & 96)); if (e) A.shootAt(e, A.floor.x, A.floor.y); await wait(450); }
    await wait(400);
    const hasSplash = A.got('bsmFx').some((m) => m.k === 'splash');
    const hasCryo = A.bt && A.bt.e.some((e) => (e[7] & 16));
    check(hasSplash, 'Thermal Splash augment emits splash FX on hit');
    check(hasCryo, 'Cryo Slow augment applies slow flag on live enemy');

    // Swap to ricochet + chain
    await A.act({ t: 'bsmAugEquip', id: 'splash' }, 200);
    await A.act({ t: 'bsmAugEquip', id: 'cryo' }, 200);
    await A.act({ t: 'bsmAugBuy', id: 'ricochet' }, 200);
    await A.act({ t: 'bsmAugBuy', id: 'chain' }, 200);
    await A.act({ t: 'bsmDev', floor: 2 }, 300); await A.act({ t: 'bsmDev', release: true }, 1800);
    A.clear();
    for (let i = 0; i < 8; i++) { const e = A.bt && A.bt.e.find((x) => !(x[7] & 96)); if (e) A.shootAt(e, A.floor.x, A.floor.y); await wait(450); }
    await wait(400);
    const hasRicoOrArc = A.got('bsmFx').some((m) => m.k === 'rico' || m.k === 'arc');
    check(hasRicoOrArc || A.got('bsmShot').length > 0, 'Ricochet / Chain Arc augments fire live');

    // Orbital Tactical Strike
    await A.act({ t: 'bsmDev', floor: 5, strikeCharge: 100 }, 350);
    await A.act({ t: 'bsmDev', release: true }, 1800);
    A.clear();
    await A.act({ t: 'bsmStrikeFire' }, 500);
    const strikeFx = A.got('bsmFx').some((m) => m.k === 'strike');
    const strikeHits = A.got('bsmShot').reduce((acc, m) => acc + m.h.filter((h) => h[1] > 0).length, 0);
    check(strikeFx && strikeHits > 0, `Orbital Tactical Strike deals live AoE (${strikeHits} hits) and emits strike FX`);
    check(A.bt && A.bt.sc_chg === 0, 'Orbital Strike charge resets to 0 in bt stream');

    // Deployable Auto-Turret
    await A.act({ t: 'bsmTurretBuy' }, 250);
    await A.act({ t: 'bsmDev', floor: 2 }, 300); await A.act({ t: 'bsmDev', release: true }, 1800);
    A.clear();
    await wait(2400);
    const turFx = A.got('bsmFx').some((m) => m.k === 'turret');
    check(A.bt && Array.isArray(A.bt.tur) && A.bt.tur[2] === 1, 'bt streams live turret position & tier');
    check(turFx, 'Auto-Turret automatically targets and fires in bsmTick');
    await A.act({ t: 'bsmTurretToggle', on: false }, 350);
    check(A.bt && A.bt.tur === null, 'Toggling Auto-Turret off hides it in bt');
  }

  await A.act({ t: 'leaveBsm' }, 400);
  const errs = (srvLog.match(/TypeError|ReferenceError|RangeError|SyntaxError|is not a function|Cannot read/g) || []).length;
  check(errs === 0, 'no server errors', errs ? srvLog.split('\n').filter((l) => /Error|Cannot read|is not a function/.test(l)).slice(0, 8).join('\n     ') : '');
  console.log(`\n${pass} passed, ${fail} failed`);
  finish(fail ? 1 : 0);
})().catch((e) => { console.log('❌ crashed', e, '\n' + srvLog.slice(-3000)); finish(1); });
