#!/usr/bin/env node
// Economy simulator (T2 / R1 in GAMEPLAY-RESEARCH.txt). Reads only shared/game.js, never the save.
// A greedy player who always buys the tower purchase with the shortest payback (cost / extra income) and waits for cash
// when it can't afford it. Floors are bought as "floor + its first line". Ascends as soon as a run is topped out and
// spends Prestige Stars by a perk plan. Prints ACTIVE play hours to floor 10/25/50, each Ascension, and run lengths.
//   node scripts/sim-economy.js                 all presets
//   node scripts/sim-economy.js --asc 5 --side 2 --plan ore --od 1.13 --json
// Options: --asc N (Ascensions to simulate, default 5), --side X (sideMult: 1 = pure tower, 2 = +100% from Mine/Basement/
// Parkour), --plan qol|ore|speed|balanced, --od X (average Overdrive/boost factor on production, default 1.1),
// --works X (Sky Spire sell bonus), --nomedals, --nocap (ignore the T12 soft caps: the numbers before T12), --json.
// Not modelled: offline earnings, quest/crate cash ("N seconds of production"), Freight, VIPs, line modules, events.
'use strict';
const G = require('../shared/game.js');

const PLANS = {   // order Prestige Stars are spent in (cheapest affordable step of the first perk in the list that isn't maxed)
  qol: ['linesMenu', 'station', 'ore', 'drill', 'mk', 'gild', 'belts'],
  ore: ['ore', 'drill', 'gild', 'mk', 'belts'],
  speed: ['drill', 'mk', 'belts', 'ore', 'gild'],
  balanced: ['station', 'ore', 'drill', 'gild', 'mk', 'belts', 'linesMenu'],
};

