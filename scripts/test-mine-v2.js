// 🧪 Unit & server-authority test suite for Mine v2 Vertical Slice (U10-P1, MINE_V2=1)
// Run: node scripts/test-mine-v2.js
const MINE = require('../shared/mine.js');
const makeMineV2 = require('../mine-server.js');

let pass = 0;
let fail = 0;

function check(cond, name, detail = '') {
  if (cond) {
    pass++;
    console.log('  ✅ ' + name);
  } else {
    fail++;
    console.error('  ❌ ' + name + (detail ? ' — ' + detail : ''));
  }
}

function makeHarness(opts = {}) {
  let clock = opts.startTime || 1_700_000_000_000;
  const sent = [];
  const errors = [];
  const toasts = [];
  const srv = makeMineV2({
    enabled: opts.enabled !== undefined ? opts.enabled : true,
    now: () => clock,
    send: (_s, msg) => sent.push(msg),
    err: (_s, msg) => errors.push(msg),
    toast: (_s, msg) => toasts.push(msg),
  });
  const s = { p: opts.player || { name: 'Tester' } };
  return {
    srv,
    s,
    sent,
    errors,
    toasts,
    advance: (ms) => { clock += ms; },
    clear: () => { sent.length = 0; errors.length = 0; toasts.length = 0; },
  };
}

console.log('1. Deterministic blockAt() & Strata 1-3');
{
  // Surface y=0 must always be clear (air)
  let surfaceAllAir = true;
  for (let x = 0; x < MINE.SHAFT.W; x++) {
    for (let z = 0; z < MINE.SHAFT.D; z++) {
      if (MINE.blockAt(12345, x, 0, z) !== 0) surfaceAllAir = false;
    }
  }
  check(surfaceAllAir, 'y = 0 surface is completely clear (air)');

  // Determinism across repeated calls
  let deterministic = true;
  for (let y = 1; y < 150; y += 7) {
    for (let x = 0; x < 20; x += 3) {
      for (let z = 0; z < 20; z += 4) {
        if (MINE.blockAt(424242, x, y, z) !== MINE.blockAt(424242, x, y, z)) {
          deterministic = false;
        }
      }
    }
  }
  check(deterministic, 'blockAt() is 100% deterministic for identical seed & coords');

  // Different seeds diverge
  let diffs = 0;
  for (let y = 1; y < 60; y++) {
    if (MINE.blockAt(101, 5, y, 5) !== MINE.blockAt(202, 5, y, 5)) diffs++;
  }
  check(diffs > 10, `different seeds generate different shafts (${diffs} diffs in 59 samples)`);

  // Stratum 3 contains Geode Crystal pockets (id 9) and Basalt (id 7)
  let geodes = 0, basalts = 0;
  for (let y = 100; y < 150; y++) {
    for (let x = 0; x < 20; x++) {
      for (let z = 0; z < 20; z++) {
        const b = MINE.blockAt(77777, x, y, z);
        if (b === 9) geodes++;
        if (b === 7) basalts++;
      }
    }
  }
  check(geodes > 0 && basalts > 0, `Stratum 3 spawns Basalt (${basalts}) and Geode Vault crystals (${geodes})`);

  check(MINE.stratumOf(0).id === 'topsoil' && MINE.stratumOf(50).id === 'copper' && MINE.stratumOf(100).id === 'basalt', 'stratumOf(y) maps 0/50/100m to topsoil/copper/basalt');
}

console.log('2. Compact delta save size (< 4 KB)');
{
  const h = makeHarness();
  const m = h.srv.ensure(h.s.p);

  // Typical session: 200 blocks mined in Stratum 0
  for (let i = 0; i < 200; i++) {
    const x = i % 20;
    const z = Math.floor(i / 20) % 20;
    const y = 1 + Math.floor(i / 400);
    h.srv.markMined(m, x, y, z);
  }
  const sparseBytes = h.srv.deltaByteSize(m);
  check(Array.isArray(m.deltas[0]) && sparseBytes < 4096, `200-block sparse delta is ${sparseBytes} B (< 4 KB)`);

  // Heavy session: 5,000 blocks mined in Stratum 0 (> 20% mined) -> base64 bitset
  for (let i = 0; i < 5000; i++) {
    const x = i % 20;
    const z = Math.floor(i / 20) % 20;
    const y = 1 + Math.floor(i / 400);
    h.srv.markMined(m, x, y, z);
  }
  const bitsetBytes = h.srv.deltaByteSize(m);
  check(
    m.deltas[0] && typeof m.deltas[0].b64 === 'string' && bitsetBytes < 4096,
    `5,000-block bitset delta auto-promoted and is ${bitsetBytes} B (< 4 KB)`
  );
  check(
    h.srv.isMined(m, 0, 1, 0) && h.srv.isMined(m, 19, 12, 19) && !h.srv.isMined(m, 0, 45, 0),
    'isMined() accurately reads bitset entries'
  );
}

