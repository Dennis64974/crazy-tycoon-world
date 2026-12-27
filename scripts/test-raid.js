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
  const events = { toasts: [], errs: [], sent: [], sfx: [], bumps: [], defended: [], goHome: [], keys: [], chat: [] };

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
    prodRate: (p) => p.prod, padPlayer: (p) => !!p.padProto, fixedCap: (p) => 50 + p.prod * 60, soloSite: () => ({ x: 500, y: 500 }), tp: (s, x, y) => { s.x = x; s.y = y; s.f = 0; },
    giveKey: (p, kind) => events.keys.push({ id: p.id, kind }),
    sysChat: (text) => events.chat.push(text),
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
  h.advance(RAID.VICTIM_SHIELD_MS + 1000); for (const q of Object.values(h.db.players)) q.raid.hits = {};   // FUN-I: not testing the per-victim cooldown here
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

  // Raider payout capped at max(250, 10 * 120 s of the raider's own income) = 1200
  assert.strictEqual(alt.p.cash, 1200, `alt payout should be capped at 1200, got ${alt.p.cash}`);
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
  rich.p.raid.shieldUntil = 0; alt.p.raid.hits = {};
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

console.log('\n🔥 RAID 2.0: Tower Vault Bay, Heist Streak & Tiered Capital Supply Drops');

test('7. VAULT_BAY_OFFSET & padOf(v, foot) places Vault Bay on front-east interior wall', () => {
  assert.ok(RAID.VAULT_BAY_OFFSET && typeof RAID.VAULT_BAY_OFFSET.dx === 'number' && typeof RAID.VAULT_BAY_OFFSET.dy === 'number');
  const home = [2, 3];
  const v = G.vaultOf(home);
  const F = G.footOf(home);
  const pWithFoot = RAID.padOf(v, F);
  const pLegacy = RAID.padOf(v);
  assert.deepStrictEqual(pWithFoot, pLegacy, 'padOf(v, foot) and padOf(v) must match for backwards compatibility');
  assert.ok(G.inFoot(F, pWithFoot.x, pWithFoot.y), 'Vault Bay must sit strictly inside tower footprint');
  assert.ok(pWithFoot.x > F.doorX1, 'Vault Bay must sit east of doorway (front-east wall)');
  assert.ok(pWithFoot.y > v.cy + 6 && pWithFoot.y < F.y1, 'Vault Bay must sit along front interior wall, clear of center machines');
});

test('8. raidVaultCollect(s) collects accumulated Vault Bay crates with juicy burst', () => {
  const h = createHarness();
  const owner = h.addPlayer('own', 'Owner', [1, 1], { cash: 500 });
  owner.p.raid.crates = [1200, 1800, 2000];

  // Too far away -> error
  owner.s.x = owner.pad.x - 6; owner.s.y = owner.pad.y - 6;
  h.clearEvents();
  h.raid.handlers.raidVaultCollect(owner.s);
  assert.ok(h.events.errs.some((e) => e.id === 'own' && /Vault Bay/.test(e.text)));
  assert.strictEqual(owner.p.raid.crates.length, 3);

  // Upper floor -> error
  owner.s.x = owner.pad.x; owner.s.y = owner.pad.y; owner.s.f = 2;
  h.clearEvents();
  h.raid.handlers.raidVaultCollect(owner.s);
  assert.ok(h.events.errs.some((e) => e.id === 'own' && /ground-floor/.test(e.text)));
  owner.s.f = 0;

  // Standing at Vault Bay -> collects all crates with cash + pickup fx + sfx
  h.clearEvents();
  h.raid.handlers.raidVaultCollect(owner.s);
  assert.strictEqual(h.events.errs.length, 0);
  assert.strictEqual(owner.p.raid.crates.length, 0);
  assert.strictEqual(owner.p.cash, 5500, `expected 500 + 5000 = 5500, got ${owner.p.cash}`);
  assert.ok(h.events.sent.some((e) => e.id === 'own' && e.msg.t === 'fx' && e.msg.kind === 'pickup' && /Vault Bay/.test(e.msg.text)));
  assert.ok(h.events.sfx.some((e) => e.id === 'own' && e.name === 'cash'));

  // Empty Vault Bay -> error
  h.clearEvents();
  h.raid.handlers.raidVaultCollect(owner.s);
  assert.ok(h.events.errs.some((e) => e.id === 'own' && /no crates/.test(e.text)));
});

