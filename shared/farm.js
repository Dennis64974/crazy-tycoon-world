// 🌾 THE FARM (the Ranch rebuilt as a farm, user 2026-11-14). Rules shared by the server (ranch-server.js) and the client.
// Node: const F = require('./shared/farm.js').  Browser: loaded by index.html as a plain script -> global FARM.
//
// The loops:
//   micro: plant seeds in plots, water them, harvest; animals in coops make goods you collect. Everything goes into the barn.
//          Sell from the barn at your roadside stand (quick, half price) or load your vehicle and HAUL it to the Capital
//          market (full price, shared server-wide demand). You can't fast travel with a load: distance is the bottleneck.
//   meso:  crops and coops run on timers; meanwhile mine (Shards trade for Farm Coins at the Market tab).
//   macro: Farm Coins buy plots, coop slots, animals, a bigger barn, vehicles (more cargo, faster hauling) and critters
//          (hatched from eggs) that work the farm for you: field hands plant/water/harvest, coop hands collect, stand hands sell.
// Farm Coins are the ranch's own money (stored in ranch.treats, the old Treats balance carried over).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FARM = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // ---------------- crops ----------------
  // grow: seconds when watered (unwatered crops grow at half speed) · seed: coins · yield: goods per harvest · lv: farm level
  const CROPS = [
    { id: 'wheat',      name: 'Wheat',        icon: '🌾', grow: 30,   seed: 1,    yield: 3, lv: 1,  xp: 2,   color: '#facc15' },
    { id: 'carrot',     name: 'Carrots',      icon: '🥕', grow: 60,   seed: 5,    yield: 3, lv: 2,  xp: 4,   color: '#fb923c' },
    { id: 'tomato',     name: 'Tomatoes',     icon: '🍅', grow: 120,  seed: 20,   yield: 4, lv: 4,  xp: 8,   color: '#ef4444' },
    { id: 'corn',       name: 'Corn',         icon: '🌽', grow: 240,  seed: 60,   yield: 5, lv: 7,  xp: 15,  color: '#fde047' },
    { id: 'pumpkin',    name: 'Pumpkins',     icon: '🎃', grow: 480,  seed: 250,  yield: 3, lv: 11, xp: 30,  color: '#f97316' },
    { id: 'strawberry', name: 'Strawberries', icon: '🍓', grow: 900,  seed: 800,  yield: 8, lv: 16, xp: 55,  color: '#e11d48' },
    { id: 'melon',      name: 'Golden Melons', icon: '🍈', grow: 1800, seed: 4000, yield: 4, lv: 22, xp: 120, color: '#eab308' },
  ];
  // ---------------- animals ----------------
  // cost: coins per animal · every: seconds per good · cap: goods a coop holds before it stops
  const ANIMALS = [
    { id: 'chicken', name: 'Chickens', icon: '🐔', good: 'egg',       cost: 60,     every: 40,  cap: 8, lv: 1,  xp: 2,  color: '#f8fafc' },
    { id: 'duck',    name: 'Ducks',    icon: '🦆', good: 'duck_egg',  cost: 600,    every: 60,  cap: 8, lv: 5,  xp: 5,  color: '#fde68a' },
    { id: 'goat',    name: 'Goats',    icon: '🐐', good: 'goat_milk', cost: 5000,   every: 90,  cap: 6, lv: 9,  xp: 12, color: '#cbd5e1' },
    { id: 'cow',     name: 'Cows',     icon: '🐄', good: 'milk',      cost: 30000,  every: 120, cap: 6, lv: 14, xp: 25, color: '#f1f5f9' },
    { id: 'sheep',   name: 'Sheep',    icon: '🐑', good: 'wool',      cost: 150000, every: 180, cap: 5, lv: 20, xp: 50, color: '#e5e7eb' },
  ];
  // ---------------- goods (what you sell): base price in Farm Coins at the Capital market ----------------
  const GOODS = {
    wheat: { name: 'Wheat', icon: '🌾', price: 2 },        carrot: { name: 'Carrots', icon: '🥕', price: 6 },
    tomato: { name: 'Tomatoes', icon: '🍅', price: 15 },   corn: { name: 'Corn', icon: '🌽', price: 40 },
    pumpkin: { name: 'Pumpkins', icon: '🎃', price: 220 }, strawberry: { name: 'Strawberries', icon: '🍓', price: 260 },
    melon: { name: 'Golden Melons', icon: '🍈', price: 2600 },
    egg: { name: 'Eggs', icon: '🥚', price: 3 },           duck_egg: { name: 'Duck Eggs', icon: '🪺', price: 10 },
    goat_milk: { name: 'Goat Milk', icon: '🥛', price: 45 }, milk: { name: 'Milk', icon: '🍼', price: 150 },
    wool: { name: 'Wool', icon: '🧶', price: 600 },
  };
  const GOOD_IDS = Object.keys(GOODS);
  const STAND_MULT = 0.5;   // the roadside stand pays half the town price (and ignores demand)
  // ---------------- vehicles: carry capacity and world speed (x walking) while hauling ----------------
  const VEHICLES = [
    { id: 'hands',  name: 'Your arms',   icon: '🤲', cap: 10,   speed: 1,   cost: 0,      lv: 1 },
    { id: 'barrow', name: 'Wheelbarrow', icon: '🛒', cap: 25,   speed: 1.05, cost: 120,   lv: 1 },
    { id: 'cart',   name: 'Hand Cart',   icon: '🛺', cap: 60,   speed: 1.2, cost: 1500,   lv: 3 },
    { id: 'quad',   name: 'Farm Quad',   icon: '🏍️', cap: 150,  speed: 1.7, cost: 12000,  lv: 6 },
    { id: 'truck',  name: 'Farm Truck',  icon: '🛻', cap: 400,  speed: 2.3, cost: 90000,  lv: 10 },
    { id: 'rig',    name: 'Tractor Rig', icon: '🚜', cap: 1200, speed: 2.1, cost: 700000, lv: 15 },
  ];
  // ---------------- buying space ----------------
  const PLOTS0 = 4, PLOTS_MAX = 30, SLOTS0 = 2, SLOTS_MAX = 12, BARN_MAX = 20;
  const plotCost = (n) => Math.round(30 * Math.pow(1.55, n - PLOTS0));    // the (n+1)th plot when you own n
  const slotCost = (n) => Math.round(100 * Math.pow(2.4, n - SLOTS0));    // the (n+1)th coop slot
  const barnCost = (l) => Math.round(50 * Math.pow(1.9, l));
  const barnCap = (farm) => 30 + 25 * ((farm && farm.barn) || 0);
  const vehicleOf = (farm) => VEHICLES[Math.max(0, Math.min(VEHICLES.length - 1, (farm && farm.veh) || 0))];
  // ---------------- farm level ----------------
  const xpForLevel = (lv) => Math.round(40 * Math.pow(lv, 1.6));
  function addXp(farm, xp) { farm.xp = (farm.xp || 0) + xp; let n = 0; while (farm.xp >= xpForLevel(farm.lv)) { farm.xp -= xpForLevel(farm.lv); farm.lv++; n++; } return n; }
  const cropById = (id) => CROPS.find((c) => c.id === id) || null;
  const animalById = (id) => ANIMALS.find((a) => a.id === id) || null;

  const newFarm = () => ({ v: 1, lv: 1, xp: 0, plots: Array.from({ length: PLOTS0 }, () => ({ c: null, p: 0, w: false, at: 0 })), slots: Array.from({ length: SLOTS0 }, () => ({ a: null, n: 0, at: 0 })),
    barn: 0, veh: 0, store: {}, cargo: {}, auto: 'wheat', earned: 0, hauled: 0, last: 0, wacc: {} });

  // ---------------- timers (pure: the client uses them to draw growth) ----------------
  const fertMult = (ranch) => 1 + 0.08 * ((ranch && ranch.up && ranch.up.forage) || 0);   // 🌱 Fertiliser upgrade (the old Forage slot)
  const growSecs = (plot, ranch) => { const c = cropById(plot.c); return c ? (c.grow * (plot.w ? 1 : 2)) / fertMult(ranch) : Infinity; };
  const progressAt = (plot, now, ranch) => (!plot.c ? 0 : Math.min(1, (plot.p || 0) + Math.max(0, now - (plot.at || now)) / 1000 / growSecs(plot, ranch)));
  function freshen(plot, now, ranch) { if (plot.c) { plot.p = progressAt(plot, now, ranch); plot.at = now; } }   // fold elapsed growth into p
  const coopCount = (slot, now) => { const A = animalById(slot.a); if (!A) return 0; return Math.min(A.cap, (slot.n || 0) + Math.floor(Math.max(0, now - (slot.at || now)) / 1000 / A.every)); };
  function coopSettle(slot, now) {
    const A = animalById(slot.a); if (!A) return; const made = Math.floor(Math.max(0, now - (slot.at || now)) / 1000 / A.every);
    slot.n = Math.min(A.cap, (slot.n || 0) + made); slot.at = slot.n >= A.cap ? now : (slot.at || now) + made * A.every * 1000;
  }
  const countOf = (bag) => Object.values(bag || {}).reduce((a, n) => a + n, 0);
  const addTo = (bag, id, n) => { bag[id] = (bag[id] || 0) + n; if (bag[id] <= 0) delete bag[id]; };

  // ---------------- one action each (the server calls these for players AND for critter workers) ----------------
  // they return a string error or an object with what happened
  function plant(farm, i, cropId, ranch, now) {
    const P = farm.plots[i], C = cropById(cropId); if (!P || !C) return 'Pick a plot and a seed.';
    if (P.c) return 'Something is already growing there.'; if (farm.lv < C.lv) return `${C.icon} ${C.name} unlock at farm level ${C.lv}.`;
    if ((ranch.treats || 0) < C.seed) return `${C.icon} seeds cost 🪙 ${C.seed}.`;
    ranch.treats -= C.seed; P.c = C.id; P.p = 0; P.w = false; P.at = now; return { planted: C.id };
  }
  function water(farm, i, ranch, now) {
    const P = farm.plots[i]; if (!P || !P.c) return 'Nothing to water there.'; if (P.w) return 'Already watered.';
    if (progressAt(P, now, ranch) >= 1) return 'Ready to harvest!'; freshen(P, now, ranch); P.w = true; return { watered: true };
  }
  function harvest(farm, i, ranch, now, bonus = 0) {
    const P = farm.plots[i]; if (!P || !P.c) return 'Nothing growing there.'; if (progressAt(P, now, ranch) < 1) return 'Not ripe yet.';
    const C = cropById(P.c), n = C.yield + bonus; if (countOf(farm.store) + n > barnCap(farm)) return '🏚️ Your barn is full. Sell or load some goods.';
    addTo(farm.store, C.id, n); P.c = null; P.p = 0; P.w = false; P.at = now; const lv = addXp(farm, C.xp); return { got: C.id, n, lv };
  }
  function collect(farm, i, now) {
    const S = farm.slots[i]; if (!S || !S.a) return 'No animals there.'; coopSettle(S, now); const A = animalById(S.a);
    const room = barnCap(farm) - countOf(farm.store), n = Math.min(S.n, room); if (S.n <= 0) return 'Nothing to collect yet.'; if (n <= 0) return '🏚️ Your barn is full. Sell or load some goods.';
    addTo(farm.store, A.good, n); if (S.n >= A.cap) S.at = now; S.n -= n; const lv = addXp(farm, A.xp * n * 0.5); return { got: A.good, n, lv };
  }
  // sell from the barn at the stand: up to `max` goods (all kinds, best first, unless `only`). Returns coins.
  function sellStand(farm, ranch, max = Infinity, only = null) {
    let coins = 0, left = max;
    for (const id of GOOD_IDS.slice().sort((a, b) => GOODS[b].price - GOODS[a].price)) {
      if (only && id !== only) continue; const n = Math.min(farm.store[id] || 0, left); if (n <= 0) continue;
      addTo(farm.store, id, -n); left -= n; coins += n * GOODS[id].price * STAND_MULT; if (left <= 0) break;
    }
    ranch.treats = (ranch.treats || 0) + coins; farm.earned = (farm.earned || 0) + coins; return coins;
  }

  // ---------------- critter workers (automation) ----------------
  // actions per minute for a critter of `power` (shared/ranch.js R.power): a common Meadow critter does 4/min
  const apm = (power, trait) => 4 * Math.sqrt(Math.max(1, power) / 5) * (trait === 'speedy' ? 1.5 : 1);
  const JOBS = { field: { name: 'Field hand', icon: '🌾', desc: 'harvests ripe crops, replants your chosen seed, waters' },
    coop: { name: 'Coop hand', icon: '🐔', desc: 'collects eggs, milk and wool into the barn' },
    stand: { name: 'Stand hand', icon: '🏪', desc: 'sells barn goods at your roadside stand (half price)' } };
  function workerAction(job, farm, ranch, now, lucky) {
    if (job === 'field') {
      let best = -1; for (let i = 0; i < farm.plots.length; i++) if (farm.plots[i].c && progressAt(farm.plots[i], now, ranch) >= 1) { best = i; break; }
      if (best >= 0) { const r = harvest(farm, best, ranch, now, lucky && Math.random() < 0.25 ? 1 : 0); return typeof r !== 'string'; }
      for (let i = 0; i < farm.plots.length; i++) if (!farm.plots[i].c) { const C = cropById(farm.auto) || CROPS[0]; return typeof plant(farm, i, C.id, ranch, now) !== 'string'; }
      for (let i = 0; i < farm.plots.length; i++) if (farm.plots[i].c && !farm.plots[i].w) return typeof water(farm, i, ranch, now) !== 'string';
      return false;
    }
    if (job === 'coop') {
      let best = -1, bn = 0; for (let i = 0; i < farm.slots.length; i++) { const n = coopCount(farm.slots[i], now); if (n > bn) { bn = n; best = i; } }
      return best >= 0 && typeof collect(farm, best, now) !== 'string';
    }
    if (job === 'stand') return sellStand(farm, ranch, 5) > 0;
    return false;
  }
  // bring the farm up to `now`: run every working critter's actions in 10-second steps (up to 6 hours away).
  // crew = [{ u, job, apm, lucky }]. Returns { actions, coins } for the toast on login.
  const MAX_AWAY = 6 * 3600;
  function settle(farm, ranch, crew, now) {
    const out = { actions: 0, coins: 0 }; if (!farm.last) { farm.last = now; return out; }
    const secs = Math.min(MAX_AWAY, Math.max(0, (now - farm.last) / 1000)); farm.last = now; if (secs <= 0 || !crew.length) return out;
    const c0 = ranch.treats || 0, STEP = 10, steps = Math.ceil(secs / STEP); farm.wacc ??= {};
    for (let k = 0; k < steps; k++) {
      const t = now - (steps - 1 - k) * STEP * 1000, dt = Math.min(STEP, secs - k * STEP);
      for (const w of crew) {
        let a = (farm.wacc[w.u] || 0) + (w.apm * dt) / 60;
        while (a >= 1) { a -= 1; if (workerAction(w.job, farm, ranch, t, w.lucky)) out.actions++; else { a = 0; break; } }
        farm.wacc[w.u] = a;
      }
    }
    out.coins = (ranch.treats || 0) - c0; return out;
  }

  // ---------------- the Capital market: demand per good, shared by the whole server ----------------
  // every unit sold lowers that good's price a little (down to x0.4); prices drift back up to x1.0 (and on to x1.3 for goods
  // nobody has sold for a while), so the server's farmers spread out over different crops.
  const DEMAND_MIN = 0.4, DEMAND_MAX = 1.3, DEMAND_HIT = 0.0012, DEMAND_BACK = 0.03;   // per unit / per minute
  const demandOf = (mkt, id) => (mkt && mkt[id] !== undefined ? mkt[id] : 1);
  function sellTown(farm, ranch, mkt) {
    let coins = 0, n = 0; const lines = [];
    for (const id of Object.keys(farm.cargo)) {
      const k = farm.cargo[id]; if (!(k > 0) || !GOODS[id]) continue; let got = 0;
      for (let j = 0; j < k; j++) { const d = demandOf(mkt, id); got += GOODS[id].price * d; mkt[id] = Math.max(DEMAND_MIN, d - DEMAND_HIT); }
      coins += got; n += k; lines.push([id, k, got]); delete farm.cargo[id];
    }
    ranch.treats = (ranch.treats || 0) + coins; farm.earned = (farm.earned || 0) + coins; farm.hauled = (farm.hauled || 0) + n;
    if (n) addXp(farm, Math.round(n * 0.5));
    return { coins, n, lines };
  }
  function demandTick(mkt, mins) { for (const id of GOOD_IDS) { const d = demandOf(mkt, id); mkt[id] = d < 1 ? Math.min(1, d + DEMAND_BACK * mins) : Math.min(DEMAND_MAX, d + DEMAND_BACK * 0.15 * mins); } }

  // ---------------- 💠 the mine exchange: Shards -> Farm Coins ----------------
  const tradeRate = (mineRank) => 0.2 * (1 + 0.15 * (mineRank || 0));

  return { CROPS, ANIMALS, GOODS, GOOD_IDS, VEHICLES, STAND_MULT, PLOTS0, PLOTS_MAX, SLOTS0, SLOTS_MAX, BARN_MAX, plotCost, slotCost, barnCost, barnCap, vehicleOf,
    xpForLevel, addXp, cropById, animalById, newFarm, fertMult, growSecs, progressAt, freshen, coopCount, coopSettle, countOf, addTo,
    plant, water, harvest, collect, sellStand, apm, JOBS, workerAction, settle, MAX_AWAY, DEMAND_MIN, DEMAND_MAX, demandOf, sellTown, demandTick, tradeRate };
});
