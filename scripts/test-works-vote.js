// Bot test for T17 Great Works vote:  TEST_PORT=4677 node scripts/test-works-vote.js
// Throwaway server (temp save, WORKS_TEST=1 for the worksDev cheat: open/end a vote, fake floors built). Your real save is never touched.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
const G = require(path.join(ROOT, 'shared', 'game.js'));
const PORT = +process.env.TEST_PORT || 4677;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-wvote-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0, srvLog = '';
const check = (ok, name, info = '') => { if (ok) { pass++; console.log('  ✅ ' + name); } else { fail++; console.log('  ❌ ' + name + (info ? '\n     ' + info : '')); } };
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, PORT: String(PORT), SAVE_FILE: path.join(TMP, 'world.json'), DEV_CASH: '1e9', WORKS_TEST: '1' } });
srv.stdout.on('data', (d) => (srvLog += d)); srv.stderr.on('data', (d) => (srvLog += d));
const finish = (code) => { try { srv.kill(); } catch {} setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} process.exit(code); }, 300); };
async function bot(name) {
  const ws = new WebSocket(`ws://localhost:${PORT}`), b = { ws, me: null, toasts: [], works: null, chat: [] };
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'welcome') b.id = m.id; if (m.t === 'me') { b.me = { ...b.me, ...m }; if (m.del) for (const k of m.del) delete b.me[k]; } else if (m.t === 'toast') b.toasts.push(m); else if (m.t === 'works') b.works = m; else if (m.t === 'chat') b.chat.push(m); });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  b.send = (m) => ws.send(JSON.stringify(m)); b.act = async (m, ms = 400) => { b.toasts = []; b.send(m); await wait(ms); return b.toasts; };
  b.user = name + (Date.now() % 1e6); b.send({ t: 'signup', user: b.user, pass: 'testpass123' }); await wait(2500);
  b.send({ t: 'pickPlot', keep: true }); await wait(600);
  return b;
}
const errs = (t) => t.filter((x) => x.kind === 'err').length;
(async () => {
  await wait(2500);
  const A = await bot('va'), B = await bot('vb'), C = await bot('vc');
  if (!A.id || !B.id || !C.id) { console.log('❌ bots could not sign up\n' + srvLog); return finish(1); }
  check(errs(await A.act({ t: 'workVote', work: 'rail' })) === 1, 'no vote open: voting is refused');
  await A.act({ t: 'worksDev', open: 1 }, 1500);
  check(A.works && A.works.vote && A.works.vote.ends > Date.now(), 'a vote opens and everyone sees it', JSON.stringify(A.works && A.works.vote));
  check(errs(await C.act({ t: 'workVote', work: 'rail' })) === 1, 'no floors built: can\'t vote (no throwaway alts)');
  await A.act({ t: 'worksDev', floors: 3 }); await B.act({ t: 'worksDev', floors: 1 });
  await A.act({ t: 'workVote', work: 'nope' }); await A.act({ t: 'workVote', work: '__proto__' });
  check(!Object.hasOwn(A.works.vote.n, 'nope') && !Object.hasOwn(A.works.vote.n, '__proto__') && A.me.workVote == null, 'made-up Works are ignored', JSON.stringify(A.works.vote));
  await A.act({ t: 'workVote', work: 'rail' }); await A.act({ t: 'workVote', work: 'rail' }, 1300);
  check(A.works.vote.n.rail === 1 && A.me.workVote === 'rail', 'one vote per player (voting twice still counts once)', JSON.stringify(A.works.vote));
  await A.act({ t: 'workVote', work: 'forge' }); await B.act({ t: 'workVote', work: 'forge' }, 1300);
  check(A.works.vote.n.forge === 2 && !A.works.vote.n.rail, 'changing your vote moves it', JSON.stringify(A.works.vote));
  await A.act({ t: 'worksDev', end: 1 }, 1600);
  check(!A.works.vote && A.works.focus === 'forge', 'the vote ends: the winner becomes the focus', JSON.stringify({ v: A.works.vote, f: A.works.focus }));
  const fw = A.works.works.find((w) => w.id === 'forge'), sw = A.works.works.find((w) => w.id === 'spire');
  check(fw.fl === Math.floor(A.works.floors * G.WORK_VOTE.focus) && sw.fl === A.works.floors, `the focus counts floors x${G.WORK_VOTE.focus}`, JSON.stringify([fw.fl, sw.fl, A.works.floors]));
  check(errs(await A.act({ t: 'workVote', work: 'spire' })) === 1, 'after the vote: voting is refused again');
  console.log(`\n${pass} passed, ${fail} failed`); finish(fail ? 1 : 0);
})().catch((e) => { console.log(e, srvLog); finish(1); });
