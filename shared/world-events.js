// ☄️ SERVER-WIDE ROTATING LIVE HYPE EVENTS & COLLECTIVE SERVER GOALS
// Shared by server and client (UMD global WORLD_EVENTS).
// Deterministic 20-minute cycle: 8 min active hype event + 12 min live countdown to next event.
(function (root) {
  'use strict';

  // ---------------- Constants ----------------
  const CYCLE_MS = 20 * 60 * 1000;               // 20 minutes total cycle
  const EVENT_DURATION_MS = 8 * 60 * 1000;       // 8 minutes active hype
  const COOLDOWN_DURATION_MS = CYCLE_MS - EVENT_DURATION_MS; // 12 minutes countdown
  const COLLECT_COOLDOWN_MS = 12 * 1000;         // 12 seconds per Starfall Crystal / event collect
  const COLLECT_POINTS = 5;                      // +5 community hype points per collect
  const COMMUNITY_GOAL = 100;                    // 100 community points unlocks Server Bonus Chest

  const NEUTRAL_MODS = Object.freeze({
    incomeMult: 1,
    xpMult: 1,
    mutLuckMult: 1,
    robotRareMult: 1,
    conveyorCostMult: 1,
  });

  // ---------------- 8 Rotating Server-Wide Hype Events ----------------
  const LIST = Object.freeze([
    Object.freeze({
      id: 'meteor_shower',
      name: '☄️ Capital Meteor Shower',
      icon: '☄️',
      color: '#f97316',
      shortDesc: '×1.5 global income + collectible Starfall Crystals in the Capital Hub every 12s for cash & Dust!',
      collectible: true,
      mods: Object.freeze({
        incomeMult: 1.5,
        xpMult: 1,
        mutLuckMult: 1,
        robotRareMult: 1,
        conveyorCostMult: 1,
      }),
    }),
    Object.freeze({
      id: 'prismatic_rush',
      name: '🌈 Prismatic Mutation Rush',
      icon: '🌈',
      color: '#e879f9',
      shortDesc: '×3 ore mutation odds + ×1.4 global income across every tower!',
      collectible: false,
      mods: Object.freeze({
        incomeMult: 1.4,
        xpMult: 1,
        mutLuckMult: 3,
        robotRareMult: 1,
        conveyorCostMult: 1,
      }),
    }),
    Object.freeze({
      id: 'mythic_surge',
      name: '🤖 Mythic Conveyor Surge',
      icon: '🤖',
      color: '#38bdf8',
      shortDesc: '×3 Rare/Epic/Legendary/Mythic odds on the Capital Global Robot Conveyor + 15% conveyor discount!',
      collectible: false,
      mods: Object.freeze({
        incomeMult: 1,
        xpMult: 1,
        mutLuckMult: 1,
        robotRareMult: 3,
        conveyorCostMult: 0.85,
      }),
    }),
    Object.freeze({
      id: 'golden_hour',
      name: '👑 Golden Vault Hour',
      icon: '👑',
      color: '#facc15',
      shortDesc: '×2.0 global tower income + ×2 Mastery XP for every online player!',
      collectible: false,
      mods: Object.freeze({
        incomeMult: 2.0,
        xpMult: 2,
        mutLuckMult: 1,
        robotRareMult: 1,
        conveyorCostMult: 1,
      }),
    }),
    Object.freeze({
      id: 'magma_surge',
      name: '🌋 Magma Surge',
      icon: '🌋',
      color: '#ef4444',
      shortDesc: '×1.75 global tower income + ×1.5 Mastery XP as molten energy supercharges every floor!',
      collectible: false,
      mods: Object.freeze({
        incomeMult: 1.75,
        xpMult: 1.5,
        mutLuckMult: 1,
        robotRareMult: 1,
        conveyorCostMult: 1,
      }),
    }),
    Object.freeze({
      id: 'turbo_fever',
      name: '⚡ Turbo Fever Hour',
      icon: '⚡',
      color: '#22d3ee',
      shortDesc: '×1.6 global tower income + ×2.0 Mastery XP across the entire server!',
      collectible: false,
      mods: Object.freeze({
        incomeMult: 1.6,
        xpMult: 2.0,
        mutLuckMult: 1,
        robotRareMult: 1,
        conveyorCostMult: 1,
      }),
    }),
    Object.freeze({
      id: 'crate_rain',
      name: '🎁 Crate Key Rain',
      icon: '🎁',
      color: '#a855f7',
      shortDesc: '×1.35 global income + collectible Key Caches in the Capital Hub every 12s for bonus cash, Dust & Keys!',
      collectible: true,
      mods: Object.freeze({
        incomeMult: 1.35,
        xpMult: 1,
        mutLuckMult: 1,
        robotRareMult: 1,
        conveyorCostMult: 1,
      }),
    }),
    Object.freeze({
      id: 'cosmic_overdrive',
      name: '🌌 Cosmic Overdrive',
      icon: '🌌',
      color: '#f472b6',
      shortDesc: '×2.25 global tower income + ×2.0 Mastery XP + ×2.0 ore mutation luck for everyone!',
      collectible: false,
      mods: Object.freeze({
        incomeMult: 2.25,
        xpMult: 2.0,
        mutLuckMult: 2.0,
        robotRareMult: 1,
        conveyorCostMult: 1,
      }),
    }),
  ]);

  const BY_ID = Object.freeze(
    LIST.reduce((acc, ev) => {
      acc[ev.id] = ev;
      return acc;
    }, {})
  );

  const IDS = Object.freeze(LIST.map((ev) => ev.id));

  // ---------------- Helpers ----------------
  function safeNow(nowMs) {
    if (typeof nowMs === 'number' && Number.isFinite(nowMs) && nowMs >= 0) {
      return Math.floor(nowMs);
    }
    return Date.now();
  }

  function byId(id) {
    return (typeof id === 'string' && BY_ID[id]) ? BY_ID[id] : null;
  }

  // Deterministic 20-minute cycle window calculator.
  // First 8 minutes of each cycle: active hype event.
  // Remaining 12 minutes of each cycle: live countdown to next event.
  function currentWindow(nowMs) {
    const tNow = safeNow(nowMs);
    const cycleIndex = Math.floor(tNow / CYCLE_MS);
    const cycleStart = cycleIndex * CYCLE_MS;
    const elapsed = tNow - cycleStart;
    const active = elapsed < EVENT_DURATION_MS;

    const eventIndex = ((cycleIndex % LIST.length) + LIST.length) % LIST.length;
    const nextIndex = (eventIndex + 1) % LIST.length;
    const cycleEvent = LIST[eventIndex];
    const nextEvent = LIST[nextIndex];

    const endsAt = cycleStart + EVENT_DURATION_MS;
    const nextStartsAt = (cycleIndex + 1) * CYCLE_MS;
    const endsInMs = active ? Math.max(0, endsAt - tNow) : 0;
    const nextInMs = Math.max(0, nextStartsAt - tNow);
    const windowId = `we_${cycleIndex}_${cycleEvent.id}`;

    return {
      windowId,
      cycleIndex,
      cycleStart,
      elapsed,
      active,
      event: active ? cycleEvent : null,
      cycleEvent,
      nextEvent,
      endsAt,
      endsInMs,
      nextStartsAt,
      nextInMs,
      goal: COMMUNITY_GOAL,
    };
  }

  // Pure modifier snapshot for economy / conveyor / mutation / XP hooks.
  function activeModifiers(nowMs) {
    const win = currentWindow(nowMs);
    const m = (win.active && win.event) ? win.event.mods : NEUTRAL_MODS;
    return {
      active: win.active,
      windowId: win.windowId,
      event: win.event,
      endsInMs: win.endsInMs,
      nextInMs: win.nextInMs,
      nextEvent: win.nextEvent,
      incomeMult: m.incomeMult,
      xpMult: m.xpMult,
      mutLuckMult: m.mutLuckMult,
      robotRareMult: m.robotRareMult,
      conveyorCostMult: m.conveyorCostMult,
    };
  }

  // Scaled rewards for Starfall Crystal / active event collect and Server Bonus Chest.
  function collectReward(eventId, incomeRate) {
    const rate = (typeof incomeRate === 'number' && Number.isFinite(incomeRate) && incomeRate > 0) ? incomeRate : 0;
    const isMeteor = eventId === 'meteor_shower';
    const isCrateRain = eventId === 'crate_rain';
    const baseCash = isMeteor ? 400 : (isCrateRain ? 350 : 250);
    const cash = Math.max(baseCash, Math.round(rate * (isMeteor ? 18 : (isCrateRain ? 15 : 12))));
    const dust = isMeteor ? 20 : (isCrateRain ? 25 : 12);
    if (isCrateRain) return { cash, dust, keys: { common: 1 } };
    return { cash, dust };
  }

  function bonusChestReward(incomeRate) {
    const rate = (typeof incomeRate === 'number' && Number.isFinite(incomeRate) && incomeRate > 0) ? incomeRate : 0;
    const cash = Math.max(2500, Math.round(rate * 60));
    return {
      cash,
      dust: 75,
      keys: { rare: 1 },
    };
  }

  const WORLD_EVENTS = {
    CYCLE_MS,
    EVENT_DURATION_MS,
    COOLDOWN_DURATION_MS,
    COLLECT_COOLDOWN_MS,
    COLLECT_POINTS,
    COMMUNITY_GOAL,
    NEUTRAL_MODS,
    LIST,
    IDS,
    BY_ID,
    byId,
    currentWindow,
    activeModifiers,
    collectReward,
    bonusChestReward,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = WORLD_EVENTS;
  else root.WORLD_EVENTS = WORLD_EVENTS;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this));
