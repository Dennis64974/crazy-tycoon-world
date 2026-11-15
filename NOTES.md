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
- Still open (need the user's direction): third game mode redo, 100% UI overhaul, plot-size upgrade, boss-fight rework specifics,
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
- Feedback still open: tower progression too quick late / early floors uneven, cheaper-floors perk late-game, boosts too easy,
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
