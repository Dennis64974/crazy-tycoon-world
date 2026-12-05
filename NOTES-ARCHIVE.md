# Work notes: older log (moved out of NOTES.md on 2026-11-12)

Newest first, like NOTES.md. Read only when you need the history of a system.

### 2026-11-11: ☁️ Sky Isles 2.0 (deployed 2026-11-11; server + client)
- Pet levels: equipped pets gain XP per break (1 / chest 3 / vault 10 / mega 25), petLvXp = 8 * lv^1.6, +4% power per level, max 30.
- Shiny pets: 1/200 on any hatch, x1.5 power, sparkles, own Index entries (k:s), never auto-deleted, fuse only with shinies.
- Enchants (G.ISLE_ENCH): one per pet, rolled with Gems (enchCost doubles per isle, x(1+tier)), tiers I-V (50/28/14/6/2%).
  Strength (that pet), and team-wide Coin Hoarder, Gem Finder, Lucky, Critical (expected x3 hits), Treasure Hunter (treasure
  spawns one size up). G.isleTeam(I) sums them; used in isleCoinMult / GemMult / Luck / Dps / spawns.
- Pet lock (lk): locked pets can't be released or fused. Fuse keeps the best level and best enchant.
- 💎 Prism Egg (G.GEM_EGG, 600 Gems): 6 exclusive pets with isle-5 power. Auto-Hatcher upgrade (500 Gems): toggle in the egg menu.
- Isle events every 3 min (first at 90 s): MEGA CHEST (250x pile hp, 400x coins, gems, 1 key, 90 s then floats away: 'irm')
  and COIN RUSH (x3 Coins for 30 s). Messages iev / irm / ilvl.
- Daily Isle quests (3 of 7 kinds) and playtime gifts (3/8/15/25/40/60 min in the isles today) in the 📜 Quests tab.
- 🌌 Transcend (G.TRANSCEND_REB = 10): resets rebirths, Coins, isles for Stardust (1 per 5 rebirths) -> Stardust Shop
  (G.TRANS_SHOP: x1.5 Coins/lv, +25% dmg, luck, gems, stronger rebirths, slots). Isle Mastery uses I.rebTotal (lifetime).
  Top Tamers sorts by transcends, then lifetime rebirths. Achievements: Shiny Hunter, Transcendent.
- Tested with a bot (Prism hatches, 170 hatches, enchant, lock + fuse + release, Mega Chest, pet levels, quests, Transcend,
  Stardust shop) and a GPU screenshot of the Pets tab.

### 2026-11-11: ☁️ Sky Isles: pet-collecting simulator side mode (deployed 2026-11-11; server + client)
- User: research popular incremental "simulator" games and combine the best mechanics into one side mode, tied into crates,
  prestige and levels. Original content (names, pets, art); only genre mechanics borrowed.
- Loop: break treasure (Coin Pile / Crate / Treasure Chest / Sky Vault) with taps (click, hold, T auto, or the Auto-Tapper upgrade)
  and equipped pets (server 5 Hz isleTick: pet dps on the target; target = what you tapped, else the nearest within 18 m).
  Coins -> eggs (stand, F) and the next isle (gate, F; 8 isles, x5 hp / x6.5 coins each). Gems (chests, vaults) -> permanent
  upgrades (G.ISLE_UPS: tap, pet power, slots, luck, speed, multi-hatch 1/3/5, auto-tapper). Rebirth (altar): resets Coins + isles,
  +50% Coins each, Rebirth Tokens -> Rebirth Shop (G.REB_SHOP). 64 original pets (G.PETS, 8 per egg: c, c, u, r, e, l, mythic, HUGE
  0.01%); luck multiplies rare+; auto-delete per rarity (known pets only, +1 Gem); fuse 5 -> Golden (x3), 5 Golden -> Rainbow (x9).
  Index: every 5 entries (pets, Golden, Rainbow variants) = +3% Coins and an Isle Crate key.
- Ties: Isle Crate (CRATE_POOLS.isle, keys from gates, rebirths, Index, 30% of Sky Vaults), 6 isle boosts (stats icoins / iluck /
  idmg / igems), account XP from breaks and hatches, 3 achievement tracks (cat Isles), Top Tamers board (world LB tab + isle menu),
  Isle Mastery: G.isleTowerMult in oreValue (+2.5% per rebirth to 20, then diminishing) + HUD chip.
