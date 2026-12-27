// Bot test for Prison 3.0 (prison-server.js + the mine hooks in server.js):  npm run test:prison-server
// Momentum targets, Tokens, Token enchants, Mana + Nuke, tomes and runes (soft and hard critical fails), charms, polls,
// and cheating attempts. Throwaway server (temp save, PRISON_TEST=1 for the prisonDev cheat). Port: TEST_PORT (default 4523).
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
const PORT = +process.env.TEST_PORT || 4523;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-prison-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0, srvLog = '';
const check = (ok, name, info = '') => { if (ok) { pass++; console.log('  ✅ ' + name); } else { fail++; console.log('  ❌ ' + name + (info ? '\n     ' + info : '')); } };
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), SAVE_FILE: path.join(TMP, 'world.json'), PRISON_TEST: '1', MINE_V2: '0' } });
srv.stdout.on('data', (d) => (srvLog += d)); srv.stderr.on('data', (d) => (srvLog += d));
const finish = (code) => { try { srv.kill(); } catch {} setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} process.exit(code); }, 300); };

(async () => {
  await wait(2500);
  const ws = new WebSocket(`ws://localhost:${PORT}`);
  let me = null, toasts = [], hits = [], other = [];
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    if (m.t === 'me') {
      me = m.d ? { ...me, ...m } : m;
      for (const k of m.del || []) delete me[k];
    } else if (m.t === 'toast') toasts.push(m); else if (m.t === 'mineHit') hits.push(m); else other.push(m);
  });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  const send = (m) => ws.send(JSON.stringify(m));
  const act = async (m, ms = 350) => { toasts = []; send(m); await wait(ms); return toasts; };
  const errs = (t) => t.filter((x) => x.kind === 'err').length, M = () => me.mine, dev = (o) => act({ t: 'prisonDev', ...o }, 400);
  send({ t: 'signup', user: 'pris' + (Date.now() % 1e6), pass: 'testpass123' }); await wait(2500);
  if (!me) { console.log('❌ the bot could not sign up\n' + srvLog); return finish(1); }
  await act({ t: 'pickPlot', keep: true });

  console.log('P1 momentum and tokens');
  check(M().tok === 0 && M().ixp === 0 && Array.isArray(M().rs) && M().rs.length === 1, 'a new miner has 0 Tokens, 0 Infuser XP and 1 rune socket');
  check(errs(await act({ t: 'nuke', x: 1, y: 1, z: 1 })) === 0, 'nuke outside the mine is ignored');
  await act({ t: 'enterMine' }, 800);
  check(Array.isArray(M().moT) && M().moT.length === 3, 'entering the mine gives you a target block', JSON.stringify(M().moT));
  let T = M().moT; for (let i = 0; i < 5; i++) { hits = []; send({ t: 'mine', x: T[0], y: T[1], z: T[2] }); await wait(900); const h = hits[hits.length - 1]; if (!h) break; T = h.moT; }
  const last = hits[hits.length - 1];
  check(last && last.mo === 5 && last.mohit, 'hitting 5 targets in a row builds a 5 streak', JSON.stringify(last && { mo: last.mo, hit: last.mohit }));
  await act({ t: 'enterMine' }, 400);   /* a fresh look at me */
  check(M().tok > 0 && M().ixp > 0, 'blocks drop Tokens and Infuser XP', `tok ${M().tok} ixp ${M().ixp}`);
  /* a miss: mine some exposed block that is not the target (scan the top layer) */
  const T2 = M().moT; let miss = null; for (let x = 0; x < 12 && !miss; x++) for (let z = 0; z < 12 && !miss; z++) if (x !== T2[0] || z !== T2[2]) miss = [x, 31, z];
  hits = []; send({ t: 'mine', x: miss[0], y: miss[1], z: miss[2] }); await wait(900);
  check(hits.length && hits[hits.length - 1].mo === 0, 'mining a different block resets the streak', JSON.stringify(hits.map((h) => h.mo)));

  console.log('P2 token enchants, mana, nuke');
  check(errs(await act({ t: 'tokenEnchant', key: 'nuke' })) === 1, 'no Tokens, no enchant');
  await dev({ tok: 5000 }); await act({ t: 'tokenEnchant', key: 'nuke' });
  check(M().tench.nuke === 1 && M().tok === 5000 - 150, 'Nuke I costs 150 Tokens', `tok ${M().tok}`);
  check(errs(await act({ t: 'tokenEnchant', key: '__proto__' })) + errs(await act({ t: 'tokenEnchant', key: 'nope' })) === 2, 'unknown Token enchants are refused');
  await dev({ mana: 10 }); const nb = M().moT;
  check(errs(await act({ t: 'nuke', x: nb[0], y: nb[1], z: nb[2] })) === 1, 'no Mana, no nuke');
  await dev({ mana: 500 }); hits = []; await act({ t: 'nuke', x: nb[0], y: nb[1], z: nb[2] }, 600);
  const nh = hits.find((h) => h.proc === 'nuke');
  check(nh && nh.broken.length > 20 && M().mana < 500, 'a nuke spends Mana and blows up a sphere', `${nh && nh.broken.length} blocks, mana ${M().mana}`);
  check(errs(await act({ t: 'nuke', x: -5, y: 0, z: 0 })) + errs(await act({ t: 'nuke', x: 'a' })) >= 1, 'a nuke outside the mine bounds is refused');
  await act({ t: 'charmBuy' }); check(M().charms === 1, 'a Protection Charm costs Tokens');

  console.log('P3 tomes and runes');
  check(errs(await act({ t: 'tomeBuy', id: 'tome1' })) === 1 && !M().runes.length, 'no Infuser XP, no tome');
  await dev({ ixp: 1e6 }); await act({ t: 'tomeBuy', id: 'tome1' });
  check(M().runes.length === 1 && M().ixp === 1e6 - 400 && other.some((x) => x.t === 'runeGot'), 'a Mystery Tome costs 400 Infuser XP and gives a rune', JSON.stringify(M().runes));
  check(errs(await act({ t: 'tomeBuy', id: 'bogus' })) === 1, 'unknown tomes are refused');
  await dev({ runes: [{ id: 'swift', lv: 3, s: 100, cf: 0 }], rs: [null] }); await act({ t: 'runeApply', i: 0, slot: 0 });
  check(M().rs[0] && M().rs[0].id === 'swift' && M().rs[0].lv === 3 && !M().runes.length, 'a 100%-success rune lands in the socket');
  await dev({ runes: [{ id: 'bounty', lv: 2, s: 0, cf: 0 }] }); await act({ t: 'runeApply', i: 0, slot: 0 });
  check(M().rs[0].id === 'swift' && !M().runes.length, 'a failed rune is gone and the pickaxe is untouched');
  await dev({ charms: 1, runes: [{ id: 'bounty', lv: 2, s: 0, cf: 100 }], rule: 'hard' }); await act({ t: 'runeApply', i: 0, slot: 0 });
  check(M().rs[0] && M().rs[0].lv === 3 && M().charms === 0, 'a charm turns a critical fail into a fail (charm used)');
  await dev({ charms: 0, runes: [{ id: 'bounty', lv: 2, s: 0, cf: 100 }], rule: 'soft' }); await act({ t: 'runeApply', i: 0, slot: 0 });
  check(M().rs[0] && M().rs[0].lv === 2, 'SOFT rule: a critical fail takes one level off a socketed rune', JSON.stringify(M().rs));
  await dev({ runes: [{ id: 'bounty', lv: 2, s: 0, cf: 100 }], rule: 'hard' }); await act({ t: 'runeApply', i: 0, slot: 0 });
  check(!M().rs[0], 'HARD rule: a critical fail destroys every socketed rune', JSON.stringify(M().rs));
  await dev({ runes: [{ id: 'swift', lv: 2, s: 100, cf: 0 }], rs: [{ id: 'swift', lv: 4 }] });
  check(errs(await act({ t: 'runeApply', i: 0, slot: 0 })) === 1 && M().runes.length === 1, 'a weaker copy of a socketed rune is refused');
  check(errs(await act({ t: 'runeApply', i: 0, slot: 5 })) + errs(await act({ t: 'runeApply', i: 9, slot: 0 })) + errs(await act({ t: 'runeApply', i: 'x', slot: 0 })) === 3, 'bad sockets and runes are refused');
  const ix0 = M().ixp; await act({ t: 'runeScrap', i: 0 }); check(!M().runes.length && M().ixp > ix0, 'scrapping a rune gives some Infuser XP back');

  console.log('P4 polls');
  const q = (me.polls || []).find((x) => x.id === 'runeRule');
  check(q && !q.closed && q.opts.length === 2 && q.mine === null, 'the rune-rule poll is open', JSON.stringify(me.polls));
  await act({ t: 'pollVote', id: 'runeRule', i: 1 });
  check(me.polls.find((x) => x.id === 'runeRule').mine === 1 && me.polls.find((x) => x.id === 'runeRule').opts[1].n === 1, 'voting counts (and shows your vote)');
  check(errs(await act({ t: 'pollVote', id: 'runeRule', i: 7 })) + errs(await act({ t: 'pollVote', id: 'nope', i: 0 })) === 2, 'bad votes are refused');
  await dev({ rule: 'soft', closePolls: true, tick: true });
  const q2 = me.polls.find((x) => x.id === 'runeRule');
  check(q2.closed && q2.win === 1 && me.runeRule === 'hard', 'when the poll closes, the winning rule is applied', JSON.stringify({ closed: q2.closed, win: q2.win, rule: me.runeRule }));

  ws.close();
  if (/Error/.test(srvLog)) { fail++; console.log('❌ server log has errors:\n' + srvLog.split('\n').filter((l) => /Error|error/.test(l)).slice(0, 10).join('\n')); }
  console.log(`\n${pass} passed, ${fail} failed`); finish(fail ? 1 : 0);
})().catch((e) => { console.log('❌ test crashed: ' + e.stack); finish(1); });
