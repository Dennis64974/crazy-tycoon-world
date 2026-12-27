// 🧭 FUN-A "Things to do" (rules: shared/discover.js, global DISC; server: server.js `Discovery (FUN-A)`).
// card(me): the Goals panel card (every side mode, why it matters, one Go button, a one-time reward for trying it).
// hud(me): on the pad tower the two HUD goal rows show the floor's progress and the current objective instead of the old line/floor prices.
export function createDiscover({ el, fmt, action, closeModal, openModal, padsMode, $, setText, G }) {
  const D = window.DISC;
  if (typeof document !== 'undefined' && !document.getElementById('discCss')) {
    const st = document.createElement('style'); st.id = 'discCss';
    st.textContent = `.disc-card{border:1px solid rgba(56,189,248,.42);border-radius:14px;padding:12px 14px;margin:10px 0;background:linear-gradient(180deg,rgba(14,30,52,.78),rgba(10,20,38,.72));box-shadow:0 8px 24px rgba(0,0,0,.22)}
.disc-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px}
.disc-head h3{margin:0;font-size:15.5px}
.disc-count-pill{font-size:11.5px;font-weight:800;padding:3px 9px;border-radius:999px;background:rgba(56,189,248,.16);border:1px solid rgba(56,189,248,.42);color:#bae6fd;letter-spacing:.2px}
.disc-count-pill.all{background:rgba(74,222,128,.18);border-color:rgba(74,222,128,.5);color:#bbf7d0}
.disc-prog{padding:9px 11px;border-radius:10px;background:rgba(15,23,42,.62);border:1px solid rgba(251,191,36,.28);margin:6px 0 8px}
.disc-prog-top{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:12px;font-weight:700;color:#fde68a}
.disc-prog-pct{font-size:11.5px;font-weight:800;color:#7dd3fc;font-variant-numeric:tabular-nums}
.disc-bar{height:9px;border-radius:999px;background:rgba(255,255,255,.1);margin:7px 0 4px;overflow:hidden;box-shadow:inset 0 1px 3px rgba(0,0,0,.4)}
.disc-bar i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#f59e0b,#38bdf8 55%,#4ade80);transition:width .45s cubic-bezier(.22,1,.36,1)}
.disc-row{display:flex;align-items:center;gap:10px;padding:9px 10px;margin-top:6px;border-radius:10px;background:rgba(15,23,42,.42);border:1px solid rgba(148,163,184,.14);transition:border-color .2s,background .2s}
.disc-row .di{font-size:22px;width:32px;text-align:center;flex-shrink:0}.disc-row .dt{flex:1;min-width:0}
.disc-row .dn{font-weight:800;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.disc-row.done{opacity:.58;background:rgba(15,23,42,.28)}
.disc-row.next{background:linear-gradient(135deg,rgba(251,191,36,.15),rgba(56,189,248,.08));border-color:rgba(251,191,36,.65);box-shadow:0 0 16px rgba(251,191,36,.18)}
.disc-next-tag{font-size:10px;font-weight:900;letter-spacing:.6px;padding:2px 7px;border-radius:999px;background:linear-gradient(90deg,#f59e0b,#fbbf24);color:#1e1b18;text-transform:uppercase;box-shadow:0 0 8px rgba(251,191,36,.4)}
.disc-badges{display:flex;flex-wrap:wrap;gap:5px;margin-top:4px}
.disc-badge{font-size:11px;font-weight:700;padding:2px 7px;border-radius:7px;background:rgba(30,41,59,.85);border:1px solid rgba(148,163,184,.22);color:#e2e8f0;white-space:nowrap}
.disc-badge.key{border-color:rgba(251,191,36,.4);color:#fde68a;background:rgba(120,53,15,.35)}
.disc-badge.cash{border-color:rgba(74,222,128,.38);color:#bbf7d0;background:rgba(6,78,59,.35)}
.disc-badge.xp{border-color:rgba(56,189,248,.38);color:#bae6fd;background:rgba(12,74,110,.35)}
.disc-badge.done{border-color:rgba(74,222,128,.4);color:#86efac;background:rgba(6,78,59,.3)}
.disc-go-next{background:linear-gradient(135deg,#f59e0b,#fbbf24)!important;color:#1c1917!important;border-color:#fde68a!important;font-weight:800;box-shadow:0 0 12px rgba(251,191,36,.35)}
@media (prefers-reduced-motion:reduce){.disc-bar i{transition:none}}`;
    document.head.append(st);
  }
  const keyName = (k) => (G.CRATES[k] ? G.CRATES[k].name : k);
  const keyIcon = (k) => (k === 'rare' ? '💎' : k === 'mine' ? '⛏️' : k === 'bsm' ? '🔫' : k === 'daily' ? '📅' : '🎁');
  function card(me) {
    if (!D) return el('div');
    const disc = me.disc || {}, n = D.count(disc), total = D.LIST.length, nx = D.next(disc);
    const pct = Math.round((n / Math.max(1, total)) * 100);
    const grandPrize = D.DONE_KEYS.map(([k, c]) => `${keyIcon(k)} ${c > 1 ? c + '× ' : ''}${keyName(k)}`).join(' + ') + ' Key + 600s Cash!';
    const box = el('div', { class: 'disc-card', id: 'discCard' },
      el('div', { class: 'disc-head' },
        el('h3', {}, '🧭 Things to Do'),
        el('span', { class: 'disc-count-pill' + (n >= total ? ' all' : '') }, n >= total ? `✅ ${n} / ${total} Complete` : `${n} / ${total} Stops`)),
      el('div', { class: 'disc-prog' },
        el('div', { class: 'disc-prog-top' },
          el('span', {}, n >= total
            ? `🎉 All ${total} / ${total} stops completed! Every mode keeps boosting your tower!`
            : `${n} / ${total} stops completed → ${grandPrize}`),
          el('span', { class: 'disc-prog-pct' }, `${pct}%`)),
        el('div', { class: 'disc-bar' }, el('i', { style: `width:${pct}%` })),
        el('div', { class: 'small muted' }, 'See every mode\'s live tower boost: ', el('a', { href: '#', onclick: (e) => { e.preventDefault(); openModal('links'); } }, '🔗 Everything Connects (Y)'))));
    for (const d of D.LIST) {
      const done = !!disc[d.id], isNext = !done && nx && nx.id === d.id;
      const badges = done
        ? el('div', { class: 'disc-badges' }, el('span', { class: 'disc-badge done' }, '✅ Reward Claimed'))
        : el('div', { class: 'disc-badges' },
            el('span', { class: 'disc-badge key' }, `🎁 ${keyName(d.key)} Key`),
            el('span', { class: 'disc-badge cash' }, '💵 +120s Cash'),
            el('span', { class: 'disc-badge xp' }, '🏆 XP'));
      box.append(el('div', { class: 'disc-row' + (done ? ' done' : '') + (isNext ? ' next' : '') },
        el('div', { class: 'di' }, d.icon),
        el('div', { class: 'dt' },
          el('div', { class: 'dn' },
            el('span', {}, d.name),
            isNext ? el('span', { class: 'disc-next-tag' }, 'NEXT REWARD') : '',
            el('span', { class: 'small muted', style: 'font-weight:500' }, done ? '· Done' : `· ${d.goal}`)),
          badges,
          el('div', { class: 'small muted', style: 'margin-top:3px' }, done ? d.why : `${d.why} ${d.how}${me.isGuest && d.guest ? ' ' + d.guest : ''}`)),
        done || d.act === 'goals' ? el('span') : el('button', { class: 'btn' + (isNext ? ' primary disc-go-next' : ''), onclick: () => { closeModal(); action(d.act); } }, isNext ? 'Go →' : 'Go')));
    }
    return box;
  }
  let padSeen = false, wired = false;
  function hud(me) {
    if (!me || !me.padsProto) return;
    const pm = padsMode(); if (!pm) return;
    if (pm.isOpen()) padSeen = true;
    if (!padSeen && !me.pad) return;
    const ps = pm.state(), fr = $('nextFloorRow'), gr = $('nextGoalRow'); if (!fr || !gr) return;
    if (!wired) { wired = true; fr.onclick = () => openModal('goals'); gr.onclick = () => openModal('goals'); fr.title = 'The floor you are building. Pads light up green when you can afford them.'; gr.title = 'Your current objective. Click: Goals (J)'; }
    setText('nextFloorLbl', `🏭 Floor ${(ps.floor || 0) + 1}`);
    setText('nextFloor', `${Math.round((ps.completion || 0) * 100)}% built`);
    fr.style.setProperty('--p', `${Math.round((ps.completion || 0) * 100)}%`); fr.classList.remove('ready');
    const q = G.QUESTS[me.quest], nx = D && D.next(me.disc || {});
    const txt = q ? q.text : nx ? `Try ${nx.name}: ${nx.goal}` : '';
    gr.classList.toggle('hidden', !txt); if (!txt) return;
    setText('nextGoalLbl', (q ? '📜 ' : '🧭 ') + (txt.length > 40 ? txt.slice(0, 38).replace(/[\s:,(]+\S*$/, '') + '…' : txt));
    setText('nextGoal', 'J'); gr.style.setProperty('--p', '0%'); gr.classList.remove('ready');
  }
  return { card, hud };
}
