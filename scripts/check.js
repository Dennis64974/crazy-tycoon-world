// One-command health check:  npm run check
//  1. syntax-checks server.js, shared/game.js and public/client.js
//  2. starts a throwaway game server (spare port, temp save file, dev cash; your real save is never touched)
//  3. opens the game in headless Chrome/Edge with a temp profile, signs up, keeps the plot, buys a line,
//     opens the World Map and Tower panel, saves a screenshot, and fails if the page threw any error.
// A syntax check alone can't catch load-order bugs (e.g. using a const before it is defined); this does.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
/* Several agents may run checks at once: each uses its own ports (see AGENTS.md), e.g. CHECK_PORT=3991 CHECK_DBG=9341 */
const PORT = +process.env.CHECK_PORT || 3990, DBG = +process.env.CHECK_DBG || 9340;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-check-'));
const SHOT = path.join(os.tmpdir(), 'ct-check-screenshot.png');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const fail = (msg) => { failed = true; console.log('❌ ' + msg); };
const ok = (msg) => console.log('✅ ' + msg);

// 1. syntax
for (const f of ['server.js', 'save-store.js', 'shared/game.js', 'scripts/online.js']) { try { execFileSync(process.execPath, ['--check', path.join(ROOT, f)], { stdio: 'pipe' }); ok('syntax ' + f); } catch (e) { fail(`syntax ${f}\n${e.stderr}`); } }
{ const mjs = path.join(TMP, 'client.mjs'); fs.copyFileSync(path.join(ROOT, 'public', 'client.js'), mjs);
  try { execFileSync(process.execPath, ['--check', mjs], { stdio: 'pipe' }); ok('syntax public/client.js'); } catch (e) { fail(`syntax public/client.js\n${e.stderr}`); } }
if (failed) process.exit(1);

// 2. browser
const BROWSERS = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'];
const browserPath = BROWSERS.find((p) => fs.existsSync(p));
if (!browserPath) { console.log('⚠️ No Chrome/Edge found; skipped the browser test.'); process.exit(0); }
let srvLog = '', srv = null;
const startSrv = () => { srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], env: { ...process.env, PORT: String(PORT), SAVE_FILE: path.join(TMP, 'world.json'), DEV_CASH: '200000' } }); srv.stdout.on('data', (d) => (srvLog += d)); srv.stderr.on('data', (d) => (srvLog += d)); };
startSrv();
const browser = spawn(browserPath, ['--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${path.join(TMP, 'profile')}`, '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1280,800', 'about:blank']);
const getJSON = (u) => new Promise((res, rej) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej));
const finish = (code) => { try { browser.kill(); } catch {} try { srv.kill(); } catch {} setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} process.exit(code); }, 500); };

