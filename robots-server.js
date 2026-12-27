// 🤖 TOWER-WIDE ROBOT TEAM — server side (Phase 3 behind PADS_PROTO=1).
// Pattern matches pads-server.js & purr-server.js: makeRobots(ctx) -> { enabled, ensure, multFor, getConveyor, refreshConveyor, handlers }.
// Server-authoritative: validates switch, conveyor offers, cash (settled on p.padProto), merge eligibility, and slot caps.
// Player state p.robots = { slots: 3, inv: [], equipped: [] } lives at top-level on the player and survives prestige.
const ROBOTS = require('./shared/robots.js');
const PADS = require('./shared/pads.js');
const EMPIRE = require('./shared/empire.js');   /* FUN-F: R&D slot discount */
/* FUN-F: robots away on an unclaimed Expedition (empire-server.js) can't be merged or equipped */
const expBusy = (p) => { const b = new Set(); for (const ex of (p && p.empire && Array.isArray(p.empire.expeditions) ? p.empire.expeditions : [])) if (ex && !ex.claimed && Array.isArray(ex.robotUids)) for (const u of ex.robotUids) b.add(u); return b; };

module.exports = function makeRobots(ctx) {
  const { send, err, toast } = ctx || {};
  const enabled = typeof (ctx && ctx.enabled) === 'boolean' ? ctx.enabled : process.env.PADS_PROTO !== '0';
  const now = (ctx && typeof ctx.now === 'function') ? ctx.now : () => Date.now();
  const rng = (ctx && typeof ctx.rng === 'function') ? ctx.rng : Math.random;

  let uidSeq = 0;
  function nextUid() {
    uidSeq = (uidSeq + 1) % 10000000;
    return 'r_' + now().toString(36) + '_' + uidSeq + '_' + Math.floor(rng() * 0xffff).toString(16).padStart(4, '0');
  }

  // ---- Old-save safe default (survives prestige!) ----
  function ensure(p) {
    if (!p) return;
    if (!p.robots || typeof p.robots !== 'object') {
      p.robots = ROBOTS.newRobots();
      return;
    }
    const r = p.robots;
    const rawSlots = Number(r.slots);
    r.slots = Number.isInteger(rawSlots)
      ? Math.max(ROBOTS.MIN_SLOTS, Math.min(ROBOTS.MAX_SLOTS, rawSlots))
      : ROBOTS.MIN_SLOTS;

    const cleanInv = [];
    const seenUids = new Set();
    if (Array.isArray(r.inv)) {
      for (let i = 0; i < r.inv.length; i++) {
        const it = r.inv[i];
        if (!it || typeof it !== 'object' || !ROBOTS.robotById(it.id)) continue;
        let uid = (typeof it.uid === 'string' && it.uid.trim()) ? it.uid : nextUid();
        while (seenUids.has(uid)) uid = nextUid();
        seenUids.add(uid);
        const rawTier = Number(it.tier);
        const tier = Number.isInteger(rawTier) ? Math.max(1, Math.min(ROBOTS.MAX_TIER, rawTier)) : 1;
        cleanInv.push({ uid, id: it.id, tier });
      }
    }
    r.inv = cleanInv;

    const cleanEq = [];
    const seenEq = new Set();
    if (Array.isArray(r.equipped)) {
      for (let i = 0; i < r.equipped.length; i++) {
        const uid = r.equipped[i];
        if (typeof uid !== 'string' || !seenUids.has(uid) || seenEq.has(uid)) continue;
        seenEq.add(uid);
        cleanEq.push(uid);
        if (cleanEq.length >= r.slots) break;
      }
    }
    r.equipped = cleanEq;

    // R49 Milestone Team Perk Cards (survive prestige)
    const cleanCards = [];
    if (Array.isArray(r.cards)) {
      for (let i = 0; i < r.cards.length; i++) {
        if (ROBOTS.perkById(r.cards[i])) cleanCards.push(r.cards[i]);
      }
    }
    r.cards = cleanCards;

    if (Array.isArray(r.pendingDraft) && r.pendingDraft.length > 0) {
      const seenDraft = new Set();
      const cleanDraft = r.pendingDraft.filter((id) => ROBOTS.perkById(id) && !seenDraft.has(id) && seenDraft.add(id));
      r.pendingDraft = cleanDraft.length === ROBOTS.DRAFT_CHOICES ? cleanDraft : null;
    } else {
      r.pendingDraft = null;
    }

    const rawClaimed = Number(r.draftsClaimed);
    r.draftsClaimed = (Number.isInteger(rawClaimed) && rawClaimed >= r.cards.length) ? rawClaimed : r.cards.length;

    // B13/T33 Active Robot Cooldown Abilities (survive prestige)
    const cleanAb = {};
    if (r.abilities && typeof r.abilities === 'object') {
      for (let i = 0; i < ROBOTS.ABILITY_ORDER.length; i++) {
        const id = ROBOTS.ABILITY_ORDER[i];
        const st = r.abilities[id];
        if (!st || typeof st !== 'object') continue;
        const endsAt = Number(st.endsAt);
        const cdUntil = Number(st.cdUntil);
        const uses = Number(st.uses);
        cleanAb[id] = {
          endsAt: Number.isFinite(endsAt) && endsAt > 0 ? endsAt : 0,
          cdUntil: Number.isFinite(cdUntil) && cdUntil > 0 ? cdUntil : 0,
          uses: Number.isInteger(uses) && uses >= 0 ? uses : 0,
        };
      }
    }
    r.abilities = cleanAb;
  }

  function earnedDraftCount(p) {
    const unlocked = (p && p.padProto && Number.isInteger(p.padProto.unlockedFloors)) ? p.padProto.unlockedFloors : 1;
    return Math.floor(unlocked / ROBOTS.DRAFT_EVERY_FLOORS);
  }

  function draftsAvailable(p) {
    if (!p || !p.robots) return 0;
    const r = p.robots;
    const earned = earnedDraftCount(p);
    const claimed = Math.max(r.draftsClaimed || 0, (r.cards || []).length);
    const pendingCount = (Array.isArray(r.pendingDraft) && r.pendingDraft.length === ROBOTS.DRAFT_CHOICES) ? 1 : 0;
    return Math.max(pendingCount, earned - claimed);
  }

  function ensureCashWallet(p) {
    if (!p.padProto || typeof p.padProto !== 'object') {
      p.padProto = PADS.newProto(now());
    }
    PADS.linkWallet(p);
    PADS.settle(p.padProto, now(), (tid) => multFor(p, tid));
    return p.padProto;
  }

  // ---- Live Lobby Robot Conveyor (4 rolling offers) ----
  const conveyor = [];

  function refreshConveyor(force) {
    const tNow = now();
    if (force) {
      conveyor.length = 0;
    } else {
      for (let i = conveyor.length - 1; i >= 0; i--) {
        if (!conveyor[i] || conveyor[i].expiresAt <= tNow) conveyor.splice(i, 1);
      }
    }
    let added = 0;
    let changed = force;
    while (conveyor.length < ROBOTS.CONVEYOR_SIZE) {
      const offer = ROBOTS.rollConveyor(rng, tNow);
      // Stagger initial batch slightly so offers rotate smoothly instead of expiring together.
      if (force || added > 0) {
        offer.expiresAt = tNow + ROBOTS.CONVEYOR_TTL_MS + added * 8000;
      }
      conveyor.push(offer);
      added++;
      changed = true;
    }
    if (changed && !force && ctx && typeof ctx.onConveyorChange === 'function') {
      ctx.onConveyorChange(conveyor.map((o) => ({ ...o })));
    }
    return conveyor;
  }

  function getConveyor() {
    refreshConveyor(false);
    return conveyor.map((o) => ({ ...o }));
  }

  if (enabled && !(ctx && ctx.noTimer)) {
    refreshConveyor(true);
    const intervalMs = Math.max(1000, +(process.env.ROBOTS_CONVEYOR_TICK_MS || 5000));
    setInterval(() => {
      refreshConveyor(false);
    }, intervalMs).unref?.();
  }

  // ---- Multiplier & ability hooks for pads-server.js ----
  function abilityMults(p, tNow) {
    if (!enabled || !p || !p.robots) {
      return { speedMult: 1, valueMult: 1, costMult: 1, activeIds: [] };
    }
    return ROBOTS.abilityMults(p.robots, typeof tNow === 'number' ? tNow : now());
  }

  function multFor(p, themeId) {
    if (!enabled || !p) return 1;
    if (!p.robots) return 1;
    const base = ROBOTS.teamMult(p.robots, themeId);
    const ab = ROBOTS.abilityMults(p.robots, now());
    return Math.round(base * ab.speedMult * ab.valueMult * 10000) / 10000;
  }

  function allMults(p) {
    const out = { all: multFor(p, 'all') };
    for (let i = 0; i < ROBOTS.THEME_IDS.length; i++) {
      const tid = ROBOTS.THEME_IDS[i];
      out[tid] = multFor(p, tid);
    }
    return out;
  }

  function statePayload(s, extra) {
    const p = s.p;
    ensure(p);
    const pr = ensureCashWallet(p);
    const r = p.robots;
    const tNow = now();
    const abMults = ROBOTS.abilityMults(r, tNow);
    const offers = getConveyor().map((o) => ({
      ...o,
      baseCost: o.cost,
      cost: ROBOTS.conveyorCostFor(o.cost, r.cards, abMults.costMult),
    }));
    const rawSlotCost = ROBOTS.nextSlotCost(r.slots);
    const nextSlotCost = rawSlotCost === null ? null : Math.max(1, Math.round(rawSlotCost * abMults.costMult * (1 - Math.min(0.5, EMPIRE.rdEffects(p.empire && p.empire.rd).mergeCashDiscount || 0))));   /* FUN-F: same R&D discount as roboUnlockSlot */
    const claimed = Math.max(r.draftsClaimed || 0, r.cards.length);
    return {
      t: 'roboState',
      enabled,
      slots: r.slots,
      maxSlots: ROBOTS.MAX_SLOTS,
      nextSlotCost,
      inv: r.inv.map((it) => ({ ...it })),
      away: [...expBusy(p)],   /* 🧭 FUN-I: robots out on an Expedition */
      equipped: r.equipped.slice(),
      cards: r.cards.slice(),
      cardTotals: ROBOTS.cardTotals(r.cards),
      pendingDraft: r.pendingDraft ? r.pendingDraft.slice() : null,
      draftsAvailable: draftsAvailable(p),
      nextDraftFloor: (claimed + 1) * ROBOTS.DRAFT_EVERY_FLOORS,
      abilities: ROBOTS.abilityStatus(r, tNow),
      abilityMults: abMults,
      conveyor: offers,
      mergeable: ROBOTS.findMergeable(r.inv),
      mults: allMults(p),
      cash: Math.floor(pr.cash * 100) / 100,
      tNow,
      ...extra,
    };
  }

  // Performs one 3-into-1 merge for (id, tier) and keeps p.robots.equipped clean.
  function mergeOneGroup(r, id, tier, busy) {
    if (!ROBOTS.robotById(id) || !Number.isInteger(tier) || tier < 1 || tier >= ROBOTS.MAX_TIER) return null;
    const equippedSet = new Set(r.equipped);
    const matches = r.inv.filter((it) => it.id === id && it.tier === tier && !(busy && busy.has(it.uid)));
    if (matches.length < ROBOTS.MERGE_COUNT) return null;

    // Prefer consuming unequipped duplicates first so equipped robots stay stable if >3 exist.
    matches.sort((a, b) => (equippedSet.has(a.uid) ? 1 : 0) - (equippedSet.has(b.uid) ? 1 : 0));
    const consumed = matches.slice(0, ROBOTS.MERGE_COUNT);
    const consumedUids = new Set(consumed.map((it) => it.uid));

    r.inv = r.inv.filter((it) => !consumedUids.has(it.uid));
    const created = { uid: nextUid(), id, tier: tier + 1 };
    r.inv.push(created);

    // Cleanly update equipped: replace first consumed equipped slot with the merged robot, remove others.
    let replaced = false;
    const nextEq = [];
    for (let i = 0; i < r.equipped.length; i++) {
      const uid = r.equipped[i];
      if (consumedUids.has(uid)) {
        if (!replaced) {
          nextEq.push(created.uid);
          replaced = true;
        }
      } else {
        nextEq.push(uid);
      }
    }
    if (!replaced && nextEq.length < r.slots) {
      nextEq.push(created.uid);
    }
    r.equipped = nextEq.slice(0, r.slots);
    return created;
  }

  const handlers = {
    roboState(s) {
      if (!enabled) return err(s, 'Robot team is disabled on this server.');
      ensure(s.p);
      send(s, statePayload(s));
    },

    roboBuy(s, m) {
      if (!enabled) return err(s, 'Robot team is disabled on this server.');
      const cid = m && typeof m.cid === 'string' ? m.cid : '';
      if (!cid) return err(s, 'Missing conveyor offer id.');
      ensure(s.p);
      const pr = ensureCashWallet(s.p);
      refreshConveyor(false);

      const idx = conveyor.findIndex((o) => o.cid === cid);
      if (idx < 0) return err(s, 'That robot is no longer on the conveyor.');
      const offer = conveyor[idx];
      const abMults = ROBOTS.abilityMults(s.p.robots, now());
      const finalCost = ROBOTS.conveyorCostFor(offer.cost, s.p.robots.cards, abMults.costMult);

      if (pr.cash + 1e-6 < finalCost) {
        return err(s, `Need $${finalCost} (you have $${Math.floor(pr.cash)}).`);
      }

      pr.cash = Math.max(0, pr.cash - finalCost);
      conveyor.splice(idx, 1);
      // Roll a fresh replacement offer onto the lobby conveyor immediately (boosted by Lucky Scanner).
      const rareOdds = ROBOTS.cardTotals(s.p.robots.cards).rareOdds;
      conveyor.push(ROBOTS.rollConveyor(rng, now(), rareOdds));

      const r = s.p.robots;
      const inst = { uid: nextUid(), id: offer.id, tier: 1 };
      r.inv.push(inst);

      let autoEquipped = false;
      if (r.equipped.length < r.slots) {
        r.equipped.push(inst.uid);
        autoEquipped = true;
      }

      if (toast) toast(s, `${offer.icon} Bought ${offer.name}!`, 'good');
      if (ctx && typeof ctx.onConveyorChange === 'function') {
        ctx.onConveyorChange(conveyor.map((o) => ({ ...o })));
      }
      send(s, statePayload(s, { action: 'buy', bought: { ...inst }, autoEquipped }));
    },

    roboEquipBest(s, m) {
      if (!enabled) return err(s, 'Robot team is disabled on this server.');
      ensure(s.p);
      const r = s.p.robots;
      const themeId = m && typeof m.theme === 'string' ? m.theme : undefined;
      const busy = expBusy(s.p);
      r.equipped = ROBOTS.equipBest(r.inv.filter((it) => !busy.has(it.uid)), r.slots, themeId);
      send(s, statePayload(s, { action: 'equipBest' }));
    },

    roboMerge(s, m) {
      if (!enabled) return err(s, 'Robot team is disabled on this server.');
      ensure(s.p);
      const r = s.p.robots;
      const merged = [], busy = expBusy(s.p);

      if (m && m.all === true) {
        // Cascade all eligible groups (e.g. 9x Tier 1 -> 3x Tier 2 -> 1x Tier 3) in one click.
        let guard = 0;
        while (guard++ < 500) {
          const groups = ROBOTS.findMergeable(r.inv.filter((it) => !busy.has(it.uid)));
          if (!groups.length) break;
          let didAny = false;
          for (let i = 0; i < groups.length; i++) {
            const g = groups[i];
            const created = mergeOneGroup(r, g.id, g.tier, busy);
            if (created) {
              merged.push({ ...created });
              didAny = true;
            }
          }
          if (!didAny) break;
        }
        if (!merged.length) return err(s, 'No robots ready to merge.');
      } else {
        const id = m && typeof m.id === 'string' ? m.id : '';
        const tier = m && Number.isInteger(m.tier) ? m.tier : 1;
        if (!ROBOTS.robotById(id)) return err(s, 'Unknown robot type.');
        if (tier < 1 || tier >= ROBOTS.MAX_TIER) return err(s, 'Robot is already at maximum tier.');
        const created = mergeOneGroup(r, id, tier, busy);
        if (!created) return err(s, 'Need 3 identical robots to merge.');
        merged.push({ ...created });
      }

      if (toast) toast(s, `✨ Merged ${merged.length} upgraded robot${merged.length > 1 ? 's' : ''}!`, 'good');
      send(s, statePayload(s, { action: 'merge', merged }));
    },

    roboUnlockSlot(s) {
      if (!enabled) return err(s, 'Robot team is disabled on this server.');
      ensure(s.p);
      const r = s.p.robots;
      if (r.slots >= ROBOTS.MAX_SLOTS) return err(s, `All ${ROBOTS.MAX_SLOTS} robot slots are already unlocked.`);
      const rawCost = ROBOTS.nextSlotCost(r.slots);
      const abMults = ROBOTS.abilityMults(r, now());
      const rdDisc = Math.min(0.5, EMPIRE.rdEffects(s.p.empire && s.p.empire.rd).mergeCashDiscount || 0);   /* FUN-F: R&D Robot Merge Discount */
      const cost = Math.max(1, Math.round(rawCost * abMults.costMult * (1 - rdDisc)));
      const pr = ensureCashWallet(s.p);
      if (pr.cash + 1e-6 < cost) {
        return err(s, `Need $${cost} to unlock slot #${r.slots + 1} (you have $${Math.floor(pr.cash)}).`);
      }

      pr.cash = Math.max(0, pr.cash - cost);
      r.slots += 1;
      if (toast) toast(s, `🤖 Unlocked Robot Team Slot #${r.slots}!`, 'good');
      send(s, statePayload(s, { action: 'unlockSlot', unlockedSlot: r.slots }));
    },

    // R49: Open/roll a 1-of-3 Team Perk Card Draft earned every 3 unlocked floors (Floors 3, 6, 9, …)
    roboDraft(s) {
      if (!enabled) return err(s, 'Robot team is disabled on this server.');
      ensure(s.p);
      const r = s.p.robots;
      if (Array.isArray(r.pendingDraft) && r.pendingDraft.length === ROBOTS.DRAFT_CHOICES) {
        send(s, statePayload(s, { action: 'draft' }));
        return;
      }
      if (draftsAvailable(s.p) <= 0) {
        const nextF = (Math.max(r.draftsClaimed || 0, r.cards.length) + 1) * ROBOTS.DRAFT_EVERY_FLOORS;
        return err(s, `Unlock Floor ${nextF} to earn your next Team Perk Card Draft.`);
      }
      r.pendingDraft = ROBOTS.rollDraftChoices(rng);
      send(s, statePayload(s, { action: 'draft' }));
    },

    // R49: Pick 1 of the 3 pending Team Perk Cards (stacks permanently, survives prestige!)
    roboPickCard(s, m) {
      if (!enabled) return err(s, 'Robot team is disabled on this server.');
      ensure(s.p);
      const r = s.p.robots;
      const cardId = m && typeof m.cardId === 'string' ? m.cardId : '';
      if (!Array.isArray(r.pendingDraft) || r.pendingDraft.length !== ROBOTS.DRAFT_CHOICES) {
        return err(s, 'No active perk draft. Open a Team Perk Draft first.');
      }
      if (!r.pendingDraft.includes(cardId)) {
        return err(s, 'Invalid perk card choice for this draft.');
      }
      const card = ROBOTS.perkById(cardId);
      if (!card) return err(s, 'Unknown perk card.');

      // Settle elapsed income at previous multiplier before applying the new perk card.
      ensureCashWallet(s.p);

      r.cards.push(cardId);
      r.draftsClaimed = Math.max(r.draftsClaimed || 0, r.cards.length - 1) + 1;
      r.pendingDraft = null;

      if (toast) toast(s, `${card.icon} Team Perk Unlocked: ${card.name} (${card.desc})!`, 'good');
      send(s, statePayload(s, { action: 'pickCard', pickedCard: cardId }));
    },

    // B13/T33: Activate a Robot Cooldown Ability (overclock / appraise / bargain)
    roboAbility(s, m) {
      if (!enabled) return err(s, 'Robot team is disabled on this server.');
      ensure(s.p);
      const id = m && typeof m.id === 'string' ? m.id : '';
      const def = ROBOTS.abilityById(id);
      if (!def) return err(s, 'Unknown robot ability.');
      const r = s.p.robots;
      if (!ROBOTS.abilityUnlocked(r, id)) {
        return err(s, `${def.name} is locked (${def.reqText}).`);
      }
      const tNow = now();
      const cur = r.abilities[id] || { endsAt: 0, cdUntil: 0, uses: 0 };
      if (cur.endsAt > tNow) {
        return err(s, `${def.name} is already active (${Math.ceil((cur.endsAt - tNow) / 1000)}s left).`);
      }
      if (cur.cdUntil > tNow) {
        return err(s, `${def.name} is on cooldown (${Math.ceil((cur.cdUntil - tNow) / 1000)}s left).`);
      }

      // Settle elapsed income at previous multiplier before activating the boost.
      ensureCashWallet(s.p);

      r.abilities[id] = {
        endsAt: tNow + def.durMs,
        cdUntil: tNow + def.cdMs,
        uses: (cur.uses || 0) + 1,
      };

      if (toast) toast(s, `${def.icon} ${def.name} activated! (${def.desc})`, 'good');
      send(s, statePayload(s, { action: 'ability', abilityId: id, sfx: 'overdrive' }));
    },
  };

  return { enabled, ensure, multFor, abilityMults, getConveyor, refreshConveyor, handlers };
};
