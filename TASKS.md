# Task board

Idea pool / master backlog: **TYCOON-RESEARCH.md → "Master backlog" (B1…)**. Pick from there, copy here with its B-ID.

Rules: AGENTS.md. Claim before you code, re-read this file before saving it, one task per agent at a time.
Format: `- [ID] title — details · files · size (S/M/L)` and when claimed: `@name, started YYYY-MM-DD HH:MM, area: …`.
R-numbers point to GAMEPLAY-RESEARCH.txt.

## In progress

## Open — 🌍 Go public (user 2026-12-07: "take this from a game I play with friends to a website with 500 visitors a day")
DECIDED (user 2026-12-07): target is up to 500 players AT ONCE. Moderator = the account "dennis".
Measured 2026-12-07 on the cloud VM: 2 vCPU, 956 MB RAM, 13 players, save 1.7 MB (avg 133 KB per player, mostly `machines`),
whole save written with one sync JSON.stringify every 30 s. No per-IP limits, no chat filter, no mute/ban/report, no tutorial,
no privacy page, client download ~62 MB (models 31 MB, music 24 MB). Do phase 1 before announcing anywhere.
Phase 1 — must have before launch
- [P16] ✅ part 1 (2026-12-07 @claude) + part 2 (2026-12-15 @gemini-3, local): part 2 cuts server CPU via lazy offline simulation (333 ms sim tick only runs online/visited players; `catchUpPlayer` settles offline players on login/visit; longest save step 0.6 ms), 30 s incremental leaderboard pool + 5 s rebuild throttle, and pre-serialized distance-throttled world snapshots (`<=45 m` 10 Hz, far 5 Hz, isolated 3.3 Hz). Verified: `scripts/test-p16-cpu.js` + `load-test.js` 200/200 bots with 1,000 offline accounts (21% CPU, 23 ms rtt p99, 0 errors).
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
- [P4] ✅ 2026-12-15 @claude-l (local, not deployed): safety.js. Client IP = last X-Forwarded-For entry ONLY when the socket is loopback
  (Caddy/tunnel); loopback without the header = local, no limits (npm run check, load tests). Limits: 30 connections per IP, 8 sign-ups/hour
  and 25/day per IP, 20 wrong passwords/recovery codes per IP and 30 per name in 15 min (survive reconnects, in memory), >240
  messages in one second = disconnect (4003). Tune in safety.js LIMITS.
- [P5] 🟡 2026-12-15 @claude-l (local): word filter (chat masked, links removed; usernames, guild names/tags refused; staff-like names
  refused), /report name reason -> data/reports.txt (+ their recent chat), mods (env MODS, default dennis): /mute name [min], /unmute,
  /kick, /ban name [days] reason (account + their network up to 7 days, drops login tokens), /unban; actions -> data/mod.log;
  /hidechat /showchat (client), /help /rules /mods. Download: npm run deploy -- reports. LEFT: forced rename of existing bad names
  (needs a rename flow; the login name is the account key), a mod UI instead of chat commands.
- [P6] ✅ 2026-12-15 @claude-l (local): server.js "Idle plots": accounts with < 10 min playtime and no login for 45 days give their plot
  back (p.parked keeps the old home; nothing deleted; console + events.log). Logging in rebuilds the tower there or on the nearest free
  plot. Runs 60 s after start and every 6 h. Mods exempt. No guest accounts exist yet (P12).
- [P8] ✅ 2026-12-15 @gemini-1 (local): lazy-load music (`public/music.js`: 0 upfront fetches, 1 lazy prefetch near crossfade), first-frame prop load gate & per-mode lazy loading (`public/models.js`, `public/client.js`: >4.0 MB & 65+ model fetches deferred from boot), 30-day `Cache-Control` for media assets in `server.js` + `deploy/setup-server.sh`.
- [P9] 🟡 2026-12-15 @claude-l (local): public/privacy.html, rules.html, credits.html, linked from the login box. LEFT: licence check of
  the SunGraphica icons and Tycoon UI Icons (see Needs the user); the pages are plain-language, not legal advice.
- [P10] 🟡 2026-12-15 @claude-l (local): GET /health ({ok, players, up}); data/errors.log (every console.error + crashes, 2 MB then
  errors.old.log): npm run deploy -- errors. LEFT (user): sign up a free uptime monitor for https://crazy-tycoon.duckdns.org/health;
  off-VM backup already runs on the PC.
