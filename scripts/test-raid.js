// Unit & integration tests for B36 Raid Rules Audit & Exploit Fixes (shared/raid.js + raid-server.js)
// Run: node scripts/test-raid.js
const assert = require('assert');
const G = require('../shared/game.js');
const RAID = require('../shared/raid.js');
const makeRaid = require('../raid-server.js');

let passed = 0, failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ✅ ${name}`);
  } catch (e) {
    failed++;
    console.log(`  ❌ ${name}\n     ${e.stack || e.message}`);
  }
}

function createHarness() {
  let fakeNow = 1_700_000_000_000;
  const db = { players: {} };
  const sessions = new Map();
  const events = { toasts: [], errs: [], sent: [], sfx: [], bumps: [], defended: [], goHome: [] };

  const ownerMap = new Map();
  function addPlayer(id, name, home, opts = {}) {
    const p = {
      id,
      name,
      home,
      level: opts.level ?? 15,
      cash: opts.cash ?? 1e9,
      vault: opts.vault ?? 0,
      guild: opts.guild ?? null,
      prod: opts.prod ?? 100,
      raid: RAID.newRaid(),
    };
    db.players[id] = p;
    const F = G.footOf(home);
    for (let x = Math.floor(F.x0) - 1; x <= Math.ceil(F.x1) + 1; x++) {
      for (let y = Math.floor(F.y0) - 1; y <= Math.ceil(F.y1) + 1; y++) {
        ownerMap.set(`${x},${y}`, p);
      }
    }
    const pad = RAID.padOf(G.vaultOf(home));
    const s = {
      p,
      x: pad.x + 2,
      y: pad.y,
      f: 0,
      inMine: false,
      inBsm: false,
      inPkr: false,
      carry: null,
      stunUntil: 0,
      zapAt: 0,
      zapHits: [],
      grabAt: 0,
      chunk: '3,3',
    };
    sessions.set(id, s);
    return { p, s, F, pad, doorX: (F.doorX0 + F.doorX1) / 2, doorY: F.y1 };
  }

  const raid = makeRaid({
    G,
    now: () => fakeNow,
    send: (s, msg) => events.sent.push({ id: s.p.id, msg }),
    toast: (s, text, kind) => events.toasts.push({ id: s.p.id, text, kind }),
    err: (s, text) => events.errs.push({ id: s.p.id, text }),
    meState: (s) => ({ t: 'me', raid: raid.meOf(s) }),
    sfxTo: (s, name) => events.sfx.push({ id: s.p.id, name }),
    bump: (p, k, v = 1) => events.bumps.push({ id: p.id, k, v }),
    sessions,
    db,
    gain: (p, amt) => { p.cash = (p.cash || 0) + amt; },
    prodRate: (p) => p.prod,
    giveKey: () => {},
    sysChat: () => {},
    goHome: (s) => {
      events.goHome.push(s.p.id);
      const pad = RAID.padOf(G.vaultOf(s.p.home));
      s.x = pad.x; s.y = pad.y; s.f = 0;
    },
    defendHome: (s) => {
      events.defended.push(s.p.id);
      const pad = RAID.padOf(G.vaultOf(s.p.home));
      s.x = pad.x; s.y = pad.y; s.f = 0;
    },
    ownerOfTile: (x, y) => ownerMap.get(`${x},${y}`) || null,
    nearby: (s) => [...sessions.values()],
    setPos: (s, x, y) => { s.x = x; s.y = y; },
  });

  const advance = (ms) => { fakeNow += ms; };
  const clearEvents = () => { for (const k of Object.keys(events)) events[k].length = 0; };
  return { raid, db, sessions, events, addPlayer, advance, clearEvents, get now() { return fakeNow; } };
}

console.log('\n🧪 B36 Raid Rules Audit & Exploit Fixes');

test('Shared constants & newRaid schema exported cleanly', () => {
  assert.strictEqual(RAID.VICTIM_SHIELD_MS, 10 * 60 * 1000);
  assert.strictEqual(RAID.CARRY_SLOW, 0.75);
  assert.strictEqual(RAID.CARRY_MAX_MS, 15000);
  assert.strictEqual(RAID.ESCAPE_MS, 8000);
  assert.strictEqual(RAID.PEACE_CD_MS, 24 * 60 * 60 * 1000);
  const r = RAID.newRaid();
  assert.strictEqual(r.shieldUntil, 0);
  assert.strictEqual(r.peaceful, false);
  assert.strictEqual(r.peaceChangedAt, 0);
  assert.strictEqual(r.bounty, null);
});

test('1. dropCarry(s, reason) returns crate immediately on teleport & side-mode entry', () => {
  const h = createHarness();
  const def = h.addPlayer('def', 'Defender', [1, 1]);
  const rad = h.addPlayer('rad', 'Raider', [3, 1]);
  def.p.raid.crates = [2000];
  rad.s.x = def.pad.x; rad.s.y = def.pad.y;
  h.raid.tick();
  assert.ok(rad.s.carry && rad.s.carry.v === 2000, 'raider should carry crate');
  assert.strictEqual(def.p.raid.crates.length, 0);

  h.clearEvents();
  const dropped = h.raid.dropCarry(rad.s, 'teleport');
  assert.strictEqual(dropped, true);
  assert.strictEqual(rad.s.carry, null);
  assert.deepStrictEqual(def.p.raid.crates, [2000]);
  assert.ok(h.events.toasts.some((t) => t.id === 'rad' && /slipped away.*teleport/.test(t.text)));
  assert.ok(h.events.toasts.some((t) => t.id === 'def' && /returned to your pad/.test(t.text)));
  assert.strictEqual(h.raid.dropCarry(rad.s, 'noop'), false);

  // Side mode entry (Basement / Parkour) during tick also drops carry
  h.advance(2000);
  h.raid.tick();
  assert.ok(rad.s.carry, 're-grabbed crate');
  rad.s.inBsm = true;
  h.raid.tick();
  assert.strictEqual(rad.s.carry, null);
  assert.strictEqual(def.p.raid.crates.length, 1);
});

test('2a. Victim Shield (10 min) & 1-crate cap after steal or door break', () => {
  const h = createHarness();
  const def = h.addPlayer('def', 'Defender', [1, 1], { prod: 50 });
  const rad = h.addPlayer('rad', 'Raider', [3, 1], { prod: 100 });
  const rad2 = h.addPlayer('rad2', 'Raider2', [5, 1], { prod: 100 });
  def.p.raid.crates = [1500, 1500];
  def.p.raid.door = 1; // 20 hp
  rad.p.raid.gun = 5;  // Thunder Lance (16 dmg, capped to 4/shot -> 5 shots)
  rad2.p.raid.gun = 5;

  // Break door
  rad.s.x = def.doorX; rad.s.y = def.doorY + 2;
  for (let i = 0; i < 5; i++) {
    h.raid.handlers.zap(rad.s, { door: 'def' });
    h.advance(500);
  }
  assert.ok(def.p.raid.shieldUntil > h.now, 'door break activates 10m victim shield');
  assert.strictEqual(def.p.raid.shieldUntil, (h.now - 500) + RAID.VICTIM_SHIELD_MS);

  // Second raider cannot grab during shield
  rad2.s.x = def.pad.x; rad2.s.y = def.pad.y;
  h.raid.tick();
  assert.strictEqual(rad2.s.carry, null, 'other raider blocked by victim shield');

  // Breacher can grab 1 crate, then remaining crate is locked
  rad.s.x = def.pad.x; rad.s.y = def.pad.y;
  h.raid.tick();
  assert.ok(rad.s.carry, 'breacher grabs 1 crate');
  assert.strictEqual(def.p.raid.crates.length, 1);

  // Move breacher outside and complete 8s escape
  rad.s.x = def.doorX; rad.s.y = def.doorY + 2;
  h.raid.tick();
  h.advance(RAID.ESCAPE_MS + 100);
  h.raid.tick();
  assert.strictEqual(rad.s.carry, null);
  assert.ok(def.p.raid.shieldUntil > h.now, 'victim shield refreshed on steal');

  // Breacher cannot grab 2nd crate while shield is active
  rad.s.x = def.pad.x; rad.s.y = def.pad.y;
  h.advance(2000);
  h.raid.tick();
  assert.strictEqual(rad.s.carry, null, '2nd crate locked for 10 min');

  // After 10 min shield expires, grabbing works again
  h.advance(RAID.VICTIM_SHIELD_MS + 1000);
  h.raid.tick();
  assert.ok(rad.s.carry, 'crate unlocked after 10 min shield expires');
});

test('2b. Peaceful Mode toggle (24 h CD) blocks raiding & being raided', () => {
  const h = createHarness();
  const def = h.addPlayer('def', 'Defender', [1, 1]);
  const rad = h.addPlayer('rad', 'Raider', [3, 1]);
  def.p.raid.crates = [2000];
  def.p.raid.door = 1;
  rad.p.raid.gun = 2;

  // Toggle defender peaceful ON
  h.raid.handlers.raidTogglePeace(def.s);
  assert.strictEqual(def.p.raid.peaceful, true);

  // Cannot toggle back before 24h
  h.clearEvents();
  h.raid.handlers.raidTogglePeace(def.s);
  assert.strictEqual(def.p.raid.peaceful, true);
  assert.ok(h.events.errs.some((e) => e.id === 'def' && /24h|switch Peaceful Mode/.test(e.text)));

  // Raider cannot shoot peaceful defender's door or grab crate
  h.clearEvents();
  rad.s.x = def.doorX; rad.s.y = def.doorY + 2;
  h.raid.handlers.zap(rad.s, { door: 'def' });
  assert.ok(h.events.errs.some((e) => e.id === 'rad' && /Peaceful Mode/.test(e.text)));

  rad.s.x = def.pad.x; rad.s.y = def.pad.y;
  h.raid.tick();
  assert.strictEqual(rad.s.carry, null, 'cannot grab crate from peaceful player');

  // Advance 24h, turn defender peaceful OFF, turn raider peaceful ON
  h.advance(RAID.PEACE_CD_MS + 1000);
  h.raid.handlers.raidTogglePeace(def.s);
  assert.strictEqual(def.p.raid.peaceful, false);

  h.raid.handlers.raidTogglePeace(rad.s);
  assert.strictEqual(rad.p.raid.peaceful, true);
  h.raid.tick();
  assert.strictEqual(rad.s.carry, null, 'peaceful raider cannot grab crate');
});

test('3. Active-presence check (Mine/Basement/Parkour) & raidDefend lobby teleport', () => {
  const h = createHarness();
  const def = h.addPlayer('def', 'Defender', [1, 1]);
  const rad = h.addPlayer('rad', 'Raider', [3, 1]);
  def.p.raid.crates = [2000];
  def.p.raid.door = 1;
  rad.p.raid.gun = 2;

  for (const flag of ['inMine', 'inBsm', 'inPkr']) {
    def.s.inMine = def.s.inBsm = def.s.inPkr = false;
    def.s[flag] = true;
    h.clearEvents();
    rad.s.x = def.doorX; rad.s.y = def.doorY + 2;
    h.raid.handlers.zap(rad.s, { door: 'def' });
    assert.ok(h.events.errs.some((e) => e.id === 'rad' && /side mode/.test(e.text)), `door hit blocked in ${flag}`);
    rad.s.x = def.pad.x; rad.s.y = def.pad.y;
    h.raid.tick();
    assert.strictEqual(rad.s.carry, null, `crate grab blocked in ${flag}`);
  }
  def.s.inMine = def.s.inBsm = def.s.inPkr = false;

  // raidDefend fails when not under raid
  h.clearEvents();
  h.raid.handlers.raidDefend(def.s);
  assert.strictEqual(h.events.defended.length, 0);
  assert.ok(h.events.errs.some((e) => e.id === 'def' && /not currently under raid/.test(e.text)));

  // Raider grabs crate -> defender is on floor 3 -> raidDefend teleports to lobby
  def.s.f = 3;
  rad.s.x = def.pad.x; rad.s.y = def.pad.y;
  h.raid.tick();
  assert.ok(rad.s.carry);
  h.clearEvents();
  h.raid.handlers.raidDefend(def.s);
  assert.deepStrictEqual(h.events.defended, ['def']);
  assert.strictEqual(def.s.f, 0);
});

test('4a. Door damage capped at 20% of doorMax (min 5 shots to breach)', () => {
  const h = createHarness();
  const def = h.addPlayer('def', 'Defender', [1, 1]);
  const rad = h.addPlayer('rad', 'Raider', [3, 1]);
  def.p.raid.door = 1; // 20 HP -> max 4 dmg/shot
  rad.p.raid.gun = 5;  // Thunder Lance: 16 raw dmg
  rad.s.x = def.doorX; rad.s.y = def.doorY + 2;

  for (let shot = 1; shot <= 4; shot++) {
    h.raid.handlers.zap(rad.s, { door: 'def' });
    assert.strictEqual(h.raid.view(def.s).doorHp, 20 - shot * 4, `after shot ${shot}, hp should be ${20 - shot * 4}`);
    h.advance(500);
  }
  // 5th shot breaks it
  h.raid.handlers.zap(rad.s, { door: 'def' });
  assert.strictEqual(h.raid.view(def.s).doorHp, 0, '5th shot breaks door');
});

test('4b. 15s carry timeout inside tower + 8s interruptible escape + zap outside door', () => {
  const h = createHarness();
  const def = h.addPlayer('def', 'Defender', [1, 1]);
  const rad = h.addPlayer('rad', 'Raider', [3, 1]);
  def.p.raid.crates = [3000];
  def.p.raid.gun = 1;

  // Grab crate
  rad.s.x = def.pad.x; rad.s.y = def.pad.y;
  h.raid.tick();
  assert.ok(rad.s.carry);
  assert.strictEqual(h.raid.view(rad.s).carrySlow, 0.75);

  // Stay inside tower for 15s -> carry expires
  h.advance(RAID.CARRY_MAX_MS + 100);
  h.raid.tick();
  assert.strictEqual(rad.s.carry, null, 'carry expires after 15s inside tower');
  assert.deepStrictEqual(def.p.raid.crates, [3000]);

  // Grab again and exit door -> starts 8s escape countdown (NOT instant bank!)
  h.advance(2000);
  h.raid.tick();
  assert.ok(rad.s.carry);
  rad.s.x = def.doorX; rad.s.y = def.doorY + 3; // outside footprint
  h.raid.tick();
  assert.ok(rad.s.carry && rad.s.carry.escapeUntil === h.now + RAID.ESCAPE_MS, '8s escape countdown started');

  // Defender steps outside and zaps raider OUTSIDE footprint during the 8s window
  def.s.x = def.doorX; def.s.y = def.doorY + 1;
  for (let i = 0; i < RAID.KO_HITS; i++) {
    h.clearEvents();
    h.raid.handlers.zap(def.s, { id: 'rad' });
    assert.strictEqual(h.events.errs.length, 0, `zap ${i + 1} outside door should succeed`);
    h.advance(500);
  }
  assert.strictEqual(rad.s.carry, null, '3 zaps outside door KO raider and recover crate');
  assert.deepStrictEqual(def.p.raid.crates, [3000]);
});

test('5. 75% instant insurance refund + 25% reclaimable bounty + anti-alt-feeding payout cap', () => {
  const h = createHarness();
  const rich = h.addPlayer('rich', 'Whale', [1, 1], { prod: 50000, cash: 1000, vault: 0 });
  const alt = h.addPlayer('alt', 'AltRaider', [3, 1], { prod: 10, cash: 0 });
  rich.p.raid.crates = [100000];
  rich.p.raid.gun = 1;

  // Alt grabs $100k crate, exits, waits 8s
  alt.s.x = rich.pad.x; alt.s.y = rich.pad.y;
  h.raid.tick();
  alt.s.x = rich.doorX; alt.s.y = rich.doorY + 3;
  h.raid.tick();
  h.advance(RAID.ESCAPE_MS + 100);
  h.raid.tick();

  // Raider payout capped at max(250, 10 * 90) = 900
  assert.strictEqual(alt.p.cash, 900, `alt payout should be capped at 900, got ${alt.p.cash}`);
  // Victim gets 75% instant insurance refund in vault
  assert.strictEqual(rich.p.vault, 75000, `victim vault should get 75000 refund, got ${rich.p.vault}`);
  // Victim gets 25% bounty
  assert.ok(rich.p.raid.bounty && rich.p.raid.bounty.amt === 25000 && rich.p.raid.bounty.from === 'alt');

  // Cannot claim bounty via raidClaimBounty before 15 min
  h.clearEvents();
  h.raid.handlers.raidClaimBounty(rich.s);
  assert.ok(h.events.errs.some((e) => e.id === 'rich' && /unlocks in/.test(e.text)));
  assert.strictEqual(rich.p.cash, 1000);

  // Claiming via raidClaimBounty after 15 min succeeds
  h.advance(RAID.BOUNTY_WAIT_MS + 1000);
  h.raid.handlers.raidClaimBounty(rich.s);
  assert.strictEqual(rich.p.cash, 26000);
  assert.strictEqual(rich.p.raid.bounty, null);

  // Now test immediate bounty reclaim by zapping the raider before 15 min!
  rich.p.raid.shieldUntil = 0;
  rich.p.raid.crates = [10000];
  alt.s.x = rich.pad.x; alt.s.y = rich.pad.y;
  h.advance(2000);
  h.raid.tick();
  alt.s.x = rich.doorX; alt.s.y = rich.doorY + 3;
  h.raid.tick();
  h.advance(RAID.ESCAPE_MS + 100);
  h.raid.tick();
  assert.strictEqual(rich.p.raid.bounty.amt, 2500);

  const cashBeforeZap = rich.p.cash;
  rich.s.x = alt.s.x; rich.s.y = alt.s.y - 2;
  h.raid.handlers.zap(rich.s, { id: 'alt' });
  assert.strictEqual(rich.p.cash, cashBeforeZap + 2500, 'zapping raider immediately reclaims bounty');
  assert.strictEqual(rich.p.raid.bounty, null);
});

test('6. Defender notification payload underRaid in view(s) / meOf(s)', () => {
  const h = createHarness();
  const def = h.addPlayer('def', 'Defender', [1, 1]);
  const rad = h.addPlayer('rad', 'Raider', [3, 1]);
  def.p.raid.crates = [4000];
  def.p.raid.door = 1;
  rad.p.raid.gun = 1;

  assert.strictEqual(h.raid.view(def.s).underRaid, null);

  // Shooting door triggers underRaid
  rad.s.x = def.doorX; rad.s.y = def.doorY + 2;
  h.raid.handlers.zap(rad.s, { door: 'def' });
  let ur = h.raid.view(def.s).underRaid;
  assert.ok(ur && ur.by === 'rad' && ur.name === 'Raider' && ur.carry === 0 && ur.escapeUntil === 0);

  // Grabbing crate updates underRaid with carry amount
  rad.s.x = def.pad.x; rad.s.y = def.pad.y;
  h.raid.tick();
  ur = h.raid.view(def.s).underRaid;
  assert.ok(ur && ur.by === 'rad' && ur.carry === 4000 && ur.escapeUntil === 0);

  // Exiting door populates escapeUntil
  rad.s.x = def.doorX; rad.s.y = def.doorY + 3;
  h.raid.tick();
  ur = h.raid.view(def.s).underRaid;
  assert.ok(ur && ur.by === 'rad' && ur.carry === 4000 && ur.escapeUntil === h.now + RAID.ESCAPE_MS);

  // Dropping crate clears carry alert (and after door regen expires, underRaid is null)
  h.raid.dropCarry(rad.s, 'test');
  h.advance(RAID.DOOR_REGEN_MS + 1000);
  h.raid.tick();
  assert.strictEqual(h.raid.view(def.s).underRaid, null);
});

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
