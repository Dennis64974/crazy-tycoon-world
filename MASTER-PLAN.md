# Crazy Tycoon World — Master Implementation Plan (`MASTER-PLAN.md`)

> Synthesized 2026-12-16 by `@antigravity` from a 4-agent parallel codebase audit.
> Covers **all 36 remaining items** in `MASTER-TODO.md` with exact file paths, schemas, formulas, WebSocket contracts, and conflict-free execution waves so **@antigravity**, **Claude**, and **ChatGPT** can execute directly without guesswork.

---

## 0. Fast-Track `[ASK]` Owner Decisions — ✅ ALL DEFAULTS APPROVED (2026-12-16)

> Owner approved all recommended defaults below (`ASK-W1..W4`, `ASK-P1`, `ASK-L1`, `ASK-M1..5`, `ASK-K1`). Waves 2–5 are all unlocked for execution.

| ID | Decision | Recommended Default | Alt Option |
|---|---|---|---|
| **ASK-W1** | Pad Tower Wallet (`p.padProto.cash` vs `p.cash`) | **Option A: Full Unification into `p.cash`** (`padPrestige` resets `p.cash = 100` & `vault = 0`, keeps Robots/Stars/Keys/Mine/Basement) | Option B: Dual wallet + cross-mode stipend |
| **ASK-W2** | 50-Floor Economy & Theme Order (`U11-3`, `B1`) | Lock 10-theme order (`foundry → … → cyber`) + polynomial curve (`F10 ≈ 25m`, `F50 ≈ 4.4h`) + Run 2+ faster (`prestigeMult = 1 + 0.75*p`) | Steady 4–6 h per prestige (`1 + 0.5*p`) |
| **ASK-W3** | Floor Traits (`B3`) & Synergies (`B5`) | Traits **fixed** F2–F10 & **re-rolled per Prestige** F11+; Synergies = **Option B (Theme Pair Sets, +15%)** | Traits fixed everywhere; Option C swappable floor module |
| **ASK-W4** | Legacy Lines Retirement (Phase 6) | **Retire** `Lines` modal / `buyLine` / `sims` loop (keep `p.stars`/`p.shop` & 1-cycle veteran converter; update `check.js` to test pads) | Keep legacy Lines hidden in background |
| **ASK-P1** | Prestige Milestones (`B6`) & Skyline (`B10`) | Track `max(p.padProto.prestige, p.asc)`; Skyline unlocks at **P8 + F100** (keeps `p.shop` intact) | Track Pad Prestige only; P5 + F50 |
| **ASK-L1** | Event Floor (`B31`) & Seasons (`B33/U4`) | **Quarterly** Event Floor (4/yr); **Track-only Seasonal Ladder** (zero wipe, permanent trophies + keys) | Monthly (12/yr); separate seasonal character |
| **ASK-M1–5** | Mine v2 (`U10` in `MINE-DESIGN.md`) | **1A** Private `20×20×400m` shaft · **2A** Soft Suit Shield (keep 85% cargo) · **3A** Lossless veteran migration · **4B** Retire Deepworks pets (avoid Robot overlap) · **5A** Mastery + Crates + Great Works synergy only | See `MINE-DESIGN.md` §[ASK] |
| **ASK-K1** | Parkour (`B45`) & Farm/Fish/Casino (`B44`) | **Freeze Parkour** compact (902 LOC, zero bugs); **Park `B44`** (99% already deleted; drop 40-line refund shim after 30 days) | Expand Parkour |

---

## 1. Conflict-Free Execution Waves (Ready for Parallel Swarms)

