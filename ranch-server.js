// 🐾 CRITTER RANCH: the server side (design: RANCH-DESIGN.md, rules: shared/ranch.js, tasks: TASKS.md "Ranch").
// server.js creates this once:  const ranch = makeRanch({ ...helpers });  and uses ranch.ensure / ranch.tick /
// ranch.lineBoost / ranch.handlers. Everything about the ranch lives in THIS file, so you rarely need server.js.
//
// Player data: p.ranch = R.newRanch() + critters. A critter:
//   { u: unique id, s: species id ('meadow_0'), star: 1..5, lv, xp, tr: trait id, sh: shiny?, job: null | { f, slot }, lk: locked? }
// RULES FOR EVERY HANDLER (the client is untrusted):
//   1. if (!isOpen()) return err(s, CLOSED);
//   2. settleNow(s.p) before reading or changing the ranch
//   3. validate EVERY field of m (types, ranges, ownership, costs) before changing anything
//   4. after a change: done(s, jobsChanged)  (sends the new state; rebuilds the tower sim when a job changed)
const R = require('./shared/ranch.js');
const F = require('./shared/farm.js');   // 🌾 the farm (2026-11-14): crops, coops, barn, stand, town runs, vehicles, critter farmhands

module.exports = function makeRanch(ctx) {
  const { G, send, toast, err, meState, sfxTo, bump, sessions, sims, pledgePoints, world, goHome, sysChat } = ctx;
  world.farmMkt ??= {};   /* 🛒 Capital market demand per good, shared by everyone (saved with the world) */
  const CLOSED = '🚧 The Critter Ranch is still being built.';
  const isOpen = () => R.OPEN || process.env.RANCH_OPEN === '1';

  // ---- data ----
  function ensure(p) {
    p.ranch ??= R.newRanch();
    const r = p.ranch, d = R.newRanch();
    for (const k of Object.keys(d)) r[k] ??= d[k];
    r.crits = r.crits.filter((c) => R.SPECIES[c.s]);   // a species that no longer exists is dropped
    r.farm ??= F.newFarm(); const fd = F.newFarm(); for (const k of Object.keys(fd)) r.farm[k] ??= fd[k];
    /* farmV1: critters no longer work tower lines (they work the farm now); Treats are Farm Coins */
    if (!r.farmV1) { r.farmV1 = 1; let n = 0; for (const c of r.crits) if (c.job && c.job.f !== undefined) { c.job = null; n++; } if (n) p.farmMoved = n; }
    refreshMastery(p);
  }
  // Ranch Mastery is stored on the player so G.sideMult can add it without knowing the ranch rules
  function refreshMastery(p) { p.ranchMastery = Math.round(R.masteryOf(p.ranch) * 1e4) / 1e4; }
  // a gap of over a minute since the last settle means the player was away: that time counts at the offline rate
  function settleNow(p, now = Date.now()) { const r = p.ranch, o = R.settle(r, now, sessions.has(p.id) && now - (r.last || 0) < 60000); o.farm = F.settle(r.farm, r, crewOf(r), now); return o; }
  /* the critters working the farm, as the farm sim wants them */
  const crewOf = (r) => r.crits.filter((c) => c.job && c.job.farm).map((c) => ({ u: c.u, job: c.job.farm, apm: F.apm(R.power(c), c.tr), lucky: c.tr === 'lucky' }));
  const critOf = (p, u) => p.ranch.crits.find((c) => c.u === u) || null;
  const workerOn = (p, f, slot) => (p.ranch ? p.ranch.crits.find((c) => c.job && c.job.f === f && c.job.slot === slot) : null) || null;
  function done(s, jobsChanged) {
    if (jobsChanged) { const sim = sims.get(s.p.id); if (sim) sim.rebuild(); }
    refreshMastery(s.p); send(s, meState(s));
  }

  // ---- what a worker does to its tower line (called by BaseSim.rebuild in server.js) ----
  function lineBoost(p, f, slot) {
    const c = null;   /* 🌾 farmV1: critters work the farm now, not tower lines */
    return { mult: R.workerMult(c), rate: R.workerRate(c), gild: R.workerGild(c) };
  }

  // ---- every second from the world loop: settle online players now and then, so Treats tick up ----
  let acc = 0;
  function tick(dt) {
    acc += dt; if (acc < 5) return; acc = 0; const now = Date.now();
    for (const s of sessions.values()) if (s.p && s.p.ranch) { const o = settleNow(s.p, now); if (o.levels > 0) refreshMastery(s.p); }
    mktAcc += 5; if (mktAcc >= 60) { mktAcc = 0; F.demandTick(world.farmMkt, 1); }
  }
  let mktAcc = 0;
  const farmOf = (s) => s.p.ranch.farm;
  const here = (s) => (s.inRanch ? null : '🌾 Walk into your farm first (key 4).');
  const intIn = (v, n) => Number.isInteger(v) && v >= 0 && v < n;
  function farmDone(s, r, fx) { if (r && r.lv) { toast(s, `🌾 Farm level ${farmOf(s).lv}! New seeds or animals may be unlocked.`, 'good'); sfxTo(s, 'achievement'); } else if (fx) sfxTo(s, fx); done(s, false); }

  // ---- client messages ----
  const handlers = {
    /* hatch an egg. m = { egg: 'meadow' } */
    ranchHatch(s, m) {
      if (!isOpen()) return err(s, CLOSED); const p = s.p, r = p.ranch; settleNow(p);
      const E = R.eggById(m && typeof m.egg === 'string' ? m.egg : null); if (!E) return err(s, 'Pick an egg.');
      if (!R.eggUnlocked(E.id, G.climbOf(p))) return err(s, `${E.icon} ${E.name} unlocks when your tower has climbed ${E.climb} floors.`);
      if (r.crits.length >= R.penCap(r)) return err(s, '🏡 Your pen is full. Merge, release or buy a Bigger Pen.');
      if (r.free > 0 && E.id === 'meadow') r.free--;
      else if (r.treats < E.cost) return err(s, `${E.icon} ${E.name} costs 🍖 ${G.fmt(E.cost)} Treats.`);
      else r.treats -= E.cost;
      const h = R.rollHatch(E.id, R.hatchLuck(r), Math.random);
      const c = { u: r.nu++, s: h.s, star: 1, lv: 1, xp: 0, tr: h.tr, sh: h.sh, job: null, lk: false };
      r.crits.push(c); r.idx[R.idxKey(c)] = 1; r.hatched = (r.hatched || 0) + 1; bump(p, 'ranchHatch');
      if (pledgePoints) pledgePoints(p, 500 * (1 + R.SPECIES[c.s].eggIndex), 'ranch');
      send(s, { t: 'ranchHatched', c }); done(s, false);
    },
    /* give a critter a farm job, or take it off. m = { u, job: 'field' | 'coop' | 'stand' | null } */
    ranchAssign(s, m) {
      if (!isOpen()) return err(s, CLOSED); const p = s.p, r = p.ranch; settleNow(p);
      const c = critOf(p, m && m.u); if (!c) return err(s, 'That critter is not yours.');
      if (m.job === null) { c.job = null; delete r.farm.wacc[c.u]; return done(s, false); }
      if (typeof m.job !== 'string' || !Object.prototype.hasOwnProperty.call(F.JOBS, m.job)) return err(s, 'Pick a job.');
      if (!c.job && r.crits.filter((x) => x.job).length >= R.workerCap(r)) return err(s, `📋 Only ${R.workerCap(r)} critters can work at once. Buy Work Permits (Upgrades) or take one off.`);
      c.job = { farm: m.job }; done(s, false);
    },
    /* the client tells the server when you walk into / out of the farm. Leaving with a load puts you at your plot:
       the haul to the Capital starts from home. */
    ranchEnter(s) { if (s.inMine || s.inBsm) return; s.inRanch = true; goHome(s); settleNow(s.p); },   /* the farm is on your land: your body in the world waits at your plot (so a haul always starts from home) */
    ranchLeave(s) { if (!s.inRanch) return; s.inRanch = false; if (F.countOf(farmOf(s).cargo) > 0) { goHome(s); toast(s, '🚚 Loaded up! Haul your cargo to the 🎪 Capital market to sell it (no fast travel with a load).', 'good'); } },
    /* plant / water / harvest a plot, collect a coop. m = { i, crop } */
    farmPlant(s, m) { if (here(s)) return err(s, here(s)); const p = s.p; settleNow(p); const fm = p.ranch.farm; if (!intIn(m && m.i, fm.plots.length)) return err(s, 'Pick a plot.');
      const o = F.plant(fm, m.i, typeof m.crop === 'string' ? m.crop : '', p.ranch, Date.now()); if (typeof o === 'string') return err(s, o); bump(p, 'farmPlant'); farmDone(s, null, 'place'); },
    farmWater(s, m) { if (here(s)) return err(s, here(s)); const p = s.p; settleNow(p); const fm = p.ranch.farm; if (!intIn(m && m.i, fm.plots.length)) return err(s, 'Pick a plot.');
      const o = F.water(fm, m.i, p.ranch, Date.now()); if (typeof o === 'string') return err(s, o); farmDone(s, null, 'drop'); },
    farmHarvest(s, m) { if (here(s)) return err(s, here(s)); const p = s.p; settleNow(p); const fm = p.ranch.farm; if (!intIn(m && m.i, fm.plots.length)) return err(s, 'Pick a plot.');
      const o = F.harvest(fm, m.i, p.ranch, Date.now()); if (typeof o === 'string') return err(s, o); bump(p, 'farmHarvest', o.n); farmDone(s, o, 'cash'); },
    farmCollect(s, m) { if (here(s)) return err(s, here(s)); const p = s.p; settleNow(p); const fm = p.ranch.farm; if (!intIn(m && m.i, fm.slots.length)) return err(s, 'Pick a coop.');
      const o = F.collect(fm, m.i, Date.now()); if (typeof o === 'string') return err(s, o); farmDone(s, o, 'cash'); },
    /* buy: m = { what: 'plot' | 'slot' | 'barn' | 'veh', id } and animals: m = { what: 'animal', i, id } */
    farmBuy(s, m) {
      const p = s.p, r = p.ranch, fm = r.farm; settleNow(p); const what = m && m.what, pay = (c, label) => { if ((r.treats || 0) < c) { err(s, `${label} costs 🪙 ${G.fmt(c)} Farm Coins.`); return false; } r.treats -= c; return true; };
      if (what === 'plot') { if (fm.plots.length >= F.PLOTS_MAX) return err(s, 'All plots bought.'); if (!pay(F.plotCost(fm.plots.length), 'A new plot')) return; fm.plots.push({ c: null, p: 0, w: false, at: 0 }); }
      else if (what === 'slot') { if (fm.slots.length >= F.SLOTS_MAX) return err(s, 'All coop slots bought.'); if (!pay(F.slotCost(fm.slots.length), 'A new coop')) return; fm.slots.push({ a: null, n: 0, at: 0 }); }
      else if (what === 'barn') { if (fm.barn >= F.BARN_MAX) return err(s, 'Your barn is as big as it gets.'); if (!pay(F.barnCost(fm.barn), 'A bigger barn')) return; fm.barn++; }
      else if (what === 'veh') { const k = m.id; if (!Number.isInteger(k) || k <= fm.veh || k >= F.VEHICLES.length) return err(s, 'Pick a better vehicle.'); const V = F.VEHICLES[k];
        if (fm.lv < V.lv) return err(s, `${V.icon} ${V.name} unlocks at farm level ${V.lv}.`); if (!pay(V.cost, `${V.icon} ${V.name}`)) return; fm.veh = k; toast(s, `${V.icon} ${V.name}! Carries ${V.cap}, ${V.speed}× speed while hauling.`, 'good'); }
      else if (what === 'animal') { if (!intIn(m.i, fm.slots.length)) return err(s, 'Pick a coop.'); const A = F.animalById(m.id); if (!A) return err(s, 'Pick an animal.');
        const S0 = fm.slots[m.i]; if (S0.a) return err(s, 'That coop already has animals.'); if (fm.lv < A.lv) return err(s, `${A.icon} ${A.name} unlock at farm level ${A.lv}.`);
        if (!pay(A.cost, `${A.icon} ${A.name}`)) return; S0.a = A.id; S0.n = 0; S0.at = Date.now(); }
      else return err(s, 'Buy what?');
      sfxTo(s, 'upgrade'); done(s, false);
    },
    /* the seed field hands replant */
    farmAuto(s, m) { const C = F.cropById(m && m.crop); if (!C) return err(s, 'Pick a seed.'); const fm = farmOf(s); if (fm.lv < C.lv) return err(s, `Unlocks at farm level ${C.lv}.`); fm.auto = C.id; done(s, false); },
    /* sell at your roadside stand (half price). m = { good } or {} for everything */
    farmStand(s, m) { if (here(s)) return err(s, here(s)); const p = s.p; settleNow(p); const only = m && typeof m.good === 'string' && F.GOODS[m.good] ? m.good : null;
      const c = F.sellStand(p.ranch.farm, p.ranch, Infinity, only); if (!(c > 0)) return err(s, 'Nothing in the barn to sell.'); toast(s, `🏪 Sold at your stand for 🪙 ${G.fmt(c)}`, 'good'); bump(p, 'farmCoins', c); sfxTo(s, 'cash'); done(s, false); },
    /* load the barn into your vehicle (at the farm) or unload it back. m = { back: true } to unload */
    farmLoad(s, m) {
      if (here(s)) return err(s, here(s)); const p = s.p; settleNow(p); const fm = p.ranch.farm, V = F.vehicleOf(fm);
      if (m && m.back) { const room = F.barnCap(fm) - F.countOf(fm.store); let moved = 0; for (const id of Object.keys(fm.cargo)) { const n = Math.min(fm.cargo[id], room - moved); if (n > 0) { F.addTo(fm.cargo, id, -n); F.addTo(fm.store, id, n); moved += n; } } if (!moved) return err(s, 'Nothing to unload (or the barn is full).'); return done(s, false); }
      let room = V.cap - F.countOf(fm.cargo), moved = 0; if (room <= 0) return err(s, `${V.icon} Your ${V.name} is full (${V.cap}).`);
      for (const id of F.GOOD_IDS.slice().sort((a, b) => F.GOODS[b].price - F.GOODS[a].price)) { const n = Math.min(fm.store[id] || 0, room); if (n > 0) { F.addTo(fm.store, id, -n); F.addTo(fm.cargo, id, n); room -= n; moved += n; } if (room <= 0) break; }
      if (!moved) return err(s, 'Your barn is empty.'); toast(s, `${V.icon} Loaded ${moved} goods. Leave the farm and haul them to the 🎪 Capital market.`, 'good'); sfxTo(s, 'place'); done(s, false);
    },
    /* sell your cargo at the Capital market: you have to be standing there */
    farmSellTown(s) {
      const p = s.p, fm = p.ranch.farm; if (s.inRanch || s.inMine || s.f) return err(s, 'Haul it to the 🎪 Capital market first.');
      const M = G.hubSites(0, 0).market; if (Math.hypot(s.x - M.x, s.y - M.y) > 9) return err(s, '🎪 Sell at the Farmers Market stalls in the Capital.');
      if (!F.countOf(fm.cargo)) return err(s, 'You have no cargo. Load your vehicle at the farm.');
      const o = F.sellTown(fm, p.ranch, world.farmMkt); bump(p, 'farmCoins', o.coins);
      toast(s, `🎪 Sold ${o.n} goods at the Capital market for 🪙 ${G.fmt(o.coins)}!`, 'good'); sfxTo(s, 'achievement');
      if (o.coins >= 2000 && sysChat) { const top = o.lines.sort((a, b) => b[2] - a[2])[0]; sysChat(`🚚 ${p.name} hauled ${o.n} goods to the Capital market (mostly ${F.GOODS[top[0]].icon} ${F.GOODS[top[0]].name}) for 🪙 ${G.fmt(o.coins)}`); }
      done(s, false);
    },
    /* 💠 the mine exchange: Shards -> Farm Coins. m = { n } */
    farmTrade(s, m) {
      const p = s.p, n = m && m.n; if (!Number.isInteger(n) || n < 1) return err(s, 'How many Shards?'); if ((p.mine.shards || 0) < n) return err(s, 'Not enough 💠 Shards.');
      const coins = Math.floor(n * F.tradeRate(p.mine.rank)); if (coins < 1) return err(s, 'Trade more Shards.'); settleNow(p);
      p.mine.shards -= n; p.ranch.treats = (p.ranch.treats || 0) + coins; toast(s, `💠 → 🪙 ${G.fmt(coins)} Farm Coins`, 'good'); sfxTo(s, 'cash'); done(s, false);
    },
    /* merge 3 of the same species + stars into one with +1 star. m = { u } */
    ranchMerge(s, m) {
      if (!isOpen()) return err(s, CLOSED); const p = s.p, r = p.ranch; settleNow(p);
      const g = R.mergeGroup(r, m && m.u); if (!g) return err(s, `Merging needs ${R.MERGE_N} of the same critter with the same stars, resting and unlocked.`);
      const [k, ...rest] = g; k.star = (k.star || 1) + 1; k.lv = Math.max(...g.map((x) => x.lv || 1)); k.xp = 0;
      r.crits = r.crits.filter((x) => !rest.includes(x)); r.idx[R.idxKey(k)] = 1; bump(p, 'ranchMerge');
      toast(s, `⭐ ${R.SPECIES[k.s].name} is now ${'★'.repeat(k.star)}!`, 'good'); sfxTo(s, 'upgrade'); done(s, false);
    },
    /* feed Treats to a critter for XP. m = { u, n } */
    ranchFeed(s, m) {
      if (!isOpen()) return err(s, CLOSED); const p = s.p, r = p.ranch; settleNow(p);
      const c = critOf(p, m && m.u); if (!c) return err(s, 'That critter is not yours.');
      const n = m.n; if (!Number.isInteger(n) || n < 1 || n > r.treats) return err(s, 'Not enough Treats.');
      if ((c.lv || 1) >= R.maxLevel(c.star)) return err(s, `Max level for ${c.star || 1}★. Merge to raise the cap.`);
      r.treats -= n; const up = R.addXp(c, n * R.FEED_XP); if (up) sfxTo(s, 'upgrade'); done(s, false);
    },
    /* buy a ranch upgrade. m = { id: 'pen' | 'permits' | 'forage' | 'incubator' } */
    ranchUp(s, m) {
      if (!isOpen()) return err(s, CLOSED); const p = s.p, r = p.ranch; settleNow(p);
      const id = m && m.id; if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(R.UPGRADES, id)) return err(s, 'Unknown upgrade.');
      const U = R.UPGRADES[id], lv = R.upLv(r, id); if (lv >= U.max) return err(s, 'Maxed out.');
      const cost = R.upCost(id, lv); if (r.treats < cost) return err(s, `${U.name} costs 🍖 ${G.fmt(cost)} Treats.`);
      r.treats -= cost; r.up[id] = lv + 1; sfxTo(s, 'upgrade'); done(s, id === 'permits');
    },
    /* lock / unlock (m = { u }) and release a critter for Treats (m = { u }) */
    ranchLock(s, m) { if (!isOpen()) return err(s, CLOSED); settleNow(s.p); const c = critOf(s.p, m && m.u); if (!c) return err(s, 'That critter is not yours.'); c.lk = !c.lk; done(s, false); },
    ranchRelease(s, m) {
      if (!isOpen()) return err(s, CLOSED); const p = s.p, r = p.ranch; settleNow(p);
      const c = critOf(p, m && m.u); if (!c) return err(s, 'That critter is not yours.');
      if (c.lk) return err(s, '🔒 Unlock it first.'); if (c.job) return err(s, 'Take it off its job first.');
      const back = R.EGGS[R.SPECIES[c.s].eggIndex].cost * 0.25; r.crits = r.crits.filter((x) => x !== c); r.treats += back;
      toast(s, `👋 ${R.SPECIES[c.s].name} went back to the wild (+🍖 ${G.fmt(back)})`); done(s, false);
    },
  };
  // test-only cheat (scripts/test-ranch-server.js starts the server with RANCH_TEST=1): set treats / critters directly
  if (process.env.RANCH_TEST === '1') handlers.ranchDev = (s, m) => {
    const r = s.p.ranch; if (typeof m.treats === 'number') r.treats = m.treats;
    if (Array.isArray(m.crits)) { r.crits = m.crits.map((c) => ({ u: r.nu++, s: c.s, star: c.star || 1, lv: c.lv || 1, xp: 0, tr: c.tr || 'none', sh: false, job: null, lk: false })); }
    if (typeof m.free === 'number') r.free = m.free;
    if (m.farm && typeof m.farm === 'object') { const fm = r.farm; for (const k of ['lv', 'veh', 'barn']) if (Number.isInteger(m.farm[k])) fm[k] = m.farm[k];
      if (Number.isInteger(m.farm.plots)) while (fm.plots.length < Math.min(F.PLOTS_MAX, m.farm.plots)) fm.plots.push({ c: null, p: 0, w: false, at: 0 });
      if (Number.isInteger(m.farm.slots)) while (fm.slots.length < Math.min(F.SLOTS_MAX, m.farm.slots)) fm.slots.push({ a: null, n: 0, at: 0 });
      if (m.farm.store && typeof m.farm.store === 'object') for (const [id, n] of Object.entries(m.farm.store)) if (F.GOODS[id] && Number.isInteger(n)) fm.store[id] = n;
      if (m.farm.ripe) for (const P of fm.plots) if (P.c) { P.p = 1; P.at = Date.now(); } }
    if (m.tpMarket && ctx.tp) { const M = G.hubSites(0, 0).market; ctx.tp(s, M.x + 1, M.y + 1); }
    done(s, true);
  };

  return { F, crewOf, R, isOpen, ensure, settleNow, refreshMastery, critOf, workerOn, lineBoost, tick, handlers, CLOSED, done };
};
