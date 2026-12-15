# Task board

Rules: AGENTS.md. Claim before you code, re-read this file before saving it, one task per agent at a time.
Format: `- [ID] title — details · files · size (S/M/L)` and when claimed: `@name, started YYYY-MM-DD HH:MM, area: …`.
R-numbers point to GAMEPLAY-RESEARCH.txt.

## In progress
- [T2] Economy simulator `scripts/sim-economy.js` (R1): time to floor 10/25/50, first Ascension, Ascension 2-5, for a
  few perk sets. Only reads shared/game.js. · new file · M
  @gemma4, started 2026-11-12 10:00, area: economy_sim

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

## Open — measure first (do these before balance changes)
- [T3] Faucet/sink telemetry (R14): count currency in/out per source each hour into `data/telemetry.jsonl`, plus a
  `npm run deploy -- telemetry` download. · server.js (new section), scripts/deploy.js · M

## Open — quick wins

## Open — core loop depth
- [T10] Line modules: 1 socket per line, Speed / Value / Luck (R9). · shared, server (BaseSim), client (consoles, Lines menu) · M
- [T12] Multiplier categories + soft caps + an income breakdown panel (R2). Needs T2 numbers. · shared, server, client · M
- [T13] Crate pity counter, visible odds, duplicate → dust; boosts in their own pool (R16). · shared (CRATES), server (rollCrate), client · M
- [T15] Adjacency / ore-family synergies (R10). · shared, server, client · M

## Open — social
- [T16] Weekly server order with tier rewards (R17). · server (World systems), shared, client · M
- [T17] Great Works vote on next focus (R18). · server, client · S-M
- [T18] Tip a line / like a tower / Tower of the Week (R19). · server, client · M
- [T19] Titan fight revives (R19/R25 part; small and separate from the bigger rework). · server (World Boss), client · S

