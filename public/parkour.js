// 🏃 PARKOUR: the client (rules + course generator: shared/parkour.js as global PKR; server: parkour-server.js; design: PARKOUR-DESIGN.md).
// client.js creates this once:  pkMode = createParkourMode(ctx)  and calls
//   pkMode.enter(on)              when the server says you are in Parkour (me.inPkr) or not
//   pkMode.update(dt, now, t)     every frame while in Parkour (physics, camera, HUD)
//   pkMode.onMsg(m)               for every message whose t starts with 'pkr'
//   pkMode.click(button)          mouse: 0 = dash, 2 = grapple
//   pkMode.renderModal(body, me)  the 🏃 Parkour menu (key I)
//   pkMode.look()                 { fog, sky } of where you are (client.js sets fog + background)
// Everything is drawn at PK_ORIGIN, far from the world. Course coords: x right, y forward (start facing -y), z up.
// three.js: X = x, Y = z, Z = y (so yaw 0 looks down -y, like the rest of the game).
import * as THREE from 'three';
import { prop } from './models.js';
const K = window.PKR;
export const PK_ORIGIN = new THREE.Vector3(9000, 0, -9000);

export function createParkourMode(ctx) {
  const { S, send, el, fmt, sfx, scene, camera, setFov, moveFR, moveK, footsteps, disposeTree, $ } = ctx;
  const root = new THREE.Group(); root.position.copy(PK_ORIGIN); root.visible = false; scene.add(root);
  const world = new THREE.Group(); root.add(world); const fx = new THREE.Group(); root.add(fx);
  const P = K.PHYS;
  // V: everything about you and the course you are on
  const V = { on: false, place: 'hub', id: null, seed: 0, C: null, w: 0, ph: { ...P }, mv: {},
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ground: -1, coyote: 0, jbuf: 0, djUsed: false, dashUsed: false, dashT: 0, dashCd: 0, dashDir: [0, 0],
    grap: null, wallN: null, wallT: -9, wallBox: -1, T: 0, run: null, cp: null, hearts: 3, maxZ: 0, chunks: 0, look: null,
    meshes: [], coinM: [], gemM: [], ancM: [], crumble: new Map(), glass: new Set(), got: new Set(), gems: new Set(), done: false, result: null,
    tp: 5.4, cam: 1, landKick: 0, walk: 0, hudAt: 0, shake: 0, dead: 0, hint: '', portalAt: 0, aimA: -1, held: false, lastT: 0, killZ: -20 };
  /* camera views: d = distance (0 = first person), piv = height looked at, side = shoulder offset, tilt = extra look down, pit = fixed pitch, front = looks back at you */
  const CAMS = [{ n: 'First person', d: 0 }, { n: 'Behind', d: 5.4, piv: 2.15, side: 0, tilt: 0.22 }, { n: 'Over the shoulder', d: 3.6, piv: 1.95, side: 0.95, tilt: 0.12 },
    { n: 'Far chase', d: 9, piv: 2.6, side: 0, tilt: 0.38 }, { n: 'High view', d: 12, piv: 1.4, side: 0, pit: -0.82 }, { n: 'Front (look at yourself)', d: 4.2, piv: 1.9, side: 0, tilt: 0.18, front: true }];
  try { const c = +localStorage.getItem('pkCam'); if (c >= 0 && c < CAMS.length && localStorage.getItem('pkCam') != null) V.cam = c; } catch (e) {}
  let tab = 'worlds', board = null;

  // ---------------- helpers ----------------
  const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.54, metalness: 0.08, ...o });
  const glowM = (c, k = 1.4, o = {}) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: k, roughness: 0.35, metalness: 0.1, ...o });
  const BOX = new THREE.BoxGeometry(1, 1, 1), SPH = new THREE.SphereGeometry(1, 16, 12), CYL = new THREE.CylinderGeometry(1, 1, 1, 14), CONE = new THREE.ConeGeometry(1, 1, 12);
  const COIN = new THREE.CylinderGeometry(0.3, 0.3, 0.07, 18).rotateZ(Math.PI / 2), GEM = new THREE.OctahedronGeometry(0.38), RING = new THREE.TorusGeometry(0.55, 0.08, 8, 28);
  for (const g of [BOX, SPH, CYL, CONE, COIN, GEM, RING]) g.userData.keep = true;   /* shared: disposeTree skips them */
  const mesh = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, par = world) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, z, y); m.scale.set(sx, sz, sy); par.add(m); return m; };   /* course coords in, three.js out */
  const rnd = (a, b) => a + Math.random() * (b - a);
  /* a KayKit Platformer model (models.js PROPS pk*) at game coords (x, y, height z); never distance-culled */
  const kk = (par, key, x, y, z, o) => { const h = prop(par, key, x, z, y, o); h.userData.noCull = true; return h; };
  const pr = () => (S.me && S.me.pkr) || K.newPkr();
  const theme = (th) => K.WORLDS[Math.max(0, Math.min(K.WORLDS.length - 1, th | 0))];

  // ---------------- materials (per theme, per kind; made once) ----------------
  const matCache = new Map();
  function mats(th, k, role) {
    const key = th + k + (role || ''); if (matCache.has(key)) return matCache.get(key);
    const L = theme(th).look; let side = std(new THREE.Color(L.side).multiplyScalar(0.9), { roughness: 0.66, metalness: 0.06 }), top = std(L.top, { roughness: 0.4, metalness: 0.1 }), M;
    if (k === 'x') { const c = '#ef4444'; M = glowM(c, 1.7, { transparent: true, opacity: 0.92 }); }
    else if (k === 'b') { top = glowM('#22c55e', 1.6, { roughness: 0.25 }); side = std('#14532d', { roughness: 0.35, metalness: 0.32 }); M = [side, side, top, side, side, side]; }
    else if (k === 'c') { top = std(new THREE.Color(L.top).multiplyScalar(0.74), { roughness: 0.78 }); side = std('#78350f', { roughness: 0.82 }); M = [side, side, top, side, side, side]; }
    else if (k === 'i') { top = std('#e0f2fe', { metalness: 0.35, roughness: 0.07 }); side = std('#7dd3fc', { metalness: 0.25, roughness: 0.14, transparent: true, opacity: 0.86 }); M = [side, side, top, side, side, side]; }
    else if (k === 'v') { top = std('#27272a', { roughness: 0.42, metalness: 0.35 }); side = std('#3f3f46', { roughness: 0.45, metalness: 0.35 }); M = [side, side, top, side, side, side]; }
    else if (k === 'p') { const c = glowM('#a855f7', 0.95, { transparent: true, opacity: 0.85, roughness: 0.2 }); M = [c, c, c, c, c, c]; }
    else if (k === 'g') { M = new THREE.MeshStandardMaterial({ color: '#a5f3fc', transparent: true, opacity: 0.38, roughness: 0.06, metalness: 0.55, emissive: '#22d3ee', emissiveIntensity: 0.28 }); }
    else if (role === 'cp') { top = std('#facc15', { roughness: 0.28, metalness: 0.22, emissive: '#facc15', emissiveIntensity: 0.14 }); M = [side, side, top, side, side, side]; }
    else if (role === 'fin') { top = std('#f8fafc', { roughness: 0.24, metalness: 0.14, emissive: '#f8fafc', emissiveIntensity: 0.12 }); M = [side, side, top, side, side, side]; }
    else if (role === 'start') { top = std(L.acc, { roughness: 0.34, metalness: 0.18 }); M = [side, side, top, side, side, side]; }
    else M = [side, side, top, side, side, side];
    matCache.set(key, M); return M;
  }
  // a chevron texture for conveyors (scrolls the way the belt moves)
  const chevTex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#18181b'; g.fillRect(0, 0, 64, 64); g.strokeStyle = '#facc15'; g.lineWidth = 8; g.beginPath(); g.moveTo(14, 8); g.lineTo(44, 32); g.lineTo(14, 56); g.stroke(); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t; })();

  // ---------------- the hub: a plaza with practice pieces and three portals ----------------
  const HUB_PORTALS = [{ tab: 'worlds', name: '🗺️ Worlds', x: -9, y: -11, c: '#f97316' }, { tab: 'trials', name: '⏱️ Time Trials', x: 0, y: -13, c: '#38bdf8' }, { tab: 'endless', name: '🗼 Endless Spire', x: 9, y: -11, c: '#a855f7' }];
  function hubCourse() {
    const Pl = [], b = (x0, y0, z0, x1, y1, z1, k = 's', o = {}) => Pl.push({ b: [x0, y0, z0, x1, y1, z1], k, th: 0, ...o });
    b(-16, -16, -1, 16, 12, 0, 's', { role: 'hub' });
    // practice: stairs, a gap, a bounce pad and a pair of walls, a conveyor
    b(10, 2, 0, 13, 5, 0.8); b(10, 6, 0, 13, 9, 1.6); b(13.5, 6, 0, 16, 9, 2.4);
    b(-16, 3, 0, -13, 9, 1.0); b(-9.5, 3, 0, -6.5, 9, 1.0);
    b(-3, 6, 0, -1.4, 7.6, 0.12, 'b'); b(-4, 9.5, 0, 0, 12, 5);
    b(4, 5, 0, 4.6, 9, 6); b(7.4, 5, 0, 8, 9, 6);
    b(-14, -6, 0, -11, 0, 0.3, 'v', { cv: [0, 3] });
    for (const H of HUB_PORTALS) { b(H.x - 2.4, H.y - 0.4, 0, H.x - 1.8, H.y + 0.4, 4.6); b(H.x + 1.8, H.y - 0.4, 0, H.x + 2.4, H.y + 0.4, 4.6); b(H.x - 2.4, H.y - 0.4, 4.6, H.x + 2.4, H.y + 0.4, 5.2); }
    return { P: Pl, coins: [], gems: [], cps: [], anchors: [[6, -4, 6]], start: [0, 4, 0], fin: null, est: 0, minZ: -1, maxZ: 6, segZ: [], segAt: [], th: 0, hub: true };
  }

  // ---------------- building a course ----------------
  function clearWorld() { for (const c of [...world.children]) { world.remove(c); disposeTree(c); } for (const c of [...fx.children]) { fx.remove(c); disposeTree(c); } V.meshes = []; V.coinM = []; V.gemM = []; V.ancM = []; V.belts = []; V.flags = []; V.portals = []; V.anim = []; V.lava = null; }
  function addBox(i, q) {
    const [x0, y0, z0, x1, y1, z1] = q.b, w = x1 - x0, d = y1 - y0, h = z1 - z0, M = mats(q.th, q.k, q.role);
    const m = mesh(BOX, M, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, w, d, h); m.castShadow = q.k !== 'g' && q.k !== 'p'; m.receiveShadow = true; m.userData.q = q; V.meshes[i] = m;
    if (q.k === 'p') { const c = M[0].clone(); m.material = [c, c, c, c, c, c]; }   /* its own material: every phase block blinks on its own clock */
    if (q.mv || q.ph || q.k === 'c') V.anim.push(i);
    if (q.k === 'v' && q.cv) {   /* belt: a scrolling chevron sheet 2 cm above the top */
      const t = chevTex.clone(); t.needsUpdate = true; const sp = Math.hypot(q.cv[0], q.cv[1]) || 1, along = Math.abs(q.cv[0]) > Math.abs(q.cv[1]) ? w : d;
      t.repeat.set(along / 1.2, 1); const pl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.85 }));
      pl.rotation.x = -Math.PI / 2; pl.rotation.z = Math.atan2(-q.cv[1], q.cv[0]); pl.position.set((x0 + x1) / 2, z1 + 0.02, (y0 + y1) / 2);
      const ax = Math.abs(Math.cos(pl.rotation.z)) > 0.5; pl.scale.set(ax ? w * 0.94 : d * 0.94, ax ? d * 0.94 : w * 0.94, 1); world.add(pl); V.belts.push({ t, sp, m: pl, q });
    }
    if (q.role === 'cp') {   /* 🚩 a flag; turns green when it is your checkpoint */
      const px = x0 + 0.5, py = y0 + 0.5, red = kk(world, 'pkFlagR', px, py, z1, { ry: -Math.PI / 2 }), grn = kk(world, 'pkFlagG', px, py, z1, { ry: -Math.PI / 2 }); grn.visible = false;
      V.flags.push({ m: red, on: () => { red.visible = false; grn.visible = true; }, q, x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: z1 });
      const ring = mesh(new THREE.RingGeometry(1.2, 1.45, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.55, depthWrite: false }), (x0 + x1) / 2, (y0 + y1) / 2, z1 + 0.03); ring.renderOrder = 2;
    }
    if (q.role === 'fin') {   /* 🏁 the finish arch with a checker banner */
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, wide = w > 7;   /* the KayKit FINISH sign, scaled to the platform's width */
      kk(world, wide ? 'pkFinishW' : 'pkFinish', cx, cy, z1, { s: Math.min(1.3, Math.max(0.6, (w - 0.2) / (wide ? 9.4 : 5.4))) });
      const disc = mesh(new THREE.CircleGeometry(2.4, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.25, depthWrite: false }), cx, cy, z1 + 0.03); disc.renderOrder = 2;
    }
    if (q.k === 'x' && q.fire) m.material = glowM('#fb923c', 2.2, { transparent: true, opacity: 0.8 });
  }
  function addCoins(from = 0) { const C = V.C; for (let i = from; i < C.coins.length; i++) { if (V.got.has(i)) continue; const [x, y, z] = C.coins[i]; const m = mesh(COIN, coinMat, x, y, z); m.userData.i = i; V.coinM[i] = m; } }
  const coinMat = glowM('#fbbf24', 0.6, { metalness: 0.8, roughness: 0.25 }), gemMat = glowM('#22d3ee', 1.6, { metalness: 0.3, roughness: 0.1 }), ancMat = glowM('#22d3ee', 2.2), ancHot = glowM('#fde047', 3);
  function build() {
    clearWorld(); const C = V.C, L = theme(C.th).look;
    C.P.forEach((q, i) => addBox(i, q)); addCoins();
    C.gems.forEach(([x, y, z], i) => { if (V.gems.has(i)) return; if (V.gemHad && V.gemHad.has(i)) { V.gemM[i] = mesh(GEM, gemMat, x, y, z, 1, 1, 1.3); return; }   /* one you already have: the see-through ghost */
      const g = new THREE.Group(); g.position.set(x, z, y); world.add(g); kk(g, 'pkDiamond', 0, 0, -0.5); V.gemM[i] = g; });
    C.anchors.forEach(([x, y, z], i) => { const g = mesh(RING, ancMat, x, y, z); g.rotation.x = Math.PI / 2; mesh(SPH, ancMat, x, y, z, 0.18, 0.18, 0.18); V.ancM[i] = g; });
    if (C.hub) buildHub(); else backdrop(C.th, C.minZ, C.maxZ);
    V.killZ = C.minZ - 12; V.look = L;
  }
  function buildHub() {
    for (const H of HUB_PORTALS) {   /* a glowing sheet between the posts, and a sign */
      const sh = mesh(new THREE.PlaneGeometry(3.6, 4.6), new THREE.MeshBasicMaterial({ color: H.c, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }), H.x, H.y, 2.3); V.portals.push({ m: sh, H });
      const sp = ctx.cachedSprite(H.name, { color: '#ffffff', size: 56, scale: 0.9 }); const s2 = new THREE.Sprite(sp.material); s2.scale.copy(sp.scale); s2.position.set(H.x, 6.1, H.y); world.add(s2);
    }
    const sp = ctx.cachedSprite('🏃 PARKOUR PARK', { color: '#fde68a', size: 72, scale: 1.4 }); const s2 = new THREE.Sprite(sp.material); s2.scale.copy(sp.scale); s2.position.set(0, 8.5, -15); world.add(s2);
    const tips = [['Stairs: walk up', 11.5, 0.5], ['Wall pair: wall jump', 6, 4], ['Bounce pad', -2.2, 5], ['Conveyor', -12.5, -7], ['Gap jump', -9, 2]];
    for (const [t, x, y] of tips) { const q = ctx.cachedSprite(t, { color: '#e2e8f0', size: 40, scale: 0.55 }); const s3 = new THREE.Sprite(q.material); s3.scale.copy(q.scale); s3.position.set(x, 2.4, y); world.add(s3); }
    /* KayKit Platformer dressing around the plaza (visual only: none of it is solid) */
    for (const [x, y] of [[-15, -15], [15, -15], [15, -1], [-15.2, -9]]) kk(world, 'pkFlagY', x, y, 0, { ry: Math.random() * 6 });
    for (const [x, y] of [[-10.4, -6.4], [-10.4, -3.2], [-10.4, 0], [10.4, 1.4], [13.6, 1.4]]) kk(world, 'pkCone', x, y, 0);
    for (const H of HUB_PORTALS) kk(world, 'pkStar', H.x, H.y, 6.9, { ry: 0 });
    kk(world, 'pkArrow', -2.6, 0.6, 0, { ry: Math.PI + 0.5 }); kk(world, 'pkArrow', 2.6, 0.6, 0, { ry: Math.PI - 0.5 });
    kk(world, 'pkHoop', 15.2, -8, 0, { ry: Math.PI / 2 });
    for (const x of [-5, 5]) kk(world, 'pkBarrier', x, -15.4, 0);
    kk(world, 'pkArchY', 0, 1.8, 0);   /* a welcome arch just past the start (the middle is open) */
    for (const x of [-12, -9, 9, 12]) kk(world, 'pkRail', x, -15.6, 0);   /* padded rails along the back edge */
    kk(world, 'pkSignL', -12.5, 11.2, 0, { ry: 0 }); kk(world, 'pkSignR', 12.5, 11.2, 0, { ry: 0 });   /* faces into the plaza */
    for (const x of [-15.3, 15.3]) kk(world, 'pkFlagC', x, 11.2, 0, { ry: Math.random() * 6 });
    kk(world, 'pkHeart', -2, 10.75, 5.05);   /* on top of the tall block by the bounce pad */
    kk(world, 'pkPower', 14.75, 7.5, 2.45, { ry: -Math.PI / 2 });   /* on the top step of the stairs */
    backdrop(0, -1, 6);
  }
  /* what you see far away: city, factory, ice peaks, a lava sea or the stars */
  function backdrop(th, minZ, maxZ) {
    const id = theme(th).id, L = theme(th).look, z0 = minZ - 30, C = V.C;
    let cx = 0, cy = 0; if (C && C.P.length) { const a = C.P[0].b, b = C.P[C.P.length - 1].b; cx = (a[0] + b[3]) / 2; cy = (a[1] + b[4]) / 2; }
    const span = 420;
    if (id === 'ember') { const lava = mesh(new THREE.PlaneGeometry(span, span).rotateX(-Math.PI / 2), glowM('#ff5a1a', 1.1, { roughness: 0.6 }), cx, cy, minZ - 13); lava.userData.lava = 1; V.lava = lava; }
    else if (id !== 'rift') mesh(new THREE.PlaneGeometry(span, span).rotateX(-Math.PI / 2), std(L.ground), cx, cy, z0);
    const M1 = std(id === 'frost' ? '#f1f5f9' : id === 'rust' ? '#57534e' : id === 'ember' ? '#1c1917' : '#334155', { roughness: 0.78, metalness: 0.06 }), M2 = std(id === 'rust' ? '#7c2d12' : id === 'frost' ? '#bae6fd' : '#475569', { roughness: 0.74, metalness: 0.08 });
    for (let i = 0; i < 70; i++) {
      const a = (i / 70) * Math.PI * 2, r = rnd(60, 170), x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      if (id === 'roof') { const hgt = rnd(12, 48); mesh(BOX, i % 3 ? M1 : M2, x, y, z0 + hgt / 2, rnd(8, 18), rnd(8, 18), hgt); }
      else if (id === 'rust') { if (i % 2) { const hgt = rnd(20, 55); mesh(CYL, M2, x, y, z0 + hgt / 2, rnd(1.5, 3), rnd(1.5, 3), hgt); } else { const hgt = rnd(10, 26); mesh(BOX, M1, x, y, z0 + hgt / 2, rnd(10, 20), rnd(10, 20), hgt); } }
      else if (id === 'frost') { const hgt = rnd(30, 80); mesh(CONE, i % 4 ? M1 : M2, x, y, z0 + hgt / 2, rnd(14, 30), rnd(14, 30), hgt); }
      else if (id === 'ember') { const hgt = rnd(14, 60); mesh(CONE, M1, x, y, minZ - 13 + hgt / 2, rnd(4, 9), rnd(4, 9), hgt); }
      else { const s = rnd(2, 7); const m = mesh(new THREE.DodecahedronGeometry(1, 0), std(i % 2 ? '#312e81' : '#4c1d95', { flatShading: true }), x, y, rnd(minZ - 20, maxZ + 30), s, s, s * 0.7); m.rotation.set(rnd(0, 3), rnd(0, 3), 0); }
    }
    if (id === 'rift' || id === 'ember') {   /* stars / embers */
      const n = id === 'rift' ? 900 : 300, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, e = id === 'rift' ? rnd(-0.3, 1.2) : rnd(0, 0.8), r = 240; pos[i * 3] = cx + Math.cos(a) * Math.cos(e) * r; pos[i * 3 + 1] = (minZ + maxZ) / 2 + Math.sin(e) * r; pos[i * 3 + 2] = cy + Math.sin(a) * Math.cos(e) * r; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); world.add(new THREE.Points(g, new THREE.PointsMaterial({ color: id === 'rift' ? '#e0e7ff' : '#fdba74', size: id === 'rift' ? 1.2 : 0.9, sizeAttenuation: true, fog: false })));
    }
  }

  // ---------------- box state at the course clock ----------------
  const BB = [];   /* the current box of every course box (movers moved), reused each frame */
  function boxNow(i, T) {
    const q = V.C.P[i], b = BB[i] || (BB[i] = [0, 0, 0, 0, 0, 0]);
    if (q.mv) { const [dx, dy, dz, per, ph] = q.mv, s = Math.sin((T / per) * Math.PI * 2 + ph); for (let k = 0; k < 3; k++) { b[k] = q.b[k] + [dx, dy, dz][k] * s; b[k + 3] = q.b[k + 3] + [dx, dy, dz][k] * s; } }
    else for (let k = 0; k < 6; k++) b[k] = q.b[k];
    return b;
  }
  const phaseOn = (q, T) => { if (!q.ph) return true; const [per, on, off] = q.ph; return ((T + off) % per + per) % per < on; };
  const solidNow = (i, q, T) => {
    if (q.k === 'x') return false; if (q.k === 'p' && !phaseOn(q, T)) return false; if (q.k === 'g' && V.glass.has(i)) return false;
    if (q.k === 'c') { const c = V.crumble.get(i); if (c && T >= c.fall && T < c.down) return false; }
    return true;
  };
  let near = [];   /* boxes close enough to touch this frame */
  function findNear() {
    near = []; const C = V.C, r = 26;
    for (let i = 0; i < C.P.length; i++) { const b = C.P[i].b, mv = C.P[i].mv, pad = mv ? Math.abs(mv[0]) + Math.abs(mv[1]) + Math.abs(mv[2]) : 0;
      if (V.x > b[0] - r - pad && V.x < b[3] + r + pad && V.y > b[1] - r - pad && V.y < b[4] + r + pad && V.z > b[2] - r - pad && V.z < b[5] + r + pad) near.push(i); }
  }
  const over = (b, x, y, z) => x + P.R > b[0] && x - P.R < b[3] && y + P.R > b[1] && y - P.R < b[4] && z < b[5] - 0.001 && z + P.H > b[2] + 0.001;

  // ---------------- physics ----------------
  function die(why) {
    if (V.dead > 0 || V.done) return; V.dead = 0.6; sfx('hit'); V.shake = 1; ctx.flash && ctx.flash('#ef4444');
    if (V.place === 'end') { V.hearts--; if (V.hearts <= 0) { endEndless(); return; } }
    hintLine(why === 'fall' ? '💥 You fell! Back to your checkpoint.' : '🔥 Ouch! Back to your checkpoint.' + (V.place === 'end' ? ` ❤️ ${V.hearts} left` : ''));
  }
  function respawn() {
    const c = V.cp || V.C.start; V.x = c[0]; V.y = c[1]; V.z = c[2] + 0.02; V.vx = V.vy = V.vz = 0; V.ground = -1; V.grap = null; V.dashT = 0; V.djUsed = false; V.dashUsed = false; V.dead = 0;
    if (V.run) V.run.deaths++;
  }
  function step(dt) {
    const T = (V.T += dt), ph = V.ph, mv = V.mv, C = V.C, busy = ctx.modalOpen() || ctx.typing() || !!V.result;
    // where you want to go
    const [fw, rt] = busy ? [0, 0] : moveFR(), yaw = S.cam.yaw; let ix = -Math.sin(yaw) * fw + Math.cos(yaw) * rt, iy = -Math.cos(yaw) * fw - Math.sin(yaw) * rt; const il = Math.hypot(ix, iy); if (il > 1) { ix /= il; iy /= il; }
    const gq = V.ground >= 0 ? C.P[V.ground] : null, walk = S.keys.shift, top = (walk ? ph.RUN * 0.55 : ph.SPRINT) * (il > 0 ? moveK() : 1);
    // ride what you stand on
    if (gq && gq.mv) { const per = gq.mv[3], s0 = Math.sin(((T - dt) / per) * Math.PI * 2 + gq.mv[4]), s1 = Math.sin((T / per) * Math.PI * 2 + gq.mv[4]); V.x += gq.mv[0] * (s1 - s0); V.y += gq.mv[1] * (s1 - s0); V.z += gq.mv[2] * (s1 - s0); }
    if (gq && gq.cv) { V.x += gq.cv[0] * dt; V.y += gq.cv[1] * dt; }
    if (gq && gq.k === 'c') { const c = V.crumble.get(V.ground); if (!c || T >= c.down) { V.crumble.set(V.ground, { at: T, down: T + 0.55 + 3.2, fall: T + 0.55 }); sfx('dig', { vol: 0.4 }); } }
    V.dashCd = Math.max(0, V.dashCd - dt); V.coyote = Math.max(0, V.coyote - dt); V.jbuf = Math.max(0, V.jbuf - dt);
    if (V.dashT > 0) {   /* 💨 dashing: straight and level */
      V.dashT -= dt; V.vx = V.dashDir[0] * ph.DASH_V; V.vy = V.dashDir[1] * ph.DASH_V; V.vz = 0;
      if (Math.random() < 0.6) puff(V.x, V.y, V.z + 0.9, '#e0f2fe', 0.25);
    } else if (V.grap) {   /* 🪝 zipping to the anchor */
      const a = C.anchors[V.grap.a], dx = a[0] - V.x, dy = a[1] - V.y, dz = a[2] - 1.2 - V.z, d = Math.hypot(dx, dy, dz); V.grap.t += dt;
      if (d < 1.4 || V.grap.t > ph.GRAP_T) { V.grap = null; V.vz = Math.max(V.vz, 0) + 4.5; V.vx *= 0.75; V.vy *= 0.75; V.djUsed = false; V.dashUsed = false; }
      else { const k = ph.GRAP_V / d; V.vx += (dx * k - V.vx) * Math.min(1, dt * 9); V.vy += (dy * k - V.vy) * Math.min(1, dt * 9); V.vz += (dz * k - V.vz) * Math.min(1, dt * 9); }
    } else {
      const ice = gq && gq.k === 'i', acc = V.ground >= 0 ? (ice ? ph.ICE_ACC : ph.ACC) : ph.AIR_ACC, tx = ix * top, ty = iy * top;
      const ax = tx - V.vx, ay = ty - V.vy, al = Math.hypot(ax, ay), mx = acc * dt; if (al > mx) { V.vx += (ax / al) * mx; V.vy += (ay / al) * mx; } else { V.vx = tx; V.vy = ty; }
      if (V.ground < 0) {
        V.vz -= ph.G * dt;
        const gliding = mv.glide && V.held && V.vz < 0 && !busy && (V.djUsed || !mv.dj);   /* hold Space after your double jump */
        if (gliding) { V.vz = Math.max(V.vz, ph.GLIDE_VZ); const hs = Math.hypot(V.vx, V.vy); if (il > 0 && hs < ph.GLIDE_V) { V.vx += ix * 12 * dt; V.vy += iy * 12 * dt; } V.gliding = true; } else V.gliding = false;
        const onWall = V.wallN && T - V.wallT < 0.08 && mv.wj; if (onWall && V.vz < P.SLIDE_VZ && il > 0 && ix * V.wallN[0] + iy * V.wallN[1] < -0.2) { V.vz = P.SLIDE_VZ; if (Math.random() < 0.3) puff(V.x - V.wallN[0] * 0.3, V.y - V.wallN[1] * 0.3, V.z + 1.2, '#d6d3d1', 0.2); }
        V.vz = Math.max(V.vz, P.MAXFALL);
      }
    }
    // jumps (buffered a moment, so an early press still counts)
    if (V.jbuf > 0 && !V.dashT) {
      const wall = mv.wj && V.ground < 0 && V.wallN && T - V.wallT < 0.14;
      if (V.ground >= 0 || V.coyote > 0) { V.vz = gq && gq.k === 'i' ? ph.JUMP * 0.96 : ph.JUMP; V.ground = -1; V.coyote = 0; V.jbuf = 0; sfx('jump'); V.run && V.run.t0 === null && startClock(); }
      else if (V.grap) { V.grap = null; V.vz = ph.JUMP; V.jbuf = 0; sfx('jump'); }
      else if (wall) { V.vz = P.WJUMP * (ph.JUMP / P.JUMP); V.vx = V.wallN[0] * P.WPUSH + V.vx * 0.3; V.vy = V.wallN[1] * P.WPUSH + V.vy * 0.3; V.djUsed = false; V.dashUsed = false; V.wallN = null; V.jbuf = 0; sfx('jump'); puff(V.x, V.y, V.z + 1, '#e7e5e4', 0.4); }
      else if (mv.dj && !V.djUsed) { V.vz = ph.DJUMP; V.djUsed = true; V.jbuf = 0; sfx('jump', { pitch: 1.25 }); for (let i = 0; i < 6; i++) puff(V.x, V.y, V.z + 0.1, '#ffffff', 0.35); }
    }
    // move, one axis at a time, out of anything solid
    const wasGround = V.ground >= 0; moveAxis(0, V.vx * dt, wasGround, T); moveAxis(1, V.vy * dt, wasGround, T); moveZ(V.vz * dt, T);
    if (V.ground < 0 && wasGround && V.vz <= 0.01) V.coyote = P.COYOTE;
    // hazards, falling, pick-ups, checkpoints, the finish
    for (const i of near) { const q = C.P[i]; if (q.k !== 'x' || (q.ph && !phaseOn(q, T))) continue; const b = boxNow(i, T); if (over(b, V.x, V.y, V.z)) { die('hazard'); return; } }
    if (V.z < V.killZ || (V.place === 'end' && V.cp && V.z < V.cp[2] - 16)) { die('fall'); return; }
    pickups();
    if (V.ground >= 0) { const q = C.P[V.ground];
      if (q.role === 'cp') { const c = [(q.b[0] + q.b[3]) / 2, (q.b[1] + q.b[4]) / 2, q.b[5]]; if (!V.cp || V.cp[0] !== c[0] || V.cp[1] !== c[1]) { V.cp = c; sfx('quest'); hintLine('🚩 Checkpoint!'); for (const f of V.flags) if (f.q === q) f.on(); } }
      if (q.role === 'fin' && V.run && !V.done) finish();
      if (V.place === 'end') { V.maxZ = Math.max(V.maxZ, V.z); growEndless(); }
      if (V.run && V.run.t0 === null && q.role !== 'start' && q.role !== 'hub') startClock();
    }
    if (V.place === 'hub') hubPortals();
  }
  function moveAxis(ax, d, grounded, T) {
    if (!d) return; if (ax === 0) V.x += d; else V.y += d;
    for (const i of near) { const q = V.C.P[i]; if (!solidNow(i, q, T)) continue; const b = boxNow(i, T); if (!over(b, V.x, V.y, V.z)) continue;
      if (grounded && b[5] - V.z <= P.STEP && b[5] - V.z > 0 && !blockedAt(V.x, V.y, b[5], T)) { V.z = b[5]; V.ground = i; continue; }   /* step up */
      if (q.k === 'g' && V.dashT > 0) { breakGlass(i, b); continue; }
      const lo = ax === 0 ? b[0] : b[1], hi = ax === 0 ? b[3] : b[4];
      if (d > 0) { if (ax === 0) V.x = lo - P.R - 1e-4; else V.y = lo - P.R - 1e-4; } else { if (ax === 0) V.x = hi + P.R + 1e-4; else V.y = hi + P.R + 1e-4; }
      if (ax === 0) V.vx = 0; else V.vy = 0;
      if (b[5] > V.z + 0.9) { V.wallN = ax === 0 ? [d > 0 ? -1 : 1, 0] : [0, d > 0 ? -1 : 1]; V.wallT = T; V.wallBox = i; }
    }
  }
  const blockedAt = (x, y, z, T) => near.some((i) => { const q = V.C.P[i]; return solidNow(i, q, T) && over(boxNow(i, T), x, y, z); });
  function moveZ(d, T) {
    const C = V.C; V.z += d; let landed = -1;
    for (const i of near) { const q = C.P[i]; if (!solidNow(i, q, T)) continue; const b = boxNow(i, T); if (!over(b, V.x, V.y, V.z)) continue;
      if (d <= 0 && V.z - d >= b[5] - 0.35) { V.z = b[5]; landed = i; }
      else if (d > 0 && V.z - d + P.H <= b[2] + 0.3) { V.z = b[2] - P.H; V.vz = Math.min(0, V.vz); }
      else if (d <= 0) { V.z = b[5]; landed = i; }
    }
    if (landed < 0 && V.vz <= 0) {   /* still standing? (a top just under your feet) */
      for (const i of near) { const q = C.P[i]; if (!solidNow(i, q, T)) continue; const b = boxNow(i, T);
        if (V.x + P.R > b[0] && V.x - P.R < b[3] && V.y + P.R > b[1] && V.y - P.R < b[4] && V.z - b[5] <= 0.06 && V.z - b[5] >= -0.02) { landed = i; V.z = b[5]; break; } }
    }
    if (landed >= 0) {
      const q = C.P[landed], hard = -V.vz;
      if (q.k === 'b') { V.vz = P.BOUNCE * Math.sqrt(V.ph.G / P.G); V.ground = -1; sfx('stomp'); V.djUsed = false; V.dashUsed = false; for (let i = 0; i < 10; i++) puff(V.x, V.y, V.z + 0.1, '#86efac', 0.5); return; }
      if (V.ground < 0 && hard > 4) { sfx('land'); V.landKick = Math.min(1, hard / 16); for (let i = 0; i < Math.min(8, hard / 2); i++) puff(V.x, V.y, V.z + 0.05, '#d6d3d1', 0.3); }
      V.ground = landed; V.vz = 0; V.djUsed = false; V.dashUsed = false;
    } else V.ground = -1;
  }
  function breakGlass(i, b) {
    V.glass.add(i); const m = V.meshes[i]; if (m) m.visible = false; sfx('break'); V.shake = 0.5;
    for (let k = 0; k < 26; k++) { const s = mesh(BOX, glassBit, rnd(b[0], b[3]), rnd(b[1], b[4]), rnd(b[2], b[5]), rnd(0.15, 0.4), rnd(0.05, 0.1), rnd(0.15, 0.4), fx); s.userData.v = [rnd(-3, 3) + V.dashDir[0] * 8, rnd(-3, 3) + V.dashDir[1] * 8, rnd(1, 5)]; s.userData.life = 1.2; s.userData.spin = rnd(-8, 8); }
  }
  const glassBit = new THREE.MeshStandardMaterial({ color: '#cffafe', transparent: true, opacity: 0.7, metalness: 0.6, roughness: 0.05 });
  function pickups() {
    const C = V.C, r = V.ph.PICK;
    for (let i = 0; i < C.coins.length; i++) { if (V.got.has(i)) continue; const c = C.coins[i]; if (Math.abs(c[0] - V.x) > r + 0.3 || Math.abs(c[1] - V.y) > r + 0.3) continue; if (c[2] < V.z - r || c[2] > V.z + P.H + r) continue;
      V.got.add(i); const m = V.coinM[i]; if (m) { m.userData.pop = 0.35; } sfx('cash', { vol: 0.7 }); }
    for (let i = 0; i < C.gems.length; i++) { if (V.gems.has(i) || V.gemHad && V.gemHad.has(i)) continue; const g = C.gems[i]; if (Math.hypot(g[0] - V.x, g[1] - V.y) > r + 0.4 || g[2] < V.z - 0.5 || g[2] > V.z + P.H + 0.6) continue;
      V.gems.add(i); const m = V.gemM[i]; if (m) m.userData.pop = 0.6; sfx('gem'); hintLine(`💎 Gem ${V.gems.size + (V.gemHad ? V.gemHad.size : 0)}/${C.gems.length}!`); for (let k = 0; k < 12; k++) puff(g[0], g[1], g[2], '#67e8f9', 0.6); }
  }
  // ---- moves you trigger ----
  function jumpPress() { if (!V.on || V.dead > 0) return; V.jbuf = P.BUFFER; V.held = true; }
  function dash() {
    if (!V.on || !V.mv.dash || V.dashCd > 0 || V.dashT > 0 || V.dead > 0 || V.result) return; if (V.ground < 0 && V.dashUsed) return;
    const yaw = S.cam.yaw; V.dashDir = [-Math.sin(yaw), -Math.cos(yaw)]; V.dashT = P.DASH_T; V.dashCd = V.ph.DASH_CD; if (V.ground < 0) V.dashUsed = true; V.grap = null;
    sfx('zap', { vol: 0.6 }); V.fovKick = 1; V.run && V.run.t0 === null && startClock();
  }
  function aimAnchor() {
    const C = V.C; if (!C || !C.anchors.length || !V.mv.grapple) return -1;
    const yaw = S.cam.yaw, pit = S.cam.look, f = [-Math.sin(yaw) * Math.cos(pit), -Math.cos(yaw) * Math.cos(pit), Math.sin(pit)];
    let best = -1, bs = 0.8; C.anchors.forEach((a, i) => { const dx = a[0] - V.x, dy = a[1] - V.y, dz = a[2] - (V.z + 1.4), d = Math.hypot(dx, dy, dz); if (d > V.ph.GRAP_RANGE || d < 1.5) return; const dot = (dx * f[0] + dy * f[1] + dz * f[2]) / d; if (dot > bs) { bs = dot; best = i; } });
    return best;
  }
  function grapple() {
    if (!V.on || V.dead > 0 || V.result) return; if (!V.mv.grapple) { if (V.C && V.C.anchors.length) hintLine('🔒 Grapple unlocks when you beat 4-8.'); return; }
    const a = aimAnchor(); if (a < 0) { hintLine('🪝 Look at a glowing anchor (in range) to grapple.'); return; }
    V.grap = { a, t: 0 }; V.dashT = 0; V.ground = -1; sfx('reel'); V.run && V.run.t0 === null && startClock();
  }

  // ---------------- runs ----------------
  function startClock() { if (V.run && V.run.t0 === null) V.run.t0 = performance.now(); }
  function setCourse(place, id, C, w) {
    V.place = place; V.id = id; V.C = C; V.w = w; V.T = 0; V.crumble.clear(); V.glass.clear(); V.got = new Set(); V.gems = new Set(); V.done = false; V.result = null; V.cp = null; V.maxZ = 0;
    V.ph = K.physFor(pr(), w); V.mv = K.moves(pr()); V.hearts = V.ph.hearts;
    V.gemHad = new Set(); if (place === 'lv') { const bits = (pr().gems || {})[id] || 0; for (let i = 0; i < 3; i++) if (bits & (1 << i)) V.gemHad.add(i); }
    BB.length = 0; build(); for (const i of V.gemHad) if (V.gemM[i]) { V.gemM[i].material = gemGhost; }
    V.x = C.start[0]; V.y = C.start[1]; V.z = C.start[2] + 0.02; V.vx = V.vy = V.vz = 0; V.ground = -1; V.grap = null; V.dashT = 0; S.cam.yaw = 0; S.cam.look = -0.12;
    V.run = place === 'hub' ? null : { t0: null, deaths: 0 };
    ctx.applyLook(look()); findNear(); showHud(place !== 'hub'); hideResult();
  }
  const gemGhost = new THREE.MeshStandardMaterial({ color: '#67e8f9', transparent: true, opacity: 0.3, emissive: '#22d3ee', emissiveIntensity: 0.4 });
  function goHub() { setCourse('hub', null, hubCourse(), 0); banner('🏃 Parkour Park', 'Walk into a portal, or press I for the menu. Space jump · Shift walk · F dash · E grapple · R checkpoint · V / F5 camera'); }
  function startLevel(id) { const L = K.levelById(id); if (!L) return; setCourse('lv', id, K.levelCourse(L), L.w); banner(`${K.WORLDS[L.w].icon} ${L.id} · ${L.name}`, `⭐ Star time ${K.starTime(V.C).toFixed(1)} s · 💎 3 gems · the clock starts when you leave the start pad`); }
  function startTrial(id) { const T = K.trialById(id); if (!T) return; setCourse('tr', id, K.trialCourse(T), T.w); const e = V.C.est; banner(`⏱️ ${T.name}`, K.MEDALS.map((M) => `${M.icon} ${(e * M.k).toFixed(1)} s`).join(' · ')); }
  function startEndless(seed) { V.seed = seed; V.chunks = 2; setCourse('end', 'end', K.endless(seed, 2, K.moves(pr())), 0); banner('🗼 Endless Spire', `Climb as high as you can · ❤️ ${V.hearts} hearts · a checkpoint every ${K.END_CHUNK} pieces`); }
  function growEndless() {
    const C = V.C; if (!C.chunks) return; const last = C.chunks[C.chunks.length - 1]; if (V.ground < last.at) return;
    const n = V.chunks + 1, C2 = K.endless(V.seed, n, V.mv), from = C.P.length, fromC = C.coins.length; V.chunks = n;
    C2.P.slice(from).forEach((q, k) => addBox(from + k, q)); V.C = C2; addCoins(fromC);
    C2.anchors.slice(C.anchors.length).forEach(([x, y, z], k) => { const g = mesh(RING, ancMat, x, y, z); g.rotation.x = Math.PI / 2; mesh(SPH, ancMat, x, y, z, 0.18, 0.18, 0.18); V.ancM[C.anchors.length + k] = g; });
    const th = C2.chunks[C2.chunks.length - 1].th; if (th !== V.endTh) { V.endTh = th; const W = theme(th); hintLine(`${W.icon} ${W.name} heights!`); ctx.applyLook(look()); }
    for (let k = 0; k < C2.chunks.length - 4; k++) { const ch = C2.chunks[k], nx = C2.chunks[k + 1]; for (let i = ch.at; i < nx.at; i++) if (V.meshes[i]) V.meshes[i].visible = false; }   /* far below: hide */
  }
  const runMs = () => (V.run && V.run.t0 !== null ? performance.now() - V.run.t0 : 0);
  function finish() {
    V.done = true; const ms = Math.round(runMs()); sfx('win'); V.fin = ms;
    send({ t: 'pkrFinish', ms, coins: [...V.got], gems: [...V.gems] }); hintLine('🏁 FINISH! ' + (ms / 1000).toFixed(2) + ' s');
  }
  function endEndless() { if (V.done) return; V.done = true; send({ t: 'pkrEnd', h: +V.maxZ.toFixed(2), chunk: V.chunks - 1, coins: [...V.got] }); sfx('drop'); }
  function quitRun() { if (V.place === 'end' && !V.done) endEndless(); else if (V.place !== 'hub') { send({ t: 'pkrQuit' }); goHub(); } }

  // ---------------- particles ----------------
  const puffGeo = new THREE.SphereGeometry(1, 6, 5); puffGeo.userData.keep = true;
  function puff(x, y, z, c, s) { const m = mesh(puffGeo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.8 }), x + rnd(-0.2, 0.2), y + rnd(-0.2, 0.2), z, s * rnd(0.5, 1), s * rnd(0.5, 1), s * rnd(0.5, 1), fx); m.userData.v = [rnd(-1, 1), rnd(-1, 1), rnd(0.5, 2)]; m.userData.life = 0.6; m.userData.fade = 1; }
  function tickFx(dt) {
    for (const m of [...fx.children]) { const u = m.userData; if (!u.life) continue; u.life -= dt; if (u.life <= 0) { fx.remove(m); if (u.fade) m.material.dispose(); continue; }
      m.position.x += u.v[0] * dt; m.position.z += u.v[1] * dt; m.position.y += u.v[2] * dt; if (u.spin) { u.v[2] -= 14 * dt; m.rotation.x += u.spin * dt; m.rotation.y += u.spin * dt; } if (u.fade) m.material.opacity = Math.max(0, u.life / 0.6) * 0.8; }
  }

  // ---------------- drawing each frame ----------------
  const rope = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: '#fde047' })); rope.visible = false; root.add(rope);
  function draw(dt, t) {
    const C = V.C, T = V.T;
    for (const i of V.anim) { const q = C.P[i], m = V.meshes[i]; if (!m || !m.visible && q.k !== 'c') continue;
      if (q.mv) { const b = boxNow(i, T); m.position.set((b[0] + b[3]) / 2, (b[2] + b[5]) / 2, (b[1] + b[4]) / 2); }
      if (q.k === 'p') { const on = phaseOn(q, T), [per, onT, off] = q.ph, tt = ((T + off) % per + per) % per, warn = on && onT - tt < 0.45; m.material[0].opacity = on ? (warn ? 0.35 + 0.4 * Math.abs(Math.sin(t * 30)) : 0.85) : 0.1; m.material[0].emissiveIntensity = on ? 0.9 : 0.15; }
      if (q.k === 'x' && q.ph) { const on = phaseOn(q, T); m.scale.y = on ? q.b[5] - q.b[2] : 0.15; m.position.y = on ? (q.b[2] + q.b[5]) / 2 : q.b[2] + 0.08; m.material.opacity = on ? 0.6 + 0.3 * Math.sin(t * 25) : 0.9; }
      if (q.k === 'c') { const c = V.crumble.get(i); const shake = c && T < c.fall ? 0.05 : 0, down = c && T >= c.fall && T < c.down; m.visible = !down; m.position.x = (q.b[0] + q.b[3]) / 2 + (shake ? rnd(-shake, shake) : 0); }
    }
    for (const B of V.belts) B.t.offset.x -= B.sp * dt / 1.2;
    for (const [i, m] of V.coinM.entries()) { if (!m) continue; if (m.userData.pop) { m.userData.pop -= dt; m.position.y += dt * 6; m.scale.setScalar(Math.max(0.01, m.userData.pop * 3)); if (m.userData.pop <= 0) { world.remove(m); V.coinM[i] = null; } } else m.rotation.y = t * 3 + i; }
    for (const [i, m] of V.gemM.entries()) { if (!m) continue; m.rotation.y = t * 1.8; m.position.y = C.gems[i][2] + Math.sin(t * 2 + i) * 0.15; if (m.userData.pop) { m.userData.pop -= dt; m.scale.setScalar(Math.max(0.01, m.userData.pop * 2)); if (m.userData.pop <= 0) { world.remove(m); V.gemM[i] = null; } } }
    const aim = V.grap ? V.grap.a : aimAnchor(); V.ancM.forEach((g, i) => { if (g) { g.material = i === aim ? ancHot : ancMat; g.rotation.z = t * (i === aim ? 4 : 1); } });
    for (const pt of V.portals || []) pt.m.material.opacity = 0.35 + 0.15 * Math.sin(t * 3 + pt.H.x);
    if (V.grap) { const a = C.anchors[V.grap.a], pos = rope.geometry.attributes.position; pos.setXYZ(0, V.x, V.z + 1.2, V.y); pos.setXYZ(1, a[0], a[2], a[1]); pos.needsUpdate = true; rope.visible = true; } else rope.visible = false;
    if (V.lava) V.lava.material.emissiveIntensity = 1 + 0.2 * Math.sin(t * 1.3);
    tickFx(dt);
  }
  function placeCamera(dt, t) {
    const sp = Math.hypot(V.vx, V.vy), CV = CAMS[V.cam] || CAMS[1], fpv = !CV.d;
    V.fovKick = Math.max(0, (V.fovKick || 0) - dt * 2.5); setFov(72 + Math.min(10, Math.max(0, sp - 8) * 1.4) + V.fovKick * 8);
    const ex = PK_ORIGIN.x + V.x, ey = V.z + P.EYE - V.landKick * 0.25, ez = PK_ORIGIN.z + V.y; V.landKick = Math.max(0, V.landKick - dt * 4);
    if (fpv) { camera.position.set(ex, ey + (V.ground >= 0 ? Math.abs(Math.sin(V.walk)) * 0.05 * Math.min(1, sp / 6) : 0), ez); camera.rotation.set(S.cam.look, S.cam.yaw, 0, 'YXZ'); }
    else {   /* third person: behind you, pulled in if a box is in the way */
      const yaw = S.cam.yaw + (CV.front ? Math.PI : 0), lk = CV.front ? -S.cam.look : S.cam.look, PIV = CV.piv; let d = CV.d;
      const pit = CV.pit != null ? CV.pit : Math.max(-1.2, Math.min(0.9, lk - CV.tilt));
      const bx = Math.sin(yaw) * Math.cos(pit), by = Math.cos(yaw) * Math.cos(pit), bz = -Math.sin(pit);
      const sx = Math.cos(S.cam.yaw) * CV.side, sy = -Math.sin(S.cam.yaw) * CV.side, ox = V.x + sx, oy = V.y + sy;   /* shoulder offset to the right */
      for (let k = 0.6; k <= d; k += 0.3) { const cx = ox + bx * k, cy = oy + by * k, cz = V.z + PIV + bz * k; if (near.some((i) => { const q = V.C.P[i]; if (!solidNow(i, q, V.T)) return false; const b = boxNow(i, V.T); return cx > b[0] - 0.1 && cx < b[3] + 0.1 && cy > b[1] - 0.1 && cy < b[4] + 0.1 && cz > b[2] - 0.1 && cz < b[5] + 0.1; })) { d = Math.max(0.6, k - 0.3); break; } }
      camera.position.set(ex + sx + bx * d, V.z + PIV + bz * d, ez + sy + by * d); camera.rotation.set(pit, yaw, 0, 'YXZ');
    }
    if (V.shake > 0) { V.shake = Math.max(0, V.shake - dt * 2.5); camera.rotation.x += (Math.random() - 0.5) * V.shake * 0.03; camera.rotation.y += (Math.random() - 0.5) * V.shake * 0.03; }
    const face = sp > 1 ? Math.atan2(-V.vy, V.vx) : Math.atan2(Math.cos(S.cam.yaw), -Math.sin(S.cam.yaw));
    ctx.drawMe(PK_ORIGIN.x + V.x, PK_ORIGIN.z + V.y, V.z, dt, t, !fpv, V.ground < 0 ? 0.6 : 0, face);
  }

  // ---------------- HUD ----------------
  function ensureHud() {
    if ($('pkrHud')) return;
    const hud = el('div', { id: 'pkrHud', class: 'hidden' }); document.body.append(hud);
    document.body.append(el('div', { id: 'pkrMoves' }), el('div', { id: 'pkrHint' }), el('div', { id: 'pkrBanner' }, el('div', { class: 'bb1' }), el('div', { class: 'bb2' })), el('div', { id: 'pkrSpeed' }), el('div', { id: 'pkrResult', class: 'hidden' }));
    const tb = el('div', { id: 'pkrTouch' }); const tbtn = (t, fn, cls = '') => { const b = el('button', { class: 'btn ' + cls }, t); b.addEventListener('touchstart', (e) => { e.preventDefault(); fn(true); }, { passive: false }); b.addEventListener('touchend', (e) => { e.preventDefault(); fn(false); }, { passive: false }); return b; };
    tb.append(tbtn('🪝', (d) => d && grapple()), tbtn('💨', (d) => d && dash()), tbtn('⬆️', (d) => { if (d) jumpPress(); else V.held = false; }, 'big'), tbtn('📷', (d) => d && toggleCam())); document.body.append(tb);
  }
  function showHud(on) { ensureHud(); $('pkrHud').classList.toggle('hidden', !on); }
  let hintTimer = 0;
  function hintLine(t) { ensureHud(); const h = $('pkrHint'); h.textContent = t; h.classList.remove('show'); void h.offsetWidth; h.classList.add('show'); clearTimeout(hintTimer); hintTimer = setTimeout(() => h.classList.remove('show'), 2600); }
  function banner(a, b) { ensureHud(); const B = $('pkrBanner'); B.children[0].textContent = a; B.children[1].textContent = b; B.classList.remove('show'); void B.offsetWidth; B.classList.add('show'); sfx('open'); }
  const sec = (ms) => (ms / 1000).toFixed(2) + ' s';
  function hud(now) {
    if (now - V.hudAt < 80) return; V.hudAt = now; ensureHud(); const C = V.C, h = $('pkrHud'), r = pr();
    if (V.place !== 'hub') {
      const name = V.place === 'lv' ? `${K.WORLDS[V.w].icon} ${V.id} · ${K.levelById(V.id).name}` : V.place === 'tr' ? `⏱️ ${K.trialById(V.id).name}` : '🗼 Endless Spire';
      const ms = V.done && V.fin ? V.fin : runMs(), star = V.place === 'lv' ? K.starTime(C) * 1000 : 0;
      const gems = V.place === 'lv' ? C.gems.map((_, i) => (V.gems.has(i) || V.gemHad.has(i) ? '💎' : '◇')).join('') : '';
      const parts = [el('div', { class: 'pk-n' }, name), el('div', { class: 'pk-t' + (star && ms > star ? ' over' : '') }, V.place === 'end' ? `${Math.floor(V.maxZ)} m` : sec(ms))];
      const sub = []; if (star) sub.push(`⭐ ${sec(star)}`); if (V.place === 'tr') { const e = C.est * 1000; sub.push(K.MEDALS.map((M) => `${M.icon} ${(e * M.k / 1000).toFixed(0)}`).join(' ')); }
      if (V.place === 'end') sub.push('❤️'.repeat(Math.max(0, V.hearts)) + ` · best ${Math.floor(r.end || 0)} m`);
      sub.push(`🪙 ${V.got.size}/${C.coins.length}`); if (gems) sub.push(gems);
      sub.push(`🏙️ +${Math.round((K.towerMult(r) - 1) * 100)}%`);
      parts.push(el('div', { class: 'pk-s' }, sub.join('  ·  ')));
      h.replaceChildren(...parts);
    }
    const mv = V.mv, M = $('pkrMoves'); const chip = (id, txt, ready, cd) => el('span', { class: 'pk-mv' + (ready ? '' : ' off') + (cd ? ' cd' : ''), style: cd ? `--cd:${cd}` : '' }, txt);
    M.replaceChildren(...[chip('j', '⬆️ Jump', true), mv.dj ? chip('dj', '🦘 ' + (V.djUsed ? 'used' : 'Double'), !V.djUsed || V.ground >= 0) : null, mv.wj ? chip('wj', '🧱 Wall', !!(V.wallN && V.T - V.wallT < 0.14)) : null,
      mv.dash ? chip('dash', '💨 Dash', V.dashCd <= 0 && !(V.ground < 0 && V.dashUsed), V.dashCd > 0 ? (V.dashCd / V.ph.DASH_CD).toFixed(2) : 0) : null, mv.glide ? chip('gl', '🪂 Glide', !!V.gliding) : null, mv.grapple ? chip('gr', '🪝 Grapple', aimAnchor() >= 0) : null].filter(Boolean));
    $('pkrSpeed').style.opacity = Math.max(0, Math.min(0.55, (Math.hypot(V.vx, V.vy, V.vz) - 11) / 14)).toFixed(2);
  }
  // the result card
  function hideResult() { ensureHud(); $('pkrResult').classList.add('hidden'); V.result = null; }
  function showResult(m) {
    ensureHud(); V.result = m; const R0 = $('pkrResult'), r = pr(), btn = (t, fn, cls = '') => { const b = el('button', { class: 'btn ' + cls }, t); b.onclick = () => { sfx('click'); fn(); }; return b; };
    const rows = [];
    if (m.k === 'lv') {
      const L = K.levelById(m.id), idx = K.LEVEL_IDS.indexOf(m.id), next = K.LEVELS[idx + 1];
      rows.push(el('div', { class: 'pr-h' }, `${K.WORLDS[L.w].icon} ${L.id} · ${L.name}`), el('div', { class: 'pr-big' }, 'COURSE CLEAR!'));
      const st = el('div', { class: 'pr-stars' }); (m.stars || [1, 0, 0]).forEach((s, i) => { const sp = el('span', { class: 'pr-star' + (s ? ' on' : ''), style: `animation-delay:${0.25 + i * 0.35}s` }, s ? '⭐' : '☆'); st.append(sp); setTimeout(() => s && sfx('medal', { pitch: 1 + i * 0.2 }), 300 + i * 350); }); rows.push(st);
      rows.push(el('div', { class: 'pr-line' }, `⏱️ ${sec(m.ms)}${m.pb ? ' · NEW BEST!' : ''} · best ${sec(m.best)} · ⭐ under ${(m.star).toFixed(1)} s`), el('div', { class: 'pr-line small' }, `1 finish · 2 star time · 3 all 💎 gems (kept between runs)`));
      if (m.move) rows.push(el('div', { class: 'pr-move' }, `${K.MOVES[m.move].icon} NEW MOVE: ${K.MOVES[m.move].name}! ${K.MOVES[m.move].key}. ${K.MOVES[m.move].desc}`));
      if (m.world !== undefined) rows.push(el('div', { class: 'pr-move' }, `🏆 ${K.WORLDS[m.world].name} complete!${K.WORLDS[m.world + 1] ? ` ${K.WORLDS[m.world + 1].icon} ${K.WORLDS[m.world + 1].name} and the ⏱️ ${K.TRIALS[m.world].name} trial are open.` : ' Every world beaten!'}`));
      rows.push(el('div', { class: 'pr-line' }, `🪙 +${fmt(m.earned)} Run Coins (${m.coins} picked up) · 🏙️ tower +${Math.round((m.mult - 1) * 100)}%`));
      const bt = el('div', { class: 'pr-btns' }); if (next && K.levelOpen(r, next)) bt.append(btn(`▶ Next: ${next.id} ${next.name}`, () => send({ t: 'pkrStart', k: 'lv', id: next.id }), 'primary'));
      bt.append(btn('🔁 Retry (R)', () => send({ t: 'pkrStart', k: 'lv', id: m.id })), btn('🗺️ Menu', () => { hideResult(); goHub(); tab = 'worlds'; ctx.openModal('pkr'); }), btn('🏠 Park', () => { hideResult(); goHub(); })); rows.push(bt);
    } else if (m.k === 'tr') {
      const T = K.trialById(m.id), M = K.MEDALS[m.medal - 1];
      rows.push(el('div', { class: 'pr-h' }, `⏱️ ${T.name}`), el('div', { class: 'pr-big' }, M ? `${M.icon} ${M.name.toUpperCase()}!` : 'FINISHED'));
      rows.push(el('div', { class: 'pr-line' }, `⏱️ ${sec(m.ms)}${m.pb ? ' · NEW BEST!' : ''} · best ${sec(m.best)}`), el('div', { class: 'pr-line small' }, K.MEDALS.map((Q) => `${Q.icon} ${(m.est * Q.k).toFixed(1)} s`).join(' · ')));
      rows.push(el('div', { class: 'pr-line' }, `🪙 +${fmt(m.earned)} Run Coins · 🏙️ tower +${Math.round((m.mult - 1) * 100)}%`));
      rows.push(el('div', { class: 'pr-btns' }, btn('🔁 Retry (R)', () => send({ t: 'pkrStart', k: 'tr', id: m.id }), 'primary'), btn('⏱️ Trials', () => { hideResult(); goHub(); tab = 'trials'; ctx.openModal('pkr'); }), btn('🏠 Park', () => { hideResult(); goHub(); })));
    } else {
      rows.push(el('div', { class: 'pr-h' }, '🗼 Endless Spire'), el('div', { class: 'pr-big' }, `${Math.floor(m.h)} m${m.best ? ' · NEW BEST!' : ''}`));
      rows.push(el('div', { class: 'pr-line' }, `Best before: ${Math.floor(m.prev)} m · 🪙 +${fmt(m.earned)} Run Coins (${m.coins} picked up) · 🏙️ tower +${Math.round((m.mult - 1) * 100)}%`));
      rows.push(el('div', { class: 'pr-btns' }, btn('🔁 Climb again (R)', () => send({ t: 'pkrStart', k: 'end' }), 'primary'), btn('🏠 Park', () => { hideResult(); goHub(); })));
    }
    R0.replaceChildren(el('div', { class: 'pr-card' }, ...rows)); R0.classList.remove('hidden'); if (document.pointerLockElement) document.exitPointerLock();
  }

  // ---------------- input (captured before client.js sees it) ----------------
  function toggleCam(back) { V.cam = (V.cam + (back ? CAMS.length - 1 : 1)) % CAMS.length; try { localStorage.setItem('pkCam', V.cam); } catch (e) {} hintLine('📷 ' + CAMS[V.cam].n + '  (' + (V.cam + 1) + '/' + CAMS.length + ')'); }
  window.addEventListener('keydown', (e) => {
    if (!V.on || ctx.typing()) return; const k = e.key.toLowerCase();
    if (V.result && !ctx.modalOpen()) { if (k === 'r') { e.preventDefault(); e.stopPropagation(); const m = V.result; send(m.k === 'end' ? { t: 'pkrStart', k: 'end' } : { t: 'pkrStart', k: m.k, id: m.id }); return; } if (k === 'enter') { e.preventDefault(); e.stopPropagation(); const b = $('pkrResult').querySelector('.btn.primary'); if (b) b.click(); return; } }
    if (k === 'i' && !e.repeat) { e.preventDefault(); e.stopPropagation(); if (ctx.modalKind() === 'pkr') ctx.closeModal(); else if (!ctx.modalOpen()) ctx.openModal('pkr'); return; }
    if (ctx.modalOpen()) return;
    if (k === ' ') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) jumpPress(); return; }
    if (k === 'f') { e.preventDefault(); e.stopPropagation(); dash(); return; }
    if (k === 'e') { e.preventDefault(); e.stopPropagation(); grapple(); return; }
    if (k === 'r' && !e.repeat) { e.preventDefault(); e.stopPropagation(); if (V.place !== 'hub' && !V.done) { if (V.place === 'end') { die('fall'); } else respawn(); } else if (V.place === 'hub') respawn(); return; }
    if (k === 't' && !e.repeat && V.place !== 'hub' && V.place !== 'end') { e.preventDefault(); e.stopPropagation(); send({ t: 'pkrStart', k: V.place, id: V.id }); return; }
    if (e.key === 'F5' || (k === 'v' && !e.repeat)) { e.preventDefault(); e.stopPropagation(); toggleCam(e.shiftKey); }
  }, true);
  window.addEventListener('keyup', (e) => { if (V.on && e.key === ' ') { V.held = false; e.stopPropagation(); } }, true);
  function click(btn) { if (btn === 0) dash(); else if (btn === 2) grapple(); }

  // ---------------- hub portals ----------------
  function hubPortals() {
    const now = performance.now(); if (now < V.portalAt) return;
    for (const H of HUB_PORTALS) if (Math.abs(V.x - H.x) < 1.8 && Math.abs(V.y - H.y) < 0.7 && V.z < 4) { V.portalAt = now + 1500; V.y = H.y + 1.6; V.vy = 0; tab = H.tab; sfx('zap'); ctx.openModal('pkr'); if (H.tab !== 'worlds') send({ t: 'pkrBoard' }); return; }
  }

  // ---------------- the loop ----------------
  function update(dt, now, t) {
    if (!V.on || !V.C) return;
    if (V.dead > 0) { V.dead -= dt; if (V.dead <= 0) { if (V.place === 'end' && V.done) return; respawn(); } }
    else { findNear(); const sim = Math.min(dt, 0.1), n = Math.min(12, Math.ceil(sim / (1 / 120))), h = sim / n; for (let i = 0; i < n; i++) { step(h); if (V.dead > 0) break; } }
    const sp = Math.hypot(V.vx, V.vy); if (V.ground >= 0) { V.walk += sp * dt * 1.4; if (sp > 0.6) footsteps(sp * dt, sp > 9); }
    draw(dt, t); placeCamera(dt, t); hud(now);
  }
  function enter(on) {
    V.on = on; root.visible = on; ensureHud(); document.body.classList.toggle('parkour', on);
    if (on) { goHub(); } else { showHud(false); hideResult(); clearWorld(); V.C = null; ctx.drawMe(0, 0, 0, 0, 0, false, 0, 0); }
  }
  function look() { const L = (V.C && V.place === 'end' ? theme(V.endTh || 0) : theme(V.C ? V.C.th : 0)).look; return { sky: L.sky, fog: L.fog, dark: ['ember', 'rift'].includes(theme(V.C && V.place === 'end' ? V.endTh || 0 : V.C ? V.C.th : 0).id) }; }
  function onMsg(m) {
    if (m.t === 'pkrGo') { ctx.closeModal(); hideResult(); if (m.k === 'lv') startLevel(m.id); else if (m.k === 'tr') startTrial(m.id); else if (m.k === 'end') startEndless(m.seed); }
    else if (m.t === 'pkrResult') { setTimeout(() => showResult(m), m.k === 'end' ? 300 : 700); }
    else if (m.t === 'pkrBoard') { board = m; if (ctx.modalKind() === 'pkr') ctx.renderModal(); }
  }

  // ---------------- 🏃 the menu ----------------
  function renderModal(body0, me) {
    const body = el('div', { class: 'pkm' }); body0.append(body);
    const r = (me && me.pkr) || K.newPkr(), mvs = K.moves(r), b = (t, fn, cls = 'btn', dis = false) => { const x = el('button', { class: cls }, t); if (dis) x.disabled = true; x.onclick = () => { sfx('click'); fn(); }; return x; };
    const tabs = [['worlds', '🗺️ Worlds'], ['trials', '⏱️ Trials'], ['endless', '🗼 Endless'], ['shop', '🛒 Shop'], ['style', '🎽 Style'], ['moves', '📖 Moves']];
    const tPct = Math.round((K.towerMult(r) - 1) * 100), stPct = +(0.5 * (r.stars || 0)).toFixed(1), mdPct = +(0.4 * (r.med || 0)).toFixed(1), endPct = +(15 * Math.log10(1 + (r.end || 0) / 50)).toFixed(1);
    body.append(el('div', { class: 'pk-top' }, el('span', { class: 'pill' }, `🪙 ${fmt(r.coins)} Run Coins`), el('span', { class: 'pill' }, `⭐ ${r.stars} / ${K.LEVELS.length * 3}`), el('span', { class: 'pill' }, `🏅 ${r.med} medal tiers`), el('span', { class: 'pill' }, `🗼 ${Math.floor(r.end || 0)} m`), el('span', { class: 'pill', style: 'border-color:rgba(250,204,21,.55);color:#fde68a;font-weight:700' }, `🏙️ Tower +${tPct}%`)));
    body.append(el('div', { class: 'small muted', style: 'margin:-2px 0 8px' }, `Runner Mastery boosts every Tower ore sale permanently (+${tPct}% active: ⭐ +${stPct}% from stars · 🏅 +${mdPct}% from medals · 🗼 +${endPct}% from Spire).`));
    const tb = el('div', { class: 'tabs' }); for (const [k, l] of tabs) { const x = b(l, () => { tab = k; if (k === 'trials' || k === 'endless') send({ t: 'pkrBoard' }); ctx.renderModal(); }, 'btn' + (tab === k ? ' on' : '')); tb.append(x); } body.append(tb);
    const go = (m) => { send(m); };
    if (tab === 'worlds') {
      K.WORLDS.forEach((W, w) => {
        const open = K.worldOpen(r, w), lv = K.LEVELS.filter((L) => L.w === w), st = lv.reduce((a, L) => a + K.starsOf(r, L.id), 0);
        const grid = el('div', { class: 'pk-grid' });
        for (const L of lv) { const o = K.levelOpen(r, L), s = K.starsOf(r, L.id), rec = r.lv[L.id];
          const c = el('button', { class: 'pk-lv' + (o ? '' : ' lock') + (rec && rec.t ? ' done' : ''), title: o ? `Play ${L.id} ${L.name}` : 'Beat the level before it first' },
            el('div', { class: 'pk-id' }, o ? L.id : '🔒'), el('div', { class: 'pk-nm' }, L.name), el('div', { class: 'pk-st' }, '⭐'.repeat(s) + '☆'.repeat(3 - s)), el('div', { class: 'small muted' }, rec && rec.t ? sec(rec.t) : o ? 'new' : ''));
          if (o) c.onclick = () => { sfx('click'); go({ t: 'pkrStart', k: 'lv', id: L.id }); }; grid.append(c); }
        body.append(el('div', { class: 'card pk-world' + (open ? '' : ' lock') }, el('div', { class: 't' }, `${W.icon} ${W.name}  ·  ⭐ ${st}/24`), el('div', { class: 'small muted' }, open ? W.desc : `🔒 Beat ${w}-${K.PER_WORLD} to open. ${W.desc}`), grid));
      });
    } else if (tab === 'trials') {
      for (const T of K.TRIALS) { const o = K.trialOpen(r, T), C = K.trialCourse(T), best = r.tr[T.id], md = K.medalOf(T, best), top = (board && board.tr && board.tr[T.id]) || [];
        body.append(el('div', { class: 'card' + (o ? '' : ' lock') }, el('div', { class: 't' }, `⏱️ ${T.name}  ${md ? K.MEDALS[md - 1].icon : ''}`),
          el('div', { class: 'small' }, K.MEDALS.map((M) => `${M.icon} ${(C.est * M.k).toFixed(1)} s`).join(' · ') + (best ? ` · your best ${sec(best)}` : '')),
          top.length ? el('div', { class: 'pk-board' }, ...top.map((x, i) => el('div', {}, `${i + 1}. `, el('b', { style: `color:${x.c}` }, x.n), ` ${sec(x.v)}`))) : el('div', { class: 'small muted' }, 'No times yet: be the first!'),
          o ? b('▶ Race', () => go({ t: 'pkrStart', k: 'tr', id: T.id }), 'btn primary') : el('div', { class: 'small muted' }, `🔒 Beat ${T.w + 1}-${K.PER_WORLD} (${K.WORLDS[T.w].name}'s Gauntlet).`)));
      }
    } else if (tab === 'endless') {
      const o = K.endlessOpen(r), top = (board && board.end) || [], ph = K.physFor(r);
      body.append(el('div', { class: 'card' }, el('div', { class: 't' }, '🗼 The Endless Spire'), el('div', { class: 'small' }, `A course that never ends and keeps rising. It gets harder and changes look as you climb; it uses every move you own. ❤️ ${ph.hearts} hearts (more in the Shop), a checkpoint every ${K.END_CHUNK} pieces. Score: how high you get.`),
        el('div', { class: 'small' }, `Your best: ${Math.floor(r.end || 0)} m · runs: ${r.endRuns || 0} · coins: everything you pick up + 1 per 5 m + 15 per new 10 m record`),
        top.length ? el('div', { class: 'pk-board' }, ...top.map((x, i) => el('div', {}, `${i + 1}. `, el('b', { style: `color:${x.c}` }, x.n), ` ${Math.floor(x.v)} m`))) : null,
        o ? b('▶ Start climbing', () => go({ t: 'pkrStart', k: 'end' }), 'btn primary') : el('div', { class: 'small muted' }, '🔒 Beat level 1-3 first.')));
    } else if (tab === 'shop') {
      for (const id of K.UP_IDS) { const U = K.UPGRADES[id], l = K.upLv(r, id), c = K.upCost(id, l), need = U.need && !mvs[U.need];
        const curD = U.desc(l), nxtD = l < U.max ? U.desc(l + 1) : '';
        body.append(el('div', { class: 'card row' }, el('div', { class: 'grow' }, el('div', { class: 't' }, `${U.icon} ${U.name}  ·  ${l}/${U.max}`), el('div', { class: 'small' }, curD + (nxtD && nxtD !== curD ? ` → Next: ${nxtD}` : '')), need ? el('div', { class: 'small muted' }, `Needs ${K.MOVES[U.need].icon} ${K.MOVES[U.need].name} (beat ${K.MOVES[U.need].from})`) : null),
          l >= U.max ? el('span', { class: 'pill' }, 'MAX') : b(`🪙 ${fmt(c)}`, () => go({ t: 'pkrBuy', k: 'up', id }), 'btn primary', need || r.coins < c)));
      }
    } else if (tab === 'style') {
      const own = new Set((me.cos && me.cos.own) || []), list = Object.values(window.G.COS).filter((c) => c.pk).sort((a, b2) => a.pk - b2.pk);
      body.append(el('div', { class: 'small muted' }, 'Parkour-only cosmetics: never in crates. Buy them here, wear them from Style (G). Some need Parkour stars.'));
      for (const c of list) { const have = own.has(c.id), lockS = c.pkStars && r.stars < c.pkStars;
        body.append(el('div', { class: 'card row' }, el('span', { class: 'pk-sw', style: `background:${c.col}` }), el('div', { class: 'grow' }, el('div', { class: 't' }, `${window.G.SLOT_INFO[c.slot][0]} ${c.name}`), el('div', { class: 'small muted' }, `${c.rarity}${c.pkStars ? ` · needs ⭐ ${c.pkStars}` : ''}`)),
          have ? b('👕 Wear (Style)', () => ctx.openModal('style'), 'btn') : b(`🪙 ${fmt(c.pk)}`, () => go({ t: 'pkrBuy', k: 'cos', id: c.id }), 'btn primary', lockS || r.coins < c.pk)));
      }
    } else if (tab === 'moves') {
      body.append(el('div', { class: 'card' }, el('div', { class: 't' }, '🎮 Controls'), el('div', { class: 'small' }, 'WASD move (you sprint by default; hold Shift to walk) · Space jump · F / left click dash · E / right click grapple · hold Space while falling to glide · R back to your checkpoint · T restart · Esc give up · V or F5 change camera (Shift goes back: first person, behind, shoulder, far chase, high, front) · I this menu')));
      for (const id of K.MOVE_IDS) { const M = K.MOVES[id], have = mvs[id];
        body.append(el('div', { class: 'card row' + (have ? '' : ' lock') }, el('div', { class: 'pk-ic' }, M.icon), el('div', { class: 'grow' }, el('div', { class: 't' }, `${M.name}${have ? ' ✅' : ' 🔒'}`), el('div', { class: 'small' }, `${M.desc} (${M.key})`), el('div', { class: 'small muted' }, have ? 'Unlocked' : `Beat level ${M.from} to learn it`)))); }
    }
    if (V.place !== 'hub') body.append(el('div', { class: 'row' }, b(V.place === 'end' ? '🏳️ End this climb' : '🏳️ Give up this run', () => { ctx.closeModal(); quitRun(); }, 'btn')));
  }

  /* tests (scripts/shot-parkour.js): run the physics for sec seconds in 1/120 s steps, whatever the frame rate */
  function sim(sec) { const h = 1 / 120; for (let i = 0; i < Math.round(sec / h); i++) { if (V.dead > 0) { V.dead -= h; if (V.dead <= 0 && !(V.place === 'end' && V.done)) respawn(); continue; } if (i % 12 === 0) findNear(); step(h); } return { x: V.x, y: V.y, z: V.z, ground: V.ground }; }
  return { enter, update, onMsg, click, renderModal, look, get place() { return V.place; }, V, sim, jumpPress, dash, grapple, respawn };
}
