# Task board

Rules: AGENTS.md. Claim before you code, re-read this file before saving it, one task per agent at a time.
Format: `- [ID] title — details · files · size (S/M/L)` and when claimed: `@name, started YYYY-MM-DD HH:MM, area: …`.
R-numbers point to GAMEPLAY-RESEARCH.txt.

## In progress
- [T2] Economy simulator `scripts/sim-economy.js` (R1): time to floor 10/25/50, first Ascension, Ascension 2-5, for a
  few perk sets. Only reads shared/game.js. · new file · M
  @gemma4, started 2026-11-12 10:00, area: economy_sim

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
- [U1] NEW third side mode, built from scratch (Sky Isles / Lab / Reactor Rush were all scrapped on 2026-11-12). Which concept?
  Ideas in research §8. Key 4 and a free toolbar slot are kept for it. Player data: use a NEW field (not p.lab / p.isle).
- [U2] World Boss rework direction (R25): phases, weak points, roles?
- [U3] Basement "pick 1 of 3 boons" roguelike layer (R26)?
- [U4] Seasons with leaderboard resets (R21)?
- [U5] Full UI overhaul + feature gating for new players (R24)?
- [U6] Combiner/Smelter machines (R11): big change to lines, packets and sim.
- [U7] Turn the project into a git repo? Three agents editing at once would be much safer with it (diffs, undo).

## Done
- [D3] 2026-11-12 @claude: scrapped Sky Isles + Lab + Reactor Rush entirely (~1,000 lines: shared, server, client, html, css).
  Migration `sideScrapV1` keeps their tower bonus as `p.legacyBonus`, turns leftover keys into Common keys. Project is a git repo now.
  `npm run check` opens all 18 menus.
- [D2] 2026-11-12 (another agent, see NOTES.md "Reactor Rush fully restored"): dead old-Lab modal removed from client.js;
  @claude removed its unused `.lab` / `.lab-*` CSS + `@keyframes labSpin` from style.css.
- [D1] 2026-11-12 @claude: research written to GAMEPLAY-RESEARCH.txt; AGENTS.md, TASKS.md, CODEMAP.md set up; NOTES.md
  log split (old entries → NOTES-ARCHIVE.md); removed archive/ (v1, v2), data/world.json, data/world2.json and the stale
  ONLINE-LINK.txt (backup: data/backups/removed-files-2026-11-12.tgz); `npm run check` takes CHECK_PORT / CHECK_DBG.