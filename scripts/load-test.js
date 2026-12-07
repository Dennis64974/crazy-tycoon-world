// 🧪 Load test (TASKS P1): starts a THROWAWAY server (temp save, never data/world3.json) and connects bot players that sign up,
// keep their plot, build a floor and a line, then walk around at the real client's send rate, chat now and then, and travel
// between home and the Capital. Prints, for each step, the server's event-loop delay, CPU, memory, save time and what each
// bot receives.
//
//   node scripts/load-test.js                       steps 25,50,100,200,500, 45 s each
//   node scripts/load-test.js --steps 50,100 --hold 30 --capital 0.5 --port 4512
//
//   node scripts/load-test.js --offline 3000 --steps 100   first sign up 3000 accounts that leave (a public world has thousands)
//   --prof <dir> writes a server CPU profile (open it in Chrome DevTools > Performance); COMPRESS=1 turns on the server compression (off by default)
// --capital = share of bots that stand in the Capital (everyone seeing everyone: the worst case for broadcasts).
// Numbers on this PC are a best case: the cloud VM's cores are much slower (about 9.4x slower per core on 2026-12-07, see TASKS P1).
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const STEPS = String(arg('steps', '25,50,100,200,500')).split(',').map(Number).filter((n) => n > 0);
const OFFLINE = +arg('offline', 0);   /* accounts that signed up once and left (a public game has thousands) */
const DEFLATE = process.argv.includes('--deflate');   /* try permessage-deflate (compression) without touching server.js */
const HOLD = +arg('hold', 45) * 1000, PORT = +arg('port', 4512), CAPITAL = +arg('capital', 0.3), RAMP = +arg('ramp', 15);   /* new bots per second */
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };

