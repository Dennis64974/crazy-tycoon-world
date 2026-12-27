// 🏙️ SKYLINE SECOND PRESTIGE LAYER & RELICS — server side (B10).
// Pattern matches liveops-server.js & pads-server.js:
//   makeSkyline(ctx) -> { enabled, ensure, incomeMult, relicEffects, statePayload, handlers }.
// Server-authoritative: validates P8 + Floor 100 threshold & explicit confirm flag,
// awards permanent Relics, resets p.padProto run state (applying blueprint_memory if owned),
// and preserves Robots, Perk Cards, R&D, Achievements, Prestige Shop (p.shop), and Cosmetics.
'use strict';

const SKYLINE = require('./shared/skyline.js');
const PADS = require('./shared/pads.js');

module.exports = function makeSkyline(ctx) {
  const send = (ctx && typeof ctx.send === 'function') ? ctx.send : () => {};
  const err = (ctx && typeof ctx.err === 'function') ? ctx.err : () => {};
  const toast = (ctx && typeof ctx.toast === 'function') ? ctx.toast : null;
  const enabled = typeof (ctx && ctx.enabled) === 'boolean' ? ctx.enabled : true;
  const now = (ctx && typeof ctx.now === 'function') ? ctx.now : () => Date.now();
  const onAscend = (ctx && typeof ctx.onAscend === 'function') ? ctx.onAscend : null;

  // ---- Old-save safe default & sanitizer ----
  function ensure(p) {
    if (!p || typeof p !== 'object') return null;
    if (!p.skyline || typeof p.skyline !== 'object') {
      p.skyline = SKYLINE.newSkyline();
      return p.skyline;
    }
    const sk = p.skyline;
    sk.count = (Number.isInteger(sk.count) && sk.count >= 0) ? sk.count : 0;
    sk.relics = (Number.isInteger(sk.relics) && sk.relics >= 0) ? sk.relics : 0;
    const rawLife = (Number.isInteger(sk.lifetimeRelics) && sk.lifetimeRelics >= 0) ? sk.lifetimeRelics : 0;
    sk.lifetimeRelics = Math.max(rawLife, sk.relics);

    const cleanShop = {};
    if (sk.shop && typeof sk.shop === 'object' && !Array.isArray(sk.shop)) {
      for (let i = 0; i < SKYLINE.RELIC_IDS.length; i++) {
        const rid = SKYLINE.RELIC_IDS[i];
        const lvl = SKYLINE.relicLevel(sk.shop, rid);
        if (lvl > 0) cleanShop[rid] = lvl;
      }
    }
    sk.shop = cleanShop;
    return sk;
  }

  function effectivePrestige(p) {
    const padP = (p && p.padProto && Number.isFinite(Number(p.padProto.prestige)))
      ? Number(p.padProto.prestige)
      : 0;
    const ascP = (p && Number.isFinite(Number(p.asc))) ? Number(p.asc) : 0;
    return Math.max(padP, ascP);
  }

  function effectiveUnlockedFloors(p) {
    if (p && p.padProto && Number.isFinite(Number(p.padProto.unlockedFloors))) {
      return Number(p.padProto.unlockedFloors);
    }
    return (p && Number.isFinite(Number(p.floors))) ? Number(p.floors) : 0;
  }

  function incomeMult(p) {
    if (!enabled || !p || typeof p !== 'object' || !p.skyline) return 1;
    return SKYLINE.incomeMult(p.skyline.shop);
  }

  function relicEffects(p) {
    if (!enabled || !p || typeof p !== 'object' || !p.skyline) {
      return SKYLINE.relicEffects({});
    }
    return SKYLINE.relicEffects(p.skyline.shop);
  }

  function statePayload(s, extra) {
    const p = s && s.p ? s.p : null;
    const sk = ensure(p);
    const prestige = effectivePrestige(p);
    const unlockedFloors = effectiveUnlockedFloors(p);
    const canAscend = SKYLINE.canAscend(prestige, unlockedFloors);
    const pendingRelics = canAscend ? SKYLINE.relicsFor(prestige, unlockedFloors) : 0;
    const shop = sk ? sk.shop : {};
    const effects = SKYLINE.relicEffects(shop);

    const catalog = SKYLINE.RELICS.map((def) => {
      const level = SKYLINE.relicLevel(shop, def.id);
      const nextCost = SKYLINE.relicCost(def.id, level);
      return {
        id: def.id,
        name: def.name,
        icon: def.icon,
        desc: def.desc,
        level,
        maxLevel: def.maxLevel,
        nextCost,
        maxed: level >= def.maxLevel,
      };
    });

    return {
      t: 'skyline',
      enabled,
      count: sk ? sk.count : 0,
      relics: sk ? sk.relics : 0,
      lifetimeRelics: sk ? sk.lifetimeRelics : 0,
      shop: { ...shop },
      effects,
      incomeMult: effects.incomeMult,
      canAscend,
      pendingRelics,
      requirements: {
        minPrestige: SKYLINE.MIN_PRESTIGE,
        minFloors: SKYLINE.MIN_FLOORS,
        prestige,
        unlockedFloors,
      },
      catalog,
      ...(extra || {}),
    };
  }

  // ---- Server-Authoritative Message Handlers ----
  const handlers = {
    skylineState(s) {
      if (!enabled) return err(s, 'Skyline Ascension is disabled on this server.');
      if (!s || !s.p) return err(s, 'Not signed in.');
      ensure(s.p);
      send(s, statePayload(s));
    },

    skylineAscend(s, m) {
      if (!enabled) return err(s, 'Skyline Ascension is disabled on this server.');
      if (!s || !s.p) return err(s, 'Not signed in.');
      if (!m || m.confirm !== true) {
        return err(s, 'Confirm Skyline Ascension by passing confirm: true.');
      }

      const p = s.p;
      const sk = ensure(p);
      const prestige = effectivePrestige(p);
      const unlockedFloors = effectiveUnlockedFloors(p);

      if (!SKYLINE.canAscend(prestige, unlockedFloors)) {
        return err(
          s,
          `Skyline Ascension requires Prestige ${SKYLINE.MIN_PRESTIGE}+ and Floor ${SKYLINE.MIN_FLOORS}+ (you have P${prestige}, F${unlockedFloors}).`
        );
      }

      const earned = SKYLINE.relicsFor(prestige, unlockedFloors);
      sk.count += 1;
      sk.relics += earned;
      sk.lifetimeRelics += earned;

      const effects = SKYLINE.relicEffects(sk.shop);
      const tNow = now();

      // Reset p.padProto run floors, prestige, and cash while keeping Robots, Perk Cards,
      // R&D, Achievements, Prestige Shop (p.shop), Cosmetics, Blueprints, and Challenge completions.
      if (!p.padProto || typeof p.padProto !== 'object') {
        p.padProto = PADS.newProto(tNow);
      }
      const pr = p.padProto; PADS.linkWallet(p);
      const keepBlueprints = Array.isArray(pr.blueprints) ? pr.blueprints : [];
      const keepCompleted = (pr.challenge && Array.isArray(pr.challenge.completed))
        ? pr.challenge.completed.slice()
        : [];
      const keepBestFloors = (pr.challenge && pr.challenge.bestFloors && typeof pr.challenge.bestFloors === 'object')
        ? { ...pr.challenge.bestFloors }
        : {};

      pr.prestige = 0;
      pr.maxFloors = PADS.PRESTIGE_FLOORS;
      pr.cash = PADS.START_CASH;
      pr.earned = 0;
      pr.t = tNow;
      pr.prevOwned = {};
      pr.buyOrder = {};
      pr.floors = {};
      pr.archetype = null;
      pr.blueprints = keepBlueprints;
      pr.challenge = {
        active: null,
        startedAt: 0,
        completed: keepCompleted,
        bestFloors: keepBestFloors,
      };

      if (effects.blueprintMemory) {
        const skip = effects.startSkipFloors; // 3
        pr.autoBuild = true;
        pr.autoBuildOn = true;
        pr.skipFloors = skip;
        for (let fi = 0; fi < skip; fi++) {
          const fm = PADS.floorMeta(fi);
          const th = PADS.THEMES[fm.themeId];
          const allIds = th ? th.pads.map((pad) => pad.id) : [];
          pr.floors[fi] = { owned: allIds };
          pr.buyOrder[fi] = allIds.slice();
        }
        pr.floors[skip] = { owned: [] };
        pr.floor = skip;
        pr.unlockedFloors = skip + 1;
        pr.owned = pr.floors[skip].owned;
      } else {
        pr.autoBuild = false;
        pr.autoBuildOn = false;
        pr.skipFloors = 0;
        pr.floors[0] = { owned: [] };
        pr.floor = 0;
        pr.unlockedFloors = 1;
        pr.owned = pr.floors[0].owned;
      }

      // Sync unified wallet / top-level run fields without touching meta-progression (p.shop, robots, cards, rnd, ach, cosmetics).
      if (typeof p.cash === 'number') p.cash = PADS.START_CASH;
      if (typeof p.vault === 'number') p.vault = 0;
      if (typeof p.floors === 'number') p.floors = pr.unlockedFloors;

      if (onAscend) {
        onAscend(s, { earned, count: sk.count, relics: sk.relics });
      }
      if (toast) {
        toast(s, `🏙️ Skyline Ascension #${sk.count}! Earned +${earned} Relics!`, 'good');
      }
      send(s, statePayload(s, { action: 'ascend', earned }));
    },

    skylineBuy(s, m) {
      if (!enabled) return err(s, 'Skyline Ascension is disabled on this server.');
      if (!s || !s.p) return err(s, 'Not signed in.');
      const id = (m && typeof m.id === 'string') ? m.id.trim() : '';
      const def = SKYLINE.relicById(id);
      if (!def) return err(s, 'Unknown Skyline relic.');

      const sk = ensure(s.p);
      const curLvl = SKYLINE.relicLevel(sk.shop, id);
      if (curLvl >= def.maxLevel) {
        return err(s, `${def.name} is already at max level (${def.maxLevel}/${def.maxLevel}).`);
      }

      const cost = SKYLINE.relicCost(id, curLvl);
      if (sk.relics < cost) {
        return err(s, `Need ${cost} Relics for ${def.name} (you have ${sk.relics}).`);
      }

      sk.relics -= cost;
      sk.shop[id] = curLvl + 1;

      if (id === 'relic_showcase' && Array.isArray(s.p.cosmetics)) {
        if (!s.p.cosmetics.includes('skyline_crown')) s.p.cosmetics.push('skyline_crown');
      }

      if (toast) {
        toast(s, `${def.icon} Upgraded ${def.name} to Lv.${curLvl + 1}/${def.maxLevel}!`, 'good');
      }
      send(s, statePayload(s, { action: 'buy', id, level: curLvl + 1, cost }));
    },
  };

  return {
    enabled,
    ensure,
    incomeMult,
    relicEffects,
    statePayload,
    handlers,
  };
};
