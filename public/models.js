// 📦 Real 3D props (CC0 models from Poly Haven, public/models/<name>/; credits in public/models/CREDITS.txt).
// Each model loads once, the first time a place asks for it, and every copy shares its geometry and textures.
// prop(parent, key, x, y, z, { ry, h, s }) places one right away: an empty group that fills in when the file arrives
// (h = height in metres; otherwise s = scale; default is the model's PROPS height, or its real size when that is null).
// createPropBatch(parent) draws MANY props as instanced meshes (one draw call per model part for the whole batch): the
// streets and tower floors use it. batch.set(id, [{ key, x, y, z, ry, h, s }]), batch.delete(id), batch.update() each frame.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// key: [folder, default height in metres (null = the model's real size)]
export const PROPS = {
  bench:     ['painted_wooden_bench', 0.95],
  crate:     ['wooden_crate_01', 0.62],
  crate2:    ['wooden_crate_02', 0.7],
  tnt:       ['Barrel_01', 1.05],      /* the red explosive barrel */
  bucket:    ['wooden_bucket_01', 0.42],
  planter:   ['planter_box_01', 0.75],
  shrub:     ['shrub_sorrel_01', 0.7],
  fern:      ['fern_02', 0.8],
  firepit:   ['stone_fire_pit', 0.55],
  lantern:   ['wooden_lantern_01', 0.55],
  hammer:    ['sledgehammer_01', 0.95],
  /* streets */
  manhole:   ['water_manhole_cover', null],
  bin:       ['metal_trash_can', null],
  trashbag:  ['trashbag', null],
  utility:   ['utility_box_01', null],
  utility2:  ['utility_box_02', null],
  /* tower floors */
  shelves:   ['steel_frame_shelves_01', 1.9],
  pcrate:    ['plastic_crate_02', null],
  propane:   ['propane_tank', null],
  handtruck: ['hand_truck', null],
  jerrycan:  ['metal_jerrycan_green', null],
  wetsign:   ['WetFloorSign_01', null],
  toolchest: ['metal_tool_chest', 1.0],
  extinguisher: ['korean_fire_extinguisher_01', 0.6],
  rack:      ['worn_metal_rack', 1.8],
  oiltin:    ['oil_tin', null],
  /* casino */
  armchair:  ['ArmChair_01', 0.95],
  sofa:      ['Sofa_01', 0.9],
  register:  ['CashRegister_01', null],
  barstool:  ['bar_chair_round_01', null],
  plant:     ['potted_plant_04', 1.3],
  rtable:    ['round_wooden_table_01', null],
  /* farm */
  picnic:    ['wooden_picnic_table', null],
  wbarrel:   ['wine_barrel_01', 1.0],
  wcan:      ['watering_can_metal_01', 0.35],
  ladder:    ['wooden_ladder', 2.6],
  spade:     ['rusted_spade_01', 1.1],
  seedtray:  ['seeding_tray_01', null],
  compost:   ['compost_bags', null],
  /* the mine camp */
  mcrate:    ['old_military_crate', null],
  ammo:      ['ammo_box', null],
  tyre:      ['old_tyre', null],
  generator: ['portable_generator', null],
  /* 🏭 Kenney Factory Kit (CC0, public/models/kenney-factory): tower floors and tower yards */
  kMachine:  ['kenney-factory/machine.glb', 1.3],
  kMachineW: ['kenney-factory/machine-window.glb', 1.3],
  kMachineF: ['kenney-factory/machine-fortified.glb', 1.4],
  kHopper:   ['kenney-factory/hopper-square.glb', 1.1],
  kSilo:     ['kenney-factory/hopper-high-round.glb', 2.6],
  kScreen:   ['kenney-factory/screen-panel-wide.glb', 1.0],
  kLight:    ['kenney-factory/warning-traffic.glb', 1.5],
  kBox:      ['kenney-factory/box-large.glb', 0.8],
  kBoxS:     ['kenney-factory/box-small.glb', 0.45],
  kPipe:     ['kenney-factory/pipe-large-long.glb', 0.7],
  kCog:      ['kenney-factory/cog-a.glb', 0.25],
  /* 🛣️ Kenney City Kit Roads: street furniture */
  kLamp:     ['kenney-roads/light-curved.glb', 4.6],
  kLamp2:    ['kenney-roads/light-square-double.glb', 4.6],
  kCone:     ['kenney-roads/construction-cone.glb', 0.6],
  kBarrier:  ['kenney-roads/construction-barrier.glb', 0.9],
  kDumpster: ['kenney-roads/dumpster.glb', 1.3],
  kPole:     ['kenney-roads/electricity-pole.glb', 7.5],
  kSignStop: ['kenney-roads/road-sign-stop.glb', 2.4],
  kSignWarn: ['kenney-roads/road-sign-warning.glb', 2.4],
  kSignSt:   ['kenney-roads/road-sign-street.glb', 2.6],
  /* 🏭 Kenney City Kit Industrial: roadside lots */
  kWaterTower: ['kenney-industrial/water-tower.glb', 11],
  kWindmill: ['kenney-industrial/windmill.glb', 13],
  kTankL:    ['kenney-industrial/detail-tank-large.glb', 4.5],
  kTank:     ['kenney-industrial/detail-tank.glb', 2.8],
  kCont1:    ['kenney-industrial/shipping-container-a.glb', 2.6],
  kCont2:    ['kenney-industrial/shipping-container-b.glb', 2.6],
  kCont3:    ['kenney-industrial/shipping-container-c.glb', 2.6],
  kChimney:  ['kenney-industrial/chimney-large.glb', 9],
  kSolar:    ['kenney-industrial/solar-panel-landscape-group.glb', 1.6],
  kBldC:     ['kenney-industrial/building-c.glb', 8],
  kBldF:     ['kenney-industrial/building-f.glb', 9],
  /* 🏃 KayKit Platformer Pack (CC0, Kay Lousberg): Parkour checkpoints, finish, gems and hub dressing */
  pkFlagR:   ['kaykit-platformer/flag_A_red.gltf', 2.4],
  pkFlagG:   ['kaykit-platformer/flag_A_green.gltf', 2.4],
  pkFlagY:   ['kaykit-platformer/flag_A_yellow.gltf', 2.6],
  pkFinish:  ['kaykit-platformer/signage_finish.gltf', null],
  pkFinishW: ['kaykit-platformer/signage_finish_wide.gltf', null],
  pkDiamond: ['kaykit-platformer/diamond_blue.gltf', 0.95],
  pkStar:    ['kaykit-platformer/star_yellow.gltf', 1.1],
  pkCone:    ['kaykit-platformer/cone_yellow.gltf', 0.65],
  pkArrow:   ['kaykit-platformer/signage_arrow_stand_yellow.gltf', 2],
  pkHoop:    ['kaykit-platformer/hoop_blue.gltf', 4.7],
  pkBarrier: ['kaykit-platformer/barrier_2x1x1_red.gltf', 1],
  /* ⛏️ KayKit Resource Bits + RPG Tools Bits (CC0, Kay Lousberg): ore and bars in the mine camp, casino gold, farm logs, harbour gear */
  rGoldBars: ['kaykit-resources/Gold_Bars.gltf', 0.3],
  rGoldStack: ['kaykit-resources/Gold_Bars_Stack_Small.gltf', 0.75],
  rSilverStack: ['kaykit-resources/Silver_Bars_Stack_Small.gltf', 0.75],
  rGoldOre:  ['kaykit-resources/Gold_Nuggets.gltf', 0.4],
  rSilverOre: ['kaykit-resources/Silver_Nuggets.gltf', 0.4],
  rIronOre:  ['kaykit-resources/Iron_Nuggets.gltf', 0.4],
  rCopperOre: ['kaykit-resources/Copper_Nuggets.gltf', 0.4],
  rLogs:     ['kaykit-resources/Wood_Log_Stack.gltf', 1.2],
  rPallet:   ['kaykit-resources/Pallet_Wood_Covered_A.gltf', null],
  tRope:     ['kaykit-tools/rope_bundle_A.gltf', null],
  tBucket:   ['kaykit-tools/bucket_metal.gltf', 0.5],
  /* ⛏️ Kenney Mini Dungeon: the mine */
  dSupport:  ['kenney-dungeon/wood-support.glb', 3.2],
  dBarrel:   ['kenney-dungeon/barrel.glb', 0.95],
  dChest:    ['kenney-dungeon/chest.glb', 0.7],
  dBanner:   ['kenney-dungeon/banner.glb', 2.4],
  dRocks:    ['kenney-dungeon/rocks.glb', 0.9],
  dStones:   ['kenney-dungeon/stones.glb', 0.35],
  dPot:      ['kenney-dungeon/pot.glb', 0.6],
  /* Kenney Blaster Kit (Basement dressing) */
  bCrateM:   ['kenney-blaster/crate-medium.glb', 0.46],
  bCrateW:   ['kenney-blaster/crate-wide.glb', 0.5],
  bCrateS:   ['kenney-blaster/crate-small.glb', 0.42],
  bTarget:   ['kenney-blaster/target-large.glb', 1.1],
  /* Kenney Survival Kit (mine camp) */
  sTent:     ['kenney-survival/tent.glb', 2.3],
  sFire:     ['kenney-survival/campfire-pit.glb', 0.35],
  sFireStand: ['kenney-survival/campfire-stand.glb', 1.0],
  sBench:    ['kenney-survival/workbench.glb', 0.95],
  sAnvil:    ['kenney-survival/workbench-anvil.glb', 1.15],
  sWood:     ['kenney-survival/resource-wood.glb', 0.32],
  sStone:    ['kenney-survival/resource-stone.glb', 0.45],
  sSign:     ['kenney-survival/signpost.glb', 1.7],
  sBedroll:  ['kenney-survival/bedroll.glb', 0.3],
  /* Kenney Car Kit (parked cars; heights = 1.4 x the model, so a car is ~3.6 m long) */
  cSedan:    ['kenney-cars/sedan.glb', 2.03],
  cSedanS:   ['kenney-cars/sedan-sports.glb', 1.75],
  cSuv:      ['kenney-cars/suv.glb', 1.96],
  cTaxi:     ['kenney-cars/taxi.glb', 2.31],
  cVan:      ['kenney-cars/van.glb', 2.03],
  cHatch:    ['kenney-cars/hatchback-sports.glb', 1.75],
  cPolice:   ['kenney-cars/police.glb', 1.96],
  cDelivery: ['kenney-cars/delivery.glb', 3.5],
  cTruck:    ['kenney-cars/truck.glb', 2.03],
  /* Kenney City Kit Suburban (houses in the lots beside the roads; ~5 x the model) */
  hA:        ['kenney-suburban/building-type-a.glb', 4.15],
  hC:        ['kenney-suburban/building-type-c.glb', 5.15],
  hF:        ['kenney-suburban/building-type-f.glb', 5.7],
  hH:        ['kenney-suburban/building-type-h.glb', 3.7],
  hK:        ['kenney-suburban/building-type-k.glb', 5.75],
  hO:        ['kenney-suburban/building-type-o.glb', 5.7],
  hTree:     ['kenney-suburban/tree-large.glb', 4.6],
  hTreeS:    ['kenney-suburban/tree-small.glb', 3.4],
  hPlanter:  ['kenney-suburban/planter.glb', 0.9],
  /* Kenney Graveyard Kit (farm: hay and pumpkins) + Cube Pets (the farm's dog, cat and bunnies) */
  gHay:      ['kenney-graveyard/hay-bale.glb', 0.9],
  gHayB:     ['kenney-graveyard/hay-bale-bundled.glb', 0.92],
  gPumpkin:  ['kenney-graveyard/pumpkin.glb', 0.45],
  gPumpkinT: ['kenney-graveyard/pumpkin-tall.glb', 0.52],
  pDog:      ['kenney-pets/animal-dog.glb', 0.75],
  pCat:      ['kenney-pets/animal-cat.glb', 0.55],
  pBunny:    ['kenney-pets/animal-bunny.glb', 0.6],
  /* 🏙️ KayKit City Builder Bits (CC0, Kay Lousberg): street hydrants, traffic lights, Capital benches and bushes */
  ccHydrant: ['kaykit-city/firehydrant.gltf', 0.8],
  ccTraffic: ['kaykit-city/trafficlight_A.gltf', 3.6],
  ccBench:   ['kaykit-city/bench.gltf', 0.45],   /* a long low bench: 0.45 m tall = 1.8 m long */
  ccBush:    ['kaykit-city/bush.gltf', 1.1],
  /* 🛋️ KayKit Furniture Bits (CC0, Kay Lousberg): the casino lounge, the farm porch, the harbour hut */
  fuLamp:    ['kaykit-furniture/lamp_standing.gltf', 1.85],
  fuShelf:   ['kaykit-furniture/shelf_B_large_decorated.gltf', 0.9],
  fuCabinet: ['kaykit-furniture/cabinet_medium_decorated.gltf', 1.5],
  fuChair:   ['kaykit-furniture/chair_A_wood.gltf', 1.0],
  /* 🏰 more KayKit Dungeon Pack: the mine camp, the prison, the Basement citadel/storeroom, the casino's coins */
  kdTorch:   ['kaykit-dungeon/torch_lit.gltf', 1.3],
  kdKeg:     ['kaykit-dungeon/keg_decorated.gltf', 1.4],
  kdBarrels: ['kaykit-dungeon/barrel_small_stack.gltf', 1.3],
  kdCoins:   ['kaykit-dungeon/coin_stack_large.gltf', 0.5],
  kdCoinsM:  ['kaykit-dungeon/coin_stack_medium.gltf', 0.3],
  kdTrunk:   ['kaykit-dungeon/trunk_large_A.gltf', 0.8],
  /* 🏃 more KayKit Platformer: Parkour hub arches, railings, signs */
  pkArchY:   ['kaykit-platformer/arch_tall_yellow.gltf', 4.7],
  pkRail:    ['kaykit-platformer/railing_straight_padded_blue.gltf', 1.0],
  pkHeart:   ['kaykit-platformer/heart_red.gltf', 0.8],
  pkSignL:   ['kaykit-platformer/signage_arrows_left_yellow.gltf', 1.3],
  pkSignR:   ['kaykit-platformer/signage_arrows_right_yellow.gltf', 1.3],
  pkPower:   ['kaykit-platformer/power_yellow.gltf', 1.0],
  pkBall:    ['kaykit-platformer/ball_red.gltf', 1.4],
  pkFlagC:   ['kaykit-platformer/flag_C_blue.gltf', 3.2],
  /* ⛏️ more KayKit Resource Bits + RPG Tools Bits */
  rFuel:     ['kaykit-resources/Fuel_A_Barrels.gltf', 1.0],
  rFuelB:    ['kaykit-resources/Fuel_B_Barrel.gltf', 1.0],
  rJerry:    ['kaykit-resources/Fuel_A_Jerrycan.gltf', 0.5],
  rParts:    ['kaykit-resources/Parts_Pile_Large.gltf', 0.65],
  rBricks:   ['kaykit-resources/Stone_Bricks_Stack_Large.gltf', 1.1],
  rPlanks:   ['kaykit-resources/Wood_Planks_Stack_Large.gltf', 1.1],
  rCloth:    ['kaykit-resources/Textiles_Stack_Large_Colored.gltf', 0.9],
  rIronStack: ['kaykit-resources/Iron_Bars_Stack_Large.gltf', 1.2],
  rGoldBig:  ['kaykit-resources/Gold_Bars_Stack_Large.gltf', 1.2],
  tAnvil:    ['kaykit-tools/anvil.gltf', 0.8],
  tGrind:    ['kaykit-tools/grindstone.gltf', 1.2],
  tPick:     ['kaykit-tools/pickaxe.gltf', 1.0],
  tShovel:   ['kaykit-tools/shovel.gltf', 1.2],
  tLantern:  ['kaykit-tools/lantern.gltf', 0.45],
  tAxe:      ['kaykit-tools/axe.gltf', 0.8],
  tSaw:      ['kaykit-tools/saw.gltf', 0.3],
  tRope2:    ['kaykit-tools/rope_bundle_B.gltf', null],
  /* 🛸 Quaternius Modular SciFi MegaKit props (CC0; colour maps only, shrunk to 512 px): the Basement neon zone, raid supply drops */
  sfCrate:   ['quaternius-scifi/Prop_Crate3.gltf', 0.9],
  sfChest:   ['quaternius-scifi/Prop_Chest.gltf', 0.7],
  /* 🏢 Quaternius Downtown City MegaKit props (CC0; colour maps only, 512 px): AC units, bollards, big planters */
  dtBollard: ['quaternius-downtown/Prop_Bollard.gltf', 0.9],
};