console.log('3. Dig reach & break-time rate-limit anti-cheat');
{
  const h = makeHarness();
  h.srv.handlers.mineV2Enter(h.s);
  h.s.p.mineV2.seed = 9001;

  // Out of bounds
  const oob = h.srv.handlers.mineV2Dig(h.s, { x: 25, y: 1, z: 10 });
  check(!oob.ok && oob.error === 'out_of_bounds', 'rejects out-of-bounds dig');

  // Out of reach (player at 10, 0, 10; block at 10, 20, 10)
  const far = h.srv.handlers.mineV2Dig(h.s, { x: 10, y: 20, z: 10 });
  check(!far.ok && far.error === 'out_of_reach', 'rejects out-of-reach dig');

  // Valid dig within reach (10, 1, 10)
  const ok1 = h.srv.handlers.mineV2Dig(h.s, { x: 10, y: 1, z: 10 });
  check(ok1.ok && ok1.added && h.s.p.mineV2.blocksMined === 1, 'valid in-reach dig succeeds and adds ore to cargo');

  // Immediate second dig (0 ms elapsed) -> rate-limited
  const fast = h.srv.handlers.mineV2Dig(h.s, { x: 11, y: 1, z: 10 });
  check(!fast.ok && fast.error === 'rate_limit', 'rejects rapid-fire dig faster than breakTime');

  // Advance past breakTime -> succeeds
  const nextBlock = MINE.blockAt(h.s.p.mineV2.seed, 11, 1, 10);
  const btMs = Math.ceil(MINE.breakTime(nextBlock, 1) * 1000) + 50;
  h.advance(btMs);
  const ok2 = h.srv.handlers.mineV2Dig(h.s, { x: 11, y: 1, z: 10 });
  check(ok2.ok && h.s.p.mineV2.blocksMined === 2, 'dig succeeds after breakTime interval elapses');
}

console.log('4. Bulk Haul +25% at >= 90% cargo fill');
{
  const h = makeHarness();
  h.srv.handlers.mineV2Enter(h.s);
  const m = h.s.p.mineV2; // pack Lv 1 -> cap 25

  // 20 coal (< 90% of 25 = 80%) -> no bulk bonus
  m.cargo = { coal: 20 };
  const rawBelow = 20 * MINE.blockInfo('coal').value;
  const sell1 = h.srv.handlers.mineV2Sell(h.s);
  check(sell1.ok && !sell1.bulk && sell1.total === rawBelow, `80% fill pays raw ${rawBelow} Shards (no bulk bonus)`);

  // 23 coal (23/25 = 92% >= 90%) -> +25% Bulk Haul bonus
  m.cargo = { coal: 23 };
  const rawAbove = 23 * MINE.blockInfo('coal').value;
  const expectedBulk = rawAbove + Math.round(rawAbove * 0.25);
  const sell2 = h.srv.handlers.mineV2Sell(h.s);
  check(
    sell2.ok && sell2.bulk && sell2.total === expectedBulk && MINE.cargoCount(m.cargo) === 0,
    `92% fill pays Bulk +25% (${expectedBulk} Shards) and empties cargo`
  );
  check(m.shards === rawBelow + expectedBulk && m.xp > 0, 'sell awards Shards and XP');
}

