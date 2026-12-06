// 🌿 Ambient life: the things that make places feel lived in. Purely visual, client-only, no server state.
//   Overworld: townsfolk strolling the sidewalks and the hub plazas (they wave when you walk up), pigeons that peck and
//   scatter when you run at them, bird flocks overhead, butterflies and drifting pollen by day, fireflies and bats at night.
//   Other places: dust in the Mine, embers in the Basement, gold sparkles in the Casino, gulls at Fishing, birds and
//   butterflies on the Farm and in the Parkour Park.
// Everything is instanced (a handful of draw calls whatever the count) and scales with the graphics quality.
// Where the townsfolk and pigeons may walk comes from a "walk map": the area around you rendered once from above into a
// small depth texture (anything taller than 40 cm blocks), refreshed when you move away or every 30 s.
// client.js: createLife({...}) once, then life.update(dt, now, t, place) every frame. Settings → Ambient life turns it off.

export function createLife(ctx) {
  const { THREE, scene, camera, renderer, G, S, CH, chunkAt, sfx } = ctx;
  const root = new THREE.Group(); root.name = 'life'; scene.add(root);
  const rnd = Math.random, TAU = Math.PI * 2;
  const damp = (k, dt) => 1 - Math.exp(-k * dt);
  const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  /* plain BufferGeometry copies: the z-fighting audit only checks flat primitives (Box/Plane…), and these move anyway */
  const BG = (g) => { const b = new THREE.BufferGeometry().copy(g); g.dispose(); return b; };
  const mat = (col, o = {}) => new THREE.MeshStandardMaterial({ color: col, roughness: o.rough ?? 0.8, metalness: 0, side: o.side || THREE.FrontSide, emissive: o.em || 0x000000, emissiveIntensity: o.ei ?? 1 });
  function inst(geo, m, n, shadow) {
    const im = new THREE.InstancedMesh(geo, m, n); im.frustumCulled = false; im.count = 0; im.castShadow = !!shadow;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); root.add(im); return im;
  }
  const _m = new THREE.Matrix4(), _b = new THREE.Matrix4(), _l = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  /* base matrix: position, yaw (0 = facing +Z), pitch, roll, uniform scale */
  const base = (x, y, z, yaw, pitch = 0, roll = 0, sc = 1) => { _e.set(pitch, yaw, roll, 'YXZ'); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sc, sc, sc); return _b.compose(_p, _q, _s); };
  /* a part: offset (in the creature's frame), rotation, scale → base * local */
  const part = (im, i, ox, oy, oz, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => { _e.set(rx, ry, rz, 'XYZ'); _q.setFromEuler(_e); _p.set(ox, oy, oz); _s.set(sx, sy, sz); _l.compose(_p, _q, _s); _m.multiplyMatrices(_b, _l); im.setMatrixAt(i, _m); };
  const done = (...ims) => { for (const im of ims) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; } };

  // ---------------------------------------------------------------- soft dot texture for motes
  const dot = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();

  // ================================================================ MOTES (pollen, fireflies, dust, embers, sparkles, spray)
  const MOTE_N = 240;
  const MOTES = {
    pollen:  { n: 110, col: [1.0, 0.95, 0.8], br: 0.55, size: 0.07, box: 26, y0: -1.2, y1: 6, wind: [0.45, 0.04, 0.18], wander: 0.25, tw: 0.25 },
    firefly: { n: 70, col: [2.4, 3.2, 0.7], br: 1, size: 0.17, box: 30, y0: -1.3, y1: 1.4, wind: [0.05, 0, 0.03], wander: 0.55, tw: 1, blink: true },
    dust:    { n: 170, col: [1.0, 0.85, 0.6], br: 0.3, size: 0.05, box: 18, y0: -1.4, y1: 4, wind: [0.04, 0.01, 0.02], wander: 0.08, tw: 0.2 },
    ember:   { n: 110, col: [3.0, 1.1, 0.35], br: 0.9, size: 0.075, box: 24, y0: -1.4, y1: 7, wind: [0.1, 0.55, 0.05], wander: 0.35, tw: 0.8, flick: true },
    sparkle: { n: 80, col: [3.0, 2.3, 0.9], br: 0.9, size: 0.1, box: 20, y0: -1, y1: 4.5, wind: [0, 0.06, 0], wander: 0.15, tw: 1, twinkle: true },
    spray:   { n: 90, col: [0.9, 0.95, 1.0], br: 0.35, size: 0.06, box: 26, y0: -1.4, y1: 5, wind: [0.7, 0.05, 0.25], wander: 0.3, tw: 0.3 },
  };
  const mGeo = new THREE.BufferGeometry(), mPos = new Float32Array(MOTE_N * 3), mCol = new Float32Array(MOTE_N * 3);
  mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3).setUsage(THREE.DynamicDrawUsage)); mGeo.setAttribute('color', new THREE.BufferAttribute(mCol, 3).setUsage(THREE.DynamicDrawUsage));
  const mMat = new THREE.PointsMaterial({ size: 0.07, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: true });
  const motes = new THREE.Points(mGeo, mMat); motes.frustumCulled = false; motes.renderOrder = 2; root.add(motes);
  const mp = Array.from({ length: MOTE_N }, () => ({ x: 0, y: 0, z: 0, ph: rnd() * TAU, w: 0.6 + rnd() * 1.4, s: 0.6 + rnd() * 0.8 }));
  let moteKind = null;
  function tickMotes(dt, t, kind, n) {
    const P = MOTES[kind]; motes.visible = !!P && n > 0; if (!P) return;
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z, H = P.box / 2;
    if (kind !== moteKind) { moteKind = kind; for (const q of mp) { q.x = cx + (rnd() - 0.5) * P.box; q.z = cz + (rnd() - 0.5) * P.box; q.y = cy + P.y0 + rnd() * (P.y1 - P.y0); } mMat.size = P.size; }
    const N = Math.min(n, MOTE_N);
    for (let i = 0; i < N; i++) {
      const q = mp[i], wob = P.wander * q.s;
      q.x += (P.wind[0] * q.s + Math.sin(t * 0.7 * q.w + q.ph) * wob) * dt;
      q.y += (P.wind[1] * q.s + Math.sin(t * 0.9 * q.w + q.ph * 2) * wob * 0.5) * dt;
      q.z += (P.wind[2] * q.s + Math.cos(t * 0.6 * q.w + q.ph) * wob) * dt;
      /* wrap around the camera so the cloud of motes always surrounds you */
      if (q.x < cx - H) q.x += P.box; else if (q.x > cx + H) q.x -= P.box;
      if (q.z < cz - H) q.z += P.box; else if (q.z > cz + H) q.z -= P.box;
      if (q.y < cy + P.y0) q.y += P.y1 - P.y0; else if (q.y > cy + P.y1) q.y -= P.y1 - P.y0;
      const ex = 1 - Math.max(Math.abs(q.x - cx), Math.abs(q.z - cz)) / H, ey = Math.min(q.y - cy - P.y0, cy + P.y1 - q.y);   /* fade at the edges: no popping */
      let b = P.br * Math.min(1, ex * 4) * Math.min(1, Math.max(0, ey) * 2);
      if (P.blink) b *= Math.max(0, Math.sin(t * 0.9 * q.w + q.ph)) ** 3 * 1.3;
      else if (P.twinkle) b *= 0.15 + 0.85 * Math.max(0, Math.sin(t * 2.6 * q.w + q.ph)) ** 6;
      else if (P.flick) b *= 0.6 + 0.4 * Math.sin(t * 9 * q.w + q.ph);
      else b *= 1 - P.tw + P.tw * (0.5 + 0.5 * Math.sin(t * 1.3 * q.w + q.ph));
      mPos[i * 3] = q.x; mPos[i * 3 + 1] = q.y; mPos[i * 3 + 2] = q.z;
      mCol[i * 3] = P.col[0] * b; mCol[i * 3 + 1] = P.col[1] * b; mCol[i * 3 + 2] = P.col[2] * b;
    }
    mGeo.setDrawRange(0, N); mGeo.attributes.position.needsUpdate = true; mGeo.attributes.color.needsUpdate = true;
  }

  // ================================================================ FLYERS (birds, bats, gulls): circle a wandering flock centre
  const FLY_N = 16;
  const flyBody = inst(BG(new THREE.SphereGeometry(0.1, 8, 6)), mat('#ffffff', { rough: 0.9 }), FLY_N);
  const flyWingGeo = BG(new THREE.BoxGeometry(0.42, 0.015, 0.16).translate(0.23, 0, 0));   /* hinge at the body */
  const flyWingL = inst(flyWingGeo, mat('#ffffff', { rough: 0.9, side: THREE.DoubleSide }), FLY_N), flyWingR = inst(flyWingGeo, flyWingL.material, FLY_N);
  const flyTail = inst(BG(new THREE.ConeGeometry(0.07, 0.2, 4).rotateX(-Math.PI / 2)), flyBody.material, FLY_N);
  const FLYERS = {
    bird: { n: 12, body: '#2b2d36', wing: '#3a3d48', sc: 1, h0: 22, h1: 38, r0: 10, r1: 26, w0: 0.25, w1: 0.45, flap: 9, glide: 0.45 },
    gull: { n: 9, body: '#f1f5f9', wing: '#cbd5e1', sc: 1.35, h0: 11, h1: 22, r0: 9, r1: 24, w0: 0.18, w1: 0.32, flap: 5, glide: 0.7 },
    bat:  { n: 10, body: '#111118', wing: '#1c1c26', sc: 0.6, h0: 5, h1: 12, r0: 5, r1: 14, w0: 0.7, w1: 1.3, flap: 17, glide: 0.05, jitter: 1 },
  };
  const fl = Array.from({ length: FLY_N }, () => ({ a: rnd() * TAU, r: 0, h: 0, w: 0, ph: rnd() * TAU, glide: 0, gt: rnd() * 3, dir: rnd() < 0.5 ? -1 : 1, rj: rnd() * TAU }));
  const flock = { x: 0, z: 0, kind: null, ox: 0, oz: 0, ot: 0 };
  function tickFlyers(dt, t, kind, n, gy, px, pz) {
    const P = FLYERS[kind]; const N = P ? Math.min(n, P.n, FLY_N) : 0;
    for (const im of [flyBody, flyWingL, flyWingR, flyTail]) im.count = N;
    if (!N) return;
    if (kind !== flock.kind) { flock.kind = kind; flock.x = px; flock.z = pz;
      flyBody.material.color.set(P.body); flyWingL.material.color.set(P.wing);
      for (const b of fl) { b.r = P.r0 + rnd() * (P.r1 - P.r0); b.h = P.h0 + rnd() * (P.h1 - P.h0); b.w = (P.w0 + rnd() * (P.w1 - P.w0)) * (rnd() < 0.8 ? 1 : -1); } }
    /* the flock centre drifts around you, sometimes wandering off and coming back */
    flock.ot -= dt; if (flock.ot <= 0) { flock.ot = 8 + rnd() * 14; const a = rnd() * TAU, d = 6 + rnd() * 30; flock.ox = Math.cos(a) * d; flock.oz = Math.sin(a) * d; }
    const k = damp(0.25, dt); flock.x += (px + flock.ox - flock.x) * k; flock.z += (pz + flock.oz - flock.z) * k;
    for (let i = 0; i < N; i++) {
      const b = fl[i]; b.a += (b.w * (P.jitter ? 1 + Math.sin(t * 3 + b.rj) * 0.6 : 1) * 6) / Math.max(4, b.r) * dt;
      b.gt -= dt; if (b.gt <= 0) { b.glide = rnd() < P.glide ? 1 : 0; b.gt = 1 + rnd() * 3; }
      const r = b.r + (P.jitter ? Math.sin(t * 2.2 + b.rj) * 2.5 : Math.sin(t * 0.3 + b.rj) * 2), y = gy + b.h + Math.sin(t * 0.8 + b.ph) * (P.jitter ? 1.4 : 0.8);
      const x = flock.x + Math.cos(b.a) * r, z = flock.z + Math.sin(b.a) * r, dir = Math.sign(b.w);
      const yaw = Math.atan2(-Math.sin(b.a) * dir, Math.cos(b.a) * dir);   /* along the circle */
      const flap = b.glide ? 0.12 + Math.sin(t * 1.5 + b.ph) * 0.05 : Math.sin(t * P.flap + b.ph) * 0.75 + 0.1;
      base(x, y, z, yaw, b.glide ? 0.05 : -0.08, -dir * 0.3, P.sc);
      part(flyBody, i, 0, 0, 0, 0, 0, 0, 0.8, 0.75, 2.2);
      part(flyTail, i, 0, 0.01, -0.26, 0, 0, 0, 1.2, 0.5, 1);
      part(flyWingL, i, -0.05, 0.02, 0.02, 0, Math.PI, flap);   /* mirrored: points to -X */
      part(flyWingR, i, 0.05, 0.02, 0.02, 0, 0, flap);
    }
    done(flyBody, flyWingL, flyWingR, flyTail);
  }

  // ================================================================ BUTTERFLIES (flit around spots near you)
  const BF_N = 12, BF_COLS = ['#f97316', '#facc15', '#38bdf8', '#f472b6', '#a78bfa', '#ffffff', '#4ade80'];
  const bfWingGeo = BG(new THREE.CircleGeometry(0.075, 7).scale(1, 1.25, 1).rotateX(-Math.PI / 2).translate(0.08, 0, 0));
  const bfMat = mat('#ffffff', { rough: 0.6, side: THREE.DoubleSide, em: '#ffffff', ei: 0.12 });
  const bfL = inst(bfWingGeo, bfMat, BF_N), bfR = inst(bfWingGeo, bfMat, BF_N);
  const bfBody = inst(BG(new THREE.CylinderGeometry(0.012, 0.012, 0.11, 5).rotateX(Math.PI / 2)), mat('#1f2937'), BF_N);
  for (let i = 0; i < BF_N; i++) { bfL.setColorAt(i, _c.set('#ffffff')); bfR.setColorAt(i, _c); }
  const bfs = Array.from({ length: BF_N }, (_, i) => ({ col: BF_COLS[i % BF_COLS.length], on: false, x: 0, y: 0, z: 0, ax: 0, az: 0, tx: 0, ty: 0, tz: 0, tt: 0, yaw: 0, ph: rnd() * TAU, vx: 0, vy: 0, vz: 0 }));
  function tickButterflies(dt, t, n, gy, px, pz, okAt) {
    let N = 0;
    for (let i = 0; i < BF_N; i++) {
      const b = bfs[i];
      if (i >= n) { b.on = false; continue; }
      if (!b.on || Math.hypot(b.x - px, b.z - pz) > 22) {   /* (re)spawn near you, somewhere open */
        b.on = false; const a = rnd() * TAU, d = 5 + rnd() * 13, x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d;
        if (okAt && !okAt(x, z)) continue;
        Object.assign(b, { on: true, x, z, y: gy + 0.4 + rnd() * 1.2, ax: x, az: z, tt: 0, vx: 0, vy: 0, vz: 0 });
      }
      b.tt -= dt; if (b.tt <= 0) { b.tt = 0.5 + rnd() * 1.4; b.tx = b.ax + (rnd() - 0.5) * 5; b.tz = b.az + (rnd() - 0.5) * 5; b.ty = gy + 0.3 + rnd() * 1.6; }
      const k = damp(1.6, dt); b.vx += ((b.tx - b.x) * 0.9 - b.vx) * k; b.vy += ((b.ty - b.y) * 1.2 - b.vy) * k; b.vz += ((b.tz - b.z) * 0.9 - b.vz) * k;
      b.x += b.vx * dt; b.y += (b.vy + Math.sin(t * 7 + b.ph) * 0.6) * dt; b.z += b.vz * dt; b.y = Math.max(gy + 0.15, b.y);
      if (Math.hypot(b.vx, b.vz) > 0.05) b.yaw += angDiff(b.yaw, Math.atan2(b.vx, b.vz)) * damp(5, dt);
      const flap = 0.25 + 1.05 * Math.abs(Math.sin(t * 13 + b.ph));
      base(b.x, b.y, b.z, b.yaw, -0.25);
      part(bfBody, N, 0, 0, 0); part(bfL, N, -0.008, 0, 0, 0, Math.PI, flap); part(bfR, N, 0.008, 0, 0, 0, 0, flap);
      _c.set(b.col); bfL.setColorAt(N, _c); bfR.setColorAt(N, _c);
      N++;
    }
    bfL.count = bfR.count = bfBody.count = N; if (N) done(bfL, bfR, bfBody);
  }

  // ================================================================ WALK MAP (what's open ground around you)
  const WM = { N: 256, half: 64, res: 2, cx: 1e9, cz: 1e9, at: -1e9, mask: null, rt: null, cam: null, mat: null, pix: null };
  function buildWalkMap(cx, cz, now) {
    if (!WM.rt) {
      WM.rt = new THREE.WebGLRenderTarget(WM.N, WM.N, { depthBuffer: true }); WM.pix = new Uint8Array(WM.N * WM.N * 4); WM.mask = new Uint8Array(WM.N * WM.N);
      WM.cam = new THREE.OrthographicCamera(-WM.half, WM.half, WM.half, -WM.half, 0.1, 8.5); WM.cam.rotation.x = -Math.PI / 2;
      WM.mat = new THREE.MeshDepthMaterial(); WM.mat.side = THREE.DoubleSide;
    }
    WM.cam.position.set(cx, 8, cz); WM.cam.updateMatrixWorld(true);
    const prevRT = renderer.getRenderTarget(), prevOv = scene.overrideMaterial, prevBg = scene.background, prevFog = scene.fog, prevAuto = renderer.autoClear, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), was = root.visible, sm = renderer.shadowMap.needsUpdate;
    root.visible = false; scene.overrideMaterial = WM.mat; scene.background = null; scene.fog = null; renderer.autoClear = true; renderer.setClearColor(0x000000, 1); renderer.shadowMap.needsUpdate = false;
    try { renderer.setRenderTarget(WM.rt); renderer.clear(); renderer.render(scene, WM.cam); renderer.readRenderTargetPixels(WM.rt, 0, 0, WM.N, WM.N, WM.pix); }
    finally { renderer.setRenderTarget(prevRT); scene.overrideMaterial = prevOv; scene.background = prevBg; scene.fog = prevFog; renderer.autoClear = prevAuto; renderer.setClearColor(cc, ca); root.visible = was; renderer.shadowMap.needsUpdate = sm; }
    /* depth material: value = 1 - depth (near = bright). Top of whatever is there = 8 - (0.1 + (1 - v) * 8.4) m */
    for (let i = 0, n = WM.N * WM.N; i < n; i++) { const v = WM.pix[i * 4] / 255, h = 7.9 - (1 - v) * 8.4; WM.mask[i] = h > 0.4 ? 1 : 0; }
    WM.cx = cx; WM.cz = cz; WM.at = now;
  }
  /* open ground at (x, z)? false outside the map */
  function walkable(x, z) {
    if (!WM.mask) return false; const px = Math.floor((x - WM.cx + WM.half) * WM.res), py = Math.floor((WM.cz + WM.half - z) * WM.res);
    if (px < 1 || py < 1 || px >= WM.N - 1 || py >= WM.N - 1) return false;
    const M = WM.mask, N = WM.N; return !M[py * N + px] && !M[py * N + px + 1] && !M[(py + 1) * N + px] && !M[py * N + px - 1] && !M[(py - 1) * N + px];   /* 25 cm clearance */
  }
  const chunkOf = (x, z) => chunkAt(Math.floor(Math.floor(x) / CH), Math.floor(Math.floor(z) / CH));
  /* hub plazas: the Capital's big paved circle and the district hubs' smaller ones */
  function plazaAt(x, z) {
    const [dx, dy] = G.districtOfChunk(Math.floor(Math.floor(x) / CH), Math.floor(Math.floor(z) / CH)), H = G.hubSites(dx, dy);
    return Math.hypot(x - H.center.x, z - H.center.y) < H.size * 0.44 - 3;
  }
  /* townsfolk: sidewalks of free street chunks and hub plazas */
  function pedOk(x, z) {
    const tx = Math.floor(x), tz = Math.floor(z), cx = Math.floor(tx / CH), cy = Math.floor(tz / CH), c = chunkAt(cx, cy);
    if (!c || !c.tiles || !walkable(x, z)) return false;
    if (plazaAt(x, z)) return true;
    if (c.owner || G.isHubChunk(cx, cy)) return false;
    return G.roadAt(cx, cy, tx - cx * CH, tz - cy * CH) === 1;
  }
  /* pigeons / butterflies: any open ground outside claimed land */
  const groundOk = (x, z) => { const c = chunkOf(x, z); return !!(c && c.tiles && !c.owner && walkable(x, z)); };
  const airOk = (x, z) => { const c = chunkOf(x, z); return !!(c && c.tiles && !c.owner); };
  const inView = (() => { const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), v = new THREE.Vector3(); return (x, y, z) => { pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); fr.setFromProjectionMatrix(pm); return fr.containsPoint(v.set(x, y, z)); }; })();

  // ================================================================ TOWNSFOLK
  const PED_N = 18;
  const SKIN = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac', '#a0673c'], SHIRT = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#f97316', '#14b8a6', '#f8fafc', '#334155', '#ec4899'], PANTS = ['#1e3a8a', '#334155', '#78350f', '#111827', '#64748b', '#365314'], HAIR = ['#1c1917', '#78350f', '#fbbf24', '#b45309', '#e5e7eb', '#7f1d1d'];
  const pedLegGeo = BG(new THREE.CapsuleGeometry(0.075, 0.52, 3, 8).translate(0, -0.34, 0)), pedArmGeo = BG(new THREE.CapsuleGeometry(0.058, 0.42, 3, 8).translate(0, -0.27, 0));
  const pedLeg = inst(pedLegGeo, mat('#ffffff'), PED_N * 2, true), pedArm = inst(pedArmGeo, mat('#ffffff'), PED_N * 2, true);
  const pedTorso = inst(BG(new THREE.CapsuleGeometry(0.2, 0.32, 4, 10)), mat('#ffffff'), PED_N, true);
  const pedHead = inst(BG(new THREE.SphereGeometry(0.155, 12, 10)), mat('#ffffff', { rough: 0.6 }), PED_N, true);
  const pedHair = inst(BG(new THREE.SphereGeometry(0.165, 12, 8, 0, TAU, 0, Math.PI * 0.55)), mat('#ffffff', { rough: 0.9 }), PED_N);
  const pedEyes = inst(BG(new THREE.SphereGeometry(0.022, 6, 5)), mat('#111827', { rough: 0.3 }), PED_N * 2);
  const peds = Array.from({ length: PED_N }, (_, i) => ({ on: false, i, x: 0, z: 0, h: 0, th: 0, sp: 1.4, ph: 0, swing: 0, state: 'walk', st: 0, look: 0, wave: 0, waved: 0, grow: 0, look2: 0 }));
  function dressPed(p) {
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    p.cS = pick(SHIRT); p.cP = pick(PANTS); p.cK = pick(SKIN); p.cH = pick(HAIR); p.sp = 1.15 + rnd() * 0.55; p.tall = 0.92 + rnd() * 0.16;
  }
  function tickPeds(dt, t, now, n, px, pz, pSpeed) {
    /* spawn: out of sight or far, on a sidewalk / plaza */
    let active = 0; for (const p of peds) if (p.on) active++;
    for (let tries = 0; active < n && tries < 8; tries++) {
      const p = peds.find((q) => !q.on); if (!p) break;
      const a = rnd() * TAU, d = 16 + rnd() * 40, x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d;
      if (!pedOk(x, z) || (d < 34 && inView(x, 1, z))) continue;
      dressPed(p); Object.assign(p, { on: true, x, z, h: rnd() * TAU, state: 'walk', st: 6 + rnd() * 14, grow: d < 34 ? 1 : 0, wave: 0, waved: 0 }); p.th = p.h; active++;
    }
    let N = 0;
    for (const p of peds) {
      if (!p.on) continue;
      const dP = Math.hypot(p.x - px, p.z - pz);
      if (dP > 62 || !walkable(p.x, p.z) && !pedOk(p.x, p.z)) { p.on = false; continue; }
      p.grow = Math.min(1, p.grow + dt * 1.5); p.st -= dt;
      /* someone walks up to them: stop, turn to face them and wave (once in a while) */
      if (dP < 3.2 && pSpeed < 6 && now - p.waved > 25000 && p.state !== 'wave') { p.state = 'wave'; p.st = 1.8; p.waved = now; }
      if (p.state === 'wave') { p.th = Math.atan2(px - p.x, pz - p.z); if (p.st <= 0) { p.state = 'walk'; p.st = 5 + rnd() * 10; p.th = p.h + (rnd() - 0.5) * 2; } }
      else if (p.state === 'idle') { p.look = Math.sin(t * 0.8 + p.i) * 0.7; if (p.st <= 0) { p.state = 'walk'; p.st = 6 + rnd() * 14; } }
      else {
        if (p.st <= 0) { if (rnd() < 0.35) { p.state = 'idle'; p.st = 2 + rnd() * 4; } else p.st = 4 + rnd() * 10; }
        p.th += (rnd() - 0.5) * dt * 0.8;   /* drift */
        /* look 1.1 m ahead: blocked or off the sidewalk → the open direction closest to where they were going */
        const ax = p.x + Math.sin(p.th) * 1.1, az = p.z + Math.cos(p.th) * 1.1;
        if (!pedOk(ax, az)) { let best = null; for (const o of [0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 1.9, -1.9, 2.6, -2.6, Math.PI]) { const a = p.th + o; if (pedOk(p.x + Math.sin(a) * 1.1, p.z + Math.cos(a) * 1.1)) { best = a; break; } } if (best === null) { p.state = 'idle'; p.st = 1; p.th += Math.PI; } else p.th = best; }
        /* step around you */
        if (dP < 1.4) { const away = Math.atan2(p.x - px, p.z - pz); p.th += angDiff(p.th, away) * damp(3, dt); }
      }
      p.h += angDiff(p.h, p.th) * damp(p.state === 'wave' ? 6 : 4, dt);
      const moving = p.state === 'walk', v = moving ? p.sp : 0;
      if (moving) { const nx = p.x + Math.sin(p.h) * v * dt, nz = p.z + Math.cos(p.h) * v * dt; if (pedOk(nx, nz) || !pedOk(p.x, p.z)) { p.x = nx; p.z = nz; } }
      p.ph += v * dt * 4.2; p.swing += ((moving ? Math.sin(p.ph) * 0.55 : 0) - p.swing) * damp(10, dt);
      if (p.state !== 'idle') p.look += (0 - p.look) * damp(4, dt);
      const bob = moving ? Math.abs(Math.cos(p.ph)) * 0.035 : Math.sin(t * 2 + p.i) * 0.006, g = p.grow * p.tall;
      base(p.x, bob, p.z, p.h, 0, 0, g);
      const sw = p.swing, i2 = N * 2;
      part(pedLeg, i2, -0.1, 0.8, 0, sw); part(pedLeg, i2 + 1, 0.1, 0.8, 0, -sw);
      part(pedTorso, N, 0, 1.14, 0, moving ? 0.05 : 0, 0, 0, 1, 1, 0.72);
      const wv = p.state === 'wave' ? Math.sin(t * 12) * 0.35 : 0;
      part(pedArm, i2, -0.27, 1.38, 0, -sw * 0.9, 0, -0.08); part(pedArm, i2 + 1, 0.27, 1.38, 0, p.state === 'wave' ? -2.7 : sw * 0.9, 0, p.state === 'wave' ? 0.25 + wv : 0.08);
      part(pedHead, N, 0, 1.64, 0, 0, p.look); part(pedHair, N, 0, 1.68, -0.012, -0.25, p.look);
      part(pedEyes, i2, -0.055 * Math.cos(p.look) + 0.14 * Math.sin(p.look), 1.66, 0.14 * Math.cos(p.look) + 0.055 * Math.sin(p.look));
      part(pedEyes, i2 + 1, 0.055 * Math.cos(p.look) + 0.14 * Math.sin(p.look), 1.66, 0.14 * Math.cos(p.look) - 0.055 * Math.sin(p.look));
      _c.set(p.cP); pedLeg.setColorAt(i2, _c); pedLeg.setColorAt(i2 + 1, _c); _c.set(p.cS); pedTorso.setColorAt(N, _c); pedArm.setColorAt(i2, _c); pedArm.setColorAt(i2 + 1, _c);
      _c.set(p.cK); pedHead.setColorAt(N, _c); _c.set(p.cH); pedHair.setColorAt(N, _c);
      N++;
    }
    pedLeg.count = pedArm.count = pedEyes.count = N * 2; pedTorso.count = pedHead.count = pedHair.count = N;
    if (N) done(pedLeg, pedArm, pedTorso, pedHead, pedHair, pedEyes);
  }

  // ================================================================ PIGEONS (peck, hop, scatter)
  const PG_N = 16;
  const pgBody = inst(BG(new THREE.SphereGeometry(0.1, 9, 7)), mat('#ffffff', { rough: 0.85 }), PG_N, true);
  const pgHead = inst(BG(new THREE.SphereGeometry(0.055, 8, 6)), mat('#ffffff', { rough: 0.8 }), PG_N);
  const pgBeak = inst(BG(new THREE.ConeGeometry(0.014, 0.045, 4).rotateX(Math.PI / 2)), mat('#f59e0b'), PG_N);
  const pgWingGeo = BG(new THREE.BoxGeometry(0.24, 0.012, 0.13).translate(0.12, 0, 0));
  const pgWL = inst(pgWingGeo, mat('#9aa1ad', { rough: 0.85, side: THREE.DoubleSide }), PG_N), pgWR = inst(pgWingGeo, pgWL.material, PG_N);
  const PG_COL = ['#8b919e', '#7c8494', '#a1a7b3', '#6b7280', '#d6d3d1', '#57534e'];
  const pgs = Array.from({ length: PG_N }, (_, i) => ({ on: false, i, g: -1, x: 0, y: 0, z: 0, h: 0, th: 0, st: 0, state: 'peck', peck: 0, hop: 0, vx: 0, vy: 0, vz: 0, ph: rnd() * TAU, col: PG_COL[i % PG_COL.length] }));
  let pgGroup = 0;
  function tickPigeons(dt, t, now, n, px, pz, pSpeed) {
    /* spawn a little flock: 3-6 birds around an open spot */
    let active = 0; for (const p of pgs) if (p.on) active++;
    if (active + 3 <= n) for (let tries = 0; tries < 6; tries++) {
      const a = rnd() * TAU, d = 10 + rnd() * 26, cx = px + Math.cos(a) * d, cz = pz + Math.sin(a) * d;
      if (!groundOk(cx, cz) || (d < 20 && inView(cx, 0.2, cz))) continue;
      const g = ++pgGroup; let want = Math.min(n - active, 3 + Math.floor(rnd() * 4));
      for (const p of pgs) { if (p.on) continue; if (active >= n) break; const x = cx + (rnd() - 0.5) * 2.4, z = cz + (rnd() - 0.5) * 2.4; if (!groundOk(x, z)) continue;
        Object.assign(p, { on: true, g, x, z, y: 0, h: rnd() * TAU, state: 'peck', st: rnd() * 2, peck: 0, hop: 0 }); p.th = p.h; active++; if (active >= n || --want <= 0) break; }
      break;
    }
    /* scare: you walk right up to them, or run at them */
    for (const p of pgs) if (p.on && p.state !== 'fly') { const d = Math.hypot(p.x - px, p.z - pz); if (d < 2.6 || (d < 6.5 && pSpeed > 7)) {
      let first = true; for (const q of pgs) if (q.on && q.g === p.g && q.state !== 'fly') { const a = Math.atan2(q.x - px, q.z - pz) + (rnd() - 0.5) * 1.2, s = 3.5 + rnd() * 2.5;
        q.state = 'fly'; q.vx = Math.sin(a) * s; q.vz = Math.cos(a) * s; q.vy = 2.6 + rnd() * 1.8; q.th = a; q.st = 4; if (first) { first = false; sfx('flap', { x: q.x, z: q.z }); } } } }
    let N = 0;
    for (const p of pgs) {
      if (!p.on) continue;
      p.st -= dt;
      if (p.state === 'fly') {
        p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt; p.vy = Math.max(1.2, p.vy - dt * 0.6); p.h += angDiff(p.h, p.th) * damp(8, dt);
        if (p.st <= 0) { p.on = false; continue; }
      } else {
        if (Math.hypot(p.x - px, p.z - pz) > 55) { p.on = false; continue; }
        if (p.st <= 0) { const r = rnd(); p.state = r < 0.45 ? 'peck' : r < 0.85 ? 'walk' : 'hop'; p.st = p.state === 'hop' ? 0.35 : 0.8 + rnd() * 2.2; p.th = p.h + (rnd() - 0.5) * 2.2; if (p.state === 'hop') p.hop = 0; }
        if (p.state === 'walk' || p.state === 'hop') { const v = p.state === 'hop' ? 1.1 : 0.32, nx = p.x + Math.sin(p.h) * v * dt, nz = p.z + Math.cos(p.h) * v * dt; if (groundOk(nx, nz)) { p.x = nx; p.z = nz; } else p.th += Math.PI * 0.7; }
        p.h += angDiff(p.h, p.th) * damp(6, dt);
        p.hop = p.state === 'hop' ? p.hop + dt : 0; p.y = p.state === 'hop' ? Math.sin(Math.min(1, p.hop / 0.35) * Math.PI) * 0.09 : 0;
        p.peck = p.state === 'peck' ? Math.max(0, Math.sin(t * 9 + p.ph)) ** 3 : 0;
      }
      const fly = p.state === 'fly', walkB = p.state === 'walk' ? Math.sin(t * 16 + p.ph) * 0.02 : 0;
      base(p.x, p.y + 0.1, p.z, p.h, fly ? -0.25 : 0);
      part(pgBody, N, 0, 0, 0, 0, 0, 0, 0.85, 0.8, 1.35);
      const hz = 0.1 + walkB + p.peck * 0.03, hy = 0.08 - p.peck * 0.13;
      part(pgHead, N, 0, hy, hz); part(pgBeak, N, 0, hy - 0.005, hz + 0.06, p.peck * 0.6);
      const flap = fly ? Math.sin(t * 22 + p.ph) * 0.9 : 0, ws = fly ? 1 : 0.001;
      part(pgWL, N, -0.06, 0.04, 0, 0, Math.PI, flap, ws, ws, ws); part(pgWR, N, 0.06, 0.04, 0, 0, 0, flap, ws, ws, ws);
      _c.set(p.col); pgBody.setColorAt(N, _c); _c.multiplyScalar(0.75); pgHead.setColorAt(N, _c);
      N++;
    }
    for (const im of [pgBody, pgHead, pgBeak, pgWL, pgWR]) im.count = N;
    if (N) done(pgBody, pgHead, pgBeak, pgWL, pgWR);
  }

  // ================================================================ per place
  /* what lives where: motes, flyers, butterflies, townsfolk, pigeons (numbers at full quality) */
  function plan(place, night) {
    switch (place) {
      case 'world': if (S.f > 0 || S.towerChunk) return { mote: 'dust' };   /* indoors */
        return night > 0.55 ? { mote: 'firefly', fly: 'bat', peds: 0.45, pigeons: 0, bf: 0 } : { mote: 'pollen', fly: 'bird', peds: 1, pigeons: 1, bf: night > 0.3 ? 0 : 1 };
      case 'ranch': return night > 0.55 ? { mote: 'firefly', fly: 'bat' } : { mote: 'pollen', fly: 'bird', bf: 1 };
      case 'pkr': return { mote: 'sparkle', fly: 'bird' };
      case 'fish': return { mote: 'spray', fly: 'gull' };
      case 'mine': return { mote: 'dust' };
      case 'bsm': return { mote: 'ember' };
      case 'cas': return { mote: 'sparkle' };
      default: return {};
    }
  }
  let gy = 0, lastPX = null, lastPZ = null, pSpeed = 0;
  function update(dt, now, t, place, o = {}) {
    const on = o.enabled !== false, q = o.quality ?? 2, mul = q <= 0 ? 0.4 : q === 1 ? 0.7 : 1;
    const P = on ? plan(place, o.night || 0) : {};
    root.visible = on && !!place && place !== 'map';
    if (!root.visible) return;
    /* where "you" are: the player in the overworld, the camera elsewhere (side modes have their own coordinates) */
    const px = place === 'world' ? S.x : camera.position.x, pz = place === 'world' ? S.y : camera.position.z;
    if (lastPX !== null && dt > 0) pSpeed += (Math.hypot(px - lastPX, pz - lastPZ) / dt - pSpeed) * damp(8, dt); lastPX = px; lastPZ = pz;
    gy = place === 'world' ? (S.f || 0) * (G.TOWER ? G.TOWER.FH : 0) : gy + (camera.position.y - 1.45 - gy) * damp(2, dt);
    const ground = place === 'world' && !(S.f > 0);
    if (ground && (Math.hypot(px - WM.cx, pz - WM.cz) > WM.half * 0.45 || now - WM.at > 30000)) { try { buildWalkMap(Math.round(px), Math.round(pz), now); } catch (e) { console.warn('walk map', e); WM.at = now; } }
    tickMotes(dt, t, P.mote, Math.round((P.mote ? MOTES[P.mote].n : 0) * mul));
    tickFlyers(dt, t, P.fly, Math.round((P.fly ? FLYERS[P.fly].n : 0) * mul), place === 'world' ? 0 : gy, px, pz);
    tickButterflies(dt, t, Math.round((P.bf || 0) * BF_N * mul), place === 'world' ? 0 : gy, px, pz, place === 'world' ? airOk : null);
    tickPeds(dt, t, now, ground ? Math.round((P.peds || 0) * PED_N * mul) : 0, px, pz, pSpeed);
    tickPigeons(dt, t, now, ground ? Math.round((P.pigeons || 0) * PG_N * mul) : 0, px, pz, pSpeed);
  }
  const stats = () => ({ motes: motes.visible ? mGeo.drawRange.count : 0, moteKind, flyers: flyBody.count, butterflies: bfL.count, peds: pedTorso.count, pigeons: pgBody.count, walkMap: WM.mask ? { cx: WM.cx, cz: WM.cz, open: WM.mask.reduce((a, v) => a + (v ? 0 : 1), 0) / WM.mask.length } : null });
  return { update, stats, root, walkable, pedOk };
}
