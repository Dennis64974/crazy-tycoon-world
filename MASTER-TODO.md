# Crazy Tycoon World — Master Unfinished To-Do List

> Generated 2026-12-16 by `@antigravity`. Consolidates **every single unfinished task** across `TASKS.md`, `TYCOON-RESEARCH.md`, `GAMEPLAY-RESEARCH.txt`, `TOWER-LOOP-DESIGN.md`, `MINE-DESIGN.md`, and `TOWER-BUILD-INSTRUCTIONS.md`. Completed items (Wave 1 `B12/B20/B22/B25–B28/B30/B38–B40`, Tower Pad Rework Phases 1–6, Studio Graphics/Hand/3D Robots, Go-Public `P1/P2/P4/P6/P8/P13/P16`, etc.) are excluded so every line below is genuinely **still to do**.

---

## 1. Tower Pad Rework — Polish, Balance & Missing Connections (`U11`)
- [ ] **Unify Pad Tower wallet (`p.padProto.cash`) with main `p.cash` (or finalize dual-wallet rule)** `[ASK]` — decide whether Pad Tower spends/earns main player cash so Crates, Mine, Basement, Parkour, and Purr feed directly into buying pads.
- [x] **In-world Prestige & Auto-Build access (now that the top bar is removed)** — wired cleanly into Tab 2 (`🏛️ Tower & Prestige`) of the physical Robot Conveyor Kiosk drawer (`#padsRobots`) with zero top-bar clutter.
- [x] **`[U11-3]` Simulate & lock 50-floor/prestige pad economy curve** — locked 10-theme order with polynomial payback dilation `2.8^f * (1 + 4.5*f + 0.20*f^2)`, `prestigeMult = 1 + 0.75*p`, `$2.5M` Auto-Build, `$10M` Floor Skip (`×8/lvl`), and extended `scripts/research-pads.cjs --floors 250 --prestige 4 --robots`.
- [x] **Expand beyond 6 themes (Themes 7–10)** — added `magma` (🌋 Magma Forge), `biolume` (🍄 Biolume Grotto), `clockwork` (⚙️ Clockwork Spire), and `cyber` (🌐 Cyber Vault) with unique opening choices & animated 3D centerpieces (Tier 2+ now starts on Floor 11).
- [x] **Per-theme music / ambient audio beds** — added 10-theme procedural Web Audio ambient bed engine (`THEME_BEDS`) in `public/sfx.js` scaling smoothly with floor completion % and crossfading on floor switches.
- [x] **Visible multi-floor exterior theme sync** — `ChunkView.buildBuilding` now tints exterior tower floor glass/trim by Pad Theme across all 10 themes on the World Map & skyline.
- [ ] **Full legacy console/lines code retirement (Phase 6 cleanup)** `[ASK]` — once Pad Tower is 100% settled, decide whether to permanently retire the old `Lines` modal / `buyLine` / `upgrade` console code (and update `scripts/check.js` to test pad buying instead).

---

## 2. Mine Rebuild — S&Miner Blueprint (`U10` / `B42`, design in `MINE-DESIGN.md`)
*(All code awaits owner approval of the 5 `[ASK]` questions in `MINE-DESIGN.md`: private vs. shared shaft, hazard penalty tuning, veteran migration vs. fresh Mine start, Deepworks lantern pets, optional Robot synergy.)*
- [x] **`[U10-P1]` Phase 1 Vertical Slice (`MINE_V2=1`)** — built `shared/mine.js`, `mine-server.js`, `public/mine.js`, and `scripts/test-mine-v2.js` (32/32): Surface Outpost, `20×20` seeded voxel shaft, Strata 1–3, Cargo Pack +25% Bulk Haul, `<4 KB` sparse/bitset delta saves, `±12` POM `InstancedMesh` streaming, wired into `server.js`.
- [ ] **`[U10-P2]` Phase 2 Full 8 Strata, Gear & Talents** — Strata 4–8 (`150–400 m` + endless Deep Abyss: Frostbite Seam, Biolume Grotto, Obsidian Rift, Magma Mantle, Abyssal Core), 8+ digging tool tiers (Iron-Tipped Pick → Rotary Bore `1×2` → Plasma Cutter → Dual-Beam `2×2` → Core Resonator → Prestige Drills), Headlamp, Ore Scanner (`Q`), Recall Tether (`R`), Jump Thrusters, Satchel Charges (`G`), 3-branch Core Talent Tree (Excavation / Logistics / Spelunking), physical Auto-Drills at Elevator landings, Core Prestige at 400 m (`🔶 Core Tokens`).
- [ ] **`[U10-P3]` Phase 3 Veteran Migration & Switchover** — lossless `sideMult(p)` Mastery floor migration, retire Prison Ranks A–Z / `rankQuota` / 5-currency soup (`🎟️ Tokens`, `✳️ Infuser XP`, `🔮 Mana`, Runes/Tomes/Charms), clean legacy Mine cleanup.

