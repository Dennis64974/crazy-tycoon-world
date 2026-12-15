// 🐱 PURR TYCOON client: a full-screen HTML panel over the game (rules + engine: shared/purr.js -> global PURR; server: purr-server.js).
// client.js: createPurrMode(...) once; open() / close() / toggle() / isOpen() / onMsg(m) for every 'purr*' message.
// The 3D frame loop skips drawing while the panel is open (client.js frame()). The server owns the numbers; we interpolate with
// the same engine (P.settle each frame) and add our own pets right away (optimistic), corrected by every 'purrSync'.
const CSS = `
#purr { position: fixed; inset: 0; z-index: 7; display: flex; flex-direction: column; color: #fdf2f8; font: 14px/1.35 system-ui, sans-serif;
  background: radial-gradient(900px 600px at 30% 45%, #4a2547 0%, #24132b 55%, #120a18 100%); user-select: none; -webkit-user-select: none; touch-action: manipulation; }
#purr.hidden, #purr .hidden { display: none !important; }
body.purr-on #toasts { z-index: 9; }
body.purr-on #touchUI, body.purr-on #prompt, body.purr-on #haulChip, body.purr-on #raidHud, body.purr-on #chat { display: none !important; }
#purr .pu-top { display: flex; align-items: center; gap: 12px; padding: 8px 14px; background: rgba(0,0,0,.25); border-bottom: 1px solid rgba(249,168,212,.18); }
#purr .pu-title { font-weight: 800; font-size: 18px; white-space: nowrap; }
#purr .pu-bank { flex: 1; text-align: center; display: flex; flex-direction: column; align-items: center; }
#purr .pu-bank b { font-size: 26px; color: #fde68a; text-shadow: 0 2px 10px rgba(251,191,36,.35); }
#purr .pu-bank span { font-size: 12px; opacity: .7; margin-top: -3px; }
#purr .pu-bank small { font-size: 13px; color: #f9a8d4; }
#purr .pu-x { width: 44px; height: 44px; border-radius: 50%; border: 1px solid rgba(255,255,255,.2); background: rgba(255,255,255,.07); color: #fff; font-size: 18px; cursor: pointer; }
#purr .pu-main { flex: 1; min-height: 0; display: grid; grid-template-columns: 1fr minmax(320px, 430px); }
#purr .pu-left { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 0; padding: 10px 10px 50px; }
#purr .pu-buffs { min-height: 30px; display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; }
#purr .pu-buff { padding: 4px 10px; border-radius: 999px; background: rgba(251,191,36,.18); border: 1px solid rgba(251,191,36,.5); color: #fde68a; font-weight: 700; font-size: 13px; }
#purr .pu-cat { width: min(46vh, 80%); max-width: 380px; aspect-ratio: 1; cursor: pointer; transition: transform .08s; filter: drop-shadow(0 10px 30px rgba(249,168,212,.28)); }
#purr .pu-cat svg { width: 100%; height: 100%; display: block; }
#purr .pu-cat.pet { transform: scale(.94); }
#purr .pu-cat .hap { display: none; } #purr .pu-cat.pet .hap, #purr .pu-cat.purring .hap { display: inline; } #purr .pu-cat.pet .opn, #purr .pu-cat.purring .opn { display: none; }
#purr .pu-cat .tail { transform-origin: 150px 165px; animation: puTail 2.4s ease-in-out infinite; }
@keyframes puTail { 0%,100% { transform: rotate(0deg); } 50% { transform: rotate(10deg); } }
#purr .pu-ppc { font-size: 13px; opacity: .8; margin-top: 4px; }
#purr .pu-aff { position: absolute; left: 10px; right: 10px; bottom: 8px; display: flex; align-items: center; gap: 10px; font-size: 12px; }
#purr .pu-bowl { width: 46px; height: 28px; border-radius: 0 0 23px 23px; border: 2px solid #f9a8d4; border-top: 0; overflow: hidden; display: flex; align-items: flex-end; background: rgba(0,0,0,.25); flex: none; }
#purr .pu-bowl i { display: block; width: 100%; background: linear-gradient(#fff7ed, #fbcfe8); transition: height .6s; }
#purr .pu-afft { flex: 1; }
#purr .pu-btn { min-height: 38px; padding: 0 12px; border-radius: 10px; border: 1px solid rgba(249,168,212,.45); background: rgba(249,168,212,.12); color: #fdf2f8; font-weight: 700; cursor: pointer; }
#purr .pu-btn.on { background: #f472b6; color: #1f0b1a; }
#purr .pu-right { display: flex; flex-direction: column; min-height: 0; background: rgba(0,0,0,.22); border-left: 1px solid rgba(249,168,212,.15); padding: 8px; gap: 6px; }
#purr .pu-h { display: flex; justify-content: space-between; align-items: center; font-weight: 800; }
#purr .pu-more { min-width: 38px; min-height: 30px; border-radius: 8px; border: 1px solid rgba(255,255,255,.2); background: rgba(255,255,255,.06); color: #fff; cursor: pointer; }
#purr .pu-crate { display: flex; flex-wrap: wrap; gap: 6px; max-height: 58px; overflow: hidden; transition: max-height .2s; flex: none; }
#purr .pu-crate:hover, #purr .pu-crate.open { max-height: 40vh; overflow-y: auto; }
#purr .pu-crate:empty::after { content: 'No upgrades yet: adopt a few units first.'; opacity: .6; font-size: 12px; padding: 6px 0; }
#purr .pu-up { position: relative; width: 52px; height: 52px; border-radius: 10px; border: 2px solid rgba(253,230,138,.7); background: rgba(255,255,255,.08); font-size: 24px; cursor: pointer; color: #fff; }
#purr .pu-up.no { border-color: rgba(255,255,255,.15); filter: saturate(.3) brightness(.7); }
#purr .pu-up em { position: absolute; right: 2px; bottom: 1px; font: 800 11px/1 system-ui; font-style: normal; color: #fde68a; text-shadow: 0 1px 3px #000; }
#purr .pu-bar { display: flex; gap: 4px; flex-wrap: wrap; flex: none; }
#purr .pu-bar .pu-btn { flex: 1; padding: 0 6px; min-width: 44px; }
#purr .pu-units { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 5px; }
#purr .pu-unit { position: relative; overflow: hidden; display: grid; grid-template-columns: 44px 1fr auto; grid-template-rows: auto auto; align-items: center; text-align: left;
  min-height: 56px; padding: 4px 10px; border-radius: 10px; border: 1px solid rgba(249,168,212,.3); background: rgba(255,255,255,.06); color: #fff; cursor: pointer; flex: none; }
#purr .pu-unit .ic { grid-row: 1 / 3; font-size: 28px; z-index: 1; }
#purr .pu-unit .nm { font-weight: 800; font-size: 15px; z-index: 1; }
#purr .pu-unit .pr { font-size: 12px; color: #86efac; z-index: 1; }
#purr .pu-unit.no .pr { color: #fca5a5; }
#purr .pu-unit .ow { grid-row: 1 / 3; grid-column: 3; font: 800 26px system-ui; opacity: .55; z-index: 1; }
#purr .pu-unit .bg { position: absolute; left: 0; top: 0; bottom: 0; white-space: nowrap; font-size: 22px; line-height: 56px; opacity: .13; animation: puScroll 14s linear infinite; }
@keyframes puScroll { from { transform: translateX(0); } to { transform: translateX(-50%); } }
#purr .pu-unit.no { opacity: .62; }
#purr .pu-unit.fog { filter: brightness(0) invert(.25); opacity: .8; cursor: default; }
#purr .pu-unit.fog .pr { filter: none; }
#purr .pu-tip { position: fixed; z-index: 8; width: 280px; max-width: calc(100vw - 16px); padding: 10px 12px; border-radius: 12px; background: #1b0f22; border: 1px solid #f9a8d4;
  box-shadow: 0 10px 30px rgba(0,0,0,.5); pointer-events: none; font-size: 13px; }
#purr .pu-tip.tap { pointer-events: auto; }
#purr .pu-tip .tt { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; } #purr .pu-tip .tt b { flex: 1; font-size: 15px; }
#purr .pu-tip .ok { color: #86efac; font-weight: 800; } #purr .pu-tip .bad { color: #fca5a5; font-weight: 800; }
#purr .pu-tip i { display: block; margin-top: 6px; opacity: .65; }
#purr .pu-tip .pu-btn { margin-top: 8px; width: 100%; }
#purr .pu-dot { position: absolute; z-index: 6; width: 56px; height: 56px; margin: -28px 0 0 -28px; border-radius: 50%; cursor: pointer;
  background: radial-gradient(circle, #fff 0%, #fde047 25%, #f59e0b 55%, rgba(245,158,11,0) 72%); animation: puDot .5s ease-in-out infinite alternate; }
@keyframes puDot { from { transform: scale(.85); } to { transform: scale(1.15); } }
#purr .pu-float { position: fixed; z-index: 7; pointer-events: none; font: 800 20px system-ui; color: #fde68a; text-shadow: 0 2px 6px #000; animation: puFloat 1s ease-out forwards; }
@keyframes puFloat { from { transform: translate(-50%, 0); opacity: 1; } to { transform: translate(-50%, -80px); opacity: 0; } }
#purr .pu-achs { position: absolute; inset: 60px 10% 20px; z-index: 7; background: #1b0f22; border: 1px solid #f9a8d4; border-radius: 14px; padding: 12px; overflow-y: auto; }
#purr .pu-achs .g { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 6px; margin-top: 8px; }
#purr .pu-ach { padding: 6px 8px; border-radius: 8px; background: rgba(255,255,255,.06); font-size: 12px; } #purr .pu-ach b { display: block; font-size: 13px; }
#purr .pu-ach.lock { opacity: .4; }
@media (max-width: 760px), (max-aspect-ratio: 1/1) {
  #purr .pu-main { grid-template-columns: 1fr; grid-template-rows: minmax(0, 42%) minmax(0, 58%); }
  #purr .pu-right { border-left: 0; border-top: 1px solid rgba(249,168,212,.15); }
  #purr .pu-cat { width: auto; height: 68%; max-width: 70vw; }
  #purr .pu-title { font-size: 14px; } #purr .pu-bank b { font-size: 21px; }
  #purr .pu-achs { inset: 56px 8px 8px; }
}
@media (max-height: 500px) and (min-aspect-ratio: 1/1) {
  #purr .pu-main { grid-template-columns: 1fr 1fr; }
  #purr .pu-cat { width: auto; height: 62%; }
  #purr .pu-top { padding: 4px 10px; } #purr .pu-bank b { font-size: 19px; }
}`;

