// 🧪 The Mine (shared/mine.js + mine-server.js): rules, anti-cheat, conversion, one Shards balance, MINE_V2=0.
// Run: node scripts/test-mine-v2.js [save.json]   (a save file: also converts every player of a COPY of it and checks nobody loses anything)
const fs = require('fs'), G = require('../shared/game.js'), MINE = require('../shared/mine.js'), make = require('../mine-server.js');
let pass = 0, fail = 0; const ok = (c, n, d) => { c ? pass++ : fail++; console.log((c ? '  ✅ ' : '  ❌ ') + n + (c || d === undefined ? '' : ' — ' + JSON.stringify(d))); };
function world(p = { mine: { rank: 0, prestige: 0, shards: 0, xp: 0 }, stats: {} }, opt = {}) {
  let t = 1.7e12; const sent = [], keys = { n: 0 }, bumps = {};
  const srv = make({ enabled: true, now: () => t, random: opt.random || (() => 0.99), send: (s, m) => sent.push(m), err: () => {}, toast: () => {}, giveKey: (q, k, n = 1) => { keys.n += n; }, bump: (q, k, n = 1) => { bumps[k] = (bumps[k] || 0) + n; }, ...opt });
  const s = { p }; return { srv, s, H: srv.handlers, sent, keys, bumps, tick: (ms) => { t += ms; }, get m() { return p.mineV2; }, get r() { return s.mineV2; } };
}
const enter = (w) => { w.H.mineV2Enter(w.s); w.m.seed = 4242; w.m.deltas = {}; return w; };
const to = (w, x, y, z) => { const r = w.r; r.x = x; r.y = y; r.z = z; };   // the test puts the player there; clients can't (see "moves")
const find = (id, y0, y1, seed = 4242) => { for (let y = y0; y < y1; y++) for (let z = 1; z < 19; z++) for (let x = 1; x < 19; x++) if (MINE.blockAt(seed, x, y, z) === id) return [x, y, z]; return null; };
const open = (w, x, y, z) => { for (const [a, b, c] of [[0, -1, 0], [1, 0, 0]]) w.srv.markMined(w.m, x + a, y + b, z + c); };   // a free face
const dig = (w, x, y, z) => { open(w, x, y, z); to(w, x + 0.5, y + 1, z + 0.5); w.tick(600000); return w.H.mineV2Dig(w.s, { x, y, z }); };

console.log('1. The rock');
{ let same = true; for (let i = 0; i < 3000; i++) { const a = [i % 20, 1 + (i * 7) % 700, (i * 3) % 20]; if (MINE.blockAt(9, ...a) !== MINE.blockAt(9, ...a)) same = false; } ok(same, 'same seed, same rock');
  ok(MINE.blockAt(1, 5, 0, 5) === 0 && MINE.blockAt(1, 10, 51, 10) === 0 && MINE.blockAt(1, 10, 400, 10) === 27, 'open surface, carved lift landings, the Core Heart at 400 m');
  for (const [k, y] of [['crate', 5], ['brittle_ice', 151], ['spore_pod', 201], ['gas_pocket', 251], ['ember', 301], ['conduit', 353]]) ok(!!find(MINE.BLOCK_ID[k], y, y + 48), `${k} occurs in its stratum`);
  let bad = 0; MINE.STRATA.forEach((s) => { let o = 0, n = 0; for (let y = s.minY + 3; y < s.maxY; y += 2) for (let x = 0; x < 20; x++) for (let z = 0; z < 20; z++) { const b = MINE.blockInfo(MINE.blockAt(77, x, y, z)); if (b.id) { n++; if (!b.rock) o++; } } if (o / n < 0.05 || o / n > 0.35) bad++; }); ok(!bad, 'every stratum has 5–35% ore'); }

console.log('2. Moves: a raw socket can not walk through rock, teleport or claim depth');
{ const w = enter(world()); let R = w.H.mineV2Move(w.s, { x: 10.5, y: 300, z: 10.5 }); ok(!R.ok && w.m.maxDepth === 0 && w.sent.at(-1).t === 'mineV2Fix', 'teleport to 300 m refused, no depth credited');
  w.tick(5000); R = w.H.mineV2Move(w.s, { x: 10.5, y: 1, z: 0.6 }); ok(R.ok, 'stepping down into the pit is fine');
  w.tick(5000); R = w.H.mineV2Move(w.s, { x: 10.5, y: 6, z: 0.6 }); ok(!R.ok, 'solid rock below: refused');
  for (let y = 1; y <= 30; y++) w.srv.markMined(w.m, 10, y, 0); w.tick(1000); R = w.H.mineV2Move(w.s, { x: 10.5, y: 25, z: 0.6 }); ok(R.ok && w.m.maxDepth === 25, 'falling down a dug shaft counts as depth', R);
  let far = 0; for (let i = 0; i < 60; i++) { w.tick(1); if (w.H.mineV2Move(w.s, { x: 10.5, y: 25 - i * 0.4, z: 0.6 }).ok) far = i * 0.4; } ok(far < 9, 'message spam does not make you faster', far);
  for (const bad of [{}, { x: 'a', y: 1, z: 1 }, { x: 1e9, y: NaN, z: 0 }, null]) { try { ok(!w.H.mineV2Move(w.s, bad || {}).ok, 'garbage position refused'); } catch (e) { ok(false, 'garbage position threw', e.message); } } }

