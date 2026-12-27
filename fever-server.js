// 🔥 PAD STREAK & HYPER-FEVER COMBO ENGINE — server side.
// Factory pattern matching bsm-augments-server.js & empire-server.js:
//   makeFever(ctx) -> { ensure, recordAction, multFor, statePayload, handlers }.
// Server-authoritative: manages combo streaks, Fever charge, auto/manual Hyper-Fever bursts,
// and rate-limited Fever Orb claims. Old-save safe.
'use strict';

const FEVER = require('./shared/fever.js');

module.exports = function makeFever(ctx) {
  const c = ctx || {};
  const send = typeof c.send === 'function' ? c.send : () => {};
  const err = typeof c.err === 'function' ? c.err : () => {};
  const toast = typeof c.toast === 'function' ? c.toast : null;
  const now = typeof c.now === 'function' ? c.now : () => Date.now();
  const grantOrbCash = typeof c.grantOrbCash === 'function' ? c.grantOrbCash : null;

  // ---- Old-save safe initializer & sanitizer ----
  function ensure(p) {
    if (!p || typeof p !== 'object') return null;
    if (!p.fever || typeof p.fever !== 'object') {
      p.fever = FEVER.newFever();
      return p.fever;
    }

    const f = p.fever;

    const rawCombo = Number(f.combo);
    f.combo = (Number.isFinite(rawCombo) && rawCombo > 0)
      ? Math.min(FEVER.MAX_COMBO, Math.floor(rawCombo))
      : 0;

    const rawBest = Number(f.bestCombo);
    f.bestCombo = (Number.isFinite(rawBest) && rawBest > 0)
      ? Math.max(f.combo, Math.min(FEVER.MAX_COMBO, Math.floor(rawBest)))
      : f.combo;

    const rawLast = Number(f.lastActionAt);
    f.lastActionAt = (Number.isFinite(rawLast) && rawLast > 0) ? rawLast : 0;

    const rawCharge = Number(f.charge);
    f.charge = Number.isFinite(rawCharge)
      ? Math.max(0, Math.min(FEVER.FEVER_CHARGE_MAX, Math.floor(rawCharge)))
      : 0;

    const rawEnds = Number(f.feverEndsAt);
    f.feverEndsAt = (Number.isFinite(rawEnds) && rawEnds > 0) ? rawEnds : 0;

    const rawTotal = Number(f.totalFevers);
    f.totalFevers = (Number.isFinite(rawTotal) && rawTotal > 0) ? Math.floor(rawTotal) : 0;

    const rawOrb = Number(f.lastOrbAt);
    f.lastOrbAt = (Number.isFinite(rawOrb) && rawOrb > 0) ? rawOrb : 0;

    return f;
  }

  function statePayload(s, extra) {
    const p = s && s.p;
    const f = ensure(p);
    const tNow = now();
    const view = FEVER.stateView(f, tNow);
    const payload = Object.assign({ t: 'feverState' }, view);
    if (extra && typeof extra === 'object') Object.assign(payload, extra);
    return payload;
  }

  function activateFever(s, f, tNow, extra) {
    f.charge = 0;
    const ms = FEVER.FEVER_DURATION_MS + 2000 * ((s.p.shop && s.p.shop.core) || 0);   // ⭐ Core Tuning
    f.feverEndsAt = tNow + ms;
    f.totalFevers += 1;
    if (toast) {
      toast(s, `🔥 HYPER-FEVER! ×3.0 Tower Income for ${ms / 1000}s!`, 'good');
    }
    const payload = statePayload(s, Object.assign({ triggered: true, sfx: 'feverStart' }, extra || null));
    send(s, payload);
    return payload;
  }

  // ---- Action hook ----
  function recordAction(s, kind, count = 1, extra) {
    if (!s || !s.p) return null;
    const f = ensure(s.p);
    const tNow = now();
    const n = (Number.isFinite(Number(count)) && Number(count) > 0)
      ? Math.floor(Number(count))
      : 1;

    // Advance or reset combo streak based on 12 s window
    if (f.combo > 0 && f.lastActionAt > 0 && (tNow - f.lastActionAt) <= FEVER.COMBO_WINDOW_MS) {
      f.combo = Math.min(FEVER.MAX_COMBO, f.combo + n);
    } else {
      f.combo = Math.min(FEVER.MAX_COMBO, n);
    }
    f.lastActionAt = tNow;
    if (f.combo > f.bestCombo) f.bestCombo = f.combo;

    // Add Fever charge based on action kind
    const gain = FEVER.isFeverActive(f, tNow) ? 0 : Math.ceil(FEVER.chargeFor(kind, n) * (s.p.shop && s.p.shop.overdrive_chain ? 1.25 : 1));   // no charging during Fever, or it never ends
    if (gain > 0) {
      f.charge = Math.min(FEVER.FEVER_CHARGE_MAX, f.charge + gain);
    }

    // Auto-trigger Rainbow Hyper-Fever when full and not already active
    if (f.charge >= FEVER.FEVER_CHARGE_MAX && !FEVER.isFeverActive(f, tNow)) {
      return activateFever(s, f, tNow, Object.assign({ kind, chargeGain: gain }, extra || null));
    }

    const payload = statePayload(s, Object.assign(
      { combo: f.combo, kind, chargeGain: gain, triggered: false, sfx: 'combo' },
      extra || null
    ));
    send(s, payload);
    return payload;
  }

  // ---- Economy multiplier hook ----
  function multFor(p, tNow) {
    if (!p || typeof p !== 'object') return 1;
    const f = ensure(p);
    const t = (typeof tNow === 'number' && Number.isFinite(tNow)) ? tNow : now();
    return FEVER.activeMult(f, t);
  }

  // ---- Server-authoritative handlers ----
  const handlers = {
    feverState(s) {
      if (!s || !s.p) return;
      ensure(s.p);
      send(s, statePayload(s));
    },

    feverTrigger(s) {
      if (!s || !s.p) return;
      const f = ensure(s.p);
      const tNow = now();
      if (FEVER.isFeverActive(f, tNow)) {
        return err(s, 'Hyper-Fever is already active!');
      }
      if (f.charge < FEVER.FEVER_CHARGE_MAX) {
        return err(s, 'Fever meter is not full yet.');
      }
      activateFever(s, f, tNow, { manual: true });
    },

    feverOrbClaim(s) {
      if (!s || !s.p) return;
      const f = ensure(s.p);
      const tNow = now();
      if (f.lastOrbAt > 0 && (tNow - f.lastOrbAt) < FEVER.ORB_COOLDOWN_MS) {
        const waitSec = Math.ceil((FEVER.ORB_COOLDOWN_MS - (tNow - f.lastOrbAt)) / 1000);
        return err(s, `Fever Orb recharging (${waitSec}s left).`);
      }
      f.lastOrbAt = tNow;
      const cashAwarded = grantOrbCash ? (Number(grantOrbCash(s)) || 0) : 0;
      recordAction(s, 'orbCollect', 1, { orbClaimed: true, orbCash: cashAwarded });
    },
  };

  return {
    ensure,
    recordAction,
    multFor,
    statePayload,
    handlers,
  };
};