const loader = new GLTFLoader(), cache = new Map(), ready = new Map(), _box = new THREE.Box3(), _v = new THREE.Vector3();
/* 🎨 stylized look (client.js STYLIZED calls setStylized): the photo-scanned Poly Haven props get their colour map shrunk to
   8x8 (soft colour per part, no photo grain) and lose their normal / roughness / AO maps. Kenney, KayKit and Quaternius are low-poly already. */
let STY = false;
export function setStylized(on) { STY = !!on; }
function flatten(m) {
  const img = m.map && m.map.image;
  if (img && img.width) { const c = document.createElement('canvas'); c.width = c.height = 8; c.getContext('2d').drawImage(img, 0, 0, 8, 8);
    const t = new THREE.CanvasTexture(c); t.colorSpace = m.map.colorSpace; t.flipY = m.map.flipY; t.wrapS = m.map.wrapS; t.wrapT = m.map.wrapT; t.channel = m.map.channel; t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.userData.keep = true; m.map = t; }
  if (m.metalnessMap) m.metalness = 0;   /* the map held the real values (factor is usually 1): without it everything turned to dark metal */
  m.normalMap = m.roughnessMap = m.metalnessMap = m.aoMap = null; m.roughness = Math.max(m.roughness, 0.75); m.needsUpdate = true;
}
const keepAll = (root) => root.traverse((o) => {
  if (!o.isMesh) return;
  o.castShadow = true; o.receiveShadow = true;
  o.geometry.userData.keep = true;   /* shared by every copy: the client's disposeTree must never free it */
  for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
    m.userData.keep = true;
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) if (m[k]) { m[k].userData.keep = true; m[k].anisotropy = 4; }
    if (m.alphaTest > 0) m.alphaTest = 0.5;
  }
});
/* a skinned prop (e.g. the SciFi chest, rigged to open) would vanish when cloned without its skeleton: draw it as a plain mesh
   in its rest pose instead (at rest every bone cancels out, so the bind-pose vertices are exactly what you see) */