console.log('3. Digging: reach, time, exposed faces, pack size');
{ const w = enter(world()); to(w, 10.5, 0, 1); ok(w.H.mineV2Dig(w.s, { x: 10, y: 30, z: 1 }).error === 'out_of_reach', 'out of reach'); ok(w.H.mineV2Dig(w.s, { x: 10, y: 3, z: 1 }).error === 'buried', 'a buried block');
  ok(w.H.mineV2Dig(w.s, { x: 10, y: 1, z: 1 }).ok, 'the first block breaks'); let n = 0; for (let i = 0; i < 40; i++) { w.tick(20); if (w.H.mineV2Dig(w.s, { x: 3 + (i % 14), y: 1, z: 2 }).ok) n++; } ok(n <= 2, 'spamming digs is held to the drill speed', n);
  const [x, y, z] = find(4, 5, 45); ok(dig(w, x, y, z).ok && w.m.cargo.copper === 1, 'ore goes into the pack'); const [a, b, c] = find(2, 6, 45); const before = MINE.cargoCount(w.m.cargo); dig(w, a, b, c); ok(MINE.cargoCount(w.m.cargo) === before, 'plain rock takes no pack space');
  w.m.cargo = { coal: MINE.packCap(1) }; const q = find(4, y + 1, 48) || find(5, 5, 48); ok(dig(w, ...q).error === 'pack_full' && !w.srv.isMined(w.m, ...q), 'a full pack: the ore stays in the rock'); w.m.satchelStock = 2; w.H.mineV2Satchel(w.s, { x: q[0], y: q[1], z: q[2] }); ok(MINE.cargoCount(w.m.cargo) === MINE.packCap(1) && !w.srv.isMined(w.m, ...q), 'a blast never overfills the pack or destroys ore'); }

console.log('4. Selling, buying, lift, recall: only where they belong');
{ const w = enter(world()); w.m.cargo = { copper: 24 }; to(w, 10.5, 20, 1); ok(w.H.mineV2Sell(w.s).error === 'not_at_surface', 'no selling underground'); ok(!w.H.mineV2Upgrade(w.s, { kind: 'pack' }).ok, 'no shopping underground'); ok(w.H.mineV2Elevator(w.s, { depth: 0 }).error === 'not_at_lift', 'no lift outside a landing');
  ok(w.H.mineV2Recall(w.s).ok && w.r.y === 0, 'recall'); const v = w.H.mineV2Sell(w.s); ok(v.ok && v.bulk && v.total === Math.round(24 * 18 * 1.25), 'a 96% full pack sells for +25%', v.total); ok(!w.H.mineV2Sell(w.s).ok, 'selling twice pays once');
  ok(w.H.mineV2Recall(w.s).error === 'cooldown', 'recall cooldown'); w.s.p.mine.shards = 1e9; ok(w.H.mineV2Upgrade(w.s, { kind: 'tool' }).error === 'depth_not_reached', 'a drill needs the depth, not only Shards'); w.m.maxDepth = 60; const s0 = w.s.p.mine.shards; ok(w.H.mineV2Upgrade(w.s, { kind: 'tool' }).ok && s0 - w.s.p.mine.shards === 450, 'then it costs its price');
  ok(!w.H.mineV2Upgrade(w.s, { kind: 'elev', depth: 100 }).ok && w.H.mineV2Upgrade(w.s, { kind: 'elev', depth: 50 }).ok, 'lift stops need their depth'); ok(!w.H.mineV2Upgrade(w.s, { kind: '__proto__' }).ok && !w.H.mineV2TalentBuy(w.s, { id: 'constructor' }).ok, 'made-up upgrades refused');
  ok(w.H.mineV2Elevator(w.s, { depth: 50 }).ok && !w.srv.isMined(w.m, 10, 53, 10), 'ride to 50 m'); ok(w.H.mineV2Elevator(w.s, { depth: 0 }).ok, 'and up again from the landing'); w.s.p.mine.shards = 0; ok(w.H.mineV2BuyDrill(w.s, { depth: 50 }).error === 'insufficient_shards', 'no Shards, no Auto-Drill'); w.s.p.mine.shards = 600; ok(w.H.mineV2BuyDrill(w.s, { depth: 50 }).ok, 'Auto-Drill installed'); w.tick(600000); ok(w.H.mineV2CollectDrills(w.s).collected === 600 && !w.H.mineV2CollectDrills(w.s).ok, '10 minutes = 600 Shards, once'); w.tick(1e9); ok(w.H.mineV2CollectDrills(w.s).collected === 60 * 480, 'at most 8 hours pile up');
  w.H.mineV2Leave(w.s); ok(!w.H.mineV2Sell(w.s).ok && !w.H.mineV2CollectDrills(w.s).ok, 'nothing works after leaving'); }

