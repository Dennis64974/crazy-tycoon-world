// 🐱 PURR TYCOON: the server side (rules + engine: shared/purr.js, design: PURR-DESIGN.md). server.js creates it once:
//   const purr = makePurr({ G, send, err, sessions });  then uses purr.ensure(p) (ensurePlayer), purr.login(p) (on login),
//   purr.logout(s) (on disconnect), purr.handlers (purrOpen, purrClose, purrPet, purrBuy, purrSell, purrUp, purrDot).
// The client shows a full-screen panel and interpolates; the server owns the numbers:
//   settle on demand (P.settle by elapsed time, no per-player loop): full rate while you are online, the tower's offline rate
//   (G.offlineRate) for the time you were away. Pets come in batches and pass a token bucket (P.PET_RATE / s, extra are ignored).
//   The Golden Laser Dot is spawned by a 1 s timer only while the panel is open (s.inPurr); a claim must name the live dot.
// RULES FOR EVERY HANDLER (the client is untrusted): validate every field of m before changing anything.
const P = require('./shared/purr.js');

module.exports = function makePurr(ctx) {
  const { G, send, err, sessions } = ctx;
  const now = () => Date.now(), rnd = Math.random;
  const DOT_MS = +process.env.PURR_DOT_MS || 0;   /* test hook: a dot every N ms instead of 5-15 min */
  const gap = (r) => DOT_MS || P.goldGap(rnd, r);
  const FORT_CHANCE = +process.env.PURR_FORT_CHANCE || 1 / 240;   /* S6: a fortune about every 4 min (test hook) */
  if (process.env.PURR_TUNA_MS) P.TUNA.ms = +process.env.PURR_TUNA_MS;   /* test hook: a Golden Tuna Can every N ms */
  // S5/B40 Meow-ket: one global price list (17 commodities; not saved; restart starts fresh). Random walk with mean reversion.
  const MKT = { p: P.GOODS.map((g, i) => g[2] || (10 + 8 * i)), at: 0 };
  function mktStep() { MKT.p = MKT.p.map((x, i) => { const base = P.GOODS[i][2] || (10 + 8 * i); return Math.max(1, Math.round((x + (rnd() - 0.5) * (2 + i * 0.8) + (base - x) * 0.05) * 100) / 100); }); MKT.at = now(); }
  const ok = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);

  // ---- save: p.purr is created the first time the panel opens ----
  function ensure(p) {
    if (!p.purr) return; const r = p.purr, d = P.newPurr(now());
    r.er ??= r.e;   /* S3: saves from before ascension: this run = all time */
    for (const k of Object.keys(d)) r[k] ??= d[k];
    r.at = r.at.filter((id) => ok(P.ASTRAL, id)); r.sl = r.sl.filter((id) => ok(P.UP, id)); if (r.aura && !ok(P.AURAS, r.aura)) r.aura = '';
    r.gr = r.gr.filter((x) => typeof x === 'number' && x >= 0).slice(0, P.GREM.max);   /* S4 */
    if (!Array.isArray(r.lv)) r.lv = []; if (!Array.isArray(r.pa) || r.pa.length !== 3) r.pa = ['', '', '']; r.pa = r.pa.map((g) => (ok(P.GODS, g) ? g : ''));   /* S5 */
    if (!Array.isArray(r.gn)) r.gn = [];
    if (!Array.isArray(r.gds)) r.gds = []; r.gds = r.gds.filter((id) => ok(P.PLANTS, id));
    if (r.gs && !r.gds.includes('gold')) r.gds.push('gold'); if (r.gds.includes('gold')) r.gs = 1;
    if (!r.mk || !Array.isArray(r.mk.h)) r.mk = { h: Array(P.GOODS.length).fill(0), b: 0 };
    while (r.mk.h.length < P.GOODS.length) r.mk.h.push(0); if (r.mk.h.length > P.GOODS.length) r.mk.h.length = P.GOODS.length;
    r.tr = (Array.isArray(r.tr) ? r.tr : []).filter((id) => ok(P.TREATS, id)); r.fo = (Array.isArray(r.fo) ? r.fo : []).filter((id) => ok(P.FORT, id));   /* S6 */
    if (r.ss && !(Array.isArray(r.ss) && ok(P.SEASONS, r.ss[0]))) r.ss = null;
    r.u = r.u.filter((id) => ok(P.UP, id)); r.a = r.a.filter((id) => ok(P.ACH_BY, id)); r.n.length = Math.min(r.n.length, P.UNITS.length);
  }
  function settle(p, rate = 1) { const r = p.purr; P.settle(r, now(), rate); return P.newAch(r); }
  function login(p) { if (!p.purr) return; ensure(p); p.purr.aw += P.settle(p.purr, now(), Math.min(1, G.offlineRate(p) + P.offBonus(p.purr))); P.newAch(p.purr); }
  function logout(s) { if (s.p.purr) settle(s.p); s.inPurr = false; s.purrDot = null; }

  const state = (r) => ({ b: r.b, e: r.e, n: r.n, u: r.u, a: r.a, pets: r.pets, pp: r.pp, gd: r.gd, bf: r.bf, t: r.t,
    er: r.er, pl: r.pl, gh: r.gh, asc: r.asc, at: r.at, sl: r.sl, aura: r.aura, rt: r.rt, gr: r.gr, sp: r.sp, spn: r.spn, grp: r.grp, rd: r.rd,
    tc: r.tc, tt: r.tt, lv: r.lv, sb: r.sb, pa: r.pa, ch: r.ch, gn: r.gn, gs: r.gs, gds: r.gds, mk: r.mk,
    ss: r.ss, tr: r.tr, sc: r.sc, fo: r.fo, sold: r.sold });
  const dotView = (d) => d && { id: d.id, until: d.until, x: d.x, y: d.y, red: d.red || undefined };
  const bought = (r, id) => { if (P.UP[id].k === 'res') r.rt = now() + P.researchMs(r); };   /* S4: the lab needs time before the next step */
  function full(s, newA, extra) { send(s, { t: 'purr', r: state(s.p.purr), now: now(), dot: dotView(s.purrDot), mkt: MKT.p, newA: newA && newA.length ? newA : undefined, ...extra }); }
  const live = (s) => { if (!s.inPurr || !s.p.purr) { send(s, { t: 'purrReopen' }); return false; }   /* e.g. after a reconnect: the client opens again */ return true; };

  // ---- golden dot timer (only sessions with the panel open) ----
  setInterval(() => {
    const t = now();
    for (const s of sessions.values()) {
      if (!s.inPurr || s.cleaned) continue;
      const pr = s.p.purr;   /* S4: Hairball Gremlins latch on while the panel is open and the Catpocalypse is on */
      if (s.purrFort && t > s.purrFort.until) { s.purrFort = null; send(s, { t: 'purrFort', id: null }); }   /* S6 Fortune Whiskers */
      if (pr && !s.purrFort && P.hasN(pr, 'f1') && rnd() < FORT_CHANCE) { const left = Object.keys(P.FORT).filter((id) => !pr.fo.includes(id) && (id[1] !== 'x' || +id.slice(2) <= P.revealed(pr)));
        if (left.length) { s.purrFort = { id: left[Math.floor(rnd() * left.length)], until: t + 20e3 }; send(s, { t: 'purrFort', id: s.purrFort.id }); } }
      if (pr && P.stage(pr, t) > 0 && pr.gr.length < P.GREM.max && rnd() < P.GREM.chance) { P.settle(pr, t, 1); pr.gr.push(0); full(s, P.newAch(pr), { grem: 1 }); }
      if (s.purrDot && t > s.purrDot.until) { s.purrDot = null; s.purrNext = t + gap(s.p.purr); send(s, { t: 'purrDotOff' }); }
      if (!s.purrDot && t >= s.purrNext) {
        s.purrDot = { id: 1 + Math.floor(rnd() * 1e9), at: t, until: t + (pr ? P.goldLife(pr) : P.GOLD.life), x: rnd(), y: rnd(), red: !!pr && rnd() < P.stage(pr, t) / 3 };
        send(s, { t: 'purrDotOn', dot: dotView(s.purrDot), now: t });
      }
    }
  }, 1000).unref?.();
  setInterval(() => { mktStep(); for (const s of sessions.values()) if (s.inPurr && !s.cleaned && s.p.purr && P.miniOpen(s.p.purr, 'market')) send(s, { t: 'purrMkt', p: MKT.p }); }, 60e3).unref?.();

  const handlers = {
    purrOpen(s) {
      const p = s.p, first = !p.purr; if (first) { p.purr = P.newPurr(now()); if (process.env.DEV_CASH) p.purr.b = +process.env.DEV_CASH; if (process.env.DEV_PURR_E) p.purr.e = p.purr.er = +process.env.DEV_PURR_E; } ensure(p);   /* DEV_CASH: test money, like the tower */
      const newA = settle(p); s.inPurr = true; s.purrTok = P.PET_BURST; s.purrTokAt = now(); s.purrNext ??= now() + gap(p.purr);
      const away = p.purr.aw; p.purr.aw = 0; full(s, newA, { away: away > 0 ? away : undefined, first: first || undefined });
    },
    purrClose(s) { if (s.p.purr && s.inPurr) settle(s.p); s.inPurr = false; s.purrDot = null; },
    purrPet(s, m) {   // m.n = clicks since the last batch, m.seq = the client's batch number (echoed back)
      if (!live(s)) return; const n = m && m.n, seq = m && m.seq;
      if (!Number.isInteger(n) || n < 1 || n > 100 || !Number.isInteger(seq)) return;
      const t = now(), r = s.p.purr; s.purrTok = Math.min(P.PET_BURST, s.purrTok + (t - s.purrTokAt) / 1000 * P.PET_RATE); s.purrTokAt = t;
      const k = Math.min(n, Math.floor(s.purrTok)); s.purrTok -= k;
      P.settle(r, t, 1); const per = P.ppc(r, t), g = k * per; P.gain(r, g); r.pp += g; r.pets += k;
      const newA = P.newAch(r);
      if (newA.length) full(s, newA, { seq }); else send(s, { t: 'purrSync', seq, k, b: r.b, e: r.e, er: r.er, pp: r.pp, pets: r.pets, now: t });
    },
    purrBuy(s, m) {
      if (!live(s)) return; const u = m && m.u, k = m && m.k, r = s.p.purr;
      if (!Number.isInteger(u) || u < 0 || u >= P.UNITS.length || ![1, 10, 100].includes(k)) return;
      settle(s.p); const cost = P.bulkCost(u, P.cnt(r, u), k, r);
      if (r.b < cost) return err(s, `Not enough purrs (${G.fmt(cost)} needed).`);
      r.b -= cost; while (r.n.length <= u) r.n.push(0); r.n[u] += k;
      full(s, P.newAch(r), { buy: u });
    },
    purrSell(s, m) {   // m.k = 1 / 10 / 100 or -1 (max); refund 25% of each unit's effective price
      if (!live(s)) return; const u = m && m.u, r = s.p.purr;
      if (!Number.isInteger(u) || u < 0 || u >= P.UNITS.length || ![1, 10, 100, -1].includes(m.k)) return;
      settle(s.p); const have = P.cnt(r, u), k = m.k === -1 ? have : Math.min(m.k, have);
      if (k < 1) return err(s, 'You have none to rehome.');
      const back = P.sellValue(u, have, k, r); r.n[u] = have - k; r.b += back; P.onSold(r, k, now()); r.sold = (r.sold || 0) + k;
      full(s, [], { sold: u });
    },
    purrUp(s, m) {
      if (!live(s)) return; const id = m && m.id, r = s.p.purr;
      if (!ok(P.UP, id)) return;
      settle(s.p); if (!P.available(r, id)) return err(s, 'That upgrade is not available.');
      const U = P.UP[id]; if (r.b < U.cost) return err(s, `Not enough purrs (${G.fmt(U.cost)} needed).`);
      r.b -= U.cost; r.u.push(id); bought(r, id);
      full(s, P.newAch(r), { up: id });
    },
    purrDot(s, m) {
      if (!live(s)) return; const d = s.purrDot, t = now(), r = s.p.purr;
      if (!d || !m || m.id !== d.id || t > d.until + 300 || t < d.at + 200) return err(s, '✨ That dot got away.');
      s.purrDot = null; s.purrNext = t + gap(r); P.settle(r, t, 1);
      const eff = P.rollGold(rnd, d.red); let gain = 0; if (d.red) r.rd = (r.rd || 0) + 1;
      if (eff === 'shelf') { gain = -P.shelfLoss(r, t); r.b += gain; } else
      if (eff === 'lucky') { gain = P.luckyGain(r, t); P.gain(r, gain); } else P.addBuff(r, eff, t);
      r.gd++;
      let mouse = 0; if (P.seasonOn(r, t) === 'xmas') { mouse = P.basePps(r) * 60; P.gain(r, mouse); }   /* S6: a Reindeer Mouse rides along */
      const treat = P.dropTreat(r, t, rnd, 'dot');
      full(s, P.newAch(r), { gold: { eff, gain, mouse: mouse || undefined }, treat: treat || undefined });
    },
    // ---- S6 Seasons, Santa Claws, Fortune Whiskers (claude-k) ----
    purrSeason(s, m) {   // m.id = season ('' ends it); needs the Calendar Scratcher
      if (!live(s) || !m) return; const r = s.p.purr, id = m.id;
      if (!P.hasN(r, 'c1')) return err(s, 'Buy the Calendar Scratcher in the Astral Cat Tree first.');
      if (id !== '' && !ok(P.SEASONS, id)) return; settle(s.p);
      r.ss = id ? [id, now() + P.SEASON_MS] : null;
      full(s, [], { season: id });
    },
    purrSanta(s) {
      if (!live(s)) return; const r = s.p.purr; settle(s.p);
      if (P.seasonOn(r, now()) !== 'xmas') return err(s, 'Santa Claws only grows during Cattitude Christmas.');
      if ((r.sc || 0) >= P.SANTA.length) return; const c = P.santaCost(r.sc || 0);
      if (r.b < c) return err(s, `Not enough purrs (${G.fmt(c)} needed).`); r.b -= c; r.sc = (r.sc || 0) + 1;
      full(s, P.newAch(r), { santa: r.sc });
    },
    purrFortune(s, m) {
      if (!live(s)) return; const f = s.purrFort, r = s.p.purr;
      if (!f || !m || m.id !== f.id || now() > f.until + 300) return err(s, '🔮 That fortune faded.');
      s.purrFort = null; settle(s.p); if (!r.fo.includes(f.id)) r.fo.push(f.id);
      full(s, P.newAch(r), { fortune: f.id });
    },
    // ---- S5 Golden Tuna Cans, unit levels, minigames (claude-k) ----
    purrLevel(s, m) {   // spend lv+1 Golden Tuna Cans on unit m.u
      if (!live(s) || !m || !Number.isInteger(m.u) || m.u < 0 || m.u >= P.UNITS.length) return; const r = s.p.purr; settle(s.p);
      const L = P.lvOf(r, m.u); if (L >= 10) return err(s, 'That unit is at the top level (10).');
      if ((r.tc || 0) < L + 1) return err(s, `Needs ${L + 1} Golden Tuna Can${L ? 's' : ''}.`);
      r.tc -= L + 1; while (r.lv.length <= m.u) r.lv.push(0); r.lv[m.u] = L + 1;
      if (m.u === P.MINI.spell.u && !r.sb) r.sb = { m: P.maxMana(r), t: now() };   /* the Spellbook opens with full mana */
      full(s, P.newAch(r), { lvl: m.u });
    },
    purrCast(s, m) {
      if (!live(s)) return; const id = m && m.id, r = s.p.purr, t = now();
      if (!ok(P.SPELLS, id) || !P.miniOpen(r, 'spell')) return; settle(s.p);
      if (!P.cast(r, id, t)) return err(s, 'Not enough mana.');
      let gain = 0;
      if (id === 'red') { s.purrDot = { id: 1 + Math.floor(rnd() * 1e9), at: t, until: t + P.goldLife(r), x: rnd(), y: rnd(), red: false }; send(s, { t: 'purrDotOn', dot: dotView(s.purrDot), now: t }); }
      else if (id === 'conj') { gain = Math.min(r.b * 0.15, P.basePps(r) * 1800); P.gain(r, gain); }
      else if (id === 'haste') P.addBuff(r, 'haste', t);
      r.sbc = (r.sbc || 0) + 1;
      full(s, P.newAch(r), { cast: { id, gain } });
    },
    purrGod(s, m) {   // m.i = slot 0..2, m.id = spirit ('' empties); a spirit sits in one slot only
      if (!live(s) || !m) return; const r = s.p.purr, i = m.i, id = m.id;
      if (!P.miniOpen(r, 'pantheon') || !Number.isInteger(i) || i < 0 || i > 2 || (id !== '' && !ok(P.GODS, id))) return;
      settle(s.p); r.pa = r.pa.map((g) => (g === id ? '' : g)); r.pa[i] = id;
      full(s, [], { god: i });
    },
    purrPlant(s, m) {   // m.c = cell, m.id = plant (empty cell) — or m.id = '' to harvest / clear the cell
      if (!live(s) || !m) return; const r = s.p.purr, c = m.c, id = m.id, t = now();
      if (!P.miniOpen(r, 'garden') || !Number.isInteger(c) || c < 0 || c >= P.gardenSize(r) ** 2) return; settle(s.p);
      while (r.gn.length < P.gardenSize(r) ** 2) r.gn.push(null);
      const cur = r.gn[c];
      if (id === '') { if (!cur) return; let gain = 0, seeds = [];
        if (P.ripe(cur, t)) { const Pl = P.PLANTS[cur[0]]; if (Pl && Pl.harv) { gain = P.basePps(r) * Pl.harv; P.gain(r, gain); }
          seeds = P.tryCross(r, c, t, rnd); }
        r.gn[c] = null; r.hv = (r.hv || 0) + (P.ripe(cur, t) ? 1 : 0);
        return full(s, P.newAch(r), { harvest: { gain, seed: seeds.includes('gold'), seeds: seeds.length ? seeds : undefined } }); }
      if (!ok(P.PLANTS, id) || cur) return; if (!P.hasSeed(r, id)) return err(s, 'You have not found that seed yet.');
      const cost = P.plantCost(r, id); if (r.b < cost) return err(s, `Not enough purrs (${G.fmt(cost)} needed).`);
      r.b -= cost; r.gn[c] = [id, t]; full(s, [], { plant: c });
    },
    purrMk(s, m) {   // m.g = fish index, m.k = amount (>0 buy, <0 sell); m.k = -1e9 sells everything of that fish
      if (!live(s) || !m) return; const r = s.p.purr, g = m.g, k = m.k;
      if (!P.miniOpen(r, 'market') || !Number.isInteger(g) || g < 0 || g >= P.GOODS.length || !Number.isInteger(k) || k === 0 || Math.abs(k) > 1e9) return;
      settle(s.p); const h = r.mk.h, $ = P.dollar(r), price = MKT.p[g];
      if (k > 0) { const room = P.mkCap(r) - h[g]; if (k > room) return err(s, `Your warehouse holds ${P.mkCap(r)} of each fish.`);
        const cost = k * price * $ * (1 + P.mkFee(r)); if (r.b < cost) return err(s, `Not enough purrs (${G.fmt(cost)} needed).`); r.b -= cost; h[g] += k; }
      else { const q = Math.min(h[g], -k); if (q < 1) return; const back = q * price * $; P.gain(r, back); h[g] -= q; r.mks = (r.mks || 0) + 1; }
      full(s, P.newAch(r), { mk: g });
    },
    purrBroker(s) {
      if (!live(s)) return; const r = s.p.purr; if (!P.miniOpen(r, 'market')) return; settle(s.p);
      if (r.mk.b >= 20) return err(s, 'You have all 20 Siamese Brokers.'); const c = P.brokerCost(r);
      if (r.b < c) return err(s, `Not enough purrs (${G.fmt(c)} needed).`); r.b -= c; r.mk.b++;
      full(s, [], { broker: 1 });
    },
    // ---- S4 Catpocalypse (claude-k) ----
    purrPop(s, m) {   // m.i = gremlin index, or -1 = pop them all
      if (!live(s) || !m || !Number.isInteger(m.i)) return; const r = s.p.purr; settle(s.p);
      if (m.i < -1 || m.i >= r.gr.length || !r.gr.length) return;
      let g = 0, k = 0; if (m.i === -1) { while (r.gr.length) { g += P.popGrem(r, 0); k++; } } else { g = P.popGrem(r, m.i); k = 1; }
      let treat = ''; for (let j = 0; j < k && !treat; j++) treat = P.dropTreat(r, now(), rnd, 'grem');
      full(s, P.newAch(r), { pop: { k, g }, treat: treat || undefined });
    },
    purrSpray(s) {   // Catnip Spray: pacify for P.SPRAY.ms (needs the Nine-Lives Pact)
      if (!live(s)) return; const r = s.p.purr; settle(s.p);
      if (!P.has(r, 'rs6')) return err(s, 'Research the Nine-Lives Pact first.');
      if ((r.sp || 0) > now()) return err(s, 'The cats are already calm.');
      const c = P.sprayCost(r); if (r.b < c) return err(s, `Not enough purrs (${G.fmt(c)} needed).`);
      r.b -= c; r.spn = (r.spn || 0) + 1; r.sp = now() + P.SPRAY.ms;
      if (s.purrDot && s.purrDot.red) { s.purrDot = null; send(s, { t: 'purrDotOff' }); }
      full(s, P.newAch(r), { spray: 1 });
    },
    // ---- S3 Nine-Lives Ascension (claude-k) ----
    purrAscend(s, m) {   // m.ok must be true (the client asks for confirmation first)
      if (!live(s) || !m || m.ok !== true) return; const r = s.p.purr; settle(s.p);
      const g = P.ascend(r, now()); if (!g) return err(s, `Reach prestige level ${(r.pl || 0) + 1} first (${G.fmt(P.levelAt((r.pl || 0) + 1))} purrs in total).`);
      s.purrDot = null; s.purrNext = now() + gap(r); if (process.env.DEV_CASH) r.b = +process.env.DEV_CASH;   /* test money again */
      full(s, P.newAch(r), { asc: g });
    },
    purrNode(s, m) {   // buy an Astral Cat Tree node with Golden Hairballs
      if (!live(s)) return; const id = m && m.id, r = s.p.purr;
      if (!ok(P.ASTRAL, id)) return; if (!P.canNode(r, id)) return err(s, 'That star is not reachable yet.');
      const N = P.ASTRAL[id]; if ((r.gh || 0) < N.cost) return err(s, `Not enough Golden Hairballs (${N.cost} needed).`);
      settle(s.p); r.gh -= N.cost; r.at.push(id);
      full(s, P.newAch(r), { node: id });
    },
    purrSlot(s, m) {   // m.i = slot index, m.id = an upgrade you own this run ('' empties the slot)
      if (!live(s) || !m) return; const r = s.p.purr, i = m.i, id = m.id;
      if (!Number.isInteger(i) || i < 0 || i >= P.slotCount(r)) return err(s, 'Unlock that Keepsake slot in the Astral Cat Tree first.');
      if (id !== '' && (!ok(P.UP, id) || !r.u.includes(id))) return err(s, 'You can only keep an upgrade you own right now.');
      while (r.sl.length <= i) r.sl.push(''); if (id) r.sl = r.sl.map((x) => (x === id ? '' : x)); r.sl[i] = id;
      full(s, [], { slot: i });
    },
    purrAura(s, m) {   // switching from one aura to another rehomes 1 of your highest-tier units
      if (!live(s)) return; const id = m && m.id, r = s.p.purr;
      if (!P.hasN(r, 'b1')) return err(s, 'Build the Bastet Shrine in the Astral Cat Tree first.');
      if (id !== '' && !ok(P.AURAS, id)) return; if (id === r.aura) return;
      settle(s.p);
      if (r.aura && id) { let top = -1; for (let i = r.n.length - 1; i >= 0; i--) if (r.n[i] > 0) { top = i; break; }
        if (top < 0) return err(s, 'Switching auras costs 1 unit: adopt one first.'); r.n[top]--; }
      r.aura = id; full(s, P.newAch(r), { aura: id });
    },
    purrBuyAll(s) {   // Organized Scratching Post: buy every affordable upgrade, cheapest first
      if (!live(s)) return; const r = s.p.purr; if (!P.hasN(r, 'm1')) return;
      settle(s.p); let k = 0;
      for (const id of P.crate(r)) { const U = P.UP[id]; if (r.b < U.cost) break; r.b -= U.cost; r.u.push(id); bought(r, id); k++; }
      if (!k) return err(s, 'Nothing affordable in the crate.');
      full(s, P.newAch(r), { up: 'all', k });
    },
  };
  return { ensure, login, logout, handlers };
};
