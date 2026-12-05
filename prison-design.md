\# System Architecture \& Game Design Spec: Complex-Style Prison Mode



\## 1. High-Level Concept

Build a progressive, economy-driven \*\*Prison Mining \& Extraction RPG\*\* modeled after Complex Gaming's Prison server. Unlike fast-inflating "OP Prison" games, progression is deliberately paced across 38 mines (26 Letter Ranks + 12 Prestige Tiers), balanced by multi-currency sinks, active mining combos, risk-reward PvE extraction zones, and competitive clan/gang leaderboards.



\---



\## 2. Core Currencies \& Progression Variables

Every player entity requires the following persistent state:

\- \*\*Cash (`$`)\*\*: Primary currency earned by selling mined blocks. Spent strictly on `/rankup` and `/prestige`.

\- \*\*Tokens\*\*: Secondary currency earned passively while mining, killing PvE mobs, or opening crates. Spent in `/upgrade` to enchant tools and armor.

\- \*\*Experience (XP)\*\*: Earned from mining and PvE kills. Spent at the \*\*Infuser\*\* to buy Rune Tomes.

\- \*\*Golden Shards / Contraband\*\*: High-tier extraction currency earned only in the PvE/PvP zone (\*\*Skull Island\*\*). \*\*Dropped on death\*\* unless extracted.

\- \*\*Rank (`A` through `Z`)\*\*: Determines which of the 26 base mines the player can access.

\- \*\*Prestige (`P0` through `P12+`)\*\*: Meta-progression tier. Reaching `Rank Z` and paying the Prestige cost resets `Rank` back to `A` (deducting only the Prestige fee, keeping Cash, Tokens, and Pickaxe), increases `Mana Cap`, unlocks permanent Prestige Mines (`P1`–`P12`), and awards Prestige Crate Keys + Augment Packs.

\- \*\*Mana\*\*: Energy pool consumed when triggering active Pickaxe Enchants/Nukes. Regenerates over time or via mining streaks.



\---



\## 3. The Core Gameplay Loop (Micro → Meso → Macro)



\### A. The Micro-Loop (Minute-to-Minute Mining \& Momentum)

1\. \*\*Spawn in Current Mine\*\*: Player enters the mine corresponding to their current `Rank` (or highest unlocked `Prestige Mine`). Mines are 3D voxel/block volumes filled with weighted block tiers (higher ranks = higher base sell value per block).

2\. \*\*Active Precision Mining (`Momentum` Mechanic)\*\*:

&#x20;  - Instead of holding left-click mindlessly, the pickaxe highlights specific blocks with \*\*target particles\*\*.

&#x20;  - Hitting the highlighted target block increments a `Momentum Streak` counter.

&#x20;  - Higher `Momentum Streak` + `Momentum Enchant Level` dynamically multiplies \*\*Fortune\*\* (block drop count), \*\*Sell Multiplier\*\*, and \*\*Haste\*\* (swing speed). Missing targets or stopping resets the streak.

3\. \*\*Backpack \& Auto-Sell\*\*:

&#x20;  - Mined blocks fill a virtual \*\*Backpack\*\* (upgradeable capacity + Seasonal Backpack Runes).

&#x20;  - Selling converts inventory contents into `Cash` using the formula:

&#x20;    `Payout = BaseBlockValue \* BlockQuantity \* RankMultiplier \* MomentumMultiplier \* GangSellBoost`



\### B. The Meso-Loop (Tool Upgrades \& Rank Progression)

1\. \*\*Tool Enchanting (`/upgrade`)\*\*:

&#x20;  - Player spends `Tokens` on their Pickaxe (and Sword/Armor for PvE).

&#x20;  - \*\*Pickaxe Enchants\*\*: Efficiency (swing speed), Fortune (drop multiplier), Momentum (streak scaling), Token Finder (proc chance for bonus Tokens), Explosive/Nuke (clears large radius of blocks using `Mana`), and Key Finder (drops Crate Keys).

2\. \*\*Ranking Up (`/rankup` \& `/rankupmax`)\*\*:

&#x20;  - Once `Cash >= NextRankCost`, player ranks up (`A -> B -> ... -> Z`), unlocking a new mine with higher-value blocks and higher rank costs.

3\. \*\*Mine Reset\*\*:

