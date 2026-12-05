// 🌾 THE FARM: the server side (rules: shared/farm.js; upgrades: shared/ranch.js). Farm 2.0 (2026-11-14): critters retired,
// 🚜 field equipment sweeps many plots per click, 👷 hired farmhands (Farm Coins) and 🚛 drivers automate the farm.
// server.js creates this once:  const ranch = makeRanch({ ...helpers });  and uses ranch.ensure / ranch.tick /
// ranch.lineBoost / ranch.handlers. Everything about the farm lives in THIS file, so you rarely need server.js.
//
// Player data: p.ranch = { treats (= Farm Coins), up: { permits (Bunkhouse), forage (Fertiliser) }, idx (old critter Index:
// still counts for Ranch Mastery), farm: F.newFarm() }. A hand: { u, n: name, job: null | 'field' | 'coop' | 'stand' | 'driver', lv }.
// RULES FOR EVERY HANDLER (the client is untrusted):
//   1. settleNow(s.p) before reading or changing the farm
//   2. validate EVERY field of m (types, ranges, ownership, costs) before changing anything
//   3. after a change: done(s)  (sends the new state)
const R = require('./shared/ranch.js');
const F = require('./shared/farm.js');

module.exports = function makeRanch(ctx) {
  const { G, send, toast, err, meState, sfxTo, bump, sessions, world, goHome, sysChat, giveKey } = ctx;
  world.farmMkt ??= {};   /* 🛒 Capital market demand per good, shared by everyone (saved with the world) */
  const CLOSED = '🚧 The Farm is still being built.';
  const isOpen = () => R.OPEN || process.env.RANCH_OPEN === '1';

  // ---- data ----
  function ensure(p) {
    p.ranch ??= R.newRanch();
    const r = p.ranch, d = R.newRanch();
    for (const k of Object.keys(d)) r[k] ??= d[k];
    if (!r.farm) {   /* a brand-new farm: a chicken coop and a little seed money to start with */
      r.farm = F.newFarm(); r.farm.slots[0] = { a: 'chicken', k: 1, n: 0, eg: [], ls: 0, at: Date.now() }; r.treats = (r.treats || 0) + 60; r.farmV1 = 1; r.farmV2 = 1; r.farmV3 = 1;
    }
    const fd = F.newFarm(); for (const k of Object.keys(fd)) r.farm[k] ??= fd[k];
    /* farmV3: one area per animal kind (user 2026-11-16: "make the chicken coop area one and the upgrades add more chickens").
       Pens of the same kind merge (animals and what's lying around); the coins paid for extra coop slots come back. */
    if (!r.farmV3) {
      r.farmV3 = 1; const fm = r.farm, now = Date.now(), old = fm.slots || [], fresh = F.ANIMALS.map(() => ({ a: null, k: 0, n: 0, eg: [], ls: 0, at: now })); let refund = 0;
      for (let n = F.SLOTS0; n < old.length; n++) refund += F.slotCost(n);
      for (const S0 of old) { const j = F.ANIMALS.findIndex((A) => A.id === S0.a); if (j < 0) continue; F.coopSettle(S0, now); const T = fresh[j], add = F.animalsIn(S0), keep = Math.min(add, F.PEN_MAX - T.k);
        T.a = S0.a; T.k += keep; refund += (add - keep) * F.ANIMALS[j].cost; for (const _ of F.eggsOf(S0)) T.eg.push(T.ls++); }
      for (const T of fresh) { if (T.a && !T.k) T.k = 1; T.eg = T.eg.slice(0, Math.max(0, F.penCap(T))); T.n = T.eg.length; }
      fm.slots = fresh; refund = Math.round(refund); if (refund) { r.treats = (r.treats || 0) + refund; p.farmAreas = refund; }
    }
    if (!r.farmV1) { r.farmV1 = 1; for (const c of r.crits || []) if (c.job && c.job.f !== undefined) c.job = null; }
    /* farmV2: critters are retired. Working ones become hired farmhands about as fast as they were; the rest (and the
       Bigger Pen / Incubator upgrades) are refunded in Farm Coins. The Index (Ranch Mastery bonus) is kept. */
    if (!r.farmV2) {
      r.farmV2 = 1; const fm = r.farm; let refund = 0, hired = 0;
      for (const c of r.crits || []) {
        const sp = R.SPECIES[c.s]; if (!sp) continue;
        if (c.job && c.job.farm && F.JOBS[c.job.farm]) { const lv = Math.max(1, Math.min(F.TRAIN_MAX, Math.round(1 + (Math.sqrt(Math.max(1, R.power(c)) / 5) - 1) / 0.35)));
          fm.hands.push({ u: fm.nh++, n: F.HAND_NAMES[(fm.nh * 7) % F.HAND_NAMES.length], job: c.job.farm, lv }); hired++; }
        else refund += R.EGGS[sp.eggIndex].cost * 0.5 * (c.star || 1);
      }
      for (const [id, base, k] of [['pen', 100, 3], ['incubator', 300, 3.2]]) { const lv = (r.up && r.up[id]) || 0; for (let l = 0; l < lv; l++) refund += Math.round(base * Math.pow(k, l)); if (r.up) delete r.up[id]; }
      refund = Math.round(refund); r.treats = (r.treats || 0) + refund;
      if ((r.crits || []).length || refund) p.critsRetired = { hired, refund, n: (r.crits || []).length };
      r.crits = []; fm.wacc = {};
    }
    /* farmV4 (2026-11-19): farms made by Farm 1.0 (Nov 12-16) started empty with no coins, and Farm 2.0's starter chicken +
       60 coins only went to brand-new farms, so those players were soft-locked. Untouched farms get the starter kit now. */
    if (!r.farmV4) {
      r.farmV4 = 1; const fm = r.farm;
      if (!(fm.earned > 0) && !(fm.xp > 0) && !fm.slots.some((S0) => S0.a)) { fm.slots[0] = { a: 'chicken', k: 1, n: 0, eg: [], ls: 0, at: Date.now() }; r.treats = Math.max(r.treats || 0, 60); p.farmStarter = 1; }
    }
    /* safety net: a farm with no coins, no animals, nothing growing, nothing to sell and no crew can never earn again -> a free chicken */
    { const fm = r.farm; if ((r.treats || 0) < 1 && !fm.slots.some((S0) => S0.a) && !fm.plots.some((P) => P.c) && !F.countOf(fm.store) && !F.countOf(fm.cargo) && !(fm.hands || []).length) {
      fm.slots[0] = { a: 'chicken', k: 1, n: 0, eg: [], ls: 0, at: Date.now() }; p.farmStarter = 1; } }
    refreshMastery(p);
  }
  // Ranch Mastery (the old critter Index, now frozen) is stored on the player so G.sideMult can add it
  function refreshMastery(p) { p.ranchMastery = Math.round(R.masteryOf(p.ranch) * 1e4) / 1e4; }
  function settleNow(p, now = Date.now()) { const r = p.ranch; r.last = now; return { farm: F.settle(r.farm, r, F.crewOf(r.farm), now, world.farmMkt) }; }
  /* 🌾 Farm Crate keys: one per new farm level (two every 5th), paid whenever the level moved (you, your crew, a crate) */
  function payKeys(p, s) { const fm = p.ranch.farm; fm.kl ??= 1; let n = 0; while (fm.kl < fm.lv) { fm.kl++; n += fm.kl % 5 === 0 ? 2 : 1; }
    if (n) { giveKey(p, 'farm', n); if (s) toast(s, `🌾 +${n} Farm Crate key${n > 1 ? 's' : ''} for farm level ${fm.lv} (open it in 🎁 Crates)`, 'good'); } }
  function done(s) { payKeys(s.p, s); send(s, meState(s)); }
  /* a Farm Crate reward. e = the pool entry. Coins are sized to one full field of your best crop. */
  function crateReward(p, e, s) {
    const r = p.ranch, fm = r.farm, now = Date.now(); settleNow(p, now);
    const best = [...F.CROPS].reverse().find((C) => fm.lv >= C.lv) || F.CROPS[0], field = Math.max(20, best.yield * F.GOODS[best.id].price * fm.plots.length);
    const out = (type, label, amt) => ({ type, label, rarity: e.r, ...(amt !== undefined ? { amt } : {}) });
    const coins = (f, label) => { const c = Math.round(field * f * (0.8 + Math.random() * 0.4)); r.treats = (r.treats || 0) + c; bump(p, 'farmCoins', c); return out('coins', `${label || '🪙'} ${G.fmt(c)} Farm Coins`, c); };
    const xp = (f) => { const x = Math.max(5, Math.round(F.xpForLevel(fm.lv) * f)); F.addXp(fm, x); payKeys(p, s); return out('fxp', `🌱 ${G.fmt(x)} Farm XP`, x); };
    switch (e.id) {
      case 'f_coin': return coins(1 + Math.random());
      case 'f_coin_m': return coins(4 + Math.random() * 2, '🪙 Sack:');
      case 'f_coin_l': return coins(12 + Math.random() * 4, '🪙 Barrel:');
      case 'f_bumper': { const o = coins(60, '🌽 BUMPER HARVEST:'); if (sysChat) sysChat(`🌽 ${p.name} found a BUMPER HARVEST in a Farm Crate: 🪙 ${G.fmt(o.amt)} Farm Coins!`, 'rare'); return o; }
      case 'f_grow': { let n = 0; for (const P of fm.plots) if (P.c && F.progressAt(P, now, r) < 1) { P.p = 1; P.at = now; n++; } return n ? out('grow', `⏩ ${n} crop${n > 1 ? 's' : ''} ripened. Go harvest!`) : coins(2); }
      case 'f_coop': { let n = 0; for (const S0 of fm.slots) if (S0.a) { F.coopSettle(S0, now); const E = F.eggsOf(S0), cap = F.penCap(S0); while (E.length < cap) { E.push(S0.ls++); n++; } S0.n = E.length; S0.at = now; }
        return n ? out('coop', `🥚 Coops filled: +${n} goods waiting`) : coins(2); }
      case 'f_animal': { const open = fm.slots.map((S0, i) => [S0, i]).filter(([S0]) => S0.a && F.animalsIn(S0) < F.PEN_MAX);
        if (!open.length && !fm.slots.some((S0) => S0.a)) open.push([fm.slots[0], 0]);
        if (!open.length) return coins(6, '🪙 Sack:'); const [S0, i] = open[Math.floor(Math.random() * open.length)], A = F.ANIMALS[i];
        F.coopSettle(S0, now); if (!S0.a) { S0.a = A.id; S0.k = 1; S0.at = now; } else S0.k = F.animalsIn(S0) + 1; return out('animal', `${A.icon} A free ${A.name.replace(/s$/, '').toLowerCase()} (${S0.k} in the pen)`); }
      case 'f_train': { const L = (fm.hands || []).filter((h) => h.lv < F.TRAIN_MAX); if (!L.length) return coins(5, '🪙 Sack:'); const h = L[Math.floor(Math.random() * L.length)]; h.lv++; return out('train', `🎓 ${h.n} trained to level ${h.lv}`); }
      case 'f_xp': return xp(0.3 + Math.random() * 0.3);
      case 'f_lvl': { const o = xp(1); return { ...o, label: `🆙 A whole farm level (${G.fmt(o.amt)} Farm XP)` }; }
    }
    return coins(1);
  }

  // ---- tower lines: critters used to boost them; nothing does now (kept so BaseSim.rebuild needs no change) ----
  function lineBoost() { return { mult: 1, rate: 1, gild: 0 }; }

  // ---- every second from the world loop: settle online players now and then; market demand drifts back ----
  let acc = 0, mktAcc = 0;
  function tick(dt) {
    acc += dt; if (acc < 5) return; acc = 0; const now = Date.now();
    for (const s of sessions.values()) if (s.p && s.p.ranch) settleNow(s.p, now);
    mktAcc += 5; if (mktAcc >= 60) { mktAcc = 0; F.demandTick(world.farmMkt, 1); }
  }
  const farmOf = (s) => s.p.ranch.farm;
  const here = (s) => (s.inRanch ? null : '🌾 Walk into your farm first (key 4).');
  const intIn = (v, n) => Number.isInteger(v) && v >= 0 && v < n;
  const handOf = (fm, u) => fm.hands.find((h) => h.u === u) || null;
  function farmDone(s, lv, fx) { if (lv) { toast(s, `🌾 Farm level ${farmOf(s).lv}! New seeds, animals or equipment may be unlocked.`, 'good'); sfxTo(s, 'achievement'); } else if (fx) sfxTo(s, fx); done(s); }
  // 🚜 one click works a sweep of plots (your equipment): the clicked plot first, then along the row, then nearby rows
  function sweep(s, m, need, act) {
    if (here(s)) return err(s, here(s)); const p = s.p; settleNow(p); const fm = p.ranch.farm; if (!intIn(m && m.i, fm.plots.length)) return err(s, 'Pick a plot.');
    const now = Date.now(), T = F.toolOf(fm), list = (m.one ? [m.i] : F.sweepOf(fm, m.i, fm.plots.length)).filter((j) => need(fm.plots[j], now, p.ranch)).slice(0, T.n);   /* one: the plot you drive over */
    if (m.one && (fm.tool || 0) < 3) return err(s, '🚜 Drive-over farming needs a Small Tractor.');
    let n = 0, got = 0, lv = 0, first = null;
    for (const j of list) { const o = act(fm, j, p.ranch, now); if (typeof o === 'string') { first ??= o; if (n) break; else continue; } n++; got += o.n || 0; lv += o.lv || 0; }
    if (!n) return err(s, first || 'Nothing to do there.');
    return { n, got, lv, T };
  }

  // ---- client messages ----
  const handlers = {
    /* the client tells the server when you walk into / out of the farm. Leaving with a load puts you at your plot:
       the haul to the Capital starts from home. */
    ranchEnter(s) { if (s.inMine || s.inBsm) return; s.inRanch = true; goHome(s); settleNow(s.p); },
    ranchLeave(s) { if (!s.inRanch) return; s.inRanch = false; if (F.countOf(farmOf(s).cargo) > 0) { goHome(s); toast(s, '🚚 Loaded up! Haul your cargo to the 🎪 Capital market to sell it (no fast travel with a load).', 'good'); } },
    /* plant / water / harvest (a sweep: see sweep), collect coops. m = { i, crop } */
    farmPlant(s, m) { const crop = m && typeof m.crop === 'string' ? m.crop : '';
      const o = sweep(s, m, (P) => !P.c, (fm, j, r, now) => F.plant(fm, j, crop, r, now)); if (!o) return;
      bump(s.p, 'farmPlant', o.n); if (o.n > 1) toast(s, `${o.T.icon} Planted ${o.n} plots`); farmDone(s, 0, 'place'); },
    farmWater(s, m) { const o = sweep(s, m, (P, now, r) => P.c && !P.w && F.progressAt(P, now, r) < 1, (fm, j, r, now) => F.water(fm, j, r, now)); if (!o) return;
      if (o.n > 1) toast(s, `${o.T.icon} Watered ${o.n} plots`); farmDone(s, 0, 'drop'); },
    farmHarvest(s, m) { const o = sweep(s, m, (P, now, r) => P.c && F.progressAt(P, now, r) >= 1, (fm, j, r, now) => F.harvest(fm, j, r, now, 0, true)); if (!o) return;
      bump(s.p, 'farmHarvest', o.got); if (o.n > 1) toast(s, `${o.T.icon} Harvested ${o.n} plots (+${o.got} goods)`, 'good'); farmDone(s, o.lv, 'cash'); },
    farmCollect(s, m) {
      if (here(s)) return err(s, here(s)); const p = s.p; settleNow(p); const fm = p.ranch.farm; if (!intIn(m && m.i, fm.slots.length)) return err(s, 'Pick a coop.');
      const now = Date.now(), k = m.one ? 1 : Math.max(1, Math.ceil(F.toolOf(fm).n / 2));   /* equipment helps here too: half its sweep in coops; one = you walked up to it */
      const order = [m.i, ...fm.slots.map((x, j) => j).filter((j) => j !== m.i).sort((a, b) => F.coopCount(fm.slots[b], now) - F.coopCount(fm.slots[a], now))].slice(0, k);
      let n = 0, lv = 0, first = null; for (const j of order) { const o = F.collect(fm, j, now, true); if (typeof o === 'string') { first ??= o; continue; } n += o.n; lv += o.lv || 0; }
      if (!n) return m.one ? done(s) : err(s, first || 'Nothing to collect yet.'); toast(s, `🧺 Picked up ${n} ${F.GOODS[F.animalById(fm.slots[m.i].a).good].icon} · carrying ${F.countOf(fm.cargo)}/${F.vehicleOf(fm).cap}`); farmDone(s, lv, 'cash'); },
    /* 🧺 pick up one good lying in a pen: m = { i: pen, s: its serial } (you walked over it) */
    farmPick(s, m) {
      if (here(s)) return; const p = s.p, fm = p.ranch.farm; if (!intIn(m && m.i, fm.slots.length) || !Number.isInteger(m.s)) return;
      const o = F.pick(fm, m.i, m.s, Date.now()); if (o === 'gone' || o === 'full') return done(s); if (typeof o === 'string') return err(s, o);   /* full: the client shows "hands full" itself */
      bump(p, 'farmCollect', 1); farmDone(s, o.lv, null);
    },
    /* buy: m = { what: 'plot' | 'slot' | 'barn' | 'veh' | 'tool', id } and animals: m = { what: 'animal', i, id } */
    farmBuy(s, m) {
      const p = s.p, r = p.ranch, fm = r.farm; settleNow(p); const what = m && m.what, pay = (c, label) => { if ((r.treats || 0) < c) { err(s, `${label} costs 🪙 ${G.fmt(c)} Farm Coins.`); return false; } r.treats -= c; return true; };
      if (what === 'plot') { if (fm.plots.length >= F.PLOTS_MAX) return err(s, 'All plots bought.'); if (!pay(F.plotCost(fm.plots.length), 'A new plot')) return; fm.plots.push({ c: null, p: 0, w: false, at: 0 }); }
      else if (what === 'slot') { return err(s, 'Every animal has its own area now: buy more animals at its sign.');   /* (old clients) */ fm.slots.push({ a: null, n: 0, at: 0 }); }
      else if (what === 'barn') { if (fm.barn >= F.BARN_MAX) return err(s, 'Your barn is as big as it gets.'); if (!pay(F.barnCost(fm.barn), 'A bigger barn')) return; fm.barn++; }
      else if (what === 'veh') { const k = m.id; if (!Number.isInteger(k) || k <= fm.veh || k >= F.VEHICLES.length) return err(s, 'Pick a better vehicle.'); const V = F.VEHICLES[k];
        if (fm.lv < V.lv) return err(s, `${V.icon} ${V.name} unlocks at farm level ${V.lv}.`); if (!pay(V.cost, `${V.icon} ${V.name}`)) return; fm.veh = k; toast(s, `${V.icon} ${V.name}! Carries ${V.cap}, ${V.speed}× speed while hauling.`, 'good'); }
      else if (what === 'tool') { const k = m.id; if (!Number.isInteger(k) || k <= (fm.tool || 0) || k >= F.TOOLS.length) return err(s, 'Pick better equipment.'); const T = F.TOOLS[k];
        if (fm.lv < T.lv) return err(s, `${T.icon} ${T.name} unlocks at farm level ${T.lv}.`); if (!pay(T.cost, `${T.icon} ${T.name}`)) return; const was = F.eraOf(fm); fm.tool = k;
        toast(s, `${T.icon} ${T.name}! One click now works ${T.n} plots.`, 'good'); if (F.eraOf(fm) > was) eraUp(s, fm); }
      else if (what === 'animal') {   /* 🐔 one more animal for pen i (an empty pen: m.id picks the kind) */
        if (!intIn(m.i, fm.slots.length)) return err(s, 'Pick an area.'); const S0 = fm.slots[m.i], A = F.ANIMALS[m.i]; if (!A) return err(s, 'Pick an area.');
        if (fm.lv < A.lv) return err(s, `${A.icon} ${A.name} unlock at farm level ${A.lv}.`); const k = F.animalsIn(S0); if (k >= F.PEN_MAX) return err(s, `That area is full (${F.PEN_MAX} ${A.name.toLowerCase()}).`);
        if (!pay(F.animalCost(A, k), `Another ${A.icon}`)) return; const now = Date.now();
        if (!S0.a) { Object.assign(S0, { a: A.id, k: 1, n: 0, eg: [], ls: 0, at: now }); } else { F.coopSettle(S0, now); S0.k = k + 1; }
        toast(s, `${A.icon} ${S0.k === 1 ? 'Your first ' + A.name.toLowerCase().replace(/s$/, '') + '!' : S0.k + ' ' + A.name.toLowerCase() + ' now'}: ${S0.k} × one ${F.GOODS[A.good].icon} every ${A.every} s.`, 'good'); }
      else return err(s, 'Buy what?');
      if (what === 'veh' && fm.veh >= 4 && F.eraOf(fm) === 2 && !fm.era2) eraUp(s, fm);
      sfxTo(s, 'upgrade'); done(s);
    },
    /* 👷 hire a farmhand (m = {}), train one (m = { u }), give a job (m = { u, job: 'field' | 'coop' | 'stand' | 'driver' | null }), let one go (m = { u }) */
    farmHire(s) {
      const p = s.p, r = p.ranch, fm = r.farm; settleNow(p);
      if (fm.lv < F.HIRE_LV) return err(s, `👷 Hiring opens at farm level ${F.HIRE_LV}.`);
      if (fm.hands.length >= F.handCap(r)) return err(s, `🛏️ Your Bunkhouse sleeps ${F.handCap(r)}. Build it bigger (Upgrades).`);
      const c = F.hireCost(fm.hands.length); if ((r.treats || 0) < c) return err(s, `Hiring costs 🪙 ${G.fmt(c)} Farm Coins.`);
      const was = F.eraOf(fm); r.treats -= c; const used = new Set(fm.hands.map((h) => h.n)); const n = F.HAND_NAMES.find((x) => !used.has(x)) || 'Hand ' + fm.nh;
      fm.hands.push({ u: fm.nh++, n, job: null, lv: 1 }); bump(p, 'farmHire'); toast(s, `👷 ${n} joined your farm! Give them a job.`, 'good'); sfxTo(s, 'upgrade');
      if (F.eraOf(fm) > was) eraUp(s, fm); done(s);
    },
    farmTrain(s, m) {
      const p = s.p, r = p.ranch, fm = r.farm; settleNow(p); const h = handOf(fm, m && m.u); if (!h) return err(s, 'Pick one of your farmhands.');
      if (h.lv >= F.TRAIN_MAX) return err(s, `${h.n} is fully trained.`); const c = F.trainCost(h.lv); if ((r.treats || 0) < c) return err(s, `Training costs 🪙 ${G.fmt(c)} Farm Coins.`);
      r.treats -= c; h.lv++; sfxTo(s, 'upgrade'); done(s);
    },
    farmJob(s, m) {
      const p = s.p, fm = p.ranch.farm; settleNow(p); const h = handOf(fm, m && m.u); if (!h) return err(s, 'Pick one of your farmhands.');
      if (m.job === null) { h.job = null; delete fm.wacc[h.u]; delete fm.trip[h.u]; return done(s); }
      if (typeof m.job !== 'string' || !Object.prototype.hasOwnProperty.call(F.JOBS, m.job)) return err(s, 'Pick a job.');
      if (m.job === 'driver' && (fm.veh || 0) < F.DRIVER_VEH) return err(s, `🚛 Drivers need a vehicle: buy a ${F.VEHICLES[F.DRIVER_VEH].icon} ${F.VEHICLES[F.DRIVER_VEH].name} or better.`);
      h.job = m.job; delete fm.wacc[h.u]; delete fm.trip[h.u]; done(s);
    },
    farmFire(s, m) { const p = s.p, fm = p.ranch.farm; settleNow(p); const h = handOf(fm, m && m.u); if (!h) return err(s, 'Pick one of your farmhands.');
      fm.hands = fm.hands.filter((x) => x !== h); delete fm.wacc[h.u]; delete fm.trip[h.u]; toast(s, `👋 ${h.n} moved on.`); done(s); },
    /* the seed field hands replant */
    farmAuto(s, m) { const C = F.cropById(m && m.crop); if (!C) return err(s, 'Pick a seed.'); const fm = farmOf(s); if (fm.lv < C.lv) return err(s, `Unlocks at farm level ${C.lv}.`); fm.auto = C.id; done(s); },
    /* sell at your roadside stand (eggs and cheap produce, 60%). m = { good } or {} for everything it buys */
    farmStand(s, m) { if (here(s)) return err(s, here(s)); const p = s.p; settleNow(p); const only = m && typeof m.good === 'string' && F.GOODS[m.good] ? m.good : null;
      if (only && !F.GOODS[only].stand) return err(s, `🏪 The stand only buys ${F.STAND_GOODS.map((id) => F.GOODS[id].icon).join(' ')}. Haul ${F.GOODS[only].icon} ${F.GOODS[only].name} to the 🎪 Capital market.`);
      const c = F.sellStand(p.ranch.farm, p.ranch, Infinity, only); if (!(c > 0)) return err(s, `Nothing the stand buys (${F.STAND_GOODS.map((id) => F.GOODS[id].icon).join(' ')}): pick up eggs at your coops first.`);
      toast(s, `🏪 Sold at your stand for 🪙 ${G.fmt(c)}`, 'good'); bump(p, 'farmCoins', c); sfxTo(s, 'cash'); done(s); },
    /* load the barn into your vehicle (at the farm) or unload it back. m = { back: true } to unload */
    farmLoad(s, m) {
      if (here(s)) return err(s, here(s)); const p = s.p; settleNow(p); const fm = p.ranch.farm, V = F.vehicleOf(fm);
      if (m && m.back) { const room = F.barnCap(fm) - F.countOf(fm.store); let moved = 0; for (const id of Object.keys(fm.cargo)) { const n = Math.min(fm.cargo[id], room - moved); if (n > 0) { F.addTo(fm.cargo, id, -n); F.addTo(fm.store, id, n); moved += n; } } if (!moved) return err(s, 'Nothing to unload (or the barn is full).'); return done(s); }
      let room = V.cap - F.countOf(fm.cargo), moved = 0; if (room <= 0) return err(s, `${V.icon} Your ${V.name} is full (${V.cap}).`);
      for (const id of F.GOOD_IDS.slice().sort((a, b) => F.GOODS[b].price - F.GOODS[a].price)) { const n = Math.min(fm.store[id] || 0, room); if (n > 0) { F.addTo(fm.store, id, -n); F.addTo(fm.cargo, id, n); room -= n; moved += n; } if (room <= 0) break; }
      if (!moved) return err(s, 'Your barn is empty.'); toast(s, `${V.icon} Loaded ${moved} goods. Leave the farm and haul them to the 🎪 Capital market.`, 'good'); sfxTo(s, 'place'); done(s);
    },
    /* sell your cargo at the Capital market: you have to be standing there */
    farmSellTown(s) {
      const p = s.p, fm = p.ranch.farm; if (s.inRanch || s.inMine || s.f) return err(s, 'Haul it to the 🎪 Capital market first.');
      const M = G.hubSites(0, 0).market; if (Math.hypot(s.x - M.x, s.y - M.y) > 9) return err(s, '🎪 Sell at the Farmers Market stalls in the Capital.');
      if (!F.countOf(fm.cargo)) return err(s, 'You have no cargo. Load your vehicle at the farm.');
      const o = F.sellTown(fm, p.ranch, world.farmMkt); bump(p, 'farmCoins', o.coins);
      if (o.n >= 25 && Math.random() < Math.min(0.6, o.n / 200)) { giveKey(p, 'farm'); toast(s, '🌾 +1 Farm Crate key for a big haul!', 'good'); }   /* 25 goods: 12.5%, 120+: 60% */
      toast(s, `🎪 Sold ${o.n} goods at the Capital market for 🪙 ${G.fmt(o.coins)}!`, 'good'); sfxTo(s, 'achievement');
      if (o.coins >= 2000 && sysChat) { const top = o.lines.sort((a, b) => b[2] - a[2])[0]; sysChat(`🚚 ${p.name} hauled ${o.n} goods to the Capital market (mostly ${F.GOODS[top[0]].icon} ${F.GOODS[top[0]].name}) for 🪙 ${G.fmt(o.coins)}`); }
      done(s);
    },
    /* 💠 the mine exchange: Shards -> Farm Coins. m = { n } */
    farmTrade(s, m) {
      const p = s.p, n = m && m.n; if (!Number.isInteger(n) || n < 1) return err(s, 'How many Shards?'); if ((p.mine.shards || 0) < n) return err(s, 'Not enough 💠 Shards.');
      const coins = Math.floor(n * F.tradeRate(p.mine.rank)); if (coins < 1) return err(s, 'Trade more Shards.'); settleNow(p);
      p.mine.shards -= n; p.ranch.treats = (p.ranch.treats || 0) + coins; toast(s, `💠 → 🪙 ${G.fmt(coins)} Farm Coins`, 'good'); sfxTo(s, 'cash'); done(s);
    },
    /* buy a farm upgrade. m = { id: 'permits' (Bunkhouse) | 'forage' (Fertiliser) } */
    ranchUp(s, m) {
      const p = s.p, r = p.ranch; settleNow(p);
      const id = m && m.id; if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(R.UPGRADES, id)) return err(s, 'Unknown upgrade.');
      const U = R.UPGRADES[id], lv = R.upLv(r, id); if (lv >= U.max) return err(s, 'Maxed out.');
      const cost = R.upCost(id, lv); if (r.treats < cost) return err(s, `${U.name} costs 🪙 ${G.fmt(cost)} Farm Coins.`);
      r.treats -= cost; r.up[id] = lv + 1; sfxTo(s, 'upgrade'); done(s);
    },
  };
  // 🧭 a new era: a big toast once (era 2 / era 3)
  function eraUp(s, fm) { const e = F.eraOf(fm), E = F.ERAS[e]; if (!E || (fm.eraSeen || 1) >= e) return; fm.eraSeen = e; if (e === 2) fm.era2 = 1;
    toast(s, `${E.icon} New era: ${E.name}! Next: ${E.goal}`, 'good'); sfxTo(s, 'achievement'); }
  // test-only cheat (scripts/test-ranch-server.js starts the server with RANCH_TEST=1): set coins / farm state directly
  if (process.env.RANCH_TEST === '1') handlers.ranchDev = (s, m) => {
    const r = s.p.ranch; if (typeof m.treats === 'number') r.treats = m.treats;
    if (m.farm && typeof m.farm === 'object') { const fm = r.farm; for (const k of ['lv', 'veh', 'barn', 'tool']) if (Number.isInteger(m.farm[k])) fm[k] = m.farm[k];
      if (Number.isInteger(m.farm.plots)) while (fm.plots.length < Math.min(F.PLOTS_MAX, m.farm.plots)) fm.plots.push({ c: null, p: 0, w: false, at: 0 });

      if (m.farm.store && typeof m.farm.store === 'object') for (const [id, n] of Object.entries(m.farm.store)) if (F.GOODS[id] && Number.isInteger(n)) fm.store[id] = n;
      if (Array.isArray(m.farm.legacy)) { fm.slots = m.farm.legacy.map((x) => ({ a: x.a || null, k: x.k, n: x.n || 0, at: Date.now() })); delete r.farmV3; ensure(s.p); }
      if (Number.isInteger(m.farm.eggs) && fm.slots[0]) { const S0 = fm.slots[0]; S0.eg = []; S0.ls = S0.ls || 0; for (let j = 0; j < m.farm.eggs; j++) S0.eg.push(S0.ls++); S0.n = S0.eg.length; S0.at = Date.now(); }
      if (m.farm.cargo && typeof m.farm.cargo === 'object') { fm.cargo = {}; for (const [id, n] of Object.entries(m.farm.cargo)) if (F.GOODS[id] && Number.isInteger(n) && n > 0) fm.cargo[id] = n; }
      if (m.farm.ripe) for (const P of fm.plots) if (P.c) { P.p = 1; P.at = Date.now(); }
      if (Number.isInteger(m.farm.back)) fm.last = Date.now() - m.farm.back * 1000; }
    if (Array.isArray(m.crits)) { r.crits = m.crits; r.farmV2 = 0; ensure(s.p); }   /* migration test: old critters */
    if (m.tpMarket && ctx.tp) { const M = G.hubSites(0, 0).market; ctx.tp(s, M.x + 1, M.y + 1); }
    done(s);
  };

  return { F, R, isOpen, ensure, settleNow, refreshMastery, lineBoost, tick, handlers, CLOSED, done, crateReward, payKeys };
};
