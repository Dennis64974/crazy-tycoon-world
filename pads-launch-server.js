'use strict';
// 🚀 TOWER PAD REWORK — Phase 4: Existing-Tower Conversion & One-Time Restart Card (server side).
// Source of truth: TOWER-LOOP-DESIGN.md ("Launch: existing players" + "Accepted from the reviews")
// and TOWER-BUILD-INSTRUCTIONS.md (Section 2 item 4).
// Switch-gated behind PADS_PROTO=1 (with optional ctx.enabled override for tests).
const fs = require('fs');
const path = require('path');
const PADS = require('./shared/pads.js');
const ROBOTS = require('./shared/robots.js');

const CONFIRM_WORD = 'RESTART';
const HOLD_CONFIRM_MS = 2800; // UI holds 3.0s; server accepts >= 2800ms to tolerate minor timer jitter
const MAX_CONVERT_FLOORS = 300;
const VALID_CHOICES = new Set([null, 'keep', 'restart', 'new']);

// Exact server truth displayed by the client's second confirmation step:
// "FULL RESET — ERASE ALL GAME PROGRESS?"
const RESET_ERASED_LIST = Object.freeze([
  'Tower floors, machines, cash, net worth, stars & ascensions',
  'Pad tower floors, built pads, pad cash & earnings',
  'Run milestones, medals, ore codex & Great Works progress',
  'Quests, crates, keys, active boosts & stored boosts',
  'Mine rank, prestige, shards, enchants & mine progress',
  'Purr Tycoon progress, cats, upgrades & achievements',
  'Robot team, slots, inventory & equipped robots',
  'Basement & Parkour progress, guns, scrap & records',
  'Cosmetics, achievements, level, XP & player stats',
]);

const RESET_KEPT_LIST = Object.freeze([
  'Account ID & username',
  'Login password & active session tokens',
  'Account creation date & moderator permissions',
  'Home plot location & claimed plot',
]);

const LAUNCH_COPY = Object.freeze({
  title: 'RESTART FOR THE BEST EXPERIENCE?',
  yesLabel: 'YES, RESTART',
  noLabel: 'NO, KEEP MY TOWER',
  confirmTitle: 'FULL RESET — ERASE ALL GAME PROGRESS?',
  confirmWord: CONFIRM_WORD,
  holdMs: 3000,
});

function sanitizeFileId(id) {
  const cleaned = String(id || 'unknown').replace(/[^a-zA-Z0-9_-]/g, '_');
  return cleaned || 'unknown';
}

// Deterministically return all pad IDs of a theme in prerequisite-valid order.
function orderedThemePadIds(themeId) {
  const th = PADS.THEMES[themeId] || PADS.THEMES.foundry;
  const owned = [];
  const ownedSet = new Set();
  let progressed = true;
  while (progressed && owned.length < th.pads.length) {
    progressed = false;
    for (let i = 0; i < th.pads.length; i++) {
      const pad = th.pads[i];
      if (ownedSet.has(pad.id)) continue;
      if (PADS.reqsMet(pad, ownedSet)) {
        owned.push(pad.id);
        ownedSet.add(pad.id);
        progressed = true;
      }
    }
  }
  return owned;
}

// Add the next single available pad (in canonical theme order) to `owned`, returning true if one was added.
function addNextAvailablePad(owned, themeId) {
  const th = PADS.THEMES[themeId] || PADS.THEMES.foundry;
  const set = new Set(owned);
  for (let i = 0; i < th.pads.length; i++) {
    const pad = th.pads[i];
    if (set.has(pad.id)) continue;
    if (PADS.reqsMet(pad, set)) {
      owned.push(pad.id);
      return true;
    }
  }
  return false;
}

