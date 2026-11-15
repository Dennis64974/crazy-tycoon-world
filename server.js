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
const makeRanch = require('./ranch-server.js');
const makePrison = require('./prison-server.js');   // ⛓️ Prison 3.0: Momentum, Mana + Nuke, Tokens, Runes, polls   // 🐾 Critter Ranch (all of it lives in ranch-server.js)

const PORT = Number(process.env.PORT) || 3001;
const DATA_DIR = path.join(__dirname, 'data');
const SAVE_FILE = process.env.SAVE_FILE ? path.resolve(process.env.SAVE_FILE) : path.join(DATA_DIR, 'world3.json');

// ===================== Persistence =====================
const db = { accounts: {}, players: {}, world: { districts: 1, claims: {}, market: {}, project: { level: 0, progress: {} }, contributors: {}, guilds: {} } };
try {
  if (fs.existsSync(SAVE_FILE)) {
    const loaded = JSON.parse(fs.readFileSync(SAVE_FILE, 'utf8'));
    Object.assign(db.accounts, loaded.accounts || {});
    Object.assign(db.players, loaded.players || {});
    Object.assign(db.world, loaded.world || {});
  }
} catch (e) { console.error('Failed to load save:', e); }
const W = db.world, market = W.market;
W.works ??= {}; W.workBy ??= {}; for (const id of G.WORK_IDS) { W.works[id] ??= { pts: 0 }; W.workBy[id] ??= {}; }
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

function save() {
  try {
    for (const s of sessions.values()) { s.p.lastSeen = Date.now(); storeMine(s.p); }
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = SAVE_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, SAVE_FILE);
  } catch (e) { console.error('Save failed:', e); }
}
setInterval(save, 30000);
// Graceful shutdown: players get a "restarting" notice, the world saves, and their browsers reconnect to the new
// server by themselves. Triggered by Ctrl+C / SIGTERM (systemd on the cloud server) or, on Windows where child
// processes get no real SIGTERM, by the online launcher over IPC ({ cmd: 'shutdown' }).
let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return; shuttingDown = true;
  try { broadcast({ t: 'restarting' }); } catch {}
  save();
  setTimeout(() => { for (const s of sessions.values()) { try { s.ws.close(4001, 'restart'); } catch {} } process.exit(0); }, 150);
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, shutdown);
process.on('message', (m) => { if (m && m.cmd === 'shutdown') shutdown(); });

// ===================== Static files =====================
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8' };
const ROUTES = [['/shared/', path.join(__dirname, 'shared')], ['/vendor/three/', path.join(__dirname, 'node_modules', 'three')], ['/', path.join(__dirname, 'public')]];
const server = http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400); return res.end(); }
  if (url === '/') url = '/index.html';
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
    // textures never change in place (new texture = new file name), so browsers may keep them for a week
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': url.startsWith('/tex/') || url.startsWith('/models/') ? 'public, max-age=604800' : 'no-cache' });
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
let meteors = [], meteorUid = 1, meteorTimer = 0, itemUid = 1;
let event = null, nextEventAt = Date.now() + 5 * 60000, lastEventType = null;
const EVENTS = {
  boom:      { name: 'Gold Rush',     icon: '💰', desc: 'All ore is worth +50%!' },
  meteor:    { name: 'Meteor Shower', icon: '☄️', desc: 'Star Ore is crashing into the Capital. Run over it for cash!' },
  overclock: { name: 'Overclock',     icon: '⚡', desc: 'Every machine in the world runs 50% faster!' },
  goldvein:  { name: 'Gold Vein',     icon: '⛏️', desc: 'Prison mines pay double for every block!' },
  xpstorm:   { name: 'Knowledge Storm', icon: '📚', desc: 'Everyone earns double XP!' },
  lucky:     { name: 'Lucky Strikes', icon: '🍀', desc: 'Every block you mine has a 4% chance to burst like a Lucky Block!' },
  keyfall:   { name: 'Key Fall',      icon: '🗝️', desc: 'Crate keys are raining on the Capital. Run over them!' },
  golden:    { name: 'Golden Hour',   icon: '✨', desc: 'Gilded ore is three times as common in every tower!' },
  shards:    { name: 'Shard Storm',   icon: '💠', desc: 'Prison mines pay +50% Shards!' },
  scrapstorm: { name: 'Scrap Surge',  icon: '🔩', desc: 'Basement enemies drop double Scrap!' },
  rally:     { name: "Builders' Rally", icon: '🏛️', desc: 'Every Great Works point counts double, from every mode!' },
  frenzy:    { name: 'Combo Frenzy',  icon: '🔥', desc: 'Mining combos build twice as fast and every Ore Rush lasts longer!' },
};
// events come every 8-14 minutes, last 90 s, and the same kind never runs twice in a row
const EVENT_GAP = [6 * 60000, 11 * 60000], EVENT_LEN = 90000;   /* more events, more often (feedback) */
// ---- player statistics: one counter object (p.stats.c), shown in Profile -> Stats ----
const bump = (p, k, n = 1) => { if (!p || !(n > 0)) return; const c = p.stats.c || (p.stats.c = {}); c[k] = (c[k] || 0) + n; };
const bumpMax = (p, k, v) => { if (!p) return; const c = p.stats.c || (p.stats.c = {}); if (!(c[k] >= v)) c[k] = v; };
// messages that are a stat just by being sent
const COUNT_ACT = { jump: 'jumps', rag: 'ragdolls', chat: 'chatMessages', travel: 'travels', elevator: 'elevatorRides', equip: 'outfitChanges', setLook: 'lookChanges', hit: 'bossSwings', dodge: 'dodgeRolls', feedback: 'feedbackSent', enterMine: 'mineTrips', guildJoin: 'guildsJoined' };
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const today = () => new Date().toISOString().slice(0, 10);
const send = (s, msg) => { if (s.ws.readyState === 1) s.ws.send(JSON.stringify(msg)); };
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
const districtOpen = (dx, dy) => { for (let i = 0; i < W.districts; i++) { const [x, y] = G.spiral(i); if (x === dx && y === dy) return true; } return false; };
const districtIndex = (dx, dy) => { for (let i = 0; i < 4096; i++) { const [x, y] = G.spiral(i); if (x === dx && y === dy) return i; } return -1; };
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
    id, name, color: randColor(), cash: 500, lifetime: 0, home, claims: [G.ck(home[0], home[1])], machines: [],
    quest: 0, playtime: 0, stars: 0, starFloor: 0, shop: {}, pledge: null,
    stats: { produced: {}, sold: 0, delivered: 0, project: 0 }, rates: { exp: {}, imp: {} }, rateSince: 0,
    mine: { rank: 0, prestige: 0, shards: 0, ench: {}, bp: {}, bpLvl: 0, mined: 0, blocks: Buffer.from(newMineBlocks(0)).toString('base64') },
    lastSeen: Date.now(), lastDaily: '', streak: 0, created: Date.now(), tokens: [], plotPicked: false, linesV1: true, linesV2: true, cleanV1: true, econV3: true,
  };
  W.claims[p.claims[0]] = id;
  db.players[id] = p;
  ensurePlayer(p);
  p.keys.common = 1;
  if (process.env.DEV_CASH) p.cash += Number(process.env.DEV_CASH) || 0; // local testing only
  maybeExpandFrontier();
  return p;
}
// Fill in fields added in later updates (keeps old saves working)
function ensurePlayer(p) {
  if (!p.beltsAuto && p.machines) { p.beltsAuto = true; syncBelts(p); }   // conveyors now follow their dropper
  if (!p.localFloors) {   // floors used to be counted across ascensions; now each ascension starts again at floor 1
    p.localFloors = true; const b = (p.asc || 0) * G.TOWER.SET;
    if (b > 0 && (p.floors || 1) > b) { p.floors -= b; p.machines = (p.machines || []).filter((m) => (m.f || 0) >= b).map((m) => ({ ...m, f: (m.f || 0) - b })); }
    else if (b > 0) { p.floors = 1; p.machines = []; }
    if (b > 0 && p.home && !(p.machines || []).some((m) => m.k === 'dropper')) starterLayout(p);   // a fresh starter line on the new floor 1
  }
  delete p.bp; delete p.bpSeen; delete p.bpRerolls;   // Blueprints were removed (replaced by Floor Medals)
  p.medals ??= {};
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
  ranch.ensure(p); prison.ensure(p);
  p.bsm ??= {}; { const b = p.bsm;
    if (b.scrap !== undefined && !b.v2) {
      let back = 0; for (let i = 0; i < (b.rank || 0); i++) back += Math.round(250 * Math.pow(1.55, i));
      for (let i = 0; i < ((b.perks && b.perks.deadeye) || 0); i++) back += Math.round(200 * Math.pow(1.42, i));
      b.scrap += back; if (b.perks) delete b.perks.deadeye; b.rank = 0;
      if (b.guns) for (const k of Object.keys(b.guns)) if (typeof b.guns[k] === 'number') b.guns[k] = { d: b.guns[k], r: 0, c: 0 };
    }
    b.v2 = true; b.cur ??= 1; b.scrap ??= 0; b.rank ??= 0; b.xp ??= 0; b.best ??= 0; b.guns ??= { pistol: { d: 0, r: 0, c: 0 } }; b.gun ??= 'pistol'; b.perks ??= {}; b.kills ??= {}; b.bt ??= {}; b.bty ??= null; b.earned ??= 0; }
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
    p.cash += refund; p.machines = []; starterLayout(p); p.rates = { exp: {}, imp: {} }; p.linesV1 = true; p.linesV2 = true;
    p.linesRefund = Math.round(refund);
  }
  // Economy v3: no market/warehouse/raids. Stock is paid out at full value, droppers drop their floor's ore, ⭐ Stars
  // are credited for floors already climbed and ascensions already made.
  p.stars ??= 0; p.starFloor ??= 0; p.shop ??= {}; p.pledge ??= null;
  if (!p.medalsV2) { p.medalsV2 = true; const o = p.medals || {}, n = {}; for (const [k, v] of Object.entries(o)) { const a = Math.floor(k / 50); n[G.absF(a, k - a * 50)] = v; } p.medals = n; }
  if (!p.archV1) { p.archV1 = true; const l = (p.shop && p.shop.build) || 0; if (l) { for (let i = 0; i < l; i++) p.stars = (p.stars || 0) + 1 + Math.floor(i / 2); delete p.shop.build; p.archRefund = l; } }   /* Architect removed (user) */
  if (!p.perksV2) {   /* Perks 2.0: refund every ⭐ / 🔶 spent on perks that were removed, once */
    p.perksV2 = true;
    for (const [id, cost] of Object.entries(G.OLD_TOWER_PERKS)) { const l = p.shop[id] || 0; for (let i = 0; i < l; i++) p.stars += cost(i); delete p.shop[id]; }
    if (p.mine && p.mine.pshop && p.mine.pshop.botboost) { for (let i = 0; i < p.mine.pshop.botboost; i++) p.mine.ptok = (p.mine.ptok || 0) + 1 + i; delete p.mine.pshop.botboost; }
    if (p.bsm) { let n = 0; for (let d = 1; d <= (p.bsm.best || 0); d++) if (G.bsmBossFloor(d)) n++; p.bsm.cores = (p.bsm.cores || 0) + n; p.bsm.coreAt = p.bsm.best || 0; }
  }
  if (p.bsm) { p.bsm.cshop ??= {}; p.bsm.cores ??= 0; p.bsm.coreAt ??= 0; }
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
      const o = oldSlots[i], n = G.LINE_SLOTS[i]; m.x = F.x0 + n.x0 + (lx - o.x0); m.y = F.y0 + n.row;
    }
  }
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
function unlockCosmetic(p, ref, s) {
  const [slot, id] = ref.split(':'), cid = slot + '_' + id, def = G.COS[cid]; if (!def || p.cos.own.includes(cid)) return false;
  p.cos.own.push(cid); toast(s, `🎁 Unlocked ${G.SLOT_INFO[def.slot][0]} ${def.name}! Wear it from the Style menu (G).`, 'good');
  return true;
}
// a player's look as other players need it (sent on request, versioned by p.cos.v)
function lookOf(p) { const c = p.cos || {}; return { sk: c.sk | 0, hs: c.hs | 0, hc: c.hc | 0, col: p.color, eq: c.eq || {} }; }
const towerLookOf = (p) => (p.tcos && p.tcos.eq) || {};
// a random cosmetic from a crate, by rarity; rarer crates roll rarer pools. Duplicates are skipped (null if you own the whole tier)
const CRATE_ODDS_NEW = { titan: { common: 0, rare: 55, epic: 33, legendary: 10, mythic: 2 }, builder: { common: 40, rare: 42, epic: 14, legendary: 3.6, mythic: 0.4 },
  daily: { common: 55, rare: 33, epic: 10, legendary: 1.8, mythic: 0.2 }, mythic: { common: 0, rare: 0, epic: 40, legendary: 45, mythic: 15 } };
