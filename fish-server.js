// 🎣 FISHING: the server side (rules: shared/fish.js). server.js creates it once:
//   const fish = makeFish({ ...helpers });  then uses fish.ensure(p), fish.tick(dt), fish.view(s), fish.handlers, fish.leave(s)
// Your own fishing spot is a private instance (s.fish): you, your bobber and the sea creatures you hooked (only you get their XP,
// like the design's OwnerUUID rule). Coordinates: x right, y forward (the water is at y < 3), in metres.
// RULES FOR EVERY HANDLER (the client is untrusted): validate every field of m, check level / Shells / materials before changing anything.
const FISH = require('./shared/fish.js');

module.exports = function makeFish(ctx) {
  const { G, send, toast, err, meState, sfxTo, bump, sessions, giveKey, pledgePoints, sysChat, goHome } = ctx;
  const F = FISH, now = () => Date.now();
  const ok = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);

  // ---- save ----
  function ensure(p) {
    p.fish ??= F.newFish(); const f = p.fish, d = F.newFish();
    for (const k of Object.keys(d)) f[k] ??= d[k];
    if (!ok(F.RODS, f.rod) || !f.rods[f.rod]) f.rod = 'twig';
    if (!F.ZONE_IDS.includes(f.zone)) f.zone = 'harbor';
    f.lv = F.levelOf(f.xp);   /* read by shared/game.js sideMult (Angler Mastery) */
  }
  const lvOf = (f) => F.levelOf(f.xp);
  const ctxOf = (s, extra = {}) => { const t = now(); return { zone: s.p.fish.zone, weather: F.weatherAt(t), ev: F.eventAt(t), hot: false, ...extra }; };
  const statsOf = (s, extra) => F.stats(s.p.fish, ctxOf(s, extra));
  const inv = (f, id, n) => { f.inv[id] = (f.inv[id] || 0) + n; if (f.inv[id] <= 0) delete f.inv[id]; };
  const stat = (f, k, n = 1) => { f.st[k] = (f.st[k] || 0) + n; };
  const hasMats = (f, mats) => !mats || Object.entries(mats).every(([id, n]) => (f.inv[id] || 0) >= n);
  const payMats = (f, mats) => { if (mats) for (const [id, n] of Object.entries(mats)) inv(f, id, -n); };
  const matText = (mats) => mats ? Object.entries(mats).map(([id, n]) => `${n} ${F.ITEMS[id].name}`).join(', ') : '';

  // ---- XP, levels, pet ----
  function gainXp(s, base, fw) {
    const p = s.p, f = p.fish, xp = F.xpGain(base, fw), before = lvOf(f); f.xp += xp;
    if (f.pet && f.pets[f.pet] !== undefined) { const pl = F.petLevel(f.pets[f.pet]); f.pets[f.pet] += xp * 0.5; const pl2 = F.petLevel(f.pets[f.pet]); if (pl2 > pl) toast(s, `${F.PETS[f.pet].icon} Your ${F.PETS[f.pet].name} reached level ${pl2}!`, 'good'); }
    const after = lvOf(f); f.lv = after;
    if (after > before) {
      sfxTo(s, 'level'); const unlocks = [];
      for (const [k, list] of [['rod', F.RODS], ['armor', F.ARMOR], ['equipment', F.EQUIP], ['charm', F.CHARMS], ['pet', F.PETS], ['part', F.PARTS], ['bait', F.BAITS]]) for (const v of Object.values(list)) if (v.lv > before && v.lv <= after) unlocks.push(v.icon + ' ' + v.name);
      for (const C of Object.values(F.CREATURES)) if (C.lv > before && C.lv <= after) unlocks.push(C.icon + ' ' + C.name);
      for (const Z of F.ZONES) if (Z.lv > before && Z.lv <= after) unlocks.push(`${Z.icon} ${Z.name} (needs crew)`);
      toast(s, `🎣 Fishing level ${after}! +${after - before} Health, +${(after - before) * 0.5} Fishing Speed, tower sales now +${Math.round((G.fishTowerMult(p) - 1) * 100)}%${unlocks.length ? ' · New: ' + unlocks.slice(0, 6).join(', ') + (unlocks.length > 6 ? '…' : '') : ''}`, 'good');
      if (after % 10 === 0) sysChat(`🎣 ${p.name} reached Fishing level ${after}!`, 'rare');
    }
    return xp;
  }

  // ---- the instance ----
  function startSpot(s) {
    const f = s.p.fish, sp = [0, 6]; const S0 = statsOf(s);
    s.fish = { x: sp[0], y: sp[1], hp: S0.hp, max: S0.hp, cast: null, ents: [], nid: 0, lastMove: now(), lastHarp: 0, lastHit: 0, warns: [], zone: f.zone };
    send(s, { t: 'fishSpot', zone: f.zone, x: sp[0], y: sp[1] });
  }
  function enter(s) {
    if (s.inBsm || s.inMine || s.inFish) return; const p = s.p; ensure(p);
    s.inFish = true; goHome(s); settleBuoys(p, s); startSpot(s); bump(p, 'fishVisits'); send(s, meState(s));
  }
  function leave(s) { if (!s.inFish) return; s.inFish = false; s.fish = null; send(s, { t: 'fishLeft' }); send(s, meState(s)); }

  // ---- 🛟 buoys: offline catches, stored until you collect ----
  function settleBuoys(p) {
    const f = p.fish, B = f.buoys; if (!B.n) { B.at = now(); return; }
    const raw = Math.max(0, (now() - (B.at || now())) / 1000), secs = Math.min(F.BUOY.cap, raw), rate = (F.BUOY.perHour(B.lv) * B.n) / 3600, n = Math.floor(rate * secs);
    if (n <= 0) return; B.at = raw > F.BUOY.cap ? now() : now() - (secs - n / rate) * 1000;   /* keep the part of a catch already done */
    B.store ??= {}; const zid = F.buoyZone(f), pool = F.ITEM_IDS.filter((id) => F.ITEMS[id].z === zid && F.ITEMS[id].w); const tw = pool.reduce((a, id) => a + F.ITEMS[id].w, 0);
    for (const id of pool) B.store[id] = (B.store[id] || 0) + Math.round((n * F.ITEMS[id].w) / tw);   /* split by the catch weights */
    B.xp = (B.xp || 0) + pool.reduce((a, id) => a + (n * F.ITEMS[id].w / tw) * F.ITEMS[id].xp, 0) * 0.25;   /* a trickle: a quarter of the XP */
  }

  // ---- catch resolution ----
  function pickW(list) { const tw = list.reduce((a, [, w]) => a + w, 0); let r = Math.random() * tw; for (const [v, w] of list) { r -= w; if (r <= 0) return v; } return list.length ? list[list.length - 1][0] : null; }
  function creaturePool(s, S0, C0) {
    const f = s.p.fish, Z = F.zoneOf(f.zone), lava = Z.liquid === 'lava', lv = S0.lv, out = [];
    for (const id of F.CREATURE_IDS) {
      const C = F.CREATURES[id]; if (C.lv > lv) continue;
      if (C.z === '*') { if (lava || !C.if || C.if.ev !== C0.ev) continue; } else if (C.z !== f.zone) continue;
      if (!F.condOk(C.if, C0)) continue;
      let w = C.w; if (C.if && C.if.hot) w *= S0.w.hot; if (C.if && C.if.ev) w *= S0.w.ev; if (C.if && C.if.storm) w *= S0.w.storm; if (C.w <= 5) w *= S0.w.rare;
      out.push([id, w]);
    }
    return out;
  }
  function spawnCreature(s, id, x, y) {
    const r = s.fish, C = F.CREATURES[id]; const e = { id: ++r.nid, k: id, x: x + (Math.random() - 0.5), y: y + (Math.random() - 0.5), hp: C.hp, max: C.hp, at: now(), atk: now() + 1200, slam: C.boss ? now() + C.boss.every : 0 };
    r.ents.push(e); return e;
  }
  function addItem(s, id, n) { const f = s.p.fish; inv(f, id, n); f.col[id] = (f.col[id] || 0) + n; const before = F.colTier({ col: { [id]: f.col[id] - n } }, id), after = F.colTier(f, id);
    if (after > before) { toast(s, `📚 Collection: ${F.ITEMS[id].icon} ${F.ITEMS[id].name} tier ${after}! (${G.fmt(F.COL_TIERS[after - 1])} caught)`, 'good'); gainXp(s, 20 * after * after * (1 + F.ZONE_IDS.indexOf(F.ITEMS[id].z || 'harbor')), 0); } }
  /* what bit: rolled when you hook it (same odds and order as resolve), so a sea creature jumps out at once and the rest get a fight */
  function preRoll(s, cast) {
    const f = s.p.fish, Z = F.zoneOf(f.zone), t = now(), C0 = { zone: f.zone, weather: F.weatherAt(t), ev: F.eventAt(t), hot: cast.hot }, S0 = F.stats(f, C0);
    if (Z.trophy && Math.random() * 100 < S0.tfc && F.TROPHY_IDS.some((id) => F.TROPHIES[id].z === f.zone && F.condOk(F.TROPHIES[id].if, C0))) return 'trophy';
    if (Math.random() * 100 < S0.scc && s.fish.ents.length < F.MAX_ENTS && creaturePool(s, S0, C0).length) return 'creature';
    if (Math.random() * 100 < S0.tc) return 'treasure';
    return 'fish';
  }
  function resolve(s, cast) {
    const p = s.p, f = p.fish, Z = F.zoneOf(f.zone), t = now(), C0 = { zone: f.zone, weather: F.weatherAt(t), ev: F.eventAt(t), hot: cast.hot };
    const S0 = F.stats(f, C0), zi = F.ZONE_IDS.indexOf(f.zone), out = { t: 'fishCatch' };
    /* cast.force: what the hook already rolled (preRoll); cast.xk: the fight bonus (perfects) on XP and Shells */
    const roll = (k, pc) => (cast.force ? cast.force === k : Math.random() * 100 < pc), xk = cast.xk || 1; if (xk > 1) out.xk = xk;
    // bait: one per catch, unless the sinker keeps it
    if (f.bait && f.bag[f.bait] > 0 && Math.random() >= S0.save) { f.bag[f.bait]--; if (f.bag[f.bait] <= 0) { delete f.bag[f.bait]; out.baitOut = f.bait; } }
    pledgePoints(p, 20 * (1 + zi * 2), 'fish'); stat(f, 'casts');
    // 1) trophy islands
    if (Z.trophy && roll('trophy', S0.tfc)) {
      const pool = F.TROPHY_IDS.filter((id) => F.TROPHIES[id].z === f.zone && F.condOk(F.TROPHIES[id].if, C0)).map((id) => [id, F.T_RW[F.TROPHIES[id].r]]);
      const id = pickW(pool);
      if (id) {
        const pt = (f.pity[id] ||= { g: 0, d: 0 }); pt.g++; pt.d++;
        let tier = pickW(F.T_TIERS.map((T, i) => [i, T.w])); if (pt.d >= F.T_PITY.d) tier = 3; else if (pt.g >= F.T_PITY.g && tier < 2) tier = 2;
        if (tier >= 2) pt.g = 0; if (tier === 3) pt.d = 0;
        const row = (f.tro[id] ||= [0, 0, 0, 0]), first = !row[tier]; row[tier]++; if (first) toast(s, `🏙️ New trophy tier: Angler Mastery tower sales now +${Math.round((G.fishTowerMult(p) - 1) * 100)}%`, 'good');
        const T = F.TROPHIES[id], TT = F.T_TIERS[tier], xp = gainXp(s, xk * 25 * (1 + zi * 3) * TT.xp * (1 + T.r), S0.fw), sh = Math.round(30 * Z.shellK * TT.xp * (1 + T.r) * xk); f.shells += sh;
        stat(f, 'trophies'); stat(f, 't_' + f.zone); bump(p, 'fishTrophies');
        if (first && tier >= 2) sysChat(`${TT.icon} ${p.name} caught a ${TT.name.toUpperCase()} ${T.name}!`, 'rare');
        return { ...out, kind: 'trophy', id, tier, first, xp: Math.round(xp), sh };
      }
    }
    // 2) sea creature
    if (roll('creature', S0.scc) && s.fish.ents.length < F.MAX_ENTS) {
      const id = pickW(creaturePool(s, S0, C0));
      if (id) {
        const n = Math.random() * 100 < S0.dhc ? 2 : 1; for (let i = 0; i < n; i++) spawnCreature(s, id, cast.x, cast.y);
        const C = F.CREATURES[id]; stat(f, 'creatures', n);
        if (C.boss) sysChat(`${C.icon} ${p.name} hooked ${C.name}!`, 'rare');
        return { ...out, kind: 'creature', id, n };
      }
    }
    // 3) treasure / junk
    if (roll('treasure', S0.tc)) {
      stat(f, 'treasure'); bump(p, 'fishTreasure');
      if (Z.junk && Math.random() < 0.4) { const id = pickW([['boot', 30], ['tincan', 40], ['driftwood', 25], ['bottle', 5]]); addItem(s, id, 1); const xp = gainXp(s, xk * 8, S0.fw); return { ...out, kind: 'junk', id, xp: Math.round(xp) }; }
      const q = pickW([['good', 80], ['great', 18], ['outstanding', 2]]), base = 12 * Z.shellK, give = [];
      let sh = Math.round(base * (q === 'good' ? 8 : q === 'great' ? 40 : 250) * (0.7 + Math.random() * 0.6) * xk); f.shells += sh;
      if (q === 'good') { const b = pickW(F.BAIT_IDS.filter((id) => F.BAITS[id].lv <= S0.lv).map((id) => [id, 1])); if (b) { f.bag[b] = (f.bag[b] || 0) + 3; give.push(`3 ${F.BAITS[b].icon} ${F.BAITS[b].name}`); } }
      if (q !== 'good') { const mats = F.ITEM_IDS.filter((id) => F.ITEMS[id].z === f.zone && F.ITEMS[id].k === 'mat'); for (const id of mats) { const n = q === 'great' ? 3 : 15; addItem(s, id, n); give.push(`${n} ${F.ITEMS[id].icon} ${F.ITEMS[id].name}`); } }
      if (q === 'great') { giveKey(p, 'common'); give.push('a Common Crate key'); if (Math.random() < 0.2) { const pt = pickW(F.PART_IDS.filter((id) => F.PARTS[id].lv <= S0.lv && !f.parts[id]).map((id) => [id, 1])); if (pt) { f.parts[pt] = 1; give.push(`${F.PARTS[pt].icon} ${F.PARTS[pt].name}!`); } } }
      if (q === 'outstanding') { giveKey(p, 'rare'); give.push('a Rare Crate key'); const pt = pickW(F.PART_IDS.filter((id) => !f.parts[id]).map((id) => [id, 1])); if (pt) { f.parts[pt] = 1; give.push(`${F.PARTS[pt].icon} ${F.PARTS[pt].name}!`); } sysChat(`💰 ${p.name} fished up an OUTSTANDING treasure!`, 'rare'); }
      const xp = gainXp(s, xk * (q === 'good' ? 15 : q === 'great' ? 60 : 300) * (1 + zi * 3), S0.fw);
      return { ...out, kind: 'treasure', q, sh, give, xp: Math.round(xp) };
    }
    // 4) a normal catch
    const pool = F.ITEM_IDS.filter((id) => F.ITEMS[id].z === f.zone && F.ITEMS[id].w).map((id) => [id, F.ITEMS[id].w]), id = pickW(pool);
    addItem(s, id, 1); stat(f, 'fish'); bump(p, 'fishCaught'); let bonus = null;
    if (Math.random() < S0.matCh) { const mats = F.ITEM_IDS.filter((m) => F.ITEMS[m].z === f.zone && F.ITEMS[m].k === 'mat'); bonus = mats[0]; if (bonus) addItem(s, bonus, 1); }
    const xp = gainXp(s, xk * F.ITEMS[id].xp, S0.fw);
    return { ...out, kind: 'fish', id, bonus, xp: Math.round(xp) };
  }

  // ---- combat ----
  function hurt(s, dmg, from) {
    const r = s.fish, S0 = statsOf(s); const d = Math.max(1, Math.round(dmg * 100 / (100 + S0.def))); r.hp -= d; r.lastHit = now(); send(s, { t: 'fishHurt', d, from });
    if (r.hp <= 0) {
      r.ents = []; r.cast = null; r.hp = r.max; const sp = [0, 6]; r.x = sp[0]; r.y = sp[1]; stat(s.p.fish, 'deaths');
      send(s, { t: 'fishDied', x: sp[0], y: sp[1] }); toast(s, '💀 The sea creatures got you! They swam off; you wake up back on the dock.', 'bad');
    }
  }
  function kill(s, e) {
    const p = s.p, f = p.fish, C = F.CREATURES[e.k], S0 = statsOf(s), before = F.bestTier(f, e.k);
    f.best[e.k] = (f.best[e.k] || 0) + 1; const after = F.bestTier(f, e.k); stat(f, 'kills'); if (C.z !== '*') stat(f, 'k_' + C.z); bump(p, 'fishKills');
    const zk = F.zoneOf(f.zone).shellK, sh = Math.round(C.sh * (0.8 + Math.random() * 0.4)); f.shells += sh; const got = [];
    for (const [id, n, ch] of C.drops) if (Math.random() < ch) { addItem(s, id, n); got.push(`${n} ${F.ITEMS[id].icon} ${F.ITEMS[id].name}`); }
    const xp = gainXp(s, C.xp, S0.fw); pledgePoints(p, 40 * (1 + F.ZONE_IDS.indexOf(f.zone) * 2) * (C.boss ? 20 : 1), 'fish');
    if (C.boss) { giveKey(p, C.hp >= 200000 ? 'legendary' : 'rare'); got.push(`a ${C.hp >= 200000 ? 'Legendary' : 'Rare'} Crate key`); sysChat(`${C.icon} ${p.name} defeated ${C.name}!`, 'rare'); }
    if (after > before) toast(s, `📖 Bestiary: ${C.icon} ${C.name} tier ${after}! +2 max Health forever`, 'good');
    send(s, { t: 'fishKill', id: e.id, k: e.k, sh, xp: Math.round(xp), got }); void zk;
  }

  // ---- crew check after anything changes ----
  function crewCheck(s) { const f = s.p.fish, lv = lvOf(f); for (const id of F.CREW_IDS) if (!f.crew[id] && !(f.crewReady || {})[id] && F.CREW[id].ok(f, lv)) { (f.crewReady ||= {})[id] = 1; toast(s, `🧭 ${F.CREW[id].icon} ${F.CREW[id].name} wants to join your crew! Fishing menu → Crew.`, 'good'); } }

  // ---- tick: creatures swim at you, bite, bosses slam ----
  let acc = 0;
  function tick(dt) {
    acc += dt; if (acc < 0.1) return; const step = acc; acc = 0; const t = now();
    for (const s of sessions.values()) {
      const r = s.fish; if (!s.inFish || !r) continue;
      if (t - r.lastHit > 5000 && r.hp < r.max) r.hp = Math.min(r.max, r.hp + r.max * 0.03 * step);   /* out of combat: heal 3%/s */
      for (const e of r.ents) {
        const C = F.CREATURES[e.k]; if (!C) continue; const dx = r.x - e.x, dy = r.y - e.y, d = Math.hypot(dx, dy), reach = C.sz * 0.8 + 1.6;
        const want = C.range ? Math.min(C.range * 0.7, 8) : reach * 0.85;
        if (d > want) { const v = Math.min(d - want, C.spd * step); e.x += (dx / d) * v; e.y += (dy / d) * v; }
        e.fa = Math.atan2(dx, dy);
        if (t >= e.atk && (d <= reach || (C.range && d <= C.range))) { e.atk = t + (C.range && d > reach ? 2200 : 1000); if (C.range && d > reach) send(s, { t: 'fishShot', from: e.id }); hurt(s, C.dmg, e.id); if (!s.fish) break; }
        if (C.boss && t >= e.slam) { e.slam = t + C.boss.every; const w = { x: r.x, y: r.y, rr: C.boss.r, at: t + 1500, dmg: C.boss.dmg, by: e.id }; r.warns.push(w); send(s, { t: 'fishWarn', x: w.x, y: w.y, r: w.rr, ms: 1500 }); }
      }
      if (!s.fish) continue;
      for (const w of r.warns) if (t >= w.at) { w.done = true; if (Math.hypot(r.x - w.x, r.y - w.y) <= w.rr) hurt(s, w.dmg, w.by); if (!s.fish) break; }
      if (!s.fish) continue; r.warns = r.warns.filter((w) => !w.done);
      send(s, { t: 'ft', e: r.ents.map((e) => [e.id, F.CREATURE_IDS.indexOf(e.k), +e.x.toFixed(2), +e.y.toFixed(2), Math.round(e.hp), e.max, +(e.fa || 0).toFixed(2)]), hp: Math.round(r.hp), mx: r.max });
    }
  }

  // ---- handlers ----
  const here = (s) => (s.inFish && s.fish ? null : '🎣 Go fishing first (key 7).');
  const handlers = {
    fishEnter(s) { enter(s); },
    fishLeave(s) { leave(s); },
    fishMove(s, m) {
      const r = s.fish; if (here(s)) return; const x = +m.x, y = +m.y; if (!isFinite(x) || !isFinite(y)) return;
      const t = now(), dt = Math.min(1, (t - r.lastMove) / 1000); r.lastMove = t;
      if (Math.hypot(x - r.x, y - r.y) > 7 * 1.5 * Math.max(dt, 0.1) + 0.8) return send(s, { t: 'fishPos', x: r.x, y: r.y });
      const [cx, cy] = F.clampLand(r.zone, x, y); r.x = cx; r.y = cy;
    },
    fishCast(s, m) {
      const r = s.fish, f = s.p.fish; if (here(s)) return err(s, here(s));
      if (r.fight) { if (now() - r.fight.at < r.fight.plan.end + 8000) return; r.fight = null; }   /* still fighting a fish */
      const x = +m.x, y = +m.y; if (!isFinite(x) || !isFinite(y)) return;
      const R = F.RODS[f.rod], Z = F.zoneOf(f.zone);
      if ((Z.liquid === 'lava') !== !!R.lava) return err(s, Z.liquid === 'lava' ? '🔥 You need a lava rod here (Cinder Rod or better, Tackle Shop).' : '💧 Lava rods melt nothing here: equip a water rod.');
      if (Math.hypot(x - r.x, y - r.y) > R.range + 1.5) return err(s, 'Too far: your rod does not cast that far.');
      if (!F.isWater(r.zone, x, y)) return err(s, 'That is not water.');
      const t = now(), hot = F.inHot(r.zone, x, y, t), S0 = F.stats(f, { zone: f.zone, weather: F.weatherAt(t), ev: F.eventAt(t), hot });
      const wait = F.waitMs(S0.fs, S0.cap); r.cast = { x, y, at: t, bite: t + wait, hot };
      send(s, { t: 'fishCast', x, y, wait, hot });
    },
    fishReel(s) {
      const r = s.fish; if (here(s) || !r.cast) return; const c = r.cast, t = now(); r.cast = null;
      if (t < c.bite - F.REEL_EARLY) return send(s, { t: 'fishMiss', why: 'early' });
      if (t > c.bite + F.REEL_WINDOW + 400) return send(s, { t: 'fishMiss', why: 'late' });
      const kind = preRoll(s, c);
      if (kind === 'creature') { const res = resolve(s, { ...c, force: 'creature' }); send(s, res); crewCheck(s); send(s, meState(s)); return; }
      const plan = F.fightPlan(kind, Math.max(0, F.ZONE_IDS.indexOf(s.p.fish.zone)), lvOf(s.p.fish)); r.fight = { c, kind, plan, at: now() };
      send(s, { t: 'fishFight', kind, plan });
    },
    /* the fight is over: hits = one number per prompt (0 miss, 1 hit, 2 perfect). Too many misses (or too fast) and it gets away. */
    fishLand(s, m) {
      const r = s.fish; if (here(s) || !r.fight) return; const F0 = r.fight, P = F0.plan, t = now(); r.fight = null;
      const hits = Array.isArray(m && m.hits) ? m.hits.slice(0, P.steps.length).map((h) => (h === 2 ? 2 : h === 1 ? 1 : 0)) : [];
      while (hits.length < P.steps.length) hits.push(0);
      const misses = hits.filter((h) => !h).length, el = t - F0.at;
      if (misses > P.miss || el < P.end - P.win * 2 - 400 || el > P.end + 8000) { stat(s.p.fish, 'lost'); return send(s, { t: 'fishSnap', kind: F0.kind }); }
      const res = resolve(s, { ...F0.c, force: F0.kind, xk: F.fightBonus(hits) }); res.perfect = hits.every((h) => h === 2); send(s, res); crewCheck(s); send(s, meState(s));
    },
    fishHarpoon(s, m) {
      const r = s.fish, f = s.p.fish; if (here(s)) return; const yaw = +m.yaw, look = +m.look, t = now(); if (!isFinite(yaw) || !isFinite(look)) return;
      if (t - r.lastHarp < (1000 / F.harpoonRate) * 0.8) return; r.lastHarp = t;
      const S0 = statsOf(s), hits = F.harpoonHits(r.x, r.y, yaw, look, r.ents, 26).slice(0, F.PIERCE), dmg = S0.dmg * S0.dmgK * (1 + 0.02 * (S0.lv - 1)), done = [];
      for (const [, e] of hits) { const crit = Math.random() < 0.15, d = Math.round(dmg * (crit ? 2 : 1)); e.hp -= d; done.push([e.id, d, crit ? 1 : 0]); if (e.hp <= 0) kill(s, e); }
      r.ents = r.ents.filter((e) => e.hp > 0); send(s, { t: 'fishHits', h: done });
      if (done.length && r.ents.length === 0) { crewCheck(s); send(s, meState(s)); } else if (done.some(([id]) => !r.ents.find((e) => e.id === id))) { crewCheck(s); send(s, meState(s)); }
    },
    fishTravel(s, m) {
      const f = s.p.fish, zid = m && m.zone; if (!F.ZONE_IDS.includes(zid)) return; const why = F.canSail(f, lvOf(f), zid); if (why) return err(s, `⛵ ${why}.`);
      f.zone = zid; if (s.inFish) startSpot(s); send(s, meState(s)); toast(s, `⛵ Sailed to ${F.zoneOf(zid).icon} ${F.zoneOf(zid).name}`, 'good');
    },
    fishBuy(s, m) {
      const p = s.p, f = p.fish, lv = lvOf(f), k = m && m.k, id = m && m.id; let D, cost, mats, done;
      if (k === 'rod') { if (!ok(F.RODS, id) || f.rods[id]) return; D = F.RODS[id]; cost = D.cost; mats = D.mats; done = () => { f.rods[id] = 1; f.rod = id; }; }
      else if (k === 'armor') { const sl = m.slot; if (!ok(F.ARMOR, id) || !F.ARMOR_SLOTS.includes(sl) || (f.armor[id] || {})[sl]) return; D = F.ARMOR[id]; cost = F.armorPieceCost(id, sl); mats = D.mats; done = () => { (f.armor[id] ||= {})[sl] = 1; f.arm[sl] = id; }; }
      else if (k === 'equip') { const sl = m.slot; if (!ok(F.EQUIP, id) || !F.EQUIP_SLOTS.includes(sl) || (f.equip[id] || {})[sl]) return; D = F.EQUIP[id]; cost = D.cost; mats = D.mats; done = () => { (f.equip[id] ||= {})[sl] = 1; f.eq[sl] = id; }; }
      else if (k === 'charm') { if (!ok(F.CHARMS, id) || f.charms[id]) return; D = F.CHARMS[id]; cost = D.cost; mats = D.mats; done = () => { f.charms[id] = 1; }; }
      else if (k === 'pet') { if (!ok(F.PETS, id) || f.pets[id] !== undefined) return; D = F.PETS[id]; cost = D.cost; done = () => { f.pets[id] = 0; f.pet = id; }; }
      else if (k === 'part') { if (!ok(F.PARTS, id) || f.parts[id]) return; if (!f.crew.brine) return err(s, '🪝 The Rigger works in Mudreed Marsh: recruit Captain Brine to sail there.'); D = F.PARTS[id]; cost = D.cost; done = () => { f.parts[id] = 1; f.rig[D.slot] = id; }; }
      else if (k === 'bait') { if (!ok(F.BAITS, id)) return; D = F.BAITS[id]; const n = Math.max(1, Math.min(100, (m.n | 0) || 1)); cost = D.cost * 10 * n; done = () => { f.bag[id] = (f.bag[id] || 0) + 10 * n; if (!f.bait || !f.bag[f.bait]) f.bait = id; }; }
      else return;
      if (lv < D.lv) return err(s, `Needs Fishing level ${D.lv}.`);
      if (D.col && F.colTier(f, D.col[0]) < D.col[1]) return err(s, `Needs the ${F.ITEMS[D.col[0]].name} collection at tier ${D.col[1]} (${G.fmt(F.COL_TIERS[D.col[1] - 1])} caught).`);
      if (!hasMats(f, mats)) return err(s, `Needs ${matText(mats)}.`);
      if (f.shells < cost) return err(s, `Costs 🐚 ${G.fmt(cost)} Shells.`);
      f.shells -= cost; payMats(f, mats); done(); bump(p, 'fishBuys'); sfxTo(s, 'upgrade'); send(s, meState(s));
      toast(s, `${D.icon} ${D.name}${k === 'armor' ? ' ' + F.SLOT_NAME[m.slot] : k === 'equip' ? ' ' + F.EQUIP_NAME[m.slot] : k === 'bait' ? ' ×' + 10 * Math.max(1, Math.min(100, (m.n | 0) || 1)) : ''} bought!`, 'good');
      if (s.fish) { const S0 = statsOf(s); s.fish.max = S0.hp; s.fish.hp = Math.min(s.fish.hp, S0.hp); }
    },
    fishEquip(s, m) {
      const f = s.p.fish, k = m && m.k, id = m && m.id;
      if (k === 'rod') { if (!ok(F.RODS, id) || !f.rods[id]) return; if (s.fish) s.fish.cast = null; f.rod = id; }
      else if (k === 'armor') { const sl = m.slot; if (!F.ARMOR_SLOTS.includes(sl)) return; if (id === null) delete f.arm[sl]; else { if (!ok(F.ARMOR, id) || !(f.armor[id] || {})[sl]) return; f.arm[sl] = id; } }
      else if (k === 'equip') { const sl = m.slot; if (!F.EQUIP_SLOTS.includes(sl)) return; if (id === null) delete f.eq[sl]; else { if (!ok(F.EQUIP, id) || !(f.equip[id] || {})[sl]) return; f.eq[sl] = id; } }
      else if (k === 'pet') { if (id === null) f.pet = null; else { if (!ok(F.PETS, id) || f.pets[id] === undefined) return; f.pet = id; } }
      else if (k === 'part') { const sl = m.slot; if (!F.PART_SLOTS.includes(sl)) return; if (id === null) delete f.rig[sl]; else { if (!ok(F.PARTS, id) || !f.parts[id] || F.PARTS[id].slot !== sl) return; f.rig[sl] = id; } }
      else if (k === 'bait') { if (id === null) f.bait = null; else { if (!ok(F.BAITS, id) || !(f.bag[id] > 0)) return; f.bait = id; } }
      else return;
      if (s.fish) { const S0 = statsOf(s); s.fish.max = S0.hp; s.fish.hp = Math.min(s.fish.hp, S0.hp); }
      sfxTo(s, 'click'); send(s, meState(s));
    },
    fishSell(s, m) {
      const f = s.p.fish; let sh = 0, n = 0;
      const sellOne = (id, q) => { const I = F.ITEMS[id]; if (!I) return; q = Math.min(q, f.inv[id] || 0); if (q <= 0) return; sh += I.sell * q; n += q; inv(f, id, -q); };
      if (m && m.all) { for (const id of Object.keys(f.inv)) { const I = F.ITEMS[id]; if (I && (I.k === 'fish' || I.k === 'junk')) sellOne(id, f.inv[id]); } }
      else if (m && ok(F.ITEMS, m.id)) sellOne(m.id, Math.max(1, Math.min(1e9, (m.n | 0) || f.inv[m.id] || 0)));
      if (!n) return err(s, 'Nothing to sell.');
      sh = Math.round(sh); f.shells += sh; stat(f, 'sold', n); send(s, meState(s)); sfxTo(s, 'cash'); toast(s, `🐚 Sold ${G.fmt(n)} item${n > 1 ? 's' : ''} for ${G.fmt(sh)} Shells`, 'good');
    },
    fishCrew(s, m) {
      const f = s.p.fish, id = m && m.id; if (!ok(F.CREW, id) || f.crew[id]) return; if (!F.CREW[id].ok(f, lvOf(f))) return err(s, `${F.CREW[id].name}: ${F.CREW[id].quest}.`);
      f.crew[id] = 1; if (f.crewReady) delete f.crewReady[id]; sfxTo(s, 'achievement'); send(s, meState(s)); toast(s, `🧭 ${F.CREW[id].icon} ${F.CREW[id].name} joined your crew! ${F.CREW[id].btext}`, 'good');
      if (id === 'nettie') { f.buoys.at = now(); }
    },
    fishBuoy(s, m) {
      const p = s.p, f = p.fish, B = f.buoys, a = m && m.a; if (!f.crew.nettie) return err(s, '🛟 Recruit Nettie Netmaker first (Crew tab).'); settleBuoys(p);
      if (a === 'buy') { if (B.n >= F.BUOY.max) return err(s, 'You have every buoy.'); const c = F.BUOY.cost(B.n); if (f.shells < c) return err(s, `A buoy costs 🐚 ${G.fmt(c)}.`); f.shells -= c; B.n++; B.at ||= now(); toast(s, `🛟 Buoy ${B.n} set out!`, 'good'); }
      else if (a === 'up') { if (B.lv >= F.BUOY.maxLv) return err(s, 'Your buoys are maxed.'); const c = F.BUOY.upCost(B.lv); if (f.shells < c) return err(s, `The upgrade costs 🐚 ${G.fmt(c)}.`); f.shells -= c; B.lv++; toast(s, `🛟 Buoys upgraded to level ${B.lv}!`, 'good'); }
      else if (a === 'collect') { const st0 = B.store || {}; let n = 0; for (const [id, q] of Object.entries(st0)) { addItem(s, id, q); n += q; } B.store = {}; const xp = B.xp || 0; B.xp = 0; if (xp > 0) gainXp(s, xp, 0); if (!n) return err(s, 'The buoys have nothing yet.'); toast(s, `🛟 Collected ${G.fmt(n)} catches and ${G.fmt(Math.round(xp))} XP from your buoys`, 'good'); }
      else return;
      sfxTo(s, 'upgrade'); send(s, meState(s));
    },
  };
  /* test servers only (FISH_TEST=1): levels, crew, Shells, a rod, creatures on demand */
  if (process.env.FISH_TEST === '1') handlers.fishDev = (s, m) => { const f = s.p.fish; if (m.lv) { f.xp = F.XP_AT[Math.max(1, Math.min(F.MAX_LV, m.lv | 0))]; f.lv = lvOf(f); } if (m.crew) for (const id of F.CREW_IDS) f.crew[id] = 1; if (m.shells) f.shells = +m.shells; if (m.rod && ok(F.RODS, m.rod)) { f.rods[m.rod] = 1; f.rod = m.rod; }
    if (m.spawn && ok(F.CREATURES, m.spawn) && s.fish) for (let i = 0; i < Math.min(10, m.n | 0 || 1); i++) spawnCreature(s, m.spawn, s.fish.x + (i - 1) * 2.5, s.fish.y - 9); if (m.hp && s.fish) s.fish.hp = s.fish.max = 1e9; send(s, meState(s)); };
  const view = (s) => (s.p.fish ? { ...s.p.fish, lv: lvOf(s.p.fish) } : null);
  return { ensure, tick, handlers, leave, view, enter, settleBuoys };
};
