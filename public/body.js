// High-poly sculpted character body & hairstyle module for Crazy Tycoon World.
// Pure procedural BufferGeometry lofts & parametric sculpts (48-64 radial segments),
// outward-facing normals with welded seams, cached with userData.keep = true.
// Preserves AV = { hip: 0.86, torso: 1.20, shoulder: 1.44, head: 1.74 } and +X facing.

export function createBodyKit(THREE, D = {}) {
  const AV = D.AV || { hip: 0.86, torso: 1.2, shoulder: 1.44, head: 1.74 };
  const HEAD = D.HEAD || { x: 0.2, y: 0.215, z: 0.19, n: 2.6 };

  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const smoothstep = (a, b, v) => {
    const t = clamp01((v - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const gauss = (x, mu, sig) => {
    const d = (x - mu) / sig;
    return Math.exp(-0.5 * d * d);
  };

  function markKeep(geo) {
    geo.userData.keep = true;
    return geo;
  }

  // Weld duplicate seam normals (r=0 and r=radialSegs) so circular lofts shade seamlessly.
  function weldSeamNormals(geo, nSlices, radialSegs) {
    const nr = geo.attributes.normal;
    if (!nr) return geo;
    const stride = radialSegs + 1;
    for (let s = 0; s < nSlices; s++) {
      const i0 = s * stride;
      const i1 = i0 + radialSegs;
      const nx = nr.getX(i0) + nr.getX(i1);
      const ny = nr.getY(i0) + nr.getY(i1);
      const nz = nr.getZ(i0) + nr.getZ(i1);
      const L = Math.hypot(nx, ny, nz) || 1;
      nr.setXYZ(i0, nx / L, ny / L, nz / L);
      nr.setXYZ(i1, nx / L, ny / L, nz / L);
    }
    nr.needsUpdate = true;
    return geo;
  }

  // Generic vertical loft along Y (slices ordered bottom -> top, increasing Y).
  // Angle a = 0 -> +X (front), a = PI/2 -> +Z (right), a = PI -> -X (back), a = 3PI/2 -> -Z (left).
  // Each slice: { y, cx, cz, rx, rz, mod?(a, ca, sa) -> [dx, dy, dz] or scale }
  function buildVerticalLoft(slices, radialSegs = 48, capBottom = true, capTop = true) {
    const nS = slices.length;
    const stride = radialSegs + 1;
    const pos = [];
    const uv = [];
    const idx = [];

    for (let s = 0; s < nS; s++) {
      const S = slices[s];
      const v = s / (nS - 1);
      const cx = S.cx || 0;
      const cz = S.cz || 0;
      for (let r = 0; r <= radialSegs; r++) {
        const u = r / radialSegs;
        const a = u * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        let x = cx + ca * S.rx;
        let y = S.y;
        let z = cz + sa * S.rz;
        if (S.mod) {
          const m = S.mod(a, ca, sa);
          if (typeof m === 'number') {
            x = cx + ca * S.rx * m;
            z = cz + sa * S.rz * m;
          } else if (m) {
            x += m[0];
            y += m[1];
            z += m[2];
          }
        }
        pos.push(x, y, z);
        uv.push(u, v);
      }
    }

    // Outward winding for increasing Y: (c - a) = +Y, (b - a) = +da -> (+Y) x (+da) = +outward
    for (let s = 0; s < nS - 1; s++) {
      for (let r = 0; r < radialSegs; r++) {
        const a = s * stride + r;
        const b = a + 1;
        const c = (s + 1) * stride + r;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }

    if (capBottom) {
      const S0 = slices[0];
      const ci = pos.length / 3;
      pos.push(S0.cx || 0, S0.y, S0.cz || 0);
      uv.push(0.5, 0);
      for (let r = 0; r < radialSegs; r++) idx.push(ci, r, r + 1);
    }
    if (capTop) {
      const Sn = slices[nS - 1];
      const ci = pos.length / 3;
      const base = (nS - 1) * stride;
      pos.push(Sn.cx || 0, Sn.y, Sn.cz || 0);
      uv.push(0.5, 1);
      for (let r = 0; r < radialSegs; r++) idx.push(ci, base + r + 1, base + r);
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    weldSeamNormals(g, nS, radialSegs);
    return markKeep(g);
  }

  // Smooth Catmull-Rom swept strand/ribbon/tube with built-in closed tapered ends.
  function buildSweptStrand(pts, radProfile, opts = {}) {
    const tubularSegs = opts.tSegs || 22;
    const radialSegs = opts.rSegs || 12;
    const flatX = opts.flatX || 1.0;
    const flatY = opts.flatY || 1.0;
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.45);
    const frames = curve.computeFrenetFrames(tubularSegs, false);
    const pos = [];
    const uv = [];
    const idx = [];
    const tmp = new THREE.Vector3();

    for (let i = 0; i <= tubularSegs; i++) {
      const t = i / tubularSegs;
      const P = curve.getPointAt(t);
      const N = frames.normals[i];
      const B = frames.binormals[i];
      let R = typeof radProfile === 'function' ? radProfile(t) : radProfile;
      // Smooth closed cap taper on ends if requested
      if (opts.closeStart && i === 0) R = 0.0004;
      if (opts.closeEnd && i === tubularSegs) R = 0.0004;
      for (let j = 0; j <= radialSegs; j++) {
        const u = j / radialSegs;
        const a = u * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        tmp.copy(P)
          .addScaledVector(N, ca * R * flatX)
          .addScaledVector(B, sa * R * flatY);
        pos.push(tmp.x, tmp.y, tmp.z);
        uv.push(u, t);
      }
    }

    const stride = radialSegs + 1;
    // Check Frenet frame orientation: T x N = B -> along T (i->i+1), a increases from N toward B -> (b-a) is +B, (c-a) is +T -> (b-a) x (c-a) = B x T = N (outward)
    for (let i = 0; i < tubularSegs; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = i * stride + j;
        const b = a + 1;
        const c = (i + 1) * stride + j;
        const d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    weldSeamNormals(g, tubularSegs + 1, radialSegs);
    return markKeep(g);
  }

  // =========================================================================
  // 1. HEAD_GEO: High-poly sculpted stylized head (64 x 48 = 6,144 tris)
  // =========================================================================
  function headSurfaceOffset(ux, uy, uz) {
    // Superellipsoid base matching HEAD = { x: 0.2, y: 0.215, z: 0.19, n: 2.6 }
    let mx = 1.0;
    let my = 1.0;
    let mz = 1.0;
    let dx = 0;
    let dy = 0;

    // Gentle cranial fullness on upper back occiput
    const occiput = smoothstep(-0.1, -0.75, ux) * gauss(uy, 0.28, 0.42);
    mx += occiput * 0.035;

    // Subtle brow ridge arch above eyes (keeps eye area flush for EYE_GEO)
    const front = smoothstep(0.25, 0.78, ux);
    const brow = front * gauss(uy, 0.52, 0.14) * (0.75 + 0.25 * Math.cos(uz * 3.8));
    dx += brow * 0.0055;

    // Gentle orbital softness at eyes
    const eyeSoft = front * gauss(uy, 0.21, 0.14) * gauss(Math.abs(uz), 0.43, 0.18);
    dx -= eyeSoft * 0.003;

    // Subtle cheek / zygomatic fullness
    const cheek = smoothstep(0.05, 0.68, ux) * gauss(uy, -0.06, 0.22) * gauss(Math.abs(uz), 0.62, 0.24);
    mz += cheek * 0.032;
    dx += cheek * 0.004;

    // Tapered athletic jawline & softly rounded chin (uy < -0.20)
    const lowerFace = smoothstep(-0.18, -0.88, uy);
    mz -= lowerFace * 0.145;
    // Slight forward chin definition while keeping mouth plane flush
    const chin = smoothstep(0.15, 0.8, ux) * smoothstep(-0.55, -0.92, uy) * gauss(uz, 0, 0.36);
    dx += chin * 0.008;
    // Clean under-jaw tuck at the back-bottom
    const underBack = smoothstep(-0.1, -0.7, ux) * smoothstep(-0.35, -0.88, uy);
    mx -= underBack * 0.11;
    dy += underBack * 0.012;

    return { mx, my, mz, dx, dy };
  }

  function buildSculptedHead(ws = 64, hs = 48, extraScale = null) {
    const g = new THREE.SphereGeometry(1, ws, hs);
    const p = g.attributes.position;
    const n = HEAD.n;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const k = Math.pow(Math.abs(x) ** n + Math.abs(y) ** n + Math.abs(z) ** n, 1 / n) || 1;
      const ux = x / k;
      const uy = y / k;
      const uz = z / k;
      const s = headSurfaceOffset(ux, uy, uz);
      const m = extraScale ? extraScale(ux, uy, uz) : 1.0;
      p.setXYZ(
        i,
        (ux * HEAD.x * s.mx + s.dx) * m,
        (uy * HEAD.y * s.my + s.dy) * m,
        (uz * HEAD.z * s.mz) * m
      );
    }
    g.computeVertexNormals();
    weldSeamNormals(g, hs + 1, ws);
    return markKeep(g);
  }

  const HEAD_GEO = buildSculptedHead(64, 48);

  // =========================================================================
  // 2. NECK_GEO: Smooth anatomical neck with SCM & trapezius flare (36 x 16)
  // =========================================================================
  const NECK_GEO = (() => {
    const slices = [];
    const nV = 16;
    for (let i = 0; i <= nV; i++) {
      const t = i / nV; // 0 bottom (y=-0.085) -> 1 top (y=+0.095)
      const y = -0.085 + t * 0.18;
      // Flare at bottom into trapezius/clavicle, slim athletic mid-neck, gentle flare into skull
      const baseFlare = Math.pow(1 - smoothstep(0, 0.42, t), 1.8);
      const topFlare = Math.pow(smoothstep(0.68, 1.0, t), 1.6);
      const rx = 0.064 + baseFlare * 0.026 + topFlare * 0.011;
      const rz = 0.067 + baseFlare * 0.044 + topFlare * 0.010;
      const cx = -0.006 + t * 0.008;
      slices.push({
        y,
        cx,
        cz: 0,
        rx,
        rz,
        mod: (_a, ca, sa) => {
          // Subtle sternocleidomastoid V-contour on front-sides & nape curve on back
          const scm = smoothstep(-0.1, 0.7, ca) * gauss(Math.abs(sa), 0.58, 0.25) * (1 - t * 0.5);
          const trap = smoothstep(-0.2, -0.85, ca) * baseFlare;
          const scale = 1 + scm * 0.045 + trap * 0.09;
          return scale;
        },
      });
    }
    return buildVerticalLoft(slices, 36, true, true);
  })();

  // =========================================================================
  // 3. EAR_GEO: Sculpted anatomical ear (helix rim, concha hollow, lobe)
  // =========================================================================
  const EAR_GEO = (() => {
    // Oriented for +Z side (mounts at x=-0.02, y=0.008, z=+0.192; mirror scale.z=-1 for -Z)
    const uSegs = 22;
    const vSegs = 14;
    const g = new THREE.SphereGeometry(1, uSegs, vSegs);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const ux = p.getX(i); // front-back (-X back, +X front)
      const uy = p.getY(i); // up-down
      const uz = p.getZ(i); // depth (+Z outward from head, -Z into head)

      // Elongated anatomical ear silhouette: wider at top, gently tapered lobe at bottom
      const lobeTaper = 1.0 - smoothstep(0.1, -0.95, uy) * 0.28;
      // Backward sweep at top of helix
      const backSweep = smoothstep(-0.2, 0.85, uy) * -0.009;
      let x = ux * 0.036 * lobeTaper + backSweep;
      let y = uy * 0.058;
      let z = uz * 0.017;

      // Sculpt outer helix rim & recessed inner concha bowl on the outward (+Z) face
      if (uz > 0) {
        const radial = Math.hypot(ux, uy);
        // Raised outer helix ridge near the perimeter (back & top)
        const helix = gauss(radial, 0.82, 0.16) * smoothstep(0.65, -0.4, ux) * smoothstep(-0.65, 0.2, uy);
        // Recessed concha cavity in the middle-front
        const concha = gauss(ux - 0.12, 0, 0.36) * gauss(uy + 0.05, 0, 0.42);
        // Soft tragus bump at the front edge
        const tragus = gauss(ux - 0.62, 0, 0.22) * gauss(uy + 0.18, 0, 0.24);
        z += (helix * 0.0065 - concha * 0.0085 + tragus * 0.004) * uz;
      }
      // Slight outward flare toward the back of the ear (natural pinna angle)
      z += smoothstep(0.4, -0.85, ux) * 0.009;

      p.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    weldSeamNormals(g, vSegs + 1, uSegs);
    return markKeep(g);
  })();

  // =========================================================================
  // 4. NOSE_GEO: Sculpted anatomical nose bridge, tip & subtle nostrils
  // =========================================================================
  const NOSE_GEO = (() => {
    const slices = [];
    const nV = 14;
    for (let i = 0; i <= nV; i++) {
      const t = i / nV; // 0 bottom (under tip) -> 1 top (glabella/bridge)
      const y = -0.022 + t * 0.054;
      // Nose projects furthest forward near t = 0.28 (nasal tip), tapers smoothly back at bridge & base
      const tipBulge = gauss(t, 0.28, 0.22);
      const bridge = smoothstep(0.25, 0.95, t);
      const baseTuck = smoothstep(0.26, 0.0, t);
      const endCap = Math.sin(Math.max(0.03, Math.min(0.97, t)) * Math.PI);

      const rx = (0.006 + tipBulge * 0.017 + (1 - bridge) * 0.004) * Math.pow(endCap, 0.35);
      const rz = (0.008 + gauss(t, 0.22, 0.18) * 0.014 + bridge * 0.002) * Math.pow(endCap, 0.32);
      const cx = tipBulge * 0.009 - baseTuck * 0.006 - bridge * 0.005;

      slices.push({
        y,
        cx,
        cz: 0,
        rx,
        rz,
        mod: (_a, ca, sa) => {
          // Slightly crisper nasal ridge at front (+X), soft alar wings on +-Z near bottom
          const ridge = smoothstep(0.4, 1.0, ca) * (1 - baseTuck * 0.6);
          const alar = gauss(t, 0.18, 0.11) * gauss(Math.abs(sa), 0.78, 0.24) * smoothstep(-0.3, 0.5, ca);
          return [ridge * 0.0028, 0, Math.sign(sa) * alar * 0.004];
        },
      });
    }
    return buildVerticalLoft(slices, 20, true, true);
  })();

  // =========================================================================
  // 5. TORSO_GEO: High-poly sculpted athletic torso (48 x 32 = 3,072+ tris)
  // Spans y = -0.30..+0.305 around AV.torso = 1.20
  // =========================================================================
  const TORSO_GEO = (() => {
    const slices = [];
    const nV = 32;
    for (let i = 0; i <= nV; i++) {
      const t = i / nV; // 0 bottom (waist, y=-0.30) -> 1 top (neck base, y=+0.305)
      const y = -0.30 + t * 0.605;

      // Athletic V-taper silhouette matching existing cosmetic bounds
      // Waist (t=0): rz ~ 0.195, rx ~ 0.132
      // Ribcage (t=0.45): rz ~ 0.224, rx ~ 0.152
      // Chest/Shoulders (t=0.76): rz ~ 0.254, rx ~ 0.162
      // Collar/Traps (t=0.92): rz ~ 0.185, rx ~ 0.118
      // Neck junction (t=1.0): rz ~ 0.088, rx ~ 0.072
      let rz;
      let rx;
      if (t < 0.78) {
        const u = t / 0.78;
        rz = 0.195 + 0.060 * smoothstep(0.05, 0.95, u) + 0.008 * Math.sin(u * Math.PI);
        rx = 0.132 + 0.032 * smoothstep(0.05, 0.88, u) + 0.006 * gauss(t, 0.62, 0.18);
      } else {
        const u = (t - 0.78) / 0.22;
        const cap = Math.cos(u * Math.PI * 0.48);
        rz = 0.078 + (0.255 - 0.078) * Math.pow(cap, 0.78);
        rx = 0.068 + (0.162 - 0.068) * Math.pow(cap, 0.82);
      }

      // Natural spinal S-curve: slight lumbar inward arch at lower back, proud chest above
      const cx = 0.004 * Math.sin((t - 0.2) * Math.PI * 1.15);

      slices.push({
        y,
        cx,
        cz: 0,
        rx,
        rz,
        mod: (_a, ca, sa) => {
          let dx = 0;
          let dy = 0;
          let dz = 0;

          // 1) Sculpted pectoral contours (+X front, upper chest t in 0.50..0.82)
          const front = smoothstep(0.15, 0.85, ca);
          const pecHeight = gauss(t, 0.67, 0.11);
          const pecLobe = gauss(Math.abs(sa), 0.44, 0.28);
          const sternumDip = gauss(sa, 0, 0.14) * gauss(t, 0.66, 0.13);
          dx += front * (pecHeight * pecLobe * 0.014 - sternumDip * 0.006);

          // 2) Subtle collarbone / clavicle ridge (t ~ 0.84, front-top)
          const clav = front * gauss(t, 0.84, 0.045) * gauss(Math.abs(sa), 0.48, 0.26);
          dx += clav * 0.005;
          dy += clav * 0.003;

          // 3) Subtle ribcage & oblique taper on sides
          const waistPinch = gauss(t, 0.14, 0.16) * (0.4 + 0.6 * sa * sa);
          dz -= Math.sign(sa) * waistPinch * 0.006;

          // 4) Lower back lumbar arch (-X back, t in 0.08..0.42) & upper back scapulae (t ~ 0.68)
          const back = smoothstep(-0.15, -0.85, ca);
          const lumbar = back * gauss(t, 0.24, 0.14) * gauss(sa, 0, 0.45);
          const spineGroove = back * gauss(sa, 0, 0.14) * smoothstep(0.1, 0.8, t);
          const scap = back * gauss(t, 0.70, 0.12) * gauss(Math.abs(sa), 0.42, 0.24);
          dx += lumbar * 0.011 + spineGroove * 0.005 - scap * 0.010;

          // 5) Trapezius slope into neck (t > 0.82)
          const trap = smoothstep(0.80, 0.96, t) * gauss(Math.abs(sa), 0.62, 0.28) * smoothstep(0.3, -0.6, ca);
          dy += trap * 0.009;

          // Slight boxy-athletic superellipse squaring on chest so clothes drape crisply
          const sq = (Math.abs(ca * sa) * 0.045) * smoothstep(0.95, 0.25, t);
          dx += ca * sq * rx;
          dz += sa * sq * rz;

          return [dx, dy, dz];
        },
      });
    }
    return buildVerticalLoft(slices, 48, true, true);
  })();

  // =========================================================================
  // 6. HIPS_GEO: High-poly anatomical pelvis/hips (48 x 24 = 2,304+ tris)
  // Centered at AV.hip = 0.86, spans y = -0.135..+0.130
  // =========================================================================
  const HIPS_GEO = (() => {
    const slices = [];
    const nV = 24;
    for (let i = 0; i <= nV; i++) {
      const t = i / nV; // 0 bottom (-0.135) -> 1 top (+0.130)
      const y = -0.135 + t * 0.265;

      // Smooth rounded bottom into thighs, full anatomical pelvis mid, clean waist join at top
      const botRound = smoothstep(0.0, 0.26, t);
      const topTaper = smoothstep(0.65, 1.0, t);
      const rx = 0.065 + 0.091 * Math.pow(botRound, 0.55) - topTaper * 0.019;
      const rz = 0.105 + 0.112 * Math.pow(botRound, 0.52) - topTaper * 0.018;

      slices.push({
        y,
        cx: 0,
        cz: 0,
        rx,
        rz,
        mod: (_a, ca, sa) => {
          let dx = 0;
          let dz = 0;
          // Subtle gluteal fullness on -X back (t in 0.18..0.68)
          const back = smoothstep(-0.15, -0.85, ca);
          const glute = back * gauss(t, 0.40, 0.20) * gauss(Math.abs(sa), 0.42, 0.30);
          dx -= glute * 0.013;
          // Gentle iliac crest width at sides (t ~ 0.62)
          const hipBone = gauss(t, 0.58, 0.22) * Math.pow(Math.abs(sa), 1.6);
          dz += Math.sign(sa) * hipBone * 0.005;
          // Slight superellipse fullness so pants sit smoothly
          const sq = Math.abs(ca * sa) * 0.04 * botRound;
          dx += ca * sq * rx;
          dz += sa * sq * rz;
          return [dx, 0, dz];
        },
      });
    }
    return buildVerticalLoft(slices, 48, true, true);
  })();

  // =========================================================================
  // 7. LIMB_GEOS: High-poly sculpted limbs (36 x 20 = 1,440+ tris each)
  // =========================================================================
  function buildSculptedLimb(len, profileFn, radialSegs = 36, vSegs = 20) {
    const slices = [];
    const half = len * 0.5;
    for (let i = 0; i <= vSegs; i++) {
      const t = i / vSegs; // 0 bottom -> 1 top
      const y = -half + t * len;
      // Smooth rounded hemispherical end-caps over first/last 2 slices
      let cap = 1.0;
      if (t < 0.12) cap = Math.sin((t / 0.12) * Math.PI * 0.5);
      else if (t > 0.88) cap = Math.sin(((1 - t) / 0.12) * Math.PI * 0.5);
      cap = Math.max(0.04, cap);

      const prof = profileFn(t);
      slices.push({
        y,
        cx: prof.cx || 0,
        cz: prof.cz || 0,
        rx: prof.rx * cap,
        rz: prof.rz * cap,
        mod: prof.mod
          ? (a, ca, sa) => {
              const m = prof.mod(a, ca, sa);
              if (typeof m === 'number') return m;
              return [m[0] * cap, m[1] * cap, m[2] * cap];
            }
          : null,
      });
    }
    return buildVerticalLoft(slices, radialSegs, true, true);
  }

  const LIMB_GEOS = {
    // Upper arm: deltoid cap -> bicep/tricep -> elbow (length 0.34)
    upperArm: buildSculptedLimb(0.34, (t) => {
      const delt = gauss(t, 0.82, 0.16);
      const bicep = gauss(t, 0.48, 0.20);
      const base = 0.070 + t * 0.012 + delt * 0.012 + bicep * 0.005;
      return {
        rx: base * 1.03,
        rz: base * 0.96,
        mod: (_a, ca, _sa) => {
          // Subtle bicep fullness (+X) and tricep fullness (-X)
          const b = smoothstep(0.1, 0.9, ca) * gauss(t, 0.48, 0.18) * 0.0055;
          const tr = smoothstep(-0.1, -0.9, ca) * gauss(t, 0.58, 0.18) * 0.0045;
          return [b - tr, 0, 0];
        },
      };
    }, 36, 20),

    // Forearm: brachioradialis fullness near elbow -> tapered oval wrist (length 0.32)
    forearm: buildSculptedLimb(0.32, (t) => {
      const upperSwell = gauss(t, 0.74, 0.22);
      const rx = 0.056 + t * 0.016 + upperSwell * 0.006;
      const rz = 0.049 + t * 0.022 + upperSwell * 0.005;
      return {
        rx,
        rz,
        mod: (_a, ca, _sa) => {
          const ridge = smoothstep(0.2, 0.9, ca) * gauss(t, 0.68, 0.20) * 0.004;
          return [ridge, 0, 0];
        },
      };
    }, 36, 20),

    // Thigh: sculpted quad/hamstring taper from hip to knee (length 0.44)
    thigh: buildSculptedLimb(0.44, (t) => {
      const quad = gauss(t, 0.56, 0.24);
      const hipFull = smoothstep(0.45, 0.92, t);
      const rx = 0.084 + hipFull * 0.020 + quad * 0.007;
      const rz = 0.082 + hipFull * 0.018 + quad * 0.004;
      return {
        rx,
        rz,
        mod: (_a, ca, _sa) => {
          const q = smoothstep(0.1, 0.9, ca) * gauss(t, 0.54, 0.22) * 0.008;
          const h = smoothstep(-0.1, -0.9, ca) * gauss(t, 0.64, 0.20) * 0.006;
          return [q - h, 0, 0];
        },
      };
    }, 36, 20),

    // Shin: athletic knee -> sculpted gastrocnemius calf -> tapered ankle (length 0.38)
    shin: buildSculptedLimb(0.38, (t) => {
      const calf = gauss(t, 0.62, 0.18);
      const knee = smoothstep(0.75, 0.96, t);
      const rx = 0.068 + knee * 0.018 + calf * 0.013;
      const rz = 0.066 + knee * 0.018 + calf * 0.008;
      return {
        rx,
        rz,
        mod: (_a, ca, _sa) => {
          // Calf swell primarily on the back (-X); crisp shinbone line on front (+X)
          const calfBack = smoothstep(-0.1, -0.9, ca) * gauss(t, 0.60, 0.17) * 0.011;
          const patella = smoothstep(0.3, 1.0, ca) * gauss(t, 0.88, 0.08) * 0.005;
          return [patella - calfBack, 0, 0];
        },
      };
    }, 36, 20),

    // Sculpted deltoid shoulder cap for seamless arm-to-torso blending
    shoulderCap: buildSculptedLimb(0.165, (t) => {
      const r = 0.084 * (0.94 + 0.08 * Math.sin(t * Math.PI));
      return { rx: r * 1.02, rz: r * 0.98 };
    }, 28, 14),
  };

  // =========================================================================
  // 8. BELT_GEO & BUCKLE_GEO: Contoured waist belt hugging HIPS_GEO cleanly
  // =========================================================================
  const BELT_GEO = (() => {
    const slices = [];
    const nV = 8;
    const h = 0.056;
    for (let i = 0; i <= nV; i++) {
      const t = i / nV;
      const y = -h * 0.5 + t * h;
      // Crisp beveled top/bottom edge profile
      const bevel = Math.min(1, Math.sin(t * Math.PI) * 3.2);
      const thick = 0.009 + 0.004 * bevel;
      const rx = 0.140 + thick;
      const rz = 0.203 + thick;
      slices.push({
        y,
        cx: 0,
        cz: 0,
        rx,
        rz,
        mod: (_a, ca, sa) => {
          const sq = Math.abs(ca * sa) * 0.04;
          return [ca * sq * rx, 0, sa * sq * rz];
        },
      });
    }
    return buildVerticalLoft(slices, 48, true, true);
  })();

  const BUCKLE_GEO = (() => {
    // Sleek beveled metallic buckle plate (curved slightly to hug the front of the belt)
    const slices = [];
    const nV = 6;
    const h = 0.068;
    for (let i = 0; i <= nV; i++) {
      const t = i / nV;
      const y = -h * 0.5 + t * h;
      const bev = Math.min(1, Math.sin(t * Math.PI) * 3.5);
      slices.push({
        y,
        cx: 0,
        cz: 0,
        rx: 0.014 + bev * 0.005,
        rz: 0.036 + bev * 0.005,
        mod: (_a, ca, sa) => {
          // Slight superellipse squaring for a crisp rectangular buckle silhouette
          const sq = Math.abs(ca * sa) * 0.18;
          return [ca * sq * 0.018, 0, sa * sq * 0.038];
        },
      });
    }
    return buildVerticalLoft(slices, 24, true, true);
  })();

  // =========================================================================
  // 9. buildHair(headGroup, hs, hm, std): High-poly sculpted hairstyles 0..11
  // =========================================================================
  const _hairGeoCache = new Map();
  const cachedGeo = (key, fn) => {
    let g = _hairGeoCache.get(key);
    if (!g) {
      g = markKeep(fn());
      _hairGeoCache.set(key, g);
    }
    return g;
  };

  function hairShellGeo(key, front, side, back, puff, waveAmp = 0.012, waveFreq = 16) {
    return cachedGeo(`shell_${key}`, () =>
      buildSculptedHead(64, 44, (ux, uy, uz) => {
        const hl = ux >= 0 ? side + (front - side) * ux : side + (side - back) * ux;
        const t = clamp01((uy - hl) / 0.095 + 0.5);
        const mask = t * t * (3 - 2 * t);
        const ang = Math.atan2(uz, ux);
        const strandRelief = waveAmp * Math.sin(ang * waveFreq + uy * 5.0) * smoothstep(0.15, 0.65, mask) * smoothstep(0.95, 0.35, uy);
        return 0.96 + (puff - 0.96 + strandRelief) * mask;
      })
    );
  }

  function addHairMesh(headGroup, geo, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    headGroup.add(m);
    return m;
  }

  function buildHair(headGroup, hs, hm, std) {
    const style = hs | 0;
    if (style === 7) return; // Bald

    const V = (x, y, z) => new THREE.Vector3(x, y, z);

    // Style 0: Buzz — tight high-poly fade shell
    if (style === 0) {
      addHairMesh(headGroup, hairShellGeo('buzz', 0.68, 0.36, -0.12, 1.032, 0.004, 24), hm);
      return;
    }

    // Style 1: Short — sculpted layered cap + smooth swept side-parted fringe locks
    if (style === 1) {
      addHairMesh(headGroup, hairShellGeo('short', 0.60, 0.16, -0.58, 1.088, 0.014, 18), hm);
      for (let i = 0; i < 6; i++) {
        const k = `short_bang_${i}`;
        const g = cachedGeo(k, () => {
          const z0 = -0.10 + i * 0.042;
          const z1 = z0 + 0.055;
          return buildSweptStrand(
            [
              V(0.05, 0.215, z0 * 0.7),
              V(0.165, 0.188, z0 * 0.88 + 0.015),
              V(0.215, 0.132, z1 * 0.95),
              V(0.205, 0.095, z1 + 0.018),
            ],
            (t) => 0.026 * Math.sin(Math.pow(t, 0.65) * Math.PI) + 0.003,
            { tSegs: 16, rSegs: 12, flatX: 0.72, flatY: 1.25, closeStart: true, closeEnd: true }
          );
        });
        addHairMesh(headGroup, g, hm);
      }
      return;
    }

    // Style 2: Spiky — sculpted base + 11 dynamic curved swept spikes
    if (style === 2) {
      addHairMesh(headGroup, hairShellGeo('spiky', 0.62, 0.18, -0.58, 1.082, 0.015, 16), hm);
      const spikes = [
        // [bx, by, bz, tx, ty, tz, r]
        [ 0.11, 0.19,  0.00,  0.22, 0.34,  0.00, 0.048],
        [ 0.08, 0.19,  0.09,  0.16, 0.33,  0.15, 0.044],
        [ 0.08, 0.19, -0.09,  0.16, 0.33, -0.15, 0.044],
        [ 0.00, 0.21,  0.00,  0.03, 0.39,  0.00, 0.054],
        [-0.02, 0.20,  0.11, -0.04, 0.35,  0.20, 0.044],
        [-0.02, 0.20, -0.11, -0.04, 0.35, -0.20, 0.044],
        [-0.10, 0.19,  0.00, -0.18, 0.36,  0.00, 0.050],
        [-0.10, 0.17,  0.10, -0.19, 0.31,  0.18, 0.042],
        [-0.10, 0.17, -0.10, -0.19, 0.31, -0.18, 0.042],
        [-0.16, 0.12,  0.05, -0.28, 0.23,  0.09, 0.038],
        [-0.16, 0.12, -0.05, -0.28, 0.23, -0.09, 0.038],
      ];
      spikes.forEach(([bx, by, bz, tx, ty, tz, rad], idx) => {
        const g = cachedGeo(`spike_${idx}`, () => {
          const mx = (bx + tx) * 0.5 + 0.015;
          const my = (by + ty) * 0.5 + 0.025;
          const mz = (bz + tz) * 0.5;
          return buildSweptStrand(
            [V(bx, by - 0.03, bz), V(bx, by, bz), V(mx, my, mz), V(tx, ty, tz)],
            (t) => rad * Math.pow(1 - t, 0.85) * smoothstep(0, 0.14, t),
            { tSegs: 16, rSegs: 12, flatX: 1.0, flatY: 0.78, closeStart: true, closeEnd: true }
          );
        });
        addHairMesh(headGroup, g, hm);
      });
      return;
    }

    // Style 3: Long — sculpted crown + lush flowing swept back & face-framing ribbons
    if (style === 3) {
      addHairMesh(headGroup, hairShellGeo('long', 0.58, 0.12, -0.68, 1.095, 0.016, 20), hm);
      // Flowing back curtain of 9 overlapping curved strands
      for (let i = 0; i < 9; i++) {
        const g = cachedGeo(`long_back_${i}`, () => {
          const frac = (i / 8) * 2 - 1; // -1..+1
          const ang = Math.PI + frac * 1.18;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          const r0 = 0.175;
          const r1 = 0.215;
          const r2 = 0.232;
          return buildSweptStrand(
            [
              V(ca * r0, 0.17, sa * r0),
              V(ca * r1, 0.04, sa * r1),
              V(ca * r2 - 0.015, -0.14, sa * (r2 + 0.012)),
              V(ca * r2 - 0.03, -0.34, sa * (r2 + 0.015)),
            ],
            (t) => (0.044 - t * 0.014) * smoothstep(0, 0.12, t) * smoothstep(1.0, 0.86, t) + 0.004,
            { tSegs: 20, rSegs: 12, flatX: 0.58, flatY: 1.35, closeStart: true, closeEnd: true }
          );
        });
        addHairMesh(headGroup, g, hm);
      }
      // Face-framing side locks on +-Z
      for (const s of [-1, 1]) {
        const g = cachedGeo(`long_side_${s}`, () =>
          buildSweptStrand(
            [
              V(0.06, 0.19, s * 0.145),
              V(0.09, 0.07, s * 0.205),
              V(0.06, -0.09, s * 0.212),
              V(0.03, -0.25, s * 0.190),
            ],
            (t) => 0.036 * Math.sin(Math.pow(t, 0.65) * Math.PI) + 0.004,
            { tSegs: 18, rSegs: 12, flatX: 1.25, flatY: 0.62, closeStart: true, closeEnd: true }
          )
        );
        addHairMesh(headGroup, g, hm);
      }
      return;
    }

    // Style 4: Bun — sleek pulled-back shell + sculpted coiled chignon bun + hair tie
    if (style === 4) {
      addHairMesh(headGroup, hairShellGeo('bun', 0.64, 0.22, -0.62, 1.072, 0.010, 22), hm);
      const bunGeo = cachedGeo('bun_coil', () => {
        const slices = [];
        const nV = 20;
        for (let i = 0; i <= nV; i++) {
          const t = i / nV;
          const y = -0.088 + t * 0.176;
          const profile = Math.sin(Math.max(0.03, Math.min(0.97, t)) * Math.PI);
          const r = 0.098 * Math.pow(profile, 0.68);
          slices.push({
            y,
            cx: 0,
            cz: 0,
            rx: r * 0.92,
            rz: r * 1.06,
            mod: (a) => 1 + 0.06 * Math.sin(a * 8 + t * 10), // sculpted spiral coil ridges
          });
        }
        return buildVerticalLoft(slices, 36, true, true);
      });
      const tieGeo = cachedGeo('bun_tie', () => {
        const slices = [];
        for (let i = 0; i <= 6; i++) {
          const t = i / 6;
          const y = -0.018 + t * 0.036;
          const r = 0.056 + Math.sin(t * Math.PI) * 0.010;
          slices.push({ y, cx: 0, cz: 0, rx: r, rz: r });
        }
        return buildVerticalLoft(slices, 24, true, true);
      });
      const mTie = std ? std('#1e293b', { rough: 0.55 }) : hm;
      const b = addHairMesh(headGroup, bunGeo, hm, -0.23, 0.175, 0);
      b.rotation.z = 0.45;
      const tie = addHairMesh(headGroup, tieGeo, mTie, -0.185, 0.145, 0);
      tie.rotation.z = 0.72;
      return;
    }

    // Style 5: Mohawk — sculpted swept fin of 9 overlapping curved hair blades
    if (style === 5) {
      addHairMesh(headGroup, hairShellGeo('mohawk_fade', 0.74, 0.55, 0.10, 1.018, 0.003, 24), hm);
      for (let i = 0; i < 9; i++) {
        const g = cachedGeo(`mohawk_${i}`, () => {
          const u = i / 8; // 0 front -> 1 nape
          const ang = -0.35 + u * 2.05; // angle along sagittal crest
          const sa = Math.sin(ang);
          const ca = Math.cos(ang);
          const bx = -sa * 0.18 + 0.06;
          const by = ca * 0.195;
          const h = 0.145 * (0.72 + 0.35 * Math.sin(u * Math.PI));
          const nx = -sa;
          const ny = ca;
          return buildSweptStrand(
            [
              V(bx - nx * 0.02, by - ny * 0.02, 0),
              V(bx + nx * h * 0.38, by + ny * h * 0.42, 0),
              V(bx + nx * h * 0.78 - 0.015, by + ny * h * 0.82, 0),
              V(bx + nx * h - 0.035, by + ny * h * 0.96, 0),
            ],
            (t) => 0.042 * Math.pow(1 - t, 0.72) * smoothstep(0, 0.15, t) + 0.002,
            { tSegs: 16, rSegs: 12, flatX: 1.35, flatY: 0.52, closeStart: true, closeEnd: true }
          );
        });
        addHairMesh(headGroup, g, hm);
      }
      return;
    }

    // Style 6: Curly — sculpted base + 14 spiral S-curved lofted curl locks (zero balls!)
    if (style === 6) {
      addHairMesh(headGroup, hairShellGeo('curly', 0.58, 0.14, -0.58, 1.095, 0.024, 14), hm);
      for (let i = 0; i < 14; i++) {
        const g = cachedGeo(`curl_${i}`, () => {
          const ring = i < 8 ? 0 : 1;
          const count = ring === 0 ? 8 : 6;
          const idx = ring === 0 ? i : i - 8;
          const a = (idx / count) * Math.PI * 2 + ring * 0.45;
          const rad = ring === 0 ? 0.165 : 0.095;
          const y0 = ring === 0 ? 0.16 : 0.22;
          const pts = [];
          for (let k = 0; k < 5; k++) {
            const f = k / 4;
            const twist = a + f * 2.1;
            const cr = 0.028 * Math.sin(f * Math.PI);
            pts.push(
              V(
                Math.cos(a) * (rad + f * 0.045) + Math.cos(twist) * cr,
                y0 + 0.055 * Math.sin(f * Math.PI * 0.85) - f * (ring === 0 ? 0.09 : 0.02),
                Math.sin(a) * (rad + f * 0.045) + Math.sin(twist) * cr
              )
            );
          }
          return buildSweptStrand(
            pts,
            (t) => 0.034 * Math.sin(Math.pow(t, 0.6) * Math.PI) + 0.004,
            { tSegs: 18, rSegs: 10, closeStart: true, closeEnd: true }
          );
        });
        addHairMesh(headGroup, g, hm);
      }
      return;
    }

    // Style 8: Ponytail — sleek pulled-back shell + sculpted hair tie + flowing multi-strand ponytail
    if (style === 8) {
      addHairMesh(headGroup, hairShellGeo('pony', 0.64, 0.20, -0.62, 1.074, 0.011, 22), hm);
      const tieGeo = cachedGeo('pony_tie', () => {
        const slices = [];
        for (let i = 0; i <= 6; i++) {
          const t = i / 6;
          const y = -0.02 + t * 0.04;
          const r = 0.044 + Math.sin(t * Math.PI) * 0.009;
          slices.push({ y, cx: 0, cz: 0, rx: r, rz: r });
        }
        return buildVerticalLoft(slices, 24, true, true);
      });
      const mTie = std ? std('#111827', { rough: 0.55 }) : hm;
      const tie = addHairMesh(headGroup, tieGeo, mTie, -0.205, 0.095, 0);
      tie.rotation.z = 1.15;

      // 5 graceful sweeping strands forming a lush natural ponytail
      const offsets = [
        [0, 0, 1.0],
        [0, 0.024, 0.78],
        [0, -0.024, 0.78],
        [0.018, 0.014, 0.72],
        [0.018, -0.014, 0.72],
      ];
      offsets.forEach(([dy, dz, sc], idx) => {
        const g = cachedGeo(`pony_strand_${idx}`, () =>
          buildSweptStrand(
            [
              V(-0.195, 0.095, 0),
              V(-0.265, 0.075 + dy, dz * 0.8),
              V(-0.305, -0.06 + dy, dz * 1.4),
              V(-0.285, -0.21 + dy, dz * 1.6),
              V(-0.315, -0.34 + dy, dz * 1.1),
            ],
            (t) => 0.050 * sc * Math.sin(Math.pow(t, 0.55) * Math.PI) + 0.003,
            { tSegs: 22, rSegs: 12, flatX: 0.9, flatY: 1.05, closeStart: true, closeEnd: true }
          )
        );
        addHairMesh(headGroup, g, hm);
      });
      return;
    }

    // Style 9: Afro — single continuous high-poly sculpted voluminous curl-textured cloud (zero balls!)
    if (style === 9) {
      const afroGeo = cachedGeo('afro_cloud', () => {
        const g = new THREE.SphereGeometry(1, 56, 40);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          const y = p.getY(i);
          const z = p.getZ(i);
          // Rich multi-harmonic organic curl tufts sculpted smoothly into one manifold surface
          const tuft =
            0.042 * Math.sin(x * 11 + y * 7) * Math.cos(z * 11 - y * 5) +
            0.028 * Math.cos(x * 17 - z * 13 + y * 9) +
            0.018 * Math.sin(y * 21 + x * 15 + z * 15);
          // Slightly fuller crown, gently tucked at lower front so face stays clear
          const faceCut = smoothstep(0.25, 0.85, x) * smoothstep(0.35, -0.65, y);
          const rx = 0.295 * (1 + tuft - faceCut * 0.34);
          const ry = 0.285 * (1 + tuft);
          const rz = 0.305 * (1 + tuft - faceCut * 0.18);
          p.setXYZ(i, x * rx - 0.02, y * ry + 0.095, z * rz);
        }
        g.computeVertexNormals();
        weldSeamNormals(g, 41, 56);
        return g;
      });
      addHairMesh(headGroup, afroGeo, hm);
      return;
    }

    // Style 10: Waves — sculpted parted crown + flowing S-wave side & back locks
    if (style === 10) {
      addHairMesh(headGroup, hairShellGeo('waves', 0.56, 0.12, -0.64, 1.092, 0.018, 16), hm);
      for (const s of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          const g = cachedGeo(`wave_${s}_${k}`, () => {
            const xOff = 0.07 - k * 0.11;
            const zBase = s * (0.195 - k * 0.022);
            return buildSweptStrand(
              [
                V(xOff, 0.18 - k * 0.02, zBase * 0.85),
                V(xOff - 0.02, 0.08 - k * 0.02, zBase * 1.10),
                V(xOff - 0.04, -0.04 - k * 0.03, zBase * 1.02),
                V(xOff - 0.03, -0.16 - k * 0.03, zBase * 1.12),
                V(xOff - 0.05, -0.25 - k * 0.02, zBase * 0.96),
              ],
              (t) => 0.038 * Math.sin(Math.pow(t, 0.6) * Math.PI) + 0.004,
              { tSegs: 20, rSegs: 12, flatX: 1.15, flatY: 0.72, closeStart: true, closeEnd: true }
            );
          });
          addHairMesh(headGroup, g, hm);
        }
      }
      return;
    }

    // Style 11: Undercut — tight faded sides + sculpted swept-back pompadour/quiff crest
    if (style === 11) {
      addHairMesh(headGroup, hairShellGeo('undercut_base', 0.66, 0.34, -0.28, 1.042, 0.006, 22), hm);
      // 5 overlapping sculpted swept-back quiff waves forming a rich volumetric pompadour
      for (let i = 0; i < 5; i++) {
        const g = cachedGeo(`quiff_${i}`, () => {
          const z = (i - 2) * 0.058;
          const centerBoost = 1 - Math.abs(i - 2) * 0.14;
          return buildSweptStrand(
            [
              V(0.185, 0.155, z * 0.82),
              V(0.145, 0.255 * centerBoost + 0.03, z * 0.96),
              V(0.01, 0.275 * centerBoost + 0.03, z * 1.02),
              V(-0.14, 0.225 * centerBoost + 0.02, z * 0.90),
              V(-0.20, 0.125, z * 0.72),
            ],
            (t) => 0.048 * centerBoost * Math.sin(Math.pow(t, 0.55) * Math.PI) + 0.006,
            { tSegs: 20, rSegs: 12, flatX: 0.78, flatY: 1.25, closeStart: true, closeEnd: true }
          );
        });
        addHairMesh(headGroup, g, hm);
      }
    }
  }

  // =========================================================================
  // 10. ANCHORS: Exact attachment coordinates for cosmetics & rig alignment
  // =========================================================================
  const ANCHORS = {
    hatY: 0.205,
    backX: -0.175,
    chestX: 0.168,
    earX: -0.02,
    earY: 0.008,
    earZ: 0.192,
    noseX: 0.198,
    noseY: -0.025,
    eyeY: 0.045,
    eyeZ: 0.082,
    mouthY: -0.068,
    neckY: 1.50,
    beltY: AV.hip + 0.095,
    buckleX: 0.148,
    shoulderZ: 0.33,
    hipZ: 0.11,
  };

  return {
    HEAD_GEO,
    NECK_GEO,
    EAR_GEO,
    NOSE_GEO,
    TORSO_GEO,
    HIPS_GEO,
    LIMB_GEOS,
    BELT_GEO,
    BUCKLE_GEO,
    buildHair,
    ANCHORS,
  };
}
