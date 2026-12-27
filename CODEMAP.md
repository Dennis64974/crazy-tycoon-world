# Code map: where things live

Search for the **anchor** text (grep), don't trust line numbers. The big files are split into sections that start
with a `// =====…` header line; the title is on the next line (client.js) or the same line (server.js).

## server.js (Node: HTTP + WebSocket, all game logic the client can't be trusted with)
| Section anchor | What's there |
|---|---|
| `// ===================== Persistence` | `saveStore.load()` at start, `save()` = write everything now (shutdown, recovery), regular saving runs by itself; the files: save-store.js (live folder data/world3-live, world3.json pack, imports tool edits) |
| `Static files` | `ROUTES`: `/shared/`, `/vendor/three/` (node_modules/three), `/` = public/ |
| `Live client updates` | fingerprint of public/ + shared/, `reload` broadcast |
| `Runtime state` | events table, player stats counters (`p.stats.c`) |
| `World / districts` | district spiral, `sysChat` |
| `Players & accounts` | `function ensurePlayer` (defaults for new fields: keep old saves working), `giveKey`, scrypt login |
| `Bases` | `class BaseSim`: item-by-item factory sim vs rate mode |
| `Economy` / `Payloads` | `pledgePoints` (Great Works), `meState` (the `me` message; `send` routes it through `sendMe`, which sends only changed fields) |
| `Area of interest` / `Connections` | 5x5 chunk subscriptions, snapshots |
| `Prison mine` | mine blocks, `rollCrate`, `mineHandlers` (ignored while in the Basement unless `ANYWHERE`), contracts, Ore Rush |
| `World handlers` | tower/world actions |
| `THE BASEMENT` | shooter side mode: `bsmTick` (enemy AI, bolts, rings, sweeps, puddles), `bsmBossTick` / `bsmBossPat` (boss moves), `bsmTel` / `bsmTelHit` (telegraphs), `bsmDeal` / `bsmFinish` (all damage you deal), `bsmPjStep` (rockets, saws), `bsmKill`, `bsmHandlers` |
| `Guilds, daily quests, achievements` | |
| `World Boss` | Scrap Titan |
| `World systems` | world events, Great Works stages, leaderboards (`leaderboard` builds them; `lbTick`/`lbSend` send each player one HUD board or the full set, see `lbWant`) |
| `Tower VIPs & Shiny machines` | F3/F4: `shinyRoll` / `shinyParts` (called where droppers are bought/upgraded), `vipGild` (BaseSim), `vipTick` (own 1 s timer), `handlers.vipClaim`; test-only env `VIP_TEST=1`, `SHINY_TEST=1` |
| `WebSocket` | `const handlers = {` dispatch: `handlers[m.t]` for every client message |
| `Idle plots` | P6: `parkIdleTowers` (free plots of never-played accounts, `p.parked`), `unparkTower` (called in `attach`) |
| `World migrations` | one-time migrations, flagged in the save |

`safety.js` (required by server.js): per-IP limits (`LIMITS`, `clientIp`), word filter (`badName`, `cleanChat`), chat `command` (/report, mod /mute /kick /ban), errors.log, `event` -> events.log (scripts/analytics.js).

## shared/game.js (rules for BOTH sides; loaded as `G` in the browser)
| Anchor | What's there |
|---|---|
| `Procedural terrain` | world gen (deterministic, client and server build the same land) |
| `Tower plots` / `Conveyor lines` | floors, `LINE_SLOTS`, line costs, floor requirements |
| `Items & recipes` | floor ores, families, set tints, `orePriceAt`, `floorScale` |
| `const MACHINES` | upgradable machines, tiers |
| `Prison mine` | ranks, `PRISON_SHOP`, mine themes, combo, contracts |
| `Quests` | quest chain, Hub Traders |
| `const WORKS` / `const PRESTIGE_SHOP` | Great Works, Prestige Shop perks |
| `const CRATES` | crate types and reward pools |
| `const BSM` | Basement numbers; `ENEMIES` (per zone, bosses with `boss.phases`), `BSM_HAZ`, `BSM_LAYOUTS`, `BSM_ZONES`, `bsmFloorPlan`, `GUNS`, `GUN_TIERS`, `GUN_MASTERY`, `GUN_VARIANTS`, `gunDef` |
| `const CHANGELOG` | in-game news: **add an entry with a new id for every player-visible update** |

