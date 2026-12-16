// 🔫 Basement 2.0 models: every enemy (procedural low-poly + CC0 characters: Kenney Graveyard Kit, KayKit Skeletons,
// Quaternius Sci-Fi aliens), how each one moves, and each zone's room dressing. client.js calls makeBsmKit(H) once with its
// helpers (std / glow / box / cyl ...) and gets back { makeEnemy, preloadZone, dressZone, ZONE_LOOK }.
// makeEnemy(k) -> { g, A, top, w }: g faces +z, A.tick(dt, t, st) animates it (st: mv moving, busy winding up, under, faded,
// dash, fuse, air), A.die() starts a death animation (returns seconds to keep the corpse), A.setFade(0..1) for ghosts.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const loader = new GLTFLoader(), gcache = new Map();
const keepAll = (root) => root.traverse((o) => { if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = true; o.geometry.userData.keep = true; for (const m of Array.isArray(o.material) ? o.material : [o.material]) { m.userData.keep = true; if (m.map) m.map.userData.keep = true; if (m.isMeshStandardMaterial && m.roughness > 0.88 && m.metalness < 0.1) m.roughness = 0.72; } });
function gltf(path) {
  if (!gcache.has(path)) gcache.set(path, loader.loadAsync('models/' + path).then((g) => { keepAll(g.scene); g.scene.updateMatrixWorld(true); g.bb = new THREE.Box3().setFromObject(g.scene); return g; }).catch((e) => { console.warn('basement model failed', path, e && e.message); return null; }));
  return gcache.get(path);
}
// KayKit characters share one rig: their animations live in two separate files
const KK = 'kaykit-skeletons/', KK_ANIMS = [KK + 'Rig_Medium_General.glb', KK + 'Rig_Medium_MovementBasic.glb'];
let kkClips = null; const kkAnims = () => (kkClips ||= Promise.all(KK_ANIMS.map(gltf)).then((a) => a.flatMap((g) => (g ? g.animations : []))));
// which file + clips + height each character model uses
const CHARS = {
  zombie:   { f: 'kenney-graveyard/character-zombie.glb',   h: 1.75, walk: 'walk', idle: 'idle', atk: 'attack-melee-right', die: 'die', ws: 0.7 },
  skeleton: { f: 'kenney-graveyard/character-skeleton.glb', h: 1.75, walk: 'walk', idle: 'idle', atk: 'holding-right-shoot', die: 'die', ws: 1 },
  ghost:    { f: 'kenney-graveyard/character-ghost.glb',    h: 1.8,  walk: 'walk', idle: 'idle', atk: 'attack-melee-left', die: 'die', ws: 0.8, fade: true },
  vampire:  { f: 'kenney-graveyard/character-vampire.glb',  h: 1.8,  walk: 'sprint', idle: 'idle', atk: 'attack-melee-right', die: 'die', ws: 1 },
  keeper:   { f: 'kenney-graveyard/character-keeper.glb',   h: 4.1,  walk: 'walk', idle: 'idle', atk: 'attack-melee-right', die: 'die', ws: 0.6 },
  minion:   { f: KK + 'Skeleton_Minion.glb',  kk: true, h: 1.7, walk: 'Running_A', idle: 'Idle_A', atk: 'Throw', die: 'Death_A', ws: 1 },
  bmage:    { f: KK + 'Skeleton_Mage.glb',    kk: true, h: 1.8, walk: 'Walking_A', idle: 'Idle_B', atk: 'Use_Item', die: 'Death_B', ws: 1 },
  rogue:    { f: KK + 'Skeleton_Rogue.glb',   kk: true, h: 1.7, walk: 'Running_B', idle: 'Idle_A', atk: 'Throw', die: 'Death_A', ws: 1.1 },
  warrior:  { f: KK + 'Skeleton_Warrior.glb', kk: true, h: 1.9, walk: 'Walking_B', idle: 'Idle_B', atk: 'Interact', die: 'Death_A', ws: 0.9 },
  tyrant:   { f: KK + 'Skeleton_Warrior.glb', kk: true, h: 4.6, walk: 'Walking_C', idle: 'Idle_B', atk: 'Throw', die: 'Death_B', ws: 0.55, tint: '#fde68a' },
  scolitex: { f: 'quaternius-aliens/Alien_Scolitex.gltf',      skin: true, h: 1.1, idle: 'Alien_Idle', ws: 2.4, lean: 0.25 },
  ocul:     { f: 'quaternius-aliens/Alien_Oculichrysalis.gltf', skin: true, h: 1.1, y: 1.0, idle: 'Alien_Idle', ws: 1.6 },
  cyclop:   { f: 'quaternius-aliens/Alien_Cyclop.gltf',         skin: true, h: 1.9, idle: 'Alien_Idle', ws: 1.6, lean: 0.1 },
  empress:  { f: 'quaternius-aliens/Alien_Scolitex.gltf',      skin: true, h: 3.1, idle: 'Alien_Idle', ws: 1.4, lean: 0.15, tint: '#d946ef' },
};
// how each zone dresses the room (client.js applies colours; these are the props and the cover look)
export const ZONE_LOOK = [
  { cover: 'crate',   tall: '#5c5855', top: '#d97706', low: '#785532', stripe: '#fde047' },
  { cover: 'block',   tall: '#334856', top: '#0891b2', low: '#475569', stripe: '#67e8f9' },
  { cover: 'stone',   tall: '#444359', top: '#8b5cf6', low: '#524e4a', stripe: '#c4b5fd' },
  { cover: 'log',     tall: '#523e2a', top: '#84cc16', low: '#6b3e14', stripe: '#bef264' },
  { cover: 'resin',   tall: '#431a4a', top: '#e879f9', low: '#6b1d70', stripe: '#f5d0fe' },
  { cover: 'ice',     tall: '#93c5fd', top: '#e0f2fe', low: '#bae6fd', stripe: '#f8fafc' },
  { cover: 'basalt',  tall: '#242120', top: '#f97316', low: '#3f3a36', stripe: '#fdba74' },
  { cover: 'neon',    tall: '#0c1426', top: '#22d3ee', low: '#1e1b4b', stripe: '#f472b6' },
  { cover: 'stone',   tall: '#6e6863', top: '#e7e5e4', low: '#524e4a', stripe: '#cbd5e1' },
  { cover: 'crystal', tall: '#1a0e2e', top: '#a855f7', low: '#2e1065', stripe: '#d8b4fe' },
];

