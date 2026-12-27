'use strict';
// FUN-C pacing sim for the pad tower (2026-12-22 @fun-c). Greedy best-payback buyer, 2 s walk per pad, robots ~+4%/floor.
// Env: FOCUS=0 (no Floor Focus), LOW/TOP (focus used on lower floors / the floor being built), MODE=cheap, NF floors,
// WAYS=0 (no theme decisions), WAYS=best (always the better option, switching free; default: the first CHOICE pad bought decides), GAP walk seconds, RM/RMF robot mult, C/A/B/D cost curve (costScale = (2.8*D)^f * (C + A f + B f^2)). Prints minutes per floor.
const PADS = require(require('path').join(__dirname, '..', 'shared', 'pads.js'));
const GAP = +process.env.GAP || 2, FOC = process.env.FOCUS !== '0', NF = +process.env.NF || 12, RM = +process.env.RM || 1;
const A = +(process.env.A ?? 10.5), B = +(process.env.B ?? 0.32), C = +(process.env.C ?? 58), MODE = process.env.MODE || 'payback';
const D = +(process.env.D || 1.03); const cs = (f) => f === 0 ? 1 : Math.pow(2.8 * D, f) * (C + A * f + B * f * f);
const cost = (p, f, tr) => Math.round(p.cost * cs(f) * (tr && tr.effect.costMult || 1));
let RMc = 1; const pr = PADS.newProto(0); let t = 0; const rows = [];
const RMF = +(process.env.RMF ?? 0.04); const em = () => RMc;
for (let f = 0; f < NF; f++) {
  pr.floors[f] = pr.floors[f] || { owned: [] }; pr.unlockedFloors = f + 1; RMc = RM * (1 + RMF * f);
  const meta = PADS.floorMeta(f), tr = PADS.floorTrait(f, 0); const t0 = t; let wait = 0;
  if (FOC) { for (let g = 0; g < f; g++) pr.floors[g].focus = process.env.LOW || 'chain'; pr._here = f; }
  const order = [];
  for (;;) {
    const own = pr.floors[f].owned; const av = PADS.availablePads(own, meta.themeId); if (!av.length) break;
    if (FOC && PADS.focusReady(own, meta.themeId)) pr.floors[f].focus = process.env.TOP || 'overdrive';
    const inc = PADS.totalIncome(pr, em); const fm = PADS.focusMult(pr, f) * RMc;
    const sc = av.map(p => { const c = cost(p, f, tr); const d = PADS.padDelta(own, p.id, meta.themeId, f, fm, tr).dPerSec; const w = Math.max(0, (c - pr.cash) / Math.max(inc, 1e-9)); return { p, c, w, s: (d > 0 ? c / d : 1e12) + w }; });
    const pick = MODE === 'cheap' ? sc.sort((a, b) => a.c - b.c)[0] : sc.sort((a, b) => a.s - b.s)[0];
    t += pick.w + GAP; wait += pick.w; pr.cash += inc * (pick.w + GAP) - pick.c; own.push(pick.p.id); order.push(pick.p.id);
    if (process.env.WAYS !== '0') { const k = PADS.wayOfPad(pick.p, meta.themeId); if (k && !pr.floors[f].way) pr.floors[f].way = k; }   // FUN-H
    if (process.env.WAYS === 'best') for (let g = 0; g <= f; g++) if (pr.floors[g].way) { let bw = 'a', bi = -1; for (const k of ['a', 'b']) { pr.floors[g].way = k; const i = PADS.totalIncome(pr, em); if (i > bi) { bi = i; bw = k; } } pr.floors[g].way = bw; }
  }
  rows.push({ f: f + 1, th: meta.themeId, min: (t - t0) / 60, wait: wait / 60, cum: t / 60 });
}
const pick = (process.env.SHOW || '1,2,3,4,6,10,15,20,25,30,40,50').split(',').map(Number);
console.log(rows.filter(r => pick.includes(r.f)).map(r => `F${r.f}:${r.min.toFixed(1)}m(w${r.wait.toFixed(1)}) cum ${r.cum < 120 ? r.cum.toFixed(1) + 'm' : (r.cum / 60).toFixed(2) + 'h'}`).join(' | '));
