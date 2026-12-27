// Bot test for T18 Social (likes, tips, Tower of the Week):  TEST_PORT=4653 node scripts/test-social.js
// Throwaway server (temp save, SOCIAL_TEST=1 for clock-advance helper). Real save is never touched.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
const G = require(path.join(ROOT, 'shared', 'game.js'));

const PORT = +process.env.TEST_PORT || 4653;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-social-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0, srvLog = '';
const check = (ok, name, info = '') => {
  if (ok) { pass++; console.log('  ✅ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (info ? '\n     ' + info : '')); }
};

const srv = spawn(process.execPath, ['server.js'], {
  cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, PORT: String(PORT), SAVE_FILE: path.join(TMP, 'world.json'), DEV_CASH: '1e6', SOCIAL_TEST: '1' }
});
srv.stdout.on('data', (d) => (srvLog += d));
srv.stderr.on('data', (d) => (srvLog += d));
const finish = (code) => {
  try { srv.kill(); } catch {}
  setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} process.exit(code); }, 300);
};

async function bot(name) {
  const ws = new WebSocket(`ws://localhost:${PORT}`);
  const b = { ws, id: null, me: null, toasts: [], totw: null, tps: [], chunks: new Map() };
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    if (m.t === 'welcome') b.id = m.id;
    else if (m.t === 'me') {
      if (m.d) {
        const next = b.me ? { ...b.me } : {};
        for (const k in m) if (k !== 'd' && k !== 'del') next[k] = m[k];
        if (m.del) for (const k of m.del) delete next[k];
        b.me = next;
      } else b.me = m;
    } else if (m.t === 'toast') b.toasts.push(m);
    else if (m.t === 'totw') b.totw = m;
    else if (m.t === 'tp') b.tps.push(m);
    else if (m.t === 'chunk') b.chunks.set(m.k, m);
    else if (m.t === 'chunks') for (const c of m.add || []) b.chunks.set(c.k, c);
  });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  b.send = (m) => ws.send(JSON.stringify(m));
  b.user = name + (Date.now() % 1e5);
  b.send({ t: 'signup', user: b.user, pass: 'testpass123' });
  for (let i = 0; i < 40 && !b.id; i++) await wait(100);
  b.send({ t: 'pickPlot', keep: true });
  for (let i = 0; i < 30 && !(b.me && b.me.home); i++) await wait(100);
  return b;
}

