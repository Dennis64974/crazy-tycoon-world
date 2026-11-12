// Reset named players to a brand-new start (they keep their account/login, name, colour and plot).
//   node scripts/reset-players.js <save.json> <name> [name...]
// STOP THE GAME SERVER FIRST (it would overwrite the file on its next autosave). A backup is written next to the save.
const fs = require('fs'), path = require('path');
const [file, ...names] = process.argv.slice(2);
if (!file || !names.length) { console.error('usage: node scripts/reset-players.js <save.json> <name> [name...]'); process.exit(1); }
const db = JSON.parse(fs.readFileSync(file, 'utf8')), W = db.world;
const backup = path.join(path.dirname(file), 'backups', `world3-before-reset-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`);
fs.mkdirSync(path.dirname(backup), { recursive: true }); fs.copyFileSync(file, backup); console.log('backup:', backup);
for (const name of names) {
  const p = Object.values(db.players).find((q) => q.name.toLowerCase() === name.toLowerCase());
  if (!p) { console.log(`- ${name}: not found, skipped`); continue; }
  // take their points back out of the Great Works
  for (const id of Object.keys(W.workBy || {})) { const v = W.workBy[id][p.id] || 0; if (v) { W.works[id].pts = Math.max(0, W.works[id].pts - v); delete W.workBy[id][p.id]; } }
  const keepKeys = ['id', 'name', 'color', 'home', 'claims', 'tokens', 'created'], kept = Object.fromEntries(keepKeys.map((k) => [k, p[k]]));
  for (const k of Object.keys(p)) delete p[k];
  Object.assign(p, kept, {
    cash: 500, lifetime: 0, machines: [], quest: 0, playtime: 0, stars: 0, starFloor: 0, shop: {}, pledge: null,
    stats: { produced: {}, sold: 0, delivered: 0, project: 0 }, rates: { exp: {}, imp: {} }, rateSince: 0,
    mine: { rank: 0, prestige: 0, shards: 0, ench: {}, bp: {}, bpLvl: 0, mined: 0, xp: 0, blocks: '' },   // empty blocks: the server digs a fresh mine
    lastSeen: Date.now(), lastDaily: '', streak: 0, plotPicked: true, keys: { common: 1, rare: 0, legendary: 0 },
    // flags so no old-save migration runs; floors left undefined so the server builds the 1-floor tower + starter line
    linesV1: true, linesV2: true, cleanV1: true, econV3: true, achV2: true, ach: {},
  });
  console.log(`- ${p.name}: reset to a fresh start`);
}
fs.writeFileSync(file, JSON.stringify(db)); console.log('saved', file);
