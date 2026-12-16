'use strict';
// 🎓 Unit tests for P7/B46 First-5-Minutes Guided Tutorial (public/tutorial.js)
const assert = require('assert');
const path = require('path');
const { pathToFileURL } = require('url');

let passed = 0;
let failed = 0;

function check(name, fn) {
  try {
    fn();
    console.log('  ✓ ' + name);
    passed++;
  } catch (e) {
    console.error('  ✗ ' + name + ': ' + e.message);
    failed++;
  }
}

async function main() {
  const modUrl = pathToFileURL(path.join(__dirname, '..', 'public', 'tutorial.js')).href;
  const { TUT_STEPS, computeTutorialStep, createTutorial, KIOSK_POS, ELEVATOR_POS } = await import(modUrl);

  console.log('🧪 Tutorial unit tests (public/tutorial.js)');

  check('TUT_STEPS defines 6 ordered steps with metadata', () => {
    assert.strictEqual(TUT_STEPS.length, 6);
    TUT_STEPS.forEach((st, i) => {
      assert.strictEqual(st.index, i);
      assert.ok(typeof st.id === 'string' && st.id.length > 0);
      assert.ok(typeof st.title === 'string' && st.title.length > 0);
      assert.ok(typeof st.hint === 'string' && st.hint.length > 0);
      assert.strictEqual(typeof st.check, 'function');
    });
    assert.deepStrictEqual(KIOSK_POS, [-5.6, 9.2]);
    assert.deepStrictEqual(ELEVATOR_POS, [0, 10.1]);
  });

  check('Fresh player starts at Step 0 and stays active', () => {
    const r = computeTutorialStep({});
    assert.deepStrictEqual(r, { step: 0, done: false, skipped: false, autoSkipped: false });
  });

  check('Step 0 -> Step 1 when Starter Dropper (dropper1) is owned (Array & Set)', () => {
    const rArr = computeTutorialStep({ step: 0, owned: ['dropper1'] });
    assert.strictEqual(rArr.step, 1);
    assert.strictEqual(rArr.done, false);

    const rSet = computeTutorialStep({ step: 0, owned: new Set(['dropper1']) });
    assert.strictEqual(rSet.step, 1);
  });

  check('Step 1 requires collector AND (earned > 0 || cash > 0)', () => {
    assert.strictEqual(computeTutorialStep({ step: 1, owned: ['dropper1', 'belt1'], earned: 50 }).step, 1);
    assert.strictEqual(computeTutorialStep({ step: 1, owned: ['collector'], earned: 0, cash: 0 }).step, 1);
    assert.strictEqual(computeTutorialStep({ step: 1, owned: ['collector'], earned: 10, cash: 0 }).step, 2);
    assert.strictEqual(computeTutorialStep({ step: 1, owned: ['collector'], earned: 0, cash: 15 }).step, 2);
  });

  check('Step 2 -> Step 3 on roboOpen === true; skips Step 3 too if robotsCount >= 1', () => {
    const rOpen = computeTutorialStep({ step: 2, roboOpen: true, robotsCount: 0 });
    assert.strictEqual(rOpen.step, 3);
    assert.strictEqual(rOpen.done, false);

    const rBot = computeTutorialStep({ step: 2, roboOpen: false, robotsCount: 1 });
    assert.strictEqual(rBot.step, 4);
    assert.strictEqual(rBot.done, false);
  });

  check('Step 3 -> Step 4 when first Robot is hired', () => {
    assert.strictEqual(computeTutorialStep({ step: 3, robotsCount: 0 }).step, 3);
    assert.strictEqual(computeTutorialStep({ step: 3, robotsCount: 1 }).step, 4);
  });

  check('Step 4 -> Step 5 requires unlockedFloors >= 2 && floor >= 1', () => {
    assert.strictEqual(computeTutorialStep({ step: 4, unlockedFloors: 1, floor: 0 }).step, 4);
    assert.strictEqual(computeTutorialStep({ step: 4, unlockedFloors: 2, floor: 0 }).step, 4);
    assert.strictEqual(computeTutorialStep({ step: 4, unlockedFloors: 1, floor: 1 }).step, 4);
    assert.strictEqual(computeTutorialStep({ step: 4, unlockedFloors: 2, floor: 1 }).step, 5);
  });

  check('Step 5 -> done on inMine, inBsm, or nearPortal', () => {
    assert.strictEqual(computeTutorialStep({ step: 5 }).done, false);

    for (const flag of ['inMine', 'inBsm', 'nearPortal']) {
      const r = computeTutorialStep({ step: 5, [flag]: true });
      assert.strictEqual(r.step, 6, `expected step 6 for ${flag}`);
      assert.strictEqual(r.done, true, `expected done for ${flag}`);
      assert.strictEqual(r.skipped, false);
    }
  });

  check('Monotonic progression never regresses when earlier conditions become false', () => {
    const r = computeTutorialStep({
      step: 4,
      owned: [],
      earned: 0,
      cash: 0,
      roboOpen: false,
      robotsCount: 0,
      unlockedFloors: 1,
      floor: 0,
    });
    assert.strictEqual(r.step, 4);
    assert.strictEqual(r.done, false);
  });

  check('Retroactive multi-step auto-advance jumps from Step 0 to Step 4', () => {
    const r = computeTutorialStep({
      step: 0,
      owned: ['dropper1', 'belt1', 'collector'],
      earned: 120,
      robotsCount: 1,
      unlockedFloors: 1,
      floor: 0,
      playtime: 45,
    });
    assert.strictEqual(r.step, 4);
    assert.strictEqual(r.done, false);
    assert.strictEqual(r.autoSkipped, false);
  });

  check('Veteran auto-skip triggers when playtime > 300s (not at === 300s)', () => {
    const rBoundary = computeTutorialStep({ step: 0, playtime: 300 });
    assert.strictEqual(rBoundary.done, false);
    assert.strictEqual(rBoundary.autoSkipped, false);

    const rVet = computeTutorialStep({ step: 2, playtime: 301 });
    assert.deepStrictEqual(rVet, { step: 6, done: true, skipped: true, autoSkipped: true });
  });

  check('Veteran auto-skip triggers at step 0 with unlockedFloors >= 2 && robotsCount >= 1', () => {
    const rVet = computeTutorialStep({ step: 0, unlockedFloors: 2, robotsCount: 1, playtime: 10 });
    assert.deepStrictEqual(rVet, { step: 6, done: true, skipped: true, autoSkipped: true });

    // Active player already on Step 4 with Floor 2 unlocked & 1 robot must NOT be auto-skipped
    const rActive = computeTutorialStep({ step: 4, unlockedFloors: 2, robotsCount: 1, floor: 0, playtime: 120 });
    assert.strictEqual(rActive.step, 4);
    assert.strictEqual(rActive.done, false);
    assert.strictEqual(rActive.autoSkipped, false);
  });

  check('Skip & done flags are sticky', () => {
    const rSkip = computeTutorialStep({ step: 2, skipped: true, owned: ['dropper1'] });
    assert.deepStrictEqual(rSkip, { step: 2, done: true, skipped: true, autoSkipped: false });

    const rDone = computeTutorialStep({ step: 6, done: true });
    assert.deepStrictEqual(rDone, { step: 6, done: true, skipped: false, autoSkipped: false });
  });

  check('createTutorial sync/tick/store/send lifecycle in headless Node', () => {
    const sent = [];
    const toasts = [];
    const mem = new Map();
    const store = {
      get: (k) => (mem.has(k) ? mem.get(k) : null),
      set: (k, v) => mem.set(k, v),
    };

    // Pre-populate stale fallback store to verify server sync is authoritative
    store.set('ct3_tut', JSON.stringify({ step: 4, done: false, skipped: false }));

    const tut = createTutorial({
      send: (m) => sent.push(m),
      store,
      toast: (msg, kind) => toasts.push({ msg, kind }),
    });

    assert.strictEqual(tut.getState().step, 4);
    tut.sync({ step: 0, done: false, skipped: false });
    assert.strictEqual(tut.getState().step, 0);
    assert.strictEqual(tut.isActive(), true);

    // Step 0 -> 1
    tut.tick({ owned: ['dropper1'] });
    assert.strictEqual(tut.getState().step, 1);
    assert.deepStrictEqual(sent, [{ t: 'tutAdvance', step: 1 }]);

    // Repeated tick with same state does not re-send
    tut.tick({ owned: ['dropper1'] });
    assert.strictEqual(sent.length, 1);

    // Advance all the way to completion
    tut.tick({ owned: ['dropper1', 'collector'], earned: 50, robotsCount: 1, unlockedFloors: 2, floor: 1, nearPortal: true });
    assert.strictEqual(tut.getState().step, 6);
    assert.strictEqual(tut.getState().done, true);
    assert.strictEqual(tut.isActive(), false);
    assert.deepStrictEqual(sent[1], { t: 'tutAdvance', step: 6 });
    assert.strictEqual(toasts.length, 1);

    // Fallback store mirrored final state
    const saved = JSON.parse(store.get('ct3_tut'));
    assert.strictEqual(saved.step, 6);
    assert.strictEqual(saved.done, true);
  });

  check('createTutorial sends skip: true once on veteran auto-skip', () => {
    const sent = [];
    const tut = createTutorial({ send: (m) => sent.push(m) });
    tut.sync({ step: 0, done: false, skipped: false });
    tut.tick({ playtime: 420 });
    tut.tick({ playtime: 421 });
    assert.strictEqual(tut.isActive(), false);
    assert.deepStrictEqual(sent, [{ t: 'tutAdvance', skip: true }]);
  });

  console.log(`\nResult: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
