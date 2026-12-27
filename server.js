'use strict';
// Crazy Tycoon World v3: authoritative MMO server
// Infinite chunked world · districts that open as the population grows · persistent accounts
// Per-player factories (simulated when observed, rate-based when not) · Great Works · prestige · prison mines
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const G = require('./shared/game.js');
const makeParkour = require('./parkour-server.js');
const makePurr = require('./purr-server.js');   // 🐱 Purr Tycoon (rules: shared/purr.js, design: PURR-DESIGN.md)   // 🏃 Parkour (rules: shared/parkour.js, design: PARKOUR-DESIGN.md)
const makePads = require('./pads-server.js');   // 🏭 Tower Pad Prototype (PADS_PROTO=1; rules: shared/pads.js, design: TOWER-LOOP-DESIGN.md)
const makeRobots = require('./robots-server.js');   // 🤖 Tower-Wide Robot Team & Lobby Conveyor (PADS_PROTO=1; rules: shared/robots.js)
const makePadsLaunch = require('./pads-launch-server.js');   // 🚀 Tower Pad Launch: conversion & one-time Restart card (PADS_PROTO=1)
const BSM_AUG = require('./shared/bsm-augments.js');   // 🔫 Basement Augments, Tactical Strike & Auto-Turret data (R52/R53)
const makeBsmAugments = require('./bsm-augments-server.js');   // 🔫 Basement Augments, Tactical Strike & Auto-Turret (R52/R53)
const makeLiveOps = require('./liveops-server.js');   // 🔥 Hot Ores, Mini-Emergencies, Streak Protection, Check-In Clocks & R50
const makeEmpire = require('./empire-server.js');   // 🧪 R&D Tech Tree, Robot Expeditions, Co-Op Contracts & Achievement Polish
const MINE_RULES = require('./shared/mine.js');
const makeMineV2 = require('./mine-server.js');   // ⛏️ U10-P1/P2 Mine v2 Full 8 Strata (MINE_V2=1)
const makeSkyline = require('./skyline-server.js');   // 🔷 B10 Second Prestige Layer (Skyline / Relics)
const makeFever = require('./fever-server.js');   // 🔥 Hyper-Fever & Pad Streak Combo Engine
const makeLucky = require('./lucky-server.js');   // 🎰 Lucky Spin Wheel & Pad Jackpots
const makeMastery = require('./mastery-server.js');   // 🏆 Account Mastery Lv 1->100+ & Next-Unlock
const makeWorldEvents = require('./world-events-server.js');   // ☄️ Server-Wide Live Hype Events
const makeGuildWars = require('./guild-wars-server.js');   // 🛡️ Guilds 2.0 Weekly Wars & Perks
const makeRaid = require('./raid-server.js');   /* ⚔️ base defence & PvP raiding (all of it lives in raid-server.js) */
const { createSaveStore } = require('./save-store.js');   /* 💾 the save: one file per player (TASKS P2) */
const makeSafety = require('./safety.js');   /* 🛡️ going public: per-IP limits, chat/name filter, mod commands, errors.log, events.log (TASKS P4/P5/P10/P13) */
const makePrison = require('./prison-server.js');   // ⛓️ Prison 3.0: Momentum, Mana + Nuke, Tokens, Runes, polls

const PORT = Number(process.env.PORT) || 3001;
const DATA_DIR = path.join(__dirname, 'data');
const SAVE_FILE = process.env.SAVE_FILE ? path.resolve(process.env.SAVE_FILE) : path.join(DATA_DIR, 'world3.json');

// ===================== Persistence =====================
const db = { accounts: {}, players: {}, world: { districts: 1, claims: {}, market: {}, project: { level: 0, progress: {} }, contributors: {}, guilds: {} } };
/* 💾 one file per player + a world file, written a few at a time (save-store.js); world3.json is still kept up to date */
const saveStore = createSaveStore({ file: SAVE_FILE, db });
try { const from = saveStore.load(); if (from !== 'new') console.log(`💾 Loaded ${Object.keys(db.players).length} players from ${from === 'dir' ? saveStore.dir : SAVE_FILE}`); }
catch (e) { console.error('Failed to load save, NOT starting (so an empty world can never overwrite it):', e); process.exit(1); }
const W = db.world;
W.mod ??= { ipBans: {} };   /* 🛡️ IP bans (safety.js) */
const safety = makeSafety({ dir: path.dirname(SAVE_FILE) });
W.works ??= {}; W.workBy ??= {}; for (const id of G.WORK_IDS) { W.works[id] ??= { pts: 0 }; W.workBy[id] ??= {}; }
/* Floors Works (2026-11-24): stages now come from the server's total floors built. Stages already finished with points are kept
   (W.workKeep), so no buff goes away: a Work moves again once the floor total passes its kept stage. */
if (!W.worksFloorsV1) { W.worksFloorsV1 = true; W.workKeep = Object.fromEntries(G.WORK_IDS.map((id) => [id, G.workStage(W.works[id].pts)])); }
W.workKeep ??= {};
// Works v4: profits are now split between cash and the Works by a slider, so every Work starts again from zero
if (!W.worksV5) {   // v5: the share now defaults to 0%, so start the Works over and set everyone to 0%
  W.worksV4 = W.worksV5 = true;
  for (const p of Object.values(db.players)) p.workShare = 0;
  for (const id of G.WORK_IDS) { W.works[id] = { pts: 0 }; W.workBy[id] = {}; }
  for (const p of Object.values(db.players)) { p.contrib = 0; p.contribRank = -1; p.workDay = null; }
  console.log('Great Works reset (v4: profit-share slider)');
}
const tokens = new Map();
for (const p of Object.values(db.players)) for (const t of p.tokens || []) tokens.set(t, p.id);

const prepSave = (p) => { if (sessions.has(p.id)) { p.lastSeen = Date.now(); storeMine(p); } };   /* online: the mine lives in a buffer until stored */
/* everything, now (shutdown, password recovery); the regular saving runs by itself in saveStore.start */
function save() {
  try { const ms = saveStore.flushAll(prepSave); if (ms > 250) console.log(`💾 Full save took ${ms} ms`); } catch (e) { console.error('Save failed:', e); }
}
saveStore.start({ online: () => Array.from(sessions.values(), (s) => s.p), prep: prepSave });
// Graceful shutdown: players get a "restarting" notice, the world saves, and their browsers reconnect to the new
// server by themselves. Triggered by Ctrl+C / SIGTERM (systemd on the cloud server) or, on Windows where child
// processes get no real SIGTERM, by the online launcher over IPC ({ cmd: 'shutdown' }).
let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return; shuttingDown = true;
  try { telFlush(true); } catch {}   /* 📊 */
  try { broadcast({ t: 'restarting' }); } catch {}
  saveStore.close();   /* no more background saves; wait for the ones in flight, then write everything */
  saveStore.idle().then(() => { save(); setTimeout(() => { for (const s of sessions.values()) { try { s.ws.close(4001, 'restart'); } catch {} } process.exit(0); }, 150); });
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, shutdown);
process.on('message', (m) => { if (m && m.cmd === 'shutdown') shutdown(); });

// ===================== Static files =====================
const MIME = { '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gltf': 'model/gltf+json', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const LONG_CACHE_EXT = new Set(['.glb', '.gltf', '.bin', '.mp3', '.ogg', '.wav', '.webp', '.png', '.jpg', '.woff2']);
const ROUTES = [['/shared/', path.join(__dirname, 'shared')], ['/vendor/three/', path.join(__dirname, 'node_modules', 'three')], ['/', path.join(__dirname, 'public')]];
const server = http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400); return res.end(); }
  if (url === '/') url = '/index.html';
  if (url === '/health') { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' }); return res.end(JSON.stringify({ ok: true, players: sessions.size, up: Math.round(process.uptime()) })); }   /* uptime monitors ping this (TASKS P10) */
  /* 🖥️ desktop client downloads: data/downloads/<name>.exe, streamed; /download/info says what is there */
  if (url.startsWith('/download/')) {
    const dir = path.join(path.dirname(SAVE_FILE), 'downloads'), name = url.slice(10);   /* next to the save: data/downloads on the cloud */
    if (name === 'info') { let files = []; try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.exe')).map((f) => ({ name: f, size: fs.statSync(path.join(dir, f)).size })); } catch {}
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' }); return res.end(JSON.stringify({ files })); }
    if (!/^[A-Za-z0-9._-]+.exe$/.test(name)) { res.writeHead(404); return res.end('Not found'); }
    const fp = path.join(dir, name); let st; try { st = fs.statSync(fp); } catch { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': st.size, 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-cache' });
    return fs.createReadStream(fp).pipe(res);
  }
  const route = ROUTES.find(([pre]) => url.startsWith(pre)), base = route[1];
  const fp = path.normalize(path.join(base, url.slice(route[0].length)));
  if (!fp.startsWith(base + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(fp, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    // large media/model/texture/audio assets are immutable (30d cache); html/js/css stay no-cache for instant live updates
    const ext = path.extname(fp).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': LONG_CACHE_EXT.has(ext) ? 'public, max-age=2592000' : 'no-cache' });
    res.end(data);
  });
});

// ===================== Live client updates =====================
// A fingerprint of the files the browser loads. When one changes on disk, every open game reloads itself, and a
// browser that reconnects after a server restart reloads if it was running older files.
const CLIENT_DIRS = [path.join(__dirname, 'public'), path.join(__dirname, 'shared')];
function clientVersion() {
  const h = crypto.createHash('sha1');
  for (const d of CLIENT_DIRS) { let names = []; try { names = fs.readdirSync(d).sort(); } catch {} for (const n of names) { try { const fp = path.join(d, n); if (fs.statSync(fp).isFile()) h.update(n).update(fs.readFileSync(fp)); } catch {} } }
  return h.digest('hex').slice(0, 12);
}
let CLIENT_VER = clientVersion(), verTimer = null;
for (const d of CLIENT_DIRS) {
  try {
    fs.watch(d, () => {
      clearTimeout(verTimer);
      verTimer = setTimeout(() => {
        const v = clientVersion(); if (v === CLIENT_VER) return;
        CLIENT_VER = v; console.log(`🔄 Game files changed (version ${v}); telling ${sessions.size} player(s) to reload.`);
        broadcast({ t: 'reload', ver: v });
      }, 1200);   // editors save in several steps; wait for them to finish
    });
  } catch (e) { console.warn('File watching unavailable:', e.message); }
}

// ===================== Runtime state =====================
const sessions = new Map();     // playerId -> session (authenticated, connected)
const chunkSubs = new Map();    // chunkKey -> Set<session> subscribed (can see it)
const chunkPlayers = new Map(); // chunkKey -> Set<session> physically inside
const sims = new Map();         // playerId -> BaseSim (every tower's analytic economy)
const bases = new Map();        // playerId -> cached base geometry
const chatLog = [];
let meteors = [], meteorUid = 1, meteorTimer = 0;
let event = null, nextEventAt = Date.now() + 5 * 60000, lastEventType = null;
const EVENTS = {
  boom:      { name: 'Gold Rush',     icon: '💰', desc: 'All ore is worth +50%!' },
  meteor:    { name: 'Meteor Shower', icon: '☄️', desc: 'Star Ore is crashing into the Capital. Run over it for cash!' },
  overclock: { name: 'Overclock',     icon: '⚡', desc: 'Every machine in the world runs 50% faster!' },
  goldvein:  { name: 'Gold Vein',     icon: '⛏️', desc: 'Mines pay double for all ore!' },
  xpstorm:   { name: 'Knowledge Storm', icon: '📚', desc: 'Everyone earns double XP!' },
  lucky:     { name: 'Lucky Strikes', icon: '🍀', desc: 'Every block you mine has a 4% chance to burst open like a Supply Crate!' },
  keyfall:   { name: 'Key Fall',      icon: '🗝️', desc: 'Crate keys are raining on the Capital. Run over them!' },
  golden:    { name: 'Golden Hour',   icon: '✨', desc: 'Gilded ore is three times as common in every tower!' },
  shards:    { name: 'Shard Storm',   icon: '💠', desc: 'Mines pay +50% Shards!' },
  scrapstorm: { name: 'Scrap Surge',  icon: '🔩', desc: 'Basement enemies drop double Scrap!' },
  rally:     { name: "Builders' Rally", icon: '🏛️', desc: 'Every Great Works point counts double, from every mode!' },
  frenzy:    { name: 'Combo Frenzy',  icon: '🔥', desc: 'Mining combos build twice as fast and every Ore Rush lasts longer!' },
};
// events come every 8-14 minutes, last 90 s, and the same kind never runs twice in a row
const EVENT_GAP = [6 * 60000, 11 * 60000], EVENT_LEN = 90000;   /* more events, more often (feedback) */
// ---- player statistics: one counter object (p.stats.c), shown in Profile -> Stats ----
/* 📊 T3 telemetry: every stat bump + cash in/out by source, summed per hour (flushed in the Telemetry section) */
const TEL = { h: '', at: Date.now(), c: {}, ctx: '', peak: 0 };
const telAdd = (k, n) => { if (n > 0 && isFinite(n)) TEL.c[k] = (TEL.c[k] || 0) + n; };
const bump = (p, k, n = 1) => { if (!p || !(n > 0)) return; telAdd(k, n); if (k === 'cashSpent') telAdd('cash-' + (TEL.ctx || 'other'), n); const c = p.stats.c || (p.stats.c = {}); c[k] = (c[k] || 0) + n; if (G.SOCIAL.coopPts[k]) coopBump(p, k, n); linkOnBump(p, k, n); };
const bumpMax = (p, k, v) => { if (!p) return; const c = p.stats.c || (p.stats.c = {}); if (!(c[k] >= v)) c[k] = v; };
// messages that are a stat just by being sent
const timeBucket = (s) => s.inPkr ? 'secPkr' : s.inBsm ? 'secBsm' : s.inMine ? 'secMine'
  : s.f > 0 || s.towerId || G.inFoot(G.footOf(s.p.home), s.x, s.y) ? 'secTower' : s.pz > 0 ? 'secClimb' : 'secOutside';
/* 🏅 every milestone cosmetic (tower pieces + milestone outfits) is yours as soon as you reach its milestone: no claim click.
   With a session: tells the player (toast) and refreshes their state. */
function grantMilestoneCos(p, s) {
  if (!p || !p.tcos || !p.cos) return 0;
  const ownT = new Set(p.tcos.own), ownP = new Set(p.cos.own); let n = 0, last = null;
  for (const c of G.COS_LIST) {
    if (!c.shop && c.mil === undefined) continue; const tower = G.TOWER_SLOTS.includes(c.slot);
    if ((tower ? ownT : ownP).has(c.id) || !G.cosUnlocked(p, c)) continue;
    (tower ? p.tcos.own : p.cos.own).push(c.id); (tower ? ownT : ownP).add(c.id); n++; last = c;
  }
  if (n && s) { bump(p, 'cosClaimed', n); send(s, meState(s)); toast(s, n === 1 ? `🏅 New cosmetic: ${G.SLOT_INFO[last.slot][0]} ${last.name}! Wear it from Style (G).` : `🏅 ${n} new cosmetics unlocked! Find them in Style (G).`, 'good'); }
  return n;
}
const COUNT_ACT = { jump: 'jumps', rag: 'ragdolls', chat: 'chatMessages', travel: 'travels', elevator: 'elevatorRides', equip: 'outfitChanges', setLook: 'lookChanges', hit: 'bossSwings', dodge: 'dodgeRolls', enterMine: 'mineTrips', guildJoin: 'guildsJoined' };
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const today = () => new Date().toISOString().slice(0, 10);
const send = (s, msg) => { if (s.ws.readyState !== 1) return; if (msg && msg.t === 'me') return sendMe(s, msg); s.ws.send(JSON.stringify(msg)); };
/* 📉 `me` goes out 4x a second, but most of it rarely changes: the first one after login is whole, then only the top-level
   fields whose value changed ({ t:'me', d:1, ...changed, del:[gone keys] }; the client merges it into what it has). Nothing
   changed = nothing sent. */
function sendMe(s, msg) {
  const first = !s.meLast, last = s.meLast || (s.meLast = Object.create(null)), parts = [];
  for (const k in msg) { if (k === 't' || msg[k] === undefined) continue; const j = JSON.stringify(msg[k]); if (j === undefined) continue; if (last[k] !== j) { last[k] = j; parts.push(JSON.stringify(k) + ':' + j); } }
  const del = []; for (const k in last) if (msg[k] === undefined) { del.push(k); delete last[k]; }
  if (first) return s.ws.send(JSON.stringify(msg));
  if (!parts.length && !del.length) return;
  if (del.length) parts.push('"del":' + JSON.stringify(del));
  s.ws.send('{"t":"me","d":1,' + parts.join(',') + '}');
}
const sendRaw = (s, d) => { if (s.ws.readyState === 1) s.ws.send(d); };
function broadcast(msg) { const d = JSON.stringify(msg); for (const s of sessions.values()) sendRaw(s, d); }
const toast = (s, text, kind = 'info') => s && send(s, { t: 'toast', text, kind });
const err = (s, text) => toast(s, text, 'err');
function sysChat(text, kind = 'sys') { const m = { t: 'chat', from: null, text, kind, ts: Date.now() }; chatLog.push(m); if (chatLog.length > 60) chatLog.shift(); broadcast(m); }

// ===================== World / districts =====================
const depCounts = new Map(); // chunk -> number of ore tiles (terrain never changes, so cache forever)
function depCount(cx, cy) {
  const k = G.ck(cx, cy); let n = depCounts.get(k);
  if (n === undefined) { n = 0; for (const v of G.chunkTiles(cx, cy).dep) if (v) n++; depCounts.set(k, n); }
  return n;
}
/* district (dx,dy) -> its place in the opening spiral, remembered: G.spiral(i) walks the whole spiral, and calling it for every
   district on every plot check made sign-ups take seconds once the world had a few thousand towers (load test, TASKS P16) */
const spiralIdx = new Map(); let spiralN = 0;
const districtIndex = (dx, dy) => { const k = dx + ',' + dy; while (!spiralIdx.has(k) && spiralN < 4096) { const [x, y] = G.spiral(spiralN); spiralIdx.set(x + ',' + y, spiralN++); } return spiralIdx.has(k) ? spiralIdx.get(k) : -1; };
const districtOpen = (dx, dy) => { const i = districtIndex(dx, dy); return i >= 0 && i < W.districts; };
function claimable(cx, cy) { const [dx, dy] = G.districtOfChunk(cx, cy); return districtOpen(dx, dy) && !G.isHubChunk(cx, cy) && !G.isRoadChunk(cx, cy) && !W.claims[G.ck(cx, cy)]; }
/* the closest free plot to a chunk (for towers that had to make way for a street) */
function nearestFreePlot(cx, cy) {
  for (let r = 1; r <= 24; r++) { let best = null, bd = Infinity;
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r || !claimable(x, y)) continue;
      const d = Math.hypot(x - cx, y - cy) + Math.random() * 0.01; if (d < bd) { bd = d; best = [x, y]; } }
    if (best) return best; }
  return findHomestead();
}
/* move a whole tower (every floor, machine and upgrade) to chunk nh; returns the old home chunk key */
function relocateTower(p, nh) {
  const oldK = G.ck(p.home[0], p.home[1]), nk = G.ck(nh[0], nh[1]), ddx = (nh[0] - p.home[0]) * G.CHUNK, ddy = (nh[1] - p.home[1]) * G.CHUNK;
  for (const m of p.machines) { m.x += ddx; m.y += ddy; }
  for (const k of p.claims) if (W.claims[k] === p.id) delete W.claims[k];
  p.home = [nh[0], nh[1]]; p.claims = [nk]; W.claims[nk] = p.id; bases.delete(p.id);
  return oldK;
}
const PLOT_MOVE_GAP = 10 * 60 * 1000;   /* moving your tower again needs a 10 minute wait */
function freeChunkCount() {
  let n = 0;
  for (let i = 0; i < W.districts; i++) { const [dx, dy] = G.spiral(i); for (let ly = 0; ly < 8; ly++) for (let lx = 0; lx < 8; lx++) if (claimable(dx * 8 + lx, dy * 8 + ly)) n++; }
  return n;
}
function maybeExpandFrontier() {
  while (freeChunkCount() < 24) {
    const i = W.districts++, [dx, dy] = G.spiral(i);
    sysChat(`🗺️ The world grew! A new district, ${G.districtName(i)}, has opened on the frontier (${dx}, ${dy}).`, 'event');
    broadcast({ t: 'districts', n: W.districts });
  }
}
function findHomestead() {
  maybeExpandFrontier();
  for (let i = 0; i < W.districts; i++) {
    const [dx, dy] = G.spiral(i); let best = null, bs = -1;
    for (let ly = 0; ly < 8; ly++) for (let lx = 0; lx < 8; lx++) {
      const cx = dx * 8 + lx, cy = dy * 8 + ly;
      if (!claimable(cx, cy)) continue;
      const freeN = G.DIRS.filter(([a, b]) => claimable(cx + a, cy + b)).length;
      if (freeN < 2) continue;
      const score = freeN * 10 + Math.min(depCount(cx, cy), 200) / 10 + Math.random() * 5;
      if (score > bs) { bs = score; best = [cx, cy]; }
    }
    if (best) return best;
  }
  W.districts++; return findHomestead();
}

// ===================== Players & accounts =====================
const randColor = () => `hsl(${Math.floor(Math.random() * 360)},75%,60%)`;
function newMineBlocks(rank, size = G.MINE.W) {
  const MW = size, D = size, H = G.MINE.H, base = G.mineComposition(rank), b = new Uint8Array(MW * D * H);
  for (let y = 0; y < H; y++) {
    // depth 0 at the top, 1 at the bottom: less stone, more of every ore, and the next tiers of gems show up early
    const d = (H - 1 - y) / (H - 1), w = base.slice();
    w[1] *= 1 - 0.55 * d;
    for (let id = 2; id <= 5; id++) w[id] *= 1 + d;
    for (let id = 6; id <= 9; id++) w[id] = w[id] * (1 + 3 * d) + Math.max(0, d - 0.25 * (id - 5)) * (10 - id) * 1.2;
    w[10] *= 1 + 2 * d;
    w[11] *= 1 - 0.75 * d; w[12] *= 1 + 2 * d; w[13] *= 1 + 3 * d; w[14] *= 1 + d; w[16] *= 1 + 2 * d; w[17] *= 1 + 1.5 * d;   // gravel near the top, gems / fossils / treasure deeper
    const tot = w.reduce((a, c) => a + c, 0);
    for (let z = 0; z < D; z++) for (let x = 0; x < MW; x++) { let r = Math.random() * tot, id = 1; for (; id < w.length; id++) { r -= w[id]; if (r < 0) break; } b[(y * D + z) * MW + x] = Math.min(id, w.length - 1); }
  }
  return b;
}
function newPlayer(name) {
  const id = crypto.randomUUID(), home = findHomestead();
  const p = {
    id, name, color: randColor(), cash: pads.enabled ? 100 : 500, lifetime: 0, home, claims: [G.ck(home[0], home[1])], machines: [],
    quest: 0, playtime: 0, stars: 0, starFloor: 0, shop: {}, pledge: null,
    stats: { produced: {}, sold: 0, delivered: 0, project: 0 }, rates: { exp: {}, imp: {} }, rateSince: 0,
    mine: { rank: 0, prestige: 0, shards: 0, ench: {}, bp: {}, bpLvl: 0, mined: 0, blocks: Buffer.from(newMineBlocks(0)).toString('base64') },
    lastSeen: Date.now(), lastDaily: '', streak: 0, created: Date.now(), tokens: [], plotPicked: false, linesV1: true, linesV2: true, linesV3: true, tcosV2: true, cleanV1: true, econV3: true,
  };
  W.claims[p.claims[0]] = id;
  db.players[id] = p;
  ensurePlayer(p);
  p.keys.common = 1;
  if (process.env.DEV_CASH) p.cash += Number(process.env.DEV_CASH) || 0; // local testing only
  maybeExpandFrontier();
  return p;
}
// Keeper slot capacity: derived from keeper_vault perk + prestige tier (B9)
function keeperMaxSlots(p) {
  const prestige = Math.max((p && p.padProto && p.padProto.prestige) || 0, (p && p.asc) || 0);
  return Math.min(2, (G.shopLv(p, 'keeper_vault') || 0) + (prestige >= 5 ? 2 : prestige >= 2 ? 1 : 0));
}
// Fill in fields added in later updates (keeps old saves working)
function ensurePlayer(p) {
  if (!p.fbV1 && p.stats) { p.fbV1 = true; const c = (p.stats.c ||= {}); let est = Math.max(0, (p.floors || 1) - 1); for (let a = 0; a < (p.asc || 0); a++) est += G.maxFloorsFor(a) - 1; if (!(c.floorsBuilt >= est)) c.floorsBuilt = est; }   /* 🏗️ total floors built: every run's floors (Ascensions keep it) */
  if (!p.beltsAuto && p.machines) { p.beltsAuto = true; syncBelts(p); }   // conveyors now follow their dropper
  if (!p.localFloors) {   // floors used to be counted across ascensions; now each ascension starts again at floor 1
    p.localFloors = true; const b = (p.asc || 0) * G.TOWER.SET;
    if (b > 0 && (p.floors || 1) > b) { p.floors -= b; p.machines = (p.machines || []).filter((m) => (m.f || 0) >= b).map((m) => ({ ...m, f: (m.f || 0) - b })); }
    else if (b > 0) { p.floors = 1; p.machines = []; }
    if (b > 0 && p.home && !(p.machines || []).some((m) => m.k === 'dropper')) starterLayout(p);   // a fresh starter line on the new floor 1
  }
  delete p.bp; delete p.bpSeen; delete p.bpRerolls;   // Blueprints were removed (replaced by Floor Medals)
  p.medals ??= {};
  p.codex ??= {}; p.codex.g ??= {}; p.codex.ck ??= {};   /* 📖 Ore Codex (F2): gilded seen + page checkpoints paid */
  if (!p.medalsV2) {   // medals used to be ore shipped per floor: keep every medal already earned, as its tier
    p.medalsV2 = true; for (const k of Object.keys(p.medals)) { const v = p.medals[k]; let t = 0; for (const at of [1e3, 1e4, 1e5, 1e6, 1e7]) if (v >= at) t++; if (t) p.medals[k] = t; else delete p.medals[k]; }
  }
  refreshMedals(p, null, true);   // floors already finished count straight away
  // Prison Prestige Shop: tokens for every prestige already done; anyone who bought the old Auto-Sell enchant keeps it as a perk
  (p.keys ??= { common: 0, rare: 0, legendary: 0 }).bsm ??= 0;
  if (!p.sideScrapV1) {   /* the old third side modes (Sky Isles -> Lab -> Reactor Rush) were removed: their keys become Common keys, everything else goes */
    p.sideScrapV1 = true;
    if (p.keys) { const k = (p.keys.lab || 0) + (p.keys.isle || 0); if (k > 0) { p.keys.common = (p.keys.common || 0) + k; p.sideScrapKeys = k; } delete p.keys.lab; delete p.keys.isle; }
    if (p.boostInv) for (const k of Object.keys(p.boostInv)) { const b = G.BOOSTS[k.split(':')[0]]; if (!b || b.zone === 'lab' || b.zone === 'isle') delete p.boostInv[k]; }
    for (const k of ['lab', 'isle', 'labV1', 'labV2', 'labV3', 'labV4', 'labGift', 'labGift2', 'labGift3']) delete p[k];
  }
  if (!p.sideScrapV2) {   /* and the tower bonus they left behind (p.legacyBonus, 2026-11-12) is removed too, with their stats and Great Works source */
    p.sideScrapV2 = true; if (p.legacyBonus) p.sideScrapLost = Math.round(p.legacyBonus * 100);
    delete p.legacyBonus; delete p.sideScrapGift;
    if (p.workSrc) delete p.workSrc.lab;
    const c = p.stats && p.stats.c; if (c) for (const k of Object.keys(c)) if (/^(rush|isle|lab)[A-Z]/.test(k) || k === 'keys_lab' || k === 'keys_isle') delete c[k];
  }
  prison.ensure(p); pkr.ensure(p); purr.ensure(p); pads.ensure(p); robots.ensure(p); padsLaunch.ensure(p); bsmAug.ensure(p); liveOps.ensure(p); empire.ensure(p); skyline.ensure(p); fever.ensure(p); lucky.ensure(p); mastery.ensure(p); guildWars.ensure(p);
  p.bsm ??= {}; { const b = p.bsm;
    if (b.scrap !== undefined && !b.v2) {
      let back = 0; for (let i = 0; i < (b.rank || 0); i++) back += Math.round(250 * Math.pow(1.55, i));
      for (let i = 0; i < ((b.perks && b.perks.deadeye) || 0); i++) back += Math.round(200 * Math.pow(1.42, i));
      b.scrap += back; if (b.perks) delete b.perks.deadeye; b.rank = 0;
      if (b.guns) for (const k of Object.keys(b.guns)) if (typeof b.guns[k] === 'number') b.guns[k] = { d: b.guns[k], r: 0, c: 0 };
    }
    b.v2 = true; b.cur ??= 1; b.scrap ??= 0; b.rank ??= 0; b.xp ??= 0; b.best ??= 0; b.guns ??= { pistol: { d: 0, r: 0, c: 0 } }; b.gun ??= 'pistol'; b.perks ??= {}; b.kills ??= {}; b.bt ??= {}; b.bty ??= null; b.earned ??= 0;
    /* Basement 2.0: per-gun kills (tiers), variants. gkV1: guns you already own start with your old kills shared out between them (up to Gold) */
    b.gk ??= {}; b.gv ??= {}; b.vars ??= {}; b.gt ??= {};
    if (!b.gkV1) { b.gkV1 = true; const own = Object.keys(b.guns).filter((id) => G.GUNS[id]), tot = Object.values(b.kills || {}).reduce((a, n) => a + (+n || 0), 0), each = own.length ? Math.min(2000, Math.floor(tot / own.length)) : 0;
      for (const id of own) { b.gk[id] = Math.max(b.gk[id] || 0, each); b.gt[id] = G.gunTier(b, id); } }
    for (const id of Object.keys(b.gv)) if (!G.GUN_VARIANTS[b.gv[id]] || !b.vars[b.gv[id]]) delete b.gv[id];
    if (!G.GUNS[b.gun] || b.guns[b.gun] === undefined) b.gun = 'pistol'; }
  if (p.mine) { const M = p.mine; M.pshop ??= {};
    if (!M.quakeV2) { M.quakeV2 = true; const q = (M.ench && M.ench.quake) || 0; if (q > 15) { let back = 0; for (let i = 15; i < q; i++) back += Math.round(4000 * Math.pow(1.7, i)); M.ench.quake = 15; M.shards = (M.shards || 0) + back; } }
    if (!M.mineV3) {   /* Mine 3.5: bombs and Mine Bots retired, refund what they cost (Shards) and the bot perks (tokens) */
      M.mineV3 = true; let back = 0;
      for (let i = 0; i < (M.bots || 0); i++) back += Math.round(2000 * Math.pow(1.9, i));
      for (let i = 0; i < (M.botLv || 0); i++) back += Math.round(6000 * Math.pow(2.1, i));
      const nx = Math.max(400, Math.round(G.rankCost(M.rank || 0, M.prestige || 0) * 0.5)), sm = Math.max(60, Math.round(G.rankCost(M.rank || 0, M.prestige || 0) * 0.12));
      if (M.bombs) back += (M.bombs.small || 0) * sm + (M.bombs.mega || 0) * nx;
      M.shards = (M.shards || 0) + back; M.refundV3 = Math.round(back);
      const tok = { botx: (l) => 1 + Math.floor(l / 3), botbay: (l) => 2 + l, firmware: (l) => 2 + l };
      for (const [id, c] of Object.entries(tok)) { const l = M.pshop[id] || 0; for (let i = 0; i < l; i++) M.ptok = (M.ptok || 0) + c(i); delete M.pshop[id]; }
      delete M.bots; delete M.botLv; delete M.bombs;
    }
    M.ctr ??= null; if (!M.ptokV1) { M.ptokV1 = true; M.ptok = (M.ptok || 0) + (M.prestige || 0); } M.ptok ??= 0; if (M.ench && M.ench.autosell) { M.pshop.autosell = 1; delete M.ench.autosell; } }
  p.plotPicked ??= true; p.asc ??= 0; p.boostInv ??= {}; p.workShare ??= G.WORK_SHARE_DEFAULT;   // stored boosts from crates: { 'xp2x:15': count }
  p.route ??= {}; p.contrib ??= 0; p.contribRank ??= -1;   // economy v2: where each item goes, Great Works points
  // Cleanup v1: the tech tree and crafted goods were removed. Research is refunded, crafted stock is bought back.
  if (!p.cleanV1) {
    p.cleanV1 = true; let refund = 0;
    const TECH_COST = { metallurgy: 1500, defense1: 2500, logistics: 5000, electronics: 12000, terminal: 40000, mechanics: 50000, defense2: 90000, computing: 200000, robotics: 900000 };
    for (const k of Object.keys(p.tech || {})) refund += TECH_COST[k] || 0;
    const CRAFTED = { iron_ingot: 5, copper_ingot: 5, glass: 4, gear: 16, wire: 4, steel: 22, circuit: 30, motor: 100, computer: 145, robot: 480 };
    p.warehouse ||= {};
    for (const [k, v] of Object.entries(CRAFTED)) if (p.warehouse[k]) { refund += p.warehouse[k] * v; delete p.warehouse[k]; }
    for (const k of Object.keys(p.warehouse)) if (!G.ITEMS[k]) delete p.warehouse[k];
    for (const k of Object.keys(p.route)) if (!G.ITEMS[k]) delete p.route[k];
    delete p.tech; delete p.autosell;
    if (refund > 0) { p.cash += refund; p.cleanRefund = Math.round(refund); }
  }
  p.level ??= 1; p.xp ??= 0; p.pick ??= 0; p.boosts ??= {}; p.ach ??= {}; p.guild ??= null;
  if (!p.achV2) { p.achV2 = true; p.ach = {}; }   // achievements became tiered tracks (re-earned on the next check)
  p.keys ??= { common: 0, rare: 0, legendary: 0 };
  p.cos ??= { own: [], eq: {} };
  if (p.cos.hats || p.cos.trails) {   // cosmetics v1 (hats + trails) -> one catalogue: own = ids, eq = slot -> id
    const own = [...(p.cos.hats || []).map((h) => 'hat_' + h), ...(p.cos.trails || []).map((t) => 'trail_' + t)].filter((id) => G.COS[id]);
    p.cos = { own, eq: { hat: p.cos.hat ? 'hat_' + p.cos.hat : null, trail: p.cos.trail ? 'trail_' + p.cos.trail : null } };
  }
  p.cos.own ??= []; p.cos.eq ??= {}; p.cos.sk ??= Math.floor(Math.random() * G.SKIN_TONES.length); p.cos.hs ??= 1; p.cos.hc ??= 1; p.cos.v ??= 1;
  p.tcos ??= { own: [], eq: {} };   // tower cosmetics: bought in the Style menu (or crate exclusives)
  p.stats.crates ??= 0; p.stats.bossDmg ??= 0; p.stats.bossKills ??= 0; p.stats.lucky ??= 0;
  // The plot is now a multi-floor tower inside the home chunk. Older saves are converted once:
  // extra land is released, machines outside the tower are removed, old tower droppers are refunded.
  if (p.floors === undefined) {
    p.floors = 1;
    for (const c of p.claims.slice(1)) if (W.claims[c] === p.id) delete W.claims[c];
    p.claims = [G.ck(p.home[0], p.home[1])];
    const F = G.footOf(p.home), V = G.vaultOf(p.home);
    p.machines = p.machines.filter((m) => G.MACHINES[m.k] && m.k !== 'dropper' && G.inFoot(F, m.x, m.y) && !G.inVault(V, m.x, m.y) && !G.isElevTile(F, m.x, m.y));
    for (const m of p.machines) m.f = 0;
    if (p.tower) { for (const sl of p.tower.slots) if (sl) p.cash += 200 * (sl.tier + 1); delete p.tower; }
    starterLayout(p);
    p.rates = { exp: {}, imp: {} };
  }
  p.machines = p.machines.filter((m) => G.MACHINES[m.k]);
  // The free build menu was replaced by conveyor lines: refund what older towers had built, then give them a starter line.
  if (!p.linesV1) {
    const counts = {}; let refund = 0;
    for (const m of p.machines) { const n = counts[m.k] = (counts[m.k] || 0) + 1; refund += G.machineCost(m.k, n - 1) + (G.canUpgrade(m.k) ? G.upgradesSpent(m.k, m.lv || m.t || 0, n) : 0); }
    refund = Math.max(0, refund - (G.machineCost('dropper', 0) + 3 * G.machineCost('belt', 0) + G.machineCost('export', 0)));   // the old starter line was free
    p.cash += refund; p.machines = []; starterLayout(p); p.rates = { exp: {}, imp: {} }; p.linesV1 = true; p.linesV2 = true; p.linesV3 = true;
    p.linesRefund = Math.round(refund);
  }
  // Economy v3: no market/warehouse/raids. Stock is paid out at full value, droppers drop their floor's ore, ⭐ Stars
  // are credited for floors already climbed and ascensions already made.
  p.stars ??= 0; p.starFloor ??= 0; p.shop ??= {}; p.pledge ??= null;
  p.vip ??= { q: [], left: G.VIP.every[0], n: 0, gf: -1, ge: 0 };   /* 🎩 Tower VIPs (F3) */
  if (!p.runV1) { p.runV1 = true; p.run = { a: p.asc || 0, d: {} }; for (const g of G.runGoals(p.asc)) if (G.runGoalVal(g, p.floors || 1, G.countOf(p.machines || [], 'dropper')) >= g.n) p.run.d[g.id] = 1; }   /* 🏁 run milestones (T8): goals already passed in the current run don't pay out retroactively */
  if (!p.rs) {   /* ⭐ F1/F5 run tracking: t = run start, l = lifetime earned at the start, f = { floor: ms to reach it }. Old saves: estimate
    the start earnings as lifetime minus the floors already bought this run; o = start time unknown (no times / PBs for this run) */
    let spent = 0; for (let f = 1; f < (p.floors || 1); f++) spent += G.floorPrice(p, f);
    p.rs = { t: Date.now(), l: Math.max(0, (p.lifetime || 0) - spent), f: {} }; if ((p.floors || 1) > 1 || p.asc || p.lifetime > 0) p.rs.o = 1;
  }
  p.runBest ??= { f: {} }; p.runLast ??= null;
  if (!p.medalsV2) { p.medalsV2 = true; const o = p.medals || {}, n = {}; for (const [k, v] of Object.entries(o)) { const a = Math.floor(k / 50); n[G.absF(a, k - a * 50)] = v; } p.medals = n; }
  if (!p.archV1) { p.archV1 = true; const l = (p.shop && p.shop.build) || 0; if (l) { for (let i = 0; i < l; i++) p.stars = (p.stars || 0) + 1 + Math.floor(i / 2); delete p.shop.build; p.archRefund = l; } }   /* Architect removed (user) */
  if (p.padLaunchChoice && p.walletV1 && !p.padPerksV1) {   /* ⭐ perks that only helped the old conveyor lines: refunded once */
    p.padPerksV1 = true; let back = 0;
    for (const d of G.PRESTIGE_SHOP) if (!G.padPerkOk(d.id)) { const l = p.shop[d.id] || 0; for (let i = 0; i < l; i++) back += d.cost(i); delete p.shop[d.id]; }
    if (back > 0) { p.stars = (p.stars || 0) + back; p.padPerkBack = back; }
  }
  if (!p.perksV2) {   /* Perks 2.0: refund every ⭐ / 🔶 spent on perks that were removed, once */
    p.perksV2 = true;
    for (const [id, cost] of Object.entries(G.OLD_TOWER_PERKS)) { const l = p.shop[id] || 0; for (let i = 0; i < l; i++) p.stars += cost(i); delete p.shop[id]; }
    if (p.mine && p.mine.pshop && p.mine.pshop.botboost) { for (let i = 0; i < p.mine.pshop.botboost; i++) p.mine.ptok = (p.mine.ptok || 0) + 1 + i; delete p.mine.pshop.botboost; }
    if (p.bsm) { let n = 0; for (let d = 1; d <= (p.bsm.best || 0); d++) if (G.bsmBossFloor(d)) n++; p.bsm.cores = (p.bsm.cores || 0) + n; p.bsm.coreAt = p.bsm.best || 0; }
  }
  if (p.bsm) { p.bsm.cshop ??= {}; p.bsm.cores ??= 0; p.bsm.coreAt ??= 0; }
  if (p.bsm && !p.bsm.coresV5) {   /* 2026-11-27: 5 cores per 5 floors (was 1 per boss): pay the difference for floors already beaten, once */
    p.bsm.coresV5 = true; const B = p.bsm, best = B.best || 0, owed = G.BSM_CORES.n * Math.floor(best / G.BSM_CORES.every) - Math.floor(Math.min(B.coreAt || 0, best) / 10);
    if (owed > 0) { B.cores = (B.cores || 0) + owed; p.coreRefund = owed; }
  }
  if (p.bsm && p.bsm.gunsV3 && !p.bsm.gunsV4) {   /* Guns 4.0: upgrades are per gun now, reset again and refund at today's prices */
    const b = p.bsm; b.gunsV4 = true; let back = 0;
    for (const [id, gl] of Object.entries(b.guns || {})) { if (!G.GUNS[id] || !gl || typeof gl !== 'object') continue; for (const mod of ['d', 'r', 'c']) for (let i = 0; i < (gl[mod] || 0); i++) back += G.modCost(id, mod, i); b.guns[id] = { d: 0, r: 0, c: 0 }; }
    b.scrap = (b.scrap || 0) + back; b.gunRefund4 = 1 + Math.round(back);
  }
  if (p.bsm && !p.bsm.gunsV3) { p.bsm.gunsV4 = true;   /* Guns 3.0: every gun upgrade reset, all their Scrap back (old prices) */
    const b = p.bsm; b.gunsV3 = true; let back = 0;
    for (const [id, gl] of Object.entries(b.guns || {})) { const Gn = G.GUNS[id]; if (!Gn || !gl || typeof gl !== 'object') continue;
      for (const mod of ['d', 'r', 'c']) for (let i = 0; i < (gl[mod] || 0); i++) back += G.OLD_MODCOST(Gn.unlock, mod, i);
      b.guns[id] = { d: 0, r: 0, c: 0 }; }
    b.scrap = (b.scrap || 0) + back; if (back > 0) b.gunRefund = Math.round(back);
  }
  // Tower Style was removed (floor themes took over): refund every cosmetic bought
  if (p.style) {
    const OLD_STYLE_COST = {"glass_rose":25000,"glass_mint":25000,"glass_sky":40000,"glass_gold":150000,"glass_violet":150000,"glass_obsidian":750000,"trim_cyan":15000,"trim_pink":15000,"trim_lime":15000,"trim_red":30000,"trim_gold":60000,"trim_white":120000,"roof_flag":30000,"roof_antenna":60000,"roof_dish":150000,"roof_crown":500000,"roof_helipad":1500000,"roof_statue":5000000,"decor_lamps":10000,"decor_planters":20000,"decor_carpet":45000,"decor_palms":80000,"decor_fountain":250000,"decor_sign":400000,"decor_statue":2500000,"floor_wood":50000,"floor_carbon":120000,"floor_marble":200000,"floor_neon":600000};
    const refund = (p.style.owned || []).reduce((a, id) => a + (OLD_STYLE_COST[id] || 0), 0);
    if (refund > 0) { p.cash += refund; console.log(`Refunded $${refund} of Tower Style to ${p.name}`); }
    delete p.style;
  }
  if (p.mine.shards === undefined) { p.mine.shards = Math.round((p.mine.tokens || 0) * 20); delete p.mine.tokens; delete p.mine.shipOres; }   // 💠 Shards replace tokens
  mineV2.ensure(p);   /* ⛏️ after every old-mine migration: it converts what they left */
  if (!p.econV3) {
    p.econV3 = true; let pay = 0;
    for (const [k, n] of Object.entries(p.warehouse || {})) if (G.ITEMS[k] && n > 0) pay += G.ITEMS[k].price * n;
    if (pay > 0) { p.cash += pay; p.stockPayout = Math.round(pay); }
    delete p.warehouse; delete p.route; delete p.stance; delete p.stanceAt; delete p.lastRaided;
    p.starFloor = Math.floor((p.floors || 1) / G.STAR_FLOOR_EVERY) * G.STAR_FLOOR_EVERY;
    p.stars = p.starFloor / G.STAR_FLOOR_EVERY; for (let a = 0; a < (p.asc || 0); a++) p.stars += G.ascendStars(a);
  }
  for (const m of p.machines) if (m.k === 'dropper') m.r = G.oreOfFloor(G.absF(p.asc, m.f));
  // Lines v2: the 10 line slots per floor were spread out. Every line moves (machines, levels and all) to its new spot.
  if (!p.linesV2) {
    p.linesV2 = true;
    const F = G.footOf(p.home), L = G.LINES, oldSlots = [];
    for (const row of L.OLD_ROWS) for (const x0 of L.OLD_X0) oldSlots.push({ row, x0 });
    for (const m of p.machines) {
      const lx = m.x - F.x0, ly = m.y - F.y0, i = oldSlots.findIndex((o) => ly === o.row && lx >= o.x0 && lx < o.x0 + L.LEN); if (i < 0) continue;
      const o = oldSlots[i], n = G.V2_SLOTS[i]; m.x = F.x0 + n.x0 + (lx - o.x0); m.y = F.y0 + n.row;
    }
  }
  // Lines v3: slots used to zig-zag across the aisle (slot 1 = row 1 east). Every line moves to the spot of its own slot number
  // in the new column order, so its ore value, costs and critter boosts stay exactly the same.
  if (!p.linesV3) {
    p.linesV3 = true;
    const F = G.footOf(p.home), L = G.LINES;
    for (const m of p.machines) {
      const lx = m.x - F.x0, ly = m.y - F.y0, i = G.V2_SLOTS.findIndex((o) => ly === o.row && lx >= o.x0 && lx < o.x0 + L.LEN); if (i < 0) continue;
      const o = G.V2_SLOTS[i], n = G.LINE_SLOTS[i]; m.x = F.x0 + n.x0 + (lx - o.x0); m.y = F.y0 + n.row;
    }
  }
  // Tower pieces v2: the old colour lists (tw_<slot>_<i>) are gone. An equipped old piece becomes the new piece at the same
  // point of the climb; unknown ids are dropped. Milestone pieces are then granted below, so nothing has to be re-claimed.
  if (!p.tcosV2) {
    p.tcosV2 = true; const OLDN = { glass: 80, trim: 80, floor: 80, roof: 30, beacon: 40, banner: 60, sign: 40 };
    for (const [slot, id] of Object.entries(p.tcos.eq || {})) {
      const mm = /^tw_([a-z]+)_(\d+)$/.exec(id || ''); if (!mm) { if (id && !G.COS[id]) p.tcos.eq[slot] = null; continue; }
      const list = G.cosOfSlot(slot).filter((c) => c.shop).sort((a, b) => a.k - b.k), nw = list[Math.min(list.length - 1, Math.round((+mm[2] / Math.max(1, (OLDN[slot] || 2) - 1)) * (list.length - 1)))];
      p.tcos.eq[slot] = nw ? nw.id : null; if (nw && !p.tcos.own.includes(nw.id)) p.tcos.own.push(nw.id);
    }
    p.tcos.own = p.tcos.own.filter((id) => G.COS[id]);
  }
  grantMilestoneCos(p);
  if (!p.tut || typeof p.tut !== 'object') {
    p.tut = (p.playtime || 0) > 300 ? { step: 6, done: true, skipped: true } : { step: 0, done: false, skipped: false };
  } else {
    if (typeof p.tut.step !== 'number' || !Number.isFinite(p.tut.step)) p.tut.step = 0;
    p.tut.done = !!p.tut.done;
    p.tut.skipped = !!p.tut.skipped;
  }
  if (!p.keeper || typeof p.keeper !== 'object') p.keeper = { slots: 0, saved: [] };
  if (!Array.isArray(p.keeper.saved)) p.keeper.saved = [];
  p.keeper.slots = keeperMaxSlots(p);
  for (const m of p.machines) if (m.t !== undefined) { if (m.k === 'dropper' && !m.lv) m.lv = m.t; delete m.t; }   // droppers used to keep their tier in t
}
// A tiny working line so a new tower makes money immediately: dropper → conveyors → export dock.
// A brand-new (or freshly ascended) tower starts with one conveyor line in the first slot of the ground floor.
// A brand-new (or freshly ascended) tower starts with one free line on the first floor of its current set
const starterFloor = () => 0;   // floors restart at 1 after every Ascension
function starterLayout(p) {
  const f = starterFloor(p), want = newLine(p, G.footOf(p.home), f, 0);
  p.machines = p.machines.filter((m) => !want.some((w) => w.x === m.x && w.y === m.y && (m.f || 0) === f));
  p.machines.push(...want);
}
// A new line: its dropper drops the floor's ore; Head Start / Greased Belts perks pre-upgrade it
function newLine(p, F, f, slot) {
  const parts = G.lineMachines(F, f, slot, G.oreOfFloor(G.absF(p.asc, f))), hs = Math.min(G.maxLevel('dropper'), G.shopLv(p, 'mk')), gb = Math.min(G.maxLevel('belt'), G.shopLv(p, 'belts'));
  for (const q of parts) { if (q.k === 'dropper' && hs) q.lv = hs; if (q.k === 'belt' && gb) q.lv = gb; }
  return parts;
}
const boosted = (p, k) => (p.boosts[k] || 0) > Date.now();
const bm = (p, stat) => G.boostMult(p.boosts, stat);   /* the strongest running boost on that stat (1 = none) */
function giveKey(p, kind, n = 1) { p.keys[kind] = (p.keys[kind] || 0) + n; bump(p, 'keys_' + kind, n); }
const weekly = G.weeklyOrder(db.players, (p,key) => {
  giveKey(p,key);
  const s = sessions.get(p.id);
  if (s) toast(s,'📦 Weekly order complete! +1 '+G.CRATES[key].name+' key','good');
});
function unlockCosmetic(p, ref, s) {
  const [slot, id] = ref.split(':'), cid = slot + '_' + id, def = G.COS[cid]; if (!def || p.cos.own.includes(cid)) return false;
  p.cos.own.push(cid); toast(s, `🎁 Unlocked ${G.SLOT_INFO[def.slot][0]} ${def.name}! Wear it from the Style menu (G).`, 'good');
  return true;
}
// a player's look as other players need it (sent on request, versioned by p.cos.v)
function lookOf(p) { const c = p.cos || {}; return { sk: c.sk | 0, hs: c.hs | 0, hc: c.hc | 0, col: p.color, eq: c.eq || {} }; }
const towerLookOf = (p) => (p.tcos && p.tcos.eq) || {};
function gainXP(p, amt, s) {
  if (!(amt > 0)) return;
  p.xp += amt * bm(p, 'xp') * (1 + 0.1 * G.shopLv(p, 'study')) * (event && event.type === 'xpstorm' ? 2 : 1);
  while (p.xp >= G.xpForLevel(p.level)) {
    p.xp -= G.xpForLevel(p.level); p.level++;
    const r = G.levelReward(p.level); r.cash = rewardCash(p, r.cash, padPlayer(p) ? 8 : 60);   /* levels come fast early on: a small bonus, not a free floor */ p.cash += r.cash; if (r.key) giveKey(p, r.key);
    if (Math.random() < 0.08 * G.shopLv(p, 'keys')) { giveKey(p, 'common'); if (s) toast(s, '🗝️ Key Collector: +1 📦 common key', 'good'); }
    if (G.LEVEL_UNLOCKS[p.level]) unlockCosmetic(p, G.LEVEL_UNLOCKS[p.level], s);
    if (s) send(s, { t: 'levelUp', level: p.level, cash: r.cash, key: r.key });
    if (p.level % 10 === 0) sysChat(`🎉 ${p.name} reached level ${p.level}!`, 'rare');
    if (s) pushNameplate(s);
  }
}
function pushNameplate() { /* nameplates travel in the 10 Hz world snapshot */ }
const netWorth = (p) => p.lifetime || 0;   // leaderboard: total ever earned (cash resets on Ascension)
const scryptAsync = (pass, salt) => new Promise((res, rej) => crypto.scrypt(pass, salt, 64, (e, k) => (e ? rej(e) : res(k))));
/* 🔑 password recovery: every account can hold ONE recovery code (shown to the player once, stored only as a salted scrypt
   hash like the password). "Forgot password?" on the login screen = username + code + new password; it logs out every
   device and replaces the code. Players who never saved a code: scripts/reset-password.js (server owner, server stopped). */
const RC_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   /* 32 letters: no 0/O, 1/I; 256 % 32 = 0 so every letter is equally likely */
const normCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 32);
function acctOf(p) { const a = db.accounts[String(p.name || '').toLowerCase()]; return a && a.id === p.id ? a : Object.values(db.accounts).find((x) => x.id === p.id) || null; }
async function newRecovery(acct) {
  const b = crypto.randomBytes(12); let c = ''; for (let i = 0; i < 12; i++) c += RC_ABC[b[i] % 32];
  const salt = crypto.randomBytes(16).toString('hex'); acct.rsalt = salt; acct.rhash = (await scryptAsync(c, salt)).toString('hex'); acct.rAt = Date.now();
  return c.slice(0, 4) + '-' + c.slice(4, 8) + '-' + c.slice(8);
}
async function checkPass(acct, pass) { const h = await scryptAsync(String(pass || ''), acct.salt); return crypto.timingSafeEqual(h, Buffer.from(acct.hash, 'hex')); }
async function setPass(acct, pass) { acct.salt = crypto.randomBytes(16).toString('hex'); acct.hash = (await scryptAsync(pass, acct.salt)).toString('hex'); }
function dropTokens(p, keep) { for (const t of p.tokens || []) if (t !== keep) tokens.delete(t); p.tokens = (p.tokens || []).filter((t) => t === keep); }
/* wrong codes per username (any connection): 5 per 15 minutes, so a code can't be guessed by reconnecting */
const recFails = new Map();
const recBlocked = (lname) => { const f = recFails.get(lname); if (f && Date.now() - f.t > 15 * 60000) { recFails.delete(lname); return false; } return !!f && f.n >= 5; };
const recFail = (lname) => { const f = recFails.get(lname) || { n: 0, t: Date.now() }; f.n++; recFails.set(lname, f); };
function issueToken(p) { const t = crypto.randomBytes(24).toString('hex'); p.tokens = (p.tokens || []).slice(-4); p.tokens.push(t); tokens.set(t, p.id); return t; }

// ===================== Bases =====================
function baseOf(p) {
  let b = bases.get(p.id);
  if (b) return b;
  const vault = G.vaultOf(p.home), claimSet = new Set(p.claims), grid = new Map();
  for (const m of p.machines) {
    grid.set(K3(m.x, m.y, m.f || 0), m);
  }
  b = { vault, claimSet, grid, foot: G.footOf(p.home) };
  bases.set(p.id, b); return b;
}
const K3 = (x, y, f) => x + ',' + y + ',' + f;
function baseChanged(p, chunksTouched) {
  bases.delete(p.id); refreshMedals(p, sessions.get(p.id));
  const sim = sims.get(p.id); if (sim) sim.rebuild();
  for (const c of chunksTouched || p.claims) pushChunk(c);
}
function chunkPayload(c, lite) {
  const owner = W.claims[c], p = owner && db.players[owner];
  if (!p) return { t: 'chunk', k: c, owner: null, lite: !!lite };
  const b = baseOf(p), [cx, cy] = G.parseCk(c), home = p.home[0] === cx && p.home[1] === cy;
  return {
    t: 'chunk', k: c, machines: home && !lite ? p.machines : [], lite: !!lite,
    owner: { id: p.id, name: p.name, color: p.color, online: sessions.has(p.id), pad: padPlayer(p) || undefined /* FUN-I: visitors draw the pad floors, not the old lines */, asc: p.asc || 0, med: home ? medalStr(p) : '', tc: home ? towerLookOf(p) : {}, likes: p.likes || 0, wLikes: home ? weeklyLikesOf(p, socialNow()) : 0, star: home ? towerStarSummary(p).s : 0 },
    vault: home ? b.vault : null, floors: home ? p.floors : 0,
  };
}
// Raise machines up to `rounds` levels each. Each round buys the cheapest next level first, so cash spreads evenly.
function upgradeMachines(p, list, rounds) {
  let spent = 0, levels = 0; const touched = new Set(), owned = {};
  for (const q of list) owned[q.k] ??= G.countOf(p.machines, q.k);
  for (let r = 0; r < rounds; r++) {
    const todo = list.filter((q) => G.levelOf(q) < G.maxLevel(q.k)).map((q) => ({ q, c: G.upgradeCost(q.k, G.levelOf(q), owned[q.k], G.linePos(p.home, q, p.asc)) })).sort((a, b) => a.c - b.c);
    let any = false;
    for (const { q, c } of todo) { if (p.cash < c) break; p.cash -= c; spent += c; q.lv = G.levelOf(q) + 1; levels++; shinyRoll(p, q); touched.add(q); any = true; }
    if (!any) break;
  }
  const left = list.filter((q) => G.levelOf(q) < G.maxLevel(q.k)).length;
  return { spent, levels, machines: touched.size, left };
}
// Max one or more lines of floor f: every missing Ore Upgrader and every level, always buying the cheapest next step.
// Returns { spent, levels, adds, lines (how many of the slots exist), left (steps still to buy), next (cost of the cheapest one) }.
function maxLines(p, f, slots) {
  const F = G.footOf(p.home), owned = {}; let spent = 0, levels = 0, adds = 0, lines = 0, next = 0, left = false;
  const own = (k) => (owned[k] ??= G.countOf(p.machines, k));
  const rows = slots.map((slot) => { const S0 = G.LINE_SLOTS[slot], y = F.y0 + S0.row, x0 = F.x0 + S0.x0; return { slot, y, x0 }; });
  for (let guard = 0; guard < 5000; guard++) {
    let best = null; lines = 0;
    for (const L of rows) {
      const ms = p.machines.filter((q) => (q.f || 0) === f && q.y === L.y && q.x >= L.x0 && q.x < L.x0 + G.LINES.LEN); if (!ms.some((q) => q.k === 'dropper')) continue; lines++;
      const at = (i) => ms.find((q) => q.x === L.x0 + i), nx = G.LINES.UPG_AT.find((i) => at(i) && at(i).k === 'belt');
      if (nx !== undefined) { const c = G.addonCost(G.absF(p.asc, f) + L.slot / 10, ms.filter((q) => q.k === 'upgrader').length); if (!best || c < best.c) best = { c, belt: at(nx) }; }
      for (const q of ms) if (G.canUpgrade(q.k) && G.levelOf(q) < G.maxLevel(q.k)) { const c = G.upgradeCost(q.k, G.levelOf(q), own(q.k), G.linePos(p.home, q, p.asc)); if (!best || c < best.c) best = { c, q }; }
    }
    if (!best) { left = false; break; }
    if (p.cash < best.c) { left = true; next = best.c; break; }
    p.cash -= best.c; spent += best.c;
    if (best.belt) { const b = best.belt; p.machines.splice(p.machines.indexOf(b), 1, { k: 'upgrader', x: b.x, y: b.y, d: 0, f }); owned.upgrader = own('upgrader') + 1; adds++; bump(p, 'upgradersAdded'); }
    else { best.q.lv = G.levelOf(best.q) + 1; levels++; shinyRoll(p, best.q); }
  }
  return { spent, levels, adds, lines, left, next };
}
function sfxTo(s, name) { send(s, { t: 'sfx', n: name }); }
function pushChunk(c) {
  const subs = chunkSubs.get(c); if (subs && subs.size) { const d = JSON.stringify(chunkPayload(c)); for (const s of subs) sendRaw(s, d); }
  const lite = chunkLite.get(c); if (lite && lite.size) { const d = JSON.stringify(chunkPayload(c, true)); for (const s of lite) sendRaw(s, d); }
}
const chunkLite = new Map();   // chunk -> sessions that see it from far away (lite payload)
function pushPlayerChunks(p) { for (const c of p.claims) pushChunk(c); }

// Conveyors match their dropper: after any dropper change, set every belt on that line to the tier it needs
function syncBelts(p) {
  const F = G.footOf(p.home), need = new Map();
  for (const m of p.machines) if (m.k === 'dropper') { const sl = G.slotAt(F, m.x, m.y); if (sl) need.set((m.f || 0) + '|' + sl.slot, G.beltTierFor(G.levelOf(m))); }
  for (const m of p.machines) if (m.k === 'belt') { const sl = G.slotAt(F, m.x, m.y), t = sl ? need.get((m.f || 0) + '|' + sl.slot) : undefined; if (t !== undefined) m.lv = t || undefined; }
}
// A tower's economy, computed from its lines (no item-by-item simulation): every line is a dropper -> conveyors -> up to
// two Ore Upgraders -> Export Dock, so its ore per second and the value of each ore are known exactly. This costs a few
// operations per line per tick, so EVERY tower runs all the time (75 full towers = ~37k lines, still under a millisecond).
// Clients animate the ore on the belts themselves from the same numbers (public/client.js: line visuals).
const pkr = makeParkour({ G, send, toast, err, meState: (...a) => meState(...a), sfxTo, bump, pledgePoints: (...a) => pledgePoints(...a), sysChat: (t, k) => sysChat(t, k), allPlayers: () => Object.values(db.players),
  goHome: (s) => { const { x, y } = homeSpawn(s.p); tpTo(s, x, y, 0); } });
const purr = makePurr({ G, send, err, sessions });   /* 🐱 */
const robots = makeRobots({ G, send, err, toast, onConveyorChange: (offers) => { const msg = { t: 'roboConveyor', conveyor: offers, tNow: Date.now() }; for (const ss of sessions.values()) send(ss, msg); } });   /* 🤖 PADS_PROTO=1 */
const bsmAug = makeBsmAugments({ send, err, toast });   /* 🔫 R52/R53 */
const liveOps = makeLiveOps({ send, err, toast, rewardCash: (p, f, n) => rewardCash(p, f, n) });   /* 🔥 B14/B15/B34/B35/R50 */
/* 🤝 FUN-E: Co-Op contracts live in W.coops (saved with the world) */
const coopStore = {
  get: (k) => (W.coops || (W.coops = {}))[k], has: (k) => !!(W.coops && W.coops[k]), set: (k, v) => { (W.coops || (W.coops = {}))[k] = v; },
  delete: (k) => { if (W.coops) delete W.coops[k]; }, values: () => Object.values(W.coops || {}), get size() { return Object.keys(W.coops || {}).length; },
};
const empire = makeEmpire({ send, err, toast, fmt: (v) => G.fmt(v), rankCost: (p) => (p.mine ? mineNext(p) : 0) /* FUN-I: Shards grow with your mine rank */, rewardCash: (p, f, n) => rewardCash(p, f, n), contracts: coopStore, onCoopCreate: coopAnnounce });   /* 🧪 B11/B16/B29/B32 · 🤝 FUN-E: contracts saved in W.coops */
/* ⛏️ The dig-deeper Mine (mine-server.js, default ON; MINE_V2=0 = the old prison mine). Everything it earns goes through the same doors as the old one. */
const mineEvMult = (p) => (event && event.type === 'goldvein' ? 2 : 1) * (event && event.type === 'shards' ? 1.5 : 1) * bm(p, 'shards') * (1 + linkRd(p).mineShardBonus);
const mineV2 = makeMineV2({ send, err, toast, bump, bumpMax, fmt: G.fmt, giveKey, keyOk: (s) => mineKeyOk(s), sfx: (s, n) => sfxTo(s, n), announce: (t) => sysChat(t, 'rare'),
  onBlock: (s, B, y, st) => { const p = s.p; p.mine.mined = (p.mine.mined || 0) + 1; bump(p, 'blocksMined'); gainXP(p, 1 + st * 0.6, s); pledgePoints(p, MODE_PTS.block * (1 + ((p.mineV2 && p.mineV2.prestige) || 0) * 0.05), 'mine'); },
  onDig: (s) => weekly.add(s.p, 1, 1, Date.now()), addXp: (s, x) => mineSkillXP(s, x * bm(s.p, 'mxp') * (1 + 0.05 * G.prisonLv(s.p, 'scholar'))),
  luckyChance: (p) => (event && event.type === 'lucky' ? 0.04 : 0) + (bm(p, 'lucky') > 1 ? 0.025 : 0),
  shardMult: mineEvMult, sellMult: (p) => mineEvMult(p) * (1 + 0.01 * (G.skillLevel(p.mine.xp || 0) - 1)), surgeLong: () => (event && event.type === 'frenzy' ? 1.5 : 1),
  /* conversion: unsold ore is paid out at the old price; perk tokens come back as 🔶 Core Tokens (Tower Link moves over as a talent) + 1 per 10 enchant levels */
  oldPackValue: (p) => Object.entries(p.mine.bp || {}).reduce((a, [id, n]) => a + (G.BLOCKS[id] ? G.BLOCKS[id].value * n * G.mineSellMult(p.mine.rank, p.mine.prestige, G.skillLevel(p.mine.xp)) * (1 + 0.25 * ((p.mine.ench && p.mine.ench.greed) || 0)) * G.pmShards(p) : 0), 0),
  spentTokens: (p) => { let n = 0; for (const d of G.PRISON_SHOP) if (d.id !== 'link') for (let i = 0; i < G.prisonLv(p, d.id); i++) n += d.cost(i); for (const v of Object.values(p.mine.ench || {})) n += (v || 0) / 10; return n; } });
G.setMineV2(mineV2.enabled);
const skyline = makeSkyline({ send, err, toast });   /* 🔷 B10 Skyline Relics */
const fever = makeFever({ send, err, toast, grantOrbCash: (s) => { const p = s.p; const c = Math.max(150, Math.round(prodRate(p) * 15)); gain(p, c, s, 'orb'); return c; } });   /* 🔥 Hyper-Fever */
const lucky = makeLucky({ send, err, toast, giveKey, getIncome: (p) => prodRate(p) });   /* 🎰 Lucky Spin Wheel */
const mastery = makeMastery({ send, err, toast });   /* 🏆 Account Mastery */
const worldEvents = makeWorldEvents({ send, err, toast, getIncomeRate: (p) => prodRate(p), capCash: (p, v) => (padPlayer(p) ? Math.min(v, padFixedCap(p)) : v), sessions, sysChat: (t) => sysChat(t) });   /* ☄️ Live World Events */
const guildWars = makeGuildWars({ send, err, toast, getWorld: () => W });   /* 🛡️ Guild Wars */
const pads = makePads({ G, send, err, toast, meState: (...a) => meState(...a), leavePkr: (s) => pkr.leave(s), getRobotMult: (p, themeId) => linkTowerMult(p) /* FUN-B (replaces FUN-D softCap(sideMult)): side modes boost the pad tower ONCE, capped +50% (G.padSideMult), x R&D Global Value Lab */ * robots.multFor(p, themeId) * liveOps.activeMult(p, themeId) * empire.polishMult(p) * skyline.incomeMult(p) * padSteadyMult(p) * (process.env.LIVEOPS_HOT === '0' ? 1 : padBoostMult(p) * fever.multFor(p) * mastery.multFor(p) * worldEvents.activeMods().incomeMult * guildWars.memberPerks(p).incomeMult), getCostMult: (p) => robots.abilityMults(p).costMult, getRefocusMult: (p) => linkRd(p).refocusCostMult, onFloorsChanged: (s) => { pushPlayerChunks(s.p); send(s, meState(s)); }, gotoRealFloor: (s, f) => { const F = G.footOf(s.p.home); s.f = f; send(s, { t: 'tp', x: F.spawn.x, y: F.spawn.y, f }); send(s, meState(s)); } });   /* 🏭 PADS_PROTO=1 */
const padsLaunch = makePadsLaunch({ send, err, toast, meState: (...a) => meState(...a), backupDir: path.join(path.dirname(SAVE_FILE), 'backups'), getOldIncome: (p) => lineRate(p), getRobotMult: (p, themeId) => robots.multFor(p, themeId), onReset: (s) => { const sim = sims.get(s.p.id); if (sim) sim.rebuild(); pushPlayerChunks(s.p); } });   /* 🚀 PADS_PROTO=1 */
const raid = makeRaid({ setPos: (s, x, y) => setPos(s, x, y), G, send, toast, err, meState, sfxTo, bump, sessions, db, gain: (p, a, s) => gain(p, a, s, 'raid'), prodRate, padPlayer: (p) => padPlayer(p), fixedCap: (p) => padFixedCap(p), tp: (s, x, y) => tpTo(s, x, y, 0) /* FUN-I */, soloSite: (p) => { /* the nearest empty plot */ const [hx, hy] = p.home; for (let r = 1; r <= 10; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r && claimable(hx + dx, hy + dy)) return { x: (hx + dx) * G.CHUNK + 16, y: (hy + dy) * G.CHUNK + 16 }; return null; }, giveKey, sysChat: (t) => sysChat(t), ownerOfTile,
  goHome: (s) => { const { x, y } = homeSpawn(s.p); tpTo(s, x, y, 0); }, defendHome: (s) => { const { x, y } = homeSpawn(s.p); tpTo(s, x, y, 0); }, nearby: (s) => (s.chunk ? nearbySessions(s).filter((o) => !o.inMine) : [s]) });
const prison = makePrison({ G, send, toast, err, meState, sfxTo, bump, sessions, world: W, sysChat: (t, k) => sysChat(t, k), geo: () => ({ MW: MW_, MD: MD_, MI, exposed, H: G.MINE.H }) });
class BaseSim {
  constructor(p) { this.p = p; this.frac = {}; this.rebuild(); }
  rebuild() {
    const p = this.p, F = G.footOf(p.home), byLine = new Map();   // (p.asc is used for each line's ore)
    for (const m of p.machines) {
      const sl = G.slotAt(F, m.x, m.y); if (!sl) continue;
      const key = (m.f || 0) * 100 + sl.slot; let L = byLine.get(key);
      if (!L) byLine.set(key, (L = { f: m.f || 0, slot: sl.slot, d: null, ups: [], e: null, belt: 99 }));
      if (m.k === 'dropper') L.d = m; else if (m.k === 'upgrader') L.ups.push(m); else if (m.k === 'export') L.e = m; else if (m.k === 'belt') L.belt = Math.min(L.belt, G.levelOf(m));
    }
    // everything about a line that only changes when its machines change, worked out once here
    this.lines = [...byLine.values()].filter((L) => L.d && L.e).map((L) => {
      const bt = G.BELT_TIERS[Math.min(L.belt === 99 ? 0 : L.belt, G.BELT_TIERS.length - 1)];
      let upg = 1; for (let i = 0; i < L.ups.length && i < G.UPGRADER_MAX_PASSES; i++) upg *= G.upgraderMult(G.levelOf(L.ups[i]));
      const t = G.oreOfFloor(G.absF(p.asc, L.f));
      const spec = G.lineSpec(L.d), baseMult = G.lineValueMult(L.slot, L.f) * upg;
      return { t, f: L.f, slot: L.slot, af: G.absF(p.asc, L.f), dropper: L.d, baseMult, rate: spec.rate, gild: spec.gild, cap: bt.speed * 3, mult: baseMult * spec.value, exp: G.exportBonus(G.levelOf(L.e)), ups: L.ups.length, wp: G.workPoints(t), base: G.ITEMS[t].price };
    });
  }
  step(dt) {
    const p = this.p, eff = effects(), od = bm(p, 'prod'), s = sessions.get(p.id), online = !!s;
    const factor = online ? 1 : G.offlineRate(p), share = p.workShare || 0;
    let cash = 0, bonus = 0, pts = 0, xp = 0, boostedOres = 0; const exp = {};
    const prices = {}, drill = (1 + eff.drill) * od * (1 + 0.05 * G.shopLv(p, 'drill')), gildK = (1 + eff.gild) * (1 + 0.1 * G.shopLv(p, 'gild'));
    for (const L of this.lines) {
      const rate = Math.min(L.rate * drill, L.cap);   // a conveyor tier carries 3 x speed ore/s
      const t = L.t, gild = vipGild(p, L.f, Math.min(1, L.gild * gildK)), v = L.mult * (1 + gild * (G.GILD_MULT - 1)), extra = (v - 1) + L.exp;
      const price = prices[t] ?? (prices[t] = sellPrice(t, p));
      L.ips = price * rate * (1 + extra) * (1 - share);   // this line's cash per second right now (for Stats / Lines)
      cash += price * rate * (1 + extra); bonus += price * rate * extra; exp[t] = (exp[t] || 0) + rate / od;
      pts += L.wp * G.WORK_POINT_RATE * share * (1 + extra) * rate; xp += L.base * 0.05 * v * rate;
      boostedOres += rate * (L.ups ? 1 : gild);
      this.frac[t] = (this.frac[t] || 0) + rate * dt * factor;
      if (gild > 0) codexGild(this, p, t, rate * gild * dt * factor);   /* 📖 F2 */
    }
    // rates (per second, without Overdrive) for the offline catch-up after a server restart and for "N seconds of production" rewards
    p.rates.exp = exp; p.rates.bonus = bonus / od;
    const now = Date.now();
    if (dt <= 0) { p.rateSince = p.lastSim = now; return; }
    const earn = padPlayer(p) ? 0 : cash * dt * (1 - share) * factor * bm(p, 'cash');   /* pad towers earn from pads; the hidden old lines only feed ore counts and the Great Works */
    if (earn > 0) { if (online) gain(p, earn, s, 'tower'); else { telAdd('cash+offline', earn); p.lifetime += earn; p.vault = (p.vault || 0) + earn; p.awayEarned = (p.awayEarned || 0) + earn; } }
    if (pts > 0) pledgePoints(p, pts * dt * factor * bm(p, 'works'));
    if (online && xp > 0) { const cap = G.xpForLevel(p.level) / 300; gainXP(p, ((xp * cap) / (xp + cap)) * dt, s); }   /* soft cap: ore value grows x1.3 per floor, levels don't; production alone is at most ~1 level per 5 min */
    const job = p.freight, before = job && (p.stats.produced[job.ore] || 0);
    const soldBefore = p.stats.sold;
    for (const [t, n] of Object.entries(this.frac)) if (n >= 1) { const w = Math.floor(n); this.frac[t] -= w; const b0 = p.stats.produced[t] || 0; p.stats.produced[t] = b0 + w; codexShip(p, t, b0, w); p.stats.sold += w; }
    if (online && p.stats.sold > soldBefore) weekly.add(p,0,p.stats.sold-soldBefore,now);
    if (online && job && !job.result) {
      const result = G.freightTick(job, now, (p.stats.produced[job.ore] || 0) - before, p.asc || 0);
      if (result === 'paid') {
        weekly.add(p,3,job.rush ? 2 : 1,now);
        gain(p, job.pay, s, 'freight');
        toast(s, '🚂 Mountain Express delivered! +$' + G.fmt(job.pay), 'good');
      } else if (result) toast(s, '🚂 Train departed short of cargo. You kept all sales.');
    }
    p.stats.boosted = (p.stats.boosted || 0) + boostedOres * dt * factor;
    p.rateSince = p.lastSim = now;
  }
}
// Apply production that happened while this base was not simulated (offline: 15% base, +15% per Night Shift level)
function settleOffline(p, now = Date.now()) {
  const since = p.lastSim || p.rateSince;
  if (!since) { p.rateSince = p.lastSim = now; return 0; }
  const secs = Math.min(now - since, 24 * 3600 * 1000) / 1000; p.rateSince = p.lastSim = now;
  if (secs < 1) return 0;
  const online = sessions.has(p.id), factor = online ? 1 : G.offlineRate(p), before = p.cash, share = p.workShare || 0;
  const pad = padPlayer(p); if (!pad && p.rates.bonus > 0) gain(p, p.rates.bonus * secs * factor * (1 - share), null, 'catchup');
  for (const [k, r] of Object.entries(p.rates.exp)) {
    if (!G.ITEMS[k] || !(r > 0)) continue;
    const raw = r * secs * factor, n = Math.floor(raw);
    if (!pad) gain(p, sellPrice(k, p) * raw * (1 - share), null, 'catchup');
    if (share > 0) pledgePoints(p, G.workPoints(k) * G.WORK_POINT_RATE * share * raw);
    if (n > 0) { const b0 = p.stats.produced[k] || 0; p.stats.produced[k] = b0 + n; codexShip(p, k, b0, n); p.stats.sold += n; }
  }
  const made = p.cash - before;
  if (!online && made > 0) { p.cash -= made; p.vault = (p.vault || 0) + made; p.awayEarned = (p.awayEarned || 0) + made; }   // waits in your Tower Core until you collect it (awayEarned: the login report, T4)
  return made;
}
// O(1) lazy offline catch-up: called on login, tower visit, or explicit refresh instead of simulating offline accounts every 333 ms
function catchUpPlayer(p, now = Date.now()) {
  if (!p || sessions.has(p.id)) return 0;
  return settleOffline(p, now);
}
// Production per second (learned rates, so rewards don't feed on themselves). Cash rewards are "N seconds of your
// production" with the listed amount as a floor, so a quest or crate is worth the same at floor 2 and floor 50.
function lineRate(p) { let v = p.rates.bonus || 0; for (const [k, r] of Object.entries(p.rates.exp || {})) if (G.ITEMS[k]) v += r * sellPrice(k, p); return v; }
// ...and never less than a slice of your next floor's price (secs/2400: a 60 s reward = 2.5% of it), so rewards still matter
// right after an Ascension, when production starts again from scratch.
const nextFloorPrice = (p) => (p.home && (p.floors || 1) < G.maxFloorsFor(p.asc) ? G.floorPrice(p, p.floors || 1) : 0);
// 🏭 Pad towers: production is the pad income without the short bursts (Fever, world events). Fixed amounts are capped early on
// so a crate can't buy a whole floor. LEGACY_LINES=1 (tests only) keeps the old conveyor-line economy.
require('./shared/pads.js').onSettle = (g) => telAdd('cash+pads', g);
const padPlayer = (p) => pads.enabled && process.env.LEGACY_LINES !== '1' && !!p.padProto && !!p.padLaunchChoice;
const padRates = new WeakMap();
const padBurst = (p) => (process.env.LIVEOPS_HOT === '0' || (p.padProto.challenge && p.padProto.challenge.active === 'no_boosts') ? 1 : Math.max(1, padBoostMult(p) * fever.multFor(p) * worldEvents.activeMods().incomeMult));
// ⭐ Perks and the Great Works raise pad income for good; boosts, tips and the Boom / Overclock events for a while
const padWorks = () => { const w = G.worksEffects(workStages()); return (1 + w.sell) * (1 + w.drill) * (1 + 0.2 * w.gild); };
const padSteadyMult = (p) => G.padPerkMult(p) * padWorks();
const padBoostMult = (p) => bm(p, 'prod') * bm(p, 'cash') * ((p.tipBoostUntil || 0) > socialNow() ? G.SOCIAL.tipBoostMult : 1) * (event && event.type === 'boom' ? 1.5 : event && event.type === 'overclock' ? 1.5 : 1);
function padRate(p) {
  const c = padRates.get(p), now = Date.now(); if (c && now - c[0] < 1000) return c[1];
  const v = pads.incomeOf(p) / padBurst(p); padRates.set(p, [now, v]); return v;
}
const padFixedCap = (p) => 50 + padRate(p) * 60;
function prodRate(p) { return padPlayer(p) ? padRate(p) : lineRate(p); }
const rewardCash = (p, fixed, secs) => Math.round(padPlayer(p) ? Math.max(Math.min(fixed, padFixedCap(p)), padRate(p) * secs) : Math.max(fixed, prodRate(p) * secs, nextFloorPrice(p) * secs / 2400));
function gain(p, amt, s, src) { telAdd('cash+' + (src || TEL.ctx || 'other'), amt); p.cash += amt; p.lifetime += amt; if (s && s.earn) s.earn[Math.floor(Date.now() / 1000) % 30] += amt; }
const incomeRate = (s) => (s && s.earn ? s.earn.reduce((a, b) => a + b, 0) / 30 : 0);

// ===================== Economy =====================
// World buffs: Great Work stages (+ whatever the old World Project had finished) + the Overclock event
let stageCache = null;
/* 🏗️ every floor any player has ever built (cached; buildFloor adds to it) */
let floorsTotalCache = null;
const serverFloors = () => floorsTotalCache ?? (floorsTotalCache = Object.values(db.players).reduce((a, p) => a + G.floorsBuiltOf(p), 0));
const workFl = (id) => serverFloors() * (W.workFocus === id ? G.WORK_VOTE.focus : 1);   /* T17: the voted focus counts floors x1.25 */
const workStages = () => stageCache || (stageCache = Object.fromEntries(G.WORK_IDS.map((id) => [id, Math.max(W.workKeep[id] || 0, G.workFloorStage(id, workFl(id)))])));
/* T17 Great Works vote: opens when a stage finishes (at most one an hour), lasts WORK_VOTE.ms; the winner becomes W.workFocus.
   Switching focus first locks the old focus's stage into W.workKeep, so no buff ever goes away. */
function workVoteOpen(now = Date.now()) {
  if (W.workVote || now - (W.workVoteEnd || 0) < G.WORK_VOTE.gap) return;
  W.workVote = { ends: now + G.WORK_VOTE.ms, votes: {} }; worksDirty = true;
  sysChat(`🗳️ GREAT WORKS VOTE: which Work should the server focus on next? Open the Great Works (L) and vote within ${G.WORK_VOTE.ms / 60000} min. The winner counts every floor x${G.WORK_VOTE.focus}.`, 'event');
}
function workVoteTick(now) {
  const V = W.workVote; if (!V || now < V.ends) return;
  W.workVote = null; W.workVoteEnd = now; worksDirty = true;
  const n = {}; for (const w of Object.values(V.votes)) if (G.WORK_IDS.includes(w)) n[w] = (n[w] || 0) + 1;
  const best = Math.max(0, ...Object.values(n)); if (!best) { sysChat('🗳️ Nobody voted: the Great Works keep their focus.', 'event'); return; }
  const tied = G.WORK_IDS.filter((id) => n[id] === best), win = tied.includes(W.workFocus) ? W.workFocus : tied[Math.floor(Math.random() * tied.length)], def = G.WORKS.find((w) => w.id === win);
  const before = workStages(); if (W.workFocus) W.workKeep[W.workFocus] = Math.max(W.workKeep[W.workFocus] || 0, before[W.workFocus]);
  W.workFocus = win; stageCache = null; const after = workStages();
  sysChat(`🗳️ The server voted (${Object.values(n).reduce((a, b) => a + b, 0)} votes): focus on ${def.icon} ${def.name}! Every floor now counts x${G.WORK_VOTE.focus} for it.`, 'event');
  for (const d of G.WORKS) if (after[d.id] > before[d.id]) workMilestone(d, before[d.id] + 1, after[d.id]);
}
/* after floors were built: announce every Work stage the new server total finished */
function floorsBuiltWorld(n) {
  if (!(n > 0)) return; const before = workStages(); floorsTotalCache = serverFloors() + n; stageCache = null; const after = workStages(); worksDirty = true;
  for (const def of G.WORKS) if (after[def.id] > before[def.id]) workMilestone(def, before[def.id] + 1, after[def.id]);
}
function effects() {
  const e = G.worksEffects(workStages());
  if (event && event.type === 'overclock') { e.drill += 0.5; e.craft += 0.5; }
  if (event && event.type === 'golden') e.gild = (1 + e.gild) * 3 - 1;   // gilded chance x3
  return e;
}
// Fixed ore value x your multipliers x world buffs (Sky Spire) x Gold Rush event
// 📊 T12: the multiplier categories live in shared/game.js (valueCats / valueMult); the server adds the world buffs
const worldBuffs = () => ({ sell: effects().sell, boom: event && event.type === 'boom' ? 1.5 : 1 });
function sellPrice(item, p) { return G.oreValue(item, p, worldBuffs()) * (p && (p.tipBoostUntil || 0) > socialNow() ? G.SOCIAL.tipBoostMult : 1); }   /* 📖 the Codex family bonus is in the Collection category; 💡 T18 tip boost */

// ===================== Payloads =====================
// Floor Medals: re-check this run's floors (after any machine change). A floor keeps the best medal it ever reached.
// Every tier crossed pays: Gold/Platinum a common key, Diamond a rare key. The tower chunk is re-sent so the wall gems update.
function refreshMedals(p, s, silent) {
  if (!p.home || !p.machines) return; const F = G.footOf(p.home), b = G.absF(p.asc, 0), med = p.medals || (p.medals = {}), byF = new Map(), up = [];
  for (const m of p.machines) { const f = m.f || 0; if (!byF.has(f)) byF.set(f, []); byF.get(f).push(m); }
  for (let f = 0; f < (p.floors || 1); f++) { const t = G.medalOfProgress(G.floorProgress(byF.get(f) || [], F, f)), was = med[b + f] | 0; if (t > was) { med[b + f] = t; up.push([f, was, t]); } }
  p.medalN = G.medalCount(med); if (!up.length || silent) return;
  for (const [f, was, t] of up) {
    for (let k = was + 1; k <= t; k++) { const key = k >= 5 ? 'rare' : k >= 4 ? 'common' : null; if (key) giveKey(p, key); }
    const M = G.MEDALS[t - 1];
    if (s) { toast(s, `${M.icon} Floor ${f + 1} earned ${t - was > 1 ? 'up to ' : 'a '}${M.name} medal! +${G.MEDAL_BONUS * 100}% ore value forever per medal (${p.medalN} medals)`, 'good'); sfxTo(s, 'medal'); }
    if (t >= 5) { sysChat(`💎 ${p.name} finished floor ${f + 1} completely: a Diamond medal!`, 'rare'); if (s) send(s, { t: 'moment', k: 'diamond', text: `💎 DIAMOND MEDAL`, sub: `Floor ${f + 1} is complete` }); broadcast({ t: 'ascBeam', x: (F.x0 + F.x1) / 2, y: (F.y0 + F.y1) / 2, id: p.id, k: 0.45 }); }   /* T22 ceremony */
  }
  if (p.home) pushChunk(G.ck(p.home[0], p.home[1]));
}
// this run's floors: medal tier per floor (for the Medals panel) and as a digit string (for the tower walls)
function runMedals(p) { const out = [], b = G.absF(p.asc, 0); for (let f = 0; f < (p.floors || 1); f++) out.push((p.medals && p.medals[b + f]) | 0); return out; }
function medalStr(p) { return runMedals(p).map((t) => Math.min(5, t)).join(''); }
function meState(s) {
  const p = s.p, now = Date.now(), M = p.mine, pad = padPlayer(p);
  if (pad && now - (s.padPaidAt || 0) >= 950) { s.padPaidAt = now; pads.settle(p); }   /* one wallet: keep the HUD's cash current in every mode */
  return {
    t: 'me', name: p.name, isGuest: !!p.isGuest, isMod: safety.isMod(p), mustRename: p.mustRename || null, tut: p.tut, keeper: { slots: keeperMaxSlots(p), saved: (p.keeper && p.keeper.saved) || [] },
    cash: p.cash, income: pad ? padRate(p) * padBurst(p) : incomeRate(s), prod: prodRate(p), pad, prodOre: Object.entries(p.rates.exp || {}).reduce((a, [k, r]) => a + r * G.workPoints(k), 0), net: netWorth(p), stars: p.stars, shop: p.shop, workToday: p.workDay && p.workDay.d === today() ? Math.floor(p.workDay.pts) : 0, vault: Math.floor(p.vault || 0), coreIn: Math.max(0, (p.coreReady || 0) - now), pledge: p.pledge || pledgeDefault(),
    contrib: Math.round(p.contrib || 0), workVote: (W.workVote && W.workVote.votes[p.id]) || null, contribRank: p.contribRank ?? -1, workShare: p.workShare ?? G.WORK_SHARE_DEFAULT, myWorks: Object.fromEntries(G.WORK_IDS.map((id) => [id, Math.round(W.workBy[id][p.id] || 0)])),
    freight: freightView(p, now), social: socialMe(p, socialNow()),
    claims: p.claims, home: p.home, quest: p.quest, medals: runMedals(p), medalN: p.medalN || 0, towerStar: towerStarSummary(p),
    stunLeft: Math.max(0, s.stunUntil - now), raid: raid.meOf(s), exp: empire.meOf(p) /* 🧭 FUN-I */,
    counts: Object.fromEntries(G.MACHINE_ORDER.map((k) => [k, G.countOf(p.machines, k)])),
    topLines: G.topFloorLines(p),
    rates: p.rates.exp, inMine: !!s.inMine && !s.inBsm, inBsm: !!s.inBsm, bsm: bsmView(s), bsmAug: bsmAug.ensure(p), inPkr: !!s.inPkr, pkr: pkr.view(s), inPads: !!s.inPads, padsProto: pads.enabled, disc: p.disc || {}, padLaunchPrompt: padsLaunch.needsPrompt(p) ? { erased: padsLaunch.RESET_ERASED_LIST, kept: padsLaunch.RESET_KEPT_LIST } : null, purrPl: (p.purr && p.purr.pl) || 0, floors: p.floors, f: s.f, pickPlot: !p.plotPicked, asc: p.asc || 0, run: p.run, rs: p.rs, vip: p.vip ? { q: p.vip.q, gf: p.vip.gf, ge: p.vip.ge } : null,
    level: p.level, xp: p.xp, xpNext: G.xpForLevel(p.level), pick: p.pick, keys: p.keys, cos: p.cos, tcos: p.tcos, ach: p.ach, daily: p.daily,
    dust: p.dust || 0, pity: p.pity || {},
    boostInv: p.boostInv,
    boosts: Object.fromEntries(Object.entries(p.boosts).map(([k, v]) => [k, Math.max(0, v - now)]).filter(([, v]) => v > 0)),
    guild: p.guild && W.guilds[p.guild] ? { id: p.guild, name: W.guilds[p.guild].name, tag: W.guilds[p.guild].tag, leader: W.guilds[p.guild].leader === p.id } : null,
    stats: { crates: p.stats.crates, bossDmg: p.stats.bossDmg, bossKills: p.stats.bossKills, lucky: p.stats.lucky || 0, sold: p.stats.sold || 0, boosted: Math.floor(p.stats.boosted || 0), produced: G.sumProduced(p), playtime: p.playtime || 0, created: p.created || 0, c: p.stats.c || {} },
    achStat: Object.fromEntries(G.ACH_TRACKS.map((t) => [t.id, t.stat(p)])),
    qstat: Object.fromEntries(G.DAILY_POOL.map((d) => [d.id, d.stat(p)])),
    mine: { rank: M.rank, prestige: M.prestige, rq: Math.floor(M.rq || 0), size: M.size || 0, shards: Math.floor(M.shards || 0), ench: M.ench, ptok: M.ptok || 0, pshop: M.pshop || {}, ...mineV2.meView(p), ctr: M.ctr, rush: s.rushUntil && s.rushUntil > Date.now() ? s.rushUntil - Date.now() : 0, bp: M.bp, bpLvl: M.bpLvl, mined: M.mined, xp: Math.floor(M.xp || 0), ...prison.view(s) }, polls: prison.pollsView(p), runeRule: W.runeRule,
  };
}
function worksState() {
  const st = workStages();
  return { t: 'works', effects: G.worksEffects(st), works: G.WORKS.map((w) => {
    const d = W.works[w.id], by = W.workBy[w.id];
    const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, v]) => ({ n: db.players[id] ? db.players[id].name : '???', v: Math.round(v) }));
    return { id: w.id, pts: Math.round(d.pts), stage: st[w.id], builders: Object.keys(by).length, top, fl: Math.floor(workFl(w.id)) };
  }), floors: serverFloors(), focus: W.workFocus || null,
    vote: W.workVote ? { ends: W.workVote.ends, n: Object.values(W.workVote.votes).reduce((a, w) => ((a[w] = (a[w] || 0) + 1), a), {}) } : null,
    floorTop: Object.values(db.players).filter((p) => G.floorsBuiltOf(p) > 0).sort((a, b) => G.floorsBuiltOf(b) - G.floorsBuiltOf(a)).slice(0, 5).map((p) => ({ n: p.name, v: G.floorsBuiltOf(p) })) };
}
let worksDirty = false;
// The share of profit a player gives to the Works (their slider) becomes points for the Great Work they pledged to.
// Points are gathered here and applied once a second.
const pendingPts = new Map();
const pledgeDefault = () => G.WORK_IDS.reduce((a, id) => (W.works[id].pts < W.works[a].pts ? id : a), G.WORK_IDS[0]);
function pledgePoints(p, pts, src = 'tower') { if (!(pts > 0)) return; if (event && event.type === 'rally') pts *= 2; pendingPts.set(p.id, (pendingPts.get(p.id) || 0) + pts); const w = p.workSrc || (p.workSrc = {}); w[src] = (w[src] || 0) + pts; }
// every mode builds the Great Works a little (free points, on top of the tower's profit share): blocks, kills
const MODE_PTS = { block: 30, kill: 15 };
function flushPledges() {
  for (const [id, pts] of pendingPts) { const p = db.players[id]; if (!p) continue; p.pledge ||= pledgeDefault(); contributeWork(p, p.pledge, pts, sessions.get(id)); }   // no choice yet: the Work that needs it most, then it sticks
  pendingPts.clear();
}
function contributeWork(p, wid, pts, s) {
  const w = W.works[wid]; if (!w || !(pts > 0)) return;
  // daily soft cap: the first WORK_DAILY_FULL points a day count fully, the rest at 20%
  const d = today(); if (!p.workDay || p.workDay.d !== d) p.workDay = { d, pts: 0 };
  const full = Math.max(0, Math.min(pts, G.WORK_DAILY_FULL - p.workDay.pts)); pts = full + (pts - full) * G.WORK_OVER_CAP; p.workDay.pts += full;
  w.pts += pts; W.workBy[wid][p.id] = (W.workBy[wid][p.id] || 0) + pts; p.contrib = (p.contrib || 0) + pts; p.stats.project += pts;
  worksDirty = true;
  const r = G.contribRank(p.contrib);
  if (r > (p.contribRank ?? -1)) {
    p.contribRank = r; const R = G.CONTRIB_RANKS[r]; giveKey(p, R.key);
    if (s) toast(s, `🏛️ New builder rank: ${R.name}! +1 ${G.CRATES[R.key].name} key`, 'good');
    if (r >= 2) sysChat(`🏛️ ${p.name} is now ${/^[AEIOU]/.test(R.name) ? 'an' : 'a'} ${R.name} of the Capital!`, 'rare');
  }
}
// Stages from..to are done: the whole server gets the buff, and everyone who ever helped this Work gets a key per stage
// (rare every 5th, legendary every 10th). A big gift can cross several stages at once: one announcement, not ten.
function workMilestone(def, from, to) {
  const keys = { common: 0, rare: 0, legendary: 0 };
  for (let st = from; st <= to; st++) keys[st % 10 === 0 ? 'legendary' : st % 5 === 0 ? 'rare' : 'common']++;
  const keyText = Object.entries(keys).filter(([, n]) => n).map(([k, n]) => `${n} ${G.CRATES[k].name} key${n > 1 ? 's' : ''}`).join(' + ');
  let n = 0;
  const helpers = new Set([...Object.entries(W.workBy[def.id]).filter(([, v]) => v > 0).map(([id]) => id), ...Object.values(db.players).filter((q) => G.floorsBuiltOf(q) > 0).map((q) => q.id)]);
  for (const id of helpers) {
    const p = db.players[id]; if (!p) continue; for (const [k, c] of Object.entries(keys)) if (c) giveKey(p, k, c); giveKey(p, 'builder', to - from + 1); n++;
    const s = sessions.get(id); if (s) { toast(s, `${def.icon} ${def.name} reached stage ${to}! You helped build it: +${keyText}`, 'good'); send(s, meState(s)); }   /* the stinger now comes with the T22 ceremony ('workStage') */
  }
  workVoteOpen();
  sysChat(`${def.icon} GREAT WORK: ${def.name} reached stage ${to}/${G.WORK_STAGES}${to > from ? ` (${to - from + 1} stages at once!)` : ''}! Everyone now gets ${def.buffText(to)}. ${n} builder${n === 1 ? '' : 's'} got ${keyText}.`, 'event');
  broadcast({ t: 'workStage', id: def.id, stage: to });
}
function eventState() {
  if (!event) return null;
  const e = EVENTS[event.type], desc = event.type === 'shortage' ? `${G.ITEMS[event.item].name} prices x3. Sell them now!` : e.desc;
  return { type: event.type, name: e.name, icon: e.icon, desc, left: Math.max(0, event.end - Date.now()) };
}
/* 🏆 Incremental leaderboard candidate pool: offline accounts don't change while unsimulated, so we only scan all
   db.players every 30 s to collect top-150/300 offline candidates, then merge with online players on each rebuild. */
let lbPool = null, lbPoolAt = 0, lbPoolN = 0;
const LB_FULL_SCAN_MS = 30000, LB_REBUILD_MS = 5000;
function lbCandidates(now) {
  const keys = Object.keys(db.players), total = keys.length;
  if (total <= 350) return { list: Object.values(db.players), total };
  if (!lbPool || now - lbPoolAt >= LB_FULL_SCAN_MS || Math.abs(total - lbPoolN) >= 25) {
    const all = Object.values(db.players), keep = new Set();
    const take = (arr, n) => { for (let i = 0; i < arr.length && i < n; i++) keep.add(arr[i].id); };
    const kills = (p) => Object.values((p.bsm && p.bsm.kills) || {}).reduce((a, n) => a + n, 0);
    const climbsOf = (p) => (p.stats && p.stats.c && p.stats.c.skyClimbs) || 0, dToday = today(), bestToday = (p) => (p.pkBestD === dToday && p.pkBest) || 0;
    take(all.slice().sort((a, b) => netWorth(b) - netWorth(a)), 300);
    take(all.slice().sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0)), 300);
    take(all.slice().sort((a, b) => (b.level || 1) - (a.level || 1)), 300);
    take(all.filter((p) => p.mine.mined > 0).sort((a, b) => G.mineMastery(b.mine) - G.mineMastery(a.mine) || b.mine.mined - a.mine.mined), 120);
    take(all.filter((p) => p.contrib > 0).sort((a, b) => b.contrib - a.contrib), 120);
    take(all.filter((p) => p.bsm && p.bsm.best > 0).sort((a, b) => b.bsm.best - a.bsm.best || kills(b) - kills(a)), 120);
    take(all.filter((p) => climbsOf(p) > 0).sort((a, b) => climbsOf(b) - climbsOf(a) || (bestToday(a) || 9e9) - (bestToday(b) || 9e9)), 120);
    take(all.filter((p) => p.pkr && (p.pkr.stars > 0 || p.pkr.end > 0)).sort((a, b) => b.pkr.stars - a.pkr.stars || b.pkr.med - a.pkr.med || b.pkr.end - a.pkr.end), 120);
    take(all.filter((p) => p.playtime > 0).sort((a, b) => b.playtime - a.playtime), 120);
    lbPool = keep; lbPoolAt = now; lbPoolN = total;
  }
  const seen = new Set(), list = [];
  for (const s of sessions.values()) { seen.add(s.p.id); list.push(s.p); }
  for (const id of lbPool) { if (seen.has(id)) continue; const p = db.players[id]; if (p) list.push(p); }
  return { list, total };
}
function leaderboard() {
  const { list: all, total } = lbCandidates(Date.now()), row = (p) => ({ n: p.name, c: p.color, lv: p.level || 1, on: sessions.has(p.id), tg: p.guild && W.guilds[p.guild] ? W.guilds[p.guild].tag : null });
  const miners = all.filter((p) => p.mine.mined > 0).sort((a, b) => G.mineMastery(b.mine) - G.mineMastery(a.mine) || b.mine.mined - a.mine.mined).slice(0, 100)
    .map((p) => ({ ...row(p), v: G.mineMastery(p.mine), x: G.masteryMult(p.mine), ml: G.skillLevel(p.mine.xp), r: G.mineTag(p.mine, p.mineV2), m: p.mine.mined }));
  const builders = all.filter((p) => p.contrib > 0).sort((a, b) => b.contrib - a.contrib).slice(0, 100).map((p) => ({ ...row(p), v: Math.round(p.contrib), ws: Object.fromEntries(Object.entries(p.workSrc || {}).map(([k, v]) => [k, Math.round(v)])), r: p.contribRank >= 0 ? G.CONTRIB_RANKS[p.contribRank].name : '' }));
  const kills = (p) => Object.values((p.bsm && p.bsm.kills) || {}).reduce((a, n) => a + n, 0);
  const delvers = all.filter((p) => p.bsm && p.bsm.best > 0).sort((a, b) => b.bsm.best - a.bsm.best || kills(b) - kills(a)).slice(0, 100)
    .map((p) => ({ ...row(p), v: p.bsm.best, k: kills(p), cl: G.combatLevel(p.bsm.xp || 0), x: G.bsmTowerMult(p) }));
  /* 🧗 climbers: Sky Climbs beaten (one per day's course), then today's best time */
  const climbsOf = (p) => (p.stats && p.stats.c && p.stats.c.skyClimbs) || 0, dToday = today(), bestToday = (p) => (p.pkBestD === dToday && p.pkBest) || 0;
  const climbers = all.filter((p) => climbsOf(p) > 0).sort((a, b) => climbsOf(b) - climbsOf(a) || (bestToday(a) || 9e9) - (bestToday(b) || 9e9)).slice(0, 100)
    .map((p) => ({ ...row(p), v: climbsOf(p), b: bestToday(p), td: p.pkDay === dToday }));
  /* 🏃 runners: Parkour stars, then trial medals, then the Endless Spire */
  const runners = all.filter((p) => p.pkr && (p.pkr.stars > 0 || p.pkr.end > 0)).sort((a, b) => b.pkr.stars - a.pkr.stars || b.pkr.med - a.pkr.med || b.pkr.end - a.pkr.end).slice(0, 100)
    .map((p) => ({ ...row(p), v: p.pkr.stars, md: p.pkr.med || 0, h: p.pkr.end || 0, x: G.pkrTowerMult(p) }));
  /* ⏱️ playtime: most time spent online (seconds); the per-mode split (timeBucket stats) is kept but not shown */
  const played = all.filter((p) => p.playtime > 0).sort((a, b) => b.playtime - a.playtime).slice(0, 100)
    .map((p) => ({ ...row(p), v: p.playtime }));
  /* 📋 full player info for the Tab screen, by name: [level, floors, ascensions, cash, total earned, mine rank, mining lv,
     basement best, combat lv, playtime s, where (online) or '', last seen, guild tag, reserved, reserved, Sky Climbs beaten, reserved, parkour stars] */
  const where = (ss) => (ss ? (ss.inPkr ? '🏃 Parkour' : ss.inBsm ? '🔫 Basement' : ss.inMine ? '⛏️ Mine' : ss.f > 0 || ss.towerId ? '🏙️ Tower' : '🌍 World') : '');
  const info = Object.fromEntries(all.slice().sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0)).slice(0, 300).map((p) => [p.name, [p.level || 1, p.floors || 1, p.asc || 0, Math.floor(p.cash || 0), Math.floor(p.lifetime || 0),
    G.RANKS[p.mine.rank] + (p.mine.prestige ? ' P' + p.mine.prestige : ''), G.skillLevel(p.mine.xp || 0), (p.bsm && p.bsm.best) || 0, G.combatLevel((p.bsm && p.bsm.xp) || 0), p.playtime || 0, where(sessions.get(p.id)), p.lastSeen || 0,
    p.guild && W.guilds[p.guild] ? W.guilds[p.guild].tag : '', 0, 0, climbsOf(p), 0, (p.pkr && p.pkr.stars) || 0]]));
  return { t: 'lb', online: sessions.size, total, districts: W.districts, miners, builders, delvers, runners, climbers, played, pkDay: G.PARKOUR.day, info,
    top: all.slice().sort((a, b) => netWorth(b) - netWorth(a)).slice(0, 300).map((p) => ({ n: p.name, c: p.color, v: netWorth(p), lv: p.level || 1, tg: p.guild && W.guilds[p.guild] ? W.guilds[p.guild].tag : null, m: G.mineTag(p.mine, p.mineV2) + ` ⛏${G.skillLevel(p.mine.xp)}`, on: sessions.has(p.id) })),
    players: all.slice().sort((a, b) => (sessions.has(b.id) ? 1 : 0) - (sessions.has(a.id) ? 1 : 0) || (b.level || 1) - (a.level || 1)).slice(0, 300)
      .map((p) => { const ss = sessions.get(p.id); return { n: p.name, c: p.color, lv: p.level || 1, on: !!ss, tg: p.guild && W.guilds[p.guild] ? W.guilds[p.guild].tag : null, w: where(ss), seen: p.lastSeen || 0 }; }) };   /* 👥 everyone: online first */
}

/* 🏆 The HUD shows one board (top 10-12 + your own row); the full boards (top 100-300 + player info) go only to players who have
   the Ranks screen (Tab) or the Top Delvers tab open. The client says which with { t:'lbWant', tab, full }. Each player gets a
   message only when what they see changed. */
/* the parts of a player in the world snapshot that rarely change, worked out once per snapshot tick */
let wTickN = 0, wOffSeq = 0; const W_MAX = 40, W_FAR_D2 = 45 * 45;
function wStatic(o) {
  if (o.wStT === wTickN) return; o.wStT = wTickN;
  const p = o.p, g = p.guild && W.guilds[p.guild];
  const st = { n: p.name, c: p.color, lv: p.level, lq: p.cos.v || 1, tr: p.cos.eq.trail || null, tg: g ? g.tag : null, pk: p.pick };
  const k = JSON.stringify(st);
  if (k !== o.wStK) { o.wSt = st; o.wStK = k; o.wStInner = k.slice(1, -1); }
}
/* Pre-serialize each online player's snapshot JSON fragment once per tick (shared across all recipients in the Capital). */
function wEntry(o, now, full) {
  if (o.wDynT !== wTickN) {
    o.wDynT = wTickN; wStatic(o);
    if (!o.wIdStr) o.wIdStr = JSON.stringify(o.p.id);
    const tail = `,"x":${+o.x.toFixed(2)},"y":${+o.y.toFixed(2)},"sn":${o.stunUntil > now ? 1 : 0},"f":${o.f || 0},"jn":${o.jumpN || 0}`
      + (o.pz > 0 ? `,"pz":${+o.pz.toFixed(2)}` : '')
      + (o.lookA !== undefined ? `,"a":${+o.lookA.toFixed(2)},"l":${+(o.lookL || 0).toFixed(2)}` : '')
      + (now - (o.ragAt || 0) < 3000 ? `,"rg":${o.ragSeed},"rv":${JSON.stringify(o.ragV)}` : '') + '}';
    o.wTail = tail; o.wDynStr = `{"id":${o.wIdStr}${tail}`; o.wFullStr = null;
  }
  if (!full) return o.wDynStr;
  return o.wFullStr || (o.wFullStr = `{"id":${o.wIdStr},${o.wStInner}${o.wTail}`);
}
const LB_BOARDS = ['players', 'top', 'miners', 'builders', 'delvers', 'runners', 'climbers', 'played'], LB_HUD = 12;
let lbNow = null, lbBuiltAt = 0;
function lbTick(force = false) {
  if (!sessions.size) return;
  const now = Date.now();
  if (!force && lbNow && now - lbBuiltAt < LB_REBUILD_MS) return;
  lbBuiltAt = now;
  const full = leaderboard(); lbNow = { full, fullStr: null, idx: {}, lite: {} };
  for (const s of sessions.values()) lbSend(s);
}
function lbSend(s) {
  if (!lbNow) { lbBuiltAt = Date.now(); lbNow = { full: leaderboard(), fullStr: null, idx: {}, lite: {} }; }
  let d;
  if (s.lbFull) d = lbNow.fullStr || (lbNow.fullStr = JSON.stringify(lbNow.full));
  else {
    const tab = LB_BOARDS.includes(s.lbTab) ? s.lbTab : 'top', F = lbNow.full, list = F[tab] || [];
    if (!lbNow.lite[tab]) { const rows = list.slice(0, LB_HUD), info = {}; if (tab === 'top') for (const r of rows) if (F.info[r.n]) info[r.n] = F.info[r.n];
      lbNow.lite[tab] = JSON.stringify({ t: 'lb', lite: 1, tab, online: F.online, total: F.total, districts: F.districts, pkDay: F.pkDay, [tab]: rows, info }).slice(0, -1); }
    if (!lbNow.idx[tab]) lbNow.idx[tab] = new Map(list.map((r, i) => [r.n, i]));
    const i = lbNow.idx[tab].get(s.p.name), you = i !== undefined && i >= LB_HUD ? { i, r: list[i], info: tab === 'top' ? F.info[s.p.name] || null : null } : null;
    d = lbNow.lite[tab] + ',"you":' + JSON.stringify(you) + '}';
  }
  if (d === s.lbLast) return;
  s.lbLast = d; sendRaw(s, d);
}

// ===================== Area of interest =====================
for (const p of Object.values(db.players)) ensurePlayer(p); // upgrade players saved by older versions
function setPos(s, x, y) {
  s.x = x; s.y = y;
  const [cx, cy] = G.chunkOf(x, y), c = G.ck(cx, cy);
  if (c === s.chunk) return;
  if (s.chunk) chunkPlayers.get(s.chunk)?.delete(s);
  if (!s.inMine) { if (!chunkPlayers.has(c)) chunkPlayers.set(c, new Set()); chunkPlayers.get(c).add(s); }
  s.chunk = c; s.cx = cx; s.cy = cy;
  if (!s.view) resub(s);
}
// Which chunks a client receives: full detail around the player (G.AOI, or VIEW_R in the World Map), and a much wider ring
// of "lite" chunks (terrain + towers without machines) out to LITE_R / LITE_VIEW_R, so tall towers are visible from afar.
const VIEW_R = 3, LITE_R = 6, LITE_VIEW_R = 16, LITE_MAX = 24;   // clients in World Map or with a long View distance get a wide panorama of lite chunks (~512-768 m)
function resub(s) {
  const [cx, cy] = s.view ? [s.view.cx, s.view.cy] : G.parseCk(s.chunk), R = s.view ? VIEW_R : G.AOI;
  const want = new Set();
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) want.add(G.ck(cx + dx, cy + dy));
  if (s.view && s.chunk) { const [pcx, pcy] = G.parseCk(s.chunk); want.add(s.chunk); for (const [dx, dy] of G.DIRS) want.add(G.ck(pcx + dx, pcy + dy)); }   // keep the ground under you
  const LR = Math.max(s.view ? LITE_VIEW_R : LITE_R, s.liteR || 0), wantLite = new Set();
  for (let dy = -LR; dy <= LR; dy++) for (let dx = -LR; dx <= LR; dx++) { const k = G.ck(cx + dx, cy + dy); if (!want.has(k)) wantLite.add(k); }
  s.lite ??= new Set();
  const added = [];
  for (const k of want) if (!s.subs.has(k)) { s.subs.add(k); if (!chunkSubs.has(k)) chunkSubs.set(k, new Set()); chunkSubs.get(k).add(s); if (s.lite.delete(k)) chunkLite.get(k)?.delete(s); added.push(chunkPayload(k)); }
  for (const k of wantLite) if (!s.lite.has(k)) { const wasFull = s.subs.delete(k); if (wasFull) chunkSubs.get(k)?.delete(s); s.lite.add(k); if (!chunkLite.has(k)) chunkLite.set(k, new Set()); chunkLite.get(k).add(s); added.push(chunkPayload(k, true)); }
  const removed = [];
  for (const k of s.subs) if (!want.has(k) && !wantLite.has(k)) { s.subs.delete(k); chunkSubs.get(k)?.delete(s); removed.push(k); }
  for (const k of s.lite) if (!wantLite.has(k)) { s.lite.delete(k); chunkLite.get(k)?.delete(s); if (!want.has(k)) removed.push(k); }
  if (added.length || removed.length) send(s, { t: 'chunks', add: added, remove: removed });
}
function leaveWorldGrid(s) { if (s.chunk) chunkPlayers.get(s.chunk)?.delete(s); }
function nearbySessions(s) {
  const out = [], [cx, cy] = G.parseCk(s.chunk);
  for (let dy = -G.AOI; dy <= G.AOI; dy++) for (let dx = -G.AOI; dx <= G.AOI; dx++) { const set = chunkPlayers.get(G.ck(cx + dx, cy + dy)); if (set) for (const o of set) out.push(o); }
  return out;
}
function ownerOfTile(x, y) { const id = W.claims[G.ck(...G.chunkOf(x, y))]; return id ? db.players[id] : null; }
function homeSpawn(p) { return { ...G.footOf(p.home).spawn }; }

// ===================== Connections =====================
async function onAuth(ws, m) {
  if (ws.session || ws.authBusy) return;
  ws.authAttempts = (ws.authAttempts || 0) + 1;
  if (ws.authAttempts > 8) return ws.send(JSON.stringify({ t: 'authErr', text: 'Too many attempts. Refresh the page and try again.' }));
  if (m.t !== 'resume') { const why = safety.authBlocked(ws, typeof m.user === 'string' ? m.user.trim().toLowerCase() : ''); if (why) return ws.send(JSON.stringify({ t: 'authErr', text: why })); }   /* 🛡️ wrong tries per IP / name survive reconnects */
  ws.authBusy = true;
  try {
    let p = null, token = null, code = null;
    if (m.t === 'recover') {
      const user = typeof m.user === 'string' ? m.user.trim() : '', pass = typeof m.pass === 'string' ? m.pass : '', lname = user.toLowerCase(), rc = normCode(m.code);
      if (!/^[A-Za-z0-9_]{3,16}$/.test(user)) return ws.send(JSON.stringify({ t: 'authErr', text: 'Username: 3–16 letters, numbers or _' }));
      if (pass.length < 6 || pass.length > 64) return ws.send(JSON.stringify({ t: 'authErr', text: 'New password must be 6–64 characters.' }));
      if (recBlocked(lname)) return ws.send(JSON.stringify({ t: 'authErr', text: 'Too many wrong codes for this name. Try again in 15 minutes.' }));
      const acct = db.accounts[lname], bad = () => { recFail(lname); safety.authFail(ws, lname); return ws.send(JSON.stringify({ t: 'authErr', text: 'Wrong username or recovery code.' })); };
      if (!acct || !acct.rhash || rc.length !== 12) { await scryptAsync(rc || 'x', 'pad'); return bad(); }
      const h = await scryptAsync(rc, acct.rsalt);
      if (!crypto.timingSafeEqual(h, Buffer.from(acct.rhash, 'hex'))) return bad();
      recFails.delete(lname); p = db.players[acct.id]; if (!p) return bad();
      await setPass(acct, pass); dropTokens(p); code = { code: await newRecovery(acct), why: 'recovered' };
      console.log(`🔑 ${p.name} reset their password with a recovery code`); save();
      token = issueToken(p);
    } else if (m.t === 'resume') {
      if (typeof m.token === 'string' && tokens.has(m.token)) { p = db.players[tokens.get(m.token)]; token = m.token; }
      else return ws.send(JSON.stringify({ t: 'authErr', text: '', silent: true }));
    } else if (m.t === 'guest') {
      const why = safety.guestBlocked(ws); if (why) return ws.send(JSON.stringify({ t: 'authErr', text: why }));
      let guestName = '', lname = '';
      for (let i = 0; i < 40; i++) {
        const num = i < 25 ? (1000 + crypto.randomInt(9000)) : (10000 + crypto.randomInt(90000));
        const cand = `Guest-${num}`, lc = cand.toLowerCase();
        if (!db.accounts[lc]) { guestName = cand; lname = lc; break; }
      }
      if (!guestName) return ws.send(JSON.stringify({ t: 'authErr', text: 'Could not start a guest session. Please try again.' }));
      p = newPlayer(guestName);
      p.isGuest = true;
      p.guestCreated = Date.now();
      p.plotPicked = true;
      db.accounts[lname] = { id: p.id, guest: true };
      saveStore.playerNow(p);
      safety.guestDone(ws);
      safety.event('guest_start', { id: p.id });
      token = issueToken(p);
    } else {
      const user = typeof m.user === 'string' ? m.user.trim() : '', pass = typeof m.pass === 'string' ? m.pass : '';
      if (!/^[A-Za-z0-9_]{3,16}$/.test(user)) return ws.send(JSON.stringify({ t: 'authErr', text: 'Username: 3–16 letters, numbers or _' }));
      if (pass.length < 6 || pass.length > 64) return ws.send(JSON.stringify({ t: 'authErr', text: 'Password must be 6–64 characters.' }));
      const lname = user.toLowerCase(), acct = db.accounts[lname];
      if (m.t === 'signup') {
        if (acct) return ws.send(JSON.stringify({ t: 'authErr', text: 'That username is taken.' }));
        const why = safety.badName(user) || safety.signupBlocked(ws); if (why) return ws.send(JSON.stringify({ t: 'authErr', text: why }));   /* 🛡️ */
        const salt = crypto.randomBytes(16).toString('hex'), hash = (await scryptAsync(pass, salt)).toString('hex');
        if (db.accounts[lname]) return ws.send(JSON.stringify({ t: 'authErr', text: 'That username is taken.' }));
        p = newPlayer(user);
        db.accounts[lname] = { id: p.id, salt, hash }; code = { code: await newRecovery(db.accounts[lname]), why: 'signup' };
        saveStore.playerNow(p);   /* a new account is on disk right away */
        safety.signupDone(ws); safety.event('signup', { id: p.id });
      } else {
        if (!acct || acct.guest || !acct.salt || !acct.hash) return ws.send(JSON.stringify({ t: 'authErr', text: 'Wrong username or password.' }));
        const hash = await scryptAsync(pass, acct.salt);
        if (!crypto.timingSafeEqual(hash, Buffer.from(acct.hash, 'hex'))) return safety.authFail(ws, lname), ws.send(JSON.stringify({ t: 'authErr', text: 'Wrong username or password.' }));
        p = db.players[acct.id];
      }
      token = issueToken(p);
    }
    if (ws.readyState !== 1) return;
    const ban = safety.banOf(p); if (ban) return ws.send(JSON.stringify({ t: 'authErr', text: `⛔ This account is banned${ban.until ? ' until ' + new Date(ban.until).toISOString().slice(0, 10) : ''}${ban.why ? ': ' + ban.why : '.'}` }));
    attach(ws, p, token); if (ws.session) ws.session.token = token;
    if (code && ws.session) send(ws.session, { t: 'recoveryCode', ...code, at: Date.now() });
  } finally { ws.authBusy = false; }
}
function attach(ws, p, token) {
  const old = sessions.get(p.id);
  if (old) { old.replaced = true; cleanupSession(old); try { old.ws.close(4000, 'Logged in elsewhere'); } catch {} }
  ensurePlayer(p); ensureDaily(p); unparkTower(p);   /* 🏚️ an idle account whose plot was freed gets one back (P6) */
  const s = { ws, p, x: 0, y: 0, chunk: null, cx: 0, cy: 0, subs: new Set(), lastMove: Date.now(), lastChat: 0, earn: new Array(30).fill(0),
    stunUntil: 0, inMine: false, mineNext: 0, lastHit: 0, f: 0, towerId: null, wOff: wOffSeq++ };
  padsLaunch.needsPrompt(p);   /* marks fresh accounts as pad players before the first reward */
  if (p.padPerkBack) { const n = p.padPerkBack; delete p.padPerkBack; setTimeout(() => { const s2 = sessions.get(p.id); if (s2) toast(s2, `⭐ ${n} Prestige Stars refunded for perks that only helped the old conveyor lines. Spend them in Perks (K)!`, 'good'); }, 4000); }
  catchUpPlayer(p); purr.login(p); liveOps.onLogin(p, s); const offlineGain = p.awayEarned || 0; p.awayEarned = 0;   /* catchUpPlayer adds offline earnings to awayEarned (also after a server restart) */
  bump(p, 'logins'); bump(p, 'offlineCash', offlineGain);   // downtime catch-up + what the tower made while you were away
  ws.session = s; sessions.set(p.id, s);
  if (!sims.has(p.id)) sims.set(p.id, new BaseSim(p));
  s.ip = ws.ip; s.t0 = Date.now(); if (!ws.local) safety.lastIp.set(p.id, ws.ip); safety.event('login', { id: p.id, play: p.playtime || 0 });   /* 🛡️ P13 */
  const now = Date.now(), away = (now - (p.lastSeen || now)) / 1000;
  let daily = null;
  const d = today();
  if (p.lastDaily !== d) {
    const y = new Date(now - 86400000).toISOString().slice(0, 10);
    p.streak = p.lastDaily === y ? (p.streak || 0) + 1 : 1; p.lastDaily = d; bump(p, 'daysPlayed'); bumpMax(p, 'bestStreak', p.streak);
    const amt = rewardCash(p, 50 * Math.min(p.streak, 7) * (1 + G.mineRank(p.mine) * 0.2), 120 * Math.min(p.streak, 7));   // 2 min of production per streak day (max 7)
    p.cash += amt; daily = { streak: p.streak, amount: amt };
  }
  p.lastSeen = now;
  /* 👋 While you were away (T4): what the tower shipped, Great Works points and keys since your last logout; one Collect button for the vault */
  const snap = p.awaySnap, keysNow = Object.values(p.keys || {}).reduce((a, n) => a + (n || 0), 0); delete p.awaySnap;
  const offline = away > 120 && offlineGain > 0 ? { seconds: Math.floor(away), amount: offlineGain, vault: Math.floor(p.vault || 0), ...(snap ? { ores: Math.max(0, Math.floor((p.stats.sold || 0) - snap.sold)), works: Math.max(0, Math.round((p.contrib || 0) - snap.works)), keys: Math.max(0, keysNow - snap.keys) } : {}) } : null;
  s.awayVault = !!offline;
  const sp = homeSpawn(p);
  send(s, { t: 'welcome', ver: CLIENT_VER, id: p.id, token, name: p.name, color: p.color, x: sp.x, y: sp.y, districts: W.districts, chat: chatLog.slice(-30), event: eventState(),
    isGuest: !!p.isGuest, isMod: safety.isMod(p), mustRename: p.mustRename || null,
    recAt: (acctOf(p) || {}).rAt || 0, offline, daily, isNew: !p.machines.length && p.lifetime === 0, bossOn: !!boss, pickPlot: !p.plotPicked, pkDay: G.PARKOUR.day });
  setPos(s, sp.x, sp.y);
  if (p.movedNotice) { delete p.movedNotice; setTimeout(() => toast(s, '🏛️ The Capital grew into a huge plaza, so your tower moved to a new plot (everything came with it). Press H to go home.', 'good'), 2500); }
  /* 🪦 X1 (2026-12-15): Farm, Fishing and the Casino retired. One-time refund of what is now stuck (their save data stays):
     Farm Coins + Shells -> cash (1 s of tower production per 100, max 2 h), Farm Crate keys -> Common keys 1:1,
     +1 Rare key per 10 Farm / Fishing levels started (for the lost tower bonus). p.retireV1 records it (to undo). */
  if (!p.retireV1 && (p.ranch || p.fish || p.keys.farm)) {
    const coins = legacyFarmCoins(p.ranch), shells = Math.floor((p.fish && p.fish.shells) || 0), fk = Math.max(0, Math.floor((p.keys && p.keys.farm) || 0));
    const flv = p.ranch?.farm?.lv || 1;
    // Fishing awarded a Rare key at levels 2, 12, 22, 32, 42 and 52. Old saves may only store XP.
    const fishKeys = [60, 5300, 136561, 1843514, 5750370, 13435748].filter(xp => p.fish?.xp >= xp).length;
    const secs = Math.min(7200, (coins + shells) / 100), cash = secs >= 1 ? rewardCash(p, 0, secs) : 0, rare = Math.ceil((flv - 1) / 10) + fishKeys;
    if (cash > 0) p.cash += cash; if (fk > 0) { p.keys.farm = 0; giveKey(p, 'common', fk); } if (rare > 0) giveKey(p, 'rare', rare);
    p.retireV1 = { at: now, coins, shells, fk, cash, rare };
    const got = [cash > 0 && `💵 $${G.fmt(cash)} for your Farm Coins and Shells`, fk > 0 && `🎁 ${fk} Common Crate key${fk > 1 ? 's' : ''} for your Farm Crate keys`, rare > 0 && `💎 ${rare} Rare Crate key${rare > 1 ? 's' : ''} for your Farm / Fishing levels`].filter(Boolean);
    if (got.length) setTimeout(() => toast(s, `🪦 The Farm, Fishing and the Casino have closed. Your refund: ${got.join(', ')}.`, 'good'), 3500);
  }
  if (p.roadMoved) { delete p.roadMoved; setTimeout(() => toast(s, '🛣️ The city got streets! Your tower stood where a street now runs, so it moved to the closest free plot (everything came with it). Menu → Account → Move my tower to pick another spot.', 'good'), 3500); }
  send(s, meState(s)); send(s, worksState()); lbSend(s);
  if (robots.enabled) send(s, { t: 'roboConveyor', conveyor: robots.getConveyor(), tNow: now });
  send(s, fever.statePayload(s));
  send(s, lucky.statePayload(s));
  send(s, mastery.statePayload(s));
  send(s, worldEvents.statePayload(s));
  send(s, guildWars.statePayload(s));
  if (p.socNote) { const n = p.socNote; delete p.socNote; setTimeout(() => toast(s, n, 'good'), 4500); }   /* 🤝 FUN-E: Tower of the Week prizes won while away */
  if (p.bsm && p.bsm.gunRefund4) { const v = p.bsm.gunRefund4 - 1; delete p.bsm.gunRefund4; setTimeout(() => toast(s, `🔫 Guns 4.0: new Rivet Carbine, Steam Spinner and Boom Tube grenade launcher, with their own upgrades${v > 0 ? `. Your gun upgrades were reset: 🔩 ${G.fmt(v)} Scrap back` : ''}. Check the Armory!`, 'good'), 6500); }
  if (p.bsm && p.bsm.gunRefund) { const v = p.bsm.gunRefund; delete p.bsm.gunRefund; setTimeout(() => toast(s, `🔫 Guns 3.0: every gun now plays differently, so gun upgrades were reset and you got 🔩 ${G.fmt(v)} Scrap back. Re-spend it in the Armory!`, 'good'), 6000); }
  if (p.sideScrapKeys || p.sideScrapLost) { const k = p.sideScrapKeys || 0, lost = p.sideScrapLost || 0; delete p.sideScrapKeys; delete p.sideScrapLost; setTimeout(() => toast(s, `🛠️ Sky Isles and Reactor Rush are gone for good${lost ? `, and so is the +${lost}% tower bonus they gave` : ''}. ${k ? `Your ${k} leftover mode keys became Common Crate keys. ` : ''}A brand-new side mode is on its way.`, 'info'), 7000); }
  if (p.coreRefund) { const n = p.coreRefund; delete p.coreRefund; setTimeout(() => toast(s, `🔥 Boss Cores now come 5 per 5 Basement floors: +${n} for the floors you already beat. Basement perks go twice as high too (Perks, K → Basement).`, 'good'), 6500); }
  if (p.archRefund) { const n = p.archRefund; delete p.archRefund; setTimeout(() => toast(s, `🏗️ The Architect perk was removed: your ${n} level${n > 1 ? "s were" : " was"} refunded in ⭐ Prestige Stars.`, "good"), 5500); }
  if (p.mine.refundV3) { const v = p.mine.refundV3; delete p.mine.refundV3; setTimeout(() => toast(s, `⛏️ Mine Bots and bombs were retired: you got 💠 ${G.fmt(v)} Shards back. New: ⚡ Ore Rushes, 📜 Mine Contracts and Prestige Pickaxes!`, 'good'), 5000); }
  if (p.medalAway) { const n = p.medalAway; delete p.medalAway; setTimeout(() => toast(s, `🏅 Your floors earned ${n} medal${n > 1 ? 's' : ''} while you were away! See them in Tower (V) → Medals.`, 'good'), 3500); }
  pushPlayerChunks(p);
  if (p.linesRefund !== undefined) { toast(s, `🛠️ Towers now use conveyor lines instead of the build menu. Your old machines were refunded: +$${G.fmt(p.linesRefund)}. Buy lines with B or the 🛒 buttons.`, 'good'); delete p.linesRefund; }
  sysChat(`${p.name} came online.`);
}
function legacyFarmCoins(r) {
  // Pre-retirement saves may still be owed refunds for extra coops, excess animals and idle critters.
  if (!r) return 0;
  let coins = r.treats || 0;
  if (!r.farm) return Math.floor(coins + 60);
  const slots = r.farm.slots || [];
  if (!r.farmV3) {
    for (let n = 2; n < slots.length; n++) coins += Math.round(100 * 2.4 ** (n - 2));
    for (const [animal, price] of Object.entries({ chicken: 60, duck: 600, goat: 5000, cow: 30000, sheep: 150000 })) {
      const count = slots.reduce((n, slot) => n + (slot?.a === animal ? Math.max(1, slot.k || 1) : 0), 0);
      coins += Math.max(0, count - 30) * price;
    }
  }
  if (!r.farmV2) {
    for (const c of r.crits || []) {
      if (['field', 'coop', 'stand', 'driver'].includes(c.job?.farm)) continue;
      const tier = ['meadow', 'ember', 'frost', 'bog', 'storm', 'void'].indexOf(c.s?.split('_')[0]);
      if (tier >= 0) coins += 20 * 10 ** tier * (c.star || 1);
    }
    for (const [id, base, scale] of [['pen', 100, 3], ['incubator', 300, 3.2]]) {
      for (let i = 0; i < (r.up?.[id] || 0); i++) coins += Math.round(base * scale ** i);
    }
  }
  if (!r.farmV4 && !r.farm.earned && !r.farm.xp && !slots.some(slot => slot?.a)) coins = Math.max(coins, 60);
  return Math.floor(coins);
}

function cleanupSession(s) {
  if (s.cleaned) return;
  s.cleaned = true;
  leaveWorldGrid(s);
  for (const k of s.subs) chunkSubs.get(k)?.delete(s);
  for (const k of s.lite || []) chunkLite.get(k)?.delete(s);
  const sim = sims.get(s.p.id); if (sim) sim.step(0);   /* flush fresh p.rates + p.lastSim before going offline */
  s.p.lastSeen = Date.now(); s.p.awaySnap = { sold: s.p.stats.sold || 0, works: s.p.contrib || 0, keys: Object.values(s.p.keys || {}).reduce((a, n) => a + (n || 0), 0) };   /* 👋 "While you were away" report (T4) compares against this */
  if (sessions.get(s.p.id) === s) { sessions.delete(s.p.id); sims.delete(s.p.id); }
  if (lbPool) lbPool.add(s.p.id);
  safety.event('end', { id: s.p.id, dur: Math.round((Date.now() - (s.t0 || Date.now())) / 1000), play: s.p.playtime || 0, lvl: s.p.level || 0, fl: s.p.floors || 1, q: s.p.quest || 0, at: s.inPkr ? 'parkour' : s.inBsm ? 'basement' : s.inMine ? 'mine' : s.f > 0 ? 'tower' : 'world' });   /* P13: where sessions end */
  purr.logout(s);   /* 🐱 settle Purr Tycoon at the online rate */
  pads.leave(s, true);   /* 🏭 settle Pad prototype on disconnect */
  raid.leave(s);   /* crates on the pad go into the Tower Core vault */
  pushPlayerChunks(s.p);
  if (!s.replaced) sysChat(`${s.p.name} went offline. Their base keeps running.`);
}

// ===================== Prison mine =====================
let MW_ = G.MINE.W, MD_ = G.MINE.D;   /* width/depth of the mine being worked on right now (set by mineBlocks / useMine) */
const useMine = (p) => { MW_ = MD_ = G.mineSize(p.mine); };
const MI = (x, y, z) => (y * MD_ + z) * MW_ + x;
const mineBufs = new Map(); // playerId -> Uint8Array (live copy; persisted as base64 in p.mine.blocks)
/* 💠 what "your next mine goal" costs: crates, drones and contracts size their Shards by it */
const mineNext = (p) => (mineV2.enabled && p.mineV2 ? MINE_RULES.nextCost(p.mineV2) : G.rankCost(p.mine.rank || 0, p.mine.prestige || 0));
const giveTok = (p, n) => { if (mineV2.enabled && p.mineV2) p.mineV2.coreTokens += n; else p.mine.ptok = (p.mine.ptok || 0) + n; };
const TOK_NAME = () => (mineV2.enabled ? 'Core Token' : 'Prison Token');
function mineBlocks(p) {
  useMine(p); let b = mineBufs.get(p.id);
  if (!b) { b = new Uint8Array(Buffer.from(p.mine.blocks, 'base64')); if (b.length !== MW_ * MD_ * G.MINE.H) b = newMineBlocks(p.mine.rank, MW_); mineBufs.set(p.id, b); storeMine(p); }   // the mine got deeper: refill
  return b;
}
function storeMine(p) { const b = mineBufs.get(p.id); if (b) p.mine.blocks = Buffer.from(b).toString('base64'); }
function setMine(p, buf) { mineBufs.set(p.id, buf); storeMine(p); }
function resetMine(s) { setMine(s.p, newMineBlocks(s.p.mine.rank, G.mineSize(s.p.mine))); send(s, { t: 'mineState', blocks: s.p.mine.blocks }); }
function exposed(b, x, y, z) {
  const MW = MW_, D = MD_, H = G.MINE.H;
  if (y === H - 1) return true;
  if (b[MI(x, y + 1, z)] === 0 || (y > 0 && b[MI(x, y - 1, z)] === 0)) return true;   // any open face: you can mine sideways and up from inside the pit
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, nz = z + dz; if (nx >= 0 && nz >= 0 && nx < MW && nz < D && b[MI(nx, y, nz)] === 0) return true; }
  return false;
}
const bpCount = (M) => Object.values(M.bp).reduce((a, b) => a + b, 0);
const bpCap = G.bpCap;
function mineValue(p, id, n) { return G.BLOCKS[id].value * n * G.mineSellMult(p.mine.rank, p.mine.prestige, G.skillLevel(p.mine.xp)) * (event && event.type === 'goldvein' ? 2 : 1) * (event && event.type === 'shards' ? 1.5 : 1) * bm(p, 'shards'); }
/* Miner's keys from blocks (Lucky Blocks, Buried Treasure, Keysmith) roll per block, and Meteor/Quake/Beam/TNT break hundreds
   at once: keys came in masses (user, 2026-11-13). At most one block key per MINE_KEY_GAP per player; rolls in between pay Shards. */
const MINE_KEY_GAP = 20000;
function mineKeyOk(s) { const now = Date.now(); if (now - (s.mineKeyAt || 0) < MINE_KEY_GAP) return false; s.mineKeyAt = now; return true; }
function luckyBlock(s) {
  const p = s.p, scale = 1 + p.mine.rank * 0.5 + p.mine.prestige * 5; let r = Math.random();
  p.stats.lucky++;
  if (r < 0.08 && !mineKeyOk(s)) r = 0.08 + Math.random() * 0.92;
  if (r < 0.005) { giveKey(p, 'mine', 3); sysChat(`🍀 ${p.name} found 3 Miner's keys in a Lucky Block!`, 'rare'); return "⛏️ 3 Miner's Keys!"; }
  if (r < 0.08) { giveKey(p, 'mine'); return "⛏️ Miner's Key!"; }
  if (r < 0.55) { const c = Math.round(150 * scale); p.mine.shards += c; return `+${G.fmt(c)} 💠 Shards`; }
  const t = Math.round(60 * scale); p.mine.shards += t; return `+${G.fmt(t)} 💠 Shards`;
}
// Every crate rolls one entry from its reward table (G.CRATE_POOLS: many small varied rewards, rare big ones), sized to where
// you are: tower cash = seconds of your production, Shards = part of your NEXT mine rank, Scrap = your best floor, XP = part of a level.
function addBoost(p, id, mins) { const key = `${id}:${mins}`; p.boostInv[key] = (p.boostInv[key] || 0) + 1; const d = G.BOOSTS[id]; return `${d.icon} ${d.name} (${mins}m)`; }
function rollCrate(p,kind,s) {
  const reward = crateReward(p,kind,s);
  if (reward.rarity === 'legendary' && !p.firstLeg) {   /* T22: your first legendary pull gets a ceremony (after the reel) and a chat line */
    p.firstLeg = 1; if (s) send(s, { t: 'moment', k: 'legendary', text: '👑 FIRST LEGENDARY!', sub: String(reward.label || '') });
    if (reward.type !== 'cosmetic') sysChat(`👑 ${p.name} pulled their first Legendary: ${reward.label}!`, 'rare');
  }
  if (G.crateProgress(p,kind,reward.rarity)) {
    giveKey(p,'legendary');
    reward.bonus = true;
  }
  return reward;
}
function crateReward(p, kind, s) {
  const e = G.rollPool(kind,Math.random,p);
  const C = G.CRATES[kind], tower = !C.mine && !C.bsm, mult = tower ? C.mult : 1, rnd = Math.random;
  const M = p.mine, rk = M.rank || 0, pr = M.prestige || 0, next = mineNext(p), b = p.bsm, sbase = G.bountyReward(Math.max(1, b.best || 0));
  const out = (type, label, extra = {}, rarity = e.r) => ({ type, label, rarity, ...extra });
  const dur = (id) => G.BOOSTS[id].mins * (kind === 'legendary' ? 3 : kind === 'rare' ? 2 : 1);
  const zone = kind === 'mine' ? 'mine' : kind === 'bsm' ? 'bsm' : 'tower', side = () => { const z = ['mine']; if ((b.best || 0) > 0) z.push('bsm'); return z[Math.floor(rnd() * z.length)]; };
  const cash = (x) => { const c = Math.round(rewardCash(p, (50 + p.level * 20) * mult, 60 * mult) * x * (0.7 + rnd() * 0.6)); gain(p, c, s, 'crate'); return out('cash', `💵 $${G.fmt(c)}`, { amt: c }); };
  const xp = (f) => { const x = Math.max(10, Math.round(G.xpForLevel(p.level) * f)); gainXP(p, x, s); return out('xp', `✨ ${G.fmt(x)} XP`, { amt: x }); };
  const shards = (f) => { const t = Math.max(5, Math.round(next * f)); M.shards += t; bump(p, 'shardsEarned', t); return out('shards', `💠 ${G.fmt(t)} Shards`, { amt: t }); };
  const scrap = (f) => { const t = Math.max(5, Math.round(sbase * f)); b.scrap += t; b.earned += t; return out('scrap', `🔩 ${G.fmt(t)} Scrap`, { amt: t }); };
  const mxp = (f) => { const L = G.skillLevel(M.xp || 0), x = Math.max(20, Math.round((G.SKILL_XP[L + 1] - G.SKILL_XP[L]) * f)); if (s) mineSkillXP(s, x); else M.xp = (M.xp || 0) + x; return out('mxp', `⛏️ ${G.fmt(x)} Mining XP`, { amt: x }); };
  const cxp = (f) => { const L = G.combatLevel(b.xp || 0), x = Math.max(20, Math.round((G.SKILL_XP[L + 1] - G.SKILL_XP[L]) * f)); b.xp += x; return out('cxp', `⚔️ ${G.fmt(x)} Combat XP`, { amt: x }); };
  const key = (k) => { giveKey(p, k); return out('key', `${G.CRATES[k].icon} ${G.CRATES[k].name} Key`, { id: k }); };
  const gunUps = (n) => {
    const got = []; for (let i = 0; i < n; i++) { const opts = []; for (const id of Object.keys(b.guns)) { const L = G.gunLv(b.guns[id]); for (const k of Object.keys(G.GUN_MODS)) if (L[k] < G.gunCap(b, id, k)) opts.push([id, k]); }
      if (!opts.length) break; const [id, k] = opts[Math.floor(rnd() * opts.length)], L = G.gunLv(b.guns[id]); L[k]++; b.guns[id] = L; got.push(`${G.GUNS[id].name} ${G.gunMod(id, k).name} ${L[k]}`); }
    return got.length ? out('gunup', `⬆️ Free upgrade${got.length > 1 ? 's' : ''}: ${got.join(', ')}`) : scrap(4);
  };
  switch (e.id) {
    case 'star': case 'star3': { const n = e.id === 'star3' ? 3 : 1; p.stars = (p.stars || 0) + n; return out('star', `⭐ ${n} Prestige Star${n > 1 ? 's' : ''}`); }
    case 'core': case 'core3': { const n = e.id === 'core3' ? 3 : 1; b.cores = (b.cores || 0) + n; return out('core', `🔥 ${n} Boss Core${n > 1 ? 's' : ''}`); }
    case 'ptok3': { giveTok(p, 3); return out('ptok', `🔶 3 ${TOK_NAME()}s`); }
    case 'key_leg': return key('legendary');
    case 'key_myth': { sysChat(`🌈 ${p.name} found a MYTHIC CRATE KEY!`, 'rare'); return key('mythic'); }
    case 'works': { const v = Math.round(G.WORK_TARGETS[0] * 0.02 * (1 + p.level / 20)); p.contrib = (p.contrib || 0) + v; return out('works', `🏛️ ${G.fmt(v)} Great Works points`); }
    case 'cash_s': return cash(0.4);
    case 'cash': return cash(1);
    case 'cash_l': return cash(3);
    case 'jackpot': { const r = cash(25); sysChat(`🎰 ${p.name} hit the JACKPOT in a ${C.name}: $${G.fmt(r.amt)}!`, 'rare'); return { ...r, label: `🎰 JACKPOT: $${G.fmt(r.amt)}`, rarity: 'legendary' }; }
    case 'boost': { const id = G.pickBoost(zone); return out('boost', addBoost(p, id, dur(id)), { id }); }
    case 'boost_x': { const id = G.pickBoost(side()); return out('boost', addBoost(p, id, dur(id)), { id }); }
    case 'bpack': { const L = []; for (let i = 0; i < 3; i++) { const id = G.pickBoost(tower ? (i === 2 ? side() : 'tower') : zone); L.push(addBoost(p, id, dur(id))); } return out('boost', `🎁 Boost Pack: ${L.join(' · ')}`); }
    case 'xp': return xp(tower ? 0.15 + rnd() * 0.15 : 0.05 + rnd() * 0.05);
    case 'lvl': { const r = xp(1); return { ...r, label: `🆙 A whole level (${G.fmt(r.amt)} XP)` }; }
    case 'shards': return shards(0.03 + rnd() * 0.03);
    case 'scrap': return (b.best || 0) > 0 ? scrap(1 + rnd()) : shards(0.03 + rnd() * 0.03);
    case 'sh_s': return shards(0.04 + rnd() * 0.04);
    case 'sh_m': return shards(0.1 + rnd() * 0.08);
    case 'sh_l': return shards(0.25 + rnd() * 0.15);
    case 'lode': { const t = mineV2.enabled ? Math.round(next * 3) : Math.round(next + G.rankCost(rk + 1, pr) + G.rankCost(rk + 2, pr)); M.shards += t; sysChat(`🌋 ${p.name} struck a MOTHER LODE in a Miner's Crate: 💠 ${G.fmt(t)} Shards!`, 'rare'); return out('shards', `🌋 Mother Lode: 💠 ${G.fmt(t)} Shards`, { amt: t }); }
    case 'mxp': return mxp(0.1 + rnd() * 0.1);
    case 'mxp_l': return mxp(0.4 + rnd() * 0.2);
    case 'ctr': { if (mineV2.enabled) return shards(0.15); ensureContracts(M); const i = Math.floor(rnd() * 3), c = M.ctr.list[i]; c.prog = c.n; const t = s ? finishContract(s, i) : null; return out('shards', `📜 Contract done: ${t || 'reward paid'}`); }
    case 'rushnow': { if (mineV2.enabled) { if (s && s.mineV2 && s.mineV2.active) mineV2.startSurge(s); else M.rushTok = (M.rushTok || 0) + 1; return out('rush', '⚡ Vein Surge (starts in your mine)'); } if (s) { startRush(s, Date.now()); } else M.rushTok = (M.rushTok || 0) + 1; return out('rush', '⚡ Ore Rush!'); }
    case 'ptok': { giveTok(p, 1); sysChat(`🔶 ${p.name} found a ${TOK_NAME().toUpperCase()} in a Miner's Crate!`, 'rare'); return out('ptok', `🔶 ${TOK_NAME()}!`); }
    case 'key_up': { const up = kind === 'common' ? 'rare' : 'legendary'; return { ...key(up), rarity: up }; }
    case 'key_mine': return key('mine');
    case 'key_bsm': return key('bsm');
    case 'key_c': return key('common');
    case 'sc_s': return scrap(1 + rnd() * 1.5);
    case 'sc_m': return scrap(4 + rnd() * 2);
    case 'sc_l': return scrap(10 + rnd() * 4);
    case 'cache': { const r = scrap(30); sysChat(`🔩 ${p.name} found a SCRAP CACHE in a Scrap Crate: ${G.fmt(r.amt)} Scrap!`, 'rare'); return { ...r, label: `🔩 Scrap Cache: ${G.fmt(r.amt)}` }; }
    case 'cxp': return cxp(0.15 + rnd() * 0.1);
    case 'cxp_l': return cxp(0.5 + rnd() * 0.2);
    case 'gunup': return gunUps(1);
    case 'gunup3': return gunUps(3);
    case 'perk': { const ks = Object.keys(G.PERKS).filter((k) => (b.perks[k] || 0) < G.PERKS[k].max); if (!ks.length) return scrap(4); const k = ks[Math.floor(rnd() * ks.length)]; b.perks[k] = (b.perks[k] || 0) + 1; return out('perk', `🧰 Free perk: ${G.PERKS[k].icon} ${G.PERKS[k].name} ${b.perks[k]}`); }
    case 'cos': {
      const c = G.crateCosmetic(p,kind);
      if (c.dust) {
        p.dust = (p.dust || 0) + c.dust;
        return out('dust','✧ '+c.dust+' Dust · '+G.COS_RARITY[c.rarity].name+' set complete',{},c.rarity==='mythic'?'legendary':c.rarity);
      }
      if (G.TOWER_SLOTS.includes(c.slot)) p.tcos.own.push(c.id); else p.cos.own.push(c.id); bump(p, 'cosUnboxed'); bump(p, 'cos_' + c.rarity);
      if (c.rarity === 'legendary' || c.rarity === 'mythic') sysChat(`${c.rarity === 'mythic' ? '🌈 MYTHIC' : '👑 Legendary'}: ${p.name} unboxed ${c.name}!`, 'rare');
      return out('cosmetic', `${G.SLOT_INFO[c.slot][0]} ${c.name}`, { slot: c.slot, id: c.id }, c.rarity === 'mythic' ? 'legendary' : c.rarity === 'epic' ? 'rare' : c.rarity);
    }
  }
  return cash(1);
}
// Mining skill: RuneScape-style levels 1-99, then flat steps up to G.MINING_MAX (500)
function mineSkillXP(s, xp) {
  xp *= prison.xpMult(s.p); prison.onXp(s.p, xp);
  const M = s.p.mine, before = G.skillLevel(M.xp || 0); M.xp = (M.xp || 0) + xp; const after = G.skillLevel(M.xp);
  if (after > before) {
    const keys = Math.floor(after / 5) - Math.floor(before / 5); if (keys > 0) { giveKey(s.p, 'mine', keys); toast(s, `🎁 +${keys} ⛏️ Miner's key${keys > 1 ? 's' : ''} for Mining level ${after}`, 'good'); }
    toast(s, `⛏️ Mining level ${after}!${!mineV2.enabled && G.PICKAXES.find((k) => k.lvl === after) ? ` You can now use the ${G.PICKAXES.find((k) => k.lvl === after).name}.` : ''}`, 'good'); send(s, { t: 'sfx', n: 'level' });
    if (after % 10 === 0 || after === G.MINING_MAX) sysChat(`⛏️ ${s.p.name} reached Mining level ${after}!${after === G.MINING_MAX ? ' A true master of the mine!' : ''}`, 'rare');
  }
}
function sellBlock(s, id, n) {
  const p = s.p, v = mineValue(p, id, n) * (1 + 0.25 * (p.mine.ench.greed || 0)) * G.pmShards(p) * prison.shardMult(p) * (1 + linkRd(p).mineShardBonus); p.mine.shards += v; bump(p, 'shardsEarned', v); return v;
}
// every block in a sphere (bombs, meteors) that isn't already in the list
function sphereBlocks(b, x, y, z, r, out) {
  const seen = new Set(out.map((q) => q.join(','))), R = Math.ceil(r);
  for (let dy = -R; dy <= R; dy++) for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
    const nx = x + dx, ny = y + dy, nz = z + dz; if (nx < 0 || ny < 0 || nz < 0 || nx >= MW_ || ny >= G.MINE.H || nz >= MD_) continue;
    if (dx * dx + dy * dy + dz * dz > r * r || !b[MI(nx, ny, nz)]) continue; const k = nx + ',' + ny + ',' + nz; if (!seen.has(k)) { seen.add(k); out.push([nx, ny, nz]); }
  }
  return out;
}
// break a list of blocks: drops (x combo), XP, stats, Lucky Blocks, Auto-Sell or the backpack
function breakBlocks(s, b, broken, cm = 1, charged = false) {
  const p = s.p, M = p.mine; let earned = 0, lucky = null; const out = { tnt: [], crystal: 0, treasure: 0, key: 0 };
  for (let i = 0; i < broken.length; i++) {   // (TNT adds blocks to the list as we go: chain reactions)
    const [bx, by, bz] = broken[i], bid = b[MI(bx, by, bz)]; if (!bid) continue; b[MI(bx, by, bz)] = 0; const B = G.BLOCKS[bid];
    const n = Math.floor((1 + 0.25 * (M.ench.fortune || 0)) * G.pmDrops(p) * cm * prison.dropMult(p) + Math.random());
    M.mined += 1; M.rq = (M.rq || 0) + 1; prison.blockGain(p, B, charged); if (B.value >= 14) out.rich = (out.rich || 0) + 1;
    gainXP(p, 0.6 + B.hard * 0.6, s);
    mineSkillXP(s, bm(p, 'mxp') * (1 + 0.05 * G.prisonLv(p, 'scholar')) * G.MINE_XP_RATE * B.xp * (1 + 0.5 * (G.MINE.H - 1 - by) / (G.MINE.H - 1)));   // deeper blocks teach more
    bump(p, 'blocksMined'); bump(p, 'mined_' + bid); if (by === 0) bump(p, 'bedrockReached'); pledgePoints(p, MODE_PTS.block * (1 + (p.mine.prestige || 0) * 0.05), 'mine');
    if (B.tnt) { out.tnt.push([bx, by, bz]); bump(p, 'tntBlown'); if (out.tnt.length < 12) sphereBlocks(b, bx, by, bz, 2.2, broken); continue; }
    if (B.crystal) { const v = Math.round(G.rankCost(M.rank, M.prestige) / G.MINE_PACE * (0.02 + Math.random() * 0.02) * cm * (1 + 0.25 * G.prisonLv(p, 'crystal'))); M.shards += v; bump(p, 'shardsEarned', v); out.crystal += v; continue; }
    if (B.treasure) { const v = Math.round(G.rankCost(M.rank, M.prestige) / G.MINE_PACE * (0.05 + Math.random() * 0.05) * (1 + 0.25 * G.prisonLv(p, 'crystal'))); M.shards += v; bump(p, 'shardsEarned', v); bump(p, 'treasures'); out.treasure += v; if (Math.random() < 0.25 && mineKeyOk(s)) { giveKey(p, 'mine'); out.key++; } continue; }
    if (B.lucky || (event && event.type === 'lucky' && Math.random() < 0.04) || (bm(p, 'lucky') > 1 && Math.random() < 0.025)) lucky = luckyBlock(s);
    else if (G.prisonLv(p, 'autosell')) earned += sellBlock(s, bid, n);
    else M.bp[bid] = (M.bp[bid] || 0) + n;
  }
  return { earned, lucky, ...out };
}
// ---- 📜 Mine Contracts ----
function newContract(M, skip) { const ks = G.MINE_CONTRACTS.map((c) => c.k).filter((k) => !skip.includes(k)); const k = ks[Math.floor(Math.random() * ks.length)]; return { k, n: G.contractTarget(k, M), prog: 0 }; }
function ensureContracts(M) { if (!M.ctr || !Array.isArray(M.ctr.list)) M.ctr = { list: [], done: 0 }; while (M.ctr.list.length < 3) M.ctr.list.push(newContract(M, M.ctr.list.map((c) => c.k))); }
function finishContract(s, i) {
  const p = s.p, M = p.mine, c = M.ctr.list[i]; if (!c) return null;
  const f = 1 + 0.1 * ((M.ench && M.ench.foreman) || 0), sh = Math.round(G.rankCost(M.rank, M.prestige) / G.MINE_PACE * (0.6 + Math.random() * 0.6) * f * G.pmShards(p));
  M.shards += sh; bump(p, 'shardsEarned', sh); M.ctr.done = (M.ctr.done || 0) + 1; bump(p, 'mineContracts');
  mineSkillXP(s, G.SKILL_XP[Math.min(G.MINING_MAX, G.skillLevel(M.xp || 0) + 1)] * 0.02 * f);
  let extra = ''; if (Math.random() < 0.15) { M.ptok = (M.ptok || 0) + 1; extra += ' + 🔶 Prison Token'; } if (M.ctr.done % 5 === 0) { giveKey(p, 'mine'); extra += " + ⛏️ Miner's key"; }
  const text = `${G.MINE_CONTRACTS.find((x) => x.k === c.k).text(c.n)}: 💠 ${G.fmt(sh)}${extra}`;
  M.ctr.list.splice(i, 1, newContract(M, M.ctr.list.map((x) => x.k))); toast(s, `📜 Contract done! ${text}`, 'good'); sfxTo(s, 'achievement');
  return text;
}
function contractProg(s, k, v, max) {   /* max: the contract tracks a best value (combo) instead of a sum */
  const M = s.p.mine; ensureContracts(M);
  M.ctr.list.forEach((c, i) => { if (c.k !== k) return; c.prog = max ? Math.max(c.prog, v) : c.prog + v; });
  for (let i = M.ctr.list.length - 1; i >= 0; i--) if (M.ctr.list[i].prog >= M.ctr.list[i].n) finishContract(s, i);
}
// ---- ⚡ Ore Rush ----
function startRush(s, now) { const M = s.p.mine; s.rushUntil = now + G.RUSH.len(M) * 1000 * (event && event.type === 'frenzy' ? 1.5 : 1); const [a, b] = G.RUSH.gap(M); s.rushNext = s.rushUntil + (a + Math.random() * (b - a)) * 1000; send(s, { t: 'mineRush', ms: s.rushUntil - now }); toast(s, `⚡ ORE RUSH! x${G.RUSH.drops} drops and +${Math.round((G.RUSH.speed - 1) * 100)}% mining speed for ${G.RUSH.len(M)} s!`, 'good'); bump(s.p, 'oreRushes'); }
/* why the next rank-up / prestige is not ready yet: Shards and/or the ⛏️ rank quota */
function rankNeed(M) { const c = M.rank >= 25 ? G.prestigeCost(M.prestige) : G.rankCost(M.rank, M.prestige), q = G.rankQuota(M.rank, M.prestige), what = M.rank >= 25 ? 'Prestige' : `Rank ${G.RANKS[M.rank + 1]}`, miss = [];
  if ((M.shards || 0) < c) miss.push(`💠 ${G.fmt(c)} Shards (you have ${G.fmt(M.shards || 0)})`); if ((M.rq || 0) < q) miss.push(`⛏️ ${G.fmt(q - (M.rq || 0))} more blocks mined at this rank (${G.fmt(M.rq || 0)}/${G.fmt(q)})`);
  return `${what} needs ${miss.join(' and ')}.`; }
// Auto-Rank perk: rank up as long as you can afford it (not prestige: that one is your call)
function autoRank(s) {
  const p = s.p, M = p.mine; if (!G.prisonLv(p, 'autorank')) return; let n = 0;
  while (M.rank < 25 && G.rankReady(M) && n < 26) { const c = G.rankCost(M.rank, M.prestige); M.rq -= G.rankQuota(M.rank, M.prestige); M.shards -= c; M.rank++; n++; if (M.rank % 5 === 0) giveKey(p, 'mine'); bump(p, 'rankUps'); bump(p, 'shardsSpent', c); }
  if (n) { toast(s, `🔁 Auto-Rank: up ${n} rank${n > 1 ? 's' : ''} to ${G.RANKS[M.rank]} (${G.mineTheme(M.rank).name} Mine)`, 'good'); if (s.inMine) resetMine(s); else setMine(p, newMineBlocks(M.rank, G.mineSize(M))); send(s, meState(s)); }
}
const mineHandlers = {
  enterMine(s) {
    s.inMine = true; s.view = null; leaveWorldGrid(s); s.chunk = null; ensureContracts(s.p.mine);
    { const now = Date.now(), [a, b] = G.RUSH.gap(s.p.mine); if (!s.rushNext || s.rushNext < now) s.rushNext = now + (a * 0.5 + Math.random() * (b - a) * 0.5) * 1000; if (s.p.mine.rushTok > 0) { s.p.mine.rushTok--; setTimeout(() => s.inMine && startRush(s, Date.now()), 1500); } }
    { const b0 = mineBlocks(s.p); s.mo = 0; prison.nextTarget(s, b0, MW_ >> 1, G.MINE.H - 1, MD_ >> 1); }
    send(s, { t: 'mineState', blocks: s.p.mine.blocks, enter: true }); send(s, meState(s));
  },
  leaveMine(s) {
    if (!s.inMine) return;
    s.inMine = false; storeMine(s.p);
    const sp = homeSpawn(s.p); s.f = 0; s.towerId = null; send(s, { t: 'tp', x: sp.x, y: sp.y, f: 0, leftMine: true }); s.chunk = null; setPos(s, sp.x, sp.y); send(s, meState(s));
  },
  mine(s, m) {
    if (!s.inMine) return;
    const p = s.p, M = p.mine, b = mineBlocks(p), x = m.x | 0, y = m.y | 0, z = m.z | 0, now = Date.now();
    if (x < 0 || y < 0 || z < 0 || x >= MW_ || y >= G.MINE.H || z >= MD_) return;
    const id = b[MI(x, y, z)]; if (!id || !exposed(b, x, y, z)) return;
    const rush = s.rushUntil > now; if (!rush && s.rushNext && now >= s.rushNext) startRush(s, now);
    if (now - (s.mineLast || 0) < G.breakTime(id, M.ench.efficiency, p.pick, G.pmSpeed(p) * prison.speedMult(s) * (s.rushUntil > now ? G.RUSH.speed : 1)) * 1000 * 0.7) return;
    const sh0 = M.shards;
    if (!G.prisonLv(p, 'autosell') && bpCount(M) >= bpCap(M)) return err(s, '🎒 Backpack full! Sell at the chest or buy a bigger backpack.');
    const broken = [[x, y, z]], fx = {}, mo = prison.momentum(s, b, x, y, z, now);   /* 🎯 was it the target? */
    const lv = (k) => M.ench[k] || 0, roll = (k) => lv(k) && Math.random() < G.ENCHANTS[k].proc * lv(k) * (1 + 0.05 * G.prisonLv(p, 'strikes')), inb = (a, c) => a >= 0 && c >= 0 && a < MW_ && c < MD_;
    if (M.ench.explosive && Math.random() < 0.04 * M.ench.explosive) {
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, nz = z + dz; if ((dx || dz) && inb(nx, nz) && b[MI(nx, y, nz)]) broken.push([nx, y, nz]);
      }
    }
    // proc enchants: the biggest one that fires wins the effect
    if (roll('meteor')) { fx.proc = 'meteor'; sphereBlocks(b, x, y, z, 4.5, broken); }
    else if (roll('quake')) { fx.proc = 'quake'; const qr = 4 + 0.3 * (M.ench.quake || 0); for (let zz = 0; zz < MD_; zz++) for (let xx = 0; xx < MW_; xx++) if ((xx !== x || zz !== z) && (xx - x) ** 2 + (zz - z) ** 2 <= qr * qr && b[MI(xx, y, zz)]) broken.push([xx, y, zz]); }
    else if (roll('beam')) { fx.proc = 'beam'; for (let i = 0; i < MW_; i++) if (i !== x && b[MI(i, y, z)]) broken.push([i, y, z]); for (let i = 0; i < MD_; i++) if (i !== z && b[MI(x, y, i)]) broken.push([x, y, i]); }
    if (roll('pouch')) { const v = Math.round(G.rankCost(M.rank, M.prestige) / G.MINE_PACE * (0.03 + Math.random() * 0.05) * (1 + 0.25 * G.prisonLv(p, 'crystal'))); M.shards += v; bump(p, 'shardsEarned', v); bump(p, 'pouches'); fx.pouch = v; }
    if (lv('keysmith') && Math.random() < G.ENCHANTS.keysmith.proc * lv('keysmith') * (1 + 0.05 * G.prisonLv(p, 'strikes')) * prison.keyMult(p) && mineKeyOk(s)) { giveKey(p, 'mine'); bump(p, 'keysmithKeys'); fx.key = 1; }
    if (fx.proc) bump(p, 'proc_' + fx.proc);
    // combo: quick successive breaks multiply block drops
    s.combo = now - (s.comboAt || 0) < G.COMBO.window(lv('frenzy')) * 1000 ? (s.combo || 0) + (event && event.type === 'frenzy' ? 2 : 1) : 1; s.comboAt = now; bumpMax(p, 'bestCombo', s.combo);
    const cm = G.comboMult(s.combo, lv('frenzy') + 0.5 * G.prisonLv(p, 'combo'));
    fx.art = prison.strike(s, b, broken, mo.onTarget, now);
    weekly.add(p,1,1,now);
    const r = breakBlocks(s, b, broken, cm * mo.mult * (s.rushUntil > now ? G.RUSH.drops : 1), fx.art !== undefined);
    s.mineLast = now; prison.nextTarget(s, b, x, y, z);
    { const rich = broken.filter(([bx, by, bz]) => true).length; contractProg(s, 'blocks', rich); if (s.rushUntil > now) contractProg(s, 'rush', rich); contractProg(s, 'combo', s.combo, true); if (fx.proc || fx.pouch || fx.key) contractProg(s, 'procs', 1); if (r.lucky) contractProg(s, 'lucky', 1);
      contractProg(s, 'deep', broken.filter(([, by]) => by < 8).length); contractProg(s, 'rich', r.rich || 0); if (M.shards > sh0) contractProg(s, 'shards', M.shards - sh0); }
    send(s, { t: 'mineHit', broken, earned: r.earned, boom: broken.length > 1, lucky: r.lucky, combo: s.combo, cm, ...fx, tnt: r.tnt.length ? r.tnt : undefined, crystal: r.crystal || undefined, treasure: r.treasure || undefined, tkey: r.key || undefined, mo: s.mo || 0, moT: s.moT, mohit: mo.hit || undefined, mana: Math.floor(prison.manaOf(p, now)) });
    autoRank(s);
    let left = 0; for (const v of b) if (v) left++;
    if (left / b.length < 1 - G.MINE.resetAt) { storeMine(p); setTimeout(() => { if (s.inMine && !s.cleaned) { resetMine(s); toast(s, '⛏️ Mine reset!', 'good'); } }, 1500); }
  },
  /* ☢️ Nuke (Token enchant): spend Mana to blow up a sphere around the block you aim at. m = { x, y, z } */
  nuke(s, m) {
    if (!s.inMine || !m) return; const p = s.p, M = p.mine, PR = prison.P; if (!PR.tLv(M, 'nuke')) return err(s, '☢️ Unlock the Nuke enchant first (Workshop → 🎟️ Tokens).');
    const now = Date.now(), mana = prison.manaOf(p, now); if (mana < PR.NUKE_COST) return err(s, `🔮 Not enough Mana (${Math.floor(mana)}/${PR.NUKE_COST}). It refills over time and with every 🎯 target you hit.`);
    const b = mineBlocks(p), x = m.x | 0, y = m.y | 0, z = m.z | 0; if (x < 0 || y < 0 || z < 0 || x >= MW_ || y >= G.MINE.H || z >= MD_ || !b[MI(x, y, z)]) return err(s, 'Aim at a block, then press N.');
    if (!G.prisonLv(p, 'autosell') && bpCount(M) >= bpCap(M)) return err(s, '🎒 Backpack full! Sell at the chest first.');
    prison.setMana(p, mana - PR.NUKE_COST, now);
    const broken = sphereBlocks(b, x, y, z, PR.nukeRadius(M), [[x, y, z]]), sh0 = M.shards, r = breakBlocks(s, b, broken, 1); bump(p, 'nukes');
    contractProg(s, 'blocks', broken.length); contractProg(s, 'procs', 1); if (M.shards > sh0) contractProg(s, 'shards', M.shards - sh0);
    if (s.moT && !b[MI(...s.moT)]) prison.nextTarget(s, b, x, y, z);
    send(s, { t: 'mineHit', broken, at: [x, y, z], earned: r.earned, boom: true, proc: 'nuke', lucky: r.lucky, tnt: r.tnt.length ? r.tnt : undefined, crystal: r.crystal || undefined, treasure: r.treasure || undefined, mo: s.mo || 0, moT: s.moT, mana: Math.floor(prison.manaOf(p, now)) });
    autoRank(s);
    let left = 0; for (const q of b) if (q) left++;
    if (left / b.length < 1 - G.MINE.resetAt) { storeMine(p); setTimeout(() => { if (s.inMine && !s.cleaned) { resetMine(s); toast(s, '⛏️ Mine reset!', 'good'); } }, 1500); }
  },
  mineSell(s) {
    const p = s.p, M = p.mine; let total = 0; const full = Object.values(M.bp).reduce((a, n) => a + n, 0) >= bpCap(M) * G.BACKPACK.bulkAt;
    for (const [id, n] of Object.entries(M.bp)) total += sellBlock(s, +id, n);
    if (full && total > 0) { const b = total * G.BACKPACK.bulk; M.shards += b; bump(p, 'shardsEarned', b); total += b; }   /* 📦 Bulk Sale */
    M.bp = {}; if (total > 0) { bump(p, 'backpackSales'); contractProg(s, 'shards', total); } send(s, meState(s));
    if (total > 0) toast(s, `💠 Sold your backpack for ${G.fmt(total)} Shards${full ? ' (📦 Bulk Sale +25%)' : ''}`, 'good');
  },
  // as many ranks as you can afford in one go
  rankupMax(s) {
    const p = s.p, M = p.mine; let n = 0, spent = 0;
    while (M.rank < 25 && G.rankReady(M)) { const c = G.rankCost(M.rank, M.prestige); M.rq -= G.rankQuota(M.rank, M.prestige); M.shards -= c; spent += c; M.rank++; n++; if (M.rank % 5 === 0) giveKey(p, 'mine'); bump(p, 'rankUps'); bump(p, 'shardsSpent', c); }
    if (!n) return err(s, M.rank >= 25 ? 'Rank Z! Prestige to go again.' : rankNeed(M));
    if (s.inMine) resetMine(s); else setMine(p, newMineBlocks(M.rank, G.mineSize(M)));
    send(s, meState(s)); sfxTo(s, 'level'); toast(s, `⬆️ Up ${n} rank${n > 1 ? 's' : ''} to ${G.RANKS[M.rank]} for 💠 ${G.fmt(spent)}: welcome to the ${G.mineTheme(M.rank).name} Mine! +${n} ⛏️ Miner's key${n > 1 ? 's' : ''}`, 'good');
  },
  rankup(s) {
    const p = s.p, M = p.mine; if (M.rank >= 25) return err(s, 'Max rank! Prestige to go again.');
    const c = G.rankCost(M.rank, M.prestige); if (!G.rankReady(M)) return err(s, rankNeed(M));
    M.rq -= G.rankQuota(M.rank, M.prestige); M.shards -= c; M.rank++; const gotKey = M.rank % 5 === 0; if (gotKey) giveKey(p, 'mine'); bump(p, 'rankUps'); bump(p, 'shardsSpent', c); send(s, meState(s)); toast(s, `⬆️ Ranked up to ${G.RANKS[M.rank]}! Better blocks in your mine, your tower now sells for +${Math.round((G.masteryMult(M) - 1) * 100)}% (Mine Mastery)${gotKey ? ", and +1 ⛏️ Miner's key" : ''}. New mine: ${G.mineTheme(M.rank).name} with lots of ${G.BLOCKS[G.mineTheme(M.rank).ore].name}!`, 'good');
    if (s.inMine) resetMine(s); else setMine(p, newMineBlocks(M.rank, G.mineSize(M)));
    if (M.rank === 25) sysChat(`⛏️ ${p.name} reached mine rank Z!`, 'rare');
  },
  prestige(s) {
    const p = s.p, M = p.mine; if (M.rank < 25) return err(s, 'Reach rank Z first.');
    const c = G.prestigeCost(M.prestige); if (!G.rankReady(M)) return err(s, rankNeed(M));
    const tk = 1 + (Math.random() < 0.1 * G.prisonLv(p, 'press') ? 1 : 0);
    M.rq -= G.rankQuota(M.rank, M.prestige); M.shards -= c; M.rank = Math.min(24, G.prisonLv(p, 'headstart')); M.prestige++;   /* user 2026-11-24: prestige only costs its price again (leftover Shards stay); the ⛏️ rank quota (G.rankQuota) paces it instead */ M.ptok = (M.ptok || 0) + tk; bump(p, 'shardsSpent', c); send(s, meState(s));
    if (s.inMine) resetMine(s); else setMine(p, newMineBlocks(M.rank, G.mineSize(M)));
    const mk = M.prestige % 10 === 0 ? 4 : M.prestige % 5 === 0 ? 2 : 1; giveKey(p, 'mine', mk);
    if (M.prestige <= 3 || M.prestige % 10 === 0) sysChat(`🌟 ${p.name} prestiged their mine to P${M.prestige} (${G.prestigeTier(M.prestige)})!`, 'rare');
    toast(s, `🎁 Prestige reward: +${mk} ⛏️ Miner's key${mk > 1 ? 's' : ''}`, 'good');
    toast(s, `🌟 Prestige ${M.prestige}! Mine Mastery keeps growing: your tower sells for +${Math.round((G.masteryMult(M) - 1) * 100)}%. +${tk} 🔶 Prison Token${tk > 1 ? 's (Token Press!)' : ''} (Perks, K → Prison).`, 'good');
  },
  // 🔥 Basement perk, paid in Boss Cores
  buyBsmPerk(s, m) {
    const d = G.BSM_SHOP.find((x) => x.id === (m && m.id)), b = s.p.bsm; if (!d) return;
    const l = G.bsmLv(b, d.id); if (l >= d.max) return err(s, 'Maxed!');
    const c = d.cost(l); if ((b.cores || 0) < c) return err(s, `${d.name} costs 🔥 ${c} Boss Core${c > 1 ? 's' : ''}. You get 5 for every new 5-floor record (B5, B10, B15...).`);
    b.cores -= c; b.cshop[d.id] = l + 1;
    if (d.id === 'armor' && s.bsm) { const mx = G.bsmMaxHp(b); s.bsm.hp += mx - s.bsm.max; s.bsm.max = mx; }
    send(s, meState(s)); sfxTo(s, 'upgrade'); toast(s, `${d.icon} ${d.name} → level ${l + 1}/${d.max}`, 'good');
  },
  // Prison Prestige Shop perk, paid in Prison Tokens
  buyPrisonPerk(s, m) {
    const d = G.PRISON_SHOP.find((x) => x.id === (m && m.id)), M = s.p.mine; if (!d) return;
    const l = G.prisonLv(s.p, d.id); if (l >= d.max) return err(s, 'You already own that.');
    const c = d.cost(l); if ((M.ptok || 0) < c) return err(s, `${d.name} costs 🔶 ${c} Prison Token${c > 1 ? 's' : ''}. You earn one each time you prestige your mine (rank Z → P).`);
    M.ptok -= c; M.pshop[d.id] = l + 1; send(s, meState(s)); sfxTo(s, 'upgrade'); toast(s, d.max > 1 ? `${d.icon} ${d.name} → level ${l + 1}/${d.max}` : `${d.icon} ${d.name} unlocked!`, 'good');
  },
  enchant(s, m) {
    const e = G.ENCHANTS[m.key], M = s.p.mine; if (!e) return;
    if (e.prestige && (M.prestige || 0) < e.prestige) return err(s, `${e.icon} ${e.name} unlocks at mine Prestige ${e.prestige}.`);
    const l = M.ench[m.key] || 0; if (l >= G.enchMax(s.p, m.key)) return err(s, 'Maxed!');
    const c = e.cost(l); if (M.shards < c) return err(s, `Need 💠 ${G.fmt(c)} Shards.`);
    M.shards -= c; M.ench[m.key] = l + 1; bump(s.p, 'enchantsBought'); bump(s.p, 'shardsSpent', c); send(s, meState(s)); toast(s, `${e.icon} ${e.name} ${l + 1}!`, 'good');
  },
  buyPick(s) {
    const p = s.p, next = p.pick + 1, def = G.PICKAXES[next]; if (!def) return err(s, 'You already wield the best pickaxe!');
    if (G.skillLevel(p.mine.xp) < (def.lvl || 0)) return err(s, `The ${def.name} needs Mining level ${def.lvl}.`);
    if (def.pr && (p.mine.prestige || 0) < def.pr) return err(s, `The ${def.name} needs mine Prestige ${def.pr}.`);
    const pc = G.pickCost(def); if (p.mine.shards < pc) return err(s, `${def.name} costs 💠 ${G.fmt(pc)} Shards.`);
    p.mine.shards -= pc; p.pick = next; send(s, meState(s)); toast(s, `⛏️ Equipped the ${def.name}! (x${def.speed} speed)`, 'good');
    if (next >= 5) sysChat(`⛏️ ${p.name} forged a ${def.name}!`, 'rare');
  },
  mineExpand(s) {
    const p = s.p, M = p.mine, l = M.size || 0; if (l >= G.MINE.expandMax) return err(s, 'Your mine is as big as it gets!');
    const c = G.mineExpandCost(l, M.prestige); if (M.shards < c) return err(s, `Mine Expansion costs 💠 ${G.fmt(c)} Shards.`);
    M.shards -= c; M.size = l + 1; bump(p, 'shardsSpent', c); bump(p, 'mineExpansions');
    mineBufs.delete(p.id); useMine(p); setMine(p, newMineBlocks(M.rank, G.mineSize(M)));   /* a fresh, bigger mine */
    send(s, meState(s)); sfxTo(s, 'upgrade'); toast(s, `⛏️ Mine expanded to ${G.mineSize(M)} × ${G.mineSize(M)} blocks!`, 'good');
  },
  backpack(s) {
    const M = s.p.mine, l = M.bpLvl || 0; if (l >= G.BACKPACK.max) return err(s, 'Maxed!');
    const c = G.BACKPACK.cost(l); if (M.shards < c) return err(s, `Need 💠 ${G.fmt(c)} Shards.`);
    M.shards -= c; M.bpLvl = l + 1; bump(s.p, 'backpackUpgrades'); bump(s.p, 'shardsSpent', c); send(s, meState(s)); toast(s, '🎒 Backpack upgraded!', 'good');
  },
};

// ===================== World handlers =====================
// Where is this walker allowed to stand? Fences/vault are solid; tower walls only open at the front door.
function solidAt(wx, wy, s, f = 0) {
  const x = Math.floor(wx), y = Math.floor(wy), p = ownerOfTile(x, y); if (!p) return false;
  const b = baseOf(p);
  if (f === 0 && G.inVault(b.vault, x, y)) return true;
  return false;
}
function wallBlocked(s, ax, ay, bx, by) {
  if (s.f > 0) { const tp = db.players[s.towerId]; return !tp || !G.inFoot(G.footOf(tp.home), bx, by); }
  const p = ownerOfTile(Math.floor(bx), Math.floor(by)) || ownerOfTile(Math.floor(ax), Math.floor(ay));
  return (!!p && G.wallBlocks(G.footOf(p.home), 0, ax, ay, bx, by)) || raid.blocks(s, ax, ay, bx, by);   /* 🚪 laser doors */
}
function tpTo(s, x, y, f = 0, extra) { if (typeof raid !== 'undefined' && raid.dropCarry) raid.dropCarry(s, 'tp'); s.f = f; if (!f) s.towerId = null; send(s, { t: 'tp', x, y, f, ...extra }); setPos(s, x, y); }
// Upgrades and new lines are bought at the in-world consoles: you must stand in your tower on that floor,
// unless you own the 📋 Lines Menu perk (Prestige Shop).
const REMOTE_ERR = 'Use the console on that floor of your tower (or unlock the 📋 Lines Menu in the Prestige Shop).';
/* "Upgrade everything" also fills empty floors: buys lines on every built floor that has none yet (floors = which floors may be
   filled), always the cheapest next line among them, as far as cash goes. Returns { n, spent, floors } */
function fillEmptyFloors(s, floors) {
  const p = s.p, F = G.footOf(p.home), want = new Map(); let n = 0, spent = 0;
  for (const f of floors) if (f >= 0 && f < p.floors && remoteOk(s, f)) { const u = G.usedSlots(p.machines, F, f); if (!u.size) want.set(f, u); }
  for (;;) {
    let best = null, bc = Infinity; for (const [f, u] of want) { if (u.size >= G.LINES.PER_FLOOR) continue; const c = G.lineCost(G.absF(p.asc, f), u.size); if (c < bc) { bc = c; best = f; } }
    if (best === null || p.cash < bc) break; const u = want.get(best); let placed = false;
    for (let slot = 0; slot < G.LINES.PER_FLOOR && !placed; slot++) { if (u.has(slot)) continue; const parts = newLine(p, F, best, slot); if (parts.some((q) => baseOf(p).grid.has(K3(q.x, q.y, best)))) continue;
      p.cash -= bc; spent += bc; p.machines.push(...parts); shinyParts(p, parts); u.add(slot); n++; placed = true; bump(p, 'linesBought'); bump(p, 'cashSpent', bc); }
    if (!placed) want.delete(best);
  }
  return { n, spent, floors: [...want.keys()].filter((f) => want.get(f).size > 0).length };
}
/* "Upgrade everything" also adds every line's missing Ore Upgraders (2 per line), cheapest first, as far as cash goes. Returns { n, spent } */
function addUpgradersAll(s, floors) {
  const p = s.p, F = G.footOf(p.home), todo = []; let n = 0, spent = 0;
  for (const f of floors) { if (f < 0 || f >= p.floors || !remoteOk(s, f)) continue;
    for (const slot of G.usedSlots(p.machines, F, f)) { const S0 = G.LINE_SLOTS[slot]; if (!S0) continue; const y = F.y0 + S0.row, x0 = F.x0 + S0.x0;
      const ms = p.machines.filter((q) => (q.f || 0) === f && q.y === y && q.x >= x0 && q.x < x0 + G.LINES.LEN), at = (i) => ms.find((q) => q.x === x0 + i);
      const belts = G.LINES.UPG_AT.filter((i) => at(i) && at(i).k === 'belt').map(at), have = ms.filter((q) => q.k === 'upgrader').length;
      if (belts.length) todo.push({ f, slot, belts, have }); } }
  for (;;) {
    let best = null, bc = Infinity; for (const L of todo) { if (!L.belts.length) continue; const c = G.addonCost(G.absF(p.asc, L.f) + L.slot / 10, L.have); if (c < bc) { bc = c; best = L; } }
    if (!best || p.cash < bc) break; const b = best.belts.shift(); p.cash -= bc; spent += bc; best.have++; n++;
    p.machines.splice(p.machines.indexOf(b), 1, { k: 'upgrader', x: b.x, y: b.y, d: 0, f: best.f }); bump(p, 'upgradersAdded'); bump(p, 'cashSpent', bc);
  }
  return { n, spent };
}
function remoteOk(s, f) {
  const p = s.p; if (G.shopLv(p, 'linesMenu')) return true;
  if (s.inMine || (s.f || 0) !== f || (f > 0 && s.towerId !== p.id)) return false;
  return G.inFoot(G.footOf(p.home), s.x, s.y);
}
const floorPrice = G.floorPrice;
// 🤖 Line Robot perk: buys the next line on your highest floor as soon as you can afford it
function lineRobot() {
  for (const s of sessions.values()) {
    const p = s.p; if (!G.shopLv(p, 'robot') || padPlayer(p)) continue;
    const f = p.floors - 1, F = G.footOf(p.home), used = G.usedSlots(p.machines, F, f); if (used.size >= G.LINES.PER_FLOOR) continue;
    const cost = G.lineCost(G.absF(p.asc, f), used.size); if (p.cash < cost) continue;
    let slot = 0; while (used.has(slot)) slot++;
    p.cash -= cost; { const nl = newLine(p, F, f, slot); p.machines.push(...nl); shinyParts(p, nl); } baseChanged(p, p.claims); send(s, meState(s));
    toast(s, `🤖 Line Robot bought line ${used.size + 1} on floor ${f + 1} for $${G.fmt(cost)}`, 'good');
  }
}
// What other players need to draw your tower's cosmetics
const atCore = (s) => { if (s.inMine || s.f) return false; const c = G.vaultOf(s.p.home); return dist(s.x, s.y, c.cx, c.cy) <= G.CORE.reach; };
const findMachine = (p, m) => p.machines.find((q) => q.x === Math.floor(+m.x) && q.y === Math.floor(+m.y) && (q.f || 0) === (m.f | 0));

// ===================== THE BASEMENT =====================
// Basement 2.0 (2026-11-22): ten zones with their own enemies and a unique boss each (shared/game.js BSM_ZONES / ENEMIES),
// telegraphed attacks (r.tels: circles, lines, rings you jump, sweeping beams), floor hazards and puddles, gun effects
// (burn, freeze, ramp, homing rockets, bouncing saws, cluster bomblets), gun kill tiers and variants, boss replays.
const ENEMY_IDS = Object.keys(G.ENEMIES);
const r2 = (v) => Math.round(v * 100) / 100;
const bsmClampX = (r, v, m = 1) => Math.max(m, Math.min(r.W - m, v)), bsmClampY = (r, v, m = 1) => Math.max(m, Math.min(r.D - m, v));   /* r = the run: rooms differ in size */
function bsmHasGun(s, id) { return Object.hasOwn(s.p.bsm.guns, id); }
function bsmGunLv(s, id) { return s.p.bsm.guns[id]; }
function bsmView(s) {
  const b = s.p.bsm, r = s.bsm;
  ensureBounties(s.p);
  return { scrap: Math.floor(b.scrap), cur: b.cur, xp: Math.floor(b.xp), best: b.best, guns: b.guns, gun: b.gun, perks: b.perks, cshop: b.cshop, cores: b.cores || 0, kills: b.kills, bt: b.bt, earned: Math.floor(b.earned),
    gk: b.gk, gv: b.gv, vars: b.vars, bty: b.bty, pap: r && r.pap ? r.pap : {},
    run: r ? { depth: r.depth, hp: Math.ceil(r.hp), max: r.max, clear: r.clear, replay: !!r.replay, chain: !!r.chain, left: r.ents.length + r.waves.reduce((a, w) => a + w.length, 0) } : null };
}
function ensureBounties(p) {
  const b = p.bsm, d = today(); if (b.bty && b.bty.d === d && !b.bty.list.some((q) => q.type && !G.ENEMIES[q.type])) return;   /* old enemy types (Basement 1.0) can't be hunted any more: new list */
  let h = 0; for (const c of d) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const pool = G.BOUNTY_KINDS.map((x, i) => i), list = [];
  while (list.length < 3) { h = (h * 1103515245 + 12345) >>> 0; const i = pool.splice(h % pool.length, 1)[0]; const k = G.BOUNTY_KINDS[i]; list.push({ ...k, n: k.k === 'scrap' ? G.bountyReward(b.best) * 6 : k.n, prog: 0, done: false }); }
  b.bty = { d, list, bonus: !!(b.bty && b.bty.d === d && b.bty.bonus) };
}
function bountyProg(s, k, type, amt = 1) {
  const p = s.p, b = p.bsm; ensureBounties(p);
  for (const q of b.bty.list) {
    if (q.done || q.k !== k || (q.type && q.type !== type)) continue;
    q.prog = Math.min(q.n, q.prog + amt);
    if (q.prog >= q.n) {
      q.done = true; const pay = G.bountyReward(b.best) * 3; b.scrap += pay; b.earned += pay; bump(p, 'bsmBounties'); giveKey(p, 'bsm');
      toast(s, `📜 Bounty done: ${G.bountyText(q)}! +🔩 ${G.fmt(pay)} Scrap and a Scrap Crate key`, 'good');
      if (!b.bty.bonus && b.bty.list.every((x) => x.done)) { b.bty.bonus = true; giveKey(p, 'rare'); toast(s, '📜 All three Bounties done today: +1 💎 Rare key!', 'good'); }
    }
  }
}
// replay = a boss fight you already won (Armory → Floors): your saved floor stays where it was, the hatch takes you back to it
function bsmStartFloor(s, d, replay = false, autoChain = false) {
  const r = s.bsm, b = s.p.bsm, plan = G.bsmFloorPlan(d), R = plan.room; if (!replay) b.cur = d;
  const far = R.cells.filter((c) => c[1] < R.D * 0.62 && Math.hypot(c[0] - R.spawn[0], c[1] - R.spawn[1]) > 8);
  r.serial = (r.serial || 0) + 1; Object.assign(r, { z: 0, depth: d, ents: [], bolts: [], nades: [], pj: [], tels: [], rings: [], sweeps: [], pools: [], emit: [], later: [], spawnQ: [], drops: [], nextAt: 0,
    waves: plan.waves, waveAt: autoChain ? Date.now() + 900 : Date.now() + 45000, hold: !autoChain, clear: false, hitFloor: false,
    x: R.spawn[0], y: R.spawn[1], room: R, W: R.W, D: R.D, spawn: R.spawn, hatch: R.hatch, lay: R.lay ?? -1, obs: R.obs, haz: R.haz || [], spawnCells: far.length > 20 ? far : R.cells, hazAt: 0, mod: plan.mod || null, elite: !!plan.elite, zone: plan.zone || 0, boss: plan.boss || null, replay: !!replay, pullUntil: 0, pullStr: 0, ramp: null });
  { const [tx, ty] = G.bsmPush(bsmClampX(r, R.spawn[0] + 1.5), bsmClampY(r, R.spawn[1]), 0.45, R.obs, 0.2); r.turret = { x: tx, y: ty, nextAt: 0 }; }
  send(s, { t: 'bsmFloor', d, boss: plan.boss || null, room: { W: R.W, D: R.D, obs: R.obs, haz: R.haz, name: R.name, pap: R.pap }, mod: r.mod, x: r.x, y: r.y, zone: r.zone, replay: r.replay, back: b.cur || 1, auto: !!autoChain, chain: !!r.chain }); send(s, meState(s));
}
function bsmRelease(s) { const r = s.bsm; if (!r || !r.hold) return; r.hold = false; r.waveAt = Math.min(r.waveAt || Infinity, Date.now() + 1200); send(s, { t: 'bsmGo' }); }   /* the floor starts */
function bsmSpawnWave(s) {
  const r = s.bsm, wave = r.waves.shift(); r.waveAt = 0; if (!wave) return;
  const M = r.mod && G.BSM_MODS[r.mod], eliteAt = r.elite && !r.waves.length ? Math.floor(Math.random() * wave.length) : -1;
  wave.forEach((k, i) => bsmSpawn(s, k, null, null, i === eliteAt, (M && M.hp) || 1));
  if (eliteAt >= 0) r.elite = false;
}
function bsmSpawn(s, k, x, y, elite = false, hpMul = 1, extra = null) {
  const r = s.bsm, W = r.W, E = G.ENEMIES[k], now = Date.now(), loop = G.bsmLoop(r.depth);
  const hp = E.hp * G.bsmHpMult(r.depth) * (E.boss ? (1 + 0.15 * Math.floor(r.depth / 10)) * (1 + 0.5 * loop) : hpMul) * (elite ? 4 : 1);
  if (x === null) { if (E.boss) [x, y] = G.bsmFreeSpot(r.room, W / 2, Math.min(7, r.D * 0.3), E.r + 0.3) || r.hatch.map((v, j) => v + j * 4);
    else for (let i = 0; i < 14; i++) { [x, y] = r.spawnCells[Math.floor(Math.random() * r.spawnCells.length)]; if (!G.bsmPush(x, y, E.r, r.obs, E.h[0]).some((v, j) => Math.abs(v - (j ? y : x)) > 1e-6) && (!E.still || !G.bsmHazAt(x, y, r.haz))) break; } }
  else [x, y] = G.bsmPush(bsmClampX(r, x, E.r + 0.5), bsmClampY(r, y, E.r + 0.5), E.r, r.obs, E.h[0]);
  const e = { id: ++r.nid, k, x, y, hp, max: hp, cd: now + 900, shotAt: now + 1200 + Math.random() * 1500, ph: Math.random() * 6, fa: Math.atan2(r.x - x, r.y - y), side: Math.random() < 0.5 ? -1 : 1, el: elite ? 1 : 0, nx: {}, busy: 0 };
  for (const t of ['leap', 'lob', 'charge', 'beam', 'blink', 'burrow', 'heal', 'trail']) if (E[t]) e.nx[t] = now + 1600 + Math.random() * (E[t].every || 3000) * 0.7;
  if (E.boss) { e.bp = 0; e.patAt = now + 2400; }
  if (extra) Object.assign(e, extra);
  r.ents.push(e); return e;
}
// ---- telegraphed attacks: the client draws them (red circles / lanes / rings / beams), the server resolves them when the time is up
function bsmTel(s, o) {
  const r = s.bsm; r.tid = (r.tid || 0) + 1; o.id = r.tid; o.at = Date.now() + o.ms; r.tels.push(o);
  const out = { t: 'bsmTel', k: o.k, id: o.id, x: r2(o.x), y: r2(o.y), ms: o.ms };
  for (const f of ['r', 'w', 'eid', 'a0', 'av', 'len', 'beams', 'dur', 'v', 'max', 'kind']) if (o[f] !== undefined) out[f] = typeof o[f] === 'number' ? r2(o[f]) : o[f];
  if (o.x2 !== undefined) { out.x2 = r2(o.x2); out.y2 = r2(o.y2); }
  send(s, out); return o;
}
function bsmPool(s, x, y, rad, ms, dps, c) {
  const r = s.bsm, now = Date.now(); if (r.pools.length >= 24) r.pools.shift();
  r.pools.push({ x, y, r: rad, until: now + ms, arm: now + 500, dps, c }); send(s, { t: 'bsmPool', x: r2(x), y: r2(y), r: rad, ms, c });
}
function bsmBolt(s, x, y, a, bs, dmg, c, extra) {
  const r = s.bsm; if (r.bolts.length > 160 || G.bsmInObs(x, y, r.obs, 1.1)) return;
  r.bolts.push({ x, y, vx: Math.cos(a) * bs, vy: Math.sin(a) * bs, dmg, ttl: 4.5, c: c || 0, ...(extra || {}) });
}
// a lane from the enemy towards you; when it resolves the enemy dashes down it
function bsmCharge(s, e, C, dmg, now) {
  const r = s.bsm, a = Math.atan2(r.y - e.y, r.x - e.x); let L = C.len;
  for (const t of [C.len, C.len * 0.75, C.len * 0.5]) { L = t; const x2 = e.x + Math.cos(a) * t, y2 = e.y + Math.sin(a) * t; if (x2 > 0.8 && y2 > 0.8 && x2 < r.W - 0.8 && y2 < r.D - 0.8) break; }
  const x2 = bsmClampX(r, e.x + Math.cos(a) * L), y2 = bsmClampY(r, e.y + Math.sin(a) * L);
  e.busy = now + C.warn + (Math.hypot(x2 - e.x, y2 - e.y) / C.speed) * 1000 + 300;
  bsmTel(s, { k: 'line', kind: 'charge', x: e.x, y: e.y, x2, y2, w: C.w, ms: C.warn, dmg, speed: C.speed, eid: e.id, trail: C.trail });
}
// when a telegraph's time is up
function bsmTelHit(s, o, now) {
  const r = s.bsm, B = G.BSM, e = o.eid ? r.ents.find((x) => x.id === o.eid && x.hp > 0) : null;
  if (o.k === 'circle') {
    if ((o.kind === 'leap' || o.kind === 'blink' || o.kind === 'burrow') && !e) return;   /* it died before it landed */
    if (e && (o.kind === 'leap' || o.kind === 'blink' || o.kind === 'burrow')) { const E = G.ENEMIES[e.k]; [e.x, e.y] = G.bsmPush(bsmClampX(r, o.x, E.r + 0.5), bsmClampY(r, o.y, E.r + 0.5), E.r, r.obs, E.h[0]); e.px = e.x; e.py = e.y; e.under = false; e.busy = now + 450; e.cd = now + 350; e.dash = null; }
    if (o.dmg && Math.hypot(r.x - o.x, r.y - o.y) < o.r + B.playerR && (r.z || 0) < 2.2) bsmHurt(s, o.dmg, now);
    if (o.pool && r.serial === o.ser) bsmPool(s, o.x, o.y, o.pool.r, o.pool.ms, o.pool.dps, o.pool.c);
    if (o.kind !== 'blink') send(s, { t: 'bsmFx', k: 'slam', x: r2(o.x), y: r2(o.y), r: o.r });
  } else if (o.k === 'line') {
    if (o.kind === 'charge') { if (e) { const dx = o.x2 - e.x, dy = o.y2 - e.y, L = Math.hypot(dx, dy) || 1; e.dash = { vx: (dx / L) * o.speed, vy: (dy / L) * o.speed, until: now + (L / o.speed) * 1000, dmg: o.dmg, trail: o.trail, tAt: 0 }; e.busy = Math.max(e.busy || 0, e.dash.until + 300); } return; }
    const dx = o.x2 - o.x, dy = o.y2 - o.y, L2 = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((r.x - o.x) * dx + (r.y - o.y) * dy) / L2)), px = o.x + dx * u, py = o.y + dy * u;
    let ex, ey; { let tb = 1; for (const ob of r.obs) if (ob[4] > 1.1) { const h = G.bsmRayBox(o.x, o.y, dx, dy, ob); if (h && h[0] < tb) tb = h[0]; } ex = o.x + dx * tb; ey = o.y + dy * tb; if (u <= tb && Math.hypot(r.x - px, r.y - py) < o.w / 2 + B.playerR && (r.z || 0) < 2.2) bsmHurt(s, o.dmg, now); }
    send(s, { t: 'bsmFx', k: 'beam', x: r2(o.x), y: r2(o.y), x2: r2(ex), y2: r2(ey) });
  } else if (o.k === 'ring') r.rings.push({ x: o.x, y: o.y, R: 0.4, v: o.v, max: o.max, dmg: o.dmg, slow: o.slow, hit: false });
  else if (o.k === 'sweep') r.sweeps.push({ x: o.x, y: o.y, a0: o.a0, av: o.av, a: o.a0, len: o.len, w: o.w, beams: o.beams || 1, t0: now, until: now + o.dur, dmg: o.dmg, hitAt: 0 });
}
// one boss move (shared/game.js ENEMIES[boss].boss.phases[].pats)
function bsmBossPat(s, e, E, P, now) {
  const r = s.bsm, W = r.W, D = r.D, dmg = E.dmg * G.bsmDmgMult(r.depth) * (P.m || 1), loop = G.bsmLoop(r.depth), ser = r.serial, aim = () => Math.atan2(r.y - e.y, r.x - e.x), live = () => r.serial === ser && e.hp > 0;
  const randSpot = (minD = 0) => { const C = r.room.cells; for (let i = 0; i < 30; i++) { const [x, y] = C[Math.floor(Math.random() * C.length)]; if (Math.hypot(x - r.x, y - r.y) >= minD) return [x, y]; } return [W / 2, D / 2]; };
  switch (P.k) {
    case 'slam': for (let i = 0; i < (P.n || 1) + loop; i++) { const a = Math.random() * 6.28, d = i ? 1.5 + Math.random() * 3 : 0; bsmTel(s, { k: 'circle', kind: 'slam', x: bsmClampX(r, r.x + Math.cos(a) * d), y: bsmClampY(r, r.y + Math.sin(a) * d), r: P.r, ms: P.warn, dmg }); } break;
    case 'rain': for (let i = 0; i < (P.n || 4) + loop; i++) { const [x, y] = i === 0 ? [r.x, r.y] : randSpot(); bsmTel(s, { k: 'circle', kind: 'meteor', x, y, r: P.r, ms: P.warn + i * 90, dmg }); } break;
    case 'nova': e.busy = now + P.warn + 200; bsmTel(s, { k: 'circle', kind: 'nova', x: e.x, y: e.y, r: P.r, ms: P.warn, dmg, eid: e.id }); break;
    case 'charge': { const n = P.n || 1; e.busy = now + n * (P.warn + 1500); for (let i = 0; i < n; i++) r.later.push({ at: now + i * (P.warn + 1300), f: (t) => { if (live()) bsmCharge(s, e, P, dmg, t); } }); break; }
    case 'wave': e.busy = now + 600; for (let i = 0; i < (P.n || 1) + Math.min(1, loop); i++) r.later.push({ at: now + i * (P.gap || 700), f: () => { if (live()) bsmTel(s, { k: 'ring', x: e.x, y: e.y, ms: 450, v: P.v, max: P.max, dmg, slow: P.slow }); } }); break;
    case 'ring': { const n = P.n + 2 * loop, a0 = Math.random() * 6.28; for (let i = 0; i < n; i++) { const a = a0 + (i / n) * Math.PI * 2; bsmBolt(s, e.x + Math.cos(a) * E.r, e.y + Math.sin(a) * E.r, a, P.bs, dmg, P.c, P.slow ? { slow: P.slow } : null); } break; }
    case 'fan': { const n = P.n + loop, a0 = aim(); for (let i = 0; i < n; i++) { const a = a0 + (i - (n - 1) / 2) * P.spread; bsmBolt(s, e.x + Math.cos(a) * E.r, e.y + Math.sin(a) * E.r, a, P.bs, dmg, P.c, P.slow ? { slow: P.slow } : null); } break; }
    case 'home': { const n = P.n + loop, a0 = aim(); for (let i = 0; i < n; i++) { const a = a0 + (i - (n - 1) / 2) * 0.5; bsmBolt(s, e.x + Math.cos(a) * E.r, e.y + Math.sin(a) * E.r, a, P.bs, dmg, P.c, { home: P.turn, hr: 0.55 }); } break; }
    case 'spiral': e.busy = now + P.ms; r.emit.push({ eid: e.id, until: now + P.ms, next: now, every: P.every * Math.pow(0.9, loop), a: Math.random() * 6.28, turn: P.turn * (Math.random() < 0.5 ? -1 : 1), arms: P.arms, bs: P.bs, c: P.c, dmg }); break;
    case 'sweep': e.busy = now + P.warn + P.ms; bsmTel(s, { k: 'sweep', x: e.x, y: e.y, a0: aim() + (Math.random() < 0.5 ? -0.6 : 0.6), av: P.av * (Math.random() < 0.5 ? -1 : 1) * (1 + 0.15 * loop), len: P.len, w: P.w, beams: P.beams, ms: P.warn, dur: P.ms, dmg, eid: e.id }); break;
    case 'beam': e.busy = now + (P.n || 1) * 380 + P.warn; for (let i = 0; i < (P.n || 1); i++) r.later.push({ at: now + i * 380, f: () => { if (!live()) return; const a = aim() + (i ? (Math.random() - 0.5) * 0.5 : 0); bsmTel(s, { k: 'line', kind: 'beam', x: e.x, y: e.y, x2: e.x + Math.cos(a) * 30, y2: e.y + Math.sin(a) * 30, w: P.w, ms: P.warn, dmg }); } }); break;
    case 'summon': { const have = r.ents.filter((o) => o.k === P.mk && o.hp > 0).length + r.spawnQ.filter((q) => q[0] === P.mk).length; for (let i = 0; i < Math.min(P.n + loop, P.cap + loop - have); i++) { const a = Math.random() * 6.28; r.spawnQ.push([P.mk, e.x + Math.cos(a) * (E.r + 1.2), e.y + Math.sin(a) * (E.r + 1.2), null]); } send(s, { t: 'bsmFx', k: 'summon', x: r2(e.x), y: r2(e.y), r: E.r + 1 }); break; }
    case 'burrow': e.under = true; e.busy = now + P.ms + P.warn + 400; r.later.push({ at: now + P.ms, f: () => { if (live()) bsmTel(s, { k: 'circle', kind: 'burrow', x: r.x, y: r.y, r: P.r, ms: P.warn, dmg, eid: e.id }); } }); break;
    case 'blink': { const [x, y] = randSpot(7); e.busy = now + P.warn + 300; bsmTel(s, { k: 'circle', kind: 'blink', x, y, r: E.r + 0.4, ms: P.warn, eid: e.id }); break; }
    case 'leap': { const n = P.n || 1; e.busy = now + n * (P.warn + 500); for (let i = 0; i < n; i++) r.later.push({ at: now + i * (P.warn + 450), f: () => { if (live()) bsmTel(s, { k: 'circle', kind: 'leap', x: r.x, y: r.y, r: P.r, ms: P.warn, dmg, eid: e.id }); } }); break; }
    case 'pools': for (let i = 0; i < (P.n || 3) + loop; i++) { const [x, y] = P.onPlayer && i === 0 ? [r.x, r.y] : randSpot(); bsmPool(s, x, y, P.r, P.ms, dmg, P.c || 'acid'); } break;
    case 'pull': e.busy = now + P.ms + 200; r.pullUntil = now + P.ms; r.pullStr = P.str; send(s, { t: 'bsmPull', x: r2(e.x), y: r2(e.y), str: P.str, ms: P.ms }); bsmTel(s, { k: 'circle', kind: 'nova', x: e.x, y: e.y, r: P.r, ms: P.ms, dmg, eid: e.id }); break;
  }
}
function bsmBossTick(s, e, E, now) {
  const r = s.bsm, BS = E.boss, loop = G.bsmLoop(r.depth);
  while (e.bp + 1 < BS.phases.length && e.hp / e.max <= BS.phases[e.bp + 1].hp) {
    e.bp++; const PH = BS.phases[e.bp]; send(s, { t: 'bsmPhase', n: e.bp, text: PH.text || '', name: E.name, boss: e.k });
    if (PH.shield) { e.inv = true; const n = PH.shield.n + loop; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; r.spawnQ.push([PH.shield.mk, e.x + Math.cos(a) * 4.5, e.y + Math.sin(a) * 4.5, { guard: e.id }]); } }
    e.patAt = now + 1400; e.busy = 0;
  }
  if (e.inv && !r.spawnQ.some((q) => q[3] && q[3].guard === e.id) && !r.ents.some((o) => o.guard === e.id && o.hp > 0)) { e.inv = false; send(s, { t: 'bsmPhase', n: e.bp, text: `🛡️ ${E.name}'s shield is down: hit it now!`, name: E.name, boss: e.k, down: 1 }); }
  if (now >= e.patAt && now >= (e.busy || 0) && !e.under && !e.dash) {
    const PH = BS.phases[e.bp], pats = PH.pats; let i = Math.floor(Math.random() * pats.length); if (pats.length > 1 && i === e.lastPat) i = (i + 1) % pats.length; e.lastPat = i;
    bsmBossPat(s, e, E, pats[i], now);
    const g = PH.gap; e.patAt = Math.max(now, e.busy || 0) + (g[0] + Math.random() * (g[1] - g[0])) * Math.pow(0.88, loop);
  }
}
// ---- damage you deal (every gun, blast and blade goes through bsmDeal; bsmFinish sends the hits and sets off chain reactions)
function bsmCtx(s, D, id, now, base) {
  const L = G.gunLv(bsmGunLv(s, id));
  return { hits: [], gained: 0, booms: [], implodes: [], chains: [], aug: BSM_AUG.activeAugEffects(bsmAug.ensure(s.p)), D, gid: id, now, base, burnK: D && D.burn ? D.burn * (1 + (id === 'flamer' ? 0.06 * L.c : 0)) : 0,
    shatter: D && D.shatter ? D.shatter + (id === 'frost' ? 0.04 * L.c : 0) : 0, rampMax: D && D.ramp ? D.ramp.max + (id === 'voidray' ? 0.04 * L.c : 0) : 1 };
}
function bsmAddBurn(e, total, gid, now) { const left = e.burn && e.burn.until > now ? e.burn.dps * ((e.burn.until - now) / 1000) : 0; e.burn = { dps: (left + total) / 3, until: now + 3000, gid }; }
function bsmDeal(s, ctx, e, dmg, c, sx, sy, primary, noProc = false) {
  if (e.hp <= 0) return; const r = s.bsm, b = s.p.bsm, E = G.ENEMIES[e.k], D = ctx.D, now = ctx.now; let blk = 0;
  if (e.inv || e.under || e.faded) { ctx.hits.push([e.id, 0, 0, 0, 2]); return; }   /* shielded boss, underground, faded ghost: immune */
  dmg *= 1 + 0.05 * G.bestTier(b.kills[e.k]);
  if (ctx.shatter && e.slowUntil > now) dmg *= 1 + ctx.shatter;
  if (D && D.ramp && primary) { const R = r.ramp; if (R && R.id === e.id && now - R.at < 400) R.n++; else r.ramp = { id: e.id, n: 0 }; r.ramp.at = now; dmg *= Math.min(1 + D.ramp.per * r.ramp.n, ctx.rampMax); ctx.rampN = r.ramp.n; }
  if (E.shield && sx !== undefined) { const vx = sx - e.x, vy = sy - e.y, l = Math.hypot(vx, vy) || 1; if (!e.sb && (Math.sin(e.fa) * vx + Math.cos(e.fa) * vy) / l > 0.5) { e.shp = (e.shp ?? e.max * 0.4) - dmg; if (e.shp <= 0) { e.sb = 1; bump(s.p, 'shieldsBroken'); } dmg *= E.shield; blk = 1; c = false; } }   /* shields break after soaking 40% of max HP */
  if (!blk && r.pu && r.pu.instakill > now) { if (E.boss) dmg *= 3; else { dmg = Math.max(dmg, e.hp + 10); c = true; } }
  e.hp -= dmg;
  if (!blk && ctx.burnK) bsmAddBurn(e, dmg * ctx.burnK, ctx.gid, now);
  if (!blk && D && D.slow) { e.slowK = Math.max(e.slowUntil > now ? e.slowK || 0 : 0, D.slow.k * (E.boss ? 0.5 : 1)); e.slowUntil = now + D.slow.ms; }
  if (!blk && !noProc && ctx.aug && ctx.aug.slowPct > 0) { e.slowK = Math.max(e.slowUntil > now ? e.slowK || 0 : 0, ctx.aug.slowPct * (E.boss ? 0.5 : 1)); e.slowUntil = Math.max(e.slowUntil || 0, now + ctx.aug.slowMs); }
  const dead = e.hp <= 0; if (dead) { ctx.gained += bsmKill(s, e, ctx.gid); if (E.bomb) { e.byPlayer = true; ctx.booms.push(e); } if (D && D.implode) ctx.implodes.push(e); if (!noProc && ctx.aug && ctx.aug.chainTargets > 0) ctx.chains.push({ e, dmg }); }
  ctx.hits.push([e.id, Math.round(dmg), c ? 1 : 0, dead ? 1 : 0, blk]);
}
function bsmFinish(s, ctx, now) {
  const r = s.bsm, ser = r.serial;
  for (let k = 0; k < ctx.implodes.length && k < 12; k++) { const v = ctx.implodes[k]; send(s, { t: 'bsmFx', k: 'implode', x: r2(v.x), y: r2(v.y), r: 2.6 });
    for (const o of r.ents) if (o.hp > 0 && o !== v && Math.hypot(o.x - v.x, o.y - v.y) < 2.6) bsmDeal(s, ctx, o, Math.min(v.max * ctx.D.implode, ctx.base * 8), false, undefined, undefined, false, true); }
  if (ctx.chains && ctx.chains.length && ctx.aug && ctx.aug.chainTargets > 0) {
    for (let k = 0; k < ctx.chains.length && k < 12; k++) {
      const { e: v, dmg: cdmg } = ctx.chains[k];
      const near = r.ents.filter((o) => o.hp > 0 && o !== v && !o.under && !o.faded && Math.hypot(o.x - v.x, o.y - v.y) <= ctx.aug.chainRange)
        .sort((a, b2) => Math.hypot(a.x - v.x, a.y - v.y) - Math.hypot(b2.x - v.x, b2.y - v.y))
        .slice(0, ctx.aug.chainTargets);
      for (const o of near) {
        send(s, { t: 'bsmFx', k: 'arc', x: r2(v.x), y: r2(v.y), x2: r2(o.x), y2: r2(o.y) });
        bsmDeal(s, ctx, o, Math.max(1, cdmg * ctx.aug.chainDmg), false, v.x, v.y, false, true);
      }
    }
  }
  for (const e of ctx.booms) { bsmBoom(s, e, now, ctx.hits); if (r.serial !== ser) return; }
  r.ents = r.ents.filter((e) => e.hp > 0);
  if (ctx.hits.length) send(s, { t: 'bsmShot', h: ctx.hits, sc: Math.round(ctx.gained), rp: ctx.rampN });
}
// Boom Bot / Spore Puff / Ember Sprite blast: hurts you (if close and not jumping over it) and every enemy around it; chains
function bsmBoom(s, e, now, hits) {
  const r = s.bsm, E = G.ENEMIES[e.k]; if (e.boomed) return; e.boomed = true; e.hp = Math.min(e.hp, 0);
  const R = E.bomb.r; send(s, { t: 'bsmBoom', x: r2(e.x), y: r2(e.y), r: R, c: E.color });
  if (E.bomb.pool) bsmPool(s, e.x, e.y, E.bomb.pool.r, E.bomb.pool.ms, E.dmg * G.bsmDmgMult(r.depth) * E.bomb.pool.m, E.bomb.pool.c);
  for (const o of r.ents) {
    if (o === e || o.hp <= 0 || o.inv || o.under || Math.hypot(o.x - e.x, o.y - e.y) > R + G.ENEMIES[o.k].r) continue;
    const dmg = o.max * (G.ENEMIES[o.k].boss ? 0.04 : 0.45); o.hp -= dmg; const dead = o.hp <= 0;
    let sc = 0; if (dead) sc = bsmKill(s, o, s.p.bsm.gun); if (hits) hits.push([o.id, Math.round(dmg), 0, dead ? 1 : 0, 0]); else if (sc) send(s, { t: 'bsmShot', h: [[o.id, Math.round(dmg), 0, 1, 0]], sc: Math.round(sc) });
    if (dead && G.ENEMIES[o.k].bomb) bsmBoom(s, o, now, hits);
  }
  if (Math.hypot(r.x - e.x, r.y - e.y) < R + G.BSM.playerR && (r.z || 0) < 1.4) bsmHurt(s, E.dmg * G.bsmDmgMult(r.depth) * (e.byPlayer ? 0.5 : 1), now);
}
// a blast you set off (grenade, rocket, bomblet): full damage in the middle, 45% at the edge; shields only half-cover it
function bsmBlast(s, q, x, y, z, now) {
  const r = s.bsm; x = Math.max(0, Math.min(r.W, x)); y = Math.max(0, Math.min(r.D, y));
  send(s, { t: 'bsmBoom', x: r2(x), y: r2(y), r: q.R, n: q.nid, z: r2(Math.max(0.2, z)), sm: q.R < 2 ? 1 : 0, c: q.D && q.D.color });
  const ctx = bsmCtx(s, q.D, q.gid, now, q.dmg);
  for (const e of r.ents) {
    if (e.hp <= 0) continue; const E = G.ENEMIES[e.k], d = Math.hypot(e.x - x, e.y - y) - E.r; if (d > q.R) continue;
    const c = Math.random() < q.crit, f = 1 - 0.55 * Math.max(0, d) / q.R; let dmg = q.dmg * f * (c ? q.critX : 1);
    if (E.shield && !e.sb && !e.inv) { e.shp = (e.shp ?? e.max * 0.4) - dmg * 0.5; if (e.shp <= 0) e.sb = 1; dmg *= 0.6; }
    bsmDeal(s, ctx, e, dmg, c);
  }
  if (q.cluster) for (let i = 0; i < q.cluster; i++) { const a = (i / q.cluster) * Math.PI * 2 + Math.random() * 0.6; r.pj.push({ k: 2, x, y, z: Math.max(0.4, z), vx: Math.cos(a) * 4.2, vy: Math.sin(a) * 4.2, vz: 4.5, ttl: 0.5 + Math.random() * 0.3, R: 1.7, dmg: q.dmg * 0.4, crit: q.crit, critX: q.critX, D: q.D, gid: q.gid }); }
  bsmFinish(s, ctx, now);
}
// one grenade step: fly (gravity), blow up on an enemy, cover, a wall, the floor or when the fuse runs out. Returns true when it exploded.
function bsmNadeStep(s, n, dt, now) {
  const r = s.bsm, N = G.GUNS.rifle.nade, steps = 3;
  for (let k = 0; k < steps; k++) {
    const h = dt / steps; n.x += n.vx * h; n.y += n.vy * h; n.z += n.vz * h; n.vz -= N.grav * h; n.ttl -= h;
    const hitE = r.ents.find((e) => e.hp > 0 && !e.under && !e.faded && Math.hypot(e.x - n.x, e.y - n.y) < G.ENEMIES[e.k].r + N.r && n.z < (G.ENEMIES[e.k].fly ? 2.6 : 1.9));
    if (hitE || n.z <= N.r || n.ttl <= 0 || n.x < 0.2 || n.y < 0.2 || n.x > r.W - 0.2 || n.y > r.D - 0.2 || G.bsmInObs(n.x, n.y, r.obs, n.z)) { bsmBlast(s, { R: n.R, dmg: n.dmg, crit: n.crit, critX: n.critX, D: n.D, gid: 'rifle', nid: n.id, cluster: n.cluster }, n.x, n.y, n.z, now); return true; }
  }
  return false;
}
// rockets (k 0), saw blades (k 1) and bomblets (k 2): simulated here, streamed to the client in 'bt'. Returns true when done.
function bsmPjStep(s, q, dt, now) {
  const r = s.bsm, steps = 3, ser = r.serial; q.ttl -= dt;
  if (q.k === 1) {   /* 🪚 saw: straight, bounces off walls and tall cover, cuts everything it touches (each enemy every 0.35 s) */
    for (let k = 0; k < steps; k++) {
      const h = dt / steps, nx = q.x + q.vx * h, ny = q.y + q.vy * h; let bounced = false;
      if (nx < 0.3 || nx > r.W - 0.3) { q.vx = -q.vx; bounced = true; } if (ny < 0.3 || ny > r.D - 0.3) { q.vy = -q.vy; bounced = true; }
      if (!bounced && G.bsmInObs(nx, ny, r.obs, q.z)) { let side = 3; for (const o of r.obs) { if (o[4] <= q.z) continue; const hb = G.bsmRayBox(q.x, q.y, nx - q.x, ny - q.y, o); if (hb && hb[0] <= 1.001) { side = hb[1]; break; } } if (side <= 4) q.vx = -q.vx; else q.vy = -q.vy; bounced = true; }
      if (bounced) { q.bounce--; if (q.bounce < 0) return true; continue; }
      q.x = nx; q.y = ny;
      const ctx = bsmCtx(s, q.D, q.gid, now, q.dmg);
      for (const e of r.ents) { if (e.hp <= 0 || e.under || e.faded || now < (q.hitT[e.id] || 0)) continue; if (Math.hypot(e.x - q.x, e.y - q.y) < G.ENEMIES[e.k].r + 0.45) { q.hitT[e.id] = now + 350; const c = Math.random() < q.crit; bsmDeal(s, ctx, e, q.dmg * (c ? q.critX : 1), c, q.x - q.vx * 0.1, q.y - q.vy * 0.1); } }
      if (ctx.hits.length) { bsmFinish(s, ctx, now); if (r.serial !== ser) return true; }
    }
    return q.ttl <= 0;
  }
  for (let k = 0; k < steps; k++) {
    const h = dt / steps;
    if (q.k === 0) {   /* 🚀 rocket: steer at the closest enemy in front of it */
      let tg = q.tgt && r.ents.find((e) => e.id === q.tgt && e.hp > 0 && !e.under && !e.faded);
      if (!tg) { let bd = 18; for (const e of r.ents) { if (e.hp <= 0 || e.under || e.faded) continue; const dx = e.x - q.x, dy = e.y - q.y, dd = Math.hypot(dx, dy); if (dd < bd && (dx * q.vx + dy * q.vy) > 0) { bd = dd; tg = e; } } if (tg) q.tgt = tg.id; }
      if (tg) { const E = G.ENEMIES[tg.k], sp = Math.hypot(q.vx, q.vy, q.vz), tx = tg.x - q.x, ty = tg.y - q.y, tz = (E.h[0] + E.h[1]) / 2 - q.z, tl = Math.hypot(tx, ty, tz) || 1, kk = Math.min(1, q.home * h);
        q.vx += (tx / tl * sp - q.vx) * kk; q.vy += (ty / tl * sp - q.vy) * kk; q.vz += (tz / tl * sp - q.vz) * kk; const nl = Math.hypot(q.vx, q.vy, q.vz) || 1; q.vx *= sp / nl; q.vy *= sp / nl; q.vz *= sp / nl; }
    } else q.vz -= 12 * h;
    q.x += q.vx * h; q.y += q.vy * h; q.z += q.vz * h;
    const hitE = r.ents.find((e) => { if (e.hp <= 0 || e.under || e.faded) return false; const E = G.ENEMIES[e.k]; return Math.hypot(e.x - q.x, e.y - q.y) < E.r + 0.3 && q.z > E.h[0] - 0.3 && q.z < E.h[1] + 0.3; });
    if (hitE || q.z <= 0.12 || q.ttl <= 0 || q.x < 0.2 || q.y < 0.2 || q.x > r.W - 0.2 || q.y > r.D - 0.2 || q.z > 4.5 || G.bsmInObs(q.x, q.y, r.obs, q.z)) { bsmBlast(s, q, q.x, q.y, q.z, now); return true; }
  }
  return false;
}
function bsmHurt(s, dmg, now, hazard = false) {
  const r = s.bsm, b = s.p.bsm; if (r.god) return;
  if (!hazard && (s.dodgeUntil > now || (r.pu && r.pu.medkit > now))) { send(s, { t: 'bsmDodge' }); bump(s.p, 'bsmDodges'); return; }
  dmg *= Math.max(0.4, 1 - 0.03 * (b.perks.plating || 0)) * bm(s.p, 'armor');
  r.hp -= dmg; r.lastHit = now; r.hitFloor = true; send(s, { t: 'bsmOuch', d: Math.round(dmg), hz: hazard ? 1 : 0 });
  if (r.hp <= 0) {
    bump(s.p, 'bsmDeaths'); const back = r.depth;   /* user 2026-11-19: restart the floor you fell on, not the 5-floor checkpoint */
    toast(s, `💀 Knocked out on floor B${r.depth}! Try it again from the start of the floor. (You keep all your Scrap.)`, 'err');
    r.hp = r.max; send(s, { t: 'bsmDown', depth: r.depth }); bsmStartFloor(s, back, r.replay);
  }
}
function bsmTick(now) {
  for (const s of sessions.values()) {
    const r = s.bsm; if (!s.inBsm || !r) continue;
    const dt = Math.min(0.25, (now - r.last) / 1000); if (dt < G.BSM.tickMs / 1000 * 0.9) continue; r.last = now;
    const B = G.BSM, b = s.p.bsm, dm = G.bsmDmgMult(r.depth), ser = r.serial, dots = []; let dsc = 0;
    if (!r.ents.length && !r.spawnQ.length && r.waves.length && r.waveAt && now >= r.waveAt) bsmSpawnWave(s);
    if (r.drops && r.drops.length) {
      r.drops = r.drops.filter((d) => d.until > now);
      for (let i = r.drops.length - 1; i >= 0; i--) {
        const d = r.drops[i];
        if (Math.hypot(r.x - d.x, r.y - d.y) < 1.4) { r.drops.splice(i, 1); bsmPickup(s, d, now); if (r.serial !== ser) break; }
      }
      if (r.serial !== ser) continue;
    }
    const MD = r.mod && G.BSM_MODS[r.mod], spdMod = (MD && MD.spd) || 1;
    for (let i = r.later.length - 1; i >= 0; i--) if (now >= r.later[i].at) { const f = r.later[i].f; r.later.splice(i, 1); f(now); if (r.serial !== ser) break; }
    if (r.serial !== ser) continue;
    for (const e of r.ents) {
      if (e.hp <= 0) continue;
      e.px = e.x; e.py = e.y;
      const E = G.ENEMIES[e.k], dx = r.x - e.x, dy = r.y - e.y, d = Math.hypot(dx, dy) || 0.01, ux = dx / d, uy = dy / d;
      // statuses: burning, frozen, ghost fade
      if (e.burn) { const t = Math.min(dt, Math.max(0, (e.burn.until - now) / 1000)); if (t > 0 && !e.inv && !e.under) { const dd = e.burn.dps * t; e.hp -= dd; e.dot = (e.dot || 0) + dd; if (e.hp <= 0) { dsc += bsmKill(s, e, e.burn.gid); dots.push([e.id, Math.round(e.dot), 0, 1, 3]); e.dot = 0; continue; } } if (now >= e.burn.until) e.burn = null; }
      if (e.dot && now >= (e.dotAt || 0)) { dots.push([e.id, Math.round(e.dot), 0, 0, 3]); e.dot = 0; e.dotAt = now + 500; }
      const slowK = e.slowUntil > now ? 1 - (e.slowK || 0) : 1;
      e.faded = E.phase ? ((now + e.ph * 1000) % (E.phase.on + E.phase.off)) < E.phase.on : false;
      if (E.boss) { bsmBossTick(s, e, E, now); if (r.serial !== ser) break; }
      const PH = E.boss && E.boss.phases[e.bp], phSpd = (PH && PH.spd) || 1;
      if (!e.under) { let da = Math.atan2(ux, uy) - e.fa; da = Math.atan2(Math.sin(da), Math.cos(da)); const tr = (E.turn || 9) * dt; e.fa += Math.max(-tr, Math.min(tr, da)); }
      if (e.dash) {   /* charging down its lane: hits you once on the way, stops at walls and tall cover */
        const nx = e.x + e.dash.vx * dt, ny = e.y + e.dash.vy * dt; e.fa = Math.atan2(e.dash.vx, e.dash.vy);
        if (now >= e.dash.until || nx < E.r + 0.4 || ny < E.r + 0.4 || nx > r.W - E.r - 0.4 || ny > r.D - E.r - 0.4 || G.bsmInObs(nx, ny, r.obs, E.h[0])) { e.dash = null; e.busy = now + 500; send(s, { t: 'bsmFx', k: 'thud', x: r2(e.x), y: r2(e.y), r: E.r }); }
        else { e.x = nx; e.y = ny; if (e.dash.trail && now >= e.dash.tAt) { e.dash.tAt = now + 220; bsmPool(s, e.x, e.y, 1.1, 5000, E.dmg * dm * 0.5, 'lava'); }
          if (!e.dash.hit && Math.hypot(r.x - e.x, r.y - e.y) < E.r + B.playerR + 0.3 && (r.z || 0) < E.h[1]) { e.dash.hit = true; bsmHurt(s, e.dash.dmg, now); if (r.serial !== ser) break; } }
        continue;
      }
      let mv = 0, sx = 0, sy = 0; const keep = E.keep || (E.ranged && E.ranged.keep) || (E.boss && E.boss.keep) || 0, still = E.still || (E.boss && E.boss.move === 'still');
      if (e.under) mv = d > 1.4 ? 1 : 0;
      else if (still || now < (e.busy || 0) || now < e.cd - 600 || e.fuse) { /* standing: just spawned, winding up, or a fuse is lit */ }
      else if (keep && d < keep - 1.5) mv = -1;
      else if (!keep || d > keep + 1) mv = d > E.r + B.playerR + 0.15 ? 1 : 0;
      else { sx = -uy * Math.sin(now / 900 + e.ph); sy = ux * Math.sin(now / 900 + e.ph); }
      if (E.fly && mv && !e.under) { const w = Math.sin(now / 420 + e.ph) * 1.1; sx += -uy * w; sy += ux * w; }   /* flyers weave as they dive in */
      const thru = e.under || e.faded;
      if (mv > 0 && !thru && G.bsmBlocked(e.x, e.y, r.x, r.y, r.obs, E.h[0] + 0.05)) { sx += -uy * e.side * 1.2; sy += ux * e.side * 1.2; }   /* cover in the way: go around it */
      const sp = (E.spd || (e.under ? 3 : 0)) * (1 + Math.min(0.5, r.depth * 0.01)) * spdMod * phSpd * slowK * (e.el ? 0.9 : 1) * (e.under ? 1.7 : 1) * dt;
      const ox0 = e.x, oy0 = e.y;
      e.x += (ux * mv + sx * 0.6) * sp; e.y += (uy * mv + sy * 0.6) * sp;
      if (!thru) for (const o of r.ents) { if (o === e || o.hp <= 0 || o.under) continue; const ox = e.x - o.x, oy = e.y - o.y, od = Math.hypot(ox, oy), min = E.r + G.ENEMIES[o.k].r; if (od > 0 && od < min) { const push = (min - od) * 0.5; e.x += (ox / od) * push; e.y += (oy / od) * push; } }
      if (!thru) [e.x, e.y] = G.bsmPush(e.x, e.y, E.r, r.obs, E.h[0]);
      e.x = Math.max(E.r + 0.5, Math.min(r.W - E.r - 0.5, e.x)); e.y = Math.max(E.r + 0.5, Math.min(r.D - E.r - 0.5, e.y));
      if (mv > 0 && Math.hypot(e.x - ox0, e.y - oy0) < sp * 0.2) { e.stuck = (e.stuck || 0) + dt; if (e.stuck > 0.6) { e.side = -e.side; e.stuck = 0; } } else e.stuck = 0;
      if (e.under) { if (e.surfaceAt && now >= e.surfaceAt) { e.under = false; e.surfaceAt = 0; e.shotAt = now + 250; e.busy = now + 400; send(s, { t: 'bsmFx', k: 'pop', x: r2(e.x), y: r2(e.y), r: E.r }); } continue; }
      if (E.bomb) {
        if (!e.fuse && d < E.r + B.playerR + 1.1 && now >= e.cd - 600) e.fuse = now + E.bomb.fuse;
        if (e.fuse && now >= e.fuse) { bsmBoom(s, e, now, null); if (r.serial !== ser) break; }
        continue;
      }
      if (!e.faded && d < E.r + B.playerR + 0.35 && now >= e.cd && (r.z || 0) < E.h[1] + 0.7) { e.cd = now + B.contactCd; bsmHurt(s, E.dmg * dm, now); if (r.serial !== ser) break; if (E.slowHit) send(s, { t: 'bsmSlow', k: E.slowHit.k, ms: E.slowHit.ms }); }
      if (E.ranged && !e.faded && now >= e.shotAt && d < 22 && now >= (e.busy || 0)) {
        const R = E.ranged; e.shotAt = now + R.every * (0.8 + Math.random() * 0.4);
        const n = R.ring || R.burst || 1, a0 = Math.atan2(uy, ux), step = R.ring ? (Math.PI * 2) / n : R.spread || 0.22, ex = { slow: R.slow, home: R.home };
        for (let i = 0; i < n; i++) { const a = a0 + (R.ring ? i * step : n > 1 ? (i - (n - 1) / 2) * step : 0), bx = e.x + Math.cos(a) * E.r, by = e.y + Math.sin(a) * E.r;
          if (G.bsmBlocked(e.x, e.y, bx, by, r.obs, 1.1)) continue;   /* a big enemy pressed against a pillar must not fire out of its far side */
          bsmBolt(s, bx, by, a, R.bs || B.boltSpeed, E.dmg * dm * 0.8, R.c, ex); }
      }
      if (now >= (e.busy || 0) && !e.faded) {
        const N = e.nx, dmgOf = (m) => E.dmg * dm * (m || 1);
        if (E.leap && now >= N.leap && d < E.leap.range && d > 2.2) { N.leap = now + E.leap.every * (0.8 + Math.random() * 0.4); e.busy = now + E.leap.warn + 250; bsmTel(s, { k: 'circle', kind: 'leap', x: r.x, y: r.y, r: E.leap.r, ms: E.leap.warn, dmg: dmgOf(E.leap.m), eid: e.id }); }
        else if (E.lob && now >= N.lob && d < E.lob.range) { N.lob = now + E.lob.every * (0.8 + Math.random() * 0.4); e.busy = now + 500; bsmTel(s, { k: 'circle', kind: 'lob', x: bsmClampX(r, r.x + (Math.random() - 0.5) * 1.4), y: bsmClampY(r, r.y + (Math.random() - 0.5) * 1.4), r: E.lob.r, ms: E.lob.warn, dmg: dmgOf(E.lob.m), eid: e.id }); }
        else if (E.charge && now >= N.charge && d < E.charge.len + 2 && d > 3) { N.charge = now + E.charge.every * (0.8 + Math.random() * 0.4); bsmCharge(s, e, E.charge, dmgOf(E.charge.m), now); }
        else if (E.beam && now >= N.beam && d < E.beam.range && !G.bsmBlocked(e.x, e.y, r.x, r.y, r.obs, 1.1)) { N.beam = now + E.beam.every * (0.8 + Math.random() * 0.4); e.busy = now + E.beam.warn + 350; bsmTel(s, { k: 'line', kind: 'beam', x: e.x, y: e.y, x2: e.x + ux * E.beam.range, y2: e.y + uy * E.beam.range, w: E.beam.w, ms: E.beam.warn, dmg: dmgOf(E.beam.m), eid: e.id }); }
        else if (E.blink && now >= N.blink && d > 3.5) { N.blink = now + E.blink.every * (0.8 + Math.random() * 0.4); const a = Math.atan2(-uy, -ux) + (Math.random() - 0.5) * 2.4, rr = 2.4 + Math.random(); e.busy = now + E.blink.warn + 200; bsmTel(s, { k: 'circle', kind: 'blink', x: bsmClampX(r, r.x + Math.cos(a) * rr), y: bsmClampY(r, r.y + Math.sin(a) * rr), r: E.r + 0.3, ms: E.blink.warn, eid: e.id }); }
        if (E.burrow && now >= N.burrow) { N.burrow = now + E.burrow.every + E.burrow.ms; e.under = true; e.surfaceAt = now + E.burrow.ms; }
        if (E.heal && now >= N.heal) { N.heal = now + E.heal.every; let any = false; for (const o of r.ents) if (o.hp > 0 && o !== e && o.hp < o.max && !G.ENEMIES[o.k].boss && Math.hypot(o.x - e.x, o.y - e.y) < E.heal.r) { o.hp = Math.min(o.max, o.hp + o.max * E.heal.pct); any = true; } if (any) send(s, { t: 'bsmFx', k: 'heal', x: r2(e.x), y: r2(e.y), r: E.heal.r }); }
        if (E.trail && now >= N.trail) { N.trail = now + E.trail.every; bsmPool(s, e.x, e.y, E.trail.r, E.trail.ms, dmgOf(E.trail.m), 'lava'); }
      }
    }
    if (r.serial !== ser) continue;   /* knocked out this tick: the floor was rebuilt */
    r.ents = r.ents.filter((e) => e.hp > 0);
    while (r.spawnQ.length) { const [k, x, y, extra] = r.spawnQ.shift(); if (r.ents.length < 40) bsmSpawn(s, k, x, y, false, 1, extra); }
    for (let i = r.emit.length - 1; i >= 0; i--) { const q = r.emit[i], e = r.ents.find((o) => o.id === q.eid); if (!e || now > q.until) { r.emit.splice(i, 1); continue; }
      const ER = G.ENEMIES[e.k].r; while (q.next <= now) { for (let j = 0; j < q.arms; j++) { const a = q.a + (j * Math.PI * 2) / q.arms; bsmBolt(s, e.x + Math.cos(a) * ER, e.y + Math.sin(a) * ER, a, q.bs, q.dmg, q.c); } q.a += q.turn; q.next += q.every; } }
    if (r.nades && r.nades.length) { for (let i = r.nades.length - 1; i >= 0; i--) { const n = r.nades[i]; if (bsmNadeStep(s, n, dt, now)) { r.nades.splice(i, 1); if (r.serial !== ser) break; } } if (r.serial !== ser) continue; }
    if (r.pj.length) { for (let i = r.pj.length - 1; i >= 0; i--) { const q = r.pj[i]; if (bsmPjStep(s, q, dt, now)) { if (r.serial !== ser) break; r.pj.splice(i, 1); } } if (r.serial !== ser) continue; }
    for (let i = r.tels.length - 1; i >= 0; i--) { const o = r.tels[i]; if (now < o.at) continue; r.tels.splice(i, 1); o.ser = ser; bsmTelHit(s, o, now); if (r.serial !== ser) break; }
    if (r.serial !== ser) continue;
    for (let i = r.bolts.length - 1; i >= 0; i--) {
      /* swept: the bolt travels px,py -> x,y this tick; tall cover (> 1.1 m) on that path stops it, and it can only hit you before the cover */
      const o = r.bolts[i];
      if (o.home && o.ttl > 0.8) { const want = Math.atan2(r.y - o.y, r.x - o.x), cur = Math.atan2(o.vy, o.vx); let da = want - cur; da = Math.atan2(Math.sin(da), Math.cos(da)); const na = cur + Math.max(-o.home * dt, Math.min(o.home * dt, da)), sp = Math.hypot(o.vx, o.vy); o.vx = Math.cos(na) * sp; o.vy = Math.sin(na) * sp; }
      const px = o.x, py = o.y, mx = o.vx * dt, my = o.vy * dt; o.x += mx; o.y += my; o.ttl -= dt;
      let tb = 2; for (const ob of r.obs) if (ob[4] > 1.1) { const h = G.bsmRayBox(px, py, mx, my, ob); if (h && h[0] < tb) tb = h[0]; }
      const L2 = mx * mx + my * my, u = L2 > 0 ? Math.max(0, Math.min(Math.min(1, tb), ((r.x - px) * mx + (r.y - py) * my) / L2)) : 0;
      if (Math.hypot(px + mx * u - r.x, py + my * u - r.y) < (o.hr || B.boltR) + B.playerR && (r.z || 0) < 1.1 + B.boltR) { r.bolts.splice(i, 1); bsmHurt(s, o.dmg, now); if (r.serial !== ser) break; if (o.slow) send(s, { t: 'bsmSlow', k: o.slow.k, ms: o.slow.ms }); continue; }
      if (tb <= 1 || o.ttl <= 0 || o.x < 0 || o.y < 0 || o.x > r.W || o.y > r.D || G.bsmInObs(o.x, o.y, r.obs, 1.1)) r.bolts.splice(i, 1);
    }
    if (r.serial !== ser) continue;
    for (let i = r.rings.length - 1; i >= 0; i--) {   /* shockwave rings: jump over them */
      const w = r.rings[i]; w.R += w.v * dt;
      if (!w.hit && (r.z || 0) < 0.55 && Math.abs(Math.hypot(r.x - w.x, r.y - w.y) - w.R) < 0.45 + B.playerR) { w.hit = true; bsmHurt(s, w.dmg, now); if (r.serial !== ser) break; if (w.slow) send(s, { t: 'bsmSlow', k: w.slow.k, ms: w.slow.ms }); }
      if (w.R > w.max) r.rings.splice(i, 1);
    }
    if (r.serial !== ser) continue;
    for (const w of r.sweeps) {   /* sweeping beams (low: jump over them). Swept test: did the beam pass over you since the last tick? */
      if (now > w.until) continue; const a = w.a0 + w.av * ((now - w.t0) / 1000), da = a - w.a; w.a = a; if (now < w.hitAt) continue;
      const rx = r.x - w.x, ry = r.y - w.y, dist = Math.hypot(rx, ry), ap = Math.atan2(ry, rx), tol = Math.atan((w.w / 2 + B.playerR) / Math.max(dist, 0.5));
      if (dist > w.len || (r.z || 0) >= 0.85) continue;
      for (let j = 0; j < w.beams; j++) { const st = a - da + (j * Math.PI * 2) / w.beams; let rel = Math.atan2(Math.sin(ap - st), Math.cos(ap - st)); if (da < 0) rel = -rel;
        if (rel >= -tol && rel <= Math.abs(da) + tol) { w.hitAt = now + 650; bsmHurt(s, w.dmg, now); break; } }
      if (r.serial !== ser) break;
    }
    if (r.serial !== ser) continue;
    r.sweeps = r.sweeps.filter((w) => now <= w.until);
    if (now >= r.hazAt) {   /* puddles and floor hazards (every 0.25 s while you stand in them; jumping keeps you out) */
      r.hazAt = now + 250; r.pools = r.pools.filter((q) => q.until > now);
      if ((r.z || 0) < 0.25) { let dps = 0; for (const q of r.pools) if (now >= q.arm && Math.hypot(r.x - q.x, r.y - q.y) < q.r) dps = Math.max(dps, q.dps);
        const hk = G.bsmHazAt(r.x, r.y, r.haz), H = hk && G.BSM_HAZ[hk]; if (H && H.dps) dps = Math.max(dps, H.dps * dm);
        if (dps > 0) { bsmHurt(s, dps * 0.25, now, true); if (r.serial !== ser) continue; } }
    }
    if (now - (r.lastHit || 0) > B.regenDelay && r.hp < r.max) r.hp = Math.min(r.max, r.hp + (0.6 * (b.perks.regen || 0) + 0.5) * bm(s.p, 'regen') * dt);
    const augSt = bsmAug.ensure(s.p);
    if (augSt.turretTier > 0 && augSt.turretOn) {
      if (!r.turret) { const [tx, ty] = G.bsmPush(bsmClampX(r, r.x + 1.5), bsmClampY(r, r.y), 0.45, r.obs, 0.2); r.turret = { x: tx, y: ty, nextAt: 0 }; }
      else if (Math.hypot(r.turret.x - r.x, r.turret.y - r.y) > 14) { const [tx, ty] = G.bsmPush(bsmClampX(r, r.x + 1.5), bsmClampY(r, r.y), 0.45, r.obs, 0.2); r.turret.x = tx; r.turret.y = ty; }
      const tInfo = BSM_AUG.turretTierInfo(augSt.turretTier);
      if (tInfo && !r.hold && r.ents.length && now >= (r.turret.nextAt || 0)) {
        let best = null, bd = tInfo.range;
        for (const e of r.ents) {
          if (e.hp <= 0 || e.under || e.faded || e.inv) continue;
          const dd = Math.hypot(e.x - r.turret.x, e.y - r.turret.y);
          if (dd <= bd && !G.bsmBlocked(r.turret.x, r.turret.y, e.x, e.y, r.obs, 1.1)) { bd = dd; best = e; }
        }
        if (best) {
          r.turret.nextAt = now + Math.round(1000 / tInfo.fireRate);
          const gid = b.gun, D = G.gunDef(gid, b), g = bsmGunLv(s, gid), pap = G.bsmPapBonus((r.pap && r.pap[gid]) || 0);
          const gunDmg = D ? G.gunDmg(gid, g) * D.dmgK * pap.dmg * G.bsmDmgBonus(b) * bm(s.p, 'dmg') : 10;
          const tdmg = Math.max(1, gunDmg * tInfo.dmgMult);
          const tctx = bsmCtx(s, null, gid, now, tdmg);
          bsmDeal(s, tctx, best, tdmg, false, r.turret.x, r.turret.y, false, true);
          send(s, { t: 'bsmFx', k: 'turret', x: r2(r.turret.x), y: r2(r.turret.y), x2: r2(best.x), y2: r2(best.y), tier: augSt.turretTier });
          bsmFinish(s, tctx, now);
          if (r.serial !== ser) continue;
        }
      }
    }
    if (!r.clear && !r.ents.length && !r.waves.length && !r.spawnQ.length) {
      r.clear = true; if (!r.replay) b.cur = r.depth + 1; bump(s.p, 'bsmFloors'); { const md = G.bsmLv(b, 'medic'); if (md && r.hp > 0) r.hp = Math.min(r.max, r.hp + r.max * 0.1 * md); }   /* Field Medic perk */
      r.tels = []; r.rings = []; r.sweeps = []; r.emit = []; r.later = []; r.bolts = []; r.pools = [];   /* the fight is over: nothing left can hurt you */
      bountyProg(s, 'floors'); if (!r.hitFloor) bountyProg(s, 'nohit'); if (r.haz.length) bountyProg(s, 'hazard');
      if (r.depth > b.best) { b.best = r.depth; bumpMax(s.p, 'bsmBest', b.best); if (r.depth % 5 === 0) { giveKey(s.p, 'bsm'); toast(s, `🔩 New record B${r.depth}: +1 Scrap Crate key (open it at the chest)`, 'good'); }
        if (r.depth % G.BSM_CORES.every === 0) { b.cores = (b.cores || 0) + G.BSM_CORES.n; setTimeout(() => toast(s, `🔥 +${G.BSM_CORES.n} Boss Cores for reaching B${r.depth}! Spend them in Perks (K) → Basement.`, 'good'), 1200); }
        toast(s, `🏙️ Basement Mastery: your tower now sells for +${Math.round((G.bsmTowerMult(s.p) - 1) * 100)}% (deepest floor B${b.best})`, 'good'); if (r.depth % 10 === 0) sysChat(`🔫 ${s.p.name} beat ${G.ENEMIES[G.bsmBoss(r.depth)].name} on floor B${r.depth} of the Basement!`, 'rare');
        const nv = G.VARIANT_IDS.filter((v) => G.GUN_VARIANTS[v].floor === r.depth); if (nv.length) setTimeout(() => toast(s, `🎨 New gun variants unlocked in the Armory: ${nv.map((v) => G.GUN_VARIANTS[v].icon + ' ' + G.GUN_VARIANTS[v].name).join(' and ')}!`, 'good'), 2600);
        if (r.depth % 10 === 0) { const Z = G.bsmZone(r.depth + 1); setTimeout(() => toast(s, `${Z.icon} Next zone: ${Z.name}. ${Z.desc}.`, 'good'), 4200); } }
      if (b.perks.medic) r.hp = Math.min(r.max, r.hp + r.max * 0.1 * b.perks.medic);
      if (r.chain && !r.replay && !G.bsmBossFloor(r.depth)) r.nextAt = now + 4500;
      send(s, { t: 'bsmClear', d: r.depth, replay: r.replay, back: b.cur || 1, nextIn: r.nextAt ? r.nextAt - now : 0 }); send(s, meState(s));
    }
    if (r.clear && r.chain && r.nextAt && now >= r.nextAt && !r.replay && !G.bsmBossFloor(r.depth)) { bsmStartFloor(s, r.depth + 1, false, true); continue; }
    if (!r.clear && !r.hold && r.waves.length && !r.waveAt && !r.spawnQ.length && (r.ents.length === 0 || (r.ents.length <= 2 && !G.bsmBossFloor(r.depth)))) r.waveAt = now + (r.ents.length === 0 ? 1100 : 850);
    if (dots.length) send(s, { t: 'bsmShot', h: dots, sc: Math.round(dsc), dot: 1 });
    sendRaw(s, JSON.stringify({ t: 'bt', e: r.ents.map((e) => [e.id, ENEMY_IDS.indexOf(e.k), r2(e.x), r2(e.y), Math.ceil(e.hp), Math.ceil(e.max), r2(e.fa),
      (e.el ? 1 : 0) | (e.fuse ? 2 : 0) | (e.sb ? 4 : 0) | (e.burn ? 8 : 0) | (e.slowUntil > now ? 16 : 0) | (e.under ? 32 : 0) | (e.faded ? 64 : 0) | (e.inv ? 128 : 0) | (e.dash ? 256 : 0) | (now < (e.busy || 0) ? 512 : 0)]),
      b: r.bolts.map((o) => [r2(o.x), r2(o.y), +o.vx.toFixed(1), +o.vy.toFixed(1), o.c || 0, o.hr ? 1 : 0]), pj: r.pj.map((q) => [r2(q.x), r2(q.y), r2(q.z), q.k, +q.vx.toFixed(1), +q.vy.toFixed(1), +q.vz.toFixed(1)]),
      dr: (r.drops || []).map((d) => [d.id, G.BSM_DROP_IDS.indexOf(d.k), r2(d.x), r2(d.y), d.until - now < 4000 ? 1 : 0]),
      pu: Object.entries(r.pu || {}).filter(([, u]) => u > now).map(([k, u]) => [k, u - now]),
      cb: r.comboUntil > now ? r.combo : 0, ct: r.comboUntil > now ? r.comboUntil - now : 0, nx: r.clear && r.chain && r.nextAt ? Math.max(0, r.nextAt - now) : 0,
      hp: Math.ceil(r.hp), mx: r.max, sc: Math.floor(b.scrap), xp: Math.floor(b.xp),
      tur: (augSt.turretTier > 0 && augSt.turretOn && r.turret) ? [r2(r.turret.x), r2(r.turret.y), augSt.turretTier] : null,
      sc_chg: augSt.strikeCharge }));
  }
}
function bsmDropRoll(s, e, now) {
  const r = s.bsm, E = G.ENEMIES[e.k];
  if (!r || !r.drops || r.drops.length >= 4 || E.boss || (E.spawnOnly && !e.el)) return;
  if (!e.el && Math.random() >= 0.11) return;
  const w = { instakill: 22, double: 26, overdrive: 26, nuke: 13, medkit: r.hp < r.max * 0.65 ? 22 : 13 };
  let tot = 0; for (const k of G.BSM_DROP_IDS) tot += w[k];
  let x = Math.random() * tot, pick = G.BSM_DROP_IDS[0];
  for (const k of G.BSM_DROP_IDS) { x -= w[k]; if (x < 0) { pick = k; break; } }
  r.drops.push({ id: ++r.nid, k: pick, x: r2(e.x), y: r2(e.y), until: now + 18000 });
}
function bsmPickup(s, d, now) {
  const r = s.bsm, p = s.p, b = p.bsm, D = G.BSM_DROPS[d.k]; if (!D) return;
  let bonus = 0;
  if (d.k === 'medkit') { r.hp = r.max; r.pu.medkit = now + D.ms; }
  else if (d.k === 'nuke') {
    bonus = Math.round(120 * G.bsmScrapMult(r.depth)); b.scrap += bonus; b.earned += bonus;
    const hits = [];
    for (const e of r.ents) {
      if (e.hp <= 0) continue;
      if (G.ENEMIES[e.k].boss) { const dmg = Math.max(1, e.max * 0.12); e.hp -= dmg; hits.push([e.id, Math.round(dmg), 1, e.hp <= 0 ? 1 : 0, 0]); }
      else { const dmg = e.hp + 1; e.hp = 0; bonus += bsmKill(s, e, b.gun, true); hits.push([e.id, Math.round(dmg), 1, 1, 0]); }
    }
    r.ents = r.ents.filter((e) => e.hp > 0);
    if (hits.length) send(s, { t: 'bsmShot', h: hits, sc: Math.round(bonus) });
    send(s, { t: 'bsmBoom', x: r2(r.W / 2), y: r2(r.D / 2), r: 10, c: '#fb923c' });
  } else {
    r.pu[d.k] = Math.min(now + D.ms * 2, Math.max(r.pu[d.k] || 0, now) + D.ms);
  }
  send(s, { t: 'bsmDrop', k: d.k, x: r2(d.x), y: r2(d.y), sc: Math.round(bonus) });
}
function bsmKill(s, e, gid, fromNuke = false) {
  const p = s.p, b = p.bsm, r = s.bsm, E = G.ENEMIES[e.k], now = Date.now();
  pledgePoints(p, MODE_PTS.kill * E.xp * (1 + (r ? r.depth : 1) * 0.02), 'bsm');
  if (r) {
    r.combo = now <= (r.comboUntil || 0) ? (r.combo || 0) + 1 : 1;
    r.comboUntil = now + (E.boss ? G.BSM_COMBO.bossMs : G.BSM_COMBO.ms);
  }
  const comboM = r ? G.bsmComboMult(r.combo) : 1, doubleM = r && r.pu && r.pu.double > now ? 2 : 1;
  const before = G.bestTier(b.kills[e.k]); b.kills[e.k] = (b.kills[e.k] || 0) + 1; const after = G.bestTier(b.kills[e.k]);
  const MD = r.mod && G.BSM_MODS[r.mod], scrap = (event && event.type === 'scrapstorm' ? 2 : 1) * bm(p, 'scrap') * linkRd(p).basementScrapMult * E.scrap * G.bsmScrapMult(r.depth) * (1 + 0.1 * (b.perks.scavenger || 0)) * (1 + 0.1 * G.bsmLv(b, 'scav')) * (1 + 0.05 * after) * ((MD && MD.scrap) || 1) * (e.el ? 6 : 1) * comboM * doubleM;
  if (e.el) { bump(p, 'bsmElites'); bountyProg(s, 'elite'); if (Math.random() < 0.08 * (1 + 0.25 * G.bsmLv(b, 'magnet'))) { giveKey(p, 'bsm'); send(s, { t: 'bsmKey' }); } else send(s, { t: 'bsmElite' }); }
  if (b.perks.leech) r.hp = Math.min(r.max, r.hp + r.max * 0.015 * b.perks.leech);
  if (!E.boss && Math.random() < 0.004 * (1 + 0.25 * G.bsmLv(b, 'magnet'))) { giveKey(p, 'bsm'); send(s, { t: 'bsmKey' }); }
  b.scrap += scrap; b.earned += scrap; b.xp += E.xp * (1 + r.depth * 0.06) * bm(p, 'cxp') * doubleM;
  bump(p, 'bsmKills'); bump(p, 'bsmScrap', scrap); bountyProg(s, 'kill', e.k); bountyProg(s, 'scrap', null, scrap);
  if (!fromNuke) { bsmDropRoll(s, e, now); bsmAug.onKill(s); }
  if (E.split) for (let i = 0; i < E.split.n; i++) r.spawnQ.push([E.split.k, e.x + (Math.random() - 0.5) * 1.2, e.y + (Math.random() - 0.5) * 1.2, null]);
  // 🏅 gun kill tiers
  const g = G.GUNS[gid] && b.guns[gid] !== undefined ? gid : b.gun; b.gk[g] = (b.gk[g] || 0) + 1;
  { const t = G.gunTier(b, g); if (t > ((b.gt && b.gt[g]) || 0)) { (b.gt ||= {})[g] = t; const T = G.GUN_TIERS[t - 1]; bump(p, 'bsmGunTiers');
    toast(s, `${T.icon} ${G.GUNS[g].name} reached ${T.name} (${G.fmt(T.n)} kills)! ${G.tierPerks(t).join(', ')}${t >= G.GUN_TIERS.length ? ` and its Mastery: ${G.GUN_MASTERY[g].desc}` : ''}`, 'good'); send(s, { t: 'bsmTier', id: g, tier: t }); } }
  if (E.boss) { bump(p, 'bsmWardens'); bountyProg(s, 'warden'); bsmAug.onBossKill(s, r.depth); const core = r.depth > (b.coreAt || 0); if (core) b.coreAt = r.depth;   /* Boss Cores now come from the floor record (every 5th floor), see bsmClear */
    const day = today(); if (!b.bkd || b.bkd.d !== day) b.bkd = { d: day, f: [] }; const key = core || !b.bkd.f.includes(r.depth); if (key) { giveKey(p, 'bsm'); if (!b.bkd.f.includes(r.depth)) b.bkd.f.push(r.depth); }
    toast(s, `${E.icon} ${E.name} down on B${r.depth}!${key ? ' +1 🔩 Scrap Crate key' : ' (boss key already claimed today)'}`, 'good');
    const wp = core && G.WONDER_PARTS.find((w) => w.d === r.depth);
    if (wp) { const have = G.wonderParts(b).length, all = have >= G.WONDER_PARTS.length; setTimeout(() => toast(s, `${wp.icon} Wonder part found: ${wp.name} (${have}/${G.WONDER_PARTS.length})${all ? '! Build the 🌩️ Storm Coil in the Armory.' : '. Keep going for the rest of the Storm Coil.'}`, 'good'), 1800); } }
  if (after > before) { const pay = G.bestReward(after); b.scrap += pay; b.earned += pay; toast(s, `📖 Bestiary: ${E.name} tier ${after}! +5% damage and Scrap against them, +🔩 ${G.fmt(pay)}`, 'good'); }
  return scrap;
}
const bsmHandlers = {
  enterBsm(s) {
    if (s.inBsm) return; if (s.inMine) mineHandlers.leaveMine(s);
    const b = s.p.bsm; s.inBsm = true; s.inMine = true; s.view = null; leaveWorldGrid(s); s.chunk = null;
    const max = G.bsmMaxHp(b); s.bsm = { nid: 0, nades: [], pj: [], tels: [], rings: [], sweeps: [], pools: [], emit: [], later: [], spawnQ: [], drops: [], pap: {}, pu: {}, combo: 0, comboUntil: 0, chain: !process.env.BSM_TEST, nextAt: 0, hp: max, max, last: Date.now(), lastShot: 0, lastMove: Date.now(), lastHit: 0 };
    bump(s.p, 'bsmVisits'); const rp = s.bsmReplay; s.bsmReplay = 0;
    if (rp && G.bsmBossFloor(rp) && rp <= b.best) bsmStartFloor(s, rp, true); else bsmStartFloor(s, Math.max(1, Math.min(b.cur || 1, G.bsmMaxFloor(b))));
    send(s, bsmAug.statePayload(s));
  },
  leaveBsm(s) {
    if (!s.inBsm) return; const b = s.p.bsm; if (b && b.guns[b.gun] === undefined) b.gun = 'pistol';
    s.inBsm = false; s.inMine = false; s.bsm = null;
    const sp = homeSpawn(s.p); s.f = 0; s.towerId = null; send(s, { t: 'tp', x: sp.x, y: sp.y, f: 0, leftMine: true }); s.chunk = null; setPos(s, sp.x, sp.y); send(s, meState(s));
  },
  bsmMove(s, m) {
    const r = s.bsm; if (!s.inBsm || !r) return; const x = +m.x, y = +m.y; if (!isFinite(x) || !isFinite(y)) return;
    const z = +m.z; r.z = isFinite(z) ? Math.max(0, Math.min(4.5, z)) : 0;
    const now = Date.now(), dt = Math.min(1, (now - r.lastMove) / 1000); r.lastMove = now; const B = G.BSM, od = r.pu && r.pu.overdrive > now ? 1.3 : 1;
    if (Math.hypot(x - r.x, y - r.y) > G.bsmSpeed(s.p.bsm) * od * 1.3 * B.slideMult * Math.max(dt, 0.1) * 1.6 + 0.6 + (s.dashUntil > now ? G.BOSS.dodgeDist : 0) + (r.pullUntil > now ? r.pullStr * Math.max(dt, 0.1) * 1.6 : 0)) return send(s, { t: 'bsmPos', x: r.x, y: r.y });
    r.x = Math.max(B.playerR, Math.min(r.W - B.playerR, x)); r.y = Math.max(B.playerR, Math.min(r.D - B.playerR, y));
    if (r.hold && Math.hypot(r.x - r.spawn[0], r.y - r.spawn[1]) > 2.2) bsmRelease(s);
  },
  shoot(s, m) {
    const r = s.bsm; if (!s.inBsm || !r) return; const p = s.p, b = p.bsm, id = b.gun, D = G.gunDef(id, b), now = Date.now(), yaw = +m.yaw, pitch = isFinite(+m.pitch) ? +m.pitch : 0;
    if (!D || !bsmHasGun(s, id) || !isFinite(yaw)) return;
    if (r.hold) bsmRelease(s);
    const g = bsmGunLv(s, id), L = G.gunLv(g), pap = G.bsmPapBonus((r.pap && r.pap[id]) || 0), od = r.pu && r.pu.overdrive > now ? 1.5 : 1;
    let spin = 0; if (D.rateMax) { const gap = (now - r.lastShot) / 1000; spin = r.spinGun === id ? Math.max(0, (r.spin || 0) - Math.max(0, gap - 0.35) * 1.4) : 0; }
    if (now - r.lastShot < (1000 / (G.gunRate(id, g, spin) * D.rateK * pap.rate * od)) * G.BSM.shotLeeway) return;
    if (D.rateMax) { r.spin = Math.min(1, spin + G.gunSpinUp(id, g) * D.spinK * Math.min(0.35, (now - r.lastShot) / 1000)); r.spinGun = id; }
    r.lastShot = now; bump(p, 'bsmShots');
    const augState = bsmAug.ensure(p), aug = BSM_AUG.activeAugEffects(augState);
    const activeMult = (augState.turretTier > 0 && augState.turretOn) ? BSM_AUG.TURRET.activeBonusMult : 1;
    const base = G.gunDmg(id, g) * D.dmgK * pap.dmg * G.bsmDmgBonus(b) * bm(p, 'dmg') * activeMult, crit = Math.min(1, G.bsmCrit(g, id) + 0.015 * G.bsmLv(b, 'eye') + D.critAdd), critX = G.bsmCritMult(b);
    // where you shot from: your own position (it runs a moment ahead of ours), if it's close to what we know
    const cx = +m.x, cy = +m.y, near = isFinite(cx) && isFinite(cy) && Math.hypot(cx - r.x, cy - r.y) < 1.6, ox = near ? cx : r.x, oy = near ? cy : r.y, eye = G.BSM_EYE + (r.z || 0);
    // the exact pellet directions you fired (must sit inside the gun's spread), or random ones
    const SP = G.gunSpread(id, g) * D.spreadK;
    const dirs = Array.isArray(m.d) ? m.d.slice(0, D.pellets).filter((d) => Array.isArray(d) && isFinite(+d[0]) && isFinite(+d[1]) && Math.abs(Math.atan2(Math.sin(+d[0] - yaw), Math.cos(+d[0] - yaw))) <= SP * 1.05 + 1e-3 && Math.abs(+d[1] - pitch) <= SP * 1.05 + 1e-3) : [];
    while (dirs.length < D.pellets) dirs.push([yaw + (Math.random() - 0.5) * 2 * SP, pitch + (Math.random() - 0.5) * 2 * SP]);
    if (D.nade) {   /* Thumper: a real grenade, simulated in bsmTick */
      const N = D.nade, [a, pt] = dirs[0], hs = N.speed * Math.cos(pt);
      if (r.nades.length < 8) r.nades.push({ id: (m.nid | 0) || ++r.nid, x: ox, y: oy, z: eye - 0.15, vx: -Math.sin(a) * hs, vy: -Math.cos(a) * hs, vz: N.speed * Math.sin(pt) + N.speed * N.lift, ttl: N.fuse, dmg: base, crit, critX, R: G.gunBlast(id, g) * D.blastK, D, cluster: D.cluster || 0 });
      return;
    }
    if (D.rockets) {   /* 🚀 Swarm Pod: a fan of homing rockets */
      const n = D.rockets + (id === 'swarm' ? Math.floor(L.c / 5) : 0), sp = 13;
      for (let i = 0; i < n && r.pj.length < 48; i++) { const a = yaw + (i - (n - 1) / 2) * 0.2, pt = pitch + 0.12 + (i % 2) * 0.06; r.pj.push({ k: 0, x: ox, y: oy, z: eye - 0.2, vx: -Math.sin(a) * Math.cos(pt) * sp, vy: -Math.cos(a) * Math.cos(pt) * sp, vz: Math.sin(pt) * sp, ttl: 3, dmg: base, crit, critX, R: (D.blast || 1.4) * D.blastK, home: D.home || 3, D, gid: id }); }
      return;
    }
    if (D.saw) {   /* 🪚 Buzzsaw: one blade (two for the Twin Reaper) */
      const n = D.saws || 1, bounce = D.saw.bounce + (id === 'saw' ? Math.floor(L.c / 5) : 0);
      for (let i = 0; i < n && r.pj.length < 48; i++) { const a = yaw + (n > 1 ? (i - (n - 1) / 2) * 0.24 : 0); r.pj.push({ k: 1, x: ox, y: oy, z: Math.max(0.6, eye - 0.35), vx: -Math.sin(a) * D.saw.speed, vy: -Math.cos(a) * D.saw.speed, vz: 0, ttl: D.saw.life, bounce, dmg: base, crit, critX, hitT: {}, D, gid: id }); }
      return;
    }
    const ctx = bsmCtx(s, D, id, now, base), targets = r.ents.filter((e) => e.hp > 0 && !e.under && !e.faded);
    const chainN = D.chain ? D.chain.n + D.chainAdd + (id === 'plasma' ? Math.floor(L.c / 4) : 0) : 0;
    const maxPierce = (D.pierce || 1) + (aug.pierce || 0);
    for (const [a, pt] of dirs) {
      const ray = G.bsmRay(ox, oy, +a, +pt, targets, D.range, eye, D.rail ? null : r.obs, r.W, r.D);
      let hits = ray.hits;
      if (aug.homingRadius > 0 && !hits.length) {
        let bestE = null, bestPerp = aug.homingRadius, bestProj = 0;
        const maxT = Math.min(ray.end, D.range);
        for (const e of targets) {
          if (e.hp <= 0) continue;
          const rx = e.x - ox, ry = e.y - oy, proj = rx * ray.dx + ry * ray.dy;
          if (proj <= 0 || proj > maxT) continue;
          const perp = Math.hypot(rx - ray.dx * proj, ry - ray.dy * proj) - G.ENEMIES[e.k].r;
          if (perp <= bestPerp && (D.rail || !G.bsmBlocked(ox, oy, e.x, e.y, r.obs, 1.1))) { bestPerp = perp; bestE = e; bestProj = proj; }
        }
        if (bestE) hits = [[bestProj, bestE]];
      }
      hits.slice(0, maxPierce).forEach(([t, e], k) => {
        const c = Math.random() < crit, hitDmg = base * (c ? critX : 1) * (D.rail ? 1 + 0.3 * k : 1) * G.gunRangeMult(D, t);
        bsmDeal(s, ctx, e, hitDmg, c, D.rail ? undefined : ox, D.rail ? undefined : oy, k === 0);
        if (D.splash) { const ix = ox + ray.dx * t, iy = oy + ray.dy * t; for (const o of r.ents) if (o !== e && o.hp > 0 && Math.hypot(o.x - ix, o.y - iy) < D.splash) bsmDeal(s, ctx, o, base * (D.splashK || 0.5), false, undefined, undefined, false, true); }
        if (aug.splashPct > 0) {
          send(s, { t: 'bsmFx', k: 'splash', x: r2(e.x), y: r2(e.y), r: aug.splashRadius });
          for (const o of r.ents) if (o !== e && o.hp > 0 && !o.under && !o.faded && Math.hypot(o.x - e.x, o.y - e.y) <= aug.splashRadius + G.ENEMIES[o.k].r) bsmDeal(s, ctx, o, hitDmg * aug.splashPct, false, e.x, e.y, false, true);
        }
        if (aug.ricochet > 0) {
          const rNear = targets.filter((o) => o !== e && o.hp > 0 && Math.hypot(o.x - e.x, o.y - e.y) <= aug.ricochetRange)
            .sort((u, v2) => Math.hypot(u.x - e.x, u.y - e.y) - Math.hypot(v2.x - e.x, v2.y - e.y))
            .slice(0, aug.ricochet);
          for (const o of rNear) {
            send(s, { t: 'bsmFx', k: 'rico', x: r2(e.x), y: r2(e.y), x2: r2(o.x), y2: r2(o.y) });
            bsmDeal(s, ctx, o, hitDmg * aug.ricochetDmg, false, e.x, e.y, false, true);
          }
        }
        if (chainN) {   /* 🌩️ lightning jumps to the closest enemy it hasn't hit yet, weaker each time */
          const done = new Set([e]); let from = e, dmg = base;
          for (let j = 0; j < chainN; j++) {
            let nx = null, nd = D.chain.r; for (const o of targets) { if (o.hp <= 0 || done.has(o)) continue; const dd = Math.hypot(o.x - from.x, o.y - from.y); if (dd < nd) { nd = dd; nx = o; } }
            if (!nx) break; done.add(nx); dmg *= D.chain.fall; const cc = Math.random() < crit; bsmDeal(s, ctx, nx, dmg * (cc ? critX : 1), cc, from.x, from.y, false, true); from = nx;
          }
        }
      });
    }
    bsmFinish(s, ctx, now);
  },
  bsmDescend(s) {
    const r = s.bsm; if (!s.inBsm || !r || !r.clear) return;
    if (Math.hypot(r.x - r.hatch[0], r.y - r.hatch[1]) > 3) return err(s, 'Walk onto the hatch first.');
    if (r.replay) { const b = s.p.bsm; toast(s, `↩️ Back to your saved floor B${b.cur || 1}.`, 'good'); return bsmStartFloor(s, Math.max(1, Math.min(b.cur || 1, G.bsmMaxFloor(b)))); }
    bsmStartFloor(s, r.depth + 1);
  },
  // Floor picker: your saved floor, any unlocked checkpoint (B1, B6, B11…) or a boss you've beaten (a replay)
  bsmGoto(s, m) {
    const b = s.p.bsm, d = m.d | 0, cur = b.cur || 1, replay = G.bsmBossFloor(d) && d <= b.best && d !== cur;
    if (d < 1 || d > G.bsmMaxFloor(b) || (d !== cur && d !== G.bsmCheckpoint(d) && !replay)) return err(s, 'Pick your saved floor, an unlocked checkpoint or a boss you have beaten.');
    if (s.inBsm && s.bsm) bsmStartFloor(s, d, replay); else if (replay) { s.bsmReplay = d; send(s, meState(s)); } else { b.cur = d; send(s, meState(s)); }
  },
  bsmGun(s, m) { const b = s.p.bsm; if (!G.GUNS[m.id] || !bsmHasGun(s, m.id)) return; b.gun = m.id; send(s, meState(s)); },
  bsmChain(s, m) {
    const r = s.bsm; if (!s.inBsm || !r) return;
    r.chain = m && m.on !== undefined ? !!m.on : !r.chain;
    if (!r.chain) r.nextAt = 0;
    else if (r.clear && !r.replay && !G.bsmBossFloor(r.depth) && !r.nextAt) r.nextAt = Date.now() + 2500;
    send(s, { t: 'bsmChain', on: r.chain, nextIn: r.nextAt ? Math.max(0, r.nextAt - Date.now()) : 0 }); send(s, meState(s));
  },
  bsmPack(s) {
    const r = s.bsm, b = s.p.bsm; if (!s.inBsm || !r || !r.room || !r.room.pap) return;
    if (Math.hypot(r.x - r.room.pap[0], r.y - r.room.pap[1]) > 3.2) return err(s, 'Walk up to the Pack-a-Punch first.');
    const id = b.gun, Gn = G.gunDef(id, b), lv = (r.pap && r.pap[id]) || 0;
    if (!Gn || lv >= G.BSM_PAP_MAX) return err(s, 'This gun is already Pack-a-Punch Tier III!');
    const cost = G.bsmPackCost(r.depth, lv); if (b.scrap < cost) return err(s, `Need 🔩 ${G.fmt(cost)} Scrap to Pack-a-Punch.`);
    b.scrap -= cost; r.pap[id] = lv + 1;
    toast(s, `⚡ ${Gn.icon} ${Gn.name} Pack-a-Punched to Tier ${r.pap[id]}!`, 'good');
    send(s, { t: 'bsmPack', id, lv: r.pap[id] }); send(s, meState(s));
  },
  bsmBuyGun(s, m) {
    const b = s.p.bsm, Gn = G.GUNS[m.id]; if (!Gn || b.guns[m.id] !== undefined) return;
    if (Gn.wonder && G.wonderParts(b).length < G.WONDER_PARTS.length) return err(s, `${Gn.name} needs all ${G.WONDER_PARTS.length} parts: beat the bosses on B10, B20 and B30.`);
    if (b.best < Gn.depth) return err(s, `Reach floor B${Gn.depth} first.`); if (b.scrap < Gn.unlock) return err(s, 'Not enough Scrap.');
    b.scrap -= Gn.unlock; b.guns[m.id] = { d: 0, r: 0, c: 0 }; b.gun = m.id; bump(s.p, 'bsmGuns'); toast(s, `${Gn.icon} ${Gn.name} unlocked and equipped! (Q / E switch guns)`, 'good'); send(s, meState(s));
  },
  bsmUpGun(s, m) {
    const b = s.p.bsm, Gn = G.GUNS[m.id], mod = G.GUN_MODS[m.mod] ? m.mod : 'd'; if (!Gn || b.guns[m.id] === undefined) return;
    const L = G.gunLv(b.guns[m.id]), lv = L[mod]; if (lv >= G.gunCap(b, m.id, mod)) return err(s, mod === 'd' && G.gunTier(b, m.id) < G.GUN_TIERS.length ? `Maxed out for now: reach the next kill tier with this gun for +10 Damage levels.` : 'Maxed out.');
    const c = G.modCost(m.id, mod, lv); if (b.scrap < c) return err(s, 'Not enough Scrap.');
    b.scrap -= c; L[mod] = lv + 1; b.guns[m.id] = L; bump(s.p, 'bsmUpgrades'); send(s, meState(s));
  },
  bsmPerk(s, m) {
    const b = s.p.bsm, P = G.PERKS[m.k]; if (!P || !Object.prototype.hasOwnProperty.call(G.PERKS, m.k)) return; const lv = b.perks[m.k] || 0;
    if (lv >= P.max) return err(s, 'Maxed out.'); const c = G.perkCost(m.k, lv); if (b.scrap < c) return err(s, 'Not enough Scrap.');
    b.scrap -= c; b.perks[m.k] = lv + 1; bump(s.p, 'bsmUpgrades');
    if (s.bsm && m.k === 'vitality') { const mx = G.bsmMaxHp(b); s.bsm.hp += mx - s.bsm.max; s.bsm.max = mx; }
    send(s, meState(s));
  },
  // 🎨 gun variants: buy one (needs its boss floor beaten and the base gun), then pick it per gun (or null = the plain gun)
  bsmBuyVar(s, m) {
    const b = s.p.bsm, vid = typeof m.v === 'string' && Object.prototype.hasOwnProperty.call(G.GUN_VARIANTS, m.v) ? m.v : null; if (!vid) return; const V = G.GUN_VARIANTS[vid];
    if (b.vars[vid]) return err(s, 'You already own it.'); if (!G.variantOpen(b, vid)) return err(s, `Beat the boss on B${V.floor} first.`);
    if (b.guns[V.base] === undefined) return err(s, `Unlock the ${G.GUNS[V.base].name} first.`);
    const c = G.variantCost(vid); if (b.scrap < c) return err(s, 'Not enough Scrap.');
    b.scrap -= c; b.vars[vid] = 1; b.gv[V.base] = vid; b.gun = V.base; bump(s.p, 'bsmVariants'); toast(s, `${V.icon} ${V.name} unlocked and equipped! ${V.desc}.`, 'good'); send(s, meState(s));
  },
  bsmVar(s, m) {
    const b = s.p.bsm, id = m.id; if (!G.GUNS[id] || b.guns[id] === undefined || !Object.prototype.hasOwnProperty.call(G.GUNS, id)) return;
    if (m.v === null || m.v === undefined || m.v === '') delete b.gv[id];
    else { const V = typeof m.v === 'string' && Object.prototype.hasOwnProperty.call(G.GUN_VARIANTS, m.v) && G.GUN_VARIANTS[m.v]; if (!V || V.base !== id || !b.vars[m.v]) return; b.gv[id] = m.v; }
    send(s, meState(s));
  },
  // test servers only (BSM_TEST=1): jump to a floor, set records / Scrap / kills, god mode
  bsmDev(s, m) {
    if (!process.env.BSM_TEST) return; const b = s.p.bsm;
    if (isFinite(+m.best)) b.best = +m.best; if (isFinite(+m.scrap)) b.scrap = +m.scrap; if (m.gk && typeof m.gk === 'object') for (const [k, v] of Object.entries(m.gk)) if (G.GUNS[k]) b.gk[k] = +v || 0;
    if (m.guns) for (const id of G.GUN_IDS) if (b.guns[id] === undefined) b.guns[id] = { d: 0, r: 0, c: 0 };
    if (s.bsm && m.god !== undefined) s.bsm.god = !!m.god;
    if (s.bsm && isFinite(+m.hp)) s.bsm.hp = s.bsm.max = +m.hp;
    if (s.bsm && isFinite(+m.floor)) bsmStartFloor(s, Math.max(1, +m.floor | 0), !!m.replay);
    if (s.bsm && m.release) bsmRelease(s);
    if (s.bsm && isFinite(+m.bossHp)) for (const e of s.bsm.ents) if (G.ENEMIES[e.k].boss) e.hp = e.max * +m.bossHp;
    if (s.bsm && m.kill) for (const e of s.bsm.ents) if (!G.ENEMIES[e.k].boss || m.kill === 'all') e.hp = 0;
    if (isFinite(+m.cores)) { bsmAug.ensure(s.p).cores = Math.max(0, +m.cores | 0); send(s, bsmAug.statePayload(s)); }
    if (isFinite(+m.strikeCharge)) { const a = bsmAug.ensure(s.p); a.strikeCharge = Math.max(0, Math.min(100, +m.strikeCharge)); a.strikeKills = Math.floor((a.strikeCharge / 100) * BSM_AUG.STRIKE.killsToCharge); a.strikeLastAt = 0; send(s, bsmAug.statePayload(s)); }
    send(s, meState(s));
  },
};
/* 🔑 logged in: change the password / make a new recovery code. Both need the current password (an unlocked PC isn't enough);
   5 wrong passwords per session. Changing the password logs out every OTHER device. */
async function acctAction(s, m, fn) {
  if (s.pwBusy) return; const acct = acctOf(s.p); if (!acct) return err(s, 'Account not found.');
  if ((s.pwFails || 0) >= 5) return err(s, 'Too many wrong passwords. Log out and back in to try again.');
  s.pwBusy = true;
  try { if (!(await checkPass(acct, m.pass))) { s.pwFails = (s.pwFails || 0) + 1; return err(s, 'Your current password is wrong.'); } await fn(acct); save(); }
  finally { s.pwBusy = false; }
}
const acctHandlers = {
  changePass(s, m) {
    const np = typeof m.newPass === 'string' ? m.newPass : '';
    if (np.length < 6 || np.length > 64) return err(s, 'New password must be 6–64 characters.');
    acctAction(s, m, async (acct) => { await setPass(acct, np); dropTokens(s.p, s.token); toast(s, '🔒 Password changed. Other devices were logged out.', 'good'); send(s, { t: 'passChanged' }); }).catch((e) => console.error('changePass', e));
  },
  newRecovery(s, m) {
    acctAction(s, m, async (acct) => { const c = await newRecovery(acct); send(s, { t: 'recoveryCode', code: c, why: 'new', at: acct.rAt }); }).catch((e) => console.error('newRecovery', e));
  },
};
// ===== Mountain Express
function freightView(p, now) {
  const job = p.freight, sim = sims.get(p.id), lines = sim ? sim.lines : [];
  const fOpts = {
    worksDrill: G.worksEffects(workStages()).drill,
    overclockEnd: event && event.type === 'overclock' ? (event.ends || 0) : 0,
    turboMult: 1 + 0.05 * G.shopLv(p, 'drill'),
    prodBoosts: p.boosts, cash: p.cash
  };
  if (job && job.next > now) {
    const leftMs = Math.max(0, (job.result ? job.next : job.end) - now);
    const out = { ...job, left: Math.ceil(leftMs / 1000), leftMs };
    if (!job.result) out.forecast = G.freightForecast(lines, job, now, fOpts);
    return out;
  }
  const rates = p.rates.exp || {}, local = G.freightOffer(rates, now, false);
  if (!local) return null;
  const offer = { local, summit: G.freightOffer(rates, now, true), pay: Math.max(1, Math.round(prodRate(p) * 30)) };
  offer.forecast = G.freightForecast(lines, offer, now, fOpts);
  return offer;
}
const handlers = {
  freight(s, m) {
    const p = s.p, now = Date.now(), view = freightView(p, now);
    if (!view || !view.local || typeof m.rush !== 'boolean') return;
    const route = m.rush ? view.summit : view.local;
    if (m.ore !== route.ore || m.target !== route.target) { send(s, meState(s)); return err(s, 'Departure changed. Check Goals for the new load.'); }
    p.freight = { ...route, asc: p.asc || 0, count: 0, pay: view.pay * (m.rush ? 2 : 1), end: now + route.seconds * 1000, next: now + 600000 };
    toast(s, '🚂 Loading ' + G.ITEMS[route.ore].name + ' for Mountain Express!', 'good');
    send(s, meState(s));
  },
  ...acctHandlers,
  ...mineHandlers,
  ...bsmHandlers,
  ...pkr.handlers,
  ...purr.handlers,
  ...pads.handlers,
  ...robots.handlers,
  ...padsLaunch.handlers,
  ...bsmAug.handlers,
  bsmStrikeFire(s, m) {
    const r = s.bsm;
    if (!s.inBsm || !r) return err(s, 'Enter the Basement to call an Orbital Tactical Strike.');
    if (r.hold) bsmRelease(s);
    const strike = bsmAug.handlers.bsmStrikeFire(s, m);
    if (!strike) return;
    const now = Date.now(), ser = r.serial, tx = r.W / 2, ty = r.D / 2;
    send(s, { t: 'bsmFx', k: 'strike', x: r2(tx), y: r2(ty), r: 14 });
    const ctx = bsmCtx(s, null, s.p.bsm.gun, now, 0);
    for (const e of r.ents) {
      if (e.hp <= 0 || e.inv || e.under) continue;
      const E = G.ENEMIES[e.k];
      const dmg = Math.max(1, e.max * (E.boss ? strike.bossDmgPct : strike.normalDmgPct));
      bsmDeal(s, ctx, e, dmg, true, tx, ty, false, true);
      if (r.serial !== ser) return;
    }
    bsmFinish(s, ctx, now);
  },
  ...liveOps.handlers,
  ...empire.handlers,
  ...mineV2.handlers,
  ...skyline.handlers,
  ...fever.handlers,
  ...lucky.handlers,
  ...mastery.handlers,
  ...worldEvents.handlers,
  ...guildWars.handlers,
  padBuy(s, m) {
    const before = s.p.padProto && s.p.padProto.floors && s.p.padProto.floors[s.p.padProto.floor] ? s.p.padProto.floors[s.p.padProto.floor].owned.length : 0;
    pads.handlers.padBuy(s, m);
    const after = s.p.padProto && s.p.padProto.floors && s.p.padProto.floors[s.p.padProto.floor] ? s.p.padProto.floors[s.p.padProto.floor].owned.length : 0;
    if (after > before) {
      fever.recordAction(s, 'padBuy', 1);
      lucky.onPadBought(s, 1);
      mastery.grantXp(s, 'padBuy', 1);
      worldEvents.contribute(s, 1);
      guildWars.recordGuildAction(s.p, 'padBulk', 1);
    }
  },
  padBuyBulk(s, m) {
    const pr = s.p && s.p.padProto;
    const reqFloor = m && m.floor !== undefined ? Number(m.floor) : (pr ? pr.floor : 0);
    const floorIdx = Number.isInteger(reqFloor) ? reqFloor : (pr ? pr.floor : 0);
    const before = pr && pr.floors && pr.floors[floorIdx] && Array.isArray(pr.floors[floorIdx].owned)
      ? pr.floors[floorIdx].owned.length
      : 0;
    pads.handlers.padBuyBulk(s, m);
    const prAfter = s.p && s.p.padProto;
    const after = prAfter && prAfter.floors && prAfter.floors[floorIdx] && Array.isArray(prAfter.floors[floorIdx].owned)
      ? prAfter.floors[floorIdx].owned.length
      : 0;
    const boughtCount = Math.max(0, after - before);
    if (boughtCount > 0) {
      fever.recordAction(s, 'padBuy', boughtCount);
      lucky.onPadBought(s, boughtCount);
      mastery.grantXp(s, 'padBuy', boughtCount);
      worldEvents.contribute(s, boughtCount);
      guildWars.recordGuildAction(s.p, 'padBulk', boughtCount);
    }
  },
  roboBuy(s, m) {
    const before = s.p && s.p.robots && Array.isArray(s.p.robots.inv) ? s.p.robots.inv.length : 0;
    robots.handlers.roboBuy(s, m);
    const after = s.p && s.p.robots && Array.isArray(s.p.robots.inv) ? s.p.robots.inv.length : 0;
    if (after > before) {
      fever.recordAction(s, 'robotBuy');
      mastery.grantXp(s, 'robotBuy');
    }
  },
  roboMerge(s, m) {
    const before = s.p && s.p.robots && Array.isArray(s.p.robots.inv) ? s.p.robots.inv.length : 0;
    robots.handlers.roboMerge(s, m);
    const after = s.p && s.p.robots && Array.isArray(s.p.robots.inv) ? s.p.robots.inv.length : 0;
    if (after < before) {
      const mergedCount = Math.max(1, Math.floor((before - after) / 2));
      fever.recordAction(s, 'robotBuy');
      mastery.grantXp(s, 'robotMerge', mergedCount);
    }
  },
  ...raid.handlers,
  raidVaultCollect(s, m) {
    const before = s.p && s.p.raid && Array.isArray(s.p.raid.crates) ? s.p.raid.crates.length : 0;
    raid.handlers.raidVaultCollect(s, m);
    const after = s.p && s.p.raid && Array.isArray(s.p.raid.crates) ? s.p.raid.crates.length : 0;
    if (before > 0 && after < before) {
      fever.recordAction(s, 'orbCollect');
      mastery.grantXp(s, 'padBuy', 2);
    }
  },
  ...prison.handlers,
  // New players choose where their tower stands: { cx, cy } moves the starter plot there, { keep: true } keeps it.
  // Allowed once, before you build anything on your plot (so nothing can be lost by moving).
  pickPlot(s, m) {
    const p = s.p;
    if (p.plotPicked) {   /* 🏡 move an existing tower: everything comes along */
      if (m.keep) return;
      const cx = m.cx | 0, cy = m.cy | 0;
      if (G.ck(cx, cy) === G.ck(p.home[0], p.home[1])) return toast(s, '🏠 Your tower already stands here.');
      if (s.inMine || s.inBsm) return err(s, 'Leave the mine first.');
      const wait = (p.plotMovedAt || 0) + PLOT_MOVE_GAP - Date.now();
      if (wait > 0) return err(s, `You moved recently. You can move again in ${Math.ceil(wait / 60000)} min.`);
      if (!claimable(cx, cy)) return err(s, 'That plot is taken, a street, or not open yet. Pick a free one.');
      const oldK = relocateTower(p, [cx, cy]); p.plotMovedAt = Date.now();
      baseChanged(p, [oldK, G.ck(cx, cy)]);
      for (const o of sessions.values()) if (o !== s && o.f > 0 && o.towerId === p.id) { const sp = homeSpawn(p); tpTo(o, sp.x, sp.y, 0); toast(o, `🏡 ${p.name} moved their tower, so you were taken outside.`); }
      const sp = homeSpawn(p); tpTo(s, sp.x, sp.y, 0); send(s, meState(s));
      const [dx, dy] = G.districtOfChunk(cx, cy);
      toast(s, `🏡 Your tower moved to ${G.districtName(districtIndex(dx, dy))}! Every floor and machine came with it.`, 'good');
      return maybeExpandFrontier();
    }
    const oldK = G.ck(p.home[0], p.home[1]);
    if (m.keep) { p.plotPicked = true; send(s, meState(s)); return toast(s, '🏡 This is home! Good luck, tycoon.', 'good'); }
    const cx = m.cx | 0, cy = m.cy | 0, k = G.ck(cx, cy);
    if (k === oldK) { p.plotPicked = true; send(s, meState(s)); return toast(s, '🏡 This is home! Good luck, tycoon.', 'good'); }
    if (!claimable(cx, cy)) return err(s, 'That plot is taken or not open yet. Pick a free one.');
    if (s.inMine) return err(s, 'Leave the mine first.');
    delete W.claims[oldK];
    p.home = [cx, cy]; p.claims = [k]; W.claims[k] = p.id;
    p.machines = []; starterLayout(p); p.rates = { exp: {}, imp: {} }; p.floors = 1; p.plotPicked = true;
    baseChanged(p, [oldK, k]);
    const sp = homeSpawn(p); tpTo(s, sp.x, sp.y, 0);
    send(s, meState(s));
    const [dx, dy] = G.districtOfChunk(cx, cy);
    toast(s, `🏡 Welcome to your new plot in ${G.districtName(districtIndex(dx, dy))}!`, 'good');
    maybeExpandFrontier();
  },
  // World Map view: { x, y } in tiles to look around there, or { x: null } to go back to normal
  view(s, m) {
    if (s.inMine || !s.chunk) return;
    if (m.x === null || m.x === undefined) { if (!s.view) return; s.view = null; return resub(s); }
    const x = +m.x, y = +m.y; if (!isFinite(x) || !isFinite(y)) return;
    const [cx, cy] = G.chunkOf(x, y); if (s.view && s.view.cx === cx && s.view.cy === cy) return;
    s.view = { cx, cy }; resub(s);
  },
  move(s, m) {
    if (s.inMine) return;
    const x = +m.x, y = +m.y; if (!isFinite(x) || !isFinite(y)) return;
    { const z = +m.z; s.pz = isFinite(z) && !s.inMine && !s.f ? Math.max(0, Math.min(60, z)) : 0; }   /* standing height on the 🧗 Sky Climb */
    if (s.pz > 0) { const n = G.pkCpAt(x, y, s.pz); if (n > (s.pkCp || 0)) s.pkCp = n; const S0 = G.PARKOUR.start; if (Math.abs(s.pz - S0.h) < 0.3 && dist(x, y, S0.x, S0.y) < 2) s.pkAssist = false; }   /* 🚩 checkpoints reached this session; back on the start pad = a fresh timed run */
    { const a = +m.a, l = +m.l; if (isFinite(a)) s.lookA = Math.atan2(Math.sin(a), Math.cos(a)); if (isFinite(l)) s.lookL = Math.max(-1.5, Math.min(1.5, l)); }   /* where they look (cosmetic) */
    const now = Date.now(), dt = Math.min(1, (now - s.lastMove) / 1000); s.lastMove = now;
    const sp = G.walkSpeed * G.SPRINT;
    if (s.stunUntil > now || dist(x, y, s.x, s.y) > sp * Math.max(dt, 0.1) * 1.6 + 0.6 + (s.dashUntil > now ? G.BOSS.dodgeDist : 0) || (solidAt(x, y, s, s.f) && !solidAt(s.x, s.y, s, s.f)) || wallBlocked(s, s.x, s.y, x, y))
      return send(s, { t: 'tp', x: s.x, y: s.y, f: s.f });
    bump(s.p, 'distance', dist(x, y, s.x, s.y));
    setPos(s, x, y);
  },
  dodge(s) {
    const now = Date.now(); if ((s.inMine && !s.inBsm) || s.stunUntil > now || now - (s.dodgeAt || 0) < (s.inBsm ? G.bsmDodgeCd(s.p.bsm) : G.BOSS.dodgeCd) * 0.95) return;
    s.dodgeAt = now; s.dodgeUntil = now + G.BOSS.dodgeIframes; s.dashUntil = now + 450; s.jumpN = ((s.jumpN || 0) + 1) % 1000;
  },
  // Jumps and ragdolls are cosmetic: they only change what nearby players see (jump counter / ragdoll seed in the snapshot)
  jump(s) { s.jumpN = ((s.jumpN || 0) + 1) % 1000; s.jumpAt = Date.now(); },
  rag(s, m) {
    const now = Date.now(); if (s.inMine || now - (s.ragAt || 0) < 2500) return;
    const c = (v, a) => Math.max(-a, Math.min(a, +v || 0));
    s.ragAt = now; s.ragSeed = (m && m.seed | 0) || 1; s.ragV = [c(m && m.vx, 16), c(m && m.vy, 16), c(m && m.vz, 10)];
  },
  elevator(s, m) {
    // ride the elevator of whichever tower you're standing in
    const p = s.f > 0 ? db.players[s.towerId] : ownerOfTile(Math.floor(s.x), Math.floor(s.y)); if (!p) return;
    const F = G.footOf(p.home); if (!G.inFoot(F, s.x, s.y) || (p.id !== s.p.id && dist(s.x, s.y, F.elev.x + 1, F.elev.y + 1) > 2.5)) return;   // in your own tower: from anywhere (floor hotkeys)
    const f = m.f | 0; if (f < 0 || f >= p.floors || f === s.f) return;
    s.towerId = f > 0 ? p.id : null;
    tpTo(s, F.elev.x + 1, F.elev.y + 2.6, f, { ding: true }); s.towerId = f > 0 ? p.id : null;
  },
  // ---- conveyor lines ----
  // { f, slot? }: buy a dropper -> conveyor -> export line in a free slot on floor f (the first free one if no slot given)
  // ===== Module bench. Only a quote for the selected floor goes over the wire.
  modules(s, m) {
    const p = s.p, f = m.f, sim = sims.get(p.id);
    if (!sim || !Number.isInteger(f) || f < 0 || f >= p.floors) return;
    const lines = sim.lines.filter(L => L.f === f).sort((a,b) => a.slot - b.slot);
    const allowed = remoteOk(s, f);
    if (m.id !== undefined) {
      if (!allowed) return err(s, REMOTE_ERR);
      if (typeof m.id !== 'string' || !Object.hasOwn(G.MODULES, m.id) || m.asc !== (p.asc || 0)) return;
      const L = lines.find(q => q.slot === m.slot);
      if (!L || L.dropper.mod === m.id) return;
      const cost = G.moduleFee(L.af, L.slot, L.dropper.mod);
      if (cost !== m.fee) return err(s, 'Socket changed. Reopen Modules to check the fee.');
      if (cost > p.cash) return err(s, 'Swapping costs $' + G.fmt(cost) + '.');
      p.cash -= cost; if (cost) bump(p, 'cashSpent', cost);
      L.dropper.mod = m.id;
      baseChanged(p, p.claims); send(s, meState(s)); sfxTo(s, 'upgrade');
    }
    const eff = effects(), drill = (1 + eff.drill) * bm(p, 'prod') * (1 + .05 * G.shopLv(p, 'drill'));
    const gildK = (1 + eff.gild) * (1 + .1 * G.shopLv(p, 'gild'));
    const rows = lines.map(L => {
      const price = sellPrice(L.t, p) * (1 - (p.workShare || 0)) * bm(p, 'cash');
      function preview(id) {
        const v = G.lineSpec(L.dropper, id), rate = Math.min(v.rate * drill, L.cap);
        const gild = vipGild(p, f, Math.min(1, v.gild * gildK));
        const ips = price * rate * (L.baseMult * v.value * (1 + gild * (G.GILD_MULT - 1)) + L.exp);
        return { id, rate, gild, ips, limited: v.rate * drill > L.cap };
      }
      return { slot: L.slot, fee: G.moduleFee(L.af,L.slot,L.dropper.mod), current: preview(L.dropper.mod || null),
        options: Object.keys(G.MODULES).map(preview) };
    });
    send(s, { t:'modules', f, allowed, rows, asc:p.asc || 0 });
  },
  buyLine(s, m) {
    const p = s.p, f = m.f | 0; if (f < 0 || f >= p.floors) return err(s, 'You have not built that floor yet.');
    if (!remoteOk(s, f)) return err(s, REMOTE_ERR);
    const F = G.footOf(p.home), used = G.usedSlots(p.machines, F, f);
    if (used.size >= G.LINES.PER_FLOOR) return err(s, `Floor ${f + 1} is full (${G.LINES.PER_FLOOR} lines). Build a higher floor for more.`);
    let slot = m.slot === undefined ? -1 : m.slot | 0;
    if (slot < 0 || slot >= G.LINES.PER_FLOOR || used.has(slot)) { slot = 0; while (used.has(slot)) slot++; }
    const cost = G.lineCost(G.absF(p.asc, f), used.size); if (p.cash < cost) return err(s, `A new line on floor ${f + 1} costs $${G.fmt(cost)}.`);
    const parts = newLine(p, F, f, slot);
    if (parts.some((q) => baseOf(p).grid.has(K3(q.x, q.y, f)))) return err(s, 'Something is in the way of that line.');
    p.cash -= cost; p.machines.push(...parts); shinyParts(p, parts); p.plotPicked = true; bump(p, 'linesBought'); bump(p, 'cashSpent', cost);
    baseChanged(p, p.claims); send(s, meState(s)); sfxTo(s, 'upgrade');
    toast(s, `🛒 New conveyor line on floor ${f + 1} (${used.size + 1}/${G.LINES.PER_FLOOR}) dropping ${G.ITEMS[parts[0].r].name}!`, 'good');
  },
  // { f }: fill every free line slot on floor f, cheapest first, as far as cash allows (Lines menu "Buy all")
  buyAllLines(s, m) {
    const p = s.p, f = m.f | 0; if (f < 0 || f >= p.floors) return err(s, 'You have not built that floor yet.');
    if (!remoteOk(s, f)) return err(s, REMOTE_ERR);
    const F = G.footOf(p.home), used = G.usedSlots(p.machines, F, f); let n = 0, spent = 0;
    if (used.size >= G.LINES.PER_FLOOR) return err(s, `Floor ${f + 1} is full (${G.LINES.PER_FLOOR} lines).`);
    for (let slot = 0; slot < G.LINES.PER_FLOOR; slot++) {
      if (used.has(slot)) continue;
      const cost = G.lineCost(G.absF(p.asc, f), used.size); if (p.cash < cost) break;
      const parts = newLine(p, F, f, slot); if (parts.some((q) => baseOf(p).grid.has(K3(q.x, q.y, f)))) continue;
      p.cash -= cost; spent += cost; p.machines.push(...parts); shinyParts(p, parts); used.add(slot); n++; bump(p, 'linesBought'); bump(p, 'cashSpent', cost);
    }
    if (!n) return err(s, `The next line on floor ${f + 1} costs $${G.fmt(G.lineCost(G.absF(p.asc, f), used.size))}.`);
    p.plotPicked = true; baseChanged(p, p.claims); send(s, meState(s)); sfxTo(s, 'upgrade');
    toast(s, `🛒 Bought ${n} line${n > 1 ? 's' : ''} on floor ${f + 1} for $${G.fmt(spent)} (${used.size}/${G.LINES.PER_FLOOR})${used.size < G.LINES.PER_FLOOR ? '' : ': floor full!'}`, 'good');
  },
  // { f, slot }: swap the next free conveyor of a line for an Ore Upgrader (up to 2 per line)
  buyAddon(s, m) {
    const p = s.p, f = m.f | 0, slot = m.slot | 0, F = G.footOf(p.home), S = G.LINE_SLOTS[slot]; if (!S) return;
    if (!remoteOk(s, f)) return err(s, REMOTE_ERR);
    if (!G.usedSlots(p.machines, F, f).has(slot)) return err(s, 'Buy that line first.');
    const y = F.y0 + S.row, at = (i) => p.machines.find((q) => q.x === F.x0 + S.x0 + i && q.y === y && (q.f || 0) === f);
    const have = G.LINES.UPG_AT.filter((i) => at(i) && at(i).k === 'upgrader').length, next = G.LINES.UPG_AT.find((i) => at(i) && at(i).k === 'belt');
    if (next === undefined) return err(s, 'That line already has all its Ore Upgraders.');
    const cost = G.addonCost(G.absF(p.asc, f) + slot / 10, have); if (p.cash < cost) return err(s, `An Ore Upgrader for this line costs $${G.fmt(cost)}.`);
    const belt = at(next); p.cash -= cost; p.plotPicked = true; bump(p, 'upgradersAdded'); bump(p, 'cashSpent', cost);
    p.machines.splice(p.machines.indexOf(belt), 1, { k: 'upgrader', x: belt.x, y: belt.y, d: 0, f });
    baseChanged(p, p.claims); send(s, meState(s)); sfxTo(s, 'upgrade');
    toast(s, `✨ Ore Upgrader added (${have + 1}/${G.LINES.UPG_AT.length} on this line)!`, 'good');
  },
  // ---- upgrades ----
  // { x, y, f, n? }: one machine, n levels (n = 99 means "as far as you can afford")
  upgrade(s, m) {
    const p = s.p, q = findMachine(p, m); if (!q) return;
    if (!G.canUpgrade(q.k)) return err(s, `${G.MACHINES[q.k].name}s don't have upgrades.`);
    if (!remoteOk(s, q.f || 0)) return err(s, REMOTE_ERR);
    p.plotPicked = true;
    const r = upgradeMachines(p, [q], Math.max(1, Math.min(99, m.n | 0 || 1))); if (q.k === 'dropper') syncBelts(p);
    if (!r.levels) return err(s, G.levelOf(q) >= G.maxLevel(q.k) ? 'Already at max level!' : `Upgrade costs $${G.fmt(G.upgradeCost(q.k, G.levelOf(q), 0, G.linePos(p.home, q, p.asc)))}.`);
    baseChanged(p, p.claims); send(s, meState(s)); sfxTo(s, 'upgrade');
    bump(p, 'upgradesBought', r.levels || 1); bump(p, 'cashSpent', r.spent);
    toast(s, `⬆️ ${G.MACHINES[q.k].name} → ${G.tierName(q.k, G.levelOf(q))} (${G.tierStat(q.k, G.levelOf(q))}) for $${G.fmt(r.spent)}`, 'good');
  },
  // 🧗 reached the top of the Sky Climb (server checks you stand on the top platform; one reward per day)
  pkTop(s, m) {
    const p = s.p, T = G.PARKOUR.top; if (s.inMine || s.f || dist(s.x, s.y, T.x, T.y) > Math.max(T.sx, T.sy) || !(s.pz >= T.h - 0.3)) return;
    let tm = '';   /* ⏱️ a run from the start pad without checkpoint jumps is timed; the best one is kept */
    { const ms = Math.round(+(m && m.ms)), d0 = today(); if (p.pkBestD !== d0) { p.pkBest = 0; p.pkBestD = d0; }   /* ⏱️ best time is for today's course */
      if (!s.pkAssist && isFinite(ms) && ms >= 20000 && ms < 3600000) { const best = !p.pkBest || ms < p.pkBest; if (best) p.pkBest = ms; tm = ` ⏱️ ${(ms / 1000).toFixed(1)} s${best ? ' (new best!)' : ` (best ${(p.pkBest / 1000).toFixed(1)} s)`}.`; } }
    const d = today(); if (p.pkDay === d) return toast(s, `🧗 Top again!${tm} Today's reward is already taken: come back tomorrow.`, tm ? 'good' : 'info');
    p.pkDay = d; bump(p, 'skyClimbs'); giveKey(p, 'rare'); const cash = rewardCash(p, 200 * p.level, 600); gain(p, cash, s, 'skyclimb'); gainXP(p, G.xpForLevel(p.level) * 0.5, s);
    send(s, meState(s)); sfxTo(s, 'medal'); toast(s, `🧗 SKY CLIMB!${tm} +$${G.fmt(cash)}, half a level of XP and a 💎 Rare Crate key. Come back tomorrow for another.`, 'good');
    sysChat(`🧗 ${p.name} reached the top of the Sky Climb!`, 'rare');
  },
  // 🚩 from the foot of the Sky Climb, go back up to the last checkpoint you reached this session (that run is no longer timed)
  pkCp(s) {
    const n = s.pkCp || 0, S0 = G.PARKOUR.start; if (s.inMine || s.f || !n || s.pz > 1 || dist(s.x, s.y, S0.x, S0.y) > 6) return;
    const q = G.PARKOUR.CP[n - 1]; s.pz = q.h; s.pkAssist = true; tpTo(s, q.x, q.y, 0, { z: q.h });
  },
  // { scope: 'all' | 'kind' | 'line', k?, f?, x?, y?, max? }: raise many machines, cheapest level first, as far as cash allows
  upgradeMany(s, m) {
    const p = s.p; let list;
    if (m.scope === 'slot' || m.scope === 'floor') {   /* Lines menu "Max": a whole line / floor to 100% (missing Ore Upgraders AND every level), cheapest first, as far as cash allows */
      const f = m.f | 0; if (f < 0 || f >= p.floors) return;
      if (!remoteOk(s, f)) return err(s, REMOTE_ERR);
      const slots = m.scope === 'slot' ? [m.slot | 0] : [...Array(G.LINES.PER_FLOOR).keys()]; if (!G.LINE_SLOTS[slots[0]]) return;
      const r = maxLines(p, f, slots);
      if (r.lines === 0) return err(s, m.scope === 'slot' ? 'Buy that line first.' : 'Buy a line on that floor first.');
      if (!r.levels && !r.adds) return err(s, r.left ? `Not enough cash: the next step costs $${G.fmt(r.next)}.` : (m.scope === 'slot' ? 'That line is already maxed!' : 'This floor is already maxed!'));
      p.plotPicked = true; syncBelts(p); baseChanged(p, p.claims); send(s, meState(s)); sfxTo(s, 'upgrade');
      bump(p, 'upgradesBought', r.levels); bump(p, 'cashSpent', r.spent);
      return toast(s, `⏫ ${r.levels} upgrade${r.levels === 1 ? '' : 's'}${r.adds ? ` + ${r.adds} Ore Upgrader${r.adds > 1 ? 's' : ''}` : ''} for $${G.fmt(r.spent)}${r.left ? ` · next step $${G.fmt(r.next)}` : m.scope === 'slot' ? ' · line maxed! ✅' : ' · floor maxed! ✅'}`, 'good');
    }
    if ((m.scope === 'all' || m.scope === 'kind') && !G.shopLv(p, 'station')) return err(s, '🔒 "Upgrade all" needs the 🔧 Upgrade Station perk (⭐ 2, Perks → Tower, K).');
    if (m.scope !== 'line' && !G.shopLv(p, 'linesMenu') && (typeof m.f !== 'number' || !remoteOk(s, m.f | 0))) return err(s, REMOTE_ERR);
    if (m.scope === 'line') {
      return err(s, 'Conveyors speed up by themselves when you upgrade the line\'s dropper.');
    } else if (!list) {   /* slot / floor already picked their machines above */
      const floor = typeof m.f === 'number' ? m.f | 0 : null;
      list = p.machines.filter((q) => G.canUpgrade(q.k) && (m.scope === 'all' || q.k === m.k) && (floor === null || (q.f || 0) === floor));
    }
    const fl = typeof m.f === 'number' ? [m.f | 0] : [...Array(p.floors).keys()], lines = m.scope === 'all' ? fillEmptyFloors(s, fl) : { n: 0 };   /* empty floors get lines first */
    const ups = m.scope === 'all' ? addUpgradersAll(s, fl) : { n: 0 };   /* then every line's missing Ore Upgraders */
    if (lines.n || ups.n) { p.plotPicked = true; baseChanged(p, p.claims); if (m.scope === 'all') { const floor = typeof m.f === 'number' ? m.f | 0 : null; list = p.machines.filter((q) => G.canUpgrade(q.k) && (floor === null || (q.f || 0) === floor)); } }
    const bought = [lines.n ? `🛒 ${lines.n} new line${lines.n > 1 ? 's' : ''} on ${lines.floors} empty floor${lines.floors > 1 ? 's' : ''} ($${G.fmt(lines.spent)})` : '', ups.n ? `✨ ${ups.n} Ore Upgrader${ups.n > 1 ? 's' : ''} ($${G.fmt(ups.spent)})` : ''].filter(Boolean).join(' + ');
    if (!list.length) { if (bought) { send(s, meState(s)); sfxTo(s, 'upgrade'); return toast(s, bought, 'good'); } return; }
    p.plotPicked = true;
    const r = upgradeMachines(p, list, m.max ? 99 : 1); syncBelts(p);
    if (!r.levels) { if (bought) { send(s, meState(s)); sfxTo(s, 'upgrade'); return toast(s, bought + (list.every((q) => G.levelOf(q) >= G.maxLevel(q.k)) ? ' · everything else is maxed' : ' · no cash left for upgrades'), 'good'); }
      return err(s, list.every((q) => G.levelOf(q) >= G.maxLevel(q.k)) ? 'Everything there is already maxed!' : 'Not enough cash for the next upgrade.'); }
    baseChanged(p, p.claims); send(s, meState(s)); sfxTo(s, 'upgrade');
    toast(s, `${bought ? bought + ' + ' : ''}⬆️ ${r.levels} upgrade${r.levels > 1 ? 's' : ''} on ${r.machines} machine${r.machines > 1 ? 's' : ''} for $${G.fmt(r.spent)}${r.left ? ` · ${r.left} can still go higher` : ' · all maxed!'}`, 'good');
  },
  // { n }: build up to n floors (as many as you can afford), within this floor set
  buildFloor(s) {
    const p = s.p; p.plotPicked = true;
    const cap = G.maxFloorsFor(p.asc);
    if (p.floors >= cap) return err(s, p.asc >= G.TOWER.MAX_ASC ? 'Your tower is as tall as it gets!' : `Floor set complete! Ascend from the Tower panel (V): your next run goes up to ${G.maxFloorsFor(p.asc + 1)} floors.`);
    const cost = floorPrice(p, p.floors);
    if (p.cash < cost) return err(s, `Floor ${p.floors + 1} costs ${G.fmt(cost)}.`);
    p.cash -= cost; p.floors++; bump(p, 'floorsBuilt', 1); floorsBuiltWorld(1); bump(p, 'cashSpent', cost);
    weekly.add(p,2,1,Date.now());
    gainXP(p, G.xpForLevel(p.level) * G.FLOOR_XP, s);   /* every floor = 40% of a level, so levels keep coming after an Ascension */
    const newOre = G.oreOfFloor(G.absF(p.asc, p.floors - 1)); if (G.oreOfFloor(G.absF(p.asc, p.floors - 2)) !== newOre) toast(s, `💎 New ore: floor ${p.floors} droppers drop ${G.ITEMS[newOre].name} (${G.fmt(G.orePriceAt(p.asc, p.floors - 1))} each)!`, 'good');
    baseChanged(p, p.claims); send(s, meState(s));
    toast(s, `🏗️ Floor ${p.floors} is built! Take the elevator up and fill it with machines.`, 'good');
    if (p.floors === cap) sysChat(`🏙️ ${p.name} topped out floor set ${p.asc + 1}: a ${p.floors}-floor skyscraper!`, 'rare');
  },
  // Ascend: once a floor set is full, reset cash and machines, keep every floor, sell for +50% more forever,
  // unlock the next 50 floors and that set's ores.
  ascend(s) {
    const p = s.p, cap = G.maxFloorsFor(p.asc);   /* runs grow: 50, 100, 150... floors */
    if (p.asc >= G.TOWER.MAX_ASC) return err(s, 'You have reached the final ascension!');
    if (p.floors < cap) return err(s, `Build all ${cap} floors first (${cap - p.floors} to go).`);
    if (s.inMine) return err(s, 'Leave the mine first.');
    checkRunGoals(s);   /* pay the top-out milestone before the run resets (Ascend comes right after the last floor) */
    const R = runReport(p), stars = R.stars; p.stars += stars; bump(p, 'ascensions'); bump(p, 'starsEarned', stars);   /* ⭐ F1: base + run bonus */
    p.run = { a: p.asc + 1, d: {} };   /* 🏁 run milestones start over */
    p.rs = { t: Date.now(), l: p.lifetime || 0, f: {} };   /* ⭐ F5: the next run starts now */
    p.asc++; p.cash = 500; p.vault = 0; p.floors = 1;   /* the Tower Core vault resets too (user 2026-11-19) */   // back to the first floor, with the next set's ores
    p.machines = []; starterLayout(p); p.rates = { exp: {}, imp: {} };
    baseChanged(p, p.claims);
    const sp = homeSpawn(p); tpTo(s, sp.x, sp.y, 0);
    send(s, meState(s));
    const set = G.ERA_SETS[p.asc];
    toast(s, `⭐ Ascended to ${set.name}! Everything sells for +${Math.round((G.ascSellMult(p.asc) - 1) * 100)}%, your tower starts again at floor 1 with richer ores and this run goes up to ${cap + G.TOWER.SET} floors, and you earned ⭐ ${stars} Prestige Stars. A free starter line waits on floor ${starterFloor(p) + 1}.`, 'good');
    sysChat(`⭐ ${p.name} ascended their tower to ${set.name} (ascension ${p.asc})!`, 'rare');
    send(s, { t: 'runReport', r: R.rep });   /* F5 card after the J7 ceremony */
    { const F = G.footOf(p.home); broadcast({ t: 'ascBeam', x: (F.x0 + F.x1) / 2, y: (F.y0 + F.y1) / 2, id: p.id }); }   /* J7: the sky beam, seen by everyone near */
  },

  // Tower Core: collect the offline vault, or pull the Overdrive lever. You must stand next to your own Core.
  coreCollect(s) {
    const p = s.p; if (!atCore(s)) return err(s, 'Walk up to the Tower Core in the middle of your ground floor.');
    const v = Math.floor(p.vault || 0); if (v <= 0) return err(s, 'The vault is empty. It fills up while you are away.');
    p.vault = 0; p.cash += v; bump(p, 'vaultCollects'); bump(p, 'vaultCash', v); send(s, meState(s)); sfxTo(s, 'cash');
    const c = G.vaultOf(p.home); send(s, { t: 'fx', kind: 'collect', x: c.cx, y: c.cy, text: `+$${G.fmt(v)}` });
    toast(s, `💰 Collected $${G.fmt(v)} from your Tower Core!`, 'good');
  },
  // 👋 the "While you were away" report's Collect button: once per login, from anywhere (the vault is never at risk, see raid-server.js)
  awayCollect(s) {
    const p = s.p; if (!s.awayVault) return err(s, 'Walk up to the Tower Core in the middle of your ground floor.'); s.awayVault = false;
    const v = Math.floor(p.vault || 0); if (v <= 0) return err(s, 'The vault is empty. It fills up while you are away.');
    p.vault = 0; p.cash += v; bump(p, 'vaultCollects'); bump(p, 'vaultCash', v); send(s, meState(s)); sfxTo(s, 'cash');
    toast(s, `💰 Collected $${G.fmt(v)} from your Tower Core!`, 'good');
  },
  // 📅 Event calendar (T6)
  weekly(s) {
    const now = Date.now(); if (now-(s.weeklyAt||0)<1000) return;
    s.weeklyAt=now; send(s,{t:'weekly',...weekly.view(s.p,now)});
  },
  calendar(s) { const now = Date.now(); if (now - (s.calAt || 0) < 1000) return; s.calAt = now; send(s, calendarState()); },
  incomeInfo(s) {   /* 📊 T12 "Why am I earning this?" (Tower panel) */
    const now = Date.now(); if (now - (s.incAt || 0) < 1000) return; s.incAt = now;
    if (padPlayer(s.p)) return send(s, { t: 'incomeInfo', pad: padIncomeRows(s.p), prod: pads.incomeOf(s.p) });
    const p = s.p, w = worldBuffs(), eff = effects(), t = G.oreOfFloor(G.absF(p.asc, (p.floors || 1) - 1));
    send(s, { t: 'incomeInfo', ore: t, base: G.ITEMS[t].price * G.floorOreMult((p.floors || 1) - 1), total: G.valueMult(p, t, w), cats: G.valueCats(p, t, w), prod: prodRate(p), cash: bm(p, 'cash'),
      speed: { turbo: 0.05 * G.shopLv(p, 'drill'), works: eff.drill, boost: bm(p, 'prod') }, shiny: (p.machines || []).filter((q) => q.k === 'dropper' && q.sh).length });
  },
  codex(s) { const now = Date.now(); if (now - (s.codexAt || 0) < 800) return; s.codexAt = now; const m = codexState(s); codexFlush(s); send(s, m); },   /* 📖 Ore Codex (F2) */
  coreBoost(s) {
    const p = s.p, now = Date.now(); if (!atCore(s)) return err(s, 'Walk up to the Tower Core in the middle of your ground floor.');
    if (now < (p.coreReady || 0)) return err(s, `Overdrive is recharging: ${Math.ceil(((p.coreReady || 0) - now) / 60000)} min.`);
    const odMs = G.CORE.boostMs + 30000 * G.shopLv(p, 'core');
    bump(p, 'coreOverdrives'); p.boosts.overdrive = Math.max(now, p.boosts.overdrive || 0) + odMs; p.coreReady = now + G.CORE.rechargeMs - 60000 * G.shopLv(p, 'core'); p.stats.overdrives = (p.stats.overdrives || 0) + 1;
    send(s, meState(s)); sfxTo(s, 'overdrive'); toast(s, `⚡ OVERDRIVE! Your whole tower runs at 2× speed for ${Math.round(odMs / 6000) / 10} minutes.`, 'good');
  },
  // Pledge your shipped ore to a Great Work
  // graphics setting: how far this client wants to see (lite chunk radius)
  farView(s, m) { const r = Math.max(4, Math.min(LITE_MAX, m.r | 0)); if (r === s.liteR) return; s.liteR = r; if (s.chunk && !s.inMine) resub(s); },
  workShare(s, m) {
    const v = Math.round(Number(m && m.v)); if (!(v >= 0 && v <= 100)) return;
    s.p.workShare = v / 100; send(s, meState(s));
  },
  workVote(s, m) {   /* T17: one vote per player per vote (you may change it); only players who have built a floor */
    const V = W.workVote, w = m && m.work; if (!V || Date.now() >= V.ends) return err(s, 'No Great Works vote is open right now.');
    if (!G.WORK_IDS.includes(w)) return; if (!(G.floorsBuiltOf(s.p) > 0)) return err(s, 'Build a tower floor first to vote on the Great Works.');
    if (V.votes[s.p.id] === w) return; V.votes[s.p.id] = w; worksDirty = true; send(s, meState(s));
    const def = G.WORKS.find((x) => x.id === w); toast(s, `🗳️ You voted for ${def.icon} ${def.name}.`, 'good');
  },
  worksDev(s, m) { if (!process.env.WORKS_TEST || !m) return; if (m.open) { W.workVoteEnd = 0; workVoteOpen(); } if (m.end && W.workVote) W.workVote.ends = 0; if (m.floors) { s.p.stats.c = s.p.stats.c || {}; s.p.stats.c.floorsBuilt = (s.p.stats.c.floorsBuilt || 0) + m.floors; } },   /* test-only (scripts/test-works-vote.js) */
  pledge(s, m) {
    if (!W.works[m.work]) return; s.p.pledge = m.work; s.p.pledgeChosen = true; const def = G.WORKS.find((w) => w.id === m.work);
    send(s, meState(s)); toast(s, `${def.icon} Your tower now builds ${def.name}. Use the slider to choose how much of your profit goes to it.`, 'good');
  },
  // Prestige Shop: spend ⭐ Stars on permanent perks
  buyPerk(s, m) {
    const p = s.p, def = G.PRESTIGE_SHOP.find((d) => d.id === m.id); if (!def) return;
    if (padPlayer(p) && !G.padPerkOk(def.id)) return err(s, 'That perk was for the old conveyor lines.');
    const lv = G.shopLv(p, def.id); if (lv >= def.max) return err(s, 'Already maxed!');
    const cost = def.cost(lv); if ((p.stars || 0) < cost) return err(s, `${def.name} costs ⭐ ${cost}. You have ⭐ ${p.stars || 0}.`);
    p.stars -= cost; p.shop[def.id] = lv + 1; bump(p, 'starsSpent', cost);
    baseChanged(p, p.claims); send(s, meState(s)); sfxTo(s, 'upgrade');
    toast(s, `${def.icon} ${def.name}${def.max > 1 ? ` level ${lv + 1}` : ''} unlocked!`, 'good');
  },
  travel(s, m) {
    if (m.to === 'home') { if (s.inMine) handlers.leaveMine(s); if (s.inPkr) handlers.pkrLeave(s); }   /* home works from every mode (the Basement: see the message loop) */
    if (s.inMine) return;
    let x, y;
    if (m.to === 'home') ({ x, y } = homeSpawn(s.p));
    else { if ((m.to | 0) !== 0) return; ({ x, y } = G.hubSites(0, 0).spawn); }   /* the Capital is the only hub now */
    tpTo(s, x, y, 0);
  },
  craftStyle(s,m) {
    const c = G.craftStyle(s.p,m.id);
    if (!c) return err(s,'Check your Dust and choose an unowned Studio item.');
    send(s,meState(s)); sfxTo(s,'achievement'); toast(s,'✧ Made '+c.name+'! Equip it in Style.','good');
  },
  openCrate(s, m) {
    const p = s.p, kind = m.kind; if (typeof kind!=='string' || !Object.hasOwn(G.CRATES,kind)) return;
    if (!(p.keys[kind] > 0)) return err(s, `You have no ${G.CRATES[kind].name} keys.`);
    p.keys[kind]--; p.stats.crates++; bump(p, 'crates_' + kind);
    const reward = rollCrate(p, kind, s);
    send(s, { t: 'crate', kind, reward }); send(s, meState(s));
  },
  // Start a stored boost. One of each kind runs at a time; the rest wait in the Boosts menu.
  useBoost(s, m) {
    const p = s.p, key = String((m && m.key) || ''), [id, minsS] = key.split(':'), mins = +minsS, def = G.BOOSTS[id];
    if (!def || !(p.boostInv[key] > 0) || !(mins > 0)) return err(s, 'You have no boost like that.');
    if (boosted(p, id)) return err(s, `${def.icon} ${def.name} is already running (${Math.ceil((p.boosts[id] - Date.now()) / 60000)}m left). Start another when it ends.`);
    if (--p.boostInv[key] <= 0) delete p.boostInv[key];
    p.boosts[id] = Date.now() + mins * 60000; send(s, meState(s)); toast(s, `${def.icon} ${def.name} started for ${mins} minutes!`, 'good');
  },
  // Open every key you hold (keys won from crates get opened too), and send one summary instead of a reel per crate
  openAllCrates(s) {
    const p = s.p, order = ['mythic', 'titan', 'legendary', 'builder', 'daily', 'rare', 'common', 'mine', 'bsm'], sum = { opened: 0, cash: 0, shards: 0, mxp: 0, scrap: 0, xp: 0, cxp: 0, items: [] };
    while (sum.opened < 1000) {
      const kind = order.find((k) => p.keys[k] > 0); if (!kind) break;
      p.keys[kind]--; p.stats.crates++; sum.opened++; bump(p, 'crates_' + kind);
      const r = rollCrate(p, kind, s);
      if (r.bonus) sum.items.push({label:'👑 Bonus Legendary key (auto-opened if within limit)',rarity:'legendary'});
      if (r.rarity !== 'legendary' && ['cash', 'shards', 'mxp', 'scrap', 'xp', 'cxp'].includes(r.type)) sum[r.type] += r.amt;
      else if (r.type !== 'key') sum.items.push({ label: r.label, rarity: r.rarity });
    }
    if (!sum.opened) return err(s, 'You have no keys.');
    send(s, { t: 'crateAll', sum }); send(s, meState(s));
  },
  // wear (or take off) a cosmetic you own; tower slots re-send your tower so everyone sees it
  equip(s, m) {
    const p = s.p, slot = String((m && m.slot) || ''), id = (m && m.id) || null;
    const tower = G.TOWER_SLOTS.includes(slot); if (!tower && !G.PLAYER_SLOTS.includes(slot)) return;
    if (id) { const c = G.COS[id]; if (!c || c.slot !== slot || !(tower ? p.tcos.own : p.cos.own).includes(id)) return err(s, "You don't own that yet."); }
    if (tower) { p.tcos.eq[slot] = id; if (p.home) pushChunk(G.ck(p.home[0], p.home[1])); }
    else { p.cos.eq[slot] = id; p.cos.v = (p.cos.v || 1) + 1; }
    send(s, meState(s));
  },
  // free basics: skin tone, hair style and colour
  setLook(s, m) {
    const c = s.p.cos, i = (v, n) => Math.max(0, Math.min(n - 1, v | 0));
    if (m.sk !== undefined) c.sk = i(m.sk, G.SKIN_TONES.length); if (m.hs !== undefined) c.hs = i(m.hs, G.HAIR_STYLES.length); if (m.hc !== undefined) c.hc = i(m.hc, G.HAIR_COLORS.length);
    c.v = (c.v || 1) + 1; send(s, meState(s));
  },
  // 🏅 claim a cosmetic you unlocked with a milestone (tower shop pieces and milestone rewards are free now)
  claimCos(s, m) {
    const p = s.p, c = G.COS[m && m.id]; if (!c || (!c.shop && c.mil === undefined)) return;
    const tower = G.TOWER_SLOTS.includes(c.slot), own = tower ? p.tcos.own : p.cos.own; if (own.includes(c.id)) return handlers.equip(s, { slot: c.slot, id: c.id });
    if (!G.cosUnlocked(p, c)) return err(s, `${c.name} unlocks at: ${G.MILESTONES[G.cosMilestone(c)].text}.`);
    own.push(c.id); bump(p, 'cosClaimed'); handlers.equip(s, { slot: c.slot, id: c.id }); sfxTo(s, 'upgrade'); toast(s, `🏅 ${G.SLOT_INFO[c.slot][0]} ${c.name} unlocked!`, 'good');
  },

  // per-line income ([floor, slot, $/s, ore/s]) for the Stats tab and the Lines panel; only sent when asked for
  lbWant(s, m) {   /* which leaderboard this player looks at (see lbSend) */
    const tab = m && typeof m.tab === 'string' && LB_BOARDS.includes(m.tab) ? m.tab : 'top', full = !!(m && m.full);
    if (tab === s.lbTab && full === !!s.lbFull) return;
    s.lbTab = tab; s.lbFull = full; lbSend(s);
  },
  lineIncome(s) { const sim = sims.get(s.p.id); if (!sim) return; send(s, { t: 'lineIncome', lines: sim.lines.map((L) => [L.f, L.slot, +(L.ips || 0).toPrecision(4), +Math.min(L.rate, L.cap).toFixed(2)]) }); },
  look(s, m) { const p = db.players[m && m.id]; if (p) send(s, { t: 'look', id: p.id, v: p.cos.v || 1, look: lookOf(p) }); },
  guildList(s) {
    const list = Object.values(W.guilds).map((g) => ({ id: g.id, name: g.name, tag: g.tag, members: g.members.length, net: g.members.reduce((a, id) => a + (db.players[id] ? netWorth(db.players[id]) : 0), 0), online: g.members.filter((id) => sessions.has(id)).length }))
      .sort((a, b) => b.net - a.net).slice(0, 50);
    const mine = s.p.guild && W.guilds[s.p.guild];
    send(s, { t: 'guilds', list, members: mine ? mine.members.map((id) => ({ n: db.players[id]?.name, lv: db.players[id]?.level, on: sessions.has(id), net: netWorth(db.players[id] || { cash: 0 }) })) : [] });
  },
  guildCreate(s, m) {
    const p = s.p;
    if (p.isGuest) return err(s, 'Save your account first to create a guild.');
    if (p.guild) return err(s, 'Leave your current guild first.');
    const name = typeof m.name === 'string' ? m.name.replace(/[^\w \-']/g, '').trim().slice(0, 20) : '', tag = typeof m.tag === 'string' ? m.tag.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) : '';
    if (name.length < 3) return err(s, 'Guild name needs at least 3 characters.');
    if (tag.length < 2) return err(s, 'Guild tag needs 2–4 letters or numbers.');
    { const why = safety.badName(name) || safety.badName(tag); if (why) return err(s, why); }   /* 🛡️ */
    if (Object.values(W.guilds).some((g) => g.tag === tag || g.name.toLowerCase() === name.toLowerCase())) return err(s, 'That name or tag is taken.');
    if (p.cash < G.GUILD.cost) return err(s, `Founding a guild costs $${G.fmt(G.GUILD.cost)}.`);
    p.cash -= G.GUILD.cost;
    const id = crypto.randomUUID(); W.guilds[id] = { id, name, tag, leader: p.id, members: [p.id], created: Date.now() }; p.guild = id;
    sysChat(`🛡️ ${p.name} founded the guild [${tag}] ${name}!`, 'rare'); send(s, meState(s)); handlers.guildList(s);
  },
  guildJoin(s, m) {
    const p = s.p;
    if (p.isGuest) return err(s, 'Save your account first to join a guild.');
    const g = W.guilds[m.id]; if (!g) return; if (p.guild) return err(s, 'Leave your current guild first.');
    if (g.members.length >= G.GUILD.max) return err(s, 'That guild is full.');
    g.members.push(p.id); p.guild = g.id;
    guildSay(g, `${p.name} joined the guild!`); send(s, meState(s)); handlers.guildList(s);
  },
  guildLeave(s) {
    const p = s.p, g = W.guilds[p.guild]; if (!g) return;
    g.members = g.members.filter((id) => id !== p.id); p.guild = null;
    if (!g.members.length) delete W.guilds[g.id];
    else { if (g.leader === p.id) g.leader = g.members[0]; guildSay(g, `${p.name} left the guild.`); }
    send(s, meState(s)); handlers.guildList(s);
  },
  bossDev(s, m) {   /* test-only (BOSS_TEST=1, scripts/test-titan-revive.js): calm the Titan, stand next to it, get knocked out */
    if (!process.env.BOSS_TEST || !boss || !m) return; const now = Date.now();
    if (m.calm) { boss.daze = now + 120000; boss.atk = null; }
    if (m.dx !== undefined) { const x = boss.x + (+m.dx || 0), y = boss.y + (+m.dy || 0); send(s, { t: 'tp', x, y }); setPos(s, x, y); }
    if (m.ko) { s.bhp = 1; s.dodgeUntil = 0; bossHurt(s, now, s.x, s.y, 'test', 'stomp'); }
  },
  bossRevive(s, m) {   /* T19: start (on) or stop holding F over a KO'd teammate; bossDownTick finishes it after B.reviveMs if you stay close */
    const now = Date.now(), B = G.BOSS;
    if (!m || !m.on) { if (s.bRev) { s.bRev = null; send(s, { t: 'bossRev', id: 0 }); } return; }
    const t = sessions.get(String(m.id)) || sessions.get(m.id);
    if (!boss || !t || t === s || !t.bDown || s.inMine || s.koUntil > now || s.bDown || (s.bRev && s.bRev.id === t.p.id) || dist(s.x, s.y, t.bDown.x, t.bDown.y) > B.reviveRange) return;
    s.bRev = { id: t.p.id, at: now }; bossDownAny = true; send(s, { t: 'bossRev', id: t.p.id, ms: B.reviveMs }); toast(t, `💚 ${s.p.name} is reviving you...`, 'good');
  },
  hit(s, m) {
    const now = Date.now(), B = G.BOSS, k = m && ['heavy', 'air', 'throw'].includes(m.k) ? m.k : 'smash', A = B.atk[k];
    if (!boss || s.inMine || s.stunUntil > now || s.koUntil > now) return;
    const d = dist(s.x, s.y, boss.x, boss.y);
    if (k === 'smash') { if (now - s.lastHit < B.hitCooldown || d > B.hitRange) return; s.lastHit = now; }
    else {
      const last = (s.bAtk || (s.bAtk = {}))[k] || 0; if (now - last < A.cd) return;
      if (k === 'throw') { if (!(s.bScrap > 0) || d > A.range) return; }
      else if (d > B.hitRange + (A.reach || 0)) return;
      if (k === 'air' && !(now - (s.jumpAt || 0) < 1100)) return;   /* only right after a jump */
      if (k === 'throw') s.bScrap--;
      s.bAtk[k] = now;
    }
    s.bCombo = now - (s.bComboAt || 0) < G.BOSS.comboWindow ? (s.bCombo || 0) + 1 : 1; s.bComboAt = now; bumpMax(s.p, 'bossBestCombo', s.bCombo);
    const weak = boss.daze > now, crit = Math.random() < 0.1, back = k !== 'throw' && d > 0.3 && ((s.x - boss.x) * boss.fdx + (s.y - boss.y) * boss.fdy) / d < -0.3;
    const dmg = Math.round(G.bossHitDamage(s.p.level, s.p.pick) * bm(s.p, 'boss') * (crit ? 3 : 1) * G.bossComboMult(s.bCombo) * (weak ? B.dazeMult : 1) * (A ? A.mult : 1) * (back ? B.backMult : 1));
    if (back) bump(s.p, 'bossBackstabs'); if (k !== 'smash') bump(s.p, 'boss_' + k);
    if (A && !weak) { boss.stag += A.stag * (back ? 1.5 : 1); if (boss.stag >= 100) { boss.stag = 0; boss.atk = null; boss.daze = now + B.daze; boss.next = now + B.daze + 600; bossCast({ t: 'bossDaze', ms: B.daze, stag: 1 }); } }
    boss.hp -= dmg; boss.dmg.set(s.p.id, (boss.dmg.get(s.p.id) || 0) + dmg);
    s.p.stats.bossDmg += dmg; gainXP(s.p, dmg * 0.08, s); if (weak) bump(s.p, 'bossWeakHits');
    send(s, { t: 'bossHit', dmg, crit, combo: s.bCombo, weak: weak ? 1 : 0, k, back: back ? 1 : 0 }); if (k === 'throw') bossMe(s);
    if (k !== 'smash') bossCast({ t: 'bossFx', k, x: +s.x.toFixed(2), y: +s.y.toFixed(2) });
    if (!boss.rage && boss.hp > 0 && boss.hp < boss.max * 0.5) { boss.rage = true; bossCast({ t: 'bossRage' }); sysChat(`🔥 The ${G.BOSS.name} is ENRAGED! Faster attacks: keep dodging!`, 'event'); }
    if (boss.hp <= 0) bossDefeated();
  },
  // Player feedback: appended to feedback.txt next to the save (download it with: npm run deploy -- feedback)
  feedback(s, m) {
    const p = s.p, now = Date.now(), cat = ['bug', 'idea', 'balance', 'other'].includes(m && m.cat) ? m.cat : 'other';
    if (p.isGuest) return err(s, 'Save your account first to send feedback.');
    if ((p.playtime || 0) < G.FEEDBACK_MIN_PLAY) return err(s, `💌 Play for ${Math.ceil((G.FEEDBACK_MIN_PLAY - (p.playtime || 0)) / 60)} more minute(s) before sending feedback.`);   /* 15 min of playtime first */
    const text = String((m && m.text) || '').replace(/\s+/g, ' ').trim().slice(0, 5000);
    if (text.length < 5) return err(s, 'Write a little more so we know what you mean.');
    if (now - (s.fbAt || 0) < 2000) return;   /* no daily cap or cooldown: this only swallows an accidental double-send */
    s.fbAt = now; delete p.fbDay; bump(p, 'feedbackSent');   /* only feedback that was actually saved counts (Profile stat) */
    const where = s.inMine ? 'mine' : `floor ${(s.f || 0) + 1}/${p.floors || 1}`;
    const line = `[${new Date(now).toISOString().slice(0, 16).replace('T', ' ')}] [${cat}] ${p.name} (lv ${p.level}, ${where}, mine ${G.RANKS[p.mine.rank]}${p.mine.prestige ? ' P' + p.mine.prestige : ''}, $${G.fmt(p.cash)}, feedback #${p.stats.c.feedbackSent}): ${text}\n`;
    fs.appendFile(path.join(path.dirname(SAVE_FILE), 'feedback.txt'), line, (e) => { if (e) console.error('feedback write failed', e); });
    send(s, { t: 'feedbackOk' }); toast(s, '💌 Thanks! Your feedback was sent to the developers.', 'good');
  },
  chat(s, m) {
    if (typeof m.text !== 'string') return;
    let text = m.text.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 200); if (!text) return;
    const now = Date.now(); if (now - s.lastChat < 800) return err(s, 'Slow down a little!');
    s.lastChat = now;
    if (safety.command(s, text, { db, W, sessions, tokens, chatLog, send, meState, err, toast })) return;   /* 🛡️ /report, /mute, /kick, /ban, /rename… */
    const muted = safety.muteLeft(s.p); if (muted) return err(s, `🔇 You are muted for ${safety.mins(muted)}.`);
    if (s.p.isGuest && (s.p.playtime || 0) < 120) return err(s, `Save your account first (or play for ${Math.ceil(120 - (s.p.playtime || 0))}s more) to chat.`);
    text = safety.cleanChat(text);
    if (/^\/g\s/i.test(text)) {
      const g = W.guilds[s.p.guild]; if (!g) return err(s, 'You are not in a guild.');
      return guildSay(g, text.slice(3).trim(), s.p);
    }
    const g = s.p.guild && W.guilds[s.p.guild];
    const msg = { t: 'chat', from: (g ? `[${g.tag}] ` : '') + s.p.name, color: s.p.color, text, kind: 'player', ts: now };
    chatLog.push(msg); if (chatLog.length > 60) chatLog.shift(); broadcast(msg);
  },
  // ===================== Guest Claim (P12/B47) =====================
  claimGuest(s, m) {
    const p = s.p;
    if (!p.isGuest) return err(s, 'Your account is already saved.');
    if (s.claimBusy) return;
    const user = typeof (m && m.user) === 'string' ? m.user.trim() : '', pass = typeof (m && m.pass) === 'string' ? m.pass : '';
    if (!/^[A-Za-z0-9_]{3,16}$/.test(user)) return err(s, 'Username: 3–16 letters, numbers or _');
    if (pass.length < 6 || pass.length > 64) return err(s, 'Password must be 6–64 characters.');
    const bad = safety.badName(user); if (bad) return err(s, bad);
    const lname = user.toLowerCase();
    if (db.accounts[lname]) return err(s, 'That username is taken.');
    s.claimBusy = true;
    (async () => {
      try {
        const salt = crypto.randomBytes(16).toString('hex'), hash = (await scryptAsync(pass, salt)).toString('hex');
        if (!p.isGuest || s.cleaned) return;
        if (db.accounts[lname]) return err(s, 'That username is taken.');
        const oldL = String(p.name || '').toLowerCase();
        if (db.accounts[oldL] && db.accounts[oldL].id === p.id) delete db.accounts[oldL];
        const acct = { id: p.id, salt, hash };
        const code = await newRecovery(acct);
        db.accounts[lname] = acct;
        p.name = user;
        delete p.isGuest;
        delete p.guestCreated;
        delete p.mustRename;
        save();
        pushPlayerChunks(p);
        lbTick(true);
        send(s, { t: 'guestClaimed', name: p.name });
        send(s, { t: 'recoveryCode', code, why: 'signup', at: acct.rAt });
        send(s, meState(s));
        toast(s, `🎉 Account saved! Welcome, ${p.name}!`, 'good');
        safety.event('guest_claim', { id: p.id, play: p.playtime || 0 });
      } catch (e) { console.error('claimGuest error', e); err(s, 'Could not save account. Please try again.'); }
      finally { s.claimBusy = false; }
    })();
  },
  // ===================== Mod Drawer & Forced Rename (P5/B50/B51) =====================
  modList(s, m) {
    if (!safety.isMod(s.p)) return;
    const q = String((m && m.q) || '').trim().toLowerCase();
    let list = Object.values(db.players);
    if (q) list = list.filter((p) => String(p.name || '').toLowerCase().includes(q) || String(p.id || '').toLowerCase().includes(q));
    list.sort((a, b) => (sessions.has(b.id) ? 1 : 0) - (sessions.has(a.id) ? 1 : 0) || (b.lastSeen || 0) - (a.lastSeen || 0));
    const players = list.slice(0, 60).map((p) => ({
      id: p.id, name: p.name, online: sessions.has(p.id), isGuest: !!p.isGuest, isMod: safety.isMod(p),
      muted: safety.muteLeft(p), banned: !!safety.banOf(p), ban: safety.banOf(p), mustRename: p.mustRename || null,
      playtime: p.playtime || 0, level: p.level || 1, lastSeen: p.lastSeen || 0,
    }));
    send(s, { t: 'modList', players, reports: safety.tailReports(40), modLog: safety.tailModLog(40) });
  },
  modAct(s, m) {
    if (!safety.isMod(s.p)) return;
    const action = String((m && m.action) || '');
    const who = String((m && m.name) || '').trim(), lname = who.toLowerCase();
    let t = null;
    if (lname && db.accounts[lname]) t = db.players[db.accounts[lname].id];
    if (!t && lname) t = Object.values(db.players).find((x) => String(x.name || '').toLowerCase() === lname) || null;
    if (!t && m && m.id) t = db.players[m.id] || null;
    if (!t) return err(s, `No player called "${who}".`);
    const res = safety.applyAction(s.p, t, action, { dur: m && m.dur, reason: m && m.reason }, { db, W, sessions, tokens, send, meState, toast, err });
    if (!res.ok) return err(s, res.err);
    toast(s, res.msg, 'good');
    send(s, { t: 'modActOk', action, name: t.name, msg: res.msg });
  },
  submitRename(s, m) {
    const p = s.p;
    if (!p.mustRename) return err(s, 'You do not have a pending rename.');
    const name = typeof (m && m.name) === 'string' ? m.name.trim() : '';
    if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) return err(s, 'Username: 3–16 letters, numbers or _');
    const bad = safety.badName(name); if (bad) return err(s, bad);
    const newL = name.toLowerCase(), oldL = String(p.name || '').toLowerCase();
    if (newL === oldL) return err(s, 'Please choose a different username.');
    if (db.accounts[newL]) return err(s, 'That username is taken.');
    const oldAcct = (db.accounts[oldL] && db.accounts[oldL].id === p.id) ? db.accounts[oldL] : acctOf(p);
    const oldKey = oldAcct ? Object.keys(db.accounts).find((k) => db.accounts[k] === oldAcct) : null;
    if (oldAcct && oldKey) {
      delete db.accounts[oldKey];
      db.accounts[newL] = oldAcct;
    } else {
      db.accounts[newL] = { id: p.id, ...(p.isGuest ? { guest: true } : {}) };
    }
    const prevName = p.name;
    p.name = name;
    delete p.mustRename;
    save();
    pushPlayerChunks(p);
    lbTick(true);
    send(s, { t: 'renamed', name: p.name });
    send(s, meState(s));
    toast(s, `✅ Your username is now ${p.name}!`, 'good');
    safety.event('renamed', { id: p.id, from: prevName, to: p.name });
  },
  // ===================== Guided Tutorial (P7/B46) =====================
  tutAdvance(s, m) {
    const p = s.p;
    const tut = (p.tut ??= { step: 0, done: false, skipped: false });
    if (tut.done) return send(s, meState(s));
    if (m && m.skip) {
      tut.done = true; tut.skipped = true;
      safety.event('tut', { id: p.id, action: 'skip', step: tut.step });
      return send(s, meState(s));
    }
    const step = m && typeof m.step === 'number' ? Math.floor(m.step) : NaN;
    if (!Number.isFinite(step) || step < 0 || step > 6) return;
    if (step <= tut.step) return;
    tut.step = step;
    safety.event('tut', { id: p.id, action: 'step', step });
    if (step >= 6 && !tut.done) {
      tut.done = true;
      giveKey(p, 'common', 1);
      safety.event('tut', { id: p.id, action: 'complete', play: p.playtime || 0 });
      toast(s, '🎓 Tutorial complete! +1 📦 Common Crate Key!', 'good');
      setTimeout(() => toast(s, '🧭 Next: open Goals (J) → Things to do. Try each mode once for a crate key and cash!', 'info'), 4000);   /* 🧭 FUN-A */
      sfxTo(s, 'achievement');
    }
    send(s, meState(s));
  },
  // ===================== Keeper Slots (B9) =====================
  keeperSet(s, m) {
    const p = s.p, maxSlots = keeperMaxSlots(p);
    p.keeper ??= { slots: maxSlots, saved: [] };
    if (!Array.isArray(p.keeper.saved)) p.keeper.saved = [];
    p.keeper.slots = maxSlots;
    const idx = m && typeof m.slotIdx === 'number' ? Math.floor(m.slotIdx) : -1;
    if (idx < 0 || idx >= maxSlots) return err(s, maxSlots ? `Keeper slot #${idx + 1} is locked.` : 'Unlock Keeper Slots at Prestige 2 or via Keeper Vault.');
    const target = m && m.target;
    if (target === undefined || target === null) return err(s, 'Choose a floor or upgrade to keep.');
    let raw = '';
    try { raw = JSON.stringify(target); } catch { return err(s, 'Invalid Keeper target.'); }
    if (!raw || raw.length > 512) return err(s, 'Invalid Keeper target.');
    while (p.keeper.saved.length <= idx) p.keeper.saved.push(null);
    p.keeper.saved[idx] = JSON.parse(raw);
    send(s, meState(s));
    toast(s, `🔒 Saved to Keeper Slot #${idx + 1}.`, 'good');
  },
  keeperClear(s, m) {
    const p = s.p, maxSlots = keeperMaxSlots(p);
    p.keeper ??= { slots: maxSlots, saved: [] };
    if (!Array.isArray(p.keeper.saved)) p.keeper.saved = [];
    p.keeper.slots = maxSlots;
    const idx = m && typeof m.slotIdx === 'number' ? Math.floor(m.slotIdx) : -1;
    if (idx < 0 || idx >= Math.max(maxSlots, p.keeper.saved.length)) return err(s, 'Invalid Keeper slot.');
    p.keeper.saved[idx] = null;
    while (p.keeper.saved.length && p.keeper.saved[p.keeper.saved.length - 1] == null) p.keeper.saved.pop();
    send(s, meState(s));
    toast(s, `🔓 Cleared Keeper Slot #${idx + 1}.`, 'info');
  },
  mapInfo(s, m) {
    // owners for a window of chunks around a point (for the world map)
    const cx = m.cx | 0, cy = m.cy | 0, r = Math.min(24, m.r | 0 || 16), out = [];
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      const id = W.claims[G.ck(x, y)]; if (id) { const p = db.players[id]; out.push([x, y, p.color, p.name, 0, sessions.has(id) ? 1 : 0]); }
    }
    send(s, { t: 'mapInfo', cx, cy, r, claims: out, districts: W.districts, plot: m.plot ? 1 : 0 });
  },
};

// ===================== Ore Codex (F2) =====================
/* 📖 Shipped counts per ore are p.stats.produced (lifetime). Here: gilded sightings (p.codex.g), page checkpoints (p.codex.ck),
   and the events for the client (s.cxEv, sent once a second by codexFlush from checkProgress). Rules: shared CODEX. */
function codexShip(p, t, before, w) {   // after a sale bumped p.stats.produced[t]: a first sale or a new mastery star?
  if (before > 0 && G.codexStars(before) === G.codexStars(before + w)) return;   // the usual case: nothing new
  const it = G.ITEMS[t]; if (!it || it.era === undefined) return;
  const s = sessions.get(p.id); if (s) (s.cxEv ||= []).push([before > 0 ? 's' : 'd', it.idx, G.codexStars(before + w)]);
  if (!(before > 0)) codexCheck(p, it.era, s);
}
function codexGild(sim, p, t, n) {   // gilded ore made on a line (expected count): the first whole one is a sighting
  const it = G.ITEMS[t]; if (!it || it.idx === undefined || p.codex.g[it.idx]) return;
  const gf = (sim.cxG ||= {}); if ((gf[t] = (gf[t] || 0) + n) < 1) return;
  delete gf[t]; p.codex.g[it.idx] = 1;
  const s = sessions.get(p.id); if (s) (s.cxEv ||= []).push(['g', it.idx, 0]);
  codexCheck(p, it.era, s);
}
function codexCheck(p, era, s) {   // pays every checkpoint of this page that is reached and not paid yet (once each, forever)
  if (!(era >= 0 && era < G.CODEX.SETS)) return;
  const have = G.codexPage(p.stats.produced, p.codex.g, era), paid = p.codex.ck[era] || 0; let i = paid;
  while (i < G.CODEX.CKS.length && have >= G.codexNeed(i)) {
    const c = G.CODEX.CKS[i]; if (c.key) giveKey(p, c.key, c.n || 1); if (c.stars) { p.stars = (p.stars || 0) + c.stars; bump(p, 'starsEarned', c.stars); }
    if (s) (s.cxEv ||= []).push(['c', era, i]); i++;
  }
  if (i > paid) { p.codex.ck[era] = i; bump(p, 'codexChecks', i - paid); }
}
function codexFlush(s) {
  const ev = s.cxEv; if (!ev || !ev.length) return; s.cxEv = null;
  const cks = ev.filter((e) => e[0] === 'c');
  if (cks.length) {
    toast(s, `📖 Codex ${cks.map(([, e, i]) => `${G.ERA_SETS[e].name} page ${Math.round(G.CODEX.CKS[i].at * 100)}%`).join(', ')}! +${cks.map(([, , i]) => G.codexReward(G.CODEX.CKS[i])).join(', ')}`, 'good');
    send(s, meState(s));
  }
  send(s, { t: 'codexEv', ev: ev.slice(0, 40) });
}
function codexState(s) {
  const p = s.p, top = Math.min(G.CODEX.SETS - 1, p.asc || 0), n = [];
  for (let e = 0; e <= top; e++) codexCheck(p, e, s);   // old saves: pages already filled pay now
  for (let i = 0; i < (top + 1) * G.CODEX.PER; i++) { const c = p.stats.produced[G.ORE_LIST[i]]; if (c > 0) n.push(i, Math.floor(c)); }
  return { t: 'codex', n, g: Object.keys(p.codex.g).map(Number), ck: p.codex.ck, top };
}

// ===================== Guilds, daily quests, achievements =====================
function guildSay(g, text, from) {
  const d = JSON.stringify({ t: 'chat', from: from ? `🛡️ ${from.name}` : null, color: from ? from.color : null, text: from ? text : `🛡️ [${g.tag}] ${text}`, kind: 'guild', ts: Date.now() });
  for (const id of g.members) { const s = sessions.get(id); if (s) sendRaw(s, d); }
}
function ensureDaily(p) {
  const d = today(); if (p.daily && p.daily.day === d && p.daily.quests.every((q) => G.DAILY_POOL.some((x) => x.id === q.id))) return;
  let seed = [...(p.id + d)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const pool = G.DAILY_POOL.filter((q) => !padPlayer(p) || !OLD_DAILIES.has(q.id)).sort(() => rnd() - 0.5).slice(0, 3);
  p.daily = { day: d, quests: pool.map((q, i) => ({ id: q.id, target: q.target(p.level, p), base: q.stat(p), done: false, key: i === 2 ? 'rare' : 'common' })), bonus: false };
}
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'];
function checkProgress(s) {
  const p = s.p;
  ensureDaily(p);
  for (const q of p.daily.quests) {
    if (q.done) continue;
    const def = G.DAILY_POOL.find((d) => d.id === q.id); if (!def) continue;
    if (def.stat(p) - q.base >= q.target) {
      q.done = true; const cash = rewardCash(p, 40 * p.level, 300); gain(p, cash, s, 'daily'); giveKey(p, q.key); gainXP(p, 150 + p.level * 20, s);
      toast(s, `📅 Daily quest done: ${def.text(q.target)}! +$${G.fmt(cash)} and a ${G.CRATES[q.key].name} key`, 'good'); send(s, { t: 'sfx', name: 'quest' }); bump(p, 'dailyDone');
    }
  }
  if (!p.daily.bonus && p.daily.quests.every((q) => q.done)) {   // all three: a bonus
    p.daily.bonus = true; giveKey(p, 'rare'); giveKey(p, 'mine'); giveKey(p, 'daily'); const cash = rewardCash(p, 100 * p.level, 900); gain(p, cash, s, 'daily');
    toast(s, `🎉 All daily quests done! Bonus: +$${G.fmt(cash)}, a 💎 Rare key, a ⛏️ Miner's key and a 📅 Daily Crate key. New quests tomorrow.`, 'good'); send(s, { t: 'sfx', n: 'achievement' }); send(s, meState(s));
  }
  // tiered achievements: p.ach[track] = tiers reached. Several at once (e.g. right after an update) → one summary toast.
  const got = [];
  for (const t of G.ACH_TRACKS) {
    let n = typeof p.ach[t.id] === 'number' && p.ach[t.id] < 1000 ? p.ach[t.id] : 0; const v = t.stat(p);
    while (n < t.tiers.length && v >= t.tiers[n]) { const r = G.achReward(n); if (r.key) giveKey(p, r.key); gainXP(p, r.xp, s); got.push({ t, i: n, r }); n++; }
    if (n) p.ach[t.id] = n;
  }
  if (got.length === 1) { const { t, i, r } = got[0]; toast(s, `🏆 ${t.icon} ${t.name} ${ROMAN[i]}: ${t.desc(t.tiers[i])}!${r.key ? ` +${G.CRATES[r.key].name} key` : ''}`, 'good'); send(s, { t: 'sfx', n: 'achievement' }); }
  else if (got.length > 1) { const keys = got.filter((g) => g.r.key).length; toast(s, `🏆 ${got.length} achievements unlocked!${keys ? ` +${keys} crate key${keys > 1 ? 's' : ''}` : ''} See Profile (P).`, 'good'); send(s, { t: 'sfx', n: 'achievement' }); }
  if (got.length) send(s, meState(s));
  checkRunGoals(s);
  codexFlush(s);   /* 📖 F2 */
}
// ⭐ F5: time to reach floors 10 / 25 / 50 / 100… this run (ms since p.rs.t); -1 = passed before tracking started (old save)
function runTrack(p) {
  const r = p.rs; if (!r) return; for (const n of G.RUN_MARKS(p.asc)) if ((p.floors || 1) >= n && r.f[n] === undefined) r.f[n] = r.o ? -1 : Date.now() - r.t;
}
const runMedalSum = (p) => runMedals(p).reduce((a, t) => a + Math.min(5, t), 0);
// ⭐ F1/F5: the Ascension payout now (base + run bonus) and the report card. Called by ascend BEFORE the run resets.
function runReport(p) {
  const r = p.rs || { t: Date.now(), l: 0, f: {}, o: 1 }, earned = Math.max(0, (p.lifetime || 0) - r.l), medals = runMedalSum(p), B = G.ascendBonus(p.asc, earned, medals);
  const goals = G.runGoals(p.asc), d = (p.run && p.run.d) || {}, done = goals.filter((g) => d[g.id]);
  const best = p.runBest || (p.runBest = { f: {} }), last = p.runLast, ms = r.o ? -1 : Date.now() - r.t;
  const marks = G.RUN_MARKS(p.asc).map((n) => { const v = r.f[n] ?? -1, pb = best.f[n] ?? -1; return [n, v, last && last.f ? last.f[n] ?? -1 : -1, pb, v >= 0 && (pb < 0 || v < pb) ? 1 : 0]; });
  const rep = { a: p.asc, ms, earned, medals, base: B.base, earn: B.earn, medal: B.medal, bonus: B.bonus, cap: B.cap, goalStars: done.reduce((a, g) => a + (g.stars || 0), 0), goals: done.length, goalsAll: goals.length, marks,
    lastMs: last ? last.ms : -1, bestMs: best.ms ?? -1, pbRun: ms >= 0 && (best.ms === undefined || best.ms < 0 || ms < best.ms) ? 1 : 0 };
  for (const [n, v, , , pb] of marks) if (pb) best.f[n] = v;
  if (rep.pbRun) best.ms = ms;
  p.runLast = { a: p.asc, ms, e: earned, m: medals, s: B.total + rep.goalStars, f: Object.fromEntries(marks.filter((x) => x[1] >= 0).map((x) => [x[0], x[1]])) };
  return { rep, stars: B.total };
}
// 🏁 Run milestones (T8): G.runGoals(asc) for the current run; p.run.d marks the ones paid this run (reset on Ascension)
function checkRunGoals(s) {
  const p = s.p; if (!p.run || p.run.a !== (p.asc || 0)) p.run = { a: p.asc || 0, d: {} };
  runTrack(p);
  const lines = G.countOf(p.machines, 'dropper'), got = [];
  for (const g of G.runGoals(p.asc)) {
    if (p.run.d[g.id] || G.runGoalVal(g, p.floors || 1, lines) < g.n) continue;
    p.run.d[g.id] = 1; giveKey(p, g.key); if (g.stars) { p.stars += g.stars; bump(p, 'starsEarned', g.stars); } got.push(g);
  }
  if (!got.length) return;
  const stars = got.reduce((a, g) => a + g.stars, 0);
  toast(s, `🏁 Run milestone${got.length > 1 ? 's' : ''}: ${got.map((g) => g.text).join(', ')}! +${got.map((g) => G.CRATES[g.key].name).join(', ')} key${got.length > 1 ? 's' : ''}${stars ? ` and ⭐ ${stars} Prestige Star${stars > 1 ? 's' : ''}` : ''}`, 'good');
  send(s, { t: 'sfx', n: 'achievement' }); send(s, meState(s));
}

// ===================== World Boss =====================
let bossDownAny = false, boss = null, nextBossAt = Date.now() + (process.env.BOSS_SOON ? 4000 : 4 * 60000);
function bossSessions() {
  // only players near the Capital Hub receive boss updates
  const out = [], h = G.hubSites(0, 0).center;
  for (const s of sessions.values()) if (!s.inMine && Math.abs(s.x - h.x) < 90 && Math.abs(s.y - h.y) < 90) out.push(s);
  return out;
}
function bossCast(msg) { const d = JSON.stringify(msg); for (const s of bossSessions()) sendRaw(s, d); }
function spawnBoss() {
  const h = G.hubSites(0, 0).center, near = Math.max(1, bossSessions().length, Math.ceil(sessions.size * 0.4));
  const hp = G.BOSS.baseHp + G.BOSS.perPlayer * near;
  // in the open plaza between the Great Works board (center +16) and the arrival point (center +48), so it is in plain view
  boss = { hp, max: hp, x: h.x, y: h.y + 30, hx: h.x, hy: h.y + 30, ends: Date.now() + G.BOSS.duration, next: Date.now() + 4000, atk: null, daze: 0, rage: false, last: Date.now(), dmg: new Map(), fdx: 0, fdy: 1, stag: 0, scraps: [], sid: 0 };
  for (const s of sessions.values()) { s.bhp = G.BOSS.hp; s.koUntil = 0; s.bScrap = 0; }
  sysChat(`🤖 WORLD BOSS: The ${G.BOSS.name} is attacking the Capital Hub! Travel there (5): F smash, hold Z for a Heavy Slam, F in mid-air to slam, X to throw scrap, R to dodge. Hit it from behind! If time runs out, it wins.`, 'event');
  broadcast({ t: 'bossAlert', on: true });
}
function bossDefeated() {
  const b = boss; boss = null; nextBossAt = Date.now() + G.BOSS.every[0] + Math.random() * (G.BOSS.every[1] - G.BOSS.every[0]);
  const ranked = [...b.dmg.entries()].sort((a, c) => c[1] - a[1]), total = ranked.reduce((a, [, d]) => a + d, 0) || 1;
  ranked.forEach(([id, d], i) => {
    const p = db.players[id]; if (!p) return; const s = sessions.get(id);
    const share = d / total, cash = Math.round(rewardCash(p, 300 + p.level * 100, 120) * (0.5 + share * 6));
    gain(p, cash, s, 'boss'); gainXP(p, 200 + share * 3000, s); p.stats.bossKills++;
    const key = i === 0 ? 'legendary' : i < 3 ? 'rare' : 'common'; giveKey(p, key); giveKey(p, 'titan');
    toast(s, `🤖 Titan defeated! You placed #${i + 1}: +$${G.fmt(cash)}, a ${G.CRATES[key].name} key and a 🤖 Titan Crate key`, 'good');
  });
  const top = ranked.slice(0, 3).map(([id], i) => `${['🥇', '🥈', '🥉'][i]} ${db.players[id]?.name}`).join('  ');
  sysChat(`🤖 The ${G.BOSS.name} has fallen! ${ranked.length} heroes fought. ${top}`, 'event');
  broadcast({ t: 'boss', boss: null, defeated: true });
}
// T19 revives: a KO'd fighter lies where they fell (s.bDown); a teammate holding F next to them for B.reviveMs (s.bRev) stands them back up with half HP
function bossDownTick(now) {
  const B = G.BOSS;
  for (const s of sessions.values()) {
    if (s.bRev) {
      const t = sessions.get(s.bRev.id);
      if (!boss || !t || !t.bDown || s.inMine || s.koUntil > now || dist(s.x, s.y, t.bDown.x, t.bDown.y) > B.reviveRange + 0.4) { s.bRev = null; send(s, { t: 'bossRev', id: 0 }); }
      else if (now - s.bRev.at >= B.reviveMs) {
        s.bRev = null; t.bDown = null; t.koUntil = 0; t.bhp = Math.round(B.hp * B.reviveHp); t.stunUntil = now + 600; bossMe(t); send(t, meState(t));
        bump(s.p, 'bossRevives'); gainXP(s.p, B.reviveXp, s); toast(s, `💚 You revived ${t.p.name}! +${B.reviveXp} XP`, 'good'); toast(t, `💚 ${s.p.name} revived you! Back in the fight.`, 'good');
        bossCast({ t: 'bossUp', id: t.p.id, by: s.p.name, n: t.p.name }); send(s, { t: 'bossRev', id: 0 });
      }
    }
    if (s.bDown && (!boss || !(s.koUntil > now))) {
      s.bDown = null; for (const r of sessions.values()) if (r.bRev && r.bRev.id === s.p.id) { r.bRev = null; send(r, { t: 'bossRev', id: 0 }); }
      if (boss) { const sp = G.hubSites(0, 0).spawn; send(s, { t: 'tp', x: sp.x, y: sp.y }); setPos(s, sp.x, sp.y); }
      bossMe(s); bossCast({ t: 'bossUp', id: s.p.id });
    }
  }
}
function bossTick(now) {
  if (boss || bossDownAny) { bossDownAny = false; for (const s of sessions.values()) if (s.bDown || s.bRev) { bossDownAny = true; break; } if (bossDownAny) bossDownTick(now); }
  if (!boss) { if (now >= nextBossAt && sessions.size > 0) spawnBoss(); return; }
  if (now >= boss.ends) {   /* time's up: the Titan WINS, nobody gets rewards */
    const fought = boss.dmg.size; boss = null; nextBossAt = now + G.BOSS.every[0];
    for (const s of sessions.values()) s.koUntil = 0;
    sysChat(fought ? `🤖 The ${G.BOSS.name} WON! It shrugged off ${fought} fighter${fought > 1 ? 's' : ''} and stomped away. No rewards this time.` : `🤖 The ${G.BOSS.name} stomped off into the wilderness... It'll be back.`, 'event'); broadcast({ t: 'boss', boss: null, lost: fought ? 1 : 0 }); return;
  }
  const dt = Math.min(0.25, (now - boss.last) / 1000); boss.last = now;
  const B = G.BOSS, near = bossSessions().filter((x) => dist(x.s ? 0 : x.x, x.y, boss.x, boss.y) < 34 && !(x.koUntil > now) && !(x.pz > 0.3));   /* 🧗 up on the Sky Climb (~32 m away) you're out of the Titan's reach: its knockback dropped climbers to the ground */
  boss.stag = Math.max(0, boss.stag - B.stagDecay * dt);
  boss.scraps = boss.scraps.filter((c) => c.until > now);
  for (const x of near) {
    if (x.bhp === undefined) x.bhp = B.hp;
    if (x.bhp < B.hp && now - (x.lastBHurt || 0) > B.regenDelay) { const was = Math.floor(x.bhp / 10); x.bhp = Math.min(B.hp, x.bhp + B.regen * dt); if (Math.floor(x.bhp / 10) !== was) bossMe(x); }
    if ((x.bScrap || 0) < B.scrapMax) for (let i = boss.scraps.length - 1; i >= 0; i--) { const c = boss.scraps[i]; if (dist(x.x, x.y, c.x, c.y) < 1.4) { boss.scraps.splice(i, 1); x.bScrap = (x.bScrap || 0) + 1; bossMe(x); send(x, { t: 'fx', kind: 'pickup', x: c.x, y: c.y, text: '🔩 +1 scrap (X to throw)' }); if (x.bScrap >= B.scrapMax) break; } }
  }
  const randIn = (r) => r[0] + Math.random() * (r[1] - r[0]);
  // a charge in progress: slide along the lane, flattening anyone in it
  if (boss.atk && boss.atk.k === 'charge' && now >= boss.atk.at) {
    const a = boss.atk, len = Math.hypot(a.x1 - a.x0, a.y1 - a.y0), f = Math.min(1, ((now - a.at) / 1000) * B.chargeSpeed / Math.max(len, 0.1));
    boss.x = a.x0 + (a.x1 - a.x0) * f; boss.y = a.y0 + (a.y1 - a.y0) * f;
    for (const x of near) if (!a.hit.has(x) && dist(x.x, x.y, boss.x, boss.y) < B.chargeWidth + 1.2) { a.hit.add(x); bossHurt(x, now, boss.x, boss.y, '🐂 CHARGED! Step out of the red lane, or dodge-roll (R) through it.', 'charge'); }
    if (f >= 1) { boss.atk = null; boss.daze = now + B.daze; boss.next = now + B.daze + 600; bossCast({ t: 'bossDaze', ms: B.daze }); }
    return;
  }
  // resolve a telegraphed attack
  if (boss.atk && now >= boss.atk.at) {
    const a = boss.atk; boss.atk = null; boss.next = now + randIn(boss.rage ? B.rageGap : B.gap);
    if (a.k === 'stomp') for (const x of near) { if (dist(x.x, x.y, boss.x, boss.y) < B.stompRadius) bossHurt(x, now, boss.x, boss.y, '💥 STOMPED! Get out of the red ring, or dodge-roll (R) as it lands.', 'stomp'); }
    if (a.k === 'rain') { for (const x of near) { if (a.spots.some(([sx, sy]) => dist(x.x, x.y, sx, sy) < B.rainR)) bossHurt(x, now, x.x + (Math.random() - 0.5), x.y + (Math.random() - 0.5), '🔩 Hit by falling scrap! Watch the red circles.', 'rain'); } for (const [sx, sy] of a.spots) boss.scraps.push({ id: ++boss.sid, x: sx, y: sy, until: now + B.scrapLife }); }
    return;
  }
  if (boss.atk) return;
  if (boss.daze > now) return;
  // walk toward the closest fighter (stays near the plaza)
  let tgt = null, td = 1e9; for (const x of near) { const d = dist(x.x, x.y, boss.x, boss.y); if (d < td) { td = d; tgt = x; } }
  if (tgt) { const d0 = Math.max(0.01, td); boss.fdx = (tgt.x - boss.x) / d0; boss.fdy = (tgt.y - boss.y) / d0; }   /* it faces its target: hit it from behind */
  if (tgt && td > 3.2) {
    const sp = (boss.rage ? B.rageSpeed : B.speed) * dt, k = Math.min(1, sp / td); let nx = boss.x + (tgt.x - boss.x) * k, ny = boss.y + (tgt.y - boss.y) * k;
    const hd = dist(nx, ny, boss.hx, boss.hy); if (hd > B.leash) { nx = boss.hx + (nx - boss.hx) * B.leash / hd; ny = boss.hy + (ny - boss.hy) * B.leash / hd; }
    boss.x = nx; boss.y = ny;
  }
  // pick the next attack
  if (now < boss.next || !tgt) return;
  const close = near.filter((x) => dist(x.x, x.y, boss.x, boss.y) < B.stompRadius + 2).length, roll = Math.random();
  if (close && roll < 0.4) { boss.atk = { k: 'stomp', at: now + B.stompWarn }; bossCast({ t: 'bossStomp', warn: B.stompWarn, r: B.stompRadius }); }
  else if (roll < 0.72) {
    const d = Math.max(td, 0.5), ux = (tgt.x - boss.x) / d, uy = (tgt.y - boss.y) / d;
    let x1 = boss.x + ux * B.chargeLen, y1 = boss.y + uy * B.chargeLen; const hd = dist(x1, y1, boss.hx, boss.hy); if (hd > B.leash + 6) { x1 = boss.hx + (x1 - boss.hx) * (B.leash + 6) / hd; y1 = boss.hy + (y1 - boss.hy) * (B.leash + 6) / hd; }
    boss.atk = { k: 'charge', at: now + B.chargeWarn, x0: boss.x, y0: boss.y, x1, y1, hit: new Set() };
    bossCast({ t: 'bossCharge', warn: B.chargeWarn, x0: +boss.x.toFixed(2), y0: +boss.y.toFixed(2), x1: +x1.toFixed(2), y1: +y1.toFixed(2), w: B.chargeWidth, speed: B.chargeSpeed });
  } else {
    const n = Math.round(randIn(boss.rage ? B.rageRainN : B.rainN)), spots = [];
    for (let i = 0; i < n; i++) { const x = near[i % near.length]; spots.push([+(x.x + (Math.random() - 0.5) * 5).toFixed(2), +(x.y + (Math.random() - 0.5) * 5).toFixed(2)]); }
    boss.atk = { k: 'rain', at: now + B.rainWarn, spots }; bossCast({ t: 'bossRain', warn: B.rainWarn, r: B.rainR, spots });
  }
}
// An attack connects: a dodge roll in progress makes you untouchable (and counts as a perfect dodge), otherwise stun + knockback + combo lost
function bossMe(s) { send(s, { t: 'bossMe', hp: Math.ceil(s.bhp ?? G.BOSS.hp), max: G.BOSS.hp, ko: s.koUntil > Date.now() ? s.koUntil - Date.now() : 0, sc: s.bScrap || 0 }); }
function bossHurt(s, now, fx, fy, msg, kind) {
  if (s.dodgeUntil > now) { s.bCombo = (s.bCombo || 0) + 3; s.bComboAt = now; bump(s.p, 'perfectDodges'); send(s, { t: 'bossDodge', combo: s.bCombo }); return; }
  s.stunUntil = now + 1000; s.bCombo = 0; bump(s.p, 'bossHitsTaken');
  const B = G.BOSS; s.bhp = (s.bhp ?? B.hp) - (B.hurt[kind] || 25) * (boss && boss.rage ? B.rageHurt : 1); s.lastBHurt = now;
  if (s.bhp <= 0 && boss) {   /* knocked out: benched for 10 s, the Titan heals, you're thrown back to the plaza edge */
    s.bhp = B.hp; s.koUntil = now + B.koMs; s.bScrap = 0; bump(s.p, 'bossKOs'); const heal = Math.round(boss.max * B.koHeal); boss.hp = Math.min(boss.max, boss.hp + heal);
    s.bDown = { x: s.x, y: s.y }; s.bRev = null; bossMe(s);   /* T19: you stay down where you fell; a teammate can revive you, else you're thrown back to the plaza edge when the timer ends (bossDownTick) */
    bossCast({ t: 'bossKO', n: s.p.name, heal, id: s.p.id, x: +s.x.toFixed(2), y: +s.y.toFixed(2), ms: B.koMs }); toast(s, `💀 KNOCKED OUT! The Titan healed. A teammate can revive you (hold F next to you for ${B.reviveMs / 1000} s), or you're back in ${B.koMs / 1000} s.`, 'err'); send(s, meState(s)); return;
  }
  bossMe(s);
  const d = dist(s.x, s.y, fx, fy), k = d < 0.3 ? 0 : 4 / d, a = Math.random() * Math.PI * 2, nx = s.x + (d < 0.3 ? Math.cos(a) * 4 : (s.x - fx) * k), ny = s.y + (d < 0.3 ? Math.sin(a) * 4 : (s.y - fy) * k);
  if (!solidAt(nx, ny, s, s.f)) { send(s, { t: 'tp', x: nx, y: ny }); setPos(s, nx, ny); }
  toast(s, msg, 'err'); send(s, meState(s));
}

// ===================== World systems =====================
// 📅 Event calendar (T6): the next event's kind is rolled ahead of time, so the calendar can name it
let nextEventType = null;
function calendarState() {
  const now = Date.now(), types = Object.keys(EVENTS).filter((t) => t !== (event ? event.type : lastEventType));
  if (!types.includes(nextEventType)) nextEventType = types[Math.floor(Math.random() * types.length)];
  const ne = EVENTS[nextEventType], day = new Date(now); day.setUTCHours(24, 0, 0, 0);
  return { t: 'calendar', now, event: eventState(), next: { at: event ? 0 : Math.max(now, nextEventAt), icon: ne.icon, name: ne.name, desc: ne.desc }, gap: EVENT_GAP, len: EVENT_LEN,
    boss: boss ? { on: 1, left: Math.max(0, boss.ends - now) } : { at: Math.max(now, nextBossAt) }, every: G.BOSS.every, day: day.getTime() };
}
function startEvent() {
  const types = Object.keys(EVENTS).filter((t) => t !== lastEventType), type = types.includes(nextEventType) ? nextEventType : types[Math.floor(Math.random() * types.length)]; lastEventType = type; nextEventType = null;
  event = { type, end: Date.now() + EVENT_LEN };
  const e = eventState(); broadcast({ t: 'event', event: e });
  sysChat(`${e.icon} WORLD EVENT: ${e.name}! ${e.desc}`, 'event');
}

let last = Date.now(), simAcc = 0, secAcc = 0, meAcc = 0, slowAcc = 0, settleAcc = 0, bossAcc = 0;
setInterval(() => {
  const now = Date.now(), dt = Math.min(0.5, (now - last) / 1000); last = now;
  /* 🧗 a new UTC day: a new Sky Climb (5 sections, shuffled); checkpoints from yesterday's course don't count */
  if (G.pkSetDay(today())) { for (const ss of sessions.values()) { ss.pkCp = 0; ss.pkAssist = false; } broadcast({ t: 'pkDay', d: G.PARKOUR.day }); sysChat(`🧗 Today's Sky Climb: ${G.PARKOUR.SECS.join(' → ')}`, 'event'); }
  // events
  if (event && now >= event.end) { event = null; meteors = []; nextEventAt = now + EVENT_GAP[0] + Math.random() * (EVENT_GAP[1] - EVENT_GAP[0]); broadcast({ t: 'event', event: null }); }
  else if (!event && now >= nextEventAt && sessions.size > 0) startEvent();
  if (event && (event.type === 'meteor' || event.type === 'keyfall')) {
    meteorTimer -= dt;
    if (meteorTimer <= 0 && meteors.length < 25) { meteorTimer = 1.5; const h = G.hubSites(0, 0).center; meteors.push({ id: meteorUid++, x: h.x - 28 + Math.random() * 56, y: h.y - 28 + Math.random() * 56, born: now }); }
  }
  bossTick(now);
  bsmTick(now);
  prison.tick(dt); raid.tick();
  bossAcc += dt;
  if (boss && bossAcc >= 0.1) { bossAcc = 0; bossCast({ t: 'boss', boss: { hp: boss.hp, max: boss.max, x: +boss.x.toFixed(2), y: +boss.y.toFixed(2), left: boss.ends - now, fighters: boss.dmg.size, rage: boss.rage ? 1 : 0, daze: boss.daze > now ? 1 : 0, chg: boss.atk && boss.atk.k === 'charge' ? 1 : 0, fx: +boss.fdx.toFixed(2), fy: +boss.fdy.toFixed(2), st: Math.round(boss.stag), sc: boss.scraps.map((c) => [c.id, +c.x.toFixed(1), +c.y.toFixed(1)]) } }); }
  // per-player world logic
  for (const s of sessions.values()) {
    if (s.inMine) continue;
    for (let k = meteors.length - 1; k >= 0; k--) {
      const mt = meteors[k];
      if (now - mt.born > 1200 && dist(s.x, s.y, mt.x, mt.y) < 1.2) {
        if (event && event.type === 'keyfall') { const kind = Math.random() < 0.08 ? 'rare' : Math.random() < 0.3 ? 'mine' : 'common'; meteors.splice(k, 1); giveKey(s.p, kind); bump(s.p, 'keysCaught'); send(s, { t: 'fx', kind: 'pickup', x: mt.x, y: mt.y, text: `+1 ${G.CRATES[kind].icon} ${G.CRATES[kind].name} key` }); send(s, meState(s)); continue; }
        const n = 1 + Math.floor(Math.random() * 3), cash = padPlayer(s.p) ? rewardCash(s.p, 60, 10 * n) : sellPrice('star_ore', s.p) * n * (1 + (s.p.floors || 1) / 10); meteors.splice(k, 1); gain(s.p, cash, s, 'meteor'); bump(s.p, 'starOre', n); bump(s.p, 'meteorCash', cash);
        send(s, { t: 'fx', kind: 'pickup', x: mt.x, y: mt.y, text: `+${n} Star Ore: $${G.fmt(cash)}` });
      }
    }
  }
  // factory ticks: lazy offline simulation — only simulate online players + any tower with an online visitor.
  // Offline accounts catch up in O(1) via catchUpPlayer() on login / visit instead of ticking every 333 ms.
  simAcc += dt;
  if (simAcc >= G.TICK) {
    simAcc -= G.TICK;
    const active = new Set();
    for (const s of sessions.values()) {
      active.add(s.p.id);
      if (s.towerId && db.players[s.towerId]) active.add(s.towerId);
    }
    for (const id of active) {
      const p = db.players[id]; if (!p) continue;
      let sim = sims.get(id); if (!sim) { catchUpPlayer(p, now); sims.set(id, (sim = new BaseSim(p))); }
      sim.step(G.TICK);
    }
    for (const id of sims.keys()) if (!active.has(id)) sims.delete(id);
  }
  // world snapshot: nearby players only, pre-serialized once per tick, distance-throttled for far/isolated players
  wTickN++;
  const meteorsStr = meteors.length ? JSON.stringify(meteors.map((m) => ({ id: m.id, x: m.x, y: m.y, age: now - m.born }))) : '[]';
  for (const s of sessions.values()) {
    if (s.inMine || !s.chunk) continue;
    const rawNear = nearbySessions(s);
    const near = [];
    let hasClose = false;
    for (let i = 0; i < rawNear.length; i++) {
      const o = rawNear[i];
      if (o === s || o.inMine) continue;
      near.push(o);
      if (!hasClose) { const dx = o.x - s.x, dy = o.y - s.y; if (dx * dx + dy * dy <= W_FAR_D2) hasClose = true; }
    }
    const meteorsNear = meteors.length > 0 && Math.abs(s.cx - 3.5) < 6 && Math.abs(s.cy - 3.5) < 6;
    if (!hasClose && !meteorsNear) {
      if (near.length === 0) { if (!s.wHadPlayers && (wTickN + s.wOff) % 3 !== 0) continue; }
      else if ((wTickN + s.wOff) % 2 !== 0) continue;
    }
    let list = near;
    if (list.length > W_MAX) list = list.sort((a, b) => ((a.x - s.x) ** 2 + (a.y - s.y) ** 2) - ((b.x - s.x) ** 2 + (b.y - s.y) ** 2)).slice(0, W_MAX);   /* 👥 big crowds: the nearest 40 */
    const towers = [];
    for (let dy = -G.AOI; dy <= G.AOI; dy++) for (let dx = -G.AOI; dx <= G.AOI; dx++) { const o = db.players[W.claims[G.ck(s.cx + dx, s.cy + dy)]]; if (o && o.home && o.home[0] === s.cx + dx && o.home[1] === s.cy + dy) towers.push(o); }
    const known = s.wKnown || (s.wKnown = new Map()), nearIds = new Set(), pParts = [];   /* 📉 name/colour/look only when someone appears or changes (the client keeps them) */
    for (let i = 0; i < list.length; i++) {
      const o = list[i], id = o.p.id;
      wStatic(o); nearIds.add(id);
      const full = known.get(id) !== o.wStK; if (full) known.set(id, o.wStK);
      pParts.push(wEntry(o, now, full));
    }
    const rs = raid.snap(s, towers);
    sendRaw(s, `{"t":"w",${JSON.stringify(rs).slice(1, -1)},"players":[${pParts.join(',')}],"meteors":${meteorsNear ? meteorsStr : '[]'},"shields":{}}`);
    s.wHadPlayers = list.length > 0;
    for (const id of known.keys()) if (!nearIds.has(id)) known.delete(id);
  }
  // 1 Hz
  secAcc += dt;
  if (secAcc >= 1) {
    secAcc -= 1;
    for (const s of sessions.values()) {
      const p = s.p; p.playtime += 1; if (p.playtime % 5 === 2) grantMilestoneCos(p, s);   /* 🏅 milestone cosmetics arrive by themselves */ 
      const gm = G.prisonLv(p, 'ghost'); if (gm) { const v = G.rankCost(p.mine.rank, p.mine.prestige) * 0.0004 * gm * G.pmShards(p); p.mine.shards += v; bump(p, 'shardsEarned', v); bump(p, 'ghostShards', v); }   /* 👻 Ghost Miner: idle Shards in every mode */
      if (mineV2.enabled) mineV2.tick(s); else if ((s.inMine || gm) && p.playtime % 5 === 0) autoRank(s); bump(p, timeBucket(s));
      s.earn[Math.floor(now / 1000 + 1) % 30] = 0;
      const q = G.QUESTS[p.quest];
      if (q && q.check(p)) { const cash = padPlayer(p) ? Math.round(Math.max(q.reward, padRate(p) * 60)) : rewardCash(p, q.reward, 120); p.quest++; gain(p, cash, s, 'quest'); gainXP(p, 60 + p.quest * 30, s); toast(s, `✅ Quest complete: +$${G.fmt(cash)}`, 'good'); send(s, meState(s)); }
      checkProgress(s); discTick(s);   /* 🧭 FUN-A */
    }
    flushPledges(); lineRobot(); workVoteTick(Date.now());
    if (worksDirty) { worksDirty = false; broadcast(worksState()); }
  }
  settleAcc += dt;
  if (settleAcc >= 300) settleAcc = 0;
  meAcc += dt;
  if (meAcc >= 0.25) { meAcc = 0; for (const s of sessions.values()) send(s, meState(s)); }
  slowAcc += dt;
  if (slowAcc >= 2) {
    slowAcc = 0;
    lbTick();
    if (event) broadcast({ t: 'event', event: eventState() });
  }
}, 100);

// ===================== Tower VIPs & Shiny machines (F3/F4, @claude-e) =====================
// ✨ F4: every dropper bought or upgraded rolls G.SHINY.chance once per level; a Shiny one (m.sh = 1) drops 25% faster (BaseSim).
// SHINY_TEST=1 (server env, testing only) makes every roll hit.
const SHINY_P = process.env.SHINY_TEST === '1' ? 1 : G.SHINY.chance;
function shinyRoll(p, q) {
  if (!q || q.k !== 'dropper' || q.sh || Math.random() >= SHINY_P) return;
  q.sh = 1; bump(p, 'shiniesFound');
  const s = sessions.get(p.id); if (s) { send(s, { t: 'shiny', x: q.x, y: q.y, f: q.f || 0 }); toast(s, `✨ SHINY! Your dropper on floor ${(q.f || 0) + 1} turned Shiny: +25% drop rate for the rest of this run!`, 'good'); }
  sysChat(`✨ ${p.name} found a Shiny Dropper!`, 'rare');
}
function shinyParts(p, parts) { for (const q of parts) shinyRoll(p, q); }
// 🎩 F3: while you're online a VIP turns up by the elevator of one of your floors every 4-7 min; up to G.VIP.max wait (p.vip.q).
// The timer (p.vip.left) only runs while you're online. VIP_TEST=1 (server env, testing only) makes one arrive every 3 s.
const VIP_EVERY = process.env.VIP_TEST === '1' ? [3000, 3000] : G.VIP.every;
/* Prospector: x5 gilded chance (at least 5%) on one floor for 60 s */
const vipGild = (p, f, g) => (p.vip && p.vip.gf === f && p.vip.ge > Date.now() ? Math.min(1, Math.max(G.VIP.gildMin, g * G.VIP.gildMult)) : g);
function vipTick() {
  for (const s of sessions.values()) {
    const p = s.p, V = p.vip; if (!V || !p.home) continue;
    V.q = V.q.filter((v) => v.f < (p.floors || 1));   /* floors gone after an Ascension */
    V.left = Math.min(V.left, VIP_EVERY[1]) - 1000; if (V.left > 0) continue;
    V.left = (VIP_EVERY[0] + Math.random() * (VIP_EVERY[1] - VIP_EVERY[0])) / (1 + linkRd(p).vipChanceBonus);   /* 🔬 R&D VIP Magnet */
    if (V.q.length >= G.VIP.max) continue;
    const fs = [...new Set(p.machines.filter((m) => m.k === 'dropper' && (m.f || 0) < (p.floors || 1)).map((m) => m.f || 0))], f = fs.length ? fs[Math.floor(Math.random() * fs.length)] : 0;
    let i = 0; while (V.q.some((v) => v.f === f && v.i === i)) i++;
    const k = G.VIP_IDS[Math.floor(Math.random() * G.VIP_IDS.length)], T = G.VIP.TYPES[k];
    V.q.push({ id: ++V.n, k, f, i });
    send(s, meState(s)); send(s, { t: 'vipNew', k, f });
    toast(s, `🎩 A VIP is waiting by the elevator on floor ${f + 1}: ${T.icon} ${T.name} (${T.desc}). Walk up and press E.`, 'good');
  }
}
setInterval(vipTick, 1000);
// { id }: greet a waiting VIP. You must stand next to it, on its floor of your own tower.
handlers.vipClaim = (s, m) => {
  const p = s.p, V = p.vip, v = V && V.q.find((o) => o.id === (m && m.id));
  if (!v || v.f >= (p.floors || 1)) return err(s, 'That VIP has already left.');
  const F = G.footOf(p.home), sp = G.vipSpot(F, v.i);
  if (s.inMine || s.inBsm || (s.f || 0) !== v.f || (v.f > 0 && s.towerId !== p.id) || !G.inFoot(F, s.x, s.y) || dist(s.x, s.y, sp.x, sp.y) > G.VIP.reach) return err(s, `Walk up to the VIP on floor ${v.f + 1} first.`);
  V.q.splice(V.q.indexOf(v), 1);
  let text, big = false;
  const padTip = () => {
    const PADS_MOD = require('./shared/pads.js');
    if (pads.enabled && p.padProto) {
      const gm = (tid) => robots.multFor(p, tid) * liveOps.activeMult(p, tid) * empire.polishMult(p) * skyline.incomeMult(p);
      PADS_MOD.settle(p.padProto, Date.now(), gm);
      const ips = PADS_MOD.totalIncome(p.padProto, gm);
      const c = Math.max(250, Math.round(ips * 30));
      gain(p, c, s, 'vip');
      if (pads.handlers.padSync) pads.handlers.padSync(s);
      return c;
    }
    const c = rewardCash(p, 50, 20); gain(p, c, s, 'vip'); return c;
  };
  if (v.k === 'spender') {
    const PADS_MOD = require('./shared/pads.js');
    let c = 0;
    if (pads.enabled && p.padProto) {
      const gm = (tid) => robots.multFor(p, tid) * liveOps.activeMult(p, tid) * empire.polishMult(p) * skyline.incomeMult(p);
      PADS_MOD.settle(p.padProto, Date.now(), gm);
      const ips = PADS_MOD.totalIncome(p.padProto, gm);
      c = Math.max(500, Math.round(ips * G.VIP.spendSecs));
      gain(p, c, s, 'vip');
      if (pads.handlers.padSync) pads.handlers.padSync(s);
    } else {
      const sim = sims.get(p.id), ips = sim ? sim.lines.reduce((a, L) => a + (L.f === v.f ? L.ips || 0 : 0), 0) : 0;
      c = Math.round(Math.max(ips * G.VIP.spendSecs, rewardCash(p, 100, 10)));
      gain(p, c, s, 'vip');
    }
    text = `💼 Big Spender paid $${G.fmt(c)} (90 s of tower income)!`; big = true;
  } else if (v.k === 'prospector') {
    V.gf = v.f; V.ge = Date.now() + G.VIP.gildMs;
    if (p.boosts) { p.boosts.overdrive = Math.max(p.boosts.overdrive || 0, Date.now() + G.VIP.gildMs); }
    text = `⛏️ Surge Tech activated a 60 s ×2 tower surge & gilded boost!`; big = true;
  } else if (v.k === 'inspector') {
    const PADS_MOD = require('./shared/pads.js');
    if (pads.enabled && p.padProto) {
      const flIdx = Math.min(v.f, Math.max(0, (p.padProto.unlockedFloors || 1) - 1));
      const fl = p.padProto.floors[flIdx] || (p.padProto.floors[flIdx] = { owned: [] });
      const meta = PADS_MOD.floorMeta(flIdx);
      const avail = PADS_MOD.availablePads(fl.owned, meta.themeId);
      if (avail.length > 0) {
        avail.sort((a, b) => PADS_MOD.padCost(a, flIdx) - PADS_MOD.padCost(b, flIdx));
        const freePad = avail[0];
        fl.owned.push(freePad.id);
        if (flIdx === p.padProto.floor) p.padProto.owned = fl.owned;
        if (pads.handlers.padSync) pads.handlers.padSync(s);
        text = `📋 Pad Engineer built ${freePad.label} on Floor ${flIdx + 1} for FREE!`; big = true;
      } else {
        text = `📋 Pad Engineer: Floor ${flIdx + 1} is complete! Here's a $${G.fmt(padTip())} bonus.`;
      }
    } else {
      let best = null, bc = Infinity;
      for (const q of p.machines) if ((q.f || 0) === v.f && q.k !== 'belt' && G.canUpgrade(q.k) && G.levelOf(q) < G.maxLevel(q.k)) { const c = G.upgradeCost(q.k, G.levelOf(q), 0, G.linePos(p.home, q, p.asc)); if (c < bc) { bc = c; best = q; } }
      if (best) {
        best.lv = G.levelOf(best) + 1; shinyRoll(p, best); if (best.k === 'dropper') syncBelts(p); bump(p, 'upgradesBought'); baseChanged(p, p.claims);
        text = `📋 Pad Engineer upgraded a ${G.MACHINES[best.k].name} on floor ${v.f + 1} to ${G.tierName(best.k, G.levelOf(best))} for free!`; big = true;
      } else text = `📋 Pad Engineer: everything on floor ${v.f + 1} is maxed! Here's a $${G.fmt(padTip())} tip instead.`;
    }
  } else if (Math.random() < G.VIP.keyChance) { giveKey(p, 'common'); text = '🗝️ Keymaster handed you a 📦 Common crate key!'; big = true; }
  else text = `🗝️ Keymaster: no spare keys today, but here's a $${G.fmt(padTip())} bonus!`;
  bump(p, 'vipsMet'); bump(p, 'vip_' + v.k);
  fever.recordAction(s, 'vipGreet');
  mastery.grantXp(s, 'vipGreet');
  send(s, { t: 'vipGot', id: v.id, k: v.k, f: v.f, i: v.i, text, big }); send(s, meState(s));
};

// ===== T18: Social (likes, tips, Tower of the Week — R19) =====
let socialTimeOffset = 0, totwCache = null;
function socialNow() { return Date.now() + (process.env.SOCIAL_TEST ? socialTimeOffset : 0); }
function socialDay(now) { return new Date(now).toISOString().slice(0, 10); }
function weeklyLikesOf(p, now = socialNow()) {
  return p && p.wLikes && p.wLikes.w === G.weekId(now) ? (p.wLikes.n | 0) : 0;
}
function socialMe(p, now = socialNow()) {
  const w = G.weekId(now), d = socialDay(now);
  const liked = p.likedW && p.likedW.w === w && Array.isArray(p.likedW.ids) ? p.likedW.ids : [];
  const tipDay = p.tipDay && p.tipDay.d === d ? p.tipDay : null;
  const tipped = tipDay && Array.isArray(tipDay.targets) ? tipDay.targets : [];
  const tipsUsed = tipDay ? (tipDay.n | 0) : 0;
  return {
    likes: p.likes || 0,
    wLikes: weeklyLikesOf(p, now),
    liked,
    tipped,
    tipsLeft: Math.max(0, G.SOCIAL.dailyTips - tipsUsed),
    tipBoostUntil: (p.tipBoostUntil || 0) > now ? p.tipBoostUntil : 0,
  };
}
function totwState(now = socialNow()) {
  const w = G.weekId(now);
  if (totwCache && totwCache.week === w && Math.abs(now - totwCache.at) < 10000) return totwCache.data;
  const rows = [];
  for (const p of Object.values(db.players)) {
    if (!p || !p.home) continue;
    const wl = weeklyLikesOf(p, now), al = p.likes || 0;
    if (wl > 0 || al > 0) rows.push({ p, wl, al });
  }
  const hasWeekly = rows.some((r) => r.wl > 0);
  rows.sort((a, b) => (hasWeekly ? (b.wl - a.wl || b.al - a.al) : (b.al - a.al)) || (b.p.floors || 1) - (a.p.floors || 1) || a.p.name.localeCompare(b.p.name));
  const fmtRow = (r) => ({ id: r.p.id, name: r.p.name, color: r.p.color, wLikes: r.wl, likes: r.al, floors: r.p.floors || 1, asc: r.p.asc || 0, star: towerStarSummary(r.p).s, online: sessions.has(r.p.id) });
  const data = { t: 'totw', week: w, ends: G.weekEnd(w), hasWeekly, winner: rows.length ? fmtRow(rows[0]) : null, top: rows.slice(0, 5).map(fmtRow) };
  totwCache = { week: w, at: now, data };
  return data;
}
handlers.likeTower = (s, m) => {
  const p = s.p, now = socialNow(), w = G.weekId(now), d = socialDay(now);
  const ownerId = String((m && m.owner) || ''), target = db.players[ownerId];
  if (!target || !target.home) return err(s, 'Tower not found.');
  if (target.id === p.id) return err(s, "You can't like your own tower!");
  if ((p.playtime || 0) < G.SOCIAL.likeMinPlay) return err(s, `Play ${Math.ceil((G.SOCIAL.likeMinPlay - (p.playtime || 0)) / 60)} more min before your likes count.`);   /* 🤝 FUN-E: no throwaway-account likes */
  if (!p.likedW || p.likedW.w !== w || !Array.isArray(p.likedW.ids)) { if (p.likedW && Array.isArray(p.likedW.ids) && p.likedW.ids.length) p.likedWPrev = p.likedW; p.likedW = { w, ids: [] }; }
  if (p.likedW.ids.includes(target.id)) return err(s, `You already liked ${target.name}'s tower this week!`);
  p.likedW.ids.push(target.id);
  target.likes = (target.likes || 0) + 1;
  if (!target.wLikes || target.wLikes.w !== w) { if (target.wLikes && target.wLikes.n) target.wLikesPrev = target.wLikes; target.wLikes = { w, n: 0 }; }   /* 🤝 FUN-E: keep last week's count for the payout */
  target.wLikes.n++;
  totwCache = null;
  if (!p.likeDay || p.likeDay.d !== d) p.likeDay = { d, n: 0 };
  let xpNote = '';
  if (p.likeDay.n < G.SOCIAL.dailyLikes) {
    p.likeDay.n++;
    gainXP(p, G.SOCIAL.likeXp, s);
    xpNote = ` (+${G.SOCIAL.likeXp} XP)`;
  }
  pushChunk(G.ck(target.home[0], target.home[1]));
  send(s, meState(s)); send(s, totwState(now)); sfxTo(s, 'achievement');
  toast(s, `❤️ You liked ${target.name}'s tower!${xpNote}`, 'good');
  const ts = sessions.get(target.id);
  if (ts) { send(ts, meState(ts)); sfxTo(ts, 'coin'); toast(ts, `❤️ ${p.name} liked your tower! (${target.wLikes.n} this week · ${target.likes} total)`, 'good'); }
};
handlers.tipTower = (s, m) => {
  const p = s.p, now = socialNow(), d = socialDay(now);
  const ownerId = String((m && m.owner) || ''), target = db.players[ownerId];
  if (!target || !target.home) return err(s, 'Tower not found.');
  if (target.id === p.id) return err(s, "You can't tip your own tower!");
  if (!p.tipDay || p.tipDay.d !== d || !Array.isArray(p.tipDay.targets)) p.tipDay = { d, n: 0, targets: [] };
  if (p.tipDay.n >= G.SOCIAL.dailyTips) return err(s, `You've used all ${G.SOCIAL.dailyTips} tower tips for today! Come back tomorrow.`);
  if (p.tipDay.targets.includes(target.id)) return err(s, `You already tipped ${target.name}'s tower today!`);
  p.tipDay.n++; p.tipDay.targets.push(target.id);
  const base = Math.max(now, target.tipBoostUntil || 0);
  target.tipBoostUntil = Math.min(now + G.SOCIAL.tipBoostMaxMs, base + G.SOCIAL.tipBoostMs);
  const ts = sessions.get(target.id);
  const tipCash = rewardCash(target, 100, 15);
  gain(target, tipCash, ts, 'tip');
  gainXP(p, G.SOCIAL.tipXp, s);
  send(s, meState(s)); sfxTo(s, 'coin');
  toast(s, `💡 Tipped ${target.name}'s tower! +25% boost (5m) & +$${G.fmt(tipCash)} for them · +${G.SOCIAL.tipXp} XP for you`, 'good');
  if (ts) { send(ts, meState(ts)); sfxTo(ts, 'coin'); toast(ts, `💡 ${p.name} tipped your tower! +25% tower value boost & +$${G.fmt(tipCash)}`, 'good'); }
};
handlers.getTotw = (s) => send(s, totwState(socialNow()));
handlers.visitTotw = (s) => {
  if (s.inMine && !s.inBsm) return err(s, 'Leave your mine first to visit Tower of the Week.');
  if (s.inBsm) bsmHandlers.leaveBsm(s);
  if (s.inPkr) pkr.leave(s);
  const tw = totwState(socialNow());
  if (!tw.winner) return err(s, 'No Tower of the Week yet — visit a tower and give it a ❤️ Like!');
  const target = db.players[tw.winner.id];
  if (!target || !target.home) return err(s, 'Tower of the Week could not be found.');
  const sp = homeSpawn(target);
  tpTo(s, sp.x, sp.y, 0);
  toast(s, `🏆 Visiting Tower of the Week: ${target.name}'s tower!`, 'good');
};
/* 👀 FUN-I: read-only look at another tower's pad floor: only which pads are built (no cash, income, robots or focus). The client asks when
   it stands in (or right in front of) that tower and again every few seconds with what it has (n); no change = no answer. */
handlers.padView = (s, m) => {
  const t0 = now0(); if (t0 - (s.padViewAt || 0) < 250 || s.inMine || s.inBsm || s.inPkr) return; s.padViewAt = t0;
  const id = m && (typeof m.id === 'string' || typeof m.id === 'number') && Object.prototype.hasOwnProperty.call(db.players, m.id) ? m.id : null, o = id !== null && db.players[id], f = m && m.f; if (!o || !o.home || !padPlayer(o) || !Number.isInteger(f) || f < 0 || f !== (s.f || 0)) return;
  const F = G.footOf(o.home); if (f > 0 ? s.towerId !== o.id : s.x < F.x0 - 14 || s.x > F.x1 + 14 || s.y < F.y0 - 14 || s.y > F.y1 + 14) return;
  const fl = f < (o.padProto.unlockedFloors || 1) && o.padProto.floors && o.padProto.floors[f], own = fl && Array.isArray(fl.owned) ? fl.owned : [];
  if (m.n === own.length) return; send(s, { t: 'padView', id: o.id, f, owned: own.slice(0, 200) });
};
/* 🤝 FUN-E: "what do I do right now?" for likes: jump to a tower you haven't liked this week (owners online first) */
handlers.visitRandom = (s) => {
  if (s.inMine || s.inBsm || s.inPkr) return err(s, 'Go back to the world first.');
  if (now0() - (s.visitRndAt || 0) < 1500) return; s.visitRndAt = now0();
  const p = s.p, w = G.weekId(socialNow()), liked = p.likedW && p.likedW.w === w && Array.isArray(p.likedW.ids) ? p.likedW.ids : [];
  const pool = Object.values(db.players).filter((o) => o && o.home && o.id !== p.id && !o.parked && (o.floors || 1) >= 2 && !liked.includes(o.id) && o.id !== s.lastVisitRnd);
  const on = pool.filter((o) => sessions.has(o.id)), pick = (on.length ? on : pool)[Math.floor(Math.random() * (on.length || pool.length))];
  if (!pick) return err(s, liked.length ? "You've liked every tower around this week! New week, new likes." : 'No other towers to visit yet.');
  s.lastVisitRnd = pick.id;
  const sp = homeSpawn(pick); tpTo(s, sp.x, sp.y, 0);
  toast(s, `🎲 Visiting ${pick.name}'s tower${sessions.has(pick.id) ? ' (online now)' : ''}: ❤️ Like it if you do (+${G.SOCIAL.likeXp} XP)`, 'info');
};
function now0() { return Date.now(); }
/* 🏆 FUN-E: Tower of the Week pays out once per week: top 5 by last week's likes get keys + cash, everyone who liked the winner gets a Rare key */
function totwPayout() {
  const prev = G.weekId(socialNow() - 7 * 86400000);
  if (W.totwPaid === prev) return;
  if (W.totwPaid === undefined && !Object.keys(db.players).length) { W.totwPaid = prev; return; }
  W.totwPaid = prev;
  const likesIn = (o) => (o.wLikes && o.wLikes.w === prev ? o.wLikes.n | 0 : o.wLikesPrev && o.wLikesPrev.w === prev ? o.wLikesPrev.n | 0 : 0);
  const rows = Object.values(db.players).filter((o) => o && o.home && likesIn(o) >= G.SOCIAL.totwMin).map((o) => [o, likesIn(o)]).sort((a, b) => b[1] - a[1] || (b[0].likes || 0) - (a[0].likes || 0)).slice(0, 5);
  if (!rows.length) return;
  const keys = [G.SOCIAL.totwKey, 'rare', 'rare', 'rare', 'common'];
  rows.forEach(([o, n], i) => {
    giveKey(o, keys[i]); const cash = rewardCash(o, 5000, i ? 900 : 3600); o.cash += cash;
    if (!i) o.totwWins = (o.totwWins || 0) + 1;
    const note = `🏆 Tower of the Week: your tower placed #${i + 1} with ❤️ ${n} likes! +${G.CRATES[keys[i]].name} key and +$${G.fmt(cash)}`;
    const ts = sessions.get(o.id); if (ts) { toast(ts, note, 'good'); sfxTo(ts, 'achievement'); send(ts, meState(ts)); } else o.socNote = note;
  });
  const win = rows[0][0];
  let scouts = 0;
  for (const o of Object.values(db.players)) {
    const lw = o.likedW && o.likedW.w === prev ? o.likedW : o.likedWPrev && o.likedWPrev.w === prev ? o.likedWPrev : null;
    if (!lw || !Array.isArray(lw.ids) || !lw.ids.includes(win.id)) continue;
    giveKey(o, 'rare'); scouts++;
    const note = `🔭 Good eye! You liked ${win.name}'s tower and it won Tower of the Week: +💎 Rare key`;
    const ts = sessions.get(o.id); if (ts) { toast(ts, note, 'good'); send(ts, meState(ts)); } else if (!o.socNote) o.socNote = note;
  }
  sysChat(`🏆 Tower of the Week: ${win.name}'s tower won with ❤️ ${rows[0][1]} like${rows[0][1] === 1 ? '' : 's'}!${scouts ? ` ${scouts} scout${scouts > 1 ? 's' : ''} who liked it early got a 💎 Rare key.` : ''} Like towers this week to pick the next winner.`, 'rare');
  totwCache = null;
}
setTimeout(totwPayout, 20000); setInterval(totwPayout, 60000);
/* 🤝 FUN-E: Co-Op points come from bump() (G.SOCIAL.coopPts), x1.5 while a crewmate is online */
function coopBump(p, k, n) {
  if (!p.empire || !p.empire.coopId || !sessions.has(p.id)) return;   // only live play counts (no offline sim)
  const ct = coopStore.get(p.empire.coopId); if (!ct || !ct.members[p.id]) return;
  const together = Object.keys(ct.members).some((id) => id !== p.id && sessions.has(id));
  const res = empire.coopCredit(p, Math.min(G.SOCIAL.coopPts[k] * n, 400) * (together ? G.SOCIAL.coopTogether : 1));
  if (!res || !res.crossed.length) return;
  const tier = coopTierName(res.ct.tier);
  for (const id of Object.keys(res.ct.members)) {
    const ts = sessions.get(id); if (!ts) continue;
    toast(ts, `🤝 ${tier}: milestone ${res.crossed.map((i) => i + 1).join(' & ')} reached${id === p.id ? '' : ` thanks to ${p.name}`}! Claim it in the Co-Op card (Fast Travel).`, 'good');
    sfxTo(ts, 'achievement'); send(ts, empire.statePayload(ts));
  }
}
function coopTierName(t) { return ({ solo: 'Solo Contract', bronze: 'Bronze Crew', silver: 'Silver Crew', gold: 'Gold Crew' })[t] || 'Co-Op'; }
function coopAnnounce(s, ct, tierDef) {
  if (ct.solo) return;
  const g = s.p.guild && W.guilds[s.p.guild];
  if (g) guildSay(g, `${s.p.name} started a ${tierDef.name}: join with code ${ct.code} (Fast Travel > Co-Op).`);
  sysChat(`🤝 ${s.p.name} started a ${tierDef.name} (code ${ct.code}): ${ct.maxPlayers - 1} spots open. Join it in Fast Travel > Co-Op.`, 'sys');
}
handlers.socialDev = (s, m) => {
  if (!process.env.SOCIAL_TEST || !m) return;
  if (m.payout) { W.totwPaid = null; totwPayout(); }
  if (typeof m.playtime === 'number') s.p.playtime = m.playtime;   /* FUN-F: tests skip the 15 min like rule */
  if (typeof m.addMs === 'number') { socialTimeOffset += m.addMs; totwCache = null; }
  send(s, meState(s)); send(s, totwState(socialNow()));
};

// ===================== Tower Star Rating (B30) & Sky Delivery Drones (B25) =====================
function towerStarSummary(p) {
  if (!p) return { s: 1, score: 0, next: 20, parts: [0, 0, 0, 0, 0] };
  const flPts = Math.min(25, Math.floor((p.floors || 1) * 1.25));
  const medPts = Math.min(25, (p.medalN || 0) * 2);
  const ascPts = Math.min(20, (p.asc || 0) * 10);
  let mods = 0; for (const m of p.machines || []) if (m.k === 'dropper' && m.mod) mods++;
  const tcosN = Object.values((p.tcos && p.tcos.eq) || {}).filter(Boolean).length;
  const stylePts = Math.min(15, tcosN * 3 + Math.min(9, mods));
  const likePts = Math.min(15, (p.likes || 0) * 3);
  const score = Math.min(100, flPts + medPts + ascPts + stylePts + likePts);
  const s = score >= 85 ? 5 : score >= 65 ? 4 : score >= 40 ? 3 : score >= 20 ? 2 : 1;
  const next = s === 1 ? 20 : s === 2 ? 40 : s === 3 ? 65 : s === 4 ? 85 : 100;
  return { s, score, next, parts: [flPts, medPts, ascPts, stylePts, likePts] };
}
const DRONE_CD_MS = process.env.DRONE_TEST ? 1000 : 45000;
handlers.droneClaim = (s, m) => {
  const p = s.p, now = Date.now();
  if (!p || !p.home) return;
  if (s.inMine || s.inBsm || s.inPkr) return;
  if (now - (s.droneAt || 0) < DRONE_CD_MS / (1 + linkRd(p).droneSpawnBonus)) return;   /* 🔬 R&D Drone Radar */
  s.droneAt = now;
  const roll = Math.random();
  let kind = 'cash', label = '';
  if (roll < 0.70) {
    const amt = rewardCash(p, 180, 22);
    gain(p, amt, s, 'drone');
    label = `💵 +$${G.fmt(amt)}`;
  } else if (roll < 0.90) {
    kind = 'shards';
    const M = p.mine || (p.mine = { rank: 0, prestige: 0, shards: 0 });
    const sh = Math.max(12, Math.round(mineNext(p) * 0.03));
    M.shards = (M.shards || 0) + sh;
    label = `💠 +${G.fmt(sh)} Shards`;
  } else {
    kind = 'key';
    giveKey(p, 'common', 1);
    const amt = rewardCash(p, 120, 10);
    gain(p, amt, s, 'drone');
    label = `📦 +1 Common Key & $${G.fmt(amt)}`;
  }
  gainXP(p, 25, s);
  send(s, meState(s));
  send(s, { t: 'droneGot', id: (m && m.id) || 0, kind, label });
  sfxTo(s, kind === 'key' ? 'lucky' : 'coin');
  toast(s, `🛸 Sky Drone intercepted! ${label}`, 'good');
};

// ===================== Everything connects (FUN-B) =====================
const EMPIRE_RULES = require('./shared/empire.js');   /* R&D node list + sample budget for the Links panel */
// Every mode feeds the account hub: 🏆 Mastery XP (+3% tower income per level, chests) and 🧪 R&D Samples (p.empire.bonusSamples,
// spent in the R&D Lab, public/links.js). Two sources: bump() stat keys (LINK_BUMP, called from every mode) and a 2 s watcher
// for things with no bump (pad floors/prestige, Purr ascensions, expeditions, spins). Online only; batched (one mastery send / 2 s).
// The pad tower also gets the side-mode bonuses (G.padSideMult, capped) and the R&D global value node (linkTowerMult).
const LINK_BUMP = {   // bump key -> [mode, mastery XP, samples]
  blocksMined: ['mine', 1, 0], backpackSales: ['mine', 30, 0], rankUps: ['mine', 60, 4], mineContracts: ['mine', 40, 3], corePrestiges: ['mine', 250, 15],
  bsmKills: ['bsm', 6, 0], bsmFloors: ['bsm', 20, 1], bsmWardens: ['bsm', 150, 5],
  pkrLevels: ['pkr', 60, 3], pkrTrials: ['pkr', 40, 1], pkrEndless: ['pkr', 30, 1],
  raidSteals: ['raid', 60, 2], raidKOs: ['raid', 25, 1], soloRaids: ['raid', 30, 1], doorsBroken: ['raid', 20, 0],
  bossKOs: ['world', 50, 2], dailyDone: ['world', 80, 3], vipsMet: ['world', 50, 1], supplyDrops: ['world', 20, 0],
};
const LINK_WATCH = { fl: ['tower', 120, 5], pp: ['tower', 350, 30], pa: ['purr', 150, 10], ex: ['exp', 100, 5], sp: ['world', 25, 0] };
const LINK_MODES = [   // the Links panel rows: what you do there -> what it gives everywhere else
  { id: 'tower', icon: '🏭', name: 'Pad Tower', earn: 'pad buys, new floors, prestige' },
  { id: 'mine', icon: '⛏️', name: 'The Mine', earn: 'dig, sell full packs, reach new depths, contracts, Core Prestige', side: 'mine' },
  { id: 'bsm', icon: '🔫', name: 'The Basement', earn: 'kills, cleared floors, wardens', side: 'bsm' },
  { id: 'pkr', icon: '🏃', name: 'Parkour', earn: 'first clears, trials, Endless Spire', side: 'pkr' },
  { id: 'purr', icon: '🐱', name: 'Purr Tycoon', earn: 'Nine-Lives ascensions, prestige levels', side: 'purr' },
  { id: 'raid', icon: '⚔️', name: 'Raids', earn: 'steal crates, knock raiders out, break doors' },
  { id: 'exp', icon: '🧭', name: 'Expeditions', earn: 'claim a robot expedition' },
  { id: 'world', icon: '🌍', name: 'World', earn: 'Titan KOs, daily quests, VIPs, supply drops, spins' },
];
var linkPend = null;   /* var: bump() may run before this section is reached */
const linkRd = (p) => empire.rdEffects(p);
function linkTowerMult(p) { const rd = linkRd(p); return G.padSideMult(p, rd.purrSynergyMult) * rd.globalValueMult * rd.padIncomeMult; }
// 📊 "Why am I earning this?" on a pad tower: every multiplier outside the floors themselves [label, x]
function padIncomeRows(p) {
  const rd = linkRd(p), tid = p.padProto.theme, R = [
    ['🏙️ Pad Prestige', PADS_R.prestigeMult(p.padProto.prestige || 0)], ['🤖 Robot team', robots.multFor(p, tid)], ['🎮 Side modes (Mine, Basement, Parkour, Purr)', G.padSideMult(p, rd.purrSynergyMult)],
    ['⭐ Prestige perks', G.padPerkMult(p)], ['🏛️ Great Works', padWorks()], ['🔬 R&D Lab', rd.globalValueMult * rd.padIncomeMult], ['🏆 Account Mastery', mastery.multFor(p)],
    ['🔷 Skyline Relics', skyline.incomeMult(p)], ['✨ Floor polish', empire.polishMult(p)], ['📈 Market trend', liveOps.activeMult(p, tid)], ['🛡️ Guild', guildWars.memberPerks(p).incomeMult],
    ['🚀 Boosts, tips and events', padBoostMult(p) * worldEvents.activeMods().incomeMult], ['🔥 Combo and Fever', fever.multFor(p)]];
  return R.filter((r) => r[1] > 1.0001 || r[1] < 0.9999).map((r) => [r[0], +r[1].toPrecision(4)]);
}
function linkOf(p) {
  const L = p.links || (p.links = { src: {} }); L.src ||= {};
  return L;
}
function linkGive(p, mode, xp, smp, n) {
  if (!(n > 0)) return;
  const x = xp * n, sm = smp * n, L = linkOf(p), r = L.src[mode] || (L.src[mode] = { x: 0, s: 0 });
  r.x += x; r.s += sm;
  if (sm > 0) { p.empire ||= {}; p.empire.bonusSamples = (p.empire.bonusSamples || 0) + sm; }
  if (x > 0) { const q = linkPend.get(p.id) || {}; q[mode] = (q[mode] || 0) + x; linkPend.set(p.id, q); }
}
function linkOnBump(p, k, n) {
  const d = linkPend && LINK_BUMP[k];
  if (d && sessions.has(p.id)) linkGive(p, d[0], d[1], d[2], n);
}
function linkWatchVals(p) {
  const pr = p.padProto || {};
  return { fl: pr.unlockedFloors || 0, pp: pr.prestige || 0, pa: (p.purr && p.purr.asc) || 0, ex: (p.empire && p.empire.expCompleted) || 0, sp: (p.lucky && p.lucky.totalSpins) || 0 };
}
function linkWatch(s) {
  const p = s.p, L = linkOf(p), v = linkWatchVals(p);
  // ⭐ Pad towers can't Ascend: Floor 50, 100, 150... pay the same Prestige Stars once each (Ascensions already done count)
  if (padPlayer(p) && v.fl >= G.maxFloorsFor(p.padStarHi ??= p.asc || 0) && p.padStarHi < G.TOWER.MAX_ASC) {
    const st0 = G.ascendBonus(p.padStarHi, 0, 0).total, st = st0 + (G.shopLv(p, 'midas_ledger') ? Math.max(1, Math.round(st0 * 0.15)) : 0), at = G.maxFloorsFor(p.padStarHi); p.padStarHi++; p.stars = (p.stars || 0) + st; bump(p, 'starsEarned', st);
    toast(s, `⭐ Floor ${at} reached: +${st} Prestige Stars! Spend them on Perks (K).`, 'good'); sfxTo(s, 'achievement');
  }
  if (!L.w) { L.w = v; return; }   /* first sight: baseline only, no back pay */
  for (const k in LINK_WATCH) {
    const d = v[k] - Math.max(L.w[k] || 0, k === 'fl' ? (L.flHi || 0) : k === 'pp' ? (L.ppHi || 0) : 0);   /* FUN-F: high-water marks, so a pad reset can't re-farm */
    if (k === 'fl' && v.pp !== L.w.pp) continue;   /* a prestige resets floors: re-baseline below */
    if (k === 'fl' && d > 0 && d <= 3) { floorsBuiltWorld(d); p.stats.c ||= {}; p.stats.c.floorsBuilt = (p.stats.c.floorsBuilt || 0) + d; weekly.add(p, 2, d, Date.now()); }   /* 🏛️ pad floors build the Great Works too */
    if (d > 0 && d < 1000) linkGive(p, LINK_WATCH[k][0], LINK_WATCH[k][1], LINK_WATCH[k][2], d);
  }
  if (v.pp > (L.w.pp || 0) && p.padProto) {   /* 🔬 R&D Prestige Headstart: seed cash x mult */
    const m = linkRd(p).prestigeStartCashMult;
    if (m > 1) { p.padProto.cash = (p.padProto.cash || 0) + 100 * (m - 1); toast(s, `🔬 Prestige Headstart: +$${G.fmt(100 * (m - 1))} seed cash`, 'good'); }
  }
  if (v.pp > (L.ppHi || 0)) L.flHi = 0;   /* FUN-F: a new best prestige starts a new floor climb */
  L.flHi = Math.max(L.flHi || 0, v.fl); L.ppHi = Math.max(L.ppHi || 0, v.pp);
  L.w = v;
}
function linkFlush() {
  for (const s of sessions.values()) if (s.p) linkWatch(s);
  const pend = linkPend; linkPend = new Map();
  for (const [id, q] of pend) {
    const s = sessions.get(id); if (!s) continue;
    for (const mode in q) mastery.grantXp(s, mode, q[mode]);
  }
}
linkPend = new Map();
setInterval(linkFlush, 2000).unref();
function linkState(s) {
  const p = s.p, L = linkOf(p), rd = linkRd(p), smp = EMPIRE_RULES.codexSampleBudget(p), m = mastery.ensure(p);
  const sideOf = { mine: G.masteryMult(p.mine) - 1, bsm: G.bsmTowerMult(p) - 1, pkr: G.pkrTowerMult(p) - 1, purr: (G.purrTowerMult(p) - 1) * rd.purrSynergyMult };
  const rows = LINK_MODES.map((d) => ({ ...d, side: d.side ? sideOf[d.side] : null, x: Math.round((L.src[d.id] || {}).x || 0), s: Math.round((L.src[d.id] || {}).s || 0) }));
  return { t: 'linkState', rows, cap: G.LINK_SIDE_CAP, padSide: G.padSideMult(p, rd.purrSynergyMult) - 1, global: rd.globalValueMult - 1,
    mLv: m.lv, mMult: mastery.multFor(p), samples: smp, rd: { ...p.empire.rd }, nodes: EMPIRE_RULES.RD_NODES,
    perXp: Object.fromEntries(Object.entries(LINK_BUMP).map(([k, d]) => [k, d.slice(1)])), watch: LINK_WATCH };
}
handlers.linkState = (s) => send(s, linkState(s));
handlers.linkRdBuy = (s, m) => { handlers.rdBuy(s, m); send(s, linkState(s)); };

// 🏭 The old conveyor lines are hidden in pad towers and earn nothing there, so nothing may spend the shared wallet on them.
for (const k of ['buyLine', 'buyAllLines', 'buyAddon', 'upgrade', 'upgradeMany', 'buildFloor', 'ascend']) {
  const old = handlers[k]; if (!old) throw new Error('no handler ' + k);
  handlers[k] = (s, m) => (padPlayer(s.p) ? err(s, 'Your tower runs on pads now. Walk over the pads on your floor to build.') : old(s, m));
}

// ⛏️ The new Mine uses the same doors (enterMine / leaveMine, s.inMine); the old mine's own actions are closed while it is on.
if (mineV2.enabled) {
  handlers.enterMine = mineHandlers.enterMine = (s) => {
    if (s.inMine) return; s.inMine = true; s.view = null; leaveWorldGrid(s); s.chunk = null;
    mineV2.handlers.mineV2Enter(s); if (s.p.mine.rushTok > 0) { s.p.mine.rushTok--; setTimeout(() => s.inMine && s.mineV2 && s.mineV2.active && mineV2.startSurge(s), 3000); } send(s, meState(s));
  };
  const leaveOld = mineHandlers.leaveMine;
  handlers.leaveMine = mineHandlers.leaveMine = (s) => { if (s.mineV2) s.mineV2.active = false; leaveOld(s); };
  for (const k of ['mine', 'nuke', 'mineSell', 'rankupMax', 'rankup', 'prestige', 'buyPrisonPerk', 'enchant', 'buyPick', 'mineExpand', 'backpack', 'deepworks', 'tokenEnchant', 'charmBuy', 'tomeBuy', 'runeApply', 'runeScrap']) { if (!handlers[k]) throw new Error('no handler ' + k); handlers[k] = mineHandlers[k] = (s) => err(s, 'The Mine was rebuilt: gear is bought at the outpost (key 2).'); }
}
handlers.mineV2Enter = (s) => handlers.enterMine(s); handlers.mineV2Leave = (s) => handlers.leaveMine(s);   /* one way in, one way out */

// ===================== Discovery (FUN-A) =====================
// "Things to do" (rules: shared/discover.js): the first time a player tries each side mode they get a crate key + cash
// (+ a bonus for all). discTick runs every second from the 1 Hz loop. p.disc = { [id]: 1 } (created here; old saves: veterans
// with 2 h+ playtime get what they already did marked silently, so they are not flooded with rewards).
const DISC = require('./shared/discover.js'), PADS_R = require('./shared/pads.js');
const OLD_DAILIES = new Set(['upgrades', 'lines', 'floor', 'vault', 'overdrive']);   // need the old conveyor tower
function padBonus(p, secs, min) {   // cash for pad players: max(min, secs of the pad tower's base income); returns the amount
  const pr = p.padProto; if (!pads.enabled || !pr || typeof pr.cash !== 'number') return 0;
  const v = Math.round(Math.max(min || 0, (PADS_R.totalIncome(pr) || 0) * secs)); if (!(v > 0)) return 0; pr.cash += v; return v;
}
function discTick(s) {
  const p = s.p; if (!p) return;
  if (!p.disc || typeof p.disc !== 'object') { p.disc = {}; if ((p.playtime || 0) > 7200) { for (const d of DISC.LIST) if (d.check(p)) p.disc[d.id] = 1; if (DISC.count(p.disc) >= DISC.LIST.length) p.disc.all = 1; return; } }
  let got = false;
  for (const d of DISC.LIST) {
    if (p.disc[d.id]) continue;
    let ok = false; try { ok = d.check(p); } catch { ok = false; }
    if (!ok) continue;
    p.disc[d.id] = 1; got = true; giveKey(p, d.key); const tc = padBonus(p, 120, 200); gainXP(p, 100 + (p.level || 1) * 10, s);
    toast(s, `🧭 First try: ${d.name}! +1 ${G.CRATES[d.key] ? G.CRATES[d.key].name : d.key} key${tc ? ` and +$${G.fmt(tc)} cash` : ''} (${DISC.count(p.disc)}/${DISC.LIST.length} Things to do, J)`, 'good');
    sfxTo(s, 'achievement'); safety.event('disc', { id: p.id, stop: d.id, play: p.playtime || 0 });
  }
  if (got && !p.disc.all && DISC.count(p.disc) >= DISC.LIST.length) {
    p.disc.all = 1; for (const [k, n] of DISC.DONE_KEYS) giveKey(p, k, n); const tc = padBonus(p, 600, 1000);
    toast(s, `🧭 You tried everything! +${DISC.DONE_KEYS.map(([k, n]) => n + ' ' + (G.CRATES[k] ? G.CRATES[k].name : k)).join(' + ')} keys${tc ? ` and +$${G.fmt(tc)} cash` : ''}`, 'good');
  }
  if (got) send(s, meState(s));
}

// ===================== WebSocket =====================
const ANYWHERE = { buyBsmPerk: 1, buyPrisonPerk: 1 };
const wss = new WebSocketServer({ server, maxPayload: 4096, perMessageDeflate: process.env.COMPRESS !== '1' ? false : {   /* off by default: ~3x less data but ~2x the CPU, and CPU is what the VM runs out of first (TASKS P16) */
  threshold: 512, serverNoContextTakeover: true, clientNoContextTakeover: true, serverMaxWindowBits: 11, zlibDeflateOptions: { level: 3, memLevel: 7 }, concurrencyLimit: 4 } });
wss.on('connection', (ws, req) => {
  let n = 0, windowStart = Date.now();
  Object.assign(ws, safety.clientIp(req));   /* 🛡️ ws.ip, ws.local (TASKS P4) */
  if (safety.ipBanned(W, ws)) { ws.send(JSON.stringify({ t: 'authErr', text: '⛔ This network is banned for a while.' })); return ws.close(4003, 'This network is banned for a while.'); }
  if (!safety.connOpen(ws)) return ws.close(4003, 'Too many connections from your network.');
  ws.on('message', (raw) => {
    const now = Date.now();
    if (now - windowStart > 1000) { windowStart = now; n = 0; }
    if (++n > 90) { if (n > safety.LIMITS.floodPerSec && !ws.local) ws.close(4003, 'Disconnected: too many messages.'); return; }
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'signup' || m.t === 'login' || m.t === 'resume' || m.t === 'recover' || m.t === 'guest') return onAuth(ws, m).catch((e) => console.error('auth error', e));
    const s = ws.session; if (!s || s.cleaned) return;
    if (m.t === 'logout') { const i = (s.p.tokens || []).indexOf(m.token); if (i >= 0) { s.p.tokens.splice(i, 1); tokens.delete(m.token); } return ws.close(); }
    if (s.p.mustRename && m.t !== 'submitRename' && m.t !== 'logout') return err(s, 'Please choose a new username first.');
    if (s.inBsm && (m.t === 'travel' || m.t === 'enterMine' || m.t === 'leaveMine')) { bsmHandlers.leaveBsm(s); if (m.t === 'leaveMine') return; }
    if (s.inPkr && (m.t === 'travel' || m.t === 'enterMine' || m.t === 'enterBsm')) pkr.leave(s);   /* 🏃 and the parkour trip */
    if (s.inPads && (m.t === 'travel' || m.t === 'enterMine' || m.t === 'enterBsm' || m.t === 'pkrEnter')) pads.leave(s);   /* 🏭 leave Pad prototype when traveling elsewhere */
    if (s.inBsm && mineHandlers[m.t] && !ANYWHERE[m.t]) return;   /* perk shops (Perks menu, K) work from every mode */
    const h = handlers[m.t];
    if (h && COUNT_ACT[m.t]) bump(s.p, COUNT_ACT[m.t]);
    if (h) { TEL.ctx = m.t; try { h(s, m); } catch (e) { console.error('handler error', m.t, e); } TEL.ctx = ''; }   /* 📊 labels cash in/out by message */
  });
  ws.on('close', () => { safety.connClose(ws); if (ws.session) cleanupSession(ws.session); });
  ws.on('error', () => {});
});
// ===================== Telemetry (T3 / R14) =====================
// One JSON line per hour, appended to telemetry.jsonl NEXT TO the save (data/ on the cloud; the save files are never touched):
// { t: UTC hour, players, online (peak), cash / vault / stars held by everyone, c: { counter: amount } }. Counters: every stat
// bump (shardsEarned, starsEarned, starsSpent, keys_rare, floorsBuilt…), 'cash+<src>' = cash created (tower, offline, catchup,
// quest, crate, daily, boss, meteor, freight, vip, raid, or the client message that paid it) and 'cash-<msg>' = cash spent
// (buildFloor, buyLine, upgradeMany…). Download: npm run deploy -- telemetry. Report: node scripts/telemetry.js [file] [hours].
const TEL_FILE = path.join(path.dirname(SAVE_FILE), 'telemetry.jsonl'), TEL_MS = +process.env.TEL_MS || 0;   /* TEL_MS: test-only flush interval */
const telHour = () => new Date().toISOString().slice(0, 13);
TEL.h = telHour();
function telFlush(sync) {
  TEL.peak = Math.max(TEL.peak, sessions.size); const keys = Object.keys(TEL.c).sort();
  if (keys.length) {
    let cash = 0, vault = 0, stars = 0; const ps = Object.values(db.players); for (const p of ps) { cash += p.cash || 0; vault += p.vault || 0; stars += p.stars || 0; }
    const c = {}; for (const k of keys) c[k] = +TEL.c[k].toPrecision(5);
    const line = JSON.stringify({ t: TEL.h, players: ps.length, online: TEL.peak, cash: +cash.toPrecision(5), vault: +vault.toPrecision(5), stars, c }) + '\n';
    if (sync) fs.appendFileSync(TEL_FILE, line); else fs.appendFile(TEL_FILE, line, (e) => e && console.error('telemetry', e.message));
  }
  TEL.c = {}; TEL.peak = sessions.size; TEL.h = telHour(); TEL.at = Date.now();
}
setInterval(() => { TEL.peak = Math.max(TEL.peak, sessions.size); if (TEL_MS ? Date.now() - TEL.at >= TEL_MS : telHour() !== TEL.h) telFlush(); }, TEL_MS ? Math.min(TEL_MS, 60000) : 60000).unref();
if (process.env.PERF_LOG) {
  const { monitorEventLoopDelay } = require('perf_hooks'); const h = monitorEventLoopDelay({ resolution: 10 }); h.enable();
  let lastCpu = process.cpuUsage();
  setInterval(() => {
    const c = process.cpuUsage(lastCpu); lastCpu = process.cpuUsage();
    console.log(`[perf] players ${sessions.size} · loop delay p50 ${(h.percentile(50) / 1e6).toFixed(1)}ms p99 ${(h.percentile(99) / 1e6).toFixed(1)}ms · cpu ${(((c.user + c.system) / 1e6 / 5) * 100).toFixed(0)}% · sims ${sims.size}`);
    h.reset();
  }, 5000);
}
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Set PORT to another value.` : e); process.exit(1); });
// ===================== Idle plots (TASKS P6, @claude-l) =====================
/* Accounts played for under 10 minutes that nobody logged into for 45 days give their plot back to the map, so it doesn't
   fill with empty starter towers. NOTHING is deleted: the account, machines and progress stay; p.parked remembers the old
   home and logging in puts the tower back there (or on the nearest free plot). Logged to the console and events.log. */
const IDLE_PLOT = { play: 600, days: 45 };
function parkIdleTowers() {
  const now = Date.now(), cut = now - IDLE_PLOT.days * 86400e3, freed = [];
  for (const p of Object.values(db.players)) {
    if (p.parked || !p.home || sessions.has(p.id) || (p.playtime || 0) >= IDLE_PLOT.play || !p.lastSeen || p.lastSeen > cut || safety.isMod(p)) continue;
    const keys = (p.claims || []).filter((k) => W.claims[k] === p.id); if (!keys.length) continue;
    p.parked = { at: now, home: [...p.home] };
    for (const k of keys) delete W.claims[k];
    p.claims = [];   /* empty, or the save loader would hand the plot back (save-store.js rebuilds claims from p.claims) */
    baseChanged(p, keys); freed.push(p.name);
  }
  if (freed.length) { console.log(`🏚️ Freed the plots of ${freed.length} idle account(s), data kept: ${freed.slice(0, 20).join(', ')}${freed.length > 20 ? '…' : ''}`); safety.event('parked', { n: freed.length }); }
}
function unparkTower(p) {
  if (!p.parked) return;
  const [cx, cy] = p.parked.home; delete p.parked;
  if (claimable(cx, cy)) { p.claims = [G.ck(cx, cy)]; W.claims[p.claims[0]] = p.id; }
  else { p.claims = []; relocateTower(p, nearestFreePlot(cx, cy)); }
  baseChanged(p, p.claims); console.log(`🏡 ${p.name} came back: their tower stands again`);
}
setTimeout(parkIdleTowers, process.env.IDLE_TEST ? 2e3 : 60e3).unref(); setInterval(parkIdleTowers, 6 * 3600e3).unref();
const GUEST_TTL = { bouncePlay: 600, bounceDays: 7, staleDays: 30 };
function pruneAbandonedGuests() {
  const now = Date.now(), bounceCut = now - GUEST_TTL.bounceDays * 86400e3, staleCut = now - GUEST_TTL.staleDays * 86400e3;
  const pruned = [];
  for (const p of Object.values(db.players)) {
    if (!p || !p.isGuest || sessions.has(p.id)) continue;
    const seen = p.lastSeen || p.guestCreated || p.created || 0;
    const isBounce = (p.playtime || 0) < GUEST_TTL.bouncePlay && seen < bounceCut;
    const isStale = seen < staleCut;
    if (!isBounce && !isStale) continue;
    const keys = (p.claims || []).filter((k) => W.claims[k] === p.id);
    for (const k of keys) delete W.claims[k];
    for (const tok of p.tokens || []) tokens.delete(tok);
    const lname = String(p.name || '').toLowerCase();
    if (db.accounts[lname] && db.accounts[lname].id === p.id) delete db.accounts[lname];
    bases.delete(p.id); sims.delete(p.id);
    delete db.players[p.id];
    for (const k of keys) pushChunk(k);
    pruned.push(p.name);
  }
  if (pruned.length) {
    console.log(`🧹 Pruned ${pruned.length} abandoned guest account(s): ${pruned.slice(0, 20).join(', ')}${pruned.length > 20 ? '…' : ''}`);
    safety.event('guests_pruned', { n: pruned.length });
  }
}
setTimeout(pruneAbandonedGuests, process.env.IDLE_TEST ? 2e3 : 90e3).unref(); setInterval(pruneAbandonedGuests, 6 * 3600e3).unref();

// ===================== World migrations (run once, flagged in the save) =====================
function migrateWorld() {
  // Economy v2: new market model (old stock numbers meant something else), Great Works
  W.works ??= {}; W.workBy ??= {};
  for (const id of G.WORK_IDS) { W.works[id] ??= { pts: 0 }; W.workBy[id] ??= {}; }
  // The Capital grew from 2x2 to 4x4 chunks: towers standing on the new plaza move to a free plot (machines and all)
  if (!W.capitalV2) {
    W.capitalV2 = true;
    for (const p of Object.values(db.players)) {
      const bad = p.claims.filter((k) => G.isHubChunk(...G.parseCk(k))); if (!bad.length) continue;
      const homeK = G.ck(p.home[0], p.home[1]);
      for (const k of bad) if (W.claims[k] === p.id) delete W.claims[k];
      p.claims = p.claims.filter((k) => !bad.includes(k));
      if (!bad.includes(homeK)) continue;
      const nh = findHomestead(), ddx = (nh[0] - p.home[0]) * G.CHUNK, ddy = (nh[1] - p.home[1]) * G.CHUNK, nk = G.ck(nh[0], nh[1]);
      for (const m of p.machines) { m.x += ddx; m.y += ddy; }
      p.home = nh; p.claims = [nk, ...p.claims.filter((k) => k !== nk)]; W.claims[nk] = p.id; bases.delete(p.id);
      p.movedNotice = true;
      console.log(`Capital expansion: moved ${p.name}'s tower to chunk ${nh}`);
    }
  }
  /* 🛣️ Streets: towers standing on a new street chunk move to the closest free plot (machines and all). */
  if (!W.roadsV1) {
    W.roadsV1 = true;
    for (const p of Object.values(db.players)) {
      if (!p.home) continue;
      const extra = p.claims.filter((k) => k !== G.ck(p.home[0], p.home[1]) && G.isRoadChunk(...G.parseCk(k)));
      for (const k of extra) if (W.claims[k] === p.id) delete W.claims[k];
      p.claims = p.claims.filter((k) => !extra.includes(k));
    }
    for (const p of Object.values(db.players)) {
      if (!p.home || !G.isRoadChunk(p.home[0], p.home[1])) continue;
      const from = p.home.slice(), nh = nearestFreePlot(from[0], from[1]); relocateTower(p, nh); p.roadMoved = true;
      console.log(`Streets: moved ${p.name}'s tower from chunk ${from} to ${nh}`);
    }
  }
}
migrateWorld();
server.listen(PORT, () => console.log(`Crazy Tycoon World v3 running at http://localhost:${PORT}`));
