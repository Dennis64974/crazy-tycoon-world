// 🎯 BASEMENT TIME-WARPERS DEPTH — server side (R52, R53, B43).
// Pattern matches robots-server.js & pads-server.js: makeBsmAugments(ctx) -> { ensure, onBossKill, onKill, statePayload, handlers }.
// Server-authoritative: validates Tactical Cores, Scrap, 3-slot augment cap, 10 turret tiers, and Orbital Strike charge/cooldown.
'use strict';

const BSM_AUG = require('./shared/bsm-augments.js');

module.exports = function makeBsmAugments(ctx) {
  const send = (ctx && typeof ctx.send === 'function') ? ctx.send : () => {};
  const err = (ctx && typeof ctx.err === 'function') ? ctx.err : () => {};
  const toast = (ctx && typeof ctx.toast === 'function') ? ctx.toast : null;
  const now = (ctx && typeof ctx.now === 'function') ? ctx.now : () => Date.now();

  // ---- Old-save safe default & sanitizer ----
  function ensure(p) {
    if (!p || typeof p !== 'object') return null;
    if (!p.bsmAug || typeof p.bsmAug !== 'object') {
      p.bsmAug = BSM_AUG.newBsmAug();
      return p.bsmAug;
    }

    const a = p.bsmAug;
    const rawCores = Number(a.cores);
    a.cores = (Number.isFinite(rawCores) && rawCores > 0) ? Math.floor(rawCores) : 0;

    // Sanitize owned augments (unique valid IDs)
    const cleanOwned = [];
    const ownedSet = new Set();
    if (Array.isArray(a.owned)) {
      for (let i = 0; i < a.owned.length; i++) {
        const id = a.owned[i];
        if (typeof id !== 'string' || ownedSet.has(id) || !BSM_AUG.augmentById(id)) continue;
        ownedSet.add(id);
        cleanOwned.push(id);
      }
    }
    a.owned = cleanOwned;

    // Sanitize equipped augments (unique, owned, capped at MAX_EQUIPPED)
    const cleanEq = [];
    const eqSet = new Set();
    if (Array.isArray(a.equipped)) {
      for (let i = 0; i < a.equipped.length; i++) {
        const id = a.equipped[i];
        if (typeof id !== 'string' || eqSet.has(id) || !ownedSet.has(id)) continue;
        eqSet.add(id);
        cleanEq.push(id);
        if (cleanEq.length >= BSM_AUG.MAX_EQUIPPED) break;
      }
    }
    a.equipped = cleanEq;

    // Sanitize Orbital Strike state
    const rawCharge = Number(a.strikeCharge);
    a.strikeCharge = Number.isFinite(rawCharge) ? Math.max(0, Math.min(100, rawCharge)) : 0;
    const rawKills = Number(a.strikeKills);
    a.strikeKills = (Number.isFinite(rawKills) && rawKills > 0)
      ? Math.min(BSM_AUG.STRIKE.killsToCharge, Math.floor(rawKills))
      : Math.floor((a.strikeCharge / 100) * BSM_AUG.STRIKE.killsToCharge);
    const rawLast = Number(a.strikeLastAt);
    a.strikeLastAt = (Number.isFinite(rawLast) && rawLast > 0) ? rawLast : 0;

    // Sanitize Deployable Auto-Turret state
    const rawTier = Number(a.turretTier);
    a.turretTier = Number.isInteger(rawTier)
      ? Math.max(0, Math.min(BSM_AUG.TURRET.maxTier, rawTier))
      : 0;
    a.turretOn = a.turretTier > 0 ? Boolean(a.turretOn) : false;

    return a;
  }

  function getScrap(p) {
    if (!p || !p.bsm || typeof p.bsm !== 'object') return 0;
    const s = Number(p.bsm.scrap);
    return (Number.isFinite(s) && s > 0) ? s : 0;
  }

  function statePayload(s, extra) {
    const p = s && s.p;
    const a = ensure(p);
    const tNow = now();
    const payload = {
      t: 'bsmAugState',
      bsmAug: {
        cores: a.cores,
        owned: a.owned.slice(),
        equipped: a.equipped.slice(),
        strikeCharge: a.strikeCharge,
        strikeKills: a.strikeKills,
        strikeLastAt: a.strikeLastAt,
        turretTier: a.turretTier,
        turretOn: a.turretOn,
      },
      effects: BSM_AUG.activeAugEffects(a),
      strikeReady: BSM_AUG.strikeReady(a, tNow),
      strikeCooldownLeft: BSM_AUG.strikeCooldownLeft(a, tNow),
      activeBonusMult: BSM_AUG.TURRET.activeBonusMult,
      scrap: Math.floor(getScrap(p)),
    };
    if (extra && typeof extra === 'object') Object.assign(payload, extra);
    return payload;
  }

  // ---- Combat hooks ----
  function onBossKill(s, depth) {
    if (!s || !s.p) return { drop: 0, cores: 0 };
    const a = ensure(s.p);
    const drop = BSM_AUG.bossCoreDrop(depth);
    if (drop > 0) {
      a.cores += drop;
      if (toast) {
        toast(s, `⚡ Boss defeated (B${Math.floor(depth)})! +${drop} Tactical Core${drop > 1 ? 's' : ''}`, 'good');
      }
      send(s, statePayload(s, { action: 'bossDrop', drop, depth: Math.floor(depth) }));
    }
    return { drop, cores: a.cores };
  }

  function onKill(s) {
    if (!s || !s.p) return { strikeCharge: 0, strikeKills: 0, ready: false };
    const a = ensure(s.p);
    const prevCharge = a.strikeCharge;
    if (a.strikeCharge < 100) {
      a.strikeKills = Math.min(BSM_AUG.STRIKE.killsToCharge, a.strikeKills + 1);
      a.strikeCharge = Math.min(100, Math.round((a.strikeKills / BSM_AUG.STRIKE.killsToCharge) * 100));
    }
    const ready = BSM_AUG.strikeReady(a, now());
    if (prevCharge < 100 && a.strikeCharge >= 100) {
      if (toast) toast(s, '🛰️ Orbital Tactical Strike fully charged!', 'good');
      send(s, statePayload(s, { action: 'strikeCharged' }));
    }
    return { strikeCharge: a.strikeCharge, strikeKills: a.strikeKills, ready };
  }

  // ---- Server-authoritative handlers ----
  const handlers = {
    bsmAugState(s) {
      if (!s || !s.p) return;
      ensure(s.p);
      send(s, statePayload(s));
    },

    bsmAugBuy(s, m) {
      if (!s || !s.p) return;
      const a = ensure(s.p);
      const id = m && typeof m.id === 'string' ? m.id : '';
      const def = BSM_AUG.augmentById(id);
      if (!def) return err(s, 'Unknown gun augment.');
      if (a.owned.includes(id)) return err(s, `${def.name} is already unlocked.`);
      if (a.cores < def.cost) {
        return err(s, `Need ${def.cost} Tactical Core${def.cost > 1 ? 's' : ''} to unlock ${def.name} (you have ${a.cores}).`);
      }

      a.cores -= def.cost;
      a.owned.push(id);
      let autoEquipped = false;
      if (a.equipped.length < BSM_AUG.MAX_EQUIPPED) {
        a.equipped.push(id);
        autoEquipped = true;
      }

      if (toast) toast(s, `${def.icon} Unlocked ${def.name}${autoEquipped ? ' & equipped' : ''}!`, 'good');
      send(s, statePayload(s, { action: 'buy', bought: id, autoEquipped }));
    },

    bsmAugEquip(s, m) {
      if (!s || !s.p) return;
      const a = ensure(s.p);
      const id = m && typeof m.id === 'string' ? m.id : '';
      const def = BSM_AUG.augmentById(id);
      if (!def) return err(s, 'Unknown gun augment.');
      if (!a.owned.includes(id)) return err(s, `Unlock ${def.name} before equipping it.`);

      const idx = a.equipped.indexOf(id);
      if (idx !== -1) {
        // Unequip if already active
        a.equipped.splice(idx, 1);
        send(s, statePayload(s, { action: 'equip', id, equipped: false }));
        return;
      }

      if (m && m.unequip === true) {
        send(s, statePayload(s, { action: 'equip', id, equipped: false }));
        return;
      }

      if (a.equipped.length >= BSM_AUG.MAX_EQUIPPED) {
        return err(s, `You can only equip up to ${BSM_AUG.MAX_EQUIPPED} augments at once. Unequip one first.`);
      }

      a.equipped.push(id);
      send(s, statePayload(s, { action: 'equip', id, equipped: true }));
    },

    bsmTurretBuy(s) {
      if (!s || !s.p) return;
      const a = ensure(s.p);
      if (a.turretTier >= BSM_AUG.TURRET.maxTier) {
        return err(s, `Auto-Turret is already at max Tier ${BSM_AUG.TURRET.maxTier}.`);
      }

      const nextTier = BSM_AUG.TURRET.tiers[a.turretTier];
      if (!nextTier) {
        return err(s, `Auto-Turret is already at max Tier ${BSM_AUG.TURRET.maxTier}.`);
      }
      const scrap = getScrap(s.p);
      if (nextTier.scrapCost > 0 && scrap + 1e-6 < nextTier.scrapCost) {
        return err(s, `Need ${nextTier.scrapCost} Scrap for ${nextTier.name} (you have ${Math.floor(scrap)}).`);
      }
      if (nextTier.coreCost > 0 && a.cores < nextTier.coreCost) {
        return err(s, `Need ${nextTier.coreCost} Tactical Core${nextTier.coreCost > 1 ? 's' : ''} for ${nextTier.name} (you have ${a.cores}).`);
      }

      if (nextTier.scrapCost > 0) {
        if (!s.p.bsm || typeof s.p.bsm !== 'object') s.p.bsm = { scrap: 0 };
        s.p.bsm.scrap = Math.max(0, scrap - nextTier.scrapCost);
      }
      if (nextTier.coreCost > 0) {
        a.cores -= nextTier.coreCost;
      }

      const wasZero = a.turretTier === 0;
      a.turretTier += 1;
      if (wasZero) a.turretOn = true;

      if (toast) toast(s, `🤖 Upgraded to ${nextTier.name} (Tier ${a.turretTier})!`, 'good');
      send(s, statePayload(s, { action: 'turretBuy', tier: a.turretTier }));
    },

    bsmTurretToggle(s, m) {
      if (!s || !s.p) return;
      const a = ensure(s.p);
      if (a.turretTier < 1) {
        return err(s, 'Build the Deployable Auto-Turret first.');
      }

      a.turretOn = (m && typeof m.on === 'boolean') ? m.on : !a.turretOn;
      send(s, statePayload(s, { action: 'turretToggle', turretOn: a.turretOn }));
    },

    bsmStrikeFire(s) {
      if (!s || !s.p) return null;
      const a = ensure(s.p);
      const tNow = now();

      if (a.strikeCharge < 100) {
        err(s, `Orbital Strike needs 100% charge (currently ${a.strikeCharge}%).`);
        return null;
      }

      const cdLeft = BSM_AUG.strikeCooldownLeft(a, tNow);
      if (cdLeft > 0 || !BSM_AUG.strikeReady(a, tNow)) {
        const secs = Math.ceil(cdLeft / 1000);
        err(s, `Orbital Strike is on cooldown (${secs}s left).`);
        return null;
      }

      a.strikeCharge = 0;
      a.strikeKills = 0;
      a.strikeLastAt = tNow;

      const strike = {
        normalDmgPct: BSM_AUG.STRIKE.normalDmgPct,
        bossDmgPct: BSM_AUG.STRIKE.bossDmgPct,
        firedAt: tNow,
        cooldownMs: BSM_AUG.STRIKE.cooldownMs,
      };

      if (toast) toast(s, '🛰️ ORBITAL TACTICAL STRIKE INBOUND!', 'good');
      send(s, statePayload(s, { action: 'strikeFire', strike }));
      return strike;
    },
  };

  return { ensure, onBossKill, onKill, statePayload, handlers };
};