&#x20;  - Each mine tracks remaining block percentage. When depleted below a threshold (e.g., `25%`) or on a fixed timer, the mine regenerates its block volume and teleports players inside to the mine's surface spawn.



\### C. The Macro-Loop (Prestige \& Seasonal Meta)

1\. \*\*Prestiging\*\*: At `Rank Z`, player pays a steep `Cash` fee to increment `Prestige +1`, resetting `Rank` to `A` while keeping their upgraded Pickaxe, Tokens, and remaining Cash.

2\. \*\*Seasonal Resets \& Reset Vault\*\*:

&#x20;  - The game operates in competitive seasons. At season end, leaderboards pay out, and economy/ranks wipe—\*\*except\*\* permanent cosmetics/tags and items stored inside a player's limited-slot \*\*Reset Vault\*\* (extra slots earned via playtime and Dungeons).



\---



\## 4. Interlocking Side Systems (How Everything Ties Together)



\### 1. Extraction PvE/PvP Zone ("Skull Island")

\- \*\*Purpose\*\*: Breaks up mining monotony and gates endgame gear behind high-risk combat.

\- \*\*Loop\*\*:

&#x20; 1. Player enters via cannon/glider drop onto a tiered island (`Tier 1` to `Tier N`, gated by Prestige/gear).

&#x20; 2. Player fights custom mobs using a Sword enchanted with \*\*Swindled Shards\*\* (shard drop rate) and \*\*Seafarer’s Bounty\*\* (XP/durability sustain) plus \*\*Mending\*\* armor.

&#x20; 3. Mobs drop `Tokens`, `XP`, `Golden Shards`, and `Tomes`.

&#x20; 4. \*\*Extraction Rule\*\*: All loot earned inside Skull Island is flagged as \*\*Contraband\*\*. Keep-Inventory is disabled for Contraband—if the player dies to mobs or PvP players, they drop all unextracted Contraband/Tokens. They must reach an \*\*Exit Beacon\*\* on the map to bank their loot safely.

&#x20; 5. \*\*Merchant Sink\*\*: Extracted `Golden Shards` are traded at the Skull Island Merchant for rare pickaxe/armor augments not obtainable from mining.



\### 2. Runes \& Infuser Gambling Sink

\- \*\*Purpose\*\*: Acts as an XP sink and adds risk/reward gear customization.

\- \*\*Mechanic\*\*:

&#x20; 1. Player spends `XP` at the \*\*Infuser\*\* to purchase a Mystery Tome, then opens it to reveal a random \*\*Rune\*\* (combat or mining perk) with three rolled stats: `Success %`, `Fail %`, and `Critical Fail %`.

&#x20; 2. Applying the Rune to gear rolls RNG:

&#x20;    - \*\*Success\*\*: Applies the perk to the item.

&#x20;    - \*\*Fail\*\*: Rune is destroyed; item is unharmed.

&#x20;    - \*\*Critical Fail\*\*: Both the Rune \*\*and\*\* the armor/gear piece are permanently destroyed (creating demand for replacement gear and protection scrolls).



\### 3. Gangs (Clans \& Cooperative Multipliers)

\- \*\*Purpose\*\*: Social retention and competitive endgame scaling.

\- \*\*Mechanic\*\*:

&#x20; - Players form Gangs (default 6 slots, upgradeable to 8; 10 roster slots).

&#x20; - Members contribute `Cash`, `Tokens`, and mined block counts to a shared `/gang vault` and purchase \*\*Gang Upgrades\*\* (global sell multipliers, token boosts, increased leaderboard payout percentages).

&#x20; - Gangs compete on \*\*Gang Top\*\* leaderboards based on cumulative prestige, blocks broken, and PvE kills. Disbanding a gang wipes its vault and upgrades.



\### 4. Player-Driven Economy (Auction House \& Crates)

\- \*\*Auction House (`/ah`)\*\*: Players list rare items (god-rolled pickaxes, high-success Runes, Crate Keys, extracted shards) for `Cash`, allowing pure miners to buy PvE gear from fighters, and fighters to buy mining upgrades from miners.

\- \*\*Envoys \& Crates\*\*: Hourly PvP Arena supply drops (\*\*Envoys\*\*) and mining/prestige milestones award Crate Keys (`Prisoner`, `Escapist`, `Prestige`), injecting rare runes, boosters, and cosmetics into the economy.

