// Looks for z-fighting (flickering surfaces) in the whole game:  node scripts/zaudit-all.js [places...] [--glb] [--quick] [--list] [--flicker] [--all]
// Part 1 (--glb = only this): every .glb the game loads, checked in Node for faces lying in the same plane inside one file.
// Part 2: a throwaway server + headless Chrome is driven through every place (PLACES below; name some to run only those) and
// scripts/zaudit-core.js checks every visible triangle there: merged, instanced, rotated, slanted, .glb. --flicker also renders
// each find from slightly different distances and counts the pixels that change sides. Ports: ZA_PORT / ZA_DBG. Exit code 1 = finds.
// The map of what is covered and the accepted exceptions: ALLOW below.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { zAuditCore } = require('./zaudit-core.js');
const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2), has = (f) => args.includes(f), only = args.filter((a) => !a.startsWith('--')), wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Accepted finds: [place pattern, over|under pattern, reason]. Every line needs a reason.
const ALLOW = [];
const allowed = (place, f) => ALLOW.find(([p, q]) => p.test(place) && q.test(f.over + ' | ' + f.under));

// ---------------------------------------------------------------- .glb files
// far = how far away a model of this size can still be told apart; near = the world camera
async function auditGlbs(files) {
  const THREE = await import('three'), { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  globalThis.self ||= globalThis; const loader = new GLTFLoader(), out = [];
  loader.register(() => ({ name: 'NOTEX', loadTexture: () => Promise.resolve(new THREE.Texture()) }));   /* Node has no images; the audit only needs to know that a texture is there */
  for (const f of files) {
    const b = fs.readFileSync(f); let g; try { g = await loader.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''); } catch (e) { out.push({ file: f, error: String(e.message || e) }); continue; }
    const nodes = []; g.scene.traverse((o) => { if (o.isSkinnedMesh) nodes.push(o); }); for (const o of nodes) { const m = new THREE.Mesh(o.geometry, o.material); m.name = o.name; m.matrixAutoUpdate = false; m.matrix.copy(o.bindMatrix); o.parent.add(m); o.visible = false; }   /* characters: checked in their rest pose */
    out.push({ file: f, ...zAuditCore(g.scene, { far: 40, minOver: 1e-3, outside: true }) });
  }
  return out;
}
/* files the client code names; ${...} parts match anything; _originals / _previews are not loaded */
function usedGlbs() {
  const all = [], walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith('_')) continue; const p = path.join(d, e.name); e.isDirectory() ? walk(p) : e.name.endsWith('.glb') && all.push(p); } }; walk(path.join(ROOT, 'public', 'models'));
  const src = fs.readdirSync(path.join(ROOT, 'public')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(ROOT, 'public', f), 'utf8')).join('\n'), pats = [...new Set(src.match(/[\w./${}-]+\.glb/g) || [])].map((s) => new RegExp('(^|/)' + s.replace(/^\/?(public\/)?(models\/)?/, '').replace(/[.]/g, '\\.').replace(/\$\{[^}]*\}/g, '[^/]+') + '$'));
  return all.filter((f) => pats.some((p) => p.test(f.split(path.sep).join('/'))));
}
const show = (place, f) => `  ${place}: ${f.over}  OVER  ${f.under}${f.n > 1 ? ` (${f.n}x)` : ''}\n      gap ${f.gap} mm, area ${f.area} m2, flickers beyond ${f.from} m, at ${f.pos}, facing ${f.dir}${f.self ? ', same mesh' : ''}${f.pulled ? ', the LOWER one has the stronger decal()' : ''}${f.flick !== undefined ? `, ${f.flick} px flicker` : ''}`;

