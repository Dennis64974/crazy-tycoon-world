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

## Open — 🌍 Go public (user 2026-12-07: "take this from a game I play with friends to a website with 500 visitors a day")
DECIDED (user 2026-12-07): target is up to 500 players AT ONCE. Moderator = the account "dennis".
Measured 2026-12-07 on the cloud VM: 2 vCPU, 956 MB RAM, 13 players, save 1.7 MB (avg 133 KB per player, mostly `machines`),
whole save written with one sync JSON.stringify every 30 s. No per-IP limits, no chat filter, no mute/ban/report, no tutorial,
no privacy page, client download ~62 MB (models 31 MB, music 24 MB). Do phase 1 before announcing anywhere.
Phase 1 — must have before launch
- [P16] 🟡 part 1 done 2026-12-07 @claude, deployed 2026-12-07. Server sends less:
  `me` only changed top-level fields (sendMe; client merges m.d / m.del), the HUD gets one short board (lbWant {tab, full}: top 12
  + your own row; full boards only while Ranks/Top Delvers is open), world snapshots send name/colour/look only when someone
  appears or changes, at most the 40 nearest players, and district lookups are cached (sign-ups were O(districts²): 3000
  accounts made the server stop responding). Compression is opt-in (COMPRESS=1): ~3x less data but ~2x CPU.
  Result at 500 players: 99 -> 25 KB/s per player (387 -> 97 Mbit/s); 3000 offline accounts + 500 online now runs (was dead).
  CPU did NOT drop (~45-60% of one dev-PC core at 500 = several VM cores; Node uses one). Still needed for 500 at once:
  part 2 = cut CPU: one combined message per tick, lower snapshot rate for far players, leaderboard/sims not over every
  account ever (offline accounts are simulated every 333 ms), then P3 (faster cores). 100-150 at once is realistic before that.
