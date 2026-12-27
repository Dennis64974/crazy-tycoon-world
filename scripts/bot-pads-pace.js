'use strict';
// Live pacing bot: a new player who walks 2 s per pad, buys the cheapest open pad and picks Steady. Prints when each floor opens.
// Run: node scripts/bot-pads-pace.js [minutes=20]   (PACE_PORT, default 4755; throwaway save)
const { spawn } = require('child_process'); const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..'), WebSocket = require(path.join(ROOT, 'node_modules', 'ws')), PADS = require(path.join(ROOT, 'shared', 'pads.js'));
const PORT = +(process.env.PACE_PORT || 4755), MIN = +(process.argv[2] || 20), GAP = +(process.env.PACE_GAP || 2000), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-pace-'));
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, PORT: String(PORT), SAVE_FILE: path.join(tmp, 'w.json') } });
(async () => {
  await wait(3000); const ws = new WebSocket(`ws://127.0.0.1:${PORT}`), send = (m) => ws.send(JSON.stringify(m));
  let st = {}, fev = {}, hot = 0, n = 0; const seen = {};
  ws.on('message', (r) => { const m = JSON.parse(r); if (m.t === 'padState' || m.t === 'padGot') Object.assign(st, m); if (m.t === 'feverState') fev = m; });
  await new Promise((r) => ws.on('open', r)); send({ t: 'signup', user: 'paceBot', pass: 'testpass123' }); await wait(1000); send({ t: 'padEnter' }); await wait(400);
  const t0 = Date.now(); let floor = 0;
  while (Date.now() - t0 < MIN * 60000 && (st.unlockedFloors || 1) < 11) {
    const mins = ((Date.now() - t0) / 60000).toFixed(1); n++; if (fev.feverActive && fev.feverEndsAt > Date.now()) hot++;
    if (!seen[st.unlockedFloors]) { seen[st.unlockedFloors] = 1; console.log(`Floor ${st.unlockedFloors} open at ${mins} min · $${Math.round(st.cash)} · $${Math.round(st.totalIncome)}/s · Fever ${Math.round(100 * hot / n)}% of the time`); }
    if (st.unlockedFloors - 1 > floor) { floor = st.unlockedFloors - 1; send({ t: 'padGotoFloor', floor }); await wait(300); continue; }
    if (st.focusReady && !st.focus) { send({ t: 'padFocus', focus: 'steady' }); await wait(200); }
    const theme = PADS.floorMeta(st.floor).themeId, open = PADS.availablePads(st.owned, theme).sort((a, b) => a.cost - b.cost)[0]; if (!open) { await wait(300); continue; }
    const c = PADS.padCost(open, st.floor, st.trait); send({ t: 'padSync' }); await wait(60);
    if (st.cash < c) { await wait(Math.min(2000, 250)); continue; }
    await wait(GAP); send({ t: 'padMove', x: open.pos[0], z: open.pos[1] }); send({ t: 'padBuy', id: open.id }); await wait(120);
  }
  console.log('end', ((Date.now() - t0) / 60000).toFixed(1), 'min, floor', st.unlockedFloors); ws.close(); srv.kill(); process.exit(0);
})();
