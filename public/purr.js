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
#purr .pu-top { display: flex; align-items: center; gap: 12px; padding: 8px 14px; background: rgba(15,8,24,.55); backdrop-filter: blur(8px); border-bottom: 1px solid rgba(249,168,212,.22); }
#purr .pu-title { font-weight: 800; font-size: 18px; white-space: nowrap; }
#purr .pu-tbadge { display: inline-flex; align-items: center; gap: 4px; padding: 3px 9px; border-radius: 999px; background: rgba(251,191,36,.14); border: 1px solid rgba(251,191,36,.42); color: #fde68a; font: 700 12px/1.2 system-ui; white-space: nowrap; }
#purr #puRadio { display:block; border-radius:16px; margin-top:4px; padding:5px 10px; cursor:pointer; border:1px solid #866585; background:#2b2038; color:#ecd8ef; font:700 12px system-ui }
#purr #puRadio[aria-pressed=true] { border-color:#f9a8d4; color:#ffdaee; background:#69345d }
#purr #puRadio:focus-visible { outline:2px solid #fde68a }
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
#purr .pu-ppc { font-size: 13px; margin-top: 4px; background: transparent; color: #fbcfe8; border: 0; text-decoration: underline dotted; text-underline-offset: 3px; cursor: pointer; }
#purr #puOwnedB { color: #fde68a; border-color: #fde68a66; font-weight: 700; }
#purr #puOwned { z-index: 12; max-width: 660px; margin: auto; height: fit-content; max-height: calc(100% - 80px); overscroll-behavior: contain; }
#purr #puOwned header { position: sticky; top: -12px; background: #120a24; padding: 10px 0; z-index: 1; }
#purr #puOwned nav { display: flex; gap: 4px; flex-wrap: wrap; }
#purr #puOwned nav button { font-size: 12px; min-height: 34px; padding: 0 7px; }
#purr #puOwned [aria-pressed=true] { background: #f9a8d4; color: #321338; }
#purr #puOwned details { background: #251838; border: 1px solid #49375d; border-radius: 10px; margin: 6px 0; font-size: 13px; line-height: 1.45; }
#purr #puOwned summary { padding: 11px; cursor: pointer; }
#purr #puOwned summary small { color: #fde68a; margin-left: 6px; }
#purr #puOwned details[open] { border-color: #f9a8d4; }
#purr .pu-effect { padding: 0 12px 12px; }
#purr .pu-rates { display: grid; grid-template-columns: 1fr auto auto; gap: 4px 12px; margin: 10px 0 4px; font-variant-numeric: tabular-nums; }
#purr .pu-rates span { color: #cebddd; text-align: right; }
#purr .pu-rates strong { color: #86efac; text-align: right; }
#purr .pu-keep { display: grid; gap: 4px; flex: 1 1 160px; min-width: 0; font-size: 12px; }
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
#purr .pu-up { position: relative; width: 52px; height: 52px; border-radius: 10px; border: 2px solid rgba(253,230,138,.82); background: linear-gradient(180deg,rgba(255,255,255,.14),rgba(255,255,255,.06)); box-shadow: 0 3px 10px rgba(0,0,0,.25); font-size: 24px; cursor: pointer; color: #fff; transition: transform .12s, box-shadow .12s, border-color .12s; }
#purr .pu-up:not(.no):hover { transform: translateY(-2px); border-color: #fde68a; box-shadow: 0 6px 14px rgba(251,191,36,.28); }
#purr .pu-up.no { border-color: rgba(255,255,255,.14); filter: saturate(.3) brightness(.7); box-shadow: none; }
#purr .pu-up em { position: absolute; right: 2px; bottom: 1px; font: 800 11px/1 system-ui; font-style: normal; color: #fde68a; text-shadow: 0 1px 3px #000; }
#purr .pu-bar { display: flex; gap: 4px; flex-wrap: wrap; flex: none; }
#purr .pu-bar .pu-btn { flex: 1; padding: 0 6px; min-width: 44px; }
#purr .pu-units { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 5px; }
#purr .pu-unit { position: relative; overflow: hidden; display: grid; grid-template-columns: 44px 1fr auto; grid-template-rows: auto auto; align-items: center; text-align: left;
  min-height: 58px; padding: 5px 10px; border-radius: 11px; border: 1px solid rgba(249,168,212,.36); background: linear-gradient(180deg,rgba(255,255,255,.10),rgba(255,255,255,.04)); color: #fff; cursor: pointer; flex: none; transition: border-color .12s, background .12s, transform .1s; }
#purr .pu-unit:not(.no):not(.fog):hover { border-color: #f9a8d4; background: linear-gradient(180deg,rgba(249,168,212,.18),rgba(255,255,255,.06)); transform: translateY(-1px); }
#purr .pu-unit .ic { grid-row: 1 / 3; font-size: 28px; z-index: 1; }
#purr .pu-unit .nm { font-weight: 800; font-size: 15px; z-index: 1; }
#purr .pu-unit .pr { font-size: 12px; color: #86efac; z-index: 1; }
#purr .pu-unit .pr-rate { margin-left: 6px; font-size: 11px; color: #fbcfe8; opacity: .82; }
#purr .pu-unit .pr-old { opacity: .55; margin-left: 4px; font-size: 11px; color: #fbcfe8; }
#purr .pu-disc { display: inline-flex; align-items: center; padding: 0 8px; border-radius: 8px; background: rgba(74,222,128,.16); border: 1px solid rgba(74,222,128,.45); color: #86efac; font: 700 12px/1 system-ui; white-space: nowrap; }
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

