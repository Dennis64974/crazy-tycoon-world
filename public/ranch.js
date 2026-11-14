// 🐾 CRITTER RANCH: the client menu (design: RANCH-DESIGN.md, rules: shared/ranch.js as global RANCH, tasks: TASKS.md).
// client.js creates this once and calls:
//   ranchUI.renderModal(body, me)  when the Ranch menu (key 4) is drawn or refreshed (me = S.me, me.ranch = the ranch)
//   ranchUI.onMsg(m)               for server messages whose t starts with 'ranch'
// ctx gives you client.js helpers: { S, send, el, fmt, toast, sfx, openModal, renderModal, closeModal }
// The menu is "live" (redrawn from every `me` update, at most ~1.5x a second), so all state that must survive a redraw
// (the open tab, a Release button that is armed) lives in this closure, not in the DOM.
const R = window.RANCH;

export function createRanchUI(ctx) {
  const { send, el, fmt } = ctx;
  let tab = 'pen', armed = null, armedAt = 0, sortBy = 'power';
  const TABS = [['pen', '🐾 Pen'], ['eggs', '🥚 Eggs'], ['jobs', '🏭 Jobs'], ['ups', '🏡 Upgrades'], ['index', '📖 Index']];
  /* a face for each body shape (the 3D critters are a later task) */
  const FACE = { bun: '🐰', mouse: '🐭', quad: '🦊', bug: '🐞', wyrm: '🐉', toad: '🐸', bird: '🦉', imp: '😈', blob: '🫧', golem: '🗿' };

  const sp = (c) => R.SPECIES[c.s];
  const face = (c) => (sp(c) ? FACE[sp(c).shape] || '🐾' : '❔');
  const name = (c) => (c.sh ? '✨ ' : '') + (sp(c) ? sp(c).name : '???');
  const stars = (n) => '★'.repeat(n || 1);
  const rarColor = (c) => (sp(c) ? R.RAR[sp(c).r].color : '#94a3b8');
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const trait = (c) => { const T = R.TRAITS[c.tr]; return T && T.name ? `${T.icon} ${T.name}` : ''; };
  const TRAIT_HELP = { speedy: 'half its bonus speeds the line up', lucky: 'a quarter of its bonus is gilded-ore chance', forager: 'x2 Treats while resting', studious: 'x2 XP' };
  const lineName = (f, slot) => `Floor ${f + 1} · Line ${slot + 1}`;

  function renderModal(body, me) {
    const r = me.ranch;
    if (!me.ranchOpen || !r) { body.append(el('h2', {}, '🐾 Critter Ranch'), el('div', { class: 'notice' }, '🚧 The Critter Ranch is still being built.')); return; }
    const workers = r.crits.filter((c) => c.job).length;
    body.append(
      el('div', { class: 'lbtabs' }, ...TABS.map(([k, label]) => el('button', { class: 'lbtab' + (tab === k ? ' on' : ''), onclick: () => { tab = k; armed = null; ctx.sfx('click'); ctx.renderModal(); } }, label))),
      el('h2', {}, '🐾 Critter Ranch'),
      el('div', { class: 'ranch-stats' },
        stat('🍖 Treats', fmt(Math.floor(r.treats)), `+${fmt(R.totalTreatRate(r) * 60)}/min from resting critters`),
        stat('🏡 Pen', `${r.crits.length}/${R.penCap(r)}`, 'critters'),
        stat('🏭 Working', `${workers}/${R.workerCap(r)}`, 'on your tower lines'),
        stat('📖 Index', `${Object.keys(r.idx).length}/${R.INDEX_MAX}`, `Mastery +${((me.ranchMastery || 0) * 100).toFixed(2)}% tower sales`)));
    if (tab === 'pen') renderPen(body, me, r);
    else if (tab === 'eggs') renderEggs(body, me, r);
    else if (tab === 'jobs') renderJobs(body, me, r);
    else if (tab === 'ups') renderUps(body, me, r);
    else renderIndex(body, me, r);
  }
  const stat = (label, val, sub) => el('div', { class: 'ranch-stat' }, el('span', { class: 'small muted' }, label), el('b', {}, val), el('span', { class: 'small muted' }, sub));

  // 🐾 Pen: every critter with Feed / Merge / Lock / Release
  function renderPen(body, me, r) {
    if (!r.crits.length) {
      body.append(el('div', { class: 'notice' }, r.free > 0 ? `🥚 No critters yet. Your first ${r.free} Meadow Eggs are free!` : '🥚 No critters yet. Hatch one in the Eggs tab.'),
        el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: () => { tab = 'eggs'; ctx.renderModal(); } }, '🥚 Go to Eggs')));
      return;
    }
    const list = r.crits.slice().sort(sortBy === 'power' ? (a, b) => R.power(b) - R.power(a) : sortBy === 'rarity' ? (a, b) => R.RARITIES.indexOf(sp(b).r) - R.RARITIES.indexOf(sp(a).r) || R.power(b) - R.power(a) : (a, b) => a.u - b.u);
    body.append(el('div', { class: 'row', style: 'display:flex;gap:6px;align-items:center;margin:4px 0 8px;flex-wrap:wrap' },
      el('span', { class: 'small muted' }, 'Sort:'), ...[['power', '💪 Power'], ['rarity', '💎 Rarity'], ['new', '🕒 Oldest']].map(([k, l]) => el('button', { class: 'btn' + (sortBy === k ? ' primary' : ''), style: 'padding:3px 10px', onclick: () => { sortBy = k; ctx.renderModal(); } }, l)),
      el('span', { class: 'small muted', style: 'margin-left:auto' }, `${R.MERGE_N} of the same critter + stars merge into one with +1★ (higher level cap, much more power).`)));
    body.append(el('div', { class: 'grid' }, ...list.map((c) => critCard(c, r))));
  }
  function critCard(c, r) {
    const S2 = sp(c), maxLv = R.maxLevel(c.star), atMax = (c.lv || 1) >= maxLv, need = R.xpForLevel(c.lv || 1), mg = R.mergeGroup(r, c.u);
    const feed = (n, label) => el('button', { class: 'btn', style: 'padding:3px 8px', disabled: atMax || n < 1 || r.treats < n, title: `${n} Treats = ${n * R.FEED_XP} XP`, onclick: () => send({ t: 'ranchFeed', u: c.u, n }) }, label);
    /* "Max": the Treats that take it to its level cap (or all you have) */
    let toCap = -(c.xp || 0); for (let l = c.lv || 1; l < maxLv; l++) toCap += R.xpForLevel(l);
    const maxN = Math.max(0, Math.min(Math.floor(r.treats), Math.ceil(toCap / R.FEED_XP)));
    const isArmed = armed === c.u && performance.now() - armedAt < 3000;
    return el('div', { class: 'card ranch-crit', style: `border-color:${rarColor(c)}` },
      el('div', { class: 'ranch-head' }, el('span', { class: 'ranch-face' }, face(c)),
        el('div', {}, el('div', { class: 't' }, name(c), ' ', el('span', { style: 'color:#fde047' }, stars(c.star))),
          el('div', { class: 'small', style: `color:${rarColor(c)}` }, `${cap(S2.r)} · ${R.eggById(S2.egg).icon} ${R.eggById(S2.egg).name.replace(' Egg', '')}${trait(c) ? ' · ' + trait(c) : ''}`)),
        c.lk ? el('span', { class: 'ranch-lock', title: 'Locked' }, '🔒') : null),
      el('div', { class: 'small' }, `💪 +${R.power(c).toFixed(1)}% line value · Lv ${c.lv}/${maxLv}`),
      el('div', { class: 'bar' }, el('div', { style: `width:${atMax ? 100 : Math.min(100, ((c.xp || 0) / need) * 100)}%;background:${rarColor(c)}` })),
      el('div', { class: 'small muted' }, c.job ? `🏭 Working: ${lineName(c.job.f, c.job.slot)} (no Treats while working)` : `🍖 Resting: +${fmt(R.treatRate(c, r) * 60)} Treats/min`),
      c.tr && c.tr !== 'none' ? el('div', { class: 'small muted' }, `${R.TRAITS[c.tr].icon} ${TRAIT_HELP[c.tr] || ''}`) : null,
      el('div', { class: 'btnrow', style: 'flex-wrap:wrap;gap:4px' },
        ...(atMax ? [el('span', { class: 'small muted' }, `Max level for ${c.star}★`)] : [feed(10, '🍖 10'), feed(100, '🍖 100'), feed(maxN, `🍖 Max (${fmt(maxN)})`)]),
        el('button', { class: 'btn' + (mg ? ' primary' : ''), style: 'padding:3px 8px', disabled: !mg, title: mg ? `Merge 3 into one ${stars((c.star || 1) + 1)}` : `Needs ${R.MERGE_N} resting, unlocked ${S2.name} ${stars(c.star)}`, onclick: () => send({ t: 'ranchMerge', u: c.u }) }, `⭐ Merge`),
        el('button', { class: 'btn', style: 'padding:3px 8px', title: c.lk ? 'Unlock' : 'Lock: never merged or released', onclick: () => send({ t: 'ranchLock', u: c.u }) }, c.lk ? '🔓' : '🔒'),
        el('button', { class: 'btn' + (isArmed ? ' danger' : ''), style: 'padding:3px 8px', disabled: c.lk || !!c.job, title: c.job ? 'Take it off its job first' : 'Release for 25% of its egg in Treats',
          onclick: () => { if (isArmed) { armed = null; send({ t: 'ranchRelease', u: c.u }); } else { armed = c.u; armedAt = performance.now(); ctx.renderModal(); setTimeout(() => { if (armed === c.u) { armed = null; ctx.renderModal(); } }, 3000); } } }, isArmed ? 'Sure? 👋' : '👋')));
  }

  // 🥚 Eggs: every egg, its cost, unlock and odds
  function renderEggs(body, me, r) {
    const climb = window.G.climbOf(me), luck = R.hatchLuck(r), full = r.crits.length >= R.penCap(r);
    const ws = R.RARITIES.map((k, i) => R.RAR[k].w * (i >= 2 ? luck : 1)), tot = ws.reduce((a, b) => a + b, 0);
    if (full) body.append(el('div', { class: 'notice' }, `🏡 Your pen is full (${r.crits.length}/${R.penCap(r)}). Merge, release or buy a Bigger Pen to hatch more.`));
    body.append(el('div', { class: 'grid' }, ...R.EGGS.map((E) => {
      const open = climb >= E.climb, free = E.id === 'meadow' && r.free > 0, can = open && !full && (free || r.treats >= E.cost);
      return el('div', { class: 'card', style: `border-color:${open ? E.color : 'var(--border)'}${open ? '' : ';opacity:.6'}` },
        el('div', { class: 't' }, `${E.icon} ${E.name}`),
        el('div', { class: 'small' }, free ? `🎁 FREE (${r.free} left)` : `🍖 ${fmt(E.cost)} Treats`, el('span', { class: 'muted' }, ` · base power +${E.base}%`)),
        el('div', { class: 'ranch-odds' }, ...R.RARITIES.map((k, i) => { const S2 = R.SPECIES[E.id + '_' + i];
          return el('div', { class: 'small' }, el('span', { style: `color:${R.RAR[k].color}` }, `${FACE[S2.shape] || ''} ${S2.name}`), el('span', { class: 'muted' }, ` ${((ws[i] / tot) * 100).toFixed(ws[i] / tot < 0.01 ? 2 : 1)}%`)); })),
        el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: !can, onclick: () => send({ t: 'ranchHatch', egg: E.id }) },
          !open ? `🔒 Climb ${E.climb} floors (you: ${climb})` : full ? '🏡 Pen full' : free ? '🥚 Hatch free' : '🥚 Hatch')));
    })), el('div', { class: 'small muted', style: 'margin-top:6px' }, `Eggs unlock as your tower climbs (50 floors per Ascension count too). Every hatch has a ${(R.SHINY_CHANCE * 100).toFixed(1)}% chance to be ✨ shiny (x${R.SHINY_MULT} power). Incubator upgrades raise rare+ odds.`));
  }

  // 🏭 Jobs: your tower lines, who works there, and the idle critters
  let askedAt = 0;
  function renderJobs(body, me, r) {
    const L = ctx.S.lineIncome, now = performance.now();
    if ((!L || now - L.at > 4000) && now - askedAt > 2500) { askedAt = now; send({ t: 'lineIncome' }); }
    const lines = L ? L.lines.slice().sort((a, b) => b[2] - a[2]) : [], idle = r.crits.filter((c) => !c.job).sort((a, b) => R.power(b) - R.power(a));
    const working = r.crits.filter((c) => c.job).length, permits = R.workerCap(r);
    body.append(el('div', { class: 'notice' }, `🏭 A critter on a line raises that line's ore value by its 💪 power (Speedy and Lucky ones split it). Put your strongest critters on your richest lines. ⚠️ Working critters gather no Treats, so keep some resting if you want more eggs. ${working}/${permits} work permits used.`));
    /* auto: strongest idle critters onto the richest lines that have no worker (or a weaker one) */
    const plan = () => { const out = [], used = new Set(); let free = permits - working; const pool = idle.slice();
      for (const [f, slot] of lines) { const cur = r.crits.find((c) => c.job && c.job.f === f && c.job.slot === slot), best = pool[0]; if (!best) break;
        if (cur && R.power(cur) >= R.power(best)) continue; if (!cur && free <= 0) continue; if (!cur) free--; out.push([best.u, f, slot]); used.add(best.u); pool.shift(); }
      return out; };
    const P = plan();
    body.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: !P.length, title: 'Strongest idle critters onto your richest lines (they stop gathering Treats while they work)', onclick: () => { for (const [u, f, slot] of P) send({ t: 'ranchAssign', u, f, slot }); ctx.sfx('click'); } }, P.length ? `⚡ Auto-assign (${P.length} change${P.length > 1 ? 's' : ''})` : '✅ Best critters already working'),
      el('button', { class: 'btn', disabled: !working, onclick: () => { for (const c of r.crits) if (c.job) send({ t: 'ranchAssign', u: c.u, f: null }); } }, '🛌 Everyone rest')));
    if (!lines.length) { body.append(el('div', { class: 'small muted' }, L ? 'You have no lines yet. Buy one in your tower first.' : 'Loading your lines…')); return; }
    const tb = el('table', { class: 'lbtable' });
    tb.append(el('tr', {}, el('th', {}, 'Line'), el('th', {}, '💵 Income'), el('th', {}, 'Worker'), el('th', {}, '')));
    for (const [f, slot, ips] of lines) {
      const c = r.crits.find((x) => x.job && x.job.f === f && x.job.slot === slot), best = idle[0];
      tb.append(el('tr', {}, el('td', {}, lineName(f, slot)), el('td', { class: 'muted' }, `$${fmt(ips)}/s`),
        el('td', {}, c ? el('span', {}, `${face(c)} ${name(c)} ${stars(c.star)} `, el('span', { class: 'muted' }, `+${R.power(c).toFixed(1)}%`)) : el('span', { class: 'muted' }, '—')),
        el('td', { class: 'num' }, c ? el('button', { class: 'btn', style: 'padding:2px 8px', onclick: () => send({ t: 'ranchAssign', u: c.u, f: null }) }, 'Take off') : null,
          best && (!c ? working < permits : R.power(best) > R.power(c)) ? el('button', { class: 'btn primary', style: 'padding:2px 8px;margin-left:4px', title: `${name(best)} +${R.power(best).toFixed(1)}%`, onclick: () => send({ t: 'ranchAssign', u: best.u, f, slot }) }, `${face(best)} Put best idle`) : null)));
    }
    body.append(el('div', { class: 'lbscroll' }, tb));
  }

  // 🏡 Upgrades
  function renderUps(body, me, r) {
    body.append(el('div', { class: 'grid' }, ...Object.entries(R.UPGRADES).map(([id, U]) => {
      const lv = R.upLv(r, id), maxed = lv >= U.max, cost = maxed ? 0 : R.upCost(id, lv);
      return el('div', { class: 'card' + (maxed ? ' done' : '') }, el('div', { class: 't' }, `${U.icon} ${U.name} ${lv}/${U.max}`),
        el('div', { class: 'bar' }, el('div', { style: `width:${(lv / U.max) * 100}%` })),
        el('div', { class: 'small' }, `Now: ${U.desc(lv)}`), maxed ? null : el('div', { class: 'small muted' }, `Next: ${U.desc(lv + 1)}`),
        el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: maxed || r.treats < cost, onclick: () => send({ t: 'ranchUp', id }) }, maxed ? 'MAX' : `🍖 ${fmt(cost)}`)));
    })));
  }

  // 📖 Index: every species x stars; each entry is +0.25% tower sales forever
  function renderIndex(body, me, r) {
    const n = Object.keys(r.idx).length;
    body.append(el('div', { class: 'notice' }, `📖 ${n}/${R.INDEX_MAX} found. Every species at every star you have owned once counts: +${(R.MASTERY_PER_ENTRY * 100).toFixed(2)}% tower sales each, forever (now +${(n * R.MASTERY_PER_ENTRY * 100).toFixed(2)}%).`));
    for (const E of R.EGGS) {
      const sps = R.SPECIES_LIST.filter((x) => x.egg === E.id), got = sps.reduce((a, x) => a + [1, 2, 3, 4, 5].filter((s) => r.idx[x.id + ':' + s]).length, 0);
      body.append(el('h3', {}, `${E.icon} ${E.name} · ${got}/${sps.length * R.MAX_STAR}`),
        el('div', { class: 'ranch-index' }, ...sps.map((x) => { const seen = [1, 2, 3, 4, 5].filter((s) => r.idx[x.id + ':' + s]);
          return el('div', { class: 'ranch-idx' + (seen.length ? '' : ' unseen'), style: `border-color:${seen.length ? R.RAR[x.r].color : 'var(--border)'}` },
            el('div', { class: 'ranch-face' }, seen.length ? FACE[x.shape] || '🐾' : '❔'), el('div', { class: 'small' }, seen.length ? x.name : '???'),
            el('div', { class: 'small', style: `color:${R.RAR[x.r].color}` }, cap(x.r)),
            el('div', { class: 'small' }, ...[1, 2, 3, 4, 5].map((s) => el('span', { style: `color:${r.idx[x.id + ':' + s] ? '#fde047' : '#475569'}` }, '★')))); })));
    }
  }

  // server messages: a hatch reveal for 'ranchHatched' { c: the new critter }
  function onMsg(m) {
    if (m.t !== 'ranchHatched' || !m.c) return;
    const c = m.c, S2 = sp(c); if (!S2) return;
    const rare = R.RARITIES.indexOf(S2.r) >= 2 || c.sh;
    ctx.sfx(rare ? 'lucky' : 'click');
    const old = document.querySelector('.hatch-pop'); if (old) old.remove();
    const pop = el('div', { class: 'hatch-pop' + (rare ? ' rare' : ''), style: `--rc:${R.RAR[S2.r].color}`, onclick: () => pop.remove() },
      el('div', { class: 'hatch-face' }, face(c)), el('div', { class: 'hatch-name' }, name(c)),
      el('div', { class: 'hatch-rar' }, `${cap(S2.r)}${c.sh ? ' · ✨ SHINY' : ''}${trait(c) ? ' · ' + trait(c) : ''}`),
      el('div', { class: 'small muted' }, `💪 +${R.power(c).toFixed(1)}% line value · click to close`));
    document.body.append(pop); setTimeout(() => pop.remove(), rare ? 4200 : 2600);
  }

  /* open the Ranch menu on one tab (the stations in the walk-in ranch use this) */
  function openTab(k, u) { tab = k; armed = null; if (u !== undefined) sortBy = 'power'; ctx.openModal('ranch'); }

  return { renderModal, onMsg, openTab };
}
