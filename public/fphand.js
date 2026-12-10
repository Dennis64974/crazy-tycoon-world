// ===== First-person hand (public/fphand.js) =====
// A gloved right hand after the user's reference (reference/hands.webp): fingers held together and gently curled, the
// thumb out to the side pointing in, a raised padded strip over the knuckles, small pads on the first finger bones,
// stitched panel seams on the back, and a thick cuff with a strap ridge, a groove and a rolled edge round a bare wrist.
//
// The glove is ONE continuous surface, not parts pushed into each other: it is a signed distance field (palm, finger
// bones, thumb, wrist and cuff joined with smooth blends, seams cut in as shallow grooves) turned into a mesh with surface
// nets. So there are no intersecting shells, creases or open tube ends anywhere. Panels are vertex shades (darker
// padding, darker seams); the glove material multiplies them. The mesh is built once per (glove, wrist bend) and cached.
// Local frame: wrist at the origin, fingers toward -Z, back of the hand +Y, thumb on the -X side. Units are metres.
// buildFpHand(THREE, utils, o) → THREE.Group.  o = { mats: { glove, skin, sleeve|null }, glove: bool, wrist: [up, in], extras(g, at, mesh, hg) }

/* a tube along points pts (Vector3) with radii rad (one per point), oval rings (fx across, fy up), rounded ends:
   only used for the bare forearm and the sleeve (other materials, they slide into the cuff) */
function sweep(THREE, pts, rad, o = {}) {
  const seg = o.seg || 14, steps = o.steps || Math.max(8, pts.length * 6), fx = o.fx || 1, fy = o.fy || 1, up0 = o.up || new THREE.Vector3(0, 1, 0);
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const radAt = (t) => { const f = t * (rad.length - 1), i = Math.min(rad.length - 2, Math.floor(f)), k = f - i, s = k * k * (3 - 2 * k); return rad[i] + (rad[i + 1] - rad[i]) * s; };
  const rings = [];
  const frame = (t) => { const T = curve.getTangent(t).normalize(), B = new THREE.Vector3().crossVectors(T, up0); if (B.lengthSq() < 1e-6) B.set(1, 0, 0); B.normalize(); const N = new THREE.Vector3().crossVectors(B, T).normalize(); return [T, N, B]; };
  const CAP = 5;
  if (o.capStart !== false) { const [T, N, B] = frame(0), r0 = radAt(0), c0 = curve.getPoint(0);
    for (let k = CAP; k >= 1; k--) { const a = (k / CAP) * Math.PI / 2; rings.push([c0.clone().addScaledVector(T, -Math.sin(a) * r0), N, B, Math.max(1e-4, Math.cos(a) * r0)]); } }
  for (let i = 0; i <= steps; i++) { const t = i / steps, [, N, B] = frame(t); rings.push([curve.getPoint(t), N, B, radAt(t)]); }
  if (o.capEnd !== false) { const [T, N, B] = frame(1), r1 = radAt(1), c1 = curve.getPoint(1);
    for (let k = 1; k <= CAP; k++) { const a = (k / CAP) * Math.PI / 2; rings.push([c1.clone().addScaledVector(T, Math.sin(a) * r1), N, B, Math.max(1e-4, Math.cos(a) * r1)]); } }
  const pos = [], idx = [];
  for (const [c, N, B, r] of rings) for (let j = 0; j < seg; j++) { const a = (j / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    pos.push(c.x + N.x * ca * r * fy + B.x * sa * r * fx, c.y + N.y * ca * r * fy + B.y * sa * r * fx, c.z + N.z * ca * r * fy + B.z * sa * r * fx); }
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg, c = a + seg, d = b + seg; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/* ---------- distance-field helpers ---------- */
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/* round cone: a capsule from s[0..2] to s[3..5] whose radius goes s[6] → s[7] (sy < 1 squashes it vertically) */
function cone(x, y, z, s, sy = 1) {
  const bx = s[3] - s[0], by = s[4] - s[1], bz = s[5] - s[2], qx = x - s[0], qy = y - s[1], qz = z - s[2];
  let t = (qx * bx + qy * by + qz * bz) / (bx * bx + by * by + bz * bz); t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = qx - bx * t, dy = (qy - by * t) / sy, dz = qz - bz * t;
  return (Math.sqrt(dx * dx + dy * dy + dz * dz) - (s[6] + (s[7] - s[6]) * t)) * sy;
}
/* distance to a polyline (a thin line, for seams) */
function polyDist(x, y, z, P) {
  let m = 1e9;
  for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], qx = x - a[0], qy = y - a[1], qz = z - a[2];
    let t = (qx * bx + qy * by + qz * bz) / (bx * bx + by * by + bz * bz); t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = qx - bx * t, dy = qy - by * t, dz = qz - bz * t, d = dx * dx + dy * dy + dz * dz; if (d < m) m = d; }
  return Math.sqrt(m);
}

