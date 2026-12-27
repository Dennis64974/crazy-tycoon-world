# Mine Rebuild — Design Document (`U10`)

> **Status:** BUILT 2026-12-23 (@fun-g), default ON; the code (shared/mine.js) is the truth where it differs from this proposal.  
> **Direction (user, 2026-12-15, `TASKS.md` U10):** Rebuild the Mine entirely using the s&box mining game **S&Miner** as the mechanical blueprint — gather ore, sell it, upgrade tools, dig deeper, repeat across several distinct depth levels.  
> **Rule:** Borrow **mechanics only** from S&Miner and classic dig-deeper games (*Motherload*, *SteamWorld Dig*, *Dome Keeper*, *Azure Mines*) — **never names, art, or text**.

---

## 1. Why Rebuild Today's Mine?

Today's `Prison mine` (`shared/game.js`, `server.js`, `shared/prison.js`, `prison-server.js`, `public/client.js`) is built on a **Minecraft Prison-server** model: a flat `12×12` to `40×40` box that is always 32 blocks deep, auto-refills at 70% cleared, and swaps block colors across 26 letter ranks (`A`–`Z`). Over time, six stacked meta-layers grew on top of it (`💠 Shards`, `🎟️ Tokens`, `🔶 Prison Tokens`, `✳️ Infuser XP`, `🔮 Mana`, plus Enchants, Token Enchants, Runes/Tomes, Prestige Perks, Deepworks Arts/Pets/Paths).

That model has three core problems:
1. **No real sense of descent or discovery.** Digging down 32 blocks feels identical from Rank A to Rank Z; pressing "Rank Up" just repaints the same pit.
2. **Currency & menu bloat.** Five separate currencies and overlapping stat multipliers (`Fortune`, `Deep Fortune`, `Bounty` rune, `Combo`, `Momentum`, `Ore Rush`, `Nova` pet) make upgrades opaque.
3. **No expedition rhythm.** There is no tension between pushing deeper into richer rock versus returning to the surface to bank your haul and gear up.

**The new Mine** replaces the Prison pit with a **vertical dig-deeper expedition game**: you start at a sunlit **Surface Outpost**, descend through **8 distinct geological strata** (`0 m → 400 m+`), carve tunnels, crack geodes, haul ore back to the surface refinery, upgrade your digging rig, unlock **Shaft Elevator** checkpoints, and eventually breach the Planetary Core to Prestige.

---

## 2. The Core Loop

```mermaid
flowchart LR
    A["Surface Outpost (0 m)"] -->|"Ride Elevator to frontier stratum"| B["Descend & Dig"]
    B -->|"Carve rock, follow ore veins, crack geodes"| C["Fill Cargo Pack"]
    C -->|"Pack full or suit low: Recall / Climb / Elevator"| D["Sell at Refinery (💠 Shards)"]
    D -->|"Upgrade Drill, Pack, Headlamp, Mobility, Elevator"| E["Unlock Deeper Stratum"]
    E -->|"Push past harder bedrock"| B
    E -.->|"Breach 400 m Core"| F["Core Prestige (Permanent Mastery & Tokens)"]
    F --> A
```

