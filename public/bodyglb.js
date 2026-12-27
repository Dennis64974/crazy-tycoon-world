// 🧍 The Blender-made player body (@model-f, 2026-12-23): public/models/people/{body,hair,tops,extras}.glb, geometry only.
// Sources: scripts/blender2/f/*.py. client.js PlayerView.applyLook calls trunk() + limbs() once `kit.M` is there; until then
// (and if a file is missing) it keeps the code-built body of public/body.js. Every part hangs on the same pivots (shoulder,
// elbow, hip, knee, head), so walk / jump / look / blink / ragdoll code is unchanged. Colours come from the look, not the file.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export function createBodyModels(THREE, { AV, G }) {
  const FILES = ['body', 'hair', 'tops', 'extras'], waiting = new Set();
  const kit = { M: null, load, whenReady, trunk, limbs, hand };
  let asked = false; const _sh = new THREE.Color(), shade = (col, k) => { _sh.set(col); const l = _sh.r + _sh.g + _sh.b; if (l < 0.12) _sh.addScalar(0.05); else _sh.multiplyScalar(k); return '#' + _sh.getHexString(); };   /* lapels: a shade darker (black suits: lighter) */
  const HAIR = ['buzz', 'short', 'spiky', 'long', 'bun', 'mohawk', 'curly', '', 'ponytail', 'afro', 'waves', 'undercut'];

  /* files hold 16-bit positions: unpack them into the part's own pivot space, and give cloth a v that runs up the garment */
  function unpack(o) {
    const src = o.geometry, P = src.attributes.position, N = src.attributes.normal, n = P.count, p = new Float32Array(n * 3), q = new Float32Array(n * 3), uv = new Float32Array(n * 2), v = new THREE.Vector3();
    let y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); p[i * 3] = v.x; p[i * 3 + 1] = v.y; p[i * 3 + 2] = v.z; y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); v.fromBufferAttribute(N, i).normalize(); q[i * 3] = v.x; q[i * 3 + 1] = v.y; q[i * 3 + 2] = v.z; }
    if (/^(jacket|suit|hoodie|armour|vest|robe|poncho|jersey|kimono)_/.test(o.name)) { y0 = -0.3; y1 = 0.305; }   /* outfit pieces share the torso's stripes */
    for (let i = 0; i < n; i++) { uv[i * 2] = 0.5; uv[i * 2 + 1] = Math.max(0, Math.min(1, (p[i * 3 + 1] - y0) / (y1 - y0 || 1))); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(src.index);
    g.userData.keep = true; return g;   /* shared by every player: disposeTree must never free it */
  }
  function load() {
    if (asked) return; asked = true; const L = new GLTFLoader();
    Promise.all(FILES.map((f) => L.loadAsync(`models/people/${f}.glb`))).then((all) => {
      const M = {}; for (const g of all) { g.scene.updateMatrixWorld(true); g.scene.traverse((o) => { if (o.isMesh) M[o.name] = unpack(o); }); }
      kit.M = M; for (const fn of waiting) { try { fn(); } catch (e) { console.warn('body model', e); } } waiting.clear();
    }).catch((e) => console.warn('player body models did not load, keeping the built-in body', e && e.message));
  }
  /* under a hat that covers the head, tall hair is pressed flat to the skull so it doesn't poke through (cached per style) */
  const OPEN_HATS = ['halo', 'saturn', 'flower', 'antenna', 'phones', 'headset', 'catears', 'foxears', 'bunny', 'flame', 'horns', 'laurel'];
  function underHat(name) {
    const key = name + '|hat', M = kit.M; if (M[key]) return M[key]; const g = M[name].clone(), p = g.attributes.position, n = 2.6;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = (Math.abs(x / 0.2) ** n + Math.abs(y / 0.215) ** n + Math.abs(z / 0.19) ** n) ** (1 / n), t = Math.max(0, Math.min(1, (y - 0.03) / 0.07)); if (r > 1.045 && t > 0) { const k = 1 + (1.045 / r - 1) * t; p.setXYZ(i, x * k, 0.03 + (y - 0.03) * k, z * k); } }
    g.computeVertexNormals(); g.userData.keep = true; return (M[key] = g);
  }
  function whenReady(fn) { if (kit.M) fn(); else waiting.add(fn); return () => waiting.delete(fn); }

  /* hips, belt, torso + outfit, neck, head, face, hair. c = { L, top, legs, mSkin, mTop, mTop2, mLegs, hm, std, put, eye: { geo, mat, x }, mouth } */
  function trunk(v, c) {
    const M = kit.M, { put, std } = c, st = c.top.style, T = AV.torso;
    put(v.lower, M.hips, c.mLegs, 0, AV.hip, 0);
    if (c.legs.style === 'kilt') { put(v.lower, M.kilt_a, c.mLegs, 0, AV.hip, 0); put(v.lower, M.kilt_b, std(c.legs.col2 || '#dc2626', { rough: 0.82 }), 0, AV.hip, 0); put(v.lower, M.kilt_c, std('#5b3418', { rough: 0.78 }), 0, AV.hip, 0); }
    if (!['jacket', 'suit', 'hoodie', 'robe', 'kimono', 'armour'].includes(st)) { put(v.lower, M.belt, std('#1f2937', { rough: 0.52 }), 0, AV.hip + 0.095, 0); put(v.lower, M.buckle, std('#fbbf24', { metal: 0.85, rough: 0.22 }), 0.161, AV.hip + 0.095, 0); }
    const white = std('#f8fafc', { rough: 0.65 });
    v.torso = put(v.upper, M.torso, st === 'suit' ? white : st === 'jacket' || st === 'vest' ? c.mTop2 : c.mTop, 0, T, 0);
    if (st === 'tee' || st === 'long' || st === 'tank') put(v.upper, M.collar, c.mTop, 0, T, 0);
    const third = { suit: std(c.top.col2 === '#f8fafc' ? '#dc2626' : c.top.col2 || '#dc2626', { rough: 0.38 }), hoodie: white, jacket: std('#cbd5e1', { metal: 0.8, rough: 0.3 }), vest: std('#111827', { rough: 0.6 }), jersey: c.mTop }[st];
    for (const [k, m] of [['_a', c.mTop], ['_b', st === 'suit' ? std(shade(c.top.col, 0.72), { rough: 0.45 }) : c.mTop2], ['_c', third]]) if (M[st + k] && m) put(v.upper, M[st + k], m, 0, T, 0);
    if (st === 'suit') put(v.upper, M.suit_d, white, 0, T, 0);
    put(v.upper, M.neck, c.mSkin, 0, 1.5, 0);
    v.head = new THREE.Group(); v.head.position.y = AV.head; v.upper.add(v.head);
    put(v.head, M.head, c.mSkin, 0, 0, 0);
    v.eyes = []; v.faceMesh = null;
    for (const s of [-1, 1]) { const e = put(v.head, c.eye.geo, c.eye.mat, c.eye.x, 0.045, s * 0.082); e.scale.set(0.022, 0.05, 0.037); e.rotation.y = -s * 0.32; e.castShadow = false; v.eyes.push(e); }
    put(v.head, M.brows, c.hm, 0, 0, 0).castShadow = false;
    put(v.head, M.mouth, c.mouth, 0, 0, 0).castShadow = false;
    const hn = 'hair_' + HAIR[c.L.hs | 0], hat = c.L.eq.hat && G.COS[c.L.eq.hat], flat = hat && !OPEN_HATS.includes(hat.kind); if (M[hn]) put(v.head, flat ? underHat(hn) : M[hn], c.hm, 0, 0, 0);
    if (flat && (c.L.hs | 0) === 4) return;
    if ((c.L.hs | 0) === 4 || (c.L.hs | 0) === 8) put(v.head, M[(c.L.hs | 0) === 4 ? 'tie_bun' : 'tie_pony'], std('#1e293b', { rough: 0.55 }), 0, 0, 0);
  }

  /* arms and legs on the shoulder / elbow and hip / knee pivots. c adds { sl, shoes, hand, mShoe, mSole, mHand, handParts, dressShoe } */
  function limbs(v, c) {
    const M = kit.M, { put, std, sl, legs, shoes } = c, shorts = legs.style === 'shorts', bare = shorts || legs.style === 'kilt', white = std('#f8fafc', { rough: 0.8 });
    const at = (grp, name, mat, side) => { const m = put(grp, M[name], mat, 0, 0, 0); if (side < 0) m.scale.z = -1; return m; };   /* modelled for the +z side, mirrored for the other */
    for (const side of [-1, 1]) {
      const a = new THREE.Group(); a.position.set(0, AV.shoulder, side * 0.33); v.upper.add(a);
      at(a, sl >= 2 ? 'armCloth' : 'armSkin', sl >= 2 ? c.mTop : c.mSkin, side); if (sl === 1) at(a, 'sleeve', c.mTop, side);
      const elbow = new THREE.Group(); elbow.position.y = -0.32; a.add(elbow);
      at(elbow, 'foreSkin', c.mSkin, side); if (sl >= 2) at(elbow, 'foreCloth', c.mTop, side);
      const hg = new THREE.Group(); hg.position.set(0.004, -0.36, 0); elbow.add(hg); c.handParts(hg, c.hand, c.mHand, c.skin, side);
      v.limbs.push({ pivot: a, elbow, side, arm: true, rz: 0, rx: 0, ez: 0 });
      const l = new THREE.Group(); l.position.set(0, AV.hip + 0.02 + side * 0.005, side * 0.11); v.lower.add(l);   // left/right tops never at the same height
      put(l, M.thigh, bare ? c.mSkin : c.mLegs, 0, 0, 0); if (shorts) put(l, M.short, c.mLegs, 0, 0, 0);
      const knee = new THREE.Group(); knee.position.y = -0.4; l.add(knee);
      put(knee, bare ? M.shinSkin : M.shinPants, bare ? c.mSkin : c.mLegs, 0, 0, 0);
      if (legs.style === 'cargo') at(l, 'cargo', c.mLegs, side);
      else if (legs.style === 'joggers') { at(l, 'jogThigh', white, side); at(knee, 'jogShin', white, side); }
      else if (legs.style === 'greaves') { put(knee, M.greave, c.mShoe, 0, 0, 0); put(knee, M.greaveStrap, std('#5b3418', { rough: 0.8 }), 0, 0, 0); }
      const boots = shoes.style === 'boots', plated = shoes.style === 'plated', lit = shoes.style === 'lightup';
      put(knee, M.sole, lit ? c.glow(shoes.col, 2.4) : c.mSole, 0, 0, 0);
      put(knee, plated ? M.plated : boots ? M.boot : M.sneaker, c.mShoe, 0, 0, 0);
      if (plated) put(knee, M.platedRune, c.glow(shoes.col, 1.8), 0, 0, 0);
      else if (boots) put(knee, M.bootTrim, std('#1e293b', { rough: 0.75 }), 0, 0, 0);
      else { put(knee, M.sneakerCollar, c.mShoe, 0, 0, 0); put(knee, M.sneakerTrim, shoes.col === '#f8fafc' || shoes.col === '#f1f5f9' ? std('#94a3b8', { rough: 0.8 }) : c.mSole, 0, 0, 0); }
      c.dressShoe(knee, shoes, c.mShoe, c.mSole, side, put);   /* the extras that move: wings, rocket flames */
      v.limbs.push({ pivot: l, knee, side, arm: false, rz: 0, rx: 0, kz: 0 });
    }
  }

  /* a hand with whatever is worn on it. Palm to the body, thumb forward */
  function hand(g, h, mat, side, { std, glow }) {
    const M = kit.M; if (!M) return false; const kind = h && h.kind, box = new THREE.Group(); if (side < 0) box.scale.z = -1; g.add(box);
    const add = (name, m) => { if (!M[name]) return; const o = new THREE.Mesh(M[name], m); o.castShadow = true; box.add(o); return o; }, dark = std('#1e293b', { rough: 0.4, metal: 0.35 }), white = std('#f8fafc', { rough: 0.85 });
    if (kind === 'boxing') { add('boxing', mat); add('boxCuff', white); return true; }
    if (kind === 'mitten') { add('mitten', mat); add('mitCuff', white); return true; }
    if (kind === 'fingerless') { add('hand', std(g.userData.skin || '#f1c27d', { rough: 0.6 })); add('fingerless', mat); add('gloveCuff', dark); return true; }
    add('hand', mat);
    if (kind === 'glove' || kind === 'leather') { add('gloveCuff', mat); add('gloveTrim', dark); }
    else if (kind === 'iron' || kind === 'goldg') { add('gauntlet', mat); add('gauntletTrim', dark); }
    else if (kind === 'power') { add('gauntlet', mat); add('powerCore', dark); add('powerGlow', glow('#38bdf8', 2.6)); }
    else if (kind === 'robot') { add('robotPlate', std('#0f172a', { metal: 0.75, rough: 0.3 })); add('robotGlow', glow('#22d3ee', 2.6)); }
    else if (kind === 'claw' || kind === 'dragon') { add('claws', kind === 'dragon' ? glow(h.col, 2) : std('#e2e8f0', { metal: 0.94, rough: 0.12 })); add('gloveCuff', mat); }
    else if (kind === 'ring') { add('ring', std(h.col, { metal: 0.94, rough: 0.12 })); add('ringGem', glow(h.col, 2)); }
    else if (kind === 'wrist' || kind === 'watch') { add('watchBand', std('#0f172a', { rough: 0.4, metal: 0.5 })); add('watchFace', h.metal ? std(h.col, { metal: 0.88, rough: 0.18 }) : glow(h.col, 2)); }
    return true;
  }
  return kit;
}
