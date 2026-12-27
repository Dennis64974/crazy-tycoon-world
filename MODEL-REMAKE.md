# Model remake (Blender) — shared brief for every agent

User, 2026-12-18: "Remake all of the free asset models with Blender. Just make them better… Make it great."
Decisions: only models the game actually loads (86 files, list below), **clean stylized** look, 4 agents.

## The look (style guide)
- Matches the game's STYLIZED pass (NOTES 2026-12-11): clean shapes, soft bevels on every hard edge (bevel modifier,
  2–3 segments, applied), smooth/weighted normals, chunky readable silhouettes that read from across a room and on a phone.
- Materials: flat-colour PBR (Principled BSDF base colour, roughness 0.55–0.85, metallic only on real metal). No photo
  textures. If a texture is unavoidable, ≤ 512 px. Gentle gradient or a second tone instead of noise.
- Palette: warm and saturated but not neon; metals = cool grey 0.55–0.7 with a slightly darker edge colour; wood = warm
  mid-brown; gold = rich yellow-gold, metallic 1, roughness 0.35. Emissive only where something glows (candles, lights,
  screens), strength ≤ 3.
- Budget: small props ≤ 3k triangles, furniture/machines ≤ 8k, vehicles/characters ≤ 15k. Never more than ~2× the
  original unless it is tiny.
- Add the detail the original lacks: proper proportions, panel lines/insets, rims, bolts, handles, trims, small
  secondary shapes. Better than the original at a glance, not just smoother.

## Hard rules (the game must not break)
- **Same file path, name and format** as the original (`.glb` stays `.glb`; a `.gltf` stays `.gltf` + its `.bin`).
- **Same size, pivot/origin and facing** as the original: bounding box within ±5% on each axis, same up/forward axis,
  same origin position. The game places and scales these by file name.
- Keep node/mesh names the game looks up: grep the file name in `public/*.js` and keep any child node names used.
- **Animated/rigged models** (kaykit-skeletons, kenney-graveyard `character-*`, quaternius-aliens): keep the armature,
  bone names, skin weights and every animation clip unchanged. Only rebuild/improve the mesh around the same skeleton
  and the materials. `Rig_Medium_*.glb` are animation libraries: leave them alone. If a rigged one can't be improved
  safely, skip it and say why.
- Back up every original before replacing it: copy to `public/models/_originals/<same path>` (never delete anything).
- Don't touch other agents' packs, `public/models/studio/`, robots, pads or the hand. Don't commit to git. Never touch
  `data/`. Don't deploy.

## How (per model)
1. Stage the original from the PC (`mcp__remote-devices__device_stage_files`), import it in headless Blender in your own
   container folder `/home/claude/remake-<letter>/` (`import bpy`, Blender 5.3 is installed via pip).
2. Rebuild it as a Python script (keep the script: `public/models/_remake_scripts/<pack>/<name>.py` so it can be re-run).
3. Export with the same format; check triangles, bounding box, origin, node names, animations (for rigged).
4. Render a before/after preview (EEVEE or Workbench, same camera, 512×256 side by side) to
   `public/models/_remake_previews/<pack>/<name>.png`.
5. Copy the original to `_originals/`, then the new file over the original path (`device_commit_files`).
6. After each pack: sync changed files into a test copy and run the game check with your ports; look at one in-game
   screenshot of where the pack appears.

## Groups
- **A @remake-a** (ports 4711/9531): kenney-graveyard (18), kenney-survival (2), kenney-industrial windmill, kenney-roads
  dumpster, kenney-suburban planter, kaykit-city bush, trashbag.
- **B @remake-b** (ports 4721/9541): kaykit-dungeon (15), kenney-dungeon (5), kaykit-skeletons (4 characters; the 2 Rig
  files are left alone).
- **C @remake-c** (ports 4731/9551): kenney-factory (9), kaykit-resources (6), kaykit-tools (4).
- **D @remake-d** (ports 4741/9561): kenney-cars (6), quaternius-scifi (7), quaternius-aliens (3).

## The 86 files
models/kaykit-city/bush.gltf · kaykit-dungeon: banner_patternA_red, barrel_large, candle_triple, chest_gold,
coin_stack_large, crates_stacked, keg_decorated, pillar_decorated, rubble_large, shelf_small_candles, sword_shield,
sword_shield_gold, table_medium_decorated_A, torch_mounted, trunk_large_A (.gltf) · kaykit-resources: Fuel_A_Barrels,
Gold_Bars, Gold_Bars_Stack_Large, Iron_Bars_Stack_Large, Pallet_Wood, Parts_Pile_Large (.gltf) · kaykit-skeletons:
Rig_Medium_General, Rig_Medium_MovementBasic, Skeleton_Mage, Skeleton_Minion, Skeleton_Rogue, Skeleton_Warrior (.glb) ·
kaykit-tools: anvil, grindstone, pickaxe, shovel (.gltf) · kenney-cars: police, sedan, suv, taxi, truck, van (.glb) ·
kenney-dungeon: banner, barrel, chest, pot, rocks (.glb) · kenney-factory: button-floor-round, button-floor-square,
hopper-high-square, hopper-round, lever-single, machine, scanner-high, warning-orange, warning-traffic (.glb) ·
kenney-graveyard: candle-multiple, character-ghost, character-keeper, character-skeleton, character-vampire,
character-zombie, coffin, crypt-small, fire-basket, gravestone-broken, gravestone-cross, gravestone-decorative,
gravestone-round, iron-fence, lantern-candle, pillar-obelisk, pine-crooked, urn-round (.glb) · kenney-industrial/windmill,
kenney-roads/dumpster, kenney-suburban/planter, kenney-survival/tent + workbench (.glb) · quaternius-aliens: Alien_Cyclop,
Alien_Oculichrysalis, Alien_Scolitex (.gltf) · quaternius-scifi: Prop_AccessPoint, Prop_Barrel_Large, Prop_Computer,
Prop_Crate3, Prop_Crate4, Prop_ItemHolder, Prop_Light_Floor (.gltf) · trashbag/trashbag.gltf
