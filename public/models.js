// 📦 Real 3D props (CC0 models from Poly Haven, public/models/<name>/; credits in public/models/CREDITS.txt).
// Each model loads once, the first time a place asks for it, and every copy shares its geometry and textures.
// prop(parent, key, x, y, z, { ry, h, s }) places one right away: an empty group that fills in when the file arrives
// (h = height in metres; otherwise s = scale; default is the model's PROPS height, or its real size when that is null).
// createPropBatch(parent) draws MANY props as instanced meshes (one draw call per model part for the whole batch): the
// streets and tower floors use it. batch.set(id, [{ key, x, y, z, ry, h, s }]), batch.delete(id), batch.update() each frame.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// key: [studio glb path, default height in metres (null = the model's real size)]
export const PROPS = {
  bench:     ['studio/st-bench.glb', 0.95],
  crate:     ['studio/crate-wood.glb', 0.62],
  crate2:    ['studio/crate-metal.glb', 0.7],
  tnt:       ['studio/barrel-red.glb', 1.05],      /* the red explosive barrel */
  lantern:   ['studio/lantern.glb', 0.55],
  hammer:    ['studio/hammer.glb', 0.95],
  /* streets */
  bin:       ['studio/st-bin.glb', 0.95],
  trashbag:  ['studio/st-bin.glb', 0.55],
  utility:   ['studio/k-machine.glb', 1.15],
  utility2:  ['studio/k-screen.glb', 1.1],
  /* tower floors */
  shelves:   ['studio/shelves.glb', 1.9],
  pcrate:    ['studio/crate-plastic.glb', 0.5],
  propane:   ['studio/propane.glb', 0.85],
  handtruck: ['studio/handtruck.glb', 1.15],
  jerrycan:  ['studio/barrel-fuel.glb', 0.55],
  wetsign:   ['studio/wetsign.glb', 0.65],
  toolchest: ['studio/toolchest.glb', 1.0],
  extinguisher: ['studio/extinguisher.glb', 0.6],
  rack:      ['studio/shelves.glb', 1.8],
  oiltin:    ['studio/barrel-fuel.glb', 0.42],
  /* the mine camp */
  mcrate:    ['studio/crate-metal.glb', 0.75],
  ammo:      ['studio/crate-metal.glb', 0.42],
  tyre:      ['studio/k-cog.glb', 0.45],
  generator: ['studio/generator.glb', 1.05],
  /* Studio Factory Props */
  kMachine:  ['studio/k-machine.glb', 1.3],
  kMachineW: ['studio/k-machine.glb', 1.3],
  kMachineF: ['studio/k-machine.glb', 1.4],
  kHopper:   ['studio/k-hopper.glb', 1.1],
  kSilo:     ['studio/k-silo.glb', 2.6],
  kScreen:   ['studio/k-screen.glb', 1.0],
  kLight:    ['studio/st-traffic.glb', 1.5],
  kBox:      ['studio/crate-metal.glb', 0.8],
  kBoxS:     ['studio/crate-plastic.glb', 0.45],
  kPipe:     ['studio/k-pipe.glb', 0.7],
  kCog:      ['studio/k-cog.glb', 0.25],
  /* Studio Street Furniture */
  kLamp:     ['studio/st-lamp.glb', 4.6],
  kLamp2:    ['studio/st-lamp2.glb', 4.6],
  kCone:     ['studio/st-cone.glb', 0.6],
  kBarrier:  ['studio/st-barrier.glb', 0.9],
  kDumpster: ['studio/st-dumpster.glb', 1.3],
  kPole:     ['studio/st-pole.glb', 7.5],
  kSignStop: ['studio/st-sign-stop.glb', 2.4],
  kSignWarn: ['studio/st-sign-warn.glb', 2.4],
  kSignSt:   ['studio/st-sign-warn.glb', 2.6],
  /* Studio Industrial Lots */
  kWaterTower: ['studio/ind-watertower.glb', 11],
  kWindmill: ['studio/ind-windmill.glb', 13],
  kTankL:    ['studio/ind-tank.glb', 4.5],
  kTank:     ['studio/ind-tank.glb', 2.8],
  kCont1:    ['studio/ind-container-a.glb', 2.6],
  kCont2:    ['studio/ind-container-b.glb', 2.6],
  kCont3:    ['studio/ind-container-c.glb', 2.6],
  kChimney:  ['studio/ind-chimney.glb', 9],
  kSolar:    ['studio/ind-solar.glb', 1.6],
  kBldC:     ['studio/ind-building.glb', 8],
  kBldF:     ['studio/ind-building.glb', 9],
  /* Studio Parkour Pack */
  pkFlagR:   ['studio/pk-flag-red.glb', 2.4],
  pkFlagG:   ['studio/pk-flag-green.glb', 2.4],
  pkFlagY:   ['studio/pk-flag-yellow.glb', 2.6],
  pkFinish:  ['studio/pk-finish.glb', 3.9],
  pkFinishW: ['studio/pk-finish.glb', 4.2],
  pkDiamond: ['studio/pk-diamond.glb', 0.95],
  pkStar:    ['studio/pk-star.glb', 1.1],
  pkCone:    ['studio/st-cone.glb', 0.65],
  pkArrow:   ['studio/pk-arrow.glb', 2],
  pkHoop:    ['studio/pk-hoop.glb', 4.7],
  pkBarrier: ['studio/pk-barrier.glb', 1],
  /* Studio Resources & Bars */
  rGoldBars: ['studio/bars-gold.glb', 0.3],
  rSilverStack: ['studio/bars-iron.glb', 0.75],
  rGoldOre:  ['studio/ore-gold.glb', 0.4],
  rSilverOre: ['studio/ore-silver.glb', 0.4],
  rIronOre:  ['studio/ore-iron.glb', 0.4],
  rCopperOre: ['studio/ore-copper.glb', 0.4],
  /* Studio Mine & Underground */
  dSupport:  ['studio/timber-support.glb', 3.2],
  dBarrel:   ['studio/barrel-wood.glb', 0.95],
  dChest:    ['studio/chest-loot.glb', 0.7],
  dBanner:   ['studio/pk-flag-red.glb', 2.4],
  dRocks:    ['studio/rocks.glb', 0.9],
  dStones:   ['studio/rocks.glb', 0.35],
  dPot:      ['studio/barrel-wood.glb', 0.6],
  /* Studio Basement Dressing */
  bCrateM:   ['studio/crate-metal.glb', 0.46],
  bCrateW:   ['studio/crate-metal.glb', 0.5],
  bCrateS:   ['studio/crate-plastic.glb', 0.42],
  bTarget:   ['studio/target-board.glb', 1.1],
  /* Studio Mine Camp */
  sTent:     ['studio/tent.glb', 2.3],
  sFire:     ['studio/campfire.glb', 0.45],
  sFireStand: ['studio/campfire.glb', 0.95],
  sBench:    ['studio/workbench.glb', 0.95],
  sAnvil:    ['studio/anvil.glb', 1.15],
  sWood:     ['studio/planks.glb', 0.32],
  sStone:    ['studio/rocks.glb', 0.45],
  sSign:     ['studio/st-sign-warn.glb', 1.7],
  sBedroll:  ['studio/cloth.glb', 0.3],
  /* Studio Vehicles */
  cSedan:    ['studio/car-sedan.glb', 1.6],
  cSedanS:   ['studio/car-sport.glb', 1.45],
  cSuv:      ['studio/car-suv.glb', 1.8],
  cTaxi:     ['studio/car-taxi.glb', 1.7],
  cVan:      ['studio/car-van.glb', 1.9],
  cHatch:    ['studio/car-sport.glb', 1.5],
  cPolice:   ['studio/car-police.glb', 1.75],
  cDelivery: ['studio/car-van.glb', 2.3],
  cTruck:    ['studio/car-truck.glb', 2.2],
  /* Studio Suburban Houses & Trees */
  hA:        ['studio/house-a.glb', 4.5],
  hC:        ['studio/house-b.glb', 5.2],
  hF:        ['studio/house-c.glb', 5.7],
  hH:        ['studio/house-a.glb', 4.1],
  hK:        ['studio/house-b.glb', 5.6],
  hO:        ['studio/house-c.glb', 5.7],
  hTree:     ['studio/tree-lg.glb', 4.6],
  hTreeS:    ['studio/tree-sm.glb', 3.4],
  hPlanter:  ['studio/planter.glb', 0.9],
  /* Studio City Bits */
  ccHydrant: ['studio/st-hydrant.glb', 0.8],
  ccTraffic: ['studio/st-traffic.glb', 3.6],
  ccBush:    ['studio/bush.glb', 1.1],
  /* Studio Dungeon & Loot */
  kdTorch:   ['studio/torch.glb', 1.3],
  kdKeg:     ['studio/barrel-wood.glb', 1.4],
  kdBarrels: ['studio/barrel-wood.glb', 1.3],
  kdCoinsM:  ['studio/coins.glb', 0.3],
  /* Studio Parkour Hub */
  pkArchY:   ['studio/pk-arch.glb', 4.7],
  pkRail:    ['studio/pk-rail.glb', 1.0],
  pkHeart:   ['studio/pk-heart.glb', 0.8],
  pkSignL:   ['studio/pk-arrow.glb', 1.3],
  pkSignR:   ['studio/pk-arrow.glb', 1.3],
  pkPower:   ['studio/pk-power.glb', 1.0],
  pkFlagC:   ['studio/pk-flag-blue.glb', 3.2],
  /* ⛏️ more KayKit Resource Bits + RPG Tools Bits */
  rFuel:     ['studio/barrel-fuel.glb', 1.0],
  rFuelB:    ['studio/barrel-fuel.glb', 1.0],
  rParts:    ['studio/parts.glb', 0.65],
  rBricks:   ['studio/bricks.glb', 1.1],
  rPlanks:   ['studio/planks.glb', 1.1],
  rCloth:    ['studio/cloth.glb', 0.9],
  rIronStack: ['studio/bars-iron.glb', 1.2],
  rGoldBig:  ['studio/bars-gold.glb', 1.2],
  tGrind:    ['studio/anvil.glb', 1.2],
  tPick:     ['studio/pickaxe.glb', 1.0],
  tShovel:   ['studio/shovel.glb', 1.2],
  /* 🛸 Quaternius Modular SciFi MegaKit props (CC0; colour maps only, shrunk to 512 px): the Basement neon zone, raid supply drops */
  sfCrate:   ['studio/crate-metal.glb', 0.9],
  sfChest:   ['studio/chest-scifi.glb', 0.7],
  /* 🏢 Quaternius Downtown City MegaKit props (CC0; colour maps only, 512 px): AC units, bollards, big planters */
  dtBollard: ['studio/st-bollard.glb', 0.9],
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
/* 🔫 Custom Blender Studio guns for the Basement: { gunId: letter } -> { gunId: scene } (barrel points down -z). */
export async function loadBlasters(map) {
  const out = {};
  await Promise.all(Object.entries(map).map(async ([id, c]) => {
    try {
      const g = await loader.loadAsync(`models/studio/gun-${id}.glb`);
      g.scene.traverse((o) => { if (!o.isMesh) return; o.geometry.userData.keep = true; for (const m of Array.isArray(o.material) ? o.material : [o.material]) { m.userData.keep = true; if (m.map) { m.map.userData.keep = true; m.map.anisotropy = 4; } } });
      g.scene.updateMatrixWorld(true); g.scene.userData.bb = new THREE.Box3().setFromObject(g.scene); out[id] = g.scene;
    } catch (e) { console.warn('studio gun ' + id + ' did not load', e); }
  }));
  return out;
}
/* 👁️ distance culling & lazy loading: props further than the range from the camera aren't drawn at all, and props in
   hidden mode roots (Mine, Basement) or before the first rendered frame don't even fetch their .glb/.gltf until visible. */
const SMALL = new Set(['sWood', 'sStone', 'sFire', 'sBedroll', 'hPlanter', 'kCone', 'dStones', 'dPot', 'trashbag', 'oiltin', 'kBoxS', 'jerrycan', 'wetsign', 'pcrate', 'extinguisher', 'lantern', 'hammer', 'ammo', 'kCog',
  'ccHydrant', 'kdCoinsM', 'pkHeart']), SMALL_K = 0.55;
const holders = new Set();
let _gateOpen = true;
const _gateWaiters = [];
export function deferPropLoads(on) {
  _gateOpen = !on;
  if (_gateOpen) { while (_gateWaiters.length) _gateWaiters.shift()(); }
}
function ancestorsVisible(o) {
  for (let p = o.parent; p; p = p.parent) if (!p.visible) return false;
  return true;
}
function fillProp(holder) {
  const pend = holder.userData._pending; if (!pend) return;
  delete holder.userData._pending;
  const { key, o } = pend;
  load(key).then((t) => {
    if (!t || !holder.parent) return;
    const k = scaleOf(key, t, o), c = t.root.clone(true);
    c.traverse((q) => { q.userData.prop = true; }); c.scale.setScalar(k); c.position.copy(_v.copy(t.base).multiplyScalar(-k));   /* bottom centre on the holder */
    holder.add(c);
  });
}
export function cullProps(cam, range) {
  for (const h of holders) {
    if (!h.parent) { holders.delete(h); continue; }
    if (h.userData.noCull) {
      if (_gateOpen && h.userData._pending && h.visible && ancestorsVisible(h)) fillProp(h);
      continue;
    }
    if (!h.userData.wp) { h.updateWorldMatrix(true, false); h.userData.wp = new THREE.Vector3().setFromMatrixPosition(h.matrixWorld); }   /* props never move: measure once */
    const r = SMALL.has(h.userData.prop) ? range * SMALL_K : range;
    h.visible = h.userData.wp.distanceToSquared(cam) < r * r;
    if (_gateOpen && h.userData._pending && h.visible && ancestorsVisible(h)) fillProp(h);
  }
}
export function prop(parent, key, x, y, z, o = {}) {
  const holder = new THREE.Group(); holder.position.set(x, y, z); holder.rotation.y = o.ry || 0; holder.userData.prop = key; parent.add(holder); holders.add(holder);
  holder.userData._pending = { key, o };
  if (_gateOpen && holder.visible && ancestorsVisible(holder)) fillProp(holder);
  return holder;
}

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _M = new THREE.Matrix4(), _B = new THREE.Matrix4(), _P = new THREE.Matrix4();
export function createPropBatch(parent, opts = {}) {
  const sets = new Map(), meshes = new Map(), queued = new Set(); let dirty = false, waitingGate = false; const cam = new THREE.Vector3(1e9, 0, 0), at = new THREE.Vector3(1e9, 0, 0); let range = Infinity, rangeAt = -1;
  const rebuild = () => {
    const byKey = new Map(), r2 = range * range, s2 = r2 * SMALL_K * SMALL_K; at.copy(cam); rangeAt = range;
    for (const list of sets.values()) for (const p of list) { const dx = p.x - cam.x, dy = (p.y || 0) - cam.y, dz = p.z - cam.z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > (SMALL.has(p.key) ? s2 : r2)) continue;
      let a = byKey.get(p.key); if (!a) byKey.set(p.key, (a = [])); a.push(p); }
    for (const [key, ms] of meshes) if (!byKey.has(key)) { for (const m of ms.list) { parent.remove(m); m.dispose(); } meshes.delete(key); }
    for (const [key, list] of byKey) {
      const t = ready.get(key);
      if (!t) {
        if (!_gateOpen) { if (!waitingGate) { waitingGate = true; _gateWaiters.push(() => { waitingGate = false; dirty = true; }); } }
        else if (!queued.has(key)) { queued.add(key); load(key).then((res) => { if (res) dirty = true; }); }
        continue;
      }
      let ms = meshes.get(key);
      if (!ms || ms.cap < list.length) {
        if (ms) for (const m of ms.list) { parent.remove(m); m.dispose(); }
        const cap = Math.ceil(list.length * 1.5) + 8;
        ms = { cap, list: t.subs.map((sb) => { const m = new THREE.InstancedMesh(sb.geo, sb.mat, cap); m.castShadow = opts.shadow !== false; m.receiveShadow = true; m.frustumCulled = false; m.userData.prop = true; parent.add(m); return m; }) };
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
    set(id, list) { sets.set(id, list); dirty = true; },
    delete(id) { if (sets.delete(id)) dirty = true; },
    has: (id) => sets.has(id),
    update(camPos, r) { if (camPos) { cam.copy(camPos); range = r; if (cam.distanceToSquared(at) > 16 || range !== rangeAt) dirty = true; } if (dirty) { dirty = false; rebuild(); } },
  };
}
