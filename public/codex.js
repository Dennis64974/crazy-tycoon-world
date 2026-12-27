// 📖 ORE CODEX (F2): the client menu. Rules live in shared/game.js (G.CODEX, codexStars, codexPage…); the server
// (server.js "Ore Codex" section) sends { t:'codex' } when the menu asks (on open, then every ~15 s while open) and
// { t:'codexEv', ev: [[kind, idx, stars]] } at most once a second when something new happens
// (kind: 'd' first ore shipped, 'g' gilded seen, 's' new mastery star, 'c' page checkpoint paid: [ 'c', set, i ]).
// client.js creates this once: codexUI().renderModal(body, me, navTabs) for modal 'codex', codexUI().onMsg(m) for both messages.
// The menu is redrawn live (~1.5x a second), so "colour in" animations use a negative delay instead of restarting.
const G = window.G;
const FRESH_MS = 1600;

export function createCodexUI(ctx) {
  const { send, el, fmt, sfx, toast } = ctx;
  let data = null, got = 0, asked = -1e9, page = null, prevFound = -1, prevHave = -1, barFlash = 0, pageFlash = 0, howOpen = false;
  const fresh = new Map();   // 'o12' / 'g12' -> time it was found (colour-in animation)
  const starBump = {};       // idx -> stars from events newer than the last full codex
  injectStyle();

  function onMsg(m) {
    if (m.t === 'codex') {
      data = { n: new Map(), g: new Set(m.g || []), ck: m.ck || {}, top: m.top || 0 }; got = performance.now();
      for (let i = 0; i + 1 < (m.n || []).length; i += 2) data.n.set(m.n[i], m.n[i + 1]);
      for (const k in starBump) delete starBump[k];
      if (ctx.modalKind() === 'codex') ctx.renderModal();
      return;
    }
    if (m.t !== 'codexEv') return;
    const now = performance.now(), ev = m.ev || [], cnt = { d: [], g: [], s: [] };
    for (const [k, idx, v] of ev) {
      if (k === 'c') continue;   // page checkpoints: the server toasts the reward itself
      cnt[k] && cnt[k].push([idx, v]);
      if (k === 'd') { fresh.set('o' + idx, now); if (data && !data.n.has(idx)) data.n.set(idx, 1); barFlash = now; pageFlash = now; }
      if (k === 'g') { fresh.set('g' + idx, now); if (data) data.g.add(idx); barFlash = now; pageFlash = now; }
      if (k === 'd' || k === 's') starBump[idx] = Math.max(starBump[idx] || 0, v || 0);
    }
    const name = (idx) => G.ITEMS[G.ORE_LIST[idx]].name, total = cnt.d.length + cnt.g.length + cnt.s.length;
    if (total === 1) {   /* J11: one quiet toast + chime per second at most, bigger news is summed up */
      const [k] = ['d', 'g', 's'].filter((x) => cnt[x].length), [idx, v] = cnt[k][0];
      toast(k === 'd' ? `📖 New in the Codex: ${name(idx)}!` : k === 'g' ? `📖 New in the Codex: ✨ Gilded ${name(idx)}!` : `📖 ${name(idx)} mastery ${'★'.repeat(v)}`, 'info');
    } else if (total > 1) {
      const parts = [cnt.d.length && `${cnt.d.length} new ore${cnt.d.length > 1 ? 's' : ''}`, cnt.g.length && `${cnt.g.length} gilded`, cnt.s.length && `${cnt.s.length} mastery star${cnt.s.length > 1 ? 's' : ''}`].filter(Boolean);
      toast(`📖 Codex: ${parts.join(', ')}!`, 'info');
    }
    if (total) {
      const disc = cnt.d.length || cnt.g.length;
      sfx(disc ? 'gem' : 'medal');
      if (disc) setTimeout(() => sfx('coin'), 120);   /* B27: two-note rewarding discovery chime */
    }
    if (ctx.modalKind() === 'codex') { if (now - asked > 1500) { asked = now; send({ t: 'codex' }); } ctx.renderModal(); }
  }

  const starsOf = (idx) => Math.max(G.codexStars(data ? data.n.get(idx) || 0 : 0), starBump[idx] || 0);
  const starText = (k) => '★'.repeat(k) + '☆'.repeat(G.CODEX.STARS.length - k);
  const anim = (key) => { const t = fresh.get(key); if (t === undefined) return ''; const ago = performance.now() - t; if (ago > FRESH_MS) { fresh.delete(key); return ''; } return `animation-delay:-${Math.round(ago)}ms`; };

  function renderModal(body, me, navTabs) {
    const now = performance.now();
    if ((!data || now - got > 15000) && now - asked > 3000) { asked = now; send({ t: 'codex' }); }
    const howAt = { class: 'how-fold', ontoggle: (ev) => { howOpen = ev.target.open; } };
    if (howOpen) howAt.open = '';
    body.append(navTabs('codex', [['tower', '🏙️ Tower'], ['medals', '🏅 Medals'], ['codex', '📖 Codex']]), el('h2', {}, '📖 Ore Codex'),
      el('details', howAt, el('summary', {}, 'ℹ️ How this works'),
        el('ul', {},
          el('li', {}, 'Every ore your tower ships is recorded here permanently, along with its ✨ Gilded variant.'),
          el('li', {}, `Reach ★${G.CODEX.FAM_STAR} Mastery on all 5 grades of an ore family for a permanent +${Math.round(G.CODEX.FAM_BONUS * 100)}% ore value bonus.`),
          el('li', {}, 'Fill each era page to hit checkpoints for free Crate Keys & ⭐ Prestige Stars — progress stays forever through Ascensions.'))));
    if (!data) { body.append(el('div', { class: 'small muted' }, 'Opening the Codex…')); return; }
    const C = G.CODEX, top = Math.min(C.SETS - 1, Math.max(data.top, me.asc || 0)), all = C.SETS * C.PAGE;
    let found = 0; for (let e = 0; e <= top; e++) found += pageCount(e);
    if (prevFound >= 0 && found > prevFound) barFlash = now;
    prevFound = found;
    if (page === null || page > C.SETS - 1) page = Math.min(top, me.asc || 0);
    const famBonus = []; for (let e = 0; e <= top; e++) for (let t = 0; t < G.ORE_BASE.length; t++) if (famDone(e, t)) famBonus.push([e, t]);
    let totStars = 0; for (let e = 0; e <= top; e++) for (let i = e * C.PER; i < (e + 1) * C.PER; i++) totStars += starsOf(i);
    const totFlash = now - barFlash < 900 ? ' cx-flash' : '', famPct = Math.round(C.FAM_BONUS * 100);
    const compPct = (found / Math.max(1, all) * 100).toFixed(1);
    body.append(
      el('div', { class: 'cx-hdr-pill' },
        el('span', { class: 'cx-hdr-main' }, `📖 ${fmt(found)} / ${fmt(all)} Ores Discovered (${compPct}%)`),
        el('span', { class: 'cx-hdr-sep' }, '·'),
        el('span', { class: 'cx-hdr-fam' + (famBonus.length ? ' on' : '') },
          famBonus.length
            ? `★${C.FAM_STAR} ${famBonus.length} Family Bonus${famBonus.length === 1 ? '' : 'es'} Active (+${famBonus.length * famPct}%)`
            : `★${C.FAM_STAR} Family Bonus: 0 Active`)),
      el('div', { class: 'cx-empire' },
        el('div', {}, el('b', {}, `✨ Permanent Empire Value: `), el('span', {}, famBonus.length ? `+${famBonus.length * famPct}% across ${famBonus.length} mastered ore famil${famBonus.length === 1 ? 'y' : 'ies'}` : `Reach ★${C.FAM_STAR} on all 5 grades of any family for +${famPct}% permanent ore value`)),
        el('div', { class: 'small muted' }, `★ ${fmt(totStars)} Mastery Stars earned · Page checkpoints grant Crate Keys & ⭐ Prestige Stars · Kept forever through Ascensions.`)),
      el('div', { class: 'small muted' }, `Ship an ore to discover it; its ✨ gilded variant counts too. Mastery ★ at ${C.STARS.map((x) => fmt(x)).join(' / ')} shipped.`),
      el('div', { class: 'bar cx-bar' + totFlash }, el('div', { style: `width:${Math.min(100, found / all * 100)}%;background:linear-gradient(90deg,#fbbf24,#f472b6)` })));

    // B19 & B21: Tower Ore Mutation Badges & Personal-Best Lobby Trophy
    const PADS = window.PADS;
    if (PADS && Array.isArray(PADS.MUTATIONS)) {
      const ms = (ctx.S && ctx.S.padMutStats) || { frozen: 0, molten: 0, prismatic: 0, combos: 0, bestMult: 1, totalMutated: 0 };
      const tr = ctx.S && ctx.S.padTrophy;
      const mutRow = el('div', { class: 'cx-mut-row' },
        ...PADS.MUTATIONS.map((m) => {
          const cnt = ms[m.id] || 0;
          return el('span', {
            class: 'cx-mut-badge' + (cnt > 0 ? ' on' : ''),
            style: cnt > 0 ? `border-color:${m.color};color:${m.color}` : '',
            title: `${m.name} Mutation (×${m.mult}, ${Math.round(m.chance * 100)}% base chance, stacks up to ×${PADS.MUTATION_CAP || 25})`,
          }, `${m.icon} ${m.name} ×${m.mult} · ${fmt(cnt)}`);
        }),
        el('span', { class: 'cx-mut-badge' + ((ms.combos || 0) > 0 ? ' on' : ''), style: (ms.combos || 0) > 0 ? 'border-color:#facc15;color:#fde047' : '' },
          `⚡ Combos: ${fmt(ms.combos || 0)} · Best ×${ms.bestMult || 1}`)
      );
      const trIcons = tr && Array.isArray(tr.mutations)
        ? tr.mutations.map((id) => (PADS.MUTATION_BY_ID && PADS.MUTATION_BY_ID[id] ? PADS.MUTATION_BY_ID[id].icon : '')).join('')
        : '';
      const trLine = tr
        ? `🏆 Lobby Trophy: ${trIcons} ×${tr.mult} ($${fmt(Math.round(tr.value))}) · Floor ${(tr.floor || 0) + 1}`
        : '🏆 Lobby Trophy: Ship a mutated ore on your tower belt to claim your Floor 1 display!';
      body.append(el('div', { class: 'cx-mut-box' },
        el('div', { class: 'small' }, el('b', {}, '🧪 Tower Ore Mutations'), el('span', { class: 'muted' }, ' (stack independently up to ×25)')),
        mutRow,
        el('div', { class: 'small muted', style: 'margin-top:4px' }, trLine)
      ));
    }
    // page picker: every set you can reach, the next one as a teaser, the rest hidden
    body.append(el('div', { class: 'lbtabs cx-pages' }, ...Array.from({ length: Math.min(C.SETS, top + 2) }, (_, e) => {
      const lock = e > top, n = lock ? 0 : pageCount(e), set = G.ERA_SETS[e];
      return el('button', { class: 'lbtab' + (page === e ? ' on' : ''), title: lock ? 'Ascend to open this page' : `${n} / ${C.PAGE}`, onclick: () => { if (page !== e) { page = e; prevHave = -1; sfx('click'); ctx.renderModal(); } } },
        lock ? `🔒 ${set.name}` : `${set.name} ${Math.round(n / C.PAGE * 100)}%`);
    })));
    const e = page, set = G.ERA_SETS[e], lock = e > top, have = lock ? 0 : pageCount(e), paid = data.ck[e] || 0;
    if (prevHave >= 0 && have > prevHave) pageFlash = now;
    prevHave = have;
    const pgFlash = now - pageFlash < 900 ? ' cx-flash' : '';
    body.append(el('h3', { style: `color:${set.trim || '#a5d8ff'}` }, `${set.name} page: ${have} / ${C.PAGE}`),
      el('div', { class: 'bar cx-bar cx-pbar' + pgFlash }, el('div', { style: `width:${have / C.PAGE * 100}%;background:${set.trim || '#38bdf8'}` }),
        ...C.CKS.map((c) => el('i', { class: 'cx-mark', style: `left:${c.at * 100}%` }))),
      el('div', { class: 'cx-cks' }, ...C.CKS.map((c, i) => el('span', { class: 'cx-ck' + (i < paid ? ' done' : have >= G.codexNeed(i) ? ' ready' : '') },
        `${i < paid ? '✅' : '🎁'} ${Math.round(c.at * 100)}% (${G.codexNeed(i)}): ${G.codexReward(c)}`))));
    if (lock) body.append(el('div', { class: 'notice' }, `🔒 Ascend to the ${set.name} floor set to start this page. Every ore here is still a mystery…`));
    const grid = el('div', { class: 'cx-grid' });
    const bonusPct = Math.round(C.FAM_BONUS * 100);
    for (let t = 0; t < G.ORE_BASE.length; t++) {
      const ids = G.codexFamIds(e, t), stars3 = ids.filter((_, g) => starsOf(idxOf(e, t, g)) >= C.FAM_STAR).length, done = stars3 === ids.length, known = ids.some((_, g) => data.n.has(idxOf(e, t, g)));
      grid.append(el('div', { class: 'cx-fam' + (done ? ' done' : ''), title: `All ${ids.length} grades at ★${C.FAM_STAR}: +${bonusPct}% value for this family` },
        known ? G.ORE_BASE[t].name : '???', el('span', { class: 'small' }, done ? ` 🏅 +${bonusPct}% active` : ` ★${C.FAM_STAR} ${stars3}/${ids.length}`)));
      ids.forEach((id, g) => {
        const idx = idxOf(e, t, g), it = G.ITEMS[id], n = data.n.get(idx) || 0, k = starsOf(idx), on = n > 0 || k > 0, gd = data.g.has(idx);
        const baseP = it.price || 0, effP = done ? baseP * (1 + C.FAM_BONUS) : baseP;
        const next = C.STARS[k], priceLine = done ? `Value: $${fmt(baseP)} → $${fmt(effP)} (+${bonusPct}% family bonus)` : `Base value: $${fmt(baseP)}`;
        const tip = on ? `${it.name}\n${priceLine}\nShipped: ${fmt(n)}${next ? `\nNext ★ at ${fmt(next)}` : '\nFully mastered!'}${gd ? '\n✨ Gilded variant found' : '\n✨ Gilded variant: not seen yet (higher Mk droppers make more)'}` : 'Not discovered yet: ship it to fill this slot';
        const sheen = on && (gd || g >= 3);
        const cellCls = 'cx-cell' + (on ? ' on' : '') + (done && on ? ' fam-on' : '') + (gd ? ' gilded' : '') + (sheen ? ' sheen' : '');
        grid.append(el('div', { class: cellCls, style: on ? `--rc:${it.color}` : '', title: tip },
          el('span', { class: 'cx-gem' + (on ? ' on' : ''), style: on ? `--c:${it.color};${anim('o' + idx)}` : '' }),
          el('span', { class: 'cx-gem gild' + (gd ? ' on' : ''), style: gd ? anim('g' + idx) : '' }),
          el('div', { class: 'cx-name' }, on ? it.name.replace(set.prefix, '') : '???'),
          on ? el('div', { class: 'cx-price' + (done ? ' bonus' : '') }, `$${fmt(effP)}${done ? ` (+${bonusPct}%)` : ''}`) : null,
          el('div', { class: 'cx-stars' + (k >= C.STARS.length ? ' max' : '') }, on ? starText(k) : '')));
      });
    }
    body.append(grid);
    if (fresh.size) setTimeout(() => { if (ctx.modalKind() === 'codex') ctx.renderModal(); }, 400);   // let the colour-in finish
  }
  const idxOf = (e, t, g) => (e * G.ORE_BASE.length + t) * (G.CODEX.PER / G.ORE_BASE.length) + g;
  function pageCount(e) { let n = 0; for (let i = e * G.CODEX.PER; i < (e + 1) * G.CODEX.PER; i++) n += (data.n.has(i) ? 1 : 0) + (data.g.has(i) ? 1 : 0); return n; }
  function famDone(e, t) { for (let g = 0; g < G.CODEX.PER / G.ORE_BASE.length; g++) if (starsOf(idxOf(e, t, g)) < G.CODEX.FAM_STAR) return false; return true; }

  return { renderModal, onMsg };
}

