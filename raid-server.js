// ⚔️ RAIDS: the server side (rules: shared/raid.js). User 2026-11-15: "base defense & PvP raiding".
// server.js creates this once:  const raid = makeRaid({ ...helpers });  and uses raid.tick / raid.blocks (movement through a
// laser door) / raid.leave (session closed) / raid.meOf (the `me` field) / raid.snap (the 'w' snapshot fields) / raid.handlers.
// Player data: p.raid = RAID.newRaid() = { door, gun, crates: [$ values on the pad], steals, stolen, lost, kos, drops }.
// Runtime only (not saved): door damage, who is carrying a stolen crate (s.carry), supply drops.
// RULES: banked cash is never at risk; crates only drop while the owner is online and are banked into the Tower Core vault on
// log-off; nobody below RAID.RAID_LV raids or is raided; guildmates are friends (pass doors, can't steal).
const RAID = require('./shared/raid.js');

module.exports = function makeRaid(ctx) {
  const { G, send, toast, err, meState, sfxTo, bump, sessions, db, gain, prodRate, giveKey, sysChat, goHome, ownerOfTile, nearby } = ctx;
  const doors = new Map();      /* owner id -> { hp, hitAt, downUntil, warnAt } (absent = full hp) */
  const crateAt = new Map();    /* owner id -> time of the next crate */
  let drops = [], dropUid = 1, nextDrop = Date.now() + 60000;

  const R = (p) => { if (!p.raid) p.raid = RAID.newRaid(); const d = RAID.newRaid(); for (const k of Object.keys(d)) p.raid[k] ??= d[k]; return p.raid; };
  const ok = (p) => (p.level || 1) >= RAID.RAID_LV;
  const friends = (a, b) => a === b || (!!a.guild && a.guild === b.guild);
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const foot = (p) => G.footOf(p.home);
  /* the tower whose footprint (x, y) is in, or null */
  function towerAt(x, y) { const p = ownerOfTile(Math.floor(x), Math.floor(y)); return p && G.inFoot(foot(p), x, y) ? p : null; }
  function doorMax(p) { return RAID.DOORS[R(p).door] ? RAID.DOORS[R(p).door].hp : 0; }
  function doorUp(p, now = Date.now()) { if (!R(p).door) return false; const d = doors.get(p.id); return !(d && d.downUntil > now); }
  function doorHp(p, now = Date.now()) { const d = doors.get(p.id), mx = doorMax(p); return !mx ? 0 : d ? (d.downUntil > now ? 0 : d.hp) : mx; }

  /* movement: may session s walk from a to b? (a laser door blocks everyone but the owner and their guild) */
  function blocks(s, ax, ay, bx, by) {
    if (s.f > 0) return false;
    const p = towerAt(bx, by); if (!p || G.inFoot(foot(p), ax, ay)) return false;
    return doorUp(p) && !friends(p, s.p);
  }

  function bank(p, s, amt, why) { if (amt <= 0) return; gain(p, amt, s); bump(p, why, amt); }
  function returnCrate(s) {
    const c = s.carry; if (!c) return; s.carry = null;
    const o = db.players[c.from]; if (o && sessions.has(o.id) && R(o).crates.length < RAID.CRATE_MAX) R(o).crates.push(c.v); else if (o) o.vault = (o.vault || 0) + c.v;
  }
  function leave(s) {   /* log off: the crates on your pad go into your Tower Core vault; a crate you carry goes back */
    returnCrate(s);
    const r = R(s.p), v = r.crates.reduce((a, b) => a + b, 0); if (v > 0) { s.p.vault = (s.p.vault || 0) + v; r.crates = []; }
    crateAt.delete(s.p.id);
  }
  function knockOut(o, by) {
    o.zapHits = []; const c = o.carry; returnCrate(o);
    goHome(o); toast(o, `💥 ${by.p.name} knocked you out${c ? ': the crate went back on their pad' : ''}.`, 'err'); sfxTo(o, 'hit');
    R(by.p).kos++; bump(by.p, 'raidKOs'); toast(by, `💥 You knocked ${o.p.name} out of your tower!`, 'good'); send(by, meState(by)); send(o, meState(o));
  }

  function tick() {
    const now = Date.now();
    for (const s of sessions.values()) {
      const p = s.p, r = R(p);
      /* 💰 crates drop on your pad while you are online */
      if (!crateAt.has(p.id)) crateAt.set(p.id, now + RAID.CRATE_EVERY * 1000);
      if (now >= crateAt.get(p.id)) { crateAt.set(p.id, now + RAID.CRATE_EVERY * 1000); if (r.crates.length < RAID.CRATE_MAX) { r.crates.push(RAID.crateValue(prodRate(p))); send(s, meState(s)); } }
      if (s.inMine || s.inRanch || s.f > 0) { if (s.carry) { returnCrate(s); toast(s, 'The stolen crate slipped away.', 'err'); } continue; }
      /* 🏃 carrying a stolen crate: out of that tower = it's yours */
      if (s.carry) {
        const o = db.players[s.carry.from];
        if (!o || !sessions.has(o.id)) { returnCrate(s); continue; }
        if (!G.inFoot(foot(o), s.x, s.y)) {
          const v = s.carry.v; s.carry = null; bank(p, s, v, 'raidCash'); r.steals++; r.stolen += v; R(o).lost += v; bump(p, 'raidSteals');
          toast(s, `💰 Got away with ${o.name}'s crate: +$${G.fmt(v)}!`, 'good'); sfxTo(s, 'cash'); send(s, meState(s));
          const os = sessions.get(o.id); if (os) { toast(os, `💸 ${p.name} got away with a crate ($${G.fmt(v)}). A 🚪 Laser Door keeps raiders out.`, 'err'); send(os, meState(os)); }
          continue;
        }
      }
      /* the Collector Pad */
      const t = towerAt(s.x, s.y); if (!t) continue;
      const pad = RAID.padOf(G.vaultOf(t.home)); if (dist(s.x, s.y, pad.x, pad.y) > RAID.PAD_R) continue;
      const tr = R(t);
      if (t === p) { if (tr.crates.length) { const v = tr.crates.reduce((a, b) => a + b, 0); tr.crates = []; bank(p, s, v, 'crateCash'); toast(s, `💰 Banked your cash crates: +$${G.fmt(v)}`, 'good'); sfxTo(s, 'cash'); send(s, meState(s)); } continue; }
      if (s.carry || !tr.crates.length || friends(t, p) || !ok(p) || !ok(t) || !sessions.has(t.id) || now - (s.grabAt || 0) < 1500) continue;
      s.grabAt = now; s.carry = { from: t.id, v: tr.crates.shift() };
      toast(s, `💰 You grabbed a crate ($${G.fmt(s.carry.v)})! Run it out the front door before ${t.name} zaps you.`, 'good');
      const ts = sessions.get(t.id); if (ts) { toast(ts, `🚨 ${p.name} grabbed a cash crate off your pad! Zap them (Q) before they get out.`, 'err'); sfxTo(ts, 'alarm'); send(ts, meState(ts)); }
      send(s, meState(s));
    }
    /* 🚪 door repairs */
    for (const [id, d] of doors) if ((d.downUntil && d.downUntil <= now) || (!d.downUntil && now - d.hitAt > RAID.DOOR_REGEN_MS)) doors.delete(id);
    /* 📦 Capital supply drops */
    drops = drops.filter((d) => now - d.born < RAID.DROP_LIFE * 1000);
    if (now >= nextDrop) {
      nextDrop = now + (RAID.DROP_EVERY[0] + Math.random() * (RAID.DROP_EVERY[1] - RAID.DROP_EVERY[0])) * 1000;
      if (sessions.size > 0 && drops.length < 2) { const h = G.hubSites(0, 0).center; drops.push({ id: dropUid++, x: h.x - 22 + Math.random() * 44, y: h.y - 22 + Math.random() * 44, born: now }); sysChat('📦 A Supply Drop is falling into the Capital! First one there takes it.'); }
    }
    for (let k = drops.length - 1; k >= 0; k--) {
      const d = drops[k]; if (now - d.born < RAID.DROP_LAND * 1000) continue;
      for (const s of sessions.values()) {
        if (s.inMine || s.inRanch || s.f > 0 || dist(s.x, s.y, d.x, d.y) > 1.4) continue;
        drops.splice(k, 1); const v = Math.max(500, prodRate(s.p) * RAID.DROP_SECS); bank(s.p, s, v, 'dropCash'); R(s.p).drops++; bump(s.p, 'supplyDrops');
        let key = ''; if (Math.random() < RAID.DROP_KEY) { giveKey(s.p, 'common'); key = ' + 1 🔑 key'; }
        send(s, { t: 'fx', kind: 'pickup', x: d.x, y: d.y, text: `📦 Supply Drop: +$${G.fmt(v)}${key}` }); sfxTo(s, 'cash'); send(s, meState(s));
        sysChat(`📦 ${s.p.name} grabbed the Supply Drop.`); break;
      }
    }
  }

  const handlers = {
    /* buy the next Laser Door / Blaster level: { what: 'door' | 'gun' } */
    raidBuy(s, m) {
      const p = s.p, r = R(p), what = m && m.what; if (what !== 'door' && what !== 'gun') return;
      if (!ok(p)) return err(s, `Raids unlock at level ${RAID.RAID_LV}.`);
      const T = what === 'door' ? RAID.DOORS : RAID.GUNS, lv = r[what] + 1; if (lv >= T.length) return err(s, 'Maxed out.');
      const cost = (what === 'door' ? RAID.doorCost : RAID.gunCost)(lv, prodRate(p)); if (!(p.cash >= cost)) return err(s, `Not enough cash: ${T[lv].n} costs $${G.fmt(cost)}.`);
      p.cash -= cost; r[what] = lv; doors.delete(p.id); bump(p, 'cashSpent', cost); bump(p, what === 'door' ? 'doorsBought' : 'blastersBought');
      toast(s, what === 'door' ? `🚪 ${T[lv].n} installed (${T[lv].hp} hp). Only you and your guild get through.` : `⚡ ${T[lv].n} (${T[lv].dmg} damage). Q to zap.`, 'good'); sfxTo(s, 'upgrade'); send(s, meState(s));
    },
    /* ⚡ zap: { door: ownerId } shoots a laser door, { id: playerId } a raider inside your (or your guild's) tower */
    zap(s, m) {
      const p = s.p, r = R(p), now = Date.now(); if (!m || !r.gun || s.inMine || s.inRanch || s.f > 0 || s.stunUntil > now) return;
      if (now - (s.zapAt || 0) < RAID.ZAP_CD * 950) return; const dmg = RAID.GUNS[r.gun].dmg;
      if (m.door !== undefined) {
        const o = db.players[m.door]; if (!o || o === p || typeof m.door !== 'string' && typeof m.door !== 'number') return;
        if (friends(o, p)) return err(s, 'That is a friendly door.'); if (!ok(p) || !ok(o)) return err(s, `Raids need both players at level ${RAID.RAID_LV}+.`);
        if (!doorUp(o, now)) return; const F = foot(o), dx = (F.doorX0 + F.doorX1) / 2, dy = F.y1;
        if (dist(s.x, s.y, dx, dy) > RAID.ZAP_RANGE) return err(s, 'Too far away.');
        s.zapAt = now; const d = doors.get(o.id) || { hp: doorMax(o), hitAt: 0, downUntil: 0, warnAt: 0 }; d.hp -= dmg; d.hitAt = now;
        if (d.hp <= 0) { d.hp = 0; d.downUntil = now + RAID.DOOR_DOWN_MS; const os = sessions.get(o.id); if (os) { toast(os, `🚨 ${p.name} broke your Laser Door! It's back in ${RAID.DOOR_DOWN_MS / 1000} s.`, 'err'); sfxTo(os, 'alarm'); } toast(s, `🚪 ${o.name}'s door is down for ${RAID.DOOR_DOWN_MS / 1000} s. Go!`, 'good'); bump(p, 'doorsBroken'); }
        else if (now - d.warnAt > 15000) { d.warnAt = now; const os = sessions.get(o.id); if (os) toast(os, `🚨 ${p.name} is shooting your Laser Door!`, 'err'); }
        doors.set(o.id, d); cast(s, { t: 'zap', from: p.id, x: dx, y: dy, z: 1.2 }); return;
      }
      const o = sessions.get(m.id); if (!o || o === s || o.inMine || o.inRanch || o.f > 0) return;
      const t = towerAt(o.x, o.y); if (!t || t === o.p || friends(t, o.p) || !friends(t, p)) return err(s, 'You can only zap raiders inside your own (or your guild\'s) tower.');
      if (dist(s.x, s.y, o.x, o.y) > RAID.ZAP_RANGE) return err(s, 'Too far away.');
      s.zapAt = now; o.stunUntil = Math.max(o.stunUntil || 0, now + RAID.STUN_MS); o.zapHits = (o.zapHits || []).filter((h) => now - h < RAID.KO_WINDOW); o.zapHits.push(now);
      cast(s, { t: 'zap', from: p.id, x: o.x, y: o.y, z: 1.1, hit: o.p.id });
      if (o.zapHits.length >= RAID.KO_HITS) knockOut(o, s); else toast(o, `⚡ ${p.name} zapped you! (${o.zapHits.length}/${RAID.KO_HITS})`, 'err');
    },
  };
  /* test cheat (only with RAID_TEST=1, scripts/test-raid-server.js): { level, crates, tp: [x, y], drop: [x, y], online } */
  if (process.env.RAID_TEST === '1') handlers.raidDev = (s, m) => {
    const p = s.p, now = Date.now(); if (m.level) p.level = m.level | 0;
    if (m.crates) { R(p).crates = Array(Math.min(RAID.CRATE_MAX, m.crates | 0)).fill(1000); }
    if (Array.isArray(m.tp)) { s.f = 0; s.towerId = null; s.x = +m.tp[0]; s.y = +m.tp[1]; s.lastMove = now; ctx.setPos(s, s.x, s.y); }
    if (Array.isArray(m.drop)) drops.push({ id: dropUid++, x: +m.drop[0], y: +m.drop[1], born: now - RAID.DROP_LAND * 1000 });
    send(s, meState(s));
  };
  function cast(s, msg) { for (const o of nearby(s)) send(o, msg); }

  /* 'w' snapshot fields for session s: bases near it { ownerId: [crates, door lv, door hp 0..1, home cx, home cy] } and drops */
  function snap(s, chunks) {
    const now = Date.now(), bases = {};
    for (const p of chunks) { const r = R(p), mx = doorMax(p); bases[p.id] = [sessions.has(p.id) ? r.crates.length : 0, r.door, mx ? +(doorHp(p, now) / mx).toFixed(2) : 0, p.home[0], p.home[1]]; }
    const near = s.chunk && G.parseCk(s.chunk).every((v) => Math.abs(v - 3.5) < 8);
    return { raid: bases, drops: near ? drops.map((d) => ({ id: d.id, x: +d.x.toFixed(1), y: +d.y.toFixed(1), age: now - d.born })) : [] };
  }
  function meOf(s) {
    const p = s.p, r = R(p), prod = prodRate(p);
    return { door: r.door, gun: r.gun, crates: r.crates.length, crateV: r.crates.reduce((a, b) => a + b, 0), ok: ok(p), carry: s.carry ? s.carry.v : 0,
      doorHp: doorHp(p), doorMax: doorMax(p), doorCost: RAID.doorCost(r.door + 1, prod), gunCost: RAID.gunCost(r.gun + 1, prod),
      steals: r.steals, stolen: r.stolen, lost: r.lost, kos: r.kos, drops: r.drops, nextCrate: Math.max(0, (crateAt.get(p.id) || 0) - Date.now()) };
  }
  return { R, tick, blocks, leave, snap, meOf, handlers, RAID };
};