- [P11] Staging: a second service on the VM (other port/subdomain) to try deploys before the public one; deploy goes to
  staging first. · deploy · M
Phase 2 — after launch
- [P7] First 5 minutes: guided tutorial for new players. WAITS (user 2026-12-07: "p7 can wait until everything is solid")
  for the rest of phase 1 AND the conveyor/dropper rework (U9), since the tutorial teaches that loop. · client.js, shared/game.js · M
- [P12] Guest play: try without signing up, keep progress when you pick a name. · server.js, client.js · M
- [P13] ✅ 2026-12-15 @claude-l (local): data/events.log (signup / login / session end with length, playtime, level, floors, quest step,
  place; ids only, no names or IPs) + scripts/analytics.js: daily sign-ups and players, D1/D7 return, where never-returning players
  stop. Cloud: npm run deploy -- analytics.
- [P14] Real domain + landing page with screenshots/trailer (domain ~$10/yr: needs the user, see stay-free). · deploy, public · S

## Open — measure first (do these before balance changes)

## Open — quick wins

## Open — core loop depth

## Open — social

## Open — make the code easier for small/local models
- [T23] Split public/client.js (~4,900 lines, very long lines) into ES modules by section (render helpers, mine, Basement,
  network, HUD, modals, input). Pure move, no behaviour change; run the check after each module. · public/*.js · L

## Open — feel

## Open — 🏗️ Tower Loop Rework & Mine Rebuild (source of truth: TOWER-LOOP-DESIGN.md; claim before coding)
> Build `U11-1` → `U11-6` in order. Wait for owner OK on open questions in `TOWER-LOOP-DESIGN.md` (pad curve, theme order, robot rarities/boosts) before locking final numbers. Pause work on the old console/freight loop (`U9`, `B21` part 2) while `U11` takes priority.
- [U11-3] Step 2b — Pad economy & theme order (needs owner OK): simulate +50 floors/prestige (~1,250 pads/prestige) in `scripts/sim-economy.js`, propose pad counts/prices/income curve and initial theme order (Foundry, Crystal Lab, Neon Arcade, Sky Garden, Ice Vault, …). · scripts/sim-economy.js, shared/tower-pads.js · M
- [U10-1] Mine Rebuild — S&Miner-style blueprint: `MINE-DESIGN.md` written; awaiting owner OK on 5 `[ASK]` questions before coding. · MINE-DESIGN.md, shared/mine.js, mine-server.js, public/mine.js · L

## Open — 🏆 Tycoon Compendium (from GAMEPLAY-RESEARCH.txt Section 10, R31–R48; reusable alongside U11; claim before coding)
- [T25] Bulk buy (`x1 / x10 / xMax / Next`) toggles on upgrade UI & menus (R47; adapt to U11 where applicable). · shared/game.js, server.js, public/client.js · S
- [T27] 1-click Floor Module / Layout Blueprints: Copy / Apply to floor or all floors (R42; adapt to U11). · server.js, public/client.js · S
- [T28] Dynamic Server Market Trends — "🔥 Hot Ores" (+40% sell value on 2 rotating ore families every 30 min) (R38). · shared/game.js, server.js, public/client.js · S-M
- [T32] Optional Floor Mini-Emergencies: ⚡ Power Surge (45 s ×3 output) & 🎩 VIP Rush (R39). · server.js, public/client.js · S-M
- [T33] Active Cooldown Abilities (adapt from Hired Floor Managers to Robot team active skills in U11) (R33). · shared/game.js, server.js, public/client.js · M
- [T35] Tower Specialization Archetypes at Prestige 1+ (Speed Syndicate / Gilded Guild / Vault Baron) (R41). · shared/game.js, server.js, public/client.js · M
- [T36] Opt-in Prestige Challenge Runs ("No Boosts", "Half Belts", etc.) for permanent badges, cosmetics & +Star bonus (R48). · shared/game.js, server.js, public/client.js · M
- [T37] Small-Group Co-Op Tower Contracts (2–4 players, 24 h shared goal with tiered keys/Dust/Stars) (R44). · shared/game.js, server.js, public/client.js · M
- [T38] R&D Tech Tree (spend Ore Codex samples on permanent QoL & cross-mode tech nodes) (R46). · shared/game.js, server.js, public/client.js · M-L

## Needs the user (ask before starting; write the question and the answer here)
- [U10] DECIDED (user, 2026-12-15): **rework the Mine entirely, using the s&box mining game (S&Miner) as the blueprint**: gather ore, sell it, upgrade your tools, dig deeper, repeat, with several depth levels. Replaces the plan to give the current Mine Purr-style depth (B42). Research S&Miner first, write a MINE-DESIGN.md, get the user's OK, then build. Borrow mechanics only, never names/art.
- [U11] DIRECTION (user, 2026-12-15) for the tower loop rework (replaces U9's loop/orders ideas): **classic Roblox button tycoon**. Every floor builds itself from buy pads (droppers, conveyors, upgraders, decorations, set pieces), each floor themed and different, far more than 850 buttons in total (the tower grows +50 floors per prestige). Collectible workers liked, but user worries about tedium at floor 250: proposal = a tower-wide team with few slots + auto-equip + merging, not one worker per floor. Whiteboard: Tower loop rework.
  User 2026-12-15 19:37: workers = **robots** for now. **All existing towers convert** to the new style. On each player's NEXT LOGIN after the update (once): a big card recommending a restart ("RESTART FOR THE BEST EXPERIENCE?", YES / NO KEEP MY TOWER). YES must not be easy to click through: a second step in caps ("ARE YOU SURE? THIS RESETS YOUR TOWER.") with hold-3-s or type RESTART. NO = tower converts, progress kept. User 19:39: restart = FULL RESET; auto-build after prestige = an expensive upgrade you buy. **Design file: TOWER-LOOP-DESIGN.md** (source of truth; read it before any tower-loop work).
  Build hand-off (user 19:47: hand the build to Google Antigravity): **TOWER-BUILD-INSTRUCTIONS.md** (Phase 1 = Foundry pad prototype behind PADS_PROTO=1, then stop for the user's OK; ports 4681/9521 for @antigravity). Mine: MINE-DESIGN.md design doc only. The user deploys.
- [T12-tune] Balance direction (@claude-m 2026-12-15): the sim (scripts/sim-economy.js, greedy active play) says later runs
  already get LONGER in real time (side x2: Asc 1 2.4 d, then runs of 7.8 / 12.9 / 37.5 / 128 d) because costs grow 1.06^f faster than
  ore value and run k is 50k floors; the T12 soft caps stretch runs 4-5 a further ~1.3-1.7x. Old feedback said the late game was too
  quick. Is the target "every run shorter in real time, longer in floors" (R1)? If yes, the lever is COST_STEP / run length, and the
  caps (shared/game.js VALUE_CAPS) can be raised. Also: floor 10 takes ~2.5 h of pure tower play in the sim (target ~20 min).
- [T15] Adjacency / ore-family synergies (R10) — @claude-m 2026-12-15: R10 assumes neighbouring lines can drop different ores, but
  every line on a floor drops that floor's ore (a family = 5 floors in a row), so "same family next to each other" is always true:
  no layout choice, no puzzle. Pick one: (A) MODULE synergy: neighbouring lines with the same line module (Speed/Value/Luck) get +10%
  to it, a full floor of one module a set bonus, shown as a glowing link (fits T10 modules; S-M); (B) FAMILY set: all 5 floors
  of a family at Bronze+ medals this run → that family's ores +5% (passive, no puzzle; S); (C) let each line pick any unlocked
  grade of the floor's family (real puzzle, but changes the core loop and the sim; M-L). Recommendation: A.
- [P9] Icon licences (@claude-l 2026-12-15): public/ui/CREDITS.txt has no licence text for the SunGraphica icon sets (g-*, o-*) and
  Tycoon UI Icons v1 (t-*). Please check their store pages allow use in a free online game, or we replace them.
- [P10] Uptime alert: make a free UptimeRobot (or similar) monitor for https://crazy-tycoon.duckdns.org/health (needs your email).
- [P4/P5] Go-public safety is local only: deploy when you're ready (after deploy: npm run deploy -- errors / reports / analytics).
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

## Done
- [Mechanics research] 2026-12-15 @agent3 added TYCOON-MECHANICS.md, TYCOON-ATLAS.html and scripts/research-pads.cjs covering 300 listings, 112 mechanics and U11 pacing tests.
- [U11-5/U11-6] ✅ 2026-12-15 @antigravity: Phase 4 (Existing-Tower Conversion & One-Time Restart Card) & Phase 5 (Pad Prestige +50 Floors & Expensive Auto-Build Cascade), all gated behind `PADS_PROTO=1`. Added `pads-launch-server.js` + `scripts/test-pads-launch.js` (deterministic idempotent `convertTowerToPads` guaranteeing `totalIncome >= oldIncome`, per-player pre-reset JSON backup before any wipe, strict server validation for exact `RESTART` or ≥2.8 s hold, two-step `"RESTART FOR THE BEST EXPERIENCE?"` → `"FULL RESET — ERASE ALL GAME PROGRESS?"` modal in `public/client.js`) and Phase 5 in `shared/pads.js` / `pads-server.js` / `public/pads.js` (`padPrestige` +50 maxFloors & +50% permanent mult preserving Robots & Auto-Build, `$250K` `padBuyAutoBuild` + `padToggleAutoBuild` + paced 220 ms `padAutoStep` visible floor-by-floor cascade). Verified: `test-pads.js` **27/27**, `test-robots.js` **15/15**, `test-pads-launch.js` **13/13**, `CHECK_PORT=4681 CHECK_DBG=9521 node scripts/check.js` **ALL CHECKS PASSED** (0 page errors, 0 z-fighting). Local only, not deployed.
- [U11-2/U11-4] ✅ 2026-12-15 @antigravity: Phase 2 (6 Themes at Scale + Tier Variants + Multi-Floor Elevator Climbing + Floor Streaming) & Phase 3 (Tower-Wide Robot Team + Equip Best + Cascading Merge + Live Lobby Robot Conveyor), all cleanly gated behind `PADS_PROTO=1`. Added 5 full themes alongside Foundry (`crystal`, `arcade`, `garden`, `ice`, `quantum` — 22–24 pads each, unique opening decisions & animated set pieces, Tier 2+ scaling on Floor 7+, active-floor 3D streaming, `padGotoFloor` Elevator switcher) plus `shared/robots.js` + `robots-server.js` (18 original robots across 5 rarities, 3→12 slots, Equip Best, cascading 3-to-1 merges, 4-offer Lobby Conveyor, survives prestige) wired into `server.js`, `pads-server.js`, `public/pads.js` (`🤖 Robots` drawer), `public/client.js`, `public/index.html`, `package.json`, and `scripts/deploy.js` `UPLOAD`. Verified: `test-pads.js` **21/21 passed**, `test-robots.js` **15/15 passed**, `CHECK_PORT=4681 CHECK_DBG=9521 node scripts/check.js` **ALL CHECKS PASSED** (0 page errors, 0 z-fighting). Local only.
- [U11-1] ✅ 2026-12-15 @antigravity: Phase 1 Foundry pad prototype behind `PADS_PROTO=1` (`shared/pads.js`, `pads-server.js`, `public/pads.js`, `scripts/test-pads.js`, wired cleanly into `server.js`, `public/client.js`, `public/index.html`, `package.json` `test:pads`, `scripts/deploy.js` `UPLOAD`). 24 pads along the Foundry story (starter dropper → belt → collector → first sale `$10/s`, opening choice `dropper2` vs `furnace` with verified 1-vs-3 dropper payback flip, mid-floor droppers/upgraders, 9 room-wakes-up decor pads, final `casting_bay` set piece with molten pour + lit elevator). Server-authoritative validation, elapsed-time settlement, edge-triggered walk-over + touch tap-to-buy, ghost previews, pop-in bounce + climbing buy chime. Also wrote `MINE-DESIGN.md` (Section 3, no code). Verified: `test-pads.js` 13/13 passed, `CHECK_PORT=4681 CHECK_DBG=9521 node scripts/check.js` ALL CHECKS PASSED, desktop + phone portrait/landscape screenshots captured, Foundry frame time >3× faster than normal floor. Local only; waiting for owner playtest before Phase 2.
- [Loop review] 2026-12-15 @agent3 appended a U11 prototype critique, prestige workload estimate and reset wording recommendation to TOWER-LOOP-DESIGN.md.
- [World art] 2026-12-15 @agent3 completed workshop materials, lighting, tower floor reflections, HUD skin and touch ticker placement. Isolated check passed. Local only.
- [B20/B22/B25/B26/B27/B28/B30] ✅ 2026-12-16 @gemini-juice: Deliverable 4 — Tower Identity, Collections & Juice (`public/codex.js`, `public/client.js`, `public/style.css`, `server.js`): B20 Bronze→Diamond instanced floor mastery trim glow & animated holographic trophy pedestal (zero z-fighting); B22/B27 Codex family-bonus ore price display + two-note discovery chime, silhouette color-in & progress bar ease/flash; B25 optional clickable 3D Sky Delivery Drones + 44px HUD intercept pill & server-validated `droneClaim` cooldown; B26 Crate & VIP reveal build-up with rarity glow/chime, Skip button & reduced-motion support; B28 toggleable comedic live server news ticker; B30 1★–5★ Tower Star Rating derived from real progression/mastery on tower HUD, entrance sign & visitor view. Verified: Deliverable 4 server test 6/6 passed + `node scripts/check.js` (4655/9495) **ALL CHECKS PASSED** (0 page errors, 0 z-fighting). Local only.
- [B12/B21/B48/B49] ✅ 2026-12-16 @gemini-forecast: Mountain Express read-only forecast & floor throughput/bottleneck meter (`shared/game.js` `beltCap`/`lineThroughput`/`floorThroughput`/`freightSegments`/`freightProject`/`freightForecast`, `server.js` `freightView`/`freight` handler, `public/client.js` `freightCard`/`updateFreight`/`throughputMeter`/`inspectFreightFloor` + 44px touch targets & no hover-only stats, `scripts/test-freight.js` 12/12 passed). Local only.
- [B38/B39/B40] ✅ 2026-12-16 @gemini-purr-social: 🐱 Purr Tycoon polish (`shared/purr.js`, `purr-server.js`, `public/purr.js`, `scripts/test-purr-wave1.js`): B38 smoothed Thousand Paws (`lp1..lp3` ×4/×5/×5 + `lp4` Quadrillion Paws ×5 at 200), Sphynx Engineers (`b7` div 8, 5e10) & Feral Gardeners (`s5` +2%/farm, 2.5e11) to eliminate the ~1000× jump; B39 wired `costMult(r)` into `unitCost`/`bulkCost`/`sellValue` (Santa Claws −1%/stage, Pantheon Spirit of the Bargain `thrift` −7/5/2%, Fortune `fd` −2%, Garden discount herbs, 0.5× floor) with struck-through base price + `🏷️ −X%` badge in UI; B40 expanded Catnip Garden to 34 crossbreedable species (`r.gds` + `r.gs` backwards-compat, `tryCross`, `gseed10`/`gseed34`, breeding hints) and Meow-ket to 17 unit-tied commodities (auto-pads old 6-good saves, trend arrows). Tests: `test-purr-wave1.js` 33/33, `test-purr-s2.js` passed, `test-purr-k.js` 131/131; `scripts/check.js` verified Purr Tycoon open/pet/close + zero page errors (isolated Purr files only). Local only.
- [Tower guide] 2026-12-15 @agent3 wrote [TOWER-GUIDE.md](TOWER-GUIDE.md) and linked it from the research log. Includes B12 playtest and U9 design options.
- [TY-research] 2026-12-15 @agent3 completed TYCOON-RESEARCH.md with 150 sourced listings and five proposed playtests.
- [T18] ✅ 2026-12-15 @gemini-2: Social tower likes, tips (+25% sell boost stacking to 30 min, 5/day), and Tower of the Week spotlight + one-click Visit (`shared/game.js` `G.SOCIAL` + CHANGELOG `2026-12-15-social-totw`, `server.js`, `public/client.js` `#visitorBar` + `totwCard`, `public/style.css`). `scripts/test-social.js` 24/24 passed; unified `scripts/check.js` ALL CHECKS PASSED. Local only.
- [T17] ✅ 2026-12-15 @claude-n: Great Works vote (R18). When a stage finishes a 10-min vote opens (at most one an hour, `G.WORK_VOTE`); players who have built a floor vote in the Great Works menu (L) (one vote each, changeable); the winner becomes `W.workFocus`: it counts every server floor x1.25 until the next vote (ties keep the current focus); switching focus locks the old focus's stage into `W.workKeep`, so no buff is lost. Chat lines on open/result. Test: `node scripts/test-works-vote.js` (9 checks, WORKS_TEST=1 cheat `worksDev`).
- [GFX-web] ✅ 2026-12-15 @agent3 deployed browser Graphics studio, quality and comfort controls, preview, synthetic benchmark and diagnostics. Three changed files verified byte-for-byte.
- [P16-2] ✅ 2026-12-15 @gemini-3: Server CPU scaling (`server.js`, `scripts/test-p16-cpu.js`): lazy offline simulation (`catchUpPlayer` on login/visit, 0.6 ms save steps), 30 s incremental leaderboard pool + 5 s rebuild throttle, pre-serialized distance-throttled world snapshots. 200/200 bots + 1,000 offline accounts passed with 0 errors; unified `scripts/check.js` ALL CHECKS PASSED. Local only.
- [P8] ✅ 2026-12-15 @gemini-1: Load-time optimization (`public/music.js`, `public/models.js`, `public/client.js`, `server.js`, `deploy/setup-server.sh`): >4.0 MB & 65+ model requests deferred past first frame, lazy blasters/mine/basement props & music prefetch, 30-day `Cache-Control` on media assets. Unified `scripts/check.js` ALL CHECKS PASSED. Local only.
- [GFX-spec] ✅ 2026-12-15 @agent3 documented 71 graphics controls, renderer architecture, benchmark and release gates in GRAPHICS-SPEC.md.
- [PU-owned-live] ✅ 2026-12-15 @agent3 deployed Owned Upgrades and verified both changed files over HTTPS.
- [PU-owned] ✅ 2026-12-15 @agent3 added Owned upgrade filters, live comparisons, per-pet shortcut and Keepsake effect descriptions.
- [Map-pick] ✅ 2026-12-15 @agent3 added World Map click and tap selection with orbit centered on the selected tower.
- [PT6] ✅ 2026-12-15 @claude-k: 🎄 Purr S6: units 9-20 (Catnip Rocket … Feline Singularity, CC-style cost/pps curve; tier upgrades + unit achievements auto-generated), Calendar Scratcher star c1 → 24 h seasons (`P.SEASONS` xmas/spooky/easter/valentine, 20 permanent treats +2% each in `r.tr`, drops from dots, Spooky also from gremlins; Christmas: Reindeer Mouse +60 s PpS per dot, Santa Claws 14 stages +3% each `r.sc`), Fortune Whiskers star f1 → news ticker (client lines) + server fortunes every ~4 min (`P.FORT` 22: unit +7% / all +7% / petting +7%, `r.fo`), 5 shadow achievements (no Affection) + 7 more. Handlers purrSeason/Santa/Fortune. test-purr-k 131/131, test-purr-s2 passes, check ALL PASSED. CHANGELOG `2026-12-15-purr6`. Not deployed.
- [V4] ✅ 2026-12-15 @gemini (3-agent pass): 🧍 High-poly sculpted character body (`public/body.js`: ~27.8k tris base body + 12 sculpted hairstyles 4.3k–10.7k tris, cached with `userData.keep=true`), clean continuous first-person hand (`public/fphand.js`: ~18.5k tris sculpted palm/fingers/knuckle armor/sleeve with zero pasted spheres or torus circles), full cosmetic & attachment redesign (`public/cosmetics.js`: all 153 cosmetics rebuilt with Lathe/Extrude/lofted curves, physical back harnesses & baldrics, ear-hooked glasses temples, `dressLeg` added), wired + 3-point studio preview lighting + PBR polish in `public/client.js`, CHANGELOG `2026-12-15-highpoly-body-cosmetics`. Verified via `scripts/check.js` (zero page errors, zero z-fighting, all 20 menus) + screenshot inspection. Not deployed.
- [T22] ✅ 2026-12-15 @claude-n: big-moment ceremonies (R30) for the rest: Diamond medal, Great Works stage, first legendary pull. `bigMoment(m, withSound)` in client.js (J7 section): tinted light burst, a stinger that ducks the music, a big title + subtitle for ~2.5 s, a small sky beam on your own tower (diamond/legendary); no camera move (Ascension keeps that); at most one per 6 s. Server: 'moment' msg on a Diamond (+ everyone near sees a 0.45 beam via 'ascBeam' k) and on the first legendary crate reward (`p.firstLeg`, shown after the reel; chat line unless it's a cosmetic, which already has one); every client gets the Works ceremony from 'workStage' (helpers' extra 'sfx' removed so it isn't doubled). Ascension was J7.
- [PT5] ✅ 2026-12-15 @claude-k: 🥫 Purr S5: Golden Tuna Cans (`P.TUNA`: one per real 24 h from `r.tt`, starts at 1e9 all-time, Date-based in settle), unit levels `r.lv` (L→L+1 costs L+1 cans, +1% per level, max 10, kept through ascension), 4 compact minigames opened by level 1 (`P.MINI`): Spellbook (Laser Factory: mana 1/6 s, Summon the Red Dot / Conjure Purrs / Hasty Paws), Litterbox Pantheon (Cat Tree Tower: 5 spirits × Diamond/Ruby/Jade 100/50/25%), Catnip Garden (Catnip Farm: 2x2..6x6, 4 plants incl. Golden Catnip cross), Meow-ket (Cat Café: 6 fish, global server random walk every 60 s, $1 = 1 s PpS, 20% fee −5%/broker). Handlers purrLevel/Cast/God/Plant/Mk/Broker, 7 achievements. test-purr-k 108/108 (hook PURR_TUNA_MS). CHANGELOG `2026-12-15-purr5`. Not deployed.
- [Map-live] ✅ 2026-12-15 @agent3 completed World Map deployment and verified camera and UI changes over HTTPS.
- [T21] ✅ 2026-12-15 @claude-n: audio variety (R29). sfx.js play(): frequent synth sounds (VARY list) round-robin through 4 voicings (pitch RR_P + low-pass colour RR_F) on top of the random wobble (recorded samples already rotate files; the J3 buy ladder is untouched); tower sell chimes (`dock`, `dockGild`) wait for the soundtrack's next 16th note: music.js `grid()` = {t0, step}, step guessed from the loop length (power-of-two bars at 80-160 BPM); off when muted / Purr FM. client.js passes `grid: () => music.grid()` to createSfx.
- [Map-height] ✅ 2026-12-15 @agent3 added World Map tower framing, longer zoom, low orbit angles and touch controls. Tested up to 1,550 floors.
- [T20] ✅ 2026-12-15 @claude-n: Basement gun feel. Already there: hit/kill crosshair markers + hitmark sound, damage numbers, kill shake, casings. Added: white hit flash on the enemy you hit (per-enemy material copies made on the first hit, crit = brighter, shielded = dim), a short hitstop on kills (50 ms, elite 90, boss 160; the Basement runs at 8% speed, at most ~3 a second), casings bounce on the floor and lie there a moment. No viewmodel/hand changes (V3).
- [PT4] ✅ 2026-12-15 @claude-k: 😼 Purr S4: Feline Research Lab (opens with all 6 breeds; 7 `res` steps rs0..rs6, one per 30 min via `r.rt`, 3 min with the Quick Study star q1), Catpocalypse stage = Pact steps (rs2/rs4/rs6) → Red Laser Dots stage/3 of dots (`GOLD.red`: Hissy Fit ×0.5, Knocked Off the Shelf −min(5% bank, 15 min), Feral Frenzy ×666), Hairball Gremlins (max 12, spawn 1/90 per s while the panel is open, each eats 5%, digests 5%×n, pop 1.1×: 12 ≈ 8.3× net), Catnip Spray (30 min, cost 30 min of PpS ×2 per use), Cone of Shame upgrade (−5%). Handlers purrPop{i|-1}, purrSpray. 6 achievements. test-purr-k 71/71. CHANGELOG `2026-12-15-purr4`. Not deployed.
- [T19] ✅ 2026-12-15 @claude-n: Titan revives. A KO'd fighter now stays down where they fell (green ring, can't move) instead of being thrown to the plaza edge at once; a teammate holds F next to them for 3 s (tap on touch) to stand them back up with half HP (+150 XP, stat `bossRevives`). Letting go / walking away cancels; nobody comes = thrown back when the 12 s timer ends (koMs 10 -> 12 s). Server: `bossDownTick`, `handlers.bossRevive` (no self-revive, range 2.5 m, not while KO'd, one revive at a time), test-only `bossDev` (BOSS_TEST=1). Test: `node scripts/test-titan-revive.js` (11 checks).
- [T12] ✅ 2026-12-15 @claude-m: ore value = one factor per category (Prestige, Side modes, Collection, World, Event; `G.valueMult` / `valueCats`), soft caps `VALUE_CAPS` {prestige 8, side 3, collect 4} past today's players, "📊 Why am I earning this?" card in the Tower panel (`incomeInfo`), sim `--nocap` for before/after, `scripts/test-income.js`. CHANGELOG `2026-12-15-income`. Not deployed.
- [PT3] ✅ 2026-12-15 @claude-k: 🌟 Purr S3 Nine-Lives Ascension: level = floor(cbrt(all-time / 1e12)) (kept 1e12: greedy sim reaches 1e12 in ~76 min at 5 pets/s, ~2 h at 1/s), `r.er` run total (old saves: er = e), Golden Hairballs (1/level), 16-node Astral Cat Tree (`P.ASTRAL`: potency to 100%, 3 Keepsake slots, Starter Kit, Buy All, gold dot nodes, offline +10/25/25%), Bastet aura (`P.AURAS`, switching costs 1 top unit), 5 achievements, prestigeMult = 1 + level·1%·potency. Tower: `G.purrTowerMult` (+0.5% per 10 levels, max +10%) added to `sideMult`; `me.purrPl`. Handlers purrAscend{ok:true}/purrNode/purrSlot/purrAura/purrBuyAll. `scripts/test-purr-k.js` 43/43. CHANGELOG `2026-12-15-purr3`. Not deployed.
- [B-live] ✅ 2026-12-15 @agent3 deployed isolated Pack-a-Punch release and verified the public files.
- [B-pap] ✅ 2026-12-15 @agent3 removed the Mystery Box completely. Pack-a-Punch and permanent Armory unlocks remain.
- [B-gate] ✅ 2026-12-15 @agent3 gated Mystery Crate at B10 and restricted rolls to owned guns. Local checks passed.
- [T3] ✅ 2026-12-15 @claude-m: hourly faucet/sink telemetry → telemetry.jsonl next to the save (cash in by source, cash out by message, every stat counter, money held), `npm run deploy -- telemetry` + `scripts/telemetry.js` report, `scripts/test-telemetry.js`. Not deployed.
- [V3] ✅ 2026-12-15 @gemini: 🧤 Sculpted first-person hand (`public/fphand.js` parametric lofted palm, articulated 3-phalanx fingers, tactical knuckle armor, ribbed cuff, natural camera pose + all hand cosmetic variants), full 3D cosmetic remake (`public/cosmetics.js` rebuilding all 35 hats, 19 face accessories, 13 back items, 4 aura kinds, world hands, tops & shoes), and polished Cosmetic & Progression tabs (`public/client.js`, `public/style.css`: drag-to-rotate 3D preview with Full/Head/Back presets, rarity filters, Claim All, Dust Studio link, unified Tower/Perks/Goals/Profile navigation, KPI banners, Perk afford highlights, Achievement category filter), CHANGELOG `2026-12-15-cosmetics-hand-ui`. Verified via `scripts/check.js` (4651/9491, ALL CHECKS PASSED, zero z-fighting, zero page errors) + headless Chrome screenshots. Deployed live (`node scripts/deploy.js`).
- [PU-live] ✅ 2026-12-15 @agent3 deployed Purr FM and verified all four changed files over HTTPS.
- [T2] ✅ 2026-12-15 @claude-m (taken over from @gemma4): `scripts/sim-economy.js` greedy economy simulator (time to floor 10/25/50, every Ascension, run lengths, 4 perk plans, side/boost factors; `simulate()` exported). Numbers in NOTES.
- [PU-radio] 2026-12-15 @agent3 — Purr FM follows production in Purr Tycoon, with a remembered toggle and bounded audio. Local only.
- [T13] 2026-12-15 @agent3 — Per-type guarantees, eligible odds, fair reels, Dust for completed cosmetic tiers and a 3D try-on Studio. Existing zone boost pools retained. Local only.
- [T16] 2026-12-15 @agent3 — Rotating weekly orders with contribution board, Monday resets and three automatic key rewards. Local only.
- [T10] 2026-12-15 @agent3 — Speed, Value and Luck sockets, live quotes from Tower/Lines and physical consoles. Local only.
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
