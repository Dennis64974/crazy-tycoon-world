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
  const { G, send, toast, err, meState, sfxTo, bump, sessions, sims, pledgePoints } = ctx;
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
    /* hatch an egg. m = { egg: 'meadow' } */
    ranchHatch(s, m) {
      if (!isOpen()) return err(s, CLOSED); const p = s.p, r = p.ranch; settleNow(p);
      const E = R.eggById(m && typeof m.egg === 'string' ? m.egg : null); if (!E) return err(s, 'Pick an egg.');
      if (!R.eggUnlocked(E.id, G.climbOf(p))) return err(s, `${E.icon} ${E.name} unlocks when your tower has climbed ${E.climb} floors.`);
      if (r.crits.length >= R.penCap(r)) return err(s, '🏡 Your pen is full. Merge, release or buy a Bigger Pen.');
      if (r.free > 0 && E.id === 'meadow') r.free--;
      else if (r.treats < E.cost) return err(s, `${E.icon} ${E.name} costs 🍖 ${G.fmt(E.cost)} Treats.`);
      else r.treats -= E.cost;
      const h = R.rollHatch(E.id, R.hatchLuck(r), Math.random);
      const c = { u: r.nu++, s: h.s, star: 1, lv: 1, xp: 0, tr: h.tr, sh: h.sh, job: null, lk: false };
      r.crits.push(c); r.idx[R.idxKey(c)] = 1; r.hatched = (r.hatched || 0) + 1; bump(p, 'ranchHatch');
      if (pledgePoints) pledgePoints(p, 500 * (1 + R.SPECIES[c.s].eggIndex), 'ranch');
      send(s, { t: 'ranchHatched', c }); done(s, false);
    },
    /* give a critter a job on a tower line, or take it off. m = { u, f, slot } or { u, f: null } */
    ranchAssign(s, m) {
      if (!isOpen()) return err(s, CLOSED); const p = s.p, r = p.ranch; settleNow(p);
      const c = critOf(p, m && m.u); if (!c) return err(s, 'That critter is not yours.');
      if (m.f === null) { c.job = null; return done(s, true); }
      const fl = m.f, slot = m.slot; if (!Number.isInteger(fl) || !Number.isInteger(slot)) return err(s, 'Pick a line.');
      const sim = sims.get(p.id); if (!sim || !sim.lines.some((L) => L.f === fl && L.slot === slot)) return err(s, 'That line does not exist.');
      if (c.job && c.job.f === fl && c.job.slot === slot) return done(s, false);
      const other = workerOn(p, fl, slot);
      if (!c.job && !other && r.crits.filter((x) => x.job).length >= R.workerCap(r)) return err(s, `📋 Only ${R.workerCap(r)} critters can work at once. Buy Work Permits (Upgrades) or take one off.`);
      if (other) other.job = c.job ? { ...c.job } : null;   /* swap: the old worker takes this critter's old job (or rests) */
      c.job = { f: fl, slot }; done(s, true);
    },
    /* merge 3 of the same species + stars into one with +1 star. m = { u } */
    ranchMerge(s, m) {
      if (!isOpen()) return err(s, CLOSED); const p = s.p, r = p.ranch; settleNow(p);
      const g = R.mergeGroup(r, m && m.u); if (!g) return err(s, `Merging needs ${R.MERGE_N} of the same critter with the same stars, resting and unlocked.`);
      const [k, ...rest] = g; k.star = (k.star || 1) + 1; k.lv = Math.max(...g.map((x) => x.lv || 1)); k.xp = 0;
      r.crits = r.crits.filter((x) => !rest.includes(x)); r.idx[R.idxKey(k)] = 1; bump(p, 'ranchMerge');
      toast(s, `⭐ ${R.SPECIES[k.s].name} is now ${'★'.repeat(k.star)}!`, 'good'); sfxTo(s, 'upgrade'); done(s, false);
    },
    /* feed Treats to a critter for XP. m = { u, n } */
    ranchFeed(s, m) {
      if (!isOpen()) return err(s, CLOSED); const p = s.p, r = p.ranch; settleNow(p);
      const c = critOf(p, m && m.u); if (!c) return err(s, 'That critter is not yours.');
      const n = m.n; if (!Number.isInteger(n) || n < 1 || n > r.treats) return err(s, 'Not enough Treats.');
      if ((c.lv || 1) >= R.maxLevel(c.star)) return err(s, `Max level for ${c.star || 1}★. Merge to raise the cap.`);
      r.treats -= n; const up = R.addXp(c, n * R.FEED_XP); if (up) sfxTo(s, 'upgrade'); done(s, false);
    },
    /* buy a ranch upgrade. m = { id: 'pen' | 'permits' | 'forage' | 'incubator' } */
    ranchUp(s, m) {
      if (!isOpen()) return err(s, CLOSED); const p = s.p, r = p.ranch; settleNow(p);
      const id = m && m.id; if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(R.UPGRADES, id)) return err(s, 'Unknown upgrade.');
      const U = R.UPGRADES[id], lv = R.upLv(r, id); if (lv >= U.max) return err(s, 'Maxed out.');
      const cost = R.upCost(id, lv); if (r.treats < cost) return err(s, `${U.name} costs 🍖 ${G.fmt(cost)} Treats.`);
      r.treats -= cost; r.up[id] = lv + 1; sfxTo(s, 'upgrade'); done(s, id === 'permits');
    },
    /* lock / unlock (m = { u }) and release a critter for Treats (m = { u }) */
    ranchLock(s, m) { if (!isOpen()) return err(s, CLOSED); settleNow(s.p); const c = critOf(s.p, m && m.u); if (!c) return err(s, 'That critter is not yours.'); c.lk = !c.lk; done(s, false); },
    ranchRelease(s, m) {
      if (!isOpen()) return err(s, CLOSED); const p = s.p, r = p.ranch; settleNow(p);
      const c = critOf(p, m && m.u); if (!c) return err(s, 'That critter is not yours.');
      if (c.lk) return err(s, '🔒 Unlock it first.'); if (c.job) return err(s, 'Take it off its job first.');
      const back = R.EGGS[R.SPECIES[c.s].eggIndex].cost * 0.25; r.crits = r.crits.filter((x) => x !== c); r.treats += back;
      toast(s, `👋 ${R.SPECIES[c.s].name} went back to the wild (+🍖 ${G.fmt(back)})`); done(s, false);
    },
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