function unskin(root) {
  const list = []; root.traverse((o) => { if (o.isSkinnedMesh) list.push(o); });
  for (const o of list) { const m = new THREE.Mesh(o.geometry, o.material); m.name = o.name; m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale); const par = o.parent; par.add(m); par.remove(o); }
}
function load(key) {
  const def = PROPS[key]; if (!def) return Promise.resolve(null);
  if (!cache.has(key)) cache.set(key, loader.loadAsync(/\.gl(b|tf)$/.test(def[0]) ? `models/${def[0]}` : `models/${def[0]}/${def[0]}.gltf`).then((g) => {
    const root = g.scene; unskin(root); keepAll(root); root.updateMatrixWorld(true);
    if (STY && !/\.gl(b|tf)$/.test(def[0])) root.traverse((o) => { if (o.isMesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) flatten(m); });   /* Poly Haven folders only */
    _box.setFromObject(root); const size = _box.getSize(new THREE.Vector3()), centre = _box.getCenter(new THREE.Vector3());
    const subs = []; root.traverse((o) => { if (o.isMesh) subs.push({ geo: o.geometry, mat: o.material, m: o.matrixWorld.clone() }); });
    const t = { root, size, base: new THREE.Vector3(centre.x, _box.min.y, centre.z), subs }; ready.set(key, t); return t;
  }).catch((e) => { console.warn('model failed', key, e && e.message); return null; }));
  return cache.get(key);
}
const scaleOf = (key, t, o) => o.s || ((o.h || PROPS[key][1]) ? (o.h || PROPS[key][1]) / Math.max(0.01, t.size.y) : 1);
/* 🏭 Kenney Factory Kit parts for the machine models (client.js KENNEY): each model's meshes baked into its own space,
   all sharing ONE colormap material, so the machine batches merge them like any other part */
