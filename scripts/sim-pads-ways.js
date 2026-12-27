'use strict';
// FUN-H: is each theme's decision a real one? Prints what both options of every theme are worth in typical situations
// (own floor + effect on neighbour floors, as a share of this floor's income) and the average. Run: node scripts/sim-pads-ways.js
const PADS = require(require('path').join(__dirname, '..', 'shared', 'pads.js'));
const all = (f) => PADS.THEMES[PADS.floorMeta(f).themeId].pads.map((p) => p.id);
const early = (f) => PADS.THEMES[PADS.floorMeta(f).themeId].pads.filter((p) => ['dropper', 'belt', 'collector'].includes(p.kind)).slice(0, 4).map((p) => p.id);
const mid = (f) => PADS.THEMES[PADS.floorMeta(f).themeId].pads.filter((p) => p.kind !== 'setpiece').sort((a, b) => a.cost - b.cost).slice(0, 12).map((p) => p.id);   // cheapest first
// situation: [name, pads on this floor, floors above, focus here, focus below(cycle), standing here, floors below mastered]
const SIT = [
  ['top floor, just opened, active', early, 0, 'overdrive', ['chain'], true, true],
  ['top floor, half built, active', mid, 0, 'overdrive', ['chain'], true, false],
  ['top floor, half built, away', mid, 0, 'steady', ['steady'], false, true],
  ['finished, 2 floors above, chained', all, 2, 'chain', ['chain'], false, false],
  ['finished, deep in a mixed tower', all, 5, 'steady', ['chain', 'overdrive', 'steady'], false, true],
  ['finished, standing here', all, 5, 'overdrive', ['steady', 'chain'], true, true],
];
function worth(theme, k, s) {
  const fi = 10 + PADS.THEME_ORDER.indexOf(theme), pr = { floors: {} };
  for (let f = 0; f < fi; f++) pr.floors[f] = { owned: s[6] ? all(f) : mid(f), focus: s[4][f % s[4].length] };
  pr.floors[fi] = { owned: s[1](fi), focus: s[3] };
  for (let f = fi + 1; f <= fi + s[2]; f++) pr.floors[f] = { owned: all(f), focus: 'steady' };
  Object.defineProperty(pr, '_here', { value: s[5] ? fi : -1, enumerable: false });
  const inc = () => PADS.totalIncome(pr), base = inc();
  const own = PADS.income(pr.floors[fi].owned, theme, fi, 1, PADS.floorTrait(fi, 0)) * PADS.focusMult(pr, fi) * PADS.activeSynergies(pr).mult;
  pr.floors[fi].way = k;
  const v = PADS.wayValue(pr, fi, k), near = inc() - base - own * (v - 1);   // near = what the neighbour floors gained
  const below = PADS.income(pr.floors[fi - 1].owned, PADS.floorMeta(fi - 1).themeId, fi - 1, 1, null);
  return v + near / Math.max(own, below);
}
const out = {};
for (const theme of PADS.THEME_ORDER) {
  const a = SIT.map((s) => worth(theme, 'a', s)), b = SIT.map((s) => worth(theme, 'b', s)), avg = (v) => v.reduce((x, y) => x + y, 0) / v.length;
  out[theme] = { a, b, avgA: avg(a), avgB: avg(b), aWins: a.filter((v, i) => v > b[i] + 0.005).length, bWins: b.filter((v, i) => v > a[i] + 0.005).length };
}
module.exports = out;
if (require.main === module) {
  SIT.forEach((s, i) => console.log(`S${i + 1} = ${s[0]}`));
  for (const t in out) { const o = out[t], W = PADS.WAYS[t]; console.log(`${t.padEnd(10)} ${W.a.name.padEnd(16)} ${o.a.map((v) => v.toFixed(2)).join(' ')} avg ${o.avgA.toFixed(3)} | ${W.b.name.padEnd(15)} ${o.b.map((v) => v.toFixed(2)).join(' ')} avg ${o.avgB.toFixed(3)} | wins ${o.aWins}:${o.bWins}`); }
}
