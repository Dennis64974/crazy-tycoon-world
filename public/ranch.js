// 🐾 CRITTER RANCH: the client menu (design: RANCH-DESIGN.md, rules: shared/ranch.js as global RANCH, tasks: TASKS.md).
// client.js creates this once and calls:
//   ranchUI.renderModal(body, me)  when the Ranch menu (key 4) is drawn or refreshed (me = S.me, me.ranch = the ranch)
//   ranchUI.onMsg(m)               for server messages whose t starts with 'ranch'
// ctx gives you client.js helpers: { S, send, el, fmt, toast, sfx, openModal, renderModal, closeModal }
// The menu is "live" (redrawn from every `me` update, at most ~1.5x a second), so all state that must survive a redraw
// (the open tab, a Release button that is armed) lives in this closure, not in the DOM.
const R = window.RANCH, F = window.FARM;   // 🌾 the Ranch is a farm now (shared/farm.js)

export function createRanchUI(ctx) {
  const { send, el, fmt } = ctx;
  let tab = 'farm', armed = null, armedAt = 0, sortBy = 'power', tradeN = 0;
  const TABS = [['farm', '🌾 Farm'], ['market', '🏪 Market'], ['workers', '👷 Workers'], ['eggs', '🥚 Eggs'], ['pen', '🐾 Critters'], ['ups', '🏡 Upgrades'], ['index', '📖 Index']];
  const coins = (n) => `🪙 ${fmt(n)}`;
  /* a face for each body shape (the 3D critters are a later task) */
  const FACE = { bun: '🐰', mouse: '🐭', quad: '🦊', bug: '🐞', wyrm: '🐉', toad: '🐸', bird: '🦉', imp: '😈', blob: '🫧', golem: '🗿' };

  const sp = (c) => R.SPECIES[c.s];
  const face = (c) => (sp(c) ? FACE[sp(c).shape] || '🐾' : '❔');
  const name = (c) => (c.sh ? '✨ ' : '') + (sp(c) ? sp(c).name : '???');
  const stars = (n) => '★'.repeat(n || 1);
  const rarColor = (c) => (sp(c) ? R.RAR[sp(c).r].color : '#94a3b8');
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const trait = (c) => { const T = R.TRAITS[c.tr]; return T && T.name ? `${T.icon} ${T.name}` : ''; };
  const TRAIT_HELP = { speedy: 'works 1.5× faster', lucky: 'field hand: 25% chance of an extra crop', forager: 'a keen nose (no farm effect yet)', studious: 'x2 XP' };
  const apmOf = (c) => F.apm(R.power(c), c.tr);
  const lineName = (f, slot) => `Floor ${f + 1} · Line ${slot + 1}`;

  function renderModal(body, me) {
    const r = me.ranch;
    if (!me.ranchOpen || !r || !r.farm) { body.append(el('h2', {}, '🌾 Your Farm'), el('div', { class: 'notice' }, '🚧 The farm is still being built.')); return; }
    const workers = r.crits.filter((c) => c.job).length, fm = r.farm, V = F.vehicleOf(fm);
    body.append(
      el('div', { class: 'lbtabs' }, ...TABS.map(([k, label]) => el('button', { class: 'lbtab' + (tab === k ? ' on' : ''), onclick: () => { tab = k; armed = null; ctx.sfx('click'); ctx.renderModal(); } }, label))),
      el('h2', {}, '🌾 Your Farm'),
      el('div', { class: 'ranch-stats' },
        stat('🪙 Farm Coins', fmt(Math.floor(r.treats)), `earned ${fmt(fm.earned || 0)} in total`),
        stat('🌾 Farm level', String(fm.lv), `${fmt(Math.floor(fm.xp))}/${fmt(F.xpForLevel(fm.lv))} XP`),
        stat('🏚️ Barn', `${F.countOf(fm.store)}/${F.barnCap(fm)}`, `${V.icon} cargo ${F.countOf(fm.cargo)}/${V.cap}`),
        stat('👷 Farmhands', `${workers}/${R.workerCap(r)}`, `${r.crits.length}/${R.penCap(r)} critters`)));
    if (tab === 'farm') renderFarm(body, me, r);
    else if (tab === 'market') renderMarket(body, me, r);
    else if (tab === 'workers') renderWorkers(body, me, r);
    else if (tab === 'pen') renderPen(body, me, r);
    else if (tab === 'eggs') renderEggs(body, me, r);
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
    const feed = (n, label) => el('button', { class: 'btn', style: 'padding:3px 8px', disabled: atMax || n < 1 || r.treats < n, title: `${n} Farm Coins = ${n * R.FEED_XP} XP`, onclick: () => send({ t: 'ranchFeed', u: c.u, n }) }, label);
    /* "Max": the Treats that take it to its level cap (or all you have) */
    let toCap = -(c.xp || 0); for (let l = c.lv || 1; l < maxLv; l++) toCap += R.xpForLevel(l);
    const maxN = Math.max(0, Math.min(Math.floor(r.treats), Math.ceil(toCap / R.FEED_XP)));
    const isArmed = armed === c.u && performance.now() - armedAt < 3000;
    return el('div', { class: 'card ranch-crit', style: `border-color:${rarColor(c)}` },
      el('div', { class: 'ranch-head' }, el('span', { class: 'ranch-face' }, face(c)),
        el('div', {}, el('div', { class: 't' }, name(c), ' ', el('span', { style: 'color:#fde047' }, stars(c.star))),
          el('div', { class: 'small', style: `color:${rarColor(c)}` }, `${cap(S2.r)} · ${R.eggById(S2.egg).icon} ${R.eggById(S2.egg).name.replace(' Egg', '')}${trait(c) ? ' · ' + trait(c) : ''}`)),
        c.lk ? el('span', { class: 'ranch-lock', title: 'Locked' }, '🔒') : null),
      el('div', { class: 'small' }, `👷 ${apmOf(c).toFixed(1)} jobs/min as a farmhand · Lv ${c.lv}/${maxLv}`),
      el('div', { class: 'bar' }, el('div', { style: `width:${atMax ? 100 : Math.min(100, ((c.xp || 0) / need) * 100)}%;background:${rarColor(c)}` })),
      el('div', { class: 'small muted' }, c.job && c.job.farm ? `${F.JOBS[c.job.farm].icon} ${F.JOBS[c.job.farm].name}` : '🛌 Resting (give it a job in 👷 Workers)'),
      c.tr && c.tr !== 'none' ? el('div', { class: 'small muted' }, `${R.TRAITS[c.tr].icon} ${TRAIT_HELP[c.tr] || ''}`) : null,
      el('div', { class: 'btnrow', style: 'flex-wrap:wrap;gap:4px' },
        ...(atMax ? [el('span', { class: 'small muted' }, `Max level for ${c.star}★`)] : [feed(10, '🪙 10'), feed(100, '🪙 100'), feed(maxN, `🪙 Max (${fmt(maxN)})`)]),
        el('button', { class: 'btn' + (mg ? ' primary' : ''), style: 'padding:3px 8px', disabled: !mg, title: mg ? `Merge 3 into one ${stars((c.star || 1) + 1)}` : `Needs ${R.MERGE_N} resting, unlocked ${S2.name} ${stars(c.star)}`, onclick: () => send({ t: 'ranchMerge', u: c.u }) }, `⭐ Merge`),
        el('button', { class: 'btn', style: 'padding:3px 8px', title: c.lk ? 'Unlock' : 'Lock: never merged or released', onclick: () => send({ t: 'ranchLock', u: c.u }) }, c.lk ? '🔓' : '🔒'),
        el('button', { class: 'btn' + (isArmed ? ' danger' : ''), style: 'padding:3px 8px', disabled: c.lk || !!c.job, title: c.job ? 'Take it off its job first' : 'Release for 25% of its egg in Farm Coins',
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
        el('div', { class: 'small' }, free ? `🎁 FREE (${r.free} left)` : coins(E.cost), el('span', { class: 'muted' }, ` · ${F.apm(E.base, 'none').toFixed(1)}+ jobs/min`)),
        el('div', { class: 'ranch-odds' }, ...R.RARITIES.map((k, i) => { const S2 = R.SPECIES[E.id + '_' + i];
          return el('div', { class: 'small' }, el('span', { style: `color:${R.RAR[k].color}` }, `${FACE[S2.shape] || ''} ${S2.name}`), el('span', { class: 'muted' }, ` ${((ws[i] / tot) * 100).toFixed(ws[i] / tot < 0.01 ? 2 : 1)}%`)); })),
        el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: !can, onclick: () => send({ t: 'ranchHatch', egg: E.id }) },
          !open ? `🔒 Climb ${E.climb} floors (you: ${climb})` : full ? '🏡 Pen full' : free ? '🥚 Hatch free' : '🥚 Hatch')));
    })), el('div', { class: 'small muted', style: 'margin-top:6px' }, `Eggs unlock as your tower climbs (50 floors per Ascension count too). Every hatch has a ${(R.SHINY_CHANCE * 100).toFixed(1)}% chance to be ✨ shiny (x${R.SHINY_MULT} power). Incubator upgrades raise rare+ odds.`));
  }

  // 🌾 Farm: plots, coops (buy animals), barn, vehicles
  function renderFarm(body, me, r) {
    const fm = r.farm, now = Date.now(), ready = fm.plots.filter((P) => P.c && F.progressAt(P, now, r) >= 1).length, growing = fm.plots.filter((P) => P.c).length - ready;
    body.append(el('div', { class: 'notice' }, `🌾 Plant seeds by clicking a plot (pick the seed top right), water it (×2 speed), harvest when it glows. Animals fill their coop by themselves: click to collect. Everything goes to the 🏚️ barn: sell it at your 🏪 stand (half price) or load your vehicle at the 🚚 dock and haul it to the 🎪 Capital market for full price.`));
    const buy = (what, cost, label, extra = {}) => el('button', { class: 'btn primary', disabled: r.treats < cost, onclick: () => send({ t: 'farmBuy', what, ...extra }) }, `${label} ${coins(cost)}`);
    body.append(el('h3', {}, `🌾 Fields · ${fm.plots.length}/${F.PLOTS_MAX} plots · ${growing} growing · ${ready} ripe`),
      el('div', { class: 'grid' }, ...F.CROPS.map((C) => { const open = fm.lv >= C.lv; return el('div', { class: 'card', style: open ? '' : 'opacity:.55' },
        el('div', { class: 't' }, `${C.icon} ${C.name}`), el('div', { class: 'small' }, open ? `seed ${coins(C.seed)} · ${C.grow >= 60 ? C.grow / 60 + ' min' : C.grow + ' s'} watered` : `🔒 farm level ${C.lv}`),
        el('div', { class: 'small muted' }, `${C.yield} × ${F.GOODS[C.id].icon} worth ${coins(F.GOODS[C.id].price)} in town`)); })),
      el('div', { class: 'btnrow' }, fm.plots.length < F.PLOTS_MAX ? buy('plot', F.plotCost(fm.plots.length), '🛒 Buy a plot') : el('span', { class: 'small muted' }, 'All plots bought')));
    body.append(el('h3', {}, `🐔 Coops · ${fm.slots.length}/${F.SLOTS_MAX}`),
      el('div', { class: 'grid' }, ...fm.slots.map((S0, i) => { const A = S0.a && F.animalById(S0.a);
        if (A) { const n = F.coopCount(S0, now); return el('div', { class: 'card' }, el('div', { class: 't' }, `${A.icon} ${A.name}`), el('div', { class: 'small' }, `${F.GOODS[A.good].icon} ${n}/${A.cap} ready · one every ${A.every}s`), el('div', { class: 'small muted' }, `${F.GOODS[A.good].name} worth ${coins(F.GOODS[A.good].price)} in town`)); }
        return el('div', { class: 'card' }, el('div', { class: 't' }, `🐣 Empty coop ${i + 1}`), el('div', { class: 'btnrow', style: 'flex-wrap:wrap;gap:4px' }, ...F.ANIMALS.map((A2) => el('button', { class: 'btn', style: 'padding:3px 8px', disabled: fm.lv < A2.lv || r.treats < A2.cost, title: fm.lv < A2.lv ? `Farm level ${A2.lv}` : `${A2.name}: ${F.GOODS[A2.good].icon} every ${A2.every}s`, onclick: () => send({ t: 'farmBuy', what: 'animal', i, id: A2.id }) }, fm.lv < A2.lv ? `🔒 ${A2.icon}` : `${A2.icon} ${fmt(A2.cost)}`)))); })),
      el('div', { class: 'btnrow' }, fm.slots.length < F.SLOTS_MAX ? buy('slot', F.slotCost(fm.slots.length), '🛒 Build a coop') : el('span', { class: 'small muted' }, 'All coops built')));
    body.append(el('h3', {}, '🏚️ Barn and 🚚 vehicles'),
      el('div', { class: 'grid' },
        el('div', { class: 'card' }, el('div', { class: 't' }, `🏚️ Barn ${fm.barn}/${F.BARN_MAX}`), el('div', { class: 'small' }, `holds ${F.barnCap(fm)} goods`), el('div', { class: 'btnrow' }, fm.barn < F.BARN_MAX ? buy('barn', F.barnCost(fm.barn), '⬆ +25 space') : el('span', { class: 'small muted' }, 'MAX'))),
        ...F.VEHICLES.slice(1).map((V, k0) => { const k = k0 + 1, owned = fm.veh >= k, open = fm.lv >= V.lv;
          return el('div', { class: 'card' + (owned ? ' done' : ''), style: open || owned ? '' : 'opacity:.55' }, el('div', { class: 't' }, `${V.icon} ${V.name}`), el('div', { class: 'small' }, `carries ${V.cap} · ${V.speed}× speed hauling`),
            el('div', { class: 'btnrow' }, owned ? el('span', { class: 'small muted' }, fm.veh === k ? '✅ your ride' : 'owned') : !open ? el('span', { class: 'small muted' }, `🔒 farm level ${V.lv}`) : el('button', { class: 'btn primary', disabled: r.treats < V.cost || k !== fm.veh + 1 && false, onclick: () => send({ t: 'farmBuy', what: 'veh', id: k }) }, coins(V.cost)))); })));
  }
  // 🏪 Market: the barn, the stand, loading, town prices, the mine exchange
  function renderMarket(body, me, r) {
    const fm = r.farm, V = F.vehicleOf(fm), mkt = me.farmMkt || {}, inFarm = !!ctx.S.inRanch;
    const rows = F.GOOD_IDS.filter((id) => fm.store[id] || fm.cargo[id]).map((id) => ({ id, G2: F.GOODS[id], st: fm.store[id] || 0, cg: fm.cargo[id] || 0, d: F.demandOf(mkt, id) }));
    body.append(el('div', { class: 'notice' }, `🏪 Your stand pays half price right here. 🎪 The Capital market pays full price × demand (shared by the whole server: the more everyone sells of something, the lower its price). Load up at the 🚚 dock, walk out (key 4) and haul it there: no fast travel with a load.`));
    const tb = el('table', { class: 'lbtable' }); tb.append(el('tr', {}, el('th', {}, 'Good'), el('th', {}, '🏚️ Barn'), el('th', {}, `${V.icon} Cargo`), el('th', {}, '🏪 Stand'), el('th', {}, '🎪 Town now'), el('th', {}, '')));
    for (const x of rows) tb.append(el('tr', {}, el('td', {}, `${x.G2.icon} ${x.G2.name}`), el('td', {}, fmt(x.st)), el('td', {}, fmt(x.cg)), el('td', { class: 'muted' }, coins(x.G2.price * F.STAND_MULT)),
      el('td', { style: `color:${x.d >= 1 ? '#86efac' : x.d < 0.7 ? '#fca5a5' : '#e2e8f0'}` }, `${coins(x.G2.price * x.d)} (×${x.d.toFixed(2)})`),
      el('td', { class: 'num' }, x.st ? el('button', { class: 'btn', style: 'padding:2px 8px', disabled: !inFarm, title: inFarm ? '' : 'At your farm only', onclick: () => send({ t: 'farmStand', good: x.id }) }, '🏪 Sell') : null)));
    if (rows.length) body.append(el('div', { class: 'lbscroll' }, tb)); else body.append(el('div', { class: 'small muted' }, 'Your barn and cargo are empty. Harvest something!'));
    body.append(el('div', { class: 'btnrow', style: 'flex-wrap:wrap' },
      el('button', { class: 'btn', disabled: !inFarm || !F.countOf(fm.store), onclick: () => send({ t: 'farmStand' }) }, '🏪 Sell the whole barn at the stand'),
      el('button', { class: 'btn primary', disabled: !inFarm || !F.countOf(fm.store), onclick: () => send({ t: 'farmLoad' }) }, `${V.icon} Load cargo (${F.countOf(fm.cargo)}/${V.cap})`),
      el('button', { class: 'btn', disabled: !inFarm || !F.countOf(fm.cargo), onclick: () => send({ t: 'farmLoad', back: true }) }, '↩ Unload'),
      inFarm ? null : el('span', { class: 'small muted' }, 'Stand and loading work at your farm (key 4).')));
    body.append(el('h3', {}, '🎪 Capital market prices (live, whole server)'), el('div', { class: 'ranch-index' }, ...F.GOOD_IDS.map((id) => { const d = F.demandOf(mkt, id);
      return el('div', { class: 'ranch-idx' }, el('div', { class: 'ranch-face' }, F.GOODS[id].icon), el('div', { class: 'small' }, F.GOODS[id].name), el('div', { class: 'small', style: `color:${d >= 1 ? '#86efac' : d < 0.7 ? '#fca5a5' : '#e2e8f0'}` }, `${coins(F.GOODS[id].price * d)} ×${d.toFixed(2)}`)); })));
    const sh = Math.floor(me.mine.shards || 0), rate = F.tradeRate(me.mine.rank), opts = [100, 1000, 10000, sh].filter((n, i, a) => n >= 1 && n <= sh && a.indexOf(n) === i);
    body.append(el('h3', {}, '💠 Mine exchange'), el('div', { class: 'small muted' }, `While crops grow, go mining: trade 💠 Shards for Farm Coins at ${rate.toFixed(2)} each (better at higher mine ranks). You have 💠 ${fmt(sh)}.`),
      el('div', { class: 'btnrow', style: 'flex-wrap:wrap' }, ...(opts.length ? opts.map((n) => el('button', { class: 'btn', onclick: () => send({ t: 'farmTrade', n }) }, `💠 ${fmt(n)} → ${coins(Math.floor(n * rate))}`)) : [el('span', { class: 'small muted' }, 'No Shards yet: mine some in your Prison Mine (key 2).')])));
  }
  // 👷 Workers: critters as farmhands
  function renderWorkers(body, me, r) {
    const fm = r.farm, cap = R.workerCap(r), working = r.crits.filter((c) => c.job).length;
    body.append(el('div', { class: 'notice' }, `👷 Critters work your farm while you mine, haul or sleep (up to 6 hours away). Stronger critters (stars, levels, rarity) do more jobs a minute. Field hands replant the seed below; Work Permits (Upgrades) allow more farmhands (${working}/${cap}).`));
    body.append(el('div', { class: 'btnrow', style: 'flex-wrap:wrap' }, el('span', { class: 'small muted' }, 'Field hands plant:'), ...F.CROPS.filter((C) => fm.lv >= C.lv).map((C) => el('button', { class: 'btn' + (fm.auto === C.id ? ' primary' : ''), style: 'padding:3px 8px', onclick: () => send({ t: 'farmAuto', crop: C.id }) }, `${C.icon} ${C.name}`))));
    if (!r.crits.length) { body.append(el('div', { class: 'notice' }, '🥚 No critters yet. Hatch some in the 🥚 Eggs tab: they are your farmhands.')); return; }
    const tb = el('table', { class: 'lbtable' }); tb.append(el('tr', {}, el('th', {}, 'Critter'), el('th', {}, 'Speed'), el('th', {}, 'Job')));
    for (const c of r.crits.slice().sort((a, b) => R.power(b) - R.power(a))) {
      const cur = c.job && c.job.farm, btn = (job, label) => el('button', { class: 'btn' + (cur === job ? ' primary' : ''), style: 'padding:2px 8px;margin:1px', disabled: !cur && job && working >= cap, onclick: () => send({ t: 'ranchAssign', u: c.u, job }) }, label);
      tb.append(el('tr', {}, el('td', {}, `${face(c)} ${name(c)} `, el('span', { style: 'color:#fde047' }, stars(c.star))), el('td', { class: 'muted' }, `${apmOf(c).toFixed(1)}/min${c.tr && c.tr !== 'none' ? ' ' + R.TRAITS[c.tr].icon : ''}`),
        el('td', {}, ...Object.entries(F.JOBS).map(([k, J]) => btn(k, `${J.icon} ${J.name.split(' ')[0]}`)), btn(null, '🛌'))));
    }
    body.append(el('div', { class: 'lbscroll' }, tb), el('div', { class: 'small muted' }, Object.values(F.JOBS).map((J) => `${J.icon} ${J.name}: ${J.desc}`).join(' · ')));
  }

  // 🏡 Upgrades
  function renderUps(body, me, r) {
    body.append(el('div', { class: 'grid' }, ...Object.entries(R.UPGRADES).map(([id, U]) => {
      const lv = R.upLv(r, id), maxed = lv >= U.max, cost = maxed ? 0 : R.upCost(id, lv);
      return el('div', { class: 'card' + (maxed ? ' done' : '') }, el('div', { class: 't' }, `${U.icon} ${U.name} ${lv}/${U.max}`),
        el('div', { class: 'bar' }, el('div', { style: `width:${(lv / U.max) * 100}%` })),
        el('div', { class: 'small' }, `Now: ${U.desc(lv)}`), maxed ? null : el('div', { class: 'small muted' }, `Next: ${U.desc(lv + 1)}`),
        el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: maxed || r.treats < cost, onclick: () => send({ t: 'ranchUp', id }) }, maxed ? 'MAX' : coins(cost))));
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
    if (m.t === 'ranchHatched' && m.c) setTimeout(() => ctx.toast && ctx.toast('👷 Give your new critter a farm job in Ranch → Workers!', 'good'), 2800);
    if (m.t !== 'ranchHatched' || !m.c) return;
    const c = m.c, S2 = sp(c); if (!S2) return;
    const rare = R.RARITIES.indexOf(S2.r) >= 2 || c.sh;
    ctx.sfx(rare ? 'lucky' : 'click');
    const old = document.querySelector('.hatch-pop'); if (old) old.remove();
    const pop = el('div', { class: 'hatch-pop' + (rare ? ' rare' : ''), style: `--rc:${R.RAR[S2.r].color}`, onclick: () => pop.remove() },
      el('div', { class: 'hatch-face' }, face(c)), el('div', { class: 'hatch-name' }, name(c)),
      el('div', { class: 'hatch-rar' }, `${cap(S2.r)}${c.sh ? ' · ✨ SHINY' : ''}${trait(c) ? ' · ' + trait(c) : ''}`),
      el('div', { class: 'small muted' }, `👷 ${apmOf(c).toFixed(1)} farm jobs/min · click to close`));
    document.body.append(pop); setTimeout(() => pop.remove(), rare ? 4200 : 2600);
  }

  /* open the Ranch menu on one tab (the stations in the walk-in ranch use this) */
  function openTab(k, u) { tab = k; armed = null; if (u !== undefined) sortBy = 'power'; ctx.openModal('ranch'); }

  return { renderModal, onMsg, openTab };
}