export async function loadKenney(names) {
  const parts = {}; let mat = null;
  await Promise.all(names.map(async (n) => {
    const g = await loader.loadAsync(`models/kenney-factory/${n}.glb`); g.scene.updateMatrixWorld(true); const list = [];
    g.scene.traverse((o) => { if (!o.isMesh) return; const geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld); geo.userData.keep = true; list.push(geo);
      if (!mat) { mat = o.material; mat.userData.keep = true; if (mat.map) { mat.map.userData.keep = true; mat.map.anisotropy = 4; } } });
    parts[n] = list;
  }));
  return { parts, mat };
}
/* 🔫 Kenney Blaster Kit bodies for the Basement guns: { gunId: letter } -> { gunId: scene } (geometry/materials marked keep,
   the client clones them per equip). The barrel points along -z. A model that fails to load is just missing. */
/* one Kenney model (path under public/models), geometry/materials marked keep; null if it fails */
export async function loadModel(path) {
  try {
    const g = await loader.loadAsync(`models/${path}`);
    g.scene.traverse((o) => { if (!o.isMesh) return; o.geometry.userData.keep = true; o.material.userData.keep = true; if (o.material.map) { o.material.map.userData.keep = true; o.material.map.anisotropy = 4; } });
    g.scene.updateMatrixWorld(true); g.scene.userData.bb = new THREE.Box3().setFromObject(g.scene); return g.scene;
  } catch (e) { console.warn('model ' + path + ' did not load', e); return null; }
}
export async function loadBlasters(map) {
  const out = {};
  await Promise.all(Object.entries(map).map(async ([id, c]) => {
    try {
      const g = await loader.loadAsync(`models/kenney-blaster/blaster-${c}.glb`);
      g.scene.traverse((o) => { if (!o.isMesh) return; o.geometry.userData.keep = true; o.material.userData.keep = true; if (o.material.map) { o.material.map.userData.keep = true; o.material.map.anisotropy = 4; } });
      g.scene.updateMatrixWorld(true); g.scene.userData.bb = new THREE.Box3().setFromObject(g.scene); out[id] = g.scene;
    } catch (e) { console.warn('blaster ' + c + ' did not load', e); }
  }));
  return out;
}
/* 👁️ distance culling: props further than the range from the camera aren't drawn at all. Small ones (SMALL) vanish at
   SMALL_K x the range. cullProps(camPos, range) runs a few times a second from the client's main loop. */