function injectStyle() {
  if (document.getElementById('codex-css')) return;
  const st = document.createElement('style'); st.id = 'codex-css';
  st.textContent = `
.cx-hdr-pill{display:inline-flex;align-items:center;gap:7px;flex-wrap:wrap;margin:4px 0 8px;padding:5px 12px;border-radius:999px;background:linear-gradient(135deg,rgba(15,23,42,.88),rgba(30,41,59,.78));border:1px solid rgba(251,191,36,.42);box-shadow:0 4px 14px rgba(0,0,0,.22);font-size:12px;font-weight:800}
.cx-hdr-main{color:#f8fafc;font-variant-numeric:tabular-nums}
.cx-hdr-sep{color:#64748b}
.cx-hdr-fam{color:#94a3b8}
.cx-hdr-fam.on{color:#fde047;text-shadow:0 0 8px rgba(250,204,21,.35)}
.cx-empire{margin:6px 0 8px;padding:8px 11px;border-radius:10px;background:linear-gradient(135deg,rgba(251,191,36,.12),rgba(244,114,182,.08));border:1px solid rgba(251,191,36,.32);font-size:12.5px;line-height:1.4}
.cx-mut-box{margin:6px 0 8px;padding:8px 11px;border-radius:10px;background:rgba(15,23,42,.55);border:1px solid rgba(56,189,248,.32);font-size:12px}
.cx-mut-row{display:flex;flex-wrap:wrap;gap:6px;margin-top:5px}
.cx-mut-badge{position:relative;overflow:hidden;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:700;background:rgba(30,41,59,.85);border:1px solid rgba(148,163,184,.28);color:#94a3b8;opacity:.7}
.cx-mut-badge.on{opacity:1;background:linear-gradient(135deg,rgba(30,41,59,.96),rgba(51,65,85,.82));box-shadow:0 0 10px rgba(56,189,248,.16)}
.cx-mut-badge.on::after{content:'';position:absolute;inset:0;background:linear-gradient(115deg,transparent 25%,rgba(255,255,255,.16) 50%,transparent 75%);pointer-events:none}
.cx-total{margin-top:8px}
.cx-pages{flex-wrap:wrap;max-height:84px;overflow:auto}
.cx-bar > div{transition:width .55s cubic-bezier(.22,1,.36,1)}
.cx-bar.cx-flash{box-shadow:0 0 12px rgba(251,191,36,.75);animation:cxBarFlash .85s ease-out}
.cx-pbar{position:relative}
.cx-mark{position:absolute;top:-2px;bottom:-2px;width:2px;background:rgba(255,255,255,.7)}
.cx-cks{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 8px}
.cx-ck{font-size:12px;padding:2px 8px;border-radius:10px;background:rgba(255,255,255,.06);opacity:.75}
.cx-ck.done{opacity:1;background:rgba(74,222,128,.18)}
.cx-ck.ready{opacity:1;background:rgba(251,191,36,.25)}
.cx-grid{display:grid;grid-template-columns:110px repeat(5,minmax(0,1fr));gap:4px;align-items:stretch}
.cx-fam{font-weight:700;font-size:12px;display:flex;flex-direction:column;justify-content:center;opacity:.85}
.cx-fam.done{color:#fbbf24;opacity:1}
.cx-cell{position:relative;overflow:hidden;background:rgba(0,0,0,.35);border-radius:8px;padding:6px 4px 4px;text-align:center;min-height:70px;border:1px solid transparent;transition:background .25s,border-color .25s}
.cx-cell.on{background:rgba(255,255,255,.07);border-color:color-mix(in srgb,var(--rc,#94a3b8) 26%,transparent)}
.cx-cell.gilded{border-color:rgba(251,191,36,.42);background:linear-gradient(160deg,rgba(251,191,36,.12),rgba(255,255,255,.06) 55%,rgba(244,114,182,.08))}
.cx-cell.fam-on{border-color:rgba(251,191,36,.5);background:linear-gradient(180deg,rgba(251,191,36,.14),rgba(255,255,255,.06))}
.cx-cell.sheen::after{content:'';position:absolute;inset:-40% -60%;background:linear-gradient(120deg,transparent 38%,rgba(255,255,255,.16) 50%,transparent 62%);transform:translateX(-100%);animation:cxSheen 4.8s ease-in-out infinite;pointer-events:none}
.cx-gem{display:inline-block;width:22px;height:22px;clip-path:polygon(50% 0,100% 38%,80% 100%,20% 100%,0 38%);background:#1b1f27;box-shadow:inset 0 0 0 2px #2a2f3a}
.cx-gem.on{background:var(--c);filter:drop-shadow(0 0 4px var(--c));animation:cxIn 1.6s cubic-bezier(.22,1,.36,1) both}
.cx-gem.gild{position:absolute;top:4px;right:4px;width:11px;height:11px}
.cx-gem.gild.on{background:linear-gradient(135deg,#fff7c2,#fbbf24 50%,#b45309);--c:#fbbf24;animation:cxIn 1.6s cubic-bezier(.22,1,.36,1) both}
.cx-name{font-size:11px;line-height:1.15;margin-top:2px;word-break:break-word}
.cx-cell:not(.on) .cx-name{color:#5b6372;letter-spacing:2px}
.cx-price{font-size:10px;line-height:1.2;color:#94a3b8;font-variant-numeric:tabular-nums;margin-top:1px}
.cx-price.bonus{color:#fde68a;font-weight:700}
.cx-stars{font-size:11px;color:#fbbf24;letter-spacing:1px}
.cx-stars.max{color:#f472b6;text-shadow:0 0 6px #f472b6}
@keyframes cxIn{0%{background:#1b1f27;transform:scale(.55);filter:grayscale(1) brightness(.5)}42%{transform:scale(1.48);filter:drop-shadow(0 0 14px #fff) saturate(1.8) brightness(1.75)}100%{transform:scale(1);filter:drop-shadow(0 0 4px var(--c))}}
@keyframes cxBarFlash{0%{filter:brightness(1.9)}100%{filter:brightness(1)}}
@keyframes cxSheen{0%,62%{transform:translateX(-110%)}100%{transform:translateX(110%)}}
@media (max-width:560px){.cx-grid{grid-template-columns:repeat(5,minmax(0,1fr))}.cx-fam{grid-column:1 / -1;flex-direction:row;justify-content:space-between;align-items:center;padding:4px 2px 0}}
@media (prefers-reduced-motion:reduce){.cx-gem.on,.cx-gem.gild.on,.cx-bar.cx-flash,.cx-cell.sheen::after{animation:none}.cx-bar > div{transition:none}}
`;
  document.head.append(st);
}
