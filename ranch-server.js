// 🐾 CRITTER RANCH: the server side (design: RANCH-DESIGN.md, rules: shared/ranch.js, tasks: TASKS.md "Ranch").
// server.js creates this once:  const ranch = makeRanch({ ...helpers });  and uses ranch.ensure / ranch.tick /
// ranch.lineBoost / ranch.handlers. Everything about the ranch lives in THIS file, so you rarely need server.js.
//
// Player data: p.ranch = R.newRanch() + critters. A critter:
//   { u: unique id, s: species id ('meadow_0'), star: 1..5, lv, xp, tr: trait id, sh: shiny?, job: null | { f, slot }, lk: locked? }
// RULES FOR EVERY HANDLER (the client is untrusted):
//   1. if (!isOpen()) return err(s, CLOSED);
//   2. settleNow(s.p) before reading or changing the ranch
//   3. validate EVERY field of m (types, ranges, ownership, costs) before changing anything
//   4. after a change: done(s, jobsChanged)  (sends the new state; rebuilds the tower sim when a job changed)
const R = require('./shared/ranch.js');

module.exports = function makeRanch(ctx) {
  const { G, send, toast, err, meState, sfxTo, bump, sessions, sims } = ctx;
  const CLOSED = '🚧 The Critter Ranch is still being built.';
  const isOpen = () => R.OPEN || process.env.RANCH_OPEN === '1';

  // ---- data ----
  function ensure(p) {
    p.ranch ??= R.newRanch();
    const r = p.ranch, d = R.newRanch();
    for (const k of Object.keys(d)) r[k] ??= d[k];
    r.crits = r.crits.filter((c) => R.SPECIES[c.s]);   // a species that no longer exists is dropped
    refreshMastery(p);
  }
  // Ranch Mastery is stored on the player so G.sideMult can add it without knowing the ranch rules
  function refreshMastery(p) { p.ranchMastery = Math.round(R.masteryOf(p.ranch) * 1e4) / 1e4; }
  // a gap of over a minute since the last settle means the player was away: that time counts at the offline rate
  function settleNow(p, now = Date.now()) { const r = p.ranch; return R.settle(r, now, sessions.has(p.id) && now - (r.last || 0) < 60000); }
  const critOf = (p, u) => p.ranch.crits.find((c) => c.u === u) || null;
  const workerOn = (p, f, slot) => (p.ranch ? p.ranch.crits.find((c) => c.job && c.job.f === f && c.job.slot === slot) : null) || null;
  function done(s, jobsChanged) {
    if (jobsChanged) { const sim = sims.get(s.p.id); if (sim) sim.rebuild(); }
    refreshMastery(s.p); send(s, meState(s));
  }

  // ---- what a worker does to its tower line (called by BaseSim.rebuild in server.js) ----
  function lineBoost(p, f, slot) {
    const c = workerOn(p, f, slot);
    return { mult: R.workerMult(c), rate: R.workerRate(c), gild: R.workerGild(c) };
  }

  // ---- every second from the world loop: settle online players now and then, so Treats tick up ----
  let acc = 0;
  function tick(dt) {
    acc += dt; if (acc < 5) return; acc = 0; const now = Date.now();
    for (const s of sessions.values()) if (s.p && s.p.ranch) { const o = settleNow(s.p, now); if (o.levels > 0) refreshMastery(s.p); }
  }

  // ---- client messages ----
  const handlers = {
    // TASK RS1 (TASKS.md): hatch an egg. m = { egg: 'meadow' }
    ranchHatch(s, m) { if (!isOpen()) return err(s, CLOSED); return err(s, '🚧 Hatching is not built yet (task RS1).'); },
    // TASK RS2: give a critter a job on a tower line, or take it off. m = { u, f, slot } or { u, f: null }
    ranchAssign(s, m) { if (!isOpen()) return err(s, CLOSED); return err(s, '🚧 Jobs are not built yet (task RS2).'); },
    // TASK RS3: merge 3 of the same species + stars into one with +1 star. m = { u }
    ranchMerge(s, m) { if (!isOpen()) return err(s, CLOSED); return err(s, '🚧 Merging is not built yet (task RS3).'); },
    // TASK RS4: feed Treats to a critter for XP. m = { u, n }
    ranchFeed(s, m) { if (!isOpen()) return err(s, CLOSED); return err(s, '🚧 Feeding is not built yet (task RS4).'); },
    // TASK RS5: buy a ranch upgrade. m = { id: 'pen' | 'permits' | 'forage' | 'incubator' }
    ranchUp(s, m) { if (!isOpen()) return err(s, CLOSED); return err(s, '🚧 Upgrades are not built yet (task RS5).'); },
    // TASK RS6: lock / unlock (m = { u }) and release a critter for Treats (m = { u })
    ranchLock(s, m) { if (!isOpen()) return err(s, CLOSED); return err(s, '🚧 Locking is not built yet (task RS6).'); },
    ranchRelease(s, m) { if (!isOpen()) return err(s, CLOSED); return err(s, '🚧 Releasing is not built yet (task RS6).'); },
  };
  // test-only cheat (scripts/test-ranch-server.js starts the server with RANCH_TEST=1): set treats / critters directly
  if (process.env.RANCH_TEST === '1') handlers.ranchDev = (s, m) => {
    const r = s.p.ranch; if (typeof m.treats === 'number') r.treats = m.treats;
    if (Array.isArray(m.crits)) { r.crits = m.crits.map((c) => ({ u: r.nu++, s: c.s, star: c.star || 1, lv: c.lv || 1, xp: 0, tr: c.tr || 'none', sh: false, job: null, lk: false })); }
    if (typeof m.free === 'number') r.free = m.free;
    done(s, true);
  };

  return { R, isOpen, ensure, settleNow, refreshMastery, critOf, workerOn, lineBoost, tick, handlers, CLOSED, done };
};