- [P1] ✅ 2026-12-07 @claude: `node scripts/load-test.js` (options: --steps 25,50 --hold 30 --capital 0.3 --deflate). Results on
  the dev PC (bots walk at the client's rate, chat, 30% stand in the Capital):
    bots  loop p99  cpu   rss    round trip p99  per player       total out
     100   26 ms     7%   108 MB    7 ms          49 KB/s          38 Mbit/s
     200   35 ms    14%   145 MB   20 ms          68 KB/s         106 Mbit/s
     500   72 ms    44%   177 MB   65 ms          99 KB/s         387 Mbit/s
    with compression (--deflate): 500 bots = 12 KB/s per player (47 Mbit/s) but 122% cpu and 462 MB.
  Traffic is leaderboard 37-44% (every top-100 board to everyone every 2 s), `me` 17-33% (full state 4x/s), `w` ~30-37%.
  The cloud VM's cores are ~9.4x slower than the PC (same JSON benchmark): it lags past ~100-150 players and has 1 GB RAM.
  Save write stayed small (18 ms at 5.5 MB) because new players are ~11 KB; real veterans are ~133 KB, so P2 still matters.
- [P2] ✅ 2026-12-07 @claude, deployed 2026-12-07: save-store.js. Live save = data/world3-live/ (world.json + players/<id>.json,
  online players every 20 s, everyone at least every 5 min, a few per 250 ms, async + temp/rename); world3.json is still
  rewritten every 10 min and on shutdown by joining the text already written, so backups/download-save/admin scripts work;
  a world3.json changed with the server stopped (mtime vs meta.json) is imported on start. Unreadable save = server exits
  instead of starting empty. Tests: node scripts/test-save.js [world3.json] (14 checks, passes on a copy of the cloud save).
  Load test, 3000 accounts + 500 online: longest save step 6.6 ms (old full save: 129 ms freeze every 30 s, ~1 s on the VM).
  Costs ~+60-90 MB RAM (last written text per player). Cloud backups copy world3.json, so they can be up to 10 min old.
  Later (scale): offline players change every sim tick, so they are rewritten every 5 min; lazy offline sims (P16 part 2)
  would let them sit untouched, and lazy-loading players would keep RAM flat.
- [P3] REQUIRED for 500 (P1). Bigger free server: move to Oracle Always Free Ampere A1 (up to 4 cores / 24 GB, still $0) if P1 shows the micro VM can't
  hold the target; update deploy/setup-server.sh for arm64. Needs the user (Oracle console). · deploy · M
- [P4] Abuse limits: per-IP caps on connections, signups per hour and login attempts (behind Caddy: X-Forwarded-For); auth
  attempts survive reconnects; message flood -> disconnect. · server.js · S-M
- [P5] Chat & names safety: word filter for chat, usernames, guild names/tags; /mute, /report (to a file like feedback), mod
  role with mute/kick/ban (by account + IP); chat off / hide-chat toggle; rename forced for bad names. · server.js, client.js · M
- [P6] Inactive accounts: plots of accounts never played past ~10 min free up after N days, guest throwaway accounts cleaned,
  so the world map doesn't fill with empty towers. · server.js · M
- [P8] Load time: show the world before every model/music file is in; lazy-load music and per-mode models, compress textures,
  long cache headers in Caddy; measure time to first frame on a slow phone/laptop. · client.js, music.js, deploy · M
- [P9] Legal basics: privacy page (what's stored: name, password hash, IP in logs; no email), rules/terms page, link from login;
  licence audit of every asset pack in public/ with a CREDITS page. · public, new pages · S
- [P10] Ops: uptime alert (free monitor pinging /health), crash/error log you can read with `npm run deploy -- logs`, off-VM
  backup copy (daily backup already runs on the PC). · server.js, scripts · S
- [P11] Staging: a second service on the VM (other port/subdomain) to try deploys before the public one; deploy goes to
  staging first. · deploy · M
Phase 2 — after launch
- [P7] First 5 minutes: guided tutorial for new players. WAITS (user 2026-12-07: "p7 can wait until everything is solid")
  for the rest of phase 1 AND the conveyor/dropper rework (U9), since the tutorial teaches that loop. · client.js, shared/game.js · M
- [P12] Guest play: try without signing up, keep progress when you pick a name. · server.js, client.js · M
- [P13] Analytics without paid tools: daily signups, day-1/day-7 return, where new players quit (server log -> report script). · server.js, scripts · S-M
- [P14] Real domain + landing page with screenshots/trailer (domain ~$10/yr: needs the user, see stay-free). · deploy, public · S
- [P15] Mobile pass with real devices; low-quality default on weak GPUs. · client.js · M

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
- [U8] BACK BURNER (user, 2026-12-07): portal doors show the REAL places instead of stand-in scenes. Casino/Farm/Fish/Sky Run
  roots already sit in the main scene at far origins (CAS_ORIGIN, RAN_ORIGIN, FISH_ORIGIN, PK_ORIGIN): render the main scene with
  only that root visible from a camera at its spawn. Mine/Basement contents come from the server only on entry, so they keep the
  stand-ins unless the server sends a preview. Other players inside won't show (area of interest). Costs a second real-scene draw
  per open portal. Don't start until the user asks. · public/portals.js, client.js · M
- [U9] Rework how conveyors and droppers work, to make the tower part of the tycoon more engaging. User 2026-12-07: wants it,
  "not sure what that will mean yet". Direction: ideas from popular Roblox-style tycoons (genre mechanics only,
  never a copy of a specific game). NOT routing puzzles / processing chains / jams / flow visuals. Design talk with the user first; no code until a direction is picked. Blocks P7.
  User 2026-12-08 picked: ONE conveyor loop per floor (near the walls, starts and ends by the elevator, one sell point), the player buys
  droppers + upgraders for spots along it, and there must be STRATEGY in what to buy so each floor feels different (not the same
  10 lines again). Proposed (awaiting OK): choice of machine type per spot, order matters (+flat before ×mult), a random floor
  trait per floor, unlock the next floor by reaching a target income instead of a fixed checklist, sell back for a partial refund.
  Simulate each loop as a timed queue (cheap for P16).
- [U7] Turn the project into a git repo? Three agents editing at once would be much safer with it (diffs, undo).

## Done
- [V2] Stylized pass for the other modes (claude, 2026-12-11): flattened Poly Haven props, short casino signs, folded how-to text in Farm/Fishing/Casino panels. See NOTES.
- [V1] Stylized look pass (claude, 2026-12-11): STYLIZED switch (soft textures, gradient sky, softer tower floor, mine ore spots), Travel pop-up toolbar, idle chat fade, folded board, icons.js SVG icon set, smaller nametags. See NOTES.
- [E11] ✅ 2026-12-10 @claude: pickaxe + gun moved into the viewmodel pass (no wall clipping). See NOTES 2026-12-10.
- [E10] ✅ 2026-12-10 @claude: daytime ground too bright: per-set detail gain restores the old near brightness. See NOTES 2026-12-10.
- [E9] ✅ 2026-12-10 @claude: hand rebuilt as one SDF surface (no self-clipping), back-of-hand pose. See NOTES 2026-12-10.
- [E8] ✅ 2026-12-10 @claude: hand clipping fix: viewmodel render pass + solid cuff. See NOTES 2026-12-10.
- [E7] ✅ 2026-12-10 @claude: new CC0 textures + realistic skies, colour-variation + anti-tiling in texDetail. See NOTES 2026-12-10.
- [E6] ✅ 2026-12-10 @claude: gloved first-person hand after reference/hands.webp (buildHand, buildGrip). See NOTES 2026-12-10.
- [E5] ✅ 2026-12-10 @claude: sky kaiju is now rare (1 in 200 game days, same for everyone). See NOTES 2026-12-10.
- [E4] ✅ 2026-12-06 @claude: portal doors to every mode on your tower's ground floor (public/portals.js, see-through portals). See NOTES 2026-12-06.
- [E3] ✅ 2026-12-06 @claude: first-person hand + mine pickaxe (buildPickTool / buildGrip, FP_PICK pose, new swing; rounder world hand). See NOTES 2026-12-06.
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