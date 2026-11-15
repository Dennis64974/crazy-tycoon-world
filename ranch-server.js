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
  const { G, send, toast, err, meState, sfxTo, bump, sessions, world, goHome, sysChat } = ctx;
  world.farmMkt ??= {};   /* 🛒 Capital market demand per good, shared by everyone (saved with the world) */
  const CLOSED = '🚧 The Farm is still being built.';
  const isOpen = () => R.OPEN || process.env.RANCH_OPEN === '1';

  // ---- data ----
  function ensure(p) {
    p.ranch ??= R.newRanch();
    const r = p.ranch, d = R.newRanch();
    for (const k of Object.keys(d)) r[k] ??= d[k];
    if (!r.farm) {   /* a brand-new farm: a chicken coop and a little seed money to start with */
      r.farm = F.newFarm(); r.farm.slots[0] = { a: 'chicken', n: 0, at: Date.now() }; r.treats = (r.treats || 0) + 60; r.farmV1 = 1; r.farmV2 = 1;
    }
    const fd = F.newFarm(); for (const k of Object.keys(fd)) r.farm[k] ??= fd[k];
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
    refreshMastery(p);
  }
  // Ranch Mastery (the old critter Index, now frozen) is stored on the player so G.sideMult can add it
  function refreshMastery(p) { p.ranchMastery = Math.round(R.masteryOf(p.ranch) * 1e4) / 1e4; }
  function settleNow(p, now = Date.now()) { const r = p.ranch; r.last = now; return { farm: F.settle(r.farm, r, F.crewOf(r.farm), now, world.farmMkt) }; }
  function done(s) { send(s, meState(s)); }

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
    const now = Date.now(), T = F.toolOf(fm), list = F.sweepOf(fm, m.i, fm.plots.length).filter((j) => need(fm.plots[j], now, p.ranch)).slice(0, T.n);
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
    farmHarvest(s, m) { const o = sweep(s, m, (P, now, r) => P.c && F.progressAt(P, now, r) >= 1, (fm, j, r, now) => F.harvest(fm, j, r, now)); if (!o) return;
      bump(s.p, 'farmHarvest', o.got); if (o.n > 1) toast(s, `${o.T.icon} Harvested ${o.n} plots (+${o.got} goods)`, 'good'); farmDone(s, o.lv, 'cash'); },
    farmCollect(s, m) {
      if (here(s)) return err(s, here(s)); const p = s.p; settleNow(p); const fm = p.ranch.farm; if (!intIn(m && m.i, fm.slots.length)) return err(s, 'Pick a coop.');
      const now = Date.now(), k = Math.max(1, Math.ceil(F.toolOf(fm).n / 2));   /* equipment helps here too: half its sweep in coops */
      const order = [m.i, ...fm.slots.map((x, j) => j).filter((j) => j !== m.i).sort((a, b) => F.coopCount(fm.slots[b], now) - F.coopCount(fm.slots[a], now))].slice(0, k);
      let n = 0, lv = 0, first = null; for (const j of order) { const o = F.collect(fm, j, now); if (typeof o === 'string') { first ??= o; continue; } n += o.n; lv += o.lv || 0; }
      if (!n) return err(s, first || 'Nothing to collect yet.'); if (k > 1) toast(s, `🧺 Collected ${n} goods`); farmDone(s, lv, 'cash'); },
    /* buy: m = { what: 'plot' | 'slot' | 'barn' | 'veh' | 'tool', id } and animals: m = { what: 'animal', i, id } */
    farmBuy(s, m) {
      const p = s.p, r = p.ranch, fm = r.farm; settleNow(p); const what = m && m.what, pay = (c, label) => { if ((r.treats || 0) < c) { err(s, `${label} costs 🪙 ${G.fmt(c)} Farm Coins.`); return false; } r.treats -= c; return true; };
      if (what === 'plot') { if (fm.plots.length >= F.PLOTS_MAX) return err(s, 'All plots bought.'); if (!pay(F.plotCost(fm.plots.length), 'A new plot')) return; fm.plots.push({ c: null, p: 0, w: false, at: 0 }); }
      else if (what === 'slot') { if (fm.slots.length >= F.SLOTS_MAX) return err(s, 'All coop slots bought.'); if (!pay(F.slotCost(fm.slots.length), 'A new coop')) return; fm.slots.push({ a: null, n: 0, at: 0 }); }
      else if (what === 'barn') { if (fm.barn >= F.BARN_MAX) return err(s, 'Your barn is as big as it gets.'); if (!pay(F.barnCost(fm.barn), 'A bigger barn')) return; fm.barn++; }
      else if (what === 'veh') { const k = m.id; if (!Number.isInteger(k) || k <= fm.veh || k >= F.VEHICLES.length) return err(s, 'Pick a better vehicle.'); const V = F.VEHICLES[k];
        if (fm.lv < V.lv) return err(s, `${V.icon} ${V.name} unlocks at farm level ${V.lv}.`); if (!pay(V.cost, `${V.icon} ${V.name}`)) return; fm.veh = k; toast(s, `${V.icon} ${V.name}! Carries ${V.cap}, ${V.speed}× speed while hauling.`, 'good'); }
      else if (what === 'tool') { const k = m.id; if (!Number.isInteger(k) || k <= (fm.tool || 0) || k >= F.TOOLS.length) return err(s, 'Pick better equipment.'); const T = F.TOOLS[k];
        if (fm.lv < T.lv) return err(s, `${T.icon} ${T.name} unlocks at farm level ${T.lv}.`); if (!pay(T.cost, `${T.icon} ${T.name}`)) return; const was = F.eraOf(fm); fm.tool = k;
        toast(s, `${T.icon} ${T.name}! One click now works ${T.n} plots.`, 'good'); if (F.eraOf(fm) > was) eraUp(s, fm); }
      else if (what === 'animal') { if (!intIn(m.i, fm.slots.length)) return err(s, 'Pick a coop.'); const A = F.animalById(m.id); if (!A) return err(s, 'Pick an animal.');
        const S0 = fm.slots[m.i]; if (S0.a) return err(s, 'That coop already has animals.'); if (fm.lv < A.lv) return err(s, `${A.icon} ${A.name} unlock at farm level ${A.lv}.`);
        if (!pay(A.cost, `${A.icon} ${A.name}`)) return; S0.a = A.id; S0.n = 0; S0.at = Date.now(); }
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
      const c = F.sellStand(p.ranch.farm, p.ranch, Infinity, only); if (!(c > 0)) return err(s, `Nothing the stand buys (${F.STAND_GOODS.map((id) => F.GOODS[id].icon).join(' ')}) is in the barn.`);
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
      if (Number.isInteger(m.farm.slots)) while (fm.slots.length < Math.min(F.SLOTS_MAX, m.farm.slots)) fm.slots.push({ a: null, n: 0, at: 0 });
      if (m.farm.store && typeof m.farm.store === 'object') for (const [id, n] of Object.entries(m.farm.store)) if (F.GOODS[id] && Number.isInteger(n)) fm.store[id] = n;
      if (m.farm.ripe) for (const P of fm.plots) if (P.c) { P.p = 1; P.at = Date.now(); }
      if (Number.isInteger(m.farm.back)) fm.last = Date.now() - m.farm.back * 1000; }
    if (Array.isArray(m.crits)) { r.crits = m.crits; r.farmV2 = 0; ensure(s.p); }   /* migration test: old critters */
    if (m.tpMarket && ctx.tp) { const M = G.hubSites(0, 0).market; ctx.tp(s, M.x + 1, M.y + 1); }
    done(s);
  };

  return { F, R, isOpen, ensure, settleNow, refreshMastery, lineBoost, tick, handlers, CLOSED, done };
};
