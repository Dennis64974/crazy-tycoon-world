// 🎩 Tower VIPs (F3) + ✨ Shiny droppers (F4): the client side. Rules and numbers: shared/game.js (G.VIP, G.SHINY, G.vipSpot);
// server: server.js section "Tower VIPs & Shiny machines" (timers, vipClaim, shinyRoll). client.js calls:
//   vips.update(dt, t) every frame · vips.interact(consider) in findInteract · vips.onMsg(m) for 'vipNew' / 'vipGot' / 'shiny'
//   vips.shinyDecor(view) at the end of a chunk view's buildMachines (rainbow band on Shiny droppers).
export function createVips(ctx) {
  const { THREE, parent, G, S, std, glow, glowDecal, keep, textSprite, sfx, send, toast, burstWorld, addFloat } = ctx;
  const FH = G.TOWER.FH;
  const root = new THREE.Group(); root.name = 'vips'; parent.add(root);
  const SKIN = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'];
  const HAIR = ['#1f2937', '#451a03', '#78350f', '#cbd5e1', '#292524'];

  // Shared sculpted character geometries (all flagged keep so drop() never leaks or frees shared buffers)
  const legGeo = keep(new THREE.CylinderGeometry(0.072, 0.056, 0.66, 10));
  const shoeGeo = keep(new THREE.BoxGeometry(0.11, 0.08, 0.21));
  const shoeToeGeo = keep(new THREE.SphereGeometry(0.056, 8, 6));
  const waistGeo = keep(new THREE.CylinderGeometry(0.17, 0.17, 0.07, 12));
  const buckleGeo = keep(new THREE.BoxGeometry(0.065, 0.055, 0.03));
  const jacketGeo = keep(new THREE.CylinderGeometry(0.215, 0.165, 0.48, 12));
  const coatTailGeo = keep(new THREE.CylinderGeometry(0.168, 0.198, 0.20, 12));
  const shoulderGeo = keep(new THREE.SphereGeometry(0.088, 10, 8));
  const shirtVGeo = keep(new THREE.ConeGeometry(0.095, 0.26, 4));
  const collarGeo = keep(new THREE.BoxGeometry(0.055, 0.08, 0.025));
  const lapelGeo = keep(new THREE.BoxGeometry(0.048, 0.25, 0.024));
  const tieKnotGeo = keep(new THREE.OctahedronGeometry(0.026));
  const tieBladeGeo = keep(new THREE.ConeGeometry(0.032, 0.21, 4));
  const bowWingGeo = keep(new THREE.ConeGeometry(0.034, 0.065, 4));
  const sleeveGeo = keep(new THREE.CylinderGeometry(0.064, 0.052, 0.42, 10).translate(0, -0.21, 0));
  const cuffGeo = keep(new THREE.CylinderGeometry(0.056, 0.056, 0.045, 10));
  const palmGeo = keep(new THREE.BoxGeometry(0.078, 0.085, 0.052));
  const fingerGeo = keep(new THREE.CapsuleGeometry(0.016, 0.045, 3, 6));
  const thumbGeo = keep(new THREE.CapsuleGeometry(0.014, 0.032, 3, 6));

  // Expressive head + hair + eyebrows + glasses
  const neckGeo = keep(new THREE.CylinderGeometry(0.055, 0.064, 0.09, 10));
  const headGeo = keep(new THREE.SphereGeometry(0.155, 14, 12));
  const noseGeo = keep(new THREE.ConeGeometry(0.022, 0.048, 6));
  const scleraGeo = keep(new THREE.SphereGeometry(0.026, 8, 6));
  const pupilGeo = keep(new THREE.SphereGeometry(0.015, 6, 5));
  const browGeo = keep(new THREE.BoxGeometry(0.048, 0.014, 0.018));
  const glassRimGeo = keep(new THREE.TorusGeometry(0.036, 0.0055, 6, 16));
  const glassLensGeo = keep(new THREE.CircleGeometry(0.033, 14));
  const glassBridgeGeo = keep(new THREE.BoxGeometry(0.042, 0.009, 0.009));
  const glassArmGeo = keep(new THREE.BoxGeometry(0.008, 0.009, 0.14));
  const hairCapGeo = keep(new THREE.SphereGeometry(0.164, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62));
  const hairBackGeo = keep(new THREE.BoxGeometry(0.24, 0.14, 0.12));
  const hairBangGeo = keep(new THREE.BoxGeometry(0.19, 0.048, 0.065));

  // Role headgear geometries
  const brimGeo = keep(new THREE.CylinderGeometry(0.255, 0.26, 0.026, 20));
  const crownGeo = keep(new THREE.CylinderGeometry(0.165, 0.14, 0.28, 18));
  const bandGeo = keep(new THREE.CylinderGeometry(0.148, 0.146, 0.048, 18));
  const helmetDomeGeo = keep(new THREE.SphereGeometry(0.175, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56));
  const helmetBrimGeo = keep(new THREE.BoxGeometry(0.24, 0.024, 0.12));
  const helmetRidgeGeo = keep(new THREE.BoxGeometry(0.055, 0.048, 0.28));
  const visorArcGeo = keep(new THREE.CylinderGeometry(0.182, 0.182, 0.075, 16, 1, true, -Math.PI * 0.36, Math.PI * 0.72));
  const earPodGeo = keep(new THREE.CylinderGeometry(0.042, 0.042, 0.035, 12).rotateZ(Math.PI / 2));
  const antennaGeo = keep(new THREE.CylinderGeometry(0.006, 0.009, 0.16, 6));
  const capDomeGeo = keep(new THREE.SphereGeometry(0.172, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52));
  const plumeGeo = keep(new THREE.ConeGeometry(0.045, 0.26, 6));

  // Role held-prop geometries
  const caseBodyGeo = keep(new THREE.BoxGeometry(0.10, 0.28, 0.38));
  const caseTrimGeo = keep(new THREE.BoxGeometry(0.112, 0.035, 0.05));
  const caseHandleGeo = keep(new THREE.TorusGeometry(0.055, 0.012, 6, 14, Math.PI));
  const tabBodyGeo = keep(new THREE.BoxGeometry(0.24, 0.022, 0.30));
  const tabScrGeo = keep(new THREE.BoxGeometry(0.20, 0.01, 0.25));
  const holoBarGeo = keep(new THREE.BoxGeometry(0.035, 0.085, 0.035));
  const clipBoardGeo = keep(new THREE.BoxGeometry(0.22, 0.018, 0.30));
  const clipPaperGeo = keep(new THREE.BoxGeometry(0.18, 0.008, 0.25));
  const clipMetalGeo = keep(new THREE.BoxGeometry(0.09, 0.024, 0.035));
  const bpRollGeo = keep(new THREE.CylinderGeometry(0.034, 0.034, 0.32, 12));
  const keyBowGeo = keep(new THREE.TorusGeometry(0.085, 0.020, 8, 18));
  const keyShaftGeo = keep(new THREE.CylinderGeometry(0.016, 0.016, 0.34, 10));
  const keyToothGeo = keep(new THREE.BoxGeometry(0.065, 0.028, 0.022));
  const keyGemGeo = keep(new THREE.OctahedronGeometry(0.038));

  const ringGeo = keep(new THREE.RingGeometry(0.42, 0.58, 36).rotateX(-Math.PI / 2));
  const haloGeo = keep(new THREE.TorusGeometry(0.19, 0.02, 8, 28).rotateX(Math.PI / 2));

  // Shared materials
  const dark = keep(std('#1e293b', { rough: 0.46, metal: 0.14 }));
  const shoeMat = keep(std('#111827', { rough: 0.24, metal: 0.18 }));
  const whiteMat = keep(std('#f8fafc', { rough: 0.42, metal: 0.04 }));
  const goldMat = keep(std('#facc15', { rough: 0.24, metal: 0.82 }));
  const chromeMat = keep(std('#cbd5e1', { rough: 0.22, metal: 0.78 }));
  const leatherMat = keep(std('#3b1f12', { rough: 0.36, metal: 0.12 }));
  const bpMat = keep(std('#2563eb', { rough: 0.42, metal: 0.08 }));
  const eyeMat = keep(std('#0f172a', { rough: 0.18, metal: 0.12 }));
  const glassLensMat = keep(new THREE.MeshStandardMaterial({ color: '#bae6fd', roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.38, depthWrite: false }));
  const visorClearMat = keep(new THREE.MeshStandardMaterial({ color: '#93c5fd', roughness: 0.12, metalness: 0.22, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }));
  const haloMat = keep(glow('#fde68a', 1.9));

  const views = new Map();   /* vip id -> { g, bubble, halo, v, born, leave, arm, T, h } */
  const homeKey = () => (S.me && S.me.home ? G.ck(S.me.home[0], S.me.home[1]) : null);
  const spotOf = (v) => G.vipSpot(G.footOf(S.me.home), v.i);

  function buildArm(suitMat, skinMat, side) {
    const grp = new THREE.Group();
    const M = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; grp.add(m); return m; };
    M(sleeveGeo, suitMat, 0, 0, 0);
    M(cuffGeo, whiteMat, 0, -0.43, 0);
    // Articulated hand (palm + thumb + fingers)
    M(palmGeo, skinMat, 0, -0.49, 0);
    const f1 = M(fingerGeo, skinMat, -0.018, -0.545, 0.008); f1.rotation.x = 0.14;
    const f2 = M(fingerGeo, skinMat, 0.018, -0.545, 0.008); f2.rotation.x = 0.14;
    const th = M(thumbGeo, skinMat, side * -0.042, -0.495, 0.022); th.rotation.z = side * 0.45;
    return grp;
  }

  function build(v) {
    const role = G.VIP.TYPES[v.k] ? v.k : 'spender';
    const T = G.VIP.TYPES[role], g = new THREE.Group(), sp = spotOf(v);
    const M = (geo, mat, x, y, z, p = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; p.add(m); return m; };
    const suit = std(T.col, { rough: 0.40, metal: 0.16 });
    const suitDark = std(T.hat, { rough: 0.42, metal: 0.18 });
    const skin = std(SKIN[v.id % SKIN.length], { rough: 0.54, metal: 0.02 });
    const hair = std(HAIR[v.id % HAIR.length], { rough: 0.62, metal: 0.06 });
    const hat = std(T.hat, { rough: 0.30, metal: 0.24 });
    const accentCol = role === 'spender' ? '#facc15' : role === 'prospector' ? '#38bdf8' : role === 'inspector' ? '#facc15' : '#fde047';
    const accentMat = std(accentCol, { rough: 0.32, metal: 0.35 });

    // Dress shoes + tailored trousers + belt
    for (const sx of [-0.095, 0.095]) {
      M(legGeo, dark, sx, 0.44, 0);
      M(shoeGeo, shoeMat, sx, 0.042, 0.025);
      const toe = M(shoeToeGeo, shoeMat, sx, 0.042, 0.125); toe.scale.set(0.95, 0.72, 1.05);
    }
    const belt = M(waistGeo, shoeMat, 0, 0.80, 0); belt.scale.set(1.04, 1, 0.74);
    M(buckleGeo, goldMat, 0, 0.80, 0.132);

    // Tailored suit jacket + coat-tails + shoulder pads
    const torso = M(jacketGeo, suit, 0, 1.15, 0); torso.scale.set(1.06, 1, 0.72);
    const skirt = M(coatTailGeo, suit, 0, 0.86, 0); skirt.scale.set(1.06, 1, 0.74);
    for (const sx of [-0.23, 0.23]) {
      const pad = M(shoulderGeo, suit, sx, 1.37, 0); pad.scale.set(1.15, 0.78, 0.92);
    }

    // Crisp white dress-shirt V-collar + lapels + necktie/bowtie
    const shirtV = M(shirtVGeo, whiteMat, 0, 1.27, 0.132); shirtV.rotation.x = Math.PI; shirtV.rotation.y = Math.PI / 4; shirtV.scale.set(1.0, 1.0, 0.28);
    for (const sx of [-1, 1]) {
      const colFlap = M(collarGeo, whiteMat, sx * 0.048, 1.39, 0.138); colFlap.rotation.z = sx * -0.42;
      const lap = M(lapelGeo, suitDark, sx * 0.088, 1.25, 0.142); lap.rotation.z = sx * 0.24;
    }
    if (role === 'spender' || role === 'locksmith') {
      // Sculpted bowtie
      M(tieKnotGeo, accentMat, 0, 1.375, 0.156);
      const bwL = M(bowWingGeo, accentMat, -0.044, 1.375, 0.156); bwL.rotation.z = -Math.PI / 2; bwL.scale.set(0.85, 1, 0.45);
      const bwR = M(bowWingGeo, accentMat, 0.044, 1.375, 0.156); bwR.rotation.z = Math.PI / 2; bwR.scale.set(0.85, 1, 0.45);
    } else {
      // Contrasting necktie
      M(tieKnotGeo, accentMat, 0, 1.375, 0.156);
      const blade = M(tieBladeGeo, accentMat, 0, 1.245, 0.158); blade.rotation.x = Math.PI; blade.rotation.y = Math.PI / 4; blade.scale.set(0.9, 1, 0.32);
    }

    // Arms: right arm waves, left off-hand holds the role-specific 3D prop
    const offArm = buildArm(suit, skin, -1);
    offArm.position.set(-0.265, 1.35, 0);
    g.add(offArm);

    const arm = buildArm(suit, skin, 1);
    arm.position.set(0.265, 1.35, 0);
    arm.rotation.z = 0.08;
    g.add(arm);

    // Role-specific 3D held prop in off-hand
    if (role === 'spender') {
      offArm.rotation.set(-0.24, 0, -0.10);
      const propG = new THREE.Group(); propG.position.set(0, -0.54, 0.04);
      M(caseHandleGeo, goldMat, 0, 0.02, 0, propG).rotation.y = Math.PI / 2;
      M(caseBodyGeo, leatherMat, 0, -0.15, 0, propG);
      for (const cy of [-0.03, -0.27]) for (const cz of [-0.175, 0.175]) M(caseTrimGeo, goldMat, 0, cy, cz, propG);
      for (const cz of [-0.09, 0.09]) M(buckleGeo, goldMat, 0.052, -0.05, cz, propG).scale.set(0.35, 0.7, 0.8);
      offArm.add(propG);
    } else if (role === 'prospector') {
      offArm.rotation.set(-0.82, 0.12, -0.10);
      const propG = new THREE.Group(); propG.position.set(0.02, -0.54, 0.10); propG.rotation.x = 0.42;
      M(tabBodyGeo, dark, 0, 0, 0, propG);
      M(tabScrGeo, glow('#38bdf8', 1.9), 0, 0.014, 0, propG);
      const h1 = M(holoBarGeo, glow('#f59e0b', 2.2), -0.05, 0.06, -0.02, propG); h1.scale.y = 0.75;
      const h2 = M(holoBarGeo, glow('#38bdf8', 2.2), 0.0, 0.08, 0.01, propG); h2.scale.y = 1.2;
      const h3 = M(holoBarGeo, glow('#facc15', 2.2), 0.05, 0.055, -0.03, propG); h3.scale.y = 0.65;
      offArm.add(propG);
    } else if (role === 'inspector') {
      offArm.rotation.set(-0.76, 0.10, -0.08);
      const propG = new THREE.Group(); propG.position.set(0.02, -0.54, 0.10); propG.rotation.x = 0.36;
      M(clipBoardGeo, leatherMat, 0, 0, 0, propG);
      M(clipPaperGeo, whiteMat, 0, 0.013, 0.01, propG);
      M(clipMetalGeo, chromeMat, 0, 0.018, -0.125, propG);
      const roll = M(bpRollGeo, bpMat, -0.13, 0.02, 0.0, propG); roll.rotation.x = Math.PI / 2;
      const rollBand = M(cuffGeo, whiteMat, -0.13, 0.02, 0.0, propG); rollBand.rotation.x = Math.PI / 2; rollBand.scale.set(0.72, 0.72, 0.72);
      offArm.add(propG);
    } else {
      // locksmith: glowing ornate golden master key
      offArm.rotation.set(-0.70, 0.08, -0.12);
      const propG = new THREE.Group(); propG.position.set(0, -0.52, 0.06); propG.rotation.x = 0.55;
      const keyGlow = glow('#facc15', 2.2);
      M(keyShaftGeo, keyGlow, 0, 0.12, 0, propG);
      M(keyBowGeo, keyGlow, 0, -0.09, 0, propG);
      M(keyGemGeo, glow('#c084fc', 2.5), 0, -0.09, 0, propG);
      M(keyToothGeo, keyGlow, 0.036, 0.25, 0, propG);
      M(keyToothGeo, keyGlow, 0.028, 0.20, 0, propG).scale.x = 0.72;
      offArm.add(propG);
    }

    // Expressive head + hair + eyebrows + glasses
    M(neckGeo, skin, 0, 1.46, 0);
    M(headGeo, skin, 0, 1.63, 0);
    const nose = M(noseGeo, skin, 0, 1.615, 0.156); nose.rotation.x = Math.PI / 2;
    for (const sx of [-1, 1]) {
      M(scleraGeo, whiteMat, sx * 0.054, 1.648, 0.136);
      M(pupilGeo, eyeMat, sx * 0.054, 1.648, 0.154);
      const brow = M(browGeo, hair, sx * 0.054, 1.698, 0.146); brow.rotation.z = sx * -0.12;
      // Glasses rims, lenses & temples
      M(glassRimGeo, goldMat, sx * 0.056, 1.648, 0.164);
      const lens = new THREE.Mesh(glassLensGeo, glassLensMat); lens.position.set(sx * 0.056, 1.648, 0.163); g.add(lens);
      M(glassArmGeo, goldMat, sx * 0.095, 1.652, 0.098);
    }
    M(glassBridgeGeo, goldMat, 0, 1.654, 0.166);

    // Sculpted hair cap + back volume + styled bangs
    const hCap = M(hairCapGeo, hair, 0, 1.645, -0.01); hCap.rotation.x = -0.22;
    M(hairBackGeo, hair, 0, 1.60, -0.115);
    const bang = M(hairBangGeo, hair, 0.01, 1.735, 0.115); bang.rotation.z = -0.08;

    // Role-specific headgear
    if (role === 'spender') {
      // Tall silk top hat
      M(brimGeo, hat, 0, 1.775, 0);
      M(crownGeo, hat, 0, 1.92, 0);
      M(bandGeo, glow(T.col, 1.4), 0, 1.815, 0);
      M(buckleGeo, goldMat, 0, 1.815, 0.152).scale.set(0.8, 0.8, 0.6);
    } else if (role === 'prospector') {
      // Utility visor/helmet
      M(helmetDomeGeo, hat, 0, 1.69, 0);
      M(helmetBrimGeo, dark, 0, 1.725, 0.15);
      const hud = new THREE.Mesh(visorArcGeo, glow('#f59e0b', 2.2)); hud.position.set(0, 1.71, 0); g.add(hud);
      for (const sx of [-0.175, 0.175]) M(earPodGeo, dark, sx, 1.66, 0);
      M(antennaGeo, chromeMat, 0.178, 1.78, -0.02);
      M(pupilGeo, glow('#38bdf8', 2.5), 0.178, 1.87, -0.02);
    } else if (role === 'inspector') {
      // Safety hard hat with clear protective visor
      const hMat = std('#facc15', { rough: 0.28, metal: 0.18 });
      M(helmetDomeGeo, hMat, 0, 1.70, 0);
      M(helmetRidgeGeo, hMat, 0, 1.855, 0);
      M(helmetBrimGeo, hMat, 0, 1.72, 0.15);
      M(bandGeo, glow(T.col, 1.5), 0, 1.74, 0).scale.set(1.16, 0.5, 1.16);
      const fVisor = new THREE.Mesh(visorArcGeo, visorClearMat); fVisor.position.set(0, 1.66, 0.01); g.add(fVisor);
    } else {
      // Velvet plumed cap
      const cap = M(capDomeGeo, hat, 0, 1.71, 0); cap.scale.set(1.12, 0.95, 1.12);
      M(bandGeo, goldMat, 0, 1.745, 0).scale.set(1.18, 0.65, 1.18);
      const pl = M(plumeGeo, glow('#fde68a', 1.4), -0.14, 1.88, -0.04); pl.rotation.z = 0.52; pl.rotation.x = -0.35;
    }

    const halo = new THREE.Mesh(haloGeo, haloMat); halo.position.y = 2.22; g.add(halo);
    const ring = new THREE.Mesh(ringGeo, glowDecal(T.col, 1.7)); ring.position.y = 0.05; g.add(ring);   /* 5 cm above the floor (floor top = f*FH + 0.1) */
    const bubble = textSprite(`${T.icon} ${T.name} · F`, { color: '#fff', size: 56, scale: 0.75, bill: true, bg: 'rgba(15,23,42,.84)' }); bubble.position.y = 2.58; g.add(bubble);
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
      if (w.halo) { w.halo.position.y = 2.22 + Math.sin(t * 3 + id) * 0.04; w.halo.rotation.y = t * 1.4 + id; }
      w.bubble.position.y = 2.58 + Math.sin(t * 2.5 + id) * 0.07; const bs = d < 3 ? 1.12 : 1; w.bubble.scale.x += ((w.bubble.userData.sx ??= w.bubble.scale.x) * bs - w.bubble.scale.x) * Math.min(1, dt * 8); w.bubble.scale.y += ((w.bubble.userData.sy ??= w.bubble.scale.y) * bs - w.bubble.scale.y) * Math.min(1, dt * 8);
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
