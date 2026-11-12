// Give a player a finished tower: N floors, every floor's 10 lines built to that floor's requirement (dropper Mk,
// both Ore Upgraders at the required level, Export Dock level, conveyors to match). Their old machines are replaced;
// cash, mine, cosmetics, stars and everything else are kept (stars only come from Ascending).
//   node scripts/grant-floors.js <save.json> <name> <floors>
// STOP THE GAME SERVER FIRST (it would overwrite the file on its next autosave). A backup is written next to the save.
const fs = require('fs'), path = require('path'), G = require('../shared/game.js');
const [file, name, nArg] = process.argv.slice(2), floors = Math.max(1, Math.min(500, nArg | 0));
if (!file || !name || !nArg) { console.error('usage: node scripts/grant-floors.js <save.json> <name> <floors>'); process.exit(1); }
const db = JSON.parse(fs.readFileSync(file, 'utf8'));
const p = Object.values(db.players).find((q) => q.name.toLowerCase() === name.toLowerCase());
if (!p) { console.error(`no player named ${name}`); process.exit(1); }
const backup = path.join(path.dirname(file), 'backups', `world3-before-grant-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`);
fs.mkdirSync(path.dirname(backup), { recursive: true }); fs.copyFileSync(file, backup); console.log('backup:', backup);

const F = G.footOf(p.home), machines = [];
for (let f = 0; f < floors; f++) {
  const dl = G.floorReqLv(f), ul = G.floorReqUpg(f), el = G.floorReqExp(f), bt = G.beltTierFor(dl);
  for (let slot = 0; slot < G.LINES.PER_FLOOR; slot++) {
    const parts = G.lineMachines(F, f, slot, G.oreOfFloor(G.absF(p.asc, f))), S0 = G.LINE_SLOTS[slot], x0 = F.x0 + S0.x0;
    for (const q of parts) {
      const at = q.x - x0;
      if (q.k === 'dropper') q.lv = dl || undefined;
      else if (q.k === 'export') q.lv = el || undefined;
      else if (q.k === 'belt' && G.LINES.UPG_AT.includes(at)) { q.k = 'upgrader'; q.lv = ul || undefined; delete q.r; }
      else if (q.k === 'belt') q.lv = bt || undefined;
      machines.push(q);
    }
  }
}
p.machines = machines; p.floors = floors; p.beltsAuto = true;
p.rates = { exp: {}, imp: {} }; p.rateSince = Date.now();   // production rates are relearned by the server
fs.writeFileSync(file, JSON.stringify(db));
const ready = G.topFloorReady(p);
console.log(`${p.name}: ${floors} floors, ${machines.filter((m) => m.k === 'dropper').length} lines, top floor ${ready}/10 ready, stars ${p.stars}`);
