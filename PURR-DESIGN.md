# Purr Tycoon (cat clicker side mode) — design spec from the user, 2026-12-15
# Build in stages (user: "full depth, built in stages"). Stage plan is at the bottom.

1. Core Architectural & Mathematical Engine
Build the game as an exponential growth engine driven by discrete, compound feedback loops. Your entire state machine reduces to two primary variables—Purrs Per Click ($PpC$) and Purrs Per Second ($PpS$)—scaled against escalating exponential cost curves.
Unit Cost Scaling
Every cat-generating unit $U$ (e.g., Stray Kitten, Cardboard Box, Cat Café, Laser Factory, Feline Singularity) has a base cost $C_0$ and a base $PpS_0$. Purchasing units increases the cost of subsequent units of that same tier exponentially:
$$Cost(n) = \lceil C_0 \times 1.15^n \rceil$$
$n$: Current number of that unit owned.
Because cost scales at $1.15^n$ while base production scales linearly ($n \times PpS_0$), every unit eventually hits an efficiency wall unless multiplied by external modifiers.
Total Production Formula ($PpS$)
Calculate total $PpS$ every tick (e.g., 30 frames per second, adding $Total\ PpS / 30$ per frame) by summing all 20 unit tiers and multiplying by global stacking modifiers:
$$Total\ PpS = \left( \sum_{i=1}^{20} \left( Count_i \times BasePpS_i \times UnitMult_i \right) \right) \times GlobalMult \times PrestigeMult \times TotemMult \times BuffMult$$
$UnitMult_i$: Tiered upgrades ($2\times$ per tier) plus cross-unit synergy multipliers (e.g., Catnip Farms boosting Alley Cats).
$GlobalMult$: Additive and multiplicative treat upgrades (gourmet kibble, catnip varieties, Yarn Ball multipliers).
$PrestigeMult$: $1 + (GoldenHairballs \times 0.01 \times AstralUpgradeUnlock\%)$.
$TotemMult$: Passive aura multipliers from your Bastet Shrine (equivalent to Krumblor the Dragon).
$BuffMult$: Temporary multipliers from Golden Laser Dots (e.g., Zoomies = $7\times$, Unit Stampede = $1 + (0.1 \times UnitCount)$).
Petting Power Formula ($PpC$)
Manual petting (clicking the giant central cat) starts at $1$ Purr per click, then transitions from flat additions to percentage-based $PpS$ scaling:
$$PpC = \left( 1 + FlatPetUpgrades + \left( Total\ PpS \times PetPercentBonus \right) \right) \times PetMult \times BuffMult$$
Thousand Paws Scaling: Laser Pointers (Tier 1 unit) gain flat Purrs per non-pointer unit owned ($+0.1$, multiplied by $5\times$, $10\times$, $20\times$ via subsequent upgrades).
Feather Wand / Velvet Glove / Motorized Brush: Each adds $+1\%$ of your total $PpS$ directly to every manual click. With all petting tools unlocked, a single click generates roughly $10\%–15\%$ of your total $PpS$ before temporary buffs.
2. The Right Panel: The Cat Boutique (Upgrades & Units)
Divide the right-hand column of your UI vertically into two distinct functional zones: the Upgrades Crate (top) and the Units List (bottom).
The Upgrades Crate
Layout & Sorting: Render all currently unlocked upgrades sorted strictly from lowest price to highest price. By default, show only the top row (5 square icons). On mouse hover, expand the container downward to reveal all available upgrades.
Toggle Switches (Vaulting & Buy All): Once the player unlocks the Organized Scratching Post prestige upgrade, render a Buy All button (purchases every affordable upgrade left-to-right) and allow Shift+Click to send upgrades to the Cat Carrier (Vault)—minimizing unwanted upgrades like the Feline Hive-Mind research trigger.
Hover Tooltip: On hover, display a floating card showing the icon, name, cost (formatted in green if currentPurrs >= cost, red if not), mechanical effect, and bottom italicized flavor text (e.g., "Your cat doesn't love you; it just likes your body heat.").
The Units List
Bulk Buy Header: Pin a control bar directly above the unit rows. Include toggles for Adopt / Rehome (Buy / Sell) modes and 1 / 10 / 100 (plus Max in Sell mode) bulk multipliers.
Bulk Cost Formula: Buying $k$ units at once computes the geometric series sum:
$$\sum_{j=0}^{k-1} \lceil C_0 \times 1.15^{n+j} \rceil$$
Unit Rows: Each row renders the unit's icon, name, dynamic cost, total owned count, and a scrolling canvas background displaying visual silhouettes of the cats/structures owned.
Visibility Fog:
Owned/Affordable: Full color and clarity.
Locked (1 tier ahead): Render as a black silhouette labeled ??? with its price visible so players can plan ahead.
Locked (2+ tiers ahead): Hide completely until the preceding unit tier is unlocked.
3. Upgrade Architecture & Sub-Upgrades
Implement upgrades as distinct mechanical categories, alongside nested "sub-upgrades" unlocked through research, minigames, and prestige.
Standard Tiered Upgrades
Unit Tiers: Unlock at specific ownership thresholds ($1, 5, 25, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700$). Each doubles ($2\times$) the output of that specific unit.
Laser Pointer & Glove Tiers: Scale manual petting power and Tier 1 unit output simultaneously. Because Laser Pointers scale off the count of all other units, late-game Laser Pointers must outproduce mid-tier units.
Yarn Ball Upgrades (Milk Equivalent): Scale off your Affection Meter (visualized as a rising bowl of cream/yarn at the bottom of the left panel), which increases by $4\%$ for every achievement unlocked. Make Yarn Ball upgrades the strongest non-buff multipliers in your math engine:
$$YarnMult = 1 + (Affection\% \times YarnFactor)$$
Ensure multiple Yarn Ball upgrades multiply each other rather than adding together so unlocking achievements directly compounds $PpS$.
Sub-Upgrades & Specialized Systems
Synergy Upgrades (Vol. I & Vol. II):
Unlock at 15 and 75 of two paired units.
Create cross-unit feedback loops (e.g., Quantum Cardboard makes Cardboard Boxes gain $+5\%$ $PpS$ per Time-Traveling Tabby, while Time-Traveling Tabbies gain $+0.1\%$ $PpS$ per Cardboard Box).
Breed Specializations (Grandma Types Equivalent):
Unlock when the player owns at least 15 Alley Cats (Tier 2 unit) and 1 of a target unit (e.g., Siamese Baristas, Maine Coon Mechanics, Sphynx Astrologers).
Double Alley Cat efficiency AND make Alley Cats boost the target unit by $+1\%$ per $X$ Alley Cats owned (where $X$ is the unit's tier index).
The Feline Research Lab (The Catpocalypse Sub-Tree):
Unlock after owning 7+ Breed Specializations and 6+ Alley Cats.
Reveal research upgrades one at a time on a 30-minute timer (reducible to 3 minutes via prestige).
Key Escalation Nodes:
Meow-thos Awakening: Triggers Stage 1 of the Catpocalypse. Hairball Gremlins (Wrinklers) begin latching onto the giant cat; Red Laser Dots (Wrath Cookies) replace $33\%$ of Golden Laser Dots.
Collective Purr-suasion: Stage 2 ($66\%$ Red Laser Dots).
Nine-Lives Pact: Stage 3 ($100\%$ Red Laser Dots). Unlocks Catnip Spray (temporarily pacifies cats for 30–60 mins) and The Cone of Shame (permanently pacifies them at the cost of $-5\%$ $PpS$).
Holiday & Seasonal Sub-Upgrades:
Activate via the Calendar Scratcher (Prestige upgrade) for 24-hour cycles:
Cattitude Christmas: Spawns flying Sleigh-Reindeer Mice; unlocks Santa Claws' 14 evolutionary stages (A tiny red collar $\rightarrow$ Claws Almighty), granting permanent global $PpS$ and cheaper units.
Spooky Black Cat / Easter Bunny Ears / Valentine's: Drops random treat upgrades from popping Hairball Gremlins or clicking Golden/Red Laser Dots.
Fortune Whiskers:
Unlock via Prestige; occasionally render green text in the news ticker bar at the top-center (e.g., "News: Local cat stares at blank wall for 6 hours, discovers dark matter."). Clicking it unlocks rare permanent upgrades ($+7\%$ $PpS$ or $+1\%$ unit discounts).
4. All Core & Nested Gameplay Loops
Layer five distinct loops operating on different timescales so the game evolves from active clicking to passive optimization, active combo-hunting, and meta-progression.
Loop 1: The Core Petting Loop (Seconds to Minutes)
Mechanic: Click the Giant Cat $\rightarrow$ Hear synthesized purr audio + spawn floating +1 numbers $\rightarrow$ Adopt units and buy upgrades to raise $PpS$ and $PpC$ $\rightarrow$ Afford higher exponential tiers.
Pacing: Dominates the first 30 minutes of a run until passive $PpS$ eclipses manual petting without buffs.
Loop 2: The Golden Laser Dot Combo Loop (Minutes to Hours)
Mechanic: Spawn a bouncing Golden Laser Dot across the screen every ~5–15 minutes (faster with upgrades). Clicking it grants temporary buffs.
Multiplicative Stacking: Multiply active buffs together so overlapping two or more effects creates massive production spikes that dwarf hours of idle play:
Zoomies ($7\times$ $PpS$) + Laser Frenzy ($777\times$ $PpC$) = $5,439\times$ petting power for 13–26 seconds.
Zoomies ($7\times$) + Unit Stampede (e.g., $50\times$) + Laser Frenzy ($777\times$) = $271,950\times$ petting power.
Loop 3: The Minigame & Parasite Sub-Loops (Hours to Days)
Allow players to spend 1 Golden Tuna Can (Sugar Lump equivalent) on specific units to unlock permanent interactive minigames in the center panel:
Cat Wizards (Spellbook of Meow-gic): Spend regenerating Mana to cast spells. Include Summon the Red Dot, which forces an extra Golden Laser Dot to spawn on demand so players can engineer multi-buff combos.
Cat Temples (The Litterbox Pantheon): Slot 3 feline deities into Diamond, Ruby, and Jade slots with trade-offs (e.g., God of Chaos grants $+1\%$ petting power per unit sold for 10 seconds—encouraging players to rapidly sell hundreds of cheap Cardboard Boxes mid-combo).
Catnip Gardens (Botany Grid): Plant, crossbreed, and mutate 34 catnip/herb species on a $6\times 6$ soil grid. Plants provide passive buffs (e.g., Silvervine harvests for instant minutes of $PpS$; Golden Catnip boosts $PpS$ during combos).
The Meow-ket (Fish Stock Market): Buy low and sell high across 17 fish/treat commodities tied to units, hiring Siamese Brokers to minimize overhead fees.
Hairball Gremlin Loop: During the Catpocalypse, up to 12–14 Gremlins latch onto the edges of the Giant Cat, each siphoning $5\%$ of your $PpS$. When clicked/popped, each Gremlin returns $1.1\times$ the total Purrs eaten by all Gremlins combined—turning a $60\%$ visual $PpS$ drain into a net $6\times$ to $9\times$ idle multiplier when harvested.
Loop 4: The Nine-Lives Ascension Loop (Days to Weeks)
Trigger: Ascending resets all Purrs, units, and standard upgrades, converting lifetime baked Purrs into Nine-Lives Prestige Levels and Golden Hairballs:
$$PrestigeLevel = \left\lfloor \sqrt[3]{\frac{PurrsEarnedAllTime}{10^{12}}} \right\rfloor$$
Loop: Spend Golden Hairballs on a constellation-style Astral Cat Tree (Permanent Upgrade Slots, Calendar Scratcher, Offline Purr Production, Aura slots for Bastet the Eternal Kitten) $\rightarrow$ Reincarnate with a massive permanent $PpS$ multiplier $\rightarrow$ Blow past your previous progression wall in minutes instead of days.
Loop 5: The Real-Time Meta-Loop (Months to Years)
Golden Tuna Cans: Grow on a real-world 24-hour timer (calculated via Date.now() timestamps even while the browser tab is closed). Spent to level up units ($+1\%$ $PpS$ per level) and unlock minigames.
Achievement & Shadow Achievement Completion: Reaching unit milestones (e.g., 700 of every cat unit) and level 10 on all units requires sustained multi-month Tuna Can harvesting and optimized Ascension cycles, feeding directly back into the Affection Meter to maximize Yarn Ball multipliers.
## Stage plan (@claude, 2026-12-15)
User decisions: full depth built in stages; afterwards the same depth system is reused for the Mine and the Basement.
Farm, Fishing and Casino are being retired (entry points removed, save data kept).
Notes for every stage: the server is authoritative (purchases, prestige, buffs validated server-side; clicks rate-limited);
own module files like the other side modes (shared/purr.js, purr-server.js, public/purr.js); the names above that refer to
Cookie Clicker (Krumblor, Wrinklers, Wrath Cookies, Sugar Lumps…) are references only — use the cat names in the game.
Build systems generic enough (unit tiers, tiered upgrades, synergies, buffs, prestige tree) to reuse for Mine/Basement.
- S1 Core: units (cost 1.15^n, bulk 1/10/100/max sell), PpS/PpC engine, tier upgrades, Golden Laser Dot + stacking buffs,
  Affection meter + Yarn Ball upgrades, achievements, offline catch-up, visibility fog, upgrade crate UI.
- S2 Synergies (Vol I/II), Breed Specializations, Laser Pointer "thousand paws" scaling, petting tools.
- S3 Nine-Lives Ascension: prestige levels (cube root), Golden Hairballs, Astral Cat Tree; small permanent tower bonus.
- S4 Research Lab + Catpocalypse stages, Red Laser Dots, Hairball Gremlins, Catnip Spray / Cone of Shame.
- S5 Golden Tuna Cans (real-time), unit levels, minigames one by one: Spellbook, Litterbox Pantheon, Catnip Garden, Meow-ket.
- S6 Seasons via Calendar Scratcher, Fortune Whiskers news ticker, shadow achievements.

STATUS 2026-12-15: S1 (claude-j), S2 (gemini), S3-S6 (claude-k) are built; exact numbers in TASKS.md Done and NOTES.md Log.
