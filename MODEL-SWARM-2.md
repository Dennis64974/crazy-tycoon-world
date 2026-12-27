# Model swarm 2 (Blender) — shared brief

User, 2026-12-23: "Swarm the entire game with a bunch of agents make all the models better use blender."
Read MODEL-REMAKE.md first (look, style guide, hard rules, how-to). This file wins where they differ.

## Goal
Everything a player sees should look designed: a strong silhouette, one readable idea, bevels, secondary shapes, good colour.
Two kinds of work: (1) **rebuild weak .glb files**; (2) **replace things still built from boxes and cylinders in code** with Blender .glb files.
Spend effort where players look most. If a model is already good, leave it and say so. Better at a glance, not just more triangles.
One family: the studio look of public/models/studio (scripts/make-studio-*-blender.py). Original designs only: no known characters, brands or logos.

## Rules
- Existing .glb: same path, name, size (±5%), origin, facing, node names and animations the code uses. Back up first to public/models/_originals/<path> (skip if a backup exists there; never overwrite a backup).
- New .glb: public/models/<your folder>/name.glb. Load it like the others (PROPS / prop / createPropBatch in public/models.js, cloneGlbMachine in public/pads.js). **The code-built version stays as the fallback while loading or if the file is missing.** Lazy: nothing extra may load before login. Moving parts are separate named nodes, and the existing animation code keeps driving them.
- Budgets (phones!): prop 1.5k triangles, machine/station 4k, centerpiece/vehicle/character 8k. At most 4 materials per file, joined per material so each is one draw call. No textures (flat PBR colours or vertex colours). Usually under 60 KB, never over 200 KB. Repeated things stay instanced or batched. Your share adds at most 1.5 MB in total.
- Don't change gameplay, hitboxes, positions, sizes, prices or the server. No z-fighting (npm run check audits it).
- Python source of every model in scripts/blender2/<letter>/, so it can be re-run. Before/after renders in public/models/_remake_previews/swarm2-<letter>/ (small JPG/PNG, one contact sheet).
- **Judge your own work:** render before/after from the angle and distance the player sees, look at it, and redo what isn't clearly better. Then check it in the game with a screenshot, both a normal and a wide view.
- **Save as you go:** put each finished model or small group on the PC right away, and keep a short status in your TASKS.md claim, so nothing is lost if you are cut off.
- Several agents edit client.js / pads.js: small patches with anchors, re-read before each edit. Never deploy, never touch data/, no git commits. rm is off.
- CHANGELOG: don't add entries; the coordinator writes one for everybody. One NOTES entry per agent.

## Groups
| Agent | Ports | Scope |
|---|---|---|
| **@model-a** | 4841/9661 | **The tower, part 1:** robots (robot-worker, robot-drone, robot-mech), pad machines (dropper, furnace, upgrader, collector), belts, the buy pads themselves, robot kiosk and Capital conveyor, elevator, hall shell and pillars. Code: public/pads.js except theme centerpieces and belt items; conveyor section of client.js. |
| **@model-b** | 4851/9671 | **The tower, part 2:** the 10 theme centerpieces/setpieces, each theme's own machines and decorations, and the items on the belt per theme (public/pads.js "Centerpiece" and "Theme-specific moving items" sections). Every floor should look like a different place. |
| **@model-c** | 4861/9681 | **The Mine:** everything in public/mine.js: outpost stations (Refinery, Gear Forge, Core Terminal, Lift, Contract Board, Talents), lift landings, first-person tools for all 8 tiers, ore veins, geodes, Core Heart, Auto-Drills, satchels, crystals; the mine portal. Plus studio ore-*, pickaxe, shovel, timber-support, anvil. |
| **@model-d** | 4871/9691 | **The city:** studio st-*, ind-*, house-*, car-*, tree-*, bush, planter; Capital landmarks and Great Works, trader stalls, tower exteriors, portals, the raid Vault Bay, solo-raid vault, laser doors, supply drop, drone. |
| **@model-e** | 4881/9701 | **Combat:** guns (studio gun-*, first-person and shop views), Basement props and zone dressing, code-built Basement enemies and bosses (public/bsm-models.js), the World Boss, raid guard robots, blasters. Rigged characters: keep the skeleton and clips. |
| **@model-f** | 4891/9711 | **People and play:** the player body and first-person hand, VIPs (public/vip.js), cosmetics (hats, trails, pets: public/cosmetics.js), Parkour pieces (studio pk-*), crates/chests/coins/bars/keys, remaining indoor props (studio crate-*, barrel-*, shelves, toolchest, workbench, lamps...). |
| **@zfight** | 4901/9721 | **No z-fighting anywhere** (user, 2026-12-23 18:33): an audit of every mode, floor theme, build stage, visit view, city district and .glb file, then fixes. |

## Z-fighting (everybody)
The user wants none anywhere in the game. In your .glb files: no two faces with the same facing in the same plane, nothing flush: insets and trims are at least 1 cm proud (scaled to in-game size), no duplicate or hidden coplanar faces, no flat decals. Check your own exports for overlapping coplanar faces before you save them. @zfight re-checks everything at the end.
