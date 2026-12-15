// ⛓️ PRISON 3.0 server side (rules: shared/prison.js): 🎯 Momentum targets, 🔮 Mana, 🎟️ Tokens + Token enchants,
// 📜 Runes from the Infuser, 🛡️ charms, and 🗳️ player polls (the first one decides how harsh a rune critical fail is).
// server.js calls: prison.ensure(p) for every player, prison.momentum(...) / prison.nextTarget(...) from the mine handler,
// prison.blockGain(p, B) per broken block, prison.xpMult(p) / prison.onXp(p, xp) for Mining XP, prison.tick(dt) each second.
const P = require('./shared/prison.js');

module.exports = function makePrison(ctx) {
  const { G, send, toast, err, meState, sfxTo, bump, sessions, world, sysChat, geo } = ctx;
  world.polls ??= [];
  world.runeRule ??= 'soft';
  const DAY = 864e5;
  /* 🗳️ the first poll: players decide the critical-fail rule (applied automatically when it closes) */
  if (!world.polls.some((q) => q.id === 'runeRule')) world.polls.push({ id: 'runeRule', q: '📜 How harsh should a Rune CRITICAL FAIL be?', opts: [{ k: 'soft', t: P.RULES.soft.desc }, { k: 'hard', t: P.RULES.hard.desc }], votes: {}, ends: Date.now() + 3 * DAY, closed: false });

  function ensure(p) {
    const M = p.mine; M.tok ??= 0; M.ixp ??= 0; M.tench ??= {}; M.runes ??= []; M.rs ??= []; M.charms ??= 0; M.mana ??= 0; M.manaAt ??= Date.now();
    while (M.rs.length < P.sockets(M)) M.rs.push(null);
    M.deep ??= { xp: 0, charge: 0, skills: [0, 0, 0], pet: 0, bonds: [0, 0, 0], art: 0, swings: 0 };
  }
  const rb = (p, id) => P.runeBonus(p.mine, id);
  const manaOf = (p, now = Date.now()) => P.manaNow(p.mine, now, rb(p, 'wellspring'));
  function setMana(p, v, now = Date.now()) { const M = p.mine; M.mana = Math.max(0, Math.min(P.manaCap(M, rb(p, 'wellspring')), v)); M.manaAt = now; }

  // ---------------- 🎯 Momentum ----------------
  /* a new target: an exposed block within reach of (x, y, z), not that block itself; widens the search if it has to */
  function nextTarget(s, b, x, y, z) {
    const { MW, MD, MI, exposed, H } = geo();
    for (const R of [P.MOMENTUM.reach, 5, 8]) {
      const c = [];
      for (let dy = -R; dy <= 1; dy++) for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
        const nx = x + dx, ny = y + dy, nz = z + dz; if ((!dx && !dy && !dz) || nx < 0 || ny < 0 || nz < 0 || nx >= MW || nz >= MD || ny >= H) continue;
        if (b[MI(nx, ny, nz)] && exposed(b, nx, ny, nz)) c.push([nx, ny, nz]);
      }
      if (c.length) { s.moT = c[Math.floor(Math.random() * c.length)]; s.moAt = Date.now(); return s.moT; }
    }
    s.moT = null; return null;
  }
  /* the player mined (x, y, z): was it the target? Updates the streak and Mana; returns the drop multiplier */
  function momentum(s, b, x, y, z, now) {
    const p = s.p, M = p.mine, wait = P.MOMENTUM.wait(P.tLv(M, 'momentum')) * 1000, T = s.moT;
    let hit = false;
    const onTarget = !!T && T[0] === x && T[1] === y && T[2] === z;
    if (onTarget && now - (s.moAt || 0) <= wait) { s.mo = (s.mo || 0) + 1; hit = true; setMana(p, manaOf(p, now) + P.MANA_PER_HIT, now); bump(p, 'momentumHits'); }
    else if (T && !b[geo().MI(T[0], T[1], T[2])] && now - (s.moAt || 0) <= wait) { /* the target was blown up or the mine reset: no penalty */ }
    else s.mo = 0;   /* a miss, or too slow: the streak is gone */
    if ((s.mo || 0) > (p.stats.bestMomentum || 0)) p.stats.bestMomentum = s.mo;
    return { hit, onTarget, mult: P.momentumMult(s.mo, M, rb(p, 'surge')) };
  }
  const speedMult = (s) => P.momentumSpeed(P.momentumMult(s.mo || 0, s.p.mine, rb(s.p, 'surge'))) * (1 + rb(s.p, 'swift'));
  const petMult = (d, i) => d.pet === i ? 1 + P.petPct(d) / 100 : 1;
  const dropMult = (p) => (1 + rb(p, 'bounty')) * petMult(p.mine.deep, 2);
  const shardMult = (p) => 1 + rb(p, 'shardsoul');
  const keyMult = (p) => 1 + rb(p, 'keyfinder');
  const xpMult = (p) => (1 + rb(p, 'scholar')) * (1 + .04 * p.mine.deep.skills[2]) * petMult(p.mine.deep, 1);
  /* every broken block drops 🎟️ Tokens */
  function blockGain(p, B, charged) {
    const M = p.mine, d = M.deep;
    const t = (B.tokens || 0) * P.TOKEN_RATE * (1 + 0.1 * P.tLv(M, 'finder')) * (1 + rb(p, 'tokenizer'))
      * petMult(d, 0) * (1 + .03 * d.skills[1]) * (geode.until > Date.now() ? 2 : 1) * (charged && d.skills[1] === 5 ? 2 : 1);
    M.tok += t; if (t > 0) bump(p, 'tokensEarned', t);
  }

  // ===== Deepworks. Apply once per accepted swing, never per secondary block.
  const geode = world.geode ??= { hits: 0, until: 0 };
  function strike(s, b, broken, hit, now) {
    const d = s.p.mine.deep, gain = hit ? 3 : 1, level = P.pickLevel(d), bond = P.bond(d.bonds[d.pet]);
    d.xp += gain; d.charge += gain; d.swings++; d.bonds[d.pet]++;
    if (level < P.pickLevel(d)) toast(s, '⛏ Pick level ' + (level + 1) + ' • Spend a point in Deepworks!', 'good');
    if (bond < P.bond(d.bonds[d.pet])) toast(s, P.PETS[d.pet].name + ' reached bond ' + (bond + 1) + '!', 'good');
    for (const pet of P.PETS) if (pet.unlock === d.swings) toast(s, pet.name + ' joined your crew! Equip in Deepworks.', 'good');
    if (now >= geode.until && (geode.hits += gain) >= P.GEODE) {
      geode.hits = 0; geode.until = now + 60000;
      for (const miner of sessions.values()) if (miner.inMine && !miner.inBsm) toast(miner, '💎 Server geode cracked! Double Tokens for 60 seconds.', 'good');
    }
    if (d.charge < P.chargeMax(d)) return;
    d.charge -= P.chargeMax(d);
    if (d.skills[0] === 5) setMana(s.p, manaOf(s.p, now) + 10, now);
    const { MW, MD, MI, H } = geo(), [x,y,z] = broken[0], id = b[MI(x,y,z)];
    const seen = new Set(broken.map(q => MI(...q)));
    function add(a, h, c) {
      if (a < 0 || a >= MW || h < 0 || h >= H || c < 0 || c >= MD) return;
      const i = MI(a,h,c);
      if (!b[i] || seen.has(i) || (d.art === 2 && b[i] !== id)) return;
      seen.add(i); broken.push([a,h,c]);
    }
    function cross(h, r) {
      for (let j = 1; j <= r; j++) { add(x+j,h,z); add(x-j,h,z); add(x,h,z+j); add(x,h,z-j); }
    }
    if (d.art === 0) cross(y, 3);
    else if (d.art === 1) {
      for (let j = 1; j <= 6; j++) { add(x,y-j,z); if (j % 2 === 0) cross(y-j, 1); }
    } else {
      const limit = broken.length + 12;
      for (let r = 1; r <= 3; r++) for (let a = -r; a <= r; a++) for (let h = -r; h <= r; h++)
        for (let c = -r; c <= r && broken.length < limit; c++) if (a*a+h*h+c*c <= r*r) add(x+a,y+h,z+c);
    }
    return d.art;
  }
  /* ✳️ Infuser XP: every point of Mining XP also lands in the spendable pool */
  function onXp(p, xp) { if (xp > 0) p.mine.ixp = (p.mine.ixp || 0) + xp; }
  /* the part of `me` the client needs */
  function view(s) {
    const M = s.p.mine, now = Date.now();
    return { deep: M.deep, geode: s.inMine ? { hits: geode.hits, left: Math.max(0, Math.ceil((geode.until-now)/1000)) } : null,
      tok: Math.floor(M.tok || 0), ixp: Math.floor(M.ixp || 0), tench: M.tench || {}, runes: M.runes || [], rs: M.rs || [], charms: M.charms || 0,
      mana: Math.floor(manaOf(s.p, now)), manaCap: P.manaCap(M, rb(s.p, 'wellspring')), mo: s.mo || 0, moT: s.moT || null };
  }
  function pollsView(p) {
    return world.polls.filter((q) => !q.closed || Date.now() - (q.closedAt || q.ends) < 7 * DAY).map((q) => { const n = q.opts.map(() => 0); for (const v of Object.values(q.votes)) if (n[v] !== undefined) n[v]++;
      return { id: q.id, q: q.q, opts: q.opts.map((o, i) => ({ k: o.k, t: o.t, n: n[i] })), mine: q.votes[p.id] ?? null, ends: q.ends, closed: q.closed, win: q.win ?? null }; });
  }
  const done = (s) => send(s, meState(s));

  // ---------------- every second ----------------
  let acc = 0;
  function tick(dt) {
    acc += dt; if (acc < 30) return; acc = 0; const now = Date.now();
    for (const q of world.polls) {
      if (q.closed || now < q.ends) continue;
      const n = q.opts.map(() => 0); for (const v of Object.values(q.votes)) if (n[v] !== undefined) n[v]++;
      const win = n.indexOf(Math.max(...n)); q.closed = true; q.win = win; q.closedAt = now;   /* a tie goes to the first (gentlest) option */
      if (q.id === 'runeRule') world.runeRule = q.opts[win].k;
      sysChat(`🗳️ Poll closed: "${q.q}" → ${q.opts[win].t} (${n[win]} of ${n.reduce((a, b) => a + b, 0)} votes)`, 'rare');
    }
  }

  // ---------------- client messages ----------------
  const handlers = {
    deepworks(s, m) {
      if (!s.inMine || s.inBsm || !m) return;
      const d = s.p.mine.deep, i = m.i;
      if (!Number.isInteger(i) || i < 0 || i >= 3) return;
      if (m.action === 'pet' && d.swings >= P.PETS[i].unlock) d.pet = i;
      else if (m.action === 'art') d.art = i;
      else if (m.action === 'learn' && P.points(d) > 0 && d.skills[i] < 5) d.skills[i]++;
      else if (m.action === 'reset' && d.skills.some(Boolean)) d.skills.fill(0);
      else return;
      sfxTo(s, 'upgrade'); done(s);
    },
    /* 🎟️ buy a Token enchant level. m = { key } */
    tokenEnchant(s, m) {
      const M = s.p.mine, k = m && m.key; if (typeof k !== 'string' || !Object.prototype.hasOwnProperty.call(P.TOKEN_ENCH, k)) return err(s, 'Unknown enchant.');
      const E = P.TOKEN_ENCH[k], l = P.tLv(M, k); if (l >= E.max) return err(s, 'Maxed!');
      const c = E.cost(l); if ((M.tok || 0) < c) return err(s, `${E.name} ${l + 1} costs 🎟️ ${G.fmt(c)} Tokens. Mine to earn more.`);
      M.tok -= c; M.tench[k] = l + 1; bump(s.p, 'tokensSpent', c); sfxTo(s, 'upgrade'); done(s);
    },
    /* 🛡️ Protection Charm */
    charmBuy(s) {
      const M = s.p.mine; if ((M.charms || 0) >= P.CHARM_MAX) return err(s, `You can hold ${P.CHARM_MAX} charms.`);
      if ((M.tok || 0) < P.CHARM_COST) return err(s, `A Protection Charm costs 🎟️ ${P.CHARM_COST} Tokens.`);
      M.tok -= P.CHARM_COST; M.charms = (M.charms || 0) + 1; sfxTo(s, 'upgrade'); done(s);
    },
    /* 📗 buy and open a Mystery Tome with ✳️ Infuser XP. m = { id } */
    tomeBuy(s, m) {
      const M = s.p.mine, T = P.tomeById(m && m.id); if (!T) return err(s, 'Pick a tome.');
      if ((M.runes || []).length >= P.RUNE_BAG) return err(s, `📜 Your rune bag is full (${P.RUNE_BAG}). Apply or scrap some.`);
      if ((M.ixp || 0) < T.cost) return err(s, `${T.icon} ${T.name} costs ✳️ ${G.fmt(T.cost)} Infuser XP (you earn it with all your Mining XP).`);
      M.ixp -= T.cost; const r = P.rollRune(T, Math.random); M.runes.push(r); bump(s.p, 'tomesOpened');
      send(s, { t: 'runeGot', r }); sfxTo(s, r.lv >= 4 ? 'lucky' : 'collect'); done(s);
    },
    /* apply rune #i (from the bag) into socket `slot`. A rune of a type you already socketed must go into that socket. */
    runeApply(s, m) {
      const p = s.p, M = p.mine; ensure(p); const i = m && m.i, slot = m && m.slot;
      if (!Number.isInteger(i) || i < 0 || i >= M.runes.length) return err(s, 'Pick a rune.');
      if (!Number.isInteger(slot) || slot < 0 || slot >= P.sockets(M)) return err(s, 'Pick a socket.');
      const r = M.runes[i], same = M.rs.findIndex((x) => x && x.id === r.id);
      if (same >= 0 && same !== slot) return err(s, `You already have ${P.RUNES[r.id].name} in socket ${same + 1}: apply it there.`);
      if (M.rs[slot] && M.rs[slot].id === r.id && M.rs[slot].lv >= r.lv) return err(s, 'That socket already holds this rune at the same or a higher level.');
      M.runes.splice(i, 1);
      const o = P.applyRune(M, r, slot, world.runeRule, Math.random), R = P.RUNES[r.id], name = `${R.icon} ${R.name} ${P.ROMAN[r.lv]}`;
      bump(p, 'rune_' + o.out);
      if (o.out === 'success') { toast(s, `✨ Success! ${name} is now in socket ${slot + 1}.`, 'good'); sfxTo(s, 'achievement'); if (r.lv >= 5) sysChat(`📜 ${p.name} socketed a ${name} rune!`, 'rare'); }
      else if (o.out === 'fail') { toast(s, `💨 The ${name} rune fizzled. Your pickaxe is fine.`, 'err'); sfxTo(s, 'error'); }
      else if (o.out === 'saved') { toast(s, `🛡️ CRITICAL FAIL, but your Protection Charm saved your pickaxe (the rune is gone).`, 'err'); sfxTo(s, 'clank'); }
      else { toast(s, `💥 CRITICAL FAIL! The ${name} rune exploded${o.lost.length ? ` and took ${o.lost.map((x) => `${P.RUNES[x.id].icon} ${P.RUNES[x.id].name}`).join(', ')} with it` : ''}.`, 'err'); sfxTo(s, 'boss'); }
      send(s, { t: 'runeRes', out: o.out, r, lost: o.lost || [] }); done(s);
    },
    /* scrap a rune you don't want: gives back a little Infuser XP */
    runeScrap(s, m) { const M = s.p.mine, i = m && m.i; if (!Number.isInteger(i) || i < 0 || i >= (M.runes || []).length) return err(s, 'Pick a rune.'); const r = M.runes.splice(i, 1)[0]; const back = Math.round(60 * Math.pow(3, r.lv - 1)); M.ixp += back; toast(s, `♻️ Scrapped for ✳️ ${G.fmt(back)} Infuser XP`); done(s); },
    /* 🗳️ vote (you can change your vote until it closes). m = { id, i } */
    pollVote(s, m) {
      const q = world.polls.find((x) => x.id === (m && m.id)); if (!q || q.closed) return err(s, 'That poll is closed.');
      const i = m.i; if (!Number.isInteger(i) || i < 0 || i >= q.opts.length) return err(s, 'Pick an option.');
      q.votes[s.p.id] = i; toast(s, '🗳️ Vote counted. Thanks!', 'good'); done(s);
    },
  };
  /* test-only cheat (scripts/test-prison-server.js runs the server with PRISON_TEST=1) */
  if (process.env.PRISON_TEST === '1') handlers.prisonDev = (s, m) => { const M = s.p.mine; for (const k of ['tok', 'ixp', 'charms', 'mana']) if (typeof m[k] === 'number') M[k] = m[k]; if (typeof m.mana === 'number') M.manaAt = Date.now(); if (m.rule) world.runeRule = m.rule; if (Array.isArray(m.rs)) M.rs = m.rs; if (Array.isArray(m.runes)) M.runes = m.runes; if (m.closePolls) for (const q of world.polls) q.ends = 0; if (m.tick) { acc = 99; tick(0); } if (m.tench) M.tench = m.tench; done(s); };
  return { P, ensure, strike, nextTarget, momentum, speedMult, dropMult, shardMult, keyMult, xpMult, blockGain, onXp, view, pollsView, tick, handlers, manaOf, setMana, rb };
};
