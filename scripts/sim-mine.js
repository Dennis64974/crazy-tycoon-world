// ⛏️ Pacing of the Mine: a bot plays the real server module (mine-server.js) on a fake clock, buying what the HUD's "next goal" says.
// Run: node scripts/sim-mine.js [minutes=90] [seed]. Walking 5 m/s, 85% of the time actually digging.
const MINE = require('../shared/mine.js'), make = require('../mine-server.js');
const MIN = +process.argv[2] || 90; let seed = +process.argv[3] || 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
let clock = 1.7e12, keys = 0, lvXp = 0; const t0 = clock, mins = () => ((clock - t0) / 60000).toFixed(1);
const srv = make({ enabled: true, now: () => clock, random: rnd, giveKey: (p, k, n = 1) => { keys += n; }, addXp: (s, x) => { lvXp += x; }, sellMult: () => 1 + 0.01 * Math.min(60, Math.sqrt(lvXp) / 12) });
const s = { p: { mine: { rank: 0, prestige: 0, shards: 0 }, stats: {} } }, H = srv.handlers; H.mineV2Enter(s); const m = s.p.mineV2, r = s.mineV2; m.seed = 4242 + seed;
const wait = (sec) => { clock += sec * 1000; }, log = (t) => console.log(mins().padStart(6) + ' min  ' + String(Math.round(m.maxDepth)).padStart(4) + ' m  ' + t);
let idle = 0, dir = 0, hx = 10, hy = 1, hz = 10, trips = 0, dug = 0, firstSell = 0, nBuy = 0, lastBuy = 0, maxGap = 0;
const at = (x, y, z) => (srv.isMined(m, x, y, z) ? 0 : MINE.blockAt(m.seed, x, y, z));
function dig(x, y, z) { r.x = x + 0.5; r.z = z + 0.5; r.y = Math.max(0, y); r.digBud = 1e9; r.digAt = clock - 1e6;
  const id = at(x, y, z); if (!id) return true; wait(MINE.breakTime(id, m.tool, m.overclock, m.talents, y) / ((r.surgeUntil > clock ? 1.5 : 1) * (r.sporeUntil > clock ? 1.6 : 1)) / 0.85); srv.tick(s); m.deltas; const R = H.mineV2Dig(s, { x, y, z }); if (!R.ok && R.error === 'buried') { srv.markMined(m, x, y, z); return true; } dug++; return R.ok || R.error; }