## public/client.js (ES module, three.js; the whole client)
Section titles (the line after each `// =====` header):
| Title | What's there |
|---|---|
| `Renderer / scene / post` | renderer, post-processing, helpers: `std`, `glow`, `box`, `cyl`, `decal()` / `decalOf()` / `glowDecal()` (no z-fighting), `zAudit`, `sfx` |
| `Machine models` | dropper/belt/upgrader/dock models |
| `State` | `const S = {` the client state |
| `Chunk views` | terrain, towers, instanced shells |
| `Great Works` | Capital monuments |
| `Players / meteors / ghost` | avatars, `applyLook`, cosmetics |
| `Prison mine` | first-person mine (`MINE_ORIGIN`) |
| `The Basement` | shooter (`BSM_ORIGIN`) |
| `Network` | `function handle(m)`: one `case` per server message (`case 'it'` = items, 6 numbers each: change with server `packet()`) |
| `HUD` | HUD updates |
| `Modals` | `openModal(kind)`, `function renderModal()` (branches on `modalKind`; returns early until `S.me` exists) |
| `Input` | `function action(a)`, keys, `TRAVEL_KEYS` |
| `Movement & interaction` | walking, collisions, physical buttons |
| `Main loop` | frame loop |

## Other files
- `shared/parkour.js` 🏃 Parkour rules (global PKR): PHYS, MOVES, WORLDS/LEVELS/TRIALS, UPGRADES, `physFor`, PIECES + `course` / `levelCourse` / `trialCourse` / `endless`, `towerMult`. Server: parkour-server.js. Client: public/parkour.js (createParkourMode; `step` = physics, `sim` = test hook)
- `shared/purr.js` 🐱 Purr Tycoon rules + engine (global PURR): UNITS, UP (kinds tier/pet/glob/yarn), ACH, BUFFS, GOLD; `bulkCost`, `sellValue`, `basePps`, `pps`, `ppc`, `settle` (piecewise at buff ends), `crate`, `revealed` (fog), `newAch`; S3: `ASTRAL`, `AURAS`, `ascend`, `levelOf`, `pendingLv`, `gain`; S4: `stage`, `GREM`, `popGrem`, research kind 'res'; S5: `TUNA`, `MINI`, `SPELLS`, `GODS`, `PLANTS`, `GOODS`; S6: `SEASONS`, `TREATS`, `FORT`, `SHADOW`. Design: PURR-DESIGN.md. Tests: scripts/test-purr-k.js
- `purr-server.js` 🐱 Purr Tycoon server (makePurr): `ensure`, `login` / `logout` (offline catch-up), golden-dot timer, handlers `purrOpen/Close/Pet/Buy/Sell/Up/Dot`
- `public/purr.js` 🐱 Purr Tycoon client (createPurrMode): full-screen panel (CSS inside), `open/close/toggle/isOpen/onMsg`, optimistic pets + `purrSync`, crate/tooltips/units/fog, golden dot
- `shared/pads.js` / `pads-server.js` / `public/pads.js` 🏭 Tower Pad Rework (Phases 1–2 & 5 behind `PADS_PROTO=1`, global `PADS`): 6 complete themes (`foundry`, `crystal`, `arcade`, `garden`, `ice`, `quantum`, 22–24 pads each), Tier 2+ scaling (`floorMeta`), active-floor 3D streaming, multi-floor Elevator climbing (`padGotoFloor`), Prestige (+50 maxFloors & +50% mult), expensive Auto-Build cascade (`padBuyAutoBuild`/`padAutoStep`), ghost previews, edge-triggered walk-over + touch tap-to-buy, 6 animated set pieces, and integrated `🤖 Robots` drawer. Tests: `scripts/test-pads.js` (`npm run test:pads`). Theme decisions: `WAYS` + `wayMult` in shared/pads.js (FUN-H), `renderWay`/`tickWay` in public/pads.js.
- `shared/robots.js` / `robots-server.js` 🤖 Tower-Wide Robot Team & Lobby Conveyor (Phase 3 behind `PADS_PROTO=1`, global `ROBOTS`): 18 original robots across 5 rarities, 3→12 slots, theme & tower-wide boosts (`multFor`), Equip Best, cascading 3-to-1 merge, live 4-offer Lobby Conveyor, survives prestige. Tests: `scripts/test-robots.js` (`npm run test:robots`).
- `pads-launch-server.js` 🚀 Tower Pad Launch (Phase 4 behind `PADS_PROTO=1`): deterministic idempotent `convertTowerToPads` (never drops income), per-player pre-reset backup (`backupPlayer`), `fullResetPlayer`, one-time `padLaunchChoice` handler + two-step `padLaunch` modal in `client.js`. Tests: `scripts/test-pads-launch.js` (`npm run test:pads-launch`).
- `public/expeditions.js` 🧭 Expeditions screen (createExpeditionsUI; modal 'exped', badge from me.exp; server: empire-server.js expStart/expClaim, preview: EMPIRE.expeditionPreview)
- `public/portals.js` 🚪 Portal doors (createPortals; client.js: `portals.update(dt, t, inWorld, PORTAL_OPTS)` + `portals.render(qualityLevel)` just before composer.render, `portals.interact(consider, PORTAL_OPTS)` in findInteract): DOORS (3 on the inside of your tower's south wall, lx offsets), buildDoor (frame, hinged leaves, portal ShaderMaterial sampling a render target at its screen position), BUILD (one small THREE.Scene per place: mine/basement/run, anchor = doorway, everything at z < 0). Portal camera = anchor × inverse(portal) × camera. PORTAL_OPTS.lock / .enter → action(d.act).
- `public/life.js` 🌿 Ambient life (createLife; client.js calls `life.update(dt, now, t, lifePlace(), …)` in frame()): motes per place (MOTES), flyers (FLYERS: bird/gull/bat), butterflies, townsfolk (`tickPeds`, `pedOk` = sidewalks + hub plazas), pigeons (`tickPigeons`, scatter + sfx 'flap'), walk map (`buildWalkMap`: top-down depth render, >40 cm = blocked). `plan(place, night)` says what lives where. Visual only.
- `public/vip.js` 🎩 Tower VIPs + ✨ Shiny droppers (createVips): VIP figures by the elevator (`G.vipSpot`), `interact` (E), `onMsg` ('vipNew' / 'vipGot' / 'shiny'), `shinyDecor(view)` rainbow band (called at the end of buildMachines). Rules: G.VIP, G.SHINY
- `public/codex.js` 📖 Ore Codex menu (createCodexUI: renderModal for modal 'codex', onMsg for 'codex' / 'codexEv'). Rules: shared/game.js `Ore Codex (F2)` block (CODEX, codexStars, codexPage, codexFamBonus); server: `// ===================== Ore Codex (F2)` (codexShip / codexGild / codexCheck / codexFlush / codexState, handler `codex`)
- `public/bsm-models.js` Basement enemy models (procedural + glTF characters) and zone dressing (`makeBsmKit`)
- `public/icons.js` 🎨 the SVG icon set + MutationObserver that swaps known emoji in page text for icons (`ICONS` list, `window.__icons`)
- `public/index.html` HUD markup · `public/style.css` styles · `public/sfx.js` sound effects · `public/music.js` music
- `public/tex/` CC0 textures (credits inside)
- `scripts/test-basement-server.js` (`npm run test:basement`), `scripts/shot-basement.js` (Basement screenshots)
- `scripts/check.js` tests (`CHECK_PORT`, `CHECK_DBG` env vars) · `scripts/online.js` tunnel + supervisor ·
  `scripts/deploy.js` cloud deploy · `scripts/reset-players.js`, `scripts/grant-floors.js` save tools (stop the server first)
- `deploy/` cloud setup (`deploy.json` is private, gitignored)
- `data/` saves and backups (gitignored; never edit without the user's OK)
- ⛏️ The Mine (default): `shared/mine.js` rules (STRATA, TOOLS, blockAt, nextGoal, convertOld), `mine-server.js` handlers `mineV2*` + `breakAll` (stratum tricks), `public/mine.js` createMine (rebuild = rock mesh, step = walking + jet, digging, drawHud, panel = shops). client.js: `mine2()` / `mine2On()` next to enterMineView. The `Prison mine` sections are the old mine (MINE_V2=0).
