// 🧭 EXPEDITIONS (FUN-I): the screen for shared/empire.js B32 (server: empire-server.js expStart / expClaim).
// Modal 'exped': send spare robots (not on your team) to a biome for 15 min / 1 h / 4 h, see what they bring back before
// sending, a countdown, a Claim button. Opened from the Robot kiosk, Travel, Fast Travel and Links.
// Data: S.empire ('empireState', asked on open), S.robo ('roboState': inv, equipped), me.exp { n, ready, next, rank } (badge).
export function createExpeditionsUI(ctx) {
  const { S, send, el, fmt } = ctx;
  let biome = null, dur = '15m', team = null, askedAt = -1e9, sentAt = -1e9;
  injectStyle();
  const EMP = () => window.EMPIRE, ROB = () => window.ROBOTS;
  const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m}:${String(s % 60).padStart(2, '0')}`; };
  const serverNow = () => (S.empire ? S.empire.tNow + (Date.now() - S.empire._at) : Date.now());
  const income = (s) => (s >= 5400 ? `${(s / 3600).toFixed(1)} h` : s >= 90 ? `${Math.round(s / 60)} min` : `${Math.round(s)} s`);
  /* same rule as the server's rewardCash for pad towers: the fixed amount (capped early) or seconds of income, whichever is more */
  const cashOf = (pv, me) => (me.pad ? Math.max(Math.min(pv.cash, 50 + (me.prod || 0) * 60), (me.prod || 0) * pv.cashSecs) : Math.max(pv.cash, (me.prod || 0) * pv.cashSecs));

  function ask(force) { const t = performance.now(); if (force || t - askedAt > 10000) { askedAt = t; send({ t: 'empireState' }); send({ t: 'roboState' }); } }
  function onMsg(m) {   /* called for 'empireState' and 'roboState' */
    if (m.t === 'empireState' && (m.startedExpId || m.claimedExpId)) { team = null; if (m.startedExpId) { sentAt = -1e9; biome = null; } send({ t: 'roboState' }); }
    if (ctx.modalKind() === 'exped') ctx.renderModal();
  }

  const BIOME_COLOR = {
    magma_caverns: '#f97316',
    aether_peaks: '#38bdf8',
    cryo_trench: '#818cf8',
    void_sector: '#c084fc',
  };
  const FOCUS_LABEL = { cash: '🔥 Best Cash', dust: '✨ Best Dust', shards: '💠 Best Shards', keys: '🎁 Best Keys' };

  function renderModal(body, me) {
    ask();
    const E = EMP(), R = ROB();
    body.append(el('h2', {}, '🗺️ Robot Expeditions'),
      el('div', { class: 'small muted' }, 'Robots that are not on your team can go exploring. They come back with cash that grows with your tower, Shards for the Mine, Dust and crate keys, and gain XP. They keep going while you are offline.'));
    if (!S.empire || !S.robo || !E || !R) { body.append(el('div', { class: 'small muted', style: 'margin-top:10px' }, 'Loading…')); return; }
    const now = serverNow(), out = (S.empire.expeditions || []).filter((x) => !x.claimed), inv = S.robo.inv || [], byUid = new Map(inv.map((r) => [r.uid, r]));
    const readyTrips = out.filter((x) => x.endsAt - now <= 0);
    const activeTrips = out.filter((x) => x.endsAt - now > 0);
    /* ---- ready to claim (prominently at the very top!) ---- */
    if (readyTrips.length) {
      const readyList = el('div', { class: 'xp-out xp-ready-wrap' });
      for (const x of readyTrips) {
        const b = E.biomeById(x.biomeId), pv = E.expeditionPreview(x.biomeId, x.durationKey, x.teamPower, (me.exp && me.exp.rank) || 0);
        const bc = BIOME_COLOR[b.id] || '#fbbf24';
        readyList.append(el('div', { class: 'xp-trip ready', style: `--bc:${bc}` },
          el('div', { class: 'xp-ic' }, b.icon),
          el('div', { class: 'xp-mid' },
            el('div', { class: 'xp-trip-head' }, el('b', {}, b.name), el('span', { class: 'xp-done-pill' }, '✨ RETURNED')),
            el('div', { class: 'small muted' }, x.robotUids.map((u) => { const r = byUid.get(u), d = r && R.BY_ID[r.id]; return d ? `${d.icon || '🤖'} ${d.name}` : '🤖'; }).join(', ')),
            el('div', { class: 'xp-pills' },
              el('span', { class: 'xp-pill cash' }, `💵 $${fmt(cashOf(pv, me))}`),
              el('span', { class: 'xp-pill shards' }, `💠 ${fmt(pv.shards)}`),
              el('span', { class: 'xp-pill dust' }, `✨ ${fmt(pv.dust)}`),
              el('span', { class: 'xp-pill keys' }, `🎁 ${Math.round(pv.keyChance * 100)}% ${pv.keyKind}`))),
          el('button', { class: 'btn xp-claim-btn', onclick: () => send({ t: 'expClaim', expId: x.expId }) }, '🎁 CLAIM REWARDS')));
      }
      body.append(el('h3', { class: 'xp-h xp-h-ready' }, `🎁 Ready to Claim (${readyTrips.length})`), readyList);
    }
    /* ---- currently on the road ---- */
    if (activeTrips.length) {
      const list = el('div', { class: 'xp-out' });
      for (const x of activeTrips) {
        const b = E.biomeById(x.biomeId), left = x.endsAt - now, total = Math.max(1, x.endsAt - x.startedAt), pv = E.expeditionPreview(x.biomeId, x.durationKey, x.teamPower, (me.exp && me.exp.rank) || 0);
        const bc = BIOME_COLOR[b.id] || '#38bdf8';
        list.append(el('div', { class: 'xp-trip', style: `--bc:${bc}` }, el('div', { class: 'xp-ic' }, b.icon),
          el('div', { class: 'xp-mid' }, el('b', {}, b.name), el('div', { class: 'small muted' }, x.robotUids.map((u) => { const r = byUid.get(u), d = r && R.BY_ID[r.id]; return d ? `${d.icon || '🤖'} ${d.name}` : '🤖'; }).join(', ')),
            el('div', { class: 'xp-pills' },
              el('span', { class: 'xp-pill cash' }, `💵 $${fmt(cashOf(pv, me))}`),
              el('span', { class: 'xp-pill shards' }, `💠 ${fmt(pv.shards)}`),
              el('span', { class: 'xp-pill dust' }, `✨ ${fmt(pv.dust)}`),
              el('span', { class: 'xp-pill keys' }, `🎁 ${Math.round(pv.keyChance * 100)}% ${pv.keyKind}`)),
            el('div', { class: 'xp-bar' }, el('i', { style: `width:${Math.max(2, Math.round((1 - left / total) * 100))}%;background:${bc}` }))),
          el('div', { class: 'xp-clock' }, clock(left))));
      }
      body.append(el('h3', { class: 'xp-h' }, `On the road (${out.length} / ${E.MAX_ACTIVE_EXPEDITIONS})`), list);
    }
    if (out.length >= E.MAX_ACTIVE_EXPEDITIONS) { body.append(el('div', { class: 'small muted', style: 'margin-top:10px' }, 'All expedition slots are in use. Claim one to send the next team.')); return; }
    /* ---- send a team ---- */
    const busy = new Set(S.robo.away || S.empire.busyRobotUids || []), eq = new Set(S.robo.equipped || []);
    const spare = inv.filter((r) => R.BY_ID[r.id] && !eq.has(r.uid) && !busy.has(r.uid)).sort((a, b) => R.powerOf(b) - R.powerOf(a));
    body.append(el('h3', { class: 'xp-h' }, 'Send a team'));
    if (!spare.length) {
      body.append(el('div', { class: 'card' }, el('div', { class: 't' }, inv.length ? '🤖 No spare robots right now' : '🤖 You have no robots yet'),
        el('div', { class: 'small muted' }, inv.length ? `Your ${eq.size} team robot${eq.size === 1 ? '' : 's'} stay home to boost the tower${busy.size ? `, ${busy.size} ${busy.size === 1 ? 'is' : 'are'} already out` : ''}. Hire one more: even a Common robot can explore the Magma Caverns.` : 'Hire one from the robot conveyor first. Robots you do not put on your team can explore.'),
        el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: () => { ctx.closeModal(); ctx.openRobots(); } }, '🤖 Hire a robot'))));
      return;
    }
    const ids = new Set(spare.map((r) => r.uid)), best = spare.slice(0, E.MAX_ROBOTS_PER_EXP).map((r) => r.uid);
    if (team) team = team.filter((u) => ids.has(u));
    const chosen = team || best, bots = chosen.map((u) => byUid.get(u)), power = E.expeditionTeamPower(bots, R), bestPower = E.expeditionTeamPower(best.map((u) => byUid.get(u)), R);
    if (!biome) biome = [...E.BIOMES].filter((b) => bestPower >= b.minPower).pop()?.id || E.BIOMES[0].id;
    const redo = (fn) => () => { fn(); ctx.renderModal(); };
    const rank = (me.exp && me.exp.rank) || 0;
    const bio = el('div', { class: 'xp-grid xp-biomes' });
    for (const b of E.BIOMES) {
      const canGo = bestPower >= b.minPower, bc = BIOME_COLOR[b.id] || '#38bdf8';
      const bpv = E.expeditionPreview(b.id, dur, Math.max(power || bestPower, b.minPower), rank);
      const bCash = cashOf(bpv, me);
      bio.append(el('button', {
        class: 'xp-pick xp-biome' + (biome === b.id ? ' on' : '') + (canGo ? '' : ' weak'),
        style: `--bc:${bc}`,
        onclick: redo(() => { biome = b.id; })
      },
        el('div', { class: 'xp-bio-top' },
          el('b', {}, `${b.icon} ${b.name}`),
          el('span', { class: 'xp-focus-pill', style: `border-color:${bc}66;color:${bc}` }, FOCUS_LABEL[b.rewardFocus] || '')),
        el('span', { class: 'small muted' }, `${canGo ? '✓ ' : '🔒 '}needs ${Math.round(b.minPower * 100)}% power`),
        el('div', { class: 'xp-pills' },
          el('span', { class: 'xp-pill cash' }, `💵 $${fmt(bCash)}`),
          el('span', { class: 'xp-pill shards' }, `💠 ${fmt(bpv.shards)}`),
          el('span', { class: 'xp-pill dust' }, `✨ ${fmt(bpv.dust)}`),
          el('span', { class: 'xp-pill keys' }, `🎁 ${Math.round(bpv.keyChance * 100)}% ${bpv.keyKind}`))));
    }
    const durs = el('div', { class: 'xp-grid three' });
    for (const k of E.EXPEDITION_DURATION_KEYS) { const d = E.durationByKey(k), ms = E.expeditionDurationMs(k, S.empire.rd);
      durs.append(el('button', { class: 'xp-pick' + (dur === k ? ' on' : ''), onclick: redo(() => { dur = k; }) }, el('b', {}, d.label), el('span', { class: 'small muted' }, ms < d.ms ? `${clock(ms)} with R&D` : `rewards ×${d.rewardMult}`))); }
    const crew = el('div', { class: 'xp-crew' });
    for (const r of spare.slice(0, 24)) { const d = R.BY_ID[r.id], on = chosen.includes(r.uid), rar = R.RARITIES[d.rarity] || R.RARITIES.common;
      crew.append(el('button', { class: 'xp-bot' + (on ? ' on' : ''), style: `border-color:${on ? '#4ade80' : rar.color}`, onclick: redo(() => { team = on ? chosen.filter((u) => u !== r.uid) : chosen.length < E.MAX_ROBOTS_PER_EXP ? [...chosen, r.uid] : [...chosen.slice(0, -1), r.uid]; }) }, `${on ? '✓ ' : ''}${d.icon || '🤖'} ${d.name} ${'★'.repeat(r.tier || 1)} ${Math.round(R.powerOf(r) * 100)}%`)); }
    const B = E.biomeById(biome), pv = E.expeditionPreview(biome, dur, power, rank), cash = cashOf(pv, me);
    const why = !chosen.length ? 'Pick at least one robot' : power < B.minPower ? `Team too weak: ${Math.round(power * 100)}% of ${Math.round(B.minPower * 100)}% power` : '';
    const sending = performance.now() - sentAt < 1500;
    body.append(el('div', { class: 'xp-step' }, '1. Where to?'), bio, el('div', { class: 'xp-step' }, '2. How long?'), durs,
      el('div', { class: 'xp-step' }, `3. Who goes? ${chosen.length} / ${E.MAX_ROBOTS_PER_EXP} · team power ${Math.round(power * 100)}%`), crew,
      el('div', { class: 'xp-sum' }, el('div', { class: 'small muted' }, `They bring back about (±8%, counted with your income when you claim):`),
        el('div', { class: 'xp-gets' }, el('span', { title: `${income(cash / Math.max(1e-9, me.prod || 0))} of your tower income` }, `💵 $${fmt(cash)}${me.prod > 0 ? ` (${income(cash / me.prod)} of income)` : ''}`), el('span', {}, `💠 ${fmt(pv.shards)} Shards`), el('span', {}, `✨ ${fmt(pv.dust)} Dust`), el('span', {}, `🎁 ${Math.round(pv.keyChance * 100)}% ${pv.keyKind} key`), el('span', {}, `⭐ ${pv.robotXp} robot XP`)),
        el('button', { class: 'btn primary xp-send', disabled: !!why || sending, onclick: () => { sentAt = performance.now(); send({ t: 'expStart', biomeId: biome, durationKey: dur, robotUids: chosen.slice() }); setTimeout(() => { if (ctx.modalKind() === 'exped') ctx.renderModal(); }, 1600); } }, why || `${B.icon} Send ${chosen.length} robot${chosen.length > 1 ? 's' : ''} for ${clock(E.expeditionDurationMs(dur, S.empire.rd))}`)),
      el('div', { class: 'small muted', style: 'margin-top:6px' }, 'Robots that are away cannot be merged or put on your team until you claim the trip.'));
  }

  /* badge + "they are back" toast, called for every `me` */
  let lastReady = null;
  function badge(me) {
    const x = me.exp || { ready: 0 }, dot = document.getElementById('expDot'); if (dot) dot.classList.toggle('hidden', !x.ready);
    if (lastReady !== null && x.ready > lastReady) { ctx.toast('🧭 Your robots are back from their Expedition! Travel → Expeditions to claim.', 'good'); ctx.sfx('achievement'); if (ctx.modalKind() === 'exped') ask(true); }
    lastReady = x.ready || 0;
  }
  const label = (me) => { const x = (me && me.exp) || { n: 0, ready: 0, next: 0 }; return x.ready ? `🎁 ${x.ready} ready to claim` : x.n ? `${x.n} out, next back in ${clock(x.next)}` : 'Send spare robots for cash, Shards, Dust and keys'; };
  return { onMsg, renderModal, badge, label };
}

function injectStyle() {
  if (document.getElementById('exped-css')) return;
  const st = document.createElement('style'); st.id = 'exped-css';
  st.textContent = `