const W = 0.088, T = 0.034, L = 0.104, PZ = -0.056;   /* palm width, thickness, length, centre z */
const palmTop = (x) => T / 2 - (2 * x / W) ** 2 * T * 0.25;
/* the palm: a rounded slab, narrower toward the wrist, the back arched (the edges curl down) */
function palmD(x, y, z) {
  const zc = z - PZ, k = Math.min(1, Math.max(0, (zc / (L / 2) + 1) / 2)), sx = 1 - 0.2 * k * k;   /* k: 0 knuckles → 1 wrist */
  const X = x / sx, xn = X / (W / 2), Y = y + xn * xn * T * 0.25, hy = T / 2 * (1 - 0.14 * k), rr = Math.min(0.0125, hy * 0.92);
  const qx = Math.abs(X) - (W / 2 - rr), qy = Math.abs(Y) - (hy - rr), qz = Math.abs(zc) - (L / 2 - rr);
  const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
  return (Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - rr) * sx;
}

/* the hand's shape: finger bones, thumb, pads and seams, in the hand's own frame (before the wrist bend) */
function handShape() {
  const add = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
  /* [x at the knuckle, spread, [3 bone lengths], base radius, tip radius, [3 joint bends]]  (index → pinky): held together like the reference */
  const FING = [
    [-0.0315, 0.06, [0.042, 0.026, 0.021], 0.0098, 0.0078, [0.2, 0.42, 0.26]],
    [-0.0102, 0.018, [0.047, 0.029, 0.022], 0.0101, 0.008, [0.24, 0.45, 0.28]],
    [0.0108, -0.025, [0.044, 0.027, 0.021], 0.0097, 0.0077, [0.28, 0.48, 0.3]],
    [0.0315, -0.075, [0.034, 0.021, 0.018], 0.0087, 0.007, [0.33, 0.52, 0.32]],
  ];
  const fingers = [], pads = [], at = {};
  FING.forEach(([x, spread, bones, r0, r1, bends], i) => {
    let d = [-Math.sin(spread), 0, -Math.cos(spread)], up = [0, 1, 0];
    const knuck = [x, 0.002 - (x / (W / 2)) ** 2 * 0.006, PZ - L / 2 + 0.01 - (i === 1 ? 0.003 : 0) + (i === 3 ? 0.008 : 0)];
    const segs = [[...add(knuck, d, -0.02), ...knuck, r0 * 1.12, r0 * 1.06]];
    let p = knuck;
    bones.forEach((len, b) => {
      const c = bends[b], cs = Math.cos(c), sn = Math.sin(c);
      const nd = [d[0] * cs - up[0] * sn, d[1] * cs - up[1] * sn, d[2] * cs - up[2] * sn]; up = [up[0] * cs + d[0] * sn, up[1] * cs + d[1] * sn, up[2] * cs + d[2] * sn]; d = nd;
      const end = add(p, d, len), ra = r0 + (r1 - r0) * (b / 3), rb = r0 + (r1 - r0) * ((b + 1) / 3) * (b === 2 ? 0.95 : 1);
      segs.push([...p, ...end, ra * (b ? 1.02 : 1.06), rb * 1.02]);
      if (b === 0) { const m0 = add(add(p, d, len * 0.22), up, ra * 0.5), m1 = add(add(p, d, len * 0.72), up, ra * 0.5); pads.push([...m0, ...m1, ra * 0.7, ra * 0.66]); }   /* padded patch on the first bone */
      if (i === 2 && b === 0) at.ring = { p: add(p, d, len * 0.5), d, r: ra };
      p = end;
    });
    fingers.push(segs);
  });
  const thumb = [[-0.016, -0.007, -0.02, -0.038, -0.01, -0.038, 0.0175, 0.0152], [-0.038, -0.01, -0.038, -0.056, -0.01, -0.058, 0.0152, 0.0128], [-0.056, -0.01, -0.058, -0.068, -0.006, -0.077, 0.0128, 0.0116], [-0.068, -0.006, -0.077, -0.075, -0.001, -0.094, 0.0116, 0.0098]];
  const heel = [-0.012, -0.009, -0.014, -0.034, -0.011, -0.036, 0.016, 0.0135];   /* the fleshy pad between thumb and wrist */
  const kz = PZ - L / 2 + 0.019, knuckPad = [];   /* raised padded strip across the knuckles, following the arch */
  for (let k = -4; k <= 4; k++) { const x = k * 0.0094; knuckPad.push([x, palmTop(x) - 0.0042, kz - (x / 0.04) ** 2 * 0.004]); }
  const knuckBumps = [-0.0315, -0.0102, 0.0108, 0.0315].map((x) => { const y = palmTop(x) - 0.0034, z = kz - 0.004 - (x / 0.04) ** 2 * 0.004; return [x - 0.0045, y, z, x + 0.0045, y, z, 0.0072, 0.0072]; });
  const seam = []; for (let k = 0; k <= 14; k++) { const a = Math.PI * (k / 14), x = -Math.cos(a) * 0.027; seam.push([x, palmTop(x) - 0.0004, -0.026 - Math.sin(a) * 0.036]); }   /* U-shaped panel seam on the back */
  seam.unshift([-0.027, palmTop(0.027), -0.004]); seam.push([0.027, palmTop(0.027), -0.004]);
  const seam2 = []; for (let k = 0; k <= 8; k++) { const x = -0.04 + k * 0.01; seam2.push([x, palmTop(x) + 0.0002, kz + 0.0105 - (x / 0.04) ** 2 * 0.004]); }   /* seam behind the knuckle strip */
  at.knuckles = [0, palmTop(0), kz];
  const knuckSegs = knuckPad.slice(1).map((p, i) => [...knuckPad[i], ...p, 0.0078, 0.0078]);
  return { fingers, pads, thumb, heel, knuckSegs, knuckBumps, seam, seam2, at };
}

