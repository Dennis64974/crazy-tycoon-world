// 🏃 PARKOUR: the server side (rules + course generator: shared/parkour.js, design: PARKOUR-DESIGN.md). server.js creates it once:
//   const pkr = makeParkour({ ...helpers });  then uses pkr.ensure(p), pkr.handlers, pkr.leave(s), pkr.view(s), pkr.board()
// You play alone (s.inPkr). The client runs the physics; the server starts every run (pkrStart) and checks the finish:
// not faster than the course allows, not faster than the real clock, coin / gem indices that exist (each once).
// RULES FOR EVERY HANDLER (the client is untrusted): validate every field of m before changing anything.
const PKR = require('./shared/parkour.js');

module.exports = function makeParkour(ctx) {
  const { G, send, toast, err, meState, sfxTo, bump, pledgePoints, sysChat, goHome, allPlayers, leaveOthers } = ctx;
  const K = PKR, now = () => Date.now();
  const ok = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
  const stat = (r, k, n = 1) => { r.st[k] = (r.st[k] || 0) + n; };

  // ---- save ----
  function ensure(p) {
    p.pkr ??= K.newPkr(); const r = p.pkr, d = K.newPkr();
    for (const k of Object.keys(d)) r[k] ??= d[k];
    for (const id of Object.keys(r.lv)) if (!K.levelById(id)) delete r.lv[id];
    r.stars = K.starCount(r); r.med = K.medalTiers(r);   /* read by shared/game.js sideMult (Runner Mastery) */
  }
  const view = (s) => s.p.pkr || null;

  // ---- in / out ----
  function enter(s) {
    if (s.inPkr) return; if (s.inMine || s.inBsm) return err(s, 'Leave the mine or the Basement first.');
    leaveOthers(s); const p = s.p; ensure(p); s.inPkr = true; s.pkrRun = null; goHome(s); bump(p, 'pkrVisits'); send(s, meState(s));
  }
  function leave(s) { if (!s.inPkr) return; s.inPkr = false; s.pkrRun = null; send(s, { t: 'pkrLeft' }); send(s, meState(s)); }

  const intList = (a, max, n) => (Array.isArray(a) ? [...new Set(a.slice(0, n).filter((i) => Number.isInteger(i) && i >= 0 && i < max))] : []);
  const pay = (s, n, why) => { const r = s.p.pkr; n = Math.max(0, Math.round(n)); r.coins += n; r.earned += n; if (n) bump(s.p, 'pkrCoins', n); return n; };

  // ---- finishing a level or a trial ----
  function finishCourse(s, m) {
    const p = s.p, r = p.pkr, run = s.pkrRun; if (!run || (run.k !== 'lv' && run.k !== 'tr')) return;
    const L = run.k === 'lv' ? K.levelById(run.id) : K.trialById(run.id), C = run.k === 'lv' ? K.levelCourse(L) : K.trialCourse(L);
    const ms = Math.round(+m.ms), el = now() - run.at; s.pkrRun = null;
    if (!isFinite(ms) || ms < K.minTime(C) * 1000 || ms > el + 1500) { stat(r, 'bad'); return err(s, '⏱️ That run did not count (the clock did not add up). Try again!'); }
    const coins = intList(m.coins, C.coins.length, 400), gems = intList(m.gems, C.gems.length, 3), w = L.w, out = { t: 'pkrResult', k: run.k, id: run.id, ms, coins: coins.length, earned: 0, newStars: 0 };
    stat(r, 'runs'); bump(p, 'pkrRuns');
    if (run.k === 'lv') {
      const rec = (r.lv[L.id] ||= { t: 0 }), before = K.starsOf(r, L.id), first = !rec.t;
      if (!rec.t || ms < rec.t) { out.pb = !!rec.t; rec.t = ms; }
      if (ms <= K.starTime(C) * 1000) rec.s2 = 1;
      let g = r.gems[L.id] || 0; for (const i of gems) g |= 1 << i; r.gems[L.id] = g; if (g === (1 << C.gems.length) - 1) rec.s3 = 1;
      const after = K.starsOf(r, L.id); out.newStars = after - before; out.stars = [1, rec.s2 ? 1 : 0, rec.s3 ? 1 : 0]; out.best = rec.t; out.first = first; out.gemBits = g; out.star = K.starTime(C);
      out.earned = pay(s, coins.length + K.REWARD.finish(w) + (first ? K.REWARD.first(w) : 0) + out.newStars * K.REWARD.star(w));
      if (first) { stat(r, 'levels'); bump(p, 'pkrLevels'); for (const id of K.MOVE_IDS) if (K.MOVES[id].from === L.id) out.move = id; if (L.i === K.PER_WORLD - 1) { out.world = w; sysChat(`🏃 ${p.name} beat ${K.WORLDS[w].icon} ${K.WORLDS[w].name} in Parkour!`, 'rare'); } }
      pledgePoints(p, 150 * (1 + w), 'pkr');
    } else {
      const before = K.medalOf(L, r.tr[L.id]); if (!r.tr[L.id] || ms < r.tr[L.id]) { out.pb = !!r.tr[L.id]; r.tr[L.id] = ms; }
      const after = K.medalOf(L, r.tr[L.id]); out.medal = after; out.medalNew = after > before; out.best = r.tr[L.id]; out.est = C.est;
      let bonus = 0; for (let i = before + 1; i <= after; i++) bonus += K.REWARD.medal(w, i);
      out.earned = pay(s, coins.length + K.REWARD.trial(w) + bonus); stat(r, 'trials'); bump(p, 'pkrTrials');
      if (after === 3 && before < 3) sysChat(`🥇 ${p.name} won GOLD in the ${L.name} time trial (${(ms / 1000).toFixed(2)} s)!`, 'rare');
      pledgePoints(p, 300 * (1 + w), 'pkr');
    }
    r.stars = K.starCount(r); r.med = K.medalTiers(r); out.mult = K.towerMult(r);
    sfxTo(s, out.newStars || out.medalNew ? 'achievement' : 'quest'); send(s, out); send(s, meState(s));
  }

  // ---- the end of an Endless run ----
  function finishEndless(s, m) {
    const p = s.p, r = p.pkr, run = s.pkrRun; if (!run || run.k !== 'end') return; s.pkrRun = null;
    const n = Math.max(0, Math.min(400, m.chunk | 0)), mv = run.mv, C = K.endless(run.seed, n + 1, mv), el = (now() - run.at) / 1000;
    let h = +m.h; if (!isFinite(h) || h < 0) h = 0;
    if (h > C.maxZ + 0.5 || h > el * 4 + 6) { stat(r, 'bad'); return err(s, '⏱️ That climb did not count (it does not fit the course or the clock).'); }
    h = K.heightAt(h); const coins = intList(m.coins, C.coins.length, 2000), h0 = r.end || 0;
    const earned = pay(s, coins.length + K.REWARD.endless(h) + K.REWARD.endBest(h0, h)); r.endRuns++; stat(r, 'endRuns'); bump(p, 'pkrEndless');
    const best = h > h0; if (best) r.end = h; if (best && Math.floor(h / 100) > Math.floor(h0 / 100)) sysChat(`🗼 ${p.name} climbed ${Math.round(h)} m up the Endless Spire!`, 'rare');
    pledgePoints(p, 6 * h, 'pkr'); r.stars = K.starCount(r); r.med = K.medalTiers(r);
    send(s, { t: 'pkrResult', k: 'end', h, best, prev: h0, coins: coins.length, earned, mult: K.towerMult(r) }); sfxTo(s, best ? 'achievement' : 'quest'); send(s, meState(s));
  }

  // ---- 🏆 boards: best trial times and Endless heights (sent when you open those tabs) ----
  let boardAt = 0, boardCache = null;
  function board() {
    if (boardCache && now() - boardAt < 15000) return boardCache;
    const all = allPlayers().filter((p) => p.pkr), row = (p, v) => ({ n: p.name, c: p.color, v });
    const tr = Object.fromEntries(K.TRIALS.map((T) => [T.id, all.filter((p) => p.pkr.tr && p.pkr.tr[T.id]).sort((a, b) => a.pkr.tr[T.id] - b.pkr.tr[T.id]).slice(0, 10).map((p) => row(p, p.pkr.tr[T.id]))]));
    const end = all.filter((p) => p.pkr.end > 0).sort((a, b) => b.pkr.end - a.pkr.end).slice(0, 10).map((p) => row(p, p.pkr.end));
    boardAt = now(); return (boardCache = { t: 'pkrBoard', tr, end });
  }

  const handlers = {
    pkrEnter(s) { enter(s); },
    pkrLeave(s) { leave(s); },
    /* start a run: { k: 'lv' | 'tr' | 'end', id } */
    pkrStart(s, m) {
      if (!s.inPkr) return; const p = s.p, r = p.pkr, k = m && m.k;
      if (k === 'lv') { const L = K.levelById(m.id); if (!L) return; if (!K.levelOpen(r, L)) return err(s, '🔒 Beat the level before it first.'); s.pkrRun = { k, id: L.id, at: now(), w: L.w }; }
      else if (k === 'tr') { const T = K.trialById(m.id); if (!T) return; if (!K.trialOpen(r, T)) return err(s, `🔒 Beat ${K.WORLDS[T.w].name}'s Gauntlet (${T.w + 1}-${K.PER_WORLD}) first.`); s.pkrRun = { k, id: T.id, at: now(), w: T.w }; }
      else if (k === 'end') { if (!K.endlessOpen(r)) return err(s, '🔒 Beat level 1-3 first.'); s.pkrRun = { k, id: 'end', at: now(), seed: 1 + Math.floor(Math.random() * 1e9), mv: K.moves(r) }; }
      else return;
      stat(r, 'starts'); send(s, { t: 'pkrGo', k, id: s.pkrRun.id, seed: s.pkrRun.seed || 0 });
    },
    pkrFinish(s, m) { if (s.inPkr && m) finishCourse(s, m); },
    pkrEnd(s, m) { if (s.inPkr && m) finishEndless(s, m); },
    pkrQuit(s) { if (s.pkrRun && s.pkrRun.k !== 'end') s.pkrRun = null; },
    pkrBoard(s) { send(s, board()); },
    /* 🛒 shop: { k: 'up', id } upgrade · { k: 'cos', id } cosmetic */
    pkrBuy(s, m) {
      const p = s.p, r = p.pkr; ensure(p); const k = m && m.k, id = m && m.id;
      if (k === 'up') {
        if (!ok(K.UPGRADES, id)) return; const U = K.UPGRADES[id], l = K.upLv(r, id); if (l >= U.max) return err(s, 'Maxed!');
        if (U.need && !K.moves(r)[U.need]) return err(s, `Unlock ${K.MOVES[U.need].icon} ${K.MOVES[U.need].name} first (beat ${K.MOVES[U.need].from}).`);
        const c = K.upCost(id, l); if (r.coins < c) return err(s, `${U.name} costs 🪙 ${G.fmt(c)} Run Coins.`);
        r.coins -= c; r.up[id] = l + 1; bump(p, 'pkrUpgrades'); toast(s, `${U.icon} ${U.name} level ${l + 1}!`, 'good');
      } else if (k === 'cos') {
        const c = ok(G.COS, id) ? G.COS[id] : null; if (!c || !c.pk) return; if (p.cos.own.includes(id)) return err(s, 'You already own it.');
        if (c.pkStars && r.stars < c.pkStars) return err(s, `Needs ⭐ ${c.pkStars} Parkour stars (you have ${r.stars}).`);
        if (r.coins < c.pk) return err(s, `${c.name} costs 🪙 ${G.fmt(c.pk)} Run Coins.`);
        r.coins -= c.pk; p.cos.own.push(id); bump(p, 'pkrCos'); toast(s, `🎽 ${c.name} is yours! Wear it from Style (G).`, 'good');
      } else return;
      sfxTo(s, 'upgrade'); send(s, meState(s));
    },
  };
  /* test servers only (PKR_TEST=1): beat everything, coins */
  if (process.env.PKR_TEST === '1') handlers.pkrDev = (s, m) => {
    const r = s.p.pkr; if (m.coins) r.coins = +m.coins || 0;
    if (m.all) for (const L of K.LEVELS) r.lv[L.id] ||= { t: 60000 };
    if (m.upTo) for (const L of K.LEVELS) if (K.LEVEL_IDS.indexOf(L.id) < K.LEVEL_IDS.indexOf(m.upTo)) r.lv[L.id] ||= { t: 60000 };
    r.stars = K.starCount(r); r.med = K.medalTiers(r); send(s, meState(s));
  };
  return { ensure, handlers, leave, enter, view, board };
};
