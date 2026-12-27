// ⛏️ The Mine's Blender models (public/models/mine/*.glb, sources scripts/blender2/c/). Each file loads once, the first time it is
// asked for. Colours are vertex colours; every model shares the three materials below, so a model is 1-3 draw calls per moving part.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const glowing = (m, k) => { m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `totalEmissiveRadiance *= vColor.rgb * ${k.toFixed(2)};`); }; m.customProgramCacheKey = () => 'mineGlow' + k; return m; };
const std = (o) => { const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, ...o }); m.userData.keep = true; return m; };
export const MINE_MAT = {
  paint: std({ roughness: 0.58 }),
  metal: std({ roughness: 0.36, metalness: 0.45 }),
  glow: glowing(std({ color: 0x333333, emissive: 0xffffff, roughness: 0.4 }), 1.15),
  /* the tool in your hand is right at the headlamp, so it needs darker twins of the three (mine.js sets their colour by depth) */
  toolPaint: std({ roughness: 0.62 }), toolMetal: std({ roughness: 0.4, metalness: 0.45 }), toolGlow: glowing(std({ color: 0x222222, emissive: 0xffffff, roughness: 0.4 }), 1.1),
  nugget: std({ roughness: 0.38, metalness: 0.3 }),                                             // instanced ore pieces, tinted per block
  crystal: glowing(std({ emissive: 0xffffff, roughness: 0.2 }), 0.85),
};
const loader = new GLTFLoader(), cache = new Map();
/* the loaded scene (shared: clone it before you place it), or null when the file is missing */
export function mineModel(name) {
  if (!cache.has(name)) cache.set(name, loader.loadAsync(`models/mine/${name}.glb`).then((g) => {
    g.scene.traverse((o) => { if (!o.isMesh) return; o.geometry.userData.keep = true; o.material = MINE_MAT[o.material.name] || MINE_MAT.paint; o.castShadow = o.receiveShadow = true; o.userData.prop = true; });
    g.scene.updateMatrixWorld(true); return g.scene;
  }).catch((e) => { console.warn('mine model failed', name, e && e.message); return null; }));
  return cache.get(name);
}
/* the same model with the hand-tool materials */
export function toolLook(root) { const T = { paint: 'toolPaint', metal: 'toolMetal', glow: 'toolGlow' }; root.traverse((o) => { if (o.isMesh) for (const k in T) if (o.material === MINE_MAT[k]) { o.material = MINE_MAT[T[k]]; break; } }); return root; }
/* a moving part by its Blender name (a part with two materials is a group) */
export const minePart = (root, name) => root.getObjectByName(name);
/* one geometry of a file with unscaled float vertices (pieces, rocks), for instancing */
export const mineGeo = (root, name) => { const o = root.getObjectByName(name); let g = null; o && o.traverse((q) => { if (!g && q.isMesh) g = q.geometry; }); return g; };