const CRATE_ODDS = { common: { common: 80, rare: 17, epic: 2.7, legendary: 0.28, mythic: 0.02 }, rare: { common: 0, rare: 62, epic: 30, legendary: 7.5, mythic: 0.5 }, legendary: { common: 0, rare: 0, epic: 45, legendary: 50, mythic: 5 } };
function rollCosmetic(p, kind) {
  const odds = CRATE_ODDS[kind] || CRATE_ODDS_NEW[kind] || CRATE_ODDS.common; let r = Math.random() * 100, rarity = 'common';
  for (const k of G.RARITY_ORDER) { r -= odds[k] || 0; if (r < 0) { rarity = k; break; } }
  for (let i = G.RARITY_ORDER.indexOf(rarity); i >= 0; i--) {   // fall back to a lower tier when you own everything at this one
    const pool = G.CRATE_POOL.filter((c) => c.rarity === G.RARITY_ORDER[i] && !p.cos.own.includes(c.id) && !(p.tcos.own || []).includes(c.id) && (c.slot !== 'hand' || i >= 1) && (!c.exclusive || i >= 4));
    // 🧤 hands are very rare (a twentieth of the weight), tower exclusives rare-ish too
    const wt = (c) => (c.slot === 'hand' ? 0.05 : c.exclusive ? 0.5 : 1), tot = pool.reduce((t, c) => t + wt(c), 0); let x = Math.random() * tot;
    for (const c of pool) { x -= wt(c); if (x < 0) return c; }
    if (pool.length) return pool[pool.length - 1];
  }
  return null;
}
function gainXP(p, amt, s) {
  if (!(amt > 0)) return;
  p.xp += amt * bm(p, 'xp') * (1 + 0.1 * G.shopLv(p, 'study')) * (event && event.type === 'xpstorm' ? 2 : 1);
  while (p.xp >= G.xpForLevel(p.level)) {
    p.xp -= G.xpForLevel(p.level); p.level++;
    const r = G.levelReward(p.level); r.cash = rewardCash(p, r.cash, 60); p.cash += r.cash; if (r.key) giveKey(p, r.key);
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
    owner: { id: p.id, name: p.name, color: p.color, online: sessions.has(p.id), asc: p.asc || 0, med: home ? medalStr(p) : '', tc: home ? towerLookOf(p) : {} },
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
    for (const { q, c } of todo) { if (p.cash < c) break; p.cash -= c; spent += c; q.lv = G.levelOf(q) + 1; levels++; touched.add(q); any = true; }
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
    else { best.q.lv = G.levelOf(best.q) + 1; levels++; }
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
const ranch = makeRanch({ G, send, toast, err, meState, sfxTo, bump, sessions, sims, pledgePoints: (...a) => pledgePoints(...a), world: W, goHome: (s) => { const { x, y } = homeSpawn(s.p); tpTo(s, x, y, 0); }, sysChat: (t) => sysChat(t), tp: (s, x, y) => tpTo(s, x, y, 0) });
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
      const T = G.TOWER.tiers[Math.min(G.levelOf(L.d), G.TOWER.tiers.length - 1)], bt = G.BELT_TIERS[Math.min(L.belt === 99 ? 0 : L.belt, G.BELT_TIERS.length - 1)];
      let upg = 1; for (let i = 0; i < L.ups.length && i < G.UPGRADER_MAX_PASSES; i++) upg *= G.upgraderMult(G.levelOf(L.ups[i]));
      const t = G.oreOfFloor(G.absF(p.asc, L.f)), rb = ranch.lineBoost(p, L.f, L.slot);   /* 🐾 a critter working on this line */
      return { t, f: L.f, slot: L.slot, af: G.absF(p.asc, L.f), rate: T.rate * rb.rate, gild: T.gild + rb.gild, cap: bt.speed * 3, mult: G.lineValueMult(L.slot, L.f) * upg * rb.mult, exp: G.exportBonus(G.levelOf(L.e)), ups: L.ups.length, wp: G.workPoints(t), base: G.ITEMS[t].price };
    });
  }
  step(dt) {
    const p = this.p, eff = effects(), od = bm(p, 'prod'), s = sessions.get(p.id), online = !!s;
    const factor = online ? 1 : G.offlineRate(p), share = p.workShare || 0;
    let cash = 0, bonus = 0, pts = 0, xp = 0, ores = 0, boostedOres = 0; const exp = {};
    const prices = {}, drill = (1 + eff.drill) * od * (1 + 0.05 * G.shopLv(p, 'drill')), gildK = (1 + eff.gild) * (1 + 0.1 * G.shopLv(p, 'gild'));
    for (const L of this.lines) {
      const rate = Math.min(L.rate * drill, L.cap);   // a conveyor tier carries 3 x speed ore/s
      const t = L.t, gild = Math.min(1, L.gild * gildK), v = L.mult * (1 + gild * (G.GILD_MULT - 1)), extra = (v - 1) + L.exp;
      const price = prices[t] ?? (prices[t] = sellPrice(t, null, p));
      L.ips = price * rate * (1 + extra) * (1 - share);   // this line's cash per second right now (for Stats / Lines)
      cash += price * rate * (1 + extra); bonus += price * rate * extra; exp[t] = (exp[t] || 0) + rate / od;
      pts += L.wp * G.WORK_POINT_RATE * share * (1 + extra) * rate; xp += L.base * 0.05 * v * rate;
      ores += rate; boostedOres += rate * (L.ups ? 1 : gild);
      this.frac[t] = (this.frac[t] || 0) + rate * dt * factor;
    }
    // rates (per second, without Overdrive) for the offline catch-up after a server restart and for "N seconds of production" rewards
    p.rates.exp = exp; p.rates.bonus = bonus / od;
    const earn = cash * dt * (1 - share) * factor * bm(p, 'cash');
    if (earn > 0) { if (online) gain(p, earn, s); else { p.lifetime += earn; p.vault = (p.vault || 0) + earn; p.awayEarned = (p.awayEarned || 0) + earn; } }
    if (pts > 0) pledgePoints(p, pts * dt * factor * bm(p, 'works'));
    if (online && xp > 0) { const cap = G.xpForLevel(p.level) / 300; gainXP(p, ((xp * cap) / (xp + cap)) * dt, s); }   /* soft cap: ore value grows x1.3 per floor, levels don't; production alone is at most ~1 level per 5 min */
    for (const [t, n] of Object.entries(this.frac)) if (n >= 1) { const w = Math.floor(n); this.frac[t] -= w; p.stats.produced[t] = (p.stats.produced[t] || 0) + w; p.stats.sold += w; }
    p.stats.boosted = (p.stats.boosted || 0) + boostedOres * dt * factor;
    p.rateSince = Date.now();
  }
}
// An Export Dock sells what it receives on the spot, at the ore's fixed value
function depositGoods(p, t, n, s, share = 0) { p.stats.sold += n; gain(p, sellPrice(t, null, p) * n * (1 - share), s); }
// Apply production that happened while this base was not simulated (offline: 15% base, +15% per Night Shift level)
function settleOffline(p) {
  const now = Date.now();
  if (!p.rateSince) { p.rateSince = now; return 0; }
  const secs = Math.min(now - p.rateSince, 24 * 3600 * 1000) / 1000; p.rateSince = now;
  if (secs < 1) return 0;
  const online = sessions.has(p.id), factor = online ? 1 : G.offlineRate(p), before = p.cash, share = p.workShare || 0;
  if (p.rates.bonus > 0) gain(p, p.rates.bonus * secs * factor * (1 - share), null);
  for (const [k, r] of Object.entries(p.rates.exp)) {
    const n = Math.floor(r * secs * factor); if (n <= 0 || !G.ITEMS[k]) continue;
    p.stats.produced[k] = (p.stats.produced[k] || 0) + n; depositGoods(p, k, n, null, share); if (share > 0) pledgePoints(p, G.workPoints(k) * G.WORK_POINT_RATE * share * n);
  }
  const made = p.cash - before;
  if (!online && made > 0) { p.cash -= made; p.vault = (p.vault || 0) + made; }   // waits in your Tower Core until you collect it
  return made;
}
// Production per second (learned rates, so rewards don't feed on themselves). Cash rewards are "N seconds of your
// production" with the listed amount as a floor, so a quest or crate is worth the same at floor 2 and floor 50.
function prodRate(p) { let v = p.rates.bonus || 0; for (const [k, r] of Object.entries(p.rates.exp || {})) if (G.ITEMS[k]) v += r * sellPrice(k, null, p); return v; }
// ...and never less than a slice of your next floor's price (secs/2400: a 60 s reward = 2.5% of it), so rewards still matter
// right after an Ascension, when production starts again from scratch.
const nextFloorPrice = (p) => (p.home && (p.floors || 1) < G.maxFloorsFor(p.asc) ? G.floorPrice(p, p.floors || 1) : 0);
const rewardCash = (p, fixed, secs) => Math.round(Math.max(fixed, prodRate(p) * secs, nextFloorPrice(p) * secs / 2400));
function gain(p, amt, s) { p.cash += amt; p.lifetime += amt; if (s && s.earn) s.earn[Math.floor(Date.now() / 1000) % 30] += amt; }
const incomeRate = (s) => (s && s.earn ? s.earn.reduce((a, b) => a + b, 0) / 30 : 0);

// ===================== Economy =====================
// World buffs: Great Work stages (+ whatever the old World Project had finished) + the Overclock event
let stageCache = null;
const workStages = () => stageCache || (stageCache = Object.fromEntries(G.WORK_IDS.map((id) => [id, G.workStage(W.works[id].pts)])));
function effects() {
  const e = G.worksEffects(workStages());
  if (event && event.type === 'overclock') { e.drill += 0.5; e.craft += 0.5; }
  if (event && event.type === 'golden') e.gild = (1 + e.gild) * 3 - 1;   // gilded chance x3
  return e;
}
// Fixed ore value x your multipliers x world buffs (Sky Spire) x Gold Rush event
function sellPrice(item, _unused, p) {
  let v = G.oreValue(item, p) * (1 + effects().sell);
  if (event && event.type === 'boom') v *= 1.5;
  return v;
}
const inCapital = (s) => { if (s.f || s.inMine) return false; const [cx, cy] = G.chunkOf(s.x, s.y); return G.isHubChunk(cx, cy) && G.districtOfChunk(cx, cy).every((v) => v === 0); };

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
    if (t >= 5) sysChat(`💎 ${p.name} finished floor ${f + 1} completely: a Diamond medal!`, 'rare');
  }
  if (p.home) pushChunk(G.ck(p.home[0], p.home[1]));
}
// this run's floors: medal tier per floor (for the Medals panel) and as a digit string (for the tower walls)
function runMedals(p) { const out = [], b = G.absF(p.asc, 0); for (let f = 0; f < (p.floors || 1); f++) out.push((p.medals && p.medals[b + f]) | 0); return out; }
function medalStr(p) { return runMedals(p).map((t) => Math.min(5, t)).join(''); }
function meState(s) {
  const p = s.p, now = Date.now(), M = p.mine;
  return {
    t: 'me', name: p.name, cash: p.cash, income: incomeRate(s), prod: prodRate(p), prodOre: Object.entries(p.rates.exp || {}).reduce((a, [k, r]) => a + r * G.workPoints(k), 0), net: netWorth(p), stars: p.stars, shop: p.shop, workToday: p.workDay && p.workDay.d === today() ? Math.floor(p.workDay.pts) : 0, vault: Math.floor(p.vault || 0), coreIn: Math.max(0, (p.coreReady || 0) - now), pledge: p.pledge || pledgeDefault(), inCapital: inCapital(s),
    contrib: Math.round(p.contrib || 0), contribRank: p.contribRank ?? -1, workShare: p.workShare ?? G.WORK_SHARE_DEFAULT, myWorks: Object.fromEntries(G.WORK_IDS.map((id) => [id, Math.round(W.workBy[id][p.id] || 0)])),
    claims: p.claims, home: p.home, quest: p.quest, medals: runMedals(p), medalN: p.medalN || 0,
    stunLeft: Math.max(0, s.stunUntil - now),
    counts: Object.fromEntries(G.MACHINE_ORDER.map((k) => [k, G.countOf(p.machines, k)])),
    topLines: G.topFloorLines(p),
    rates: p.rates.exp, inMine: !!s.inMine && !s.inBsm, inBsm: !!s.inBsm, bsm: bsmView(s), ranch: p.ranch, ranchOpen: ranch.isOpen(), ranchMastery: p.ranchMastery || 0, farmMkt: W.farmMkt, inRanchSrv: !!s.inRanch, floors: p.floors, f: s.f, pickPlot: !p.plotPicked, asc: p.asc || 0,
    level: p.level, xp: p.xp, xpNext: G.xpForLevel(p.level), pick: p.pick, keys: p.keys, cos: p.cos, tcos: p.tcos, ach: p.ach, daily: p.daily,
    boostInv: p.boostInv,
    boosts: Object.fromEntries(Object.entries(p.boosts).map(([k, v]) => [k, Math.max(0, v - now)]).filter(([, v]) => v > 0)),
    guild: p.guild && W.guilds[p.guild] ? { id: p.guild, name: W.guilds[p.guild].name, tag: W.guilds[p.guild].tag, leader: W.guilds[p.guild].leader === p.id } : null,
    stats: { crates: p.stats.crates, bossDmg: p.stats.bossDmg, bossKills: p.stats.bossKills, lucky: p.stats.lucky || 0, sold: p.stats.sold || 0, boosted: Math.floor(p.stats.boosted || 0), produced: G.sumProduced(p), playtime: p.playtime || 0, created: p.created || 0, c: p.stats.c || {} },
    achStat: Object.fromEntries(G.ACH_TRACKS.map((t) => [t.id, t.stat(p)])),
    qstat: Object.fromEntries(G.DAILY_POOL.map((d) => [d.id, d.stat(p)])),
    mine: { rank: M.rank, prestige: M.prestige, size: M.size || 0, shards: Math.floor(M.shards || 0), ench: M.ench, ptok: M.ptok || 0, pshop: M.pshop || {}, ctr: M.ctr, rush: s.rushUntil && s.rushUntil > Date.now() ? s.rushUntil - Date.now() : 0, bp: M.bp, bpLvl: M.bpLvl, mined: M.mined, xp: Math.floor(M.xp || 0), ...prison.view(s) }, polls: prison.pollsView(p), runeRule: W.runeRule,
  };
}
function worksState() {
  const st = workStages();
  return { t: 'works', effects: G.worksEffects(st), works: G.WORKS.map((w) => {
    const d = W.works[w.id], by = W.workBy[w.id];
    const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, v]) => ({ n: db.players[id] ? db.players[id].name : '???', v: Math.round(v) }));
    return { id: w.id, pts: Math.round(d.pts), stage: st[w.id], builders: Object.keys(by).length, top };
  }) };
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
  const w = W.works[wid], def = G.WORKS.find((x) => x.id === wid); if (!w || !(pts > 0)) return;
  // daily soft cap: the first WORK_DAILY_FULL points a day count fully, the rest at 20%
  const d = today(); if (!p.workDay || p.workDay.d !== d) p.workDay = { d, pts: 0 };
  const full = Math.max(0, Math.min(pts, G.WORK_DAILY_FULL - p.workDay.pts)); pts = full + (pts - full) * G.WORK_OVER_CAP; p.workDay.pts += full;
  const before = G.workStage(w.pts);
  w.pts += pts; W.workBy[wid][p.id] = (W.workBy[wid][p.id] || 0) + pts; p.contrib = (p.contrib || 0) + pts; p.stats.project += pts;
  worksDirty = true;
  const r = G.contribRank(p.contrib);
  if (r > (p.contribRank ?? -1)) {
    p.contribRank = r; const R = G.CONTRIB_RANKS[r]; giveKey(p, R.key);
    if (s) toast(s, `🏛️ New builder rank: ${R.name}! +1 ${G.CRATES[R.key].name} key`, 'good');
    if (r >= 2) sysChat(`🏛️ ${p.name} is now ${/^[AEIOU]/.test(R.name) ? 'an' : 'a'} ${R.name} of the Capital!`, 'rare');
  }
  const after = G.workStage(w.pts);
  if (after > before) { stageCache = null; workMilestone(def, before + 1, after); }
}
// Stages from..to are done: the whole server gets the buff, and everyone who ever helped this Work gets a key per stage
// (rare every 5th, legendary every 10th). A big gift can cross several stages at once: one announcement, not ten.
function workMilestone(def, from, to) {
  const keys = { common: 0, rare: 0, legendary: 0 };
  for (let st = from; st <= to; st++) keys[st % 10 === 0 ? 'legendary' : st % 5 === 0 ? 'rare' : 'common']++;
  const keyText = Object.entries(keys).filter(([, n]) => n).map(([k, n]) => `${n} ${G.CRATES[k].name} key${n > 1 ? 's' : ''}`).join(' + ');
  let n = 0;
  for (const [id, v] of Object.entries(W.workBy[def.id])) {
    const p = db.players[id]; if (!p || !(v > 0)) continue; for (const [k, c] of Object.entries(keys)) if (c) giveKey(p, k, c); giveKey(p, 'builder', to - from + 1); n++;
    const s = sessions.get(id); if (s) { toast(s, `${def.icon} ${def.name} reached stage ${to}! You helped build it: +${keyText}`, 'good'); send(s, { t: 'sfx', n: 'achievement' }); send(s, meState(s)); }
  }
  sysChat(`${def.icon} GREAT WORK: ${def.name} reached stage ${to}/${G.WORK_STAGES}${to > from ? ` (${to - from + 1} stages at once!)` : ''}! Everyone now gets ${def.buffText(to)}. ${n} builder${n === 1 ? '' : 's'} got ${keyText}.`, 'event');
  broadcast({ t: 'workStage', id: def.id, stage: to });
}
function eventState() {
  if (!event) return null;
  const e = EVENTS[event.type], desc = event.type === 'shortage' ? `${G.ITEMS[event.item].name} prices x3. Sell them now!` : e.desc;
  return { type: event.type, name: e.name, icon: e.icon, desc, left: Math.max(0, event.end - Date.now()) };
}
function leaderboard() {
  const all = Object.values(db.players), row = (p) => ({ n: p.name, c: p.color, lv: p.level || 1, on: sessions.has(p.id), tg: p.guild && W.guilds[p.guild] ? W.guilds[p.guild].tag : null });
  const miners = all.filter((p) => p.mine.mined > 0).sort((a, b) => G.mineMastery(b.mine) - G.mineMastery(a.mine) || b.mine.mined - a.mine.mined).slice(0, 100)
    .map((p) => ({ ...row(p), v: G.mineMastery(p.mine), x: G.masteryMult(p.mine), ml: G.skillLevel(p.mine.xp), r: G.RANKS[p.mine.rank] + (p.mine.prestige ? ` P${p.mine.prestige}` : ''), m: p.mine.mined }));
  const builders = all.filter((p) => p.contrib > 0).sort((a, b) => b.contrib - a.contrib).slice(0, 100).map((p) => ({ ...row(p), v: Math.round(p.contrib), ws: Object.fromEntries(Object.entries(p.workSrc || {}).map(([k, v]) => [k, Math.round(v)])), r: p.contribRank >= 0 ? G.CONTRIB_RANKS[p.contribRank].name : '' }));
  const kills = (p) => Object.values((p.bsm && p.bsm.kills) || {}).reduce((a, n) => a + n, 0);
  const delvers = all.filter((p) => p.bsm && p.bsm.best > 0).sort((a, b) => b.bsm.best - a.bsm.best || kills(b) - kills(a)).slice(0, 100)
    .map((p) => ({ ...row(p), v: p.bsm.best, k: kills(p), cl: G.combatLevel(p.bsm.xp || 0), x: G.bsmTowerMult(p) }));
  /* 🌾 farmers: most Farm Coins earned (stand + town sales) */
  const idxN = (p) => Object.keys((p.ranch && p.ranch.idx) || {}).length, fmOf = (p) => (p.ranch && p.ranch.farm) || null;
  const ranchers = all.filter((p) => fmOf(p) && (fmOf(p).earned > 0 || (fmOf(p).hands || []).length)).sort((a, b) => (fmOf(b).earned || 0) - (fmOf(a).earned || 0) || fmOf(b).lv - fmOf(a).lv).slice(0, 100)
    .map((p) => { const fm = fmOf(p); return { ...row(p), v: Math.floor(fm.earned || 0), fl: fm.lv, pl: fm.plots.length, co: fm.slots.filter((x) => x.a).length, vh: fm.veh, ha: fm.hauled || 0, cr: (fm.hands || []).length, w: (fm.hands || []).filter((h) => h.job).length, tl: fm.tool || 0 }; });
  /* 📋 full player info for the Tab screen, by name: [level, floors, ascensions, cash, total earned, mine rank, mining lv,
     basement best, combat lv, playtime s, where (online) or '', last seen, guild tag, ranch Index entries, farm level] */
  const where = (ss) => (ss ? (ss.inBsm ? '🔫 Basement' : ss.inMine ? '⛏️ Mine' : ss.f > 0 || ss.towerId ? '🏙️ Tower' : '🌍 World') : '');
  const info = Object.fromEntries(all.slice().sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0)).slice(0, 300).map((p) => [p.name, [p.level || 1, p.floors || 1, p.asc || 0, Math.floor(p.cash || 0), Math.floor(p.lifetime || 0),
    G.RANKS[p.mine.rank] + (p.mine.prestige ? ' P' + p.mine.prestige : ''), G.skillLevel(p.mine.xp || 0), (p.bsm && p.bsm.best) || 0, G.combatLevel((p.bsm && p.bsm.xp) || 0), p.playtime || 0, where(sessions.get(p.id)), p.lastSeen || 0,
    p.guild && W.guilds[p.guild] ? W.guilds[p.guild].tag : '', idxN(p), (p.ranch && p.ranch.farm && p.ranch.farm.lv) || 0]]));
  return { t: 'lb', online: sessions.size, total: all.length, districts: W.districts, miners, builders, delvers, ranchers, info,
    top: all.map((p) => ({ n: p.name, c: p.color, v: netWorth(p), lv: p.level || 1, tg: p.guild && W.guilds[p.guild] ? W.guilds[p.guild].tag : null, m: G.RANKS[p.mine.rank] + (p.mine.prestige ? `·P${p.mine.prestige}` : '') + ` ⛏${G.skillLevel(p.mine.xp)}`, on: sessions.has(p.id) })).sort((a, b) => b.v - a.v).slice(0, 300),
    players: all.map((p) => { const ss = sessions.get(p.id); return { n: p.name, c: p.color, lv: p.level || 1, on: !!ss, tg: p.guild && W.guilds[p.guild] ? W.guilds[p.guild].tag : null, w: ss ? (ss.inBsm ? '🔫 Basement' : ss.inMine ? '⛏️ Mine' : ss.f > 0 || ss.towerId ? '🏙️ Tower' : '🌍 World') : '', seen: p.lastSeen || 0 }; })
      .sort((a, b) => b.on - a.on || b.lv - a.lv).slice(0, 300) };   /* 👥 everyone: online first */
}