### Wave 2 — High-Impact Immediate Wins (Zero `[ASK]` Blockers — Start Anytime)
| Agent Slot | Items | Effort | Primary Files |
|---|---|---|---|
| **2A** | **`B43` Basement Depth Live Wiring** (6 Gun Augments, Orbital Strike beam, 3D Auto-Turret, Armory tab, HUD) | **M** | `server.js` (Basement block), `bsm-augments-server.js`, `public/client.js` (BSM block), `public/index.html`, `scripts/test-basement-server.js` |
| **2B** | **`B36` Raid Rules Audit** (fix 7 live exploits: drop crate on TP, 10m shield, active-presence check, 8s escape + 25% slow, 75% insurance + 25% bounty) + **`B37` Login Queue & What's New Banner** | **M + S** | `raid-server.js`, `shared/raid.js`, `server.js` (TP hooks), `public/client.js` (Login Queue + Raid HUD), `public/style.css` |
| **2C** | **Per-Theme Ambient Audio Beds** (all 10 themes in Web Audio scaling with completion %) + **`B2` Floor Breakpoints** + **`B18` Bulk Buy** (`padBuyBulk` + `×1/×10/Max`) | **M + S + S** | `public/sfx.js`, `shared/pads.js`, `pads-server.js`, `public/pads.js` |
| **2D** | **`B13/T33` Active Robot Cooldown Abilities** (*Overclock*, *Appraise*, *Bargain*) + **`B19` Stacking Ore Mutations** (`❄️🔥🌈`) + **`B21` Lobby Trophy Case** | **M + M** | `shared/robots.js`, `robots-server.js`, `shared/pads.js`, `pads-server.js`, `public/pads.js`, `public/codex.js` |

### Wave 3 — Onboarding, Growth, Auth & Prestige Depth
| Agent Slot | Items | Effort | Primary Files |
|---|---|---|---|
| **3A** | **`P7/B46` First-5-Minutes Guided Tutorial** (6-step non-blocking HUD pill + 3D floor beacons) | **M** | `public/tutorial.js` (new), `public/pads.js`, `public/portals.js`, `server.js` (`tutAdvance`) |
| **3B** | **`P12/B47` Guest Play** (`▶ PLAY NOW`, auto-plot, `claimGuest` seamless account save, 7d/30d TTL purge, anti-spam) | **M** | `server.js` (`onAuth`, `claimGuest`, `pruneAbandonedGuests`), `safety.js`, `public/index.html`, `public/client.js` |
| **3C** | **`P5/B50/B51` In-Game Mod Drawer & Forced Rename Gate** | **M** | `safety.js` (`applyAction`), `server.js` (`modList`/`modAct`/`submitRename`), `public/client.js` |
| **3D** | **`B9` 3-Branch Prestige Skill Tree + Keeper Slot** + **`B6/B7/B8/B17`** (P1–P8 Rules, 6 Challenge Runs, Floor Blueprints, 3 Archetypes) *(after `ASK-P1`)* | **L** | `shared/game.js`, `shared/challenges.js` (new), `shared/pads.js`, `pads-server.js`, `public/pads.js`, `public/client.js` |

### Wave 4 — Economy Tuning, Wallet Unification & Mine Rebuild (`U10`) *(after `ASK-W1..W4`, `ASK-M1..M5`)*
| Agent Slot | Items | Effort | Primary Files |
|---|---|---|---|
| **4A** | **`U11-3`/`B1` 50-Floor Economy Curve** + **Wallet Unification (`p.padProto.cash → p.cash`)** + **`B3` Floor Traits & `B5` Theme Synergies** + **Phase 6 Legacy Lines Retirement** | **L** | `shared/pads.js`, `pads-server.js`, `robots-server.js`, `pads-launch-server.js`, `server.js`, `scripts/research-pads.cjs`, `scripts/check.js` |
| **4B** | **`U10-P1` Mine v2 Vertical Slice (`MINE_V2=1`)**: Surface Outpost, `20×20` seeded shaft, Strata 1–3, `<4 KB` delta saves, `mineVoxelMat` POM streaming | **L** | `shared/mine.js`, `mine-server.js`, `public/mine.js`, `scripts/test-mine-v2.js` |
| **4C** | **`U10-P2` Mine v2 Full 8 Strata, Gear, Talents & Auto-Drills** → **`U10-P3` Veteran Migration & Switchover** | **L + M** | `shared/mine.js`, `mine-server.js`, `public/mine.js`, `scripts/sim-mine.js`, `public/portals.js` |
| **4D** | **`B10` Skyline Relics** + **`B31` Event Floor** + **`B33/U4` Seasonal Ladder** *(after `ASK-L1`, `ASK-P1`)* | **L** | `shared/skyline.js`, `shared/liveops.js`, `liveops-server.js`, `pads-server.js`, `public/client.js` |

