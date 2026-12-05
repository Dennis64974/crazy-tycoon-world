// 🧗 Sky Climb course check, for a year of daily courses (5 of the modular sections, shuffled per day): every next platform
// can be reached with a jump (sprint where needed), no platform sits inside another or so close above one that your head
// hits it, no big shortcut skips a section, and every section shows up.
// node scripts/test-parkour.js [days] [-v]   (default 365 days from today; -v prints today's course; exits 1 on a problem)
const G = require('../shared/game.js');
const K = G.PK, DAYS = +process.argv.find((a) => /^\d+$/.test(a)) || 365, VERBOSE = process.argv.includes('-v');
const JV = 7.2, GR = 24, APEX = (JV * JV) / (2 * GR), WALK = G.walkSpeed, SPRINT = G.walkSpeed * G.SPRINT;
const airtime = (rise) => (rise > APEX - 0.05 ? -1 : JV / GR + Math.sqrt((2 * (APEX - rise)) / GR));
const corners = (q, st, m = 0) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const lx = a * (q.sx / 2 + m), ly = b * (q.sy / 2 + m); return [st.x + lx * q.c - ly * q.s, st.y + lx * q.s + ly * q.c]; });
const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
const inside = (p, C) => { let s = 0; for (let i = 0; i < 4; i++) { const a = C[i], b = C[(i + 1) % 4], cr = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]); s += cr > 0 ? 1 : -1; } return Math.abs(s) === 4; };
const rectDist = (A, B) => { if (A.some((p) => inside(p, B)) || B.some((p) => inside(p, A))) return 0; let d = 1e9; for (const [X, Y] of [[A, B], [B, A]]) for (const p of X) for (let i = 0; i < 4; i++) d = Math.min(d, segD(p, Y[i], Y[(i + 1) % 4])); return d; };
const TIMES = Array.from({ length: 240 }, (_, i) => i * 0.05);   /* 12 s covers every period's phases closely enough */

