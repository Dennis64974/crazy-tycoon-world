// 🔗 FUN-B "Everything connects" bot test: side-mode bonuses reach the PAD tower exactly once (capped at G.LINK_SIDE_CAP),
// the Links panel state, R&D Samples from bonusSamples + the R&D Lab buy. Throwaway save; ports LINKS_TEST_PORT (default 4762).
// Run: node scripts/test-links.js
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
const G = require(path.join(ROOT, 'shared', 'game.js'));
const PORT = +(process.env.LINKS_TEST_PORT || 4762);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0, failed = 0;
async function check(name, fn) { try { await fn(); console.log('  ✓ ' + name); passed++; } catch (e) { console.error('  ✗ ' + name + ': ' + e.message); failed++; } }

function startServer(saveFile) {
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), SAVE_FILE: saveFile, DEV_CASH: '1e9', LIVEOPS_HOT: '0', PADS_PROTO: '1' } });
  let log = ''; srv.stdout.on('data', (d) => (log += d)); srv.stderr.on('data', (d) => (log += d));
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('start timeout\n' + log)), 15000);
    const poll = setInterval(() => { if (log.includes('http://localhost:' + PORT) || log.includes('listening')) { clearTimeout(t); clearInterval(poll); res(srv); } }, 100);
    srv.on('exit', (c) => { clearTimeout(t); clearInterval(poll); rej(new Error('server exited ' + c + '\n' + log)); });
  });
}
const stop = (srv) => new Promise((r) => { srv.on('exit', r); srv.kill('SIGINT'); setTimeout(() => { srv.kill('SIGKILL'); r(); }, 8000); });
function bot() {
  return new Promise((res, rej) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}`), q = [], waiters = [];
    ws.on('message', (raw) => { const m = JSON.parse(raw); const i = waiters.findIndex((w) => w.pred(m)); if (i >= 0) { const w = waiters.splice(i, 1)[0]; clearTimeout(w.tm); w.res(m); } else q.push(m); });
    ws.on('open', () => res({ send: (m) => ws.send(JSON.stringify(m)), close: () => ws.close(),
      next: (pred, ms = 5000) => { const i = q.findIndex(pred); if (i >= 0) return Promise.resolve(q.splice(i, 1)[0]); return new Promise((r, j) => { const tm = setTimeout(() => j(new Error('timeout')), ms); waiters.push({ pred, res: r, tm }); }); } }));
    ws.on('error', rej);
  });
}
function patchSaved(saveFile, fn) {
  const live = saveFile.replace(/\.json$/, '-live');
  const pdir = path.join(live, 'players');
  if (fs.existsSync(pdir)) for (const f of fs.readdirSync(pdir)) { const fp = path.join(pdir, f), o = JSON.parse(fs.readFileSync(fp, 'utf8')); fn(o); fs.writeFileSync(fp, JSON.stringify(o)); }
  if (fs.existsSync(saveFile)) { const w = JSON.parse(fs.readFileSync(saveFile, 'utf8')); for (const p of Object.values(w.players || {})) fn(p); fs.writeFileSync(saveFile, JSON.stringify(w)); }
}
async function income(login) {
  const b = await bot(); b.send(login); await b.next((m) => m.t === 'me');
  b.send({ t: 'padEnter' }); const ps = await b.next((m) => m.t === 'padState' && m.inPads);
  b.send({ t: 'linkState' }); const ls = await b.next((m) => m.t === 'linkState');
  b.close(); return { inc: ps.income, ls };
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'links-')), save = path.join(tmp, 'links.json');
  const login = { t: 'login', user: 'linker', pass: 'testpass123' };
  console.log('=== 🔗 FUN-B links ===');
  await check('padSideMult: none = x1, Mine rank 5 = x1.10, big stack capped at +LINK_SIDE_CAP', async () => {
    assert.strictEqual(G.padSideMult({ mine: { rank: 0 } }), 1);
    assert(Math.abs(G.padSideMult({ mine: { rank: 5 } }) - 1.1) < 1e-9);
    assert.strictEqual(G.padSideMult({ mine: { rank: 10 }, bsm: { best: 20 } }), 1 + G.LINK_SIDE_CAP);
  });
  let srv = await startServer(save);
  try {
    const b = await bot(); b.send({ t: 'signup', user: 'linker', pass: 'testpass123' }); await b.next((m) => m.t === 'me');
    b.send({ t: 'padEnter' }); await b.next((m) => m.t === 'padState'); b.close(); await wait(300);
  } finally { await stop(srv); }
  const seed = (rank, best, samples) => patchSaved(save, (p) => {
    p.padProto.owned = ['dropper1', 'belt1', 'collector']; p.padProto.floors = [{ owned: ['dropper1', 'belt1', 'collector'] }];
    p.mine = { ...(p.mine || {}), rank, prestige: 0 }; p.bsm = { ...(p.bsm || {}), best };
    p.empire = { ...(p.empire || {}), bonusSamples: samples };
  });
  const runs = [];
  for (const [rank, best] of [[0, 0], [5, 0], [10, 20]]) {
    seed(rank, best, 100);
    srv = await startServer(save);
    try { runs.push(await income(login)); } finally { await stop(srv); }
  }
  const [a, b5, big] = runs;
  await check('base pad income > 0 and Links side bonus 0', async () => { assert(a.inc > 0, 'income ' + a.inc); assert.strictEqual(a.ls.padSide, 0); });
  await check('Mine rank 5 raises pad income by exactly x1.10 (applied once)', async () => { assert(Math.abs(b5.inc / a.inc - 1.1) < 0.01, 'ratio ' + b5.inc / a.inc); });
  await check('Mine + Basement stack is capped: pad income x1.50, Links panel shows +50%', async () => {
    assert(Math.abs(big.inc / a.inc - 1.5) < 0.01, 'ratio ' + big.inc / a.inc); assert(Math.abs(big.ls.padSide - 0.5) < 1e-9);
  });
  await check('linkState lists 8 modes, R&D nodes and bonusSamples', async () => {
    assert.strictEqual(big.ls.rows.length, 8); assert.strictEqual(big.ls.nodes.length, 10); assert(big.ls.samples.available >= 100);
  });
  srv = await startServer(save);
  try {
    await check('R&D Lab: linkRdBuy spends Samples and answers with linkState', async () => {
      const c = await bot(); c.send(login); await c.next((m) => m.t === 'me');
      c.send({ t: 'linkState' }); const s0 = await c.next((m) => m.t === 'linkState');
      c.send({ t: 'linkRdBuy', id: 'vip_magnet' }); const s1 = await c.next((m) => m.t === 'linkState' && m.rd.vip_magnet);
      assert.strictEqual(s0.samples.available - s1.samples.available, 45); await wait(2500); c.close();   /* stay one watcher tick: baseline for the next check */
    });
  } finally { await stop(srv); }
  patchSaved(save, (p) => { p.purr = p.purr || {}; p.purr.asc = (p.purr.asc || 0) + 1; });
  srv = await startServer(save);
  try {
    await check('watcher: a Purr ascension made since the last visit grants 150 Mastery XP + 10 Samples (source purr)', async () => {
      const c = await bot(); c.send(login); await c.next((m) => m.t === 'me');
      const ms = await c.next((m) => m.t === 'masteryState' && m.action === 'xp' && m.source === 'purr', 6000);
      assert.strictEqual(ms.gained, 150);
      c.send({ t: 'linkState' }); const ls = await c.next((m) => m.t === 'linkState');
      const row = ls.rows.find((r) => r.id === 'purr'); assert.strictEqual(row.x, 150); assert.strictEqual(row.s, 10); c.close();
    });
  } finally { await stop(srv); }
  // FUN-F: a pad reset (raw padReset) must not let the same floors pay Mastery XP + Samples again
  patchSaved(save, (p) => { if (p.padProto) p.padProto.unlockedFloors = 5; });
  srv = await startServer(save);
  let towerX = 0;
  try {
    const c = await bot(); c.send(login); await c.next((m) => m.t === 'me');
    await c.next((m) => m.t === 'masteryState' && m.action === 'xp' && m.source === 'tower', 6000).catch(() => null);
    c.send({ t: 'padReset' }); await wait(2600);
    c.send({ t: 'linkState' }); towerX = (await c.next((m) => m.t === 'linkState')).rows.find((r) => r.id === 'tower').x; c.close();
  } finally { await stop(srv); }
  patchSaved(save, (p) => { if (p.padProto) p.padProto.unlockedFloors = 5; });
  srv = await startServer(save);
  try {
    await check('FUN-F: re-climbing the same floors after a pad reset pays no new Mastery XP / Samples', async () => {
      const c = await bot(); c.send(login); await c.next((m) => m.t === 'me'); await wait(4500);
      c.send({ t: 'linkState' }); const row = (await c.next((m) => m.t === 'linkState')).rows.find((r) => r.id === 'tower'); c.close();
      assert(towerX >= 480, 'first climb paid ' + towerX); assert.strictEqual(row.x, towerX);
    });
  } finally { await stop(srv); }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
