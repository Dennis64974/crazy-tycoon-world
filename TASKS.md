# Task board

Rules: AGENTS.md. Claim before you code, re-read this file before saving it, one task per agent at a time.
Format: `- [ID] title — details · files · size (S/M/L)` and when claimed: `@name, started YYYY-MM-DD HH:MM, area: …`.
R-numbers point to GAMEPLAY-RESEARCH.txt.

## In progress
- [T2] Economy simulator `scripts/sim-economy.js` (R1): time to floor 10/25/50, first Ascension, Ascension 2-5, for a
  few perk sets. Only reads shared/game.js. · new file · M
  @gemma4, started 2026-11-12 10:00, area: economy_sim

## 🐾 Critter Ranch (new side mode; read RANCH-DESIGN.md first)
**2026-11-13 @claude (user: "fix up ranch add it"): RS1-RS6, RC1-RC6, RH2 and RH6 are DONE and the Ranch is OPEN (shared/ranch.js OPEN = true).
Server tests: 37/37. Still open: RH1 worker badge, RH3 achievements, RH4 crate rewards, RH5 leaderboard tab, RP1-RP3 physical.**
How to work on these: do ONE task at a time, in order. Each one says the file, the function and how to test it.
Only edit the file named in the task. Run the test named in the task until it passes, then `npm run check` with your ports.
Server tests: `TEST_PORT=4522 npm run test:ranch-server` (all) or `node scripts/test-ranch-server.js RS1` (one group).
PowerShell: `$env:TEST_PORT=4522; node scripts/test-ranch-server.js RS1`.
In every server handler: follow the 4 rules at the top of ranch-server.js (isOpen, settleNow, validate, done).

Server (file: ranch-server.js, object `handlers`; replace the `return err(s, '🚧 …')` stub)
- [RS1] `ranchHatch(s, m)`: hatch an egg. Steps: `const p = s.p, r = p.ranch; settleNow(p);` → `const E = R.eggById(m && m.egg)`,
  refuse if missing → refuse if `!R.eggUnlocked(E.id, G.climbOf(p))` → refuse if `r.crits.length >= R.penCap(r)` → free if
  `r.free > 0 && E.id === 'meadow'` (then `r.free--`) else refuse if `r.treats < E.cost`, else `r.treats -= E.cost` →
  `const h = R.rollHatch(E.id, R.hatchLuck(r), Math.random)` → push `{ u: r.nu++, s: h.s, star: 1, lv: 1, xp: 0, tr: h.tr, sh: h.sh, job: null, lk: false }`
  → `r.idx[R.idxKey(c)] = 1; r.hatched++; bump(p, 'ranchHatch');` → `send(s, { t: 'ranchHatched', c })` → `done(s, false)`.
  Test: RS1 group. · S
