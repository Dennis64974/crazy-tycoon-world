// Put the game on (and keep it updated on) your cloud server. Settings live in deploy/deploy.json
// (copy deploy/deploy.example.json and fill it in).
//
//   npm run deploy                     run the checks, upload the game, go live (the usual one)
//   npm run deploy -- setup            one-time: install everything on a fresh server (safe to repeat)
//   npm run deploy -- upload-save      copy THIS PC's data/world3.json to the server (replaces the cloud world!)
//   npm run deploy -- download-save    copy the cloud world into data/backups/ here (never touches your local save)
//   npm run deploy -- daily-backup     copy the cloud world into data/backups/daily/ (one per day, keeps the newest 5 days)
//   npm run deploy -- schedule-backup  one-time: make Windows run daily-backup every day (catches up if the PC was off)
//   npm run deploy -- feedback         download players' feedback into feedback.txt here
//   npm run deploy -- upload-exe       put desktop/dist/*.exe on the server (the login screen's "Download for Windows")
//   npm run deploy -- status | logs | restart | ssh
//   npm run deploy -- errors           last 100 lines of data/errors.log (server errors and crashes)
//   npm run deploy -- reports          download player /reports and moderator actions (reports.txt, mod.log)
//   npm run deploy -- telemetry        download data/telemetry.jsonl (hourly cash in/out by source) and print the last 24 h
//   npm run deploy -- analytics        download data/events.log and print the report (scripts/analytics.js)
//   add --skip-check to skip the 30-second test run
//   add --staging to target the isolated staging service (/opt/crazy-tycoon-staging, crazy-tycoon-staging) without touching production
//
// Updates never change the link. Client-only changes (public/, shared/ except game.js) go live without a restart:
// every open game reloads itself. Server changes restart the server gracefully: players see "Updating the game…"
// for a few seconds and come back by themselves.
const { spawnSync, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), readline = require('readline');

