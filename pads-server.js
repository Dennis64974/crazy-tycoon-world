// 🏭 TOWER PAD REWORK — server side (Phase 1 + Phase 2 behind PADS_PROTO=1).
// Pattern matches purr-server.js: makePads(ctx) -> { enabled, ensure, leave, handlers }.
// Server-authoritative: validates switch, ownership of private prototype floor, pad existence,
// not already owned, prerequisites, cash, distance (~2.6 m), and unlocked floor bounds.
// Income settles by elapsed time across ALL built floors (no per-tick loop per player).
const PADS = require('./shared/pads.js');

module.exports = function makePads(ctx) {
  const { send, err, toast, meState } = ctx;
  const getRobotMult = typeof ctx.getRobotMult === 'function' ? ctx.getRobotMult : () => 1;
  const onFloorsChanged = typeof ctx.onFloorsChanged === 'function' ? ctx.onFloorsChanged : null;
  const gotoRealFloor = typeof ctx.gotoRealFloor === 'function' ? ctx.gotoRealFloor : null;
  const enabled = process.env.PADS_PROTO === '1';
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
      const m = Number(getRobotMult(p, themeId));
      return Number.isFinite(m) && m > 0 ? m : 1;
    };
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
      return;
    }
    const pr = p.padProto;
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
      pr.floors[fi] = { owned };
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
    const minMaxFloors = PADS.PRESTIGE_FLOORS * (pr.prestige + 1);
    if (typeof pr.maxFloors !== 'number' || !Number.isInteger(pr.maxFloors) || pr.maxFloors < minMaxFloors) {
      pr.maxFloors = minMaxFloors;
    }
    pr.autoBuild = !!pr.autoBuild;
    pr.autoBuildOn = pr.autoBuild ? !!pr.autoBuildOn : false;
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

    if (typeof pr.floor !== 'number' || !Number.isInteger(pr.floor)) pr.floor = 0;
    pr.floor = clamp(pr.floor, 0, pr.unlockedFloors - 1);

    if (!pr.floors[pr.floor]) pr.floors[pr.floor] = { owned: [] };

    // Keep convenience mirrors synced to active floor
    const activeMeta = PADS.floorMeta(pr.floor);
    pr.theme = activeMeta.themeId;
    pr.owned = pr.floors[pr.floor].owned;
    pr.complete = pr.owned.includes(PADS.setpieceId(activeMeta.themeId));
  }

  function buildFloorSummaries(p, pr) {
    const gm = multFor(p);
    const pMult = PADS.prestigeMult(pr.prestige || 0);
    const list = [];
    for (let fi = 0; fi < pr.unlockedFloors; fi++) {
      const meta = PADS.floorMeta(fi);
      const th = PADS.THEMES[meta.themeId];
      const fl = pr.floors[fi] || { owned: [] };
      const owned = fl.owned || [];
      const complete = owned.includes(PADS.setpieceId(meta.themeId));
      const inc = PADS.income(owned, meta.themeId, fi, gm(meta.themeId) * pMult);
      list.push({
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
      });
    }
    return list;
  }

  function statePayload(s, extra) {
    const pr = s.p.padProto;
    const gm = multFor(s.p);
    const pMult = PADS.prestigeMult(pr.prestige || 0);
    PADS.settle(pr, now(), gm);
    const meta = PADS.floorMeta(pr.floor);
    const curOwned = (pr.floors[pr.floor] && pr.floors[pr.floor].owned) || [];
    const floorIncome = PADS.income(curOwned, meta.themeId, pr.floor, gm(meta.themeId) * pMult);
    const totalIncome = PADS.totalIncome(pr, gm);
    return {
      t: 'padState',
      enabled,
      inPads: !!s.inPads,
      floor: pr.floor,
      unlockedFloors: pr.unlockedFloors,
      maxFloors: pr.maxFloors || PADS.PRESTIGE_FLOORS,
      prestige: pr.prestige || 0,
      prestigeMult: pMult,
      canPrestige: pr.unlockedFloors > PADS.PRESTIGE_MIN_FLOORS,
      autoBuild: !!pr.autoBuild,
      autoBuildOn: !!pr.autoBuildOn,
      theme: meta.themeId,
      themeMeta: meta,
      cash: Math.floor(pr.cash * 100) / 100,
      earned: Math.floor(pr.earned * 100) / 100,
      income: totalIncome,
      floorIncome,
      totalIncome,
      owned: curOwned.slice(),
      complete: !!pr.complete,
      floorSummaries: buildFloorSummaries(s.p, pr),
      x: typeof s.padX === 'number' ? s.padX : R.spawn[0],
      z: typeof s.padZ === 'number' ? s.padZ : R.spawn[1],
      tNow: now(),
      ...extra,
    };
  }

  function leave(s, silent) {
    if (!s || (!s.inPads && !s.inPadsTower)) return;
    ensure(s.p);
    PADS.settle(s.p.padProto, now(), multFor(s.p));
    s.inPads = false;
    s.inPadsTower = false;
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
        pr.floor = reqF;
        if (!pr.floors[reqF]) pr.floors[reqF] = { owned: [] };
        const meta = PADS.floorMeta(reqF);
        pr.theme = meta.themeId;
        pr.owned = pr.floors[reqF].owned;
        pr.complete = pr.owned.includes(PADS.setpieceId(meta.themeId));
      }
      if (m && Number.isFinite(Number(m.x)) && Number.isFinite(Number(m.z))) {
        s.padX = clamp(Number(m.x), -R.W / 2 + 0.6, R.W / 2 - 0.6);
        s.padZ = clamp(Number(m.z), -R.D / 2 + 0.6, R.D / 2 - 0.6);
      } else {
        s.padX = R.spawn[0];
        s.padZ = R.spawn[1];
      }
      PADS.settle(pr, now(), multFor(s.p));
      syncRealTowerFloors(s);
      send(s, statePayload(s, { inPads: false, embedded: true, justEntered: true }));
    },

    padDetach(s) {
      if (!s || !s.inPadsTower) return;
      ensure(s.p);
      PADS.settle(s.p.padProto, now(), multFor(s.p));
      s.inPadsTower = false;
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

      pr.floor = target;
      if (!pr.floors[target]) pr.floors[target] = { owned: [] };
      const meta = PADS.floorMeta(target);
      pr.theme = meta.themeId;
      pr.owned = pr.floors[target].owned;
      pr.complete = pr.owned.includes(PADS.setpieceId(meta.themeId));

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
      if (!PADS.reqsMet(pad, curFloor.owned)) return err(s, 'Build the earlier pad first.');

      // Distance check against server-tracked player position inside the room.
      const px = typeof s.padX === 'number' ? s.padX : R.spawn[0];
      const pz = typeof s.padZ === 'number' ? s.padZ : R.spawn[1];
      const dist = Math.hypot(px - pad.pos[0], pz - pad.pos[1]);
      if (dist > PADS.BUY_RADIUS) return err(s, 'Step closer to the pad to buy it.');

      // Settle elapsed combined income right before checking affordability.
      PADS.settle(pr, now(), gm);
      const cost = PADS.padCost(pad, pr.floor);
      if (pr.cash + 1e-6 < cost) return err(s, `Need $${cost} (you have $${Math.floor(pr.cash)}).`);

      pr.cash = Math.max(0, pr.cash - cost);
      curFloor.owned.push(id);
      pr.owned = curFloor.owned;

      const isSetpiece = pad.kind === 'setpiece';
      let unlockedNext = false;
      if (isSetpiece) {
        pr.complete = true;
        if (pr.floor === pr.unlockedFloors - 1 && pr.unlockedFloors < pr.maxFloors) {
          pr.unlockedFloors += 1;
          if (!pr.floors[pr.unlockedFloors - 1]) pr.floors[pr.unlockedFloors - 1] = { owned: [] };
          unlockedNext = true;
          syncRealTowerFloors(s);
        }
      }

      const pMult = PADS.prestigeMult(pr.prestige || 0);
      const floorIncome = PADS.income(curFloor.owned, meta.themeId, pr.floor, gm(meta.themeId) * pMult);
      const totalIncome = PADS.totalIncome(pr, gm);

      send(s, {
        t: 'padGot',
        id,
        label: pad.label,
        kind: pad.kind,
        isSetpiece,
        unlockedNext,
        floor: pr.floor,
        builtFloor: pr.floor,
        unlockedFloors: pr.unlockedFloors,
        maxFloors: pr.maxFloors,
        prestige: pr.prestige || 0,
        prestigeMult: pMult,
        canPrestige: pr.unlockedFloors > PADS.PRESTIGE_MIN_FLOORS,
        autoBuild: !!pr.autoBuild,
        autoBuildOn: !!pr.autoBuildOn,
        theme: meta.themeId,
        themeMeta: meta,
        cash: Math.floor(pr.cash * 100) / 100,
        earned: Math.floor(pr.earned * 100) / 100,
        income: totalIncome,
        floorIncome,
        totalIncome,
        owned: curFloor.owned.slice(),
        complete: !!pr.complete,
        floorSummaries: buildFloorSummaries(s.p, pr),
        tNow: now(),
      });
    },

    padPrestige(s) {
      if (!enabled) return err(s, 'Pad prototype is disabled on this server.');
      if (!isActive(s)) return err(s, 'Enter your pad tower first.');
      ensure(s.p);
      const pr = s.p.padProto;
      if (pr.unlockedFloors <= PADS.PRESTIGE_MIN_FLOORS) {
        return err(s, `Complete at least ${PADS.PRESTIGE_MIN_FLOORS} floors (1 full theme cycle) to Prestige.`);
      }

      PADS.settle(pr, now(), multFor(s.p));

      // Save union snapshot of all owned pads per floor into prevOwned so remembered pads are never lost.
      if (!pr.prevOwned || typeof pr.prevOwned !== 'object') pr.prevOwned = {};
      for (const key of Object.keys(pr.floors || {})) {
        const fi = Number(key);
        if (!Number.isInteger(fi) || fi < 0) continue;
        const owned = (pr.floors[fi] && pr.floors[fi].owned) || [];
        if (!owned.length) continue;
        const merged = new Set(Array.isArray(pr.prevOwned[fi]) ? pr.prevOwned[fi] : []);
        for (const id of owned) merged.add(id);
        pr.prevOwned[fi] = [...merged];
      }

      pr.prestige = (pr.prestige || 0) + 1;
      pr.maxFloors = (pr.maxFloors || PADS.PRESTIGE_FLOORS) + PADS.PRESTIGE_FLOORS;
      pr.floors = { 0: { owned: [] } };
      pr.floor = 0;
      pr.unlockedFloors = 1;
      pr.cash = PADS.START_CASH;
      pr.complete = false;
      pr.theme = PADS.floorMeta(0).themeId;
      pr.owned = pr.floors[0].owned;
      pr.t = now();
      // Preserves pr.autoBuild, pr.autoBuildOn, pr.prevOwned, and s.p.robots!

      s.padX = R.spawn[0];
      s.padZ = R.spawn[1];
      if (toast) {
        toast(s, `🌟 Prestige ${pr.prestige}! +${PADS.PRESTIGE_FLOORS} Max Floors (${pr.maxFloors}) & ×${PADS.prestigeMult(pr.prestige)} permanent income!`, 'good');
      }
      send(s, statePayload(s, { embedded: !!s.inPadsTower, prestiged: true, justEntered: true }));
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
      if (fl.owned.includes(pad.id) || !PADS.reqsMet(pad, fl.owned)) return;
      if (pr.cash + 1e-6 < target.cost) return;

      pr.cash = Math.max(0, pr.cash - target.cost);
      fl.owned.push(pad.id);
      if (targetFloor === pr.floor) pr.owned = fl.owned;

      const isSetpiece = pad.kind === 'setpiece';
      let unlockedNext = false;
      if (isSetpiece) {
        if (targetFloor === pr.floor) pr.complete = true;
        if (targetFloor === pr.unlockedFloors - 1 && pr.unlockedFloors < pr.maxFloors) {
          pr.unlockedFloors += 1;
          if (!pr.floors[pr.unlockedFloors - 1]) pr.floors[pr.unlockedFloors - 1] = { owned: [] };
          unlockedNext = true;
          syncRealTowerFloors(s);
        }
      }

      const activeMeta = PADS.floorMeta(pr.floor);
      const activeOwned = (pr.floors[pr.floor] && pr.floors[pr.floor].owned) || [];
      pr.owned = activeOwned;
      pr.complete = activeOwned.includes(PADS.setpieceId(activeMeta.themeId));
      const pMult = PADS.prestigeMult(pr.prestige || 0);
      const floorIncome = PADS.income(activeOwned, activeMeta.themeId, pr.floor, gm(activeMeta.themeId) * pMult);
      const totalIncome = PADS.totalIncome(pr, gm);

      send(s, {
        t: 'padGot',
        id: pad.id,
        label: pad.label,
        kind: pad.kind,
        isSetpiece,
        unlockedNext,
        autoBuilt: true,
        builtFloor: targetFloor,
        floor: pr.floor,
        unlockedFloors: pr.unlockedFloors,
        maxFloors: pr.maxFloors,
        prestige: pr.prestige || 0,
        prestigeMult: pMult,
        canPrestige: pr.unlockedFloors > PADS.PRESTIGE_MIN_FLOORS,
        autoBuild: !!pr.autoBuild,
        autoBuildOn: !!pr.autoBuildOn,
        theme: activeMeta.themeId,
        themeMeta: activeMeta,
        cash: Math.floor(pr.cash * 100) / 100,
        earned: Math.floor(pr.earned * 100) / 100,
        income: totalIncome,
        floorIncome,
        totalIncome,
        owned: activeOwned.slice(),
        complete: !!pr.complete,
        floorSummaries: buildFloorSummaries(s.p, pr),
        tNow: now(),
      });
    },

    padReset(s) {
      if (!enabled) return err(s, 'Pad prototype is disabled on this server.');
      ensure(s.p);
      s.p.padProto = PADS.newProto(now());
      s.padX = R.spawn[0];
      s.padZ = R.spawn[1];
      if (toast) toast(s, '🏭 Pad tower reset to Floor 1 ($100).', 'good');
      send(s, statePayload(s, { embedded: !!s.inPadsTower, justEntered: true, reset: true }));
    },
  };

  return { enabled, ensure, leave, handlers };
};
