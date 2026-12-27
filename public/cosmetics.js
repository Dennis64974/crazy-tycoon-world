// High-poly sculpted 3D character cosmetics for Crazy Tycoon World.
// Completely redesigned with procedural LatheGeometry, beveled ExtrudeGeometry,
// tapered CatmullRomCurve3 tubes, lofted sheets, and physical attachment harnesses
// across all 34 hat kinds, 19 face kinds, 13 back kinds, 4 aura kinds, world-space hands,
// and outfit details (tops, legs, shoes). Preserves every G.COS id and animation hook
// (cape, wing, flick, spinY, rainbow, orb, rise, pillar, petal).

export function createCosmeticsKit(THREE, D) {
  const { G, std, glow, box, sbox, rbox, mbox, cyl, ball, capsule, faceShell, headX, EYE_GEO, EYE_Y, EYE_Z, eyeX, AV } = D;

  // =========================================================================
  // PROCEDURAL HIGH-POLY GEOMETRY TOOLKIT
  // =========================================================================
  const _geoCache = new Map();
  const cached = (key, fn) => {
    let g = _geoCache.get(key);
    if (!g) {
      g = fn();
      g.userData.keep = true;
      _geoCache.set(key, g);
    }
    return g;
  };

  function lathe(pts, segs = 32, phiStart = 0, phiLen = Math.PI * 2) {
    const v2 = pts.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y));
    const g = new THREE.LatheGeometry(v2, segs, phiStart, phiLen);
    g.computeVertexNormals();
    return g;
  }

  function extrude(shape, depth = 0.022, bevel = 0.007, bevelSegs = 3, curveSegs = 18) {
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: bevelSegs,
      curveSegments: curveSegs,
    });
    g.translate(0, 0, -depth * 0.5);
    g.computeVertexNormals();
    return g;
  }

  function tubeCurve(pts, radius, tubularSegs = 28, radialSegs = 10, closed = false) {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)), closed);
    const g = new THREE.TubeGeometry(curve, tubularSegs, radius, radialSegs, closed);
    g.computeVertexNormals();
    return g;
  }

  // Tapered organic tube along a 3D CatmullRomCurve3 (horns, spires, feathers, tails, wingbones)
  function taperTube(pts, rFn, tubularSegs = 24, radialSegs = 12) {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const frames = curve.computeFrenetFrames(tubularSegs, false);
    const positions = [];
    const normals = [];
    const indices = [];
    const pos = new THREE.Vector3();
    const normal = new THREE.Vector3();
    for (let i = 0; i <= tubularSegs; i++) {
      const t = i / tubularSegs;
      curve.getPointAt(t, pos);
      const N = frames.normals[i];
      const B = frames.binormals[i];
      const r = typeof rFn === 'function' ? rFn(t) : rFn;
      for (let j = 0; j <= radialSegs; j++) {
        const ang = (j / radialSegs) * Math.PI * 2;
        const cs = Math.cos(ang), sn = Math.sin(ang);
        normal.set(cs * N.x + sn * B.x, cs * N.y + sn * B.y, cs * N.z + sn * B.z).normalize();
        positions.push(pos.x + r * normal.x, pos.y + r * normal.y, pos.z + r * normal.z);
        normals.push(normal.x, normal.y, normal.z);
      }
    }
    const stride = radialSegs + 1;
    for (let i = 0; i < tubularSegs; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = i * stride + j;
        const b = (i + 1) * stride + j;
        const c = (i + 1) * stride + (j + 1);
        const d = i * stride + (j + 1);
        indices.push(a, b, d, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }

  // Thickened lofted sheet from grid of [x, y, z] rows (capes, banners, wing membranes, brims)
  function loftSheet(rows, thickness = 0.012) {
    const nRows = rows.length;
    const nCols = rows[0].length;
    const positions = [];
    const indices = [];
    const half = thickness * 0.5;
    // Compute smooth per-vertex normals for front/back offset
    const grid = rows.map((r) => r.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const vNorms = [];
    const du = new THREE.Vector3(), dv = new THREE.Vector3(), n = new THREE.Vector3();
    for (let r = 0; r < nRows; r++) {
      vNorms[r] = [];
      for (let c = 0; c < nCols; c++) {
        const r0 = Math.max(0, r - 1), r1 = Math.min(nRows - 1, r + 1);
        const c0 = Math.max(0, c - 1), c1 = Math.min(nCols - 1, c + 1);
        du.subVectors(grid[r1][c], grid[r0][c]);
        dv.subVectors(grid[r][c1], grid[r][c0]);
        n.crossVectors(du, dv);
        if (n.lengthSq() < 1e-8) n.set(1, 0, 0);
        else n.normalize();
        vNorms[r][c] = n.clone();
      }
    }
    // Front face vertices: 0 .. nRows*nCols-1, Back face: offset by nRows*nCols
    const total = nRows * nCols;
    for (let side = 0; side < 2; side++) {
      const sgn = side === 0 ? 1 : -1;
      for (let r = 0; r < nRows; r++) {
        for (let c = 0; c < nCols; c++) {
          const p = grid[r][c], vn = vNorms[r][c];
          positions.push(p.x + vn.x * half * sgn, p.y + vn.y * half * sgn, p.z + vn.z * half * sgn);
        }
      }
    }
    const idx = (side, r, c) => side * total + r * nCols + c;
    for (let r = 0; r < nRows - 1; r++) {
      for (let c = 0; c < nCols - 1; c++) {
        // Front
        indices.push(idx(0, r, c), idx(0, r + 1, c), idx(0, r, c + 1));
        indices.push(idx(0, r + 1, c), idx(0, r + 1, c + 1), idx(0, r, c + 1));
        // Back (reversed winding)
        indices.push(idx(1, r, c), idx(1, r, c + 1), idx(1, r + 1, c));
        indices.push(idx(1, r + 1, c), idx(1, r, c + 1), idx(1, r + 1, c + 1));
      }
    }
    // Stitch perimeter edges so sheet is solid watertight
    for (let c = 0; c < nCols - 1; c++) {
      indices.push(idx(0, 0, c), idx(0, 0, c + 1), idx(1, 0, c), idx(1, 0, c), idx(0, 0, c + 1), idx(1, 0, c + 1));
      indices.push(idx(0, nRows - 1, c), idx(1, nRows - 1, c), idx(0, nRows - 1, c + 1), idx(1, nRows - 1, c), idx(1, nRows - 1, c + 1), idx(0, nRows - 1, c + 1));
    }
    for (let r = 0; r < nRows - 1; r++) {
      indices.push(idx(0, r, 0), idx(1, r, 0), idx(0, r + 1, 0), idx(1, r, 0), idx(1, r + 1, 0), idx(0, r + 1, 0));
      indices.push(idx(0, r, nCols - 1), idx(0, r + 1, nCols - 1), idx(1, r, nCols - 1), idx(1, r, nCols - 1), idx(0, r + 1, nCols - 1), idx(1, r + 1, nCols - 1));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }

  // Head-contoured oval dome (fits squircle head x:0.20, y:0.215, z:0.19 snugly)
  function headDome(rx = 0.24, ry = 0.23, rz = 0.228, thetaEnd = Math.PI * 0.54, segs = 28) {
    const g = new THREE.SphereGeometry(1, segs, 16, 0, Math.PI * 2, 0, thetaEnd);
    g.scale(rx, ry, rz);
    g.computeVertexNormals();
    return g;
  }

  // Elliptical torus hugging the head contour
  function headBand(rx = 0.235, rz = 0.222, tube = 0.022, segs = 32) {
    const g = new THREE.TorusGeometry(1, tube / ((rx + rz) * 0.5), 10, segs);
    g.rotateX(Math.PI / 2);
    g.scale(rx, (rx + rz) * 0.5, rz);
    g.computeVertexNormals();
    return g;
  }

  // Reusable sculpted feather blade (curved extruded leaf shape)
  function featherGeo(len = 0.36, width = 0.072, curve = 0.04) {
    const rows = [];
    const steps = 8;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = -t * len;
      const w = Math.sin(Math.pow(t, 0.7) * Math.PI) * width * 0.5;
      const xBend = -curve * t * t;
      rows.push([
        [xBend, y, -w],
        [xBend + 0.008 * Math.sin(t * Math.PI), y, 0],
        [xBend, y, w],
      ]);
    }
    return loftSheet(rows, 0.01);
  }

  // Physical back-mount shoulder harness (cleanly hugs torso y=0.95..1.46, chest x=+0.185, back x=-0.185)
  function addBackHarness(parent, mStrap, mBuckle, add, opts = {}) {
    const { sternum = true, waist = false } = opts;
    for (const s of [-1, 1]) {
      const strapPts = [
        [-0.19, 1.05, s * 0.14],
        [-0.20, 1.24, s * 0.175],
        [-0.16, 1.43, s * 0.19],
        [0.01, 1.475, s * 0.188],
        [0.165, 1.41, s * 0.178],
        [0.188, 1.23, s * 0.162],
        [0.172, 1.04, s * 0.15],
        [0.0, 1.01, s * 0.228],
        [-0.175, 1.03, s * 0.175],
      ];
      add(tubeCurve(strapPts, 0.019, 28, 8), mStrap, 0, 0, 0, 0, 0, 0, parent);
      // Shoulder adjuster buckle on front
      add(rbox(0.022, 0.036, 0.044, 0.006, 2), mBuckle, 0.196, 1.32, s * 0.172, 0, 0, 0, parent);
    }
    if (sternum) {
      const chestPts = [
        [0.188, 1.25, -0.16],
        [0.20, 1.25, 0],
        [0.188, 1.25, 0.16],
      ];
      add(tubeCurve(chestPts, 0.014, 14, 8), mStrap, 0, 0, 0, 0, 0, 0, parent);
      add(rbox(0.024, 0.038, 0.048, 0.006, 2), mBuckle, 0.205, 1.25, 0, 0, 0, 0, parent);
    }
    if (waist) {
      const wPts = [];
      for (let i = 0; i <= 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        wPts.push([Math.cos(a) * 0.172, 1.01, Math.sin(a) * 0.232]);
      }
      add(tubeCurve(wPts, 0.017, 28, 8, true), mStrap, 0, 0, 0, 0, 0, 0, parent);
      add(rbox(0.026, 0.044, 0.056, 0.006, 2), mBuckle, 0.182, 1.01, 0, 0, 0, 0, parent);
    }
  }

  // Diagonal leather baldric strap across chest and back (for swords, guitars, quivers, shields)
  function addBaldric(parent, mStrap, mBuckle, add, dir = 1) {
    const pts = [
      [-0.195, 1.36, dir * 0.16],
      [-0.14, 1.465, dir * 0.175],
      [0.02, 1.48, dir * 0.175],
      [0.165, 1.41, dir * 0.165],
      [0.192, 1.24, dir * 0.04],
      [0.178, 1.06, -dir * 0.13],
      [0.02, 0.99, -dir * 0.232],
      [-0.168, 1.03, -dir * 0.165],
      [-0.198, 1.19, -dir * 0.02],
      [-0.195, 1.36, dir * 0.16],
    ];
    add(tubeCurve(pts, 0.022, 36, 8, true), mStrap, 0, 0, 0, 0, 0, 0, parent);
    add(rbox(0.028, 0.05, 0.056, 0.008, 2), mBuckle, 0.198, 1.26, dir * 0.055, 0, 0, 0, parent);
  }

  // =========================================================================
  // 1. WORLD-SPACE CHARACTER HANDS (sculpted anatomical palm & tapered fingers)
  // =========================================================================
  const HAND_PALM_GEO = cached('hand_palm', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.046, 0.052);
    s.quadraticCurveTo(0, 0.062, 0.046, 0.052);
    s.quadraticCurveTo(0.066, 0.0, 0.062, -0.054);
    s.quadraticCurveTo(0, -0.068, -0.062, -0.054);
    s.quadraticCurveTo(-0.066, 0.0, -0.046, 0.052);
    const g = extrude(s, 0.036, 0.016, 3, 14);
    g.rotateY(Math.PI / 2);
    return g;
  });

  function makeFingerGeo(len, rBase, rTip) {
    return cached(`f_${len.toFixed(3)}_${rBase.toFixed(3)}`, () =>
      taperTube(
        [[0, 0, 0], [0.006, -len * 0.45, 0], [0.018, -len * 0.85, 0], [0.024, -len, 0]],
        (t) => rBase * (1 - t) + rTip * t * (t > 0.88 ? Math.cos(((t - 0.88) / 0.12) * Math.PI * 0.48) : 1),
        12,
        8
      )
    );
  }

  function handParts(g, h, mat, _skin, side) {
    const kind = h && h.kind;
    g.userData.skin = _skin; if (D.bodyModels && D.bodyModels.hand(g, h, mat, side, D)) return;   /* 🧍 the Blender hand (bodyglb.js) */
    const add = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      o.rotation.set(rx, ry, rz);
      o.castShadow = true;
      g.add(o);
      return o;
    };

    if (kind === 'boxing') {
      const gloveGeo = cached('hand_boxing', () =>
        lathe(
          [
            [0.064, 0.075], [0.076, 0.055], [0.088, 0.01], [0.112, -0.035],
            [0.118, -0.085], [0.105, -0.135], [0.065, -0.165], [0.001, -0.172],
          ],
          22
        )
      );
      const b = add(gloveGeo, mat, 0.012, 0.0, 0);
      b.scale.set(1.06, 1.0, 0.94);
      const thumbGeo = cached('hand_box_thumb', () =>
        taperTube([[0, 0, 0], [0.035, -0.045, 0.025], [0.025, -0.095, 0.01]], (t) => 0.036 * (1 - t * 0.25), 12, 10)
      );
      const th = add(thumbGeo, mat, 0.035, -0.01, -side * 0.075);
      if (side > 0) th.scale.z = -1;
      // Laced wrist cuff
      add(cyl(0.078, 0.084, 0.072, 18), std('#f8fafc', { rough: 0.85 }), 0, 0.068, 0);
      add(rbox(0.022, 0.058, 0.04, 0.006, 2), std('#1e293b', { rough: 0.6 }), 0.076, 0.068, 0);
      return;
    }

    if (kind === 'mitten') {
      const mitGeo = cached('hand_mitten', () =>
        lathe(
          [
            [0.065, 0.05], [0.082, 0.0], [0.092, -0.055], [0.088, -0.115],
            [0.068, -0.155], [0.032, -0.172], [0.001, -0.176],
          ],
          20
        )
      );
      const b = add(mitGeo, mat, 0.008, 0.0, 0);
      b.scale.set(0.78, 1.0, 1.05);
      add(makeFingerGeo(0.085, 0.028, 0.022), mat, 0.022, -0.02, -side * 0.078, side * 0.45, 0, -0.15);
      // Ribbed knit cuff
      add(new THREE.TorusGeometry(0.072, 0.024, 10, 20), std('#f8fafc', { rough: 0.94 }), 0, 0.058, 0, Math.PI / 2);
      add(new THREE.TorusGeometry(0.073, 0.018, 8, 20), std('#e2e8f0', { rough: 0.94 }), 0, 0.082, 0, Math.PI / 2);
      return;
    }

    // Continuous sculpted anatomical palm
    add(HAND_PALM_GEO, mat, 0.002, -0.024, 0);
    // Smooth wrist transition
    add(cyl(0.06, 0.054, 0.05, 14), mat, 0, 0.038, 0);

    // 4 tapered sculpted fingers
    const fingerSpecs = [
      { z: -0.044, len: 0.095, r0: 0.016, r1: 0.0115 },
      { z: -0.015, len: 0.108, r0: 0.0165, r1: 0.012 },
      { z: 0.015, len: 0.104, r0: 0.016, r1: 0.0115 },
      { z: 0.043, len: 0.084, r0: 0.014, r1: 0.010 },
    ];
    for (let i = 0; i < 4; i++) {
      const f = fingerSpecs[i];
      const z = side > 0 ? f.z : -f.z;
      add(makeFingerGeo(f.len, f.r0, f.r1), mat, 0.002, -0.078, z);
      if (kind === 'claw' || kind === 'dragon') {
        const cm = kind === 'dragon' ? glow(h.col, 2.0) : std('#e2e8f0', { metal: 0.94, rough: 0.12 });
        const clawGeo = cached('hand_claw', () =>
          taperTube([[0, 0, 0], [0.012, -0.038, 0], [0.038, -0.078, 0]], (t) => 0.013 * (1 - t * 0.92), 10, 8)
        );
        add(clawGeo, cm, 0.022, -0.078 - f.len * 0.95, z);
      }
    }
    // Opposable sculpted thumb
    add(makeFingerGeo(0.082, 0.019, 0.013), mat, 0.024, -0.025, -side * 0.062, side * 0.52, -side * 0.25, -0.15);

    if (kind === 'glove' || kind === 'fingerless' || kind === 'leather') {
      const mGuard = std('#1e293b', { rough: 0.35, metal: 0.35 });
      add(rbox(0.026, 0.032, 0.128, 0.01, 2), mGuard, -0.038, -0.068, 0);
      add(cyl(0.072, 0.076, 0.048, 16), std('#111827', { rough: 0.72 }), 0, 0.056, 0);
    }
    if (kind === 'power') {
      const mTrim = std('#1e293b', { metal: 0.7, rough: 0.3 });
      add(rbox(0.105, 0.125, 0.148, 0.026, 3), mat, 0.004, -0.035, 0);
      add(cyl(0.034, 0.034, 0.022, 16), mTrim, -0.054, -0.035, 0, 0, 0, Math.PI / 2);
      add(cyl(0.024, 0.024, 0.024, 14), glow('#38bdf8', 2.6), -0.062, -0.035, 0, 0, 0, Math.PI / 2);
      add(lathe([[0.076, 0.0], [0.095, 0.045], [0.098, 0.095], [0.082, 0.105]], 18), mat, 0, 0.015, 0);
    }
    if (kind === 'iron' || kind === 'goldg') {
      const mTrim = std('#1e293b', { metal: 0.8, rough: 0.28 });
      add(lathe([[0.072, 0.0], [0.088, 0.05], [0.096, 0.095], [0.08, 0.102]], 18), mat, 0, 0.015, 0);
      add(rbox(0.032, 0.044, 0.136, 0.01, 2), mat, -0.042, -0.065, 0);
      for (const z of [-0.042, -0.014, 0.014, 0.042]) add(ball(0.012, 8, 6), mTrim, -0.058, -0.065, z);
    }
    if (kind === 'robot') {
      const mDark = std('#0f172a', { metal: 0.75, rough: 0.3 });
      add(rbox(0.022, 0.065, 0.11, 0.006, 2), mDark, -0.038, -0.035, 0);
      for (const z of [-0.034, 0, 0.034]) add(cyl(0.01, 0.01, 0.02, 10), glow('#22d3ee', 2.6), -0.048, -0.068, z, 0, 0, Math.PI / 2);
      add(cyl(0.075, 0.075, 0.042, 16), mDark, 0, 0.058, 0);
    }
    if (kind === 'ring') {
      const rz = side > 0 ? 0.015 : -0.015;
      add(new THREE.TorusGeometry(0.02, 0.0055, 8, 18), std(h.col, { metal: 0.94, rough: 0.12 }), 0.008, -0.108, rz, Math.PI / 2);
      add(new THREE.OctahedronGeometry(0.015), glow(h.col, 2.0), -0.014, -0.108, rz);
    }
    if (kind === 'wrist' || kind === 'watch') {
      const mBand = std('#0f172a', { rough: 0.4, metal: 0.5 });
      add(cyl(0.076, 0.076, 0.044, 18), mBand, 0, 0.062, 0);
      add(rbox(0.026, 0.042, 0.056, 0.008, 2), h.metal ? std(h.col, { metal: 0.88, rough: 0.18 }) : glow(h.col, 2.0), -0.072, 0.062, 0);
    }
  }

  // =========================================================================
  // 2. HATS (all 34 kinds — sculpted head-hugging crowns, brims, liners)
  // =========================================================================
  function makeHat(id) {
    const c = G.COS[id] || G.COS['hat_' + id];
    const kind = c ? c.kind : id;
    const col = (c && c.col) || '#facc15';
    const c2 = c && c.col2;
    const g = new THREE.Group();
    const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, rz = 0, ry = 0, parent = g) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      parent.add(m);
      return m;
    };

    switch (kind) {
      case 'hardhat': {
        const mShell = std(col || '#facc15', { rough: 0.26, metal: 0.1 });
        const mTrim = std('#ca8a04', { rough: 0.35 });
        const mDark = std('#1e293b', { rough: 0.45, metal: 0.3 });
        // Sculpted domed safety shell + contoured brow brim
        add(headDome(0.252, 0.242, 0.242, Math.PI * 0.54, 30), mShell, 0, -0.032, 0);
        // Sculpted central safety spine ridge (beveled extruded fin)
        const ridgeS = new THREE.Shape();
        ridgeS.moveTo(-0.22, -0.01);
        ridgeS.quadraticCurveTo(0, 0.10, 0.22, -0.01);
        ridgeS.lineTo(0.20, -0.04);
        ridgeS.lineTo(-0.20, -0.04);
        ridgeS.closePath();
        add(extrude(ridgeS, 0.056, 0.014, 3, 18), mShell, 0, 0.185, 0);
        // Flared front visor brim + wrap-around gutter rim
        add(headBand(0.262, 0.25, 0.018, 32), mTrim, 0, -0.03, 0);
        const brimRows = [];
        for (let r = 0; r <= 3; r++) {
          const rf = r / 3;
          const row = [];
          for (let j = 0; j <= 14; j++) {
            const a = -Math.PI * 0.46 + (j / 14) * Math.PI * 0.92;
            const rad = 0.245 + rf * 0.115 * Math.cos(a * 0.9);
            row.push([Math.cos(a) * rad, -0.03 - rf * 0.024, Math.sin(a) * rad * 0.96]);
          }
          brimRows.push(row);
        }
        add(loftSheet(brimRows, 0.016), mShell);
        // Reflective safety band + headlamp module
        add(headBand(0.256, 0.245, 0.01, 32), std('#f8fafc', { rough: 0.25, emissive: '#ffffff', ei: 0.2 }), 0, 0.025, 0);
        add(rbox(0.052, 0.056, 0.095, 0.014, 2), mDark, 0.252, 0.075, 0);
        add(cyl(0.024, 0.024, 0.022, 16), glow('#fef08a', 2.4), 0.278, 0.075, 0, 0, Math.PI / 2);
        break;
      }

      case 'cowboy': {
        const mFelt = std(col || '#92400e', { rough: 0.86 });
        const mBand = std('#451a03', { rough: 0.62 });
        const mGold = std('#fbbf24', { metal: 0.9, rough: 0.18 });
        // True saddle-curved sculpted brim (dips front/back, curls sharply up at sides!)
        const rows = [];
        for (let r = 0; r <= 5; r++) {
          const t = r / 5;
          const row = [];
          for (let i = 0; i <= 32; i++) {
            const a = (i / 32) * Math.PI * 2;
            const radX = 0.215 + t * 0.265;
            const radZ = 0.202 + t * 0.245;
            const sideCurl = Math.pow(Math.abs(Math.sin(a)), 1.7) * 0.115 * t * t;
            const frontDip = -Math.pow(Math.abs(Math.cos(a)), 2) * 0.042 * t;
            row.push([Math.cos(a) * radX, -0.028 + sideCurl + frontDip, Math.sin(a) * radZ]);
          }
          rows.push(row);
        }
        add(loftSheet(rows, 0.018), mFelt);
        // Sculpted cattleman pinched crown (lathe + top crease indentation)
        const crown = add(
          lathe([[0.228, -0.03], [0.232, 0.03], [0.218, 0.12], [0.195, 0.21], [0.16, 0.255], [0.001, 0.242]], 28),
          mFelt
        );
        crown.scale.set(1.06, 1, 0.94);
        // Sculpted leather hatband & gold buckle
        add(headBand(0.242, 0.222, 0.024, 32), mBand, 0, 0.015, 0);
        add(rbox(0.022, 0.052, 0.068, 0.008, 2), mGold, 0.248, 0.015, 0);
        add(rbox(0.026, 0.028, 0.042, 0.004, 2), mBand, 0.25, 0.015, 0);
        break;
      }

      case 'party': {
        const mCone = std(col || '#ec4899', { rough: 0.52 });
        const mGold = std('#fde047', { rough: 0.4 });
        const mCyan = std('#38bdf8', { rough: 0.4 });
        add(lathe([[0.22, -0.025], [0.205, 0.04], [0.145, 0.24], [0.075, 0.42], [0.012, 0.54], [0.001, 0.55]], 28), mCone);
        // Scalloped ruffled base trim
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2;
          add(ball(0.032, 10, 8), i % 2 ? mGold : mCyan, Math.cos(a) * 0.22, -0.02, Math.sin(a) * 0.21);
        }
        // Spiral festive ribbon
        const ribPts = [];
        for (let i = 0; i <= 20; i++) {
          const t = i / 20;
          const a = t * Math.PI * 4;
          const r = 0.218 * (1 - t * 0.9) + 0.01;
          ribPts.push([Math.cos(a) * r, -0.01 + t * 0.5, Math.sin(a) * r]);
        }
        add(tubeCurve(ribPts, 0.012, 32, 8), glow('#fef08a', 1.6));
        // Multi-tuft pom-pom
        add(ball(0.06, 14, 12), glow('#fde047', 2.0), 0, 0.56, 0);
        break;
      }

      case 'cone': {
        const mOr = std(col || '#f97316', { rough: 0.42 });
        const mRef = std('#f8fafc', { rough: 0.2, emissive: '#ffffff', ei: 0.3 });
        add(rbox(0.45, 0.042, 0.45, 0.02, 3), std('#1f2937', { rough: 0.85 }), 0, -0.02, 0);
        add(lathe([[0.22, 0.0], [0.20, 0.06], [0.15, 0.24], [0.095, 0.44], [0.045, 0.60], [0.025, 0.62], [0.001, 0.62]], 28), mOr);
        add(lathe([[0.178, 0.14], [0.152, 0.23]], 28), mRef);
        add(lathe([[0.132, 0.32], [0.102, 0.42]], 28), mRef);
        break;
      }

      case 'tophat': {
        const mSilk = std(col || '#111827', { rough: 0.48, metal: 0.1 });
        const mRib = std(c2 || '#dc2626', { rough: 0.42 });
        const mGold = std('#fbbf24', { metal: 0.92, rough: 0.18 });
        // Curled Victorian brim
        const brim = add(
          lathe([[0.20, -0.032], [0.30, -0.028], [0.365, -0.012], [0.382, 0.012], [0.365, 0.022], [0.33, 0.004], [0.205, -0.01]], 32),
          mSilk
        );
        brim.scale.set(1.06, 1, 0.96);
        // Classic bell-flared stovepipe crown
        const crown = add(
          lathe([[0.212, -0.02], [0.206, 0.12], [0.222, 0.28], [0.246, 0.43], [0.24, 0.455], [0.001, 0.46]], 32),
          mSilk
        );
        crown.scale.set(1.05, 1, 0.95);
        // Satin ribbon & beveled gold buckle
        const band = add(lathe([[0.216, 0.01], [0.214, 0.095]], 32), mRib);
        band.scale.set(1.06, 1, 0.96);
        add(rbox(0.024, 0.072, 0.078, 0.008, 2), mGold, 0.228, 0.052, 0);
        add(rbox(0.028, 0.044, 0.048, 0.004, 2), mRib, 0.23, 0.052, 0);
        break;
      }

      case 'wizard': {
        const mWiz = std(col || '#4c1d95', { rough: 0.78 });
        const mGold = std('#fbbf24', { metal: 0.88, rough: 0.22 });
        // Wavy organic wide brim
        const rows = [];
        for (let r = 0; r <= 4; r++) {
          const t = r / 4;
          const row = [];
          for (let i = 0; i <= 32; i++) {
            const a = (i / 32) * Math.PI * 2;
            const rad = 0.215 + t * 0.245;
            const wave = Math.sin(a * 3 + 0.5) * 0.022 * t - 0.018 * t;
            row.push([Math.cos(a) * rad, -0.025 + wave, Math.sin(a) * rad * 0.96]);
          }
          rows.push(row);
        }
        add(loftSheet(rows, 0.016), mWiz);
        // Sculpted crooked spire using taperTube
        const spirePts = [
          [0, -0.02, 0],
          [-0.01, 0.16, 0.01],
          [-0.04, 0.34, 0.02],
          [-0.12, 0.50, -0.01],
          [-0.24, 0.62, -0.03],
          [-0.32, 0.57, -0.02],
        ];
        add(taperTube(spirePts, (t) => 0.235 * Math.pow(1 - t, 1.15) + 0.012, 26, 18), mWiz);
        // Golden rune band & floating arcane star
        add(headBand(0.24, 0.228, 0.024, 32), mGold, 0, 0.02, 0);
        add(rbox(0.022, 0.058, 0.068, 0.008, 2), mGold, 0.246, 0.02, 0);
        add(new THREE.OctahedronGeometry(0.058), glow('#fde047', 2.8), -0.34, 0.55, -0.02).userData.spinY = 2.6;
        break;
      }

      case 'horns': {
        const mRoot = std('#450a0a', { rough: 0.45, metal: 0.2 });
        const mHorn = glow(col || '#dc2626', 1.35);
        add(headBand(0.224, 0.212, 0.014, 28), mRoot, 0, -0.035, 0);
        for (const s of [-1, 1]) {
          // Ridged demon horn curving smoothly outward, back, then sharply upward
          const hPts = [
            [0.03, -0.01, s * 0.145],
            [0.04, 0.06, s * 0.205],
            [0.0, 0.14, s * 0.26],
            [-0.05, 0.24, s * 0.265],
            [-0.03, 0.35, s * 0.215],
            [0.03, 0.42, s * 0.17],
          ];
          add(
            taperTube(hPts, (t) => (0.064 * Math.pow(1 - t, 0.95) + 0.006) * (1 + Math.sin(t * 28) * 0.05), 24, 12),
            mHorn
          );
          add(cyl(0.066, 0.072, 0.038, 14), mRoot, 0.03, -0.01, s * 0.145, s * 0.48);
        }
        break;
      }

      case 'crown': {
        const mGold = std(col || '#ffd23f', { metal: 0.94, rough: 0.15 });
        const mVelvet = std('#881337', { rough: 0.88 });
        // Puffed royal velvet cap inside crown
        add(headDome(0.215, 0.22, 0.205, Math.PI * 0.52, 24), mVelvet, 0, 0.02, 0);
        // Sculpted flared royal circlet (lathe)
        const band = add(
          lathe([[0.222, -0.025], [0.232, 0.0], [0.226, 0.06], [0.244, 0.125], [0.236, 0.138], [0.212, 0.12]], 32),
          mGold
        );
        band.scale.set(1.04, 1, 0.97);
        // 8 ornate fleur-de-lis spires + bezel-set faceted gems
        const gems = ['#ef4444', '#38bdf8', '#22c55e', '#a855f7'];
        const spireS = new THREE.Shape();
        spireS.moveTo(-0.036, 0);
        spireS.quadraticCurveTo(-0.015, 0.07, 0, 0.135);
        spireS.quadraticCurveTo(0.015, 0.07, 0.036, 0);
        spireS.closePath();
        const spireGeo = cached('crown_spire', () => extrude(spireS, 0.016, 0.005, 2, 10));
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const x = Math.cos(a) * 0.238, z = Math.sin(a) * 0.224;
          add(spireGeo, mGold, x, 0.12, z, 0, 0, -a + Math.PI / 2);
          add(ball(0.02, 10, 8), mGold, x, 0.262, z);
          // Bezel + gem
          add(cyl(0.028, 0.03, 0.016, 8), mGold, Math.cos(a) * 0.244, 0.058, Math.sin(a) * 0.23, 0, Math.PI / 2, -a);
          add(new THREE.OctahedronGeometry(0.022), glow(gems[i % 4], 2.2), Math.cos(a) * 0.256, 0.058, Math.sin(a) * 0.242);
        }
        // 4 royal curved arches meeting at the monde & cross
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2;
          const ca = Math.cos(a), sa = Math.sin(a);
          add(
            tubeCurve([[ca * 0.23, 0.13, sa * 0.218], [ca * 0.16, 0.27, sa * 0.152], [0, 0.305, 0]], 0.013, 16, 8),
            mGold
          );
        }
        add(ball(0.036, 14, 10), mGold, 0, 0.315, 0);
        add(rbox(0.014, 0.068, 0.018, 0.004, 2), mGold, 0, 0.37, 0);
        add(rbox(0.014, 0.018, 0.052, 0.004, 2), mGold, 0, 0.378, 0);
        break;
      }

      case 'halo': {
        const mH = glow(col || '#fef08a', 2.8);
        const mW = glow('#ffffff', 2.6);
        add(new THREE.TorusGeometry(0.255, 0.024, 14, 44), mH, 0, 0.34, 0, Math.PI / 2);
        add(new THREE.TorusGeometry(0.215, 0.01, 10, 40), mW, 0, 0.34, 0, Math.PI / 2);
        const grp = new THREE.Group();
        grp.position.y = 0.34;
        grp.userData.spinY = 2.0;
        g.add(grp);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const sp = new THREE.Mesh(new THREE.OctahedronGeometry(0.024), mW);
          sp.position.set(Math.cos(a) * 0.295, Math.sin(i * 1.7) * 0.025, Math.sin(a) * 0.295);
          grp.add(sp);
        }
        break;
      }

      case 'cap': {
        const mCap = std(col, { rough: 0.72 });
        const mAcc = std(c2 || '#f8fafc', { rough: 0.62 });
        const mDark = std('#1e293b', { rough: 0.7 });
        // 6-panel contoured dome
        add(headDome(0.244, 0.232, 0.232, Math.PI * 0.54, 30), mCap, 0, -0.036, 0);
        // Sculpted curved baseball bill (arches across Z, dips smoothly forward)
        const billRows = [];
        for (let r = 0; r <= 4; r++) {
          const t = r / 4;
          const row = [];
          for (let j = 0; j <= 14; j++) {
            const u = j / 14;
            const a = -Math.PI * 0.44 + u * Math.PI * 0.88;
            const rad = 0.22 + t * 0.175 * Math.pow(Math.cos(a * 0.82), 0.7);
            const arch = (1 - Math.pow(Math.sin(a), 2) * 1.2) * 0.024 * t;
            row.push([Math.cos(a) * rad, -0.034 - t * 0.028 + arch, Math.sin(a) * rad * 0.92]);
          }
          billRows.push(row);
        }
        add(loftSheet(billRows, 0.015), mCap);
        // Front embroidered patch, top button, rear snapback strap
        add(rbox(0.02, 0.068, 0.105, 0.008, 2), mAcc, 0.236, 0.062, 0);
        add(ball(0.024, 12, 10), mAcc, 0, 0.20, 0);
        add(headBand(0.244, 0.232, 0.012, 28), mDark, 0, -0.032, 0);
        break;
      }

      case 'beanie': {
        const mKnit = std(col, { rough: 0.94 });
        const mPom = std(c2 || '#f8fafc', { rough: 0.96 });
        // Soft ribbed dome slightly slouching back
        const dome = add(headDome(0.246, 0.248, 0.236, Math.PI * 0.56, 28), mKnit, -0.01, -0.04, 0);
        dome.rotation.z = 0.08;
        // Thick folded knit cuff hugging forehead
        add(headBand(0.242, 0.23, 0.046, 32), mKnit, 0, -0.032, 0);
        // Woven brand patch on cuff
        add(rbox(0.018, 0.042, 0.072, 0.006, 2), std('#1f2937', { rough: 0.7 }), 0.278, -0.03, 0.055, 0, 0, -0.2);
        // Fluffy sculpted pom-pom
        add(ball(0.065, 14, 12), mPom, -0.02, 0.215, 0);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          add(ball(0.036, 10, 8), mPom, -0.02 + Math.cos(a) * 0.038, 0.22, Math.sin(a) * 0.038);
        }
        break;
      }

      case 'bandana': {
        const mCloth = std(col, { rough: 0.85 });
        const mTrim = std(c2 || '#f8fafc', { rough: 0.8 });
        // Sculpted folded cloth headband
        add(headBand(0.226, 0.216, 0.042, 34), mCloth, 0, -0.058, 0);
        add(headBand(0.242, 0.23, 0.008, 34), mTrim, 0, -0.058, 0);
        // Rear knot + flowing ribbon tails
        add(ball(0.046, 12, 10), mCloth, -0.245, -0.058, 0);
        for (const s of [-1, 1]) {
          const tailPts = [
            [-0.25, -0.06, s * 0.025],
            [-0.31, -0.13, s * 0.065],
            [-0.35, -0.22, s * 0.095],
          ];
          const tMesh = add(taperTube(tailPts, (t) => 0.028 * (1 - t * 0.45), 14, 8), mCloth);
          tMesh.scale.set(0.75, 1, 1.25);
        }
        break;
      }

      case 'phones': {
        const mBand = std('#1e293b', { rough: 0.42, metal: 0.35 });
        const mCup = std(col, { rough: 0.32, metal: 0.28 });
        const mPad = std('#0f172a', { rough: 0.88 });
        // Ergonomic arched headband hugging top of head
        const arcPts = [];
        for (let i = 0; i <= 18; i++) {
          const a = -Math.PI * 0.52 + (i / 18) * Math.PI * 1.04;
          arcPts.push([-0.015, -0.15 + Math.cos(a) * 0.355, Math.sin(a) * 0.238]);
        }
        add(tubeCurve(arcPts, 0.022, 28, 10), mBand);
        // Padded inner cushion along top
        add(tubeCurve(arcPts.slice(4, 15), 0.016, 16, 8), mPad, 0, -0.014, 0);
        // Sculpted earcups sitting directly over ears (x=-0.02, y=-0.20 in hatSlot, z=±0.215)
        for (const s of [-1, 1]) {
          const cup = add(
            lathe([[0.05, 0], [0.095, 0.012], [0.098, 0.042], [0.088, 0.078], [0.058, 0.092], [0.001, 0.094]], 24),
            mCup, -0.02, -0.195, s * 0.202, s * Math.PI / 2
          );
          cup.castShadow = true;
          add(new THREE.TorusGeometry(0.072, 0.024, 10, 22), mPad, -0.02, -0.195, s * 0.208);
          add(new THREE.TorusGeometry(0.068, 0.009, 8, 24), glow(col, 1.8), -0.02, -0.195, s * 0.282);
        }
        break;
      }

      case 'viking': {
        const mSteel = std('#94a3b8', { metal: 0.85, rough: 0.25 });
        const mTrim = std('#475569', { metal: 0.8, rough: 0.32 });
        const mHorn = std('#f5f5f4', { rough: 0.5 });
        const mTip = std('#44403c', { rough: 0.65 });
        // Spangenhelm dome + riveted cross-bands
        add(headDome(0.248, 0.24, 0.236, Math.PI * 0.54, 28), mSteel, 0, -0.036, 0);
        add(headBand(0.254, 0.242, 0.022, 32), mTrim, 0, -0.032, 0);
        // Center crest strap & nasal guard
        const crestPts = [];
        for (let i = 0; i <= 14; i++) {
          const a = -Math.PI * 0.5 + (i / 14) * Math.PI;
          crestPts.push([Math.sin(a) * 0.252, -0.032 + Math.cos(a) * 0.245, 0]);
        }
        add(tubeCurve(crestPts, 0.016, 20, 8), mTrim);
        add(rbox(0.028, 0.145, 0.044, 0.008, 2), mTrim, 0.248, -0.085, 0);
        // Brow rivets
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          add(ball(0.011, 8, 6), mSteel, Math.cos(a) * 0.268, -0.032, Math.sin(a) * 0.256);
        }
        // Sweeping tapered Viking horns with iron sockets
        for (const s of [-1, 1]) {
          add(cyl(0.056, 0.064, 0.048, 14), mTrim, 0.0, 0.05, s * 0.23, s * 1.15);
          const hPts = [
            [0.0, 0.05, s * 0.235],
            [0.01, 0.09, s * 0.33],
            [0.03, 0.18, s * 0.39],
            [0.05, 0.30, s * 0.36],
            [0.06, 0.38, s * 0.29],
          ];
          add(taperTube(hPts, (t) => 0.054 * Math.pow(1 - t, 0.9) + 0.006, 22, 12), mHorn);
          add(ball(0.012, 8, 6), mTip, 0.06, 0.38, s * 0.29);
        }
        break;
      }

      case 'chef': {
        const mW = std('#ffffff', { rough: 0.88 });
        const mBand = std('#e2e8f0', { rough: 0.8 });
        // Crisp pleated toque base band
        const band = add(lathe([[0.228, -0.035], [0.222, 0.03], [0.235, 0.11], [0.265, 0.16]], 30), mW);
        band.scale.set(1.04, 1, 0.96);
        add(headBand(0.234, 0.222, 0.016, 30), mBand, 0, -0.025, 0);
        // Sculpted puffed multi-pleat toque crown
        add(lathe([[0.24, 0.14], [0.305, 0.22], [0.29, 0.32], [0.21, 0.385], [0.001, 0.40]], 28), mW);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const puff = add(ball(0.115, 14, 10), mW, Math.cos(a) * 0.145, 0.26, Math.sin(a) * 0.145);
          puff.scale.set(1, 1.15, 1);
        }
        break;
      }

      case 'pirate': {
        const mHat = std('#111827', { rough: 0.8 });
        const mGold = std('#fbbf24', { metal: 0.88, rough: 0.22 });
        const mBone = std('#f8fafc', { rough: 0.55 });
        const mPlume = std('#dc2626', { rough: 0.65 });
        add(headDome(0.24, 0.21, 0.228, Math.PI * 0.52, 26), mHat, 0, -0.04, 0);
        // Sculpted upturned bicorn captain's brim (extruded sweeping crescent)
        const biS = new THREE.Shape();
        biS.moveTo(-0.34, -0.03);
        biS.quadraticCurveTo(-0.24, 0.22, 0, 0.24);
        biS.quadraticCurveTo(0.24, 0.22, 0.34, -0.03);
        biS.quadraticCurveTo(0.2, 0.01, 0, 0.01);
        biS.quadraticCurveTo(-0.2, 0.01, -0.34, -0.03);
        const frontFlap = add(extrude(biS, 0.034, 0.012, 3, 20), mHat, 0.16, -0.01, 0, 0, 0, Math.PI / 2);
        frontFlap.rotation.set(0, Math.PI / 2, 0);
        const backFlap = add(extrude(biS, 0.034, 0.012, 3, 20), mHat, -0.17, -0.01, 0, 0, 0, Math.PI / 2);
        backFlap.rotation.set(0, Math.PI / 2, 0);
        // Gold piping arch across front crest
        const trimPts = [
          [0.17, -0.01, -0.33],
          [0.17, 0.14, -0.21],
          [0.17, 0.235, 0],
          [0.17, 0.14, 0.21],
          [0.17, -0.01, 0.33],
        ];
        add(tubeCurve(trimPts, 0.014, 24, 8), mGold);
        // Sculpted skull & crossbones emblem
        add(ball(0.04, 12, 10), mBone, 0.195, 0.11, 0);
        add(rbox(0.024, 0.028, 0.042, 0.006, 2), mBone, 0.195, 0.075, 0);
        for (const s of [-1, 1]) add(capsule(0.011, 0.115), mBone, 0.192, 0.088, 0, s * 0.92);
        // Sweeping sculpted crimson feather plume
        const pl = add(featherGeo(0.36, 0.11, 0.08), mPlume, -0.05, 0.36, 0.2, 0.35, 0.45, 0.2);
        pl.rotation.set(0.45, 0.2, 0.35);
        break;
      }

      case 'flower': {
        const mVine = std('#15803d', { rough: 0.8 });
        const mLeaf = std('#22c55e', { rough: 0.72 });
        const pal = ['#f472b6', '#fde047', '#a78bfa', '#fb923c', '#38bdf8'];
        // Braided vine crown
        add(headBand(0.236, 0.224, 0.022, 32), mVine, 0, 0.005, 0);
        const leafG = cached('wreath_leaf', () => featherGeo(0.085, 0.038, 0.012));
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const fx = Math.cos(a) * 0.246, fz = Math.sin(a) * 0.234;
          const mP = std(pal[i % pal.length], { rough: 0.48 });
          // Sculpted flower bloom facing outward
          const fl = new THREE.Group();
          fl.position.set(fx, 0.02, fz);
          fl.rotation.y = -a;
          g.add(fl);
          add(ball(0.022, 10, 8), std('#fef08a', { rough: 0.35 }), 0.012, 0, 0, 0, 0, 0, fl);
          for (let p = 0; p < 5; p++) {
            const pa = (p / 5) * Math.PI * 2;
            const pet = add(ball(0.024, 10, 8), mP, 0.006, Math.sin(pa) * 0.026, Math.cos(pa) * 0.026, 0, 0, 0, fl);
            pet.scale.set(0.45, 1.1, 0.9);
          }
          // Twin vine leaves between flowers
          const la = a + Math.PI / 8;
          add(leafG, mLeaf, Math.cos(la) * 0.242, 0.035, Math.sin(la) * 0.23, 0.4, 0.3, -la);
        }
        break;
      }

      case 'antenna': {
        const mBand = std('#1e293b', { rough: 0.4, metal: 0.35 });
        const mStem = std('#334155', { metal: 0.72, rough: 0.28 });
        const mBulb = glow('#84cc16', 2.4);
        add(headBand(0.228, 0.216, 0.016, 28), mBand, 0, -0.032, 0);
        for (const s of [-1, 1]) {
          const pts = [
            [0.03, 0.04, s * 0.11],
            [0.06, 0.16, s * 0.14],
            [0.10, 0.28, s * 0.19],
            [0.14, 0.34, s * 0.21],
          ];
          add(taperTube(pts, (t) => 0.014 * (1 - t * 0.35), 16, 8), mStem);
          add(ball(0.044, 14, 12), mBulb, 0.14, 0.34, s * 0.21);
          add(new THREE.TorusGeometry(0.064, 0.008, 8, 20), glow('#bef264', 2.0), 0.14, 0.34, s * 0.21, Math.PI / 2);
        }
        break;
      }

      case 'propeller': {
        const cols = ['#ef4444', '#3b82f6', '#facc15', '#22c55e'];
        for (let i = 0; i < 4; i++) {
          const seg = new THREE.SphereGeometry(1, 14, 12, i * Math.PI / 2, Math.PI / 2, 0, Math.PI * 0.54);
          seg.scale(0.244, 0.232, 0.232);
          add(seg, std(cols[i], { rough: 0.68 }), 0, -0.034, 0);
        }
        add(headBand(0.245, 0.233, 0.015, 28), std('#1e293b', { rough: 0.7 }), 0, -0.034, 0);
        add(cyl(0.018, 0.024, 0.075, 12), std('#94a3b8', { metal: 0.85, rough: 0.2 }), 0, 0.225, 0);
        const propGrp = new THREE.Group();
        propGrp.position.y = 0.27;
        propGrp.userData.spinY = 18;
        g.add(propGrp);
        add(ball(0.032, 12, 10), std('#ef4444', { rough: 0.28 }), 0, 0, 0, 0, 0, 0, propGrp);
        const bladeS = new THREE.Shape();
        bladeS.moveTo(0, -0.016);
        bladeS.quadraticCurveTo(0.14, -0.042, 0.24, -0.018);
        bladeS.quadraticCurveTo(0.26, 0, 0.24, 0.018);
        bladeS.quadraticCurveTo(0.14, 0.042, 0, 0.016);
        bladeS.closePath();
        const bladeG = cached('prop_blade', () => {
          const bg = extrude(bladeS, 0.01, 0.003, 2, 12);
          bg.rotateX(Math.PI / 2);
          return bg;
        });
        for (const s of [-1, 1]) {
          const b = add(bladeG, std('#facc15', { rough: 0.32 }), 0, 0, 0, s * 0.22, 0, s < 0 ? Math.PI : 0, propGrp);
          b.rotation.set(s * 0.22, s < 0 ? Math.PI : 0, 0);
        }
        break;
      }

      case 'astro': {
        const mGlass = std('#e0f2fe', { opacity: 0.3, rough: 0.05, metal: 0.25 });
        const mWhite = std('#f8fafc', { rough: 0.32, metal: 0.18 });
        const mTrim = std('#38bdf8', { metal: 0.78, rough: 0.2 });
        add(new THREE.SphereGeometry(0.335, 32, 24), mGlass, 0, -0.20, 0);
        // Sculpted pressurized neck collar ring
        add(lathe([[0.27, -0.49], [0.325, -0.47], [0.335, -0.435], [0.31, -0.415], [0.27, -0.425]], 32), mWhite);
        add(new THREE.TorusGeometry(0.322, 0.016, 10, 32), mTrim, 0, -0.435, 0, Math.PI / 2);
        // Side comm-pods & antenna
        for (const s of [-1, 1]) {
          add(cyl(0.056, 0.058, 0.045, 16), std('#cbd5e1', { metal: 0.65, rough: 0.28 }), -0.02, -0.19, s * 0.328, Math.PI / 2);
          add(ball(0.02, 10, 8), glow('#22d3ee', 2.2), 0.01, -0.19, s * 0.352);
        }
        add(taperTube([[-0.04, -0.12, 0.33], [-0.06, 0.08, 0.35]], (t) => 0.01 * (1 - t * 0.5), 10, 8), mTrim);
        break;
      }

      case 'santa': {
        const mRed = std('#dc2626', { rough: 0.88 });
        const mFur = std('#f8fafc', { rough: 0.96 });
        add(headBand(0.242, 0.23, 0.054, 32), mFur, 0, -0.032, 0);
        const capPts = [
          [0, -0.02, 0],
          [-0.02, 0.12, 0.02],
          [-0.08, 0.25, 0.06],
          [-0.19, 0.33, 0.12],
          [-0.29, 0.28, 0.17],
        ];
        add(taperTube(capPts, (t) => 0.23 * Math.pow(1 - t, 1.1) + 0.015, 22, 16), mRed);
        add(ball(0.068, 14, 12), mFur, -0.30, 0.27, 0.175);
        break;
      }

      case 'bunny': {
        const mW = std('#f8fafc', { rough: 0.9 });
        const mIn = std('#fbcfe8', { rough: 0.85 });
        add(headBand(0.228, 0.216, 0.018, 28), mW, 0, -0.032, 0);
        for (const s of [-1, 1]) {
          const droop = s === 1 ? 0.12 : 0.02;
          const ePts = [
            [0, 0.04, s * 0.105],
            [0.01, 0.18, s * 0.125],
            [0.02 + droop * 0.4, 0.32, s * 0.135],
            [0.06 + droop, 0.38 - droop * 0.4, s * 0.145],
          ];
          const outer = add(taperTube(ePts, (t) => Math.sin(Math.pow(t, 0.6) * Math.PI) * 0.055 + 0.018, 18, 12), mW);
          outer.scale.set(0.62, 1, 1.0);
          const inner = add(taperTube(ePts.slice(0, 3), (t) => Math.sin(Math.pow(t, 0.6) * Math.PI) * 0.032 + 0.01, 14, 10), mIn, 0.02, 0, 0);
          inner.scale.set(0.45, 1, 0.88);
        }
        break;
      }

      case 'saturn': {
        add(ball(0.142, 24, 18), glow('#f59e0b', 1.2), 0, 0.35, 0);
        // Equatorial atmospheric band
        add(new THREE.TorusGeometry(0.144, 0.012, 8, 28), glow('#fef08a', 1.6), 0, 0.35, 0, Math.PI / 2 + 0.2);
        const rGrp = new THREE.Group();
        rGrp.position.y = 0.35;
        rGrp.rotation.x = 1.15;
        rGrp.userData.spinY = 1.6;
        g.add(rGrp);
        add(new THREE.TorusGeometry(0.245, 0.022, 10, 40), glow('#fde68a', 2.0), 0, 0, 0, 0, 0, 0, rGrp);
        add(new THREE.TorusGeometry(0.305, 0.012, 8, 40), glow('#fb923c', 1.6), 0, 0, 0, 0, 0, 0, rGrp);
        add(ball(0.032, 12, 10), glow('#e0f2fe', 2.0), 0.36, 0, 0, 0, 0, 0, rGrp);
        break;
      }

      case 'flame': {
        add(headBand(0.228, 0.216, 0.024, 30), glow('#ea580c', 2.2), 0, -0.02, 0);
        // Sculpted curved flame tongues
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const isCenter = i === 0;
          const rad = isCenter ? 0 : 0.13;
          const h = isCenter ? 0.48 : 0.28 + (i % 3) * 0.075;
          const fPts = [
            [Math.cos(a) * rad, 0.0, Math.sin(a) * rad],
            [Math.cos(a) * (rad + 0.03), h * 0.45, Math.sin(a) * (rad + 0.03)],
            [Math.cos(a + 0.4) * (rad * 0.5), h, Math.sin(a + 0.4) * (rad * 0.5)],
          ];
          const f = add(
            taperTube(fPts, (t) => (isCenter ? 0.095 : 0.058) * Math.sin((1 - t) * Math.PI * 0.65), 14, 10),
            glow(i % 2 ? '#fde047' : '#f97316', 2.8)
          );
          f.userData.flick = i;
        }
        break;
      }

      case 'samurai': {
        const mKab = std(col, { rough: 0.28, metal: 0.68 });
        const mGold = std(c2 || '#fbbf24', { metal: 0.92, rough: 0.18 });
        const mCord = std('#dc2626', { rough: 0.75 });
        // Ribbed kabuto hachi bowl
        add(headDome(0.248, 0.24, 0.236, Math.PI * 0.54, 28), mKab, 0, -0.032, 0);
        add(headBand(0.256, 0.244, 0.018, 30), mGold, 0, -0.028, 0);
        // Front mabizashi peak visor
        const visorRows = [];
        for (let r = 0; r <= 3; r++) {
          const t = r / 3;
          const row = [];
          for (let j = 0; j <= 12; j++) {
            const a = -Math.PI * 0.42 + (j / 12) * Math.PI * 0.84;
            const rad = 0.245 + t * 0.11;
            row.push([Math.cos(a) * rad, -0.025 - t * 0.045, Math.sin(a) * rad * 0.94]);
          }
          visorRows.push(row);
        }
        add(loftSheet(visorRows, 0.016), mKab);
        // 3-tier curved lamellar shikoro neck guard wrapping back & sides
        for (let i = 0; i < 3; i++) {
          const shikRows = [];
          for (let r = 0; r <= 2; r++) {
            const t = r / 2;
            const row = [];
            for (let j = 0; j <= 16; j++) {
              const a = Math.PI * 0.48 + (j / 16) * Math.PI * 1.04;
              const rad = 0.252 + i * 0.032 + t * 0.025;
              row.push([Math.cos(a) * rad, -0.035 - i * 0.052 - t * 0.048, Math.sin(a) * rad * 0.96]);
            }
            shikRows.push(row);
          }
          add(loftSheet(shikRows, 0.014), i === 2 ? mCord : mKab);
        }
        // Ornate extruded golden kuwagata crescent horns
        add(cyl(0.052, 0.052, 0.024, 16), mGold, 0.245, 0.105, 0, 0, Math.PI / 2);
        const kuwaS = new THREE.Shape();
        kuwaS.moveTo(0, 0);
        kuwaS.quadraticCurveTo(0.14, 0.06, 0.25, 0.26);
        kuwaS.quadraticCurveTo(0.18, 0.28, 0.12, 0.16);
        kuwaS.quadraticCurveTo(0.06, 0.08, 0, 0.045);
        kuwaS.closePath();
        const kuwaG = cached('kabuto_kuwa', () => extrude(kuwaS, 0.014, 0.004, 2, 16));
        for (const s of [-1, 1]) {
          const k = add(kuwaG, mGold, 0.248, 0.11, 0, 0, 0, s > 0 ? Math.PI / 2 : -Math.PI / 2);
          k.rotation.set(0, s > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
          if (s < 0) k.scale.x = -1;
        }
        break;
      }

      case 'tricorn': {
        const mTri = std(col, { rough: 0.78 });
        const mGold = std(c2 || '#fbbf24', { metal: 0.88, rough: 0.22 });
        add(headDome(0.23, 0.21, 0.22, Math.PI * 0.52, 26), mTri, 0, -0.036, 0);
        // Sculpted 3-cornered upturned brim
        const rows = [];
        for (let r = 0; r <= 4; r++) {
          const t = r / 4;
          const row = [];
          for (let i = 0; i <= 36; i++) {
            const a = (i / 36) * Math.PI * 2;
            const corner = Math.pow(0.5 + 0.5 * Math.cos(3 * a), 1.4);
            const rad = 0.215 + t * (0.145 + corner * 0.10);
            const curlUp = (1 - corner) * 0.135 * t * t;
            row.push([Math.cos(a) * rad, -0.032 + curlUp, Math.sin(a) * rad]);
          }
          rows.push(row);
        }
        add(loftSheet(rows, 0.016), mTri);
        // Gold edge trim tube tracing the tricorn silhouette
        const edgePts = [];
        for (let i = 0; i <= 36; i++) {
          const a = (i / 36) * Math.PI * 2;
          const corner = Math.pow(0.5 + 0.5 * Math.cos(3 * a), 1.4);
          const rad = 0.36 + corner * 0.10;
          const curlUp = (1 - corner) * 0.135;
          edgePts.push([Math.cos(a) * rad, -0.032 + curlUp, Math.sin(a) * rad]);
        }
        add(tubeCurve(edgePts, 0.011, 42, 8, true), mGold);
        add(ball(0.038, 12, 10), mGold, 0.23, 0.08, 0);
        break;
      }

      case 'jester': {
        const m1 = std(col, { rough: 0.82 });
        const m2 = std(c2 || '#fde047', { rough: 0.82 });
        const mBell = std('#fbbf24', { metal: 0.92, rough: 0.18 });
        add(headDome(0.242, 0.22, 0.23, Math.PI * 0.54, 26), m1, 0, -0.036, 0);
        add(headBand(0.244, 0.232, 0.028, 30), m2, 0, -0.034, 0);
        // 3 sweeping organic drooping jester tails with golden bells
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2 + 0.35;
          const ca = Math.cos(a), sa = Math.sin(a);
          const pts = [
            [ca * 0.08, 0.06, sa * 0.08],
            [ca * 0.18, 0.24, sa * 0.18],
            [ca * 0.32, 0.30, sa * 0.32],
            [ca * 0.42, 0.21, sa * 0.42],
          ];
          add(taperTube(pts, (t) => 0.085 * Math.pow(1 - t, 0.85) + 0.015, 18, 12), i % 2 ? m2 : m1);
          add(ball(0.044, 12, 10), mBell, ca * 0.43, 0.195, sa * 0.43);
        }
        break;
      }

      case 'catears': {
        const mOut = std(col, { rough: 0.85 });
        const mIn = std(c2 || '#fbcfe8', { rough: 0.85 });
        add(headBand(0.228, 0.216, 0.018, 28), mOut, 0, -0.032, 0);
        const earS = new THREE.Shape();
        earS.moveTo(-0.085, 0);
        earS.quadraticCurveTo(-0.055, 0.14, 0, 0.205);
        earS.quadraticCurveTo(0.055, 0.14, 0.085, 0);
        earS.closePath();
        const earG = cached('cat_ear_out', () => extrude(earS, 0.032, 0.014, 3, 14));
        const inG = cached('cat_ear_in', () => {
          const g2 = extrude(earS, 0.012, 0.005, 2, 12);
          g2.scale(0.62, 0.65, 1);
          return g2;
        });
        for (const s of [-1, 1]) {
          add(earG, mOut, 0.01, 0.04, s * 0.135, s * 0.22, 0, Math.PI / 2);
          add(inG, mIn, 0.032, 0.052, s * 0.138, s * 0.22, 0, Math.PI / 2);
        }
        break;
      }

      case 'foxears': {
        const mOut = std(col, { rough: 0.86 });
        const mTip = std('#1e293b', { rough: 0.85 });
        const mIn = std(c2 || '#fef3c7', { rough: 0.9 });
        add(headBand(0.228, 0.216, 0.018, 28), mOut, 0, -0.032, 0);
        for (const s of [-1, 1]) {
          const pts = [
            [0.0, 0.04, s * 0.125],
            [0.01, 0.18, s * 0.16],
            [0.02, 0.34, s * 0.195],
          ];
          const outer = add(taperTube(pts, (t) => 0.075 * Math.pow(1 - t, 0.85) + 0.008, 16, 10), mOut);
          outer.scale.set(0.6, 1, 1.0);
          add(new THREE.ConeGeometry(0.036, 0.105, 10), mTip, 0.02, 0.32, s * 0.19, s * 0.2);
          const inn = add(new THREE.ConeGeometry(0.042, 0.18, 10), mIn, 0.036, 0.15, s * 0.15, s * 0.2);
          inn.scale.set(0.45, 1, 0.9);
        }
        break;
      }

      case 'mushroom': {
        const mCap = std(col, { rough: 0.58 });
        const mGill = std(c2 || '#fef3c7', { rough: 0.85 });
        const mSpot = std('#f8fafc', { rough: 0.5 });
        // Sculpted bulbous toadstool cap with curved underside gills
        add(
          lathe([
            [0.21, -0.035], [0.24, -0.02], [0.36, 0.01], [0.39, 0.06],
            [0.37, 0.15], [0.30, 0.26], [0.19, 0.34], [0.001, 0.365],
          ], 32),
          mCap
        );
        // Radial gill underside
        add(lathe([[0.21, -0.035], [0.35, 0.005]], 28), mGill);
        // Sculpted raised toadstool spots
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2;
          const r = i % 2 ? 0.26 : 0.15;
          const y = i % 2 ? 0.22 : 0.32;
          const sp = add(ball(0.05, 12, 10), mSpot, Math.cos(a) * r, y, Math.sin(a) * r);
          sp.scale.set(1, 0.45, 1);
        }
        break;
      }

      case 'headset': {
        const mFrame = std('#0f172a', { rough: 0.32, metal: 0.45 });
        const mGlow = glow(col, 2.2);
        const mAcc = std(col, { rough: 0.35, metal: 0.3 });
        const arcPts = [];
        for (let i = 0; i <= 18; i++) {
          const a = -Math.PI * 0.52 + (i / 18) * Math.PI * 1.04;
          arcPts.push([-0.015, -0.15 + Math.cos(a) * 0.36, Math.sin(a) * 0.242]);
        }
        add(tubeCurve(arcPts, 0.024, 28, 10), mFrame);
        add(tubeCurve(arcPts.slice(3, 16), 0.008, 22, 8), mGlow, 0, 0.02, 0);
        for (const s of [-1, 1]) {
          add(
            lathe([[0.055, 0], [0.098, 0.014], [0.10, 0.048], [0.088, 0.084], [0.001, 0.092]], 24),
            mFrame, -0.02, -0.195, s * 0.205, s * Math.PI / 2
          );
          add(new THREE.TorusGeometry(0.072, 0.012, 8, 24), mGlow, -0.02, -0.195, s * 0.285);
          add(cyl(0.044, 0.044, 0.016, 16), mAcc, -0.02, -0.195, s * 0.286, Math.PI / 2);
        }
        // Curved flexible boom mic reaching near mouth
        const micPts = [
          [-0.01, -0.22, -0.24],
          [0.09, -0.26, -0.23],
          [0.18, -0.275, -0.15],
          [0.21, -0.275, -0.07],
        ];
        add(tubeCurve(micPts, 0.009, 16, 8), mFrame);
        add(ball(0.024, 12, 10), mGlow, 0.215, -0.275, -0.065);
        break;
      }

      case 'pumpkin': {
        const mP = std(col || '#f97316', { rough: 0.6 });
        const mStem = std(c2 || '#4d7c0f', { rough: 0.85 });
        const mGlow = glow('#fde047', 2.8);
        // 10 sculpted vertical pumpkin ribs
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          const rib = add(ball(0.225, 16, 12), mP, Math.cos(a) * 0.068, -0.05, Math.sin(a) * 0.068);
          rib.scale.set(1.0, 0.96, 1.0);
        }
        // Carved glowing triangular eyes, nose, and jagged grin
        const triS = new THREE.Shape();
        triS.moveTo(-0.045, -0.025); triS.lineTo(0.045, -0.025); triS.lineTo(0, 0.048); triS.closePath();
        const eyeG = cached('pump_eye', () => { const g2 = extrude(triS, 0.016, 0.003, 1, 4); g2.rotateY(Math.PI / 2); return g2; });
        for (const s of [-1, 1]) add(eyeG, mGlow, 0.275, 0.005, s * 0.092, 0, 0, -s * 0.25);
        add(eyeG, mGlow, 0.285, -0.055, 0, 0, 0, 0).scale.set(0.7, 0.65, 0.65);
        // Curved gnarly stem
        add(taperTube([[0, 0.14, 0], [-0.01, 0.22, 0.01], [-0.05, 0.29, 0.02]], (t) => 0.048 * (1 - t * 0.45), 12, 10), mStem);
        break;
      }

      case 'sombrero': {
        const mStraw = std(col, { rough: 0.84 });
        const mTrim = std(c2 || '#dc2626', { rough: 0.68 });
        const mGold = std('#fde047', { rough: 0.45 });
        // Sweeping upturned wide fiesta brim (lathe)
        add(
          lathe([
            [0.215, -0.03], [0.36, -0.032], [0.47, -0.01], [0.535, 0.052],
            [0.545, 0.082], [0.515, 0.088], [0.46, 0.025], [0.35, -0.005], [0.22, -0.005],
          ], 36),
          mStraw
        );
        add(new THREE.TorusGeometry(0.535, 0.022, 10, 36), mTrim, 0, 0.072, 0, Math.PI / 2);
        // Tall tapered sombrero crown
        add(lathe([[0.23, -0.01], [0.215, 0.12], [0.165, 0.27], [0.115, 0.34], [0.001, 0.35]], 28), mStraw);
        add(headBand(0.236, 0.226, 0.028, 30), mTrim, 0, 0.02, 0);
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2;
          add(ball(0.022, 8, 6), mGold, Math.cos(a) * 0.45, 0.022, Math.sin(a) * 0.45);
        }
        break;
      }

      case 'laurel': {
        const mGold = std(col || '#fbbf24', { metal: 0.92, rough: 0.18 });
        const mLeaf = std(c2 || '#4d7c0f', { metal: 0.55, rough: 0.32 });
        add(headBand(0.234, 0.222, 0.014, 32), mGold, 0, 0.015, 0);
        const leafG = cached('laurel_leaf', () => featherGeo(0.095, 0.042, 0.014));
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const x = Math.cos(a) * 0.244, z = Math.sin(a) * 0.232;
          const lf = add(leafG, i % 2 ? mGold : mLeaf, x, 0.055 + Math.sin(a * 2) * 0.015, z, 0, 0, 0);
          lf.rotation.set(0.35, -a + 0.3, (i % 2 ? 0.35 : -0.35));
        }
        add(new THREE.OctahedronGeometry(0.036), glow('#fef08a', 2.4), 0.252, 0.045, 0);
        break;
      }
    }
    return g;
  }

  // =========================================================================
  // 3. FACE COSMETICS (all 19 kinds — face-contoured + ear-hooked temples)
  // =========================================================================
  function makeFace(c) {
    const g = new THREE.Group();
    const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, parent = g) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = false;
      parent.add(m);
      return m;
    };
    const col = c.col;
    // Elliptical head strap hugging the skull cleanly
    const strap = (mat, y, tilt = 0) => {
      const m = add(headBand(0.214, 0.204, 0.014, 36), mat, 0, y, 0, tilt);
      return m;
    };
    // Sculpted bent temple arms that curve smoothly over and hook behind the ears (z = ±0.196, x = -0.02)
    const temples = (mat) => {
      for (const s of [-1, 1]) {
        const pts = [
          [eyeX + 0.026, EYE_Y + 0.014, s * 0.135],
          [0.14, EYE_Y + 0.014, s * 0.192],
          [0.04, EYE_Y + 0.012, s * 0.202],
          [-0.025, EYE_Y + 0.004, s * 0.200],
          [-0.068, EYE_Y - 0.042, s * 0.194],
        ];
        add(tubeCurve(pts, 0.0075, 18, 8), mat);
      }
    };
    const onFace = (geo, mat, y, z, out = 0.008) =>
      add(geo, mat, headX(y, z) + out, y, z, 0, -Math.atan2(z, 0.2) * 0.9);

    switch (c.kind) {
      case 'shades': {
        const mFrame = std(col, { metal: 0.68, rough: 0.22 });
        const mLens = std('#0f172a', { rough: 0.04, metal: 0.78 });
        // Wayfarer beveled frame silhouette
        const lensS = new THREE.Shape();
        lensS.moveTo(-0.056, 0.036);
        lensS.lineTo(0.056, 0.036);
        lensS.quadraticCurveTo(0.062, -0.028, 0.034, -0.042);
        lensS.lineTo(-0.034, -0.042);
        lensS.quadraticCurveTo(-0.062, -0.028, -0.056, 0.036);
        const frameG = cached('shades_frame', () => { const g2 = extrude(lensS, 0.012, 0.006, 2, 12); g2.rotateY(Math.PI / 2); return g2; });
        const lensG = cached('shades_lens', () => {
          const g2 = extrude(lensS, 0.006, 0.002, 1, 12);
          g2.scale(0.84, 0.82, 1);
          g2.rotateY(Math.PI / 2);
          return g2;
        });
        for (const s of [-1, 1]) {
          add(frameG, mFrame, eyeX + 0.028, EYE_Y, s * EYE_Z, 0, -s * 0.28);
          add(lensG, mLens, eyeX + 0.038, EYE_Y, s * EYE_Z, 0, -s * 0.28);
        }
        // Sculpted brow bridge
        add(tubeCurve([[eyeX + 0.03, EYE_Y + 0.026, -0.04], [eyeX + 0.04, EYE_Y + 0.032, 0], [eyeX + 0.03, EYE_Y + 0.026, 0.04]], 0.008, 12, 8), mFrame);
        temples(mFrame);
        break;
      }

      case 'glasses':
      case 'gold3d': {
        const mFrame = std(col, { metal: 0.65, rough: 0.22 });
        for (const s of [-1, 1]) {
          const fc = col === '#ef4444' && c.kind === 'gold3d' ? (s < 0 ? '#ef4444' : '#22d3ee') : col;
          add(new THREE.TorusGeometry(0.054, 0.009, 10, 28), std(fc, { metal: 0.65, rough: 0.22 }), eyeX + 0.03, EYE_Y, s * EYE_Z, 0, Math.PI / 2 - s * 0.3);
          const lMat = c.kind === 'gold3d'
            ? std(s < 0 ? '#ef4444' : '#22d3ee', { opacity: 0.58, rough: 0.08 })
            : std('#e0f2fe', { opacity: 0.24, rough: 0.04, metal: 0.25 });
          add(new THREE.CircleGeometry(0.049, 24), lMat, eyeX + 0.032, EYE_Y, s * EYE_Z, 0, Math.PI / 2 - s * 0.3);
        }
        add(tubeCurve([[eyeX + 0.03, EYE_Y + 0.01, -0.028], [eyeX + 0.042, EYE_Y + 0.018, 0], [eyeX + 0.03, EYE_Y + 0.01, 0.028]], 0.0065, 10, 8), mFrame);
        temples(mFrame);
        break;
      }

      case 'monocle': {
        const mG = std(col, { metal: 0.94, rough: 0.14 });
        add(new THREE.TorusGeometry(0.058, 0.01, 10, 28), mG, eyeX + 0.03, EYE_Y, EYE_Z, 0, Math.PI / 2 - 0.3);
        add(new THREE.CircleGeometry(0.053, 24), std('#e0f2fe', { opacity: 0.28, rough: 0.04 }), eyeX + 0.032, EYE_Y, EYE_Z, 0, Math.PI / 2 - 0.3);
        // Sculpted hanging chain curving smoothly down the cheek
        const chPts = [
          [eyeX + 0.02, EYE_Y - 0.045, EYE_Z + 0.048],
          [0.14, EYE_Y - 0.11, 0.165],
          [0.09, EYE_Y - 0.18, 0.185],
          [0.04, EYE_Y - 0.23, 0.17],
        ];
        add(tubeCurve(chPts, 0.0048, 20, 8), mG);
        break;
      }

      case 'eyepatch': {
        const mL = std('#111827', { rough: 0.62 });
        const mGold = std('#fbbf24', { metal: 0.88, rough: 0.22 });
        const patchS = new THREE.Shape();
        patchS.moveTo(-0.045, 0.038);
        patchS.quadraticCurveTo(0, 0.048, 0.045, 0.038);
        patchS.quadraticCurveTo(0.048, -0.025, 0, -0.048);
        patchS.quadraticCurveTo(-0.048, -0.025, -0.045, 0.038);
        const patchG = cached('eyepatch_cup', () => { const g2 = extrude(patchS, 0.016, 0.008, 3, 14); g2.rotateY(Math.PI / 2); return g2; });
        add(patchG, mL, eyeX + 0.024, EYE_Y, -EYE_Z, 0, 0.3);
        strap(mL, 0.082, 0.34);
        add(rbox(0.018, 0.03, 0.032, 0.005, 2), mGold, 0.02, 0.125, 0.205);
        break;
      }

      case 'stache': {
        const mH = std(col, { rough: 0.88 });
        // Sculpted handlebar mustache curving gracefully with upturned tips
        for (const s of [-1, 1]) {
          const pts = [
            [headX(-0.048, 0.005) + 0.018, -0.048, s * 0.005],
            [headX(-0.052, 0.048) + 0.022, -0.056, s * 0.052],
            [headX(-0.048, 0.095) + 0.020, -0.052, s * 0.105],
            [headX(-0.036, 0.12) + 0.016, -0.026, s * 0.132],
          ];
          add(taperTube(pts, (t) => 0.024 * Math.sin((1 - t * 0.85) * Math.PI * 0.65) + 0.004, 18, 10), mH);
        }
        break;
      }

      case 'beard':
      case 'grayb': {
        const mH = std(col, { rough: 0.92 });
        add(faceShell('beard', 1.12, (x, y) => Math.max(0, Math.min(1, (-y - 0.26) / 0.18)) * Math.max(0, Math.min(1, (x + 0.45) / 0.38))), mH);
        // Sculpted tapered full beard mass beneath chin
        const beardGeo = cached('full_beard', () =>
          lathe([[0.001, -0.15], [0.065, -0.12], [0.115, -0.04], [0.132, 0.04], [0.11, 0.09], [0.001, 0.095]], 20)
        );
        const chin = add(beardGeo, mH, 0.105, -0.21, 0);
        chin.scale.set(0.75, 1.05, 1.12);
        // Integrated sculpted mustache
        for (const s of [-1, 1]) {
          const pts = [
            [headX(-0.045, 0.005) + 0.02, -0.045, s * 0.005],
            [headX(-0.052, 0.055) + 0.022, -0.058, s * 0.06],
            [headX(-0.07, 0.095) + 0.018, -0.085, s * 0.102],
          ];
          add(taperTube(pts, (t) => 0.024 * (1 - t * 0.4), 14, 10), mH);
        }
        break;
      }

      case 'mask': {
        const mM = std(col, { rough: 0.86 });
        add(faceShell('mask', 1.14, (x, y) => Math.max(0, Math.min(1, (-y + 0.08) / 0.12)) * Math.max(0, Math.min(1, (x + 0.12) / 0.35))), mM);
        // Ear-loop elastic straps
        const mEl = std('#e2e8f0', { rough: 0.7 });
        for (const s of [-1, 1]) {
          add(tubeCurve([[0.12, -0.03, s * 0.16], [0.02, -0.01, s * 0.198], [-0.03, 0.01, s * 0.196], [0.02, -0.07, s * 0.192], [0.12, -0.10, s * 0.15]], 0.0065, 18, 6), mEl);
        }
        break;
      }

      case 'ninja': {
        const mN = std(col, { rough: 0.9 });
        add(faceShell('ninja', 1.12, (x, y) => 1 - Math.max(0, Math.min(1, (0.1 - Math.abs(y - 0.21)) / 0.07)) * Math.max(0, Math.min(1, (x - 0.2) / 0.25))), mN);
        // Curved metallic shinobi forehead plate with rivets
        const plateRows = [];
        for (let r = 0; r <= 2; r++) {
          const y = 0.105 + r * 0.026;
          const row = [];
          for (let j = 0; j <= 10; j++) {
            const a = -0.45 + (j / 10) * 0.9;
            row.push([Math.cos(a) * 0.228, y, Math.sin(a) * 0.212]);
          }
          plateRows.push(row);
        }
        add(loftSheet(plateRows, 0.014), std('#cbd5e1', { metal: 0.88, rough: 0.2 }));
        break;
      }

      case 'clown': {
        add(ball(0.052, 18, 14), std(col, { rough: 0.14, metal: 0.1 }), headX(-0.025, 0) + 0.028, -0.025, 0);
        for (const s of [-1, 1]) onFace(ball(0.026, 12, 10), std('#fb7185', { rough: 0.55 }), -0.04, s * 0.115, 0.008).scale.set(0.32, 1, 1);
        break;
      }

      case 'visor': {
        const v = add(faceShell('visor', 1.18, (x, y) => Math.max(0, Math.min(1, (0.38 - Math.abs(y - 0.21)) / 0.09)) * Math.max(0, Math.min(1, x / 0.28))), glow(col, 2.3));
        v.userData.rainbow = c.anim === 'rainbow';
        // Sculpted cyber side ear-mounts
        const mMount = std('#1e293b', { metal: 0.78, rough: 0.26 });
        for (const s of [-1, 1]) {
          add(rbox(0.085, 0.068, 0.032, 0.012, 2), mMount, 0.02, EYE_Y, s * 0.222);
          add(cyl(0.022, 0.022, 0.038, 14), glow(col, 1.8), 0.02, EYE_Y, s * 0.226, Math.PI / 2);
        }
        break;
      }

      case 'goggles': {
        const mRim = std(col, { metal: 0.88, rough: 0.2 });
        const mL = std('#0e7490', { rough: 0.06, metal: 0.62 });
        const cupGeo = cached('goggle_cup', () =>
          lathe([[0.056, 0], [0.066, 0.008], [0.064, 0.042], [0.058, 0.052], [0.05, 0.046]], 24)
        );
        for (const s of [-1, 1]) {
          add(cupGeo, mRim, eyeX + 0.012, EYE_Y, s * EYE_Z, 0, -s * 0.28, -Math.PI / 2);
          add(new THREE.CircleGeometry(0.051, 22), mL, eyeX + 0.058, EYE_Y, s * EYE_Z, 0, Math.PI / 2 - s * 0.28);
        }
        add(tubeCurve([[eyeX + 0.035, EYE_Y + 0.006, -0.028], [eyeX + 0.048, EYE_Y + 0.012, 0], [eyeX + 0.035, EYE_Y + 0.006, 0.028]], 0.012, 10, 8), mRim);
        strap(std('#3f2a1d', { rough: 0.85 }), EYE_Y + 0.008);
        break;
      }

      case 'cybermask': {
        add(faceShell('cyber', 1.13, (x, y) => Math.max(0, Math.min(1, (-y + 0.06) / 0.12)) * Math.max(0, Math.min(1, (x + 0.15) / 0.38))), std('#0f172a', { rough: 0.28, metal: 0.65 }));
        const mNeon = glow(col, 2.4);
        const mVent = std('#334155', { metal: 0.75, rough: 0.28 });
        // Curved glowing jaw neon trim bars
        for (const [y, rad] of [[-0.035, 0.236], [-0.125, 0.224]]) {
          const pts = [];
          for (let i = 0; i <= 12; i++) {
            const a = -0.65 + (i / 12) * 1.3;
            pts.push([Math.cos(a) * rad, y, Math.sin(a) * rad * 0.94]);
          }
          add(tubeCurve(pts, 0.009, 18, 8), mNeon);
        }
        // Angled dual cheek respirator vents
        for (const s of [-1, 1]) {
          add(cyl(0.034, 0.038, 0.036, 14), mVent, headX(-0.08, 0.115) + 0.03, -0.08, s * 0.115, 0, -s * 0.52, Math.PI / 2);
          add(new THREE.TorusGeometry(0.028, 0.006, 8, 16), mNeon, headX(-0.08, 0.115) + 0.048, -0.08, s * 0.124, 0, Math.PI / 2 - s * 0.52);
        }
        break;
      }

      case 'scarf': {
        const mS = std(col, { rough: 0.92 });
        const mStripe = std('#f8fafc', { rough: 0.9 });
        // Layered cozy knit collar wrapping neck
        add(new THREE.TorusGeometry(0.165, 0.056, 14, 32), mS, 0, -0.235, 0, Math.PI / 2);
        add(new THREE.TorusGeometry(0.172, 0.034, 12, 30), mS, 0.01, -0.275, 0, Math.PI / 2);
        // Sculpted draped scarf tail curving down chest
        const tailRows = [];
        for (let r = 0; r <= 5; r++) {
          const t = r / 5;
          const x = 0.155 + Math.sin(t * 1.6) * 0.042;
          const y = -0.25 - t * 0.25;
          const z = 0.075 + t * 0.018;
          tailRows.push([[x, y, z - 0.052], [x + 0.014, y, z], [x, y, z + 0.052]]);
        }
        add(loftSheet(tailRows, 0.024), mS);
        add(rbox(0.036, 0.028, 0.108, 0.006, 2), mStripe, 0.195, -0.455, 0.09, 0, 0, 0.12);
        break;
      }

      case 'warpaint': {
        const m = std(col, { rough: 0.82 });
        for (const s of [-1, 1]) {
          for (let i = 0; i < 2; i++) {
            const st = onFace(capsule(0.0085, 0.068), m, -0.018 - i * 0.034, s * (0.112 + i * 0.012), 0.006);
            st.rotation.x = Math.PI / 2;
          }
        }
        onFace(capsule(0.009, 0.072), m, 0.155, 0, 0.006);
        break;
      }

      case 'lasereye': {
        const mH = std('#1e293b', { metal: 0.85, rough: 0.22 });
        add(lathe([[0.048, 0], [0.062, 0.012], [0.058, 0.046], [0.046, 0.052]], 20), mH, eyeX + 0.01, EYE_Y, -EYE_Z, 0, 0.3, -Math.PI / 2);
        add(ball(0.032, 14, 12), glow(col, 3.2), eyeX + 0.054, EYE_Y, -EYE_Z);
        add(new THREE.TorusGeometry(0.042, 0.006, 8, 20), glow(col, 2.2), eyeX + 0.056, EYE_Y, -EYE_Z, 0, Math.PI / 2 + 0.3);
        strap(mH, 0.082, 0.34);
        break;
      }

      case 'gasmask': {
        const mG = std(col, { rough: 0.62 });
        const mF = std('#1f2937', { rough: 0.38, metal: 0.5 });
        const mRim = std('#94a3b8', { metal: 0.78, rough: 0.25 });
        add(faceShell('gas', 1.12, (x, y) => Math.max(0, Math.min(1, (-y + 0.06) / 0.12)) * Math.max(0, Math.min(1, (x + 0.15) / 0.38))), mG);
        // Sculpted angled dual filter canisters
        const canGeo = cached('gas_can', () =>
          lathe([[0.046, 0], [0.058, 0.012], [0.058, 0.056], [0.048, 0.068], [0.001, 0.07]], 20)
        );
        for (const s of [-1, 1]) {
          add(canGeo, mF, headX(-0.075, 0.105) + 0.022, -0.075, s * 0.108, 0, -s * 0.52, -Math.PI / 2);
          add(new THREE.TorusGeometry(0.048, 0.008, 8, 20), mRim, headX(-0.075, 0.105) + 0.078, -0.075, s * 0.138, 0, Math.PI / 2 - s * 0.52);
        }
        // Central speech diaphragm
        add(lathe([[0.042, 0], [0.05, 0.02], [0.048, 0.052], [0.001, 0.055]], 18), mF, headX(-0.1, 0) + 0.022, -0.1, 0, 0, 0, -Math.PI / 2);
        strap(mF, -0.04, 0.08);
        break;
      }

      case 'vr': {
        const mShell = std('#0f172a', { rough: 0.2, metal: 0.5 });
        const mPad = std('#1e293b', { rough: 0.82 });
        add(rbox(0.115, 0.142, 0.34, 0.042, 3), mShell, eyeX + 0.042, EYE_Y + 0.005, 0);
        add(rbox(0.036, 0.125, 0.31, 0.022, 2), mPad, eyeX - 0.005, EYE_Y + 0.005, 0);
        add(rbox(0.022, 0.058, 0.28, 0.01, 2), glow(col, 2.0), eyeX + 0.102, EYE_Y + 0.005, 0);
        strap(mPad, EYE_Y + 0.012);
        // Top over-head comfort strap
        const topPts = [];
        for (let i = 0; i <= 12; i++) {
          const a = -0.35 + (i / 12) * Math.PI * 0.72;
          topPts.push([Math.sin(a) * 0.228, Math.cos(a) * 0.232, 0]);
        }
        add(tubeCurve(topPts, 0.016, 18, 8), mPad);
        break;
      }

      case 'blush': {
        for (const s of [-1, 1]) {
          const bl = onFace(ball(0.036, 14, 10), std(col, { rough: 0.48, opacity: 0.72 }), -0.03, s * 0.12, 0.002);
          bl.scale.set(0.28, 0.68, 1.25);
        }
        add(new THREE.OctahedronGeometry(0.034), glow('#fde047', 2.4), headX(0.16, 0.14) + 0.026, 0.16, 0.14).userData.spinY = 2.0;
        break;
      }
    }
    return g;
  }

  // =========================================================================
  // 4. BACK COSMETICS (all 13 kinds — real physical harnesses & sculpted silhouettes)
  // =========================================================================
  function makeBack(c) {
    const g = new THREE.Group();
    const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, parent = g) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    const col = c.col, c2 = c.col2;

    switch (c.kind) {
      case 'cape': {
        const mCape = std(col, { rough: 0.78 });
        const mGold = std(c2 || '#fbbf24', { metal: 0.9, rough: 0.18 });
        // Contoured shoulder mantle hugging upper torso shoulders (zero floating gap!)
        const mantleRows = [];
        for (let r = 0; r <= 3; r++) {
          const t = r / 3;
          const row = [];
          for (let j = 0; j <= 16; j++) {
            const a = Math.PI * 0.36 + (j / 16) * Math.PI * 1.28;
            const radX = 0.14 + t * 0.07;
            const radZ = 0.15 + t * 0.135;
            row.push([Math.cos(a) * radX, 1.485 - t * 0.075, Math.sin(a) * radZ]);
          }
          mantleRows.push(row);
        }
        add(loftSheet(mantleRows, 0.016), mCape);
        // Twin ornate shoulder brooches + draped golden chest chain
        for (const s of [-1, 1]) {
          add(cyl(0.034, 0.038, 0.018, 16), mGold, 0.158, 1.435, s * 0.168, 0, -s * 0.35, Math.PI / 2);
          add(new THREE.OctahedronGeometry(0.022), glow(col, 1.5), 0.172, 1.435, s * 0.172);
        }
        const chainPts = [
          [0.16, 1.43, -0.16],
          [0.195, 1.385, -0.08],
          [0.205, 1.365, 0],
          [0.195, 1.385, 0.08],
          [0.16, 1.43, 0.16],
        ];
        add(tubeCurve(chainPts, 0.011, 20, 8), mGold);
        // Smooth billowing pleated cloak on shoulder pivot (userData.cape = true)
        const pivot = new THREE.Group();
        pivot.position.set(-0.185, 1.44, 0);
        pivot.userData.cape = true;
        g.add(pivot);
        const cloakRows = [];
        for (let r = 0; r <= 7; r++) {
          const t = r / 7;
          const y = -t * 0.96;
          const halfW = 0.24 + t * 0.15;
          const xCurve = -0.02 - t * 0.09 - Math.sin(t * Math.PI) * 0.035;
          const row = [];
          for (let j = 0; j <= 12; j++) {
            const u = (j / 12) * 2 - 1;
            const pleat = Math.cos(u * Math.PI * 2.5) * 0.016 * t;
            const wrap = (1 - u * u) * 0.055;
            row.push([xCurve - wrap + pleat, y, u * halfW]);
          }
          cloakRows.push(row);
        }
        add(loftSheet(cloakRows, 0.016), mCape, 0, 0, 0, 0, 0, 0, pivot);
        // Sculpted golden bottom hem trim
        const hemPts = cloakRows[cloakRows.length - 1].map(([x, y, z]) => [x - 0.008, y, z]);
        add(tubeCurve(hemPts, 0.015, 20, 8), mGold, 0, 0, 0, 0, 0, 0, pivot);
        break;
      }

      case 'pack': {
        const mBag = std(col, { rough: 0.78 });
        const mTrim = std(c2 || '#1e293b', { rough: 0.65 });
        const mMetal = std('#cbd5e1', { metal: 0.85, rough: 0.22 });
        addBackHarness(g, mTrim, mMetal, add, { sternum: true });
        // Contoured padded main pack body (flush against x=-0.185)
        add(rbox(0.20, 0.43, 0.36, 0.06, 3), mBag, -0.285, 1.21, 0);
        // Sculpted top flap lid + twin buckle straps
        add(rbox(0.21, 0.085, 0.37, 0.035, 3), mTrim, -0.29, 1.40, 0);
        for (const s of [-1, 1]) {
          add(rbox(0.024, 0.16, 0.038, 0.006, 2), mTrim, -0.395, 1.32, s * 0.10);
          add(rbox(0.028, 0.034, 0.046, 0.005, 2), mMetal, -0.40, 1.27, s * 0.10);
          // Side water-bottle pockets
          add(cyl(0.048, 0.044, 0.16, 14), mTrim, -0.28, 1.11, s * 0.195);
        }
        // Front zippered pouch
        add(rbox(0.08, 0.17, 0.26, 0.028, 2), mTrim, -0.405, 1.10, 0);
        add(rbox(0.018, 0.018, 0.22, 0.005, 2), mMetal, -0.448, 1.155, 0);
        // Top carry handle
        add(tubeCurve([[-0.28, 1.43, -0.06], [-0.28, 1.495, 0], [-0.28, 1.43, 0.06]], 0.013, 14, 8), mTrim);
        break;
      }

      case 'wings': {
        const id = c.id || '';
        const isCry = id.endsWith('crystal');
        const isGold = id.endsWith('gold') || id.endsWith('wings');
        const isBat = id.endsWith('bat') || id.endsWith('dragon');
        const isFairy = id.endsWith('fairy');
        const mat = isCry
          ? std(col, { opacity: 0.72, rough: 0.05, metal: 0.2, emissive: col, ei: 0.55 })
          : isFairy
            ? std(col, { opacity: 0.75, rough: 0.15, emissive: col, ei: 0.45 })
            : isGold
              ? std(col, { metal: 0.88, rough: 0.18, emissive: col, ei: 0.22 })
              : std(col, { rough: 0.62 });
        const mTip = std(c2 || (isBat ? '#7f1d1d' : '#ffffff'), { rough: 0.42, emissive: isCry || isFairy ? col : '#000000', ei: isCry || isFairy ? 0.4 : 0 });
        const mHarness = std(isGold ? '#b45309' : '#1e293b', { metal: 0.75, rough: 0.28 });
        // Dorsal wing harness plate + twin shoulder clasps
        add(rbox(0.048, 0.22, 0.24, 0.018, 2), mHarness, -0.195, 1.32, 0);
        addBackHarness(g, mHarness, std('#fbbf24', { metal: 0.88, rough: 0.2 }), add, { sternum: true });

        for (const s of [-1, 1]) {
          const w = new THREE.Group();
          w.position.set(-0.215, 1.36, s * 0.075);
          w.userData.wing = s;
          g.add(w);

          if (isBat) {
            // Articulated arched dragon/bat wingbone + webbed lofted membrane
            const bonePts = [
              [0, 0, 0],
              [-0.04, 0.20, s * 0.22],
              [-0.08, 0.34, s * 0.48],
              [-0.12, 0.26, s * 0.78],
            ];
            add(taperTube(bonePts, (t) => 0.03 * (1 - t * 0.55), 18, 10), mHarness, 0, 0, 0, 0, 0, 0, w);
            // Wing thumb claw at arch apex
            add(new THREE.ConeGeometry(0.018, 0.09, 8), std('#e2e8f0', { rough: 0.4 }), -0.08, 0.40, s * 0.48, 0, 0, 0.25, w);
            // 3 finger struts + sculpted webbed membrane
            const struts = [
              [-0.08, -0.22, s * 0.26],
              [-0.12, -0.26, s * 0.52],
              [-0.14, -0.14, s * 0.76],
            ];
            for (const sp of struts) {
              add(taperTube([[-0.08, 0.33, s * 0.48], sp], (t) => 0.018 * (1 - t * 0.6), 12, 8), mHarness, 0, 0, 0, 0, 0, 0, w);
            }
            const webRows = [
              [[0, 0, 0], [-0.04, 0.20, s * 0.22], [-0.08, 0.34, s * 0.48], [-0.12, 0.26, s * 0.78]],
              [[-0.03, -0.14, s * 0.06], [-0.08, -0.22, s * 0.26], [-0.12, -0.26, s * 0.52], [-0.14, -0.14, s * 0.76]],
            ];
            add(loftSheet(webRows, 0.012), mat, 0, 0, 0, 0, 0, 0, w);
          } else {
            // Sweeping articulated avian / crystal / fairy wingbone + 7 layered sculpted feathers
            const bonePts = [
              [0, 0, 0],
              [-0.03, 0.16, s * 0.20],
              [-0.06, 0.26, s * 0.46],
              [-0.09, 0.20, s * 0.72],
            ];
            add(taperTube(bonePts, (t) => 0.032 * (1 - t * 0.5), 18, 10), mat, 0, 0, 0, 0, 0, 0, w);
            for (let i = 0; i < 7; i++) {
              const frac = i / 6;
              const len = 0.26 + frac * 0.38;
              const fGeo = featherGeo(len, 0.095 - frac * 0.015, 0.045);
              const f = add(
                fGeo,
                i >= 5 ? mTip : mat,
                -0.02 - frac * 0.06,
                0.08 + Math.sin(frac * Math.PI * 0.8) * 0.18,
                s * (0.10 + frac * 0.58),
                s * (0.08 + frac * 0.34),
                0,
                -0.08 - frac * 0.12,
                w
              );
              f.castShadow = true;
            }
          }
        }
        break;
      }

      case 'jet': {
        const mBody = std(col, { metal: 0.84, rough: 0.22 });
        const mDark = std('#1e293b', { metal: 0.7, rough: 0.32 });
        const mChrome = std('#e2e8f0', { metal: 0.92, rough: 0.15 });
        addBackHarness(g, mDark, mChrome, add, { sternum: true, waist: true });
        // Dorsal chassis plate
        add(rbox(0.09, 0.34, 0.26, 0.026, 2), mDark, -0.23, 1.21, 0);
        // Sculpted fuel pod + flared thruster bell (lathe)
        const podGeo = cached('jet_pod', () =>
          lathe([
            [0.001, 0.25], [0.055, 0.235], [0.084, 0.18], [0.088, 0.02],
            [0.082, -0.18], [0.06, -0.23], [0.048, -0.25],
          ], 22)
        );
        const bellGeo = cached('jet_bell', () =>
          lathe([[0.048, 0.0], [0.056, -0.035], [0.078, -0.095], [0.068, -0.10]], 20)
        );
        for (const s of [-1, 1]) {
          add(podGeo, mBody, -0.315, 1.22, s * 0.118);
          add(new THREE.TorusGeometry(0.09, 0.012, 8, 20), mChrome, -0.315, 1.32, s * 0.118, Math.PI / 2);
          add(new THREE.TorusGeometry(0.088, 0.012, 8, 20), mChrome, -0.315, 1.09, s * 0.118, Math.PI / 2);
          add(bellGeo, mDark, -0.315, 0.97, s * 0.118);
          // Curved fuel intake manifold pipe
          add(tubeCurve([[-0.24, 1.32, s * 0.04], [-0.27, 1.38, s * 0.11], [-0.315, 1.36, s * 0.118]], 0.015, 14, 8), mChrome);
          // Dual-layer plasma exhaust (flick hook)
          add(new THREE.ConeGeometry(0.058, 0.24, 14), glow('#f97316', 3.0), -0.315, 0.76, s * 0.118, Math.PI).userData.flick = s + 2;
          add(new THREE.ConeGeometry(0.032, 0.15, 12), glow('#fef08a', 3.5), -0.315, 0.80, s * 0.118, Math.PI).userData.flick = s + 4;
        }
        break;
      }

      case 'sword': {
        const mLeather = std('#451a03', { rough: 0.8 });
        const mBlade = std(col, { metal: 0.94, rough: 0.14 });
        const mGuard = std(c2 || '#fbbf24', { metal: 0.92, rough: 0.18 });
        addBaldric(g, mLeather, mGuard, add, 1);
        const sw = new THREE.Group();
        sw.position.set(-0.235, 1.21, 0);
        sw.rotation.x = 0.65;
        g.add(sw);
        // Sculpted scabbard mount on back
        add(rbox(0.044, 0.56, 0.125, 0.012, 2), mLeather, 0.004, -0.22, 0, 0, 0, 0, sw);
        add(rbox(0.052, 0.045, 0.135, 0.008, 2), mGuard, 0.004, 0.04, 0, 0, 0, 0, sw);
        // Extruded beveled greatsword blade with tapered point
        const bladeS = new THREE.Shape();
        bladeS.moveTo(-0.052, 0.32);
        bladeS.lineTo(0.052, 0.32);
        bladeS.lineTo(0.042, -0.54);
        bladeS.lineTo(0, -0.74);
        bladeS.lineTo(-0.042, -0.54);
        bladeS.closePath();
        const bladeG = cached('great_blade', () => { const g2 = extrude(bladeS, 0.014, 0.008, 2, 6); g2.rotateY(Math.PI / 2); return g2; });
        add(bladeG, mBlade, -0.004, 0, 0, 0, 0, 0, sw);
        // Sculpted winged crossguard
        const guardS = new THREE.Shape();
        guardS.moveTo(-0.21, 0.045);
        guardS.quadraticCurveTo(-0.1, -0.02, 0, -0.03);
        guardS.quadraticCurveTo(0.1, -0.02, 0.21, 0.045);
        guardS.quadraticCurveTo(0.12, 0.055, 0, 0.038);
        guardS.quadraticCurveTo(-0.12, 0.055, -0.21, 0.045);
        const guardG = cached('great_guard', () => { const g2 = extrude(guardS, 0.032, 0.008, 2, 12); g2.rotateY(Math.PI / 2); return g2; });
        add(guardG, mGuard, -0.004, 0.34, 0, 0, 0, 0, sw);
        add(new THREE.OctahedronGeometry(0.036), glow('#38bdf8', 2.4), -0.032, 0.34, 0, 0, 0, 0, sw);
        // Ribbed wrapped grip + faceted pommel
        add(lathe([[0.022, 0.36], [0.028, 0.44], [0.024, 0.56], [0.032, 0.59]], 14), mLeather, -0.004, 0, 0, 0, 0, 0, sw);
        add(new THREE.OctahedronGeometry(0.046), mGuard, -0.004, 0.625, 0, 0, 0, 0, sw);
        break;
      }

      case 'guitar': {
        const mBody = std(col, { rough: 0.34, metal: 0.16 });
        const mNeck = std('#451a03', { rough: 0.65 });
        const mBind = std('#fef3c7', { rough: 0.5 });
        const mDark = std('#111827', { rough: 0.78 });
        const mMetal = std('#e2e8f0', { metal: 0.9, rough: 0.18 });
        addBaldric(g, mDark, mMetal, add, 1);
        const gt = new THREE.Group();
        gt.position.set(-0.245, 1.15, 0);
        gt.rotation.x = 0.54;
        g.add(gt);
        // True figure-8 extruded acoustic/electric guitar body
        const gS = new THREE.Shape();
        gS.moveTo(0, -0.29);
        gS.bezierCurveTo(0.20, -0.29, 0.23, -0.10, 0.13, -0.02);
        gS.bezierCurveTo(0.09, 0.02, 0.16, 0.08, 0.15, 0.16);
        gS.bezierCurveTo(0.14, 0.24, 0.06, 0.26, 0, 0.26);
        gS.bezierCurveTo(-0.06, 0.26, -0.14, 0.24, -0.15, 0.16);
        gS.bezierCurveTo(-0.16, 0.08, -0.09, 0.02, -0.13, -0.02);
        gS.bezierCurveTo(-0.23, -0.10, -0.20, -0.29, 0, -0.29);
        const bodyG = cached('guitar_body', () => { const g2 = extrude(gS, 0.068, 0.012, 3, 20); g2.rotateY(Math.PI / 2); return g2; });
        add(bodyG, mBody, 0, 0, 0, 0, 0, 0, gt);
        // Soundhole + rosette + bridge
        add(cyl(0.056, 0.056, 0.022, 20), mDark, -0.04, 0.05, 0, 0, 0, Math.PI / 2, gt);
        add(new THREE.TorusGeometry(0.06, 0.007, 8, 22), mBind, -0.048, 0.05, 0, 0, Math.PI / 2, 0, gt);
        add(rbox(0.02, 0.04, 0.14, 0.005, 2), mNeck, -0.048, -0.13, 0, 0, 0, 0, gt);
        // Fretted neck + angled headstock + tuning pegs
        add(rbox(0.034, 0.52, 0.06, 0.007, 2), mNeck, -0.012, 0.49, 0, 0, 0, 0, gt);
        add(rbox(0.036, 0.14, 0.092, 0.01, 2), mBody, -0.016, 0.80, 0, 0, 0, 0.12, gt);
        for (const s of [-1, 1]) {
          for (let i = 0; i < 3; i++) add(ball(0.012, 8, 6), mMetal, -0.016, 0.76 + i * 0.036, s * 0.058, 0, 0, 0, gt);
        }
        break;
      }

      case 'tank': {
        const mT = std(col, { metal: 0.72, rough: 0.24 });
        const mVal = std('#1e293b', { metal: 0.75, rough: 0.28 });
        const mBrass = std('#fbbf24', { metal: 0.88, rough: 0.2 });
        addBackHarness(g, mVal, mBrass, add, { sternum: true, waist: true });
        const cylGeo = cached('scuba_tank', () =>
          lathe([
            [0.001, -0.26], [0.065, -0.245], [0.086, -0.20], [0.086, 0.20],
            [0.065, 0.245], [0.028, 0.27], [0.028, 0.30], [0.001, 0.305],
          ], 22)
        );
        for (const s of [-1, 1]) {
          add(cylGeo, mT, -0.285, 1.18, s * 0.098);
          add(new THREE.TorusGeometry(0.088, 0.011, 8, 20), mVal, -0.285, 1.30, s * 0.098, Math.PI / 2);
          add(new THREE.TorusGeometry(0.088, 0.011, 8, 20), mVal, -0.285, 1.06, s * 0.098, Math.PI / 2);
        }
        // Manifold bridge + curved regulator hose over shoulder
        add(rbox(0.042, 0.042, 0.23, 0.01, 2), mBrass, -0.285, 1.485, 0);
        add(tubeCurve([[-0.285, 1.485, 0.098], [-0.20, 1.54, 0.16], [0.02, 1.50, 0.18], [0.17, 1.38, 0.15]], 0.014, 20, 8), mVal);
        break;
      }

      case 'shield': {
        const mSh = std(col, { rough: 0.38, metal: 0.68 });
        const mRim = std(c2 || '#fbbf24', { metal: 0.9, rough: 0.18 });
        const mLeather = std('#451a03', { rough: 0.8 });
        addBaldric(g, mLeather, mRim, add, -1);
        // Domed Lathe round shield
        const shGeo = cached('round_shield', () =>
          lathe([
            [0.001, 0.068], [0.085, 0.062], [0.19, 0.042], [0.295, 0.012],
            [0.325, 0.0], [0.325, -0.028], [0.29, -0.022], [0.001, 0.02],
          ], 32)
        );
        add(shGeo, mSh, -0.225, 1.21, 0, 0, 0, Math.PI / 2);
        add(new THREE.TorusGeometry(0.322, 0.026, 10, 34), mRim, -0.232, 1.21, 0, 0, Math.PI / 2);
        // Raised heraldic cross + central umbo boss
        add(rbox(0.026, 0.56, 0.056, 0.008, 2), mRim, -0.268, 1.21, 0);
        add(rbox(0.026, 0.056, 0.56, 0.008, 2), mRim, -0.268, 1.21, 0);
        add(lathe([[0.001, 0.058], [0.045, 0.048], [0.082, 0.012], [0.088, 0]], 20), mRim, -0.275, 1.21, 0, 0, 0, Math.PI / 2);
        break;
      }

      case 'quiver': {
        const mL = std(col, { rough: 0.84 });
        const mTrim = std(c2 || '#fbbf24', { metal: 0.82, rough: 0.24 });
        const mShaft = std('#92400e', { rough: 0.7 });
        addBaldric(g, mL, mTrim, add, 1);
        const qv = new THREE.Group();
        qv.position.set(-0.255, 1.20, 0.06);
        qv.rotation.x = 0.34;
        g.add(qv);
        add(lathe([[0.001, -0.27], [0.062, -0.26], [0.078, -0.10], [0.098, 0.16], [0.108, 0.25], [0.092, 0.25]], 20), mL, 0, 0, 0, 0, 0, 0, qv);
        add(new THREE.TorusGeometry(0.104, 0.016, 10, 22), mTrim, 0, 0.24, 0, Math.PI / 2, 0, 0, qv);
        add(new THREE.TorusGeometry(0.084, 0.012, 8, 20), mTrim, 0, -0.02, 0, Math.PI / 2, 0, 0, qv);
        const fletchG = cached('arrow_fletch', () => featherGeo(0.09, 0.036, 0.006));
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          const ox = Math.cos(a) * 0.044, oz = Math.sin(a) * 0.044;
          add(cyl(0.009, 0.009, 0.36, 8), mShaft, ox, 0.34, oz, 0, 0, 0, qv);
          const fm = std(i % 2 ? '#ef4444' : '#f8fafc', { rough: 0.55 });
          for (let v = 0; v < 3; v++) {
            add(fletchG, fm, ox, 0.52, oz, 0, (v / 3) * Math.PI * 2, 0, qv);
          }
        }
        break;
      }

      case 'parasol': {
        const mWood = std('#78350f', { rough: 0.65 });
        const mGold = std('#fbbf24', { metal: 0.9, rough: 0.18 });
        const mSilk = std(col, { rough: 0.48 });
        const mTrim = std(c2 || '#fde68a', { metal: 0.65, rough: 0.28 });
        addBaldric(g, mWood, mGold, add, -1);
        // Back holster + bamboo shaft
        add(cyl(0.038, 0.032, 0.28, 14), mWood, -0.24, 1.18, 0);
        add(cyl(0.018, 0.018, 1.24, 12), mWood, -0.24, 1.54, 0);
        const top = new THREE.Group();
        top.position.set(-0.24, 2.12, 0);
        top.userData.spinY = 1.1;
        g.add(top);
        // Sculpted pagoda-curved parasol canopy
        add(lathe([[0.001, 0.16], [0.12, 0.12], [0.28, 0.04], [0.42, -0.05], [0.47, -0.075], [0.45, -0.085]], 24), mSilk, 0, 0, 0, 0, 0, 0, top);
        add(new THREE.TorusGeometry(0.46, 0.016, 8, 32), mTrim, 0, -0.076, 0, Math.PI / 2, 0, 0, top);
        // Finial tip
        add(lathe([[0.001, 0.25], [0.022, 0.20], [0.036, 0.16]], 14), mGold, 0, 0, 0, 0, 0, 0, top);
        break;
      }

      case 'hoverboard': {
        const mDeck = std(col, { rough: 0.28, metal: 0.5 });
        const mCore = glow(c2 || '#7c3aed', 2.5);
        const mDark = std('#0f172a', { metal: 0.72, rough: 0.3 });
        addBackHarness(g, mDark, mCore, add, { sternum: true });
        // Dorsal magnetic dock bracket
        add(rbox(0.055, 0.14, 0.16, 0.014, 2), mDark, -0.215, 1.20, 0);
        const hb = new THREE.Group();
        hb.position.set(-0.275, 1.18, 0);
        hb.rotation.x = 0.22;
        g.add(hb);
        // Sleek sculpted futuristic hoverboard deck
        const hbS = new THREE.Shape();
        hbS.moveTo(0, -0.40);
        hbS.quadraticCurveTo(0.145, -0.36, 0.135, -0.15);
        hbS.lineTo(0.115, 0.15);
        hbS.quadraticCurveTo(0.135, 0.36, 0, 0.40);
        hbS.quadraticCurveTo(-0.135, 0.36, -0.115, 0.15);
        hbS.lineTo(-0.135, -0.15);
        hbS.quadraticCurveTo(-0.145, -0.36, 0, -0.40);
        const deckG = cached('hover_deck', () => { const g2 = extrude(hbS, 0.036, 0.012, 3, 18); g2.rotateY(Math.PI / 2); return g2; });
        add(deckG, mDeck, 0, 0, 0, 0, 0, 0, hb);
        add(rbox(0.018, 0.54, 0.055, 0.008, 2), mCore, -0.028, 0, 0, 0, 0, 0, hb);
        for (const y of [-0.23, 0.23]) {
          add(new THREE.TorusGeometry(0.078, 0.016, 10, 22), glow(col, 2.4), -0.035, y, 0, 0, Math.PI / 2, 0, hb);
        }
        break;
      }

      case 'banner': {
        const mPole = std('#78350f', { rough: 0.68 });
        const mGold = std(c2 || '#fbbf24', { metal: 0.88, rough: 0.2 });
        const mCloth = std(col, { rough: 0.8 });
        addBackHarness(g, mPole, mGold, add, { sternum: true, waist: true });
        // Dorsal pole socket
        add(cyl(0.034, 0.034, 0.32, 12), mGold, -0.235, 1.22, 0);
        add(cyl(0.02, 0.02, 1.42, 12), mPole, -0.235, 1.58, 0);
        add(cyl(0.015, 0.015, 0.48, 12), mGold, -0.235, 2.04, 0, Math.PI / 2);
        for (const s of [-1, 1]) add(ball(0.028, 10, 8), mGold, -0.235, 2.04, s * 0.245);
        add(new THREE.ConeGeometry(0.044, 0.16, 6), mGold, -0.235, 2.35, 0);
        // Billowing swallowtail guild standard (userData.cape = true)
        const flag = new THREE.Group();
        flag.position.set(-0.235, 2.04, 0);
        flag.userData.cape = true;
        g.add(flag);
        const fRows = [];
        for (let r = 0; r <= 6; r++) {
          const t = r / 6;
          const row = [];
          for (let j = 0; j <= 8; j++) {
            const u = (j / 8) * 2 - 1;
            const notch = t > 0.7 ? (1 - Math.abs(u)) * 0.12 * ((t - 0.7) / 0.3) : 0;
            const wave = Math.sin(t * Math.PI * 1.5 + u) * 0.022 * t;
            row.push([-0.015 + wave, -t * 0.64 + notch, u * 0.20]);
          }
          fRows.push(row);
        }
        add(loftSheet(fRows, 0.014), mCloth, 0, 0, 0, 0, 0, 0, flag);
        add(new THREE.OctahedronGeometry(0.088), mGold, -0.03, -0.25, 0, 0, 0, 0, flag).scale.set(0.24, 1.2, 0.9);
        break;
      }

      case 'butterfly': {
        const mW = std(col, { rough: 0.38, opacity: 0.88, emissive: col, ei: 0.24 });
        const mSpot = glow(c2 || '#ffffff', 1.6);
        const mBody = std(c2 || '#451a03', { rough: 0.6 });
        addBackHarness(g, mBody, mSpot, add, { sternum: true });
        // Sculpted thorax/abdomen dorsal mount
        add(lathe([[0.001, -0.20], [0.032, -0.12], [0.038, 0.0], [0.044, 0.10], [0.028, 0.18], [0.001, 0.20]], 16), mBody, -0.215, 1.32, 0);
        // Extruded swallowtail forewing & hindwing silhouettes
        const foreS = new THREE.Shape();
        foreS.moveTo(0, 0);
        foreS.bezierCurveTo(0.18, 0.32, 0.50, 0.40, 0.56, 0.18);
        foreS.bezierCurveTo(0.58, 0.02, 0.34, -0.08, 0, -0.06);
        foreS.closePath();
        const hindS = new THREE.Shape();
        hindS.moveTo(0, -0.04);
        hindS.bezierCurveTo(0.28, -0.06, 0.42, -0.22, 0.32, -0.36);
        hindS.bezierCurveTo(0.22, -0.44, 0.06, -0.30, 0, -0.14);
        hindS.closePath();
        const foreG = cached('bfly_fore', () => { const g2 = extrude(foreS, 0.012, 0.004, 2, 18); g2.rotateY(Math.PI / 2); return g2; });
        const hindG = cached('bfly_hind', () => { const g2 = extrude(hindS, 0.012, 0.004, 2, 18); g2.rotateY(Math.PI / 2); return g2; });
        for (const s of [-1, 1]) {
          const w = new THREE.Group();
          w.position.set(-0.225, 1.35, s * 0.045);
          w.userData.wing = s;
          g.add(w);
          const f = add(foreG, mW, 0, 0, 0, 0, 0, 0, w);
          const h = add(hindG, mW, 0, 0, 0, 0, 0, 0, w);
          if (s < 0) { f.scale.z = -1; h.scale.z = -1; }
          const sp1 = add(ball(0.052, 12, 10), mSpot, -0.018, 0.16, s * 0.34, 0, 0, 0, w);
          sp1.scale.set(0.22, 1, 1);
          const sp2 = add(ball(0.036, 10, 8), mSpot, -0.018, -0.20, s * 0.22, 0, 0, 0, w);
          sp2.scale.set(0.22, 1, 1);
        }
        break;
      }
    }
    return g;
  }

  // =========================================================================
  // 5. AURAS (all 4 kinds — runic rings, faceted shards, volumetric pillars, lotus petals)
  // =========================================================================
  const AURA_OUTER = cached('aura_outer', () => new THREE.TorusGeometry(0.64, 0.024, 10, 56));
  const AURA_INNER = cached('aura_inner', () => new THREE.TorusGeometry(0.47, 0.014, 8, 48));
  const AURA_CRYSTAL = cached('aura_crystal', () =>
    lathe([[0.001, 0.145], [0.058, 0.04], [0.068, -0.015], [0.042, -0.085], [0.001, -0.145]], 6)
  );
  const AURA_PETAL = cached('aura_petal', () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.bezierCurveTo(0.075, 0.05, 0.085, 0.17, 0, 0.26);
    s.bezierCurveTo(-0.085, 0.17, -0.075, 0.05, 0, 0);
    return extrude(s, 0.014, 0.005, 2, 14);
  });
  const AURA_PILLAR = cached('aura_pillar', () =>
    lathe([[0.54, 0], [0.46, 0.45], [0.38, 1.1], [0.34, 1.7], [0.28, 2.15]], 28)
  );

  function makeAura(a) {
    const g = new THREE.Group();
    const col = a.col === 'rainbow' ? '#ffffff' : a.col;
    const kind = a.kind || 'ring';
    const m = glow(col, 2.3);
    const meshes = [];
    const add = (geo, mat, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(geo, mat);
      o.position.set(x, y, z);
      o.castShadow = false;
      g.add(o);
      meshes.push(o);
      return o;
    };

    if (kind === 'orbit') {
      const base = add(AURA_OUTER, m, 0, 0.02, 0); base.rotation.x = Math.PI / 2;
      const inn = add(AURA_INNER, m, 0, 0.04, 0); inn.rotation.x = Math.PI / 2;
      for (let i = 0; i < 4; i++) {
        const o = add(AURA_CRYSTAL, m, 0.48, 0.35 + i * 0.28, 0);
        o.userData.orb = i;
      }
    } else if (kind === 'pillar') {
      const pMat = std(col, { emissive: col, ei: 1.4, opacity: 0.22, rough: 0.25 });
      const p = add(AURA_PILLAR, pMat, 0, 0.0, 0);
      p.userData.pillar = 1;
      const base = add(AURA_OUTER, m, 0, 0.02, 0); base.rotation.x = Math.PI / 2;
      for (let i = 0; i < 3; i++) {
        const r = add(AURA_INNER, m, 0, 0.1, 0);
        r.rotation.x = Math.PI / 2;
        r.userData.rise = i;
      }
    } else if (kind === 'bloom') {
      const core = add(AURA_INNER, m, 0, 0.02, 0); core.rotation.x = Math.PI / 2;
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const o = add(AURA_PETAL, m, Math.cos(ang) * 0.48, 0.04, Math.sin(ang) * 0.48);
        o.rotation.set(0.28, -ang + Math.PI / 2, 0);
        o.userData.petal = i;
      }
    } else {
      const r1 = add(AURA_OUTER, m, 0, 0.02, 0); r1.rotation.x = Math.PI / 2;
      const r2 = add(AURA_INNER, m, 0, 0.045, 0); r2.rotation.x = Math.PI / 2;
      // 6 faceted runic diamonds around the ring
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const d = add(new THREE.OctahedronGeometry(0.036), m, Math.cos(ang) * 0.56, 0.05, Math.sin(ang) * 0.56);
        d.scale.set(0.7, 1.3, 0.7);
      }
    }
    g.userData.auraMeshes = meshes;
    return g;
  }

  // =========================================================================
  // 6. OUTFIT DETAILS (dressTop, dressLeg, dressShoe — zero z-fighting)
  // =========================================================================
  function dressTop(upper, top, mTop, mTop2, put) {
    switch (top.style) {
      case 'jacket': {
        // Under-shirt panel + tailored open jacket lapels + collar
        put(upper, rbox(0.024, 0.48, 0.145, 0.006, 2), mTop2, 0.168, AV.torso, 0);
        for (const s of [-1, 1]) {
          put(upper, rbox(0.032, 0.50, 0.095, 0.01, 2), mTop, 0.184, AV.torso, s * 0.125);
          const lapel = put(upper, rbox(0.028, 0.16, 0.068, 0.008, 2), mTop2, 0.198, 1.38, s * 0.095);
          lapel.rotation.x = s * 0.22;
        }
        // Sculpted turned-up collar
        const colPts = [];
        for (let i = 0; i <= 12; i++) {
          const a = Math.PI * 0.35 + (i / 12) * Math.PI * 1.3;
          colPts.push([Math.cos(a) * 0.12, 1.495, Math.sin(a) * 0.135]);
        }
        put(upper, tubeCurve(colPts, 0.026, 18, 8), mTop, 0, 0, 0);
        break;
      }

      case 'suit': {
        const mShirt = std('#f8fafc', { rough: 0.65 });
        const mTie = std(top.col2 === '#f8fafc' ? '#dc2626' : top.col2, { rough: 0.38 });
        put(upper, rbox(0.022, 0.48, 0.14, 0.006, 2), mShirt, 0.172, AV.torso, 0);
        // Sculpted tapered silk tie + Windsor knot
        const tieS = new THREE.Shape();
        tieS.moveTo(-0.018, 0.16); tieS.lineTo(0.018, 0.16);
        tieS.lineTo(0.032, -0.14); tieS.lineTo(0, -0.19); tieS.lineTo(-0.032, -0.14);
        tieS.closePath();
        const tieG = cached('suit_tie', () => { const g2 = extrude(tieS, 0.012, 0.004, 2, 6); g2.rotateY(Math.PI / 2); return g2; });
        put(upper, tieG, mTie, 0.192, 1.21, 0);
        put(upper, new THREE.OctahedronGeometry(0.028), mTie, 0.195, 1.385, 0).scale.set(0.6, 1, 1);
        // Tailored V-lapels + pocket square
        for (const s of [-1, 1]) {
          const lp = put(upper, rbox(0.024, 0.24, 0.055, 0.006, 2), mTop, 0.19, 1.32, s * 0.095);
          lp.rotation.x = s * 0.28;
        }
        put(upper, rbox(0.018, 0.038, 0.056, 0.004, 2), mShirt, 0.194, 1.31, 0.13);
        break;
      }

      case 'hoodie': {
        // Sculpted draped hood behind neck (lofted fold)
        const hoodPts = [
          [-0.02, 1.46, -0.14],
          [-0.18, 1.49, -0.17],
          [-0.24, 1.46, 0],
          [-0.18, 1.49, 0.17],
          [-0.02, 1.46, 0.14],
        ];
        put(upper, tubeCurve(hoodPts, 0.068, 22, 12), mTop, 0, 0, 0);
        // Kangaroo front pocket
        put(upper, rbox(0.034, 0.16, 0.30, 0.016, 2), mTop, 0.184, 1.03, 0);
        // Curved drawstrings with aglets
        const mCord = std('#f8fafc', { rough: 0.78 });
        for (const s of [-1, 1]) {
          put(upper, tubeCurve([[0.15, 1.44, s * 0.055], [0.194, 1.35, s * 0.062], [0.192, 1.24, s * 0.056]], 0.0085, 12, 8), mCord, 0, 0, 0);
        }
        break;
      }

      case 'armour': {
        // Contoured sculpted breastplate & backplate
        const chestRows = [];
        for (let r = 0; r <= 4; r++) {
          const t = r / 4;
          const y = 0.98 + t * 0.44;
          const bulge = Math.sin(t * Math.PI) * 0.04;
          const row = [];
          for (let j = 0; j <= 12; j++) {
            const a = -Math.PI * 0.44 + (j / 12) * Math.PI * 0.88;
            row.push([Math.cos(a) * (0.175 + bulge), y, Math.sin(a) * (0.245 + bulge * 0.6)]);
          }
          chestRows.push(row);
        }
        put(upper, loftSheet(chestRows, 0.022), mTop, 0, 0, 0);
        // Backplate
        const backRows = chestRows.map((row) => row.map(([x, y, z]) => [-x, y, z]));
        put(upper, loftSheet(backRows, 0.022), mTop, 0, 0, 0);
        // Curved layered pauldrons
        for (const s of [-1, 1]) {
          const p = put(upper, headDome(0.145, 0.12, 0.145, Math.PI * 0.52, 18), mTop, 0, 1.39, s * 0.31);
          p.rotation.x = -s * 0.28;
          const trim = put(upper, new THREE.TorusGeometry(0.142, 0.016, 8, 22), mTop2, 0, 1.385, s * 0.31);
          trim.rotation.set(Math.PI / 2 - s * 0.28, 0, 0);
        }
        // Embossed chest crest + armored waist fauld belt
        put(upper, new THREE.OctahedronGeometry(0.058), mTop2, 0.232, 1.26, 0).scale.set(0.32, 1.1, 1);
        put(upper, rbox(0.37, 0.068, 0.52, 0.018, 2), mTop2, 0, 0.94, 0);
        break;
      }

      case 'vest': {
        // Contoured tactical plate carrier + MOLLE pouches
        put(upper, rbox(0.065, 0.43, 0.42, 0.024, 2), mTop, 0.185, AV.torso, 0);
        put(upper, rbox(0.055, 0.41, 0.40, 0.022, 2), mTop, -0.185, AV.torso, 0);
        for (const s of [-1, 1]) {
          put(upper, rbox(0.055, 0.125, 0.12, 0.016, 2), mTop2, 0.228, 1.06, s * 0.11);
          put(upper, rbox(0.048, 0.095, 0.088, 0.012, 2), mTop2, 0.215, 1.33, s * 0.115);
          // Shoulder pads
          put(upper, tubeCurve([[-0.17, 1.41, s * 0.17], [0, 1.48, s * 0.185], [0.17, 1.41, s * 0.17]], 0.028, 14, 8), mTop2, 0, 0, 0);
        }
        break;
      }

      case 'robe': {
        // Flared lathe wizard/monk tunic + ornate stole & sash
        const robeG = cached('top_robe', () =>
          lathe([[0.32, 0.68], [0.29, 0.90], [0.25, 1.15], [0.265, 1.38], [0.22, 1.48], [0.13, 1.50]], 26)
        );
        const r = put(upper, robeG, mTop, 0, 0, 0);
        r.scale.set(0.76, 1, 1.0);
        put(upper, rbox(0.39, 0.085, 0.54, 0.022, 2), mTop2, 0, 1.12, 0);
        for (const s of [-1, 1]) put(upper, rbox(0.026, 0.66, 0.092, 0.008, 2), mTop2, 0.21, 1.05, s * 0.11);
        break;
      }

      case 'poncho': {
        // Draped diamond-cut poncho capelet
        const pGeo = cached('top_poncho', () =>
          lathe([[0.39, 1.04], [0.35, 1.18], [0.29, 1.34], [0.22, 1.46], [0.12, 1.49]], 28)
        );
        const p = put(upper, pGeo, mTop, 0, 0, 0);
        p.scale.set(0.78, 1, 1.02);
        const trim = put(upper, new THREE.TorusGeometry(0.385, 0.022, 8, 28), mTop2, 0, 1.05, 0);
        trim.rotation.x = Math.PI / 2;
        trim.scale.set(0.78, 1.02, 1);
        put(upper, new THREE.TorusGeometry(0.135, 0.028, 10, 24), mTop2, 0, 1.47, 0).rotation.x = Math.PI / 2;
        break;
      }

      case 'jersey': {
        // Racing chest stripe & bold front emblem
        const band = put(upper, cyl(0.246, 0.242, 0.11, 26), mTop2, 0, 1.28, 0);
        band.scale.set(0.71, 1, 1.02);
        put(upper, rbox(0.024, 0.19, 0.22, 0.008, 2), mTop2, 0.185, 1.27, 0);
        put(upper, new THREE.TorusGeometry(0.115, 0.018, 8, 22), mTop2, 0, 1.485, 0).rotation.x = Math.PI / 2;
        break;
      }

      case 'kimono': {
        // Crossed Y-collar lapels + sculpted wide obi sash + traditional back obi bow
        for (const s of [-1, 1]) {
          const lp = put(upper, rbox(0.028, 0.44, 0.085, 0.008, 2), mTop2, 0.19, 1.27, s * 0.065);
          lp.rotation.x = s * 0.32;
        }
        const obi = put(upper, cyl(0.242, 0.238, 0.13, 26), mTop2, 0, 1.07, 0);
        obi.scale.set(0.74, 1, 1.03);
        // Sculpted obi taiko bow on back
        put(upper, rbox(0.095, 0.145, 0.22, 0.028, 3), mTop2, -0.21, 1.09, 0);
        put(upper, rbox(0.11, 0.042, 0.06, 0.01, 2), mTop, -0.215, 1.09, 0);
        break;
      }
    }
  }

  function dressLeg(lower, thigh, knee, legs, mLegs, mShoe, side, put) {
    if (!legs) return;
    switch (legs.style) {
      case 'cargo': {
        // Contoured outer cargo bellows pockets with beveled flap & button
        put(thigh, rbox(0.145, 0.135, 0.048, 0.014, 2), mLegs, 0, -0.22, side * 0.105);
        put(thigh, rbox(0.152, 0.036, 0.056, 0.008, 2), mLegs, 0, -0.155, side * 0.108);
        put(thigh, ball(0.012, 8, 6), std('#1e293b', { rough: 0.6 }), 0, -0.16, side * 0.138);
        break;
      }
      case 'joggers': {
        // Ribbed elastic ankle cuff + sleek side racing stripe
        put(knee, new THREE.TorusGeometry(0.086, 0.022, 10, 20), std('#f8fafc', { rough: 0.85 }), 0, -0.31, 0).rotation.x = Math.PI / 2;
        put(thigh, rbox(0.026, 0.34, 0.018, 0.006, 2), std('#f8fafc', { rough: 0.75 }), 0, -0.20, side * 0.098);
        put(knee, rbox(0.024, 0.28, 0.018, 0.006, 2), std('#f8fafc', { rough: 0.75 }), 0, -0.16, side * 0.088);
        break;
      }
      case 'greaves': {
        // Sculpted curved armored shin guard + articulated knee poleyn + leather straps
        const shinRows = [];
        for (let r = 0; r <= 3; r++) {
          const t = r / 3;
          const y = -0.04 - t * 0.27;
          const rad = 0.098 - t * 0.012;
          const row = [];
          for (let j = 0; j <= 10; j++) {
            const a = -Math.PI * 0.45 + (j / 10) * Math.PI * 0.9;
            row.push([Math.cos(a) * rad, y, Math.sin(a) * rad]);
          }
          shinRows.push(row);
        }
        put(knee, loftSheet(shinRows, 0.018), mShoe, 0.008, 0, 0);
        // Sculpted domed knee poleyn
        const cap = put(knee, headDome(0.098, 0.075, 0.105, Math.PI * 0.52, 16), mShoe, 0.03, -0.02, 0);
        cap.rotation.z = -Math.PI / 2;
        // Rear leather buckles
        const mStrap = std('#451a03', { rough: 0.8 });
        put(knee, new THREE.TorusGeometry(0.092, 0.012, 8, 18), mStrap, 0, -0.10, 0).rotation.x = Math.PI / 2;
        put(knee, new THREE.TorusGeometry(0.086, 0.012, 8, 18), mStrap, 0, -0.24, 0).rotation.x = Math.PI / 2;
        break;
      }
      case 'kilt': {
        // Only build once on lower (when side === -1)
        if (side < 0) {
          const mTrim = std(legs.col2 || '#dc2626', { rough: 0.82 });
          const kiltG = cached('legs_kilt', () =>
            lathe([[0.365, 0.58], [0.34, 0.68], [0.295, 0.80], [0.245, 0.90]], 24)
          );
          const k = put(lower, kiltG, mLegs, 0, 0, 0);
          k.scale.set(0.78, 1, 1.0);
          const band = put(lower, new THREE.TorusGeometry(0.352, 0.022, 8, 26), mTrim, 0, 0.61, 0);
          band.rotation.x = Math.PI / 2;
          band.scale.set(0.78, 1.0, 1);
          // Traditional leather sporran pouch in front
          put(lower, rbox(0.045, 0.13, 0.125, 0.02, 2), std('#451a03', { rough: 0.78 }), 0.265, 0.74, 0);
        }
        break;
      }
    }
  }

  function dressShoe(knee, shoes, mShoe, mSole, side, put) {
    const soleMat = shoes.style === 'lightup' ? glow(shoes.col, 2.4) : mSole;

    if (D.bodyModels && D.bodyModels.M) { /* 🧍 the shoe itself is a Blender part (bodyglb.js); only the moving extras below are added */ }
    else if (shoes.style === 'boots') {
      // Sculpted tall combat/work boot with rounded toe cap, collar cuff & lug sole
      put(knee, cyl(0.096, 0.102, 0.21, 18), mShoe, 0.0, -0.30, 0);
      put(knee, new THREE.TorusGeometry(0.098, 0.022, 10, 20), std('#1e293b', { rough: 0.72 }), 0.0, -0.20, 0).rotation.x = Math.PI / 2;
      put(knee, rbox(0.26, 0.115, 0.195, 0.046, 3), mShoe, 0.045, -0.375, 0);
      const toe = put(knee, ball(0.088, 16, 12), mShoe, 0.125, -0.382, 0);
      toe.scale.set(1.05, 0.72, 1.08);
      // Boot laces
      const mLace = std('#1e293b', { rough: 0.8 });
      for (let i = 0; i < 3; i++) {
        put(knee, capsule(0.008, 0.075), mLace, 0.092, -0.24 - i * 0.036, 0).rotation.x = Math.PI / 2;
      }
      put(knee, rbox(0.305, 0.044, 0.212, 0.014, 2), soleMat, 0.058, -0.432, 0);
    } else if (shoes.style === 'plated') {
      // Sculpted articulated armored sabaton with laminated toe plates & glowing rune
      put(knee, cyl(0.10, 0.108, 0.20, 18), mShoe, 0.0, -0.305, 0);
      put(knee, rbox(0.27, 0.12, 0.205, 0.038, 2), mShoe, 0.048, -0.375, 0);
      put(knee, new THREE.ConeGeometry(0.095, 0.14, 6), mShoe, 0.175, -0.385, 0).rotation.z = -Math.PI / 2;
      put(knee, rbox(0.024, 0.048, 0.18, 0.006, 2), glow(shoes.col, 1.8), 0.14, -0.34, 0);
      put(knee, rbox(0.305, 0.042, 0.215, 0.012, 2), soleMat, 0.06, -0.432, 0);
    } else {
      // Sleek sculpted athletic sneaker with curved tongue, toe box & crisscross laces
      put(knee, rbox(0.265, 0.125, 0.196, 0.056, 4), mShoe, 0.042, -0.372, 0);
      const toe = put(knee, ball(0.078, 16, 12), mShoe, 0.125, -0.385, 0);
      toe.scale.set(1.12, 0.78, 1.18);
      // Padded ankle collar + tongue
      put(knee, new THREE.TorusGeometry(0.088, 0.02, 10, 20), mShoe, 0.0, -0.31, 0).rotation.x = Math.PI / 2;
      const mLace = std('#f8fafc', { rough: 0.78 });
      for (let i = 0; i < 2; i++) {
        put(knee, capsule(0.009, 0.088), mLace, 0.075 + i * 0.032, -0.312 - i * 0.012, 0).rotation.x = Math.PI / 2;
      }
      put(knee, rbox(0.305, 0.042, 0.21, 0.018, 2), soleMat, 0.06, -0.432, 0);
    }

    if (shoes.style === 'winged') {
      const mWing = std(shoes.col2 || '#fbbf24', { metal: 0.82, rough: 0.2 });
      const wGeo = cached('shoe_wing', () => {
        const s = new THREE.Shape();
        s.moveTo(0, 0);
        s.quadraticCurveTo(-0.08, 0.02, -0.17, 0.12);
        s.quadraticCurveTo(-0.14, 0.03, -0.11, -0.02);
        s.quadraticCurveTo(-0.06, -0.05, 0, -0.04);
        s.closePath();
        return extrude(s, 0.012, 0.004, 2, 12);
      });
      for (const s of [-1, 1]) {
        const w = put(knee, wGeo, mWing, -0.03, -0.33, s * 0.112);
        w.userData.wing = s;
      }
    }

    if (shoes.style === 'rocket') {
      const mNoz = std('#334155', { metal: 0.82, rough: 0.24 });
      const nozG = cached('shoe_noz', () => lathe([[0.034, 0], [0.046, -0.055], [0.056, -0.09]], 16));
      const n = put(knee, nozG, mNoz, -0.055, -0.375, 0);
      n.rotation.z = -Math.PI / 2;
      const fl = put(knee, new THREE.ConeGeometry(0.052, 0.20, 12), glow('#f97316', 3.0), -0.175, -0.375, 0);
      fl.rotation.z = -Math.PI / 2;
      fl.userData.flick = side;
      const core = put(knee, new THREE.ConeGeometry(0.028, 0.12, 10), glow('#fef08a', 3.4), -0.145, -0.375, 0);
      core.rotation.z = -Math.PI / 2;
      core.userData.flick = side + 2;
    }
  }

  return { makeHat, makeFace, makeBack, makeAura, handParts, dressTop, dressLeg, dressShoe };
}