export function makeBsmKit(H) {
  const { std, glow, box, cyl } = H, sph = (r, w = 14, h = 10, ...a) => new THREE.SphereGeometry(r, w, h, ...a), cone = (r, h, s = 10, ...a) => new THREE.ConeGeometry(r, h, s, ...a);
  const mat = (c, o) => std(c, o || { rough: 0.48, metal: 0.14 }), metal = (c) => std(c, { metal: 0.86, rough: 0.24 }), dull = (c) => std(c, { rough: 0.82, metal: 0.04 });
  const tmat = (c, op = 0.58, em = 0) => new THREE.MeshPhysicalMaterial({ color: c, transparent: true, opacity: op, roughness: 0.12, metalness: 0.04, clearcoat: 0.65, clearcoatRoughness: 0.12, emissive: c, emissiveIntensity: em, depthWrite: false });
  function P(g) { return (geo, m, x = 0, y = 0, z = 0, par = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; par.add(o); return o; }; }
  const grp = (par, x = 0, y = 0, z = 0) => { const o = new THREE.Group(); o.position.set(x, y, z); par.add(o); return o; };
  // a leg / limb that swings from its top: a group at the hip with the part hanging below
  const limb = (par, geo, m, x, y, z, len) => { const L = grp(par, x, y, z), o = new THREE.Mesh(geo, m); o.position.y = -len / 2; o.castShadow = true; o.receiveShadow = true; L.add(o); return L; };
  const eyes = (p, c, x, y, z, s = 0.05) => { for (const sx of [-x, x]) p(sph(s, 10, 8), glow(c, 5.2), sx, y, z); };
  const walkLegs = (legs, t, mv, sp = 10, amp = 0.5) => legs.forEach((L, i) => { L.rotation.x = mv ? Math.sin(t * sp + (i % 2) * Math.PI + (i > 1 ? Math.PI / 2 : 0)) * amp : L.rotation.x * 0.85; });
  const bob = (o, t, a, sp, y0) => { o.position.y = y0 + Math.sin(t * sp) * a; };

  // ---------------- procedural enemies ----------------
  const M = {
    mite(g, p, A, E) { const b = p(sph(0.3), metal('#8a5a2b'), 0, 0.22, 0); b.scale.set(0.9, 0.45, 1.25); p(sph(0.16), metal('#5b3a1c'), 0, 0.24, 0.34).scale.set(1, 0.7, 1); eyes(p, '#ef4444', 0.07, 0.29, 0.46, 0.035);
      for (const x of [-0.06, 0.06]) { const a = p(cyl(0.008, 0.008, 0.3, 4), metal('#3f3f46'), x, 0.38, 0.5); a.rotation.x = 0.9; a.rotation.z = x * 6; }
      for (let i = 0; i < 6; i++) { const s = i < 3 ? -1 : 1, L = limb(g, box(0.03, 0.22, 0.03), metal('#3f3f46'), s * 0.2, 0.25, -0.2 + (i % 3) * 0.2, 0.22); L.rotation.z = s * 0.9; A.legs.push(L); }
      A.tick = (dt, t, st) => { A.legs.forEach((L, i) => { L.rotation.x = st.mv ? Math.sin(t * 30 + i * 2.1) * 0.6 : 0; }); b.position.y = 0.22 + (st.mv ? Math.abs(Math.sin(t * 30)) * 0.02 : 0); }; },
    welder(g, p, A, E) { const body = grp(g, 0, 0.3, 0); const pp = P(body); pp(box(0.55, 0.6, 0.45), metal('#b45309'), 0, 0.45, 0); pp(box(0.42, 0.18, 0.06), glow('#fde047', 4), 0, 0.62, 0.24); pp(cyl(0.11, 0.11, 0.42, 12), metal('#52525b'), 0, 0.5, -0.3);
      pp(cyl(0.2, 0.2, 0.16, 16), dull('#18181b'), 0, -0.08, 0).rotation.z = Math.PI / 2; const arm = grp(body, 0.36, 0.5, 0.05); const ap = P(arm); ap(box(0.1, 0.1, 0.45), metal('#71717a'), 0, 0, 0.2); A.tip = ap(sph(0.05, 8, 6), glow('#7dd3fc', 7), 0, 0, 0.45);
      A.tick = (dt, t, st) => { body.position.y = 0.3 + Math.sin(t * 6) * 0.02; arm.rotation.x = st.busy ? -0.4 : Math.sin(t * 2) * 0.15; A.tip.scale.setScalar(0.7 + Math.random() * 0.8); body.rotation.z = st.mv ? Math.sin(t * 8) * 0.04 : 0; }; },
    hound(g, p, A, E) { const body = grp(g, 0, 0.55, 0), bp = P(body); bp(box(0.42, 0.34, 0.9), metal('#78716c'), 0, 0, 0); bp(box(0.36, 0.3, 0.38), metal('#57534e'), 0, 0.12, 0.55); bp(box(0.3, 0.08, 0.3), metal('#44403c'), 0, -0.02, 0.62);
      eyes(bp, '#fb923c', 0.1, 0.2, 0.74, 0.04); for (const x of [-0.12, 0.12]) bp(cone(0.06, 0.18, 6), metal('#44403c'), x, 0.34, 0.5);
      const tail = bp(cyl(0.025, 0.01, 0.45, 6), metal('#a1a1aa'), 0, 0.12, -0.6); tail.rotation.x = -0.9;
      for (const [x, z] of [[-0.17, 0.32], [0.17, 0.32], [-0.17, -0.32], [0.17, -0.32]]) A.legs.push(limb(g, box(0.09, 0.5, 0.09), metal('#3f3f46'), x, 0.5, z, 0.5));
      A.tick = (dt, t, st) => { walkLegs(A.legs, t, st.mv, 14, 0.7); const crouch = st.busy ? 0.18 : 0; body.position.y += (0.55 - crouch + (st.mv ? Math.abs(Math.sin(t * 14)) * 0.04 : 0) - body.position.y) * Math.min(1, dt * 12); body.rotation.x = st.busy ? 0.18 : 0; tail.rotation.z = Math.sin(t * 9) * 0.4; }; },
    krank(g, p, A, E) { const body = grp(g, 0, 1.2, 0), bp = P(body); bp(cyl(0.85, 0.95, 1.5, 20), metal('#b45309'), 0, 0.7, 0); bp(sph(0.62, 18, 10), std('#facc15', { metal: 0.5, rough: 0.4 }), 0, 1.55, 0).scale.set(1, 0.6, 1);
      bp(box(1.4, 0.12, 1.4), std('#facc15', { metal: 0.5, rough: 0.4 }), 0, 1.5, 0); A.mouth = bp(box(0.9, 0.42, 0.1), glow('#f97316', 4).clone(), 0, 0.75, 0.9); bp(box(0.95, 0.08, 0.06), metal('#27272a'), 0, 0.95, 0.94);
      eyes(bp, '#fde047', 0.28, 1.25, 0.72, 0.09); for (const x of [-0.45, 0.45]) { const st = bp(cyl(0.15, 0.18, 0.9, 12), metal('#3f3f46'), x, 1.7, -0.55); st.userData.stack = true; }
      A.arms = []; for (const s of [-1, 1]) { const a = limb(body, box(0.36, 1.1, 0.36), metal('#52525b'), s * 1.1, 1.1, 0.1, 1.1); const fist = new THREE.Mesh(box(0.6, 0.55, 0.6), metal('#27272a')); fist.position.y = -1.25; a.add(fist); A.arms.push(a); }
      for (const s of [-1, 1]) A.legs.push(limb(g, cyl(0.22, 0.26, 1.2, 10), metal('#3f3f46'), s * 0.5, 1.2, 0, 1.2));
      A.tick = (dt, t, st) => { walkLegs(A.legs, t, st.mv, 5, 0.35); A.arms.forEach((a, i) => { a.rotation.x = st.busy ? -1.2 + Math.sin(t * 20) * 0.1 : (st.mv ? Math.sin(t * 5 + i * Math.PI) * 0.4 : 0); }); A.mouth.material.emissiveIntensity = 3 + Math.sin(t * 7) * 1.5 + (st.busy ? 4 : 0); body.position.y = 1.2 + (st.mv ? Math.abs(Math.sin(t * 5)) * 0.06 : 0); }; },
    blob(g, p, A, E, s = 1) { const m = tmat('#65a30d', 0.72, 0.25), b = p(sph(0.7 * s, 20, 14), m, 0, 0.6 * s, 0); p(sph(0.3 * s, 12, 8), dull('#1a2e05'), 0, 0.55 * s, 0); eyes(p, '#d9f99d', 0.2 * s, 0.8 * s, 0.55 * s, 0.07 * s);
      for (let i = 0; i < 4; i++) p(sph(0.08 * s, 8, 6), tmat('#bef264', 0.8, 0.6), (Math.random() - 0.5) * 0.8 * s, (0.3 + Math.random() * 0.6) * s, (Math.random() - 0.5) * 0.8 * s);
      A.tick = (dt, t, st) => { const w = Math.sin(t * (st.mv ? 9 : 4)) * 0.08; b.scale.set(1 + w, 1 - w, 1 + w); b.position.y = 0.6 * s * (1 - w); }; },
    blobling(g, p, A, E) { M.blob(g, p, A, E, 0.55); },
    leech(g, p, A, E) { const body = grp(g, 0, 1.75, 0), bp = P(body); bp(sph(0.22, 12, 8), mat('#3f6212'), 0, 0, 0.1).scale.set(1, 0.9, 1.3); const ab = bp(sph(0.24, 12, 8), glow('#a3e635', 2.5), 0, -0.05, -0.32); ab.scale.set(0.9, 0.8, 1.5);
      const pr = bp(cyl(0.02, 0.005, 0.4, 5), dull('#1a2e05'), 0, -0.05, 0.48); pr.rotation.x = Math.PI / 2 + 0.3; eyes(bp, '#ef4444', 0.09, 0.07, 0.3, 0.045);
      A.wings = []; for (const s of [-1, 1]) for (const z of [0.12, -0.08]) { const w = grp(body, s * 0.12, 0.12, z), wm = new THREE.Mesh(box(0.55, 0.01, 0.22), tmat('#ecfccb', 0.45, 0.2)); wm.position.x = s * 0.28; w.add(wm); A.wings.push([w, s]); }
      A.tick = (dt, t) => { A.wings.forEach(([w, s], i) => { w.rotation.z = s * Math.sin(t * 60 + i) * 0.6; }); bob(body, t, 0.12, 3, 1.75); }; },
    eel(g, p, A, E) { A.segs = []; const skin = mat('#0e7490', { rough: 0.35, metal: 0.3 }), belly = mat('#a5f3fc', { rough: 0.5 });
      for (let i = 0; i < 6; i++) { const r = 0.26 - i * 0.025, o = p(sph(r, 12, 8), i % 2 ? skin : mat('#155e75', { rough: 0.35, metal: 0.3 }), 0, 0.3, -i * 0.3); A.segs.push(o); }
      const head = grp(g, 0, 1.15, 0.25), hp = P(head); hp(sph(0.3, 14, 10), skin, 0, 0, 0).scale.set(0.9, 0.8, 1.3); hp(box(0.3, 0.06, 0.35), belly, 0, -0.14, 0.18); eyes(hp, '#67e8f9', 0.14, 0.1, 0.25, 0.05);
      for (let i = 0; i < 6; i++) hp(cone(0.025, 0.08, 5), dull('#f1f5f9'), -0.12 + i * 0.05, -0.1, 0.36).rotation.x = Math.PI; A.head = head;
      A.tick = (dt, t, st) => { A.segs.forEach((o, i) => { o.position.x = Math.sin(t * 6 - i * 0.8) * 0.18; o.position.y = 0.25 + Math.max(0, 0.85 - i * 0.2) * (st.busy ? 1.1 : 1); o.position.z = 0.1 - i * 0.22; }); head.position.x = Math.sin(t * 6) * 0.12; head.rotation.x = st.busy ? -0.4 : Math.sin(t * 3) * 0.1; }; },
    maw(g, p, A, E) { const body = grp(g, 0, 1.6, 0), bp = P(body), skin = mat('#0f766e', { rough: 0.4, metal: 0.2 }); bp(sph(1.25, 22, 16), skin, 0, 0.5, -0.2).scale.set(1, 0.95, 1.1);
      A.jaw = grp(body, 0, 0.1, 0.95); const jp = P(A.jaw); jp(new THREE.TorusGeometry(0.6, 0.18, 10, 24), mat('#134e4a'), 0, 0, 0); jp(new THREE.CircleGeometry(0.55, 24), dull('#1c0a0a'), 0, 0, -0.05);
      for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2, tt = jp(cone(0.06, 0.24, 6), dull('#f8fafc'), Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.02); tt.rotation.z = a + Math.PI / 2; tt.rotation.x = 0.4; }
      eyes(bp, '#5eead4', 0.55, 1.1, 0.85, 0.14); A.tent = [];
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, T = grp(g, Math.cos(a) * 0.9, 0.9, Math.sin(a) * 0.9); T.rotation.y = -a; const segs = []; let par = T; for (let j = 0; j < 4; j++) { const s2 = grp(par, j ? 0.32 : 0, 0, 0); s2.add(new THREE.Mesh(sph(0.2 - j * 0.035, 8, 6), skin)); s2.children[0].castShadow = true; segs.push(s2); par = s2; } A.tent.push(segs); }
      A.tick = (dt, t, st) => { A.tent.forEach((segs, i) => segs.forEach((s2, j) => { s2.rotation.z = Math.sin(t * 2.5 + i + j * 0.7) * 0.35 - 0.25; })); A.jaw.scale.setScalar(1 + (st.busy ? 0.25 + Math.sin(t * 18) * 0.06 : Math.sin(t * 2) * 0.05)); body.position.y = 1.6 + Math.sin(t * 1.5) * 0.08; }; },
    puff(g, p, A, E) { const b = p(sph(0.45, 18, 12), mat('#bef264', { rough: 0.7 }), 0, 0.55, 0); for (let i = 0; i < 9; i++) { const a = Math.random() * 6.28, y = Math.random() * 0.7 - 0.2, s2 = p(sph(0.07, 8, 6), glow('#4d7c0f', 1.2), 0, 0, 0); s2.position.set(Math.cos(a) * 0.43 * Math.cos(y), 0.55 + Math.sin(y) * 0.43, Math.sin(a) * 0.43 * Math.cos(y)); }
      eyes(p, '#1a2e05', 0.12, 0.68, 0.4, 0.06); for (const x of [-0.18, 0.18]) A.legs.push(limb(g, cyl(0.05, 0.05, 0.22, 6), dull('#3f6212'), x, 0.2, 0, 0.2)); A.body = b;
      A.tick = (dt, t, st) => { walkLegs(A.legs, t, st.mv, 16, 0.6); const f = st.fuse ? 1 + Math.abs(Math.sin(t * 25)) * 0.25 : 1 + Math.sin(t * 3) * 0.04; b.scale.setScalar(f); }; },
    shroom(g, p, A, E) { p(cyl(0.2, 0.28, 0.8, 12), dull('#f5f5f4'), 0, 0.4, 0); const cap = grp(g, 0, 0.85, 0), cp = P(cap); cp(sph(0.6, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat('#dc2626', { rough: 0.5 }), 0, 0, 0).scale.set(1, 0.7, 1);
      for (let i = 0; i < 7; i++) { const a = i * 0.9, r = i ? 0.38 : 0; cp(sph(0.07, 8, 6), dull('#fef2f2'), Math.cos(a) * r, 0.3 - r * 0.35, Math.sin(a) * r); }
      eyes(p, '#fde047', 0.09, 0.62, 0.21, 0.04); A.cap = cap;
      A.tick = (dt, t, st) => { cap.position.y = 0.85 - (st.busy ? 0.12 : 0) + Math.sin(t * 2) * 0.02; cap.scale.y = st.busy ? 0.8 : 1; }; },
    mossbrute(g, p, A, E) { const body = grp(g, 0, 1.2, 0), bp = P(body), moss = mat('#3f6212', { rough: 0.95 }), rock = dull('#57534e'); bp(sph(0.75, 16, 12), moss, 0, 0.2, 0).scale.set(1.1, 1, 0.9); bp(sph(0.4, 12, 8), moss, 0, 0.75, 0.4);
      for (const s of [-1, 1]) bp(new THREE.DodecahedronGeometry(0.35), rock, s * 0.65, 0.6, 0); eyes(bp, '#facc15', 0.14, 0.82, 0.74, 0.06); for (let i = 0; i < 6; i++) bp(cone(0.08, 0.3, 4), mat('#65a30d'), (Math.random() - 0.5) * 1.2, 0.5 + Math.random() * 0.5, -0.3 + Math.random() * 0.3);
      A.arms = []; for (const s of [-1, 1]) A.arms.push(limb(body, cyl(0.18, 0.24, 1.2, 8), moss, s * 0.85, 0.55, 0.15, 1.2)); for (const s of [-1, 1]) A.legs.push(limb(g, cyl(0.2, 0.22, 0.7, 8), moss, s * 0.35, 0.7, 0, 0.7));
      A.tick = (dt, t, st) => { walkLegs(A.legs, t, st.mv || st.dash, st.dash ? 16 : 6, 0.5); A.arms.forEach((a, i) => { a.rotation.x = st.dash ? -0.8 : Math.sin(t * 6 + i * Math.PI) * (st.mv ? 0.5 : 0.1); }); body.rotation.x = st.dash ? 0.4 : st.busy ? -0.15 : 0; }; },
    spores(g, p, A, E) { p(cyl(0.6, 1.0, 2.6, 16), dull('#e7e5e4'), 0, 1.3, 0); A.caps = []; for (const [y, r, c] of [[2.7, 1.8, '#84cc16'], [3.3, 1.2, '#a3e635'], [3.75, 0.7, '#d9f99d']]) { const c2 = p(sph(r, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(c, { emissive: c, ei: 0.35, rough: 0.6 }), 0, y, 0); c2.scale.y = 0.5; A.caps.push(c2); }
      A.sacs = []; for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; A.sacs.push(p(sph(0.22, 10, 8), glow('#bef264', 2), Math.cos(a) * 1.55, 2.55, Math.sin(a) * 1.55)); }
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, r0 = p(cyl(0.12, 0.25, 1.4, 6), dull('#a8a29e'), Math.cos(a) * 0.9, 0.3, Math.sin(a) * 0.9); r0.rotation.z = Math.cos(a) * 0.9; r0.rotation.x = -Math.sin(a) * 0.9; }
      eyes(p, '#365314', 0.25, 1.9, 0.62, 0.1);
      A.tick = (dt, t, st) => { A.sacs.forEach((s2, i) => s2.scale.setScalar(1 + Math.sin(t * 3 + i) * 0.2 + (st.busy ? 0.3 : 0))); A.caps.forEach((c2, i) => { c2.scale.x = c2.scale.z = 1 + Math.sin(t * 1.5 + i) * 0.04; }); }; },
    imp(g, p, A, E) { const body = grp(g, 0, 0.55, 0), bp = P(body), ice = std('#7dd3fc', { emissive: '#38bdf8', ei: 0.4, rough: 0.15, metal: 0.1 }); bp(new THREE.OctahedronGeometry(0.32), ice, 0, 0, 0).scale.set(1, 1.3, 0.9); bp(new THREE.OctahedronGeometry(0.2), ice, 0, 0.45, 0.05);
      eyes(bp, '#f0f9ff', 0.07, 0.48, 0.17, 0.035); for (const s of [-1, 1]) { const h = bp(cone(0.05, 0.25, 5), ice, s * 0.12, 0.65, 0); h.rotation.z = -s * 0.5; }
      for (const s of [-1, 1]) A.legs.push(limb(g, cyl(0.05, 0.04, 0.35, 5), ice, s * 0.12, 0.35, 0, 0.35)); A.arms = []; for (const s of [-1, 1]) A.arms.push(limb(body, cone(0.06, 0.4, 5), ice, s * 0.3, 0.12, 0.05, 0.4));
      A.tick = (dt, t, st) => { walkLegs(A.legs, t, st.mv, 22, 0.8); A.arms.forEach((a, i) => { a.rotation.x = Math.sin(t * 22 + i * Math.PI) * 0.7; }); body.position.y = 0.55 + (st.mv ? Math.abs(Math.sin(t * 22)) * 0.05 : 0); }; },
    turret(g, p, A, E) { const base = grp(g); const pp = P(base); for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2, l = pp(cyl(0.05, 0.05, 0.9, 6), metal('#94a3b8'), Math.cos(a) * 0.3, 0.35, Math.sin(a) * 0.3); l.rotation.z = Math.cos(a) * 0.5; l.rotation.x = -Math.sin(a) * 0.5; }
      pp(cyl(0.25, 0.3, 0.3, 14), metal('#e2e8f0'), 0, 0.85, 0); A.head = grp(g, 0, 1.15, 0); const hp = P(A.head); hp(sph(0.3, 14, 10), metal('#cbd5e1'), 0, 0, 0); A.core = hp(new THREE.OctahedronGeometry(0.16), glow('#7dd3fc', 5), 0, 0.2, 0);
      A.barrel = hp(cyl(0.07, 0.09, 0.6, 10), metal('#475569'), 0, 0, 0.35); A.barrel.rotation.x = Math.PI / 2; hp(new THREE.TorusGeometry(0.09, 0.02, 6, 14), glow('#bae6fd', 4), 0, 0, 0.66);
      A.tick = (dt, t, st) => { A.core.rotation.y = t * 2; A.core.position.y = 0.22 + Math.sin(t * 3) * 0.03; A.barrel.position.z = 0.35 - (st.shot || 0) * 0.08; }; },
    golem(g, p, A, E) { const body = grp(g, 0, 1.2, 0), bp = P(body), ice = std('#93c5fd', { emissive: '#3b82f6', ei: 0.25, rough: 0.2, metal: 0.1 }); bp(new THREE.DodecahedronGeometry(0.75), ice, 0, 0.1, 0).scale.set(1.1, 1.05, 0.85); bp(new THREE.DodecahedronGeometry(0.38), ice, 0, 0.95, 0.05);
      A.core = bp(sph(0.18, 10, 8), glow('#e0f2fe', 5), 0, 0.15, 0.6); eyes(bp, '#e0f2fe', 0.14, 1.02, 0.32, 0.06);
      for (const s of [-1, 1]) A.legs.push(limb(g, new THREE.DodecahedronGeometry(0.3), ice, s * 0.42, 0.55, 0, 0.5)); A.arm = limb(body, new THREE.DodecahedronGeometry(0.3), ice, -0.95, 0.5, 0.1, 0.8);
      const sh = new THREE.Mesh(box(1.2, 1.6, 0.16), std('#bfdbfe', { emissive: '#60a5fa', ei: 0.35, rough: 0.1, metal: 0.1, opacity: 0.85 })); sh.position.set(0.2, 1.1, 0.75); g.add(sh); A.shieldBits = [sh];
      A.tick = (dt, t, st) => { walkLegs(A.legs, t, st.mv, 5, 0.35); A.arm.rotation.x = st.busy ? -1.6 : -0.2; body.position.y = 1.2 + (st.mv ? Math.abs(Math.sin(t * 5)) * 0.05 : 0); A.core.material.emissiveIntensity = 4 + Math.sin(t * 4); }; },
    colossus(g, p, A, E) { const body = grp(g, 0, 2.2, 0), bp = P(body), ice = std('#7dd3fc', { emissive: '#0284c7', ei: 0.3, rough: 0.15, metal: 0.1 }), deep = std('#0c4a6e', { rough: 0.3, metal: 0.4 });
      bp(new THREE.DodecahedronGeometry(1.15), deep, 0, 0.3, 0).scale.set(1.2, 1.1, 0.9); for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2, c2 = bp(cone(0.18, 1.0 + (i % 3) * 0.4, 6), ice, Math.cos(a) * 0.95, 1.0 + (i % 2) * 0.2, Math.sin(a) * 0.6 - 0.2); c2.rotation.z = -Math.cos(a) * 0.5; c2.rotation.x = Math.sin(a) * 0.3; }
      A.eye = bp(sph(0.32, 16, 12), glow('#e0f2fe', 7), 0, 0.85, 0.95); bp(new THREE.TorusGeometry(0.42, 0.07, 8, 24), ice, 0, 0.85, 0.95);
      A.arms = []; for (const s of [-1, 1]) { const a = limb(body, new THREE.DodecahedronGeometry(0.42), ice, s * 1.45, 0.8, 0, 1.5); const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55), deep); fist.position.y = -1.6; a.add(fist); A.arms.push(a); }
      for (const s of [-1, 1]) A.legs.push(limb(g, cyl(0.38, 0.45, 1.6, 8), deep, s * 0.65, 1.6, 0, 1.6));
      A.tick = (dt, t, st) => { walkLegs(A.legs, t, st.mv, 3.5, 0.3); A.arms.forEach((a, i) => { a.rotation.x = st.busy ? -0.5 : Math.sin(t * 3.5 + i * Math.PI) * 0.3; a.rotation.z = (i ? -1 : 1) * (st.busy ? 0.5 : 0.1); }); A.eye.material.emissiveIntensity = 5 + (st.busy ? 6 : 0) + Math.sin(t * 6); }; },
    ember(g, p, A, E) { const core = grp(g, 0, 1.45, 0), cp = P(core); A.orb = cp(sph(0.24, 14, 10), glow('#fde047', 6), 0, 0, 0); A.fl = []; for (let i = 0; i < 6; i++) { const f = cp(cone(0.14, 0.5, 6), std('#f97316', { emissive: '#ea580c', ei: 4, opacity: 0.8 }), 0, 0, 0); f.rotation.set((Math.random() - 0.5) * 1.2, 0, (Math.random() - 0.5) * 1.2); A.fl.push(f); }
      eyes(cp, '#7c2d12', 0.08, 0.04, 0.2, 0.04);
      A.tick = (dt, t, st) => { A.fl.forEach((f, i) => { f.scale.setScalar(0.8 + Math.random() * 0.5); f.position.y = 0.15 + Math.sin(t * 20 + i) * 0.05; }); bob(core, t, 0.15, 4, 1.45); A.orb.scale.setScalar(st.fuse ? 1 + Math.abs(Math.sin(t * 30)) * 0.6 : 1); }; },
    slug(g, p, A, E) { A.segs = []; const rock = std('#292524', { rough: 0.9 }), lava = glow('#f97316', 3.5); for (let i = 0; i < 4; i++) { const o = p(sph(0.42 - i * 0.06, 14, 10), rock, 0, 0.32, 0.35 - i * 0.38); o.scale.set(1, 0.75, 1.1); A.segs.push(o); p(box(0.05, 0.02, 0.5 - i * 0.08), lava, 0, 0.62 - i * 0.04, 0.35 - i * 0.38); }
      for (const s of [-1, 1]) { const st = p(cyl(0.03, 0.03, 0.35, 5), rock, s * 0.12, 0.75, 0.55); st.rotation.z = s * 0.3; p(sph(0.06, 8, 6), glow('#fde047', 6), s * 0.17, 0.92, 0.55); }
      A.tick = (dt, t, st) => { A.segs.forEach((o, i) => { o.scale.y = 0.75 + Math.sin(t * 5 - i) * (st.mv ? 0.1 : 0.03); }); }; },
    ashknight(g, p, A, E) { const body = grp(g, 0, 0.85, 0), bp = P(body), iron = metal('#292524'), lava = glow('#f97316', 4); bp(box(0.7, 0.8, 0.45), iron, 0, 0.45, 0); bp(box(0.5, 0.45, 0.45), iron, 0, 1.05, 0); bp(box(0.42, 0.05, 0.04), lava, 0, 1.1, 0.24); bp(box(0.06, 0.6, 0.04), lava, 0, 0.45, 0.24);
      for (const s of [-1, 1]) bp(cone(0.08, 0.35, 6), iron, s * 0.22, 1.38, 0).rotation.z = -s * 0.4; for (const s of [-1, 1]) A.legs.push(limb(g, box(0.22, 0.85, 0.26), iron, s * 0.2, 0.85, 0, 0.85));
      const sh = new THREE.Mesh(box(1.0, 1.5, 0.1), metal('#7c2d12')); sh.position.set(0, 1.15, 0.55); g.add(sh); const em = new THREE.Mesh(box(0.3, 0.3, 0.02), lava); em.position.set(0, 1.25, 0.61); em.rotation.z = Math.PI / 4; g.add(em); A.shieldBits = [sh, em];
      A.tick = (dt, t, st) => { walkLegs(A.legs, t, st.mv || st.dash, st.dash ? 16 : 7, 0.4); body.rotation.x = st.dash ? 0.3 : 0; }; },
    titan(g, p, A, E) { const body = grp(g, 0, 2.1, 0), bp = P(body), rock = std('#1c1917', { rough: 0.95 }), lava = glow('#f97316', 4); bp(new THREE.DodecahedronGeometry(1.2), rock, 0, 0.4, 0).scale.set(1.25, 1.1, 0.95); A.chest = bp(sph(0.45, 14, 10), lava.clone(), 0, 0.5, 0.85);
      bp(new THREE.DodecahedronGeometry(0.55), rock, 0, 1.55, 0.25); eyes(bp, '#fde047', 0.2, 1.62, 0.72, 0.1); for (const s of [-1, 1]) { const h = bp(cone(0.18, 0.9, 6), rock, s * 0.45, 2.05, 0.1); h.rotation.z = -s * 0.6; }
      for (let i = 0; i < 10; i++) bp(box(0.05, 0.03, 0.4 + Math.random() * 0.5), lava, (Math.random() - 0.5) * 2, Math.random() * 1.4 - 0.2, 0.9 + Math.random() * 0.05).rotation.z = Math.random() * 3;
      A.arms = []; for (const s of [-1, 1]) { const a = limb(body, new THREE.DodecahedronGeometry(0.5), rock, s * 1.55, 0.9, 0, 1.4); const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65), rock); fist.position.y = -1.6; a.add(fist); const fl = new THREE.Mesh(sph(0.3, 8, 6), lava); fl.position.set(0, -1.6, 0.4); a.add(fl); A.arms.push(a); }
      for (const s of [-1, 1]) A.legs.push(limb(g, new THREE.DodecahedronGeometry(0.6), rock, s * 0.7, 1.3, 0, 1.2));
      A.tick = (dt, t, st) => { walkLegs(A.legs, t, st.mv || st.dash, st.dash ? 9 : 4, 0.35); A.arms.forEach((a, i) => { a.rotation.x = st.dash ? -1.3 : st.busy ? -2.2 : Math.sin(t * 4 + i * Math.PI) * 0.3; }); A.chest.material.emissiveIntensity = 4 + Math.sin(t * 5) * 2 + (st.busy ? 4 : 0); body.rotation.x = st.dash ? 0.35 : 0; }; },
    glitch(g, p, A, E) { const core = grp(g, 0, 1.7, 0), cp = P(core); A.outer = cp(new THREE.BoxGeometry(0.6, 0.6, 0.6), new THREE.MeshBasicMaterial({ color: '#22d3ee', wireframe: true }), 0, 0, 0); A.inner = cp(box(0.32, 0.32, 0.32), glow('#06b6d4', 3), 0, 0, 0); cp(box(0.16, 0.06, 0.02), glow('#f0abfc', 6), 0, 0.04, 0.17);
      A.tick = (dt, t) => { A.outer.rotation.set(t * 1.3, t * 0.9, 0); A.inner.rotation.set(-t * 2, t * 2.5, 0); core.position.set(Math.random() < 0.06 ? (Math.random() - 0.5) * 0.25 : 0, 1.7 + Math.sin(t * 3) * 0.1, 0); }; },
    laser(g, p, A, E) { p(cone(0.55, 0.7, 4), metal('#1e1b4b'), 0, 0.35, 0).rotation.y = Math.PI / 4; p(cyl(0.12, 0.12, 0.5, 8), metal('#312e81'), 0, 0.9, 0); A.head = grp(g, 0, 1.3, 0); const hp = P(A.head); hp(new THREE.OctahedronGeometry(0.3), std('#f472b6', { emissive: '#db2777', ei: 1, metal: 0.4, rough: 0.2 }), 0, 0, 0);
      A.lens = hp(sph(0.11, 10, 8), glow('#fdf2f8', 6), 0, 0, 0.27); for (const s of [-1, 1]) hp(box(0.06, 0.06, 0.4), metal('#4c1d95'), s * 0.2, 0, 0.1);
      A.tick = (dt, t, st) => { A.lens.material.emissiveIntensity = st.busy ? 6 + Math.sin(t * 40) * 4 : 3; A.head.children[0].rotation.y = t * 1.5; }; },
    wraith(g, p, A, E) { const body = grp(g, 0, 0.2, 0), bp = P(body), cloak = std('#1e1b4b', { rough: 0.9 }); bp(cone(0.55, 1.6, 10, 1, true), cloak, 0, 0.9, 0); bp(sph(0.27, 12, 10), cloak, 0, 1.7, 0);
      const face = bp(new THREE.PlaneGeometry(0.32, 0.3), new THREE.MeshBasicMaterial({ color: '#a855f7', transparent: true, opacity: 0.9 }), 0, 1.7, 0.27); A.face = face; eyes(bp, '#f0abfc', 0.07, 1.74, 0.29, 0.04);
      A.arms = []; for (const s of [-1, 1]) A.arms.push(limb(body, cone(0.12, 0.8, 6), cloak, s * 0.42, 1.35, 0.1, 0.8));
      A.tick = (dt, t, st) => { bob(body, t, 0.1, 2.5, 0.2); A.arms.forEach((a, i) => { a.rotation.x = st.dash ? -1.4 : -0.3 + Math.sin(t * 3 + i) * 0.2; }); face.material.opacity = 0.6 + Math.random() * 0.4; }; },
    overclock(g, p, A, E) { const core = grp(g, 0, 1.9, 0), cp = P(core); A.ball = cp(sph(0.95, 24, 18), std('#0f172a', { metal: 0.9, rough: 0.2 }), 0, 0, 0); A.eye = cp(sph(0.42, 18, 12), glow('#22d3ee', 5).clone(), 0, 0, 0.7); cp(sph(0.18, 10, 8), glow('#ffffff', 8), 0, 0, 1.05);
      A.rings = []; for (let i = 0; i < 3; i++) { const r0 = cp(new THREE.TorusGeometry(1.3 + i * 0.22, 0.05, 6, 48), glow(i === 1 ? '#f472b6' : '#22d3ee', 3), 0, 0, 0); r0.rotation.x = i * 0.9; A.rings.push(r0); }
      p(cyl(1.0, 1.3, 0.5, 6), metal('#1e293b'), 0, 0.25, 0); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; const c2 = p(box(0.12, 0.9, 0.12), metal('#334155'), Math.cos(a) * 0.9, 0.7, Math.sin(a) * 0.9); c2.rotation.z = Math.cos(a) * 0.3; c2.rotation.x = -Math.sin(a) * 0.3; }
      A.tick = (dt, t, st) => { A.rings.forEach((r0, i) => { r0.rotation.y = t * (0.6 + i * 0.4) * (st.busy ? 3 : 1); r0.rotation.z = t * 0.3 * (i + 1); }); A.eye.material.emissiveIntensity = 4 + Math.sin(t * 8) * 2 + (st.busy ? 5 : 0); core.position.y = 1.9 + Math.sin(t * 1.4) * 0.1; }; },
    voidmite(g, p, A, E, s = 1) { const core = grp(g, 0, 0.45 * s, 0), cp = P(core); cp(sph(0.3 * s, 12, 10), std('#0f0a1a', { metal: 0.6, rough: 0.3 }), 0, 0, 0); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, sp = cp(cone(0.06 * s, 0.3 * s, 5), glow('#7c3aed', 2), Math.cos(a) * 0.28 * s, Math.sin(a * 2) * 0.1 * s, Math.sin(a) * 0.28 * s); sp.rotation.z = -Math.PI / 2; sp.rotation.y = -a; }
      eyes(cp, '#e9d5ff', 0.08 * s, 0.06 * s, 0.26 * s, 0.04 * s); A.tick = (dt, t, st) => { core.rotation.y = t * 3; core.position.y = 0.45 * s + (st.mv ? Math.abs(Math.sin(t * 18)) * 0.12 * s : 0); }; },
    voidling(g, p, A, E) { M.voidmite(g, p, A, E, 0.6); },
    rifteye(g, p, A, E) { const core = grp(g, 0, 1.8, 0), cp = P(core); cp(sph(0.5, 20, 14), std('#f5f3ff', { rough: 0.3 }), 0, 0, 0); A.iris = cp(sph(0.26, 14, 10), glow('#a855f7', 3).clone(), 0, 0, 0.32); A.iris.scale.z = 0.4; cp(sph(0.11, 10, 8), dull('#020617'), 0, 0, 0.44);
      cp(new THREE.TorusGeometry(0.52, 0.06, 8, 24), std('#4c1d95', { rough: 0.5 }), 0, 0, 0.05); A.tent = []; for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2, T = limb(core, cyl(0.05, 0.015, 0.9, 5), std('#581c87', { rough: 0.6 }), Math.cos(a) * 0.25, -0.35, Math.sin(a) * 0.25 - 0.1, 0.9); A.tent.push(T); }
      A.tick = (dt, t, st) => { bob(core, t, 0.15, 2, 1.8); A.tent.forEach((T, i) => { T.rotation.x = Math.sin(t * 3 + i) * 0.4; T.rotation.z = Math.cos(t * 2.5 + i) * 0.3; }); A.iris.material.emissiveIntensity = st.busy ? 7 + Math.sin(t * 30) * 3 : 3; }; },
    nullknight(g, p, A, E) { const body = grp(g, 0, 0.9, 0), bp = P(body), armor = std('#1e1033', { metal: 0.8, rough: 0.3 }), rune = glow('#a855f7', 4); bp(box(0.75, 0.85, 0.48), armor, 0, 0.5, 0); bp(box(0.5, 0.48, 0.48), armor, 0, 1.15, 0); bp(box(0.4, 0.05, 0.04), rune, 0, 1.18, 0.25);
      for (const s of [-1, 1]) bp(sph(0.25, 10, 8), armor, s * 0.5, 0.95, 0); for (let i = 0; i < 4; i++) bp(box(0.03, 0.25, 0.02), rune, -0.2 + i * 0.13, 0.5, 0.25);
      A.sword = limb(body, box(0.1, 1.4, 0.04), std('#c4b5fd', { emissive: '#7c3aed', ei: 1.5, metal: 0.9, rough: 0.2 }), 0.55, 0.7, 0.25, 1.4); for (const s of [-1, 1]) A.legs.push(limb(g, box(0.24, 0.9, 0.28), armor, s * 0.2, 0.9, 0, 0.9));
      A.tick = (dt, t, st) => { walkLegs(A.legs, t, st.mv || st.dash, st.dash ? 16 : 7, 0.4); A.sword.rotation.x = st.dash ? -1.5 : st.busy ? -2.4 : -0.5; }; },
    herald(g, p, A, E) { const body = grp(g, 0, 1.0, 0), bp = P(body), robe = std('#1e1033', { rough: 0.85 }); bp(cone(0.9, 2.6, 14, 1, true), robe, 0, 1.3, 0); bp(sph(0.42, 16, 12), robe, 0, 2.8, 0); A.face = bp(sph(0.28, 12, 10), glow('#c084fc', 5).clone(), 0, 2.78, 0.2); A.face.scale.z = 0.5;
      A.halos = []; for (let i = 0; i < 3; i++) { const r0 = bp(new THREE.TorusGeometry(0.75 + i * 0.35, 0.04, 6, 48), glow(i % 2 ? '#e879f9' : '#8b5cf6', 3), 0, 3.0, -0.25); r0.rotation.x = Math.PI / 2 + i * 0.25; A.halos.push(r0); }
      A.orbs = []; for (let i = 0; i < 6; i++) A.orbs.push(bp(sph(0.14, 10, 8), glow('#a78bfa', 6), 0, 1.8, 0)); A.arms = []; for (const s of [-1, 1]) A.arms.push(limb(body, cone(0.2, 1.3, 8), robe, s * 0.75, 2.4, 0.1, 1.3));
      A.tick = (dt, t, st) => { bob(body, t, 0.18, 1.6, 1.0); A.halos.forEach((r0, i) => { r0.rotation.z = t * (0.5 + i * 0.3) * (i % 2 ? -1 : 1); }); A.orbs.forEach((o, i) => { const a = t * 1.5 + (i / 6) * Math.PI * 2; o.position.set(Math.cos(a) * 1.5, 1.8 + Math.sin(t * 2 + i) * 0.3, Math.sin(a) * 1.5); }); A.arms.forEach((a, i) => { a.rotation.z = (i ? -1 : 1) * (st.busy ? 1.2 : 0.3 + Math.sin(t * 2) * 0.1); }); }; },
  };

  // ---------------- character models (glTF) ----------------
  function makeChar(k, g, A, E) {
    const C = CHARS[k], holder = new THREE.Group(); holder.position.y = C.y || 0; g.add(holder);
    const ph = new THREE.Mesh(new THREE.CapsuleGeometry(E.r * 0.6, Math.max(0.1, C.h - E.r * 1.2), 4, 8), std(E.color, { rough: 0.8, opacity: 0.35 })); ph.position.y = C.h / 2; holder.add(ph);   /* placeholder until the file arrives */
    A.fadeMats = []; A.ready = false;
    Promise.all([gltf(C.f), C.kk ? kkAnims() : Promise.resolve(null)]).then(([G0, kclips]) => {
      if (!G0 || A.gone) return; holder.remove(ph);
      const o = C.kk || C.skin ? SkeletonUtils.clone(G0.scene) : G0.scene.clone(true), hgt = G0.bb.max.y - G0.bb.min.y || 1, s = C.h / hgt; o.scale.setScalar(s); o.position.y = -G0.bb.min.y * s;
      if (C.tint || C.fade || E.boss) o.traverse((m) => { if (!m.isMesh) return; m.material = m.material.clone(); if (C.tint) { m.material.color.lerp(new THREE.Color(C.tint), 0.45); m.material.emissive = new THREE.Color(C.tint); m.material.emissiveIntensity = 0.12; } if (C.fade) { m.material.transparent = true; m.material.opacity = 0.75; A.fadeMats.push(m.material); } });
      holder.add(o); A.model = o;
      const clips = [...(G0.animations || []), ...(kclips || [])]; if (clips.length) { A.mixer = new THREE.AnimationMixer(o); A.acts = {}; for (const c of clips) A.acts[c.name] = A.mixer.clipAction(c); }
      A.ready = true; A.play(C.idle);
    });
    A.cur = null;
    A.play = (name, fade = 0.2, once = false) => { if (!A.acts || !A.acts[name] || A.cur === name) return; const a = A.acts[name]; a.reset(); a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat); a.clampWhenFinished = once; a.fadeIn(fade).play(); if (A.cur && A.acts[A.cur]) A.acts[A.cur].fadeOut(fade); A.cur = name; };
    A.tick = (dt, t, st) => {
      if (A.mixer) { const want = st.busy && C.atk ? C.atk : st.mv && C.walk ? C.walk : C.idle; if (!A.dead) A.play(want); A.mixer.update(dt * (st.mv ? C.ws : 1)); }
      if (C.lean && A.model) A.model.rotation.x = st.mv ? C.lean : 0;
      if (!C.walk) holder.position.y = (C.y || 0) + (st.mv ? Math.abs(Math.sin(t * 9)) * 0.06 : 0) + (E.fly ? Math.sin(t * 2.5) * 0.12 : 0);
      if (A.lanternOrb) A.lanternOrb.material.emissiveIntensity = 5 + Math.sin(t * 7) * 1.5 + Math.random();
    };
    A.die = () => { A.dead = true; if (A.acts && C.die && A.acts[C.die]) { A.play(C.die, 0.1, true); return 1.1; } return 0; };
    if (k === 'keeper') { const orb = new THREE.Mesh(sph(0.2, 10, 8), glow('#fde68a', 6).clone()); orb.position.set(0.9, 2.4, 0.6); g.add(orb); A.lanternOrb = orb; }   /* no real light: a new light makes every material recompile (froze the game on Windows GPUs) */
    if (k === 'empress' || k === 'tyrant') { for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.35, c2 = new THREE.Mesh(cone(0.09, 0.45, 6), glow(k === 'tyrant' ? '#facc15' : '#f0abfc', 3)); c2.position.set(Math.sin(a) * 0.35, C.h + 0.15, Math.cos(a) * 0.1); c2.rotation.z = -a * 0.6; g.add(c2); } }
  }

  // ---------------- the public part ----------------
  function makeEnemy(k) {
    const E = (globalThis.G || window.G).ENEMIES[k], g = new THREE.Group(), A = { legs: [], k };
    if (CHARS[k]) makeChar(k, g, A, E);
    else if (M[k]) M[k](g, P(g), A, E);
    else { const p = P(g); p(sph(E.r, 12, 8), std(E.color), 0, E.r, 0); }
    if (E.boss) {
      const aura = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.9, E.r * 0.9), Math.max(1.15, E.r * 1.12), 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: E.color || '#facc15', transparent: true, opacity: 0.55, depthWrite: false }));
      aura.position.y = 0.04; g.add(aura);
    }
    if (E.phase && !A.fadeMats) { A.fadeMats = []; g.traverse((o) => { if (!o.isMesh) return; o.material = o.material.clone(); o.material.transparent = true; A.fadeMats.push(o.material); }); }
    A.setFade = (f) => { for (const m of A.fadeMats || []) { m.opacity = f; m.depthWrite = f > 0.9; } };
    A.die ||= () => 0;
    return { g, A, top: E.h[1] + 0.3, w: E.boss ? 2.2 : Math.max(0.5, Math.min(1.2, E.r * 1.6)) };
  }
  // start loading a zone's character files before its enemies show up
  function preloadZone(zi) { const G0 = globalThis.G || window.G; for (const [k, E] of Object.entries(G0.ENEMIES)) if (E.z === zi && CHARS[k]) { gltf(CHARS[k].f); if (CHARS[k].kk) kkAnims(); } for (const f of DRESS_FILES[zi] || []) gltf(f); }

  // ---------------- zone dressing (decoration along the walls; the play area stays clear) ----------------
  const DRESS_FILES = {
    2: ['kenney-graveyard/gravestone-cross.glb', 'kenney-graveyard/gravestone-round.glb', 'kenney-graveyard/gravestone-broken.glb', 'kenney-graveyard/gravestone-decorative.glb', 'kenney-graveyard/crypt-small.glb', 'kenney-graveyard/iron-fence.glb', 'kenney-graveyard/candle-multiple.glb', 'kenney-graveyard/lantern-candle.glb', 'kenney-graveyard/pine-crooked.glb', 'kenney-graveyard/coffin.glb', 'kenney-graveyard/urn-round.glb', 'kenney-graveyard/fire-basket.glb', 'kenney-graveyard/pillar-obelisk.glb'],
    8: ['kaykit-dungeon/torch_mounted.gltf', 'kaykit-dungeon/pillar_decorated.gltf', 'kaykit-dungeon/banner_patternA_red.gltf', 'kaykit-dungeon/barrel_large.gltf', 'kaykit-dungeon/sword_shield.gltf', 'kaykit-dungeon/candle_triple.gltf', 'kaykit-dungeon/rubble_large.gltf', 'kaykit-dungeon/chest_gold.gltf',
      'kaykit-dungeon/keg_decorated.gltf', 'kaykit-dungeon/trunk_large_A.gltf', 'kaykit-dungeon/shelf_small_candles.gltf', 'kaykit-dungeon/sword_shield_gold.gltf', 'kaykit-dungeon/table_medium_decorated_A.gltf', 'kaykit-dungeon/coin_stack_large.gltf'],
    /* ⚙️ scrapworks: KayKit Resource Bits parts piles, fuel drums, iron bars + Dungeon crate stacks */
    0: ['kaykit-resources/Parts_Pile_Large.gltf', 'kaykit-resources/Fuel_A_Barrels.gltf', 'kaykit-dungeon/crates_stacked.gltf', 'kaykit-resources/Iron_Bars_Stack_Large.gltf', 'kaykit-resources/Pallet_Wood.gltf'],
    /* 🌋 forge: KayKit RPG Tools anvils and grindstones, bar stacks */
    6: ['kaykit-tools/anvil.gltf', 'kaykit-tools/grindstone.gltf', 'kaykit-resources/Iron_Bars_Stack_Large.gltf', 'kaykit-resources/Gold_Bars_Stack_Large.gltf'],
    /* 💠 neon: Quaternius Modular SciFi MegaKit consoles, crates, barrels, item holders, floor lights */
    7: ['quaternius-scifi/Prop_Computer.gltf', 'quaternius-scifi/Prop_Crate3.gltf', 'quaternius-scifi/Prop_Crate4.gltf', 'quaternius-scifi/Prop_Barrel_Large.gltf', 'quaternius-scifi/Prop_ItemHolder.gltf', 'quaternius-scifi/Prop_AccessPoint.gltf', 'quaternius-scifi/Prop_Light_Floor.gltf'],
  };
  function place(par, f, x, y, z, h, ry = 0) { const hold = new THREE.Group(); hold.position.set(x, y, z); hold.rotation.y = ry; par.add(hold); gltf(f).then((G0) => { if (!G0) return; const o = G0.scene.clone(true), hh = G0.bb.max.y - G0.bb.min.y || 1, s = h / hh; o.scale.setScalar(s); o.position.y = -G0.bb.min.y * s; hold.add(o); }); return hold; }
  function dressZone(zi, W, D) {
    const inward = (x, z) => Math.atan2(W / 2 - x, D / 2 - z);   /* ry that turns a model's front (+z) to the middle of the room */
    const root = new THREE.Group(), p = P(root), rnd = mulberry(zi * 977 + 13), R = (a, b) => a + rnd() * (b - a), edge = () => { const s = Math.floor(rnd() * 4), u = R(1.4, (s < 2 ? W : D) - 1.4), v = R(0.5, 1.0); return s === 0 ? [u, v] : s === 1 ? [u, D - v] : s === 2 ? [v, u] : [W - v, u]; };
    const okSpot = (x, z) => Math.hypot(x - W / 2, z - 2.2) > 2.4 && Math.hypot(x - W / 2, z - (D - 3)) > 2.6 && Math.hypot(x - (W / 2 + 4.5), z - (D - 0.75)) > 1.6;   /* hatch, arrival spot, chest */
    const spots = (n) => { const out = []; for (let i = 0; i < n * 4 && out.length < n; i++) { const s = edge(); if (okSpot(s[0], s[1])) out.push(s); } return out; };
    if (zi === 0) {   /* ⚙️ scrapworks: scrap piles, fuel drums and crate stacks along the walls */
      const F = DRESS_FILES[0]; for (const [x, z] of spots(10)) { const k = Math.floor(rnd() * 4); place(root, F[k], x, 0, z, [0.7, 1.0, 1.5, 1.1][k], rnd() * 6.28); }
      for (const [x, z] of spots(3)) place(root, F[4], x, 0, z, 0.2, inward(x, z));
    } else if (zi === 1) {   /* 🚰 sewers: water channels along the side walls, grates, slime */
      const water = std('#0284c7', { emissive: '#0ea5e9', ei: 0.28, opacity: 0.78, rough: 0.06, metal: 0.2 }); for (const x of [0.55, W - 0.55]) { const w = p(box(0.9, 0.02, D - 1), water, x, 0.035, D / 2); w.receiveShadow = true; }
      for (const [x, z] of spots(8)) { const pipe = p(cyl(0.22, 0.22, 1.4, 12), metal('#475569'), x, 0.25, z); pipe.rotation.z = Math.PI / 2; pipe.rotation.y = rnd() * 3; }
      for (let i = 0; i < 14; i++) { const [x, z] = edge(); p(sph(0.12, 8, 6), glow('#84cc16', 1.5), x, R(1.5, 4), z).scale.set(1, 1.8, 1); }
      for (let i = 0; i < 6; i++) p(box(1.2, 0.03, 1.2), metal('#1e293b'), R(3, W - 3), 0.025, R(4, D - 5));
    } else if (zi === 2) {   /* 🪦 crypt: gravestones, a crypt in the corners, candles and lanterns */
      const F = DRESS_FILES[2]; for (const [x, z] of spots(18)) place(root, F[Math.floor(rnd() * 4)], x, 0, z, R(0.7, 1.1), rnd() * 6.28);
      for (const [x, z] of [[1.6, 1.6], [W - 1.6, 1.6], [1.6, D - 1.6]]) place(root, F[4], x, 0, z, 2.6, x < W / 2 ? 0.8 : -0.8);
      for (const [x, z] of spots(8)) place(root, F[6], x, 0, z, 0.45); for (const [x, z] of spots(5)) place(root, F[8], x, 0, z, R(2.6, 3.6), rnd() * 6.28);
      for (const [x, z] of spots(4)) place(root, F[11], x, 0, z, 1.0); for (const [x, z] of spots(4)) place(root, F[12], x, 0, z, 2.2);
      for (let i = 0; i < 6; i++) { const [x, z] = edge(); p(sph(0.12, 8, 6), glow('#c4b5fd', 4), x, R(1, 2.2), z); }   /* will-o'-wisps (glow only: no extra lights, see keeper) */
    } else if (zi === 3) {   /* 🍄 grotto: giant glowing mushrooms, moss */
      for (const [x, z] of spots(16)) { const hgt = R(0.8, 2.8), c = ['#84cc16', '#22d3ee', '#a855f7', '#f472b6'][Math.floor(rnd() * 4)]; p(cyl(0.08 * hgt, 0.12 * hgt, hgt, 8), dull('#e7e5e4'), x, hgt / 2, z); const cap = p(sph(0.35 * hgt, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(c, { emissive: c, ei: 0.9, rough: 0.5 }), x, hgt, z); cap.scale.y = 0.55; }
      for (let i = 0; i < 20; i++) { const [x, z] = edge(); p(sph(R(0.25, 0.6), 8, 6), mat('#365314', { rough: 1 }), x, 0, z).scale.y = 0.4; }
      for (let i = 0; i < 12; i++) p(cyl(0.03, 0.01, R(0.8, 2), 4), dull('#57534e'), R(2, W - 2), 4.0, R(2, D - 2));
    } else if (zi === 4) {   /* 👾 hive: resin ribs on the walls, egg clusters, glowing pods */
      const resin = std('#701a75', { rough: 0.3, metal: 0.1, emissive: '#a21caf', ei: 0.15 });
      for (let i = 0; i < 10; i++) { const along = 1.5 + i * ((W - 3) / 9); for (const [x, z, ry] of [[along, 0.3, 0], [along, D - 0.3, 0]]) { const rib = p(new THREE.TorusGeometry(0.9, 0.12, 8, 16, Math.PI), resin, x, 0, z); rib.rotation.y = ry; } }
      for (const [x, z] of spots(10)) for (let j = 0; j < 4; j++) p(sph(0.22, 10, 8), std('#f5d0fe', { emissive: '#e879f9', ei: 0.6, rough: 0.4 }), x + R(-0.35, 0.35), 0.2, z + R(-0.35, 0.35)).scale.y = 1.4;
      for (let i = 0; i < 8; i++) p(sph(0.3, 10, 8), glow('#f0abfc', 2.5), R(3, W - 3), 4.35, R(3, D - 3)).scale.y = 0.6;
    } else if (zi === 5) {   /* ❄️ frost: ice crystals, icicles */
      const ice = std('#bae6fd', { emissive: '#38bdf8', ei: 0.32, rough: 0.08, metal: 0.16 });
      for (const [x, z] of spots(14)) for (let j = 0; j < 3; j++) { const c2 = p(new THREE.OctahedronGeometry(R(0.2, 0.5)), ice, x + R(-0.3, 0.3), 0.3, z + R(-0.3, 0.3)); c2.scale.y = R(1.8, 3.2); c2.rotation.set(R(-0.3, 0.3), rnd() * 3, R(-0.3, 0.3)); }
      for (let i = 0; i < 30; i++) { const [x, z] = edge(), ic = p(cone(R(0.05, 0.12), R(0.4, 1.1), 5), ice, x, 4.45, z); ic.rotation.x = Math.PI; }
      for (let i = 0; i < 10; i++) { const [x, z] = edge(); p(sph(R(0.3, 0.6), 8, 6), dull('#f1f5f9'), x, 0, z).scale.y = 0.35; }
    } else if (zi === 6) {   /* 🌋 forge: anvils, crucibles, glowing cracks, chains */
      const iron = metal('#1c1917'), lava = glow('#f97316', 3);
      for (const [x, z] of spots(6)) { p(box(0.6, 0.5, 0.4), iron, x, 0.25, z); p(box(0.9, 0.2, 0.35), iron, x, 0.6, z); }
      for (const [x, z] of spots(5)) { p(cyl(0.5, 0.35, 0.7, 12), iron, x, 0.35, z); p(cyl(0.42, 0.42, 0.02, 12), lava, x, 0.71, z); }
      for (let i = 0; i < 16; i++) { const [x, z] = edge(); p(box(R(0.6, 1.6), 0.02, 0.06), lava, x, 0.03, z).rotation.y = rnd() * 3; }
      for (let i = 0; i < 8; i++) { const [x, z] = edge(); for (let j = 0; j < 6; j++) p(new THREE.TorusGeometry(0.06, 0.015, 4, 8), iron, x, 4.5 - j * 0.11, z).rotation.y = j % 2 ? Math.PI / 2 : 0; }
      { const F = DRESS_FILES[6]; for (const [x, z] of spots(6)) { const k = Math.floor(rnd() * 4); place(root, F[k], x, 0, z, [0.8, 1.1, 0.9, 0.8][k], inward(x, z)); } }
    } else if (zi === 7) {   /* 💠 neon: neon strips on the walls, server racks, holo panels */
      for (const y of [0.6, 2.2, 3.9]) { const c = y > 2 ? '#22d3ee' : '#f472b6'; p(box(W, 0.05, 0.04), glow(c, 3.4), W / 2, y, 0.05); p(box(W, 0.05, 0.04), glow(c, 3.4), W / 2, y, D - 0.05); p(box(0.04, 0.05, D), glow(c, 3.4), 0.05, y, D / 2); p(box(0.04, 0.05, D), glow(c, 3.4), W - 0.05, y, D / 2); }
      for (const [x, z] of spots(8)) { p(box(0.7, 2, 0.5), metal('#0f172a'), x, 1, z); for (let j = 0; j < 5; j++) p(box(0.5, 0.04, 0.02), glow(j % 2 ? '#22d3ee' : '#4ade80', 3), x, 0.4 + j * 0.3, z + (z < D / 2 ? 0.26 : -0.26)); }
      { const F = DRESS_FILES[7]; for (const [x, z] of spots(10)) { const k = Math.floor(rnd() * 6); place(root, F[k], x, 0, z, [1.6, 0.9, 1.0, 1.1, 0.5, 0.5][k], inward(x, z)); }
        for (const [x, z] of spots(6)) place(root, F[6], x, 0, z, 0.2, inward(x, z)); }
      for (let i = 0; i < 6; i++) { const [x, z] = edge(); const pl = p(new THREE.PlaneGeometry(1.2, 0.7), new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }), x, 2.6, z); pl.lookAt(W / 2, 2.6, D / 2); }
    } else if (zi === 8) {   /* 🏰 citadel: torches, banners, pillars, armour racks (KayKit Dungeon) */
      const F = DRESS_FILES[8]; for (let i = 0; i < 8; i++) { const along = 2 + i * ((W - 4) / 7); place(root, F[0], along, 2.2, 0.18, 0.7, 0); place(root, F[0], along, 2.2, D - 0.18, 0.7, Math.PI); }
      for (const [x, z] of [[1.4, 1.4], [W - 1.4, 1.4], [1.4, D - 1.4], [W - 1.4, D - 1.4]]) place(root, F[1], x, 0, z, 4.4);
      for (let i = 0; i < 4; i++) { place(root, F[2], 0.12, 1.6, 4 + i * 5, 2.2, Math.PI / 2); place(root, F[2], W - 0.12, 1.6, 4 + i * 5, 2.2, -Math.PI / 2); }
      for (const [x, z] of spots(6)) place(root, F[3 + Math.floor(rnd() * 4)], x, 0, z, R(0.6, 1.0), rnd() * 6.28);
      for (const [x, z] of spots(7)) { const k = Math.floor(rnd() * 6); place(root, F[8 + k], x, 0, z, [1.3, 0.8, 1.0, 1.4, 1.2, 0.5][k], inward(x, z)); }   /* kegs, trunks, candle shelves, gold arms, a laid table, coin heaps */
      for (let i = 0; i < 8; i++) { const along = 2 + i * ((W - 4) / 7); for (const z of [0.3, D - 0.3]) p(sph(0.1, 8, 6), glow('#fb923c', 5), along, 2.62, z); }   /* torch flames (glow only) */
    } else if (zi === 9) {   /* 🌀 void: floating rocks and glowing runes */
      const obs = std('#1e1033', { metal: 0.4, rough: 0.5 }); A0.float = [];
      for (let i = 0; i < 16; i++) { const [x, z] = edge(), r0 = p(new THREE.DodecahedronGeometry(R(0.2, 0.6)), obs, x, R(1, 4), z); A0.float.push([r0, r0.position.y, rnd() * 6]); }
      for (let i = 0; i < 10; i++) { const [x, z] = edge(); const ru = p(new THREE.RingGeometry(0.3, 0.38, 6), new THREE.MeshBasicMaterial({ color: '#a855f7', transparent: true, opacity: 0.8, depthWrite: false }), x, 0.035, z); ru.rotation.x = -Math.PI / 2; }
    }
    root.userData.float = A0.float; A0.float = null; return root;
  }
  const A0 = { float: null };
  function mulberry(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  return { makeEnemy, preloadZone, dressZone, ZONE_LOOK, CHARS };
}
