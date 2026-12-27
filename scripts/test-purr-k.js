// node scripts/test-purr-k.js  — Purr Tycoon S3+ (claude-k): engine unit tests + a live ws bot on a throwaway server/save.
// TEST_PORT (default 4642). Never touches the real save.
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawn } = require('node:child_process');
const WebSocket = require('ws');
const P = require('../shared/purr.js');
const G = require('../shared/game.js');
let passed = 0; const ok = (c, msg) => { assert.ok(c, msg); passed++; };

// ---- S3 engine ----
{
  const r = P.newPurr(0);
  ok(P.levelOf(0) === 0 && P.levelOf(1e12) === 1 && P.levelOf(7.99e12) === 1 && P.levelOf(8e12) === 2 && P.levelOf(1e15) === 10, 'cube-root levels');
  r.e = r.er = 27e12; r.b = 5e9; r.n = [50, 20]; r.u = ['t0_0', 'p0']; r.a = ['o0_1'];
  ok(P.pendingLv(r) === 3, 'pending 3');
  ok(P.prestigeMult(r) === 1, 'no mult before levels');
  ok(P.ascend(r, 1000) === 3 && r.pl === 3 && r.gh === 3 && r.asc === 1 && r.b === 0 && r.er === 0 && r.e === 27e12, 'ascend resets run, keeps all-time');
  ok(r.n.length === 0 && r.u.length === 0 && r.a.length === 1, 'units/upgrades reset, achievements kept');
  ok(P.ascend(r, 2000) === 0, 'no double ascend');
  ok(P.prestigeMult(r) === 1, 'potency 0 without Ninth Life');
  r.at = ['a0']; ok(Math.abs(P.prestigeMult(r) - 1.003) < 1e-12, 'a0: 3 levels × 1% × 10%');
  ok(P.canNode(r, 'a1') && !P.canNode(r, 'a2') && !P.canNode(r, 'a0'), 'tree prereqs');
  r.at.push('s1', 'k1'); r.sl = ['p0']; r.u = ['p0', 't0_0']; r.e = 64e12;
  P.ascend(r, 3000); ok(r.u.join() === 'p0' && r.n[0] === 10 && r.n[1] === 5, 'keepsake kept + starter kit');
  r.n = [10, 5]; const b0 = P.basePps(r); r.aura = 'plenty'; ok(Math.abs(P.basePps(r) / b0 - 1.1) < 1e-9, 'plenty aura +10%');
  r.at.push('o1', 'g1'); ok(Math.abs(P.offBonus(r) - 0.1) < 1e-12 && Math.abs(P.goldLife(r) / P.GOLD.life - 1.05) < 1e-9, 'offline + gold nodes');
  const g = P.goldGap(() => 0, r); ok(Math.abs(g - P.GOLD.min / 1.05) < 1e-6, 'gold gap shorter');
  ok(G.purrTowerMult({ purr: { pl: 9 } }) === 1 && Math.abs(G.purrTowerMult({ purr: { pl: 25 } }) - 1.01) < 1e-12 && G.purrTowerMult({ purrPl: 1e6 }) === 1.2, 'tower bonus capped');   // FUN-D raised the cap to 20%
  const rr = P.newPurr(0); rr.n = [1]; rr.er = 1e12; ok(P.available(rr, 'g0'), 'glob upgrades use the run total'); rr.er = 0; rr.e = 1e12; ok(!P.available(rr, 'g0'), '...not all-time');
}