## Open — make the code easier for small/local models
- [T23] Split public/client.js (~4,900 lines, very long lines) into ES modules by section (render helpers, mine, Basement,
  network, HUD, modals, input). Pure move, no behaviour change; run the check after each module. · public/*.js · L

## Open — feel
- [T20] Gun feel: hit markers, hit flash, damage numbers, hitstop, casings (R27). · client.js (The Basement), sfx.js · S-M
- [T21] Audio variety: round-robin variants, beat-quantised sell chimes (R29). · sfx.js, music.js · M
- [T22] Big-moment ceremonies (R30). Ascension: done (J7, @claude-g 2026-12-14). · client.js, sfx.js, music.js · S-M

## Needs the user (ask before starting; write the question and the answer here)
- [U1] Critter Ranch retired and removed 2026-12-15.
- [U2] World Boss rework direction (R25): phases, weak points, roles? CLOSED 2026-11-18 (user: mark the feedback as worked on): fighter HP/KO, heavy/air/throw attacks, stagger (2026-11-12).
- [U3] Basement "pick 1 of 3 boons" roguelike layer (R26)? CLOSED 2026-11-18 (user: mark the feedback as worked on): Basement already has endless floors, 5 guns, modifiers.
- [U4] Seasons with leaderboard resets (R21)?
- [U5] Full UI overhaul + feature gating for new players (R24)? CLOSED 2026-11-18 (user: mark the feedback as worked on): per-mode HUDs, leaderboard redesign, settings rebuild, UI polish (2026-11-16).
- [U6] Combiner/Smelter machines (R11): big change to lines, packets and sim.
- [U8] BACK BURNER (user, 2026-12-07): portal doors show the REAL places instead of stand-in scenes. Sky Run
  already has a root in the main scene at PK_ORIGIN: render the main scene with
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

## Open — 🐱 Purr Tycoon (read PURR-DESIGN.md; S1 is done, build the stages in order; engine: shared/purr.js)
- [PT3] S3: Nine-Lives Ascension (prestige level = floor(cbrt(earned / 1e12))), Golden Hairballs, Astral Cat Tree, prestigeMult; small
  permanent tower bonus (G.sideMult). Keep p.purr.e as all-time and add a run total. · L
- [PT4] S4: Research Lab + Catpocalypse stages, Red Laser Dots, Hairball Gremlins (siphon 5% each, pop = 1.1x), Catnip Spray / Cone of Shame. · L
- [PT5] S5: Golden Tuna Cans (real-time 24 h), unit levels (+1% each), minigames one by one: Spellbook, Litterbox Pantheon, Catnip Garden, Meow-ket. · L
- [PT6] S6: seasons via Calendar Scratcher, Fortune Whiskers news ticker, shadow achievements; units 9-20 (UNITS table is sized for 20). · M

## Done
- [CLEAN] 2026-12-15 @agent3 removed Farm, Critter Ranch, Fishing, Casino, orphan assets and dead code. Preserved refunds and restored map streaming. See NOTES for Arcade test.
- [B3] ✅ 2026-12-15 @gemini: 🧟 The Basement CoD-Zombies arcade loop overhaul: kill combo multiplier (`×1..×2.5` Scrap with streak bar & milestones), 5 glowing 3D power-up drops (`Insta-Kill`, `Double Scrap`, `Overdrive`, `Kaboom!` Nuke, `Max Health` shield), in-arena `🎲 Mystery Crate` (run loaner guns or PaP boost) & `⚡ Pack-a-Punch` (Tiers I–III up to +135% dmg / +45% fire rate), continuous `🔁 Chain` round auto-advance + target radar for ≤3 remaining enemies, arcade SFX, CHANGELOG `2026-12-15-bsm-arcade`. Tested: `scripts/test-basement-arcade.js` passed, `scripts/check.js` (4651/9491) ALL CHECKS PASSED, Chrome Basement UI + `zAudit` passed, `scripts/test-basement-server.js` 75/77 (2 pre-existing RNG/B12 timing flakes; fixed `me` delta merge). Not deployed.
- [M4-live] 2026-12-15 @agent3 — Deepworks deployed in isolation. All five public assets verified.
- [M4] 2026-12-15 @agent3 — Deepworks mining revamp, charged strikes, pick skills, guiding pets, co-op geode and HUD. Local only.
- [PT2] ✅ 2026-12-15 @gemini: 🐱 Purr Tycoon S2: Thousand Paws (`lp0`..`lp3`, +0.1/non-pointer ×5/×10/×20 to Laser Pointers & PpC), 6 Breed Specializations (`b2`..`b7`, ×2 Alley Cats & +1% target unit per X Alley Cats), 8 Synergy upgrades Vol I/II (`s0`..`s7` at 15/75 of paired units), 5 petting tools (`p7`..`p11`), 5 S2 achievements, `unitEachPps`/`pawsBonus` in `shared/purr.js`, tooltip multipliers in `public/purr.js`, CHANGELOG `2026-12-15-purr2`. Tested via `scripts/test-purr-s2.js` + `scripts/check.js` (ALL CHECKS PASSED). Not deployed.
- [T11-live] 2026-12-15 @agent3 — Deployed Mountain Express, verified live assets over HTTPS.
- [T11] 2026-12-15 @agent3 — Mountain Express timed tower deliveries in Goals (J), two routes, live HUD and automatic payouts.
- [PT1] ✅ 2026-12-15 @claude-j: 🐱 Purr Tycoon S1 core: shared/purr.js (data-driven engine: 8 units, 72 upgrades tier/pet/glob/yarn, 42 achievements, buffs, settle), purr-server.js (handlers purrOpen/Close/Pet/Buy/Sell/Up/Dot, token bucket 15 pets/s, golden dot timer, offline catch-up at G.offlineRate), public/purr.js (full-screen panel, key 4 / Travel). ws bot 36/36, check passed. Not deployed.
- [X1] ✅ 2026-12-15 @claude-i: 🪦 Farm, Fishing and Casino retired (G.RETIRED): entry points gone (toolbar, Travel, keys 4/6/7/I, portal doors, chips, help, Farmers/Anglers boards), server refuses their messages (RETIRED_MSG) and skips ranch/fish ticks, Farm/Angler/Ranch Mastery out of sideMult, Farm Crate closed, one-time refund `p.retireV1`. Code + save data kept. See NOTES 2026-12-15.
- [P15] 🟡 part 1 done 2026-12-14 @claude-h (not deployed): touch HUD layout (style.css end block 'P15 mobile pass'), Auto quality starts touch / weak GPUs on Medium (client.js AUTO_Q), fish touch hint. Left over: (a) landscape phones: mode panels scroll, so casino/farm Leave + bet buttons are below the fold: collapsible panels or a bottom action strip (MODE_UI is desktop-only); (b) map hint text and the Menu → Graphics GPU warning are desktop/Windows wording on touch; no two-finger rotate on the map; (c) tiny gaps: Basement landscape health bar touches ◀ button, mine landscape Momentum line touches the panel; (d) Codex grid 5 columns is cut at 390 px portrait; modal tab bars run under ✕ (scrollable); (e) notch safe-area padding for full-screen modals in landscape; (f) real-device test (iOS Safari/Android Chrome) still needed: only emulated in Chrome.
- [F1] ✅ 2026-12-14 @claude-g: ⭐ run-scaled bonus Stars: G.ascendBonus (+1 per 1000x the run's first floor price earned this run, +1 per 10 medals on this run's floors, bonus capped at half the base), live "Ascend now: +X ⭐ (+1 more at …)" card in the Tower panel + Ascend confirm + Perks header. Run tracking p.rs (old saves estimated, o=1). See NOTES.
- [F5] ✅ 2026-12-14 @claude-g: 📜 run report card after Ascension (run time, cash, medals, Stars = base + bonus + run milestones, time to floor 10/25/50/100… vs last run and PB). p.runLast / p.runBest. No leaderboard tab (not small). See NOTES.
- [J7] ✅ 2026-12-14 @claude-g: 🌟 Ascension ceremony: flash, 'ascend' riser + prestige fanfare (BIG, ducks music), 0.5 s shake, ~3 s camera pull-back to a sky beam, then the report card; everyone gets the beam (ascBeam broadcast). Covers the Ascension part of T22.
- [F2] ✅ 2026-12-14 @claude-d: 📖 Ore Codex (Tower panel tab + Menu): all 31 sets × 50 ores + gilded, ??? silhouettes, 5 mastery ★ per ore from p.stats.produced (1e3…1e11), family ★3 = +2% (server sellPrice), per-page 10/25/50/95% checkpoints (2 📦 / 💎 / ⭐1 / 🌈) paid once (p.codex.ck). public/codex.js. See NOTES.
- [J] ✅ 2026-12-14 @claude-f: juice pass J2-J6 + J11: eased cash roll-up + gold pulse on one-off gains, ka-ching pitch ladder (sfx.js ladderStep), affordable shimmer (consoles, Upgrade buttons, Lines menu rows), floor-built ring sweep + ceiling flicker + chord, roof beacon every 10th floor, medal gems fly to the wall slots (Diamond keeps the stinger). See NOTES.
- [F3] ✅ 2026-12-14 @claude-e (+T14 active tower moments): 🎩 Tower VIPs: every 4-7 min online a VIP waits by the elevator on a floor with lines (up to 3 queue; timer pauses offline). Walk up + E: Big Spender 90 s of floor income, Prospector ×5 gilded (min 5%) 60 s, Inspector free cheapest upgrade, Locksmith 15% common key else tip. public/vip.js. See NOTES.
- [F4] ✅ 2026-12-14 @claude-e: ✨ Shiny droppers: 1/400 per dropper bought or level bought, +25% rate, rainbow band + sparkles, chat shout, Shinies found (Stats + achievement). See NOTES.
- [T8] ✅ 2026-12-14 @claude-c: 🏁 run milestones (G.runGoals: floors 5/10/25 then every 25, every 50th = 👑 key + 1 ⭐; lines 10→2000 = keys), paid once per run by server checkRunGoals (p.run, reset on Ascend), card in the Tower panel. Existing players: goals already passed this run are marked done without pay (runV1). See NOTES.
- [T9] ✅ 2026-12-14 @claude-c: nothing to change: the cheaper-floors perk (Architect) was removed on 2026-11-12 (archV1 refund), floorPrice has no discount. Numbers in NOTES. Bringing a perk back is a user decision.
- [T4] ✅ 2026-12-14 @claude-a: welcome-back report (cash, ore shipped, Great Works points, keys since last logout) + one-time 💰 Collect button for the vault (`awayCollect`). See NOTES 2026-12-14 (claude-a).
- [T6] ✅ 2026-12-14 @claude-a: 📅 Event calendar modal (Menu + welcome modal): next world event (kind rolled ahead), Titan attack, new day; weekly order = "coming soon" (T16). See NOTES 2026-12-14 (claude-a).
- [T5] ✅ 2026-12-14 @claude-b: 🎯 Next goal HUD row under Next floor (cheapest machine level / Ore Upgrader / new line in your tower + ETA; hidden when the next floor is cheapest). See NOTES.
- [T7] ✅ 2026-12-14 @claude-b: value tiers per line (lineTier 0-6 by height): brighter ore, more/bigger dock coins, higher ka-ching; gilded sales sparkle + tier-pitched dockGild. See NOTES.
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
