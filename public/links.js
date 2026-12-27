// 🔗 EVERYTHING CONNECTS (FUN-B): the Links panel (modal 'links', key Y). One place that shows what every mode gives you:
// 🏆 Account Mastery XP (+3% tower income per level), 🧪 R&D Samples, and the side-mode bonuses that reach the pad tower
// (capped at G.LINK_SIDE_CAP together). Also the 🔬 R&D Lab (spend Samples). Server: server.js "Everything connects (FUN-B)":
// { t:'linkState' } on request (open + every 5 s while open), { t:'linkRdBuy', id } buys a node and answers with a new linkState.
// client.js: linksUI().renderModal(body, me) for modal 'links', linksUI().onMsg(m) for 'linkState'.
const GO = { tower: 'home', mine: 'mine', bsm: 'basement', pkr: 'pkr', purr: 'purr', raid: 'raid', exp: 'exped' };

export function createLinksUI(ctx) {
  const { send, el, fmt } = ctx;
  let data = null, asked = -1e9;
  injectStyle();

  function onMsg(m) {
    if (m.t !== 'linkState') return;
    data = m;
    if (ctx.modalKind() === 'links') ctx.renderModal();
  }

  function ask() { const t = performance.now(); if (t - asked > 5000) { asked = t; send({ t: 'linkState' }); } }
  const pct = (x) => `+${Math.round(x * 1000) / 10}%`;

  function renderModal(body) {
    ask();
    body.append(el('h2', {}, '🔗 Everything connects'),
      el('div', { class: 'small muted' }, 'Play what you like: every mode levels your 🏆 Account Mastery (+3% tower income per level, chests at milestones) and earns 🧪 R&D Samples for the Lab below. The Mine, Basement, Parkour and Purr Tycoon also boost your pad tower directly.'),
      el('div', { class: 'small muted', style: 'margin-top:4px' }, 'New here? Goals (J) → 🧭 Things to do pays a crate key the first time you try each mode.'));   /* FUN-A pointer */
    if (!data) { body.append(el('div', { class: 'small muted', style: 'margin-top:10px' }, 'Loading…')); return; }
    const d = data, cap = d.cap || 0.5;
    const SIDE_META = [
      { id: 'mine', icon: '⛏️', label: 'Mine', grad: 'linear-gradient(90deg,#f59e0b,#fbbf24)', color: '#fbbf24' },
      { id: 'bsm',  icon: '🔫', label: 'Basement', grad: 'linear-gradient(90deg,#ef4444,#fb7185)', color: '#fb7185' },
      { id: 'pkr',  icon: '🏃', label: 'Parkour', grad: 'linear-gradient(90deg,#0ea5e9,#38bdf8)', color: '#38bdf8' },
      { id: 'purr', icon: '🐱', label: 'Purr', grad: 'linear-gradient(90deg,#a855f7,#f472b6)', color: '#e879f9' },
    ];
    const rowById = new Map((d.rows || []).map((r) => [r.id, r]));
    const readyNodes = (d.nodes || []).filter((n) => !d.rd[n.id] && (n.prereqs || []).every((q) => d.rd[q]) && d.samples.available >= n.cost).length;
    body.append(el('div', { class: 'lk-sum' },
      el('div', { class: 'lk-tile' }, el('div', { class: 'lk-big' }, `🏆 Lv ${d.mLv}`), el('div', { class: 'small muted' }, `Account Mastery · tower ×${(d.mMult || 1).toFixed(2)}`)),
      el('div', { class: 'lk-tile lk-tile-tower' }, el('div', { class: 'lk-big' }, `🏭 ${pct(d.padSide)}`), el('div', { class: 'small muted' }, `Cross-Mode Bonus (${pct(cap)} cap)`)),
      el('div', { class: 'lk-tile' + (readyNodes > 0 ? ' lk-tile-ready' : '') },
        el('div', { class: 'lk-big' }, `🧪 ${fmt(d.samples.available)}`),
        el('div', { class: 'small muted' }, readyNodes > 0 ? `✨ ${readyNodes} R&D node${readyNodes > 1 ? 's' : ''} ready!` : 'R&D Samples to spend'))));

    // Segmented Cross-Mode Tower Bonus Meter
    let used = 0;
    const segBar = el('div', { class: 'lk-segbar' });
    const legend = el('div', { class: 'lk-legend' });
    for (const m of SIDE_META) {
      const r = rowById.get(m.id);
      const raw = Math.max(0, (r && r.side) || 0);
      const shown = Math.max(0, Math.min(raw, cap - used));
      used += shown;
      const w = cap > 0 ? (shown / cap) * 100 : 0;
      if (w > 0.15) {
        segBar.append(el('i', { class: 'lk-seg', style: `width:${w.toFixed(2)}%;background:${m.grad}`, title: `${m.icon} ${m.label}: ${pct(raw)}` }));
      }
      legend.append(el('span', { class: 'lk-leg' + (raw > 0 ? ' on' : ''), style: raw > 0 ? `border-color:${m.color}55;color:${m.color}` : '' },
        el('i', { class: 'lk-dot', style: `background:${m.color}` }),
        `${m.icon} ${m.label} ${pct(raw)}`));
    }
    body.append(el('div', { class: 'lk-meter' },
      el('div', { class: 'lk-meter-top' },
        el('span', { class: 'lk-meter-title' }, '⚡ Cross-Mode Tower Bonus Meter'),
        el('span', { class: 'lk-meter-val' + (d.padSide >= cap ? ' max' : '') }, `${pct(d.padSide)} / ${pct(cap)} cap`)),
      segBar,
      legend));

    const rows = el('div', { class: 'lk-rows' });
    for (const r of d.rows) {
      const go = GO[r.id];
      rows.append(el('div', { class: 'lk-row' },
        el('div', { class: 'lk-ic' }, r.icon),
        el('div', { class: 'lk-mid' }, el('b', {}, r.name), el('div', { class: 'small muted' }, `Earn by: ${r.earn}`)),
        el('div', { class: 'lk-gives' },
          r.side != null ? el('span', { class: 'lk-chip' + (r.side > 0 ? ' on' : '') }, `🏭 ${pct(r.side)}`) : '',
          el('span', { class: 'lk-chip' + (r.x > 0 ? ' on' : '') }, `🏆 ${fmt(r.x)} XP`),
          el('span', { class: 'lk-chip' + (r.s > 0 ? ' on' : '') }, `🧪 ${fmt(r.s)}`)),
        go ? el('button', { class: 'btn', onclick: () => { ctx.closeModal(); ctx.action(go); } }, 'Go') : el('span')));
    }
    body.append(el('h3', { style: 'margin:12px 0 4px' }, 'What each mode gives you'), rows,
      el('div', { class: 'small muted', style: 'margin-top:4px' }, `Counts start Dec 22, 2026. 🏭 = bonus to your pad tower income; the four add up to at most ${pct(cap)}. A mode you haven't tried is the fastest Mastery XP.`));
    const lab = el('div', { class: 'lk-lab' });
    for (const n of d.nodes) {
      const own = !!d.rd[n.id], pre = (n.prereqs || []).every((q) => d.rd[q]), can = !own && pre && d.samples.available >= n.cost;
      const cls = 'lk-node' + (own ? ' own' : can ? ' can' : pre ? '' : ' locked');
      lab.append(el('div', { class: cls },
        el('div', { class: 'lk-node-top' },
          el('div', { class: 't' }, `${n.icon} ${n.name}`),
          can ? el('span', { class: 'lk-now-pill' }, 'RESEARCH NOW') : own ? el('span', { class: 'lk-own-pill' }, 'OWNED') : ''),
        el('div', { class: 'small muted' }, n.desc),
        pre || own ? '' : el('div', { class: 'small muted' }, '🔒 Needs: ' + n.prereqs.map((q) => (d.nodes.find((x) => x.id === q) || {}).name || q).join(', ')),
        own ? el('div', { class: 'lk-own' }, '✅ Researched')
          : el('button', { class: 'btn' + (can ? ' primary lk-buy-can' : ''), disabled: !can, onclick: () => send({ t: 'linkRdBuy', id: n.id }) },
            can ? `🧪 Research · ${fmt(n.cost)}` : `🧪 ${fmt(n.cost)}`)));
    }
    body.append(el('div', { class: 'lk-lab-head' },
        el('h3', { style: 'margin:0' }, '🧪 R&D Lab'),
        readyNodes > 0 ? el('span', { class: 'lk-now-pill' }, `✨ ${readyNodes} Ready to Research`) : ''),
      el('div', { class: 'small muted' }, `Samples: ${fmt(d.samples.earned)} earned, ${fmt(d.samples.spent)} spent. Every mode above earns them; shipping tower ores and the Ore Codex do too.`), lab);
  }

  return { onMsg, renderModal };
}

