// 💾 Save store test (TASKS P2): node scripts/test-save.js [path/to/a/world3.json to start from]
// Runs on a COPY in a temp folder (never data/world3.json): first start imports world3.json into the live folder, a sign-up
// is on disk at once, shutdown rewrites world3.json, restarts load the folder, a hard kill keeps the new player, a
// world3.json edited by a tool (server stopped) is imported, and a broken live folder falls back to world3.json.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..'), PORT = 4513;
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-save-')), SAVE = path.join(TMP, 'world3.json'), LIVE = path.join(TMP, 'world3-live');
const SRC = process.argv[2];
if (SRC) fs.copyFileSync(SRC, SAVE);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const check = (ok, what) => { console.log(`${ok ? '✅' : '❌'} ${what}`); if (!ok) fails++; };
let srv = null, out = '';
async function start() {
  out = ''; srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], env: { ...process.env, PORT: String(PORT), SAVE_FILE: SAVE } });
  srv.stdout.on('data', (d) => (out += d)); srv.stderr.on('data', (d) => (out += d));
  for (let i = 0; i < 80 && !/running at/.test(out); i++) await wait(150);
  if (!/running at/.test(out)) { console.log(out); throw new Error('server did not start'); }
}
const stopClean = async () => { srv.send({ cmd: 'shutdown' }); for (let i = 0; i < 60 && srv.exitCode === null; i++) await wait(100); };
const stopHard = async () => { srv.kill('SIGKILL'); await wait(500); };
const signup = (user) => new Promise((res) => { const w = new WebSocket(`ws://127.0.0.1:${PORT}/`);
  w.on('open', () => w.send(JSON.stringify({ t: 'signup', user, pass: 'savetest1' })));
  w.on('message', (raw) => { const m = JSON.parse(raw); if (m.t === 'welcome' || m.t === 'authErr') { setTimeout(() => { w.close(); res(m); }, 300); } }); });
const login = (user) => new Promise((res) => { const w = new WebSocket(`ws://127.0.0.1:${PORT}/`);
  w.on('open', () => w.send(JSON.stringify({ t: 'login', user, pass: 'savetest1' })));
  w.on('message', (raw) => { const m = JSON.parse(raw); if (m.t === 'welcome' || m.t === 'authErr') { w.close(); res(m); } }); });
const pfiles = () => (fs.existsSync(path.join(LIVE, 'players')) ? fs.readdirSync(path.join(LIVE, 'players')).filter((f) => f.endsWith('.json')) : []);
const pack = () => JSON.parse(fs.readFileSync(SAVE, 'utf8'));

(async () => {
  try {
    const before = SRC ? pack() : null, n0 = before ? Object.keys(before.players).length : 0;
    await start();
    check(!SRC || out.includes(`Loaded ${n0} players from ${SAVE}`), `first start imports world3.json (${n0} players)`);
    check(pfiles().length === n0 && fs.existsSync(path.join(LIVE, 'world.json')) && fs.existsSync(path.join(LIVE, 'meta.json')), `live folder made: ${pfiles().length} player files + world.json + meta.json`);
    const user = 'save' + Date.now().toString(36).slice(-6);
    const w = await signup(user); check(w.t === 'welcome', 'sign-up works');
    await wait(400);
    check(pfiles().length === n0 + 1, 'the new player has a file right away');
    await stopClean();
    const p1 = pack();
    check(Object.keys(p1.players).length === n0 + 1 && p1.accounts[user.toLowerCase()], 'shutdown rewrites world3.json with the new player and account');
    if (before) { const same = Object.keys(before.players).every((id) => p1.players[id] && p1.players[id].name === before.players[id].name && p1.players[id].machines.length === before.players[id].machines.length);
      check(same, 'every old player is still there with all their machines'); }
    const bad = pfiles().filter((f) => { const p = JSON.parse(fs.readFileSync(path.join(LIVE, 'players', f), 'utf8')); return JSON.stringify(p) !== JSON.stringify(p1.players[p.id]); });
    check(!bad.length, `player files and world3.json agree after shutdown${bad.length ? ' (differ: ' + bad.join(', ') + ')' : ''}`);

    await start();
    check(out.includes(`Loaded ${n0 + 1} players from ${LIVE}`), 'restart loads the live folder');
    check((await login(user)).t === 'welcome', 'the new player can log in after a restart');
    const user2 = user + 'b'; await signup(user2); await wait(400);
    await stopHard();   /* crash: world3.json is now older than the folder */
    await start();
    check(out.includes(`from ${LIVE}`) && (await login(user2)).t === 'welcome', 'after a crash the folder wins: a player made just before it can log in');
    await stopClean();

    const ed = pack(), id = ed.accounts[user.toLowerCase()].id; ed.players[id].cash = 4242424; fs.writeFileSync(SAVE, JSON.stringify(ed));   /* like reset-players / grant-floors */
    await start();
    check(out.includes(`from ${SAVE}`), 'a world3.json changed by a tool is imported on start');
    await stopClean();
    check(pack().players[id].cash >= 4242424, 'the tool\'s change survived');

    fs.writeFileSync(path.join(LIVE, 'world.json'), '{ broken');   /* a damaged live folder */
    await start();
    check(out.includes(`from ${SAVE}`) && (await login(user)).t === 'welcome', 'a broken live folder falls back to world3.json');
    await stopClean();
    fs.writeFileSync(SAVE, '{ also broken'); fs.rmSync(LIVE, { recursive: true, force: true });
    srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), SAVE_FILE: SAVE } }); out = ''; srv.stdout.on('data', (d) => (out += d)); srv.stderr.on('data', (d) => (out += d));
    for (let i = 0; i < 60 && srv.exitCode === null; i++) await wait(100);
    check(srv.exitCode === 1 && fs.readFileSync(SAVE, 'utf8') === '{ also broken', 'an unreadable save stops the server instead of starting an empty world over it');
  } catch (e) { console.error(e); fails++; }
  try { srv.kill(); } catch {}
  await wait(300); try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
  console.log(fails ? `\n${fails} FAILED` : '\nALL SAVE TESTS PASSED'); process.exit(fails ? 1 : 0);
})();
