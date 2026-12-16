// 📊 Player analytics from the server's events log (TASKS P13). No paid tools, no names, no IPs: only player ids.
//   node scripts/analytics.js [data/events.log] [days=14]      (cloud copy: npm run deploy -- analytics)
// The server (safety.js) writes one JSON line per event: signup {id}, login {id, play}, end {id, dur, play, lvl, fl, q, at}.
const fs = require('fs'), path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', 'data', 'events.log'), DAYS = +process.argv[3] || 14;
let lines; try { lines = fs.readFileSync(file, 'utf8').split('\n'); } catch { console.log(`No events yet (${file}). The server writes it from now on.`); process.exit(0); }
const ev = []; for (const l of lines) { if (!l) continue; try { ev.push(JSON.parse(l)); } catch {} }
const day = (ts) => new Date(ts).toISOString().slice(0, 10), dnum = (ts) => Math.floor(ts / 86400e3);
const P = new Map();   // id -> { su: signup ts, days: Set of day numbers seen, sessions, ends: [] }
for (const e of ev) {
  let p = P.get(e.id); if (!p) P.set(e.id, (p = { su: 0, days: new Set(), sessions: 0, last: null }));
  if (e.e === 'signup') p.su = e.ts;
  if (e.e === 'login') { p.days.add(dnum(e.ts)); p.sessions++; }
  if (e.e === 'end') { p.days.add(dnum(e.ts)); p.last = e; }
}
const now = Date.now(), today = dnum(now), pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '-');
console.log(`📊 ${ev.length} events, ${P.size} players seen, from ${ev.length ? day(ev[0].ts) : '-'} to ${ev.length ? day(ev[ev.length - 1].ts) : '-'}\n`);
console.log('day          signups  players  D1 back  D7 back   (D1 = came back the next day, D7 = came back 7+ days later)');
for (let d = today - DAYS + 1; d <= today; d++) {
  const news = [...P.values()].filter((p) => p.su && dnum(p.su) === d), active = [...P.values()].filter((p) => p.days.has(d)).length;
  const d1 = news.filter((p) => p.days.has(d + 1)).length, d7 = news.filter((p) => [...p.days].some((x) => x >= d + 7)).length;
  console.log(`${day(d * 86400e3)}   ${String(news.length).padStart(7)}  ${String(active).padStart(7)}  ${(d + 1 > today ? '…' : pct(d1, news.length)).padStart(7)}  ${(d + 7 > today ? '…' : pct(d7, news.length)).padStart(7)}`);
}
/* where new players quit: accounts made more than a day ago that never came back after their first day */
const gone = [...P.values()].filter((p) => p.su && dnum(p.su) < today - 1 && ![...p.days].some((x) => x > dnum(p.su)));
const all = [...P.values()].filter((p) => p.su && dnum(p.su) < today - 1);
console.log(`\n🚪 Never came back after day one: ${gone.length} of ${all.length} (${pct(gone.length, all.length)})`);
const bucket = (s) => (s < 60 ? '< 1 min' : s < 180 ? '1-3 min' : s < 600 ? '3-10 min' : s < 1800 ? '10-30 min' : '30+ min');
const count = (f) => { const m = {}; for (const p of gone) { const k = f(p); m[k] = (m[k] || 0) + 1; } return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}: ${n}`).join(' · '); };
if (gone.length) {
  console.log('  total playtime  ' + count((p) => bucket(p.last ? p.last.play : 0)));
  console.log('  last place      ' + count((p) => (p.last ? p.last.at : '?')));
  console.log('  quest step      ' + count((p) => 'q' + (p.last ? p.last.q : '?')));
  console.log('  tower floors    ' + count((p) => (p.last ? p.last.fl : '?') + ' fl'));
}
const ends = ev.filter((e) => e.e === 'end' && e.ts > now - DAYS * 86400e3);
if (ends.length) { const d = ends.map((e) => e.dur).sort((a, b) => a - b); console.log(`\n⏱️ Sessions (last ${DAYS} days): ${ends.length}, median ${Math.round(d[d.length >> 1] / 60)} min, longest ${Math.round(d[d.length - 1] / 60)} min`); }
