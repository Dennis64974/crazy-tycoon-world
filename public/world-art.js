// ===== Tower workshop. Shared, metre-scaled surface atlases, generated once per client.
// Canvas origin is the NW corner. The slab extends 20 cm beyond the walls.
export function workshopDeck(g, w, h, lines) {
  g.scale(w / 24, h / 24);
  const rect = (x, y, a, b, c) => { g.fillStyle = c; g.fillRect(x, y, a, b); };

  // Clean satin studio epoxy floor with subtle architectural concrete slab seams
  const baseGrad = g.createLinearGradient(0, 0, 24, 24);
  baseGrad.addColorStop(0, '#b5c3d1');
  baseGrad.addColorStop(0.5, '#a8b7c7');
  baseGrad.addColorStop(1, '#9fb0c2');
  rect(0, 0, 24, 24, baseGrad);

  // Subtle 2m tile panel seams with clean top-left specular bevel and soft groove
  for (let i = 2; i < 24; i += 2) {
    rect(i, 0, 0.032, 24, 'rgba(62,79,98,0.22)');
    rect(i + 0.032, 0, 0.028, 24, 'rgba(236,245,255,0.28)');
    rect(0, i, 24, 0.032, 'rgba(62,79,98,0.22)');
    rect(0, i + 0.032, 24, 0.028, 'rgba(236,245,255,0.28)');
  }

  // A clean satin-slate central aisle separates the two banks. Keep all text clear of console interaction pads.
  const aisleGrad = g.createLinearGradient(10, 0, 14, 0);
  aisleGrad.addColorStop(0, '#7c8fa3');
  aisleGrad.addColorStop(0.5, '#899cb0');
  aisleGrad.addColorStop(1, '#7c8fa3');
  rect(10, 0, 4, 24, aisleGrad);
  for (const x of [10, 13.8]) {
    rect(x, 0, 0.20, 24, '#364659');
    rect(x + 0.02, 0, 0.025, 24, 'rgba(220,235,248,0.22)');
    rect(x + 0.065, 0, 0.065, 24, '#f0b44c');
    for (let z = 0.3; z < 24; z += 2) {
      rect(x + 0.055, z, 0.085, 0.44, '#d8f4ff');
    }
  }
  for (let z = 2; z < 24; z += 4) {
    g.strokeStyle = 'rgba(224,238,248,0.68)';
    g.lineWidth = 0.085;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const k of [0, 0.28]) {
      g.beginPath();
      g.moveTo(11.58, z + k);
      g.lineTo(12, z + k - 0.21);
      g.lineTo(12.42, z + k);
      g.stroke();
    }
  }

  // Clean machined bay pads with crisp recessed bevels and studio stenciling
  for (const [bank, x] of lines.X0.entries()) for (const [bay, row] of lines.ROWS.entries()) {
    const y = row + 0.5, a = x - 0.12, len = lines.LEN + 0.24;
    // Outer soft bevel shadow + clean brushed bay pad
    rect(a - 0.03, y - 0.78, len + 0.06, 1.56, 'rgba(28,42,58,0.28)');
    const padGrad = g.createLinearGradient(a, y - 0.75, a, y + 0.75);
    padGrad.addColorStop(0, '#627588');
    padGrad.addColorStop(0.5, '#586b7e');
    padGrad.addColorStop(1, '#4f6274');
    rect(a, y - 0.75, len, 1.5, padGrad);
    rect(a + 0.04, y - 0.71, len - 0.08, 0.03, 'rgba(225,239,252,0.24)');

    for (const edge of [y - 0.78, y + 0.73]) {
      rect(a, edge, len, 0.05, '#ebb04d');
      for (let i = 0; i < 9; i++) {
        rect(x + i + 0.42, edge - 0.02, 0.16, 0.095, '#334456');
        rect(x + i + 0.45, edge, 0.10, 0.03, 'rgba(210,226,240,0.3)');
      }
    }
    for (const end of [a, a + len - 0.65]) {
      for (let i = 0; i < 4; i++) {
        g.save();
        g.translate(end + 0.12 + i * 0.135, y + 0.55);
        g.transform(1, 0, -0.42, 1, 0, 0);
        rect(0, 0, 0.07, 0.16, '#f6be58');
        g.restore();
      }
    }
    g.fillStyle = '#e8f0f6';
    g.font = '800 0.50px Inter, Arial, sans-serif';
    g.textAlign = 'center';
    g.fillText((bank ? 'B' : 'A') + '–0' + (bay + 1), x + lines.LEN - 1.25, y + 1.48);
    rect(x + 1.8, y + 1.22, 4.9, 0.038, 'rgba(224,237,247,0.82)');
  }

  // Soft studio overhead softbox light pools (smooth, clean falloff)
  for (let y = 2; y < 24; y += 4) for (let x = 2; x < 24; x += 4) {
    const p = g.createRadialGradient(x, y, 0, x, y, 3.1);
    p.addColorStop(0, 'rgba(244,250,255,0.22)');
    p.addColorStop(0.55, 'rgba(222,238,255,0.08)');
    p.addColorStop(1, 'rgba(200,224,250,0)');
    rect(x - 3.1, y - 3.1, 6.2, 6.2, p);
  }
  // Soft ambient occlusion perimeter near walls (gentle Cycles-like contact shading)
  for (let i = 0; i < 4; i++) {
    const fall = g.createLinearGradient(0, 0, 0, 1.5);
    fall.addColorStop(0, 'rgba(14,24,38,0.36)');
    fall.addColorStop(0.45, 'rgba(14,24,38,0.12)');
    fall.addColorStop(1, 'rgba(14,24,38,0)');
    rect(0, 0, 24, 1.5, fall);
    g.translate(24, 0);
    g.rotate(Math.PI / 2);
  }
}