// ---------------------------------------------------------------- the game
const PLACES = {};
const place = (name, run) => (PLACES[name] = run);
/* each run(T): T.ev(js) in the page, T.send(msg), T.audit(label, optsJs, rootJs), T.until(js, ms) */
place('login', async (T) => { await T.audit('login sky', `{far:300}`); });
const FAR = 150;
place('tower', async (T) => {
  await T.home(); await T.audit('own tower, new player', `{at:T.pos(),radius:40,far:${FAR}}`);
  for (const [n, look] of [['kiosk', 0]]) await T.audit('own tower ' + n, `{at:T.pos(),radius:40,far:${FAR}}`, 'T.padRoot()');
});
/* every pad theme: nothing bought, a few pads, half, all but one, complete; read synchronously so the server's own state cannot overwrite it */
place('themes', async (T) => {
  await T.home(); const th = (await T.ev('PADS.THEME_ORDER')).slice(0, +process.env.ZA_THEMES || 99);
  for (let f = 0; f < th.length; f++) for (const k of [0, 0.15, 0.5, 0.95, 1]) await T.audit(`theme ${th[f]} ${Math.round(k * 100)}%`, `{at:T.floor(${f},${k}),radius:30,far:40}`, 'T.padRoot()');
  for (let f = 10; f < 40; f += 10) await T.audit(`theme foundry tier ${f / 10 + 1}`, `{at:T.floor(${f},1),radius:30,far:40}`, 'T.padRoot()');
  await T.audit('theme floor inside its tower shell', `{at:T.floor(0,1),radius:18,far:40}`);
});
place('visit', async (T) => { await T.neighbour(); if (!(await T.until('C.visit().pads && T.vfoot', 9000))) return T.miss('no neighbour tower to visit'); for (const f of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) await T.audit(`visitor's view, floor ${f + 1}`, `{at:T.visit(${f}),radius:26,far:40}`); });
place('streets', async (T) => { const c = await T.ev('[S().x,S().y]'); await T.home(); const h = await T.ev('[S().me.home[0]*32+16,S().me.home[1]*32+16]');
  for (const [i, d] of [[0, 0], [36, 0], [0, 36], [-36, 0], [0, -36], [70, 70], [-70, 70]].entries()) await T.audit(`streets ${i + 1}`, `{at:[${h[0] + d[0]},2,${h[1] + d[1]}],radius:34,far:${FAR}}`); });
place('exteriors', async (T) => { await T.home(); for (const s of await T.ev('G.TOWER_SLOTS')) await T.many(`tower ${s}`, `T.towerLooks('${s}')`); });
place('capital', async (T) => { await T.send({ t: 'travel', to: 0 }); await wait(6000); const p = await T.ev('[S().x,S().y]');
  
  for (const [i, d] of [[0, 0], [40, 0], [-40, 0], [0, 40], [0, -40], [40, 40], [-40, -40], [40, -40], [-40, 40]].entries()) await T.audit(`Capital, spot ${i + 1}`, `{at:[${p[0] + d[0]},4,${p[1] + d[1]}],radius:36,far:${FAR}}`);
  for (const st of [1, 7, 25, 49, 50]) { await T.ev(`T.works(${st})`); await wait(700); await T.audit(`Great Works at stage ${st}`, `{far:${FAR}}`, `(()=>{const g=new Set();T.root('world').traverse((o)=>{if(o.name==='works-spire')g.add(o);});return [...g][0].parent;})()`); } });
place('raid', async (T) => { await T.home(); await T.send({ t: 'raidDev', level: 60, noCd: true, noShield: true, floors: 30, crates: 5, gun: 3 }); await wait(500);
  for (let i = 0; i < 6; i++) await T.send({ t: 'raidDoor' }); await wait(1500); await T.send({ t: 'raidDev', drop: await T.ev('[S().x+3,S().y+3]') }); await wait(2500); await T.audit('raid: Vault Bay, laser door, supply drop', `{at:T.pos(),radius:30,far:60}`);
  for (const tier of [0, 1, 2]) { await T.send({ t: 'raidDev', level: 60, noCd: true, floors: 60 }); await wait(300); await T.send({ t: 'soloStart', tier }); await wait(5000); if (await T.ev('!!S().solo')) await T.audit(`solo raid tier ${tier + 1}`, `{at:[S().solo.x,1,S().solo.y],radius:24,far:60}`); else T.miss(`solo raid tier ${tier + 1} did not start`); await T.send({ t: 'soloQuit' }); await wait(1200); } });