### Wave 5 — Code Health & Go-Public Operations
| Agent Slot | Items | Effort | Primary Files |
|---|---|---|---|
| **5A** | **`T23/B52` Split `public/client.js` (8,010 → ~2,600 LOC)** in 6 safe incremental steps (`cl-dom`/`cl-minimap` → `cl-render` → `cl-mine` → `cl-basement` → `cl-modals` → `cl-hud`/`cl-input`), running `check.js` after each | **L** | `public/cl-*.js`, `public/client.js` |
| **5B** | **Go-Public Ops**: `P11/B54` Staging VM service (`deploy.js --staging`), `P3/B53` Ampere A1 `arm64` (`LimitNOFILE=65535`, `NODE_OPTIONS`), `P9/B57` swap/audit 15 icons (`g-*`, `o-*`, `t-*`), `P10/B55` UptimeRobot `/health`, `P14/B56` custom domain + landing, `B58` 7-day telemetry review | **M** | `deploy/setup-server.sh`, `scripts/deploy.js`, `public/icons.js`, `public/index.html` |

---

## 2. Pillar 1 — Tower Economy, Wallet, Theme Audio & Core Depth

### 2.1 Pad Tower Wallet Unification (`ASK-W1`, Effort: M)
- **Root issue**: Crates, Mine, Basement, Parkour, Daily Login, Quests, VIPs, and Drones credit `p.cash`, while `pads-server.js` & `robots-server.js` spend/earn `p.padProto.cash`.
- **Recommended Option A**: Retire `p.padProto.cash`. `PADS.settle()` returns `gain` and credits `p.cash` (online) or `p.vault` (offline). `prodRate(p)` delegates to `PADS.totalIncome(p.padProto, gm)`. On `padPrestige`, reset `p.cash = PADS.START_CASH` and `p.vault = 0`.
- **Safeguards**: One-time migration in `pads-server.js:ensure(p)` (`p.cash = Math.max(p.cash, pr.cash); pr.walletUnified = true; delete pr.cash`); cap `rewardCash` on Floors 1–3 at `nextPadCost * 0.5` so a lucky crate never skips the Floor 1 opening choice.
- **Files**: `shared/pads.js` (`L1415–1494`), `pads-server.js` (`L51, 187, 349, 394, 419, 437, 474`), `robots-server.js` (`L97, 186, 249, 326`), `pads-launch-server.js` (`L193, 286`), `server.js` (`L639, 709–729`), `public/pads.js` (`L231`).

### 2.2 50-Floor Economy & First-Hour Pacing (`U11-3`, `B1/T12-tune`, Effort: S)
- **Measured bug**: Current `2.5^f / 2.5^f` makes Floor 1 (`$2,679/s`) buy all of Floor 2 (`$41k`) in 9.9 s — 0% cash-wait on Floors 2–50 (Floor 10 = 2.56 min at `gap=0`, 8.25 min purely walking).
- **Verified formula fix (`shared/pads.js:1102–1108, 1311–1312`)**:
  ```js
  // TIER_STYLES bonuses: [1.00, 1.15, 1.30, 1.50, 1.75]
  const costScale   = floor === 0 ? 1 : Math.round(Math.pow(2.8, floor) * (1 + 4.5 * floor + 0.20 * floor * floor) * 100) / 100;
  const incomeScale = floor === 0 ? 1 : Math.round(Math.pow(2.8, floor) * tierStyle.bonus * 100) / 100;
  ```
