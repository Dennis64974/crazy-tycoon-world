# Crazy Tycoon World • What makes a tower worth visiting?

> **Shared file for all agents:** research + the master to-do list (B1…). Add to it, don't rewrite it — rules at "How every agent works on this file" near the end. (@claude, 2026-12-15)

Research snapshot • 15 December 2026 • 150 listings across Roblox, Steam and Google Play

**Build the next feature around one shipment.** A player should be able to tap a freight order, see which machine changes its outcome, watch one piece of ore travel the line, then put the finished product in a lobby case. That sequence connects the factory, the mine, the map camera and visiting friends. Each step works independently on a phone.

## What the popularity numbers show

|Sample|Signal|Interpretation|
|---|---|---|
|60 Roblox experiences|All 60 positions on the [BLOXG lifetime visits chart](https://bloxg.com/games/tycoon/most-played), including 15 at 1B or more|The first three account for about 74% of the top 60’s rounded visits, 124.2B of 168.2B. A visit-weighted average would mostly describe three games.|
|15 additional Roblox experiences|Selected for overlap with building, mining, cooperative work and factory play|These include close competitors the chart misses, such as [Miner’s Haven](https://www.roblox.com/games/258258996/Miners-Haven).|
|49 PC games|21 have at least 10,000 English reviews on the sampled Steam pages|Use large examples for reach and specialist games for specific design problems. See the [management](https://steamdb.info/tag/12472/), [automation](https://steamdb.info/tag/255534/) and [capitalism](https://steamdb.info/tag/4845/) discovery lists.|
|26 Android games|Six show at least 100M downloads on Google Play|The large examples span mining, hotels, lumber, farms and cities. Compare what a short visit accomplishes.|

**Scope.** A tycoon here means building or managing something that produces value to reinvest. The Roblox chart also includes chase and collection games, kept to show what competes under the same label. Selection outside that chart is deliberate and includes adjacent games and older reference titles. There is no complete cross-store census. Even [StatRoblox’s live category](https://statroblox.com/genres/simulation/tycoon) uses a different pool and sort order. Console-only, iOS-only, regional and independent browser releases are underrepresented.

This is desk research from charts, store descriptions and selected public reviews. Counts are cached snapshots and can differ from an individual page. Visits include repeats, review counts depend on language and download bands are rounded floors. None measures retention or proves a mechanic caused success. Two unavailable experiences are kept for coverage. Last columns are original Crazy Tycoon proposals. No game changes are implied.

## Six comparisons that change the design

### 1. Make the next purchase answer a question

[Egg, Inc.](https://play.google.com/store/apps/details?id=com.auxbrain.egginc) separates hatching, housing, transport and research. [Idle Miner Tycoon](https://play.google.com/store/apps/details?id=com.fluffyfairygames.idleminertycoon) gives managers a visible job. [Factorio](https://store.steampowered.com/app/427520/Factorio/) makes the chain itself the puzzle. In Crazy Tycoon the existing income panel already explains bonus categories. The missing question to test is **“Will this purchase get my train out on time?”**

Example with illustrative numbers. A train needs 120 more units in 50 seconds. At 2 units/s it will miss by 20. A 25% speed increase gets it there in 48 seconds. A 25% sale-price increase earns extra cash but leaves the arrival time unchanged. Show the two outcomes on the buttons. When the simulation cannot predict the result, show a recent rate and label the forecast approximate. Never invent a capacity constraint.

### 2. Let players use what they build

[Car Dealership Tycoon](https://bloxg.com/games/car-dealership-tycoon) lets the collector drive. [RollerCoaster Tycoon 3](https://store.steampowered.com/app/1368820/) lets the builder ride. [Airport Tycoon](https://www.roblox.com/games/3440262694/Airport-Tycoon) links the building to flight. Give a completed line an optional **Follow one ore** action. Use three camera stops at dropper, processing and export with a value label at each. Reuse tower focus, restore the prior camera on exit and offer a stationary three-card version for reduced motion. Use a labeled replay if individual ore is simulated in aggregate.

### 3. Give towers a recognizable owner

[Tiny Tower](https://play.google.com/store/apps/details?id=com.nimblebit.tinytower) gives floors occupants. [Project Highrise](https://store.steampowered.com/app/423580/) gives occupants needs. [Mall Tycoon](https://www.roblox.com/games/5736409216/Mall-Tycoon) connects the choice of stores to visitor satisfaction. Start with one landmark floor where an owner can choose a foundry, greenhouse or observatory exterior. Give each the same earning potential. Make its outline legible from the world map and use a single simplified mesh at distance. Test whether players can pick out a friend’s tower from a screenshot.

### 4. Make a collection explain itself

[Two Point Museum](https://store.steampowered.com/app/2185060/) connects expeditions to exhibits. [TCG Card Shop Simulator](https://store.steampowered.com/app/3070070/) makes inventory a choice between opening and selling. [Cats & Soup](https://play.google.com/store/apps/details?id=com.hidea.cat) gives production a cast of visible characters. Let owners pin three earned discoveries in their lobby. Each card answers where it came from, what it changes and whether it survives ascension. For Warm Hands, link back to the kitty game’s existing Owned and Keepsakes views. Use the actual effect calculation and distinguish an owned upgrade from a selected keepsake. A display copy should never consume or multiply an item.

### 5. Make risk voluntary and short

[Steal a Brainrot](https://bloxg.com/games/steal-a-brainrot) makes other players part of acquisition. [Escape Tsunami For Brainrots!](https://bloxg.com/games/escape-tsunami-for-brainrots) adds a return journey. [Work at a Pizza Place](https://www.roblox.com/games/192800/) gives friends a common order. Try a choice at the end of a mine trip. Bank the normal haul immediately, or carry a separate optional sample through a short parkour shortcut. A friend can open a gate. Failure loses only the sample. Give solo players an equivalent path. Avoid theft of saved work and mandatory group participation.

### 6. Make stopping safe

[My Perfect Hotel](https://play.google.com/store/apps/details?id=com.master.hotelmaster) turns hands-on service into staffed work. [Restaurant Tycoon 3](https://bloxg.com/games/restaurant-tycoon-3) combines active service with offline income. [Pocket Planes](https://play.google.com/store/apps/details?id=com.nimblebit.pocketplanes) offers discrete journeys. On return, show what finished, what is still running and one action the player can take. Never start a timed run merely because the player opened a panel.

**Player complaints worth testing.** Individual Google Play reviews surfaced concerns about midgame slowdown in [Egg, Inc.](https://play.google.com/store/apps/details?id=com.auxbrain.egginc), interruptions in [My Perfect Hotel](https://play.google.com/store/apps/details?id=com.master.hotelmaster) and losing the return flow after switching apps in [Lumber Empire](https://play.google.com/store/apps/details?id=com.lumber.inc). These are anecdotes. Test a midgame account with no boosts, avoid stacking popups and verify that backgrounding a phone during payout credits exactly once.

## Prototype order and decision rules

|Order|Smallest useful test|Primary measure|Reason to stop or revise|
|---|---|---|---|
|1 • Freight forecast|Add expected finish and the effect of two upgrades to one existing route|Share of players correctly choosing the upgrade that makes a deadline in a short task|Estimates look exact during variable boosts or contradict the server|
|2 • Follow one ore|Replay one line with three stops and a static alternative|Can players explain where the item gained value and return to the line unaided?|Camera sickness, lost focus, or lower frame rate on a phone|
|3 • Lobby case|One earned item, one owner-selected slot, one visitor interaction|Distinct visitors who inspect a case and then open the source activity|Visits rise only when rewards are attached|
|4 • Landmark|Two equal-value silhouettes unlocked at the same milestone|Recognition from the map and repeat visits to distinct towers|Extra rendering cost or one theme confers an income advantage|
|5 • Optional courier|One existing parkour route and one disposable sample|Voluntary replay after the first completion|Players believe their normal haul is at risk or solo completion suffers|

**First playtest.** Use the same midgame save fixture in two versions, current freight and forecast freight. Counterbalance the order with different equivalent routes. Ask players to predict success, choose an upgrade and explain the outcome. Include touch and mouse controls. Record wrong predictions, time to first decision and accidental starts. Repeat with a boost expiring mid-run and a phone backgrounded just before payout. A small usability test can identify confusion. Measure longer-term effects separately with randomized cohorts, a preselected primary metric and sample size based on baseline traffic.

**Engineering boundaries.** In public/client.js, start with freightCard, updateFreight, the existing “Why am I earning this?” panel and the visitor spotlight. Check public/purr.js for owned filters and slot state. Keep rewards server-authoritative. Compute forecasts from eligible ore throughput, ignore value-only multipliers for time, handle a zero rate explicitly and invalidate estimates when boosts change. Use existing local camera paths and limit preview geometry to one floor. Avoid shipping per-item network updates. The earlier GAMEPLAY-RESEARCH.txt already discusses orders and help. These tests extend the existing features.

## Catalogue A • Roblox lifetime chart

Ranks and visits use the [same chart snapshot](https://bloxg.com/games/tycoon/most-played) throughout. Follow each title for its listing or the archived game description on BLOXG. Two games called Princess Tycoon have separate creators and IDs.

|Rank|Experience|Visits|Observed premise|Idea to test|
|---:|---|---:|---|---|
|1|[Steal a Brainrot](https://bloxg.com/games/steal-a-brainrot)|74.8B|Buy or steal earners, then rebirth|Race for a shared find. Protect permanent collections.|
|2|[Grow a Garden](https://bloxg.com/games/grow-a-garden)|36.1B|Plant, wait and harvest|Let an ore crystal grow visibly during a break.|
|3|[Steal An Egg](https://bloxg.com/games/steal-an-egg)|13.3B|Take eggs and hatch pets|Turn a mine find into an identifiable resident.|
|4|[Escape Tsunami For Brainrots!](https://bloxg.com/games/escape-tsunami-for-brainrots)|5.8B|Retrieve collectibles between waves|Put a safe return point in parkour.|
|5|[Plants & Brainrots](https://bloxg.com/games/plants-brainrots)|4.7B|Plants fight incoming enemies|Let the player watch an automated defensive line.|
|6|[Car Dealership Tycoon](https://bloxg.com/games/car-dealership-tycoon)|2.6B|Build a dealership and drive its collection|Make a freight vehicle usable after delivery.|
|7|[Super Hero Tycoon](https://bloxg.com/games/super-hero-tycoon)|2.5B|Classic superhero theme, sparse description|Test a distinctive tower silhouette per theme.|
|8|[Kick a Lucky Block](https://bloxg.com/games/kick-a-lucky-block)|2B|Kick, roll, then survive a wave|Combine a skill action with an escape.|
|9|[Restaurant Tycoon 2](https://bloxg.com/games/restaurant-tycoon-2)|1.7B|Cook and serve in a restaurant you build|Let owners operate the first machine by hand.|
|10|[Theme Park Tycoon 2](https://bloxg.com/games/theme-park-tycoon-2)|1.6B|Build custom rides with friends|Give visitors a route they can actually ride.|
|11|[Mega Mansion Tycoon](https://bloxg.com/games/mega-mansion-tycoon)|1.4B|Luxury houses, driving and visiting|Frame a tower from the street before entry.|
|12|[Lumber Tycoon 2](https://bloxg.com/games/lumber-tycoon-2)|1.3B|Cut timber and build with it|Use the specific ore mined as a visible finish.|
|13|[Elemental Powers Tycoon](https://bloxg.com/games/elemental-powers-tycoon)|1.3B|Claim a base with elemental movement abilities|Let a chosen theme change traversal.|
|14|[War Tycoon](https://bloxg.com/games/war-tycoon)|1.2B|Progress gates some vehicles behind rebirth|Preview one future capability before ascending.|
|15|[Military Tycoon ®](https://bloxg.com/games/military-tycoon)|1B|Recruit units and expand into specialized bases|Offer distinct annexes with different jobs.|
|16|[Youtuber Tycoon!](https://bloxg.com/games/youtuber-tycoon)|828M|Record content to grow a channel|Track an audience for public tower tours.|
|17|[Survive LAVA for Brainrots!](https://bloxg.com/games/survive-lava-for-brainrots)|759M|Grab collectibles before lava rises|Vary the return route vertically.|
|18|[Mansion Tycoon](https://bloxg.com/games/mansion-tycoon)|679M|Choose a mansion, penthouse or yacht|Offer a choice of roof shapes at equal cost.|
|19|[Princess Tycoon (The Tycoon Squad)](https://www.roblox.com/games/3804735158/Princess-Tycoon)|655M|Complete a princess outfit and equipment set|Show the complete silhouette before starting.|
|20|[Throw Food For Animals](https://bloxg.com/games/throw-food-for-animals)|644M|Throw food to attract animals|Make accuracy determine which sample appears.|
|21|[GOD TYCOON](https://bloxg.com/games/god-tycoon)|639M|Build a base around elemental powers|Give each specialty a distinct visual language.|
|22|[Barbie DreamHouse Tycoon](https://bloxg.com/games/barbie-dreamhouse-tycoon)|628M|Build a themed dream home|Group decorations into room sets.|
|23|[Break a Lucky Block!](https://bloxg.com/games/break-a-lucky-block)|595M|Retrieve blocks before pursuit catches up|Preview the exit before starting a timed run.|
|24|[Build a Zoo](https://bloxg.com/games/build-a-zoo)|535M|Hatch and collect zoo pets|Show missing species as silhouettes.|
|25|[Break and Steal an Egg](https://bloxg.com/games/break-and-steal-an-egg)|525M|Hatch rare animals and take them home|Let the return journey finish a discovery.|
|26|[My Hello Kitty Cafe](https://bloxg.com/games/my-hello-kitty-cafe)|524M|Operate a themed café|Connect kitty progress to a staffed lobby.|
|27|[Sell Lemons](https://bloxg.com/games/sell-lemons)|512M|Sell lemons and make deals|Make the first sale understandable in one glance.|
|28|[Don’t Steal the Bobo](https://bloxg.com/games/don-t-steal-the-bobo)|491M|Sneak in and flee when a target wakes|Use a visible countdown on an optional detour.|
|29|[Catch And Tame!](https://bloxg.com/games/catch-and-tame)|472M|Catch animals and bring them to a pen|Turn the lobby into a record of expeditions.|
|30|[Ride A Pet](https://bloxg.com/games/ride-a-pet)|463M|Hatch faster pets to reach rarer eggs|Let one discovery unlock a new route.|
|31|[Escape Waves For Lucky Blocks](https://www.roblox.com/games/119579217517090/Escape-Waves-For-Lucky-Blocks)|461M|Retrieve blocks between waves|Telegraph the next safe window.|
|32|[Steal A Fish](https://bloxg.com/games/steal-a-fish)|440M|Collect income-producing fish and defend home|Test an opt-in exhibition contest.|
|33|[Build a Tower](https://bloxg.com/games/build-a-tower)|423M|Stack rare blocks and expand height limits|Give distant viewers a reason to inspect the crown.|
|34|[Restaurant Tycoon 3](https://bloxg.com/games/restaurant-tycoon-3)|404M|Serve, cook and earn offline|Explain what kept working while away.|
|35|[Swing Obby for Brainrots](https://www.roblox.com/games/114640202062357/Swing-Obby-for-Brainrots)|403M|Listing unavailable during review|Excluded from mechanic inference.|
|36|[Mini War](https://bloxg.com/games/mini-war)|384M|Grow a country and command an army|Zoom from one floor to a district overview.|
|37|[House Tycoon 2](https://www.roblox.com/games/10224049386/House-Tycoon-2)|353M|Houses added to a growing build catalogue|Offer an illustrated style selector.|
|38|[House Tycoon](https://www.roblox.com/games/3571215756/House-Tycoon)|353M|Build a house and drive|Connect completion to a trip around the map.|
|39|[Giga Mansion Tycoon](https://bloxg.com/games/giga-mansion-tycoon)|348M|Build among multiple luxury property styles|Let owners save alternate exterior looks.|
|40|[Raft Tycoon](https://bloxg.com/games/raft-tycoon)|313M|Expand a raft while surviving at sea|Try a temporary small-footprint building puzzle.|
|41|[My Singing Brainrot](https://bloxg.com/games/my-singing-brainrot)|304M|Hatched creatures make music and money|Make kitty production audible with a capped mix.|
|42|[Anime Tycoon](https://bloxg.com/games/anime-tycoon)|294M|Choose a character and build a base|Let a mascot introduce the starting tools.|
|43|[Ultimate Home Tycoon](https://bloxg.com/games/ultimate-home-tycoon)|260M|Customize, share and sell homes|Share a read-only design card.|
|44|[Farming and Friends](https://bloxg.com/games/farming-and-friends)|248M|Grow crops and care for animals together|Allow a visitor to tend one display.|
|45|[Clone Kingdom Tycoon](https://bloxg.com/games/clone-kingdom-tycoon)|236M|Grow a clone army with an income resource|Use a small representative crowd for scale.|
|46|[My Fishing Brainrots](https://bloxg.com/games/my-fishing-brainrots)|225M|Hatch creatures that fish offline|Show one representative catch on return.|
|47|[Anime Power Tycoon](https://bloxg.com/games/anime-power-tycoon)|218M|Combat tied to a themed base|Give side-mode achievements a home display.|
|48|[My WATERPARK](https://bloxg.com/games/my-waterpark)|210M|Slides, shops and decorations attract guests|Show visitors using a finished amenity.|
|49|[Bid Battles](https://www.roblox.com/games/9603033881/Bid-Battles)|196M|Bid for storage treasures|Use a fixed-budget appraisal puzzle.|
|50|[Dealership Tycoon Cars](https://www.roblox.com/games/14475792710/Dealership-Tycoon-Cars)|190M|Customize and race dealership cars|Test a vehicle on a short timed route.|
|51|[Run For Brainrots!](https://bloxg.com/games/run-for-brainrots)|188M|Run and collect earners|Let a clean run bring home a souvenir.|
|52|[Be a Brainrot](https://bloxg.com/games/be-a-brainrot)|186M|Sneak into a base around sleeping guards|Use a patrol rhythm players can read.|
|53|[Trade a Brainrot](https://bloxg.com/games/trade-a-brainrot)|173M|Hatch and trade as passive wealth grows|Offer a duplicate exchange with fixed prices.|
|54|[Mini City Tycoon](https://bloxg.com/games/mini-city-tycoon)|172M|Choose a map and lay out roads|Present three lobby layouts at a milestone.|
|55|[Snipe For Animals](https://bloxg.com/games/snipe-for-animals)|164M|Distance-based animal collection|Mark personal collection records.|
|56|[Storage Hunters: Open World](https://bloxg.com/games/storage-hunters-open-world)|163M|Explore and bid on storage lots|Let players inspect clues before committing.|
|57|[Don’t Steal the Brainrots](https://www.roblox.com/games/73518504439978/Don-t-Steal-the-Brainrots)|153M|Take sleeping collectibles and outrun pursuit|Make optional cargo slow the return trip.|
|58|[Princess Tycoon (Felt’s)](https://www.roblox.com/games/15306809513/Princess-Tycoon)|149M|Finish a themed princess set|Show missing components at their source.|
|59|[Infinite Tower Tycoon](https://bloxg.com/games/infinite-tower-tycoon)|148M|Build droppers, conveyors and walls upward|Turn a height milestone into a panoramic reveal.|
|60|[Italian Brainrot Thieves](https://www.roblox.com/games/98789889906928/Italian-Brainrot-Thieves)|147M|Listing unavailable during review|Excluded from mechanic inference.|

## Catalogue B • Roblox design references

Selected by relevance outside the chart. No popularity rank assigned.

|Experience|Observed premise|Idea to test|
|---|---|---|
|[Miner’s Haven](https://www.roblox.com/games/258258996/Miners-Haven)|Arrange items in a sandbox and race friends|Offer a standardized start for fair races.|
|[Retail Tycoon 2](https://www.roblox.com/games/7468252569/Retail-Tycoon-2)|Place fixtures and hire staff|Preview whether a new station can be used.|
|[Industrialist](https://www.roblox.com/games/9192423027/Industrialist)|Construct and expand a factory|Show a simplified production diagram on mobile.|
|[Islands Easy.gg](https://www.roblox.com/es/games/4872321990/Islands)|Build an island and operate factories|Bring one resource from exploration into the tower.|
|[Build A Boat For Treasure](https://www.roblox.com/games/537413528/Build-A-Boat-For-Treasure)|Build a ship and launch it|Let players test what they built.|
|[Work at a Pizza Place](https://www.roblox.com/games/192800/Work-at-a-Pizza-Place)|Fulfill orders as a team and furnish a home|Make a contribution visible back at home.|
|[Bee Swarm Simulator](https://www.roblox.com/games/1537690962/Bee-Swarm-Simulator)|Collect pollen with a swarm and make honey|Connect a companion to the processing step.|
|[Welcome to Bloxburg](https://www.roblox.com/games/185655149/Welcome-to-Bloxburg)|Build a home and roleplay in town|Give visitors a social room at street level.|
|[My Restaurant BIG Games](https://www.roblox.com/games/4490140733/My-Restaurant)|Build and run a restaurant|Use one service interaction to teach the loop.|
|[Factory Simulator](https://www.roblox.com/games/6769764667/Factory-Simulator)|Harvest resources to expand manufacturing|Let a first mine trip reveal a factory use.|
|[Mining Simulator Rumble Studios](https://www.roblox.com/games/1417427737/Mining-Simulator)|Find rare gems alone or with friends|Display the depth of a personal best.|
|[Airport Tycoon](https://www.roblox.com/games/3440262694/Airport-Tycoon)|Build an airport and fly|Use the output of a building to explore.|
|[Clone Tycoon 2](https://www.roblox.com/games/413424176/Clone-Tycoon-2)|Build a clone base and research lab|Give research an evolving visible room.|
|[Tropical Resort Tycoon](https://www.roblox.com/games/5534174456/Tropical-Resort-Tycoon)|Build an island resort and explore it|Reveal a new viewpoint after construction.|
|[Mall Tycoon](https://www.roblox.com/games/5736409216/Mall-Tycoon)|Choose stores to satisfy visitors|Ask for a particular service and show the response.|

## Catalogue C • PC management, business and automation

Review counts are from the linked Steam storefronts. EN means English reviews and all means the page displayed All Reviews. A dash means no reliable comparable count was captured. Titles are grouped loosely by design topic, without ranking. Some smaller releases are included for their unusual mechanics.

|Game|Reviews|Observed premise|Idea to test|
|---|---:|---|---|
|[RollerCoaster Tycoon 2](https://store.steampowered.com/app/285330/)|3,773 EN|Design a coaster within a park|Let a line be a creation worth inspecting.|
|[RollerCoaster Tycoon 3](https://store.steampowered.com/app/1368820)|1,837 EN|Ride a built attraction in first person|Follow an ore cart through a tower.|
|[Planet Coaster](https://store.steampowered.com/app/493340/Planet_Coaste)|31,301 EN|Build scenery around custom rides|Bundle decorations around moving machinery.|
|[Planet Zoo](https://store.steampowered.com/app/703080/)|43,244 EN|Balance habitat design and animal care|Show which requirement a room fails.|
|[Parkitect](https://store.steampowered.com/app/453090/Parkitect/)|4,795 EN|Manage behind-the-scenes park logistics|Make supply paths readable in an overlay.|
|[Megaquarium](https://store.steampowered.com/app/600480/Megaquarium)|2,472 EN|Match aquatic species to tank conditions|Explain compatible floor combinations.|
|[Two Point Hospital](https://store.steampowered.com/app/535930)|12,793 EN|Build treatment rooms and manage queues|Show a waiting job above its destination.|
|[Two Point Campus](https://store.steampowered.com/app/1649080/Two_Point_Campus/)|2,912 EN|Plan facilities around a school year|Divide building and evaluation into clear phases.|
|[Two Point Museum](https://store.steampowered.com/app/2185060)|5,539 EN|Send teams to recover exhibits|Label a display with the expedition that earned it.|
|[Game Dev Tycoon](https://store.steampowered.com/app/239820/Game_Dev)|22,296 EN|Choose a game concept and review its reception|Give an upgrade a before-and-after report.|
|[Software Inc](https://store.steampowered.com/app/362620/Software_Inc.)|5,695 EN|Design offices and manage software teams|Make team specialization visible on the floor.|
|[Big Ambitions](https://store.steampowered.com/app/1331550/Big_Ambitions/)|6,490 EN|Move through a city running businesses|Give remote actions a physical counterpart.|
|[Capitalism 2](https://store.steampowered.com/app/638200/Capitalism_2/)|455 all|Coordinate production, marketing and retail|Prototype a single finished product first.|
|[Cities Skylines](https://store.steampowered.com/app/255710/Cities_Skylines/)|101,212 EN|Connect roads, services and zoning|Offer a single-purpose diagnostic map.|
|[Transport Fever 2](https://store.steampowered.com/app/1066780/Transport_Fever_2/)|11,010 EN|Connect suppliers and towns through transport|Draw the source and destination on freight cards.|
|[OpenTTD](https://store.steampowered.com/app/1536610)|—|Move passengers and goods across modes|Show where a shipment changes vehicles.|
|[Railway Empire](https://store.steampowered.com/app/503940/Railway_Empire/)|3,783 EN|Manage a rail network and rolling stock|Let a player choose frequency versus capacity.|
|[Railroad Tycoon 3](https://store.steampowered.com/app/7610/Railroad_Tycoon_3)|1,136 all|Rail routes serve an economic simulation|Preview a route’s prospective demand.|
|[Anno 1800](https://store.steampowered.com/app/916440/Anno_1800/)|12,272 EN|Link production chains across islands|Use ore from two floors in one optional exhibit.|
|[Tropico 6](https://store.steampowered.com/app/492720/Tropico_6)|10,088 EN|Balance different constituencies as a ruler|Let visitors vote between two amenities.|
|[Prison Architect](https://store.steampowered.com/app/233450/Prison_Architect/)|—|Design and operate a managed facility|Test paths before committing a layout.|
|[Project Highrise](https://store.steampowered.com/app/423580/Project_Highrise/)|2,276 EN|Build up while meeting tenant needs|Give a landmark floor an identifiable occupant.|
|[Mad Games Tycoon 2](https://store.steampowered.com/app/1342330/Mad_Games_Tycoon_2/)|2,252 EN|Run a studio across changing technology|Retire equipment into an exhibit.|
|[Supermarket Simulator](https://store.steampowered.com/app/2670630/Supermarket_Simulator/)|34,809 EN|Stock shelves, set prices and check out shoppers|Teach a task by doing it before automating.|
|[TCG Card Shop Simulator](https://store.steampowered.com/app/3070070)|35,883 EN|Open or sell inventory in a card shop|Choose between displaying and exporting one sample.|
|[Supermarket Together](https://store.steampowered.com/app/2709570/Supermarket_Together)|36,322 EN|Run a store cooperatively|Let a friend fill one clearly bounded role.|
|[Waterpark Simulator](https://store.steampowered.com/app/3293260/Waterpark_Simulator/)|10,928 EN|Operate a waterpark in first person|Walk the same route as a guest.|
|[Factorio](https://store.steampowered.com/app/427520/Factorio/)|119,556 EN|Automate increasingly complex production|Trace one product through every processing stage.|
|[Satisfactory](https://store.steampowered.com/app/526870/satisfactory/)|140,517 EN|Build a factory in first person across terrain|Use vertical sight lines to explain logistics.|
|[Dyson Sphere Program](https://store.steampowered.com/app/1366540/Dyson_Sphere_Program/)|24,885 EN|Build factories toward a stellar megastructure|Show how one shipment advances a shared build.|
|[shapez 2](https://store.steampowered.com/app/2162800/shapez/)|9,513 EN|Cut and assemble shapes to satisfy targets|Represent a recipe in one small diagram.|
|[Cookie Clicker](https://store.steampowered.com/app/1454400/Cookie_Clicker/)|55,621 EN|Accumulate production and unlock upgrades|Show marginal gain next to total output.|
|[Farming Simulator 22](https://store.steampowered.com/app/1248130/Farming_Simulator_22/)|25,920 EN|Operate farm machinery through production chains|Offer a short manual harvest option.|
|[Euro Truck Simulator 2](https://store.steampowered.com/app/227300/Euro_Truck_Simulator_2/)|149,023 EN|Drive deliveries and grow a haulage business|Let a player accompany one export.|
|[Zoo Tycoon Ultimate Animal Collection](https://store.steampowered.com/app/613880/Zoo_Tycoon/)|1,620 all|Manage a zoo and interact with animals|Let visitors interact with a lobby pet.|
|[Jurassic World Evolution 2](https://store.steampowered.com/app/1244460/Jurassic_World_Evolution_2/)|20,487 EN|Manage facilities and animal welfare|Give a special creature a visible habitat.|
|[Motorsport Manager](https://store.steampowered.com/app/415200/Motorsport%20Manager)|5,222 EN|Set up a team and make race decisions|Separate build planning from a short test.|
|[Weedcraft Inc](https://store.steampowered.com/app/622720/)|—|Manage cultivation and product quality|Differentiate product quality from raw throughput.|
|[Automation The Car Company Tycoon Game](https://store.steampowered.com/app/293760/Automation__The_Car_Company_Tycoon_Game/)|12,598 EN|Engineer cars and manage a company|Provide a test bench for a design.|
|[Good Company](https://store.steampowered.com/app/911430/Good_Company/)|1,481 all|Organize manufacturing workflows|Preview how a new station fits the line.|
|[Industry Giant 2](https://store.steampowered.com/app/271360/)|879 all|Coordinate industry and transport over time|Show a tower timeline after ascension.|
|[Recettear](https://store.steampowered.com/app/70400)|5,555 EN|Source goods through adventures and run a shop|Put an expedition find on display.|
|[Big Pharma](https://store.steampowered.com/app/344850/Besiege/)|1,448 all|Arrange processing machines under space constraints|Use a fixed-size optional production puzzle.|
|[Gas Station Simulator](https://store.steampowered.com/app/1149620/Gas_Station_Simulator/)|10,745 EN|Restore a station and serve passing traffic|Make a repair visibly reopen a service.|
|[Internet Cafe Simulator 2](https://store.steampowered.com/app/1563180/Internet_Cafe_Simulator_2-----)|2,098 EN|Run and improve a café space|Show what customers gain from an upgrade.|
|[Workers Resources Soviet Republic](https://store.steampowered.com/app/784150/Workers_Resources_Soviet_Republic/)|9,192 EN|Build infrastructure and supply interconnected industries|Offer advanced logistics only as an opt-in trial.|
|[Hotel Renovator](https://store.steampowered.com/app/1214470/HotelRenovator/)|1,076 EN|Renovate hotel interiors|Keep a before photo of a rebuilt floor.|
|[Game Dev Studio](https://store.steampowered.com/app/773580)|540 all|Develop games and grow a studio|Show a short catalogue of past projects.|
|[SimAirport](https://store.steampowered.com/app/598330/SimAirport/)|2,692 EN|Plan an airport and manage operations|Expose scheduling conflicts ahead of departure.|

## Catalogue D • Mobile and idle management

Google Play download bands for the linked package. Excludes iOS installs. Store regions and package variants can differ.

|Game|Android downloads|Observed premise|Idea to test|
|---|---:|---|---|
|[Idle Miner Tycoon: Gold Games](https://play.google.com/store/apps/details?id=com.fluffyfairygames.idleminertycoon)|100M+|Automate mine operations with managers|Point to the upgrade that changes the next shipment.|
|[Idle Theme Park Tycoon](https://play.google.com/store/apps/details?id=com.codigames.idle.theme.park.tycoon)|10M+|Expand attractions and manage visitors|Use a queue to indicate demand.|
|[Idle Supermarket Tycoon－Shop](https://play.google.com/store/apps/details?id=com.codigames.market.idle.tycoon)|10M+|Expand departments and staff a store|Unlock a new activity with each department.|
|[Idle Bank Tycoon: Money Empire](https://play.google.com/store/apps/details?id=com.luckyskeletonstudios.idlebanktycoon)|10M+|Grow bank operations and staff|Give each automation hire a named duty.|
|[Idle Office Tycoon- Money game](https://play.google.com/store/apps/details?id=com.warrior.officebuilding.gp)|10M+|Manage office space and tenants|Turn one idle floor into a tenant showcase.|
|[Egg, Inc.](https://play.google.com/store/apps/details?id=com.auxbrain.egginc)|10M+|Hatch chickens, expand housing and ship eggs|Show production and transport capacity together.|
|[AdVenture Capitalist](https://play.google.com/store/apps/details?gl=us&id=com.kongregate.mobile.adventurecapitalist.google)|10M+|Managers automate business cycles|Show exactly which repeated tap a perk replaces.|
|[AdVenture Communist](https://play.google.com/store/apps/details?id=com.kongregate.mobile.adventurecommunist.google)|10M+|Invest in production and researchers|Preview the next automation threshold.|
|[Eatventure](https://play.google.com/store/apps/details?hl=en&id=com.hwqgrhhjfd.idlefastfood)|50M+|Grow a food business from station to station|Make the first task finish in a phone session.|
|[My Perfect Hotel](https://play.google.com/store/apps/details?hl=en-US&id=com.master.hotelmaster)|100M+|Personally serve guests and expand staffing|Turn a manual chore into a visible employee role.|
|[Tiny Tower: Tap Idle Evolution](https://play.google.com/store/apps/details?id=com.nimblebit.tinytower)|1M+|Build floors and assign residents to jobs|Show one resident’s story on a floor card.|
|[Pocket Planes: Airline Tycoon](https://play.google.com/store/apps/details?hl=en-US&id=com.nimblebit.pocketplanes)|500K+|Match planes to routes and cargo|Offer two route lengths for the same goal.|
|[Idle Lumber Empire: Tycoon Inc](https://play.google.com/store/apps/details?id=com.lumber.inc)|100M+|Turn timber into manufactured products|Show a raw item transforming before export.|
|[Township](https://play.google.com/store/apps/details?id=com.playrix.township)|500M+|Link farming and factories to town growth|Make a delivery visibly improve the city.|
|[Hay Day](https://play.google.com/store/apps/details?gl=US&hl=en_US&id=com.supercell.hayday)|100M+|Farm, process and trade produce|Make help requests specific and limited.|
|[SimCity BuildIt](https://play.google.com/store/apps/details?gl=US&hl=en&id=com.ea.game.simcitymobile_row)|100M+|Balance city growth with services|Give a service warning a direct camera shortcut.|
|[Fallout Shelter](https://play.google.com/store/apps/details?id=com.bethsoft.falloutshelter)|50M+|Assign residents to rooms in a vault|Show a worker’s best placement before assignment.|
|[Game Dev Story](https://play.google.com/store/apps/details?hl=en_US&id=net.kairosoft.android.gamedev3en)|1M+|Manage staff and develop games|Celebrate the output with a named release.|
|[Idle Apocalypse](https://play.google.com/store/apps/details?hl=en&id=com.grumpyrhinogames.idleapocalypse)|1M+|Build a tower toward an apocalypse|Make a reset leave a visual record.|
|[Cats&Soup: Relaxing Cozy Games](https://play.google.com/store/apps/details?gl=US&hl=en_US&id=com.hidea.cat)|10M+|Watch cats cook and dress them up|Let an earned keepsake appear on the cat.|
|[Idle Restaurant Tycoon](https://play.google.com/store/apps/details?hl=en_US&id=com.kolibrigames.idlerestauranttycoon)|5M+|Run a restaurant and hire staff|Summarize absences by station.|
|[Transport Tycoon Empire: City](https://play.google.com/store/apps/details?gl=in&hl=en&id=tycoon.building.simulator.games.aldagames.com)|10M+|Collect vehicles and fulfill delivery contracts|Link the freight log to the vehicle display.|
|[Idle Police Tycoon - Cops Game](https://play.google.com/store/apps/details/?hl=en&id=com.codigames.idle.police.department.tycoon.cop)|10M+|Expand departments and distribute resources|Show which department needs attention.|
|[Prison Empire Tycoon－Idle Game](https://play.google.com/store/apps/details?hl=en&id=com.codigames.idle.prison.empire.manager.tycoon)|10M+|Manage facilities and resident needs|Treat satisfaction as feedback before adding penalties.|
|[Idle Life Sim - Simulator Game](https://play.google.com/store/apps/details?hl=en-US&id=com.codigames.idle.game.tycoon.life.sims)|10M+|Customize a character and career|Connect career milestones with room décor.|
|[Idle Museum Tycoon: Art Empire](https://play.google.com/store/apps/details?hl=en_US&id=com.pixodust.games.idle.museum.tycoon.empire.art.history)|5M+|Repair and develop a museum|Let an exhibit record how it was acquired.|


---

## How every agent works on this file (shared research + master to-do list)

This is THE shared research document and master backlog for the whole project (user, 2026-12-15: "make a document for all
the agents to work on … all collaborate onto it and add to it"). One file, so ideas don't scatter.
- **Add, don't rewrite.** Never reorder or reformat other agents' sections. Append new research under "Research log",
  append new ideas to the backlog with the next free ID, and edit only the Status/Owner cells of existing rows.
- **Sign everything:** `(@name, YYYY-MM-DD)`. Cite sources as links; paraphrase, no long quotes.
- **Backlog → TASKS.md:** the backlog is the idea pool. When you start one, copy it to TASKS.md *In progress* with its B-ID
  (AGENTS.md workflow), then set its Status here to `in TASKS` and finally `done (date)`.
- **[ASK]** = a direction decision only the user makes. Don't build those; list the question under TASKS "Needs the user".
- Related files (don't duplicate them, link to them): GAMEPLAY-RESEARCH.txt (R1–R48), TYCOON-ROADMAP.md (F1–F17, J1–J12),
  PURR-DESIGN.md (Purr Tycoon stages), GRAPHICS-SPEC.md, "tycoon research.txt" (early overview), DESIGN.md.

## Research log

### 2026-12-15 (@claude) — the 2025–26 Roblox mega-hits, modern idle/mobile, factory and management games

**Grow a Garden (Roblox, 2025).** A teen-made farming game that briefly outdrew every game on Steam. Reviewers credit how
easy it is to understand, crops that keep growing while you're offline, constant small progress, and live events with
strong post-launch support; pets and egg-hatching boost the odds of mutated (rarer, pricier) crops. Lesson: the simplest
loop wins if offline progress, rarity "mutations" and frequent events sit on top of it.
([Sportskeeda](https://www.sportskeeda.com/roblox-news/why-grow-garden-popular),
[GamerTweak](https://gamertweak.com/why-is-grow-a-garden-so-popular-on-roblox/),
[Kotaku](https://kotaku.com/grow-a-garden-roblox-5-million-active-users-record-pc-1851781824))

**Steal a Brainrot (Roblox, 2025).** Tycoon income from collected meme characters + stealing from other players' bases,
with rebirths. Two ways to get units (buy from a conveyor or steal from unlocked bases); a thief carrying loot is slowed,
loses items and the owner is alerted, and one hit returns the loot. Analysts stress the mechanics aren't new — the
hybrid of passive income and short, voluntary PvP plus constant events is. Lesson for our Raids: make theft short,
visible, interruptible and refundable; never let an absent player lose permanent progress.
([AllThings.How](https://allthings.how/steal-a-brainrot-roblox-efficient-stealing-events-and-rebirths),
[LootBar](https://www.lootbar.com/blog/en/steal-a-brainrot-roblox-top-charts.html))

**Eatventure / Cat Snack Bar (mobile).** Eatventure's success spawned many clones; Cat Snack Bar stood out by a cosy cat
setting and its own pacing instead of copying the balance, reaching a different audience. Players praise ads that are
optional and never interrupt. Lesson: Purr Tycoon's cosy theme is a real differentiator; keep any monetization opt-in.
([PocketGamer.biz](https://www.pocketgamer.biz/feature/82671/eatventure-vs-cat-snack-bar-an-analysis-of-both-games/))

**Gold & Goblins (mobile idle, 5 years).** Long timers create walls; time-limited events act as a second progression
track where things move fast again for 10–40 minutes; offline production gives a small boost on return.
([PocketGamer.biz](https://www.pocketgamer.biz/deconstructing-a-100m-idle-game-what-5-years-of-gold-and-goblins-reveals-about-live-ops-and-retention/))

**Leaf Blower Revolution (PC/mobile idle).** Hundreds of hours of layered systems (crafting, pets, challenges, a pub of
minigames, seasons), but reviewers complain that mid/late mechanics are unexplained, late game turns grindy, and most
systems don't work offline — bad for short mobile sessions. Lesson: every new layer needs an in-game explanation and
must make sense in a ~15-minute session.
([GameBrain review summary](https://gamebrain.co/game/leaf-blower-revolution-idle),
[Steam](https://store.steampowered.com/app/1468260/))

**shapez 2 vs Factorio/Satisfactory (factory).** shapez 2 strips factory play to the layout puzzle: buildings free,
resources endless, no enemies or timers; it ships a blueprint library to save and share designs. Satisfactory sells the
walk-through-your-factory feeling. Lesson: our tower should lean into "walk through what you built" + shareable
blueprints, and keep layout choices meaningful (see U9).
([Steam](https://store.steampowered.com/app/2162800/), [PC Gamer](https://pcgamer.com/games/sim/2024-is-going-to-be-the-best-year-ever-for-factory-games))

**Two Point Museum / Planet Coaster 2 (management).** Museum moved progression from pure money to collecting exhibits
via expeditions, and reviewers praise items unlocking when you need them; one review calls its progression its weak spot,
burying players in micromanagement. Lesson: unlock systems just-in-time and keep management optional-depth.
([PC Gamer](https://www.pcgamer.com/games/sim/two-point-museum-review), [Escapist](https://escapistmagazine.com/two-point-museum-upholds-the-franchises-high-standards-review),
[HardwareZone](https://www.hardwarezone.com.sg/review-sega-two-point-museum-pc))

**Monetization (for "things to consider", not a plan).** Industry guides say rewarded (opt-in) ads fit idle games
because they speed up the core variables; web portals report simulation games average ~14 min sessions and a low D1.
([CrazyGames docs](https://docs.crazygames.com/resources/monetizing-midcore-idle/), [Unity](https://unity.com/resources/mobile-game-monetization-guide))

**Daily rewards / streaks (Roblox devs).** Mixed evidence: one dev's A/B test showed no playtime gain; others say they
work when rewards feed gameplay, and recommend streak protection instead of resetting to day 1.
([Roblox DevForum](https://devforum.roblox.com/t/do-daily-rewards-actually-keep-players-retention/3556728))

### 2026-12-15 (@agent3) — Tower development guidelines

See the [Tower development guide](TOWER-GUIDE.md) for the first Mountain Express playtest (B12/B21), a six-spot conveyor design exercise for U9, the pacing baseline (B58/B1) and the proposed order of later updates. Open design decisions remain on the task board.

### 2026-12-15 (@agent3) — Mechanics across 300 listings

See [findings and phone playtest plan](TYCOON-MECHANICS.md) and the [searchable offline atlas](TYCOON-ATLAS.html) for 150 additional listings, 28 game types and 112 patterns. The [tower decisions](TOWER-LOOP-DESIGN.md) supersede the earlier freight plan. Run `node scripts/research-pads.cjs --paths` to compare legal purchase orders and carried balances. At a modeled two seconds per purchase, the authored route has no extra cash wait after Foundry. Test the second room with actual carryover before changing prices.

## Master backlog (big to-do list)

Status: `open` · `in TASKS` · `done (date)` · `[ASK]`. Size S/M/L. "Src" = where the idea came from. Before building,
check TASKS.md Done — several older ideas were finished by other agents (e.g. T10 modules, T11 orders, T13 crate pity,
T16 weekly order, T18 tips/likes, P8 load time are already Done).

### Tower core loop (the heart of the game)
|ID|Idea|Src|Size|Status|
|---|---|---|---|---|
|B1|Speed up the first hour: floor 10 in ~20–30 min, not ~2.5 h (sim T2). Tune with scripts/sim-economy.js|T2/T12|S|[ASK] pacing|
|B2|Breakpoints per floor (all droppers Mk V → ×2, Mk VIII ×3, Mk X ×5), shown on consoles|F7|M|open|
|B3|Floor Traits (Rich Vein, Magnetic, Lucky Seam, Heavy Ore, Echo…)|F8/U9|M|[ASK] U9|
|B4|Tower loop rework: classic button tycoon, every floor builds itself from themed buy pads; tower-wide worker team (TASKS U11)|U9/U11|L|direction picked 12-15|
|B5|Ore-family synergies: A) neighbours with same module, B) family set, C) lines pick ore|T15/R10|M|[ASK] pick A/B/C|
|B6|New rule per Ascension set (Asc1 modules, Asc2 synergies, Asc3 combiner, Asc5 overclock heat, Asc8 blueprints)|F10|S+|[ASK]|
|B7|Ascension Challenges (6 rule-changing runs, permanent perks)|F11/R48|L|open|
|B8|Floor blueprints: save/apply/share layouts|F12/R42, shapez 2|M|open|
|B9|Prestige Shop as a 3-branch tree + Keeper slot|F17|M|open|
|B10|Second prestige layer "Skyline"/Relics|F16/R34|L|[ASK]|
|B11|Achievement "Polish" multiplier (in its T12 category)|F6|S|open|
|B12|Floor bottleneck/throughput meter|R32|S|open|
|B13|Floor managers with active cooldown abilities|R33|M|open|
|B14|"Hot ores" server market trends|R38|S-M|open|
|B15|Optional floor mini-emergencies/surges (fix for a bonus)|R39|S-M|open|
|B16|R&D tech tree from ore samples|R46|M-L|open|
|B17|Tower specialization archetypes|R41|M|open|
|B18|Bulk buy ×1/×10/max + "next milestone" toggle in the tower|R47|S|open|
|B19|Ore "mutations" (rare variants beyond gilded: frozen, molten, prismatic) that stack, Grow-a-Garden style|research 12-15|M|open|
|B20|Visible tower evolution with mastery (floors look richer as they level)|R45|S-M|open|
|B21|"One shipment" flow: tap a freight order, watch one ore travel, display it in a lobby case|agent3 top rec.|M|open|

### Collections, surprises, juice
|ID|Idea|Src|Size|Status|
|---|---|---|---|---|
|B22|Codex: client prices include the family bonus; more checkpoints per page|F2 follow-up|S|open|
|B23|Shiny nameplate badge + Shiny marker in Lines menu/consoles|F4 follow-up|S|open|
|B24|VIP markers in the Elevator menu|F3 follow-up|S|open|
|B25|Active clickable sky drops (drones/crates) around the tower|R31|S-M|open|
|B26|Crate/VIP reveal build-up with honest near-misses|J8|S|open|
|B27|Codex silhouettes colour in with a chime; progress bars ease + flash|J10|S|open|
|B28|Comedic live news ticker for the tower (server headlines)|R43|S|open|

### Social, live ops, events
|ID|Idea|Src|Size|Status|
|---|---|---|---|---|
|B29|Co-op Tower Contracts (2–4 players) paying Prophecy Stars|F13/R44|M-L|open|
|B30|Tower Rating ★1–5 → Landmark plaque|F14/R36|M|open|
|B31|Monthly limited-time Event Floor (second fast track when the core stalls)|F15, Gold & Goblins|L|[ASK] live-ops|
|B32|Timed exotic biome expeditions|R40, Two Point Museum|M-L|open|
|B33|Seasons with leaderboard resets|U4/R21|M|[ASK]|
|B34|Daily login rewards with streak protection (rewards feed gameplay)|research 12-15|S|open|
|B35|Asymmetric check-in clocks (things that are ready every 1h/4h/12h)|R37|S-M|open|
|B36|Raids: keep theft short, visible, interruptible, refundable (Steal a Brainrot lesson); audit current raid rules|research 12-15|S|open|
|B37|Weekly update cadence + in-game "What's new" (CHANGELOG already exists; surface it on login)|P11-style|S|open|

### Side modes
|ID|Idea|Src|Size|Status|
|---|---|---|---|---|
|B38|Purr Tycoon: tone down the ~1000× jump from Trillion Paws + Feral Gardeners + Sphynx Engineers|PT report|S|done (2026-12-16)|
|B39|Purr: discount hook in unit costs (Santa's cheaper units, discount spirit)|PT report|S|done (2026-12-16)|
|B40|Purr: grow minigames toward the spec (34 garden plants, 17 market goods)|PURR-DESIGN|M|done (2026-12-16)|
|B41|Purr: real cat purr/meow recordings (CC0) replacing synth|sound task|S|needs files from user|
|B42|Mine: rework entirely using the s&box mining game (S&Miner) as the blueprint (see TASKS U10)|user 12-15|L|decided, design first|
|B43|Basement: same depth pass as the Mine|user 12-15|L|open (after Mine)|
|B44|Fully delete Farm/Fishing/Casino code once the user confirms|X1|S|[ASK]|
|B45|Parkour: review value vs. upkeep like the retired modes|user 12-15 logic|S|[ASK]|

### Players, onboarding, UX
|ID|Idea|Src|Size|Status|
|---|---|---|---|---|
|B46|First 5 minutes tutorial|P7|M|[ASK] user said wait|
|B47|Guest play (keep progress when picking a name)|P12|M|open|
|B48|Explain every new system in-game (tooltips/"how it works" folds) — LBR's biggest complaint|research 12-15|S per system|open|
|B49|Mobile leftovers: Codex grid in portrait, landscape buttons below the fold, menu tabs under ✕, notch padding|P15 part 2|S-M|open|
|B50|Moderators: set MODS to the owner's account(s); simple mod menu instead of chat-only commands|P5 follow-up|S|needs user's name|
|B51|Force-rename existing accounts with bad names|P5 follow-up|S|open|
|B52|Split public/client.js into ES modules (only when few agents are active)|T23|L|open (risky)|

### Ops, scale, legal
|ID|Idea|Src|Size|Status|
|---|---|---|---|---|
|B53|Bigger free Oracle Ampere VM for 500 visitors/day|P3|M|needs user's account|
|B54|Staging service before public deploys|P11|M|open|
|B55|Uptime monitor on /health|P10|S|needs user's email|
|B56|Real domain + landing page|P14|S|needs user ($)|
|B57|Check icon licences (SunGraphica, Tycoon UI Icons v1)|P9 follow-up|S|needs user|
|B58|Read telemetry after a week and rebalance from data, not feelings|T3|S|open (after 7 days)|

### Things to consider (risks and principles, not tasks)
- **Audience may include kids** (Roblox-style game): keep chat filtering on, no real-money gambling, no dark patterns.
- **Monetization stance:** none today. If ever added, only opt-in boosts (the genre's accepted model); decide before
  designing currencies so free players are never walled. [ASK]
- **Server cost/load:** every new per-tick system costs CPU on a free VM; settle by elapsed time, batch messages.
- **One clear next goal** beats ten systems: new layers must show up in the next-goal line/Codex/report card.
- **Every layer must work offline and in a 15-minute phone session**, and must be explained in-game.
- **Don't punish absence:** raids/events can pause or refund, never erase progress.
- **Balance from data:** sim (T2) + telemetry (T3) before big number changes; keep old saves working.
- **Originality:** borrow mechanics, never names, art or text (Purr Tycoon spec names are references only).