(async () => {
  let targets; for (let i = 0; i < 60; i++) { try { targets = await getJSON(`http://127.0.0.1:${DBG}/json`); if (targets.find((t) => t.type === 'page')) break; } catch {} await wait(250); }
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  let id = 0; const pending = new Map(), errors = [];
  const cmd = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
    // errors caught by the client (e.g. a message handler that throws) only reach the console: count them too
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('console: ' + m.params.args.map((a) => a.description || a.value).join(' ').split('\n').slice(0, 3).join(' | '));
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n').slice(0, 3).join(' | ')); });
  await new Promise((r) => ws.on('open', r)); await cmd('Runtime.enable'); await cmd('Page.enable');
  const ev = async (expr) => (await cmd('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.value;
  const key = (k) => ev(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'${k}'})); true`);
  const click = (txt) => ev(`(()=>{const b=[...document.querySelectorAll('#modalBody button')].find(b=>b.textContent.includes(${JSON.stringify(txt)})&&!b.disabled); if(b){b.click(); return true;} return false;})()`);
  const modalText = () => ev(`document.getElementById('modalBody').innerText`);

  await cmd('Page.navigate', { url: `http://localhost:${PORT}/` }); await wait(4000);
  (await ev(`!document.getElementById('login').classList.contains('hidden')`)) ? ok('login screen shows') : fail('login screen missing (page script probably crashed on load)');
  await ev(`document.getElementById('userInput').value='check${Date.now() % 100000}'; document.getElementById('passInput').value='testpass123'; document.getElementById('signupBtn').click(); true`); await wait(4000);
  (await ev(`!document.getElementById('hud').classList.contains('hidden')`)) ? ok('sign-up gets into the game') : fail('sign-up did not reach the game: ' + (await ev(`document.getElementById('loginStatus').textContent`)));
  (await modalText()).includes('Choose your plot') ? ok('plot picker opens for a new player') : fail('plot picker did not open');
  await click('Keep'); await wait(1200); await key('Escape');
  // pad towers have no conveyor lines: B opens the Tower panel
  await key('b'); await wait(800);
  (await modalText()).includes('walking over the pads') ? ok('B opens the Tower panel on a pad tower') : fail('B should open the Tower panel');
  await key('Escape');
  // buy a pad, standing on it (the wallet itself: scripts/test-wallet.js); the old conveyor lines must refuse the money
  const pad0 = JSON.parse(await ev(`(() => { const P = window.PADS, p = P.availablePads([], 'foundry').sort((a, b) => a.cost - b.cost)[0]; window.__ct.send({ t: 'padAttach', floor: 0 }); return JSON.stringify({ id: p.id, pos: p.pos, cash: window.__ct.S.me.cash, lines: window.__ct.S.me.counts.dropper }); })()`)); await wait(500);
  await ev(`window.__ct.send({ t: 'padMove', x: ${pad0.pos[0]}, z: ${pad0.pos[1]} }); window.__ct.send({ t: 'padBuy', id: ${JSON.stringify(pad0.id)} }); window.__ct.send({ t: 'buyLine', f: 0 }); true`); await wait(1800);
  const pad1 = JSON.parse(await ev(`JSON.stringify({ owned: window.__ct.pads().state().owned, cash: window.__ct.S.me.cash, lines: window.__ct.S.me.counts.dropper })`));
  pad1.owned.includes(pad0.id) && pad1.lines === pad0.lines ? ok('buying a pad works, and the old conveyor lines refuse the money') : fail('buying a pad failed: ' + JSON.stringify([pad0, pad1]));
  await key('k'); await wait(700);
  (await modalText()).includes('Perks') ? ok('Perks menu opens') : fail('Perks menu did not open');
  await key('Escape');
  await key('Escape'); await key('m'); await wait(2000);
  (await ev(`!document.getElementById('mapHint').classList.contains('hidden')`)) ? ok('World Map opens') : fail('World Map did not open');
  { const z = await ev(`JSON.stringify(window.__ct.zAudit())`); const zl = JSON.parse(z || '[]'); zl.length ? fail('z-fighting: overlapping surfaces at the same height (use decal() and lift them):\n   ' + zl.slice(0, 8).join('\n   ')) : ok('no z-fighting surfaces in view'); }
  await key('m'); await key('v'); await wait(800);
  (await modalText()).includes('Your tower') ? ok('Tower panel opens') : fail('Tower panel did not render');
  await key('Escape'); await wait(500);
  // every menu renders (catches menus that still use removed code)
  { const kinds = ['pkr', 'armory', 'boosts', 'crates', 'enchants', 'feedback', 'goals', 'guild', 'help', 'lines', 'medals', 'menu', 'news', 'prestige', 'profile', 'ranks', 'style', 'tower', 'travel', 'works'], empty = [];
    for (const kd of kinds) { await ev(`window.__ct.openModal('${kd}'); true`); await wait(250); if (!(await modalText()).trim()) empty.push(kd); }
    await ev('window.__ct.closeModal(); true'); empty.length ? fail('menus rendered empty: ' + empty.join(', ')) : ok(`all ${kinds.length} menus open`); }
  // 🐱 Purr Tycoon panel (key 4): opens, shows Laser Pointer + a ??? silhouette, a pet counts, closes
  { await ev("window.__ct.purr().open(); true"); await wait(1500);
    const st = await ev("(()=>{const r=window.__ct.purr().state(); document.getElementById('puCat').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:300,clientY:300})); return JSON.stringify({u:document.querySelectorAll('#puUnits [data-u]').length, fog:document.querySelectorAll('#puUnits .fog').length, b:r&&r.b});})()");
    await wait(600); const pets = await ev("window.__ct.purr().state().pets"); await ev("window.__ct.purr().close(); true"); await wait(300);
    const o = JSON.parse(st); (o.u >= 2 && o.fog >= 1 && pets >= 1 && !(await ev("window.__ct.purr().isOpen()"))) ? ok('Purr Tycoon opens (units + ??? fog), a pet counts, closes') : fail('Purr Tycoon panel: ' + st + ' pets=' + pets); }
  // an update restart (what npm run online does): the page must ride it out and come back logged in by itself
  { const old = srv, gone = new Promise((r) => old.once('exit', r)); old.send({ cmd: 'shutdown' }); await gone; await wait(600);
    const notice = await ev(`(document.getElementById('netNotice')||{}).textContent||''`); startSrv(); await wait(5000);
    (notice.includes('Updating') && await ev(`window.__ct.S.connected && document.getElementById('netNotice').classList.contains('hidden') && document.getElementById('login').classList.contains('hidden')`))
      ? ok('survives a server restart (shows "Updating", reconnects, stays logged in)') : fail(`server restart: notice="${notice}", connected=${await ev('window.__ct.S.connected')}`); }
  await wait(1000);
  const shot = await cmd('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(SHOT, Buffer.from(shot.data, 'base64'));
  console.log('📸 screenshot: ' + SHOT);
  if (errors.length) fail('page errors:\n   ' + errors.join('\n   ')); else ok('no page errors');
  if (/Error|EADDRINUSE/.test(srvLog)) fail('server log:\n' + srvLog);
  console.log(failed ? '\nCHECK FAILED' : '\nALL CHECKS PASSED');
  ws.close(); finish(failed ? 1 : 0);
})().catch((e) => { console.log('❌ check crashed: ' + e.stack); finish(1); });
