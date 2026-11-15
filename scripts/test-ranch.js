// Unit tests for the Farm rules (shared/farm.js) and farm upgrades (shared/ranch.js). Fast, no server:  npm run test:ranch
// Add a test here for every rule you add or change. (The critter rules were retired in Farm 2.0, 2026-11-14.)
const assert = require('assert');
const F = require('../shared/farm.js');
const R = require('../shared/ranch.js');
let pass = 0, fail = 0;
const test = (name, fn) => { try { fn(); pass++; console.log('✅ ' + name); } catch (e) { fail++; console.log('❌ ' + name + '\n   ' + e.message); } };
const farm = (o = {}) => Object.assign(F.newFarm(), o), ranch = (o = {}) => ({ treats: 0, up: {}, ...o });
const T0 = 1e12;

test('equipment: every tier sweeps more plots and costs more', () => { for (let k = 1; k < F.TOOLS.length; k++) { assert.ok(F.TOOLS[k].n > F.TOOLS[k - 1].n); assert.ok(F.TOOLS[k].cost > F.TOOLS[k - 1].cost); } });
test('sweepOf: the clicked plot first, then its row, then nearby rows', () => {
  const fm = farm({ plots: Array.from({ length: 18 }, () => ({ c: null })) });
  assert.deepStrictEqual(F.sweepOf(fm, 7, 4), [7, 6, 8, 9]);
  assert.deepStrictEqual(F.sweepOf(fm, 0, 1), [0]);
  const all = F.sweepOf(fm, 7, 99); assert.strictEqual(all.length, 18); assert.strictEqual(new Set(all).size, 18);
  assert.ok(all.indexOf(1) < all.indexOf(13), 'same row before the next row');
});
test('plant pays the seed up front; no coins, no planting', () => {
  const fm = farm(), r = ranch({ treats: 1 }); assert.deepStrictEqual(F.plant(fm, 0, 'wheat', r, T0), { planted: 'wheat' }); assert.strictEqual(r.treats, 0);
  assert.strictEqual(typeof F.plant(fm, 1, 'wheat', r, T0), 'string');
});
test('the stand only buys stand goods, at STAND_MULT', () => {
  const fm = farm({ store: { egg: 10, corn: 5, wheat: 2 } }), r = ranch(); const c = F.sellStand(fm, r);
  assert.strictEqual(c, (10 * 3 + 2 * 2) * F.STAND_MULT); assert.strictEqual(fm.store.corn, 5); assert.ok(!fm.store.egg && !fm.store.wheat);
  assert.ok(F.STAND_GOODS.includes('egg') && !F.STAND_GOODS.includes('melon'));
});
test('town sale: full price x demand, demand drops as you sell', () => {
  const fm = farm({ cargo: { corn: 10 } }), r = ranch(), mkt = {}; const o = F.sellTown(fm, r, mkt);
  assert.strictEqual(o.n, 10); assert.ok(o.coins < 10 * 40 && o.coins > 10 * 40 * 0.98); assert.ok(mkt.corn < 1); assert.ok(!fm.cargo.corn);
});
test('driver trip: needs a cart, carries one load of the best goods, keeps 85%', () => {
  const r = ranch(); let fm = farm({ veh: 1, store: { corn: 100 } }); assert.strictEqual(F.driverTrip(fm, r, {}), 0);
  fm = farm({ veh: 2, store: { corn: 100, wheat: 100 } }); const c = F.driverTrip(fm, r, {});
  assert.strictEqual(fm.store.corn, 40); assert.strictEqual(fm.store.wheat, 100); assert.ok(c > 0 && c < 60 * 40 * 0.85 + 1);
});
test('settle: a driver makes a trip every tripSecs', () => {
  const fm = farm({ veh: 4, barn: 20, store: { corn: 2000 }, hands: [{ u: 1, n: 'Abe', job: 'driver', lv: 1 }], last: T0 }), r = ranch();
  const trip = F.tripSecs(fm); F.settle(fm, r, F.crewOf(fm), T0 + Math.ceil(trip * 3 + 15) * 1000, {});
  assert.strictEqual(fm.trips, 3); assert.strictEqual(fm.store.corn, 2000 - 3 * F.VEHICLES[4].cap);
});
test('settle: a field hand plants and harvests while you are away', () => {
  const fm = farm({ hands: [{ u: 1, n: 'Bea', job: 'field', lv: 3 }], last: T0, auto: 'wheat' }), r = ranch({ treats: 100 });
  F.settle(fm, r, F.crewOf(fm), T0 + 600 * 1000, {}); assert.ok((fm.store.wheat || 0) > 0);
});
test('hands: trained ones work faster; idle ones are not crew', () => {
  assert.ok(F.handApm({ lv: 5 }) > F.handApm({ lv: 1 })); assert.strictEqual(F.crewOf(farm({ hands: [{ u: 1, job: null, lv: 1 }] })).length, 0);
  assert.ok(F.hireCost(3) > F.hireCost(0)); assert.ok(F.trainCost(5) > F.trainCost(1));
});
test('eras: manual -> mechanized (tractor or truck) -> automated (a hand)', () => {
  assert.strictEqual(F.eraOf(farm()), 1); assert.strictEqual(F.eraOf(farm({ tool: 3 })), 2); assert.strictEqual(F.eraOf(farm({ veh: 4 })), 2);
  assert.strictEqual(F.eraOf(farm({ hands: [{ u: 1 }] })), 3);
});
test('Bunkhouse beds = FARM.handCap; only Bunkhouse + Fertiliser remain', () => {
  assert.strictEqual(F.handCap(ranch()), 2); assert.strictEqual(F.handCap(ranch({ up: { permits: 2 } })), 6); assert.strictEqual(R.workerCap({ up: { permits: 2 } }), 6);
  assert.deepStrictEqual(Object.keys(R.UPGRADES).sort(), ['forage', 'permits']);
});
test('mastery from the old Index still counts', () => { assert.strictEqual(R.masteryOf({ idx: { a: 1, b: 1 } }), 2 * R.MASTERY_PER_ENTRY); });

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
