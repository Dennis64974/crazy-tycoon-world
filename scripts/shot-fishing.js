// Fishing screenshots:  SHOT_PORT=4514 SHOT_DBG=9353 node scripts/shot-fishing.js [harbor marsh lagoon caldera] [--fight]
// Throwaway server (temp save), headless Chrome, signs up, goes fishing (a test hook gives levels/crew so every island opens),
// casts, and saves PNGs into the OS temp folder (paths printed). Fails (exit 1) if the page threw an error.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
const PORT = +process.env.SHOT_PORT || 4514, DBG = +process.env.SHOT_DBG || 9353;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-fshot-')), OUT = path.join(os.tmpdir(), 'ct-fish-shots'); fs.mkdirSync(OUT, { recursive: true });
const args = process.argv.slice(2), zones = args.filter((a) => !a.startsWith('--')), fight = args.includes('--fight'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browserPath = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
let srvLog = '';
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), SAVE_FILE: path.join(TMP, 'world.json'), DEV_CASH: '1e9', FISH_TEST: '1' } });
srv.stdout.on('data', (d) => (srvLog += d)); srv.stderr.on('data', (d) => (srvLog += d));
const browser = spawn(browserPath, ['--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${path.join(TMP, 'profile')}`, '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore' });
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
  const shot = async (name) => { await ev(`window.__ct.closeModal && window.__ct.closeModal(); true`); await wait(200); const s = await cmd('Page.captureScreenshot', { format: 'png' }); const f = path.join(OUT, name + '.png'); fs.writeFileSync(f, Buffer.from(s.data, 'base64')); console.log('📸 ' + f); };
  await cmd('Page.navigate', { url: `http://localhost:${PORT}/` }); await wait(4000);
  await ev(`document.getElementById('userInput').value='fsh${Date.now() % 100000}'; document.getElementById('passInput').value='testpass123'; document.getElementById('signupBtn').click(); true`); await wait(4000);
  await ev(`(()=>{const b=[...document.querySelectorAll('#modalBody button')].find(b=>b.textContent.includes('Keep')); if(b) b.click(); return true;})()`); await wait(1000);
  await ev(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'})); true`);
  const send = (m) => ev(`window.__ct.send(${JSON.stringify(m)}); true`);
  await send({ t: 'fishDev', lv: 50, crew: true, shells: 1e9, hp: 1 }); await wait(500);
  await send({ t: 'fishEnter' }); await wait(2500);
  for (const z of zones.length ? zones : ['harbor']) {
    if (z === 'caldera') await send({ t: 'fishDev', rod: 'inferno' }); else await send({ t: 'fishDev', rod: 'legend' });
    await send({ t: 'fishTravel', zone: z }); await wait(2500);
    await ev(`window.__ct.S.cam.yaw = 0.25; window.__ct.S.cam.look = -0.18; true`); await wait(300);
    await ev(`window.__ct.fishMode().click(0); true`); await wait(1200);
    if (fight) { await send({ t: 'fishDev', spawn: z === 'caldera' ? 'magmacrab' : z === 'lagoon' ? 'reefshark' : z === 'marsh' ? 'gatorgrub' : 'reefcrab', n: 3 }); await send({ t: 'fishDev', hp: 1 }); await wait(1300); }
    await shot('fish-' + z);
  }
  if (args.includes('--loop')) {   /* play: cast, wait for the splash, reel in (real clicks through the client), then harpoon a creature */
    await send({ t: 'fishTravel', zone: 'harbor' }); await send({ t: 'fishDev', rod: 'legend' }); await wait(1500); await ev(`window.__ct.S.cam.yaw = 0.3; window.__ct.S.cam.look = -0.2; true`);
    const before = await ev(`window.__ct.S.me.fish.st.casts || 0`); await ev(`window.__ct.fishMode().V.auto = true; true`);   /* the fight: hit every prompt on time */
    for (let i = 0; i < 5; i++) { await ev(`window.__ct.fishMode().click(0); true`); for (let k = 0; k < 220; k++) { await wait(150); if (await ev(`(()=>{const c=window.__ct.fishMode().V.cast;return !!(c&&c.state==='wait'&&c.bite&&performance.now()>=c.bite+80);})()`)) break; } await ev(`window.__ct.fishMode().click(0); true`); for (let k = 0; k < 80; k++) { await wait(150);  if (await ev(`!window.__ct.fishMode().V.cast`)) break; } if (process.env.FISH_DEBUG) console.log('  cast', i, await ev(`JSON.stringify([window.__ct.fishMode().V.lastRes, window.__ct.fishMode().V.prompt])`)); }
    const after = await ev(`window.__ct.S.me.fish.st.casts || 0`); console.log(after - before >= 4 ? '✅' : '❌', 'reeled in', after - before, 'of 5 casts through the client');
    await send({ t: 'fishDev', spawn: 'bogsquid', n: 1 }); await wait(700); const k0 = await ev(`window.__ct.S.me.fish.st.kills || 0`);
    for (let i = 0; i < 30; i++) { await ev(`(()=>{const M=window.__ct.fishMode(), V=M.V; const e=[...V.ents.values()][0]; if(!e) return 0; window.__ct.S.cam.yaw=Math.atan2(-(e.x-V.x),-(e.y-V.y)); window.__ct.S.cam.look=Math.atan2(0.4-1.6, Math.hypot(e.x-V.x,e.y-V.y)); M.click(2); return 1;})()`); await wait(420); }
    const k1 = await ev(`window.__ct.S.me.fish.st.kills || 0`); console.log(k1 > k0 ? '✅' : '❌', 'harpoon kills', k1 - k0); await shot('fish-loop');
    /* stills of one more catch: the fight panel and the fish flying in */
    await ev(`window.__ct.S.cam.yaw = 0.3; window.__ct.S.cam.look = -0.2; window.__ct.fishMode().click(0); true`);
    for (let k = 0; k < 220; k++) { await wait(150); if (await ev(`(()=>{const c=window.__ct.fishMode().V.cast;return !!(c&&c.state==='wait'&&c.bite&&performance.now()>=c.bite+80);})()`)) break; }
    await ev(`window.__ct.fishMode().click(0); true`); let fs0 = 0, ls0 = 0;
    for (let k = 0; k < 120 && !ls0; k++) { await wait(60); const st = await ev(`(()=>{const c=window.__ct.fishMode().V.cast;return c?c.state:'';})()`); if (st === 'fight' && !fs0 && k > 20) { fs0 = 1; await shot('fish-fight'); } if (st === 'land') { ls0 = 1; await wait(250); await shot('fish-land'); } }
  }
  await ev(`window.__ct.openModal('fish'); true`); await wait(800); { const s = await cmd('Page.captureScreenshot', { format: 'png' }); const f = path.join(OUT, 'fish-menu.png'); fs.writeFileSync(f, Buffer.from(s.data, 'base64')); console.log('📸 ' + f); }
  const errs = errors.filter((e) => !/WebSocket|favicon|ERR_/.test(e));
  if (errs.length) console.log('❌ page errors:\n  ' + errs.slice(0, 10).join('\n  '));
  const se = srvLog.split('\n').filter((l) => /TypeError|ReferenceError|Cannot read|is not a function|handler error/.test(l)); if (se.length) console.log('❌ server errors:\n  ' + se.slice(0, 6).join('\n  '));
  finish(errs.length || se.length ? 1 : 0);
})().catch((e) => { console.log('❌ crashed', e); finish(1); });