test('9. Heist Streak multiplier escalates (1.0 -> 1.25 -> 1.5 -> 2.0, max 4) and resets when zapped', () => {
  assert.deepStrictEqual(RAID.HEIST_STREAK_MULT, [1.0, 1.25, 1.5, 2.0]);
  assert.strictEqual(RAID.HEIST_STREAK_MAX, 4);
  assert.strictEqual(RAID.heistMult(0), 1.0);
  assert.strictEqual(RAID.heistMult(1), 1.25);
  assert.strictEqual(RAID.heistMult(2), 1.5);
  assert.strictEqual(RAID.heistMult(3), 2.0);
  assert.strictEqual(RAID.heistMult(4), 2.0);

  const h = createHarness();
  const def = h.addPlayer('def', 'Defender', [1, 1], { prod: 100 });
  const rad = h.addPlayer('rad', 'Raider', [3, 1], { prod: 100, cash: 0 });
  def.p.raid.gun = 1;

  // 4 consecutive clean steals (crate $1000 x HEIST_MULT 3, below cap 100*120=12000)
  const expectedPayouts = [3000, 3750, 4500, 6000];
  let totalCash = 0;
  for (let i = 0; i < 4; i++) {
    def.p.raid.shieldUntil = 0;
    def.p.raid.crates = [1000]; rad.p.raid.hits = {};
    rad.s.x = def.pad.x; rad.s.y = def.pad.y;
    h.advance(2000);
    h.raid.tick();
    assert.ok(rad.s.carry, `grab ${i + 1}`);
    rad.s.x = def.doorX; rad.s.y = def.doorY + 3;
    h.raid.tick();
    h.advance(RAID.ESCAPE_MS + 100);
    h.raid.tick();
    totalCash += expectedPayouts[i];
    assert.strictEqual(rad.p.cash, totalCash, `steal ${i + 1} should pay ${expectedPayouts[i]}`);
    assert.strictEqual(rad.p.raid.heistStreak, i + 1, `streak should be ${i + 1}`);
  }
  // Streak capped at 4
  assert.strictEqual(h.raid.view(rad.s).heistStreak, 4);
  assert.strictEqual(h.raid.view(rad.s).heistMult, 2.0);

  // Getting zapped immediately resets heistStreak to 0
  def.s.x = rad.s.x; def.s.y = rad.s.y - 2;
  h.clearEvents();
  h.raid.handlers.zap(def.s, { id: 'rad' });
  assert.strictEqual(rad.p.raid.heistStreak, 0, 'zap must reset heistStreak to 0');
  assert.strictEqual(h.raid.view(rad.s).heistMult, 1.0);
  assert.ok(h.events.toasts.some((t) => t.id === 'rad' && /Heist Streak reset/.test(t.text)));
});

test('10. Tiered Capital Supply Drops (standard x1, gold x2.5, mythic x5 + Crate Key)', () => {
  assert.strictEqual(RAID.rollDropTier(() => 0.01), 'mythic');
  assert.strictEqual(RAID.rollDropTier(() => 0.10), 'gold');
  assert.strictEqual(RAID.rollDropTier(() => 0.50), 'standard');

  const h = createHarness();
  const p1 = h.addPlayer('p1', 'Runner', [1, 1], { prod: 100, cash: 0 });
  const baseDrop = 100 * RAID.DROP_SECS; // 9000

  // 1) Standard drop at streak 0 -> 9000 * 1.0 * 1.0 = 9000, streak becomes 1
  const d1 = h.raid.spawnDrop({ x: 100, y: 100, tier: 'standard', landed: true });
  assert.strictEqual(d1.tier, 'standard');
  const snap1 = h.raid.snap(p1.s, []);
  assert.strictEqual(snap1.drops[0].tier, 'standard');
  p1.s.x = 100; p1.s.y = 100;
  h.raid.tick();
  assert.strictEqual(p1.p.cash, baseDrop);
  assert.strictEqual(p1.p.raid.heistStreak, 1);

  // 2) Golden drop at streak 1 (x1.25) -> 9000 * 2.5 * 1.25 = 28125, streak becomes 2
  const cashBeforeGold = p1.p.cash;
  const d2 = h.raid.spawnDrop({ x: 105, y: 105, tier: 'gold', landed: true });
  assert.strictEqual(d2.tier, 'gold');
  p1.s.x = 105; p1.s.y = 105;
  h.raid.tick();
  assert.strictEqual(p1.p.cash - cashBeforeGold, Math.round(baseDrop * 2.5 * 1.25));
  assert.strictEqual(p1.p.raid.heistStreak, 2);

  // 3) Mythic drop at streak 2 (x1.5) -> 9000 * 5.0 * 1.5 = 67500 + guaranteed Crate Key, streak becomes 3
  h.clearEvents();
  const cashBeforeMythic = p1.p.cash;
  const d3 = h.raid.spawnDrop({ x: 110, y: 110, tier: 'mythic', landed: true });
  assert.strictEqual(d3.tier, 'mythic');
  p1.s.x = 110; p1.s.y = 110;
  h.raid.tick();
  assert.strictEqual(p1.p.cash - cashBeforeMythic, Math.round(baseDrop * 5.0 * 1.5));
  assert.strictEqual(p1.p.raid.heistStreak, 3);
  assert.ok(h.events.keys.some((k) => k.id === 'p1' && k.kind === 'rare'), 'Mythic drop must award a Crate Key');
});

