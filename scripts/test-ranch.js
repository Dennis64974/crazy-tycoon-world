// Unit tests for the Critter Ranch rules (shared/ranch.js). Fast, no server:  npm run test:ranch
// Add a test here for every rule you add or change.
const assert = require('assert');
const R = require('../shared/ranch.js');
let pass = 0, fail = 0;
const test = (name, fn) => { try { fn(); pass++; console.log('✅ ' + name); } catch (e) { fail++; console.log('❌ ' + name + '\n   ' + e.message); } };
const seeded = (seed) => () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
const crit = (o) => ({ u: 1, s: 'meadow_0', star: 1, lv: 1, xp: 0, tr: 'none', sh: false, job: null, lk: false, ...o });

test('6 eggs x 6 species, ids unique', () => { assert.strictEqual(R.EGGS.length, 6); assert.strictEqual(R.SPECIES_LIST.length, 36); assert.strictEqual(new Set(R.SPECIES_LIST.map((s) => s.id)).size, 36); });
test('eggs unlock by climb', () => { assert.ok(R.eggUnlocked('meadow', 1)); assert.ok(!R.eggUnlocked('ember', 9)); assert.ok(R.eggUnlocked('ember', 10)); assert.ok(!R.eggUnlocked('nope', 999)); });
test('power: common meadow lv1 1-star = 5%', () => assert.strictEqual(R.power(crit()), 5));
test('power grows with level, stars, rarity, shiny', () => {
  const b = R.power(crit());
  assert.ok(R.power(crit({ lv: 10 })) > b); assert.ok(R.power(crit({ star: 2 })) > b); assert.ok(R.power(crit({ s: 'meadow_5' })) > b);
  assert.strictEqual(R.power(crit({ sh: true })), b * R.SHINY_MULT);
});
test('power of an unknown species is 0', () => assert.strictEqual(R.power(crit({ s: 'x_9' })), 0));
test('workerMult / Rate / Gild by trait', () => {
  assert.strictEqual(R.workerMult(null), 1); assert.strictEqual(R.workerMult(crit()), 1.05);
  assert.strictEqual(R.workerRate(crit()), 1); assert.strictEqual(R.workerRate(crit({ tr: 'speedy' })), 1.025); assert.strictEqual(R.workerMult(crit({ tr: 'speedy' })), 1.025);
  assert.strictEqual(R.workerGild(crit({ tr: 'lucky' })), 0.0125); assert.strictEqual(R.workerGild(crit()), 0);
});
test('a working critter forages nothing', () => { assert.ok(R.treatRate(crit(), {}) > 0); assert.strictEqual(R.treatRate(crit({ job: { f: 0, slot: 0 } }), {}), 0); });
test('forager doubles Treats; Forage upgrade adds 20%/lv', () => {
  const b = R.treatRate(crit(), {}); assert.strictEqual(R.treatRate(crit({ tr: 'forager' }), {}), 2 * b);
  assert.ok(Math.abs(R.treatRate(crit(), { up: { forage: 5 } }) - 2 * b) < 1e-12);
});
test('addXp levels up and stops at max level', () => {
  const c = crit(); const n = R.addXp(c, R.xpForLevel(1) + R.xpForLevel(2)); assert.strictEqual(n, 2); assert.strictEqual(c.lv, 3);
  R.addXp(c, 1e12); assert.strictEqual(c.lv, R.maxLevel(1)); assert.strictEqual(c.xp, 0);
});
test('settle: first call only sets the clock', () => { const r = R.newRanch(); r.crits.push(crit()); const o = R.settle(r, 1000, true); assert.strictEqual(o.treats, 0); assert.strictEqual(r.last, 1000); });
test('settle: 1 hour online, 1 resting critter', () => {
  const r = R.newRanch(); r.crits.push(crit()); r.last = 1; const o = R.settle(r, 1 + 3600e3, true);
  assert.ok(Math.abs(o.treats - 120) < 1e-6, 'meadow common forages 2 Treats/min, got ' + o.treats); assert.ok(r.crits[0].lv > 1);
});
test('settle: offline is 25% and capped at 24 h', () => {
  const r = R.newRanch(); r.crits.push(crit()); r.last = 1; const o = R.settle(r, 1 + 10 * 86400e3, false);
  assert.strictEqual(o.secs, R.MAX_SETTLE_SECS); assert.ok(Math.abs(o.treats - 2 * 60 * 24 * 0.25) < 1e-6);
});
test('rollHatch: valid species from that egg, deterministic with a seed', () => {
  const a = R.rollHatch('frost', 1, seeded(7)), b = R.rollHatch('frost', 1, seeded(7));
  assert.deepStrictEqual(a, b); assert.ok(R.SPECIES[a.s] && R.SPECIES[a.s].egg === 'frost'); assert.ok(R.TRAITS[a.tr]);
  assert.strictEqual(R.rollHatch('nope', 1, Math.random), null);
});
test('rollHatch: rarity odds roughly match the weights', () => {
  const rnd = seeded(42), n = {}; for (let i = 0; i < 20000; i++) { const r = R.SPECIES[R.rollHatch('meadow', 1, rnd).s].r; n[r] = (n[r] || 0) + 1; }
  assert.ok(n.common > 9000 && n.common < 11000, 'common ' + n.common); assert.ok((n.mythic || 0) < 150, 'mythic ' + n.mythic);
});
test('Incubator luck makes rare+ more common', () => {
  const cnt = (luck) => { const rnd = seeded(3); let k = 0; for (let i = 0; i < 20000; i++) if (R.RARITIES.indexOf(R.SPECIES[R.rollHatch('meadow', luck, rnd).s].r) >= 2) k++; return k; };
  assert.ok(cnt(2) > cnt(1) * 1.4);
});
test('mergeGroup needs 3 idle, unlocked, same species + stars', () => {
  const r = R.newRanch(); r.crits = [crit({ u: 1 }), crit({ u: 2 }), crit({ u: 3, star: 2 }), crit({ u: 4, job: { f: 0, slot: 1 } }), crit({ u: 5, lk: true })];
  assert.strictEqual(R.mergeGroup(r, 1), null); r.crits.push(crit({ u: 6 }));
  assert.deepStrictEqual(R.mergeGroup(r, 2).map((c) => c.u), [2, 1, 6]); assert.strictEqual(R.mergeGroup(r, 4), null); assert.strictEqual(R.mergeGroup(r, 5), null);
  assert.strictEqual(R.mergeGroup(r, 99), null);
});
test('no merging past 5 stars', () => { const r = R.newRanch(); r.crits = [1, 2, 3].map((u) => crit({ u, star: 5 })); assert.strictEqual(R.mergeGroup(r, 1), null); });
test('caps and upgrade costs', () => {
  assert.strictEqual(R.penCap({}), 8); assert.strictEqual(R.penCap({ up: { pen: 2 } }), 16); assert.strictEqual(R.workerCap({}), 3);
  assert.ok(R.upCost('pen', 1) > R.upCost('pen', 0)); assert.strictEqual(R.upCost('nope', 0), Infinity);
});
test('mastery: +0.25% per Index entry, max +45%', () => { assert.strictEqual(R.masteryOf({ idx: { a: 1, b: 1 } }), 0.005); assert.ok(Math.abs(R.INDEX_MAX * R.MASTERY_PER_ENTRY - 0.45) < 1e-9); });
test('newRanch has 3 free eggs', () => assert.strictEqual(R.newRanch().free, 3));

console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
