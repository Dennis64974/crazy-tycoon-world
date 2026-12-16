// Bot test for Guest Play (P12/B47), Mod Drawer & Forced Rename (P5/B50/B51), Tutorial (P7/B46), Keeper (B9)
// Run: node scripts/test-guest-mod.js   (or GUEST_TEST_PORT=4690 node scripts/test-guest-mod.js)
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
const PORT = +process.env.GUEST_TEST_PORT || 4690;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-guest-mod-'));
const SAVE = path.join(TMP, 'world.json');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0, srvLog = '', srv = null;

const check = (ok, name, info = '') => {
  if (ok) { pass++; console.log('  ✅ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (info ? '\n     ' + info : '')); }
};

function start() {
  srv = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(PORT), SAVE_FILE: SAVE, MODS: 'dennis' },
  });
  srv.stdout.on('data', (d) => (srvLog += d));
  srv.stderr.on('data', (d) => (srvLog += d));
}

function finish(code) {
  try { srv.kill(); } catch {}
  setTimeout(() => {
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
    process.exit(code);
  }, 350);
}

async function conn() {
  const ws = new WebSocket(`ws://localhost:${PORT}`);
  const c = { ws, msgs: [], me: {}, closed: null };
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    c.msgs.push(m);
    if (m.t === 'me') {
      if (m.d) {
        for (const k of m.del || []) delete c.me[k];
        for (const [k, v] of Object.entries(m)) if (k !== 't' && k !== 'd' && k !== 'del') c.me[k] = v;
      } else {
        c.me = { ...m };
      }
    }
  });
  ws.on('close', (code) => (c.closed = code));
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  c.send = (m) => ws.send(JSON.stringify(m));
  c.get = (t) => c.msgs.filter((m) => m.t === t);
  c.ask = async (m, ms = 600) => { c.msgs = []; c.send(m); await wait(ms); return c; };
  return c;
}

const auth = async (m) => { const c = await conn(); await c.ask(m, 900); return c; };
const welcomed = (c) => c.get('welcome').length === 1;
const authErr = (c) => (c.get('authErr')[0] || {}).text || '';
const hasErrToast = (c, rx) => c.get('toast').some((t) => t.kind === 'err' && rx.test(t.text));

