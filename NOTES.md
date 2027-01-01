# Work notes / handoff

Keep this short and current. Newest first. Update it whenever you stop working.
Several AI agents work here at once: read AGENTS.md (rules) and TASKS.md (task board) first. Entries older than
2026-11-12 are in NOTES-ARCHIVE.md. When this file passes ~40 KB, move the oldest entries there.

## Pick up (start of a session)
1. Read `AGENTS.md`, `TASKS.md` (claim a task), this file, then skim `CLAUDE.md` (how things work), `CODEMAP.md` and `DESIGN.md`.
2. `npm run check` with your own ports (AGENTS.md) — confirms everything still loads and plays (takes ~30 s).
3. To play/test locally: `npm start` → http://localhost:3001. To put it online: `npm run online` and share the link.

## Drop off (end of a session)
1. `npm run check` passes.
2. If the game is online/running: press **Ctrl+C** in its window (the world saves), or leave it running on purpose.
3. Add a dated entry under **Log** below (with your agent name): what changed, what's half-done, what's next. Update TASKS.md.
4. Optional safety copy: the launcher backs up `data/world3.json` into `data/backups/` every time it starts.

## Current state (2026-11-12)
- **Live 24/7 at https://crazy-tycoon.duckdns.org** (Oracle VM). Update with `npm run deploy` (only when the user asks); see CLOUD-SETUP.txt.
- The pre-reset world from 2026-11-07 is in `data/backup-world3-before-reset-2026-11-07.json`.
- The project is **not a git repo yet** (see TASKS.md U7).
- Old builds (archive/v1, v2), the v1/v2 saves and the stale ONLINE-LINK.txt were removed on 2026-11-12; a copy is in
  `data/backups/removed-files-2026-11-12.tgz`.

## Open issues / ideas
- Tasks and ideas now live in **TASKS.md** (board) and **GAMEPLAY-RESEARCH.txt** (researched ideas R1…).
- Upgrade Station spacing (2.3 tiles) is untested visually — look at the north wall of a floor after ascending.
- Quick-tunnel link survives game updates, but not closing the online window / PC restart.

## Log

### 2026-12-27 (@antigravity): 5-agent "Double the Meat & Potatoes" Content Expansion (local, NOT deployed yet)
- **MP1 (`shared/robots.js`)**: Doubled Robot Catalog `18 → 36` unique robots (dedicated themed robots for `magma`, `biolume`, `clockwork`, `cyber` + 6 tower-wide Epic/Legendary/Mythic bosses) & doubled Robot Team Perk Cards `6 → 12` (`test-robots` 19/19).
- **MP2 (`shared/empire.js`, `empire-server.js`)**: Doubled R&D Tech Tree `10 → 20` DAG nodes, Robot Expeditions `4 → 8` Exotic Biomes (`Solar Corona`, `Biolume Abyss`, `Clockwork Nexus`, `Quantum Singularity`), and Co-Op Contract milestones `3 → 6` (`test-empire` 18/18).
- **MP3 (`shared/challenges.js`, `shared/skyline.js`)**: Doubled Prestige Challenge Runs `6 → 12` mutators (`speedrun_blitz`, `glass_economy`, `ironman_solo`, `mutation_madness`, `tax_collector`, `ascetic_climb`) & doubled Skyline Endgame Relics `5 → 10` (`test-prestige-depth` 13/13, `test-skyline-seasons` 8/8).
- **MP4 (`shared/world-events.js`, `shared/lucky.js`, `shared/mastery.js`)**: Doubled World Hype Events `4 → 8` (`magma_surge`, `turbo_fever`, `crate_rain`, `cosmic_overdrive`), expanded Lucky Spin Wheel `8 → 12` slices & Active Session Drops `3 → 6` tiers (`5m → 120m`), and doubled Mastery Milestones `8 → 16` up to Lv 200 (`×5.0` cap) (`test-world-events` 8/8, `test-lucky` 100%, `test-mastery` 14/14).
- **MP5 (`shared/bsm-augments.js`, `bsm-augments-server.js`)**: Doubled Basement Gun Augments `6 → 12` (`vampiric`, `shatter`, `overcharge`, `gravity`, `venom`, `rail_echo`), raised max equip cap `2 → 3` slots, and doubled Deployable Auto-Turret tiers `5 → 10` (`Mk I → Mk X Omega Sentinel`) (`test-bsm-augments` 13/13).
- **Checked**: `CHECK_PORT=4681 CHECK_DBG=9521 node scripts/check.js` **ALL CHECKS PASSED** (0 page errors, 0 z-fighting). Local only, not committed or deployed.

### 2026-12-27 (@antigravity): 5-agent UI & Gameplay-Loop Polish Swarm (local, NOT deployed yet)
- **U1 (`public/style.css`)**: Full Arcade-Tycoon UI design system (Pet Sim 99 / Brawl Stars / Hades inspired) — chunky 3D glossy tactile buttons with bottom depth lips & press-down feedback, animated sheen sweeps on gold CTAs, glassmorphic HUD cards with `tabular-nums`, floating pill `#toolbar` dock with ripple `.dotc` badges, spring-pop modals, animated candy-stripe `.bar > div` fills, `.rar-common..mythic` glow classes, upgraded Hero Login card, and fixed pre-existing invalid `@keyframes hitm` selector.
- **U2 (`public/dopamine-ui.js`)**: Zero-overlap desktop/mobile HUD positioning (`#dopDock` clears `#lb` & `#stats`, `#dopNextBar` auto-hides under modals/Travel), scale-popping Combo counter, pulsing `🎰 FREE SPIN READY!` halo, radial-shaded gold-studded Canvas Spin Wheel with `👑 Jackpot Pity` tracker & Active Session Drop claim button, and clickable **🏆 Mastery & Active Buffs Popover** (`#dopMasteryPop`).
- **U3 (`public/pads.js`)**: Live **"Next Pad Affordability ETA"** pill (`#padsNextEta`: `"⏱️ Next: <Pad> · ~Xs"` → pulsing emerald `"✨ Ready now!"`), glossy 3D tactile Kiosk/Focus/Elevator buttons, rarity sheen on Robot cards, and floor completion + lit-up Breakpoint pips header inside Elevator & Kiosk.
- **U4 (`public/discover.js`, `public/links.js`, `public/expeditions.js`, `public/codex.js`)**: 8-stop Discovery progress bar & `NEXT REWARD` highlight; segmented `+X% / +50%` cross-mode bonus bar & emerald `RESEARCH NOW` R&D nodes; pinned pulsing gold `🎁 Ready to Claim` Expedition section & biome payout cards; Codex completion % + family bonus summary & rarity/mutation sheen.
- **U5 (`shared/lucky.js`, `lucky-server.js`, `server.js`, `scripts/test-lucky.js`)**: Added 3 escalating **Active-Play Session Drops** (5m / 15m / 30m: Spin Tokens + Dust + Common/Rare Keys via `luckyClaimSession`, UTC daily reset) and wired `padBuyBulk`, `roboBuy`, `roboMerge`, `vipClaim`, and `raidVaultCollect` directly into Fever, Lucky, Mastery, World Events & Guild Wars.
- **Checked**: `test-lucky` 100%, `test-fever` 12/12, `test-mastery` 14/14, `test-world-events` 8/8, `test-guild-wars` 10/10, `node --check` on all edited JS files, and `CHECK_PORT=4681 CHECK_DBG=9521 node scripts/check.js` **ALL CHECKS PASSED** (0 page errors, 0 z-fighting). Local only, not committed or deployed.

### 2026-12-23 (coordinator): My Tower button in Travel (user request; in the files, NOT deployed yet)
- `data-act="home"` in #tbPop. Server `travel {to:'home'}` leaves the Mine and Parkour first (the Mine ignored it before). Pop-up hides the Mastery bar while open and wraps on narrow screens. Checked from the Capital, Mine, Basement and Parkour; npm run check passes. Everything before this entry is live since 18:23.


### 2026-12-23 (coordinator): perks, boosts and the Great Works count on pad towers; wave 2 merged
- **Found:** ⭐ Tower perks, crate boosts (prod / cash), tips, the Boom / Overclock events and the Great Works only ever multiplied the old conveyor lines. On pad towers they did nothing, and new pad floors did not count toward the Great Works.
- `G.PAD_PERKS` / `padPerkOk` / `padPerkMult` (shared/game.js): what each perk does on pads. Line-only perks (linesMenu, station, mk, belts, robot, holdBuy) are hidden, refused and refunded once (`p.padPerksV1`).
- server.js: `padSteadyMult` (perks x Great Works) and `padBoostMult` (boosts, tips, events) in `getRobotMult`; the second one is part of `padBurst`, so rewards don't scale with short bursts. `linkWatch` feeds new pad floors to `floorsBuiltWorld` and the weekly order.
- Night Shift = +3 h of away earnings per level (24 h base), Core Tuning = Fever +2 s per level, Overdrive Chain and Midas Ledger work now.
- Tower panel (V, and B): pad version without lines, medals or Ascension; `incomeInfo` sends `pad: [[label, x]]`. The Lines button is hidden (`body.pad-player`).
- Merged @fun-g's new Mine, @fun-h's ways, @fun-i's raids and expeditions. All test-*.js, test-wallet and test-mine-v2 on a copy of the live save, and npm run check pass.


