# Crazy Tycoon World (v3)

A browser MMO tycoon: one endless, shared 3D world that grows as players join.

## Run it
```
npm install
npm start                 # http://localhost:3001  (PORT=… to change)
```
- Saves go to `data/world3.json` (override with `SAVE_FILE=…`).

## Core loop
| Pillar | What you do | Inspired by |
|---|---|---|
| 🏙️ **Tower plot** | Your plot is a walkable glass tower with 24×24 floors, up to 10 of them. You enter by the front door and ride the elevator pad between floors. Place Droppers anywhere (pick the ore, upgrade Mk I→X; higher tiers drop gilded ore worth 2.5×); Drop Chutes and Item Lifts move items between floors. Floors above you are cut away so you can see inside. | Classic Roblox dropper tycoons |
| ⛏️ **Prison mine** | Your private first-person mine with its own currency, 💠 Shards. Mine blocks, sell your backpack, rank up A→Z, prestige, buy pickaxes and enchants. Every rank boosts your tower (Mine Mastery). | Roblox prison/mining sims |
| 🌟 **Prestige** | Climb floors and Ascend to earn ⭐ Stars; spend them on permanent perks in the Prestige Shop. | Miner's Haven rebirths, Cookie Clicker heavenly upgrades |
| 🌍 **Shared world** | Global chat, leaderboard, world events (Gold Rush, Meteor Shower, Overclock, Gold Vein) and daily streaks. | Grow a Garden server-wide events |

## Economy v3: floors, ore and prestige
- **Every floor drops its own ore.** Every floor has its own ore, ×1.3 richer than the floor below: 10 families × 5 grades per 50-floor set (Emberite, Emberite II…V, … Starheart V), continuing across sets (Radiant, Prismatic, Voidtouched, Celestial). Droppers can't be re-configured: climbing is the progression.
- **Ore has a fixed value** (× Ascensions × Mine Mastery × Golden Touch × the Sky Spire buff). Export Docks sell it the moment it arrives. There is no market, warehouse or contracts.
- **Costs follow the floor:** lines, upgraders and upgrades cost in proportion to the floor's ore value; each floor costs ×1.15 more to build.
- **⭐ Prestige Stars:** 1 for every 10th floor (once) and 5, 10, 15… per Ascension. The **Prestige Shop (Z)** sells permanent perks: 📋 Lines Menu (remote control, B), 🔧 Upgrade Station, 💰 Golden Touch, 🏭 Head Start, ➡️ Greased Belts, 🏗️ Architect, 🌙 Night Shift, 🤖 Line Robot. Until you buy the Lines Menu you run your tower with the in-world consoles.

## The Capital & Great Works
- The Capital hub is **4×4 chunks (128×128 tiles)**: a paved ring plaza with a Great Works billboard and three monuments (plus the World Boss). Other districts keep 2×2 hubs. Towers that stood on the new plaza were moved once (`capitalV2`) with all their machines.
- **Great Works**: 🗼 Sky Spire (+1% ore value per stage), 🚂 Grand Railway (+2% dropper speed), 🌟 Star Forge (+4% gilded-ore chance). 25 stages each, targets 10K → 168B points.
- **Pledges:** each player's tower builds one Work. Every ore shipped adds points (×1.25 per ore step), double while the player stands in the Capital.
- Every stage: permanent server-wide buff, and every builder of that Work gets a key (rare every 5th, legendary every 10th). Personal builder ranks (Helper → Legend of the Capital) give keys too. The monuments physically grow per stage, with the next piece shown as a ghost filling up.

## Conveyor lines
- Every floor has **10 fixed line slots** (5 rows × 2 columns, 3 free tiles between rows, a 4-wide centre aisle). A line is Dropper → 7 conveyors → Export Dock, flowing east, with up to 2 Ore Upgraders in fixed spots.
- Each line has **one upgrade console** on the aisle in front of its dropper: 🏭 dropper, ➡️ the whole line's conveyors, ✨ each upgrader (➕ adds one), 📦 export dock. The next free slot shows a ghost outline and a 🛒 console. Lines can also be managed from the Lines panel (B).
- The **Upgrade Station** (north wall) upgrades a whole floor and unlocks after the first Ascension.

## Mine Mastery
- Every mine rank (A→Z) adds +2% to everything your tower sells; a prestige counts as 26 ranks (rank Z = +50%, P1 at Z = +102%…). The leaderboard has a ⛏️ Miners tab.

