// The z-fighting finder used by scripts/zaudit-all.js and scripts/check.js. Pure geometry maths, nothing is rendered.
// It takes every visible triangle under a three.js object (merged, instanced, .glb, rotated: all the same), finds triangles that
// lie in (almost) the same plane, face the same way and overlap, and works out from the camera's near plane whether a 24-bit
// depth buffer can still tell them apart at the distance where the overlap is big enough to see.
// Written without imports so the same function runs in Node and (as text) inside the page: zAuditCore(root, opts) -> report.
//   opts: at [x,y,z] + radius = only look at things near that point; near = camera near plane; far = furthest useful view distance
// report.fights: real problems. report.sameLook: coplanar, but both sides look identical, so nothing can flicker (merge seams).
// report.hidden: buried inside something or lying face down on the floor. report.twice: the same mesh drawn twice in one place.
function zAuditCore(root, opts = {}) {
  const near = opts.near || 0.25, far = opts.far || 120, R = opts.radius || Infinity, at = opts.at || null, MIN_TRI = opts.minTri || 1.5e-4, MIN_OVER = opts.minOver || 6e-4, MAX_GAP = 0.02;
  const t0 = Date.now(), objs = [], mats = new Map(), geos = new Map(); let truncated = false;
  let cap = 1 << 17, n = 0, P = new Float64Array(cap * 9), N = new Float64Array(cap * 4), A = new Float32Array(cap), O = new Int32Array(cap), I = new Int32Array(cap), M = new Int32Array(cap), C = new Uint32Array(cap);
  const grow = () => { cap *= 2; const g = (T, a, k) => { const b = new T(cap * k); b.set(a); return b; }; P = g(Float64Array, P, 9); N = g(Float64Array, N, 4); A = g(Float32Array, A, 1); O = g(Int32Array, O, 1); I = g(Int32Array, I, 1); M = g(Int32Array, M, 1); C = g(Uint32Array, C, 1); };
  const matList = [];
  const matOf = (m) => { let e = mats.get(m); if (e) return e; const hex = (c) => (c && c.getHexString ? c.getHexString() : '-');
    const tex = !!(m.map || m.emissiveMap || m.alphaMap || m.isShaderMaterial);
    e = { i: matList.length, side: m.side || 0, off: m.polygonOffset ? (m.polygonOffsetFactor || 0) * 1 + (m.polygonOffsetUnits || 0) * 0.25 : 0, write: m.depthWrite !== false, test: m.depthTest !== false, clear: !!m.transparent && (m.opacity < 1 || !!m.map), show: m.visible !== false && !(m.transparent && m.opacity <= 0.004), hex: hex(m.color),
      look: tex ? 'tex' + m.uuid : [m.type, hex(m.color), hex(m.emissive), m.emissive ? m.emissiveIntensity : 0, m.metalness, m.roughness, m.opacity, m.transparent].join() };
    matList.push(e); mats.set(m, e); return e; };
  const geoOf = (g) => { let e = geos.get(g); if (e) return e; const p = g.attributes.position, ix = g.index, cnt = ix ? ix.count : p.count, V = new Float64Array(p.count * 3); let r = 0, x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); V[i * 3] = x; V[i * 3 + 1] = y; V[i * 3 + 2] = z; x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z); x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z); }
    const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]; for (let i = 0; i < p.count; i++) r = Math.max(r, Math.hypot(V[i * 3] - c[0], V[i * 3 + 1] - c[1], V[i * 3 + 2] - c[2]));
    e = { V, ix: ix ? ix.array : null, cnt, c, r, size: [x1 - x0, y1 - y0, z1 - z0], col: g.attributes.color || null }; geos.set(g, e); return e; };
  const label = (o) => { const q = []; let k = o; for (let i = 0; k && i < 9; i++, k = k.parent) { const nm = k.name || (k.userData && (k.userData.zname || k.userData.key || k.userData.kind || k.userData.id)); if (nm && k.type !== 'Scene' && q.length < 3) q.unshift(String(nm).slice(0, 40)); } return q.join('/'); };
  const addTris = (oi, inst, e, mw, m, a, b, instCol, sc) => {
    const V = e.V, W = [0, 0, 0, 0, 0, 0, 0, 0, 0], flip = mw[0] * (mw[5] * mw[10] - mw[9] * mw[6]) - mw[4] * (mw[1] * mw[10] - mw[9] * mw[2]) + mw[8] * (mw[1] * mw[6] - mw[5] * mw[2]) < 0;
    for (let t = a; t + 2 < b; t += 3) {
      for (let k = 0; k < 3; k++) { const v = (e.ix ? e.ix[t + k] : t + k) * 3, x = V[v], y = V[v + 1], z = V[v + 2]; W[k * 3] = mw[0] * x + mw[4] * y + mw[8] * z + mw[12]; W[k * 3 + 1] = mw[1] * x + mw[5] * y + mw[9] * z + mw[13]; W[k * 3 + 2] = mw[2] * x + mw[6] * y + mw[10] * z + mw[14]; }
      const ux = W[3] - W[0], uy = W[4] - W[1], uz = W[5] - W[2], vx = W[6] - W[0], vy = W[7] - W[1], vz = W[8] - W[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const L = Math.hypot(nx, ny, nz); if (!(L / 2 > MIN_TRI)) continue;
      if (at && L < 50) { const cx = (W[0] + W[3] + W[6]) / 3 - at[0], cy = (W[1] + W[4] + W[7]) / 3 - at[1], cz = (W[2] + W[5] + W[8]) / 3 - at[2]; if (cx * cx + cy * cy + cz * cz > R * R) continue; }
      const s = (flip ? -1 : 1) * (m.side === 1 ? -1 : 1) / L; nx *= s; ny *= s; nz *= s; if (n >= cap) grow();
      P.set(W, n * 9); N[n * 4] = nx; N[n * 4 + 1] = ny; N[n * 4 + 2] = nz; N[n * 4 + 3] = nx * (W[0] - sc[0]) + ny * (W[1] - sc[1]) + nz * (W[2] - sc[2]); A[n] = L / 2; O[n] = oi; I[n] = inst; M[n] = m.i;
      let c = instCol; if (e.col && !m.noVc) { const v = e.ix ? e.ix[t] : t; c = (c * 31 + Math.round(e.col.getX(v) * 63) * 4096 + Math.round(e.col.getY(v) * 63) * 64 + Math.round(e.col.getZ(v) * 63)) >>> 0; } C[n] = c; n++;
    }
  };
  root.updateMatrixWorld(true);
  const sc = at || [root.matrixWorld.elements[12], root.matrixWorld.elements[13], root.matrixWorld.elements[14]], mul = (a, b) => { const r = new Array(16); for (let c = 0; c < 4; c++) for (let w = 0; w < 4; w++) r[c * 4 + w] = a[w] * b[c * 4] + a[4 + w] * b[c * 4 + 1] + a[8 + w] * b[c * 4 + 2] + a[12 + w] * b[c * 4 + 3]; return r; };
  const twiceMap = new Map(), twice = [];
  const visit = (o) => {
    if (!o.visible) return;
    if (o.isMesh && !o.isSkinnedMesh && o.geometry && o.geometry.attributes.position && !(o.isInstancedMesh && !o.count)) {
      const g = o.geometry, e = geoOf(g), oi = objs.length, ms = Array.isArray(o.material) ? o.material : [o.material]; objs.push(o);
      const list = [], dr = g.drawRange, lo = Math.max(0, dr.start || 0), hi = Math.min(e.cnt, isFinite(dr.count) ? lo + dr.count : e.cnt);
      if (ms.length > 1 && g.groups.length) for (const gr of g.groups) { const m = ms[gr.materialIndex]; if (m) list.push([matOf(m), Math.max(lo, gr.start), Math.min(hi, gr.start + gr.count)]); } else if (ms[0]) { const m = matOf(ms[0]); m.noVc = !ms[0].vertexColors; list.push([m, lo, hi]); }
      const cntI = o.isInstancedMesh ? o.count : 1, mwO = o.matrixWorld.elements;
      for (let k = 0; k < cntI; k++) {
        const mw = o.isInstancedMesh ? mul(mwO, o.instanceMatrix.array.subarray(k * 16, k * 16 + 16)) : mwO, s = Math.max(Math.hypot(mw[0], mw[1], mw[2]), Math.hypot(mw[4], mw[5], mw[6]), Math.hypot(mw[8], mw[9], mw[10])); if (!(s > 1e-4)) continue;
        const cx = mw[0] * e.c[0] + mw[4] * e.c[1] + mw[8] * e.c[2] + mw[12], cy = mw[1] * e.c[0] + mw[5] * e.c[1] + mw[9] * e.c[2] + mw[13], cz = mw[2] * e.c[0] + mw[6] * e.c[1] + mw[10] * e.c[2] + mw[14];
        if (at && Math.hypot(cx - at[0], cy - at[1], cz - at[2]) - e.r * s > R) continue;
        let ic = 0; if (o.isInstancedMesh && o.instanceColor) { const a = o.instanceColor.array; ic = (Math.round(a[k * 3] * 255) * 65536 + Math.round(a[k * 3 + 1] * 255) * 256 + Math.round(a[k * 3 + 2] * 255) + 1) >>> 0; }
        if (list.some(([m]) => m.show && m.test && m.write)) { const key = g.uuid + Array.from(mw, (v) => v.toFixed(3)).join(), q = twiceMap.get(key); if (q !== undefined) { if (twice.length < 200) twice.push([q, oi]); } else twiceMap.set(key, oi); }
        for (const [m, a, b] of list) if (m.show && m.test) { if (n > 6e6) { truncated = true; break; } addTris(oi, k, e, mw, m, a, b, ic, sc); }
      }
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
  const t1 = Date.now();
  // --- group by facing (a triangle near the edge of a normal cell goes in both cells), then sweep along one axis of the plane
  const Q = 24, buckets = new Map(), put = (a, b, c, i) => { const k = (a + 40) * 10000 + (b + 40) * 100 + (c + 40); let l = buckets.get(k); if (!l) buckets.set(k, (l = [])); l.push(i); };
  const cells = (v) => { const f = v * Q, r = Math.round(f), d = f - r; return Math.abs(d) > 0.5 - 0.004 * Q ? [r, r + Math.sign(d)] : [r]; };
  for (let i = 0; i < n; i++) { const X = N[i * 4], Y = N[i * 4 + 1], Z = N[i * 4 + 2]; for (const a of cells(X)) for (const b of cells(Y)) for (const c of cells(Z)) put(a, b, c, i); if (matList[M[i]].side === 2) for (const a of cells(-X)) for (const b of cells(-Y)) for (const c of cells(-Z)) put(a, b, c, i + n); }   /* index + n = the back of a two-sided triangle */
  const clip = (poly, ax, ay, bx, by) => { const out = []; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length], sp = (bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax), sq = (bx - ax) * (q[1] - ay) - (by - ay) * (q[0] - ax); if (sp >= 0) out.push(p); if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) { const t = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } } return out; };
  const pairs = new Map(), seen = new Set(); let tests = 0;
  for (const [key, l] of buckets) {
    if (l.length < 2) continue; const k0 = Math.floor(key / 10000) - 40, k1 = Math.floor(key / 100) % 100 - 40, k2 = key % 100 - 40, kl = Math.hypot(k0, k1, k2) || 1, bn = [k0 / kl, k1 / kl, k2 / kl];
    const h = Math.abs(bn[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], U = [h[1] * bn[2] - h[2] * bn[1], h[2] * bn[0] - h[0] * bn[2], h[0] * bn[1] - h[1] * bn[0]], ul = Math.hypot(...U); U[0] /= ul; U[1] /= ul; U[2] /= ul; const VV = [bn[1] * U[2] - bn[2] * U[1], bn[2] * U[0] - bn[0] * U[2], bn[0] * U[1] - bn[1] * U[0]];
    const m = l.length, u0 = new Float64Array(m), u1 = new Float64Array(m), v0 = new Float64Array(m), v1 = new Float64Array(m), dd = new Float64Array(m), d1 = new Float64Array(m);
    for (let j = 0; j < m; j++) { const i = l[j] % n; let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity, e = Infinity, f = -Infinity; for (let k = 0; k < 3; k++) { const x = P[i * 9 + k * 3] - sc[0], y = P[i * 9 + k * 3 + 1] - sc[1], z = P[i * 9 + k * 3 + 2] - sc[2], u = x * U[0] + y * U[1] + z * U[2], v = x * VV[0] + y * VV[1] + z * VV[2], w = x * bn[0] + y * bn[1] + z * bn[2]; a = Math.min(a, u); b = Math.max(b, u); c = Math.min(c, v); d = Math.max(d, v); e = Math.min(e, w); f = Math.max(f, w); } u0[j] = a; u1[j] = b; v0[j] = c; v1[j] = d; dd[j] = e; d1[j] = f; }
    const ord = Array.from({ length: m }, (_, i) => i).sort((a, b) => Math.floor(dd[a]) - Math.floor(dd[b]) || u0[a] - u0[b]), act = [];
    /* slabs of 1 m along the normal keep the active list short; triangles that reach into the next slab stay active there */
    const slabs = new Map(); for (const j of ord) for (let s = Math.floor(dd[j] - MAX_GAP); s <= Math.floor(d1[j] + MAX_GAP) && s < Math.floor(dd[j]) + 60; s++) { let q = slabs.get(s); if (!q) slabs.set(s, (q = [])); q.push(j); }
    for (const q of slabs.values()) {
      if (q.length < 2) continue; q.sort((a, b) => u0[a] - u0[b]); act.length = 0;
      for (const j of q) {
        let w = 0; for (let k = 0; k < act.length; k++) if (u1[act[k]] > u0[j]) act[w++] = act[k]; act.length = w;
        for (const k of act) {
          if (v0[k] >= v1[j] || v1[k] <= v0[j] || dd[k] > d1[j] + MAX_GAP || dd[j] > d1[k] + MAX_GAP) continue; tests++;
          const a = l[j] % n, b = l[k] % n, sa = l[j] >= n ? -1 : 1, sb = l[k] >= n ? -1 : 1; if (a === b) continue;
          const ma = matList[M[a]], mb = matList[M[b]]; if (!ma.write && !mb.write) continue; if (O[a] === O[b] && I[a] === I[b] && I[a] > 0) continue;
          const nax = N[a * 4] * sa, nay = N[a * 4 + 1] * sa, naz = N[a * 4 + 2] * sa, nbx = N[b * 4] * sb, nby = N[b * 4 + 1] * sb, nbz = N[b * 4 + 2] * sb; if (nax * nbx + nay * nby + naz * nbz < 0.99999) continue;
          const id = a < b ? a * 6e6 + b : b * 6e6 + a, sid = id * 2 + (nax * 3.1 + nay * 7.3 + naz * 11.7 > 0 ? 1 : 0); if (seen.has(sid)) continue;
          // overlap in the plane of a
          const pt = (i) => { const o = []; for (let c = 0; c < 3; c++) { const x = P[i * 9 + c * 3] - sc[0], y = P[i * 9 + c * 3 + 1] - sc[1], z = P[i * 9 + c * 3 + 2] - sc[2]; o.push([x * U[0] + y * U[1] + z * U[2], x * VV[0] + y * VV[1] + z * VV[2]]); } if ((o[1][0] - o[0][0]) * (o[2][1] - o[0][1]) - (o[1][1] - o[0][1]) * (o[2][0] - o[0][0]) < 0) o.reverse(); return o; };
          let poly = pt(a); const tb = pt(b); for (let c = 0; c < 3 && poly.length; c++) poly = clip(poly, tb[c][0], tb[c][1], tb[(c + 1) % 3][0], tb[(c + 1) % 3][1]); if (poly.length < 3) continue;
          let ar = 0, cu = 0, cv = 0; for (let c = 0; c < poly.length; c++) { const q2 = poly[(c + 1) % poly.length], x = poly[c][0] * q2[1] - q2[0] * poly[c][1]; ar += x; cu += poly[c][0]; cv += poly[c][1]; } ar = Math.abs(ar) / 2; if (ar < 2e-5) continue; cu /= poly.length; cv /= poly.length;
          // where the line (cu, cv) along the bucket normal meets both planes
          const hit = (i) => { const c = N[i * 4] * bn[0] + N[i * 4 + 1] * bn[1] + N[i * 4 + 2] * bn[2], r = N[i * 4 + 3] - cu * (N[i * 4] * U[0] + N[i * 4 + 1] * U[1] + N[i * 4 + 2] * U[2]) - cv * (N[i * 4] * VV[0] + N[i * 4 + 1] * VV[1] + N[i * 4 + 2] * VV[2]); return r / c; };
          const wa = hit(a), wb = hit(b), gap = wa - wb; if (Math.abs(gap) > MAX_GAP) continue; seen.add(sid);
          const top = gap >= 0 ? a : b, low = gap >= 0 ? b : a, mt = matList[M[top]], ml = matList[M[low]], g = Math.abs(gap); if (g > 1e-5 && mt.off < ml.off) continue; if (g <= 1e-5 && mt.off !== ml.off) continue;   /* the upper one is pulled to the camera: safe */
          const same = ma.look === mb.look && C[a] === C[b] && !ma.clear && !mb.clear, up = O[top] === O[low] && I[top] === I[low];
          const kk = (O[a] < O[b] ? O[a] + '_' + O[b] : O[b] + '_' + O[a]) + '_' + (O[a] === O[b] && I[a] !== I[b] ? Math.min(I[a], I[b]) + '.' + Math.max(I[a], I[b]) : (O[a] < O[b] ? I[a] + '.' + I[b] : I[b] + '.' + I[a])) + '_' + Math.min(M[a], M[b]) + '.' + Math.max(M[a], M[b]) + '_' + (same ? 1 : 0) + '_' + key + '_' + Math.round(g * 500);
          let p = pairs.get(kk); if (!p) pairs.set(kk, (p = { a: top, b: low, area: 0, gap: g, same, self: up, pulled: mt.off > ml.off, big: [] })); p.area += ar; if (p.gap > g) p.gap = g;
          const wp = [sc[0] + U[0] * cu + VV[0] * cv + bn[0] * Math.max(wa, wb), sc[1] + U[1] * cu + VV[1] * cv + bn[1] * Math.max(wa, wb), sc[2] + U[2] * cu + VV[2] * cv + bn[2] * Math.max(wa, wb)]; p.big.push([ar, wp, bn]); if (p.big.length > 4) { p.big.sort((x, y) => y[0] - x[0]); p.big.length = 4; }
        }
        act.push(j);
      }
    }
  }
  const t2 = Date.now();
  // --- keep what a 24-bit depth buffer cannot separate where a person can still see it
  const names = (i) => { const o = objs[O[i]], g = o.geometry, m = matList[M[i]], e = geos.get(g), l = label(o); return `${l ? l + ' ' : ''}${o.isInstancedMesh ? 'Inst ' : ''}${g.type === 'BufferGeometry' ? 'mesh' : g.type.replace('Geometry', '')}[${e.size.map((v) => +v.toFixed(2)).join('x')}] #${m.hex}${m.off ? ' decal' + (m.off < -2 ? Math.round(-m.off / 2) : '') : ''}${m.clear ? ' see-through' : ''}`; };
  const step = (D) => (D * D) / (near * 16777216), out = { fights: [], sameLook: 0, hidden: 0, twice: [], tris: n, objects: objs.length, truncated, tests }, agg = new Map();
  const dirs = []; for (let r = 0; r < 4; r++) for (let k = 0; k < (r ? 8 : 1); k++) { const el = [0, 0.6, 1.1, 1.42][r], az = (k / 8) * Math.PI * 2 + r * 0.3; dirs.push([Math.sin(el) * Math.cos(az), Math.sin(el) * Math.sin(az), Math.cos(el)]); }
  const RAY = opts.outside ? 1e3 : 6, CLEAR = 0.08, ROOM = opts.room || 1;   /* outside: a single model, only seen from outside. Hitting the back of anything first means the point is inside a solid (two-sided .glb materials too); a camera needs ROOM metres of free space in front */
  let L = new Int32Array(1024);
  const open = (p, nn) => {   /* can a camera look at this point from its front? Some ray must get away without hitting the back of a surface */
    const h = Math.abs(nn[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], u = [h[1] * nn[2] - h[2] * nn[1], h[2] * nn[0] - h[0] * nn[2], h[0] * nn[1] - h[1] * nn[0]], ul = Math.hypot(...u); u[0] /= ul; u[1] /= ul; u[2] /= ul; const v = [nn[1] * u[2] - nn[2] * u[1], nn[2] * u[0] - nn[0] * u[2], nn[0] * u[1] - nn[1] * u[0]], ox = p[0] + nn[0] * 0.003, oy = p[1] + nn[1] * 0.003, oz = p[2] + nn[2] * 0.003, pd = ox * nn[0] + oy * nn[1] + oz * nn[2]; let nl = 0;
    for (let i = 0; i < n; i++) { const m = matList[M[i]]; if (m.clear || !m.write) continue; const q = i * 9;
      if (P[q] * nn[0] + P[q + 1] * nn[1] + P[q + 2] * nn[2] < pd && P[q + 3] * nn[0] + P[q + 4] * nn[1] + P[q + 5] * nn[2] < pd && P[q + 6] * nn[0] + P[q + 7] * nn[1] + P[q + 8] * nn[2] < pd) continue;
      if (Math.min(P[q], P[q + 3], P[q + 6]) > ox + RAY || Math.max(P[q], P[q + 3], P[q + 6]) < ox - RAY || Math.min(P[q + 1], P[q + 4], P[q + 7]) > oy + RAY || Math.max(P[q + 1], P[q + 4], P[q + 7]) < oy - RAY || Math.min(P[q + 2], P[q + 5], P[q + 8]) > oz + RAY || Math.max(P[q + 2], P[q + 5], P[q + 8]) < oz - RAY) continue; if (nl >= L.length) { const b = new Int32Array(nl * 2); b.set(L); L = b; } L[nl++] = i; }
    for (const d of dirs) { const Dx = u[0] * d[0] + v[0] * d[1] + nn[0] * d[2], Dy = u[1] * d[0] + v[1] * d[1] + nn[1] * d[2], Dz = u[2] * d[0] + v[2] * d[1] + nn[2] * d[2]; let best = RAY, back = false;
      for (let k = 0; k < nl; k++) { const i = L[k], q = i * 9, ax = P[q], ay = P[q + 1], az = P[q + 2], ex = P[q + 3] - ax, ey = P[q + 4] - ay, ez = P[q + 5] - az, fx = P[q + 6] - ax, fy = P[q + 7] - ay, fz = P[q + 8] - az, hx = Dy * fz - Dz * fy, hy = Dz * fx - Dx * fz, hz = Dx * fy - Dy * fx, det = ex * hx + ey * hy + ez * hz; if (det < 1e-12 && det > -1e-12) continue;
        const f = 1 / det, sx = ox - ax, sy = oy - ay, sz = oz - az, uu = f * (sx * hx + sy * hy + sz * hz); if (uu < 0 || uu > 1) continue; const qx = sy * ez - sz * ey, qy = sz * ex - sx * ez, qz = sx * ey - sy * ex, vv = f * (Dx * qx + Dy * qy + Dz * qz); if (vv < 0 || uu + vv > 1) continue; const t = f * (fx * qx + fy * qy + fz * qz); if (t > 1e-5 && t < best) { best = t; back = Dx * N[i * 4] + Dy * N[i * 4 + 1] + Dz * N[i * 4 + 2] > 0; if (opts.outside) break; } }
      if (best >= RAY || (!back && !opts.outside && best > ROOM && best * d[2] > CLEAR)) return true; }
    return false;
  };
  const buried = new Map();
  let base = Infinity; if (opts.outside) for (let i = 0; i < n * 9; i += 3) base = Math.min(base, P[i + 1]);   /* a model's own underside stands on something */
  const list = [...pairs.values()].filter((p) => p.area > MIN_OVER); let checked = 0;
  for (const p of list.sort((x, y) => y.area - x.area)) {
    const Dv = Math.min(far, 400 * Math.sqrt(p.area)), need = Math.max(1.5e-5, 2 * step(Dv)) * (p.pulled ? 3 : 1); if (p.gap > need) continue;
    if (p.same) { out.sameLook++; continue; }
    const na = names(p.a), nb = names(p.b), k = na + '|' + nb; let g = agg.get(k); if (g && g.n >= 1) { g.n++; continue; }
    if (buried.get(k) >= 8) { out.hidden++; continue; }   /* the 8 biggest copies are all buried: so are the rest */
    if (checked++ > (opts.maxChecks || 400)) { out.truncated = true; break; }
    const big = p.big.sort((x, y) => y[0] - x[0]).slice(0, 3).find(([, w, nn]) => !(nn[1] < -0.95 && w[1] < base + 0.01) && open(w, nn)); if (!big) { out.hidden++; buried.set(k, (buried.get(k) || 0) + 1); continue; }
    const from = Math.sqrt((p.gap * near * 16777216) / 2), w = big[1], nn = big[2]; agg.set(k, (g = { n: 1, over: na, under: nb, gap: +(p.gap * 1000).toFixed(3), area: +p.area.toFixed(4), from: Math.round(from), pos: w.map((v) => +v.toFixed(2)), dir: nn.map((v) => +v.toFixed(2)), self: p.self, pulled: p.pulled })); out.fights.push(g);
  }
  const tw = new Map(); for (const [a, b] of twice) { const o = objs[a], q = objs[b], k = label(o) + '|' + label(q) + o.geometry.uuid; if (tw.has(k)) { tw.get(k).n++; continue; } const e = o.matrixWorld.elements, r = { n: 1, a: `${label(o)} ${o.geometry.type}[${geos.get(o.geometry).size.map((v) => +v.toFixed(2)).join('x')}]`, b: label(q), pos: [e[12], e[13], e[14]].map((v) => +v.toFixed(2)), inst: a === b }; tw.set(k, r); out.twice.push(r); }
  out.ms = Date.now() - t0; out.phases = [t1 - t0, t2 - t1, Date.now() - t2]; out.pairs = pairs.size; out.checked = checked; return out;
}
if (typeof module !== 'undefined') module.exports = { zAuditCore };
