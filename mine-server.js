// ⛏️ MINE v2 Server Module (U10-P1 Vertical Slice, gated by MINE_V2=1)
// Factory: makeMineV2(ctx) -> { enabled, ensure, view, handlers, isMined, markMined, deltaByteSize }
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

function isMined(m, x, y, z) {
  if (!m || !m.deltas) return false;
  if (x < 0 || x >= MINE.SHAFT.W || z < 0 || z >= MINE.SHAFT.D || y <= 0 || y >= MINE.SHAFT.MAX_DEPTH) return false;
  const sIdx = MINE.stratumIndex(y);
  const entry = m.deltas[sIdx];
  if (!entry) return false;
  const idx = MINE.cellIndex(x, y, z);
  if (Array.isArray(entry)) {
    // Binary search on sorted sparse index array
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
    const buf = Buffer.from(entry.b64, 'base64');
    const byteIdx = idx >>> 3;
    if (byteIdx >= buf.length) return false;
    return (buf[byteIdx] & (1 << (idx & 7))) !== 0;
  }
  return false;
}

function markMined(m, x, y, z) {
  if (!m) return false;
  if (!m.deltas || typeof m.deltas !== 'object') m.deltas = {};
  const sIdx = MINE.stratumIndex(y);
  const idx = MINE.cellIndex(x, y, z);
  let entry = m.deltas[sIdx];

  if (!entry) {
    m.deltas[sIdx] = [idx];
    return true;
  }

  if (Array.isArray(entry)) {
    // Binary search insert
    let lo = 0, hi = entry.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (entry[mid] < idx) lo = mid + 1;
      else hi = mid;
    }
    if (lo < entry.length && entry[lo] === idx) return false;
    entry.splice(lo, 0, idx);

    // Promote to compact base64 bitset to guarantee < 4 KB per stratum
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
    const raw = Buffer.from(entry.b64, 'base64');
    const buf = raw.length === BITSET_BYTES ? raw : Buffer.alloc(BITSET_BYTES);
    if (raw.length !== BITSET_BYTES) raw.copy(buf, 0, 0, Math.min(raw.length, BITSET_BYTES));
    const byteIdx = idx >>> 3;
    const mask = 1 << (idx & 7);
    if ((buf[byteIdx] & mask) !== 0) return false;
    buf[byteIdx] |= mask;
    entry.b64 = buf.toString('base64');
    return true;
  }

  m.deltas[sIdx] = [idx];
  return true;
}

function deltaByteSize(m) {
  if (!m || !m.deltas) return 2;
  return Buffer.byteLength(JSON.stringify(m.deltas), 'utf8');
}