/* the whole glove as one distance function of a point in the arm frame. P (optional) receives the part distances for shading. */
function makeSdf(H, glove, R) {
  return (x, y, z, P) => {
    const hx = R[0] * x + R[1] * y + R[2] * z, hy = R[3] * x + R[4] * y + R[5] * z, hz = R[6] * x + R[7] * y + R[8] * z;   /* into the hand frame */
    let d = palmD(hx, hy, hz);
    if (d < 0.09) {
      let f = 1e9;
      for (const segs of H.fingers) { let g = 1e9; for (const s of segs) g = smin(g, cone(hx, hy, hz, s), 0.004); f = Math.min(f, g); }
      d = smin(d, f, 0.007);
      let t = 1e9; for (const s of H.thumb) t = smin(t, cone(hx, hy, hz, s), 0.005);
      d = smin(d, smin(t, cone(hx, hy, hz, H.heel), 0.01), 0.011);
    }
    d = smin(d, cone(hx, hy, hz, [0, -0.001, -0.05, 0, -0.003, -0.002, 0.0255, 0.0245], 0.8), 0.012);   /* glove wrist, oval */
    const dh0 = d;
    let dp = 1e9, dg = 1e9;
    if (glove && Math.abs(d) < 0.008) {   /* padding + seams, only near the surface */
      for (const s of H.knuckSegs) dp = Math.min(dp, cone(hx, hy, hz, s));
      for (const s of H.pads) dp = Math.min(dp, cone(hx, hy, hz, s, 0.7));
      for (const s of H.knuckBumps) dp = smin(dp, cone(hx, hy, hz, s, 0.8), 0.003);
      d = smin(d, dp, 0.0022);
      dg = Math.min(polyDist(hx, hy, hz, H.seam), polyDist(hx, hy, hz, H.seam2));
      d = smin(d, dg - 0.0014, 0.0016);
    }
    let dc = 1e9, ds = 1e9;
    if (glove) {   /* the cuff, in the arm frame: padded band, strap ridge, groove, rolled edge, a recess round the bare wrist */
      const qx = x / 1.28, qy = (y + 0.002) / 0.86, rq = Math.sqrt(qx * qx + qy * qy);
      const Rz = 0.0318 + 0.0034 * sstep(0.008, 0.013, z) * (1 - sstep(0.024, 0.029, z)) + 0.0024 * sstep(0.039, 0.044, z);
      const rr = 0.0055, a = (rq - Rz) * 0.86 + rr, b = Math.max(-0.005 - z, z - 0.054) + rr;
      dc = Math.min(Math.max(a, b), 0) + Math.sqrt(Math.max(a, 0) ** 2 + Math.max(b, 0) ** 2) - rr;
      dc = smax(dc, -(Math.hypot((rq - Rz) * 0.86, z - 0.034) - 0.0013), 0.0008);   /* groove ring */
      dc = smax(dc, -Math.max((rq - 0.0284) * 0.86, 0.048 - z), 0.0016);           /* recess the bare wrist comes out of */
      ds = (Math.hypot((x - 0.0451) * 2, y + 0.002, z - 0.0185) - 0.0045) * 0.5;     /* press stud on the pinky side of the strap */
      d = smin(d, smin(dc, ds, 0.0008), 0.0025);
    } else d = smin(d, cone(x, y, z, [0, -0.003, -0.012, 0, -0.002, 0.07, 0.0265, 0.027], 0.84), 0.012);   /* cosmetic hand: the wrist runs on into the arm */
    if (P) { P.h = dh0; P.p = dp; P.g = dg; P.c = dc; P.s = ds; }
    return d;
  };
}