// One four-metre cassette. The emissive mask drives the reflected strips as well.
export function workshopCeiling(g, w, h, light = false) {
  g.scale(w / 256, h / 256);
  const rect = (x, y, a, b, c) => { g.fillStyle = c; g.fillRect(x, y, a, b); };
  rect(0, 0, 256, 256, light ? '#000000' : '#213040');
  if (!light) {
    for (const y of [6, 166]) {
      const p = g.createLinearGradient(0, y, 0, y + 84);
      p.addColorStop(0, '#44576a');
      p.addColorStop(0.28, '#73879b');
      p.addColorStop(0.75, '#596d81');
      p.addColorStop(1, '#3b4d60');
      rect(6, y, 244, 84, p);
      // Clean crisp panel top bevel highlight & bottom groove
      rect(6, y, 244, 2, 'rgba(225,238,250,0.34)');
      rect(6, y + 82, 244, 2, 'rgba(14,24,36,0.35)');
      for (const x of [10, 241]) rect(x, y, 4, 84, '#2b3b4c');
      // Subtle recessed acoustic louver slots
      for (let x = 94; x < 164; x += 6) rect(x, y + 30, 3, 24, '#273545');
      for (const x of [22, 230]) for (const dy of [8, 72]) {
        rect(x, y + dy, 4, 4, '#b8c7d6');
      }
    }
    // Central recessed light bay channel
    rect(0, 94, 256, 68, '#384b5f');
    rect(0, 98, 256, 60, '#182433');
    rect(0, 100, 256, 2, '#c89452');
    rect(0, 154, 256, 2, '#c89452');
    rect(20, 105, 216, 46, '#6e8294');
    rect(23, 107, 210, 42, '#203244');
  } else {
    // Smooth studio diffuser spill
    const p = g.createRadialGradient(128, 128, 14, 128, 128, 124);
    p.addColorStop(0, '#6a97b8');
    p.addColorStop(0.65, '#193044');
    p.addColorStop(1, '#000000');
    rect(0, 0, 256, 256, p);
  }
  // Clean recessed softbox LED troffers
  for (const x of [28, 131]) for (const y of [111, 130]) {
    rect(x, y, 97, 15, light ? '#cceeff' : '#8da5b5');
    rect(x + 2, y + 2, 93, 11, light ? '#fff8e8' : '#e6f1f7');
  }
  for (const x of [9, 242]) rect(x, 119, 5, 18, light ? '#ffbc5e' : '#e89d3c');
}