function checkCourse(C, verbose) {
  const { P, SECS, top } = C, out = [], fail = (m) => out.push(m), name = (q) => SECS[q.sec] || 'Top';
  if (verbose) console.log(`${C.day}: ${SECS.join(' → ')} · ${P.length} platforms, ${C.CP.length} checkpoints, top at ${top.h.toFixed(1)} m`);
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[i], b = P[i + 1]; let best = null;
    for (const t of TIMES) {
      const sa = G.pkAt(a, t), sb = G.pkAt(b, t + 0.45); if (sa.on === false || sb.on === false) continue;
      const rise = sb.h - sa.h, at = airtime(rise); if (at < 0) continue;
      const gap = Math.max(0, rectDist(corners(a, sa), corners(b, sb, K.LAND))), need = gap / at;
      if (!best || need < best.need) best = { need, gap, rise, t };
    }
    const tag = `${String(i).padStart(2)}→${i + 1} [${name(b)}]`;
    if (!best) { fail(`${tag}: never reachable (too high or never both there)`); continue; }
    const how = best.need <= WALK * 0.8 ? 'walk' : best.need <= SPRINT * 0.85 ? 'SPRINT' : 'IMPOSSIBLE';
    if (verbose) console.log(`  ${tag}: gap ${best.gap.toFixed(2)} m, rise ${best.rise.toFixed(2)} m → needs ${best.need.toFixed(1)} m/s (${how})${b.mv ? (b.mv.dz ? ' lift' : ' moving') : ''}${b.bl ? ' blink' : ''}${b.cp ? ' 🚩' + b.cp : ''}`);
    if (how === 'IMPOSSIBLE') fail(`${tag} is too far (gap ${best.gap.toFixed(2)}, rise ${best.rise.toFixed(2)})`);
  }
  for (let i = 0; i < P.length; i++) for (let j = 0; j < P.length; j++) {
    if (i === j) continue; const a = P[i], b = P[j];
    for (const t of (a.mv || b.mv || a.bl || b.bl) ? TIMES : [0]) {
      const sa = G.pkAt(a, t), sb = G.pkAt(b, t); if (sa.on === false || sb.on === false || sb.h < sa.h) continue;
      if (rectDist(corners(a, sa, K.R), corners(b, sb)) > 0) continue;
      const clear = sb.h - K.T - sa.h; if (clear < K.HEAD + 0.05) { fail(`${j} [${name(b)}] is ${clear.toFixed(2)} m above ${i} [${name(a)}]: no headroom (t=${t.toFixed(2)})`); break; }
    }
  }
  for (let i = 0; i < P.length; i++) for (let j = i + 4; j < P.length; j++) {   /* shortcuts: a jump that skips 3+ platforms */
    const a = P[i], b = P[j], rise = b.h - a.h, at = airtime(rise); if (at < 0 || rise < -2) continue;
    const gap = rectDist(corners(a, a), corners(b, b, K.LAND)); if (gap / at <= SPRINT * 0.9) fail(`shortcut ${i} [${name(a)}]→${j} [${name(b)}] (gap ${gap.toFixed(2)}, rise ${rise.toFixed(2)})`);
  }
  for (const q of P) if (Math.hypot(q.x - C.ax, q.y - C.ay) - Math.hypot(q.sx, q.sy) / 2 - (q.mv ? Math.hypot(q.mv.dx, q.mv.dy) : 0) < K.POLE + K.R) fail('a platform touches the pole');
  for (const q of P) if (Math.hypot(q.x - C.ax, q.y - C.ay) + Math.hypot(q.sx, q.sy) / 2 + (q.mv ? Math.hypot(q.mv.dx, q.mv.dy) : 0) > 15.5) fail('a platform is outside the climb area (16 m)');
  /* a 60 fps run of the Long Jumps: sprinting from 0.3 m behind the edge lands on the next pad (walking must not) */
  const jumpSim = (i, back, v) => { const a = P[i], b = P[i + 1]; let dx = b.x - a.x, dy = b.y - a.y; const L = Math.hypot(dx, dy); dx /= L; dy /= L;
    let x = a.x + dx * (a.sx / 2 - back), y = a.y + dy * (a.sx / 2 - back), z = a.h, vz = JV; const dt = 1 / 60;
    for (let k = 0; k < 200; k++) { const z0 = z; x += dx * v * dt; y += dy * v * dt; vz -= GR * dt; z += vz * dt; if (vz <= 0) { const sp = G.pkSupport(x, y, z0 + 0.12, 0); if (z <= sp.h) return sp.i; } } return -1; };
  for (let i = 0; i + 1 < P.length; i++) if (P[i].kind === 'long' && P[i + 1].kind === 'long' && !P[i + 1].cp) {
    if (jumpSim(i, 0.3, SPRINT) !== i + 1) fail(`long jump ${i}→${i + 1}: a sprint jump misses`);
    if (jumpSim(i, 0.3, WALK) === i + 1) fail(`long jump ${i}→${i + 1}: walking is enough`); }
  return out;
}

const seen = new Map(), t0 = Date.parse(G.pkDayKey() + 'T00:00:00Z'); let bad = 0, badDays = 0;
for (let d = 0; d < DAYS; d++) {
  const day = G.pkDayKey(t0 + d * 86400000); G.pkSetDay(day); const C = G.PARKOUR;
  for (const id of C.order) seen.set(id, (seen.get(id) || 0) + 1);
  if (new Set(C.order).size !== G.PK_PER_DAY) { bad++; console.log(`  ✗ ${day}: a section repeats`); }
  const errs = checkCourse(C, VERBOSE && d === 0);
  if (errs.length) { badDays++; bad += errs.length; if (badDays <= 8) { console.log(`  ✗ ${day} (${C.SECS.join(' → ')}):`); for (const e of errs.slice(0, 4)) console.log('      ' + e); } }
}
for (const S of G.PK_SECTIONS) if (!seen.get(S.id)) { bad++; console.log(`  ✗ section ${S.name} never comes up in ${DAYS} days`); }
console.log(`${DAYS} daily courses checked · sections used: ${G.PK_SECTIONS.map((S) => `${S.icon} ${S.name} ${seen.get(S.id) || 0}`).join(', ')}`);
console.log(bad ? `\n${bad} problem(s) on ${badDays} day(s)` : '\nall good'); process.exit(bad ? 1 : 0);