(async () => {
  start();
  await wait(2400);

  console.log('1. Guest login & auto-plot');
  const G1 = await auth({ t: 'guest' });
  const w1 = G1.get('welcome')[0];
  check(welcomed(G1), 'guest login succeeds with welcome', authErr(G1));
  check(w1 && w1.isGuest === true && w1.isMod === false && w1.pickPlot === false, 'welcome flags isGuest=true, isMod=false, pickPlot=false', JSON.stringify(w1));
  check(w1 && /^Guest-\d{4,5}$/.test(w1.name), 'guest gets unique Guest-XXXX name', w1 && w1.name);
  check(G1.me && G1.me.isGuest === true && G1.me.tut && G1.me.tut.step === 0 && !G1.me.tut.done, 'meState includes isGuest & initial tut', JSON.stringify(G1.me && G1.me.tut));
  check(G1.me && G1.me.keeper && G1.me.keeper.slots === 0 && Array.isArray(G1.me.keeper.saved), 'meState includes keeper state', JSON.stringify(G1.me && G1.me.keeper));
  const guestName = w1.name;
  const guestId = w1.id;
  const keysBefore = (G1.me.keys && G1.me.keys.common) || 0;

  console.log('2. Guest restrictions (chat, guild, feedback, /report)');
  await G1.ask({ t: 'chat', text: 'hello world' }, 400);
  check(hasErrToast(G1, /Save your account first/i), 'guest global chat blocked < 120s playtime', JSON.stringify(G1.get('toast')));
  await G1.ask({ t: 'guildCreate', name: 'GuestClan', tag: 'GST' }, 400);
  check(hasErrToast(G1, /Save your account first/i), 'guest guildCreate blocked', JSON.stringify(G1.get('toast')));
  await G1.ask({ t: 'feedback', cat: 'idea', text: 'This is guest feedback test' }, 400);
  check(hasErrToast(G1, /Save your account first/i), 'guest feedback blocked', JSON.stringify(G1.get('toast')));
  await G1.ask({ t: 'chat', text: '/report dennis testing' }, 900);
  check(hasErrToast(G1, /Save your account first/i), 'guest /report blocked', JSON.stringify(G1.get('toast')));

  console.log('3. Tutorial monotonic progress & completion reward');
  await G1.ask({ t: 'tutAdvance', step: 2 }, 400);
  check(G1.me.tut && G1.me.tut.step === 2 && !G1.me.tut.done, 'tutAdvance advances to step 2', JSON.stringify(G1.me.tut));
  await G1.ask({ t: 'tutAdvance', step: 1 }, 400);
  check(G1.me.tut && G1.me.tut.step === 2, 'tutAdvance is monotonic (cannot go back to 1)', JSON.stringify(G1.me.tut));
  await G1.ask({ t: 'tutAdvance', step: 6 }, 500);
  check(G1.me.tut && G1.me.tut.step === 6 && G1.me.tut.done === true, 'tutAdvance completes at step 6', JSON.stringify(G1.me.tut));
  const keysAfterTut = (G1.me.keys && G1.me.keys.common) || 0;
  check(keysAfterTut === keysBefore + 1, 'completing tutorial grants +1 common key', `before=${keysBefore}, after=${keysAfterTut}`);
  await G1.ask({ t: 'tutAdvance', step: 6 }, 400);
  check(((G1.me.keys && G1.me.keys.common) || 0) === keysAfterTut, 'repeating step 6 does not double-grant key');

  console.log('4. Keeper slot guard when locked');
  await G1.ask({ t: 'keeperSet', slotIdx: 0, target: { kind: 'floor', f: 1 } }, 400);
  check(hasErrToast(G1, /Unlock Keeper Slots/i), 'keeperSet rejected when 0 slots unlocked', JSON.stringify(G1.get('toast')));

  console.log('5. Seamless guest claim preserving progress');
  await G1.ask({ t: 'claimGuest', user: 'admin_bad', pass: 'goodpass1' }, 500);
  check(hasErrToast(G1, /staff/i), 'claimGuest rejects reserved/bad names');
  const claimedUser = 'HeroPlayer1';
  await G1.ask({ t: 'claimGuest', user: claimedUser, pass: 'secretpass99' }, 900);
  const gc = G1.get('guestClaimed')[0];
  const rc = G1.get('recoveryCode')[0];
  check(gc && gc.name === claimedUser, 'claimGuest emits guestClaimed with new name', JSON.stringify(gc));
  check(rc && rc.why === 'signup' && /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(rc.code), 'claimGuest emits recoveryCode', JSON.stringify(rc));
  check(G1.me.isGuest === false && G1.me.name === claimedUser, 'meState updated in-place to non-guest', JSON.stringify({ isGuest: G1.me.isGuest, name: G1.me.name }));
  check(G1.me.tut && G1.me.tut.done === true && ((G1.me.keys && G1.me.keys.common) || 0) === keysAfterTut, 'claimed account preserves tut & keys');

  // Non-mod cannot use modList
  await G1.ask({ t: 'modList', q: '' }, 400);
  check(G1.get('modList').length === 0, 'non-mod modList is strictly ignored');

  console.log('6. Mod drawer (modList / modAct) & Forced Rename gate');
  const MOD = await auth({ t: 'signup', user: 'dennis', pass: 'modpass123' });
  const wm = MOD.get('welcome')[0];
  check(welcomed(MOD) && wm.isMod === true, 'moderator dennis gets isMod=true in welcome');

  await MOD.ask({ t: 'modList', q: 'hero' }, 500);
  const ml = MOD.get('modList')[0];
  check(ml && Array.isArray(ml.players) && ml.players.some((p) => p.name === claimedUser && p.id === guestId), 'modList search finds claimed player', JSON.stringify(ml && ml.players));
  check(ml && Array.isArray(ml.reports) && Array.isArray(ml.modLog), 'modList returns reports & modLog arrays');

  G1.msgs = [];
  await MOD.ask({ t: 'modAct', action: 'forceRename', name: claimedUser, reason: 'Inappropriate test name' }, 600);
  check(MOD.get('modActOk').length === 1, 'modAct forceRename succeeds for mod', JSON.stringify(MOD.get('toast')));
  check(G1.get('mustRename').length === 1 && G1.me.mustRename && G1.me.mustRename.by === 'dennis', 'target receives mustRename event & meState.mustRename', JSON.stringify(G1.get('mustRename')));

  // Actions are blocked while mustRename is active
  await G1.ask({ t: 'chat', text: 'can I talk?' }, 400);
  check(hasErrToast(G1, /Please choose a new username first/i), 'chat blocked while mustRename is set', JSON.stringify(G1.get('toast')));
  await G1.ask({ t: 'guildList' }, 400);
  check(hasErrToast(G1, /Please choose a new username first/i) && G1.get('guilds').length === 0, 'other handlers blocked while mustRename is set');

  // Check modLog recorded the forceRename
  await MOD.ask({ t: 'modList', q: '' }, 500);
  const ml2 = MOD.get('modList')[0];
  check(ml2 && ml2.modLog.some((line) => line.includes(`forceRename ${claimedUser}`)), 'modLog records forceRename action', JSON.stringify(ml2 && ml2.modLog));

  console.log('7. submitRename atomic re-key & unblock');
  await G1.ask({ t: 'submitRename', name: 'admin_nope' }, 400);
  check(hasErrToast(G1, /staff/i) && !!G1.me.mustRename, 'submitRename rejects reserved/bad names');
  const renamedUser = 'CleanTycoon7';
  await G1.ask({ t: 'submitRename', name: renamedUser }, 800);
  check(G1.get('renamed').length === 1 && G1.get('renamed')[0].name === renamedUser, 'submitRename emits renamed with new name', JSON.stringify(G1.get('renamed')));
  check(!G1.me.mustRename && G1.me.name === renamedUser, 'mustRename cleared and meState updated');

  // Normal actions work again after rename
  await G1.ask({ t: 'guildList' }, 400);
  check(G1.get('guilds').length === 1, 'handlers unblocked after submitRename');

  // Verify atomic account re-key via fresh login
  const badOld = await auth({ t: 'login', user: claimedUser, pass: 'secretpass99' });
  check(!welcomed(badOld) && /Wrong username or password/.test(authErr(badOld)), 'old username no longer logs in after submitRename');
  const badGuest = await auth({ t: 'login', user: guestName, pass: 'secretpass99' });
  check(!welcomed(badGuest), 'original Guest-XXXX name cannot log in');
  const goodNew = await auth({ t: 'login', user: renamedUser, pass: 'secretpass99' });
  check(welcomed(goodNew) && goodNew.get('welcome')[0].id === guestId && goodNew.get('welcome')[0].name === renamedUser, 'new username logs in with original password & same player id', authErr(goodNew));

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) console.log(srvLog.split('\n').filter((l) => /error|Error/.test(l)).slice(0, 15).join('\n'));
  finish(fail ? 1 : 0);
})().catch((e) => {
  console.error(e);
  console.log(srvLog.slice(-2000));
  finish(1);
});
