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
  const nowFn = typeof ctx.now === 'function' ? ctx.now : () => Date.now();
  const doors = new Map();      /* owner id -> { hp, hitAt, downUntil, warnAt, lastBy, lastByName, breachBy, breachGrabbed } (absent = full hp) */
  const crateAt = new Map();    /* owner id -> time of the next crate */
  let drops = [], dropUid = 1, nextDrop = nowFn() + 60000;

  const R = (p) => { if (!p.raid) p.raid = RAID.newRaid(); const d = RAID.newRaid(); for (const k of Object.keys(d)) p.raid[k] ??= d[k]; return p.raid; };
  const ok = (p) => (p.level || 1) >= RAID.RAID_LV;
  const friends = (a, b) => a === b || (!!a.guild && a.guild === b.guild);
  const inSideMode = (ss) => !!(ss && (ss.inMine || ss.inBsm || ss.inPkr));
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const foot = (p) => G.footOf(p.home);
  /* the tower whose footprint (x, y) is in, or null */
  function towerAt(x, y) { const p = ownerOfTile(Math.floor(x), Math.floor(y)); return p && G.inFoot(foot(p), x, y) ? p : null; }
  function doorMax(p) { return RAID.DOORS[R(p).door] ? RAID.DOORS[R(p).door].hp : 0; }
  function doorUp(p, now = nowFn()) { if (!R(p).door) return false; const d = doors.get(p.id); return !(d && d.downUntil > now); }
  function doorHp(p, now = nowFn()) { const d = doors.get(p.id), mx = doorMax(p); return !mx ? 0 : d ? (d.downUntil > now ? 0 : d.hp) : mx; }
  function someoneCarryingFrom(ownerId) { for (const ss of sessions.values()) if (ss.carry && ss.carry.from === ownerId) return ss; return null; }
  function activeRaidOn(ownerId, now = nowFn()) {
    const carrier = someoneCarryingFrom(ownerId);
    if (carrier) return { by: carrier.p.id, name: carrier.p.name, escapeUntil: carrier.carry.escapeUntil || 0, carry: carrier.carry.v };
    const d = doors.get(ownerId);
    if (d && (d.downUntil > now || (d.hitAt && now - d.hitAt < RAID.DOOR_REGEN_MS))) return { by: d.lastBy || null, name: d.lastByName || 'Raider', escapeUntil: 0, carry: 0 };
    return null;
  }

  /* movement: may session s walk from a to b? (a laser door blocks everyone but the owner and their guild) */
  function blocks(s, ax, ay, bx, by) {
    if (s.f > 0) return false;
    const p = towerAt(bx, by); if (!p || G.inFoot(foot(p), ax, ay)) return false;
    return doorUp(p) && !friends(p, s.p);
  }

  function bank(p, s, amt, why) { if (amt <= 0) return; gain(p, amt, s); bump(p, why, amt); }
  function returnCrate(s) {
    const c = s && s.carry; if (!c) return null; s.carry = null;
    const o = db.players[c.from]; if (o && sessions.has(o.id) && R(o).crates.length < RAID.CRATE_MAX) R(o).crates.push(c.v); else if (o) o.vault = (o.vault || 0) + c.v;
    return { c, o };
  }
  function dropCarry(s, reason) {
    if (!s || !s.carry) return false;
    const res = returnCrate(s); if (!res) return false;
    toast(s, reason ? `The stolen crate slipped away (${reason}).` : 'The stolen crate slipped away.', 'err');
    send(s, meState(s));
    const os = res.o && sessions.get(res.o.id);
    if (os) { toast(os, `📦 ${s.p.name} dropped your crate — returned to your pad.`, 'good'); send(os, meState(os)); }
    return true;
  }
  function leave(s) {   /* log off: the crates on your pad go into your Tower Core vault; a crate you carry goes back */
    const res = returnCrate(s);
    if (res && res.o) { const os = sessions.get(res.o.id); if (os) send(os, meState(os)); }
    const r = R(s.p), v = r.crates.reduce((a, b) => a + b, 0); if (v > 0) { s.p.vault = (s.p.vault || 0) + v; r.crates = []; }
    crateAt.delete(s.p.id);
  }
  function knockOut(o, by) {
    o.zapHits = []; const c = o.carry; returnCrate(o);
    goHome(o); toast(o, `💥 ${by.p.name} knocked you out${c ? ': the crate went back on their pad' : ''}.`, 'err'); sfxTo(o, 'hit');
    R(by.p).kos++; bump(by.p, 'raidKOs'); toast(by, `💥 You knocked ${o.p.name} out of your tower!`, 'good'); send(by, meState(by)); send(o, meState(o));
  }

  function tick() {
    const now = nowFn();
    for (const s of sessions.values()) {
      const p = s.p, r = R(p);
      /* 💰 crates drop on your pad while you are online */
      if (!crateAt.has(p.id)) crateAt.set(p.id, now + RAID.CRATE_EVERY * 1000);
      if (now >= crateAt.get(p.id)) { crateAt.set(p.id, now + RAID.CRATE_EVERY * 1000); if (r.crates.length < RAID.CRATE_MAX) { r.crates.push(RAID.crateValue(prodRate(p))); send(s, meState(s)); } }
      if (inSideMode(s) || s.f > 0) { if (s.carry) dropCarry(s, s.f > 0 ? 'left ground floor' : 'entered side mode'); continue; }
      /* 🏃 carrying a stolen crate: exiting the door starts an 8 s interruptible escape countdown; 15 s max carry inside */
      if (s.carry) {
        const o = db.players[s.carry.from];
        if (!o || !sessions.has(o.id)) { returnCrate(s); send(s, meState(s)); continue; }
        if (!G.inFoot(foot(o), s.x, s.y)) {
          if (!s.carry.escapeUntil) {
            s.carry.escapeUntil = now + RAID.ESCAPE_MS;
            toast(s, `🏃 Escaping with ${o.name}'s crate! Hold out for ${RAID.ESCAPE_MS / 1000}s!`, 'good');
            const os = sessions.get(o.id); if (os) { toast(os, `🚨 ${p.name} exited with your crate! Zap them within ${RAID.ESCAPE_MS / 1000}s to recover it!`, 'err'); sfxTo(os, 'alarm'); send(os, meState(os)); }
            send(s, meState(s));
          } else if (now >= s.carry.escapeUntil) {
            const rawV = s.carry.v; s.carry = null;
            const payout = Math.min(rawV, Math.max(RAID.PAYOUT_CAP_MIN, Math.round((ctx.prodRate?.(p) || 10) * RAID.PAYOUT_CAP_SECS)));
            bank(p, s, payout, 'raidCash'); r.steals++; r.stolen += payout; bump(p, 'raidSteals');
            const refund = Math.round(rawV * RAID.INSURANCE_PCT), bountyAmt = Math.max(0, rawV - refund);
            o.vault = (o.vault || 0) + refund;
            const or = R(o); or.lost += rawV; or.shieldUntil = now + RAID.VICTIM_SHIELD_MS;
            or.bounty = { from: p.id, name: p.name, amt: (or.bounty ? or.bounty.amt : 0) + bountyAmt, until: now + RAID.BOUNTY_WAIT_MS };
            toast(s, `💰 Got away with ${o.name}'s crate: +$${G.fmt(payout)}!`, 'good'); sfxTo(s, 'cash'); send(s, meState(s));
            const os = sessions.get(o.id); if (os) { toast(os, `💸 ${p.name} got away with a crate ($${G.fmt(rawV)}). Insurance refunded $${G.fmt(refund)} to your vault + $${G.fmt(bountyAmt)} bounty!`, 'err'); send(os, meState(os)); }
          }
          continue;
        }
        if (s.carry.expiresAt && now >= s.carry.expiresAt) { dropCarry(s, 'timed out'); continue; }
      }
      /* the Collector Pad */
      const t = towerAt(s.x, s.y); if (!t) continue;
      const pad = RAID.padOf(G.vaultOf(t.home)); if (dist(s.x, s.y, pad.x, pad.y) > RAID.PAD_R) continue;
      const tr = R(t);
      if (t === p) { if (tr.crates.length) { const v = tr.crates.reduce((a, b) => a + b, 0); tr.crates = []; bank(p, s, v, 'crateCash'); toast(s, `💰 Banked your cash crates: +$${G.fmt(v)}`, 'good'); sfxTo(s, 'cash'); send(s, meState(s)); } continue; }
      if (s.carry || !tr.crates.length || friends(t, p) || !ok(p) || !ok(t) || r.peaceful || tr.peaceful || now - (s.grabAt || 0) < 1500) continue;
      const ts = sessions.get(t.id); if (!ts || inSideMode(ts)) continue;
      if (someoneCarryingFrom(t.id)) continue;
      const d = doors.get(t.id), breachOk = !!(d && d.downUntil > now && d.breachBy === p.id && !d.breachGrabbed);
      if ((tr.shieldUntil || 0) > now && !breachOk) continue;
      if (breachOk) d.breachGrabbed = true;
      s.grabAt = now; s.carry = { from: t.id, v: tr.crates.shift(), at: now, expiresAt: now + RAID.CARRY_MAX_MS, escapeUntil: 0 };
      toast(s, `💰 You grabbed a crate ($${G.fmt(s.carry.v)})! Run it out the front door before ${t.name} zaps you.`, 'good');
      toast(ts, `🚨 ${p.name} grabbed a cash crate off your pad! Zap them (Q) before they get out.`, 'err'); sfxTo(ts, 'alarm'); send(ts, meState(ts));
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
        if (inSideMode(s) || s.f > 0 || dist(s.x, s.y, d.x, d.y) > 1.4) continue;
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
    /* 🕊️ toggle Peaceful Mode (24 h switch cooldown; cannot raid or be raided) */
    raidTogglePeace(s) {
      const p = s.p, r = R(p), now = nowFn();
      if (r.peaceChangedAt && now - r.peaceChangedAt < RAID.PEACE_CD_MS) {
        const hrs = Math.ceil((RAID.PEACE_CD_MS - (now - r.peaceChangedAt)) / 3600000);
        return err(s, `You can switch Peaceful Mode again in ${hrs}h.`);
      }
      if (!r.peaceful && s.carry) dropCarry(s, 'Peaceful Mode');
      r.peaceful = !r.peaceful; r.peaceChangedAt = now;
      toast(s, r.peaceful ? '🕊️ Peaceful Mode ON — you cannot raid or be raided (24h cooldown).' : '⚔️ Peaceful Mode OFF — raids enabled (24h cooldown).', 'good');
      send(s, meState(s));
    },
    /* 🚨 teleport victim to their ground-floor lobby when their tower is under raid */
    raidDefend(s) {
      const now = nowFn();
      if (!activeRaidOn(s.p.id, now)) return err(s, 'Your tower is not currently under raid.');
      if (typeof ctx.defendHome === 'function') ctx.defendHome(s);
      else if (typeof goHome === 'function') goHome(s);
      toast(s, '🚨 Teleported to your ground-floor lobby to defend!', 'good');
      send(s, meState(s));
    },
    /* 💰 claim 25% raid bounty after 15 min wait */
    raidClaimBounty(s) {
      const p = s.p, r = R(p), now = nowFn();
      if (!r.bounty || !(r.bounty.amt > 0)) return err(s, 'No active bounty to claim.');
      if (now < r.bounty.until) {
        const mins = Math.ceil((r.bounty.until - now) / 60000);
        return err(s, `Bounty unlocks in ${mins}m (or zap the raider now!).`);
      }
      const amt = r.bounty.amt; r.bounty = null;
      bank(p, s, amt, 'bountyCash');
      toast(s, `💰 Claimed raid bounty: +$${G.fmt(amt)}!`, 'good'); sfxTo(s, 'cash'); send(s, meState(s));
    },
    /* ⚡ zap: { door: ownerId } shoots a laser door, { id: playerId } a raider inside your tower or carrying your crate */
    zap(s, m) {
      const p = s.p, r = R(p), now = nowFn(); if (!m || !r.gun || inSideMode(s) || s.f > 0 || s.stunUntil > now) return;
      if (now - (s.zapAt || 0) < RAID.ZAP_CD * 950) return; const dmg = RAID.GUNS[r.gun].dmg;
      if (m.door !== undefined) {
        const o = db.players[m.door]; if (!o || o === p || (typeof m.door !== 'string' && typeof m.door !== 'number')) return;
        if (friends(o, p)) return err(s, 'That is a friendly door.'); if (!ok(p) || !ok(o)) return err(s, `Raids need both players at level ${RAID.RAID_LV}+.`);
        if (r.peaceful) return err(s, 'Disable Peaceful Mode to raid.'); if (R(o).peaceful) return err(s, `${o.name} is in Peaceful Mode.`);
        const os = sessions.get(o.id); if (inSideMode(os)) return err(s, `${o.name} is away in a side mode — their tower is protected.`);
        if ((R(o).shieldUntil || 0) > now) return err(s, `${o.name}'s tower is shielded from raids.`);
        if (!doorUp(o, now)) return; const F = foot(o), dx = (F.doorX0 + F.doorX1) / 2, dy = F.y1;
        if (dist(s.x, s.y, dx, dy) > RAID.ZAP_RANGE) return err(s, 'Too far away.');
        s.zapAt = now; const maxHp = doorMax(o), capDmg = Math.min(dmg, Math.ceil(maxHp * RAID.DOOR_HIT_CAP));
        const d = doors.get(o.id) || { hp: maxHp, hitAt: 0, downUntil: 0, warnAt: 0, lastBy: null, lastByName: '', breachBy: null, breachGrabbed: false };
        d.hp -= capDmg; d.hitAt = now; d.lastBy = p.id; d.lastByName = p.name;
        if (d.hp <= 0) {
          d.hp = 0; d.downUntil = now + RAID.DOOR_DOWN_MS; d.breachBy = p.id; d.breachGrabbed = false;
          R(o).shieldUntil = now + RAID.VICTIM_SHIELD_MS;
          if (os) { toast(os, `🚨 ${p.name} broke your Laser Door! It's back in ${RAID.DOOR_DOWN_MS / 1000} s.`, 'err'); sfxTo(os, 'alarm'); send(os, meState(os)); }
          toast(s, `🚪 ${o.name}'s door is down for ${RAID.DOOR_DOWN_MS / 1000} s. Go!`, 'good'); bump(p, 'doorsBroken');
        } else if (now - d.warnAt > 15000) {
          d.warnAt = now; if (os) { toast(os, `🚨 ${p.name} is shooting your Laser Door!`, 'err'); send(os, meState(os)); }
        }
        doors.set(o.id, d); cast(s, { t: 'zap', from: p.id, x: dx, y: dy, z: 1.2 }); return;
      }
      const o = sessions.get(m.id); if (!o || o === s || inSideMode(o) || o.f > 0) return;
      const carryingOurs = !!(o.carry && db.players[o.carry.from] && friends(db.players[o.carry.from], p));
      const t = towerAt(o.x, o.y);
      const inOurTower = !!(t && t !== o.p && !friends(t, o.p) && friends(t, p));
      const bountyTarget = !!(r.bounty && r.bounty.amt > 0 && r.bounty.from === o.p.id);
      if (!carryingOurs && !inOurTower && !bountyTarget) return err(s, 'You can only zap raiders inside your own (or your guild\'s) tower, or carrying your crate.');
      if (dist(s.x, s.y, o.x, o.y) > RAID.ZAP_RANGE) return err(s, 'Too far away.');
      s.zapAt = now; o.stunUntil = Math.max(o.stunUntil || 0, now + RAID.STUN_MS); o.zapHits = (o.zapHits || []).filter((h) => now - h < RAID.KO_WINDOW); o.zapHits.push(now);
      cast(s, { t: 'zap', from: p.id, x: o.x, y: o.y, z: 1.1, hit: o.p.id });
      if (bountyTarget) {
        const amt = r.bounty.amt; r.bounty = null;
        bank(p, s, amt, 'bountyCash');
        toast(s, `🎯 Zapped ${o.p.name} and reclaimed your $${G.fmt(amt)} bounty!`, 'good'); sfxTo(s, 'cash'); send(s, meState(s));
      }
      if (o.zapHits.length >= RAID.KO_HITS) knockOut(o, s); else toast(o, `⚡ ${p.name} zapped you! (${o.zapHits.length}/${RAID.KO_HITS})`, 'err');
    },
  };
  /* test cheat (only with RAID_TEST=1, scripts/test-raid-server.js): { level, crates, tp: [x, y], drop: [x, y], online } */
  if (process.env.RAID_TEST === '1') handlers.raidDev = (s, m) => {
    const p = s.p, now = nowFn(); if (m.level) p.level = m.level | 0;
    if (m.crates) { R(p).crates = Array(Math.min(RAID.CRATE_MAX, m.crates | 0)).fill(1000); }
    if (Array.isArray(m.tp)) { s.f = 0; s.towerId = null; s.x = +m.tp[0]; s.y = +m.tp[1]; s.lastMove = now; ctx.setPos(s, s.x, s.y); }
    if (Array.isArray(m.drop)) drops.push({ id: dropUid++, x: +m.drop[0], y: +m.drop[1], born: now - RAID.DROP_LAND * 1000 });
    send(s, meState(s));
  };
  function cast(s, msg) { for (const o of nearby(s)) send(o, msg); }

  /* 'w' snapshot fields for session s: bases near it { ownerId: [crates, door lv, door hp 0..1, home cx, home cy] } and drops */
  function snap(s, chunks) {
    const now = nowFn(), bases = {};
    for (const p of chunks) { const r = R(p), mx = doorMax(p); bases[p.id] = [sessions.has(p.id) ? r.crates.length : 0, r.door, mx ? +(doorHp(p, now) / mx).toFixed(2) : 0, p.home[0], p.home[1]]; }
    const near = s.chunk && G.parseCk(s.chunk).every((v) => Math.abs(v - 3.5) < 8);
    const escapes = [];
    for (const o of sessions.values()) if (o.carry && o.carry.escapeUntil > now) escapes.push({ id: o.p.id, x: +o.x.toFixed(1), y: +o.y.toFixed(1), until: o.carry.escapeUntil });
    return { raid: bases, drops: near ? drops.map((d) => ({ id: d.id, x: +d.x.toFixed(1), y: +d.y.toFixed(1), age: now - d.born })) : [], escapes };
  }
  function meOf(s) {
    const p = s.p, r = R(p), prod = prodRate(p), now = nowFn();
    return { door: r.door, gun: r.gun, crates: r.crates.length, crateV: r.crates.reduce((a, b) => a + b, 0), ok: ok(p),
      carry: s.carry ? s.carry.v : 0, carryExpiresAt: s.carry ? s.carry.expiresAt : 0, escapeUntil: s.carry ? (s.carry.escapeUntil || 0) : 0, carrySlow: s.carry ? RAID.CARRY_SLOW : 1,
      doorHp: doorHp(p, now), doorMax: doorMax(p), doorCost: RAID.doorCost(r.door + 1, prod), gunCost: RAID.gunCost(r.gun + 1, prod),
      shieldUntil: r.shieldUntil && r.shieldUntil > now ? r.shieldUntil : 0, peaceful: !!r.peaceful,
      peaceCdUntil: r.peaceChangedAt && r.peaceChangedAt + RAID.PEACE_CD_MS > now ? r.peaceChangedAt + RAID.PEACE_CD_MS : 0,
      bounty: r.bounty && r.bounty.amt > 0 ? { from: r.bounty.from, name: r.bounty.name || '', amt: r.bounty.amt, until: r.bounty.until } : null,
      underRaid: activeRaidOn(p.id, now),
      steals: r.steals, stolen: r.stolen, lost: r.lost, kos: r.kos, drops: r.drops, nextCrate: Math.max(0, (crateAt.get(p.id) || 0) - now) };
  }
  return { R, tick, blocks, leave, dropCarry, snap, meOf, view: meOf, handlers, RAID };
};
