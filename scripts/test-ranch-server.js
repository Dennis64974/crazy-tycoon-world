// Bot test for the Critter Ranch server handlers (ranch-server.js):  npm run test:ranch-server
// Starts a throwaway server (temp save, dev cash, RANCH_OPEN=1, RANCH_TEST=1 for the ranchDev cheat), signs up a bot
// and plays every ranch action, including cheating attempts. Your real save is never touched.
// Port: TEST_PORT (default 4522 = opencode's range, see AGENTS.md). Run one group: node scripts/test-ranch-server.js RS2
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
const PORT = +process.env.TEST_PORT || 4522, ONLY = process.argv[2] || null;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-ranch-'));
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
  let me = null, toasts = [], lines = [], other = [];
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'me') me = m; else if (m.t === 'toast') toasts.push(m); else if (m.t === 'lineIncome') lines = m.lines; else other.push(m); });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  const send = (m) => ws.send(JSON.stringify(m));
  /* send a message, wait, return the toasts it caused */
  const act = async (m, ms = 350) => { toasts = []; send(m); await wait(ms); return toasts; };
  const R = () => me.ranch, crits = () => me.ranch.crits, errs = (t) => t.filter((x) => x.kind === 'err').length;
  const dev = (o) => act({ t: 'ranchDev', ...o }, 400);

  send({ t: 'signup', user: 'ranch' + (Date.now() % 1e6), pass: 'testpass123' }); await wait(2500);
  if (!me) { console.log('❌ the bot could not sign up\n' + srvLog); return finish(1); }
  await act({ t: 'pickPlot', keep: true });
  for (let i = 0; i < 4; i++) await act({ t: 'buyLine', f: 0 }, 300);
  await act({ t: 'lineIncome' }, 500);
  const L = lines.map((x) => ({ f: x[0], slot: x[1], ips: x[2] }));
  const group = (id) => !ONLY || ONLY === id;

  console.log('wiring (done already)');
  check(me.ranch && Array.isArray(me.ranch.crits), 'me.ranch is sent to the client');
  check(me.ranchOpen === true, 'me.ranchOpen is true when RANCH_OPEN=1');
  check(R().free === 3, 'a new player has 3 free eggs', 'free = ' + R().free);
  check(L.length >= 4, 'the bot has at least 4 tower lines to work with', 'lines: ' + JSON.stringify(lines));

  if (group('RS1')) { console.log('RS1 hatch');
    for (let i = 0; i < 3; i++) await act({ t: 'ranchHatch', egg: 'meadow' });
    check(crits().length === 3, '3 free Meadow hatches', 'critters: ' + crits().length);
    check(R().free === 0, 'free eggs used up', 'free = ' + R().free);
    check(crits().every((c) => c.s.startsWith('meadow_') && c.star === 1 && c.lv === 1 && c.job === null && c.lk === false && typeof c.u === 'number'), 'new critters have the right shape', JSON.stringify(crits()[0]));
    check(Object.keys(R().idx).length >= 1 && me.ranchMastery > 0, 'hatches fill the Index and Ranch Mastery');
    check(errs(await act({ t: 'ranchHatch', egg: 'meadow' })) === 1 && crits().length === 3, 'no Treats, no egg');
    await dev({ treats: 1000 }); await act({ t: 'ranchHatch', egg: 'meadow' });
    check(crits().length === 4 && Math.abs(R().treats - 960) < 1, 'a paid Meadow egg costs 40 Treats', 'treats = ' + R().treats);
    check(errs(await act({ t: 'ranchHatch', egg: 'ember' })) === 1 && crits().length === 4, 'Ember Egg is locked until climb 10');
    check(errs(await act({ t: 'ranchHatch', egg: 'bogus' })) === 1, 'unknown egg refused');
    check(errs(await act({ t: 'ranchHatch' })) === 1, 'missing egg refused');
    await dev({ treats: 1e6, crits: Array(8).fill({ s: 'meadow_0' }) });
    check(errs(await act({ t: 'ranchHatch', egg: 'meadow' })) === 1 && crits().length === 8, 'a full pen (8) refuses new eggs');
  }
  if (group('RS2')) { console.log('RS2 farm jobs');
    await dev({ crits: Array(5).fill({ s: 'meadow_0' }), treats: 0 }); const [a, b, c, d] = crits().map((x) => x.u);
    await act({ t: 'ranchAssign', u: a, job: 'field' });
    check(crits().find((x) => x.u === a).job && crits().find((x) => x.u === a).job.farm === 'field', 'a critter takes a farm job');
    await act({ t: 'ranchAssign', u: b, job: 'coop' }); await act({ t: 'ranchAssign', u: c, job: 'stand' });
    check(errs(await act({ t: 'ranchAssign', u: d, job: 'field' })) === 1 && !crits().find((x) => x.u === d).job, 'only 3 workers without Work Permits');
    check(errs(await act({ t: 'ranchAssign', u: a, job: 'tower' })) + errs(await act({ t: 'ranchAssign', u: a, job: '__proto__' })) + errs(await act({ t: 'ranchAssign', u: a, f: 0, slot: 0 })) === 3, 'unknown jobs (and old tower-line jobs) are refused');
    check(errs(await act({ t: 'ranchAssign', u: 9999, job: 'field' })) === 1, 'a critter you do not own is refused');
    await act({ t: 'ranchAssign', u: b, job: null });
    check(!crits().find((x) => x.u === b).job, 'job: null takes a critter off its job');
  }
  if (group('RS3')) { console.log('RS3 merge');
    await dev({ crits: [{ s: 'meadow_0' }, { s: 'meadow_0' }, { s: 'meadow_1' }] }); const u0 = crits()[0].u;
    check(errs(await act({ t: 'ranchMerge', u: u0 })) === 1 && crits().length === 3, 'merging needs 3 of the same species');
    await dev({ crits: [{ s: 'meadow_0', lv: 7 }, { s: 'meadow_0', lv: 2 }, { s: 'meadow_0' }, { s: 'meadow_2' }] }); const u1 = crits()[0].u;
    await act({ t: 'ranchMerge', u: u1 });
    const m = crits().find((x) => x.u === u1);
    check(crits().length === 2 && m && m.star === 2, '3 critters -> one 2-star critter', JSON.stringify(crits()));
    check(m && m.lv === 7, 'the merged critter keeps the best level of the three', 'lv ' + (m && m.lv));
    check(R().idx['meadow_0:2'] === 1, 'the new star is an Index entry');
    check(errs(await act({ t: 'ranchMerge', u: 'abc' })) === 1, 'bad id refused');
  }
  if (group('RS4')) { console.log('RS4 feed');
    await dev({ crits: [{ s: 'meadow_0' }], treats: 100 }); const u = crits()[0].u;
    await act({ t: 'ranchFeed', u, n: 50 });
    check(Math.abs(R().treats - 50) < 1 && crits()[0].lv > 1, 'feeding 50 Treats spends them and levels the critter', `treats ${R().treats}, lv ${crits()[0].lv}`);
    check(errs(await act({ t: 'ranchFeed', u, n: -5 })) + errs(await act({ t: 'ranchFeed', u, n: 1e9 })) + errs(await act({ t: 'ranchFeed', u, n: 'abc' })) + errs(await act({ t: 'ranchFeed', u, n: 2.5 })) === 4, 'negative / too many / non-number / fractional Treats refused');
    await dev({ crits: [{ s: 'meadow_0', lv: 25 }], treats: 100 });
    check(errs(await act({ t: 'ranchFeed', u: crits()[0].u, n: 10 })) === 1 && Math.abs(R().treats - 100) < 1, 'a max-level critter refuses food');
  }
  if (group('RS5')) { console.log('RS5 upgrades');
    await dev({ treats: 1000 }); await act({ t: 'ranchUp', id: 'pen' });
    check(R().up.pen === 1 && Math.abs(R().treats - 900) < 1, 'Bigger Pen level 1 costs 100 Treats', JSON.stringify(R().up) + ' treats ' + R().treats);
    check(errs(await act({ t: 'ranchUp', id: 'nope' })) + errs(await act({ t: 'ranchUp', id: '__proto__' })) === 2, 'unknown upgrade refused');
    await dev({ treats: 0 });
    check(errs(await act({ t: 'ranchUp', id: 'permits' })) === 1 && !R().up.permits, 'no Treats, no upgrade');
  }
  if (group('RS6')) { console.log('RS6 lock & release');
    await dev({ crits: [{ s: 'meadow_0' }, { s: 'meadow_0' }, { s: 'meadow_0' }], treats: 0 }); const [a, b] = crits().map((x) => x.u);
    await act({ t: 'ranchLock', u: a });
    check(crits().find((x) => x.u === a).lk === true, 'lock');
    check(errs(await act({ t: 'ranchRelease', u: a })) === 1 && crits().length === 3, 'a locked critter cannot be released');
    await act({ t: 'ranchLock', u: a }); check(crits().find((x) => x.u === a).lk === false, 'unlock');
    await act({ t: 'ranchAssign', u: b, job: 'field' });
    check(errs(await act({ t: 'ranchRelease', u: b })) === 1, 'a working critter cannot be released');
    await act({ t: 'ranchRelease', u: a });
    check(crits().length === 2 && Math.abs(R().treats - 10) < 0.5, 'release pays 25% of its egg (10 Treats for Meadow)', 'treats ' + R().treats);
  }

  const FM = () => me.ranch.farm, sum = (o) => Object.values(o || {}).reduce((x, n) => x + n, 0);
  if (group('RF1')) { console.log('RF1 crops');
    await dev({ crits: [], treats: 0 });
    check(FM() && FM().plots.length === 4 && FM().slots.length === 2 && FM().lv === 1, 'a new farm has 4 plots, 2 coop slots, level 1');
    check(errs(await act({ t: 'farmPlant', i: 0, crop: 'wheat' })) === 1 && !FM().plots[0].c, 'you have to be at the farm to plant');
    await act({ t: 'ranchEnter' });
    check(errs(await act({ t: 'farmPlant', i: 0, crop: 'wheat' })) === 1 && !FM().plots[0].c, 'no coins, no seeds');
    await dev({ treats: 100 }); await act({ t: 'farmPlant', i: 0, crop: 'wheat' });
    check(FM().plots[0].c === 'wheat' && Math.abs(R().treats - 99) < 0.01, 'planting wheat costs 1 coin');
    check(errs(await act({ t: 'farmPlant', i: 0, crop: 'wheat' })) === 1, 'a planted plot refuses a second seed');
    check(errs(await act({ t: 'farmPlant', i: 1, crop: 'melon' })) === 1 && !FM().plots[1].c, 'locked seeds are refused (melon: level 22)');
    check(errs(await act({ t: 'farmPlant', i: 99, crop: 'wheat' })) + errs(await act({ t: 'farmPlant', i: -1, crop: 'wheat' })) + errs(await act({ t: 'farmPlant', i: 1.5, crop: 'wheat' })) + errs(await act({ t: 'farmPlant', i: 1, crop: 'nope' })) === 4, 'bad plots and seeds are refused');
    await act({ t: 'farmWater', i: 0 }); check(FM().plots[0].w === true, 'watering');
    check(errs(await act({ t: 'farmHarvest', i: 0 })) === 1 && FM().plots[0].c === 'wheat', 'unripe crops cannot be harvested');
    await dev({ farm: { ripe: true } }); await act({ t: 'farmHarvest', i: 0 });
    check(!FM().plots[0].c && FM().store.wheat === 3 && FM().xp > 0, 'a ripe harvest puts 3 wheat in the barn and gives farm XP', JSON.stringify(FM().store));
  }
  if (group('RF2')) { console.log('RF2 coops and buying');
    await act({ t: 'ranchEnter' }); await dev({ treats: 1000 });
    await act({ t: 'farmBuy', what: 'animal', i: 0, id: 'chicken' });
    check(FM().slots[0].a === 'chicken' && Math.abs(R().treats - 940) < 0.01, 'chickens cost 60 coins');
    check(errs(await act({ t: 'farmBuy', what: 'animal', i: 0, id: 'chicken' })) === 1, 'a full coop refuses more animals');
    check(errs(await act({ t: 'farmBuy', what: 'animal', i: 1, id: 'duck' })) === 1 && !FM().slots[1].a, 'ducks are locked until farm level 5');
    check(errs(await act({ t: 'farmCollect', i: 0 })) === 1, 'nothing to collect from a brand-new coop');
    const n0 = FM().plots.length; await act({ t: 'farmBuy', what: 'plot' });
    check(FM().plots.length === n0 + 1 && Math.abs(R().treats - 910) < 0.01, 'a 5th plot costs 30 coins', 'coins ' + R().treats);
    await act({ t: 'farmBuy', what: 'veh', id: 1 });
    check(FM().veh === 1 && Math.abs(R().treats - 790) < 0.01, 'a wheelbarrow costs 120');
    check(errs(await act({ t: 'farmBuy', what: 'veh', id: 4 })) === 1 && FM().veh === 1, 'the truck is locked at farm level 1');
    check(errs(await act({ t: 'farmBuy', what: 'bogus' })) + errs(await act({ t: 'farmBuy', what: 'veh', id: 1 })) + errs(await act({ t: 'farmBuy', what: 'veh', id: 'x' })) === 3, 'bogus / same / bad vehicle refused');
    await dev({ treats: 0 }); check(errs(await act({ t: 'farmBuy', what: 'barn' })) === 1 && !FM().barn, 'no coins, no barn upgrade');
  }
  if (group('RF3')) { console.log('RF3 stand, haul and town');
    await act({ t: 'ranchEnter' }); await dev({ treats: 0, farm: { store: { wheat: 4, pumpkin: 40, egg: 0 } } });
    await act({ t: 'farmStand', good: 'wheat' });
    check(!FM().store.wheat && Math.abs(R().treats - 4) < 0.01, 'the stand pays half price (4 wheat = 4 coins)', 'coins ' + R().treats);
    await act({ t: 'farmLoad' }); const cap = [10, 25, 60, 150, 400, 1200][FM().veh];
    check(sum(FM().cargo) === Math.min(40, cap) && (FM().store.pumpkin || 0) === 40 - Math.min(40, cap), 'loading fills your vehicle from the barn', JSON.stringify(FM().cargo));
    check(errs(await act({ t: 'farmSellTown' })) === 1, 'no selling cargo while you are at the farm');
    const tl = await act({ t: 'ranchLeave' }, 500);
    check(tl.some((x) => /Haul/.test(x.text)), 'leaving the farm with cargo starts the haul from home');
    check(errs(await act({ t: 'travel', to: 0 })) === 1, 'no fast travel with a load');
    check(errs(await act({ t: 'farmSellTown' })) === 1, 'you can only sell cargo at the Capital market');
    await dev({ tpMarket: true }); const c0 = R().treats, n = sum(FM().cargo); await act({ t: 'farmSellTown' }, 500);
    check(sum(FM().cargo) === 0 && R().treats - c0 > n * 220 * 0.95, 'the Capital market pays full price for the load', `+${R().treats - c0} for ${n}`);
    check(me.farmMkt && me.farmMkt.pumpkin < 1, 'selling lowers that good\'s server-wide demand', JSON.stringify(me.farmMkt));
    check(errs(await act({ t: 'farmTrade', n: 1e9 })) + errs(await act({ t: 'farmTrade', n: -3 })) === 2, 'the mine exchange checks your Shards');
  }
  if (group('RF4')) { console.log('RF4 critter farmhands');
    await act({ t: 'ranchEnter' }); await dev({ crits: [{ s: 'meadow_0' }], treats: 50, farm: { store: {} } });
    for (let i = 0; i < 4; i++) if (!FM().plots[i].c) await act({ t: 'farmPlant', i, crop: 'wheat' });
    await dev({ farm: { ripe: true } }); await act({ t: 'ranchAssign', u: crits()[0].u, job: 'field' });
    await wait(21000); await act({ t: 'ranchEnter' }, 600);
    check(sum(FM().store) >= 3, 'a field hand harvests ripe crops into the barn by itself', JSON.stringify(FM().store));
  }

  ws.close();
  if (/Error/.test(srvLog)) { fail++; console.log('❌ server log has errors:\n' + srvLog.split('\n').filter((l) => /Error|error/.test(l)).slice(0, 10).join('\n')); }
  console.log(`\n${pass} passed, ${fail} failed`); finish(fail ? 1 : 0);
})().catch((e) => { console.log('❌ test crashed: ' + e.stack); finish(1); });