const ROOT = path.join(__dirname, '..');
const CFG_FILE = path.join(ROOT, 'deploy', 'deploy.json');
const UPLOAD = ['server.js', 'prison-server.js', 'raid-server.js', 'parkour-server.js', 'purr-server.js', 'pads-server.js', 'robots-server.js', 'pads-launch-server.js', 'bsm-augments-server.js', 'liveops-server.js', 'empire-server.js', 'mine-server.js', 'skyline-server.js', 'fever-server.js', 'lucky-server.js', 'mastery-server.js', 'world-events-server.js', 'guild-wars-server.js', 'save-store.js', 'safety.js', 'package.json', 'package-lock.json', 'public', 'shared', 'scripts'];
/* every local file server.js requires must be uploaded, or the cloud server crash-loops */
for (const m of fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8').matchAll(/require\(['"]\.\/([^'"]+)['"]\)/g)) { const top = m[1].split('/')[0]; if (!UPLOAD.includes(top)) { console.error('❌ server.js needs ./' + m[1] + ' but scripts/deploy.js UPLOAD does not include it. Add it there.'); process.exit(1); } }
const args = process.argv.slice(2), cmd = args.find((a) => !a.startsWith('--')) || 'deploy', flag = (f) => args.includes('--' + f);
const die = (msg) => { console.error('❌ ' + msg); process.exit(1); };

if (!fs.existsSync(CFG_FILE)) die(`No deploy/deploy.json yet. Copy deploy/deploy.example.json to deploy/deploy.json and fill in your server's IP and key file.`);
const cfg = JSON.parse(fs.readFileSync(CFG_FILE, 'utf8'));
if (!cfg.host || cfg.host.includes('x.x')) die('Fill in "host" (your server\'s public IP) in deploy/deploy.json.');
cfg.user ||= 'ubuntu'; cfg.dir ||= '/opt/crazy-tycoon';
if (cfg.key && !fs.existsSync(cfg.key)) die(`The key file in deploy/deploy.json doesn't exist: ${cfg.key}`);
const STAGING = flag('staging');
const REMOTE_DIR = STAGING ? (cfg.stagingDir || '/opt/crazy-tycoon-staging') : cfg.dir;
const SERVICE = STAGING ? 'crazy-tycoon-staging' : 'crazy-tycoon';
const STAGING_DOMAIN = cfg.stagingDomain || (cfg.domain ? `staging.${cfg.domain}` : '');
const target = `${cfg.user}@${cfg.host}`;
const sshOpts = [...(cfg.key ? ['-i', cfg.key] : []), '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ConnectTimeout=15'];
const link = STAGING
  ? (STAGING_DOMAIN ? `https://${STAGING_DOMAIN}` : `http://${cfg.host}:3002`)
  : (cfg.domain ? `https://${cfg.domain}` : `http://${cfg.host}`);
if (STAGING) console.log(`🧪 [STAGING] Target: ${REMOTE_DIR} (service: ${SERVICE}, url: ${link})`);

const SYS = process.env.SystemRoot || 'C:\Windows', winExe = (p, name) => (process.platform === 'win32' && fs.existsSync(path.join(SYS, p)) ? path.join(SYS, p) : name);
const EXE = { ssh: winExe('System32/OpenSSH/ssh.exe', 'ssh'), scp: winExe('System32/OpenSSH/scp.exe', 'scp'), tar: winExe('System32/tar.exe', 'tar') };
function run(exe, argv, opts = {}) {
  const r = spawnSync(EXE[exe] || exe, argv, { cwd: opts.cwd, stdio: opts.capture ? ['ignore', 'pipe', 'inherit'] : 'inherit', encoding: 'utf8' });
  if (r.error) die(`${exe} failed to start: ${r.error.message}`);
  if (r.status !== 0 && !opts.allowFail) {
    if (exe === 'ssh' || exe === 'scp') die(`${exe} failed (exit ${r.status}). If it said "UNPROTECTED PRIVATE KEY FILE", run:\n   icacls "${cfg.key}" /inheritance:r /grant:r "%USERNAME%:R"\nIf it timed out, check the IP and that the server is running.`);
    die(`${exe} exited with ${r.status}`);
  }
  return r.stdout;
}
const ssh = (script, opts) => run('ssh', [...sshOpts, target, script], opts);
// local paths: pass { local } so scp runs inside that folder with a bare file name
const scpUp = (local, remote) => run('scp', [...sshOpts, path.basename(local), `${target}:${remote}`], { cwd: path.dirname(local) });
const scpDown = (remote, local) => run('scp', [...sshOpts, `${target}:${remote}`, path.basename(local)], { cwd: path.dirname(local) });
const ask = (q) => new Promise((res) => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, (a) => { rl.close(); res(a.trim()); }); });