---

## 3. *Time Warpers*-Inspired Mechanics (`R49`–`R53`)
- [x] **`[R49]` Milestone Team Perk Card Drafts** — 6 stacking Robot Squad perk cards drafted every 3 unlocked floors, persisting across prestige and wired into `teamMult`, conveyor pricing, and Lucky Scanner odds.
- [x] **`[R50]` Spend-Without-Regret Lifetime Prestige Multiplier** — tracks lifetime Prestige Stars & Core Tokens in `shared/liveops.js` / `liveops-server.js` (up to `×3.5` permanent baseline boost even after spending).
- [x] **`[R51]` Starting-Floor Skip Prestige Perk** — purchasable `padBuyFloorSkip` upgrade in the Kiosk's `🏛️ Tower & Prestige` tab that auto-completes early floors on Prestige.
- [x] **`[R52]` Deep-Basement Behavior-Changing Gun Augments & Tactical Strike** — `shared/bsm-augments.js` + `bsm-augments-server.js`: 6 behavior-changing augments (`pierce`, `ricochet`, `chain`, `homing`, `cryo`, `splash`), 2-slot cap, and Orbital Tactical Strike (25 kills / 45 s CD).
- [x] **`[R53]` Seamless Active ↔ Idle Basement Combat Assist** — 5-tier Deployable Auto-Turret unlocked and managed in `shared/bsm-augments.js` + `bsm-augments-server.js` alongside active aiming.

---

