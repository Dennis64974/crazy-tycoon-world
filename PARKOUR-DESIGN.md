# 🏃 Parkour (side mode) — design

User request (2026-11-27): "we should do a whole parkour gamemode" → all three shapes (worlds of levels, endless tower,
time trials), fully fleshed out; Sky Climb in the hub stays separate; rewards: tower sales bonus, movement upgrades,
cosmetics + leaderboard, own currency + shop, "the same do up as everything else" (key, toolbar button, HUD chip,
leaderboard tab, info column, changelog, achievements, Great Works points, playtime bucket, music).

Files: `shared/parkour.js` (rules + course generator, global `PKR`), `parkour-server.js` (makeParkour: save, runs,
validation, rewards, shop), `public/parkour.js` (createParkourMode: 3D, physics, camera, HUD, menu).

## Places
- **The Parkour Park hub** (key 8 / toolbar 🏃): a plaza with practice pieces and three portal arches: 🗺️ Worlds,
  ⏱️ Time Trials, 🗼 Endless Spire. Walking into a portal (or menu I) opens the 🏃 menu on that tab.
- **Worlds**: 5 worlds x 8 levels (40). Level 8 of each world is a long Gauntlet. Levels unlock in order; a world
  unlocks when the last level of the one before is beaten.
  1 🏙️ Rooftop Run · 2 🏭 Rust Works · 3 ❄️ Frostpeak · 4 🌋 Ember Spires · 5 🌌 Starlight Rift (lower gravity).
- **Time Trials**: one long course per world (unlocks with that world's Gauntlet). 🥉 / 🥈 / 🥇 medal times, top-10 board.
- **Endless Spire**: a course that never ends and keeps rising; the theme changes as you climb; 3 hearts; score = best height.

## Stars (3 per level, 120 total)
⭐ finish · ⭐ beat the star time · ⭐ collect all 3 💎 gems (collected once, kept forever).

## Moves (unlocked by beating levels, used by the worlds after)
Jump, sprint (Shift), coyote time, step-up · 🦘 Double Jump (beat 1-4) · 🧱 Wall Jump + wall slide (1-8) ·
💨 Dash, breaks 🧊 glass walls (2-8) · 🪂 Glide, hold Space while falling (3-8) · 🪝 Grapple to glowing anchors (4-8).
Levels only use moves you can have by then, so every course is beatable when you reach it.

## Course pieces
gaps, stairs, zigzag, pillars, moving platforms, crumbling bridges, sweepers (moving hazards), conveyors, ice, bounce pads,
phase blocks, fire jets, high steps (double jump), wall-jump shafts, glass walls (dash), glide gorges, grapple climbs,
turns, checkpoints. Falling far or touching a hazard sends you back to the last checkpoint (Endless: costs a heart).

## 🪙 Run Coins (currency)
Coins in every course (kept when you finish; Endless keeps them when the run ends) + finish bonus + first-clear bonus +
new-star and new-medal bonuses + Endless height. Spent in the 🏃 Shop:
- Upgrades: Sprint Shoes (speed), Spring Soles (jump), Quick Dash (cooldown), Wing Suit (glide), Air Control,
  Coin Magnet, Long Line (grapple range), Extra Heart (Endless).
- Cosmetics (never in crates): trails, sneakers, jump jets, capes, glider wings, an aura, a hoodie. Some need stars.

## Tower bonus (Runner Mastery, in sideMult)
+0.5% tower sales per star (120 stars: +60%) + 0.4% per trial medal tier (bronze 1, silver 2, gold 3) +
Endless: 15% x log10(1 + best m / 50).

## Server checks (client is untrusted)
A run starts on the server (`pkrStart`); the finish (`pkrFinish`) must come after the course's minimum time and no
sooner than the real time since the start; coin and gem indices must exist and be unique; Endless height must fit the
generated course (segment reached) and the real time.