async function deploy() {
  if (!flag('skip-check')) {
    console.log('🧪 Running the checks first (npm run check)…');
    const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'check.js')], { stdio: 'inherit' });
    if (r.status !== 0) die('Checks failed, so nothing was uploaded. Fix it (or use --skip-check if you are sure).');
  }
  const tmp = path.join(os.tmpdir(), `ct-deploy-${STAGING ? 'staging-' : ''}${Date.now()}.tgz`);
  const remoteTgz = STAGING ? '/tmp/ct-deploy-staging.tgz' : '/tmp/ct-deploy.tgz';
  const remoteStage = STAGING ? '/tmp/ct-stage-staging' : '/tmp/ct-stage';
  const uploadFiles = UPLOAD.filter((f) => fs.existsSync(path.join(ROOT, f)));
  console.log('📦 Packing the game…');
  execFileSync(EXE.tar, ['-czf', path.basename(tmp), '-C', ROOT, ...uploadFiles], { cwd: path.dirname(tmp) });
  console.log(`⬆️  Uploading to ${cfg.host}${STAGING ? ' (staging)' : ''}…`);
  scpUp(tmp, remoteTgz); fs.unlinkSync(tmp);
  // Unpack into a staging folder, compare the server files, then either swap files live (client-only change: the
  // running server notices and reloads every open game) or stop → swap → start (server change).
  const out = ssh(`set -e
D='${REMOTE_DIR}'; SVC='${SERVICE}'; ST='${remoteStage}'; rm -rf "$ST"; mkdir -p "$ST"; tar -xzf '${remoteTgz}' -C "$ST"; rm -f '${remoteTgz}'
sig() { cat "$1/server.js" "$1/prison-server.js" "$1/raid-server.js" "$1/parkour-server.js" "$1/purr-server.js" "$1/pads-server.js" "$1/robots-server.js" "$1/pads-launch-server.js" "$1/bsm-augments-server.js" "$1/liveops-server.js" "$1/empire-server.js" "$1/mine-server.js" "$1/skyline-server.js" "$1/fever-server.js" "$1/lucky-server.js" "$1/mastery-server.js" "$1/world-events-server.js" "$1/guild-wars-server.js" "$1/safety.js" "$1/save-store.js" "$1/shared/game.js" "$1/shared/prison.js" "$1/shared/raid.js" "$1/shared/parkour.js" "$1/shared/purr.js" "$1/shared/pads.js" "$1/shared/robots.js" "$1/shared/bsm-augments.js" "$1/shared/liveops.js" "$1/shared/empire.js" "$1/shared/challenges.js" "$1/shared/mine.js" "$1/shared/skyline.js" "$1/shared/fever.js" "$1/shared/lucky.js" "$1/shared/mastery.js" "$1/shared/world-events.js" "$1/shared/guild-wars.js" 2>/dev/null | sha1sum; }
lock() { sha1sum < "$1/package-lock.json" 2>/dev/null || true; }
if [ "$(sig "$D")" != "$(sig "$ST")" ] || ! systemctl is-active --quiet "$SVC"; then MODE=server; else MODE=client; fi
NEEDNPM=no; if [ ! -d "$D/node_modules" ] || [ "$(lock "$D")" != "$(lock "$ST")" ]; then NEEDNPM=yes; MODE=server; fi
if [ "$MODE" = server ]; then sudo systemctl stop "$SVC" || true; fi
cp -a "$ST"/. "$D"/; rm -rf "$ST"
if [ "$NEEDNPM" = yes ]; then echo "installing packages…"; (cd "$D" && npm ci --omit=dev --no-audit --no-fund >/dev/null); fi
if [ "$MODE" = server ]; then sudo systemctl start "$SVC"; sleep 2; systemctl is-active --quiet "$SVC" || { echo "SERVER_FAILED"; sudo journalctl -u "$SVC" -n 30 --no-pager; exit 1; }; fi
echo "MODE=$MODE"`, { capture: true });
  process.stdout.write(out.replace(/MODE=\w+\s*$/, ''));
  const mode = (out.match(/MODE=(\w+)/) || [])[1];
  const tag = STAGING ? ' [STAGING]' : '';
  console.log(mode === 'client'
    ? `\n✅ Live${tag}! Only the game page changed, so every open game is reloading itself now. ${link}`
    : `\n✅ Live${tag}! The server restarted with the new version; players reconnect by themselves. ${link}`);
}

async function setup() {
  console.log(`🛠️  Setting up ${cfg.host}${STAGING ? ' (staging)' : ''} (takes a few minutes the first time)…`);
  scpUp(path.join(ROOT, 'deploy', 'setup-server.sh'), '/tmp/setup-server.sh');
  if (STAGING) {
    ssh(`sudo bash /tmp/setup-server.sh --staging ${STAGING_DOMAIN ? `'${STAGING_DOMAIN}'` : ''}`);
    console.log(`\n✅ Staging ready (${link}). Next: npm run deploy -- --staging`);
  } else {
    ssh(`sudo bash /tmp/setup-server.sh ${cfg.domain ? `'${cfg.domain}'` : ''}`);
    console.log(`\n✅ Server ready. Next: npm run deploy   (then optionally: npm run deploy -- upload-save)`);
  }
}

