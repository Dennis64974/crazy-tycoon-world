// 🌾 FARM upgrades + what is left of the old CRITTER RANCH (critters were retired 2026-11-14, Farm 2.0: shared/farm.js).
// EGGS / SPECIES stay only so old saves can be refunded (ranch-server.js farmV2) and the Index bonus (Ranch Mastery) keeps working.
// Node: const R = require('./shared/ranch.js').  Browser: loaded by index.html as a plain script -> global RANCH.
// Pure data + pure functions only: no network, no DOM, no Date.now() (time is always passed in). Tests: npm run test:ranch
(function (root, factory) {
  const R = factory();
  if (typeof module === 'object' && module.exports) module.exports = R;
  else root.RANCH = R;
})(typeof self !== 'undefined' ? self : this, function () {
  // The mode is hidden from players until this is true (or the server runs with RANCH_OPEN=1).
  const OPEN = true;   /* 🐾 opened 2026-11-13 (user: "fix up ranch add it") */

  // ---------------- rarities ----------------
  const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];
  const RAR = {
    common:    { w: 50,  mult: 1,   color: '#94a3b8' },
    uncommon:  { w: 28,  mult: 1.5, color: '#22c55e' },
    rare:      { w: 14,  mult: 2.2, color: '#3b82f6' },
    epic:      { w: 6,   mult: 3.2, color: '#a855f7' },
    legendary: { w: 1.8, mult: 4.8, color: '#f59e0b' },
    mythic:    { w: 0.2, mult: 7,   color: '#ef4444' },
  };

  // ---------------- eggs and species ----------------
  // Eggs unlock with your tower climb (G.climbOf(p): floors climbed in total, 50 per Ascension).
  // base = worker power (%) of a common, level 1, 1-star critter from that egg. cost = Treats per egg.
  const EGGS = [
    { id: 'meadow', name: 'Meadow Egg', icon: '🌼', climb: 1,   cost: 40,  base: 5,  color: '#86efac' },
    { id: 'ember',  name: 'Ember Egg',  icon: '🔥', climb: 10,  cost: 400, base: 8,  color: '#fb923c' },
    { id: 'frost',  name: 'Frost Egg',  icon: '❄️', climb: 25,  cost: 4e3, base: 12, color: '#7dd3fc' },
    { id: 'bog',    name: 'Bog Egg',    icon: '🍄', climb: 50,  cost: 4e4, base: 18, color: '#a3e635' },
    { id: 'storm',  name: 'Storm Egg',  icon: '⚡', climb: 100, cost: 4e5, base: 27, color: '#facc15' },
    { id: 'void',   name: 'Void Egg',   icon: '🌌', climb: 200, cost: 4e6, base: 40, color: '#c084fc' },
  ];
  // one species per rarity per egg, in RARITIES order. shape = which low-poly body the client builds.
  const SPECIES_NAMES = {
    meadow: [['Puffbun', 'bun'], ['Clovermouse', 'mouse'], ['Dandelamb', 'quad'], ['Bumblebeetle', 'bug'], ['Sunhorn Stag', 'quad'], ['Meadow Wyrm', 'wyrm']],
    ember:  [['Cinderpup', 'quad'], ['Ashtoad', 'toad'], ['Flarefox', 'quad'], ['Magma Mole', 'mouse'], ['Pyre Owl', 'bird'], ['Emberdrake', 'wyrm']],
    frost:  [['Snowpuff', 'bun'], ['Icicle Imp', 'imp'], ['Glacier Seal', 'blob'], ['Frostfang Lynx', 'quad'], ['Aurora Heron', 'bird'], ['Rime Leviathan', 'wyrm']],
    bog:    [['Mudgulp', 'toad'], ['Sporeling', 'blob'], ['Reed Newt', 'mouse'], ['Moss Golem', 'golem'], ['Lantern Moth', 'bug'], ['Bog Hydra', 'wyrm']],
    storm:  [['Zapling', 'imp'], ['Gale Ferret', 'mouse'], ['Thunder Ram', 'quad'], ['Static Jelly', 'blob'], ['Tempest Roc', 'bird'], ['Stormcoil', 'wyrm']],
    void:   [['Hollowisp', 'blob'], ['Null Kit', 'quad'], ['Starmite', 'bug'], ['Rift Golem', 'golem'], ['Eclipse Raven', 'bird'], ['Voidmaw', 'wyrm']],
  };
  const SPECIES = {};
  EGGS.forEach((E, e) => SPECIES_NAMES[E.id].forEach(([name, shape], i) => {
    const sp = { id: E.id + '_' + i, name, shape, egg: E.id, eggIndex: e, r: RARITIES[i], color: E.color };
    SPECIES[sp.id] = sp;
  }));

  // ---------------- stars (only for the old critters' refund / farmhand conversion) ----------------
  const SHINY_MULT = 1.5;
  const STAR_MULT = [0, 1, 1.6, 2.6, 4.2, 7];   // index = stars (1..5)
  const MAX_STAR = 5;

  // ---------------- the ranch: upgrades bought with Treats ----------------
  const UPGRADES = {
    permits:   { name: 'Bunkhouse',    icon: '🛏️', max: 12, cost: (l) => Math.round(600 * Math.pow(2.6, l)), desc: (l) => `Beds for ${workerCap({ up: { permits: l } })} hired farmhands` },   /* id kept for saves (was Work Permits) */
    forage:    { name: 'Fertiliser',   icon: '🌱', max: 20, cost: (l) => Math.round(80 * Math.pow(2.2, l)),  desc: (l) => `Crops grow ${l * 8}% faster` },   /* id kept for saves (was Forage) */
  };
  const upLv = (ranch, id) => (ranch && ranch.up && ranch.up[id]) || 0;
  const upCost = (id, lv) => (UPGRADES[id] ? UPGRADES[id].cost(lv) : Infinity);
  const workerCap = (ranch) => 2 + 2 * upLv(ranch, 'permits');   /* = FARM.handCap */

  // ---------------- power: what an old critter was worth (ranch-server.js farmV2 turns it into a farmhand's training level) ----------------
  function power(c) {
    const sp = SPECIES[c && c.s]; if (!sp) return 0;
    const star = Math.min(MAX_STAR, Math.max(1, c.star || 1)), lv = Math.max(1, c.lv || 1);
    return EGGS[sp.eggIndex].base * RAR[sp.r].mult * STAR_MULT[star] * (1 + 0.05 * (lv - 1)) * (c.sh ? SHINY_MULT : 1);
  }
  // ---------------- collection (the Index) and Ranch Mastery ----------------
  // every species at every star you owned once is an Index entry ('speciesId:star' in ranch.idx); they still count
  const MASTERY_PER_ENTRY = 0.0025;                   // +0.25% tower sales per entry (max +45%)
  const masteryOf = (ranch) => Object.keys((ranch && ranch.idx) || {}).length * MASTERY_PER_ENTRY;

  // ---------------- a fresh ranch ----------------
  const STARTER_EGGS = 3;   // a new rancher hatches 3 Meadow Eggs for free
  const newRanch = () => ({ v: 1, treats: 0, treatsTotal: 0, crits: [], nu: 1, idx: {}, up: {}, hatched: 0, free: STARTER_EGGS, last: 0 });

  return {
    OPEN, RARITIES, RAR, EGGS, SPECIES, SHINY_MULT, STAR_MULT, MAX_STAR, UPGRADES, upLv, upCost, workerCap, power,
    MASTERY_PER_ENTRY, masteryOf, STARTER_EGGS, newRanch,
  };
});
