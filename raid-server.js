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

  const R = (p) => {
    if (!p.raid) p.raid = RAID.newRaid();
    const d = RAID.newRaid();
    for (const k of Object.keys(d)) p.raid[k] ??= d[k];
    p.raid.heistStreak = Math.max(0, Math.min(RAID.HEIST_STREAK_MAX, Math.floor(p.raid.heistStreak || 0)));
    return p.raid;
  };
  const ensure = R;
  const isPad = (p) => (typeof ctx.padPlayer === 'function' ? !!ctx.padPlayer(p) : false);
  /* fixed $ minimums are capped for pad towers, so an early crate can't buy a whole floor */
  const fixed = (p, n) => (isPad(p) && typeof ctx.fixedCap === 'function' ? Math.min(n, ctx.fixedCap(p)) : n);
  const bigEnough = (p) => !isPad(p) || (p.padProto.unlockedFloors || 0) >= RAID.PAD_FLOOR || (p.padProto.prestige || 0) > 0;
  const ok = (p) => (p.level || 1) >= RAID.RAID_LV && bigEnough(p);
  const needText = (p) => ((p.level || 1) < RAID.RAID_LV ? `level ${RAID.RAID_LV}` : `Floor ${RAID.PAD_FLOOR}`);
  /* cash that goes back to its owner: pad towers have no Tower Core, so it lands in their (safe) wallet; others: the vault */
  const giveBack = (p, v) => { if (!(v > 0)) return; if (isPad(p)) gain(p, v, null); else p.vault = (p.vault || 0) + v; };
  const cdLeft = (p, key, now) => Math.max(0, (R(p).hits[key] || 0) + RAID.PAIR_CD_MS - now);
  const markHit = (p, key, now) => { const h = R(p).hits; for (const k of Object.keys(h)) if (now - h[k] > RAID.PAIR_CD_MS) delete h[k]; h[key] = now; };
  /* why p can't raid o right now (null = go ahead). One place for the door, the grab and the target list. */
  function whyNot(p, o, now = nowFn()) {
    const r = R(p), or = R(o), os = sessions.get(o.id);
    if (o === p) return 'That is your own tower.';
    if (friends(o, p)) return `${o.name} is in your guild.`;
    if (!ok(p)) return `Raids unlock for you at ${needText(p)}.`;
    if (!ok(o)) return `${o.name} is still new (protected until ${needText(o)}).`;
    if (r.peaceful) return 'Disable Peaceful Mode to raid.';
    if (or.peaceful) return `${o.name} is in Peaceful Mode.`;
    if (!os) return `${o.name} is offline (protected).`;
    if (inSideMode(os)) return `${o.name} is away in a side mode — their tower is protected.`;
    const d = doors.get(o.id), mine = !!(d && d.downUntil > now && d.breachBy === p.id && !d.breachGrabbed);
    if ((or.shieldUntil || 0) > now && !mine) return `${o.name}'s tower is shielded from raids (${Math.ceil((or.shieldUntil - now) / 60000)} min).`;
    const cd = cdLeft(p, o.id, now); if (cd > 0) return `You robbed ${o.name} recently. Again in ${Math.ceil(cd / 60000)} min; pick someone else.`;
    if (prodRate(p) > Math.max(1, prodRate(o)) * RAID.SIZE_MAX) return `${o.name}'s tower is far too small for you. Pick someone your size.`;
    return null;
  }
  const friends = (a, b) => a === b || (!!a.guild && a.guild === b.guild);
  const inSideMode = (ss) => !!(ss && (ss.inMine || ss.inBsm || ss.inPkr || ss.inPads));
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
  function collectOwnVault(s, p, pad) {
    const r = R(p);
    /* a pad tower has no Tower Core to walk to: anything left in the old vault is handed out here too */
    const old = isPad(p) ? Math.floor(p.vault || 0) : 0; if (old > 0) { p.vault = 0; bank(p, s, old, 'vaultCash'); toast(s, `💰 Collected $${G.fmt(old)} from your old Tower Core vault.`, 'good'); if (!r.crates.length) send(s, meState(s)); }
    if (!r.crates.length) return false;
    const count = r.crates.length;
    const v = r.crates.reduce((a, b) => a + b, 0);
    s.vaultFullTold = false;
    r.crates = [];
    bank(p, s, v, 'crateCash');
    bump(p, 'vaultCratesCollected', count);
    send(s, { t: 'fx', kind: 'pickup', x: pad.x, y: pad.y, text: `🏦 Vault Bay (${count}): +$${G.fmt(v)}` });
    toast(s, `🏦 Collected ${count} Vault Bay crate${count > 1 ? 's' : ''}: +$${G.fmt(v)}!`, 'good');
    sfxTo(s, 'cash');
    send(s, meState(s));
    return true;
  }
  function spawnDrop(opts = {}) {
    const now = nowFn();
    const h = G.hubSites(0, 0).center;
    const tier = (opts.tier && RAID.DROP_TIERS[opts.tier]) ? opts.tier : RAID.rollDropTier(ctx.rng);
    const T = RAID.DROP_TIERS[tier];
    const x = opts.x !== undefined ? +opts.x : h.x - 22 + Math.random() * 44;
    const y = opts.y !== undefined ? +opts.y : h.y - 22 + Math.random() * 44;
    const born = opts.landed ? now - RAID.DROP_LAND * 1000 : now;
    const d = { id: dropUid++, x, y, born, tier };
    drops.push(d);
    if (!opts.silent) {
      sysChat(`${T.emoji} A ${T.name} (${T.mult}×${T.key ? ' + 🔑 Key' : ''}) is falling into the Capital! First one there takes it.`);
    }
    return d;
  }
  function returnCrate(s) {
    const c = s && s.carry; if (!c) return null; s.carry = null;
    const o = db.players[c.from]; if (o && sessions.has(o.id) && R(o).crates.length < RAID.CRATE_MAX) R(o).crates.push(c.v); else if (o) giveBack(o, c.v);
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
  function leave(s) { s.solo = null;   /* log off: the crates on your pad go into your Tower Core vault; a crate you carry goes back */
    const res = returnCrate(s);
    if (res && res.o) { const os = sessions.get(res.o.id); if (os) send(os, meState(os)); }
    const r = R(s.p), v = r.crates.reduce((a, b) => a + b, 0); if (v > 0) { giveBack(s.p, v); r.crates = []; }
    crateAt.delete(s.p.id);
  }
  function knockOut(o, by) {
    o.zapHits = []; const c = o.carry; returnCrate(o);
    R(o.p).heistStreak = 0;
    goHome(o); toast(o, `💥 ${by.p.name} knocked you out${c ? ': the crate went back on their pad' : ''}.`, 'err'); sfxTo(o, 'hit');
    const now = nowFn(); let pay = 0;   /* 🛡️ defending pays: a minute of your income, once per raider every PAIR_CD_MS */
    if (ok(by.p) && ok(o.p) && !cdLeft(by.p, 'k' + o.p.id, now)) { markHit(by.p, 'k' + o.p.id, now); pay = Math.round(Math.max(fixed(by.p, RAID.PAYOUT_CAP_MIN), prodRate(by.p) * RAID.DEFEND_SECS)); bank(by.p, by, pay, 'defendCash'); }
    R(by.p).kos++; bump(by.p, 'raidKOs'); toast(by, `💥 You knocked ${o.p.name} out!${pay ? ` Defence reward: +$${G.fmt(pay)}` : ''}`, 'good'); send(by, meState(by)); send(o, meState(o));
  }

  /* ===== 🤖 solo raids (rules: RAID.SOLO). s.solo lives only in memory: { tier, x, y, at, hp, g: [guard hp], shots, hits, carry } */
  const soloPack = (s, now = nowFn()) => { const q = s.solo; return { t: 'solo', s: q ? { tier: q.tier, x: q.x, y: q.y, ms: now - q.at, hp: q.hp, g: q.g, hits: q.hits, lives: q.lives, carry: q.carry, loot: q.loot } : null }; };
  function whyNotSolo(s, tier, now = nowFn()) {
    const p = s.p, r = R(p), T = RAID.SOLO[tier]; if (!T) return 'No such vault.';
    if (!ok(p)) return `Raids unlock for you at ${needText(p)}.`;
    if ((p.level || 1) < T.lv) return `Needs level ${T.lv}.`; if (r.gun < T.gun) return `Needs the ${RAID.GUNS[T.gun].n}.`;
    if (r.soloAt > now) return `Next solo raid in ${Math.ceil((r.soloAt - now) / 60000)} min.`;
    return null;
  }
  function soloEnd(s, won, why) {
    const q = s.solo; if (!q) return; const p = s.p, r = R(p), now = nowFn(); s.solo = null; s.zapHits = [];
    if (won) {
      const pay = RAID.soloLoot(q.tier, prodRate(p), fixed(p, RAID.PAYOUT_CAP_MIN)); r.soloAt = now + RAID.SOLO_CD_MS; r.solos++; r.soloBest = Math.max(r.soloBest || 0, q.tier + 1);
      bank(p, s, pay, 'soloCash'); bump(p, 'soloRaids'); toast(s, `💰 You cleaned out the ${RAID.SOLO[q.tier].n}: +$${G.fmt(pay)}!`, 'good'); sfxTo(s, 'cash');
    } else if (why) { toast(s, `🤖 ${why} The vault got away. Try again in ${RAID.SOLO_FAIL_MS / 60000} min.`, 'err'); sfxTo(s, 'hit'); }
    send(s, soloPack(s, now)); send(s, meState(s));
  }
  function soloTick(s, now) {
    const q = s.solo, T = RAID.SOLO[q.tier], d = dist(s.x, s.y, q.x, q.y);
    if (inSideMode(s) || s.f > 0 || d > 40) return soloEnd(s, false, 'You left the raid.');
    if (now - q.at > RAID.SOLO_MS) return soloEnd(s, false, 'Out of time!');
    if (q.carry && d > RAID.SOLO_R) return soloEnd(s, true);
    if (!q.carry && q.hp <= 0 && d < RAID.SOLO_GRAB) { q.carry = true; toast(s, '💰 Got the crate! Run out of the ring!', 'good'); sfxTo(s, 'alarm'); send(s, soloPack(s, now)); }
    for (let i = 0; i < q.g.length; i++) {   /* a guard marks where you stand, the shot lands there SOLO_AIM_MS later */
      if (q.g[i] <= 0 || now < q.next[i]) continue; q.next[i] = now + RAID.SOLO_SHOT_EVERY;
      const g = RAID.soloGuard(q, i, q.g.length, now - q.at); if (dist(g.x, g.y, s.x, s.y) > RAID.SOLO_RANGE) continue;
      q.shots.push({ x: s.x, y: s.y, at: now + RAID.SOLO_AIM_MS }); send(s, { t: 'soloShot', x: +s.x.toFixed(2), y: +s.y.toFixed(2), ms: RAID.SOLO_AIM_MS, i });
    }
    let hit = false; q.shots = q.shots.filter((z) => { if (now < z.at) return true; if (dist(s.x, s.y, z.x, z.y) <= RAID.SOLO_SHOT_R) hit = true; return false; });
    if (hit) { q.hits++; sfxTo(s, 'hit');
      if (q.hits >= q.lives) { goHome(s); return soloEnd(s, false, 'The guards knocked you out.'); }
      toast(s, `⚡ Hit! ${q.lives - q.hits} more and you are out. Step out of the red circles.`, 'err'); send(s, soloPack(s, now)); }
  }

  function tick() {
    const now = nowFn();
    for (const s of sessions.values()) if (s.solo) soloTick(s, now);
    for (const s of sessions.values()) {
      const p = s.p, r = R(p);
      /* 💰 crates drop on your pad while you are online */
      if (!crateAt.has(p.id)) crateAt.set(p.id, now + RAID.CRATE_EVERY * 1000);
      if (now >= crateAt.get(p.id)) { crateAt.set(p.id, now + RAID.CRATE_EVERY * 1000); if (r.crates.length < RAID.CRATE_MAX) { r.crates.push(RAID.crateValue(prodRate(p), r.door, fixed(p, RAID.CRATE_MIN))); if (r.crates.length >= RAID.CRATE_MAX && !s.vaultFullTold) { s.vaultFullTold = true; toast(s, `🏦 Your Vault Bay is full: ${r.crates.length} crates ($${G.fmt(r.crates.reduce((a, b) => a + b, 0))}) by your front door on Floor 1. Walk over them to bank the cash${ok(p) ? ' before somebody steals one' : ''}.`, 'info'); } send(s, meState(s)); } }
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
            const basePayout = RAID.lootOf(rawV, prodRate(p), fixed(p, RAID.PAYOUT_CAP_MIN));
            const streakMult = RAID.heistMult(r.heistStreak);
            const payout = Math.round(basePayout * streakMult);
            bank(p, s, payout, 'raidCash'); r.steals++; r.stolen += payout;
            r.heistStreak = Math.min(RAID.HEIST_STREAK_MAX, (r.heistStreak || 0) + 1);
            bump(p, 'raidSteals'); markHit(p, o.id, now);
            const refund = Math.round(rawV * RAID.INSURANCE_PCT), bountyAmt = Math.max(0, rawV - refund);
            giveBack(o, refund);
            const or = R(o); or.lost += rawV; or.shieldUntil = now + RAID.VICTIM_SHIELD_MS;
            or.bounty = { from: p.id, name: p.name, amt: (or.bounty ? or.bounty.amt : 0) + bountyAmt, until: now + RAID.BOUNTY_WAIT_MS };
            const streakTag = streakMult > 1 ? ` (🔥 ${streakMult}× streak!)` : '';
            toast(s, `💰 Got away with ${o.name}'s crate: +$${G.fmt(payout)}${streakTag}!`, 'good'); sfxTo(s, 'cash'); send(s, meState(s));
            const os = sessions.get(o.id); if (os) { toast(os, `💸 ${p.name} got away with a crate ($${G.fmt(rawV)}). Insurance paid you $${G.fmt(refund)}; zap them for the other $${G.fmt(bountyAmt)}, or claim it in 15 min (⚔️ Raid). No more raids on you for ${RAID.VICTIM_SHIELD_MS / 60000} min.`, 'err'); send(os, meState(os)); }
          }
          continue;
        }
        if (s.carry.expiresAt && now >= s.carry.expiresAt) { dropCarry(s, 'timed out'); continue; }
      }
      /* the Tower Vault Bay */
      const t = towerAt(s.x, s.y); if (!t) continue;
      const pad = RAID.padOf(G.vaultOf(t.home), foot(t)); if (dist(s.x, s.y, pad.x, pad.y) > RAID.PAD_R) continue;
      const tr = R(t);
      if (t === p) { collectOwnVault(s, p, pad); continue; }
      if (s.carry || !tr.crates.length || now - (s.grabAt || 0) < 1500) continue;
      { const why = whyNot(p, t, now); if (why) { if (!friends(t, p) && now - (s.whyAt || 0) > 8000) { s.whyAt = now; err(s, why); } continue; } }
      const ts = sessions.get(t.id);
      if (someoneCarryingFrom(t.id)) continue;
      const d = doors.get(t.id), breachOk = !!(d && d.downUntil > now && d.breachBy === p.id && !d.breachGrabbed);
      if (breachOk) d.breachGrabbed = true;
      if (r.shieldUntil > now) r.shieldUntil = 0;   /* raiding ends your own protection */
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
      if (sessions.size > 0 && drops.length < 2) spawnDrop();
    }
    for (let k = drops.length - 1; k >= 0; k--) {
      const d = drops[k]; if (now - d.born < RAID.DROP_LAND * 1000) continue;
      for (const s of sessions.values()) {
        if (inSideMode(s) || s.f > 0 || dist(s.x, s.y, d.x, d.y) > 1.4) continue;
        drops.splice(k, 1);
        const tierId = d.tier || 'standard', T = RAID.DROP_TIERS[tierId] || RAID.DROP_TIERS.standard;
        const sr = R(s.p), streakMult = RAID.heistMult(sr.heistStreak);
        const baseV = Math.max(fixed(s.p, 500), prodRate(s.p) * RAID.DROP_SECS);
        const v = Math.round(baseV * T.mult * streakMult);
        bank(s.p, s, v, 'dropCash'); sr.drops++;
        sr.heistStreak = Math.min(RAID.HEIST_STREAK_MAX, (sr.heistStreak || 0) + 1);
        bump(s.p, 'supplyDrops');
        let key = '';
        if (T.key) { giveKey(s.p, T.key); key = ' + 1 🔑 Crate Key'; }
        else if (Math.random() < RAID.DROP_KEY) { giveKey(s.p, 'common'); key = ' + 1 🔑 key'; }
        const streakTag = streakMult > 1 ? ` · 🔥 ${streakMult}×` : '';
        send(s, { t: 'fx', kind: 'pickup', x: d.x, y: d.y, text: `${T.emoji} ${T.name}: +$${G.fmt(v)}${streakTag}${key}` });
        sfxTo(s, 'cash'); send(s, meState(s));
        sysChat(`${T.emoji} ${s.p.name} grabbed the ${T.name}!`); break;
      }
    }
  }

  const handlers = {
    /* buy the next Laser Door / Blaster level: { what: 'door' | 'gun' } */
    raidBuy(s, m) {
      const p = s.p, r = R(p), what = m && m.what; if (what !== 'door' && what !== 'gun') return;
      if (!ok(p)) return err(s, `Raids unlock at ${needText(p)}.`);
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
    /* 🏦 collect accumulated Vault Bay Cash Crates at your own Tower Vault Bay */
    raidVaultCollect(s) {
      const p = s.p, r = R(p);
      if (inSideMode(s) || s.f > 0) return err(s, 'Return to your ground-floor Tower Vault Bay to collect crates.');
      const pad = RAID.padOf(G.vaultOf(p.home), foot(p));
      if (dist(s.x, s.y, pad.x, pad.y) > RAID.PAD_R + 1.5) return err(s, 'Walk to your Tower Vault Bay to collect crates.');
      if (!r.crates.length) return err(s, 'Your Vault Bay has no crates ready to collect.');
      collectOwnVault(s, p, pad);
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
    /* 🎯 who can I rob right now? (the Raid menu asks every few seconds) online towers with their crates, door, loot and why not */
    raidTargets(s) {
      const p = s.p, now = nowFn(); if (now - (s.raidListAt || 0) < 1500) return; s.raidListAt = now;
      const prod = prodRate(p), mult = RAID.heistMult(R(p).heistStreak), list = [];
      for (const os of sessions.values()) { const o = os.p; if (o === p || !o.home) continue; const r = R(o);
        const why = whyNot(p, o, now) || (r.crates.length ? null : `No crates in ${o.name}'s Vault Bay yet.`);
        list.push({ id: o.id, name: o.name, floors: isPad(o) ? o.padProto.unlockedFloors || 1 : o.floors || 1, crates: r.crates.length, door: r.door, loot: r.crates.length ? Math.round(RAID.lootOf(r.crates[0], prod, fixed(p, RAID.PAYOUT_CAP_MIN)) * mult) : 0, why }); }
      list.sort((a, b) => (a.why ? 1 : 0) - (b.why ? 1 : 0) || b.loot - a.loot);
      send(s, { t: 'raidTargets', list: list.slice(0, 12) });
    },
    /* 🤖 start a solo raid: { tier }. The cooldown starts right away, so logging off is no way to retry */
    soloStart(s, m) {
      const p = s.p, now = nowFn(), tier = m && Number.isInteger(m.tier) ? m.tier : -1; if (s.solo) return err(s, 'You are already on a raid.');
      if (inSideMode(s)) return err(s, 'Go back to the world first.'); if (s.carry) return err(s, 'Not while you carry a crate.'); if (activeRaidOn(p.id, now)) return err(s, 'Your own tower is being raided!');
      const why = whyNotSolo(s, tier, now); if (why) return err(s, why);
      const at = typeof ctx.soloSite === 'function' ? ctx.soloSite(p) : null; if (!at) return err(s, 'No hideout found near you right now.');
      const T = RAID.SOLO[tier]; R(p).soloAt = now + RAID.SOLO_FAIL_MS; ctx.tp(s, at.x, at.y + RAID.SOLO_START);
      s.solo = { tier, x: at.x, y: at.y, at: now, hp: T.hp, g: Array(T.guards).fill(T.ghp), next: Array.from({ length: T.guards }, (_, i) => now + 4000 + i * 600), shots: [], hits: 0, lives: RAID.soloLives(R(p).door), carry: false, loot: RAID.soloLoot(tier, prodRate(p), fixed(p, RAID.PAYOUT_CAP_MIN)) };
      send(s, soloPack(s, now)); send(s, meState(s)); toast(s, `${T.icon} ${T.n}: shoot the shield down, grab the crate, run out of the ring.`, 'info');
    },
    soloQuit(s) { if (s.solo) { goHome(s); soloEnd(s, false, 'You gave up.'); } },
    /* 🏃 jump to the street in front of a target's door: { id } */
    raidGo(s, m) {
      const p = s.p, now = nowFn(), o = m && (typeof m.id === 'string' || typeof m.id === 'number') && Object.prototype.hasOwnProperty.call(db.players, m.id) ? db.players[m.id] : null; if (!o || !o.home) return;
      if (s.solo) return err(s, 'Finish your solo raid first.'); if (inSideMode(s)) return err(s, 'Go back to the world first.'); if (s.carry) return err(s, 'Not while you carry a crate.'); if (activeRaidOn(p.id, now)) return err(s, 'Your own tower is being raided!');
      if (now - (s.raidGoAt || 0) < 5000) return err(s, 'Wait a moment.');
      const why = whyNot(p, o, now); if (why) return err(s, why);
      s.raidGoAt = now; const F = foot(o); if (typeof ctx.tp === 'function') ctx.tp(s, (F.doorX0 + F.doorX1) / 2, F.y1 + 2.5);
      toast(s, `⚔️ ${o.name}'s front door. ${doorUp(o, now) ? `Shoot the laser door down (Q), then grab` : 'Grab'} a crate from the gold Vault Bay just inside, to the right, and run back out.`, 'info');
    },
    /* ⚡ zap: { door: ownerId } shoots a laser door, { id: playerId } a raider inside your tower or carrying your crate */
    zap(s, m) {
      const p = s.p, r = R(p), now = nowFn(); if (!m || !r.gun || inSideMode(s) || s.f > 0 || s.stunUntil > now) return;
      if (now - (s.zapAt || 0) < RAID.ZAP_CD * 950) return; const dmg = RAID.GUNS[r.gun].dmg;
      if (m.solo !== undefined) {   /* 'v' = the vault shield, 0..n = a guard */
        const q = s.solo, i = m.solo; if (!q || !(i === 'v' || (Number.isInteger(i) && i >= 0 && i < q.g.length))) return;
        const at = i === 'v' ? q : RAID.soloGuard(q, i, q.g.length, now - q.at); if ((i === 'v' ? q.hp : q.g[i]) <= 0) return;
        if (dist(s.x, s.y, at.x, at.y) > RAID.ZAP_RANGE + 1) return err(s, 'Too far away.');
        s.zapAt = now; if (i === 'v') q.hp = Math.max(0, q.hp - dmg); else q.g[i] = Math.max(0, q.g[i] - dmg);
        cast(s, { t: 'zap', from: p.id, x: at.x, y: at.y, z: 1.1 }); send(s, soloPack(s, now));
        if (i === 'v' && q.hp <= 0) toast(s, '🔓 The shield is down. Grab the crate!', 'good'); return;
      }
      if (m.door !== undefined) {
        const o = db.players[m.door]; if (!o || o === p || (typeof m.door !== 'string' && typeof m.door !== 'number')) return;
        if (!doorUp(o, now)) return; const why = whyNot(p, o, now); if (why) return err(s, why);
        const os = sessions.get(o.id); const F = foot(o), dx = (F.doorX0 + F.doorX1) / 2, dy = F.y1;
        if (dist(s.x, s.y, dx, dy) > RAID.ZAP_RANGE) return err(s, 'Too far away.');
        s.zapAt = now; const maxHp = doorMax(o), capDmg = RAID.doorHit(dmg, maxHp);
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
      const hadStreak = R(o.p).heistStreak > 0;
      if (hadStreak) R(o.p).heistStreak = 0;
      cast(s, { t: 'zap', from: p.id, x: o.x, y: o.y, z: 1.1, hit: o.p.id });
      if (bountyTarget) {
        const amt = r.bounty.amt; r.bounty = null;
        bank(p, s, amt, 'bountyCash');
        toast(s, `🎯 Zapped ${o.p.name} and reclaimed your $${G.fmt(amt)} bounty!`, 'good'); sfxTo(s, 'cash'); send(s, meState(s));
      }
      if (o.zapHits.length >= RAID.KO_HITS) knockOut(o, s);
      else {
        toast(o, `⚡ ${p.name} zapped you! (${o.zapHits.length}/${RAID.KO_HITS})${hadStreak ? ' Heist Streak reset!' : ''}`, 'err');
        if (hadStreak) send(o, meState(o));
      }
    },
  };
  /* test cheat (only with RAID_TEST=1, scripts/test-raid-server.js): { level, crates, tp: [x, y], drop: [x, y], online } */
  if (process.env.RAID_TEST === '1') handlers.raidDev = (s, m) => {
    const p = s.p, now = nowFn(); if (m.level) p.level = m.level | 0;
    if (m.noShield) R(p).shieldUntil = 0; if (m.noCd) R(p).soloAt = 0; if (m.gun !== undefined) R(p).gun = m.gun | 0; if (m.noCd) R(p).hits = {}; if (m.floors && p.padProto) p.padProto.unlockedFloors = m.floors | 0;
    if (m.crates) { R(p).crates = Array(Math.min(RAID.CRATE_MAX, m.crates | 0)).fill(1000); }
    if (Array.isArray(m.tp)) { s.f = 0; s.towerId = null; s.x = +m.tp[0]; s.y = +m.tp[1]; s.lastMove = now; ctx.setPos(s, s.x, s.y); }
    if (Array.isArray(m.drop)) spawnDrop({ x: +m.drop[0], y: +m.drop[1], tier: m.tier, landed: true, silent: true });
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
    return { raid: bases, drops: near ? drops.map((d) => ({ id: d.id, x: +d.x.toFixed(1), y: +d.y.toFixed(1), age: now - d.born, tier: d.tier || 'standard' })) : [], escapes };
  }
  function meOf(s) {
    const p = s.p, r = R(p), prod = prodRate(p), now = nowFn();
    return { door: r.door, gun: r.gun, crates: r.crates.length, crateV: r.crates.reduce((a, b) => a + b, 0), ok: ok(p), need: ok(p) ? '' : needText(p), now,
      solo: { left: Math.max(0, r.soloAt - now), on: !!s.solo, wins: r.solos, best: r.soloBest, loot: RAID.SOLO.map((T, i) => RAID.soloLoot(i, prod, fixed(p, RAID.PAYOUT_CAP_MIN))) },
      loot: Math.round(Math.max(fixed(p, RAID.PAYOUT_CAP_MIN), prod * RAID.PAYOUT_CAP_SECS) * RAID.heistMult(r.heistStreak)), nextV: Math.round(RAID.crateValue(prod, r.door, fixed(p, RAID.CRATE_MIN))), defend: Math.round(Math.max(fixed(p, RAID.PAYOUT_CAP_MIN), prod * RAID.DEFEND_SECS)),
      carry: s.carry ? s.carry.v : 0, carryExpiresAt: s.carry ? s.carry.expiresAt : 0, escapeUntil: s.carry ? (s.carry.escapeUntil || 0) : 0, carrySlow: s.carry ? RAID.CARRY_SLOW : 1,
      doorHp: doorHp(p, now), doorMax: doorMax(p), doorCost: RAID.doorCost(r.door + 1, prod), gunCost: RAID.gunCost(r.gun + 1, prod),
      shieldUntil: r.shieldUntil && r.shieldUntil > now ? r.shieldUntil : 0, peaceful: !!r.peaceful,
      peaceCdUntil: r.peaceChangedAt && r.peaceChangedAt + RAID.PEACE_CD_MS > now ? r.peaceChangedAt + RAID.PEACE_CD_MS : 0,
      bounty: r.bounty && r.bounty.amt > 0 ? { from: r.bounty.from, name: r.bounty.name || '', amt: r.bounty.amt, until: r.bounty.until } : null,
      underRaid: activeRaidOn(p.id, now),
      heistStreak: r.heistStreak || 0, heistMult: RAID.heistMult(r.heistStreak),
      steals: r.steals, stolen: r.stolen, lost: r.lost, kos: r.kos, drops: r.drops, nextCrate: Math.max(0, (crateAt.get(p.id) || 0) - now) };
  }
  return { R, ensure, tick, blocks, leave, dropCarry, spawnDrop, snap, meOf, view: meOf, handlers, RAID };
};
