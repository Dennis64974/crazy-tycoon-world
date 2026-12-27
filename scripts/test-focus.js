'use strict';
// FUN-C Floor Focus tests (2026-12-22 @fun-c): pure rules in shared/pads.js + live padFocus on a throwaway server.
// Run: node scripts/test-focus.js   (port FOCUS_TEST_PORT, default 4772; never touches the real save)
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const assert = require('assert');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
const PADS = require(path.join(ROOT, 'shared', 'pads.js'));
const PORT = +(process.env.FOCUS_TEST_PORT || 4772);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0, failed = 0;
async function check(name, fn) {
  try { await fn(); console.log('  ✓ ' + name); passed++; } catch (e) { console.error('  ✗ ' + name + ': ' + e.message); failed++; }
}

function connectBot() {
  return new Promise((res, rej) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
    const q = [], waiters = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      const i = waiters.findIndex((w) => w.pred(m));
      if (i >= 0) { const w = waiters.splice(i, 1)[0]; clearTimeout(w.tm); w.res(m); } else q.push(m);
    });
    ws.on('open', () => res({
      send: (m) => ws.send(JSON.stringify(m)),
      next: (pred, ms = 4000) => {
        const idx = q.findIndex(pred);
        if (idx >= 0) return Promise.resolve(q.splice(idx, 1)[0]);
        return new Promise((r, j) => { const tm = setTimeout(() => j(new Error('timeout')), ms); waiters.push({ pred, res: r, tm }); });
      },
      drain: () => { q.length = 0; },
      close: () => ws.close(),
    }));
    ws.on('error', rej);
  });
}

(async () => {
  console.log('=== Floor Focus: pure rules ===');
  await check('focusMult: steady always, overdrive only where you stand, chain feeds the floor above', () => {
    const pr = { floors: { 0: { owned: [], focus: 'chain' }, 1: { owned: [], focus: 'overdrive' }, 2: { owned: [], focus: 'steady' } } };
    assert.strictEqual(PADS.focusMult(pr, 0), 1);
    assert.strictEqual(PADS.focusMult(pr, 1), 1.35, 'overdrive off when away, chain from floor 1 applies');
    Object.defineProperty(pr, '_here', { value: 1, writable: true, enumerable: false, configurable: true });
    assert.strictEqual(+PADS.focusMult(pr, 1).toFixed(4), +(2.5 * 1.35).toFixed(4));
    assert.strictEqual(PADS.focusMult(pr, 2), 1.4);
    assert(!JSON.stringify(pr).includes('_here'), 'presence must never be saved');
    pr.floors[2].focus = 'bogus';
    assert.strictEqual(PADS.focusOf(pr, 2), null, 'unknown focus ignored');
  });
  await check('totalIncome applies focus per floor', () => {
    const own = PADS.THEMES.foundry.pads.map((p) => p.id);
    const base = { floors: { 0: { owned: own.slice() } } };
    const steady = { floors: { 0: { owned: own.slice(), focus: 'steady' } } };
    assert.strictEqual(Math.round(PADS.totalIncome(steady)), Math.round(PADS.totalIncome(base) * 1.4));
  });
  await check('focusReady needs the first sale (collector)', () => {
    assert.strictEqual(PADS.focusReady(['dropper1', 'belt1'], 'foundry'), false);
    assert.strictEqual(PADS.focusReady(['dropper1', 'belt1', 'collector'], 'foundry'), true);
  });

  console.log('=== Floor Focus: live server ===');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-focus-'));
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(PORT), SAVE_FILE: path.join(tmp, 'w.json'), PADS_PROTO: '1', LIVEOPS_HOT: '0' } });
  let log = ''; srv.stdout.on('data', (d) => (log += d)); srv.stderr.on('data', (d) => (log += d));
  for (let i = 0; i < 120 && !log.includes('listening') && !log.includes('localhost:' + PORT); i++) await wait(100);
  try {
    const bot = await connectBot();
    bot.send({ t: 'signup', user: 'focusTester', pass: 'testpass123' });
    await bot.next((m) => m.t === 'me', 8000);
    bot.send({ t: 'padEnter' });
    let ps = await bot.next((m) => m.t === 'padState');
    const buy = async (id) => {
      const pad = PADS.padById(id, 'foundry');
      bot.send({ t: 'padMove', x: pad.pos[0], z: pad.pos[1] });
      bot.send({ t: 'padBuy', id });
      return bot.next((m) => m.t === 'padGot' && m.id === id);
    };
    await check('padFocus is refused before the first sale', async () => {
      assert.strictEqual(ps.focusReady, false);
      bot.send({ t: 'padFocus', focus: 'overdrive' });
      const e = await bot.next((m) => m.t === 'toast' && m.kind === 'err');
      assert(/first sale/i.test(e.text), e.text);
    });
    let g;
    for (const id of ['dropper1', 'belt1', 'collector']) g = await buy(id);
    await check('first sale makes focus ready; first pick is free and Overdrive is live while here', async () => {
      assert.strictEqual(g.focusReady, true);
      assert.strictEqual(g.focus, null);
      const before = g.totalIncome, cash = g.cash;
      bot.send({ t: 'padFocus', focus: 'overdrive' });
      ps = await bot.next((m) => m.t === 'padState' && m.focusSet === 'overdrive');
      assert.strictEqual(ps.focus, 'overdrive');
      assert.strictEqual(ps.focusMult, 2.5);
      assert(Math.abs(ps.totalIncome - before * 2.5) < 0.01, `income ${ps.totalIncome} vs ${before}*2.5`);
      assert(ps.cash >= cash - 1e-6, 'first pick must be free');
      assert.strictEqual(ps.floorSummaries[0].focus, 'overdrive');
    });
    await check('changing focus costs 1 min of income and is refused without the cash', async () => {
      assert(ps.refocusCost >= 100);
      bot.send({ t: 'padFocus', focus: 'steady' });
      const e = await bot.next((m) => m.t === 'toast' && m.kind === 'err');
      assert(/costs/i.test(e.text), e.text);
      bot.send({ t: 'padFocus', focus: 'nonsense' });
      const e2 = await bot.next((m) => m.t === 'toast' && m.kind === 'err');
      assert(/unknown/i.test(e2.text), e2.text);
    });
    await check('leaving the tower turns Overdrive off (it only pays while you are there)', async () => {
      bot.send({ t: 'padLeave' });
      await bot.next((m) => m.t === 'padState' && m.inPads === false);
      bot.send({ t: 'padEnter' });
      ps = await bot.next((m) => m.t === 'padState' && m.justEntered);
      assert.strictEqual(ps.focusMult, 2.5, 'back on the floor: Overdrive on again');
    });
    bot.close();
  } finally { srv.kill(); await wait(300); }
  console.log(`\nFloor Focus tests: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
