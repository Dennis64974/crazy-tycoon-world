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
};

const loader = new GLTFLoader(), cache = new Map(), ready = new Map(), _box = new THREE.Box3(), _v = new THREE.Vector3();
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
function load(key) {
  const def = PROPS[key]; if (!def) return Promise.resolve(null);
  if (!cache.has(key)) cache.set(key, loader.loadAsync(`models/${def[0]}/${def[0]}.gltf`).then((g) => {
    const root = g.scene; keepAll(root); root.updateMatrixWorld(true);
    _box.setFromObject(root); const size = _box.getSize(new THREE.Vector3()), centre = _box.getCenter(new THREE.Vector3());
    const subs = []; root.traverse((o) => { if (o.isMesh) subs.push({ geo: o.geometry, mat: o.material, m: o.matrixWorld.clone() }); });
    const t = { root, size, base: new THREE.Vector3(centre.x, _box.min.y, centre.z), subs }; ready.set(key, t); return t;
  }).catch((e) => { console.warn('model failed', key, e && e.message); return null; }));
  return cache.get(key);
}
const scaleOf = (key, t, o) => o.s || ((o.h || PROPS[key][1]) ? (o.h || PROPS[key][1]) / Math.max(0.01, t.size.y) : 1);
export function preloadProps(keys) { for (const k of keys) load(k); }
export function prop(parent, key, x, y, z, o = {}) {
  const holder = new THREE.Group(); holder.position.set(x, y, z); holder.rotation.y = o.ry || 0; holder.userData.prop = key; parent.add(holder);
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
  const sets = new Map(), meshes = new Map(); let dirty = false;
  const rebuild = () => {
    const byKey = new Map();
    for (const list of sets.values()) for (const p of list) { let a = byKey.get(p.key); if (!a) byKey.set(p.key, (a = [])); a.push(p); }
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
    update() { if (dirty) { dirty = false; rebuild(); } },
  };
}