function simulate(o = {}) {
  const opt = { asc: 5, side: 1, plan: 'qol', od: 1.1, works: 0, medals: true, mult: null, ...o };
  const shop = {}, sv = (id) => shop[id] || 0;
  const p = { asc: 0, shop, medalN: 0, stats: { produced: {} } };   // fake player for G helpers
  const out = { opt, marks: [], runs: [] };
  let t = 0, stars = 0, lifetime = 0;
  const medal = {};   // absolute floor -> tier (kept across runs)
  const LP = G.LINES.UPG_AT.length, D = { dropper: { max: G.maxLevel('dropper') }, upgrader: { max: G.maxLevel('upgrader') }, export: { max: G.maxLevel('export') } };
  // global multiplier on every line's income (everything that is the same for all lines)
  // same categories and soft caps as G.valueMult (T12); --nocap = the old uncapped formula
  const cap = (v, k) => (G.softCap && !opt.nocap ? G.softCap(v, G.VALUE_CAPS[k]) : v);
  const globalMult = () => opt.mult ? opt.mult(p, opt) :
    cap(G.ascSellMult(p.asc) * (1 + 0.1 * sv('ore')), 'prestige') * cap(opt.side, 'side') * cap(1 + G.MEDAL_BONUS * p.medalN, 'collect') * (1 + opt.works) * opt.od;
  const drill = () => 1 + 0.05 * sv('drill'), gildK = () => 1 + 0.1 * sv('gild');
  // one line's income per second before globalMult
  function lineInc(L) {
    const tier = G.TOWER.tiers[L.lv], bt = Math.max(G.beltTierFor(L.lv), Math.min(3, sv('belts')));
    const rate = Math.min(tier.rate * drill(), G.BELT_TIERS[bt].speed * 3), g = Math.min(1, tier.gild * gildK());
    let mult = G.lineValueMult(L.slot, L.f); for (const u of L.ups) mult *= G.upgraderMult(u);
    return L.price * rate * (mult * (1 + g * (G.GILD_MULT - 1)) + G.exportBonus(L.exp));
  }
  for (let run = 0; run <= opt.asc; run++) {
    const cap = G.maxFloorsFor(p.asc), af0 = G.absF(p.asc, 0), t0 = t, life0 = lifetime;
    const floors = [];   // per floor: { lines: [], pts }
    let cash = 500, inc = 0, nFloors = 1, heap = [];
    const push = (c) => { c.pb = c.cost / Math.max(1e-30, c.gain); heap.push(c); let i = heap.length - 1; while (i) { const j = (i - 1) >> 1; if (heap[j].pb <= heap[i].pb) break; [heap[i], heap[j]] = [heap[j], heap[i]]; i = j; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l].pb < heap[m].pb) m = l; if (r < heap.length && heap[r].pb < heap[m].pb) m = r; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } } return top; };
    const newLine = (f, slot) => ({ f, slot, lv: Math.min(D.dropper.max, sv('mk')), ups: [], exp: 0, price: G.ITEMS[G.oreOfFloor(G.absF(p.asc, f))].price, ver: 0 });
    const pos = (L) => af0 + L.f + L.slot / 10;
    const pts = (L) => 1 + L.lv + L.ups.reduce((a, u) => a + 1 + u, 0) + L.exp;
    function lineCands(L) {
      const base = lineInc(L), v = ++L.ver;
      const tryC = (kind, cost, apply) => { const C = { ...L, ups: [...L.ups] }; apply(C); push({ kind, L, v, cost, gain: lineInc(C) - base, apply }); };
      if (L.lv < D.dropper.max) tryC('dropper', G.upgradeCost('dropper', L.lv, 0, pos(L)), (X) => X.lv++);
      if (L.ups.length < LP) tryC('addon', G.addonCost(pos(L), L.ups.length), (X) => X.ups.push(0));
      L.ups.forEach((u, i) => { if (u < D.upgrader.max) tryC('upgrader', G.upgradeCost('upgrader', u, 0, pos(L)), (X) => X.ups[i]++); });
      if (L.exp < D.export.max) tryC('export', G.upgradeCost('export', L.exp, 0, pos(L)), (X) => X.exp++);
    }
    function addLine(f) {
      const F = floors[f], L = newLine(f, F.lines.length); F.lines.push(L); inc += lineInc(L) * gm; F.pts += pts(L); lineCands(L);
      if (F.lines.length < G.LINES.PER_FLOOR) { const N = newLine(f, F.lines.length); push({ kind: 'line', f, cost: G.lineCost(af0 + f, F.lines.length), gain: lineInc(N) }); }
      medalCheck(f);
    }
    function floorCand() {
      if (nFloors >= cap) return; const f = nFloors, N = newLine(f, 0);
      push({ kind: 'floor', f, cost: G.floorPrice(p, f) + G.lineCost(af0 + f, 0), gain: lineInc(N) });
    }
    function medalCheck(f) {
      if (!opt.medals) return; const F = floors[f]; if (F.lines.length < G.LINES.PER_FLOOR) return;
      const frac = F.pts / (G.LINES.PER_FLOOR * (1 + D.dropper.max + LP * (1 + D.upgrader.max) + D.export.max));
      let tier = 1; while (tier < G.MEDALS.length && frac >= G.MEDALS[tier].at - 1e-9) tier++;
      const k = af0 + f, was = medal[k] || 0; if (tier > was) { medal[k] = tier; p.medalN += tier - was; recalc(); }
    }
    let gm = globalMult();
    function recalc() { gm = globalMult(); inc = 0; for (const F of floors) for (const L of F.lines) inc += lineInc(L) * gm; }
    floors.push({ lines: [], pts: 0 }); addLine(0); floorCand();   // free starter line on floor 1
    const marks = G.RUN_MARKS ? G.RUN_MARKS(p.asc) : [10, 25, 50];
    let guard = 0;
    while (nFloors < cap && heap.length && guard++ < 5e6) {
      const c = pop(); if (c.L && c.L.ver !== c.v) continue;   // stale (the line changed since)
      if (cash < c.cost) { const wait = (c.cost - cash) / inc; t += wait; cash += wait * inc; lifetime += wait * inc; }
      cash -= c.cost;
      if (c.kind === 'floor') {
        floors.push({ lines: [], pts: 0 }); nFloors++; addLine(c.f); floorCand();
        if (marks.includes(nFloors)) out.marks.push({ asc: p.asc, floor: nFloors, h: +((t - t0) / 3600).toFixed(2), total: +(t / 3600).toFixed(2) });
        if (nFloors % 50 === 0) stars += 1;   // 🏁 run milestone every 50th floor pays 1 ⭐
      } else if (c.kind === 'line') addLine(c.f);
      else { const L = c.L, before = lineInc(L) * gm; c.apply(L); inc += lineInc(L) * gm - before; floors[L.f].pts += 1; lineCands(L); medalCheck(L.f); }
    }
    { const inc0 = inc; recalc(); if (Math.abs(inc0 / inc - 1) > 1e-6) console.error("inc drift", inc0, inc); }
    let runMedals = 0; for (let f = 0; f < nFloors; f++) runMedals += medal[af0 + f] || 0;
    const B = G.ascendBonus(p.asc, lifetime - life0, runMedals), got = B.total;
    out.runs.push({ asc: p.asc, floors: nFloors, hours: +((t - t0) / 3600).toFixed(2), totalH: +(t / 3600).toFixed(2), incomeEnd: inc, stars: got, medals: p.medalN, gm: +gm.toFixed(2) });
    if (run === opt.asc) break;
    stars += got; p.asc++;
    // spend stars by plan
    for (let spent = true; spent;) {
      spent = false;
      for (const id of PLANS[opt.plan]) {
        const P = G.PRESTIGE_SHOP.find((x) => x.id === id); if (!P || sv(id) >= P.max) continue;
        const c = P.cost(sv(id)); if (c <= stars) { stars -= c; shop[id] = sv(id) + 1; spent = true; }
        break;   // only the first perk not maxed: save up for it
      }
    }
  }
  out.shop = { ...shop }; out.starsLeft = stars;
  return out;
}

