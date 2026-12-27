'use strict';
// FUN-H theme decisions (WAYS): pure rules, old floors keep their income, and the live padWay flow on a throwaway server.
// Run: node scripts/test-ways.js   (port WAYS_TEST_PORT, default 4824; never touches the real save)
const { spawn } = require('child_process'); const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const ROOT = path.join(__dirname, '..'), WebSocket = require(path.join(ROOT, 'node_modules', 'ws')), PADS = require(path.join(ROOT, 'shared', 'pads.js'));
const PORT = +(process.env.WAYS_TEST_PORT || 4824), wait = (ms) => new Promise((r) => setTimeout(r, ms));
let ok = 0, bad = 0;
const check = async (n, fn) => { try { await fn(); ok++; console.log('  ✓ ' + n); } catch (e) { bad++; console.error('  ✗ ' + n + ': ' + e.message); } };
const all = (f) => PADS.THEMES[PADS.floorMeta(f).themeId].pads.map((p) => p.id);
(async () => {
  await check('all ten themes ask a different question with two options, texts fit the pads, looks differ', () => {
    const asks = new Set(), names = new Set();
    for (const t of PADS.THEME_ORDER) {
      const W = PADS.WAYS[t]; assert(W && W.a && W.b, t); asks.add(W.ask); names.add(W.a.name); names.add(W.b.name);
      assert(('CHOICE · ' + W.a.name).length <= 28 && ('CHOICE · ' + W.b.name).length <= 28, t + ' name too long');
      assert(W.a.short.length <= 37 && W.b.short.length <= 37, t + ' short text too long');
      const op = PADS.THEMES[t].pads.filter((p) => p.group === 'opening');
      assert.strictEqual(PADS.wayOfPad(op[0], t), 'a'); assert.strictEqual(PADS.wayOfPad(op[1], t), 'b');
      assert(Math.abs(W.a.look.rate - W.b.look.rate) >= 0.5 || W.a.look.size / W.b.look.size > 1.4, t + ' looks alike');
      for (const k of ['a', 'b']) for (const c of [0, W[k].max]) { const v = W[k].base + W[k].per * c; assert(v >= 0.97 && v <= 1.161, `${t}.${k} ${v}`); }
    }
    assert.strictEqual(asks.size, 10); assert.strictEqual(names.size, 20);
  });
  await check('both options are viable: each wins somewhere, averages within 15%', () => {
    const sim = require('./sim-pads-ways.js');
    for (const t in sim) { const o = sim[t], r = o.avgA / o.avgB; assert(o.aWins && o.bWins, t + ' has a dominant option'); assert(r < 1.15 && r > 1 / 1.15, `${t} ${r}`); }
  });
  await check('floors without a way keep exactly their old income; Cold Spill feeds both neighbours', () => {
    const pr = { floors: {} }; for (let f = 0; f < 12; f++) pr.floors[f] = { owned: all(f), focus: 'steady' };
    for (let f = 0; f < 12; f++) assert.strictEqual(PADS.focusMult(pr, f), 1.4);
    pr.floors[4].way = 'a';
    assert.strictEqual(+PADS.focusMult(pr, 3).toFixed(4), +(1.4 * 1.03).toFixed(4)); assert.strictEqual(+PADS.focusMult(pr, 5).toFixed(4), +(1.4 * 1.03).toFixed(4));
    assert.strictEqual(+PADS.focusMult(pr, 4).toFixed(4), +(1.4 * 0.98).toFixed(4)); pr.floors[4].way = 'zzz'; assert.strictEqual(PADS.wayOf(pr, 4), null);
  });
  await check('saves: old floors get no way, a picked way survives load and prestige, Auto-Build repeats it, Turbo Elevator halves the price', () => {
    process.env.PADS_PROTO = '1'; let last = null, half = 1;
    const srvPads = require('../pads-server.js')({ G: require('../shared/game.js'), send: (_, m) => { last = m; }, err: () => {}, toast: () => {}, meState: () => ({ t: 'me' }), getRefocusMult: () => half });
    const p = { cash: 1e12, padProto: { ...PADS.newProto(Date.now()), autoBuild: true, autoBuildOn: true, unlockedFloors: 7 } }; const s = { p, inPads: true };
    for (let f = 0; f < 7; f++) p.padProto.floors[f] = { owned: all(f), focus: 'steady' };
    const before = srvPads.ensure(p) || srvPads.incomeOf(p); p.padProto.floors[1].way = 'b'; p.padProto.floors[2].way = 'junk'; srvPads.ensure(p);
    assert.strictEqual(p.padProto.floors[0].way, undefined); assert.strictEqual(p.padProto.floors[1].way, 'b'); assert.strictEqual(p.padProto.floors[2].way, undefined); assert(srvPads.incomeOf(p) >= before);
    srvPads.handlers.padSync(s); const full = last.refocusCost; half = 0.5; srvPads.handlers.padSync(s); assert(Math.abs(last.refocusCost / full - 0.5) < 0.01);
    srvPads.handlers.padPrestige(s, {}); assert.strictEqual(p.padProto.prestige, 1); assert.deepStrictEqual(p.padProto.prevWays, { 1: 'b' });
    p.cash = 1e12; for (let i = 0; i < 40; i++) srvPads.handlers.padAutoStep(s);
    assert(p.padProto.floors[1].owned.length > 5); assert.strictEqual(p.padProto.floors[0].way, undefined, 'Auto-Build never invents a way'); assert.strictEqual(p.padProto.floors[1].way, 'b');
  });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-ways-'));
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, PORT: String(PORT), SAVE_FILE: path.join(tmp, 'w.json'), PADS_PROTO: '1' } });
  try {
    await wait(3000);
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}`), q = [], send = (m) => ws.send(JSON.stringify(m)); ws.on('message', (r) => q.push(JSON.parse(r)));
    await new Promise((r) => ws.on('open', r));
    const next = async (pred, ms = 5000) => { const t0 = Date.now(); for (;;) { const i = q.findIndex(pred); if (i >= 0) return q.splice(0, i + 1)[i]; if (Date.now() - t0 > ms) throw new Error('timeout'); await wait(20); } };
    send({ t: 'signup', user: 'wayTester', pass: 'testpass123' }); await next((m) => m.t === 'me'); send({ t: 'padEnter' }); await next((m) => m.t === 'padState');
    const buy = async (id) => {
      const p = PADS.padById(id, 'foundry'); send({ t: 'padMove', x: p.pos[0], z: p.pos[1] });
      for (let i = 0; i < 60; i++) { q.length = 0; send({ t: 'padBuy', id }); const m = await next((x) => x.t === 'padGot' || (x.t === 'toast' && x.kind === 'err')); if (m.t === 'padGot') return m; await wait(1000); } throw new Error('never affordable ' + id);
    };
    for (const id of ['dropper1', 'belt1', 'collector']) await buy(id);
    await check('no way before a CHOICE pad is built; padWay is refused', async () => {
      send({ t: 'padWay', way: 'a' }); assert(/CHOICE/.test((await next((m) => m.t === 'toast' && m.kind === 'err')).text));
    });
    await check('the first CHOICE pad decides; the second does not change it', async () => {
      const g = await buy('furnace'); assert.strictEqual(g.way, 'b'); assert.strictEqual(g.floorSummaries[0].way, 'b'); assert(g.wayNow.a > 1 && g.wayNow.b > 1);
      assert.strictEqual((await buy('dropper2')).way, 'b');
    });
    await check('switching costs refocusCost and is validated', async () => {
      send({ t: 'padWay', way: 'x' }); assert(/Unknown/.test((await next((m) => m.t === 'toast' && m.kind === 'err')).text));
      send({ t: 'padSync' }); let ps = await next((m) => m.t === 'padState'); const t0 = Date.now();
      while (ps.cash < ps.refocusCost && Date.now() - t0 < 90000) { await wait(1000); q.length = 0; send({ t: 'padSync' }); ps = await next((m) => m.t === 'padState'); }
      send({ t: 'padWay', way: 'a' }); const p2 = await next((m) => m.t === 'padState' && m.waySet); assert.strictEqual(p2.way, 'a'); assert(p2.cash < ps.cash - ps.refocusCost * 0.5, `${ps.cash} -> ${p2.cash}`);
    });
    ws.close();
  } finally { srv.kill(); await wait(300); }
  console.log(`\nWays tests: ${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})();