place('mine', async (T) => { await T.send({ t: 'enterMine' }); await wait(5000); await T.send({ t: 'mineV2Dev', shards: 1e15, tool: 7, lamp: 5, suit: 5, pack: 5, maxDepth: 399, prestige: 3, heart: true, drills: 8 }); await wait(2500);
  await T.audit('Mine outpost', `{at:T.cam(),radius:40,near:.12,far:60}`, "T.root('mine')"); const st = await T.ev('MINE.STRATA.map((s,i)=>[s.name||s.id,i*MINE.SHAFT.STRATUM_H])');
  for (const [i, [name, y]] of st.entries()) { const d = Math.min(398, y + 12); await T.send({ t: 'mineV2Dev', y: d, x: 10.5, z: 10.5 }); await wait(3500); await T.audit(`Mine ${name} (depth ${d})`, `{at:T.cam(),radius:24,near:.12,far:30}`, "T.root('mine')"); }
  for (const k of [0, 1, 2, 3, 4, 5, 6, 7]) { await T.send({ t: 'mineV2Dev', tool: k }); await wait(900); await T.audit('Mine tool ' + (k + 1) + ' in hand', `{near:.01,far:1.5,room:.3}`, 'T.vm()'); } await T.send({ t: 'leaveMine' }); await wait(1500); });
place('basement', async (T) => { await T.send({ t: 'enterBsm' }); await wait(3500); await T.send({ t: 'bsmDev', god: true, guns: true, best: 200, scrap: 1e15 }); await wait(600);
  for (const d of [1, 5, 10, 13, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100]) { await T.send({ t: 'bsmDev', floor: d }); await wait(3500); await T.audit(`Basement floor ${d}`, `{at:T.cam(),radius:60,near:.12,far:50}`, "T.root('basement')"); }
  await T.send({ t: 'bsmDev', floor: 1 }); await wait(1500); await T.ev('C.bsmGallery(true);1'); await wait(9000); await T.audit('Basement enemy gallery', `{near:.12,far:40}`, 'C.BSM.gal'); await T.ev('C.bsmGallery(false);1');
  for (const g of await T.ev('G.GUN_IDS')) { await T.send({ t: 'bsmGun', id: g }); await wait(900); await T.audit('gun ' + g, `{near:.01,far:1.5,room:.3}`, 'T.vm()'); } await T.send({ t: 'leaveBsm' }); await wait(1500); });
place('parkour', async (T) => { await T.send({ t: 'pkrEnter' }); await wait(3500); await T.send({ t: 'pkrDev', all: true, coins: 1e6 }); await T.audit('Parkour hub', `{at:T.cam(),radius:120,far:${FAR}}`, "T.root('parkour')");
  for (const l of await T.ev('PKR.LEVELS.map(l=>l.id)')) { await T.send({ t: 'pkrStart', k: 'lv', id: l }); await wait(900); await T.audit('Parkour level ' + l, `{far:${FAR}}`, "T.root('parkour')"); }
  await T.send({ t: 'pkrStart', k: 'end' }); await wait(2000); await T.audit('Parkour Endless', `{far:${FAR}}`, "T.root('parkour')"); await T.send({ t: 'pkrLeave' }); await wait(1500); });
place('portals', async (T) => { await T.home(); await T.audit('portal doors', `{far:40}`, 'C.portals.root'); for (const id of await T.ev('C.portals.DOORS.map(d=>d.id)')) await T.audit('through the portal: ' + id, `{far:40}`, `C.portals.place('${id}').sc`); });
place('cosmetics', async (T) => { await T.ev(`C.openModal('style');1`); await wait(2500); await T.ev(`C.closeModal();1`); for (const s of await T.ev('G.PLAYER_SLOTS')) for (let k = 0; k < 150; k += 30) await T.many(`character ${s} ${k + 1}+`, `T.bodyLooks('${s}',${k},${k + 30})`); });
place('map', async (T) => { await T.home(); await T.key('m'); await wait(4000); await T.audit('World Map', `{at:[S().x,5,S().y],radius:60,near:C.camera.near,far:135}`); await T.key('m'); });

