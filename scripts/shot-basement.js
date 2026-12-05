// Basement screenshots for checking visuals:  SHOT_PORT=4513 SHOT_DBG=9352 node scripts/shot-basement.js [floors...] [--gallery] [--guns]
// Throwaway server (temp save, BSM_TEST=1), headless Chrome, signs up, enters the Basement, jumps to each floor (god mode)
// and saves a PNG per floor into the OS temp folder (paths printed). --gallery: every Basement enemy model in a grid.
// --guns: the first-person view of every gun. Fails (exit 1) if the page threw any error.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
const PORT = +process.env.SHOT_PORT || 4513, DBG = +process.env.SHOT_DBG || 9352;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-shot-')), OUT = path.join(os.tmpdir(), 'ct-bsm-shots'); fs.mkdirSync(OUT, { recursive: true });
const args = process.argv.slice(2), floors = args.filter((a) => /^\d+$/.test(a)).map(Number), gallery = args.includes('--gallery'), guns = args.includes('--guns'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const W = +process.env.SHOT_W || 1280, H = +process.env.SHOT_H || 800;
const browserPath = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
let srvLog = '';
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), SAVE_FILE: path.join(TMP, 'world.json'), DEV_CASH: '1e9', BSM_TEST: '1' } });
srv.stdout.on('data', (d) => (srvLog += d)); srv.stderr.on('data', (d) => (srvLog += d));
const browser = spawn(browserPath, ['--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${path.join(TMP, 'profile')}`, '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const getJSON = (u) => new Promise((res, rej) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej));
const finish = (code) => { try { browser.kill(); } catch {} try { srv.kill(); } catch {} setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} process.exit(code); }, 500); };
(async () => {
  await wait(2500);
  let targets; for (let i = 0; i < 60; i++) { try { targets = await getJSON(`http://127.0.0.1:${DBG}/json`); if (targets.find((t) => t.type === 'page')) break; } catch {} await wait(250); }
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  let id = 0; const pending = new Map(), errors = [];
  const cmd = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('console: ' + m.params.args.map((a) => a.description || a.value).join(' ').split('\n').slice(0, 3).join(' | '));
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n').slice(0, 3).join(' | ')); });
  await new Promise((r) => ws.on('open', r)); await cmd('Runtime.enable'); await cmd('Page.enable');
  const ev = async (expr) => { const r = await cmd('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) errors.push('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return r.result && r.result.value; };
  const shot = async (name, hideHud) => { await ev(`window.__ct.closeModal && window.__ct.closeModal(); document.getElementById('hud').style.visibility='${hideHud ? 'hidden' : ''}'; true`); await wait(150); const s = await cmd('Page.captureScreenshot', { format: 'png' }); const f = path.join(OUT, name + '.png'); fs.writeFileSync(f, Buffer.from(s.data, 'base64')); console.log('📸 ' + f); };
  await cmd('Page.navigate', { url: `http://localhost:${PORT}/` }); await wait(4000);
  await ev(`document.getElementById('userInput').value='shot${Date.now() % 100000}'; document.getElementById('passInput').value='testpass123'; document.getElementById('signupBtn').click(); true`); await wait(4000);
  await ev(`(()=>{const b=[...document.querySelectorAll('#modalBody button')].find(b=>b.textContent.includes('Keep')); if(b) b.click(); return true;})()`); await wait(1000);
  await ev(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'})); true`);
  const send = (m) => ev(`window.__ct.send(${JSON.stringify(m)}); true`);
  await send({ t: 'enterBsm' }); await wait(2500);
  await send({ t: 'bsmDev', god: true, guns: true, best: 200, scrap: 1e15 }); await wait(500);
  if (gallery) { await ev(`window.__ct.bsmGallery && window.__ct.bsmGallery()`); await wait(9000); await shot('gallery', true); await ev(`window.__ct.bsmGallery && window.__ct.bsmGallery(false)`); }
  if (guns) { const ids = await ev(`G.GUN_IDS`); for (const g of ids) { await send({ t: 'bsmGun', id: g }); await wait(1500); await ev(`window.__ct.bsmPose && window.__ct.bsmPose(0, 0, 0)`); await wait(400); await shot('gun-' + g); } }
  for (const d of floors) {
    await send({ t: 'bsmDev', floor: d }); await wait(1500);
    await send({ t: 'bsmDev', release: true }); await wait(+process.env.SHOT_WAIT || 5000);
    await ev(`window.__ct.bsmPose && window.__ct.bsmPose(${process.env.SHOT_YAW || 0}, ${process.env.SHOT_LOOK || -0.12}, ${process.env.SHOT_BACK || 0})`); await wait(700);
    if (process.env.SHOT_TEL) for (let i = 0; i < 60; i++) { const n = await ev(`(()=>{const B=window.__ct.BSM;let n=0;for(const o of B.tels.values()) if(performance.now()-o.t0>(o.t1-o.t0)*0.5 || o.k==='sweep') n++; return n + B.rings.length;})()`); if (n > 0) break; await wait(150); }
    await shot('floor-' + d);
  }
  const errs = errors.filter((e) => !/WebSocket|favicon|ERR_/.test(e));
  if (errs.length) { console.log('❌ page errors:\n  ' + errs.slice(0, 10).join('\n  ')); }
  const se = srvLog.split('\n').filter((l) => /TypeError|ReferenceError|Cannot read|is not a function/.test(l)); if (se.length) console.log('❌ server errors:\n  ' + se.slice(0, 6).join('\n  '));
  finish(errs.length || se.length ? 1 : 0);
})().catch((e) => { console.log('❌ crashed', e); finish(1); });