// Shipping cases and drive treads use the existing animated mesh UVs.
export function cargoSkin(g) {
  const r = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  r(0, 0, 128, 128, '#2d3b4d');
  r(5, 5, 118, 118, '#c86f28');
  // Clean molded ribs with crisp bevel highlight and soft recess shadow
  for (let y = 10; y < 119; y += 22) {
    const rib = g.createLinearGradient(0, y, 0, y + 18);
    rib.addColorStop(0, '#f5a142');
    rib.addColorStop(0.55, '#e88b2e');
    rib.addColorStop(1, '#c96f20');
    r(8, y, 112, 18, rib);
    r(8, y, 112, 2, '#ffd884');
    r(8, y + 17, 112, 2.5, '#8c4119');
  }
  // Brushed metallic structural straps with clean specular edge & rivets
  for (const x of [17, 97]) {
    r(x - 2, 0, 18, 128, 'rgba(30,22,16,0.45)');
    r(x, 0, 14, 128, '#465468');
    r(x, 0, 3, 128, '#b4c6d4');
    r(x + 12, 0, 2, 128, '#2a3545');
    for (const y of [11, 109]) {
      r(x + 4, y + 1, 6, 6, '#222d3b');
      r(x + 5, y, 5, 5, '#d5e3ec');
    }
  }
  // Crisp minimalist shipping manifest plate
  r(39, 43, 50, 42, 'rgba(18,28,42,0.35)');
  r(40, 44, 48, 40, '#f8f2e4');
  r(44, 48, 30, 5, '#1e2c3e');
  r(76, 48, 8, 5, '#e88b2e');
  for (let x = 44; x < 84; x += 5) r(x, 59, (x % 3) + 1.5, 18, '#2a3a4c');
}

export function driveTread(g, colour, tier) {
  const r = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  r(0, 0, 128, 128, '#141c26');
  // Machined modular conveyor slats with crisp beveled leading edges
  for (let x = 0; x < 128; x += 16) {
    const slat = g.createLinearGradient(x + 1, 0, x + 15, 0);
    slat.addColorStop(0, '#4d5d70');
    slat.addColorStop(0.18, '#364354');
    slat.addColorStop(1, '#293442');
    r(x + 1, 0, 14, 128, slat);
    r(x + 1, 0, 1.8, 128, 'rgba(195,216,236,0.32)');
    for (const y of [7, 111]) {
      r(x + 3, y, 10, 10, '#1a232e');
      r(x + 5, y + 2, 6, 5, '#8998a8');
    }
  }
  // Clean accent side rails
  for (const y of [22, 102]) {
    r(0, y - 1, 128, 5, 'rgba(10,16,24,0.45)');
    r(0, y, 128, 3, colour);
  }
  // Crisp directional chevrons
  g.strokeStyle = colour;
  g.lineWidth = 9 + tier;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  for (const x of tier >= 2 ? [19, 62, 104] : [31, 95]) {
    g.beginPath();
    g.moveTo(x - 11, 37);
    g.lineTo(x + 10, 64);
    g.lineTo(x - 11, 91);
    g.stroke();
  }
}

// Blender-style studio softbox strips in the reflection probe create silky, clean specular highlights
// on brushed metal and satin surfaces. Only in the occasional PMREM capture, never in the player's scene.
export function workshopProbe(T, scene) {
  const panel = new T.PlaneGeometry(1, 1);
  for (const [x, y, z, w, h, r, g, b] of [
    [0, 20, 4, 22, 12, 2.2, 2.35, 2.55],     // Overhead studio key softbox
    [-22, 9, 6, 18, 4, 2.0, 2.8, 3.6],       // Cool studio rim strip
    [14, 7, -22, 20, 3.2, 3.4, 2.7, 1.9],    // Warm studio fill strip
    [22, 6, 4, 6, 12, 1.8, 2.3, 3.0],        // Right vertical bounce card
    [-6, 12, 24, 18, 3.5, 2.1, 2.5, 3.0],    // Back fill softbox
  ]) {
    const m = new T.Mesh(panel, new T.MeshBasicMaterial({ color: new T.Color(r, g, b) }));
    m.scale.set(w, h, 1);
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    scene.add(m);
  }
}
