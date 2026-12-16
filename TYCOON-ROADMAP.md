# Tycoon roadmap (research 2026-12-14, @claude)

User goal: "the best tower tycoon anyone has ever seen — deep progression, meaningful things to do, lots of dopamine hits."
Built from a study of Roblox tycoons (Miner's Haven, Retail/Restaurant Tycoon 2, Pet Simulator 99), idle tycoons (AdVenture
Capitalist, Idle Miner, Egg Inc), deep incrementals (Cookie Clicker, Antimatter Dimensions, Melvor, Kittens Game) and tower
games (Tiny Tower, SimTower, Project Highrise). Builds on GAMEPLAY-RESEARCH.txt (R1…); F-numbers are tasks in TASKS.md.
Rule: deepen the TOWER core loop; no new side modes.

## Principles (P) successful tycoons share
- P1 A goal is always visible on 3 horizons (now / this session / this month).
- P2 Milestone breakpoints (AdCap x2 at 25/50 owned) change which purchase is best.
- P3 Prestige payout grows with how far the run got, and is shown live ("Ascend now: +X").
- P4 Each prestige layer adds new RULES, not just bigger numbers (Antimatter Dimensions, Kittens challenges).
- P5 Meaningful build choices (Realm Grinder factions, Miner's Haven layouts, Tiny Tower dream jobs). Project Highrise failed here.
- P6 Collections that feed power back (Cookie Clicker milk, AdCap achievements, pet rarity tiers).
- P7 Per-item mastery with checkpoints (Melvor mastery pool 10/25/50/95%).
- P8 Rare surprises with build-up (golden cookie, Tiny Tower VIPs, Miner's Haven Shiny ~1/717, 3 s egg reveal).
- P9 Active play is rewarded, idle never punished.
- P10 Juice in proportion to value; common = simple, rare = big.
- P11 Appointment events + steady update cadence (Egg Inc contracts, event worlds, weekly updates).
- P12 Other players are useful, status is visible (co-op contracts, huge pets).
- P13 Show the maths (stats, breakdowns).
- P14 Rewards frequent early then scarcer; every zone reachable in 1-2 sessions.
- P15 Automation is earned.

Weakest pillars today: P5 (build choice), P2 (no breakpoints), P3 (fixed Ascension payout), P6/P7 in the tower (no ore collection
or tower mastery), P8 inside your own tower.

## Wave 1 — quick, high impact
- F1 Live Ascension payout + run-scaled bonus Stars. bonus = floor(2*log10(runEarned/setStartCost)), cap +50% of base;
  +1 per 10 medals this run. Shown in the Tower panel/HUD. · shared ascendStars, server ascend, client · S-M
- F2 Ore Codex: every ore + gilded variant, silhouettes for unknown; 5 mastery stars per ore (1e3/1e5/1e7/1e9/1e11 shipped);
  family at ★3 for all 5 grades = +2% value for that family; checkpoints 10/25/50/95% pay keys, a Star, a mythic piece.
  Survives Ascension. · shared, server sell stats, client modal · M
- F3 Tower VIPs (folds into T14): every 4-7 min online a VIP steps out of the elevator on a built floor; walk up + E.
  Big Spender 90 s of floor income · Prospector x5 gilded 60 s · Inspector 1 free upgrade · Locksmith 15% common key.
  Up to 3 wait in the lobby. · server World systems, client (life.js NPCs), sfx · S-M
- F4 Shiny machines: 1/400 per dropper buy/upgrade, rainbow band + sparkle, +25% rate; gone on Ascension; "Shinies found"
  track + nameplate badge; world chat shout. · shared, server, client · S
- F5 Run report card + personal bests on Ascension (run time, cash, medals, Stars, time to floor 10/25/50 vs last run, "PB!").
  · server p.runBest, client · S
- F6 Achievement "Polish": +0.2% ore value per achievement tier, in its own additive category. Needs T12. · S

## Wave 2 — core-loop depth (after the U9 decision)
- F7 Breakpoints per floor: all droppers Mk V -> x2 speed, Mk VIII x3, Mk X x5; upgraders Lv3/Lv5 floor-wide +0.25x.
  Consoles show "2/10 at Mk V -> x2". · M
- F8 Floor Traits (seeded per floor: Rich Vein, Magnetic, Express Shaft, Lucky Seam, Heavy Ore, Echo…). [ASK, part of U9] · M
- F9 Line modules (T10) from Ascension 1; best module differs per trait. · M
- F10 New rule per set: Asc1 modules, Asc2 synergies, Asc3 combiner, Asc5 overclock heat, Asc8 blueprints. [ASK] · S gating
- F11 Ascension Challenges (6, from Asc 2; goal floor 25; unique permanent perk each, 3 levels). · L
- F12 Blueprints: save 3 floor plans, re-apply after Ascension. · M

## Wave 3 — long-term and social
- F13 Tower Contracts with Prophecy Stars (2/week, 48 h, solo or co-op up to 4, +5% value each). Needs T11/T16. · M-L
- F14 Tower Rating ★1-5 -> Landmark (medals, Codex %, cosmetics, Ascensions) with cosmetics, map marker, Capital plaque. · M
- F15 Monthly limited-time Event Floor (15-floor mini-climb, 4-6 h). [ASK live-ops] · L
- F16 Second prestige layer "Skyline" from Asc 10. [ASK big direction change] · L
- F17 Prestige Shop as a 3-branch tree + "Keeper" slot (one floor survives Ascension). · M

Order: T2 numbers -> F1, F3, F4, F5, F2 -> F7, then U9/F8/F9 -> F11, F12, F17 -> F13, F14 -> F15, F16 only with the user's OK.

## Juice checklist (J)
- J1 Sale popups by value tier (T7 started). J2 Cash counter rolls up (eased), gold pulse on big gains.
- J3 Ka-ching pitch ladder: +1 semitone per sale within 1.5 s, reset after a pause, cap 1 octave.
- J4 Affordable shimmer once when a console/button becomes affordable (never constant).
- J5 Floor built: light sweep up the glass, lights flicker on, rising chord; every 10th floor a roof beacon + world chat.
- J6 Medal earned: gem flies to its wall slot; Diamond gets the stinger.
- J7 Ascension ceremony (T22): 3 s pull-back, sky beam visible to others, then the F5 report card.
- J8 Crate/VIP reveals: 2-3 s build-up, honest near-misses.
- J9 Breakpoint pop (F7). J10 Progress bars ease + flash; Codex silhouettes colour in with a chime.
- J11 Restraint: common events stay quiet; respect MAX_SAME. J12 Offline return: coins pour into the vault.

Sources: gamedeveloper.com (math of idle games III; recipe behind Cookie Clicker), blog.kongregate.com (math of idle games),
gameanalytics.com (Kolibri lessons; juice; idle engagement), mobilefreetoplay.com (GDC 2019 Idle Miner), egg-inc wiki
(contracts), pocketgamer.biz (Egg Inc; Gold & Goblins), cookieclicker.wiki.gg (prestige), wiki.melvoridle.com (mastery pool),
wikipedia (Tiny Tower, SimTower), gamewatcher.com (Project Highrise review), rowatcher.com (simulator blueprint; Pet Simulator;
top-100 Roblox analysis).