- [RS2] `ranchAssign(s, m)`: `m.f === null` → take the critter off (`c.job = null; done(s, true)`). Otherwise f and slot must be
  integers (`Number.isInteger`) and the line must exist: `sims.get(p.id).lines.some((L) => L.f === f && L.slot === slot)`.
  If another critter works there (`workerOn(p, f, slot)`) it gets `job = null` (swap). A critter that had no job needs a free
  permit: count of critters with a job < `R.workerCap(r)` (a swap doesn't need one). Then `c.job = { f, slot }; done(s, true)`.
  Test: RS2 (includes "+5% line income": that proves the tower hook works). · S
- [RS3] `ranchMerge(s, m)`: `const g = R.mergeGroup(r, m && m.u)`; refuse if null. Keep `g[0]`: `star + 1`, `lv` = best lv of
  the 3, `xp = 0`; remove the other two from `r.crits`; add `r.idx[R.idxKey(kept)] = 1`; `done(s, false)`. Test: RS3. · S
- [RS4] `ranchFeed(s, m)`: n must be an integer >= 1 and <= r.treats; refuse a critter at `R.maxLevel(c.star)`;
  `r.treats -= n; R.addXp(c, n * R.FEED_XP); done(s, false)`. Test: RS4. · S
- [RS5] `ranchUp(s, m)`: id must be a string AND `Object.prototype.hasOwnProperty.call(R.UPGRADES, id)` (blocks '__proto__');
  refuse at max level or if `r.treats < R.upCost(id, lv)`; then pay and `r.up[id] = lv + 1`. Test: RS5. · S
- [RS6] `ranchLock` toggles `c.lk`. `ranchRelease`: refuse locked or working critters; remove it; refund
  `R.EGGS[R.SPECIES[c.s].eggIndex].cost * 0.25` Treats. Test: RS6. · S

Client (file: public/ranch.js; test: `npm run check` with your ports, then look at it: `RANCH_OPEN=1 PORT=4523 SAVE_FILE=<temp>/t.json DEV_CASH=1e9 node server.js`, open http://localhost:4523, press 4)
- [RC1] Eggs tab (`renderEggs`): a card per `R.EGGS` entry; see the comment above the function. · S
- [RC2] Pen tab (`renderPen`): per critter Feed (10 / 100 / max), Merge (enabled when `R.mergeGroup(r, c.u)`), 🔒 Lock, Release
  (ask twice: first click arms it for 3 s). Rarity colour from `R.RAR[sp.r].color`, trait icon `R.TRAITS[c.tr].icon`. · M
- [RC3] Jobs tab (`renderJobs`): on open `send({ t: 'lineIncome' })`; the reply `{ t: 'lineIncome', lines: [[f, slot, ips], …] }`
  is handled in client.js; to receive it add `'lineIncome'` to what onMsg gets (ask in TASKS if unsure). Show each line with
  its worker and a dropdown of idle critters → `ranchAssign`. · M
- [RC4] Upgrades tab (`renderUps`). · S
- [RC5] Index tab (`renderIndex`): grid of species × stars. · S
- [RC6] Hatch reveal in `onMsg` for 'ranchHatched': a big card with the critter, rarity colour, `ctx.sfx('lucky')`. · S

Hooks (after RS* and RC* are done; small edits in other files: claim them first)
- [RH1] Worker badge: line consoles and the Lines menu (client.js `renderLines`) show 🐾 + the critter's +% on a line with a worker. · M
- [RH2] Great Works: in `ranchHatch`, `pledgePoints(p, 500 * (1 + eggIndex), 'ranch')` (pass pledgePoints into makeRanch ctx in server.js). · S
- [RH3] Achievements (shared/game.js ACH list, cat '🐾 Ranch'): hatches, Index entries, best stars. Stats via `bump`. · S
- [RH4] Crates: 🍖 Treats and 🥚 free-egg rewards in tower crate pools (shared CRATE_POOLS + server rollCrate cases). · M
- [RH5] Leaderboard tab 🐾 Ranchers (Index entries) next to Miners (server leaderboard function + client LB_TABS). · M
- [RH6] Changelog entry + set `OPEN = true` in shared/ranch.js. ONLY when the user says the Ranch is ready. · S

Physical (later, bigger; plan with the user/Claude first)
- [RP1] Workers visible next to their line in the tower (low-poly critter by `shape`, bobbing). · L
- [RP2] ✅ DONE 2026-11-13 @claude. Walk-in ranch room like the Casino (`CAS_ORIGIN` pattern): pen with wandering resting critters, incubator console. · L
- [RP3] One companion critter that follows you in the world (Style menu toggle). · M

## Open — measure first (do these before balance changes)
- [T3] Faucet/sink telemetry (R14): count currency in/out per source each hour into `data/telemetry.jsonl`, plus a
  `npm run deploy -- telemetry` download. · server.js (new section), scripts/deploy.js · M

## Open — quick wins
- [T4] "While you were away" report on login (R7). · server.js (login/settle), client.js (Modals) · S
- [T5] Next-goal HUD line: next useful purchase + ETA (R8). · client.js (HUD), index.html, style.css · S
- [T6] Event calendar panel: next world event, Titan attack, weekly order (R22). · server.js (World systems), client.js (Modals) · S
- [T7] Value-tier feedback: pitch/glow/popup size by ore value, gilded sparkle (R28). · client.js, sfx.js · S
- [T8] Per-run milestones that pay keys/Stars and reset each Ascension (R4; fixes the post-Ascension reward drought). · shared, server, client · S-M
- [T9] Make the cheaper-floors perk worth the same % early and late (R5). Check numbers with T2. · shared/game.js · S

## Open — core loop depth
- [T10] Line modules: 1 socket per line, Speed / Value / Luck (R9). · shared, server (BaseSim), client (consoles, Lines menu) · M
- [T11] Tower orders/contracts on a timer (R12). · shared, server, client · M
- [T12] Multiplier categories + soft caps + an income breakdown panel (R2). Needs T2 numbers. · shared, server, client · M
- [T13] Crate pity counter, visible odds, duplicate → dust; boosts in their own pool (R16). · shared (CRATES), server (rollCrate), client · M
- [T14] Active tower moments: belt jam / golden dropper, optional (R13). · server, client · S-M
- [T15] Adjacency / ore-family synergies (R10). · shared, server, client · M

## Open — social
- [T16] Weekly server order with tier rewards (R17). · server (World systems), shared, client · M
- [T17] Great Works vote on next focus (R18). · server, client · S-M
- [T18] Tip a line / like a tower / Tower of the Week (R19). · server, client · M
- [T19] Titan fight revives (R19/R25 part; small and separate from the bigger rework). · server (World Boss), client · S

## Open — make the code easier for small/local models
- [T23] Split public/client.js (~4,900 lines, very long lines) into ES modules by section (render helpers, mine, Basement,
  casino, network, HUD, modals, input). Pure move, no behaviour change; run the check after each module. · public/*.js · L

## Open — feel
- [T20] Gun feel: hit markers, hit flash, damage numbers, hitstop, casings (R27). · client.js (The Basement), sfx.js · S-M
- [T21] Audio variety: round-robin variants, beat-quantised sell chimes (R29). · sfx.js, music.js · M
- [T22] Big-moment ceremonies (R30). · client.js, sfx.js, music.js · S-M

## Needs the user (ask before starting; write the question and the answer here)
- [U1] Third side mode: DECIDED 2026-11-12 = 🐾 Critter Ranch (RANCH-DESIGN.md, tasks above).
- [U2] World Boss rework direction (R25): phases, weak points, roles? CLOSED 2026-11-18 (user: mark the feedback as worked on): fighter HP/KO, heavy/air/throw attacks, stagger (2026-11-12).
- [U3] Basement "pick 1 of 3 boons" roguelike layer (R26)? CLOSED 2026-11-18 (user: mark the feedback as worked on): Basement already has endless floors, 5 guns, modifiers.
- [U4] Seasons with leaderboard resets (R21)?
- [U5] Full UI overhaul + feature gating for new players (R24)? CLOSED 2026-11-18 (user: mark the feedback as worked on): per-mode HUDs, leaderboard redesign, settings rebuild, UI polish (2026-11-16).
- [U6] Combiner/Smelter machines (R11): big change to lines, packets and sim.
- [U7] Turn the project into a git repo? Three agents editing at once would be much safer with it (diffs, undo).

## Done
- [E2] ✅ 2026-12-06 @claude: ambient life everywhere (public/life.js: townsfolk, pigeons, flocks, butterflies, motes per place). See NOTES 2026-12-06.
- [E1] ✅ 2026-12-05 @claude: engine feel + perf (remote snapshot interpolation, damp(), momentum, jump buffer, CAMFX camera motion + setting, shader warm-up, cached avatar anim parts). See NOTES 2026-12-05.
- [A9] 📦 More asset packs in every mode (2026-11-29 @claude): KayKit City/Furniture/Dungeon/Platformer/Resources/Tools + Quaternius SciFi/Downtown props in streets, yards, floors, Capital, mine, casino, farm, fishing, parkour, Basement zones 0/6/7/8, raid drops/pad crates. See NOTES.
- [PKR] 🏃 Parkour game mode (2026-11-27 @claude): hub, 40 levels in 5 worlds, 5 time trials, Endless Spire, 5 moves, shop + 10 cosmetics, Runner Mastery, runners board. See NOTES.md + PARKOUR-DESIGN.md.
- [F1] 2026-11-24 @claude: 🎣 Fishing mode (shared/fish.js, fish-server.js, public/fish.js + wiring). See NOTES.
- [B2] 🔫 Basement 2.0 @claude, done 2026-11-22: 10 zones (theme, layouts, hazards, new enemies), unique boss per zone with phases, boss replays, 7 new guns, gun kill tiers, 10 variants (B10/30/50/70/90). See NOTES. Deployed 2026-11-22.
- [T24] Tower cosmetics v2 + milestone cosmetics auto-granted. @claude, done 2026-11-18 (see NOTES).
- [D3] 2026-11-12 @claude: scrapped Sky Isles + Lab + Reactor Rush entirely (~1,000 lines: shared, server, client, html, css).
  Migration `sideScrapV1` keeps their tower bonus as `p.legacyBonus`, turns leftover keys into Common keys. Project is a git repo now.
  `npm run check` opens all 18 menus.
- [D2] 2026-11-12 (another agent, see NOTES.md "Reactor Rush fully restored"): dead old-Lab modal removed from client.js;
  @claude removed its unused `.lab` / `.lab-*` CSS + `@keyframes labSpin` from style.css.
- [D1] 2026-11-12 @claude: research written to GAMEPLAY-RESEARCH.txt; AGENTS.md, TASKS.md, CODEMAP.md set up; NOTES.md
  log split (old entries → NOTES-ARCHIVE.md); removed archive/ (v1, v2), data/world.json, data/world2.json and the stale
  ONLINE-LINK.txt (backup: data/backups/removed-files-2026-11-12.tgz); `npm run check` takes CHECK_PORT / CHECK_DBG.