// ---- S4 engine ----
{
  const r = P.newPurr(0); r.n = [0, 20, 1, 1, 1, 1, 1, 1]; r.t = 10;
  ok(!P.crate(r).includes('rs0'), 'lab closed without breeds');
  r.u = ['b2', 'b3', 'b4', 'b5', 'b6', 'b7']; ok(P.crate(r).includes('rs0') && !P.available(r, 'rs1'), 'lab opens with 6 breeds, one step at a time');
  const a0 = P.unitMult(r, 1); r.u.push('rs0'); ok(P.unitMult(r, 1) === a0 * 2, 'rs0 doubles Alley Cats');
  r.rt = 1000; ok(!P.available(r, 'rs1'), 'lab timer'); r.t = 1000; ok(P.available(r, 'rs1'), 'timer over');
  ok(P.researchMs(r) === 30 * 60e3, '30 min'); r.at = ['q1']; ok(P.researchMs(r) === 3 * 60e3, 'Quick Study 3 min');
  ok(P.stage(r, 0) === 0, 'stage 0'); r.u.push('rs1', 'rs2'); ok(P.stage(r, 0) === 1, 'stage 1 after Meow-thos');
  r.sp = 500; ok(P.stage(r, 100) === 0 && P.stage(r, 600) === 1, 'spray pacifies until r.sp');
  r.u.push('rs3', 'rs4', 'rs5', 'rs6'); ok(P.stage(r, 600) === 3 && P.available(r, 'cone'), 'stage 3 + cone');
  const g0 = P.globalMult(r); r.u.push('cone'); ok(P.stage(r, 600) === 0 && Math.abs(P.globalMult(r) / g0 - 0.95) < 1e-12, 'cone: calm, -5%');
  r.u.pop(); r.gr = Array(12).fill(0); r.b = 0; r.e = 0; r.er = 0; const base = P.basePps(r); r.t = 0; P.settle(r, 1000);
  ok(Math.abs(r.b / base - 0.4) < 1e-9 && Math.abs(P.gremStomach(r) / base - 7.2) < 1e-9, '12 gremlins: 40% kept, 7.2x digested');
  const got = P.popGrem(r, 0); ok(Math.abs(got / base - 0.66) < 1e-9 && r.gr.length === 11 && r.grp === 1, 'pop returns 1.1x');
  ok(P.popGrem(r, 99) === -1, 'bad index');
  ok(P.rollGold(() => 0.99, true) === 'frenzy' && P.rollGold(() => 0.3, true) === 'hissy' && P.rollGold(() => 0.5, false) === 'zoomies', 'red / golden rolls');
  r.spn = 0; const c1 = P.sprayCost(r); r.spn = 1; ok(P.sprayCost(r) === Math.ceil(P.basePps(r) * 1800 * 2) && c1 > 0, 'spray cost doubles');
  r.e = 0; const left = P.gremStomach(r); r.e = 1e12 - left * 1.1 + 1; ok(P.ascend(r, 2000) === 1 && r.gr.length === 0 && r.rt === 0, 'ascend pops gremlins into all-time');
}

// ---- S5 engine ----
{
  const r = P.newPurr(0); r.n = [10, 10, 0, 1, 1, 0, 1, 4];
  P.settle(r, 5); ok(!r.tt, 'no tuna before 1e9 all-time'); r.e = 1e9; P.settle(r, 10); ok(r.tt === 10, 'tuna starts');
  P.settle(r, 10 + P.TUNA.ms * 3 + 5); ok(r.tc === 3 && r.tt === 10 + P.TUNA.ms * 3, 'one can per real day, also across long gaps');
  const b = P.unitEachPps(r, 1); r.lv = [0, 4]; ok(Math.abs(P.unitEachPps(r, 1) / b - 1.04) < 1e-9, '+1% per level');
  ok(!P.miniOpen(r, 'spell')); r.lv[7] = 1; ok(P.miniOpen(r, 'spell') && P.maxMana(r) === 10 + 4 + 2, 'spellbook + max mana');
  r.sb = { m: 16, t: 0 }; ok(P.cast(r, 'red', 0) && Math.abs(r.sb.m - (16 - 14)) < 1e-9 && !P.cast(r, 'red', 0), 'cast spends mana'); ok(Math.abs(P.manaAt(r, 6000) - 3) < 1e-9, 'mana regen 1 / 6 s');
  r.lv[6] = 1; const b0 = P.basePps(r), c0 = P.ppc(r, 0); r.pa = ['nap', '', 'pounce'];
  ok(Math.abs(P.basePps(r) / b0 - 1.15 * 0.99) < 1e-9 && Math.abs(P.ppc(r, 0) / c0 - 0.9 * 1.1) < 1e-6, 'pantheon slots weigh 100% / 25%');
  r.pa = ['chaos', '', '']; P.onSold(r, 50, 0); ok(Math.abs(P.chaosMult(r, 5000) - 1.5) < 1e-9 && P.chaosMult(r, 11000) === 1, 'chaos +1% per unit sold for 10 s');
  r.pa = ['zoom', '', '']; r.bf = []; P.addBuff(r, 'zoomies', 0); ok(r.bf[0][1] === Math.round(77e3 * 1.2), 'zoomies lasts 20% longer');
  r.lv[4] = 2; ok(P.gardenSize(r) === 3, '3x3 garden at Farm level 2'); r.gn = [['nip', 0], ['nip', 0], null]; r.t = 15 * 60e3; const g0 = P.globalMult(r); r.t = 1;
  ok(Math.abs(g0 / P.globalMult(r) - 1.02) < 1e-9, '2 ripe catnip +2%'); r.gn = [['nip', 0], ['silver', 0]]; ok(P.nearRipe(r, 1, 'nip', 16 * 60e3) && !P.nearRipe(r, 1, 'nip', 5), 'mutation neighbours');
  r.mk.b = 2; ok(Math.abs(P.mkFee(r) - 0.2 * 0.9025) < 1e-12 && P.mkCap(r) === 10, 'market fee and cap');
}