// ---- FUN-I: raids on pad towers ----
const steal = (h, rad, def) => { rad.s.x = def.pad.x; rad.s.y = def.pad.y; rad.s.f = 0; h.advance(2000); h.raid.tick(); if (!rad.s.carry) return false; rad.s.x = def.doorX; rad.s.y = def.doorY + 3; h.raid.tick(); h.advance(RAID.ESCAPE_MS + 100); h.raid.tick(); return true; };
const padP = (h, id, home, prod, floors, prestige = 0) => { const a = h.addPlayer(id, id, home, { prod, cash: 0 }); a.p.padProto = { unlockedFloors: floors, prestige }; return a; };
test('10. FUN-I: loot is capped by the raider income (tiny robs a 1e75/s giant), a giant cannot rob a tiny tower', () => {
  const h = createHarness(), big = padP(h, 'big', [1, 1], 1e75, 50, 3), small = padP(h, 'small', [3, 1], 20, 5);
  big.p.raid.crates = [4.5e76]; assert.ok(steal(h, small, big)); assert.strictEqual(small.p.cash, 2400, '120 s of 20/s');
  assert.strictEqual(big.p.vault || 0, 0); assert.ok(big.p.cash > 3e76, 'insurance goes straight to the pad wallet');
  small.p.raid.crates = [900]; assert.strictEqual(steal(h, big, small), false); assert.ok(h.events.errs.some((e) => e.id === 'big' && /too small/.test(e.text)));
});
test('11. FUN-I: the same victim only once per PAIR_CD_MS, new towers (below Floor 5) are protected both ways', () => {
  const h = createHarness(), a = padP(h, 'a', [1, 1], 100, 8), b = padP(h, 'b', [3, 1], 100, 8), n = padP(h, 'n', [5, 1], 100, 4);
  a.p.raid.crates = [4500, 4500]; assert.ok(steal(h, b, a)); assert.strictEqual(b.p.cash, 12000);
  a.p.raid.shieldUntil = 0; assert.strictEqual(steal(h, b, a), false); h.advance(RAID.PAIR_CD_MS); assert.ok(steal(h, b, a));
  n.p.raid.crates = [4500]; assert.strictEqual(steal(h, b, n), false); a.p.raid.shieldUntil = 0; a.p.raid.crates = [4500]; assert.strictEqual(steal(h, n, a), false);
  n.p.padProto.prestige = 1; assert.ok(steal(h, n, a), 'a prestiged player on Floor 4 may raid');
});
test('12. FUN-I: a knock-out pays 60 s of income once per raider; door levels grow crates; small guns get through big doors', () => {
  const h = createHarness(), a = padP(h, 'a', [1, 1], 100, 8), b = padP(h, 'b', [3, 1], 100, 8); a.p.raid.gun = 1; a.p.raid.crates = [4500];
  const ko = () => { b.s.x = a.pad.x; b.s.y = a.pad.y; a.s.x = a.pad.x + 3; a.s.y = a.pad.y; h.advance(2000); h.raid.tick(); assert.ok(b.s.carry); for (let i = 0; i < RAID.KO_HITS; i++) { h.advance(600); h.raid.handlers.zap(a.s, { id: 'b' }); } };
  ko(); assert.strictEqual(a.p.cash, 6000); assert.strictEqual(a.p.raid.crates.length, 1); ko(); assert.strictEqual(a.p.cash, 6000, 'only once per raider');
  assert.strictEqual(Math.round(RAID.crateValue(100, 5)), 6750); assert.ok(Math.ceil(800 / RAID.doorHit(1, 800)) <= 60); assert.ok(800 / RAID.doorHit(1e9, 800) >= 5);
});
test('14. FUN-I: solo raid: gates, win pays below a player raid, cooldown, timeout, guards, leaving', () => {
  const h = createHarness(), a = padP(h, 'a', [1, 1], 100, 8), H = h.raid.handlers, errs = () => h.events.errs.length;
  assert.ok(RAID.SOLO.every((T, i) => RAID.soloLoot(i, 1e75, 250) < RAID.lootOf(1e99, 1e75, 250) && RAID.soloLoot(i, 1, 110) < RAID.lootOf(1e99, 1, 110)), 'always below a player raid');
  let n = errs(); H.soloStart(a.s, { tier: 0 }); assert.ok(errs() > n && !a.s.solo, 'needs a blaster'); a.p.raid.gun = 1;
  for (const tier of [1, 4, 9, -1, '0', undefined]) { H.soloStart(a.s, { tier }); assert.ok(!a.s.solo, 'tier ' + tier); }
  H.soloStart(a.s, { tier: 0 }); assert.ok(a.s.solo); const T = RAID.SOLO[0], q = a.s.solo;
  a.s.x = q.x; a.s.y = q.y; h.raid.tick(); assert.ok(!q.carry, 'the shield protects the crate'); a.s.y = q.y + 8;
  H.zap(a.s, { solo: 'v' }); H.zap(a.s, { solo: 'v' }); assert.strictEqual(q.hp, T.hp - 1, 'one shot per ZAP_CD'); H.zap(a.s, { solo: '__proto__' }); H.zap(a.s, { solo: 7 });
  for (let i = 0; i < T.hp; i++) { h.advance(500); H.zap(a.s, { solo: 'v' }); } assert.strictEqual(q.hp, 0);
  a.s.x = q.x; a.s.y = q.y; h.raid.tick(); assert.ok(q.carry); a.s.y = q.y + RAID.SOLO_R + 1; h.raid.tick(); assert.strictEqual(a.p.cash, 3000); assert.ok(!a.s.solo); assert.strictEqual(a.p.raid.solos, 1);
  H.soloStart(a.s, { tier: 0 }); assert.ok(!a.s.solo, 'cooldown'); h.advance(RAID.SOLO_CD_MS);
  H.soloStart(a.s, { tier: 0 }); h.raid.leave(a.s); assert.ok(!a.s.solo); H.soloStart(a.s, { tier: 0 }); assert.ok(!a.s.solo, 'logging off is no retry'); h.advance(RAID.SOLO_FAIL_MS);
  H.soloStart(a.s, { tier: 0 }); h.advance(RAID.SOLO_MS + 1); h.raid.tick(); assert.ok(!a.s.solo); assert.strictEqual(a.p.cash, 3000); h.advance(RAID.SOLO_FAIL_MS);
  H.soloStart(a.s, { tier: 0 }); a.s.x = 500; a.s.y = 508; let k = 0; while (a.s.solo && k++ < 400) { h.advance(100); h.raid.tick(); } assert.ok(k > 80 && k < 200, 'standing still: out after 3 hits, ' + k / 10 + ' s'); h.advance(RAID.SOLO_FAIL_MS);
  H.soloStart(a.s, { tier: 0 }); for (k = 0; k < 300; k++) { h.advance(100); a.s.x = 500 + 9 * Math.cos(k / 20); a.s.y = 500 + 9 * Math.sin(k / 20); h.raid.tick(); } assert.ok(a.s.solo && a.s.solo.hits === 0, 'keep moving (4.5 tiles/s): no hits');
  a.s.x = 900; h.raid.tick(); assert.ok(!a.s.solo, 'leaving ends it'); assert.strictEqual(a.p.cash, 3000);
});
test('13. FUN-I: raidTargets lists loot and reasons; raidGo needs a valid target; log-off banks the crates', () => {
  const h = createHarness(), a = padP(h, 'a', [1, 1], 100, 8), b = padP(h, 'b', [3, 1], 100, 8), n = padP(h, 'n', [5, 1], 100, 2); a.p.raid.crates = [4500];
  h.raid.handlers.raidTargets(b.s); const L = h.events.sent.filter((e) => e.msg.t === 'raidTargets').pop().msg.list;
  assert.strictEqual(L[0].id, 'a'); assert.strictEqual(L[0].loot, 12000); assert.strictEqual(L[0].why, null); assert.ok(/new/.test(L[1].why));
  h.raid.handlers.raidGo(b.s, { id: '__proto__' }); h.raid.handlers.raidGo(b.s, { id: 'n' }); assert.ok(Math.abs(b.s.x - n.doorX) > 1);
  h.raid.handlers.raidGo(b.s, { id: 'a' }); assert.strictEqual(b.s.x, a.doorX); h.raid.leave(a.s); assert.strictEqual(a.p.cash, 4500); assert.strictEqual(a.p.raid.crates.length, 0);
});

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
