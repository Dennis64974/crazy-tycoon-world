// 🎓 P7/B46: First-5-Minutes Guided Tutorial (self-contained ES module)
// Pure step logic + non-blocking top-center HUD pill (#tutBanner).
// Server p.tut ({ step, done, skipped }) is authoritative; localStorage is fallback only.

export const TUT_STORE_KEY = 'ct3_tut';
export const VETERAN_PLAYTIME_SEC = 300;
export const KIOSK_POS = Object.freeze([-5.6, 9.2]);
export const ELEVATOR_POS = Object.freeze([0, 10.1]);

/**
 * The 6 Pad Tower onboarding steps.
 * Each step's `check(s)` receives a normalized snapshot from `computeTutorialStep`.
 */
export const TUT_STEPS = Object.freeze([
  Object.freeze({
    index: 0,
    id: 'first_pad',
    title: 'Step onto your first Pad',
    hint: 'Walk onto Starter Dropper ($25)',
    beacon: Object.freeze({ kind: 'pad', padId: 'dropper1', pos: Object.freeze([-7.5, 3.2]) }),
    check: (s) => s.owned.has('dropper1'),
  }),
  Object.freeze({
    index: 1,
    id: 'first_sale',
    title: 'Complete the line & earn your first sale',
    hint: 'Buy Main Conveyor ($35) + Stamp Collector ($40)',
    beacon: Object.freeze({ kind: 'pad', padId: 'collector', altPadId: 'belt1', pos: Object.freeze([5.0, 3.2]) }),
    check: (s) => s.owned.has('collector') && (s.earned > 0 || s.cash > 0),
  }),
  Object.freeze({
    index: 2,
    id: 'visit_kiosk',
    title: 'Walk to the Robot Conveyor Kiosk',
    hint: 'SW corner of the room — press F to open',
    beacon: Object.freeze({ kind: 'kiosk', pos: KIOSK_POS }),
    check: (s) => s.roboOpen === true || s.robotsCount >= 1,
  }),
  Object.freeze({
    index: 3,
    id: 'hire_robot',
    title: 'Hire your first Robot',
    hint: 'Pick any robot off the conveyor belt',
    beacon: Object.freeze({ kind: 'kiosk', pos: KIOSK_POS }),
    check: (s) => s.robotsCount >= 1,
  }),
  Object.freeze({
    index: 4,
    id: 'floor_two',
    title: 'Take the Elevator to Floor 2',
    hint: 'Finish Floor 1, then ride the elevator up',
    beacon: Object.freeze({ kind: 'elevator', pos: ELEVATOR_POS }),
    check: (s) => s.unlockedFloors >= 2 && s.floor >= 1,
  }),
  Object.freeze({
    index: 5,
    id: 'discover_portals',
    title: 'Discover the Mine & Basement Portals',
    hint: 'Walk near or enter the Mine or Basement portal',
    beacon: Object.freeze({ kind: 'portal', pos: null }),
    check: (s) => Boolean(s.inMine || s.inBsm || s.nearPortal),
  }),
]);

function toOwnedSet(owned) {
  if (owned instanceof Set) return owned;
  if (Array.isArray(owned)) return new Set(owned);
  return new Set();
}

function normalizeState(state) {
  const raw = state || {};
  const step = Math.max(0, Math.min(TUT_STEPS.length, Math.floor(Number(raw.step) || 0)));
  return {
    step,
    done: Boolean(raw.done),
    skipped: Boolean(raw.skipped),
    playtime: Number(raw.playtime) || 0,
    owned: toOwnedSet(raw.owned),
    earned: Number(raw.earned) || 0,
    cash: Number(raw.cash) || 0,
    roboOpen: Boolean(raw.roboOpen),
    robotsCount: Math.max(0, Math.floor(Number(raw.robotsCount) || 0)),
    unlockedFloors: Math.max(1, Math.floor(Number(raw.unlockedFloors) || 1)),
    floor: Math.max(0, Math.floor(Number(raw.floor) || 0)),
    inMine: Boolean(raw.inMine),
    inBsm: Boolean(raw.inBsm),
    nearPortal: Boolean(raw.nearPortal),
  };
}

