// 🎣 FISHING: the client (rules: shared/fish.js as global FISH; server: fish-server.js).
// client.js creates this once:  fishMode = createFishMode(ctx)  and calls
//   fishMode.enter(on)              when the server says you are fishing (me.inFish) or not
//   fishMode.update(dt, now, t)     every frame while fishing (moves you, draws everything, sets the camera)
//   fishMode.onMsg(m)               for 'ft' and every message whose t starts with 'fish'
//   fishMode.click(button)          mouse: 0 = cast / hook / SPACE in the fight, 2 = throw the harpoon
//   fishMode.renderModal(body, me)  the 🎣 Fishing menu (key I)
//   fishMode.look()                 { fog, sky } of the island you are on (client.js sets fog + background)
// Your spot is drawn at FISH_ORIGIN, far from the world. Instance coords: x right, y forward (water at y < 3); three.js z = y.
import * as THREE from 'three';
import { prop } from './models.js';
const F = window.FISH;
export const FISH_ORIGIN = new THREE.Vector3(-8000, 0, -8000);
const EYE = 1.6;

export function createFishMode(ctx) {
  const { S, send, el, fmt, toast, sfx, scene, camera, setFov, moveFR, moveK, footsteps, cachedSprite, disposeTree, $ } = ctx;
  const root = new THREE.Group(); root.position.copy(FISH_ORIGIN); root.visible = false; scene.add(root);
  const world = new THREE.Group(); root.add(world);
  const V = { on: false, zone: null, x: 0, y: 6, vx: 0, vy: 0, walk: 0, cast: null, ents: new Map(), dying: [], warns: [], parts: [], fly: [], hp: 100, mx: 100, lastMove: 0, lastHarp: 0, hurt: 0, water: null, waterBase: null, hot: [], hotAt: 0, hudAt: 0, prompt: '', lines: [] };
  let tab = 'gear';

  // ---------------- small helpers ----------------
  const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0.05, ...o });
  const glowM = (c, k = 1.2) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: k, roughness: 0.5 });
  const BOX = new THREE.BoxGeometry(1, 1, 1), SPH = new THREE.SphereGeometry(1, 16, 12), CYL = new THREE.CylinderGeometry(1, 1, 1, 12), CONE = new THREE.ConeGeometry(1, 1, 12);
  for (const g of [BOX, SPH, CYL, CONE]) g.userData.keep = true;   /* shared: disposeTree skips them */
  const mesh = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, par = world) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); par.add(m); return m; };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const zid = () => (S.me && S.me.fish && S.me.fish.zone) || 'harbor';
  const Z = () => F.zoneOf(V.zone || zid());

  // ---------------- the island ----------------
  function clearWorld() { world.remove(bobber); for (const c of [...world.children]) { world.remove(c); disposeTree(c); } V.water = null; V.hot = []; }
  function buildZone(id) {
    clearWorld(); V.zone = id; const Zn = F.zoneOf(id), L = Zn.look, lava = Zn.liquid === 'lava';
    // the water (or lava): a wavy plane, plus a darker deep layer under it
    const geo = new THREE.PlaneGeometry(130, 100, 64, 50); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, -22);
    const wm = lava ? new THREE.MeshStandardMaterial({ color: L.water, emissive: '#ff4a00', emissiveIntensity: 0.85, roughness: 0.55, flatShading: true })
      : new THREE.MeshStandardMaterial({ color: L.water, roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.88, flatShading: true });
    V.water = mesh(geo, wm, 0, 0, 0); V.waterBase = Float32Array.from(geo.attributes.position.array);
    mesh(new THREE.PlaneGeometry(130, 100).rotateX(-Math.PI / 2), std(L.deep, lava ? { emissive: '#5a1000', emissiveIntensity: 0.6 } : {}), 0, -1.4, -22);
    // land: the shore (the big first rectangle) is ground, the rest are piers on posts
    const plank = std(lava ? '#3f3a36' : id === 'marsh' ? '#5b4a33' : '#8b6a43'), plank2 = std(lava ? '#2f2b28' : id === 'marsh' ? '#4a3c29' : '#7a5b38'), post = std(lava ? '#1c1917' : '#5a4027');
    Zn.land.forEach(([a, b, c, d], i) => {
      const w = c - a, h = d - b, cx = (a + c) / 2, cy = (b + d) / 2;
      if (i === 0) { mesh(BOX, std(L.land), cx, -0.4, cy + 4, w + 40, 1.5, h + 8); mesh(BOX, std(L.land), cx, -0.9, cy - h / 2 - 1, w + 40, 0.8, 3).rotation.x = 0.25; return; }
      const along = h >= w, n = Math.max(1, Math.round((along ? h : w) / 0.5));
      for (let k = 0; k < n; k++) { const t0 = (k + 0.5) / n; const px = along ? cx : a + t0 * w, py = along ? b + t0 * h : cy; mesh(BOX, k % 2 ? plank : plank2, px, 0.32, py, along ? w : (w / n) * 0.92, 0.12, along ? (h / n) * 0.92 : h); }
      for (let px = a + 0.2; px <= c; px += Math.max(0.5, w - 0.4)) for (let py = b + 0.2; py <= d; py += 2.5) mesh(CYL, post, px, -0.6, py, 0.12, 2, 0.12);
    });
    decorate(id, Zn);
    for (let i = 0; i < 4; i++) { const ring = mesh(new THREE.RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: lava ? '#fde047' : '#fef08a', transparent: true, opacity: 0.75, depthWrite: false }), 0, 0.06, 0); ring.visible = false; ring.renderOrder = 3;
      const disc = mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: lava ? '#fde047' : '#fde68a', transparent: true, opacity: 0.16, depthWrite: false }), 0, 0.04, 0); disc.visible = false; disc.renderOrder = 2; V.hot.push({ ring, disc }); }
    bobber.visible = false; world.add(bobber);
  }
  function decorate(id, Zn) {
    const lava = Zn.liquid === 'lava';
    // far shores all around, so the water ends somewhere
    const far = std(id === 'harbor' ? '#4f7f4a' : id === 'marsh' ? '#3b4a33' : id === 'lagoon' ? '#3f9a5a' : '#231c19');
    for (let i = 0; i < 14; i++) { const a = -Math.PI * 0.95 + (i / 13) * Math.PI * 0.9, r = 70 + rnd(0, 10); const x = Math.cos(a) * r, y = Math.sin(a) * r * 0.75 - 18; const s = rnd(8, 16); mesh(lava ? CONE : SPH, far, x, lava ? s * 0.6 : -s * 0.35, y, s, lava ? s * 1.4 : s * 0.7, s); }
    if (id === 'harbor') {
      const wood = std('#7c5a3a'), roof = std('#9b2c2c'), white = std('#e7e5e4');
      mesh(BOX, wood, -10, 1.6, 9, 6, 3.2, 4); mesh(CONE, roof, -10, 4.2, 9, 4.6, 2, 3.4).rotation.y = Math.PI / 4;
      [[6, 5], [7.2, 5.4], [6.6, 6.6], [-4, 4.5]].forEach(([x, y], i) => prop(world, 'crate', x, 0.35, y, { ry: rnd(0, 1), h: 0.8 + (i % 2) * 0.12 }));   /* real crates and barrels (public/models) */
      for (const [x, y] of [[9, 6], [9.8, 6.8]]) prop(world, 'dBarrel', x, 0.35, y, { ry: rnd(0, 6), h: 1.05 });
      prop(world, 'tRope', 1.35, 0.38, -3.2, { ry: 0.3, s: 0.5 }); prop(world, 'tRope', 1.3, 0.5, -3.1, { ry: 1.4, s: 0.42 }); prop(world, 'tBucket', -1.4, 0.38, 0.6, { ry: 1 });   /* KayKit RPG Tools on the pier */
      prop(world, 'ccBench', -5.6, 0.35, 8.4, { ry: Math.PI }); prop(world, 'tLantern', 6, 1.15, 5, { h: 0.42 }); prop(world, 'tRope2', 8.4, 0.35, 4.4, { ry: 0.8, s: 0.55 }); prop(world, 'kdTrunk', -6.4, 0.35, 10.6, { ry: 0.3, h: 0.7 });   /* a bench by the hut, a lantern on the crates, a sea chest (KayKit) */
      for (const [x, y] of [[2.4, 2.5], [-2.4, -6], [2.4, -14]]) { mesh(CYL, std('#3f3f46'), x, 1.4, y, 0.06, 2.6, 0.06); mesh(SPH, glowM('#fde68a', 1.6), x, 2.8, y, 0.18, 0.22, 0.18); }
      const boat = new THREE.Group(); boat.position.set(-6, 0, -8); world.add(boat); mesh(BOX, white, 0, 0.25, 0, 1.6, 0.6, 4, boat); mesh(BOX, std('#1d4ed8'), 0, 0.6, 0, 1.7, 0.12, 4.1, boat); mesh(CYL, wood, 0, 2.2, 0.4, 0.06, 3.5, 0.06, boat);
      V.bob = boat;
    } else if (id === 'marsh') {
      const reed = std('#6b7f3a'), trunk = std('#3b2f22');
      for (let i = 0; i < 180; i++) { const x = rnd(-40, 40), y = rnd(-36, 3); if (F.onLand(id, x, y) || (Math.abs(x) < 7 && y > -20) || Math.random() < 0.4 && Math.abs(x) < 25) continue; const h = rnd(1.2, 2.6); mesh(CYL, reed, x, h / 2 - 0.3, y, 0.03, h, 0.03).rotation.z = rnd(-0.15, 0.15); }
      for (const [x, y] of [[-14, 6], [13, 7], [-20, -12], [22, -18], [-26, -28]]) { const h = rnd(5, 8); mesh(CYL, trunk, x, h / 2 - 0.5, y, 0.35, h, 0.35).rotation.z = rnd(-0.1, 0.1); for (let k = 0; k < 4; k++) mesh(CYL, trunk, x + rnd(-1, 1), h * rnd(0.55, 0.9), y + rnd(-1, 1), 0.08, rnd(1.5, 2.5), 0.08).rotation.set(rnd(-1, 1), 0, rnd(-1.2, 1.2)); }
      for (let i = 0; i < 40; i++) { const x = rnd(-30, 30), y = rnd(-30, -2); if (!F.isWater(id, x, y)) continue; mesh(new THREE.CircleGeometry(rnd(0.3, 0.6), 10).rotateX(-Math.PI / 2), std('#4d7c0f'), x, 0.07, y); }
      for (const [x, y] of [[-2.2, -11], [2.2, -11], [-11, 0], [11, -7]]) { mesh(CYL, std('#292524'), x, 1.2, y, 0.05, 2.2, 0.05); mesh(SPH, glowM('#bef264', 1.4), x, 2.3, y, 0.16, 0.2, 0.16); }
      mesh(BOX, std('#57534e'), 15, 1.4, 9, 4, 2.8, 3); mesh(new THREE.ConeGeometry(3, 1.6, 4), std('#44403c'), 15, 3.6, 9).rotation.y = Math.PI / 4;   /* 🪝 the Rigger's shack */
      prop(world, 'rFuelB', 12.2, 0.35, 9.8, { ry: 0.6, h: 0.9 }); prop(world, 'kdBarrels', -15.8, 0.35, 10.4, { ry: 0.4, h: 1.1 }); prop(world, 'tLantern', 12.7, 0.35, 8.1, { h: 0.45 });   /* drums and barrels by the shack (KayKit) */
    } else if (id === 'lagoon') {
      const trunk = std('#9a7b4f'), leaf = std('#22a34a', { side: THREE.DoubleSide });
      prop(world, 'pkBall', 4.8, 0.35, 7.2, { h: 0.55, ry: 1 }); prop(world, 'kdTrunk', -3.6, 0.35, 11, { ry: -0.4, h: 0.75 }); prop(world, 'kdCoinsM', -2.6, 0.35, 11.4, { ry: 1, h: 0.25 }); prop(world, 'fuChair', 7.0, 0.35, 7.6, { ry: Math.PI + 0.4, h: 0.95 });   /* a beach ball, a treasure chest with coins, a chair under the palms (KayKit) */
      for (const [x, y] of [[-10, 6], [-6, 9], [9, 5], [12, 9], [-13, 10]]) { const g = new THREE.Group(); g.position.set(x, 0, y); world.add(g); const h = rnd(5, 7), lean = rnd(-0.25, 0.25);
        for (let k = 0; k < 6; k++) mesh(CYL, trunk, lean * k * 0.5, (k + 0.5) * (h / 6), 0, 0.22 - k * 0.02, h / 6 + 0.05, 0.22 - k * 0.02, g);
        for (let k = 0; k < 7; k++) { const lf = mesh(new THREE.PlaneGeometry(0.9, 3.2), leaf, lean * 3, h, 0, 1, 1, 1, g); lf.rotation.set(-1.0, (k / 7) * Math.PI * 2, 0, 'YXZ'); lf.translateY(1.4); } }
      for (let i = 0; i < 60; i++) { const x = rnd(-34, 34), y = rnd(-32, -2); if (!F.isWater(id, x, y)) continue; mesh(new THREE.CircleGeometry(rnd(0.35, 0.7), 12).rotateX(-Math.PI / 2), std('#65a30d'), x, 0.07, y); if (Math.random() < 0.3) mesh(SPH, std('#f9a8d4'), x + 0.1, 0.18, y, 0.14, 0.1, 0.14); }
      for (let i = 0; i < 18; i++) { const x = rnd(-30, 30), y = rnd(-34, -6); if (!F.isWater(id, x, y)) continue; mesh(new THREE.DodecahedronGeometry(1), std(['#fb7185', '#f97316', '#e879f9'][i % 3]), x, -0.6, y, rnd(0.5, 1.2), rnd(0.6, 1.4), rnd(0.5, 1.2)); }
    } else {
      const rock = std('#292524', { flatShading: true }), crack = glowM('#ff7a1a', 2);
      for (let i = 0; i < 26; i++) { const x = rnd(-38, 38), y = rnd(-34, 2); if (!F.isWater(id, x, y) || Math.hypot(x, y + 6) < 10) continue; mesh(new THREE.DodecahedronGeometry(1), rock, x, rnd(0, 1), y, rnd(0.8, 2.4), rnd(0.8, 3), rnd(0.8, 2.4)).rotation.set(rnd(0, 3), rnd(0, 3), 0); }
      for (const [x, y] of [[-24, -36], [18, -38], [34, -26]]) { mesh(new THREE.PlaneGeometry(3, 18), glowM('#ff6a00', 1.8), x, 8, y); mesh(CONE, rock, x, 6, y - 2, 6, 18, 6); }
      for (const [x, y] of [[-6, 8], [7, 9], [-12, 6], [12, 5]]) { mesh(new THREE.ConeGeometry(0.6, 3.5, 5), rock, x, 1.6, y); mesh(BOX, crack, x, 0.2, y, 0.08, 0.02, 1.2); }
      for (const [x, y] of [[-2.6, -9], [2.6, -9], [-8.6, -2.2], [8.6, -11.6]]) mesh(SPH, glowM('#fb923c', 2.2), x, 1.0, y, 0.22, 0.22, 0.22);
      for (const x of [-3.4, 3.4]) prop(world, 'kdTorch', x, 0.35, 5.2, { h: 1.3 }); prop(world, 'tAnvil', 9.6, 0.35, 10.2, { ry: -0.5, h: 0.75 }); prop(world, 'rIronStack', -9.2, 0.35, 10.6, { ry: 0.3, h: 0.9 });   /* a smith's corner on the lava island (KayKit) */
    }
  }

  // ---------------- rod, line, bobber ----------------
  const rod = new THREE.Group(); rod.visible = false; camera.add(rod); rod.position.set(0.3, -0.42, -0.55); rod.rotation.set(-0.75, 0.1, -0.15);
  const rodMat = std('#7c5a3a'), rodTip = new THREE.Object3D(), rodSegs = [], metal = std('#a1a1aa', { metalness: 0.6, roughness: 0.3 });
  mesh(CYL, std('#292524'), 0, -0.1, 0, 0.035, 0.36, 0.035, rod); mesh(CYL, std('#57534e'), 0, 0.09, 0, 0.03, 0.04, 0.03, rod);   /* cork grip + collar */
  { let par = rod; const N = 6, L = 1.5 / N;   /* the blank: 6 segments, each a child of the last, so the rod can bend */
    for (let i = 0; i < N; i++) { const g = new THREE.Group(); g.position.set(0, i ? L : 0.1, 0); par.add(g); const r0 = 0.022 - (0.014 * i) / N, r1 = 0.022 - (0.014 * (i + 1)) / N;
      mesh(new THREE.CylinderGeometry(r1, r0, L, 8), rodMat, 0, L / 2, 0, 1, 1, 1, g); if (i % 2) mesh(new THREE.TorusGeometry(0.016, 0.004, 4, 10), metal, 0, L * 0.85, 0.018, 1, 1, 1, g); rodSegs.push(g); par = g; }
    rodTip.position.set(0, L, 0); par.add(rodTip); }
  const reel = new THREE.Group(); reel.position.set(0.06, 0.12, 0); rod.add(reel); mesh(CYL, metal, 0, 0, 0, 0.06, 0.05, 0.06, reel).rotation.z = Math.PI / 2; mesh(CYL, std('#e5e7eb'), 0, 0, 0, 0.045, 0.052, 0.045, reel).rotation.z = Math.PI / 2;
  const crank = new THREE.Group(); crank.position.x = 0.032; reel.add(crank); mesh(BOX, metal, 0.004, 0.032, 0, 0.01, 0.065, 0.01, crank); mesh(CYL, std('#18181b'), 0.018, 0.064, 0, 0.012, 0.03, 0.012, crank).rotation.z = Math.PI / 2;
  const ROD = { bend: 0, spin: 0, kx: 0, kz: 0 }, WIND = 260, PULL = { A: 1, D: -1, W: 0, S: 0, SPACE: 0 };
  const lineGeo = new THREE.BufferGeometry(); lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(26 * 3), 3));
  const lineMat = new THREE.LineBasicMaterial({ color: '#f5f5f4', transparent: true, opacity: 0.85 }), line = new THREE.Line(lineGeo, lineMat); line.frustumCulled = false; line.visible = false; scene.add(line);
  const bobber = new THREE.Group(); mesh(SPH, std('#dc2626'), 0, 0.07, 0, 0.11, 0.09, 0.11, bobber); mesh(SPH, std('#fafafa'), 0, -0.02, 0, 0.1, 0.07, 0.1, bobber); mesh(CYL, std('#18181b'), 0, 0.17, 0, 0.012, 0.12, 0.012, bobber);
  const spear = mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.2, 6).rotateX(Math.PI / 2), std('#d4d4d8', { metalness: 0.7, roughness: 0.3 }), 0, -10, 0, 1, 1, 1, root); spear.visible = false;
  function rodLook() { const f = S.me && S.me.fish, R = f && F.RODS[f.rod]; rodMat.color.set(R && R.lava ? (f.rod === 'pyreheart' ? '#f59e0b' : '#b91c1c') : f && ['legend', 'tidebreaker'].includes(f.rod) ? '#e5e7eb' : f && f.rod === 'champion' ? '#ca8a04' : '#7c5a3a'); if (R && R.lava) { rodMat.emissive.set('#7f1d1d'); rodMat.emissiveIntensity = 0.5; } else rodMat.emissiveIntensity = 0; }

  // ---------------- 🌧️ rain (rain + storm weather, not over lava) ----------------
  const RAIN_N = 700, rainPos = new Float32Array(RAIN_N * 6), rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: '#cbd5e1', transparent: true, opacity: 0.45 })); rain.frustumCulled = false; rain.visible = false; root.add(rain);
  for (let i = 0; i < RAIN_N; i++) { rainPos[i * 6] = rainPos[i * 6 + 3] = rnd(-25, 25); rainPos[i * 6 + 1] = rnd(0, 14); rainPos[i * 6 + 4] = rainPos[i * 6 + 1] + 0.45; rainPos[i * 6 + 2] = rainPos[i * 6 + 5] = rnd(-25, 25); }
  function stepRain(dt, wx) {
    const on = (wx === 'rain' || wx === 'storm') && Z().liquid !== 'lava'; rain.visible = on; if (!on) return; rain.position.set(V.x, 0, V.y); const sp = wx === 'storm' ? 22 : 15;
    for (let i = 0; i < RAIN_N; i++) { const o = i * 6; rainPos[o + 1] -= sp * dt; rainPos[o + 4] -= sp * dt; rainPos[o] += dt * 2; rainPos[o + 3] += dt * 2; if (rainPos[o + 1] < 0) { const x = rnd(-25, 25), z = rnd(-25, 25), y = rnd(10, 14); rainPos[o] = x; rainPos[o + 3] = x - 0.05; rainPos[o + 1] = y; rainPos[o + 4] = y + 0.45; rainPos[o + 2] = rainPos[o + 5] = z; } }
    rainGeo.attributes.position.needsUpdate = true;
    if (wx === 'storm' && Math.random() < dt * 0.12) { const fl = $('fishFlash'); if (fl) { fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go'); } setTimeout(() => sfx('rumble'), 400 + Math.random() * 900); }
  }
  // ---------------- particles ----------------
  const pGeo = new THREE.SphereGeometry(1, 6, 4); pGeo.userData.keep = true;
  function burst(x, y, z, color, n = 10, sp = 2.5, size = 0.07) { for (let i = 0; i < n && V.parts.length < 260; i++) { const m = new THREE.Mesh(pGeo, new THREE.MeshBasicMaterial({ color, transparent: true })); m.scale.setScalar(size * rnd(0.6, 1.4)); m.position.set(x, y, z); root.add(m); V.parts.push({ m, vx: rnd(-1, 1) * sp, vy: rnd(0.4, 1.4) * sp, vz: rnd(-1, 1) * sp, t: rnd(0.5, 0.9), g: 9 }); } }
  function stepParts(dt) { V.parts = V.parts.filter((p) => { p.t -= dt; if (p.t <= 0) { root.remove(p.m); p.m.material.dispose(); return false; } p.vy -= p.g * dt; p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt; p.m.material.opacity = Math.min(1, p.t * 2); return true; }); }

  // ---------------- sea creature models ----------------
  function makeCreature(k) {
    const C = F.CREATURES[k], g = new THREE.Group(), body = new THREE.Group(); g.add(body); const col = new THREE.Color(C.color), mats = [];
    const M = (c, o) => { const m = std(c, o); m.userData.e0 = '#' + m.emissive.getHexString(); mats.push(m); return m; }, main = M(col), dark = M(col.clone().multiplyScalar(0.6)), eyeM = M('#fef9c3', { emissive: '#fde047', emissiveIntensity: 0.8 });
    const P = (geo, m, x, y, z, sx, sy, sz) => mesh(geo, m, x, y, z, sx, sy, sz, body), segs = []; let anim = () => {};
    const eyes = (x, y, z, r = 0.07) => { P(SPH, eyeM, x, y, z, r, r, r); P(SPH, eyeM, -x, y, z, r, r, r); };
    switch (C.shape) {
      case 'squid': P(CONE, main, 0, 0.9, 0, 0.35, 0.9, 0.35); P(SPH, main, 0, 0.42, 0, 0.32, 0.3, 0.32); eyes(0.15, 0.45, 0.25);
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, t = P(CYL, dark, Math.cos(a) * 0.18, 0.1, Math.sin(a) * 0.18, 0.04, 0.6, 0.04); segs.push([t, a]); }
        anim = (t) => { for (const [s, a] of segs) s.rotation.set(Math.sin(t * 5 + a) * 0.5, 0, Math.cos(t * 5 + a) * 0.5); }; break;
      case 'walker': P(BOX, main, 0, 1.05, 0, 0.55, 0.7, 0.32); P(SPH, main, 0, 1.6, 0, 0.22, 0.24, 0.22); eyes(0.08, 1.64, 0.18, 0.045);
        { const la = P(BOX, dark, 0.38, 1.05, 0, 0.14, 0.62, 0.14), ra = P(BOX, dark, -0.38, 1.05, 0, 0.14, 0.62, 0.14), ll = P(BOX, dark, 0.14, 0.38, 0, 0.17, 0.66, 0.17), rl = P(BOX, dark, -0.14, 0.38, 0, 0.17, 0.66, 0.17);
          for (let i = 0; i < 4; i++) P(BOX, M('#3f6212'), rnd(-0.25, 0.25), rnd(0.8, 1.35), 0.17, 0.05, rnd(0.2, 0.45), 0.02);
          anim = (t, mv) => { const s = Math.sin(t * 7) * (mv ? 0.5 : 0.08); la.rotation.x = -s - 0.3; ra.rotation.x = s - 0.3; ll.rotation.x = s; rl.rotation.x = -s; }; } break;
      case 'crab': P(SPH, main, 0, 0.32, 0, 0.5, 0.22, 0.4); eyes(0.12, 0.58, 0.3, 0.05); P(CYL, dark, 0.12, 0.48, 0.3, 0.02, 0.15, 0.02); P(CYL, dark, -0.12, 0.48, 0.3, 0.02, 0.15, 0.02);
        for (let i = 0; i < 6; i++) { const sd = i < 3 ? 1 : -1, z = ((i % 3) - 1) * 0.2, l = P(CYL, dark, sd * 0.55, 0.18, z, 0.03, 0.45, 0.03); l.rotation.z = sd * 1.0; segs.push([l, i]); }
        { const c1 = P(SPH, main, 0.45, 0.4, 0.45, 0.18, 0.13, 0.22), c2 = P(SPH, main, -0.45, 0.4, 0.45, 0.18, 0.13, 0.22); anim = (t) => { c1.rotation.y = Math.sin(t * 4) * 0.4; c2.rotation.y = -Math.sin(t * 4) * 0.4; for (const [l, i] of segs) l.rotation.x = Math.sin(t * 12 + i) * 0.3; }; } break;
      case 'golem': P(BOX, main, 0, 1.1, 0, 0.9, 0.9, 0.6); P(BOX, dark, 0, 1.75, 0.05, 0.45, 0.4, 0.4); eyes(0.1, 1.78, 0.26, 0.06); P(BOX, dark, 0, 0.45, 0, 0.7, 0.5, 0.5);
        { const la = P(BOX, main, 0.65, 1.0, 0, 0.3, 0.9, 0.3), ra = P(BOX, main, -0.65, 1.0, 0, 0.3, 0.9, 0.3); for (let i = 0; i < 6; i++) P(SPH, M(C.hp > 100000 ? '#f97316' : '#a8a29e', C.hp > 100000 ? { emissive: '#ea580c', emissiveIntensity: 1.2 } : {}), rnd(-0.4, 0.4), rnd(0.8, 1.5), 0.3, 0.08, 0.08, 0.05);
          anim = (t, mv) => { la.rotation.x = Math.sin(t * 3) * (mv ? 0.5 : 0.1); ra.rotation.x = -Math.sin(t * 3) * (mv ? 0.5 : 0.1); }; } break;
      case 'eel': for (let i = 0; i < 8; i++) { const r = 0.22 - i * 0.02; segs.push(P(SPH, i % 2 ? dark : main, 0, 0.3, -i * 0.32, r, r, r * 1.3)); } eyes(0.1, 0.4, 0.15, 0.05);
        anim = (t) => { segs.forEach((s, i) => { s.position.x = Math.sin(t * 5 - i * 0.7) * 0.18 * (i / 4); s.position.y = 0.3 + Math.sin(t * 3 - i * 0.5) * 0.06; }); }; break;
      case 'frog': P(SPH, main, 0, 0.4, 0, 0.42, 0.32, 0.45); P(SPH, eyeM, 0.18, 0.72, 0.2, 0.1, 0.1, 0.1); P(SPH, eyeM, -0.18, 0.72, 0.2, 0.1, 0.1, 0.1); P(SPH, dark, 0.32, 0.2, -0.2, 0.18, 0.12, 0.3); P(SPH, dark, -0.32, 0.2, -0.2, 0.18, 0.12, 0.3);
        anim = (t, mv) => { body.position.y = mv ? Math.abs(Math.sin(t * 6)) * 0.35 : 0; }; break;
      case 'gator': P(BOX, main, 0, 0.3, 0, 0.6, 0.3, 1.4); P(BOX, dark, 0, 0.3, 0.95, 0.4, 0.2, 0.6); eyes(0.14, 0.48, 0.7, 0.05);
        for (let i = 0; i < 5; i++) segs.push(P(BOX, i % 2 ? main : dark, 0, 0.28, -0.8 - i * 0.3, 0.45 - i * 0.07, 0.22, 0.32)); anim = (t) => { segs.forEach((s, i) => { s.position.x = Math.sin(t * 4 - i * 0.6) * 0.1 * i; }); }; break;
      case 'shark': P(SPH, main, 0, 0.25, 0, 0.42, 0.36, 1.1); P(CONE, dark, 0, 0.75, -0.1, 0.14, 0.55, 0.32); { const tail = P(CONE, dark, 0, 0.3, -1.15, 0.08, 0.6, 0.3); tail.rotation.x = Math.PI / 2; eyes(0.22, 0.32, 0.75, 0.04); anim = (t) => { tail.rotation.z = Math.sin(t * 6) * 0.4; body.rotation.y = Math.sin(t * 3) * 0.08; }; } break;
      case 'slug': P(SPH, main, 0, 0.3, 0, 0.42, 0.32, 0.95); P(SPH, M('#fde047', { emissive: '#f59e0b', emissiveIntensity: 1 }), 0, 0.55, -0.2, 0.2, 0.08, 0.5); P(CYL, dark, 0.12, 0.65, 0.75, 0.025, 0.35, 0.025); P(CYL, dark, -0.12, 0.65, 0.75, 0.025, 0.35, 0.025); eyes(0.12, 0.84, 0.75, 0.05);
        anim = (t) => { body.scale.z = 1 + Math.sin(t * 3) * 0.08; }; break;
      case 'wisp': { const core = P(SPH, M(col, { emissive: col, emissiveIntensity: 1.2, transparent: true, opacity: 0.7 }), 0, 1.2, 0, 0.42, 0.5, 0.42); eyes(0.12, 1.28, 0.36, 0.06); for (let i = 0; i < 5; i++) segs.push(P(SPH, M(col, { emissive: col, emissiveIntensity: 0.8, transparent: true, opacity: 0.45 }), 0, 0.8 - i * 0.16, -0.1 - i * 0.1, 0.3 - i * 0.05, 0.3 - i * 0.05, 0.3 - i * 0.05));
        anim = (t) => { core.position.y = 1.2 + Math.sin(t * 2) * 0.12; segs.forEach((s, i) => { s.position.x = Math.sin(t * 3 - i) * 0.12; }); }; } break;
      case 'seal': P(SPH, main, 0, 0.35, 0, 0.42, 0.36, 0.85); P(SPH, main, 0, 0.6, 0.75, 0.3, 0.28, 0.3); eyes(0.12, 0.68, 1.0, 0.05); { const f1 = P(BOX, dark, 0.45, 0.2, 0.2, 0.35, 0.06, 0.18), f2 = P(BOX, dark, -0.45, 0.2, 0.2, 0.35, 0.06, 0.18); anim = (t) => { f1.rotation.z = Math.sin(t * 5) * 0.4; f2.rotation.z = -Math.sin(t * 5) * 0.4; }; } break;
      default: P(SPH, main, 0, 0.5, 0, 0.5, 0.5, 0.5);
    }
    if (C.boss) { const crown = M('#fde047', { emissive: '#f59e0b', emissiveIntensity: 1.4 }); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; P(CONE, crown, Math.cos(a) * 0.2, C.shape === 'eel' || C.shape === 'shark' || C.shape === 'slug' ? 0.85 : 2.1, Math.sin(a) * 0.2 + (C.shape === 'eel' ? 0.1 : 0), 0.05, 0.22, 0.05); } }
    g.scale.setScalar(C.sz);
    const bar = document.createElement('canvas'); bar.width = 128; bar.height = 18; const bt = new THREE.CanvasTexture(bar); const hb = new THREE.Sprite(new THREE.SpriteMaterial({ map: bt, depthTest: false, transparent: true })); const ui = Math.max(1, C.sz * 0.6) / C.sz; hb.scale.set(0.9 * ui, 0.1 * ui, 1); hb.position.y = (['walker', 'golem', 'wisp'].includes(C.shape) ? 2.2 : 1.3); hb.renderOrder = 10; g.add(hb);
    const lbl = cachedSprite(`${C.icon} ${C.name}${C.boss ? ' 👑' : ''}`, { color: C.boss ? '#fca5a5' : '#e2e8f0', size: 34, scale: 0.34, bill: true }); lbl.scale.multiplyScalar((0.22 * ui) / lbl.scale.y); lbl.position.y = hb.position.y + 0.2 * ui; lbl.renderOrder = 10; g.add(lbl);
    const drawBar = (hp, max) => { const c = bar.getContext('2d'); c.clearRect(0, 0, 128, 18); c.fillStyle = 'rgba(0,0,0,.65)'; c.fillRect(0, 0, 128, 18); c.fillStyle = hp / max > 0.5 ? '#22c55e' : hp / max > 0.2 ? '#f59e0b' : '#ef4444'; c.fillRect(2, 2, 124 * Math.max(0, hp / max), 14); bt.needsUpdate = true; };
    return { g, body, anim, mats, drawBar, k, C, flash: 0 };
  }

  // ---------------- enter / leave ----------------
  function enter(on) {
    V.on = on; root.visible = on; rod.visible = on; line.visible = false; document.body.classList.toggle('fishing', on);
    if (on) { const z0 = zid(); if (V.zone !== z0 || !V.water) buildZone(z0); V.cast = null; rodLook(); hud().classList.remove('hidden'); prompt('🖱️ Left click: cast at the water · Right click: 🔱 harpoon'); }
    else { V.fight = null; qte(false); hud().classList.add('hidden'); $('fishPrompt') && $('fishPrompt').classList.add('hidden'); for (const v of V.ents.values()) { root.remove(v.g); disposeTree(v.g); } V.ents.clear(); V.cast = null; bobber.visible = false; for (const w of V.warns) { root.remove(w.m); w.m.geometry.dispose(); } V.warns = []; }
  }
  const look = () => { const L = Z().look; return { fog: L.fog, sky: L.sky, lava: Z().liquid === 'lava' }; };

  // ---------------- input ----------------
  function aimPoint() {
    const cl = Math.cos(S.cam.look), dir = new THREE.Vector3(-Math.sin(S.cam.yaw) * cl, Math.sin(S.cam.look), -Math.cos(S.cam.yaw) * cl), o = new THREE.Vector3(V.x, EYE, V.y), f = S.me.fish, R = F.RODS[f.rod] || F.RODS.twig;   /* from the view angles (the camera matrix can lag a frame) */
    let hx, hy; if (dir.y < -0.02) { const t = -o.y / dir.y; hx = o.x + dir.x * t; hy = o.z + dir.z * t; } else { hx = o.x + dir.x * 99; hy = o.z + dir.z * 99; }
    const dx = hx - V.x, dy = hy - V.y, d = Math.hypot(dx, dy) || 1, k = Math.min(1, (R.range) / d); let x = V.x + dx * k, y = V.y + dy * k;
    if (!F.isWater(V.zone, x, y)) { for (let s = 1; s <= 12; s++) { const tx = V.x + (dx / d) * Math.min(R.range, d + s), ty = V.y + (dy / d) * Math.min(R.range, d + s); if (F.isWater(V.zone, tx, ty)) { x = tx; y = ty; break; } } }
    return F.isWater(V.zone, x, y) && Math.hypot(x - V.x, y - V.y) > 2 ? [x, y] : null;
  }
  function click(btn) {
    if (!V.on || !S.me || !S.me.fish) return;
    if (btn === 2) return harpoon();
    if (V.fight && !V.fight.done) return press('SPACE');
    if (V.cast && V.cast.state === 'wait') { send({ t: 'fishReel' }); V.cast.state = 'hook'; V.cast.reelAt = performance.now(); ROD.kx = 0.7; V.shake = 0.6; sfx('reel'); prompt(V.cast.bite && performance.now() >= V.cast.bite - F.REEL_EARLY ? '🎣 Hooked!' : ''); return; }
    if (V.cast) return;
    const f = S.me.fish, R = F.RODS[f.rod], lava = Z().liquid === 'lava';
    if (!!R.lava !== lava) return toast(lava ? '🔥 You need a lava rod here: Cinder Rod or better (🎣 menu, I).' : '💧 That is a lava rod: equip a water rod (🎣 menu, I).', 'bad');
    const p = aimPoint(); if (!p) return toast('🎯 Aim at the water (closer, or off the pier).', 'info');
    const tip = new THREE.Vector3(); rodTip.getWorldPosition(tip); tip.sub(FISH_ORIGIN);
    V.cast = { state: 'wind', t0: performance.now(), from: tip, x: p[0], y: p[1], bite: 0, wait: 0 }; bobber.visible = true; line.visible = true; lineMat.color.set('#f5f5f4'); sfx('click');   /* wind up; the throw (and fishCast) comes at the whip */
  }
  function harpoon() {
    const now = performance.now(); if (now - V.lastHarp < 1000 / F.harpoonRate) return; V.lastHarp = now;
    send({ t: 'fishHarpoon', yaw: +S.cam.yaw.toFixed(4), look: +S.cam.look.toFixed(4) }); sfx('gun', { kind: 'pistol' });
    const dir = new THREE.Vector3(); camera.getWorldDirection(dir); spear.visible = true; spear.userData = { t: 0, o: new THREE.Vector3(V.x + dir.x * 0.6, EYE - 0.15, V.y + dir.z * 0.6), d: dir.clone() }; spear.position.copy(spear.userData.o); spear.lookAt(spear.userData.o.clone().add(dir).add(FISH_ORIGIN));
    rod.rotation.x = -0.35;
  }

  // ---------------- messages ----------------
  function onMsg(m) {
    const now = performance.now();
    if (m.t === 'fishSpot') { if (V.zone !== m.zone || !V.water) buildZone(m.zone); V.x = m.x; V.y = m.y; S.cam.yaw = 0; S.cam.look = -0.12; V.cast = null; V.fight = null; qte(false); bobber.visible = false; line.visible = false; for (const v of V.ents.values()) { root.remove(v.g); disposeTree(v.g); } V.ents.clear();
      const Zn = F.zoneOf(m.zone); banner(`${Zn.icon} ${Zn.name.toUpperCase()}`, Zn.desc); }
    else if (m.t === 'fishLeft') {}
    else if (m.t === 'fishPos') { V.x = m.x; V.y = m.y; }
    else if (m.t === 'fishCast') { if (V.cast) { V.cast.wait = m.wait; V.cast.bite = now + m.wait; V.cast.hot = m.hot; V.cast.x = m.x; V.cast.y = m.y; } }
    else if (m.t === 'fishMiss') { if (V.cast) endCast(); prompt(m.why === 'early' ? '😬 Too early! Wait for the splash, then click.' : '🐟 It got away… click faster after the splash.'); sfx('error'); }
    else if (m.t === 'fishFight') { if (!V.cast) return; V.cast.state = 'fight'; V.fight = { plan: m.plan, kind: m.kind, t0: now, i: 0, res: [], miss: 0, done: false }; startQte(m.kind);
      if (V.auto) for (const st of m.plan.steps) setTimeout(() => press(st[0]), now + st[1] - performance.now()); }   /* test hook (scripts/shot-fishing.js): presses on the beat */
    else if (m.t === 'fishSnap') { if (V.cast && V.cast.state !== 'snap') snap(); V.fight = null; qte(false); prompt('💔 The line snapped! It got away…'); }
    else if (m.t === 'fishCatch') { V.fight = null; qte(false); if (V.cast && m.kind !== 'creature') land(m); else { if (V.cast) endCast(true); } showCatch(m); }
    else if (m.t === 'ft') { syncEnts(m.e); V.hp = m.hp; V.mx = m.mx; }
    else if (m.t === 'fishHits') { for (const [id, d, crit] of m.h) { const v = V.ents.get(id); if (!v) continue; v.flash = 0.15; popup(v.x, (v.C.sz || 1) * 1.6, v.y, (crit ? '💥 ' : '') + fmt(d), crit ? '#fde047' : '#ffffff'); burst(v.x, 0.8 * v.C.sz, v.y, '#e0f2fe', 6, 2); } if (m.h.length) sfx('hitmark'); }
    else if (m.t === 'fishKill') { const v = V.ents.get(m.id); if (v) { V.ents.delete(m.id); V.dying.push({ v, t: 0.7 }); burst(v.x, 0.7 * v.C.sz, v.y, v.C.color, 24, 3.5, 0.09); } sfx('kill'); line2(`${F.CREATURES[m.k].icon} ${F.CREATURES[m.k].name} defeated · +${fmt(m.xp)} XP · 🐚 ${fmt(m.sh)}${m.got.length ? ' · ' + m.got.join(', ') : ''}`, '#86efac'); }
    else if (m.t === 'fishHurt') { V.hurt = 0.35; sfx('hit'); }
    else if (m.t === 'fishShot') { const v = V.ents.get(m.from); if (v) { const b = new THREE.Mesh(pGeo, glowM(v.C.color, 2)); b.scale.setScalar(0.18); b.position.set(v.x, 1.2 * v.C.sz * 0.6, v.y); root.add(b); V.fly.push({ m: b, t: 0, a: b.position.clone(), b: new THREE.Vector3(V.x, EYE - 0.3, V.y) }); } }
    else if (m.t === 'fishWarn') { const g = new THREE.Mesh(new THREE.CircleGeometry(m.r, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.25, depthWrite: false })); g.position.set(m.x, F.onLand(V.zone, m.x, m.y) ? 0.42 : 0.1, m.y); g.renderOrder = 4; root.add(g); V.warns.push({ m: g, t: 0, ms: m.ms }); sfx('warn'); }
    else if (m.t === 'fishDied') { V.x = m.x; V.y = m.y; V.cast = null; V.fight = null; qte(false); bobber.visible = false; line.visible = false; for (const v of V.ents.values()) { root.remove(v.g); disposeTree(v.g); } V.ents.clear(); }
  }
  function endCast() { V.cast = null; bobber.visible = false; line.visible = false; if (V.landM) { root.remove(V.landM); disposeTree(V.landM); V.landM = null; } }
  function snap() { const C0 = V.cast; if (!C0) return; C0.state = 'snap'; C0.snapAt = performance.now(); line.visible = false; V.shake = 1; ROD.kx = 0.9; sfx('break'); burst(bobber.position.x, 0.2, bobber.position.z, '#f87171', 14, 2.5); }
  /* the catch jumps out of the water and flies to you (fish / trophy / chest / junk) */
  const FCOL = ['#94a3b8', '#60a5fa', '#f59e0b', '#34d399', '#f472b6', '#a78bfa', '#fb7185', '#22d3ee'];
  function catchModel(m) {
    const g = new THREE.Group(); root.add(g); const P = (geo, mat, x, y, z, sx, sy, sz) => mesh(geo, mat, x, y, z, sx, sy, sz, g);
    if (m.kind === 'treasure') { const wood = std('#7c4a1e'), gold = std('#facc15', { metalness: 0.7, roughness: 0.3, emissive: '#a16207', emissiveIntensity: 0.4 }); P(BOX, wood, 0, 0, 0, 0.42, 0.26, 0.3); P(BOX, wood, 0, 0.17, 0, 0.44, 0.1, 0.32); P(BOX, gold, 0, 0.05, 0, 0.45, 0.04, 0.33); P(BOX, gold, 0, 0.05, 0.16, 0.07, 0.08, 0.02); }
    else if (m.kind === 'junk') { const d = std('#44403c'); P(BOX, d, 0, 0.1, 0, 0.14, 0.26, 0.16); P(BOX, d, 0, -0.02, 0.1, 0.15, 0.1, 0.3); }
    else { const tro = m.kind === 'trophy', id = String(m.id || ''), col = tro ? ['#b45309', '#cbd5e1', '#facc15', '#67e8f9'][m.tier || 0] : FCOL[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % FCOL.length], k = tro ? 1.5 : 1;
      const main = std(col, tro ? { metalness: 0.5, roughness: 0.3, emissive: col, emissiveIntensity: m.tier >= 2 ? 0.6 : 0.2 } : { roughness: 0.4 }), fin = std(new THREE.Color(col).multiplyScalar(0.7));
      P(SPH, main, 0, 0, 0, 0.3 * k, 0.14 * k, 0.09 * k); P(SPH, std('#f8fafc'), 0, -0.04 * k, 0, 0.24 * k, 0.07 * k, 0.07 * k); const tail = P(CONE, fin, -0.36 * k, 0, 0, 0.13 * k, 0.18 * k, 0.03 * k); tail.rotation.z = Math.PI / 2;
      P(CONE, fin, 0, 0.15 * k, 0, 0.1 * k, 0.12 * k, 0.02 * k); P(SPH, std('#0f172a'), 0.2 * k, 0.04 * k, 0.07 * k, 0.025 * k, 0.025 * k, 0.02 * k); P(SPH, std('#0f172a'), 0.2 * k, 0.04 * k, -0.07 * k, 0.025 * k, 0.025 * k, 0.02 * k); g.userData.tail = tail; }
    return g;
  }
  function land(m) { const C0 = V.cast; C0.state = 'land'; C0.landAt = performance.now(); C0.lf = bobber.position.clone(); V.landM = catchModel(m); V.landM.position.copy(C0.lf); V.shake = 0.5; bobber.visible = false;
    burst(C0.lf.x, 0.2, C0.lf.z, Z().liquid === 'lava' ? '#fde047' : '#ffffff', 30, 3.4, 0.08); sfx('land'); if (m.perfect) setTimeout(() => { popup(V.x - Math.sin(S.cam.yaw) * 4.5, EYE + 0.9, V.y - Math.cos(S.cam.yaw) * 4.5, '✨ PERFECT', '#fde047'); sfx('sparkle'); }, 500); }
  // ---------------- 🎯 the fight: quick time prompts ----------------
  const KEYMAP = { KeyA: 'A', ArrowLeft: 'A', KeyD: 'D', ArrowRight: 'D', KeyW: 'W', ArrowUp: 'W', KeyS: 'S', ArrowDown: 'S', Space: 'SPACE' };
  addEventListener('keydown', (e) => { if (!V.on || !V.fight || V.fight.done || ctx.typing()) return; const k = KEYMAP[e.code]; if (!k) return; e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) press(k); }, true);
  const KEYTXT = { A: 'A', D: 'D', W: 'W', S: 'S', SPACE: '␣' };
  function qte(on) { const q = $('fishQte'); if (q) q.classList.toggle('hidden', !on); }
  function startQte(kind) {
    hud(); qte(true); prompt(''); V.shake = 0.8; ROD.kx = 0.5; sfx(kind === 'trophy' ? 'boss' : 'charge');
    $('fqKind').textContent = kind === 'trophy' ? '🏆 A TROPHY FISH!' : kind === 'treasure' ? '💰 Something heavy…' : '🐟 FISH ON!'; $('fishQte').dataset.kind = kind;
    if (kind === 'trophy') banner('🏆 TROPHY ON THE LINE', 'Hit every prompt: do not let it go!');
    $('fqWord').textContent = ''; qteBits();
  }
  function qteBits() { const F0 = V.fight; if (!F0) return; const P = F0.plan, left = P.miss - F0.miss, got = F0.res.filter(Boolean).length;
    $('fqLine').textContent = '🧵'.repeat(Math.max(0, left + 1)) + '✖️'.repeat(Math.max(0, Math.min(P.miss + 1, F0.miss))); $('fqProg').style.width = `${(got / P.steps.length) * 100}%`; $('fqFish').style.left = `${(got / P.steps.length) * 92}%`; }
  function word(t, cls) { const w = $('fqWord'); if (!w) return; w.textContent = t; w.className = 'qword ' + cls; void w.offsetWidth; w.classList.add('go'); }
  function press(key) {
    const F0 = V.fight; if (!F0 || F0.done) return; const P = F0.plan, st = P.steps[F0.i]; if (!st) return; const now = performance.now(), hit = F0.t0 + st[1];
    if (now < hit - st[2]) return;   /* not shown yet */
    const d = Math.abs(now - hit); if (key !== st[0]) return judge(0, 'WRONG KEY'); if (d <= P.perf) judge(2); else if (d <= P.win) judge(1); else judge(0, now < hit ? 'TOO EARLY' : 'TOO LATE');
  }
  function judge(h, why) {
    const F0 = V.fight, P = F0.plan, k = P.steps[F0.i][0]; F0.res.push(h); F0.i++;
    if (!h) { F0.miss++; V.shake = 0.9; ROD.kx = -0.25; word(why || 'MISS', 'bad'); sfx('error'); lineMat.color.set(F0.miss > P.miss ? '#ef4444' : F0.miss ? '#fca5a5' : '#f5f5f4'); }
    else { word(h === 2 ? 'PERFECT!' : 'GOOD', h === 2 ? 'perf' : 'good'); sfx(h === 2 ? 'hitmark' : 'click'); ROD.spin = 45; V.shake = Math.max(V.shake, 0.25);
      if (k === 'A') ROD.kz = 0.5; else if (k === 'D') ROD.kz = -0.5; else if (k === 'W' || k === 'SPACE') ROD.kx = 0.55; else ROD.kx = -0.3;
      burst(bobber.position.x, 0.15, bobber.position.z, h === 2 ? '#fde047' : '#ffffff', h === 2 ? 14 : 7, 2.2); }
    qteBits();
    if (F0.miss > P.miss || F0.i >= P.steps.length) { F0.done = true; V.lastRes = F0.res.slice(); send({ t: 'fishLand', hits: F0.res }); setTimeout(() => qte(false), 350);
      if (F0.miss > P.miss) snap(); else if (V.cast) { V.cast.state = 'landwait'; V.cast.reelAt = performance.now(); } }
  }
  function stepFight(now) {
    const F0 = V.fight; if (!F0 || F0.done) return; const P = F0.plan, st = P.steps[F0.i]; if (!st) return; const hit = F0.t0 + st[1], show = now >= hit - st[2];
    if (now > hit + P.win) return judge(0, 'TOO LATE');
    const z = $('fqZone'); z.classList.toggle('wait', !show); z.classList.toggle('on', show && Math.abs(now - hit) <= P.win);
    $('fqKey').textContent = show ? KEYTXT[st[0]] : '…'; $('fqHint').textContent = show ? F.FIGHT_HINT[st[0]] : 'Get ready…';
    $('fqShrink').style.transform = `scale(${show ? 1 + Math.max(0, (hit - now) / st[2]) * 0.8 : 1.8})`;
  }
  function syncEnts(list) {
    const seen = new Set();
    for (const [id, ki, x, y, hp, max, fa] of list) { seen.add(id); let v = V.ents.get(id); const k = F.CREATURE_IDS[ki]; if (!k) continue;
      if (!v) { v = makeCreature(k); v.x = x; v.y = y; v.tx = x; v.ty = y; v.hp = -1; v.g.position.set(x, -1, y); root.add(v.g); V.ents.set(id, v); burst(x, 0.2, y, Z().liquid === 'lava' ? '#fb923c' : '#e0f2fe', 22, 3); if (v.C.boss) sfx('boss'); else sfx('warn'); }
      v.tx = x; v.ty = y; v.fa = fa; if (hp !== v.hp) { v.hp = hp; v.max = max; v.drawBar(hp, max); } }
    for (const [id, v] of V.ents) if (!seen.has(id)) { V.ents.delete(id); root.remove(v.g); disposeTree(v.g); }
  }

  // ---------------- the HUD ----------------
  let _hud = null;
  function hud() {
    if (_hud) return _hud;
    _hud = el('div', { id: 'fishHud', class: 'panel hidden' }, el('div', { class: 'lh-t', id: 'fhZone' }, '🎣 FISHING'), el('div', { class: 'small', id: 'fhLv' }, ''), el('div', { class: 'fh-bar' }, el('div', { id: 'fhXp' })),
      el('div', { class: 'lh-e' }, '🐚 ', el('b', { id: 'fhShells' }, '0')), el('div', { class: 'fh-bar hp' }, el('div', { id: 'fhHp' })), el('div', { class: 'small', id: 'fhHpT' }, ''),
      el('div', { class: 'small', id: 'fhStats' }, ''), el('div', { class: 'small', id: 'fhSky' }, ''), el('div', { class: 'small', id: 'fhBait' }, ''),
      el('div', { class: 'lh-btns' }, el('button', { class: 'btn primary', onclick: () => ctx.openModal('fish') }, '🎣 Menu (I)'), el('button', { class: 'btn', onclick: () => { tab = 'crew'; ctx.openModal('fish'); } }, '⛵ Sail'), el('button', { class: 'btn danger', onclick: () => send({ t: 'fishLeave' }) }, '🚪 Leave (7)')),
      el('details', { class: 'howto small muted' }, el('summary', {}, '❓ How to play'), 'Left click casts at the water; when the bobber splashes, click to hook it. Then fight it: press the key (A D W S or Space) as each ring closes on the target. Perfects give bonus XP and Shells; too many misses snap the line. Sea creatures climb out instead: right click throws your 🔱 harpoon (it pierces 3). 🔆 Hotspots on the water give bonus stats.'));
    const pr = el('div', { id: 'fishPrompt', class: 'hidden' }), bn = el('div', { id: 'fishBanner' }), lines = el('div', { id: 'fishLines' }), vg = el('div', { id: 'fishHurt' }), flash = el('div', { id: 'fishFlash' });
    const touch = el('div', { id: 'fishTouch' }, el('button', { class: 'btn primary', onclick: () => click(0) }, '🎣'), el('button', { class: 'btn danger', onclick: () => click(2) }, '🔱'));
    const pad = el('div', { class: 'qpad' }, ...['A', 'W', 'S', 'D', 'SPACE'].map((k) => el('button', { class: 'btn', onpointerdown: (e) => { e.preventDefault(); press(k); } }, KEYTXT[k])));
    const q = el('div', { id: 'fishQte', class: 'hidden' }, el('div', { class: 'qtop' }, el('b', { id: 'fqKind' }, '🐟 FISH ON!'), el('span', { id: 'fqLine', title: 'Line strength: misses you can still make' }, '')),
      el('div', { class: 'qbar' }, el('div', { id: 'fqProg' }), el('span', { id: 'fqFish' }, '🐟')),
      el('div', { class: 'qzone', id: 'fqZone' }, el('div', { class: 'qring' }), el('div', { class: 'qshrink', id: 'fqShrink' }), el('div', { class: 'qkey', id: 'fqKey' }, '…')),
      el('div', { class: 'qhint', id: 'fqHint' }, ''), el('div', { class: 'qword', id: 'fqWord' }, ''), pad);
    document.body.append(_hud, pr, bn, lines, vg, flash, touch, q); return _hud;
  }
  function prompt(text) { const p = $('fishPrompt'); if (!p) return; V.prompt = text; p.textContent = text; p.classList.toggle('hidden', !text); p.classList.remove('pop'); void p.offsetWidth; p.classList.add('pop'); }
  function banner(a, b) { const n = $('fishBanner'); if (!n) return; n.innerHTML = ''; n.append(el('div', { class: 'bb1' }, a), el('div', { class: 'bb2' }, b)); n.classList.remove('show'); void n.offsetWidth; n.classList.add('show'); }
  function line2(text, color = '#e2e8f0') { const box = $('fishLines'); if (!box) return; const d = el('div', { style: `color:${color}` }, text); box.prepend(d); while (box.children.length > 5) box.lastChild.remove(); setTimeout(() => d.classList.add('fade'), 6000); setTimeout(() => d.remove(), 7000); }
  function popup(x, y, z, text, color) { const s = cachedSprite(text, { color, size: 40, scale: 0.4, bill: true }); s.position.set(x, y, z); s.renderOrder = 11; s.material = s.material.clone(); s.material.userData.keep = false; s.material.depthTest = false; s.material.transparent = true; root.add(s); V.fly.push({ pop: s, t: 0 }); }
  function showCatch(m) {
    const f = S.me.fish;
    if (m.kind === 'fish') { const I = F.ITEMS[m.id]; line2(`${I.icon} ${I.name} · +${fmt(m.xp)} XP${m.bonus ? ` · 🎁 +1 ${F.ITEMS[m.bonus].icon} ${F.ITEMS[m.bonus].name}` : ''}`); sfx('collect'); prompt(''); }
    else if (m.kind === 'junk') { const I = F.ITEMS[m.id]; line2(`🗑️ Junk: ${I.icon} ${I.name} · +${fmt(m.xp)} XP`, '#a8a29e'); sfx('drop'); prompt(''); }
    else if (m.kind === 'treasure') { const q = { good: '🟢 Good', great: '🔵 Great', outstanding: '🟣 OUTSTANDING' }[m.q]; line2(`💰 ${q} treasure! 🐚 ${fmt(m.sh)}${m.give.length ? ' · ' + m.give.join(', ') : ''} · +${fmt(m.xp)} XP`, '#fde68a'); sfx(m.q === 'good' ? 'cash' : 'lucky'); if (m.q !== 'good') banner(`💰 ${q.toUpperCase()} TREASURE`, m.give.join(' · ')); prompt(''); }
    else if (m.kind === 'trophy') { const T = F.TROPHIES[m.id], TT = F.T_TIERS[m.tier]; line2(`🏆 ${TT.icon} ${TT.name} ${T.name}! +${fmt(m.xp)} XP · 🐚 ${fmt(m.sh)}${m.first ? ' · NEW!' : ''}`, '#f0abfc'); sfx(m.tier >= 2 ? 'medal' : 'collect'); if (m.first || m.tier >= 2) banner(`${TT.icon} ${TT.name.toUpperCase()} ${T.name.toUpperCase()}`, m.first ? 'New in your Trophy book! (+1 max Health)' : 'Trophy catch!'); prompt(''); }
    else if (m.kind === 'creature') { const C = F.CREATURES[m.id]; line2(`⚠️ ${m.n > 1 ? 'DOUBLE HOOK! 2× ' : ''}${C.icon} ${C.name} rises from the ${Z().liquid}!`, '#fca5a5'); prompt('🔱 Right click to harpoon it!'); if (C.boss) banner(`${C.icon} ${C.name.toUpperCase()}`, 'A boss! Watch out for the red circles.'); }
    if (m.baitOut) toast(`🪱 Out of ${F.BAITS[m.baitOut].name}! Buy more in the 🎣 menu (I).`, 'info');
    void f;
  }
  function hudUpdate() {
    const now = performance.now(); if (now - V.hudAt < 250) return; V.hudAt = now; const me = S.me, f = me && me.fish; if (!f) return;
    if (V.rodK !== f.rod) { V.rodK = f.rod; rodLook(); }
    const lv = F.levelOf(f.xp), Zn = Z(), t = Date.now(), wx = F.weatherAt(t), ev = F.eventAt(t), hotHere = V.cast && V.cast.hot, S0 = F.stats(f, { zone: f.zone, weather: wx, ev, hot: hotHere });
    $('fhZone').textContent = `${Zn.icon} ${Zn.name.toUpperCase()}`;
    const a = F.XP_AT[lv], b = F.XP_AT[Math.min(F.MAX_LV, lv + 1)]; $('fhLv').textContent = lv >= F.MAX_LV ? `🎣 Fishing ${lv} (max)` : `🎣 Fishing ${lv} · ${fmt(f.xp - a)} / ${fmt(b - a)} XP`; $('fhXp').style.width = lv >= F.MAX_LV ? '100%' : `${Math.min(100, ((f.xp - a) / (b - a)) * 100)}%`;
    $('fhShells').textContent = fmt(Math.floor(f.shells)); $('fhHp').style.width = `${Math.max(0, (V.hp / V.mx) * 100)}%`; $('fhHpT').textContent = `❤️ ${fmt(V.hp)} / ${fmt(V.mx)} · 🛡️ ${Math.round(S0.def)} · 🔱 ${fmt(Math.round(S0.dmg * S0.dmgK * (1 + 0.02 * (lv - 1))))} dmg`;
    $('fhStats').textContent = `⚡ ${Math.round(Math.min(S0.fs, S0.cap))}${S0.fs > S0.cap ? ' (cap)' : ''}/${S0.cap} speed · 🦑 ${S0.scc.toFixed(1)}% · 🪝 ${S0.dhc.toFixed(1)}% · 💰 ${S0.tc.toFixed(1)}%${Zn.trophy ? ` · 🏆 ${S0.tfc.toFixed(1)}%` : ''} · 📘 +${Math.round(S0.fw)}%`;
    const W0 = F.WEATHER[wx], E = ev && F.EVENTS[ev]; $('fhSky').textContent = `${W0.icon} ${W0.name}${E ? ` · ${E.icon} ${E.name}!` : ` · next event ${Math.max(1, Math.round((F.nextEventAt(t) - t) / 60000))} min`}${hotHere ? ' · 🔆 in a Hotspot!' : ''}`;
    const B = f.bait && F.BAITS[f.bait]; $('fhBait').textContent = B && f.bag[f.bait] > 0 ? `${B.icon} ${B.name} ×${fmt(f.bag[f.bait])} (${B.desc})` : '🪱 No bait (buy some in the menu)';
  }

  // ---------------- every frame ----------------
  const tmpV = new THREE.Vector3();
  /* 🎣 the rod, every frame: a pose per cast state (wind-up, whip, nibble twitches, the bite bend, the fight pull, the lift), the blank bends, the crank spins */
  function animRod(dt, now, t, C0, spd) {
    const mv = Math.min(1, spd / 4), st = C0 && C0.state; let tx = -0.75, tz = -0.15 + Math.sin(t * 1.5) * 0.012, tb = 0.03 + Math.sin(t * 1.1) * 0.01, sp = 0, fast = 9;
    if (st === 'wind') { tx = 0.3; tb = -0.12; fast = 14; }
    else if (st === 'fly') { const k = (now - C0.t0) / 550; tx = k < 0.3 ? -1.35 : -0.95; tb = k < 0.3 ? 0.4 : 0.08; sp = -30; fast = 18; }
    else if (st === 'wait') { const bt = C0.bite ? now - C0.bite : -1e9; if (bt > -1700 && bt < 0) tb += Math.max(0, Math.sin(now / 85)) * 0.1 * (1 + bt / 1700); else if (bt >= 0 && bt < F.REEL_WINDOW) { tx = -0.95; tb = 0.42 + Math.sin(now / 40) * 0.07; } }
    else if (st === 'hook' || st === 'landwait') { tx = -0.3; tb = 0.5 + Math.sin(now / 35) * 0.05; sp = 22; fast = 16; }
    else if (st === 'fight') { const F0 = V.fight, P = F0 && F0.plan, s0 = F0 && !F0.done && P.steps[F0.i], k = s0 && now >= F0.t0 + s0[1] - s0[2] ? s0[0] : null; tx = -0.6; tb = 0.5 + Math.sin(t * 9) * 0.06 + (F0 ? F0.miss * 0.08 : 0); sp = 9;
      if (k === 'A' || k === 'D') tz = -0.15 - PULL[k] * 0.32; else if (k === 'W') { tx = -0.95; tb += 0.25; } else if (k === 'S') { tx = -0.4; tb -= 0.2; } else if (k === 'SPACE') tb += Math.sin(now / 25) * 0.07; }
    else if (st === 'land') { tx = -0.4; tb = 0.25; sp = 34; fast = 12; }
    else if (st === 'snap') { tx = -0.85; tb = -0.06; fast = 20; }
    const a = Math.min(1, dt * fast); rod.rotation.x += (tx + ROD.kx - rod.rotation.x) * a; rod.rotation.z += (tz + ROD.kz - rod.rotation.z) * a;
    ROD.bend += (tb - ROD.bend) * Math.min(1, dt * 12); for (let i = 0; i < rodSegs.length; i++) rodSegs[i].rotation.x = (-ROD.bend * (0.4 + i * 0.25)) / rodSegs.length;
    ROD.spin += (sp - ROD.spin) * Math.min(1, dt * 5); crank.rotation.x -= ROD.spin * dt; ROD.kx *= Math.max(0, 1 - dt * 7); ROD.kz *= Math.max(0, 1 - dt * 7);
    rod.position.set(0.3 + Math.cos(V.walk) * 0.012 * mv, -0.42 + Math.abs(Math.sin(V.walk)) * 0.015 * mv + Math.sin(t * 1.7) * 0.004, -0.55);
  }
  function update(dt, now, t) {
    const me = S.me; if (!me || !V.on) return;
    if (V.zone !== zid() && V.water) buildZone(zid());
    // walk (on the shore and the piers only)
    let tvx = 0, tvy = 0;
    const busy = V.cast && ['hook', 'fight', 'landwait', 'land'].includes(V.cast.state);   /* you stand still while you fight a fish */
    if (!ctx.modalOpen() && !ctx.typing() && !busy) { const [fw, rt] = moveFR(); if (fw || rt) { const yaw = S.cam.yaw, vx = -Math.sin(yaw) * fw + Math.cos(yaw) * rt, vz = -Math.cos(yaw) * fw - Math.sin(yaw) * rt, l = Math.hypot(vx, vz), sp = 5 * (S.keys.shift ? 1.35 : 1) * moveK(); tvx = (vx / l) * sp; tvy = (vz / l) * sp; } }
    const acc = Math.min(1, dt * 14); V.vx += (tvx - V.vx) * acc; V.vy += (tvy - V.vy) * acc;
    const nx = V.x + V.vx * dt, ny = V.y + V.vy * dt; if (F.onLand(V.zone, nx, ny)) { V.x = nx; V.y = ny; } else if (F.onLand(V.zone, nx, V.y)) V.x = nx; else if (F.onLand(V.zone, V.x, ny)) V.y = ny;
    const spd = Math.hypot(V.vx, V.vy); V.walk += spd * dt * 1.6; if (spd > 0.5) footsteps(spd * dt, S.keys.shift);
    if (now - V.lastMove > 100) { V.lastMove = now; send({ t: 'fishMove', x: +V.x.toFixed(2), y: +V.y.toFixed(2) }); }
    V.fov = (V.fov || 74) + ((V.cast && V.cast.state === 'fight' ? 64 : 74) - (V.fov || 74)) * Math.min(1, dt * 3); setFov(V.fov);   /* zoom in a little while you fight */
    camera.position.set(FISH_ORIGIN.x + V.x, EYE + Math.abs(Math.sin(V.walk)) * 0.04 * Math.min(1, spd / 4), FISH_ORIGIN.z + V.y); camera.rotation.set(S.cam.look, S.cam.yaw, 0, 'YXZ');
    if (V.shake > 0) { V.shake = Math.max(0, V.shake - dt * 2.8); camera.rotation.x += (Math.random() - 0.5) * V.shake * 0.025; camera.rotation.y += (Math.random() - 0.5) * V.shake * 0.025; }
    stepFight(now);
    // waves
    if (V.water) { const pos = V.water.geometry.attributes.position, a = pos.array, base = V.waterBase, lava = Z().liquid === 'lava', amp = lava ? 0.12 : 0.08, sp2 = lava ? 0.7 : 1.4;
      for (let i = 0; i < a.length; i += 3) { const x = base[i], z = base[i + 2]; a[i + 1] = Math.sin(x * 0.35 + t * sp2) * amp + Math.cos(z * 0.42 + t * sp2 * 0.8) * amp + Math.sin((x + z) * 0.9 + t * 2.1) * amp * 0.35; }
      pos.needsUpdate = true; if ((V.wf = (V.wf || 0) + 1) % 3 === 0) V.water.geometry.computeVertexNormals();
      if (lava && Math.random() < dt * 6) burst(rnd(-20, 20), 0.1, rnd(-30, -3), Math.random() < 0.5 ? '#fb923c' : '#fde047', 1, 1.2, 0.05); }
    if (V.bob) V.bob.rotation.z = Math.sin(t * 1.3) * 0.04;
    // hotspots
    const hs = F.hotspots(V.zone, Date.now()); V.hot.forEach((h, i) => { const q = hs[i]; h.ring.visible = h.disc.visible = !!q; if (!q) return; h.ring.position.set(q.x, 0.14 + Math.sin(t * 2) * 0.03, q.y); h.ring.scale.setScalar(q.r * (1 + Math.sin(t * 3) * 0.03)); h.disc.position.set(q.x, 0.12, q.y); h.disc.scale.setScalar(q.r); if (Math.random() < dt * 4) burst(q.x + rnd(-q.r, q.r) * 0.7, 0.15, q.y + rnd(-q.r, q.r) * 0.7, '#fde68a', 1, 0.8, 0.05); });
    // the cast: bobber flies, floats, wake comes in, splash, reel
    const C0 = V.cast;
    if (C0) {
      const tip = rodTip.getWorldPosition(tmpV).clone().sub(FISH_ORIGIN), wet = Z().liquid === 'lava' ? '#fb923c' : '#e0f2fe';
      if (C0.state === 'wind') { bobber.position.copy(tip); if (now - C0.t0 >= WIND) { C0.state = 'fly'; C0.t0 = now; C0.from = tip.clone(); sfx('jump'); send({ t: 'fishCast', x: +C0.x.toFixed(2), y: +C0.y.toFixed(2) }); } }
      else if (C0.state === 'fly') { const k = Math.min(1, (now - C0.t0) / 550), x = C0.from.x + (C0.x - C0.from.x) * k, y = C0.from.z + (C0.y - C0.from.z) * k, h = C0.from.y * (1 - k) + Math.sin(k * Math.PI) * 2.2; bobber.position.set(x, h, y); if (k >= 1) { C0.state = 'wait'; burst(C0.x, 0.1, C0.y, wet, 8, 1.6); sfx('drop'); prompt(C0.hot ? '🔆 In a Hotspot! Wait for the splash…' : '⏳ Wait for the splash…'); } }
      else if (C0.state === 'fight') {   /* the fish swims side to side (the way it pulls) and comes closer with every hit */
        const F0 = V.fight, P = F0 && F0.plan, prog = F0 ? F0.res.filter(Boolean).length / P.steps.length : 0, st = F0 && P.steps[F0.i], pull = st && now >= F0.t0 + st[1] - st[2] ? PULL[st[0]] : 0;
        const rx = Math.cos(S.cam.yaw), rz = -Math.sin(S.cam.yaw), k = prog * 0.55, bx = C0.x + (V.x - C0.x) * k, by = C0.y + (V.y - C0.y) * k, side = Math.sin(t * 2.3) * 0.6 + pull * 1.5;
        let fx = bx + rx * side, fy = by + rz * side; if (!F.isWater(V.zone, fx, fy)) { fx = bx; fy = by; }
        const jump = st && st[0] === 'S' && pull === 0 && now >= F0.t0 + st[1] - st[2] ? Math.abs(Math.sin(now / 160)) * 0.5 : 0, dive = st && st[0] === 'W' && now >= F0.t0 + st[1] - st[2] ? -0.12 : 0;
        tmpV.set(fx, 0.03 + Math.sin(t * 11) * 0.04 + jump + dive, fy); bobber.position.lerp(tmpV, Math.min(1, dt * 6)); if (Math.random() < dt * 16) burst(bobber.position.x, 0.08, bobber.position.z, wet, 2, 1.5, 0.06); }
      else if (C0.state === 'hook' || C0.state === 'landwait') { bobber.position.y = 0.03 + Math.sin(t * 15) * 0.05; if (Math.random() < dt * 12) burst(bobber.position.x, 0.08, bobber.position.z, wet, 2, 1.5, 0.06); if (now - C0.reelAt > 5000) { endCast(); return; } }
      else if (C0.state === 'land') {   /* out of the water in an arc, into your hands, a flop, gone */
        const k = Math.min(1, (now - C0.landAt) / 650), fx = V.x - Math.sin(S.cam.yaw) * 1.5 + Math.cos(S.cam.yaw) * 0.2, fy = V.y - Math.cos(S.cam.yaw) * 1.5 - Math.sin(S.cam.yaw) * 0.2, e = 1 - (1 - k) * (1 - k), L = V.landM;
        tmpV.set(C0.lf.x + (fx - C0.lf.x) * e, C0.lf.y + (EYE - 0.4 - C0.lf.y) * e + Math.sin(k * Math.PI) * 1.6, C0.lf.z + (fy - C0.lf.z) * e);
        if (L) { L.position.copy(tmpV); L.rotation.y = S.cam.yaw; L.rotation.z = k < 1 ? -1.2 + k * 1.2 + Math.sin(now / 50) * 0.2 : Math.sin(now / 55) * 0.35; if (L.userData.tail) L.userData.tail.rotation.y = Math.sin(now / 40) * 0.6;
          if (k >= 1 && now - C0.landAt > 1250 && !C0.poof) { C0.poof = true; burst(tmpV.x, tmpV.y, tmpV.z, '#fde68a', 16, 1.8, 0.05); } if (C0.poof) L.scale.multiplyScalar(Math.max(0, 1 - dt * 9)); }
        bobber.position.copy(tmpV); if (now - C0.landAt > 1500) { endCast(); return; } }
      else if (C0.state === 'snap') { bobber.position.y -= dt * 0.35; if (now - C0.snapAt > 900) { endCast(); return; } }
      else {
        const bitT = C0.bite ? now - C0.bite : -1e9; let dip = 0;
        if (C0.bite && bitT > -1700 && bitT < 0) { const k = 1 + bitT / 1700, a = Math.atan2(V.x - C0.x, V.y - C0.y) + 1.4, r = (1 - k) * 4.5; if (Math.random() < dt * 30) burst(C0.x + Math.sin(a) * r, 0.08, C0.y + Math.cos(a) * r, '#ffffff', 1, 0.6, 0.06); if (k > 0.6) dip = -Math.max(0, Math.sin(now / 85)) * 0.05; }   /* nibbles */
        if (C0.bite && bitT >= 0 && !C0.splashed) { C0.splashed = true; burst(C0.x, 0.15, C0.y, Z().liquid === 'lava' ? '#fde047' : '#ffffff', 26, 3.2, 0.08); sfx('notify'); prompt('❗ HOOK IT! (click)'); V.shake = 0.35; }
        if (C0.bite && bitT >= 0 && bitT < F.REEL_WINDOW) dip = -0.18 - Math.sin(bitT / 60) * 0.06;
        if (C0.bite && bitT > F.REEL_WINDOW + 500) { endCast(); prompt('🐟 It got away… click right after the splash next time.'); return; }
        bobber.position.set(C0.x, 0.05 + Math.sin(t * 3) * 0.03 + dip, C0.y);
      }
      if (V.cast && C0.state !== 'snap') { const a = line.geometry.attributes.position.array, b = bobber.position, taut = ['fight', 'hook', 'landwait', 'land'].includes(C0.state), sag = taut ? 0.02 : Math.min(1.2, tip.distanceTo(b) * 0.06), wob = C0.state === 'fight' ? 0.03 : 0;
        for (let i = 0; i <= 25; i++) { const k = i / 25; a[i * 3] = FISH_ORIGIN.x + tip.x + (b.x - tip.x) * k + Math.sin(now / 30 + k * 9) * wob * Math.sin(k * Math.PI); a[i * 3 + 1] = tip.y + (b.y + 0.14 - tip.y) * k - Math.sin(k * Math.PI) * sag; a[i * 3 + 2] = FISH_ORIGIN.z + tip.z + (b.z - tip.z) * k; }
        line.geometry.attributes.position.needsUpdate = true; line.visible = true; }
    }
    animRod(dt, now, t, V.cast, spd);
    // creatures
    for (const v of V.ents.values()) {
      const dx = v.tx - v.x, dy = v.ty - v.y, mv = Math.hypot(dx, dy) > 0.02; v.x += dx * Math.min(1, dt * 8); v.y += dy * Math.min(1, dt * 8);
      const wet = !F.onLand(V.zone, v.x, v.y), surf = ['eel', 'shark', 'squid', 'seal'].includes(v.C.shape);
      const ty = wet ? (surf ? -0.15 : -0.35) * v.C.sz : 0.38; v.g.position.y += (ty - v.g.position.y) * Math.min(1, dt * 4); v.g.position.x = v.x; v.g.position.z = v.y;
      let dr = (v.fa || 0) - v.g.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); v.g.rotation.y += dr * Math.min(1, dt * 6); v.anim(t, mv);
      if (v.flash > 0) { v.flash -= dt; for (const m of v.mats) { m.emissive.set(v.flash > 0 ? '#ffffff' : m.userData.e0 || '#000000'); } }
      if (wet && Math.random() < dt * 3) burst(v.x, 0.08, v.y, Z().liquid === 'lava' ? '#fb923c' : '#e0f2fe', 1, 0.8, 0.05);
    }
    V.dying = V.dying.filter((d) => { d.t -= dt; d.v.g.position.y -= dt * 1.5; d.v.g.scale.multiplyScalar(1 - dt * 1.2); if (d.t <= 0) { root.remove(d.v.g); disposeTree(d.v.g); return false; } return true; });
    // harpoon, enemy shots, popups
    if (spear.visible) { const u = spear.userData; u.t += dt; spear.position.copy(u.o).addScaledVector(u.d, u.t * 45); if (u.t > 0.5) spear.visible = false; }
    V.fly = V.fly.filter((q) => { q.t += dt; if (q.pop) { q.pop.position.y += dt * 1.2; q.pop.material.opacity = Math.max(0, 1 - q.t); if (q.t > 1) { root.remove(q.pop); q.pop.material.dispose(); return false; } return true; }
      const k = Math.min(1, q.t / 0.45); q.m.position.lerpVectors(q.a, q.b, k); if (k >= 1) { root.remove(q.m); q.m.material.dispose(); return false; } return true; });
    V.warns = V.warns.filter((w) => { w.t += dt * 1000; w.m.material.opacity = 0.18 + 0.3 * (w.t / w.ms); if (w.t >= w.ms) { burst(w.m.position.x, 0.3, w.m.position.z, '#f87171', 30, 4); root.remove(w.m); w.m.geometry.dispose(); return false; } return true; });
    stepParts(dt); stepRain(dt, F.weatherAt(Date.now()));
    if (V.hurt > 0) V.hurt -= dt; const hv = $('fishHurt'); if (hv) hv.style.opacity = String(Math.max(0, V.hurt) * 2);
    hudUpdate();
  }

  // ---------------- the 🎣 menu ----------------
  const TABS = [['gear', '🎣 Rods'], ['armor', '🛡️ Armor & gear'], ['pets', '🐾 Pets & charms'], ['rig', '🪝 Rigger & bait'], ['catch', '🎒 Catch'], ['book', '📖 Bestiary'], ['crew', '🧭 Crew & sail'], ['guide', '📘 Guide']];
  function renderModal(body, me) {
    const f = me.fish; if (!f) { body.append(el('h2', {}, '🎣 Fishing'), el('div', { class: 'notice' }, 'Loading…')); return; }
    const lv = F.levelOf(f.xp), t = Date.now(), S0 = F.stats(f, { zone: f.zone, weather: F.weatherAt(t), ev: F.eventAt(t) }), sh = f.shells;
    body.append(el('div', { class: 'lbtabs' }, ...TABS.map(([k, label]) => el('button', { class: 'lbtab' + (tab === k ? ' on' : ''), onclick: () => { tab = k; sfx('click'); ctx.renderModal(); } }, label))),
      el('h2', {}, `🎣 Fishing · level ${lv}`),
      el('div', { class: 'small' }, `🐚 ${fmt(Math.floor(sh))} Shells · ${F.zoneOf(f.zone).icon} ${F.zoneOf(f.zone).name} · 🏙️ Angler Mastery: tower sales +${Math.round((window.G.fishTowerMult(me) - 1) * 100)}% (${window.G.fishTrophyTiers(f)} trophy tiers)`, me.inFish ? '' : el('button', { class: 'btn primary', style: 'margin-left:8px;padding:3px 10px', onclick: () => { ctx.closeModal(); send({ t: 'fishEnter' }); } }, '🎣 Go fishing (7)')),
      el('div', { class: 'small muted', style: 'margin-bottom:6px' }, `⚡ Speed ${Math.round(S0.fs)} (cap ${S0.cap}) · 🦑 Sea Creature ${S0.scc.toFixed(1)}% · 🪝 Double Hook ${S0.dhc.toFixed(1)}% · 💰 Treasure ${S0.tc.toFixed(1)}% · 🏆 Trophy ${S0.tfc.toFixed(1)}% · 📘 Wisdom ${Math.round(S0.fw)} · ❤️ ${fmt(S0.hp)} · 🛡️ ${Math.round(S0.def)} · 🔱 ${fmt(Math.round(S0.dmg * S0.dmgK))}`));
    const card = (...k) => el('div', { class: 'card' }, ...k), btn = (label, on, dis, primary = true, title = '') => el('button', { class: 'btn' + (primary ? ' primary' : ''), disabled: !!dis, title, onclick: on }, label);
    const need = (D) => { const bits = []; if (lv < D.lv) bits.push(`🔒 Fishing ${D.lv}`); if (D.col && F.colTier(f, D.col[0]) < D.col[1]) bits.push(`📚 ${F.ITEMS[D.col[0]].name} collection tier ${D.col[1]}`); if (D.mats) for (const [id, n] of Object.entries(D.mats)) bits.push(`${(f.inv[id] || 0) >= n ? '✅' : '❌'} ${n} ${F.ITEMS[id].icon} ${F.ITEMS[id].name} (${fmt(f.inv[id] || 0)})`); return bits; };
    const canBuy = (D, cost) => lv >= D.lv && (!D.col || F.colTier(f, D.col[0]) >= D.col[1]) && (!D.mats || Object.entries(D.mats).every(([id, n]) => (f.inv[id] || 0) >= n)) && sh >= cost;
    const statLine = (o) => ['fs:⚡ speed', 'scc:🦑 SC%', 'dhc:🪝 DH%', 'tc:💰 T%', 'tfc:🏆 TF%', 'fw:📘 wisdom', 'hp:❤️', 'def:🛡️', 'dmg:🔱 dmg'].map((s) => { const [k, n] = s.split(':'); return o[k] ? `+${fmt(o[k])} ${n}` : ''; }).filter(Boolean).join(' · ');
    const grid = el('div', { class: 'grid' });
    if (tab === 'gear') {
      body.append(el('div', { class: 'notice' }, '🎣 Water rods fish the harbour, the marsh and the lagoon; 🔥 lava rods are the only ones that work in Ember Caldera. Rods from the Reed Rod on take 🪝 rod parts (Rigger & bait tab).'));
      for (const id of F.ROD_IDS) { const R = F.RODS[id], own = f.rods[id], cur = f.rod === id;
        grid.append(card(el('div', { class: 't' }, `${R.icon} ${R.name}${R.lava ? ' (lava)' : ''}`), el('div', { class: 'small' }, `⚡ +${R.fs} speed · 🦑 +${R.scc}% · 🔱 ${fmt(R.dmg)} harpoon dmg · 🎯 ${R.range} m cast`),
          !own ? el('div', { class: 'small muted' }, need(R).join(' · ') || 'Ready to buy') : '',
          el('div', { class: 'btnrow' }, cur ? el('span', { class: 'small up' }, '✅ In your hands') : own ? btn('Equip', () => send({ t: 'fishEquip', k: 'rod', id })) : btn(`Buy 🐚 ${fmt(R.cost)}`, () => send({ t: 'fishBuy', k: 'rod', id }), !canBuy(R, R.cost))))); }
      body.append(grid);
    } else if (tab === 'armor') {
      body.append(el('h3', {}, '🛡️ Armor (4 pieces; wear all 4 of a set for its bonus)'));
      for (const id of F.ARMOR_IDS) { const A = F.ARMOR[id], own = f.armor[id] || {}, worn = F.ARMOR_SLOTS.filter((sl) => f.arm[sl] === id).length;
        grid.append(card(el('div', { class: 't' }, `${A.icon} ${A.name} set ${worn === 4 ? '✨' : ''}`), el('div', { class: 'small' }, `Full set: ${statLine(A)} · bonus ${A.set.text}`), el('div', { class: 'small muted' }, need(A).join(' · ')),
          el('div', { class: 'btnrow', style: 'flex-wrap:wrap' }, ...F.ARMOR_SLOTS.map((sl) => { const c = F.armorPieceCost(id, sl); return own[sl] ? (f.arm[sl] === id ? btn(`✅ ${F.SLOT_NAME[sl]}`, () => send({ t: 'fishEquip', k: 'armor', slot: sl, id: null }), false, false, 'Click to take it off') : btn(`Wear ${F.SLOT_NAME[sl]}`, () => send({ t: 'fishEquip', k: 'armor', slot: sl, id }), false, false)) : btn(`${F.SLOT_NAME[sl]} 🐚 ${fmt(c)}`, () => send({ t: 'fishBuy', k: 'armor', slot: sl, id }), !canBuy(A, c)); })))); }
      body.append(grid); const g2 = el('div', { class: 'grid' });
      body.append(el('h3', {}, '📿 Equipment (necklace, cloak, belt, gloves: each slot doubles one stat)'));
      for (const id of F.EQUIP_IDS) { const E = F.EQUIP[id], own = f.equip[id] || {};
        g2.append(card(el('div', { class: 't' }, `${E.icon} ${E.name}`), el('div', { class: 'small' }, `Each piece: ${statLine(E)} · necklace 2× 🦑, cloak 2× ❤️, belt 2× 🛡️, gloves 2× ⚡`), el('div', { class: 'small muted' }, need(E).join(' · ')),
          el('div', { class: 'btnrow', style: 'flex-wrap:wrap' }, ...F.EQUIP_SLOTS.map((sl) => own[sl] ? (f.eq[sl] === id ? btn(`✅ ${F.EQUIP_NAME[sl]}`, () => send({ t: 'fishEquip', k: 'equip', slot: sl, id: null }), false, false, 'Click to take it off') : btn(`Wear ${F.EQUIP_NAME[sl]}`, () => send({ t: 'fishEquip', k: 'equip', slot: sl, id }), false, false)) : btn(`${F.EQUIP_NAME[sl]} 🐚 ${fmt(E.cost)}`, () => send({ t: 'fishBuy', k: 'equip', slot: sl, id }), !canBuy(E, E.cost)))))); }
      body.append(g2);
    } else if (tab === 'pets') {
      body.append(el('h3', {}, '🐾 Pets (one active; it gets half of your Fishing XP and levels up to 50)'));
      for (const id of F.PET_IDS) { const P = F.PETS[id], own = f.pets[id] !== undefined, pl = own ? F.petLevel(f.pets[id]) : 0;
        grid.append(card(el('div', { class: 't' }, `${P.icon} ${P.name}${own ? ` · Lv ${pl}` : ''}`), el('div', { class: 'small' }, P.desc), !own ? el('div', { class: 'small muted' }, need(P).join(' · ')) : '',
          el('div', { class: 'btnrow' }, f.pet === id ? btn('✅ Active (click to rest)', () => send({ t: 'fishEquip', k: 'pet', id: null }), false, false) : own ? btn('Make active', () => send({ t: 'fishEquip', k: 'pet', id })) : btn(`Adopt 🐚 ${fmt(P.cost)}`, () => send({ t: 'fishBuy', k: 'pet', id }), !canBuy(P, P.cost))))); }
      body.append(grid); const g2 = el('div', { class: 'grid' });
      body.append(el('h3', {}, '🧿 Charms (every charm you own counts)'));
      for (const id of F.CHARM_IDS) { const C = F.CHARMS[id], own = f.charms[id];
        g2.append(card(el('div', { class: 't' }, `${C.icon} ${C.name}`), el('div', { class: 'small' }, C.desc), !own ? el('div', { class: 'small muted' }, need(C).join(' · ')) : '', el('div', { class: 'btnrow' }, own ? el('span', { class: 'small up' }, '✅ Owned') : btn(`Buy 🐚 ${fmt(C.cost)}`, () => send({ t: 'fishBuy', k: 'charm', id }), !canBuy(C, C.cost))))); }
      body.append(g2);
    } else if (tab === 'rig') {
      const R = F.RODS[f.rod];
      body.append(el('div', { class: 'notice' }, f.crew.brine ? `🪝 The Rigger (Mudreed Marsh) fits a hook, a line and a sinker to your rod. Parts stay yours; swap them any time.${R.parts ? '' : ' Your Twig Rod has no fittings: get a Reed Rod first.'}` : '🔒 The Rigger works in Mudreed Marsh: recruit 🧔 Captain Brine (Crew tab) to sail there. Treasure can still give you parts.'));
      for (const sl of F.PART_SLOTS) { body.append(el('h3', {}, { hook: '🪝 Hooks (which creature bites)', line: '🧵 Lines (flat stats)', sinker: '⚓ Sinkers (perks)' }[sl])); const g = el('div', { class: 'grid' });
        for (const id of F.PART_IDS.filter((q) => F.PARTS[q].slot === sl)) { const P = F.PARTS[id], own = f.parts[id], on = f.rig[sl] === id;
          g.append(card(el('div', { class: 't' }, `${P.icon} ${P.name}`), el('div', { class: 'small' }, P.desc), !own ? el('div', { class: 'small muted' }, need(P).join(' · ')) : '',
            el('div', { class: 'btnrow' }, on ? btn('✅ Fitted (click to remove)', () => send({ t: 'fishEquip', k: 'part', slot: sl, id: null }), false, false) : own ? btn('Fit it', () => send({ t: 'fishEquip', k: 'part', slot: sl, id }), !R.parts) : btn(`Buy 🐚 ${fmt(P.cost)}`, () => send({ t: 'fishBuy', k: 'part', id }), !canBuy(P, P.cost) || !f.crew.brine)))); }
        body.append(g); }
      body.append(el('h3', {}, '🪱 Bait (one is used per catch)')); const g = el('div', { class: 'grid' });
      for (const id of F.BAIT_IDS) { const B = F.BAITS[id], n = f.bag[id] || 0;
        g.append(card(el('div', { class: 't' }, `${B.icon} ${B.name} ×${fmt(n)}`), el('div', { class: 'small' }, B.desc), lv < B.lv ? el('div', { class: 'small muted' }, `🔒 Fishing ${B.lv}`) : '',
          el('div', { class: 'btnrow' }, btn(`10 · 🐚 ${fmt(B.cost * 10)}`, () => send({ t: 'fishBuy', k: 'bait', id, n: 1 }), lv < B.lv || sh < B.cost * 10), btn(`100 · 🐚 ${fmt(B.cost * 100)}`, () => send({ t: 'fishBuy', k: 'bait', id, n: 10 }), lv < B.lv || sh < B.cost * 100, false),
            f.bait === id ? el('span', { class: 'small up' }, '✅ On the hook') : btn('Use', () => send({ t: 'fishEquip', k: 'bait', id }), !n, false)))); }
      body.append(g);
    } else if (tab === 'catch') {
      const ids = Object.keys(f.inv).filter((id) => f.inv[id] > 0 && F.ITEMS[id]), worth = ids.filter((id) => ['fish', 'junk'].includes(F.ITEMS[id].k)).reduce((a, id) => a + F.ITEMS[id].sell * f.inv[id], 0);
      body.append(el('div', { class: 'btnrow' }, btn(`🐚 Sell all fish & junk (${fmt(worth)})`, () => send({ t: 'fishSell', all: true }), !worth)), el('div', { class: 'small muted' }, 'Materials are kept for gear recipes; sell them one by one if you like. Collections count everything you ever caught (selling keeps your progress).'));
      for (const id of ids.sort((a, b) => F.ITEMS[a].k.localeCompare(F.ITEMS[b].k))) { const I = F.ITEMS[id];
        grid.append(card(el('div', { class: 't' }, `${I.icon} ${I.name} ×${fmt(f.inv[id])}`), el('div', { class: 'small muted' }, `${I.k === 'mat' ? 'material' : I.k} · 🐚 ${fmt(I.sell)} each`), el('div', { class: 'btnrow' }, btn(`Sell all · 🐚 ${fmt(I.sell * f.inv[id])}`, () => send({ t: 'fishSell', id, n: f.inv[id] }), false, false)))); }
      body.append(grid, el('h3', {}, '📚 Collections (everything ever caught: tiers unlock gear recipes)')); const g2 = el('div', { class: 'grid' });
      for (const id of F.ITEM_IDS.filter((q) => f.col[q])) { const I = F.ITEMS[id], tr = F.colTier(f, id), nx = F.COL_TIERS[tr];
        g2.append(card(el('div', { class: 't' }, `${I.icon} ${I.name} · tier ${tr}`), el('div', { class: 'small' }, nx ? `${fmt(f.col[id])} / ${fmt(nx)} for tier ${tr + 1}` : `${fmt(f.col[id])} · maxed`), el('div', { class: 'bar' }, el('div', { style: `width:${nx ? Math.min(100, (f.col[id] / nx) * 100) : 100}%` })))); }
      body.append(g2);
    } else if (tab === 'book') {
      body.append(el('div', { class: 'small muted' }, `📖 Every Bestiary tier gives +2 max Health forever (${F.BEST_TIERS.join(' / ')} kills). You have ${F.bestTiersTotal(f)} tiers.`));
      for (const id of F.CREATURE_IDS) { const C = F.CREATURES[id], n = f.best[id] || 0, tr = F.bestTier(f, id), Zc = C.z === '*' ? null : F.zoneOf(C.z), cond = C.if ? [C.if.rain && '🌧️ rain', C.if.storm && '⛈️ storm', C.if.hot && '🔆 hotspot', C.if.ev && `${F.EVENTS[C.if.ev].icon} ${F.EVENTS[C.if.ev].name}`].filter(Boolean).join(', ') : '';
        grid.append(card(el('div', { class: 't' }, n ? `${C.icon} ${C.name}${C.boss ? ' 👑' : ''}` : `❔ ${lv >= C.lv ? C.name : '???'}`), el('div', { class: 'small' }, `${Zc ? Zc.icon + ' ' + Zc.name : '🌊 any water island'} · Fishing ${C.lv}${cond ? ' · only in ' + cond : ''}`),
          el('div', { class: 'small muted' }, `❤️ ${fmt(C.hp)} · ⚔️ ${fmt(C.dmg)} · +${fmt(C.xp)} XP · ${fmt(n)} killed · tier ${tr}/${F.BEST_TIERS.length}`))); }
      body.append(grid, el('h3', {}, `🏆 Trophies (${F.trophyCount(f)}/${F.TROPHY_IDS.length * 4}): Lilyglass frogs and Ember Caldera fire fish`), el('div', { class: 'small muted' }, `Each new species + tier gives +1 max Health, every 4 also +1 Trophy Chance. Gold is guaranteed after ${F.T_PITY.g} catches of a species without one, Diamond after ${F.T_PITY.d}.`));
      const g2 = el('div', { class: 'grid' });
      for (const id of F.TROPHY_IDS) { const T = F.TROPHIES[id], row = (f.tro[id] || [0, 0, 0, 0]), pt = f.pity[id] || { g: 0, d: 0 }, cond = T.if ? [T.if.rain && '🌧️ rain', T.if.storm && '⛈️ storm', T.if.hot && '🔆 hotspot', T.if.ev && F.EVENTS[T.if.ev].name].filter(Boolean).join(', ') : '';
        g2.append(card(el('div', { class: 't' }, `${row.some((n) => n) ? T.icon + ' ' + T.name : '❔ ' + T.name}`), el('div', { class: 'small' }, `${F.zoneOf(T.z).icon} ${['common', 'uncommon', 'rare', 'legendary'][T.r]}${cond ? ' · ' + cond : ''}`),
          el('div', { class: 'small' }, F.T_TIERS.map((TT, i) => `${row[i] ? TT.icon : '▫️'} ${fmt(row[i] || 0)}`).join('  ')), el('div', { class: 'small muted' }, `pity: gold ${pt.g}/${F.T_PITY.g} · diamond ${pt.d}/${F.T_PITY.d}`))); }
      body.append(g2);
    } else if (tab === 'crew') {
      body.append(el('h3', {}, '⛵ Islands'));
      for (const Zn of F.ZONES) { const why = F.canSail(f, lv, Zn.id), here = f.zone === Zn.id;
        grid.append(card(el('div', { class: 't' }, `${Zn.icon} ${Zn.name}${Zn.liquid === 'lava' ? ' 🔥' : ''}`), el('div', { class: 'small' }, Zn.desc), el('div', { class: 'small muted' }, `Fishing ${Zn.lv}+ · speed cap ${Zn.cap}${Zn.trophy ? ' · 🏆 trophies' : ''}${Zn.hot ? ` · 🔆 ${Zn.hot} hotspots` : ''}`),
          el('div', { class: 'btnrow' }, here ? el('span', { class: 'small up' }, '📍 You fish here') : btn('⛵ Sail here', () => send({ t: 'fishTravel', zone: Zn.id }), !!why, true, why || '')), why && !here ? el('div', { class: 'small', style: 'color:#fca5a5' }, '🔒 ' + why) : '')); }
      body.append(grid, el('h3', {}, `🧭 Crew (${F.crewN(f)}/${F.CREW_IDS.length}): quests give permanent stats and boat routes`)); const g2 = el('div', { class: 'grid' });
      for (const id of F.CREW_IDS) { const C = F.CREW[id], on = f.crew[id], ready = C.ok(f, lv);
        g2.append(card(el('div', { class: 't' }, `${C.icon} ${C.name}`), el('div', { class: 'small' }, C.role), el('div', { class: 'small muted' }, `${on ? '✅' : '📜'} ${C.quest} · ${C.prog(f, lv)}`), el('div', { class: 'small up' }, C.btext),
          el('div', { class: 'btnrow' }, on ? el('span', { class: 'small up' }, '✅ On your crew') : btn('🤝 Recruit', () => send({ t: 'fishCrew', id }), !ready)))); }
      body.append(g2);
      const B = f.buoys; body.append(el('h3', {}, '🛟 Net Buoys (Nettie): they fish while you are away'));
      if (!f.crew.nettie) body.append(el('div', { class: 'small muted' }, '🔒 Recruit 👩‍🔧 Nettie Netmaker first.'));
      else { const got = Object.values(B.store || {}).reduce((a, n) => a + n, 0), bz = F.zoneOf(F.buoyZone(f));
        body.append(card(el('div', { class: 't' }, `🛟 ${B.n}/${F.BUOY.max} buoys · level ${B.lv}`), el('div', { class: 'small' }, `${fmt(F.BUOY.perHour(B.lv) * B.n)} catches an hour from ${bz.icon} ${bz.name} (up to 12 hours stored) · waiting: ${fmt(got)} catches, ${fmt(Math.round(B.xp || 0))} XP (open the menu again to count new ones)`),
          el('div', { class: 'btnrow' }, btn('📥 Collect', () => send({ t: 'fishBuoy', a: 'collect' })), B.n < F.BUOY.max ? btn(`➕ Buoy 🐚 ${fmt(F.BUOY.cost(B.n))}`, () => send({ t: 'fishBuoy', a: 'buy' }), sh < F.BUOY.cost(B.n), false) : '', B.lv < F.BUOY.maxLv && B.n ? btn(`⬆️ Level ${B.lv + 1} 🐚 ${fmt(F.BUOY.upCost(B.lv))}`, () => send({ t: 'fishBuoy', a: 'up' }), sh < F.BUOY.upCost(B.lv), false) : ''))); }
    } else {
      const t0 = Date.now(), ev = F.eventAt(t0);
      body.append(el('div', { class: 'card' }, el('div', { class: 't' }, '📘 How fishing works'), el('div', { class: 'small' },
        '1. Left click at the water to cast. 2. Wait: Fishing Speed shortens it (each island caps the speed that counts). A wake swims at your bobber, then it SPLASHES. 3. Click within about a second to hook it. 4. THE FIGHT: a ring closes on a key (A, D, W, S or Space; on a phone, tap the buttons): press it while the ring is on the target. Trophies and treasure fight longer and faster; every Perfect gives +5% XP and Shells (+25% more if all are perfect). Miss more than your 🧵 line allows and it snaps (Fishing level 20 and 45 give a spare). ',
        'What you get is rolled in order: 🏆 a trophy (Lagoon and Caldera only, Trophy Chance), else 🦑 a sea creature (Sea Creature Chance, maybe two with Double Hook), else 💰 treasure (Treasure Chance; junk in the marsh), else a fish. ',
        'Sea creatures climb out and attack: right click throws your 🔱 harpoon (its damage comes from your rod). Kill them for XP, Shells and drops. Fishing Wisdom raises all XP. Your pet gets half the XP too.')),
        el('div', { class: 'card' }, el('div', { class: 't' }, '🌦️ Weather and events'), el('div', { class: 'small' }, `Weather changes every 10 minutes (now ${F.WEATHER[F.weatherAt(t0)].icon} ${F.WEATHER[F.weatherAt(t0)].name}): rain and storms raise the Sea Creature Chance and bring their own creatures. Every 4 hours an event runs for 40 minutes: ${F.EVENT_IDS.map((k) => F.EVENTS[k].icon + ' ' + F.EVENTS[k].name + ' (' + F.EVENTS[k].desc + ')').join(' · ')}. ${ev ? 'Running now: ' + F.EVENTS[ev].name + '!' : 'Next one in ' + Math.round((F.nextEventAt(t0) - t0) / 60000) + ' min.'}`)),
        el('div', { class: 'card' }, el('div', { class: 't' }, '📈 Levels'), el('div', { class: 'small' }, `Level 1 to ${F.MAX_LV}: ${F.XP_REQ.slice(1, 6).map((n) => fmt(n)).join(', ')}… XP per level at first, ${fmt(F.XP_REQ[27])} at 27 and ${fmt(F.XP_REQ[59])} at 59 (${fmt(F.XP_AT[F.MAX_LV])} in total). Every level: +1 Health, +0.5 Fishing Speed and +2% tower sales (Angler Mastery; slower after level 26). Every trophy tier you catch adds +1% more. Every rod, armor set, creature and island needs a level.`)));
    }
  }
  return { enter, update, onMsg, click, renderModal, look, root, V, get on() { return V.on; } };
}
