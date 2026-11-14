// 🐾 CRITTER RANCH: rules shared by the server and the client (design: RANCH-DESIGN.md).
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
  const SPECIES = {}; const SPECIES_LIST = [];
  EGGS.forEach((E, e) => SPECIES_NAMES[E.id].forEach(([name, shape], i) => {
    const sp = { id: E.id + '_' + i, name, shape, egg: E.id, eggIndex: e, r: RARITIES[i], color: E.color };
    SPECIES[sp.id] = sp; SPECIES_LIST.push(sp);
  }));
  const eggById = (id) => EGGS.find((E) => E.id === id) || null;
  const eggUnlocked = (eggId, climb) => { const E = eggById(eggId); return !!E && (climb || 0) >= E.climb; };

  // ---------------- traits, stars, levels ----------------
  // speedy: half the bonus becomes ore/s instead of ore value (good on lines whose belt isn't full)
  // lucky: a quarter of the bonus becomes gilded-ore chance instead of value
  // forager: x2 Treats while resting · studious: x2 XP
  const TRAITS = {
    none:     { w: 60, name: '',         icon: '' },
    speedy:   { w: 12, name: 'Speedy',   icon: '💨' },
    lucky:    { w: 12, name: 'Lucky',    icon: '🍀' },
    forager:  { w: 10, name: 'Forager',  icon: '🧺' },
    studious: { w: 6,  name: 'Studious', icon: '📚' },
  };
  const SHINY_CHANCE = 1 / 250, SHINY_MULT = 1.5;
  const STAR_MULT = [0, 1, 1.6, 2.6, 4.2, 7];   // index = stars (1..5)
  const MAX_STAR = 5, MERGE_N = 3;              // 3 critters of the same species and stars -> 1 critter with one more star
  const maxLevel = (star) => 20 + 5 * (star || 1);
  const xpForLevel = (lv) => Math.round(10 * Math.pow(lv, 1.5));   // XP to go from lv to lv+1
  const XP_PER_MIN = { working: 3, resting: 1 };
  const FEED_XP = 2;   // XP per Treat fed

  // ---------------- the ranch: upgrades bought with Treats ----------------
  const UPGRADES = {
    pen:       { name: 'Bigger Pen',   icon: '🏡', max: 10, cost: (l) => Math.round(100 * Math.pow(3, l)),   desc: (l) => `Room for ${penCap({ up: { pen: l } })} critters` },
    permits:   { name: 'Work Permits', icon: '📋', max: 12, cost: (l) => Math.round(150 * Math.pow(2.6, l)), desc: (l) => `${workerCap({ up: { permits: l } })} critters can work your farm` },
    forage:    { name: 'Fertiliser',   icon: '🌱', max: 20, cost: (l) => Math.round(80 * Math.pow(2.2, l)),  desc: (l) => `Crops grow ${l * 8}% faster` },   /* id kept for saves (was Forage) */
    incubator: { name: 'Incubator',    icon: '🥚', max: 10, cost: (l) => Math.round(300 * Math.pow(3.2, l)), desc: (l) => `Rare and better hatch +${l * 10}% more often` },
  };
  const upLv = (ranch, id) => (ranch && ranch.up && ranch.up[id]) || 0;
  const upCost = (id, lv) => (UPGRADES[id] ? UPGRADES[id].cost(lv) : Infinity);
  const penCap = (ranch) => 8 + 4 * upLv(ranch, 'pen');
  const workerCap = (ranch) => 3 + 2 * upLv(ranch, 'permits');

  // ---------------- power and what a worker does to its line ----------------
  // power = % bonus a critter gives the tower line it works on
  function power(c) {
    const sp = SPECIES[c && c.s]; if (!sp) return 0;
    const star = Math.min(MAX_STAR, Math.max(1, c.star || 1)), lv = Math.max(1, c.lv || 1);
    return EGGS[sp.eggIndex].base * RAR[sp.r].mult * STAR_MULT[star] * (1 + 0.05 * (lv - 1)) * (c.sh ? SHINY_MULT : 1);
  }
  // multiply a line's ore value by this (1 = no worker)
  function workerMult(c) {
    if (!c) return 1; const pw = power(c) / 100;
    return 1 + pw * (c.tr === 'speedy' ? 0.5 : c.tr === 'lucky' ? 0.75 : 1);
  }
  // multiply a line's ore per second by this (only Speedy critters; the belt cap still applies)
  const workerRate = (c) => (c && c.tr === 'speedy' ? 1 + (power(c) / 100) * 0.5 : 1);
  // add this to a line's gilded-ore chance (0..1; only Lucky critters)
  const workerGild = (c) => (c && c.tr === 'lucky' ? (power(c) / 100) * 0.25 : 0);

  // ---------------- Treats (foraging) and XP over time ----------------
  const OFFLINE_RATE = 0.25, MAX_SETTLE_SECS = 24 * 3600, FORAGE = false;   /* 🌾 farmV1: critters no longer forage Treats; the farm earns Farm Coins */
  // Treats per second from one RESTING critter (a critter with a job forages nothing)
  function treatRate(c, ranch) {
    const sp = SPECIES[c && c.s]; if (!sp || c.job || !FORAGE) return 0;
    return (2 / 60) * (1 + sp.eggIndex) * RAR[sp.r].mult * STAR_MULT[Math.max(1, c.star || 1)] * (c.tr === 'forager' ? 2 : 1) * (1 + 0.2 * upLv(ranch, 'forage'));
  }
  const totalTreatRate = (ranch) => ((ranch && ranch.crits) || []).reduce((a, c) => a + treatRate(c, ranch), 0);
  // give a critter XP; levels it up (up to its max level) and returns how many levels it gained
  function addXp(c, xp) {
    if (!c || !(xp > 0)) return 0; const cap = maxLevel(c.star || 1); let n = 0;
    c.lv = c.lv || 1; c.xp = (c.xp || 0) + xp;
    while (c.lv < cap && c.xp >= xpForLevel(c.lv)) { c.xp -= xpForLevel(c.lv); c.lv++; n++; }
    if (c.lv >= cap) c.xp = 0;
    return n;
  }
  // bring a ranch up to `now` (ms): resting critters forage Treats, every critter gains XP. Offline counts 25% (Treats only).
  // Returns { treats, secs, levels } (levels = levels gained in total). Call it before reading or changing a ranch.
  function settle(ranch, now, online) {
    const out = { treats: 0, secs: 0, levels: 0 }; if (!ranch) return out;
    if (!ranch.last) { ranch.last = now; return out; }
    const secs = Math.min(MAX_SETTLE_SECS, Math.max(0, (now - ranch.last) / 1000)); ranch.last = now; if (secs <= 0) return out;
    const f = online ? 1 : OFFLINE_RATE, t = totalTreatRate(ranch) * secs * f;
    ranch.treats = (ranch.treats || 0) + t; ranch.treatsTotal = (ranch.treatsTotal || 0) + t;
    for (const c of ranch.crits) out.levels += addXp(c, (secs / 60) * (c.job ? XP_PER_MIN.working : XP_PER_MIN.resting) * (c.tr === 'studious' ? 2 : 1));
    out.treats = t; out.secs = secs; return out;
  }

  // ---------------- hatching ----------------
  // rnd: a function returning [0,1) (Math.random on the server; a seeded one in tests). luck = 1 + 0.1 x Incubator level.
  function rollHatch(eggId, luck, rnd) {
    const E = eggById(eggId); if (!E) return null; luck = luck || 1;
    const ws = RARITIES.map((r, i) => RAR[r].w * (i >= 2 ? luck : 1)), tot = ws.reduce((a, b) => a + b, 0);
    let x = rnd() * tot, i = 0; while (i < ws.length - 1 && x >= ws[i]) { x -= ws[i]; i++; }
    const tw = Object.entries(TRAITS), ttot = tw.reduce((a, [, T]) => a + T.w, 0); let y = rnd() * ttot, tr = 'none';
    for (const [k, T] of tw) { if (y < T.w) { tr = k; break; } y -= T.w; }
    return { s: E.id + '_' + i, tr, sh: rnd() < SHINY_CHANCE };
  }
  const hatchLuck = (ranch) => 1 + 0.1 * upLv(ranch, 'incubator');

  // ---------------- merging (stars) ----------------
  // the critters that would be merged together with critter u: same species, same stars, not working, not locked. null if fewer than 3.
  function mergeGroup(ranch, u) {
    const c = ranch && ranch.crits.find((x) => x.u === u); if (!c || c.job || c.lk || (c.star || 1) >= MAX_STAR) return null;
    const same = ranch.crits.filter((x) => x !== c && x.s === c.s && (x.star || 1) === (c.star || 1) && !x.job && !x.lk);
    return same.length >= MERGE_N - 1 ? [c, ...same.slice(0, MERGE_N - 1)] : null;
  }

  // ---------------- collection (the Index) and Ranch Mastery ----------------
  // every species at every star you have owned once is an Index entry: 'speciesId:star'
  const idxKey = (c) => c.s + ':' + (c.star || 1);
  const INDEX_MAX = SPECIES_LIST.length * MAX_STAR;   // 180
  const MASTERY_PER_ENTRY = 0.0025;                   // +0.25% tower sales per entry (max +45%)
  const masteryOf = (ranch) => Object.keys((ranch && ranch.idx) || {}).length * MASTERY_PER_ENTRY;

  // ---------------- a fresh ranch ----------------
  const STARTER_EGGS = 3;   // a new rancher hatches 3 Meadow Eggs for free
  const newRanch = () => ({ v: 1, treats: 0, treatsTotal: 0, crits: [], nu: 1, idx: {}, up: {}, hatched: 0, free: STARTER_EGGS, last: 0 });

  return {
    OPEN, RARITIES, RAR, EGGS, SPECIES, SPECIES_LIST, eggById, eggUnlocked, TRAITS, SHINY_CHANCE, SHINY_MULT, STAR_MULT, MAX_STAR, MERGE_N,
    maxLevel, xpForLevel, XP_PER_MIN, FEED_XP, UPGRADES, upLv, upCost, penCap, workerCap, power, workerMult, workerRate, workerGild,
    OFFLINE_RATE, MAX_SETTLE_SECS, treatRate, totalTreatRate, addXp, settle, rollHatch, hatchLuck, mergeGroup, idxKey, INDEX_MAX,
    MASTERY_PER_ENTRY, masteryOf, STARTER_EGGS, newRanch,
  };
});
