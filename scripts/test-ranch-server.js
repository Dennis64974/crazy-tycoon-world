// Bot test for the Farm server handlers (ranch-server.js, Farm 2.0):  npm run test:ranch-server
// Starts a throwaway server (temp save, dev cash, RANCH_OPEN=1, RANCH_TEST=1 for the ranchDev cheat), signs up a bot
// and plays every farm action, including cheating attempts. Your real save is never touched.
// Port: TEST_PORT (default 4522, see AGENTS.md). Run one group: node scripts/test-ranch-server.js F3
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
const F = require(path.join(ROOT, 'shared', 'farm.js'));
const PORT = +process.env.TEST_PORT || 4522, ONLY = process.argv[2] || null;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-farm-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0, srvLog = '';
const check = (ok, name, info = '') => { if (ok) { pass++; console.log('  ✅ ' + name); } else { fail++; console.log('  ❌ ' + name + (info ? '\n     ' + info : '')); } };

const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, PORT: String(PORT), SAVE_FILE: path.join(TMP, 'world.json'), DEV_CASH: '1e15', RANCH_OPEN: '1', RANCH_TEST: '1' } });
srv.stdout.on('data', (d) => (srvLog += d)); srv.stderr.on('data', (d) => (srvLog += d));
const finish = (code) => { try { srv.kill(); } catch {} setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} process.exit(code); }, 300); };

