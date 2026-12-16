#!/usr/bin/env node
// 📊 Faucet/sink report from telemetry.jsonl (T3 / R14). One line per hour, written by server.js (Telemetry section).
//   node scripts/telemetry.js [data/telemetry.jsonl] [hours = 24]
'use strict';
const fs = require('fs'), path = require('path'), G = require('../shared/game.js');
const file = process.argv[2] || path.join(__dirname, '..', 'data', 'telemetry.jsonl'), hours = +process.argv[3] || 24;
if (!fs.existsSync(file)) { console.log(`No ${file} yet (the server writes one line per hour).`); process.exit(0); }
const rows = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).slice(-hours);
if (!rows.length) { console.log('No telemetry lines yet.'); process.exit(0); }
const sum = {}; for (const r of rows) for (const [k, v] of Object.entries(r.c || {})) sum[k] = (sum[k] || 0) + v;
const last = rows[rows.length - 1];
console.log(`📊 ${rows.length} line(s), one per hour: ${rows[0].t} → ${last.t} UTC · ${last.players} players · peak online ${Math.max(...rows.map((r) => r.online || 0))}`);
console.log(`   held now: $${G.fmt(last.cash)} cash, $${G.fmt(last.vault)} in vaults, ⭐ ${G.fmt(last.stars)}`);
const show = (title, pre) => {
  const list = Object.entries(sum).filter(([k]) => k.startsWith(pre)).sort((a, b) => b[1] - a[1]), tot = list.reduce((a, [, v]) => a + v, 0);
  console.log(`\n${title}: $${G.fmt(tot)}`);
  for (const [k, v] of list.slice(0, 15)) console.log(`   ${k.slice(pre.length).padEnd(18)} $${G.fmt(v).padEnd(9)} ${((100 * v) / (tot || 1)).toFixed(1)}%`);
  return tot;
};
const inn = show('💵 Cash created (faucets)', 'cash+'), out = show('🛒 Cash spent (sinks)', 'cash-');
console.log(`\n   spent / created: ${inn ? ((100 * out) / inn).toFixed(1) : 0}%`);
const other = ['shardsEarned', 'shardsSpent', 'starsEarned', 'starsSpent', 'floorsBuilt', 'linesBought', 'upgradesBought', 'ascensions', 'cratesOpened'];
console.log('\n🔢 Other counters: ' + other.filter((k) => sum[k]).map((k) => `${k} ${G.fmt(sum[k])}`).join(' · '));
const keys = Object.entries(sum).filter(([k]) => k.startsWith('keys_'));
if (keys.length) console.log('🗝️ Keys given: ' + keys.map(([k, v]) => `${k.slice(5)} ${v}`).join(' · '));