/* surface nets: one vertex per cell the surface crosses, one quad per crossed grid edge; then snapped onto the surface */
function polygonize(THREE, sdf, paint, lo, hi, h) {
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
  const C = h * 4, cx = Math.ceil((nx - 1) / 4) + 1, cy = Math.ceil((ny - 1) / 4) + 1, cz = Math.ceil((nz - 1) / 4) + 1;
  const coarse = new Float32Array(cx * cy * cz);   /* a coarse pass first: far from the surface the fine grid just copies it */
  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) coarse[i + cx * (j + cy * k)] = sdf(lo[0] + i * C, lo[1] + j * C, lo[2] + k * C);
  const f = new Float32Array(nx * ny * nz), band = C * 1.4;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = coarse[Math.round(i / 4) + cx * (Math.round(j / 4) + cy * Math.round(k / 4))];
    f[i + nx * (j + ny * k)] = Math.abs(c) > band ? c : sdf(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  }
  const at = (i, j, k) => f[i + nx * (j + ny * k)], vid = new Int32Array(nx * ny * nz).fill(-1), pos = [];
  const EDGES = []; for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) EDGES.push([a, a | b]);
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0; for (let c = 0; c < 8; c++) { cv[c] = at(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1)); if (cv[c] < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of EDGES) { if ((cv[a] < 0) === (cv[b] < 0)) continue; const t = cv[a] / (cv[a] - cv[b]);
      sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t; n++; }
    vid[i + nx * (j + ny * k)] = pos.length / 3; pos.push(lo[0] + (i + sx / n) * h, lo[1] + (j + sy / n) * h, lo[2] + (k + sz / n) * h);
  }
  const idx = [], cell = (i, j, k) => vid[i + nx * (j + ny * k)];
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const s0 = at(i, j, k) < 0; if (s0 !== (at(i + 1, j, k) < 0)) quad(cell(i, j - 1, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i, j - 1, k), !s0); }
  for (let k = 1; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const s0 = at(i, j, k) < 0; if (s0 !== (at(i, j + 1, k) < 0)) quad(cell(i - 1, j, k - 1), cell(i - 1, j, k), cell(i, j, k), cell(i, j, k - 1), !s0); }
  for (let k = 0; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const s0 = at(i, j, k) < 0; if (s0 !== (at(i, j, k + 1) < 0)) quad(cell(i - 1, j - 1, k), cell(i, j - 1, k), cell(i, j, k), cell(i - 1, j, k), !s0); }
  /* snap each vertex onto the surface and take its normal from the field's gradient (smooth, no faceting) */
  const e = h * 0.25, nor = new Float32Array(pos.length), col = new Float32Array(pos.length), P = {};
  const grad = (x, y, z, o) => { o[0] = sdf(x + e, y, z) - sdf(x - e, y, z); o[1] = sdf(x, y + e, z) - sdf(x, y - e, z); o[2] = sdf(x, y, z + e) - sdf(x, y, z - e); const l = Math.hypot(o[0], o[1], o[2]) || 1; o[0] /= l; o[1] /= l; o[2] /= l; };
  const g = [0, 0, 0];
  for (let v = 0; v < pos.length; v += 3) {
    /* one gradient serves both the snap and the normal (the surface-nets vertex is already within a cell of the surface) */
    const d = sdf(pos[v], pos[v + 1], pos[v + 2], P); grad(pos[v], pos[v + 1], pos[v + 2], g); const m = Math.min(Math.abs(d), h * 0.5) * Math.sign(d);
    pos[v] -= g[0] * m; pos[v + 1] -= g[1] * m; pos[v + 2] -= g[2] * m; nor[v] = g[0]; nor[v + 1] = g[1]; nor[v + 2] = g[2]; const s = paint(P); col[v] = s; col[v + 1] = s; col[v + 2] = s;
  }
  /* make every triangle face outward (checked against the field's gradient) */
  let agree = 0; for (let t = 0; t < idx.length; t += 3) { const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], wx = pos[c] - pos[a], wy = pos[c + 1] - pos[a + 1], wz = pos[c + 2] - pos[a + 2];
    agree += Math.sign((uy * wz - uz * wy) * nor[a] + (uz * wx - ux * wz) * nor[a + 1] + (ux * wy - uy * wx) * nor[a + 2]); }
  if (agree < 0) for (let t = 0; t < idx.length; t += 3) { const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx); geo.userData.keep = true; return geo;
}