while (+mins() < MIN && m.prestige < 3) {
  // at the outpost: sell, then buy what the HUD says
  r.x = 10; r.y = 0; r.z = -4; if (MINE.cargoCount(m.cargo)) { const S = H.mineV2Sell(s); trips++; wait(4); if (!firstSell) { firstSell = 1; log('first sale: ' + S.total + ' Shards'); } }
  if (m.drills.length) H.mineV2CollectDrills(s);
  for (let k = 0; k < 12; k++) {
    const g = MINE.nextGoal({ ...srv.view(s.p, s), y: 0 }); if (g.k === 'prestige') { const R = H.mineV2CorePrestige(s); log(`★ CORE PRESTIGE ${m.prestige} (+${R.tokensAwarded} tokens) · ${trips} trips, ${dug} blocks, ${keys} keys`); for (const id of ['exc_speed', 'log_refinery', 'log_cargo', 'exc_speed']) H.mineV2TalentBuy(s, { id }); hx = hz = 10; hy = 1; continue; }
    if (!['tool', 'pack', 'elev', 'suit'].includes(g.k) || m.shards < g.cost) break; const R = H.mineV2Upgrade(s, { kind: g.k, depth: g.depth }); if (!R.ok) break; nBuy++; maxGap = Math.max(maxGap, clock - (lastBuy || t0)); lastBuy = clock; wait(3); if (g.k !== 'pack') log(g.text);
    if (g.k === 'elev' && m.drills.length < 6 && m.shards > MINE.priceOf(MINE.autoDrillSpec(g.depth).cost, m.prestige)) H.mineV2BuyDrill(s, { depth: g.depth });
  }
  for (const k of ['overclock', 'lamp', 'suit']) { const c = k === 'overclock' ? MINE.overclockCost(m.tool, m.overclock) : k === 'lamp' ? MINE.lampUpgradeCost(m.lamp) : MINE.suitSpec(m.suit).cost; if (c && MINE.priceOf(c, m.prestige) < m.shards * 0.4) H.mineV2Upgrade(s, { kind: k }); }
  // down: lift to the deepest stop, else climb back to where we were
  const lift = Math.max(...m.elev); const hd = hy; if (hd - lift > 0) wait(Math.min(20, (hd - lift) / 12)); else { hy = lift + 3; hx = hz = 10; } wait(3);
  for (let n = 0; n < 4000 && +mins() < MIN; n++) {
    if (MINE.cargoCount(m.cargo) >= MINE.packCap(m.pack, m.talents) || r.y < 0.5 && n > 3 && hy > 3) break; if (m.heart) break;
    // best visible-ish ore: value per second within 5 blocks; the goal is depth when the next tool needs it
    let best = null; const g = MINE.nextGoal({ ...srv.view(s.p, s), y: hy, cargoCount: 0 }), needDepth = g.k === 'dig' || g.k === 'heart';
    const v0 = Math.max(...MINE.STRATA[MINE.stratumIndex(hy)].ores.map((o) => MINE.blockInfo(o).value)) * 0.12;
    for (let a = -4; a <= 4; a++) for (let b = -2; b <= 3; b++) for (let c = -4; c <= 4; c++) { const x = hx + a, y = hy + b, z = hz + c, id = at(x, y, z); if (!id || x < 0 || z < 0 || x > 19 || z > 19 || y < 1) continue; const B = MINE.blockInfo(id), val = B.sp === 'crate' ? 400 * m.tool * m.tool : B.rock ? 0 : B.value; if (!val) continue; if (B.reqTier > m.tool + 1) continue;
      const d = Math.abs(a) + Math.abs(b) + Math.abs(c), sc = val / (MINE.breakTime(id, m.tool, m.overclock, m.talents, y) + (d - 1) * MINE.breakTime(MINE.BLOCK_ID[MINE.STRATA[MINE.stratumIndex(y)].ores[0]], m.tool, m.overclock, m.talents, y) + d * 0.2) * (needDepth && b < 0 ? 0.3 : 1); if (sc > v0 && (!best || sc > best.sc)) best = { x, y, z, sc }; }
    let tx, ty, tz; if (m.maxDepth >= 392 && !m.heart && m.tool >= 8) { tx = 10; ty = 400; tz = 10; } else if (best) ({ x: tx, y: ty, z: tz } = best); else if (hy > m.tool * 50 - 4 && m.tool < 8) { const d = [[1, 0], [0, 1], [-1, 0], [0, -1]][dir]; tx = hx + d[0]; tz = hz + d[1]; ty = hy; if (tx < 0 || tz < 0 || tx > 19 || tz > 19 || rnd() < 0.05) { dir = Math.floor(rnd() * 4); tx = hx; tz = hz; if (rnd() < 0.4) ty = Math.max(2, hy - 2); } }   /* deep enough for this drill: tunnel sideways */ else { tx = hx; ty = hy + 1; tz = hz; }
    let stop = false; const dug0 = dug; for (const [ax, i] of [['x', 0], ['z', 2], ['y', 1]]) { const to = [tx, ty, tz][i]; while ([hx, hy, hz][i] !== to && !stop) { const nx = [hx, hy, hz]; nx[i] += Math.sign(to - nx[i]); const R = dig(...nx); wait(0.12); if (R === 'pack_full') { stop = true; break; } [hx, hy, hz] = nx; if (r.y < 0.5) { stop = true; break; } } }
    if (stop) break; idle = dug === dug0 ? idle + 1 : 0; if (idle > 25) { idle = 0; hx = Math.floor(rnd() * 20); hz = Math.floor(rnd() * 20); hy = Math.max(2, hy - Math.floor(rnd() * 12)); wait(5); }
    { const V = srv.view(s.p, s), bd = MINE.sellBreakdown(m.cargo, m.pack, m.talents, m.extra, MINE.runScale(m.prestige) * V.mult); if (MINE.nextGoal({ ...V, y: hy, packValue: bd.total }).k === 'sell') break; }
  }
  wait(2.5);
}
log(`end · Shards ${Math.round(m.shards)} · tool ${m.tool} +${m.overclock} · pack ${m.pack} · suit ${m.suit} · prestige ${m.prestige} · ${trips} trips · ${dug} hits · ${nBuy} buys (longest wait ${(maxGap / 60000).toFixed(1)} min) · ${keys} keys · xp ${Math.round(lvXp)}`);