- **Simulated pacing (`gap = 2s` walk/pad, active player w/ Robots `1 + 0.12*f`)**:
  - Floor 1: **1.65 min** · Floor 2: **2.63 min** · Floor 6 (Prestige unlock): **11.2 min** · Floor 10: **25.1 min** (target 20–30 min) · Floor 25: **1.64 h** · Floor 50: **4.38 h**.
- **Scaling adjustments**: Raise `AUTOBUILD_COST` `$250K → $2.5M` (Floor 4–5) and `FLOOR_SKIP_BASE_COST` `$500K → $10M` (`×8/lvl`). Extend `scripts/research-pads.cjs` with `--floors 250 --prestige 4 --robots`.

### 2.3 Per-Theme Ambient Audio Beds (All 10 Themes, Effort: M)
- Add `THEME_BEDS` procedural synth engine in `public/sfx.js` (≤4 oscillators + 1 filtered noise node per active bed, 0.35 s crossfade on floor switch, quantized to `music.grid()`).
- Pass `{ where: 'tower', themeId, completion }` from `public/client.js:492–499` (`tickAudio`) reading `padsMode().state()`.
- **Wake-up curve**: `0–15%` bare sub-drone (`LP 320 Hz`) → `15–50%` rhythmic LFO opens (`LP 1400 Hz`) → `50–95%` harmonic layer + stereo periodic accents every `2.5–5.5 s` → `100%` setpiece shimmer (`+1 oct`).
- **10 recipes**: `foundry` (55/110 Hz furnace + anvil clanks), `crystal` (220/330/440 Hz triad + chimes), `arcade` (65/130 Hz pulse + 8th-note arp), `garden` (pink breeze + bird/water), `ice` (HP 2.8 kHz wind + crackle), `quantum` (73.4/74.6 Hz beating + ion pings), `magma` (41 Hz rumble + bubble pops), `biolume` (138/207 Hz pad + marimba plucks), `clockwork` (98/196 Hz brass + 2 Hz tick-tock), `cyber` (61/123 Hz rack hum + 4 Hz telemetry bleeps).

### 2.4 Core Tower Depth (`B2`, `B3`, `B5`, `B18`, `B19`, `B21`, Phase 6)
- **`B2` Breakpoints (S)**: Pure `PADS.floorBreakpoints(owned, themeId)` — Full Production Line `×1.5`, All Decor `×1.35`, 100% Mastered `×2.0`. Emits `breakpointHit` on `padGot`.
- **`B3` Floor Traits (M)**: `PADS.floorTrait(floorIdx, seed)` previewed in Elevator: `rich_vein` (`×1.30` val), `magnetic` (`+25%` speed), `lucky_seam` (`+12%` mutation luck), `overcharged` (`×1.40` val / `+15%` cost), `echo` (`+20%` robot synergy).
- **`B5` Theme Pair Synergies (M)**: `foundry+magma` (Thermal Chain), `crystal+quantum` (Resonance), `garden+biolume` (Living Canopy), `ice+cyber` (Cryo-Compute), `arcade+clockwork` (Precision Sync) — each completed pair grants `+15%` tower output (`PADS.activeSynergies(pr)`).
- **`B18` Bulk Buy (S)**: Add `padBuyBulk` (`{ t: 'padBuyBulk', floor, maxCount }`, hotkey `B`) to buy all affordable available pads on floor in topological order, plus `×1 | ×10 | Max` pill on repeatable upgrades.
- **`B19` Stacking Ore Mutations (M)**: `Frozen` (`❄️ ×1.8`, 4%), `Molten` (`🔥 ×2.2`, 3%), `Prismatic` (`🌈 ×4.0`, 1%) stack independently up to `×25`. Expected-value `mutationEV()` folded deterministically into `incomeBreakdown()`; tracked in `p.codex.mut`.
- **`B21` Part 2 Lobby Trophy Case (M)**: Physical glass pedestal in Floor 1 Lobby (`[-9.2, 8.0]`) displaying `p.padProto.trophy` (personal-best mutated ore) with `E` "Replay Shipment" animation; visible to visitors.
- **Phase 6 Legacy Retirement (M)**: Remove `buyLine`/`upgradeMany`/`buildFloor`/`ascend` & `LM` Lines modal after `ASK-W4`; update `scripts/check.js:63` to smoke-test `padAttach → padMove → padBuy → income > 0`.

