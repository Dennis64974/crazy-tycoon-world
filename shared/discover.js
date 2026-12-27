// 🧭 FUN-A "Things to do": one stop per side mode / system. Try each once for a one-time reward (server: server.js
// `// ===================== Discovery (FUN-A)`, client card: public/discover.js). Loaded by Node (require) and the browser (global DISC).
// check(p) runs on the SERVER save (p); keep it cheap and safe on old saves. Never reorder ids: p.disc[id] = 1 once rewarded.
(function (root) {
  const sc = (p, k) => (p && p.stats && p.stats.c && p.stats.c[k]) || 0;
  const LIST = [
    { id: 'mine', icon: '⛏️', name: 'The Mine', act: 'mine', key: 'mine', goal: 'Mine 20 blocks',
      why: 'Mine Mastery makes everything your tower sells worth more. Shards buy pickaxes and perks.',
      how: 'Press 2, or walk through the Mine door in your tower.',
      check: (p) => ((p.mine && p.mine.mined) || 0) >= 20 },
    { id: 'basement', icon: '🔫', name: 'The Basement', act: 'basement', key: 'bsm', goal: 'Clear floor B1',
      why: 'A shooter under your tower. Every floor deeper raises your tower sales (Basement Mastery) and drops Scrap for guns.',
      how: 'Press 3, or the Basement door in your tower.',
      check: (p) => ((p.bsm && p.bsm.best) || 0) >= 1 },
    { id: 'parkour', icon: '🏃', name: 'Parkour', act: 'pkr', key: 'common', goal: 'Finish one course',
      why: 'Course stars and trial medals give a permanent tower bonus (Runner Mastery).',
      how: 'Press 8.',
      check: (p) => sc(p, 'pkrLevels') >= 1 },
    { id: 'purr', icon: '🐱', name: 'Purr Tycoon', act: 'purr', key: 'common', goal: 'Adopt your first unit',
      why: 'A cosy clicker that keeps going on the side. Its prestige levels add a tower bonus.',
      how: 'Press 4: pet the cat, then adopt a unit.',
      check: (p) => !!(p.purr && Array.isArray(p.purr.n) && p.purr.n.some((x) => x > 0)) },
    { id: 'works', icon: '🏛️', name: 'Great Works', act: 'works', key: 'common', goal: 'Pick a monument',
      why: 'Your tower helps build a server-wide monument. Every finished stage boosts every player for good.',
      how: 'Press L (or visit the Capital with 5) and pick one.',
      check: (p) => !!p.pledgeChosen },
    { id: 'daily', icon: '📅', name: 'Daily quests', act: 'goals', key: 'daily', goal: 'Finish one daily quest',
      why: 'Three new quests every day pay cash and crate keys; all three add a bonus chest.',
      how: 'They are listed below in this panel (J).',
      check: (p) => sc(p, 'dailyDone') >= 1 },
    { id: 'guild', icon: '🛡️', name: 'Guilds', act: 'guild', key: 'common', goal: 'Join or found a guild',
      why: 'Play with others: guild perks, guild wars and a shared tag next to your name.',
      how: 'Press O and join one (or make your own).',
      guest: 'Guests: save your account first (💾 Save Progress, top left).',
      check: (p) => !!p.guild },
    { id: 'like', icon: '❤️', name: 'Visit a tower', act: 'travel', key: 'common', goal: "Like another player's tower",
      why: 'See how others build, and likes count for Tower of the Week (the top towers win keys every week).',
      how: 'Fast Travel → 🎲 Find a tower to like, then press ❤️ on their tower.',
      check: (p) => !!((p.likedW && Array.isArray(p.likedW.ids) && p.likedW.ids.length) || (p.likedWPrev && Array.isArray(p.likedWPrev.ids) && p.likedWPrev.ids.length)) },
  ];
  const DONE_KEYS = [['rare', 1], ['mine', 1]];   // finishing every stop
  const api = { LIST, DONE_KEYS, byId: (id) => LIST.find((d) => d.id === id) || null,
    count: (disc) => LIST.reduce((n, d) => n + (disc && disc[d.id] ? 1 : 0), 0),
    next: (disc) => LIST.find((d) => !(disc && disc[d.id])) || null };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DISC = api;
})(typeof window !== 'undefined' ? window : this);
