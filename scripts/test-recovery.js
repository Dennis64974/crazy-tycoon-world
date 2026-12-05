// Bot test for password recovery (server.js onAuth 'recover', acctHandlers):  TEST_PORT=4524 node scripts/test-recovery.js
// Starts a throwaway server on a temp save, signs a bot up and walks through recovery codes, resets and password changes.
// Your real save is never touched.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
const PORT = +process.env.TEST_PORT || 4524;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-rec-')), SAVE = path.join(TMP, 'world.json');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0, srvLog = '', srv = null;
const check = (ok, name, info = '') => { if (ok) { pass++; console.log('  ✅ ' + name); } else { fail++; console.log('  ❌ ' + name + (info ? '\n     ' + info : '')); } };
const start = () => { srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), SAVE_FILE: SAVE } });
  srv.stdout.on('data', (d) => (srvLog += d)); srv.stderr.on('data', (d) => (srvLog += d)); };
const finish = (code) => { try { srv.kill(); } catch {} setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} process.exit(code); }, 300); };

/* one connection: sends an auth message, collects what comes back */
async function conn() {
  const ws = new WebSocket(`ws://localhost:${PORT}`), c = { ws, msgs: [], closed: null };
  ws.on('message', (d) => c.msgs.push(JSON.parse(d))); ws.on('close', (code) => (c.closed = code));
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  c.send = (m) => ws.send(JSON.stringify(m));
  c.get = (t) => c.msgs.filter((m) => m.t === t);
  c.ask = async (m, ms = 900) => { c.msgs = []; c.send(m); await wait(ms); return c; };
  return c;
}
const auth = async (m) => { const c = await conn(); await c.ask(m, 1200); return c; };
const welcomed = (c) => c.get('welcome').length === 1;
const authErr = (c) => (c.get('authErr')[0] || {}).text || '';

(async () => {
  start(); await wait(2500);
  const user = 'rec' + (Date.now() % 1e6);
  console.log('signup');
  const A = await auth({ t: 'signup', user, pass: 'firstpass1' });
  const rc = A.get('recoveryCode')[0];
  check(welcomed(A) && rc && rc.why === 'signup' && /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(rc.code), 'signing up gives a XXXX-XXXX-XXXX recovery code', JSON.stringify(rc));
  const code1 = rc.code;

  console.log('recover');
  check(/Wrong username or recovery code/.test(authErr(await auth({ t: 'recover', user, code: 'AAAA-AAAA-AAAA', pass: 'newpass22' }))), 'a wrong code is refused');
  check(/Wrong username or recovery code/.test(authErr(await auth({ t: 'recover', user: 'nobody_here', code: code1, pass: 'newpass22' }))), 'an unknown name gives the same answer');
  check(/6–64/.test(authErr(await auth({ t: 'recover', user, code: code1, pass: '123' }))), 'a too-short new password is refused');
  const B = await auth({ t: 'recover', user: user.toUpperCase(), code: code1.toLowerCase().replace(/-/g, ' '), pass: 'newpass22' });
  const rc2 = B.get('recoveryCode')[0];
  check(welcomed(B), 'the right code (any case, spaces instead of dashes) logs in', authErr(B));
  check(rc2 && rc2.why === 'recovered' && rc2.code !== code1, 'recovering gives a NEW code');
  await wait(300); check(A.closed === 4000, 'the old session was kicked off', String(A.closed));
  check(/Wrong username or password/.test(authErr(await auth({ t: 'login', user, pass: 'firstpass1' }))), 'the old password no longer works');
  check(welcomed(await auth({ t: 'login', user, pass: 'newpass22' })), 'the new password works');
  check(/Wrong username or recovery code/.test(authErr(await auth({ t: 'recover', user, code: code1, pass: 'other333' }))), 'a used code no longer works');
  check(/^$/.test(authErr(await auth({ t: 'resume', token: 'x' }))), 'resume with junk is silent');

  console.log('logged in: new code + change password');
  const C = await auth({ t: 'login', user, pass: 'newpass22' });   /* logging in elsewhere kicked B, so log in again */
  await C.ask({ t: 'newRecovery', pass: 'wrongpass' });
  check(C.get('toast').some((t) => t.kind === 'err' && /current password is wrong/.test(t.text)) && !C.get('recoveryCode').length, 'a new code needs the current password');
  await C.ask({ t: 'newRecovery', pass: 'newpass22' });
  const rc3 = C.get('recoveryCode')[0];
  check(rc3 && rc3.why === 'new' && rc3.code !== rc2.code, 'the right password makes a new code');
  check(/Wrong username or recovery code/.test(authErr(await auth({ t: 'recover', user, code: rc2.code, pass: 'other333' }))), 'the replaced code stops working');
  const other = await auth({ t: 'login', user, pass: 'newpass22' }); /* this kicks C: log in again on D and keep "other" as the second device */
  const D = await auth({ t: 'login', user, pass: 'newpass22' });
  const otherTok = other.get('welcome')[0].token, dTok = D.get('welcome')[0].token;
  await D.ask({ t: 'changePass', pass: 'nope', newPass: 'brandnew44' });
  check(D.get('toast').some((t) => t.kind === 'err'), 'changing the password needs the current one');
  await D.ask({ t: 'changePass', pass: 'newpass22', newPass: 'brandnew44' });
  check(D.get('passChanged').length === 1, 'the password changes');
  check(welcomed(await auth({ t: 'login', user, pass: 'brandnew44' })), 'the changed password works');
  check(authErr(await auth({ t: 'resume', token: otherTok })) === '' && !welcomed(await auth({ t: 'resume', token: otherTok })), "other devices' logins were dropped");
  check(welcomed(await auth({ t: 'resume', token: dTok })), 'the device that changed it stays logged in');

  console.log('limits');
  const user2 = 'rlim' + (Date.now() % 1e6), E = await auth({ t: 'signup', user: user2, pass: 'limitpass1' }), good = E.get('recoveryCode')[0].code;
  for (let i = 0; i < 5; i++) await auth({ t: 'recover', user: user2, code: 'BBBB-BBBB-BBBB', pass: 'xxxxxx1' });
  check(/Too many wrong codes/.test(authErr(await auth({ t: 'recover', user: user2, code: good, pass: 'xxxxxx1' }))), '5 wrong codes lock that name for 15 minutes (even with the right code after)');

  console.log('saved + admin reset script');
  srv.kill(); await wait(1200);
  const db = JSON.parse(fs.readFileSync(SAVE, 'utf8')), acct = db.accounts[user];
  check(acct && acct.rhash && acct.rsalt && !JSON.stringify(db).includes(rc3.code.replace(/-/g, '')) && !JSON.stringify(db).includes('brandnew44'), 'the save keeps only hashes (no code or password in it)');
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'reset-password.js'), SAVE, user, 'adminset55'], { stdio: 'pipe' });
  start(); await wait(2500);
  check(welcomed(await auth({ t: 'login', user, pass: 'adminset55' })), 'scripts/reset-password.js sets a working password');
  const W2 = await auth({ t: 'login', user, pass: 'adminset55' });
  check(W2.get('welcome')[0].recAt === 0, 'and removes the old recovery code (the player is asked to make a new one)');

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) console.log(srvLog.split('\n').filter((l) => /error|Error/.test(l)).slice(0, 10).join('\n'));
  finish(fail ? 1 : 0);
})().catch((e) => { console.error(e); console.log(srvLog.slice(-2000)); finish(1); });
