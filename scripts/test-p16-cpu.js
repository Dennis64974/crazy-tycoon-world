'use strict';
// Verification test for [P16 part 2]: lazy offline simulation, offline catch-up, cached leaderboard, and snapshot wire compatibility.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));

const PORT = Number(process.env.PORT) || 4655;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-p16-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const srv = spawn(process.execPath, ['server.js'], {
  cwd: ROOT,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, PORT: String(PORT), SAVE_FILE: path.join(TMP, 'w.json'), DEV_CASH: '1e9', LEGACY_LINES: '1', PERF_LOG: '1' }
});

let perfLines = [], errLines = [];
srv.stdout.setEncoding('utf8');
srv.stdout.on('data', (c) => {
  for (const l of c.split('\n')) {
    if (l.includes('[perf]')) perfLines.push(l.trim());
    if (/error/i.test(l)) errLines.push(l.trim());
  }
});
srv.stderr.setEncoding('utf8');
srv.stderr.on('data', (c) => { for (const l of c.split('\n')) if (l.trim()) errLines.push(l.trim()); });

function connect(user, pass, mode = 'signup') {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/`);
    const msgs = [], byType = {};
    const send = (o) => ws.send(JSON.stringify(o));
    let welcome = null, lastMe = null, lastLb = null, badJson = 0, wCount = 0;
    ws.on('open', () => send({ t: mode, user, pass }));
    ws.on('message', (raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { badJson++; return; }
      msgs.push(m);
      byType[m.t] = (byType[m.t] || 0) + 1;
      if (m.t === 'welcome') { welcome = m; resolve({ ws, send, msgs, byType, get welcome() { return welcome; }, get lastMe() { return lastMe; }, get lastLb() { return lastLb; }, get badJson() { return badJson; }, get wCount() { return wCount; } }); }
      else if (m.t === 'me') lastMe = Object.assign(lastMe || {}, m);
      else if (m.t === 'lb') lastLb = m;
      else if (m.t === 'w') wCount++;
      else if (m.t === 'authErr') reject(new Error('authErr: ' + m.text));
    });
    ws.on('error', reject);
  });
}

(async () => {
  try {
    for (let i = 0; i < 40; i++) {
      try { await new Promise((res, rej) => { const w = new WebSocket(`ws://127.0.0.1:${PORT}/`); w.on('open', () => { w.close(); res(); }); w.on('error', rej); }); break; }
      catch { await wait(250); }
    }

    // 1. Create player A, build a floor & line, verify production, then disconnect
    const a1 = await connect('p16_alpha', 'secret123', 'signup');
    a1.send({ t: 'pickPlot', keep: true });
    a1.send({ t: 'buildFloor', n: 1 });
    await wait(300);
    a1.send({ t: 'buyLine', f: 0 });
    await wait(1200);
    const prodBefore = a1.lastMe ? a1.lastMe.prod : 0;
    const vaultBefore = a1.lastMe ? a1.lastMe.vault : 0;
    if (!(prodBefore > 0)) throw new Error('Expected prod > 0 after buying line, got ' + prodBefore);
    a1.ws.close();

    // 2. Create 20 offline accounts that disconnect immediately
    for (let i = 0; i < 20; i++) {
      const c = await connect(`p16_off_${i}`, 'secret123', 'signup');
      c.send({ t: 'pickPlot', keep: true });
      c.ws.close();
    }

    // 3. Wait 3.5 seconds while p16_alpha is offline, then log back in and check offline catch-up vault!
    await wait(3500);
    const a2 = await connect('p16_alpha', 'secret123', 'login');
    await wait(600);
    const vaultAfter = a2.lastMe ? a2.lastMe.vault : 0;
    if (!(vaultAfter > vaultBefore)) throw new Error(`Expected offline catch-up vault > ${vaultBefore}, got ${vaultAfter}`);

    // 4. Connect player B, both travel to Capital, verify 'w' snapshots parse cleanly and include each other
    const b = await connect('p16_beta', 'secret123', 'signup');
    b.send({ t: 'pickPlot', keep: true });
    a2.send({ t: 'travel', to: 0 });
    b.send({ t: 'travel', to: 0 });
    await wait(1200);
    const wWithB = a2.msgs.filter((m) => m.t === 'w' && Array.isArray(m.players) && m.players.some((p) => p.id === b.welcome.id));
    if (!wWithB.length) throw new Error('Expected player A to see player B in Capital w snapshots');
    const firstSeenB = wWithB[0].players.find((p) => p.id === b.welcome.id);
    if (!firstSeenB.n || typeof firstSeenB.x !== 'number' || typeof firstSeenB.y !== 'number') {
      throw new Error('Malformed first-seen player entry in w snapshot: ' + JSON.stringify(firstSeenB));
    }
    if (a2.badJson || b.badJson) throw new Error(`Invalid JSON frames detected: a=${a2.badJson}, b=${b.badJson}`);

    // 5. Verify leaderboard received and has total >= 22
    if (!a2.lastLb || a2.lastLb.total < 22) throw new Error('Expected leaderboard total >= 22, got ' + JSON.stringify(a2.lastLb && a2.lastLb.total));

    // 6. Wait for PERF_LOG to verify sims === online (2, not 22!)
    await wait(5500);
    const lastPerf = perfLines[perfLines.length - 1] || '';
    const mSims = lastPerf.match(/sims (\d+)/);
    if (!mSims || Number(mSims[1]) !== 2) throw new Error(`Expected sims === 2 (only online players), got "${lastPerf}"`);

    a2.ws.close(); b.ws.close();
    if (errLines.length) throw new Error('Server error lines: ' + errLines.join(' | '));
    console.log(`PASS · offline catch-up vault ${vaultBefore} -> ${vaultAfter} (prod ${prodBefore.toFixed(1)}/s) · w snapshots valid (${wWithB.length} with peer) · lb total ${a2.lastLb.total} · ${lastPerf}`);
  } finally {
    srv.kill();
    setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} }, 500);
  }
})().catch((e) => { console.error('FAIL:', e); process.exit(1); });