(async () => {
  await wait(2500);
  const ws = new WebSocket(`ws://localhost:${PORT}`);
  let me = null, toasts = [];
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'me') me = m; else if (m.t === 'toast') toasts.push(m); });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  const send = (m) => ws.send(JSON.stringify(m));
  const act = async (m, ms = 350) => { toasts = []; send(m); await wait(ms); return toasts; };
  const errs = (t) => t.filter((x) => x.kind === 'err').length;
  const FM = () => me.ranch.farm, coins = () => me.ranch.treats;
  const dev = (o) => act({ t: 'ranchDev', ...o }, 400);
  const group = (id) => !ONLY || ONLY === id;

  send({ t: 'signup', user: 'farm' + (Date.now() % 1e6), pass: 'testpass123' }); await wait(2500);
  if (!me) { console.log('❌ the bot could not sign up\n' + srvLog); return finish(1); }
  await act({ t: 'pickPlot', keep: true });

  if (group('F1')) {
    console.log('F1 a new farm');
    check(me.ranchOpen && FM() && FM().plots.length === F.PLOTS0, 'a new player has a farm with starter plots');
    check(FM().slots[0].a === 'chicken' && coins() === 60, 'it starts with a chicken coop and 🪙 60 seed money', JSON.stringify({ s: FM().slots[0], c: coins() }));
    check(!me.ranch.crits || !me.ranch.crits.length, 'no critters');
    check(errs(await act({ t: 'farmPlant', i: 0, crop: 'wheat' })) === 1, 'planting outside the farm is refused');
    for (const t of ['ranchHatch', 'ranchMerge', 'ranchFeed', 'ranchAssign', 'ranchRelease']) send({ t, egg: 'meadow', u: 1, n: 1 });
    await wait(400); check(FM().plots.every((P) => !P.c), 'old critter messages do nothing');
  }

  await act({ t: 'ranchEnter' }, 400);
  if (group('F2')) {
    console.log('F2 equipment sweeps');
    await dev({ treats: 100000, farm: { plots: 12 } });
    await act({ t: 'farmPlant', i: 0, crop: 'wheat' });
    check(FM().plots.filter((P) => P.c).length === 1, 'bare hands plant one plot per click');
    check(errs(await act({ t: 'farmBuy', what: 'tool', id: 3 })) === 1, 'a Small Tractor is locked below its farm level');
    await dev({ farm: { lv: 7 } }); await act({ t: 'farmBuy', what: 'tool', id: 3 });
    check(FM().tool === 3 && coins() === 100000 - 1 - F.TOOLS[3].cost, 'a Small Tractor costs its price', `tool ${FM().tool} coins ${coins()}`);
    const c0 = coins(); await act({ t: 'farmPlant', i: 1, crop: 'wheat' });
    check(FM().plots.filter((P) => P.c).length === 9 && Math.round(c0 - coins()) === 8, 'one click with a tractor plants 8 plots (8 seeds paid)', `${FM().plots.filter((P) => P.c).length} planted`);
    await act({ t: 'farmWater', i: 1 }); check(FM().plots.filter((P) => P.w).length === 8, 'and waters 8');
    await dev({ farm: { ripe: true } }); await act({ t: 'farmHarvest', i: 1 });
    check(FM().plots.filter((P) => P.c).length === 1 && (FM().store.wheat || 0) + (FM().cargo.wheat || 0) === 24 && (FM().cargo.wheat || 0) === F.vehicleOf(FM()).cap, 'and harvests 8 (3 wheat each): your hands fill first, the rest goes to the barn', JSON.stringify([FM().cargo, FM().store]));
    for (const bad of [{ i: -1 }, { i: 99 }, { i: 'x' }, { i: 1.5 }]) check(errs(await act({ t: 'farmHarvest', ...bad })) === 1, `bad plot ${JSON.stringify(bad.i)} refused`);
    check(errs(await act({ t: 'farmBuy', what: 'tool', id: 2 })) === 1 && errs(await act({ t: 'farmBuy', what: 'tool', id: 9 })) === 1, 'no downgrades or made-up equipment');
  }

  if (group('F3')) {
    console.log('F3 two channels: stand vs town');
    await dev({ farm: { store: { wheat: 10, egg: 10, corn: 5 }, cargo: {} } });
    check(errs(await act({ t: 'farmStand', good: 'corn' })) === 1, 'the stand refuses corn (town only)');
    const c0 = coins(); await act({ t: 'farmStand' });
    check(!FM().store.wheat && !FM().store.egg && FM().store.corn === 5, 'the stand sells eggs and wheat, keeps corn', JSON.stringify(FM().store));
    check(Math.abs(coins() - c0 - (10 * 2 + 10 * 3) * F.STAND_MULT) < 0.01, `at ${F.STAND_MULT * 100}% price`);
    await act({ t: 'farmLoad' }); check(FM().cargo.corn === 5, 'corn loads into the vehicle');
    check(errs(await act({ t: 'farmSellTown' })) === 1, 'cargo only sells at the Capital market');
    await act({ t: 'ranchLeave' }, 400); await dev({ tpMarket: true }); await wait(400);
    const c1 = coins(); await act({ t: 'farmSellTown' }, 500);
    check(!Object.keys(FM().cargo).length && coins() > c1, 'sold at the Capital market', `coins ${c1} -> ${coins()}`);
    await act({ t: 'ranchEnter' }, 400);
  }

  if (group('F4')) {
    console.log('F4 hired farmhands');
    await dev({ farm: { lv: 3 }, treats: 1e7 });
    check(errs(await act({ t: 'farmHire' })) === 1 && !FM().hands.length, `hiring is locked below farm level ${F.HIRE_LV}`);
    await dev({ farm: { lv: 6 } }); await act({ t: 'farmHire' });
    const h = FM().hands[0]; check(h && h.lv === 1 && !h.job && coins() === 1e7 - F.hireCost(0), 'hire one (costs hireCost)', JSON.stringify(FM().hands));
    await act({ t: 'farmHire' }); check(FM().hands.length === 2, 'hire a second');
    check(errs(await act({ t: 'farmHire' })) === 1, 'the Bunkhouse holds 2 at first');
    await act({ t: 'ranchUp', id: 'permits' }); await act({ t: 'farmHire' }); check(FM().hands.length === 3, 'a bigger Bunkhouse allows more');
    await act({ t: 'farmTrain', u: h.u }); check(FM().hands[0].lv === 2, 'training levels a hand up');
    check(errs(await act({ t: 'farmJob', u: h.u, job: 'mayor' })) === 1 && errs(await act({ t: 'farmJob', u: 999, job: 'field' })) === 1 && errs(await act({ t: 'farmJob', u: h.u, job: '__proto__' })) === 1, 'bad jobs and hands refused');
    await act({ t: 'farmJob', u: h.u, job: 'field' }); check(FM().hands[0].job === 'field', 'a field hand');
    /* an hour away: the field hand plants and harvests */
    await dev({ farm: { back: 600 } }); await act({ t: 'ranchEnter' }, 400);
    check(FM().plots.some((P) => P.c) || (FM().store.wheat || 0) > 0, 'the field hand worked while you were away', JSON.stringify(FM().plots.map((P) => P.c)));
    const u3 = FM().hands[2].u; await act({ t: 'farmFire', u: u3 }); check(FM().hands.length === 2, 'let a hand go');
    for (const t of ['ranchUp']) check(errs(await act({ t, id: 'pen' })) + errs(await act({ t, id: 'incubator' })) === 2, 'the old Pen / Incubator upgrades are gone');
  }

  if (group('F5')) {
    console.log('F5 drivers');
    const u = FM().hands[1].u;
    await dev({ farm: { veh: 1 } }); check(errs(await act({ t: 'farmJob', u, job: 'driver' })) === 1, 'drivers need a Hand Cart or better');
    await dev({ farm: { veh: 4, barn: 10, store: { corn: 200, wheat: 0, egg: 0 } } }); await act({ t: 'farmJob', u, job: 'driver' });
    check(FM().hands.find((h) => h.u === u).job === 'driver', 'a driver');
    const c0 = coins(), trip = F.DRIVE_SECS / F.VEHICLES[4].speed; await dev({ farm: { back: Math.ceil(trip * 2.2) } }); await act({ t: 'ranchEnter' }, 400);
    check((FM().store.corn || 0) < 200 && coins() > c0 && (FM().trips || 0) >= 2, 'drivers truck barn goods to town while you are away', `corn ${FM().store.corn} trips ${FM().trips} coins +${Math.round(coins() - c0)}`);
  }

  if (group('F7')) {
    console.log('F7 hands-on: pick up eggs, sell what you carry, drive over plots');
    await act({ t: 'ranchEnter' }, 400); await dev({ farm: { cargo: {}, store: { wheat: 0, egg: 0, corn: 0 }, eggs: 6, tool: 0, veh: 0 } });
    await act({ t: 'farmCollect', i: 0, one: true }); check(FM().cargo.egg === 6 && !FM().store.egg, 'collecting a pen puts its eggs in your arms', JSON.stringify([FM().cargo, FM().store]));
    const c0 = coins(); await act({ t: 'farmStand' }); check(!FM().cargo.egg && Math.abs(coins() - c0 - 6 * F.GOODS.egg.price * F.STAND_MULT) < 0.01, 'the stand turns the eggs you carry into coins');
    await dev({ farm: { cargo: { wheat: 5 }, eggs: 8 } }); await act({ t: 'farmCollect', i: 0, one: true });
    check(FM().cargo.egg === 5 && FM().store.egg === 3, 'full arms: the rest goes to the barn', JSON.stringify([FM().cargo, FM().store]));
    check(errs(await act({ t: 'farmHarvest', i: 0, one: true })) === 1, 'drive-over farming needs a tractor');
  }
  if (group('F8')) {
    console.log('F8 pens: buy chickens one by one, eggs lie in the pen until you walk over them');
    await act({ t: 'ranchEnter' }, 400); await dev({ treats: 100000, farm: { cargo: {}, store: { egg: 0 }, eggs: 0 } });
    const k0 = F.animalsIn(FM().slots[0]), c0 = coins(); await act({ t: 'farmBuy', what: 'animal', i: 0 });
    check(FM().slots[0].k === k0 + 1 && Math.round(c0 - coins()) === F.animalCost(F.ANIMALS[0], k0), 'another chicken for the pen costs its price', JSON.stringify(FM().slots[0]));
    check(Math.abs(F.layEvery(FM().slots[0]) - F.ANIMALS[0].every / (k0 + 1)) < 1e-9, 'more chickens lay faster');
    await dev({ farm: { eggs: 4 } }); const E = FM().slots[0].eg.slice();
    check(E.length === 4 && E.every((s) => { const [x, z] = F.eggPos(0, s); return Math.abs(x) < F.PENS[0].w / 2 && Math.abs(z) < F.PENS[0].d / 2 && !F.inHouse(0, x, z); }), 'four eggs lie in the chicken yard (not in the coop house)');
    await act({ t: 'farmPick', i: 0, s: E[2] }); check(FM().slots[0].eg.length === 3 && !FM().slots[0].eg.includes(E[2]) && FM().cargo.egg === 1, 'walking over one egg picks up just that egg', JSON.stringify([FM().slots[0].eg, FM().cargo]));
    await act({ t: 'farmPick', i: 0, s: E[2] }); check(FM().cargo.egg === 1, 'the same egg can’t be picked up twice');
    for (const bad of [{ i: 9, s: E[0] }, { i: 0, s: 'x' }, { i: -1, s: 0 }]) { await act({ t: 'farmPick', ...bad }); } check(FM().cargo.egg === 1, 'made-up pens / eggs are ignored');
    await dev({ farm: { cargo: { wheat: F.vehicleOf(FM()).cap }, store: { egg: 0 } } }); const left = FM().slots[0].eg.slice(); await act({ t: 'farmPick', i: 0, s: left[0] });
    check(FM().slots[0].eg.includes(left[0]) && !FM().store.egg && !FM().cargo.egg, 'full hands: the egg stays on the ground (it does not vanish into the barn)', JSON.stringify([FM().cargo, FM().store, FM().slots[0].eg]));
    await dev({ farm: { cargo: { egg: 1 } } });
    check(FM().slots.length === F.ANIMALS.length && FM().slots.every((S0, j) => !S0.a || S0.a === F.ANIMALS[j].id), 'one area per animal kind');
    check(errs(await act({ t: 'farmBuy', what: 'animal', i: 3 })) === 1 && !FM().slots[3].a, 'the cow pasture opens at its farm level');
    check(errs(await act({ t: 'farmBuy', what: 'slot' })) === 1, 'no more extra coops to build');
    await dev({ treats: 1e12, farm: { lv: F.ANIMALS[1].lv } }); await act({ t: 'farmBuy', what: 'animal', i: 1, id: 'chicken' });
    check(FM().slots[1].a === 'duck' && FM().slots[1].k === 1, 'the duck pond gets ducks (whatever the client asks for)');
    const k1 = FM().slots[0].k; for (let j = k1; j < F.PEN_MAX + 3; j++) await act({ t: 'farmBuy', what: 'animal', i: 0 }, 60); await wait(400);
    check(FM().slots[0].k === F.PEN_MAX, `the chicken yard holds up to ${F.PEN_MAX}`, String(FM().slots[0].k));
    /* an old farm with three chicken coops and a duck coop, 4 coops bought */
    const t0 = coins(); await dev({ farm: { legacy: [{ a: 'chicken', k: 3, n: 2 }, { a: 'chicken', k: 2 }, { a: 'duck', k: 1, n: 1 }, { a: null }] } });
    const SL = FM().slots, refund = Math.round(coins() - t0), want = [2, 3].reduce((a, n) => a + F.slotCost(n), 0);
    check(SL.length === F.ANIMALS.length && SL[0].k === 5 && SL[0].eg.length === 2 && SL[1].k === 1 && SL[1].eg.length === 1 && !SL[2].a, 'old coops merge into one area per kind', JSON.stringify(SL.map((x) => [x.a, x.k, x.eg.length])));
    check(refund === want, 'the coins for the extra coops come back', refund + ' vs ' + want);
  }
  if (group('F6')) {
    console.log('F6 critters retire (old saves)');
    const before = FM().hands.length, c0 = coins();
    await dev({ crits: [{ u: 1, s: 'meadow_0', star: 1, lv: 1, tr: 'none', job: { farm: 'coop' } }, { u: 2, s: 'ember_2', star: 2, lv: 5, tr: 'none', job: null }] });
    check(FM().hands.length === before + 1 && FM().hands[FM().hands.length - 1].job === 'coop', 'a working critter becomes a hired hand with the same job', JSON.stringify(FM().hands));
    check(coins() === c0 + 400 * 0.5 * 2 && !me.ranch.crits.length, 'a resting critter is refunded (half its egg x stars)', `+${coins() - c0}`);
  }

  ws.close();
  if (/Error/.test(srvLog)) { fail++; console.log('❌ server log has errors:\n' + srvLog.split('\n').filter((l) => /Error|error/.test(l)).slice(0, 10).join('\n')); }
  console.log(`\n${pass} passed, ${fail} failed`); finish(fail ? 1 : 0);
})().catch((e) => { console.log('❌ test crashed: ' + e.stack); finish(1); });