// ---- S6 engine ----
{
  ok(P.UNITS.length === 20 && P.UP.t19_6 && P.ACH_BY.o19_100, 'units 9-20 with tier upgrades and achievements');
  const r = P.newPurr(0); r.n = [5];
  const g0 = P.globalMult(r); r.tr = ['xmas0', 'spooky1']; r.sc = 3; ok(Math.abs(P.globalMult(r) / g0 - 1.04 * 1.09) < 1e-9, 'treats +2%, Santa +3%');
  ok(P.dropTreat(r, 0, () => 0, 'dot') === '', 'no drops without a season'); r.ss = ['easter', 1000];
  const id = P.dropTreat(r, 5, () => 0, 'dot'); ok(id === 'easter0' && r.tr.includes('easter0'), 'easter drop'); ok(P.dropTreat(r, 5, () => 0.99, 'dot') === '', 'drop chance');
  ok(P.dropTreat(r, 5000, () => 0, 'dot') === '', 'season over'); r.ss = ['spooky', 1e9]; ok(P.dropTreat(r, 5, () => 0.3, 'grem').startsWith('spooky') && P.dropTreat(r, 5, () => 0.3, 'dot') === '', 'gremlins drop spooky treats');
  const u0 = P.unitEachPps(r, 0); r.fo = ['fx0']; ok(Math.abs(P.unitEachPps(r, 0) / u0 - 1.07) < 1e-9, 'unit fortune +7%');
  r.a = ['o0_1', 'sh_pets']; ok(Math.abs(P.affection(r) - 0.04) < 1e-12, 'shadow achievements give no Affection');
  ok(P.santaCost(0) === 1e6 && P.SANTA.length === 14, 'santa');
}

