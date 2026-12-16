// Put the game online from this PC and keep it online while you update it.
//   npm run online   (stop with Ctrl+C, which also saves the world)
//
// - Backs up the save, starts the game server and a free Cloudflare quick tunnel, prints the public link.
// - The tunnel (and so the link) stays up for as long as this window is open. Updates never need a new link:
//     * files in public/ or shared/ change  -> the server tells every open game to reload itself (no restart)
//     * server.js or shared/game.js change  -> syntax check, then the game server restarts behind the same link;
//       players see "Updating the game…" for a few seconds and reconnect on their own
//   Type  r  + Enter to restart the server by hand,  link  to show the link again,  q  to stop.
// - If the game server crashes it is restarted automatically; if the tunnel drops it is reopened (that one case
//   does give a new link, printed here and written to ONLINE-LINK.txt).
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const net = require('net');
const readline = require('readline');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT) || 3001;
const SAVE = path.join(ROOT, 'data', 'world3.json');
const BACKUPS = path.join(ROOT, 'data', 'backups');
const KEEP_BACKUPS = 30;
/* every file the game server runs: server.js, the *-server.js modules, safety.js, save-store.js and all of shared/ (the server
   require()s them, so an edit to any of them must restart it, or clients reload with new rules while the server keeps the old) */
const SERVER_FILES = [
  ...fs.readdirSync(ROOT).filter((f) => f === 'server.js' || f === 'safety.js' || f === 'save-store.js' || /-server\.js$/.test(f)).map((f) => path.join(ROOT, f)),
  ...fs.readdirSync(path.join(ROOT, 'shared')).filter((f) => f.endsWith('.js')).map((f) => path.join(ROOT, 'shared', f)),
];
const stamp = () => new Date().toLocaleTimeString();
const log = (msg) => console.log(`[${stamp()}] ${msg}`);

// 1. Back up the save before anything else (keeps the newest 30)
function backup(tag = '') {
  if (!fs.existsSync(SAVE)) return log('No save yet (a fresh world will be created).');
  fs.mkdirSync(BACKUPS, { recursive: true });
  const st = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const dest = path.join(BACKUPS, `world3-${st}${tag}.json`);
  fs.copyFileSync(SAVE, dest);
  const old = fs.readdirSync(BACKUPS).filter((f) => f.startsWith('world3-')).sort();
  for (const f of old.slice(0, Math.max(0, old.length - KEEP_BACKUPS))) fs.unlinkSync(path.join(BACKUPS, f));
  log(`💾 Backed up the save to data/backups/${path.basename(dest)}`);
}