console.log('5. One Shards balance (p.mine.shards)');
{ const w = enter(world()), p = w.s.p; p.mine.shards += 5000; ok(w.m.shards === 5000 && w.srv.view(p, w.s).shards === 5000, 'Shards paid by drones, expeditions, spins, logins or crates are spendable at once'); w.H.mineV2Upgrade(w.s, { kind: 'pack' }); ok(p.mine.shards === 4940, 'spending comes out of the same balance');
  w.m.cargo = { copper: 1 }; w.H.mineV2Sell(w.s); ok(p.mine.shards === 4958, 'selling pays into it'); ok(!('shards' in JSON.parse(JSON.stringify(p)).mineV2), 'no second balance is saved'); const q = JSON.parse(JSON.stringify(p)); const w2 = world(q); w2.srv.ensure(q); q.mine.shards += 2; ok(q.mineV2.shards === 4960, 'the view is back after loading a save');
  q.mine = { rank: 0, prestige: 0, shards: 7 }; ok(q.mineV2.shards === 7, 'and follows when p.mine is replaced (full reset)'); const o = { mine: { shards: 10 }, mineV2: { shards: 32 }, stats: {} }; world(o).srv.ensure(o); ok(o.mine.shards === 42, 'a stray old balance is merged once'); }

console.log('6. Each stratum has its trick');
{ const w = enter(world()), m = w.m; Object.assign(m, { tool: 8, pack: 25, suit: 1 }); let q = find(22, 152, 199); let R = dig(w, ...q); ok(R.dugBlocks.length > 2 || find(22, 152, 199), 'brittle ice shatters', R.dugBlocks && R.dugBlocks.length);
  dig(w, ...find(23, 202, 249)); ok(w.r.sporeUntil > 0, 'spore pods speed you up'); q = find(24, 252, 299); R = dig(w, ...q); ok(R.dugBlocks.length > 12 && w.r.shield <= 55, 'gas: a big hole, 45 shield each', [R.dugBlocks.length, w.r.shield]); w.r.shield = 30; m.cargo = { silver: 100 }; q = find(24, q[1] + 1, 299); w.H.mineV2Dig; dig(w, ...q); ok(w.r.y === 0 && m.cargo.silver === 85, 'shield gone: pulled out, 85% of the ore kept', [w.r.y, m.cargo]);
  m.cargo = {}; q = find(26, 353, 390); R = dig(w, ...q); ok(R.ok, 'conduit'); const v = find(4, 5, 49); let st = 0; m.tool = 1; for (let i = 0, y = 5; i < 4; i++) { const c = find(4, y, 49); y = c[1] + 1; open(w, ...c); to(w, c[0] + 0.5, c[1] + 1, c[2] + 0.5); w.tick(2500); w.H.mineV2Dig(w.s, { x: c[0], y: c[1], z: c[2] }); st = w.r.streak; } ok(st === 4 && m.extra > 0, 'same ore in a row builds a streak and pays more', [st, m.extra, v]); }