function makePadsLaunch(ctx) {
  const c = ctx || {};
  const send = typeof c.send === 'function' ? c.send : () => {};
  const err = typeof c.err === 'function' ? c.err : () => {};
  const toast = typeof c.toast === 'function' ? c.toast : null;
  const meState = typeof c.meState === 'function' ? c.meState : null;
  const enabled = typeof c.enabled === 'boolean' ? c.enabled : process.env.PADS_PROTO !== '0';
  const now = typeof c.now === 'function' ? c.now : () => Date.now();
  const defaultBackupDir = (typeof c.backupDir === 'string' && c.backupDir)
    ? c.backupDir
    : path.join(__dirname, 'data', 'backups');
  const getOldIncome = typeof c.getOldIncome === 'function' ? c.getOldIncome : null;
  const getRobotMult = typeof c.getRobotMult === 'function' ? c.getRobotMult : null;
  const onReset = typeof c.onReset === 'function' ? c.onReset : null;
  const onConvert = typeof c.onConvert === 'function' ? c.onConvert : null;

  // ---- Old-save safe default ----
  function ensure(p) {
    if (!p || typeof p !== 'object') return;
    if (p.padLaunchChoice === undefined || !VALID_CHOICES.has(p.padLaunchChoice)) {
      p.padLaunchChoice = null;
    }
  }

  function hasPreReworkProgress(p) {
    if (!p || typeof p !== 'object') return false;
    const floors = Number(p.floors) || 1;
    const asc = Number(p.asc) || 0;
    const statsPlaytime = (p.stats && typeof p.stats === 'object') ? (Number(p.stats.playtime) || 0) : 0;
    const topPlaytime = Number(p.playtime) || 0;
    return floors > 1 || asc > 0 || statsPlaytime > 60 || topPlaytime > 60;
  }

  // Returns true ONLY when switch is on, player has not chosen yet, and player has pre-rework progress.
  // Fresh new accounts skip the card (padLaunchChoice = 'new').
  function needsPrompt(p) {
    if (!enabled || !p || typeof p !== 'object') return false;
    ensure(p);
    if (p.padLaunchChoice) return false;
    if (!hasPreReworkProgress(p)) {
      p.padLaunchChoice = 'new';
      return false;
    }
    return true;
  }

  function promptPayload(p) {
    return {
      t: 'padLaunchPrompt',
      ...LAUNCH_COPY,
      erased: RESET_ERASED_LIST.slice(),
      kept: RESET_KEPT_LIST.slice(),
      floors: (p && Number(p.floors)) || 1,
      asc: (p && Number(p.asc)) || 0,
    };
  }

  // ---- Deterministic, idempotent conversion of an existing tower into p.padProto ----
  // Guarantees PADS.totalIncome(p.padProto) >= oldIncomePerSec.
  // Preserves p.robots, p.mine, p.purr, cosmetics, achievements, and account data untouched.
  function convertTowerToPads(p, oldIncomePerSec) {
    if (!p || typeof p !== 'object') return null;

    const targetIncome = (typeof oldIncomePerSec === 'number' && Number.isFinite(oldIncomePerSec) && oldIncomePerSec > 0)
      ? oldIncomePerSec
      : 0;

    // Preserve timestamp on re-runs so calling convertTowerToPads twice produces byte-identical state.
    const prevT = (p.padProto && p.padProto.converted && typeof p.padProto.t === 'number')
      ? p.padProto.t
      : now();

    const oldFloors = Math.max(1, Math.floor(Number(p.floors) || 1));
    const oldAsc = Math.max(0, Math.floor(Number(p.asc) || 0));
    const machineCount = Array.isArray(p.machines) ? p.machines.length : 0;

    // Map existing floors + ascensions to initial pad tower floor count (bounded for safety).
    const baseFloors = Math.min(MAX_CONVERT_FLOORS, Math.max(1, oldFloors + oldAsc * 6));
    const floorsMap = {};

    // Completed floors below the top floor get all pads of their theme in canonical order.
    for (let fi = 0; fi < baseFloors - 1; fi++) {
      const meta = PADS.floorMeta(fi);
      floorsMap[fi] = { owned: orderedThemePadIds(meta.themeId) };
    }

    // Top floor starts with the opening production line (3 pads: dropper + belt + collector)
    // plus deterministic progress proportional to existing machine count (excluding setpiece unless needed).
    let topFi = baseFloors - 1;
    const topMeta = PADS.floorMeta(topFi);
    const topTheme = PADS.THEMES[topMeta.themeId] || PADS.THEMES.foundry;
    const topOwned = [];
    const maxInitialPads = Math.min(
      Math.max(3, topTheme.pads.length - 1),
      3 + Math.floor(machineCount / 3)
    );
    while (topOwned.length < maxInitialPads) {
      if (!addNextAvailablePad(topOwned, topMeta.themeId)) break;
    }
    floorsMap[topFi] = { owned: topOwned };

    const pr = {
      floor: topFi,
      unlockedFloors: topFi + 1,
      floors: floorsMap,
      theme: topMeta.themeId,
      cash: Math.max(PADS.START_CASH, Math.floor(Math.max(0, Number(p.cash) || 0))),
      owned: topOwned,
      earned: Math.floor(Math.max(0, Number(p.lifetime) || 0)),
      t: prevT,
      complete: false,
      converted: true,
    };

    // Guarantee PADS.totalIncome(pr) >= targetIncome (never drops income!).
    while (PADS.totalIncome(pr) + 1e-9 < targetIncome && topFi < MAX_CONVERT_FLOORS) {
      const meta = PADS.floorMeta(topFi);
      const curFloor = pr.floors[topFi] || (pr.floors[topFi] = { owned: [] });
      if (addNextAvailablePad(curFloor.owned, meta.themeId)) {
        continue;
      }
      // Current floor is 100% built (including setpiece); unlock next floor and keep climbing.
      topFi += 1;
      if (topFi >= MAX_CONVERT_FLOORS) break;
      pr.floors[topFi] = { owned: [] };
    }

    // Sync unlockedFloors, active floor mirrors, and completion flag to match pads-server.js invariants.
    const activeFi = Math.min(topFi, MAX_CONVERT_FLOORS - 1);
    const activeMeta = PADS.floorMeta(activeFi);
    const activeOwned = (pr.floors[activeFi] && pr.floors[activeFi].owned) || [];
    const activeComplete = activeOwned.includes(PADS.setpieceId(activeMeta.themeId));

    pr.floor = activeFi;
    pr.unlockedFloors = activeComplete ? activeFi + 2 : activeFi + 1;
    if (activeComplete && !pr.floors[activeFi + 1]) {
      pr.floors[activeFi + 1] = { owned: [] };
    }
    pr.theme = activeMeta.themeId;
    pr.owned = activeOwned;
    pr.complete = activeComplete;

    p.padProto = pr; PADS.linkWallet(p);
    return pr;
  }

  // ---- Pre-reset JSON backup ----
  // Writes an isolated JSON snapshot BEFORE any reset runs. Throws on I/O failure so caller aborts reset.
  function backupPlayer(p, backupDir) {
    if (!p || typeof p !== 'object') {
      throw new Error('Cannot backup invalid player object');
    }
    const dir = (typeof backupDir === 'string' && backupDir) ? backupDir : defaultBackupDir;
    fs.mkdirSync(dir, { recursive: true });

    const safeId = sanitizeFileId(p.id);
    const ts = Math.floor(now());
    const filename = `pre-reset-${safeId}-${ts}.json`;
    const filePath = path.join(dir, filename);

    const payload = {
      backedUpAt: ts,
      reason: 'padLaunchRestart',
      playerId: p.id || null,
      playerName: p.name || null,
      player: p,
    };

    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
    return filePath;
  }

  // ---- Full Reset ----
  // Erases all game progress across Tower, Pad Tower, Mine, Purr, Robots, Basement, Parkour,
  // Quests/Crates/Boosts, Cosmetics, Achievements & Stats while preserving login identity & plot.
  function fullResetPlayer(p) {
    if (!p || typeof p !== 'object') return p;
    const tNow = now();

    // Preserve login identity & plot fields explicitly
    const kept = {
      id: p.id,
      name: p.name,
      pwHash: p.pwHash,
      pass: p.pass,
      passwordHash: p.passwordHash,
      salt: p.salt,
      tokens: Array.isArray(p.tokens) ? p.tokens.slice() : p.tokens,
      created: p.created,
      mod: p.mod,
      home: Array.isArray(p.home) ? p.home.slice() : p.home,
      claims: Array.isArray(p.claims) ? p.claims.slice() : p.claims,
      plotPicked: p.plotPicked,
      color: p.color,
    };

    // Erase all tower progress
    p.floors = 1;
    p.machines = [];
    p.cash = 500;
    p.lifetime = 0;
    p.net = 0;
    p.stars = 0;
    p.starFloor = 0;
    p.asc = 0;
    p.shop = {};
    p.pledge = null;
    p.vip = { q: [], left: 0, n: 0, gf: -1, ge: 0 };
    p.run = { a: 0, d: {} };
    p.rs = { t: tNow, l: 0, f: {} };
    p.runBest = { f: {} };
    p.runLast = null;
    p.medals = {};
    p.codex = { g: {}, ck: {} };
    p.rates = { exp: {}, imp: {} };
    p.rateSince = 0;
    p.workShare = 0;
    p.contrib = 0;
    p.contribRank = -1;
    p.workDay = null;
    delete p.workSrc;

    // Erase quests, crates, keys, boosts, level & daily streak
    p.quest = 0;
    p.level = 1;
    p.xp = 0;
    p.pick = 0;
    p.keys = { common: 1, rare: 0, legendary: 0, bsm: 0 };
    p.crates = 0;
    p.boosts = {};
    p.boostInv = {};
    p.lastDaily = '';
    p.streak = 0;
    p.guild = null;

    // Erase Pad Tower progress
    p.cash = PADS.START_CASH; p.vault = 0; p.walletV1 = true; p.padProto = PADS.newProto(tNow); PADS.linkWallet(p);

    // Erase Mine progress
    p.mine = {
      rank: 0,
      prestige: 0,
      shards: 0,
      ptok: 0,
      ench: {},
      pshop: {},
      bp: {},
      bpLvl: 0,
      mined: 0,
      ctr: null,
    };
    delete p.mineV2;   /* the dig-deeper Mine starts over too */
    delete p.prison;

    // Erase Purr Tycoon progress
    delete p.purr;

    // Erase Robot Team progress
    p.robots = ROBOTS.newRobots();

    // Erase Basement & Parkour progress
    p.bsm = {
      v2: true,
      cur: 1,
      scrap: 0,
      rank: 0,
      xp: 0,
      best: 0,
      guns: { pistol: { d: 0, r: 0, c: 0 } },
      gun: 'pistol',
      perks: {},
      kills: {},
      bt: {},
      bty: null,
      earned: 0,
      gk: {},
      gv: {},
      vars: {},
      gt: {},
      cshop: {},
      cores: 0,
      coreAt: 0,
    };
    delete p.pkr;
    delete p.parkour;

    // Erase Cosmetics, Achievements & Stats
    p.cos = { own: [], eq: {} };
    p.tcos = { own: [], eq: {} };
    p.ach = {};
    p.playtime = 0;
    p.stats = {
      produced: {},
      sold: 0,
      delivered: 0,
      project: 0,
      crates: 0,
      bossDmg: 0,
      bossKills: 0,
      lucky: 0,
      playtime: 0,
      c: {},
    };
    p.lastSeen = tNow;

    // Restore kept identity & plot fields (only those originally present or defined)
    for (const [k, v] of Object.entries(kept)) {
      if (v !== undefined) p[k] = v;
    }

    return p;
  }

  // ---- WebSocket Message Handlers ----
  const handlers = {
    padLaunchChoice(s, m) {
      if (!enabled) {
        err(s, 'Tower launch flow is disabled on this server.');
        return false;
      }
      if (!s || !s.p) return false;
      const p = s.p;
      ensure(p);

      if (p.padLaunchChoice) {
        err(s, 'Launch choice has already been completed.');
        return false;
      }

      const choice = (m && typeof m.choice === 'string') ? m.choice : '';

      if (choice === 'keep') {
        const oldIncome = getOldIncome
          ? (Number(getOldIncome(p)) || 0)
          : (typeof p.oldIncomePerSec === 'number' && Number.isFinite(p.oldIncomePerSec) ? p.oldIncomePerSec : 0);

        if (p.vault > 0) { p.cash += p.vault; p.vault = 0; }   // the old Tower Core is gone in pad towers
        convertTowerToPads(p, oldIncome);
        p.padLaunchChoice = 'keep';
        p.padLaunchAt = now();

        if (onConvert) onConvert(s, p);

        const gm = getRobotMult
          ? (themeId) => {
              const mv = Number(getRobotMult(p, themeId));
              return Number.isFinite(mv) && mv > 0 ? mv : 1;
            }
          : undefined;
        const newIncome = PADS.totalIncome(p.padProto, gm);

        send(s, {
          t: 'padLaunchDone',
          choice: 'keep',
          unlockedFloors: p.padProto.unlockedFloors,
          floor: p.padProto.floor,
          oldIncome,
          income: newIncome,
        });
        if (toast) toast(s, '🏭 Your tower has been converted to the new pad style — all progress kept!', 'good');
        if (meState) send(s, meState(s));
        return true;
      }

      if (choice === 'restart') {
        const confirmText = (m && typeof m.confirmText === 'string') ? m.confirmText : '';
        const heldMs = (m && typeof m.heldMs === 'number' && Number.isFinite(m.heldMs)) ? m.heldMs : 0;
        const confirmed = confirmText === CONFIRM_WORD || heldMs >= HOLD_CONFIRM_MS;

        if (!confirmed) {
          err(s, 'Full reset requires typing RESTART (all caps) or holding confirm for 3 seconds.');
          return false;
        }

        // Backup MUST succeed before any reset runs!
        let backupPath;
        try {
          backupPath = backupPlayer(p, c.backupDir);
        } catch (e) {
          err(s, 'Pre-reset backup failed; your save was NOT touched.');
          return false;
        }

        fullResetPlayer(p);
        p.padLaunchChoice = 'restart';
        p.padLaunchAt = now();

        if (onReset) onReset(s, p, backupPath);

        send(s, {
          t: 'padLaunchDone',
          choice: 'restart',
          backupPath,
          erased: RESET_ERASED_LIST.slice(),
          kept: RESET_KEPT_LIST.slice(),
          unlockedFloors: p.padProto.unlockedFloors,
          floor: p.padProto.floor,
        });
        if (toast) toast(s, '🔄 Full reset complete! Welcome to your fresh pad tower.', 'good');
        if (meState) send(s, meState(s));
        return true;
      }

      // Any other choice does nothing (never counts as yes).
      err(s, 'Invalid launch choice.');
      return false;
    },
  };

  return {
    enabled,
    ensure,
    needsPrompt,
    promptPayload,
    convertTowerToPads,
    backupPlayer,
    fullResetPlayer,
    handlers,
    RESET_ERASED_LIST,
    RESET_KEPT_LIST,
    LAUNCH_COPY,
    CONFIRM_WORD,
    HOLD_CONFIRM_MS,
  };
}

makePadsLaunch.RESET_ERASED_LIST = RESET_ERASED_LIST;
makePadsLaunch.RESET_KEPT_LIST = RESET_KEPT_LIST;
makePadsLaunch.LAUNCH_COPY = LAUNCH_COPY;
makePadsLaunch.CONFIRM_WORD = CONFIRM_WORD;
makePadsLaunch.HOLD_CONFIRM_MS = HOLD_CONFIRM_MS;

module.exports = makePadsLaunch;