// ===================== Area of interest =====================
for (const p of Object.values(db.players)) ensurePlayer(p); // upgrade players saved by older versions
function setPos(s, x, y) {
  s.x = x; s.y = y;
  const [cx, cy] = G.chunkOf(x, y), c = G.ck(cx, cy);
  if (c === s.chunk) return;
  if (s.chunk) chunkPlayers.get(s.chunk)?.delete(s);
  if (!s.inMine) { if (!chunkPlayers.has(c)) chunkPlayers.set(c, new Set()); chunkPlayers.get(c).add(s); }
  s.chunk = c;
  if (!s.view) resub(s);
}
// Which chunks a client receives: full detail around the player (G.AOI, or VIEW_R in the World Map), and a much wider ring
// of "lite" chunks (terrain + towers without machines) out to LITE_R / LITE_VIEW_R, so tall towers are visible from afar.
const VIEW_R = 3, LITE_R = 6, LITE_VIEW_R = 8, LITE_MAX = 10;   // clients on Ultra/Extreme ask for more (farView)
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
  ws.authBusy = true;
  try {
    let p = null, token = null;
    if (m.t === 'resume') {
      if (typeof m.token === 'string' && tokens.has(m.token)) { p = db.players[tokens.get(m.token)]; token = m.token; }
      else return ws.send(JSON.stringify({ t: 'authErr', text: '', silent: true }));
    } else {
      const user = typeof m.user === 'string' ? m.user.trim() : '', pass = typeof m.pass === 'string' ? m.pass : '';
      if (!/^[A-Za-z0-9_]{3,16}$/.test(user)) return ws.send(JSON.stringify({ t: 'authErr', text: 'Username: 3–16 letters, numbers or _' }));
      if (pass.length < 6 || pass.length > 64) return ws.send(JSON.stringify({ t: 'authErr', text: 'Password must be 6–64 characters.' }));
      const lname = user.toLowerCase(), acct = db.accounts[lname];
      if (m.t === 'signup') {
        if (acct) return ws.send(JSON.stringify({ t: 'authErr', text: 'That username is taken.' }));
        const salt = crypto.randomBytes(16).toString('hex'), hash = (await scryptAsync(pass, salt)).toString('hex');
        if (db.accounts[lname]) return ws.send(JSON.stringify({ t: 'authErr', text: 'That username is taken.' }));
        p = newPlayer(user);
        db.accounts[lname] = { id: p.id, salt, hash };
      } else {
        if (!acct) return ws.send(JSON.stringify({ t: 'authErr', text: 'Wrong username or password.' }));
        const hash = await scryptAsync(pass, acct.salt);
        if (!crypto.timingSafeEqual(hash, Buffer.from(acct.hash, 'hex'))) return ws.send(JSON.stringify({ t: 'authErr', text: 'Wrong username or password.' }));
        p = db.players[acct.id];
      }
      token = issueToken(p);
    }
    if (ws.readyState !== 1) return;
    attach(ws, p, token);
  } finally { ws.authBusy = false; }
}
function attach(ws, p, token) {
  const old = sessions.get(p.id);
  if (old) { old.replaced = true; cleanupSession(old); try { old.ws.close(4000, 'Logged in elsewhere'); } catch {} }
  ensurePlayer(p); ensureDaily(p);
  const s = { ws, p, x: 0, y: 0, chunk: null, subs: new Set(), lastMove: Date.now(), lastChat: 0, earn: new Array(30).fill(0),
    stunUntil: 0, inMine: false, mineNext: 0, lastHit: 0, f: 0, towerId: null };
  const offlineGain = settleOffline(p) + (p.awayEarned || 0); p.awayEarned = 0;
  bump(p, 'logins'); bump(p, 'offlineCash', offlineGain);   // downtime catch-up + what the tower made while you were away
  ws.session = s; sessions.set(p.id, s);
  const now = Date.now(), away = (now - (p.lastSeen || now)) / 1000;
  let daily = null;
  const d = today();
  if (p.lastDaily !== d) {
    const y = new Date(now - 86400000).toISOString().slice(0, 10);
    p.streak = p.lastDaily === y ? (p.streak || 0) + 1 : 1; p.lastDaily = d; bump(p, 'daysPlayed'); bumpMax(p, 'bestStreak', p.streak);
    const amt = rewardCash(p, 50 * Math.min(p.streak, 7) * (1 + p.mine.rank * 0.2), 120 * Math.min(p.streak, 7));   // 2 min of production per streak day (max 7)
    p.cash += amt; daily = { streak: p.streak, amount: amt };
  }
  p.lastSeen = now;
  const sp = homeSpawn(p);
  send(s, { t: 'welcome', ver: CLIENT_VER, id: p.id, token, name: p.name, color: p.color, x: sp.x, y: sp.y, districts: W.districts, chat: chatLog.slice(-30), event: eventState(),
    offline: away > 120 && offlineGain > 0 ? { seconds: Math.floor(away), amount: offlineGain } : null, daily, isNew: !p.machines.length && p.lifetime === 0, bossOn: !!boss, pickPlot: !p.plotPicked });
  setPos(s, sp.x, sp.y);
  if (p.movedNotice) { delete p.movedNotice; setTimeout(() => toast(s, '🏛️ The Capital grew into a huge plaza, so your tower moved to a new plot (everything came with it). Press H to go home.', 'good'), 2500); }
  if (p.critsRetired) { const c = p.critsRetired; delete p.critsRetired; setTimeout(() => toast(s, `🌾 Farm 2.0! Critters have retired${c.hired ? `: your ${c.hired} working critter${c.hired > 1 ? 's are now hired farmhands' : ' is now a hired farmhand'}` : ''}${c.refund ? `. You got 🪙 ${G.fmt(c.refund)} Farm Coins back for the rest` : ''}. New: 🚜 equipment, 👷 hiring and 🚛 drivers (Farm → Workers).`, 'good'), 4000); }
  if (p.farmMoved) { const n = p.farmMoved; delete p.farmMoved; setTimeout(() => toast(s, `🌾 The Ranch is a farm now! Your ${n} working critter${n > 1 ? 's' : ''} left the tower lines: give them farm jobs (Ranch → Workers). Treats are Farm Coins.`, 'good'), 3500); }
  if (p.roadMoved) { delete p.roadMoved; setTimeout(() => toast(s, '🛣️ The city got streets! Your tower stood where a street now runs, so it moved to the closest free plot (everything came with it). Menu → Account → Move my tower to pick another spot.', 'good'), 3500); }
  send(s, meState(s)); send(s, worksState()); send(s, leaderboard());
  if (p.bsm && p.bsm.gunRefund4) { const v = p.bsm.gunRefund4 - 1; delete p.bsm.gunRefund4; setTimeout(() => toast(s, `🔫 Guns 4.0: new Rivet Carbine, Steam Spinner and Boom Tube grenade launcher, with their own upgrades${v > 0 ? `. Your gun upgrades were reset: 🔩 ${G.fmt(v)} Scrap back` : ''}. Check the Armory!`, 'good'), 6500); }
  if (p.bsm && p.bsm.gunRefund) { const v = p.bsm.gunRefund; delete p.bsm.gunRefund; setTimeout(() => toast(s, `🔫 Guns 3.0: every gun now plays differently, so gun upgrades were reset and you got 🔩 ${G.fmt(v)} Scrap back. Re-spend it in the Armory!`, 'good'), 6000); }
  if (p.sideScrapKeys || p.sideScrapLost) { const k = p.sideScrapKeys || 0, lost = p.sideScrapLost || 0; delete p.sideScrapKeys; delete p.sideScrapLost; setTimeout(() => toast(s, `🛠️ Sky Isles and Reactor Rush are gone for good${lost ? `, and so is the +${lost}% tower bonus they gave` : ''}. ${k ? `Your ${k} leftover mode keys became Common Crate keys. ` : ''}A brand-new side mode is on its way.`, 'info'), 7000); }
  if (p.archRefund) { const n = p.archRefund; delete p.archRefund; setTimeout(() => toast(s, `🏗️ The Architect perk was removed: your ${n} level${n > 1 ? "s were" : " was"} refunded in ⭐ Prestige Stars.`, "good"), 5500); }
  if (p.mine.refundV3) { const v = p.mine.refundV3; delete p.mine.refundV3; setTimeout(() => toast(s, `⛏️ Mine Bots and bombs were retired: you got 💠 ${G.fmt(v)} Shards back. New: ⚡ Ore Rushes, 📜 Mine Contracts and Prestige Pickaxes!`, 'good'), 5000); }
  if (p.medalAway) { const n = p.medalAway; delete p.medalAway; setTimeout(() => toast(s, `🏅 Your floors earned ${n} medal${n > 1 ? 's' : ''} while you were away! See them in Tower (V) → Medals.`, 'good'), 3500); }
  pushPlayerChunks(p);
  if (p.linesRefund !== undefined) { toast(s, `🛠️ Towers now use conveyor lines instead of the build menu. Your old machines were refunded: +$${G.fmt(p.linesRefund)}. Buy lines with B or the 🛒 buttons.`, 'good'); delete p.linesRefund; }
  sysChat(`${p.name} came online.`);
}
function cleanupSession(s) {
  if (s.cleaned) return;
  s.cleaned = true;
  leaveWorldGrid(s);
  for (const k of s.subs) chunkSubs.get(k)?.delete(s);
  for (const k of s.lite || []) chunkLite.get(k)?.delete(s);
  s.p.lastSeen = Date.now();
  if (sessions.get(s.p.id) === s) sessions.delete(s.p.id);
  pushPlayerChunks(s.p);
  if (!s.replaced) sysChat(`${s.p.name} went offline. Their base keeps running.`);
}