function injectStyle() {
  if (document.getElementById('links-css')) return;
  const st = document.createElement('style'); st.id = 'links-css';
  st.textContent = `
.lk-sum{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:10px 0 6px}
.lk-tile{padding:9px 11px;border-radius:10px;background:rgba(15,23,42,.58);border:1px solid rgba(148,163,184,.25)}
.lk-tile-tower{border-color:rgba(251,191,36,.35);background:linear-gradient(135deg,rgba(251,191,36,.09),rgba(15,23,42,.62))}
.lk-tile-ready{border-color:rgba(52,211,153,.55);background:linear-gradient(135deg,rgba(16,185,129,.16),rgba(15,23,42,.62));box-shadow:0 0 14px rgba(52,211,153,.16)}
.lk-big{font-size:18px;font-weight:800}
.lk-meter{padding:10px 12px;border-radius:12px;margin:6px 0 8px;background:linear-gradient(180deg,rgba(15,23,42,.78),rgba(15,23,42,.56));border:1px solid rgba(56,189,248,.34);box-shadow:0 6px 18px rgba(0,0,0,.2)}
.lk-meter-top{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.lk-meter-title{font-weight:800;font-size:13px;color:#e2e8f0}
.lk-meter-val{font-size:12.5px;font-weight:800;color:#fde68a;font-variant-numeric:tabular-nums}
.lk-meter-val.max{color:#6ee7b7}
.lk-segbar{display:flex;gap:2px;height:12px;border-radius:999px;background:rgba(148,163,184,.18);padding:2px;margin:7px 0;overflow:hidden;box-shadow:inset 0 1px 3px rgba(0,0,0,.45)}
.lk-seg{display:block;height:100%;border-radius:999px;transition:width .45s cubic-bezier(.22,1,.36,1)}
.lk-legend{display:flex;flex-wrap:wrap;gap:6px}
.lk-leg{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:999px;background:rgba(30,41,59,.75);border:1px solid rgba(148,163,184,.2);color:#94a3b8;opacity:.75}
.lk-leg.on{opacity:1;background:rgba(15,23,42,.92)}
.lk-dot{width:7px;height:7px;border-radius:50%;display:inline-block}
.lk-rows{display:flex;flex-direction:column;gap:5px}
.lk-row{display:grid;grid-template-columns:30px 1fr auto 52px;align-items:center;gap:8px;padding:6px 9px;border-radius:9px;background:rgba(15,23,42,.45);border:1px solid rgba(148,163,184,.18)}
.lk-ic{font-size:20px;text-align:center}
.lk-gives{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end}
.lk-chip{font-size:11.5px;padding:2px 7px;border-radius:8px;background:rgba(148,163,184,.14);color:#94a3b8;white-space:nowrap}
.lk-chip.on{background:rgba(52,211,153,.16);color:#a7f3d0}
.lk-lab-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:14px 0 4px}
.lk-lab{display:grid;grid-template-columns:repeat(auto-fill,minmax(205px,1fr));gap:8px;margin-top:7px}
.lk-node{padding:10px 11px;border-radius:11px;background:rgba(15,23,42,.52);border:1px solid rgba(148,163,184,.24);display:flex;flex-direction:column;gap:5px;transition:border-color .2s,box-shadow .2s}
.lk-node-top{display:flex;align-items:flex-start;justify-content:space-between;gap:6px}
.lk-node .t{font-weight:700;font-size:13px}
.lk-node.can{border-color:#34d399;background:linear-gradient(135deg,rgba(6,78,59,.45),rgba(15,23,42,.78));box-shadow:0 0 18px rgba(52,211,153,.26)}
.lk-node.own{border-color:rgba(52,211,153,.32);background:rgba(6,78,59,.18);opacity:.78}
.lk-node.locked{opacity:.48;filter:saturate(.6)}
.lk-now-pill{font-size:9.5px;font-weight:900;letter-spacing:.55px;padding:2px 7px;border-radius:999px;background:linear-gradient(90deg,#10b981,#34d399);color:#052e16;white-space:nowrap;box-shadow:0 0 10px rgba(52,211,153,.45)}
.lk-own-pill{font-size:9.5px;font-weight:800;letter-spacing:.4px;padding:2px 6px;border-radius:999px;background:rgba(52,211,153,.16);color:#6ee7b7;white-space:nowrap}
.lk-node .btn{align-self:flex-start;margin-top:auto}
.lk-buy-can{background:linear-gradient(135deg,#10b981,#34d399)!important;color:#052e16!important;border-color:#a7f3d0!important;font-weight:800;box-shadow:0 0 12px rgba(52,211,153,.35)}
.lk-own{font-size:12px;color:#6ee7b7;font-weight:700;margin-top:auto}
@media (max-width:640px){.lk-sum{grid-template-columns:1fr}.lk-row{grid-template-columns:26px 1fr 46px}.lk-gives{grid-column:2/4;justify-content:flex-start}}
@media (prefers-reduced-motion:reduce){.lk-seg{transition:none}}
`;
  document.head.appendChild(st);
}
