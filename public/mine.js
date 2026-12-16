// ⛏️ MINE v2 Client Mode (U10-P1 Vertical Slice, gated by MINE_V2=1)
// Self-contained ES module: createMineV2Mode(ctx)
// - Surface Outpost (y = 0) with Refinery Chute, Gear Forge, Shaft Elevator, Refresh Terminal
// - Chunked InstancedMesh streaming for active playerY ± 12 layers (reuses ctx.voxelMat POM shader or MeshStandardMaterial)
// - Headlamp light scaling with lamp tier + sleek HUD (depth, stratum badge, cargo bar w/ Bulk +25% glow, actions)
import * as THREE from 'three';

export const MINE_V2_ORIGIN = new THREE.Vector3(-4000, 0, 4000);
const STREAM_HALF_H = 12; // Active layers: [playerDepth - 12, playerDepth + 12]
const MAX_INSTANCES = 20 * 20 * (STREAM_HALF_H * 2 + 1); // 10,000

function decodeB64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function createMineV2Mode(ctx = {}) {
  const MINE = ctx.MINE || (typeof window !== 'undefined' ? window.MINE : null);
  const { scene, camera, send = () => {}, toast = () => {}, fmt = (n) => String(Math.floor(n)) } = ctx;

  const root = new THREE.Group();
  root.position.copy(MINE_V2_ORIGIN);
  root.visible = false;
  if (scene) scene.add(root);

  const outpostGroup = new THREE.Group();
  root.add(outpostGroup);

  const state = {
    active: false,
    seed: 1,
    deltas: {},
    deltaCache: Object.create(null), // decoded Set or Uint8Array per stratum
    tool: 1,
    pack: 1,
    lamp: 1,
    elev: [0],
    maxDepth: 0,
    cargo: {},
    cargoCount: 0,
    packCap: MINE ? MINE.packCap(1) : 25,
    shards: 0,
    totalSold: 0,
    blocksMined: 0,
    xp: 0,
    refreshAt: 0,
    recallAt: 0,
    pos: { x: 10, y: 0, z: 10 },
    builtCenterY: -999,
    panel: null, // null | 'upgrade' | 'elevator'
  };

  // ---------------- Lighting (Outpost Sun + Headlamp) ----------------
  const ambientLight = new THREE.HemisphereLight(0xdce8ff, 0x3b2f26, 0.75);
  ambientLight.position.set(10, 18, 10);
  root.add(ambientLight);

  const headlamp = new THREE.PointLight(0xfff1d6, 1.4, 9, 1.5);
  headlamp.position.set(10, 1.6, 10);
  root.add(headlamp);

  // ---------------- Surface Outpost Geometry (y = 0) ----------------
  const PAD_STATIONS = [
    { id: 'sell',     label: 'Refinery Chute',   x: 10, z: -3.2, color: 0xf59e0b, glow: 0xffc857 },
    { id: 'upgrade',  label: 'Gear Forge',       x: 23.2, z: 10, color: 0x38bdf8, glow: 0x7dd3fc },
    { id: 'elevator', label: 'Shaft Elevator',   x: 10, z: 23.2, color: 0x22c55e, glow: 0x86efac },
    { id: 'refresh',  label: 'Refresh Terminal', x: -3.2, z: 10, color: 0xa855f7, glow: 0xd8b4fe },
  ];

  function buildSurfaceOutpost() {
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.78, metalness: 0.22 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.35 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.5 });

    // 4 perimeter walkways framing the 20x20 shaft opening [0..20, 0..20]
    const north = new THREE.Mesh(new THREE.BoxGeometry(32, 0.6, 6), deckMat);
    north.position.set(10, -0.3, -3);
    const south = new THREE.Mesh(new THREE.BoxGeometry(32, 0.6, 6), deckMat);
    south.position.set(10, -0.3, 23);
    const west = new THREE.Mesh(new THREE.BoxGeometry(6, 0.6, 20), deckMat);
    west.position.set(-3, -0.3, 10);
    const east = new THREE.Mesh(new THREE.BoxGeometry(6, 0.6, 20), deckMat);
    east.position.set(23, -0.3, 10);
    outpostGroup.add(north, south, west, east);

    // Hazard rim around the 20x20 shaft collar
    const rimN = new THREE.Mesh(new THREE.BoxGeometry(20.6, 0.14, 0.3), trimMat);
    rimN.position.set(10, 0.07, -0.15);
    const rimS = new THREE.Mesh(new THREE.BoxGeometry(20.6, 0.14, 0.3), trimMat);
    rimS.position.set(10, 0.07, 20.15);
    const rimW = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 20.6), trimMat);
    rimW.position.set(-0.15, 0.07, 10);
    const rimE = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 20.6), trimMat);
    rimE.position.set(20.15, 0.07, 10);
    outpostGroup.add(rimN, rimS, rimW, rimE);

    // 4 interactive Outpost Station pads + corner pylons
    for (const st of PAD_STATIONS) {
      const padBase = new THREE.Mesh(
        new THREE.BoxGeometry(3.4, 0.18, 3.4),
        new THREE.MeshStandardMaterial({ color: st.color, roughness: 0.4, metalness: 0.35 })
      );
      padBase.position.set(st.x, 0.09, st.z);
      padBase.userData.station = st.id;

      const beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.36, 1.8, 10),
        new THREE.MeshStandardMaterial({ color: st.glow, emissive: st.color, emissiveIntensity: 0.7, roughness: 0.25 })
      );
      beacon.position.set(st.x, 1.0, st.z);
      beacon.userData.station = st.id;

      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.0, 0.35), postMat);
      pylon.position.set(st.x + 1.4, 1.5, st.z + 1.4);

      outpostGroup.add(padBase, beacon, pylon);
    }
  }
  buildSurfaceOutpost();

  // ---------------- Chunked Voxel InstancedMesh (playerY ± 12) ----------------
  const voxelGeo = new THREE.BoxGeometry(0.98, 0.98, 0.98);
  const aKindArr = new Float32Array(MAX_INSTANCES);
  const aKindAttr = new THREE.InstancedBufferAttribute(aKindArr, 1);
  voxelGeo.setAttribute('aKind', aKindAttr);

  const voxelMat = ctx.voxelMat || new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.85,
    metalness: 0.08,
  });

  const blockMesh = new THREE.InstancedMesh(voxelGeo, voxelMat, MAX_INSTANCES);
  blockMesh.count = 0;
  blockMesh.castShadow = true;
  blockMesh.receiveShadow = true;
  blockMesh.frustumCulled = false;
  root.add(blockMesh);

  const dummyObj = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const instCoords = []; // maps instanceId -> [x, y, z]

  function rebuildDeltaCache() {
    state.deltaCache = Object.create(null);
    const deltas = state.deltas || {};
    for (const k in deltas) {
      const entry = deltas[k];
      if (Array.isArray(entry)) {
        state.deltaCache[k] = new Set(entry);
      } else if (entry && typeof entry.b64 === 'string') {
        state.deltaCache[k] = decodeB64ToBytes(entry.b64);
      }
    }
  }

  function isMinedLocal(x, y, z) {
    if (!MINE || y <= 0 || y >= MINE.PHASE1_MAX_DEPTH) return false;
    const sIdx = MINE.stratumIndex(y);
    const cached = state.deltaCache[sIdx];
    if (!cached) return false;
    const idx = MINE.cellIndex(x, y, z);
    if (cached instanceof Set) return cached.has(idx);
    const byteIdx = idx >>> 3;
    return byteIdx < cached.length && (cached[byteIdx] & (1 << (idx & 7))) !== 0;
  }

  function solidAt(x, y, z) {
    if (!MINE) return 0;
    if (x < 0 || x >= MINE.SHAFT.W || z < 0 || z >= MINE.SHAFT.D) return 0;
    if (y <= 0 || y >= MINE.PHASE1_MAX_DEPTH) return 0;
    if (isMinedLocal(x, y, z)) return 0;
    return MINE.blockAt(state.seed, x, y, z);
  }

  function isExposed(x, y, z) {
    if (y <= 1) return true;
    return (
      !solidAt(x, y - 1, z) ||
      !solidAt(x, y + 1, z) ||
      !solidAt(x - 1, y, z) ||
      !solidAt(x + 1, y, z) ||
      !solidAt(x, y, z - 1) ||
      !solidAt(x, y, z + 1)
    );
  }

  function rebuildWindow(centerDepth) {
    if (!MINE) return;
    const cy = Math.max(0, Math.min(MINE.PHASE1_MAX_DEPTH - 1, Math.floor(centerDepth)));
    state.builtCenterY = cy;
    const yMin = Math.max(1, cy - STREAM_HALF_H);
    const yMax = Math.min(MINE.PHASE1_MAX_DEPTH - 1, cy + STREAM_HALF_H);

    let count = 0;
    instCoords.length = 0;

    for (let y = yMin; y <= yMax; y++) {
      for (let z = 0; z < MINE.SHAFT.D; z++) {
        for (let x = 0; x < MINE.SHAFT.W; x++) {
          const bid = solidAt(x, y, z);
          if (!bid) continue;
          if (!isExposed(x, y, z)) continue;
          if (count >= MAX_INSTANCES) break;

          const b = MINE.blockInfo(bid);
          dummyObj.position.set(x + 0.5, -(y + 0.5), z + 0.5);
          dummyObj.updateMatrix();
          blockMesh.setMatrixAt(count, dummyObj.matrix);
          tmpColor.set(b.color);
          blockMesh.setColorAt(count, tmpColor);
          aKindArr[count] = b.kind || 0;
          instCoords.push([x, y, z]);
          count++;
        }
      }
    }

    blockMesh.count = count;
    blockMesh.instanceMatrix.needsUpdate = true;
    if (blockMesh.instanceColor) blockMesh.instanceColor.needsUpdate = true;
    aKindAttr.needsUpdate = true;
  }

  // ---------------- HUD Overlay (Self-Contained, Zero HTML Edits) ----------------
  let hudEl = null;
  let hudRefs = null;

  function ensureHud() {
    if (hudEl || typeof document === 'undefined') return;
    hudEl = document.createElement('div');
    hudEl.id = 'mineV2Hud';
    hudEl.style.cssText = [
      'position:fixed;left:14px;bottom:14px;z-index:45;display:none;flex-direction:column;gap:8px;',
      'width:300px;max-width:calc(100vw - 28px);padding:12px 14px;border-radius:14px;',
      'background:rgba(15,23,42,0.88);backdrop-filter:blur(8px);color:#f8fafc;',
      'border:1px solid rgba(148,163,184,0.28);font-family:system-ui,-apple-system,sans-serif;font-size:13px;',
      'box-shadow:0 12px 32px rgba(0,0,0,0.45);user-select:none;',
    ].join('');

    hudEl.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <div style="display:flex;align-items:center;gap:8px;">
          <span data-ref="depth" style="font-size:18px;font-weight:800;letter-spacing:-0.02em;">0 m</span>
          <span data-ref="stratum" style="padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;background:#c9975b;color:#0f172a;">Topsoil &amp; Quarry</span>
        </div>
        <span data-ref="shards" style="font-weight:700;color:#7dd3fc;">💠 0</span>
      </div>
      <div>
        <div style="display:flex;justify-content:space-between;font-size:11px;color:#cbd5e1;margin-bottom:4px;">
          <span data-ref="cargoTxt">Cargo 0 / 25</span>
          <span data-ref="bulkBadge" style="font-weight:700;color:#fbbf24;opacity:0.45;transition:all 0.2s;">Bulk +25% at 90%</span>
        </div>
        <div style="height:8px;border-radius:999px;background:rgba(255,255,255,0.12);overflow:hidden;">
          <div data-ref="cargoBar" style="height:100%;width:0%;background:linear-gradient(90deg,#38bdf8,#818cf8);transition:width 0.15s ease;"></div>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;">
        <button data-act="sell" style="padding:6px 4px;border-radius:8px;border:0;background:#f59e0b;color:#0f172a;font-weight:700;cursor:pointer;">Sell</button>
        <button data-act="upgrade" style="padding:6px 4px;border-radius:8px;border:0;background:#38bdf8;color:#0f172a;font-weight:700;cursor:pointer;">Gear</button>
        <button data-act="elevator" style="padding:6px 4px;border-radius:8px;border:0;background:#22c55e;color:#0f172a;font-weight:700;cursor:pointer;">Lift</button>
        <button data-act="recall" style="padding:6px 4px;border-radius:8px;border:0;background:#6366f1;color:#fff;font-weight:700;cursor:pointer;">Recall</button>
      </div>
      <div style="display:flex;gap:6px;">
        <button data-act="refresh" style="flex:1;padding:5px 8px;border-radius:8px;border:1px solid rgba(168,85,247,0.5);background:rgba(168,85,247,0.18);color:#e9d5ff;font-weight:600;cursor:pointer;">Refresh Shaft</button>
        <button data-act="leave" style="padding:5px 10px;border-radius:8px;border:1px solid rgba(148,163,184,0.35);background:transparent;color:#cbd5e1;font-weight:600;cursor:pointer;">Exit</button>
      </div>
      <div data-ref="drawer" style="display:none;padding-top:8px;border-top:1px solid rgba(148,163,184,0.2);font-size:12px;"></div>
    `;

    hudEl.addEventListener('click', (ev) => {
      const btn = ev.target && ev.target.closest ? ev.target.closest('button') : null;
      if (!btn) return;
      const act = btn.getAttribute('data-act');
      if (act === 'sell') send({ t: 'mineV2Sell' });
      else if (act === 'recall') send({ t: 'mineV2Recall' });
      else if (act === 'refresh') send({ t: 'mineV2Refresh' });
      else if (act === 'leave') leave();
      else if (act === 'upgrade') {
        state.panel = state.panel === 'upgrade' ? null : 'upgrade';
        renderHud();
      } else if (act === 'elevator') {
        state.panel = state.panel === 'elevator' ? null : 'elevator';
        renderHud();
      } else if (act === 'buy-tool') send({ t: 'mineV2Upgrade', kind: 'tool' });
      else if (act === 'buy-pack') send({ t: 'mineV2Upgrade', kind: 'pack' });
      else if (act === 'buy-lamp') send({ t: 'mineV2Upgrade', kind: 'lamp' });
      else if (act === 'buy-elev') send({ t: 'mineV2Upgrade', kind: 'elev', depth: Number(btn.getAttribute('data-depth')) });
      else if (act === 'ride-elev') send({ t: 'mineV2Elevator', depth: Number(btn.getAttribute('data-depth')) });
    });

    document.body.appendChild(hudEl);
    hudRefs = {
      depth: hudEl.querySelector('[data-ref="depth"]'),
      stratum: hudEl.querySelector('[data-ref="stratum"]'),
      shards: hudEl.querySelector('[data-ref="shards"]'),
      cargoTxt: hudEl.querySelector('[data-ref="cargoTxt"]'),
      bulkBadge: hudEl.querySelector('[data-ref="bulkBadge"]'),
      cargoBar: hudEl.querySelector('[data-ref="cargoBar"]'),
      recallBtn: hudEl.querySelector('[data-act="recall"]'),
      refreshBtn: hudEl.querySelector('[data-act="refresh"]'),
      drawer: hudEl.querySelector('[data-ref="drawer"]'),
    };
  }

  function renderHud() {
    if (!hudEl || !hudRefs || !MINE) return;
    hudEl.style.display = state.active ? 'flex' : 'none';
    if (!state.active) return;

    const depth = Math.max(0, Math.floor(state.pos.y || 0));
    const strat = MINE.stratumOf(depth);
    hudRefs.depth.textContent = `${depth} m`;
    hudRefs.stratum.textContent = strat.name;
    hudRefs.stratum.style.background = strat.badgeColor;
    hudRefs.shards.textContent = `💠 ${fmt(state.shards)}`;

    const cap = state.packCap || MINE.packCap(state.pack);
    const count = state.cargoCount || 0;
    const fill = cap > 0 ? Math.min(1, count / cap) : 0;
    const isBulk = count > 0 && fill >= MINE.BULK_THRESHOLD;

    hudRefs.cargoTxt.textContent = `Cargo ${count} / ${cap} (${Math.round(fill * 100)}%)`;
    hudRefs.cargoBar.style.width = `${Math.round(fill * 100)}%`;
    hudRefs.cargoBar.style.background = isBulk
      ? 'linear-gradient(90deg,#f59e0b,#fde047)'
      : 'linear-gradient(90deg,#38bdf8,#818cf8)';
    hudRefs.cargoBar.style.boxShadow = isBulk ? '0 0 10px rgba(251,191,36,0.85)' : 'none';
    hudRefs.bulkBadge.textContent = isBulk ? '★ BULK +25% READY' : 'Bulk +25% at 90%';
    hudRefs.bulkBadge.style.opacity = isBulk ? '1' : '0.5';

    const nowMs = Date.now();
    const recRem = Math.max(0, Math.ceil((state.recallAt - nowMs) / 1000));
    const refRem = Math.max(0, Math.ceil((state.refreshAt - nowMs) / 1000));
    hudRefs.recallBtn.textContent = recRem > 0 ? `Recall (${recRem}s)` : 'Recall';
    hudRefs.refreshBtn.textContent = refRem > 0 ? `Refresh (${refRem}s)` : 'Refresh Shaft';

    if (!state.panel) {
      hudRefs.drawer.style.display = 'none';
      return;
    }

    hudRefs.drawer.style.display = 'block';
    if (state.panel === 'upgrade') {
      const curTool = MINE.toolSpec(state.tool);
      const nextTool = state.tool < MINE.TOOLS.length ? MINE.toolSpec(state.tool + 1) : null;
      const packCost = MINE.packUpgradeCost(state.pack);
      const lampCost = MINE.lampUpgradeCost(state.lamp);
      let html = '<div style="display:flex;flex-direction:column;gap:6px;">';
      html += `<div style="display:flex;justify-content:space-between;align-items:center;">
        <span>⛏️ ${curTool.name} (T${state.tool})</span>
        ${nextTool ? `<button data-act="buy-tool" style="padding:3px 8px;border-radius:6px;border:0;background:#38bdf8;color:#0f172a;font-weight:700;cursor:pointer;">T${nextTool.tier} · 💠${fmt(nextTool.cost)}</button>` : '<span style="color:#4ade80;">MAX</span>'}
      </div>`;
      html += `<div style="display:flex;justify-content:space-between;align-items:center;">
        <span>🎒 Cargo Pack Lv ${state.pack} (${cap})</span>
        ${packCost > 0 ? `<button data-act="buy-pack" style="padding:3px 8px;border-radius:6px;border:0;background:#38bdf8;color:#0f172a;font-weight:700;cursor:pointer;">Lv ${state.pack + 1} · 💠${fmt(packCost)}</button>` : '<span style="color:#4ade80;">MAX</span>'}
      </div>`;
      html += `<div style="display:flex;justify-content:space-between;align-items:center;">
        <span>🔦 Headlamp Lv ${state.lamp}</span>
        ${lampCost > 0 ? `<button data-act="buy-lamp" style="padding:3px 8px;border-radius:6px;border:0;background:#38bdf8;color:#0f172a;font-weight:700;cursor:pointer;">Lv ${state.lamp + 1} · 💠${fmt(lampCost)}</button>` : '<span style="color:#4ade80;">MAX</span>'}
      </div>`;
      for (const stop of MINE.ELEVATOR_STOPS) {
        if (stop.depth === 0) continue;
        const unlocked = state.elev.includes(stop.depth);
        html += `<div style="display:flex;justify-content:space-between;align-items:center;">
          <span>🛗 ${stop.name}</span>
          ${unlocked ? '<span style="color:#4ade80;">Unlocked</span>' : `<button data-act="buy-elev" data-depth="${stop.depth}" style="padding:3px 8px;border-radius:6px;border:0;background:#22c55e;color:#0f172a;font-weight:700;cursor:pointer;">Unlock · 💠${fmt(stop.cost)}</button>`}
        </div>`;
      }
      html += '</div>';
      hudRefs.drawer.innerHTML = html;
    } else if (state.panel === 'elevator') {
      let html = '<div style="display:flex;flex-direction:column;gap:6px;">';
      for (const stop of MINE.ELEVATOR_STOPS) {
        const unlocked = state.elev.includes(stop.depth);
        html += `<div style="display:flex;justify-content:space-between;align-items:center;">
          <span>${stop.name}</span>
          ${unlocked
            ? `<button data-act="ride-elev" data-depth="${stop.depth}" style="padding:3px 10px;border-radius:6px;border:0;background:#22c55e;color:#0f172a;font-weight:700;cursor:pointer;">Ride</button>`
            : `<span style="color:#94a3b8;">Locked (Reach ${stop.depth}m)</span>`}
        </div>`;
      }
      html += '</div>';
      hudRefs.drawer.innerHTML = html;
    }
  }

  // ---------------- State Sync & Lifecycle ----------------
  function applyServerState(st, forceRebuild = false) {
    if (!st) return;
    const seedChanged = st.seed !== state.seed;
    state.seed = st.seed ?? state.seed;
    state.deltas = st.deltas ?? state.deltas;
    state.tool = st.tool ?? state.tool;
    state.pack = st.pack ?? state.pack;
    state.lamp = st.lamp ?? state.lamp;
    state.elev = Array.isArray(st.elev) ? st.elev.slice() : state.elev;
    state.maxDepth = st.maxDepth ?? state.maxDepth;
    state.cargo = st.cargo ?? state.cargo;
    state.cargoCount = st.cargoCount ?? (MINE ? MINE.cargoCount(state.cargo) : 0);
    state.packCap = st.packCap ?? (MINE ? MINE.packCap(state.pack) : 25);
    state.shards = st.shards ?? state.shards;
    state.totalSold = st.totalSold ?? state.totalSold;
    state.blocksMined = st.blocksMined ?? state.blocksMined;
    state.xp = st.xp ?? state.xp;
    state.refreshAt = st.refreshAt ?? state.refreshAt;
    state.recallAt = st.recallAt ?? state.recallAt;
    if (st.pos) state.pos = { x: st.pos.x, y: st.pos.y, z: st.pos.z };

    rebuildDeltaCache();
    updateLighting();
    if (forceRebuild || seedChanged || Math.abs((state.pos.y || 0) - state.builtCenterY) >= 3) {
      rebuildWindow(state.pos.y || 0);
    }
    renderHud();
  }

  function updateLighting() {
    if (!MINE) return;
    const spec = MINE.lampSpec(state.lamp);
    headlamp.distance = spec.radius;
    headlamp.intensity = spec.intensity;
    headlamp.position.set(state.pos.x, -(state.pos.y) + 1.5, state.pos.z);

    const strat = MINE.stratumOf(state.pos.y || 0);
    ambientLight.intensity = strat.ambient;
  }

  function enter() {
    ensureHud();
    state.active = true;
    root.visible = true;
    send({ t: 'mineV2Enter' });
    renderHud();
  }

  function leave() {
    state.active = false;
    state.panel = null;
    root.visible = false;
    if (hudEl) hudEl.style.display = 'none';
    send({ t: 'mineV2Leave' });
  }

  function onMessage(msg) {
    if (!msg || typeof msg.t !== 'string') return false;
    if (msg.t === 'mineV2State') {
      ensureHud();
      state.active = true;
      root.visible = true;
      applyServerState(msg.state, true);
      return true;
    }
    if (msg.t === 'mineV2Dug') {
      applyServerState(msg.state, true);
      if (msg.packFull) toast('Cargo Pack full! Recall or return to Refinery to sell.', 'info');
      return true;
    }
    if (msg.t === 'mineV2Sold' || msg.t === 'mineV2Upgraded') {
      applyServerState(msg.state, false);
      return true;
    }
    if (msg.t === 'mineV2Teleport' || msg.t === 'mineV2Refreshed') {
      applyServerState(msg.state, true);
      return true;
    }
    if (msg.t === 'mineV2Left') {
      state.active = false;
      root.visible = false;
      if (hudEl) hudEl.style.display = 'none';
      return true;
    }
    return false;
  }

  // Raycast helper for clicking/digging a visible voxel block
  function digTarget(raycaster) {
    if (!state.active || !raycaster) return null;
    const hits = raycaster.intersectObject(blockMesh, false);
    if (!hits.length) return null;
    const id = hits[0].instanceId;
    if (id == null || !instCoords[id]) return null;
    const [x, y, z] = instCoords[id];
    send({ t: 'mineV2Dig', x, y, z });
    return { x, y, z };
  }

  let hudTickAcc = 0;
  function update(dt, playerLocalPos) {
    if (!state.active) return;
    if (playerLocalPos) {
      state.pos.x = playerLocalPos.x;
      state.pos.y = Math.max(0, -playerLocalPos.y);
      state.pos.z = playerLocalPos.z;
    }
    updateLighting();
    if (Math.abs((state.pos.y || 0) - state.builtCenterY) >= 3) {
      rebuildWindow(state.pos.y || 0);
    }
    hudTickAcc += dt || 0;
    if (hudTickAcc >= 0.25) {
      hudTickAcc = 0;
      renderHud();
    }
  }

  function dispose() {
    if (hudEl && hudEl.parentNode) hudEl.parentNode.removeChild(hudEl);
    hudEl = null;
    hudRefs = null;
    voxelGeo.dispose();
    if (!ctx.voxelMat) voxelMat.dispose();
    if (scene) scene.remove(root);
  }

  return {
    root,
    origin: MINE_V2_ORIGIN,
    blockMesh,
    isActive: () => state.active,
    enter,
    leave,
    onMessage,
    update,
    digTarget,
    state: () => state,
    dispose,
  };
}