## 4. Core Tower Depth, Economy & Progression (`B` / `T` Backlog)
- [x] **`[B1]` / `[T12-tune]` First-hour pacing & late-run curve** — polynomial dilation curve hits Floor 10 in ~25 active min and Floor 50 in ~4.4 h, with `1 + 0.75*p` accelerating Run 2+.
- [x] **`[B2]` Per-floor upgrade breakpoints** — `PADS.floorBreakpoints()` (`×1.5` Full Line, `×1.35` All Decor, `×2.0` Mastered) wired into `shared/pads.js`, `pads-server.js`, and `public/pads.js`.
- [x] **`[B3]` Floor Traits** — 5 traits (`rich_vein`, `magnetic`, `lucky_seam`, `overcharged`, `echo`) fixed F2–F10 & re-rolled per Prestige F11+, previewed in Elevator (`shared/pads.js`, `pads-server.js`, `public/pads.js`).
- [x] **`[B5]` / `[T15]` Adjacency / Ore-Family Synergies** — 5 complementary Theme Pair Synergies (`+15%` each via `PADS.activeSynergies`) surfaced in Kiosk Tab 2.
- [x] **`[B6]` New rule per Prestige/Ascension set** — `PADS.prestigeUnlocks()` unlocks concrete mechanics at P1, P2, P3, P5, and P8 (`shared/pads.js`, `pads-server.js`, `public/pads.js`).
- [x] **`[B7]` / `[T36]` Opt-in Prestige Challenge Runs** — 6 mutators (`no_boosts`, `half_speed`, `minimalist`, `solo_bot`, `no_skip`, `inflation`) in `shared/challenges.js`, `pads-server.js`, and `public/pads.js` (`test-prestige-depth.js`).
- [x] **`[B8]` / `[T27]` Floor Blueprints** — save/apply/copy/import `CTBP1:...` floor build orders in `shared/pads.js`, `pads-server.js`, and `public/pads.js`.
- [x] **`[B9]` 3-Branch Prestige Skill Tree + Keeper Slot** — reorganized `G.PRESTIGE_SHOP` into **⚡ Velocity / 💰 Wealth / 🤖 Automation** + 3 Tier-4 capstones + `p.keeper` floor preservation (`shared/game.js`, `server.js`, `pads-server.js`, `public/client.js`).
- [x] **`[B10]` Second Prestige Layer ("Skyline" / Relics)** — P8 + Floor 100 Skyline Ascension with 5 permanent Relics (`shared/skyline.js`, `skyline-server.js`, `test-skyline-seasons.js` 8/8, wired into `server.js`).
- [x] **`[B11]` Achievement "Polish" Multiplier** — capped `+35%` Achievement Polish multiplier in `shared/empire.js` / `empire-server.js`, wired into server `getRobotMult`.
- [x] **`[B13]` / `[T33]` Active Robot / Manager Cooldown Abilities** — *Overclock* (`Z`, ×2.5 speed), *Appraise* (`X`, ×2.0 value), and *Bargain* (`V`, −25% pad/slot/conveyor costs) in `shared/robots.js`, `robots-server.js`, `pads-server.js`, and `public/pads.js`.
- [x] **`[B14]` / `[T28]` "🔥 Hot Ores" Rotating Server Market Trends** — `+40%` sell value on 2 rotating themes every 30 minutes in `shared/liveops.js` / `liveops-server.js`, wired into server `getRobotMult`.
- [x] **`[B15]` / `[T32]` Optional Floor Mini-Emergencies** — positive opt-in bursts (*⚡ Power Surge* 45 s ×3 output, *🎩 VIP Rush*) in `shared/liveops.js` / `liveops-server.js`.
- [x] **`[B16]` / `[T38]` R&D Tech Tree (Ore Codex Sample Research)** — 10-node Ore Codex R&D Tech Tree in `shared/empire.js` / `empire-server.js`.
- [x] **`[B17]` / `[T35]` Tower Specialization Archetypes** — *Speed Syndicate*, *Gilded Guild*, and *Vault Baron* selectable at P1+ in `shared/pads.js`, `pads-server.js`, and `public/pads.js`.
- [x] **`[B18]` / `[T25]` Bulk Buy (`×1 / ×10 / ×Max / Next`)** — `padBuyBulk` ("⚡ Buy All Affordable", hotkey `B`) wired into `pads-server.js` and `public/pads.js`.
- [x] **`[B19]` Stacking Ore Mutations** — `❄️ Frozen` (×1.8), `🔥 Molten` (×2.2), and `🌈 Prismatic` (×4.0) stacking up to `×25` with visual belt glow, floating popups, and Codex badges.
- [x] **`[B21]` Part 2 — Physical "One Shipment" Lobby Case & Ore Replay** — 3D glass trophy pedestal in Floor 1 Lobby (`[-9.2, 8.0]`) displaying personal-best mutated ore with `E` / Kiosk 2.5 s Replay Shipment animation.
- [x] **`[B23]` & `[B24]` Shiny & VIP Markers** — `✨ SHINY` markers across menus/inspect and `🎩 VIP` floor badges inside the Elevator modal (`public/client.js`, `public/codex.js`, `public/style.css`).

---

## 5. Social, Retention & Live Ops
- [x] **`[B29]` / `[T37]` Small-Group Co-Op Tower Contracts (2–4 players)** — 24 h shared goals with solo path & anti-duplicate claims in `shared/empire.js` / `empire-server.js`.
- [x] **`[B31]` Monthly Limited-Time Event Floor** — 4 rotating Quarterly Event Floors (18 fast pads, 3 milestone tiers, +1% capped Trophy) in `shared/liveops.js` & `liveops-server.js`.
- [x] **`[B32]` Timed Exotic Biome Expeditions** — 4-biome timed Robot Expeditions (15 m / 1 h / 4 h) in `shared/empire.js` / `empire-server.js`.
- [x] **`[B33]` / `[U4]` Seasons with Leaderboard Resets** — Track-Only 30-day UTC Seasonal Ladder (`S_YYYY_MM`, zero tower wipe, 5 reward tiers + permanent Season Trophies) in `shared/liveops.js` & `liveops-server.js`.
- [x] **`[B34]` Daily Login Streak Protection** — grace/freeze shields (max 3) in `shared/liveops.js` / `liveops-server.js`, wired into `onLogin`.
- [x] **`[B35]` Asymmetric Check-In Clocks** — staggered 1 h / 4 h / 12 h claimable bonuses in `shared/liveops.js` / `liveops-server.js`.
- [x] **`[B36]` Raid Rules Audit** — fixed all 7 live raid exploits (`raid.dropCarry` on TP, 10 m victim shield, peaceful toggle, side-mode protection, 20% door damage cap, 8 s interruptible escape + 25% slow, 75% insurance + 25% bounty, defender HUD & Defend Lobby button; 9/9 `test-raid.js`).
- [x] **`[B37]` Login "What's New" Polish** — non-blocking top-center `#whatsNewBanner` for unread `G.CHANGELOG` entries in `public/client.js`.

