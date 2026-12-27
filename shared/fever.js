// 🔥 PAD STREAK & HYPER-FEVER COMBO ENGINE
// Shared pure data & math (UMD global FEVER).
// - Pad Streak combo window (12 s) scaling up to x1.5 at MAX_COMBO (50)
// - Fever charge gauge (0 -> 100) from active gameplay actions
// - Rainbow Hyper-Fever (30 s, x3.0) stacking multiplicatively with combo up to x4.5 peak burst
(function (root) {
  'use strict';

  const COMBO_WINDOW_MS = 12000;
  const MAX_COMBO = 50;
  const FEVER_CHARGE_MAX = 100;
  const FEVER_DURATION_MS = 30000;
  const FEVER_MULT = 3.0;
  const ORB_COOLDOWN_MS = 20000;

  const CHARGE_WEIGHTS = {
    padBuy: 3,      // about one Fever per floor and a half
    orbCollect: 20,
    robotBuy: 25,
    vipGreet: 30,
    floorUnlock: 50,
    bossKill: 35,
  };

  function resolveNow(now) {
    return (typeof now === 'number' && Number.isFinite(now)) ? now : Date.now();
  }

  function newFever() {
    return {
      combo: 0,
      bestCombo: 0,
      lastActionAt: 0,
      charge: 0,
      feverEndsAt: 0,
      totalFevers: 0,
      lastOrbAt: 0,
    };
  }

  function chargeFor(kind, count) {
    if (typeof kind !== 'string' || !Object.prototype.hasOwnProperty.call(CHARGE_WEIGHTS, kind)) {
      return 0;
    }
    const rawCount = count === undefined ? 1 : Number(count);
    if (!Number.isFinite(rawCount) || rawCount <= 0) return 0;
    return CHARGE_WEIGHTS[kind] * Math.floor(rawCount);
  }

  function effectiveCombo(f, now) {
    if (!f || typeof f !== 'object') return 0;
    const rawCombo = Number(f.combo);
    if (!Number.isFinite(rawCombo) || rawCombo <= 0) return 0;
    const last = Number(f.lastActionAt);
    if (!Number.isFinite(last) || last <= 0) return 0;
    const tNow = resolveNow(now);
    if (tNow - last > COMBO_WINDOW_MS) return 0;
    return Math.min(MAX_COMBO, Math.floor(rawCombo));
  }

  function comboLeftMs(f, now) {
    if (!f || typeof f !== 'object') return 0;
    const rawCombo = Number(f.combo);
    const last = Number(f.lastActionAt);
    if (!Number.isFinite(rawCombo) || rawCombo <= 0 || !Number.isFinite(last) || last <= 0) {
      return 0;
    }
    const tNow = resolveNow(now);
    const elapsed = Math.max(0, tNow - last);
    return Math.max(0, COMBO_WINDOW_MS - elapsed);
  }

  // Scales from 1.0 (combo 0) up to 1.5 (combo 50) at +0.01 per streak step.
  function comboMult(combo) {
    const raw = Number(combo);
    const c = (Number.isFinite(raw) && raw > 0) ? Math.min(MAX_COMBO, Math.floor(raw)) : 0;
    const mult = 1 + Math.min(0.5, c * 0.01);
    return Math.round(mult * 10000) / 10000;
  }

  function isFeverActive(f, now) {
    if (!f || typeof f !== 'object') return false;
    const endsAt = Number(f.feverEndsAt);
    if (!Number.isFinite(endsAt) || endsAt <= 0) return false;
    return endsAt > resolveNow(now);
  }

  function feverLeftMs(f, now) {
    if (!f || typeof f !== 'object') return 0;
    const endsAt = Number(f.feverEndsAt);
    if (!Number.isFinite(endsAt) || endsAt <= 0) return 0;
    return Math.max(0, endsAt - resolveNow(now));
  }

  // Combined multiplier: comboMult * (feverActive ? FEVER_MULT : 1) -> up to x4.5 peak burst.
  function activeMult(f, now) {
    const tNow = resolveNow(now);
    const cm = comboMult(effectiveCombo(f, tNow));
    const fm = isFeverActive(f, tNow) ? FEVER_MULT : 1;
    return Math.round(cm * fm * 10000) / 10000;
  }

  function orbCooldownLeftMs(f, now) {
    if (!f || typeof f !== 'object') return 0;
    const lastOrb = Number(f.lastOrbAt);
    if (!Number.isFinite(lastOrb) || lastOrb <= 0) return 0;
    const elapsed = Math.max(0, resolveNow(now) - lastOrb);
    return Math.max(0, ORB_COOLDOWN_MS - elapsed);
  }

  function stateView(f, now) {
    const tNow = resolveNow(now);
    const src = (f && typeof f === 'object') ? f : newFever();
    const effCombo = effectiveCombo(src, tNow);
    const rawBest = Number(src.bestCombo);
    const bestCombo = (Number.isFinite(rawBest) && rawBest > 0)
      ? Math.max(effCombo, Math.min(MAX_COMBO, Math.floor(rawBest)))
      : effCombo;
    const rawCharge = Number(src.charge);
    const charge = Number.isFinite(rawCharge)
      ? Math.max(0, Math.min(FEVER_CHARGE_MAX, Math.floor(rawCharge)))
      : 0;
    const feverActive = isFeverActive(src, tNow);
    const fLeft = feverActive ? feverLeftMs(src, tNow) : 0;
    const cLeft = effCombo > 0 ? comboLeftMs(src, tNow) : 0;
    const cm = comboMult(effCombo);
    const fm = feverActive ? FEVER_MULT : 1;
    const aMult = Math.round(cm * fm * 10000) / 10000;
    const rawTotal = Number(src.totalFevers);
    const totalFevers = (Number.isFinite(rawTotal) && rawTotal > 0) ? Math.floor(rawTotal) : 0;

    return {
      combo: effCombo,
      bestCombo,
      maxCombo: MAX_COMBO,
      comboMult: cm,
      comboLeftMs: cLeft,
      comboWindowMs: COMBO_WINDOW_MS,
      charge,
      chargeMax: FEVER_CHARGE_MAX,
      chargePct: Math.round((charge / FEVER_CHARGE_MAX) * 100),
      feverActive,
      feverEndsAt: feverActive ? Number(src.feverEndsAt) : 0,
      feverLeftMs: fLeft,
      feverDurationMs: FEVER_DURATION_MS,
      feverMult: fm,
      activeMult: aMult,
      totalFevers,
      orbCooldownLeftMs: orbCooldownLeftMs(src, tNow),
    };
  }

  const FEVER = {
    COMBO_WINDOW_MS,
    MAX_COMBO,
    FEVER_CHARGE_MAX,
    FEVER_DURATION_MS,
    FEVER_MULT,
    ORB_COOLDOWN_MS,
    CHARGE_WEIGHTS,
    newFever,
    chargeFor,
    effectiveCombo,
    comboLeftMs,
    comboMult,
    isFeverActive,
    feverLeftMs,
    activeMult,
    orbCooldownLeftMs,
    stateView,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = FEVER;
  else root.FEVER = FEVER;
})(typeof globalThis !== 'undefined' ? globalThis : window);