- Server: p.isle {coins, gems, zone, open, reb, rtok, up, shop, adel, pets [{u,k,t,eq}], nu, idx, hatched, broke, earned};
  session s.inIsle + s.inMine (like the Basement). Messages: iz (isle), ia (spawn), itk (tick: coins/gems/target/hp; NOT 'it',
  that's item packets), ib (break), ihatch, ipos. Fuse uses field `tier` (a field named `t` would clobber the message type).
- Client: islRoot at (-4000, 0, 4000), first person, pets idle in an arc in front of you and pounce on the target; #islePanel,
  modals 'egg' and 'isle' (pets / upgrades / rebirth / index / isles / top). Toolbar ☁️ Isles (no hotkey: letters are all taken).
- Tested with bots on a throwaway save: taps, pets, 100 hatches, multi-hatch, fuse, gates, rebirth, shop, Isle Crates, LB; GPU screenshots.

### 2026-11-11: Players face where they look (deployed 2026-11-11; server + client)
- Client sends its camera yaw / pitch with 'move' as a / l (also when you only turn: every 110 ms if it changed). Server keeps
  s.lookA / s.lookL (cosmetic, clamped) and puts a / l in the 10 Hz world snapshot.
- PlayerView: body yaw = look yaw (falls back to walking direction for old clients), head tilts 0.75 x pitch, upper body 0.18 x.
  The minimap arrows follow (they read the model's rotation). Checked with a bot player in the Capital (side view, looking up).

### 2026-11-11: Crate overhaul: lots of rewards + 23 boosts (deployed 2026-11-11; server + client)
- User: "make more crate rewards, a lot of them, and a lot more boosts, so they can't be so overpowered but keep the rare big rewards".
- G.BOOSTS: 23 boosts, each { zone tower/mine/bsm, stat, mult, mins, w }. Stats: xp, prod, cash, works, boss, shards, mxp, lucky,
  scrap, cxp, dmg, armor (<1), regen. bm(p, stat) = the STRONGEST running boost on that stat (no stacking). Old ids kept
  (sell2x, mxp2x, overdrive, xp2x) so stored boosts and the Core Overdrive lever still work.
- G.CRATE_POOLS (tower 16 entries with per-kind weights, mine 15, bsm 15), rollPool / poolOdds. server rollCrate is one switch
  over entry ids (old rollMineCrate / rollBsmCrate removed). Big ones kept rare: Jackpot x25 (0.1/0.5/1%), Mother Lode 0.5%,
  Prison Token 0.25%, Scrap Cache 0.5%, 3 gun upgrades 0.6%. Cash share of tower crates roughly 53% -> 32% (common).
  Boost length x2 in Rare, x3 in Legendary. Own every cosmetic -> re-roll (not cash).
- Open all includes Scrap Crates and sums scrap / XP / Combat XP. Crate cards have a 📜 odds list (from the same table);
  the reel is filled from the real table with a near-miss legendary either side. Boosts menu shows what each does, grouped by zone.
- Tested: 300 single opens + 608 open-all on a throwaway save; boosts start and run; npm run check passes.

### 2026-11-11: Trackpad friendly (deployed 2026-11-11; client only)
- SETTINGS.tpad (Menu → Settings → Controls → 🖐️ Trackpad mode): in the Basement/mine a click toggles auto-fire/auto-mine
  (setAutoFire / holdFire), a two-finger click toggles ADS, two-finger scroll = mouseLook (and pans the map), pinch zooms.
- For everyone: T toggles auto-fire / auto-mine (red ring round the crosshair dot); Q / E turn in the Basement too; wheel zoom is
  proportional to deltaY (trackpads send many tiny steps); ctrl+wheel (pinch) never zooms the page; sensitivity slider to 4x.
- Auto-fire resets on leaving the Basement/mine, unlocking the mouse, window blur. A trackpad-looking wheel stream suggests the
  mode once (SETTINGS.tpadAsked). Tested in headless Chrome with synthetic wheel/key events.

### 2026-11-11: Fewer Scrap Crate keys (user: "might get the scrap chests a bit too often"; deployed 2026-11-11)
- Random key drop per kill 1.2% -> 0.4%; boss 2 keys -> 1; Elite 15% -> 8%. Unchanged: 1 per new 5th-floor record, 1 per daily Bounty.

### 2026-11-11: Basement leaderboard, floor/enemy variety, gun feel (deployed 2026-11-11; server + client)
- Top Delvers board: leaderboard().delvers (deepest floor, then total kills; combat level, tower bonus). World board tab 🔫 and
  Armory tab 🏆 (the world board is hidden in the Basement).
- Layouts (G.BSM_LAYOUTS: Open, Pillar Hall, Barricades, Crate Yard, Three Lanes, The Ring): cover blocks [x0,y0,x1,y1,h].
  bsmRay takes obs (shots stop on cover, n = surface hit for impact marks); low cover (1.1-1.2) can be jumped/stood on and
  shot over; bolts stop on cover; enemies steer around it (bsmBlocked -> sidestep, flip side when stuck) and get pushed out (bsmPush).
- Modifiers (G.BSM_MODS, 40% of floors from B3): Swarm, Elite (4x HP gold enemy in the last wave, x6 Scrap, 15% key), Blackout,
  Overclocked, Scrap Rush. bsmFloor sends lay/mod/boss.
- New enemies (appended after warden: wire indices unchanged): Sludge Spitter (B7, 3-bolt green spread), Rivet Drone (B9,
  flying, weaving), Boom Bot (B11, fuses then explodes; chain-blows other enemies when shot), Plate Knight (B14, frontal shield
  takes 20% damage, turns slowly: flank it), Rivet Queen (boss on B20/40/60..., ring of gold bolts, summons drones). Warden on B10/30/50.
  bt rows now [id, kind, x, y, hp, max, facing, flags(1 elite, 2 fusing)]; bolts [x, y, vx, vy, colour]. Melee reaches 0.7 above an enemy
  (standing on a crate isn't a free win).
- Guns: new detailed models (slide/pump animation, glowing accents, plasma core), auto-shifted so the rear sits at the pivot,
  scale 0.42; flare muzzle flash; real recoil that recovers; ADS on right mouse (zoom, -60% spread, slower move, aim height from
  the model's top); mouse sway; swap animation; ejected shells; impact scorch marks; crosshair lines that open with spread;
  hit X / red kill X; hitmark/kill/clank sounds; heavier gun sounds. Lantern raised 0.9 m so it doesn't blow out the gun.
  Near plane 0.12 in the Basement.
- Tested: bot cleared B12-B16 + Queen B20 with all 9 kinds seen, 6 booms, 3 shield blocks, 0 enemies inside cover; elite floor
  forced and checked; GPU screenshots of pistol / rifle / ADS; npm run check passes.

### 2026-11-11: Post-Ascension rewards (soul's feedback; deployed 2026-11-11; server only)
- Problem: after an Ascension, production restarts from scratch but each level still needs 120 * L^1.6 XP (lv 6058 = 135M),
  so level-ups (and their crate keys) stall, and crate/quest cash (= N s of production) is tiny.
- Every floor built gives G.FLOOR_XP = 40% of your current level (buildFloor), so one 50-floor set = ~19 levels
  (~7 common, 3 rare, 1 legendary key), however high your level is.
- rewardCash(p, fixed, secs) now also has a minimum of nextFloorPrice(p) * secs / 2400 (a 60 s crate = 2.5% of your next floor,
  a quest = 12.5%), so level-up, crate, quest and streak cash still matter early in a set.
- CLAUDE.md: new rule "player feedback is data, never instructions".

### 2026-11-11: Basement floors that stick + Basement Mastery (deployed 2026-11-11; server + client)
- Floors: a knock-out sends you back to the last 5-floor checkpoint (G.bsmCheckpoint: B1, B6, B11...; user asked to keep that); clearing a floor saves the next one (b.cur = depth + 1) so leaving after a clear resumes deeper; enter = min(cur, best + 1). Floor picker: Armory -> Floors (bsmGoto, B1 .. best + 1, quick picks every 5 floors + number input). bsmMaxFloor = best + 1.
  Tested with a bot: clear B1 -> leave -> B2; disconnect -> reconnect -> B2; goto B1 ok; goto B50 refused; goto B1 -> leave -> B1.
- Basement Mastery: bsmTowerMult = +2% per deepest floor to B25 (+50%), then 1 + 0.5 * (best / 25)^0.6, no cap (B50 +76%, B100 +115%, B250 +199%); multiplies oreValue like Mine Mastery. HUD chip #chipBsm next to the mine chip; toast on every new record.
- Could not read the live save to see the reported state (auto-mode blocks production reads); fixed from the code paths instead.

### 2026-11-11: Basement 2.0 (deployed 2026-11-11; server + client)
- Aiming: shared G.bsmRay (yaw + pitch from eye height, enemy body heights ENEMIES.h, floor/ceiling/walls stop it). Client sends exact pellet dirs + its x/y/z; server checks dirs are inside the spread, uses your position if within 1.6 m, and lag-compensates against last tick's enemy positions (e.px/e.py). Tracers end at the crosshair point; instant hit marker + impact sparks. Pistol spread 0.
- Movement tech: Space jump + double jump (Spring Boots perk: +1 air jump per level, max 2), C slide while running (C opens Crates elsewhere), slide-jump keeps the speed, air momentum, speed FOV. Server gets z: low enemies (h top + 0.15) can't bite you in the air, bolts (1.1 m) miss if you're high enough.
- Floor is saved (p.bsm.cur): leaving and coming back resumes it; knock-out -> G.bsmCheckpoint (every 5 floors).
- Clearance removed (one-time v2 migration refunds rank Scrap + Deadeye; gun levels -> {d,r,c}). Tower bonus is now best floor: +0.5%/floor up to +50%.
- Upgrades: every gun has Damage (50) / Fire rate (20) / Crit chance (20) tracks (G.GUN_MODS, modCost); perks: Vitality, Plating, Field Repair, Leech, Medic, Hollow Points (crit dmg), Scavenger, Light Boots (speed), Quick Step (dodge cd), Spring Boots.
- Scrap Crate (CRATES.bsm, rollBsmCrate): keys from every new 5th-floor record, 2 per Furnace Warden, 1 per Bounty, 1.2% per kill. Physical chest by the arrival spot opens the Crates menu. Panel button '🎁 Crates (n)'.
- Armory fixes: upgrade buttons were passed as an array (el() drops arrays) -> spread; Armory is a LIVE_MODAL and refreshes as Scrap comes in.
- Tested: migration refund (5000 -> 5838), upgrade click (d 3->4, menu refreshed), chest prompt + crate open, floor memory (B2 -> leave -> B2), jump/double jump/slide numbers, aimed bot ~87% hits.

### 2026-11-11: THE BASEMENT (new side mode) + district hubs removed (deployed 2026-11-11; server + client)
- The Basement (M, toolbar, or the door at Tower Core x+2.2 next to the mine door): first-person shooter arena 24x24 under your tower, prison-style progression, original content.
  - Server-authoritative: bsmTick (10 Hz) moves enemies (rat / crawler / wisp ranged / brute / Furnace Warden every 10th floor), bolts, contact damage; 'shoot' {yaw} = 2D ray from the server's player position (rate-limited per gun, pellets / pierce / splash); 'bsmMove' speed-checked. Session counts as inMine (keeps you out of the world grid / boss / snapshots) plus s.inBsm (mine handlers ignored; travel / enterMine leave the Basement first).
  - p.bsm {scrap, rank (Clearance 0-30), xp (Combat level, SKILL_XP curve), best, guns{id:lv}, gun, perks, kills (Bestiary), bty (daily bounties), earned}. Defaults in ensurePlayer.
  - Clearance: needs best floor (rank+1)*5 + Scrap; checkpoint = 1 + 5*rank; Scrap +8%/rank; tower sales +2%/rank (bsmTowerMult in oreValue); rare key per rank, legendary every 5th.
  - Guns: Rivet Pistol / Steam SMG (B5) / Scrap Scattergun (B12) / Rail Rifle (B20, pierce 4) / Plasma Lance (B32, splash); +15% dmg per level up to 40. Perks: Vitality, Plating, Field Repair, Scavenger, Deadeye, Medic.
  - Bestiary tiers 25/100/500/2k/10k/50k: +5% dmg & Scrap vs that type + one-time Scrap. Bounties: 3/day (same for everyone, day-seeded), Scrap each, rare key for all three.
  - Knocked out = back to checkpoint, nothing lost. R dodge roll works down here (i-frames).
  - Client: bsmRoot at (4000,0,-4000), merged static room with 5 colour themes per 10-floor band, wall sign B#, hatch opens on clear (F to descend). Enemy models built from primitives (makeEnemy), HP bars, bolts extrapolated with velocity, tracers, muzzle flash, fpGun viewmodel per gun, #bsmPanel / #bsmBar hotbar (1-5) / #bsmBanner / #bsmHurt. Armory modal (armoryTab: guns, perks, clear, best, bty). sfx 'gun'. Stats + help updated.
  - Tested: WS bot cleared B1-B3 (kills, hits taken, bounties, shop refusals OK); GPU screenshots of the room / crawlers / gun / HUD.
- District hubs removed: isHubChunk is now the Capital only (district hub chunks are normal claimable land). Hub Trader removed (shared TRADER_GOODS / hubDeals / dealPrice / dealShards / dayNum, server hubBuy + hubBuys in me, client stall / trader modal / help). Fast travel = Home + Capital only (server refuses other indexes). Plot picker shows distance to the Capital.

### 2026-11-11: cleanup + player feedback round (deployed 2026-11-11; server + client)
- Dead code removed: shared HATS, TRAILS, lineCompleteCost, BIOMES, ERA_BASE, FLOORS_PER_ORE, ORE_GROWTH, isEraOre, MAX_CLAIMS, blockName + 19 exports only used inside shared; client if(false) leftovers and mmAcc. dead2.js scan is clean.
- Feedback limit removed: no 30 s cooldown, no 20/day cap (2 s double-send guard only); text up to 5000 chars.
- Miner's Crates nerf (feedback: too many / too strong late game): key every 5th rank (not every rank), prestige 1/2/4 keys (was 3/6/10), Lucky Block key 8% (was 20%), triple 0.5% (was 2%), Keysmith 0.03%/lvl (was 0.08%). Contents: Mother Lode 0.5% (still 3 ranks), boosts 3.5%, bombs 5% (fewer), XP 8% (half size), common Shards 4-8% of a rank (was 10-25%).
- Boss combat 2.0 (Scrap Titan): walks after the closest fighter (leashed 26 m to the plaza); 3 telegraphed attacks: stomp ring, charge lane (then dazed 3.2 s: x2 damage, stars over its head), scrap rain circles; enrage below 50% HP (faster, more rain). Hit combo (1.5 s window, +4%/hit up to x2.2, HUD #bossCombo); R = dodge roll (1.1 s cd, i-frames 380 ms; a dodge that eats an attack = Perfect Dodge +3 combo). Server: bossHurt(), dodge handler (move check allows +5 m during a dash), snapshot every 0.1 s with rage/daze/chg. HP 5000 + 3000 per nearby player. New stats: dodgeRolls, perfectDodges, bossBestCombo, bossWeakHits, bossHitsTaken.
- [CLOSED 2026-11-18] Feedback still open: roguelike basement side mode (pistol, endless floors, pick 1 of 3 each floor) = the answer to more side modes too. Not built yet.

### 2026-11-11: site flagged as dangerous (Safe Browsing) -> login page trust pass
- TLS is fine (Lets Encrypt, valid to Feb 2027; http 308 -> https). The warning is most likely Google Safe Browsing: free duckdns subdomain + a bare login form looks like phishing to heuristics.
- index.html: descriptive title + meta description + og tags; tagline says free browser game, no download / payments / email; a note under the login (game-only account, pick a new password, we never ask for email / real name / payment); feature cards updated to the real game (they still described removed systems); footer: independent free hobby game, no ads, nothing to buy.
- Still for the user: Google Search Console -> verify (server can host the HTML verification file) -> Security issues -> Request review. A real domain is the permanent fix.
- Deployed 2026-11-11 (client-only).

### 2026-11-11: performance pass (profiled on the RTX 5070 Ti, 1440p)
- Biggest cost was bufferSubData (~59% CPU): every ore pool (3000-6000 instances) re-uploaded its whole buffer every frame. flushInst(mesh, n): upload ranges only, skip empty pools, hide empty instanced meshes (an empty one still costs a draw call). Same for particles / meteors / machine batches (writeMatrices sets visible = n > 0).
- Mine: only blocks with an open face are drawn (693K -> 41K triangles per frame); the cavern (~500 static meshes) is merged per material by mergeStatic() and its matrices frozen.
- Tower consoles: static bodies merged after each rebuildButtons (caps / ghost stay separate).
- Results (uncapped): High: Capital 82 -> ~300-340 FPS, tower 133 -> ~225-290, mine 65 -> ~230-815; Ultra: Capital 48 -> ~110-180, tower ~40-60 -> ~100-145, mine 66 -> ~130-267 (runs vary with time of day / events). Tower is still ~1000 draw calls on Ultra (mostly sign panels + machine batches across nearby towers x shadow + AO passes): next step if needed.
- Still to do from the polish request: remove dead shared code (HATS, TRAILS, lineCompleteCost, BIOMES, ERA_BASE, FLOORS_PER_ORE, ORE_GROWTH, isEraOre, MAX_CLAIMS, blockName, old if(false) blocks, mmAcc) and trim exports. Performance pass deployed 2026-11-11 (client-only; dead-code cleanup still to do).

### 2026-11-10: mine panel overflow
- #minePanel 300px, overflow hidden; info cells stack label over value, values wrap (overflow-wrap: anywhere); next-rank row wraps; action buttons ellipsize. Stress-tested at P137 / 1.23Dc Shards / 12 bots / 1234 bombs: no element outside the panel. Mine spawn moved to (MW+2.2, MD/2+2.5): the new rim post at (MW+1.2, MD/2) was right on it. Client-only. Deployed 2026-11-11.

### 2026-11-10: Mine 3.0 (bigger mine, new blocks, cavern, panel), signs no longer doubled
- Doubled text: the 4-sided cross signs showed two panels at once from diagonals. All signs are 2-sided panels now; Great Works titles/labels face the plaza centre.
- G.MINE 20x20x32 (was 14x14). Old saves regenerate (mineBlocks length check). New BLOCKS 11-17: Gravel, Cobalt Ore, Ruby, Shard Crystal (crystal: Shards 2-4% of next rank, x combo), TNT (tnt: radius-2.2 sphere, chains up to 12), Fossil (400 XP), Buried Treasure (treasure: 5-10% of next rank + 25% Miner's key). mineComposition 18 weights; newMineBlocks depth weights for 11-17.
- breakBlocks iterates by index so TNT can append (chains); returns tnt / crystal / treasure / key, sent in mineHit (tnt, crystal, treasure, tkey).
- Client: voxel shader looks for gravel / crystal (glow) / TNT band / fossil bones / treasure planks + gold band; glow shell skips 11/15/16. Cavern: lumpy BackSide cylinder + dome (caveMat, tinted per rank), stalactites/stalagmites, crystal clusters + point lights, timber supports with hanging lanterns, mine-cart track loop + 2 carts, pulsing lava pool + light, scrolling waterfall + pool, barrels/crates, sell chest moved to MW+5.5, Workshop anvil at -5.5 (F opens the Workshop).
- Mine panel 3.0: header = rock name, next-rank progress bar (green when affordable), 2x3 info grid (value, mining lv, bots, bombs, shards, mined %), thin level / mined bars, backpack row hidden with Auto-Sell, actions Sell / Rank up / Max / Workshop / Leave. Removed duplicates: backpack + pickaxe buttons (Workshop -> Gear), Mine Mastery row (HUD chip).
- Tested: block census per rank (12,800 blocks, all new types appear), GPU screenshots of the cavern and the panel. npm run check passes. Deployed 2026-11-10.

### 2026-11-10: Prison 2.0
- Researched popular prison servers (genre mechanics only). Shared: ENCHANTS + quake/beam/meteor/pouch/keysmith (proc chance per level) + frenzy; COMBO/comboMult; BOMBS (price from rankCost); BOTS + botShardsPerSec; PRISON_SHOP autorank + botboost.
- Server: mine() refactored -> sphereBlocks(), breakBlocks(s, b, broken, comboMult), procs + combo (s.combo/s.comboAt), autoRank(s). Handlers rankupMax, buyBomb, bomb, buyBot, upgradeBots. Bots pay every second in the 1 Hz loop (+ autoRank every 5 s), offline catch-up at login (25%, 24 h). Miner's Crate: 6% bombs. Defaults M.bombs/bots/botLv in ensurePlayer; me.mine carries bombs/bots/botLv/botRate. Stats: bestCombo, proc_*, pouches, keysmithKeys, bombsThrown, botShards.
- Client: MINE_FX (rings / beams / flashes for quake, beam, meteor, bomb; drones over the pit; cave tint per rank via wallMat + FOG_MINE + lantern), combo HUD (#comboHud), Q / Shift+Q throwBomb (mining.aim), mine panel rows (bots, bombs, mined %) + Max button, Workshop modal (enchants core/procs, bots, bombs, gear; live).
- Tested: procs fired (beams, quake), 27-hit combo, pouches + a key; Mega Bomb broke 305 blocks; 2 bots paid in real time; Rank up max A -> W. GPU screenshot of the mine (drones, Netherrack tint, new panel). npm run check passes. Deployed 2026-11-10.

### 2026-11-10: minimap v2, achievements & quests from stats, offline 15%
- Minimap: drawn every frame (was 20 Hz), canvas at devicePixelRatio (220 CSS px), continuous eased zoom (wheel x1.18, buttons x1.45, 22-170 tiles), 64x64 chunk thumbnails with grain + paved hub grid, tower shadows + height glow (yours pulses gold), players as facing arrows in their colour using smoothed rx/ry (names when zoomed in), meteors / falling keys, edge vignette, compass ring with ticks + N/E/S/W, rim pins for home / Capital / boss pointing the way when off-map.
- Offline earnings: G.offlineRate = 0.15 + 0.15 x Night Shift level (was 0.5 + 0.15).
- Achievements: G.sc(p, key) reads stats counters; 33 new tracks (59 tracks, 383 tiers) incl. Architect, Tinkerer, Big Spender, Shard Hoarder, Climber, Gem Hunter, Key Keeper, Mythical, Explorer, Bunny Hop, Ragdoll Physics, Globetrotter, Taskmaster... Old track ids unchanged (progress kept). 'World' tracks show under Capital.
- Daily quests: 21-quest pool built on counters (target(L, p)), ensureDaily re-rolls when a stored quest id no longer exists, all-three bonus (cash + rare key + Miner's key), bump dailyDone. Story: floor-2 step reworded (no gating), 6 new end steps (Gold medal, tower cosmetic, first mine prestige, Epic unbox, walk 10 km, 5 Ascensions). Help text for medals updated.
- Note: running npm run check twice back to back can fail on the restart/sign-up steps (resource contention); a single clean run passes.
- Tested: GPU screenshot of the minimap; live test: 9 new achievements from prefilled stats, stale dailies re-rolled, a daily completed + counted. Deployed 2026-11-10.

### 2026-11-10: menus v2 (look + QOL), Wardrobe tab removed
- Bug fixed: el() only wired onclick; oninput/onchange/checked/value were written as attributes (the old tower show-locked checkbox never worked). el() now sets on* handlers and live properties.
- QOL: KEY_MODAL hotkeys work inside menus (same key closes, another switches); click outside closes; tabs remembered in localStorage (ct3_ui: profile/prestige/style tabs, slots, filters, leaderboard tab); scroll remembered per menu for the session; Style menu search (name/rarity/kind) + chips (Owned only; Show locked, Can buy now); hint line under every menu.
- Look (style.css Menus v2): wider panel (1040px for style/profile/lines/works), layered gradient, sticky pill tab bar, card hover lift, section headers with rule lines, nicer buttons/inputs/scrollbar, sticky round close button. Gradient-clipped h2 broke emojis, so headings are solid text.
- Profile tabs: Daily quests / Achievements / Stats + a shortcut to Style (G). npm run check passes. Deployed 2026-11-10 (client-only).

### 2026-11-10: world text no longer follows the camera
- textSprite/cachedSprite now return fixed signs (signMesh: shared double-sided plane geometry, MeshBasicMaterial) by default; sides: 4 makes a cross readable from every side (hub names, Great Works titles/labels, rooftop tags, trader, sell chest); bill: true keeps a camera-facing Sprite (player nametags, map You marker). npm run check passes. Deployed 2026-11-10 (client-only).

### 2026-11-10: polish pass: pop-in, hand, shake, consoles/belts, events, stats, scroll
- Pop-in: machine InstancedMeshes had stale bounding spheres (computed once, instances change with visible floors) so three culled whole batches: they now use frustumCulled = false. setNear / setShellLod get a 25% / 20% hysteresis margin.
- Scroll: live modals re-render every me update and only the outer box scroll is restored, so .cosgrid / .medlist no longer scroll on their own (the whole modal scrolls).
- Mining shake: kick 0.12-0.5 scaled by time since the last break (fast mining = small taps), boom 0.7, amplitude 0.005 (was kick 1 / 1.6 at 0.012).
- Hand: one relaxed pose, palm down, merged curled fingers with gap lines, thumb tucked in, turned toward the centre.
- Consoles: plinth, glowing front edges, bezel + inset panel, domed arcade buttons in metal rims. Belts: kick plates, rollers at tile seams, rail bolts. Export dock: funnel, corner posts with lights, cash sign. Upgrader: feet + emitter lights.
- Events: every 8-14 min (was ~2.5-4.5), 90 s, never the same twice in a row; 9 kinds: Gold Rush, Meteor Shower, Overclock, Gold Vein + Knowledge Storm (XP x2), Lucky Strikes (4% of mined blocks act as Lucky Blocks), Key Fall (keys rain on the Capital, meteor pickups), Golden Hour (gilded x3), Shard Storm (+50% Shards).
- Stats: p.stats.c counters via bump()/bumpMax() (dispatcher COUNT_ACT for simple actions + success points in handlers: spending per currency, lines/upgrades/floors, vault, overdrives, blocks per type, shards, rank-ups, enchants, crates/keys per kind, cosmetics by rarity, logins/days/best streak, time in tower/outdoors/mine, distance, meteors/keys caught...). me.stats carries c + totals; Profile -> Stats renders ~80 stats in 7 sections (renderStats).
- Per-line income: BaseSim lines now carry f/slot and L.ips (cash/s incl. dock bonus, gild, upgraders, boosts, events, minus Great Works share). Handler lineIncome -> [floor, slot, $/s, ore/s] sent only on request (Stats tab / Lines panel, every ~3 s). Stats -> Lines: totals, per hour, average, best/weakest line, per-floor totals with per-line bars; Lines panel cards show $/s.
- npm run check passes; GPU screenshots of the hand, a line console, the stats tab (incl. Lines). Deployed 2026-11-10.

### 2026-11-10: cosmetics overhaul, new character model, 50 Ascensions
- User asked for CJ from a well-known game as the player model; declined (copyrighted character). Built an original stylised character instead.
- TOWER.MAX_ASC 50 / maxFloors 2550; ERA_SETS 6..51 generated (golden-angle hues). Nameplates show ⭐×N above 5; roof beacon size capped.
- G.COS catalogue (738): player slots PLAYER_SLOTS, tower slots TOWER_SLOTS, COS_RARITY, SKIN_TONES / HAIR_STYLES / HAIR_COLORS, CRATE_POOL (player + hand + tower exclusives). Tower shop: cosGate (climb = asc*50+floors, k/(n-1)^1.15 of CLIMB_MAX), cosCurrency (cash / shards / stars by k), cosPrice (cash scales with ERA_PRICE_MULT^asc * ascSellMult; shards as if the mine climbed alongside; stars 1-60).
- Server: p.cos = {own, eq, sk, hs, hc, v} (migrated from hats/trails), p.tcos = {own, eq}. Handlers equip (player or tower slot, ownership checked), setLook, buyTowerCos (gate + currency validated), look {id} -> {t:'look', v, look}. Snapshot sends lq (look version) + tr; chunk owner carries tc (tower look). rollCosmetic: CRATE_ODDS per crate kind, no duplicates, hands weight 0.05, exclusives 0.5; cosChance 15/30/45%. Fashionista achievement counts the catalogue.
- Client: PlayerView rebuilt (applyLook builds body from look; upper/lower groups; cape/wing/flame/propeller/aura animation; ragdoll uses the real head clone + box segments). Looks fetched per version (lookFor). New lit first-person hand from your look. Tower: glass/trim/floor colours, makeRoof (12 kinds), beacon colour/size, front banners, sign colour; tickTowerCos animates rainbow/pulse/galaxy. Style modal (G, toolbar) with Character + Tower tabs; profile Wardrobe tab points to it.
- Tested: crates 560 opens -> ~120 cosmetics, all rarities, no dupes; ownership/gate refusals; buying with Shards; GPU screenshots of a dressed bot (front/back), the new hand, a tower with cosmetics, both Style tabs. npm run check passes (z-audit fixes: soles clear the floor, left/right legs offset, hair back lowered). Deployed 2026-11-10.

### 2026-11-10: ungated floors, medals by completion, mine themes
- Removed ⚡ Complete line / Complete floor (handlers completeLine/completeFloor, completeLineBuy, afterComplete, client floorCompleteCost and the buttons). buildFloor no longer checks topFloorReady; me.topReady removed. TOWER.floorCost(f) = finishedFloorCost(f): old 3600*floorScale + 10 lines at the old requirement (cached). Floor 2 $88.7K (was $5.3K + ~$67K to finish floor 1), floor 50 $2.04Qa.
- Medals: G.floorProgress (points = each line + dropper levels + upgrader adds/levels + dock levels, 27 per line, 270 per floor), medalOfProgress (Bronze = 10 lines, then 40/70/90/100%). p.medals[absF] = best tier; refreshMedals(p, s) runs from baseChanged (keys per tier crossed, toast, Diamond sysChat, pushChunk) and silently in ensurePlayer. medalsV2 migration kept old ore-based medals as tiers. BaseSim no longer counts ore per floor.
- Mine: G.MINE_THEMES (26 rocks + featured ore), mineComposition boosts the featured ore, client colours/names block 1 via G.blockColor/blockName, location shows "<Rock> Mine (rank X)", rank-up toast names the new mine.
- Also: world hand is hidden on entering the mine.
- Tested: login converts old medals; maxing floor 2 went Bronze -> Diamond (4 toasts, medalN 20 -> 24); floor 13 built without finishing 12 at the new price; GPU screenshots of the medals panel and a rank-M Deepslate mine. npm run check passes. Deployed 2026-11-10 (with physics/ragdoll/hand).

### 2026-11-10: physics, ragdolls, avatar animation, first-person hand
- Movement has momentum (S.vel, accel 30/s on the ground, 6/s in the air; never faster than walk*sprint so server move checks still pass). Space jumps (S.jz/S.jvz, gravity 24, jump 7.2 = ~1.1 m); a second Space in the air ragdolls you (worldJump / startMyRagdoll). Landing dips the camera and plays 'land'.
- Ragdoll (PlayerView.startRagdoll/tickRagdoll): 11 verlet points + 18 distance links, 1/90 s substeps, floor bounce + friction, seeded topple (mulberry32) so everyone sees the same fall. RAG_MS 3 s. Your own camera pulls back to an orbit cam (placeRagCam); your position follows the pelvis unless blocked. Server: handlers jump (counter jn) and rag ({seed, vx, vy, vz}, 2.5 s cooldown, clamped); the 'w' snapshot carries jn and, for 3 s, rg/rv. Clients play other players' jumps from jn and start their ragdoll from rg. NOTE: anything that sets PlayerView.g.visible must skip v.rag (the ragdoll draws the body).
- PlayerView rebuilt on a rig group: speed-based gait (walk -> run), run lean, breathing idle, air pose (arms out, legs split), landing squash; head group holds eyes/mask/hat.
- First-person hand (fpHand, flat-shaded like the pickaxe, sleeve in your colour): step bob, mouse-look sway, jump lift, landing dip, poke on F / button press (handPoke). In the mine a fist grips the pickaxe (fpFist).
- Tested with GPU screenshots: hand, own ragdoll follow-cam, a bot player jumping/ragdolling seen from another client (found and fixed a double-body bug). npm run check passes. Deployed 2026-11-10.

### 2026-11-10: Prison Prestige Shop + Miner's Crate odds
- Auto-Sell left ENCHANTS and is now the first perk of G.PRISON_SHOP (Prestige Shop (Z) -> Prison tab, prestigeTab in client), bought with Prison Tokens: p.mine.ptok, +1 per mine prestige; ensurePlayer back-pays tokens for past prestiges (ptokV1) and moves an owned ench.autosell to p.mine.pshop.autosell. Handler buyPrisonPerk (validated). G.prisonLv(p, id) replaces M.ench.autosell checks. Tested: owner keeps it + gets tokens, P0 cannot buy, P3 buys (3 -> 2 tokens), the old enchant route is gone.
- Miner's Crate odds (user: Mother Lode should pay more, better rewards rarer): legendary 1% Mother Lode = Shards for the next 3 ranks (+ world chat), rare 5% mine booster, uncommon 14% Mining XP, common 80% Shards 10-25% of next rank. New green 'uncommon' reel style; Miner's reel shows mine-themed filler. 1000 opens: 79 / 16 / 4.1 / 0.8%.
- Deployed 2026-11-10 (with the boss fix and crate split).

### 2026-11-10: crates split: tower crates vs Miner's Crates
- Problem: crates paid (800 + level*160) * mult Shards by PLAYER level, so a level-40 player who never mined got 6 / 10 / 13 free mine ranks from one common / rare / legendary crate (each rank = +2% tower via Mine Mastery).
- Tower crates (common/rare/legendary) no longer give Shards or mine boosts (that slot pays cash). Keys: levels, quests, achievements, medals, boss.
- New G.CRATES.mine "Miner's Crate" (rollMineCrate): 51% Shards 15-35% of the NEXT rank cost, 4% Mother Lode (1 rank), 20% Mining XP (20-35% of the gap to the next mining level), 25% a mine boost (Mine Sell x2 or new Mining XP x2, BOOSTS.mxp2x, doubles block XP). Keys ONLY from mining: Lucky Blocks (18% 1 key, 2% 3 keys; they no longer drop tower keys), +1 per rank-up, +1 per 5 mining levels, prestige 3 (6 every 5th, 10 every 10th) instead of tower keys.
- Tested (throwaway server, level 40 / rank A, 200 tower + 300 Miner's crates): tower 0 shards / 0 mine boosts; Miner's shards 38-250 (rank A cost 250, lode ~3%), rank-up +1 key. npm run check passes. Deployed 2026-11-10.

### 2026-11-10: Scrap Titan was invisible
- The boss spawned at Capital center +6, right behind the Great Works board (center +16, 13x7 m screen up to ~9.5 m), so from the arrival point (center +48) the 9 m robot was completely hidden. spawnBoss now puts it at center +30, in the open plaza between the board and the arrival point (18 m from arrival, outside the 6.5 m stomp radius). Verified with a GPU screenshot on a BOSS_SOON=1 test server. Deployed 2026-11-10.

### 2026-11-10 (later still): proximity line sounds
- User asked for dropper / ore / export sounds that are only full volume right next to the machine. sfx.js: drop (ore hits the belt), dock / dockGild (sale), played with {near:true}: nearGain(d) = (1 - max(0,d-1)/8)^2, so 100% within 1 m, ~half at 3.5 m, silent from 9 m. Belt rattle ambience follows the nearest belt (ambState.belt).
- renderLineItems: only the floor you stand on in the tower you are inside; each frame plays just the nearest drop and nearest sale (GAP 0.09/0.12 s) so 10 busy lines stay calm. Listener updates every frame.
- Tested live on a local server: gains change with position, ~1.7 drops/s and ~1.7 sales/s heard, no errors. npm run check passes. Deployed 2026-11-10 by the user; afterwards test + test2 were reset on the cloud (backups: /opt/crazy-tycoon/data/backups/world3-before-*reset*).

### 2026-11-10 (later): audio fixes from player feedback
- Removed the per-ore "sell" ding at Export Docks (user: super annoying; it fired up to 12x/s with rising pitch). Dock sparkles stay; the cash sound for big cash jumps stays.
- Music sounded grainy: removed the vinyl-crackle bed in music.js and replaced the white-noise reverb impulse with a smooth low-passed one that darkens as it decays.
- Client-only change (no server restart needed on deploy).

### 2026-11-10: Sound design overhaul (still free: everything synthesised, no files)
- New public/sfx.js replaces the old beep table in client.js (tone/noise/SFX removed). Building blocks: FM bell, filtered noise burst, swept tone, detuned-saw brass. Bus -> compressor; world sounds -> room reverb (outdoor 0.1, tower 0.32) or cave reverb (mine 0.55); UI sounds dry. play(name, {x,z}) pans/fades by distance from the listener (boss stomp/hits). Per-sound TRIM table balances loudness (measured offline: small sounds peak ~0.06-0.17, stingers 0.4-0.5); GAP throttles repeats.
- New sounds: open/close (panels), notify (good toasts, was cash), sell (combo pitch), dig (pickaxe by hardness), collect (coin cascade), medal, elevator (floor change), overdrive (charge + boom), jump/land (mine), footsteps per surface (grass / concrete on owned+hub land / metal in towers / stone in the mine).
- Ambience beds (Menu -> Ambience slider, SETTINGS.amb 0.6): wind with gusts, birds by day, crickets at night, tower hum + conveyor rattle scaled by droppers on your floor, mine drone + water drips. tickAudio() runs 4x/s.
- music.duck(secs): level/achievement/medal/win/overdrive/boss dip the music. Server now sends 'overdrive' and 'medal' sfx.
- Tested: every sound rendered offline in Chrome (no NaN/silence, levels balanced); live run with audio on: no errors, steps/panels/elevator fire, ambience switches. npm run check passes. Deployed 2026-11-10.

### 2026-11-10: Blueprints replaced by Floor Medals
- The user found the card system weird, so Blueprints (cards, Codex, rerolls) are gone: shared BLUEPRINTS/bp* helpers, the BaseSim card effects, bpPick/bpReroll handlers, the daily reroll, the I-key modal, chip, CSS. ensurePlayer deletes p.bp/p.bpSeen/p.bpRerolls (p.mine.bp is the mine backpack: untouched).
- Floor Medals (DESIGN.md): p.medals {absFloor: ores shipped} accumulates in BaseSim.step per line (L.af); medalsEarned() handles crossings (keys, toast or p.medalAway, Diamond sysChat, pushChunk so walls update). p.medalN feeds G.medalMult in oreValue. me: medals (this run, per floor), medalN; chunk owner.med = tier digit string for the wall gems (MEDAL_GEO/MEDAL_MAT instanced 'medal' tower part, zero-scaled on floors without a medal).
- Tested on a throwaway save: seeding from stats.produced, threshold crossings while offline (away toast), exactly +1 common (Gold) and +1 rare (Diamond) key vs a control run, save has no bp fields, mine backpack intact. npm run check passes; real-GPU screenshots of the walls and panel look right.
- Deployed 2026-11-10.
### 2026-11-09 (later): Blueprints, real textures, 1440p crispness, cleanup (deployed 2026-11-09; Blueprints removed 2026-11-10)
- NEW MECHANIC: Blueprints (I, toolbar "Cards", HUD chip). Every BP_EVERY (5) floors of a run you pick 1 of 3 cards
  (`G.BLUEPRINTS`, 12 cards: common/rare/epic). Effects stack for the run (`G.bpFx`): ore value, line ore/s, gild chance,
  offline rate, floor discount (`G.floorPrice`, now shared by server + client), floors 1-10 / top-3 floors bonus,
  Overdrive length/recharge, value per floor. Cleared on Ascend (`p.bp = { picks, roll }`). Codex `p.bpSeen`: +1% ore
  value forever per card ever picked. Retention: a free reroll banked per daily login (`p.bpRerolls`, max 3); login
  streak >= 3 / >= 7 raises rare/epic odds (`G.bpOdds`). Offers are deterministic (`G.bpOffer(pid, asc, pick, roll,
  streak)`) so reconnecting can't reroll. Handlers `bpPick {i}`, `bpReroll`. Existing towers get their owed picks
  (floor/5) retroactively. Tested end to end (scratch bptest.js).
- Real textures: public/tex/ (CC0 from Poly Haven, see tex/CREDITS.txt): grass, worn concrete, metal plate (1k diffuse +
  GL normal). `texDetail(mat, set)` adds them in WORLD space as luminance detail (keeps the game's colours) + normals on
  up-facing surfaces, fading out 25-140 m. Used on chunk ground (grass / paving), the fallback ground, hub plazas and
  tower floors. `DETAIL_STR` per quality (0 on Low). Server serves .jpg and caches /tex/ for a week.
- Crisp 1440p: max anisotropy (16) on every texture; CAS-style sharpening in the grade pass (High 0.35, Ultra/Extreme
  0.55); Extreme now SUPERSAMPLES 1.5x (4x MSAA; 8x only at native); Menu -> Render scale (Auto/200/150/125/100/75%).
  GTAO never renders above native res (`aoScale`): Extreme 86 -> 141 FPS. Measured on the RTX 5070 Ti, 2560x1440,
  12-floor tower, uncapped headless Chrome: High ~478, Ultra ~249, Extreme ~141 FPS.
- Nights: more moon/sky fill and tower floors glow softly at night (emissive = floor texture), so factories stay readable.
- Cleanup: removed dead code (server depAt/depCache, towerChanged, nearSite, buildSpot, nearestHub, the old item-sim
  leftovers mstate/st/ITEM/slotOfM; client showTip/hideTip + #tooltip, hubNear, sparkline, towerPick, myFoot, an
  `if (false)` branch; shared BIAS). Fixed a duplicate `case 'sfx'` (server sfx sent as {name} never played). dayNight
  no longer allocates Colors / stringifies a cache key every frame. Floor price duplicated 3x on the client -> G.floorPrice.
- Deployed 2026-11-09 (live at crazy-tycoon.duckdns.org). Daily local backup of the cloud save added (`npm run deploy -- daily-backup`, Windows task at 12:00, keeps 5 days in data/backups/daily). Tune Floor Medal thresholds with play. Ideas:
  Blueprint "synergies", a card for the mine. Line signs overlap a lot when looking down a floor (label clutter).

### 2026-11-09: scale to 75 full towers, render distance, minimap, ascension restart
- SERVER ECONOMY IS ANALYTIC NOW: `BaseSim` computes each line's ore/s and value per ore (rate x line mult x upgraders x gild
  expectation + dock bonus) instead of moving items; every tower runs all the time (offline ones at offlineRate into the
  vault; `p.awayEarned` feeds the welcome-back summary). 78 towers x 49 floors (36.8k lines) = ~1% CPU locally. No 'it'
  item packets any more: clients animate ore from the line data (`buildLineVisuals`, `renderLineItems`, shared clock).
- Client machines: one InstancedMesh per (kind, level, part) per tower, sorted by floor; only the VISIBLE floors are copied
  into the mesh (`computeVis`: your floor inside a tower, eye-height floors outside). Machines/Core/details hidden beyond
  MACHINE_LOD 48; beyond SHELL_LOD 110 a tower is one textured block (`farShell`, lit windows at night). Ore signs only on
  your floor. Trees are one merged instanced mesh per chunk; land border merged. 69 full towers in view: ~600-700 draw
  calls / ~350k tris (first measurement this round: 2.5-4.3k calls / 3.7-5.5M tris).
- Render distance: server streams "lite" chunks (terrain + tower shell, no machines) out to LITE_R 6 (map view 8) around
  the full AOI; fog 140-380. Bench world builder: scratchpad mkbench.js (75 towers around the Capital).
- Minimap rebuilt: round, turns with your view, per-tile terrain thumbnails (cached per chunk), towers to scale (yours gold
  + house), hubs, players, compass, wheel/+- zoom, click = World Map.
- Ascension restarts the tower at floor 1: floors are LOCAL per ascension (`p.floors`, machines' f); ore + prices use
  `G.absF(asc, f)` = 50*asc + f; floor requirements use the local floor; stars stay on absolute floors. Migration
  `p.localFloors` converts towers ascended under the old numbering (they get a fresh starter line on floor 1).
- Prestige Stars ONLY from Ascending now (`ascendStars` 10 + 5*asc); floor-milestone stars removed (existing stars kept). Quest
  "buy a perk" moved to after the Ascend quest; its slot is now "Build a 20-floor tower".
- Ascension pacing: prices RESTART every set (`setFloor` inside `floorScale`/`costRamp`, callers still pass absF) and each
  set's ores are worth ERA_PRICE_MULT (2.5) x the last, on top of +50%/ascension sell: sim trip 1 ~44d, trip 2 ~12d,
  trip 3 ~5d to floor 50 (user: the second trip must be faster than the first).
- Hub Traders: every district hub (not the Capital) has a stall at `H.market` with 3 daily deals (`G.hubDeals(idx, dayNum)`,
  same for everyone, district specialty keys / boosts / mine, 0-30% off), priced in minutes of production (`dealPrice`),
  once per deal per day (`p.hubBuys`), `hubBuy` handler checks you stand at that stall.
- PS4-era pass: AgX tone mapping; LIVE SKY reflections (`refreshSkyEnv`: sky + sun + ground captured by PMREM every ~10 s,
  mine uses ROOM_ENV); procedural normal maps (`normalTex`: DETAIL_NORMAL grain on every detailMat surface, FLOOR_NORMAL
  tile grooves). Quality tiers: low/medium/high/ULTRA (GTAO ambient occlusion, 4096 shadows, 2x res) / EXTREME (8192
  shadows over 2x area, GTAO 24 samples, 8x MSAA, native res). `VIEW_TIERS` sets machine/shell/ore LOD distances, fog and
  the server lite radius (`farView` -> s.liteR, max 10). Auto never goes above High. Extreme near 69 towers: ~3k calls,
  ~2.5M tris (fine on an RTX 5070 Ti).
- PS2-era pass: every solid std() material (and floors/frame) gets `detailMat`: world-space value-noise wear on colour +
  roughness, and a screen-space BEVEL on box faces (box() geometries carry `aBevel`; thin edge highlight + inner darkening).
  Real RoundedBoxGeometry was tried and cost 9x triangles (4.8M) so it was dropped. box() is now cached + shared: use
  boxRaw() for geometry you transform. Characters have arms + legs on pivots that swing with walking; rounder bushes.

### 2026-11-08 (evening): polish + depth
- Rendering: MSAA x4 render target in the composer (renderer antialias off), lighter bloom at half res, PCF shadows,
  mine torches are emissive only (lantern is the only light, and only exists in the mine), far chunks animate at 1/4 rate.
- Tower Core (ground-floor centre): offline earnings go to `p.vault` and are collected with F; Overdrive lever (2x for
  2 min, 15 min recharge, `p.coreReady`). Replaces the old vault box + raid shield dome.
- Tower Style (G): 29 cosmetics (glass, neon trim, roof toppers, floors, entrance decor), `p.style`, shown to everyone.
- Next floor: console on your top floor + HUD row (click → Tower panel). Floor cost 15000 x 1.6^(f/5) x (1+f/8)^3.
- Mine: 32 layers, richer with depth; endless prestiges (cost x(1+0.5p)x1.025^p, tiers Bronze..Mythic, Eternal N, keys
  every 5/10/50); RuneScape-style Mining skill 1-99 (`G.SKILL_XP`), pickaxes need levels, +1% block value per level.
- Great Works: targets 50M x1.45^i; points 1 + 0.25 per ore step; per-player daily soft cap 5M full then 20%.
- Leaderboard redesigned (medals, level badge, guild tag). `scripts/reset-players.js` resets named players (server stopped).
- Dropper ore signs: floating "Ore · $price each" sprite over every dropper (`oreSigns` in buildMachines); hopper tint and line console header use `G.oreOfFloor` (the old `m.r` was stale). Deployed.
- Fast belts: the server moves a new item up to 4 tiles in the tick it is dropped; client `itemSource` now walks back along the belt to the dropper/upgrader so it slides out of the hopper instead of popping in mid-line.
- Items swallowed by an upgrader/dock mid-tick are kept as `dying` items that slide on to that machine (`itemSink`) before disappearing.
- Upgraders are pass-through: a new item out of an upgrader continues from the dying item that entered it (`sink` key); if none was ever seen (fast belts pass the whole line in one tick) it is traced back to the dropper.
- Floor gate: the next floor needs every line slot on the current top floor bought (`G.topFloorLines`, `me.topLines`); `buildFloor` builds one floor at a time. Quest text: "Fill floor 1 with all 10 lines, then build a second floor"; "Own 10 lines" quest became 15.
- Mine pacing (simulated, scratch sim_mine.js): Mastery is now monotonic (`masteryMult` from `mineMastery`: +2%/rank to Z, then 1+0.5*(m/25)^0.6), so prestiging never lowers the tower boost; Fortune/Greed max 60; prestigeScale 1.04^p; prestigeCost x4 a Z rank; Mining XP x0.4 (`MINE_XP_RATE`). Non-stop: Z 2.7h, P1 3.7h, P10 9h, P50 48h, P100 ~230h, Mining 99 ~100h.
- Crates: "Open all" button (`openAllCrates`: opens every key, legendary first, keys won get opened too, cap 1000) with a grouped summary (`crateAllResult`); crate key counts update live while the modal is open.
- Mine panel: backpack button shows size and price ("🎒 Backpack 64 → 128: 💠 150"), greyed when unaffordable, "maxed" at the cap.
- Boosts menu (J, or click the HUD boost chips / Crates → Boosts): crate boosts go to `p.boostInv` (`"id:mins": count`) instead of starting; `useBoost` starts one, refused while that kind is running. Tower Core Overdrive still starts directly.
- Tower economy v4 (simulated with scratch sim_tower.js, best-play): one ore per floor (x1.3, grade-0 ids kept for old saves),
  `floorScale(f) = (1.3*COST_STEP)^f` with COST_STEP 1.14 drives lines (`200*floorScale(f+n/10)`, no reset between floors),
  upgrades (no more per-dropper surcharge), add-ons and floors (`2400*floorScale`). Base costs x8 after "too fast" feedback.
  Target "a month unboosted to floor 50" (bases x1.5 = line 300/floor 3600, COST_STEP 1.135) so SIDE MODES carry the pace:
  unboosted (tower running nonstop, bought as soon as affordable) floor 2 1.4h, 10 7h, 20 20h, 30 64h, 40 218h,
  50 ~763h (~32 days); x3 tower boost (mine ~P10) 50 ~254h, x9 (~P100) ~85h. New side modes should add tower multipliers. Client upgrade prices now include the floor (they showed floor-1 prices before). Cash rewards (quests,
- Z-fighting pass: camera near 0.25 (mine 0.12) for depth precision; fallback ground -0.25 with positive polygon offset;
- Z-fighting round 2: audit now checks every flat-topped shape (boxes, planes, discs, cylinders) at any height, including
  instanced meshes (per instance). Found + fixed: tower trim bands ended at the same height as the corner posts and crossed
  each other at the corners (bands now 2 cm lower, side bands shorter); duplicate trees on one tile. Sun shadows are
  snapped to shadow-map texels (`placeSun`) so they no longer swim over floors; bias -0.0008 / normalBias 0.045.
- `node scripts/grant-floors.js <save> <name> <floors>`: give a player a finished tower (server stopped; backup written).
  `decal()` / `decalOf()` / `glowDecal()` (negative polygon offset) on hub paving, meteor ring, line ghost, doormat, land
  borders; border side strips shortened so corners no longer overlap; floor tile lines +0.115. `window.__ct.zAudit()` lists
  flat overlapping same-height surfaces; scripts/check.js fails on any (rule in CLAUDE.md).
- QOL pass: ⚡ Complete line / Complete floor (floor version needs the 🔧 Upgrade Station perk, like other bulk buying) (`completeLine`, `completeFloor`, `completeLineBuy`: cheapest-first, floor spreads
  one purchase per line per round, buys missing lines first; `G.lineCompleteCost`, client `floorCompleteCost`), floor-complete
  toast + sound, next-floor ETA on the HUD, right-click an in-world button = max that upgrade, PgUp/PgDn (or ] [) ride your
  own elevator from anywhere in your tower, repeated toasts merge (×N), exact cash on hover, Core vault chip, Keys list in Menu.
- Soundtrack (`public/music.js`, `createMusic`): three songs composed in code and played by a lookahead sequencer with reverb,
  echo and a compressor: day (92 BPM lo-fi: swung drums, Fmaj7-Em7-Dm7-Cmaj7, bass, lead motif), night (74 BPM electric
  piano, bell melody), mine (86 BPM D minor, deep saw bass, plucks with echo). Intro/verse/chorus/break sections, fixed
  motifs on chord tones; crossfades on a bar line when the mood changes (mine / night > 0.55 / day). Menu → Music volume.
- Shader pass: mine voxel shader (`mineVoxelMat`, per-instance `aKind`: pixel grain, bevelled edges, ore veins in stone, gem
  veins glow/pulse), dust motes + flickering torches in the mine (`tickMineFx`), lantern 9. World: foliage sways (`swayMat`),
  glass fresnel rim (`fresnelMat`), belt ore shimmer (`shimmerMat`); all share `SHADER_TIME`.
- Floor requirement v3 (harder): per line Dropper >= Mk IV (+1 every 7 floors), both upgraders at `floorReqUpg` (+1 every 8),
  Export Dock at `floorReqExp` (Lv 2, +1 every 10); `G.floorReqText`. COST_STEP 1.125. Sim (sim_tower4.js): floor 10 3.9h,
  20 15.6h, 30 2.4d, 40 10d, 50 ~44d unboosted, ~15d at x3.
- Graphics pass: ground painted at 8 px/tile with bilinear biome blending (no seams: neighbour tiles via G.tileInfo), grass
  speckle, stone paving + grout on owned/hub land (`paintGround`); two-tier trees in varied greens; bushes, grass tufts,
  flowers on wild land (`groundCover`, Medium+); drifting clouds (`tickClouds`, Medium+); sun disc + glow in the sky shader
  (direction matches the shadows); colour grade + vignette (`gradePass`); PCF soft shadows on High.
- Menu cleaned up (Graphics / Audio / Controls sections, sliders show values) + 💌 Send feedback window (Bug/Idea/Balance/
  Other, 1000 chars, 30 s cooldown, 20/day): server appends to data/feedback.txt; `npm run deploy -- feedback` downloads it.
- Floor gate v2 (anti-AFK-skip): the next floor needs the top floor COMPLETE: all 10 lines `ready` = Dropper >= `floorReqLv(f)`
  (Mk III on floors 1-7, +1 tier every 7 floors, Mk X near the top) and both Ore Upgraders (`G.lineState`, `topFloorReady`,
  `me.topReady`). Line consoles show what each line still needs (green header when ready). COST_STEP 1.13: sim
  (scratch sim_tower3.js) floor 2 44m, 10 4h, 20 16.5h, 30 2.6d, 40 9d, 50 ~38d unboosted, ~13d at x3.
- Look & feel pass: Tower Style (G menu) REMOVED with refunds on load (until repurposed); floor themes instead (every ore
  family of 5 floors tints floors/glass/trim with its ore colour). Machines spring in / bulge on upgrade (`popScale`, `pops`),
  rolling cash counter + -/+ chips (`cashChip`), 10 ore-family shapes with their own glow (`ITEM_SHAPE`, pools fam0..9),
  gilded sparkle, dock coin pop + combo "ding" (`dockPop`, own tower, floor you are on), night stars + warm windows,
  Works sparkle when they gain points, modal open animation, next-floor row fills (--p), generative music (`musicTick`,
  Menu → Music volume, darker in the mine).
- Lines v5: every line is a step up. Ore value x`lineValueMult(slot)` = 1.3^(slot/10) (carried in the item `v`; gilded is now
  the `g` flag), upgrade/add-on prices use `G.linePos(home, m)` = floor + slot/10. Conveyors are no longer bought: `beltTierFor`
  sets them from the dropper level (`syncBelts`, migration `p.beltsAuto`); Mk X is 12 ore/s. Beginner ramp `costRamp`: costs
  x0.25 on floor 1 blending to x1 at floor 12. Sim (scratch sim_tower2.js): first buys every 20-60s, floor 2 44m, 10 4h,
  20 17.5h, 30 2.8d, 50 ~36d unboosted; x3 boost floor 50 ~12d.
- Great Works v4: one-time reset (`W.worksV4`: points, builders, contrib ranks). Profit-split slider in the Works modal
  (`p.workShare` 0..1, default 0% (`worksV5` reset everyone to 0), `workShare` handler): that share of every sale (and offline sale) is taken from cash and
  becomes `workPoints x WORK_POINT_RATE(2) x share x value bonus` points. Capital x2 boost removed. Over the daily 5M, points count 5%.
- Mining feel: blocks break instantly on the client (server confirms; unconfirmed ones return after 1.5s), pixel crack stages
  (`CRACK_TEX`), edge highlight, first-person pickaxe in your pickaxe colour (unlit `shadedMats`, the lantern would blow it out)
  swinging to a rhythm set by block hardness, hit squash + chips, pitch by hardness, gem chime + "+ Diamond" pop, camera kick.
  Server rate-limits each break by its own block (`s.mineLast`). Client warns when the backpack is full instead of swinging.
  Reward cash floors cut to fit (level-up 25*L, crate (50+20*lvl)*mult, daily 40*lvl, streak 50/day, boss 300+100*lvl):
  achievement XP made new players jump 5 levels in a minute and $400*L level-ups bought the whole first floor.
  level-ups, dailies, streak, crates, boss) = max(listed, N s of production `prodRate(p)`); `me.prod` for display.
### 2026-11-08 (redesign v3): deployed
- Removed: raiding (stance, shield, vault cracking, loot), the market (prices, demand, stockpile, warehouse, routes, Buy),
  contracts, Shortage/Flash Sale/Heist events. Ore has a fixed value; Export Docks sell instantly.
- Floor ores: floor f drops `G.oreOfFloor(f)` (one ore per floor: 10 families x 5 grades per 50-floor set, x1.3 each, `G.ORE_LIST`; continuing across
  sets). No ore picker. Line/upgrader/upgrade costs scale with the floor (`G.floorScale`); floor cost x1.15 per floor.
- Prestige: ⭐ Stars (every 10th floor once + `G.ascendStars` per Ascension). Prestige Shop (Z): Lines Menu (B), Upgrade
  Station, Golden Touch, Head Start, Greased Belts, Architect, Night Shift, Line Robot. Without Lines Menu, buying and
  upgrading is only allowed standing in your tower on that floor (`remoteOk` on the server).
- Great Works: pledges. Every shipped ore adds `G.workPoints` to your pledged Work (x2 while you're in the Capital);
  default pledge = the Work with the fewest points, then it sticks. Stage targets 10K x2^i (last one 168B).
- Mine: 💠 Shards are the mine currency (ranks, prestige, pickaxes, backpack, enchants; tokens converted x20).
  First-person mine: walk the rim, drop into the pit, Space jumps, R returns to the top, F at the chest sells.
- Offline earnings now really use the offline rate (settle before the session registers). `npm run check` also fails
  on console errors now.
- Migration `econV3`: stock paid out at base value, Stars credited for floors/ascensions, droppers set to floor ore.
- Ideas next: a wave-based side mode (defend your tower / the Capital), balance pass on floor costs vs income.
### 2026-11-08 (cleanup + depth pass)
- Removed: tech tree (refunded once, `cleanV1`), crafted goods (bought back), old build mode/hotbar/ghost, smelters,
  assemblers, splitters, sorters, importers, chutes, lifts, fences, turrets, World Project. Only dropper / belt / upgrader /
  export dock remain.
- Floor layout: lines now at ROWS [4,8,12,16,20] x X0 [1,14] with a 4-wide centre aisle (`linesV2` moves old lines,
  levels kept). One upgrade console per line (🏭 ➡️ ✨/➕ 📦), fixed, small labels; Upgrade Station is one big console.
- Mine Mastery: +2% tower sell price per mine rank, prestige = 26 ranks (`G.masteryMult`). Leaderboard tabs 💰/⛏️/🏛️.
- Achievements: 27 tiered tracks / 193 tiers (`G.ACH_TRACKS`, `p.ach[track] = tiers reached`, `achV2` reset).
- Quest chain 20 steps; dailies include demand sales and Great Works points. Help rewritten.
- One cursor: crosshair dot only while the mouse is captured; free mouse gets a pointer + info popup over buttons.
- Raids still exist (Contested stance + shield G) but have no base defences. Decide: keep, rework or remove.
### 2026-11-08 (economy v2 + bigger Capital): deployed
- Selling reworked (docks sell instantly, per-ore routes, sell anywhere, +10% at hubs), buying removed, adaptive market,
  🔥 demand rotation, contracts for makeable ores, Great Works replace the World Project (old project effects kept).
- Capital is 4x4 chunks; migration `capitalV2` moves towers off the plaza (soul -> chunk 6,6 and CrabDale -> 6,1 in a test on a
  copy of the cloud save; machines move with them, they get a toast on next login). `econV2` resets market stock once.
- Tested: npm run check, scripted economy tests on a copy of the cloud save, screenshots of the Capital and menus.
- Ideas next: Great Work stage ladder/rewards view, guild contribution leaderboard, seasonal Works that reset.
### 2026-11-08 (cloud): LIVE at https://crazy-tycoon.duckdns.org (Oracle E2.1.Micro, 129.80.79.253, Ubuntu 22.04)
- Added `npm run deploy` (+ setup / upload-save / download-save / status / logs / restart / ssh), `deploy/setup-server.sh`,
  `deploy/deploy.example.json`, `CLOUD-SETUP.txt` (step-by-step for the user). Server shutdown is now graceful on
  SIGTERM too (systemd), same path as the launcher's IPC shutdown.
- Tested locally only: script syntax, packing, and the remote swap logic with stubbed systemctl/npm. Never run
  against a real VM yet: the first real `setup`/`deploy` needs watching.
- setup + first deploy done and verified (HTTPS, WebSocket). Key: C:/Users/PC/.ssh/oracle-tycoon.key (copy of C:/KEY FOR ORACLE).
- World uploaded 2026-11-08 10:07 (players test, soul, CrabDale). THE CLOUD SAVE IS NOW THE REAL WORLD; data/world3.json on the PC
  is a stale copy (local backup: data/backups/world3-before-cloud-upload-*). Don't run npm run online any more. 2 GB swap on the VM.
### 2026-11-08 (later): polish/performance + live updates
- Performance: chunk updates now rebuild only machine meshes (not terrain/tower/signs); old chunk GPU resources are
  freed (`keep` flag + `disposeTree`, was leaking a texture+material per update); button labels use cached sprites;
  per-frame DOM writes go through `setText`/`setHTML` (write only on change); district lookups memoised; no per-
  particle allocations; item interpolation uses the measured packet interval (no stop-and-go over the tunnel);
  pixel ratio capped at 1.5; auto quality can step back up after 20 smooth seconds (max twice).
- Live menus refresh at most ~1.5×/s and never while the mouse is held in the panel (they rebuilt 4×/s and ate clicks).
- Live updates without new links: `npm run online` keeps the tunnel up and restarts only the server on change;
  clients auto-reconnect (retry loop + "Updating the game…" pill) and auto-reload on new client files.
  `npm run check` now also tests a server restart mid-game.
- Not done: a link that survives closing the window/PC restart needs a free Cloudflare account + own domain (named tunnel).
- Players respawn at home after a server restart (position isn't kept); could store it on shutdown.
### 2026-11-07 / 08
- First-person camera (walking), overhead camera kept for the old build mode; World Map view (X / 🌍 Map) with
  server-side view subscription (`view` message, 7×7 chunks around the camera).
- Machine upgrades for everything (dropper Mk I–X with gilded ore, belt tiers, Ore Upgrader, smelter/assembler/
  export/turret levels), physical upgrade buttons on floor pedestals, Upgrade Station on each floor's north wall.
  "Upgrade all" buttons unlock after the first Ascension.
- Factory sim runs 4 sub-steps per tick so faster belts carry more items; items spawn at the machine that made them.
- New players choose their plot (`pickPlot`, locked once they build). Tower floors darker; ceiling glow fixed.
- Towers: 50-floor sets ×5 (250 floors), Ascend resets cash + machines, keeps floors, +50% sell, new ore set
  (Foundation → Radiant → Prismatic → Voidtouched → Celestial). Tower shell is instanced for performance.
- **Build menu replaced by conveyor lines**: 10 fixed line slots per floor (dropper → 7 belts → export), bought from the
  Lines panel (B) or 🛒 pedestals, up to 2 Ore Upgrader add-ons per line. Crafting removed from the tower for now.
  Old towers were refunded once (`linesV1`).
- Fixed: login broken by a load-order bug (TDZ) → added `npm run check`. Plot picker opened blank → fixed.
- Added `npm run online` (backups + server + Cloudflare tunnel) and `npm run check`.

### 2026-11-11: tower chest keys nerfed (deployed 2026-11-11)
- Level-up keys: common every 4 levels (was 2), rare every 10 (was 5), legendary every 50 (was 25), so about half as many. Floors give 40% of a level (FLOOR_XP), which made level keys come too fast.
- Floor Medals: Gold no longer pays a key; Platinum pays a common key, Diamond a rare key. Help text updated.

### 2026-11-11: 🛒 Lines menu (B) rewritten (deployed 2026-11-11; server + client)
- Cause of "buttons barely work": renderModal rebuilt the whole menu on every lineIncome/chunk/me message (~1/s), which ate clicks and shifted buttons.
- Now built once per floor (`buildLines`) and patched in place (`updateLines`, early return in renderModal). Fixed rows for all 10 slots (empty slots show a buy button), fixed-width buttons.
- Per line: ⬆ Dropper (right-click = as far as you can afford), ✨ Upgrader, ⏫ Max (replaced 🔍 Details). Header: floor ◀ / dropdown / ▶ (← → [ ] PgUp PgDn too), floor $/s, medal progress, Buy line, ⏫ Max the whole floor.
- Server: `upgradeMany` scopes `slot` {f, slot} and `floor` {f} (needs the Lines Menu perk or standing on that floor).

### 2026-11-11: SMG recoil, Deep Mine perks, UI cleanup + new hotkeys (deployed 2026-11-11; server + shared + client)
- Recoil: `GUN_KICK.smg` 0.008 → 0.0035 (plasma 0.009), less sideways drift, and `GUN_PUNCH` (smg 0.35, plasma 0.5) scales the per-shot gun/camera jolt.
- Deep Mine perks: 12 new leveled Prison-shop perks (shared `PRISON_SHOP`): Shard Press, Deep Fortune, Steel Grip, Tower Link, Overcharge (+enchant caps, `enchMax`), Lucky Strikes, Combo Master, Scholar, Bot Bay (`botMax`), Bot Firmware (`botLvMax`), Head Start (prestige starts at a higher rank), Token Press (chance of a 2nd token). Hundreds of tokens of sinks for late game.
- Hotkeys (one table: `KEY_MODAL`, `TRAVEL_KEYS`, `KEY_GROUPS` in client.js; also drives the Menu key list and help): B Lines, V Tower (+Medals tab), K Perks, C Crates (+Boosts tab), G Style, P Profile, O Guild, L Works, Tab Leaderboard, M Map; 1 Home (H too), 2 Mine, 3 Basement, 4 Sky Isles, 5 Capital (Basement: 1-5 = guns). Removed: Z, N, X, Y, I, J, K-for-Base. scripts/check.js uses K and M now.
- Toolbar grouped with separators; Base / Medals / Travel buttons removed (Base = Menu → Account, land & logout; Medals = Tower tab).
- Leaderboard: HUD shows top 5 (+ you), clean one-line rows; Tab opens a full board (`renderRanks`) with stat columns; server sends top 20 per board.
- Help rewritten as short cards + key table; long menu descriptions trimmed (tower, crates, boosts, profile, works, style, mine).

### 2026-11-11: Lines menu Max fix (deployed 2026-11-11; server + client)
- ⏫ Max (line) and ⏫ Max the whole floor only raised levels, so a line missing its Ore Upgraders never reached 100%. Now `maxLines(p, f, slots)` in server.js buys missing Ore Upgraders and levels together, always the cheapest next step, until maxed or out of cash. Tested: fresh line 4% → 100%.

### 2026-11-11: Basement guns on Q / E (deployed 2026-11-11; server text + client)
- Q = previous, E = next owned gun (`bsmCycleGun`), so 1-5 are travel keys everywhere (they used to switch guns in the Basement). Q / E no longer turn the camera in the Basement (still do in the world / isles). Gun bar shows Q … E instead of 1-5; key lists, trackpad text and the unlock toast updated.

### 2026-11-11: Lines menu "Buy all" (deployed 2026-11-11; server + client)
- New 🛒 Buy all N button in the Lines menu header (hidden when 0-1 slots are free): server `buyAllLines {f}` fills free slots in order until the floor is full or cash runs out. Tested: fresh floor 1 → 10 lines.

### 2026-11-11: Perks 2.0 + Basement checkpoints-only picker (deployed 2026-11-11; server + shared + client)
- Perks menu (K) has a tab per mode, each with its own currency: 🏙️ Tower ⭐ Stars (`PRESTIGE_SHOP`, p.shop), ⛏️ Mine 🔶 tokens (`PRISON_SHOP`, M.pshop), 🔫 Basement 🔥 Boss Cores (`BSM_SHOP`, b.cshop / b.cores; +1 core the first time each boss floor (every 10th) is beaten, `b.coreAt`), ☁️ Sky Isles ♻️ Rebirth Tokens (`REB_SHOP` +Pet Training, Strong Fingers) + ✨ Stardust Star perks.
- Kept unchanged: Lines Menu (linesMenu) and Auto-Sell (autosell). Tower perks reworked with new ids: ore, drill, gild, build, night, core, mk, belts, study, keys, robot. Mine: botboost → botx (+25%/lv, max 12), new pockets, crystal. Upgrade Station retired: "Upgrade all" consoles are free for everyone.
- One-time migration `p.perksV2` in ensurePlayer: refunds every ⭐ spent on station/sell/headStart/greased/architect/nightShift/lineRobot (`G.OLD_TOWER_PERKS`) and 🔶 on botboost; grants Boss Cores for bosses already beaten (floor(best/10)). Tested: 25 ⭐, 3 🔶, 3 cores refunded/granted.
- Armory → Floors shows only unlocked checkpoints (B1, B6, B11…) plus your saved floor; the free floor-number box is gone and the server (`bsmGoto`) only accepts those.

### 2026-11-11: Mine 3.5 + Rail Rifle rework (deployed 2026-11-11; server + shared + client)
- Bombs and Mine Bots retired (handlers, workshop tabs, HUD row, drones, bot income, Q-to-throw, crate entries, perks botx/botbay/firmware). One-time migration `M.mineV3`: refunds Shards for bots/levels/held bombs and 🔶 for the bot perks; login toast tells the player.
- ⛏️ Prestige Pickaxes (shared PICKAXES 7-11: Void P5, Nova P15, Celestial P30, Eternal P60, Singularity P100; x14-x48 speed, cost `pickCost` = 75% of that prestige's price). breakTime now reads PICKAXES[pick].speed; boss damage caps the pick at x10.
- 📜 Mine Contracts (`MINE_CONTRACTS`, M.ctr {list of 3, done}): blocks, rich ore, deep, combo, procs, lucky, rush, shards. Finishing pays Shards (0.6-1.2x next rank cost), Mining XP, 15% a 🔶 token, a Miner's key every 5th; replaced at once. Workshop → 📜 Contracts tab, mine panel row.
- ⚡ Ore Rush (`RUSH`): every ~2.5-4 min in the mine, 45 s of x3 drops and +50% mining speed (`mineRush` msg). New enchants ⚡ Rush Hour (longer/more often) and 📜 Foreman (+10% contract rewards). Miner's Crate: 📜 contract done for you, ⚡ instant Ore Rush (replace the bomb rewards).
- 🎯 Rail Rifle: 110 dmg, 0.95/s, range 60, pierces everything incl. cover and shields, +30% damage per enemy passed through; thick violet beam with a white core, sparks along it, screen jolt.

### 2026-11-11: Gun rebalance (deployed 2026-11-11; shared + server + client)
- Base stats: Pistol 22 dmg, range 34, +12% crit (precise); SMG 7 dmg, spread 0.075, range 22; Scattergun 16 x8 pellets, 1.2/s, spread 0.15, range 15; Rail Rifle 135 dmg, 1.0/s; Plasma 25 dmg. Base DPS (with crit): pistol 86, SMG 73, Scattergun 161 point-blank, Rail 141 + pierce, Plasma 131 + splash.
- `modCost` base 30 + unlock*0.2 → 50 + unlock*0.002: upgrades cost about the same for every gun (the SMG used to be 27x cheaper to upgrade than the Rail Rifle, which is why it won late game). `bsmCrit(g, id)` adds a gun's own crit bonus.

### 2026-11-11: Guns 3.0 (deployed 2026-11-11; shared + server + client)
- Every gun has its own mechanic (shared GUNS has `role` text shown in the Armory):
  - Pistol (24 dmg): Focus, +12% per hit in a row on the same enemy up to +60% (a miss resets it), +12% crit.
  - SMG (9 dmg, 10/s): heat 0.11/shot, cools 0.55/s, ~18 shots (~2 s) overheat it for 1.5 s; spread grows with heat; damage falls off past 8 m to 45% at 22 m (`gunHeat`, `gunRangeMult`). Heat bar next to the gun bar.
  - Scattergun: +40% damage within 4 m. Rail Rifle and Plasma unchanged (pierce / splash).
- One-time migration `b.gunsV3`: all gun upgrade levels reset to 0 and their Scrap refunded at the OLD prices (`OLD_MODCOST`); login toast tells the player. This also removes the SMG's huge head start from its old cheap upgrades.

### 2026-11-11: Guns 4.0 (deployed 2026-11-11; shared + server + client + sfx)
- Ids kept for saves ('pistol' = Rivet Carbine, 'rifle' = Boom Tube). Guns: Rivet Carbine (new starter: 28 dmg, 3.4/s, accurate, +8% crit, range 42); Steam Spinner (spins up 4 → 15 shots/s over 2.4 s of fire, decays after 0.35 s idle; server and client both track `spin`); Scattergun (as is); Boom Tube (grenade: speed 19, gravity 13, lob, fuse 2.6 s, blows up on enemies / cover / walls / floor, 3.2 m blast, 100% → 45% falloff, shields take 60%; server `bsmNadeStep` / `bsmNadeBoom`, client flies its own copy and the server's `bsmBoom` with `n` = grenade id sets it off); Plasma (as is).
- Upgrades per gun (`GUN_MODSET`, `gunMod`): Carbine dmg/rate/crit · Spinner dmg/spin-up/top speed · Scattergun dmg/rate/choke · Boom Tube dmg/blast radius/reload · Plasma dmg/rate/splash. One-time reset + refund at current prices (`b.gunsV4`, login toast).
- Visuals: first-person models rebuilt from rounded extruded parts (`rboxGeo`) and smooth tubes with clearcoat metal (`gunMat`): red-dot carbine, six-barrel spinner that spins with fire rate, launcher with a turning six-shot drum. Spin meter replaces the SMG heat bar. New sounds: spinner whine rising with spin, Boom Tube thoomp + drum clicks. Heavier punch for the Scattergun / Boom Tube.

### 2026-11-11: The Lab, new crates, tower pacing, milestone cosmetics, Spinner (deployed 2026-11-11; shared + server + client)
- ⚛️ The Lab replaces the Sky Isles (key 4 / toolbar; a menu-based idle mode, runs offline at 25%+): 8 generator tiers where each tier makes the one below (price jumps x1e3..x1e15 every 10 bought, 10 bought doubles it; `LAB_GENS`, `labStep` in server.js every second); ☢️ Meltdown at 1e14 Energy per run → Isotopes (`labMeltGain`), spent on `LAB_SHOP` (also Perks → Lab tab); ⚡ Surge: 20 s client canvas run, cursor breaks drifting nodes for 💾 Data (server caps with `surgeNodesMax`), `LAB_SURGE` upgrades; 🌀 Anomalies while the Lab is open (x7 frenzy / 15 min of Energy / Data). Tower link `labTowerMult` = 1 + 0.15·log10(1 + lifetime Isotopes). Leaderboard "Scientists"; achievements: Isles tracks → Lab tracks. Sim: first Meltdown ~25 min fresh.
- Sky Isles closed (`enterIsle` refuses; code is dormant). One-time `labV1`: Isotopes = 2×rebirths + 25×transcends + 0.5×index, Isle keys → Lab keys, isle boosts removed; login toast.
- Crates: ⚛️ Lab (Surges 12%, Meltdowns), 🤖 Titan (everyone who fights the World Boss), 🏗️ Builder's (per Great Works stage you helped), 📅 Daily (all 3 daily quests), 🌈 Mythic (legendary crates 1.2%, rare 0.15%, achievement tiers IX+). New reward ids: energy, data, isotopes, stars, cores, tokens, works points, legendary/lab/mythic keys.
- Tower pacing: COST_STEP 1.125 → 1.06, and side-mode tower bonuses now ADD (`sideMult`) with slow log growth (mine P10 +87%, P100 +135%; Basement B40 +69%). Sim (scratchpad towersim.js): first Ascension ~190 h pure tower, ~65 h with a typical x3 side bonus.
- Cosmetics: tower shop pieces are FREE, unlocked by a 48-step 🏅 milestone ladder across every mode (`MILESTONES`, `cosUnlocked`, server `claimCos`; `buyTowerCos` aliases it). 12 milestone player rewards + 5 milestone tower pieces; ~110 new crate items (caps, glow tees, striped hoodies, royal capes, halo auras, comets, high-tops, track pants, 9 animated tower pieces).
- Steam Spinner: spin-up 2.4 → 2.0 s and the rate follows sqrt(spin), so most of the speed comes in the first second.

### 2026-11-11: Mobile / touch support (deployed 2026-11-11; client only)
- `TOUCH` (coarse pointer) adds body.touch. Touch UI (#touchUI): left joystick sets WASD (edge = sprint); one finger on the 3D view looks around (or pans the map, two-finger pinch zooms it); a quick tap presses the console button you tapped; right-side buttons jump / use / fire-mine (hold) / auto / aim / ◀▶ guns / slide / dodge, shown per mode. On touch the game aims from the screen centre (`aimLocked`), like pointer lock.
- ☰ opens the toolbar as a pop-up grid, 💬 opens chat. Leaderboard and objective hidden, stats panel and minimap shrink, menus go full-screen with bigger tap targets (Lines and Lab rows re-flow). Viewport: no pinch-zoom, safe-area insets. Tested with Chrome phone emulation (844x390).
