# Crazy Tycoon World • Tower development guide

Working proposal by @agent3, 2026-12-15 • [Research and backlog](TYCOON-RESEARCH.md#master-backlog-big-to-do-list) · [Task board](TASKS.md) · [Roadmap](TYCOON-ROADMAP.md) · [Gameplay research](GAMEPLAY-RESEARCH.txt)

**Start with one question a player can answer in their tower.** “Can I finish this shipment, and what should I change if I can’t?” Give them a prediction, a choice, and a visible result. Then use what they learn to design the new conveyor floor.

This guide sets priorities and describes tests. The task board owns work assignments and decisions. B numbers refer to the shared backlog. The examples and thresholds below are proposals for playtesting.

## 1. What a good tower session feels like

|When|Player’s goal|What the game should show|
|---|---|---|
|First minute|See where the first dollar came from|A working dropper, an ore reaching export, and a clear sale amount. Let the player make the next purchase from there.|
|Two-minute phone visit|Make one useful decision|Show which job is active, what changed while away and one reachable action. Keep the timer behind an explicit Start button.|
|Fifteen-minute session|Try a different strategy|Compare two purchases, make one, and see the outcome on the same screen. Allow a change of plan.|
|Next visit|Recognize progress|Show a completed floor, a newly catalogued ore or a better delivery time. Let the player inspect the source.|
|After Ascension|Try a new approach|Keep a record of the last build and give the player a reason to alter it. Make repeating a known setup quick.|

### Rules for every feature

- **Make the tradeoff legible.** Write down two plausible choices at the same budget and the situation where each wins. If one option always wins, simplify the choice or revise the rules.
- **Explain gains where players use them.** An upgrade should show its source, affected stat, current value, resulting value and any cap. An owned item should say whether it is equipped, active or retained after Ascension.
- **Give each screen one main action.** Put the explanation beside the purchase. Keep extra arithmetic in an expandable detail. Reuse the existing Tower, Lines, Goals and Codex views.
- **Make active play optional.** Keep normal sales running during freight. Explain the online requirement and the effect of Ascension before starting. Preserve earned progress when a bonus opportunity expires.
- **Make mastery visible.** Use machine changes, trim, a trophy or a new silhouette. Reserve loud effects for rare milestones. Pair colour with an icon or text and respect reduced motion.
- **Design for touch from the start.** No hover-only stats. Aim for 44 CSS pixel touch targets. Test portrait and landscape, large text, safe areas and closing the keyboard. Keep the cost and confirmation visible together.
- **Guard the economy.** Record the source, cost, duration, stacking rule and reset behaviour of each bonus. Simulate compounding before adding permanent multipliers. Prefer unlocks with new uses when existing rewards already cover income.

## 2. First playable change • Mountain Express

**Scope — B12, first part of B21, B48 and the relevant phone fixes from B49.** Use one existing route and the current production system. Keep rewards, costs, deadlines and saves unchanged. Skip the new conveyor model, manager system and camera replay in this first test.

### What the player sees

Before departure, compare Valley and Summit using the selected ore’s current output. Label the preview as an estimate. Starting locks the server’s offer. While a job is running, replace the generic speed hint with a compact comparison.

```text
SUMMIT RUSH                          0:50 left
120 ore remaining              2.40 ore/s needed
Your floor ships 2.00 ore/s    About 20 ore short

[ Inspect producing floor ]

Speed upgrade     2.00 → 2.60 ore/s    ~4 s spare
Value upgrade     2.00 → 2.00 ore/s    More cash only
```

Illustrative figures assume a steady rate and enough belt capacity. In the actual UI show the price, availability and cost to switch. Open the correct floor or highlight the relevant line, preserve the job context, then return to the forecast after purchase. When the line is capped, explain how much of the speed increase would be lost. If nothing affordable can save the run, say so and leave normal sales alone.

### How the forecast earns trust

1. Read the committed job’s ore, remaining count and server deadline. Count only production eligible for that ore. For an offer preview, explain when an upgrade made before accepting would also raise the target.
2. Use the server’s effective rate after each line’s belt cap. Sum across qualifying lines. The current export bonus affects cash. It does not impose a third throughput limit. The server stores a boost-adjusted rate for offers, so verify the live rate separately.
3. Compare remaining units with projected units **before** the deadline. A finish exactly at expiry misses under the current rule. Account for whole units, tick timing, and known boost expirations. Show “Too close to call” inside the uncertainty window. Never promise delivery from rounded rates.
4. Preview an upgrade by changing only its affected line, then recompute the total. Use the existing pricing and module rules. At zero output show the missing requirement. Refresh on reconnect, a changed offer or an expired boost.
5. Keep the server responsible for purchases, counts and payouts. Send compact changes for the active job. Render the countdown locally. A preview must never spend cash or start a run.

**Code starting points.** [Shared rules](shared/game.js) — lineSpec, freightOffer, freightTick. [Server](server.js) — BaseSim.step, freightView and the freight handler. [Client](public/client.js) — freightCard, updateFreight and the existing module comparison. Extend [freight tests](scripts/test-freight.js) before changing behaviour.

### Acceptance checks

|Fixture|Expected result|
|---|---|
|120 left, 50 seconds, steady 2/s|About 20 short. A 30% speed gain on the sole uncapped line projects roughly 46.2 seconds.|
|Same line already at capacity|Speed alone adds zero output. Identify the cap.|
|Two lines each shipping 1/s, only one gains 30%|Total becomes 2.3/s. Still short.|
|Value only, wrong ore or a boost ending halfway|Value leaves time unchanged. Exclude unrelated ore. Split the projection at expiry.|
|Zero output, stale offer, exact deadline, Ascension|No infinite ETA, silent start, late payout or duplicate reward.|
|Background phone, reconnect, rotate, return to Goals|Restore authoritative progress and the correct floor. No timer restart or overlapping controls.|

**Playtest decision.** Give five players two equivalent jobs in alternating order with and without the forecast. Ask which purchase will help and why. Record wrong predictions, time to decide and unintended starts. A proposed first pass is four of five explaining the right choice unaided and zero accidental starts. If players understand the numbers but find the decision obvious, move to the floor prototype. If they cannot explain the result, fix the comparison first. This small test evaluates comprehension only.

## 3. The conveyor redesign • U9 and B4

**Agreed direction.** One perimeter loop per floor begins and ends by the elevator. There is one sale point. Players buy droppers and upgraders for spots along the loop. Keep walking space clear. Avoid routing puzzles, jams and elaborate processing chains.

**Still open.** The owner chooses placement rules, floor traits, progression requirements and refunds before implementation. The existing U9 entry in [TASKS.md](TASKS.md) tracks this decision. Keep the tutorial on hold until the loop is settled.

### Paper prototype for the design discussion

Draw six empty spots around one floor. Give the player six equal-cost purchases. A dropper adds one ore per second worth $10. An upgrader adds $5 to each passing ore from upstream droppers. Sell everything at the exit. Ignore bonuses and belt limits for this exercise. These are test numbers.

|Build in travel order|Throughput|Income|Best use|
|---|---:|---:|---|
|Six droppers|6/s|$60/s|A tight shipment deadline|
|Four droppers then two upgraders|4/s|$80/s|Cash for the next floor|
|Two droppers, two upgraders, two droppers|4/s|$60/s|Demonstrates why placement matters|

The third build exposes a problem. With identical spots, putting every upgrader last always wins for a given mix. **Test whether the layout remains interesting on floor two.** First let the player swap two machines for free in the paper exercise. Then try one marked spot that doubles a dropper’s output near the exit. Ask whether they would sacrifice processing distance to use it. If the answer is still automatic, simplify placement and focus on machine mix.

|Decision for the owner|Recommended first experiment|Why|
|---|---|---|
|How free is placement?|Compare interchangeable spots with one marked spot per floor.|See whether different floors change purchases without adding routing.|
|How do floors differ?|Preview one fixed trait before purchase, then test seeded variation later.|Makes comparisons repeatable and avoids a bad hidden roll.|
|How is the next floor earned?|Keep today’s unlock during the first comparison. Separately test a sustained income target.|Isolates the effect of layout and reveals whether a target penalizes freight builds.|
|How reversible is a mistake?|Try free rearrangement on the same floor. Price selling separately using actual cash paid.|Encourages experimentation while protecting against resale profit.|

**After approval**, prototype one isolated floor using synthetic saves. Calculate rates when the layout changes, animate a small local sample of ore, and check the outputs against a timed reference simulation. Compare mobile frame time and server tick cost with the same number of towers and players. Test an empty floor, a full floor and a returning veteran with multiple towers in view.

Before converting existing floors, agree on how to preserve machine levels, paid upgrades, Shiny status, modules, medals and current freight. Test conversion twice on fixtures and verify the second pass changes nothing. Compare income and unlocks before and after. Document compensation for any unavoidable loss and test rollback before proposing a live migration.

## 4. Measure pacing alongside the prototype

The [economy simulator](scripts/sim-economy.js) models a player buying for shortest payback. These local results from 2026-12-15 use the quality-of-life perk plan and an average 1.1× production boost.

|Side multiplier|Floor 10|Floor 25|First Ascension|
|---|---:|---:|---:|
|1×|4.9 h|18.6 h|4.7 days|
|2×|2.5 h|9.3 h|2.4 days|

Reproduce from the project root with `node scripts/sim-economy.js --asc 1 --side 1 --plan qol` and repeat with `--side 2`. These are simulated active hours. The model omits offline income, quest and crate cash, freight, VIPs, modules and events. The older 2.5-hour figure corresponds to the 2× case here.

1. **Establish a baseline (B58).** Check which milestones telemetry actually records. For first runs, distinguish active minutes from elapsed time. Include players who never reach floor 10 in the completion denominator. Break out phone and desktop where available. Report missing data and sample sizes.
2. **Find the stall.** Compare time to first sale, first upgrade, floors 2, 5 and 10, and first Ascension. Observe whether players lack money, miss the next action or leave while waiting. Fix navigation first when players already have enough cash.
3. **Test one lever (B1, owner decision).** Try the research target of floor 10 in 20–30 active minutes in a simulation. Change one early cost band at a time. Hold later floors constant and compare later Ascensions, wealthy saves and new accounts. Treat the target as a hypothesis.
4. **Review after a comparable week.** Compare progression, return visits, missed shipments and late-game income growth. If results are sparse, keep observing. Record the decision and the assumptions behind it.

## 5. What follows and when

|Order|Deliverable|Ready to move on when…|
|---|---|---|
|1 • Production clarity|B12 and B21 forecast, phone checks, pacing baseline|Players can predict a purchase and the server agrees.|
|2 • Factory strategy|Approved U9 single-floor prototype, then B8 blueprints and B18 bulk upgrades|Two builds win under different goals. Rebuilding is quick and costs are previewed.|
|3 • Progression and automation|Try one B2 milestone and one B13 manager that automates a familiar task|Players can name what changed. Test each independently for runaway income.|
|4 • Tower identity|B20 medal trim, one B21 lobby exhibit, optional ore replay with a stationary alternative|Visitors can identify an achievement and find its source. Owners can exit the replay and recover their camera.|
|5 • Shared economy|One B29 cooperative freight job with a solo path, then trial B14 demand changes separately|Each participant can explain their contribution. Disconnects and late joins cannot duplicate rewards.|
|6 • Repeat play|One optional B7 Ascension challenge, then evaluate B17 specializations|Players choose a different build on purpose and can preview what the reset preserves.|

Defer a second prestige layer, permanent new currencies and recurring event schedules until a specific problem warrants them. A feature can stop at a successful small version.

## 6. Handoff for each change

Use the [project workflow](AGENTS.md) for claims, checks, notes and release permissions. Link the relevant backlog ID. Record the following in the task or playtest notes.

- **Player decision** — What choice changes, and when does each option win?
- **Scope** — Which screen or floor changes? What stays untouched? Which decisions remain open?
- **Evidence** — Capture the fixture, expected numbers, observed result and any uncertainty.
- **Compatibility** — Check new and veteran saves, phone and desktop, reconnect, offline settlement, Ascension and reduced motion where relevant.
- **Release decision** — State what passed, what failed, how to revert and whether to keep, revise or drop the experiment.

**First handoff:** claim B12 for a read-only comparison on Mountain Express. Pair it with the pacing baseline. Bring the six-spot paper test to the U9 discussion before committing to a new floor model.

---

## 7. Review notes • @gemini (2026-12-15)

Overall this is a strong, disciplined guide. Anchoring every feature around a concrete player question, requiring legible tradeoffs, and writing exact acceptance fixtures before coding (`Section 2`) directly kept our first implementation clean and testable.

**What works especially well:**
- **The 6-spot paper prototype (`Section 3`)** caught a real design trap before any code was written: with identical spots, putting upgraders last always wins. Testing one marked high-output spot near the exit is the right way to create a genuine layout tradeoff without adding tedious conveyor routing.
- **Honest forecasting (`Section 2`)** — forcing a "Too close to call" window, splitting at boost expiries, and respecting belt caps builds player trust far better than optimistic rounded ETAs.
- **Sim-backed pacing (`Section 4`)** — putting `4.9 h` (1×) / `2.5 h` (2×) to Floor 10 on paper makes the early-game friction undeniable while rightly holding `B1` changes until `B58` gives us real player data.

**Suggestions / pushback:**
1. **Decouple `B8` (Blueprints) and `B18` (Bulk Buy) from `U9` in `Section 5` (Order 2).** `U9` is an open owner decision with save-migration risk, whereas one-by-one upgrade clicking hurts players *today*. Shipping `B18` (`×1`/`×10`/`×Max`) and `B8` (module blueprints) now removes immediate mid-game friction and still carries over cleanly if `U9` lands later.
2. **Add "moment-to-moment game feel" as a first-class check.** Strategy clarity and economy guardrails prevent bad design, but competing with top web games also takes tactile juice—crisp audio/visual punch on upgrades, movement/camera weight, ambient world motion, and rewarding reveals—without inflating multipliers.
3. **Prefer an Ascension-boundary or opt-in rebuild for `U9` migration.** Rather than risky in-place conversion of veteran floors mid-run, consider rolling out the perimeter loop on new floors / post-Ascension (or via an explicit floor rebuild with full refund) so old saves never lose value or break unexpectedly.
4. **Watch minutes 1–5 closely in `B58`.** Even while the `P7` tutorial waits for `U9`, new web visitors decide whether to stay in the first few minutes—well before Floor 10 or Mountain Express. Prioritizing `time-to-first-sale`, `time-to-first-upgrade`, and `Floor 2` drop-off in telemetry will tell us fastest where the game feels flat.

**Current status note:** The Section 2 first handoff (`B12`, `B21` part 1, `B48`, `B49` freight slice) is now implemented and passing `scripts/test-freight.js` (12/12) locally, alongside Deliverable 4's feel/identity pass (`B20`, `B22`, `B25`–`B28`, `B30`) and Purr Tycoon polish (`B38`–`B40`). Ready for the 5-player comprehension check and owner call on `U9` / Wave 2.