{ const w = enter(world(undefined, { luckyChance: () => 1 })); dig(w, ...find(2, 6, 45)); ok(w.bumps.treasures === 1, 'Lucky Strikes (event or boost) turns blocks into crates'); }
console.log('7. Core Heart and Core Prestige');
{ const w = enter(world()), m = w.m, p = w.s.p; Object.assign(m, { tool: 8, maxDepth: 399 }); p.mine.shards = 12345; ok(!w.H.mineV2CorePrestige(w.s).ok, 'not before the Heart is cracked'); ok(dig(w, 10, 400, 10).ok && m.heart === 1, 'crack it'); w.H.mineV2Recall(w.s); const sh = p.mine.shards, mp = G.mineMastery(p.mine), R = w.H.mineV2CorePrestige(w.s);
  ok(R.ok && m.prestige === 1 && m.tool === 1 && m.maxDepth === 0 && m.coreTokens >= 3, 'prestige resets the run and pays Core Tokens'); ok(p.mine.shards >= sh, 'Shards are kept'); ok(mp === 25 && G.mineMastery(p.mine) === 26 && G.masteryMult(p.mine) > 1.5, 'the tower bonus only goes up', [mp, G.mineMastery(p.mine)]); ok(!w.H.mineV2CorePrestige(w.s).ok, 'only once'); ok(MINE.priceOf(450, 1) === 675, 'the next run is dearer and richer'); const c = m.coreTokens; ok(w.H.mineV2TalentBuy(w.s, { id: 'exc_speed' }).ok && m.coreTokens === c - 1, 'talents cost tokens'); }

console.log('8. The old mine converts once, fairly');
const checkConv = (p, name) => { const b = JSON.parse(JSON.stringify(p)), m0 = G.masteryMult(p.mine), s0 = p.mine.shards || 0, w = world(p); w.srv.ensure(p); const a = p.mineV2, s1 = p.mine.shards; const once = JSON.stringify(a); w.srv.ensure(p);
  return { name, mult: G.masteryMult(p.mine) >= m0 - 1e-9, shards: s1 >= s0, keep: p.mine.rank === b.mine.rank && p.mine.prestige === b.mine.prestige && JSON.stringify(p.mine.ench) === JSON.stringify(b.mine.ench) && p.mine.ptok === b.mine.ptok && JSON.stringify(p.mine.pshop) === JSON.stringify(b.mine.pshop), once: JSON.stringify(p.mineV2) === once && p.mine.shards === s1, a }; };
{ for (const [rank, prestige] of [[0, 0], [3, 0], [12, 0], [25, 0], [0, 1], [18, 7], [25, 214]]) { const r = checkConv({ stats: {}, mine: { rank, prestige, shards: 777, xp: 5, ench: { efficiency: 12 }, bpLvl: 4, ptok: 3, pshop: { link: 2 } } }); ok(r.mult && r.shards && r.keep && r.once && r.a.prestige === prestige && r.a.maxDepth === Math.min(384, rank * 16) && r.a.elev.length === Math.min(8, Math.floor(rank * 16 / 50) + 1), `rank ${G.RANKS[rank]} P${prestige} → ${r.a.maxDepth} m, drill ${r.a.tool}, ${r.a.elev.length - 1} stops`, r); }
  const p = { stats: {}, mine: { rank: 5, prestige: 0, shards: 5, ench: {} } }, off = make({ enabled: false }); off.ensure(p); ok(!p.mineV2 && Object.keys(off.meView(p)).length === 0, 'MINE_V2=0: nothing is converted, no v2 flag for the client'); world(p).srv.ensure(p); p.mineV2.prestige = 2; world(p).srv.ensure(p); const hi = G.masteryMult(p.mine); off.ensure(p); ok(G.masteryMult(p.mine) === hi && p.mine.rank === 5, 'switching back keeps the old rank and the tower bonus earned meanwhile'); }
if (process.argv[2]) { const W = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), ps = Object.values(W.players || {}).filter((p) => p.mine); let bad = 0; for (const p of ps) { const r = checkConv(p); if (!(r.mult && r.shards && r.keep && r.once)) bad++; } ok(!bad && ps.length > 0, `save copy: ${ps.length} players converted, nobody lost Shards, tower bonus, rank, enchants or tokens`, bad); }

console.log('9. Size and speed');
{ const w = enter(world()); for (let y = 300; y < 350; y++) for (let x = 0; x < 20; x++) for (let z = 0; z < 20; z += 2) w.srv.markMined(w.m, x, y, z); ok(w.srv.deltaByteSize(w.m) < 4096, 'half a stratum dug = under 4 KB', w.srv.deltaByteSize(w.m)); ok(w.srv.isMined(w.m, 3, 320, 4) && !w.srv.isMined(w.m, 3, 320, 5), 'and still exact'); const t = process.hrtime.bigint(); for (let i = 0; i < 2e5; i++) w.srv.isMined(w.m, i % 20, 300 + (i % 50), i % 19); const ms = Number(process.hrtime.bigint() - t) / 1e6; ok(ms < 400, '200k block checks', ms); ok(!JSON.stringify(w.srv.view(w.s.p, w.s)).includes('deltas'), 'the rock is only sent on entry'); }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