/* panel shading: base glove 1, padding darker, seams darkest, cuff a little darker, the stud lighter */
const paint = (P) => {
  let s = 1;
  s *= 1 - 0.38 * (1 - sstep(0.0002, 0.0012, P.p));
  s *= 1 - 0.3 * (1 - sstep(-0.001, 0.002, P.c - P.h));
  s *= 1 + 0.25 * (1 - sstep(0.0012, 0.0019, P.g));
  if (P.s < 0.0006) s = 1.5;
  return s;
};

const CACHE = new Map();
export function buildFpHand(THREE, utils, o) {
  const M = o.mats, glove = !!o.glove, wr = o.wrist || [0, 0], g = new THREE.Group();
  const hg = new THREE.Group(); hg.rotation.set(wr[0], wr[1], 0, 'YXZ'); g.add(hg);   /* the hand's bent frame: extras (ring, lights) go in here */
  const H = handShape(), key = (glove ? 'g' : 'b') + wr.join(',');
  let geo = CACHE.get(key);
  if (!geo) {
    hg.updateMatrix(); const e = hg.matrix.elements, R = [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]];   /* inverse rotation = transpose: rows of R are the hand's axes */
    const sdf = makeSdf(H, glove, R);
    /* bounds: the hand's key points bent into the arm frame, plus the cuff */
    const lo = [-0.06, -0.06, -0.02], hi = [0.06, 0.03, glove ? 0.064 : 0.08], v = new THREE.Vector3();
    const pts = [[0, 0, -0.11], [-0.05, 0, -0.11], [0.05, 0, -0.11], ...H.fingers.flat().map((s) => [s[3], s[4], s[5]]), ...H.thumb.map((s) => [s[3], s[4], s[5]])];
    for (const p of pts) { v.set(p[0], p[1], p[2]).applyEuler(hg.rotation); for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], v.getComponent(a) - 0.022); hi[a] = Math.max(hi[a], v.getComponent(a) + 0.022); } }
    geo = polygonize(THREE, sdf, paint, lo, hi, 0.002); CACHE.set(key, geo);
  }
  const mesh = (geom, mat) => { const m = new THREE.Mesh(geom, mat); m.renderOrder = 10; m.frustumCulled = false; g.add(m); return m; };
  mesh(geo, M.glove);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  /* bare wrist + forearm, and the sleeve (they start inside the cuff) */
  mesh(sweep(THREE, [V(0, -0.002, 0.03), V(0, -0.002, 0.2), V(0, 0, 0.45)], [0.0262, 0.031, 0.04], { fx: 1.18, fy: 0.9, capEnd: false, seg: 24 }), M.skin);
  if (M.sleeve) {
    mesh(sweep(THREE, [V(0, -0.002, 0.12), V(0, -0.001, 0.3), V(0, 0, 0.6)], [0.044, 0.052, 0.066], { fx: 1.12, fy: 0.95, capStart: false, capEnd: false, seg: 28 }), M.sleeve);
    for (let i = 0; i < 3; i++) { const c = new THREE.TorusGeometry(0.044 + i * 0.0008, 0.0055, 8, 32); c.scale(1.12, 0.95, 1); mesh(c, M.sleeve).position.set(0, -0.002, 0.122 + i * 0.011); }   /* ribbed cuff */
  }
  const at = { ring: { p: V(...H.at.ring.p), d: V(...H.at.ring.d), r: H.at.ring.r }, wrist: V(0, -0.002, 0.03), knuckles: V(...H.at.knuckles) };
  if (o.extras) o.extras(g, at, mesh, hg);
  return g;
}
