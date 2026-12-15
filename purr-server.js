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
  const gap = () => DOT_MS || P.goldGap(rnd);
  const ok = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);

  // ---- save: p.purr is created the first time the panel opens ----
  function ensure(p) {
    if (!p.purr) return; const r = p.purr, d = P.newPurr(now());
    for (const k of Object.keys(d)) r[k] ??= d[k];
    r.u = r.u.filter((id) => ok(P.UP, id)); r.a = r.a.filter((id) => ok(P.ACH_BY, id)); r.n.length = Math.min(r.n.length, P.UNITS.length);
  }
  function settle(p, rate = 1) { const r = p.purr; P.settle(r, now(), rate); return P.newAch(r); }
  function login(p) { if (!p.purr) return; ensure(p); p.purr.aw += P.settle(p.purr, now(), G.offlineRate(p)); P.newAch(p.purr); }
  function logout(s) { if (s.p.purr) settle(s.p); s.inPurr = false; s.purrDot = null; }

  const state = (r) => ({ b: r.b, e: r.e, n: r.n, u: r.u, a: r.a, pets: r.pets, pp: r.pp, gd: r.gd, bf: r.bf, t: r.t });
  const dotView = (d) => d && { id: d.id, until: d.until, x: d.x, y: d.y };
  function full(s, newA, extra) { send(s, { t: 'purr', r: state(s.p.purr), now: now(), dot: dotView(s.purrDot), newA: newA && newA.length ? newA : undefined, ...extra }); }
  const live = (s) => { if (!s.inPurr || !s.p.purr) { send(s, { t: 'purrReopen' }); return false; }   /* e.g. after a reconnect: the client opens again */ return true; };

  // ---- golden dot timer (only sessions with the panel open) ----
  setInterval(() => {
    const t = now();
    for (const s of sessions.values()) {
      if (!s.inPurr || s.cleaned) continue;
      if (s.purrDot && t > s.purrDot.until) { s.purrDot = null; s.purrNext = t + gap(); send(s, { t: 'purrDotOff' }); }
      if (!s.purrDot && t >= s.purrNext) {
        s.purrDot = { id: 1 + Math.floor(rnd() * 1e9), at: t, until: t + P.GOLD.life, x: rnd(), y: rnd() };
        send(s, { t: 'purrDotOn', dot: dotView(s.purrDot), now: t });
      }
    }
  }, 1000).unref?.();

  const handlers = {
    purrOpen(s) {
      const p = s.p, first = !p.purr; if (first) { p.purr = P.newPurr(now()); if (process.env.DEV_CASH) p.purr.b = +process.env.DEV_CASH; } ensure(p);   /* DEV_CASH: test money, like the tower */
      const newA = settle(p); s.inPurr = true; s.purrTok = P.PET_BURST; s.purrTokAt = now(); s.purrNext ??= now() + gap();
      const away = p.purr.aw; p.purr.aw = 0; full(s, newA, { away: away > 0 ? away : undefined, first: first || undefined });
    },
    purrClose(s) { if (s.p.purr && s.inPurr) settle(s.p); s.inPurr = false; s.purrDot = null; },
    purrPet(s, m) {   // m.n = clicks since the last batch, m.seq = the client's batch number (echoed back)
      if (!live(s)) return; const n = m && m.n, seq = m && m.seq;
      if (!Number.isInteger(n) || n < 1 || n > 100 || !Number.isInteger(seq)) return;
      const t = now(), r = s.p.purr; s.purrTok = Math.min(P.PET_BURST, s.purrTok + (t - s.purrTokAt) / 1000 * P.PET_RATE); s.purrTokAt = t;
      const k = Math.min(n, Math.floor(s.purrTok)); s.purrTok -= k;
      P.settle(r, t, 1); const per = P.ppc(r, t), g = k * per; r.b += g; r.e += g; r.pp += g; r.pets += k;
      const newA = P.newAch(r);
      if (newA.length) full(s, newA, { seq }); else send(s, { t: 'purrSync', seq, k, b: r.b, e: r.e, pp: r.pp, pets: r.pets, now: t });
    },
    purrBuy(s, m) {
      if (!live(s)) return; const u = m && m.u, k = m && m.k, r = s.p.purr;
      if (!Number.isInteger(u) || u < 0 || u >= P.UNITS.length || ![1, 10, 100].includes(k)) return;
      settle(s.p); const cost = P.bulkCost(u, P.cnt(r, u), k);
      if (r.b < cost) return err(s, `Not enough purrs (${G.fmt(cost)} needed).`);
      r.b -= cost; while (r.n.length <= u) r.n.push(0); r.n[u] += k;
      full(s, P.newAch(r), { buy: u });
    },
    purrSell(s, m) {   // m.k = 1 / 10 / 100 or -1 (max); refund 25% of each unit's price
      if (!live(s)) return; const u = m && m.u, r = s.p.purr;
      if (!Number.isInteger(u) || u < 0 || u >= P.UNITS.length || ![1, 10, 100, -1].includes(m.k)) return;
      settle(s.p); const have = P.cnt(r, u), k = m.k === -1 ? have : Math.min(m.k, have);
      if (k < 1) return err(s, 'You have none to rehome.');
      const back = P.sellValue(u, have, k); r.n[u] = have - k; r.b += back;
      full(s, [], { sold: u });
    },
    purrUp(s, m) {
      if (!live(s)) return; const id = m && m.id, r = s.p.purr;
      if (!ok(P.UP, id)) return;
      settle(s.p); if (!P.available(r, id)) return err(s, 'That upgrade is not available.');
      const U = P.UP[id]; if (r.b < U.cost) return err(s, `Not enough purrs (${G.fmt(U.cost)} needed).`);
      r.b -= U.cost; r.u.push(id);
      full(s, P.newAch(r), { up: id });
    },
    purrDot(s, m) {
      if (!live(s)) return; const d = s.purrDot, t = now(), r = s.p.purr;
      if (!d || !m || m.id !== d.id || t > d.until + 300 || t < d.at + 200) return err(s, '✨ That dot got away.');
      s.purrDot = null; s.purrNext = t + gap(); P.settle(r, t, 1);
      const eff = P.rollGold(rnd); let gain = 0;
      if (eff === 'lucky') { gain = P.luckyGain(r, t); r.b += gain; r.e += gain; } else P.addBuff(r, eff, t);
      r.gd++;
      full(s, P.newAch(r), { gold: { eff, gain } });
    },
  };
  return { ensure, login, logout, handlers };
};
