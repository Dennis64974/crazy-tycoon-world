// ⛏️ The Mine (dig-deeper, U10). Server side: every number that matters is decided here. MINE_V2=0 brings the old prison mine back.
// Factory: makeMineV2(ctx) -> { enabled, ensure, view, meView, handlers, tick, startSurge, isMined, markMined, deltaByteSize }
// One Shard purse: p.mineV2.shards is a live, unsaved view of p.mine.shards (like the pad wallet).
// The client only says "I am here" and "I hit this block": positions are checked against the rock and a speed budget.
const MINE = require('./shared/mine.js');

const BITSET_BYTES = Math.ceil(MINE.CELLS_PER_STRATUM / 8); // 2,500 bytes -> ~3,336 chars base64 (< 3.5 KB)
const BITSET_PROMOTE_AT = 450; // Switch sparse index array -> base64 bitset before JSON exceeds ~3 KB

function randomSeed() {
  return ((Math.random() * 0x7fffffff) | 0) + 1;
}

function isInt(n) {
  return typeof n === 'number' && Number.isFinite(n) && Math.floor(n) === n;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function inShaftBounds(x, y, z) {
  return x >= 0 && x < MINE.SHAFT.W && z >= 0 && z < MINE.SHAFT.D && y >= 1 && y < MINE.MAX_ENDLESS_DEPTH;
}

const BITS = new WeakMap();   // entry -> decoded bitset (decoding base64 for every block check was the slow part)
function bitsOf(entry) {
  let c = BITS.get(entry);
  if (!c || c.src !== entry.b64) { const buf = Buffer.alloc(BITSET_BYTES); Buffer.from(entry.b64, 'base64').copy(buf); c = { buf, src: entry.b64 }; BITS.set(entry, c); }
  return c.buf;
}

function isMined(m, x, y, z) {
  if (!m || !m.deltas) return false;
  if (!inShaftBounds(x, y, z)) return false;
  const sIdx = MINE.chunkIndex(y);
  const entry = m.deltas[sIdx];
  if (!entry) return false;
  const idx = MINE.cellIndex(x, y, z);
  if (Array.isArray(entry)) {
    let lo = 0, hi = entry.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const v = entry[mid];
      if (v === idx) return true;
      if (v < idx) lo = mid + 1;
      else hi = mid - 1;
    }
    return false;
  }
  if (entry && typeof entry.b64 === 'string') {
    const buf = bitsOf(entry);
    const byteIdx = idx >>> 3;
    if (byteIdx >= buf.length) return false;
    return (buf[byteIdx] & (1 << (idx & 7))) !== 0;
  }
  return false;
}

function markMined(m, x, y, z) {
  if (!m || !inShaftBounds(x, y, z)) return false;
  if (!m.deltas || typeof m.deltas !== 'object') m.deltas = {};
  const sIdx = MINE.chunkIndex(y);
  const idx = MINE.cellIndex(x, y, z);
  let entry = m.deltas[sIdx];

  if (!entry) {
    m.deltas[sIdx] = [idx];
    return true;
  }

  if (Array.isArray(entry)) {
    let lo = 0, hi = entry.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (entry[mid] < idx) lo = mid + 1;
      else hi = mid;
    }
    if (lo < entry.length && entry[lo] === idx) return false;
    entry.splice(lo, 0, idx);

    if (entry.length > BITSET_PROMOTE_AT) {
      const buf = Buffer.alloc(BITSET_BYTES);
      for (let i = 0; i < entry.length; i++) {
        const c = entry[i];
        buf[c >>> 3] |= (1 << (c & 7));
      }
      m.deltas[sIdx] = { b64: buf.toString('base64') };
    }
    return true;
  }

  if (entry && typeof entry.b64 === 'string') {
    const buf = bitsOf(entry);
    const byteIdx = idx >>> 3;
    const mask = 1 << (idx & 7);
    if ((buf[byteIdx] & mask) !== 0) return false;
    buf[byteIdx] |= mask;
    entry.b64 = buf.toString('base64'); BITS.get(entry).src = entry.b64;
    return true;
  }

  m.deltas[sIdx] = [idx];
  return true;
}

function deltaByteSize(m) {
  if (!m || !m.deltas) return 2;
  return Buffer.byteLength(JSON.stringify(m.deltas), 'utf8');
}

const NEIGHBORS_6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