.xp-h{margin:12px 0 6px}
.xp-h-ready{color:#fde047}
.xp-out{display:flex;flex-direction:column;gap:7px}
.xp-trip{display:grid;grid-template-columns:36px 1fr auto;align-items:center;gap:10px;padding:9px 11px;border-radius:11px;background:rgba(15,23,42,.56);border:1px solid rgba(148,163,184,.25);border-left:3.5px solid var(--bc,#38bdf8)}
.xp-trip.ready{border:1.5px solid #fbbf24;border-left:4px solid #fbbf24;background:linear-gradient(135deg,rgba(251,191,36,.18),rgba(120,53,15,.26) 55%,rgba(15,23,42,.75));animation:xpGoldPulse 2.1s ease-in-out infinite}
.xp-trip-head{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.xp-done-pill{font-size:10px;font-weight:900;letter-spacing:.5px;padding:2px 7px;border-radius:999px;background:rgba(251,191,36,.22);border:1px solid rgba(251,191,36,.6);color:#fde68a}
.xp-claim-btn{background:linear-gradient(135deg,#f59e0b,#fbbf24)!important;color:#1c1917!important;border:1px solid #fef08a!important;font-weight:900;padding:8px 14px;min-height:40px;box-shadow:0 0 16px rgba(251,191,36,.45);white-space:nowrap}
.xp-ic{font-size:25px;text-align:center}
.xp-mid{min-width:0}
.xp-clock{font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap}
.xp-bar{height:6px;border-radius:999px;background:rgba(148,163,184,.22);margin-top:6px;overflow:hidden}
.xp-bar i{display:block;height:100%;border-radius:999px}
.xp-step{font-weight:700;margin:11px 0 6px}
.xp-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}
.xp-grid.three{grid-template-columns:repeat(3,1fr)}
.xp-pick{display:flex;flex-direction:column;gap:4px;align-items:flex-start;text-align:left;min-height:44px;padding:9px 11px;border-radius:11px;border:1.5px solid rgba(148,163,184,.28);background:rgba(15,23,42,.55);color:inherit;font:inherit;cursor:pointer;transition:border-color .18s,background .18s,box-shadow .18s}
.xp-biome{border-left:3.5px solid var(--bc,#38bdf8)}
.xp-biome.on{border-color:var(--bc,#38bdf8);background:linear-gradient(135deg,color-mix(in srgb,var(--bc,#38bdf8) 18%,rgba(15,23,42,.82)),rgba(15,23,42,.82));box-shadow:0 0 16px color-mix(in srgb,var(--bc,#38bdf8) 28%,transparent)}
.xp-pick:not(.xp-biome).on{border-color:#38bdf8;background:rgba(14,116,144,.35)}
.xp-pick.weak:not(.on){opacity:.58}
.xp-bio-top{width:100%;display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
.xp-focus-pill{font-size:10px;font-weight:800;padding:2px 7px;border-radius:999px;background:rgba(15,23,42,.85);border:1px solid;white-space:nowrap}
.xp-pills{display:flex;flex-wrap:wrap;gap:4px;margin-top:3px}
.xp-pill{font-size:10.5px;font-weight:700;padding:2px 6px;border-radius:7px;background:rgba(30,41,59,.88);border:1px solid rgba(148,163,184,.2);color:#e2e8f0;white-space:nowrap}
.xp-pill.cash{border-color:rgba(74,222,128,.35);color:#bbf7d0}
.xp-pill.shards{border-color:rgba(56,189,248,.35);color:#bae6fd}
.xp-pill.dust{border-color:rgba(192,132,252,.35);color:#e9d5ff}
.xp-pill.keys{border-color:rgba(251,191,36,.38);color:#fde68a}
.xp-crew{display:flex;flex-wrap:wrap;gap:6px}
.xp-bot{min-height:40px;padding:4px 10px;border-radius:10px;border:1.5px solid;background:rgba(15,23,42,.5);color:inherit;font:inherit;font-size:13px;cursor:pointer}
.xp-bot.on{background:rgba(20,83,45,.5)}
.xp-sum{margin-top:12px;padding:10px 12px;border-radius:12px;border:1px solid rgba(250,204,21,.42);background:rgba(66,32,6,.32)}
.xp-gets{display:flex;flex-wrap:wrap;gap:4px 14px;margin:5px 0 9px;font-weight:700}
.xp-send{width:100%;min-height:44px}
@keyframes xpGoldPulse{0%,100%{box-shadow:0 0 0 0 rgba(251,191,36,.42),0 0 14px rgba(251,191,36,.22)}50%{box-shadow:0 0 0 4px rgba(251,191,36,.18),0 0 22px rgba(251,191,36,.5)}}
@media (max-width:640px){.xp-grid{grid-template-columns:1fr}.xp-grid.three{grid-template-columns:repeat(3,1fr)}.xp-trip{grid-template-columns:30px 1fr}.xp-claim-btn,.xp-clock{grid-column:1 / -1;width:100%;text-align:center}}
@media (prefers-reduced-motion:reduce){.xp-trip.ready{animation:none}}
`;
  document.head.appendChild(st);
}