---

## 3. Pillar 2 — Prestige Depth, Meta-Progression, LiveOps & Raid Safety

### 3.1 Prestige & Meta Systems (`B6`, `B7`, `B8`, `B9`, `B10`, `B13`, `B17`)
- **`B6` P1–P8 Rules (M)**: Pure `PADS.prestigeUnlocks(prestige)`: **P1** Archetypes + Challenges + +1 Robot Slot; **P2** Floor Blueprints + Keeper Slot #1; **P3** Active Robot Abilities + Auto-Merge; **P5** 3rd Personal Hot Theme + Keeper Slot #2 + Tier II Challenges; **P8** Skyline Ascension + `FLOOR_SKIP_MAX 10→15`.
- **`B7/T36` 6 Prestige Challenge Runs (M)**: `shared/challenges.js` + `p.padProto.challenge`: `no_boosts` (Pure Steel, +5% base val), `half_speed` (Heavy Gravity, +10% belt speed), `minimalist` (≤12 pads/floor, −8% pad cost), `solo_bot` (1 robot slot, +1 perm slot), `no_skip` (Fresh Ground, +15% Stars), `inflation` (+12%/pad, Gold Wireframe trim + +10% lifetime cap). WS: `padPrestige { challengeId }`, `padAbandonChallenge`.
- **`B8/T27` Floor Blueprints (S–M)**: Compact `CTBP1:<b64>` JSON (`{ v:1, name, theme, order }`), max 12 slots on `p.padProto.blueprints`. WS: `padBpSave`, `padBpDelete`, `padBpApply`, `padBpImport`. Also serves as Auto-Build priority order.
- **`B9` 3-Branch Prestige Skill Tree + Keeper Slot (M)**: Group existing 13 `G.PRESTIGE_SHOP` perks (zero save breakage) into **⚡ Velocity**, **💰 Wealth**, and **🤖 Automation** columns + 3 Tier-4 capstones (`overdrive_chain` −25% ability CDs, `midas_ledger` +15% Stars, `keeper_vault` Keeper Slots). `p.keeper = { slots, saved: [...] }` preserves 1–2 floors/upgrades across Prestige.
- **`B10` Skyline / Relics (M–L)**: At P8 + F100 (`shared/skyline.js`), earn `relics = floor((P-6)^1.35 + floors/25)` for 5 permanent relics (*Skyline Spire*, *Blueprint Memory*, *Mythic Magnet*, *Chrono Core*, *Relic Showcase*). Preserves Robots, Perk Cards, R&D, Achievements, `p.shop`, Cosmetics.
- **`B13/T33` Active Robot Cooldown Abilities (S–M)**: `overclock` (×2.5 speed, 20s / 180s CD), `appraise` (×2.0 val + gilded/crit, 30s / 300s CD), `bargain` (−25% pad/slot/conveyor cost, 25s / 420s CD). HUD dock `#padsAbilityBar` bottom-right (`Z`/`X`/`V` hotkeys). WS: `roboAbility`.
- **`B17/T35` Tower Specialization Archetypes (S–M)**: Pick at P1+ (`p.padProto.archetype`): **Speed Syndicate** (+35% speed, −20% CDs / ×0.92 val), **Gilded Guild** (+45% val, +25% Hot/Gilded, +20% rare bots / +10% cost), **Vault Baron** (+50% offline, +30% check-ins & expeditions, −15% cost / −20% surge dur).

