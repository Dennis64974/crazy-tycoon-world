// 🚪 Portal doors: six doors on the inside of your tower's front wall (ground floor), three on each side of the entrance.
// Walk up and a door swings open onto a portal: a live view into a little scene of that place (cave, basement, farm, casino,
// lake, sky course), drawn from a camera that mirrors yours, so it has real depth and parallax like a window. Walk into it
// (or press F) to go there.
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
    { id: 'farm', act: 'ranch', icon: '🌾', name: 'Farm', col: '#4ade80', lx: 7.8 },
    { id: 'casino', act: 'casino', icon: '🎰', name: 'Casino', col: '#facc15', lx: 16.2 },
    { id: 'fish', act: 'fish', icon: '🎣', name: 'Fishing Lake', col: '#38bdf8', lx: 19.0 },
    { id: 'run', act: 'pkr', icon: '🏃', name: 'Sky Run', col: '#fb923c', lx: 21.8 },
  ];
  const root = new THREE.Group(); root.name = 'portals'; root.visible = false; parent.add(root);
  let builtFor = '', foot = null, owner = null;   /* owner: { mine, name } of the tower the doors are in */
  /* every tower has its own six doors; only its owner can use them (visitors see them shut and locked) */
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
        float edge = exp(-ed * 26.0);
        vec2 wob = vec2(sin(r * 26.0 - uTime * 3.0), cos(r * 22.0 - uTime * 2.6)) * (0.0015 + 0.006 * edge);
        vec3 col = uReady > 0.5 ? texture2D(tMap, s + wob).rgb : uCol * 0.25;
        float sh = 0.5 + 0.5 * sin(uTime * 2.2 + vUv.y * 9.0 + vUv.x * 4.0);
        col = mix(col, uCol * (1.4 + sh), clamp(edge * (0.7 + 0.3 * sh), 0.0, 1.0)) + uCol * 0.05 * sh * exp(-ed * 6.0);
        col = mix(uCol * 0.6, col, smoothstep(0.0, 0.6, uOpen));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

  // ---------- one door ----------
  const frameMat = M('#1f2937', { metal: 0.6, rough: 0.35 }), backMat = M('#0b0f19', { rough: 0.9 });
  function buildDoor(D) {
    const g = new THREE.Group(); root.add(g);
    const col = new THREE.Color(D.col), dark = col.clone().multiplyScalar(0.28);
    mesh(BOX(OPEN_W + 2 * POST, 2.8, 0.06), backMat, 0, 1.4, 0.05, g);                                      // back panel against the glass
    const portal = mesh(portalGeo, portalMat(D.col), 0, OPEN_H / 2, 0.11, g);                                 // the portal itself
    for (const sx of [-1, 1]) mesh(BOX(POST, OPEN_H, 0.3), frameMat, sx * (OPEN_W / 2 + POST / 2), OPEN_H / 2, 0.23, g);   // posts
    mesh(BOX(OPEN_W + 2 * POST, 0.3, 0.32), frameMat, 0, OPEN_H + 0.15, 0.24, g);                           // lintel
    mesh(BOX(OPEN_W, 0.06, 0.03), M(D.col, { em: D.col, ei: 2.2 }), 0, OPEN_H + 0.12, 0.435, g);             // neon strip on the lintel
    mesh(BOX(OPEN_W, 0.02, 0.6), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(0.55), transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 0, 0.045, 0.62, g);   // glowing threshold
    const leafMat = M('#' + dark.getHexString(), { metal: 0.55, rough: 0.35 }), knobMat = M(D.col, { em: D.col, ei: 1.8 });
    const leaves = [-1, 1].map((sx) => {   /* hinged at the posts, they swing into the room */
      const p = new THREE.Group(); p.position.set(sx * OPEN_W / 2, 0, 0.3); g.add(p);
      mesh(BOX(OPEN_W / 2, OPEN_H - 0.04, LEAF_T), leafMat, -sx * OPEN_W / 4, OPEN_H / 2, 0, p);
      for (const y of [0.55, OPEN_H - 0.55]) mesh(BOX(OPEN_W / 2 - 0.16, 0.05, 0.02), knobMat, -sx * OPEN_W / 4, y, LEAF_T / 2 + 0.035, p);   // glowing bands
      mesh(new THREE.SphereGeometry(0.05, 12, 8), knobMat, -sx * (OPEN_W / 2 - 0.12), 1.15, LEAF_T / 2 + 0.07, p);                            // handle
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
      const sc = new THREE.Scene(), R = rng(7); sc.background = new THREE.Color('#08070d'); sc.fog = new THREE.Fog('#08070d', 3, 20);
      sc.add(new THREE.HemisphereLight('#8b7fb8', '#1a1410', 0.55));
      const cells = [];
      for (let z = -1; z >= -16; z--) for (let x = -5; x <= 5; x++) cells.push([x, -0.5, z + 0.5]);                       // floor
      for (let z = -1; z >= -16; z--) for (const x of [-6, 6]) for (let y = 0; y < 5; y++) cells.push([x, y + 0.5, z + 0.5]);   // walls
      for (let z = -1; z >= -16; z--) for (let x = -6; x <= 6; x++) cells.push([x, 5.5, z + 0.5]);                        // ceiling
      for (let i = 0; i < 12; i++) cells.push([Math.round(R() * 8 - 4), 0.5, -Math.round(5 + R() * 10) + 0.5]);           // loose blocks
      for (let x = -5; x <= 5; x++) for (let y = 0; y < 5; y++) cells.push([x, y + 0.5, -16.5]);                           // back wall
      const im = new THREE.InstancedMesh(BOX(1, 1, 1), M('#ffffff', { rough: 0.85, flat: true }), cells.length), m4 = new THREE.Matrix4(), c = new THREE.Color();
      const STONE = ['#55595f', '#4a4e55', '#62666e', '#3f4349'], ORE = ['#f97316', '#facc15', '#22d3ee', '#e879f9'];
      cells.forEach(([x, y, z], i) => { m4.makeTranslation(x, y, z); im.setMatrixAt(i, m4); im.setColorAt(i, c.set(R() < 0.12 ? ORE[(R() * 4) | 0] : STONE[(R() * 4) | 0])); });
      sc.add(im);
      const wood = M('#6b4423', { rough: 0.8 });
      for (const z of [-4, -10]) { for (const x of [-4.4, 4.4]) mesh(BOX(0.3, 4.6, 0.3), wood, x, 2.3, z, sc); mesh(BOX(9.1, 0.3, 0.3), wood, 0, 4.45, z, sc); }
      for (let z = -0.6; z > -16; z -= 0.9) mesh(BOX(1.7, 0.06, 0.2), wood, 0, 0.03, z, sc);                               // rail sleepers
      for (const x of [-0.55, 0.55]) mesh(BOX(0.06, 0.08, 15.6), M('#9ca3af', { metal: 0.8, rough: 0.3 }), x, 0.1, -8.2, sc);
      const cart = new THREE.Group(); cart.position.set(0, 0.2, -8); sc.add(cart);
      mesh(BOX(1.3, 0.7, 1.6), M('#57534e', { metal: 0.5, rough: 0.5 }), 0, 0.45, 0, cart); mesh(BOX(1.1, 0.25, 1.4), M('#facc15', { em: '#a16207', ei: 0.6, flat: true }), 0, 0.85, 0, cart);
      const crystals = [];
      for (let i = 0; i < 10; i++) { const cc = ['#22d3ee', '#f472b6', '#a78bfa'][i % 3], side = i % 2 ? 1 : -1;
        const k = mesh(new THREE.ConeGeometry(0.22, 0.9, 5), M(cc, { em: cc, ei: 1.8, flat: true }), side * 5.4, 1 + R() * 3, -2 - R() * 13, sc); k.rotation.z = side * (1.2 + R() * 0.5); crystals.push(k); }
      const lamps = [[0, 3.6, -3], [-2, 3.6, -9], [2, 3.6, -14]].map(([x, y, z]) => { const l = new THREE.PointLight('#ffb86b', 7, 10, 1.4); l.position.set(x, y, z); sc.add(l); mesh(new THREE.SphereGeometry(0.12, 10, 8), M('#ffd9a0', { em: '#ffb86b', ei: 3 }), x, y, z, sc); return l; });
      return { sc, tick: (t) => { lamps.forEach((l, i) => (l.intensity = 6.5 + Math.sin(t * 13 + i * 2) * 0.4 + Math.sin(t * 7.3 + i) * 0.5)); crystals.forEach((k, i) => (k.material.emissiveIntensity = 1.6 + Math.sin(t * 1.5 + i) * 0.5)); } };
    },
    basement() {
      const sc = new THREE.Scene(), R = rng(11); sc.background = new THREE.Color('#050506'); sc.fog = new THREE.Fog('#050506', 2, 17);
      sc.add(new THREE.HemisphereLight('#9ca3af', '#27272a', 0.75)); sc.fog = new THREE.Fog('#0b0b0e', 4, 22); sc.background = new THREE.Color('#0b0b0e');
      const conc = M('#3f3f46', { rough: 0.95 }), wall = M('#52525b', { rough: 0.9 });
      mesh(BOX(8, 0.2, 19), conc, 0, -0.1, -9.5, sc); mesh(BOX(8, 0.2, 19), M('#27272a', { rough: 0.9 }), 0, 3.5, -9.5, sc);
      for (const x of [-4.15, 4.15]) mesh(BOX(0.3, 3.6, 19), wall, x, 1.7, -9.5, sc);
      mesh(BOX(8, 3.6, 0.3), wall, 0, 1.7, -19.1, sc);
      for (let z = -1.5; z > -19; z -= 3) mesh(BOX(7.9, 0.02, 0.08), M('#facc15', { em: '#a16207', ei: 0.5 }), 0, 0.01, z, sc);   // hazard lines
      const pipe = M('#71717a', { metal: 0.7, rough: 0.4 });
      for (const [x, y, r] of [[-3.4, 3.05, 0.14], [-2.9, 3.1, 0.09], [3.5, 2.85, 0.18]]) mesh(new THREE.CylinderGeometry(r, r, 19, 10), pipe, x, y, -9.5, sc).rotation.x = Math.PI / 2;
      const crate = M('#7c5a32', { rough: 0.85 });
      for (let i = 0; i < 7; i++) { const s = 0.6 + R() * 0.5, x = (i % 2 ? 1 : -1) * (2.6 + R() * 0.8); mesh(BOX(s, s, s), crate, x, s / 2, -3 - i * 2.1, sc).rotation.y = R(); }
      for (const x of [-1.4, 0, 1.4]) { const d = new THREE.Group(); d.position.set(x, 0, -15.5); sc.add(d);
        mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.2, 10), M('#a8a29e', { rough: 0.8 }), 0, 0.6, 0, d); mesh(new THREE.SphereGeometry(0.2, 12, 10), M('#d6d3d1', { rough: 0.8 }), 0, 1.4, 0, d);
        mesh(new THREE.TorusGeometry(0.16, 0.035, 6, 18), M('#ef4444', { em: '#ef4444', ei: 1.5 }), 0, 0.75, 0.31, d); }
      mesh(BOX(2.2, 1.2, 0.1), M('#ef4444', { em: '#ef4444', ei: 2.4 }), 0, 2.2, -18.9, sc);
      const alarms = [[0, 3.2, -4], [0, 3.2, -12]].map(([x, y, z]) => { const l = new THREE.PointLight('#ff2a2a', 6, 11, 1.4); l.position.set(x, y, z); sc.add(l); const b = mesh(BOX(0.5, 0.12, 0.3), M('#ff4040', { em: '#ff2020', ei: 3 }), x, 3.35, z, sc); return { l, b }; });
      const tube = new THREE.PointLight('#dbeafe', 7, 12, 1.3); tube.position.set(0, 3.1, -8); sc.add(tube); const tubeM = mesh(BOX(0.12, 0.06, 1.6), M('#e0f2fe', { em: '#e0f2fe', ei: 2 }), 0, 3.37, -8, sc);
      return { sc, tick: (t) => { const a = 0.5 + 0.5 * Math.sin(t * 4); alarms.forEach(({ l, b }, i) => { const k = i ? 1 - a : a; l.intensity = 3 + 7 * k; b.material.emissiveIntensity = 0.6 + 3 * k; });
        const fl = Math.sin(t * 31) > 0.93 || Math.sin(t * 2.3) > 0.97 ? 0.15 : 1; tube.intensity = 7 * fl; tubeM.material.emissiveIntensity = 2 * fl; } };
    },
    farm() {
      const sc = new THREE.Scene(), R = rng(23); sc.background = new THREE.Color('#9fd4f5'); sc.fog = new THREE.Fog('#cfe8f5', 28, 90);
      sc.add(new THREE.HemisphereLight('#e0f2ff', '#4d7a32', 1.0)); const sun = new THREE.DirectionalLight('#fff1d6', 1.6); sun.position.set(6, 12, 4); sc.add(sun);
      mesh(BOX(90, 0.2, 90), M('#6aa84f', { rough: 0.95 }), 0, -0.1, -45, sc);
      mesh(BOX(2, 0.04, 34), M('#a47148', { rough: 1 }), 0, 0.02, -17, sc);
      const soil = M('#6b4226', { rough: 1 }), sprout = M('#4ade80', { rough: 0.7, flat: true }), wheat = M('#eab308', { rough: 0.7, flat: true });
      const crops = [];
      for (const side of [-1, 1]) for (let r = 0; r < 5; r++) { const x = side * (2.2 + r * 1.3); mesh(BOX(0.7, 0.18, 17), soil, x, 0.09, -11, sc);
        for (let z = -3; z > -19; z -= 0.8) { const k = mesh(side < 0 ? new THREE.ConeGeometry(0.16, 0.5, 5) : new THREE.CylinderGeometry(0.04, 0.07, 0.8, 5), side < 0 ? sprout : wheat, x + (R() - 0.5) * 0.15, side < 0 ? 0.42 : 0.58, z, sc); crops.push(k); } }
      const barn = new THREE.Group(); barn.position.set(7, 0, -27); sc.add(barn);
      mesh(BOX(8, 4.5, 6), M('#b91c1c', { rough: 0.8 }), 0, 2.25, 0, barn);
      const roof = mesh(new THREE.CylinderGeometry(4.6, 4.6, 6.2, 3), M('#3f3f46', { rough: 0.7, flat: true }), 0, 5.2, 0, barn); roof.rotation.set(Math.PI / 2, 0, Math.PI / 2); roof.scale.set(1, 1, 0.45);
      mesh(BOX(2.4, 3, 0.05), M('#f8fafc', { rough: 0.7 }), 0, 1.5, 3.03, barn); mesh(BOX(2, 2.6, 0.05), M('#7f1d1d', { rough: 0.8 }), 0, 1.4, 3.08, barn);
      mesh(new THREE.CylinderGeometry(1.4, 1.4, 7, 16), M('#d4d4d8', { metal: 0.5, rough: 0.4 }), 13, 3.5, -26, sc); mesh(new THREE.SphereGeometry(1.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), M('#94a3b8', { metal: 0.5, rough: 0.4 }), 13, 7, -26, sc);
      const mill = new THREE.Group(); mill.position.set(-10, 0, -30); sc.add(mill);
      mesh(new THREE.CylinderGeometry(0.6, 1.4, 9, 8), M('#f5f5f4', { rough: 0.8, flat: true }), 0, 4.5, 0, mill);
      const blades = new THREE.Group(); blades.position.set(0, 8.4, 1); mill.add(blades);
      for (let i = 0; i < 4; i++) { const b = mesh(BOX(0.5, 4, 0.08), M('#e7e5e4', { rough: 0.8 }), 0, 2, 0, new THREE.Group()); b.parent.rotation.z = (i * Math.PI) / 2; blades.add(b.parent); }
      const post = M('#8b5a2b', { rough: 0.9 });
      for (const x of [-12, 12]) { for (let z = -2; z > -40; z -= 2.5) mesh(BOX(0.15, 1.1, 0.15), post, x, 0.55, z, sc); for (const y of [0.45, 0.85]) mesh(BOX(0.08, 0.1, 38), post, x, y, -21, sc); }
      for (let i = 0; i < 14; i++) { const x = (R() < 0.5 ? -1 : 1) * (15 + R() * 20), z = -6 - R() * 50, s = 1 + R() * 1.2;
        mesh(new THREE.CylinderGeometry(0.2 * s, 0.3 * s, 2 * s, 7), M('#7c4a22'), x, s, z, sc); mesh(new THREE.IcosahedronGeometry(1.4 * s, 0), M('#3f8f3a', { flat: true }), x, 2.6 * s, z, sc); }
      const clouds = []; for (let i = 0; i < 6; i++) { const cg = new THREE.Group(); cg.position.set(-30 + R() * 60, 14 + R() * 6, -25 - R() * 40); sc.add(cg); clouds.push(cg);
        for (let j = 0; j < 4; j++) mesh(new THREE.IcosahedronGeometry(1.6 + R() * 1.4, 1), M('#ffffff', { rough: 1, flat: true }), j * 1.8, R() * 0.8, R() * 1.2, cg); }
      return { sc, tick: (t, dt) => { blades.rotation.z = t * 0.8; crops.forEach((k, i) => (k.rotation.z = Math.sin(t * 1.6 + i * 0.37) * 0.08)); clouds.forEach((c) => { c.position.x += dt * 0.8; if (c.position.x > 40) c.position.x = -40; }); } };
    },
    casino() {
      const sc = new THREE.Scene(), R = rng(31); sc.background = new THREE.Color('#12051f'); sc.fog = new THREE.Fog('#12051f', 8, 32);
      sc.add(new THREE.HemisphereLight('#ffd6a0', '#2a0a20', 0.45));
      mesh(BOX(14, 0.2, 25), M('#7f1d1d', { rough: 0.95 }), 0, -0.1, -12.5, sc);
      for (const x of [-2.2, 2.2]) mesh(BOX(0.15, 0.02, 24), M('#facc15', { metal: 0.8, rough: 0.3, em: '#a16207', ei: 0.4 }), x, 0.01, -12.5, sc);
      for (const x of [-7.15, 7.15]) mesh(BOX(0.3, 5, 25), M('#2e1065', { rough: 0.7 }), x, 2.5, -12.5, sc);
      mesh(BOX(14, 5, 0.3), M('#2e1065', { rough: 0.7 }), 0, 2.5, -25.1, sc); mesh(BOX(14, 0.2, 25), M('#1e0a33', { rough: 0.8 }), 0, 5.05, -12.5, sc);
      const gold = M('#fbbf24', { metal: 0.9, rough: 0.25 }), screens = [];
      for (const side of [-1, 1]) for (let i = 0; i < 8; i++) { const m = new THREE.Group(); m.position.set(side * 5.6, 0, -3 - i * 2.4); m.rotation.y = -side * Math.PI / 2; sc.add(m);
        mesh(BOX(1.2, 1.9, 0.9), M('#1f2937', { metal: 0.4, rough: 0.4 }), 0, 0.95, 0, m); mesh(BOX(1.25, 0.25, 0.95), gold, 0, 2.0, 0, m);
        const sm = new THREE.MeshStandardMaterial({ color: '#000000', emissive: new THREE.Color().setHSL(R(), 0.9, 0.55), emissiveIntensity: 1.6 }); mesh(BOX(0.85, 0.6, 0.04), sm, 0, 1.35, 0.47, m); screens.push({ sm, h: R() });
        mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), gold, 0.68, 1.3, 0, m); mesh(new THREE.SphereGeometry(0.07, 8, 6), M('#ef4444', { em: '#ef4444', ei: 2 }), 0.68, 1.58, 0, m); }
      for (const x of [-3, 3]) for (const z of [-6, -15]) mesh(new THREE.CylinderGeometry(0.28, 0.32, 5, 14), gold, x, 2.5, z, sc);
      const table = new THREE.Group(); table.position.set(0, 0, -10.5); sc.add(table);
      mesh(new THREE.CylinderGeometry(1.4, 1.2, 0.9, 24), M('#5b3a1e', { rough: 0.6 }), 0, 0.45, 0, table); mesh(new THREE.CylinderGeometry(1.32, 1.32, 0.04, 24), M('#166534', { rough: 0.9 }), 0, 0.92, 0, table);
      const wheel = new THREE.Group(); wheel.position.y = 0.96; table.add(wheel);
      for (let i = 0; i < 12; i++) { const s = mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.05, 3, 1, false, (i / 12) * Math.PI * 2, Math.PI / 6), M(i % 2 ? '#b91c1c' : '#111827', { rough: 0.5 }), 0, 0, 0, wheel); s.position.y = 0.01; }
      mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.2, 10), gold, 0, 0.1, 0, wheel);
      const lights = [[0, 4.2, -5], [0, 4.2, -16]].map(([x, y, z]) => { const l = new THREE.PointLight('#ffd08a', 9, 14, 1.3); l.position.set(x, y, z); sc.add(l);
        for (let i = 0; i < 8; i++) mesh(new THREE.SphereGeometry(0.09, 8, 6), M('#fff7d6', { em: '#ffd08a', ei: 3 }), x + Math.cos(i * 0.785) * 0.7, y - 0.2, z + Math.sin(i * 0.785) * 0.7, sc);
        mesh(new THREE.TorusGeometry(0.7, 0.04, 6, 24), gold, x, y - 0.12, z, sc).rotation.x = Math.PI / 2; return l; });
      const neon = [mesh(BOX(6, 0.18, 0.06), M('#f472b6', { em: '#f472b6', ei: 3 }), 0, 3.6, -24.9, sc), mesh(BOX(6, 0.18, 0.06), M('#facc15', { em: '#facc15', ei: 3 }), 0, 3.1, -24.9, sc)];
      return { sc, tick: (t) => { wheel.rotation.y = t * 2.2; screens.forEach((s, i) => s.sm.emissive.setHSL((s.h + t * 0.15 + (Math.sin(t * 3 + i) > 0.95 ? 0.5 : 0)) % 1, 0.9, 0.55)); neon.forEach((n, i) => (n.material.emissiveIntensity = Math.sin(t * 5 + i * 1.6) > -0.3 ? 3 : 0.4)); lights.forEach((l, i) => (l.intensity = 9 + Math.sin(t * 2 + i) * 0.8)); } };
    },
    fish() {
      const sc = new THREE.Scene(), R = rng(41); sc.background = new THREE.Color('#8fd3ff'); sc.fog = new THREE.Fog('#c7ecff', 30, 130);
      sc.add(new THREE.HemisphereLight('#e6f6ff', '#2f6f5f', 0.95)); const sun = new THREE.DirectionalLight('#fff3d6', 1.5); sun.position.set(-6, 10, -8); sc.add(sun);
      const wg = new THREE.PlaneGeometry(140, 140, 48, 48); wg.rotateX(-Math.PI / 2); wg.translate(0, -0.55, -70);
      const water = mesh(wg, new THREE.MeshStandardMaterial({ color: '#1d8fc4', roughness: 0.12, metalness: 0.15, flatShading: true }), 0, 0, 0, sc);
      const wp = wg.attributes.position, base = Float32Array.from(wp.array);
      const plank = M('#a0703f', { rough: 0.85 });
      for (let i = 0; i < 18; i++) mesh(BOX(2.2, 0.1, 0.46), plank, 0, -0.05, -0.25 - i * 0.5, sc);
      for (const x of [-1.15, 1.15]) for (let z = -0.5; z > -9.5; z -= 2.2) mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.6, 8), M('#6b4423'), x, -0.6, z, sc);
      mesh(BOX(1.2, 0.08, 0.35), plank, 0.5, 0.45, -8.6, sc); for (const x of [0, 1]) mesh(BOX(0.08, 0.45, 0.3), plank, x, 0.22, -8.6, sc);   // bench
      const lampP = mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 6), M('#334155', { metal: 0.6 }), -1, 1.1, -6, sc); mesh(new THREE.SphereGeometry(0.12, 10, 8), M('#fff7d6', { em: '#fde68a', ei: 2 }), -1, 2.25, -6, sc); void lampP;
      const boat = new THREE.Group(); boat.position.set(5, -0.4, -15); boat.rotation.y = 0.6; sc.add(boat);
      const hull = mesh(new THREE.CylinderGeometry(0.9, 0.5, 0.6, 4, 1), M('#b45309', { rough: 0.7, flat: true }), 0, 0.2, 0, boat); hull.scale.set(1, 1, 2.2); hull.rotation.y = Math.PI / 4;
      mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6), M('#78350f'), 0, 1.5, 0, boat); const sail = mesh(new THREE.ConeGeometry(0.9, 2, 3), M('#f8fafc', { rough: 0.8, flat: true }), 0.35, 1.6, 0, boat); sail.scale.z = 0.1;
      const bob = mesh(new THREE.SphereGeometry(0.1, 10, 8), M('#ef4444', { em: '#7f1d1d', ei: 0.5 }), 0.6, -0.5, -12, sc);
      for (let i = 0; i < 10; i++) { const x = -70 + i * 15 + R() * 6, z = -95 - R() * 25, h = 10 + R() * 18; mesh(new THREE.ConeGeometry(h * 0.9, h, 6), M(i % 3 ? '#4b7f52' : '#6b7280', { flat: true, rough: 0.9 }), x, h / 2 - 0.6, z, sc); }
      mesh(new THREE.SphereGeometry(5, 20, 14), new THREE.MeshBasicMaterial({ color: '#fff3c4', fog: false }), -30, 26, -125, sc);
      const fishes = []; for (let i = 0; i < 4; i++) fishes.push({ x: -6 + R() * 12, z: -10 - R() * 20, ph: R() * 10, m: mesh(new THREE.SphereGeometry(0.18, 8, 6), M('#fbbf24', { em: '#92400e', ei: 0.4 }), 0, -2, 0, sc) });
      return { sc, tick: (t) => {
        for (let i = 0; i < wp.count; i++) { const x = base[i * 3], z = base[i * 3 + 2]; wp.array[i * 3 + 1] = base[i * 3 + 1] + Math.sin(x * 0.35 + t * 1.3) * 0.08 + Math.cos(z * 0.28 - t * 1.1) * 0.08; }
        wp.needsUpdate = true; wg.computeVertexNormals();
        boat.position.y = -0.4 + Math.sin(t * 1.2) * 0.08; boat.rotation.z = Math.sin(t * 0.9) * 0.06; bob.position.y = -0.48 + Math.sin(t * 2.4) * 0.04;
        for (const f of fishes) { const p = (t * 0.45 + f.ph) % 3; f.m.visible = p < 0.9; if (f.m.visible) { const u = p / 0.9; f.m.position.set(f.x + u * 1.5, -0.55 + Math.sin(u * Math.PI) * 0.9, f.z); f.m.rotation.z = (0.5 - u) * 2; } }
      } };
    },
    run() {
      const sc = new THREE.Scene(), R = rng(53); sc.background = new THREE.Color('#9ccbff'); sc.fog = new THREE.Fog('#e0f2fe', 25, 110);
      sc.add(new THREE.HemisphereLight('#f0f9ff', '#7da0c8', 1.0)); const sun = new THREE.DirectionalLight('#fff1d6', 1.4); sun.position.set(5, 12, 2); sc.add(sun);
      mesh(BOX(3, 0.3, 3), M('#fb923c', { rough: 0.6 }), 0, -0.15, -1.6, sc);
      for (let i = 0; i < 3; i++) mesh(BOX(3, 0.02, 0.25), M('#ffffff', { rough: 0.6 }), 0, 0.01, -0.5 - i * 1.1, sc);
      const COLS = ['#fb923c', '#f472b6', '#60a5fa', '#4ade80', '#facc15', '#c084fc'], plats = [];
      for (let i = 0; i < 13; i++) { const s = 1.3 + R() * 0.9, p = mesh(BOX(s, 0.35, s), M(COLS[i % COLS.length], { rough: 0.5 }), Math.sin(i * 1.3) * 3.2, -0.2 + i * 0.75, -4.6 - i * 2.7, sc); plats.push({ p, y: p.position.y, ph: R() * 6 }); }
      const bar = new THREE.Group(); bar.position.copy(plats[4].p.position); bar.position.y += 0.55; sc.add(bar); mesh(BOX(2.4, 0.15, 0.15), M('#ef4444', { em: '#7f1d1d', ei: 0.6 }), 0, 0, 0, bar);
      const flagAt = plats[7].p.position; mesh(new THREE.CylinderGeometry(0.04, 0.04, 2, 6), M('#e5e7eb', { metal: 0.6 }), flagAt.x, flagAt.y + 1.15, flagAt.z, sc);
      const flag = mesh(BOX(0.8, 0.5, 0.03), M('#22c55e', { em: '#16a34a', ei: 1.2 }), flagAt.x + 0.42, flagAt.y + 1.85, flagAt.z, sc);
      const top = plats[12].p.position, trophy = mesh(new THREE.TorusGeometry(0.4, 0.1, 8, 20), M('#fde047', { em: '#facc15', ei: 2, metal: 0.8 }), top.x, top.y + 1.2, top.z, sc);
      const clouds = []; for (let i = 0; i < 12; i++) { const cg = new THREE.Group(); cg.position.set(-30 + R() * 60, -8 + R() * 22, -8 - R() * 50); sc.add(cg); clouds.push(cg);
        for (let j = 0; j < 4; j++) mesh(new THREE.IcosahedronGeometry(1.2 + R() * 1.4, 1), M('#ffffff', { rough: 1, flat: true }), j * 1.6, R() * 0.7, R(), cg); }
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
    renderer.getDrawingBufferSize(_sz); const k = q >= 2 ? 0.7 : q === 1 ? 0.55 : 0.4, w = Math.max(64, Math.round(_sz.x * k)), h = Math.max(64, Math.round(_sz.y * k));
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