module.exports = function makeMineV2(ctx = {}) {
  const enabled = ctx.enabled !== undefined ? !!ctx.enabled : process.env.MINE_V2 !== '0';
  const send = ctx.send || (() => {}), err = ctx.err || ((s, m) => send(s, { t: 'err', m })), toast = ctx.toast || (() => {});
  const now = ctx.now || (() => Date.now()), rnd = ctx.random || Math.random;
  const bump = ctx.bump || (() => {}), bumpMax = ctx.bumpMax || (() => {});
  // hooks into the rest of the game (server.js): block mined, XP, Shard multiplier (events, boosts, R&D), keys, first-time depth, contract keys
  const onBlock = ctx.onBlock || (() => {}), addXp = ctx.addXp || ((s, x) => { s.p.mine.xp = (s.p.mine.xp || 0) + x; });
  const shardMult = ctx.shardMult || (() => 1), sellMult = ctx.sellMult || shardMult, onDig = ctx.onDig || (() => {}), luck = ctx.luckyChance || (() => 0), giveKey = ctx.giveKey || (() => {}), keyOk = ctx.keyOk || (() => true), announce = ctx.announce || (() => {});
  const packValue = ctx.oldPackValue || (() => 0), onProgress = ctx.onProgress || (() => {}), sfx = ctx.sfx || (() => {}), surgeLong = ctx.surgeLong || (() => 1);

  // ---------------- Save shape + one-time conversion ----------------
  function fresh() {
    return { v: 2, seed: randomSeed(), deltas: {}, tool: 1, overclock: 0, pack: 1, lamp: 1, suit: 1, elev: [0], maxDepth: 0, bestDepth: 0, heart: 0, cargo: {}, extra: 0,
      totalSold: 0, blocksMined: 0, prestige: 0, coreTokens: 0, talents: {}, drills: [], drillsCollectedAt: 0, scanAt: 0,
      satchelStock: MINE.SATCHEL_BASE_MAX, satchelRegenAt: 0, refreshAt: 0, recallAt: 0, ctr: [], ctrDone: 0, strataHi: 0 };
  }
  function link(p) {   // one purse: m.shards IS p.mine.shards
    const m = p.mineV2, d = Object.getOwnPropertyDescriptor(m, 'shards'); if (d && d.get) return m;
    const own = d ? Math.max(0, Number(d.value) || 0) : 0; if (own > 0) p.mine.shards = (p.mine.shards || 0) + own;
    Object.defineProperty(m, 'shards', { configurable: true, enumerable: false, get: () => p.mine.shards || 0, set: (v) => { p.mine.shards = v; } });
    return m;
  }
  function convert(p, m) {   // the old mine's progress, once. p.mine itself stays as it was (MINE_V2=0 picks it up again)
    const M = p.mine, C = MINE.convertOld(M);
    Object.assign(m, { maxDepth: C.maxDepth, bestDepth: C.maxDepth, tool: C.tool, elev: C.elev, prestige: C.prestige, overclock: C.overclock, pack: C.pack, lamp: C.lamp, suit: C.suit });
    m.strataHi = C.elev.length - 1; const lk = Math.min(25, Math.floor((M.pshop && M.pshop.link) || 0)); if (lk) m.talents.core_link = lk;
    m.coreTokens = Math.max(0, Math.floor(M.ptok || 0)) + Math.max(0, Math.floor(ctx.spentTokens ? ctx.spentTokens(p) : 0));
    const back = Math.max(0, Math.round(packValue(p))); if (back > 0) { M.shards = (M.shards || 0) + back; M.bp = {}; }
    if (C.maxDepth > 0 || C.prestige > 0) m.convNote = { depth: C.maxDepth, prestige: C.prestige, tokens: m.coreTokens, back };
  }
  function ensure(p) {
    if (!p || typeof p !== 'object') return null;
    if (!enabled) { if (p.mine) delete p.mine.v2n; return p.mineV2 || null; }   // MINE_V2=0: the old mine as it was; Mastery earned here (p.mine.mp) stays
    if (!p.mine || typeof p.mine !== 'object') p.mine = { rank: 0, prestige: 0, shards: 0, xp: 0 };
    let m = p.mineV2;
    if (!m || typeof m !== 'object') { m = p.mineV2 = fresh(); }
    const F = fresh(); for (const k in F) if (m[k] === undefined || m[k] === null || typeof m[k] !== typeof F[k] || Array.isArray(m[k]) !== Array.isArray(F[k])) m[k] = F[k];
    if (!(m.seed > 0)) m.seed = randomSeed();
    const I = (k, lo, hi) => { m[k] = clamp(Math.floor(Number(m[k]) || 0), lo, hi); };
    I('tool', 1, MINE.TOOLS.length); I('overclock', 0, MINE.OVERCLOCK_ENDLESS); I('pack', 1, MINE.PACK_MAX_LV); I('lamp', 1, MINE.LAMP_MAX_LV); I('suit', 1, MINE.SUIT_MAX_LV);
    I('maxDepth', 0, MINE.MAX_ENDLESS_DEPTH); I('bestDepth', 0, MINE.MAX_ENDLESS_DEPTH); I('prestige', 0, 1e9); I('coreTokens', 0, 1e12); I('blocksMined', 0, 1e15);
    if (!m.elev.includes(0)) m.elev.unshift(0);
    const tb = MINE.talentBonuses(m.talents); I('satchelStock', 0, tb.satchelMax);
    delete m.xp;
    link(p);
    if (!m.convV1) { m.convV1 = 1; convert(p, m); }
    m.bestDepth = Math.max(m.bestDepth, m.maxDepth);
    while (m.ctr.length < 3) m.ctr.push(MINE.newContract(m, m.ctr.map((c) => c.k), rnd));
    p.mine.mp = Math.max(p.mine.mp || 0, MINE.masteryPoints(m));   // Mine Mastery (G.mineMastery takes the higher of old and new: it never drops)
    p.mine.v2n = MINE.nextCost(m); p.mine.mlk = Math.floor(m.talents.core_link || 0);
    return m;
  }

  // What the rest of the game (HUD chips, boards, crates) sees inside me.mine
  function meView(p) {
    if (!enabled) return {};
    const m = p.mineV2 && p.mine.v2n ? p.mineV2 : ensure(p);   // a full reset (pads-launch-server.js) wipes both
    return { v2: 1, mp: p.mine.mp || 0, v2pr: m.prestige, v2d: m.bestDepth, v2n: MINE.nextCost(m), mlk: p.mine.mlk || 0, v2tok: m.coreTokens };
  }
  function satchelMax(m) { return MINE.talentBonuses(m.talents).satchelMax; }

  // Everything but the dug-out rock (that is only sent when it changes as a whole: entering, a new shaft)
  function view(p, s, full) {
    const m = ensure(p); if (!enabled || !m) return { enabled: false };
    const t = now(), tb = MINE.talentBonuses(m.talents), r = (s && s.mineV2) || {};
    MINE.settleSatchelStock(m, t, tb.satchelMax);
    const v = {
      enabled, seed: m.seed, tool: m.tool, overclock: m.overclock, pack: m.pack, lamp: m.lamp, suit: m.suit, elev: m.elev.slice(), maxDepth: m.maxDepth, bestDepth: m.bestDepth, heart: m.heart,
      cargo: { ...m.cargo }, extra: Math.round(m.extra), cargoCount: MINE.cargoCount(m.cargo), packCap: MINE.packCap(m.pack, m.talents), shards: Math.floor(m.shards), totalSold: Math.floor(m.totalSold), blocksMined: m.blocksMined,
      prestige: m.prestige, coreTokens: m.coreTokens, talents: { ...m.talents }, drills: m.drills.map((d) => ({ depth: d.depth })), ctr: m.ctr, ctrDone: m.ctrDone,
      pendingDrillShards: MINE.pendingDrillShards(m, t), drillRatePerMin: Math.round(MINE.autoDrillRatePerSec(m.drills, m.talents, m.prestige) * 60),
      scanIn: Math.max(0, m.scanAt - t), recallIn: Math.max(0, m.recallAt - t), refreshIn: Math.max(0, m.refreshAt - t), satchelStock: m.satchelStock, satchelMax: tb.satchelMax, satchelIn: m.satchelRegenAt ? Math.max(0, m.satchelRegenAt - t) : 0,
      shield: Math.round(r.shield === undefined ? MINE.suitSpec(m.suit).shield : r.shield), surgeIn: Math.max(0, (r.surgeUntil || 0) - t), sporeIn: Math.max(0, (r.sporeUntil || 0) - t), mult: sellMult(p), mp: p.mine.mp || 0,
      pos: r.active ? { x: r.x, y: r.y, z: r.z } : { x: MINE.ARRIVE.x, y: 0, z: MINE.ARRIVE.z },
    };
    if (full) v.deltas = m.deltas;
    return v;
  }

  // ---------------- Guards ----------------
  function gate(s) {
    if (!enabled) { err(s, 'Mine v2 is not enabled'); return null; }
    if (!s || !s.p) return null;
    return ensure(s.p);
  }
  function requireActive(s) {
    const m = gate(s); if (!m) return null;
    if (!s.mineV2 || !s.mineV2.active) { err(s, 'Enter the mine first'); return null; }
    return m;
  }
  const fail = (s, text, error, extra) => { if (text) err(s, text); return { ok: false, error, ...extra }; };
  const near = (r, id, d) => r.y < 1 && Math.hypot(r.x - MINE.STATIONS[id][0], r.z - MINE.STATIONS[id][1]) <= d;
  const atTop = (s) => s.mineV2.y < 1 && s.mineV2.z < 1;   // the outpost deck: shops, lift, contracts
  function place(s, x, y, z) {
    const r = s.mineV2; r.x = x; r.y = y; r.z = z; r.bH = 4; r.bU = 6; r.bD = 6; r.moveAt = now();
  }
  function solid(m, x, y, z) {   // y = depth of the point
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    if (iy < 0) return false;
    if (ix < 0 || iz < 0 || ix >= MINE.SHAFT.W || iz >= MINE.SHAFT.D) return y > 0.02;   // the deck and the shaft wall
    return !isMined(m, ix, iy, iz) && MINE.blockAt(m.seed, ix, iy, iz) !== 0;
  }
  function lineFree(m, a, b) {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.35));
    for (let i = 1; i <= n; i++) { const k = i / n; if (solid(m, a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k)) return false; }
    return true;
  }
  function reachable(m, a, b) {   // straight, or round one corner (between two reports you may have turned)
    return lineFree(m, a, b) || (lineFree(m, a, [a[0], b[1], a[2]]) && lineFree(m, [a[0], b[1], a[2]], b)) || (lineFree(m, a, [b[0], a[1], b[2]]) && lineFree(m, [b[0], a[1], b[2]], b));
  }

  // ---------------- Shards, depth, contracts ----------------
  function pay(s, v, why) { const m = s.p.mineV2; v = Math.max(0, Math.round(v)); m.shards += v; m.totalSold += v; bump(s.p, 'shardsEarned', v); if (why) bump(s.p, why); return v; }
  function deeper(s, m, y) {
    if (y <= m.maxDepth) return; m.maxDepth = y; m.bestDepth = Math.max(m.bestDepth, y);
    const mp = MINE.masteryPoints(m); if (mp > (s.p.mine.mp || 0)) { s.p.mine.mp = mp; onProgress(s); }
    const st = Math.floor(Math.min(399, y) / 50);
    if (st > (m.strataNow || 0)) {   // a new stratum this run: the old "rank up"
      const had = m.strataNow || 0; m.strataNow = st; if (y < 60 || st > had) { const S0 = MINE.STRATA[st]; send(s, { t: 'mineV2Stratum', i: st, first: st > m.strataHi }); if (st > m.strataHi) { m.strataHi = st; bump(s.p, 'rankUps'); giveKey(s.p, 'mine'); toast(s, `🎁 First time in the ${S0.name}: +1 ⛏️ Miner's key`, 'good'); if (st >= 4) announce(`⛏️ ${s.p.name} reached the ${S0.name} (${st * 50} m)!`); } }
    }
    bumpMax(s.p, 'mineDepth', m.bestDepth);
  }
  function prog(s, m, k, n, opt = {}) {
    for (let i = m.ctr.length - 1; i >= 0; i--) {
      const c = m.ctr[i]; if (c.k !== k || (c.key && c.key !== opt.key)) continue;
      c.prog = opt.max ? Math.max(c.prog, n) : c.prog + n; if (c.prog < c.n) continue;
      const sh = pay(s, MINE.nextCost(m) * (0.16 + rnd() * 0.08) * shardMult(s.p)); m.ctrDone++; bump(s.p, 'mineContracts');
      let more = ''; if (m.ctrDone % 5 === 0) { giveKey(s.p, 'mine'); more = " + 1 ⛏️ Miner's key"; } if (rnd() < 0.12) { m.coreTokens++; more += ' + 1 🔶 Core Token'; }
      const text = MINE.contractText(c); m.ctr.splice(i, 1, MINE.newContract(m, m.ctr.map((x) => x.k), rnd)); addXp(s, 150 + 60 * m.tool * m.tool);
      toast(s, `📜 Contract done! ${text}: +${fmtN(sh)} 💠${more}`, 'good'); sfx(s, 'achievement');
    }
  }
  const fmtN = ctx.fmt || ((n) => String(Math.round(n)));

  // ---------------- Breaking blocks ----------------
  function hurt(s, m, dmg, why) {
    const r = s.mineV2, max = MINE.suitSpec(m.suit).shield; r.shield = Math.max(0, Math.min(max, r.shield) - dmg); r.hurtAt = now();
    if (r.shield > 0) return { shield: Math.round(r.shield) };
    // the suit gives out: the tether pulls you up, 15% of the ore is lost
    for (const k in m.cargo) { m.cargo[k] = Math.floor(m.cargo[k] * MINE.SUIT_KEEP_RATIO); if (!m.cargo[k]) delete m.cargo[k]; } m.extra *= MINE.SUIT_KEEP_RATIO;
    r.shield = max; r.streak = 0; place(s, MINE.ARRIVE.x, 0, MINE.ARRIVE.z); send(s, { t: 'mineV2Teleport', reason: 'suit', why, state: view(s.p, s) });
    return { shield: Math.round(max), out: true };
  }
  // coords: [[x, y, z], ...]; ore that doesn't fit in the pack stays in the rock
  function breakAll(s, m, coords, opt = {}) {
    const r = s.mineV2, t = now(), cap = MINE.packCap(m.pack, m.talents), dug = [], fx = [], seen = new Set(coords.map((c) => c.join())); let count = MINE.cargoCount(m.cargo), added = 0, full = false, dmg = 0, ore = 0, xp = 0; const lucky = luck(s.p);
    const push = (x, y, z) => { const k = x + ',' + y + ',' + z; if (!seen.has(k) && inShaftBounds(x, y, z)) { seen.add(k); coords.push([x, y, z]); } };
    for (let i = 0; i < coords.length && i < 260; i++) {
      const [x, y, z] = coords[i]; if (!inShaftBounds(x, y, z) || isMined(m, x, y, z)) continue;
      const id = MINE.blockAt(m.seed, x, y, z); if (!id) continue; const B = MINE.blockInfo(id);
      if (!B.rock && count >= cap) { full = true; continue; }
      if (B.sp === 'heart' && i > 0) continue;   // the Core Heart only breaks to your own drill
      markMined(m, x, y, z); m.blocksMined++; xp += B.xp;
      const surge = r.surgeUntil > t;
      if (!B.rock) {
        count++; added++; ore++; m.cargo[B.key] = (m.cargo[B.key] || 0) + 1;
        if (!opt.blast) { r.streak = r.streakKey === B.key && t - r.streakAt < MINE.STREAK_MS ? Math.min(99, r.streak + 1) : 1; r.streakKey = B.key; r.streakAt = t; prog(s, m, 'streak', r.streak, { max: 1 }); }
        const st = opt.blast ? 0 : Math.min(MINE.STREAK_CAP, r.streak - 1) * MINE.STREAK_PER;
        m.extra += B.value * ((1 + st) * MINE.deepAbyssMult(y) * (surge ? MINE.SURGE.ore : 1) - 1);
        prog(s, m, 'best', 1, { key: B.key });
      }
      dug.push([x, y, z, id, !B.rock]); deeper(s, m, y); onBlock(s, B, y, MINE.stratumIndex(y));
      // each stratum's own trick
      if (B.sp === 'crate') fx.push(openCrate(s, m, x, y, z));
      else if (B.sp === 'ice') { let n = 0; const q = [[x, y, z]]; while (q.length && n < 26) { const c = q.shift(); for (const d of NEIGHBORS_6) { const a = [c[0] + d[0], c[1] + d[1], c[2] + d[2]]; if (n < 26 && !seen.has(a.join()) && inShaftBounds(...a) && !isMined(m, ...a) && MINE.blockAt(m.seed, ...a) === id) { push(...a); q.push(a); n++; } } } if (n > 2) fx.push({ k: 'ice', x, y, z, n }); }
      else if (B.sp === 'spore') { r.sporeUntil = t + MINE.SPORE.ms; fx.push({ k: 'spore', x, y, z }); }
      else if (B.sp === 'gas') { dmg += 45; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) if (a * a + b * b + c * c <= 6) push(x + a, y + b, z + c); fx.push({ k: 'gas', x, y, z }); }
      else if (B.sp === 'lava') { dmg += 24; fx.push({ k: 'lava', x, y, z }); }
      else if (B.sp === 'conduit') { for (const d of [-1, 1]) for (let j = 1; j < 9; j++) { const yy = y + d * j; if (!inShaftBounds(x, yy, z) || MINE.blockAt(m.seed, x, yy, z) !== id) break; push(x, yy, z); } fx.push({ k: 'conduit', x, y, z }); }
      else if (!B.sp && lucky && rnd() < lucky) fx.push(openCrate(s, m, x, y, z));   // 🍀 Lucky Strikes event / boost
      else if (B.sp === 'heart') { if (!m.heart) { m.heart = 1; bump(s.p, 'bedrockReached'); giveKey(s.p, 'mine', 3); announce(`💛 ${s.p.name} cracked the Core Heart at 400 m!`); } fx.push({ k: 'heart', x, y, z }); }
    }
    if (xp) addXp(s, xp * 0.6);
    prog(s, m, 'blocks', dug.length); if (ore) prog(s, m, 'ore', ore); if (opt.blast) prog(s, m, 'blast', dug.length);
    let shield; if (dmg > 0) shield = hurt(s, m, dmg, fx.some((f) => f.k === 'gas') ? 'gas' : 'lava');
    return { dug, fx, added, full: full || count >= cap, shield };
  }
  function openCrate(s, m, x, y, z) {
    const p = s.p, R = rnd(); bump(p, 'treasures'); if (p.stats) p.stats.lucky = (p.stats.lucky || 0) + 1; prog(s, m, 'crate', 1);
    if (R < 0.05 && keyOk(s)) { giveKey(p, 'mine'); return { k: 'crate', x, y, z, text: "⛏️ Miner's key!" }; }
    if (R < 0.17) { m.coreTokens++; return { k: 'crate', x, y, z, text: '🔶 Core Token!' }; }
    if (R < 0.27) { startSurge(s); return { k: 'crate', x, y, z, text: '⚡ Vein Surge!' }; }
    if (R < 0.40) { m.satchelStock = Math.min(satchelMax(m), m.satchelStock + 2); return { k: 'crate', x, y, z, text: '🧨 +2 Satchels' }; }
    // sized to where the crate lies: digging up Topsoil crates never pays like the deep ones
    const at = MINE.priceOf(MINE.toolSpec(Math.min(m.tool + 1, MINE.stratumIndex(y) + 2, 9)).cost, m.prestige), v = pay(s, at * (0.05 + rnd() * 0.05) * shardMult(p));
    return { k: 'crate', x, y, z, text: `+${fmtN(v)} 💠` };
  }
  function startSurge(s) {
    const r = s.mineV2; if (!r) return; const ms = MINE.SURGE.ms * surgeLong(s.p); r.surgeUntil = now() + ms; r.surgeDig = 0; r.surgeGap = 0; bump(s.p, 'oreRushes'); send(s, { t: 'mineV2Surge', ms });
  }

  function dugMsg(s, m, t0, res, extra) {
    const r = s.mineV2;
    return { t: t0, dug: res.dug, fx: res.fx, added: res.added, full: res.full, n: MINE.cargoCount(m.cargo), cargo: m.cargo, extra: Math.round(m.extra), sh: Math.floor(m.shards), md: m.maxDepth, heart: m.heart, tok: m.coreTokens, ctr: m.ctr, sat: m.satchelStock,
      streak: r.streak || 0, sk: r.streakKey, shield: Math.round(r.shield), sporeIn: Math.max(0, (r.sporeUntil || 0) - now()), ...extra };
  }

  const shopOnly = (s) => (atTop(s) ? null : fail(s, 'Go up to the outpost first (R)', 'not_at_surface'));
  function spend(s, m, cost) { if (m.shards < cost) return fail(s, `You need ${fmtN(cost)} 💠 (you have ${fmtN(m.shards)})`, 'insufficient_shards', { cost }); m.shards -= cost; bump(s.p, 'shardsSpent', cost); return null; }

  const handlers = {
    mineV2Enter(s) {
      const m = gate(s); if (!m) return { ok: false, error: 'disabled' };
      const g = MINE.SURGE.gap; m.strataNow = Math.floor(Math.min(399, m.maxDepth) / 50);
      s.mineV2 = { active: true, x: MINE.ARRIVE.x, y: 0, z: MINE.ARRIVE.z, digBud: 0, digAt: 0, shield: MINE.suitSpec(m.suit).shield, hurtAt: 0, streak: 0, streakAt: 0, surgeUntil: 0, surgeDig: 0, surgeGap: g[0] + rnd() * (g[1] - g[0]), sporeUntil: 0 };
      place(s, MINE.ARRIVE.x, 0, MINE.ARRIVE.z);
      const st = view(s.p, s, true); send(s, { t: 'mineV2State', state: st, conv: m.convNote }); delete m.convNote;
      return { ok: true, state: st };
    },
    mineV2Leave(s) {
      if (!enabled) return fail(s, 'Mine v2 is not enabled', 'disabled');
      if (s.mineV2) s.mineV2.active = false; send(s, { t: 'mineV2Left' }); return { ok: true };
    },

    // "I am here": checked against how fast a miner can move and against the rock
    mineV2Move(s, msg = {}) {
      const m = requireActive(s); if (!m) return { ok: false, error: 'inactive' };
      const r = s.mineV2, x = Number(msg.x), y = Number(msg.y), z = Number(msg.z);
      if (![x, y, z].every(Number.isFinite)) return { ok: false, error: 'invalid_pos' };
      const t = now(), dt = Math.max(0, Math.min(1.5, (t - r.moveAt) / 1000)); r.moveAt = t;
      r.bH = Math.min(7, r.bH + dt * 12.5); r.bU = Math.min(7, r.bU + dt * 11); r.bD = Math.min(36, r.bD + dt * 36);
      const dh = Math.hypot(x - r.x, z - r.z), dy = y - r.y, ok = dh <= r.bH && (dy < 0 ? -dy <= r.bU : dy <= r.bD)
        && x > -8 && x < 28 && z > -14 && z < 26 && y > -9 && y < MINE.MAX_ENDLESS_DEPTH - 1 && reachable(m, [r.x, r.y - 0.9, r.z], [x, y - 0.9, z]);
      if (!ok) { send(s, { t: 'mineV2Fix', x: r.x, y: r.y, z: r.z }); return { ok: false, error: 'bad_move', pos: { x: r.x, y: r.y, z: r.z } }; }
      r.bH -= dh; if (dy < 0) r.bU += dy; else r.bD -= dy;
      r.x = x; r.y = y; r.z = z; if (Math.floor(y) > m.maxDepth) deeper(s, m, Math.floor(y));
      return { ok: true, pos: { x, y, z } };
    },

    mineV2Dig(s, msg = {}) {
      const m = requireActive(s); if (!m) return { ok: false, error: 'inactive' };
      const r = s.mineV2, x = Number(msg.x), y = Number(msg.y), z = Number(msg.z), back = (error, extra) => { send(s, { t: 'mineV2No', x, y, z, error }); return { ok: false, error, ...extra }; };
      if (!isInt(x) || !isInt(y) || !isInt(z)) return { ok: false, error: 'invalid_coords' };
      if (!inShaftBounds(x, y, z)) return { ok: false, error: 'out_of_bounds' };
      const tool = MINE.toolSpec(m.tool), dist = Math.hypot(x + 0.5 - r.x, y + 0.5 - (r.y - 1.5), z + 0.5 - r.z), maxReach = tool.reach + 1.5;   // from the eyes
      if (dist > maxReach) return back('out_of_reach', { dist, maxReach });
      if (isMined(m, x, y, z)) return { ok: false, error: 'already_mined' };
      const id = MINE.blockAt(m.seed, x, y, z); if (!id) return { ok: false, error: 'air_block' };
      if (y > 1 && !NEIGHBORS_6.some(([a, b, c]) => { const q = [x + a, y + b, z + c]; return q[0] >= 0 && q[0] < MINE.SHAFT.W && q[2] >= 0 && q[2] < MINE.SHAFT.D && (isMined(m, ...q) || !MINE.blockAt(m.seed, ...q)); })) return back('buried');
      const B = MINE.blockInfo(id);
      if (!B.rock && MINE.cargoCount(m.cargo) >= MINE.packCap(m.pack, m.talents)) return back('pack_full');
      // time budget: digging time adds up, at most one block of headroom for lag
      const t = now(), bt = MINE.breakTime(id, m.tool, m.overclock, m.talents, y) * 1000 / ((r.surgeUntil > t ? MINE.SURGE.speed : 1) * (r.sporeUntil > t ? MINE.SPORE.speed : 1));
      const el = r.digAt ? t - r.digAt : 1e9; r.digAt = t; r.digBud = Math.min(bt + 250, r.digBud + el);
      if (r.digBud < bt * 0.9) return back('rate_limit', { waitMs: bt - r.digBud });
      r.digBud -= bt;
      // ⚡ Vein Surge: after a few minutes of real digging
      if (!(r.surgeUntil > t)) { r.surgeDig += Math.min(1500, el); if (r.surgeGap > 0 && r.surgeDig > r.surgeGap) startSurge(s); else if (!r.surgeGap) { const g = MINE.SURGE.gap; r.surgeGap = g[0] + rnd() * (g[1] - g[0]); } }

      const seen = new Set(), targets = [], add = (a, b, c) => { const k = a + ',' + b + ',' + c; if (seen.has(k) || !inShaftBounds(a, b, c) || isMined(m, a, b, c) || !MINE.blockAt(m.seed, a, b, c)) return false; seen.add(k); targets.push([a, b, c]); return true; };
      for (const [a, b, c] of MINE.boreOffsets(tool.footprint)) { const q = MINE.blockInfo(MINE.blockAt(m.seed, x + a, y + b, z + c)); if (!(a || b || c) || q.reqTier <= tool.tier) add(x + a, y + b, z + c); }
      const chain = tool.veinResonance ? tool.veinResonance + MINE.talentBonuses(m.talents).veinBonus : 0;   // Vein Resonance: the same ore next to it comes along
      if (chain && !B.rock && B.sp !== 'heart') { const q = [[x, y, z]]; let n = 0; for (let i = 0; i < q.length && n < chain; i++) for (const d of NEIGHBORS_6) { const a = q[i][0] + d[0], b = q[i][1] + d[1], c = q[i][2] + d[2]; if (n < chain && MINE.blockAt(m.seed, a, b, c) === id && add(a, b, c)) { q.push([a, b, c]); n++; } } }
      const res = breakAll(s, m, targets); onDig(s); send(s, dugMsg(s, m, 'mineV2Dug', res));
      return { ok: true, blockId: id, key: B.key, dugBlocks: res.dug, added: res.added, packFull: res.full, fx: res.fx };
    },

    mineV2Scan(s) {
      const m = requireActive(s); if (!m) return { ok: false, error: 'inactive' };
      const t = now(); if (t < m.scanAt) return fail(s, `Scanner ready in ${Math.ceil((m.scanAt - t) / 1000)} s`, 'cooldown', { remainingMs: m.scanAt - t });
      const tb = MINE.talentBonuses(m.talents), radius = MINE.SCAN_BASE_RADIUS * 0.6 + tb.scanRadiusAdd; m.scanAt = t + Math.max(4000, MINE.SCAN_CD_MS - tb.scanCdSubMs);
      const beacons = MINE.scanNearbyOres(m.seed, (a, b, c) => isMined(m, a, b, c), s.mineV2.x, s.mineV2.y, s.mineV2.z, radius, 24).map((b) => ({ x: b.x, y: b.y, z: b.z, id: b.blockId }));
      send(s, { t: 'mineV2Scanned', beacons, ms: MINE.SCAN_DURATION_MS, cd: m.scanAt - t }); return { ok: true, beacons, radius };
    },

    mineV2Satchel(s, msg = {}) {
      const m = requireActive(s); if (!m) return { ok: false, error: 'inactive' };
      const t = now(), cap = satchelMax(m), stock = MINE.settleSatchelStock(m, t, cap), x = Number(msg.x), y = Number(msg.y), z = Number(msg.z), r = s.mineV2;
      if (stock < 1) return fail(s, `Next Satchel Charge in ${Math.max(1, Math.ceil((m.satchelRegenAt - t) / 1000))} s`, 'no_stock');
      if (!isInt(x) || !isInt(y) || !isInt(z) || !inShaftBounds(x, y, z)) return fail(s, 'Aim at the rock', 'invalid_target');
      if (Math.hypot(x + 0.5 - r.x, y + 0.5 - r.y + 1.5, z + 0.5 - r.z) > 10.5) return fail(s, 'Too far away', 'out_of_reach');
      m.satchelStock--; if (!m.satchelRegenAt) m.satchelRegenAt = t + MINE.SATCHEL_REGEN_MS;
      const R = 1 + (MINE.talentBonuses(m.talents).satchelMax >= MINE.SATCHEL_HARD_MAX ? 1 : 0), coords = [], hard = MINE.stratumIndex(y) > m.tool;   // two strata too deep: the blast can't crack it
      if (!hard) for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) for (let c = -R; c <= R; c++) coords.push([x + a, y + b, z + c]);
      const res = breakAll(s, m, coords, { blast: 1 }); if (hard) err(s, 'This rock is too hard for a satchel. Upgrade your drill.');
      send(s, dugMsg(s, m, 'mineV2Blasted', res, { x, y, z, r: R, satIn: Math.max(0, m.satchelRegenAt - t) }));
      return { ok: true, destroyed: res.dug.length, dugBlocks: res.dug, satchelStock: m.satchelStock };
    },

    mineV2Sell(s) {
      const m = requireActive(s); if (!m) return { ok: false, error: 'inactive' };
      if (!near(s.mineV2, 'sell', 6)) return fail(s, 'Sell at the Refinery (R takes you up)', 'not_at_surface');
      const bd = MINE.sellBreakdown(m.cargo, m.pack, m.talents, m.extra, MINE.runScale(m.prestige) * sellMult(s.p));
      if (bd.count <= 0 || bd.total <= 0) return fail(s, 'Your pack is empty: dig up some ore first', 'empty_cargo');
      const cargo = m.cargo; pay(s, bd.total); bump(s.p, 'backpackSales'); m.cargo = {}; m.extra = 0; addXp(s, bd.count); if (bd.bulk) prog(s, m, 'bulk', 1);
      const st = view(s.p, s); send(s, { t: 'mineV2Sold', ...bd, cargo, state: st }); onProgress(s); return { ok: true, ...bd, state: st };
    },

    mineV2Upgrade(s, msg = {}) {
      const m = requireActive(s); if (!m) return { ok: false, error: 'inactive' };
      const no = shopOnly(s); if (no) return no;
      const kind = String(msg.kind || ''), P = (c) => MINE.priceOf(c, m.prestige); let bad, cost;
      if (kind === 'tool') {
        if (m.tool >= MINE.TOOLS.length) return fail(s, 'That is the best drill there is', 'max_level');
        const n = MINE.toolSpec(m.tool + 1); if (n.reqPrestige > m.prestige) return fail(s, `Needs Core Prestige ${n.reqPrestige}`, 'prestige_required');
        if (m.maxDepth < MINE.toolDepth(n.tier)) return fail(s, `Reach ${MINE.toolDepth(n.tier)} m first`, 'depth_not_reached', { requiredDepth: MINE.toolDepth(n.tier) });
        if ((bad = spend(s, m, cost = P(n.cost)))) return bad; m.tool = n.tier; toast(s, `⛏️ ${n.name}! ${n.desc}`, 'good');
      } else if (kind === 'overclock') {
        if (m.overclock >= MINE.overclockMax(m.tool)) return fail(s, 'Overclock is maxed for this drill', 'max_level');
        if ((bad = spend(s, m, cost = P(MINE.overclockCost(m.tool, m.overclock))))) return bad; m.overclock++;
      } else if (kind === 'pack' || kind === 'lamp' || kind === 'suit') {
        const max = { pack: MINE.PACK_MAX_LV, lamp: MINE.LAMP_MAX_LV, suit: MINE.SUIT_MAX_LV }[kind]; if (m[kind] >= max) return fail(s, 'Already maxed', 'max_level');
        const base = kind === 'pack' ? MINE.packUpgradeCost(m.pack) : kind === 'lamp' ? MINE.lampUpgradeCost(m.lamp) : MINE.suitSpec(m.suit).cost;
        if ((bad = spend(s, m, cost = P(base)))) return bad; m[kind]++; if (kind === 'suit') s.mineV2.shield = MINE.suitSpec(m.suit).shield;
      } else if (kind === 'elev') {
        const stop = MINE.elevatorStop(Number(msg.depth)); if (!stop || !stop.depth) return fail(s, 'No such lift stop', 'invalid_stop');
        if (m.elev.includes(stop.depth)) return fail(s, 'You already have that stop', 'already_unlocked');
        if (m.maxDepth < stop.depth) return fail(s, `Dig to ${stop.depth} m first`, 'depth_not_reached', { requiredDepth: stop.depth });
        if ((bad = spend(s, m, cost = P(stop.cost)))) return bad; m.elev.push(stop.depth); m.elev.sort((a, b) => a - b); toast(s, `🛗 The lift now goes to ${stop.depth} m`, 'good');
      } else return fail(s, 'Unknown upgrade', 'invalid_kind');
      const st = view(s.p, s); send(s, { t: 'mineV2Upgraded', kind, state: st }); onProgress(s); return { ok: true, kind, cost, state: st };
    },
    mineV2Overclock(s) { return handlers.mineV2Upgrade(s, { kind: 'overclock' }); },

    mineV2BuyDrill(s, msg = {}) {
      const m = requireActive(s); if (!m) return { ok: false, error: 'inactive' };
      const no = shopOnly(s); if (no) return no;
      const depth = Number(msg.depth), spec = MINE.autoDrillSpec(depth);
      if (!spec) return fail(s, 'No such landing', 'invalid_landing');
      if (!m.elev.includes(depth)) return fail(s, `Unlock the ${depth} m lift stop first`, 'landing_locked');
      if (m.drills.some((d) => d.depth === depth)) return fail(s, 'There is a drill already', 'already_installed');
      if (m.drills.length >= MINE.AUTO_DRILL_MAX) return fail(s, `At most ${MINE.AUTO_DRILL_MAX} Auto-Drills`, 'max_drills');
      const cost = MINE.priceOf(spec.cost, m.prestige), bad = spend(s, m, cost); if (bad) return bad;
      const t = now(), pend = MINE.pendingDrillShards(m, t); if (pend > 0) pay(s, pend, 'drillPayouts'); m.drillsCollectedAt = t;
      m.drills.push({ depth, installedAt: t }); m.drills.sort((a, b) => a.depth - b.depth); toast(s, `🤖 ${spec.name} is running at ${depth} m`, 'good');
      const st = view(s.p, s); send(s, { t: 'mineV2Upgraded', kind: 'drill', state: st }); return { ok: true, depth, cost, state: st };
    },
    mineV2CollectDrills(s) {
      const m = requireActive(s); if (!m) return { ok: false, error: 'inactive' };
      const no = shopOnly(s); if (no) return no;
      const t = now(), v = MINE.pendingDrillShards(m, t); if (!m.drills.length) return fail(s, 'No Auto-Drills yet', 'no_drills'); if (v <= 0) return fail(s, 'Nothing to collect yet', 'nothing_to_collect');
      pay(s, v, 'drillPayouts'); m.drillsCollectedAt = t; const st = view(s.p, s); send(s, { t: 'mineV2Upgraded', kind: 'collect', got: v, state: st }); return { ok: true, collected: v, state: st };
    },

    mineV2CorePrestige(s) {
      const m = requireActive(s); if (!m) return { ok: false, error: 'inactive' };
      const no = shopOnly(s); if (no) return no;
      if (!m.heart || m.maxDepth < MINE.CORE_PRESTIGE_DEPTH) return fail(s, 'Crack the Core Heart at 400 m first', 'depth_not_reached');
      const tok = MINE.corePrestigeReward(m.maxDepth, m.prestige), t = now(), pend = MINE.pendingDrillShards(m, t); if (pend > 0) pay(s, pend, 'drillPayouts');
      const bd = MINE.sellBreakdown(m.cargo, m.pack, m.talents, m.extra, MINE.runScale(m.prestige) * sellMult(s.p)); if (bd.total > 0) pay(s, bd.total);
      m.prestige++; m.coreTokens += tok; let seed = randomSeed(); if (seed === m.seed) seed++;
      Object.assign(m, { seed, deltas: {}, cargo: {}, extra: 0, maxDepth: 0, heart: 0, strataNow: 0, tool: 1, overclock: 0, pack: 1, lamp: 1, suit: 1, elev: [0], drills: [], drillsCollectedAt: t, satchelStock: satchelMax(m), satchelRegenAt: 0 });
      s.p.mine.mp = Math.max(s.p.mine.mp || 0, MINE.masteryPoints(m)); s.mineV2.shield = MINE.suitSpec(1).shield; giveKey(s.p, 'mine', 2); bump(s.p, 'corePrestiges');
      m.ctr = m.ctr.filter((c) => c.k !== 'best'); while (m.ctr.length < 3) m.ctr.push(MINE.newContract(m, m.ctr.map((c) => c.k), rnd));
      place(s, MINE.ARRIVE.x, 0, MINE.ARRIVE.z); announce(`🔶 ${s.p.name} reached Core Prestige ${m.prestige} in the Mine!`);
      const st = view(s.p, s, true); send(s, { t: 'mineV2Prestiged', tokens: tok, prestige: m.prestige, state: st }); onProgress(s); return { ok: true, tokensAwarded: tok, prestige: m.prestige, coreTokens: m.coreTokens, state: st };
    },
    mineV2TalentBuy(s, msg = {}) {
      const m = requireActive(s); if (!m) return { ok: false, error: 'inactive' };
      const id = String(msg.id || ''), node = Object.prototype.hasOwnProperty.call(MINE.TALENT_BY_ID, id) || MINE.TALENT_BY_ID[id] ? MINE.talentSpec(id) : null; if (!node) return fail(s, 'Unknown talent', 'invalid_talent');
      const cur = Math.max(0, Math.floor(Number(m.talents[id]) || 0)); if (cur >= node.maxRank) return fail(s, 'Already maxed', 'max_rank');
      const cost = MINE.talentCost(id, cur); if (m.coreTokens < cost) return fail(s, `You need ${cost} 🔶 Core Tokens`, 'insufficient_tokens', { cost });
      m.coreTokens -= cost; m.talents[id] = cur + 1; const st = view(s.p, s); send(s, { t: 'mineV2Upgraded', kind: 'talent', state: st }); return { ok: true, id, rank: cur + 1, cost, state: st };
    },

    mineV2Elevator(s, msg = {}) {
      const m = requireActive(s); if (!m) return { ok: false, error: 'inactive' };
      const d = Number(msg.depth), r = s.mineV2; if (!m.elev.includes(d)) return fail(s, 'That lift stop is locked', 'stop_locked');
      const landing = m.elev.some((e) => e && Math.abs(r.y - e - 2) < 5 && Math.hypot(r.x - 10.5, r.z - 10.5) < 5);
      if (!atTop(s) && !landing) return fail(s, 'Go to a lift landing, or press R to go up', 'not_at_lift');
      if (d === 0) place(s, MINE.ARRIVE.x, 0, MINE.ARRIVE.z); else place(s, 10.5, d + 2.98, 10.5);
      r.streak = 0; bump(s.p, 'mineLiftRides'); const st = view(s.p, s); send(s, { t: 'mineV2Teleport', reason: 'elevator', state: st }); return { ok: true, depth: d, state: st };
    },
    mineV2Recall(s) {
      const m = requireActive(s); if (!m) return { ok: false, error: 'inactive' };
      const t = now(); if (t < m.recallAt) return fail(s, `Tether ready in ${Math.ceil((m.recallAt - t) / 1000)} s`, 'cooldown', { remainingMs: m.recallAt - t });
      m.recallAt = t + Math.round(MINE.RECALL_CD_MS * MINE.talentBonuses(m.talents).recallCdMult); s.mineV2.streak = 0; place(s, MINE.ARRIVE.x, 0, MINE.ARRIVE.z);
      const st = view(s.p, s); send(s, { t: 'mineV2Teleport', reason: 'recall', state: st }); return { ok: true, state: st };
    },
    mineV2Refresh(s) {
      const m = requireActive(s); if (!m) return { ok: false, error: 'inactive' };
      const no = shopOnly(s); if (no) return no;
      const t = now(); if (t < m.refreshAt) return fail(s, `New shaft ready in ${Math.ceil((m.refreshAt - t) / 1000)} s`, 'cooldown', { remainingMs: m.refreshAt - t });
      m.refreshAt = t + MINE.REFRESH_CD_MS; let seed = randomSeed(); if (seed === m.seed) seed++; m.seed = seed; m.deltas = {}; place(s, MINE.ARRIVE.x, 0, MINE.ARRIVE.z);
      const st = view(s.p, s, true); send(s, { t: 'mineV2Refreshed', state: st }); return { ok: true, seed, state: st };
    },
  };

  if (process.env.MINE_TEST === '1') handlers.mineV2Dev = (s, d) => {   // tests and screenshots only
    const m = requireActive(s); if (!m) return; for (const k of ['tool', 'overclock', 'pack', 'lamp', 'suit', 'maxDepth', 'prestige', 'coreTokens', 'heart', 'shards', 'elev', 'drills', 'satchelStock']) if (d[k] !== undefined) m[k] = d[k]; ensure(s.p);
    if (d.y !== undefined) place(s, d.x ?? 10.5, d.y, d.z ?? 10.5); if (d.surge) startSurge(s); const st = view(s.p, s, true); send(s, { t: 'mineV2State', state: st });
  };

  // 1 Hz per session: the shield recharges, standing next to embers burns
  function tick(s) {
    const r = s.mineV2; if (!enabled || !r || !r.active) return; const m = s.p.mineV2, t = now(), max = MINE.suitSpec(m.suit).shield;
    if (r.y > 299 && r.y < 352) { let hot = 0; for (let a = -1; a <= 1; a++) for (let b = -2; b <= 0; b++) for (let c = -1; c <= 1; c++) { const q = [Math.floor(r.x) + a, Math.floor(r.y + 0.1) + b, Math.floor(r.z) + c]; if (inShaftBounds(...q) && MINE.blockAt(m.seed, ...q) === 25 && !isMined(m, ...q)) hot++; } if (hot) { const h = hurt(s, m, Math.min(10, 4 + hot * 2), 'lava'); if (!h.out) send(s, { t: 'mineV2Hurt', shield: h.shield }); return; } }
    if (r.shield < max && t - r.hurtAt > MINE.SHIELD_WAIT_MS) { r.shield = Math.min(max, r.shield + MINE.SHIELD_REGEN * (max / 100)); send(s, { t: 'mineV2Hurt', shield: Math.round(r.shield) }); }
  }

  return { enabled, ensure, view, meView, handlers, tick, startSurge, pay, isMined, markMined, deltaByteSize };
};