const CAT = `<svg viewBox="0 0 200 200" aria-label="your cat">
  <path class="tail" d="M150 165 C185 160 190 120 172 100 C166 94 160 100 166 108 C178 124 172 148 146 152 Z" fill="#e8913f"/>
  <ellipse cx="100" cy="145" rx="62" ry="46" fill="#f4a261"/>
  <ellipse cx="100" cy="155" rx="34" ry="28" fill="#fde4c8"/>
  <ellipse cx="72" cy="186" rx="16" ry="9" fill="#f4a261"/><ellipse cx="128" cy="186" rx="16" ry="9" fill="#f4a261"/>
  <polygon points="56,58 62,12 96,42" fill="#f4a261"/><polygon points="144,58 138,12 104,42" fill="#f4a261"/>
  <polygon points="64,50 67,24 86,42" fill="#f9a8d4"/><polygon points="136,50 133,24 114,42" fill="#f9a8d4"/>
  <circle cx="100" cy="80" r="50" fill="#f4a261"/>
  <path d="M84 36 L88 50 M100 32 L100 48 M116 36 L112 50" stroke="#d97a2b" stroke-width="5" stroke-linecap="round"/>
  <circle cx="70" cy="98" r="9" fill="#f9a8d4" opacity=".5"/><circle cx="130" cy="98" r="9" fill="#f9a8d4" opacity=".5"/>
  <g class="opn"><ellipse cx="80" cy="78" rx="7" ry="10" fill="#2b2d42"/><ellipse cx="120" cy="78" rx="7" ry="10" fill="#2b2d42"/>
    <circle cx="82" cy="74" r="2.5" fill="#fff"/><circle cx="122" cy="74" r="2.5" fill="#fff"/></g>
  <g class="hap" fill="none" stroke="#2b2d42" stroke-width="4" stroke-linecap="round"><path d="M71 80 Q80 70 89 80"/><path d="M111 80 Q120 70 129 80"/></g>
  <polygon points="94,92 106,92 100,99" fill="#f472b6"/>
  <path d="M100 99 Q94 107 88 103 M100 99 Q106 107 112 103" fill="none" stroke="#2b2d42" stroke-width="2.5" stroke-linecap="round"/>
  <path d="M60 94 L30 88 M60 100 L28 102 M140 94 L170 88 M140 100 L172 102" stroke="#fff7ed" stroke-width="2" stroke-linecap="round"/>
</svg>`;

