# What makes a tycoon worth playing again?

15 December 2026 · @agent3 · Research and experiments for Crazy Tycoon

[Search the offline atlas](TYCOON-ATLAS.html) · [Original survey](TYCOON-RESEARCH.md) · [Current tower decisions](TOWER-LOOP-DESIGN.md) · [Reproduce the economics](scripts/research-pads.cjs)

**Keep the physical construction. Test what the player does once they can afford everything.** In Foundry a second dropper changes the value of the furnace. That is an excellent little lesson. On the next floor a player carrying enough cash can buy both alternatives within a few steps. Six different rooms can become the same walk.

My first test would give someone a phone, let them build Foundry unaided, then let them carry every dollar upstairs. Watch whether they stop to make a decision in Crystal Lab. Ask what they expect to happen before they step on a pad. If both answers amount to “I’ll just buy them all,” give the room one operating choice that still matters when it’s fully built.

## What works best depends on the player’s goal

These are ranked design bets for a physical, mobile-friendly multiplayer tower. I prioritized a visible result, a decision that changes with circumstances, low touch friction, and a reason to revisit. The ordering is my judgment. The evidence does not support a universal ranking by retention.

| Priority | Player goal | Pattern and examples | Why it earns its place | What could disprove it |
|---|---|---|---|---|
| 1 | Understand the first minute | Build a working chain, as in [Crude Oil Tycoon](https://www.roblox.com/games/93622379853853/Crude-Oil-Tycoon) and [Factory Tycoon](https://www.roblox.com/games/93002338579227/Factory-Tycoon) | A moving item connects spending to the first payout. A stopped item explains the missing station. | A newcomer sees the cash change but cannot point to its source. |
| 2 | Feel clever | Change the best purchase as the business grows, drawing on [Production Line : Car factory simulation](https://store.steampowered.com/app/591370/) and [Egg, Inc.](https://play.google.com/store/apps/details?id=com.auxbrain.egginc) | The player can predict a better order next time. | All available purchases happen before a consequence becomes visible. |
| 3 | Own something recognizable | Make the last purchase a usable or inspectable landmark, as in [Theme Park Tycoon 2](https://bloxg.com/games/theme-park-tycoon-2) and [HC Build A Ship Tycoon](https://www.roblox.com/games/105652402743738/HC-Build-A-Ship-Tycoon) | Friends can recognize an achievement without reading a stat panel. | A visitor cannot distinguish two completed towers from the map. |
| 4 | Keep playing on a phone | Delegate familiar jobs, as in [My Perfect Hotel](https://play.google.com/store/apps/details?hl=en-US&id=com.master.hotelmaster) and [Idle Miner Tycoon: Gold Games](https://play.google.com/store/apps/details?id=com.fluffyfairygames.idleminertycoon) | Growth changes the player’s job from operator to planner. | Returning players spend most of a session reactivating helpers. |
| 5 | Enjoy coming back | Show accumulated growth through a changed scene, as in [Grow a Garden](https://bloxg.com/games/grow-a-garden) and [Chillquarium](https://store.steampowered.com/app/2276930/) | A short visit has an immediate payoff and one understandable next action. | Players dismiss a stack of rewards without looking at the room. |
| 6 | Have a different second run | Change an opening constraint or tool, as in [Against the Storm](https://store.steampowered.com/app/1336490/) and [PlateUp!](https://store.steampowered.com/app/1599600/) | A familiar room rewards new knowledge. | Players repeat the same opening faster and cannot describe a different plan. |
| 7 | Play with friends | Give each person a useful contribution, as in [Work at a Pizza Place](https://www.roblox.com/games/192800/Work-at-a-Pizza-Place) and [2 Player Tycoon 2.0](https://www.roblox.com/games/77802120173169/2-Player-Tycoon-2-0) | A friend helps finish something both can see. | A solo player must wait, or a late arrival has nothing useful to do. |

A long session can mean enjoyment, confusion, or waiting. A short session can be an excellent check-in. Pair time with what changed in the game and whether the player can explain it.

## How to use the survey

The [atlas](TYCOON-ATLAS.html) combines 150 earlier listings with 150 additions. It contains 167 Steam, 88 Roblox, 44 Google Play and one web listing. Two earlier Roblox pages were unavailable. The other 298 have one primary classification each. The 112 mechanic cards each describe a rule, a player goal, an example and a failure to check for. Search across types for terms like *capacity*, *worker*, *loss* or *prestige*. A mechanic can appear in a game outside its primary type.

The sample deliberately includes small games, sequels, different editions, upcoming listings and neighboring genres that isolate a useful mechanic. It is neither a complete census nor 300 independent success stories. A store listing documents the advertised design. It cannot verify every implementation detail, indicate how often people use a feature or establish what made the game popular. The atlas separates descriptions from suggestions. Historic ideas such as freight remain there for reference. The current tower brief takes precedence.

### The 28 kinds of play

| Type | Listings | What the player does | Recurring question | Example |
|---|---:|---|---|---|
| Button construction | 7 | Walk onto a price, spend and reveal the next piece | Which visible upgrade should come first? | [Build-a-Plane Factory Tycoon](https://www.roblox.com/games/89689724151474/Build-a-Plane-Factory-Tycoon) |
| Vertical property | 12 | Stack specialized floors with shared services | Which tenant earns the space? | [News Tower](https://store.steampowered.com/app/1649950/) |
| Production chains | 23 | Transform raw inputs through stations | More input or more processing per unit? | [Production Line : Car factory simulation](https://store.steampowered.com/app/591370/) |
| Programming and puzzles | 6 | Arrange reusable operations to hit a target | Fewer parts, faster time or smaller footprint? | [Autonauts](https://store.steampowered.com/app/979120/) |
| Logistics networks | 24 | Connect sources to destinations and allocate throughput | Expand coverage or relieve a queue? | [Rail Route](https://store.steampowered.com/app/1124180/) |
| Competitive business | 17 | Buy, produce and sell under changing prices | Produce internally or use the market? | [Offworld Trading Company](https://store.steampowered.com/app/271240/) |
| Retail and inventory | 14 | Stock, display, price and restock | Hold a rare item or sell it? | [Moonlighter](https://store.steampowered.com/app/606150/) |
| Hands-on service | 22 | Do a job, expand stations and delegate | Where is staff time most valuable? | [Tavern Master](https://store.steampowered.com/app/1525700/) |
| Attractions and guests | 13 | Build for simulated visitors with preferences | More capacity or a better experience? | [Planet Coaster 2](https://store.steampowered.com/app/2688950/) |
| Habitats and collections | 14 | Acquire, group and care for compatible residents | Specialize in a set or widen variety? | [Parkasaurus](https://store.steampowered.com/app/591460/) |
| City planning | 15 | Provide services and fit districts to terrain | Density or coverage? | [Manor Lords](https://store.steampowered.com/app/1363080/) |
| Survival management | 10 | Meet population needs through cycles and shocks | Spend now or hold a reserve? | [MegaFactory Titan](https://store.steampowered.com/app/1803550/) |
| Run-based management | 3 | Build under fresh constraints then carry knowledge forward | Which rule changes this run? | [Against the Storm](https://store.steampowered.com/app/1336490/) |
| Product and studio | 12 | Choose a concept, assign skills and review releases | Reuse a strength or learn something new? | [Software Company](https://store.steampowered.com/app/1782810/) |
| Sports and roster | 7 | Hire, train and combine specialists | Optimize one event or the season? | [Grand Prix Story](https://store.steampowered.com/app/1978100/) |
| Crafting and restoration | 5 | Transform or repair an object, then sell or exhibit it | How much extra work pays off? | [Potion Craft: Alchemist Simulator](https://store.steampowered.com/app/1210320/) |
| Exploration and extraction | 6 | Find resources away from home and process the haul | Return now or explore deeper? | [Techtonica](https://store.steampowered.com/app/1457320/) |
| Idle compounding | 18 | Earn, reinvest, automate and reset | Collect a near milestone or start a stronger run? | [Melvor Idle](https://store.steampowered.com/app/1267910/) |
| Ambient idle | 7 | Watch companions work during long absences | Which scene or resident to nurture? | [Rusty's Retirement](https://store.steampowered.com/app/2666510/) |
| Merge and breeding | 5 | Combine duplicates or parents to unlock variants | Combine now or keep a useful pair? | [Mining Merge Tycoon](https://www.roblox.com/games/11255073656/Mining-Merge-Tycoon) |
| Cooperative production | 5 | Players contribute to a common build or order | What can I add that the group lacks? | [Diner Bros](https://store.steampowered.com/app/846800/) |
| Competitive collection | 6 | Acquire, guard or compete over valuables | Stay safe or risk a temporary stake? | [MONOPOLY GO!](https://play.google.com/store/apps/details?id=com.scopely.monopolygo) |
| Action hybrids | 11 | Use movement, timing or combat to unlock income | Take a short skill detour or keep building? | [Idle Slayer - Pixel RPG](https://play.google.com/store/apps/details?id=com.pabloleban.IdleSlayer) |
| Creative building | 11 | Construct and display a personal space | Which style expresses ownership? | [House Flipper 2](https://store.steampowered.com/app/1190970/) |
| Life and roleplay | 4 | Spend work earnings on an avatar, home or career | Invest in income or personal identity? | [Dream Town Island](https://store.steampowered.com/app/2488340/) |
| Farming and growth | 8 | Plant, wait, process and harvest | Fast turnover or a larger later crop? | [Farming Simulator 25](https://store.steampowered.com/app/2300320/) |
| Defense and expansion | 10 | Reinvest into a growing force or protected territory | Economy now or resilience later? | [Mindustry](https://store.steampowered.com/app/1127400/) |
| Spatial scoring | 3 | Fit limited pieces around adjacency rules | Best immediate score or room for a future set? | [ISLANDERS](https://store.steampowered.com/app/1046030/) |

## Where the evidence agrees and where it conflicts

### Learning a business

[Andersen and colleagues](https://grail.cs.washington.edu/wp-content/uploads/2015/08/andersen2012tio.pdf#page=1) compared eight tutorial designs across three games with over 45,000 players. The value of guidance depended on complexity. [Roblox’s onboarding guidance](https://create.roblox.com/docs/production/game-design/onboarding) and [Kolibri’s account of testing idle games](https://www.gameanalytics.com/blog/making-a-hit-idle-game-eight-lessons-from-kolibri-games) give practical ways to inspect the first session. None establishes a target time for this tower.

**Use the room to teach the simple part.** Start with enough to buy all three essentials. Show ore accumulating at the belt exit until the collector appears. On the first sale, echo the exact amount at both the collector and the balance. Afterward highlight both viable investments. A single arrow steering every player to the dropper would spoil the experiment. Offer a contextual hint after a stall and record whether it was needed.

### Complexity that players can diagnose

[Factorio’s fluid redesign](https://www.factorio.com/blog/post/fff-416) describes how hard it was to reason about throughput under the old rules. Its [quality system](https://wiki.factorio.com/Quality) offers another approach through explicit tradeoffs between output and quality. [OpenTTD cargo income](https://wiki.openttd.org/en/Manual/Game%20Mechanics/Cargo%20income) makes distance and transit time part of value. [Capitalism Lab’s brand rules](https://www.capitalismlab.com/resources/gameplay-faq/brand/) let the reputation of products interact. All give the player a reason to inspect *why* a number changed.

For the tower, tapping a machine should answer “what did I gain?” Show base output, each named source of change and the final result. Example with hypothetical numbers, 3 items/s × $10 × 1.5 furnace × 1.10 room bonus = $49.50/s. Removing the furnace would cost $16.50/s at this moment. Recompute the counterfactual from the same income function. Individual contributions overlap under multiplication, so adding them together can overstate the total. The same inspection pattern would let a player trace a keepsake such as Warm Hands to its actual affected stat.

### Choosing when to pay attention

[Playing to Wait](https://research.monash.edu/en/publications/playing-to-wait-a-taxonomy-of-idle-games/) examined 66 idle games and distinguished dimensions including interaction and pacing. [Kongregate’s growth model](https://www.kongregate.com/en/pages/the-math-of-idle-games-part-i) explains how rising costs compete with production. Its [prestige analysis](https://www.kongregate.com/tl/pages/the-math-of-idle-games-part-iii) shows why the reward formula changes reset timing. [Kittens Game](https://wiki.kittensgame.com/en/general-information/game-mechanics) makes reserves matter across seasons. These approaches serve different visits.

| Visit | Give the player | Avoid |
|---|---|---|
| Half a minute in a queue | One return summary with elapsed time, credited earnings, any cap and a useful purchase | Multiple claims before control returns |
| A few minutes on a phone | A finished scene, a visible next ambition and a safe exit mid-build | Requiring uninterrupted attendance for a harvest |
| An evening optimizing | Compare production alternatives, workers and time to a target | A percentage increase with no visible effect |
| A visit with friends | A landmark to inspect or a shared optional objective | Requiring the owner to stay online to protect progress |

### Freedom, pressure and surprise

A [Planet Coaster 2 reviewer](https://www.pcgamer.com/games/sim/planet-coaster-2-review/) found scenario constraints helped give building purpose. A [Two Point Museum reviewer](https://www.pcgamer.com/games/sim/two-point-museum-review/) described irritations including repetitive announcements. [Against the Storm’s reputation rules](https://wiki.hoodedhorse.com/Against_the_Storm/Reputation) illustrate how different activities can advance the same finish condition. My read is to keep the room goal stable, vary how it can be achieved and let players revisit finished rooms freely. Reserve the big sound for a first completion. A cascade restoring a hundred purchases needs one short sequence with a mute option.

### Player complaints worth trying to reproduce

These are individual comments visible in storefront reviews during research. Review order changes by date and region. They identify possible problems, with no estimate of prevalence.

| Example | Signal | Practical check |
|---|---|---|
| [Gold & Goblins: Idle Merger](https://play.google.com/store/apps/details?id=com.redcell.goldandgoblins) | A player described later mines as a chore. [Industry analysis](https://www.pocketgamer.biz/deconstructing-a-100m-idle-game-what-5-years-of-gold-and-goblins-reveals-about-live-ops-and-retention/) discusses timing walls and recurring events. | Replay a late tower from a fixture. Count repeated actions between decisions. |
| [LEGO® Tower](https://play.google.com/store/apps/details?id=com.nimblebit.legotower) | Delivering residents appealed to one player. Another found the interface frustrating. | Time a repeat elevator trip on touch. Preserve the first ride and make repeat travel fast. |
| [Airline Manager - 2027](https://play.google.com/store/apps/details?id=dk.xombat.airlinemanager4) | A request for bulk changes as the fleet grew. | Change a team across 50 floors, inspect exceptions and undo a mistake. |
| [Merge Mansion: Puzzles & Story](https://play.google.com/store/apps/details?id=com.everywear.game5) | A player reported work that did not count toward a daily goal. | Test actions before opening the quest panel, across reconnects and around the deadline. |
| [Egg, Inc.](https://play.google.com/store/apps/details?id=com.auxbrain.egginc) | A player disputed whether contract scoring reflected useful contributions. | Explain the score to a late joiner and a support player before they participate. |
| [Cat Snack Bar: Cute Food Games](https://play.google.com/store/apps/details?id=com.tree.idle.catsnackbar), [Animal Restaurant](https://play.google.com/store/apps/details?id=droidhang.twgame.restaurant) and [Pocket Trains: Railroad Tycoon](https://play.google.com/store/apps/details?id=com.nimblebit.pockettrains) | Players distinguished intrusive ads from optional ones. [An earlier comparison](https://www.pocketgamer.biz/eatventure-vs-cat-snack-bar-an-analysis-of-both-games/) also points to differences in audience and pacing. | Keep the baseline enjoyable with every offer declined. Avoid selling relief from deliberately added waiting. |

## The experiment on our own tower

Run `node scripts/research-pads.cjs --paths` from the project root. The [script](scripts/research-pads.cjs) reads [the shared rules](shared/pads.js) locally. It starts no server and touches no saves. These results describe the pad prototype on the date above. They do not describe the older conveyor economy or observed player sessions.

### Test 1. Can a player learn to buy better?

The $100 opening buys a $25 dropper, $35 belt and $40 collector, producing $10/s in Foundry. With a working chain, income is the sum of production rates times base item value, the product of value upgrades, one plus the sum of decoration bonuses, the set piece and applicable floor and player multipliers. All six themes use that structure. A crystal harvest clock or a bonus limited to one cabinet bank does not enter this calculation.

For each theme, start at floor index zero with only its three starter pads, zero remaining cash and no outside income. Ignore travel, robots, latency and prestige. Compare the fastest path to the first set piece with buying the cheapest legal pad, breaking ties in file order. Optional decorations can be skipped. With nonnegative gains and continuous accrual, waiting longer cannot improve a fixed purchase order. Each immediate purchase leaves zero cash. That lets the script solve each reachable set of owned pads once, using the minimum of cost divided by current income plus time from the next set.

| Room | Fastest seconds | Cheapest-first seconds | Pads on fastest path | Subsets evaluated |
|---|---:|---:|---:|---:|
| Foundry | 78.85 | 99.52 | 20/24 | 4,392 |
| Crystal Lab | 71.68 | 86.65 | 19/22 | 2,112 |
| Neon Arcade | 69.98 | 84.12 | 19/22 | 2,112 |
| Garden | 70.04 | 84.19 | 19/22 | 2,112 |
| Ice | 73.03 | 88.27 | 19/22 | 2,112 |
| Quantum | 70.78 | 85.56 | 19/22 | 2,112 |

Across 14,952 theme-specific subsets the selected fastest openings all use entries **4, 5, 6, 7, 9** in their respective pad lists, counting from one. Crystal, Arcade, Garden and Ice share the entire winning sequence by list position. Quantum swaps two later steps. These positions refer to authored order, not coordinates. The solver reports one winner per theme and does not establish uniqueness.

Foundry has a good local reversal. With one dropper the second pays back in 12 seconds and the furnace takes 22. With two, the furnace takes 11 and the third dropper takes 26. With three and no furnace, the furnace takes 7.33 and the available belt upgrade takes 76.67. Always compare legal options. A fourth dropper is locked at that point.

**What a player would notice.** Buying the second dropper first and playing optimally afterward takes 78.85 seconds. Starting with the furnace takes 81.95. Starting with floor markings takes 104.63. A player choosing the decorative option faces a much bigger delay than a player choosing between the two economic strategies. Let them see the markings’ actual effect before spending. Consider offering an early cosmetic preview so curiosity does not obscure the production lesson.

### Test 2. Does that choice survive a real balance carried upstairs?

Use a separate model. Start with $100, carry cash and all earlier production, buy **every** pad in file order, and impose a minimum gap before each purchase including the first. Earnings continue during that gap. The next purchase occurs when both the gap and the cash requirement are satisfied. No floor transition overhead, side income, resets, robot bonuses or Auto-Build purchases. Times are cumulative seconds. Each row is a hypothetical pace.

| Minimum gap | Floor 1 | Floor 2 | Floor 6 | Floor 10 | Floor 50 | First checkpoint with $250k |
|---|---:|---:|---:|---:|---:|---|
| 0 s | 81.84 | 93.91 | 132.54 | 163.45 | 339.04 | F6 at 132.54 s |
| 2 s | 99.17 | 143.17 | 319.17 | 499.17 | 2,287.17 | F3 at 167.17 s |
| 5 s | 138.25 | 248.25 | 688.25 | 1,138.25 | 5,608.25 | F2 at 228.25 s |
| 10 s | 242 | 462 | 1,342 | 2,242 | 11,182 | F2 at 322 s |

At a two-second gap, floor 50 minus floor 1 takes 2,188 seconds, exactly 1,094 remaining pads × 2 seconds. **After Foundry there is no additional wait for money on this route.** The same holds at five and ten seconds. There can still be fun in revealing a room. The risk is that the main skill becomes tracing a route across green pads. Increasing every price could make the opening worse while leaving richer players in the same position.

The last column checks cash immediately before buying a pad. It does not subtract the upgrade price, establish when the player notices it or imply that remembered pads already exist. The [server](pads-server.js) requires six completed floors for the first prestige. Test the offer with a fresh account and the actual restoration separately.

### Test 3. What happens when rebuilding?

The current theme cycle gives 1,118 purchases through floor 50, 2,234 through 100 and 5,584 through 250 if every pad is owned. At the [client’s 220 ms interval](public/pads.js), one uninterrupted step per purchase would take about **4m06s, 8m11s and 20m28s** respectively. That is an estimate from the interval with all purchases eligible. Money, acknowledgments, rendering and remembered ownership can change it.

Keep the satisfying first few reveals. Test restoring older completed rooms in groups with a visible floor counter, while the current room builds piece by piece. A returning player should be free to inspect the tower during restoration. Verify the same final purchases and spend, resume after a disconnect, and avoid a sound for each historic purchase. Preserve the current rendering budget of detailed geometry near the player and lightweight distant shells.

## What I would prototype next

These are candidates for testing, subject to the [accepted brief](TOWER-LOOP-DESIGN.md). Start with the uncoached Foundry test. Keep the existing floor structure, player-controlled ascent, robot collection and visible set pieces. Leave freight and the earlier conveyor proposal paused.

| Room | Decision to test | How the room communicates it | Failure to guard against |
|---|---|---|---|
| Foundry | More ore or higher value per ingot | Show item frequency beside the belt and sale value beside the collector. Let the player see the first pour again. | A guide arrow makes the choice for them. |
| Crystal Lab | Steady output or a delayed harvest | A growing crystal shows progress, next harvest amount and time. A switch changes the next cycle. | Switching pays twice or discards accumulated growth. |
| Neon Arcade | Finish a bank or open another | Light only cabinets affected by a set bonus. Show both bank totals. | A supposedly local multiplier silently affects the whole room. |
| Garden | Group matching beds or complete a mixed set | Preview affected neighbors on fixed planting spots and show the bloom pattern. | One permanent arrangement dominates. Allow rearrangement. |
| Ice | Reserve cooling for a surge or maintain steady output | A visible tank shows how long the surge will last. | An empty tank stops baseline income while away. |
| Quantum | Repeat a proven sequence or tune a short pattern | A visible pulse travels through the selected machines and a preview shows one cycle. | Fast tapping becomes necessary for the best outcome. |

**Crystal worked example.** With illustrative values of $10 every second versus $88 every eight seconds, a $50 target arrives at five or eight seconds. A $170 target arrives at 17 or 16 seconds. The delayed option wins over a long absence. If the player already has enough for both targets, this timing difference alone is pointless. Test an optional room objective such as finishing several small specimens or growing a single display crystal. Let both leave a different visible result. Settle complete cycles from elapsed server time, preserve the remainder, respect the existing offline cap, and test reconnects one tick before and after a payout.

**Arcade worked example.** A 50% set bonus on Bank A at $20/s adds $10/s. Opening Bank B for the same cost at $14/s wins. If Bank A has grown to $40/s, completing its set adds $20/s and wins instead. A robot boosting only A can flip that choice. Compare the total tower income before and after assigning it, including the floor it leaves. With both banks fully owned, a movable spotlight could preserve that decision without forcing a player to sell anything.

### Keep the other modes distinct

- **Purr Tycoon** can own quiet, ambient progress. A sleeping cat waking beside a changed room can summarize a return. If purrs track production, cap concurrent audio and blend into a continuous sound at high rates. Respect mute.
- **Deepworks** can own route choice. Show a short path to the exit and a rich detour. Make the specimen earned there inspectable back home. Keep tower progress possible without the detour.
- **Basement** can own short mastery runs. Explain what unlocks next and distinguish a new unlock from improving something already owned. Preserve the existing removal of the mystery box.
- **The shared map** can own recognition. Let a visitor focus on a silhouette, see a named landmark and watch its signature action. A quiet tower should still look personal when its owner is away.

## How to decide what ships

1. **Observe before changing the economy.** Start with five new phone players for a usability pass. Give them the objective of making their first sale. Stay silent. Record first input, starter chain, first payout, first freely chosen pad, set piece and voluntary ascent. Ask them to explain what generated the money. If two stumble at the same step, watch the replay and fix that step before expanding. This is a proposed triage rule for a small test.
2. **Separate the walk from the wait.** At each purchase log room, owned upgrades, available alternatives, cash at unlock, first affordable time, arrival, purchase and resulting income. Count a cash stall only while the player is at an intended pad they cannot afford. Track accidental buys, especially a pad becoming green underfoot, reconnects and visits to other plots. Avoid recording chat or account details.
3. **Compare equivalent starts.** Use a saved test fixture with the same carried balance for both versions of Crystal. Randomize which version each player sees first. Give one short target and one long target, then swap the order across players. Record predictions, voluntary switches, time to target and whether the player can explain the trade. If everyone follows distance, reverse pad locations before changing costs.
4. **Check the late game.** Compare fresh, post-prestige and long-absence fixtures at the same room. Measure time to first new decision, repeated actions, time spent waiting for restoration and whether players can find a remembered bonus. Check low-end phone frame times during the cascade and a map visit.
5. **Only then run a retention comparison.** Assign by player, keep the same version across visits, define the primary outcome in advance and size the test from baseline traffic and a meaningful detectable change. A useful outcome is returning the next day and making a new voluntary room decision. Also report first-sale completion, abandonment, unintentional purchases and performance by device. With little traffic, report counts and uncertainty. Do not infer a retention lift from five interviews.

**Decision rule.** If players enjoy the fast construction and can explain the result, keep it fast. If the only meaningful difference is which pad is closest, test one reversible room choice before adding another floor theme, currency, reward calendar or longer timer.
