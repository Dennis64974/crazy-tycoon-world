// ⛏️ The Mine (dig-deeper, U10): everything the player sees and touches. Rules: shared/mine.js · server: mine-server.js.
// client.js owns the mode switch (S.inMine), the camera helpers and the modal box and hands them over as ctx; this file has the
// shaft renderer (only the layers around you), walking + jet, digging, the outpost, the HUD (#m2) and the shop pages (panel()).
// Mine space: x, z = shaft cells, Y up, the surface deck at Y = 0; "depth" y counts down, so block layer y fills Y from -(y + 1) to -y.
import * as THREE from 'three';
import { mineModel, minePart, mineGeo, toolLook, MINE_MAT } from './mine-models.js';

const ORIGIN = new THREE.Vector3(-4000, 0, 4000), HALF = 15, CAP = 9000, EYE = 1.55, R = 0.3, H = 1.7;

const _later = []; const mineModelsLater = (fn) => _later.push(fn);   // files to fetch the first time you enter the Mine
export function createMine(ctx) {
  const { MINE, G, S, scene, camera, send, el, fmt, toast, sfx, footsteps, moveFR, moveK, holdFire, modalOpen, typing, box, cyl, std, glow, decal, textSprite, prop, TOUCH } = ctx;
  const W = MINE.SHAFT.W, D = MINE.SHAFT.D, V3 = THREE.Vector3;
  const root = new THREE.Group(); root.position.copy(ORIGIN); root.visible = false; scene.add(root);
  const st = { on: false, ready: false, seed: 1, deltas: {}, tool: 1, overclock: 0, pack: 1, lamp: 1, suit: 1, elev: [0], maxDepth: 0, bestDepth: 0, cargo: {}, cargoCount: 0, packCap: 25, extra: 0, shards: 0, talents: {}, drills: [], ctr: [], prestige: 0, coreTokens: 0, shield: 100, mult: 1, heart: 0 };
  const cd = { recall: 0, scan: 0, sat: 0, refresh: 0, surge: 0, spore: 0 };   // when they are ready again / run out (performance.now)
  const P = { x: 10, y: 0, z: -3.2, vy: 0, ground: true, fuel: 1, eye: 0, jet: false };

  // ---------------- The rock ----------------
  let bits = {}; const layers = new Map(); let dirty = true, builtAt = -999;
  function setDeltas(dl) {
    bits = {}; layers.clear(); dirty = true;
    for (const k in dl || {}) { const e = dl[k], b = (bits[k] = new Uint8Array(2500)); if (Array.isArray(e)) for (const i of e) b[i >> 3] |= 1 << (i & 7); else if (e && e.b64) { const s = atob(e.b64); for (let i = 0; i < s.length && i < 2500; i++) b[i] = s.charCodeAt(i); } }
  }
  function layer(y) {   // one layer of block ids, generated once
    let L = layers.get(y); if (L) return L;
    L = new Uint8Array(W * D); const b = bits[MINE.chunkIndex(y)];
    for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) { const c = MINE.cellIndex(x, y, z); if (!(b && b[c >> 3] & (1 << (c & 7)))) L[z * W + x] = MINE.blockAt(st.seed, x, y, z); }
    if (layers.size > 90) for (const k of layers.keys()) if (Math.abs(k - y) > 40) layers.delete(k);
    layers.set(y, L); return L;
  }
  const at = (x, y, z) => (y <= 0 || y >= MINE.MAX_ENDLESS_DEPTH ? 0 : x < 0 || z < 0 || x >= W || z >= D ? 255 : layer(y)[z * W + x]);   // 255 = the shaft wall
  function setCell(x, y, z, id) {
    if (x < 0 || z < 0 || x >= W || z >= D || y < 1) return; layer(y)[z * W + x] = id; dirty = true;
    const k = MINE.chunkIndex(y), b = bits[k] || (bits[k] = new Uint8Array(2500)), c = MINE.cellIndex(x, y, z); if (id) b[c >> 3] &= ~(1 << (c & 7)); else b[c >> 3] |= 1 << (c & 7);
  }
  const uHost = { value: new THREE.Color('#565963') };   // the rock around ore veins takes the stratum's colour
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.08 });
  mat.onBeforeCompile = (sh) => { ctx.voxelMat.onBeforeCompile(sh); sh.uniforms.uHost = uHost; sh.fragmentShader = 'uniform vec3 uHost;\n' + sh.fragmentShader.replace('vec3(0.34, 0.35, 0.40)', 'uHost'); };
  mat.customProgramCacheKey = () => 'mineVoxel-m2';
  const geo = box(0.985, 0.985, 0.985).clone(), kind = new THREE.InstancedBufferAttribute(new Float32Array(CAP), 1); geo.setAttribute('aKind', kind);
  const rock = new THREE.InstancedMesh(geo, mat, CAP); rock.count = 0; rock.frustumCulled = false; rock.receiveShadow = true; rock.setColorAt(0, new THREE.Color()); root.add(rock);
  // small things growing on the rock: crystals, mushrooms, icicles, embers (one mesh, coloured per stratum)
  const DECO = [null, { c: '#d47c46', n: 0.02 }, { c: '#b78bff', n: 0.035 }, { c: '#9beeff', n: 0.07, up: 1 }, { c: '#4affc3', n: 0.11 }, { c: '#a855f7', n: 0.04 }, { c: '#ff6a2a', n: 0.05 }, { c: '#ff5fe0', n: 0.05 }];
  const deco = new THREE.InstancedMesh(new THREE.ConeGeometry(0.09, 0.42, 5), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.35 }), 700); deco.count = 0; deco.frustumCulled = false; root.add(deco);
  deco.setColorAt(0, new THREE.Color()); deco.material.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor;'); };
  // 💎 Blender pieces on the rock (models/mine/pieces.glb): ore crusts, crystals, geodes, pods, crates, mushrooms... One instanced mesh per shape
  const PIECE = { coal: 'nugget', copper: 'nugget', iron: 'nugget', silver: 'nugget', geode: 'geode', spore_pod: 'pod', gas_pocket: 'pod', crate: 'crate', core_heart: 'heart' }, PCAP = { nugget: 420, crystal: 420, geode: 90, pod: 90, crate: 40, shard: 260, icicle: 260, shroom: 420 };
  const PK = MINE.BLOCKS.map((b) => (!b.id || (b.rock && !PIECE[b.key]) ? null : PIECE[b.key] || (b.look > 1 ? 'crystal' : null))), PDECO = ['shard', 'shard', 'shard', 'icicle', 'shroom', 'shard', 'shard', 'shard']; let pcs = null, heartG = null;
  mineModelsLater(() => { mineModel('pieces').then((sc) => { if (!sc) return; const p = {}; for (const k in PCAP) { const g = mineGeo(sc, k); if (!g) return; const m = new THREE.InstancedMesh(g, k === 'nugget' ? MINE_MAT.nugget : k === 'crate' ? MINE_MAT.paint : MINE_MAT.crystal, PCAP[k]); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.setColorAt(0, new THREE.Color()); m.userData.prop = true; root.add(m); p[k] = m; } pcs = p; dirty = true; });
    mineModel('heart').then((sc) => { if (!sc) return; heartG = sc.clone(true); heartG.position.set(10.5, -400.5, 10.5); heartG.visible = false; root.add(heartG); dirty = true; }); });
  const FACES = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].map((n) => { const N = new V3(...n), base = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), N); return { n, q: [0, 1, 2, 3, 4].map((i) => base.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), i * 1.2566))) }; });
  const PCOL = MINE.BLOCKS.map((b) => { const c = new THREE.Color(b.color); return b.key === 'coal' ? c.multiplyScalar(1.3) : b.key === 'core_heart' ? c : c.lerp(new THREE.Color('#ffffff'), 0.12); });
  const piece = (k, x, Y, z, q, sc, col) => { const m = pcs[k]; if (m.count >= PCAP[k]) return; _m.compose(_p.set(x, Y, z), q, _s.set(sc, sc, sc)); m.setMatrixAt(m.count, _m); m.setColorAt(m.count++, col); };
  const WHITE = new THREE.Color(1, 1, 1), GEODEC = new THREE.Color('#4b3a66'), GEMC = MINE.BLOCKS.map((b) => new THREE.Color(b.color).multiplyScalar(0.42));   // gem blocks are darker than the crystals on them
  function orePieces(k, x, y, z, id, open) {   // the open faces of an ore block get a crust
    const h = Math.abs(Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453) % 1; let left = k === 'nugget' && h > 0.5 ? 2 : 6;
    for (let j = 0; j < 6 && left; j++) { const f = (j + ((h * 60) | 0)) % 6; if (!open[f]) continue; left--; const n = FACES[f].n, o = 0.48, w = k === 'geode' ? 0 : 0.12; const a = ((h * 97) % 1 - 0.5) * w, b = ((h * 331) % 1 - 0.5) * w; piece(k, x + 0.5 + n[0] * o + (n[0] ? 0 : a), -y - 0.5 + n[1] * o + (n[1] ? 0 : a + b), z + 0.5 + n[2] * o + (n[2] ? 0 : b), FACES[f].q[((h * 500) | 0) % 5], k === 'geode' ? 0.95 : (k === 'crystal' ? 1.15 : 0.78) + 0.3 * ((h * 613) % 1), PCOL[id]); }
  }
  const _open = [0, 0, 0, 0, 0, 0];
  const _m = new THREE.Matrix4(), _c = new THREE.Color(), _q = new THREE.Quaternion(), UPQ = new THREE.Quaternion(), DNQ = new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), Math.PI), _s = new V3(), _p = new V3();
  const DECOC = DECO.map((d) => new THREE.Color(d ? d.c : '#fff'));
  const ROCKC = MINE.STRATA.map((s) => new THREE.Color(MINE.blockInfo(s.ores[0]).color)), WALLC = ROCKC.map((c) => c.clone().multiplyScalar(0.55)), COL = MINE.BLOCKS.map((b) => new THREE.Color(b.color));
  WALLC[0].set('#5b4a3c'); const HOSTC = ROCKC.map((c, i) => c.clone().lerp(new THREE.Color('#565963'), i < 3 ? 0.7 : 0.25));
  function rebuild() {
    dirty = false; const cy = Math.max(0, Math.floor(-P.y)); builtAt = cy; let n = 0, dn = 0; if (pcs) for (const k in pcs) pcs[k].count = 0; const y0 = Math.max(1, cy - HALF), y1 = cy + HALF + (cy < 12 ? 10 : 0);
    for (let y = y0; y <= y1; y++) {
      const L = layer(y), up = y > 1 ? layer(y - 1) : null, dw = layer(y + 1), si = MINE.stratumIndex(y), dc = DECO[si];
      for (let z = -1; z <= D; z++) for (let x = -1; x <= W; x++) {
        if (n >= CAP) break; const wall = x < 0 || z < 0 || x >= W || z >= D;
        if (wall) { const ix = x < 0 ? 0 : x >= W ? W - 1 : x, iz = z < 0 ? 0 : z >= D ? D - 1 : z; if ((x !== ix && z !== iz) || L[iz * W + ix]) continue;
          _m.makeTranslation(x + 0.5, -y - 0.5, z + 0.5); rock.setMatrixAt(n, _m); rock.setColorAt(n, WALLC[si]); kind.array[n++] = 1; continue; }
        const i = z * W + x, id = L[i];
        if (!id) { if (dc && dn < 700 && up) { const h = Math.abs(Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453) % 1; if (h < dc.n) { const ceil = dc.up && up[i], floor = dw[i]; if (ceil || floor) { const k = 0.7 + h / dc.n; if (pcs) { piece(PDECO[si], x + 0.25 + 0.5 * ((h * 977) % 1), ceil ? -y + 0.01 : -y - 1.01, z + 0.25 + 0.5 * ((h * 613) % 1), FACES[ceil ? 1 : 0].q[((h * 5000) | 0) % 5], k * 0.85, DECOC[si]); continue; } _p.set(x + 0.25 + 0.5 * ((h * 977) % 1), ceil ? -y - 0.2 * k : -y - 1 + 0.2 * k, z + 0.25 + 0.5 * ((h * 613) % 1)); _s.set(k, k, k); _m.compose(_p, ceil ? DNQ : UPQ, _s); deco.setMatrixAt(dn, _m); deco.setColorAt(dn++, _c.set(dc.c)); } } } continue; }
        if (!(y === 1 || !up[i] || !dw[i] || (x > 0 && !L[i - 1]) || (x < W - 1 && !L[i + 1]) || (z > 0 && !L[i - W]) || (z < D - 1 && !L[i + W]))) continue;
        const pk = PK[id]; if (pk === 'heart') { if (heartG) continue; } else if (pk && pcs) {
          if (pk === 'crate') { piece('crate', x + 0.5, -y - 0.5, z + 0.5, UPQ, 1, WHITE); continue; }
          _open[0] = up ? !up[i] : 1; _open[1] = !dw[i]; _open[2] = x < W - 1 && !L[i + 1]; _open[3] = x > 0 && !L[i - 1]; _open[4] = z < D - 1 && !L[i + W]; _open[5] = z > 0 && !L[i - W]; orePieces(pk, x, y, z, id, _open);
        }
        _m.makeTranslation(x + 0.5, -y - 0.5, z + 0.5); rock.setMatrixAt(n, _m); rock.setColorAt(n, pcs && pk === 'geode' ? GEODEC : pcs && pk === 'crystal' && MINE.BLOCKS[id].look === 14 ? GEMC[id] : COL[id]); kind.array[n++] = pk === 'geode' && pcs ? 1 : MINE.BLOCKS[id].look;
      }
    }
    rock.count = n; kind.needsUpdate = rock.instanceMatrix.needsUpdate = rock.instanceColor.needsUpdate = true;
    deco.count = dn; deco.instanceMatrix.needsUpdate = true; deco.instanceColor.needsUpdate = true;
    if (pcs) for (const k in pcs) { const m = pcs[k]; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }
  }

  // ---------------- The outpost (sunlit) and the lift landings ----------------
  const top = new THREE.Group(); root.add(top); const rigs = new THREE.Group(); root.add(rigs); let beamM = null, sellGlow = null; const spin = [];
  /* shows the code-built version until the Blender model is there; parts = [[node, axis, speed]] keep turning */
  function model(name, parent, x, y, z, fallback, parts = []) {
    const g = new THREE.Group(), had = spin.length; g.position.set(x, y, z); parent.add(g); if (fallback) fallback(g); const old = spin.splice(had); spin.push(...old);
    mineModel(name).then((sc) => { if (!sc || !g.parent) return; for (const o of old) { const i = spin.indexOf(o); if (i >= 0) spin.splice(i, 1); } g.clear(); const c = sc.clone(true); g.add(c); for (const [n, a, v] of parts) { const o = minePart(c, n); if (o) spin.push([o, a, v]); } g.userData.model = c; });
    return g;
  }
  function buildOutpost() {
    const later = [];   // models with a code-built fallback go in after the static merge
    const put = (g, m, x, y, z, p = top) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
    const dirt = std('#a98b62', { rough: 0.95 }), plank = std('#8a623b', { rough: 0.8 }), dark = std('#4a3524', { rough: 0.85 }), steel = std('#56616f', { metal: 0.6, rough: 0.4 }), yellow = std('#f0a92b', { rough: 0.45 }), cliff = std('#8d7454', { rough: 1 });
    for (const [x, z, w, d] of [[10, -27, 120, 54], [10, 47, 120, 54], [-25, 10, 50, 20], [45, 10, 50, 20]]) put(new THREE.BoxGeometry(w, 1, d), dirt, x, -0.5, z);   // the quarry floor around the shaft
    const crags = new THREE.Group(); let s = 77; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 34; i++) { const a = (i / 34) * Math.PI * 2, r = 34 + rnd() * 7, h = 7 + rnd() * 12, g = new THREE.DodecahedronGeometry(5 + rnd() * 3, 0), o = put(g, cliff, 10 + Math.cos(a) * r, h * 0.25, 8 + Math.sin(a) * r, crags); o.scale.set(1, h / 7, 1); o.rotation.y = rnd() * 6; o.castShadow = false; }
    later.push(() => { top.add(crags); mineModel('rocks').then((sc) => { if (!sc) return; const L = [[], [], []]; let q = 41; const rn = () => ((q = (q * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 30; i++) { const a = (i / 30) * Math.PI * 2, r = 36 + rn() * 6, k = 0.95 + rn() * 0.4; L[i % 3].push([10 + Math.cos(a) * r, -0.3, 8 + Math.sin(a) * r, rn() * 6.28, k, k * (0.85 + rn() * 0.5)]); }
      for (let i = 0; i < 26; i++) { const a = rn() * Math.PI * 2, r = 24 + rn() * 9, k = 0.07 + rn() * 0.16; L[2].push([10 + Math.cos(a) * r, -0.06, 8 + Math.sin(a) * r, rn() * 6.28, k, k]); }   // boulders
      ['cliffA', 'cliffB', 'cliffC'].forEach((n, j) => { const g2 = mineGeo(sc, n); if (!g2) return; const im = new THREE.InstancedMesh(g2, MINE_MAT.paint, L[j].length), e = new THREE.Euler(); L[j].forEach((v, i) => { _m.compose(_p.set(v[0], v[1], v[2]), _q.setFromEuler(e.set(0, v[3], 0)), _s.set(v[4], v[5], v[4])); im.setMatrixAt(i, _m); }); im.receiveShadow = true; im.frustumCulled = false; im.userData.prop = true; top.add(im); }); crags.visible = false; }); });
    for (let x = -1.4; x < 22; x += 1.02) for (const z of [-0.75, D + 0.75]) put(box(0.98, 0.08, 1.4), rnd() < 0.5 ? plank : dark, x, 0.03 + rnd() * 0.02, z);      // boards round the edge
    for (let z = 0.6; z < D; z += 1.02) for (const x of [-0.75, W + 0.75]) put(box(1.4, 0.08, 0.98), rnd() < 0.5 ? plank : dark, x, 0.03 + rnd() * 0.02, z);
    for (let i = 0; i < 8; i++) for (const [x, z] of [[i * 2.9 - 0.2, D + 1.6]]) { put(box(0.14, 1.1, 0.14), dark, x, 0.55, z); if (i < 7) put(box(2.9, 0.1, 0.08), plank, x + 1.45, 0.95, z); }
    // head frame over the shaft with the lift wheel
    later.push(() => model('headframe', top, 10, 0, 10, (g) => { for (const [x, z] of [[-10.6, -3], [-10.6, 3], [10.6, -3], [10.6, 3]]) put(box(0.35, 9, 0.35), steel, x, 4.5, z, g);
      for (const z of [-3, 3]) put(box(W + 1.6, 0.4, 0.4), steel, 0, 9, z, g); put(box(0.5, 0.5, 6.4), steel, 0, 9.4, 0, g);
      const wheel = put(new THREE.TorusGeometry(1.2, 0.13, 8, 28), yellow, 0, 10.4, 0, g); spin.push([wheel, 'z', 0.6]); put(cyl(0.03, 0.03, 8.6, 6), std('#1f2937'), 0, 5, 0, g); }, [['wheel', 'z', 0.6]]));
    later.push(() => model('board', top, 7.3, 0, -7.7));   // the contract board
    // stations: a pad you walk on + a machine behind it + a big sign
    const station = (id, text, col, signY, parts, back, build) => { const [x, z] = MINE.STATIONS[id]; const ring = put(new THREE.CylinderGeometry(1.5, 1.6, 0.12, 40), std('#2b3340', { metal: 0.4, rough: 0.5 }), x, 0.06, z); ring.castShadow = false;
      const glowM = put(new THREE.RingGeometry(1.12, 1.4, 48), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -2 }), x, 0.16, z); glowM.rotation.x = -Math.PI / 2; glowM.castShadow = false;
      const sign = textSprite(text, { color: col, size: 56, scale: 1.05, bill: true }); sign.position.set(x, signY, z - 1.8); top.add(sign); later.push(() => model(id === 'sell' ? 'refinery' : id, top, x, 0, z - 2.6 - back, (g) => build((a, b, x2, y2, z2) => put(a, b, x2, y2, z2, g)), parts)); return glowM; };
    sellGlow = station('sell', '💠 Refinery', '#ffd166', 3.55, [['gear', 'z', 0.9]], 0, (put, x = 0, z = 0) => { put(box(3, 1.5, 1.6), yellow, x, 0.75, z); put(box(2.2, 0.5, 1.1), std('#1f2937'), x, 1.6, z); const f = put(new THREE.CylinderGeometry(1.25, 0.6, 0.9, 4), steel, x, 2.2, z); f.rotation.y = Math.PI / 4; put(cyl(0.28, 0.34, 3.2, 12), steel, x + 1.8, 1.6, z - 0.3); put(box(0.9, 0.5, 0.05), glow('#ff7a1a', 2.4), x, 0.75, z + 0.83); });
    station('forge', '🛠️ Gear Forge', '#7dd3fc', 4.2, [], 0, (put, x = 0, z = 0) => { put(box(2.8, 1.1, 1), dark, x, 0.55, z); put(box(3, 0.16, 1.3), steel, x, 1.18, z); put(box(3, 2.2, 0.15), plank, x, 2.1, z - 0.7); for (let i = 0; i < 4; i++) { const t = put(cyl(0.05, 0.05, 1.1, 8), std('#9a6233'), x - 1 + i * 0.66, 2.3, z - 0.58); t.rotation.z = 0.25; put(box(0.5, 0.13, 0.1), glow(['#b8bec8', '#c87442', '#38e8ff', '#ff4fd8'][i], 0.7), x - 1.12 + i * 0.66, 2.8, z - 0.55); } });
    station('lift', '🛗 Shaft Lift', '#86efac', 5.2, [['wheel', 'z', -1.6]], 0, (put, x = 0, z = 0) => { for (const [a, b] of [[-1.2, -0.9], [1.2, -0.9], [-1.2, 0.9], [1.2, 0.9]]) put(box(0.16, 3.2, 0.16), steel, x + a, 1.6, z + b); put(box(2.7, 0.18, 2.1), steel, x, 3.2, z); put(box(2.3, 0.14, 1.7), yellow, x, 0.12, z); put(box(2.3, 1, 0.06), std('#16a34a', { opacity: 0.35 }), x, 0.7, z - 0.86); spin.push([put(new THREE.TorusGeometry(0.42, 0.08, 8, 20), yellow, x, 3.75, z), 'z', -1.6]); });
    station('core', '🔶 Core Terminal', '#fbbf24', 4, [['core', 'y', 0.8], ['ring', 'y', -1.1]], 0.5, (put, x = 0, z = 0) => { put(cyl(1.1, 1.4, 0.5, 8), steel, x, 0.25, z); const h = put(new THREE.IcosahedronGeometry(0.75, 0), glow('#ffcf5a', 1.6), x, 1.9, z); spin.push([h, 'y', 0.8]); const t = put(new THREE.TorusGeometry(1.15, 0.05, 6, 40), glow('#ff8a1f', 1.8), x, 1.9, z); t.rotation.x = 1.2; spin.push([t, 'y', -1.1]); });
    for (const [k, x, z, o] of [['tnt', 20, -7.4], ['crate2', 21.2, -6.2], ['crate', 0.4, -8, { h: 0.9 }], ['dBarrel', -0.8, -7.2], ['sTent', 25, -2, { ry: -1.2 }], ['sFire', 23.4, -4.4], ['rGoldBig', 12.6, -8.6, { h: 0.7 }], ['rIronOre', 7.4, -8.4], ['generator', -4, -4, { h: 0.9 }], ['dRocks', 27, 14], ['lantern', 13.4, -3.4, { h: 0.5 }]]) prop(top, k, x, 0, z, o || {});
    const skip = new Set(spin.map((x) => x[0])); ctx.mergeStatic(top, (o) => skip.has(o) || o.userData.prop || (o.material && o.material.transparent)); for (const f of later) f();
  }
  const RIGM = {};
  function buildRigs() {   // lamps + your Auto-Drills at every lift landing
    for (let i = spin.length - 1; i >= 0; i--) { let o = spin[i][0]; while (o && o !== rigs) o = o.parent; if (o) spin.splice(i, 1); } rigs.clear(); RIGM.steel ??= std('#56616f', { metal: 0.6, rough: 0.4 }); RIGM.y ??= std('#f0a92b', { rough: 0.45 }); RIGM.lamp ??= glow('#ffe0a3', 2.6); const list = [];
    for (const d of st.elev) { if (!d) continue; const g = new THREE.Group(); g.position.set(0, -(d + 3), 0);
      const fall = (g2) => { const put = (geo2, m, x, y, z) => { const o = new THREE.Mesh(geo2, m); o.position.set(x - 10.5, y, z - 10.5); g2.add(o); return o; };
      for (const [x, z] of [[8.15, 8.15], [12.85, 8.15], [8.15, 12.85], [12.85, 12.85]]) { put(box(0.18, 2.9, 0.18), RIGM.steel, x, 1.45, z); put(box(0.24, 0.24, 0.24), RIGM.lamp, x, 2.5, z); } }; model('landing', g, 10.5, 0, 10.5, fall);
      const sign = textSprite(`🛗 ${d} m`, { color: '#86efac', size: 48, scale: 0.6, bill: true }); sign.position.set(10.5, 2.55, 8.3); g.add(sign);
      if (st.drills.some((q) => q.depth === d)) { const dr = model('autodrill', g, 9.17, 0, 9.05, (g2) => { const b = new THREE.Mesh(box(1.1, 0.8, 0.8), RIGM.y); b.position.set(0, 0.45, 0); const c = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.9, 7), RIGM.steel); c.position.set(-0.8, 0.5, 0); c.rotation.z = Math.PI / 2; g2.add(b, c); }, [['bit', 'x', 9]]); dr.userData.rig = 1; }
      g.userData.d = d; rigs.add(g); list.push(g); }
  }

  // ---------------- Hand tools: picks (tier 1-2) reuse the world's pick, then drills and beams ----------------
  const gun = new THREE.Group(); gun.visible = false; ctx.vmCam.add(gun); let gunTier = 0, bit = null, gunModel = false, grip = null, gripRef = null;
  const TCOL = ['', '#b8bec8', '#e0a15a', '#ffcc33', '#ff7a45', '#4affc3', '#a855f7', '#ff4d2e', '#ff4fd8', '#8bf0ff', '#ffe27a'];
  function clearGun() { for (const c of [...gun.children]) { gun.remove(c); c.traverse((o) => { if (o.geometry && !o.geometry.userData.keep && c !== grip) o.geometry.dispose(); }); } bit = grip = gripRef = null; gunModel = false; }
  function holdGrip() { const src = ctx.pick.group.children[1]; if (!src || src.children[0] === gripRef) return; if (grip) gun.remove(grip); gripRef = src.children[0]; grip = src.clone(true); grip.scale.setScalar(0.86); grip.position.set(0, -0.03, 0.1); gun.add(grip); }   // your own hand (skin, gloves, sleeve) on the tool's handle
  function buildGun(t) {
    gunTier = t; clearGun(); mineModel('tool-' + t).then((sc) => { if (!sc || gunTier !== t) return; const c = toolLook(sc.clone(true));
      if (t < 2) { const h = ctx.pick.group.children[0]; for (const o of [...h.children]) h.remove(o); h.add(c); return; }   // the pick swings in the world's pick hand
      clearGun(); gun.add(c); gunModel = true; bit = minePart(c, 'bit'); });
    mineModel('tool-' + Math.min(t + 1, MINE.TOOLS.length));   // the next one is ready when you buy it
    if (t < 2) { ctx.pick.build(2); return; }
    const col = TCOL[t], body = std('#39424f', { metal: 0.6, rough: 0.35 }), hull = std(col, { metal: 0.35, rough: 0.35 }), black = std('#15191f', { rough: 0.7 }), add = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); gun.add(o); return o; };
    add(box(0.13, 0.14, 0.34), hull, 0, 0, 0); add(box(0.1, 0.06, 0.26), body, 0, 0.09, 0.02); add(box(0.05, 0.16, 0.07), black, 0, -0.14, 0.1); const c1 = add(cyl(0.06, 0.07, 0.1, 18), body, 0, 0, -0.21); c1.rotation.x = Math.PI / 2;
    for (const sx of [-0.07, 0.07]) add(box(0.012, 0.03, 0.24), glow(col, 1.6), sx, 0.02, 0);
    if (t < 6) { bit = new THREE.Group(); bit.position.z = -0.27; const cone = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.3, 14), std('#c9d2dc', { metal: 0.9, rough: 0.2 })); cone.rotation.x = -Math.PI / 2; cone.position.z = -0.12; bit.add(cone); for (let i = 0; i < 6; i++) { const f = new THREE.Mesh(box(0.02, 0.05, 0.05), hull), a = i * 1.05; f.position.set(Math.cos(a) * (0.066 - i * 0.008), Math.sin(a) * (0.066 - i * 0.008), -0.02 - i * 0.035); bit.add(f); } gun.add(bit); }
    else { for (const sx of t >= 7 ? [-0.045, 0.045] : [0]) { const b = add(cyl(0.024, 0.032, 0.2, 14), body, sx, 0, -0.34); b.rotation.x = Math.PI / 2; add(new THREE.SphereGeometry(0.026, 12, 8), glow(col, 3), sx, 0, -0.45); } }
  }
  beamM = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 8, 1, true).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false })); beamM.visible = false; root.add(beamM);

  // ---------------- Effects ----------------
  const bitsM = new THREE.InstancedMesh(box(0.13, 0.13, 0.13), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), 420); bitsM.count = 0; bitsM.frustumCulled = false; bitsM.setColorAt(0, new THREE.Color()); root.add(bitsM); const parts = [];
  function burst(x, y, z, col, n, v = 4) { for (let i = 0; i < n; i++) parts.push({ x, y, z, vx: (Math.random() - 0.5) * v, vy: 1 + Math.random() * v * 0.8, vz: (Math.random() - 0.5) * v, t: 0, c: col, s: 0.6 + Math.random() * 0.8 }); if (parts.length > 420) parts.splice(0, parts.length - 420); }
  const FX = []; const ball = new THREE.SphereGeometry(1, 20, 14), ringG = new THREE.RingGeometry(0.86, 1, 44);
  function flash(x, y, z, col, r, life = 0.45, ring) { const m = new THREE.Mesh(ring ? ringG : ball, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); if (ring) m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); root.add(m); FX.push({ m, t: 0, life, r }); }
  let bag = null;   // the satchel in the air / stuck to the rock
  function throwSatchel(dist) { mineModel('satchel').then((sc) => { if (!sc || !st.on) return; dropBag(); camera.getWorldDirection(_d); const g = sc.clone(true), from = new V3(P.x + 0.2, camera.position.y - 0.25, P.z), to = new V3().copy(camera.position).sub(ORIGIN).addScaledVector(_d, Math.max(0.4, dist - 0.12)); g.rotation.y = S.cam.yaw; root.add(g); bag = { g, from, to, t: 0 }; bag.g.position.copy(from); }); }
  function dropBag() { if (bag) root.remove(bag.g); bag = null; }
  const beaconG = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.04, 1.04, 1.04)); let beacons = [], beaconEnd = 0;
  function showBeacons(list, ms) { for (const b of beacons) { root.remove(b); b.material.dispose(); } beacons = list.map((o) => { const l = new THREE.LineSegments(beaconG, new THREE.LineBasicMaterial({ color: COL[o.id], transparent: true, depthTest: false })); l.position.set(o.x + 0.5, -o.y - 0.5, o.z + 0.5); l.renderOrder = 50; l.userData = o; root.add(l); return l; }); beaconEnd = performance.now() + ms; }
  const heart = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.5, 0)), new THREE.LineBasicMaterial({ color: 0xffe27a, transparent: true, depthTest: false })); heart.position.set(10.5, -400.5, 10.5); heart.renderOrder = 51; heart.visible = false; root.add(heart);
  let shake = 0; const float = (x, Y, z, text, col) => ctx.addFloat(ORIGIN.x + x, Y, ORIGIN.z + z, text, col);
  const crack = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.012, 1.012, 1.012)), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 })); crack.visible = false; root.add(crack);
  const skin = new THREE.Mesh(new THREE.BoxGeometry(1.008, 1.008, 1.008), new THREE.MeshBasicMaterial({ map: ctx.CRACK_TEX[0], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); skin.visible = false; root.add(skin);

  // ---------------- Walking, climbing, the jet ----------------
  function solid(ix, iY, iz) { if (ix < -7 || iz < -13 || ix > 26 || iz > 24) return true; if (iY >= 0) return false; const y = -iY - 1; return y < 1 ? ix < 0 || iz < 0 || ix >= W || iz >= D : at(ix, y, iz) !== 0; }
  function hits(x, Y, z) { for (let a = Math.floor(x - R); a <= Math.floor(x + R); a++) for (let b = Math.floor(Y + 0.001); b <= Math.floor(Y + H); b++) for (let c = Math.floor(z - R); c <= Math.floor(z + R); c++) if (solid(a, b, c)) return true; return false; }
  function step(dt) {
    const free = !modalOpen() && !typing(), fuelMax = MINE.suitSpec(st.suit).fuel, jump = free && !!S.keys[' '];
    if (free) { const [f, r] = moveFR(); if (f || r) {
      const yaw = S.cam.yaw; let vx = -Math.sin(yaw) * f + Math.cos(yaw) * r, vz = -Math.cos(yaw) * f - Math.sin(yaw) * r; const l = Math.hypot(vx, vz), sp = 5 * (S.keys.shift ? 1.5 : 1) * moveK() * dt / l, ox = P.x, oz = P.z; vx *= sp; vz *= sp;
      const go = (dx, dz) => { if (!hits(P.x + dx, P.y, P.z + dz)) { P.x += dx; P.z += dz; return; }
        const up = Math.floor(P.y + 0.01) + 1; if (P.ground && up - P.y <= 1.01 && !hits(P.x, up, P.z) && !hits(P.x + dx, up, P.z + dz)) { P.eye -= up - P.y; P.y = up; P.x += dx; P.z += dz; } };   // one-block steps are walked up
      go(vx, 0); go(0, vz); if (P.ground) footsteps(Math.hypot(P.x - ox, P.z - oz) * 1.3, !!S.keys.shift); } }
    if (jump && P.ground && !P.held) { P.vy = 7.6; P.ground = false; P.held = true; P.air = 0; sfx('jump'); }
    if (!jump) P.held = false; P.air = P.ground ? 0 : (P.air || 0) + dt;
    P.jet = jump && !P.ground && P.air > 0.16 && P.fuel > 0; if (P.jet) { P.vy = Math.min(6, P.vy + 52 * dt); P.fuel = Math.max(0, P.fuel - dt / fuelMax); if (Math.random() < dt * 40) parts.push({ x: P.x, y: P.y + 0.2, z: P.z, vx: (Math.random() - 0.5) * 2, vy: -4, vz: (Math.random() - 0.5) * 2, t: 0.7, c: FIRE, s: 0.8 }); }
    else if (P.ground) P.fuel = Math.min(1, P.fuel + dt * 1.1); else P.fuel = Math.min(1, P.fuel + dt * 0.12);
    const was = P.ground, fall = P.vy; P.vy = Math.max(-28, P.vy - 24 * dt); const ny = P.y + P.vy * dt;
    if (P.y > 8 && P.vy > 0) P.vy = 0;
    const lo = P.vy < 0 ? ny - 0.01 : ny; if (!hits(P.x, lo, P.z)) { P.y = ny; P.ground = false; } else { if (P.vy < 0) { const t = Math.floor(lo + 0.001) + 1; if (t <= P.y + 0.02 && !hits(P.x, t, P.z)) P.y = t; P.ground = true; if (!was && fall < -7) { sfx('land'); P.eye -= Math.min(0.35, -fall * 0.012); } } P.vy = 0; }
    P.eye *= Math.exp(-dt * 11);
  }
  const FIRE = new THREE.Color('#ffb347');
  function goTo(p) { P.x = p.x; P.y = -p.y; P.z = p.z; P.vy = 0; P.eye = 0; P.ground = true; P.fuel = 1; for (let i = 0; i < 6 && hits(P.x, P.y, P.z); i++) P.y += 0.25; dirty = true; sent.x = NaN; dig.target = null; }
  const sent = { x: NaN, y: 0, z: 0, at: 0 };
  function report(force) { const now = performance.now(); if (!st.ready || (!force && now - sent.at < 100)) return; if (Math.abs(P.x - sent.x) + Math.abs(P.y - sent.y) + Math.abs(P.z - sent.z) < 0.02) return; sent.x = P.x; sent.y = P.y; sent.z = P.z; sent.at = now; send({ t: 'mineV2Move', x: +P.x.toFixed(2), y: +(-P.y).toFixed(2), z: +P.z.toFixed(2) }); }

  // ---------------- Digging ----------------
  const dig = { target: null, prog: 0, opt: [], warned: 0, swing: 0 }, _d = new V3();
  function aim(reach) {   // walk the ray cell by cell
    camera.getWorldDirection(_d); let x = camera.position.x - ORIGIN.x, y = camera.position.y, z = camera.position.z - ORIGIN.z, ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z); const sx = Math.sign(_d.x), sy = Math.sign(_d.y), sz = Math.sign(_d.z), I = 1e9;
    const dx = sx ? Math.abs(1 / _d.x) : I, dy = sy ? Math.abs(1 / _d.y) : I, dz = sz ? Math.abs(1 / _d.z) : I; let tx = sx ? (sx > 0 ? ix + 1 - x : x - ix) * dx : I, ty = sy ? (sy > 0 ? iy + 1 - y : y - iy) * dy : I, tz = sz ? (sz > 0 ? iz + 1 - z : z - iz) * dz : I, t = 0;
    for (let i = 0; i < 40 && t <= reach; i++) { if (iy < 0) { const dp = -iy - 1, id = at(ix, dp, iz); if (id === 255 || (dp < 1 && (ix < 0 || iz < 0 || ix >= W || iz >= D))) return null; if (id) return { x: ix, y: dp, z: iz, id, t }; } if (tx <= ty && tx <= tz) { t = tx; tx += dx; ix += sx; } else if (ty <= tz) { t = ty; ty += dy; iy += sy; } else { t = tz; tz += dz; iz += sz; } }
    return null;
  }
  const speed = (now) => (cd.surge > now ? MINE.SURGE.speed : 1) * (cd.spore > now ? MINE.SPORE.speed : 1);
  function digging(dt, now, t) {
    const tool = MINE.toolSpec(st.tool), h = modalOpen() ? null : aim(tool.reach); dig.aim = h; crack.visible = !!h; if (h) crack.position.set(h.x + 0.5, -h.y - 0.5, h.z + 0.5);
    let hold = !!h && holdFire(); const B = h && MINE.blockInfo(h.id);
    if (hold && !B.rock && st.cargoCount >= st.packCap) { hold = false; if (now - dig.warned > 2500) { dig.warned = now; toast('🎒 Pack full: only plain rock will break. Press R to go up and sell.', 'bad'); sfx('error'); bump('pack'); } }
    if (hold) {
      const k = h.x + ',' + h.y + ',' + h.z; if (dig.target !== k) { dig.target = k; dig.prog = 0; }
      const need = MINE.breakTime(h.id, st.tool, st.overclock, st.talents, h.y) / speed(now), per = Math.max(2.5, Math.min(7, 3 / need));
      if (Math.floor(dig.prog * per) !== Math.floor((dig.prog + dt) * per)) { sfx('dig', { hard: Math.min(4, B.hardness / 12 + 0.5) }); burst(h.x + 0.5 + (P.x - h.x - 0.5) * 0.45, -h.y - 0.4, h.z + 0.5 + (P.z - h.z - 0.5) * 0.45, COL[h.id], 2, 3); }
      dig.prog += dt; dig.swing += dt * per; const f = Math.min(1, dig.prog / need); skin.visible = f > 0.05; skin.position.copy(crack.position); skin.material.map = ctx.CRACK_TEX[Math.min(ctx.CRACK_TEX.length - 1, Math.floor(f * ctx.CRACK_TEX.length))];
      if (need > 2.4 && now - dig.warned > 6000) { dig.warned = now; toast(`🪨 ${B.name} is tough for your ${tool.name}. Upgrade at the Gear Forge.`, 'info'); }
      if (f >= 1) { report(true); send({ t: 'mineV2Dig', x: h.x, y: h.y, z: h.z }); dig.opt.push({ x: h.x, y: h.y, z: h.z, id: h.id, t: now }); burst(h.x + 0.5, -h.y - 0.4, h.z + 0.5, COL[h.id], 12); setCell(h.x, h.y, h.z, 0); sfx('break'); shake = Math.max(shake, 0.05); dig.target = null; dig.prog = 0; skin.visible = false; }
    } else { dig.target = null; dig.prog = 0; skin.visible = false; }
    if (dig.opt.length && now - dig.opt[0].t > 1800) { const o = dig.opt.shift(); setCell(o.x, o.y, o.z, o.id); }   // never confirmed: it comes back
    // the tool in your hand
    const show = !modalOpen(); if (gunTier !== st.tool) buildGun(st.tool);
    ctx.pick.group.visible = show && st.tool < 2; gun.visible = show && st.tool >= 2; ctx.pick.swing(dt, t, hold && st.tool < 2, dig); if (gunModel) holdGrip();
    if (gun.visible) { dig.rev = (dig.rev || 0) + ((hold ? 1 : 0) - (dig.rev || 0)) * Math.min(1, dt * 12); const j = dig.rev * 0.004; gun.scale.setScalar(gunModel ? 1.12 : 1); gun.position.set((gunModel ? 0.29 : 0.3) + (Math.random() - 0.5) * j, (gunModel ? -0.205 : -0.24) + (Math.random() - 0.5) * j + Math.sin(t * 1.8) * 0.004, -0.61 - dig.rev * 0.05); gun.rotation.set(0.11, gunModel ? 0.4 : 0.16, 0); if (bit) bit.rotation.z += dt * (1 + dig.rev * 34); }
    beamM.visible = hold && st.tool >= 6; if (beamM.visible) { const a = (gunModel ? _p.set(0.07, -0.14, -1.12) : _p.set(0.26, -0.18, -1.05)).applyQuaternion(camera.quaternion).add(camera.position).sub(ORIGIN), b = _s.copy(crack.position); beamM.position.copy(a).lerp(b, 0.5); beamM.scale.set(1 + 0.3 * Math.sin(t * 50), 1 + 0.3 * Math.sin(t * 50), a.distanceTo(b)); beamM.lookAt(_d.copy(b).add(ORIGIN)); beamM.material.color.set(TCOL[st.tool]); }
  }

  // ---------------- HUD ----------------
  let hud = null, h = {}; const bumps = {}; const bump = (k) => { bumps[k] = performance.now(); };
  function buildHud() {
    const chip = (k, key, icon, name, act) => { const b = el('button', { class: 'm2-chip', onclick: (e) => { act(); e.currentTarget.blur(); } }, el('i', {}, icon), el('b', {}, ''), el('span', {}, name), TOUCH ? null : el('kbd', {}, key)); h['c_' + k] = b; return b; };
    h.goalI = el('i', {}); h.goalT = el('b', {}); h.goalV = el('span', {}); h.goalB = el('div', {});
    h.packT = el('b', {}); h.packB = el('div', {}); h.packN = el('span', {}); h.sh = el('b', {}); h.pack = el('div', { class: 'm2-pack' }, el('div', { class: 'm2-row' }, h.packT, h.packN, h.sh), el('div', { class: 'm2-bar' }, h.packB, el('em', { style: 'left:90%' })));
    h.depth = el('b', {}); h.str = el('span', {}); h.best = el('small', {}); h.mark = el('div', { class: 'm2-mark' }); h.bestM = el('div', { class: 'm2-best' });
    h.gauge = el('div', { class: 'm2-gauge' }, ...MINE.STRATA.map((q, i) => el('div', { style: `background:${q.badgeColor};top:${i * 12.5}%`, title: q.name })), h.bestM, h.mark);
    h.ctr = el('div', { class: 'm2-ctr' }); h.shield = el('div', { class: 'm2-shield' }, el('span', {}, '🛡️'), el('div', { class: 'm2-bar' }, el('div', {}))); h.fuel = el('div', { class: 'm2-fuel' }, el('div', {}));
    h.streak = el('div', { class: 'm2-streak' }); h.big = el('div', { class: 'm2-big' }); h.hurt = el('div', { class: 'm2-hurt' });
    hud = el('div', { id: 'm2', class: 'hidden' },
      el('div', { class: 'm2-goal', title: 'Your next goal' }, h.goalI, el('div', {}, h.goalT, h.goalV, el('div', { class: 'm2-bar' }, h.goalB))),
      el('div', { class: 'm2-side' }, el('div', { class: 'm2-depth' }, h.depth, h.str, h.best), h.gauge, h.ctr, el('button', { class: 'm2-leave', onclick: () => send({ t: 'leaveMine' }) }, TOUCH ? '🚪 Leave' : '🚪 Leave (2)')),
      h.streak, h.big, h.hurt, el('div', { class: 'm2-low' }, h.shield, h.fuel, h.pack, el('div', { class: 'm2-chips' }, chip('recall', 'R', '⏫', 'Go up', () => key('r')), chip('scan', 'Q', '📡', 'Scan', () => key('q')), chip('sat', 'G', '🧨', 'Satchel', () => key('g')), chip('lift', 'E', '🛗', 'Lift', () => key('e')))));
    ctx.hudRoot.append(hud);
  }
  const text = (e, t) => { if (e.textContent !== t) e.textContent = t; }, stl = (e, k, v) => { if (e.style[k] !== v) e.style[k] = v; };
  const packValue = () => (st.cargoCount ? MINE.sellBreakdown(st.cargo, st.pack, st.talents, st.extra, MINE.runScale(st.prestige) * st.mult) : null);
  const goal = () => { const pv = packValue(); return MINE.nextGoal({ ...st, y: Math.max(0, -P.y), packValue: pv ? pv.total : 0 }); };
  let hudAt = 0, meSh = null, shShown = 0;
  function drawHud(now, dt) {
    if (S.me && S.me.mine && S.me.mine.shards !== meSh) { meSh = S.me.mine.shards; if (now - (st.shAt || 0) > 600) st.shards = meSh; }
    shShown += (st.shards - shShown) * Math.min(1, dt * 9); if (Math.abs(st.shards - shShown) < Math.max(1, st.shards * 1e-4)) shShown = st.shards;
    h.hurt.style.opacity = String(Math.max(0, 1 - (now - (bumps.hurt || -9e3)) / 700) * 0.85); h.fuel.firstChild.style.width = P.fuel * 100 + '%'; h.fuel.classList.toggle('on', P.fuel < 0.995);
    const sl = st.streakAt && now - st.streakAt < MINE.STREAK_MS && st.streak > 1; h.streak.classList.toggle('on', !!sl); if (sl) stl(h.streak, 'opacity', String(Math.min(1, (MINE.STREAK_MS - now + st.streakAt) / 1200)));
    if (now - hudAt < 120) return; hudAt = now;
    const y = Math.max(0, Math.floor(-P.y + 0.01)), si = MINE.stratumIndex(y), S0 = MINE.STRATA[si], pv = packValue(), g = goal(), fill = st.packCap ? st.cargoCount / st.packCap : 0;
    text(h.goalI, g.icon); text(h.goalT, g.text); const prog = g.cost ? st.shards / g.cost : g.k === 'dig' || g.k === 'heart' ? st.maxDepth / g.depth : 1; text(h.goalV, g.cost ? `💠 ${fmt(Math.min(st.shards, g.cost))} / ${fmt(g.cost)}` : g.k === 'dig' ? `${st.maxDepth} / ${g.depth} m` : g.k === 'sell' && pv ? `+${fmt(pv.total)} 💠 waiting` : ''); stl(h.goalB, 'width', Math.min(100, prog * 100) + '%'); h.goalB.parentElement.parentElement.parentElement.classList.toggle('ready', prog >= 1);
    const bulk = pv && pv.bulk; text(h.packT, `🎒 ${st.cargoCount} / ${st.packCap}`); text(h.packN, pv ? `${bulk ? '★ Bulk +25% · ' : ''}worth ${fmt(pv.total)}` : 'dig up coloured ore'); text(h.sh, `💠 ${fmt(Math.floor(shShown))}`); stl(h.packB, 'width', Math.min(100, fill * 100) + '%'); h.pack.classList.toggle('bulk', !!bulk); h.pack.classList.toggle('full', fill >= 1); h.pack.classList.toggle('bump', now - (bumps.pack || -9e3) < 160);
    text(h.depth, y < 1 ? 'Surface' : `${y} m`); text(h.str, y < 1 ? 'Outpost' : y >= 400 ? 'Deep Abyss' : S0.name); stl(h.str, 'color', S0.badgeColor); text(h.best, st.prestige ? `best ${st.bestDepth} m · 🔶 P${st.prestige}` : `best ${st.bestDepth} m`);
    stl(h.mark, 'top', Math.min(100, y / 4) + '%'); stl(h.bestM, 'top', Math.min(100, st.maxDepth / 4) + '%');
    const left = (t) => Math.ceil((t - now) / 1000), chip = (k, off, txt) => { const b = h['c_' + k]; b.classList.toggle('off', off); text(b.children[1], txt); };
    chip('recall', cd.recall > now || y < 1, cd.recall > now ? left(cd.recall) + 's' : ''); chip('scan', cd.scan > now, cd.scan > now ? left(cd.scan) + 's' : '');
    if (cd.sat && cd.sat < now && st.satchelStock < st.satchelMax) { st.satchelStock++; cd.sat = st.satchelStock < st.satchelMax ? now + MINE.SATCHEL_REGEN_MS : 0; } chip('sat', !st.satchelStock, `${st.satchelStock ?? 2}/${st.satchelMax ?? 2}`); const deep = Math.max(...st.elev); chip('lift', !canLift(), y < 1 ? (deep ? deep + ' m' : '🔒') : 'up');
    const max = MINE.suitSpec(st.suit).shield; h.shield.classList.toggle('on', st.shield < max || y >= 250); stl(h.shield.lastChild.firstChild, 'width', (st.shield / max) * 100 + '%');
    const run = cd.surge > now ? `⚡ VEIN SURGE ${left(cd.surge)}s · ore ×2` : cd.spore > now ? `🍄 SPORE RUSH ${left(cd.spore)}s` : ''; const ck = st.ctr.map((c) => c.k + c.prog + c.n).join() + run;
    if (h.ck !== ck) { h.ck = ck; h.ctr.replaceChildren(...(run ? [el('div', { class: 'm2-run' }, run)] : []), el('u', {}, '📜 Contracts'), ...st.ctr.map((c) => el('div', { class: 'm2-c' }, el('span', {}, MINE.contractText(c)), el('i', {}, `${Math.min(c.n, c.prog)}/${c.n}`), el('div', { class: 'm2-bar' }, el('div', { style: `width:${Math.min(100, (c.prog / c.n) * 100)}%` }))))); }
  }
  function big(title, sub, col, ms = 3800) { h.big.replaceChildren(el('b', { style: `color:${col}` }, title), el('span', {}, sub || '')); h.big.classList.remove('on'); void h.big.offsetWidth; h.big.classList.add('on'); clearTimeout(h.bigT); h.bigT = setTimeout(() => h.big.classList.remove('on'), ms); }

  // ---------------- Actions ----------------
  const up = () => P.y > -1 && P.z < 1, atLanding = () => st.elev.some((d) => d && Math.abs(-P.y - d - 2) < 4.5 && Math.hypot(P.x - 10.5, P.z - 10.5) < 4.6), canLift = () => (up() ? st.elev.length > 1 : atLanding());
  function key(k) {
    const now = performance.now(); if (modalOpen()) return false;
    if (k === 'r') { if (up()) { toast('You are at the outpost already.', 'info'); return true; } if (cd.recall > now) { toast(`Tether ready in ${Math.ceil((cd.recall - now) / 1000)} s. Lift landings and your jet work too.`, 'info'); return true; } report(true); send({ t: 'mineV2Recall' }); return true; }
    if (k === 'q') { if (cd.scan > now) return true; report(true); send({ t: 'mineV2Scan' }); return true; }
    if (k === 'g') { const a = dig.aim || aim(9); if (!a) { toast('Aim at the rock to throw a satchel.', 'info'); return true; } if (!st.satchelStock) { toast('No Satchel Charges left: a new one every 30 s.', 'info'); return true; } report(true); st.satchelStock--; if (!cd.sat) cd.sat = now + MINE.SATCHEL_REGEN_MS; sfx('charge'); const at0 = [a.x + 0.5, -a.y - 0.5, a.z + 0.5]; flash(...at0, 0xffb347, 0.4, 0.45); throwSatchel(a.t); setTimeout(() => st.on && send({ t: 'mineV2Satchel', x: a.x, y: a.y, z: a.z }), 450); return true; }
    if (k === 'e') { if (!canLift()) { toast(up() ? 'Unlock a lift stop first: dig to 50 m, then buy it at the lift.' : 'The lift only stops at its landings. Press R to go up.', 'info'); return true; } report(true); send({ t: 'mineV2Elevator', depth: up() ? Math.max(...st.elev) : 0 }); return true; }
    if (k === 'b') { ctx.open('forge'); return true; }
    return false;
  }
  function interact() {
    if (modalOpen() || !up()) { if (!modalOpen() && atLanding()) return { d: 1, text: '🛗 Ride up to the outpost', act: () => key('e') }; return null; }
    const d = (id) => Math.hypot(P.x - MINE.STATIONS[id][0], P.z - MINE.STATIONS[id][1]), g = goal();
    if (d('forge') < 2.4) return { d: 1, text: '🛠️ Open the Gear Forge', act: () => ctx.open('forge') };
    if (d('lift') < 2.4) return { d: 1, text: '🛗 Lift, Auto-Drills and a new shaft', act: () => ctx.open('lift') };
    if (d('core') < 2.4) return { d: 1, text: '🔶 Core Prestige and Talents', act: () => ctx.open('core') };
    if (g.cost && st.shards >= g.cost) return { d: 2, text: `${g.icon} ${g.text} (💠 ${fmt(g.cost)})`, act: () => buy(g) };   // the next goal is one key away anywhere on the deck
    return null;
  }
  const buy = (g) => send({ t: 'mineV2Upgrade', kind: g.k, depth: g.depth });
  let sellAt = 0; function autoSell(now) { if (st.cargoCount > 0 && now > sellAt && P.y > -0.5 && Math.hypot(P.x - MINE.STATIONS.sell[0], P.z - MINE.STATIONS.sell[1]) < 3.4) { sellAt = now + 1500; report(true); send({ t: 'mineV2Sell' }); } }

  // ---------------- From the server ----------------
  function apply(v, full) {
    if (!v) return; const now = performance.now(), ek = st.elev.join() + st.drills.map((d) => d.depth).join(); const dl = v.deltas; Object.assign(st, v); st.shAt = st.stAt = now; if (full || dl) setDeltas(dl || {}); delete st.deltas;
    cd.recall = now + v.recallIn; cd.scan = now + v.scanIn; cd.refresh = now + v.refreshIn; cd.sat = v.satchelIn ? now + v.satchelIn : 0; cd.surge = now + v.surgeIn; cd.spore = now + v.sporeIn;
    if (ek !== st.elev.join() + st.drills.map((d) => d.depth).join() || !rigs.children.length) buildRigs(); if (ctx.panelOpen()) ctx.redraw();
  }
  function onDug(m, now) {
    for (const [x, y, z, id, ore] of m.dug) { const i = dig.opt.findIndex((o) => o.x === x && o.y === y && o.z === z); if (i >= 0) dig.opt.splice(i, 1); else { setCell(x, y, z, 0); if (parts.length < 330) burst(x + 0.5, -y - 0.4, z + 0.5, COL[id], m.dug.length > 12 ? 2 : 5); } setCell(x, y, z, 0); if (ore) st.lastOre = id; }
    st.cargo = m.cargo; st.cargoCount = m.n; st.extra = m.extra; st.shards = m.sh; st.shAt = now; st.maxDepth = m.md; st.bestDepth = Math.max(st.bestDepth, m.md); st.heart = m.heart; st.coreTokens = m.tok; st.ctr = m.ctr; st.satchelStock = m.sat; st.shield = m.shield; if (m.sporeIn > 0) cd.spore = now + m.sporeIn;
    if (m.added) { bump('pack'); const B = MINE.blockInfo(st.lastOre), [x, y, z] = m.dug.find((d) => d[4]) || m.dug[0]; st.streak = m.streak; st.streakAt = now; float(x + 0.5, -y + 0.3, z + 0.5, `+${m.added > 1 ? m.added + ' ' : ''}${B.name}`, B.color === '#2b2e35' ? '#cbd5e1' : B.color); if (B.valuable) sfx('gem'); else sfx('puGet');
      if (m.streak > 1 && m.sk) { text(h.streak, `×${m.streak} ${MINE.blockInfo(m.sk).name} vein · +${Math.round(Math.min(MINE.STREAK_CAP, m.streak - 1) * MINE.STREAK_PER * 100)}%`); h.streak.classList.toggle('hot', m.streak >= 8); } }
    for (const f of m.fx) { const X = f.x + 0.5, Y = -f.y - 0.5, Z = f.z + 0.5;
      if (f.k === 'crate') { float(X, Y + 1, Z, '🎁 ' + f.text, '#fde047'); sfx('chest'); burst(X, Y, Z, _c.set('#fde047').clone(), 22, 6); }
      else if (f.k === 'ice') { float(X, Y + 1, Z, `❄️ SHATTER ×${f.n}`, '#bdf4ff'); sfx('clank'); sfx('gem'); flash(X, Y, Z, 0x9beeff, 3); shake = Math.max(shake, 0.15); }
      else if (f.k === 'spore') { float(X, Y + 1, Z, '🍄 SPORE RUSH: dig ×1.6', '#b6ff5c'); sfx('overdrive'); flash(X, Y, Z, 0x9dff4a, 3.5, 0.8); }
      else if (f.k === 'gas') { float(X, Y + 1, Z, '💥 GAS BLAST', '#e8ff3a'); sfx('stomp'); flash(X, Y, Z, 0xe8ff3a, 4); flash(X, Y, Z, 0xffa52e, 5, 0.7, 1); shake = Math.max(shake, 0.5); }
      else if (f.k === 'lava') { sfx('zap'); flash(X, Y, Z, 0xff6a1a, 1.8); burst(X, Y, Z, FIRE, 16, 6); }
      else if (f.k === 'conduit') { float(X, Y + 1, Z, '⚡ CONDUIT', '#ff8be6'); sfx('charge'); flash(X, Y, Z, 0xff4fd8, 2.5); }
      else if (f.k === 'heart') { big('💛 CORE HEART CRACKED', 'Go up to the Core Terminal: Core Prestige is ready', '#ffe27a', 7000); sfx('ascend'); sfx('achievement'); flash(X, Y, Z, 0xffe27a, 14, 1.6); flash(X, Y, Z, 0xffffff, 10, 1.2, 1); shake = 1; } }
    if (m.shield < (dig.sh ?? 999)) bump('hurt'); dig.sh = m.shield;
    if (m.full && !st.wasFull) { toast('🎒 Pack full! Press R to go up and sell it.', 'good'); sfx('ready'); } st.wasFull = m.full;
  }
  function onMessage(m) {
    const now = performance.now();
    switch (m.t) {
      case 'mineV2State': if (!st.on) { st.wait = m; return true; }   // the mode switch (me.inMine) comes right after
        apply(m.state, true); st.ready = true; goTo(m.state.pos); S.cam.yaw = 0; S.cam.look = -0.08; shShown = st.shards; dig.sh = st.shield; if (m.conv) { const c = m.conv; ctx.openNote(c); } else if (!st.greeted) { st.greeted = 1; big('⛏️ The Mine', st.maxDepth ? 'E rides the lift back to your deepest stop' : 'Jump into the shaft behind you and dig up coloured ore', '#ffd166', 5200); } return true;
      case 'mineV2Dug': onDug(m, now); return true;
      case 'mineV2Blasted': dropBag(); onDug(m, now); flash(m.x + 0.5, -m.y - 0.5, m.z + 0.5, 0xff8a2e, m.r + 2.2); flash(m.x + 0.5, -m.y - 0.5, m.z + 0.5, 0xffe0a0, m.r + 3.5, 0.6, 1); sfx('stomp'); shake = Math.max(shake, 0.45); if (m.satIn) cd.sat = now + m.satIn; return true;
      case 'mineV2No': { st.nos = (st.nos || 0) + 1; const i = dig.opt.findIndex((o) => o.x === m.x && o.y === m.y && o.z === m.z); if (i >= 0) { const o = dig.opt.splice(i, 1)[0]; setCell(o.x, o.y, o.z, o.id); } return true; }
      case 'mineV2Fix': st.fixes = (st.fixes || 0) + 1; goTo(m); return true;
      case 'mineV2Hurt': if (m.shield < st.shield) { bump('hurt'); sfx('zap'); } st.shield = dig.sh = m.shield; return true;
      case 'mineV2Scanned': showBeacons(m.beacons, m.ms); cd.scan = now + m.cd; sfx('ready'); flash(P.x, P.y + 1, P.z, 0x38e8ff, 12, 0.7); if (!m.beacons.length) toast('📡 Nothing valuable close by.', 'info'); return true;
      case 'mineV2Surge': cd.surge = now + m.ms; big('⚡ VEIN SURGE', 'Ore counts double and you dig 50% faster', '#ffe27a'); sfx('lucky'); return true;
      case 'mineV2Stratum': { const s0 = MINE.STRATA[m.i]; big(s0.name, s0.tip, s0.badgeColor, 6500); sfx(m.first ? 'achievement' : 'quest'); return true; }
      case 'mineV2Sold': { const n = Math.min(60, m.count), ids = Object.keys(m.cargo); for (let i = 0; i < n; i++) { const c = COL[MINE.BLOCK_ID[ids[i % ids.length]]], [x, z] = MINE.STATIONS.sell; const k = 1.4 / Math.max(1.4, Math.hypot(x - P.x, z - P.z)); parts.push({ x: P.x + (x - P.x) * k + (Math.random() - 0.5), y: P.y + 0.7, z: P.z + (z - P.z) * k, vx: (x - P.x) * 0.9 + (Math.random() - 0.5), vy: 6 + Math.random() * 1.5, vz: (z - 2.4 - P.z) * 0.85 + (Math.random() - 0.5), t: -i * 0.018, c, s: 1.2 }); }
        apply(m.state); st.wasFull = false; big(`+${fmt(m.total)} 💠`, m.bulk ? `★ Bulk Haul: +${fmt(m.bonus)} for a full pack` : `${m.count} ore sold`, m.bulk ? '#ffe27a' : '#7dd3fc', 2600); sfx('cash'); if (m.bulk) sfx('win'); return true; }
      case 'mineV2Upgraded': apply(m.state); if (m.kind === 'collect') { big(`+${fmt(m.got)} 💠`, 'from your Auto-Drills', '#86efac', 2600); sfx('cash'); } else { sfx(m.kind === 'tool' ? 'level' : 'place'); if (m.kind === 'tool') { const T = MINE.toolSpec(st.tool); big('⛏️ ' + T.name, T.desc, TCOL[st.tool], 4200); } } return true;
      case 'mineV2Teleport': apply(m.state); goTo(m.state.pos); S.cam.look = m.state.pos.y ? -0.2 : -0.08; if (!m.state.pos.y) S.cam.yaw = 0; sellAt = now + 450; flash(P.x, P.y + 1, P.z, m.reason === 'suit' ? 0xff4d2e : 0x7dd3fc, 3); sfx(m.reason === 'elevator' ? 'elevator' : m.reason === 'suit' ? 'alarm' : 'zap'); if (m.reason === 'suit') big('🛡️ Suit failure', 'The tether pulled you out. 15% of your ore was lost.', '#ff8a6a', 5000); return true;
      case 'mineV2Refreshed': apply(m.state, true); goTo(m.state.pos); toast('🪨 A fresh shaft: new rock, new veins.', 'good'); sfx('rumble'); return true;
      case 'mineV2Prestiged': apply(m.state, true); goTo(m.state.pos); big(`🔶 CORE PRESTIGE ${m.prestige}`, `+${m.tokens} Core Tokens for Talents · tower bonus up · prices and ore ×${MINE.runScale(m.prestige)}`, '#ffd166', 8000); sfx('prestige'); return true;
      case 'mineV2Left': return true;
    }
    return false;
  }

  // ---------------- Mode + frame ----------------
  const keep = {}; const FOG = new THREE.Fog(0x9cc4e0, 30, 130), fogC = new THREE.Color(), hemiSky = new THREE.Color(), GROUND = new THREE.Color('#3a3630');
  const SURF = { fog: new THREE.Color('#a9cbe2'), near: 40, far: 150 };
  function enter(on) {
    if (on && !hud) { buildHud(); buildOutpost(); for (const f of _later.splice(0)) f(); }
    st.on = on; root.visible = on; hud && hud.classList.toggle('hidden', !on); document.body.classList.toggle('m2on', on);
    if (on) { keep.hemi = ctx.hemi.color.clone(); keep.ground = ctx.hemi.groundColor.clone(); scene.fog = FOG; ctx.sky.visible = true; ctx.lantern.visible = true; if (st.wait) { const m = st.wait; st.wait = null; onMessage(m); } }
    else { st.ready = false; ctx.hemi.color.copy(keep.hemi || ctx.hemi.color); ctx.hemi.groundColor.copy(keep.ground || ctx.hemi.groundColor); gun.visible = false; ctx.pick.group.visible = false; ctx.lantern.distance = 18; ctx.lantern.color.set(0xffd9a0); ctx.dust.material.color.set(0xffd9a0); showBeacons([], 0); }
  }
  const DUSTC = ['#ffd9a0', '#ffd9a0', '#b9a7ff', '#dff6ff', '#7dffcf', '#c084fc', '#ff7a2a', '#ff7ae0'];
  function mood(dt) {
    const y = Math.max(0, -P.y), si = MINE.stratumIndex(y), S0 = MINE.STRATA[si], lamp = MINE.lampSpec(st.lamp), k = Math.min(1, dt * 2.5), day = Math.max(0, 1 - y / 26), dark = 1 - day;
    fogC.set(S0.fogColor); if (y < 26) fogC.lerp(SURF.fog, day); FOG.color.lerp(fogC, y < 1 ? 1 : k); const far = SURF.far * day * day + (17 + lamp.radius * 1.35) * (1 - day * day), near = SURF.near * day * day + (4 + lamp.radius * 0.35) * (1 - day * day); FOG.far += (far - FOG.far) * k; FOG.near += (near - FOG.near) * k;
    scene.background = null; ctx.sky.visible = y < 24; if (y >= 24) scene.background = FOG.color;
    ctx.hemi.intensity += ((1.45 * day + (0.1 + S0.ambient * 0.75) * dark) - ctx.hemi.intensity) * k; hemiSky.set('#cfe6ff').lerp(_c.set(S0.badgeColor).lerp(_c2.set('#ffffff'), 0.45), dark); ctx.hemi.color.lerp(hemiSky, k); ctx.hemi.groundColor.lerp(GROUND, k);
    ctx.sun.intensity = 2.3 * Math.max(0, 1 - y / 14); scene.environmentIntensity = 0.12 + 0.33 * day;
    ctx.lantern.distance = 7 + lamp.radius * 1.3; ctx.lantern.intensity = (4.5 + lamp.level * 0.8) * Math.max(0.25, Math.min(1, y / 6)); ctx.lantern.color.set(0xffe6c0).lerp(_c.set(S0.badgeColor), 0.12);
    uHost.value.lerp(HOSTC[si], k); MINE_MAT.toolPaint.color.setScalar(0.36 + 0.64 * day); MINE_MAT.toolMetal.color.setScalar(0.5 + 0.5 * day); ctx.dust.material.color.set(DUSTC[si]);
  }
  const _c2 = new THREE.Color(); let stIdx = 0;
  function update(dt, now, t) {
    for (let left = dt; left > 0; left -= 1 / 60) step(Math.min(left, 1 / 60));
    if (hits(P.x, P.y, P.z)) { let ok = false; for (let i = 1; i < 5 && !ok; i++) if (!hits(P.x, P.y + i * 0.5, P.z)) { P.y += i * 0.5; ok = true; } }
    ctx.setFov(72 + (P.jet ? 3 : 0)); shake = Math.max(0, shake - dt * 1.6); const j = shake * shake * 0.16;
    camera.position.set(ORIGIN.x + P.x + (Math.random() - 0.5) * j, P.y + EYE + P.eye + (Math.random() - 0.5) * j, ORIGIN.z + P.z + (Math.random() - 0.5) * j); camera.rotation.set(S.cam.look, S.cam.yaw, 0, 'YXZ'); camera.updateMatrixWorld();
    ctx.lantern.position.copy(camera.position); ctx.sun.position.set(ORIGIN.x + 26, 42, ORIGIN.z - 20); ctx.sun.target.position.set(ORIGIN.x + 10, 0, ORIGIN.z + 4); ctx.tickDust(dt, t); if (P.y > -3) ctx.dust.visible = false;
    mood(dt); if (st.ready) digging(dt, now, t); report(); autoSell(now);
    if (dirty || Math.abs(Math.max(0, Math.floor(-P.y)) - builtAt) >= 3) rebuild();
    top.visible = P.y > -45; for (const g of rigs.children) { g.visible = Math.abs(-P.y - g.userData.d) < 22; }
    for (const [o, a, v] of spin) o.rotation[a] += v * dt; if (top.visible) { if (sellGlow) sellGlow.material.opacity = 0.55 + 0.35 * Math.sin(t * 4); }
    if (bag) { bag.t += dt; const k = Math.min(1, bag.t / 0.22); bag.g.position.lerpVectors(bag.from, bag.to, k); bag.g.position.y += Math.sin(k * Math.PI) * 0.25; bag.g.rotation.x = (1 - k) * 5; bag.g.scale.setScalar(0.85 + (k === 1 ? 0.1 * Math.abs(Math.sin(bag.t * 22)) : 0)); if (bag.t > 1.6) dropBag(); }
    if (heartG) { heartG.visible = Math.abs(P.y + 400) < 34 && at(10, 400, 10) === 27; if (heartG.visible) { minePart(heartG, 'heart').rotation.y = t * 0.7; const cg = minePart(heartG, 'cage'); if (cg) cg.rotation.set(t * 0.3, t * -0.4, 0); } }
    heart.visible = !st.heart && P.y < -345 && P.y > -440; if (heart.visible) { heart.rotation.y = t; heart.material.opacity = 0.6 + 0.35 * Math.sin(t * 4); }
    if (beacons.length) { const left = beaconEnd - now; if (left <= 0) showBeacons([], 0); else for (const b of beacons) { b.material.opacity = Math.min(1, left / 900) * (0.65 + 0.35 * Math.sin(now * 0.012)); const o = b.userData; if (b.visible && !at(o.x, o.y, o.z)) b.visible = false; } }
    for (let i = FX.length - 1; i >= 0; i--) { const f = FX[i]; f.t += dt; const k = f.t / f.life; if (k >= 1) { root.remove(f.m); f.m.material.dispose(); FX.splice(i, 1); continue; } f.m.scale.setScalar(f.r * (0.2 + 0.8 * Math.sqrt(k))); f.m.material.opacity = 0.75 * (1 - k); }
    let n = 0; for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.t += dt; if (p.t < 0) continue; p.vy -= 13 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.t > 1.05) parts.splice(i, 1); }
    for (const p of parts) { if (p.t < 0 || n >= 420) continue; const s = p.s * Math.min(1, (1.1 - p.t) * 3) * Math.min(1, Math.hypot(p.x - P.x, p.y - P.y - EYE, p.z - P.z) * 0.55); _q.setFromAxisAngle(_s.set(0.6, 0.8, 0), p.t * 7); _m.compose(_p.set(p.x, p.y, p.z), _q, _s.set(s, s, s)); bitsM.setMatrixAt(n, _m); bitsM.setColorAt(n++, p.c); }
    bitsM.count = n; bitsM.instanceMatrix.needsUpdate = true; bitsM.instanceColor.needsUpdate = true;
    S.interact = interact(); drawHud(now, dt); ctx.where(P.y > -1 ? 'The Mine · Outpost' : `The Mine · ${MINE.stratumOf(-P.y).name} · ${Math.floor(-P.y)} m`);
  }

  // ---------------- Shop pages (inside the game's normal menu box) ----------------
  function panel(body, tab, setTab) {
    const g = goal(), PR = (c) => MINE.priceOf(c, st.prestige), can = up();
    const note = (c) => el('div', { class: 'small muted' }, c);
    const card = (icon, name, lv, text2, cost, opt = {}) => el('div', { class: 'card perk m2-card' + (opt.next ? ' m2-next' : '') + (cost > 0 && st.shards >= cost && can && !opt.lock ? ' perk-afford' : '') }, el('div', { class: 't' }, `${icon} ${name}`, el('span', { class: 'perk-lv' }, lv)), note(text2),
      el('div', { class: 'btnrow' }, opt.done ? el('span', { class: 'small' }, opt.done) : el('button', { class: 'btn primary', disabled: !can || !!opt.lock || (opt.tok ? st.coreTokens < cost : st.shards < cost), onclick: opt.act }, opt.lock || opt.label || `${opt.tok ? '🔶' : '💠'} ${fmt(cost)}`)));
    const up2 = (kind) => () => send({ t: 'mineV2Upgrade', kind });
    body.append(el('h2', {}, '⛏️ Mine outpost'), el('div', { class: 'm2-money' }, el('b', {}, `💠 ${fmt(st.shards)}`), ' Shards  ', el('b', {}, `🔶 ${fmt(st.coreTokens)}`), ' Core Tokens', can ? '' : el('span', { class: 'small muted' }, '  ·  buying works at the outpost: press R to go up')));
    body.append(el('div', { class: 'slot-tabs' }, ...[['forge', '🛠️ Gear'], ['lift', '🛗 Lift & Auto-Drills'], ['core', '🔶 Prestige & Talents'], ['guide', '📖 Strata']].map(([k, n]) => el('button', { class: 'lbtab' + (tab === k ? ' on' : ''), onclick: () => setTab(k) }, n))));
    const grid = el('div', { class: 'grid perks' }); body.append(grid);
    if (tab === 'lift') {
      const mx = Math.max(...st.elev);
      for (const e of MINE.ELEVATOR_STOPS) { if (!e.depth) continue; const S0 = MINE.STRATA[e.stratum], own = st.elev.includes(e.depth), rig = MINE.autoDrillSpec(e.depth), has = st.drills.some((d) => d.depth === e.depth);
        grid.append(el('div', { class: 'card perk m2-card' + (g.k === 'elev' && g.depth === e.depth ? ' m2-next' : '') + (own ? ' done' : ''), style: `border-left:4px solid ${S0.badgeColor}` }, el('div', { class: 't' }, `${e.depth} m · ${S0.name}`), note(own ? (has ? `🤖 ${rig.name}: ${fmt(rig.shardsPerMin * MINE.runScale(st.prestige) * MINE.talentBonuses(st.talents).drillOutputMult)} 💠 a minute, also while you are away (up to 8 h)` : `🤖 An Auto-Drill here digs ${fmt(rig.shardsPerMin * MINE.runScale(st.prestige))} 💠 a minute by itself.`) : st.maxDepth >= e.depth ? 'You have been here. Unlock the stop to ride straight down.' : `Dig to ${e.depth} m first.`),
          el('div', { class: 'btnrow' }, own ? el('button', { class: 'btn primary', disabled: !can, onclick: () => { ctx.close(); send({ t: 'mineV2Elevator', depth: e.depth }); } }, '🛗 Ride') : el('button', { class: 'btn primary', disabled: !can || st.maxDepth < e.depth || st.shards < PR(e.cost), onclick: () => send({ t: 'mineV2Upgrade', kind: 'elev', depth: e.depth }) }, `💠 ${fmt(PR(e.cost))}`),
            own && !has ? el('button', { class: 'btn', disabled: !can || st.shards < PR(rig.cost) || st.drills.length >= MINE.AUTO_DRILL_MAX, onclick: () => send({ t: 'mineV2BuyDrill', depth: e.depth }) }, `🤖 💠 ${fmt(PR(rig.cost))}`) : null))); }
      const pend = Math.floor((st.pendingDrillShards || 0) + st.drillRatePerMin * (performance.now() - st.stAt) / 60000); if (st.drills.length) body.insertBefore(el('div', { class: 'btnrow m2-collect' }, el('button', { class: 'btn primary', disabled: !can || pend <= 0, onclick: () => send({ t: 'mineV2CollectDrills' }) }, `🤖 Collect ${fmt(pend)} 💠`), note(`${st.drills.length}/${MINE.AUTO_DRILL_MAX} Auto-Drills · ${fmt(st.drillRatePerMin)} 💠 a minute`)), grid);
      const w = Math.ceil((cd.refresh - performance.now()) / 1000); body.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn', disabled: !can || w > 0, onclick: () => { send({ t: 'mineV2Refresh' }); ctx.close(); } }, w > 0 ? `🪨 New shaft in ${w} s` : '🪨 Dig a new shaft'), note('Fresh rock and new veins everywhere. You keep your gear, lift stops and Auto-Drills.')));
      return;
    }
    if (tab === 'core') {
      const ok = !!st.heart, rew = MINE.corePrestigeReward(Math.max(400, st.maxDepth), st.prestige), now2 = G.masteryMult(S.me.mine), aft = G.masteryMult({ ...S.me.mine, mp: (st.prestige + 1) * 26 });
      body.insertBefore(el('div', { class: 'card m2-core' + (ok ? ' ready' : '') }, el('div', { class: 't' }, `🔶 Core Prestige ${st.prestige + 1}`), note(ok ? `Start a new, richer shaft: +${rew} 🔶 Core Tokens, 2 Miner's keys and a permanent tower bonus. Gear, lift stops and Auto-Drills reset. Your Shards stay; prices and ore are worth ×${MINE.runScale(st.prestige + 1)}.` : `Crack the glowing Core Heart at 400 m, in the middle of the shaft. Deepest this run: ${st.maxDepth} m.`), el('div', { class: 'bar' }, el('div', { style: `width:${Math.min(100, st.maxDepth / 4)}%` })), note(`Mine Mastery makes your tower sell for +${Math.round((now2 - 1) * 100)}% now, at least +${Math.round((Math.max(aft, now2) - 1) * 100)}% after the next prestige.`), el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: !ok || !can, onclick: (e) => { const b = e.currentTarget; if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = '⚠️ Press again: gear and lift reset'; return; } send({ t: 'mineV2CorePrestige' }); ctx.close(); } }, ok ? `🔶 Prestige (+${rew})` : '🔒 Core Heart not cracked'))), grid);
      for (const T of MINE.TALENTS) { const r = Math.floor(st.talents[T.id] || 0), c = MINE.talentCost(T.id, r); grid.append(card({ excavation: '⛏️', logistics: '📦', spelunking: '🧭', core: '💛' }[T.branch], T.name, `${r}/${T.maxRank}`, T.desc, c, { tok: 1, done: r >= T.maxRank ? '✓ Maxed' : '', act: () => send({ t: 'mineV2TalentBuy', id: T.id }), lock: '' }));
        const b = grid.lastChild.querySelector('button'); if (b) b.disabled = st.coreTokens < c; }
      return;
    }
    if (tab === 'guide') { MINE.STRATA.forEach((s0, i) => grid.append(el('div', { class: 'card m2-card', style: `border-left:4px solid ${s0.badgeColor};opacity:${st.bestDepth >= s0.minY ? 1 : 0.6}` }, el('div', { class: 't' }, `${s0.minY}–${s0.maxY} m · ${s0.name}`), note(st.bestDepth >= s0.minY ? s0.tip : `Dig to ${s0.minY} m to find out.`), note('Ore: ' + s0.ores.filter((o) => !MINE.BLOCK_BY_KEY[o].rock).map((o) => `${MINE.blockInfo(o).name} (${fmt(MINE.blockInfo(o).value * MINE.runScale(st.prestige) * st.mult)} 💠)`).join(', ')))));
      grid.append(el('div', { class: 'card m2-card' }, el('div', { class: 't' }, '400 m+ · Deep Abyss'), note('Endless: every 50 m the rock is 30% harder and the ore 30% richer.'))); return; }
    const T = MINE.toolSpec(st.tool), n = st.tool < MINE.TOOLS.length ? MINE.toolSpec(st.tool + 1) : null, td = n ? MINE.toolDepth(n.tier) : 0;
    grid.append(card('⛏️', n ? n.name : T.name, `${st.tool}/${MINE.TOOLS.length}`, n ? `${n.desc} You have the ${T.name}.` : 'The best drill there is. Overclock has no limit you will reach soon.', n ? PR(n.cost) : 0, { act: up2('tool'), next: g.k === 'tool', done: n ? '' : '✓ Maxed', lock: n && n.reqPrestige > st.prestige ? `Core Prestige ${n.reqPrestige}` : n && st.maxDepth < td ? `Reach ${td} m` : '' }));
    const oc = MINE.overclockCost(st.tool, st.overclock); grid.append(card('⚡', 'Overclock', `+${st.overclock}`, st.overclock < 5 ? '+18% dig speed. Stays when you buy a new drill.' : '+10% dig speed on top.', PR(oc), { act: up2('overclock'), done: oc ? '' : st.tool < MINE.TOOLS.length ? '✓ Maxed until the last drill' : '✓ Maxed' }));
    const pc = MINE.packUpgradeCost(st.pack); grid.append(card('🎒', 'Cargo Pack', `Lv ${st.pack}`, pc ? `${st.packCap} → ${MINE.packCap(st.pack + 1, st.talents)} ore per trip. A pack 90% full sells for 25% more.` : `${st.packCap} ore per trip.`, PR(pc), { act: up2('pack'), next: g.k === 'pack', done: pc ? '' : '✓ Maxed' }));
    const su = MINE.suitSpec(st.suit), su2 = MINE.suitSpec(st.suit + 1); grid.append(card('🚀', 'Rocket Suit', `Lv ${st.suit}`, su.cost ? `Jet (hold jump) ${su.fuel} → ${su2.fuel} s, shield ${su.shield} → ${su2.shield}. You want it below 250 m.` : `Jet ${su.fuel} s, shield ${su.shield}.`, PR(su.cost), { act: up2('suit'), done: su.cost ? '' : '✓ Maxed' }));
    const lc = MINE.lampUpgradeCost(st.lamp); grid.append(card('🔦', 'Headlamp', `Lv ${st.lamp}`, 'Light further into the dark, so you spot veins sooner.', PR(lc), { act: up2('lamp'), done: lc ? '' : '✓ Maxed' }));
  }
  return { root, origin: ORIGIN, P, st, enter, update, onMessage, key, panel, goal, aim, on: () => st.on };
}