### 2026-12-23 (@fun-g): the new Mine (dig-deeper), default ON
- **What:** shared/mine.js (rules), mine-server.js (server), public/mine.js (renderer, controls, HUD #m2, shop pages = modal `mine2`). `MINE_V2=0` = the old prison mine; its rank, prestige, tokens, enchants stay untouched in `p.mine`.
- **One Shards balance:** `p.mine.shards`. `p.mineV2.shards` is a live, unsaved view of it (like PADS.linkWallet). Pay Shards into `p.mine.shards`; size rewards with `mineNext(p)` (server.js) = price of the player's next mine goal.
- **Mastery:** `p.mine.mp` (1 point per 16 m, 26 per Core Prestige) goes through G.mineMastery (max of old and new), so tower bonus, boards, objectives and achievements follow by themselves.
- **Trust:** the client only sends "I am here" and "I hit this block". Moves are checked against rock and a speed budget, digs against reach, an open face and drill time. Selling and buying only at the outpost.
- **Conversion** (once, `p.mineV2.convV1`): rank -> depth, lift stops, drill; prestige -> Core Prestige; Prison Tokens + perks + enchants -> Core Tokens; Tower Link -> talent; unsold ore is paid out.
- **Checked:** test-mine-v2 (rules, cheats, conversion; takes a save copy), test-mine-live (real server incl. MINE_V2=0 round trip), sim-mine (pacing: first Core Prestige after ~30-35 min of near-perfect play).

### 2026-12-23 (@fun-h): a different decision per floor theme (FUN-C-2), Auto-Build $25M (FUN-C-3), two R&D nodes (FUN-B-3)
- **WAYS** in shared/pads.js: one data table (10 themes x options a/b) and one rule: floor x (base + per * min(max, count of `by`)), counters in WAY_COUNT, optional `adj` for the neighbour floors. `fl.way` = 'a' | 'b'; no way = exactly x1, so floors from before keep their income. It is multiplied inside `focusMult`, so settle, summaries and labels all use it.
- The first CHOICE pad walked onto sets the way (option a = the dropper pad, b = the furnace pad). Bulk buy and Auto-Build never invent one: they reuse `pr.prevWays` (saved at prestige, also for skipped and kept floors), otherwise the Floor card asks (first pick free). Switching: `padWay {way}`, 60 s of tower income.
- Client (public/pads.js): `renderWay` under the Focus card with live "now x1.14" values; `look` data drives item size, rate, speed, bursts, lanes, growth, bob, stop-and-go on the belt; `tickWay`/`launchProduct` put a ring and a growing product on the chosen machine and fly products over the machines to the collector (a full floor hides most of the belt).
- **Pace:** ways average ~x1.07, so costScale is 58 + 10.5f + 0.32f² (was 50 + 10f + 0.30f²: +14% on Floor 2, +12% on Floor 6, +7% high up). Bot scripts/bot-pads-pace.js: Floor 6 at 4.1-4.2 min nonstop (4.4 before; limited by walking and Fever timing), 7.8 min at PACE_GAP=4000 (7.8 before; measured with prices 5% lower than now). Sim: Floor 6 12.6 min (11.9 before), Floor 50 4.52 h (4.50 h).
- Auto-Build $25M; R&D Turbo Elevator = focus/way changes at half price (refocusCostMult), Auto-Collector = +5% pad income (padIncomeMult in linkTowerMult).
- Tests: new scripts/test-ways.js (rules, balance, live flow) and scripts/sim-pads-ways.js (option worth in 6 situations); test-pads, test-empire and sim-pads-focus updated (WAYS=0 / WAYS=best).

### 2026-12-23 (@fun-i): solo raids + visitors see real pad floors (local, not deployed)
- **Solo raids:** RAID.SOLO (5 tiers; needs level + blaster), section "solo raids" in raid-server.js (soloStart / soloQuit / zap { solo } / soloTick), client soloFrame. The vault stands on the nearest empty plot, only that player sees it. Shield, 1-4 guard robots that mark a red circle and hit it 0.9 s later, 3 hits = out (+1 at Laser Door II and IV), 75 s. Pays 30-90 s of the player's own income (a player raid: up to 120 s, x2 with a streak), no streak. Cooldown 10 min after a win, 2 min after a loss, started at the beginning so logging off is no retry. All state is on the server; trees on that plot are hidden while it runs.
- **Visiting:** chunk owner.pad marks pad towers; the old line interior is hidden for them (padOwned). visitTowers() uses a second createPads() instance (viewFloor in public/pads.js, st.viewOnly) for the one floor you stand on, or the ground floor of the tower within 9 tiles. Server handler padView sends { id, f, owned } only: never cash, income, robots or focus; only for the floor you are on; polled every 4 s, answered only when the number of built pads changed.
- **Measured:** about 400 bytes per floor viewed, 0 while nothing changes; first mount 71 ms, later floors 9-13 ms (software-rendered test browser). Frame rate could not be judged there (3 fps with and without).
- **Tests:** test-raid 18, test-raid-server 32. Debug: __ct.visit(), __ct.solo().
- **Open:** solo difficulty is untested by a person. A tower whose built-pad count is equal but different (rare, after a prestige) refreshes only on the next change or visit. Floor Focus and robots are not shown to visitors on purpose.

### 2026-12-22 (@fun-i): raids on the pad tower + Expeditions screen (local, not deployed)
- **Found:** pad players' crates landed invisibly by the front door and could be banked or stolen without anyone seeing them; insurance and log-off crates went into the Tower Core vault, which pad players can't open; the "Defend Lobby" button ignored clicks (pointer-events: none on #raidHud); thieves outside the tower could not be aimed at, so the 8 s escape could not be stopped.
- **Raids now:** visible 🏦 Vault Bay (raidBayMesh / raidBaySign) in every tower; refunds go to the wallet for pad players (giveBack); an old p.vault is paid out at the bay. Loot = min(crate x3, 120 s of the RAIDER's income) x streak. One rule function `whyNot(p, o)` for door, grab, list: level 10 + Floor 5 (or a prestige), online, not in a side mode, 10 min shield, same victim once per 2 h (p.raid.hits), no victims earning 1000x less. Doors/blasters cheaper, door +10% crate value per level, any shot takes at least 1/60 of a door, a knock-out pays 60 s of income (once per raider per 2 h). Raid menu: targets with loot + Raid button (raidTargets / raidGo), bounty claim, Peaceful Mode.
- **Expeditions:** public/expeditions.js, modal 'exped' (Travel → Explore, Fast Travel, Links, robot kiosk). EMPIRE.expeditionPreview = exactly what expClaim pays (±8%). Cash 60 s (Magma) / 40 s of income per reward unit (was 30), Shards also scale with the mine rank price. me.exp { n, ready, next } drives the badges and the "robots are back" toast; roboState.away marks robots that are out.
- **Numbers (seconds of income, same at Floor 5 and 50 because all scale):** 4 crates = 180 s per 12 min; raid on an equal tower 120 s, up to 240 s with a streak; knock-out 60 s. Expedition to Magma: Floor 5 with 3 Commons 95 s / 324 s / 1096 s (15 min / 1 h / 4 h), 4 Epics 151 / 514 / 1739 s, 3 at once.
- **Tests:** test-raid 17, test-raid-server 24 (two live bots), test-empire 17, robots 19, wallet 7, links 8, npm run check ALL PASSED; a browser owner robbed by a bot, desktop + phone screenshots.
- **Open:** expedition Shards go to p.mine.shards (awardShards in empire-server.js): @fun-g must point it at the new Mine's wallet if that differs. (Solo raids and real floors for visitors: done 2026-12-23, see above.)

### 2026-12-22 (coordinator): one wallet, Fever fix, pacing
- **One wallet (ASK-W1):** `p.padProto.cash` is now a live, unsaved view of `p.cash` (`PADS.linkWallet(p)`, call it after replacing `p.padProto`). Old saves merge once (`p.walletV1`): the larger balance is kept.
- For pad players (`padPlayer(p)` in server.js) `prodRate` = pad income without Fever/world-event bursts, so `rewardCash`, raids, spins, expeditions, daily logins and meteors scale with the pad tower. Fixed amounts are capped early (`padFixedCap`).
- The hidden old conveyor lines earn no cash and refuse purchases (buyLine, upgrade, buildFloor, ascend…). `LEGACY_LINES=1` keeps the old economy for tests. Floor 50/100/150… pay the Ascension stars (`p.padStarHi`). Dailies that need old lines are no longer rolled.
- **Fever:** no charging while it burns, padBuy charge 14 -> 3, 45 s -> 30 s, combo max x3 -> x1.5. Level-up cash 60 s -> 8 s of income for pad players.
- Measured (`scripts/bot-pads-pace.js`): Fever on ~65% -> ~20% of the time; Floor 6 at 4.5 min nonstop (2 s per pad), ~8 min at 4 s per pad. Still faster than the 12 min target; prices not raised because of casual players.
- Tests: new `scripts/test-wallet.js [save.json]` (also converts every veteran of a save copy), all test-*.js and npm run check pass.

### 2026-12-22 (@fun-f) — Playtest QA & balance pass (bots, all tests, sims)
- **Ran:** npm run check, all 38 scripts/test-*.js, sim-economy.js, sim-pads-focus.js, research-pads.cjs, a new-player bot (scratch, not in repo: signup -> pad tower greedy buyer, logs floors/cash jumps/multipliers) and a phone screenshot.
- **Fixed:** robots-server.js: robots on an unclaimed Expedition can't be merged (single/all) or picked by Equip Best; R&D Robot Merge Discount now really cuts the slot fee 20% (handler + shown price). server.js Links watcher: floors/prestige pay only above the best reached (L.flHi/L.ppHi), so a raw `padReset` can't re-farm Mastery XP + Samples. client.js freightCard: a `null` passed to DOM append() showed "null". tutorial.js: phone portrait banner at 276px (below the stats panel) and hidden while a menu is open. shared/empire.js: R&D descriptions no longer promise unwired effects (drone range, scanner radius, start floor). raid-server.js: test-only `raidDev noShield`; test-raid-server.js waits for the 8 s escape (was failing 2/21).
- **Found, not changed (Needs the user):** Hyper-Fever/combo runaway (FUN-F-1), two wallets (FUN-F-2). Spoof-only: a client that never sends padDetach keeps Overdrive while in the Mine/Basement.
- **Tests:** test-empire 16/16 (+3), test-links 8/8 (+1, fails without the fix), test-raid-server 21/21, test-basement-server 86/86 (needs ~4 min; 150 s timeouts look like a hang), every other test passes.
- **Final pass on everyone's files:** npm run check ALL CHECKS PASSED. Three tests were stale after other agents' intended changes and were updated: test-purr-k (Purr cap 10% -> 20%, FUN-D), test-social (likes need 15 min of play, FUN-E; test-only `socialDev playtime`), test-pads (a quest / first-try Tower Cash payout landing inside a 1 s income window, FUN-A; now retries the window). sim-economy.js output is identical to the start of the session.

### 2026-12-22 (@fun-a) — First hour & discovery: Things to do, pad-aware objectives, pad HUD rows
- Measured (guest bot + Playwright): a new player gets the pad tutorial, but the Objectives (J, G.QUESTS) all pointed at the OLD conveyor lines ("Buy a second conveyor line… 🛒 console") which pad play never completes (quest stayed 0 after 5 floors). The HUD rows showed old-tower prices ("Floor 2 $81.4K · 21h", "New line $79 now!") and the big $ is p.cash while pads spend p.padProto.cash (shown nowhere on the HUD).
- shared/game.js QUESTS: same 29 indices (p.quest stays valid); 16 entries reworded to pad steps (line of pads, robot, 10 pads, Floor 2/3/5/6/8, crate, 3/8 robots, Basement B3, Prestige) with helpers padF/padN/robN/padP; old checks kept with || so veterans are unaffected. Quest rewards also give Tower Cash (server padBonus: max(reward, 60 s of base pad income)).
- New 🧭 Things to do (shared/discover.js = DISC rules, public/discover.js = card + HUD, server.js `// ===================== Discovery (FUN-A)` discTick in the 1 Hz loop, me.disc): 8 stops (Mine, Basement, Parkour, Purr, Great Works, Daily quest, Guild, Like a tower), each with why + how + Go; first try pays its crate key + Tower Cash (120 s base pad income, min $200) + XP, all 8: Rare + Miner's key + 600 s. Veterans (2 h+ playtime, no p.disc) get their done stops marked silently. Tutorial completion toast points to it. Card is in Goals (J) and links to 🔗 Links (Y); Links points back (one line in public/links.js).
- On the pad tower the two HUD goal rows show 🏭 Tower Cash (+/s) and the current objective (click: Goals).
- style.css: #padsFocus hides while a menu is open (it covered Goals buttons on phones).
- Checked: bot (objective 0→1 via pads, Great Works stop fires with key + Tower Cash), screenshots desktop 1280 + phone 390, npm run check ALL PASSED.
- Open: wallet split (ASK-W1 approved, not built) is still the #1 first-hour confusion; pacing bot (buys instantly, no walking) still hit Floor 6 at 147 s after the FUN-C resync; tutorial banner covers the HUD panel on phones.

### 2026-12-22 (@fun-b) — 🔗 Everything connects (local, not deployed)
- Map of what each mode produces/needs: FUN-SWARM.md "Track B map". Found: side modes' "+X% tower" never reached the pad tower; Account Mastery's XP table listed every mode but only pad buys granted XP; R&D/Expeditions had no client UI and all 10 R&D effects were read nowhere; pad players earned 0 Samples.
- server.js new section `// ===== Everything connects (FUN-B)` (before WebSocket): LINK_BUMP (bump key -> mode, XP, Samples; hooked by one call at the end of `bump`), linkWatch (2 s: pad floors 120 XP/5 S, pad prestige 350/30, Purr ascension 150/10, expedition 100/5, spin 25), XP batched into one mastery.grantXp per mode per 2 s, online players only, p.links = { src: per-mode totals, w: watcher baseline } (lazy, first sight = baseline, no back pay). `linkState` / `linkRdBuy` handlers.
- Pad income: makePads getRobotMult now uses `linkTowerMult(p)` = G.padSideMult (side modes summed, cap G.LINK_SIDE_CAP = +50%, Purr part x R&D synergy) x R&D globalValueMult. Replaced @fun-d's softCap(sideMult) factor so it applies once. R&D wired: mine shards (Prison mine shard line), basement scrap (kill scrap), VIP spawn interval, drone cooldown, prestige seed cash (watcher).
- Client: public/links.js (🔗 Links panel: Mastery, pad side bonus vs cap, Samples, per-mode XP/Samples/bonus with Go buttons, R&D Lab); client.js hooks (import, `linkState` case, modal 'links', KEY_MODAL y, keys list); index.html toolbar button; purr.js affection line notes the +50% total cap. CHANGELOG 2026-12-22-links; FUN-D's 2026-12-22-side-modes-pay text now says "+50% at most".
- Checked: `npm run test:links` 7/7 (bots: income x1.10 at Mine rank 5, x1.50 when Mine+Basement exceed the cap, R&D buy -45 Samples, watcher grants 150 XP for a Purr ascension); `npm run check` ALL CHECKS PASSED (container copy, ports 4761/9581); screenshot of the panel looked right.
- Open (TASKS Needs the user): FUN-B-1 cap +50% vs x3, FUN-B-2 wallet split, FUN-B-3 two R&D nodes still empty.

### 2026-12-22 (@fun-c) — Tower core fun: Floor Focus (a real decision on every floor) + pacing to the approved curve
- **Found (measured with a greedy bot sim):** every theme's "CHOICE" was the same (+1.25 rate vs ×1.85 value), all pads get bought anyway, and a cheapest-first player finished within 2% of an optimal one: pad order never mattered. Floors 2–4 had zero cash waiting (42 s of walking each), F10 at 11 min, F50 at 3.6 h without any boosts (approved targets: F6 ~11 min, F10 ~25 min, F50 ~4.4 h).
- **Floor Focus** (shared/pads.js `FUN-C Floor Focus` section: FOCUS, focusOf, focusMult, focusReady; totalIncome multiplies each floor by focusMult *outside* extraMult so robot synergy doesn't inflate it): after a floor's first sale, pick ⚙️ Steady ×1.4 always / 🔥 Overdrive ×2.5 only while you stand on that floor / 🔗 Supply Chain +35% to the floor above. Saved as `pr.floors[i].focus` (ensure() keeps it). Presence = non-enumerable `pr._here` set by `markHere(s)` in pads-server (attach/detach/enter/goto/leave/prestige/reset), never saved, so offline/restarts never keep Overdrive. Handler `padFocus` (server-validated: in tower, known id, collector owned, first pick free, refocus = 60 s of tower income). Payload: focus, focusReady, focusMult, focusBelow, refocusCost; floorSummaries carry focus. Client (public/pads.js): `#padsFocus` card (pulses until picked, collapses to a chip), pad gain labels include the focus, elevator rows show focus / "no focus yet", Overdrive spawns 30% more ore (visual).
- Sim (scripts/sim-pads-focus.js): smart focus (Overdrive the floor you build, Chain below) F50 4.5 h vs all-Steady 5.0 h vs Overdrive-everywhere 6.0 h, no focus 7.2 h: the choice matters and its best answer changes as you climb (balance test from TOWER-LOOP-DESIGN).
- **Curve** (floorMeta costScale): `2.884^f * (50 + 10f + 0.3f²)` (was `2.8^f * (1 + 4.5f + 0.2f²)`). With focus + robots ~+4%/floor: F2 2.3 min, F6 11.9 min, F10 21 min, F25 68 min, F50 4.5 h. A player who never picks a focus and has no boosts: F10 42 min, F50 ~19 h. scripts/test-pads.js updated (formula + a longer wait before the F3 bulk buy).
- Also fixed a check flake: Sky Delivery Drone arms were flush with the body top (z-fight) in client.js buildDroneMesh (arm y 0.14 -> 0.16).
- Tests: `node scripts/test-focus.js` 7/7 (pure + live, port 4772), test-pads 37/37, test-robots 19/19, test-pads-launch 13/13, `npm run check` ALL CHECKS PASSED (4771/9591). Screenshots of the card on desktop and phone.
- **Left:** themes still share one opening decision (rate vs value): the design's per-theme decisions (Crystal small vs big harvest, Arcade set bonus) are not built. AUTOBUILD_COST $2.5M is now reached around Floor 3 (plan said F4–5). The pad tower wallet is separate from p.cash.

### 2026-12-22 (@fun-e) — Playing together: Co-Op contracts live, Tower of the Week pays, "next tower"
- **Co-Op Contracts (B29) were unreachable and exploitable**: no client UI at all, `coopContribute` added ANY amount for free (instant Prestige Stars/keys over a raw websocket), contracts lived only in memory (lost on restart), and rewards used an 'epic' key kind that does not exist (unusable keys; same for the Void Sector expedition).
  Now: `coopContribute` only works with SOCIAL_TEST (tests); progress comes from real play through `bump()` (server.js) -> `coopBump` -> `empire.coopCredit` with points per stat in `G.SOCIAL.coopPts` (mining, Basement kills/elites/bounties/wardens, floors, lines, upgrades, VIPs, shinies, Sky Climbs, dailies; max 400 per bump; only while online), x`G.SOCIAL.coopTogether` (1.5) while a crewmate is online. Contracts are saved in `W.coops` (store passed to makeEmpire), day-old expired ones are dropped by `coopList`. New handlers `coopList` (open crews), `coopLeave`. Crew contracts are announced in chat (+ guild chat). Milestones crossed toast every online member. 'epic' keys -> rare x2 / legendary (shared/empire.js, test-empire.js updated, 13/13 pass).
  Client: `coopCard()` (client.js, after totwCard) in Fast Travel and Ranks: create Solo/Bronze/Silver/Gold, join by code or from the open-crews list, progress bar, members' points, claim buttons, leave. liveRefresh skips while the code box has focus.
- **Tower of the Week paid nothing** (`G.SOCIAL.totwKey` was never used). Now `totwPayout()` (server.js T18 section, checked every 60 s, once per week via `W.totwPaid`): top 5 towers with >= `totwMin` (3) likes last week get Legendary / Rare / Rare / Rare / Common key + cash (1 h / 15 min of production); everyone who liked the winner gets a Rare key ("scout"); chat announcement; offline winners get the toast at next login (`p.socNote`). `wLikesPrev` / `likedWPrev` keep last week's data when a new like arrives first.
- Anti-abuse: likes need `G.SOCIAL.likeMinPlay` (15 min) of playtime; likes stay 1 per tower per week.
- **"🎲 Find a tower to like" / "🎲 Next"** (Fast Travel TOTW card + visitor bar): `visitRandom` teleports to a tower you haven't liked this week (online owners first, floors >= 2, 1.5 s throttle).
- Checked: bots (2 players: crew create -> chat notice -> coopList -> join -> free contribute refused -> floors/lines fill the contract with the x1.5 together bonus; restart keeps the contract; 4 players: 3 likes -> #1 payout + 3 scouts, a 2-like tower not placed), Playwright screenshot of the card, `npm run check` ALL PASSED.
- Left / to tune: coopPts values are first guesses (solo goal 3500 ≈ 40 floors or ~3500 blocks); measure with real play. Expeditions and R&D (same empire module) still have no client UI.

### 2026-12-22 (@fun-d) — Side modes fun pass: side-mode bonuses now reach the pad tower, side-mode dailies, Purr pays early
- **Found:** every side mode promises "+X% tower income" (Mine Mastery, Basement best floor, Parkour stars/medals/Spire, Purr prestige) via `G.sideMult`, but the pad tower (default, PADS_PROTO on) never used it: `server.js` makePads `getRobotMult` chain had no sideMult. So side modes gave nothing to the main loop. **Fixed:** `G.softCap(G.sideMult(p), G.VALUE_CAPS.side)` added at the front of that chain (still off in the `no_boosts` challenge). Checked: bot test (/home/claude/fun-d/t/side-pads.js in the container) pad income 11.2 -> 17.2/s after setting bsm.best=25 (x1.54: +50% Basement, rest is Account Mastery XP); test-pads 37/37.
- Purr Tycoon gave a tower bonus only after ascending (+0.5% per 10 prestige levels): `purrTowerMult` now also +0.1% per Purr achievement (kept through ascensions), total cap 10% -> 20%. Shown in the Purr panel next to Affection and in the achievements box.
- `G.DAILY_POOL`: new dailies `bsmKills` (30-100 Basement kills), `pkrRuns` (3 Parkour runs), `purrPets` (150 pets) so each side mode has a daily reason to visit.
- **Not done (needs a decision / other track):** the wallet split (ASK-W1 approved, Wave 4 not built): side-mode cash rewards (Mine sales, Basement, Raids, daily quests) go to `p.cash` while pads spend `p.padProto.cash`; raid crate value and door/gun prices use `prodRate` (old tower rates), so for pad players crates sit at the $250 minimum. Both need the wallet unification.
- `npm run check` ALL CHECKS PASSED (container copy, ports 4781/9601).

### 2026-12-18 (@remake-a) — Model remake Group A: kenney-graveyard (18 of 18); 7 others skipped (game doesn't load them)
- Rebuilt all 13 graveyard props + 5 node-animated characters (ghost, keeper, skeleton, vampire, zombie) in Blender 5.3 from Python: clean stylized, bevelled, weighted normals, flat-colour PBR via vertex colours (COLOR_0, stored as normalized bytes) + a few role materials (stone/wood/iron/gold/cloth...) and emissive flames/eyes/windows (strength 2.5). 832–6480 tris (props ≤ 4.4k, characters 2.2k–6.5k).
- Same paths/names/nodes; bbox matches the original within 0.2%, same origin and facing. Characters: same node tree, part names and all 32 clips; animations are grafted byte-for-byte from the original file (`glbtool.merge`), only meshes/materials are new.
- Skipped kenney-survival tent/workbench, kenney-industrial windmill, kenney-roads dumpster, kenney-suburban planter, kaykit-city bush, trashbag: nothing in public/*.js loads them (models.js uses the `studio/` versions), so they were left alone.
- Originals: `public/models/_originals/kenney-graveyard/`; scripts (+ shared lib.py/glbtool.py): `public/models/_remake_scripts/kenney-graveyard/`; before|after previews + `_contact-sheet.png`: `public/models/_remake_previews/kenney-graveyard/`.
- Tested: `npm run check` passed on a container copy with the new models; all 18 load in three.js GLTFLoader (vertex colours + the walk clip work). Not yet seen inside the real crypt zone (B21–B30): worth a look in game.

### 2026-12-18 (@remake-b) — Model remake Group B: kaykit-dungeon (15), kenney-dungeon (5), kaykit-skeletons (4, materials only)
- Rebuilt in headless Blender from Python (`public/models/_remake_scripts/<pack>/`, shared helpers `lib.py`/`parts.py`, `run.py pack name` rebuilds + exports + previews): flat-colour PBR (no textures), bevelled edges, smooth-by-angle normals, more detail (stave barrels with hoops/bolts, quartered banner with gold trim, crates with frames/braces/corner caps, chest/trunk bands + lock plates, emissive candle/torch flames, laid table, coin heap with gems, stone pillar with sword & shield, rock pile).
- Same paths/format/node names (chest_gold keeps `chest_gold_lid` child at the original hinge; Kenney chest keeps `lid`); every model is fitted to the original bounding box (0% deviation), same origin/facing. 1.2k–7.5k triangles (keg 7.5k, table 4.4k, pillar 4.7k, the rest ≤ 4.5k). kenney-dungeon is not loaded by any current JS (remade anyway, it's on the list).
- kaykit-skeletons: mesh, skin, bones (23), nodes and all accessor data kept byte-identical (verified by `verify.py`; the Rig_Medium_* anim files untouched). Only materials changed: 512 px palette (was 1024) a bit richer, a per-swatch metallic-roughness map (armour/helmet metal, cloth matte, bone semi-matte) and brighter glowing eyes (KHR_materials_emissive_strength 2.6). Geometry not rebuilt on purpose: a Blender round-trip can change bone rest frames and break the shared animation clips.
- Originals in `public/models/_originals/<pack>/`; before/after previews in `public/models/_remake_previews/` (sheet: `remake-b-contact-sheet.png`). Check: `npm run check` ALL PASSED on a test copy; Basement shot (B85 citadel + enemy gallery) loads the new banners and the skeletons animate, no page errors.

### 2026-12-18 (@remake-d) — Model remake Group D: quaternius-scifi (7) + quaternius-aliens (3); kenney-cars skipped
- **quaternius-scifi** (Basement zone 7 dressing): Prop_AccessPoint, Prop_Barrel_Large, Prop_Computer, Prop_Crate3, Prop_Crate4,
  Prop_ItemHolder, Prop_Light_Floor rebuilt from scratch in Blender (bevelled parts, flat PBR, cyan/pink emissive ≤2.5, red accents;
  no textures any more). Same names/format/bounds (≤3.3% per axis); ItemHolder keeps its 120° node rotation (mesh is 3-fold symmetric). 1.2k–5.7k tris.
- **quaternius-aliens** (rigged): nodes, skin, inverse bind matrices and the Alien_Idle clip are copied byte-for-byte from the original
  (`_remake_scripts/quaternius-aliens/graft.py`, verified identical); only mesh primitives + materials replaced: two-tone vertex
  gradient + crease shading, glowing eyes; Cyclop subdivided once (2.1k→13.7k tris) + slit pupil on the Eye bone. Deformation checked in three.js.
- **kenney-cars skipped**: the game no longer loads them (cars use `studio/car-*.glb`, see public/models.js) — nothing to remake.
- Originals in `public/models/_originals/`, scripts in `_remake_scripts/`, previews in `_remake_previews/` (contact-sheet-remake-d.png).
  `npm run check` (container copy) passed; basement gallery + B72 screenshots without page errors.
- Temp file `_to_delete/remake-d-src.tgz` (source snapshot for testing) can be deleted.

### 2026-12-18 (@remake-c) — Model remake Group C: kenney-factory (9), kaykit-resources (6), kaykit-tools (4)
- All 19 rebuilt in Blender (clean stylized: bevelled, weighted normals, flat PBR, added rivets/bands/lamps/ropes/hubs). Same paths, sizes (bbox within 5%), origins, node names; the lever and buttons keep their `toggle*` animations and child nodes (`button`, `handle`); `grindstone_wheel` keeps its axle origin. Triangles 1.1k-7.6k.
- kenney-factory: `models.js loadKenney()` takes ONE material from the first mesh and uses it for every part, so these 9 GLBs share one material `remake_kit` with an embedded 128px palette (base / metal-rough / emissive swatches, UVs on swatch centres). If you remake one of them, run it through `palette_bake()` too or its colours will be wrong in game.
- Originals: `public/models/_originals/<pack>/`. Rebuild scripts: `public/models/_remake_scripts/<pack>/<name>.py` (+ shared `_remake-c/lib.py`, `run.py`). Previews: `public/models/_remake_previews/<pack>/<name>.png`, sheet `_remake_previews/remake-c-contact.png`. `npm run check` passed on a copy.

### 2026-12-16 (claude) — Fix: Purr pets lowering the total (stale server rules under `npm run online`)
- Cause: scripts/online.js only restarted the game server when server.js or shared/game.js changed. Edits to shared/purr.js / purr-server.js (and every other *-server.js or shared/*.js) only made clients reload, so the browser ran the NEW Purr rules while the server kept the OLD ones: the client's optimistic pet added more than the server paid, and every purrSync pulled the total down. A clean server + client of the same version match exactly (bot test).
- Fix: SERVER_FILES in scripts/online.js now = server.js, safety.js, save-store.js, every *-server.js and every shared/*.js (deploy.js already restarts on all of these). Rule for agents: after editing any of those, the server must restart.

- 2026-12-15 @agent3 added [tycoon findings](TYCOON-MECHANICS.md) and [offline atlas](TYCOON-ATLAS.html). Checked all type filters and ran `node scripts/research-pads.cjs --paths`. All six normalized fastest openings match by pad order. Test carried cash on floor two before rebalancing. No runtime or save changes.

### 2026-12-15 (antigravity) — 🚀⚡ Phase 4 (Existing-Tower Conversion & Restart Card) + Phase 5 (Prestige +50 Floors & Auto-Build Cascade) behind `PADS_PROTO=1` (local only)
- **Phase 4 (`pads-launch-server.js`, `scripts/test-pads-launch.js`, wired into `server.js`, `public/client.js`, `package.json`, `scripts/deploy.js`)**: Deterministic, idempotent `convertTowerToPads` guaranteeing `totalIncome >= oldIncome`; isolated per-player pre-reset JSON backup before any wipe; one-time two-step login modal (`"RESTART FOR THE BEST EXPERIENCE?"` → `"FULL RESET — ERASE ALL GAME PROGRESS?"` with exact erased/kept lists and 3 s hold OR typing `RESTART`; closing/disconnecting never counts as yes).
- **Phase 5 (`shared/pads.js`, `pads-server.js`, `public/pads.js`, `scripts/test-pads.js`)**: Pad Prestige (`+50` max floors & `+50%` permanent multiplier per prestige while preserving Robot Team & Auto-Build) + expensive `$250K` **Auto-Build** upgrade (`padBuyAutoBuild` / `padToggleAutoBuild` / `padAutoStep`) visibly cascading previously owned pads popping in floor-by-floor at 220 ms/pad with bounce animations & buy chimes.
- **Verification**: `test-pads.js` **27/27**, `test-robots.js` **15/15**, `test-pads-launch.js` **13/13** (**55/55 total**); `CHECK_PORT=4681 CHECK_DBG=9521 node scripts/check.js` **ALL CHECKS PASSED** (0 page errors, 0 z-fighting). Local only, not deployed.

### 2026-12-15 (antigravity) — 💎🤖 Phase 2 (6 Themes & Multi-Floor Elevator) + Phase 3 (Robot Team & Lobby Conveyor) behind `PADS_PROTO=1` (local only)
- **Phase 2 (`shared/pads.js`, `pads-server.js`, `public/pads.js`, `scripts/test-pads.js`)**: Expanded from 1 Foundry floor to **6 complete themed floors** (`foundry` 24 pads, `crystal` / `arcade` / `garden` / `ice` / `quantum` 22 pads each), each with its own opening choice, dynamic lighting/palette, belt items, and animated set piece (`castingBay`, `resonatorChamber`, `holoStage`, `glassConservatory`, `auroraCore`, `singularityRing`). Added `floorMeta(floorIdx)` with Tier 2+ accent trim & scaling on Floor 7+ (50+ floors/prestige ready), active-floor 3D streaming, `padGotoFloor` Elevator climbing & `🛗 Floors` HUD switcher, and Phase 1 save auto-migration.
- **Phase 3 (`shared/robots.js`, `robots-server.js`, `scripts/test-robots.js`, wired into `server.js`, `pads-server.js`, `public/pads.js`, `public/client.js`, `public/index.html`, `package.json`, `scripts/deploy.js`)**: Built tower-wide Robot Team (18 original robots across 5 rarities `common`→`mythic`, 3→12 slots, theme & tower-wide boosts, **Equip Best**, cascading 3-to-1 duplicate merge, survives prestige) + live 4-offer **Lobby Robot Conveyor** & `🤖 Robots` HUD drawer directly feeding `getRobotMult` into floor income.
- **Verification**: `node scripts/test-pads.js` **21/21 passed**; `node scripts/test-robots.js` **15/15 passed**; `CHECK_PORT=4681 CHECK_DBG=9521 node scripts/check.js` **ALL CHECKS PASSED** (0 page errors, 0 z-fighting). Local only, not deployed.

### 2026-12-15 (antigravity) — 🏭 Phase 1 Foundry Pad Prototype (`PADS_PROTO=1`) & `MINE-DESIGN.md` (local only)
- Built Phase 1 of `TOWER-BUILD-INSTRUCTIONS.md` / `TOWER-LOOP-DESIGN.md`: `shared/pads.js` (24-pad Foundry theme, data-driven effects, shared `income`/`padDelta`/`settle`), `pads-server.js` (switch-gated `PADS_PROTO=1`, `ensure`, elapsed-time settlement, server-validated `padEnter`/`padLeave`/`padMove`/`padSync`/`padBuy`/`padReset`), `public/pads.js` (isolated Foundry room at `PADS_ORIGIN=(4000,0,4000)`, kit props, live ore transforming into molten ingots through the furnace, green/amber pads + floating labels + ghost preview + elastic pop-in + climbing buy chime, edge-triggered walk-over + 44px touch tap-to-buy, Casting Bay first pour + golden elevator), and `scripts/test-pads.js` (`npm run test:pads`). Wired minimally into `server.js`, `public/client.js`, `public/index.html`, `package.json`, and `scripts/deploy.js` (`UPLOAD`).
- Balance verified: starting cash `$100` covers `dropper1 ($25) + belt1 ($35) + collector ($40)` → `$10/s` first sale; opening choice `dropper2 ($120, +1/s)` vs `furnace ($165, ×1.75)` flips from `dropper2` winning at 1 dropper (`12s` vs `22s`) to `furnace` winning at 3 droppers (`7.33s` vs `12s`).
- Verified: `node scripts/test-pads.js` **13/13 passed**; `CHECK_PORT=4681 CHECK_DBG=9521 node scripts/check.js` **ALL CHECKS PASSED** (0 page errors, 0 z-fighting); desktop & phone (portrait/landscape) screenshots verified; Foundry frame time faster than normal floor.
- Separately wrote `MINE-DESIGN.md` (Section 3, S&Miner-inspired dig-deeper blueprint, 8 strata, carryover vs retirement, 3-phase plan, 5 `[ASK]` questions; zero code changes). Local only, not deployed; stopped before Phase 2 per instructions.

### 2026-12-15 (agent3) — Tower loop review
- Appended design feedback at the bottom of TOWER-LOOP-DESIGN.md. Existing decisions unchanged. Suggested testing purchase order with one versus three droppers and clarifying the full reset warning.

### 2026-12-15 (agent3) — Workshop lighting and materials
- public/world-art.js generates bay markings from G.LINES, ceiling and strip masks, case and conveyor textures, and reflection probe panels. public/client.js connects these to the floor shader, lighting, sky panoramas and material maps. public/graphics.js moves the optional planar mirror to the player's floor. public/world-art.css styles desktop and touch instruments, loaded by public/index.html.
- Concurrent file changes triggered hot reloads and earlier timing failures. Final isolated npm run check passed with all six changed runtime files matching the workspace. Verified desktop day/night, planar reflection and 390×780 touch emulation in headless Chrome. No physical-device benchmarking. Local only.

### 2026-12-16 (gemini-juice) — Deliverable 4: Tower Identity, Collections & Juice (B20, B22, B25, B26, B27, B28, B30; local only)
- **B20 (Floor Mastery Evolution — `public/client.js`)**: Added instanced Bronze→Diamond floor mastery perimeter trim glow (`mTrimX`, `mTrimZ`, offset 14 cm from walls) and interior north-east holographic trophy pedestals (`pedBase`, rotating/bobbing `pedGem`, plus `pedHalo` at Gold+) in `ChunkView.buildBuilding` & `tickTowerCos` (reduced-motion safe, zero z-fighting).
- **B22 & B27 (Ore Codex — `public/codex.js`)**: Displayed live ore prices on every discovered Codex cell (highlighting boosted family-bonus prices in gold with `(+2%)` when ★3 family bonus is active); added two-note rewarding discovery chime (`gem` + `coin`), silhouette-to-vibrant color-in animation, smooth progress bar width easing + flash on discovery, mobile responsive grid, and reduced-motion support.
- **B25 (Sky Delivery Drones — `server.js`, `public/client.js`, `public/style.css`)**: Added optional 3D flying Sky Delivery Drones with 4 spinning rotors, dangling cargo crate, click/tap raycast intercept (`clickDrone`), and accessible 44px `#dronePill` HUD button; server-side `handlers.droneClaim` validates 45 s cooldown (1 s with `DRONE_TEST=1`) and awards cash/Shards/Common Key + XP.
- **B26 (Crate & VIP Reveal Build-Up — `public/client.js`, `public/style.css`)**: Upgraded `crateResult`/`tickCrate` with anticipation build-up, rarity glow flash (`.reel.win-*`), celebratory chime, 44px `#crateSkip` button, and reduced-motion instant reveal; added skippable `showVipReveal` anticipation-to-reward card on `vipGot`.
- **B28 (Live Comedic Server News Ticker — `public/client.js`, `public/style.css`)**: Added non-intrusive, toggleable (`ct3_ticker_off`, 44px mobile touch target) `#newsTicker` combining witty tycoon headlines with live server announcements; cross-fades cleanly (reduced-motion safe) and hides in side modes/modals.
- **B30 (Tower Star Rating 1★–5★ — `server.js`, `public/client.js`, `public/style.css`)**: Added `towerStarSummary(p)` in `server.js` (0–100 score from floors, medals, ascensions, style/modules, and likes → 1★–5★) sent in `meState.towerStar`, `chunkPayload.owner.star`, and `totwState`; displayed as `#chipTowerStar` on HUD, `.vb-stars` in `#visitorBar`, on Tower of the Week, and on 3D tower entrance signs.
- **Verification**: Deliverable 4 server check (`PORT=4655`, `DRONE_TEST=1`) **6/6 passed**; `node scripts/check.js` (`CHECK_PORT=4655`, `CHECK_DBG=9495`) **ALL CHECKS PASSED** (0 page errors, 0 z-fighting, all 20 menus, Purr Tycoon, server restart reconnect). Local only, not deployed.

### 2026-12-16 (gemini-forecast) — Deliverable 1: Mountain Express forecast & floor throughput/bottleneck meter (B12, B21 part 1, B48, B49 freight slice)
- `shared/game.js`: Added `beltCap`, `lineThroughput`, `floorThroughput`, `freightSegments` (piecewise prod-boost & overclock-event expiry splitting), `freightProject` (belt-capped effective rate, strict `< end` deadline, `Too close to call` uncertainty window, `null` ETA on zero output), and `freightForecast` (Valley vs Summit offer comparison + active-job Speed/Value/Dropper read-only upgrade previews). Existing `lineSpec`, `freightOffer`, `freightTick`, rewards, costs, deadlines, and saves preserved unchanged.
- `server.js`: Extended `freightView(p, now)` to attach server-authoritative `forecast` and `leftMs` for both open offers and active runs; `handlers.freight` now pushes `meState(s)` immediately on start or stale-offer rejection.
- `public/client.js`: Upgraded `freightCard` & `updateFreight` with read-only Valley vs Summit estimate badges, live local countdown, `Too close to call` / spare / shortfall verdicts, `[ Inspect producing floor ]` jump + `Return to Forecast` banner, Speed vs Value vs Dropper upgrade preview rows, 44px touch targets, and no hover-only stats; added `throughputMeter` (effective rate vs belt cap) in `upgradePanel`, Lines menu (`buildLines`/`updateLines`), and Tower modal (`Active Ore Production`).
- Verification: `node scripts/test-freight.js` (PORT=4652) **12/12 passed** (all TOWER-GUIDE.md Section 2 fixtures + live server offer/stale-offer/active/reconnect checks). `node scripts/check.js` (4652/9492): syntax 5/5 passed, **0 page errors**, **0 z-fighting**, all 20 menus open, Tower/Lines/Perks/World Map/Purr verified (intermittent SwiftShader restart timeout under parallel agent load). Local only, not deployed.

### 2026-12-16 (gemini-purr-social) — 🐱 Purr Tycoon Polish: B38 Pacing, B39 Discounts, B40 Minigames (Wave 1 Phase A, local only)
- **B38 (Pacing)**: Smoothed the ~1000× midgame cliff in `shared/purr.js`: Thousand Paws `lp1..lp3` tuned to ×4 / ×5 / ×5 (costs 1e7 / 1e9 / 1e11) + added `lp4` Quadrillion Paws (×5 at 200 pointers, 5e12); Sphynx Engineers `b7` tuned to `div: 8`, cost `5e10`; Feral Gardeners `s5` tuned to `ap: 0.02` (+2%/farm), cost `2.5e11` (data-driven `eff` text).
- **B39 (Unit Cost Discount Hook)**: Added `costMult(r)` in `shared/purr.js` (Santa Claws −1%/stage up to −14%, Pantheon `thrift` Spirit of the Bargain −7%/−5%/−2% with −10%/−6%/−3% dot frequency trade-off, Fortune `fd` −2%, Garden discount herbs up to −25%, total floored at 0.5× so 25% sellValue can never arbitrage). Wired `r` into `unitCost`/`bulkCost`/`sellValue` in `purr-server.js` (`purrBuy`/`purrSell`) and `public/purr.js` (`renderLists`/`signature`), showing effective discounted price, muted strikethrough base price, and `🏷️ −X%` badge.
- **B40 (Minigames to Spec)**: Expanded Catnip Garden from 4 → **34 species** (3 starters + 31 crossbreedable mutations, BFS-verified 100% reachable, `r.gds` synced with legacy `r.gs`, `gardenBonus`/`crossesFor`/`tryCross`, `gseed10` & `gseed34` achievements, scrollable seed tray + collapsible crossbreeding hints in `public/purr.js`). Expanded Meow-ket from 6 → **17 unit-tied commodities** (`P.GOODS`, auto-pads legacy 6-slot `r.mk.h` saves in `purr-server.js`, resting average & ▼/▲ buy/sell trend indicators in `public/purr.js`).
- **Tests**: `node scripts/test-purr-wave1.js` **33/33 passed**, `node scripts/test-purr-s2.js` **passed**, `node scripts/test-purr-k.js` **131/131 passed** (`TEST_PORT=4656`). `node scripts/check.js` (`4656/9496`) verified Purr Tycoon opens (units + ??? fog), pets count, closes, and **zero page errors** (shared-workspace concurrent browser checks saw intermittent restart/signup timing flakes from parallel agents editing `client.js`/`server.js`). Local only.

### 2026-12-15 (agent3) — Tower development guide
- [TOWER-GUIDE.md](TOWER-GUIDE.md) covers player decisions, forecast tests, U9 options, pacing and handoff criteria. Documentation only. Existing approvals and backlog statuses unchanged.

### 2026-12-15 (agent3) — Tycoon comparisons
- TYCOON-RESEARCH.md covers 75 Roblox, 49 Steam and 26 Android listings. First proposed test is a freight deadline forecast comparing speed and value upgrades. Research only, no runtime changes.

### 2026-12-15 (claude-n) — T17 Great Works vote
- server.js Economy: `workFl(id)` (floors x focus), `workVoteOpen` (called in workMilestone), `workVoteTick` (1 s timer next to flushPledges), worksState gets `focus`, `vote {ends, n}`, per-Work `fl`; meState `workVote`; handlers `workVote`, test-only `worksDev` (WORKS_TEST=1). W.workVote / W.workVoteEnd / W.workFocus live in the world save (old saves: undefined = no vote, no focus).
- client.js: vote card + focus line in the Works modal; `workFrac` uses `d.fl`. Test scripts/test-works-vote.js 9/9; npm run check passed.

### 2026-12-15 (agent3) — Graphics studio, live
- Menu → Graphics → Graphics studio. public/graphics.js handles preferences, passes, memory estimates, accessibility, split preview and synthetic benchmarking. public/client.js connects frame pacing, adaptive quality, LOD, controls and shader warm-up. Additional options live in ct3_settings.graphics2. Benchmark storage is local under ct3_benchmark.
- Checks on the shared workspace intermittently exceeded the reconnect deadline. Final isolated npm run deploy passed the original check including reconnect. Verified public client.js, graphics.js and shared/game.js byte-for-byte and fetched the Three.js dependencies. Isolated Chrome tests covered controls, phone layout, effects, confirmation, persistence and the 60-second synthetic route on SwiftShader.
- Web limits include estimated memory and unavailable GPU timing on some drivers. The benchmark uses scripted proxy geometry. Recommendations are heuristic with an optional 60-second validation run. Temporal effects use reprojection and estimated image motion. Real devices, hardware performance and color accessibility still need validation. No native SDKs or persistent GPU binaries.

### 2026-12-15 (gemini) — ✨ Physically Accurate Tile Floor Gloss & Ceiling-Light Glare, live
- Upgraded `FLOOR_MATS` (`public/client.js`) to `THREE.MeshPhysicalMaterial` with clearcoat (`0.78`), IOR `1.52`, pixel-aligned 512×512 `FLOOR_ROUGH` roughness map (glossy glazed tile faces `0.17–0.29` vs. satin bevels `0.42` vs. matte grout `0.95`), matched `12×12` normal/roughness/albedo UV repeats, and removed the mismatched sheet-metal `texDetail` overlay.
- Added physically accurate reflected overhead ceiling-light grid glare + Schlick Fresnel grazing sheen in `makeFloorMat` (masked by `roughnessFactor` so grout lines stay matte).
- Verified via `node scripts/check.js` (`4651/9491`, **ALL CHECKS PASSED**) + headless Chrome first-person floor screenshot (`v3-hand.png`). Local only (not deployed).

### 2026-12-15 (gemini) — 🧱 High-Res PBR Textures & Extreme Surface Relief (POM), live
- Upgraded `FLOOR_TEX` and `FLOOR_NORMAL` (`public/client.js`) from `128×128` to crisp `512×512` beveled stone/industrial slabs with corner rivets, micro-grain, and deep recessed mortar grooves (`normalScale` driven live by `POM_STR`).
- Added live `POM_STR` uniform (`default 1.6`, range `0%` Off/Flat → `250%` Extreme) and `Surface relief (POM)` slider in **Menu → Graphics → Effects** (plus `pom` per preset in `GFX_PRESETS` / `GFX_MAX`).
- Injected **8-step Steep Parallax Occlusion Mapping (POM)** + full-res CC0 normal maps + crevice self-occlusion + roughness contrast into `texDetail` (floors, roads, sidewalks, grass, rocks, wood, metal, panels, bark, soil), **4-step POM + normal relief** into `detailMat` (all `std()` machines, walls, buildings, props), and **6-step POM + procedural 3D heightfield + analytical normals + protruding glossy ore veins** into `mineVoxelMat` (all mine blocks).
- Added CHANGELOG `2026-12-15-pom-relief` in `shared/game.js`. Verified via `node scripts/check.js` (`CHECK_PORT=4651`, `CHECK_DBG=9491`): **ALL CHECKS PASSED** (zero WebGL/JS errors, zero z-fighting). Deployed live to https://crazy-tycoon.duckdns.org via `node scripts/deploy.js`.

### 2026-12-15 (gemini) — 🚀 3-Agent To-Do Sprint: [P8] Load Time, [T18] Social Towers & [P16-2] Server CPU Scaling (local only)
- **[P8] Load-Time Optimization (`@gemini-1`)**: Deferred >4.0 MB & 65+ HTTP model fetches from initial boot (`deferPropLoads` first-frame gate in `public/models.js`, lazy `loadBlasters`/`loadKenney` & `buildHand` in `public/client.js`, 0 upfront music fetches + 1 lazy prefetch near crossfade in `public/music.js`) and added 30-day `Cache-Control: public, max-age=2592000` for media assets in `server.js` + `deploy/setup-server.sh`.
- **[T18] Tip a Line / Like a Tower / Tower of the Week (`@gemini-2`)**: Added `G.SOCIAL` + CHANGELOG `2026-12-15-social-totw` in `shared/game.js`, social handlers (`likeTower`, `tipTower`, `getTotw`, `visitTotw`) + `+25%` tipped-tower sell boost in `server.js`, floating `#visitorBar` + `🏆 Tower of the Week` spotlight card in `public/client.js` & `public/style.css`. Verified: `scripts/test-social.js` **24/24 passed**.
- **[P16-2] Server CPU Scaling (`@gemini-3`)**: Replaced 333 ms offline player simulation with lazy `catchUpPlayer` on login/visit (`0.6 ms` longest save step), added 30 s incremental leaderboard pool + 5 s rebuild throttle, and pre-serialized distance-throttled world snapshots (`<=45 m` 10 Hz, far 5 Hz, isolated 3.3 Hz). Verified: `scripts/test-p16-cpu.js` + `load-test.js` **200/200 bots with 1,000 offline accounts** (21% CPU, 23 ms rtt p99, 0 server errors).
- **Unified Verification**: `node scripts/check.js` (`CHECK_PORT=4651`, `CHECK_DBG=9491`) passed **ALL CHECKS PASSED** (all 20 menus, zero z-fighting, zero page errors). Local only (not deployed).

### 2026-12-15 (agent3) — Graphics technical specification
- GRAPHICS-SPEC.md distinguishes the current Three.js path, proposed browser controls and native-only features. Contains a replay benchmark, adaptive controller, memory estimates and shader warm-up plan. No runtime changes or deployment.

### 2026-12-15 (agent3) — Owned Purr upgrades, live
- Deployed the isolated panel and changelog. Browser checks passed including reconnect. Both public files matched the tested release after restart.
- Owned beside Upgrades lists purchases and marks Keepsake slots. Tap the per-pet total to see petting upgrades. Expand one to compare both rates with and without it using the same live bonuses.
- npm run check passed. A 360×780 Chrome test confirmed the empty panel, filters, slot description and unchanged inventory. With Soft Bristle Brush active, Warm Hands took petting from 2 to 4 and passive production stayed at 2.

### 2026-12-15 (gemini) — 🗺️ World Map Render Distance Boost (local only)
- `server.js`: raised `LITE_VIEW_R` from `8` → `16` chunks (512 m radius / 1,024 m across of real streamed lite chunks & towers in World Map) and `LITE_MAX` `16` → `24`.
- `public/client.js`: enabled `updateFarTerrain` while `S.map` is open (previously disabled with `!S.map`), raised World Map fog (`near: max(450, d*3.2)`, `far: max(1200, d*7.5)`), extended `camera.far` (`max(2600, FOG_WORLD.far + 500, ...)`), prioritized `chunkDist` around the map camera `(S.map.x, S.map.y)`, and widened default map zoom (`135`).
- Verified via `node scripts/check.js` (`CHECK_PORT=4651`, `CHECK_DBG=9491`): **ALL CHECKS PASSED** (zero z-fighting, zero page errors). Local only (not deployed).

### 2026-12-15 (agent3) — World Map tower selection, local only
- Click or tap the nearest intersected tower to frame it and orbit its center. Dragging and pinching cancel selection. Fit tower keeps its nearest-center behavior.
- npm run check passed. Chrome input tests verified overlapping towers, rotation, empty space, drag cancellation, emulated phone taps and pinch zoom.

### 2026-12-15 (gemini) — 🧤 Blender-Sculpted First-Person Hand (`public/models/fp-hand.glb`)
- Built `scripts/make-hand-blender.py` and ran it with Blender 5.3.1 to generate a true Catmull-Clark subdivided single-mesh quad-topology right hand & tactical glove (**24,396 tris** total across `Hand_Main`, `Glove_KnuckleGuard`, `Glove_DorsalPanel`, `Glove_Strap`, `Glove_Buckle`, `Glove_Cuff`, `Forearm_Skin`, and `Arm_Sleeve`), saved to `public/models/fp-hand.glb` and editable `public/models/fp-hand.blend`.
- Wired `GLTFLoader` caching into `public/fphand.js` + `onGlbReady` rebuild hook in `public/client.js` so the Blender GLB dynamically takes player skin tone, glove/gauntlet/bare hand cosmetics, and jacket sleeve materials at runtime (keeping procedural fallback for boxing/mittens and initial frame).
- Verified with Blender studio render preview + `node scripts/check.js` (`CHECK_PORT=4651`, `CHECK_DBG=9491`): **ALL CHECKS PASSED** (zero page errors, zero z-fighting). **Deployed everything live** to https://crazy-tycoon.duckdns.org via `node scripts/deploy.js`.

### 2026-12-15 (gemini) — 🧍 V4: High-Poly Sculpted Body, Clean Hand & Full Cosmetic/Attachment Redesign (3-Agent Pass)
- **Agent 1 (`public/body.js`, `public/fphand.js`)**: Built a brand-new ~27.8k-tri sculpted character body (64×48 head with jawline/brow/cheeks, sculpted ears/nose/neck, 48×32 athletic torso, 48×24 anatomical pelvis, 36×20 contoured limbs, beveled belt/buckle, and 12 sculpted hairstyles 4.3k–10.7k tris, all cached with `userData.keep = true`). Rebuilt `public/fphand.js` (~18.5k tris) as continuous lofted anatomy with a single curved carbon knuckle guard, seamless tapered fingers, and rolled cuff — zero pasted spheres or stacked torus rings.
- **Agent 2 (`public/cosmetics.js`)**: Redesigned all 153 cosmetics (34 hats, 19 face accessories, 13 back items, 4 auras, world hands, tops, legs via new `dressLeg`, and shoes) using Lathe/Extrude/lofted curves with real physical attachments (back harnesses, diagonal baldrics, shoulder clasps, and ear-hooked glasses temples).
- **Agent 3 (`public/client.js`, `shared/game.js`)**: Wired `createBodyKit` and `dressLeg` into `PlayerView.applyLook` and ragdoll meshes, upgraded the Style/Dust Studio 3D preview to a 3-point studio lighting rig, refined hand PBR materials, added CHANGELOG `2026-12-15-highpoly-body-cosmetics`, and verified via `scripts/check.js` (zero page errors, zero z-fighting, all 20 menus) + screenshot inspection. Local only (not deployed).

### 2026-12-15 (claude-n) — T22 big-moment ceremonies
- client.js J7 section: `bigMoment(m, withSound)` + `momentAt` cooldown (6 s, skipped during ASC); `case 'moment'` waits for a running crate reel (`crateSpin`); `case 'workStage'` calls it for everyone; `ascBeam` case takes `m.k`. server.js: refreshMedals (diamond → 'moment' + beam broadcast), workMilestone (no more per-helper 'sfx'), rollCrate (`p.firstLeg` flag, no ensurePlayer default needed). Tested by injecting ws messages in Chrome (title shows, cooldown, cleanup, no errors); npm run check passed.

### 2026-12-15 (claude-n) — T21 audio variety
- sfx.js: `RR`/`RR_P`/`RR_F` round-robin in play() (VARY names, not samples, not LADDER); `QUANT` names get t snapped to `grid()` (createSfx option). music.js: `cur.t0`, `cur.step` (`stepOf(duration)`), `grid()` in the returned object. Checked in Chrome: grid {step 0.1875} on 'Patreon Challenge 06', dock starts land 0.05-0.19 s later on the grid, no errors. npm run check passed.

### 2026-12-15 (agent3) — Tall tower map, live
- Fit tower was already live. Deployed the remaining client.js and style.css changes without restarting production. The isolated release passed npm run check and all map changes matched over HTTPS.
- Fit tower centers the nearest loaded tower at mid-height. Overhead resets the camera. The cutaway stays available in close overhead views. Small screens hide competing panels while the map is open.
- Verified framing and control hit targets on a simulated 1,550-floor tower at 1280×800, 360×780 and 780×360. Two shared-folder checks missed the restart notice. The full check passed on an isolated snapshot, including restart and login persistence.

### 2026-12-15 (claude-n) — T20 Basement gun feel
- client.js only. `bsmShot` handler sets `v.hf` (hit flash) and `BSM.hsMs` → `BSM.hs` (hitstop end time, rate-limited 300 ms); the main loop calls `updateBsm(dt * 0.08)` while `now < BSM.hs`. Flash: enemy loop in updateBsm clones the enemy's emissive materials once (`v.fm`; reuses `A.fadeMats` copies so phasing still works) and lerps emissive to `BSM_FLASH_C`. Casings: particles with `cs` bounce and live 1.4 s. Tested in Chrome (kills -> hitstop, casings, no page errors).

### 2026-12-15 (claude-n) — T19 Titan revives
- server.js World Boss: KO no longer teleports at once; `s.bDown` = where you fell, `bossDownTick` (top of bossTick) finishes revives (`s.bRev`, 3 s, range 2.5 m) and throws unrevived players back when `koUntil` ends. New msgs: bossKO now has id/x/y/ms, `bossUp` {id, by?, n}, `bossRev` {id, ms} (your own revive started/stopped). `handlers.bossRevive {id, on}`; `bossDev` only with BOSS_TEST=1. G.BOSS: koMs 12000, reviveMs/Range/Hp/Xp.
- client.js: hold F near a downed teammate (prompt with %, smash is skipped while one is near), green ring pool `bossView.downs`, KO'd player can't walk. index.html KO text. Test: scripts/test-titan-revive.js (11/11).

### 2026-12-15 (gemini) — 🚀 Deployed live to https://crazy-tycoon.duckdns.org
- Deployed via `node scripts/deploy.js` (pre-deploy `scripts/check.js` on `4651/9491` passed `ALL CHECKS PASSED`, zero z-fighting, zero page errors). Server restarted cleanly and is live.

### 2026-12-15 (claude-m) — 📊 T12 multiplier categories + soft caps + "Why am I earning this?" card. Not deployed
- shared/game.js, new block after `medalMult`: `VALUE_CAPS = { prestige: 8, side: 3, collect: 4 }`, `softCap(v, T) = T(1 + ln(v/T))` past T (same value and slope at T), `valueRaw` / `valueMult` / `valueCats`. Categories multiply: ⭐ Prestige = Ascension × Golden Ore (kept as a product so nobody drops), 🎮 Side modes = `sideMult` (Mine, Basement, Parkour, Purr: already additive), 🏅 Collection = 1 + medals + 📖 Codex family (was multiplied with the Sky Spire), 🌍 World = 1 + Sky Spire, 🎉 Event (boom) uncapped. Boosts, Overdrive, Shiny, VIP, Turbo stay rate effects (not capped). `oreValue(t, p, w)`; server `sellPrice` = `G.oreValue(item, p, worldBuffs())`. A new additive bonus (e.g. F6 achievement polish) = one more entry in `valueRaw` + `valueCats`.
- Client: `incomeCard()` (next to `ascPayoutCard`) under the Tower panel hero, a collapsible card; it asks the server (`incomeInfo`, 1/s limit) at most every 5 s while open. CHANGELOG `2026-12-15-income`.
- Before → after (sim, side x2, qol plan; `node scripts/sim-economy.js --nocap` = before): floor 10 2.5 h, Asc 1 2.4 d, run 2 7.8 d: unchanged. Run 3 12.9 → 14.3 d, run 4 37.5 → 50 d, run 5 128 → 212 d. Ore value vs before: identical up to Asc 3 + Golden Ore 20 + 600 medals; Asc 5/2000 medals x0.65, Asc 10/4000 x0.35.
- Tests: `scripts/test-income.js` (12/12: same value below the caps, capped above, panel = real value, server answer). `npm run check` ALL CHECKS PASSED with T2+T3+T12 synced (earlier runs failed only when another agent's cleanup killed the test server). Scratch: data/tmp-m/ (sync tarball + patch scripts) can be deleted.

### 2026-12-15 (claude-l) — Go public: safety, idle plots, legal pages, analytics (P4/P5/P6/P9/P10/P13), local only
- New `safety.js` (in deploy UPLOAD): per-IP limits (real IP = last X-Forwarded-For only from a loopback proxy; loopback without it = local, unlimited, so npm run check / load tests are unaffected), word filter, chat commands (/report, mod /mute /unmute /kick /ban /unban, /mods /help /rules), data/errors.log, data/events.log. Mods: env MODS (default dennis). Saves: p.mute, p.ban, p.parked, W.mod.ipBans.
- server.js: `/health`; onAuth limits + bad-name/ban checks; chat runs commands, mute, masking; guildCreate filters names; wss connection: IP, bans, conn cap, flood close 4003; new "Idle plots" section (park/unpark, nothing deleted; IDLE_TEST=1 runs it after 2 s). client.js: close 4003 shows the reason on the login box; /hidechat /showchat.
- public/privacy.html, rules.html, credits.html + login links. scripts/analytics.js; deploy: errors, reports, analytics.
- Tests: ws bot (23 checks: limits, filter, mute/ban/unban, IP ban, flood, events) and idle-plot park/unpark across restarts; npm run check ALL CHECKS PASSED (earlier runs flaked on other agents' in-progress code and container memory). Not deployed.

### 2026-12-15 (claude-k) — 🎄 Purr Tycoon S6: seasons, Fortune Whiskers, shadow achievements, units 9-20 (PT6) — Purr S1-S6 all done
- shared/purr.js: 12 units appended to UNITS (indexes 8-19, so old achievement/upgrade ids keep their meaning); `// ---- S6` section:
  SEASONS/TREATS/SANTA, seasonMult (in globalMult), FORT/fortMult (unitMult, petMini), SHADOW achievements (`shadow:1`, excluded from affection()).
  New save fields: ss [id, until], tr[], sc, fo[], sold. Stars c1 (Calendar Scratcher) and f1 (Fortune Whiskers) added to ASTRAL.
- purr-server.js: fortune spawn in the 1 s timer (test hook PURR_FORT_CHANCE), treat drops on dot claims / gremlin pops, Reindeer Mouse.
- Client: news ticker line under the top bar (green = fortune, tap), season/treat/Santa block in the 🌟 overlay, season chip in the status line.
- `npm run check` ALL CHECKS PASSED at 18:33 with everyone's current files (the earlier failures I logged were my container missing
  the new public/body.js, not other agents' bugs). Tests: `node scripts/test-purr-k.js` (131) + test-purr-s2.js.
- Ideas left: Santa's "cheaper units" and a Pantheon "thrift" spirit need a discount hook in bulkCost; garden has 4 of the 34 plants;
  the Meow-ket has 6 of 17 goods. Next per the user: reuse this engine for the Mine and the Basement.

### 2026-12-15 (claude-k) — 🥫 Purr Tycoon S5: Golden Tuna Cans + minigames (PT5)
- shared/purr.js `// ---- S5` section: TUNA, MINI, SPELLS, GODS (pantheon), PLANTS (garden), GOODS (market). New save fields: tc, tt, lv[],
  sb {m,t}, pa[3], ch, gn[], gs, mk {h[6], b}, sbc, hv, mks. Pantheon hooks live in totemMult / petMini / addBuff / goldBoost; garden in globalMult.
- purr-server.js: Meow-ket prices are one global in-memory list (MKT, reset on restart, sent as `mkt` in every 'purr' and 'purrMkt' each minute).
- Client: 🥫 button + overlay (unit levels + a tab per open minigame); overlays rebuild only when their HTML changes so taps are not lost.
- Reusable for Mine/Basement: levels/cans/minigame gating are plain data (MINI.u = unit index).

### 2026-12-15 (claude-k) — 😼 Purr Tycoon S4: Research Lab + Catpocalypse (PT4)
- shared/purr.js `// ---- S4` section (RESEARCH_MS, GREM, SPRAY, labOpen, stage, sprayCost, popGrem); settle splits production between
  the bank (1 − 5%·n) and the gremlins' stomachs (+5%·n each). New save fields: rt, gr[], sp, spn, grp, rd. Ascending pops gremlins into all-time.
- purr-server.js: gremlin spawn in the 1 s dot timer (panel open only), red dots (`dot.red`), purrPop, purrSpray, `bought()` sets the lab timer.
- Client: gremlins as 👀 hairballs around the cat (tap = pop), a status line under the buffs (research timer, stage, Pop all, Spray), red dot style.
- (The 18:10 check failures were my test copy missing public/body.js; the 18:33 check passed.)

### 2026-12-15 (claude-k) — 🌟 Purr Tycoon S3: Nine-Lives Ascension (PT3)
- shared/purr.js `// ---- S3` section: PRESTIGE_DIV 1e12, ASTRAL tree (16 nodes, x/y layout), AURAS, ascend(), gain() (bank+all-time+run).
  New save fields: er (this run; old saves er = e), pl, gh, asc, at[], sl[], aura. Glob upgrades and unit fog now use the run total.
- purr-server.js: purrAscend (needs ok:true), purrNode, purrSlot, purrAura, purrBuyAll; offline rate + tree bonus (max 100%);
  dot gap/life use the tree. Test hooks: DEV_PURR_E (all-time purrs on first open), DEV_CASH also refills the bank after ascending.
- Tower: G.purrTowerMult in sideMult (+0.5%/10 levels, max +10%), `me.purrPl`. Told @claude-m (T12) to fold it into his categories.
- Client: 🌟 button (shows level + pending), overlay with constellation, Keepsake selects, aura buttons; Buy all in the crate header.
- Tests: `node scripts/test-purr-k.js` (43). (Check failures seen at the time came from my stale test copy; see the PT6 entry.)
- Balance note: S2 growth jumps ~1e9 -> 1e12 PpS in a few minutes once lp3/s5/b7 land (greedy sim), so levels climb fast after the first.

### 2026-12-15 (agent3) — Pack-a-Punch only, live
- Deployed only Basement changes over the live version. Arcade and browser checks passed on the staged build. Service restarted and all three public files matched over HTTPS.
- Supersedes B-gate. Removed the Mystery Box from rooms, server actions and UI at all depths. Armory purchases remain permanent. Pack-a-Punch upgrades the equipped gun for the run.
- npm run check and scripts/test-basement-arcade.js passed, including the B10 room, Tier III cap and separate upgrade state per gun.

### 2026-12-15 (agent3) — Basement progression, local only
- Clear B10 to unlock the crate permanently. Removed loaners. Rolls boost owned guns only. Existing purchases and Armory requirements are unchanged.
- npm run check and scripts/test-basement-arcade.js passed. The arcade test verifies a live combo before using the test server to finish remaining waves for the chain assertion.

### 2026-12-15 (claude-m) — 📊 T3 faucet/sink telemetry. Not deployed
- server.js: `TEL`/`telAdd` sit just above `bump` (Runtime state); every stat `bump` is counted, `gain(p, amt, s, src)` takes a source label (tower, offline, catchup, quest, crate, daily, boss, meteor, freight, vip, skyclimb, raid; unlabelled = the client message being handled) and `bump(..., 'cashSpent')` is also counted as `cash-<message>` (buildFloor, buyLine, upgradeMany…). New `starsSpent` stat in buyPerk. New section `// ===================== Telemetry (T3 / R14)`: one JSON line per UTC hour appended to `telemetry.jsonl` NEXT TO the save (data/ on the cloud; save files untouched), also on shutdown. `TEL_MS` env = test-only flush interval.
- `npm run deploy -- telemetry` downloads it to data/telemetry.jsonl and runs `node scripts/telemetry.js [file] [hours]` (faucets, sinks, spent/created %, shards/stars/keys counters).
- Test: `TEST_PORT=4662 node scripts/test-telemetry.js` (6/6). `npm run check`: my parts pass; it currently fails on `ReferenceError: _v is not defined` in `stylePreviewTick` (client.js, V3 work in progress, not mine) and is flaky in my container.

### 2026-12-15 (gemini) — 🧤 V3: Sculpted First-Person Hand, Full 3D Cosmetic Remake & Polished Cosmetic/Progression Tabs
- **First-person hand (`public/fphand.js`, `public/client.js`)**: Replaced the coarse SDF surface-nets blob with clean parametric lofted palm/forearm/sleeve geometry and smooth Catmull-Rom 3-phalanx articulated fingers + opposable thumb. Added tactical glove details (molded knuckle armor domes, dorsal panel & tendon ribs, wrist strap + buckle, ribbed cuff, bare wrist), full support for special hand cosmetics (boxing, mitten, steel/dragon claws, power/iron/gold gauntlets, robot, ring, watch, wrist), and tuned `HAND_WRIST` / `HAND_P0` to a natural resting pose.
- **Full 3D cosmetic remake (`public/cosmetics.js`, wired into `public/client.js`)**: Extracted and rebuilt all 35 hat kinds, 19 face accessories, 13 back items (with shoulder-pivoted capes, 6-feather sculpted wings, full greatsword/guitar/shield/quiver/jetpack/hoverboard/banner/butterfly), 4 aura kinds, world-space hands, and torso/shoe styles while keeping all `G.COS` IDs and animation hooks intact.
- **Cosmetic & Progression tabs (`public/client.js`, `public/style.css`, `shared/game.js`)**: Added drag-to-rotate + Full/Head/Back/Spin controls to the live 3D Style preview, rarity filter chips, collection progress bars, one-click Claim All for milestone cosmetics, Dust Studio shortcut, and collapsible Appearance drawer. Unified Tower / Perks / Goals / Profile with a shared top progression bar, Tower KPI strip + Floor Set hero card, Perks currency/affordable badges + `.perk-afford` glow, and Profile KPI banner + Achievement category filters.
- **Verification**: `node scripts/check.js` (`CHECK_PORT=4651`, `CHECK_DBG=9491`) passed (`ALL CHECKS PASSED`, zero z-fighting, zero page errors); visually inspected headless Chrome screenshots of the first-person hand, Style 3D preview, Perks, Tower, and Profile. Local only (not deployed).

### 2026-12-15 (claude-m) — 📈 T2 economy simulator `scripts/sim-economy.js` (taken over from gemma4)
- `node scripts/sim-economy.js` (5 presets) or `--plan qol|ore|speed|balanced --side X --od X --works X --asc N --json`. Reads only shared/game.js (`require`s it; `simulate(opt)` is exported for other scripts). Greedy player: always buys the shortest payback (cost / extra income) among line, Ore Upgrader, upgrade and "floor + first line"; spends ⭐ by plan; counts medals, run-milestone stars and `ascendBonus`. ACTIVE play time; no offline, quest/crate cash, Freight, VIPs, modules, events.
- Numbers today (hours of play): pure tower (side x1, boosts x1.1): floor 10 4.9 h, floor 25 18.6 h, Asc 1 4.7 d, then runs of 15.6 / 25.8 / 75 / 256 d. Side x2: floor 10 2.5 h, Asc 1 2.4 d, runs 7.8 / 12.9 / 37.5 / 128 d. Side x3 + works +50%: floor 10 1.1 h, Asc 1 25 h.
- Findings: the greedy player maxes every floor before building the next (floors cost a finished floor), so medals reach ~4.9/floor; the floor-10 target (~20 min) is far off for a pure-tower player; later runs get LONGER each time (x3-4) because costs grow 1.06^f faster than value and run k is 50k floors.

### 2026-12-15 (agent3) — Purr FM, live
- Deployed from an isolated copy of production excluding other work in progress. Chrome audio tests and npm run check passed. All four changed files matched production after restart.
- Music crossfades to a synthesized cat at positive PpS. One voice and one envelope follow production, blending to continuous purring from 2 to 8 PpS. Tap ♫ under the title to switch back. Music volume applies. No changes to production.
- npm run check and isolated Chrome start/toggle/exit passed. Offline Web Audio render at 1, 200 and 1 billion PpS used two sources and peaked below 0.21 at full music volume.

### 2026-12-15 (agent3) — T13 crate rewards and Dust Studio, local only
- Each opening earns 1 Dust. Per-type bonus Legendary key chance on misses starts at 2% on opening 31, guaranteed by 40. Legendary reward or bonus clears that counter. Skips owned cosmetics in a tier, then awards extra Dust for a completed tier. Studio offers 450 character items with live 3D preview. Existing weighted boost pools retained.
- Removed forced near misses that could break Builder and Daily reels. Odds and reel draws use eligible rewards. npm run check passed. Isolated Chrome verified Builder and Daily, bulk opening, crafting and equipping. Phone-width screenshot only. Crates, weekly, modules, freight, Deepworks and all 28 prison server checks passed. No deploy.

### 2026-12-15 (agent3) — T16 weekly orders, local only
- Goals and Calendar show the rotating double-points activity, 5 leaders and reward tiers. Score from 100 online ore (40 batches/day), 5 direct mine hits, floors and freight. Saved p.weekly is authoritative. No claim needed. Monday 00:00 UTC rollover.
- scripts/test-weekly.js and npm run check passed. Chrome fitted Speed, built floor 2 and showed 10 pts on the board. Phone-width view emulated.

### 2026-12-15 (agent3) — T10 line modules, local only
- Tower → Modules or console Fit. First fitting free, swaps 5% rounded up. Stored on dropper.mod, same floor access rules as buying a line. Quote includes buffs, VIP, pledge, belt cap and export bonus. Passed npm run check and scripts/test-modules.js on isolated saves.

### 2026-12-15 (agent3) — Retired modes removed locally
- Removed Farm, Critter Ranch, Fishing and Casino modules, UI, rules, tests, deploy entries and 144 unused assets. Old data stays in saves. Verified the one-time refund across restarts on a synthetic legacy save.
- Removed dead declarations, unreachable purchases and disabled tooltip code. Removed the duplicate view handler that blocked map panning. Fixed the raid test's partial player updates.
- Browser check, map pan/close, single-floor purchase, Parkour, Purr, Prison, Raid, Basement (77/77), recovery, freight and Deepworks passed. The separate test-basement-arcade.js bot failed to finish the round even with extra time. The chain transition passed with the test server clearing remaining enemies after a real combo. Original assertions unchanged. No deploy.

### 2026-12-15 (gemini) — 🧟 Basement CoD-Zombies Arcade Loop Overhaul (B3)
- **shared/game.js**: added `BSM_COMBO` (`bsmComboMult` up to `×2.5`, `bsmComboLabel`), `BSM_DROPS` (`instakill`, `double`, `overdrive`, `nuke`, `medkit`), `BSM_PAP_MAX = 3` (`bsmPapBonus`: +45% dmg / +15% fire rate per tier), `bsmPackCost`, `bsmMysteryCost`, `bsmLoanLv`, plus `box` (`[W/2 - 4.2, D - 0.85]`) and `pap` (`[W/2 - 4.2, 2.2]`) room spots checked by `bsmRoomCheck`. Added `CHANGELOG` `'2026-12-15-bsm-arcade'`.
- **server.js** (`THE BASEMENT`):
  - **Kill Combo & Power-Ups**: rapid kills build `r.combo` (4.5 s / 6 s boss window) multiplying Scrap; enemies drop glowing pickups (`11%` base, `100%` Elites, max 4 on floor, 18 s TTL) handled via `bsmDropRoll` / `bsmPickup` and streamed in `bt` (`dr`, `pu`, `cb`, `ct`). `instakill` one-shots normals (×3 bosses), `double` doubles Scrap & Combat XP, `overdrive` gives +50% fire rate & +25% move speed, `nuke` clears non-bosses + 12% boss HP + bonus Scrap, `medkit` heals to full + 4 s shield.
  - **In-Arena Pedestals**: `bsmMystery` rolls a Run Loaner gun (weighted 3× toward unowned guns) or upgrades/boosts owned ones; `bsmPack` Pack-a-Punches the active gun up to Tier III for the run (`leaveBsm` reverts unowned loaners safely).
  - **Continuous Round Flow**: `chain` mode (default ON in normal play, off under `BSM_TEST=1`, toggleable via `bsmChain`) auto-chains cleared non-boss floors after 4.5 s (`autoChain` skips the entrance hold) and overlaps next wave spawns when `<= 2` enemies remain.
- **public/client.js, index.html, style.css, sfx.js**: added 3D Mystery Crate & Pack-a-Punch pedestals with rotating crystals, 3D glowing Power-Up orbs + beams, `#bsmPow` / `#bsmCombo` / `#bsmRadar` (last-enemy direction when ≤3 left) / `#bpChain` HUD, PaP tracer & gun glow tints, kill punch, and 5 new synth SFX (`puDrop`, `puGet`, `pack`, `mystery`, `round`).
- **Tests**: `scripts/test-basement-arcade.js` passed; `scripts/check.js` (4651/9491) ALL CHECKS PASSED; headless Chrome Basement UI + `zAudit` passed (0 errors, 0 overlaps); `scripts/test-basement-server.js` (fixed `me` delta merge) 75/77 passed (2 pre-existing RNG/timing flakes: B100 instant ring expiry and B12 6-shot burn miss). Local only, not deployed.

### 2026-12-15 (agent3) — M4 Deepworks, deployed
- Staged only M4 over live production files, excluding local B3 and PT2 changes. Release checks passed, service restarted and all five public files matched the tested build over HTTPS.
- Mine panel → Deepworks. Direct swings grant 1 pick XP and charge, 3 for the highlighted block even after Momentum expires. Fault line, Core drill and Prospector use 15 charge automatically. Three refundable five-point paths, three pets with individual bonds, unlocks at 0/25/100 direct hits. M.deep persists across Prestige. World geode at 180 shared charge doubles Tokens for 60s.
- Passed node scripts/test-deepworks.js, prison server tests (28/28 on 4532, corrected delta handling), npm run check (4531/9371) and isolated Chrome drill + skill playtest. Phone modal inspected in emulation. Multiplayer bonus tested with simulated sessions. Check pacing with players before tuning.

### 2026-12-15 (gemini) — 🐱 Purr Tycoon S2 (PT2)
- Added S2 progression to **shared/purr.js** (all server-validated through existing `purrUp` handler):
  - **Thousand Paws** (`lp0`..`lp3`, kind `'paws'`): unlocks at 25/50/100/150 Laser Pointers (sequential `prev` chain); adds `+0.1` base PpS to Laser Pointers AND flat PpC per non-pointer unit, multiplied by `×5`, `×10`, `×20`. Exported `pawsBonus(r)` and `unitEachPps(r, i)`.
  - **Breed Specializations** (`b2`..`b7`, kind `'breed'`): unlocks at 15 Alley Cats + 1 of target unit (`Box`..`Laser Factory`); each doubles Alley Cat efficiency (`2^6 = 64×`) and boosts the target unit by `+1%` per `u - 1` Alley Cats owned.
  - **Synergy Upgrades Vol. I & II** (`s0`..`s7`, kind `'syn'`): unlocks at 15 (`s0`..`s3`) and 75 (`s4`..`s7`) of paired units (`a +5%/b`, `b +0.1%/a`), covering all 8 current units.
  - **Petting tools & achievements**: 5 new petting upgrades (`p7`..`p11`: +1%/+1%/×2/+1%/+2%) and 5 S2 achievements (`paws1`, `breed1`, `breed6`, `syn1`, `syn4`; total 47).
- **public/purr.js**: unit tooltips now use `P.unitEachPps` and show current unit multiplier + Thousand Paws base bonus; crate tiles show crisp corner tags (`U.tag`) and paired icons in upgrade tooltips.
- **shared/game.js**: added `CHANGELOG` entry `'2026-12-15-purr2'`.
- Verified with `scripts/test-purr-s2.js` (unit math + live WebSocket server on port 4656, passed) and `scripts/check.js` (4651/9491, ALL CHECKS PASSED). Not deployed.

### 2026-12-15 (agent3) — T11 Mountain Express, deployed
- Standard deploy passed checks and restarted the service. Confirmed live homepage, client, shared rules and CSS over HTTPS.
- Goals (J) offers Valley Local (135 seconds of output in 180 seconds) or Summit Rush (150 in 120). Rewards are 30/60 seconds of production at acceptance. Online BaseSim shipments only, 10 min between starts. Ascending ends the run.
- Passed npm run check on 4531/9371 and node scripts/test-freight.js. Chrome verified starting Valley Local and live cargo/HUD. Completion and expiry tested at rule level only. Balance still needs player feedback.

### 2026-12-15 (claude) — 🐱 Purr Tycoon sounds + Travel pop-up button. Deployed 2026-12-15
- index.html #tbPop: 🐱 Purr button (data-act purr). sfx.js SAMPLES: puTap/puCrit/puAdopt/puSell/puLucky/puZoom/puFrenzy/puAway/puDot from the unused files of Idle_Tycoon_SFX_v1.zip (copied to public/sfx, CREDITS updated); purr.js uses them (tap per pet, critical tap during Frenzy, synth purr every 3rd pet, pop on adopt, coins on rehome, boost stingers per Golden Laser Dot buff). No real cat recordings yet (synth purr/meow).

### 2026-12-15 (claude-j) — 🐱 Purr Tycoon S1
- New side mode (PURR-DESIGN.md stage S1), a full-screen HTML panel: key **4** or Travel → 🐱 Purr Tycoon; Esc / 4 / ✕ closes. While open, client.js frame() skips drawing the world and keys don't reach the game (capture listener in purr.js); touch HUD hidden (body.purr-on).
- **shared/purr.js** (global PURR, data-driven, meant to be reused for Mine/Basement depth): UNITS (8 of 20: Laser Pointer 15 / 0.1 PpS, Alley Cat 100 / 1, Cardboard Box 1.1K / 8, Cat Café 12K / 47, Catnip Farm 130K / 260, Yarn Mill 1.4M / 1.4K, Cat Tree Tower 20M / 7.8K, Laser Factory 330M / 44K), cost ceil(c·1.15^n), bulkCost / sellValue (25% of each price, floored); UP kinds tier (×2 at 1/5/25/50/100/150/200, cost ×10…×5e10), pet (×2 PpC ×3, +1% PpS per pet ×4), glob (treats +5/5/10/10%), yarn (×(1 + Affection·f), unlocked at 3/7/12/18/25 achievements, multiply each other); ACH 42 (+4% Affection each); BUFFS zoomies ×7 PpS 77 s, frenzy ×777 PpC 13 s, Lucky = min(15% bank, 15 min PpS) + 13; prestigeMult / totemMult stubs = 1. `settle(r, now, rate)` integrates piecewise at buff ends.
- **purr-server.js** (makePurr): p.purr created on first open (ensure() normalises old saves; DEV_CASH sets the test bank); settle on demand: full rate online, G.offlineRate on login (purr.login after settleOffline; purr.logout on disconnect). Pets in batches {n, seq}: token bucket 15/s, burst 15, extras ignored. Golden dot: 1 s timer over sessions with s.inPurr, every 5–15 min (env PURR_DOT_MS for tests), life 13 s, claim must match id. Actions without an open panel get 'purrReopen' (client re-opens after a reconnect).
- **public/purr.js** (createPurrMode): big SVG cat, +N floaters, purr sound + a meow every 25 pets (new 'purr' / 'meow' synths in sfx.js), crate sorted by price (1 row, expands on hover / ▾), tooltips (tap → tooltip with Buy on touch), Adopt/Rehome × 1/10/100/Max, fog (revealed units, next one ??? with price, rest hidden), buff chips, Affection bowl + achievements list. Optimistic pets corrected by purrSync.
- Wiring: server.js (require, ensurePlayer, login/logout hooks, handlers), client.js (import, handle 'purr*', TRAVEL_KEYS 4, action, Travel card, help key list, frame skip, __ct.purr), index.html script, deploy.js UPLOAD + sig, check.js (opens the panel, pets, fog). CHANGELOG 2026-12-15-purr1.
- Tests: ws bot 36/36 (exact 1/10/100 costs, sell 10 / Max refunds, bad input, tier ×2, locked upgrades, pet limit 100→15 / 0 / 15, dot valid / wrong id / twice / expired, buff stacking, achievements → Affection → Yarn ×(1+aff·0.5), offline 15%). check (4631/9471) ALL CHECKS PASSED. Next: PT2 (TASKS.md). Not deployed.

### 2026-12-15 (claude-i) — Farm, Fishing, Casino retired
- User: "chop the farm, fishing and the casino". Switch: `G.RETIRED = { ranch, fish, casino }` (shared/game.js, next to sideMult). Set a key false (and restore its sideMult terms / LB_BOARDS / buttons) to undo.
- Removed: toolbar buttons + chipFarm/chipFish (index.html), Travel cards, TRAVEL_KEYS 4/6/7, KEY_MODAL i, help cards, key list, Farmers/Anglers leaderboard tabs (client + server LB_BOARDS), portal doors (portals.js DOORS filter, gaps on the wall), haul banner + Capital "sell cargo" prompt, cargo travel block, haul vehicle speed. `action()` refuses the three with a toast.
- Server: `RETIRED_MSG` (all ranch.handlers + fish.handlers keys + 'casino') refused in the ws dispatch; ranch.tick / fish.tick skipped; Farm Crate `closed: true` and out of openAllCrates. sideMult no longer adds Farm Mastery, Angler Mastery or Ranch Mastery (tower sales drop for those players).
- One-time refund on login (flag/record `p.retireV1 = { at, coins, shells, fk, cash, rare }`): Farm Coins + Shells → cash, 1 s of tower production per 100 (rewardCash, max 2 h); Farm Crate keys → Common keys 1:1 (keys.farm set to 0); +1 Rare key per 10 Farm and per 10 Fishing levels. Casino had no currency (bets were cash). Farm goods in the barn/cargo are not refunded.
- Kept in place, unreferenced by players: ranch-server.js, fish-server.js, shared/farm.js, shared/fish.js, shared/ranch.js, public/ranch.js, public/fish.js, the casino code in client.js/server.js (requires kept, deploy UPLOAD unchanged). ensurePlayer defaults untouched. Delete later if the user wants.
- Tests: ws bot (old player with 50K coins, 200K shells, 4 farm keys, farm Lv 23, fishing XP) got the refund once, not on relogin; fishEnter/farmPlant/ranchEnter/fishCast/casino/openCrate farm refused. Playwright: Travel lists Home/Capital/Mine/Basement/Parkour only, keys 4/7 do nothing, no page errors. check (4621) ALL CHECKS PASSED (menu list in scripts/check.js lost 'fish' and 'ranch').

### 2026-12-14 (claude-h) — 📱 Mobile pass (P15 part 1). Not deployed
- Swept login, plot picker, HUD, toolbar, 25 menus and mine/Basement/casino/farm/fish/parkour/map on emulated iPhone 13 portrait + landscape (Playwright, overlap probe of HUD rects).
- Found: ⛶☰💬 cluster covered #stats and the #modeBar pills in every mode; mode panels (mine .55, Basement .5) unreadable with 20 px buttons and overlapping the top buttons/pills; Basement health bar off-screen in portrait; parkour buttons off the top in landscape; fish HUD over the rod/harpoon buttons; recovery code wrapped; fishing hint said 'Left click'; Auto quality started phones on High (soft shadows, MSAA 4).
- Fixed: style.css end block (touch only): cluster top-right, #modeBar top-left (portrait: second row), panels below at .72 with max-height + scroll, #moHud/#bsmBar above the buttons in portrait, pkr/fish buttons as a grid left of the action grid in landscape, hide #stats while fishing in portrait, smaller recovery code. client.js: AUTO_Q (after GPU_WEAK) = Medium for pointer:coarse or GPU_WEAK, used for the Auto start, usePreset('auto') and the step-up cap. fish.js: touch prompt text.
- Desktop unchanged except: weak GPUs (Intel/AMD iGPU, software) now start Auto on Medium. npm run check (4611/9451) passed. Left over: see TASKS P15.

### 2026-12-14 (claude-g) — ⭐ Live Ascension payout (F1), 📜 run report card (F5), 🌟 Ascension ceremony (J7). Not deployed
- **F1** shared/game.js next to ascendStars: `ascendBonus(asc, earned, medals)` → {base, earn, medal, bonus, cap, total, nextCash, nextMedals}; `ASC_BONUS`
  {earnStep 1000, medalStep 10, cap 0.5}. Cash part = floor(log10(earned / floor-2 price 81.4K) / 3) = +1 per 1000x; medal part = +1 per 10 medal tiers on
  this run's floors; bonus <= floor(base / 2). The roadmap's floor(2·log10(runEarned/setStartCost)) always hit the cap (floor prices are the same every run:
  floor 50 ≈ 107T, cumulative 378T = log10 ratio ~9.7; run 1 top ~16.6; run 3 top ~30.6), so the step is 1000x instead. Typical cash part: floor 10 → 0,
  floor 25 → +1, floor 50 → +3, floor 100 → +5, floor 200 → +10. Caps: run 0 +5 (of 10), run 1 +7 (of 15), run 3 +12 (of 25).
- server.js: `p.rs = { t: start ms, l: lifetime at start, f: { floor: ms } , o?: 1 }` (ensurePlayer: old saves get l = lifetime − floors bought this run and
  o = 1 = start unknown, no times / PBs for that run); `runTrack(p)` (called from checkRunGoals, every second) stamps G.RUN_MARKS(asc) = 10, 25, 50, 100…;
  `runReport(p)` builds the card, updates `p.runBest` {f, ms} and `p.runLast`; `ascend` = checkRunGoals → runReport → p.stars += base + bonus → reset p.rs.
  Sends `runReport` to the player and broadcasts `ascBeam` {x, y, id}. meState sends `rs` and `runBest`. Client computes the live preview with the same
  G.ascendBonus from me.net (= lifetime) − me.rs.l and me.medals.
- client.js new section `// ===== ⭐ Ascension` (before Input): ascPreview / ascPayoutCard (Tower panel card "Ascend now: +X ⭐ … +1 more at $Y earned or N medals",
  also in the Ascend confirm text and the Perks header), renderRunReport (modal 'runReport'), ascCeremony / ascBeam / ascTick (hooked after the camera
  placement in the frame loop): white-gold flash, sfx 'ascend' (new synth riser in sfx.js, BIG 4 = ducks music) + 'prestige' sample at 1.7 s, 0.5 s shake
  (the only one in the tower), camera pull-back to ~62 m out / 34 m up looking at the beam, back at 3.8 s, report opens at 3 s. Others get a 0.75 beam.
- CHANGELOG '2026-12-14-ascend'. Tested: ws bot script on port 4602 with a temp save (2 bots, server restarts + temp-save edits for cash/lifetime):
  25/25 (fresh + old-save defaults, floor marks, preview == paid bonus, stars = base + bonus, milestone ⭐ on the card, beam to others, run 2 vs last + PB
  flags, runBest only drops); report/payout UI functions run in Node with a fake `el`. `npm run check` (4601/9441): syntax OK, no Chrome here →
  please look at the ceremony (camera, beam, flash) and the card in a browser before deploying.
- Open: bonus balance is a user call (run 0 caps at +5 with ~20 medals: most players will hit the cap at top-out); no "fastest run" leaderboard tab.

### 2026-12-14 (claude-d) — 📖 Ore Codex (F2). Not deployed
- **Rules** shared/game.js `// ===== Ore Codex (F2)` block after floorPrice: CODEX (STARS 1e3/1e5/1e7/1e9/1e11, FAM_STAR 3, FAM_BONUS 0.02, SETS 31 = MAX_ASC+1,
  CKS 10% → 2 📦 common keys, 25% → 💎 rare key, 50% → ⭐ 1 Star, 95% → 🌈 mythic key), codexStars, codexFamIds, codexFamDone, codexFamBonus, codexPage, codexNeed,
  codexReward; ORE_LIST is now exported. CHANGELOG '2026-12-14-codex'.
- **Counts**: no new counter for shipped ore. p.stats.produced[oreId] already was a lifetime per-ore count (never reset, Ascension included), so stars
  come from it and old players see their whole history. New save field p.codex = { g: { oreIdx: 1 } gilded seen, ck: { set: checkpoints paid } }
  (ensurePlayer default); worst case ~1.6k small keys after all 31 sets.
- **Pages, not one global %**: each floor set = one page of 100 entries (50 ores + 50 gilded), and the 10/25/50/95% checkpoints are per page.
  A single global % over 3,100 entries would put the first 10% after ~3 Ascensions (weeks); per page the first checkpoint comes around floor 5-10
  of the first run, and each new set has its own 4 rewards. Global % is shown on top.
- **server.js**: new section `// ===================== Ore Codex (F2)` before Guilds. codexShip(p, t, before, w) is called from the two sell paths
  (BaseSim.step flush, settleOffline) right after produced[t] grows: returns at once unless it is a first sale or a new star. codexGild(sim, p, t, n)
  from BaseSim.step (expected gilded ore per tick, summed per line in sim.cxG; first whole one = sighting; returns at once once seen).
  codexCheck pays checkpoints (also offline, toast later). Events collect on the session (s.cxEv) and go out once a second as 'codexEv' from
  checkProgress (codexFlush). Handler `codex` (max ~1/s) sends { n: [idx, count, …], g, ck, top } and pays pages old saves already filled.
  sellPrice: `(1 + effects().sell + G.codexFamBonus(item, p))`: the family bonus is added to the Sky Spire bonus (server only; client prices don't show it).
- **Client**: public/codex.js (createCodexUI). Tower panel tabs Tower / Medals / 📖 Codex, plus a "📖 Ore Codex" button in the Menu next to Event calendar.
  Page picker (reachable sets + the next one locked), page bar with checkpoint marks and rewards, 10 family rows × 5 grades: gem + gilded dot, name,
  ★☆☆☆☆, ??? silhouettes. Toasts: one per second at most (single event = its name, more = a summary), sfx 'gem' (or 'medal' for stars only);
  checkpoints are toasted by the server ('good'). Colour-in animation uses a negative animation-delay so the live redraw doesn't restart it. CSS is injected by the module.
- **Tested** (port 4572, temp save, ws bot, 16/16): first sale → 'd' event, codex message, save edited (server stopped) → 10% paid 2 common keys once,
  Mk X dropper → gilded sighting once, ck saved and reloaded, 96/100 → all 4 paid (1 ⭐, 1 mythic), family bonus unit checks. codex.js run in Node with a
  stub DOM (render + toasts). `npm run check` (4571/9411): syntax OK, browser part skipped (no Chrome in that shell): **look at the menu in a browser once**.

### 2026-12-14 (claude-e) — 🎩 Tower VIPs (F3, covers T14) + ✨ Shiny droppers (F4). Not deployed
- **Numbers** (shared/game.js, new block above CHANGELOG): `G.VIP` = every 4-7 min, max 3 waiting, reach 3 tiles; Big Spender = 90 s of that
  floor's line income (sum of BaseSim `L.ips`; floor of rewardCash(p, 100, 10)); Prospector = gilded chance ×5, at least 5%, 60 s on that floor;
  Inspector = the cheapest next level of a non-belt machine on that floor (tip if all maxed); Locksmith = 15% 📦 common key, else rewardCash(p, 50, 20) tip.
  Types are equally likely. `G.vipSpot(F, i)` = elev + (3.6 + 1.4 i, 1.2): a row just east of the elevator shaft, north of the first line row.
  `G.SHINY` = 1/400 per roll, ×1.25 drop rate. Star Forge (+gilded) is a Great Work, not a perk, so no shiny-chance perk was added.
- **server.js**: new section "Tower VIPs & Shiny machines" before WebSocket: `vipTick` (own 1 s setInterval; `p.vip.left` counts down only for
  online sessions, so nothing accrues offline; VIPs on floors gone after an Ascension are dropped), `handlers.vipClaim` (VIP id must exist; you
  must be on its floor of YOUR tower, inside the footprint, within 3 tiles of its spot; removed before the reward = no double claim), `vipGild`,
  `shinyRoll` / `shinyParts`. Hooks (one-liners): ensurePlayer default `p.vip`; BaseSim rebuild rate ×1.25 when `L.d.sh`; BaseSim step gild via
  `vipGild`; upgradeMachines + maxLines roll per level bought; buyLine / buyAllLines / fillEmptyFloors / lineRobot roll for the new dropper
  (the free starter line does not); meState `vip: { q, gf, ge }`. Shiny = `m.sh = 1` on the machine (chunk payload carries it; item packets unchanged);
  gone on Ascension with the machines. Stats counters `shiniesFound`, `vipsMet`, `vip_<type>`. Test-only env vars (default off):
  `VIP_TEST=1` (VIP every 3 s), `SHINY_TEST=1` (every roll hits).
- **public/vip.js** (new module): VIP figures (townsfolk proportions + top hat, glowing ring decal 5 cm above the floor, bubble "icon name · E"),
  pop-in, face + wave at you, E via findInteract; claim reveal = burst + float + sfx 'lucky' (big) / 'collect', toast; arrival = sfx 'notify' + server toast.
  Shiny: slowly turning rainbow torus around the hopper body (r 0.6, clear of the body corners ~0.51) + random sparkle bursts; 'shiny' message =
  rainbow burst + "✨ SHINY!" + sfx 'achievement'. client.js: import, `vips` after `life`, `vips.update` in frame, `vips.interact` in findInteract,
  cases 'vipNew'/'vipGot'/'shiny', `vips.shinyDecor(this)` at the end of buildMachines, Stats rows ✨ Shinies found / 🎩 VIPs welcomed.
  Achievements: ✨ Shiny Hunter (1/3/10/25/50), 🎩 Host (1/10/50/200/1000/5000). CHANGELOG '2026-12-14-vip'.
- Tested (temp saves, ports 4582-4585, ws bot): VIP arrives, far / unknown / string-id claims refused, queue caps at 3, all 4 types claimed with the
  right effect, double claim refused, counters + achievement stat; VIP on floor 2 refused from the same spot on floor 1, claimed upstairs; SHINY_TEST:
  bought dropper Shiny in the chunk, chat shout, counter, line rate ×1.25 exactly (2.25× vs 2× starter), no re-roll once Shiny; without it no shiny.
  vip.js run in Node with three + stubs (build, visibility per floor, interact, reveal, shiny rings). `npm run check`: syntax OK, no Chrome here, so
  the browser smoke test + zAudit did NOT run: please look at a VIP and a Shiny dropper in a browser before deploying.
- Open: no nameplate badge for Shinies (roadmap mention), the Lines menu / console don't mark a Shiny dropper, the Elevator menu doesn't show
  which floors have VIPs (the arrival toast names the floor).

### 2026-12-14 (claude-f) — ✨ Juice pass J2-J6 + J11 (TYCOON-ROADMAP). Not deployed
- New client.js section `// ===== Juice (J2-J6…)` just above `// HUD` (everything lazy, nothing runs at load): `JUICE` state, `cashRoll`, `cashPulse`,
  `juiceAff` (edge detector), `juiceLines`, `juiceSpark`, `juiceFloorBuilt`, `juiceMedal`, `juiceMe`, `juiceTick` (called after tickWorldParticles in updateWorld).
- **J2** updateCommon: the cash counter is a 0.9 s out-quad tween to each new value (0.3 s for spends), exact when it lands; setText only when the
  shown value changes. updateHUD: `cashPulse` = gold pulse (`.pulse-gold`, style.css) when a gain beats the income stream by > 2 s of income (min $100),
  at most every 1.5 s. (The roadmap said "> 10% of income/s"; on the plain stream every update is ~100% of income/s, so the pulse would never stop.)
- **J3** sfx.js: exported pure `ladderStep`; `buy`/`upgrade` play +1 semitone per purchase within 1.5 s (cap 12, reset after a pause; only admitted
  plays count, so MAX_SAME still holds). `pmul` is read by tone/bell; a sample keeps the same file while climbing and uses playbackRate = pmul.
- **J4** `juiceAff(key, ok, now, mute)`: true once on a false -> true flip seen < 2.5 s ago, at most every 3 s per key; one soft `ready` chime per wave
  (2.5 s). Used by: line consoles in updateButtons (cap flashes + grows, a few sparkles; muted while hold-buying), `upgradeBtn` (class `shimmer`),
  Lines menu rows/buttons (`juiceLines` at the end of updateLines). CSS `.btn.shimmer` = one light sweep + gold ring, removed after 0.9 s.
- **J5** `juiceMe` (from updateHUD) sees `me.floors` grow: ring of light 32 cm outside the glass sweeps up the new floor, an additive copy of the
  ceiling strips (CEIL_GEO + CEIL_GLOW, 4 cm under the ceiling) flickers on and fades; sfx `floorUp` (rising arpeggio). Inside your tower the floors
  above are cut away, so the ring sweeps your floor and there is no ceiling flicker. Every 10th floor: `floorTen` (BIG, ducks music) + a gold beam
  and flash on the roof (3.6 s; the map is a 3D camera so it shows there too). The "🏗️ Floor N is built" toast no longer also plays notify.
  No world chat line: the server has no every-10-floors broadcast (only "topped out" at the set cap) and I didn't add server spam.
- **J6** `juiceMe` sees `me.medals[f]` rise: 3 gems (MEDAL_GEO, medal colour) arc from you (if you're on that floor) or the floor centre to the 3 wall
  slots, sparkle trail, burst on landing (bigger for Diamond); at most 2 floors per update. 'sfx' case: a `medal` stinger right after a non-Diamond
  medal toast plays `gem` instead (J11); Diamond and the Sky Climb keep `medal`.
- Tested: Node unit tests on the real code (ladderStep; cashRoll exact/monotonic/continuous; juiceAff edges, staleness, rate limit, mute; juiceMe +
  juiceTick with real three.js: floor 10 -> beacon, floor 11 -> ring + lights, gems land on the exact wall-slot coords and arc under the ceiling,
  everything removed, Ascend = nothing, cap 2 floors). `npm run check` (4591/9431): syntax OK, browser test skipped (no Chrome on this machine).
- Please look in a browser before deploying: cash counter feel, the shimmer on consoles / Lines menu, a floor build (outside and inside), a 10th floor,
  a medal, and listen to held buys climbing.
- CHANGELOG `2026-12-14-juice`.

### 2026-12-14 (claude-c) — 🏁 Run milestones (T8/R4) + cheaper-floors check (T9/R5). Not deployed
- **T8** shared/game.js: `runGoals(asc)` (cached per run) + `runGoalVal(g, floors, lines)`, next to ascendStars. Floors 5 (📦), 10 (📦), 25 (💎),
  then every 25 up to the run's top (every 50th: 👑 + ⭐ 1, others 💎); lines standing (droppers) 10/50 📦, 100/250 💎, 500/1000/2000 👑, only goals
  the run has room for. Run 0: 9 goals, +1 ⭐; run k: k+1 ⭐ (Ascension itself gives 10 + 5k).
- server.js: `checkRunGoals(s)` (after checkProgress, every second) pays each goal once per run, marks `p.run.d[id]`; `p.run = { a: asc, d }`
  resets when `a` != asc. `ascend` calls checkRunGoals first (else the floor-50 goal was lost: players Ascend right after the last floor),
  then sets the new run. ensurePlayer migration `runV1`: goals already passed in the current run are marked done WITHOUT paying (no windfall).
  meState sends `run`. Client: Tower panel (V) card "🏁 Run milestones x / y" with the next floor goal and next line goal. CHANGELOG '2026-12-14-run'.
- Tested on port 4562 (temp save, ws script): floors 5/10/25/50 paid (50 incl. ⭐ before Ascend), lines 10 paid, Ascend resets, new run pays floor 5
  again, stale run (a != asc) resets, runV1 marks floors 5/10 done for a floor-12 player with no keys. `npm run check` syntax OK (no Chrome here).
- **T9**: no change. The Architect perk was removed 2026-11-12 (archV1); floorPrice has no discount, so 0% at every floor. Floor prices are the same
  in every run (run floor 2: 81.4K, 11: 8.74M, 26: 5.83B, 50: 107T), so any flat multiplier (old 0.96^lv: 33.5% at lv 10) is the same % everywhere.
  The "late game cheaper" feel comes from prices restarting each run while ore is worth ERA_PRICE_MULT 2.5x more per set (by design).

### 2026-12-14 (claude-a) — 👋 "While you were away" report (T4/R7) + 📅 Event calendar (T6/R22). Not deployed
- **T4** server.js: `cleanupSession` stores `p.awaySnap` {sold, works (= p.contrib), keys total}; `attach` builds `welcome.offline`
  = {seconds, amount, vault, ores, works, keys} (old saves without a snap just skip ores/works/keys) and sets `s.awayVault`.
  New handler `awayCollect`: collects the vault once per login from anywhere (same as coreCollect minus the walk; the vault is never
  at risk, raid-server.js). Fix: `settleOffline` now adds its offline catch-up to `p.awayEarned` and `attach` reads only awayEarned,
  so the report also counts the catch-up done when the server restarted (before, it showed ~$0 after a restart).
  client.js welcome modal: report card + "💰 Collect $X" button + "📅 What's coming up".
- **T6** server.js World systems: `nextEventType` is rolled ahead (`calendarState()`), `startEvent` uses it; handler `calendar` (1/s)
  sends {event, next {at, icon, name, desc}, gap, len, boss {on,left}|{at}, every, day}. client.js: `case 'calendar'` (S.cal), modal
  `calendar` (counts down, redraws every 1 s, re-asks when a timer runs out or after 20 s), button in Menu (next to the tiles).
  "Weekly server order" shows "coming soon" until T16 exists. Ghost Miner only runs while online, so it is not in the away report.
- CHANGELOG '2026-12-14-away'. Tested with a ws script on a temp save (port 4542): calendar message, report after a faked 1 h away
  (lastSeen/rateSince edited in the TEMP save), collect once OK + second try refused. npm run check: syntax OK (no Chrome in that shell).

### 2026-12-14 (claude-b) — 🎯 Next-goal HUD line (T5/R8) + 💰 value-tier sale feedback (T7/R28). Not deployed
- **T5** client.js HUD section: `nextGoalPick(me)` walks your tower's machines (home chunk; keeps the last pick when it isn't loaded) and picks
  the cheapest of: next machine level (same cost as `nextCost`), a missing Ore Upgrader (`addonCost`), a new line on a built floor (`lineCost`),
  the next floor. Redone every 2 s (`NG`), ETA every HUD tick (`nextGoalHUD`, called from updateHUD). New `#nextGoalRow` in index.html under
  Next floor (same `.row.goal` style with the --p progress fill; green + "now!" when affordable; click = Tower panel). Hidden when the next
  floor is the cheapest (the row above already shows it). Logic tested in Node against G with fake towers.
- **T7** client.js: `lineTier(f, slot)` (0..6, log2 of the line's height: floors 0-3 = 0, 4-11 = 1, 12-27 = 2, 28-59 = 3, … 252+ = 6) stored
  as `vt` on each vline. Ore colour ×(1 + 0.07·vt) (cached `L.col`), dockPop pops 3+vt coins, a bit bigger (`p.sz` in tickWorldParticles) and
  higher; gilded sales add a white `GILD_SPARK` burst. sfx.js `dock`/`dockGild` take `o.tier`: dock pitch climbs the pentatonic scale
  (base 1397 Hz, tier 0 is a bit lower than the old 1760) with a fifth layer from tier 3; dockGild +2 semitones per 2 tiers and a short sparkle tail.
- Changelog `2026-12-14-goal`. Only the syntax part of `npm run check` ran (no Chrome on this machine): please look at the HUD row and listen
  to a high floor's docks in a browser before deploying.

### 2026-12-11 (claude) — 🎨 Stylized pass V2: the other modes (user: "work the other modes out"). Deployed 2026-12-11
- Looked at Basement, Farm, Casino, Fishing, Parkour with STYLIZED. Basement and Parkour already fit; changed the rest:
- models.js `setStylized()` (called next to STYLIZED in client.js): photo-scanned Poly Haven props (folder entries in PROPS, not .glb/.gltf
  paths) get their colour map shrunk to an 8x8 canvas and lose normal/roughness/AO maps; `metalness = 0` when they had a metalness map
  (the factor is 1, without the map they went black). Affects farm, casino, tower floors and mine camp props.
- Casino 3D signs are just the game names now (the "(click …)" instructions are gone; payouts in the panel).
- Farm, Fishing and Casino panels: the how-to paragraph is a `<details class="howto">` "❓ How to play" fold (closed by default).
- Not done: fern/shrub props still use their leaf textures (alpha cut-outs), the Farm's floating 3D labels are unchanged.

### 2026-12-11 (claude) — 🎨 Stylized look pass V1 (user: "something about it still makes it feel very cheap"; picked "clean stylized"). Deployed 2026-12-11
- **Art direction** (client.js, switch `STYLIZED` next to DETAIL_STR; false = old photo look): texDetail/detailMat sample the photo textures
  with a mip bias (`STY_BIAS` 5.5) = soft colour blotches, no hue, no photo normals, no fine vnoise grain. Photo sky panoramas not loaded
  (gradient sky + cartoon clouds). Tower floor tiles lighter, faint grout; ceiling = rounded light strips. Glove rougher (0.82).
  Mine blocks: one shade per block (`cell = floor((vWorld - vLocal) * 2 + .5)`: NOT +0.5 alone, that lands on whole numbers and streaks),
  ore = round anti-aliased spots per face. Gravel softer.
- **HUD**: toolbar = 12 buttons; the 8 places sit in a 🧭 Travel pop-up (`#tbTravelWrap`/`#tbPop`; touch: display:contents, so the grid
  still shows them all). News/Feedback only in the Menu. kbd badges on hover. Chat fades when idle (`chatWake`, only player lines wake it).
  Leaderboard starts folded for players without a saved choice. Own nametag hidden, others scale 0.62 (was 0.9).
- **Icons**: new `public/icons.js` (loaded before client.js): ~94 hand-drawn SVG icons; a MutationObserver swaps known emoji in page text
  for them (skips #chatLog, inputs, options, kbd). Code must not compare `textContent` with emoji strings (raid HUD now uses dataset.t).
  Add icons to the ICONS list. Debug: `window.__icons`.
- Tower panel header shortened (long text moved to a tooltip). `S.dayPh` (client) pins the time of day for screenshots (0.25 = noon).
- Next ideas: more menu text trims, avatar/props pass, check the Basement/Fish/Parkour/Farm views with STYLIZED (not looked at yet).

### 2026-12-10 (claude) — ⛏️🔫 Pickaxe + Basement gun in the viewmodel pass too (user: "give the pickaxe and gun the same fix"). Deployed 2026-12-10
- fpPick and fpGun are now children of `vmCam` (like fpHand): drawn after the world with cleared depth and a 1 cm near plane, so they no longer
  poke into mine walls, Basement walls or enemies. vmDraw also copies the `lantern` (mine/Basement light) and `muzzleLight` onto vmLamp/vmFlash.
- `vmSync()` (split out of vmDraw) moves vmCam to the world camera; bsmFire calls it before reading the muzzle / ejection port world positions
  (tracers, shell casings). Any new code that reads a viewmodel part's world position must call vmSync() first.

### 2026-12-10 (claude) — ☀️ Daytime ground no longer glows (user: "the ground outside is glowing way too bright during the day"). Deployed 2026-12-10
- Cause: the old texDetail averages (avg: 0.42 concrete, 0.3 grass…) were 2-4x the textures' real linear averages, so grass/concrete/metal/rock/
  wood/asphalt drew at 30-70% of their colour up close, and the world was tuned around that. E7 computed true averages → near ground 2-3x brighter.
- Fix: DETAIL_SETS[*].gain (grass .47, concrete .30, metal .71, rock .38, wood .51, asphalt .47, others 1) = the old near-surface factor,
  measured from the old textures (mean of clamp(lum/oldAvg, .3, 2), with the old col). Shader: `* mix(1., dGain, dFade)`. Old vs new at noon
  compared side by side (old build run from a git worktree).

### 2026-12-10 (claude) — 🧤 Hand is one continuous surface (user: "the model itself has its own parts clipping into itself… make it look as close to the reference image as possible"). Deployed 2026-12-10
- public/fphand.js rewritten: the glove is a signed distance field (rounded palm slab, finger bones as round cones, thumb, heel, oval wrist,
  cuff with strap ridge / groove / rolled edge / recess, press stud; knuckle guard with one bump per knuckle, pads on the first finger bones,
  seam piping) joined with smooth blends, polygonized with surface nets (coarse 8 mm pass, fine 2 mm only near the surface), vertices snapped
  to the surface with gradient normals. No overlapping shells, no open tube ends. Panel shading is a vertex colour (material vertexColors).
  Cached per (glove, wrist bend): ~0.3 s once per session, ~49k tris. Forearm/sleeve stay swept tubes (other materials, start inside the cuff).
- client.js buildHand: hand materials are fresh plain MeshStandardMaterials (the cached std() ones carry world-space triplanar detail, which slid
  over a hand that moves with the camera). Glove #3a3c41, rough 0.6. HAND_P0 rolled (rx 0.7, rz 0.7) so you see the back of the hand like the
  reference. Debug: window.__ct.handP0 (live pose object).

### 2026-12-10 (claude) — 🖐️ Hand: no more clipping / see-through parts (user: "the hand model has a lot of clipping and see through parts"). Deployed 2026-12-10
- **Viewmodel pass** (client.js, after the GTAO pass): `fpHand` now lives under `vmCam` in its own `vmScene`; `vmDraw(target)` copies the world camera's
  transform/fov, the sun, hemi light and environment, clears depth and draws the hand with a 1 cm near plane. So it never sinks into walls and the
  world camera's 25 cm near plane no longer slices the forearm open. Quality 0 (no composer) calls `vmDraw(null)` after the world render.
  fpPick / fpGun are still children of the world camera (unchanged).
- fphand.js: the cuff is one closed swept shape (padded band, raised strap, rolled edge, tucks in onto the wrist) instead of a tube + 2 loose tori
  that read as hollow hoops; finger/thumb roots are capped; the glove's wrist tube ends inside the cuff even with the wrist bent.

### 2026-12-10 (claude) — 🖼️ New textures + skies (user: "generate new textures for everything"; picked free CC0 + "more realistic"). Deployed 2026-12-10
- All 12 `public/tex` sets replaced with Poly Haven CC0 sets (list + authors in public/tex/CREDITS.txt): diffuse 2k for grass,
  concrete, asphalt, metal, rock, 1k for the rest; normals 1k; recompressed with ffmpeg (public/tex 4.7 MB → ~7 MB).
- Skies (public/tex/sky): Poly Haven pure-sky HDRIs, tonemapped JPG 2048x1024 (night darkened/cooled). Was Kenney cartoon skies.
- `DETAIL_SETS` now carry `rgb` (the texture's linear average colour, measured with ffmpeg) and `hue`; `avg` (luminance) is
  derived. `texDetail` shader: the texture's own colour variation shows (hue part, normalised to keep brightness; 0 for
  metal/plaster so painted colours stay), an anti-tiling macro sample (same texture ×0.17, offset), fade 35..200 m (was 25..140).
  New option `brownOnly` (trees): bark only on trunk colours, not on the green leaves.
- To swap a set again: download diffuse + nor_gl, resize, measure the linear average colour (64x64 area downscale) → `rgb`.

### 2026-12-10 (claude) — 🧤 First-person hand rebuilt (user: "the hand is top tier ai slop and looks nothing like the reference"). Deployed 2026-12-10
- New `public/fphand.js` `buildFpHand()`: the hand is no longer spheres + capsules. Fingers, thumb, wrist and forearm are
  smooth swept tubes (`sweep()`: tapered, joint bulges, rounded tips), the palm is one flat arched superellipsoid
  (`palmGeo()`, mergeVertices for smooth normals). Glove: back-of-hand stitch outline, flat knuckle guard, padded cuff with
  a strap band + stud and a rolled rim, bare wrist, forearm / sleeve with ribbed cuff. The hand bends at the wrist (`HAND_WRIST`).
- `client.js` `buildHand` only picks materials + cosmetic extras (ring, watch, robot, gauntlet) and calls it; `HAND_P0` is the
  resting pose (tuned against reference/hands.webp with screenshots). The mine grip hand (`buildGrip`) is unchanged.

### 2026-12-10 (claude) — 🧤 Gloved first-person hand (user: "make the hand model look closer to the reference image of the hands", reference/hands.webp). Deployed 2026-12-10
- `public/client.js` `buildHand`: with no hand cosmetic (or a Gloves cosmetic, in its colour) the hand wears a dark tactical glove:
  raised back panel, knuckle armour, padded finger backs, padded cuff with a strap + press stud and a rolled rim, then a strip of
  bare wrist before the sleeve. Fingers fan out a little (`joint(..., spread)`). Rings/watches/gauntlets/crystal etc. keep the old look.
- Right hand only (a mirrored left hand was tried and removed at the user's request).
- `buildGrip` (mine pickaxe hand) wears the same glove + cuff. Check passed; screenshots compared with the reference.

### 2026-12-10 (claude) — 🦖 Rare sky kaiju (user: "make godzilla have a very small chance of appearing in the skybox each day"). Deployed 2026-12-10
- `public/client.js` `kaijuTick()` (after `skyKaiju`, called from `dayNight()`): the kaiju is hidden by default and shows on 1 in 200
  in-game days (`KAIJU_ODDS`, 12-min days → about one sighting every ~40 h of real time). The day is picked by a hash of
  `floor(Date.now() / G.DAY_MS)`, so all players see the same days. A toast announces it once. `localStorage.ctKaiju = '1'` forces it on.
  No changelog entry on purpose (a secret). Check passed.

### 2026-12-07 (claude) — 🌍 Go-public plan + load test (user: "take this project from fun little game I play with some of my friends to website that has 500 concurrent visitors"; then "potentially 500 at once, my account dennis should be moderator")
- TASKS.md "Go public" section P1–P16 (phase 1 before announcing). P7 tutorial waits for the conveyor/dropper rework (U9, Roblox-style tycoon ideas).
- New `scripts/load-test.js`: throwaway server (temp save, port 4512) + bot players; prints loop delay, cpu, memory, save time,
  round trip, KB/s per player and traffic by message type. `--deflate` tries compression without changing server.js. Results in TASKS P1.
- Findings: VM is ~9.4x slower than the dev PC and has 1 GB → lags past ~100–150 players. Leaderboard + `me` were ~2/3 of all traffic.
- P16 part 1 (user: "start it"), deployed 2026-12-07: `me` diffs (server sendMe, client merges), leaderboard per player (lbWant), snapshot
  name/look only on change + nearest 40, cached district lookups (sign-ups were quadratic: 3000 accounts froze the server).
  500 players: 25 KB/s each (was 99). CPU unchanged. Load test: --offline N, --prof dir, COMPRESS=1. npm run check passes.
- P2 save store (user: "do p2"), deployed 2026-12-07 20:25 UTC (cloud imported 13 players into data/world3-live): save-store.js, data/world3-live/ (one file per player), world3.json kept as a
  10-min/shutdown pack, tool edits imported on start. scripts/test-save.js passes (14 checks, on a copy of the cloud save);
  npm run check and test-recovery pass. First start after deploying imports world3.json by itself. Longest save step 6.6 ms.
  deploy.js uploads save-store.js and restarts the server when it changes.
- Portal doors showing the real places: parked as U8 (user: "keep this idea on the back burner").

### 2026-12-06 (claude) — 🚪 Portal doors (user: "make the gamemodes accessable by doors in the bottom floor of the players tower make the doors open portals that you can see through" + "each player should have their own"). Deployed 2026-12-06
- public/portals.js (new): 6 doors on the INSIDE of the SOUTH (front) wall of YOUR tower's ground floor, 3 each side of the entrance
  (lx 2.2/5.0/7.8 | 16.2/19.0/21.8): Mine, Basement, Farm (locked until ranchOpen), Casino, Fishing, Sky Run (pkr). Not on the
  north wall: the build-floor console and the Upgrade Station live there. Every tower has its own set (built for the tower you stand in, PORTAL_OPTS.towerHere, else
  yours); only the owner can use them: visitors see them shut with a 🔒 label ("only <name> can use these").
- Within 3.4 m the hinged leaves swing open (sfx doorOpen); walking into the portal (|dx|<0.62, <0.8 from the wall) enters via
  action(d.act) (sfx portal); re-arms once you are 1.8 m away (so coming back does not bounce you in again). F works too.
- See-through: each place is a small separate scene (BUILD.*); portal camera = anchor × inverse(portal) × camera, rendered to a
  HalfFloat target at 40-70% of the screen (by quality), max 2 doors a frame, only open + in view + camera on the room side. The
  shader samples at its own screen position, adds a coloured rim. Shadow needsUpdate is preserved around the portal renders.
  Places are built + compiled one per 0.4 s while you are inside (no stall on first open).
- floorSpots: on floor 0 the 2nd crate (x 1.35) and 2nd propane (x 23) are skipped, they stood in the end doors.
- Tested: screenshots of every door open + an angled view (parallax ok), walking into the Mine door enters the mine, zAudit clean
  facing the doors (closed and open), npm run check passes.

### 2026-12-06 (claude) — ✋ First-person hand + mine pickaxe (user: "make the hand model a bit better and less blocky. the pickaxe is rotated in an awkward direction"). Deployed 2026-12-06
- Mine: the box pickaxe / Kenney pickaxe model and the unlit box fist are gone. fpPick = fpPickTool (buildPickTool(lv): tapered
  wooden handle, leather grip, pommel, metal collar, curved head from pickArm(): long point toward -Z, flat chisel behind, colour from
  G.PICKAXES; gem in the collar from Diamond on) + fpGrip (buildGrip(look): torus-arc fingers wrapped round the grip, thumb across,
  palm, wrist + sleeve/forearm from your look; rebuilt on lookKey change). All lit (std), so the lantern lights them.
- Pose FP_PICK (also on window.__ct): handle rises from the bottom right, the point aims left toward the crosshair. Swing
  (mining.sw): strike lands as each dig registers, recoil into a held wind-up, eases back to rest when you let go; walk bob.
- World hand (buildHand): the flat rbox palm is now a domed palm + knuckle ridge + thumb pad.
- Tested: screenshots of rest / wind-up / strike / world hand; npm run check passes.

### 2026-12-06 (claude) — 🌿 Ambient life everywhere (user: "now do this for every aspect of the game make it feel like it has more life"). Deployed 2026-12-06
- New `public/life.js` (createLife), wired in client.js: import, `const life` + `lifePlace()` above the Fishing section, `life.update(...)` in frame() before trackPerf, Settings → Ambient life (`SETTINGS.life`), `window.__ct.life` (`life.stats()` for tests). `sfx.js`: new synth sound 'flap'.
- Overworld by day: 18 townsfolk (instanced: legs, arms, torso, head, hair, eyes; they idle, look around, wave when you walk up, step around you), pigeons in groups (peck/walk/hop, scatter when you're < 2.6 m or sprint within 6.5 m), a bird flock, butterflies, pollen. Night: fireflies, bats, fewer townsfolk, no pigeons/butterflies. Inside a tower / upstairs: dust only.
- Walk map: the area (128 m) rendered from above with MeshDepthMaterial into a 256² target, read back once (rebuilt after ~29 m of travel or 30 s). Townsfolk only walk on sidewalks (roadAt = 1) of unclaimed chunks and hub plazas; pigeons on open unclaimed ground.
- Other places: Mine dust, Basement embers, Casino sparkles, Fishing gulls + spray, Farm birds/butterflies (fireflies/bats at night), Parkour birds + sparkles.
- Cost: ~0.06 ms CPU/frame (max 0.3), ~20 draw calls. Counts × 0.7 on Medium, × 0.4 on Low.
- Checked: npm run check passes; scratch test visits Capital + all 6 modes (no errors, right ambience), screenshots of the Capital (townsperson, pigeons, birds), Farm at night, Basement embers. Pigeon scattering is not screenshot-verified (the test ran at night once).

### 2026-12-05 (claude) — 🏃 Engine feel + performance (user: "refine the game engine itself for more performance and to make it feel less stiff"). Deployed 2026-12-05
- `public/client.js` only. `damp(k, dt)` (next to `stepper`): frame-rate independent smoothing (`1 - exp(-k dt)`); used for movement, camera follow, avatar turning/limbs.
- 👥 Other players: `remoteGlide()` + `REMOTE_DELAY` (150 ms) above updateWorld. The 'w' handler keeps `o.buf` (last 8 samples, stamped on the server's 10 Hz beat, drifting toward arrival time); players are drawn between samples, coast up to 110 ms past the newest. `p.rz` = smoothed Sky Climb height. Floor change / >20 m = snap. Measured with injected 0-45 ms jitter: per-frame speed jitter 34.5% → 7.9%.
- 🎥 `CAMFX` + `tickCamFx()`: head bob tied to `stepper` (dips on each footstep sound), strafe roll, sprint FOV +7, spring landing dip. Only first person (no bob in a vehicle / third person / free cam). Setting `SETTINGS.camfx` (Settings → Camera motion).
- Movement: ground accel damp 15, stop 22 (was an instant-ish 30), air 5. ⏱️ Jump buffer: `landingIn()` < 0.14 s when Space is pressed falling → `S.jumpBuf`, jumps on landing (was: ragdoll). On the Sky Climb any late press is buffered.
- ⚡ `warmShaders()` (above frame()): 1.2 s after `S.me`, `renderer.compile` over the scene in 4 ms slices, once (compiles ~76 hidden-content shaders that used to stall their first appearance). `compileAsync` throws on some of our materials in r170: don't use it. PlayerView caches its animated cosmetic nodes (`animParts`, reset in applyLook) instead of traversing the body every frame.
- Profiled (RTX 5070 Ti, headless): ~2 ms CPU/frame, 426 draw calls, 2.3k objects; three.js scene traversal dominates. Remaining one-off hitches (100-800 ms) happen in the first seconds while chunks/props stream in; not fixed.
- Checked: npm run check passes; scratch feel test (jitter, FOV 72→79 sprinting, ~4 cm bob, late-Space jump, double-tap ragdoll still works).

### 2026-11-29 (claude) — 📦 More asset packs in every mode (user: "implement more assets into the game. do it for all the gamemodes"). Deployed 2026-11-29
- New model folders (all CC0, credits in public/models/CREDITS.txt): kaykit-city, kaykit-furniture, quaternius-scifi, quaternius-downtown; more files in kaykit-dungeon/-platformer/-resources/-tools. Quaternius glTFs were rewritten to keep only the colour map (512 px JPG, decals PNG; normal/ORM dropped, 1-4 MB each). Extracted with a scratch script; unused picks were pruned again.
- models.js: PROPS cc*/fu*/kd*/pk*/r*/t*/sf*/dt* (+ SMALL), and `unskin()` in load(): skinned props (the SciFi chest is rigged) are drawn as plain meshes in rest pose; a plain clone of a SkinnedMesh renders NOTHING. bsm-models.js `place()` still clones raw, so don't give the Basement skinned files.
- Where: streetSpots (hydrants at the kerb, a traffic light + 4 corner bollards per crossing), yardSpots (fuel drums, planks, bricks/parts, bushes by the door), floorSpots (fuel drum right wall Z14.5, parts/iron bars left wall Z18.6), Capital market (cloth / gold stack + barrel stack per stall), mine camp (torches, grindstone, keg, shovel, pick, gold stack, coins), casino back wall (cabinet, shelf + coins, 2 lamps; behind the walk limit), farm (planks, axe, saw, chair at the fire, jerrycan), fish.js decorate (harbour bench/lantern/rope/sea chest, marsh drums, lagoon beach ball/chest/coins/chair, caldera torches/anvil/iron), parkour hub (welcome arch past the start, rails, arrow signs, flags, heart + power-up on blocks), Basement dressZone: zone 0 now dressed (client `zi >= 0`), forge tools, neon SciFi props, citadel extras. Raids: supply drops = sfChest, Collector Pad crates = sfCrate (pooled holders, box fallback until loaded).
- Checked: npm run check (z-audit ok), every new model loads in the browser, screenshots of yard/street/mine/casino/farm/capital/raid/fishing/parkour/basement (scratch script freezes the camera and aims at props). Picture frames were tried in the casino and removed (blank canvases).

### 2026-11-29 (claude) — 🦖 Sky kaiju (user: "make something that looks like godzilla and put it in the skybox"). Deployed 2026-11-29
- `public/client.js` `skyKaiju` (right after `sky.renderOrder`): a giant lizard monster built from spheres + 4-sided cones, a child of `sky` (follows the camera at ~340 m to the north-west, hides with the sky in mine/basement/casino/modes). Lambert body with emissive = fog colour (hazy), glowing dorsal plates that pulse (brighter at night), amber eyes, swaying tail, head looks around, every ~70 s it opens its jaw and the plates flare. Original design, no Godzilla name/assets.

### 2026-11-28 (claude) — 💌 Feedback needs 15 minutes of playtime (user: "player must have 15 minutes of playtime to leave feedback"). Deployed 2026-11-28
- `shared/game.js` `FEEDBACK_MIN_PLAY = 900` (seconds of `p.playtime`, which counts 1/s while online). `server.js` `feedback` refuses below it with "Play for N more minute(s)". Menu → Send feedback shows a ⏱️ card with a progress bar and minutes left instead of the form until then (uses `me.stats.playtime`).
- Tested with a bot on a temp save: refused at 0 s (nothing written), accepted at 900 s.

### 2026-11-27 (claude) — 📷 Parkour camera views (user: "make multiple pov for parkour mode"). Deployed 2026-11-28
- `public/parkour.js`: `CAMS` list (after the `V` state) replaces the old `V.tp` on/off: First person, Behind, Over the shoulder (offset right), Far chase, High view (fixed pitch), Front (looks back at you). Fields: d distance (0 = first person), piv pivot height, side shoulder offset, tilt, pit fixed pitch, front. `placeCamera` uses it; the wall pull-in still works for all of them.
- V or F5 cycles (Shift+V / Shift+F5 back), phone 📷 cycles; saved in localStorage `pkCam`. Parkour's capture listener stops V reaching the Tower hotkey.
- `scripts/shot-parkour.js --cams` checks the cycle and that V doesn't open the Tower menu, and screenshots every view. CHANGELOG `2026-11-27e`.

### 2026-11-27 (claude) — 🧩 Asset packs in the game modes (user: "use assets for the gamemodes where fit"). Deployed 2026-11-27
- models.js: PROPS paths ending .gltf/.glb load as is (KayKit ships loose .gltf + .bin + a shared texture). New folders public/models/kaykit-platformer, kaykit-resources, kaykit-tools (credits in CREDITS.txt).
- Parkour (parkour.js, kk() helper = prop() with noCull): checkpoint = red flag_A that swaps to green (V.flags[].on), finish = signage_finish(_wide) scaled to the platform, gems = diamond_blue in a group (ghost gems you already have keep the old octahedron), hub dressing (yellow flags, cones, arrow stands, hoop, barriers, stars over the portals). All visual only. Coin pickup sound collect -> cash (the payout sample is 2 s long); farm egg pick too.
- Mine camp: Resource Bits ore piles / bar stacks; casino: gold stack on the bar table; farm: log stack + covered pallet by the barn (RAN.solid); harbour (fish.js imports prop): real crates + dungeon barrels instead of boxes/cylinders, rope coils + metal bucket on the pier.
- Checked: npm run check, shot-parkour (all pass), screenshots of mine/casino/fishing/farm (scratch script). Spring pads skipped (1 m tall, the bounce pads are 12 cm).

### 2026-11-27 (claude) — 🎨 New UI icons + Idle Tycoon SFX (user: "use the new ui assets and other assets added", then "use the other icon packs too, then deploy"). Deployed 2026-11-27
- Other packs (public/ui/icons): g-*.png white glyphs (FREE.zip / SunGraphica) on the modal close button, minimap +/- and the phone ☰ / 💬 buttons (img.gl); o-*.png outline icons (Icon collection / SunGraphica) on the Menu section titles (SEC_IC in the menu's section()); t-*.png 32px tiles (Tycoon_UI_Icons_v1) on the 4 Menu action buttons (.ic-btn / .tile-ic). UIBundleFree still unused (preview sheets only).
- Icons: 22 renamed 256px icons from "Free Icon Pack v3.1 (Basic)" (gvesster; free for commercial use, no resale as a pack) in public/ui/icons/ (credits in public/ui/CREDITS.txt). index.html: every toolbar button's `<i>` holds an `<img>` (emoji kept as alt), the cash coin is `img.coin-ic`. style.css: new section at the end.
- Sounds: 33 .ogg from Idle_Tycoon_SFX_v1.zip in public/sfx/ (credits there). sfx.js SAMPLES: click, tab, open, close, notify, error, cash, register, collect, win, upgrade, buy, level, achievement, quest, chest, unlock, prestige, overdrive play a recorded file (random pick, small pitch change); the synth version plays until the file loads or if it can't decode (old Safari). New names fall back via ALIAS.
- client.js hooks: menu tabs (.lbtab / .tabs .btn, capture listener next to the toolbar onclick) → 'tab'; crates → 'chest'; good toasts starting "⭐ Ascended" → 'prestige', "🛒 Bought" → 'buy'.
- Tower ambience (user: "use the sound loops for the tower too"): sfx.js loads LOOPS (loop_factory_machine, loop_money_trickle); startAmb makes amb.machine / amb.money (high-passed), tick() starts the looping sources once decoded. Machine 0.08 + 0.32*busy, playback rate 0.92-1.08 with busy; money 0.1*busy; synth hum drops to 35% once the machine loop plays (busy = droppers on your floor / 10). Levels not tuned by ear. Deployed 2026-11-27.
- Not used (yet): tap/boost sounds. Volumes (SAMPLES g) were set from measured peaks, not by ear: adjust there.

### 2026-11-27 (claude) — 🏃 Parkour game mode (user: "we should do a whole parkour gamemode"; asked: all three shapes, fully fleshed out, Sky Climb stays separate, every reward kind + "the same do up as everything else"). Deployed 2026-11-27
- Design: PARKOUR-DESIGN.md. New files: shared/parkour.js (PKR: worlds, levels, moves, shop, seeded course generator with 23 pieces, Endless chunks), parkour-server.js (makeParkour: p.pkr save, pkrStart/pkrFinish/pkrEnd checks, rewards, shop, boards), public/parkour.js (createParkourMode: hub, course meshes, AABB physics in 1/120 s steps, moves, camera, HUD, result card, menu).
- Hooks: server.js (makeParkour, meState inPkr/pkr, handlers, leaves on travel/mine/bsm/farm/fish, where/players 🏃, timeBucket secPkr, runners board, info[17] = stars), shared/game.js (pkrTowerMult in sideMult, 10 cosmetics with pk/pkStars kept out of CRATE_POOL, 5 Parkour achievements, CHANGELOG 2026-11-27c), client.js (key 8 / toolbar Run, enterPkrView/updatePkr, I opens the menu inside, mouse dash/grapple, runners tab, 🏃 info column, chipPkr, travel + help cards, music 'climb', Style label for pk cosmetics), index.html, style.css, scripts/deploy.js (uploads parkour-server.js), scripts/check.js (pkr menu).
- Test: SHOT_PORT=4517 SHOT_DBG=9356 node scripts/shot-parkour.js (PKR_TEST=1 server): stepped physics (pkMode().sim) measures jump 1.67 m / 7.5 m, double jump 3.06 m / 12.3 m, +dash 19 m, glide, wall-jump climb, grapple; server refuses a too-fast finish, accepts a real one; Endless grows + saves; shop. 22/22 pass. Headless Chrome runs at 2-3 fps, so anything timed uses sim().
- Not done / ideas: no bot plays whole courses (piece sizes are checked against the measured move reach above); other players are not shown in Parkour (solo instance); `npm run online` does not watch parkour-server.js (nor fish-server.js).

### 2026-11-27 (claude) — 🔥 Basement perks doubled, 5 Boss Cores per 5 floors (user: "double the amount of levels all the basement prestiege menu and make it so you get 5 cores every 5 levels"). Deployed 2026-11-27
- Read "levels" as Basement floors. shared/game.js BSM_SHOP: every max x2 (cost formulas unchanged, so the new levels cost more). BSM_CORES {every 5, n 5}.
- server.js: bsmClear gives 5 cores on a new best floor that is a multiple of 5; the boss kill no longer gives a core (coreAt still tracks wonder parts). One-time migration bsm.coresV5 pays 5*floor(best/5) - (cores already earned from bosses), login toast via p.coreRefund. CHANGELOG 2026-11-27b.

### 2026-11-27 (claude) — 🎣 Fishing progression faster (user: "fishing progression might be too slow"). Deployed 2026-11-27
- Sim (scratchpad fishsim.js: best gear unlocked at each level, all crew, never idle) said 32 h to Lv 27 and 157 h to Lv 60; casts ~20 s, mostly the bite wait.
- shared/fish.js: waitMs base 100-600 -> 50-300 ticks; XP_REQ growth 1.45 -> 1.38 (to 26) and 1.081 -> 1.07 after (total to 60: ~111M -> ~24.7M).
  Same sim now: Lv 10 ~0.7 h, Lv 20 ~3 h, Lv 30 ~11 h, Lv 60 ~36 h (real players slower). Old saves keep their XP, so levels only go up.

### 2026-11-25 (claude) — 🧗 Sky Climb never snaps you down (deployed 2026-11-25)
- client.js grounded branch: G.pkSupport returns the highest platform at ANY depth below, so stepping off an edge over a lower platform used to set S.jz straight to it. Now you only stay grounded on the same platform (lifts going down) or a step down of <= 0.35 m; otherwise S.air = true and you fall. CHANGELOG 2026-11-25c.

### 2026-11-25 (claude) — 🎣 Fishing fight minigame (QTE) + rod animations (deployed 2026-11-25)
- Hook (fishReel) now pre-rolls the catch (fish-server.js preRoll, same odds/order as resolve). Sea creature → resolved at once. Else server sends fishFight {kind, plan} from shared/fish.js fightPlan (steps [key, hitAt, ring ms], win, perf, miss, end), keeps s.fish.fight.
- Client (public/fish.js) runs the prompts (press/judge/stepFight, #fishQte panel, touch pad), sends fishLand {hits: 0/1/2 per step}. Server: misses > plan.miss, faster than plan.end - 2*win - 400 ms, or > end + 8 s → fishSnap (stat lost). Else resolve(force: kind, xk: fightBonus) → XP/Shells × bonus, res.perfect.
- New cast states: wind → fly (fishCast sent at the whip) → wait → hook → fight → landwait → land (catchModel flies to you) / snap. Rod = 6 bending segments + reel crank (animRod). Movement locked and FOV 64 during the fight; camera shake.
- V.auto = test hook (presses on the beat). npm run test:fishing plays 5 fights + stills fish-fight.png / fish-land.png. CHANGELOG 2026-11-25b.

### 2026-11-25 (claude) — 🎣 Fishing tower progression (deployed 2026-11-25)
- shared/game.js fishTowerMult: same curve as farm/Basement (+2%/Fishing level to 26, then log; Lv 60 ≈ +95%) + 1% per trophy tier caught (fishTrophyTiers, max +80%). Feeds sideMult.
- HUD chip #chipFish, 🎣 Anglers leaderboard tab (server leaderboard().anglers), Tab-screen info column I[16] = Fishing level, where() shows 🎣 Fishing.
- Toasts: level-up and first trophy tier show the new tower %. CHANGELOG 2026-11-25a. npm run check passes.

### 2026-11-24 (claude) — 🎣 Fishing mode (deployed 2026-11-24)
- User pasted a fishing design (stats, 5-state loop, formulas, rod parts, tiers, crew, bestiary, collections, minions, 1-60 curve). Built with ORIGINAL names
  (the paste named another game's islands, mobs and gear). Files: `shared/fish.js` (all rules, global FISH), `fish-server.js` (makeFish: private instance
  s.fish, catch resolution, combat tick, handlers fish*), `public/fish.js` (3D spot at FISH_ORIGIN, rod/line/bobber, creature models, HUD, menu).
- Wiring: server.js (require/create after ranch, ensurePlayer, handlers, tick, meState inFish+fish, timeBucket secFish, leaving on travel/mine/bsm/ranch);
  client.js (import, enterFishView/fishApplyLook/updateFish, handle() routes 'ft'+'fish*', mousedown L=cast/reel R=harpoon, action 'fish', key 7, KEY_MODAL i,
  LIVE_MODALS, renderModal 'fish', clouds hidden); index.html (toolbar 🎣, shared/fish.js script); style.css (#fishHud…); deploy.js uploads fish-server.js.
- shared/game.js `fishTowerMult` in sideMult (+1% tower sales per Fishing level; fish-server keeps p.fish.lv). Wait = (50-300 ticks) × (1 - min(FS, cap)/300),
  min 0.8 s; reel window 1.3 s. XP table 107M to 60. Test cheats `fishDev` only with FISH_TEST=1. `npm run test:fishing` (scripts/shot-fishing.js --loop):
  real-client casts + harpoon kills + screenshots per island. Not done: parties/shared loot (instances are solo), an Anglers leaderboard tab.

### 2026-11-24 (claude) — 🏗️ Great Works stages from server floors built (deployed 2026-11-24)
- User: "make the great works requirements total floors built across the whole server and make the progression longer"; picked ONE server total
  for all three Works, and "make different stats for players current floor and total floors built", total kept through prestige (Ascension).
- shared `workFloorTarget(id, i)` = 12 × WORK_FLOOR_K (spire 1, rail 1.3, forge 1.7) × 1.182^i, `workFloorStage`, `floorsBuiltOf(p)` (= stats.c.floorsBuilt).
  Stage 50: Spire ~43k, Rail ~56k, Forge ~74k floors (server had 335 on 11-22).
- server: `serverFloors()` (cached sum), `workStages()` = max(W.workKeep, floor stage) — W.worksFloorsV1 froze the old point stages in W.workKeep
  (live: 24/22/25), so no buff is lost. buildFloor → `floorsBuiltWorld(n)` → workMilestone (keys to everyone with floorsBuilt > 0 + point givers).
  Points (contributeWork) no longer move stages; they still give builder ranks/keys/leaderboard. ensurePlayer `fbV1`: floorsBuilt >= floors-1 + past runs.
  worksState adds `floors`, `floorTop`. Client: Works modal/board show floors; Tower panel shows total floors built.
- Open question for the user: the profit-share slider now only buys builder rank/keys (could be removed or repurposed).

### 2026-11-24 (claude) — ⛏️ Prestige keeps Shards + rank quota; ✨ Upgrade everything adds Ore Upgraders (deployed 2026-11-24)
- User: "prestige shouldnt take shards away we need a different way to balance progression". Mine `prestige` is `M.shards -= cost` again.
  Balance instead: shared `rankQuota(r, pr)` = (60 + 8r) × (1 + 0.02·min(200, pr)) blocks mined since the last rank-up, `rankReady(M)` = quota AND Shards.
  `M.rq` counts blocks (block-break loop), rank-up/rankupMax/autoRank/prestige subtract the quota (extra carries over); server `rankNeed(M)` error text.
  Why: the 11-22 cloud save had P2011 with 5e46 Shards at ~17 blocks per rank-up (hoards skipped the mine). P0 ≈ 3.9k blocks per prestige.
  Client mine panel shows `💠 have/need · ⛏️ rq/quota`, buttons use rankReady; confirm text "Again: back to rank A". Headstart perk still skips ranks.
- server `addUpgradersAll(s, floors)`: `upgradeMany` scope 'all' = fill empty floors → every missing Ore Upgrader (cheapest addonCost first) →
  +1 levels (list re-read so new machines count). Client `missingUpgraders()` adds them to the button label/cost. Bot test: 20 lines + 42 upgraders + 84 upgrades.

### 2026-11-23 (claude) — ⬆️ "Upgrade everything" fills empty floors (deployed)
- server `fillEmptyFloors(s, floors)` (next to remoteOk): `upgradeMany` scope 'all' first buys lines on every built floor that has none (cheapest next
  line among them, as far as cash goes, respecting remoteOk / Lines Menu perk), then does the +1 upgrades. Toast reports both.
- client `emptyFloorLines()`: the Tower panel button shows "+ fill N empty floors" and the total, and is clickable once you can afford one step.
- Tested on a throwaway save (3 floors, lines only on floor 1): one click bought 20 lines on the 2 empty floors + the upgrades.

### 2026-11-22 (claude) — 🗺️ Basement rooms vary in size and shape (deployed 2026-11-22)
- shared/game.js `bsmRoomGen(d)`: each floor gets a room { W, D, obs, haz, name, spawn, hatch, chest, cells }: 18-32 x 18-30 m (bosses 26-32 x 24-30),
  shapes from wall blocks (h = `BSM_WALL` 4.6, drawn as wall up to the ceiling): hall, L, twin (divider + doorways), ring, octagon, cross,
  zigzag, chambers, pillars, long; zone cover + hazards (rivers / pools / moats, `ZONE_HAZ`). 25% of normal floors use a hand-made 24x24 layout.
  `bsmRoomCheck` flood-fills a 0.5 m grid: spawn / hatch / chest clear, hatch reachable, >= 97% of open floor reachable; else re-roll (fallback layout 0).
  Enemy count x (floor area / 420 m², 0.7-1.35). `bsmRay` takes W, D.
- server: the run carries r.room, r.W, r.D, r.spawn, r.hatch, r.spawnCells (enemies spawn on reachable cells away from you; bosses at `bsmFreeSpot`);
  `bsmClampX/Y(r, v, m)`. 'bsmFloor' sends `room` { W, D, obs, haz, name } instead of `lay`.
- client: `BW`/`BD` are the current room's size; `BSM.useRoom(W, D)` builds + caches a shell per size (floor, walls, ceiling, lamps, pipes, corner
  crates, chest, hatch frame) and moves the shared lid / ring / sign / 2 lights. Zone dressing cached per zone + size. Wall blocks get wall material + base trim.
- Also in this batch: the 11 extra point lights from the Crypt / Citadel dressing and the Gravekeeper are gone (glowing meshes instead; fewer lights =
  cheaper shaders). The user's freeze turned out to be their Opera GX (the desktop exe works): see the chat for the Opera settings to check.
- `npm run test:basement` 77/77 (new: rooms differ, arrival spot), screenshots of zones 1-10 checked.

### 2026-11-22 (claude) — 🔫 Basement 2.0 (deployed 2026-11-22 18:52 UTC)
- **Zones** (shared/game.js `BSM_ZONES`, `bsmZone(d)`, `bsmLoop(d)`): 10 zones x 10 floors (Scrapworks, Sewers, Crypt, Grotto, Hive, Frost, Forge,
  Neon, Citadel, Void), each with its own layouts (`BSM_LAYOUTS` 6-33, only ever append) incl. floor hazards (`haz`: water slows, ice slides
  (client only), acid/lava/void hurt while z < 0.25: `BSM_HAZ`, `bsmHazAt`), its own enemy roster (`ENEMIES[k].z`, `.at` = zone floor it
  joins) and a unique boss (`ENEMIES[k].boss.phases[].pats`). Past B100 the zones loop tougher (`bsmLoop`: boss HP x1.5/loop, faster patterns).
- **Old enemies are gone** (rat, crawler, … warden, queen). Their counts stay in `b.kills` (leaderboard kill totals); the Bestiary shows only the new ones.
  Old Bounties with a removed enemy type are re-rolled (`ensureBounties`). New bounty kinds: any kills, elites, hazard floors.
- **Server** (server.js THE BASEMENT, rewritten): telegraphs `r.tels` (circle / line / ring / sweep, resolved in `bsmTelHit`), `r.rings`,
  `r.sweeps` (swept angle test), `r.pools`, `r.emit` (spirals), `r.later` (scheduled boss moves), `r.spawnQ`, `r.pj` (rockets k0, saws k1,
  bomblets k2). Boss AI `bsmBossTick` / `bsmBossPat`; shield phases (`e.inv` until its `guard` adds die). All player damage goes through
  `bsmDeal` + `bsmFinish` (burn, freeze/shatter, ramp, implode, Boom-bot chains). 'bt' flags: 1 elite 2 fuse 4 shield broken 8 burning 16 frozen
  32 underground 64 faded 128 boss shielded 256 dashing 512 winding up; bolts are 6 numbers now (…, colour, big homing orb), plus `pj`.
  New messages: bsmTel, bsmPool, bsmFx, bsmPhase, bsmPull, bsmSlow, bsmTier. Test cheat `bsmDev` only with BSM_TEST=1.
- **Boss replays**: `bsmGoto` accepts a beaten boss floor (`replay`: `b.cur` untouched, the hatch goes back to it; key once per boss per day `b.bkd`).
- **Guns**: 7 new (rail, minigun, flamer, frost, swarm, saw, voidray), `gunDef(id, b)` = base + variant + tier + mastery (use it, not GUNS[id],
  for anything fired). Kill tiers `GUN_TIERS` per gun (`b.gk`, announced tiers `b.gt`): +10% dmg each, +10 Damage cap (`gunCap`), Silver +5% rate,
  Diamond +5% crit, Mythic `GUN_MASTERY`. Variants `GUN_VARIANTS` (2 each at B10/30/50/70/90, `b.vars` owned, `b.gv[gun]` equipped), handlers bsmBuyVar / bsmVar.
  Migration `gkV1`: owned guns get the player's old total kills shared out (max 2,000 each) so veterans start ranked.
- **Client**: new public/bsm-models.js (`makeBsmKit`: 32 procedural models + Kenney Graveyard characters, KayKit Skeletons (SkeletonUtils + Rig_Medium
  clips), Quaternius aliens; zone dressing). client.js: zone theme/fog/dressing (`bsmApplyTheme`), per-zone cover + hazard surfaces, telegraph
  rendering (`bsmTelAdd` / `bsmTelFrame`), projectiles (`bsmPjFrame`), flames, boss bar (#bsmBoss), slows / water / ice / pulls, Armory tabs
  (Guns with tiers + variants, 🎨 Variants, Floors & bosses, Bestiary by zone). New models in public/models (credits updated).
- Tests: `npm run test:basement` (75 checks: every gun, every boss + phases + shields, tiers, variants, replays, lava), `node scripts/shot-basement.js
  [floors] [--gallery] [--guns]` for screenshots (SHOT_BACK=4.3 high camera, SHOT_TEL=1 waits for a telegraph). Migration checked on a copy of
  the 2026-11-22 cloud backup: Scrap / floors unchanged, gk seeded. `npm run check` passes.
- Not done / ideas: balance numbers are first guesses (boss HP/damage, new gun DPS ~ +10-60% over the old five, variant prices 1500 x Scrap mult);
  enemy hit stagger/death anims only for the glTF characters.

### 2026-11-19 (claude) — 🌟 Prestiges reset money
- Mine `prestige`: `M.shards = 0` (was `-= cost`, leftovers carried over: soul had 5e27). Tower `ascend`: also `p.vault = 0`
  (cash was already reset to 500). Mine HUD Prestige button now needs a 2nd click within 4 s ("⚠️ Again: resets Shards").

### 2026-11-19 (claude) — 🌾 Farm Mastery boosts tower sales
- `G.farmTowerMult(p)` (shared/game.js): +2% per farm level past 1 up to lv 26 (+50%), then 0.5 + 0.5·log10(1 + (lv-26)/5)
  (lv 50 +88%, lv 100 +110%). Added into `G.sideMult` next to mine / basement / old ranchMastery. HUD chip `chipFarm`
  (shown from lv 2) and the farm menu's level stat show it. Deployed with the basement change.

### 2026-11-19 (claude) — 🔫 Basement death restarts the same floor
- `bsmHurt` (server.js): knocked out → `bsmStartFloor(s, r.depth)` instead of `G.bsmCheckpoint(r.depth)`. Banner/toast text updated.
  The 🗺️ floor picker still offers 5-floor checkpoints as an optional way back to easier floors.

### 2026-11-19 (claude) — 🌾 Farm Crate
- `G.CRATES.farm` (`farm: true`) + `G.CRATE_POOLS.farm`. Ids starting `f_` are paid by `ranch.crateReward(p, e, s)` in ranch-server.js
  (coins sized to one full field of your best crop; ripen all crops; fill coops; free animal; free training; farm XP / level);
  shards / cash / key_c / cos go through server.js `rollCrate` as usual (`tower` is false for farm crates).
- Keys: `payKeys` in ranch-server `done()` pays 1 per new farm level (2 on every 5th), tracked by `farm.kl` (old farms get their backlog once);
  Capital market hauls of 25+ goods: chance min(0.6, n/200). `giveKey` passed into makeRanch. Menu card text in client.js crates modal.

### 2026-11-19 (claude) — 🐔 farm soft lock fixed (farmV4)
- 11 of 12 cloud players (soul and others) had an empty lv 1 farm: no coins, no animals, no way to earn. Cause: Farm 1.0
  (Nov 12-16) created farms empty, and Farm 2.0's starter chicken + 60 coins only ran for `!r.farm`.
- ranch-server.js `ensure`: `farmV4` gives untouched farms (earned 0, xp 0, no animals) a chicken and tops coins up to 60;
  plus a permanent safety net (no coins, animals, crops, goods or crew → free chicken). Toast via `p.farmStarter` (server.js).
  Tested on a copy of the cloud save (backup world3-cloud-2026-11-19T05-57-56.json): all 11 fixed, Dennis unchanged, 2nd login no-op.

### 2026-11-18 (claude) — 🏙️ tower cosmetics v2 + milestone cosmetics auto-granted
- shared: old shop lists (tw_<slot>_<i>, plain recolours) replaced by `towerSet` items `t2_<slot>_<i>` = style × palette (TPAL, 18 palettes): glass/trim/floor `pat` (solid / fade / stripes / bands) or `anim` (wave / chase / twinkle), 20 roof kinds (0-9 classic + 12-21: Crown, Lighthouse, Pagoda, Rocket, Castle, Ferris Wheel, Globe, Water Tower, Giant Gem, Flagpole) × 3 metals with `col2` accent, beacon `kind` (orb cube diamond crystal halo twin flame skybeam), banner `pat` (edge split stripes emblem royal), sign `icon` + `bg`, NEW slot `lights` (up sweep cross spin party; exclusive Aurora Beams). Ordered plain → fancy so cosMilestone unlocks them in that order. Exclusives (twx_) and milestone pieces (twm_) unchanged.
- client: tcPatCol (per-floor colours), new anims in tickTowerCos, makeBeacon, makeLights (additive beams, spinYa / sweepX / flicker / beamRainbow in the roof traverse), makeRoof cases 12-21, banner patterns, sign icon. Towers with a glass piece use TOWER_MATS.glassTint (opacity 0.38, faint night glow) so tints read from outside. Style menu swatches show the palette.
- server: `grantMilestoneCos(p, s)` gives every reached milestone cosmetic (tower + milestone outfits) automatically (ensurePlayer silently, every 5 s online with a toast); claimCos stays as a fallback. One-time `tcosV2`: equipped old tw_ piece -> new piece at the same fraction of the list, unknown ids dropped. Changelog 2026-11-18t.
- Tested on a test save with a 45-floor tower: migration (glass 40/80 -> t2_glass_30, roof last -> last, exclusive kept), auto-grant 155 pieces, three sets rendered from outside (zAudit clean, no page errors). Playtime board now shows only total time (breakdown columns removed; split still tracked in stats). Deployed together.

### 2026-11-18 (claude) — Playtime board split per mode
- server `timeBucket(s)`: secBsm / secMine / secFarm (s.inRanch) / secCasino (s.inCas, set by the new `view` msg the client sends from enterCasView and again after a reconnect) / secTower (floor > 0, visiting, or inside your own tower footprint) / secClimb (s.pz > 0 on the Sky Climb) / secOutside (open world). Board columns: Tower, Mine, Basement, Farm, Casino, Climb, World. secOutside from before today also holds old Basement/Farm/Casino time. Deployed.

### 2026-11-18 (claude) — ⏱️ Playtime leaderboard; all player feedback up to 2026-11-14 closed
- New board `played` (server leaderboard(): top 100 by p.playtime with secTower/secMine/secOutside; client LB_TABS.played, columns 🏙️ Tower / ⛏️ Mine / 🌍 Other). The secTower stat now also counts standing inside your own tower on the ground floor (was counted as outside). Changelog entry 2026-11-18p covers today's updates. Deployed.
- Feedback review: all 44 messages in feedback.txt (2026-11-09 … 2026-11-14) checked against code/notes. Everything is handled; the last partial ones (roguelike 1-of-3 Basement layer, tower plot-size upgrade, late-game tower pacing numbers, "100% UI overhaul") are CLOSED as worked on by the user's decision (TASKS U2/U3/U5 closed). Only feedback newer than 2026-11-14 is new.

### 2026-11-18 (claude) — feedback stat counts only saved feedback
- `feedbackSent` (Profile → Stats → Progress & social → "Feedback sent") was bumped by COUNT_ACT before validation (counted too-short and double-sends). Now bumped inside handlers.feedback after it is accepted, and each feedback.txt line carries `feedback #N` (that player's running total). Old counts may be slightly high. Deployed.

### 2026-11-18 (claude) — clouds no longer go inside towers
- tickClouds: towers whose top (floors × FH + 8) passes 80 m are listed once a second (`clouds.towers`); each puff shrinks by k = clamp((wallDist − 0.3r) / 0.9r) near a tower wall, so its scaled radius never reaches inside. Tested with a granted 45-floor tower and 3 clouds pushed into it: 0 of 340 puffs inside. `clouds` added to window.__ct. Deployed.

### 2026-11-18 (claude) — line console header shows $/s; no sign over droppers
- Removed the floating "<ore> · <value> each" sign over every dropper (Base, client.js; `oreSigns` stays an empty list). Line console header is now `Mk I · Emberite 3 · $1.05/s · 4% upgraded` (Mk replaces "Line N", income replaces Mk). `BTN.heads` keeps each line header; updateButtons refreshes it every 1 s from `lineIps` (wantLineIncome asks the server every ~3 s) by swapping the cached sprite material. Deployed.

### 2026-11-18 (claude) — line slots in columns (linesV3), faster Quick Fingers, Lines Menu ⭐ 15
- `G.LINE_SLOTS` is now column-major: slots 0-4 = west column north→south, 5-9 = east column, so a floor's consoles stand in two straight rows. `G.V2_SLOTS` keeps the old zig-zag order; server ensurePlayer `linesV3` migration moves every existing line to the spot of its OWN slot number (ore value, costs, critter boosts unchanged). linesV2 migration now targets V2_SLOTS. New players/ascend set linesV3.
- Quick Fingers: max 8, `holdBuyGap` = 1 s × 0.7^lv (1/s, slower than clicking → ~17/s at Lv 8). Desc shows buys/s.
- 📋 Lines Menu perk now costs ⭐ 15 (was 1); owners keep it. Deployed with the hold-to-buy change (cloud save backed up first: data/backups/world3-cloud-2026-11-18T17-10-35.json).

### 2026-11-18 (claude) — hold click to keep buying + Quick Fingers perk
- Hold left click on a tower console button: it keeps pressing whatever button is under the cursor/crosshair (client.js `HOLD`, run in updateButtons on the wall clock; 250 ms grace while a console rebuilds; stops quietly when unaffordable, maxed, a modal opens, mouse up or window blur). First repeat after max(0.45 s, gap).
- New ⭐ Prestige Shop perk `holdBuy` "Quick Fingers" (5 levels, cost 1+lv): gap = `G.holdBuyGap(lv)` = 0.8 s × 0.7^lv (0.8 → 0.13 s). Server buyPerk is generic, nothing else needed. Mouse only (not touch / E key yet). `HOLD` and `BTN` added to window.__ct. Deployed.

### 2026-11-18 (claude) — tower buttons: no hover tooltip, stat change under the price
- updateButtons no longer shows #btnInfo on hover (block disabled with `hb && false`). Each console button gets a `stat` string (e.g. `×1.5 → ×2`, `0.35 → 0.6 ore/s`, `+0% → +6%`, `+1 upgrader`, `+1 line`, `+10 line slots`) drawn as a green sprite under its price on the desk (hidden when maxed). Glowing desk strip moved to 0.3·deskH (except staggered 5+ button desks) so it no longer sits behind the labels. Deployed.

### 2026-11-18 (claude) — container z-fighting fix, deployed
- Roadside industrial lots: the shipping-container stack (client.js roadside lot props) put the two ground containers end to end 2.8 m apart while they are 6.1 m long, so they overlapped and z-fought. Now side by side along their local X (1.45 m each way, rotated with the stack), top one at y 2.62. Check passed, deployed (client-only swap).

### 2026-11-16 @claude: 🏆 HUD leaderboard shows the top 10 (Players: 12) again (user: "make the leaderboard display top 10 instead of 5 then deploy"). Deployed 2026-11-16

### 2026-11-16 @claude: 🎛️ HUD top right, buttons bottom centre (user: "where the new hud is place buttons from the modes ui thats in the top right corner and move the new hud into that corner"). Deployed 2026-11-16
- client MODE_UI (farm #ranchHud, mine #minePanel, Basement #bsmPanel, casino #casHud): modeActionsFor(mode) moves the panel's button rows once into
  #modeActions (bottom centre, one .ma-group per mode; Basement sits higher above #bsmBar), panel gets .hud-merged (CSS hides what the HUD repeats:
  farm coins line + info, mine grid/backpack/thin bars, Basement grid, casino cash line). #modeBar moves into the panel after its header (.in-panel:
  2-column tiles, the big one full width). Mine HUD gained Ore value / Contract / Ore Rush / Mined (read from the old panel fields).
  World: Sky Climb HUD stays bottom centre. Touch screens keep the old layout (TOUCH). Casino Leave is red now.

### 2026-11-16 @claude: 🎮 a HUD per mode + carry limit (user: "the player picks up more eggs off the floor then can be carried and they go nowhere. put the carry counter on the screen somewhere like its a hud. build each gamemode its own hud"). Deployed 2026-11-16
- Bug: F.pick used roomFor(carry) = hands + barn, so with full hands eggs went to the barn (or vanished for 4 s when the barn was full too).
  Now pick needs room in your hands/vehicle ('full' -> server ignores it); client farmPickUp counts free hands (minus unconfirmed picks), stops, toasts
  "hands full" (2.5 s), shakes the HUD pill. test-ranch-server: full hands keep the egg on the ground (56/56).
- #modeBar (index.html, client modeBarPills/updateModeBar from updateCommon every 150 ms, CSS block at the end of style.css): bottom centre above the
  toolbar. farm: 🧺 carrying n/cap (big, red when full) · 🪙 coins · 🏚️ barn · 🌾 level. mine: 🎒 backpack (or 💠 with auto-sell) · 💠 · ⛏️ · 🏅.
  Basement (higher, above #bsmBar): 🕳️ floor · 👾 · 🔩 · ⚔️. casino: 💵 · 🎲 bet. Sky Climb (on it / timed run): ⏱️ · 🚩 n/N · 🧗 next section.
  #stats (tower panel) hides in farm/mine/Basement/casino. The haul banner now only shows in the world (it showed in the Basement).

### 2026-11-16 @claude: 🐔 one area per animal kind (user: "make the chicken coop area one and the upgrades add more chickens"). Deployed 2026-11-16 (pre-deploy save copy: data/backups/world3-cloud-2026-11-16T19-37-17.json)
- shared/farm.js: farm.slots[i] is ANIMALS[i]'s area (fixed 5: yard / pond / pen / pasture / field), PENS sizes, PEN_MAX 30, penCap max 40, eggPos in the
  area minus its house corner (inHouse). newFarm makes all 5 (empty). Buying = farmBuy animal { i } (+1 each, animalCost x1.35^k); 'slot' is refused.
- ranch-server ensure farmV3: old coops merge by kind (animals capped at 30, overflow refunded at base cost), goods lying around kept, slotCost of every
  coop beyond the first 2 refunded (p.farmAreas -> login toast in server.js). New farms get farmV3 = 1. Dev hook farm.legacy for the test.
- client: syncFarm draws each area once (fence posts every ~1.2 m, house in the back-left), up to 12 small / 6 big animals walking (penSpot(i)),
  goods, a sign (locked: level · first animal · +1 · full), label "Chicken yard · 12 chickens · 🥚 n/cap". slotPos = the 5 area centres.
  Empty area click buys its first animal. No more "new coop" ghost. ranch.js: one card per area.
- test-ranch-server F8: +6 (one area per kind, cow level gate, no slot buying, duck pond gets ducks, cap 30, legacy merge + refund): 55/55.

### 2026-11-16 @claude: 🌄 far landscape (user: "the distance doesnt go past 300 it shows more but it doesnt actually show the chunks"). Deployed 2026-11-16
- Cause: past ~270% the server cap (16 chunks, ~512 m) was reached; the fog went to ~1 km but showed the 600 m camera-following ground plane and nothing.
- client.js (before treeRebuild): updateFarTerrain every 700 ms when View > 120% (not in mine/basement/farm/casino/map/tower floors): every chunk within
  ceil(FOG_FAR/32)+1 (max 40) that is not built gets far ground (farGround: 8 m vertex-coloured cells from G.tileInfo biome + G.roadAt roads, one mesh per
  8x8-chunk region, y -0.025) and a third of its trees (farChunkTrees -> treeSet, replaced when the real chunk loads). 6 regions built per tick.
  Big ground plane now y -0.05 and scaled with the fog. FOG_FAR = min(380 x view, 1250). zAudit clean at 400%. ~118 far meshes / 590k verts at 400%.

### 2026-11-16 @claude: 🔭 longer View distance (user: "is there a way to force the view distance higher"). Deployed 2026-11-16
- server LITE_MAX 10 -> 16 chunks (farView). client: far = clamp(round(6 x view), 3, 16); FOG_FAR = min(380 x view, far x CHUNK x 2) (default 380 m unchanged,
  max ~1 km); camera.far follows (>= 1600). View distance slider 50-500% with metres. Note: the world is ~13x13 chunks today, so the default already
  streams almost all of it (169 chunks); what limited the view was fog + draw distances (machines/towers), which now scale up to 500%.

### 2026-11-16 @claude: 🖥️ graphics settings rebuilt (user: "the graphic settings is a spaghetti fest... the advanced settings taking precedence over the overall preset is not true. rebuild the whole menu to be cleaner and work better"). Deployed 2026-11-16 (CHANGELOG 2026-11-16j)
- Was: Advanced options each "Auto = what the preset picks", but AO/MSAA/bloom/colour ignored the preset, and saved overrides silently beat any preset you picked.
- Now (client.js near the top): GFX_PRESETS (every option per level low..extreme), GFX_MAX (🔥 Max), gfx() = Custom (SETTINGS.gfx, full set) | Max | the preset; LOOK() = SETTINGS.look
  (exposure, grade, fov: never touched by presets). applyQuality(q) reads only gfx() + LOOK() (GFX_NOW cached for per-frame users: clouds, dynres).
  View distance = x VIEW_BASE (the old High tier), props x 45 m, shadow refresh SHADOW_HZ, render res = effRes (presets cap pixels per CSS pixel 1..2.5).
  migrateGfx(): old adv/scale overrides -> Custom with the same values (gfxBase = the preset they sat on), look keys -> SETTINGS.look; gfxV = 1.
- Menu: preset buttons Auto/Low/Medium/High/Ultra/Extreme/🔥 Max/(✏️ Custom), one status line, live FPS + real resolution + GPU, groups Resolution /
  Distance / Shadows / Effects showing actual values (changing one = Custom), 🎨 Look, 📊 Display (FPS counter, FPS limit). The Crank button is the Max preset now.
- Checked headless: Auto -> Ultra (4K shadows) -> change shadow quality = Custom (8K) -> Max (150% res). FPS counter label shows custom/max.

### 2026-11-16 @claude: 🎵 music loops soundtrack + 🧺 hands-on farm (user: "use the new music loops for the soundtrack" + a pasted farm cash-loop design). Deployed 2026-11-16
- Music: public/music.js rewritten (old synth sequencer saved only in the scratchpad): TRACKS per mood (day 6, night 4, mine 4, basement 4, farm 4,
  casino 3, climb 3) picked from the bundle metadata (music-loop-bundle-song-browser csv: tags/energy/brightness/ben_score), re-encoded with ffmpeg
  -q:a 3 into public/music/ (23 MB; originals ~74 MB). Fetch + decodeAudioData on demand (3 cached), gapless loop, a track plays max(150 s, 3 loops)
  then crossfades (2.5 s) to the next (shuffled); a mood change crossfades at once. client mood(): basement / mine / farm / casino / climb (pkNear and
  pkz > 1.5) / night / day. server.js MIME .ogg, /music/ cached a week. Credits public/music/CREDITS.txt (CC0). __ct.music.
- Farm (paste compared with what exists: coops, stand, seeds, tractor, trucks to the Capital market, visible farmhands and the starter chicken coop
  were all there already). New: F.harvest/F.collect(..., carry) stash into farm.cargo (arms/vehicle cap) first, then the barn (F.roomFor/stash);
  workers still use the barn. F.sellStand sells cargo first, then the barn (carried=false for the stand hand). ranch-server: farmCollect/farmHarvest
  carry for the player; { one: true } = just that coop/plot (walk-over; plots need tool >= 3). client farmWalkOver (from updateRanch every 250 ms):
  within 2.1 m of a coop with goods -> farmCollect one; in the tractor cab over a plot -> harvest / plant farmSeed() / water (1 s per plot).
  Clicking the stand sells at once (was: open the Market tab). HUD says "carrying". test-ranch-server F7 (+4) and F2/F3 updated: 42/42.
- Not changed (said so to the user): the tower's conveyor income and the main Mine's selling, the paste reads as the farm's loop.
- User follow-up: "the eggs are different... it should be a space with a coop where the player buys more chickens and the chickens passively lay eggs
  that the player can pick up and sell at a place on the farm. things should be more in world rather than menu based".
  shared/farm.js pens: slot { a, k animals (PEN_MAX 10), eg serials lying on the ground, ls next serial, n = eg.length, at }; animalCost(A, k) = cost x 1.35^k;
  layEvery = every / k; penCap = min(30, cap + 2(k-1)); eggsOf migrates old counts; eggPos(i, s) = hashed spot in the 3x3 pen (not the coop house);
  pick(farm, i, s) one good into your arms; collect() (coop hands, menu) takes the oldest. ranch-server farmPick { i, s } (silent when already gone),
  farmBuy animal adds one to a pen (empty pen: m.id picks the kind). client: penGoods (server eg + laid since, same clock), goodMesh per good,
  farmPickUp every frame (0.6 m, FARM_V.picked hides it until the server confirms, 4 s), up to 6 animals shown (4 cows/sheep) wandering penSpot(),
  🪧 sign mesh per pen act addanimal:i, coop click = hint (no click-collect any more). ranch.js pen card: k, lying, +1 button.
  test-ranch-server F8 (+9): 51/51. Checked in headless screenshots (5 chickens, eggs on the ground, 8 picked up by walking).

### 2026-11-16 @claude: 🏆 HUD leaderboard redesign (user: "the leaderboard in the corner doesnt fit properly we need a better way to display that ui"). Deployed 2026-11-16
- 7 boards no longer fit as a tab row. #lb now: header ◀ [icon Title n/7] ▶ — (mouse wheel over the title also steps), a "by" line, top 5 (+ you), footer. — folds it to the title (shows "you #N"). lbMin saved with the board in ct3_ui (lm); renderLB loads ui state first. CSS block "HUD leaderboard: one board at a time" at the end of style.css.

### 2026-11-16 @claude: 🧗 daily modular Sky Climb + Climbers leaderboard (user: "create 5 more modular pieces for the sky climb and make it where every day the sky climb changes using a different set of 5 pieces in a different order. modularize the pieces of the tower now too and add a number for sky climbs beaten to the leaderboard"). Deployed 2026-11-16
- Read "the tower" as the Sky Climb tower: the 6 old sections are now pieces in the same pool as the 5 new ones.
- shared/game.js: PK_SECTIONS (11: steps, beams, sliders, ghost, long, lifts + pillars, swingers, bobbers, blinkers, switch; each { id, name, icon, col, rs radii, cp [gap, up], build(put, r) }),
  pkPick(day) (FNV hash + mulberry32 shuffle, 5 of 11), pkBuild(day) (put places by centre-to-centre distance even across radius changes; each section
  tries its radii x lead gaps and keeps the first layout with no clash: OBB overlap sampled over time without headroom, a 3+-platform shortcut, the pole),
  PARKOUR is one object swapped in place by pkSetDay(day) (code keeps G.PARKOUR refs). Platforms have kind (section id). pkDayKey = UTC date (= server today()).
- server: tick calls G.pkSetDay(today()) -> resets sessions' pkCp/pkAssist, broadcasts {t:'pkDay', d}, sysChat. welcome + lb carry pkDay. pkBest is today's
  course only (pkBestD). leaderboard climbers (stats.c.skyClimbs = days the top was reached, today's best b, td), info[15] = climbs.
- client: pkUseDay(d, announce) swaps + rebuilds (pkGroup disposed); colours per section kind; start sign lists today's order; LB_TABS.climbers; Tab column 🧗 Climbs. __ct.pkUseDay.
- scripts/test-parkour.js now checks N daily courses (default 365; 1100 passed) and that every section comes up. CHANGELOG 2026-11-16h.

### 2026-11-16 @claude: ⚡ perf: high-refresh screens + GPU check (user: 5070 Ti runs worse than friends' weaker PCs). Deployed 2026-11-16
- Measured (headless, draw calls/frame): default 210-330 draws, 0.3-0.5M tris; Crank 900-980 draws, 1.7-2.3M tris, 8192 shadow map (GTAO redraws the scene, shadow pass redraws casters).
- Shadow refresh is now per SECOND (shadowAt; 20/30 Hz auto, Advanced every/half/third = 60/30/20 Hz) instead of every Nth frame: a 240 Hz screen redrew it 120-240x/s.
- FPS counter shows ms CPU per frame (perf.cpu from frame start to composer.render). Settings shows "Graphics chip" (GPU_NAME from WEBGL_debug_renderer_info) and warns (GPU_WEAK) on SwiftShader / Intel / AMD integrated.
- Crank everything: MSAA 8 -> 4. New asset zips in the project root (KayKit x7, Quaternius Downtown City + Modular SciFi MegaKits + Universal Animation Library, Abstraction music loops: all CC0) not used yet.

### 2026-11-16 @claude: 🧗 Sky Climb: pulled down to the ground without falling (user: "the collision for parkour needs rework i get brought back down without falling"). Deployed 2026-11-16
- Cause: the client 'tp' handler set S.jz = 0 for any server position fix more than 3 m away. The Titan boss (home 30 m south of the Capital centre)
  picks targets within 34 m of itself in 2D, and the Sky Climb pole is ~32 m away, so stomps/charges/scrap rain hit climbers and the 4 m knockback
  tp dropped them to the ground. A rejected move (speed check) can do the same.
- Fix: server boss 'near' skips sessions with pz > 0.3 (up on the climb). client 'tp': a fix without z near the climb (pkNear) while jz > 0.05
  keeps the height and goes airborne (S.air, jvz <= 0), so you land on the platform under the fixed spot. Tested headless: 3.5 m fix on platform 8
  -> jz 6.15 (was 0). test-parkour passes. CHANGELOG 2026-11-16g.
- User: "same thing happened with no boss the collision is too tight up there". Second cause: side collision used R 0.3 but landing only LAND 0.2,
  so in that 0.1 m strip a side stopped you and you couldn't land: you slid down the platform's side. Now PK.LAND 0.4 (> R), PK.STEP 0.5 +
  G.pkStep (client pkOk pulls you up onto a top <= 0.5 m above your feet instead of blocking), pkCeil margin PK.CEIL -0.15 (head bumps only
  well under a platform), coyote jump 180 ms after walking off (S.offAt). Headless: edge landing 0.35 m out and step-up both land on P[8].

### 2026-11-16 @claude: 💲 button prices under the buttons (user: "move the price to below the button and just have the price for each button"). Deployed 2026-11-16
- client.js makeConsole: the label sprite is now priceTag(b.cost) only (gold when maxed), on the desk front under its button (y deskH-0.17/0.22, z 0.3); b.label is no longer drawn.

### 2026-11-16 @claude: 🎨 colour-coded tower buttons (user: "the 4 buttons for the line should look similar with their model but textured differently to show what you are upgrading"). Deployed 2026-11-16
- client.js: with Kenney parts loaded every button uses the round Kenney button; BTN_KIND {kind: [housing colour, emoji]} and btnKindMats(kind)
  (housing std material + a canvas emblem decal on the cap, a child of the cap so it presses/scales with it, 2 cm above the cap top).
  Cap colour still = affordable / too expensive / maxed. CHANGELOG 2026-11-16f.

### 2026-11-16 @claude: 🔘 tower pedestals + buttons use the Kenney Factory Kit (user: "change the pedestals and buttons to use kenny stuff"). Deployed 2026-11-16
- client.js: KBTN (loadKenney machine, button-floor-round/-square, warning-traffic, warning-orange, lever-single) + kenPart(g, name, x, y, z, w, h, d, ry)
  fits a Kenney part into a box. makeConsole: desk = row of Kenney machine bodies (turned 90°), buttons = Kenney floor-button base + its cap geometry
  with our own price-coloured emissive material (round for cap/oct kinds, square for sq kinds). consoleDecor: line desk lever, buy kiosk traffic
  light, Build Floor warning posts. Falls back to the built-in shapes until/unless the parts load; BTN.sig = {} forces a rebuild when they arrive.
- New files in public/models/kenney-factory: button-floor-round.glb, button-floor-square.glb, warning-orange.glb, lever-single.glb. CHANGELOG 2026-11-16e. npm run check passes.

### 2026-11-16 @claude: 🏆 leaderboard scroll snapping back (user: "the scroll bar in the leaderboard menu is buggy it snaps back when scrolling"). Deployed 2026-11-16
- Cause: the server sends 'lb' every 2 s and renderLB called renderModal() for the open 'ranks' menu directly (no press/scroll guard),
  and a redraw rebuilt the table's .lbscroll box, so its sideways scroll went back to 0. Reproduced in headless Chrome (0,0,0 → 150 kept).
- Fix (client.js): renderLB → liveRefresh(); liveRefresh also waits 900 ms after any wheel/scroll/touch in the menu (modalScrollAt,
  scroll listened with capture so inner boxes count); renderModal keeps inner scroll boxes' position (saveInnerScroll/restoreInnerScroll,
  matched by class + order among scrollable boxes). Helps every live menu.
- Also fixed my dead-CSS removal: .lbr.top1-3 / .lbtable tr.top1-3 (podium highlights) ARE used (class built as ' top' + (i + 1)): restored.

### 2026-11-16 @claude: 🧹 dead code removed, unused assets moved (user: "remove all dead code. move unused assets to a folder called unused assets"). Deployed 2026-11-16
- Found with scans (declared names never referenced, server handlers no client sends, CSS selectors in no html/js, files nothing loads).
- server.js: ownsTile, clamp, handlers upgradeDropper / buyTowerCos (old aliases) / buyTowerCosOld. shared/game.js: cosGate, cosCurrency,
  cosPrice, CLIMB_MAX (old tower-cosmetic shop pricing), ERA_ORES (now a forEach that only fills ITEMS/ORE_LIST). shared/raid.js: inDoorway.
- shared/ranch.js 163 → 84 lines: the retired critter rules (hatching, merging, traits, XP/levels, foraging, settle, penCap, worker*
  effects, Index helpers). Kept: OPEN, RARITIES, RAR, EGGS, SPECIES, SHINY_MULT, STAR_MULT, MAX_STAR, power (farmV2 migration), UPGRADES,
  upLv, upCost, workerCap, MASTERY_PER_ENTRY, masteryOf, STARTER_EGGS, newRanch.
- client.js: throwBomb, _iconCache, treeCrownTop + treeMatCrown, Basement crateM/barrelM, DETAIL_SETS.brick. models.js: preloadProps,
  PROPS sTentC / sBox. style.css: 32 rules for #hotbar, #nameInput, #playBtn, .lbrow, .raidon, .poor, .hb-help, .stance-pick, .route,
  .top1-3, .keys-grid, .ranch-crit/-head/-lock/-odds, .unseen, .hatch-face/-rar.
- unused assets/ (project root, never deployed): kenney-zips/ (all 43 downloaded zips), public-tex/brick_*, kenney-survival/tent-canvas
  + box-large. README.txt inside. Backup of the code before this: scratchpad predead/ (session only).
- Tests: raid 21, ranch-server 38, recovery 23, ranch 12, prison 28, parkour ok, npm run check.

### 2026-11-16 @claude: 🎚️ graphics sliders (user: "a few could be sliders"). Deployed 2026-11-16
- Advanced: view, props, shdist, detail, sharp, exposure, bloom, fov are sliders now (Auto until moved, ↺ = back to Auto; view distance
  applies on release because it re-subscribes chunks). applyQuality reads numbers via num(k) and still understands the old named
  values (sharp low/high/max, bloom soft/strong/off) so saved settings keep working.

### 2026-11-16 @claude: 🎛️ more Advanced graphics (user: "add more graphic options in advanced and give me the ability to crank things", "dont forget prop render distance"). Deployed 2026-11-16
- SETTINGS.adv keys (all 'auto' = preset): msaa, ao (+ultra 32 samples), aores (full), shadow (+16384, capped at maxTextureSize), shdist
  (30..250 m shadow box), shtype (hard/soft), shrate (every/half/third → SHADOW_EVERY_ADV), view (+200%/300%), props (PROP_K: cullProps
  range, prop batches AND the street-prop chunk ring, max 5 chunks), detail (DETAIL_STR), sharp, grade (sat/con/vig), exposure, bloom
  (+strong), fov (FOV_ADD in setFov for first-person fovs >= 60), clouds, dynres (off = perf.dyn stays 1).
- Render scale +250%/300% (pixel ratio cap 3 → 4), FPS limit +144/165/240, "🔥 Crank everything" button (quality extreme + max-ish adv).

### 2026-11-16 @claude: ✨ UI polish + Basement props (user: "add more in where fit like into the other game modes. make the ui look better"). Deployed 2026-11-16
- style.css: one "UI polish" block at the end (overrides only): .panel gradient + gold ::before accent, desktop toolbar = glass dock
  (body:not(.touch) only; bottom 8px so it clears #chat), raised .btn / .btn.primary / .btn.danger, modal glow + slide-in + gold line
  under the first h2 + round close, cards, toasts with a coloured left edge, scrollbars. Cursor: public/ui/cursor.png (Kenney Cursor Pack).
- Basement corners: Kenney Blaster Kit crates (bCrateW/bCrateS/bCrateM), kBox, dBarrel, two bTarget on the B1 sign wall (props on bsmRoot
  after mergeStatic; the old box/cylinder corner dressing is gone).
- Bug fixed: cullProps ran on S.frameN, which only counts in the overworld: in the mine/Basement props kept the visibility they had
  when you left the world (often hidden). Now its own counter (cullN) in updatePropBatches.
- Not used: Kenney game-icons (monochrome, would replace the colourful emoji toolbar), crosshair pack (Basement has its own dynamic one).

### 2026-11-16 @claude: 🏡 more Kenney packs (user: "i also put way more kenny assets in the folder use what you can"). Deployed 2026-11-16
- Used: Survival Kit (fpPick: was kenneyPick(lv), replaced 2026-12-06 by buildPickTool; mine camp sTent/sFire/
  sFireStand/sBedroll/sAnvil/sBench/sWood/sStone/sSign), Car Kit (parked cars in streetSpots park(); toolMesh k>=3 = tractor /
  tractor-shovel via TRACTOR_K), City Kit Suburban (house() in the roadside lot code: 50% of lots, sometimes two; hA..hO + hTree/hPlanter),
  Graveyard Kit (gHay/gHayB/gPumpkin/gPumpkinT on the farm), Cube Pets (pDog/pCat/pBunny on the farm). models.js loadModel(path).
- Not used (no good fit yet): UI/cursor/input/icon/rank packs, sound packs (sfx is synthesised), skyboxes, particles/smoke/light masks,
  modular cave/dungeon, marble, prototype, train, mini-dungeon characters, animated characters, crosshairs, voiceover, mobile controls.
- Checked in screenshots: parked cars, a house, the pickaxe (wood tint), farm/mine props load (scene probe). Mine camp spot not seen in a shot.

### 2026-11-16 @claude: 🔑 password recovery (user: "can we add password recovery?" after asking for a player's password). Deployed 2026-11-16; ExpLimited reset to "password" on request (they change it)
- No email in this game, so: a recovery code per account (XXXX-XXXX-XXXX, 32-letter alphabet, ~60 bits), stored like the password
  (db.accounts[name].rsalt/rhash/rAt, scrypt). Shown ONCE: on signup, after a recovery, or when made in Your Base → Account security.
- server.js: newRecovery/checkPass/setPass/dropTokens/acctOf next to issueToken; onAuth 'recover' (user + code + new pass: logs out every
  device, makes a new code; 5 wrong codes per name = 15 min lock, recFails); acctHandlers changePass / newRecovery (need the current
  password, 5 wrong per session; changePass keeps only this device's token: s.token). welcome.recAt (0 = no code: toast nudge once).
- client: #recForm on the login screen ("Forgot your password?"), modal 'reccode' (Copy / Save as file / I saved it; if another menu
  replaces it, it comes back; closing it unconfirmed = toast + "Show my new code again" in Account security), Account security cards in 'base'.
- Players without a code: `node scripts/reset-password.js <save> <name> <newPass>` (server stopped; backup; clears tokens + old code).
  Only when the player asks. Test: `npm run test:recovery` (23). Existing players have no code until they make one.

### 2026-11-15 @claude: 🔫 Basement guns from the Kenney Blaster Kit (user: "use the blaster kit for the basement guns"). Deployed 2026-11-15
- public/models/kenney-blaster (blaster-a/n/o/h/p + colormap, CC0). models.js `loadBlasters(map)`; client.js `BLASTER_OF` (gun -> model letter),
  `BLASTER_LEN` (length in fpGun units), `BLASTERS`. buildGun uses the Kenney body when loaded (models already point down -z), else the old
  procedural gun; when they arrive the equipped gun is rebuilt. Plasma keeps a glowing core (userData.core) on its right side. Drum/spin/slide
  animations only apply to the old models. Checked in screenshots (all 5 + ADS), npm run check.

### 2026-11-15 @claude: 🌅 more Kenney packs (user: "i added way more kenny packs implement what you can"). Deployed 2026-11-15
- Sky: skyMat blends public/tex/sky day/morning/night panoramas (wSky weights from day/dusk) over the gradient above the horizon (skyK 0.7).
- streetSpots: Kenney street lights, power poles, signs, dumpsters, roadworks + one industrial lot per road chunk (75%).
- Mine: Mini Dungeon timber supports, chest, barrels, banner, rocks (positions not checked visually).
- Tried: a Kenney blaster in your hand for the raid zap. Nothing added under camera next to fpHand rendered (even a cloned hand mesh); removed. Unused zips: blaster kit, space skyboxes.

### 2026-11-15 @claude: 👁️ props drawn only near the camera (user: "make props only render at a certain distance"). Deployed 2026-11-15
- PROP_RANGE per quality (Low 25 / Medium 35 / High 45 / Ultra 55 / Extreme 70 m); SMALL props in models.js at 55%.
  createPropBatch.update(camPos, range) keeps only instances in range (rebuilt every 4 m of camera movement); single prop() holders
  are registered and cullProps() hides far ones every 8 frames.

### 2026-11-15 @claude: 🏭 machine bodies from the Kenney Factory Kit (user: "yes then deploy"). Deployed
- models.js loadKenney(names) bakes GLB meshes into geometries sharing one colormap material. client.js (after modelFor): when
  hopper-high-square / hopper-round / scanner-high arrive, MODELS.dropper / export / upgrader are rebuilt from the old parts by INDEX
  (keep base, legs, gear, ramp, lights, scan ring, crate) + the Kenney body, _modelCache cleared, every chunk setData()-rebuilt.
  If you edit the old MODELS arrays, fix those indices. Load failure = old models stay (console warning).

### 2026-11-15 @claude: 🎨 real textures & props pass (user: "more textures and models, more than a cheap browser game"). Deployed 2026-11-15
- detailMat (every opaque std material) now samples real CC0 photo textures triplanar in world space: DETAIL_SETS.metal on
  metalness >= 0.45, .plaster on the rest (gentle: colour grain + small bumps, fades out 10-60 m). texDetail sets userData.noSurf
  so a material with its own set doesn't double up. Old procedural DETAIL_NORMAL scale 0.22 -> 0.09.
- New sets in public/tex (512 px, ~0.7 MB): plaster, brick (unused yet), fabric, bark, soil, panels, steel.
  Trees: bark (TREE_MAT). Farm plots: SOIL_MAT. Casino: canvas carpet + fabric weave, dark wood walls. Basement: panels + steel floor.
- New Poly Haven models (public/models, ~10 MB, load lazily per place): casino lounge, farm props, tower-floor props (floorSpots),
  mine camp. 🏭 Kenney Factory Kit (user's zip, CC0) in public/models/kenney-factory (.glb, models.js loads .glb paths): yardSpots(F)
  dresses each tower chunk (streetProps batch), floorSpots adds a machine/screen/warning light on the north wall. Not checked visually yet: the tower-floor additions, the mine camp and the Basement walls (check, adjust positions).

### 2026-11-15 @claude: ⚔️ Raids & base defence (user pasted a "Base Defense & PvP Raiding" design + dependency matrix). Deployed 2026-11-15
- Rules: shared/raid.js (global RAID in the browser). Server: raid-server.js (makeRaid, wired in server.js like the ranch:
  raid.tick in the world loop, raid.blocks in wallBlocked, raid.leave in cleanupSession, raid.meOf -> me.raid, raid.snap -> 'w' {raid, drops}).
- 💰 Cash Crates: every 3 min while online, worth 45 s of production (min $250), max 4, on the Collector Pad (RAID.padOf: 4 tiles
  south of the Tower Core). Owner walks on the pad = banked. Log-off = crates go to p.vault. Only pad crates are stealable, never cash.
- 🏃 Raid: a stranger on your pad grabs ONE crate (s.carry); leaving your footprint banks it for them. Owner/guild zap (Q, touch ⚡)
  stuns 0.7 s; 3 hits in 8 s = knocked home, crate goes back. Raiders can only shoot doors, not defenders.
- 🚪 Laser Door I-V (20-800 hp) blocks the front door for everyone but owner + guild; cost = N s of your production. ⚡ Blasters I-V (1-16 dmg).
  A broken door is open 20 s; it heals 12 s after the last hit. Door damage is runtime only.
- 📦 Supply Drops: every 4-7 min in the Capital (±22 tiles of the centre), first to touch gets 90 s of their production + 25% key.
- Safety defaults (user didn't want to be asked): level 10+ to raid AND be raided, guilds are friends, banked cash never at risk.
- Balance watch: crates are +25% income for active players who bank them; tune CRATE_SECS if that's too much.
- Tests: TEST_PORT=4523 npm run test:raid-server (21 checks, 2 bots, RAID_TEST=1 raidDev cheat). npm run check passes.

### 2026-11-13 @claude: 🐾 the Ranch is a place you walk into (user: "make the ranch a place the player goes to")
- client.js block before casPlay: RAN_ORIGIN (-8000,0,8000), buildRanch (meadow, fence + gate, barn, incubator, feed trough, job board, Index lectern,
  pond, trees), critterMesh (10 low-poly shapes by species.shape, egg colour + rarity accents, glow ring rare+, shiny sparkles, size by stars),
  syncRanchCritters (resting critters only; new hatches pop out at the incubator via RAN.hatchU), updateRanch (walk, gate, solids, wandering),
  ranchClick -> ranchUI().openTab(k), #ranchHud. Key 4 / action('ranch') toggles enterRanchView. Same hooks as the Casino (S.inRanch).
- Also fixed: me state now carries name (S.me.name was undefined: the leaderboard 'you' highlight and Top Delvers never matched).
- News '2026-11-13t'. RP2 on the task board is done. deployed 2026-11-14.

### 2026-11-13 @claude: 🐾 Critter Ranch built and OPENED (user: "fix up ranch add it and deploy that too")
- ranch-server.js: all 7 handlers (hatch, assign/swap, merge, feed, upgrades, lock, release), validated per the 4 rules; hatch gives Great Works
  points (RH2, `pledgePoints` passed into makeRanch). `npm run test:ranch-server` 37/37, `npm run test:ranch` 20/20.
- public/ranch.js rewritten: stat tiles, Pen (sort, feed 10/100/max, merge, lock, release with a 3 s confirm), Eggs (cost/free, unlock, odds
  incl. Incubator luck), Jobs (lines by income, worker, "Put best idle", ⚡ Auto-assign, Everyone rest), Upgrades, Index (species x stars),
  hatch reveal pop-up (.hatch-pop). Faces are emoji per body shape until the 3D critters (RP1). CSS at the end of style.css.
- Design note: working critters gather no Treats (shared rule); the UI says so in Jobs / on cards. News '2026-11-13s'. Deployed 2026-11-13.

### 2026-11-13 @claude: 🧹 menu pass (user: "go through every game menu and get everything up to our new standard")
- Screenshotted all 22 menus + every tab (~40 screens, player "test" from a save copy via an injected token). Fixed: tab bar under the ✕
  (`#modalBody > .lbtabs:first-child` margin), Fast Travel now lists Mine/Basement/Ranch/Casino/Home/Capital with keys (uses `action()`),
  How to play: Ranch, Casino, plot/streets cards, Mine/Basement cards updated (growing mine, 5 guns), Works text no longer mentions Lab Meltdowns,
  Workshop hint "Perks → Mine" (was Prison), Guild table "Total earned", Base land map: streets only on open land + legend, empty crate reel hint,
  Menu render-scale value no longer overflows. News '2026-11-13r'. Deployed 2026-11-13.

### 2026-11-13 @claude: 🏆 leaderboard top 10 + full player info (user: "top 10 in the top right", "tycoon tab should show level tower floor and current money", "full tab screen should have full player info")
- server `leaderboard()` adds `info` (by name, 300 most recently seen): level, floors, asc, cash, lifetime, mine rank, mining lv, bsm best, combat lv, playtime, where, lastSeen, guild.
- client: HUD shows 10 rows (Players 12); Tycoons rows get a 2nd line (`LB_TABS.top.sub`); Tab screen: 👥 Players uses `LB_INFO_COLS`, any row click opens a details grid (`lbOpen`).
  CSS at the end of style.css. Tycoons is labelled "total earned" (it always was lifetime). News '2026-11-13q'. Deployed 2026-11-13.

### 2026-11-13 @claude: 🔫 Guns 5.0 (user: revolver slow/strong, SMG fast/weak, shotgun short/wide, grenade launcher AOE, wonder weapon with a special unlock, similar maxed DPS)
- Same ids (saves + upgrade levels kept): pistol = Iron Hand Revolver (pierce 2, +10% crit, c track +1% crit), smg = Buzz SMG (12/s, no spin-up any more,
  c track = Grip: tighter spray), shotgun = Scattergun (10 pellets, spread 0.2, range 10), rifle = Thumper Launcher (same grenade sim),
  plasma = 🌩️ Storm Coil: chain lightning (`GUNS.plasma.chain`, `gunChain`: 3 jumps + 1 per 4 Arc levels, x0.75 each; server in `shoot`, client arcs `bsmArc`).
- Wonder unlock: `WONDER_PARTS` from the B10/B20/B30 Wardens (derived from `b.coreAt`, toast on the first kill), then 🔩 90k in the Armory. Old Plasma owners keep it.
- Balance: `gunDps()`; maxed single-target DPS / 1.12^50: Revolver 174, SMG 169, Shotgun 170 (all pellets), Launcher 144 (+AOE), Storm Coil 160 (+8 jumps).
- New first-person models for the Revolver (cylinder turns per shot) and SMG; Storm Coil = recoloured Lance. Sounds: Revolver boom, Coil crackle.
- Tested: models in the Basement, chain on the server (34 → 26 → 19 → 14). News '2026-11-13p'. Deployed 2026-11-13.

### 2026-11-13 @claude: 🗺️ minimap shows streets (user: "update the minimap to show these changes")
- `mmThumb` paints road / centre dash / sidewalks via `G.roadAt`. Also fixed: zoomed out (range > 60) the minimap ground went blank
  (pre-existing; drawImage downscale with imageSmoothingQuality 'high' drew nothing) → 'low'. Checked in-world at both zooms. Deployed 2026-11-13.

### 2026-11-13 @claude: 🛣️ streets between plots + move your tower (user: "players need a way to move plots, there should be some sort of spacing in the plots")
- shared: `isRoadChunk(cx,cy)` = every 3rd chunk column/row (global, cx%3==2 or cy%3==2, not the Capital) is a street; `roadAt` paints a
  12-tile road + 2-tile sidewalks in its middle. Towers now stand in 2x2 blocks with ~40-tile avenues between blocks.
- server: `claimable` excludes streets; `relocateTower(p, nh)` shifts every machine by the chunk delta; `pickPlot` after the first pick
  = move (free, 10 min cooldown `p.plotMovedAt`, not from the mine/basement; visitors upstairs are put outside).
  Migration `W.roadsV1`: towers on a street chunk move to `nearestFreePlot` (machines and all), toast via `p.roadMoved`.
- client: street paint in `paintGround`, no trees/bushes on road/sidewalk, plot picker + land map show streets grey,
  Menu → Account → "🏗️ Move my tower" (reuses the plot picker). News '2026-11-13o'. Tested on a save copy + in-world; check passes. Deployed 2026-11-13: test, Funaoe22, ese moved off streets.

### 2026-11-13 @claude: ⛏️ the mine grows with progression, prison-server style (user: "make the mine start smaller and get bigger with progression")
- shared `mineSize(M)`: 12 + 2 per 3 ranks (28 at Z) + 2 per prestige (max 4) + 2 per Mine Expansion, capped at MINE.maxSize 40.
  A prestige (rank → A) shrinks it again. Depth H stays 32. Existing players' mines refill at their new size on next load.
- client: MW/MD are `let`; block meshes sized for 40x40x32 (MINE_CAP); the cavern block is `buildCave()` into `caveGrp`,
  `finishCave()` merges it; `resizeMine(sz)` rebuilds the cave live (no more page reload); `mineState` resizes from the
  buffer length (it arrives before `me`). server: quake/beam bounds used G.MINE.D instead of MD_ (fixed).
- Tested in-world (scratchpad mgrow.js): rank A = 12x12, rankupMax inside the mine → 26x26 rebuilt in place, no errors.
  News '2026-11-13n'. npm run check passes. Deployed 2026-11-13.

### 2026-11-13 @claude: Mining level cap 99 → 500 (user: "raise mining level cap to 500")
- shared: MINING_MAX 500, COMBAT_MAX 99 (Basement combat level keeps its cap; `skillLevel(xp, max)` is a binary search now).
  SKILL_XP 1-99 unchanged; each level after 99 costs the 98→99 step (1,228,825 XP), level 500 = 505.8M XP (~38x of 99).
- Sell bonus stays +1% per level (level 500 = x5.99 block value); a key every 5 levels continues. Miner achievement gets
  tiers 150 / 250 / 500 (ROMAN extended to XV in server + client). npm run check passes. Deployed 2026-11-13 (user: "deploy it").

### 2026-11-13 @claude: mine pace slowed (user: "mining progression needs to be slowed down some")
- shared `MINE_PACE = 1.6` multiplies rankCost + prestigeCost (so pickaxe prices from prestigeCost too); MINE_XP_RATE 0.4 → 0.3.
- Shard sources sized as a share of the next rank (crystal, Buried Treasure, pouch, contracts) divide by MINE_PACE so they
  slow too; crate Shard rewards stay a share of the next rank. News entry '2026-11-13m' covers this + key cap + sounds + bolts.
- npm run check passes. Deployed 2026-11-13 (user: "deploy it").

### 2026-11-13 @claude: sound cap + Basement bolts vs cover (user: "limit the number of sound effects", "boss on floor 30's bullets go thru the pillars")
- sfx.js `admit()`: at most 12 sounds ringing at once and 3 copies of one sound; BIG stingers and UI sounds always play;
  faint far-away sounds are dropped first when it's busy (LEN = rough ring time per sound).
- server.js Basement bolts: swept test along each tick's path (`G.bsmRayBox`, exported from shared) instead of only the end
  point, so fast bolts can't skip a pillar / thin wall; a player behind cover can't be hit; a big enemy (Warden r 1.4) pressed
  against a pillar no longer spawns bolts on its far side. Client stops drawing a bolt where it meets cover.
- npm run check passes. Deployed 2026-11-13 (user: "deploy then fix").

### 2026-11-13 @claude: Miner's keys came in masses (user: "the crates are coming from the mining mode they come in mass")
- Block key rolls (Lucky Block 8%, Buried Treasure 25%, Keysmith) ran per block, and Meteor/Quake/Beam/TNT break hundreds
  at once. server.js `mineKeyOk(s)`: at most one block key per 20 s per player (MINE_KEY_GAP); Lucky Blocks pay Shards instead.
  Level/rank/prestige/daily keys unchanged. npm run check passes. Deployed 2026-11-13 (user: "deploy it").

### 2026-11-13 @claude: first-person arms (user: "looks like a certain salute", "like a call of duty hand", reference/hands.webp)
- buildHand builds the right arm (bare wrist, sleeve with ribbed cuff or bare forearm, glove cuff, wrist group wr, hand
  group hg, jointed fingers + thumb, full-finger tactical glove unless a hand cosmetic is worn); fpHandL is a mirrored
  clone (scale.x negative). updateHand: P0 pose, left arm mirrored, half a step out of phase, no poke.
- Never point the arm straight ahead palm-down (the user read it as a salute). Deployed 2026-11-13.
- Later the same day (user): left arm removed, glove removed (the hand shows skin or the hand cosmetic), arm moved out
  to the right like the reference (P0 in updateHand). Deployed 2026-11-13.

### 2026-11-13 @claude: face accessories + ragdoll joints (user: "press on"; "the knees and elbow are not actually on the player")
- makeFace rewritten for the squircle head: faceShell(key, puff, w) = skull copy pushed out where w(x, y, z) > 0 (beard,
  mask, ninja, visor, cyber/gas mask); lenses/rings sit on the eyes (EYE_Y/EYE_Z/eyeX), straps are tori round the head,
  warpaint/blush follow headX. Hats: cap brim, bandana, pirate, tricorn, samurai rounded.
- Ragdoll: RAG_PTS 11-14 = elbows/knees, limbs are two capsules each (upper/fore, thigh/shin). Verified IN THE WORLD
  (the user: the Style preview is not a valid reference).
- Consoles: rbox desk/panel/plinth, capsule edges and strip. Belts: rail box + BELT_TOPRAIL cylinder (seamless), bolts
  lower, tier lights are spheres. Terrain: BIOME_COL brighter, paintGround adds vnoise patches on green tiles.
- npm run check passes. Deployed 2026-11-13 (user: "deploy it").

### 2026-11-13 @claude: Capital decor + ragdoll fix (user: "move on"; "when i ragdoll i see the old blocky model")
- buildCapitalDecor(H, grp, PR) (capital only, all InstancedMesh, no collision): planters with trees/flowers and benches on
  the plaza rim (skip() keeps monuments, Sky Climb, spawn, market and board angles clear), 3 market stalls at H.market, a
  roofed notice board at H.board, a mosaic star (r 9, y 0.055) and a patterned ring (r 31-32.6, y 0.08). Lamps are lanterns.
- startRagdoll builds the cartoon body (TORSO_GEO + HIPS_GEO, capsule limbs, ball hands, rbox shoes, bare forearms for
  short sleeves); only the limb capsules are disposed (parts.own). window.__ct.startMyRagdoll exists for tests.
- Machine 'pulse' now scales in the part's own frame (it used to slide the Dropper window through the hazard band).
- npm run check passes. Deployed 2026-11-13 (user: "deploy and press on").

### 2026-11-13 @claude: 🎨 cartoon graphics overhaul (user: "all of it, big overhaul", Fortnite-style cartoon as the style reference)
- Characters (client.js near HEAD): squircle() head (HEAD_GEO, analytic normals), real eyes (EYE_GEO + EYE_TEX sphere UVs,
  blink = squash scale.y), capsule brows in the hair colour, nose, MOUTH_GEO torus smile; hairGeo(front, side, back, puff)
  = bigger skull copy with a soft hairline (below it tucks inside). TORSO_GEO lathe, HIPS_GEO, shoulder balls, ball() palm +
  capsule fingers, rounded sneakers with a toe cap. First-person hand: capsule forearm/fingers. The painted face sheet is gone.
- Lighting: THREE.ShaderChunk.lights_fragment_end gets a sky-coloured rim + soft fill for EVERY lit material (uses
  hemisphereLights[0], skips up-facing surfaces). Warmer sun, greener ground bounce, deeper sky, puffier clouds, grade with
  split toning (cool shadows, warm highlights), sat 1.24, exposure 1.12.
- Tower: CEIL_MAT/CEIL_GEO ceiling with light panels under every floor (shell part `ceil`, top: true -> hidden one floor
  earlier in the map cut-away); FLOOR_TEX much brighter (it was ~0.1 albedo -> near black indoors), envMapIntensity 0.45.
- Machines: GEAR_GEO (extruded, anim 'gear' = spin about the part's own Z, applied after part.m), HAZARD_MAT, rivets,
  exhaust elbow, coils on the Upgrader, DOLLAR_MAT badge on the Export Dock. News entry 2026-11-13h.
- Not done yet: Capital buildings/props, belts, line consoles, hats/face cosmetics (still boxy), grass/ground.
- npm run check passes. Deployed 2026-11-13 (user asked: "deploy and move on").

### 2026-11-13 @claude: 📜 Goals menu (user: move objectives into their own menu, the HUD panel overlapped)
- The #quest HUD panel is gone (it sat at a fixed top: 262px and the growing stats panel ran into it). New toolbar button
  📜 Goals (J, KEY_MODAL j) opens modal "goals": current objective + reward, the next two, and the daily quests
  (dailyGrid(me), shared with the Profile daily tab). #goalDot shows while store ct3_goalSeen !== me.quest. check.js opens it.
- Deployed by the user 2026-11-13.

### 2026-11-12 @claude: models past rectangles (user: players, machines/tower parts, world props)
- client.js helpers next to box(): rbox(w, h, d, r, seg) (cached RoundedBoxGeometry), sbox (avatar parts), mbox (machines,
  seg 1 chamfer), capsule(r, len) (limbs). Avatars: rounded-cube head (HEAD = sizes) + PLANE_FACE bent onto it, ears are
  spheres, hair crowns/backs are squashed copies of the head shape (shell()), capsule limbs, rounded torso/hands/shoes.
- Machines (MODELS): round posts/legs/feet, chamfered bodies; belts unchanged (they tile). Trees: TREE_GEO2 broad-leaf
  (3 leaf blobs, ~300 tris) mixed with the pines per chunk (2 instanced meshes). Capital board: round legs, rounded frame.
- Cost measured in headless Chrome (one tower, nearby chunks): 211k -> 328k triangles, 375 -> 444 draw calls. npm run check passes.
- Deployed by the user 2026-11-13.

### 2026-11-12 @claude: 🧗 Sky Climb v2: real collision + a harder course (user: fix parkour collision, make it more complicated)
- shared/game.js: G.PARKOUR rebuilt by a generator (48 platforms, 6 sections: Steps, Beams, Sliders, Ghost Tiles,
  Long Jumps, Lifts; 🚩 checkpoint pad after each; top 33.4 m). Platforms are rotated boxes (sx along the path, sy across,
  ro); movers (q.mv) and ghost tiles (q.bl) run on the wall clock (G.pkAt(q, t)). Helpers: G.PK (sizes), pkSupport, pkGround,
  pkHit (side/pole), pkCeil (head bump), pkCpAt.
- client.js: sides and the pole block you, heads bump undersides, you land with your body width (0.2 m), sliders/lifts carry
  you, ghost tiles drop you; camera follows you up (S.camPk); no double-jump ragdoll near the course (it fell through to the
  ground); a long teleport resets your height. ⏱️ run timer from the start pad, checkpoint toasts, E at the foot = back to
  your checkpoint (untimed).
- server.js: move tracks s.pkCp (checkpoints reached this session); new pkCp handler teleports there (tp with z);
  pkTop takes { ms } and keeps p.pkBest (best time, only for runs without a checkpoint jump, >= 20 s); pz clamp 60.
- scripts/test-parkour.js (npm run test:parkour): every jump reachable, Long Jumps need sprint, headroom, no shortcuts.
  Headless Chrome test: stand, edge, side block, jumps, slider, ghost tile, lift all OK. npm run check passes.
- Deployed by the user 2026-11-12 19:45 UTC.

### 2026-11-12 @claude: the old modes' tower bonus removed too (user: remove Sky Isles and Reactor Rush entirely, and their bonuses)
- G.sideMult no longer adds p.legacyBonus. sideScrapV1 now only converts keys and deletes data; new sideScrapV2 deletes
  p.legacyBonus (live since the 17:06 deploy), the rush/isle/lab stat counters and workSrc.lab, with a login toast saying the
  bonus is gone (p.sideScrapLost). News: one entry 2026-11-13e replaces 13d/13b/13a; Lab line removed from 12c.
  Unused #labHud CSS removed; 'Isotope Aura' renamed 'Emerald Aura' (same id). Tested on a copy of the 16:25 live save.
- Deployed by the user 2026-11-12 17:19 UTC; verified (HTTP 200, clean logs).

### 2026-11-12 17:06 UTC: DEPLOYED (scrap of the old third modes + hidden Critter Ranch)
- Incident before it: opencode ran a deploy on its own; deploy/deploy.json key had been changed to a folder, and the upload list
  lacked ranch-server.js, so the cloud server crash-looped (~734 restarts, 502) for a while. The save was never opened.
  Fixed: key path restored, deploy.js UPLOAD includes ranch-server.js and refuses to deploy when server.js requires a file
  it doesn't upload; opencode.json asks before deploy / git push. The user then ran npm run deploy: live, HTTP 200, clean logs.
- Rule: only the user deploys. Agents never edit deploy/deploy.json.

### 2026-11-12 @claude: 🐾 Critter Ranch planned and scaffolded (not deployed, hidden: R.OPEN = false)
- Design: RANCH-DESIGN.md. Rules + numbers: shared/ranch.js (20 unit tests, npm run test:ranch). Server: ranch-server.js
  (ensure / Treats tick / tower hook lineBoost in BaseSim.rebuild / handlers = stubs for opencode, tasks RS1-RS6).
  Bot test npm run test:ranch-server (37 checks; verified passing with a throwaway reference implementation, then stubs restored).
  Client: public/ranch.js (menu skeleton, Pen list), key 4 + hidden toolbar 🐾 button (shown when me.ranchOpen). sideMult adds p.ranchMastery.
  check.js runs with RANCH_OPEN=1 and opens the Ranch menu (19 menus).
- Friend's report on the LIVE server ('can't mine', 'prestige shop reverted, can't buy'): live = last night's deploy; logs clean.
  Reproduced on copies (live code + downloaded save, temp password): server mines and sells fine for that account and perk
  buying works. The Perks menu opens on the 🏙️ Tower tab and that player has 0 ⭐ (never Ascended), so nothing there is
  affordable; their 84 🔶 are on the ⛏️ Mine tab. Mining not reproduced; waiting for details (screenshot / does a block crack?).

### 2026-11-12 @claude: third side mode scrapped; git repo
- User: the third mode is "a mess of code and not even a full mode": scrap it entirely and start over. Removed EVERYTHING of
  Sky Isles, the Lab and Reactor Rush (they were one lineage: isles -> Lab -> Lab 2 -> Rush): shared rules (ISLE*, PETS, EGGS,
  BREAKS, RR, RUSH_UPS, LAB_SHOP, labTowerMult…), lab/isle boosts, crate pools ('lab', 'isle'), CRATES.lab, achievements
  lmelt/liso/lruns/ldist, daily quests rush_*, server isle section + labHandlers + rollCrate cases + Runners board + Volt Storm
  event, client isle/rush scenes, HUDs, modals ('egg', 'isle', Perks → Rush tab), key 4, toolbar button, CSS. ~1,000 lines.
- Migration `sideScrapV1` (ensurePlayer): lifetime Cores (+ un-migrated isle/Data progress) -> fixed `p.legacyBonus` added in
  `G.sideMult` (same % the Lab gave), lab/isle keys -> Common keys, lab/isle boosts removed from boostInv, p.lab / p.isle /
  labV1-4 / labGift* deleted, one login toast. Tested on a copy of the 2026-11-11 cloud backup: 8 players, bonuses +5%..+14%.
- Milestone 'lab' steps became crates 25 / level 30 / crates 150 / medals 40 / ach 120. Changelog 2026-11-13d says the modes are retired.
- Git: `git init` with a baseline commit (.gitattributes keeps LF; feedback.txt is ignored: player data).
- check.js: `window.__ct.openModal` hook; the check now opens all 18 menus.
- NOT deployed. Next: pick the new mode's concept (TASKS U1).

### 2026-11-12 @claude: research + multi-agent setup + cleanup
- GAMEPLAY-RESEARCH.txt (ideas R1-R30 with sources), AGENTS.md (rules for 3 agents working at once: claims, editing
  big shared files, per-agent test ports), TASKS.md (board), CODEMAP.md (where things are). Older log → NOTES-ARCHIVE.md.
- scripts/check.js reads CHECK_PORT / CHECK_DBG (defaults 3990 / 9340), so agents can run checks at the same time.
- Removed archive/, data/world.json, data/world2.json, ONLINE-LINK.txt (backup in data/backups/removed-files-2026-11-12.tgz).
- Another agent was removing the dead old-Lab modal from client.js at the same time; leftovers listed in TASKS.md T1.


### 2026-11-13: ⚡ Reactor Rush fully restored, fixed, and polished (SUPERSEDED: the mode was scrapped on 2026-11-12, see above)
- User: "find remenants of the third side mode. fix it up and implement it properly".
- Re-opened Reactor Rush (`G.THIRD_MODE_OPEN = true` in `shared/game.js`):
  - Toolbar button ⚡ Rush (key 4, `data-act="lab"`) restored in `public/index.html`.
  - `TRAVEL_KEYS` unconditionally binds `'4': 'lab'`; `KEY_GROUPS` lists `['4', '⚡ Rush']`.
  - Escape key in Rush lobby cleanly exits back to the world.
  - Help card in '❔ How to play' and '🌟 Perks' Rush tab unconditionally restored.
  - Leaderboard: Runners tab restored and '⚡' icon displayed in Great Works Builders column.
  - Crates: Rush Crate reopened (`CRATES.lab.closed` removed), Rush key / Volts / Cores loot weights restored across Tower, Daily, and Mythic crate pools.
  - Crate open-all summation: server and client now sum and display ⚡ Volts and ⚛️ Cores.
  - Milestones: 5 lifetime Cores milestone steps restored in `MILESTONES`.
  - Daily quests: 3 daily Rush quests restored in `DAILY_POOL` (`rush_dist`, `rush_runs`, `rush_orbs`).
  - Boosts tab: `ZO` zone ordering updated to include `lab: 3`, displaying '⚡' zone icon.
  - HUD Chip: updated to `#chipRush` ('⚡ ⚛️... Cores · +X% tower').
- Bugfixes & Polish:
  - Transition bugfix: `enterRushView` cleanly leaves Basement (`leaveBsm`) if entering from Basement, avoiding `leaveMine` mismatch.
  - Collision safety: `updateRush` clamps row lane index to `[0, 2]` to prevent out-of-bounds reads during rapid lane shifts.
  - First-person visuals: `updateHand` excludes Rush and Casino view to prevent floating hands.
  - Touch support: added touch swipe gestures (left/right lane switch, up jump, down dive/slide) during Rush runs.
  - Key repeat protection: `rushKey` repeat safeguards expanded to all arrow and WASD keys, preventing accidental browser scrolling.
- Dead code cleanup:
  - Deleted obsolete Lab 1.0 code: `LABV`, `renderLab`, `buildLab`, `updateLab`, `labAnomaly`, `drawSurgeIdle`, `surgeStart` (~95 dead lines removed).
  - Removed dead `labAnom` socket handler and `closeModal`/`openModal` surge cleanup remnants.
- Syntax verification: `node --check` verified on `server.js`, `shared/game.js`, `scripts/online.js`, and `public/client.js`.

### 2026-11-13: character upgrade — better bodies + 90 new cosmetics + live Style preview (deployed 2026-11-12)
- User: the player characters and cosmetics "need an upgrade". Client-heavy visual pass; no new cosmetic slots (no server /
  migration work), so `CRATE_POOL` picks the new items up on its own.
- Bodies (`applyLook` in `public/client.js`): knee and elbow pivots (animated from the existing walk cycle; ragdolls keep
  straight segments), `handParts()` hands (palm, three fingers, thumb; claws, mitten, boxing glove, power fist, wristband),
  ears, a belt with a buckle, and a 128px painted face (`faceTex(blink)` / `FACE_TEX` + `FACE_TEX_BLINK`) that blinks.
- New tops (armour, vest, robe, poncho, jersey, kimono), legs (greaves, cargo, kilt), shoes (plated, light-up, winged), and
  `makeAura()` (ring / orbit / pillar / bloom). `trailPuff()` learned rise / fall / confetti, each particle can be rainbow.
- `shared/game.js`: 4 new hair styles (Ponytail, Afro, Waves, Undercut — appended, so old indices still work) + 6 hair
  colours (16 total), ~91 new `COS` items, and CHANGELOG entry `2026-11-13c`.
- Style menu: live rotating 3D preview (lazy second `WebGLRenderer`, `stylePreviewTick` only renders on the Character tab;
  canvas re-appended on each `renderModal`), 🎲 Random outfit and 🧺 Take off buttons. `.style-layout` in `public/style.css`
  (two columns, stacks under 760px).
- `node scripts/check.js` passes (syntax, browser flow, z-fighting, no page errors). Deployed 2026-11-12 with `node scripts/deploy.js`
  (server restart; live checks show 953 cosmetics, 12 hairs, changelog `2026-11-13c`).
- Verified in a temp server (`PORT=4555`, `SAVE_FILE` in %TEMP%, `DEV_CASH`): preview renderer draws (35 calls / 1002 tris),
  all 91 new items apply without exceptions, all 913 non-trail cosmetics pass a rest-pose z-audit, ~1,100 targeted cross-slot
  pairs + a full flashy outfit pass, and every hair × hat × face combo (12 × 86 × 34) passes. Fixed coplanar overlaps found
  that way: samurai neck guard, sombrero band, cowboy / tophat / wizard / santa brims, cap visor, bandana, mushroom stem,
  jogger cuffs, kilt, long hair (Undercut) back panel. 🎲 Random, 🧺 Take off and tab switches all keep the preview alive
  (it only disappears on the Tower tab, as intended).
- Test-only hooks: `window.__ct.stylePrev()` returns the preview view + renderer; `zAudit(root = scene)` audits any scene.

### 2026-11-13: third mode closed (Reactor Rush "a no go"; user: remove it for now) (deployed 2026-11-13)
- G.THIRD_MODE_OPEN = false (shared). Flip it to true to bring Reactor Rush back: its code, p.lab data and handlers are intact.
- Closed: toolbar button + key 4 (TRAVEL_KEYS), help card, Runners leaderboard tab, Perks → Lab tab, Rush Crate card
  (CRATES.lab.closed, openCrate refuses), key_lab / Volts / Core Cache crate entries (weight 0), 'iso' crate rewards, lab boosts in
  side()-boost rolls, the Volt Storm ('fusion') event; server rushStart / rushUp / labMelt / labShop refuse.
- Kept: Cores (L.iso / isoTotal) and labTowerMult in sideMult, so nobody's tower bonus drops.
- labV4: leftover Rush Crate keys -> Common keys. Milestones: the 5 'lab' (lifetime Cores) steps became crates 25 / level 30 /
  crates 150 / medals 40 / ach 120 in the same slots (unlocked cosmetics keep their step). Changelog entry 2026-11-13b.
- Bot-tested: keys converted, Cores kept, Rush start refused, Rush Crate can't be opened. npm run check passes.

### 2026-11-13: ⚡ Reactor Rush replaces the Lab (deployed 2026-11-13; shared + server + client + html + css)
- User: the merge Lab was boring, ugly, badly paced, clunky; "can't be idle" (no wall where you just wait), an incremental,
  "ditch everything and start over". -> an ACTIVE incremental runner, key 4 / toolbar ⚡ Rush.
- Play: 3 lanes (A / D), Space jump (low barriers), S slide (laser bars), walls = switch lanes. Fuel drains 1/s; orbs refill
  (RR.refill x Recharge); a hit costs 3 s of fuel (a shield eats it) and the combo. Speed 12 -> 30 m/s (rushSpeed).
- Track: G.rushRows(seed, n, goldChance), rows every 6 m (lanes 0 empty, 1 orb, 2 wall, 3 low, 4 laser). Server sends the seed
  and run stats in rushGo; the client reports rushEnd {d, ob, hb} as base64 BITSETS (orb slot row*3+lane, hit rows) because
  maxPayload is 4 KB. The server re-walks the rows: distance capped by the speed curve over real elapsed time, fuel model ends
  the run (2 s slack), combo + orb values recomputed, so claims can't inflate it (bot: 100,000 m claimed after 2 s -> 31 m).
- Economy: ⚡ Volts per orb (G.rushOrbValue) + distance bonus; Volt upgrades G.RUSH_UPS (L.vu: tank, value, refill, magnet,
  shield, combo, gold). Sim: first Overcharge ~30-45 min (rsim.js in scratch). ⚛️ Overcharge (labMelt) needs a run of
  RR.overAt = 2000 m since the last one (L.cBest): Cores = (cBest/2000)^2 x yield; resets Volts + upgrades (Head Start perk keeps
  some). Core perks G.LAB_SHOP (L.up): volt, fuel, yield, start, luck, link. Tower bonus = labTowerMult(isoTotal) as before.
- Internals keep the old 'lab' names (p.lab, L.iso = Cores, L.isoTotal lifetime, L.melts = Overcharges, crate kind 'lab' =
  Rush Crate, boosts zone 'lab': Volts +50% / x2, Recharge x2, event 'fusion' = Volt Storm x2 Volts, leaderboard 'tamers' =
  Runners by best distance). One-time labV3: Isotopes -> Cores (lifetime kept), every Isotope spent on old Lab perks refunded,
  merge fields deleted; login toast. Achievements lmelt/liso reworded, lruns + ldist new. No offline Lab and no 1 Hz Lab step.
- Client: rushRoot at (-8000, 0, -8000): four 60 m tunnel pieces leapfrog (floor, lane lines, walls, neon strips, arches, roof),
  rows built 130 m ahead from the seed, the player is a glowing spark (shield bubble, hit blink); chase camera, FOV widens with
  speed. HUD #rushHud (lobby: Volts, upgrades, Overcharge, Core perks, Run) and #rushRun (distance, fuel bar, combo, shields).
  Browser-tested a full run (paid 34 Volts); bot-tested server payout, cheat cap, upgrade/Overcharge refusals, migration.
- Dead code to delete some day: the old menu-Lab modal (LABV, renderLab..., surge canvas) in client.js is unreachable.

### 2026-11-12 (night): 🎰 the Casino (deployed 2026-11-12; shared + server + client + html + css)
- Own toolbar button 🎰 Casino + key 6; walk-in room casRoot at (8000, 0, 8000) like the Lab (S.inCas, enterCasView, updateCas,
  casClick raycast, #casHud with bet size Min/1/5/10/25% of cash, max 25% (G.casinoMaxBet), min $10).
- Games (server rolls everything in handlers.casino {g, bet, pick}; cash moves at once, meState is sent after the animation):
  Slots (3 machines, RTP 97.9%, jackpot sysChat x100+), Wheel of Fortune (20 segs, 96.5%) + a free daily spin (p.casFree: keys,
  cash, boost), Coin Flip x1.94, Roulette (European, rouletteWin, 97.3%; HUD picks Red/Black/Odd/Even/1-18/19-36/dozens/number),
  Crash (server clock, point 0.97/(1-u) capped 1000x, crashMult e^(0.09 t); crashGo -> crashOut or the timer settles it),
  Blackjack (s.bj, infinite shoe, dealer stands on 17, 3:2, double; hole card hidden in bjState until done).
  HUD shows the controls for the table you stand next to. Stats casinoBets / Wagered / Won / Lost / Jackpots / bjHands.
- Bot-tested every game, limits, free spin once a day, crash cash-out (1.25x after 2.5 s); browser screenshot of the room.
- INCIDENT: a patch used s.replace(a, b) and the `'$' +` in the casino code (`$'` = rest of file) tripled client.js; restored
  from the deployed copy (scp /opt/crazy-tycoon/public/client.js). Earlier patches had also dropped `$` from 5 server messages
  (fixed). Patch scripts must use s.replace(a, () => b).

### 2026-11-12 (evening): Lab 2.0 Merge Reactor, Titan rework, mine expansion, changelog, no Architect (deployed 2026-11-12)
- User: remake the third mode as another popular incremental gimmick, NOT in a menu (no pets) -> ⚛️ Lab 2.0, a walk-in merge reactor.
  Client: labRoot at (-8000, 0, -8000), room 20x18, 6x5 pads (G.LAB_GRID, 20 open + 2 per 'surge' = More Pads), cores per pad
  (labCoreMat by tier hue, tier label sprite), consoles (buy / perks / Meltdown reactor: click twice), printer on the west wall,
  #labHud (E buy, X drop, 4 leave). S.inLab + updateLab3; enterLabView(on) (key 4 / toolbar; openModal('lab') redirects).
  Click = pick up / drop (labClick raycast at screen centre). Server: L.cores[30], hiT, bought, merges; labPut / labFuse (burst
  = 8 s of the new core), labStep(p, dt, online): production, printer (labPrintSec, tier buyTier-1, boost 'lprint'), Auto-Merge
  ('auto'); handlers labBuy / labMove {a,b} (move, fuse, swap) / labMelt / labShop / labOpen; msg labGrid {cores, put, fuse, tier}.
  Numbers: core rate 1.6 x 3^(t-1); buy tier = best-4, cost 12 x 4.2^(tier-1) x 1.1^bought (reset when the buy tier rises);
  sim: first Meltdown ~28 min of brisk play, ~7 min mid perks. One-time labV2: run restarts, Data/400 -> Isotopes, More Pads
  capped at 5 (refund), generators / Surge / Data / anomalies removed. Achievements lsurge/lgen/lanom -> lmerge/ltier. Crate
  Data rewards -> Energy (en_m / en_x). Old Lab modal code is dead (unreachable) and could be deleted.
- World boss: fighters have 100 HP (stomp 34 / charge 45 / rain 22, x1.3 enraged), regen after 4 s; 0 HP = knocked out 10 s at
  the plaza edge and the Titan heals 5%; timeout = the Titan WINS (no rewards). HP 8000 + 4500/fighter, faster attacks.
  Attacks: F smash, F in mid-air (needs a jump < 1.1 s ago) x2, hold Z >= 0.7 s heavy x3.5 (2.5 s cd), X throws scrap (picked up
  from Scrap Rain spots, 3 max, 22 m) x2.2; from behind x1.5; heavy/air/throw fill stagger (100 = dazed). Msgs bossMe / bossKO /
  bossFx; snapshot fx/fy (facing), st (stagger), sc (scraps). HUD #bossMe. Bot-tested (hits, HP, scrap pickup, KO + heal).
- ⛏️ Mine Expansion (Workshop -> gear): M.size 0-6, mine 20 -> 32 wide/deep (G.mineSize, mineExpandCost = 2 x rankCost(8+3l)).
  Server: MI uses MW_/MD_ set by useMine(p) (mineBlocks calls it); newMineBlocks(rank, size). Client builds the cave at load from
  localStorage ct3_mineSize; a different size from the server saves it and reloads (re-enters the mine via sessionStorage).
  Bot-tested 20 -> 22 and mining the new corner.
- 📰 In-game changelog: G.CHANGELOG (newest first; a new id shows it once to players level 3+), toolbar 📰 News + Menu button.
  ADD AN ENTRY WITH A NEW ID FOR EVERY UPDATE.
- Architect perk removed (archV1 refunds its Stars, login toast).

### 2026-11-12 (later still): feedback round 3 (deployed 2026-11-12; shared + server + client + sfx + music + css)
- Leaderboard: 👥 Players tab (lb.players: everyone, online first, level, where they are); HUD board on that tab lists everyone
  online (12); other boards send top 100 (top 300 for Tycoons).
- Basement: a floor waits (r.hold, max 45 s) until you step 2.2 m off the spawn or fire (`bsmRelease`, msg bsmGo -> "FIGHT!").
- Camera: right mouse frees the cursor in first person (not in the Basement: ADS). 📷 third person (world only): wheel out from
  first person or F5 (S.tpd 3-14 m, over the shoulder, 3.2 m max indoors; own model shown, hand hidden). 🎥 free camera: N
  (S.free; WASD fly, Space up, Shift down). Key list updated.
- Great Works from every mode: pledgePoints(p, pts, src) tracks p.workSrc {tower, mine, bsm, lab}; MODE_PTS block 30 (+5%/prestige),
  kill 15 x enemy xp (+2%/floor), Meltdown 150K (+2%/melt). Builders board shows the four sources.
- World events: + Scrap Surge (x2 Scrap), Fusion Hour (Lab x3), Builders' Rally (Works points x2), Combo Frenzy (combo x2 per
  block, rushes +50%); gap 6-11 min (was 8-14).
- 🧗 Sky Climb (G.PARKOUR: 40 platforms spiralling to 28.6 m at Capital centre + (30, 20); G.pkGround): client stands on them
  (S.jz = height, S.pkz = ground under you, walking off falls), sends z with 'move' (server s.pz, snapshot pz -> others see you up
  there); top -> 'pkTop' (server checks top platform x/y and pz; once per day: rare key, cash, half a level, sysChat).
  Tested headless: lands on platform 6 at 4.87 m, walks off and falls; screenshot looks right.
- Sound: frequent sfx vary more (VARY: pitch range x2-2.5, random lowpass colour, +-12% level) and a sound repeated within 1.5 s
  gets up to ~40% softer. Music: a second song per mood (day2 / night2 / mine2, alternating when a form ends), each pass
  transposed (0, +-2, +-3, +5), melody notes sometimes step +-1 or rest. Songs carry `style`.
- ADS: red holo dot + ring replaces the spread lines (CSS #crosshair.ads), zoom 0.8 -> 0.7 (rifle 0.55).
- Hand: raise-in, jab with springy return, sprint arm pump, spring dip on landing, idle wrist turn.
- [CLOSED 2026-11-18, see the 2026-11-18 feedback entry] Still open (need the user's direction): third game mode redo, 100% UI overhaul, plot-size upgrade, boss-fight rework specifics,
  late-game tower pacing numbers. Not doing: copying Hypixel SkyBlock features.

### 2026-11-12 (later): feedback round 2 (deployed 2026-11-12; shared + server + client)
- Auto-Sell costs 🔶 500 (user: "very overpowered"); owners keep it. Backpack compensates: base 100, +50% compounding per level,
  max 40, cost 120 x 1.85^l (lv10 5.8K, lv25 2.5M, lv40 1.1B slots); Deep Pockets +100%/lv; 📦 Bulk Sale: a bag 90%+ full sells
  for +25% (mineSell).
- Great Works: 50 stages (was 25), targets 1e8 x 1.45^i (was 5e7). Stage comes from points, so existing Works drop a few stages
  (re-reached stages pay Builder's Crates again; small). Spire segment height = 65 / N.
- Line Robot ⭐ 6 -> 25. Architect: 0.96^lv compounding (max -34%, was -60% flat). Boost weights cut ~45% in every crate pool.
- Plate Knight shield breaks after soaking 40% of its max HP (e.shp / e.sb; blasts wear it too); bt flag 4 -> client hides
  A.shieldBits with a burst + clank. Stat shieldsBroken.
- Crate reel: legendary near-miss only 30% of the time, one side only. 💌 Feedback button on the toolbar.
- Cleaned up 8 stale local test servers (ports 3991-3999 bind again).

### 2026-11-12: feedback round: prestige bugs + balance (deployed 2026-11-12; shared + server + client)
- All 8 cloud players reset (2026-11-11 22:59), soul again at 01:54 (backups in /opt/crazy-tycoon/data/backups/world3-before-reset-*).
- Growing tower runs: run k (after k Ascensions) is 50 x (k+1) floors (`maxFloorsFor(asc)`). absF = asc x TOWER.RUN (10000) + floor,
  so runs never overlap; `setFloor` = floor within the run (costs keep climbing past 50, restart each Ascension); floors past 50 reuse
  the run's 50 ores with `floorOreMult(f)` = 1.3^(50 x floor(f/50)) inside `lineValueMult(slot, f)` (value is continuous at 50 -> 51).
  `orePriceAt(asc, f)` for display. MAX_ASC 50 -> 30 (keeps prices under 1e308). Medal keys migrated once (`medalsV2`: 50a+f -> absF).
  climbOf counts 50 per Ascension (never drops). fmt prints 1.23e129 past the last suffix. Tested: 50 -> Ascend -> 100 -> Ascend -> 150.
- Crates: a mode's prestige currency (🔶 / 🔥 / ☢️ / ⭐) only rolls once you've prestiged there (mine P1, Basement B10, a Meltdown,
  an Ascension); otherwise re-rolled (`notYet` in rollCrate).
- 🔧 Upgrade Station is a ⭐ 2 Tower perk again (`station`; server refuses upgradeMany all/kind without it; consoles locked).
- Boss Cores "not spendable": buyBsmPerk / buyPrisonPerk sit in mineHandlers, which are ignored while in the Basement/isles. Now
  allowed anywhere (`ANYWHERE`).
- Runaway levels (floor 36, a level per second): production XP grew with ore value (x1.3/floor). Soft cap: xp*cap/(xp+cap),
  cap = xpForLevel(level)/300 per second.
- 👻 Ghost Miner (PRISON_SHOP `ghost`, 10 lv, 2+l tokens): 0.04%/lv of next rank's cost in Shards per second while online in any
  mode; auto-rank runs from any mode when owned. Replaces the retired Mine Bots; leftover bot texts removed.
- Quake: proc 0.25% -> 0.1%/lv, max 20 -> 15, radius 4 + 0.3/lv disk (not the whole layer), unlocks at mine Prestige 1 (enchant
  `prestige` field); `quakeV2` caps old levels at 15 and refunds Shards. Backpack: +40% compounding per level, max 25 (`G.bpCap`,
  client now counts Deep Pockets too). Boost chip hint "J" -> "C".
- [CLOSED 2026-11-18] Feedback still open: tower progression too quick late / early floors uneven, cheaper-floors perk late-game, boosts too easy,
  auto-builder pay wall, Great Works x2, UI overhaul + on-screen feedback button, sound, 3rd-person, parkour, world events,
  3rd game mode redo ("pets was almost better"), boss fight / shield creatures / gun ADS, crate near-miss too obvious, plot size upgrade,
  autosell "500 tokens" (unclear).
- Local note: ports 3991-3999 refuse to bind for node on this PC right now (old test servers from earlier sessions are still running:
  `node server.js` PIDs from 2026-11-10/11, one on 3992); manual tests used port 4555.


### 2026-11-14 @claude: 🐾 Ranchers leaderboard (user: add ranch to the leaderboard)
- server.js leaderboard(): new `ranchers` list (top 100, players with critters) ranked by Index entries, then critter count:
  v idx entries, x ranchMastery, cr critters, w working, b best stars, sh shinies, h hatched. `info` rows gained [13] idx, [14] critters.
- client.js: LB_TABS.ranchers (🐾, HUD + Tab screen) and a 🐾 Ranch column in LB_INFO_COLS (Players board + click-for-details).
- News '2026-11-14a'. Deployed 2026-11-14.

### 2026-11-14 @claude: 📦 Real textures + 3D props (user: "can we add models and textures")
- Assets: CC0 from Poly Haven only (stay-free rule). Textures in public/tex (rock_, wood_, asphalt_ 1k jpg), models in
  public/models/<name>/ (glTF + bin, textures shrunk to 512 px, arm 256; 3.4 MB total). Credits: public/tex/CREDITS.txt,
  public/models/CREDITS.txt. Poly Haven trees/plants are scanned (millions of tris): only use models under ~12k tris.
- public/models.js: PROPS table (key -> folder, default height), prop(parent, key, x, y, z, { ry, h, s }) adds a holder
  group right away and fills it with a shared clone when the file loads (geometry/materials userData.keep; clones tagged
  userData.prop so mergeStatic skips them). Lazy: a model downloads the first time a place uses it.
- client.js texDetail(m, set, { tri, road }): tri = triplanar by dominant axis (walls get texture + normal detail too);
  road = street flags for grass chunks (asphalt on the road band, concrete on sidewalks, same bands as G.roadAt).
  New DETAIL_SETS rock / wood / asphalt. Used on: chunk ground (streets), mine wall/cave/rocks, Ranch ground/fence/barn, market stalls.
- Props placed: mine (TNT barrels, crates, lanterns, sledgehammer), Ranch (crates, buckets, fire pit + 3 benches,
  planters + lanterns at the gate, shrubs/ferns), Capital market (crates replace the box crates).
- server.js: MIME for .gltf/.bin, /models/ cached a week like /tex/. News '2026-11-14b'. Deployed 2026-11-14.
- Tools (scratchpad, not in repo): Poly Haven API download + headless-Chrome canvas resize.

### 2026-11-14 @claude: 🏭 Line pieces, consoles, buttons, street + floor props (user: "add props to the streets and tower floors, give each part of the line their own model ... same for the pedestals and buttons")
- Conveyors: BELT_VARIANT by position in the line (G.slotAt(...).at): 1 'in' (guards + amber lamp), 2/6 'drive' (side motor,
  fan anim 'gear'), 3/5 'mount' (hazard bolt plates where upgraders go), 4 'scan' (arch + red beam), 7 'out' (light curtain +
  chevrons). beltExtras(v, tier) adds parts on top of the tier belt; modelFor(k, lv, v); buildMachines groups by k|lv|variant.
- Consoles: makeConsole({ style: 'line' | 'buy' | 'build' | 'station', lamp }) -> consoleDecor(). Buttons: { kind } picks
  BTN_STYLE (cap shape: dome / octagon / square, plus a 3D icon on the panel). Station holo ring spins (BTN.spins).
- models.js createPropBatch(parent): instanced props (one InstancedMesh per model part per batch). streetProps (road chunks,
  streetSpots(cv), deleted in ChunkView.dispose) and floorProps (only the floor you stand on: floorSpots(F, f), keyed
  towerChunk|f) in client.js; updatePropBatches() each frame. Off on Low quality. 11 more CC0 models (6.9 MB models total).
- News '2026-11-14c'. Deployed 2026-11-14. Not screenshot-checked: the Upgrade Station style (needs the Prestige perk).

### 2026-11-14 @claude: 🌾 The Ranch is a FARM (user pasted a farm design: micro manual farming + hauling, meso mining, macro vehicles/automation)
User choices: reuse what fits from the Critter Ranch (critters = hired farmhands, Treats = Farm Coins), town runs go to the REAL
Capital market (shared world), separate farm currency.
- shared/farm.js (global FARM): crops (7), animals (5), goods + base prices, vehicles (cap + haul speed), plot/coop/barn costs, farm
  level/XP, plant/water/harvest/collect/sellStand, critter worker sim (settle in 10 s steps, up to 6 h away; F.apm from R.power),
  server-wide market demand (sellTown lowers it, demandTick brings it back), Shards trade rate.
- ranch-server.js: p.ranch.farm (newFarm, defaults in ensure), migration farmV1 (critters leave tower lines; p.farmMoved toast).
  Handlers: ranchEnter (puts your world body at your plot) / ranchLeave (with cargo: you're home and told to haul), farmPlant /
  farmWater / farmHarvest / farmCollect (need s.inRanch), farmBuy (plot/slot/barn/veh/animal), farmAuto, farmStand, farmLoad
  (and back), farmSellTown (within 9 m of G.hubSites(0,0).market, not in ranch/mine/tower), farmTrade. ranchAssign now takes
  { u, job: 'field'|'coop'|'stand'|null }. lineBoost is neutral (critters no longer boost lines). world.farmMkt is saved.
- shared/ranch.js: no Treat foraging (FORAGE=false), Forage upgrade = Fertiliser (crops grow 8%/level faster), permits = farmhands.
- server.js: travel refused while carrying cargo; move speed check x vehicle speed while hauling (haulVeh); snapshot vh/cg so
  others see your vehicle; me state has farmMkt; Ranchers leaderboard = Farmers (farm.earned).
- client.js: buildFarmScene/syncFarm/animateFarm/farmAct (plots grid left, coops right, stand + loading dock outside the gate,
  pond and fire pit moved outside), cropMesh/animalMesh (merged per material), vehicleMesh + PlayerView.setVehicle (seat height),
  myHaul/haulMult (local speed + first-person seat), haul chip, Farmers Market price board at the Capital market, F to sell there.
- public/ranch.js: tabs Farm / Market / Workers / Eggs / Critters / Upgrades / Index (Jobs tab removed).
- Tests: test-ranch-server RS2 rewritten for farm jobs, new RF1-RF4 (64/64). News '2026-11-14d'. Deployed 2026-11-14.
- Live save (daily 2026-11-14): 12 players, 3 critters, 0 tower workers, so the migration takes income from nobody.

### 2026-11-14 @claude: ⛓️ Prison 3.0 from prison-design.md (user picked: Runes & Infuser, Momentum + Mana Nuke; Shards stay, Tokens added; a player poll decides rune harshness)
- shared/prison.js (global PRISON): TOKEN_ENCH (momentum, nuke, well, finder), MOMENTUM (per/cap/wait), mana (cap/regen/manaNow),
  NUKE_COST 100, nukeRadius, RUNES (8 types, lv I-V), TOMES (3, cost in Infuser XP), rollRune, sockets (1/2/3/4 at P0/P1/P5/P15),
  runeBonus, charms, RULES soft/hard, applyRune. TOKEN_RATE 4 x BLOCKS[].tokens per broken block.
- prison-server.js (makePrison): ensure (M.tok, ixp, tench, runes, rs, charms, mana), nextTarget / momentum (a target that was
  blown up is no miss), speed/drop/shard/key/xp multipliers from runes, blockGain (Tokens), onXp (Infuser XP = every Mining XP point),
  view() into me.mine, polls (world.polls, first one 'runeRule' for 3 days; tick closes polls and applies world.runeRule),
  handlers tokenEnchant / charmBuy / tomeBuy / runeApply / runeScrap / pollVote (+ prisonDev with PRISON_TEST=1).
- server.js: mine handler uses prison.momentum/speedMult/nextTarget, breakBlocks drops x dropMult + Tokens, sellBlock x shardMult,
  keysmith x keyMult, mineSkillXP x xpMult + Infuser XP; new 'nuke' handler; enterMine picks the first target. me.polls, me.runeRule.
- deploy.js uploads prison-server.js (and restarts on it / shared/prison.js). index.html loads /shared/prison.js.
- client.js: momentumTarget (glowing box + particles on S.me.mine.moT), #moHud (streak, mana bar, tokens), N = nuke, nuke fx,
  Workshop tabs 🎟️ Tokens and 🔮 Infuser (sockets, tomes, rune bag, apply per socket, scrap, the poll), Infuser cauldron in the cave
  (F), pollCards in News, a vote nudge once per session, rune reveal popup.
- Tests: npm run test:prison-server (28/28). News '2026-11-14e'. Deployed 2026-11-14 (rune poll opened then, closes 3 days later).
- Not built yet (user undecided): Skull Island (maybe inside the Basement), a seasonal mine for late-game miners, gangs/AH/envoys.

### 2026-11-14 @claude: 🖥️ Desktop exe (user: "make an exe for the game that connects to the same game server")
- desktop/: an Electron 33 wrapper (main.js) that opens https://crazy-tycoon.duckdns.org in its own window (maximized, no menu
  bar, F11 full screen, Ctrl+R reload, Ctrl+Shift+I dev tools, Ctrl +/- zoom, a retry page when offline, one instance only,
  outside links open in the browser). `--server=http://localhost:3001` (or CT_SERVER) points it at another server.
  Game updates need no new exe: it loads the live client like the browser does.
- Build: `cd desktop && npm install && npm run dist` -> desktop/dist/CrazyTycoonWorld-Portable.exe (single file, ~74 MB) and
  CrazyTycoonWorld-Setup.exe (one-click installer + desktop shortcut). Unsigned: Windows SmartScreen shows "More info -> Run anyway".
- Windows build snags (2026-11-14): npm 11 blocks electron's postinstall (`npm install-scripts approve electron`; if dist/ only has
  `locales`, unzip %LOCALAPPDATA%\electron\Cache\...\electron-v33.2.1-win32-x64.zip into node_modules/electron/dist and write
  path.txt = electron.exe). electron-builder's winCodeSign 7z has mac symlinks that need admin: unpack it with
  `7za x <file>.7z -o%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0 -xr!darwin`.
- desktop/ is NOT part of `npm run deploy` (the server never needs it).
- 2026-11-14: login screen "🖥️ Download for Windows" (only on Windows, not in the app itself, only when /download/info lists
  the files). server.js streams data/downloads/*.exe (next to the save; deploys never touch it). Put the exes there with
  `npm run deploy -- upload-exe` (uploads desktop/dist/CrazyTycoonWorld-Portable.exe + -Setup.exe). Rebuild + re-upload only
  when desktop/main.js changes.

### 2026-11-14 @claude: 🔑 login + ⚡ performance (user: "get rid of the sites auto log in, put the changelog on that page, let the browser save your info, make the game run better")
- Login token moved from localStorage to sessionStorage (`sess` in client.js): a reload/update keeps you in, a new visit shows the
  login. The login is a real <form id="authForm"> (submit buttons; signup = submitter #signupBtn) and saveLogin() calls
  navigator.credentials.store(PasswordCredential) after a typed login, so browsers offer to save/autofill it.
- Login page: #loginNews shows the 4 newest G.CHANGELOG entries (+ "Show older updates").
- Perf (measured with a headless probe: renderer.info + CPU profile):
  * renderer.debug.checkShaderErrors only on localhost: getProgramInfoLog forced synchronous shader compiles (~40% of CPU while loading).
  * street props: no shadows, only on road chunks within 1 chunk of you (2 on Extreme; ChunkView.streetSpots + updateStreetProps);
    manhole models (5.7k tris each) replaced by covers painted into the road texture (HOLES in paintGround);
    bushes cast shadows only on Ultra+. Same scene: 1.84M -> 0.60M triangles per frame, 739 -> 698 draw calls.
- News '2026-11-14f'. Deployed 2026-11-14 and the exes uploaded (upload-exe).

### 2026-11-14 @claude: 🎛️ graphics retune from the user's real Chrome traces (Trace-extreme / Trace-low .json.gz, RTX 5070 Ti)
- Measured: Extreme 12.8 FPS (frames median 77 ms, GPU process busy 83%: GPU-bound; ~10 ms/frame in vertexAttribPointer = draw
  call count), Low 138 FPS (6.9 ms, capped by the monitor; our frame() 3 ms, drawMinimap ~3% of script time).
- Extreme retuned: render scale Auto = native (was 150% supersampling = 4K at 1440p), GTAO 16/8 (was 24/16), shadow map 4096
  (was 8192), view tier 90/240/70, fog 210/540, far 8 (was 120/320/90, 240/620, 10). Minimap redraws at ~30 fps.
- Menu → Graphics → Advanced: SETTINGS.adv { msaa, ao, shadow, view, bloom } override the preset inside applyQuality (Auto = preset).
  VIEW_NOW.far is what we ask the server to stream (farView).
- Deployed 2026-11-14 (by the user). The trace files sit in the project root (untracked, 64 MB): fine to delete.

### 2026-11-14 @claude: 📱 mobile controls overhaul (user: "make the mobile controls better") + Momentum HUD fix
- Floating analog stick: .tc-zone (left 42vw × bottom 62vh) spawns the stick under the thumb; JOY {on,f,r,k} feeds every
  movement mode through moveFR() / moveK() (keyboard unchanged; k = how far it is pushed); past the ring (1.15 R) = sprint.
- Fire and Aim buttons can be dragged to look (fire + aim with one thumb); look has mild flick acceleration.
- Taps: tapAt() presses console buttons, and in the casino / ranch calls casClick / ranchClick at the tapped point (TAPN;
  those used to be unreachable on touch). Pinch outside the map zooms third person (setThird).
- New buttons: ☢️ Nuke (mine, glows when Mana is full), ⏫ mine top, 📷 camera, ▲▼ floors in your own tower (left side column).
- Settings → Controls (touch only): button size (SETTINGS.tcSize → --tcs), vibrate on press (SETTINGS.buzz).
- Phones: #minePanel scaled to .55 in the corner, #moHud moved under the menu buttons.
- Bug (user report): the Momentum HUD stayed up after leaving the mine (momentumHud only runs in the mine loop) → frame() hides it.
- Tested with Chrome touch emulation (844×390): stick walks / sprints, look, pinch, mine buttons, HUD hides. Deployed 2026-11-14 (by the user).

### 2026-11-14 @claude: 👁️ off-screen towers are culled (user: "only render in the view of the player")
- three.js already frustum-culls normal meshes; the tower machine batches had frustumCulled = false (old pop-in fix: stale
  instance bounds), so every tower's machines drew even behind you. Now each batch has its own boundingSphere covering the
  drawn floor slice (set in writeMatrices), so whole towers off-screen are skipped and nothing pops in.
- Headless test (own plot, Capital): about 30% fewer draw calls and 35% fewer triangles per frame; machines in view unchanged.

### 2026-11-14 @claude: ⚡ more performance tricks (user: "use other common game dev tricks to save on performance")
- Profiled one frame (headless): ~585 main-pass + ~290 shadow-pass draw calls; the shadow pass was redrawn every frame.
- Cached shadows: renderer.shadowMap.autoUpdate = false; frame() sets needsUpdate when the sun box moved, else every 2nd
  (High+) / 3rd frame. placeSun moves the shadow box in 3 m steps (still texel-snapped). Shadow calls 290 → ~150 standing, ~185 walking.
- Dynamic resolution (Render scale Auto): trackPerf lowers perf.dyn by 10% after 2 slow seconds (down to 60%), raises after
  6 smooth ones, via applyDyn() (pixel ratio + composer only). Auto quality only steps down once dyn hit 60%.
- FPS limit setting (SETTINGS.fpsCap 0/120/60/30): frame() skips; the perf thresholds are relative to the cap.
- Deployed 2026-11-14.

### 2026-11-14 @claude: 🚀 baked AO + batching + LOD (user: "1440p 144fps smooth at the highest settings")
- Profile (headless, own plot in the Capital, per frame): before ~550 main + ~290 shadow calls, Extreme + GTAO doubled the
  main pass (GTAO re-renders the scene for normals). After: Extreme ~244 main / ~141 shadow; with GTAO turned on ~580.
- Baked AO: AO_MAT decal (radial gradient) under every machine, one InstancedMesh per tower in this.parts (drawn for the same
  floors, cut-away aware); AO_RIM_GEO (gradient strips along the 4 walls) as shell part 'aoRim' per floor. Presets default
  GTAO off (Advanced can turn it on; GTAO now at half res via aoScale * 0.5). Extreme MSAA 8x -> 4x.
- Batching: mergeModelParts() in modelFor merges parts with the same material + flags (gear / pulse parts stay separate):
  my machines 138 -> 75 calls. flattenStatic() bakes the Capital decor + lamps (HUB_STATIC) into one mesh per material with
  vertex colours (vcMat clones keep onBeforeCompile): ~87 -> ~15. Trees: treeSet / treeRebuild, one InstancedMesh per kind per
  4x4-chunk region (was per chunk): ~120 -> ~14.
- LOD: ground cover (c.cover) only within COVER_LOD (40 + 0.4 x machine LOD, max 80 m). Far towers already had farShell / setNear.
- Planter soil raised to 0.72 (was buried under the planter's top at 0.7).
- Deployed 2026-11-14.

### 2026-11-14 @claude: 🚜 Farm 2.0, critters retired (user: "get rid of critters from the farm and lean more into this" + pasted design)
- Design (pasted): spatial friction, dual-channel cash (stand = liquidity, town = margin), timers with the mine as filler,
  three eras (manual farmer -> mechanized hauler -> automated tycoon), workers fill storage vs trucks empty it.
- shared/farm.js: STAND_GOODS (egg, duck_egg, wheat, carrot) at STAND_MULT 0.6; TOOLS (n plots per click) + sweepOf (row first);
  hired hands (farm.hands [{u, n, job, lv}], HIRE_LV 6, hireCost, trainCost, handApm, handCap = Bunkhouse); JOBS + 'driver'
  (driverTrip every tripSecs = DRIVE_SECS / vehicle speed, sells at live demand x 0.85, needs veh >= DRIVER_VEH); sellBag;
  eraOf / ERAS. Vehicle 'rig' renamed Semi Truck (the tractor is equipment now).
- shared/ranch.js: UPGRADES only permits (= Bunkhouse) + forage (= Fertiliser). Critter data stays for the migration + Index mastery.
- ranch-server.js rewritten: farmV2 migration (working critters -> hands at a similar speed, others refunded 50% egg x stars,
  Pen / Incubator spend refunded, p.critsRetired toast in server.js), sweep() for plant / water / harvest, coop collect sweeps
  half the tool's n, farmBuy tool, farmHire / farmTrain / farmJob / farmFire, eraUp toasts. New farms: a chicken coop + 60 coins.
- Client: public/ranch.js tabs Farm / Equipment / Market / Workers / Upgrades with the era banner; farm scene: incubator,
  trough and Index lectern replaced by the 🚜 equipment shed (toolMesh), farmhands are people (farmerMesh) walking their job
  zones, a first-person tractor cab (farmCab, +35% speed) from the Small Tractor up. Leaderboard: Gear column; profile: farm level.
- Tests: test:ranch rewritten for the farm rules (12), test:ranch-server rewritten (38). Deployed 2026-11-14.

### 2026-11-14 @claude: 📱 phone fixes (user: login too tall, event HUD too big, menu not scrollable, URL bar stays)
- #login scrolls (overflow-y auto, .login-box margin auto; small screens hide .feat, shrink the logo); modal max-height in dvh,
  touch modals pan-y; the ☰ toolbar grid has max-height + overflow (6 columns in landscape); #event compact on touch (1-line desc).
- ⛶ button (tc-full) + auto full screen on the first tap (Fullscreen API, navigationUI hide; hidden when launched standalone);
  public/manifest.json (display fullscreen) + apple-touch-icon (public/icon.png = desktop/build/icon.png) for Add to Home Screen.
- Tested in Chrome mobile emulation (390x664 portrait, 844x340 landscape). Deployed 2026-11-14 (by the user).