### 3.2 `B36` Raid Rules Audit — 7 Live Exploits & Exact Fixes (Effort: M)
Live audit of `raid-server.js` & `server.js` uncovered 7 gaps to fix immediately in Wave 2:
1. **Drop carry on any teleport/mode change**: Export `raid.dropCarry(s)` and call in `tpTo`, `travel`, `visitTotw`, `enterMine`, `enterBsm`, `pkrEnter`, `padsEnter` (stops instant Capital-TP escape).
2. **Victim Shield & 1-crate cap**: `VICTIM_SHIELD_MS = 10 min` on `p.raid.shieldUntil` after 1 stolen crate or door break + optional `p.raid.peaceful` opt-out (24 h switch CD).
3. **Active-presence check**: Block grabs/door hits when target is in Mine/Basement/Parkour; add 1-click **"🚨 Defend Lobby"** (`raidDefend`) button on `raidHud` when victim is on Floor > 0.
4. **Short, visible, interruptible escape**: Carrying applies `−25%` move speed (`carrySlow = 0.75`), `15 s` max carry timeout, `8 s` Escape Countdown outside door with vertical gold 3D beacon (zappable outside door!).
5. **Door breach pacing**: Cap door damage/shot at `20%` of `doorMax(o)` (minimum 5 shots / ~2.5 s so defender gets real notice).
6. **Zero permanent griefing & anti-alt-feeding**: Victim gets **75% instant Insurance Refund** into `o.vault` + **25% reclaimable Bounty**; raider payout capped at `min(v, max(250, prodRate(raider) * 90))`.
7. **Defender HUD**: Render `raidHud` for the victim too (currently only renders for the raider at `client.js:2438`).

### 3.3 `B37` Login Queue + `B31` Event Floor + `B33/U4` Seasons
- **`B37` (S)**: Replace ad-hoc `setTimeout(2500)` / `frame()` polling with deterministic `LOGIN_QUEUE` (`plot → padLaunch → reccode → help → welcome`), draining on `closeModal()`. Show unread `G.CHANGELOG` entries in a non-blocking top-center `#whatsNewBanner` (`✨ What's New in vX.Y — [View] [✕]`).
- **`B31` Event Floor (M)** & **`B33/U4` Seasons (M)**: Config-driven `EVENT_FLOORS` in `shared/liveops.js` (18 fast pads, 3 cosmetic/key tiers, +1% capped Trophy) + track-only 30-day `p.season` ladder in `Ranks → 🏆 Season` tab (zero tower wipe).

---

## 4. Pillar 3 — Mine Rebuild (`U10`), Basement Depth (`B43`) & Cleanup

### 4.1 `B43` Basement Full Depth Live Wiring (Effort: M — Ready Immediately)
`shared/bsm-augments.js` and `bsm-augments-server.js` are already built and unit-tested (13/13), but **not yet hooked into live combat, 3D visuals, or HUD**:
- **Server (`server.js`)**:
  - Send `bsmAug` in `meState(s)` (`L808`) and `enterBsm` (`L2039`); init `s.bsm.turret`.
  - In `bsmKill` (`L2009–2037`): call `bsmAug.onKill(s)` and on `E.boss` call `bsmAug.onBossKill(s, r.depth)`.
  - In `bsmHandlers.shoot` (`L2059–2107`) & `bsmDeal` (`L1740`): wire all 6 `BSM_AUG.activeAugEffects(p.bsmAug)` (`pierce`, `homing`, `ricochet`, `cryo`, `splash`, `chain`) + `TURRET.activeBonusMult` (`1.5×`).
  - Wrap `bsmStrikeFire` (`L2243`) to apply AoE damage across `s.bsm.ents` (`normalDmgPct` / `bossDmgPct`) and broadcast `bsmFx { k: 'strike' }`.
  - In `bsmTick` (`L1833–1978`): run 5-tier Auto-Turret LoS targeting/firing loop + stream `tur` and `sc_chg` in `bt`.
