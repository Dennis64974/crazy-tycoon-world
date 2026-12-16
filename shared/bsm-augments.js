// 🎯 BASEMENT TIME-WARPERS DEPTH: GUN AUGMENTS, ORBITAL STRIKE & AUTO-TURRET
// Shared pure data & math (UMD global BSM_AUG; R52, R53, B43).
// - 6 behavior-changing gun augments unlocked with deep-Basement Tactical Cores
// - Chargeable Orbital Tactical Strike (25 kills -> 100%, 45s cooldown, 60% normal / 25% boss AoE)
// - Seamless Active <-> Idle Deployable Auto-Turret (5 upgrade tiers; active play keeps +50% bonus)
(function (root) {
  'use strict';

  const MAX_EQUIPPED = 2;

  // 6 Behavior-Changing Gun Augments unlocked with Tactical Cores.
  const AUGMENTS = {
    pierce: {
      id: 'pierce',
      name: 'Piercing Rounds',
      icon: '🎯',
      cost: 2,
      desc: 'Shots pass through +2 enemies.',
      effect: { pierce: 2 },
    },
    ricochet: {
      id: 'ricochet',
      name: 'Ricochet Core',
      icon: '⚡',
      cost: 3,
      desc: 'Shots bounce to 1 nearby target for 65% dmg.',
      effect: { ricochet: 1, ricochetDmg: 0.65, ricochetRange: 5 },
    },
    chain: {
      id: 'chain',
      name: 'Chain Arc',
      icon: '🌩️',
      cost: 4,
      desc: 'Kills arc lightning to 2 nearby enemies for 50% dmg.',
      effect: { chainTargets: 2, chainDmg: 0.5, chainRange: 4.5 },
    },
    homing: {
      id: 'homing',
      name: 'Micro-Homing',
      icon: '🚀',
      cost: 4,
      desc: 'Projectiles curve toward nearest enemy within 3 m.',
      effect: { homingRadius: 3 },
    },
    cryo: {
      id: 'cryo',
      name: 'Cryo Slow',
      icon: '❄️',
      cost: 3,
      desc: 'Hits slow enemies by 35% for 2.5 s.',
      effect: { slowPct: 0.35, slowMs: 2500 },
    },
    splash: {
      id: 'splash',
      name: 'Thermal Splash',
      icon: '💥',
      cost: 5,
      desc: 'Hits deal 40% AoE damage in 2.2 m radius.',
      effect: { splashPct: 0.4, splashRadius: 2.2 },
    },
  };

  const AUGMENT_IDS = Object.keys(AUGMENTS);
  const AUGMENT_LIST = AUGMENT_IDS.map((id) => AUGMENTS[id]);

  // Chargeable Orbital Tactical Strike.
  const STRIKE = {
    name: 'Orbital Tactical Strike',
    icon: '🛰️',
    killsToCharge: 25,
    cooldownMs: 45000,
    normalDmgPct: 0.6,
    bossDmgPct: 0.25,
  };

  // Seamless Active <-> Idle Deployable Auto-Turret (R53).
  // Fires automatically at nearest Basement enemy while active aiming & headshots keep a +50% bonus.
  const TURRET = {
    name: 'Deployable Auto-Turret',
    icon: '🤖',
    maxTier: 5,
    activeBonusPct: 0.5,
    activeBonusMult: 1.5,
    tiers: [
      { tier: 1, name: 'Scrap Sentry Mk I',        scrapCost: 250,   coreCost: 0, fireRate: 1.2, dmgMult: 0.30, range: 12 },
      { tier: 2, name: 'Twin-Barrel Turret Mk II', scrapCost: 1200,  coreCost: 1, fireRate: 1.8, dmgMult: 0.42, range: 14 },
      { tier: 3, name: 'Rail Sentry Mk III',       scrapCost: 5000,  coreCost: 2, fireRate: 2.4, dmgMult: 0.55, range: 16 },
      { tier: 4, name: 'Plasma Turret Mk IV',      scrapCost: 18000, coreCost: 4, fireRate: 3.0, dmgMult: 0.70, range: 18 },
      { tier: 5, name: 'Orbital Aegis Turret Mk V',scrapCost: 60000, coreCost: 8, fireRate: 3.8, dmgMult: 0.88, range: 22 },
    ],
  };

  function augmentById(id) {
    return (typeof id === 'string' && Object.prototype.hasOwnProperty.call(AUGMENTS, id))
      ? AUGMENTS[id]
      : null;
  }

  function turretTierInfo(tier) {
    const t = Number(tier);
    if (!Number.isInteger(t) || t < 1 || t > TURRET.maxTier) return null;
    return TURRET.tiers[t - 1];
  }

  function newBsmAug() {
    return {
      cores: 0,
      owned: [],
      equipped: [],
      strikeCharge: 0,
      strikeKills: 0,
      strikeLastAt: 0,
      turretTier: 0,
      turretOn: false,
    };
  }

  // Computes combined combat effect flags/stats for currently equipped (and owned) augments.
  function activeAugEffects(aug) {
    const out = {
      pierce: 0,
      ricochet: 0,
      ricochetDmg: 0,
      ricochetRange: 0,
      chainTargets: 0,
      chainDmg: 0,
      chainRange: 0,
      homingRadius: 0,
      slowPct: 0,
      slowMs: 0,
      splashPct: 0,
      splashRadius: 0,
      activeIds: [],
    };
    if (!aug || typeof aug !== 'object') return out;

    const ownedSet = new Set(Array.isArray(aug.owned) ? aug.owned : []);
    const eq = Array.isArray(aug.equipped) ? aug.equipped : [];
    const seen = new Set();

    for (let i = 0; i < eq.length && out.activeIds.length < MAX_EQUIPPED; i++) {
      const id = eq[i];
      if (typeof id !== 'string' || seen.has(id) || !ownedSet.has(id)) continue;
      const def = augmentById(id);
      if (!def) continue;
      seen.add(id);
      out.activeIds.push(id);

      const e = def.effect;
      if (e.pierce) out.pierce += e.pierce;
      if (e.ricochet) {
        out.ricochet += e.ricochet;
        out.ricochetDmg = Math.max(out.ricochetDmg, e.ricochetDmg || 0);
        out.ricochetRange = Math.max(out.ricochetRange, e.ricochetRange || 0);
      }
      if (e.chainTargets) {
        out.chainTargets += e.chainTargets;
        out.chainDmg = Math.max(out.chainDmg, e.chainDmg || 0);
        out.chainRange = Math.max(out.chainRange, e.chainRange || 0);
      }
      if (e.homingRadius) out.homingRadius = Math.max(out.homingRadius, e.homingRadius);
      if (e.slowPct) {
        out.slowPct = Math.max(out.slowPct, e.slowPct);
        out.slowMs = Math.max(out.slowMs, e.slowMs || 0);
      }
      if (e.splashPct) {
        out.splashPct = Math.max(out.splashPct, e.splashPct);
        out.splashRadius = Math.max(out.splashRadius, e.splashRadius || 0);
      }
    }

    return out;
  }

  // Returns Auto-Turret DPS based on turret tier, toggle state, and current gun damage.
  function turretDps(aug, gunDmg) {
    if (!aug || typeof aug !== 'object' || !aug.turretOn) return 0;
    const dmg = Number(gunDmg);
    if (!Number.isFinite(dmg) || dmg <= 0) return 0;
    const info = turretTierInfo(aug.turretTier);
    if (!info) return 0;
    return Math.round(dmg * info.dmgMult * info.fireRate * 100) / 100;
  }

  function strikeCooldownLeft(aug, now) {
    if (!aug || typeof aug !== 'object') return 0;
    const last = Number(aug.strikeLastAt) || 0;
    if (last <= 0) return 0;
    const tNow = (typeof now === 'number' && Number.isFinite(now)) ? now : Date.now();
    return Math.max(0, STRIKE.cooldownMs - (tNow - last));
  }

  // True when Orbital Tactical Strike has 100% charge and cooldown has elapsed.
  function strikeReady(aug, now) {
    if (!aug || typeof aug !== 'object') return false;
    const charge = Number(aug.strikeCharge) || 0;
    if (charge < 100) return false;
    return strikeCooldownLeft(aug, now) <= 0;
  }

  // Tactical Cores dropped by a Basement boss at floor `depth`.
  // Scales smoothly with Basement depth (B10 -> 2, B20 -> 3, B50 -> 6, B100 -> 11).
  function bossCoreDrop(depth) {
    const d = Number(depth);
    if (!Number.isFinite(d) || d < 1) return 0;
    return Math.max(1, 1 + Math.floor(d / 10));
  }

  const BSM_AUG = {
    MAX_EQUIPPED,
    AUGMENTS,
    AUGMENT_IDS,
    AUGMENT_LIST,
    STRIKE,
    TURRET,
    augmentById,
    turretTierInfo,
    newBsmAug,
    activeAugEffects,
    turretDps,
    strikeCooldownLeft,
    strikeReady,
    bossCoreDrop,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = BSM_AUG;
  else root.BSM_AUG = BSM_AUG;
})(typeof globalThis !== 'undefined' ? globalThis : window);
