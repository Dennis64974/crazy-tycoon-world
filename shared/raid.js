// ⚔️ RAIDS: base defence & PvP raiding (user 2026-11-15). Rules shared by the server (raid-server.js) and the client.
// Node: const RAID = require('./shared/raid.js').  Browser: loaded by index.html as a plain script -> global RAID.
//
// The loop: while you are online your tower drops 💰 Cash Crates on its Collector Pad (in front of the Tower Core).
// Walk onto the pad to bank them. Anyone else who gets into your tower can grab ONE and run it out the front door to keep it.
// 🚪 a Laser Door (bought with cash) keeps everyone but you and your guild out; raiders shoot it down with a ⚡ Blaster.
// Defenders zap raiders: every hit stuns, 3 hits knock them out (sent home) and the crate goes back on the pad.
// 📦 Supply Drops land in the Capital every few minutes: first one there takes it. Fills the wait between big buys.
// Safety: banked cash is NEVER at risk, only crates on the pad. Crates only drop while you are online and are banked for you
// when you log off. New players (below RAID_LV, pad towers below PAD_FLOOR floors) can't raid or be raided.
// FUN-I 2026-12-22 (pad towers): loot = min(crate x HEIST_MULT, PAYOUT_CAP_SECS of the RAIDER's income), so a tiny tower that robs a
// giant gets two minutes of its own income, not a finished tower; giants can't rob tiny towers (SIZE_MAX); the same victim only every
// PAIR_CD_MS; every Laser Door level makes your crates bigger; knocking a raider out pays DEFEND_SECS of your income.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RAID = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const RAID_LV = 10;                 /* player level needed to raid and to be raided */
  const PAD_FLOOR = 5;                /* pad towers: floors needed to raid and to be raided (or one prestige) */
  const SIZE_MAX = 1000;              /* you can't raid a tower that earns this many times less than yours */
  const PAIR_CD_MS = 2 * 60 * 60 * 1000;   /* the same raider can rob the same tower only this often (also: paid knock-outs) */
  const HEIST_MULT = 3;               /* a stolen crate is worth this much more to the thief (still under the income cap) */
  const DOOR_CRATE = 0.10;            /* every Laser Door level: +10% crate value */
  const DOOR_HIT_MIN = 1 / 60;        /* a shot always removes at least this share of a door (60 shots), so a small blaster can get through */
  const DEFEND_SECS = 60;             /* knocking a raider out of your tower pays this many seconds of your income */
  const CRATE_EVERY = 180;            /* s between crates while the owner is online */
  const CRATE_SECS = 45;              /* a crate is worth this many seconds of the owner's production */
  const CRATE_MIN = 250;              /* ...but at least $ */
  const CRATE_MAX = 4;                /* the pad holds at most this many */
  const PAD_R = 1.3;                  /* touch radius of the Tower Vault Bay pad */
  const VAULT_BAY_OFFSET = { dx: 4.5, dy: 10 }; /* front-east interior wall alcove (clear of center Pad Tower machines) */
  const PAD_DY = VAULT_BAY_OFFSET.dy; /* legacy alias for south offset from Tower Core */
  const padOf = (vault, foot) => (foot
    ? { x: foot.doorX1 + 2.5, y: foot.y1 - 2 }
    : { x: vault.cx + VAULT_BAY_OFFSET.dx, y: vault.cy + VAULT_BAY_OFFSET.dy });
  const DOORS = [   /* hp; cost = this many seconds of your production (at least min $) */
    { n: 'No door', hp: 0, secs: 0, min: 0 },
    { n: 'Laser Door I', hp: 20, secs: 120, min: 2000 },
    { n: 'Laser Door II', hp: 50, secs: 400, min: 8000 },
    { n: 'Laser Door III', hp: 120, secs: 1200, min: 30000 },
    { n: 'Laser Door IV', hp: 300, secs: 3600, min: 120000 },
    { n: 'Laser Door V', hp: 800, secs: 10800, min: 500000 },
  ];
  const GUNS = [
    { n: 'No blaster', dmg: 0, secs: 0, min: 0 },
    { n: 'Zap Pistol', dmg: 1, secs: 60, min: 1000 },
    { n: 'Arc Blaster', dmg: 2, secs: 240, min: 5000 },
    { n: 'Storm Rifle', dmg: 4, secs: 900, min: 20000 },
    { n: 'Ion Cannon', dmg: 8, secs: 2400, min: 80000 },
    { n: 'Thunder Lance', dmg: 16, secs: 7200, min: 300000 },
  ];
  const ZAP_CD = 0.45;                /* s between shots */
  const ZAP_RANGE = 12;               /* tiles */
  const STUN_MS = 700;                /* a zapped raider freezes this long */
  const KO_HITS = 3;                  /* hits (within KO_WINDOW) that knock a raider out */
  const KO_WINDOW = 8000;
  const DOOR_DOWN_MS = 20000;         /* a broken door stays open this long, then comes back at full hp */
  const DOOR_REGEN_MS = 12000;        /* no hits for this long: the door heals to full */
  const DOOR_HIT_CAP = 0.20;          /* max fraction of door max HP removed per shot (min 5 shots) */
  const VICTIM_SHIELD_MS = 10 * 60 * 1000;   /* 10 min post-raid shield after 1 stolen crate or door break */
  const PEACE_CD_MS = 24 * 60 * 60 * 1000;   /* 24 h cooldown to toggle Peaceful Mode */
  const CARRY_SLOW = 0.75;            /* movement speed multiplier while carrying a stolen crate */
  const CARRY_MAX_MS = 15000;         /* max ms a raider can hold a crate inside a tower before it slips away */
  const ESCAPE_MS = 8000;             /* interruptible escape countdown after exiting the door */
  const INSURANCE_PCT = 0.75;         /* instant vault refund to victim when a crate is stolen */
  const BOUNTY_PCT = 0.25;            /* reclaimable bounty fraction (after 15 m or on zapping raider) */
  const BOUNTY_WAIT_MS = 15 * 60 * 1000;
  const PAYOUT_CAP_SECS = 120;        /* loot cap: max 120 s of the raider's own income */
  const PAYOUT_CAP_MIN = 250;
  const DROP_EVERY = [240, 420];      /* s between Capital supply drops */
  const DROP_LIFE = 120;              /* s a drop waits before it vanishes */
  const DROP_LAND = 3;                /* s it takes to fall */
  const DROP_SECS = 90;               /* a drop is worth this many seconds of the FINDER's production */
  const DROP_KEY = 0.25;              /* ...plus this chance of a common crate key */
  const DROP_TIERS = {
    standard: { id: 'standard', name: 'Supply Drop', emoji: '📦', color: '#f97316', mult: 1.0, key: null, chance: 0.75 },
    gold:     { id: 'gold',     name: 'Golden Supply Drop', emoji: '🌟', color: '#facc15', mult: 2.5, key: null, chance: 0.20 },
    mythic:   { id: 'mythic',   name: 'Mythic Supply Drop', emoji: '💎', color: '#c084fc', mult: 5.0, key: 'rare', chance: 0.05 },
  };
  const rollDropTier = (rng = Math.random) => {
    const r = rng();
    if (r < DROP_TIERS.mythic.chance) return 'mythic';
    if (r < DROP_TIERS.mythic.chance + DROP_TIERS.gold.chance) return 'gold';
    return 'standard';
  };
  const HEIST_STREAK_MAX = 4;         /* max consecutive heist streak level */
  const HEIST_STREAK_MULT = [1.0, 1.25, 1.5, 2.0]; /* streak 0..3+ multiplier (resets on zap) */
  const heistMult = (streak) => HEIST_STREAK_MULT[Math.max(0, Math.min(HEIST_STREAK_MULT.length - 1, Math.floor(streak || 0)))];
  const costOf = (T, lv, prod) => (lv <= 0 || lv >= T.length ? Infinity : Math.max(T[lv].min, Math.round((prod || 0) * T[lv].secs)));
  const doorCost = (lv, prod) => costOf(DOORS, lv, prod), gunCost = (lv, prod) => costOf(GUNS, lv, prod);
  const doorBonus = (lv) => 1 + DOOR_CRATE * (lv || 0);
  /* min = the smallest crate ($; pad towers pass a smaller one so a crate can't buy an early floor) */
  const crateValue = (prod, door = 0, min = CRATE_MIN) => Math.max(min, (prod || 0) * CRATE_SECS) * doorBonus(door);
  /* what a thief with income prod gets for a crate worth v (before the streak) */
  const lootOf = (v, prod, min = PAYOUT_CAP_MIN) => Math.round(Math.min(v * HEIST_MULT, Math.max(min, (prod || 0) * PAYOUT_CAP_SECS)));
  const doorHit = (dmg, maxHp) => Math.min(Math.max(dmg, maxHp * DOOR_HIT_MIN), Math.ceil(maxHp * DOOR_HIT_CAP));
  /* 🤖 SOLO RAIDS (FUN-I): a computer-run vault on an empty plot, only for you, so raids work when nobody else is online.
     Shoot the shield down, grab the crate, run out of the ring before the time is up. Guards mark a spot, then hit it: keep moving.
     gun / lv = what a tier needs; secs = loot in seconds of YOUR income (always below PAYOUT_CAP_SECS, what a player raid can pay). */
  const SOLO = [
    { n: 'Scrap Hideout', icon: '🛢️', lv: 10, gun: 1, hp: 12, guards: 1, ghp: 3, secs: 30 },
    { n: 'Smuggler Den', icon: '📦', lv: 15, gun: 2, hp: 40, guards: 2, ghp: 6, secs: 45 },
    { n: 'Rogue Depot', icon: '🏭', lv: 25, gun: 3, hp: 100, guards: 3, ghp: 12, secs: 60 },
    { n: 'Iron Syndicate', icon: '🦾', lv: 40, gun: 4, hp: 240, guards: 3, ghp: 32, secs: 75 },
    { n: 'Vault Zero', icon: '👑', lv: 60, gun: 5, hp: 600, guards: 4, ghp: 64, secs: 90 },
  ];
  const SOLO_MS = 75000, SOLO_CD_MS = 10 * 60 * 1000, SOLO_FAIL_MS = 2 * 60 * 1000;   /* time limit; cooldown after a win / a loss */
  const SOLO_R = 13, SOLO_START = 14.5, SOLO_GRAB = 1.5;      /* the ring you must leave; where you start (south); touch radius */
  const SOLO_AIM_MS = 900, SOLO_SHOT_EVERY = 2400, SOLO_SHOT_R = 1.3, SOLO_RANGE = 17;
  const soloLives = (door) => 3 + Math.floor((door || 0) / 2);   /* your own Laser Door tech shields you: +1 hit at II and IV */
  const soloLoot = (tier, prod, min = PAYOUT_CAP_MIN) => Math.round(Math.max(min * SOLO[tier].secs / PAYOUT_CAP_SECS, (prod || 0) * SOLO[tier].secs));
  /* guards circle the vault; the same formula runs on the server and in the client (ms = time since the raid began) */
  const soloGuard = (v, i, n, ms) => { const a = (i / n) * Math.PI * 2 + ms / 2600; return { x: v.x + Math.cos(a) * 4.6, y: v.y + Math.sin(a) * 4.6 }; };
  const newRaid = () => ({ door: 0, gun: 0, crates: [], steals: 0, stolen: 0, lost: 0, kos: 0, drops: 0, heistStreak: 0, shieldUntil: 0, peaceful: false, peaceChangedAt: 0, bounty: null, hits: {}, soloAt: 0, solos: 0, soloBest: 0 });
  /* is (x, y) inside tower footprint F's front doorway (the strip the laser covers)? */
  return { SOLO, SOLO_MS, SOLO_CD_MS, SOLO_FAIL_MS, SOLO_R, SOLO_START, SOLO_GRAB, SOLO_AIM_MS, SOLO_SHOT_EVERY, SOLO_SHOT_R, SOLO_RANGE, soloLives, soloLoot, soloGuard, PAD_FLOOR, SIZE_MAX, PAIR_CD_MS, HEIST_MULT, DOOR_CRATE, DOOR_HIT_MIN, DEFEND_SECS, doorBonus, lootOf, doorHit, RAID_LV, CRATE_EVERY, CRATE_SECS, CRATE_MIN, CRATE_MAX, PAD_R, PAD_DY, VAULT_BAY_OFFSET, padOf, DOORS, GUNS, ZAP_CD, ZAP_RANGE, STUN_MS, KO_HITS, KO_WINDOW,
    DOOR_DOWN_MS, DOOR_REGEN_MS, DOOR_HIT_CAP, VICTIM_SHIELD_MS, PEACE_CD_MS, CARRY_SLOW, CARRY_MAX_MS, ESCAPE_MS,
    INSURANCE_PCT, BOUNTY_PCT, BOUNTY_WAIT_MS, PAYOUT_CAP_SECS, PAYOUT_CAP_MIN,
    DROP_EVERY, DROP_LIFE, DROP_LAND, DROP_SECS, DROP_KEY, DROP_TIERS, rollDropTier,
    HEIST_STREAK_MAX, HEIST_STREAK_MULT, heistMult,
    doorCost, gunCost, crateValue, newRaid };
});