/**
 * Pure tutorial progression evaluator (Node-testable).
 * Handles:
 *  - Sticky `skipped` / `done` flags
 *  - Veteran auto-skip (`playtime > 300` or fresh tutorial entry with `unlockedFloors >= 2 && robotsCount >= 1`)
 *  - Monotonic, retroactive multi-step auto-advance across all 6 steps
 */
export function computeTutorialStep(state) {
  const s = normalizeState(state);
  const total = TUT_STEPS.length;

  if (s.skipped) {
    return { step: s.step, done: true, skipped: true, autoSkipped: false };
  }
  if (s.done || s.step >= total) {
    return { step: total, done: true, skipped: false, autoSkipped: false };
  }

  // Veteran auto-skip: >5 min playtime, or entering tutorial at step 0 with Floor 2+ & a Robot already owned
  const isVeteran =
    s.playtime > VETERAN_PLAYTIME_SEC ||
    (s.step === 0 && s.unlockedFloors >= 2 && s.robotsCount >= 1);

  if (isVeteran) {
    return { step: total, done: true, skipped: true, autoSkipped: true };
  }

  let cur = s.step;
  while (cur < total && TUT_STEPS[cur].check(s)) {
    cur++;
  }

  return {
    step: cur,
    done: cur >= total,
    skipped: false,
    autoSkipped: false,
  };
}

function readFallbackStore(store) {
  if (!store || typeof store.get !== 'function') return null;
  try {
    const raw = store.get(TUT_STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      step: Math.max(0, Math.min(TUT_STEPS.length, Math.floor(Number(parsed.step) || 0))),
      done: Boolean(parsed.done),
      skipped: Boolean(parsed.skipped),
    };
  } catch {
    return null;
  }
}

