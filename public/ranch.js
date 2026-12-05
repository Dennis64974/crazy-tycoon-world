// 🌾 THE FARM: the client menu (rules: shared/farm.js as global FARM, upgrades: shared/ranch.js as global RANCH).
// client.js creates this once and calls:
//   ranchUI.renderModal(body, me)  when the Farm menu (key 4) is drawn or refreshed (me = S.me, me.ranch = the farm save)
//   ranchUI.onMsg(m)               for server messages whose t starts with 'ranch'
//   ranchUI.openTab(k)             the stations in the walk-in farm open a tab
// ctx gives you client.js helpers: { S, send, el, fmt, toast, sfx, openModal, renderModal, closeModal }
// The menu is "live" (redrawn from every `me` update), so state that must survive a redraw lives in this closure.
const R = window.RANCH, F = window.FARM;

export function createRanchUI(ctx) {
  const { send, el, fmt } = ctx;
  let tab = 'farm', armed = null, armedAt = 0;
  const TABS = [['farm', '🌾 Farm'], ['tools', '🚜 Equipment'], ['market', '🏪 Market'], ['workers', '👷 Workers'], ['ups', '🏡 Upgrades']];
  const coins = (n) => `🪙 ${fmt(n)}`;
  const secs = (x) => (x >= 60 ? `${Math.round(x / 6) / 10} min` : `${Math.round(x)} s`);

  function renderModal(body, me) {
    const r = me.ranch;
    if (!me.ranchOpen || !r || !r.farm) { body.append(el('h2', {}, '🌾 Your Farm'), el('div', { class: 'notice' }, '🚧 The farm is still being built.')); return; }
    const fm = r.farm, V = F.vehicleOf(fm), T = F.toolOf(fm), era = F.eraOf(fm), E = F.ERAS[era], hands = fm.hands || [];
    body.append(
      el('div', { class: 'lbtabs' }, ...TABS.map(([k, label]) => el('button', { class: 'lbtab' + (tab === k ? ' on' : ''), onclick: () => { tab = k; armed = null; ctx.sfx('click'); ctx.renderModal(); } }, label))),
      el('h2', {}, '🌾 Your Farm'),
      el('div', { class: 'farm-era' }, el('b', {}, `${E.icon} Era ${era}: ${E.name}`), el('span', { class: 'small muted' }, ` · ${E.goal}`)),
      el('div', { class: 'ranch-stats' },
        stat('🪙 Farm Coins', fmt(Math.floor(r.treats)), `earned ${fmt(fm.earned || 0)} in total`),
        stat('🌾 Farm level', String(fm.lv), `${fmt(Math.floor(fm.xp))}/${fmt(F.xpForLevel(fm.lv))} XP · 🏙️ tower sales +${Math.round((window.G.farmTowerMult(me) - 1) * 100)}%`),
        stat('🏚️ Barn', `${F.countOf(fm.store)}/${F.barnCap(fm)}`, `${V.icon} cargo ${F.countOf(fm.cargo)}/${V.cap}`),
        stat(`${T.icon} Equipment`, `${T.n} plot${T.n > 1 ? 's' : ''}/click`, T.name),
        stat('👷 Farmhands', `${hands.filter((h) => h.job).length}/${hands.length}`, `beds ${F.handCap(r)}`)));
    if (tab === 'farm') renderFarm(body, me, r);
    else if (tab === 'tools') renderTools(body, me, r);
    else if (tab === 'market') renderMarket(body, me, r);
    else if (tab === 'workers') renderWorkers(body, me, r);
    else renderUps(body, me, r);
  }
  const stat = (label, val, sub) => el('div', { class: 'ranch-stat' }, el('span', { class: 'small muted' }, label), el('b', {}, val), el('span', { class: 'small muted' }, sub));

  // 🌾 Farm: crops, plots, coops, barn
  function renderFarm(body, me, r) {
    const fm = r.farm, now = Date.now(), ready = fm.plots.filter((P) => P.c && F.progressAt(P, now, r) >= 1).length, growing = fm.plots.filter((P) => P.c).length - ready, T = F.toolOf(fm);
    body.append(el('div', { class: 'notice' }, `🌾 Seeds cost coins up front: keep some seed money! Click a plot to plant (your ${T.icon} ${T.name} works ${T.n} plot${T.n > 1 ? 's' : ''} per click), water it (×2 speed), harvest when it glows. Coops fill by themselves. Everything goes to the 🏚️ barn.`));
    const buy = (what, cost, label, extra = {}) => el('button', { class: 'btn primary', disabled: r.treats < cost, onclick: () => send({ t: 'farmBuy', what, ...extra }) }, `${label} ${coins(cost)}`);
    body.append(el('h3', {}, `🌾 Fields · ${fm.plots.length}/${F.PLOTS_MAX} plots · ${growing} growing · ${ready} ripe`),
      el('div', { class: 'grid' }, ...F.CROPS.map((C) => { const open = fm.lv >= C.lv, G2 = F.GOODS[C.id]; return el('div', { class: 'card', style: open ? '' : 'opacity:.55' },
        el('div', { class: 't' }, `${C.icon} ${C.name}`), el('div', { class: 'small' }, open ? `seed ${coins(C.seed)} · ${secs(C.grow)} watered` : `🔒 farm level ${C.lv}`),
        el('div', { class: 'small muted' }, `${C.yield} × ${G2.icon} worth ${coins(G2.price)} in town${G2.stand ? ' · 🏪 stand ok' : ' · 🚚 town only'}`)); })),
      el('div', { class: 'btnrow' }, fm.plots.length < F.PLOTS_MAX ? buy('plot', F.plotCost(fm.plots.length), '🛒 Buy a plot') : el('span', { class: 'small muted' }, 'All plots bought')));
    body.append(el('h3', {}, '🐔 Animal areas'),
      el('div', { class: 'grid' }, ...fm.slots.map((S0, i) => { const A = S0.a && F.animalById(S0.a);
        if (A) { const n = F.coopCount(S0, now), G2 = F.GOODS[A.good], k = F.animalsIn(S0); return el('div', { class: 'card' }, el('div', { class: 't' }, `${A.icon} ${k} ${A.name.toLowerCase()} (max ${F.PEN_MAX})`), el('div', { class: 'small' }, `${G2.icon} ${n}/${F.penCap(S0)} lying in the pen · one every ${Math.round(F.layEvery(S0))}s`), k < F.PEN_MAX ? el('button', { class: 'btn', style: 'padding:3px 8px;margin:4px 0', disabled: r.treats < F.animalCost(A, k), onclick: () => send({ t: 'farmBuy', what: 'animal', i }) }, `+1 ${A.icon} · 🪙 ${fmt(F.animalCost(A, k))}`) : null, el('div', { class: 'small muted' }, `${G2.name} worth ${coins(G2.price)}${G2.stand ? ' · 🏪 stand ok' : ' · 🚚 town only'}`)); }
        return el('div', { class: 'card' }, el('div', { class: 't' }, `🐣 ${F.ANIMALS[i].icon} ${F.ANIMALS[i].name} area (empty)`), el('div', { class: 'btnrow', style: 'flex-wrap:wrap;gap:4px' }, ...[F.ANIMALS[i]].map((A2) => el('button', { class: 'btn', style: 'padding:3px 8px', disabled: fm.lv < A2.lv || r.treats < A2.cost, title: fm.lv < A2.lv ? `Farm level ${A2.lv}` : `${A2.name}: ${F.GOODS[A2.good].icon} every ${A2.every}s`, onclick: () => send({ t: 'farmBuy', what: 'animal', i, id: A2.id }) }, fm.lv < A2.lv ? `🔒 ${A2.icon}` : `${A2.icon} ${fmt(A2.cost)}`)))); })),
      el('div', { class: 'btnrow' }, el('span', { class: 'small muted' }, 'Every animal has its own area on the farm: buy more at its 🪧 sign, walk over what they lay to pick it up.')));
    body.append(el('h3', {}, '🏚️ Barn'), el('div', { class: 'grid' },
      el('div', { class: 'card' }, el('div', { class: 't' }, `🏚️ Barn ${fm.barn}/${F.BARN_MAX}`), el('div', { class: 'small' }, `holds ${F.barnCap(fm)} goods (${F.countOf(fm.store)} now)`), el('div', { class: 'small muted' }, 'A full barn stops harvests and coop hands.'),
        el('div', { class: 'btnrow' }, fm.barn < F.BARN_MAX ? buy('barn', F.barnCost(fm.barn), '⬆ +25 space') : el('span', { class: 'small muted' }, 'MAX')))));
  }

  // 🚜 Equipment (field work) and 🚚 vehicles (hauling)
  function renderTools(body, me, r) {
    const fm = r.farm, tl = fm.tool || 0;
    body.append(el('div', { class: 'notice' }, '🚜 Field equipment turns one click into a sweep: plant, water or harvest many plots at once (and collect several coops). 🚚 Vehicles carry your cargo to the Capital: more capacity means fewer trips, more speed means shorter ones. Trucks also let 👷 drivers run town trips for you.'));
    body.append(el('h3', {}, '🚜 Field equipment'), el('div', { class: 'grid' }, ...F.TOOLS.map((T, k) => { const owned = tl >= k, open = fm.lv >= T.lv;
      return el('div', { class: 'card' + (owned ? ' done' : ''), style: open || owned ? '' : 'opacity:.55' }, el('div', { class: 't' }, `${T.icon} ${T.name}`), el('div', { class: 'small' }, `${T.n} plot${T.n > 1 ? 's' : ''} per click · ${Math.ceil(T.n / 2)} coop${T.n > 2 ? 's' : ''}`),
        el('div', { class: 'btnrow' }, owned ? el('span', { class: 'small muted' }, tl === k ? '✅ in use' : 'owned') : !open ? el('span', { class: 'small muted' }, `🔒 farm level ${T.lv}`) : el('button', { class: 'btn primary', disabled: r.treats < T.cost, onclick: () => send({ t: 'farmBuy', what: 'tool', id: k }) }, coins(T.cost)))); })));
    body.append(el('h3', {}, '🚚 Vehicles'), el('div', { class: 'grid' }, ...F.VEHICLES.slice(1).map((V, k0) => { const k = k0 + 1, owned = fm.veh >= k, open = fm.lv >= V.lv;
      return el('div', { class: 'card' + (owned ? ' done' : ''), style: open || owned ? '' : 'opacity:.55' }, el('div', { class: 't' }, `${V.icon} ${V.name}`), el('div', { class: 'small' }, `carries ${V.cap} · ${V.speed}× speed hauling${k >= F.DRIVER_VEH ? ` · 🚛 driver trip ${secs(F.DRIVE_SECS / V.speed)}` : ''}`),
        el('div', { class: 'btnrow' }, owned ? el('span', { class: 'small muted' }, fm.veh === k ? '✅ your ride' : 'owned') : !open ? el('span', { class: 'small muted' }, `🔒 farm level ${V.lv}`) : el('button', { class: 'btn primary', disabled: r.treats < V.cost, onclick: () => send({ t: 'farmBuy', what: 'veh', id: k }) }, coins(V.cost)))); })));
  }

  // 🏪 Market: the barn, the stand, loading, town prices, the mine exchange
  function renderMarket(body, me, r) {
    const fm = r.farm, V = F.vehicleOf(fm), mkt = me.farmMkt || {}, inFarm = !!ctx.S.inRanch;
    const rows = F.GOOD_IDS.filter((id) => fm.store[id] || fm.cargo[id]).map((id) => ({ id, G2: F.GOODS[id], st: fm.store[id] || 0, cg: fm.cargo[id] || 0, d: F.demandOf(mkt, id) }));
    body.append(el('div', { class: 'notice' }, `Two ways to cash out. 🏪 Your roadside stand: instant, right here, ${Math.round(F.STAND_MULT * 100)}% price, but it only buys ${F.STAND_GOODS.map((id) => F.GOODS[id].icon).join(' ')}. 🎪 The Capital market: everything, full price × demand (shared by the whole server). Load up at the 🚚 dock, walk out (key 4) and haul it there: no fast travel with a load, so make every trip count.`));
    const tb = el('table', { class: 'lbtable' }); tb.append(el('tr', {}, el('th', {}, 'Good'), el('th', {}, '🏚️ Barn'), el('th', {}, `${V.icon} Cargo`), el('th', {}, '🏪 Stand'), el('th', {}, '🎪 Town now'), el('th', {}, '')));
    for (const x of rows) tb.append(el('tr', {}, el('td', {}, `${x.G2.icon} ${x.G2.name}`), el('td', {}, fmt(x.st)), el('td', {}, fmt(x.cg)), el('td', { class: 'muted' }, x.G2.stand ? coins(x.G2.price * F.STAND_MULT) : '🚫 town only'),
      el('td', { style: `color:${x.d >= 1 ? '#86efac' : x.d < 0.7 ? '#fca5a5' : '#e2e8f0'}` }, `${coins(x.G2.price * x.d)} (×${x.d.toFixed(2)})`),
      el('td', { class: 'num' }, x.st && x.G2.stand ? el('button', { class: 'btn', style: 'padding:2px 8px', disabled: !inFarm, title: inFarm ? '' : 'At your farm only', onclick: () => send({ t: 'farmStand', good: x.id }) }, '🏪 Sell') : null)));
    if (rows.length) body.append(el('div', { class: 'lbscroll' }, tb)); else body.append(el('div', { class: 'small muted' }, 'Your barn and cargo are empty. Harvest something!'));
    const standable = F.STAND_GOODS.some((id) => fm.store[id] > 0);
    body.append(el('div', { class: 'btnrow', style: 'flex-wrap:wrap' },
      el('button', { class: 'btn', disabled: !inFarm || !standable, onclick: () => send({ t: 'farmStand' }) }, `🏪 Sell all ${F.STAND_GOODS.map((id) => F.GOODS[id].icon).join('')} at the stand`),
      el('button', { class: 'btn primary', disabled: !inFarm || !F.countOf(fm.store), onclick: () => send({ t: 'farmLoad' }) }, `${V.icon} Load cargo (${F.countOf(fm.cargo)}/${V.cap})`),
      el('button', { class: 'btn', disabled: !inFarm || !F.countOf(fm.cargo), onclick: () => send({ t: 'farmLoad', back: true }) }, '↩ Unload'),
      inFarm ? null : el('span', { class: 'small muted' }, 'Stand and loading work at your farm (key 4).')));
    body.append(el('h3', {}, '🎪 Capital market prices (live, whole server)'), el('div', { class: 'ranch-index' }, ...F.GOOD_IDS.map((id) => { const d = F.demandOf(mkt, id);
      return el('div', { class: 'ranch-idx' }, el('div', { class: 'ranch-face' }, F.GOODS[id].icon), el('div', { class: 'small' }, F.GOODS[id].name), el('div', { class: 'small', style: `color:${d >= 1 ? '#86efac' : d < 0.7 ? '#fca5a5' : '#e2e8f0'}` }, `${coins(F.GOODS[id].price * d)} ×${d.toFixed(2)}`)); })));
    const sh = Math.floor(me.mine.shards || 0), rate = F.tradeRate(me.mine.rank), opts = [100, 1000, 10000, sh].filter((n, i, a) => n >= 1 && n <= sh && a.indexOf(n) === i);
    body.append(el('h3', {}, '💠 Mine exchange'), el('div', { class: 'small muted' }, `Out of seed money? The mine needs none. Trade 💠 Shards for Farm Coins at ${rate.toFixed(2)} each (better at higher mine ranks). You have 💠 ${fmt(sh)}.`),
      el('div', { class: 'btnrow', style: 'flex-wrap:wrap' }, ...(opts.length ? opts.map((n) => el('button', { class: 'btn', onclick: () => send({ t: 'farmTrade', n }) }, `💠 ${fmt(n)} → ${coins(Math.floor(n * rate))}`)) : [el('span', { class: 'small muted' }, 'No Shards yet: mine some in your Prison Mine (key 2).')])));
  }

  // 👷 Workers: hire, train, give jobs, let go
  function renderWorkers(body, me, r) {
    const fm = r.farm, hands = fm.hands || [], cap = F.handCap(r), V = F.vehicleOf(fm), open = fm.lv >= F.HIRE_LV;
    body.append(el('div', { class: 'notice' }, `👷 Hired farmhands work while you mine, haul or sleep (up to 6 hours away). 🌾 Field hands plant, water and harvest · 🐔 coop hands collect · 🏪 stand hands sell eggs and cheap produce · 🚛 drivers truck town goods to the Capital (${Math.round(F.DRIVER_CUT * 100)}% wage, one trip every ${secs(F.tripSecs(fm))} with your ${V.icon} ${V.name}, ${V.cap} goods). Keep the barn flowing: hands fill it, drivers and you empty it.`));
    body.append(el('div', { class: 'btnrow', style: 'flex-wrap:wrap' }, el('span', { class: 'small muted' }, 'Field hands plant:'), ...F.CROPS.filter((C) => fm.lv >= C.lv).map((C) => el('button', { class: 'btn' + (fm.auto === C.id ? ' primary' : ''), style: 'padding:3px 8px', onclick: () => send({ t: 'farmAuto', crop: C.id }) }, `${C.icon} ${C.name}`))));
    const hc = F.hireCost(hands.length);
    body.append(el('div', { class: 'btnrow' }, !open ? el('span', { class: 'small muted' }, `🔒 Hiring opens at farm level ${F.HIRE_LV} (you: ${fm.lv})`)
      : hands.length >= cap ? el('span', { class: 'small muted' }, `🛏️ The Bunkhouse is full (${hands.length}/${cap}): build it bigger in 🏡 Upgrades`)
      : el('button', { class: 'btn primary', disabled: r.treats < hc, onclick: () => send({ t: 'farmHire' }) }, `👷 Hire a farmhand ${coins(hc)} (${hands.length}/${cap})`)));
    if (!hands.length) return;
    const tb = el('table', { class: 'lbtable' }); tb.append(el('tr', {}, el('th', {}, 'Farmhand'), el('th', {}, 'Skill'), el('th', {}, 'Job'), el('th', {}, '')));
    for (const h of hands) {
      const btn = (job, label) => el('button', { class: 'btn' + (h.job === job ? ' primary' : ''), style: 'padding:2px 8px;margin:1px', disabled: job === 'driver' && fm.veh < F.DRIVER_VEH, title: job === 'driver' && fm.veh < F.DRIVER_VEH ? `Needs a ${F.VEHICLES[F.DRIVER_VEH].name} or better` : '', onclick: () => send({ t: 'farmJob', u: h.u, job }) }, label);
      const isArmed = armed === h.u && performance.now() - armedAt < 3000, tc = h.lv < F.TRAIN_MAX ? F.trainCost(h.lv) : 0;
      tb.append(el('tr', {}, el('td', {}, `🧑‍🌾 ${h.n}`), el('td', { class: 'muted' }, h.job === 'driver' ? `Lv ${h.lv}` : `Lv ${h.lv} · ${F.handApm(h).toFixed(1)}/min`),
        el('td', {}, ...Object.entries(F.JOBS).map(([k, J]) => btn(k, `${J.icon} ${J.name.split(' ')[0]}`)), btn(null, '🛌')),
        el('td', {}, h.lv < F.TRAIN_MAX ? el('button', { class: 'btn', style: 'padding:2px 8px', disabled: r.treats < tc, title: `+35% speed (Lv ${h.lv + 1})`, onclick: () => send({ t: 'farmTrain', u: h.u }) }, `📚 ${coins(tc)}`) : el('span', { class: 'small muted' }, 'MAX'),
          el('button', { class: 'btn' + (isArmed ? ' danger' : ''), style: 'padding:2px 8px;margin-left:4px', title: 'Let go (no refund)', onclick: () => { if (isArmed) { armed = null; send({ t: 'farmFire', u: h.u }); } else { armed = h.u; armedAt = performance.now(); ctx.renderModal(); setTimeout(() => { if (armed === h.u) { armed = null; ctx.renderModal(); } }, 3000); } } }, isArmed ? 'Sure? 👋' : '👋'))));
    }
    body.append(el('div', { class: 'lbscroll' }, tb), el('div', { class: 'small muted' }, Object.values(F.JOBS).map((J) => `${J.icon} ${J.name}: ${J.desc}`).join(' · ')));
  }

  // 🏡 Upgrades (Bunkhouse, Fertiliser)
  function renderUps(body, me, r) {
    body.append(el('div', { class: 'grid' }, ...Object.entries(R.UPGRADES).map(([id, U]) => {
      const lv = R.upLv(r, id), maxed = lv >= U.max, cost = maxed ? 0 : R.upCost(id, lv);
      return el('div', { class: 'card' + (maxed ? ' done' : '') }, el('div', { class: 't' }, `${U.icon} ${U.name} ${lv}/${U.max}`),
        el('div', { class: 'bar' }, el('div', { style: `width:${(lv / U.max) * 100}%` })),
        el('div', { class: 'small' }, `Now: ${U.desc(lv)}`), maxed ? null : el('div', { class: 'small muted' }, `Next: ${U.desc(lv + 1)}`),
        el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: maxed || r.treats < cost, onclick: () => send({ t: 'ranchUp', id }) }, maxed ? 'MAX' : coins(cost))));
    })));
    const n = Object.keys(r.idx || {}).length;
    if (n) body.append(el('div', { class: 'small muted', style: 'margin-top:8px' }, `📖 Your old Critter Index still gives +${(n * R.MASTERY_PER_ENTRY * 100).toFixed(2)}% tower sales, forever.`));
  }

  function onMsg() {}
  /* open the Farm menu on one tab (the stations in the walk-in farm use this) */
  function openTab(k) { tab = TABS.some(([x]) => x === k) ? k : 'farm'; armed = null; ctx.openModal('ranch'); }

  return { renderModal, onMsg, openTab };
}
