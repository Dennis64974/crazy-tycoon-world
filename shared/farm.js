// 🌾 THE FARM (the Ranch rebuilt as a farm, user 2026-11-14). Rules shared by the server (ranch-server.js) and the client.
// Node: const F = require('./shared/farm.js').  Browser: loaded by index.html as a plain script -> global FARM.
//
// Farm 2.0 (user 2026-11-14: "get rid of critters, lean into spatial friction, dual-channel cash flow, eras"):
//   micro: seeds cost coins up front (a capital sink), plant / water / harvest, coops fill by themselves. Everything goes into
//          the barn. Two ways to cash out: the 🏪 roadside stand right at the farm (eggs and cheap produce only, 60%: petty
//          cash, zero travel) or load a vehicle and HAUL it to the 🎪 Capital market (everything, full price x server-wide
//          demand). No fast travel with a load, so you batch: fewer, bigger trips.
//   meso:  crops and coops run on real-time timers; mine meanwhile (no seed money needed; Shards trade for Farm Coins).
//   macro: three eras. 1 Manual Farmer (one plot per click, on foot) -> 2 Mechanized Hauler (🚜 field equipment sweeps
//          many plots per click, trucks carry hundreds) -> 3 Automated Tycoon (👷 hired farmhands plant / collect / sell and
//          🚛 drivers truck the barn to town while you are away). Balance how fast workers fill the barn vs how fast trucks empty it.
// Farm Coins are the farm's own money (stored in ranch.treats for old saves).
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
    wheat: { name: 'Wheat', icon: '🌾', price: 2, stand: true }, carrot: { name: 'Carrots', icon: '🥕', price: 6, stand: true },
    tomato: { name: 'Tomatoes', icon: '🍅', price: 15 },   corn: { name: 'Corn', icon: '🌽', price: 40 },
    pumpkin: { name: 'Pumpkins', icon: '🎃', price: 220 }, strawberry: { name: 'Strawberries', icon: '🍓', price: 260 },
    melon: { name: 'Golden Melons', icon: '🍈', price: 2600 },
    egg: { name: 'Eggs', icon: '🥚', price: 3, stand: true }, duck_egg: { name: 'Duck Eggs', icon: '🪺', price: 10, stand: true },
    goat_milk: { name: 'Goat Milk', icon: '🥛', price: 45 }, milk: { name: 'Milk', icon: '🍼', price: 150 },
    wool: { name: 'Wool', icon: '🧶', price: 600 },
  };
  const GOOD_IDS = Object.keys(GOODS);
  const STAND_MULT = 0.6;   // the roadside stand pays 60% of the town price (no demand), and only buys STAND_GOODS
  const STAND_GOODS = GOOD_IDS.filter((id) => GOODS[id].stand);   /* eggs + cheap produce: bulk and high-tier goods must go to town */
  // ---------------- vehicles: carry capacity and world speed (x walking) while hauling ----------------
  const VEHICLES = [
    { id: 'hands',  name: 'Your arms',   icon: '🤲', cap: 10,   speed: 1,   cost: 0,      lv: 1 },
    { id: 'barrow', name: 'Wheelbarrow', icon: '🛒', cap: 25,   speed: 1.05, cost: 120,   lv: 1 },
    { id: 'cart',   name: 'Hand Cart',   icon: '🛺', cap: 60,   speed: 1.2, cost: 1500,   lv: 3 },
    { id: 'quad',   name: 'Farm Quad',   icon: '🏍️', cap: 150,  speed: 1.7, cost: 12000,  lv: 6 },
    { id: 'truck',  name: 'Farm Truck',  icon: '🛻', cap: 400,  speed: 2.3, cost: 90000,  lv: 10 },
    { id: 'rig',    name: 'Semi Truck',  icon: '🚛', cap: 1200, speed: 2.1, cost: 700000, lv: 15 },   /* id kept for saves (was the Tractor Rig) */
  ];
  // ---------------- 🚜 field equipment: how many plots ONE click plants / waters / harvests (a sweep across the field) ----------------
  const TOOLS = [
    { id: 'hands',   name: 'Bare hands',         icon: '✋', n: 1,  cost: 0,       lv: 1 },
    { id: 'hoe',     name: 'Hoe & Watering Can', icon: '🪣', n: 2,  cost: 150,     lv: 2 },
    { id: 'seeder',  name: 'Push Seeder',        icon: '🌱', n: 4,  cost: 2500,    lv: 4 },
    { id: 'tractor', name: 'Small Tractor',      icon: '🚜', n: 8,  cost: 25000,   lv: 7 },
    { id: 'combine', name: 'Combine Harvester',  icon: '🌾', n: 16, cost: 250000,  lv: 12 },
    { id: 'mega',    name: 'Mega Tractor',       icon: '🏗️', n: 30, cost: 2500000, lv: 18 },
  ];
  const toolOf = (farm) => TOOLS[Math.max(0, Math.min(TOOLS.length - 1, (farm && farm.tool) || 0))];
  const ROW = 6;   /* plots per field row (the client lays them out 6 wide) */
  // the plots one click sweeps over: the clicked one first, then along its row, then the nearest rows
  function sweepOf(farm, i, n) {
    const L = farm.plots.length, r0 = Math.floor(i / ROW), c0 = i % ROW, idx = [];
    for (let j = 0; j < L; j++) idx.push(j);
    idx.sort((a, b) => (Math.abs(Math.floor(a / ROW) - r0) * 10 + Math.abs((a % ROW) - c0)) - (Math.abs(Math.floor(b / ROW) - r0) * 10 + Math.abs((b % ROW) - c0)));
    return idx.slice(0, Math.max(1, n));
  }
  // ---------------- 👷 hired farmhands (Farm Coins) ----------------
  const HIRE_LV = 6;                                                     // Era 3 opens at farm level 6
  const hireCost = (n) => Math.round(800 * Math.pow(2.6, n));            // the (n+1)th hand
  const TRAIN_MAX = 10, trainCost = (lv) => Math.round(400 * Math.pow(2.3, lv));
  const handApm = (h) => 4 * (1 + 0.35 * (((h && h.lv) || 1) - 1));     // jobs a minute
  const handCap = (ranch) => 2 + 2 * ((ranch && ranch.up && ranch.up.permits) || 0);   /* 🛏️ Bunkhouse upgrade (the old Work Permits slot) */
  const HAND_NAMES = ['Abe', 'Bea', 'Cal', 'Dot', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jo', 'Kit', 'Lou', 'Mae', 'Ned', 'Opal', 'Pip', 'Ray', 'Sue', 'Ted', 'Val', 'Wes', 'Zoe'];
  // 🚛 drivers: each trip takes up to your vehicle's load of TOWN goods from the barn and sells it at the Capital
  // (live demand) minus a 15% wage. A trip takes DRIVE_SECS / vehicle speed. Needs a real vehicle (a Hand Cart or better).
  const DRIVE_SECS = 150, DRIVER_CUT = 0.15, DRIVER_VEH = 2;
  const tripSecs = (farm) => DRIVE_SECS / vehicleOf(farm).speed;
  // ---------------- 🧭 eras ----------------
  function eraOf(farm) { const hands = ((farm && farm.hands) || []).length; if (hands > 0) return 3; if (((farm && farm.tool) || 0) >= 3 || ((farm && farm.veh) || 0) >= 4) return 2; return 1; }
  const ERAS = [null,
    { name: 'Manual Farmer', icon: '🧑‍🌾', goal: 'Get a 🚜 Small Tractor (farm level 7) or a 🛻 Farm Truck: your legs and arms are the bottleneck.' },
    { name: 'Mechanized Hauler', icon: '🚜', goal: 'Hire your first 👷 farmhand (farm level 6): you have more field than one farmer can tend.' },
    { name: 'Automated Tycoon', icon: '🏭', goal: 'Balance it: workers fill the barn, 🚛 drivers and your trucks empty it into town. Top the Farmers board.' }];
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

  const newFarm = () => ({ v: 1, lv: 1, xp: 0, plots: Array.from({ length: PLOTS0 }, () => ({ c: null, p: 0, w: false, at: 0 })), slots: ANIMALS.map(() => ({ a: null, k: 0, n: 0, eg: [], ls: 0, at: 0 })),
    barn: 0, veh: 0, tool: 0, hands: [], nh: 1, store: {}, cargo: {}, auto: 'wheat', earned: 0, hauled: 0, last: 0, wacc: {}, trip: {} });

  // ---------------- timers (pure: the client uses them to draw growth) ----------------
  const fertMult = (ranch) => 1 + 0.08 * ((ranch && ranch.up && ranch.up.forage) || 0);   // 🌱 Fertiliser upgrade (the old Forage slot)
  const growSecs = (plot, ranch) => { const c = cropById(plot.c); return c ? (c.grow * (plot.w ? 1 : 2)) / fertMult(ranch) : Infinity; };
  const progressAt = (plot, now, ranch) => (!plot.c ? 0 : Math.min(1, (plot.p || 0) + Math.max(0, now - (plot.at || now)) / 1000 / growSecs(plot, ranch)));
  function freshen(plot, now, ranch) { if (plot.c) { plot.p = progressAt(plot, now, ranch); plot.at = now; } }   // fold elapsed growth into p
  // 🐔 animal areas: ONE per kind (farm.slots[i] is ANIMALS[i]'s area: 🐔 yard, 🦆 pond, 🐐 pen, 🐄 pasture, 🐑 field), each
  // { a: animal id once you own one, k: animals in it, eg: serials of the goods lying on the ground, ls: next serial, n: eg.length, at }.
  // An area opens at its animal's farm level; its sign sells one more animal at a time (PEN_MAX); each animal lays one good every
  // A.every seconds somewhere in the area, up to penCap lying around. You walk over them to pick them up (pick); coop hands collect them.
  const PEN_MAX = 30;
  const PENS = [{ w: 6.4, d: 4.8 }, { w: 5.6, d: 4.8 }, { w: 4, d: 4.6 }, { w: 4, d: 4.6 }, { w: 4, d: 4.6 }];   /* each area's size in metres (same order as ANIMALS) */
  const animalsIn = (slot) => (slot && slot.a ? Math.max(1, slot.k || 1) : 0);
  const animalCost = (A, k) => Math.round(A.cost * Math.pow(1.35, k));   /* the (k+1)th animal of a pen */
  const penCap = (slot) => { const A = animalById(slot && slot.a); return A ? Math.min(40, A.cap + 2 * (animalsIn(slot) - 1)) : 0; };
  const layEvery = (slot) => { const A = animalById(slot && slot.a); return A ? A.every / animalsIn(slot) : Infinity; };
  function eggsOf(slot) { if (!Array.isArray(slot.eg)) { slot.eg = []; slot.ls = slot.ls || 0; for (let j = 0; j < (slot.n || 0); j++) slot.eg.push(slot.ls++); } return slot.eg; }   /* old saves: a count -> objects */
  const coopCount = (slot, now) => (!slot || !slot.a ? 0 : Math.min(penCap(slot), eggsOf(slot).length + Math.floor(Math.max(0, now - (slot.at || now)) / 1000 / layEvery(slot))));
  function coopSettle(slot, now) {
    if (!animalById(slot.a)) return; const E = eggsOf(slot), cap = penCap(slot), every = layEvery(slot), made = Math.floor(Math.max(0, now - (slot.at || now)) / 1000 / every);
    for (let j = 0; j < made && E.length < cap; j++) E.push(slot.ls++);
    slot.n = E.length; slot.at = E.length >= cap ? now : (slot.at || now) + made * every * 1000;
  }
  /* where good #s of area i lies, in the area's own coordinates (its house fills the back-left corner) */
  const inHouse = (i, x, z) => { const P = PENS[i] || PENS[0]; return x < -P.w / 2 + 1.9 && z < -P.d / 2 + 1.7; };
  function eggPos(i, s) {
    const P = PENS[i] || PENS[0];
    for (let t = 0; t < 6; t++) {
      let h = Math.imul((i + 1) * 0x9e3779b1 ^ (s + 7 + t * 1009) * 0x85ebca6b, 0xc2b2ae35) >>> 0; h ^= h >>> 15; h = Math.imul(h, 0x27d4eb2f) >>> 0; h ^= h >>> 13;
      const x = -P.w / 2 + 0.35 + ((h & 1023) / 1023) * (P.w - 0.7), z = -P.d / 2 + 0.35 + (((h >>> 10) & 1023) / 1023) * (P.d - 0.7);
      if (!inHouse(i, x, z) || t === 5) return inHouse(i, x, z) ? [P.w / 2 - 0.5, P.d / 2 - 0.5] : [x, z];
    }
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
  /* 🧺 room for n goods: in your arms / vehicle first when `carry` (you picked them up yourself), then the barn */
  const roomFor = (farm, carry) => (carry ? Math.max(0, vehicleOf(farm).cap - countOf(farm.cargo)) : 0) + Math.max(0, barnCap(farm) - countOf(farm.store));
  function stash(farm, id, n, carry) { let k = carry ? Math.min(n, Math.max(0, vehicleOf(farm).cap - countOf(farm.cargo))) : 0; if (k > 0) addTo(farm.cargo, id, k); if (n - k > 0) addTo(farm.store, id, n - k); return k; }
  function harvest(farm, i, ranch, now, bonus = 0, carry = false) {
    const P = farm.plots[i]; if (!P || !P.c) return 'Nothing growing there.'; if (progressAt(P, now, ranch) < 1) return 'Not ripe yet.';
    const C = cropById(P.c), n = C.yield + bonus; if (roomFor(farm, carry) < n) return carry ? '🧺 Your hands and barn are full. Sell at the stand or load up for town.' : '🏚️ Your barn is full. Sell or load some goods.';
    stash(farm, C.id, n, carry); P.c = null; P.p = 0; P.w = false; P.at = now; const lv = addXp(farm, C.xp); return { got: C.id, n, lv };
  }
  function collect(farm, i, now, carry = false) {
    const S = farm.slots[i]; if (!S || !S.a) return 'No animals there.'; coopSettle(S, now); const A = animalById(S.a), E = eggsOf(S);
    const room = roomFor(farm, carry), n = Math.min(E.length, room); if (E.length <= 0) return 'Nothing to collect yet.'; if (n <= 0) return carry ? '🧺 Your hands and barn are full. Sell at the stand first.' : '🏚️ Your barn is full. Sell or load some goods.';
    stash(farm, A.good, n, carry); if (E.length >= penCap(S)) S.at = now; E.splice(0, n); S.n = E.length; const lv = addXp(farm, A.xp * n * 0.5); return { got: A.good, n, lv };
  }
  /* 🧺 pick up ONE good lying in pen i (serial s): you walked over it */
  function pick(farm, i, s, now) {
    const S = farm.slots[i]; if (!S || !S.a) return 'No animals there.'; coopSettle(S, now); const A = animalById(S.a), E = eggsOf(S), j = E.indexOf(s);
    if (j < 0) return 'gone'; if (vehicleOf(farm).cap - countOf(farm.cargo) < 1) return 'full';   /* 🧺 only what you can carry: sell at the stand (or load the dock) to make room */
    if (E.length >= penCap(S)) S.at = now; E.splice(j, 1); S.n = E.length; stash(farm, A.good, 1, true); const lv = addXp(farm, A.xp * 0.5); return { got: A.good, n: 1, lv };
  }
  // sell from the barn at the stand: up to `max` STAND goods (best first, unless `only`). Returns coins.
  function sellStand(farm, ranch, max = Infinity, only = null, carried = true) {   /* carried: your own load counts (a stand hand only sells from the barn) */
    let coins = 0, left = max;
    for (const id of STAND_GOODS.slice().sort((a, b) => GOODS[b].price - GOODS[a].price)) {
      if (only && id !== only) continue;
      for (const bag of carried ? [farm.cargo, farm.store] : [farm.store]) { const n = Math.min((bag && bag[id]) || 0, left); if (n <= 0) continue; addTo(bag, id, -n); left -= n; coins += n * GOODS[id].price * STAND_MULT; }   /* what you carry first, then the barn */
      if (left <= 0) break;
    }
    ranch.treats = (ranch.treats || 0) + coins; farm.earned = (farm.earned || 0) + coins; return coins;
  }

  // ---------------- 👷 workers (automation) ----------------
  const JOBS = { field: { name: 'Field hand', icon: '🌾', desc: 'harvests ripe crops, replants your chosen seed, waters' },
    coop: { name: 'Coop hand', icon: '🐔', desc: 'collects eggs, milk and wool into the barn' },
    stand: { name: 'Stand hand', icon: '🏪', desc: 'sells eggs and cheap produce at your roadside stand (60%)' },
    driver: { name: 'Driver', icon: '🚛', desc: 'trucks town goods from the barn to the Capital market (minus a 15% wage)' } };
  // one driver trip: up to the vehicle's load of town goods, best price first, sold at live demand minus the wage
  function driverTrip(farm, ranch, mkt) {
    const V = vehicleOf(farm); if ((farm.veh || 0) < DRIVER_VEH) return 0; const bag = {}; let room = V.cap;
    for (const id of GOOD_IDS.slice().sort((a, b) => GOODS[b].price - GOODS[a].price)) { const n = Math.min(farm.store[id] || 0, room); if (n > 0) { addTo(farm.store, id, -n); bag[id] = n; room -= n; } if (room <= 0) break; }
    if (room === V.cap) return 0; const o = sellBag(farm, ranch, mkt || {}, bag, 1 - DRIVER_CUT); farm.trips = (farm.trips || 0) + 1; return o.coins;
  }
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
    if (job === 'stand') return sellStand(farm, ranch, 5, null, false) > 0;
    return false;
  }
  // bring the farm up to `now`: run every working hand's actions in 10-second steps (up to 6 hours away).
  // crew = [{ u, job, apm }]; drivers make a trip every tripSecs instead. Returns { actions, coins } for the toast on login.
  const MAX_AWAY = 6 * 3600;
  const crewOf = (farm) => ((farm && farm.hands) || []).filter((h) => h.job).map((h) => ({ u: h.u, job: h.job, apm: handApm(h) }));
  function settle(farm, ranch, crew, now, mkt) {
    const out = { actions: 0, coins: 0 }; if (!farm.last) { farm.last = now; return out; }
    const secs = Math.min(MAX_AWAY, Math.max(0, (now - farm.last) / 1000)); farm.last = now; if (secs <= 0 || !crew.length) return out;
    const c0 = ranch.treats || 0, STEP = 10, steps = Math.ceil(secs / STEP); farm.wacc ??= {};
    for (let k = 0; k < steps; k++) {
      const t = now - (steps - 1 - k) * STEP * 1000, dt = Math.min(STEP, secs - k * STEP);
      for (const w of crew) {
        if (w.job === 'driver') { farm.trip ??= {}; let tt = (farm.trip[w.u] || 0) + dt; const T = tripSecs(farm); if (tt >= T) { tt -= T; if (driverTrip(farm, ranch, mkt) > 0) out.actions++; else tt = 0; } farm.trip[w.u] = tt; continue; }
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
  // sell a bag of goods at the Capital (each unit lowers that good's demand a little). k = what you keep (drivers: 0.85)
  function sellBag(farm, ranch, mkt, bag, k = 1) {
    let coins = 0, n = 0; const lines = [];
    for (const id of Object.keys(bag)) {
      const q = bag[id]; if (!(q > 0) || !GOODS[id]) continue; let got = 0;
      for (let j = 0; j < q; j++) { const d = demandOf(mkt, id); got += GOODS[id].price * d * k; mkt[id] = Math.max(DEMAND_MIN, d - DEMAND_HIT); }
      coins += got; n += q; lines.push([id, q, got]); delete bag[id];
    }
    ranch.treats = (ranch.treats || 0) + coins; farm.earned = (farm.earned || 0) + coins; farm.hauled = (farm.hauled || 0) + n;
    if (n) addXp(farm, Math.round(n * 0.5));
    return { coins, n, lines };
  }
  const sellTown = (farm, ranch, mkt) => sellBag(farm, ranch, mkt, farm.cargo);
  function demandTick(mkt, mins) { for (const id of GOOD_IDS) { const d = demandOf(mkt, id); mkt[id] = d < 1 ? Math.min(1, d + DEMAND_BACK * mins) : Math.min(DEMAND_MAX, d + DEMAND_BACK * 0.15 * mins); } }

  // ---------------- 💠 the mine exchange: Shards -> Farm Coins ----------------
  const tradeRate = (mineRank) => 0.2 * (1 + 0.15 * (mineRank || 0));

  return { STAND_GOODS, TOOLS, toolOf, ROW, sweepOf, HIRE_LV, hireCost, TRAIN_MAX, trainCost, handApm, handCap, HAND_NAMES, DRIVE_SECS, DRIVER_CUT, DRIVER_VEH, tripSecs, eraOf, ERAS, driverTrip, crewOf, sellBag,
    CROPS, ANIMALS, GOODS, GOOD_IDS, VEHICLES, STAND_MULT, PLOTS0, PLOTS_MAX, SLOTS0, SLOTS_MAX, BARN_MAX, plotCost, slotCost, barnCost, barnCap, vehicleOf,
    xpForLevel, addXp, cropById, animalById, newFarm, fertMult, growSecs, progressAt, freshen, coopCount, coopSettle, countOf, addTo,
    plant, water, harvest, collect, pick, sellStand, roomFor, PEN_MAX, PENS, inHouse, animalsIn, animalCost, penCap, layEvery, eggsOf, eggPos, JOBS, workerAction, settle, MAX_AWAY, DEMAND_MIN, DEMAND_MAX, demandOf, sellTown, demandTick, tradeRate };
});