// ---------- throwaway server, with a small preload that reports memory and how long each save write takes ----------
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-load-'));
const PRE = path.join(TMP, 'pre.js');
fs.writeFileSync(PRE, `
const fs = require('fs'); const w = fs.writeFileSync, st = JSON.stringify;
let inSave = 0;
JSON.stringify = function (v, ...r) { if (v && v.players && v.accounts) { const t = process.hrtime.bigint(); const out = st.call(JSON, v, ...r); inSave = Number(process.hrtime.bigint() - t) / 1e6; return out; } return st.call(JSON, v, ...r); };
fs.writeFileSync = function (f, d, ...r) { const t = process.hrtime.bigint(); const out = w.call(fs, f, d, ...r);
  if (String(f).endsWith('.tmp')) console.log('[save] stringify ' + inSave.toFixed(1) + 'ms write ' + (Number(process.hrtime.bigint() - t) / 1e6).toFixed(1) + 'ms size ' + (d.length / 1048576).toFixed(2) + 'MB');
  return out; };
${DEFLATE ? "{ const ws = require(require('path').join(process.cwd(), 'node_modules', 'ws')); const W = ws.WebSocketServer; ws.WebSocketServer = ws.Server = class extends W { constructor(o, cb) { super({ ...o, perMessageDeflate: { threshold: 256, zlibDeflateOptions: { level: 3 } } }, cb); } }; }" : ''}
setInterval(() => console.log('[mem] rss ' + (process.memoryUsage().rss / 1048576).toFixed(0) + 'MB heap ' + (process.memoryUsage().heapUsed / 1048576).toFixed(0) + 'MB'), 5000).unref();
`);
const PROF = arg('prof', '');   /* --prof <dir>: write a CPU profile of the server there (open in Chrome DevTools) */
const srv = spawn(process.execPath, [...(PROF ? ['--cpu-prof', '--cpu-prof-dir', path.resolve(PROF)] : []), '-r', PRE, 'server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  env: { ...process.env, PORT: String(PORT), SAVE_FILE: path.join(TMP, 'w.json'), DEV_CASH: '1e9', PERF_LOG: '1' } });
const srvLog = { perf: [], mem: [], save: [], errors: 0 };
let lineBuf = '';
const onOut = (c) => { lineBuf += c; let i; while ((i = lineBuf.indexOf('\n')) >= 0) { const l = lineBuf.slice(0, i); lineBuf = lineBuf.slice(i + 1);
  let m;
  if ((m = l.match(/\[perf\] players (\d+) .*p50 ([\d.]+)ms p99 ([\d.]+)ms · cpu (\d+)%/))) srvLog.perf.push({ n: +m[1], p50: +m[2], p99: +m[3], cpu: +m[4] });
  else if ((m = l.match(/\[mem\] rss (\d+)MB heap (\d+)MB/))) srvLog.mem.push({ rss: +m[1], heap: +m[2] });
  else if ((m = l.match(/\[save\] stringify ([\d.]+)ms write ([\d.]+)ms size ([\d.]+)MB/))) srvLog.save.push({ str: +m[1], wr: +m[2], mb: +m[3] });
  else if ((m = l.match(/\[savetick\] max ([\d.]+)ms/))) srvLog.save.push({ str: +m[1], wr: 0, mb: 0 });
  else if (/error/i.test(l)) { srvLog.errors++; if (srvLog.errors <= 5) console.log('  server:', l.slice(0, 200)); }
} };
srv.stdout.setEncoding('utf8'); srv.stdout.on('data', onOut); srv.stderr.setEncoding('utf8'); srv.stderr.on('data', onOut);

// ---------- bots ----------
const RUN = Date.now().toString(36).slice(-4);
const LINES = ['gg', 'anyone selling ore?', 'nice tower', 'how do i get to the mine', 'lol', 'brb', 'this game is fun', 'who wants to raid'];
const bots = [], BYTES = {};   /* bytes received per message type (all bots, current step) */
let nextId = 0;
function bot(capital) {
  const B = { id: nextId++, ws: null, ok: false, x: 0, y: 0, hx: 0, hy: 0, ang: Math.random() * 6.28, rx: 0, rxMsgs: 0, pings: [], pingAt: 0, cap: capital, step: 0, closed: false, authErr: null };
  const name = `lt${RUN}_${B.id}`.slice(0, 16);
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/`); B.ws = ws;
  const send = (o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
  ws.on('open', () => send({ t: 'signup', user: name, pass: 'loadtest123' }));
  ws.on('message', (raw) => {
    B.rx += raw.length; B.rxMsgs++;
    const head = raw.toString('utf8', 0, 24);
    { const k = (head.match(/^{"t":"([a-zA-Z]+)/) || [0, '?'])[1]; BYTES[k] = (BYTES[k] || 0) + raw.length; }
    if (head.startsWith('{"t":"welcome"')) { const m = JSON.parse(raw); B.ok = true; B.x = B.hx = m.x; B.y = B.hy = m.y;
      send({ t: 'pickPlot', keep: true }); send({ t: 'buildFloor', n: 1 }); setTimeout(() => send({ t: 'buyLine', f: 0 }), 500);
      if (B.cap) setTimeout(() => send({ t: 'travel', to: 0 }), 1500); }
    else if (head.startsWith('{"t":"tp"')) { const m = JSON.parse(raw); B.x = m.x; B.y = m.y; B.tps = (B.tps || 0) + 1; B.ang += Math.PI * (0.6 + Math.random() * 0.8); if (!B.cap || B.step > 1) { B.hx = m.x; B.hy = m.y; } B.step++; }
    else if (head.startsWith('{"t":"lineIncome"')) { if (B.pingAt) { B.pings.push(Date.now() - B.pingAt); B.pingAt = 0; } }
    else if (head.startsWith('{"t":"authErr"')) { B.authErr = JSON.parse(raw).text; }
  });
  ws.on('close', () => { B.closed = true; B.ok = false; });
  ws.on('error', () => {});
  B.tick = (now) => {   /* the real client sends a move every ~66 ms while walking; a bot walks in a slow circle around its spot */
    if (!B.ok) return;
    B.ang += (Math.random() - 0.5) * 0.3;   /* wander; a snap-back (wall, machine) turns the bot around; drifting too far from its spot steers it back */
    if (Math.hypot(B.x - B.hx, B.y - B.hy) > 6) B.ang = Math.atan2(B.hy - B.y, B.hx - B.x);
    B.x += Math.cos(B.ang) * 0.25; B.y += Math.sin(B.ang) * 0.25;
    send({ t: 'move', x: +B.x.toFixed(3), y: +B.y.toFixed(3), a: +B.ang.toFixed(2), l: 0, z: 0 });
    if (Math.random() < 1 / 450) send({ t: 'chat', text: LINES[(Math.random() * LINES.length) | 0] });   /* ~one line every 30 s */
    if (Math.random() < 1 / 30 && !B.pingAt) { B.pingAt = now; send({ t: 'lineIncome' }); }       /* round trip ~every 2 s */
  };
  bots.push(B); return B;
}
const loop = setInterval(() => { const now = Date.now(); for (const B of bots) B.tick(now); }, 66);

// ---------- run the steps ----------
(async () => {
  for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => { const w = new WebSocket(`ws://127.0.0.1:${PORT}/`); w.on('open', () => { w.close(); res(); }); w.on('error', rej); }); break; } catch { await wait(500); } }
  console.log(`Load test · server on :${PORT} (temp save in ${TMP}) · ${Math.round(CAPITAL * 100)}% of bots in the Capital · hold ${HOLD / 1000}s per step${DEFLATE ? ' · COMPRESSION ON' : ''}\n`);
  if (OFFLINE) {
    const t0 = Date.now(); let made = 0;
    const one = (i) => new Promise((res) => { const w = new WebSocket(`ws://127.0.0.1:${PORT}/`); const done = () => { try { w.close(); } catch {} res(); };
      w.on('open', () => w.send(JSON.stringify({ t: 'signup', user: `off${RUN}_${i}`.slice(0, 16), pass: 'loadtest123' })));
      w.on('message', (raw) => { const h = raw.toString('utf8', 0, 20); if (h.startsWith('{"t":"welcome"')) { made++; w.send(JSON.stringify({ t: 'pickPlot', keep: true })); w.send(JSON.stringify({ t: 'buildFloor', n: 1 })); setTimeout(() => { w.send(JSON.stringify({ t: 'buyLine', f: 0 })); setTimeout(done, 300); }, 300); } else if (h.startsWith('{"t":"authErr"')) done(); });
      w.on('error', done); setTimeout(done, 20000); });
    for (let i = 0; i < OFFLINE; i += 25) await Promise.all(Array.from({ length: Math.min(25, OFFLINE - i) }, (_, k) => one(i + k)));
    console.log(`made ${made} offline accounts in ${Math.round((Date.now() - t0) / 1000)} s`); await wait(6000);
  }
  const rows = [];
  for (const N of STEPS) {
    const t0 = Date.now();
    while (bots.length < N) { bot(Math.random() < CAPITAL); await wait(1000 / RAMP); }
    await wait(8000);   /* settle: signups, first snapshots */
    const p0 = srvLog.perf.length, m0 = srvLog.mem.length, s0 = srvLog.save.length;
    for (const k in BYTES) delete BYTES[k]; for (const B of bots) { B.rx = 0; B.rxMsgs = 0; B.pings = []; B.tps = 0; B.wire0 = B.ws._socket ? B.ws._socket.bytesRead : 0; }
    const h0 = Date.now(); await wait(HOLD); const secs = (Date.now() - h0) / 1000;
    const live = bots.filter((B) => B.ok), perf = srvLog.perf.slice(p0), mem = srvLog.mem.slice(m0), saves = srvLog.save.slice(s0);
    const pings = live.flatMap((B) => B.pings), kbs = live.map((B) => B.rx / 1024 / secs), wire = live.map((B) => ((B.ws._socket ? B.ws._socket.bytesRead : 0) - (B.wire0 || 0)) / 1024 / secs);
    const row = { bots: N, online: live.length, p50: pct(perf.map((p) => p.p50), 50), p99: Math.max(0, ...perf.map((p) => p.p99)), cpu: pct(perf.map((p) => p.cpu), 50),
      rss: Math.max(0, ...mem.map((m) => m.rss)), save: saves.length ? Math.max(...saves.map((s) => s.str + s.wr)) : null, saveMB: saves.length ? saves[saves.length - 1].mb : null,
      rtt50: pct(pings, 50), rtt99: pct(pings, 99), kbsBot: +(kbs.reduce((a, b) => a + b, 0) / Math.max(1, kbs.length)).toFixed(1),
      wireKbs: +(wire.reduce((a, b) => a + b, 0) / Math.max(1, wire.length)).toFixed(1), mbsTotal: +(wire.reduce((a, b) => a + b, 0) / 1024 * 8).toFixed(1), snaps: live.reduce((a, B) => a + (B.tps || 0), 0), msgsBot: +(live.reduce((a, B) => a + B.rxMsgs, 0) / Math.max(1, live.length) / secs).toFixed(0), took: Math.round((Date.now() - t0) / 1000) };
    const tot = Object.values(BYTES).reduce((a, b) => a + b, 0) || 1; row.top = Object.entries(BYTES).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => k + ' ' + Math.round((v / tot) * 100) + '%').join(', ');
    rows.push(row);
    const errs = bots.filter((B) => B.authErr); if (errs.length) console.log(`  ${errs.length} bots got an auth error, e.g. "${errs[0].authErr}"`);
    console.log(`${String(N).padStart(4)} bots (${row.online} online) · loop p50 ${row.p50}ms p99 ${row.p99}ms · cpu ${row.cpu}% · rss ${row.rss}MB · longest save step ${row.save ?? '-'}ms · round trip p50 ${row.rtt50}ms p99 ${row.rtt99}ms · ${row.kbsBot} KB/s (${row.wireKbs} KB/s on the wire) and ${row.msgsBot} msgs/s per bot · ${row.mbsTotal} Mbit/s out · ${row.snaps} snap-backs`); console.log('       traffic: ' + row.top);
    if (row.p99 > 500 || row.online < N * 0.9) { console.log('  stopping: the server is overloaded at this step'); break; }
  }
  console.log('\nJSON ' + JSON.stringify(rows));
  console.log(`server error lines: ${srvLog.errors}`);
  clearInterval(loop); for (const B of bots) try { B.ws.close(); } catch {}
  if (PROF) { try { srv.send({ cmd: 'shutdown' }); } catch {} await wait(4000); }   /* a clean exit writes the profile (Windows has no SIGINT for children) */ srv.kill(); setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} process.exit(0); }, 800);
})();
process.on('SIGINT', () => { srv.kill(); process.exit(1); });