// ---- live server ----
async function live() {
  const port = +(process.env.TEST_PORT || 4642);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'purr-k-'));
  let log = '';
  const srv = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, PORT: String(port), SAVE_FILE: path.join(tmp, 'save.json'), DEV_CASH: '1e16', DEV_PURR_E: '1e21', PURR_DOT_MS: '1500', PURR_TUNA_MS: '400', PURR_FORT_CHANCE: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  srv.stdout.on('data', (d) => (log += d)); srv.stderr.on('data', (d) => (log += d));
  await new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('start timeout\n' + log)), 15000);
    srv.stdout.on('data', (d) => { if (String(d).includes(String(port))) { clearTimeout(t); res(); } }); srv.on('exit', (c) => rej(new Error('exit ' + c + '\n' + log))); });
  const ws = new WebSocket(`ws://127.0.0.1:${port}`); const queue = []; let waiter = null;
  ws.on('message', (b) => { const m = JSON.parse(String(b)); if (waiter) { const w = waiter; waiter = null; w(m); } else queue.push(m); });
  const next = () => (queue.length ? Promise.resolve(queue.shift()) : new Promise((r) => { waiter = r; }));
  const until = async (pred, label, ms = 6000) => { const end = Date.now() + ms;
    while (Date.now() < end) { const m = await Promise.race([next(), new Promise((r) => setTimeout(() => r(null), end - Date.now()))]); if (m && pred(m)) return m; } throw new Error('timeout ' + label); };
  const tx = (m) => ws.send(JSON.stringify(m)); let lastFort = null; ws.on('message', (b) => { const x = JSON.parse(String(b)); if (x.t === 'purrFort') lastFort = x.id; if (x.t === 'purrDotOn') lastDot = x.dot; if (x.t === 'purrDotOff') lastDot = null; }); let lastDot = null;
  const purr = async (m, label) => { tx(m); return until((x) => x.t === 'purr' || (x.t === 'toast' && x.kind === 'err'), label); };
  global.__k = { tx, until, purr };
  try {
    await new Promise((r) => ws.on('open', r));
    tx({ t: 'signup', user: 'purrk' + (Date.now() % 1e5), pass: 'pass1234' }); await until((m) => m.t === 'me', 'me'); tx({ t: 'pickPlot', keep: true });
    let m = await purr({ t: 'purrOpen' }, 'open'); ok(m.t === 'purr' && m.r.e >= 1e21 && m.r.pl === 0, 'open with DEV_PURR_E');
    m = await purr({ t: 'purrBuy', u: 0, k: 100 }, 'buy'); ok(m.t === 'purr' && m.r.n[0] === 100, 'buy');
    m = await purr({ t: 'purrUp', id: 't0_0' }, 'up'); ok(m.t === 'purr' && m.r.u.includes('t0_0'), 'up');
    m = await purr({ t: 'purrNode', id: 'a0' }, 'node0'); ok(m.t === 'toast', 'node needs hairballs');
    m = await purr({ t: 'purrAscend' }, 'asc-noconfirm').catch(() => null); ok(m === null, 'ascend without ok ignored');
    m = await purr({ t: 'purrAscend', ok: true }, 'asc'); ok(m.t === 'purr' && m.asc === 1000 && m.r.pl === 1000 && m.r.gh === 1000 && m.r.n.length === 0, 'ascend +1000');
    m = await purr({ t: 'purrAscend', ok: true }, 'asc2'); ok(m.t === 'toast', 'no second ascend');
    m = await purr({ t: 'purrNode', id: 'a1' }, 'a1 early'); ok(m.t === 'toast', 'prereq enforced');
    for (const id of ['a0', 'a1', 'o1']) { m = await purr({ t: 'purrNode', id }, id); ok(m.t === 'purr' && m.r.at.includes(id), 'node ' + id); }
    ok(m.r.gh === 993, 'hairball math 1000-1-3-3');
    m = await purr({ t: 'purrNode', id: 'a4' }, 'a4 poor'); ok(m.t === 'toast', 'unreachable star');
    m = await purr({ t: 'purrSlot', i: 0, id: 'p0' }, 'slot locked'); ok(m.t === 'toast', 'slot needs node');
    m = await purr({ t: 'purrAura', id: 'paw' }, 'aura locked'); ok(m.t === 'toast', 'aura needs shrine');
    tx({ t: 'purrPet', n: 3, seq: 1 }); m = await until((x) => x.t === 'purrSync' || x.t === 'purr', 'pet'); ok(m.er > 0 || m.r, 'pet syncs er');
    tx({ t: 'purrBuyAll' }); m = await until((x) => x.t === 'purr' || (x.t === 'toast' && x.kind === 'err'), 'buyall', 1500).catch(() => null); ok(m === null, 'buy all locked without m1');
    for (const id of ['m1', 's1', 'b1']) { m = await purr({ t: 'purrNode', id }, id); ok(m.t === 'purr' && m.r.at.includes(id), 'node ' + id); }
    m = await purr({ t: 'purrBuy', u: 0, k: 100 }, 'rebuy'); m = await purr({ t: 'purrBuy', u: 1, k: 10 }, 'rebuy1');
    tx({ t: 'purrBuyAll' }); m = await until((x) => (x.t === 'purr' && x.up === 'all'), 'buyall'); ok(m.k >= 3 && m.r.u.includes('t0_0'), 'buy all bought ' + m.k);
    m = await purr({ t: 'purrSlot', i: 0, id: 't0_0' }, 'slot'); ok(m.t === 'purr' && m.r.sl[0] === 't0_0', 'slot set');
    m = await purr({ t: 'purrSlot', i: 1, id: 't0_0' }, 'slot2'); ok(m.t === 'toast', 'only 1 slot');
    m = await purr({ t: 'purrSlot', i: 0, id: 'g3' }, 'slot unowned'); ok(m.t === 'toast', 'slot needs owned upgrade');
    m = await purr({ t: 'purrAura', id: 'paw' }, 'aura'); ok(m.t === 'purr' && m.r.aura === 'paw' && m.r.n[1] === 10, 'first aura free');
    m = await purr({ t: 'purrAura', id: 'plenty' }, 'aura2'); ok(m.t === 'purr' && m.r.aura === 'plenty' && m.r.n[1] === 9, 'switch costs top unit');
    tx({ t: 'purrNode', id: '__proto__' }); tx({ t: 'purrSlot', i: 'x', id: {} }); tx({ t: 'purrAura', id: 7 });
    tx({ t: 'purrBuy', u: 0, k: 1 }); m = await until((x) => x.t === 'purr' && x.buy === 0, 'alive'); ok(true, 'server alive after junk');
    // S4 live
    for (const [u, k] of [[1, 10], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [7, 1]]) { tx({ t: 'purrBuy', u, k }); await until((x) => x.t === 'purr' && x.buy === u, 'buy ' + u); }
    for (const id of ['b2', 'b3', 'b4', 'b5', 'b6', 'b7']) { m = await purr({ t: 'purrUp', id }, id); ok(m.t === 'purr', 'breed ' + id); }
    m = await purr({ t: 'purrUp', id: 'rs0' }, 'rs0'); ok(m.t === 'purr' && m.r.rt > Date.now() + 25 * 60e3, 'rs0 sets the 30 min lab timer');
    m = await purr({ t: 'purrUp', id: 'rs1' }, 'rs1'); ok(m.t === 'toast', 'rs1 waits for the lab');
    m = await purr({ t: 'purrSpray' }, 'spray'); ok(m.t === 'toast', 'spray needs the pact');
    tx({ t: 'purrPop', i: 0 }); tx({ t: 'purrPop', i: 'x' }); tx({ t: 'purrPop', i: -5 });
    tx({ t: 'purrBuy', u: 0, k: 1 }); m = await until((x) => x.t === 'purr' && x.buy === 0, 'alive2'); ok(Array.isArray(m.r.gr) && m.r.gr.length === 0, 'pop with no gremlins ignored');
    // S5 live
    await new Promise((res) => setTimeout(res, 2200));
    tx({ t: 'purrBuy', u: 0, k: 1 }); m = await until((x) => x.t === 'purr' && x.buy === 0, 'tuna'); ok(m.r.tc >= 4 && Array.isArray(m.mkt) && m.mkt.length === P.GOODS.length, 'tuna cans grew: ' + m.r.tc);
    m = await purr({ t: 'purrCast', id: 'conj' }, 'cast locked').catch(() => null); ok(m === null, 'spell locked before level');
    tx({ t: 'purrBuy', u: 7, k: 100 }); await until((x) => x.t === 'purr' && x.buy === 7, 'factories');
    for (const u of [7, 6, 4, 3]) { m = await purr({ t: 'purrLevel', u }, 'lv' + u); ok(m.t === 'purr' && m.r.lv[u] === 1, 'level ' + u); }
    m = await purr({ t: 'purrLevel', u: 99 }, 'lv bad').catch(() => null); ok(m === null, 'bad unit ignored');
    ok(m === null && true); m = await purr({ t: 'purrCast', id: 'conj' }, 'conj'); ok(m.t === 'purr' && m.cast.gain > 0, 'conjure purrs');
    tx({ t: 'purrCast', id: 'red' }); m = await until((x) => x.t === 'purrDotOn', 'red spell dot'); ok(!m.dot.red, 'Summon the Red Dot spawns a golden dot');
    m = await until((x) => x.t === 'purr' && x.cast, 'cast reply'); ok(m.r.sb.m < 10, 'mana spent: ' + m.r.sb.m);
    m = await purr({ t: 'purrGod', i: 0, id: 'nap' }, 'god'); ok(m.t === 'purr' && m.r.pa[0] === 'nap', 'god slotted');
    m = await purr({ t: 'purrGod', i: 2, id: 'nap' }, 'god move'); ok(m.r.pa[0] === '' && m.r.pa[2] === 'nap', 'a spirit sits in one slot');
    m = await purr({ t: 'purrPlant', c: 0, id: 'nip' }, 'plant'); ok(m.t === 'purr' && m.r.gn[0][0] === 'nip', 'planted');
    m = await purr({ t: 'purrPlant', c: 0, id: 'gold' }, 'plant taken').catch(() => null); ok(m === null, 'occupied cell ignored');
    m = await purr({ t: 'purrPlant', c: 1, id: 'gold' }, 'gold seed'); ok(m.t === 'toast', 'gold needs the seed');
    m = await purr({ t: 'purrPlant', c: 99, id: 'nip' }, 'cell oob').catch(() => null); ok(m === null, 'out of garden ignored');
    m = await purr({ t: 'purrPlant', c: 0, id: '' }, 'pull'); ok(m.t === 'purr' && !m.r.gn[0], 'pulled unripe');
    m = await purr({ t: 'purrMk', g: 2, k: 1 }, 'mk buy'); ok(m.t === 'purr' && m.r.mk.h[2] === 1, 'bought fish');
    m = await purr({ t: 'purrMk', g: 2, k: 999 }, 'mk cap'); ok(m.t === 'toast', 'warehouse cap');
    const b0 = m.r ? m.r.b : 0; m = await purr({ t: 'purrMk', g: 2, k: -1000000000 }, 'mk sell'); ok(m.t === 'purr' && m.r.mk.h[2] === 0, 'sold fish');
    m = await purr({ t: 'purrBroker' }, 'broker'); ok(m.t === 'purr' && m.r.mk.b === 1, 'broker hired');
    // S6 live
    m = await purr({ t: 'purrSeason', id: 'xmas' }, 'season locked'); ok(m.t === 'toast', 'season needs Calendar Scratcher');
    for (const id of ['g1', 'c1', 'f1']) { m = await purr({ t: 'purrNode', id }, id); ok(m.t === 'purr' && m.r.at.includes(id), 'node ' + id); }
    m = await purr({ t: 'purrSeason', id: 'nope' }, 'bad season').catch(() => null); ok(m === null, 'bad season ignored');
    m = await purr({ t: 'purrSeason', id: 'xmas' }, 'xmas'); ok(m.t === 'purr' && m.r.ss[0] === 'xmas' && m.r.ss[1] > Date.now() + 23 * 3600e3, 'christmas for 24 h');
    m = await purr({ t: 'purrSanta' }, 'santa'); ok(m.t === 'purr' && m.r.sc === 1, 'santa level 1');
    for (let i = 0; i < 30 && !lastFort; i++) await new Promise((res) => setTimeout(res, 200)); const fid = lastFort; ok(!!fid, 'a fortune headline appeared');
    m = await purr({ t: 'purrFortune', id: 'fg_wrong' }, 'bad fortune'); ok(m.t === 'toast', 'wrong fortune id refused');
    tx({ t: 'purrFortune', id: fid }); m = await until((x) => (x.t === 'purr' && x.fortune) || (x.t === 'toast' && x.kind === 'err'), 'fortune claim');
    ok(m.t === 'purr' && m.r.fo.includes(fid), 'fortune claimed: ' + fid);
    for (let i = 0; i < 100 && !(lastDot && lastDot.until > Date.now() + 1000); i++) await new Promise((res) => setTimeout(res, 200)); await new Promise((res) => setTimeout(res, 300)); tx({ t: 'purrDot', id: lastDot.id });
    m = await until((x) => (x.t === 'purr' && x.gold) || (x.t === 'toast' && x.kind === 'err'), 'xmas dot'); ok(m.t === 'purr' && m.gold.mouse > 0, 'reindeer mouse with every christmas dot');
    m = await purr({ t: 'purrSeason', id: '' }, 'end season'); ok(m.t === 'purr' && !m.r.ss, 'season ended');
    m = await purr({ t: 'purrSell', u: 0, k: -1 }, 'sell'); ok(m.t === 'purr' && m.r.sold > 0, 'sold counted');
    if (process.env.K_EXTRA) await require(process.env.K_EXTRA)(global.__k, ok, P);
  } finally { ws.close(); srv.kill(); }
}
live().then(() => { console.log(`test-purr-k: ${passed} checks passed`); process.exit(0); }, (e) => { console.error(e); process.exit(1); });