## Achievements
- 24 tiered tracks, 177 tiers (tower, wealth, Great Works, boss, mine, player). Every tier pays XP and achievement points; tier II+ pays a common key, IV+ rare, VII+ legendary. Early tiers are quick, the last ones take months.

## Tower floor sets & Ascension
- Towers grow in **sets of 50 floors**, up to 5 sets (250 floors). Floor prices restart on a gentler curve in each set (×40 per set). The Tower panel can build many floors at once.
- **Ascend** (Tower panel, once a set is topped out): resets **cash and machines**, keeps every floor (plus perks, levels and the mine), gives a permanent **+50% ore value** per ascension and ⭐ Prestige Stars, unlocks the next 50 floors, and puts a free starter line on the first new floor.
- **Set ores:** droppers can drop pure-value gem ores as well as the factory raws. Set 1 has Emberite, Frostshard, Verdantium and Duskstone, which unlock at floors 1, 10, 25 and 40 of the set. Later sets bring tinted versions worth 9× more each time: Radiant, Prismatic, Voidtouched and Celestial. Ore Upgraders boost them.
- **On the map:** every set's floors have their own glass tint and trim colour, the roof beacon grows with each ascension, and nameplates show ⭐ per ascension, so you can read a player's progress from far away. Tower shells are instanced, so even 250-floor towers are cheap to draw.

## Floor Medals (I)
- Medals come from FINISHING floors: Bronze when all 10 lines are built, then Silver / Gold / Platinum / Diamond at 40 / 70 /
  90 / 100% of every upgrade on the floor bought (each line, its Dropper Mk, both Ore Upgraders and their levels, Export Dock levels).
- Each medal is +0.5% ore value forever, kept per absolute floor as the best tier reached (Ascension keeps them).
  Gold/Platinum pay a common key, Diamond a rare key (and a world chat shout). Medals glow as gems on the tower walls.

## Building floors
- The Next floor button no longer needs the current floor finished. It costs what a finished floor used to (old floor
  price + 10 lines at the old requirement), so the curve is much steeper; finishing floors is optional and earns medals.
  The ⚡ "complete line / floor" buttons are gone; line consoles show how upgraded each line is.

## Prison mine ranks
- Every rank A-Z is its own mine: its own rock (Stone, Cobblestone, Sandstone ... Netherrack, End Stone, Void Rock) and a
  featured ore that shows up far more often (G.MINE_THEMES).

## Prison 2.0 (the mine)
- Built from the genre's common mechanics (mine, sell, rank up through lettered mines, prestige, proc pickaxe enchants,
  auto-miners, bombs), with our own tuning and names.
- Proc enchants (Workshop, mine panel): Quake (whole layer), Ore Beam (row + column through the block), Meteor (big
  sphere), Shard Pouch (a slice of your next rank's cost), Keysmith (Miner's keys), Frenzy (combo cap + window).
- Combo: blocks mined within the window build a multiplier on block drops (up to +40%, +10% per Frenzy level).
- Bombs: 💣 Mine Bomb / 🧨 Mega Bomb, thrown with Q / Shift+Q at the aimed block; priced from the next rank, also in Miner's Crates.
- Mine Bots: up to 12 drones (visible over the pit) earning Shards every second online and 25% offline (24 h cap);
  levels raise blocks/s. Prison perks: 🔁 Auto-Rank, ⚙️ Overclocked Bots (+50% per level).
- Rank up max button; the cave (walls, fog, lantern) takes the colour of each rank's rock; mine panel shows bots,
  bombs and how close the mine is to resetting.

## Characters & cosmetics (Style menu, G)
- Original stylised character: painted face, 8 hair styles x 10 colours, 8 skin tones (free), plus 9 cosmetic slots:
  hat, face, top, legs, shoes, back, aura, trail, hand. ~320 player cosmetics in G.COS, rarities common -> mythic.
- Player cosmetics drop from crates (common crates mostly common, legendary crates epic/legendary/mythic). Hand cosmetics
  (gloves, gauntlets, rings, watches, crystal/void/lava/robot/ghost hands) are crate-only and weighted to be very rare.
  The first-person hand is built from your look (skin, sleeve of your top, hand cosmetic).
