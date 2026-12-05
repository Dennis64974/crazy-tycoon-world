// Parkour test + screenshots:  SHOT_PORT=4517 SHOT_DBG=9356 node scripts/shot-parkour.js [1-1 2-3 ...] [--play] [--cams]
// Throwaway server (temp save, PKR_TEST=1), headless Chrome, signs up, goes to the Parkour Park, checks the physics
// (jump height, falling, landing, a wall stops you, hazards send you back), finishes a run through the server (the clock
// check must reject a too-fast run and accept a real one), and saves PNGs into the OS temp folder (paths printed).
// Fails (exit 1) on a page error, a server error or a failed check.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
const PORT = +process.env.SHOT_PORT || 4517, DBG = +process.env.SHOT_DBG || 9356;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-pshot-')), OUT = path.join(os.tmpdir(), 'ct-pkr-shots'); fs.mkdirSync(OUT, { recursive: true });
const args = process.argv.slice(2), levels = args.filter((a) => !a.startsWith('--')), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browserPath = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
let srvLog = '', bad = 0;
const check = (okk, what) => { console.log((okk ? '✅ ' : '❌ ') + what); if (!okk) bad++; };
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), SAVE_FILE: path.join(TMP, 'world.json'), DEV_CASH: '1e9', PKR_TEST: '1' } });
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
  const snap = async (name) => { const s = await cmd('Page.captureScreenshot', { format: 'png' }); const f = path.join(OUT, name + '.png'); fs.writeFileSync(f, Buffer.from(s.data, 'base64')); console.log('📸 ' + f); };
  const shot = async (name) => { await ev(`window.__ct.closeModal && window.__ct.closeModal(); true`); await wait(250); await snap(name); };
  await cmd('Page.navigate', { url: `http://localhost:${PORT}/` }); await wait(4000);
  await ev(`document.getElementById('userInput').value='pkr${Date.now() % 100000}'; document.getElementById('passInput').value='testpass123'; document.getElementById('signupBtn').click(); true`); await wait(4000);
  await ev(`(()=>{const b=[...document.querySelectorAll('#modalBody button')].find(b=>b.textContent.includes('Keep')); if(b) b.click(); return true;})()`); await wait(1000);
  await ev(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'})); true`);
  const send = (m) => ev(`window.__ct.send(${JSON.stringify(m)}); true`);
  const V = (expr) => ev(`(()=>{const V=window.__ct.pkMode().V; return ${expr};})()`);
  const key = (k, down) => ev(`window.dispatchEvent(new KeyboardEvent('${down ? 'keydown' : 'keyup'}',{key:${JSON.stringify(k)}})); true`);

  // ---- the park ----
  await send({ t: 'pkrEnter' }); await wait(2500);
  check(await ev(`!!window.__ct.S.inPkr`), 'entered the Parkour Park');
  await ev(`window.__ct.S.cam.yaw = 0; window.__ct.S.cam.look = -0.15; true`); await wait(600); await shot('pkr-hub');
  console.log('   fps in this browser: ' + await ev(`new Promise((r)=>{let n=0;const t0=performance.now();const f=()=>{n++; if(performance.now()-t0<1000) requestAnimationFrame(f); else r(n);}; requestAnimationFrame(f);})`));
  // physics, stepped directly (pkMode().sim), so the result does not depend on the frame rate
  const phys = await ev(`(()=>{
    const M=window.__ct.pkMode(), V=M.V, S=window.__ct.S, out={};
    const reset=(x,y)=>{ V.x=x; V.y=y; V.z=0; V.vx=V.vy=V.vz=0; V.ground=-1; V.grap=null; V.dashT=0; V.dashCd=0; V.dead=0; M.sim(0.2); };
    const keys=(w)=>{ S.keys.w=w; };
    S.cam.yaw=0; S.cam.look=0;
    reset(0,2); out.stand=V.ground>=0 && Math.abs(V.z)<0.01;
    M.jumpPress(); V.held=false; let apex=0; for(let i=0;i<120;i++){ M.sim(1/120); apex=Math.max(apex,V.z); } M.sim(0.6); out.apex=apex; out.landed=V.ground>=0;
    /* a sprinting jump on the flat: how far (the plaza runs from y 12 to -16) */
    V.mv={dj:true,wj:true,dash:true,glide:true,grapple:true};
    const runJump=(dj,dsh)=>{ reset(6,11.5); keys(true); M.sim(0.8); const y0=V.y; M.jumpPress(); V.held=false; let up=false,dd=false,t=0,top=0; for(let i=0;i<400;i++){ M.sim(1/120); t+=1/120; top=Math.max(top,V.z); if(V.vz<=0) up=true; if(dj&&up&&!dd&&V.vz<=0){ M.jumpPress(); V.held=false; dd=true; } if(dsh&&dd&&t>0.9&&!V.dashUsed&&V.dashCd<=0) M.dash(); if(V.ground>=0&&t>0.1) break; } keys(false); return [Math.abs(V.y-y0), top]; };
    [out.run, out.runTop]=runJump(false,false); [out.dj, out.djTop]=runJump(true,false); [out.djDash]=runJump(true,true);
    reset(6,11.5); keys(true); M.sim(0.8); { const y0=V.y; M.jumpPress(); V.held=false; let t=0, dd=false; for(let i=0;i<900;i++){ M.sim(1/120); t+=1/120; if(!dd&&V.vz<=0){ M.jumpPress(); dd=true; } if(V.ground>=0&&t>0.1) break; } out.glide=Math.abs(V.y-y0); } keys(false);
    /* wall jumps: climb the practice wall pair (x 4.6 | 7.4, 6 m tall) by kicking from wall to wall */
    reset(6,7); S.cam.yaw=-Math.PI/2; keys(true); M.jumpPress(); V.held=false; let wz=0, kicks=0;
    for(let i=0;i<480;i++){ M.sim(1/120); wz=Math.max(wz,V.z); if(V.wallN && V.T-V.wallT<0.05 && V.vz<1.5 && V.ground<0){ M.jumpPress(); V.held=false; S.cam.yaw = V.wallN[0]>0 ? -Math.PI/2 : Math.PI/2; kicks++; } if(V.ground>=0 && V.z>5.5) break; }
    keys(false); out.wallTop=wz; out.kicks=kicks; out.onTop=V.ground>=0&&V.z>5.5;
    /* grapple: the park's anchor at (6, -4, 6) */
    reset(6,4); S.cam.yaw=0; S.cam.look=Math.atan2(6-1.4, 8); M.sim(0.1); M.grapple(); out.grap=!!V.grap; let gz=0; for(let i=0;i<240;i++){ M.sim(1/120); gz=Math.max(gz,V.z); } out.grapZ=gz; S.cam.look=0;
    /* a wall stops you (the wall pair's left wall: x 4..4.6) */
    reset(2,7); S.cam.yaw=-Math.PI/2; keys(true); M.sim(1); keys(false); out.wallX=V.x; S.cam.yaw=0;
    /* falling off the world sends you back */
    V.mv=window.PKR.moves(S.me.pkr); V.z=V.killZ-1; V.ground=-1; M.sim(1.2); out.backZ=V.z; out.backY=V.y;
    return out; })()`);
  console.log('   physics', JSON.stringify(Object.fromEntries(Object.entries(phys || {}).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(2) : v]))));
  check(phys.stand, 'standing on the plaza'); check(phys.apex > 1.45 && phys.apex < 1.8, `jump apex ${phys.apex.toFixed(2)} m (about 1.6)`); check(phys.landed, 'landed again');
  check(phys.run > 6 && phys.run < 8.5, `a sprinting jump goes ${phys.run.toFixed(1)} m (course gaps are at most 5.1 m)`);
  check(phys.djTop > 2.7, `a double jump reaches ${phys.djTop.toFixed(2)} m (high steps are at most 2.6 m)`); check(phys.dj > 10.5, `a double jump goes ${phys.dj.toFixed(1)} m (long gaps are at most 10 m)`);
  check(phys.djDash > 13.5, `double jump + dash goes ${phys.djDash.toFixed(1)} m (dash gaps are at most 13 m)`);
  check(phys.glide > phys.dj + 3, `gliding goes further than a double jump (${phys.glide.toFixed(1)} m vs ${phys.dj.toFixed(1)} m on the flat)`);
  check(phys.wallTop > 5.5, `wall jumps climb a 6 m wall pair (${phys.wallTop.toFixed(2)} m, ${phys.kicks} kicks${phys.onTop ? ", standing on top" : ""})`);
  check(phys.grap && phys.grapZ > 4, `the grapple pulls you up to the anchor (${phys.grapZ.toFixed(2)} m)`);
  check(phys.wallX < 4 && phys.wallX > 3.5, `a wall stops you (x ${phys.wallX.toFixed(2)})`); check(Math.abs(phys.backZ) < 0.1, 'falling sends you back to the start');
  // the menu
  await ev(`window.__ct.openModal('pkr'); true`); await wait(700); await snap('pkr-menu');
  for (const t of ['trials', 'endless', 'shop', 'style', 'moves']) { await ev(`(()=>{const b=[...document.querySelectorAll('#modalBody .tabs .btn')].find(b=>b.textContent.toLowerCase().includes('${t}')); if(b) b.click(); return true;})()`); await wait(250); }
  await snap('pkr-menu-moves'); await ev(`window.__ct.closeModal(); true`);

  // ---- a real run: 1-1 (too fast is refused, a real time counts) ----
  await send({ t: 'pkrStart', k: 'lv', id: '1-1' }); await wait(1500);
  check((await V('V.place')) === '1-1' || (await V('V.place')) === 'lv', 'level 1-1 started');
  await ev(`window.__ct.S.cam.yaw = 0; window.__ct.S.cam.look = -0.2; true`); await wait(500); await shot('pkr-1-1');
  if (args.includes('--cams')) { const seen = []; for (let c = 0; c < 6; c++) { await ev(`window.__ct.closeModal(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true, cancelable: true })); true`); await wait(500); seen.push(await V('V.cam')); await shot('pkr-cam' + c); } check(seen.join() === '2,3,4,5,0,1', 'V cycles the six Parkour cameras (' + seen.join() + ')'); check(await ev("document.getElementById('modal').classList.contains('hidden')"), 'V in Parkour does not open the Tower menu'); }
  // too fast: teleport onto the finish right away
  const tele = `(()=>{const V=window.__ct.pkMode().V; V.run.t0=performance.now()-500; const f=V.C.fin; V.x=f[0]; V.y=f[1]; V.z=f[2]+0.3; V.vx=V.vy=0; V.vz=-1; return true;})()`;
  await ev(tele); await wait(1500); const st0 = await ev(`(window.__ct.S.me.pkr.lv['1-1']||{}).t||0`); check(!st0, 'a too-fast finish is refused by the server');
  const minT = await ev(`window.PKR.minTime(window.PKR.levelCourse(window.PKR.levelById('1-1')))`);
  await send({ t: 'pkrStart', k: 'lv', id: '1-1' }); await wait(800);
  await ev(`(()=>{const V=window.__ct.pkMode().V; V.run.t0=performance.now(); return true;})()`); await wait(minT * 1000 + 600);
  await ev(`(()=>{const V=window.__ct.pkMode().V; for(let i=0;i<5;i++) V.got.add(i); V.gems.add(0); const f=V.C.fin; V.x=f[0]; V.y=f[1]; V.z=f[2]+0.3; V.vx=V.vy=0; V.vz=-1; return true;})()`); await wait(2200);
  const rec = await ev(`window.__ct.S.me.pkr.lv['1-1']||null`), coins = await ev(`window.__ct.S.me.pkr.coins`);
  check(rec && rec.t > 0, `a real finish counts (${rec ? (rec.t / 1000).toFixed(2) + ' s' : 'none'}, 🪙 ${coins})`);
  check(!!(await ev(`!document.getElementById('pkrResult').classList.contains('hidden')`)), 'the result card shows'); await snap('pkr-result');
  check((await ev(`window.__ct.S.me.pkr.gems['1-1']||0`)) === 1, 'the gem was saved');

  // ---- every level's look (and the trials / endless) ----
  await send({ t: 'pkrDev', all: true, coins: 99999 }); await wait(600);
  for (const L of levels.length ? levels : ['2-3', '3-2', '4-3', '5-2']) { await send({ t: 'pkrStart', k: 'lv', id: L }); await wait(1800); await ev(`window.__ct.S.cam.yaw = 0.15; window.__ct.S.cam.look = -0.18; true`); await wait(600); await shot('pkr-' + L); }
  await send({ t: 'pkrStart', k: 'end' }); await wait(1800); await shot('pkr-endless');
  // endless: grow a chunk by standing on the last chunk, then end the run
  await ev(`(()=>{const V=window.__ct.pkMode().V, C=V.C, at=C.chunks[C.chunks.length-1].at, q=C.P[at+2]; V.x=(q.b[0]+q.b[3])/2; V.y=(q.b[1]+q.b[4])/2; V.z=q.b[5]+0.2; V.vz=-1; return true;})()`); await wait(800);
  check((await V('V.chunks')) >= 3, `the Endless Spire grows as you climb (${await V('V.chunks')} chunks)`);
  await ev(`(()=>{const V=window.__ct.pkMode().V; V.hearts=1; V.maxZ=3; V.z=-999; return true;})()`); await wait(1600);
  check(!!(await ev(`window.__ct.S.me.pkr.endRuns > 0`)), 'an Endless run is saved when your hearts run out');
  // the shop
  const c0 = await ev(`window.__ct.S.me.pkr.coins`); await send({ t: 'pkrBuy', k: 'up', id: 'speed' }); await send({ t: 'pkrBuy', k: 'cos', id: 'trail_pk_speed' }); await wait(700);
  check((await ev(`window.__ct.S.me.pkr.up.speed`)) === 1 && (await ev(`window.__ct.S.me.cos.own.includes('trail_pk_speed')`)) && (await ev(`window.__ct.S.me.pkr.coins`)) < c0, 'the shop sells an upgrade and a cosmetic');
  await send({ t: 'pkrLeave' }); await wait(1500); check(!(await ev(`!!window.__ct.S.inPkr`)), 'left Parkour');

  const errs = errors.filter((e) => !/WebSocket|favicon|ERR_/.test(e));
  if (errs.length) console.log('❌ page errors:\n  ' + errs.slice(0, 10).join('\n  '));
  const se = srvLog.split('\n').filter((l) => /TypeError|ReferenceError|Cannot read|is not a function|handler error/.test(l)); if (se.length) console.log('❌ server errors:\n  ' + se.slice(0, 6).join('\n  '));
  finish(errs.length || se.length || bad ? 1 : 0);
})().catch((e) => { console.log('❌ crashed', e); finish(1); });
