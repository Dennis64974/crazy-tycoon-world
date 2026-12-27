'use strict';
// One wallet (2026-12-22): p.padProto.cash is p.cash. Migration of old saves, rewards that buy pads, old lines earn nothing, no Fever refill.
// Run: node scripts/test-wallet.js [save.json]   (WALLET_TEST_PORT, default 4753; works on a temp copy, never the real save)
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const ROOT = path.join(__dirname, '..'), WebSocket = require(path.join(ROOT, 'node_modules', 'ws')), PADS = require(path.join(ROOT, 'shared', 'pads.js'));
const PORT = +(process.env.WALLET_TEST_PORT || 4753), wait = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0, failed = 0;
async function check(name, fn) { try { await fn(); console.log('  ✓ ' + name); passed++; } catch (e) { console.error('  ✗ ' + name + ': ' + e.message); failed++; } }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-wallet-')), SAVE = path.join(tmp, 'w.json');
let srv, log = '';
async function start() {
  log = ''; srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], env: { ...process.env, PORT: String(PORT), SAVE_FILE: SAVE, LEGACY_LINES: '' } });
  srv.stdout.on('data', (d) => (log += d)); srv.stderr.on('data', (d) => (log += d));
  for (let i = 0; i < 150 && !log.includes('localhost:' + PORT); i++) await wait(100);
}
const stop = () => new Promise((r) => { const v = srv; v.once('exit', r); v.send({ cmd: 'shutdown' }); setTimeout(() => v.kill(), 8000).unref(); });
function bot(first) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}`), b = { me: {}, pad: null, errs: [], ws, send: (m) => ws.send(JSON.stringify(m)) };
    ws.on('error', rej); ws.on('open', () => b.send(first));
    ws.on('message', (raw) => { const m = JSON.parse(raw);
      if (m.t === 'me') { b.me = m.d ? { ...b.me, ...m } : m; if (b.me.name) res(b); }
      if (m.t === 'padState' || m.t === 'padGot') b.pad = { ...b.pad, ...m }; if (m.t === 'feverState') b.fever = m; if (m.t === 'incomeInfo') b.info = m; if (m.t === 'padLaunchDone') b.launch = m; if (m.t === 'toast' && m.kind === 'err') b.errs.push(m.text); });
    setTimeout(() => rej(new Error('no login ' + log.slice(-300))), 9000).unref();
  });
}
const players = () => Object.values(JSON.parse(fs.readFileSync(SAVE, 'utf8')).players);
(async () => {
  await check('linkWallet keeps the larger wallet, once, and never saves a second copy', () => {
    const p = { cash: 900, vault: 50, padLaunchChoice: 'keep', padProto: { ...PADS.newProto(0), cash: 4000 } };
    PADS.linkWallet(p); assert.strictEqual(p.cash, 4050); assert.strictEqual(p.vault, 0);
    p.padProto.cash -= 50; assert.strictEqual(p.cash, 4000); assert(!('cash' in JSON.parse(JSON.stringify(p)).padProto));
    const q = JSON.parse(JSON.stringify(p)); PADS.linkWallet(q); assert.strictEqual(q.padProto.cash, 4000);
    q.padProto = PADS.newProto(0); PADS.linkWallet(q); assert.strictEqual(q.cash, 4000, 'a new pad state must not add or remove cash');
  });
  await start();
  try {
    let b = await bot({ t: 'signup', user: 'walletTester', pass: 'testpass123' }); await wait(700);
    await check('a new player starts with $100 in the one wallet', () => { assert(b.me.pad); assert(b.me.cash >= 100 && b.me.cash < 160, 'cash ' + b.me.cash); });
    b.send({ t: 'padEnter' }); await wait(300);
    const buy = async (id) => { const d = PADS.padById(id, 'foundry'); b.send({ t: 'padMove', x: d.pos[0], z: d.pos[1] }); b.send({ t: 'padBuy', id }); await wait(300); };
    const c0 = b.me.cash; await buy('dropper1');
    await check('buying a pad spends the main cash', () => { assert(b.pad.owned.includes('dropper1')); assert(b.pad.cash <= c0 - 20 + 5, `${c0} -> ${b.pad.cash}`); });
    b.send({ t: 'buyLine', f: 0 }); await wait(300);
    await check('the hidden old lines refuse the money', () => assert(b.errs.some((e) => /runs on pads/.test(e)), b.errs.join('|')));
    await buy('belt1'); await buy('collector'); await wait(1300); const a = b.me.cash; b.send({ t: 'padLeave' }); await wait(3300);
    await check('pad income reaches the main cash while away from the tower', () => assert(b.me.cash > a, `${a} -> ${b.me.cash}`));
    b.ws.close(); await stop();
    // old-save shapes: two wallets, before the merge
    const db = JSON.parse(fs.readFileSync(SAVE, 'utf8')), me = Object.values(db.players).find((p) => p.name === 'walletTester');
    delete me.walletV1; me.cash = 500; me.padProto.cash = 77777; me.vault = 0; me.tokens = ['tok-wallet'];
    fs.writeFileSync(SAVE, JSON.stringify(db)); fs.rmSync(path.join(tmp, 'w-live'), { recursive: true, force: true });
    await start(); b = await bot({ t: 'resume', token: 'tok-wallet' }); await wait(500);
    await check('an existing pad player keeps the pad cash after the merge', () => assert(b.me.cash >= 77777 && b.me.cash < 90000, 'cash ' + b.me.cash));
    b.ws.close(); await stop();
    await check('the save holds one wallet', () => { const p = players().find((q) => q.name === 'walletTester'); assert(p.walletV1 && !('cash' in p.padProto) && p.cash >= 77777); });
    // ⭐ perks, boosts and the Great Works reach the pad tower; line-only perks are refunded once
    const d3 = JSON.parse(fs.readFileSync(SAVE, 'utf8')), q = Object.values(d3.players).find((p) => p.name === 'walletTester');
    q.stars = 5; q.shop = { robot: 1, belts: 2, ore: 10 }; q.boosts = {}; q.tokens = ['tok-wallet']; delete q.padPerksV1; delete q.links; q.playtime = 0;
    fs.writeFileSync(SAVE, JSON.stringify(d3)); fs.rmSync(path.join(tmp, 'w-live'), { recursive: true, force: true });
    await start(); b = await bot({ t: 'resume', token: 'tok-wallet' }); await wait(600);
    await check('line-only perks are refunded (25 + 3 + 6 stars), useful ones stay', () => { assert.strictEqual(b.me.stars, 5 + 34); assert(!b.me.shop.robot && !b.me.shop.belts && b.me.shop.ore === 10); });
    b.send({ t: 'incomeInfo' }); await wait(400);
    await check('Golden Ore Lv 10 doubles pad income', () => { const r = b.info.pad.find((x) => /perks/.test(x[0])); assert(r && r[1] === 2, JSON.stringify(b.info)); });
    b.send({ t: 'buyPerk', id: 'drill' }); await wait(1100); b.send({ t: 'incomeInfo' }); await wait(400);
    await check('buying Turbo Droppers raises income by 5%', () => assert.strictEqual(b.info.pad.find((x) => /perks/.test(x[0]))[1], 2.1));
    b.send({ t: 'buyPerk', id: 'robot' }); await wait(300);
    await check('line-only perks can no longer be bought', () => assert(b.errs.some((e) => /old conveyor/.test(e))));
    b.ws.close(); await stop();
    if (process.argv[2]) {   // a copy of the real save: every veteran converts without losing cash, floors or income
      fs.copyFileSync(process.argv[2], SAVE); fs.rmSync(path.join(tmp, 'w-live'), { recursive: true, force: true });
      const d2 = JSON.parse(fs.readFileSync(SAVE, 'utf8')); const list = Object.values(d2.players).filter((p) => (p.floors || 1) > 1); list.forEach((p, i) => { p.tokens = ['tok-vet-' + i]; });
      fs.writeFileSync(SAVE, JSON.stringify(d2)); await start();
      for (let i = 0; i < list.length; i++) {
        const v = list[i]; b = await bot({ t: 'resume', token: 'tok-vet-' + i }); await wait(500); const cash0 = b.me.cash, floors0 = b.me.floors;
        if (v.padLaunchChoice) { const was = Math.max(v.cash || 0, (v.padProto && v.padProto.cash) || 0); await check(`veteran ${i + 1} (already on pads): ${was.toExponential(2)} -> ${cash0.toExponential(2)}`, () => assert(cash0 >= was * 0.999)); b.ws.close(); continue; }
        b.send({ t: 'padLaunchChoice', choice: 'keep' }); await wait(1800);
        await check(`veteran ${i + 1} (floor ${floors0}, asc ${v.asc || 0}): cash ${cash0.toExponential(2)} -> ${b.me.cash.toExponential(2)}, income ${b.launch && b.launch.oldIncome.toExponential(2)} -> ${b.me.income.toExponential(2)}/s`, () => {
          assert(b.launch, b.errs.join('|')); assert(b.me.cash >= cash0 * 0.999 && b.me.cash < cash0 * 1.5 + (v.vault || 0) * 1.1 + b.launch.oldIncome * 86400 + b.me.income * 3600 + 1e4); assert(b.me.income >= b.launch.oldIncome * 0.999); assert(b.me.floors >= floors0 * 0.999); });
        b.ws.close();
      }
      await stop();
    }
  } finally { if (srv.exitCode === null) srv.kill(); }
  console.log(`\nWallet tests: ${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
})();
