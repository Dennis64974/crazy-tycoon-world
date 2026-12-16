// 🎩 Tower VIPs (F3) + ✨ Shiny droppers (F4): the client side. Rules and numbers: shared/game.js (G.VIP, G.SHINY, G.vipSpot);
// server: server.js section "Tower VIPs & Shiny machines" (timers, vipClaim, shinyRoll). client.js calls:
//   vips.update(dt, t) every frame · vips.interact(consider) in findInteract · vips.onMsg(m) for 'vipNew' / 'vipGot' / 'shiny'
//   vips.shinyDecor(view) at the end of a chunk view's buildMachines (rainbow band on Shiny droppers).
export function createVips(ctx) {
  const { THREE, parent, G, S, std, glow, glowDecal, keep, textSprite, sfx, send, toast, burstWorld, addFloat } = ctx;
  const FH = G.TOWER.FH;
  const root = new THREE.Group(); root.name = 'vips'; parent.add(root);
  const SKIN = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'];
  // townsfolk proportions (public/life.js), plus a top hat
  const legGeo = keep(new THREE.CapsuleGeometry(0.075, 0.52, 3, 8).translate(0, -0.34, 0)), armGeo = keep(new THREE.CapsuleGeometry(0.058, 0.42, 3, 8).translate(0, -0.27, 0));
  const torsoGeo = keep(new THREE.CapsuleGeometry(0.2, 0.32, 4, 10)), headGeo = keep(new THREE.SphereGeometry(0.155, 12, 10));
  const brimGeo = keep(new THREE.CylinderGeometry(0.25, 0.25, 0.03, 18)), crownGeo = keep(new THREE.CylinderGeometry(0.14, 0.15, 0.26, 16)), bandGeo = keep(new THREE.CylinderGeometry(0.152, 0.152, 0.05, 16));
  const eyeGeo = keep(new THREE.SphereGeometry(0.022, 6, 5)), ringGeo = keep(new THREE.RingGeometry(0.42, 0.58, 36).rotateX(-Math.PI / 2));
  const haloGeo = keep(new THREE.TorusGeometry(0.19, 0.02, 8, 28).rotateX(Math.PI / 2));
  const dark = keep(std('#1f2937', { rough: 0.48, metal: 0.12 })), eyeMat = keep(std('#111827', { rough: 0.22, metal: 0.1 })), haloMat = keep(glow('#fde68a', 1.9));
  const views = new Map();   /* vip id -> { g, bubble, halo, v, born, leave, arm } */
  const homeKey = () => (S.me && S.me.home ? G.ck(S.me.home[0], S.me.home[1]) : null);
  const spotOf = (v) => G.vipSpot(G.footOf(S.me.home), v.i);
  function build(v) {
    const T = G.VIP.TYPES[v.k] || G.VIP.TYPES.spender, g = new THREE.Group(), sp = spotOf(v), M = (geo, mat, x, y, z, p = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; p.add(m); return m; };
    const suit = std(T.col, { rough: 0.42, metal: 0.14 }), skin = std(SKIN[v.id % SKIN.length], { rough: 0.56, metal: 0.02 }), hat = std(T.hat, { rough: 0.32, metal: 0.22 });
    M(legGeo, dark, -0.1, 0.8, 0); M(legGeo, dark, 0.1, 0.8, 0);
    M(torsoGeo, suit, 0, 1.14, 0).scale.set(1, 1, 0.72);
    M(armGeo, suit, -0.27, 1.38, 0).rotation.z = -0.08; const arm = M(armGeo, suit, 0.27, 1.38, 0); arm.rotation.z = 0.08;
    M(headGeo, skin, 0, 1.64, 0); M(eyeGeo, eyeMat, -0.055, 1.66, 0.14); M(eyeGeo, eyeMat, 0.055, 1.66, 0.14);
    M(brimGeo, hat, 0, 1.77, 0); M(crownGeo, hat, 0, 1.91, 0); M(bandGeo, glow(T.col, 1.4), 0, 1.81, 0);
    const halo = new THREE.Mesh(haloGeo, haloMat); halo.position.y = 2.16; g.add(halo);
    const ring = new THREE.Mesh(ringGeo, glowDecal(T.col, 1.7)); ring.position.y = 0.05; g.add(ring);   /* 5 cm above the floor (floor top = f*FH + 0.1) */
    const bubble = textSprite(`${T.icon} ${T.name} · F`, { color: '#fff', size: 56, scale: 0.75, bill: true, bg: 'rgba(15,23,42,.84)' }); bubble.position.y = 2.52; g.add(bubble);
    g.position.set(sp.x, v.f * FH + 0.1, sp.y); g.scale.setScalar(0.01); root.add(g);
    return { g, bubble, halo, v, born: performance.now(), leave: 0, arm, T, h: 0 };
  }
  function drop(id) { const w = views.get(id); if (!w) return; root.remove(w.g); w.bubble.material.map.dispose(); w.bubble.material.dispose(); views.delete(id); }
  function sync() {
    const q = (S.me && S.me.vip && S.me.vip.q) || [], ids = new Set(q.map((v) => v.id));
    for (const v of q) if (!views.has(v.id) && S.me.home) views.set(v.id, build(v));
    for (const [id, w] of views) if (!ids.has(id) && !w.leave) drop(id);
  }
  const visibleFor = (v) => !S.inMine && !S.inBsm && !S.inPkr && S.f === v.f && (S.f === 0 || S.towerChunk === homeKey());
  function update(dt, t) {
    sync(); const now = performance.now();
    for (const [id, w] of views) {
      const on = visibleFor(w.v); w.g.visible = on; if (!on && !w.leave) continue;
      const k = Math.min(1, (now - w.born) / 450) - 1, pop = Math.max(0.01, 1 + 2.70158 * k * k * k + 1.70158 * k * k);   /* ease-out-back pop-in */
      if (w.leave) { const k = (now - w.leave) / 700; if (k >= 1) { drop(id); continue; } w.g.scale.setScalar(Math.max(0.01, 1 - k)); w.g.rotation.y += dt * 12; w.bubble.scale.multiplyScalar(1 + dt * 3); w.bubble.material.opacity = 1 - k; continue; }
      w.g.scale.setScalar(pop);
      const dx = S.x - w.g.position.x, dz = S.y - w.g.position.z, d = Math.hypot(dx, dz);
      const want = d < 8 ? Math.atan2(dx, dz) : Math.sin(t * 0.4 + id) * 0.6; let a = want - w.h; a = Math.atan2(Math.sin(a), Math.cos(a)); w.h += a * Math.min(1, dt * 5); w.g.rotation.y = w.h;
      w.arm.rotation.z = d < 4 ? -2.6 + Math.sin(t * 10) * 0.35 : 0.08;   /* waves you over */
      if (w.halo) { w.halo.position.y = 2.16 + Math.sin(t * 3 + id) * 0.04; w.halo.rotation.y = t * 1.4 + id; }
      w.bubble.position.y = 2.52 + Math.sin(t * 2.5 + id) * 0.07; const bs = d < 3 ? 1.12 : 1; w.bubble.scale.x += ((w.bubble.userData.sx ??= w.bubble.scale.x) * bs - w.bubble.scale.x) * Math.min(1, dt * 8); w.bubble.scale.y += ((w.bubble.userData.sy ??= w.bubble.scale.y) * bs - w.bubble.scale.y) * Math.min(1, dt * 8);
    }
    tickShiny(dt, t);
  }
  function interact(consider) {
    if (!S.me || !S.me.home) return;
    for (const w of views.values()) { if (w.leave || !visibleFor(w.v)) continue; const d = Math.hypot(S.x - w.g.position.x, S.y - w.g.position.z); if (d < G.VIP.reach - 0.4) consider(d - 1.2, `${w.T.icon} Greet the VIP: ${w.T.name} (${w.T.desc})`, () => send({ t: 'vipClaim', id: w.v.id })); }
  }
  function onMsg(m) {
    if (m.t === 'vipNew') { sfx('notify'); return; }
    if (m.t === 'vipGot') {
      const w = views.get(m.id), T = G.VIP.TYPES[m.k] || G.VIP.TYPES.spender;
      if (w) { w.leave = performance.now(); const p = w.g.position; burstWorld(p.x, p.z, T.col, m.big ? 44 : 26, p.y + 2.3); burstWorld(p.x, p.z, '#fde68a', m.big ? 28 : 14, p.y + 1.5); burstWorld(p.x, p.z, '#ffffff', m.big ? 14 : 8, p.y + 2.0); addFloat(p.x, p.y + 2.8, p.z, `${T.icon} ${T.name}!`, T.col); }
      sfx(m.big ? 'lucky' : 'collect'); if (m.big) setTimeout(() => sfx('gem'), 90); toast(m.text, 'good'); return;
    }
    if (m.t === 'shiny') {
      const x = m.x + 0.5, z = m.y + 0.5, h = m.f * FH + 1.5;
      for (let i = 0; i < 6; i++) burstWorld(x, z, `hsl(${i * 60},95%,65%)`, 14, h);
      addFloat(x, h + 1.2, z, '✨ SHINY!', '#f0abfc'); sfx('achievement');
    }
  }
  // ---------------------------------------------------------------- ✨ Shiny droppers: a slowly turning rainbow band + sparkles
  const rainbow = (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 4; const g = c.getContext('2d'); for (let x = 0; x < 128; x++) { g.fillStyle = `hsl(${(x / 128) * 360},95%,62%)`; g.fillRect(x, 0, 1, 4); }
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.wrapS = THREE.RepeatWrapping; tx.repeat.set(2, 1); tx.userData.keep = true; return tx; })();
  const shinyMat = keep(new THREE.MeshStandardMaterial({ map: rainbow, emissive: 0xffffff, emissiveMap: rainbow, emissiveIntensity: 0.9, roughness: 0.25, metalness: 0.3 }));
  const bandRing = keep(new THREE.TorusGeometry(0.6, 0.035, 8, 48).rotateX(Math.PI / 2));   /* around the hopper body (corners reach ~0.51) */
  let rings = [];   /* { mesh, view, f, wx, wz, h, next } */
  function shinyDecor(view) {
    rings = rings.filter((r) => { if (r.view !== view) return true; r.mesh.parent && r.mesh.parent.remove(r.mesh); return false; });
    if (!view.machineGroup) return;
    for (const m of view.machines || []) if (m.k === 'dropper' && m.sh) {
      const f = m.f || 0, mesh = new THREE.Mesh(bandRing, shinyMat); mesh.position.set(m.x - view.ox + 0.5, f * FH + 0.1 + 1.24, m.y - view.oy + 0.5); view.machineGroup.add(mesh);
      rings.push({ mesh, view, f, wx: m.x + 0.5, wz: m.y + 0.5, h: f * FH + 1.6, next: Math.random() * 3 });
    }
  }
  function tickShiny(dt, t) {
    if (!rings.length) return; rainbow.offset.x = (t * 0.15) % 1;
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i]; if (!r.view.group || !r.view.group.parent) { rings.splice(i, 1); continue; }
      const [f0, f1] = r.view.visibleFloors(), on = r.f >= f0 && r.f <= f1; r.mesh.visible = on; if (!on) continue;
      r.mesh.rotation.y = t * 0.8; r.mesh.position.y = r.f * FH + 0.1 + 1.24 + Math.sin(t * 2 + r.wx) * 0.03;
      if ((r.next -= dt) <= 0) { r.next = 1.5 + Math.random() * 3; if (Math.hypot(S.x - r.wx, S.y - r.wz) < 25) burstWorld(r.wx, r.wz, `hsl(${Math.floor(Math.random() * 360)},95%,70%)`, 5, r.h); }
    }
  }
  return { update, interact, onMsg, shinyDecor, root };
}