export function createPurrMode({ S, send, fmt, toast, sfx }) {
  const P = window.PURR, TOUCH = matchMedia('(hover: none)').matches;
  let root = null, on = false, r = null, off = 0, dot = null, mode = 'buy', bulk = 1, tipFor = null, sig = '', sigAt = 0, raf = 0;
  let unsent = 0, seq = 0, inflight = {}, lastSend = 0, petN = 0, petT = 0, lastTxt = {};
  const sNow = () => Date.now() + off;
  const q = (id) => root.querySelector('#' + id);
  const setTxt = (id, t) => { if (lastTxt[id] !== t) { lastTxt[id] = t; q(id).innerHTML = t; } };

  function build() {
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    root = document.createElement('div'); root.id = 'purr'; root.className = 'hidden';
    root.innerHTML = `<div class="pu-top"><div class="pu-title">🐱 Purr Tycoon</div><div class="pu-bank"><b id="puB">0</b><span>purrs</span><small id="puPs"></small></div><button class="pu-x" id="puX" title="Close (Esc or 4)">✕</button></div>
      <div class="pu-main"><div class="pu-left"><div class="pu-buffs" id="puBuffs"></div><div class="pu-cat" id="puCat">${CAT}</div><div class="pu-ppc" id="puPc"></div>
        <div class="pu-aff"><div class="pu-bowl" title="Affection: +4% per achievement"><i id="puBowl"></i></div><div class="pu-afft" id="puAff"></div><button class="pu-btn" id="puAchB">🏆</button></div></div>
      <div class="pu-right"><div class="pu-h"><span>🎁 Upgrades</span><button class="pu-more" id="puMore" title="Show all">▾</button></div><div class="pu-crate" id="puCrate"></div>
        <div class="pu-bar" id="puBar"></div><div class="pu-units" id="puUnits"></div></div></div>
      <div class="pu-tip hidden" id="puTip"></div><div class="pu-dot hidden" id="puDot"></div><div class="pu-achs hidden" id="puAchs"></div>`;
    document.body.append(root);
    q('puX').onclick = close;
    q('puCat').addEventListener('pointerdown', (e) => { e.preventDefault(); pet(e); });
    q('puMore').onclick = () => q('puCrate').classList.toggle('open');
    q('puAchB').onclick = () => { const a = q('puAchs'); a.classList.toggle('hidden'); if (!a.classList.contains('hidden')) renderAchs(); };
    q('puAchs').onclick = () => q('puAchs').classList.add('hidden');
    q('puBar').onclick = (e) => { const b = e.target.closest('[data-m],[data-k]'); if (!b) return; if (b.dataset.m) { mode = b.dataset.m; if (mode === 'buy' && bulk < 0) bulk = 1; } else bulk = +b.dataset.k; sfx('tab'); sig = ''; };
    q('puUnits').onclick = (e) => { const b = e.target.closest('[data-u]'); if (!b || b.classList.contains('fog')) return; const u = +b.dataset.u; flush(true);
      send(mode === 'buy' ? { t: 'purrBuy', u, k: bulk } : { t: 'purrSell', u, k: bulk }); };
    q('puCrate').onclick = (e) => { const b = e.target.closest('[data-id]'); if (!b) return; const id = b.dataset.id;
      if (TOUCH && tipFor !== id) { showUpTip(b, id, true); return; } buyUp(id); };
    q('puTip').onclick = (e) => { if (e.target.closest('[data-buy]')) buyUp(tipFor); };
    for (const [box, sel, fn] of [['puCrate', '[data-id]', (b) => showUpTip(b, b.dataset.id)], ['puUnits', '[data-u]', (b) => showUnitTip(b, +b.dataset.u)]]) {
      q(box).addEventListener('mouseover', (e) => { const b = e.target.closest(sel); if (b && !TOUCH) fn(b); });
      q(box).addEventListener('mouseleave', hideTip);
    }
    q('puDot').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (!dot) return; flush(true); send({ t: 'purrDot', id: dot.id }); q('puDot').classList.add('hidden'); dot = null; });
    root.addEventListener('pointerdown', (e) => { if (tipFor && !e.target.closest('#puTip,#puCrate')) hideTip(); });
    addEventListener('keydown', (e) => {   // while open, keys don't reach the game (no walking behind the panel); Esc / 4 close it
      if (!on) return; const md = document.getElementById('modal'); if (md && !md.classList.contains('hidden')) return;
      const ae = document.activeElement; if (ae && ['INPUT', 'TEXTAREA'].includes(ae.tagName)) return;
      e.stopImmediatePropagation(); if (e.key === 'Escape' || e.key === '4') { e.preventDefault(); close(); }
    }, true);
  }

  // ---- petting ----
  function pet(e) {
    if (!r) return; const g = P.ppc(r, sNow()); r.b += g; r.e += g; r.pp += g; r.pets++; unsent++;
    const f = document.createElement('div'); f.className = 'pu-float'; f.textContent = '+' + fmt(g); f.style.left = e.clientX + 'px'; f.style.top = (e.clientY - 20) + 'px';
    if (root.querySelectorAll('.pu-float').length < 40) { root.append(f); f.addEventListener('animationend', () => f.remove()); }
    const c = q('puCat'); c.classList.add('pet', 'purring'); setTimeout(() => c.classList.remove('pet'), 90); petT = performance.now();
    sfx(r.bf.some((b) => b[0] === 'frenzy' && b[1] > sNow()) ? 'puCrit' : 'puTap'); if (petN % 3 === 0) sfx('purr'); if (++petN % 25 === 0) sfx('meow');
  }
  function flush(now) {   // send the pets since the last batch (every 250 ms, or right before another action)
    if (!unsent || (!now && performance.now() - lastSend < 250)) return;
    const n = Math.min(unsent, 100); unsent -= n; seq++; inflight[seq] = n; lastSend = performance.now(); send({ t: 'purrPet', n, seq });
  }
  function reapply() { let n = unsent; for (const k in inflight) n += inflight[k]; if (n && r) { const g = n * P.ppc(r, sNow()); r.b += g; r.e += g; } }
  const ack = (s) => { for (const k in inflight) if (+k <= s) delete inflight[k]; };
  function buyUp(id) { flush(true); send({ t: 'purrUp', id }); hideTip(); }

  // ---- tooltips ----
  function placeTip(el) {
    const t = q('puTip'), rc = el.getBoundingClientRect(); t.classList.remove('hidden');
    const tw = t.offsetWidth, th = t.offsetHeight; let x = rc.left - tw - 10, y = rc.top;
    if (x < 8 || innerWidth < 760) { x = Math.min(Math.max(8, rc.left + rc.width / 2 - tw / 2), innerWidth - tw - 8); y = rc.bottom + 8; if (y + th > innerHeight - 8) y = rc.top - th - 8; }
    t.style.left = x + 'px'; t.style.top = Math.max(8, Math.min(y, innerHeight - th - 8)) + 'px';
  }
  function showUpTip(el, id, tap) {
    const U = P.UP[id]; if (!U || !r) return; tipFor = id; const t = q('puTip'), can = r.b >= U.cost;
    t.classList.toggle('tap', !!tap || TOUCH);
    const ic = U.ic + (U.tag && (U.k === 'syn' || U.k === 'breed') ? `<sub style="font-size:13px">${U.tag}</sub>` : '');
    t.innerHTML = `<div class="tt"><span style="font-size:24px">${ic}</span><b>${U.name}</b><span class="${can ? 'ok' : 'bad'}">🐾 ${fmt(U.cost)}</span></div><div>${U.eff}</div><i>“${U.fl}”</i>`
      + (tap || TOUCH ? `<button class="pu-btn on" data-buy="1" ${can ? '' : 'disabled'}>${can ? 'Buy' : 'Not enough purrs'}</button>` : '');
    placeTip(el);
  }
  function showUnitTip(el, i) {
    if (!r) return; const U = P.UNITS[i], n = P.cnt(r, i), t = q('puTip'); tipFor = 'u' + i; t.classList.remove('tap');
    if (el.classList.contains('fog')) { t.innerHTML = `<div class="tt"><span style="font-size:24px">❔</span><b>???</b></div><div>Earn ${fmt(U.c)} purrs to find out what this is.</div>`; return placeTip(el); }
    const each = P.unitEachPps(r, i), tot = P.unitPps(r, i), all = P.basePps(r), mult = P.unitMult(r, i), paws = i === 0 ? P.pawsBonus(r) : 0;
    const extra = [mult > 1 ? `Multiplier: <b>×${mult >= 100 ? fmt(mult) : mult.toFixed(mult % 1 ? 2 : 0)}</b>` : '', paws > 0 ? `+<b>${fmt(paws)}</b> Thousand Paws base` : ''].filter(Boolean).join(' · ');
    t.innerHTML = `<div class="tt"><span style="font-size:24px">${U.ic}</span><b>${U.name}</b><span>owned ${n}</span></div><div>${U.d}</div>
      <div>Each makes <b>${fmt(each)}</b>/s${n ? ` · ${n} make <b>${fmt(tot)}</b>/s (${all ? Math.round(tot / all * 100) : 0}%)` : ''}</div>${extra ? `<div>${extra}</div>` : ''}<i>“${U.fl.split('|')[0]}”</i>`;
    placeTip(el);
  }
  function hideTip() { tipFor = null; if (root) q('puTip').classList.add('hidden'); }

  // ---- lists (rebuilt only when something visible changed) ----
  function renderLists() {
    const c = P.crate(r);
    q('puCrate').innerHTML = c.map((id) => { const U = P.UP[id]; return `<button class="pu-up ${r.b >= U.cost ? '' : 'no'}" data-id="${id}">${U.ic}${U.tag ? `<em>${U.tag}</em>` : ''}</button>`; }).join('');
    q('puBar').innerHTML = [['buy', '🐾 Adopt'], ['sell', '🏠 Rehome']].map(([m, l]) => `<button class="pu-btn ${mode === m ? 'on' : ''}" data-m="${m}">${l}</button>`).join('')
      + [1, 10, 100, ...(mode === 'sell' ? [-1] : [])].map((k) => `<button class="pu-btn ${bulk === k ? 'on' : ''}" data-k="${k}">${k < 0 ? 'Max' : k}</button>`).join('');
    const rv = P.revealed(r); let h = '';
    for (let i = 0; i < P.UNITS.length && i <= rv + 1; i++) {
      const U = P.UNITS[i], n = P.cnt(r, i), fog = i > rv, k = bulk < 0 ? n : bulk;
      const price = mode === 'buy' ? P.bulkCost(i, n, bulk < 0 ? 1 : bulk) : P.sellValue(i, n, k), can = mode === 'buy' ? r.b >= price : n > 0;
      h += `<button class="pu-unit ${fog ? 'fog' : ''} ${can ? '' : 'no'}" data-u="${i}"><span class="bg">${n ? U.ic.repeat(Math.min(n, 30) * 2) : ''}</span><span class="ic">${fog ? '❔' : U.ic}</span>
        <span class="nm">${fog ? '???' : U.name}${!fog && mode === 'buy' && bulk > 1 ? ` ×${bulk}` : ''}${mode === 'sell' && !fog && n ? ` ×${Math.min(k, n)}` : ''}</span><span class="pr">${mode === 'sell' ? '+' : ''}🐾 ${fmt(price)}</span><span class="ow">${n || ''}</span></button>`;
    }
    q('puUnits').innerHTML = h;
    if (tipFor && P.UP[tipFor]) { const b = q('puCrate').querySelector(`[data-id="${tipFor}"]`); if (b) showUpTip(b, tipFor, q('puTip').classList.contains('tap')); else hideTip(); }
  }
  function signature() {
    const c = P.crate(r), rv = P.revealed(r);
    let s = mode + bulk + '|' + rv + '|' + r.n.join(',') + '|' + c.map((id) => id + (r.b >= P.UP[id].cost ? 1 : 0)).join(',') + '|';
    for (let i = 0; i <= Math.min(rv + 1, P.UNITS.length - 1); i++) s += r.b >= P.bulkCost(i, P.cnt(r, i), bulk < 0 ? 1 : bulk) ? 1 : 0;
    return s;
  }
  function renderAchs() {
    const box = q('puAchs');
    box.innerHTML = `<b>🏆 Achievements ${r.a.length} / ${P.ACH.length}</b> · each one adds 4% Affection (tap to close)<div class="g">`
      + P.ACH.map((A) => { const got = r.a.includes(A.id); return `<div class="pu-ach ${got ? '' : 'lock'}"><b>${A.ic} ${got ? A.name : '???'}</b>${A.d}</div>`; }).join('') + '</div>';
  }

  // ---- golden dot ----
  function showDot(d) {
    if (!d) { dot = null; q('puDot').classList.add('hidden'); return; }
    if (dot && dot.id === d.id) return;
    const a = Math.random() * Math.PI * 2; dot = { ...d, px: 0.1 + d.x * 0.8, py: 0.15 + d.y * 0.7, vx: Math.cos(a) * 0.12, vy: Math.sin(a) * 0.12 };
    q('puDot').classList.remove('hidden'); sfx('puDot');
  }
  function moveDot(dt) {
    if (!dot) return; const el = q('puDot'), left = dot.until - sNow();
    if (left < -500) { showDot(null); return; }
    dot.px += dot.vx * dt; dot.py += dot.vy * dt;
    if (dot.px < 0.05 || dot.px > 0.95) dot.vx *= -1; if (dot.py < 0.12 || dot.py > 0.92) dot.vy *= -1;
    el.style.left = (dot.px * 100) + '%'; el.style.top = (dot.py * 100) + '%'; el.style.opacity = left < 3000 ? Math.max(0.15, left / 3000) : 1;
  }

  // ---- frame ----
  let lastF = 0;
  function loop(now) {
    if (!on) return; raf = requestAnimationFrame(loop); const dt = Math.min(0.1, (now - (lastF || now)) / 1000); lastF = now;
    flush(false); moveDot(dt);
    if (!r) return; const t = sNow(); P.settle(r, t, 1);
    if (now - petT > 900) q('puCat').classList.remove('purring');
    const ps = P.pps(r, t), pc = P.ppc(r, t);
    setTxt('puB', fmt(Math.floor(r.b))); setTxt('puPs', `${fmt(ps)} per second`); setTxt('puPc', `🖐️ +${fmt(pc)} per pet`);
    setTxt('puBuffs', r.bf.filter((b) => b[1] > t && P.BUFFS[b[0]]).map(([id, u]) => { const B = P.BUFFS[id]; return `<span class="pu-buff" title="${B.d}">${B.ic} ${B.name} ×${B.m} · ${Math.ceil((u - t) / 1000)}s</span>`; }).join(''));
    const aff = P.affection(r), yarn = r.u.reduce((m, id) => (P.UP[id] && P.UP[id].k === 'yarn' ? m * (1 + aff * P.UP[id].f) : m), 1);
    setTxt('puAff', `💗 Affection <b>${Math.round(aff * 100)}%</b> · ${r.a.length} / ${P.ACH.length} achievements${yarn > 1 ? ` · 🧶 ×${yarn.toFixed(2)}` : ''}`);
    q('puBowl').style.height = Math.min(100, r.a.length / P.ACH.length * 100) + '%';
    if (now - sigAt > 120) { sigAt = now; const s = signature(); if (s !== sig) { sig = s; renderLists(); } }
  }

  // ---- messages ----
  function onMsg(m) {
    if (m.t === 'purr') {
      r = m.r; off = m.now - Date.now(); if (m.seq) ack(m.seq); else inflight = {}; reapply(); sig = '';
      if (m.dot !== undefined) showDot(m.dot);
      if (m.away) sfx('puAway'); if (m.away) toast(`😺 While you were away your cats purred ${fmt(m.away)} purrs.`);
      if (m.first) toast('🐱 Welcome to Purr Tycoon! Pet the cat, adopt units, catch the Golden Laser Dot.');
      if (m.buy !== undefined) sfx('puAdopt'); if (m.up) sfx('upgrade'); if (m.sold !== undefined) sfx('puSell');
      if (m.gold) { const g = m.gold, B = P.BUFFS[g.eff]; toast(g.eff === 'lucky' ? `✨ Lucky! +${fmt(g.gain)} purrs` : `✨ ${B.ic} ${B.name}! ${B.d}`); sfx(g.eff === 'lucky' ? 'puLucky' : g.eff === 'frenzy' ? 'puFrenzy' : 'puZoom'); }
      for (const id of m.newA || []) { const A = P.ACH_BY[id]; if (A) toast(`🏆 ${A.name}: ${A.d} (+4% Affection)`); }
      if (m.newA) sfx('achievement');
      if (!q('puAchs').classList.contains('hidden')) renderAchs();
    } else if (m.t === 'purrSync') {
      if (!r) return; off = m.now - Date.now(); r.b = m.b; r.e = m.e; r.pp = m.pp; r.pets = m.pets; r.t = m.now; ack(m.seq); reapply();
    } else if (m.t === 'purrDotOn') { off = m.now - Date.now(); showDot(m.dot); }
    else if (m.t === 'purrDotOff') showDot(null);
    else if (m.t === 'purrReopen') { if (on) { inflight = {}; unsent = 0; send({ t: 'purrOpen' }); } }
  }

  function open() {
    if (!root) build(); if (on) return; on = true; lastF = 0; root.classList.remove('hidden'); document.body.classList.add('purr-on');
    document.exitPointerLock?.(); if (S && S.keys) for (const k in S.keys) S.keys[k] = false;
    send({ t: 'purrOpen' }); sfx('open'); raf = requestAnimationFrame(loop);
  }
  function close() {
    if (!on) return; flush(true); send({ t: 'purrClose' }); on = false; cancelAnimationFrame(raf); hideTip(); showDot(null);
    root.classList.add('hidden'); document.body.classList.remove('purr-on'); sfx('close');
  }
  return { open, close, toggle: () => (on ? close() : open()), isOpen: () => on, onMsg, state: () => r };
}
