// Tower portals show the mine, basement and sky course with real parallax.
// Walk into an open door or press F to travel.
//
// How the "window" works: each place is its own small THREE.Scene. Its anchor (origin, floor at y = 0, looking down -z)
// stands for the doorway. The portal camera = anchor x inverse(door) x your camera, rendered into a render target with your
// projection; the portal surface samples that target at its own screen position. Everything in a place sits at z < 0, so
// nothing lands between the camera and the doorway. Only open doors in view get drawn (at most 2 per frame), at a reduced
// resolution.
export function createPortals(ctx) {
  const { THREE, parent, camera, renderer, G, S } = ctx;
  const sfx = ctx.sfx || (() => {});
  const OPEN_W = 1.4, OPEN_H = 2.5, POST = 0.2, LEAF_T = 0.05;
  /* left of the entrance from the west, then right: x offsets in the 24-wide tower (front door is at 10..14) */
  const DOORS = [
    { id: 'mine', act: 'mine', icon: '⛏️', name: 'Prison Mine', col: '#a78bfa', lx: 2.2 },
    { id: 'basement', act: 'basement', icon: '🔫', name: 'Basement', col: '#ef4444', lx: 5.0 },
    { id: 'run', act: 'pkr', icon: '🏃', name: 'Sky Run', col: '#fb923c', lx: 21.8 },
  ];
  const root = new THREE.Group(); root.name = 'portals'; root.visible = false; parent.add(root);
  let builtFor = '', foot = null, owner = null;   /* owner: { mine, name } of the tower the doors are in */
  /* every tower has its own three doors; only its owner can use them (visitors see them shut and locked) */
  const lockOf = (d, o) => (owner && !owner.mine ? `only ${owner.name} can use these` : o.lock ? o.lock(d) : null);
  const matCache = new Map();
  const M = (col, o = {}) => { const k = col + JSON.stringify(o); let m = matCache.get(k); if (!m) { m = new THREE.MeshStandardMaterial({ color: col, roughness: o.rough ?? 0.6, metalness: o.metal ?? 0.05, emissive: o.em || 0x000000, emissiveIntensity: o.ei ?? 1, flatShading: !!o.flat }); matCache.set(k, m); } return m; };
  const mesh = (geo, mat, x = 0, y = 0, z = 0, p = root) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); p.add(m); return m; };
  const BOX = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  // ---------- the portal surface ----------
  const portalGeo = new THREE.PlaneGeometry(OPEN_W, OPEN_H);
  const portalMat = (col) => new THREE.ShaderMaterial({
    uniforms: { tMap: { value: null }, uTime: { value: 0 }, uOpen: { value: 0 }, uReady: { value: 0 }, uCol: { value: new THREE.Color(col) } },
    vertexShader: `varying vec2 vUv; varying vec4 vClip;
      void main() { vUv = uv; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); vClip = p; gl_Position = p; }`,
    fragmentShader: `uniform sampler2D tMap; uniform float uTime, uOpen, uReady; uniform vec3 uCol; varying vec2 vUv; varying vec4 vClip;
      void main() {
        vec2 s = vClip.xy / vClip.w * 0.5 + 0.5;
        vec2 c = (vUv - 0.5) * vec2(${OPEN_W.toFixed(2)}, ${OPEN_H.toFixed(2)});
        float r = length(c);
        float ed = min(min(vUv.x, 1.0 - vUv.x) * ${OPEN_W.toFixed(2)}, min(vUv.y, 1.0 - vUv.y) * ${OPEN_H.toFixed(2)});
        float edge = exp(-ed * 28.0);
        vec2 wob = vec2(sin(r * 22.0 - uTime * 2.4), cos(r * 19.0 - uTime * 2.1)) * (0.0008 + 0.0032 * edge);
        vec3 col = uReady > 0.5 ? texture2D(tMap, s + wob).rgb : uCol * 0.22;
        float sh = 0.5 + 0.5 * sin(uTime * 1.9 + vUv.y * 8.0 + vUv.x * 3.5);
        col = mix(col, uCol * (1.2 + 0.45 * sh), clamp(edge * (0.55 + 0.25 * sh), 0.0, 1.0)) + uCol * 0.03 * sh * exp(-ed * 7.0);
        col = mix(uCol * 0.45, col, smoothstep(0.0, 0.55, uOpen));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

  // ---------- one door ----------
  const frameMat = M('#283445', { metal: 0.65, rough: 0.28 }), trimMat = M('#475970', { metal: 0.72, rough: 0.24 }), backMat = M('#0d121d', { rough: 0.85 });
  function buildDoor(D) {
    const g = new THREE.Group(); root.add(g);
    const col = new THREE.Color(D.col), dark = col.clone().multiplyScalar(0.32);
    mesh(BOX(OPEN_W + 2 * POST, 2.8, 0.06), backMat, 0, 1.4, 0.05, g);                                      // back panel against the glass
    const portal = mesh(portalGeo, portalMat(D.col), 0, OPEN_H / 2, 0.11, g);                                 // the portal itself
    for (const sx of [-1, 1]) {
      mesh(BOX(POST, OPEN_H, 0.3), frameMat, sx * (OPEN_W / 2 + POST / 2), OPEN_H / 2, 0.23, g);              // posts
      mesh(BOX(0.035, OPEN_H + 0.06, 0.04), trimMat, sx * (OPEN_W / 2 + 0.015), OPEN_H / 2, 0.38, g);         // crisp inner bevel trim
    }
    mesh(BOX(OPEN_W + 2 * POST, 0.3, 0.32), frameMat, 0, OPEN_H + 0.15, 0.24, g);                           // lintel
    mesh(BOX(OPEN_W + 2 * POST + 0.04, 0.045, 0.35), trimMat, 0, OPEN_H + 0.31, 0.24, g);                    // top cornice bevel
    mesh(BOX(OPEN_W, 0.055, 0.025), M(D.col, { em: D.col, ei: 1.5 }), 0, OPEN_H + 0.12, 0.415, g);           // clean studio light bar on lintel
    mesh(BOX(OPEN_W, 0.02, 0.6), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(0.48), transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 0, 0.045, 0.62, g);   // soft glowing threshold
    const leafMat = M('#' + dark.getHexString(), { metal: 0.58, rough: 0.3 }), knobMat = M(D.col, { em: D.col, ei: 1.35 });
    const leaves = [-1, 1].map((sx) => {   /* hinged at the posts, they swing into the room */
      const p = new THREE.Group(); p.position.set(sx * OPEN_W / 2, 0, 0.3); g.add(p);
      mesh(BOX(OPEN_W / 2, OPEN_H - 0.04, LEAF_T), leafMat, -sx * OPEN_W / 4, OPEN_H / 2, 0, p);
      for (const y of [0.55, OPEN_H - 0.55]) mesh(BOX(OPEN_W / 2 - 0.16, 0.045, 0.018), knobMat, -sx * OPEN_W / 4, y, LEAF_T / 2 + 0.03, p);   // clean indicator bands
      mesh(new THREE.SphereGeometry(0.048, 14, 10), knobMat, -sx * (OPEN_W / 2 - 0.12), 1.15, LEAF_T / 2 + 0.065, p);                          // smooth handle
      return { p, sx };
    });
    const label = ctx.textSprite ? ctx.textSprite(`${D.icon} ${D.name}`, { color: D.col, size: 44, scale: 0.55 }) : null;
    if (label) { label.position.set(0, OPEN_H + 0.12, 0.62); g.add(label); }
    return { ...D, g, portal, leaves, label, open: 0, armed: false, rt: null, view: null, lastLock: null };
  }
  let doors = [];
  function build(home) {
    for (const d of doors) { d.g.traverse((o) => { if (o.geometry && o.geometry !== portalGeo) o.geometry.dispose(); if (o.isSprite && o.material) { o.material.map && o.material.map.dispose(); o.material.dispose(); } }); root.remove(d.g); if (d.rt) d.rt.dispose(); }
    foot = G.footOf(home);
    doors = DOORS.map((D) => { const d = buildDoor(D); d.g.position.set(foot.x0 + D.lx, 0.1, foot.y1 - 0.06); d.g.rotation.y = Math.PI; return d; });   /* facing north, into the room */
    root.updateMatrixWorld(true);
  }

  // ---------- the places behind the doors ----------
  const SCENES = {};
  const place = (id) => SCENES[id] || (SCENES[id] = BUILD[id]());
  const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const BUILD = {
    mine() {
      const sc = new THREE.Scene(), R = rng(7); sc.background = new THREE.Color('#12111d'); sc.fog = new THREE.Fog('#12111d', 4, 24);
      sc.add(new THREE.HemisphereLight('#a4acd8', '#29221d', 0.82));
      const key = new THREE.DirectionalLight('#d8e4ff', 0.45); key.position.set(3, 8, 4); sc.add(key);
      const cells = [];
      for (let z = -1; z >= -16; z--) for (let x = -5; x <= 5; x++) cells.push([x, -0.5, z + 0.5]);                       // floor
      for (let z = -1; z >= -16; z--) for (const x of [-6, 6]) for (let y = 0; y < 5; y++) cells.push([x, y + 0.5, z + 0.5]);   // walls
      for (let z = -1; z >= -16; z--) for (let x = -6; x <= 6; x++) cells.push([x, 5.5, z + 0.5]);                        // ceiling
      for (let i = 0; i < 12; i++) cells.push([Math.round(R() * 8 - 4), 0.5, -Math.round(5 + R() * 10) + 0.5]);           // loose blocks
      for (let x = -5; x <= 5; x++) for (let y = 0; y < 5; y++) cells.push([x, y + 0.5, -16.5]);                           // back wall
      const im = new THREE.InstancedMesh(BOX(1, 1, 1), M('#ffffff', { rough: 0.78, flat: true }), cells.length), m4 = new THREE.Matrix4(), c = new THREE.Color();
      const STONE = ['#5c616a', '#50555e', '#686e78', '#474c54'], ORE = ['#fb923c', '#facc15', '#38bdf8', '#e879f9'];
      cells.forEach(([x, y, z], i) => { m4.makeTranslation(x, y, z); im.setMatrixAt(i, m4); im.setColorAt(i, c.set(R() < 0.12 ? ORE[(R() * 4) | 0] : STONE[(R() * 4) | 0])); });
      sc.add(im);
      const wood = M('#7a502c', { rough: 0.72 });
      for (const z of [-4, -10]) { for (const x of [-4.4, 4.4]) mesh(BOX(0.3, 4.6, 0.3), wood, x, 2.3, z, sc); mesh(BOX(9.1, 0.3, 0.3), wood, 0, 4.45, z, sc); }
      for (let z = -0.6; z > -16; z -= 0.9) mesh(BOX(1.7, 0.06, 0.2), wood, 0, 0.03, z, sc);                               // rail sleepers
      for (const x of [-0.55, 0.55]) mesh(BOX(0.06, 0.08, 15.6), M('#b0b8c4', { metal: 0.85, rough: 0.24 }), x, 0.1, -8.2, sc);
      const cart = new THREE.Group(); cart.position.set(0, 0.2, -8); sc.add(cart);
      mesh(BOX(1.3, 0.7, 1.6), M('#64605c', { metal: 0.55, rough: 0.42 }), 0, 0.45, 0, cart); mesh(BOX(1.1, 0.25, 1.4), M('#facc15', { em: '#a16207', ei: 0.55, rough: 0.35, flat: true }), 0, 0.85, 0, cart);
      const crystals = [];
      for (let i = 0; i < 10; i++) { const cc = ['#38bdf8', '#f472b6', '#a78bfa'][i % 3], side = i % 2 ? 1 : -1;
        const k = mesh(new THREE.ConeGeometry(0.22, 0.9, 5), M(cc, { em: cc, ei: 1.45, rough: 0.25, flat: true }), side * 5.4, 1 + R() * 3, -2 - R() * 13, sc); k.rotation.z = side * (1.2 + R() * 0.5); crystals.push(k); }
      const lamps = [[0, 3.6, -3], [-2, 3.6, -9], [2, 3.6, -14]].map(([x, y, z]) => { const l = new THREE.PointLight('#ffd096', 6.2, 11, 1.35); l.position.set(x, y, z); sc.add(l); mesh(new THREE.SphereGeometry(0.12, 12, 10), M('#ffe8c4', { em: '#ffc980', ei: 2.2 }), x, y, z, sc); return l; });
      return { sc, tick: (t) => { lamps.forEach((l, i) => (l.intensity = 6.0 + Math.sin(t * 7 + i * 2) * 0.25 + Math.sin(t * 4.1 + i) * 0.3)); crystals.forEach((k, i) => (k.material.emissiveIntensity = 1.35 + Math.sin(t * 1.5 + i) * 0.35)); } };
    },
    basement() {
      const sc = new THREE.Scene(), R = rng(11); sc.background = new THREE.Color('#11131a'); sc.fog = new THREE.Fog('#11131a', 5, 24);
      sc.add(new THREE.HemisphereLight('#bfd0e2', '#2c303a', 0.92));
      const key = new THREE.DirectionalLight('#e4f0ff', 0.55); key.position.set(-2, 6, 4); sc.add(key);
      const conc = M('#4a4f5a', { rough: 0.82 }), wall = M('#5a606c', { rough: 0.78 });
      mesh(BOX(8, 0.2, 19), conc, 0, -0.1, -9.5, sc); mesh(BOX(8, 0.2, 19), M('#2e333d', { rough: 0.82 }), 0, 3.5, -9.5, sc);
      for (const x of [-4.15, 4.15]) mesh(BOX(0.3, 3.6, 19), wall, x, 1.7, -9.5, sc);
      mesh(BOX(8, 3.6, 0.3), wall, 0, 1.7, -19.1, sc);
      for (let z = -1.5; z > -19; z -= 3) mesh(BOX(7.9, 0.02, 0.08), M('#f5c344', { em: '#a16207', ei: 0.42, rough: 0.5 }), 0, 0.01, z, sc);   // hazard lines
      const pipe = M('#86909c', { metal: 0.76, rough: 0.28 });
      for (const [x, y, r] of [[-3.4, 3.05, 0.14], [-2.9, 3.1, 0.09], [3.5, 2.85, 0.18]]) mesh(new THREE.CylinderGeometry(r, r, 19, 12), pipe, x, y, -9.5, sc).rotation.x = Math.PI / 2;
      const crate = M('#8a653c', { rough: 0.72 });
      for (let i = 0; i < 7; i++) { const s = 0.6 + R() * 0.5, x = (i % 2 ? 1 : -1) * (2.6 + R() * 0.8); mesh(BOX(s, s, s), crate, x, s / 2, -3 - i * 2.1, sc).rotation.y = R(); }
      for (const x of [-1.4, 0, 1.4]) { const d = new THREE.Group(); d.position.set(x, 0, -15.5); sc.add(d);
        mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.2, 12), M('#b2aca6', { rough: 0.65 }), 0, 0.6, 0, d); mesh(new THREE.SphereGeometry(0.2, 14, 12), M('#e0ddd9', { rough: 0.62 }), 0, 1.4, 0, d);
        mesh(new THREE.TorusGeometry(0.16, 0.035, 8, 20), M('#ef4444', { em: '#ef4444', ei: 1.3 }), 0, 0.75, 0.31, d); }
      mesh(BOX(2.2, 1.2, 0.1), M('#ef4444', { em: '#ef4444', ei: 1.65 }), 0, 2.2, -18.9, sc);
      const alarms = [[0, 3.2, -4], [0, 3.2, -12]].map(([x, y, z]) => { const l = new THREE.PointLight('#ff4444', 5, 11, 1.4); l.position.set(x, y, z); sc.add(l); const b = mesh(BOX(0.5, 0.12, 0.3), M('#ff5252', { em: '#ff3030', ei: 1.8 }), x, 3.35, z, sc); return { l, b }; });
      const tube = new THREE.PointLight('#e8f4ff', 7.5, 13, 1.25); tube.position.set(0, 3.1, -8); sc.add(tube); const tubeM = mesh(BOX(0.12, 0.06, 1.6), M('#f0f8ff', { em: '#e0f2fe', ei: 1.7 }), 0, 3.37, -8, sc);
      return { sc, tick: (t) => { const a = 0.5 + 0.5 * Math.sin(t * 3.4); alarms.forEach(({ l, b }, i) => { const k = i ? 1 - a : a; l.intensity = 2.5 + 4.5 * k; b.material.emissiveIntensity = 0.6 + 1.8 * k; });
        const fl = Math.sin(t * 23) > 0.96 ? 0.55 : 1; tube.intensity = 7.5 * fl; tubeM.material.emissiveIntensity = 1.7 * fl; } };
    },
    run() {
      const sc = new THREE.Scene(), R = rng(53); sc.background = new THREE.Color('#a6d4ff'); sc.fog = new THREE.Fog('#dff1ff', 28, 120);
      sc.add(new THREE.HemisphereLight('#f6fbff', '#8db2d8', 1.15));
      const sun = new THREE.DirectionalLight('#fff5e2', 1.55); sun.position.set(6, 13, 4); sc.add(sun);
      const fill = new THREE.DirectionalLight('#c4e2ff', 0.45); fill.position.set(-7, 5, -4); sc.add(fill);
      mesh(BOX(3, 0.3, 3), M('#fb923c', { rough: 0.4 }), 0, -0.15, -1.6, sc);
      for (let i = 0; i < 3; i++) mesh(BOX(3, 0.02, 0.25), M('#ffffff', { rough: 0.45 }), 0, 0.01, -0.5 - i * 1.1, sc);
      const COLS = ['#fb923c', '#f472b6', '#60a5fa', '#4ade80', '#facc15', '#c084fc'], plats = [];
      for (let i = 0; i < 13; i++) { const s = 1.3 + R() * 0.9, p = mesh(BOX(s, 0.35, s), M(COLS[i % COLS.length], { rough: 0.38 }), Math.sin(i * 1.3) * 3.2, -0.2 + i * 0.75, -4.6 - i * 2.7, sc); plats.push({ p, y: p.position.y, ph: R() * 6 }); }
      const bar = new THREE.Group(); bar.position.copy(plats[4].p.position); bar.position.y += 0.55; sc.add(bar); mesh(BOX(2.4, 0.15, 0.15), M('#ef4444', { em: '#7f1d1d', ei: 0.45, rough: 0.35 }), 0, 0, 0, bar);
      const flagAt = plats[7].p.position; mesh(new THREE.CylinderGeometry(0.04, 0.04, 2, 10), M('#e5e7eb', { metal: 0.72, rough: 0.25 }), flagAt.x, flagAt.y + 1.15, flagAt.z, sc);
      const flag = mesh(BOX(0.8, 0.5, 0.03), M('#22c55e', { em: '#16a34a', ei: 0.95, rough: 0.4 }), flagAt.x + 0.42, flagAt.y + 1.85, flagAt.z, sc);
      const top = plats[12].p.position, trophy = mesh(new THREE.TorusGeometry(0.4, 0.1, 12, 24), M('#fde047', { em: '#facc15', ei: 1.25, metal: 0.85, rough: 0.2 }), top.x, top.y + 1.2, top.z, sc);
      const clouds = []; for (let i = 0; i < 12; i++) { const cg = new THREE.Group(); cg.position.set(-30 + R() * 60, -8 + R() * 22, -8 - R() * 50); sc.add(cg); clouds.push(cg);
        for (let j = 0; j < 4; j++) mesh(new THREE.IcosahedronGeometry(1.2 + R() * 1.4, 1), M('#ffffff', { rough: 0.92, flat: true }), j * 1.6, R() * 0.7, R(), cg); }
      return { sc, tick: (t, dt) => { plats.forEach((q, i) => (q.p.position.y = q.y + Math.sin(t * 1.4 + q.ph) * 0.08)); bar.rotation.y = t * 1.8; flag.rotation.y = Math.sin(t * 3) * 0.3; trophy.rotation.y = t * 1.5;
        clouds.forEach((c) => { c.position.x += dt * 1.2; if (c.position.x > 40) c.position.x = -40; }); } };
    },
  };

  // ---------- per frame ----------
  const _inv = new THREE.Matrix4(), _m = new THREE.Matrix4(), _fr = new THREE.Frustum(), _pv = new THREE.Matrix4(), _sz = new THREE.Vector2(), _cp = new THREE.Vector3(), _dp = new THREE.Vector3();
  const pcam = new THREE.PerspectiveCamera();
  let last = 0, tNow = 0, warmed = 0, warmT = 0, warmRT = null;   /* shaders are compiled for a half-float target, like the real portal renders */
  function nearest(maxD) {
    let best = null; if (!foot || !root.visible) return null;
    for (const d of doors) { const dx = S.x - (foot.x0 + d.lx), dy = foot.y1 - S.y, dd = Math.hypot(dx, dy); if (dd < maxD && (!best || dd < best.dd)) best = { d, dd, dx, dy }; }
    return best;
  }
  function update(dt, t, active, o = {}) {
    tNow = t;
    const me = S.me, tw = (o.towerHere && o.towerHere()) || (me && me.home ? { home: me.home, mine: true, name: me.name } : null), home = tw && tw.home, ok = active && home && (S.f || 0) === 0;
    if (ok) { const key = home.join(',') + (tw.mine ? '' : '|' + tw.name); if (key !== builtFor) { builtFor = key; owner = tw; for (const d of doors) d.lastLock = null; build(home); } }
    root.visible = !!ok && !!foot && Math.hypot(S.x - (foot.x0 + 12), S.y - (foot.y0 + 12)) < 70;
    if (!root.visible) { for (const d of doors) d.armed = false; return; }
    const inside = G.inFoot(foot, S.x, S.y);
    if (inside && warmed < DOORS.length && t - warmT > 0.4) { warmT = t; const prev = renderer.getRenderTarget(); try { warmRT = warmRT || new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }); renderer.setRenderTarget(warmRT); renderer.compile(place(DOORS[warmed].id).sc, pcam); } catch (e) { console.warn('portal warm-up', e); } renderer.setRenderTarget(prev); warmed++; }   /* build + compile one place at a time, so the first open doesn't stall */
    for (const d of doors) {
      const dx = S.x - (foot.x0 + d.lx), dy = foot.y1 - S.y, dd = Math.hypot(dx, dy), lock = lockOf(d, o);
      if (lock !== d.lastLock && d.label && ctx.textSprite) { d.lastLock = lock; d.g.remove(d.label); d.label.material.map && d.label.material.map.dispose(); d.label.material.dispose();
        d.label = ctx.textSprite(lock ? `🔒 ${d.name}` : `${d.icon} ${d.name}`, { color: lock ? '#94a3b8' : d.col, size: 44, scale: 0.55 }); d.label.position.set(0, OPEN_H + 0.12, 0.62); d.g.add(d.label); }
      const want = inside && !lock && dd < 3.4 ? 1 : 0, was = d.open;
      d.open += (want - d.open) * (1 - Math.exp(-dt * (want ? 5 : 3.5)));
      if (want && was < 0.05 && d.open >= 0.05) sfx('doorOpen');
      const e = d.open * d.open * (3 - 2 * d.open);
      for (const L of d.leaves) L.p.rotation.y = L.sx * e * 1.85;
      const u = d.portal.material.uniforms; u.uTime.value = t; u.uOpen.value = e;
      if (dd > 1.8) d.armed = true;
      if (d.armed && e > 0.8 && Math.abs(dx) < 0.62 && dy < 0.8 && inside) { d.armed = false; sfx('portal'); o.enter && o.enter(d); }
    }
  }
  function render(q = 2) {
    if (!root.visible || !doors.length) return;
    camera.updateMatrixWorld();
    _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); _fr.setFromProjectionMatrix(_pv);
    camera.getWorldPosition(_cp);
    const list = doors.filter((d) => { if (d.open < 0.02) return false; d.portal.getWorldPosition(_dp);   /* the camera must be on the room side (north of the wall) */
      return _cp.z < _dp.z - 0.02 && _fr.intersectsObject(d.portal); }).sort((a, b) => a.portal.getWorldPosition(_dp).distanceToSquared(_cp) - b.portal.getWorldPosition(_dp).distanceToSquared(_cp)).slice(0, 2);
    if (!list.length) return;
    renderer.getDrawingBufferSize(_sz); const k = q >= 2 ? 0.75 : q === 1 ? 0.6 : 0.45, w = Math.max(64, Math.round(_sz.x * k)), h = Math.max(64, Math.round(_sz.y * k));
    const prevRT = renderer.getRenderTarget(), shadowNeeds = renderer.shadowMap.needsUpdate, dt = Math.min(0.1, Math.max(0, tNow - last)); last = tNow;
    pcam.projectionMatrix.copy(camera.projectionMatrix); pcam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    for (const d of list) {
      if (!d.rt) d.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: q >= 2 ? 4 : 0 });
      else if (d.rt.width !== w || d.rt.height !== h) d.rt.setSize(w, h);
      const P = place(d.id); P.tick(tNow, dt);
      _inv.copy(d.portal.matrixWorld).invert();
      _m.makeTranslation(0, OPEN_H / 2, 0).multiply(_inv).multiply(camera.matrixWorld);   /* the place's anchor is the doorway at floor height */
      _m.decompose(pcam.position, pcam.quaternion, pcam.scale); pcam.updateMatrixWorld(true);
      renderer.setRenderTarget(d.rt); renderer.render(P.sc, pcam);
      const u = d.portal.material.uniforms; u.tMap.value = d.rt.texture; u.uReady.value = 1;
    }
    renderer.setRenderTarget(prevRT); renderer.shadowMap.needsUpdate = shadowNeeds;
  }
  function interact(consider, o = {}) {
    const n = nearest(2.4); if (!n || !G.inFoot(foot, S.x, S.y)) return;
    const lock = lockOf(n.d, o);
    consider(n.dd - 0.4, lock ? `🔒 ${n.d.name}: ${lock}` : `${n.d.icon} Go to the ${n.d.name}`, () => { if (!lock && o.enter) { n.d.armed = false; sfx('portal'); o.enter(n.d); } });
  }
  return { update, render, interact, root, doors: () => doors, DOORS };
}
