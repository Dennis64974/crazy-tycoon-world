// 🏛️ EMPIRE SYSTEMS — server side (B11 Achievement Polish, B16/T38 R&D Tech Tree,
// B29/T37 Co-Op Tower Contracts, B32 Timed Robot Biome Expeditions).
// Pattern matches robots-server.js & raid-server.js:
//   makeEmpire(ctx) -> { ensure, polishMult, rdEffects, getContract, handlers }.
// Player state p.empire = EMPIRE.newEmpire() lives at top-level on the player and is old-save safe.
'use strict';

const EMPIRE = require('./shared/empire.js');
const ROBOTS = require('./shared/robots.js');

const MAX_CLAIMED_EXP_HISTORY = 100;

module.exports = function makeEmpire(ctx) {
  const c = ctx || {};
  const send = typeof c.send === 'function' ? c.send : () => {};
  const err = typeof c.err === 'function' ? c.err : () => {};
  const toast = typeof c.toast === 'function' ? c.toast : () => {};
  const now = typeof c.now === 'function' ? c.now : () => Date.now();
  const rng = typeof c.rng === 'function' ? c.rng : Math.random;
  const giveKey = typeof c.giveKey === 'function'
    ? c.giveKey
    : (p, kind, n = 1) => {
        if (!p.keys || typeof p.keys !== 'object') p.keys = {};
        p.keys[kind] = (p.keys[kind] || 0) + n;
      };

  // Active & recently-expired Co-Op contracts keyed by uppercase 6-char code.
  const contracts = (c.contracts && typeof c.contracts.get === 'function') ? c.contracts : new Map();   /* 🤝 FUN-E: server.js passes a store over W.coops (saved) */

  let expSeq = 0;
  function nextExpId() {
    expSeq = (expSeq + 1) % 10000000;
    return 'exp_' + now().toString(36) + '_' + expSeq + '_' + Math.floor(rng() * 0xffff).toString(16).padStart(4, '0');
  }

  function uniqueContractCode() {
    for (let i = 0; i < 32; i++) {
      const code = EMPIRE.makeContractCode(rng);
      if (!contracts.has(code)) return code;
    }
    return EMPIRE.makeContractCode(rng) + String(contracts.size);
  }

  // ---- Old-save safe initializer ----
  function ensure(p) {
    if (!p || typeof p !== 'object') return null;
    if (!p.empire || typeof p.empire !== 'object') {
      p.empire = EMPIRE.newEmpire();
      return p.empire;
    }
    const e = p.empire;

    // Sanitize R&D map
    const cleanRd = {};
    if (e.rd && typeof e.rd === 'object') {
      const keys = Object.keys(e.rd);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (e.rd[k] && EMPIRE.rdNodeById(k)) cleanRd[k] = true;
      }
    }
    e.rd = cleanRd;

    const rawSpent = Number(e.samplesSpent);
    e.samplesSpent = Number.isFinite(rawSpent) && rawSpent >= 0 ? Math.floor(rawSpent) : 0;

    const rawBonus = Number(e.bonusSamples);
    e.bonusSamples = Number.isFinite(rawBonus) && rawBonus >= 0 ? Math.floor(rawBonus) : 0;

    const cleanExps = [];
    if (Array.isArray(e.expeditions)) {
      for (let i = 0; i < e.expeditions.length; i++) {
        const ex = e.expeditions[i];
        if (!ex || typeof ex !== 'object') continue;
        if (typeof ex.expId !== 'string' || !ex.expId) continue;
        if (!EMPIRE.biomeById(ex.biomeId) || !EMPIRE.durationByKey(ex.durationKey)) continue;
        if (!Array.isArray(ex.robotUids) || ex.robotUids.length === 0) continue;
        cleanExps.push({
          expId: ex.expId,
          biomeId: ex.biomeId,
          durationKey: ex.durationKey,
          robotUids: ex.robotUids.filter((u) => typeof u === 'string' && u.length > 0),
          teamPower: Number.isFinite(Number(ex.teamPower)) ? Number(ex.teamPower) : 0,
          startedAt: Number.isFinite(Number(ex.startedAt)) ? Number(ex.startedAt) : now(),
          endsAt: Number.isFinite(Number(ex.endsAt)) ? Number(ex.endsAt) : now(),
          claimed: Boolean(ex.claimed),
        });
      }
    }
    e.expeditions = cleanExps;

    e.claimedExpIds = Array.isArray(e.claimedExpIds)
      ? e.claimedExpIds.filter((id) => typeof id === 'string').slice(-MAX_CLAIMED_EXP_HISTORY)
      : [];

    const rawCompleted = Number(e.expCompleted);
    e.expCompleted = Number.isFinite(rawCompleted) && rawCompleted >= 0 ? Math.floor(rawCompleted) : 0;

    e.coopId = (typeof e.coopId === 'string' && e.coopId.trim()) ? e.coopId.trim().toUpperCase() : null;
    return e;
  }

  // ---- Economy / cross-system hooks ----
  function polishMult(p) {
    if (!p || typeof p !== 'object') return 1;
    return EMPIRE.polishMult(p.ach);
  }

  function rdEffects(p) {
    if (!p || typeof p !== 'object') return EMPIRE.rdEffects(null);
    ensure(p);
    return EMPIRE.rdEffects(p.empire.rd);
  }

  function getContract(code) {
    if (typeof code !== 'string') return null;
    return contracts.get(code.trim().toUpperCase()) || null;
  }

  function busyRobotUids(p) {
    const busy = new Set();
    const exps = (p.empire && Array.isArray(p.empire.expeditions)) ? p.empire.expeditions : [];
    for (let i = 0; i < exps.length; i++) {
      if (exps[i].claimed) continue;
      const uids = exps[i].robotUids || [];
      for (let j = 0; j < uids.length; j++) busy.add(uids[j]);
    }
    return busy;
  }

  function serializeCoop(contract, playerId, tNow) {
    if (!contract) return null;
    const memberList = Object.values(contract.members).map((mem) => ({
      id: mem.id,
      name: mem.name,
      contributed: mem.contributed,
      joinedAt: mem.joinedAt,
    }));
    return {
      code: contract.code,
      tier: contract.tier,
      solo: contract.solo,
      hostId: contract.hostId,
      createdAt: contract.createdAt,
      expiresAt: contract.expiresAt,
      expired: tNow >= contract.expiresAt,
      goal: contract.goal,
      progress: contract.progress,
      maxPlayers: contract.maxPlayers,
      members: memberList,
      milestones: EMPIRE.coopMilestoneStatus(contract, playerId),
    };
  }

  function statePayload(s, extra) {
    const p = s.p;
    ensure(p);
    const tNow = now();
    const samples = EMPIRE.codexSampleBudget(p);
    const contract = p.empire.coopId ? getContract(p.empire.coopId) : null;
    return {
      t: 'empireState',
      rd: { ...p.empire.rd },
      rdEffects: EMPIRE.rdEffects(p.empire.rd),
      samples,
      expeditions: p.empire.expeditions.map((ex) => ({
        ...ex,
        robotUids: ex.robotUids.slice(),
        ready: !ex.claimed && tNow >= ex.endsAt,
      })),
      expCompleted: p.empire.expCompleted,
      busyRobotUids: Array.from(busyRobotUids(p)),
      polishMult: EMPIRE.polishMult(p.ach),
      polishBonus: EMPIRE.polishBonus(p.ach),
      achCount: EMPIRE.countAchievements(p.ach),
      coop: serializeCoop(contract, p.id, tNow),
      tNow,
      ...extra,
    };
  }

  function awardShards(p, amount) {
    if (amount <= 0) return;
    if (p.mine && typeof p.mine === 'object') {
      p.mine.shards = (p.mine.shards || 0) + amount;
    } else {
      p.shards = (p.shards || 0) + amount;
    }
  }

  /* 🧭 FUN-I: the little `me.exp` field (badge + "your robots are back" toast): how many are out, how many wait, ms to the next one */
  function meOf(p) {
    const list = p && p.empire && Array.isArray(p.empire.expeditions) ? p.empire.expeditions : [], t = now(); let ready = 0, next = 0;
    for (const ex of list) { if (ex.claimed) continue; const left = ex.endsAt - t; if (left <= 0) ready++; else if (!next || left < next) next = left; }
    return { n: list.length, ready, next, rank: typeof c.rankCost === 'function' ? c.rankCost(p) : 0 };
  }

  // ---- Server-authoritative handlers ----
  const handlers = {
    empireState(s) {
      if (!s || !s.p) return;
      ensure(s.p);
      send(s, statePayload(s));
    },

    // B16 / T38: Buy permanent R&D Tech Node { id }
    rdBuy(s, m) {
      if (!s || !s.p) return;
      const p = s.p;
      ensure(p);
      const id = m && typeof m.id === 'string' ? m.id.trim() : '';
      if (!id) return err(s, 'Missing R&D tech node id.');

      const samples = EMPIRE.codexSampleBudget(p);
      const check = EMPIRE.rdCanBuy(p.empire.rd, id, samples.available);
      if (!check.ok) {
        return err(s, check.reason);
      }

      p.empire.samplesSpent += check.cost;
      p.empire.rd[check.node.id] = true;
      toast(s, `🧬 Researched ${check.node.name}!`, 'good');
      send(s, statePayload(s, { boughtRd: check.node.id }));
    },

    // B32: Start timed Robot Biome Expedition { biomeId, durationKey, robotUids }
    expStart(s, m) {
      if (!s || !s.p) return;
      const p = s.p;
      ensure(p);

      const biomeId = m && typeof m.biomeId === 'string' ? m.biomeId.trim() : '';
      const durationKey = m && typeof m.durationKey === 'string' ? m.durationKey.trim() : '';
      const robotUids = m && Array.isArray(m.robotUids) ? m.robotUids : null;

      const biome = EMPIRE.biomeById(biomeId);
      if (!biome) return err(s, 'Unknown expedition biome.');
      const dur = EMPIRE.durationByKey(durationKey);
      if (!dur) return err(s, 'Invalid expedition duration.');

      if (!robotUids || robotUids.length < EMPIRE.MIN_ROBOTS_PER_EXP || robotUids.length > EMPIRE.MAX_ROBOTS_PER_EXP) {
        return err(s, `Select between ${EMPIRE.MIN_ROBOTS_PER_EXP} and ${EMPIRE.MAX_ROBOTS_PER_EXP} spare robots.`);
      }

      const activeCount = p.empire.expeditions.filter((ex) => !ex.claimed).length;
      if (activeCount >= EMPIRE.MAX_ACTIVE_EXPEDITIONS) {
        return err(s, `Maximum of ${EMPIRE.MAX_ACTIVE_EXPEDITIONS} active expeditions reached.`);
      }

      if (!p.robots || !Array.isArray(p.robots.inv)) {
        return err(s, 'No robots available in inventory.');
      }

      const invByUid = new Map();
      for (let i = 0; i < p.robots.inv.length; i++) {
        const bot = p.robots.inv[i];
        if (bot && typeof bot.uid === 'string') invByUid.set(bot.uid, bot);
      }
      const equippedSet = new Set(Array.isArray(p.robots.equipped) ? p.robots.equipped : []);
      const busySet = busyRobotUids(p);
      const chosenSet = new Set();
      const chosenBots = [];

      for (let i = 0; i < robotUids.length; i++) {
        const uid = robotUids[i];
        if (typeof uid !== 'string' || !uid) return err(s, 'Invalid robot uid.');
        if (chosenSet.has(uid)) return err(s, 'Duplicate robot selected.');
        const bot = invByUid.get(uid);
        if (!bot) return err(s, 'Robot not found in inventory.');
        if (equippedSet.has(uid)) return err(s, 'Equipped robots cannot be sent on expeditions.');
        if (busySet.has(uid)) return err(s, 'Robot is already on an expedition.');
        chosenSet.add(uid);
        chosenBots.push(bot);
      }

      const teamPower = EMPIRE.expeditionTeamPower(chosenBots, ROBOTS);
      if (teamPower < biome.minPower) {
        return err(s, `${biome.name} requires at least ${biome.minPower} team power (team has ${teamPower}).`);
      }

      const tNow = now();
      const durationMs = EMPIRE.expeditionDurationMs(durationKey, p.empire.rd);
      const exp = {
        expId: nextExpId(),
        biomeId: biome.id,
        durationKey: dur.key,
        robotUids: robotUids.slice(),
        teamPower,
        startedAt: tNow,
        endsAt: tNow + durationMs,
        claimed: false,
      };
      p.empire.expeditions.push(exp);
      toast(s, `${biome.icon} Sent ${chosenBots.length} robot(s) to ${biome.name} (${dur.label}).`, 'good');
      send(s, statePayload(s, { startedExpId: exp.expId }));
    },

    // B32: Claim finished Robot Biome Expedition { expId }
    expClaim(s, m) {
      if (!s || !s.p) return;
      const p = s.p;
      ensure(p);

      const expId = m && typeof m.expId === 'string' ? m.expId.trim() : '';
      if (!expId) return err(s, 'Missing expedition id.');

      if (p.empire.claimedExpIds.includes(expId)) {
        return err(s, 'Expedition rewards already claimed.');
      }

      const idx = p.empire.expeditions.findIndex((ex) => ex.expId === expId);
      if (idx === -1) return err(s, 'Expedition not found.');

      const exp = p.empire.expeditions[idx];
      if (exp.claimed) return err(s, 'Expedition rewards already claimed.');

      const tNow = now();
      if (tNow < exp.endsAt) {
        const remSec = Math.ceil((exp.endsAt - tNow) / 1000);
        return err(s, `Expedition still in progress (${remSec}s remaining).`);
      }

      // Mark claimed & remove from active list BEFORE awarding so robots are freed and double-claim is impossible.
      exp.claimed = true;
      p.empire.expeditions.splice(idx, 1);
      p.empire.claimedExpIds.push(expId);
      if (p.empire.claimedExpIds.length > MAX_CLAIMED_EXP_HISTORY) {
        p.empire.claimedExpIds.splice(0, p.empire.claimedExpIds.length - MAX_CLAIMED_EXP_HISTORY);
      }
      p.empire.expCompleted += 1;

      const rewards = EMPIRE.calcExpeditionRewards(exp.biomeId, exp.durationKey, exp.teamPower, rng);
      const rdFx = EMPIRE.rdEffects(p.empire.rd);
      if (rdFx.masteryXpMult > 1) {
        rewards.robotXp = Math.round(rewards.robotXp * rdFx.masteryXpMult);
      }
      const units = rewards.cash / EMPIRE.biomeById(exp.biomeId).baseCash, bio = EMPIRE.biomeById(exp.biomeId);   // FUN-I: same formula as EMPIRE.expeditionPreview (the screen shows it before sending)
      if (typeof c.rewardCash === 'function') rewards.cash = c.rewardCash(p, rewards.cash, bio.cashSecs * units);   // scales with tower income
      if (typeof c.rankCost === 'function') rewards.shards = Math.max(rewards.shards, Math.round(bio.shardShare * c.rankCost(p) * units));   // ...and with your mine rank
      p.cash = (p.cash || 0) + rewards.cash;
      awardShards(p, rewards.shards);
      p.dust = (p.dust || 0) + rewards.dust;
      if (rewards.keys > 0) {
        giveKey(p, rewards.keyKind, rewards.keys);
      }

      // Grant Robot XP to participating robots still in inventory
      if (p.robots && Array.isArray(p.robots.inv) && exp.robotUids.length > 0) {
        const perBotXp = Math.max(1, Math.round(rewards.robotXp / exp.robotUids.length));
        const uidSet = new Set(exp.robotUids);
        for (let i = 0; i < p.robots.inv.length; i++) {
          const bot = p.robots.inv[i];
          if (bot && uidSet.has(bot.uid)) {
            bot.xp = (bot.xp || 0) + perBotXp;
          }
        }
      }

      const fm = typeof c.fmt === 'function' ? c.fmt : String;
      toast(s, `🎁 ${bio.icon} ${bio.name}: +$${fm(rewards.cash)} · +${fm(rewards.shards)} Shards · +${fm(rewards.dust)} Dust${rewards.keys ? ` · +${rewards.keys} ${rewards.keyKind} key${rewards.keys > 1 ? 's' : ''}` : ''}`, 'good');
      send(s, statePayload(s, { claimedExpId: expId, lastRewards: rewards }));
    },

    // B29 / T37: Create a 24h Co-Op Tower Contract { tier, solo? }
    coopCreate(s, m) {
      if (!s || !s.p) return;
      const p = s.p;
      ensure(p);
      const tNow = now();

      // If player is in an active (non-expired) contract, reject; if expired, allow creating a fresh one.
      if (p.empire.coopId) {
        const existing = getContract(p.empire.coopId);
        if (existing && tNow < existing.expiresAt) {
          return err(s, 'Already in an active Co-Op contract.');
        }
        p.empire.coopId = null;
      }

      let tierId = (m && m.solo === true)
        ? 'solo'
        : (m && typeof m.tier === 'string' && m.tier.trim() ? m.tier.trim().toLowerCase() : 'bronze');
      const tierDef = EMPIRE.coopTierById(tierId);
      if (!tierDef) return err(s, 'Invalid Co-Op contract tier.');

      const code = uniqueContractCode();
      const contract = {
        code,
        tier: tierDef.id,
        solo: Boolean(tierDef.solo),
        maxPlayers: tierDef.maxPlayers,
        hostId: p.id,
        createdAt: tNow,
        expiresAt: tNow + EMPIRE.COOP_DURATION_MS,
        goal: tierDef.goal,
        progress: 0,
        members: {
          [p.id]: {
            id: p.id,
            name: p.name || String(p.id),
            contributed: 0,
            joinedAt: tNow,
          },
        },
        claimed: {
          [p.id]: {},
        },
      };
      contracts.set(code, contract);
      p.empire.coopId = code;

      toast(s, `🤝 Created ${tierDef.name} (${code}).`, 'good');
      if (typeof c.onCoopCreate === 'function') c.onCoopCreate(s, contract, tierDef);   /* 🤝 FUN-E: announce crews */
      send(s, statePayload(s, { createdCoop: code }));
    },

    // B29 / T37: Join an existing Co-Op Tower Contract { code }
    coopJoin(s, m) {
      if (!s || !s.p) return;
      const p = s.p;
      ensure(p);
      const tNow = now();

      const rawCode = m && typeof m.code === 'string' ? m.code.trim().toUpperCase() : '';
      if (!rawCode) return err(s, 'Missing contract code.');

      const contract = getContract(rawCode);
      if (!contract) return err(s, 'Co-Op contract not found.');
      if (tNow >= contract.expiresAt) return err(s, 'Co-Op contract has expired.');
      if (contract.solo) return err(s, 'Cannot join a solo contract.');

      if (contract.members[p.id]) {
        return err(s, 'You are already in this Co-Op contract.');
      }

      if (p.empire.coopId) {
        const cur = getContract(p.empire.coopId);
        if (cur && tNow < cur.expiresAt) {
          return err(s, 'Already in another active Co-Op contract.');
        }
      }

      const memberCount = Object.keys(contract.members).length;
      if (memberCount >= contract.maxPlayers) {
        return err(s, `Co-Op contract is full (max ${contract.maxPlayers} players).`);
      }

      contract.members[p.id] = {
        id: p.id,
        name: p.name || String(p.id),
        contributed: 0,
        joinedAt: tNow,
      };
      contract.claimed[p.id] = contract.claimed[p.id] || {};
      p.empire.coopId = contract.code;

      toast(s, `🤝 Joined Co-Op contract ${contract.code}!`, 'good');
      send(s, statePayload(s, { joinedCoop: contract.code }));
    },

    // B29 / T37: Contribute progress to active Co-Op contract { amount }
    coopContribute(s, m) {
      if (!s || !s.p) return;
      const p = s.p;
      ensure(p);
      const tNow = now();

      if (!p.empire.coopId) return err(s, 'Not in a Co-Op contract.');
      const contract = getContract(p.empire.coopId);
      if (!contract || !contract.members[p.id]) {
        p.empire.coopId = null;
        return err(s, 'Co-Op contract not found.');
      }
      if (tNow >= contract.expiresAt) {
        return err(s, 'Co-Op contract has expired.');
      }

      const rawAmount = Number(m && m.amount);
      if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
        return err(s, 'Contribution amount must be positive.');
      }
      const amount = Math.floor(rawAmount);
      if (amount <= 0) return err(s, 'Contribution amount must be at least 1.');
      if (!process.env.SOCIAL_TEST) return err(s, 'Contracts fill up by playing: mining, Basement kills, floors, upgrades, climbs and dailies all count.');   /* 🤝 FUN-E: it used to add any amount for free */

      contract.progress += amount;
      contract.members[p.id].contributed += amount;
      send(s, statePayload(s, { contributed: amount }));
    },

    // 🤝 FUN-E: open crew contracts anyone can join (not solo, not full, not expired)
    coopList(s) {
      if (!s || !s.p) return;
      ensure(s.p);
      const tNow = now(), list = [];
      for (const ct of Array.from(contracts.values())) {
        if (!ct || tNow >= ct.expiresAt + 86400000) { if (ct) contracts.delete(ct.code); continue; }   // forget day-old expired ones
        const n = Object.keys(ct.members).length;
        if (ct.solo || tNow >= ct.expiresAt || n >= ct.maxPlayers || ct.progress >= ct.goal || ct.members[s.p.id]) continue;
        const host = ct.members[ct.hostId];
        list.push({ code: ct.code, tier: ct.tier, name: (EMPIRE.coopTierById(ct.tier) || {}).name || ct.tier, n, max: ct.maxPlayers, progress: ct.progress, goal: ct.goal, host: host ? host.name : '?', ends: ct.expiresAt });
      }
      list.sort((a, b) => b.n - a.n || b.progress / b.goal - a.progress / a.goal);
      send(s, { t: 'coopList', list: list.slice(0, 8) });
    },

    // 🤝 FUN-E: leave your contract (its progress stays for the others; rewards you claimed stay claimed)
    coopLeave(s) {
      if (!s || !s.p) return;
      const p = s.p;
      ensure(p);
      const ct = p.empire.coopId ? getContract(p.empire.coopId) : null;
      p.empire.coopId = null;
      if (ct && ct.members[p.id]) {
        delete ct.members[p.id];
        if (!Object.keys(ct.members).length) contracts.delete(ct.code);
        else if (ct.hostId === p.id) ct.hostId = Object.keys(ct.members)[0];
      }
      toast(s, '🤝 You left the Co-Op contract.', 'info');
      send(s, statePayload(s));
    },

    // B29 / T37: Claim tiered milestone reward { tierIdx: 0..5 }
    coopClaim(s, m) {
      if (!s || !s.p) return;
      const p = s.p;
      ensure(p);

      if (!p.empire.coopId) return err(s, 'Not in a Co-Op contract.');
      const contract = getContract(p.empire.coopId);
      if (!contract || !contract.members[p.id]) {
        p.empire.coopId = null;
        return err(s, 'Co-Op contract not found.');
      }

      const tierDef = EMPIRE.coopTierById(contract.tier);
      const maxIdx = tierDef && Array.isArray(tierDef.milestones) ? tierDef.milestones.length - 1 : 5;
      const tierIdx = m ? m.tierIdx : null;
      if (!Number.isInteger(tierIdx) || tierIdx < 0 || tierIdx > maxIdx) {
        return err(s, `Invalid milestone tier index (must be 0–${maxIdx}).`);
      }

      const milestone = tierDef && tierDef.milestones[tierIdx];
      if (!milestone) return err(s, 'Milestone not found.');

      if (contract.progress < milestone.target) {
        return err(s, `Milestone not yet reached (${contract.progress}/${milestone.target}).`);
      }

      contract.claimed[p.id] = contract.claimed[p.id] || {};
      if (contract.claimed[p.id][tierIdx]) {
        return err(s, 'Milestone reward already claimed.');
      }

      // Anti-duplicate lock BEFORE awarding
      contract.claimed[p.id][tierIdx] = true;

      const r = milestone.rewards;
      if (r.keys > 0) giveKey(p, r.keyKind, r.keys);
      if (r.dust > 0) p.dust = (p.dust || 0) + r.dust;
      if (r.stars > 0) p.stars = (p.stars || 0) + r.stars;

      toast(s, `🏆 Claimed Contract Milestone ${tierIdx + 1}!`, 'good');
      send(s, statePayload(s, { claimedCoopTier: tierIdx, lastCoopRewards: { ...r } }));
    },
  };

  // 🤝 FUN-E: contract progress comes from real play (server.js bump -> here). Returns the milestones this crossed.
  function coopCredit(p, pts) {
    if (!p || !p.empire || !p.empire.coopId || !(pts > 0)) return null;
    const ct = getContract(p.empire.coopId), mem = ct && ct.members[p.id];
    if (!mem || now() >= ct.expiresAt || ct.progress >= ct.goal) return null;
    const before = ct.progress;
    const mult = EMPIRE.rdEffects(p.empire.rd).coopCreditMult || 1;
    const effPts = mult > 1 ? Math.round(pts * mult) : pts;
    ct.progress = Math.min(ct.goal, before + effPts);
    mem.contributed += ct.progress - before;
    const tierDef = EMPIRE.coopTierById(ct.tier);
    const crossed = tierDef ? tierDef.milestones.filter((m) => before < m.target && ct.progress >= m.target).map((m) => m.idx) : [];
    return { ct, crossed };
  }

  return {
    ensure,
    meOf,
    coopCredit,
    statePayload,
    polishMult,
    rdEffects,
    getContract,
    handlers,
  };
};
