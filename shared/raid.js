// ⚔️ RAIDS: base defence & PvP raiding (user 2026-11-15). Rules shared by the server (raid-server.js) and the client.
// Node: const RAID = require('./shared/raid.js').  Browser: loaded by index.html as a plain script -> global RAID.
//
// The loop: while you are online your tower drops 💰 Cash Crates on its Collector Pad (in front of the Tower Core).
// Walk onto the pad to bank them. Anyone else who gets into your tower can grab ONE and run it out the front door to keep it.
// 🚪 a Laser Door (bought with cash) keeps everyone but you and your guild out; raiders shoot it down with a ⚡ Blaster.
// Defenders zap raiders: every hit stuns, 3 hits knock them out (sent home) and the crate goes back on the pad.
// 📦 Supply Drops land in the Capital every few minutes: first one there takes it. Fills the wait between big buys.
// Safety: banked cash is NEVER at risk, only crates on the pad. Crates only drop while you are online and go to your
// Tower Core vault when you log off. New players (below RAID_LV) can't raid or be raided.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RAID = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const RAID_LV = 10;                 /* player level needed to raid and to be raided */
  const CRATE_EVERY = 180;            /* s between crates while the owner is online */
  const CRATE_SECS = 45;              /* a crate is worth this many seconds of the owner's production */
  const CRATE_MIN = 250;              /* ...but at least $ */
  const CRATE_MAX = 4;                /* the pad holds at most this many */
  const PAD_R = 1.3;                  /* touch radius of the pad */
  const PAD_DY = 4;                   /* the pad sits this many tiles south of the Tower Core, in the centre aisle */
  const padOf = (vault) => ({ x: vault.cx, y: vault.cy + PAD_DY });
  const DOORS = [   /* hp; cost = this many seconds of your production (at least min $) */
    { n: 'No door', hp: 0, secs: 0, min: 0 },
    { n: 'Laser Door I', hp: 20, secs: 600, min: 2000 },
    { n: 'Laser Door II', hp: 50, secs: 1500, min: 8000 },
    { n: 'Laser Door III', hp: 120, secs: 3600, min: 30000 },
    { n: 'Laser Door IV', hp: 300, secs: 9000, min: 120000 },
    { n: 'Laser Door V', hp: 800, secs: 22000, min: 500000 },
  ];
  const GUNS = [
    { n: 'No blaster', dmg: 0, secs: 0, min: 0 },
    { n: 'Zap Pistol', dmg: 1, secs: 300, min: 1000 },
    { n: 'Arc Blaster', dmg: 2, secs: 900, min: 5000 },
    { n: 'Storm Rifle', dmg: 4, secs: 2400, min: 20000 },
    { n: 'Ion Cannon', dmg: 8, secs: 6000, min: 80000 },
    { n: 'Thunder Lance', dmg: 16, secs: 15000, min: 300000 },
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
  const PAYOUT_CAP_SECS = 90;         /* anti-alt-feeding cap: max 90 s of raider's own production */
  const PAYOUT_CAP_MIN = 250;
  const DROP_EVERY = [240, 420];      /* s between Capital supply drops */
  const DROP_LIFE = 120;              /* s a drop waits before it vanishes */
  const DROP_LAND = 3;                /* s it takes to fall */
  const DROP_SECS = 90;               /* a drop is worth this many seconds of the FINDER's production */
  const DROP_KEY = 0.25;              /* ...plus this chance of a common crate key */
  const costOf = (T, lv, prod) => (lv <= 0 || lv >= T.length ? Infinity : Math.max(T[lv].min, Math.round((prod || 0) * T[lv].secs)));
  const doorCost = (lv, prod) => costOf(DOORS, lv, prod), gunCost = (lv, prod) => costOf(GUNS, lv, prod);
  const crateValue = (prod) => Math.max(CRATE_MIN, (prod || 0) * CRATE_SECS);
  const newRaid = () => ({ door: 0, gun: 0, crates: [], steals: 0, stolen: 0, lost: 0, kos: 0, drops: 0, shieldUntil: 0, peaceful: false, peaceChangedAt: 0, bounty: null });
  /* is (x, y) inside tower footprint F's front doorway (the strip the laser covers)? */
  return { RAID_LV, CRATE_EVERY, CRATE_SECS, CRATE_MIN, CRATE_MAX, PAD_R, PAD_DY, padOf, DOORS, GUNS, ZAP_CD, ZAP_RANGE, STUN_MS, KO_HITS, KO_WINDOW,
    DOOR_DOWN_MS, DOOR_REGEN_MS, DOOR_HIT_CAP, VICTIM_SHIELD_MS, PEACE_CD_MS, CARRY_SLOW, CARRY_MAX_MS, ESCAPE_MS,
    INSURANCE_PCT, BOUNTY_PCT, BOUNTY_WAIT_MS, PAYOUT_CAP_SECS, PAYOUT_CAP_MIN,
    DROP_EVERY, DROP_LIFE, DROP_LAND, DROP_SECS, DROP_KEY, doorCost, gunCost, crateValue, newRaid };
});