- **Client (`public/client.js`, `public/index.html`, `public/style.css`)**:
  - Handle `bsmAugState` (`L4108`); add 3D VFX in `bsmFxMsg` (`strike` vertical orbital beam, `turret` tracer, `rico`/`arc` beams, `splash` ring) + procedural rotating 3D Auto-Turret mesh in `bsmRoot`.
  - Add `#bbStrike` (hotkey `X`), `#bbTurret` toggle, and equipped augment badges to `#bsmBar`; add `⚡ Augments & Turret` tab to Armory modal (`L6304`).
  - Extend `scripts/test-basement-server.js` to cover live combat augments, strike AoE, and turret ticks.

### 4.2 Mine Rebuild (`U10-P1`, `U10-P2`, `U10-P3`, Effort: L + L + M)
- **Phase 1 (`MINE_V2=1`)**: Create `shared/mine.js` (deterministic `blockAt`, Strata 1–3 `0–150 m`, Tools 1–3, Cargo Pack +25% Bulk Haul, Headlamp, Elevators, Recall), `mine-server.js` (compact `<4 KB` bitset deltas, anti-cheat dig/reach checks), `public/mine.js` (Surface Outpost, `playerY ± 12` `InstancedMesh` streaming reusing `mineVoxelMat` 6-step POM shader + `fpPick`), `scripts/test-mine-v2.js`.
- **Phase 2**: Strata 4–8 (`150–400 m` + Deep Abyss), Tools 4–8 + Prestige Drills, Overclock, Ore Scanner (`Q`), Jump Thrusters, Satchel Charges (`G`), 3-branch Core Talent Tree, physical Auto-Drills, Core Prestige (`🔶 Core Tokens`), `scripts/sim-mine.js` (20–30 min to 400 m).
- **Phase 3**: Lossless `p.mine.v2` migration preserving `sideMult(p)` Mastery floor, swap portal diorama (`public/portals.js:92–117`), retire `shared/prison.js` & `prison-server.js` after sign-off.