(async () => {
  check(G.SOCIAL && G.SOCIAL.tipBoostMult === 1.25 && G.SOCIAL.dailyTips === 5 && G.SOCIAL.dailyLikes === 5, 'G.SOCIAL constants exported');
  await wait(1800);

  const A = await bot('alice'), B = await bot('bob'), C = await bot('cara');
  if (!A.id || !B.id || !C.id) { console.log('❌ bots failed signup\n' + srvLog); return finish(1); }
  for (const b of [A, B, C]) b.send({ t: 'socialDev', playtime: G.SOCIAL.likeMinPlay + 60 });   // FUN-F: likes need 15 min of play (FUN-E)
  await wait(800);

  // 1. Self-like & self-tip rejected
  const aXp0 = A.me.xp;
  A.send({ t: 'likeTower', owner: A.id }); await wait(250);
  check(A.toasts.some((t) => t.kind === 'err' && /own tower/i.test(t.text)), 'cannot like your own tower');
  check((A.me.social && A.me.social.likes) === 0, 'self-like does not increment likes');

  A.send({ t: 'tipTower', owner: A.id }); await wait(250);
  check(A.toasts.some((t) => t.kind === 'err' && /tip your own/i.test(t.text)), 'cannot tip your own tower');

  // 2. Like another player's tower
  B.toasts.length = 0; A.toasts.length = 0;
  const bXp0 = B.me.xp;
  B.send({ t: 'likeTower', owner: A.id }); await wait(350);
  check(A.me.social.likes === 1 && A.me.social.wLikes === 1, 'likeTower increments owner likes & weekly likes', JSON.stringify(A.me.social));
  check(B.me.xp > bXp0 || B.me.level > 1, 'likeTower awards visitor XP');
  check(A.toasts.some((t) => /liked your tower/i.test(t.text)), 'online owner receives like toast notification');
  check(B.me.social.liked.includes(A.id), 'visitor tracks liked target for the week');

  // 3. Duplicate like same week rejected
  B.toasts.length = 0;
  B.send({ t: 'likeTower', owner: A.id }); await wait(250);
  check(B.toasts.some((t) => t.kind === 'err' && /already liked/i.test(t.text)), 'cannot like same tower twice in one week');
  check(A.me.social.likes === 1, 'duplicate like does not increment count');

  // 4. Tip another player's tower
  const aCash0 = A.me.cash, bXp1 = B.me.xp;
  A.toasts.length = 0; B.toasts.length = 0;
  B.send({ t: 'tipTower', owner: A.id }); await wait(350);
  check(A.me.social.tipBoostUntil > Date.now(), 'tipTower activates owner tipBoostUntil (+25% boost)', JSON.stringify(A.me.social));
  check(A.me.cash > aCash0, 'tipTower gives owner a cash tip');
  check(B.me.xp > bXp1 || B.me.level > 1, 'tipTower awards visitor XP');
  check(B.me.social.tipsLeft === G.SOCIAL.dailyTips - 1, 'tipTower decrements visitor daily tipsLeft', JSON.stringify(B.me.social));
  check(A.toasts.some((t) => /tipped your tower/i.test(t.text)), 'online owner receives tip toast notification');

  // Duplicate tip same day rejected
  B.toasts.length = 0;
  B.send({ t: 'tipTower', owner: A.id }); await wait(250);
  check(B.toasts.some((t) => t.kind === 'err' && /already tipped/i.test(t.text)), 'cannot tip same tower twice in one day');

  // Tip boost stacking from a second visitor
  const boost1 = A.me.social.tipBoostUntil;
  C.send({ t: 'tipTower', owner: A.id }); await wait(350);
  check(A.me.social.tipBoostUntil >= boost1 + G.SOCIAL.tipBoostMs - 2000, 'second visitor stacks owner tip boost');

  // 5. Tower of the Week selection + visitTotw teleport
  C.send({ t: 'likeTower', owner: A.id }); await wait(300); // A now has 2 weekly likes
  A.send({ t: 'likeTower', owner: B.id }); await wait(300); // B has 1 weekly like
  C.totw = null;
  C.send({ t: 'getTotw' }); await wait(300);
  check(C.totw && C.totw.winner && C.totw.winner.id === A.id && C.totw.winner.wLikes === 2, 'getTotw picks weekly leader (Alice with 2 likes)', JSON.stringify(C.totw));

  C.tps.length = 0;
  C.send({ t: 'visitTotw' }); await wait(350);
  const spA = G.footOf(A.me.home).spawn;
  const tp = C.tps[C.tps.length - 1];
  check(tp && Math.abs(tp.x - spA.x) < 0.1 && Math.abs(tp.y - spA.y) < 0.1 && tp.f === 0, 'visitTotw teleports visitor to winner tower entrance', JSON.stringify({ tp, spA }));

  // 6. Daily tip cap (5/day)
  const extra = [];
  for (let i = 0; i < 5; i++) extra.push(await bot('t' + i));
  // B already tipped A (1/5). Tip 4 more distinct players -> reaches 5/5.
  for (let i = 0; i < 4; i++) { B.send({ t: 'tipTower', owner: extra[i].id }); await wait(200); }
  check(B.me.social.tipsLeft === 0, 'daily tip cap reaches 0 after 5 tips', JSON.stringify(B.me.social));
  B.toasts.length = 0;
  B.send({ t: 'tipTower', owner: extra[4].id }); await wait(250);
  check(B.toasts.some((t) => t.kind === 'err' && /all 5 tower tips/i.test(t.text)), '6th tip in one day is rejected by daily cap');

  // 7. Weekly reset & all-time fallback
  B.send({ t: 'socialDev', addMs: 7 * 86400000 }); await wait(350);
  check(B.me.social.tipsLeft === G.SOCIAL.dailyTips, 'advancing 7 days resets daily tipsLeft');
  check(B.totw && C.totw && B.totw.winner && B.totw.winner.id === A.id && B.totw.hasWeekly === false && B.totw.winner.likes === 2, 'after weekly reset with 0 weekly likes, TOTW falls back to top all-time liked tower', JSON.stringify(B.totw));

  // B can now like Alice again in the new week
  B.toasts.length = 0;
  B.send({ t: 'likeTower', owner: A.id }); await wait(350);
  check(A.me.social.likes === 3 && A.me.social.wLikes === 1, 'after weekly reset, visitor can like again (all-time=3, weekly=1)', JSON.stringify(A.me.social));

  console.log(`\n${pass} passed, ${fail} failed`);
  finish(fail ? 1 : 0);
})().catch((e) => { console.error(e, srvLog); finish(1); });