---

## 6. Other Side Modes & Audio/Visual Polish
- [x] **`[B43]` Basement Full Depth Pass** — wired all 6 Gun Augments, Orbital Tactical Strike AoE + 3D beam (`X`), 5-tier 3D Deployable Auto-Turret, `#bsmBar` HUD, and Armory `⚡ Augments & Turret` tab (86/86 `test-basement-server.js`).
- [ ] **`[B41]` Real CC0 Cat Purr / Meow Recordings** *(needs audio files from user)* — replace synthesized Purr Tycoon cat sounds.
- [ ] **`[B44]` Fully Delete Retired Farm / Fishing / Casino Code** `[ASK]` — remove remaining inert legacy code once confirmed safe.
- [ ] **`[B45]` Parkour Value vs. Upkeep Review** `[ASK]` — confirm whether to expand Parkour further or keep it compact.
- [ ] **`[U8]` Real Live Portal Previews (Back Burner)** — render real Sky Run scene inside portal door instead of stand-in diorama when requested.

---

## 7. Onboarding, UX, Mobile & Code Health
- [x] **`[P7]` / `[B46]` First-5-Minutes Guided Tutorial** — non-blocking 6-step Pad Tower HUD pill (`public/tutorial.js`), monotonic `tutAdvance` (+1 common key reward), skip & veteran auto-skip (`test-tutorial.js` 15/15).
- [x] **`[P12]` / `[B47]` Guest Play** — `▶ PLAY NOW (NO ACCOUNT)` auto-plot entry, `localStorage` guest auto-resume, seamless `claimGuest` account upgrade with zero progress loss, anti-spam limits & 7d/30d TTL purge (`test-guest-mod.js` 36/36).
- [x] **`[B48]` In-Game "How It Works" Tooltips for Every System** — collapsible `<details class="how-fold">` explainers added across Tower, Perks, Goals, and Codex screens.
- [x] **`[P15]` / `[B49]` Remaining Mobile & Real-Device Polish** — landscape/notch safe-area CSS, modal tab-bar `✕` clearance, and touch-wording updates shipped *(real iOS Safari / Android Chrome smoke-test after deploy)*.
- [x] **`[P5]` / `[B50]` / `[B51]` Moderator UI & Forced Rename Flow** — 3-tab `#modDrawer` (`Shift+M`), shared `safety.applyAction()`, and blocking Forced Rename modal + atomic `submitRename` re-key (`test-guest-mod.js` 36/36).
- [ ] **`[T23]` / `[B52]` Split `public/client.js` (~8,000 lines) into ES Modules** — break out render helpers, Mine, Basement, network, HUD, modals, and input into clean modules (pure refactor, run `check.js` after each split).

---

## 8. Go-Public Ops, Scaling, Legal & Telemetry
- [ ] **`[P3]` / `[B53]` Move to Oracle Always Free Ampere A1 (4 cores / 24 GB RAM)** *(needs user Oracle console)* — required to hold 500 concurrent players smoothly; update `deploy/setup-server.sh` for `arm64`.
- [x] **`[P11]` / `[B54]` Staging Service on VM** — added `--staging` support to `deploy/setup-server.sh` (`PORT=3002`, `/opt/crazy-tycoon-staging`, Caddy block) and `scripts/deploy.js`.
- [ ] **`[P10]` / `[B55]` Uptime Monitor on `/health`** *(needs user email)* — set up free UptimeRobot alert for `https://crazy-tycoon.duckdns.org/health`.
- [ ] **`[P14]` / `[B56]` Custom Domain + Landing Page** *(needs user)* — dedicated domain + screenshots/trailer landing page.
- [ ] **`[P9]` / `[B57]` Icon Licence Audit** *(needs user)* — verify SunGraphica (`g-*`, `o-*`) and Tycoon UI Icons v1 (`t-*`) store licences allow use in a free online game, or swap them for CC0 icons.
- [ ] **`[B58]` 7-Day Telemetry Rebalance Review** — run `node scripts/deploy.js analytics` and `telemetry` after 1 week of live traffic and rebalance drop-off points from real data.
