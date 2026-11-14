// 📦 Real 3D props (CC0 models from Poly Haven, public/models/<name>/; credits in public/models/CREDITS.txt).
// Each model loads once, the first time a place asks for it, and every copy shares its geometry and textures.
// prop(parent, key, x, y, z, { ry, h, s }) places one right away: an empty group that fills in when the file arrives
// (h = height in metres; otherwise s = scale; default is the model's PROPS height).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// key: [folder, default height in metres]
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
};

const loader = new GLTFLoader(), cache = new Map(), _box = new THREE.Box3(), _v = new THREE.Vector3();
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
    return { root, size, base: new THREE.Vector3(centre.x, _box.min.y, centre.z) };
  }).catch((e) => { console.warn('model failed', key, e && e.message); return null; }));
  return cache.get(key);
}
export function preloadProps(keys) { for (const k of keys) load(k); }
export function prop(parent, key, x, y, z, o = {}) {
  const holder = new THREE.Group(); holder.position.set(x, y, z); holder.rotation.y = o.ry || 0; holder.userData.prop = key; parent.add(holder);
  load(key).then((t) => {
    if (!t || !holder.parent) return;
    const k = o.s || (o.h || PROPS[key][1]) / Math.max(0.01, t.size.y), c = t.root.clone(true);
    c.traverse((q) => { q.userData.prop = true; }); c.scale.setScalar(k); c.position.copy(_v.copy(t.base).multiplyScalar(-k));   /* bottom centre on the holder */
    holder.add(c);
  });
  return holder;
}