// 2. Find cloudflared (on PATH, or where the Windows installer puts it)
function findCloudflared() {
  const candidates = ['cloudflared', 'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe', 'C:\\Program Files\\cloudflared\\cloudflared.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', 'cloudflared.exe')];
  for (const c of candidates) { try { execFileSync(c, ['--version'], { stdio: 'ignore' }); return c; } catch {} }
  return null;
}
const portInUse = (port) => new Promise((resolve) => {
  const s = net.connect(port, '127.0.0.1'); s.once('connect', () => { s.destroy(); resolve(true); }); s.once('error', () => resolve(false));
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- game server supervisor ----------
let server = null, stopping = false, restarting = false, startedAt = 0, quickCrashes = 0, external = false;
function startServer() {
  startedAt = Date.now();
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit', 'ipc'], env: { ...process.env, PORT: String(PORT) } });
  server = child;
  child.on('exit', (code) => {
    if (server === child) server = null;
    if (stopping) { log(`🎮 Game server stopped (code ${code}).`); return finish(); }
    if (restarting) return;   // restartServer() starts the new one
    // crashed: restart, but don't spin forever on a server that dies straight away (wait for a fix instead)
    quickCrashes = Date.now() - startedAt < 8000 ? quickCrashes + 1 : 0;
    if (quickCrashes >= 3) { log('❌ The game server keeps crashing on start. Fix server.js and save it (or type r); the link stays up meanwhile.'); return; }
    log(`⚠️ Game server exited (code ${code}). Restarting in 2 s…`); setTimeout(() => { if (!server && !stopping) startServer(); }, 2000);
  });
}
function syntaxOk() {
  for (const f of SERVER_FILES) {
    try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
    catch (e) { log(`❌ ${path.relative(ROOT, f)} has a syntax error, so the server was NOT restarted:\n${String(e.stderr).split('\n').slice(0, 6).join('\n')}`); return false; }
  }
  return true;
}
async function restartServer(reason) {
  if (external) return log('⚠️ The game server was already running before this launcher started, so it can\'t restart it. Stop that one and run npm run online again.');
  if (restarting || stopping) return;
  if (!syntaxOk()) return;
  restarting = true; quickCrashes = 0;
  log(`🔄 Restarting the game server (${reason}). The link stays the same.`);
  const old = server;
  if (old) {
    const gone = new Promise((r) => old.once('exit', r));
    try { old.send({ cmd: 'shutdown' }); } catch { old.kill(); }
    await Promise.race([gone, wait(10000)]);
    if (old.exitCode === null) { log('⚠️ Old server did not stop in time; forcing it.'); old.kill(); await gone; }
  }
  backup('-update');
  for (let i = 0; i < 40 && await portInUse(PORT); i++) await wait(250);   // let the port free up
  restarting = false; startServer();
}
let watchTimer = null;
function watchServerFiles() {
  const sigs = new Map(SERVER_FILES.map((f) => [f, mtime(f)]));
  for (const f of SERVER_FILES) {
    fs.watchFile(f, { interval: 1000 }, () => {
      const m = mtime(f); if (m === sigs.get(f)) return; sigs.set(f, m);
      clearTimeout(watchTimer); watchTimer = setTimeout(() => restartServer(`${path.relative(ROOT, f)} changed`), 2000);   // wait for the editor to finish saving
    });
  }
}
function mtime(f) { try { return fs.statSync(f).mtimeMs; } catch { return 0; } }

// ---------- tunnel ----------
let tunnel = null, link = null, cfPath = null;
function showLink(first) {
  console.log('\n==============================================================');
  console.log(`🌍 ${first ? 'Your game is online! Share this link' : 'Link'}:\n\n   ${link}\n`);
  console.log('   Also in ONLINE-LINK.txt. It stays the same while this window is open,');
  console.log('   even when you update the game. Type  r  to restart the server, q  to stop.');
  console.log('==============================================================\n');
}
function startTunnel() {
  const t = spawn(cfPath, ['tunnel', '--no-autoupdate', '--url', `http://localhost:${PORT}`], { cwd: ROOT });
  tunnel = t; let shown = false;
  const scan = (buf) => {
    const m = String(buf).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
    if (m && !shown) {
      shown = true; const changed = link && link !== m[0]; link = m[0];
      fs.writeFileSync(path.join(ROOT, 'ONLINE-LINK.txt'), link + '\n');
      if (changed) log('⚠️ The tunnel had to reconnect and Cloudflare gave it a NEW link. Share this one:');
      showLink(!changed);
    }
  };
  t.stdout.on('data', scan); t.stderr.on('data', scan);
  t.on('exit', (code) => {
    if (tunnel === t) tunnel = null;
    if (stopping) return finish();
    log(`🌐 Tunnel closed (code ${code}). Reopening in 3 s…`); setTimeout(() => { if (!stopping) startTunnel(); }, 3000);
  });
}

// ---------- stop ----------
function finish() { if (!server && !tunnel) process.exit(0); }
function stop() {
  if (stopping) return; stopping = true;
  log('Stopping… (the game server saves the world first)');
  if (tunnel) tunnel.kill();
  if (server) { try { server.send({ cmd: 'shutdown' }); } catch { server.kill(); } setTimeout(() => process.exit(0), 10000); }
  finish();
}

(async () => {
  cfPath = process.env.NO_TUNNEL ? 'none' : findCloudflared();
  if (!cfPath) {
    console.error('❌ cloudflared is not installed. Install it once with:\n   winget install --id Cloudflare.cloudflared\nthen open a new terminal and run  npm run online  again.');
    process.exit(1);
  }
  backup();
  if (await portInUse(PORT)) { external = true; log(`🎮 A game server is already running on port ${PORT}; using it (automatic server restarts are off).`); }
  else { startServer(); watchServerFiles(); }
  if (process.env.NO_TUNNEL) log('NO_TUNNEL set: running without the public tunnel (local test).'); else startTunnel();

  const rl = readline.createInterface({ input: process.stdin, terminal: false });
  rl.on('line', (l) => {
    const c = l.trim().toLowerCase();
    if (c === 'r' || c === 'restart') restartServer('you asked');
    else if (c === 'link') { if (link) showLink(false); else log('No link yet.'); }
    else if (c === 'q' || c === 'quit' || c === 'stop') stop();
    else if (c) log('Commands: r = restart the game server · link = show the link · q = stop');
  });
  // Ctrl+C also reaches the server (same console), which saves the world before exiting
  process.on('SIGINT', stop);
})();