function writeFallbackStore(store, state) {
  if (!store || typeof store.set !== 'function') return;
  try {
    store.set(TUT_STORE_KEY, JSON.stringify({
      step: state.step,
      done: state.done,
      skipped: state.skipped,
    }));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

let _cssInjected = false;
function ensureBannerCss() {
  if (_cssInjected || typeof document === 'undefined') return;
  _cssInjected = true;
  const style = document.createElement('style');
  style.id = 'tutBannerStyle';
  style.textContent = `
    #tutBanner {
      position: fixed;
      top: max(14px, calc(env(safe-area-inset-top) + 10px));
      left: 50%;
      transform: translateX(-50%);
      z-index: 12;
      display: flex;
      align-items: center;
      gap: 12px;
      max-width: min(92vw, 490px);
      padding: 9px 12px 9px 14px;
      border-radius: 14px;
      background: rgba(12, 20, 36, 0.88);
      border: 1px solid rgba(56, 189, 248, 0.45);
      box-shadow: 0 10px 28px rgba(4, 10, 20, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.1);
      backdrop-filter: blur(10px) saturate(1.15);
      color: #f8fafc;
      font: 600 13px/1.3 Inter, system-ui, sans-serif;
      pointer-events: none;
      user-select: none;
      transition: opacity 0.2s ease, transform 0.2s ease;
    }
    #tutBanner.hidden { display: none !important; }
    #tutBanner.tut-pop { animation: tutPop 0.35s ease; }
    @keyframes tutPop {
      0% { transform: translateX(-50%) scale(0.96); border-color: #4ade80; }
      50% { transform: translateX(-50%) scale(1.02); border-color: #86efac; }
      100% { transform: translateX(-50%) scale(1); }
    }
    #tutBanner .tut-body { display: flex; flex-direction: column; gap: 3px; min-width: 0; flex: 1; }
    #tutBanner .tut-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    #tutBanner .tut-step {
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      padding: 2px 7px;
      border-radius: 999px;
      background: rgba(56, 189, 248, 0.2);
      border: 1px solid rgba(56, 189, 248, 0.55);
      color: #7dd3fc;
      white-space: nowrap;
    }
    #tutBanner .tut-title { font-weight: 800; font-size: 13.5px; color: #f8fafc; }
    #tutBanner .tut-hint { font-size: 12px; color: #cbd5e1; }
    #tutBanner .tut-bar {
      height: 5px;
      margin-top: 3px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.12);
      overflow: hidden;
    }
    #tutBanner .tut-bar > div {
      height: 100%;
      border-radius: 999px;
      background: linear-gradient(90deg, #38bdf8, #4ade80);
      transition: width 0.28s ease;
    }
    #tutBanner .tut-skip {
      pointer-events: auto;
      flex: 0 0 auto;
      min-height: 32px;
      padding: 4px 10px;
      border-radius: 9px;
      border: 1px solid rgba(148, 163, 184, 0.35);
      background: rgba(30, 41, 59, 0.85);
      color: #cbd5e1;
      font: 700 11.5px Inter, system-ui, sans-serif;
      cursor: pointer;
      white-space: nowrap;
    }
    #tutBanner .tut-skip:hover {
      background: rgba(51, 65, 85, 0.95);
      color: #f8fafc;
      border-color: rgba(248, 250, 252, 0.4);
    }
    body.touch #tutBanner {
      top: max(68px, calc(env(safe-area-inset-top) + 60px));
      max-width: min(94vw, 420px);
      padding: 7px 10px;
    }
    @media (orientation: portrait) {
      body.touch #tutBanner { top: 276px; }   /* FUN-F: below the scaled stats panel (it ends ~263px) instead of over it */
    }
    body:has(#modal:not(.hidden)) #tutBanner { display: none; }   /* FUN-F: never on top of an open menu */
  `;
  document.head.appendChild(style);
}

/**
 * Create the guided tutorial HUD controller.
 * @param {object} ctx
 * @param {function} [ctx.send]     WebSocket send function
 * @param {object}   [ctx.store]    Local fallback storage ({ get, set })
 * @param {function} [ctx.toast]    Toast notification function
 * @param {function} [ctx.getState] Optional snapshot provider when tick() is called with no args
 */
export function createTutorial(ctx = {}) {
  const send = typeof ctx.send === 'function' ? ctx.send : () => {};
  const store = ctx.store || null;
  const toast = typeof ctx.toast === 'function' ? ctx.toast : null;
  const getState = typeof ctx.getState === 'function' ? ctx.getState : null;

  const fallback = readFallbackStore(store);
  const st = {
    step: fallback ? fallback.step : 0,
    done: fallback ? fallback.done : false,
    skipped: fallback ? fallback.skipped : false,
    synced: false,
    hidden: false,
    lastSentStep: -1,
    skipSent: false,
  };

  let banner = null;
  let stepEl = null;
  let titleEl = null;
  let hintEl = null;
  let barFillEl = null;
  let renderedStep = -1;

  function ensureBanner() {
    if (banner || typeof document === 'undefined') return banner;
    ensureBannerCss();

    banner = document.createElement('div');
    banner.id = 'tutBanner';
    banner.className = 'hidden';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');

    const body = document.createElement('div');
    body.className = 'tut-body';

    const top = document.createElement('div');
    top.className = 'tut-top';

    stepEl = document.createElement('span');
    stepEl.className = 'tut-step';

    titleEl = document.createElement('span');
    titleEl.className = 'tut-title';

    top.append(stepEl, titleEl);

    hintEl = document.createElement('div');
    hintEl.className = 'tut-hint';

    const bar = document.createElement('div');
    bar.className = 'tut-bar';
    barFillEl = document.createElement('div');
    bar.appendChild(barFillEl);

    body.append(top, hintEl, bar);

    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.id = 'tutSkipBtn';
    skipBtn.className = 'tut-skip';
    skipBtn.tabIndex = -1;
    skipBtn.textContent = 'Skip';
    skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      skipTutorial(false);
    });

    banner.append(body, skipBtn);
    document.body.appendChild(banner);
    return banner;
  }

  function isActive() {
    return !st.done && !st.skipped;
  }

  function render(pop = false) {
    if (typeof document === 'undefined') return;
    if (!isActive() || st.hidden) {
      if (banner) banner.classList.add('hidden');
      return;
    }
    ensureBanner();
    const cur = TUT_STEPS[st.step];
    if (!cur) {
      banner.classList.add('hidden');
      return;
    }
    if (renderedStep !== st.step) {
      renderedStep = st.step;
      stepEl.textContent = `Step ${st.step + 1}/${TUT_STEPS.length}`;
      titleEl.textContent = cur.title;
      hintEl.textContent = cur.hint;
      const pct = Math.round((st.step / TUT_STEPS.length) * 100);
      barFillEl.style.width = `${pct}%`;
      if (pop) {
        banner.classList.remove('tut-pop');
        void banner.offsetWidth;
        banner.classList.add('tut-pop');
      }
    }
    banner.classList.remove('hidden');
  }

  function skipTutorial(isAuto) {
    st.step = TUT_STEPS.length;
    st.done = true;
    st.skipped = true;
    writeFallbackStore(store, st);
    render(false);
    if (!st.skipSent) {
      st.skipSent = true;
      send({ t: 'tutAdvance', skip: true });
    }
    if (!isAuto && toast) {
      toast('Tutorial skipped — explore at your own pace!');
    }
  }

  /**
   * Authoritatively sync from server `p.tut` payload ({ step, done, skipped }).
   */
  function sync(serverTut) {
    if (!serverTut || typeof serverTut !== 'object') return;
    const step = Math.max(0, Math.min(TUT_STEPS.length, Math.floor(Number(serverTut.step) || 0)));
    const skipped = Boolean(serverTut.skipped);
    const done = Boolean(serverTut.done) || skipped || step >= TUT_STEPS.length;
    st.step = step;
    st.done = done;
    st.skipped = skipped;
    st.synced = true;
    st.lastSentStep = Math.max(st.lastSentStep, step);
    if (skipped) st.skipSent = true;
    writeFallbackStore(store, st);
    render(false);
  }

  /**
   * Evaluate live game snapshot, advance tutorial monotonically, and notify server.
   */
  function tick(snap) {
    const input = snap !== undefined ? snap : (getState ? getState() : null);
    if (!isActive()) {
      render(false);
      return getSnapshot();
    }
    if (!input) {
      render(false);
      return getSnapshot();
    }

    const res = computeTutorialStep({
      ...input,
      step: st.step,
      done: st.done,
      skipped: st.skipped,
    });

    if (res.autoSkipped) {
      skipTutorial(true);
      return getSnapshot();
    }

    const advanced = res.step > st.step || (res.done && !st.done);
    if (advanced) {
      st.step = res.step;
      st.done = res.done;
      writeFallbackStore(store, st);
      if (st.step > st.lastSentStep) {
        st.lastSentStep = st.step;
        send({ t: 'tutAdvance', step: st.step });
      }
      if (st.done) {
        render(false);
        if (toast) toast('Tutorial complete! +1 Common Key', 'good');
      } else {
        render(true);
      }
    } else {
      render(false);
    }

    return getSnapshot();
  }

  function hide() {
    st.hidden = true;
    if (banner) banner.classList.add('hidden');
  }

  function show() {
    st.hidden = false;
    render(false);
  }

  function getSnapshot() {
    return {
      step: st.step,
      done: st.done,
      skipped: st.skipped,
      active: isActive(),
      currentStep: isActive() ? (TUT_STEPS[st.step] || null) : null,
    };
  }

  function destroy() {
    if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
    banner = null;
    renderedStep = -1;
  }

  return {
    sync,
    tick,
    hide,
    show,
    isActive,
    getState: getSnapshot,
    destroy,
  };
}
