// 🏭 TOWER PAD REWORK — server side (Phase 1 + Phase 2 behind PADS_PROTO=1).
// Pattern matches purr-server.js: makePads(ctx) -> { enabled, ensure, leave, handlers }.
// Server-authoritative: validates switch, ownership of private prototype floor, pad existence,
// not already owned, prerequisites, cash, distance (~2.6 m), and unlocked floor bounds.
// Income settles by elapsed time across ALL built floors (no per-tick loop per player).
const PADS = require('./shared/pads.js');
const CHALLENGES = require('./shared/challenges.js');

module.exports = function makePads(ctx) {
  const { send, err, toast, meState } = ctx;
  const getRobotMult = typeof ctx.getRobotMult === 'function' ? ctx.getRobotMult : () => 1;
  const onFloorsChanged = typeof ctx.onFloorsChanged === 'function' ? ctx.onFloorsChanged : null;
  const gotoRealFloor = typeof ctx.gotoRealFloor === 'function' ? ctx.gotoRealFloor : null;
  const enabled = process.env.PADS_PROTO !== '0';
  const now = () => Date.now();
  const R = PADS.ROOM;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const isActive = (s) => !!(s && (s.inPads || s.inPadsTower));

  function syncRealTowerFloors(s) {
    if (!s || !s.p || !s.p.padProto || !onFloorsChanged) return;
    const pr = s.p.padProto;
    if (pr.unlockedFloors > (s.p.floors || 1)) {
      s.p.floors = pr.unlockedFloors;
      onFloorsChanged(s);
    }
  }

  function multFor(p) {
    return (themeId) => {
      const pr = p && p.padProto;
      const ch = pr && pr.challenge;
      const activeCh = ch && ch.active;
      const rawRobot = activeCh === 'no_boosts' ? 1 : Number(getRobotMult(p, themeId));
      const base = Number.isFinite(rawRobot) && rawRobot > 0 ? rawRobot : 1;
      const arch = PADS.archetypeMods(pr && pr.archetype);
      const chBon = CHALLENGES.completedBonuses(ch && ch.completed);
      const halfSpeedMult = activeCh === 'half_speed' ? 0.5 : 1;
      return base * arch.speedMult * arch.valueMult * chBon.valueMult * chBon.speedMult * halfSpeedMult;
    };
  }

  // FUN-C Floor Focus: remember which floor this player stands on (drives Overdrive). Not saved (non-enumerable),
  // so offline players and server restarts never keep Overdrive on. Settles first so the change applies from now.
  function markHere(s) {
    const pr = s && s.p && s.p.padProto;
    if (!pr) return;
    const h = (s.inPads || s.inPadsTower) ? pr.floor : -1;
    if (pr._here === h) return;
    PADS.settle(pr, now(), multFor(s.p));
    Object.defineProperty(pr, '_here', { value: h, writable: true, configurable: true, enumerable: false });
  }

  function effectivePadCost(s, pr, pad, floorIdx) {
    const trait = PADS.floorTrait(floorIdx, (pr && pr.traitSeed) || 0);
    const base = PADS.padCost(pad, floorIdx, trait);
    const rawExt = typeof ctx.getCostMult === 'function' ? Number(ctx.getCostMult(s.p)) : 1;
    const extCost = Number.isFinite(rawExt) && rawExt > 0 ? rawExt : 1;
    const arch = PADS.archetypeMods(pr && pr.archetype);
    const ch = pr && pr.challenge;
    const chBon = CHALLENGES.completedBonuses(ch && ch.completed);
    const fl = (pr && pr.floors && pr.floors[floorIdx]) || { owned: [] };
    const inflMult = (ch && ch.active === 'inflation') ? Math.pow(1.12, (fl.owned || []).length) : 1;
    return Math.max(1, Math.round(base * extCost * arch.costMult * chBon.costMult * inflMult));
  }

  function recordBuyOrder(pr, floorIdx, padId) {
    if (!pr.buyOrder || typeof pr.buyOrder !== 'object' || Array.isArray(pr.buyOrder)) pr.buyOrder = {};
    if (!Array.isArray(pr.buyOrder[floorIdx])) pr.buyOrder[floorIdx] = [];
    if (!pr.buyOrder[floorIdx].includes(padId)) pr.buyOrder[floorIdx].push(padId);
  }

  // FUN-H: the first CHOICE pad you walk onto decides how the floor works. Auto-Build repeats last run's way, never invents one.
  function setWayFromPad(s, pr, fi, pad, themeId, auto) {
    const fl = pr.floors[fi], k = PADS.wayOfPad(pad, themeId);
    if (!k || !fl || fl.way) return;
    const w = auto ? (pr.prevWays && pr.prevWays[fi]) : k;
    if (!w) return;
    fl.way = w;
    const W = PADS.WAYS[themeId][w];
    if (toast && !auto) toast(s, `${W.icon} ${W.name}! ${W.short}. Switch any time on the Floor card.`, 'good');
  }

  // 1 min of tower income (R&D Turbo Elevator: half) to change a floor's focus or way.
  function refocusCost(s, pr, gm) {
    const half = typeof ctx.getRefocusMult === 'function' ? Number(ctx.getRefocusMult(s.p)) || 1 : 1;
    return Math.max(100, Math.round(PADS.totalIncome(pr, gm) * PADS.REFOCUS_SECONDS * half));
  }

  function checkChallengeCompletion(s, pr) {
    if (!pr || !pr.challenge || !pr.challenge.active) return null;
    const cid = pr.challenge.active;
    const def = CHALLENGES.BY_ID[cid];
    if (!def) {
      pr.challenge.active = null;
      return null;
    }
    if (!pr.challenge.bestFloors || typeof pr.challenge.bestFloors !== 'object') pr.challenge.bestFloors = {};
    pr.challenge.bestFloors[cid] = Math.max(Number(pr.challenge.bestFloors[cid]) || 0, pr.unlockedFloors || 1);
    if (!CHALLENGES.isComplete(pr.challenge, pr.unlockedFloors)) return null;
    if (!Array.isArray(pr.challenge.completed)) pr.challenge.completed = [];
    if (!pr.challenge.completed.includes(cid)) pr.challenge.completed.push(cid);
    pr.challenge.active = null;
    pr.challenge.startedAt = 0;
    if (toast) {
      toast(s, `🏆 Challenge Complete: ${def.icon} ${def.name}! Permanent reward: ${def.rewardText}`, 'good');
    }
    return cid;
  }

  function sanitizeOwned(arr, themeId) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    return arr.filter((id) => typeof id === 'string' && PADS.padById(id, themeId) && !seen.has(id) && seen.add(id));
  }

  // Old-save & Phase 1 save safe default:
  // - Players without p.padProto get a fresh multi-floor state.
  // - Phase 1 saves (with pr.owned and no pr.floors) auto-migrate into floors[0].owned!
  function ensure(p) {
    if (!p) return;
    if (!p.padProto || typeof p.padProto !== 'object') {
      p.padProto = PADS.newProto(now());
    }
    const pr = p.padProto; PADS.linkWallet(p);
    if (typeof pr.cash !== 'number' || !Number.isFinite(pr.cash) || pr.cash < 0) pr.cash = PADS.START_CASH;
    if (typeof pr.earned !== 'number' || !Number.isFinite(pr.earned) || pr.earned < 0) pr.earned = 0;
    if (typeof pr.t !== 'number' || !Number.isFinite(pr.t)) pr.t = now();

    // Auto-migrate Phase 1 single-floor save into floors[0]
    if (!pr.floors || typeof pr.floors !== 'object' || Array.isArray(pr.floors)) {
      const legacyOwned = Array.isArray(pr.owned) ? pr.owned.slice() : [];
      pr.floors = { 0: { owned: legacyOwned } };
    }
    if (!pr.floors[0] || typeof pr.floors[0] !== 'object') {
      pr.floors[0] = { owned: Array.isArray(pr.owned) ? pr.owned.slice() : [] };
    }

    // Sanitize all stored floors & compute highest unlocked floor
    let minUnlocked = 1;
    for (const key of Object.keys(pr.floors)) {
      const fi = Number(key);
      if (!Number.isInteger(fi) || fi < 0) { delete pr.floors[key]; continue; }
      const meta = PADS.floorMeta(fi);
      const fl = pr.floors[key];
      const owned = sanitizeOwned(fl && fl.owned, meta.themeId);
      pr.floors[fi] = (fl && PADS.FOCUS[fl.focus]) ? { owned, focus: fl.focus } : { owned };   // FUN-C keep Floor Focus
      if (fl && (fl.way === 'a' || fl.way === 'b')) pr.floors[fi].way = fl.way;   // FUN-H keep the theme's way
      if (fi + 1 > minUnlocked) minUnlocked = fi + 1;
      if (owned.includes(PADS.setpieceId(meta.themeId)) && fi + 2 > minUnlocked) {
        minUnlocked = fi + 2;
      }
    }

    if (typeof pr.unlockedFloors !== 'number' || !Number.isInteger(pr.unlockedFloors) || pr.unlockedFloors < minUnlocked) {
      pr.unlockedFloors = minUnlocked;
    }

    // Phase 5: Prestige (+50 Floors) & Auto-Build safe defaults
    if (typeof pr.prestige !== 'number' || !Number.isInteger(pr.prestige) || pr.prestige < 0) pr.prestige = 0;
    if (typeof pr.traitSeed !== 'number' || !Number.isInteger(pr.traitSeed) || pr.traitSeed < 0) pr.traitSeed = pr.prestige;
    const minMaxFloors = PADS.PRESTIGE_FLOORS * (pr.prestige + 1);
    if (typeof pr.maxFloors !== 'number' || !Number.isInteger(pr.maxFloors) || pr.maxFloors < minMaxFloors) {
      pr.maxFloors = minMaxFloors;
    }
    pr.autoBuild = !!pr.autoBuild;
    pr.autoBuildOn = pr.autoBuild ? !!pr.autoBuildOn : false;
    const unlocks = PADS.prestigeUnlocks(pr.prestige);
    pr.skipFloors = (typeof pr.skipFloors === 'number' && Number.isInteger(pr.skipFloors))
      ? clamp(pr.skipFloors, 0, unlocks.floorSkipMax)
      : 0;
    if (!pr.prevOwned || typeof pr.prevOwned !== 'object' || Array.isArray(pr.prevOwned)) {
      pr.prevOwned = {};
    } else {
      for (const key of Object.keys(pr.prevOwned)) {
        const fi = Number(key);
        if (!Number.isInteger(fi) || fi < 0) { delete pr.prevOwned[key]; continue; }
        const meta = PADS.floorMeta(fi);
        pr.prevOwned[fi] = sanitizeOwned(pr.prevOwned[key], meta.themeId);
        if (String(fi) !== key) delete pr.prevOwned[key];
      }
    }

    // FUN-H: ways picked before the last prestige (used again by Auto-Build, skipped and kept floors)
    if (!pr.prevWays || typeof pr.prevWays !== 'object' || Array.isArray(pr.prevWays)) pr.prevWays = {};
    for (const key of Object.keys(pr.prevWays)) if (!/^\d+$/.test(key) || (pr.prevWays[key] !== 'a' && pr.prevWays[key] !== 'b')) delete pr.prevWays[key];

    if (typeof pr.floor !== 'number' || !Number.isInteger(pr.floor)) pr.floor = 0;
    pr.floor = clamp(pr.floor, 0, pr.unlockedFloors - 1);

    if (!pr.floors[pr.floor]) pr.floors[pr.floor] = { owned: [] };

    // Keep convenience mirrors synced to active floor
    const activeMeta = PADS.floorMeta(pr.floor);
    pr.theme = activeMeta.themeId;
    pr.owned = pr.floors[pr.floor].owned;
    pr.complete = pr.owned.includes(PADS.setpieceId(activeMeta.themeId));

    // B19 & B21: Mutation stats & Lobby Trophy Case safe defaults
    if (!pr.mutStats || typeof pr.mutStats !== 'object') {
      pr.mutStats = { frozen: 0, molten: 0, prismatic: 0, combos: 0, bestMult: 1, totalMutated: 0 };
    } else {
      const ms = pr.mutStats;
      ms.frozen = Math.max(0, Math.floor(Number(ms.frozen) || 0));
      ms.molten = Math.max(0, Math.floor(Number(ms.molten) || 0));
      ms.prismatic = Math.max(0, Math.floor(Number(ms.prismatic) || 0));
      ms.combos = Math.max(0, Math.floor(Number(ms.combos) || 0));
      ms.totalMutated = Math.max(0, Math.floor(Number(ms.totalMutated) || 0));
      ms.bestMult = (typeof ms.bestMult === 'number' && Number.isFinite(ms.bestMult) && ms.bestMult >= 1)
        ? Math.min(PADS.MUTATION_CAP, Math.round(ms.bestMult * 100) / 100) : 1;
    }
    if (pr.trophy && typeof pr.trophy === 'object') {
      const tr = pr.trophy;
      const validMuts = Array.isArray(tr.mutations)
        ? [...new Set(tr.mutations.filter((id) => typeof id === 'string' && PADS.MUTATION_BY_ID[id]))]
        : [];
      if (!validMuts.length) {
        pr.trophy = null;
      } else {
        pr.trophy = {
          themeId: PADS.THEMES[tr.themeId] ? tr.themeId : 'foundry',
          mutations: validMuts,
          mult: Math.min(PADS.MUTATION_CAP, Math.max(1, Math.round((Number(tr.mult) || 1) * 100) / 100)),
          value: Math.max(0, Math.round((Number(tr.value) || 0) * 100) / 100),
          floor: Math.max(0, Math.floor(Number(tr.floor) || 0)),
          at: Number.isFinite(Number(tr.at)) ? Number(tr.at) : now(),
          pinned: !!tr.pinned,
        };
      }
    } else {
      pr.trophy = null;
    }

    // B6/B7/B8/B17: Prestige Depth safe defaults (challenge, archetype, blueprints, buyOrder)
    if (!pr.challenge || typeof pr.challenge !== 'object') {
      pr.challenge = CHALLENGES.newChallenge();
    } else {
      const ch = pr.challenge;
      ch.active = (typeof ch.active === 'string' && CHALLENGES.BY_ID[ch.active]) ? ch.active : null;
      const seenCh = new Set();
      ch.completed = Array.isArray(ch.completed)
        ? ch.completed.filter((id) => typeof id === 'string' && CHALLENGES.BY_ID[id] && !seenCh.has(id) && seenCh.add(id))
        : [];
      ch.startedAt = Number.isFinite(Number(ch.startedAt)) ? Number(ch.startedAt) : 0;
      if (!ch.bestFloors || typeof ch.bestFloors !== 'object' || Array.isArray(ch.bestFloors)) {
        ch.bestFloors = {};
      }
    }
    pr.archetype = (typeof pr.archetype === 'string' && PADS.ARCHETYPES[pr.archetype]) ? pr.archetype : null;
    if (!Array.isArray(pr.blueprints)) {
      pr.blueprints = [];
    } else {
      const cleanBps = [];
      for (let i = 0; i < pr.blueprints.length && cleanBps.length < PADS.BLUEPRINT_MAX; i++) {
        const bp = pr.blueprints[i];
        if (!bp || typeof bp !== 'object' || !PADS.THEMES[bp.theme]) continue;
        const order = sanitizeOwned(bp.order, bp.theme);
        if (!order.length) continue;
        const name = (typeof bp.name === 'string' && bp.name.trim() ? bp.name.trim() : `${PADS.THEMES[bp.theme].name} Plan`).slice(0, 32);
        const id = typeof bp.id === 'string' && bp.id ? bp.id : `bp_${i}_${bp.theme}`;
        cleanBps.push({
          id,
          name,
          theme: bp.theme,
          order,
          code: PADS.encodeBlueprint({ name, theme: bp.theme, order }),
          createdAt: Number.isFinite(Number(bp.createdAt)) ? Number(bp.createdAt) : now(),
        });
      }
      pr.blueprints = cleanBps;
    }
    if (!pr.buyOrder || typeof pr.buyOrder !== 'object' || Array.isArray(pr.buyOrder)) {
      pr.buyOrder = {};
    } else {
      for (const key of Object.keys(pr.buyOrder)) {
        const fi = Number(key);
        if (!Number.isInteger(fi) || fi < 0) { delete pr.buyOrder[key]; continue; }
        const meta = PADS.floorMeta(fi);
        pr.buyOrder[fi] = sanitizeOwned(pr.buyOrder[key], meta.themeId);
        if (String(fi) !== key) delete pr.buyOrder[key];
      }
    }
  }

  function detectBreakpointHit(prevBp, nextBp) {
    if (!prevBp || !nextBp) return null;
    if (!prevBp.mastered && nextBp.mastered) return 'mastered';
    if (!prevBp.lineDone && nextBp.lineDone) return 'line';
    if (!prevBp.decorDone && nextBp.decorDone) return 'decor';
    return null;
  }

  function buildFloorSummaries(p, pr) {
    const gm = multFor(p);
    const pMult = PADS.prestigeMult(pr.prestige || 0);
    const tSeed = pr.traitSeed || 0;
    const list = [];
    for (let fi = 0; fi < pr.unlockedFloors; fi++) {
      const meta = PADS.floorMeta(fi);
      const th = PADS.THEMES[meta.themeId];
      const fl = pr.floors[fi] || { owned: [] };
      const owned = fl.owned || [];
      const complete = owned.includes(PADS.setpieceId(meta.themeId));
      const trait = PADS.floorTrait(fi, tSeed);
      const inc = PADS.income(owned, meta.themeId, fi, gm(meta.themeId) * pMult, trait) * PADS.focusMult(pr, fi);
      list.push({
        focus: PADS.focusOf(pr, fi),
        way: PADS.wayOf(pr, fi),
        focusReady: PADS.focusReady(owned, meta.themeId),
        floor: fi,
        themeId: meta.themeId,
        icon: th.icon,
        name: th.name,
        tier: meta.tier,
        label: meta.label,
        ownedCount: owned.length,
        padCount: th.pads.length,
        complete,
        income: inc,
        trait,
        breakpoints: PADS.floorBreakpoints(owned, meta.themeId),
      });
    }
    return list;
  }

  function syncActiveFloorMirrors(pr, floorIdx) {
    pr.floor = floorIdx;
    if (!pr.floors[floorIdx]) pr.floors[floorIdx] = { owned: [] };
    const meta = PADS.floorMeta(floorIdx);
    pr.theme = meta.themeId;
    pr.owned = pr.floors[floorIdx].owned;
    pr.complete = pr.owned.includes(PADS.setpieceId(meta.themeId));
    return meta;
  }

  function unlockNextFloorIfSetpiece(s, pr, floorIdx, isSetpiece) {
    if (!isSetpiece) return false;
    if (floorIdx === pr.floor) pr.complete = true;
    if (floorIdx === pr.unlockedFloors - 1 && pr.unlockedFloors < pr.maxFloors) {
      pr.unlockedFloors += 1;
      if (!pr.floors[pr.unlockedFloors - 1]) pr.floors[pr.unlockedFloors - 1] = { owned: [] };
      syncRealTowerFloors(s);
      return true;
    }
    return false;
  }

  function basePadFields(s, pr, gm) {
    const pMult = PADS.prestigeMult(pr.prestige || 0);
    const unlocks = PADS.prestigeUnlocks(pr.prestige || 0);
    const meta = PADS.floorMeta(pr.floor);
    const curOwned = (pr.floors[pr.floor] && pr.floors[pr.floor].owned) || [];
    const traitSeed = pr.traitSeed || 0;
    const trait = PADS.floorTrait(pr.floor, traitSeed);
    const synergies = PADS.activeSynergies(pr);
    const floorIncome = PADS.income(curOwned, meta.themeId, pr.floor, gm(meta.themeId) * pMult, trait) * PADS.focusMult(pr, pr.floor);
    const totalIncome = PADS.totalIncome(pr, gm);
    const curFocus = PADS.focusOf(pr, pr.floor);
    const ch = pr.challenge || CHALLENGES.newChallenge();
    return {
      floor: pr.floor,
      unlockedFloors: pr.unlockedFloors,
      maxFloors: pr.maxFloors || PADS.PRESTIGE_FLOORS,
      prestige: pr.prestige || 0,
      traitSeed,
      trait,
      synergies,
      prestigeMult: pMult,
      prestigeUnlocks: unlocks,
      archetype: pr.archetype || null,
      challenge: {
        active: ch.active || null,
        completed: Array.isArray(ch.completed) ? ch.completed.slice() : [],
        startedAt: ch.startedAt || 0,
        bestFloors: ch.bestFloors || {},
      },
      challengeBonuses: CHALLENGES.completedBonuses(ch.completed),
      challengeCatalog: CHALLENGES.LIST,
      blueprints: Array.isArray(pr.blueprints) ? pr.blueprints.slice() : [],
      canPrestige: pr.unlockedFloors > PADS.PRESTIGE_MIN_FLOORS,
      autoBuild: !!pr.autoBuild,
      autoBuildOn: !!pr.autoBuildOn,
      skipFloors: pr.skipFloors || 0,
      maxSkipFloors: unlocks.floorSkipMax,
      nextSkipCost: PADS.floorSkipCost(pr.skipFloors || 0, unlocks.floorSkipMax),
      theme: meta.themeId,
      themeMeta: meta,
      cash: Math.floor(pr.cash * 100) / 100,
      earned: Math.floor(pr.earned * 100) / 100,
      income: totalIncome,
      floorIncome,
      totalIncome,
      focus: curFocus,
      focusReady: PADS.focusReady(curOwned, meta.themeId),
      focusMult: PADS.focusMult(pr, pr.floor),
      focusBelow: pr.floor > 0 ? PADS.focusOf(pr, pr.floor - 1) : null,
      refocusCost: refocusCost(s, pr, gm),
      way: PADS.wayOf(pr, pr.floor),   // FUN-H
      wayNow: { a: PADS.wayValue(pr, pr.floor, 'a'), b: PADS.wayValue(pr, pr.floor, 'b') },
      owned: curOwned.slice(),
      complete: !!pr.complete,
      breakpoints: PADS.floorBreakpoints(curOwned, meta.themeId),
      mutStats: pr.mutStats || { frozen: 0, molten: 0, prismatic: 0, combos: 0, bestMult: 1, totalMutated: 0 },
      trophy: pr.trophy || null,
      floorSummaries: buildFloorSummaries(s.p, pr),
      tNow: now(),
    };
  }

  function statePayload(s, extra) {
    const pr = s.p.padProto;
    const gm = multFor(s.p);
    PADS.settle(pr, now(), gm);
    return {
      t: 'padState',
      enabled,
      inPads: !!s.inPads,
      ...basePadFields(s, pr, gm),
      x: typeof s.padX === 'number' ? s.padX : R.spawn[0],
      z: typeof s.padZ === 'number' ? s.padZ : R.spawn[1],
      ...extra,
    };
  }

  function padGotPayload(s, pr, gm, pad, extra) {
    return {
      t: 'padGot',
      id: pad.id,
      label: pad.label,
      kind: pad.kind,
      isSetpiece: pad.kind === 'setpiece',
      ...extra,
      ...basePadFields(s, pr, gm),
    };
  }

  function leave(s, silent) {
    if (!s || (!s.inPads && !s.inPadsTower)) return;
    ensure(s.p);
    PADS.settle(s.p.padProto, now(), multFor(s.p));
    s.inPads = false;
    s.inPadsTower = false;
    markHere(s);
    if (!silent) {
      send(s, { t: 'padState', enabled, inPads: false, embedded: false });
      send(s, meState(s));
    }
  }

  const handlers = {
    // Phase 6: attach pads directly inside the player's real tower plot in the shared world
    padAttach(s, m) {
      if (!enabled) return;
      ensure(s.p);
      const pr = s.p.padProto;
      s.inPadsTower = true;
      const reqF = Number(m && m.floor);
      if (Number.isInteger(reqF) && reqF >= 0 && reqF < pr.unlockedFloors) {
        syncActiveFloorMirrors(pr, reqF);
      }
      if (m && Number.isFinite(Number(m.x)) && Number.isFinite(Number(m.z))) {
        s.padX = clamp(Number(m.x), -R.W / 2 + 0.6, R.W / 2 - 0.6);
        s.padZ = clamp(Number(m.z), -R.D / 2 + 0.6, R.D / 2 - 0.6);
      } else {
        s.padX = R.spawn[0];
        s.padZ = R.spawn[1];
      }
      PADS.settle(pr, now(), multFor(s.p));
      markHere(s);
      syncRealTowerFloors(s);
      send(s, statePayload(s, { inPads: false, embedded: true, justEntered: true }));
    },

    padDetach(s) {
      if (!s || !s.inPadsTower) return;
      ensure(s.p);
      PADS.settle(s.p.padProto, now(), multFor(s.p));
      s.inPadsTower = false;
      markHere(s);
    },

    padEnter(s) {
      if (!enabled) return err(s, 'Pad prototype is disabled on this server.');
      ensure(s.p);
      // Leave other side modes cleanly before entering the private tower floor.
      if (s.inMine) s.inMine = false;
      if (s.inBsm) s.inBsm = false;
      if (s.inPkr && ctx.leavePkr) ctx.leavePkr(s);
      s.inPads = true;
      s.padX = R.spawn[0];
      s.padZ = R.spawn[1];
      s.padEnteredAt = now();
      PADS.settle(s.p.padProto, now(), multFor(s.p));
      markHere(s);
      send(s, meState(s));
      send(s, statePayload(s, { justEntered: true }));
    },

    padLeave(s) {
      if (!s.inPads) return;
      leave(s, false);
    },

    padMove(s, m) {
      if (!enabled || !isActive(s)) return;
      const x = Number(m.x), z = Number(m.z);
      if (!Number.isFinite(x) || !Number.isFinite(z)) return;
      s.padX = clamp(x, -R.W / 2 + 0.6, R.W / 2 - 0.6);
      s.padZ = clamp(z, -R.D / 2 + 0.6, R.D / 2 - 0.6);
    },

    padSync(s) {
      if (!enabled || !isActive(s)) return;
      ensure(s.p);
      send(s, statePayload(s, { embedded: !!s.inPadsTower }));
    },

    padGotoFloor(s, m) {
      if (!enabled) return err(s, 'Pad prototype is disabled on this server.');
      if (!isActive(s)) return err(s, 'Enter your pad tower first.');
      ensure(s.p);
      const pr = s.p.padProto;
      const target = Number(m && m.floor);
      if (!Number.isInteger(target) || target < 0 || target >= pr.unlockedFloors) {
        return err(s, `Floor ${Number.isFinite(target) ? target + 1 : '?'} is not unlocked yet.`);
      }

      // Settle combined income across all built floors before switching
      PADS.settle(pr, now(), multFor(s.p));

      syncActiveFloorMirrors(pr, target);
      markHere(s);

      // Teleport player to the elevator spawn on the destination floor
      s.padX = R.spawn[0];
      s.padZ = R.spawn[1];
      if (s.inPadsTower && gotoRealFloor) gotoRealFloor(s, target);

      send(s, statePayload(s, { embedded: !!s.inPadsTower, justEntered: true, floorChanged: true }));
    },

    padBuy(s, m) {
      if (!enabled) return err(s, 'Pad prototype is disabled on this server.');
      if (!isActive(s)) return err(s, 'Enter your Foundry prototype floor first.');
      ensure(s.p);
      const pr = s.p.padProto;
      const gm = multFor(s.p);
      const meta = PADS.floorMeta(pr.floor);
      const curFloor = pr.floors[pr.floor] || (pr.floors[pr.floor] = { owned: [] });
      const id = typeof m.id === 'string' ? m.id : '';
      const pad = PADS.padById(id, meta.themeId);
      if (!pad) return err(s, 'Unknown pad.');
      if (curFloor.owned.includes(id)) return err(s, 'Already built.');
      if (pr.challenge && pr.challenge.active === 'minimalist' && curFloor.owned.length >= 12) {
        return err(s, 'Minimalist challenge: max 12 pads per floor.');
      }
      if (!PADS.reqsMet(pad, curFloor.owned)) return err(s, 'Build the earlier pad first.');

      // Distance check against server-tracked player position inside the room.
      const px = typeof s.padX === 'number' ? s.padX : R.spawn[0];
      const pz = typeof s.padZ === 'number' ? s.padZ : R.spawn[1];
      const dist = Math.hypot(px - pad.pos[0], pz - pad.pos[1]);
      if (dist > PADS.BUY_RADIUS) return err(s, 'Step closer to the pad to buy it.');

      // Settle elapsed combined income right before checking affordability.
      PADS.settle(pr, now(), gm);
      const cost = effectivePadCost(s, pr, pad, pr.floor);
      if (pr.cash + 1e-6 < cost) return err(s, `Need $${cost} (you have $${Math.floor(pr.cash)}).`);

      const prevBp = PADS.floorBreakpoints(curFloor.owned, meta.themeId);
      pr.cash = Math.max(0, pr.cash - cost);
      curFloor.owned.push(id);
      recordBuyOrder(pr, pr.floor, id);
      setWayFromPad(s, pr, pr.floor, pad, meta.themeId, false);
      pr.owned = curFloor.owned;

      const nextBp = PADS.floorBreakpoints(curFloor.owned, meta.themeId);
      const breakpointHit = detectBreakpointHit(prevBp, nextBp);
      const unlockedNext = unlockNextFloorIfSetpiece(s, pr, pr.floor, pad.kind === 'setpiece');
      const challengeCompleted = checkChallengeCompletion(s, pr);
      send(s, padGotPayload(s, pr, gm, pad, { unlockedNext, builtFloor: pr.floor, breakpointHit, challengeCompleted }));
    },

    // B18: Bulk Buy — greedily buy affordable availablePads in authored topological order
    padBuyBulk(s, m) {
      if (!enabled) return err(s, 'Pad prototype is disabled on this server.');
      if (!isActive(s)) return err(s, 'Enter your pad tower first.');
      ensure(s.p);
      const pr = s.p.padProto;
      const gm = multFor(s.p);
      const reqFloor = m && m.floor !== undefined ? Number(m.floor) : pr.floor;
      const floorIdx = Number.isInteger(reqFloor) ? reqFloor : pr.floor;
      if (floorIdx < 0 || floorIdx >= pr.unlockedFloors) {
        return err(s, `Floor ${floorIdx + 1} is not unlocked yet.`);
      }
      const maxCount = Math.max(1, Math.min(30, Number.isInteger(Number(m && m.maxCount)) ? Number(m.maxCount) : 30));
      PADS.settle(pr, now(), gm);

      const meta = PADS.floorMeta(floorIdx);
      const fl = pr.floors[floorIdx] || (pr.floors[floorIdx] = { owned: [] });
      const prevBp = PADS.floorBreakpoints(fl.owned, meta.themeId);
      const bulkBought = [];
      let unlockedNext = false;

      for (let step = 0; step < maxCount; step++) {
        if (pr.challenge && pr.challenge.active === 'minimalist' && fl.owned.length >= 12) break;
        const avail = PADS.availablePads(fl.owned, meta.themeId);
        let picked = null;
        let pickedCost = 0;
        for (let i = 0; i < avail.length; i++) {
          const c = effectivePadCost(s, pr, avail[i], floorIdx);
          if (pr.cash + 1e-6 >= c) {
            picked = avail[i];
            pickedCost = c;
            break;
          }
        }
        if (!picked) break;
        pr.cash = Math.max(0, pr.cash - pickedCost);
        fl.owned.push(picked.id);
        recordBuyOrder(pr, floorIdx, picked.id);
        setWayFromPad(s, pr, floorIdx, picked, meta.themeId, true);
        bulkBought.push({
          id: picked.id,
          label: picked.label,
          cost: pickedCost,
          isSetpiece: picked.kind === 'setpiece',
        });
        if (picked.kind === 'setpiece') {
          if (unlockNextFloorIfSetpiece(s, pr, floorIdx, true)) unlockedNext = true;
        }
      }

      if (floorIdx === pr.floor) syncActiveFloorMirrors(pr, pr.floor);
      const nextBp = PADS.floorBreakpoints(fl.owned, meta.themeId);
      const breakpointHit = detectBreakpointHit(prevBp, nextBp);
      const challengeCompleted = checkChallengeCompletion(s, pr);
      send(s, statePayload(s, {
        embedded: !!s.inPadsTower,
        bulkBought,
        unlockedNext,
        breakpointHit,
        challengeCompleted,
        builtFloor: floorIdx,
      }));
    },

    // B19 & B21: Log rare mutated ore shipment & update Lobby Trophy Case
    padRareOre(s, m) {
      if (!enabled || !isActive(s)) return;
      ensure(s.p);
      const pr = s.p.padProto;
      const gm = multFor(s.p);
      const rawMuts = Array.isArray(m && m.mutations) ? m.mutations : [];
      const mutations = [...new Set(rawMuts.filter((id) => typeof id === 'string' && PADS.MUTATION_BY_ID[id]))];
      if (!mutations.length) return;

      const floorIdx = pr.floor;
      const meta = PADS.floorMeta(floorIdx);
      const fl = pr.floors[floorIdx] || { owned: [] };
      const pMult = PADS.prestigeMult(pr.prestige || 0);
      const trait = PADS.floorTrait(floorIdx, pr.traitSeed || 0);
      const bd = PADS.incomeBreakdown(fl.owned, meta.themeId, floorIdx, gm(meta.themeId) * pMult, trait);

      let rawMult = 1;
      for (let i = 0; i < mutations.length; i++) rawMult *= PADS.MUTATION_BY_ID[mutations[i]].mult;
      const mult = Math.round(Math.min(PADS.MUTATION_CAP, rawMult) * 100) / 100;
      const baseVal = bd.active ? bd.oreValue : PADS.BASE_ORE * meta.incomeScale;
      const value = Math.round(baseVal * mult * 100) / 100;

      const ms = pr.mutStats;
      for (let i = 0; i < mutations.length; i++) {
        ms[mutations[i]] = (ms[mutations[i]] || 0) + 1;
      }
      ms.totalMutated = (ms.totalMutated || 0) + 1;
      if (mutations.length >= 2) ms.combos = (ms.combos || 0) + 1;
      if (mult > (ms.bestMult || 1)) ms.bestMult = mult;

      let newTrophy = false;
      const cur = pr.trophy;
      if (!cur || (!cur.pinned && (value > (cur.value || 0) || (value === (cur.value || 0) && mult > (cur.mult || 1))))) {
        pr.trophy = {
          themeId: meta.themeId,
          mutations,
          mult,
          value,
          floor: floorIdx,
          at: now(),
          pinned: false,
        };
        newTrophy = true;
      }

      send(s, statePayload(s, { embedded: !!s.inPadsTower, rareOreLogged: true, newTrophy }));
    },

    // B21: Pin / unpin Lobby Trophy Case display
    padPinTrophy(s, m) {
      if (!enabled) return err(s, 'Pad prototype is disabled on this server.');
      if (!isActive(s)) return err(s, 'Enter your pad tower first.');
      ensure(s.p);
      const pr = s.p.padProto;
      if (m && m.unpin) {
        if (pr.trophy) pr.trophy.pinned = false;
        return send(s, statePayload(s, { embedded: !!s.inPadsTower, trophyUpdated: true }));
      }
      if (m && Array.isArray(m.mutations) && m.mutations.length) {
        const mutations = [...new Set(m.mutations.filter((id) => typeof id === 'string' && PADS.MUTATION_BY_ID[id]))];
        if (!mutations.length) return err(s, 'No valid mutations to pin.');
        const floorIdx = Number.isInteger(Number(m.floor)) && Number(m.floor) >= 0 && Number(m.floor) < pr.unlockedFloors
          ? Number(m.floor) : pr.floor;
        const meta = PADS.floorMeta(floorIdx);
        const gm = multFor(s.p);
        const pMult = PADS.prestigeMult(pr.prestige || 0);
        const fl = pr.floors[floorIdx] || { owned: [] };
        const trait = PADS.floorTrait(floorIdx, pr.traitSeed || 0);
        const bd = PADS.incomeBreakdown(fl.owned, meta.themeId, floorIdx, gm(meta.themeId) * pMult, trait);
        let rawMult = 1;
        for (let i = 0; i < mutations.length; i++) rawMult *= PADS.MUTATION_BY_ID[mutations[i]].mult;
        const mult = Math.round(Math.min(PADS.MUTATION_CAP, rawMult) * 100) / 100;
        const baseVal = bd.active ? bd.oreValue : PADS.BASE_ORE * meta.incomeScale;
        const value = Math.round(baseVal * mult * 100) / 100;
        pr.trophy = {
          themeId: meta.themeId,
          mutations,
          mult,
          value,
          floor: floorIdx,
          at: now(),
          pinned: true,
        };
        return send(s, statePayload(s, { embedded: !!s.inPadsTower, trophyUpdated: true }));
      }
      if (!pr.trophy) return err(s, 'No mutated ore trophy to pin yet.');
      pr.trophy.pinned = !pr.trophy.pinned;
      send(s, statePayload(s, { embedded: !!s.inPadsTower, trophyUpdated: true }));
    },

    padPrestige(s, m) {
      if (!enabled) return err(s, 'Pad prototype is disabled on this server.');
      if (!isActive(s)) return err(s, 'Enter your pad tower first.');
      ensure(s.p);
      const pr = s.p.padProto;
      if (pr.unlockedFloors <= PADS.PRESTIGE_MIN_FLOORS) {
        return err(s, `Complete at least ${PADS.PRESTIGE_MIN_FLOORS} floors (1 full theme cycle) to Prestige.`);
      }

      // Validate optional archetype & challengeId before mutating state
      let nextArchetype = pr.archetype;
      if (m && m.archetype !== undefined) {
        if (m.archetype === null || m.archetype === '') {
          nextArchetype = null;
        } else if (typeof m.archetype === 'string' && PADS.ARCHETYPES[m.archetype]) {
          nextArchetype = m.archetype;
        } else {
          return err(s, 'Unknown specialization archetype.');
        }
      }
      let nextChallengeId = null;
      if (m && m.challengeId) {
        if (typeof m.challengeId !== 'string' || !CHALLENGES.BY_ID[m.challengeId]) {
          return err(s, 'Unknown prestige challenge.');
        }
        nextChallengeId = m.challengeId;
      }

      PADS.settle(pr, now(), multFor(s.p));

      // Save union snapshot of all owned pads per floor into prevOwned & snapshot current floors for Keeper
      const preFloorsSnap = {};
      if (!pr.prevOwned || typeof pr.prevOwned !== 'object') pr.prevOwned = {};
      for (const key of Object.keys(pr.floors || {})) {
        const fi = Number(key);
        if (!Number.isInteger(fi) || fi < 0) continue;
        const owned = (pr.floors[fi] && pr.floors[fi].owned) || [];
        if (!owned.length) continue;
        if (pr.floors[fi].way) pr.prevWays[fi] = pr.floors[fi].way;
        preFloorsSnap[fi] = owned.slice();
        const merged = new Set(Array.isArray(pr.prevOwned[fi]) ? pr.prevOwned[fi] : []);
        for (const id of owned) merged.add(id);
        pr.prevOwned[fi] = [...merged];
      }

      pr.prestige = (pr.prestige || 0) + 1;
      pr.traitSeed = (pr.traitSeed || 0) + 1;
      pr.maxFloors = (pr.maxFloors || PADS.PRESTIGE_FLOORS) + PADS.PRESTIGE_FLOORS;
      pr.archetype = nextArchetype;
      pr.challenge.active = nextChallengeId;
      pr.challenge.startedAt = nextChallengeId ? now() : 0;

      const unlocks = PADS.prestigeUnlocks(pr.prestige);
      const skip = nextChallengeId === 'no_skip'
        ? 0
        : clamp(pr.skipFloors || 0, 0, Math.min(unlocks.floorSkipMax, pr.maxFloors - 1));
      pr.floors = {};
      pr.buyOrder = {};
      for (let fi = 0; fi < skip; fi++) {
        const fm = PADS.floorMeta(fi);
        const th = PADS.THEMES[fm.themeId];
        const allIds = th ? th.pads.map((p) => p.id) : [];
        pr.floors[fi] = { owned: allIds };
        if (pr.prevWays[fi]) pr.floors[fi].way = pr.prevWays[fi];
        pr.buyOrder[fi] = allIds.slice();
      }
      pr.floors[skip] = { owned: [] };
      pr.floor = skip;
      pr.unlockedFloors = skip + 1;

      // B9: Restore p.keeper.saved floors across Prestige if present
      const keeperRestored = [];
      if (s.p && s.p.keeper && Array.isArray(s.p.keeper.saved) && s.p.keeper.saved.length) {
        const explicitCap = Math.max(
          unlocks.keeperSlots,
          Number(s.p.keeper.slots) || 0,
          (s.p.shop && Number(s.p.shop.keeper_vault)) || 0
        );
        const keeperCap = explicitCap > 0 ? explicitCap : Math.min(2, s.p.keeper.saved.length);
        for (let i = 0; i < s.p.keeper.saved.length && keeperRestored.length < keeperCap; i++) {
          const entry = s.p.keeper.saved[i];
          const fi = typeof entry === 'number' ? entry : (entry && Number.isInteger(entry.floor) ? entry.floor : -1);
          if (!Number.isInteger(fi) || fi < 0 || fi >= pr.maxFloors) continue;
          const fm = PADS.floorMeta(fi);
          const rawOwned = (entry && Array.isArray(entry.owned)) ? entry.owned : (preFloorsSnap[fi] || []);
          const owned = sanitizeOwned(rawOwned, fm.themeId);
          if (!owned.length) continue;
          pr.floors[fi] = { owned };
          if (pr.prevWays[fi]) pr.floors[fi].way = pr.prevWays[fi];
          pr.buyOrder[fi] = owned.slice();
          if (fi + 1 > pr.unlockedFloors) pr.unlockedFloors = fi + 1;
          if (owned.includes(PADS.setpieceId(fm.themeId)) && fi + 2 > pr.unlockedFloors) {
            pr.unlockedFloors = Math.min(pr.maxFloors, fi + 2);
          }
          keeperRestored.push(fi);
        }
        for (let f = 0; f < pr.unlockedFloors; f++) {
          if (!pr.floors[f]) pr.floors[f] = { owned: [] };
        }
      }

      pr.cash = PADS.START_CASH;
      syncActiveFloorMirrors(pr, pr.floor);
      pr.t = now();
      // Preserves pr.autoBuild, pr.autoBuildOn, pr.prevOwned, pr.skipFloors, pr.blueprints, pr.challenge.completed, and s.p.robots!

      s.padX = R.spawn[0];
      s.padZ = R.spawn[1];
      if (s.inPadsTower && gotoRealFloor) gotoRealFloor(s, pr.floor);
      syncRealTowerFloors(s);
      markHere(s);   // FUN-C: Overdrive follows the new starting floor
      const challengeCompleted = checkChallengeCompletion(s, pr);
      if (toast) {
        const skipTxt = skip > 0 ? ` · Starting on Floor ${skip + 1} (Floors 1–${skip} auto-completed!)` : '';
        const chDef = nextChallengeId ? CHALLENGES.BY_ID[nextChallengeId] : null;
        const chTxt = chDef ? ` · Challenge: ${chDef.icon} ${chDef.name}` : '';
        const kpTxt = keeperRestored.length ? ` · Kept ${keeperRestored.length} floor${keeperRestored.length > 1 ? 's' : ''}` : '';
        toast(s, `🌟 Prestige ${pr.prestige}! +${PADS.PRESTIGE_FLOORS} Max Floors (${pr.maxFloors}) & ×${PADS.prestigeMult(pr.prestige)} permanent income!${skipTxt}${chTxt}${kpTxt}`, 'good');
      }
      send(s, statePayload(s, {
        embedded: !!s.inPadsTower,
        prestiged: true,
        justEntered: true,
        keeperRestored,
        challengeCompleted,
      }));
    },

    padAbandonChallenge(s) {
      if (!enabled) return err(s, 'Pad prototype is disabled on this server.');
      if (!isActive(s)) return err(s, 'Enter your pad tower first.');
      ensure(s.p);
      const pr = s.p.padProto;
      if (!pr.challenge || !pr.challenge.active) return err(s, 'No active challenge to abandon.');
      PADS.settle(pr, now(), multFor(s.p));
      const oldId = pr.challenge.active;
      pr.challenge.active = null;
      pr.challenge.startedAt = 0;
      if (toast) toast(s, '🏳️ Prestige Challenge abandoned — normal rules restored.', 'info');
      send(s, statePayload(s, { embedded: !!s.inPadsTower, challengeAbandoned: oldId }));
    },

    padSetArchetype(s, m) {
      if (!enabled) return err(s, 'Pad prototype is disabled on this server.');
      if (!isActive(s)) return err(s, 'Enter your pad tower first.');
      ensure(s.p);
      const pr = s.p.padProto;
      const unlocks = PADS.prestigeUnlocks(pr.prestige || 0);
      if (!unlocks.archetypes) return err(s, 'Tower Archetypes unlock at Prestige 1.');
      const id = m && m.id;
      if (id === null || id === '' || id === undefined) {
        PADS.settle(pr, now(), multFor(s.p));
        pr.archetype = null;
        if (toast) toast(s, '🏛️ Tower Archetype cleared.', 'info');
        return send(s, statePayload(s, { embedded: !!s.inPadsTower, archetypeChanged: true }));
      }
      if (typeof id !== 'string' || !PADS.ARCHETYPES[id]) {
        return err(s, 'Unknown specialization archetype.');
      }
      PADS.settle(pr, now(), multFor(s.p));
      pr.archetype = id;
      const arch = PADS.ARCHETYPES[id];
      if (toast) toast(s, `${arch.icon} Specialization set: ${arch.name}!`, 'good');
      send(s, statePayload(s, { embedded: !!s.inPadsTower, archetypeChanged: true }));
    },

    padBpSave(s, m) {
      if (!enabled) return err(s, 'Pad prototype is disabled on this server.');
      if (!isActive(s)) return err(s, 'Enter your pad tower first.');
      ensure(s.p);
      const pr = s.p.padProto;
      const unlocks = PADS.prestigeUnlocks(pr.prestige || 0);
      if (!unlocks.blueprints) return err(s, 'Floor Blueprints unlock at Prestige 2.');
      const fi = (m && Number.isInteger(Number(m.floor))) ? Number(m.floor) : pr.floor;
      if (fi < 0 || fi >= pr.unlockedFloors) return err(s, 'Invalid floor.');
      const meta = PADS.floorMeta(fi);
      const owned = (pr.floors[fi] && pr.floors[fi].owned) || [];
      if (!owned.length) return err(s, 'Build at least one pad on this floor before saving a blueprint.');
      const orderRaw = (pr.buyOrder && Array.isArray(pr.buyOrder[fi]) && pr.buyOrder[fi].length) ? pr.buyOrder[fi] : owned;
      const order = sanitizeOwned(orderRaw.concat(owned), meta.themeId);
      const rawName = (m && typeof m.name === 'string') ? m.name.trim() : '';
      const name = (rawName || `${PADS.THEMES[meta.themeId].name} F${fi + 1}`).slice(0, 32);
      const existingIdx = (m && typeof m.id === 'string') ? pr.blueprints.findIndex((b) => b.id === m.id) : -1;
      if (existingIdx < 0 && pr.blueprints.length >= PADS.BLUEPRINT_MAX) {
        return err(s, `Blueprint storage full (max ${PADS.BLUEPRINT_MAX}). Delete one first.`);
      }
      const code = PADS.encodeBlueprint({ name, theme: meta.themeId, order });
      const bp = {
        id: existingIdx >= 0 ? pr.blueprints[existingIdx].id : `bp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        theme: meta.themeId,
        order,
        code,
        createdAt: now(),
      };
      if (existingIdx >= 0) pr.blueprints[existingIdx] = bp;
      else pr.blueprints.push(bp);
      if (toast) toast(s, `📐 Saved blueprint "${bp.name}" (${order.length} pads)!`, 'good');
      send(s, statePayload(s, { embedded: !!s.inPadsTower, bpSaved: bp.id, blueprint: bp }));
    },

    padBpDelete(s, m) {
      if (!enabled) return err(s, 'Pad prototype is disabled on this server.');
      if (!isActive(s)) return err(s, 'Enter your pad tower first.');
      ensure(s.p);
      const pr = s.p.padProto;
      const id = m && typeof m.id === 'string' ? m.id : '';
      const idx = pr.blueprints.findIndex((b) => b.id === id);
      if (idx < 0) return err(s, 'Blueprint not found.');
      const [removed] = pr.blueprints.splice(idx, 1);
      if (toast) toast(s, `🗑️ Deleted blueprint "${removed.name}".`, 'info');
      send(s, statePayload(s, { embedded: !!s.inPadsTower, bpDeleted: id }));
    },

    padBpImport(s, m) {
      if (!enabled) return err(s, 'Pad prototype is disabled on this server.');
      if (!isActive(s)) return err(s, 'Enter your pad tower first.');
      ensure(s.p);
      const pr = s.p.padProto;
      const unlocks = PADS.prestigeUnlocks(pr.prestige || 0);
      if (!unlocks.blueprints) return err(s, 'Floor Blueprints unlock at Prestige 2.');
      if (pr.blueprints.length >= PADS.BLUEPRINT_MAX) {
        return err(s, `Blueprint storage full (max ${PADS.BLUEPRINT_MAX}). Delete one first.`);
      }
      const decoded = PADS.decodeBlueprint(m && m.code);
      if (!decoded) return err(s, 'Invalid blueprint code (expected CTBP1:...).');
      const name = ((m && typeof m.name === 'string' && m.name.trim()) ? m.name.trim() : decoded.name).slice(0, 32);
      const code = PADS.encodeBlueprint({ name, theme: decoded.theme, order: decoded.order });
      const bp = {
        id: `bp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        theme: decoded.theme,
        order: decoded.order.slice(),
        code,
        createdAt: now(),
      };
      pr.blueprints.push(bp);
      if (toast) toast(s, `📥 Imported blueprint "${bp.name}" (${bp.order.length} pads)!`, 'good');
      send(s, statePayload(s, { embedded: !!s.inPadsTower, bpImported: bp.id, blueprint: bp }));
    },

    padBpApply(s, m) {
      if (!enabled) return err(s, 'Pad prototype is disabled on this server.');
      if (!isActive(s)) return err(s, 'Enter your pad tower first.');
      ensure(s.p);
      const pr = s.p.padProto;
      const unlocks = PADS.prestigeUnlocks(pr.prestige || 0);
      if (!unlocks.blueprints) return err(s, 'Floor Blueprints unlock at Prestige 2.');
      let bp = null;
      if (m && typeof m.id === 'string') {
        bp = pr.blueprints.find((b) => b.id === m.id) || null;
      } else if (m && typeof m.code === 'string') {
        bp = PADS.decodeBlueprint(m.code);
      }
      if (!bp) return err(s, 'Blueprint not found.');
      const fi = (m && Number.isInteger(Number(m.floor))) ? Number(m.floor) : pr.floor;
      if (fi < 0 || fi >= pr.unlockedFloors) return err(s, `Floor ${fi + 1} is not unlocked yet.`);
      const meta = PADS.floorMeta(fi);
      if (meta.themeId !== bp.theme) {
        return err(s, `Blueprint is for ${PADS.THEMES[bp.theme].name}, but Floor ${fi + 1} is ${PADS.THEMES[meta.themeId].name}.`);
      }
      const gm = multFor(s.p);
      PADS.settle(pr, now(), gm);

      const fl = pr.floors[fi] || (pr.floors[fi] = { owned: [] });
      const prevBp = PADS.floorBreakpoints(fl.owned, meta.themeId);
      const bulkBought = [];
      let unlockedNext = false;

      // Also set prevOwned[fi] to this blueprint's order so Auto-Build follows it
      pr.prevOwned[fi] = bp.order.slice();

      for (let i = 0; i < bp.order.length; i++) {
        if (pr.challenge && pr.challenge.active === 'minimalist' && fl.owned.length >= 12) break;
        const padId = bp.order[i];
        if (fl.owned.includes(padId)) continue;
        const pad = PADS.padById(padId, meta.themeId);
        if (!pad || !PADS.reqsMet(pad, fl.owned)) continue;
        const cost = effectivePadCost(s, pr, pad, fi);
        if (pr.cash + 1e-6 < cost) continue;
        pr.cash = Math.max(0, pr.cash - cost);
        fl.owned.push(pad.id);
        recordBuyOrder(pr, fi, pad.id);
        setWayFromPad(s, pr, fi, pad, meta.themeId, true);
        bulkBought.push({
          id: pad.id,
          label: pad.label,
          cost,
          isSetpiece: pad.kind === 'setpiece',
        });
        if (pad.kind === 'setpiece') {
          if (unlockNextFloorIfSetpiece(s, pr, fi, true)) unlockedNext = true;
        }
      }

      if (fi === pr.floor) syncActiveFloorMirrors(pr, pr.floor);
      const nextBp = PADS.floorBreakpoints(fl.owned, meta.themeId);
      const breakpointHit = detectBreakpointHit(prevBp, nextBp);
      const challengeCompleted = checkChallengeCompletion(s, pr);
      if (toast) {
        toast(s, `📐 Applied "${bp.name}": built ${bulkBought.length} pad${bulkBought.length === 1 ? '' : 's'}!`, 'good');
      }
      send(s, statePayload(s, {
        embedded: !!s.inPadsTower,
        bpApplied: bp.id || 'code',
        bulkBought,
        unlockedNext,
        breakpointHit,
        challengeCompleted,
        builtFloor: fi,
      }));
    },

    padBuyFloorSkip(s) {
      if (!enabled) return err(s, 'Pad prototype is disabled on this server.');
      if (!isActive(s)) return err(s, 'Enter your pad tower first.');
      ensure(s.p);
      const pr = s.p.padProto;
      const unlocks = PADS.prestigeUnlocks(pr.prestige || 0);
      const curSkip = pr.skipFloors || 0;
      const cost = PADS.floorSkipCost(curSkip, unlocks.floorSkipMax);
      if (cost == null) return err(s, `Starting-Floor Skip is already at max level (${unlocks.floorSkipMax}).`);
      PADS.settle(pr, now(), multFor(s.p));
      if (pr.cash + 1e-6 < cost) {
        return err(s, `Need $${cost.toLocaleString()} for Starting-Floor Skip Lv.${curSkip + 1} (you have $${Math.floor(pr.cash).toLocaleString()}).`);
      }
      pr.cash = Math.max(0, pr.cash - cost);
      pr.skipFloors = curSkip + 1;
      if (toast) {
        toast(s, `⏩ Starting-Floor Skip Lv.${pr.skipFloors}! Future prestiges start on Floor ${1 + pr.skipFloors} with earlier floors auto-completed.`, 'good');
      }
      send(s, statePayload(s, { embedded: !!s.inPadsTower, floorSkipBought: true }));
    },

    padBuyAutoBuild(s) {
      if (!enabled) return err(s, 'Pad prototype is disabled on this server.');
      if (!isActive(s)) return err(s, 'Enter your pad tower first.');
      ensure(s.p);
      const pr = s.p.padProto;
      if (pr.autoBuild) return err(s, 'Auto-Build is already owned.');
      PADS.settle(pr, now(), multFor(s.p));
      if (pr.cash + 1e-6 < PADS.AUTOBUILD_COST) {
        return err(s, `Need $${PADS.AUTOBUILD_COST.toLocaleString()} for Auto-Build (you have $${Math.floor(pr.cash).toLocaleString()}).`);
      }
      pr.cash = Math.max(0, pr.cash - PADS.AUTOBUILD_COST);
      pr.autoBuild = true;
      pr.autoBuildOn = true;
      if (toast) toast(s, '⚡ Auto-Build unlocked! Survives Prestige and cascades remembered pads.', 'good');
      send(s, statePayload(s, { embedded: !!s.inPadsTower, autoBuildBought: true }));
    },

    padToggleAutoBuild(s) {
      if (!enabled) return err(s, 'Pad prototype is disabled on this server.');
      if (!isActive(s)) return err(s, 'Enter your pad tower first.');
      ensure(s.p);
      const pr = s.p.padProto;
      if (!pr.autoBuild) return err(s, 'Buy Auto-Build first.');
      pr.autoBuildOn = !pr.autoBuildOn;
      send(s, statePayload(s, { embedded: !!s.inPadsTower }));
    },

    padAutoStep(s) {
      if (!enabled || !isActive(s)) return;
      ensure(s.p);
      const pr = s.p.padProto;
      if (!pr.autoBuild || !pr.autoBuildOn) return;
      const gm = multFor(s.p);
      PADS.settle(pr, now(), gm);

      const target = PADS.nextAutoBuildTarget(pr);
      if (!target) return;

      const targetFloor = target.floor;
      const targetMeta = PADS.floorMeta(targetFloor);
      const pad = PADS.padById(target.id, targetMeta.themeId);
      if (!pad) return;
      const fl = pr.floors[targetFloor] || (pr.floors[targetFloor] = { owned: [] });
      if (pr.challenge && pr.challenge.active === 'minimalist' && fl.owned.length >= 12) return;
      if (fl.owned.includes(pad.id) || !PADS.reqsMet(pad, fl.owned)) return;
      const cost = effectivePadCost(s, pr, pad, targetFloor);
      if (pr.cash + 1e-6 < cost) return;

      const prevBp = PADS.floorBreakpoints(fl.owned, targetMeta.themeId);
      pr.cash = Math.max(0, pr.cash - cost);
      fl.owned.push(pad.id);
      recordBuyOrder(pr, targetFloor, pad.id);
      setWayFromPad(s, pr, targetFloor, pad, targetMeta.themeId, true);
      if (targetFloor === pr.floor) pr.owned = fl.owned;

      const nextBp = PADS.floorBreakpoints(fl.owned, targetMeta.themeId);
      const breakpointHit = detectBreakpointHit(prevBp, nextBp);
      const unlockedNext = unlockNextFloorIfSetpiece(s, pr, targetFloor, pad.kind === 'setpiece');
      const challengeCompleted = checkChallengeCompletion(s, pr);
      syncActiveFloorMirrors(pr, pr.floor);
      send(s, padGotPayload(s, pr, gm, pad, { unlockedNext, autoBuilt: true, builtFloor: targetFloor, breakpointHit, challengeCompleted }));
    },

    // FUN-C Floor Focus: pick how the current floor runs. First pick free; changing costs REFOCUS_SECONDS of tower income.
    padFocus(s, m) {
      if (!enabled) return err(s, 'Pad prototype is disabled on this server.');
      if (!isActive(s)) return err(s, 'Enter your pad tower first.');
      ensure(s.p);
      const pr = s.p.padProto;
      const id = m && typeof m.focus === 'string' ? m.focus : '';
      if (!PADS.FOCUS[id]) return err(s, 'Unknown focus.');
      const fi = pr.floor;
      const fl = pr.floors[fi] || (pr.floors[fi] = { owned: [] });
      const meta = PADS.floorMeta(fi);
      if (!PADS.focusReady(fl.owned, meta.themeId)) return err(s, 'Make the first sale on this floor first (build its collector).');
      if (fl.focus === id) return;
      const gm = multFor(s.p);
      PADS.settle(pr, now(), gm);
      let cost = 0;
      if (fl.focus) {
        cost = refocusCost(s, pr, gm);
        if (pr.cash + 1e-6 < cost) return err(s, `Changing focus costs $${cost.toLocaleString()}.`);
        pr.cash = Math.max(0, pr.cash - cost);
      }
      fl.focus = id;
      const F = PADS.FOCUS[id];
      if (toast) toast(s, `${F.icon} Floor ${fi + 1} focus: ${F.name}. ${F.short}${cost ? ` (-$${cost.toLocaleString()})` : ''}`, 'good');
      send(s, statePayload(s, { embedded: !!s.inPadsTower, focusSet: id }));
    },

    // FUN-H: switch how this floor's theme works. Free while it has no way yet (floors from before 2026-12-22).
    padWay(s, m) {
      if (!enabled) return err(s, 'Pad prototype is disabled on this server.');
      if (!isActive(s)) return err(s, 'Enter your pad tower first.');
      ensure(s.p);
      const pr = s.p.padProto, k = m && m.way, fi = pr.floor, meta = PADS.floorMeta(fi);
      if (k !== 'a' && k !== 'b') return err(s, 'Unknown choice.');
      const fl = pr.floors[fi] || (pr.floors[fi] = { owned: [] });
      if (!PADS.THEMES[meta.themeId].pads.some((p) => p.group === 'opening' && fl.owned.includes(p.id))) return err(s, 'Build one of the CHOICE pads on this floor first.');
      if (fl.way === k) return;
      const gm = multFor(s.p);
      PADS.settle(pr, now(), gm);
      let cost = 0;
      if (fl.way) {
        cost = refocusCost(s, pr, gm);
        if (pr.cash + 1e-6 < cost) return err(s, `Switching costs $${cost.toLocaleString()}.`);
        pr.cash = Math.max(0, pr.cash - cost);
      }
      fl.way = k;
      const W = PADS.WAYS[meta.themeId][k];
      if (toast) toast(s, `${W.icon} Floor ${fi + 1}: ${W.name}. ${W.short}${cost ? ` (-$${cost.toLocaleString()})` : ''}`, 'good');
      send(s, statePayload(s, { embedded: !!s.inPadsTower, waySet: k }));
    },

    padReset(s) {
      if (!enabled) return err(s, 'Pad prototype is disabled on this server.');
      ensure(s.p);
      s.p.cash = PADS.START_CASH; s.p.padProto = PADS.newProto(now()); ensure(s.p);
      markHere(s);   // FUN-C
      s.padX = R.spawn[0];
      s.padZ = R.spawn[1];
      if (toast) toast(s, '🏭 Pad tower reset to Floor 1 ($100).', 'good');
      send(s, statePayload(s, { embedded: !!s.inPadsTower, justEntered: true, reset: true }));
    },
  };

  // for the main server: total income per second right now, and paying it out
  const incomeOf = (p) => PADS.totalIncome(p.padProto, multFor(p));
  const settle = (p) => PADS.settle(p.padProto, now(), multFor(p));
  return { enabled, ensure, leave, handlers, incomeOf, settle };
};