export function createPurrMode({ S, send, fmt, toast, sfx, music, store, audio }) {
  let radio = store.get('ct3_purrFm') !== 'off';
  const P = window.PURR, TOUCH = matchMedia('(hover: none)').matches;
  let root = null, on = false, r = null, off = 0, dot = null, mode = 'buy', bulk = 1, tipFor = null, sig = '', sigAt = 0, raf = 0;
  let unsent = 0, seq = 0, inflight = {}, lastSend = 0, petN = 0, petT = 0, lastTxt = {};
  const sNow = () => Date.now() + off;
  const q = (id) => root.querySelector('#' + id);
  const setTxt = (id, t) => { if (lastTxt[id] !== t) { lastTxt[id] = t; q(id).innerHTML = t; } };

  function build() {
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    root = document.createElement('div'); root.id = 'purr'; root.className = 'hidden';
    root.innerHTML = `<div class="pu-top"><div class="pu-title">🐱 Purr Tycoon</div><div class="pu-bank"><b id="puB">0</b><span>purrs</span><small id="puPs"></small></div><span class="pu-tbadge" id="puTow" title="Nine-Lives Prestige boosts your Tower ore sales (+0.5% per 10 prestige levels, max +10%)">🏙️ Tower +0%</span><button class="pu-x" id="puX" title="Close (Esc or 4)">✕</button></div>
      <div class="pu-main"><div class="pu-left"><div class="pu-buffs" id="puBuffs"></div><div class="pu-cat" id="puCat">${CAT}</div><button class="pu-ppc" id="puPc" title="View petting upgrades"></button>
        <div class="pu-aff"><div class="pu-bowl" title="Affection: +4% per achievement"><i id="puBowl"></i></div><div class="pu-afft" id="puAff"></div><button class="pu-btn" id="puAchB">🏆</button></div></div>
      <div class="pu-right"><div class="pu-h"><span>🎁 Upgrades</span><button class="pu-more" id="puOwnedB">Owned</button><button class="pu-more" id="puMore" title="Show all">▾</button></div><div class="pu-crate" id="puCrate"></div>
        <div class="pu-bar" id="puBar"></div><div class="pu-units" id="puUnits"></div></div></div>
      <div class="pu-tip hidden" id="puTip"></div><div class="pu-dot hidden" id="puDot"></div><div class="pu-achs hidden" id="puAchs"></div>`;
    document.body.append(root);
    q('puX').onclick = close;
    const fm=document.createElement('button'); fm.id='puRadio';
    fm.title='Purr FM follows your purrs per second. Click to switch between purrs and regular music.';
    const showStation=()=>{fm.setAttribute('aria-pressed',String(radio)); fm.textContent=radio?'♫ Purr FM':'♫ Music';};
    fm.onclick=()=>{
      audio(); radio=!radio; store.set('ct3_purrFm',radio?'on':'off'); showStation();
      if (!radio) music.purr(0);
      else if (!r || !P.pps(r,sNow())) toast('Adopt your first helper to start Purr FM!');
    };
    showStation(); root.querySelector('.pu-title').append(fm);
    q('puCat').addEventListener('pointerdown', (e) => { e.preventDefault(); pet(e); });
    buildOwned();
    q('puMore').onclick = () => q('puCrate').classList.toggle('open');
    q('puAchB').onclick = () => { const a = q('puAchs'); a.classList.toggle('hidden'); if (!a.classList.contains('hidden')) renderAchs(); };
    q('puAchs').onclick = () => q('puAchs').classList.add('hidden');
    buildAsc();   /* S3 Nine-Lives Ascension (own section below) */
    buildCp();    /* S4 Research Lab + Catpocalypse (own section below) */
    buildMini();  /* S5 Golden Tuna Cans + minigames (own section below) */
    buildNews();  /* S6 news ticker + Fortune Whiskers (own section below) */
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
      e.stopImmediatePropagation();
      if (e.key === 'Escape' && !q('puOwned').classList.contains('hidden')) { e.preventDefault(); closeOwned(); return; }
      if (e.key === 'Escape' || e.key === '4') { e.preventDefault(); close(); }
    }, true);
  }

  // ---- petting ----
  function pet(e) {
    if (!r) return; const g = P.ppc(r, sNow()); P.gain(r, g); r.pp += g; r.pets++; unsent++;
    const f = document.createElement('div'); f.className = 'pu-float'; f.textContent = '+' + fmt(g); f.style.left = e.clientX + 'px'; f.style.top = (e.clientY - 20) + 'px';
    if (root.querySelectorAll('.pu-float').length < 40) { root.append(f); f.addEventListener('animationend', () => f.remove()); }
    const c = q('puCat'); c.classList.add('pet', 'purring'); setTimeout(() => c.classList.remove('pet'), 90); petT = performance.now();
    sfx(r.bf.some((b) => b[0] === 'frenzy' && b[1] > sNow()) ? 'puCrit' : 'puTap'); if (petN % 3 === 0) sfx('purr'); if (++petN % 25 === 0) sfx('meow');
  }
  function flush(now) {   // send the pets since the last batch (every 250 ms, or right before another action)
    if (!unsent || (!now && performance.now() - lastSend < 250)) return;
    const n = Math.min(unsent, 100); unsent -= n; seq++; inflight[seq] = n; lastSend = performance.now(); send({ t: 'purrPet', n, seq });
  }
  function reapply() { let n = unsent; for (const k in inflight) n += inflight[k]; if (n && r) { const g = n * P.ppc(r, sNow()); P.gain(r, g); } }
  const ack = (s) => { for (const k in inflight) if (+k <= s) delete inflight[k]; };
  function buyUp(id) { flush(true); send({ t: 'purrUp', id }); hideTip(); }

  // ---- tooltips ----
  function placeTip(el) {
    const t = q('puTip'), rc = el.getBoundingClientRect(); t.classList.remove('hidden');
    const tw = t.offsetWidth, th = t.offsetHeight; let x = rc.left - tw - 10, y = rc.top;
    if (x < 8 || innerWidth < 760) { x = Math.min(Math.max(8, rc.left + rc.width / 2 - tw / 2), innerWidth - tw - 8); y = rc.bottom + 8; if (y + th > innerHeight - 8) y = rc.top - th - 8; }
    t.style.left = x + 'px'; t.style.top = Math.max(8, Math.min(y, innerHeight - th - 8)) + 'px';
  }
  const fmtEta = (s) => (!isFinite(s) || s <= 0 ? '' : s < 60 ? `${Math.ceil(s)}s` : s < 3600 ? `${Math.ceil(s / 60)}m` : `${(s / 3600).toFixed(1)}h`);
  function showUpTip(el, id, tap) {
    const U = P.UP[id]; if (!U || !r) return; tipFor = id; const t = q('puTip'), can = r.b >= U.cost;
    t.classList.toggle('tap', !!tap || TOUCH);
    const ic = U.ic + (U.tag && (U.k === 'syn' || U.k === 'breed') ? `<sub style="font-size:13px">${U.tag}</sub>` : '');
    const ps = netRate(P.pps(r, sNow()), r), eta = !can && ps > 0 ? ` · ~${fmtEta((U.cost - r.b) / ps)}` : '';
    t.innerHTML = `<div class="tt"><span style="font-size:24px">${ic}</span><b>${U.name}</b><span class="${can ? 'ok' : 'bad'}">🐾 ${fmt(U.cost)}</span></div><div>${U.eff}</div>${eta ? `<div style="font-size:12px;color:#cbd5e1;margin-top:3px">Affordable in ${eta.slice(3)}</div>` : ''}<i>“${U.fl}”</i>`
      + (tap || TOUCH ? `<button class="pu-btn on" data-buy="1" ${can ? '' : 'disabled'}>${can ? 'Buy' : 'Not enough purrs'}</button>` : '');
    placeTip(el);
  }
  function showUnitTip(el, i) {
    if (!r) return; const U = P.UNITS[i], n = P.cnt(r, i), t = q('puTip'); tipFor = 'u' + i; t.classList.remove('tap');
    if (el.classList.contains('fog')) { t.innerHTML = `<div class="tt"><span style="font-size:24px">❔</span><b>???</b></div><div>Earn ${fmt(U.c)} purrs to find out what this is.</div>`; return placeTip(el); }
    const each = P.unitEachPps(r, i), tot = P.unitPps(r, i), all = P.basePps(r), mult = P.unitMult(r, i), paws = i === 0 ? P.pawsBonus(r) : 0;
    const cost1 = P.bulkCost(i, n, 1, r), payback = each > 0 ? fmtEta(cost1 / each) : '';
    const mg = Object.values(P.MINI).find((M) => M.u === i);
    const extra = [mult > 1 ? `Multiplier: <b>×${mult >= 100 ? fmt(mult) : mult.toFixed(mult % 1 ? 2 : 0)}</b>` : '', paws > 0 ? `+<b>${fmt(paws)}</b> Thousand Paws base` : '', payback ? `Payback: <b>~${payback}</b>` : ''].filter(Boolean).join(' · ');
    t.innerHTML = `<div class="tt"><span style="font-size:24px">${U.ic}</span><b>${U.name}</b><span>owned ${n}</span></div><div>${U.d}</div>
      <div>Each makes <b>${fmt(each)}</b>/s${n ? ` · ${n} make <b>${fmt(tot)}</b>/s (${all ? Math.round(tot / all * 100) : 0}%)` : ''}</div>${extra ? `<div>${extra}</div>` : ''}${mg ? `<div style="color:#5eead4;margin-top:2px">🥫 Lv 1 unlocks <b>${mg.ic} ${mg.name}</b> minigame</div>` : ''}<i>“${U.fl.split('|')[0]}”</i>`;
    placeTip(el);
  }
  function hideTip() { tipFor = null; if (root) q('puTip').classList.add('hidden'); }

  // ---- lists (rebuilt only when something visible changed) ----
  function renderLists() {
    const c = P.crate(r);
    q('puCrate').innerHTML = c.map((id) => { const U = P.UP[id]; return `<button class="pu-up ${r.b >= U.cost ? '' : 'no'}" data-id="${id}">${U.ic}${U.tag ? `<em>${U.tag}</em>` : ''}</button>`; }).join('');
    const disc = P.costMult(r), pctOff = Math.round((1 - disc) * 1000) / 10;
    q('puBar').innerHTML = [['buy', '🐾 Adopt'], ['sell', '🏠 Rehome']].map(([m, l]) => `<button class="pu-btn ${mode === m ? 'on' : ''}" data-m="${m}">${l}</button>`).join('')
      + [1, 10, 100, ...(mode === 'sell' ? [-1] : [])].map((k) => `<button class="pu-btn ${bulk === k ? 'on' : ''}" data-k="${k}">${k < 0 ? 'Max' : k}</button>`).join('')
      + (mode === 'buy' && pctOff > 0 ? `<span class="pu-disc" title="Active unit cost discount">🏷️ −${pctOff}%</span>` : '');
    const rv = P.revealed(r); let h = '';
    for (let i = 0; i < P.UNITS.length && i <= rv + 1; i++) {
      const U = P.UNITS[i], n = P.cnt(r, i), fog = i > rv, k = bulk < 0 ? n : bulk;
      const eff = mode === 'buy' ? P.bulkCost(i, n, bulk < 0 ? 1 : bulk, r) : P.sellValue(i, n, k, r), can = mode === 'buy' ? r.b >= eff : n > 0;
      const raw = mode === 'buy' && disc < 0.9999 ? P.bulkCost(i, n, bulk < 0 ? 1 : bulk) : 0;
      const rateTag = !fog && mode === 'buy' ? `<span class="pr-rate">+${fmt(P.unitEachPps(r, i))}/s</span>` : '';
      h += `<button class="pu-unit ${fog ? 'fog' : ''} ${can ? '' : 'no'}" data-u="${i}"><span class="bg">${n ? U.ic.repeat(Math.min(n, 30) * 2) : ''}</span><span class="ic">${fog ? '❔' : U.ic}</span>
        <span class="nm">${fog ? '???' : U.name}${!fog && mode === 'buy' && bulk > 1 ? ` ×${bulk}` : ''}${mode === 'sell' && !fog && n ? ` ×${Math.min(k, n)}` : ''}</span><span class="pr">${mode === 'sell' ? '+' : ''}🐾 ${fmt(eff)}${raw > eff ? ` <s class="pr-old">${fmt(raw)}</s>` : ''}${rateTag}</span><span class="ow">${n || ''}</span></button>`;
    }
    q('puUnits').innerHTML = h;
    if (tipFor && P.UP[tipFor]) { const b = q('puCrate').querySelector(`[data-id="${tipFor}"]`); if (b) showUpTip(b, tipFor, q('puTip').classList.contains('tap')); else hideTip(); }
  }
  function signature() {
    const c = P.crate(r), rv = P.revealed(r);
    let s = mode + bulk + '|' + rv + '|' + Math.round(P.costMult(r) * 10000) + '|' + r.n.join(',') + '|' + c.map((id) => id + (r.b >= P.UP[id].cost ? 1 : 0)).join(',') + '|';
    for (let i = 0; i <= Math.min(rv + 1, P.UNITS.length - 1); i++) s += r.b >= P.bulkCost(i, P.cnt(r, i), bulk < 0 ? 1 : bulk, r) ? 1 : 0;
    return s;
  }
  // ===== Owned upgrades. Compare one purchase at a time, keeping other bonuses fixed.
  let ownedFilter = 'All', ownedKey = '', ownedFrom;
  const netRate = (ps, state) => ps * (1 - P.GREM.eat * (state.gr?.length || 0));
  const effectText = u => u.k === 'pet' && u.mult ? `×${u.mult} purrs per pet. Passive production stays the same.` : u.eff;
  function buildOwned() {
    const o = document.createElement('section');
    o.id = 'puOwned'; o.className = 'pu-asc hidden'; o.setAttribute('aria-label', 'Owned upgrades');
    o.innerHTML = `<header><h3>Owned upgrades<button class="pu-more" id="puOwnedX" aria-label="Close owned upgrades">✕</button></h3>
      <nav>${['All', 'Petting', 'Production', 'Keepsakes'].map(k => `<button class="pu-more" data-filter="${k}">${k}</button>`).join('')}</nav></header>
      <div id="puOwnedList"></div>`;
    root.append(o);
    q('puOwnedX').onclick = closeOwned;
    q('puOwnedB').onclick = () => openOwned('All');
    q('puPc').onclick = () => openOwned('Petting');
    o.querySelector('nav').onclick = e => { if (e.target.dataset.filter) openOwned(e.target.dataset.filter); };
    o.addEventListener('toggle', e => {
      if (!e.target.open) return;
      for (const row of o.querySelectorAll('details[open]')) if (row !== e.target) row.open = false;
      renderOwned();
    }, true);
  }
  function openOwned(filter) {
    if (!r) return;
    hideTip();
    const o = q('puOwned');
    if (o.classList.contains('hidden')) ownedFrom = document.activeElement;
    ownedFilter = filter; ownedKey = ''; o.classList.remove('hidden');
    renderOwned(); o.scrollTop = 0;
    o.querySelector('[aria-pressed=true]').focus({ preventScroll: true });
  }
  function closeOwned() {
    q('puOwned').classList.add('hidden'); ownedFrom?.focus({ preventScroll: true });
  }
  function renderOwned() {
    const o = q('puOwned'); if (!r || o.classList.contains('hidden')) return;
    const slots = r.sl || [], key = ownedFilter + '|' + slots.join(',') + '|' + r.u.join(',');
    if (ownedKey !== key) {
      ownedKey = key;
      for (const b of o.querySelectorAll('[data-filter]')) b.setAttribute('aria-pressed', String(b.dataset.filter === ownedFilter));
      const ids = [...new Set([...slots.filter(id => r.u.includes(id)), ...r.u.slice().reverse()])].filter(id => {
        const u = P.UP[id]; if (!u) return false;
        if (ownedFilter === 'Keepsakes') return slots.includes(id);
        if (ownedFilter === 'Petting') return u.k === 'pet' || u.k === 'paws';
        return ownedFilter === 'All' || u.k !== 'pet';
      });
      const empty = ownedFilter === 'Keepsakes' ? 'Choose an owned upgrade in a Keepsake slot under 🌟 Ascension to keep it after ascending.' :
        ownedFilter === 'Petting' ? 'Pet the cat 15 times to unlock Warm Hands in the shop. It costs 100 purrs.' : 'Upgrades you buy from the gift crate will appear here.';
      q('puOwnedList').innerHTML = ids.map((id, i) => {
        const u = P.UP[id], slot = slots.indexOf(id);
        return `<details data-up="${id}" ${i ? '' : 'open'}><summary>${u.ic} <b>${u.name}</b>${slot < 0 ? '' : `<small>🎁 Keepsake ${slot + 1}</small>`}</summary>
          <div class="pu-effect">${effectText(u)}<div class="pu-rates"></div><small>${slot < 0 ? 'This run only' : 'Kept through ascension'} · Current bonuses included</small></div></details>`;
      }).join('') || `<p>${empty}</p>`;
    }
    const row = o.querySelector('details[open]'); if (!row) return;
    const t = sNow(), without = { ...r, u: r.u.filter(id => id !== row.dataset.up) };
    const rates = row.querySelector('.pu-rates');
    const values = state => [P.ppc(state, t), netRate(P.pps(state, t), state)];
    const before = values(without), after = values(r);
    const html = '<b>Purrs</b><span>Without</span><strong>With</strong>' + ['Per pet', 'Per second'].map((label, i) =>
      `<b>${label}</b><span>${fmt(before[i])}</span><strong>${fmt(after[i])}</strong>`).join('');
    if (rates.innerHTML !== html) rates.innerHTML = html;
  }
  function renderAchs() {
    const box = q('puAchs');
    box.innerHTML = `<b>🏆 Achievements ${r.a.length} / ${P.ACH.length}</b> · each one adds 4% Affection and +0.1% to your tower income (tap to close)<div class="g">`
      + P.ACH.map((A) => { const got = r.a.includes(A.id); return `<div class="pu-ach ${got ? '' : 'lock'}"><b>${A.ic} ${got ? A.name : '???'}</b>${A.shadow && !got ? '🌑 A shadow achievement (no Affection).' : A.d}</div>`; }).join('') + '</div>';
  }

  // ---- golden dot ----
  function showDot(d) {
    if (!d) { dot = null; q('puDot').classList.add('hidden'); return; }
    if (dot && dot.id === d.id) return;
    const a = Math.random() * Math.PI * 2; dot = { ...d, px: 0.1 + d.x * 0.8, py: 0.15 + d.y * 0.7, vx: Math.cos(a) * 0.12, vy: Math.sin(a) * 0.12 };
    q('puDot').classList.remove('hidden'); q('puDot').classList.toggle('red', !!d.red); sfx('puDot');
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
    music.purr(radio ? ps : 0);
    setTxt('puOwnedB', 'Owned · ' + r.u.length);
    const towPct = Math.min(10, 0.5 * Math.floor((r.pl || 0) / 10));
    setTxt('puTow', towPct > 0 ? `🏙️ Tower +${towPct.toFixed(towPct % 1 ? 1 : 0)}%` : `🏙️ Tower +0% (Lv 10 → +0.5%)`);
    setTxt('puB', fmt(Math.floor(r.b))); setTxt('puPs', `${fmt(netRate(ps, r))} per second`); setTxt('puPc', `🖐️ +${fmt(pc)} per pet`);
    setTxt('puBuffs', r.bf.filter((b) => b[1] > t && P.BUFFS[b[0]]).map(([id, u]) => { const B = P.BUFFS[id]; return `<span class="pu-buff" title="${B.d}">${B.ic} ${B.name} ×${B.m} · ${Math.ceil((u - t) / 1000)}s</span>`; }).join(''));
    const aff = P.affection(r), yarn = r.u.reduce((m, id) => (P.UP[id] && P.UP[id].k === 'yarn' ? m * (1 + aff * P.UP[id].f) : m), 1);
    setTxt('puAff', `💗 Affection <b>${Math.round(aff * 100)}%</b> · ${r.a.length} / ${P.ACH.length} achievements · 🏙️ tower +${+Math.min(20, 0.5 * Math.floor((r.pl || 0) / 10) + 0.1 * r.a.length).toFixed(1)}% <span style="opacity:.7">(side modes together: max +${Math.round((window.G.LINK_SIDE_CAP || 0.5) * 100)}%, 🔗 Links: Y)</span>${yarn > 1 ? ` · 🧶 ×${yarn.toFixed(2)}` : ''}`);
    q('puBowl').style.height = Math.min(100, r.a.length / P.ACH.length * 100) + '%';
    if (now - sigAt > 120) { sigAt = now; const s = signature(); if (s !== sig) { sig = s; renderLists(); } }
    ascTick(now); cpTick(now); miniTick(now); newsTick(now);
  }

  // ---- S3 Nine-Lives Ascension (claude-k): 🌟 button, ascension overlay (Astral Cat Tree, Keepsake slots, Bastet aura), Buy All ----
  const ASC_CSS = `
#purr .pu-ascb { white-space: nowrap; } #purr .pu-ascb.ready { background: #fbbf24; color: #1f0b1a; border-color: #fde68a; animation: puDot .8s ease-in-out infinite alternate; }
#purr .pu-asc { position: absolute; inset: 56px 6% 12px; z-index: 7; background: #120a24; border: 1px solid #a78bfa; border-radius: 14px; padding: 12px; overflow-y: auto; }
#purr .pu-asc h3 { margin: 0 0 6px; font-size: 16px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
#purr .pu-asc .row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 8px 0; }
#purr .pu-tree { position: relative; width: 100%; max-width: 560px; aspect-ratio: 7 / 5; margin: 6px auto; background: radial-gradient(#2e1f5e, #120a24 70%); border-radius: 12px; }
#purr .pu-tree svg { position: absolute; inset: 0; width: 100%; height: 100%; }
#purr .pu-node { position: absolute; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%; border: 2px solid rgba(255,255,255,.2); background: #1e1438; font-size: 20px; cursor: pointer; color: #fff; }
#purr .pu-node.own { border-color: #fde68a; background: #6d4c0f; box-shadow: 0 0 12px rgba(253,230,138,.6); }
#purr .pu-node.can { border-color: #a78bfa; } #purr .pu-node.lock { opacity: .35; } #purr .pu-node.sel { outline: 2px solid #fff; }
#purr .pu-ninfo { min-height: 44px; font-size: 13px; }
#purr .pu-asc select { min-height: 36px; max-width: 100%; background: #1e1438; color: #fff; border: 1px solid #a78bfa; border-radius: 8px; }
@media (max-width: 760px) { #purr .pu-asc { inset: 50px 6px 6px; } #purr .pu-node { width: 36px; height: 36px; margin: -18px 0 0 -18px; font-size: 16px; } }`;
  let ascSel = '', ascConfirm = 0, ascSig = '';
  function buildAsc() {
    const st = document.createElement('style'); st.textContent = ASC_CSS; document.head.append(st);
    const b = document.createElement('button'); b.className = 'pu-btn pu-ascb'; b.id = 'puAscB'; b.title = 'Nine-Lives Ascension'; b.textContent = '🌟';
    q('puAchB').before(b);
    const ba = document.createElement('button'); ba.className = 'pu-more hidden'; ba.id = 'puBuyAll'; ba.textContent = 'Buy all'; ba.title = 'Buy every affordable upgrade (cheapest first)';
    q('puMore').before(ba); ba.onclick = () => { flush(true); send({ t: 'purrBuyAll' }); };
    const o = document.createElement('div'); o.className = 'pu-asc hidden'; o.id = 'puAsc'; root.append(o);
    b.onclick = () => { o.classList.toggle('hidden'); ascConfirm = 0; if (!o.classList.contains('hidden')) renderAsc(); };
    o.onclick = (e) => {
      const t = e.target;
      if (t.closest('[data-x]')) { o.classList.add('hidden'); return; }
      const nd = t.closest('[data-n]'); if (nd) { ascSel = nd.dataset.n; renderAsc(); return; }
      if (t.closest('[data-nb]')) { send({ t: 'purrNode', id: ascSel }); return; }
      const au = t.closest('[data-aura]'); if (au) { send({ t: 'purrAura', id: au.dataset.aura }); return; }
      const se = t.closest('[data-season]'); if (se) { send({ t: 'purrSeason', id: se.dataset.season }); return; }
      if (t.closest('[data-santa]')) { send({ t: 'purrSanta' }); return; }
      if (t.closest('[data-asc]')) {
        if (Date.now() - ascConfirm > 4000) { ascConfirm = Date.now(); t.textContent = 'Tap again to ascend: your purrs, units and upgrades reset'; return; }
        ascConfirm = 0; flush(true); send({ t: 'purrAscend', ok: true });
      }
    };
    o.onchange = (e) => { const sl = e.target.closest('[data-slot]'); if (sl) send({ t: 'purrSlot', i: +sl.dataset.slot, id: sl.value }); };
  }
  function ascHead() {
    const pl = r.pl || 0, pend = P.pendingLv(r), next = P.levelAt(P.levelOf(r.e) + 1);
    return `<h3><span>🌟 Nine-Lives Ascension</span><button class="pu-more" data-x="1">✕</button></h3>
      <div>Prestige level <b>${pl}</b> · potency <b>${Math.round(P.potency(r) * 100)}%</b> · purrs ×<b>${P.prestigeMult(r).toFixed(2)}</b> · 🟡 <b>${r.gh || 0}</b> Golden Hairballs · ascended ${r.asc || 0}×</div>
      <div>All-time purrs ${fmt(r.e)} · next level at ${fmt(next)}${pend ? ` · <b style="color:#fde68a">ascend now for +${pend} level${pend > 1 ? 's' : ''} and +${pend} 🟡</b>` : ''}</div>
      <div class="row"><button class="pu-btn ${pend ? 'on' : ''}" data-asc="1" ${pend ? '' : 'disabled'}>🌟 Ascend${pend ? ` (+${pend})` : ''}</button>
      <small>Keeps achievements, the tree, hairballs and Keepsakes. Every level = +1% purrs × potency; every 10 levels also +0.5% tower income (with achievements: max +20%).</small></div>`;
  }
  function renderAsc() {
    const o = q('puAsc'); if (!r || o.classList.contains('hidden')) return;
    const A = P.ASTRAL, ids = Object.keys(A), pos = (N) => [(N.x + 0.5) / 7, (N.y + 0.5) / 5];
    let lines = ''; for (const id of ids) for (const q2 of A[id].req) { const [x1, y1] = pos(A[q2]), [x2, y2] = pos(A[id]);
      lines += `<line x1="${x1 * 7}" y1="${y1 * 5}" x2="${x2 * 7}" y2="${y2 * 5}" stroke="${P.hasN(r, id) ? '#fde68a' : 'rgba(167,139,250,.4)'}" stroke-width=".04"/>`; }
    const nodes = ids.map((id) => { const N = A[id], [x, y] = pos(N), c = P.hasN(r, id) ? 'own' : P.canNode(r, id) ? 'can' : 'lock';
      return `<button class="pu-node ${c} ${ascSel === id ? 'sel' : ''}" data-n="${id}" style="left:${x * 100}%;top:${y * 100}%" title="${N.name}">${N.ic}</button>`; }).join('');
    const S = A[ascSel]; let info = 'Tap a star to see what it does.';
    if (S) { const own = P.hasN(r, ascSel), can = P.canNode(r, ascSel), afford = (r.gh || 0) >= S.cost;
      info = `<b>${S.ic} ${S.name}</b> · ${own ? 'owned' : `🟡 ${S.cost}`}<br>${S.d}${own ? '' : `<br><button class="pu-btn ${can && afford ? 'on' : ''}" data-nb="1" ${can && afford ? '' : 'disabled'}>${!can ? 'Needs the star before it' : afford ? 'Buy' : 'Not enough Golden Hairballs'}</button>`}`; }
    const nS = P.slotCount(r); let slots = '';
    for (let i = 0; i < nS; i++) { const cur = (r.sl || [])[i] || '', opts = [...new Set([cur, ...r.u].filter(Boolean))];
      slots += `<label class="pu-keep">🎁 Slot ${i + 1} <select data-slot="${i}"><option value="">(empty)</option>${opts.map((id) => `<option value="${id}" ${id === cur ? 'selected' : ''} ${r.u.includes(id) || id === cur ? '' : 'disabled'}>${P.UP[id].name}</option>`).join('')}</select>${cur ? effectText(P.UP[cur]) : ''}</label>`; }
    const auras = P.hasN(r, 'b1') ? Object.entries(P.AURAS).map(([id, Au]) => `<button class="pu-btn ${r.aura === id ? 'on' : ''}" data-aura="${id}" title="${Au.d}">${Au.ic} ${Au.name}</button>`).join('')
      + `<small>${r.aura ? `${P.AURAS[r.aura].d} Switching costs 1 of your highest-tier units.` : 'Pick an aura (the first one is free).'}</small>` : '';
    o.innerHTML = `<div id="puAscH">${ascHead()}</div><div class="pu-tree"><svg viewBox="0 0 7 5" preserveAspectRatio="none">${lines}</svg>${nodes}</div><div class="pu-ninfo">${info}</div>`
      + (nS ? `<div><b>Keepsakes</b> (kept through ascensions)</div><div class="row">${slots}</div>` : '')
      + (auras ? `<div><b>🐈‍⬛ Bastet Shrine aura</b></div><div class="row">${auras}</div>` : '') + seasonHtml();
    ascSig = String(P.pendingLv(r));
  }
  function ascTick(now) {
    if (now - (ascTick.at || 0) < 500) return; ascTick.at = now;
    renderOwned();
    const pend = P.pendingLv(r), b = q('puAscB');
    const lbl = `🌟 ${r.pl || 0}${pend ? ` +${pend}` : ''}`; if (b.textContent !== lbl) b.textContent = lbl; b.classList.toggle('ready', pend > 0);
    q('puBuyAll').classList.toggle('hidden', !P.hasN(r, 'm1'));
    const o = q('puAsc'); if (!o.classList.contains('hidden') && String(pend) !== ascSig) renderAsc();
    else if (!o.classList.contains('hidden') && !ascConfirm) { const h = q('puAscH'), hh = ascHead(); if (h && hh !== ascTick.last) { ascTick.last = hh; h.innerHTML = hh; } }
  }
  function ascMsg(m) {
    if (m.asc) { toast(`🌟 You ascended! +${m.asc} prestige level${m.asc > 1 ? 's' : ''} and +${m.asc} Golden Hairball${m.asc > 1 ? 's' : ''}.`); sfx('achievement'); }
    if (m.node) sfx('upgrade'); if (m.aura !== undefined) sfx('puZoom');
    renderAsc();
  }

  // ---- S4 Research Lab + Catpocalypse (claude-k): status line, Hairball Gremlins around the cat, Catnip Spray, red dots ----
  const CP_CSS = `
#purr .pu-cat { position: relative; }
#purr .pu-grem { position: absolute; inset: 0; pointer-events: none; }
#purr .pu-gr { position: absolute; width: 40px; height: 40px; margin: -20px 0 0 -20px; border-radius: 50%; border: 2px solid #7c2d12; pointer-events: auto; cursor: pointer;
  background: radial-gradient(circle at 35% 35%, #a16207, #451a03 75%); font-size: 18px; color: #fff; animation: puGr 1.2s ease-in-out infinite alternate; }
@keyframes puGr { from { transform: scale(.9) rotate(-8deg); } to { transform: scale(1.08) rotate(8deg); } }
#purr .pu-cp { min-height: 0; display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; align-items: center; font-size: 12px; margin-top: 4px; }
#purr .pu-cp:empty { display: none; }
#purr .pu-cp .pu-btn { min-height: 32px; font-size: 12px; }
#purr .pu-dot.red { background: radial-gradient(circle, #fff 0%, #f87171 25%, #b91c1c 55%, rgba(185,28,28,0) 72%); }`;
  let cpN = -1;
  function buildCp() {
    const st = document.createElement('style'); st.textContent = CP_CSS; document.head.append(st);
    const g = document.createElement('div'); g.className = 'pu-grem'; g.id = 'puGrem'; q('puCat').append(g);
    g.addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-gr]'); if (!b) return; e.preventDefault(); e.stopPropagation(); flush(true); send({ t: 'purrPop', i: +b.dataset.gr }); });
    const c = document.createElement('div'); c.className = 'pu-cp'; c.id = 'puCp'; q('puBuffs').after(c);
    c.onclick = (e) => { if (e.target.closest('[data-popall]')) { flush(true); send({ t: 'purrPop', i: -1 }); } else if (e.target.closest('[data-spray]')) { flush(true); send({ t: 'purrSpray' }); } };
  }
  function cpTick(now) {
    if (now - (cpTick.at || 0) < 400) return; cpTick.at = now;
    const t = sNow(), gr = r.gr || [], st = P.stage(r, t), parts = [];
    if (gr.length !== cpN) { cpN = gr.length;
      q('puGrem').innerHTML = gr.map((_, j) => { const a = -Math.PI / 2 + (j + 0.5) / P.GREM.max * Math.PI * 2;
        return `<button class="pu-gr" data-gr="${j}" style="left:${50 + 47 * Math.cos(a)}%;top:${50 + 47 * Math.sin(a)}%" title="Hairball Gremlin: tap to pop">👀</button>`; }).join(''); }
    if (P.labOpen(r) && !P.has(r, 'rs6')) { const w = (r.rt || 0) - t; parts.push(w > 0 ? `🔬 Next research in ${Math.floor(w / 60000)}:${String(Math.floor(w / 1000) % 60).padStart(2, '0')}` : '🔬 Research ready in the crate'); }
    const ss = P.seasonOn(r, t); if (ss) parts.push(`${P.SEASONS[ss].ic} ${P.SEASONS[ss].name} · ${Math.ceil((r.ss[1] - t) / 3600e3)} h left`);   /* S6 */
    if (P.pacts(r)) parts.push(st ? `<b style="color:#fca5a5">😼 Catpocalypse ${st}</b>` : P.has(r, 'cone') ? '🦺 Cone of Shame on' : `🌿 Calm for ${Math.ceil(((r.sp || 0) - t) / 60000)} min`);
    if (gr.length) parts.push(`👀 ${gr.length} gremlin${gr.length > 1 ? 's' : ''} (−${Math.round(gr.length * P.GREM.eat * 100)}%) <button class="pu-btn" data-popall="1">Pop all +${fmt(P.gremStomach(r) * P.GREM.back)}</button>`);
    if (P.has(r, 'rs6') && !P.has(r, 'cone') && !((r.sp || 0) > t)) { const c = P.sprayCost(r); parts.push(`<button class="pu-btn ${r.b >= c ? 'on' : ''}" data-spray="1" title="Calms the cats for 30 minutes">🌿 Catnip Spray 🐾 ${fmt(c)}</button>`); }
    setTxt('puCp', parts.join(' · '));
  }
  function cpMsg(m) {
    if (m.pop) { toast(`💥 Popped ${m.pop.k} Hairball Gremlin${m.pop.k > 1 ? 's' : ''}: +${fmt(m.pop.g)} purrs`); sfx('puLucky'); }
    if (m.grem) { sfx('meow'); if (r.gr.length === 1) toast('👀 A Hairball Gremlin latched onto your cat. Pop it later for 1.1× what it ate.'); }
    if (m.spray) { sfx('puSell'); toast('🌿 Catnip Spray: the cats are calm for 30 minutes.'); }
    cpN = -1;
  }

  // ---- S5 Golden Tuna Cans, unit levels, minigames (claude-k): 🥫 button + overlay with tabs ----
  const MINI_CSS = `
#purr .pu-mini { position: absolute; inset: 56px 6% 12px; z-index: 7; background: #0f1a24; border: 1px solid #5eead4; border-radius: 14px; padding: 12px; overflow-y: auto; }
#purr .pu-mini h3 { margin: 0 0 6px; font-size: 16px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
#purr .pu-mini .row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 6px 0; }
#purr .pu-mini .lvs { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 6px; }
#purr .pu-mini .lv { display: flex; align-items: center; gap: 6px; padding: 4px 6px; border-radius: 8px; background: rgba(255,255,255,.06); font-size: 12px; }
#purr .pu-mini .lv .pu-btn { min-height: 30px; margin-left: auto; font-size: 12px; }
#purr .pu-mini .pu-btn.sel { outline: 2px solid #5eead4; }
#purr .pu-mini .bar { height: 10px; border-radius: 5px; background: rgba(255,255,255,.1); overflow: hidden; flex: 1; min-width: 120px; } #purr .pu-mini .bar i { display: block; height: 100%; background: #818cf8; }
#purr .pu-gdn { display: grid; gap: 4px; max-width: 360px; }
#purr .pu-gdn button { aspect-ratio: 1; border-radius: 8px; border: 1px solid rgba(94,234,212,.4); background: #3b2a1a; color: #fff; font-size: 20px; cursor: pointer; position: relative; padding: 0; }
#purr .pu-gdn button.ripe { border-color: #fde68a; box-shadow: inset 0 0 10px rgba(253,230,138,.5); } #purr .pu-gdn small { position: absolute; bottom: 1px; left: 0; right: 0; font-size: 10px; }
#purr .pu-seeds { display: flex; flex-wrap: wrap; gap: 5px; max-height: 120px; overflow-y: auto; margin: 6px 0; padding: 2px 0; }
#purr .pu-seeds .pu-btn { min-height: 36px; font-size: 12px; padding: 0 8px; }
#purr .pu-breed { margin-top: 6px; font-size: 12px; opacity: .88; } #purr .pu-breed summary { cursor: pointer; font-weight: 700; }
#purr .pu-mk { width: 100%; border-collapse: collapse; font-size: 13px; } #purr .pu-mk td { padding: 3px 4px; border-bottom: 1px solid rgba(255,255,255,.08); }
#purr .pu-mk .pu-btn { min-height: 30px; padding: 0 8px; font-size: 12px; }
#purr .pu-mk .low { color: #86efac; font-weight: 700; } #purr .pu-mk .high { color: #fde68a; font-weight: 700; }
@media (max-width: 760px) { #purr .pu-mini { inset: 50px 6px 6px; } }`;
  let mkt = [], miniTab = '', seed = 'nip', hvArm = -1;
  function buildMini() {
    const st = document.createElement('style'); st.textContent = MINI_CSS; document.head.append(st);
    const b = document.createElement('button'); b.className = 'pu-btn'; b.id = 'puMiniB'; b.title = 'Golden Tuna Cans, unit levels and minigames'; b.textContent = '🥫';
    q('puAchB').before(b);
    const o = document.createElement('div'); o.className = 'pu-mini hidden'; o.id = 'puMini'; root.append(o);
    b.onclick = () => { o.classList.toggle('hidden'); renderMini.last = ''; if (!o.classList.contains('hidden')) renderMini(); };
    o.onclick = (e) => {
      const t = e.target.closest('button'); if (!t) return; const d = t.dataset;
      if (d.x) o.classList.add('hidden');
      else if (d.lvu) send({ t: 'purrLevel', u: +d.lvu });
      else if (d.tab) { miniTab = d.tab; renderMini(); }
      else if (d.spell) { flush(true); send({ t: 'purrCast', id: d.spell }); }
      else if (d.god !== undefined) send({ t: 'purrGod', i: +d.slot, id: d.god });
      else if (d.seed) { seed = d.seed; renderMini(); }
      else if (d.cell) { const c = +d.cell, cur = (r.gn || [])[c];
        if (!cur) send({ t: 'purrPlant', c, id: seed });
        else if (P.ripe(cur, sNow()) || hvArm === c) { hvArm = -1; send({ t: 'purrPlant', c, id: '' }); }
        else { hvArm = c; toast('🌱 Not ripe yet: tap again to pull it out.'); } }
      else if (d.mk) send({ t: 'purrMk', g: +d.mk, k: +d.k });
      else if (d.broker) send({ t: 'purrBroker' });
    };
  }
  const hm = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 3600)}h ${String(Math.floor(s / 60) % 60).padStart(2, '0')}m`; };
  function miniBody(k, t) {
    if (k === 'spell') { const mx = P.maxMana(r), mn = P.manaAt(r, t);
      return `<div class="row">🔮 Mana <div class="bar"><i style="width:${mn / mx * 100}%"></i></div> ${Math.floor(mn)} / ${mx}</div><div class="row">`
        + Object.entries(P.SPELLS).map(([id, S2]) => { const c = P.spellCost(r, id); return `<button class="pu-btn ${mn >= c ? 'on' : ''}" data-spell="${id}" title="${S2.d}" ${mn >= c ? '' : 'disabled'}>${S2.ic} ${S2.name} · ${c}</button>`; }).join('')
        + `</div><small>${Object.values(P.SPELLS).map((S2) => `${S2.ic} ${S2.d}`).join(' · ')}</small>`; }
    if (k === 'pantheon') return P.SLOT_N.map((nm, i) => `<div class="row"><b style="min-width:92px">${nm}</b>${['', ...Object.keys(P.GODS)].map((g) =>
        `<button class="pu-btn ${(r.pa[i] || '') === g ? 'on' : ''}" data-slot="${i}" data-god="${g}" title="${g ? P.GODS[g].name : 'Empty'}">${g ? P.GODS[g].ic : '∅'}</button>`).join('')}</div>`).join('')
        + `<small>${Object.values(P.GODS).map((G2) => `${G2.ic} <b>${G2.name}</b>: ${G2.d}`).join('<br>')}</small>`;
    if (k === 'garden') { const n = P.gardenSize(r), allIds = Object.keys(P.PLANTS);
      if (!P.hasSeed(r, seed)) seed = 'nip';
      let cells = '';
      for (let i = 0; i < n * n; i++) { const c = (r.gn || [])[i], Pl = c && P.PLANTS[c[0]];
        cells += c ? `<button class="${P.ripe(c, t) ? 'ripe' : ''}" data-cell="${i}" title="${Pl.name}: ${Pl.d}">${Pl.ic}<small>${P.ripe(c, t) ? 'ripe' : Math.floor((t - c[1]) / Pl.grow * 100) + '%'}</small></button>` : `<button data-cell="${i}" style="opacity:.6">＋</button>`; }
      const bPps = P.gardenBonus(r, 'pps'), bPpc = P.gardenBonus(r, 'ppc'), bGold = P.gardenBonus(r, 'gold'), bDisc = P.gardenBonus(r, 'disc');
      const buffs = [bPps ? `+${Math.round(bPps * 1000) / 10}% PpS` : '', bPpc ? `+${Math.round(bPpc * 1000) / 10}% petting` : '', bGold ? `+${Math.round(bGold * 1000) / 10}% dots` : '', bDisc ? `−${Math.round(Math.min(0.25, bDisc) * 1000) / 10}% unit cost` : ''].filter(Boolean).join(' · ');
      const hints = allIds.filter((id) => { const Pl = P.PLANTS[id]; return Pl.seed && Pl.parents && !P.hasSeed(r, id) && Pl.parents.every((p) => P.hasSeed(r, p)); }).slice(0, 6);
      return `<div class="row">🌱 Species <b>${P.seedCount(r)} / ${allIds.length}</b>${buffs ? ` · Active: <b>${buffs}</b>` : ''}</div>
        <div class="pu-seeds">${allIds.filter((id) => P.hasSeed(r, id)).map((id) => { const Pl = P.PLANTS[id]; return `<button class="pu-btn ${seed === id ? 'sel' : ''}" data-seed="${id}" title="${Pl.d}">${Pl.ic} ${Pl.name} · 🐾 ${fmt(P.plantCost(r, id))}</button>`; }).join('')}</div>
        <div class="pu-gdn" style="grid-template-columns:repeat(${n},1fr)">${cells}</div>
        <small>${P.PLANTS[seed].ic} <b>${P.PLANTS[seed].name}</b>: ${P.PLANTS[seed].d} Grows in ${Math.round(P.PLANTS[seed].grow / 60000)} min (real time). Harvest ripe neighbours to crossbreed new seeds.</small>`
        + (hints.length ? `<details class="pu-breed"><summary>📖 Discoverable crosses (${hints.length})</summary><div>${hints.map((id) => { const Pl = P.PLANTS[id], [a, b] = Pl.parents; return `${Pl.ic} <b>${Pl.name}</b> = ${P.PLANTS[a].ic} ${P.PLANTS[a].name} + ${P.PLANTS[b].ic} ${P.PLANTS[b].name}`; }).join('<br>')}</div></details>` : ''); }
    if (k === 'market') { const $ = P.dollar(r), cap = P.mkCap(r);
      return `<div class="row">$1 = ${fmt($)} purrs (1 s of production) · fee ${(P.mkFee(r) * 100).toFixed(1)}% · warehouse ${cap} each · 🐈 ${r.mk.b} Siamese Brokers <button class="pu-btn" data-broker="1">Hire · 🐾 ${fmt(P.brokerCost(r))}</button></div>
        <table class="pu-mk">${P.GOODS.map(([nm, ic, base, ui], g) => { const p = mkt[g] || base || 10, b = base || (10 + 8 * g), cls = p < b * 0.92 ? 'low' : p > b * 1.08 ? 'high' : '', arr = p < b * 0.97 ? '▼' : p > b * 1.03 ? '▲' : '·', h = (r.mk.h && r.mk.h[g]) || 0;
          return `<tr><td>${ic} ${nm} <small style="opacity:.55" title="Tied to ${P.UNITS[ui] ? P.UNITS[ui].name : ''}">${P.UNITS[ui] ? P.UNITS[ui].ic : ''}</small></td><td class="${cls}">$${p.toFixed(2)} ${arr} <small style="opacity:.5">~$${b}</small></td><td>${h} / ${cap}</td><td>
          <button class="pu-btn" data-mk="${g}" data-k="1">+1</button> <button class="pu-btn" data-mk="${g}" data-k="10">+10</button> <button class="pu-btn" data-mk="${g}" data-k="-1000000000" ${h ? '' : 'disabled'}>Sell all</button></td></tr>`; }).join('')}</table>
        <small>17 commodities tied to units. Prices move every minute around their ~$ average: buy low (green ▼), sell high (gold ▲).</small>`; }
    return '';
  }
  function renderMini() {
    const o = q('puMini'); if (!r || o.classList.contains('hidden')) return; const t = sNow();
    const head = r.tt ? `🥫 <b>${r.tc || 0}</b> Golden Tuna Can${r.tc === 1 ? '' : 's'} · next one in ${hm(r.tt + P.TUNA.ms - t)}` : `🥫 Golden Tuna Cans start growing (one per real day) once you have earned ${fmt(P.TUNA.at)} purrs in total.`;
    const rv = P.revealed(r); let lvs = '';
    for (let i = 0; i <= rv; i++) { const U = P.UNITS[i], L = P.lvOf(r, i), mg = Object.entries(P.MINI).find(([, M]) => M.u === i);
      lvs += `<div class="lv">${U.ic} <span>${U.name} <b>Lv ${L}</b>${mg ? ` · ${mg[1].ic}` : ''}</span>${L < 10 ? `<button class="pu-btn" data-lvu="${i}" ${(r.tc || 0) > L ? '' : 'disabled'} title="+1% for this unit${mg && !L ? `, opens ${mg[1].name}` : ''}">+1 · ${L + 1}🥫</button>` : ''}</div>`; }
    const open = Object.keys(P.MINI).filter((k) => P.miniOpen(r, k)); if (!open.includes(miniTab)) miniTab = open[0] || '';
    const html = `<h3><span>🥫 Tuna Cans & Minigames</span><button class="pu-more" data-x="1">✕</button></h3><div>${head}</div>
      <div class="row"><small>Each unit level: +1% for that unit (kept through ascensions). Level 1 opens a minigame: ${Object.values(P.MINI).map((M) => `${M.ic} ${M.name} (${P.UNITS[M.u].name})`).join(', ')}.</small></div>
      <div class="lvs">${lvs}</div>
      ${open.length ? `<div class="row" style="margin-top:10px">${open.map((k) => `<button class="pu-btn ${miniTab === k ? 'on' : ''}" data-tab="${k}">${P.MINI[k].ic} ${P.MINI[k].name}</button>`).join('')}</div>${miniBody(miniTab, t)}` : ''}`;
    if (html !== renderMini.last) { renderMini.last = html; o.innerHTML = html; }   /* rebuild only on change (taps survive) */
  }
  function miniTick(now) {
    if (now - (miniTick.at || 0) < 1000) return; miniTick.at = now;
    const lbl = `🥫${r.tc ? ' ' + r.tc : ''}`, b = q('puMiniB'); if (b.textContent !== lbl) b.textContent = lbl;
    renderMini();
  }
  function miniMsg(m) {
    if (m.mkt) mkt = m.mkt;
    if (m.lvl !== undefined) { sfx('upgrade'); const mg = Object.values(P.MINI).find((M) => M.u === m.lvl); if (mg && P.lvOf(r, m.lvl) === 1) toast(`${mg.ic} ${mg.name} is open! Find it under 🥫.`); }
    if (m.cast) { sfx('puZoom'); if (m.cast.gain) toast(`🎩 +${fmt(m.cast.gain)} purrs`); }
    if (m.harvest) { sfx('puLucky'); if (m.harvest.gain) toast(`🎋 Harvest: +${fmt(m.harvest.gain)} purrs`);
      const found = m.harvest.seeds || (m.harvest.seed ? ['gold'] : []);
      for (const sid of found) { const Pl = P.PLANTS[sid]; if (Pl) toast(`🌱 New seed discovered: ${Pl.ic} ${Pl.name}!`); } }
    if (m.plant !== undefined || m.god !== undefined || m.broker) sfx('tab'); if (m.mk !== undefined) sfx('puSell');
    renderMini();
  }

  // ---- S6 news ticker, Fortune Whiskers, seasons (claude-k) ----
  const NEWS = ['Local cat stares at blank wall for 6 hours, discovers dark matter.', 'Scientists confirm: the box was, in fact, better than the gift.',
    'Breaking: cat knocks glass off table "to see what happens". Again.', 'Economists baffled as purrs overtake gold as the world\'s reserve currency.',
    'Survey: 9 out of 10 cats would rather sit on your keyboard.', 'Laser dot sightings reach an all-time high; no dot has ever been caught.',
    'Weather: sunbeam expected on the living room floor at 2 pm. Expect queues.', 'Local man pets cat, cat tolerates it. Historians call it a peace treaty.',
    'Kibble prices stable after cats refuse to eat the "new formula" for the third day.', 'Opinion: is a cat a liquid? Our cat columnist declined to comment and fell asleep.',
    'Tech: new app translates meows. Every meow means "food".', 'Sports: the 3 am hallway sprint record has been broken again.'];
  const NEWS_POC = ['Residents report hairballs with eyes. "They\'re watching the cat," says one.', 'The red dots are back, and they look angry.', 'Cats spotted blinking slowly in unison. Officials urge calm.'];
  let fort = null, newsAt = 0, newsI = 0;
  function buildNews() {
    const st = document.createElement('style');
    st.textContent = `#purr .pu-news { padding: 3px 12px; font-size: 12px; text-align: center; opacity: .85; background: rgba(0,0,0,.18); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-height: 20px; }