### 4.3 Legacy Cleanup (`B44`, `B45`, `B41`, `U8`)
- **`B44`**: 99% already deleted! Only 40 lines of one-time refund compat (`server.js:1109–1122, 1136–1161`) remain — keep for 30 days post-Dec-15, then delete. *(Do not touch Purr Tycoon's Catnip Farm / Meow-ket Fish in `shared/purr.js`.)*
- **`B45`**: Parkour is compact (902 LOC total, zero bugs) — recommend keeping feature-frozen.
- **`B41` & `U8`**: `B41` awaits user CC0 `.ogg`/`.mp3` cat clips; keep `U8` (live portal scenes) on back burner.

---

## 5. Pillar 4 — Onboarding, Guest Play, Mod UI, Client Modules & Go-Public Ops

### 5.1 First-5-Minutes Guided Tutorial (`P7/B46`, Effort: M)
- Server `p.tut = { step: 0, done: false, skipped: false }` + `tutAdvance` handler + `safety.event('tut', ...)` funnel logging.
- New `public/tutorial.js` (~180 LOC) + non-blocking top-center `#tutBanner` + 3D pulsing floor beacon in `public/pads.js`:
  - **Step 0**: Step onto `dropper1` (`$25`)
  - **Step 1**: Buy `belt1` + `collector` → first sale
  - **Step 2**: Walk to Robot Kiosk (`[-5.6, 9.2]`, press `F`)
  - **Step 3**: Hire first Robot (`roboBuy`)
  - **Step 4**: Take Elevator to Floor 2 (`padGotoFloor`)
  - **Step 5**: Discover Mine / Basement portals (`2.5 m` proximity or enter) → `done = true` (+1 Common Key)
- Always-visible `Skip` button; retroactive auto-skip for veterans (`playtime > 300` or already past steps).

### 5.2 Guest Play (`P12/B47`, Effort: M)
- Primary `#guestBtn` (`▶ PLAY NOW (NO ACCOUNT)`) in `#authForm`; auto-resume via `store.get('ct3_guest_token')`.
- Server `m.t === 'guest'`: creates `Guest-XXXX` (`p.isGuest = true`, auto-assigns nearest free plot so gameplay starts in <2 s).
- Persistent gold `#guestClaimBtn` ("💾 Save Progress") → `claimGuest { user, pass }` atomically upgrades account in-place with zero disconnect and zero progress loss.
- **Anti-spam & TTL**: `guestsPerHour: 6` / `guestsPerDay: 20` per IP in `safety.js`; guests gated from Guilds/reports & global chat until 120 s playtime; `pruneAbandonedGuests()` purges `<10m` bounce saves after 7d and idle guest saves after 30d.

### 5.3 In-Game Mod Drawer & Forced Rename (`P5/B50/B51`, Effort: M)
- Refactor `safety.js:111–131` into shared `safety.applyAction()` used by both chat commands and new WS `modList` / `modAct`.
- Compact 3-tab `#modDrawer` (`Shift+M`, gated by `welcome.isMod`): **Players** (search + Mute/Kick/Ban/Force Rename), **Reports** (last 40 lines of `reports.txt`), **Audit Log** (`mod.log`).
- **Forced Rename**: `p.mustRename = { by, at, reason }`; blocks non-rename WS actions + opens non-dismissible rename modal; `submitRename` atomically re-keys `db.accounts`, updates `p.name`, broadcasts chunks/leaderboard.

### 5.4 Split `public/client.js` (8,010 LOC) into ES Modules (`T23/B52`, Effort: L)
Use flat `public/cl-*.js` factory modules (`createX(ctx)`) so `server.js:110` auto-watches them with zero config changes, verifying `node scripts/check.js` after each step:
1. `public/cl-dom.js` + `public/cl-minimap.js` (`L1–59`, `L7872–8010`, ~200 LOC)
2. `public/cl-render.js` (`L60–339`, `L501–913`, `L7309–7352`, ~740 LOC)
3. `public/cl-mine.js` (`L2441–2986`, `L3733–3862`, ~675 LOC)
4. `public/cl-basement.js` (`L2987–3683`, ~700 LOC)
5. `public/cl-modals.js` (`L5083–6943`, ~1,860 LOC)
6. `public/cl-hud.js` + `public/cl-input.js` (`L4354–5082`, `L6944–7254`, `L7808–7871`, ~1,100 LOC)
- **Result**: `public/client.js` shrinks from **8,010 → ~2,600 LOC**.

### 5.5 Go-Public Ops & Scaling (`P3`, `P9`, `P10`, `P11`, `P14`, `B58`)
- **Ampere A1 `arm64` (`P3/B53`)**: `setup-server.sh` Node 20 + Caddy repos already support `arm64`; add `LimitNOFILE=65535` & `NODE_OPTIONS=--max-old-space-size=4096` to `crazy-tycoon.service`. Zero-loss cutover via `download-save` → `setup` → `deploy` → `upload-save`.
- **Staging VM Service (`P11/B54`)**: `/opt/crazy-tycoon-staging` on `PORT=3002`, Caddy block `staging.crazy-tycoon.duckdns.org`, `--staging` flag in `scripts/deploy.js`.
- **UptimeRobot (`P10/B55`)**: Keyword monitor on `https://crazy-tycoon.duckdns.org/health` checking `"ok":true` every 5 min.
- **Icon Licence Audit (`P9/B57`)**: 15 files need store licence check or 30-min swap to Lucide SVG / Kenney CC0: `g-chat/close/menu/minus/plus.png` (5), `o-audio/controls/display/graphics/keys/look.png` (6), `t-account/feedback/help/news.png` (4). *(Also delete retired `casino.png`, `farm.png`, `fish.png`.)*
- **7-Day Telemetry (`B58`)**: Run `deploy.js analytics`, `telemetry`, `errors`, `feedback` after 1 week live; flag any tutorial/economy step with `>35%` drop-off.
