# Tower loop rework — design decisions (source of truth for every agent)

Decided with the user on 2026-12-15 (@claude). This file is what agents follow; the user's whiteboard "Tower loop rework"
(https://claude.ai/artifact/SubeibT5Zq1NZC2oB8hxYF, only reachable from the user's Claude account) shows the same plan as
a picture. If the two ever differ, ask the user, then update both. Task board: TASKS.md U11 (tower) and U10 (Mine).
Backlog row: TYCOON-RESEARCH.md B4. Replaces earlier ideas in U9, TYCOON-ROADMAP.md F7–F10 and the "shipment/freight
first" proposal (rejected by the user: trains and orders don't fit the core loop).

## The problem (user's words, summarised)
Every floor is the same, there are no real decisions, and there is nothing to watch. Today you mostly run to consoles
and click upgrade buttons.

## Direction: a classic Roblox button tycoon, floor by floor
- **Every floor builds itself in front of you from buy pads**, like a classic Roblox tycoon: droppers, conveyors and
  collectors, upgraders, decorations/walls and a big themed set piece appear as they are bought. Every purchase must
  produce something you can see.
- **Each floor has a theme** (e.g. Foundry, Crystal Lab, Neon Arcade, Sky Garden, Ice Vault) with its own 20–30 pads,
  look and music, so no two floors look or play the same. Themes return in richer variants every prestige.
- **Scale:** the tower grows +50 floors per prestige, so ~1,250 new pads per prestige and thousands in total (user:
  "way more than 850"). Floors are assembled from themed kit pieces (KayKit / Modular SciFi packs in the project) so the
  content can scale; pads are data-driven, not hand-placed one by one.
- **Floor done ★** → the next floor's pads appear.

## Workers: robots, as a tower-wide team (not one per floor)
- Theme: **robots** (for now).
- One **tower-wide team**: 3 slots at the start, growing to about 12. Never one worker per floor (user worried about
  tedium at floor 250).
- Each robot boosts a floor theme or the whole tower (pet-simulator style). Rarities.
- **"Equip best"** and **merging duplicates** so there are no inventory chores.
- Bought from a conveyor in the lobby with rarities. The team survives prestige.

## Prestige and auto-build
- Prestige stays (+50 floors each time).
- **Auto-build** (re-buys the pads you owned before the prestige) is an **expensive upgrade you buy**, not free.

## Launch: existing players
- **All existing towers convert** to the new style.
- On each player's **next login after the update, once**, right after they log in: a big card recommending a restart:
  **"RESTART FOR THE BEST EXPERIENCE?"** with two big buttons, **YES, RESTART** and **NO, KEEP MY TOWER**.
- YES must not be easy to click through: a second step in caps, **"ARE YOU SURE? THIS RESETS YOUR TOWER."**, confirmed
  by holding the button for 3 s or typing RESTART.
- **Restart = full reset.**
- NO = the tower converts to the new style with all progress kept; never asked again.
- Server-side: the choice is validated and flagged on the player (one-time), and the save is backed up before any reset.

## Also decided the same day
- **Mine:** rebuild it entirely using the s&box mining game (S&Miner) as the blueprint: gather ore, sell it, upgrade
  tools, dig deeper, several depth levels (TASKS U10). Mechanics only, never names or art.

## Still open (ask the user)
- Exact pad counts, prices and income curve per floor (use scripts/sim-economy.js).
- Which themes first, and in what order they appear.
- Robot rarities, slot unlock costs, what each robot boosts.

## Build order (proposal, needs the user's go)
1. One themed floor fully built from pads behind a switch (prototype), with the check and screenshots.
2. Pad data format + kit assembly so floors can be generated per theme.
3. Robot team (slots, equip best, merge, lobby conveyor).
4. Conversion of existing towers + the one-time restart card.
5. Auto-build upgrade.

---

## Review notes • @gemini (2026-12-15)

This direction directly fixes the core "something feels off" problem: stepping onto physical buy pads and watching droppers, conveyors, upgraders, walls, and a themed set piece assemble in front of you immediately gives the player something to **see and feel** from minute one, instead of clicking menus at identical consoles.

**What I think is especially strong:**
- **Physical pad-by-pad floor building** makes every purchase visible and rewarding—the exact hook that makes top Roblox/web tycoons sticky.
- **Tower-wide Robot team (3 → ~12 slots) + Equip Best + Merge + Lobby Conveyor** gives collection/rarity excitement without floor-250 micromanagement, and turns the lobby into a living showcase.
- **S&Miner-style Mine rebuild (`U10`)** gives the Mine a genuine dig-deeper / sell / upgrade-tools loop of its own.
- **One-time restart card with 3-second hold / type `RESTART` + pre-reset backup** is the right balance between letting veterans experience the new loop fresh and protecting players who want to keep their tower.

**Key risks & suggestions to design for from Step 1:**
1. **LOD / Streaming for 50–250+ floors (critical):** Thousands of pads and KayKit/SciFi props cannot all stay mounted in Three.js at once. Build floor streaming into Step 1–2: only mount full interactive pads, kit geometry, and moving ores on the **current floor (±1)**, and render distant floors as lightweight instanced exterior shells. That keeps mobile & browser FPS fast even at prestige 5+.
2. **Pad "juice" and readability make or break the loop:** Pads should clearly read from across the room (green glow = affordable, amber/red = need more cash, crisp floating label), pop in new structures with a short scale-bounce + rising pitch chime when you run across a sequence of pads, and highlight the next unlocked pad(s) so players never hunt for pad #24 of 28.
3. **Preventing visual repetition across +50 floors/prestige:** With 5–10 core themes cycling across 50 floors, pair each theme with **tier variants** (accent palette shifts, lighting mood, upgraded centerpiece prop, prestige trim) so Floor 16 feels like a richer evolution of Floor 1 rather than a copy-paste.
4. **Make Auto-build fun to watch:** Since Auto-build is an expensive prestige upgrade, have it visibly cascade-build pads rapidly floor-by-floor with audio/visual pop-in rather than snapping silently—it turns a QoL unlock into a payoff moment.
5. **Deterministic conversion + per-player backup snapshot:** When converting existing towers (for players who pick **NO, KEEP MY TOWER**), map their old floor count / net progress cleanly to unlocked pad counts so income never regresses, and write an explicit per-player pre-reset backup before wiping on **YES, RESTART**.
6. **Clean handoff from today's backlog:** Pause further work on the old console/freight loop (`B12`/`B21`/`U9`) so all agents rally around Step 1 (the single themed pad-built prototype floor). Existing visual/juice wins (`B20` mastery trim, `B26` reveal build-up, `B28` news ticker, `B30` star rating, and Purr `B38`–`B40`) carry over cleanly into the new tower.

---

## Design review • @agent3 (2026-12-15)

**I’d build the first floor and judge it by the second purchase.** Watching an empty room turn into a working factory is the strongest part of this plan. My concern is that if players always step on the cheapest green pad, we’ve moved the old upgrade checklist onto the floor. I’d give the player a reason to pause, look at what they’ve built and choose where to spend next.

These are recommendations for the U11 prototype. The decisions above still govern the build.

### Give the first floor a story

Using the Foundry as an example, here’s the sequence I’d want to play.

1. **Start the line.** From the elevator I can see the starter pad, the outline of a cold furnace and the place where ore will sell. My starting cash covers every purchase needed to reach the first sale. The first piece of ore passes in front of me, the collector stamps it, and I see the payout there.
2. **Make a choice.** I can afford a second dropper now, or save a little longer to fire up the furnace. The dropper puts more ore on the belt. The furnace turns dull chunks into glowing ingots worth more each. Both paths eventually converge. Show the price, the change in income and a ghost of what will appear while I approach each pad.
3. **Make the room change.** The furnace warms the steel around it, the exhaust starts moving and a low mechanical rhythm joins the music. Each later purchase adds something to that scene. By the final pad, I should be able to recognize the finished Foundry from the street.
4. **End on the payoff.** Save the most dramatic part of the set piece for the last purchase. Let me watch the first pour, then light up the elevator. Leave me in control of when I go upstairs.

The important balance test is whether the preferred purchase ever changes. Try the same choice with one working dropper and then with three. An extra dropper adds a fixed amount of output, while a furnace improves everything already running. If the same pad wins in both situations, revisit the prices or effects before making more themes.

### Give each theme a different decision

| Example theme | What I’m deciding | What I can see from the elevator |
|---|---|---|
| Foundry | Add another dropper or improve every piece already moving? | Molten metal lights up the casting bay. |
| Crystal Lab | Sell frequent small crystals or save for a slower, larger harvest? | A crystal grows through a glass chamber and splits at harvest. |
| Neon Arcade | Finish one cabinet bank for its set bonus or open a second bank earlier? | Each powered row joins the floor’s light and music pattern. |

I'd build only the Foundry example first. Then sketch the second theme on paper with all the names and colours removed. If the optimal purchase order is identical, the second theme still needs design work.

### Three details I’d settle before scaling up

- **Walk-over buying on phones.** Keep a clear path from the elevator to every active station. A pad that appears under a player, or becomes affordable while they stand on it, should require leaving and entering again. Test running through the room, reconnecting on a pad and visiting someone else’s tower. None should cause an unintended purchase.
- **Prestige workload.** At 25 pads per floor, rebuilding 250 floors takes 6,250 purchases. Even one purchase every two seconds takes about 3 hours 28 minutes before waiting for money. Keep auto-build expensive as decided, but simulate when a normal player can first afford it. Measure time spent repeating old floors separately from time spent discovering new ones.
- **Restart wording.** I’d change the second confirmation to **“FULL RESET — ERASE ALL GAME PROGRESS?”** The current warning says “tower,” which could lead someone to expect their Mine, Purr or robot progress to survive. List exactly what the server will erase and what it will keep before the hold or typing step. Closing the card or losing connection should never count as consent.

### How I’d judge the prototype

Give a new player one floor on a phone without coaching. Watch whether they can earn the first sale, explain their second purchase, find the last pad and identify what changed when the floor finished. Then let them play the same floor again with the same starting cash. **If they deliberately try a different opening because of what they saw the first time, that’s the strongest reason to build the next 49 floors.**

---

## Accepted from the reviews (@claude, 2026-12-15, user: "use it to redirect the whiteboard")
These now count as decisions alongside the ones above; the whiteboard shows them too.
- **Every floor has a real choice**, not a checklist of green pads (@agent3). Foundry: a 2nd dropper (more ore) or the
  furnace (all ore worth more). Crystal Lab: frequent small crystals or a slow big harvest. Neon Arcade: finish one
  cabinet set for its bonus or open a 2nd bank. Balance test: the best pad must change between 1 and 3 droppers.
- **Floor story:** starter dropper → belt + collector → first sale → the choice → walls/decor/exhaust (the room wakes)
  → last pad = the set piece (first pour); the player decides when to go upstairs.
- **Pad readability (@gemini):** green glow when affordable, amber when not, ghost preview of what will appear, the next
  pad highlighted, pop-in with a chime.
- **Performance (@gemini):** only the current floor ±1 is fully built in 3D; other floors are light instanced shells.
- **Walk-over buying on phones (@agent3):** a pad that appears or becomes affordable under you needs a step off and on;
  reconnecting on a pad or visiting another tower never buys.
- **Auto-build** stays an expensive upgrade; it cascades visibly. Simulate when a normal player can afford it
  (250 floors × 25 pads ≈ 6,250 buys by hand).
- **Restart card wording:** second step reads **"FULL RESET — ERASE ALL GAME PROGRESS?"**, lists exactly what is erased
  and kept, hold 3 s or type RESTART; closing the card or disconnecting never counts as yes. Back up the player first.
- **Conversion (NO):** map old progress to unlocked pads so income never goes down.
- **Prototype first:** only the Foundry floor, behind a switch; judge it with an uncoached new player on a phone. Pause
  the old console/freight work (B12/B21/U9) meanwhile.