#purr .pu-news.fort { color: #4ade80; font-weight: 800; cursor: pointer; opacity: 1; animation: puDot .7s ease-in-out infinite alternate; }`;
    document.head.append(st);
    const n = document.createElement('div'); n.className = 'pu-news'; n.id = 'puNews'; root.querySelector('.pu-top').after(n);
    n.onclick = () => { if (fort) { send({ t: 'purrFortune', id: fort }); fort = null; newsAt = 0; } };
  }
  function newsTick(now) {
    if (now - newsAt < (fort ? 1000 : 9000)) return; newsAt = now; const el = q('puNews');
    if (fort && P.FORT[fort]) { el.classList.add('fort'); el.textContent = `🔮 ${P.FORT[fort].news} (tap!)`; return; }
    el.classList.remove('fort'); const pool = P.stage(r, sNow()) ? NEWS.concat(NEWS_POC, NEWS_POC) : NEWS; newsI = (newsI + 1 + Math.floor(Math.random() * 3)) % pool.length;
    el.textContent = '📰 News: ' + pool[newsI];
  }
  function seasonHtml() {
    if (!P.hasN(r, 'c1')) return ''; const t = sNow(), on = P.seasonOn(r, t);
    const btns = Object.entries(P.SEASONS).map(([id, S2]) => `<button class="pu-btn ${on === id ? 'on' : ''}" data-season="${on === id ? '' : id}" title="${on === id ? 'End this season' : 'Start for 24 h'}">${S2.ic} ${S2.name}</button>`).join('');
    const tr = Object.entries(P.TREATS).map(([id, T]) => `<span title="${T.name}" style="${(r.tr || []).includes(id) ? '' : 'opacity:.2;filter:grayscale(1)'}">${T.ic}</span>`).join('');
    const sc = r.sc || 0, santa = on === 'xmas' && sc < P.SANTA.length ? `<button class="pu-btn" data-santa="1">🎅 Grow Santa Claws · 🐾 ${fmt(P.santaCost(sc))}</button>` : '';
    return `<div style="margin-top:8px"><b>📅 Calendar Scratcher</b> · seasons last 24 h; treats drop from Golden Laser Dots (+2% each, forever)</div><div class="row">${btns}</div>
      <div class="row">Treats ${(r.tr || []).length} / 20 ${tr}</div><div class="row">🎅 Santa Claws: <b>${sc ? P.SANTA[sc - 1] : 'not met yet'}</b> (${sc} / 14, +${sc * 3}% PpS, −${sc}% unit cost) ${santa}</div>`;
  }
  function newsMsg(m) {
    if (m.treat && P.TREATS[m.treat]) { toast(`${P.TREATS[m.treat].ic} Seasonal treat: ${P.TREATS[m.treat].name}! (+2% purrs forever)`); sfx('achievement'); }
    if (m.gold && m.gold.mouse) toast(`🦌 A Reindeer Mouse dropped +${fmt(m.gold.mouse)} purrs`);
    if (m.fortune) { toast(`🔮 Fortune: ${P.FORT[m.fortune].d}`); sfx('puLucky'); }
    if (m.santa) { toast(`🎅 Santa Claws grew: ${P.SANTA[m.santa - 1]}`); sfx('upgrade'); }
    if (m.season !== undefined) sfx('tab');
  }

  // ---- messages ----
  function onMsg(m) {
    if (m.t === 'purr') {
      r = m.r; off = m.now - Date.now(); if (m.seq) ack(m.seq); else inflight = {}; reapply(); sig = '';
      if (m.dot !== undefined) showDot(m.dot);
      if (m.away) sfx('puAway'); if (m.away) toast(`😺 While you were away your cats purred ${fmt(m.away)} purrs.`);
      if (m.first) toast('🐱 Welcome to Purr Tycoon! Pet the cat, adopt units, catch the Golden Laser Dot.');
      if (m.buy !== undefined) sfx('puAdopt'); if (m.up) sfx('upgrade'); if (m.sold !== undefined) sfx('puSell');
      if (m.gold && m.gold.eff === 'shelf') { toast(`🔴 Knocked off the shelf! ${fmt(m.gold.gain)} purrs`); sfx('puSell'); }
      else if (m.gold) { const g = m.gold, B = P.BUFFS[g.eff]; toast(g.eff === 'lucky' ? `✨ Lucky! +${fmt(g.gain)} purrs` : `✨ ${B.ic} ${B.name}! ${B.d}`); sfx(g.eff === 'lucky' ? 'puLucky' : g.eff === 'frenzy' ? 'puFrenzy' : 'puZoom'); }
      for (const id of m.newA || []) { const A = P.ACH_BY[id]; if (A) toast(`🏆 ${A.name}: ${A.d} (+4% Affection)`); }
      if (m.newA) sfx('achievement');
      if (!q('puAchs').classList.contains('hidden')) renderAchs();
      ascMsg(m); cpMsg(m); miniMsg(m); newsMsg(m);
    } else if (m.t === 'purrSync') {
      if (!r) return; off = m.now - Date.now(); r.b = m.b; r.e = m.e; if (m.er !== undefined) r.er = m.er; r.pp = m.pp; r.pets = m.pets; r.t = m.now; ack(m.seq); reapply();
    } else if (m.t === 'purrDotOn') { off = m.now - Date.now(); showDot(m.dot); }
    else if (m.t === 'purrDotOff') showDot(null);
    else if (m.t === 'purrMkt') { mkt = m.p; renderMini(); }
    else if (m.t === 'purrFort') { fort = m.id; newsAt = 0; }
    else if (m.t === 'purrReopen') { if (on) { inflight = {}; unsent = 0; send({ t: 'purrOpen' }); } }
  }

  function open() {
    if (!root) build(); if (on) return; on = true; lastF = 0; root.classList.remove('hidden'); document.body.classList.add('purr-on');
    document.exitPointerLock?.(); if (S && S.keys) for (const k in S.keys) S.keys[k] = false;
    send({ t: 'purrOpen' }); sfx('open'); raf = requestAnimationFrame(loop);
  }
  function close() {
    if (!on) return; flush(true); send({ t: 'purrClose' }); on = false; cancelAnimationFrame(raf); hideTip(); showDot(null);
    music.purr(0);
    q('puOwned').classList.add('hidden');
    root.classList.add('hidden'); document.body.classList.remove('purr-on'); sfx('close');
  }
  return { open, close, toggle: () => (on ? close() : open()), isOpen: () => on, onMsg, state: () => r };
}
