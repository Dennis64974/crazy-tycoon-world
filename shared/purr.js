// 🐱 PURR TYCOON: rules shared by the server (purr-server.js) and the client (public/purr.js). Design: PURR-DESIGN.md.
// Node: const PURR = require('./shared/purr.js').  Browser: loaded by index.html as a plain script -> global PURR.
//
// A data-driven incremental engine (built to be reused for the Mine and the Basement later):
//   UNITS   tiers of producers: cost(n) = ceil(c · 1.15^n), each makes `pps` purrs per second
//   UP      upgrades by kind: 'tier' (×2 one unit at owned 1/5/25/50/100/150/200), 'pet' (×PpC or +% of PpS per pet),
//           'paws' (Thousand Paws: +0.1 flat PpS per Laser Pointer & PpC per non-pointer unit, ×5/×10/×20),
//           'breed' (×2 Alley Cats & +1% target unit per X Alley Cats), 'syn' (Vol I/II cross-unit % boosts at 15/75),
//           'glob' (×(1+pct) all PpS), 'yarn' (×(1 + Affection · f), unlocked by achievement count; they multiply each other)
//   ACH     achievements; each one = +4% Affection
//   BUFFS   timed multipliers from the Golden Laser Dot (all active buffs multiply)
//   PpS = Σ count·pps·unitMult × globalMult × prestigeMult × totemMult × buffs(pps)      (prestige / totem: 1 until S3)
//   PpC = (1 + flat + PpS(no buffs) · petPct) × petMult × buffs(pps) × buffs(ppc)
// Player save p.purr (newPurr): b bank · e earned (all time) · n[] owned per unit · u[] upgrade ids · a[] achievement ids ·
//   pets clicks · pp purrs from petting · gd golden dots · bf [[buffId, until ms]] · t last settle (ms) · aw offline gain not shown yet
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PURR = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const GROWTH = 1.15, SELL = 0.25, MAX_TIERS = 20, AFF_PER_ACH = 0.04;
  const PET_RATE = 15, PET_BURST = 15;   /* counted pets per second (server token bucket) */
  const GOLD = { min: 5 * 60e3, max: 15 * 60e3, life: 13e3, lucky: { bank: 0.15, secs: 900, plus: 13 },
    roll: [['lucky', 0.45], ['zoomies', 0.45], ['frenzy', 0.1]] };
  const BUFFS = {
    zoomies: { name: 'Zoomies', ic: '💨', k: 'pps', m: 7, ms: 77e3, d: 'Purr production ×7 for 77 s' },
    frenzy: { name: 'Laser Frenzy', ic: '⚡', k: 'ppc', m: 777, ms: 13e3, d: 'Petting power ×777 for 13 s' },
  };

  // ---- unit tiers (8 now; the table grows to MAX_TIERS = 20 in later stages) ----
  // ups = the 7 tier upgrade names (owned 1/5/25/50/100/150/200), fl = flavor lines (cycled)
  const UNITS = [
    { id: 'laser', name: 'Laser Pointer', ic: '🔴', c: 15, pps: 0.1, d: 'A red dot that keeps a cat busy.',
      ups: 'Brighter Diode|Twin Beams|Wall Bouncer|Ceiling Sweep|Strobe Mode|Prism Splitter|Infinite Red Dot',
      fl: 'It was never about catching it.|Somewhere a cat is still looking for the dot.' },
    { id: 'alley', name: 'Alley Cat', ic: '🐈', c: 100, pps: 1, d: 'A scrappy stray who purrs for snacks.',
      ups: 'Fish Bones|Warm Doorstep|Garbage Lid Throne|Fence Network|Night Patrol|Rooftop Choir|Gang of Nine Lives',
      fl: 'Tough on the outside, purring on the inside.|They know every shortcut in the city.' },
    { id: 'box', name: 'Cardboard Box', ic: '📦', c: 1100, pps: 8, d: 'If it fits, it sits. And purrs.',
      ups: 'Double-Walled|Extra Flaps|Box Fort|Corrugated Luxury|Moving-Day Haul|Box Within a Box|Tesseract Box',
      fl: 'The toy cost forty dollars. The box was free.|Physics says it should not fit. The cat disagrees.' },
    { id: 'cafe', name: 'Cat Café', ic: '☕', c: 12000, pps: 47, d: 'Lattes, laps and a lot of purring.',
      ups: 'Foam Art Paws|Window Seats|Loyalty Cards|Tuna Latte|Late-Night Hours|Franchise Paws|Purr-istas Guild',
      fl: 'Your cat doesn\'t love you; it just likes your body heat.|Table service, but the table is a cat.' },
    { id: 'farm', name: 'Catnip Farm', ic: '🌿', c: 130000, pps: 260, d: 'Rows of catnip, harvested by very relaxed cats.',
      ups: 'Better Soil|Sun Lamps|Drip Irrigation|Greenhouse Domes|Hybrid Strains|Crop Circles|Catnip Ocean',
      fl: 'Organic, free-range, extremely sniffed.|The scarecrow is a cardboard dog. Nobody is fooled.' },
    { id: 'mill', name: 'Yarn Mill', ic: '🧶', c: 1.4e6, pps: 1400, d: 'Spins endless yarn to be unravelled.',
      ups: 'Faster Spindles|Wool Blend|Tangle Proofing|Rainbow Dyes|Steam Looms|Spool Cannons|Infinite Thread',
      fl: 'Every ball of yarn ends up under the couch.|Knitting is just yarn that has given up.' },
    { id: 'tree', name: 'Cat Tree Tower', ic: '🏰', c: 2e7, pps: 7800, d: 'A skyscraper of scratching posts.',
      ups: 'Sisal Wrap|Extra Platforms|Hammock Floors|Sky Bridge|Elevator Shaft|Penthouse Perch|Space Elevator Post',
      fl: 'The view from the top: other cats, below you.|Zoning laws do not apply to cats.' },
    { id: 'factory', name: 'Laser Factory', ic: '🏭', c: 3.3e8, pps: 44000, d: 'Mass-produces red dots on an industrial scale.',
      ups: 'Assembly Lines|Robot Arms|Night Shift Dots|Dot Compressors|Quantum Optics|Dot Cloud|The Red Sun',
      fl: 'Quality control: one cat, very focused.|Every dot is hand-inspected. By paw.' },
  ];
  const TIER_AT = [1, 5, 25, 50, 100, 150, 200], TIER_COST = [10, 50, 500, 5e4, 5e6, 5e8, 5e10];   /* cost = unit base cost × this */
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

  // ---- upgrades ----
  const UP = {}, UP_IDS = [];
  const addUp = (u) => { UP[u.id] = u; UP_IDS.push(u.id); };
  UNITS.forEach((U, i) => {
    const fl = U.fl.split('|');
    U.ups.split('|').forEach((name, j) => addUp({ id: `t${i}_${j}`, k: 'tier', u: i, at: TIER_AT[j], cost: U.c * TIER_COST[j], name, ic: U.ic, tag: ROMAN[j],
      eff: `${U.name}s are twice as efficient.`, req: `Own ${TIER_AT[j]} ${U.name}${TIER_AT[j] > 1 ? 's' : ''}`, fl: fl[j % fl.length] }));
  });
  [ // petting: mult = ×PpC, pct = +share of PpS (no buffs) added to every pet. req: pets (clicks) or pp (purrs from petting)
    { id: 'p0', name: 'Warm Hands', mult: 2, cost: 100, pets: 15, fl: 'Cold hands are a crime against cats.' },
    { id: 'p1', name: 'Soft Bristle Brush', mult: 2, cost: 500, pets: 100, fl: 'Brushing season never ends.' },
    { id: 'p2', name: 'Chin Scritch Technique', mult: 2, cost: 10000, pets: 400, fl: 'Under the chin. Never the belly. It is a trap.' },
    { id: 'p3', name: 'Feather Wand', pct: 0.01, cost: 50000, pp: 1000, fl: 'Wave it once and you own the cat\'s whole afternoon.' },
    { id: 'p4', name: 'Velvet Glove', pct: 0.01, cost: 5e6, pp: 1e5, fl: 'An iron fist would not get this many purrs.' },
    { id: 'p5', name: 'Motorized Brush', pct: 0.01, cost: 5e8, pp: 1e7, fl: 'Three speeds: gentle, firm and "do not stop".' },
    { id: 'p6', name: 'Silk Mitten', pct: 0.01, cost: 5e10, pp: 1e9, fl: 'Woven by silkworms who are also, somehow, cats.' },
    { id: 'p7', name: 'Heated Lap Blanket', pct: 0.01, cost: 5e11, pp: 1e10, fl: 'Warm knees guarantee forty minutes of hostage time.' },
    { id: 'p8', name: 'Purr-sonic Massager', pct: 0.01, cost: 5e12, pp: 1e11, fl: 'Tuned to the exact resonant frequency of a napping cat.' },
    { id: 'p9', name: 'Diamond Claw Glove', mult: 2, cost: 5e12, pets: 2500, fl: 'Scratch-proof, shed-proof, ridiculously sparkly.' },
    { id: 'p10', name: 'Royal Catnip Brush', pct: 0.01, cost: 5e13, pp: 1e12, fl: 'Every stroke smells faintly like Friday night.' },
    { id: 'p11', name: 'Astral Scratcher', pct: 0.02, cost: 5e14, pp: 1e13, fl: 'Reaches the spot behind the ears across three dimensions.' },
  ].forEach((u) => addUp({ ...u, k: 'pet', ic: u.pct ? '🪶' : '🖐️', eff: u.mult ? `Petting is twice as strong.` : `Each pet also gives +${u.pct * 100}% of your purrs per second.`,
    req: u.pets ? `Pet the cat ${u.pets} times` : `Earn ${u.pp} purrs by petting` }));
  [ // Thousand Paws: Laser Pointers and petting gain +0.1 per non-pointer unit, multiplied by 5 / 10 / 20
    { id: 'lp0', name: 'Thousand Paws', base: 0.1, cost: 1e5, at: 25, tag: '+🐾', fl: 'A thousand tiny paws, all chasing one dot.' },
    { id: 'lp1', name: 'Million Paws', mult: 5, prev: 'lp0', cost: 1e7, at: 50, tag: '×5', fl: 'The floor is now mostly laser beams.' },
    { id: 'lp2', name: 'Billion Paws', mult: 10, prev: 'lp1', cost: 5e8, at: 100, tag: '×10', fl: 'Satellites are starting to ask questions.' },
    { id: 'lp3', name: 'Trillion Paws', mult: 20, prev: 'lp2', cost: 2.5e10, at: 150, tag: '×20', fl: 'Even the red dots have red dots now.' },
  ].forEach((u) => addUp({ ...u, k: 'paws', ic: UNITS[0].ic,
    eff: u.base ? `Laser Pointers and petting gain +${u.base} base purrs per non-pointer unit owned.` : `Thousand Paws bonus is ${u.mult}× stronger.`,
    req: `Own ${u.at} ${UNITS[0].name}s` }));
  [ // Breed Specializations: 15 Alley Cats + 1 target unit -> ×2 Alley Cats and +1% target unit per div Alley Cats
    { id: 'b2', u: 2, div: 1, cost: 55000, name: 'Fold-Ear Packers', fl: 'Round ears, square boxes, impeccable packing tape.' },
    { id: 'b3', u: 3, div: 2, cost: 6e5, name: 'Siamese Baristas', fl: 'They judge your espresso order before you even sit down.' },
    { id: 'b4', u: 4, div: 3, cost: 6.5e6, name: 'Tabby Botanists', fl: 'Strictly peer-reviewed catnip cultivation.' },
    { id: 'b5', u: 5, div: 4, cost: 7e7, name: 'Persian Weavers', fl: 'Half the yarn is spun; the other half is shed.' },
    { id: 'b6', u: 6, div: 5, cost: 1e9, name: 'Maine Coon Carpenters', fl: 'Measure twice, nap on the blueprints, saw once.' },
    { id: 'b7', u: 7, div: 6, cost: 1.65e10, name: 'Sphynx Engineers', fl: 'Zero fur to block the laser lenses.' },
  ].forEach((u) => addUp({ ...u, k: 'breed', ic: UNITS[u.u].ic, tag: UNITS[1].ic,
    eff: `Alley Cats are twice as efficient; ${UNITS[u.u].name}s gain +1% per ${u.div === 1 ? 'Alley Cat' : u.div + ' Alley Cats'}.`,
    req: `Own 15 Alley Cats and 1 ${UNITS[u.u].name}` }));
  [ // Synergies Vol I (15 of each) & Vol II (75 of each): unit a +5% per b, unit b +0.1% per a
    { id: 's0', a: 1, b: 3, at: 15, vol: 1, cost: 6e5, name: 'Stray Baristas', fl: 'Alley Cats keep the patio warm; baristas slip them leftover cream.' },
    { id: 's1', a: 2, b: 5, at: 15, vol: 1, cost: 7e7, name: 'Crinkle Shipping', fl: 'Every box ships packed in fresh yarn scraps.' },
    { id: 's2', a: 4, b: 6, at: 15, vol: 1, cost: 1e9, name: 'Canopy Harvest', fl: 'Sunlit catnip grown right on the upper balconies.' },
    { id: 's3', a: 0, b: 7, at: 15, vol: 1, cost: 1.6e10, name: 'Optical Loop', fl: 'Pocket pointers feed target data straight back to the factory.' },
    { id: 's4', a: 0, b: 3, at: 75, vol: 2, cost: 6e9, name: 'Tabletop Chasers', fl: 'Nothing sells lattes faster than a dot skittering across the tables.' },
    { id: 's5', a: 1, b: 4, at: 75, vol: 2, cost: 6.5e10, name: 'Feral Gardeners', fl: 'Guarding the catnip beds is serious night-shift work.' },
    { id: 's6', a: 2, b: 6, at: 75, vol: 2, cost: 5e12, name: 'Cardboard Penthouse', fl: 'The finest luxury condo on the top perch is still a shipping box.' },
    { id: 's7', a: 5, b: 7, at: 75, vol: 2, cost: 5e13, name: 'Fiber Optics', fl: 'Glowing yarn carries laser pulses straight through the mill.' },
  ].forEach((u) => addUp({ ...u, k: 'syn', ap: 0.05, bp: 0.001, ic: UNITS[u.a].ic, tag: UNITS[u.b].ic,
    eff: `${UNITS[u.a].name}s gain +5% per ${UNITS[u.b].name}; ${UNITS[u.b].name}s gain +0.1% per ${UNITS[u.a].name}.`,
    req: `Own ${u.at} ${UNITS[u.a].name}s and ${u.at} ${UNITS[u.b].name}s` }));
  [ // treats: ×(1 + pct) to all production. req: purrs earned in total
    { id: 'g0', name: 'Tuna Flakes', pct: 0.05, cost: 1e5, e: 5e4, fl: 'A sprinkle on top. Purr output: noticeably smug.' },
    { id: 'g1', name: 'Salmon Pâté', pct: 0.05, cost: 1e7, e: 5e6, fl: 'Served on fine china. Licked off in 3 seconds.' },
    { id: 'g2', name: 'Caviar Crunchies', pct: 0.1, cost: 1e9, e: 5e8, fl: 'Rich cats eat rich snacks.' },
    { id: 'g3', name: 'Golden Kibble', pct: 0.1, cost: 1e11, e: 5e10, fl: 'Tastes exactly like normal kibble, but shinier.' },
  ].forEach((u) => addUp({ ...u, k: 'glob', ic: '🐟', eff: `Purr production +${u.pct * 100}%.`, req: `Earn ${u.e} purrs in total` }));
  [ // Yarn Balls: ×(1 + Affection · f); unlocked by achievements (Affection = 4% each)
    { id: 'y0', name: 'Red Yarn Ball', f: 0.5, cost: 9000, ach: 3, fl: 'The first of many. Mostly unravelled already.' },
    { id: 'y1', name: 'Blue Yarn Ball', f: 0.5, cost: 9e5, ach: 7, fl: 'Blue is the colour of serious purring.' },
    { id: 'y2', name: 'Green Yarn Ball', f: 0.75, cost: 9e7, ach: 12, fl: 'Made from 100% recycled sweaters.' },
    { id: 'y3', name: 'Golden Yarn Ball', f: 1, cost: 9e9, ach: 18, fl: 'Spun by a cat who once touched the sun.' },
    { id: 'y4', name: 'Cosmic Yarn Ball', f: 1, cost: 9e11, ach: 25, fl: 'Unwinds into a small galaxy.' },
  ].forEach((u) => addUp({ ...u, k: 'yarn', ic: '🧶', eff: `Purr production ×(1 + Affection × ${u.f}).`, req: `Unlock ${u.ach} achievements` }));

  // ---- achievements (each +4% Affection) ----
  const ACH = [], ACH_BY = {};
  const addA = (a) => { ACH.push(a); ACH_BY[a.id] = a; };
  UNITS.forEach((U, i) => [[1, 'First'], [50, 'A pride of'], [100, 'A century of']].forEach(([n, w]) =>
    addA({ id: `o${i}_${n}`, ic: U.ic, name: n === 1 ? `First ${U.name}` : `${w} ${U.name}s`, d: `Own ${n} ${U.name}${n > 1 ? 's' : ''}`, ok: (r) => cnt(r, i) >= n })));
  [[1e3, 'Warm Fuzzies'], [1e5, 'Purr Machine'], [1e7, 'Rumble in the Living Room'], [1e9, 'Seismic Purring'], [1e11, 'Tectonic Purrs'], [1e13, 'The Purr Heard Round the World']]
    .forEach(([n, name]) => addA({ id: `e${n}`, ic: '💗', name, d: `Earn ${n} purrs in total`, ok: (r) => r.e >= n }));
  [[100, 'Pet Lover'], [1000, 'Professional Petter'], [10000, 'Hand of Purr']].forEach(([n, name]) => addA({ id: `c${n}`, ic: '🖐️', name, d: `Pet the cat ${n} times`, ok: (r) => r.pets >= n }));
  [[10, 'Gentle Hum'], [1000, 'Steady Rumble'], [1e5, 'Purr Engine'], [1e7, 'Purr Reactor']].forEach(([n, name]) => addA({ id: `s${n}`, ic: '⏱️', name, d: `Reach ${n} purrs per second (without buffs)`, ok: (r) => basePps(r) >= n }));
  [[1, 'Dot Spotter'], [7, 'Dot Chaser'], [27, 'Dot Hunter']].forEach(([n, name]) => addA({ id: `d${n}`, ic: '✨', name, d: `Catch ${n} Golden Laser Dot${n > 1 ? 's' : ''}`, ok: (r) => r.gd >= n }));
  [[100, 'Crazy Cat Person'], [400, 'Cat Sanctuary']].forEach(([n, name]) => addA({ id: `n${n}`, ic: '🏠', name, d: `Own ${n} units in total`, ok: (r) => units(r) >= n }));
  addA({ id: 'paws1', ic: '🔴', name: 'Thousand Paws', d: 'Unlock the Thousand Paws upgrade', ok: (r) => has(r, 'lp0') });
  addA({ id: 'breed1', ic: '🐈', name: 'Pedigree Purrs', d: 'Unlock a Breed Specialization', ok: (r) => r.u.some((id) => UP[id] && UP[id].k === 'breed') });
  addA({ id: 'breed6', ic: '👑', name: 'United Felines', d: 'Unlock all 6 Breed Specializations', ok: (r) => r.u.filter((id) => UP[id] && UP[id].k === 'breed').length >= 6 });
  addA({ id: 'syn1', ic: '🤝', name: 'Teamwork Makes the Purr Work', d: 'Unlock a Synergy upgrade', ok: (r) => r.u.some((id) => UP[id] && UP[id].k === 'syn') });
  addA({ id: 'syn4', ic: '🔗', name: 'Purr Network', d: 'Unlock 4 Synergy upgrades', ok: (r) => r.u.filter((id) => UP[id] && UP[id].k === 'syn').length >= 4 });

  // ---- engine ----
  const newPurr = (now = 0) => ({ b: 0, e: 0, n: [], u: [], a: [], pets: 0, pp: 0, gd: 0, bf: [], t: now, aw: 0 });
  const cnt = (r, i) => r.n[i] || 0;
  const units = (r) => r.n.reduce((s, x) => s + (x || 0), 0);
  const has = (r, id) => r.u.includes(id);
  const affection = (r) => r.a.length * AFF_PER_ACH;
  const unitCost = (i, n) => Math.ceil(UNITS[i].c * Math.pow(GROWTH, n));
  function bulkCost(i, n, k) { let s = 0; for (let j = 0; j < k; j++) s += unitCost(i, n + j); return s; }
  function sellValue(i, n, k) { let s = 0; k = Math.min(k, n); for (let j = 1; j <= k; j++) s += Math.floor(unitCost(i, n - j) * SELL); return s; }
  function pawsBonus(r) {
    if (!has(r, 'lp0')) return 0;
    const nonPtr = units(r) - cnt(r, 0);
    if (nonPtr <= 0) return 0;
    let per = 0.1;
    for (const id of r.u) { const U = UP[id]; if (U && U.k === 'paws' && U.mult) per *= U.mult; }
    return per * nonPtr;
  }
  function unitMult(r, i) {
    let m = 1;
    for (const id of r.u) {
      const U = UP[id]; if (!U) continue;
      if (U.k === 'tier' && U.u === i) m *= 2;
      else if (U.k === 'breed') {
        if (i === 1) m *= 2;
        if (U.u === i) m *= 1 + 0.01 * cnt(r, 1) / U.div;
      } else if (U.k === 'syn') {
        if (U.a === i) m *= 1 + U.ap * cnt(r, U.b);
        if (U.b === i) m *= 1 + U.bp * cnt(r, U.a);
      }
    }
    return m;
  }
  function globalMult(r) {
    let m = 1; const aff = affection(r);
    for (const id of r.u) { const U = UP[id]; if (!U) continue; if (U.k === 'glob') m *= 1 + U.pct; else if (U.k === 'yarn') m *= 1 + aff * U.f; }
    return m;
  }
  const prestigeMult = () => 1, totemMult = () => 1;   /* S3 (Nine-Lives Ascension) and the Bastet Shrine */
  const unitBase = (r, i) => UNITS[i].pps + (i === 0 ? pawsBonus(r) : 0);
  const unitEachPps = (r, i) => unitBase(r, i) * unitMult(r, i) * globalMult(r) * prestigeMult(r) * totemMult(r);
  const unitPps = (r, i) => cnt(r, i) * unitEachPps(r, i);
  function basePps(r) { let s = 0; for (let i = 0; i < UNITS.length; i++) s += cnt(r, i) * unitBase(r, i) * unitMult(r, i); return s * globalMult(r) * prestigeMult(r) * totemMult(r); }
  function buffMult(r, now, k) { let m = 1; for (const [id, until] of r.bf) if (until > now && BUFFS[id] && BUFFS[id].k === k) m *= BUFFS[id].m; return m; }
  const pps = (r, now) => basePps(r) * buffMult(r, now, 'pps');
  function ppc(r, now) {
    let flat = pawsBonus(r), pct = 0, mult = 1;
    for (const id of r.u) { const U = UP[id]; if (!U || U.k !== 'pet') continue; if (U.mult) mult *= U.mult; if (U.pct) pct += U.pct; if (U.flat) flat += U.flat; }
    return (1 + flat + basePps(r) * pct) * mult * buffMult(r, now, 'pps') * buffMult(r, now, 'ppc');
  }
  // purrs made between t0 and t1 (ms) at `rate` (1 online, the tower's offline rate away), split where buffs end
  function earnBetween(r, t0, t1, rate = 1) {
    if (!(t1 > t0)) return 0;
    const base = basePps(r), cuts = [t0, ...r.bf.map((b) => b[1]).filter((u) => u > t0 && u < t1).sort((a, b) => a - b), t1];
    let g = 0; for (let j = 0; j < cuts.length - 1; j++) g += base * buffMult(r, cuts[j], 'pps') * (cuts[j + 1] - cuts[j]) / 1000;
    return g * rate;
  }
  function settle(r, now, rate = 1) {
    if (!(now > r.t)) return 0;
    const g = earnBetween(r, r.t, now, rate); r.b += g; r.e += g; r.t = now;
    if (r.bf.length) r.bf = r.bf.filter((b) => b[1] > now);
    return g;
  }
  function available(r, id) {
    const U = UP[id]; if (!U || has(r, id)) return false;
    if (U.k === 'tier') return cnt(r, U.u) >= U.at;
    if (U.k === 'pet') return U.pets ? r.pets >= U.pets : r.pp >= U.pp;
    if (U.k === 'paws') return cnt(r, 0) >= U.at && (!U.prev || has(r, U.prev));
    if (U.k === 'breed') return cnt(r, 1) >= 15 && cnt(r, U.u) >= 1;
    if (U.k === 'syn') return cnt(r, U.a) >= U.at && cnt(r, U.b) >= U.at;
    if (U.k === 'glob') return r.e >= U.e;
    if (U.k === 'yarn') return r.a.length >= U.ach;
    return false;
  }
  const crate = (r) => UP_IDS.filter((id) => available(r, id)).sort((a, b) => UP[a].cost - UP[b].cost);
  // visibility fog: units 0..revealed are shown, revealed+1 is a ??? silhouette with its price, the rest are hidden
  function revealed(r) { let v = 0; for (let i = 0; i < UNITS.length; i++) if (cnt(r, i) > 0 || r.e >= UNITS[i].c) v = i; return v; }
  function newAch(r) { const out = []; for (const A of ACH) if (!r.a.includes(A.id) && A.ok(r)) { r.a.push(A.id); out.push(A.id); } return out; }
  function addBuff(r, id, now) { const B = BUFFS[id], until = now + B.ms, b = r.bf.find((x) => x[0] === id); if (b) b[1] = Math.max(b[1], until); else r.bf.push([id, until]); }
  function rollGold(rnd) { let x = rnd(); for (const [id, w] of GOLD.roll) { if ((x -= w) < 0) return id; } return GOLD.roll[0][0]; }
  const luckyGain = (r, now) => Math.min(r.b * GOLD.lucky.bank, pps(r, now) * GOLD.lucky.secs) + GOLD.lucky.plus;
  const goldGap = (rnd) => GOLD.min + rnd() * (GOLD.max - GOLD.min);

  return { GROWTH, SELL, MAX_TIERS, AFF_PER_ACH, PET_RATE, PET_BURST, GOLD, BUFFS, UNITS, TIER_AT, TIER_COST, UP, UP_IDS, ACH, ACH_BY,
    newPurr, cnt, units, has, affection, unitCost, bulkCost, sellValue, pawsBonus, unitMult, globalMult, prestigeMult, totemMult, unitEachPps, unitPps, basePps, buffMult,
    pps, ppc, earnBetween, settle, available, crate, revealed, newAch, addBuff, rollGold, luckyGain, goldGap };
});
