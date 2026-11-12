# 🐾 Critter Ranch: the new side mode (key 4)

Status 2026-11-12: rules, wiring and tests are done; the action handlers and most of the menu are open tasks
(TASKS.md → "🐾 Critter Ranch"). Hidden from players until `R.OPEN = true` in shared/ranch.js (local testing:
start the server with `RANCH_OPEN=1`).

## The idea in one line
Hatch critters, then **put them to work on your tower's conveyor lines** (each one boosts its line) or **let them rest at the
ranch**, where they forage 🍖 Treats to hatch, feed and upgrade more. Collecting feeds the main game instead of being a
separate game (player feedback: "pets was almost better"; research R9/§8).

## Core loop
1. **Hatch** an egg (🍖 Treats; the first 3 Meadow Eggs are free) → a random critter: species (rarity), trait, rarely shiny.
2. **Choose**: give it a **job** on a tower line (+X% that line's ore value) *or* leave it **resting** (forages Treats).
   That trade-off is the main decision: more income now vs. more critters later.
3. **Grow**: critters gain XP over time (working 3/min, resting 1/min) and from **feeding** Treats (1 Treat = 2 XP).
4. **Merge**: 3 critters of the same species and stars → 1 critter with **+1 star** (★1–★5; power ×1.6 / ×2.6 / ×4.2 / ×7).
5. **Collect**: every species × star you have owned is an **Index** entry; each gives +0.25% tower sales forever
   (**Ranch Mastery**, max +45% at 180 entries).
6. **Upgrade** the ranch with Treats: Bigger Pen (room), Work Permits (more workers), Forage (+Treats), Incubator (luck).

## Numbers (all in shared/ranch.js, tested by scripts/test-ranch.js)
| Thing | Value |
|---|---|
| Eggs (unlock at tower climb) | Meadow 1 · Ember 10 · Frost 25 · Bog 50 · Storm 100 · Void 200 (climb = `G.climbOf(p)`: 50 per Ascension) |
| Egg cost (Treats) | 40 · 400 · 4K · 40K · 400K · 4M |
| Base power (%) | 5 · 8 · 12 · 18 · 27 · 40 (common, Lv 1, ★1) |
| Rarity (weight, power x) | common 50 x1 · uncommon 28 x1.5 · rare 14 x2.2 · epic 6 x3.2 · legendary 1.8 x4.8 · mythic 0.2 x7 |
| Level | +5% power per level; max level 20 + 5 × stars; XP to next = 10 × lv^1.5 |
| Shiny | 1 in 250, power ×1.5 |
| Traits | none 60% · 💨 Speedy 12% (half the bonus becomes ore/s) · 🍀 Lucky 12% (a quarter becomes gilded chance) · 🧺 Forager 10% (×2 Treats) · 📚 Studious 6% (×2 XP) |
| Treats | a resting critter forages 2/min × (egg tier + 1) × rarity × stars × traits × Forage; offline 25%, 24 h cap |
| Pen / workers | 8 critters (+4 per Bigger Pen, 10 levels) · 3 workers (+2 per Work Permit, 12 levels) |
| Release | gives back 25% of its egg's cost |

Balance intent: a worker boosts ONE line, and only a few lines can have one, so the total tower boost stays modest. The
tower's best (top-floor) lines are where workers matter. Check pacing with the economy simulator (TASKS T2) once it exists.

## Where the code lives
| File | What | Who |
|---|---|---|
| `shared/ranch.js` | all rules and numbers (`R` in Node, `RANCH` in the browser) | done; tests `npm run test:ranch` |
| `ranch-server.js` | server: player data (`ensure`), Treats ticking (`tick`), tower hook (`lineBoost`), message handlers | wiring done; handlers = tasks RS1–RS6; tests `npm run test:ranch-server` |
| `public/ranch.js` | the Ranch menu (key 4 / toolbar 🐾) | skeleton + Pen list done; tabs = tasks RC1–RC6 |
| `server.js` | only wiring: `makeRanch(...)`, `ranch.ensure(p)` in ensurePlayer, `ranch.lineBoost` in `BaseSim.rebuild`, `...ranch.handlers`, `ranch.tick(dt)`, `me.ranch` / `me.ranchOpen` / `me.ranchMastery` | done; avoid touching |
| `public/client.js` | only wiring: import, `ranchUI()`, `K === 'ranch'` branch, key 4, `'ranch…'` messages → `ranchUI().onMsg` | done; avoid touching |
| `shared/game.js` | `sideMult` adds `p.ranchMastery` | done |

Player data `p.ranch` (saved): `{ v, treats, treatsTotal, crits: [critter], nu, idx: { 'species:star': 1 }, up: { id: level }, hatched, free, last }`.
Critter: `{ u, s, star, lv, xp, tr, sh, job: null | { f, slot }, lk }`.

## Messages
| Client → server | Fields | Server checks |
|---|---|---|
| `ranchHatch` | `egg` | egg exists, unlocked by climb, pen not full, free egg (Meadow) or enough Treats |
| `ranchAssign` | `u, f, slot` (or `f: null` to take it off) | own critter, integer f/slot, that line exists in the tower sim, worker cap; a critter already on that line is swapped off |
| `ranchMerge` | `u` | `R.mergeGroup` finds 3; the kept one gets +1 star and the best level of the three; new Index entry |
| `ranchFeed` | `u, n` | positive integer n ≤ Treats; critter below max level |
| `ranchUp` | `id` | known upgrade (own property of R.UPGRADES), below max, enough Treats |
| `ranchLock` / `ranchRelease` | `u` | release: not locked, not working; refund 25% of egg cost |
Server → client: `me` (with `ranch`), `ranchHatched { c }` (for a reveal animation), toasts.

## Phases
1. **Menu mode (now):** RS1–RS6 + RC1–RC6. Playable end to end from the menu.
2. **Hooks into the rest of the game:** worker badge on line consoles and the Lines menu, Treats/egg rewards in crates,
   Great Works points from hatching (`pledgePoints(p, pts, 'ranch')`), achievements, daily quests, a 🐾 Ranchers leaderboard,
   changelog entry, then open it (`R.OPEN = true`).
3. **Make it physical:** critters visible next to the line they work on in your tower; a walk-in ranch (like the Casino
   room: a far-away origin, a pen where resting critters wander, an incubator console); one companion critter that follows you.
4. **Later ideas (ask the user):** Stampede event (×3 Treats for a minute), weather that changes which eggs are lucky,
   a seasonal County Fair (show your best critter, cosmetic prizes), a ranch prestige.
