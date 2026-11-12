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
  if (group('RS2')) { console.log('RS2 jobs');
    await dev({ crits: Array(5).fill({ s: 'meadow_0' }), treats: 0 }); const [a, b, c, d] = crits().map((x) => x.u);
    const ips = (l) => (lines.find((x) => x[0] === l.f && x[1] === l.slot) || [])[2] || 0;
    await act({ t: 'lineIncome' }, 500); const before = ips(L[1]);
    await act({ t: 'ranchAssign', u: a, f: L[0].f, slot: L[0].slot });
    check(crits().find((x) => x.u === a).job && crits().find((x) => x.u === a).job.slot === L[0].slot, 'a critter takes a job on a line');
    await act({ t: 'ranchAssign', u: b, f: L[0].f, slot: L[0].slot });
    check(crits().find((x) => x.u === b).job && !crits().find((x) => x.u === a).job, 'a second critter on the same line swaps the first one off');
    await act({ t: 'ranchAssign', u: a, f: L[1].f, slot: L[1].slot }); await act({ t: 'ranchAssign', u: c, f: L[2].f, slot: L[2].slot });
    check(errs(await act({ t: 'ranchAssign', u: d, f: L[3].f, slot: L[3].slot })) === 1 && !crits().find((x) => x.u === d).job, 'only 3 workers without Work Permits');
    check(errs(await act({ t: 'ranchAssign', u: d, f: 0, slot: 9 })) + errs(await act({ t: 'ranchAssign', u: d, f: 99, slot: 0 })) + errs(await act({ t: 'ranchAssign', u: d, f: 0, slot: 'x' })) === 3, 'lines that do not exist are refused');
    check(errs(await act({ t: 'ranchAssign', u: 9999, f: L[3].f, slot: L[3].slot })) === 1, 'a critter you do not own is refused');
    await act({ t: 'ranchAssign', u: b, f: null });
    check(!crits().find((x) => x.u === b).job, 'f: null takes a critter off its job');
    await act({ t: 'lineIncome' }, 500); const withC = ips(L[1]), without = before;
    check(withC > 0 && without > 0 && Math.abs(withC / without - 1.05) < 0.02, 'a worker raises its line income (+5% for a common Meadow critter)', `${withC} vs ${without}`);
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
    await act({ t: 'ranchAssign', u: b, f: L[0].f, slot: L[0].slot });
    check(errs(await act({ t: 'ranchRelease', u: b })) === 1, 'a working critter cannot be released');
    await act({ t: 'ranchRelease', u: a });
    check(crits().length === 2 && Math.abs(R().treats - 10) < 0.5, 'release pays 25% of its egg (10 Treats for Meadow)', 'treats ' + R().treats);
  }

  ws.close();
  if (/Error/.test(srvLog)) { fail++; console.log('❌ server log has errors:\n' + srvLog.split('\n').filter((l) => /Error|error/.test(l)).slice(0, 10).join('\n')); }
  console.log(`\n${pass} passed, ${fail} failed`); finish(fail ? 1 : 0);
})().catch((e) => { console.log('❌ test crashed: ' + e.stack); finish(1); });