function fmtH(h) { return h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} d`; }
function report(r) {
  const o = r.opt, m = (a, f) => (r.marks.find((x) => x.asc === a && x.floor === f) || {}).h;
  console.log(`\n== ${o.nocap ? 'NO CAPS · ' : ''}plan ${o.plan}, side x${o.side}, boosts x${o.od}${o.works ? `, works +${o.works * 100}%` : ''}${o.label ? ' · ' + o.label : ''} ==`);
  console.log(`  first run: floor 10 ${fmtH(m(0, 10))}, floor 25 ${fmtH(m(0, 25))}, floor 50 / first Ascension ${fmtH(r.runs[0].hours)}`);
  for (const R of r.runs) console.log(`  run ${R.asc + 1} (${R.floors} floors): ${fmtH(R.hours).padEnd(8)} total ${fmtH(R.totalH).padEnd(8)} stars +${R.stars}  medals ${R.medals}  global x${G.fmt(R.gm)}  end income $${G.fmt(R.incomeEnd)}/s`);
  console.log(`  perks: ${Object.entries(r.shop).map(([k, v]) => k + ' ' + v).join(', ') || 'none'}`);
}
if (require.main === module) {
  const a = process.argv.slice(2), arg = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
  const one = a.some((x) => ['--plan', '--side', '--od', '--works'].includes(x));
  const sets = one ? [{ plan: arg('plan', 'qol'), side: +arg('side', 1), od: +arg('od', 1.1), works: +arg('works', 0) }]
    : [{ plan: 'qol', side: 1 }, { plan: 'qol', side: 2 }, { plan: 'ore', side: 2 }, { plan: 'speed', side: 2 }, { plan: 'qol', side: 3, works: 0.5 }];
  const res = sets.map((s) => simulate({ asc: +arg('asc', 5), medals: !a.includes('--nomedals'), nocap: a.includes('--nocap'), ...s }));
  if (a.includes('--json')) console.log(JSON.stringify(res.map((r) => ({ opt: r.opt, marks: r.marks, runs: r.runs, shop: r.shop })), null, 1));
  else res.forEach(report);
}
module.exports = { simulate, PLANS };