console.log('5. Upgrades (Tool, Pack, Lamp, Elevator) & Teleports');
{
  const h = makeHarness();
  h.srv.handlers.mineV2Enter(h.s);
  const m = h.s.p.mineV2;

  // Insufficient shards rejected
  const noFunds = h.srv.handlers.mineV2Upgrade(h.s, { kind: 'tool' });
  check(!noFunds.ok && noFunds.error === 'insufficient_shards', 'rejects tool upgrade with insufficient Shards');

  // Grant shards & test Tool, Pack, Lamp upgrades
  m.shards = 10000;
  const uTool = h.srv.handlers.mineV2Upgrade(h.s, { kind: 'tool' });
  const uPack = h.srv.handlers.mineV2Upgrade(h.s, { kind: 'pack' });
  const uLamp = h.srv.handlers.mineV2Upgrade(h.s, { kind: 'lamp' });
  check(uTool.ok && m.tool === 2 && uPack.ok && m.pack === 2 && uLamp.ok && m.lamp === 2, 'Tool, Pack, and Lamp upgrades succeed');

  // Elevator 50m blocked until maxDepth >= 50
  const elevLocked = h.srv.handlers.mineV2Upgrade(h.s, { kind: 'elev', depth: 50 });
  check(!elevLocked.ok && elevLocked.error === 'depth_not_reached', 'blocks 50m elevator unlock before reaching 50m');

  // Reach 50m, unlock 50m stop, ride elevator
  m.maxDepth = 55;
  const elevUnlock = h.srv.handlers.mineV2Upgrade(h.s, { kind: 'elev', depth: 50 });
  check(elevUnlock.ok && m.elev.includes(50), 'unlocks 50m elevator stop once depth reached');

  const ride50 = h.srv.handlers.mineV2Elevator(h.s, { depth: 50 });
  check(ride50.ok && h.s.mineV2.y === 50, 'elevator teleports player to 50m');

  const ride100Blocked = h.srv.handlers.mineV2Elevator(h.s, { depth: 100 });
  check(!ride100Blocked.ok && ride100Blocked.error === 'stop_locked', 'rejects teleport to locked 100m stop');

  // Recall Tether (15s CD)
  const rec1 = h.srv.handlers.mineV2Recall(h.s);
  check(rec1.ok && h.s.mineV2.y === 0, 'Recall Tether returns player to Surface (0m)');
  const rec2 = h.srv.handlers.mineV2Recall(h.s);
  check(!rec2.ok && rec2.error === 'cooldown', 'Recall Tether enforces 15s cooldown');
  h.advance(MINE.RECALL_CD_MS);
  const rec3 = h.srv.handlers.mineV2Recall(h.s);
  check(rec3.ok, 'Recall Tether works again after 15s cooldown');
}

console.log('6. Shaft Refresh 60s cooldown & persistence');
{
  const h = makeHarness();
  h.srv.handlers.mineV2Enter(h.s);
  const m = h.s.p.mineV2;
  m.shards = 5000;
  m.maxDepth = 60;
  h.srv.handlers.mineV2Upgrade(h.s, { kind: 'tool' });
  h.srv.handlers.mineV2Upgrade(h.s, { kind: 'elev', depth: 50 });
  h.srv.markMined(m, 5, 5, 5);
  const oldSeed = m.seed;

  const ref1 = h.srv.handlers.mineV2Refresh(h.s);
  check(
    ref1.ok && m.seed !== oldSeed && Object.keys(m.deltas).length === 0 && m.tool === 2 && m.elev.includes(50),
    'Refresh assigns new seed, clears deltas, and keeps gear + elevators'
  );

  const ref2 = h.srv.handlers.mineV2Refresh(h.s);
  check(!ref2.ok && ref2.error === 'cooldown', 'Refresh enforces 60s cooldown');

  h.advance(MINE.REFRESH_CD_MS);
  const ref3 = h.srv.handlers.mineV2Refresh(h.s);
  check(ref3.ok, 'Refresh succeeds after 60s cooldown');
}

console.log('7. Switch-off gating & old-save compatibility');
{
  // Switch-off gating
  const legacySave = { name: 'Veteran', mine: { rank: 15, prestige: 2, shards: 99999, xp: 45000 } };
  const off = makeHarness({ enabled: false, player: legacySave });
  check(off.srv.enabled === false, 'makeMineV2({ enabled: false }) reports disabled');
  const enterOff = off.srv.handlers.mineV2Enter(off.s);
  check(!enterOff.ok && enterOff.error === 'disabled' && !legacySave.mineV2, 'disabled mode rejects handlers and never mutates legacy saves');

  // Old-save compatibility when enabled
  const on = makeHarness({ enabled: true, player: legacySave });
  const m = on.srv.ensure(legacySave);
  check(
    !!m && legacySave.mine.rank === 15 && legacySave.mine.shards === 99999,
    'enabling Mine v2 initializes p.mineV2 cleanly without modifying legacy p.mine'
  );
  check(
    MINE.masteryMultV2({ maxDepth: 120, blocksMined: 50, prestige: 0 }) === 1.09 &&
    MINE.masteryMultV2({ maxDepth: 0, blocksMined: 0, legacyMastery: 1.55 }) === 1.55,
    'masteryMultV2 scales by stratum reached and preserves legacyMastery floor'
  );
}

console.log(`\nMine v2 Test Summary: ${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