module.exports = function makeMineV2(ctx = {}) {
  const enabled = ctx.enabled !== undefined ? !!ctx.enabled : process.env.MINE_V2 === '1';
  const send = typeof ctx.send === 'function' ? ctx.send : () => {};
  const err = typeof ctx.err === 'function' ? ctx.err : (s, msg) => send(s, { t: 'err', m: msg });
  const toast = typeof ctx.toast === 'function' ? ctx.toast : () => {};
  const now = typeof ctx.now === 'function' ? ctx.now : () => Date.now();
  const onBlockMined = typeof ctx.onBlockMined === 'function' ? ctx.onBlockMined : null;
  const onSell = typeof ctx.onSell === 'function' ? ctx.onSell : null;

  function ensure(p) {
    if (!p || typeof p !== 'object') return null;
    if (!enabled) return p.mineV2 || null;
    if (!p.mineV2 || typeof p.mineV2 !== 'object') {
      p.mineV2 = {
        seed: randomSeed(),
        deltas: {},
        tool: 1,
        pack: 1,
        lamp: 1,
        elev: [0],
        maxDepth: 0,
        cargo: {},
        shards: 0,
        totalSold: 0,
        blocksMined: 0,
        xp: 0,
        refreshAt: 0,
        recallAt: 0,
      };
      return p.mineV2;
    }
    const m = p.mineV2;
    if (!Number.isFinite(m.seed) || m.seed <= 0) m.seed = randomSeed();
    if (!m.deltas || typeof m.deltas !== 'object' || Array.isArray(m.deltas)) m.deltas = {};
    m.tool = clamp(Math.floor(Number(m.tool) || 1), 1, MINE.TOOLS.length);
    m.pack = clamp(Math.floor(Number(m.pack) || 1), 1, MINE.PACK_MAX_LV);
    m.lamp = clamp(Math.floor(Number(m.lamp) || 1), 1, MINE.LAMP_MAX_LV);
    if (!Array.isArray(m.elev)) m.elev = [0];
    if (!m.elev.includes(0)) m.elev.unshift(0);
    m.maxDepth = Math.max(0, Math.floor(Number(m.maxDepth) || 0));
    if (!m.cargo || typeof m.cargo !== 'object' || Array.isArray(m.cargo)) m.cargo = {};
    m.shards = Math.max(0, Number(m.shards) || 0);
    m.totalSold = Math.max(0, Number(m.totalSold) || 0);
    m.blocksMined = Math.max(0, Math.floor(Number(m.blocksMined) || 0));
    m.xp = Math.max(0, Number(m.xp) || 0);
    m.refreshAt = Math.max(0, Number(m.refreshAt) || 0);
    m.recallAt = Math.max(0, Number(m.recallAt) || 0);
    return m;
  }

  function view(p, s) {
    const m = ensure(p);
    if (!m) return { enabled: false };
    const pos = s && s.mineV2 ? { x: s.mineV2.x, y: s.mineV2.y, z: s.mineV2.z } : { x: 10, y: 0, z: 10 };
    const count = MINE.cargoCount(m.cargo);
    const cap = MINE.packCap(m.pack);
    const stratum = MINE.stratumOf(pos.y);
    return {
      enabled,
      seed: m.seed,
      deltas: m.deltas,
      tool: m.tool,
      pack: m.pack,
      lamp: m.lamp,
      elev: m.elev.slice(),
      maxDepth: m.maxDepth,
      cargo: { ...m.cargo },
      cargoCount: count,
      packCap: cap,
      shards: m.shards,
      totalSold: m.totalSold,
      blocksMined: m.blocksMined,
      xp: m.xp,
      refreshAt: m.refreshAt,
      recallAt: m.recallAt,
      pos,
      stratum: stratum.id,
      masteryMult: MINE.masteryMultV2(m),
    };
  }

  function gate(s) {
    if (!enabled) {
      err(s, 'Mine v2 is not enabled');
      return null;
    }
    if (!s || !s.p) {
      err(s, 'No player session');
      return null;
    }
    return ensure(s.p);
  }

  function requireActive(s) {
    const m = gate(s);
    if (!m) return null;
    if (!s.mineV2 || !s.mineV2.active) {
      err(s, 'Enter Mine v2 first');
      return null;
    }
    return m;
  }

  const handlers = {
    mineV2Enter(s) {
      const m = gate(s);
      if (!m) return { ok: false, error: 'disabled' };
      s.mineV2 = { active: true, x: 10, y: 0, z: 10, lastDigAt: 0 };
      const st = view(s.p, s);
      send(s, { t: 'mineV2State', state: st });
      return { ok: true, state: st };
    },

    mineV2Leave(s) {
      if (!enabled) {
        err(s, 'Mine v2 is not enabled');
        return { ok: false, error: 'disabled' };
      }
      if (s && s.mineV2) s.mineV2.active = false;
      send(s, { t: 'mineV2Left' });
      return { ok: true };
    },

    mineV2Move(s, msg = {}) {
      const m = requireActive(s);
      if (!m) return { ok: false, error: 'inactive' };
      const nx = Number(msg.x), ny = Number(msg.y), nz = Number(msg.z);
      if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) {
        return { ok: false, error: 'invalid_pos' };
      }
      s.mineV2.x = clamp(nx, 0, MINE.SHAFT.W);
      s.mineV2.y = clamp(ny, 0, MINE.PHASE1_MAX_DEPTH - 1);
      s.mineV2.z = clamp(nz, 0, MINE.SHAFT.D);
      const depth = Math.floor(s.mineV2.y);
      if (depth > m.maxDepth) m.maxDepth = depth;
      return { ok: true, pos: { x: s.mineV2.x, y: s.mineV2.y, z: s.mineV2.z } };
    },

    mineV2Dig(s, msg = {}) {
      const m = requireActive(s);
      if (!m) return { ok: false, error: 'inactive' };

      const x = Number(msg.x), y = Number(msg.y), z = Number(msg.z);
      if (!isInt(x) || !isInt(y) || !isInt(z)) {
        err(s, 'Invalid block coordinates');
        return { ok: false, error: 'invalid_coords' };
      }
      if (x < 0 || x >= MINE.SHAFT.W || z < 0 || z >= MINE.SHAFT.D || y < 1 || y >= MINE.PHASE1_MAX_DEPTH) {
        err(s, 'Block out of bounds');
        return { ok: false, error: 'out_of_bounds' };
      }

      // Reach validation against player's authoritative shaft position
      const tool = MINE.toolSpec(m.tool);
      const dx = (x + 0.5) - s.mineV2.x;
      const dy = (y + 0.5) - s.mineV2.y;
      const dz = (z + 0.5) - s.mineV2.z;
      const dist = Math.hypot(dx, dy, dz);
      const maxReach = tool.reach + 1.5;
      if (dist > maxReach) {
        err(s, 'Block is out of reach');
        return { ok: false, error: 'out_of_reach', dist, maxReach };
      }

      // Check block exists and has not already been mined
      if (isMined(m, x, y, z)) {
        return { ok: false, error: 'already_mined' };
      }
      const blockId = MINE.blockAt(m.seed, x, y, z);
      if (!blockId) {
        return { ok: false, error: 'air_block' };
      }

      // Break-time rate limit (anti-speedhack with 15% network jitter margin)
      const tNow = now();
      const btMs = Math.round(MINE.breakTime(blockId, m.tool) * 1000);
      const minInterval = Math.floor(btMs * 0.85);
      if (s.mineV2.lastDigAt > 0 && (tNow - s.mineV2.lastDigAt) < minInterval) {
        err(s, 'Digging too fast');
        return { ok: false, error: 'rate_limit', waitMs: minInterval - (tNow - s.mineV2.lastDigAt) };
      }
      s.mineV2.lastDigAt = tNow;

      // Commit dig
      markMined(m, x, y, z);
      const block = MINE.blockInfo(blockId);
      m.blocksMined += 1;
      m.xp += block.xp;
      if (y > m.maxDepth) m.maxDepth = y;

      const cap = MINE.packCap(m.pack);
      const curCount = MINE.cargoCount(m.cargo);
      let added = false;
      let packFull = false;
      if (curCount < cap) {
        m.cargo[block.key] = (m.cargo[block.key] || 0) + 1;
        added = true;
        if (curCount + 1 >= cap) packFull = true;
      } else {
        packFull = true;
      }

      if (onBlockMined) onBlockMined(s, block);

      const st = view(s.p, s);
      send(s, { t: 'mineV2Dug', x, y, z, blockId, key: block.key, added, packFull, state: st });
      return { ok: true, blockId, key: block.key, added, packFull, state: st };
    },

    mineV2Sell(s) {
      const m = requireActive(s);
      if (!m) return { ok: false, error: 'inactive' };
      const bd = MINE.sellBreakdown(m.cargo, m.pack);
      if (bd.count <= 0 || bd.total <= 0) {
        err(s, 'Cargo pack is empty');
        return { ok: false, error: 'empty_cargo' };
      }

      m.shards += bd.total;
      m.totalSold += bd.total;
      const sellXp = Math.max(1, Math.floor(bd.count * 0.5));
      m.xp += sellXp;
      m.cargo = {};

      if (onSell) onSell(s, bd);
      toast(s, bd.bulk ? `Sold cargo for +${bd.total} Shards (Bulk +25%!)` : `Sold cargo for +${bd.total} Shards`, 'good');

      const st = view(s.p, s);
      send(s, { t: 'mineV2Sold', ...bd, sellXp, state: st });
      return { ok: true, ...bd, sellXp, state: st };
    },

    mineV2Upgrade(s, msg = {}) {
      const m = requireActive(s);
      if (!m) return { ok: false, error: 'inactive' };
      const kind = String(msg.kind || '');

      if (kind === 'tool') {
        if (m.tool >= MINE.TOOLS.length) {
          err(s, 'Tool is already max tier');
          return { ok: false, error: 'max_level' };
        }
        const next = MINE.toolSpec(m.tool + 1);
        if (m.shards < next.cost) {
          err(s, `Need ${next.cost} Shards`);
          return { ok: false, error: 'insufficient_shards', cost: next.cost };
        }
        m.shards -= next.cost;
        m.tool = next.tier;
        toast(s, `Upgraded tool to ${next.name}!`, 'good');
      } else if (kind === 'pack') {
        if (m.pack >= MINE.PACK_MAX_LV) {
          err(s, 'Cargo Pack is already max level');
          return { ok: false, error: 'max_level' };
        }
        const cost = MINE.packUpgradeCost(m.pack);
        if (m.shards < cost) {
          err(s, `Need ${cost} Shards`);
          return { ok: false, error: 'insufficient_shards', cost };
        }
        m.shards -= cost;
        m.pack += 1;
        toast(s, `Cargo Pack Lv ${m.pack} (${MINE.packCap(m.pack)} cap)!`, 'good');
      } else if (kind === 'lamp') {
        if (m.lamp >= MINE.LAMP_MAX_LV) {
          err(s, 'Headlamp is already max level');
          return { ok: false, error: 'max_level' };
        }
        const cost = MINE.lampUpgradeCost(m.lamp);
        if (m.shards < cost) {
          err(s, `Need ${cost} Shards`);
          return { ok: false, error: 'insufficient_shards', cost };
        }
        m.shards -= cost;
        m.lamp += 1;
        toast(s, `Headlamp Lv ${m.lamp}!`, 'good');
      } else if (kind === 'elev') {
        const depth = Number(msg.depth);
        const stop = MINE.elevatorStop(depth);
        if (!stop || stop.depth === 0) {
          err(s, 'Invalid elevator stop');
          return { ok: false, error: 'invalid_stop' };
        }
        if (m.elev.includes(stop.depth)) {
          err(s, 'Elevator stop already unlocked');
          return { ok: false, error: 'already_unlocked' };
        }
        if (m.maxDepth < stop.depth) {
          err(s, `Reach ${stop.depth} m first`);
          return { ok: false, error: 'depth_not_reached', requiredDepth: stop.depth };
        }
        if (m.shards < stop.cost) {
          err(s, `Need ${stop.cost} Shards`);
          return { ok: false, error: 'insufficient_shards', cost: stop.cost };
        }
        m.shards -= stop.cost;
        m.elev.push(stop.depth);
        m.elev.sort((a, b) => a - b);
        toast(s, `Unlocked Elevator Stop: ${stop.name}!`, 'good');
      } else {
        err(s, 'Unknown upgrade kind');
        return { ok: false, error: 'invalid_kind' };
      }

      const st = view(s.p, s);
      send(s, { t: 'mineV2Upgraded', kind, state: st });
      return { ok: true, kind, state: st };
    },

    mineV2Elevator(s, msg = {}) {
      const m = requireActive(s);
      if (!m) return { ok: false, error: 'inactive' };
      const depth = Number(msg.depth);
      if (!m.elev.includes(depth)) {
        err(s, 'Elevator stop not unlocked');
        return { ok: false, error: 'stop_locked' };
      }
      s.mineV2.x = 10;
      s.mineV2.y = depth;
      s.mineV2.z = 10;
      const st = view(s.p, s);
      send(s, { t: 'mineV2Teleport', reason: 'elevator', x: 10, y: depth, z: 10, state: st });
      return { ok: true, depth, state: st };
    },

    mineV2Recall(s) {
      const m = requireActive(s);
      if (!m) return { ok: false, error: 'inactive' };
      const tNow = now();
      if (tNow < (m.recallAt || 0)) {
        const rem = Math.ceil((m.recallAt - tNow) / 1000);
        err(s, `Recall Tether cooling down (${rem}s)`);
        return { ok: false, error: 'cooldown', remainingMs: m.recallAt - tNow };
      }
      m.recallAt = tNow + MINE.RECALL_CD_MS;
      s.mineV2.x = 10;
      s.mineV2.y = 0;
      s.mineV2.z = 10;
      const st = view(s.p, s);
      send(s, { t: 'mineV2Teleport', reason: 'recall', x: 10, y: 0, z: 10, state: st });
      return { ok: true, state: st };
    },

    mineV2Refresh(s) {
      const m = requireActive(s);
      if (!m) return { ok: false, error: 'inactive' };
      const tNow = now();
      if (tNow < (m.refreshAt || 0)) {
        const rem = Math.ceil((m.refreshAt - tNow) / 1000);
        err(s, `Shaft Refresh cooling down (${rem}s)`);
        return { ok: false, error: 'cooldown', remainingMs: m.refreshAt - tNow };
      }
      m.refreshAt = tNow + MINE.REFRESH_CD_MS;
      let nextSeed = randomSeed();
      if (nextSeed === m.seed) nextSeed = (nextSeed % 0x7ffffffe) + 1;
      m.seed = nextSeed;
      m.deltas = {};
      // Safely return player to Surface Outpost so they are not inside newly generated rock
      s.mineV2.x = 10;
      s.mineV2.y = 0;
      s.mineV2.z = 10;
      toast(s, 'Shaft refreshed with fresh rock & ore veins!', 'good');
      const st = view(s.p, s);
      send(s, { t: 'mineV2Refreshed', seed: m.seed, state: st });
      return { ok: true, seed: m.seed, state: st };
    },
  };

  return {
    enabled,
    ensure,
    view,
    handlers,
    isMined,
    markMined,
    deltaByteSize,
  };
};
