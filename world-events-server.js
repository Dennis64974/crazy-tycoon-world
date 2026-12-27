// ☄️ SERVER-WIDE ROTATING LIVE HYPE EVENTS & COLLECTIVE SERVER GOALS — server side.
// Pattern matches liveops-server.js & empire-server.js:
//   makeWorldEvents(ctx) -> { enabled, activeMods, contribute, statePayload, handlers }.
// Tracks in-memory per-window community progress so the whole server pushes a shared goal together
// and unlocks a 🎉 Server Bonus Chest claimable once per window by every participant.
'use strict';

const WORLD_EVENTS = require('./shared/world-events.js');

module.exports = function makeWorldEvents(ctx) {
  const c = ctx || {};
  const send = typeof c.send === 'function' ? c.send : () => {};
  const err = typeof c.err === 'function' ? c.err : () => {};
  const toast = typeof c.toast === 'function' ? c.toast : null;
  const sysChat = typeof c.sysChat === 'function' ? c.sysChat : null;
  const sessions = c.sessions && typeof c.sessions.values === 'function' ? c.sessions : null;
  const broadcast = typeof c.broadcast === 'function'
    ? c.broadcast
    : (msg) => {
        if (!sessions) return;
        for (const ss of sessions.values()) send(ss, msg);
      };
  const enabled = typeof c.enabled === 'boolean' ? c.enabled : true;
  const now = typeof c.now === 'function' ? c.now : () => Date.now();
  const giveKeyFn = typeof c.giveKey === 'function' ? c.giveKey : null;
  const capCash = typeof c.capCash === 'function' ? c.capCash : (p, v) => v;
  const getIncomeRate = typeof c.getIncomeRate === 'function' ? c.getIncomeRate : () => 0;
  const goalTarget = (Number.isInteger(c.goal) && c.goal > 0) ? c.goal : WORLD_EVENTS.COMMUNITY_GOAL;

  // In-memory per-window community progress (resets cleanly on every 20-min window rollover).
  const state = {
    windowId: null,
    eventId: null,
    points: 0,
    goal: goalTarget,
    goalReached: false,
    goalReachedAt: 0,
    contributors: new Set(),
    claimedIds: new Set(),
    lastCollectAt: new Map(),
  };

  function syncWindow(tNow) {
    const win = WORLD_EVENTS.currentWindow(tNow);
    if (state.windowId !== win.windowId) {
      state.windowId = win.windowId;
      state.eventId = win.cycleEvent ? win.cycleEvent.id : null;
      state.points = 0;
      state.goal = goalTarget;
      state.goalReached = false;
      state.goalReachedAt = 0;
      state.contributors.clear();
      state.claimedIds.clear();
      state.lastCollectAt.clear();
    }
    return win;
  }

  function grantKey(p, kind, count) {
    const n = Number.isInteger(count) && count > 0 ? count : 0;
    if (!p || !kind || n <= 0) return;
    if (giveKeyFn) {
      giveKeyFn(p, kind, n);
      return;
    }
    if (!p.keys || typeof p.keys !== 'object') {
      p.keys = { common: 0, rare: 0, legendary: 0 };
    }
    p.keys[kind] = (Number(p.keys[kind]) || 0) + n;
  }

  function grantReward(p, reward) {
    if (!p || !reward || typeof reward !== 'object') return;
    if (typeof reward.cash === 'number' && Number.isFinite(reward.cash) && reward.cash > 0) {
      p.cash = (Number(p.cash) || 0) + reward.cash;
    }
    if (typeof reward.dust === 'number' && Number.isFinite(reward.dust) && reward.dust > 0) {
      p.dust = (Number(p.dust) || 0) + reward.dust;
    }
    if (reward.keys && typeof reward.keys === 'object') {
      const kinds = Object.keys(reward.keys);
      for (let i = 0; i < kinds.length; i++) {
        grantKey(p, kinds[i], reward.keys[kinds[i]]);
      }
    }
  }

  function activeMods(nowMs) {
    return WORLD_EVENTS.activeModifiers(nowMs !== undefined ? nowMs : now());
  }

  // Adds community points during an active event and broadcasts milestone hype at 100%.
  function contribute(s, pts = 1) {
    const tNow = now();
    const win = syncWindow(tNow);
    if (!enabled || !win.active) {
      return {
        ok: false,
        active: false,
        windowId: win.windowId,
        points: state.points,
        goal: state.goal,
        goalReached: state.goalReached,
        justReached: false,
      };
    }

    const add = (typeof pts === 'number' && Number.isFinite(pts) && pts > 0) ? Math.floor(pts) : 0;
    if (add <= 0) {
      return {
        ok: false,
        active: true,
        windowId: win.windowId,
        points: state.points,
        goal: state.goal,
        goalReached: state.goalReached,
        justReached: false,
      };
    }

    state.points += add;
    if (s && s.p && s.p.id) {
      state.contributors.add(s.p.id);
    }

    let justReached = false;
    if (!state.goalReached && state.points >= state.goal) {
      state.goalReached = true;
      state.goalReachedAt = tNow;
      justReached = true;

      const evName = win.event ? win.event.name : 'Live World Event';
      const hypeText = `🎉 SERVER HYPE GOAL REACHED (${state.goal}/${state.goal}) during ${evName}! Everyone can claim a Server Bonus Chest now!`;
      broadcast({
        t: 'worldEventMilestone',
        windowId: win.windowId,
        event: win.event,
        points: state.points,
        goal: state.goal,
        message: hypeText,
        tNow,
      });
      if (sysChat) sysChat(hypeText, 'hype');
    }

    return {
      ok: true,
      active: true,
      windowId: win.windowId,
      points: state.points,
      goal: state.goal,
      goalReached: state.goalReached,
      justReached,
    };
  }

  function statePayload(s, extra) {
    const tNow = now();
    const win = syncWindow(tNow);
    const mods = WORLD_EVENTS.activeModifiers(tNow);
    const pid = (s && s.p && s.p.id) ? s.p.id : null;

    const claimed = pid ? state.claimedIds.has(pid) : false;
    const canClaim = state.goalReached && !claimed;
    const lastCol = pid ? (state.lastCollectAt.get(pid) || 0) : 0;
    const collectCooldownMs = lastCol > 0
      ? Math.max(0, (lastCol + WORLD_EVENTS.COLLECT_COOLDOWN_MS) - tNow)
      : 0;
    const canCollect = win.active && collectCooldownMs === 0;

    return Object.assign({
      t: 'worldEvent',
      tNow,
      windowId: win.windowId,
      active: win.active,
      event: win.event,
      cycleEvent: win.cycleEvent,
      nextEvent: win.nextEvent,
      endsInMs: win.endsInMs,
      nextInMs: win.nextInMs,
      mods,
      community: {
        points: state.points,
        goal: state.goal,
        pct: Math.min(100, Math.floor((state.points / state.goal) * 100)),
        goalReached: state.goalReached,
        contributors: state.contributors.size,
      },
      claimed,
      canClaim,
      collectCooldownMs,
      canCollect,
    }, extra || {});
  }

  const handlers = {
    worldEventState(s) {
      if (!enabled) return err(s, 'World Events are disabled on this server.');
      if (!s || !s.p) return err(s, 'Not signed in.');
      send(s, statePayload(s));
    },

    worldEventCollect(s) {
      if (!enabled) return err(s, 'World Events are disabled on this server.');
      if (!s || !s.p || !s.p.id) return err(s, 'Not signed in.');

      const tNow = now();
      const win = syncWindow(tNow);
      if (!win.active || !win.event) {
        return err(s, 'No server-wide hype event is active right now.');
      }

      const pid = s.p.id;
      const lastCol = state.lastCollectAt.get(pid) || 0;
      const remMs = (lastCol + WORLD_EVENTS.COLLECT_COOLDOWN_MS) - tNow;
      if (lastCol > 0 && remMs > 0) {
        const secs = Math.ceil(remMs / 1000);
        return err(s, `Starfall Crystal cooldown: wait ${secs}s.`);
      }

      state.lastCollectAt.set(pid, tNow);
      const rate = getIncomeRate(s.p);
      const reward = WORLD_EVENTS.collectReward(win.event.id, rate); reward.cash = capCash(s.p, reward.cash);
      grantReward(s.p, reward);

      const contrib = contribute(s, WORLD_EVENTS.COLLECT_POINTS);

      if (toast) {
        const label = win.event.id === 'meteor_shower' ? '☄️ Starfall Crystal' : `${win.event.icon} Hype Crystal`;
        toast(s, `${label}: +$${reward.cash} & +${reward.dust} Dust (+${WORLD_EVENTS.COLLECT_POINTS} Server Hype)!`, 'good');
      }

      send(s, statePayload(s, {
        action: 'collect',
        reward,
        pointsAdded: WORLD_EVENTS.COLLECT_POINTS,
        justReached: contrib.justReached,
      }));
    },

    worldEventClaim(s) {
      if (!enabled) return err(s, 'World Events are disabled on this server.');
      if (!s || !s.p || !s.p.id) return err(s, 'Not signed in.');

      const tNow = now();
      syncWindow(tNow);

      if (state.points < state.goal || !state.goalReached) {
        return err(s, `Server Hype Goal not reached yet (${state.points}/${state.goal}).`);
      }

      const pid = s.p.id;
      if (state.claimedIds.has(pid)) {
        return err(s, 'You already claimed the Server Bonus Chest for this event window.');
      }

      state.claimedIds.add(pid);
      const rate = getIncomeRate(s.p);
      const reward = WORLD_EVENTS.bonusChestReward(rate); reward.cash = capCash(s.p, reward.cash);
      grantReward(s.p, reward);

      if (toast) {
        toast(s, `🎉 Claimed Server Bonus Chest: +$${reward.cash}, +${reward.dust} Dust & +1 Rare Key!`, 'good');
      }

      send(s, statePayload(s, {
        action: 'claim',
        reward,
      }));
    },
  };

  return {
    enabled,
    activeMods,
    contribute,
    statePayload,
    handlers,
  };
};