/* helpers that live in the page as T */
const PAGE = `
window.C = window.__ct; window.S = () => C.S; window.zAuditCore = ${zAuditCore};
window.T = { noDraw: () => { const r = C.renderer; r.render = () => {}; r.compile = () => new Set(); r.compileAsync = async () => {}; return 1; },   /* the audit needs positions, not pictures: 10x faster on a machine without a GPU */
  pos: () => [S().x, (S().f || 0) * G.TOWER.FH + 1.5, S().y], cam: () => C.camera.position.toArray(),
  top: (o) => { while (o.parent) o = o.parent; return o; }, vm: () => T.top(C.fpGun),
  root: (n) => C.scene.children.find((o) => o.name === n && o.visible) || null, padRoot: () => T.root('pads'),
  myChunk: () => S().chunks.get(G.ck(...S().me.home)),
  floor: (f, k) => { const M = PADS.floorMeta(f), th = PADS.THEMES[M.themeId], owned = []; for (let i = 0; i < Math.round(th.pads.length * k); i++) { const a = PADS.availablePads(owned, M.themeId).sort((x, y) => x.cost - y.cost)[0]; if (!a) break; owned.push(a.id); } C.closeModal(); C.pads().onMsg({ t: 'padState', enabled: true, embedded: true, floor: f, theme: M.themeId, themeMeta: M, owned, cash: 1e30, unlockedFloors: f + 1, complete: k === 1 }); const h = S().me.home; const F = G.footOf(h); return [F.x0 + 12, (S().f || 0) * G.TOWER.FH + 2, F.y0 + 12]; },
  visit: (f) => { const V = C.visit(), M = PADS.floorMeta(f), th = PADS.THEMES[M.themeId]; const F = T.vfoot; V.pads.viewFloor(0.016, 1, F, { id: 'zz', f, owned: th.pads.map((p) => p.id) }); return [F.x0 + 12, f * G.TOWER.FH + 2, F.y0 + 12]; },
  works: (st) => { T.feed({ ...S().works, works: S().works.works.map((w) => ({ ...w, stage: st })) }); return 1; },
  /* one call per slot: every cosmetic of it on your tower / your character */
  towerLooks: (slot, near) => { const c = T.myChunk(), D = c.data, out = []; let tris = 0, n = 0; for (const it of [...G.cosOfSlot(slot), null]) { c.setData({ ...D, floors: 6, owner: { ...D.owner, tc: it ? { [slot]: it.id } : {} } }, true); const r = zAuditCore(C.scene, { at: [c.ox + 16, 14, c.oy + 16], radius: 32, far: 150, minTri: 5e-4 }); tris += r.tris; n++; for (const f of r.fights) if (!out.some((o) => o.over === f.over && o.under === f.under)) out.push({ ...f, look: it ? it.id : 'plain' }); } c.setData(D, true); return { fights: out, tris, n }; },
  bodyLooks: (slot, from, to) => { const pv = C.stylePrev().pv, base = pv.look, out = []; let tris = 0, n = 0; for (const it of G.cosOfSlot(slot).slice(from, to)) { pv.applyLook({ sk: 1, hs: 1, hc: 1, col: '#38bdf8', eq: { [slot]: it.id } }); const r = zAuditCore(T.top(pv.g), { near: 0.25, far: 15, minOver: 4e-4, minTri: 2e-5 }); tris += r.tris; n++; for (const f of r.fights) if (!out.some((o) => o.over === f.over && o.under === f.under && o.gap === f.gap)) out.push({ ...f, look: it.id }); } if (base) pv.applyLook(base); return { fights: out, tris, n }; },
  feed: (m) => { const w = window.__ws; w.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(m) })); },
};1`;
async function game(names) {
  const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
  const PORT = +process.env.ZA_PORT || 4902, DBG = +process.env.ZA_DBG || 9722, TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-za-'));
  const exe = [process.env.CHROME, '/usr/bin/google-chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => p && fs.existsSync(p)); if (!exe) { console.log('No Chrome/Edge found.'); return []; }
  let log = ''; const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), SAVE_FILE: path.join(TMP, 'world.json'), DEV_CASH: '1e15', BSM_TEST: '1', PKR_TEST: '1', RAID_TEST: '1', MINE_TEST: '1', WORKS_TEST: '1' } }); srv.stdout.on('data', (d) => (log += d)); srv.stderr.on('data', (d) => (log += d));
  const br = spawn(exe, ['--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${path.join(TMP, 'p')}`, '--no-first-run', '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=400,300', 'about:blank'], { stdio: 'ignore' });
  const stop = () => { br.kill(); srv.kill(); process.exit(1); }; process.on('SIGTERM', stop); process.on('SIGINT', stop);
  const finds = [], stats = { views: 0, tris: 0, same: 0, hidden: 0 }, missed = [];
  try {
    const json = (u) => new Promise((res, rej) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej));
    let tg; for (let i = 0; i < 80 && !(tg && tg.find((t) => t.type === 'page')); i++) { try { tg = await json(`http://127.0.0.1:${DBG}/json`); } catch {} await wait(250); }
    const ws = new WebSocket(tg.find((t) => t.type === 'page').webSocketDebuggerUrl, { maxPayload: 1 << 28 }); let id = 0; const pend = new Map(); ws.on('message', (d) => { const m = JSON.parse(d); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } }); await new Promise((r) => ws.on('open', r));
    const cmd = (method, params = {}) => new Promise((r) => { pend.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
    const ev = async (js) => { const r = await cmd('Runtime.evaluate', { expression: js, returnByValue: true, awaitPromise: true }), e = r.result && r.result.exceptionDetails; if (e) throw new Error(js.slice(0, 120) + ' -> ' + ((e.exception && e.exception.description) || e.text).split('\n').slice(0, 2).join(' ')); return r.result && r.result.result.value; };
    await cmd('Page.enable'); await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `{const W=window.WebSocket;window.WebSocket=class extends W{constructor(...a){super(...a);window.__ws=this;}};}` });
    await wait(1500); await cmd('Page.navigate', { url: `http://localhost:${PORT}/` });
    const until = async (js, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await ev(js)) return true; } catch {} await wait(300); } return false; };
    if (!(await until('!!(window.__ct && window.__ct.S)', 60000))) throw new Error('the page did not load');
    await until('window.__ct.S.connected !== undefined'); await wait(1500); await ev(PAGE); if (!has('--flicker')) await ev('T.noDraw()');
    await ev(`C.send({t:'signup',user:'za${Date.now() % 1e6}',pass:'testpass123'});1`); if (!(await until('S().me && S().connected && S().me.home'))) await wait(3000);
    await ev(`C.send({t:'pickPlot',keep:true});1`); await wait(3000); await ev('C.closeModal();1');
    const T = { ev, until, send: (m) => ev(`C.send(${JSON.stringify(m)});1`), key: (k) => ev(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'${k}'}));1`), miss: (s) => { missed.push(s); console.log('  !! not checked: ' + s); },
      home: async () => { await ev('C.closeModal();1'); await T.send({ t: 'travel', to: 'home' }); await wait(3500); },
      many: async (name, js) => { let r; try { r = await ev(js); } catch (e) { return T.miss(name + ': ' + e.message); } if (!r.n) return; stats.views += r.n; stats.tris += r.tris; const bad = r.fights.filter((f) => !allowed(name, f)); console.log(`${bad.length ? 'XX' : 'ok'} ${name}: ${bad.length} finds in ${r.n} looks, ${r.tris} triangles`); for (const f of bad) finds.push({ place: `${name.replace(/ \d+\+$/, '')} (${f.look})`, ...f }); },
      /* a second player with a tower next door; you stand in front of it */
      neighbour: async () => { const w = new WebSocket(`ws://127.0.0.1:${PORT}`); await new Promise((r) => w.on('open', r)); w.on('error', () => {}); w.send(JSON.stringify({ t: 'signup', user: 'zb' + (Date.now() % 1e6), pass: 'testpass123' })); let hm = null; w.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'me' && m.home) hm = m.home; }); await wait(2000); w.send(JSON.stringify({ t: 'pickPlot', keep: true })); await wait(1500); if (!hm) return; const q = await ev(`(()=>{const F=T.vfoot=G.footOf(${JSON.stringify(hm)});return [(F.doorX0+F.doorX1)/2,F.y1+2.5]})()`); await T.send({ t: 'raidDev', level: 60, tp: q }); await wait(4000); },
      audit: async (name, opts = '{}', root = 'C.scene') => {
        let r; try { r = await ev(`(()=>{const o=${opts},r=${root};return r?zAuditCore(r,o):null})()`); } catch (e) { T.miss(name + ': ' + e.message); return; } if (!r) { T.miss(name + ': nothing there'); return; }
        stats.views++; stats.tris += r.tris; stats.same += r.sameLook; stats.hidden += r.hidden; const bad = r.fights.filter((f) => !allowed(name, f)); if (r.tris < 20) T.miss(name + ': almost empty');
        console.log(`${bad.length ? 'XX' : 'ok'} ${name}: ${bad.length} finds, ${r.tris} triangles, ${r.objects} objects, ${r.ms} ms${has('--time') ? ` (${r.phases} | tests ${r.tests} pairs ${r.pairs} checked ${r.checked})` : ''}${r.twice.length ? `, drawn twice: ${r.twice.length}` : ''}${r.truncated ? ' (cut short)' : ''}`);
        for (const f of bad) finds.push({ place: name, ...f }); for (const t of r.twice) finds.push({ place: name, twice: true, ...t });
      } };
    for (const n of names) { const t = Date.now(); console.log(`-- ${n}`); try { await PLACES[n](T); } catch (e) { T.miss(`${n}: ${e.message}`); } console.log(`   ${((Date.now() - t) / 1000).toFixed(0)} s`); }
    ws.close();
  } catch (e) { missed.push(e.message); console.log('crashed: ' + e.stack); } finally { br.kill(); srv.kill(); await wait(800); try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} }
  const er = log.split('\n').filter((l) => /TypeError|ReferenceError/.test(l)); if (er.length) console.log('server errors:\n' + er.slice(0, 5).join('\n'));
  return { finds, stats, missed };
}
/* the same find in many views is one problem */
function summary(finds) {
  const m = new Map(); for (const f of finds) { const k = f.twice ? 'twice ' + f.a + f.b : f.over + '|' + f.under; const g = m.get(k); if (g) { g.places.add(f.place); if (f.area > g.f.area) g.f = f; } else m.set(k, { f, places: new Set([f.place]) }); }
  for (const { f, places } of [...m.values()].sort((a, b) => (b.f.area || 0) - (a.f.area || 0))) { const pl = [...places].slice(0, 4).join('; ') + (places.size > 4 ? ` +${places.size - 4}` : ''); console.log(f.twice ? `  ${pl}: ${f.a} and ${f.b || '(no name)'} are drawn twice at ${f.pos} (${f.n}x)` : show(pl, f)); }
  return m.size;
}
module.exports = { auditGlbs, usedGlbs, ALLOW, allowed, show };
if (require.main === module) (async () => {
  if (has('--list')) return console.log(Object.keys(PLACES).join(' '));
  let bad = 0;
  if (!only.length) { const files = usedGlbs(), r = await auditGlbs(files); let n = 0; for (const x of r) { const f = path.relative(path.join(ROOT, 'public', 'models'), x.file).split(path.sep).join('/'); if (x.error) { console.log(`  ${f}: could not read (${x.error})`); continue; } const b = x.fights.filter((q) => !allowed('glb ' + f, q)); if (b.length || x.twice.length) { n++; for (const q of b.slice(0, 6)) console.log(show(f, q)); if (b.length > 6) console.log(`      ... ${b.length - 6} more in ${f}`); for (const t of x.twice) console.log(`  ${f}: ${t.a} drawn twice`); } } console.log(`${files.length} .glb files checked, ${n} with overlapping faces`); bad += n; }
  if (!has('--glb')) { const { finds, stats, missed } = await game(only.length ? only : Object.keys(PLACES)); console.log(`\n=== ${stats.views} views, ${(stats.tris / 1e6).toFixed(1)} M triangles; harmless: ${stats.same} same-looking seams, ${stats.hidden} buried`); bad += summary(finds); if (missed.length) console.log('NOT CHECKED:\n  ' + missed.join('\n  ')); }
  console.log(bad ? `\n${bad} different z-fighting problems` : '\nNo z-fighting found'); process.exit(bad ? 1 : 0);
})();