- Tower cosmetics: 7 slots (glass, neon trim, floors, rooftops, beacons, banners, name signs), ~410 shop items. Each unlocks
  at a point of the climb (floor 1 -> Ascension 50) and costs cash, Shards or Prestige Stars, priced to what that point of
  the climb earns. 13 animated mythic tower pieces only come from crates.
- The tower has 51 floor sets now (50 Ascensions); sets 6-51 are generated (name, colours, ore tints).

## Machine upgrades
- Dropper Mk I→X: 0.35 → 13 ore/s, plus a 1–20% chance per drop of gilded ore (worth 2.5×).
- Conveyor → Fast → Express → Hyper: 3 / 6 / 9 / 12 ore/s per line (bought for the whole line at once).
- Ore Upgrader: ore passing through is worth ×1.25 → ×2 (max 3 boosts per ore). Boosted ore glows gold.
- Export Dock: up to +30% bonus cash per item.
- Bonus value (gilded/boosted ore, dock bonus) is paid as cash and learned into the offline rate.

## Progression & social layer
- **Levels and XP** (P): from mining, production, contracts, quests and boss damage. Level-ups pay cash and crate keys and unlock cosmetics.
- **Daily quests** (3 per day, seeded per player) and **20 achievements**, which pay XP and keys.
- **Crates and keys** (C): keys come from Lucky Blocks in the mine, levels, quests, achievements and bosses. Crates give cash, tokens, boosters (Mine Sell x2, Factory Overdrive x2, XP x2) and cosmetic hats and trails, opened with a spinning reel.
- **Pickaxe tiers** (Wood → Starforged): multiply mining speed and boss damage.
- **Guilds** (O): found ($10K), join, a tag on nameplates and chat, private `/g` chat, and a guild leaderboard.
- **World Boss** (Scrap Titan): attacks the Capital every 10–16 minutes. Its HP scales with the number of players, it does telegraphed stomp attacks, and rewards depend on your share of the damage. Only players near the Capital get boss updates.
- **Feel**: sprinting (Shift), faster walking, a tighter camera, a shared day/night cycle, synthesised sound design (public/sfx.js: layered effects with reverb that follows where you are, sounds placed in the world, surface footsteps, ambience beds for outdoors day/night, tower halls and the mine, music ducking under big moments; Menu has Sound / Music / Ambience sliders), and graphics quality that adapts automatically (or set it in Menu).

## World structure (built for hundreds of concurrent players)
- **Chunks.** The world is 32×32-tile chunks. Terrain, biomes and ore regions are procedural and deterministic, so client and server generate the same land from shared code and the server never sends terrain.
- **Districts.** Each district is 8×8 chunks with a central Hub plaza (fast-travel point); the Capital holds the Great Works and the World Boss. Districts open in a spiral, and a new one opens whenever fewer than 24 free chunks remain, so the world grows with its population.
- **Land.** New players get a homestead chunk in the most established district that has room. You expand by claiming bordering chunks, up to 16. Land is permanent.
- **Accounts.** Username and password (scrypt-hashed), with session tokens per device. Log in anywhere and pick up where you left off.

## Scaling design
- **Area of interest.** Each client subscribes only to the 5×5 chunks around it. It receives chunk data, nearby players and factory items only for those chunks. Global data (Great Works, chat, leaderboard, events) is small and broadcast.
- **Two-speed simulation.** A base is simulated item-by-item only while its owner is online or someone is looking at it. The simulation measures its export and import rates. When nobody is watching, the base switches to rate mode and production is settled later (on activation, login, or every 5 minutes).
- **Load test** (local machine, single Node process, after the content update, with a World Boss active): 300 concurrent players, 294 running factories, all walking around. Server event-loop delay was 16ms median (p99 under 160ms) and steady-state CPU about 15%. Clients used ~20 KB/s each. Run with `PERF_LOG=1` to print these numbers live.
- **Next steps for more scale:** split districts across worker processes (the area-of-interest design already isolates them), move saves from a JSON file to a database, and add binary or compressed messages.

## Files
- `server.js`: HTTP/WebSocket server, accounts, world, area of interest, factory simulation, economy, Great Works, prestige, mines
- `shared/game.js`: rules shared by client and server (world gen, items, recipes, machines, tech, mine, quests)
- `public/`: three.js client (`client.js`), HUD (`index.html`, `style.css`)