### Minute-to-minute feel
1. **Deploy:** Enter the Mine from your Tower's Ground Floor portal (or key `2`). You arrive at the **Surface Outpost** (`y = 0`), where physical stations sit around the main mine shaft: **Refinery Chute** (sell), **Gear Forge** (tools/packs/utility), **Shaft Elevator** (fast-travel to unlocked strata), **Contract Board**, and **Core Terminal** (prestige).
2. **Descend:** Drop into the shaft or take the Elevator to your deepest unlocked stratum. Dig downward and outward through destructible 3D voxels.
3. **Read the rock:** Soft host rock breaks quickly; glowing ore veins, buried **Crystal Geodes**, and hollow **Micro-Caverns** reward players who scan and steer their tunnels instead of mindlessly holding left-click straight down.
4. **Manage the haul:** Your **Cargo Pack** fills as you mine. Returning with a **90%+ full pack** pays a **+25% Bulk Haul** bonus, rewarding greedier trips — while deeper strata add light, traversal, and mild hazard pressure so returning feels earned.
5. **Cash in & power up:** Step onto the Refinery pad (or trigger a Recall Tether) to dump your haul with a tactile coin/ore cascade into `💠 Shards`. Spend Shards on a stronger **Digging Tool** (required to efficiently crack the next stratum's hardness), bigger **Cargo Pack**, brighter **Headlamp**, **Mobility/Utility**, or the next **Elevator Stop**.
6. **Dig deeper:** Break through the **Stratum Cap** (a thin, distinct barrier layer at each 50 m boundary) to enter the next biome — new rock material, new lighting mood, new ore table, and a new Elevator Stop to unlock.

---

## 3. Depth Levels / Strata (0 m → 400 m)

Each stratum spans **50 vertical blocks (50 m)** and introduces a distinct visual identity, rock hardness, ore table, special feature, and lighting shift. Players can always dig into the next stratum slightly early (slowly), creating a natural "I need the next drill tier to tear through this" pull.

| # | Depth | Stratum | Host Rock | Req. Tool Tier | Signature Ores (Common → Rare) | Cavern / Special Feature | Lighting & Atmosphere |
|---|---|---|---|---|---|---|---|
| **1** | `0–50 m` | **Topsoil & Quarry** | Clay, Limestone | Tier 1 (Hand Pick) | Coal, Copper, Iron, Quartz | Loose gravel pockets, buried timber crates | Warm daylight filtering down the shaft; dusty golden motes |
| **2** | `50–100 m` | **Copper Cavern** | Slate, Shale | Tier 2 (Reinforced Pick) | Iron, Tin, Silver, Amber | Small hollow pockets with wall-mounted ore clusters | Dim twilight; headlamp starts to matter; cool slate fog |
| **3** | `100–150 m` | **Basalt Shelf** | Basalt, Granite | Tier 3 (Pneumatic Jack) | Silver, Gold, Cobalt, Topaz | **Geode Vaults** (hard outer shell, rich gem core) | Dark stone; warm amber lantern cone; subtle echoing drips |
| **4** | `150–200 m` | **Frostbite Seam** | Permafrost, Glacial Stone | Tier 4 (Thermal Auger) | Cobalt, Titanium, Sapphire, Frost Quartz | **Brittle Ice Veins** (chain-shatter nearby ice blocks when struck) | Crisp cyan ambient glow; shimmering frost particles |
| **5** | `200–250 m` | **Biolume Grotto** | Mossy Deepslate, Fungal Stone | Tier 5 (Rotary Bore) | Titanium, Emerald, Platinum, Glowstone | **Spore Pockets** (mild pushback + temporary speed boost or vision haze) | Rich teal/violet bioluminescent veins lighting dark caverns |
| **6** | `250–300 m` | **Obsidian Rift** | Obsidian, Fractured Basalt | Tier 6 (Plasma Cutter) | Platinum, Ruby, Diamond, Mythril | **Pressurized Gas Seams** (telegraphed hiss → small blast that clears nearby rock & drains suit energy) | Deep indigo/purple fog; sharp specular crystal glints |
| **7** | `300–350 m` | **Magma Mantle** | Magma Rock, Scorched Stone | Tier 7 (Dual-Beam Splitter) | Diamond, Amethyst, Sunstone, Ignisite | **Lava Fissures** (glowing hazard blocks; touching drains suit heat; cooling/blasting yields bonus ore) | Intense orange-red underglow; rising embers; heat shimmer |
| **8** | `350–400 m` | **Abyssal Core** | Void Basalt, Singularity Slate | Tier 8 (Core Resonator) | Amethyst, Astralite, Core Shards, Starstone | **Core Conduits** (high-value crystalline pillars + Co-op/Solo **Core Geode** finale at 400 m) | Pitch-dark void lit by electric magenta/gold ore seams |

> **Endless Depth (Post-400 m / Prestige):** Reaching `400 m` and cracking the **Core Seal** unlocks **Core Prestige** (or, for players who want to keep pushing a run, an endless **Deep Abyss** past 400 m where hardness and ore value scale smoothly every 50 m).

### Technical Architecture: Chunked Column (500-Player & Save-Friendly)
Storing a raw `40 × 40 × 400` voxel buffer per player would be **640 KB per player** (~1.9 GB for 3,000 accounts) — unacceptable for `data/world3-live/` and `P16`. Instead:
- **Footprint:** Fixed `20 × 20` horizontal shaft per player (plenty of room for winding tunnels, caverns, and geodes without bloating mesh counts).
- **Deterministic Procedural Seed:** Every block `(x, y, z)` in a player's current shaft is generated deterministically from `(playerSeed, stratum, x, y, z)` using a fast hash/3D-noise function shared in `shared/mine.js`.
- **Delta-Only Storage:** The server only stores **mined block coordinates** (compact run-length or bitset per touched 50-layer stratum) — typically **< 2–4 KB per player**.
- **Stratum Streaming (Client):** The client only builds `InstancedMesh` geometry for the player's **active stratum ± 12 layers** (reusing the existing 6-step Steep POM `mineVoxelMat` shader in `public/client.js`), keeping draw calls and mobile frame times identical to or faster than today's 32-layer box.
- **Shaft Refresh (Collapse / Reset):** A stratum auto-refreshes when >75% cleared, or the player can press **"Refresh Shaft"** at the Surface Outpost (free, 60 s cooldown) to regenerate fresh rock & ore veins with a new seed while keeping all **Elevator Stops**, **Auto-Drills**, and **Gear**.

---

## 4. Tools, Gear & Upgrades

Instead of 5 currencies and 30+ flat percentage perks, the Mine runs on **two clean currencies**:
- **`💠 Shards`** (core run currency): earned by selling mined ores at the Refinery; buys all tools, packs, utility gear, elevator stops, and auto-drills.
- **`🔶 Core Tokens`** (prestige currency): earned from Core Prestige (and rare deep-stratum Core Geodes); buys permanent **Mastery Talents** and **Automation** upgrades.

### 4.1 Digging Tools (Pickaxes → Powered Drills → Beam Cutters)
Each tier visibly upgrades the first-person viewmodel (`fpPick`) and changes *how* you mine — not just a speed multiplier:

| Tier | Tool | Mining Power / Feel | Special Behaviour |
|---|---|---|---|
| 1 | **Iron-Tipped Pick** | Baseline single-block swing | Clean crisp strikes; handles Stratum 1 |
| 2 | **Reinforced Pick** | 1.6× speed, cracks Stratum 2 | +15% critical hit chance on ore blocks |
| 3 | **Pneumatic Jack** | 2.5× speed, continuous rapid thump | Hold-to-drill rhythm; cracks Stratum 3 |
| 4 | **Thermal Auger** | 4× speed, glowing heated tip | Melts through Frostbite Seam + wider hit radius on soft rock |
| 5 | **Rotary Bore** | 6.5× speed, spinning drill head | **1×2 vertical bore** (carves a clean 2-tall tunnel automatically!) |
| 6 | **Plasma Cutter** | 10× speed, energy arc | **Cross-cut** (optional toggle or every 4th strike clears 5 blocks) |
| 7 | **Dual-Beam Splitter** | 16× speed, twin mining beams | **2×2 bore** + extended reach (6 m) |
| 8 | **Core Resonator** | 25× speed, harmonic beam | **Vein Resonance** (breaking an ore block chains to 3–6 adjacent blocks of the same ore) |
| 9+ | **Prestige Drills (Mk IX–XII)** | Scales with Core Prestige | Larger resonance chains + higher Prestige Stratum speed |

*(Note: A simple **Tool Overclock** upgrade +1..+5 per tier lets players smooth out the gap between big tool jumps without needing 12 separate enchants.)*

### 4.2 Cargo Pack (Backpack) & Refinery
- **Cargo Pack (Levels 1–25):** Scales carrying capacity cleanly (e.g., `25 → 50 → 100 → …`).
- **Bulk Haul Bonus (+25%):** Kept from today's Mine — selling at ≥90% full pays +25% Shards, encouraging players to push for a full haul.
- **Refinery Grade (Levels 1–15):** Improves ore sell value and unlocks **Ore Smelting** (refined bars pay extra Shards with a satisfying smelting animation at the Surface Chute).
- **Late-Game QoL — Pneumatic Ore Chute (Core Token upgrade):** Lets you deploy a portable chute underground to send a batch of ore up to the surface without leaving your tunnel (replaces instant passive Auto-Sell with an active, physical gadget; an expensive late-game **Auto-Haul Drone** can still exist for deep-prestige veterans).

### 4.3 Lighting & Exploration Gear
- **Headlamp / Lantern (Levels 1–8):** Expands light radius and clarity in deep strata (Strata 3–8 get progressively darker without it, making the upgrade immediately visible and felt).
- **Ore Scanner / Ping (key `Q` / touch button):** Emits a short sonar pulse (cooldown 12 s → 5 s with upgrades) that briefly highlights rare ore veins, geodes, and hollow caverns through 3–5 blocks of rock.

### 4.4 Traversal, Return & Explosives
- **Shaft Elevator (Checkpoints):** One unlockable stop at the top of each discovered stratum (`50 m`, `100 m`, `150 m`, … `350 m`). Unlocked with Shards + a small sample of that stratum's ore. Ride down or back to Surface in 1 second — eliminates boring re-digging while preserving the thrill of pushing a new frontier.
- **Recall Tether (key `R` / touch button):** Teleports you safely back to the Surface Outpost with your full cargo (short 2.5 s channel, 30 s cooldown; upgradeable to 10 s). Emergency fallback if you dig yourself into a hole.
- **Jump Thrusters / Jetpack (Levels 1–8):** Hold Jump to hover/boost up vertical shafts and cross caverns. Recharges quickly on solid ground.
- **Satchel Charges (key `G` / touch button):** Aim-placed mining charge with a 1.5 s fuse that blasts a 3×3×3 (upgradeable to 5×5×5) cavity and cracks Geode shells instantly. Uses a regenerating charge stock (2 → 5 charges) instead of a separate Mana bar.

### 4.5 Passive Talents & Automation
- **Core Talent Tree (bought with `🔶 Core Tokens`, 3 focused branches):**
  1. **Excavation:** Mining speed, Vein Resonance chance, Geode loot, Satchel blast radius.
  2. **Logistics:** Cargo capacity, Refinery value, Bulk Haul threshold/bonus, Ore Chute efficiency.
  3. **Spelunking:** Thruster fuel, Scanner range, Hazard resistance, Recall cooldown.
- **Auto-Drills (S&Miner-style automation, unlocked at Stratum 3+):** Place up to 1–6 compact **Auto-Drill Rigs** at unlocked Elevator landings. Each rig visibly drills into the rock wall and generates passive `💠 Shards` (scaled to that stratum's ore value) while you are online in *any* mode — replacing the invisible "Ghost Miner" perk with machines you can actually see working in your mine.

---

## 5. What Carries Over vs. What Gets Retired / Simplified

| Today's System | Decision | How It Maps to Mine v2 |
|---|---|---|
| **POM Voxel Shader (`mineVoxelMat`) & `fpPick` Viewmodel** | **KEEP** | Reused directly for the chunked 3D strata and upgraded into pickaxe/drill/beam tiers. |
| **`💠 Shards` currency (`p.mine.shards`)** | **KEEP** | Stays the Mine's sole run currency. |
| **Mine Mastery → Tower `sideMult(p)`** | **KEEP & ADAPT** | Still feeds the exact same additive slot in `G.sideMult(p)` (respecting `VALUE_CAPS.side`). Now computed from **Deepest Stratum Reached + Core Prestiges** (with a migration floor so no veteran's Tower bonus ever drops). |
| **Mining Skill XP (`p.mine.xp`, Lv 1–500)** | **KEEP** | Still earned from every block (deeper strata give more XP), still awards Miner's Keys every 5 levels and shows on the Miners leaderboard. |
| **Bulk Sale (+25% at ≥90% backpack)** | **KEEP** | Core risk/reward hook for returning to the Surface Refinery. |
| **Mine Contracts (`MINE_CONTRACTS`, 3 active)** | **KEEP & ADAPT** | Updated to depth-based goals ("Mine 80 blocks in Frostbite Seam", "Crack 2 Geodes", "Reach 200 m", "Sell 3 Bulk Hauls") on the Surface Contract Board. |
| **Ore Rush / Vein Surge** | **KEEP & ADAPT** | Periodic 45 s **Vein Surge** event (+50% dig speed, ×2 ore drops, golden glow on veins). |
| **TNT / Geodes / Buried Treasure / Lucky Blocks** | **KEEP & ADAPT** | Reworked as natural underground discoveries: **Geode Vaults**, **Buried Supply Crates**, **Unstable Pockets**, and **Lucky Veins**. |
| **World Events (`goldvein`, `shards`) & Miner's Crates (`mine` key)** | **KEEP** | Still boost Mine Shard sales and drop Mine-scaled Shards, Mining XP, Core Tokens, Boosts, and Cosmetics. |
| **Great Works (`pledgePoints`) & Weekly Orders** | **KEEP** | Mining blocks still contributes Great Works points and Weekly Order progress. |
| **Deepworks Pets (`Pip`, `Lux`, `Nova`)** | **ADAPT (Optional)** | Either keep as lightweight cosmetic/stat lantern companions that hover beside you in dark strata, or fold into the Tower's upcoming Robot Team (`U11-4`). *(See `[ASK]` below.)* |
| **Prison Ranks A–Z & `rankQuota`** | **RETIRE** | Replaced by physical **8 Strata (`0–400 m`)** + **Stratum Caps** + **Elevator Stops**. |
| **Mine Expansion (`mineExpand`, 12×12 → 40×40)** | **RETIRE** | Replaced by fixed `20×20` shaft × 400 m vertical depth (much cleaner performance and progression). |
| **5-Currency Soup (`🎟️ Tokens`, `✳️ Infuser XP`, `🔮 Mana`, `Runes`, `Mystery Tomes`, `Protection Charms`)** | **RETIRE** | Consolidated into **`💠 Shards`** + **`🔶 Core Tokens`** + **3-branch Talent Tree** + **Satchel Charges**. Eliminates RNG rune destruction and menu clutter. |
| **12 Shard Enchants + 4 Token Enchants (`Quake`, `Beam`, `Meteor`, `Nuke`, etc.)** | **SIMPLIFY** | Best feels (`Beam`, `Vein Chain`, `Blast`, `Speed`) move directly onto **Tool Tiers**, **Satchel Charges**, and the **Talent Tree**. |
| **Momentum Target & Deepworks Charged Arts** | **SIMPLIFY** | Replaced by natural **Ore Vein Chains** (Vein Resonance) and **Geode Weak-Spots** (hitting the glowing crack on a Geode deals 3× damage) — active skill without chasing a random floating reticle. |
| **Ghost Miner (`pshop.ghost`)** | **ADAPT** | Replaced by physical **Auto-Drills** placed at Elevator Stops. |

### Veteran Save Migration (Zero Regression Guarantee)
When Mine v2 launches for existing players (`p.mine.v2` migration flag, one-time):
1. **Tower Bonus Protected:** We snapshot `oldMastery = G.mineMastery(p.mine)` into `p.mine.legacyMastery` so `masteryMult(p.mine)` is always `Math.max(newMasteryMult, legacyMasteryMult)`. Nobody's Tower income ever drops.
2. **Progress Credit:** Existing `p.mine.prestige` converts 1:1 into **Core Prestiges** (and `p.mine.ptok` + spent `pshop` tokens refund cleanly into **`🔶 Core Tokens`** to spend on the new Talent Tree). Existing `p.mine.rank` (`0–25`) unlocks corresponding starting Strata/Elevator Stops (up to Stratum 7 at Rank Z) + matching starting Tool Tier.
3. **Mining XP, Shards, Keys & Stats:** Kept intact (`p.mine.xp`, `p.mine.shards`, `p.keys.mine`, lifetime `blocksMined`).
4. **Old `p.mine.blocks`:** Replaced cleanly on first entry by the new deterministic seed + empty delta table.

---

## 6. How the Rebuilt Mine Connects to the Pad-Built Tower (`TOWER-LOOP-DESIGN.md`)

The Tower (`U11`) is becoming a classic pad-built Roblox tycoon (+50 floors/prestige, themed floors, tower-wide Robot Team, expensive Auto-Build). The Mine complements it as a **hands-on, active exploration mode** without destabilizing the Tower's economy:

1. **Tower Income Multiplier (`Mine Mastery → sideMult`):**
   - Same clean additive slot in `G.sideMult(p)` (`shared/game.js`), capped together with Basement, Parkour, and Purr under `VALUE_CAPS.side`.
   - Formula: `+3%` Tower sales per unique Stratum reached (8 strata = `+24%`), `+4%` per Core Prestige up to P5 (`+20%`), then logarithmic scaling (`+50%` at P10, `+100%` at P50), keeping parity with today's Mine Mastery curve.
2. **Physical Ground-Floor Portal:**
   - The Mine portal door on your Tower's Ground Floor (`public/portals.js`) updates its preview diorama to show the **Surface Outpost & Lit Mine Shaft**.
3. **Shared Meta-Progression:**
   - Mining earns **Miner's Crate Keys** (for Cosmetics, Tower/Mine Boosts, and Dust), **Great Works Points**, and **Weekly Order** progress.
   - **Auto-Drills** run while you're building Tower pads, so switching back and forth between Tower and Mine feels rewarding rather than punishing.
4. **Clean Economy Isolation:**
   - Mine uses `💠 Shards`, never Tower `$`. That way, tuning `scripts/sim-economy.js` for the Tower's +50 floors/prestige pad loop is never disrupted by Mine payouts.
5. **Optional Future Synergy (with `U11-4` Robot Team):**
   - Deep strata (Strata 5–8) could optionally drop **Robot Blueprints / Mine-themed Robot Cosmetics** or feed a small bonus to the **Foundry** / **Crystal Lab** Tower themes once `U11-4` is built. *(Tracked in `[ASK]` below.)*

---

## 7. Phased Build Plan

Following `TOWER-BUILD-INSTRUCTIONS.md`, all new Mine code will live in **isolated new files** (`shared/mine.js`, `mine-server.js`, `public/mine.js`) with minimal wiring into `server.js` and `public/client.js`, hidden behind an env switch (`MINE_V2=1`) during Phases 1–2 so live players and `U11` Tower work are completely unaffected.

### Phase 1 — Playable Vertical Slice (`MINE_V2=1` prototype)
*Goal: Prove the dig-deeper loop feels great in 5 minutes on both desktop and mobile.*
- **Files:** `shared/mine.js` (strata 1–3 definitions, deterministic seeded generator, tool/pack/elevator math), `mine-server.js` (delta storage, server-authoritative dig/sell/upgrade/elevator/refresh handlers), `public/mine.js` (Surface Outpost geometry, chunked `InstancedMesh` renderer reusing `mineVoxelMat`, headlamp light falloff, HUD depth meter & cargo bar), minimal wiring in `server.js` + `public/client.js` + `scripts/deploy.js`.
- **Scope:**
  - Surface Outpost (`y = 0`) with physical **Refinery Pad**, **Gear Forge**, and **Shaft Elevator**.
  - **Strata 1–3 (`0–150 m`):** Topsoil & Quarry, Copper Cavern, Basalt Shelf (including Geode Vaults).
  - **Tools Tier 1–3**, **Cargo Pack**, **Headlamp**, **Elevator Stops** (`50 m`, `100 m`), **Recall Tether**, **Bulk Haul (+25%)**, and **Shaft Refresh**.
- **Verification:** `scripts/test-mine-v2.js` (server validation, delta persistence, determinism, anti-cheat speed/reach, old-save compatibility), `npm run check` (`zAudit` = 0), desktop + phone screenshots. **Stop and get user OK before Phase 2.**

### Phase 2 — Full 8 Strata, Gear, Caverns & Automation
*Goal: Complete the full 0–400 m progression and prestige loop.*
- **Strata 4–8 (`150–400 m`):** Frostbite Seam (ice chain-shatter), Biolume Grotto (spore pockets), Obsidian Rift (gas seams), Magma Mantle (lava fissures), Abyssal Core (400 m Core Seal + endless Deep Abyss).
- **Tools Tier 4–8 + Prestige Drills:** 1×2 bore, 2×2 bore, Cross-cut, Vein Resonance chaining, updated `fpPick` drill/beam viewmodels.
- **Exploration & Mobility Gear:** Ore Scanner pulse (`Q`), Jump Thrusters / Jetpack, Satchel Charges (`G`).
- **Mid/Late Systems:** Core Prestige (`🔶 Core Tokens`), 3-branch **Core Talent Tree**, physical **Auto-Drills** at Elevator Stops, **Ore Chute**, updated **Mine Contracts**, and **Vein Surge** events.
- **Verification:** Economy pacing sim (`scripts/sim-mine.js` targeting ~20–30 min to first Core Prestige, smooth upgrade cadence), full server bot test, mobile touch controls pass.

### Phase 3 — Polish, Veteran Migration & Launch
*Goal: Safely replace the old Prison Mine for all players.*
- **Veteran Migration:** One-time `p.mine.v2` conversion preserving `masteryMult` floor, `Mining XP`, `Shards`, and refunding `ptok` / `pshop` into `Core Tokens`.
- **Integration:** Switch Ground Floor Portal + Travel key `2` to Mine v2, update Miner's Crate pool (`rollCrate`), update `Miners` leaderboard & Achievements, add `G.CHANGELOG` entry.
- **Cleanup (only after user OK):** Remove `MINE_V2` switch and retire legacy `shared/prison.js` / `prison-server.js` dead code.

---

## 8. Open `[ASK]` Questions (Before Any Code Is Written)

Please answer these 5 quick questions so we lock the design before starting Phase 1:

1. **`[ASK-1]` Private Shaft vs. Shared Public Mine?**
   - **Option A (Recommended):** **Private per-player shaft** (each player digs their own 20×20×400 m shaft, zero griefing, clean delta saves, optional "Visit/Co-op Dig" later).
   - **Option B:** **Shared public server mine** (all players dig one big mine together like *Azure Mines*, which periodically collapses and resets).

2. **`[ASK-2]` Hazard Penalty in Deep Strata (Strata 5–8)?**
   - **Option A (Recommended):** **Soft suit shield** — hazards (gas pockets, magma fissures) knock you back and drain a recharging Suit Shield; if it hits 0, your Recall Tether auto-pulls you to the surface keeping **85% of your cargo** (never frustrating, still creates tension).
   - **Option B:** **No cargo loss** — hazards only stun/knock back or slow digging briefly.
   - **Option C:** **Harsher survival** — emergency recall drops 50% of unbanked cargo.

3. **`[ASK-3]` Veteran Players on Launch:**
   - **Option A (Recommended):** **Lossless auto-conversion** — existing Mine Ranks/Prestiges/Tokens convert into Mine v2 Strata/Core Prestiges/Core Tokens, and Tower `sideMult` is guaranteed never to drop. (Players who want a fresh start can still use the full-reset card from `U11-5`.)
   - **Option B:** **Fresh Mine start for everyone** (keep `Mining XP` and Tower `sideMult` floor, but everyone digs from `0 m` fresh).

4. **`[ASK-4]` Deepworks Companion Pets (`Pip`, `Lux`, `Nova`):**
   - **Option A (Recommended):** **Keep as small hovering Lantern Companions** in Mine v2 (they light dark tunnels slightly and give a small passive bonus).
   - **Option B:** **Retire from Mine** to keep the Mine ultra-clean and avoid overlap with the Tower's upcoming **Robot Team** (`U11-4`).

5. **`[ASK-5]` Tower Synergy Beyond `Mine Mastery` + Crates:**
   - **Option A (Recommended for Phase 1–2):** Keep Mine connected via **Mine Mastery (`sideMult`)**, **Miner's Crates**, and **Great Works** only (cleanest economy isolation).
   - **Option B:** Also let deep Mine strata drop **Robot Team** parts/skins or small theme bonuses for **Foundry / Crystal Lab** once `U11-4` exists.
