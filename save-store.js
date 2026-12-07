// 💾 Save store (TASKS P2). The old way wrote the WHOLE world as one JSON every 30 s: one JSON.stringify of everything, which
// froze the game for ~0.1 s per 3000 accounts on the dev PC (~1 s on the cloud VM) and cannot grow past V8's string limit.
//
// Now the live save is a folder next to the save file (data/world3.json -> data/world3-live/):
//   world.json         accounts + world (claims, guilds, Great Works…), written every 30 s
//   players/<id>.json  one per player: online players every ~20 s, everyone at least every 5 min, a few at a time (no freeze)
//   meta.json          { packMtime }: the mtime of the last world3.json this server wrote
// world3.json itself is still written (every 10 min and on shutdown) by stitching the text already written, without
// stringifying the world again, so backups, download-save and the admin scripts keep working on one file.
// If world3.json was changed by someone else (upload-save, reset-players, reset-password, grant-floors: they run with the
// server stopped), its mtime no longer matches meta.packMtime and the server imports it on start instead of the folder.
// Every file is written to a temp name and renamed, so a crash never leaves half a file.
const fs = require('fs'), path = require('path');

function createSaveStore({ file, db }) {
  const dir = file.replace(/\.json$/i, '') + '-live', pdir = path.join(dir, 'players'), worldF = path.join(dir, 'world.json'), metaF = path.join(dir, 'meta.json');
  const cache = new Map();          /* player id -> the JSON last written for them (also what world3.json is stitched from) */
  const lastW = new Map();          /* player id -> when they were last written */
  const busy = new Set();           /* files with a write in flight */
  const seq = new Map(); let seqN = 0;   /* file -> newest write started: an older background write never lands on a newer one */
  const perf = { at: Date.now(), max: 0, sum: 0, n: 0 };   /* PERF_LOG: how long the save work takes on the main thread */
  let closing = false, tmpN = 0, ids = [], ptr = 0, worldAt = Date.now(), packAt = Date.now(), timer = null;
  const fname = (id) => path.join(pdir, encodeURIComponent(id) + '.json');
  const tmpOf = (f) => `${f}.${process.pid}.${++tmpN}.tmp`;
  const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
  const writeSync = (f, d) => { seq.set(f, ++seqN); const t = tmpOf(f); fs.writeFileSync(t, d); fs.renameSync(t, f); };
  async function writeAsync(f, d) {
    if (busy.has(f)) return false; busy.add(f);
    const t = tmpOf(f), my = ++seqN; seq.set(f, my);
    try { await fs.promises.writeFile(t, d); if (closing || seq.get(f) !== my) { fs.promises.unlink(t).catch(() => {}); return false; } await fs.promises.rename(t, f); return true; }
    catch (e) { console.error('💾 write failed', f, e.message); fs.promises.unlink(t).catch(() => {}); return false; }
    finally { busy.delete(f); }
  }
  const worldParts = () => ({ a: JSON.stringify(db.accounts), w: JSON.stringify(db.world) });
  const worldText = (P) => '{"accounts":' + P.a + ',"world":' + P.w + '}';
  const worldJSON = () => worldText(worldParts());

  // ---------- load ----------
  function loadPack() {
    const loaded = JSON.parse(fs.readFileSync(file, 'utf8'));
    Object.assign(db.accounts, loaded.accounts || {}); Object.assign(db.players, loaded.players || {}); Object.assign(db.world, loaded.world || {});
  }
  function loadDir() {
    const w = JSON.parse(fs.readFileSync(worldF, 'utf8')), players = {};
    for (const f of fs.readdirSync(pdir)) { if (!f.endsWith('.json')) continue; const raw = fs.readFileSync(path.join(pdir, f), 'utf8'), p = JSON.parse(raw); players[p.id] = p; cache.set(p.id, raw); }
    Object.assign(db.accounts, w.accounts || {}); Object.assign(db.players, players); Object.assign(db.world, w.world || {});
    /* a crash between two files: an account whose player file never got written, or plot claims that point the wrong way */
    for (const [name, a] of Object.entries(db.accounts)) if (!db.players[a.id]) { console.warn(`💾 account ${name} has no player file, removed`); delete db.accounts[name]; }
    const claims = db.world.claims || (db.world.claims = {});
    for (const [k, id] of Object.entries(claims)) { const p = db.players[id]; if (!p || !(p.claims || []).includes(k)) delete claims[k]; }
    for (const p of Object.values(db.players)) for (const k of p.claims || []) if (!claims[k]) claims[k] = p.id;
  }
  /* -> 'dir' (the live folder), 'pack' (world3.json: first start after this change, or a tool changed it), or 'new' */
  function load() {
    let meta = null; try { meta = JSON.parse(fs.readFileSync(metaF, 'utf8')); } catch {}
    const packT = mtime(file), dirOk = meta && fs.existsSync(worldF) && fs.existsSync(pdir);
    if (dirOk && (!packT || Math.abs(packT - meta.packMtime) < 2)) {
      try { loadDir(); return 'dir'; }
      catch (e) { console.error(`💾 The live save folder ${dir} could not be read (${e.message}). Loading ${file} instead.`);
        for (const k of Object.keys(db.accounts)) delete db.accounts[k]; for (const k of Object.keys(db.players)) delete db.players[k]; cache.clear(); }
    }
    if (packT) { loadPack(); writeDirAll(); fs.writeFileSync(metaF, JSON.stringify({ packMtime: packT })); return 'pack'; }
    return 'new';
  }

  // ---------- write ----------
  function writeDirAll() {   /* everything, now (after an import, on shutdown) */
    fs.mkdirSync(pdir, { recursive: true });
    for (const p of Object.values(db.players)) { const d = JSON.stringify(p); if (cache.get(p.id) !== d || !fs.existsSync(fname(p.id))) writeSync(fname(p.id), d); cache.set(p.id, d); lastW.set(p.id, Date.now()); }
    for (const f of fs.readdirSync(pdir)) { const id = decodeURIComponent(f.replace(/\.json$/, '')); if (f.endsWith('.json') && !db.players[id]) fs.rmSync(path.join(pdir, f), { force: true }); }
    const P = worldParts(); writeSync(worldF, worldText(P)); return P;
  }
  function packText(P) {   /* world3.json from the text already written: no second stringify of every player */
    const parts = [];
    for (const p of Object.values(db.players)) { let d = cache.get(p.id); if (d === undefined) { d = JSON.stringify(p); cache.set(p.id, d); } parts.push(JSON.stringify(p.id) + ':' + d); }
    return '{"accounts":' + P.a + ',"players":{' + parts.join(',') + '},"world":' + P.w + '}';
  }
  function playerNow(p) {   /* a new account: written right away */
    const d = JSON.stringify(p); cache.set(p.id, d); lastW.set(p.id, Date.now());
    fs.mkdirSync(pdir, { recursive: true }); writeAsync(fname(p.id), d); writeAsync(worldF, worldJSON());
  }
  function writePlayer(p) {
    const d = JSON.stringify(p); lastW.set(p.id, Date.now());
    if (cache.get(p.id) === d) return;
    writeAsync(fname(p.id), d).then((ok) => { if (ok) cache.set(p.id, d); });
  }
  async function writePack() {
    const t = tmpOf(file);
    try {
      const my = ++seqN; seq.set(file, my);
      await fs.promises.writeFile(t, packText(worldParts())); if (seq.get(file) !== my) { fs.promises.unlink(t).catch(() => {}); return; } if (closing) { fs.promises.unlink(t).catch(() => {}); return; }
      await fs.promises.rename(t, file); fs.writeFileSync(metaF, JSON.stringify({ packMtime: mtime(file) }));
    } catch (e) { console.error('💾 world3.json write failed', e.message); fs.promises.unlink(t).catch(() => {}); }
  }
  /* every 250 ms: online players due (20 s), a slice of everyone (all of them every 5 min), world.json (30 s), world3.json (10 min) */
  function start({ online, prep, onlineEvery = 20000, allEvery = 300000, worldEvery = 30000, packEvery = 600000 }) {
    fs.mkdirSync(pdir, { recursive: true });
    /* a brand-new world: make the folder complete now, so a crash before the first world write still loads it */
    if (!fs.existsSync(worldF)) writeSync(worldF, worldJSON());
    if (!fs.existsSync(metaF)) fs.writeFileSync(metaF, JSON.stringify({ packMtime: mtime(file) }));
    timer = setInterval(() => {
      if (closing) return;
      const now = Date.now(), t0 = process.hrtime.bigint();
      try {
        for (const p of online()) if (now - (lastW.get(p.id) || 0) > onlineEvery) { prep(p); writePlayer(p); }
        if (ptr >= ids.length) { ids = Object.keys(db.players); ptr = 0; }
        const n = Math.ceil(ids.length * 250 / allEvery);
        for (let i = 0; i < n && ptr < ids.length; i++, ptr++) { const p = db.players[ids[ptr]]; if (p && now - (lastW.get(p.id) || 0) > allEvery / 2) { prep(p); writePlayer(p); } }
        if (now - worldAt > worldEvery) { worldAt = now; writeAsync(worldF, worldJSON()); }
        if (now - packAt > packEvery) { packAt = now; writePack(); }
      } catch (e) { console.error('💾 save tick failed', e); }
      if (process.env.PERF_LOG) { const ms = Number(process.hrtime.bigint() - t0) / 1e6; perf.max = Math.max(perf.max, ms); perf.sum += ms; perf.n++;
        if (now - perf.at > 10000) { console.log(`[savetick] max ${perf.max.toFixed(1)}ms avg ${(perf.sum / perf.n).toFixed(2)}ms`); perf.at = now; perf.max = perf.sum = perf.n = 0; } }
    }, 250);
  }
  /* everything, synchronously: shutdown and password recovery. Returns ms taken. */
  function flushAll(prep) {
    const t0 = Date.now();
    for (const p of Object.values(db.players)) prep(p);
    const P = writeDirAll();
    writeSync(file, packText(P)); fs.writeFileSync(metaF, JSON.stringify({ packMtime: mtime(file) }));
    return Date.now() - t0;
  }
  function close() { closing = true; if (timer) clearInterval(timer); }
  /* resolves once no background write is in flight (or after maxMs) */
  const idle = (maxMs = 2000) => new Promise((res) => { const t0 = Date.now(), chk = () => (!busy.size || Date.now() - t0 > maxMs ? res() : setTimeout(chk, 20)); chk(); });
  return { load, start, flushAll, close, idle, playerNow, dir };
}
module.exports = { createSaveStore };