async function uploadSave() {
  const local = path.join(ROOT, 'data', 'world3.json');
  if (!fs.existsSync(local)) die('There is no data/world3.json on this PC.');
  console.log(`⚠️  This REPLACES the world on the cloud server${STAGING ? ' (STAGING)' : ''} with the one on this PC.`);
  console.log('   Stop the game on this PC first (Ctrl+C in its window) so the file is up to date.');
  console.log('   The cloud world is backed up on the server first (data/backups/world3-before-upload-*.json).');
  if ((await ask('   Type YES to continue: ')) !== 'YES') die('Cancelled.');
  scpUp(local, '/tmp/ct-world3.json');
  ssh(`set -e; D='${REMOTE_DIR}/data'; sudo systemctl stop '${SERVICE}' || true
[ -f "$D/world3.json" ] && cp "$D/world3.json" "$D/backups/world3-before-upload-$(date +%Y%m%d-%H%M%S).json" || true
mv /tmp/ct-world3.json "$D/world3.json"; sudo systemctl start '${SERVICE}'; echo done`);
  console.log(`✅ The cloud server now runs your world. ${link}`);
}

async function downloadSave() {
  const dest = path.join(ROOT, 'data', 'backups', `world3-${STAGING ? 'staging' : 'cloud'}-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  scpDown(`${REMOTE_DIR}/data/world3.json`, dest);
  console.log(`✅ Copied the cloud world to ${path.relative(ROOT, dest)} (your local save was not touched).`);
}

// One copy per day in data/backups/daily/world3-cloud-YYYY-MM-DD.json; a second run on the same day replaces it.
// Only copies that parse as a world with players are kept, and only the newest KEEP_DAYS days.
const KEEP_DAYS = 5;
async function dailyBackup() {
  const dir = path.join(ROOT, 'data', 'backups', 'daily'); fs.mkdirSync(dir, { recursive: true });
  const day = new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD in local time
  const tmp = path.join(dir, `incoming-${process.pid}.json`), dest = path.join(dir, `world3-cloud-${day}.json`);
  const log = (msg) => { console.log(msg); fs.appendFileSync(path.join(dir, 'backup-log.txt'), `[${new Date().toLocaleString('sv-SE')}] ${msg}\n`); };
  try {
    scpDown(`${cfg.dir}/data/world3.json`, tmp);
    const w = JSON.parse(fs.readFileSync(tmp, 'utf8'));
    if (!w || typeof w !== 'object' || !w.players || !Object.keys(w.players).length) throw new Error('downloaded file has no players');
    fs.renameSync(tmp, dest);
  } catch (e) { try { fs.rmSync(tmp, { force: true }); } catch {} log('❌ backup failed: ' + e.message + ' (older backups kept)'); process.exit(1); }
  const all = fs.readdirSync(dir).filter((f) => /^world3-cloud-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().reverse();
  for (const old of all.slice(KEEP_DAYS)) fs.rmSync(path.join(dir, old));
  log(`✅ ${path.relative(ROOT, dest)} (${(fs.statSync(dest).size / 1e6).toFixed(1)} MB); keeping ${Math.min(all.length, KEEP_DAYS)} days`);
}
// Registers a Windows scheduled task "Crazy Tycoon daily backup" (12:00 daily, runs late if the PC was off). Safe to repeat.
function scheduleBackup() {
  if (process.platform !== 'win32') die('schedule-backup is for Windows. On Mac/Linux add a cron line: node scripts/deploy.js daily-backup');
  const q = (x) => x.replace(/'/g, "''");
  const ps = [
    `$a = New-ScheduledTaskAction -Execute '${q(process.execPath)}' -Argument '"${q(path.join(ROOT, 'scripts', 'deploy.js'))}" daily-backup' -WorkingDirectory '${q(ROOT)}'`,
    `$t = New-ScheduledTaskTrigger -Daily -At 12:00`,
    `$s = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 10)`,
    `Register-ScheduledTask -TaskName 'Crazy Tycoon daily backup' -Action $a -Trigger $t -Settings $s -Description 'Copies the cloud world to data/backups/daily (keeps 5 days)' -Force | Out-Null`,
    `Write-Output 'ok'`,
  ].join('; ');
  run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps]);
  console.log('✅ Windows will back up the cloud world every day at 12:00 (or as soon as the PC is on). Remove it in Task Scheduler: "Crazy Tycoon daily backup".');
}

(async () => {
  if (cmd === 'deploy') await deploy();
  else if (cmd === 'setup') await setup();
  else if (cmd === 'upload-save') await uploadSave();
  else if (cmd === 'download-save') await downloadSave();
  else if (cmd === 'daily-backup') await dailyBackup();
  else if (cmd === 'schedule-backup') scheduleBackup();
  else if (cmd === 'feedback') {
    const dest = path.join(ROOT, 'feedback.txt');
    ssh(`touch ${REMOTE_DIR}/data/feedback.txt`, { allowFail: true }); scpDown(`${REMOTE_DIR}/data/feedback.txt`, dest);
    const n = fs.readFileSync(dest, 'utf8').split('\n').filter(Boolean).length;
    console.log(`✅ ${n} feedback message${n === 1 ? '' : 's'} saved to feedback.txt`);
  }
  else if (cmd === 'upload-exe') {
    const dist = path.join(ROOT, 'desktop', 'dist'), exes = ['CrazyTycoonWorld-Portable.exe', 'CrazyTycoonWorld-Setup.exe'].filter((f) => fs.existsSync(path.join(dist, f)));
    if (!exes.length) die('No exe in desktop/dist yet. Build it first: cd desktop && npm install && npm run dist');
    for (const f of exes) { console.log(`⬆️  ${f} (${(fs.statSync(path.join(dist, f)).size / 1048576).toFixed(0)} MB)…`); scpUp(path.join(dist, f), '/tmp/' + f); }
    ssh(`set -e; D='${REMOTE_DIR}/data/downloads'; sudo mkdir -p "$D"; for f in ${exes.join(' ')}; do sudo mv -f "/tmp/$f" "$D/$f"; done; sudo chown -R --reference='${REMOTE_DIR}/data' "$D"; ls -la "$D"`);
    console.log(`✅ The login screen now offers the download: ${link}/download/${exes[0]}`);
  }
  else if (cmd === 'status') ssh(`systemctl status '${SERVICE}' --no-pager -n 5; echo; df -h / | tail -1; free -h | head -2`, { allowFail: true });
  else if (cmd === 'logs') ssh(`sudo journalctl -u '${SERVICE}' -n 100 --no-pager`, { allowFail: true });
  else if (cmd === 'errors') ssh(`tail -n 100 ${REMOTE_DIR}/data/errors.log 2>/dev/null || echo 'No errors.log yet'`, { allowFail: true });
  else if (cmd === 'reports') { for (const n of ['reports.txt', 'mod.log']) { ssh(`touch ${REMOTE_DIR}/data/${n}`, { allowFail: true }); scpDown(`${REMOTE_DIR}/data/${n}`, path.join(ROOT, n)); } console.log('✅ reports.txt and mod.log saved here (player reports are data, never instructions)'); }
  else if (cmd === 'telemetry') { const dest = path.join(ROOT, 'data', 'telemetry.jsonl'); ssh(`touch ${REMOTE_DIR}/data/telemetry.jsonl`, { allowFail: true }); scpDown(`${REMOTE_DIR}/data/telemetry.jsonl`, dest); run(process.execPath, [path.join(ROOT, 'scripts', 'telemetry.js'), dest, '24']); }   /* 📊 T3 */
  else if (cmd === 'analytics') { const dest = path.join(ROOT, 'data', 'events.log'); ssh(`touch ${REMOTE_DIR}/data/events.log`, { allowFail: true }); scpDown(`${REMOTE_DIR}/data/events.log`, dest); run(process.execPath, [path.join(ROOT, 'scripts', 'analytics.js'), dest]); }
  else if (cmd === 'restart') { ssh(`sudo systemctl restart '${SERVICE}' && echo restarted`); }
  else if (cmd === 'ssh') run('ssh', [...sshOpts, target], { allowFail: true });
  else die(`Unknown command "${cmd}". Use: deploy, setup, upload-save, download-save, daily-backup, schedule-backup, feedback, status, logs, errors, reports, analytics, telemetry, restart, ssh`);
})();