// ===================== Prison mine =====================
let MW_ = G.MINE.W, MD_ = G.MINE.D;   /* width/depth of the mine being worked on right now (set by mineBlocks / useMine) */
const useMine = (p) => { MW_ = MD_ = G.mineSize(p.mine); };
const MI = (x, y, z) => (y * MD_ + z) * MW_ + x;
const mineBufs = new Map(); // playerId -> Uint8Array (live copy; persisted as base64 in p.mine.blocks)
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
function rollCrate(p, kind, s, noCos = false) {
  /* a mode's prestige currency only drops once you've prestiged in that mode (feedback: tokens for modes you don't play) */
  const notYet = (id) => ((id === 'ptok' || id === 'ptok3') && !((p.mine && p.mine.prestige) > 0)) || ((id === 'core' || id === 'core3') && !((p.bsm && p.bsm.best) >= 10))
    || ((id === 'star' || id === 'star3') && !((p.asc || 0) > 0));
  let e = G.rollPool(kind), tries = 0; while (tries++ < 40 && ((noCos && e.id === 'cos') || notYet(e.id))) e = G.rollPool(kind);   /* you own every cosmetic of that kind: roll something else */
  const C = G.CRATES[kind], tower = !C.mine && !C.bsm, mult = tower ? C.mult : 1, rnd = Math.random;
  const M = p.mine, rk = M.rank || 0, pr = M.prestige || 0, next = G.rankCost(rk, pr), b = p.bsm, sbase = G.bountyReward(Math.max(1, b.best || 0));
  const out = (type, label, extra = {}, rarity = e.r) => ({ type, label, rarity, ...extra });
  const dur = (id) => G.BOOSTS[id].mins * (kind === 'legendary' ? 3 : kind === 'rare' ? 2 : 1);
  const zone = kind === 'mine' ? 'mine' : kind === 'bsm' ? 'bsm' : 'tower', side = () => { const z = ['mine']; if ((b.best || 0) > 0) z.push('bsm'); return z[Math.floor(rnd() * z.length)]; };
  const cash = (x) => { const c = Math.round(rewardCash(p, (50 + p.level * 20) * mult, 60 * mult) * x * (0.7 + rnd() * 0.6)); gain(p, c, s); return out('cash', `💵 $${G.fmt(c)}`, { amt: c }); };
  const xp = (f) => { const x = Math.max(10, Math.round(G.xpForLevel(p.level) * f)); gainXP(p, x, s); return out('xp', `✨ ${G.fmt(x)} XP`, { amt: x }); };
  const shards = (f) => { const t = Math.max(5, Math.round(next * f)); M.shards += t; bump(p, 'shardsEarned', t); return out('shards', `💠 ${G.fmt(t)} Shards`, { amt: t }); };
  const scrap = (f) => { const t = Math.max(5, Math.round(sbase * f)); b.scrap += t; b.earned += t; return out('scrap', `🔩 ${G.fmt(t)} Scrap`, { amt: t }); };
  const mxp = (f) => { const L = G.skillLevel(M.xp || 0), x = Math.max(20, Math.round((G.SKILL_XP[L + 1] - G.SKILL_XP[L]) * f)); if (s) mineSkillXP(s, x); else M.xp = (M.xp || 0) + x; return out('mxp', `⛏️ ${G.fmt(x)} Mining XP`, { amt: x }); };
  const cxp = (f) => { const L = G.combatLevel(b.xp || 0), x = Math.max(20, Math.round((G.SKILL_XP[L + 1] - G.SKILL_XP[L]) * f)); b.xp += x; return out('cxp', `⚔️ ${G.fmt(x)} Combat XP`, { amt: x }); };
  const key = (k) => { giveKey(p, k); return out('key', `${G.CRATES[k].icon} ${G.CRATES[k].name} Key`, { id: k }); };
  const gunUps = (n) => {
    const got = []; for (let i = 0; i < n; i++) { const opts = []; for (const id of Object.keys(b.guns)) { const L = G.gunLv(b.guns[id]); for (const k of Object.keys(G.GUN_MODS)) if (L[k] < G.GUN_MODS[k].max) opts.push([id, k]); }
      if (!opts.length) break; const [id, k] = opts[Math.floor(rnd() * opts.length)], L = G.gunLv(b.guns[id]); L[k]++; b.guns[id] = L; got.push(`${G.GUNS[id].name} ${G.gunMod(id, k).name} ${L[k]}`); }
    return got.length ? out('gunup', `⬆️ Free upgrade${got.length > 1 ? 's' : ''}: ${got.join(', ')}`) : scrap(4);
  };
  switch (e.id) {
    case 'star': case 'star3': { const n = e.id === 'star3' ? 3 : 1; p.stars = (p.stars || 0) + n; return out('star', `⭐ ${n} Prestige Star${n > 1 ? 's' : ''}`); }
    case 'core': case 'core3': { const n = e.id === 'core3' ? 3 : 1; b.cores = (b.cores || 0) + n; return out('core', `🔥 ${n} Boss Core${n > 1 ? 's' : ''}`); }
    case 'ptok3': { M.ptok = (M.ptok || 0) + 3; return out('ptok', '🔶 3 Prison Tokens'); }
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
    case 'lode': { const t = Math.round(next + G.rankCost(rk + 1, pr) + G.rankCost(rk + 2, pr)); M.shards += t; sysChat(`🌋 ${p.name} struck a MOTHER LODE in a Miner's Crate: 💠 ${G.fmt(t)} Shards!`, 'rare'); return out('shards', `🌋 Mother Lode: 💠 ${G.fmt(t)} Shards`, { amt: t }); }
    case 'mxp': return mxp(0.1 + rnd() * 0.1);
    case 'mxp_l': return mxp(0.4 + rnd() * 0.2);
    case 'ctr': { ensureContracts(M); const i = Math.floor(rnd() * 3), c = M.ctr.list[i]; c.prog = c.n; const t = s ? finishContract(s, i) : null; return out('shards', `📜 Contract done: ${t || 'reward paid'}`); }
    case 'rushnow': { if (s) { startRush(s, Date.now()); } else M.rushTok = (M.rushTok || 0) + 1; return out('rush', '⚡ Ore Rush!'); }
    case 'ptok': { M.ptok = (M.ptok || 0) + 1; sysChat(`🔶 ${p.name} found a PRISON TOKEN in a Miner's Crate!`, 'rare'); return out('ptok', '🔶 Prison Token! (Prestige Shop → Prison)'); }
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
      const c = rollCosmetic(p, kind); if (!c) return rollCrate(p, kind, s, true);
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
    toast(s, `⛏️ Mining level ${after}!${G.PICKAXES.find((k) => k.lvl === after) ? ` You can now use the ${G.PICKAXES.find((k) => k.lvl === after).name}.` : ''}`, 'good'); send(s, { t: 'sfx', n: 'level' });
    if (after % 10 === 0 || after === G.MINING_MAX) sysChat(`⛏️ ${s.p.name} reached Mining level ${after}!${after === G.MINING_MAX ? ' A true master of the mine!' : ''}`, 'rare');
  }
}
function sellBlock(s, id, n) {
  const p = s.p, v = mineValue(p, id, n) * (1 + 0.25 * (p.mine.ench.greed || 0)) * G.pmShards(p) * prison.shardMult(p); p.mine.shards += v; bump(p, 'shardsEarned', v); return v;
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
function breakBlocks(s, b, broken, cm = 1) {
  const p = s.p, M = p.mine; let earned = 0, lucky = null; const out = { tnt: [], crystal: 0, treasure: 0, key: 0 };
  for (let i = 0; i < broken.length; i++) {   // (TNT adds blocks to the list as we go: chain reactions)
    const [bx, by, bz] = broken[i], bid = b[MI(bx, by, bz)]; if (!bid) continue; b[MI(bx, by, bz)] = 0; const B = G.BLOCKS[bid];
    const n = Math.floor((1 + 0.25 * (M.ench.fortune || 0)) * G.pmDrops(p) * cm * prison.dropMult(p) + Math.random());
    M.mined += 1; prison.blockGain(p, B); if (B.value >= 14) out.rich = (out.rich || 0) + 1;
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
// Auto-Rank perk: rank up as long as you can afford it (not prestige: that one is your call)
function autoRank(s) {
  const p = s.p, M = p.mine; if (!G.prisonLv(p, 'autorank')) return; let n = 0;
  while (M.rank < 25 && M.shards >= G.rankCost(M.rank, M.prestige) && n < 26) { const c = G.rankCost(M.rank, M.prestige); M.shards -= c; M.rank++; n++; if (M.rank % 5 === 0) giveKey(p, 'mine'); bump(p, 'rankUps'); bump(p, 'shardsSpent', c); }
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
    const r = breakBlocks(s, b, broken, cm * mo.mult * (s.rushUntil > now ? G.RUSH.drops : 1));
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
    while (M.rank < 25 && M.shards >= G.rankCost(M.rank, M.prestige)) { const c = G.rankCost(M.rank, M.prestige); M.shards -= c; spent += c; M.rank++; n++; if (M.rank % 5 === 0) giveKey(p, 'mine'); bump(p, 'rankUps'); bump(p, 'shardsSpent', c); }
    if (!n) return err(s, M.rank >= 25 ? 'Rank Z! Prestige to go again.' : `Rank ${G.RANKS[M.rank + 1]} costs 💠 ${G.fmt(G.rankCost(M.rank, M.prestige))} Shards.`);
    if (s.inMine) resetMine(s); else setMine(p, newMineBlocks(M.rank, G.mineSize(M)));
    send(s, meState(s)); sfxTo(s, 'level'); toast(s, `⬆️ Up ${n} rank${n > 1 ? 's' : ''} to ${G.RANKS[M.rank]} for 💠 ${G.fmt(spent)}: welcome to the ${G.mineTheme(M.rank).name} Mine! +${n} ⛏️ Miner's key${n > 1 ? 's' : ''}`, 'good');
  },
  rankup(s) {
    const p = s.p, M = p.mine; if (M.rank >= 25) return err(s, 'Max rank! Prestige to go again.');
    const c = G.rankCost(M.rank, M.prestige); if (M.shards < c) return err(s, `Rank ${G.RANKS[M.rank + 1]} costs 💠 ${G.fmt(c)} Shards.`);
    M.shards -= c; M.rank++; const gotKey = M.rank % 5 === 0; if (gotKey) giveKey(p, 'mine'); bump(p, 'rankUps'); bump(p, 'shardsSpent', c); send(s, meState(s)); toast(s, `⬆️ Ranked up to ${G.RANKS[M.rank]}! Better blocks in your mine, your tower now sells for +${Math.round((G.masteryMult(M) - 1) * 100)}% (Mine Mastery)${gotKey ? ", and +1 ⛏️ Miner's key" : ''}. New mine: ${G.mineTheme(M.rank).name} with lots of ${G.BLOCKS[G.mineTheme(M.rank).ore].name}!`, 'good');
    if (s.inMine) resetMine(s); else setMine(p, newMineBlocks(M.rank, G.mineSize(M)));
    if (M.rank === 25) sysChat(`⛏️ ${p.name} reached mine rank Z!`, 'rare');
  },
  prestige(s) {
    const p = s.p, M = p.mine; if (M.rank < 25) return err(s, 'Reach rank Z first.');
    const c = G.prestigeCost(M.prestige); if (M.shards < c) return err(s, `Prestige costs 💠 ${G.fmt(c)} Shards.`);
    const tk = 1 + (Math.random() < 0.1 * G.prisonLv(p, 'press') ? 1 : 0);
    M.shards -= c; M.rank = Math.min(24, G.prisonLv(p, 'headstart')); M.prestige++; M.ptok = (M.ptok || 0) + tk; bump(p, 'shardsSpent', c); send(s, meState(s));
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
    const c = d.cost(l); if ((b.cores || 0) < c) return err(s, `${d.name} costs 🔥 ${c} Boss Core${c > 1 ? 's' : ''}. Beat a new boss (every 10th Basement floor) for one.`);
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
  return !!p && G.wallBlocks(G.footOf(p.home), 0, ax, ay, bx, by);
}
/* 🚚 hauling farm cargo on the ground: your best vehicle carries you (speed x) */
function haulVeh(s) { const fm = s.p.ranch && s.p.ranch.farm; return fm && !s.inMine && !s.inRanch && !s.f && fm.veh > 0 && ranch.F.countOf(fm.cargo) > 0 ? fm.veh : 0; }
const haulSpeed = (s) => { const k = haulVeh(s); return k ? ranch.F.VEHICLES[k].speed : 1; };
function tpTo(s, x, y, f = 0, extra) { s.f = f; if (!f) s.towerId = null; send(s, { t: 'tp', x, y, f, ...extra }); setPos(s, x, y); }
// Upgrades and new lines are bought at the in-world consoles: you must stand in your tower on that floor,
// unless you own the 📋 Lines Menu perk (Prestige Shop).
const REMOTE_ERR = 'Use the console on that floor of your tower (or unlock the 📋 Lines Menu in the Prestige Shop).';
function remoteOk(s, f) {
  const p = s.p; if (G.shopLv(p, 'linesMenu')) return true;
  if (s.inMine || (s.f || 0) !== f || (f > 0 && s.towerId !== p.id)) return false;
  return G.inFoot(G.footOf(p.home), s.x, s.y);
}
const floorPrice = G.floorPrice;
// 🤖 Line Robot perk: buys the next line on your highest floor as soon as you can afford it
function lineRobot() {
  for (const s of sessions.values()) {
    const p = s.p; if (!G.shopLv(p, 'robot')) continue;
    const f = p.floors - 1, F = G.footOf(p.home), used = G.usedSlots(p.machines, F, f); if (used.size >= G.LINES.PER_FLOOR) continue;
    const cost = G.lineCost(G.absF(p.asc, f), used.size); if (p.cash < cost) continue;
    let slot = 0; while (used.has(slot)) slot++;
    p.cash -= cost; p.machines.push(...newLine(p, F, f, slot)); baseChanged(p, p.claims); send(s, meState(s));
    toast(s, `🤖 Line Robot bought line ${used.size + 1} on floor ${f + 1} for $${G.fmt(cost)}`, 'good');
  }
}
// What other players need to draw your tower's cosmetics
const atCore = (s) => { if (s.inMine || s.f) return false; const c = G.vaultOf(s.p.home); return dist(s.x, s.y, c.cx, c.cy) <= G.CORE.reach; };
function ownsTile(p, x, y) { return p.claims.includes(G.ck(...G.chunkOf(x, y))); }
const findMachine = (p, m) => p.machines.find((q) => q.x === Math.floor(+m.x) && q.y === Math.floor(+m.y) && (q.f || 0) === (m.f | 0));

// ===================== THE BASEMENT =====================
const ENEMY_IDS = Object.keys(G.ENEMIES);
function bsmView(s) {
  const b = s.p.bsm, r = s.bsm;
  ensureBounties(s.p);
  return { scrap: Math.floor(b.scrap), cur: b.cur, xp: Math.floor(b.xp), best: b.best, guns: b.guns, gun: b.gun, perks: b.perks, cshop: b.cshop, cores: b.cores || 0, kills: b.kills, bt: b.bt, earned: Math.floor(b.earned),
    bty: b.bty, run: r ? { depth: r.depth, hp: Math.ceil(r.hp), max: r.max, clear: r.clear, left: r.ents.length + r.waves.reduce((a, w) => a + w.length, 0) } : null };
}
function ensureBounties(p) {
  const b = p.bsm, d = today(); if (b.bty && b.bty.d === d) return;
  let h = 0; for (const c of d) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const pool = G.BOUNTY_KINDS.map((x, i) => i), list = [];
  while (list.length < 3) { h = (h * 1103515245 + 12345) >>> 0; const i = pool.splice(h % pool.length, 1)[0]; const k = G.BOUNTY_KINDS[i]; list.push({ ...k, n: k.k === 'scrap' ? G.bountyReward(b.best) * 6 : k.n, prog: 0, done: false }); }
  b.bty = { d, list, bonus: false };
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
function bsmStartFloor(s, d) {
  const r = s.bsm, plan = G.bsmFloorPlan(d); s.p.bsm.cur = d;
  r.serial = (r.serial || 0) + 1; Object.assign(r, { z: 0, depth: d, ents: [], bolts: [], nades: [], waves: plan.waves, waveAt: Date.now() + 45000, hold: true, clear: false, hitFloor: false, x: G.BSM.spawn[0], y: G.BSM.spawn[1],
    lay: plan.lay || 0, obs: G.BSM_LAYOUTS[plan.lay || 0].obs, mod: plan.mod || null, elite: !!plan.elite });
  send(s, { t: 'bsmFloor', d, boss: plan.boss || null, lay: r.lay, mod: r.mod, x: r.x, y: r.y }); send(s, meState(s));
}
function bsmRelease(s) { const r = s.bsm; if (!r || !r.hold) return; r.hold = false; r.waveAt = Math.min(r.waveAt || Infinity, Date.now() + 1200); send(s, { t: 'bsmGo' }); }   /* the floor starts */
function bsmSpawnWave(s) {
  const r = s.bsm, W = G.BSM.W, wave = r.waves.shift(); r.waveAt = 0; if (!wave) return;
  const M = r.mod && G.BSM_MODS[r.mod], eliteAt = r.elite && !r.waves.length ? Math.floor(Math.random() * wave.length) : -1;
  wave.forEach((k, i) => bsmSpawn(s, k, null, null, i === eliteAt, (M && M.hp) || 1));
  if (eliteAt >= 0) r.elite = false;
}
function bsmSpawn(s, k, x, y, elite = false, hpMul = 1) {
  const r = s.bsm, W = G.BSM.W, E = G.ENEMIES[k], hp = E.hp * G.bsmHpMult(r.depth) * (E.boss ? 1 + 0.15 * Math.floor(r.depth / 10) : hpMul) * (elite ? 4 : 1);
  if (x === null) { for (let i = 0; i < 12; i++) { x = E.boss ? W / 2 : 2 + Math.random() * (W - 4); y = E.boss ? 5 : 2 + Math.random() * 8; if (!G.bsmInObs(x, y, r.obs, E.h[0]) && !G.bsmPush(x, y, E.r, r.obs, E.h[0]).some((v, j) => Math.abs(v - (j ? y : x)) > 1e-6)) break; } }
  const e = { id: ++r.nid, k, x, y, hp, max: hp, cd: Date.now() + 900, shotAt: Date.now() + 1200 + Math.random() * 1500, ph: Math.random() * 6, fa: 0, side: Math.random() < 0.5 ? -1 : 1, el: elite ? 1 : 0 };
  r.ents.push(e); return e;
}
// Boom Bot blast: hurts you (if close and not jumping over it) and every enemy around it; chains into other Boom Bots
function bsmBoom(s, e, now, hits) {
  const r = s.bsm, E = G.ENEMIES[e.k]; if (e.boomed) return; e.boomed = true; e.hp = Math.min(e.hp, 0);
  const R = E.bomb.r; send(s, { t: 'bsmBoom', x: +e.x.toFixed(2), y: +e.y.toFixed(2), r: R });
  for (const o of r.ents) {
    if (o === e || o.hp <= 0 || Math.hypot(o.x - e.x, o.y - e.y) > R + G.ENEMIES[o.k].r) continue;
    const dmg = o.max * (G.ENEMIES[o.k].boss ? 0.04 : 0.45); o.hp -= dmg; const dead = o.hp <= 0;
    let sc = 0; if (dead) sc = bsmKill(s, o); if (hits) hits.push([o.id, Math.round(dmg), 0, dead ? 1 : 0, 0]); else if (sc) send(s, { t: 'bsmShot', h: [[o.id, Math.round(dmg), 0, 1, 0]], sc: Math.round(sc) });
    if (dead && G.ENEMIES[o.k].bomb) bsmBoom(s, o, now, hits);
  }
  if (Math.hypot(r.x - e.x, r.y - e.y) < R + G.BSM.playerR && (r.z || 0) < 1.4) bsmHurt(s, E.dmg * G.bsmDmgMult(r.depth) * (e.byPlayer ? 0.5 : 1), now);
}
// one grenade step: fly (gravity), blow up on an enemy, cover, a wall, the floor or when the fuse runs out. Returns true when it exploded.
function bsmNadeStep(s, n, dt, now) {
  const r = s.bsm, B = G.BSM, N = G.GUNS.rifle.nade, steps = 3;
  for (let k = 0; k < steps; k++) {
    const h = dt / steps; n.x += n.vx * h; n.y += n.vy * h; n.z += n.vz * h; n.vz -= N.grav * h; n.ttl -= h;
    const hitE = r.ents.find((e) => e.hp > 0 && Math.hypot(e.x - n.x, e.y - n.y) < G.ENEMIES[e.k].r + N.r && n.z < (G.ENEMIES[e.k].fly ? 2.6 : 1.9));
    if (hitE || n.z <= N.r || n.ttl <= 0 || n.x < 0.2 || n.y < 0.2 || n.x > B.W - 0.2 || n.y > B.D - 0.2 || G.bsmInObs(n.x, n.y, r.obs, n.z)) { bsmNadeBoom(s, n, now); return true; }
  }
  return false;
}
function bsmNadeBoom(s, n, now) {
  const r = s.bsm, p = s.p, b = p.bsm, hits = [], booms = []; let gained = 0;
  const x = Math.max(0, Math.min(G.BSM.W, n.x)), y = Math.max(0, Math.min(G.BSM.D, n.y));
  send(s, { t: 'bsmBoom', x: +x.toFixed(2), y: +y.toFixed(2), r: n.R, n: n.id, z: +Math.max(0.2, n.z).toFixed(2) });
  for (const e of r.ents) {
    if (e.hp <= 0) continue; const E = G.ENEMIES[e.k], d = Math.hypot(e.x - x, e.y - y) - E.r; if (d > n.R) continue;
    const c = Math.random() < n.crit, f = 1 - 0.55 * Math.max(0, d) / n.R; let dmg = n.dmg * f * (c ? n.critX : 1) * (1 + 0.05 * G.bestTier(b.kills[e.k]));
    if (E.shield && !e.sb) { e.shp = (e.shp ?? e.max * 0.4) - dmg * 0.5; if (e.shp <= 0) e.sb = 1; dmg *= 0.6; }   /* shields only half-cover a blast (and take a beating) */
    e.hp -= dmg; const dead = e.hp <= 0; if (dead) { gained += bsmKill(s, e); if (E.bomb) { e.byPlayer = true; booms.push(e); } } hits.push([e.id, Math.round(dmg), c ? 1 : 0, dead ? 1 : 0, 0]);
  }
  const ser = r.serial; for (const e of booms) { bsmBoom(s, e, now, hits); if (r.serial !== ser) return; }
  r.ents = r.ents.filter((e) => e.hp > 0);
  if (hits.length) send(s, { t: 'bsmShot', h: hits, sc: Math.round(gained) });
}
function bsmHurt(s, dmg, now) {
  const r = s.bsm, b = s.p.bsm;
  if (s.dodgeUntil > now) { send(s, { t: 'bsmDodge' }); bump(s.p, 'bsmDodges'); return; }
  dmg *= Math.max(0.4, 1 - 0.03 * (b.perks.plating || 0)) * bm(s.p, 'armor');
  r.hp -= dmg; r.lastHit = now; r.hitFloor = true; send(s, { t: 'bsmOuch', d: Math.round(dmg) });
  if (r.hp <= 0) {
    bump(s.p, 'bsmDeaths'); const back = G.bsmCheckpoint(r.depth);
    toast(s, `💀 Knocked out on floor B${r.depth}! Back to checkpoint B${back}. (You keep all your Scrap.)`, 'err');
    r.hp = r.max; send(s, { t: 'bsmDown', depth: r.depth }); bsmStartFloor(s, back);
  }
}
function bsmTick(now) {
  for (const s of sessions.values()) {
    const r = s.bsm; if (!s.inBsm || !r) continue;
    const dt = Math.min(0.25, (now - r.last) / 1000); if (dt < G.BSM.tickMs / 1000 * 0.9) continue; r.last = now;
    const B = G.BSM, b = s.p.bsm, dm = G.bsmDmgMult(r.depth), ser = r.serial;
    if (!r.ents.length && r.waves.length && r.waveAt && now >= r.waveAt) bsmSpawnWave(s);
    const MD = r.mod && G.BSM_MODS[r.mod], spdMod = (MD && MD.spd) || 1;
    for (const e of r.ents) {
      if (e.hp <= 0) continue;
      e.px = e.x; e.py = e.y;
      const E = G.ENEMIES[e.k], dx = r.x - e.x, dy = r.y - e.y, d = Math.hypot(dx, dy) || 0.01, ux = dx / d, uy = dy / d;
      { let da = Math.atan2(ux, uy) - e.fa; da = Math.atan2(Math.sin(da), Math.cos(da)); const tr = (E.turn || 9) * dt; e.fa += Math.max(-tr, Math.min(tr, da)); }
      let mv = 0, sx = 0, sy = 0;
      if (now < e.cd - 600) { /* just spawned */ }
      else if (e.fuse) { /* Boom Bot about to blow: it stops */ }
      else if (E.ranged && d < E.ranged.keep - 1.5) mv = -1;
      else if (!E.ranged || d > E.ranged.keep + 1) mv = d > E.r + B.playerR + 0.15 ? 1 : 0;
      else { sx = -uy * Math.sin(now / 900 + e.ph); sy = ux * Math.sin(now / 900 + e.ph); }
      if (E.fly && mv) { const w = Math.sin(now / 420 + e.ph) * 1.1; sx += -uy * w; sy += ux * w; }   /* drones weave as they dive in */
      if (mv > 0 && G.bsmBlocked(e.x, e.y, r.x, r.y, r.obs, E.h[0] + 0.05)) { sx += -uy * e.side * 1.2; sy += ux * e.side * 1.2; }   /* cover in the way: go around it */
      const sp = E.spd * (1 + Math.min(0.5, r.depth * 0.01)) * spdMod * (e.el ? 0.9 : 1) * dt;
      const ox0 = e.x, oy0 = e.y;
      e.x += (ux * mv + sx * 0.6) * sp; e.y += (uy * mv + sy * 0.6) * sp;
      for (const o of r.ents) { if (o === e || o.hp <= 0) continue; const ox = e.x - o.x, oy = e.y - o.y, od = Math.hypot(ox, oy), min = E.r + G.ENEMIES[o.k].r; if (od > 0 && od < min) { const push = (min - od) * 0.5; e.x += (ox / od) * push; e.y += (oy / od) * push; } }
      [e.x, e.y] = G.bsmPush(e.x, e.y, E.r, r.obs, E.h[0]);
      e.x = Math.max(E.r + 0.5, Math.min(B.W - E.r - 0.5, e.x)); e.y = Math.max(E.r + 0.5, Math.min(B.D - E.r - 0.5, e.y));
      if (mv > 0 && Math.hypot(e.x - ox0, e.y - oy0) < sp * 0.2) { e.stuck = (e.stuck || 0) + dt; if (e.stuck > 0.6) { e.side = -e.side; e.stuck = 0; } } else e.stuck = 0;
      if (E.bomb) {
        if (!e.fuse && d < E.r + B.playerR + 1.1 && now >= e.cd - 600) e.fuse = now + E.bomb.fuse;
        if (e.fuse && now >= e.fuse) { bsmBoom(s, e, now, null); if (r.serial !== ser) break; }
        continue;
      }
      if (d < E.r + B.playerR + 0.35 && now >= e.cd && (r.z || 0) < E.h[1] + 0.7) { e.cd = now + B.contactCd; bsmHurt(s, E.dmg * dm, now); if (r.serial !== ser) break; }
      if (E.ranged && now >= e.shotAt && d < 22) {
        const R = E.ranged; e.shotAt = now + R.every * (0.8 + Math.random() * 0.4);
        const n = R.ring || R.burst || 1, a0 = Math.atan2(uy, ux), bs = R.bs || B.boltSpeed, step = R.ring ? (Math.PI * 2) / n : R.spread || 0.22;
        for (let i = 0; i < n; i++) { const a = a0 + (R.ring ? i * step : n > 1 ? (i - (n - 1) / 2) * step : 0), bx = e.x + Math.cos(a) * E.r, by = e.y + Math.sin(a) * E.r;
          if (G.bsmBlocked(e.x, e.y, bx, by, r.obs, 1.1) || G.bsmInObs(bx, by, r.obs, 1.1)) continue;   /* a big enemy pressed against a pillar must not fire out of its far side */
          r.bolts.push({ x: bx, y: by, vx: Math.cos(a) * bs, vy: Math.sin(a) * bs, dmg: E.dmg * dm * 0.8, ttl: 4, c: R.c || 0 }); }
      }
      if (E.summon && now >= (e.sumAt ||= now + 3000)) {
        e.sumAt = now + E.summon.every; const have = r.ents.filter((o) => o.k === E.summon.k && o.hp > 0).length;
        for (let i = 0; i < Math.min(E.summon.n, E.summon.cap - have); i++) { const a = Math.random() * Math.PI * 2; bsmSpawn(s, E.summon.k, Math.max(1, Math.min(B.W - 1, e.x + Math.cos(a) * 2)), Math.max(1, Math.min(B.D - 1, e.y + Math.sin(a) * 2))); }
      }
    }
    if (r.serial !== ser) continue;   /* knocked out this tick: the floor was rebuilt */
    r.ents = r.ents.filter((e) => e.hp > 0);
    if (r.nades && r.nades.length) { for (let i = r.nades.length - 1; i >= 0; i--) { const n = r.nades[i]; if (bsmNadeStep(s, n, dt, now)) { r.nades.splice(i, 1); if (r.serial !== ser) break; } } if (r.serial !== ser) continue; }
    for (let i = r.bolts.length - 1; i >= 0; i--) {
      /* swept: the bolt travels px,py -> x,y this tick; tall cover (> 1.1 m) on that path stops it, and it can only hit you before the cover */
      const o = r.bolts[i], px = o.x, py = o.y, mx = o.vx * dt, my = o.vy * dt; o.x += mx; o.y += my; o.ttl -= dt;
      let tb = 2; for (const ob of r.obs) if (ob[4] > 1.1) { const h = G.bsmRayBox(px, py, mx, my, ob); if (h && h[0] < tb) tb = h[0]; }
      const L2 = mx * mx + my * my, u = L2 > 0 ? Math.max(0, Math.min(Math.min(1, tb), ((r.x - px) * mx + (r.y - py) * my) / L2)) : 0;
      if (Math.hypot(px + mx * u - r.x, py + my * u - r.y) < B.boltR + B.playerR && (r.z || 0) < 1.1 + B.boltR) { r.bolts.splice(i, 1); bsmHurt(s, o.dmg, now); if (r.serial !== ser) break; continue; }
      if (tb <= 1 || o.ttl <= 0 || o.x < 0 || o.y < 0 || o.x > B.W || o.y > B.D || G.bsmInObs(o.x, o.y, r.obs, 1.1)) r.bolts.splice(i, 1);
    }
    if (r.serial !== ser) continue;
    if (now - (r.lastHit || 0) > B.regenDelay && r.hp < r.max) r.hp = Math.min(r.max, r.hp + (0.6 * (b.perks.regen || 0) + 0.5) * bm(s.p, 'regen') * dt);
    if (!r.clear && !r.ents.length && !r.waves.length) {
      r.clear = true; b.cur = r.depth + 1; bump(s.p, 'bsmFloors'); { const md = G.bsmLv(b, 'medic'); if (md && r.hp > 0) r.hp = Math.min(r.max, r.hp + r.max * 0.1 * md); }   /* Field Medic perk */   /* cleared: come back on the next floor */ bountyProg(s, 'floors'); if (!r.hitFloor) bountyProg(s, 'nohit');
      if (r.depth > b.best) { b.best = r.depth; bumpMax(s.p, 'bsmBest', b.best); if (r.depth % 5 === 0) { giveKey(s.p, 'bsm'); toast(s, `🔩 New record B${r.depth}: +1 Scrap Crate key (open it at the chest)`, 'good'); }
      if (r.depth > 0) toast(s, `🏙️ Basement Mastery: your tower now sells for +${Math.round((G.bsmTowerMult(s.p) - 1) * 100)}% (deepest floor B${b.best})`, 'good'); if (r.depth % 10 === 0) sysChat(`🔫 ${s.p.name} fought down to floor B${r.depth} of the Basement!`, 'rare'); }
      if (b.perks.medic) r.hp = Math.min(r.max, r.hp + r.max * 0.1 * b.perks.medic);
      send(s, { t: 'bsmClear', d: r.depth }); send(s, meState(s));
    }
    if (!r.ents.length && r.waves.length && !r.waveAt) r.waveAt = now + 1200;
    sendRaw(s, JSON.stringify({ t: 'bt', e: r.ents.map((e) => [e.id, ENEMY_IDS.indexOf(e.k), +e.x.toFixed(2), +e.y.toFixed(2), Math.ceil(e.hp), Math.ceil(e.max), +e.fa.toFixed(2), (e.el ? 1 : 0) | (e.fuse ? 2 : 0) | (e.sb ? 4 : 0)]), b: r.bolts.map((o) => [+o.x.toFixed(2), +o.y.toFixed(2), +o.vx.toFixed(1), +o.vy.toFixed(1), o.c || 0]), hp: Math.ceil(r.hp), mx: r.max, sc: Math.floor(b.scrap), xp: Math.floor(b.xp) }));
  }
}
function bsmKill(s, e) {
  const p = s.p, b = p.bsm, r = s.bsm, E = G.ENEMIES[e.k];
  pledgePoints(p, MODE_PTS.kill * E.xp * (1 + (r ? r.depth : 1) * 0.02), 'bsm');
  const before = G.bestTier(b.kills[e.k]); b.kills[e.k] = (b.kills[e.k] || 0) + 1; const after = G.bestTier(b.kills[e.k]);
  const MD = r.mod && G.BSM_MODS[r.mod], scrap = (event && event.type === 'scrapstorm' ? 2 : 1) * bm(p, 'scrap') * E.scrap * G.bsmScrapMult(r.depth) * (1 + 0.1 * (b.perks.scavenger || 0)) * (1 + 0.1 * G.bsmLv(b, 'scav')) * (1 + 0.05 * after) * ((MD && MD.scrap) || 1) * (e.el ? 6 : 1);
  if (e.el) { bump(p, 'bsmElites'); if (Math.random() < 0.08 * (1 + 0.25 * G.bsmLv(b, 'magnet'))) { giveKey(p, 'bsm'); send(s, { t: 'bsmKey' }); } else send(s, { t: 'bsmElite' }); }
  if (b.perks.leech) r.hp = Math.min(r.max, r.hp + r.max * 0.015 * b.perks.leech);
  if (!E.boss && Math.random() < 0.004 * (1 + 0.25 * G.bsmLv(b, 'magnet'))) { giveKey(p, 'bsm'); send(s, { t: 'bsmKey' }); }
  b.scrap += scrap; b.earned += scrap; b.xp += E.xp * (1 + r.depth * 0.06) * bm(p, 'cxp');
  bump(p, 'bsmKills'); bump(p, 'bsmScrap', scrap); bountyProg(s, 'kill', e.k); bountyProg(s, 'scrap', null, scrap);
  if (E.boss) { bump(p, 'bsmWardens'); bountyProg(s, 'warden'); giveKey(p, 'bsm'); const core = r.depth > (b.coreAt || 0); if (core) { b.coreAt = r.depth; b.cores = (b.cores || 0) + 1; }
    toast(s, `${E.icon} ${E.name} down on B${r.depth}! +1 🔩 Scrap Crate key${core ? ' and +1 🔥 Boss Core (Perks, K → Basement)' : ''}`, 'good');
    const wp = core && G.WONDER_PARTS.find((w) => w.d === r.depth);
    if (wp) { const have = G.wonderParts(b).length, all = have >= G.WONDER_PARTS.length; setTimeout(() => toast(s, `${wp.icon} Wonder part found: ${wp.name} (${have}/${G.WONDER_PARTS.length})${all ? '! Build the 🌩️ Storm Coil in the Armory.' : '. Keep going for the rest of the Storm Coil.'}`, 'good'), 1800); } }
  if (after > before) { const pay = G.bestReward(after); b.scrap += pay; b.earned += pay; toast(s, `📖 Bestiary: ${E.name} tier ${after}! +5% damage and Scrap against them, +🔩 ${G.fmt(pay)}`, 'good'); }
  return scrap;
}
const bsmHandlers = {
  enterBsm(s) {
    if (s.inBsm) return; if (s.inMine) mineHandlers.leaveMine(s);
    const b = s.p.bsm; s.inBsm = true; s.inMine = true; s.view = null; leaveWorldGrid(s); s.chunk = null;
    const max = G.bsmMaxHp(b); s.bsm = { nid: 0, nades: [], hp: max, max, last: Date.now(), lastShot: 0, lastMove: Date.now(), lastHit: 0 };
    bump(s.p, 'bsmVisits'); bsmStartFloor(s, Math.max(1, Math.min(b.cur || 1, G.bsmMaxFloor(b))));
  },
  leaveBsm(s) {
    if (!s.inBsm) return; s.inBsm = false; s.inMine = false; s.bsm = null;
    const sp = homeSpawn(s.p); s.f = 0; s.towerId = null; send(s, { t: 'tp', x: sp.x, y: sp.y, f: 0, leftMine: true }); s.chunk = null; setPos(s, sp.x, sp.y); send(s, meState(s));
  },
  bsmMove(s, m) {
    const r = s.bsm; if (!s.inBsm || !r) return; const x = +m.x, y = +m.y; if (!isFinite(x) || !isFinite(y)) return;
    const z = +m.z; r.z = isFinite(z) ? Math.max(0, Math.min(4.5, z)) : 0;
    const now = Date.now(), dt = Math.min(1, (now - r.lastMove) / 1000); r.lastMove = now; const B = G.BSM;
    if (Math.hypot(x - r.x, y - r.y) > G.bsmSpeed(s.p.bsm) * 1.3 * B.slideMult * Math.max(dt, 0.1) * 1.6 + 0.6 + (s.dashUntil > now ? G.BOSS.dodgeDist : 0)) return send(s, { t: 'bsmPos', x: r.x, y: r.y });
    r.x = Math.max(B.playerR, Math.min(B.W - B.playerR, x)); r.y = Math.max(B.playerR, Math.min(B.D - B.playerR, y));
    if (r.hold && Math.hypot(r.x - G.BSM.spawn[0], r.y - G.BSM.spawn[1]) > 2.2) bsmRelease(s);
  },
  shoot(s, m) {
    const r = s.bsm; if (!s.inBsm || !r) return; const p = s.p, b = p.bsm, id = b.gun, Gn = G.GUNS[id], now = Date.now(), yaw = +m.yaw, pitch = isFinite(+m.pitch) ? +m.pitch : 0;
    if (!Gn || b.guns[id] === undefined || !isFinite(yaw)) return;
    if (r.hold) bsmRelease(s);
    let spin = 0; if (Gn.rateMax) { const gap = (now - r.lastShot) / 1000; spin = r.spinGun === id ? Math.max(0, (r.spin || 0) - Math.max(0, gap - 0.35) * 1.4) : 0; }
    if (now - r.lastShot < (1000 / G.gunRate(id, b.guns[id], spin)) * G.BSM.shotLeeway) return;
    if (Gn.rateMax) { r.spin = Math.min(1, spin + G.gunSpinUp(id, b.guns[id]) * Math.min(0.35, (now - r.lastShot) / 1000)); r.spinGun = id; }
    r.lastShot = now; bump(p, 'bsmShots');
    const base = G.gunDmg(id, b.guns[id]) * G.bsmDmgBonus(b) * bm(p, 'dmg'), crit = G.bsmCrit(b.guns[id], id) + 0.015 * G.bsmLv(b, 'eye'), critX = G.bsmCritMult(b), hits = []; let gained = 0;
    const booms = [];
    const deal = (e, dmg, c, sx, sy) => {
      if (e.hp <= 0) return; const E = G.ENEMIES[e.k]; let blk = 0; dmg *= 1 + 0.05 * G.bestTier(b.kills[e.k]);
      if (E.shield && sx !== undefined) { const vx = sx - e.x, vy = sy - e.y, l = Math.hypot(vx, vy) || 1; if (!e.sb && (Math.sin(e.fa) * vx + Math.cos(e.fa) * vy) / l > 0.5) { e.shp = (e.shp ?? e.max * 0.4) - dmg; if (e.shp <= 0) { e.sb = 1; bump(p, 'shieldsBroken'); } dmg *= E.shield; blk = 1; c = false; } }   /* shields break after soaking 40% of max HP */
      e.hp -= dmg; const dead = e.hp <= 0; if (dead) { gained += bsmKill(s, e); if (E.bomb) { e.byPlayer = true; booms.push(e); } } hits.push([e.id, Math.round(dmg), c ? 1 : 0, dead ? 1 : 0, blk]);
    };
    // where you shot from: your own position (it runs a moment ahead of ours), if it's close to what we know
    const cx = +m.x, cy = +m.y, near = isFinite(cx) && isFinite(cy) && Math.hypot(cx - r.x, cy - r.y) < 1.6, ox = near ? cx : r.x, oy = near ? cy : r.y;
    // the exact pellet directions you fired (must sit inside the gun's spread), or random ones
    const SP = G.gunSpread(id, b.guns[id]);
    const dirs = Array.isArray(m.d) ? m.d.slice(0, Gn.pellets).filter((d) => Array.isArray(d) && isFinite(+d[0]) && isFinite(+d[1]) && Math.abs(Math.atan2(Math.sin(+d[0] - yaw), Math.cos(+d[0] - yaw))) <= SP * 1.05 + 1e-3 && Math.abs(+d[1] - pitch) <= SP * 1.05 + 1e-3) : [];
    while (dirs.length < Gn.pellets) dirs.push([yaw + (Math.random() - 0.5) * 2 * SP, pitch + (Math.random() - 0.5) * 2 * SP]);
    if (Gn.nade) {   /* Boom Tube: a real grenade, simulated in bsmTick */
      const N = Gn.nade, [a, pt] = dirs[0], hs = N.speed * Math.cos(pt); r.nades = r.nades || [];
      if (r.nades.length < 8) r.nades.push({ id: (m.nid | 0) || ++r.nid, x: ox, y: oy, z: G.BSM_EYE + (r.z || 0) - 0.15, vx: -Math.sin(a) * hs, vy: -Math.cos(a) * hs, vz: N.speed * Math.sin(pt) + N.speed * N.lift, ttl: N.fuse, dmg: base, crit, critX, R: G.gunBlast(id, b.guns[id]) });
      return;
    }
    for (const [a, pt] of dirs) {
      const ray = G.bsmRay(ox, oy, +a, +pt, r.ents.filter((e) => e.hp > 0), Gn.range, G.BSM_EYE + (r.z || 0), Gn.rail ? null : r.obs);
      ray.hits.slice(0, Gn.pierce).forEach(([t, e], k) => {
        const fm = 1;
        const c = Math.random() < crit; deal(e, base * (c ? critX : 1) * (Gn.rail ? 1 + 0.3 * k : 1) * G.gunRangeMult(Gn, t) * fm, c, Gn.rail ? undefined : ox, Gn.rail ? undefined : oy);
        if (Gn.splash) { const ix = ox + ray.dx * t, iy = oy + ray.dy * t; const SR = G.gunSplash(id, b.guns[id]); for (const o of r.ents) if (o !== e && Math.hypot(o.x - ix, o.y - iy) < SR) deal(o, base * 0.5, false); }
        if (Gn.chain) {   /* 🌩️ Storm Coil: the bolt jumps to the closest enemy it hasn't hit yet, weaker each time */
          const done = new Set([e]); let from = e, dmg = base;
          for (let j = 0; j < G.gunChain(id, b.guns[id]); j++) {
            let nx = null, nd = Gn.chain.r; for (const o of r.ents) { if (o.hp <= 0 || done.has(o)) continue; const dd = Math.hypot(o.x - from.x, o.y - from.y); if (dd < nd) { nd = dd; nx = o; } }
            if (!nx) break; done.add(nx); dmg *= Gn.chain.fall; const cc = Math.random() < crit; deal(nx, dmg * (cc ? critX : 1), cc, from.x, from.y); from = nx;
          }
        }
      });
    }
    const ser = r.serial; for (const e of booms) { bsmBoom(s, e, now, hits); if (r.serial !== ser) return; }
    r.ents = r.ents.filter((e) => e.hp > 0);
    if (hits.length) send(s, { t: 'bsmShot', h: hits, sc: Math.round(gained) });
  },
  bsmDescend(s) {
    const r = s.bsm; if (!s.inBsm || !r || !r.clear) return;
    if (Math.hypot(r.x - G.BSM.hatch[0], r.y - G.BSM.hatch[1]) > 3) return err(s, 'Walk onto the hatch first.');
    bsmStartFloor(s, r.depth + 1);
  },
  // Floor picker: any floor from B1 to one past your best
  bsmGoto(s, m) {   /* only your saved floor or an unlocked checkpoint (B1, B6, B11…) */
    const b = s.p.bsm, d = m.d | 0; if (d < 1 || d > G.bsmMaxFloor(b) || (d !== (b.cur || 1) && d !== G.bsmCheckpoint(d))) return err(s, 'Pick your saved floor or an unlocked checkpoint.');
    if (s.inBsm && s.bsm) bsmStartFloor(s, d); else { b.cur = d; send(s, meState(s)); }
  },
  bsmGun(s, m) { const b = s.p.bsm; if (!G.GUNS[m.id] || b.guns[m.id] === undefined) return; b.gun = m.id; send(s, meState(s)); },
  bsmBuyGun(s, m) {
    const b = s.p.bsm, Gn = G.GUNS[m.id]; if (!Gn || b.guns[m.id] !== undefined) return;
    if (Gn.wonder && G.wonderParts(b).length < G.WONDER_PARTS.length) return err(s, `${Gn.name} needs all ${G.WONDER_PARTS.length} parts: beat the Wardens on B10, B20 and B30.`);
    if (b.best < Gn.depth) return err(s, `Reach floor B${Gn.depth} first.`); if (b.scrap < Gn.unlock) return err(s, 'Not enough Scrap.');
    b.scrap -= Gn.unlock; b.guns[m.id] = { d: 0, r: 0, c: 0 }; b.gun = m.id; bump(s.p, 'bsmGuns'); toast(s, `${Gn.icon} ${Gn.name} unlocked and equipped! (Q / E switch guns)`, 'good'); send(s, meState(s));
  },
  bsmUpGun(s, m) {
    const b = s.p.bsm, Gn = G.GUNS[m.id], mod = G.GUN_MODS[m.mod] ? m.mod : 'd'; if (!Gn || b.guns[m.id] === undefined) return;
    const L = G.gunLv(b.guns[m.id]), lv = L[mod]; if (lv >= G.GUN_MODS[mod].max) return err(s, 'Maxed out.');
    const c = G.modCost(m.id, mod, lv); if (b.scrap < c) return err(s, 'Not enough Scrap.');
    b.scrap -= c; L[mod] = lv + 1; b.guns[m.id] = L; bump(s.p, 'bsmUpgrades'); send(s, meState(s));
  },
  bsmPerk(s, m) {
    const b = s.p.bsm, P = G.PERKS[m.k]; if (!P) return; const lv = b.perks[m.k] || 0;
    if (lv >= P.max) return err(s, 'Maxed out.'); const c = G.perkCost(m.k, lv); if (b.scrap < c) return err(s, 'Not enough Scrap.');
    b.scrap -= c; b.perks[m.k] = lv + 1; bump(s.p, 'bsmUpgrades');
    if (s.bsm && m.k === 'vitality') { const mx = G.bsmMaxHp(b); s.bsm.hp += mx - s.bsm.max; s.bsm.max = mx; }
    send(s, meState(s));
  },
};
const handlers = {
  ...mineHandlers,
  ...bsmHandlers,
  ...ranch.handlers,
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
    const sp = G.walkSpeed * G.SPRINT * haulSpeed(s);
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
    p.cash -= cost; p.machines.push(...parts); p.plotPicked = true; bump(p, 'linesBought'); bump(p, 'cashSpent', cost);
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
      p.cash -= cost; spent += cost; p.machines.push(...parts); used.add(slot); n++; bump(p, 'linesBought'); bump(p, 'cashSpent', cost);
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
  upgradeDropper(s, m) { handlers.upgrade(s, m); },
  // 🎰 Casino: { g: 'slots' | 'wheel' | 'coin' | 'free', bet, pick } -> casinoRes (the client plays the animation, then shows the result)
  casino(s, m) {
    const p = s.p, C = G.CASINO, now = Date.now(), game = m && m.g;
    if (game === 'crashOut') return casinoCrashOut(s);
    if (game === 'bj') return casinoBj(s, m);
    if (!['slots', 'wheel', 'coin', 'free', 'roulette', 'crash'].includes(game)) return;
    if (now - (s.casAt || 0) < C.gapMs) return; s.casAt = now;
    if (game === 'free') {
      const d = today(); if (p.casFree === d) return err(s, "🎡 You already took today's free spin. Come back tomorrow!");
      p.casFree = d; const tot = C.free.reduce((a, f) => a + f[2], 0); let x = Math.random() * tot, pick = C.free[0]; for (const f of C.free) { x -= f[2]; if (x < 0) { pick = f; break; } }
      let label = pick[0];
      if (pick[1] === 'key_c') giveKey(p, 'common'); else if (pick[1] === 'key_r') giveKey(p, 'rare'); else if (pick[1] === 'key_l') giveKey(p, 'legendary');
      else if (pick[1] === 'cash') { const c = Math.round(rewardCash(p, 200 + p.level * 30, 120)); gain(p, c, s); label = `🎰 $${G.fmt(c)}`; }
      else { const ids = Object.keys(G.BOOSTS).filter((k) => G.BOOSTS[k].zone === 'tower'), id = ids[Math.floor(Math.random() * ids.length)]; label = '🚀 ' + addBoost(p, id, G.BOOSTS[id].mins); }
      bump(p, 'casinoFree'); send(s, { t: 'casinoRes', g: 'free', seg: C.free.indexOf(pick), label });
      return setTimeout(() => { if (!s.cleaned) send(s, meState(s)); }, C.wheel.ms);
    }
    const bet = Math.floor(+m.bet); if (!(bet >= C.minBet)) return err(s, `The smallest bet is $${C.minBet}.`);
    if (bet > G.casinoMaxBet(p.cash)) return err(s, `You can bet at most 25% of your cash ($${G.fmt(G.casinoMaxBet(p.cash))}).`);
    if (game === 'crash') {   /* the round runs on the server clock; cash out with crashOut before it crashes */
      if (s.crash) return err(s, '📈 You already have a Crash round running.');
      const u = Math.random(), point = Math.min(C.crash.max, Math.max(1, Math.floor((C.crash.edge / (1 - u)) * 100) / 100));
      p.cash -= bet; bump(p, 'casinoBets'); bump(p, 'casinoWagered', bet);
      const ms = (Math.log(point) / C.crash.k) * 1000; s.crash = { bet, at: now, point, timer: setTimeout(() => { const c = s.crash; if (!c || s.cleaned) return; s.crash = null; bump(p, 'casinoLost', c.bet); send(s, { t: 'casinoRes', g: 'crash', bet: c.bet, point: c.point, win: 0, mult: 0 }); send(s, meState(s)); }, ms) };
      send(s, { t: 'crashGo', bet }); send(s, meState(s)); return;
    }
    let mult = 0; const res = { t: 'casinoRes', g: game, bet };
    if (game === 'slots') {
      const S = C.slots, tot = S.sym.reduce((a, q) => a + q[1], 0), roll = () => { let x = Math.random() * tot; for (const q of S.sym) { x -= q[1]; if (x < 0) return q[0]; } return S.sym[0][0]; };
      const r = [roll(), roll(), roll()], ch = r.filter((x) => x === '🍒').length; res.reels = r;
      mult = r[0] === r[1] && r[1] === r[2] ? S.three[r[0]] : ch === 2 ? S.twoCherry : ch === 1 ? S.oneCherry : 0;
    } else if (game === 'wheel') { const i = Math.floor(Math.random() * C.wheel.segs.length); res.seg = i; mult = C.wheel.segs[i]; }
    else if (game === 'roulette') { const pick = { type: String((m.pick && m.pick.type) || ''), n: Math.max(0, Math.min(36, (m.pick && m.pick.n) | 0)) }; if (!['num', 'red', 'black', 'odd', 'even', 'low', 'high', 'd1', 'd2', 'd3'].includes(pick.type)) return err(s, 'Pick a roulette bet first.'); const n = Math.floor(Math.random() * 37); res.n = n; res.pick = pick; mult = G.rouletteWin(pick, n); }
    else { const call = m.pick === 'tails' ? 'tails' : 'heads', flip = Math.random() < 0.5 ? 'heads' : 'tails'; res.flip = flip; res.call = call; mult = flip === call ? C.coin.pay : 0; }
    const win = Math.floor(bet * mult); p.cash = p.cash - bet + win; res.mult = mult; res.win = win;
    bump(p, 'casinoBets'); bump(p, 'casinoWagered', bet); if (win > bet) bump(p, 'casinoWon', win - bet); else bump(p, 'casinoLost', bet - win);
    if (game === 'slots' && mult >= 100) { bump(p, 'casinoJackpots'); setTimeout(() => sysChat(`🎰 ${p.name} hit ${res.reels.join('')} on the slots: $${G.fmt(win)}!`, 'rare'), C.slots.ms); }
    send(s, res); setTimeout(() => { if (!s.cleaned) send(s, meState(s)); }, C[game].ms);
  },
  // 🧗 reached the top of the Sky Climb (server checks you stand on the top platform; one reward per day)
  pkTop(s, m) {
    const p = s.p, T = G.PARKOUR.top; if (s.inMine || s.f || dist(s.x, s.y, T.x, T.y) > Math.max(T.sx, T.sy) || !(s.pz >= T.h - 0.3)) return;
    let tm = '';   /* ⏱️ a run from the start pad without checkpoint jumps is timed; the best one is kept */
    { const ms = Math.round(+(m && m.ms)); if (!s.pkAssist && isFinite(ms) && ms >= 20000 && ms < 3600000) { const best = !p.pkBest || ms < p.pkBest; if (best) p.pkBest = ms; tm = ` ⏱️ ${(ms / 1000).toFixed(1)} s${best ? ' (new best!)' : ` (best ${(p.pkBest / 1000).toFixed(1)} s)`}.`; } }
    const d = today(); if (p.pkDay === d) return toast(s, `🧗 Top again!${tm} Today's reward is already taken: come back tomorrow.`, tm ? 'good' : 'info');
    p.pkDay = d; bump(p, 'skyClimbs'); giveKey(p, 'rare'); const cash = rewardCash(p, 200 * p.level, 600); gain(p, cash, s); gainXP(p, G.xpForLevel(p.level) * 0.5, s);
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
      const q = findMachine(p, m); if (!q || q.k !== 'belt') return;
      if (!remoteOk(s, q.f || 0)) return err(s, REMOTE_ERR);
      const F = G.footOf(p.home), sl = G.slotAt(F, q.x, q.y);
      list = sl ? p.machines.filter((o) => o.k === 'belt' && (o.f || 0) === (q.f || 0) && (G.slotAt(F, o.x, o.y) || {}).slot === sl.slot) : [q];
    } else if (!list) {   /* slot / floor already picked their machines above */
      const floor = typeof m.f === 'number' ? m.f | 0 : null;
      list = p.machines.filter((q) => G.canUpgrade(q.k) && (m.scope === 'all' || q.k === m.k) && (floor === null || (q.f || 0) === floor));
    }
    if (!list.length) return;
    p.plotPicked = true;
    const r = upgradeMachines(p, list, m.max ? 99 : 1); syncBelts(p);
    if (!r.levels) return err(s, list.every((q) => G.levelOf(q) >= G.maxLevel(q.k)) ? 'Everything there is already maxed!' : 'Not enough cash for the next upgrade.');
    baseChanged(p, p.claims); send(s, meState(s)); sfxTo(s, 'upgrade');
    toast(s, `⬆️ ${r.levels} upgrade${r.levels > 1 ? 's' : ''} on ${r.machines} machine${r.machines > 1 ? 's' : ''} for $${G.fmt(r.spent)}${r.left ? ` · ${r.left} can still go higher` : ' · all maxed!'}`, 'good');
  },
  // { n }: build up to n floors (as many as you can afford), within this floor set
  buildFloor(s, m) {
    const p = s.p; p.plotPicked = true;
    const cap = G.maxFloorsFor(p.asc), want = Math.max(1, Math.min(50, (m && m.n) | 0 || 1));
    if (p.floors >= cap) return err(s, p.asc >= G.TOWER.MAX_ASC ? 'Your tower is as tall as it gets!' : `Floor set complete! Ascend from the Tower panel (V): your next run goes up to ${G.maxFloorsFor(p.asc + 1)} floors.`);
    let built = 0, spent = 0;
    while (built < 1 && p.floors < cap) { const c = floorPrice(p, p.floors); if (p.cash < c) break; p.cash -= c; spent += c; p.floors++; built++; } bump(p, 'floorsBuilt', built); bump(p, 'cashSpent', spent);
    if (!built) return err(s, `Floor ${p.floors + 1} costs ${G.fmt(floorPrice(p, p.floors))}.`);
    gainXP(p, G.xpForLevel(p.level) * G.FLOOR_XP * built, s);   /* every floor = 40% of a level, so levels keep coming after an Ascension */
    const newOre = G.oreOfFloor(G.absF(p.asc, p.floors - 1)); if (G.oreOfFloor(G.absF(p.asc, p.floors - 1 - built)) !== newOre) toast(s, `💎 New ore: floor ${p.floors} droppers drop ${G.ITEMS[newOre].name} (${G.fmt(G.orePriceAt(p.asc, p.floors - 1))} each)!`, 'good');
    baseChanged(p, p.claims); send(s, meState(s));
    toast(s, built > 1 ? `🏗️ Built ${built} floors for $${G.fmt(spent)}. Your tower is ${p.floors} floors tall!` : `🏗️ Floor ${p.floors} is built! Take the elevator up and fill it with machines.`, 'good');
    if (p.floors === cap) sysChat(`🏙️ ${p.name} topped out floor set ${p.asc + 1}: a ${p.floors}-floor skyscraper!`, 'rare');
  },
  // Ascend: once a floor set is full, reset cash and machines, keep every floor, sell for +50% more forever,
  // unlock the next 50 floors and that set's ores.
  ascend(s) {
    const p = s.p, cap = G.maxFloorsFor(p.asc);   /* runs grow: 50, 100, 150... floors */
    if (p.asc >= G.TOWER.MAX_ASC) return err(s, 'You have reached the final ascension!');
    if (p.floors < cap) return err(s, `Build all ${cap} floors first (${cap - p.floors} to go).`);
    if (s.inMine) return err(s, 'Leave the mine first.');
    const stars = G.ascendStars(p.asc); p.stars += stars; bump(p, 'ascensions'); bump(p, 'starsEarned', stars);
    p.asc++; p.cash = 500; p.floors = 1;   // back to the first floor, with the next set's ores
    p.machines = []; starterLayout(p); p.rates = { exp: {}, imp: {} };
    baseChanged(p, p.claims);
    const sp = homeSpawn(p); tpTo(s, sp.x, sp.y, 0);
    send(s, meState(s));
    const set = G.ERA_SETS[p.asc];
    toast(s, `⭐ Ascended to ${set.name}! Everything sells for +${Math.round((G.ascSellMult(p.asc) - 1) * 100)}%, your tower starts again at floor 1 with richer ores and this run goes up to ${cap + G.TOWER.SET} floors, and you earned ⭐ ${stars} Prestige Stars. A free starter line waits on floor ${starterFloor(p) + 1}.`, 'good');
    sysChat(`⭐ ${p.name} ascended their tower to ${set.name} (ascension ${p.asc})!`, 'rare');
  },

  // Tower Core: collect the offline vault, or pull the Overdrive lever. You must stand next to your own Core.
  coreCollect(s) {
    const p = s.p; if (!atCore(s)) return err(s, 'Walk up to the Tower Core in the middle of your ground floor.');
    const v = Math.floor(p.vault || 0); if (v <= 0) return err(s, 'The vault is empty. It fills up while you are away.');
    p.vault = 0; p.cash += v; bump(p, 'vaultCollects'); bump(p, 'vaultCash', v); send(s, meState(s)); sfxTo(s, 'cash');
    const c = G.vaultOf(p.home); send(s, { t: 'fx', kind: 'collect', x: c.cx, y: c.cy, text: `+$${G.fmt(v)}` });
    toast(s, `💰 Collected $${G.fmt(v)} from your Tower Core!`, 'good');
  },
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
  pledge(s, m) {
    if (!W.works[m.work]) return; s.p.pledge = m.work; s.p.pledgeChosen = true; const def = G.WORKS.find((w) => w.id === m.work);
    send(s, meState(s)); toast(s, `${def.icon} Your tower now builds ${def.name}. Use the slider to choose how much of your profit goes to it.`, 'good');
  },
  // Prestige Shop: spend ⭐ Stars on permanent perks
  buyPerk(s, m) {
    const p = s.p, def = G.PRESTIGE_SHOP.find((d) => d.id === m.id); if (!def) return;
    const lv = G.shopLv(p, def.id); if (lv >= def.max) return err(s, 'Already maxed!');
    const cost = def.cost(lv); if ((p.stars || 0) < cost) return err(s, `${def.name} costs ⭐ ${cost}. You have ⭐ ${p.stars || 0}.`);
    p.stars -= cost; p.shop[def.id] = lv + 1;
    baseChanged(p, p.claims); send(s, meState(s)); sfxTo(s, 'upgrade');
    toast(s, `${def.icon} ${def.name}${def.max > 1 ? ` level ${lv + 1}` : ''} unlocked!`, 'good');
  },
  travel(s, m) {
    if (s.inMine) return;
    if (s.p.ranch && s.p.ranch.farm && ranch.F.countOf(s.p.ranch.farm.cargo) > 0) return err(s, '🚚 You can\'t fast travel with a load. Drive it to the 🎪 Capital market (or unload it at your farm).');
    let x, y;
    if (m.to === 'home') ({ x, y } = homeSpawn(s.p));
    else { if ((m.to | 0) !== 0) return; ({ x, y } = G.hubSites(0, 0).spawn); }   /* the Capital is the only hub now */
    tpTo(s, x, y, 0);
  },
  openCrate(s, m) {
    const p = s.p, kind = m.kind; if (!G.CRATES[kind] || G.CRATES[kind].closed) return;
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
  buyTowerCos(s, m) { return handlers.claimCos(s, m); },
  buyTowerCosOld(s, m) {
    const p = s.p, c = G.COS[m && m.id]; if (!c || !c.shop) return;
    if (p.tcos.own.includes(c.id)) return err(s, 'You already own that.');
    const gate = G.cosGate(c); if (G.climbOf(p) < gate) return err(s, `${c.name} unlocks at ${G.gateText(gate)}.`);
    const cur = G.cosCurrency(c), price = G.cosPrice(c);
    if (cur === 'cash') { if (p.cash < price) return err(s, `${c.name} costs $${G.fmt(price)}.`); p.cash -= price; }
    else if (cur === 'shards') { if ((p.mine.shards || 0) < price) return err(s, `${c.name} costs 💠 ${G.fmt(price)} Shards.`); p.mine.shards -= price; }
    else { if ((p.stars || 0) < price) return err(s, `${c.name} costs ⭐ ${price} Prestige Stars.`); p.stars -= price; }
    p.tcos.own.push(c.id); p.tcos.eq[c.slot] = c.id; bump(p, 'towerCosBought'); if (cur === 'cash') bump(p, 'cashSpent', price); else if (cur === 'shards') bump(p, 'shardsSpent', price); else bump(p, 'starsSpent', price); if (p.home) pushChunk(G.ck(p.home[0], p.home[1]));
    send(s, meState(s)); sfxTo(s, 'upgrade'); toast(s, `${G.SLOT_INFO[c.slot][0]} ${c.name} is on your tower!`, 'good');
  },
  // per-line income ([floor, slot, $/s, ore/s]) for the Stats tab and the Lines panel; only sent when asked for
  lineIncome(s) { const sim = sims.get(s.p.id); if (!sim) return; send(s, { t: 'lineIncome', lines: sim.lines.map((L) => [L.f, L.slot, +(L.ips || 0).toPrecision(4), +Math.min(L.rate, L.cap).toFixed(2)]) }); },
  look(s, m) { const p = db.players[m && m.id]; if (p) send(s, { t: 'look', id: p.id, v: p.cos.v || 1, look: lookOf(p) }); },
  guildList(s) {
    const list = Object.values(W.guilds).map((g) => ({ id: g.id, name: g.name, tag: g.tag, members: g.members.length, net: g.members.reduce((a, id) => a + (db.players[id] ? netWorth(db.players[id]) : 0), 0), online: g.members.filter((id) => sessions.has(id)).length }))
      .sort((a, b) => b.net - a.net).slice(0, 50);
    const mine = s.p.guild && W.guilds[s.p.guild];
    send(s, { t: 'guilds', list, members: mine ? mine.members.map((id) => ({ n: db.players[id]?.name, lv: db.players[id]?.level, on: sessions.has(id), net: netWorth(db.players[id] || { cash: 0 }) })) : [] });
  },
  guildCreate(s, m) {
    const p = s.p; if (p.guild) return err(s, 'Leave your current guild first.');
    const name = typeof m.name === 'string' ? m.name.replace(/[^\w \-']/g, '').trim().slice(0, 20) : '', tag = typeof m.tag === 'string' ? m.tag.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) : '';
    if (name.length < 3) return err(s, 'Guild name needs at least 3 characters.');
    if (tag.length < 2) return err(s, 'Guild tag needs 2–4 letters or numbers.');
    if (Object.values(W.guilds).some((g) => g.tag === tag || g.name.toLowerCase() === name.toLowerCase())) return err(s, 'That name or tag is taken.');
    if (p.cash < G.GUILD.cost) return err(s, `Founding a guild costs $${G.fmt(G.GUILD.cost)}.`);
    p.cash -= G.GUILD.cost;
    const id = crypto.randomUUID(); W.guilds[id] = { id, name, tag, leader: p.id, members: [p.id], created: Date.now() }; p.guild = id;
    sysChat(`🛡️ ${p.name} founded the guild [${tag}] ${name}!`, 'rare'); send(s, meState(s)); handlers.guildList(s);
  },
  guildJoin(s, m) {
    const p = s.p, g = W.guilds[m.id]; if (!g) return; if (p.guild) return err(s, 'Leave your current guild first.');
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
    const text = String((m && m.text) || '').replace(/\s+/g, ' ').trim().slice(0, 5000);
    if (text.length < 5) return err(s, 'Write a little more so we know what you mean.');
    if (now - (s.fbAt || 0) < 2000) return;   /* no daily cap or cooldown: this only swallows an accidental double-send */
    s.fbAt = now; delete p.fbDay;
    const where = s.inMine ? 'mine' : `floor ${(s.f || 0) + 1}/${p.floors || 1}`;
    const line = `[${new Date(now).toISOString().slice(0, 16).replace('T', ' ')}] [${cat}] ${p.name} (lv ${p.level}, ${where}, mine ${G.RANKS[p.mine.rank]}${p.mine.prestige ? ' P' + p.mine.prestige : ''}, $${G.fmt(p.cash)}): ${text}\n`;
    fs.appendFile(path.join(path.dirname(SAVE_FILE), 'feedback.txt'), line, (e) => { if (e) console.error('feedback write failed', e); });
    send(s, { t: 'feedbackOk' }); toast(s, '💌 Thanks! Your feedback was sent to the developers.', 'good');
  },
  chat(s, m) {
    if (typeof m.text !== 'string') return;
    const text = m.text.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 200); if (!text) return;
    const now = Date.now(); if (now - s.lastChat < 800) return err(s, 'Slow down a little!');
    s.lastChat = now;
    if (/^\/g\s/i.test(text)) {
      const g = W.guilds[s.p.guild]; if (!g) return err(s, 'You are not in a guild.');
      return guildSay(g, text.slice(3).trim(), s.p);
    }
    const g = s.p.guild && W.guilds[s.p.guild];
    const msg = { t: 'chat', from: (g ? `[${g.tag}] ` : '') + s.p.name, color: s.p.color, text, kind: 'player', ts: now };
    chatLog.push(msg); if (chatLog.length > 60) chatLog.shift(); broadcast(msg);
  },
  mapInfo(s, m) {
    // owners for a window of chunks around a point (for the world map)
    const cx = m.cx | 0, cy = m.cy | 0, r = Math.min(24, m.r | 0 || 16), out = [];
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      const id = W.claims[G.ck(x, y)]; if (id) { const p = db.players[id]; out.push([x, y, p.color, p.name, false ? 1 : 0, sessions.has(id) ? 1 : 0]); }
    }
    send(s, { t: 'mapInfo', cx, cy, r, claims: out, districts: W.districts, plot: m.plot ? 1 : 0 });
  },
};

// ===================== Guilds, daily quests, achievements =====================
function guildSay(g, text, from) {
  const d = JSON.stringify({ t: 'chat', from: from ? `🛡️ ${from.name}` : null, color: from ? from.color : null, text: from ? text : `🛡️ [${g.tag}] ${text}`, kind: 'guild', ts: Date.now() });
  for (const id of g.members) { const s = sessions.get(id); if (s) sendRaw(s, d); }
}
function ensureDaily(p) {
  const d = today(); if (p.daily && p.daily.day === d && p.daily.quests.every((q) => G.DAILY_POOL.some((x) => x.id === q.id))) return;
  let seed = [...(p.id + d)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const pool = G.DAILY_POOL.slice().sort(() => rnd() - 0.5).slice(0, 3);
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
      q.done = true; const cash = rewardCash(p, 40 * p.level, 300); gain(p, cash, s); giveKey(p, q.key); gainXP(p, 150 + p.level * 20, s);
      toast(s, `📅 Daily quest done: ${def.text(q.target)}! +$${G.fmt(cash)} and a ${G.CRATES[q.key].name} key`, 'good'); send(s, { t: 'sfx', name: 'quest' }); bump(p, 'dailyDone');
    }
  }
  if (!p.daily.bonus && p.daily.quests.every((q) => q.done)) {   // all three: a bonus
    p.daily.bonus = true; giveKey(p, 'rare'); giveKey(p, 'mine'); giveKey(p, 'daily'); const cash = rewardCash(p, 100 * p.level, 900); gain(p, cash, s);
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
}

// ===================== World Boss =====================
let boss = null, nextBossAt = Date.now() + (process.env.BOSS_SOON ? 4000 : 4 * 60000);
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
    gain(p, cash, s); gainXP(p, 200 + share * 3000, s); p.stats.bossKills++;
    const key = i === 0 ? 'legendary' : i < 3 ? 'rare' : 'common'; giveKey(p, key); giveKey(p, 'titan');
    toast(s, `🤖 Titan defeated! You placed #${i + 1}: +$${G.fmt(cash)}, a ${G.CRATES[key].name} key and a 🤖 Titan Crate key`, 'good');
  });
  const top = ranked.slice(0, 3).map(([id], i) => `${['🥇', '🥈', '🥉'][i]} ${db.players[id]?.name}`).join('  ');
  sysChat(`🤖 The ${G.BOSS.name} has fallen! ${ranked.length} heroes fought. ${top}`, 'event');
  broadcast({ t: 'boss', boss: null, defeated: true });
}
function bossTick(now) {
  if (!boss) { if (now >= nextBossAt && sessions.size > 0) spawnBoss(); return; }
  if (now >= boss.ends) {   /* time's up: the Titan WINS, nobody gets rewards */
    const fought = boss.dmg.size; boss = null; nextBossAt = now + G.BOSS.every[0];
    for (const s of sessions.values()) s.koUntil = 0;
    sysChat(fought ? `🤖 The ${G.BOSS.name} WON! It shrugged off ${fought} fighter${fought > 1 ? 's' : ''} and stomped away. No rewards this time.` : `🤖 The ${G.BOSS.name} stomped off into the wilderness... It'll be back.`, 'event'); broadcast({ t: 'boss', boss: null, lost: fought ? 1 : 0 }); return;
  }
  const dt = Math.min(0.25, (now - boss.last) / 1000); boss.last = now;
  const B = G.BOSS, near = bossSessions().filter((x) => dist(x.s ? 0 : x.x, x.y, boss.x, boss.y) < 34 && !(x.koUntil > now));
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
// 🎰 Crash: cash out at the server's current multiplier (if it hasn't crashed yet)
function casinoCrashOut(s) {
  const c = s.crash, p = s.p; if (!c) return; const mult = G.crashMult(Date.now() - c.at);
  if (mult >= c.point) return;   /* too late: the crash timer settles it */
  clearTimeout(c.timer); s.crash = null; const win = Math.floor(c.bet * mult); p.cash += win; bump(p, 'casinoWon', Math.max(0, win - c.bet)); if (win < c.bet) bump(p, 'casinoLost', c.bet - win);
  if (mult >= 50) sysChat(`📈 ${p.name} cashed out of Crash at x${mult.toFixed(2)}: $${G.fmt(win)}!`, 'rare');
  send(s, { t: 'casinoRes', g: 'crash', bet: c.bet, point: c.point, out: +mult.toFixed(2), win, mult: +mult.toFixed(2) }); send(s, meState(s));
}
// 🃏 Blackjack: { a: 'deal' (bet) | 'hit' | 'stand' | 'double' }; the dealer's hole card stays on the server until the hand ends
const BJ_RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'], BJ_SUITS = ['♠', '♥', '♦', '♣'];
const bjCard = () => BJ_RANKS[Math.floor(Math.random() * 13)] + BJ_SUITS[Math.floor(Math.random() * 4)];
function bjSend(s, extra = {}) { const h = s.bj; if (!h) return; send(s, { t: 'bjState', p: h.p, d: h.done ? h.d : [h.d[0], '??'], pv: G.bjValue(h.p), dv: h.done ? G.bjValue(h.d) : G.bjValue([h.d[0]]), bet: h.bet, done: h.done, canDouble: !h.done && h.p.length === 2, ...extra }); }
function bjFinish(s, result, win) {
  const h = s.bj, p = s.p; h.done = true; p.cash += win; bump(p, 'casinoBets'); bump(p, 'casinoWagered', h.bet); bump(p, 'bjHands');
  if (win > h.bet) bump(p, 'casinoWon', win - h.bet); else if (win < h.bet) bump(p, 'casinoLost', h.bet - win);
  bjSend(s, { result, win }); send(s, meState(s));
}
function casinoBj(s, m) {
  const p = s.p, a = m && m.a, h = s.bj;
  if (a === 'deal') {
    if (h && !h.done) return err(s, '🃏 Finish this hand first.');
    const bet = Math.floor(+m.bet); if (!(bet >= G.CASINO.minBet)) return err(s, `The smallest bet is $${G.CASINO.minBet}.`);
    if (bet > G.casinoMaxBet(p.cash)) return err(s, `You can bet at most 25% of your cash ($${G.fmt(G.casinoMaxBet(p.cash))}).`);
    p.cash -= bet; s.bj = { bet, p: [bjCard(), bjCard()], d: [bjCard(), bjCard()], done: false };
    const pb = G.bjValue(s.bj.p) === 21, db = G.bjValue(s.bj.d) === 21;
    if (pb || db) return bjFinish(s, pb && db ? 'push' : pb ? 'blackjack' : 'dealer blackjack', pb && db ? bet : pb ? Math.floor(bet * G.CASINO.bj.bjPay) : 0);
    send(s, meState(s)); return bjSend(s);
  }
  if (!h || h.done) return;
  if (a === 'double') { if (h.p.length !== 2) return; if (p.cash < h.bet) return err(s, 'Not enough cash to double.'); p.cash -= h.bet; h.bet *= 2; h.p.push(bjCard()); if (G.bjValue(h.p) > 21) return bjFinish(s, 'bust', 0); return bjDealer(s); }
  if (a === 'hit') { h.p.push(bjCard()); const v = G.bjValue(h.p); if (v > 21) return bjFinish(s, 'bust', 0); if (v === 21) return bjDealer(s); return bjSend(s); }
  if (a === 'stand') return bjDealer(s);
}
function bjDealer(s) {
  const h = s.bj; while (G.bjValue(h.d) < 17) h.d.push(bjCard());
  const pv = G.bjValue(h.p), dv = G.bjValue(h.d);
  if (dv > 21 || pv > dv) return bjFinish(s, dv > 21 ? 'dealer bust' : 'win', h.bet * 2);
  if (pv === dv) return bjFinish(s, 'push', h.bet);
  return bjFinish(s, 'lose', 0);
}
function bossMe(s) { send(s, { t: 'bossMe', hp: Math.ceil(s.bhp ?? G.BOSS.hp), max: G.BOSS.hp, ko: s.koUntil > Date.now() ? s.koUntil - Date.now() : 0, sc: s.bScrap || 0 }); }
function bossHurt(s, now, fx, fy, msg, kind) {
  if (s.dodgeUntil > now) { s.bCombo = (s.bCombo || 0) + 3; s.bComboAt = now; bump(s.p, 'perfectDodges'); send(s, { t: 'bossDodge', combo: s.bCombo }); return; }
  s.stunUntil = now + 1000; s.bCombo = 0; bump(s.p, 'bossHitsTaken');
  const B = G.BOSS; s.bhp = (s.bhp ?? B.hp) - (B.hurt[kind] || 25) * (boss && boss.rage ? B.rageHurt : 1); s.lastBHurt = now;
  if (s.bhp <= 0 && boss) {   /* knocked out: benched for 10 s, the Titan heals, you're thrown back to the plaza edge */
    s.bhp = B.hp; s.koUntil = now + B.koMs; s.bScrap = 0; bump(s.p, 'bossKOs'); const heal = Math.round(boss.max * B.koHeal); boss.hp = Math.min(boss.max, boss.hp + heal);
    const sp = G.hubSites(0, 0).spawn; send(s, { t: 'tp', x: sp.x, y: sp.y }); setPos(s, sp.x, sp.y); bossMe(s);
    bossCast({ t: 'bossKO', n: s.p.name, heal }); toast(s, '💀 KNOCKED OUT! The Titan healed. You can fight again in 10 s.', 'err'); send(s, meState(s)); return;
  }
  bossMe(s);
  const d = dist(s.x, s.y, fx, fy), k = d < 0.3 ? 0 : 4 / d, a = Math.random() * Math.PI * 2, nx = s.x + (d < 0.3 ? Math.cos(a) * 4 : (s.x - fx) * k), ny = s.y + (d < 0.3 ? Math.sin(a) * 4 : (s.y - fy) * k);
  if (!solidAt(nx, ny, s, s.f)) { send(s, { t: 'tp', x: nx, y: ny }); setPos(s, nx, ny); }
  toast(s, msg, 'err'); send(s, meState(s));
}

// ===================== World systems =====================
function startEvent() {
  const types = Object.keys(EVENTS).filter((t) => t !== lastEventType), type = types[Math.floor(Math.random() * types.length)]; lastEventType = type;
  event = { type, end: Date.now() + EVENT_LEN };
  const e = eventState(); broadcast({ t: 'event', event: e });
  sysChat(`${e.icon} WORLD EVENT: ${e.name}! ${e.desc}`, 'event');
}

let last = Date.now(), simAcc = 0, secAcc = 0, meAcc = 0, slowAcc = 0, settleAcc = 0, bossAcc = 0;
setInterval(() => {
  const now = Date.now(), dt = Math.min(0.5, (now - last) / 1000); last = now;
  // events
  if (event && now >= event.end) { event = null; meteors = []; nextEventAt = now + EVENT_GAP[0] + Math.random() * (EVENT_GAP[1] - EVENT_GAP[0]); broadcast({ t: 'event', event: null }); }
  else if (!event && now >= nextEventAt && sessions.size > 0) startEvent();
  if (event && (event.type === 'meteor' || event.type === 'keyfall')) {
    meteorTimer -= dt;
    if (meteorTimer <= 0 && meteors.length < 25) { meteorTimer = 1.5; const h = G.hubSites(0, 0).center; meteors.push({ id: meteorUid++, x: h.x - 28 + Math.random() * 56, y: h.y - 28 + Math.random() * 56, born: now }); }
  }
  bossTick(now);
  bsmTick(now);
  ranch.tick(dt); prison.tick(dt);
  bossAcc += dt;
  if (boss && bossAcc >= 0.1) { bossAcc = 0; bossCast({ t: 'boss', boss: { hp: boss.hp, max: boss.max, x: +boss.x.toFixed(2), y: +boss.y.toFixed(2), left: boss.ends - now, fighters: boss.dmg.size, rage: boss.rage ? 1 : 0, daze: boss.daze > now ? 1 : 0, chg: boss.atk && boss.atk.k === 'charge' ? 1 : 0, fx: +boss.fdx.toFixed(2), fy: +boss.fdy.toFixed(2), st: Math.round(boss.stag), sc: boss.scraps.map((c) => [c.id, +c.x.toFixed(1), +c.y.toFixed(1)]) } }); }
  // per-player world logic
  for (const s of sessions.values()) {
    if (s.inMine) continue;
    for (let k = meteors.length - 1; k >= 0; k--) {
      const mt = meteors[k];
      if (now - mt.born > 1200 && dist(s.x, s.y, mt.x, mt.y) < 1.2) {
        if (event && event.type === 'keyfall') { const kind = Math.random() < 0.08 ? 'rare' : Math.random() < 0.3 ? 'mine' : 'common'; meteors.splice(k, 1); giveKey(s.p, kind); bump(s.p, 'keysCaught'); send(s, { t: 'fx', kind: 'pickup', x: mt.x, y: mt.y, text: `+1 ${G.CRATES[kind].icon} ${G.CRATES[kind].name} key` }); send(s, meState(s)); continue; }
        const n = 1 + Math.floor(Math.random() * 3), cash = sellPrice('star_ore', null, s.p) * n * (1 + (s.p.floors || 1) / 10); meteors.splice(k, 1); gain(s.p, cash, s); bump(s.p, 'starOre', n); bump(s.p, 'meteorCash', cash);
        send(s, { t: 'fx', kind: 'pickup', x: mt.x, y: mt.y, text: `+${n} Star Ore: $${G.fmt(cash)}` });
      }
    }
  }
  // factory ticks: every tower, all the time (analytic, see BaseSim). A tower seen for the first time since a restart first
  // catches up on the downtime at the offline rate.
  simAcc += dt;
  if (simAcc >= G.TICK) {
    simAcc -= G.TICK;
    for (const p of Object.values(db.players)) {
      let sim = sims.get(p.id); if (!sim) { settleOffline(p); sims.set(p.id, (sim = new BaseSim(p))); }
      sim.step(G.TICK);
    }
  }
  // world snapshot: nearby players only
  for (const s of sessions.values()) {
    if (s.inMine) continue;
    const near = nearbySessions(s).filter((o) => !o.inMine);
    send(s, { t: 'w', players: near.map((o) => {
      const g = o.p.guild && W.guilds[o.p.guild];
      return { id: o.p.id, n: o.p.name, c: o.p.color, x: +o.x.toFixed(2), y: +o.y.toFixed(2), sn: o.stunUntil > now ? 1 : 0,
        lv: o.p.level, lq: o.p.cos.v || 1, tr: o.p.cos.eq.trail || null, tg: g ? g.tag : null, pk: o.p.pick, f: o.f, jn: o.jumpN || 0, ...(o.pz > 0 ? { pz: +o.pz.toFixed(2) } : {}), ...(o.lookA !== undefined ? { a: +o.lookA.toFixed(2), l: +(o.lookL || 0).toFixed(2) } : {}),
        ...(now - (o.ragAt || 0) < 3000 ? { rg: o.ragSeed, rv: o.ragV } : {}), ...(haulVeh(o) ? { vh: haulVeh(o), cg: Math.min(1, ranch.F.countOf(o.p.ranch.farm.cargo) / ranch.F.vehicleOf(o.p.ranch.farm).cap) } : {}) };
    }),
      meteors: s.chunk && G.parseCk(s.chunk).every((v) => Math.abs(v - 3.5) < 6) ? meteors.map((m) => ({ id: m.id, x: m.x, y: m.y, age: now - m.born })) : [], shields: {} });
  }
  // 1 Hz
  secAcc += dt;
  if (secAcc >= 1) {
    secAcc -= 1;
    for (const s of sessions.values()) {
      const p = s.p; p.playtime += 1; 
      const gm = G.prisonLv(p, 'ghost'); if (gm) { const v = G.rankCost(p.mine.rank, p.mine.prestige) * 0.0004 * gm * G.pmShards(p); p.mine.shards += v; bump(p, 'shardsEarned', v); bump(p, 'ghostShards', v); }   /* 👻 Ghost Miner: idle Shards in every mode */
      if ((s.inMine || gm) && p.playtime % 5 === 0) autoRank(s); bump(p, s.inMine ? 'secMine' : s.f > 0 || s.towerId ? 'secTower' : 'secOutside');
      s.earn[Math.floor(now / 1000 + 1) % 30] = 0;
      const q = G.QUESTS[p.quest];
      if (q && q.check(p)) { const cash = rewardCash(p, q.reward, 120); p.quest++; gain(p, cash, s); gainXP(p, 60 + p.quest * 30, s); toast(s, `✅ Quest complete: +$${G.fmt(cash)}`, 'good'); send(s, meState(s)); }
      checkProgress(s);
    }
    flushPledges(); lineRobot();
    if (worksDirty) { worksDirty = false; broadcast(worksState()); }
  }
  settleAcc += dt;
  if (settleAcc >= 300) settleAcc = 0;
  meAcc += dt;
  if (meAcc >= 0.25) { meAcc = 0; for (const s of sessions.values()) send(s, meState(s)); }
  slowAcc += dt;
  if (slowAcc >= 2) {
    slowAcc = 0;
    broadcast(leaderboard());
    if (event) broadcast({ t: 'event', event: eventState() });
  }
}, 100);

// ===================== WebSocket =====================
const ANYWHERE = { buyBsmPerk: 1, buyPrisonPerk: 1 };
const wss = new WebSocketServer({ server, maxPayload: 4096 });
wss.on('connection', (ws) => {
  let n = 0, windowStart = Date.now();
  ws.on('message', (raw) => {
    const now = Date.now();
    if (now - windowStart > 1000) { windowStart = now; n = 0; }
    if (++n > 90) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'signup' || m.t === 'login' || m.t === 'resume') return onAuth(ws, m).catch((e) => console.error('auth error', e));
    const s = ws.session; if (!s || s.cleaned) return;
    if (m.t === 'logout') { const i = (s.p.tokens || []).indexOf(m.token); if (i >= 0) { s.p.tokens.splice(i, 1); tokens.delete(m.token); } return ws.close(); }
    if (s.inBsm && (m.t === 'travel' || m.t === 'enterMine' || m.t === 'leaveMine')) { bsmHandlers.leaveBsm(s); if (m.t === 'leaveMine') return; }
    if (s.inBsm && mineHandlers[m.t] && !ANYWHERE[m.t]) return;   /* perk shops (Perks menu, K) work from every mode */
    const h = handlers[m.t];
    if (h && COUNT_ACT[m.t]) bump(s.p, COUNT_ACT[m.t]);
    if (h) { try { h(s, m); } catch (e) { console.error('handler error', m.t, e); } }
  });
  ws.on('close', () => { if (ws.session) cleanupSession(ws.session); });
  ws.on('error', () => {});
});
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
