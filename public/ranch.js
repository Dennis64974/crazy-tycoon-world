// 🐾 CRITTER RANCH: the client menu (design: RANCH-DESIGN.md, rules: shared/ranch.js as global RANCH, tasks: TASKS.md).
// client.js creates this once and calls:
//   ranchUI.renderModal(body, me)  when the Ranch menu (key 4) is drawn or refreshed (me = S.me, me.ranch = the ranch)
//   ranchUI.onMsg(m)               for server messages whose t starts with 'ranch'
// ctx gives you client.js helpers: { S, send, el, fmt, toast, sfx, openModal, renderModal, closeModal }
//   el('div', { class: 'card', onclick: () => … }, child, 'text', …) makes DOM elements (see function el in client.js)
//   send({ t: 'ranchHatch', egg: 'meadow' }) talks to the server (handlers in ranch-server.js)
// Reuse existing CSS classes (card, grid, btn, btn primary, btnrow, small, muted, notice, lbtabs, lbtab, bar) before adding new ones.
const R = window.RANCH;

export function createRanchUI(ctx) {
  const { send, el, fmt } = ctx;
  let tab = 'pen';
  const TABS = [['pen', '🐾 Pen'], ['eggs', '🥚 Eggs'], ['jobs', '🏭 Jobs'], ['ups', '🏡 Upgrades'], ['index', '📖 Index']];

  const name = (c) => { const sp = R.SPECIES[c.s]; return (c.sh ? '✨ ' : '') + (sp ? sp.name : '???'); };
  const stars = (c) => '★'.repeat(c.star || 1);

  function renderModal(body, me) {
    const r = me.ranch;
    if (!me.ranchOpen || !r) { body.append(el('h2', {}, '🐾 Critter Ranch'), el('div', { class: 'notice' }, '🚧 The Critter Ranch is still being built.')); return; }
    const workers = r.crits.filter((c) => c.job).length;
    body.append(
      el('h2', {}, '🐾 Critter Ranch'),
      el('div', { class: 'small muted' }, `🍖 ${fmt(Math.floor(r.treats))} Treats · +${fmt(R.totalTreatRate(r) * 60)}/min · ${r.crits.length}/${R.penCap(r)} critters · ${workers}/${R.workerCap(r)} working · Ranch Mastery +${((me.ranchMastery || 0) * 100).toFixed(2)}% tower sales`),
      el('div', { class: 'lbtabs' }, ...TABS.map(([k, label]) => el('button', { class: 'lbtab' + (tab === k ? ' on' : ''), onclick: () => { tab = k; ctx.renderModal(); } }, label))));
    if (tab === 'pen') renderPen(body, me, r);
    else if (tab === 'eggs') renderEggs(body, me, r);
    else if (tab === 'jobs') renderJobs(body, me, r);
    else if (tab === 'ups') renderUps(body, me, r);
    else renderIndex(body, me, r);
  }

  // 🐾 Pen: every critter. TASK RC2 (TASKS.md): Feed / Merge / Lock / Release buttons per card, rarity colour, trait icon.
  function renderPen(body, me, r) {
    if (!r.crits.length) { body.append(el('div', { class: 'notice' }, `🥚 No critters yet. Open the Eggs tab: your first ${r.free} Meadow Eggs are free!`)); return; }
    body.append(el('div', { class: 'grid' }, ...r.crits.map((c) => el('div', { class: 'card' },
      el('div', { class: 't' }, `${name(c)} ${stars(c)}`),
      el('div', { class: 'small muted' }, `${R.SPECIES[c.s] ? R.SPECIES[c.s].r : ''} · Lv ${c.lv} · 💪 +${R.power(c).toFixed(1)}%${c.job ? ` · 🏭 working on floor ${c.job.f + 1}, line ${c.job.slot + 1}` : ' · 🍖 resting'}`)))));
  }
  // 🥚 Eggs. TASK RC1: one card per R.EGGS entry: icon, name, cost (or "free" while r.free > 0 for Meadow), locked until
  // G.climbOf(me) >= egg.climb, a Hatch button -> send({ t: 'ranchHatch', egg: id }); show the odds (R.RAR weights).
  function renderEggs(body, me, r) { body.append(el('div', { class: 'notice' }, '🚧 Eggs tab: task RC1.')); }
  // 🏭 Jobs. TASK RC3: list your tower lines (floor + line number; S.me.floors floors, lines come from the server's
  // 'lineIncome' message, see the Lines menu) with the critter working there; buttons to assign / take off -> ranchAssign.
  function renderJobs(body, me, r) { body.append(el('div', { class: 'notice' }, '🚧 Jobs tab: task RC3.')); }
  // 🏡 Upgrades. TASK RC4: one card per R.UPGRADES entry: level/max, desc(level), cost, Buy -> send({ t: 'ranchUp', id }).
  function renderUps(body, me, r) { body.append(el('div', { class: 'notice' }, '🚧 Upgrades tab: task RC4.')); }
  // 📖 Index. TASK RC5: every species (R.SPECIES_LIST) x stars 1-5; found ones (r.idx['id:star']) shown, others as ???.
  function renderIndex(body, me, r) { body.append(el('div', { class: 'notice' }, `📖 ${Object.keys(r.idx).length}/${R.INDEX_MAX} found. 🚧 Full Index: task RC5.`)); }

  // server messages. TASK RC6: a hatch reveal (big card + sound) for 'ranchHatched' { c: the new critter }.
  function onMsg(m) {
    if (m.t === 'ranchHatched' && m.c) ctx.toast(`🥚 You hatched ${name(m.c)}!`, 'good');
  }

  return { renderModal, onMsg };
}
