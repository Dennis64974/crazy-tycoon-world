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
//   S3: er earned this run · pl prestige levels claimed · gh Golden Hairballs (unspent) · asc ascensions · at[] Astral Cat Tree nodes ·
//   sl[] upgrade ids kept through ascensions (permanent slots) · aura Bastet Shrine aura id ('' none)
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
    // S6 (claude-k): units 9-20
    { id: 'rocket', name: 'Catnip Rocket', ic: '🚀', c: 5.1e9, pps: 260000, d: 'Ships catnip to cats on other planets.',
      ups: 'Fin Polish|Booster Bags|Zero-G Litter|Orbital Scratching|Warp Whiskers|Comet Hitchhike|Interstellar Nap',
      fl: 'One small step for a cat, one giant nap for catkind.|Houston, the cat is on the control panel again.' },
    { id: 'alchemy', name: 'Purr-chemy Lab', ic: '⚗️', c: 7.5e10, pps: 1.6e6, d: 'Turns tin cans into golden purrs.',
      ups: 'Bubbling Flasks|Catnip Tincture|Philosopher\'s Fish|Mercury Mice|Transmutation Tray|Elixir of Naps|The Great Work',
      fl: 'Lead in, gold out, fur everywhere.|The formula is just "more catnip".' },
    { id: 'portal', name: 'Litter Portal', ic: '🌀', c: 1e12, pps: 1e7, d: 'A litter box that opens onto the Purr Dimension.',
      ups: 'Clumping Rifts|Scented Vortex|Self-Cleaning Gate|Twin Dimensions|Pocket Universe|Event Horizon Lid|The Endless Box',
      fl: 'Do not ask where it all goes.|Something on the other side is also purring.' },
    { id: 'tabby', name: 'Time-Traveling Tabby', ic: '⏳', c: 1.4e13, pps: 6.5e7, d: 'Brings back purrs from before you were born.',
      ups: 'Pocket Watch Collar|Paradox Paws|Yesterday\'s Lap|Dinosaur Naps|Future Kibble|Loop Purring|The End of Time',
      fl: 'It knocked that glass off the table in 1873, 1952 and tomorrow.|Always early for dinner. Always.' },
    { id: 'antiyarn', name: 'Antimatter Yarn', ic: '⚛️', c: 1.7e14, pps: 4.3e8, d: 'Yarn that unravels into pure energy.',
      ups: 'Containment Basket|Negative Knots|Quark Tangles|Positron Pompoms|Higgs Hairball|Dark Wool|Big Bang Ball',
      fl: 'Do not let the cat play with it. The cat plays with it.|E = mc² + one very excited cat.' },
    { id: 'prism', name: 'Prism Laser', ic: '🔺', c: 2.1e15, pps: 2.9e9, d: 'Splits sunlight into a thousand red dots.',
      ups: 'Clear Crystal|Rainbow Edges|Sunbeam Focus|Double Refraction|Spectral Sweep|Aurora Mode|Light Itself',
      fl: 'Every sunbeam is now a toy.|The cats are chasing colours that do not have names.' },
    { id: 'shrine', name: 'Lucky Cat Shrine', ic: '🧧', c: 2.6e16, pps: 2.1e10, d: 'Beckoning paws that wave in good fortune.',
      ups: 'Golden Paint|Waving Motor|Coin Bells|Fortune Scrolls|Seven Lucky Whiskers|Endless Wave|Luck Incarnate',
      fl: 'It waves at customers. It waves at luck. It waves at nothing.|Batteries not included, luck included.' },
    { id: 'fractal', name: 'Fractal Fur Engine', ic: '❄️', c: 3.1e17, pps: 1.5e11, d: 'Fur that is made of smaller cats, all purring.',
      ups: 'Self-Similar Tufts|Recursive Whiskers|Mandelbrot Mittens|Infinite Fluff|Koch Curl|Julia Purrs|Cats All The Way Down',
      fl: 'Zoom in: cats. Zoom in again: still cats.|The shedding never ends because it never began.' },
    { id: 'console', name: 'Cat Console', ic: '💻', c: 7.1e19, pps: 1.1e12, d: 'A cat walked across the keyboard and wrote perfect code.',
      ups: 'Keyboard Warmth|Mouse Driver|Paw Compiler|Laptop Lounging|Recursive Meow()|Quantum Debugger|while(true) purr()',
      fl: 'asdfghjkl;;;;;;;;; (it compiles).|Every bug is a feature if the cat sits on it.' },
    { id: 'purrverse', name: 'Purr-iverse', ic: '🌌', c: 1.2e22, pps: 8.3e12, d: 'Whole universes full of cats, all purring at you.',
      ups: 'Parallel Laps|Multiverse Kibble|Cosmic Catnip|Galactic Grooming|Universal Box|Infinite Litter|Every Cat Ever',
      fl: 'In one of them, you are the cat.|Each universe has exactly one dog. It is very confused.' },
    { id: 'cortex', name: 'Cortex Kitty', ic: '🧠', c: 1.9e24, pps: 6.4e13, d: 'A giant thinking cat that dreams in purrs.',
      ups: 'Neural Whiskers|Synaptic Naps|Thought Biscuits|Dream Kneading|Lucid Purring|Hive Meow-ind|The Purring Mind',
      fl: 'It is thinking about you. Mostly about dinner.|Big brain, bigger naps.' },
    { id: 'singularity', name: 'Feline Singularity', ic: '🕳️', c: 5.4e26, pps: 5.1e14, d: 'All cats, everywhere, at once. Purring.',
      ups: 'Gravity Well Bed|Accretion Fluff|Event Horizon Purr|Spaghettified Tail|Hawking Hairballs|White Hole Kibble|One True Cat',
      fl: 'Nothing escapes it. Especially not your lap.|At the centre of everything there is a cat.' },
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
  [ // Thousand Paws (B38 smoothed curve): +0.1 per non-pointer unit, multiplied by 4 / 5 / 5 / 5
    { id: 'lp0', name: 'Thousand Paws', base: 0.1, cost: 1e5, at: 25, tag: '+🐾', fl: 'A thousand tiny paws, all chasing one dot.' },
    { id: 'lp1', name: 'Million Paws', mult: 4, prev: 'lp0', cost: 1e7, at: 50, tag: '×4', fl: 'The floor is now mostly laser beams.' },
    { id: 'lp2', name: 'Billion Paws', mult: 5, prev: 'lp1', cost: 1e9, at: 100, tag: '×5', fl: 'Satellites are starting to ask questions.' },
    { id: 'lp3', name: 'Trillion Paws', mult: 5, prev: 'lp2', cost: 1e11, at: 150, tag: '×5', fl: 'Even the red dots have red dots now.' },
    { id: 'lp4', name: 'Quadrillion Paws', mult: 5, prev: 'lp3', cost: 5e12, at: 200, tag: '×5', fl: 'The entire galaxy is chasing one dot.' },
  ].forEach((u) => addUp({ ...u, k: 'paws', ic: UNITS[0].ic,
    eff: u.base ? `Laser Pointers and petting gain +${u.base} base purrs per non-pointer unit owned.` : `Thousand Paws bonus is ${u.mult}× stronger.`,
    req: `Own ${u.at} ${UNITS[0].name}s` }));
  [ // Breed Specializations: 15 Alley Cats + 1 target unit -> ×2 Alley Cats and +1% target unit per div Alley Cats
    { id: 'b2', u: 2, div: 1, cost: 55000, name: 'Fold-Ear Packers', fl: 'Round ears, square boxes, impeccable packing tape.' },
    { id: 'b3', u: 3, div: 2, cost: 6e5, name: 'Siamese Baristas', fl: 'They judge your espresso order before you even sit down.' },
    { id: 'b4', u: 4, div: 3, cost: 6.5e6, name: 'Tabby Botanists', fl: 'Strictly peer-reviewed catnip cultivation.' },
    { id: 'b5', u: 5, div: 4, cost: 7e7, name: 'Persian Weavers', fl: 'Half the yarn is spun; the other half is shed.' },
    { id: 'b6', u: 6, div: 5, cost: 1e9, name: 'Maine Coon Carpenters', fl: 'Measure twice, nap on the blueprints, saw once.' },
    { id: 'b7', u: 7, div: 8, cost: 5e10, name: 'Sphynx Engineers', fl: 'Zero fur to block the laser lenses.' },
  ].forEach((u) => addUp({ ...u, k: 'breed', ic: UNITS[u.u].ic, tag: UNITS[1].ic,
    eff: `Alley Cats are twice as efficient; ${UNITS[u.u].name}s gain +1% per ${u.div === 1 ? 'Alley Cat' : u.div + ' Alley Cats'}.`,
    req: `Own 15 Alley Cats and 1 ${UNITS[u.u].name}` }));
  [ // Synergies Vol I (15 of each) & Vol II (75 of each): unit a +ap per b, unit b +0.1% per a
    { id: 's0', a: 1, b: 3, at: 15, vol: 1, cost: 6e5, name: 'Stray Baristas', fl: 'Alley Cats keep the patio warm; baristas slip them leftover cream.' },
    { id: 's1', a: 2, b: 5, at: 15, vol: 1, cost: 7e7, name: 'Crinkle Shipping', fl: 'Every box ships packed in fresh yarn scraps.' },
    { id: 's2', a: 4, b: 6, at: 15, vol: 1, cost: 1e9, name: 'Canopy Harvest', fl: 'Sunlit catnip grown right on the upper balconies.' },
    { id: 's3', a: 0, b: 7, at: 15, vol: 1, cost: 1.6e10, name: 'Optical Loop', fl: 'Pocket pointers feed target data straight back to the factory.' },
    { id: 's4', a: 0, b: 3, at: 75, vol: 2, cost: 6e9, name: 'Tabletop Chasers', fl: 'Nothing sells lattes faster than a dot skittering across the tables.' },
    { id: 's5', a: 1, b: 4, at: 75, vol: 2, ap: 0.02, cost: 2.5e11, name: 'Feral Gardeners', fl: 'Guarding the catnip beds is serious night-shift work.' },
    { id: 's6', a: 2, b: 6, at: 75, vol: 2, cost: 5e12, name: 'Cardboard Penthouse', fl: 'The finest luxury condo on the top perch is still a shipping box.' },
    { id: 's7', a: 5, b: 7, at: 75, vol: 2, cost: 5e13, name: 'Fiber Optics', fl: 'Glowing yarn carries laser pulses straight through the mill.' },
  ].forEach((u) => { const ap = u.ap ?? 0.05, bp = u.bp ?? 0.001; addUp({ ...u, k: 'syn', ap, bp, ic: UNITS[u.a].ic, tag: UNITS[u.b].ic,
    eff: `${UNITS[u.a].name}s gain +${Math.round(ap * 1000) / 10}% per ${UNITS[u.b].name}; ${UNITS[u.b].name}s gain +${Math.round(bp * 1000) / 10}% per ${UNITS[u.a].name}.`,
    req: `Own ${u.at} ${UNITS[u.a].name}s and ${u.at} ${UNITS[u.b].name}s` }); });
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
  [[1, 'Second Life'], [3, 'Third Time Lucky'], [9, 'All Nine Lives']].forEach(([n, name]) => addA({ id: `asc${n}`, ic: '🌟', name, d: `Ascend ${n} time${n > 1 ? 's' : ''}`, ok: (r) => (r.asc || 0) >= n }));
  addA({ id: 'lab1', ic: '🔬', name: 'Mad Cat-entist', d: 'Research something in the Feline Research Lab', ok: (r) => has(r, 'rs0') });
  addA({ id: 'lab7', ic: '🧪', name: 'Nine-Lives Pact', d: 'Finish all 7 research steps', ok: (r) => has(r, 'rs6') });
  [[1, 'Hairball Popper'], [50, 'Gremlin Wrangler']].forEach(([n, name]) => addA({ id: `gr${n}`, ic: '🟤', name, d: `Pop ${n} Hairball Gremlin${n > 1 ? 's' : ''}`, ok: (r) => (r.grp || 0) >= n }));
  addA({ id: 'red1', ic: '🔴', name: 'Seeing Red', d: 'Catch a Red Laser Dot', ok: (r) => (r.rd || 0) >= 1 });
  addA({ id: 'lv1', ic: '🥫', name: 'Can Opener', d: 'Level up a unit with Golden Tuna Cans', ok: (r) => (r.lv || []).some((x) => x > 0) });
  addA({ id: 'lv10', ic: '🥫', name: 'Tuna Tycoon', d: 'Reach unit level 10', ok: (r) => (r.lv || []).some((x) => x >= 10) });
  addA({ id: 'cast10', ic: '📖', name: 'Apprentice Meow-gician', d: 'Cast 10 spells', ok: (r) => (r.sbc || 0) >= 10 });
  addA({ id: 'god3', ic: '⛩️', name: 'Full Litterbox', d: 'Fill all 3 Pantheon slots', ok: (r) => (r.pa || []).every(Boolean) });
  addA({ id: 'hv10', ic: '🪴', name: 'Green Paws', d: 'Harvest 10 ripe plants', ok: (r) => (r.hv || 0) >= 10 });
  addA({ id: 'gseed', ic: '🌟', name: 'Golden Thumb', d: 'Discover Golden Catnip', ok: (r) => hasSeed(r, 'gold') });
  addA({ id: 'gseed10', ic: '🌿', name: 'Master Botanist', d: 'Discover 10 Catnip Garden species', ok: (r) => seedCount(r) >= 10 });
  addA({ id: 'gseed34', ic: '🌺', name: 'Catnip Encyclopedia', d: 'Discover all 34 Catnip Garden species', ok: (r) => seedCount(r) >= 34 });
  addA({ id: 'mk10', ic: '🐟', name: 'Fishmonger', d: 'Sell fish on the Meow-ket 10 times', ok: (r) => (r.mks || 0) >= 10 });
  addA({ id: 'cone1', ic: '🦺', name: 'Ashamed but Calm', d: 'Put on the Cone of Shame', ok: (r) => has(r, 'cone') });
  [[10, 'Starry-Eyed'], [100, 'Constellation Cat']].forEach(([n, name]) => addA({ id: `pl${n}`, ic: '🌌', name, d: `Reach prestige level ${n}`, ok: (r) => (r.pl || 0) >= n }));

  // ---- S3 Nine-Lives Ascension (claude-k): prestige level = floor(cbrt(all-time purrs / PRESTIGE_DIV)) ----
  // Ascending resets the run (bank, units, upgrades, buffs) and gives 1 Golden Hairball per new level; achievements, pets and
  // the tree stay. prestigeMult = 1 + level × 1% × potency (potency from the tree, up to 100%). Generic: any mode can reuse
  // ASTRAL-style nodes {cost, req[], x, y, effect fields}.
  const PRESTIGE_DIV = 1e12;
  const ASTRAL = {};
  [ // x 0..6, y 0..4 = place in the constellation; req = nodes needed first
    { id: 'a0', name: 'Ninth Life', ic: '🌟', cost: 1, req: [], x: 3, y: 0, pot: 0.1, d: 'Unlocks 10% of your prestige potential (+1% purrs per level × potency).' },
    { id: 'a1', name: 'Whisker Memory', ic: '✨', cost: 3, req: ['a0'], x: 3, y: 1, pot: 0.15, d: '+15% prestige potency.' },
    { id: 'a2', name: 'Starlit Fur', ic: '🌠', cost: 27, req: ['a1'], x: 3, y: 2, pot: 0.25, d: '+25% prestige potency.' },
    { id: 'a3', name: 'Comet Tail', ic: '☄️', cost: 243, req: ['a2'], x: 3, y: 3, pot: 0.25, d: '+25% prestige potency.' },
    { id: 'a4', name: 'Eternal Purr', ic: '🌌', cost: 2187, req: ['a3'], x: 3, y: 4, pot: 0.25, d: '+25% prestige potency (100% in total).' },
    { id: 's1', name: 'Keepsake Box', ic: '🎁', cost: 5, req: ['a0'], x: 1, y: 1, slot: 1, d: 'One permanent upgrade slot: the upgrade you put in it stays through every ascension.' },
    { id: 's2', name: 'Keepsake Chest', ic: '🧰', cost: 50, req: ['s1'], x: 0, y: 2, slot: 1, d: 'A second permanent upgrade slot.' },
    { id: 's3', name: 'Keepsake Vault', ic: '🏛️', cost: 500, req: ['s2'], x: 0, y: 3, slot: 1, d: 'A third permanent upgrade slot.' },
    { id: 'k1', name: 'Kitten Starter Kit', ic: '🧺', cost: 15, req: ['s1'], x: 1, y: 2, kit: 1, d: 'Start every run with 10 Laser Pointers and 5 Alley Cats.' },
    { id: 'm1', name: 'Organized Scratching Post', ic: '🗂️', cost: 9, req: ['a0'], x: 2, y: 1, buyall: 1, d: 'Adds a Buy All button to the upgrade crate.' },
    { id: 'b1', name: 'Bastet Shrine', ic: '🐈‍⬛', cost: 9, req: ['a1'], x: 2, y: 2, aura: 1, d: 'Bastet the Eternal Kitten grants one aura of your choice.' },
    { id: 'g1', name: 'Lucky Whiskers', ic: '🍀', cost: 7, req: ['a1'], x: 4, y: 2, gold: 0.05, d: 'Golden Laser Dots appear 5% more often and stay 5% longer.' },
    { id: 'g2', name: 'Golden Whiskers', ic: '💫', cost: 77, req: ['g1'], x: 5, y: 3, gold: 0.05, d: 'Golden Laser Dots appear 5% more often and stay 5% longer.' },
    { id: 'o1', name: 'Dreaming Cats', ic: '💤', cost: 3, req: ['a0'], x: 5, y: 1, off: 0.1, d: 'Purr Tycoon earns +10% of full speed while you are away.' },
    { id: 'o2', name: 'Lucid Dreams', ic: '🌙', cost: 30, req: ['o1'], x: 6, y: 2, off: 0.25, d: 'Away production +25% of full speed.' },
    { id: 'o3', name: 'Endless Nap', ic: '🛌', cost: 300, req: ['o2'], x: 6, y: 3, off: 0.25, d: 'Away production +25% of full speed.' },
    { id: 'c1', name: 'Calendar Scratcher', ic: '📅', cost: 77, req: ['g1'], x: 4, y: 3, d: 'Start a season (Christmas, Spooky, Bunny Ears, Valentine) for 24 hours: seasonal treats drop from dots.' },
    { id: 'f1', name: 'Fortune Whiskers', ic: '🔮', cost: 77, req: ['o1'], x: 6, y: 1, d: 'Now and then a green Fortune appears in the news ticker: tap it for a permanent +7%.' },
    { id: 'q1', name: 'Quick Study', ic: '🔬', cost: 33, req: ['a2'], x: 2, y: 3, d: 'Research in the Feline Research Lab takes 3 minutes instead of 30.' },
  ].forEach((n) => { ASTRAL[n.id] = n; });
  const AURAS = {
    plenty: { name: 'Purr of Plenty', ic: '🍲', d: 'Purr production +10%.' },
    cream: { name: 'Bowl of Cream', ic: '🥛', d: 'Affection is 10% stronger (Yarn Balls).' },
    paw: { name: 'Mighty Paw', ic: '🐾', d: 'Petting ×1.5.' },
    gild: { name: 'Gilded Gaze', ic: '👁️', d: 'Golden Laser Dots appear 10% more often.' },
  };
  const hasN = (r, id) => !!(r.at && r.at.includes(id));
  const nodeSum = (r, k) => (r.at || []).reduce((s, id) => s + ((ASTRAL[id] && ASTRAL[id][k]) || 0), 0);
  const levelOf = (e) => Math.floor(Math.cbrt(Math.max(0, e) / PRESTIGE_DIV) + 1e-9);
  const levelAt = (L) => L * L * L * PRESTIGE_DIV;   /* all-time purrs needed for level L */
  const pendingLv = (r) => Math.max(0, levelOf(r.e) - (r.pl || 0));
  const potency = (r) => Math.min(1, nodeSum(r, 'pot'));
  const slotCount = (r) => nodeSum(r, 'slot');
  const offBonus = (r) => nodeSum(r, 'off');
  const goldBoost = (r) => nodeSum(r, 'gold') + (r.aura === 'gild' ? 0.1 : 0) + W3(godW(r, 'cream'), 0.1, 0.06, 0.03) - W3(godW(r, 'thrift'), 0.1, 0.06, 0.03) + gardenBonus(r, 'gold');   /* dots: gap ÷ (1+x), life × (1 + tree part) */
  const canNode = (r, id) => { const N = ASTRAL[id]; return !!N && !hasN(r, id) && N.req.every((q) => hasN(r, q)); };
  function ascend(r, now) {   // returns the levels gained (0 = nothing happened)
    if (r.gr && r.gr.length) { for (const x of r.gr) r.e += x * GREM.back; r.gr = []; }   /* S4: gremlins pop on ascension */
    const g = pendingLv(r); if (g < 1) return 0;
    r.rt = 0; r.sp = 0; r.spn = 0;
    r.pl = (r.pl || 0) + g; r.gh = (r.gh || 0) + g; r.asc = (r.asc || 0) + 1;
    r.b = 0; r.er = 0; r.bf = []; r.t = now;
    r.sl = (r.sl || []).slice(0, slotCount(r)); r.u = r.sl.filter((id) => id && UP[id]);
    r.n = hasN(r, 'k1') ? [10, 5] : [];
    return g;
  }

  // ---- S4 Research Lab + Catpocalypse (claude-k) ----
  // Research: kind 'res', one at a time (each needs the one before and the lab timer r.rt), opened by owning all 6 Breed
  // Specializations. The 3 Pact steps raise the Catpocalypse stage (1..3): Red Laser Dots replace stage/3 of golden dots and
  // Hairball Gremlins latch on (max GREM.max). Each gremlin eats GREM.eat of production; its stomach grows by eat × gremlins ×
  // production (so n gremlins drain n·5% but digest n²·5%), and popping returns GREM.back × the stomach. Catnip Spray pacifies
  // for SPRAY.ms (cost doubles per use, per run); the Cone of Shame upgrade pacifies for the run at −5% production.
  const RESEARCH_MS = 30 * 60e3, GREM = { max: 12, eat: 0.05, back: 1.1, chance: 1 / 90 }, SPRAY = { ms: 30 * 60e3, secs: 1800 };
  [
    { id: 'rs0', name: 'Catnip Extract', am: 2, cost: 1e10, d: 'Alley Cats are twice as efficient.', fl: 'Distilled in a beaker that was definitely knocked off the table twice.' },
    { id: 'rs1', name: 'Whisker Calibration', pct: 0.02, cost: 5e10, d: 'Purr production +2%.', fl: 'Each whisker is now accurate to a tenth of a nap.' },
    { id: 'rs2', name: 'Meow-thos Awakening', am: 2, pact: 1, cost: 2e11, d: 'Alley Cats are twice as efficient. ⚠️ Starts the Catpocalypse: Hairball Gremlins and Red Laser Dots (33%).', fl: 'Something ancient stirs under the couch.' },
    { id: 'rs3', name: 'Purr Resonance', pct: 0.03, cost: 1e12, d: 'Purr production +3%.', fl: 'The whole street hums in B-flat.' },
    { id: 'rs4', name: 'Collective Purr-suasion', am: 2, pact: 1, cost: 5e12, d: 'Alley Cats are twice as efficient. ⚠️ Catpocalypse stage 2 (66% Red Laser Dots).', fl: 'They all blink slowly at you at the same time.' },
    { id: 'rs5', name: 'Tuna Telepathy', pct: 0.05, cost: 2.5e13, d: 'Purr production +5%.', fl: 'They know when you open a can. From three rooms away.' },
    { id: 'rs6', name: 'Nine-Lives Pact', am: 2, pact: 1, cost: 1e14, d: 'Alley Cats are twice as efficient. ⚠️ Catpocalypse stage 3 (all dots are red). Unlocks Catnip Spray and the Cone of Shame.', fl: 'Signed with a paw print. The ink is suspiciously fishy.' },
  ].forEach((u, j) => addUp({ ...u, k: 'res', seq: j, ic: u.pact ? '🧪' : '🔬', tag: 'R' + (j + 1), eff: u.d, req: j ? 'Research the step before it, then wait for the lab' : 'Own all 6 Breed Specializations' }));
  addUp({ id: 'cone', k: 'cone', name: 'Cone of Shame', ic: '🦺', cost: 1e14, eff: 'Calms the Catpocalypse for this run (no gremlins or red dots) but purr production −5%.',
    req: 'Research the Nine-Lives Pact', fl: 'Dignity: gone. Peace: restored.' });
  Object.assign(BUFFS, {
    hissy: { name: 'Hissy Fit', ic: '😾', k: 'pps', m: 0.5, ms: 66e3, d: 'Purr production halved for 66 s' },
    feral: { name: 'Feral Frenzy', ic: '👹', k: 'pps', m: 666, ms: 6e3, d: 'Purr production ×666 for 6 s' },
  });
  GOLD.red = [['lucky', 0.25], ['hissy', 0.3], ['shelf', 0.25], ['feral', 0.1], ['frenzy', 0.1]];
  const labOpen = (r) => r.u.filter((id) => UP[id] && UP[id].k === 'breed').length >= 6;
  const researchMs = (r) => RESEARCH_MS / (hasN(r, 'q1') ? 10 : 1);
  const pacts = (r) => r.u.filter((id) => UP[id] && UP[id].pact).length;
  const stage = (r, now) => (has(r, 'cone') || (r.sp || 0) > now ? 0 : pacts(r));
  const sprayCost = (r) => Math.ceil(basePps(r) * SPRAY.secs * Math.pow(2, Math.min(6, r.spn || 0)));
  const gremStomach = (r) => (r.gr || []).reduce((s, x) => s + x, 0);
  function popGrem(r, i) { const x = (r.gr || [])[i]; if (x === undefined) return -1; r.gr.splice(i, 1); const g = x * GREM.back; gain(r, g); r.grp = (r.grp || 0) + 1; return g; }
  const shelfLoss = (r, now) => Math.min(r.b * 0.05, pps(r, now) * 900);

  // ---- S5 Golden Tuna Cans, unit levels, minigames (claude-k) ----
  // A Golden Tuna Can ripens every TUNA.ms of REAL time (Date-based, also while away) once you have TUNA.at purrs all-time.
  // Spend cans on unit levels (level L -> L+1 costs L+1 cans, +1% that unit's production per level; levels survive ascension).
  // Level 1 of a unit opens its minigame (MINI): Spellbook (Laser Factory), Litterbox Pantheon (Cat Tree Tower),
  // Catnip Garden (Catnip Farm), Meow-ket (Cat Café). Minigame state survives ascension.
  const TUNA = { ms: 24 * 3600e3, at: 1e9 };
  const MINI = {
    spell: { u: 7, name: 'Spellbook of Meow-gic', ic: '📖' }, pantheon: { u: 6, name: 'Litterbox Pantheon', ic: '⛩️' },
    garden: { u: 4, name: 'Catnip Garden', ic: '🪴' }, market: { u: 3, name: 'Meow-ket', ic: '🐟' },
  };
  const lvOf = (r, i) => (r.lv && r.lv[i]) || 0;
  const miniOpen = (r, k) => lvOf(r, MINI[k].u) >= 1;
  function tunaTick(r, now) {
    if (!r.tt) { if (r.e >= TUNA.at) r.tt = now; return; }
    if (now - r.tt >= TUNA.ms) { const k = Math.floor((now - r.tt) / TUNA.ms); r.tc = (r.tc || 0) + k; r.tt += k * TUNA.ms; }
  }
  // Spellbook: mana regenerates 1 per 6 s up to maxMana; spells cost base + pct × max
  const SPELLS = {
    red: { name: 'Summon the Red Dot', ic: '🔴', base: 10, pct: 0.2, d: 'A Golden Laser Dot appears right now (never a red one).' },
    conj: { name: 'Conjure Purrs', ic: '🎩', base: 5, pct: 0.1, d: 'Get 30 minutes of production (at most 15% of your bank).' },
    haste: { name: 'Hasty Paws', ic: '🪄', base: 8, pct: 0.15, d: 'Petting ×10 for 30 s.' },
  };
  BUFFS.haste = { name: 'Hasty Paws', ic: '🪄', k: 'ppc', m: 10, ms: 30e3, d: 'Petting ×10 for 30 s' };
  const maxMana = (r) => Math.floor(10 + 2 * Math.sqrt(cnt(r, 7)) + 2 * lvOf(r, 7));
  const manaAt = (r, now) => { const s = r.sb || { m: 0, t: now }; return Math.min(maxMana(r), s.m + Math.max(0, now - s.t) / 6000); };
  const spellCost = (r, id) => Math.ceil(SPELLS[id].base + SPELLS[id].pct * maxMana(r));
  function cast(r, id, now) { const c = spellCost(r, id), m = manaAt(r, now); if (m < c) return false; r.sb = { m: m - c, t: now }; return true; }
  // Litterbox Pantheon: 3 slots (Diamond 100%, Ruby 50%, Jade 25%) for 5 spirits with trade-offs
  const SLOT_W = [1, 0.5, 0.25], SLOT_N = ['💎 Diamond', '❤️ Ruby', '💚 Jade'];
  const GODS = {
    nap: { name: 'Spirit of the Sunbeam', ic: '☀️', d: 'Production +15% / +10% / +5%, but petting −10% / −6% / −3%.' },
    pounce: { name: 'Spirit of the Pounce', ic: '🐾', d: 'Petting ×1.5 / ×1.3 / ×1.1, but production −5% / −3% / −1%.' },
    zoom: { name: 'Spirit of the Zoomies', ic: '💨', d: 'Golden Laser Dot buffs last +20% / +12% / +6% longer.' },
    cream: { name: 'Spirit of Fresh Cream', ic: '🥛', d: 'Golden Laser Dots appear +10% / +6% / +3% more often.' },
    chaos: { name: 'Spirit of Chaos', ic: '🌀', d: 'Every unit you rehome: petting +1% for 10 s (× slot strength). Sell hundreds mid-combo!' },
    thrift: { name: 'Spirit of the Bargain', ic: '🏷️', d: 'Units cost −7% / −5% / −2%, but Golden Laser Dots appear −10% / −6% / −3% less often.' },
  };
  const godW = (r, g) => { const i = (r.pa || []).indexOf(g); return i < 0 || !miniOpen(r, 'pantheon') ? 0 : SLOT_W[i]; };
  const W3 = (w, a, b, c) => (w === 1 ? a : w === 0.5 ? b : w === 0.25 ? c : 0);
  const chaosMult = (r, now) => (r.ch && r.ch[1] > now ? 1 + 0.01 * r.ch[0] * (godW(r, 'chaos') ? 1 : 0) * W3(godW(r, 'chaos'), 1, 0.5, 0.25) : 1);
  function onSold(r, k, now) { if (!godW(r, 'chaos')) return; r.ch = [(r.ch && r.ch[1] > now ? r.ch[0] : 0) + k, now + 10e3]; }
  // Catnip Garden (B40: 34 species): size grows with Catnip Farm level (2x2 .. 6x6); plants mature after `grow` ms of real time.
  // 3 starters (nip, valer, silver) + 31 crossbred mutations discovered by harvesting ripe parents next to each other.
  const PLANTS = {
    nip: { name: 'Catnip', ic: '🌿', grow: 15 * 60e3, cost: 60, pps: 0.01, d: 'When mature: production +1%.' },
    valer: { name: 'Valerian', ic: '🌼', grow: 20 * 60e3, cost: 90, ppc: 0.02, d: 'When mature: petting +2%.' },
    silver: { name: 'Silvervine', ic: '🎋', grow: 30 * 60e3, cost: 120, harv: 600, d: 'Harvest when mature: 10 min of production. Crosses with mature Catnip into Golden Catnip.' },
    gold: { name: 'Golden Catnip', ic: '🌟', grow: 60 * 60e3, cost: 300, pps: 0.03, seed: 1, parents: ['silver', 'nip'], chance: 1 / 3, d: 'When mature: production +3%. Cross: Silvervine + Catnip.' },
    mint: { name: 'Spearmint', ic: '🌱', grow: 12 * 60e3, cost: 75, pps: 0.015, seed: 1, parents: ['nip', 'nip'], chance: 0.4, d: 'When mature: production +1.5%. Cross: Catnip + Catnip.' },
    chamo: { name: 'Chamomile', ic: '🌻', grow: 18 * 60e3, cost: 100, gold: 0.01, seed: 1, parents: ['valer', 'valer'], chance: 0.4, d: 'When mature: Golden Laser Dots +1% more often. Cross: Valerian + Valerian.' },
    lemon: { name: 'Lemon Balm', ic: '🍋', grow: 22 * 60e3, cost: 110, pps: 0.01, ppc: 0.01, seed: 1, parents: ['nip', 'valer'], chance: 0.4, d: 'When mature: production +1%, petting +1%. Cross: Catnip + Valerian.' },
    wheat: { name: 'Cat Grass', ic: '🌾', grow: 25 * 60e3, cost: 140, harv: 720, seed: 1, parents: ['silver', 'valer'], chance: 0.35, d: 'Harvest when mature: 12 min of production. Cross: Silvervine + Valerian.' },
    bamboo: { name: 'Lucky Bamboo', ic: '🎍', grow: 35 * 60e3, cost: 160, gold: 0.015, seed: 1, parents: ['silver', 'silver'], chance: 0.35, d: 'When mature: Golden Laser Dots +1.5% more often. Cross: Silvervine + Silvervine.' },
    penny: { name: 'Pennyroyal', ic: '🪙', grow: 25 * 60e3, cost: 180, disc: 0.005, seed: 1, parents: ['mint', 'chamo'], chance: 0.35, d: 'When mature: units cost −0.5%. Cross: Spearmint + Chamomile.' },
    thyme: { name: 'Whisker Thyme', ic: '🌿', grow: 20 * 60e3, cost: 150, pps: 0.02, seed: 1, parents: ['mint', 'nip'], chance: 0.35, d: 'When mature: production +2%. Cross: Spearmint + Catnip.' },
    lav: { name: 'Lavender Nap', ic: '💜', grow: 28 * 60e3, cost: 170, ppc: 0.03, seed: 1, parents: ['chamo', 'valer'], chance: 0.35, d: 'When mature: petting +3%. Cross: Chamomile + Valerian.' },
    clover: { name: 'Four-Leaf Clover', ic: '🍀', grow: 40 * 60e3, cost: 220, gold: 0.025, seed: 1, parents: ['bamboo', 'chamo'], chance: 0.3, d: 'When mature: Golden Laser Dots +2.5% more often. Cross: Lucky Bamboo + Chamomile.' },
    ginger: { name: 'Ginger Paw', ic: '🫚', grow: 30 * 60e3, cost: 200, harv: 1080, seed: 1, parents: ['lemon', 'wheat'], chance: 0.35, d: 'Harvest when mature: 18 min of production. Cross: Lemon Balm + Cat Grass.' },
    sage: { name: 'Silver Sage', ic: '🍃', grow: 35 * 60e3, cost: 240, pps: 0.025, seed: 1, parents: ['silver', 'thyme'], chance: 0.35, d: 'When mature: production +2.5%. Cross: Silvervine + Whisker Thyme.' },
    rose: { name: 'Rosehip', ic: '🌹', grow: 32 * 60e3, cost: 230, pps: 0.02, ppc: 0.02, seed: 1, parents: ['lav', 'lemon'], chance: 0.35, d: 'When mature: production +2%, petting +2%. Cross: Lavender Nap + Lemon Balm.' },
    basil: { name: 'Purr Basil', ic: '🪴', grow: 24 * 60e3, cost: 190, disc: 0.005, pps: 0.01, seed: 1, parents: ['mint', 'lemon'], chance: 0.35, d: 'When mature: units cost −0.5%, production +1%. Cross: Spearmint + Lemon Balm.' },
    oat: { name: 'Golden Oat', ic: '🌾', grow: 45 * 60e3, cost: 320, harv: 1500, seed: 1, parents: ['wheat', 'gold'], chance: 0.3, d: 'Harvest when mature: 25 min of production. Cross: Cat Grass + Golden Catnip.' },
    fern: { name: 'Shade Fern', ic: '🌿', grow: 30 * 60e3, cost: 210, pps: 0.02, gold: 0.01, seed: 1, parents: ['bamboo', 'mint'], chance: 0.35, d: 'When mature: production +2%, dots +1%. Cross: Lucky Bamboo + Spearmint.' },
    sun: { name: 'Sunbeam Daisy', ic: '🌞', grow: 50 * 60e3, cost: 360, pps: 0.04, seed: 1, parents: ['gold', 'chamo'], chance: 0.3, d: 'When mature: production +4%. Cross: Golden Catnip + Chamomile.' },
    moon: { name: 'Moonflower', ic: '🌙', grow: 50 * 60e3, cost: 360, ppc: 0.05, seed: 1, parents: ['lav', 'gold'], chance: 0.3, d: 'When mature: petting +5%. Cross: Lavender Nap + Golden Catnip.' },
    jade: { name: 'Jade Vine', ic: '🟢', grow: 45 * 60e3, cost: 340, disc: 0.01, seed: 1, parents: ['penny', 'clover'], chance: 0.3, d: 'When mature: units cost −1%. Cross: Pennyroyal + Four-Leaf Clover.' },
    amber: { name: 'Amber Moss', ic: '🟠', grow: 55 * 60e3, cost: 420, harv: 2100, seed: 1, parents: ['ginger', 'oat'], chance: 0.3, d: 'Harvest when mature: 35 min of production. Cross: Ginger Paw + Golden Oat.' },
    frost: { name: 'Frostmint', ic: '❄️', grow: 40 * 60e3, cost: 310, pps: 0.035, seed: 1, parents: ['thyme', 'fern'], chance: 0.3, d: 'When mature: production +3.5%. Cross: Whisker Thyme + Shade Fern.' },
    ember: { name: 'Ember Chili', ic: '🔥', grow: 42 * 60e3, cost: 350, ppc: 0.06, seed: 1, parents: ['ginger', 'rose'], chance: 0.3, d: 'When mature: petting +6%. Cross: Ginger Paw + Rosehip.' },
    velvet: { name: 'Velvet Petal', ic: '🌺', grow: 45 * 60e3, cost: 380, pps: 0.03, ppc: 0.03, seed: 1, parents: ['rose', 'lav'], chance: 0.3, d: 'When mature: production +3%, petting +3%. Cross: Rosehip + Lavender Nap.' },
    lotus: { name: 'Purr Lotus', ic: '🪷', grow: 55 * 60e3, cost: 400, gold: 0.03, pps: 0.02, seed: 1, parents: ['sage', 'clover'], chance: 0.25, d: 'When mature: dots +3%, production +2%. Cross: Silver Sage + Four-Leaf Clover.' },
    truffle: { name: 'Catnip Truffle', ic: '🍄', grow: 60 * 60e3, cost: 480, harv: 2700, seed: 1, parents: ['oat', 'basil'], chance: 0.25, d: 'Harvest when mature: 45 min of production. Cross: Golden Oat + Purr Basil.' },
    orchid: { name: 'Sphinx Orchid', ic: '🌸', grow: 50 * 60e3, cost: 410, disc: 0.01, ppc: 0.02, seed: 1, parents: ['moon', 'jade'], chance: 0.25, d: 'When mature: units cost −1%, petting +2%. Cross: Moonflower + Jade Vine.' },
    star: { name: 'Starlight Herb', ic: '✨', grow: 75 * 60e3, cost: 600, pps: 0.05, ppc: 0.05, seed: 1, parents: ['sun', 'moon'], chance: 0.25, d: 'When mature: production +5%, petting +5%. Cross: Sunbeam Daisy + Moonflower.' },
    royal: { name: 'Royal Silvervine', ic: '👑', grow: 80 * 60e3, cost: 720, harv: 4500, seed: 1, parents: ['amber', 'truffle'], chance: 0.25, d: 'Harvest when mature: 75 min of production. Cross: Amber Moss + Catnip Truffle.' },
    prism: { name: 'Prism Clover', ic: '💎', grow: 70 * 60e3, cost: 650, gold: 0.05, seed: 1, parents: ['lotus', 'clover'], chance: 0.25, d: 'When mature: Golden Laser Dots +5% more often. Cross: Purr Lotus + Four-Leaf Clover.' },
    crown: { name: 'Bargain Blossom', ic: '🏅', grow: 65 * 60e3, cost: 580, disc: 0.015, seed: 1, parents: ['jade', 'orchid'], chance: 0.25, d: 'When mature: units cost −1.5%. Cross: Jade Vine + Sphinx Orchid.' },
    cosmic: { name: 'Cosmic Catnip', ic: '🌌', grow: 90 * 60e3, cost: 900, pps: 0.08, gold: 0.03, seed: 1, parents: ['star', 'royal'], chance: 0.25, d: 'When mature: production +8%, dots +3%. Cross: Starlight Herb + Royal Silvervine.' },
  };
  const gardenSize = (r) => Math.min(6, 1 + lvOf(r, 4));
  const plantCost = (r, id) => Math.ceil(Math.max(1, basePps(r)) * PLANTS[id].cost);
  const ripe = (c, now) => !!c && PLANTS[c[0]] && now - c[1] >= PLANTS[c[0]].grow;
  const ripeCount = (r, id) => (miniOpen(r, 'garden') ? (r.gn || []).filter((c) => c && c[0] === id && ripe(c, r.t)).length : 0);   /* uses the settle time */
  const hasSeed = (r, id) => { const Pl = PLANTS[id]; if (!Pl) return false; if (!Pl.seed) return true; return (id === 'gold' && !!r.gs) || (Array.isArray(r.gds) && r.gds.includes(id)); };
  const seedCount = (r) => Object.keys(PLANTS).filter((id) => hasSeed(r, id)).length;
  function gardenBonus(r, stat) {
    if (!r || !miniOpen(r, 'garden') || !Array.isArray(r.gn)) return 0;
    let s = 0; for (const c of r.gn) { if (c && ripe(c, r.t)) { const Pl = PLANTS[c[0]]; if (Pl && Pl[stat]) s += Pl[stat]; } }
    return s;
  }
  function nearRipe(r, i, id, now) { const n = gardenSize(r), x = i % n, y = Math.floor(i / n);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < n && Y < n) { const c = r.gn[Y * n + X]; if (c && c[0] === id && ripe(c, now)) return true; } } return false; }
  function crossesFor(r, i, now) {
    const cur = (r.gn || [])[i]; if (!cur || !ripe(cur, now)) return [];
    const pid = cur[0], out = [];
    for (const [cid, Pl] of Object.entries(PLANTS)) {
      if (!Pl.seed || !Pl.parents || hasSeed(r, cid)) continue;
      const [a, b] = Pl.parents;
      if ((pid === a && nearRipe(r, i, b, now)) || (pid === b && nearRipe(r, i, a, now))) out.push(cid);
    }
    return out;
  }
  function tryCross(r, i, now, rnd) {
    const cand = crossesFor(r, i, now), unlocked = [];
    for (const cid of cand) {
      if (rnd() < (PLANTS[cid].chance || 0.25)) {
        if (!Array.isArray(r.gds)) r.gds = [];
        if (!r.gds.includes(cid)) r.gds.push(cid);
        if (cid === 'gold') r.gs = 1;
        unlocked.push(cid);
      }
    }
    return unlocked;
  }
  // Meow-ket (B40: 17 commodities tied to units 0..16): global fish/treat prices in $ (server-side random walk); $1 = 1 s PpS.
  const GOODS = [
    ['Sardines', '🐟', 10, 0], ['Tuna', '🐠', 18, 1], ['Salmon', '🍣', 26, 2], ['Cod', '🐡', 34, 3],
    ['Shrimp', '🦐', 42, 4], ['Caviar', '🫧', 50, 5], ['Mackerel', '🦈', 58, 6], ['Anchovies', '🥫', 66, 7],
    ['Koi Flakes', '🎏', 74, 8], ['Squid Rings', '🦑', 82, 9], ['Lobster Tail', '🦞', 90, 10], ['Octopus Nibbles', '🐙', 98, 11],
    ['Pearl Oysters', '🦪', 106, 12], ['King Crab', '🦀', 114, 13], ['Golden Roe', '✨', 122, 14], ['Starlight Kelp', '🌿', 130, 15],
    ['Nebula Cream', '🥛', 138, 16],
  ];
  const mkCap = (r) => 10 * cnt(r, 3) + 25 * lvOf(r, 3);
  const mkFee = (r) => 0.2 * Math.pow(0.95, (r.mk && r.mk.b) || 0);
  const brokerCost = (r) => Math.ceil(Math.max(1, basePps(r)) * 1200 * (1 + ((r.mk && r.mk.b) || 0)));
  const dollar = (r) => Math.max(1, basePps(r));

  // ---- S6 Seasons (Calendar Scratcher), Fortune Whiskers, shadow achievements (claude-k) ----
  // A season runs SEASON_MS of real time. Treats drop from golden/red dots (and gremlins in the Spooky season): each one
  // is permanent, +2% production. Santa Claws (Christmas only) has 14 stages, +3% production each, kept forever.
  // Fortune Whiskers (tree node f1): a green ticker line now and then; tapping it gives a permanent fortune (+7%).
  const SEASON_MS = 24 * 3600e3;
  const SEASONS = {
    xmas: { name: 'Cattitude Christmas', ic: '🎄', drop: 0.25, treats: 'Candy Cane Collar|Tinsel Toy|Gingerbread Mouse|Stocking Full of Kibble|Snowball Pompom' },
    spooky: { name: 'Spooky Black Cat', ic: '🎃', drop: 0.15, grem: 0.33, treats: 'Pumpkin Purree|Ghost Mouse|Bat-Wing Bow|Witch Hat Biscuit|Candy Corn Kibble' },
    easter: { name: 'Bunny Ears', ic: '🐰', drop: 0.2, treats: 'Speckled Egg|Golden Egg|Chocolate Mouse|Bunny Ear Headband|Pastel Yarn Egg' },
    valentine: { name: 'Valentine\'s Purrs', ic: '💘', drop: 0.2, treats: 'Heart Sprinkles|Love Letter Box|Rose Petal Bed|Kiss on the Nose|Candy Heart Kibble' },
  };
  const TREATS = {}; for (const [s, S] of Object.entries(SEASONS)) S.treats.split('|').forEach((name, j) => { TREATS[`${s}${j}`] = { s, name, ic: S.ic }; });
  const SANTA = 'A tiny red collar|Festive kitten|Bell-wearing tabby|Elf-eared cat|Jolly mouser|Sleigh puller|Present guardian|Chimney climber|Reindeer whisperer|Toy-shop foreman|North Pole regent|Snow king|Kris Kringle Cat|Claws Almighty'.split('|');
  const santaCost = (L) => 1e6 * Math.pow(6, L);
  const seasonOn = (r, now) => (r.ss && r.ss[1] > now ? r.ss[0] : '');
  const seasonMult = (r) => (1 + 0.02 * ((r.tr && r.tr.length) || 0)) * (1 + 0.03 * (r.sc || 0)) * ((r.fo || []).includes('fg') ? 1.07 : 1);
  function dropTreat(r, now, rnd, src) {   // src 'dot' | 'grem'; returns the treat id or ''
    const s = seasonOn(r, now), S = SEASONS[s]; if (!S) return ''; const p = src === 'grem' ? S.grem || 0 : S.drop; if (!(rnd() < p)) return '';
    const left = Object.keys(TREATS).filter((id) => TREATS[id].s === s && !(r.tr || []).includes(id)); if (!left.length) return '';
    const id = left[Math.floor(rnd() * left.length)]; (r.tr = r.tr || []).push(id); return id;
  }
  const FORT = {}; UNITS.forEach((U, i) => { FORT['fx' + i] = { ic: U.ic, d: `${U.name}s +7% forever.`, news: `Fortune: the stars say ${U.name}s are about to have a very good year.` }; });
  FORT.fg = { ic: '🔮', d: 'Purr production +7% forever.', news: 'Fortune: a cat sneezed three times today. Experts say this is extremely lucky.' };
  FORT.fp = { ic: '🖐️', d: 'Petting +7% forever.', news: 'Fortune: your hands will be warm and your cat will notice.' };
  FORT.fd = { ic: '🏷️', d: 'Units cost −2% forever.', news: 'Fortune: a coupon fell out of the scratching post. Every cat is slightly cheaper.' };
  const fortMult = (r, i) => ((r.fo || []).includes('fx' + i) ? 1.07 : 1);
  // shadow achievements: hidden until earned, no Affection
  const SHADOW = [
    { id: 'sh_pets', ic: '🖐️', name: 'Just One More Pet', d: 'Pet the cat 100,000 times', ok: (r) => r.pets >= 1e5 },
    { id: 'sh_sold', ic: '🏠', name: 'Rehoming Spree', d: 'Rehome 1,000 units in total', ok: (r) => (r.sold || 0) >= 1000 },
    { id: 'sh_cans', ic: '🥫', name: 'Can Hoarder', d: 'Hold 10 Golden Tuna Cans at once', ok: (r) => (r.tc || 0) >= 10 },
    { id: 'sh_grem', ic: '👀', name: 'Fully Infested', d: 'Have 12 Hairball Gremlins at once', ok: (r) => (r.gr || []).length >= 12 },
    { id: 'sh_combo', ic: '🌋', name: 'Total Chaos', d: 'Have Feral Frenzy and Laser Frenzy running at the same time', ok: (r) => ['feral', 'frenzy'].every((k) => r.bf.some((b) => b[0] === k && b[1] > r.t)) },
  ];
  SHADOW.forEach((A) => addA({ ...A, shadow: 1 }));
  addA({ id: 'tr5', ic: '🎁', name: 'Seasonal Snacker', d: 'Collect 5 seasonal treats', ok: (r) => (r.tr || []).length >= 5 });
  addA({ id: 'tr20', ic: '🎁', name: 'All Year Round', d: 'Collect all 20 seasonal treats', ok: (r) => (r.tr || []).length >= 20 });
  addA({ id: 'santa14', ic: '🎅', name: 'Claws Almighty', d: 'Raise Santa Claws to the last stage', ok: (r) => (r.sc || 0) >= 14 });
  addA({ id: 'fort1', ic: '🔮', name: 'Read the Whiskers', d: 'Catch a Fortune Whiskers headline', ok: (r) => (r.fo || []).length >= 1 });
  [[150, 'Cat Metropolis'], [1000, 'Planet of the Cats']].forEach(([n, name]) => addA({ id: `n${n}`, ic: '🏙️', name, d: `Own ${n} units in total`, ok: (r) => units(r) >= n }));

  // ---- engine ----
  const newPurr = (now = 0) => ({ b: 0, e: 0, n: [], u: [], a: [], pets: 0, pp: 0, gd: 0, bf: [], t: now, aw: 0, er: 0, pl: 0, gh: 0, asc: 0, at: [], sl: [], aura: '', rt: 0, gr: [], sp: 0, spn: 0, grp: 0, rd: 0, tc: 0, tt: 0, lv: [], sb: null, pa: ['', '', ''], ch: null, gn: [], gs: 0, gds: [], mk: { h: Array(GOODS.length).fill(0), b: 0 }, ss: null, tr: [], sc: 0, fo: [], sold: 0 });
  const gain = (r, g) => { r.b += g; r.e += g; r.er += g; };
  const cnt = (r, i) => r.n[i] || 0;
  const units = (r) => r.n.reduce((s, x) => s + (x || 0), 0);
  const has = (r, id) => r.u.includes(id);
  const affection = (r) => r.a.filter((id) => !(ACH_BY[id] && ACH_BY[id].shadow)).length * AFF_PER_ACH * (r.aura === 'cream' ? 1.1 : 1);
  // B39 unit cost discount hook: Santa Claws (−1%/stage), Pantheon Spirit of the Bargain (−7/5/2%), Fortune coupon (−2%), Garden discount herbs; floored at 0.5× so sell (25%) never exceeds buy.
  function costMult(r) {
    if (!r) return 1;
    let m = 1;
    if (r.sc) m *= 1 - 0.01 * Math.min(SANTA.length, r.sc);
    const tw = godW(r, 'thrift');
    if (tw) m *= 1 - W3(tw, 0.07, 0.05, 0.02);
    if ((r.fo || []).includes('fd')) m *= 0.98;
    const gd = gardenBonus(r, 'disc');
    if (gd > 0) m *= Math.max(0.75, 1 - gd);
    return Math.max(0.5, m);
  }
  const unitCost = (i, n, r) => Math.max(1, Math.ceil(UNITS[i].c * Math.pow(GROWTH, n) * costMult(r)));
  function bulkCost(i, n, k, r) { let s = 0; for (let j = 0; j < k; j++) s += unitCost(i, n + j, r); return s; }
  function sellValue(i, n, k, r) { let s = 0; k = Math.min(k, n); for (let j = 1; j <= k; j++) s += Math.floor(unitCost(i, n - j, r) * SELL); return s; }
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
      else if (U.k === 'res') { if (U.am && i === 1) m *= U.am; }
      else if (U.k === 'breed') {
        if (i === 1) m *= 2;
        if (U.u === i) m *= 1 + 0.01 * cnt(r, 1) / U.div;
      } else if (U.k === 'syn') {
        if (U.a === i) m *= 1 + U.ap * cnt(r, U.b);
        if (U.b === i) m *= 1 + U.bp * cnt(r, U.a);
      }
    }
    return m * (1 + 0.01 * lvOf(r, i)) * fortMult(r, i);   /* S5 unit levels, S6 fortunes */
  }
  function globalMult(r) {
    let m = 1; const aff = affection(r);
    for (const id of r.u) { const U = UP[id]; if (!U) continue; if (U.k === 'glob' || (U.k === 'res' && U.pct)) m *= 1 + U.pct; else if (U.k === 'yarn') m *= 1 + aff * U.f; else if (U.k === 'cone') m *= 0.95; }
    return m * (1 + gardenBonus(r, 'pps')) * seasonMult(r);   /* S5/B40 garden, S6 treats / Santa / fortune */
  }
  const prestigeMult = (r) => 1 + (r.pl || 0) * 0.01 * potency(r);   /* S3 */
  const totemMult = (r) => (r.aura === 'plenty' ? 1.1 : 1) * (1 + W3(godW(r, 'nap'), 0.15, 0.1, 0.05)) * (1 - W3(godW(r, 'pounce'), 0.05, 0.03, 0.01));   /* S3 aura, S5 pantheon */
  const unitBase = (r, i) => UNITS[i].pps + (i === 0 ? pawsBonus(r) : 0);
  const unitEachPps = (r, i) => unitBase(r, i) * unitMult(r, i) * globalMult(r) * prestigeMult(r) * totemMult(r);
  const unitPps = (r, i) => cnt(r, i) * unitEachPps(r, i);
  function basePps(r) { let s = 0; for (let i = 0; i < UNITS.length; i++) s += cnt(r, i) * unitBase(r, i) * unitMult(r, i); return s * globalMult(r) * prestigeMult(r) * totemMult(r); }
  function buffMult(r, now, k) { let m = 1; for (const [id, until] of r.bf) if (until > now && BUFFS[id] && BUFFS[id].k === k) m *= BUFFS[id].m; return m; }
  const pps = (r, now) => basePps(r) * buffMult(r, now, 'pps');
  function ppc(r, now) {
    let flat = pawsBonus(r), pct = 0, mult = 1;
    for (const id of r.u) { const U = UP[id]; if (!U || U.k !== 'pet') continue; if (U.mult) mult *= U.mult; if (U.pct) pct += U.pct; if (U.flat) flat += U.flat; }
    return (1 + flat + basePps(r) * pct) * mult * (r.aura === 'paw' ? 1.5 : 1) * petMini(r, now) * buffMult(r, now, 'pps') * buffMult(r, now, 'ppc');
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
    const raw = earnBetween(r, r.t, now, rate), ng = (r.gr && r.gr.length) || 0, g = raw * (1 - GREM.eat * ng); gain(r, g); r.t = now;
    for (let j = 0; j < ng; j++) r.gr[j] += raw * GREM.eat * ng;   /* S4: gremlins digest n × their share */
    if (r.bf.length) r.bf = r.bf.filter((b) => b[1] > now);
    tunaTick(r, now);   /* S5 */
    return g;
  }
  function available(r, id) {
    const U = UP[id]; if (!U || has(r, id)) return false;
    if (U.k === 'tier') return cnt(r, U.u) >= U.at;
    if (U.k === 'pet') return U.pets ? r.pets >= U.pets : r.pp >= U.pp;
    if (U.k === 'paws') return cnt(r, 0) >= U.at && (!U.prev || has(r, U.prev));
    if (U.k === 'breed') return cnt(r, 1) >= 15 && cnt(r, U.u) >= 1;
    if (U.k === 'syn') return cnt(r, U.a) >= U.at && cnt(r, U.b) >= U.at;
    if (U.k === 'glob') return r.er >= U.e;
    if (U.k === 'yarn') return r.a.length >= U.ach;
    if (U.k === 'res') return labOpen(r) && (!U.seq || has(r, 'rs' + (U.seq - 1))) && r.t >= (r.rt || 0);
    if (U.k === 'cone') return has(r, 'rs6');
    return false;
  }
  const crate = (r) => UP_IDS.filter((id) => available(r, id)).sort((a, b) => UP[a].cost - UP[b].cost);
  // visibility fog: units 0..revealed are shown, revealed+1 is a ??? silhouette with its price, the rest are hidden
  function revealed(r) { let v = 0; for (let i = 0; i < UNITS.length; i++) if (cnt(r, i) > 0 || r.er >= UNITS[i].c) v = i; return v; }
  function newAch(r) { const out = []; for (const A of ACH) if (!r.a.includes(A.id) && A.ok(r)) { r.a.push(A.id); out.push(A.id); } return out; }
  const petMini = (r, now) => (1 - W3(godW(r, 'nap'), 0.1, 0.06, 0.03)) * (1 + W3(godW(r, 'pounce'), 0.5, 0.3, 0.1)) * chaosMult(r, now) * (1 + gardenBonus(r, 'ppc')) * ((r.fo || []).includes('fp') ? 1.07 : 1);   /* S5/B40 */
  function addBuff(r, id, now) { const B = BUFFS[id], until = now + B.ms * (1 + W3(godW(r, 'zoom'), 0.2, 0.12, 0.06)), b = r.bf.find((x) => x[0] === id); if (b) b[1] = Math.max(b[1], until); else r.bf.push([id, until]); }
  function rollGold(rnd, red) { const T = red ? GOLD.red : GOLD.roll; let x = rnd(); for (const [id, w] of T) { if ((x -= w) < 0) return id; } return T[0][0]; }
  const luckyGain = (r, now) => Math.min(r.b * GOLD.lucky.bank, pps(r, now) * GOLD.lucky.secs) + GOLD.lucky.plus;
  const goldGap = (rnd, r) => (GOLD.min + rnd() * (GOLD.max - GOLD.min)) / Math.max(0.5, 1 + (r ? goldBoost(r) : 0));
  const goldLife = (r) => GOLD.life * (1 + nodeSum(r, 'gold'));

  return { GROWTH, SELL, MAX_TIERS, AFF_PER_ACH, PET_RATE, PET_BURST, GOLD, BUFFS, UNITS, TIER_AT, TIER_COST, UP, UP_IDS, ACH, ACH_BY,
    newPurr, cnt, units, has, affection, costMult, unitCost, bulkCost, sellValue, pawsBonus, unitMult, globalMult, prestigeMult, totemMult, unitEachPps, unitPps, basePps, buffMult,
    pps, ppc, earnBetween, settle, available, crate, revealed, newAch, addBuff, rollGold, luckyGain, goldGap,
    SEASON_MS, SEASONS, TREATS, SANTA, santaCost, seasonOn, seasonMult, dropTreat, FORT, fortMult, SHADOW,
    TUNA, MINI, lvOf, miniOpen, tunaTick, SPELLS, maxMana, manaAt, spellCost, cast, SLOT_W, SLOT_N, GODS, godW, chaosMult, onSold, petMini,
    PLANTS, gardenSize, plantCost, ripe, ripeCount, hasSeed, seedCount, gardenBonus, nearRipe, crossesFor, tryCross, GOODS, mkCap, mkFee, brokerCost, dollar,
    RESEARCH_MS, GREM, SPRAY, labOpen, researchMs, pacts, stage, sprayCost, gremStomach, popGrem, shelfLoss,
    gain, PRESTIGE_DIV, ASTRAL, AURAS, hasN, levelOf, levelAt, pendingLv, potency, slotCount, offBonus, goldBoost, goldLife, canNode, ascend };
});
