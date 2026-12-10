// ===== First-person hand (public/fphand.js) =====
// A smooth, gloved right hand after the user's reference (reference/hands.webp). No balls-and-capsules: every finger,
// the thumb, the wrist and the forearm are single swept tubes (radius tapers along the length, slight bulge at the joints,
// rounded tip), the palm is one broad, flat, arched shape. Local frame: wrist at the origin, fingers toward -Z, back of
// the hand +Y, thumb on the -X side. Units are metres (a real hand), client.js scales and poses the group.
// buildFpHand(THREE, o) → THREE.Group.  o = { mats: { glove, panel, seam, skin, sleeve|null }, glove: bool, extras(group, at) }

/* a tube along points pts (Vector3) with radii rad (one per point), oval rings (fx across, fy up), rounded ends */
function sweep(THREE, pts, rad, o = {}) {
  const seg = o.seg || 14, steps = o.steps || Math.max(8, pts.length * 6), fx = o.fx || 1, fy = o.fy || 1, up0 = o.up || new THREE.Vector3(0, 1, 0);
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const radAt = (t) => { const f = t * (rad.length - 1), i = Math.min(rad.length - 2, Math.floor(f)), k = f - i, s = k * k * (3 - 2 * k); return rad[i] + (rad[i + 1] - rad[i]) * s; };
  const rings = [];   /* [centre, N, B, r] */
  const frame = (t) => { const T = curve.getTangent(t).normalize(), B = new THREE.Vector3().crossVectors(T, up0); if (B.lengthSq() < 1e-6) B.set(1, 0, 0); B.normalize(); const N = new THREE.Vector3().crossVectors(B, T).normalize(); return [T, N, B]; };
  const CAP = o.capSteps ?? 5;
  if (o.capStart !== false) { const [T, N, B] = frame(0), r0 = radAt(0), c0 = curve.getPoint(0);   /* rounded start */
    for (let k = CAP; k >= 1; k--) { const a = (k / CAP) * Math.PI / 2; rings.push([c0.clone().addScaledVector(T, -Math.sin(a) * r0 * (o.capLen || 1)), N, B, Math.max(1e-4, Math.cos(a) * r0)]); } }
  for (let i = 0; i <= steps; i++) { const t = i / steps, [, N, B] = frame(t); rings.push([curve.getPoint(t), N, B, radAt(t)]); }
  if (o.capEnd !== false) { const [T, N, B] = frame(1), r1 = radAt(1), c1 = curve.getPoint(1);   /* rounded tip */
    for (let k = 1; k <= CAP; k++) { const a = (k / CAP) * Math.PI / 2; rings.push([c1.clone().addScaledVector(T, Math.sin(a) * r1 * (o.capLen || 1)), N, B, Math.max(1e-4, Math.cos(a) * r1)]); } }
  const pos = [], idx = [];
  for (const [c, N, B, r] of rings) for (let j = 0; j < seg; j++) { const a = (j / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    pos.push(c.x + N.x * ca * r * fy + B.x * sa * r * fx, c.y + N.y * ca * r * fy + B.y * sa * r * fx, c.z + N.z * ca * r * fy + B.z * sa * r * fx); }
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg, c = a + seg, d = b + seg; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/* the palm: a squarish, flat ellipsoid; narrower toward the wrist, the back gently arched (high in the middle) */
function palmGeo(THREE, w, t, l) {
  const g = new THREE.SphereGeometry(1, 36, 24), p = g.attributes.position, sq = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const Z = sq(z, 0.75) * l / 2, k = (Z / (l / 2) + 1) / 2;   /* k: 0 at the knuckles (-Z), 1 at the wrist */
    const X = sq(x, 0.6) * w / 2 * (1 - 0.22 * k * k), xn = X / (w / 2);
    let Y = sq(y, 0.8) * t / 2 * (1 - 0.12 * k);
    Y -= xn * xn * t * 0.28;                                  /* arched back, the edges curl down */
    if (Y < 0) Y *= 0.85 + 0.15 * (1 - Math.abs(xn));          /* a slightly hollow palm */
    p.setXYZ(i, X, Y, Z);
  }
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  const { mergeVertices } = o_utils; const m = mergeVertices(g); m.computeVertexNormals(); return m;
}
let o_utils = null;

/* the top of the palm at x (for parts that sit on the back of the hand) */
const palmTop = (x, w, t) => t / 2 - (2 * x / w) ** 2 * t * 0.28;

export function buildFpHand(THREE, utils, o) {
  o_utils = utils;
  const V = (x, y, z) => new THREE.Vector3(x, y, z), M = o.mats, g = new THREE.Group();
  /* the hand bends at the wrist (o.wrist = [up, inward]): everything up to the glove's wrist lives in hg, the cuff and arm in g */
  const hg = new THREE.Group(); hg.rotation.set((o.wrist || [0, 0])[0], (o.wrist || [0, 0])[1], 0, 'YXZ'); g.add(hg);
  let par = hg;
  const mesh = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.renderOrder = 10; m.frustumCulled = false; par.add(m); return m; };
  const W = 0.088, T = 0.034, L = 0.104, PZ = -0.056;   /* palm size, centre */
  const palm = mesh(palmGeo(THREE, W, T, L), M.glove); palm.position.set(0, 0, PZ);

  /* fingers: [x at the knuckle, spread, [3 bone lengths], base radius, tip radius, [3 joint bends]] (index → pinky) */
  const FING = [
    [-0.03, 0.12, [0.042, 0.026, 0.021], 0.0098, 0.0076, [0.12, 0.28, 0.18]],
    [-0.0098, 0.035, [0.047, 0.029, 0.022], 0.0102, 0.0079, [0.16, 0.3, 0.2]],
    [0.0105, -0.05, [0.044, 0.027, 0.021], 0.0097, 0.0075, [0.2, 0.34, 0.22]],
    [0.0305, -0.15, [0.034, 0.021, 0.018], 0.0086, 0.0068, [0.26, 0.38, 0.24]],
  ];
  const at = {};   /* anchor points for extras: ring finger base, wrist, knuckles */
  FING.forEach(([x, spread, bones, r0, r1, bends], i) => {
    let d = V(-Math.sin(spread), 0, -Math.cos(spread)), up = V(0, 1, 0);
    const knuck = V(x, 0.003 - (x / (W / 2)) ** 2 * 0.006, PZ - L / 2 + 0.008 - (i === 1 ? 0.003 : 0) + (i === 3 ? 0.008 : 0));
    const pts = [knuck.clone().addScaledVector(d, -0.016), knuck.clone()], rad = [r0 * 1.12, r0 * 1.08];
    let p = knuck.clone();
    bones.forEach((len, b) => {
      const c = bends[b], nd = d.clone().multiplyScalar(Math.cos(c)).addScaledVector(up, -Math.sin(c)).normalize(); up = up.clone().multiplyScalar(Math.cos(c)).addScaledVector(d, Math.sin(c)).normalize(); d = nd;
      const mid = p.clone().addScaledVector(d, len * 0.5), end = p.clone().addScaledVector(d, len);
      const rm = r0 + (r1 - r0) * ((b + 0.5) / 3), re = r0 + (r1 - r0) * ((b + 1) / 3);
      pts.push(mid, end); rad.push(rm * 0.96, b < 2 ? re * 1.05 : re * 0.92);   /* knuckle bulge at the joints, the last bone narrows to the tip */
      if (i === 2 && b === 0) at.ring = { p: mid.clone(), d: d.clone(), r: rm };
      p = end;
    });
    mesh(sweep(THREE, pts, rad.map((r) => r * 1.12), { fx: 1.1, fy: 0.92, capStart: false, capLen: 0.9, steps: 30 }), M.glove);
  });
  /* thumb: from inside the palm near the wrist, out to the side and forward, pointing in toward the middle of the screen */
  mesh(sweep(THREE, [V(-0.018, -0.006, -0.022), V(-0.038, -0.009, -0.038), V(-0.054, -0.01, -0.056), V(-0.066, -0.006, -0.074), V(-0.075, -0.001, -0.093)],
    [0.017, 0.0145, 0.012, 0.0112, 0.0092], { fx: 1.12, fy: 0.9, capStart: false, steps: 24 }), M.glove);
  /* the heel of the thumb (the fleshy pad between thumb and wrist) */
  mesh(sweep(THREE, [V(-0.012, -0.008, -0.012), V(-0.03, -0.01, -0.03), V(-0.04, -0.008, -0.046)], [0.016, 0.016, 0.012], { fx: 1, fy: 0.8, steps: 10 }), M.glove);

  /* wrist (glove) → cuff → bare wrist → forearm / sleeve */
  mesh(sweep(THREE, [V(0, -0.001, -0.05), V(0, -0.002, -0.02), V(0, -0.002, 0.016)], [0.03, 0.026, 0.026], { fx: 1.3, fy: 0.78, capStart: false }), M.glove);
  if (o.glove) {
    par = g;
    mesh(sweep(THREE, [V(0, -0.002, -0.004), V(0, -0.002, 0.03), V(0, -0.002, 0.058)], [0.03, 0.0315, 0.033], { fx: 1.28, fy: 0.86, capStart: false, capEnd: false, seg: 28 }), M.panel);   /* padded cuff */
    const rim = new THREE.TorusGeometry(0.033, 0.0042, 8, 36); rim.scale(1.28, 0.86, 1); mesh(rim, M.panel).position.set(0, -0.002, 0.058);   /* rolled edge */
    /* a strap band round the cuff, with a press stud on top */
    const band = new THREE.TorusGeometry(0.0322, 0.0042, 8, 40); band.scale(1.28, 0.86, 2.2); mesh(band, M.glove).position.set(0, -0.002, 0.024);
    const stud = new THREE.CylinderGeometry(0.0045, 0.0045, 0.004, 16); mesh(stud, M.seam).position.set(0.012, 0.0322 * 0.86 - 0.002 + 0.0032, 0.024);
    par = hg;
    /* knuckle guard: a flat padded strip across the knuckles, following the arch */
    const kz = PZ - L / 2 + 0.016, kp = []; for (let k = -4; k <= 4; k++) { const x = k * 0.0095; kp.push(V(x, palmTop(x, W, T) + 0.001, kz - (x / 0.04) ** 2 * 0.004)); }
    mesh(sweep(THREE, kp, kp.map(() => 0.0095), { fx: 1, fy: 0.42, steps: 30, seg: 12 }), M.panel);
    /* stitched seams on the back of the hand (the panel outline in the reference) */
    const sp = [], sx = 0.026; for (let k = 0; k <= 12; k++) { const a = Math.PI * (k / 12); const x = -Math.cos(a) * sx, z = -0.03 - Math.sin(a) * 0.034; sp.push(V(x, palmTop(x, W, T) + 0.0004, z)); }
    sp.unshift(V(-sx, palmTop(sx, W, T) - 0.001, -0.006)); sp.push(V(sx, palmTop(sx, W, T) - 0.001, -0.006));
    mesh(sweep(THREE, sp, sp.map(() => 0.0012), { seg: 6, steps: 60 }), M.seam);
  }
  par = g;
  mesh(sweep(THREE, [V(0, -0.002, 0.04), V(0, -0.002, 0.2), V(0, 0, 0.45)], [0.026, 0.031, 0.04], { fx: 1.18, fy: 0.9, capStart: false, capEnd: false, seg: 24 }), M.skin);   /* bare wrist + forearm */
  if (M.sleeve) {
    mesh(sweep(THREE, [V(0, -0.002, 0.12), V(0, -0.001, 0.3), V(0, 0, 0.6)], [0.044, 0.052, 0.066], { fx: 1.12, fy: 0.95, capStart: false, capEnd: false, seg: 28 }), M.sleeve);
    for (let i = 0; i < 3; i++) { const c = new THREE.TorusGeometry(0.044 + i * 0.0008, 0.0055, 8, 32); c.scale(1.12, 0.95, 1); mesh(c, M.sleeve).position.set(0, -0.002, 0.122 + i * 0.011); }   /* ribbed cuff */
  }
  at.wrist = V(0, -0.002, 0.03); at.knuckles = V(0, palmTop(0, W, T), PZ - L / 2 + 0.016);
  if (o.extras) o.extras(g, at, mesh, hg);
  return g;
}