const SMALL = new Set(['sWood', 'sStone', 'sFire', 'sBedroll', 'gPumpkin', 'gPumpkinT', 'pBunny', 'pCat', 'hPlanter', 'kCone', 'dStones', 'dPot', 'manhole', 'trashbag', 'oiltin', 'kBoxS', 'jerrycan', 'wetsign', 'pcrate', 'extinguisher', 'bucket', 'lantern', 'hammer', 'wcan', 'spade', 'seedtray', 'ammo', 'register', 'kCog',
  'ccHydrant', 'kdCoinsM', 'rJerry', 'tLantern', 'tSaw', 'pkHeart']), SMALL_K = 0.55;
const holders = new Set(), _w = new THREE.Vector3();
export function cullProps(cam, range) {
  for (const h of holders) {
    if (!h.parent) { holders.delete(h); continue; } if (h.userData.noCull) continue;
    if (!h.userData.wp) { h.updateWorldMatrix(true, false); h.userData.wp = new THREE.Vector3().setFromMatrixPosition(h.matrixWorld); }   /* props never move: measure once */
    const r = SMALL.has(h.userData.prop) ? range * SMALL_K : range;
    h.visible = h.userData.wp.distanceToSquared(cam) < r * r;
  }
}
export function prop(parent, key, x, y, z, o = {}) {
  const holder = new THREE.Group(); holder.position.set(x, y, z); holder.rotation.y = o.ry || 0; holder.userData.prop = key; parent.add(holder); holders.add(holder);
  load(key).then((t) => {
    if (!t || !holder.parent) return;
    const k = scaleOf(key, t, o), c = t.root.clone(true);
    c.traverse((q) => { q.userData.prop = true; }); c.scale.setScalar(k); c.position.copy(_v.copy(t.base).multiplyScalar(-k));   /* bottom centre on the holder */
    holder.add(c);
  });
  return holder;
}

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _M = new THREE.Matrix4(), _B = new THREE.Matrix4(), _P = new THREE.Matrix4();
export function createPropBatch(parent, opts = {}) {
  const sets = new Map(), meshes = new Map(); let dirty = false; const cam = new THREE.Vector3(1e9, 0, 0), at = new THREE.Vector3(1e9, 0, 0); let range = Infinity, rangeAt = -1;
  const rebuild = () => {
    const byKey = new Map(), r2 = range * range, s2 = r2 * SMALL_K * SMALL_K; at.copy(cam); rangeAt = range;
    for (const list of sets.values()) for (const p of list) { const dx = p.x - cam.x, dy = (p.y || 0) - cam.y, dz = p.z - cam.z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > (SMALL.has(p.key) ? s2 : r2)) continue;
      let a = byKey.get(p.key); if (!a) byKey.set(p.key, (a = [])); a.push(p); }
    for (const [key, ms] of meshes) if (!byKey.has(key)) { for (const m of ms.list) { parent.remove(m); m.dispose(); } meshes.delete(key); }
    for (const [key, list] of byKey) {
      const t = ready.get(key); if (!t) continue;
      let ms = meshes.get(key);
      if (!ms || ms.cap < list.length) {
        if (ms) for (const m of ms.list) { parent.remove(m); m.dispose(); }
        const cap = Math.ceil(list.length * 1.5) + 8;
        ms = { cap, list: t.subs.map((sb) => { const m = new THREE.InstancedMesh(sb.geo, sb.mat, cap); m.castShadow = opts.shadow !== false && key !== 'manhole'; m.receiveShadow = true; m.frustumCulled = false; m.userData.prop = true; parent.add(m); return m; }) };
        meshes.set(key, ms);
      }
      list.forEach((p, i) => {
        const k = scaleOf(key, t, p);
        _B.makeTranslation(-t.base.x, -t.base.y, -t.base.z);   /* bottom centre to the origin */
        _P.compose(_p.set(p.x, p.y || 0, p.z), _q.setFromEuler(_e.set(0, p.ry || 0, 0)), _s.set(k, k, k)).multiply(_B);
        t.subs.forEach((sb, j) => { _M.multiplyMatrices(_P, sb.m); ms.list[j].setMatrixAt(i, _M); });
      });
      for (const m of ms.list) { m.count = list.length; m.instanceMatrix.needsUpdate = true; }
    }
  };
  return {
    set(id, list) { sets.set(id, list); dirty = true; for (const p of list) if (!ready.has(p.key)) load(p.key).then(() => { dirty = true; }); },
    delete(id) { if (sets.delete(id)) dirty = true; },
    has: (id) => sets.has(id),
    update(camPos, r) { if (camPos) { cam.copy(camPos); range = r; if (cam.distanceToSquared(at) > 16 || range !== rangeAt) dirty = true; } if (dirty) { dirty = false; rebuild(); } },
  };
}
