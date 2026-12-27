// 🏭 TOWER PAD REWORK — client 3D multi-theme room, pad visuals, walk-over buying,
// floor streaming & elevator switcher (Phase 1 + Phase 2 behind PADS_PROTO=1).
// Mirrors public/parkour.js & public/purr.js: self-contained module wired into client.js.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { prop } from './models.js';

export const PADS_ORIGIN = new THREE.Vector3(4000, 0, 4000);

// ---- Non-blocking GLTFLoader Asset Cache for Blender 5.x .glb Robots & Pad Machines ----
const GLB_URLS = {
  'robot-worker': '/models/robot-worker.glb',
  'robot-drone': '/models/robot-drone.glb',
  'robot-mech': '/models/robot-mech.glb',
  'pad-dropper': '/models/pad-dropper.glb',
  'pad-furnace': '/models/pad-furnace.glb',
  'pad-upgrader': '/models/pad-upgrader.glb',
  'pad-collector': '/models/pad-collector.glb',
};

const GLB_CACHE = new Map();
const glbLoader = new GLTFLoader();
const glbListeners = new Set();

function preloadPadGlb(key) {
  const url = GLB_URLS[key];
  if (!url) return;
  const existing = GLB_CACHE.get(key);
  if (existing && existing.status !== 'idle') return;
  const entry = { status: 'loading', scene: null, size: new THREE.Vector3(1, 1, 1), center: new THREE.Vector3(), minY: 0 };
  GLB_CACHE.set(key, entry);
  glbLoader.load(
    url,
    (gltf) => {
      const rootScene = gltf && (gltf.scene || (gltf.scenes && gltf.scenes[0]));
      if (!rootScene) {
        entry.status = 'failed';
        return;
      }
      rootScene.updateMatrixWorld(true);
      const box3 = new THREE.Box3().setFromObject(rootScene);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      if (!box3.isEmpty()) {
        box3.getSize(size);
        box3.getCenter(center);
        entry.minY = box3.min.y;
      } else {
        size.set(1, 1, 1);
        center.set(0, 0.5, 0);
        entry.minY = 0;
      }
      entry.scene = rootScene;
      entry.size = size;
      entry.center = center;
      entry.status = 'loaded';
      for (const cb of glbListeners) {
        try { cb(key); } catch (_) { /* ignore listener errors */ }
      }
    },
    undefined,
    () => {
      // Clean silent fallback if .glb isn't present yet
      entry.status = 'failed';
    }
  );
}

function preloadAllPadGlbs() {
  for (const key of Object.keys(GLB_URLS)) preloadPadGlb(key);
}

function getGlbEntry(key) {
  const entry = GLB_CACHE.get(key);
  if (!entry) {
    preloadPadGlb(key);
    return null;
  }
  return entry.status === 'loaded' && entry.scene ? entry : null;
}

function robotGlbKeyForRarity(rarity) {
  const r = String(rarity || 'common').toLowerCase();
  if (r === 'epic' || r === 'legendary' || r === 'mythic') return 'robot-mech';
  if (r === 'rare') return 'robot-drone';
  return 'robot-worker';
}

function tintRobotMaterial(mat, opts) {
  const m = mat.clone();
  const n = String(m.name || '').toLowerCase();
  const rarCol = opts.rarityColor || '#38bdf8';
  const trimCol = opts.trimColor || '#f59e0b';
  const hi = opts.matchesFloor !== false;
  if (n.includes('visorglow') || n.includes('visor')) {
    if (m.color) m.color.set('#38bdf8');
    if (m.emissive) {
      m.emissive.set('#38bdf8');
      m.emissiveIntensity = hi ? 1.85 : 1.05;
    }
    if ('roughness' in m) m.roughness = 0.16;
    if ('metalness' in m) m.metalness = 0.1;
  } else if (n.includes('coreglow') || n.includes('core')) {
    if (m.color) m.color.set(rarCol);
    if (m.emissive) {
      m.emissive.set(rarCol);
      m.emissiveIntensity = hi ? 1.7 : 0.95;
    }
    if ('roughness' in m) m.roughness = 0.18;
    if ('metalness' in m) m.metalness = 0.12;
  } else if (n.includes('darkmetal') || n.includes('dark')) {
    if (m.color) m.color.set('#1e293b');
    if ('metalness' in m) m.metalness = 0.72;
    if ('roughness' in m) m.roughness = 0.32;
  } else if (n.includes('trim')) {
    if (m.color) m.color.set(trimCol);
    if ('metalness' in m) m.metalness = 0.85;
    if ('roughness' in m) m.roughness = 0.18;
  } else if (n.includes('armor')) {
    if (m.color) m.color.set(rarCol);
    if ('metalness' in m) m.metalness = 0.55;
    if ('roughness' in m) m.roughness = 0.25;
  }
  return m;
}

function cloneGlbRobot(key, opts = {}) {
  const entry = getGlbEntry(key);
  if (!entry) return null;
  const wrapper = new THREE.Group();
  const clone = entry.scene.clone(true);
  clone.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map((mat) => tintRobotMaterial(mat, opts));
    } else {
      obj.material = tintRobotMaterial(obj.material, opts);
    }
  });
  const targetH = opts.targetHeight || 0.95;
  const maxDim = Math.max(entry.size.y, entry.size.x * 0.65, entry.size.z * 0.65, 0.01);
  const s = targetH / maxDim;
  clone.scale.setScalar(s);
  clone.position.set(
    -entry.center.x * s,
    -entry.center.y * s,
    -entry.center.z * s
  );
  wrapper.add(clone);
  return wrapper;
}

function tintMachineMaterial(mat, opts) {
  const m = mat.clone();
  const n = String(m.name || '').toLowerCase();
  const chassisCol = opts.chassisColor || '#334155';
  const accentCol = opts.accentColor || '#38bdf8';
  const emissiveCol = opts.emissiveColor || accentCol;
  if (n.includes('emissive') || n.includes('glow')) {
    if (m.color) m.color.set(emissiveCol);
    if (m.emissive) {
      m.emissive.set(emissiveCol);
      m.emissiveIntensity = 1.55;
    }
    if ('roughness' in m) m.roughness = 0.18;
    if ('metalness' in m) m.metalness = 0.12;
  } else if (n.includes('accent')) {
    if (m.color) m.color.set(accentCol);
    if ('metalness' in m) m.metalness = 0.58;
    if ('roughness' in m) m.roughness = 0.26;
  } else if (n.includes('metal') || n.includes('steel')) {
    if (m.color) m.color.set('#94a3b8');
    if ('metalness' in m) m.metalness = 0.82;
    if ('roughness' in m) m.roughness = 0.24;
  } else if (n.includes('chassis') || n.includes('base') || n.includes('body')) {
    if (m.color) m.color.set(chassisCol);
    if ('metalness' in m) m.metalness = 0.42;
    if ('roughness' in m) m.roughness = 0.34;
  }
  return m;
}

function cloneGlbMachine(key, opts = {}) {
  const entry = getGlbEntry(key);
  if (!entry) return null;
  const wrapper = new THREE.Group();
  const clone = entry.scene.clone(true);
  const ghostMat = opts.isGhost
    ? new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.34, wireframe: true, depthWrite: false })
    : null;
  clone.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    if (opts.isGhost) {
      obj.material = ghostMat;
    } else if (Array.isArray(obj.material)) {
      obj.material = obj.material.map((mat) => tintMachineMaterial(mat, opts));
    } else {
      obj.material = tintMachineMaterial(obj.material, opts);
    }
  });
  const targetH = opts.targetHeight || 2.45;
  const hRef = Math.max(entry.size.y, 0.01);
  const s = targetH / hRef;
  clone.scale.setScalar(s);
  clone.position.set(
    -entry.center.x * s,
    -entry.minY * s,
    -entry.center.z * s
  );
  wrapper.add(clone);
  return wrapper;
}

export function createPads(ctx) {
  const { S, send, el, fmt, toast, sfx, scene, camera, std, glow, box: boxGeo, cyl: cylGeo, decal, glowDecal, moveFR, footsteps, addFloat } = ctx;
  const box = (w, h, d, mat) => new THREE.Mesh(boxGeo(w, h, d), mat);
  const cyl = (rt, rb, h, mat, seg = 12, open = false) => new THREE.Mesh(open ? new THREE.CylinderGeometry(rt, rb, h, seg, 1, true) : cylGeo(rt, rb, h, seg), mat);
  const PADS = window.PADS;
  const R = PADS.ROOM;

  // Root group at isolated PADS_ORIGIN so real towers are untouched.
  const root = new THREE.Group();
  root.position.copy(PADS_ORIGIN);
  root.visible = false;
  scene.add(root);

  const roomGroup = new THREE.Group(); root.add(roomGroup);
  const builtGroup = new THREE.Group(); root.add(builtGroup);
  const padGroup = new THREE.Group(); root.add(padGroup);
  const ghostGroup = new THREE.Group(); root.add(ghostGroup);
  const oreGroup = new THREE.Group(); root.add(oreGroup);
  const fxGroup = new THREE.Group(); root.add(fxGroup);
  const robotSquadGroup = new THREE.Group(); root.add(robotSquadGroup);

  // In-world Lobby Robot Conveyor Kiosk position (south-west corner, clear of pads & walking paths)
  const KIOSK_POS = [-5.6, 9.2];
  // B21 Part 2: Physical Lobby Trophy Case pedestal (Floor 1 south-west showcase)
  const TROPHY_POS = [-9.2, 8.0];

  // Clean Blender-render studio PBR material helpers
  const satin = (col) => std(col, 0.34, 0.58);
  const brushed = (col) => std(col, 0.26, 0.78);
  const matte = (col) => std(col, 0.76, 0.14);
  const accentGlow = (col, i = 0.95) => glow(col, i);

  const st = {
    inPads: false,
    enabled: false,
    floor: 0,
    unlockedFloors: 1,
    maxFloors: PADS.PRESTIGE_FLOORS || 50,
    prestige: 0,
    traitSeed: 0,
    trait: null,
    synergies: { pairs: [], mult: 1, completedThemes: [] },
    prestigeMult: 1,
    prestigeUnlocks: PADS.prestigeUnlocks ? PADS.prestigeUnlocks(0) : null,
    archetype: null,
    challenge: { active: null, completed: [], startedAt: 0, bestFloors: {} },
    challengeBonuses: null,
    challengeCatalog: [],
    selectedChallengeId: '',
    blueprints: [],
    bpImportText: '',
    canPrestige: false,
    autoBuild: false,
    autoBuildOn: false,
    skipFloors: 0,
    maxSkipFloors: PADS.FLOOR_SKIP_MAX || 10,
    nextSkipCost: PADS.floorSkipCost ? PADS.floorSkipCost(0) : 10000000,
    kioskTab: 'robots',
    lastAutoStepAt: 0,
    themeId: 'foundry',
    themeMeta: PADS.floorMeta(0),
    floorSummaries: [],
    cash: PADS.START_CASH,
    earned: 0,
    income: 0,        // total income across all built floors (matches server settlement)
    floorIncome: 0,   // current floor income
    owned: new Set(),
    complete: false,
    breakpoints: null,
    mutStats: { frozen: 0, molten: 0, prismatic: 0, combos: 0, bestMult: 1, totalMutated: 0 },
    trophy: null,
    x: R.spawn[0],
    z: R.spawn[1],
    vy: 0,
    y: 0,
    lastMoveAt: 0,
    lastSyncAt: 0,
    lastStep: 0,
    // Floor streaming tracking (only active floor is mounted in 3D!)
    mountedFloor: -1,
    floorPickerOpen: false,
    // Edge-trigger walk-over guards (§1.5):
    blockedPads: new Set(),
    prevUnlocked: new Set(),
    prevAffordable: new Set(),
    buyInFlight: new Map(),
    // Active floor 3D refs:
    builtMeshes: new Map(),
    padMeshes: new Map(),
    ghostMeshes: new Map(),
    coldOutlines: new Map(),
    ores: [],
    oreSpawnAcc: 0,
    pourT: 0,
    pourActive: false,
    nearPad: null,
    nearElev: false,
    nearKiosk: false,
    nearTrophy: false,
    elevGlowMeshes: [],
    furnaceLight: null,
    hallLights: [],
    spinners: [],
    stamps: [],
    ladle: null,
    pourStream: null,
    moldGlow: null,
    setpieceAnim: null, // theme-specific setpiece animation handles
    kioskCapsules: [],  // miniature glowing robot capsules sliding on the in-world kiosk counter
    kioskSignMat: null,
    robotSquad: [],     // physical 3D hovering robot team around the active floor
    robotSquadKey: '',
    // B21 Part 2: Lobby Trophy Case 3D refs
    trophyGroup: null,
    trophyOreMesh: null,
    trophyPlaqueMat: null,
    trophyLight: null,
    trophyBeam: null,
    trophyRing: null,
    trophyKey: '',
    trophyReplayT: 0,
    lastRareReportAt: 0,
    // Dopamine & Longevity juice state: Hyper-Fever, combo chimes, shockwaves, confetti & Golden Orbs
    feverActive: false,
    combo: 0,
    lastBuyAt: 0,
    fxRings: [],
    fxSparks: [],
    goldenOrb: null,
    nextOrbIn: 25 + Math.random() * 15,
    hotkeysBound: false,
    hud: null,
    cssAdded: false,
  };

  function activeTheme() {
    return PADS.THEMES[st.themeId] || PADS.THEMES.foundry;
  }

  function activePalette() {
    return activeTheme().palette || PADS.THEMES.foundry.palette;
  }

  // ---- Scoped CSS (touch-friendly 44px targets, portrait & landscape safe) ----
  function ensureCss() {
    if (st.cssAdded) return;
    st.cssAdded = true;
    const s = document.createElement('style');
    s.textContent = `
      .ph-btn{min-height:44px;padding:0 13px;border-radius:11px;border:1.5px solid rgba(255,255,255,.22);
        background:linear-gradient(180deg,#334155 0%,#1e293b 100%);color:#f8fafc;
        font:800 13px Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap;
        box-shadow:0 3px 0 #0f172a,0 6px 14px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.22);
        transition:transform .12s cubic-bezier(.22,1,.36,1),box-shadow .12s ease,filter .12s ease,background .15s ease}
      .ph-btn:hover:not(:disabled){transform:translateY(-1px);filter:brightness(1.08);
        box-shadow:0 4px 0 #0f172a,0 8px 18px rgba(0,0,0,.42),inset 0 1px 0 rgba(255,255,255,.28)}
      .ph-btn:active:not(:disabled){transform:translateY(2px);
        box-shadow:0 1px 0 #0f172a,0 2px 6px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.16)}
      .ph-btn:disabled{opacity:.72;cursor:default;box-shadow:0 2px 0 rgba(15,23,42,.6)}
      .ph-btn.buy{background:linear-gradient(180deg,#4ade80 0%,#22c55e 48%,#16a34a 100%);border-color:#bbf7d0;color:#052e16;
        box-shadow:0 3px 0 #15803d,0 6px 16px rgba(34,197,94,.32),inset 0 1px 0 rgba(255,255,255,.45)}
      .ph-btn.buy:hover:not(:disabled){box-shadow:0 4px 0 #15803d,0 8px 22px rgba(34,197,94,.45),inset 0 1px 0 rgba(255,255,255,.55)}
      .ph-btn.buy:active:not(:disabled){box-shadow:0 1px 0 #15803d,0 2px 8px rgba(34,197,94,.3)}
      .ph-btn.buy:disabled{background:linear-gradient(180deg,rgba(146,64,14,.82),rgba(120,53,15,.85));border-color:#f59e0b;color:#fde68a;cursor:default;
        box-shadow:0 2px 0 rgba(69,26,3,.85),inset 0 1px 0 rgba(253,230,138,.18)}
      .ph-btn.elev{background:linear-gradient(180deg,#fde047 0%,#f59e0b 55%,#d97706 100%);border-color:#fef08a;color:#1c1917;
        box-shadow:0 3px 0 #92400e,0 6px 16px rgba(245,158,11,.34),inset 0 1px 0 rgba(255,255,255,.5)}
      .ph-btn.elev:hover:not(:disabled){box-shadow:0 4px 0 #92400e,0 8px 22px rgba(245,158,11,.48),inset 0 1px 0 rgba(255,255,255,.6)}
      .ph-btn.elev:active:not(:disabled){box-shadow:0 1px 0 #92400e,0 2px 8px rgba(245,158,11,.32)}
      .ph-btn.robo{background:linear-gradient(180deg,#7dd3fc 0%,#38bdf8 48%,#0284c7 100%);border-color:#e0f2fe;color:#082f49;
        box-shadow:0 3px 0 #075985,0 6px 16px rgba(56,189,248,.34),inset 0 1px 0 rgba(255,255,255,.5)}
      .ph-btn.robo:hover:not(:disabled){box-shadow:0 4px 0 #075985,0 8px 22px rgba(56,189,248,.48),inset 0 1px 0 rgba(255,255,255,.6)}
      .ph-btn.robo:active:not(:disabled){box-shadow:0 1px 0 #075985,0 2px 8px rgba(56,189,248,.3)}

      /* Live Next-Pad Affordability ETA Pill */
      #padsNextEta{position:fixed;bottom:max(130px,calc(env(safe-area-inset-bottom) + 116px));left:50%;transform:translateX(-50%);
        z-index:15;display:inline-flex;align-items:center;justify-content:center;max-width:92vw;min-height:34px;
        padding:6px 14px;border-radius:999px;overflow:hidden;border:1.5px solid rgba(148,163,184,.42);
        background:rgba(15,23,42,.92);color:#f8fafc;font:700 12px/1.2 Inter,system-ui,sans-serif;
        box-shadow:0 3px 0 rgba(2,6,23,.85),0 8px 20px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.16);
        backdrop-filter:blur(8px);cursor:default;white-space:nowrap;
        transition:border-color .18s ease,box-shadow .18s ease,transform .12s ease}
      #padsNextEta.hidden{display:none}
      #padsNextEta .pne-fill{position:absolute;left:0;top:0;bottom:0;width:0%;pointer-events:none;
        background:linear-gradient(90deg,rgba(56,189,248,.24),rgba(59,130,246,.38));
        transition:width .18s linear,background .2s ease}
      #padsNextEta .pne-txt{position:relative;z-index:1;text-shadow:0 1px 2px rgba(0,0,0,.65);
        overflow:hidden;text-overflow:ellipsis;max-width:86vw}
      #padsNextEta.ready{cursor:pointer;border-color:#4ade80;color:#ecfdf5;
        background:linear-gradient(180deg,rgba(22,163,74,.94),rgba(20,83,45,.96));
        box-shadow:0 3px 0 #14532d,0 0 18px rgba(74,222,128,.5),inset 0 1px 0 rgba(255,255,255,.35);
        animation:pneReadyPulse 1.45s ease-in-out infinite}
      #padsNextEta.ready .pne-fill{background:linear-gradient(90deg,rgba(74,222,128,.22),rgba(134,239,172,.35))}
      #padsNextEta.ready:hover{transform:translateX(-50%) translateY(-1px);filter:brightness(1.06)}
      #padsNextEta.ready:active{transform:translateX(-50%) translateY(2px);box-shadow:0 1px 0 #14532d,0 0 10px rgba(74,222,128,.4)}
      @keyframes pneReadyPulse{
        0%,100%{box-shadow:0 3px 0 #14532d,0 0 0 0 rgba(74,222,128,.55),0 6px 18px rgba(34,197,94,.38),inset 0 1px 0 rgba(255,255,255,.35)}
        50%{box-shadow:0 3px 0 #14532d,0 0 0 8px rgba(74,222,128,0),0 8px 24px rgba(34,197,94,.62),inset 0 1px 0 rgba(255,255,255,.45)}
      }

      #padsTip{position:fixed;bottom:max(78px,calc(env(safe-area-inset-bottom) + 64px));left:50%;transform:translateX(-50%);
        z-index:15;display:flex;align-items:center;gap:8px;max-width:92vw}
      #padsTip.hidden{display:none}

      #padsFocus{position:fixed;right:12px;top:184px;z-index:15;width:222px;max-width:46vw;
        background:linear-gradient(180deg,rgba(15,23,42,.95),rgba(11,17,32,.96));border:2px solid #fbbf24;border-radius:14px;padding:10px;
        color:#f8fafc;font:600 12px Inter,system-ui,sans-serif;
        box-shadow:0 4px 0 #78350f,0 10px 26px rgba(0,0,0,.52),inset 0 1px 0 rgba(254,240,138,.25);backdrop-filter:blur(8px)}
      #padsFocus.hidden,#padsFocus.modal-hidden{display:none}
      #padsFocus.pick{animation:pfPulse 1.4s ease-in-out infinite}
      @keyframes pfPulse{0%,100%{box-shadow:0 4px 0 #78350f,0 0 0 0 rgba(251,191,36,.58)}50%{box-shadow:0 4px 0 #78350f,0 0 0 9px rgba(251,191,36,0)}}
      #padsFocus .fc-h{font-weight:800;font-size:13px;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;gap:6px}
      #padsFocus .fc-o{display:block;width:100%;text-align:left;margin:5px 0;padding:7px 9px;border-radius:10px;border:1.5px solid #475569;
        background:linear-gradient(180deg,#273549,#1e293b);color:#f8fafc;cursor:pointer;font:600 12px Inter,system-ui,sans-serif;min-height:44px;
        box-shadow:0 3px 0 #0f172a,inset 0 1px 0 rgba(255,255,255,.12);
        transition:transform .12s cubic-bezier(.22,1,.36,1),box-shadow .12s ease,border-color .15s ease}
      #padsFocus .fc-o:hover{transform:translateY(-1px);border-color:#94a3b8;box-shadow:0 4px 0 #0f172a,0 6px 14px rgba(0,0,0,.35)}
      #padsFocus .fc-o:active{transform:translateY(2px);box-shadow:0 1px 0 #0f172a}
      #padsFocus .fc-o b{font-size:13px}
      #padsFocus .fc-o.on{border-color:#4ade80;background:linear-gradient(180deg,#166534,#14532d);box-shadow:0 3px 0 #052e16,0 0 12px rgba(74,222,128,.28)}
      #padsFocus .fc-o.best{border-color:#fbbf24;box-shadow:0 3px 0 #78350f,0 0 10px rgba(251,191,36,.22)}
      #padsFocus .fc-s{display:block;color:#cbd5e1;font-weight:500;font-size:11px;margin-top:2px}
      #padsFocus .fc-n{color:#94a3b8;font-size:11px;margin-top:4px}
      #padsFocus .fc-w{margin-top:8px;padding-top:8px;border-top:1px solid rgba(148,163,184,.3)}
      @media (max-width:640px){#padsFocus{top:auto;bottom:230px;transform:none;width:200px}}

      #padsFloors{position:fixed;top:max(74px,calc(env(safe-area-inset-top) + 66px));left:50%;transform:translateX(-50%);
        z-index:16;width:min(92vw,376px);max-height:60vh;overflow-y:auto;
        background:linear-gradient(180deg,rgba(15,23,42,.97),rgba(11,17,32,.97));border:1.5px solid rgba(250,204,21,.42);border-radius:16px;padding:12px;
        color:#f8fafc;font:600 13px/1.3 Inter,system-ui,sans-serif;
        box-shadow:0 5px 0 rgba(2,6,23,.9),0 18px 42px rgba(0,0,0,.62),inset 0 1px 0 rgba(255,255,255,.14);backdrop-filter:blur(10px)}
      #padsFloors.hidden{display:none}
      #padsFloors .pf-hdr{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;font-weight:800;font-size:14px}
      #padsFloors .pf-row{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;
        min-height:46px;padding:9px 11px;margin-bottom:7px;border-radius:11px;border:1.5px solid rgba(148,163,184,.24);
        background:linear-gradient(180deg,rgba(38,51,71,.92),rgba(30,41,59,.92));color:#f8fafc;cursor:pointer;text-align:left;
        font:600 13px Inter,system-ui,sans-serif;
        box-shadow:0 3px 0 rgba(2,6,23,.78),inset 0 1px 0 rgba(255,255,255,.12);
        transition:transform .12s cubic-bezier(.22,1,.36,1),box-shadow .12s ease,border-color .15s ease,background .15s ease}
      #padsFloors .pf-row:hover{transform:translateY(-1px);border-color:rgba(250,204,21,.55);
        background:linear-gradient(180deg,rgba(51,65,85,.96),rgba(30,41,59,.96));
        box-shadow:0 4px 0 rgba(2,6,23,.82),0 8px 18px rgba(0,0,0,.38),inset 0 1px 0 rgba(255,255,255,.18)}
      #padsFloors .pf-row:active{transform:translateY(2px);box-shadow:0 1px 0 rgba(2,6,23,.82)}
      #padsFloors .pf-row.active{border-color:#4ade80;
        background:linear-gradient(180deg,rgba(22,101,52,.72),rgba(20,83,45,.72));
        box-shadow:0 3px 0 #052e16,0 0 14px rgba(74,222,128,.22),inset 0 1px 0 rgba(187,247,208,.25)}
      #padsFloors .pf-sub{font-size:11px;color:#cbd5e1;display:block;margin-top:2px}

      /* Shared Floor Progress Header inside Elevator & Kiosk */
      .pf-prog{background:linear-gradient(180deg,rgba(30,41,59,.88),rgba(15,23,42,.92));border:1.5px solid rgba(56,189,248,.32);
        border-radius:12px;padding:9px 10px;margin-bottom:10px;
        box-shadow:0 2px 0 rgba(2,6,23,.75),inset 0 1px 0 rgba(255,255,255,.1)}
      .pf-prog.mastered{border-color:rgba(250,204,21,.65);
        box-shadow:0 2px 0 rgba(113,63,18,.8),0 0 16px rgba(250,204,21,.18),inset 0 1px 0 rgba(254,240,138,.24)}
      .pf-prog-top{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;margin-bottom:6px}
      .pf-prog-lbl{font-weight:800;color:#e2e8f0}
      .pf-prog-val{font-weight:800;color:#7dd3fc}
      .pf-prog.mastered .pf-prog-val{color:#fde047}
      .pf-prog-track{height:8px;border-radius:999px;background:rgba(2,6,23,.75);border:1px solid rgba(148,163,184,.22);overflow:hidden}
      .pf-prog-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,#0ea5e9,#38bdf8,#4ade80);
        box-shadow:0 0 10px rgba(56,189,248,.5);transition:width .25s cubic-bezier(.22,1,.36,1)}
      .pf-prog.mastered .pf-prog-fill{background:linear-gradient(90deg,#f59e0b,#facc15,#fef08a);box-shadow:0 0 12px rgba(250,204,21,.65)}
      .pf-prog-pips{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px}

      #padsRobots{position:fixed;top:max(74px,calc(env(safe-area-inset-top) + 66px));left:50%;transform:translateX(-50%);
        z-index:16;width:min(94vw,548px);max-height:74vh;overflow-y:auto;
        background:linear-gradient(180deg,rgba(15,23,42,.97),rgba(11,17,32,.97));border:1.5px solid rgba(56,189,248,.52);border-radius:16px;padding:13px;
        color:#f8fafc;font:600 13px/1.3 Inter,system-ui,sans-serif;
        box-shadow:0 5px 0 rgba(2,6,23,.9),0 18px 46px rgba(0,0,0,.64),inset 0 1px 0 rgba(186,230,253,.18);backdrop-filter:blur(10px)}
      #padsRobots.hidden{display:none}
      #padsRobots .rb-hdr{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}
      #padsRobots .rb-sec{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#94a3b8;margin:10px 0 6px}
      #padsRobots .rb-conv{display:grid;grid-template-columns:repeat(auto-fit,minmax(114px,1fr));gap:9px}
      #padsRobots .rb-card{position:relative;overflow:hidden;background:linear-gradient(180deg,rgba(38,51,71,.94),rgba(15,23,42,.95));
        border:2px solid #475569;border-radius:13px;padding:9px;display:flex;flex-direction:column;gap:5px;
        box-shadow:0 3px 0 rgba(2,6,23,.85),0 6px 14px rgba(0,0,0,.34),inset 0 1px 0 rgba(255,255,255,.16);
        transition:transform .14s cubic-bezier(.22,1,.36,1),box-shadow .14s ease,filter .14s ease}
      #padsRobots .rb-card::before{content:'';position:absolute;inset:0 0 auto 0;height:42%;pointer-events:none;
        background:linear-gradient(180deg,rgba(255,255,255,.10),rgba(255,255,255,0))}
      #padsRobots .rb-card:hover{transform:translateY(-2px);filter:brightness(1.06)}
      #padsRobots .rb-card.rb-rar-common{border-color:#94a3b8;box-shadow:0 3px 0 #1e293b,0 6px 14px rgba(148,163,184,.16),inset 0 1px 0 rgba(255,255,255,.18)}
      #padsRobots .rb-card.rb-rar-uncommon{border-color:#4ade80;background:linear-gradient(180deg,rgba(20,83,45,.58),rgba(15,23,42,.96));
        box-shadow:0 3px 0 #14532d,0 0 14px rgba(74,222,128,.24),inset 0 1px 0 rgba(187,247,208,.24)}
      #padsRobots .rb-card.rb-rar-rare{border-color:#38bdf8;background:linear-gradient(180deg,rgba(12,74,110,.65),rgba(15,23,42,.96));
        box-shadow:0 3px 0 #075985,0 0 16px rgba(56,189,248,.32),inset 0 1px 0 rgba(186,230,253,.28)}
      #padsRobots .rb-card.rb-rar-epic{border-color:#c084fc;background:linear-gradient(180deg,rgba(88,28,135,.65),rgba(15,23,42,.96));
        box-shadow:0 3px 0 #581c87,0 0 18px rgba(192,132,252,.38),inset 0 1px 0 rgba(233,213,255,.3)}
      #padsRobots .rb-card.rb-rar-legendary{border-color:#facc15;background:linear-gradient(180deg,rgba(133,77,14,.68),rgba(15,23,42,.96));
        box-shadow:0 3px 0 #854d0e,0 0 20px rgba(250,204,21,.44),inset 0 1px 0 rgba(254,240,138,.36)}
      #padsRobots .rb-card.rb-rar-mythic{border-color:#f472b6;background:linear-gradient(160deg,rgba(157,23,77,.72),rgba(88,28,135,.68),rgba(15,23,42,.96));
        box-shadow:0 3px 0 #831843,0 0 24px rgba(244,114,182,.56),inset 0 1px 0 rgba(251,207,232,.42);
        animation:rbMythicGlow 2.2s ease-in-out infinite}
      @keyframes rbMythicGlow{
        0%,100%{box-shadow:0 3px 0 #831843,0 0 18px rgba(244,114,182,.48),inset 0 1px 0 rgba(251,207,232,.4)}
        50%{box-shadow:0 3px 0 #831843,0 0 28px rgba(250,204,21,.62),inset 0 1px 0 rgba(254,240,138,.55)}
      }
      #padsRobots .rb-name{font-weight:800;font-size:12px;line-height:1.2;position:relative;z-index:1}
      #padsRobots .rb-meta{font-size:11px;color:#cbd5e1;position:relative;z-index:1}
      #padsRobots .rb-actions{display:flex;flex-wrap:wrap;gap:7px;margin:9px 0}
      #padsRobots .rb-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(122px,1fr));gap:7px}
      #padsRobots .rb-chip{background:linear-gradient(180deg,rgba(38,51,71,.88),rgba(15,23,42,.92));border:1.5px solid #475569;border-radius:10px;
        padding:7px 8px;font-size:11px;box-shadow:0 2px 0 rgba(2,6,23,.75),inset 0 1px 0 rgba(255,255,255,.12);
        transition:transform .12s ease,box-shadow .12s ease}
      #padsRobots .rb-chip:hover{transform:translateY(-1px)}
      #padsRobots .rb-chip.eq{box-shadow:0 2px 0 #14532d,0 0 0 1px #4ade80 inset,0 0 10px rgba(74,222,128,.2);background:linear-gradient(180deg,rgba(22,101,52,.55),rgba(20,83,45,.55))}
      #padsRobots .rb-chip.rb-rar-legendary{box-shadow:0 2px 0 #713f12,0 0 10px rgba(250,204,21,.22)}
      #padsRobots .rb-chip.rb-rar-mythic{box-shadow:0 2px 0 #831843,0 0 12px rgba(244,114,182,.32)}
      #padsRobots .rb-tabs{display:flex;gap:7px;margin-bottom:10px}
      #padsRobots .rb-tab{flex:1;min-height:40px;border-radius:11px;border:1.5px solid rgba(148,163,184,.3);
        background:linear-gradient(180deg,rgba(38,51,71,.85),rgba(30,41,59,.85));color:#cbd5e1;
        font:800 12px Inter,system-ui,sans-serif;cursor:pointer;
        box-shadow:0 3px 0 rgba(2,6,23,.75),inset 0 1px 0 rgba(255,255,255,.1);
        transition:transform .12s ease,box-shadow .12s ease,filter .12s ease}
      #padsRobots .rb-tab:hover{transform:translateY(-1px);filter:brightness(1.08)}
      #padsRobots .rb-tab:active{transform:translateY(2px);box-shadow:0 1px 0 rgba(2,6,23,.75)}
      #padsRobots .rb-tab.active{background:linear-gradient(180deg,#38bdf8,#0284c7);border-color:#bae6fd;color:#082f49;
        box-shadow:0 3px 0 #075985,0 6px 14px rgba(56,189,248,.32),inset 0 1px 0 rgba(255,255,255,.45)}
      #padsRobots .rb-draft{background:rgba(30,27,75,.72);border:1.5px solid rgba(168,85,247,.55);border-radius:12px;padding:10px;margin-bottom:10px}
      #padsRobots .rb-perk-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(136px,1fr));gap:8px;margin-top:8px}
      #padsRobots .rb-perk-card{background:rgba(15,23,42,.92);border:2px solid #a855f7;border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:4px}
      #padsRobots .rb-badges{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}
      #padsRobots .rb-badge{background:rgba(30,41,59,.92);border:1px solid rgba(148,163,184,.35);border-radius:999px;padding:3px 8px;font-size:11px;color:#e2e8f0}
      #padsRobots .rb-upg-card{background:rgba(30,41,59,.88);border:1.5px solid rgba(148,163,184,.28);border-radius:12px;padding:10px;margin-bottom:8px;display:flex;flex-direction:column;gap:6px;
        box-shadow:0 2px 0 rgba(2,6,23,.65),inset 0 1px 0 rgba(255,255,255,.08)}
      #padsRobots .rb-upg-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
      #padsRobots .rb-stat-bar{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-bottom:10px}
      #padsRobots .rb-stat{background:rgba(30,41,59,.75);border:1px solid rgba(148,163,184,.22);border-radius:10px;padding:7px 9px;font-size:12px}
      .bp-row{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
      .bp-pip{padding:4px 9px;border-radius:999px;font-size:11px;font-weight:800;background:rgba(15,23,42,.88);border:1px solid rgba(148,163,184,.3);color:#94a3b8;
        transition:background .2s ease,border-color .2s ease,color .2s ease,box-shadow .2s ease}
      .bp-pip.on{background:linear-gradient(180deg,rgba(22,163,74,.45),rgba(20,83,45,.75));border-color:#4ade80;color:#bbf7d0;
        box-shadow:0 0 10px rgba(74,222,128,.32),inset 0 1px 0 rgba(255,255,255,.22)}
      .bp-pip.gold.on{background:linear-gradient(180deg,rgba(217,119,6,.55),rgba(113,63,18,.82));border-color:#facc15;color:#fef08a;
        box-shadow:0 0 12px rgba(250,204,21,.4),inset 0 1px 0 rgba(254,240,138,.3)}
      #padsRobots .pd-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:6px;margin-top:6px}
      #padsRobots .pd-opt{background:rgba(15,23,42,.88);border:1.5px solid rgba(148,163,184,.3);border-radius:10px;padding:7px 8px;text-align:left;color:#f8fafc;cursor:pointer;display:flex;flex-direction:column;gap:3px;font:600 11px/1.25 Inter,system-ui,sans-serif;
        box-shadow:0 2px 0 rgba(2,6,23,.7);transition:transform .12s ease,border-color .15s ease}
      #padsRobots .pd-opt:hover:not(:disabled){transform:translateY(-1px);border-color:rgba(148,163,184,.65)}
      #padsRobots .pd-opt.on{border-color:#4ade80;background:rgba(20,83,45,.5)}
      #padsRobots .pd-opt.done{border-color:#facc15}
      #padsRobots .pd-opt:disabled{opacity:.48;cursor:default}
      #padsRobots .pd-row{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;padding:6px 8px;border-radius:8px;background:rgba(15,23,42,.8);border:1px solid rgba(148,163,184,.22);margin-top:5px}
      #padsRobots .pd-inp{flex:1;min-width:140px;min-height:34px;padding:4px 8px;border-radius:8px;border:1px solid rgba(148,163,184,.35);background:rgba(15,23,42,.92);color:#f8fafc;font:600 12px Inter,system-ui,sans-serif}
      .pf-bp{display:inline-flex;gap:3px;margin-left:6px;font-size:11px;opacity:.9}
      .pf-bp span{opacity:.25}
      .pf-bp span.on{opacity:1}
      .pf-trait{display:inline-flex;align-items:center;gap:3px;margin-left:6px;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:700;background:rgba(15,23,42,.88);border:1px solid rgba(148,163,184,.4);color:#e2e8f0;vertical-align:middle}
      @media (max-width:640px){.ph-btn{padding:0 10px;font-size:12px}#padsTip{bottom:172px}#padsNextEta{bottom:224px;font-size:11px;padding:5px 11px}}
    `;
    document.head.appendChild(s);
  }

  function ensureHotkeys() {
    if (st.hotkeysBound) return;
    st.hotkeysBound = true;
    window.addEventListener('keydown', (e) => {
      if (!(st.inPads || st.embedded)) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (ctx.typing && ctx.typing()) return;
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = (e.key || '').toLowerCase();
      if (k === 'b' && (!ctx.modalOpen || !ctx.modalOpen())) {
        e.preventDefault();
        send({ t: 'padBuyBulk', floor: st.floor });
      } else if ((k === 'z' || k === 'x' || k === 'v') && (!ctx.modalOpen || !ctx.modalOpen()) && !st.roboOpen) {
        const abMap = { z: 'overclock', x: 'appraise', v: 'bargain' };
        const abId = abMap[k];
        if (st.robots && st.robots.abilities && st.robots.abilities[abId] && st.robots.abilities[abId].unlocked) {
          e.preventDefault();
          send({ t: 'roboAbility', id: abId });
        }
      }
    });
  }

  function ensureHud() {
    if (st.hud) return;
    ensureCss();
    ensureHotkeys();
    const actBtn = el('button', { class: 'ph-btn buy', onclick: () => onTapAction() }, 'Buy');
    const tip = el('div', { id: 'padsTip', class: 'hidden' }, actBtn);
    const etaFill = el('div', { class: 'pne-fill' });
    const etaTxt = el('span', { class: 'pne-txt' });
    const nextEta = el('button', {
      id: 'padsNextEta',
      type: 'button',
      class: 'hidden',
      onclick: () => {
        if (nextEta.classList.contains('ready')) {
          send({ t: 'padBuyBulk', floor: st.floor });
          nextEta.blur();
        }
      },
    }, etaFill, etaTxt);
    const picker = el('div', { id: 'padsFloors', class: 'hidden' });
    const roboBox = el('div', { id: 'padsRobots', class: 'hidden' });
    const focusBox = el('div', { id: 'padsFocus', class: 'hidden' });   // FUN-C Floor Focus
    document.body.append(nextEta, tip, picker, roboBox, focusBox);
    st.hud = { tip, actBtn, nextEta, etaFill, etaTxt, picker, roboBox, focusBox };
  }

  function makeFloorProgressHeader() {
    const th = activeTheme();
    const bp = st.breakpoints || (PADS.floorBreakpoints ? PADS.floorBreakpoints(st.owned, st.themeId) : null);
    const total = (bp && bp.totalCount) || (th && th.pads ? th.pads.length : 1);
    const owned = (bp && bp.ownedCount != null) ? bp.ownedCount : st.owned.size;
    const pct = total > 0 ? Math.min(100, Math.round((owned / total) * 100)) : 0;
    const lineDone = !!(bp && bp.lineDone);
    const decorDone = !!(bp && bp.decorDone);
    const mastered = !!(bp && bp.mastered);
    return el('div', { class: 'pf-prog' + (mastered ? ' mastered' : '') },
      el('div', { class: 'pf-prog-top' },
        el('span', { class: 'pf-prog-lbl' }, `${th ? th.icon : '🏭'} Floor ${st.floor + 1} Progress`),
        el('span', { class: 'pf-prog-val' }, `${owned} / ${total} pads · ${pct}%`)
      ),
      el('div', { class: 'pf-prog-track' },
        el('div', { class: 'pf-prog-fill', style: `width:${pct}%` })
      ),
      el('div', { class: 'pf-prog-pips' },
        el('span', { class: 'bp-pip' + (lineDone ? ' on' : '') }, `${lineDone ? '✓ ' : ''}⚙️ Line ×1.5`),
        el('span', { class: 'bp-pip' + (decorDone ? ' on' : '') }, `${decorDone ? '✓ ' : ''}✨ Decor ×1.35`),
        el('span', { class: 'bp-pip gold' + (mastered ? ' on' : '') }, `${mastered ? '★ ' : ''}👑 Mastered ×2.0`)
      )
    );
  }

  function fmtEtaSecs(secs) {
    const s = Math.max(1, Math.ceil(secs));
    if (s < 60) return `~${s}s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `~${m}m ${s % 60}s`;
    const h = Math.floor(m / 60);
    return `~${h}h ${m % 60}m`;
  }

  function updateNextEta(modalUp) {
    if (!st.hud || !st.hud.nextEta) return;
    const pill = st.hud.nextEta;
    if (modalUp || !(st.inPads || st.embedded)) {
      pill.classList.add('hidden');
      return;
    }
    const avail = PADS.availablePads ? PADS.availablePads(st.owned, st.themeId) : [];
    if (!avail.length) {
      pill.classList.add('hidden');
      return;
    }
    let cheapest = null;
    let minCost = Infinity;
    for (let i = 0; i < avail.length; i++) {
      const p = avail[i];
      const c = PADS.padCost(p, st.floor, st.trait);
      if (c < minCost) {
        minCost = c;
        cheapest = p;
      }
    }
    if (!cheapest) {
      pill.classList.add('hidden');
      return;
    }
    const canAfford = st.cash + 1e-6 >= minCost;
    const pct = minCost > 0 ? Math.max(0, Math.min(100, (st.cash / minCost) * 100)) : 100;
    let text;
    if (canAfford) {
      text = `✨ Ready now: ${cheapest.label} ($${fmt(minCost)}) — Step on it or press B!`;
    } else {
      const rem = Math.max(0, minCost - st.cash);
      const eta = st.income > 0 ? ` · ${fmtEtaSecs(rem / st.income)}` : '';
      text = `⏱️ Next: ${cheapest.label} ($${fmt(minCost)})${eta}`;
    }
    if (st.hud.etaTxt.textContent !== text) st.hud.etaTxt.textContent = text;
    const wStr = pct.toFixed(1) + '%';
    if (st.hud.etaFill.style.width !== wStr) st.hud.etaFill.style.width = wStr;
    pill.classList.toggle('ready', canAfford);
    pill.classList.remove('hidden');
  }

  // ===== FUN-C Floor Focus card: the floor's real decision (rules: shared/pads.js FOCUS, server: padFocus) =====
  function bestFocusHint() {
    const top = st.floor === st.unlockedFloors - 1;
    return top ? 'overdrive' : 'chain';
  }
  // FUN-H: the theme's own decision, under the Focus card. "now" values come from the server (wayNow).
  function renderWay(box) {
    const W = PADS.WAYS && PADS.WAYS[st.themeId], now = st.wayNow || {};
    const built = W && activeTheme().pads.some((p) => p.group === 'opening' && st.owned.has(p.id));
    if (!W) return;
    const x = (k) => `now ×${(now[k] || 1).toFixed(2)}`;
    const sec = el('div', { class: 'fc-w' });
    box.append(sec);
    if (!built) {
      sec.append(el('div', { class: 'fc-h' }, `${activeTheme().icon} ${W.ask}`),
        el('div', { class: 'fc-n' }, `Walk onto a CHOICE pad: ${W.a.icon} ${W.a.name} or ${W.b.icon} ${W.b.name}. The first one decides.`));
      return;
    }
    const cur = st.way ? W[st.way] : null;
    if (cur && !st.wayOpen) {
      sec.append(el('div', { class: 'fc-h' }, `${cur.icon} ${cur.name}`,
        el('button', { class: 'ph-btn', style: 'min-height:32px;padding:0 8px', onclick: () => { st.wayOpen = true; renderFocus(); } }, 'Change')),
      el('div', { class: 'fc-n' }, `${cur.short} · ${x(st.way)}`));
      return;
    }
    sec.append(el('div', { class: 'fc-h' }, `${activeTheme().icon} ${W.ask}`,
      cur ? el('button', { class: 'ph-btn', style: 'min-height:32px;padding:0 8px', onclick: () => { st.wayOpen = false; renderFocus(); } }, '✕') : null));
    for (const k of ['a', 'b']) {
      sec.append(el('button', { class: 'fc-o' + (st.way === k ? ' on' : ''), title: W[k].desc, onclick: () => { st.wayOpen = false; if (st.way !== k) send({ t: 'padWay', way: k }); else renderFocus(); } },
        el('b', {}, `${W[k].icon} ${W[k].name} · ${x(k)}`), el('span', { class: 'fc-s' }, W[k].desc)));
    }
    sec.append(el('div', { class: 'fc-n' }, cur ? `Switching costs $${fmt(st.refocusCost || 0)}.` : 'First pick free. This floor runs at ×1.00 until you choose.'));
  }

  function renderFocus() {
    renderFocusCard();
    const box = st.hud && st.hud.focusBox;
    if (box && !box.classList.contains('hidden') && st.focus && !st.focusOpen) renderWay(box);
  }

  function renderFocusCard() {
    if (!st.hud || !st.hud.focusBox) return;
    const box = st.hud.focusBox;
    if (!(st.inPads || st.embedded) || !st.focusReady || !PADS.FOCUS) {
      box.classList.add('hidden');
      return;
    }
    box.innerHTML = '';
    const cur = st.focus ? PADS.FOCUS[st.focus] : null;
    const open = !cur || st.focusOpen;
    box.classList.toggle('pick', !cur);
    const fedTxt = st.focusBelow === 'chain' ? `🔗 Fed by Floor ${st.floor} (+${Math.round(PADS.FOCUS.chain.up * 100)}%)` : '';
    if (!open) {
      const live = st.focus === 'overdrive' ? ' · ON' : '';
      box.append(el('div', { class: 'fc-h' }, `${cur.icon} Focus: ${cur.name}`,
        el('button', { class: 'ph-btn', style: 'min-height:32px;padding:0 8px', onclick: () => { st.focusOpen = true; renderFocus(); } }, 'Change')));
      box.append(el('div', { class: 'fc-n' }, `${cur.short}${live} · floor ×${(st.focusMult || 1).toFixed(2)}`));
      if (fedTxt) box.append(el('div', { class: 'fc-n' }, fedTxt));
      box.classList.remove('hidden');
      return;
    }
    const hdr = cur ? `Change focus · $${fmt(st.refocusCost || 0)}` : `⚡ Floor ${st.floor + 1}: pick a focus`;
    const closeBtn = cur ? el('button', { class: 'ph-btn', style: 'min-height:32px;padding:0 8px', onclick: () => { st.focusOpen = false; renderFocus(); } }, '✕') : null;
    box.append(el('div', { class: 'fc-h' }, hdr, closeBtn));
    const best = bestFocusHint();
    for (const id of PADS.FOCUS_ORDER) {
      const F = PADS.FOCUS[id];
      const note = id === 'chain' && st.floor === st.unlockedFloors - 1 ? ' (needs a floor above)' : '';
      box.append(el('button', {
        class: 'fc-o' + (st.focus === id ? ' on' : '') + (id === best && st.focus !== id ? ' best' : ''),
        title: F.desc,
        onclick: () => { st.focusOpen = false; send({ t: 'padFocus', focus: id }); },
      }, el('b', {}, `${F.icon} ${F.name}`), el('span', { class: 'fc-s' }, F.short + note)));
    }
    box.append(el('div', { class: 'fc-n' }, cur ? `Free first pick done; changing costs $${fmt(st.refocusCost || 0)}.` : 'First pick free. Tip: Overdrive the floor you build, Supply Chain the floors below, Steady before you log off.'));
    if (fedTxt) box.append(el('div', { class: 'fc-n' }, fedTxt));
    box.classList.remove('hidden');
  }

  function toggleRobots(force) {
    st.roboOpen = typeof force === 'boolean' ? force : !st.roboOpen;
    if (st.roboOpen) {
      st.floorPickerOpen = false;
      renderFloorPicker();
      send({ t: 'roboState' });
    }
    renderRobots();
  }

  function renderRobots() {
    if (!st.hud) return;
    const RMOD = window.ROBOTS;
    const rb = st.robots;
    const boxEl = st.hud.roboBox;
    if (!st.roboOpen || !RMOD) {
      boxEl.classList.add('hidden');
      return;
    }
    boxEl.innerHTML = '';
    const closeBtn = el('button', { class: 'ph-btn', style: 'min-height:36px;padding:0 10px', onclick: () => toggleRobots(false) }, '✕');
    const curTh = activeTheme();
    const curTr = st.trait !== undefined ? st.trait : (PADS.floorTrait ? PADS.floorTrait(st.floor, st.traitSeed) : null);
    const curTitleBadge = curTr
      ? el('span', { class: 'pf-trait', style: `border-color:${curTr.color};color:${curTr.color}`, title: curTr.desc }, `${curTr.icon} ${curTr.name} (${curTr.short})`)
      : null;
    const slotsTxt = rb ? `${rb.equipped.length}/${rb.slots} robots · Prestige ${st.prestige} (×${st.prestigeMult})` : 'Loading…';
    boxEl.append(el('div', { class: 'rb-hdr' },
      el('div', {},
        el('div', {}, el('b', { style: 'font-size:15px' }, '🤖 Robot & Tower Kiosk'), curTitleBadge),
        el('div', { class: 'rb-meta' }, `${curTh.icon} Floor ${st.floor + 1} · ${curTh.name} · ${slotsTxt}`)
      ),
      closeBtn
    ));
    boxEl.append(makeFloorProgressHeader());

    // Clean 2-tab navigation inside the in-world kiosk drawer (no #padsHud top bar!)
    const draftReady = rb && ((rb.pendingDraft && rb.pendingDraft.length) || rb.draftsAvailable > 0);
    const tabRobo = el('button', {
      class: 'rb-tab' + (st.kioskTab !== 'tower' ? ' active' : ''),
      onclick: () => { st.kioskTab = 'robots'; renderRobots(); },
    }, draftReady ? '🤖 Robots & Perks 🎴' : '🤖 Robots & Perks');
    const tabTower = el('button', {
      class: 'rb-tab' + (st.kioskTab === 'tower' ? ' active' : ''),
      onclick: () => { st.kioskTab = 'tower'; renderRobots(); },
    }, st.canPrestige ? '🏛️ Tower & Prestige ★' : '🏛️ Tower & Prestige');
    boxEl.append(el('div', { class: 'rb-tabs' }, tabRobo, tabTower));

    // B18: Crisp Bulk Buy bar available from either tab
    const availNow = PADS.availablePads(st.owned, st.themeId);
    const affCount = availNow.filter((p) => st.cash + 1e-6 >= PADS.padCost(p, st.floor, st.trait)).length;
    const bulkBtn = el('button', {
      class: 'ph-btn buy',
      style: 'width:100%;margin-bottom:10px;min-height:40px',
      disabled: affCount === 0,
      onclick: () => send({ t: 'padBuyBulk', floor: st.floor }),
    }, affCount > 0 ? `⚡ Buy All Affordable (${affCount} ready) [B]` : '⚡ Buy All Affordable (B)');
    boxEl.append(bulkBtn);

    if (st.kioskTab === 'tower') {
      // ---- TAB 2: Tower Upgrades, Breakpoints (B2), Trophy Case (B21), Prestige (+50 Floors), Auto-Build & Skip ----
      const statBar = el('div', { class: 'rb-stat-bar' },
        el('div', { class: 'rb-stat' }, el('div', { class: 'rb-meta' }, 'Floors Unlocked'), el('b', {}, `${st.unlockedFloors} / ${st.maxFloors}`)),
        el('div', { class: 'rb-stat' }, el('div', { class: 'rb-meta' }, 'Prestige Bonus'), el('b', { style: 'color:#fde047' }, `P${st.prestige} · ×${st.prestigeMult}`)),
        el('div', { class: 'rb-stat' }, el('div', { class: 'rb-meta' }, 'Cash'), el('b', { style: 'color:#4ade80' }, `$${fmt(st.cash)}`)),
        el('div', { class: 'rb-stat' }, el('div', { class: 'rb-meta' }, 'Total Income'), el('b', { style: 'color:#38bdf8' }, `+$${fmt(st.income)}/s`))
      );
      boxEl.append(statBar);

      // B2 + B3: Current Floor Title, Trait & Upgrade Breakpoints card
      const bp = st.breakpoints || PADS.floorBreakpoints(st.owned, st.themeId);
      const flTraitBadge = curTr
        ? el('span', { class: 'pf-trait', style: `border-color:${curTr.color};color:${curTr.color}`, title: curTr.desc }, `${curTr.icon} ${curTr.name} · ${curTr.short}`)
        : null;
      boxEl.append(el('div', { class: 'rb-upg-card', style: 'border-color:rgba(74,222,128,.4)' },
        el('div', { class: 'rb-upg-row' },
          el('div', { class: 'rb-name', style: 'font-size:13px;color:#86efac' }, `🎯 Floor ${st.floor + 1} · ${curTh.name} (×${bp.mult})`, flTraitBadge),
          el('span', { class: 'rb-meta' }, bp.nextHint)
        ),
        el('div', { class: 'bp-row' },
          el('span', { class: 'bp-pip' + (bp.lineDone ? ' on' : '') }, `${bp.lineDone ? '✓' : '○'} ⚙️ Full Line ×1.5 (${bp.lineCount}/${bp.lineTotal})`),
          el('span', { class: 'bp-pip' + (bp.decorDone ? ' on' : '') }, `${bp.decorDone ? '✓' : '○'} 🎨 All Decor ×1.35 (${bp.decorCount}/${bp.decorTotal})`),
          el('span', { class: 'bp-pip gold' + (bp.mastered ? ' on' : '') }, `${bp.mastered ? '★' : '○'} 👑 Mastered ×2.0 (${bp.ownedCount}/${bp.totalCount})`)
        )
      ));

      // B5: Theme Pair Synergies card
      const syn = st.synergies || { pairs: [], mult: 1, completedThemes: [] };
      const activePairIds = new Set((syn.pairs || []).map((p) => p.id));
      const synPairs = Array.isArray(PADS.SYNERGY_PAIRS) ? PADS.SYNERGY_PAIRS : [];
      if (synPairs.length) {
        boxEl.append(el('div', { class: 'rb-upg-card', style: 'border-color:rgba(192,132,252,.42)' },
          el('div', { class: 'rb-upg-row' },
            el('div', { class: 'rb-name', style: 'font-size:13px;color:#d8b4fe' }, `🔗 Theme Synergies (${activePairIds.size}/${synPairs.length} · ×${syn.mult || 1})`),
            el('span', { class: 'rb-meta' }, 'Complete both themes in a pair for +15% tower output')
          ),
          el('div', { class: 'bp-row' },
            ...synPairs.map((pair) => {
              const on = activePairIds.has(pair.id);
              const t0 = PADS.THEMES[pair.themes[0]];
              const t1 = PADS.THEMES[pair.themes[1]];
              const pairTip = `${t0 ? t0.name : pair.themes[0]} + ${t1 ? t1.name : pair.themes[1]} (+${Math.round(pair.bonus * 100)}% tower output)`;
              return el('span', {
                class: 'bp-pip' + (on ? ' gold on' : ''),
                style: on ? `border-color:${pair.color};color:${pair.color}` : '',
                title: pairTip,
              }, `${on ? '✓' : '○'} ${pair.icon} ${pair.name} (${t0 ? t0.icon : ''}+${t1 ? t1.icon : ''}) +${Math.round(pair.bonus * 100)}%`);
            })
          )
        ));
      }

      // B21 Part 2: Lobby Trophy Case card
      const tr = st.trophy;
      const trIcons = tr && Array.isArray(tr.mutations)
        ? tr.mutations.map((id) => (PADS.MUTATION_BY_ID[id] ? PADS.MUTATION_BY_ID[id].icon : '')).join('')
        : '';
      const trTh = tr && PADS.THEMES[tr.themeId] ? PADS.THEMES[tr.themeId].name : '';
      const trReplayBtn = el('button', {
        class: 'ph-btn elev',
        style: 'min-height:36px;font-size:12px',
        disabled: !tr,
        onclick: () => triggerTrophyReplay(),
      }, '🏆 Replay');
      const trPinBtn = el('button', {
        class: 'ph-btn',
        style: 'min-height:36px;font-size:12px',
        disabled: !tr,
        onclick: () => send({ t: 'padPinTrophy' }),
      }, tr && tr.pinned ? '📌 Pinned' : '📌 Pin');
      boxEl.append(el('div', { class: 'rb-upg-card', style: 'border-color:rgba(250,204,21,.45)' },
        el('div', { class: 'rb-upg-row' },
          el('div', {},
            el('div', { class: 'rb-name', style: 'font-size:13px;color:#fde047' }, '🏆 Lobby Trophy Case'),
            el('div', { class: 'rb-meta' }, tr
              ? `${trIcons} ×${tr.mult} · $${fmt(Math.round(tr.value))} · Floor ${tr.floor + 1} (${trTh})${tr.pinned ? ' · Pinned' : ''}`
              : 'Ship a mutated ore (❄️🔥🌈) to display your personal best in the Floor 1 Lobby!')
          ),
          el('div', { style: 'display:flex;gap:6px' }, trPinBtn, trReplayBtn)
        )
      ));

      // 1. Prestige (+50 Floors) + Optional Challenge Run launch
      const nextPMult = PADS.prestigeMult(st.prestige + 1);
      const nextMaxF = st.maxFloors + PADS.PRESTIGE_FLOORS;
      const skipNote = st.skipFloors > 0
        ? `Starts next run at Floor ${1 + st.skipFloors} (Floors 1–${st.skipFloors} auto-completed!).`
        : 'Keeps Robots, Perk Cards, Auto-Build & Starting-Floor Skip.';
      const chList = (Array.isArray(st.challengeCatalog) && st.challengeCatalog.length)
        ? st.challengeCatalog
        : ((window.CHALLENGES && window.CHALLENGES.LIST) || []);
      const armedCh = st.selectedChallengeId ? chList.find((c) => c.id === st.selectedChallengeId) : null;
      const pBtn = el('button', {
        class: 'ph-btn elev',
        disabled: !st.canPrestige,
        onclick: () => {
          const payload = { t: 'padPrestige' };
          if (st.selectedChallengeId) payload.challengeId = st.selectedChallengeId;
          send(payload);
        },
      }, st.canPrestige
        ? (armedCh ? `🌟 Prestige · ${armedCh.icon} ${armedCh.name}` : `🌟 Prestige Now (→ ×${nextPMult})`)
        : `Complete ${PADS.PRESTIGE_MIN_FLOORS} Floors to Prestige`);
      boxEl.append(el('div', { class: 'rb-upg-card', style: 'border-color:rgba(250,204,21,.45)' },
        el('div', { class: 'rb-upg-row' },
          el('div', {},
            el('div', { class: 'rb-name', style: 'font-size:13px;color:#fde047' }, `🌟 Prestige (+${PADS.PRESTIGE_FLOORS} Max Floors)`),
            el('div', { class: 'rb-meta' }, `Raises cap to ${nextMaxF} floors & ×${nextPMult} permanent income. ${skipNote}`)
          ),
          pBtn
        )
      ));

      // B6: Prestige Unlocks (P1, P2, P3, P5, P8)
      const unlocks = st.prestigeUnlocks || (PADS.prestigeUnlocks ? PADS.prestigeUnlocks(st.prestige) : {});
      const milestones = [
        { p: 1, on: !!unlocks.archetypes, label: 'P1 · Archetypes, Challenges, +1 Bot Slot' },
        { p: 2, on: !!unlocks.blueprints, label: 'P2 · Floor Blueprints & Keeper #1' },
        { p: 3, on: !!unlocks.robotAbilities, label: 'P3 · Robot Abilities & Auto-Merge' },
        { p: 5, on: !!unlocks.extraHotTheme, label: 'P5 · 3rd Hot Theme, Keeper #2, T2 Challenges' },
        { p: 8, on: !!unlocks.skyline, label: 'P8 · Skyline Ascension & Skip Cap 15' },
      ];
      boxEl.append(el('div', { class: 'rb-upg-card', style: 'border-color:rgba(250,204,21,.3)' },
        el('div', { class: 'rb-name', style: 'font-size:13px;color:#fde047' }, '🏅 Prestige Unlocks'),
        el('div', { class: 'bp-row' },
          ...milestones.map((ms) => el('span', { class: 'bp-pip' + (ms.on ? ' gold on' : '') }, `${ms.on ? '✓' : '🔒'} ${ms.label}`))
        )
      ));

      // B17/T35: Run Archetype Selector (P1+)
      const archList = PADS.ARCHETYPES ? Object.values(PADS.ARCHETYPES) : [];
      if (archList.length) {
        const archUnlocked = !!unlocks.archetypes;
        const curArch = st.archetype || null;
        boxEl.append(el('div', { class: 'rb-upg-card', style: 'border-color:rgba(56,189,248,.4)' },
          el('div', { class: 'rb-upg-row' },
            el('div', { class: 'rb-name', style: 'font-size:13px;color:#7dd3fc' }, '🏛️ Run Specialization Archetype'),
            el('span', { class: 'rb-meta' }, archUnlocked ? (curArch && PADS.ARCHETYPES[curArch] ? `Active: ${PADS.ARCHETYPES[curArch].icon} ${PADS.ARCHETYPES[curArch].name}` : 'Pick 1 specialization') : '🔒 Unlocks at Prestige 1')
          ),
          el('div', { class: 'pd-grid' },
            ...archList.map((a) => el('button', {
              class: 'pd-opt' + (curArch === a.id ? ' on' : ''),
              disabled: !archUnlocked,
              onclick: () => send({ t: 'padSetArchetype', id: curArch === a.id ? null : a.id }),
            },
              el('b', { style: `color:${a.color}` }, `${a.icon} ${a.name}${curArch === a.id ? ' ✓' : ''}`),
              el('span', { class: 'rb-meta' }, a.desc)
            ))
          )
        ));
      }

      // B7/T36: Opt-In Prestige Challenge Runs (P1+)
      if (chList.length) {
        const chUnlocked = !!unlocks.challenges;
        const ch = st.challenge || { active: null, completed: [] };
        const completedSet = new Set(Array.isArray(ch.completed) ? ch.completed : []);
        const activeDef = ch.active ? chList.find((c) => c.id === ch.active) : null;
        const chNodes = [];
        if (activeDef) {
          chNodes.push(el('div', { class: 'pd-row', style: 'border-color:#f59e0b;background:rgba(120,53,15,.35)' },
            el('div', {},
              el('b', { style: 'color:#fde047' }, `🔥 Active: ${activeDef.icon} ${activeDef.name} (Floor ${st.unlockedFloors}/${activeDef.goalFloor})`),
              el('div', { class: 'rb-meta' }, `${activeDef.mutator} · Reward: ${activeDef.rewardText}`)
            ),
            el('button', {
              class: 'ph-btn',
              style: 'min-height:32px;font-size:11px;border-color:#f87171;color:#fca5a5',
              onclick: () => send({ t: 'padAbandonChallenge' }),
            }, '🏳️ Abandon')
          ));
        }
        chNodes.push(el('div', { class: 'pd-grid' },
          ...chList.map((c) => {
            const done = completedSet.has(c.id);
            const selected = st.selectedChallengeId === c.id;
            return el('button', {
              class: 'pd-opt' + (selected ? ' on' : '') + (done ? ' done' : ''),
              disabled: !chUnlocked,
              onclick: () => {
                st.selectedChallengeId = selected ? '' : c.id;
                renderRobots();
              },
            },
              el('b', {}, `${c.icon} ${c.name} (F${c.goalFloor})${done ? ' ★' : ''}${selected ? ' ✓' : ''}`),
              el('span', { class: 'rb-meta' }, c.mutator),
              el('span', { style: 'font-size:10px;color:#86efac' }, `Reward: ${c.rewardText}`)
            );
          })
        ));
        boxEl.append(el('div', { class: 'rb-upg-card', style: 'border-color:rgba(249,115,22,.4)' },
          el('div', { class: 'rb-upg-row' },
            el('div', { class: 'rb-name', style: 'font-size:13px;color:#fdba74' }, `⚔️ Prestige Challenge Runs (${completedSet.size}/${chList.length})`),
            el('span', { class: 'rb-meta' }, chUnlocked ? (armedCh ? `Armed for next Prestige: ${armedCh.name}` : 'Select one to arm for next Prestige') : '🔒 Unlocks at Prestige 1')
          ),
          ...chNodes
        ));
      }

      // B8/T27: Floor Blueprints (P2+)
      const bpUnlocked = !!unlocks.blueprints;
      const bps = Array.isArray(st.blueprints) ? st.blueprints : [];
      const bpImportInput = el('input', {
        class: 'pd-inp',
        type: 'text',
        placeholder: 'Paste CTBP1:... share code',
        value: st.bpImportText || '',
        disabled: !bpUnlocked,
        oninput: (e) => { st.bpImportText = e.target.value; },
      });
      const bpCardChildren = [
        el('div', { class: 'rb-upg-row' },
          el('div', { class: 'rb-name', style: 'font-size:13px;color:#a5f3fc' }, `📐 Floor Blueprints (${bps.length}/${PADS.BLUEPRINT_MAX || 12})`),
          el('span', { class: 'rb-meta' }, bpUnlocked ? 'Save build order, apply in 1 click, or share CTBP1 codes' : '🔒 Unlocks at Prestige 2')
        ),
        el('div', { class: 'rb-upg-row' },
          el('button', {
            class: 'ph-btn buy',
            style: 'min-height:34px;font-size:12px',
            disabled: !bpUnlocked || st.owned.size === 0,
            onclick: () => send({ t: 'padBpSave', floor: st.floor }),
          }, `💾 Save Floor ${st.floor + 1}`),
          bpImportInput,
          el('button', {
            class: 'ph-btn robo',
            style: 'min-height:34px;font-size:12px',
            disabled: !bpUnlocked,
            onclick: () => {
              const code = (st.bpImportText || '').trim();
              if (!code) return toast('Paste a CTBP1:... code first.', 'info');
              send({ t: 'padBpImport', code });
              st.bpImportText = '';
            },
          }, '📥 Import')
        ),
      ];
      for (const b of bps) {
        const bTh = PADS.THEMES[b.theme];
        const sameTheme = b.theme === st.themeId;
        bpCardChildren.push(el('div', { class: 'pd-row' },
          el('div', {},
            el('b', {}, `${bTh ? bTh.icon : '📐'} ${b.name}`),
            el('div', { class: 'rb-meta' }, `${bTh ? bTh.name : b.theme} · ${b.order.length} pads`)
          ),
          el('div', { style: 'display:flex;gap:5px' },
            el('button', {
              class: 'ph-btn buy',
              style: 'min-height:30px;padding:0 8px;font-size:11px',
              disabled: !bpUnlocked || !sameTheme,
              title: sameTheme ? 'Apply to current floor' : `Switch to a ${bTh ? bTh.name : b.theme} floor`,
              onclick: () => send({ t: 'padBpApply', id: b.id, floor: st.floor }),
            }, '▶ Apply'),
            el('button', {
              class: 'ph-btn',
              style: 'min-height:30px;padding:0 8px;font-size:11px',
              onclick: () => {
                const code = b.code || (PADS.encodeBlueprint ? PADS.encodeBlueprint(b) : '');
                if (code && navigator.clipboard && navigator.clipboard.writeText) {
                  navigator.clipboard.writeText(code).then(() => toast('📋 Blueprint code copied!', 'good')).catch(() => toast(code, 'info'));
                } else if (code) {
                  toast(code, 'info');
                }
              },
            }, '📋 Copy'),
            el('button', {
              class: 'ph-btn',
              style: 'min-height:30px;padding:0 8px;font-size:11px;color:#fca5a5',
              onclick: () => send({ t: 'padBpDelete', id: b.id }),
            }, '✕')
          )
        ));
      }
      boxEl.append(el('div', { class: 'rb-upg-card', style: 'border-color:rgba(34,211,238,.4)' }, ...bpCardChildren));

      // 2. Auto-Build
      const canAuto = st.cash + 1e-6 >= PADS.AUTOBUILD_COST;
      const autoBtn = st.autoBuild
        ? el('button', {
            class: st.autoBuildOn ? 'ph-btn buy' : 'ph-btn',
            onclick: () => send({ t: 'padToggleAutoBuild' }),
          }, st.autoBuildOn ? '⚡ Auto-Build: ON' : '⚡ Auto-Build: OFF')
        : el('button', {
            class: 'ph-btn buy',
            disabled: !canAuto,
            onclick: () => send({ t: 'padBuyAutoBuild' }),
          }, `Buy Auto-Build · $${fmt(PADS.AUTOBUILD_COST)}`);
      boxEl.append(el('div', { class: 'rb-upg-card', style: 'border-color:rgba(56,189,248,.45)' },
        el('div', { class: 'rb-upg-row' },
          el('div', {},
            el('div', { class: 'rb-name', style: 'font-size:13px;color:#38bdf8' }, '⚡ Auto-Build'),
            el('div', { class: 'rb-meta' }, st.autoBuild
              ? 'Owned (survives Prestige) · Cascades remembered pads automatically.'
              : 'One-time upgrade that survives Prestige & cascades remembered pads.')
          ),
          autoBtn
        )
      ));

      // 3. Starting-Floor Skip (R51)
      const skipCost = st.nextSkipCost;
      const canSkip = skipCost != null && st.cash + 1e-6 >= skipCost;
      const skipBtn = skipCost != null
        ? el('button', {
            class: 'ph-btn buy',
            disabled: !canSkip,
            onclick: () => send({ t: 'padBuyFloorSkip' }),
          }, `⏩ Buy Skip Lv.${st.skipFloors + 1} · $${fmt(skipCost)}`)
        : el('button', { class: 'ph-btn', disabled: true }, `✓ MAX (Lv.${st.maxSkipFloors})`);
      boxEl.append(el('div', { class: 'rb-upg-card', style: 'border-color:rgba(168,85,247,.45)' },
        el('div', { class: 'rb-upg-row' },
          el('div', {},
            el('div', { class: 'rb-name', style: 'font-size:13px;color:#c084fc' }, `⏩ Starting-Floor Skip (Lv.${st.skipFloors}/${st.maxSkipFloors})`),
            el('div', { class: 'rb-meta' }, st.skipFloors > 0
              ? `Future prestiges start on Floor ${1 + st.skipFloors} with Floors 1–${st.skipFloors} auto-completed!`
              : 'Start future prestiges at higher floors with earlier floors auto-completed!')
          ),
          skipBtn
        )
      ));

      boxEl.classList.remove('hidden');
      return;
    }

    if (!rb) { boxEl.classList.remove('hidden'); return; }

    // ---- TAB 1: Milestone Team Perk Card Drafts (R49) + Live Conveyor + Robot Squad ----
    const draftBox = el('div', { class: 'rb-draft' });
    const pending = Array.isArray(rb.pendingDraft) && rb.pendingDraft.length ? rb.pendingDraft : null;
    if (pending) {
      draftBox.append(
        el('div', { class: 'rb-name', style: 'font-size:13px;color:#e9d5ff' }, '🎴 Team Perk Card Draft — Pick 1 of 3 (Stacks & Survives Prestige!)'),
        el('div', { class: 'rb-meta' }, 'Choose a permanent team-wide perk card:')
      );
      const pGrid = el('div', { class: 'rb-perk-grid' });
      for (const cid of pending) {
        const cdef = RMOD.perkById && RMOD.perkById(cid);
        if (!cdef) continue;
        const pickB = el('button', {
          class: 'ph-btn buy',
          style: 'min-height:36px;margin-top:auto;font-size:12px',
          onclick: () => send({ t: 'roboPickCard', cardId: cdef.id }),
        }, 'Pick Card');
        pGrid.append(el('div', { class: 'rb-perk-card', style: `border-color:${cdef.color}` },
          el('div', { class: 'rb-name', style: `color:${cdef.color}` }, `${cdef.icon} ${cdef.name}`),
          el('div', { class: 'rb-meta' }, cdef.desc),
          pickB
        ));
      }
      draftBox.append(pGrid);
    } else if (rb.draftsAvailable > 0) {
      draftBox.append(el('div', { class: 'rb-upg-row' },
        el('div', {},
          el('div', { class: 'rb-name', style: 'font-size:13px;color:#e9d5ff' }, `🎴 Milestone Team Perk Draft Ready (${rb.draftsAvailable})`),
          el('div', { class: 'rb-meta' }, 'Pick 1 of 3 permanent stacking perk cards!')
        ),
        el('button', {
          class: 'ph-btn elev',
          onclick: () => send({ t: 'roboDraft' }),
        }, '🎴 Open Draft')
      ));
    } else {
      draftBox.append(el('div', { class: 'rb-meta' },
        `🎴 Team Perk Drafts: earned every ${RMOD.DRAFT_EVERY_FLOORS || 3} floors · Next draft at Floor ${rb.nextDraftFloor || 3}`
      ));
    }
    const counts = (rb.cardTotals && rb.cardTotals.counts) || {};
    const ownedCardIds = Object.keys(counts);
    if (ownedCardIds.length) {
      const badges = el('div', { class: 'rb-badges' });
      for (const cid of ownedCardIds) {
        const cdef = RMOD.perkById && RMOD.perkById(cid);
        if (!cdef) continue;
        badges.append(el('span', { class: 'rb-badge', style: `border-color:${cdef.color}` },
          `${cdef.icon} ${cdef.name} ×${counts[cid]}`
        ));
      }
      draftBox.append(badges);
    }
    boxEl.append(draftBox);

    // Live Lobby Robot Conveyor
    boxEl.append(el('div', { class: 'rb-sec' }, '🏭 Live Lobby Robot Conveyor'));
    const conv = el('div', { class: 'rb-conv' });
    for (const o of rb.conveyor || []) {
      const def = RMOD.BY_ID[o.id];
      if (!def) continue;
      const rar = RMOD.RARITIES[o.rarity] || RMOD.RARITIES.common;
      const can = st.cash + 1e-6 >= o.cost;
      const pwrPct = Math.round((typeof o.power === 'number' ? o.power : def.basePower) * 100);
      const scopeName = def.theme === 'all' ? 'All Floors' : ((PADS.THEMES[def.theme] && PADS.THEMES[def.theme].name) || def.theme);
      const boostTxt = `+${pwrPct}% ${scopeName}`;
      const priceLabel = (o.baseCost && o.cost < o.baseCost) ? `$${fmt(o.cost)} (↓)` : `$${fmt(o.cost)}`;
      const buyB = el('button', {
        class: 'ph-btn buy',
        style: 'min-height:38px;margin-top:auto;font-size:12px',
        disabled: !can,
        onclick: () => send({ t: 'roboBuy', cid: o.cid }),
      }, priceLabel);
      const rarKey = String(o.rarity || 'common').toLowerCase();
      conv.append(el('div', { class: `rb-card rb-rar-${rarKey}`, style: `border-color:${rar.color}` },
        el('div', { class: 'rb-name', style: `color:${rar.color}` }, `${def.icon || rar.icon} ${def.name}`),
        el('div', { class: 'rb-meta' }, `${rar.name} · ${boostTxt}`),
        buyB
      ));
    }
    boxEl.append(conv);

    // 🧭 FUN-I: Expeditions for spare robots (public/expeditions.js)
    const away = new Set(rb.away || []);
    if (ctx.openModal) boxEl.append(el('div', { class: 'rb-upg-card', style: 'border-color:rgba(56,189,248,.45)' }, el('div', { class: 'rb-upg-row' },
      el('div', {}, el('div', { class: 'rb-name', style: 'font-size:13px;color:#7dd3fc' }, '🧭 Robot Expeditions'), el('div', { class: 'rb-meta' }, ctx.expLabel ? ctx.expLabel() : '')),
      el('button', { class: 'ph-btn' + (S.me && S.me.exp && S.me.exp.ready ? ' buy' : ''), onclick: () => { toggleRobots(false); ctx.openModal('exped'); } }, S.me && S.me.exp && S.me.exp.ready ? '🎁 Claim' : 'Open'))));

    // Action row: Equip Best, Merge All, Unlock Slot
    const merges = RMOD.findMergeable((rb.inv || []).filter((r) => !away.has(r.uid)));
    const mergeBtn = el('button', {
      class: 'ph-btn elev',
      disabled: merges.length === 0,
      onclick: () => send({ t: 'roboMerge', all: true }),
    }, merges.length ? `🔀 Merge All (${merges.length})` : '🔀 Merge (need 3× same)');
    const eqBtn = el('button', {
      class: 'ph-btn buy',
      disabled: !(rb.inv && rb.inv.length),
      onclick: () => send({ t: 'roboEquipBest' }),
    }, '⚡ Equip Best');
    const acts = el('div', { class: 'rb-actions' }, eqBtn, mergeBtn);
    if (rb.nextSlotCost) {
      const canSlot = st.cash + 1e-6 >= rb.nextSlotCost;
      acts.append(el('button', {
        class: 'ph-btn',
        disabled: !canSlot,
        onclick: () => send({ t: 'roboUnlockSlot' }),
      }, `+ Slot ${rb.slots + 1} ($${fmt(rb.nextSlotCost)})`));
    }
    boxEl.append(acts);

    // Team & Inventory grid
    boxEl.append(el('div', { class: 'rb-sec' }, `Your Robots (${(rb.inv || []).length})`));
    const grid = el('div', { class: 'rb-grid' });
    const eqSet = new Set(rb.equipped || []);
    const sorted = [...(rb.inv || [])].sort((a, b) => (eqSet.has(b.uid) - eqSet.has(a.uid)) || (RMOD.powerOf(b) - RMOD.powerOf(a)));
    if (!sorted.length) {
      grid.append(el('div', { class: 'rb-meta' }, 'Buy a robot from the conveyor above to boost your floors!'));
    } else {
      for (const inst of sorted) {
        const def = RMOD.BY_ID[inst.id];
        if (!def) continue;
        const rar = RMOD.RARITIES[def.rarity] || RMOD.RARITIES.common;
        const pct = Math.round(RMOD.powerOf(inst) * 100);
        const stars = '★'.repeat(inst.tier || 1);
        const scopeLabel = def.theme === 'all' ? 'All Floors' : ((PADS.THEMES[def.theme] && PADS.THEMES[def.theme].name) || def.theme);
        const rarKey = String(def.rarity || 'common').toLowerCase();
        grid.append(el('div', { class: `rb-chip rb-rar-${rarKey}` + (eqSet.has(inst.uid) ? ' eq' : ''), style: `border-color:${rar.color}${away.has(inst.uid) ? ';opacity:.55' : ''}` },
          el('div', { class: 'rb-name', style: `color:${rar.color}` }, `${def.icon || ''} ${def.name} ${stars}`),
          el('div', { class: 'rb-meta' }, `${eqSet.has(inst.uid) ? '✓ Equipped · ' : away.has(inst.uid) ? '🧭 Away on an Expedition · ' : ''}+${pct}% ${scopeLabel}`)
        ));
      }
    }
    boxEl.append(grid);
    boxEl.classList.remove('hidden');
  }

  function toggleFloorPicker(force) {
    st.floorPickerOpen = typeof force === 'boolean' ? force : !st.floorPickerOpen;
    renderFloorPicker();
  }

  function renderFloorPicker() {
    if (!st.hud) return;
    const boxEl = st.hud.picker;
    if (!(st.inPads || st.embedded) || !st.floorPickerOpen || st.unlockedFloors <= 1) {
      boxEl.classList.add('hidden');
      return;
    }
    boxEl.innerHTML = '';
    const closeBtn = el('button', { class: 'ph-btn', style: 'min-height:32px;padding:0 10px', onclick: () => toggleFloorPicker(false) }, '✕');
    boxEl.append(el('div', { class: 'pf-hdr' }, `🛗 Elevator (${st.unlockedFloors} unlocked)`, closeBtn));
    boxEl.append(makeFloorProgressHeader());

    const list = st.floorSummaries.length
      ? st.floorSummaries
      : Array.from({ length: st.unlockedFloors }, (_, fi) => {
          const meta = PADS.floorMeta(fi);
          const th = PADS.THEMES[meta.themeId];
          return { floor: fi, icon: th.icon, name: th.name, tier: meta.tier, ownedCount: 0, padCount: th.pads.length, complete: false, income: 0 };
        });

    for (const f of list) {
      const isCur = f.floor === st.floor;
      const tierTag = f.tier > 1 ? ` · T${f.tier}` : '';
      const star = f.complete ? ' ★' : '';
      const bp = f.breakpoints || null;
      const bpPips = bp ? el('span', { class: 'pf-bp', title: bp.nextHint },
        el('span', { class: bp.lineDone ? 'on' : '' }, '⚙️'),
        el('span', { class: bp.decorDone ? 'on' : '' }, '🎨'),
        el('span', { class: bp.mastered ? 'on' : '' }, '👑')
      ) : null;
      const tr = f.trait !== undefined ? f.trait : (PADS.floorTrait ? PADS.floorTrait(f.floor, st.traitSeed) : null);
      const trBadge = tr
        ? el('span', { class: 'pf-trait', style: `border-color:${tr.color};color:${tr.color}`, title: tr.desc }, `${tr.icon} ${tr.short}`)
        : null;
      const row = el('button', {
        class: 'pf-row' + (isCur ? ' active' : ''),
        onclick: () => {
          st.floorPickerOpen = false;
          renderFloorPicker();
          if (f.floor !== st.floor) send({ t: 'padGotoFloor', floor: f.floor });
        },
      },
        el('div', {},
          `${f.icon} Floor ${f.floor + 1} · ${f.name}${tierTag}${star}`,
          bpPips,
          trBadge,
          el('span', { class: 'pf-sub' }, `${f.ownedCount}/${f.padCount} pads · +$${fmt(f.income)}/s${tr ? ` · ${tr.icon} ${tr.name}` : ''}${f.focus && PADS.FOCUS ? ` · ${PADS.FOCUS[f.focus].icon} ${PADS.FOCUS[f.focus].name}` : (f.focusReady ? ' · ⚡ no focus yet' : '')}${f.way && PADS.WAYS ? ` · ${PADS.WAYS[f.themeId][f.way].icon} ${PADS.WAYS[f.themeId][f.way].name}` : ''}`)
        ),
        el('span', { style: 'font-weight:800;color:' + (isCur ? '#4ade80' : '#fbbf24') }, isCur ? 'HERE' : 'RIDE →')
      );
      boxEl.append(row);
    }
    boxEl.classList.remove('hidden');
  }

  function onTapAction() {
    if (st.nearTrophy) {
      triggerTrophyReplay();
      return;
    }
    if (st.nearKiosk) {
      toggleRobots(true);
      return;
    }
    if (st.nearElev) {
      if (st.complete && st.floor + 1 < st.unlockedFloors) {
        send({ t: 'padGotoFloor', floor: st.floor + 1 });
        return;
      }
      if (st.unlockedFloors > 1) {
        toggleFloorPicker(true);
        return;
      }
      if (st.complete) {
        toast('🌟 Floor Complete! Heading back to the tower world.', 'good');
        send({ t: 'padLeave' });
        return;
      }
    }
    if (st.nearPad) {
      const pad = st.nearPad;
      const cost = PADS.padCost(pad, st.floor, st.trait);
      if (st.cash + 1e-6 >= cost) attemptBuy(pad.id);
      else toast(`Need $${fmt(cost)} for ${pad.label}`, 'err');
    }
  }

  function activeExtraMult() {
    const pMult = PADS.prestigeMult(st.prestige || 0);
    const rMult = (st.robots && st.robots.mults && st.robots.mults[st.themeId]) || 1;
    return rMult * pMult;
  }

  // ---- Floating crisp high-DPI studio sprite label for pads ----
  function makePadLabel(pad, cost, affordable, deltaTxt, perkTxt) {
    const c = document.createElement('canvas');
    c.width = 440; c.height = 176;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 176);
    if (affordable) {
      grad.addColorStop(0, 'rgba(6, 78, 59, 0.94)');
      grad.addColorStop(1, 'rgba(15, 23, 42, 0.95)');
    } else {
      grad.addColorStop(0, 'rgba(69, 26, 3, 0.92)');
      grad.addColorStop(1, 'rgba(15, 23, 42, 0.94)');
    }
    const bd = affordable ? '#4ade80' : '#f59e0b';
    g.fillStyle = grad;
    g.strokeStyle = bd;
    g.lineWidth = 4;
    roundRect(g, 8, 8, 424, 160, 20);
    g.fill(); g.stroke();

    // Subtle top accent bar
    g.fillStyle = pad.kind === 'setpiece' ? '#facc15' : pad.kind === 'decor' ? '#38bdf8' : bd;
    roundRect(g, 28, 12, 384, 5, 3);
    g.fill();

    const tag = pad.group === 'opening' ? 'CHOICE · ' : pad.kind === 'setpiece' ? '★ FINAL · ' : '';
    g.textAlign = 'center';
    g.fillStyle = '#f8fafc';
    g.font = '700 24px Inter, system-ui, sans-serif';
    const wk = PADS.wayOfPad && !st.way && PADS.wayOfPad(pad, st.themeId);
    g.fillText((tag + (wk ? PADS.WAYS[st.themeId][wk].name : pad.label)).slice(0, 28), 220, 48);

    g.fillStyle = affordable ? '#86efac' : '#fde68a';
    g.font = '800 36px Inter, system-ui, sans-serif';
    g.fillText('$' + fmt(cost), 220, 92);

    g.fillStyle = '#e2e8f0';
    g.font = '700 20px Inter, system-ui, sans-serif';
    g.fillText(deltaTxt.slice(0, 36), 220, 125);

    if (perkTxt) {
      g.fillStyle = pad.kind === 'decor' ? '#7dd3fc' : pad.kind === 'setpiece' ? '#fde047' : '#a7f3d0';
      g.font = '600 17px Inter, system-ui, sans-serif';
      g.fillText(perkTxt.slice(0, 40), 220, 152);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(2.55, 1.02, 1);
    return sp;
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }

  function describePadPerk(pad) {
    const e = pad.effect || {};
    const wk = PADS.wayOfPad && !st.way && PADS.wayOfPad(pad, st.themeId);   // FUN-H: say what this CHOICE pad decides
    if (wk) { const w = PADS.WAYS[st.themeId][wk]; return `${w.icon} ${w.short}`; }
    if (pad.kind === 'decor') {
      const parts = [];
      if (e.decorMult) parts.push(`+${Math.round(e.decorMult * 100)}% Floor Value`);
      if (e.speedMult) parts.push(`+${Math.round(e.speedMult * 100)}% Belt Speed`);
      if (e.robotSynergy) parts.push(`+${Math.round(e.robotSynergy * 100)}% Robot Synergy`);
      if (parts.length === 1) parts.push('Wakes up room');
      return parts.join(' · ');
    }
    if (pad.kind === 'setpiece') return '×2 Floor Output · Unlocks Next Floor ★';
    if (e.valueMult) return `×${e.valueMult} Item Value`;
    if (e.rate && pad.kind === 'belt') return `+${e.rate}/s Turbo Belt Drive`;
    if (e.rate) return `+${e.rate}/s Production Stream`;
    return '';
  }

  function describePadGain(pad) {
    const th = activeTheme();
    const em = activeExtraMult();
    if (pad === th.pads[0]) return 'Starts production stream';
    if (pad === th.pads[1]) return 'Moves items to collector';
    if (pad === th.pads[2]) {
      const startRate = PADS.income([th.pads[0].id, th.pads[1].id, th.pads[2].id], st.themeId, st.floor, em, st.trait);
      return `Starts sales (+$${fmt(startRate * (st.focusMult || 1))}/s)`;
    }
    const d = PADS.padDelta(st.owned, pad.id, st.themeId, st.floor, em, st.trait);
    if (d.dPerSec > 0 && d.pct > 0) return `+$${fmt(d.dPerSec * (st.focusMult || 1))}/s (+${d.pct}%)`;   // FUN-C focus
    if (pad.kind === 'decor') return describePadPerk(pad);
    if (pad.effect.valueMult) return `×${pad.effect.valueMult} item value`;
    if (pad.effect.rate) return `+${pad.effect.rate}/s output`;
    if (pad.effect.setpieceMult) return `×${pad.effect.setpieceMult} floor + Next Floor ★`;
    return pad.desc.slice(0, 32);
  }

  // ---- Clean floor streaming: unmount & release active floor meshes before mounting another ----
  function clearFloorScene() {
    for (const pm of st.padMeshes.values()) {
      if (pm.label && pm.label.material) {
        if (pm.label.material.map) pm.label.material.map.dispose();
        pm.label.material.dispose();
      }
    }
    while (roomGroup.children.length) roomGroup.remove(roomGroup.children[0]);
    while (builtGroup.children.length) builtGroup.remove(builtGroup.children[0]);
    while (padGroup.children.length) padGroup.remove(padGroup.children[0]);
    while (ghostGroup.children.length) ghostGroup.remove(ghostGroup.children[0]);
    while (oreGroup.children.length) oreGroup.remove(oreGroup.children[0]);
    for (const r of st.fxRings) { if (r.mat) r.mat.dispose(); }
    for (const sp of st.fxSparks) { if (sp.mat) sp.mat.dispose(); }
    if (st.goldenOrb) {
      if (st.goldenOrb.coreMat) st.goldenOrb.coreMat.dispose();
      if (st.goldenOrb.haloMat) st.goldenOrb.haloMat.dispose();
      if (st.goldenOrb.beamMat) st.goldenOrb.beamMat.dispose();
      st.goldenOrb = null;
    }
    st.fxRings = [];
    st.fxSparks = [];
    st.nextOrbIn = 25 + Math.random() * 15;
    while (fxGroup.children.length) fxGroup.remove(fxGroup.children[0]);
    while (robotSquadGroup.children.length) robotSquadGroup.remove(robotSquadGroup.children[0]);
    if (st.kioskSignMat) {
      if (st.kioskSignMat.map) st.kioskSignMat.map.dispose();
      st.kioskSignMat.dispose();
      st.kioskSignMat = null;
    }
    if (st.trophyPlaqueMat) {
      if (st.trophyPlaqueMat.map) st.trophyPlaqueMat.map.dispose();
      st.trophyPlaqueMat.dispose();
      st.trophyPlaqueMat = null;
    }
    st.trophyGroup = null;
    st.trophyOreMesh = null;
    st.trophyLight = null;
    st.trophyBeam = null;
    st.trophyRing = null;
    st.trophyKey = '';
    st.trophyReplayT = 0;

    st.builtMeshes.clear();
    st.padMeshes.clear();
    st.ghostMeshes.clear();
    st.coldOutlines.clear();
    st.ores = [];
    st.oreSpawnAcc = 0;
    st.elevGlowMeshes = [];
    st.furnaceLight = null;
    st.hallLights = [];
    st.spinners = [];
    st.stamps = [];
    st.ladle = null;
    st.pourStream = null;
    st.moldGlow = null;
    st.setpieceAnim = null;
    st.kioskCapsules = [];
    st.robotSquad = [];
    st.robotSquadKey = '';
    st.pourActive = false;
    st.pourT = 0;
    st.mountedFloor = -1;
  }

  // ---- In-world 3D Lobby Robot Conveyor Kiosk (R49 — south-west corner, zero z-fighting) ----
  function buildRobotKiosk() {
    const kg = new THREE.Group();
    kg.position.set(KIOSK_POS[0], 0, KIOSK_POS[1]);

    // Stepped satin anodized counter plinth
    const foot = box(2.86, 0.14, 1.36, satin('#0f172a')); foot.position.set(0, 0.07, 0);
    const body = box(2.68, 0.72, 1.20, satin('#1e293b')); body.position.set(0, 0.50, 0);
    const rim = box(2.78, 0.08, 1.28, brushed('#64748b')); rim.position.set(0, 0.89, 0);
    // Recessed dark mini-conveyor track on top of counter (cleanly above rim top 0.93 -> y = 0.95)
    const beltBed = box(2.38, 0.04, 0.66, matte('#0b1120')); beltBed.position.set(0, 0.95, 0);
    const railF = box(2.42, 0.06, 0.05, accentGlow('#38bdf8', 0.85)); railF.position.set(0, 0.96, 0.35);
    const railB = box(2.42, 0.06, 0.05, accentGlow('#38bdf8', 0.85)); railB.position.set(0, 0.96, -0.35);
    // Front cyan studio accent bar on plinth (offset forward of body face z = 0.60 -> z = 0.625)
    const frontStrip = box(2.2, 0.05, 0.04, accentGlow('#38bdf8', 0.9)); frontStrip.position.set(0, 0.52, -0.62);

    // Twin sleek uprights + studio canopy arch
    const postL = box(0.14, 1.65, 0.16, brushed('#475569')); postL.position.set(-1.26, 1.72, 0.44);
    const postR = box(0.14, 1.65, 0.16, brushed('#475569')); postR.position.set(1.26, 1.72, 0.44);
    const canopy = box(2.78, 0.22, 0.96, satin('#1e293b')); canopy.position.set(0, 2.58, 0.12);
    const canopyTrim = box(2.82, 0.05, 0.05, accentGlow('#38bdf8', 1.1)); canopyTrim.position.set(0, 2.48, -0.37);

    // Crisp studio header sign facing the room (-Z)
    const sc = document.createElement('canvas');
    sc.width = 512; sc.height = 112;
    const sg = sc.getContext('2d');
    sg.fillStyle = '#0f172a';
    sg.strokeStyle = '#38bdf8';
    sg.lineWidth = 5;
    roundRect(sg, 6, 6, 500, 100, 16);
    sg.fill(); sg.stroke();
    sg.textAlign = 'center';
    sg.fillStyle = '#e0f2fe';
    sg.font = '800 32px Inter, system-ui, sans-serif';
    sg.fillText('🤖 ROBOT CONVEYOR', 256, 52);
    sg.fillStyle = '#7dd3fc';
    sg.font = '600 20px Inter, system-ui, sans-serif';
    sg.fillText('LIVE CAPSULES · TOWER-WIDE TEAM', 256, 86);
    const sTex = new THREE.CanvasTexture(sc);
    sTex.colorSpace = THREE.SRGBColorSpace;
    const signMat = new THREE.MeshBasicMaterial({ map: sTex });
    st.kioskSignMat = signMat;
    const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.38, 0.52), signMat);
    signMesh.rotation.y = Math.PI; // faces -Z toward the tower room
    signMesh.position.set(0, 2.58, -0.38);

    // Subtle proximity floor marker ring cleanly in front of the kiosk (-Z side)
    const padGlow = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.74, 28), glowDecal('#38bdf8', 0.65));
    padGlow.rotation.x = -Math.PI / 2;
    padGlow.position.set(0, 0.026, -1.15);

    // Soft studio showcase downlight
    const kLight = new THREE.PointLight('#7dd3fc', 1.25, 7.5);
    kLight.position.set(0, 2.35, -0.1);

    kg.add(foot, body, rim, beltBed, railF, railB, frontStrip, postL, postR, canopy, canopyTrim, signMesh, padGlow, kLight);

    // 4 miniature glowing robot capsules sliding across the counter belt
    const defaultCols = ['#94a3b8', '#38bdf8', '#a855f7', '#f59e0b'];
    st.kioskCapsules = [];
    const domeGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.34, 14);
    const domeMat = new THREE.MeshStandardMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.28, roughness: 0.12, metalness: 0.2, depthWrite: false });
    const puckGeo = new THREE.CylinderGeometry(0.18, 0.19, 0.06, 14);
    const miniBodyGeo = new THREE.OctahedronGeometry(0.10, 1);
    for (let i = 0; i < 4; i++) {
      const cap = new THREE.Group();
      const puck = new THREE.Mesh(puckGeo, brushed('#64748b')); puck.position.y = 0.03;
      const coreMat = accentGlow(defaultCols[i], 1.25);
      const core = new THREE.Mesh(miniBodyGeo, coreMat); core.position.y = 0.20;
      const visor = box(0.12, 0.035, 0.04, accentGlow('#ffffff', 1.4)); visor.position.set(0, 0.22, -0.09);
      const dome = new THREE.Mesh(domeGeo, domeMat); dome.position.y = 0.23;
      cap.add(puck, core, visor, dome);
      cap.position.set(-0.9 + i * 0.6, 0.97, 0);
      kg.add(cap);
      st.kioskCapsules.push({ group: cap, coreMat, u: i / 4 });
    }
    syncKioskCapsules();
    roomGroup.add(kg);
  }

  function syncKioskCapsules() {
    if (!st.kioskCapsules.length) return;
    const RMOD = window.ROBOTS;
    const offers = (st.robots && st.robots.conveyor) || [];
    for (let i = 0; i < st.kioskCapsules.length; i++) {
      const o = offers[i];
      const rar = o && RMOD && RMOD.RARITIES[o.rarity];
      if (rar) st.kioskCapsules[i].coreMat.color.set(rar.color);
    }
  }

  // ---- B21 Part 2: Physical Lobby Trophy Case Pedestal (Floor 1 at [-9.2, 8.0]) ----
  function makeTrophyPlaqueTex(trophy) {
    const c = document.createElement('canvas');
    c.width = 384; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#0f172a';
    g.strokeStyle = trophy ? '#facc15' : '#475569';
    g.lineWidth = 6;
    roundRect(g, 6, 6, 372, 116, 16);
    g.fill(); g.stroke();
    g.textAlign = 'center';
    g.fillStyle = '#fde047';
    g.font = '800 24px Inter, system-ui, sans-serif';
    g.fillText('🏆 LOBBY TROPHY CASE', 192, 42);
    if (trophy) {
      const icons = (trophy.mutations || []).map((id) => (PADS.MUTATION_BY_ID[id] ? PADS.MUTATION_BY_ID[id].icon : '')).join('');
      g.fillStyle = '#f8fafc';
      g.font = '800 28px Inter, system-ui, sans-serif';
      g.fillText(`${icons} ×${trophy.mult} · $${fmt(Math.round(trophy.value))}`, 192, 82);
      g.fillStyle = '#94a3b8';
      g.font = '600 17px Inter, system-ui, sans-serif';
      const thName = (PADS.THEMES[trophy.themeId] && PADS.THEMES[trophy.themeId].name) || trophy.themeId;
      g.fillText(`Floor ${(trophy.floor || 0) + 1} · ${thName} · [E] Replay`, 192, 110);
    } else {
      g.fillStyle = '#94a3b8';
      g.font = '600 20px Inter, system-ui, sans-serif';
      g.fillText('Ship a Mutated Ore (❄️🔥🌈)', 192, 84);
      g.font = '600 16px Inter, system-ui, sans-serif';
      g.fillText('Personal best displayed here!', 192, 110);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function buildTrophyCase() {
    const tg = new THREE.Group();
    tg.position.set(TROPHY_POS[0], 0, TROPHY_POS[1]);

    // Stepped obsidian plinth + brushed gold collar + crimson velvet cushion
    const foot = box(1.56, 0.14, 1.56, satin('#0f172a')); foot.position.y = 0.07;
    const ped = box(1.24, 0.92, 1.24, satin('#1e293b')); ped.position.y = 0.60;
    const collar = box(1.32, 0.08, 1.32, brushed('#f59e0b')); collar.position.y = 1.10;
    const velvet = box(1.06, 0.10, 1.06, matte('#7f1d1d')); velvet.position.y = 1.19;

    // Sleek translucent glass display case + corner gold mullions + top cap
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#e0f2fe', transparent: true, opacity: 0.20, roughness: 0.08, metalness: 0.25, depthWrite: false,
    });
    const glass = box(1.12, 1.18, 1.12, glassMat); glass.position.y = 1.83;
    const topCap = box(1.26, 0.10, 1.26, brushed('#f59e0b')); topCap.position.y = 2.46;
    for (const cx of [-0.56, 0.56]) {
      for (const cz of [-0.56, 0.56]) {
        const post = box(0.06, 1.22, 0.06, brushed('#fbbf24'));
        post.position.set(cx, 1.82, cz);
        tg.add(post);
      }
    }

    // Glowing plaque facing the room (-Z)
    const pTex = makeTrophyPlaqueTex(st.trophy);
    const plaqueMat = new THREE.MeshBasicMaterial({ map: pTex });
    st.trophyPlaqueMat = plaqueMat;
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 0.38), plaqueMat);
    plaque.rotation.y = Math.PI;
    plaque.position.set(0, 0.64, -0.64);

    // Proximity floor ring + showcase spotlight + Replay Shipment golden beam
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.12, 28), glowDecal('#facc15', 0.55));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.028;

    const beamMat = new THREE.MeshBasicMaterial({
      color: '#fde047', transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide,
    });
    const beam = cyl(0.28, 0.85, 3.6, beamMat, 20, true);
    beam.position.y = 2.2;
    beam.visible = false;

    const tLight = new THREE.PointLight('#fde047', 1.4, 7.5);
    tLight.position.set(0, 2.35, -0.2);

    tg.add(foot, ped, collar, velvet, glass, topCap, plaque, ring, beam, tLight);
    roomGroup.add(tg);
    st.trophyGroup = tg;
    st.trophyLight = tLight;
    st.trophyBeam = beam;
    st.trophyRing = ring;
    st.trophyKey = '';
    syncTrophyCase();
  }

  function syncTrophyCase() {
    if (!st.trophyGroup) return;
    const tr = st.trophy;
    const key = tr ? `${tr.themeId}|${(tr.mutations || []).join(',')}|${tr.mult}|${Math.round(tr.value)}|${tr.floor}` : 'empty';
    if (key === st.trophyKey) return;
    st.trophyKey = key;

    if (st.trophyOreMesh) {
      st.trophyGroup.remove(st.trophyOreMesh);
      st.trophyOreMesh = null;
    }
    if (tr) {
      const th = PADS.THEMES[tr.themeId] || PADS.THEMES.foundry;
      const pal = th.palette || PADS.THEMES.foundry.palette;
      const geo = ORE_GEOS[pal.oreShape] || ORE_GEOS.rock;
      const muts = tr.mutations || [];
      let col = '#facc15';
      if (muts.includes('prismatic')) col = '#e879f9';
      else if (muts.includes('molten')) col = '#f97316';
      else if (muts.includes('frozen')) col = '#38bdf8';
      const mesh = new THREE.Mesh(geo, accentGlow(col, 1.75));
      mesh.scale.setScalar(1.65);
      mesh.position.set(0, 1.72, 0);
      st.trophyGroup.add(mesh);
      st.trophyOreMesh = mesh;
    } else {
      const phMat = new THREE.MeshBasicMaterial({ color: '#64748b', wireframe: true, transparent: true, opacity: 0.45 });
      const ph = new THREE.Mesh(ORE_GEOS.crystal, phMat);
      ph.scale.setScalar(1.2);
      ph.position.set(0, 1.65, 0);
      st.trophyGroup.add(ph);
      st.trophyOreMesh = ph;
    }

    if (st.trophyPlaqueMat) {
      if (st.trophyPlaqueMat.map) st.trophyPlaqueMat.map.dispose();
      st.trophyPlaqueMat.map = makeTrophyPlaqueTex(tr);
      st.trophyPlaqueMat.needsUpdate = true;
    }
  }

  function triggerTrophyReplay() {
    if (!st.trophy) {
      toast('🏆 Ship a mutated ore (❄️🔥🌈) first to unlock the Lobby Trophy Showcase!', 'info');
      return;
    }
    st.trophyReplayT = 2.5;
    sfx('medal');
    setTimeout(() => sfx('gem'), 140);
    const icons = (st.trophy.mutations || []).map((id) => (PADS.MUTATION_BY_ID[id] ? PADS.MUTATION_BY_ID[id].icon : '')).join('');
    toast(`🏆 Replay Shipment: ${icons} ×${st.trophy.mult} ($${fmt(Math.round(st.trophy.value))})!`, 'good');
    if (addFloat && st.floor === 0) {
      addFloat(root.position.x + TROPHY_POS[0], root.position.y + 3.0, root.position.z + TROPHY_POS[1], `🏆 ${icons} ×${st.trophy.mult}!`, '#fde047');
    }
  }

  // ---- Physical 3D Hovering Robot Squad around the active floor ----
  function syncRobotSquad() {
    const RMOD = window.ROBOTS;
    const rb = st.robots;
    if (!RMOD || !rb || !Array.isArray(rb.equipped)) return;
    const byUid = new Map();
    for (const it of rb.inv || []) byUid.set(it.uid, it);
    const activeBots = [];
    for (const uid of rb.equipped) {
      const inst = byUid.get(uid);
      if (!inst) continue;
      const def = RMOD.BY_ID[inst.id];
      if (!def) continue;
      activeBots.push({ inst, def });
    }
    const glbSig = ['robot-worker', 'robot-drone', 'robot-mech']
      .map((k) => (getGlbEntry(k) ? '1' : '0')).join('');
    const key = activeBots.map((b) => `${b.inst.uid}:${b.inst.id}:${b.inst.tier}`).join('|') + '@' + st.themeId + '#' + glbSig;
    if (key === st.robotSquadKey) return;
    st.robotSquadKey = key;

    while (robotSquadGroup.children.length) robotSquadGroup.remove(robotSquadGroup.children[0]);
    st.robotSquad = [];

    const count = activeBots.length;
    if (!count) return;

    const th = activeTheme();
    for (let i = 0; i < count; i++) {
      const { inst, def } = activeBots[i];
      const rar = RMOD.RARITIES[def.rarity] || RMOD.RARITIES.common;
      const matchesFloor = def.theme === 'all' || def.theme === st.themeId;
      const tier = inst.tier || 1;
      const glbKey = robotGlbKeyForRarity(def.rarity);

      const botG = new THREE.Group();
      const bodyPivot = new THREE.Group();
      botG.add(bodyPivot);

      // Mount Blender 5.x .glb robot scaled to ~0.95 m when loaded, with clean procedural fallback
      const glbBot = cloneGlbRobot(glbKey, {
        rarityColor: rar.color,
        trimColor: tier >= 2 ? '#facc15' : (th.accent || '#f59e0b'),
        matchesFloor,
        targetHeight: 0.95,
      });

      if (glbBot) {
        bodyPivot.add(glbBot);
      } else {
        // Sleek studio capsule fallback while .glb is loading
        const hull = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 2), satin(rar.color));
        hull.scale.set(1.0, 1.15, 0.92);
        const collar = cyl(0.28, 0.30, 0.10, brushed('#334155'), 16);
        collar.position.y = -0.18;
        const face = box(0.38, 0.16, 0.14, matte('#0f172a'));
        face.position.set(0, 0.08, 0.24);
        const visor = box(0.30, 0.06, 0.04, accentGlow(matchesFloor ? '#38bdf8' : '#94a3b8', matchesFloor ? 1.55 : 0.9));
        visor.position.set(0, 0.08, 0.31);
        const podL = box(0.10, 0.26, 0.16, brushed('#475569')); podL.position.set(-0.36, -0.02, 0);
        const podR = box(0.10, 0.26, 0.16, brushed('#475569')); podR.position.set(0.36, -0.02, 0);
        bodyPivot.add(hull, collar, face, visor, podL, podR);
      }

      // Glowing underside hover thruster ring + soft inner thruster core
      const hoverRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.28, 0.036, 10, 24),
        accentGlow(matchesFloor ? '#38bdf8' : rar.color, 1.35)
      );
      hoverRing.rotation.x = Math.PI / 2;
      hoverRing.position.y = -0.46;
      const hoverCore = new THREE.Mesh(
        new THREE.CircleGeometry(0.20, 16),
        new THREE.MeshBasicMaterial({
          color: rar.color,
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      hoverCore.rotation.x = Math.PI / 2;
      hoverCore.position.y = -0.47;
      bodyPivot.add(hoverRing, hoverCore);

      // Tier 2 / Tier 3 visual prestige accents
      let halo = null;
      if (tier >= 2) {
        halo = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.03, 10, 26), accentGlow(tier >= 3 ? '#facc15' : '#fde68a', 1.4));
        halo.rotation.x = Math.PI / 2;
        halo.position.y = 0.54;
        bodyPivot.add(halo);
      }
      if (tier >= 3) {
        const crownL = new THREE.Mesh(new THREE.OctahedronGeometry(0.10, 0), accentGlow('#facc15', 1.65));
        crownL.position.set(-0.48, 0.54, 0);
        const crownR = new THREE.Mesh(new THREE.OctahedronGeometry(0.10, 0), accentGlow('#facc15', 1.65));
        crownR.position.set(0.48, 0.54, 0);
        bodyPivot.add(crownL, crownR);
      }

      // Subtle pulsing work beam oriented toward the conveyor production line
      const beamMat = new THREE.MeshBasicMaterial({
        color: rar.color,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.14, 2.0, 10, 1, true), beamMat);
      beam.position.set(0, -1.45, 0);
      beam.visible = false;
      botG.add(beam);

      // Orbit placement cleanly above & around the conveyor belt (x in [-6.5..6.5], z in [-2.6..2.6], y ~ 2.4..3.1)
      const lane = (i % 2 === 0 ? -1 : 1);
      const spread = count === 1 ? 0 : ((i / (count - 1)) * 2 - 1) * 5.8;
      const baseX = spread;
      const baseZ = lane * (2.3 + (i % 3) * 0.45);
      const baseY = 2.45 + (i % 3) * 0.28;
      botG.position.set(baseX, baseY, baseZ);
      botG.lookAt(baseX, 0.7, 0);

      robotSquadGroup.add(botG);
      st.robotSquad.push({
        group: botG,
        bodyPivot,
        hoverRing,
        hoverCore,
        beam,
        beamMat,
        halo,
        baseX,
        baseY,
        baseZ,
        phase: i * 1.37,
        matchesFloor,
      });
    }
  }

  // ---- Base themed hall (clean studio shell + cold outlines + elevator + Robot Kiosk + 3-point lighting) ----
  function buildBaseRoom(th, meta) {
    const pal = th.palette || PADS.THEMES.foundry.palette;

    if (!st.embedded) {
      const floorMat = std(pal.floor, 0.68, 0.14);
      const floor = box(R.W, 0.4, R.D, floorMat);
      floor.position.set(0, -0.2, 0);
      roomGroup.add(floor);

      const wallMat = matte(pal.wall);
      const nWall = box(R.W + 0.6, R.H, 0.5, wallMat); nWall.position.set(0, R.H / 2, -R.D / 2 - 0.25); roomGroup.add(nWall);
      const sWall = box(R.W + 0.6, R.H, 0.5, wallMat); sWall.position.set(0, R.H / 2, R.D / 2 + 0.25); roomGroup.add(sWall);
      const wWall = box(0.5, R.H, R.D, wallMat); wWall.position.set(-R.W / 2 - 0.25, R.H / 2, 0); roomGroup.add(wWall);
      const eWall = box(0.5, R.H, R.D, wallMat); eWall.position.set(R.W / 2 + 0.25, R.H / 2, 0); roomGroup.add(eWall);
      const ceil = box(R.W + 0.6, 0.35, R.D + 0.6, matte(pal.ceil)); ceil.position.set(0, R.H + 0.175, 0); roomGroup.add(ceil);

      // Clean architectural satin baseboard skirting (offset cleanly from walls -> zero z-fighting)
      const baseMat = satin('#0f172a');
      const bN = box(R.W - 0.2, 0.24, 0.08, baseMat); bN.position.set(0, 0.12, -R.D / 2 + 0.04);
      const bS = box(R.W - 0.2, 0.24, 0.08, baseMat); bS.position.set(0, 0.12, R.D / 2 - 0.04);
      const bW = box(0.08, 0.24, R.D - 0.2, baseMat); bW.position.set(-R.W / 2 + 0.04, 0.12, 0);
      const bE = box(0.08, 0.24, R.D - 0.2, baseMat); bE.position.set(R.W / 2 - 0.04, 0.12, 0);
      roomGroup.add(bN, bS, bW, bE);
    }

    // Tier 2+ richer accent trim bands along upper perimeter (cleanly offset from walls: zero z-fighting!)
    if (meta && meta.tier >= 2) {
      const trimMat = accentGlow(meta.tint || '#fbbf24', 1.05);
      const tN = box(R.W - 0.8, 0.16, 0.10, trimMat); tN.position.set(0, R.H - 0.48, -R.D / 2 + 0.12);
      const tS = box(R.W - 0.8, 0.16, 0.10, trimMat); tS.position.set(0, R.H - 0.48, R.D / 2 - 0.12);
      const tW = box(0.10, 0.16, R.D - 0.8, trimMat); tW.position.set(-R.W / 2 + 0.12, R.H - 0.48, 0);
      const tE = box(0.10, 0.16, R.D - 0.8, trimMat); tE.position.set(R.W / 2 - 0.12, R.H - 0.48, 0);
      roomGroup.add(tN, tS, tW, tE);
    }

    // Cold outlines of key future stations (dynamically read from theme pads; hidden once built -> zero z-fighting!)
    const coldOutline = (key, x, z, w, d, col) => {
      const m = glowDecal(col, 0.42);
      const t = 0.07;
      const g = new THREE.Group();
      const s1 = new THREE.Mesh(new THREE.PlaneGeometry(w, t), m); s1.rotation.x = -Math.PI / 2; s1.position.set(x, 0.022, z - d / 2);
      const s2 = new THREE.Mesh(new THREE.PlaneGeometry(w, t), m); s2.rotation.x = -Math.PI / 2; s2.position.set(x, 0.022, z + d / 2);
      const s3 = new THREE.Mesh(new THREE.PlaneGeometry(t, d - t * 2), m); s3.rotation.x = -Math.PI / 2; s3.position.set(x - w / 2, 0.022, z);
      const s4 = new THREE.Mesh(new THREE.PlaneGeometry(t, d - t * 2), m); s4.rotation.x = -Math.PI / 2; s4.position.set(x + w / 2, 0.022, z);
      g.add(s1, s2, s3, s4);
      roomGroup.add(g);
      st.coldOutlines.set(key, g);
    };
    const procPad = th.pads.find((p) => p.kind === 'furnace');
    const colPad = th.pads.find((p) => p.kind === 'collector');
    const setPad = th.pads.find((p) => p.kind === 'setpiece');
    if (procPad) coldOutline(procPad.id, procPad.build.at[0], procPad.build.at[1], 2.4, 2.4, pal.stripe);
    if (colPad) coldOutline(colPad.id, colPad.build.at[0], colPad.build.at[1], 2.2, 2.2, '#4ade80');
    if (setPad) coldOutline(setPad.id, setPad.build.at[0], setPad.build.at[1], 6.4, 3.0, th.accent);

    // South-wall Elevator (only in standalone prototype room; real tower has its own elevator + front doors)
    if (!st.embedded) {
      const elevG = new THREE.Group();
      elevG.position.set(R.elevator[0], 0, R.elevator[1] + 0.45);
      const frameMat = brushed(meta && meta.tier >= 2 ? '#94a3b8' : '#64748b');
      const doorMat = satin('#334155');
      const eL = box(0.36, 3.45, 0.62, frameMat); eL.position.set(-1.36, 1.725, 0);
      const eR = box(0.36, 3.45, 0.62, frameMat); eR.position.set(1.36, 1.725, 0);
      const eT = box(3.08, 0.42, 0.64, frameMat); eT.position.set(0, 3.45, 0);
      const dL = box(1.12, 3.12, 0.16, doorMat); dL.position.set(-0.58, 1.56, 0.12);
      const dR = box(1.12, 3.12, 0.16, doorMat); dR.position.set(0.58, 1.56, 0.12);
      const trimMat = accentGlow('#475569', 0.45);
      const trim = box(2.8, 0.14, 0.14, trimMat); trim.position.set(0, 3.72, -0.22);
      const elevMat = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.2), glowDecal('#475569', 0.35));
      elevMat.rotation.x = -Math.PI / 2; elevMat.position.set(0, 0.028, -0.95);
      elevG.add(eL, eR, eT, dL, dR, trim, elevMat);
      roomGroup.add(elevG);
      st.elevGlowMeshes = [trim.material, elevMat.material];
    } else {
      st.elevGlowMeshes = [];
    }

    // In-world Robot Conveyor moved to the shared 20m Global Robot Conveyor in the Capital Center (Key 5).

    // B21 Part 2: Physical Lobby Trophy Case in Floor 1 ([-9.2, 8.0])
    // Trophy pedestal removed to keep Floor 1 lobby clean and clip-free.

    // Balanced 3-point studio lighting (key + soft bounce fill + subtle back rim)
    const keyL = new THREE.PointLight(pal.lightBase, 1.55, 28); keyL.position.set(-4.5, 5.6, 2.8);
    const bounceL = new THREE.PointLight(pal.lightWarm || pal.lightBase, 1.05, 26); bounceL.position.set(6.0, 4.2, 4.5);
    const rimL = new THREE.PointLight(th.accent || pal.lightBase, 0.95, 24); rimL.position.set(0, 5.2, -7.8);
    roomGroup.add(keyL, bounceL, rimL);
    st.hallLights = [keyL, bounceL, rimL];
  }

  // ---- Construct a single built structure (also used in translucent ghost mode!) ----
  function makeStructure(pad, isGhost) {
    const g = new THREE.Group();
    const b = pad.build || {};
    const th = activeTheme();
    const pal = activePalette();
    const ax = b.at ? b.at[0] : pad.pos[0];
    const az = b.at ? b.at[1] : pad.pos[1];
    const ghostMat = isGhost ? new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.32, wireframe: false, depthWrite: false }) : null;
    const M = (col, r = 0.36, m = 0.56) => (isGhost ? ghostMat : std(col, r, m));
    const B = (col) => (isGhost ? ghostMat : brushed(col));
    const G = (col, i = 0.95) => (isGhost ? ghostMat : accentGlow(col, i));

    const addProp = (key, x, y, z, opts) => {
      if (isGhost) {
        const proxy = box(1.2, 1.4, 1.2, ghostMat);
        proxy.position.set(x, y + 0.7, z);
        g.add(proxy);
      } else {
        prop(g, key, x, y, z, opts);
      }
    };

    switch (b.kind) {
      case 'dropper':
      case 'dropperSide': {
        const dCol = b.color || th.accent;
        const glbDropper = cloneGlbMachine('pad-dropper', {
          chassisColor: pal.wall || pal.base || '#334155',
          accentColor: dCol,
          emissiveColor: dCol,
          targetHeight: 2.55,
          isGhost,
        });
        if (glbDropper) {
          glbDropper.position.set(ax, 0, az);
          g.add(glbDropper);
          // Subtle animated glowing pulse rotor collar around dispenser nozzle
          const rotor = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.036, 10, 24), G(dCol, 1.35));
          rotor.rotation.x = Math.PI / 2;
          rotor.position.set(ax, 1.72, az);
          g.add(rotor);
          if (!isGhost) st.spinners.push({ mesh: rotor, axis: 'z', speed: 2.6 });
        } else {
          // Stepped beveled plinth + brushed twin gantry + anodized head (fallback while loading)
          const foot = box(1.74, 0.16, 1.64, M('#1e293b', 0.42, 0.52)); foot.position.set(ax, 0.08, az);
          const plinth = box(1.52, 0.24, 1.42, M('#334155', 0.36, 0.58)); plinth.position.set(ax, 0.28, az);
          const leg1 = box(0.20, 2.05, 0.20, B('#64748b')); leg1.position.set(ax - 0.58, 1.22, az - 0.52);
          const leg2 = box(0.20, 2.05, 0.20, B('#64748b')); leg2.position.set(ax + 0.58, 1.22, az - 0.52);
          const brace = box(1.26, 0.12, 0.12, B('#475569')); brace.position.set(ax, 1.35, az - 0.52);
          const head = box(1.52, 0.62, 1.42, M(dCol, 0.32, 0.55)); head.position.set(ax, 2.12, az);
          const headCap = box(1.38, 0.10, 1.28, B('#94a3b8')); headCap.position.set(ax, 2.48, az);
          const chute = cyl(0.32, 0.20, 0.52, B('#1e293b'), 14); chute.position.set(ax, 1.56, az);
          const ring = cyl(0.36, 0.36, 0.07, G(dCol, 1.05), 16); ring.position.set(ax, 1.82, az);
          g.add(foot, plinth, leg1, leg2, brace, head, headCap, chute, ring);
        }
        if (b.prop) addProp(b.prop, ax, 2.53, az, { h: 0.96 });
        break;
      }
      case 'belt': {
        const len = b.len || 15.2;
        const deck = box(len, 0.32, 1.36, M('#1e293b', 0.42, 0.55)); deck.position.set(ax, 0.36, az);
        const railN = box(len, 0.16, 0.11, B(pal.rail)); railN.position.set(ax, 0.58, az - 0.64);
        const railS = box(len, 0.16, 0.11, B(pal.rail)); railS.position.set(ax, 0.58, az + 0.64);
        // Clean recessed emissive edge strips offset outside rails (zero z-fighting)
        const trimN = box(len - 0.2, 0.04, 0.03, G(pal.stripe, 0.85)); trimN.position.set(ax, 0.58, az - 0.71);
        const trimS = box(len - 0.2, 0.04, 0.03, G(pal.stripe, 0.85)); trimS.position.set(ax, 0.58, az + 0.71);
        const strip = box(len - 0.18, 0.05, 1.06, isGhost ? ghostMat : matte('#0b1120')); strip.position.set(ax, 0.55, az);
        g.add(deck, railN, railS, trimN, trimS, strip);
        for (let sx = -len / 2 + 0.8; sx <= len / 2 - 0.8; sx += 2.2) {
          const padFoot = box(0.30, 0.06, 1.32, M('#0f172a', 0.5, 0.4)); padFoot.position.set(ax + sx, 0.03, az);
          const leg = box(0.18, 0.28, 1.16, B('#475569')); leg.position.set(ax + sx, 0.18, az);
          g.add(padFoot, leg);
        }
        break;
      }
      case 'turboBelt': {
        for (let sx = -6.0; sx <= 6.0; sx += 3.0) {
          for (const sz of [-0.74, 0.74]) {
            const pod = box(0.54, 0.26, 0.10, M('#1e293b', 0.35, 0.65));
            pod.position.set(sx, 0.42, sz * 0.92);
            const cog = cyl(0.24, 0.24, 0.10, G(pal.stripe, 0.95), 10);
            cog.rotation.x = Math.PI / 2;
            cog.position.set(sx, 0.42, sz);
            const hub = cyl(0.10, 0.10, 0.14, B('#cbd5e1'), 10);
            hub.rotation.x = Math.PI / 2;
            hub.position.set(sx, 0.42, sz);
            g.add(pod, cog, hub);
            if (!isGhost) st.spinners.push({ mesh: cog, axis: 'y', speed: 4.8 });
          }
        }
        break;
      }
      case 'collector': {
        const cCol = b.color || '#22c55e';
        const glbCol = cloneGlbMachine('pad-collector', {
          chassisColor: pal.wall || pal.base || '#1e293b',
          accentColor: th.accent,
          emissiveColor: cCol,
          targetHeight: 2.45,
          isGhost,
        });
        if (glbCol) {
          glbCol.position.set(ax, 0, az);
          g.add(glbCol);
          // Subtle animated intake energy ring + top payout stamp pulse
          const intakeRing = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.038, 10, 24), G(cCol, 1.35));
          intakeRing.rotation.y = Math.PI / 2;
          intakeRing.position.set(ax - 1.02, 0.88, az);
          const stamp = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.045, 10, 26), G('#facc15', 1.35));
          stamp.rotation.x = Math.PI / 2;
          stamp.position.set(ax, 2.38, az);
          g.add(intakeRing, stamp);
          if (!isGhost) {
            st.spinners.push({ mesh: intakeRing, axis: 'x', speed: 2.4 });
            st.stamps.push({ mesh: stamp, baseY: 2.38, kick: 0 });
          }
        } else {
          const plinth = box(2.24, 0.18, 2.24, M('#0f172a', 0.4, 0.55)); plinth.position.set(ax, 0.09, az);
          const body = box(1.98, 1.94, 1.98, M('#1e293b', 0.34, 0.62)); body.position.set(ax, 1.15, az);
          const topTrim = box(2.08, 0.12, 2.08, B('#64748b')); topTrim.position.set(ax, 2.12, az);
          const mouthFrame = box(0.20, 1.04, 1.34, B('#475569')); mouthFrame.position.set(ax - 1.02, 0.88, az);
          const mouth = box(0.14, 0.84, 1.14, G(cCol, 1.15)); mouth.position.set(ax - 1.08, 0.88, az);
          const rod = cyl(0.16, 0.16, 0.45, B('#cbd5e1'), 12); rod.position.set(ax, 2.38, az);
          const stamp = box(1.24, 0.28, 1.24, M('#facc15', 0.28, 0.68)); stamp.position.set(ax, 2.32, az);
          g.add(plinth, body, topTrim, mouthFrame, mouth, rod, stamp);
          if (!isGhost) st.stamps.push({ mesh: stamp, baseY: 2.32, kick: 0 });
        }
        if (b.prop) addProp(b.prop, ax + 0.2, 2.22, az, { h: 1.05 });
        break;
      }
      case 'furnace': {
        // Theme-adapted central processor / furnace straddling the conveyor belt
        const fCol = b.color || pal.furnaceGlow;
        const glbFurn = cloneGlbMachine('pad-furnace', {
          chassisColor: pal.wall || pal.base || '#1e293b',
          accentColor: th.accent,
          emissiveColor: fCol,
          targetHeight: 3.45,
          isGhost,
        });
        if (glbFurn) {
          glbFurn.position.set(ax, 0, az);
          g.add(glbFurn);
          // Subtle animated glowing core rotor ring around furnace chamber
          const pulseRing = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.045, 10, 28), G(fCol, 1.55));
          pulseRing.rotation.x = Math.PI / 2;
          pulseRing.position.set(ax, 2.95, az);
          g.add(pulseRing);
          if (!isGhost) st.spinners.push({ mesh: pulseRing, axis: 'z', speed: 1.9 });
        } else {
          const baseN = box(2.44, 0.18, 0.64, M('#0f172a', 0.45, 0.55)); baseN.position.set(ax, 0.09, az - 0.98);
          const archN = box(2.24, 2.68, 0.48, M('#1e293b', 0.38, 0.62)); archN.position.set(ax, 1.48, az - 0.98);
          const pilL = box(0.44, 2.74, 0.50, M('#1e293b', 0.38, 0.62)); pilL.position.set(ax - 0.90, 1.45, az + 0.98);
          const pilR = box(0.44, 2.74, 0.50, M('#1e293b', 0.38, 0.62)); pilR.position.set(ax + 0.90, 1.45, az + 0.98);
          const sill = box(1.36, 0.56, 0.48, M('#334155', 0.4, 0.58)); sill.position.set(ax, 0.28, az + 0.98);
          const lint = box(1.36, 0.48, 0.52, B('#64748b')); lint.position.set(ax, 2.54, az + 0.98);
          const roof = box(2.58, 0.72, 2.58, M('#334155', 0.35, 0.62)); roof.position.set(ax, 2.98, az);
          const roofTrim = box(2.68, 0.10, 2.68, B('#94a3b8')); roofTrim.position.set(ax, 3.36, az);
          const stack = cyl(0.44, 0.60, 2.0, M('#1e293b', 0.38, 0.65), 14); stack.position.set(ax, 4.38, az);
          const stackRim = cyl(0.50, 0.50, 0.12, B('#94a3b8'), 14); stackRim.position.set(ax, 5.36, az);
          const core = box(1.32, 1.42, 1.42, G(fCol, 1.45)); core.position.set(ax, 1.52, az + 0.10);
          g.add(baseN, archN, pilL, pilR, sill, lint, roof, roofTrim, stack, stackRim, core);
        }
        if (!isGhost) {
          const fl = new THREE.PointLight(fCol, 2.8, 17);
          fl.position.set(ax, 2.0, az + 1.2);
          g.add(fl);
          st.furnaceLight = fl;
        }
        break;
      }
      case 'upgrader':
      case 'upgraderSide': {
        const col = b.color || th.accent;
        const glbUpg = cloneGlbMachine('pad-upgrader', {
          chassisColor: pal.wall || pal.base || '#1e293b',
          accentColor: col,
          emissiveColor: col,
          targetHeight: 2.5,
          isGhost,
        });
        if (glbUpg) {
          glbUpg.position.set(ax, 0, az);
          g.add(glbUpg);
          // Subtle translucent energy veil + rotating halo scanner ring
          const veilMat = isGhost ? ghostMat : new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.24, depthWrite: false });
          const beam = box(0.14, 1.32, 1.26, veilMat); beam.position.set(ax, 1.28, az);
          const rotor = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.034, 10, 24), G(col, 1.4));
          rotor.rotation.y = Math.PI / 2;
          rotor.position.set(ax, 1.34, az);
          g.add(beam, rotor);
          if (!isGhost) st.spinners.push({ mesh: rotor, axis: 'x', speed: 2.8 });
        } else {
          const fL = box(0.46, 0.14, 0.46, M('#0f172a', 0.45, 0.55)); fL.position.set(ax, 0.07, az - 0.84);
          const fR = box(0.46, 0.14, 0.46, M('#0f172a', 0.45, 0.55)); fR.position.set(ax, 0.07, az + 0.84);
          const pL = box(0.30, 2.04, 0.30, B('#475569')); pL.position.set(ax, 1.12, az - 0.84);
          const pR = box(0.30, 2.04, 0.30, B('#475569')); pR.position.set(ax, 1.12, az + 0.84);
          const top = box(1.22, 0.40, 2.08, M(col, 0.32, 0.60)); top.position.set(ax, 2.22, az);
          const topTrim = box(1.28, 0.08, 2.14, B('#cbd5e1')); topTrim.position.set(ax, 2.44, az);
          const veilMat = isGhost ? ghostMat : new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.28, depthWrite: false });
          const beam = box(0.18, 1.38, 1.32, veilMat); beam.position.set(ax, 1.32, az);
          const emitter = box(0.28, 0.08, 1.38, G(col, 1.2)); emitter.position.set(ax, 2.00, az);
          g.add(fL, fR, pL, pR, top, topTrim, beam, emitter);
        }
        if (b.prop) addProp(b.prop, ax, 2.48, az, { h: 0.92 });
        break;
      }
      case 'wallsN': {
        for (let i = -9; i <= 9; i += 3) {
          const base = box(0.56, 0.32, 0.46, M('#0f172a', 0.45, 0.55)); base.position.set(i, 0.16, -R.D / 2 + 0.24);
          const pil = box(0.42, R.H - 0.4, 0.36, M('#334155', 0.38, 0.62)); pil.position.set(i, (R.H - 0.1) / 2, -R.D / 2 + 0.22);
          g.add(base, pil);
        }
        const housing = box(R.W - 0.6, 0.34, 0.10, M('#0f172a', 0.4, 0.6)); housing.position.set(0, 3.6, -R.D / 2 + 0.12);
        const stripe = box(R.W - 0.8, 0.16, 0.08, G(pal.stripe, 0.85)); stripe.position.set(0, 3.6, -R.D / 2 + 0.20);
        g.add(housing, stripe);
        break;
      }
      case 'wallsSide': {
        for (const sx of [-1, 1]) {
          for (let iz = -8; iz <= 8; iz += 4) {
            const base = box(0.46, 0.32, 0.56, M('#0f172a', 0.45, 0.55)); base.position.set(sx * (R.W / 2 - 0.24), 0.16, iz);
            const pil = box(0.36, R.H - 0.4, 0.42, M('#334155', 0.38, 0.62)); pil.position.set(sx * (R.W / 2 - 0.22), (R.H - 0.1) / 2, iz);
            g.add(base, pil);
          }
          const rail = box(0.10, 0.16, R.D - 1.2, G(pal.sideRail || pal.stripe, 0.78));
          rail.position.set(sx * (R.W / 2 - 0.18), 3.6, 0);
          g.add(rail);
        }
        break;
      }
      case 'lights': {
        for (const lx of [-6, 0, 6]) {
          for (const lz of [-4.5, 4.5]) {
            const frame = box(1.82, 0.14, 0.72, M('#1e293b', 0.38, 0.62)); frame.position.set(lx, R.H - 0.10, lz);
            const lamp = box(1.56, 0.08, 0.50, G(pal.lamp, 1.35)); lamp.position.set(lx, R.H - 0.20, lz);
            g.add(frame, lamp);
          }
        }
        if (!isGhost) {
          const warm = new THREE.PointLight(pal.lightWarm, 2.1, 30);
          warm.position.set(0, 5.4, 1.0);
          g.add(warm);
        }
        break;
      }
      case 'markings': {
        const hMat = isGhost ? ghostMat : decal(std(pal.marking, 0.55, 0.25));
        for (const mz of [2.1, -2.1]) {
          const line = new THREE.Mesh(new THREE.PlaneGeometry(17.2, 0.20), hMat);
          line.rotation.x = -Math.PI / 2;
          line.position.set(0, 0.032, mz);
          g.add(line);
        }
        // Subtle dashed bay tick marks
        for (let mx = -7.5; mx <= 7.5; mx += 3.0) {
          const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 0.10), hMat);
          tick.rotation.x = -Math.PI / 2;
          tick.position.set(mx, 0.033, 2.45);
          g.add(tick);
        }
        break;
      }
      case 'exhaust': {
        for (const ex of [-9.4, 9.4]) {
          const foot = cyl(0.82, 0.88, 0.24, M('#1e293b', 0.4, 0.6), 14); foot.position.set(ex, 0.12, -8.8);
          const stack = cyl(0.54, 0.68, 5.0, M('#334155', 0.36, 0.65), 14); stack.position.set(ex, 2.7, -8.8);
          const collar = cyl(0.66, 0.66, 0.14, B('#94a3b8'), 14); collar.position.set(ex, 3.0, -8.8);
          const shroud = cyl(0.62, 0.62, 0.18, B('#64748b'), 14); shroud.position.set(ex, 5.22, -8.8);
          const fan = new THREE.Group();
          fan.position.set(ex, 5.34, -8.8);
          const b1 = box(0.96, 0.08, 0.18, G(pal.stripe, 0.95));
          const b2 = box(0.18, 0.08, 0.96, G(pal.stripe, 0.95));
          fan.add(b1, b2);
          g.add(foot, stack, collar, shroud, fan);
          if (!isGhost) st.spinners.push({ mesh: fan, axis: 'y', speed: 3.4 });
        }
        break;
      }
      case 'pipes': {
        for (const pz of [-4.8, 4.8]) {
          const pipe = cyl(0.22, 0.22, R.W - 1.2, B(pal.pipe), 14);
          pipe.rotation.z = Math.PI / 2;
          pipe.position.set(0, R.H - 0.75, pz);
          g.add(pipe);
          for (let px = -8; px <= 8; px += 4) {
            const clamp = cyl(0.27, 0.27, 0.16, B('#64748b'), 12);
            clamp.rotation.z = Math.PI / 2;
            clamp.position.set(px, R.H - 0.75, pz);
            g.add(clamp);
          }
        }
        break;
      }
      case 'toolBay': {
        addProp('sAnvil', 9.8, 0, 7.2, { h: 1.15, ry: -0.6 });
        addProp('tGrind', 8.3, 0, 8.2, { h: 1.2, ry: 0.4 });
        addProp('toolchest', 10.4, 0, 8.4, { h: 1.0, ry: -1.4 });
        break;
      }
      case 'ingotRacks': {
        const pKey = b.prop || 'rGoldBig';
        addProp(pKey, 10.2, 0, -2.4, { h: 1.25 });
        addProp(pKey === 'rGoldBig' ? 'rIronStack' : pKey, 10.2, 0, -0.4, { h: 1.15 });
        addProp('rFuel', 10.2, 0, -4.4, { h: 1.05 });
        break;
      }
      case 'controlDesk': {
        addProp(b.prop || 'kScreen', -9.8, 0, 7.6, { h: 1.35, ry: 0.5 });
        addProp('kLight', -10.4, 0, 5.2, { h: 1.5 });
        addProp('extinguisher', -8.4, 0, 8.6, { h: 0.7 });
        break;
      }

      case 'castingBay':
      case 'resonatorChamber':
      case 'holoStage':
      case 'glassConservatory':
      case 'auroraCore':
      case 'singularityRing':
      case 'volcanicConduit':
      case 'biolumeCanopy':
      case 'grandOrrery':
      case 'mainframeCore': {
        g.add(makeSetpiece(b.kind, ax, az, isGhost, { M, B, G, ghostMat }));
        break;
      }

      default: {
        const b0 = box(1.2, 1.2, 1.2, M('#64748b')); b0.position.set(ax, 0.6, az); g.add(b0);
      }
    }
    return g;
  }

  // ---- High-Detail Studio Centerpiece Architectural Frame (Lathe Pedestal + Counter-Rotating Rings + Tube Conduits + Volumetric Light Beams) ----
  function addCenterpieceStudioFrame(g, bx, bz, isGhost, { M, B, G, ghostMat }, opts = {}) {
    const baseCol = opts.baseCol || '#0f172a';
    const trimCol = opts.trimCol || '#94a3b8';
    const accentCol = opts.accentCol || '#38bdf8';
    const ringCol2 = opts.ringCol2 || accentCol;
    const beamCol = opts.beamCol || accentCol;
    const pedRadius = opts.pedRadius || 3.05;
    const ringY = opts.ringY || 2.85;
    const ringR = opts.ringR || 2.05;
    const archH = opts.archH || 4.85;
    const latheSegs = opts.latheSegs || 28;

    // 1. Layered LatheGeometry sculpted pedestal (stepped skirt -> chamfer -> recessed glow channel -> upper deck)
    const r = pedRadius;
    const profile = [
      new THREE.Vector2(0.01, 0.0),
      new THREE.Vector2(r * 1.06, 0.0),
      new THREE.Vector2(r * 1.04, 0.14),
      new THREE.Vector2(r * 0.96, 0.18),
      new THREE.Vector2(r * 0.94, 0.36),
      new THREE.Vector2(r * 0.88, 0.42),
      new THREE.Vector2(r * 0.90, 0.56),
      new THREE.Vector2(r * 0.84, 0.64),
      new THREE.Vector2(0.01, 0.64),
    ];
    const pedMesh = new THREE.Mesh(new THREE.LatheGeometry(profile, latheSegs), M(baseCol, 0.36, 0.62));
    pedMesh.position.set(bx, 0, bz);
    // Recessed glowing energy collar ring + brushed upper trim ring on the pedestal
    const pedGlowRing = new THREE.Mesh(new THREE.TorusGeometry(r * 0.91, 0.055, 10, 36), G(accentCol, 1.35));
    pedGlowRing.rotation.x = Math.PI / 2;
    pedGlowRing.position.set(bx, 0.42, bz);
    const pedTrimRing = new THREE.Mesh(new THREE.TorusGeometry(r * 0.86, 0.045, 10, 36), B(trimCol));
    pedTrimRing.rotation.x = Math.PI / 2;
    pedTrimRing.position.set(bx, 0.64, bz);
    g.add(pedMesh, pedGlowRing, pedTrimRing);

    // 2. Multi-axis counter-rotating TorusGeometry energy rings
    const studioRings = [];
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.055, 12, 42), G(accentCol, 1.45));
    ringA.position.set(bx, ringY, bz);
    ringA.rotation.set(Math.PI / 4, 0, 0);
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(ringR + 0.36, 0.042, 12, 42), G(ringCol2, 1.3));
    ringB.position.set(bx, ringY, bz);
    ringB.rotation.set(-Math.PI / 3, Math.PI / 5, 0);
    g.add(ringA, ringB);
    studioRings.push(
      { mesh: ringA, rx: 0.72, ry: 0.95, rz: 0.38 },
      { mesh: ringB, rx: -0.58, ry: -0.82, rz: 0.64 }
    );

    // 3. 4 symmetrical TubeGeometry arched conduits with metallic anchor collars & glowing tips
    const archR = r * 0.88;
    const crownR = Math.max(0.72, ringR * 0.48);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const ca = Math.cos(a), sa = Math.sin(a);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(bx + ca * archR, 0.52, bz + sa * archR),
        new THREE.Vector3(bx + ca * (archR + 0.34), archH * 0.46, bz + sa * (archR + 0.34)),
        new THREE.Vector3(bx + ca * (archR * 0.68), archH * 0.88, bz + sa * (archR * 0.68)),
        new THREE.Vector3(bx + ca * crownR, archH, bz + sa * crownR),
      ]);
      const conduit = new THREE.Mesh(new THREE.TubeGeometry(curve, 22, 0.078, 10, false), B(trimCol));
      const innerStrip = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.032, 8, false), G(accentCol, 1.25));
      innerStrip.position.y = 0.03;
      const anchor = cyl(0.18, 0.24, 0.28, M(baseCol, 0.34, 0.68), 10);
      anchor.position.set(bx + ca * archR, 0.66, bz + sa * archR);
      const nodeOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), G(i % 2 ? ringCol2 : accentCol, 1.65));
      nodeOrb.position.set(bx + ca * crownR, archH, bz + sa * crownR);
      g.add(conduit, innerStrip, anchor, nodeOrb);
    }

    // 4. Vertical volumetric light beams (dual-layer translucent tapered shafts)
    const studioBeams = [];
    if (!isGhost) {
      const outerBeamMat = new THREE.MeshBasicMaterial({
        color: beamCol,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const outerBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.55, 5.2, 24, 1, true), outerBeamMat);
      outerBeam.position.set(bx, 3.25, bz);
      const innerBeamMat = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.10,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const innerBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.58, 5.2, 18, 1, true), innerBeamMat);
      innerBeam.position.set(bx, 3.25, bz);
      g.add(outerBeam, innerBeam);
      studioBeams.push(
        { mesh: outerBeam, mat: outerBeamMat, baseOp: 0.14, speed: 2.2 },
        { mesh: innerBeam, mat: innerBeamMat, baseOp: 0.10, speed: 3.1 }
      );
    } else {
      const ghostBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 1.35, 4.8, 16, 1, true), ghostMat);
      ghostBeam.position.set(bx, 3.05, bz);
      g.add(ghostBeam);
    }

    return { studioRings, studioBeams };
  }

  // ---- 10 High-Detail Multi-Part Studio Theme Centerpieces ----
  function makeSetpiece(kind, ax, az, isGhost, helpers) {
    const { M, B, G, ghostMat } = helpers;
    const g = new THREE.Group();
    const bx = ax, bz = az;

    switch (kind) {
      case 'castingBay': {
        // 🏭 Theme 1: Molten Casting Bay
        const { studioRings, studioBeams } = addCenterpieceStudioFrame(g, bx, bz, isGhost, helpers, {
          baseCol: '#1e293b', trimCol: '#94a3b8', accentCol: '#ff7a00', ringCol2: '#facc15', beamCol: '#ff9500',
          pedRadius: 3.1, ringY: 3.2, ringR: 2.15, archH: 5.15, latheSegs: 24,
        });
        const mold = box(3.4, 0.40, 1.45, M('#334155', 0.35, 0.68)); mold.position.set(bx, 0.84, bz + 0.15);
        const moldLiquid = box(2.95, 0.10, 1.02, G('#ff7a00', isGhost ? 0.5 : 1.55)); moldLiquid.position.set(bx, 1.06, bz + 0.15);
        const colL = box(0.46, 4.55, 0.46, B('#475569')); colL.position.set(bx - 2.45, 2.65, bz - 0.55);
        const colR = box(0.46, 4.55, 0.46, B('#475569')); colR.position.set(bx + 2.45, 2.65, bz - 0.55);
        const beam = box(5.5, 0.44, 0.62, M('#f59e0b', 0.32, 0.62)); beam.position.set(bx, 4.92, bz - 0.55);
        const beamTrim = box(5.6, 0.08, 0.68, B('#cbd5e1')); beamTrim.position.set(bx, 5.16, bz - 0.55);

        const ladlePivot = new THREE.Group();
        ladlePivot.position.set(bx, 3.65, bz - 0.15);
        const pot = cyl(0.92, 0.75, 1.35, M('#334155', 0.34, 0.72), 18);
        const potBand = cyl(0.95, 0.95, 0.14, B('#94a3b8'), 18); potBand.position.y = 0.22;
        const topGlow = cyl(0.84, 0.84, 0.12, G('#ff9500', 1.65), 18); topGlow.position.y = 0.64;
        ladlePivot.add(pot, potBand, topGlow);

        const stream = cyl(0.16, 0.24, 2.5, G('#ffae00', 1.95), 12);
        stream.position.set(bx, 2.15, bz + 0.15);
        if (!isGhost) stream.visible = false;

        g.add(mold, moldLiquid, colL, colR, beam, beamTrim, ladlePivot, stream);
        if (!isGhost) {
          const cl = new THREE.PointLight('#ff7a00', 3.6, 22);
          cl.position.set(bx, 2.6, bz + 0.6);
          g.add(cl);
          st.ladle = ladlePivot;
          st.pourStream = stream;
          st.moldGlow = moldLiquid;
          st.setpieceAnim = { kind: 'foundry', studioRings, studioBeams, light: cl };
        }
        break;
      }

      case 'resonatorChamber': {
        // 💎 Theme 2: Prismatic Resonator Chamber — amethyst crystal spire + orbiting shards
        const { studioRings, studioBeams } = addCenterpieceStudioFrame(g, bx, bz, isGhost, helpers, {
          baseCol: '#1e1b4b', trimCol: '#c4b5fd', accentCol: '#c084fc', ringCol2: '#22d3ee', beamCol: '#a855f7',
          pedRadius: 3.05, ringY: 2.85, ringR: 1.95, archH: 5.05, latheSegs: 12,
        });
        const ring = cyl(2.05, 2.05, 0.12, G('#c084fc', 1.35), 24); ring.position.set(bx, 0.68, bz);
        const spire = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), G('#a855f7', 1.6));
        spire.scale.set(0.85, 2.15, 0.85);
        spire.position.set(bx, 2.85, bz);
        const orbit = new THREE.Group();
        orbit.position.set(bx, 2.9, bz);
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.30, 0), G(i % 2 ? '#22d3ee' : '#e879f9', 1.55));
          shard.scale.set(0.7, 1.6, 0.7);
          shard.position.set(Math.cos(ang) * 1.85, (i % 2 ? 0.38 : -0.38), Math.sin(ang) * 1.85);
          orbit.add(shard);
        }
        const cap = cyl(1.9, 2.15, 0.28, M('#312e81', 0.34, 0.65), 12); cap.position.set(bx, 5.05, bz);
        const capRim = cyl(2.18, 2.18, 0.08, B('#c4b5fd'), 12); capRim.position.set(bx, 5.20, bz);
        g.add(ring, spire, orbit, cap, capRim);
        if (!isGhost) {
          const pl = new THREE.PointLight('#c084fc', 3.6, 24);
          pl.position.set(bx, 3.0, bz + 0.8);
          g.add(pl);
          st.setpieceAnim = { kind: 'crystal', spire, orbit, studioRings, studioBeams, light: pl };
        }
        break;
      }

      case 'holoStage': {
        // 🕹️ Theme 3: Holo-Stage Equalizer — pulsing neon equalizer bars & spinning holo-star
        const { studioRings, studioBeams } = addCenterpieceStudioFrame(g, bx, bz, isGhost, helpers, {
          baseCol: '#0f172a', trimCol: '#312e81', accentCol: '#ec4899', ringCol2: '#22d3ee', beamCol: '#ec4899',
          pedRadius: 3.1, ringY: 3.45, ringR: 2.15, archH: 5.1, latheSegs: 28,
        });
        const bars = [];
        const cols = ['#ec4899', '#f43f5e', '#facc15', '#22d3ee', '#a855f7'];
        for (let i = 0; i < 9; i++) {
          const bar = box(0.40, 2.2, 0.40, G(cols[i % cols.length], 1.45));
          bar.position.set(bx + (i - 4) * 0.56, 1.75, bz - 0.35);
          g.add(bar);
          bars.push({ mesh: bar, phase: i * 0.75 });
        }
        const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.66, 0), G('#facc15', 1.75));
        star.position.set(bx, 4.25, bz + 0.15);
        const archT = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.12, 10, 32, Math.PI), G('#22d3ee', 1.3));
        archT.position.set(bx, 2.75, bz - 0.65);
        g.add(star, archT);
        if (!isGhost) {
          const pl = new THREE.PointLight('#ec4899', 3.6, 24);
          pl.position.set(bx, 3.0, bz + 1.0);
          g.add(pl);
          st.setpieceAnim = { kind: 'arcade', bars, star, studioRings, studioBeams, light: pl };
        }
        break;
      }

      case 'glassConservatory': {
        // 🌿 Theme 4: Floating Glass Conservatory — lush greenery & sunlit glass dome + pollen motes
        const { studioRings, studioBeams } = addCenterpieceStudioFrame(g, bx, bz, isGhost, helpers, {
          baseCol: '#334155', trimCol: '#d97706', accentCol: '#4ade80', ringCol2: '#fef08a', beamCol: '#fef08a',
          pedRadius: 3.12, ringY: 2.95, ringR: 2.35, archH: 5.05, latheSegs: 28,
        });
        const lawn = cyl(2.45, 2.45, 0.10, M('#16a34a', 0.78, 0.06), 24); lawn.position.set(bx, 0.68, bz);
        const trunk = cyl(0.26, 0.40, 2.1, M('#78350f', 0.82, 0.08), 10); trunk.position.set(bx, 1.74, bz);
        const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(1.42, 1), M('#22c55e', 0.65, 0.1));
        canopy.position.set(bx, 3.14, bz);
        const domeMat = isGhost ? ghostMat : new THREE.MeshStandardMaterial({ color: '#bae6fd', transparent: true, opacity: 0.22, roughness: 0.08, metalness: 0.22, depthWrite: false });
        const dome = new THREE.Mesh(new THREE.SphereGeometry(2.55, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
        dome.position.set(bx, 0.68, bz);
        const motes = new THREE.Group();
        motes.position.set(bx, 2.65, bz);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const m = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), G('#fef08a', 1.8));
          m.position.set(Math.cos(a) * 1.72, Math.sin(i * 1.7) * 0.6, Math.sin(a) * 1.72);
          motes.add(m);
        }
        g.add(lawn, trunk, canopy, dome, motes);
        if (!isGhost) {
          const pl = new THREE.PointLight('#fef08a', 3.5, 24);
          pl.position.set(bx, 4.2, bz + 0.6);
          g.add(pl);
          st.setpieceAnim = { kind: 'garden', canopy, motes, studioRings, studioBeams, light: pl };
        }
        break;
      }

      case 'auroraCore': {
        // ❄️ Theme 5: Aurora Cryo-Core — frosted crystal core & waving aurora beams
        const { studioRings, studioBeams } = addCenterpieceStudioFrame(g, bx, bz, isGhost, helpers, {
          baseCol: '#0f2942', trimCol: '#7dd3fc', accentCol: '#38bdf8', ringCol2: '#2dd4bf', beamCol: '#67e8f9',
          pedRadius: 3.05, ringY: 2.65, ringR: 2.1, archH: 5.05, latheSegs: 16,
        });
        const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 0), G('#38bdf8', 1.65));
        core.position.set(bx, 2.55, bz);
        const ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.10, 12, 28), G('#67e8f9', 1.35));
        ring1.position.set(bx, 2.55, bz);
        const ring2 = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.08, 12, 28), G('#2dd4bf', 1.25));
        ring2.position.set(bx, 2.55, bz);
        ring2.rotation.x = Math.PI / 3;
        const curtains = [];
        for (let i = 0; i < 3; i++) {
          const cMat = isGhost ? ghostMat : new THREE.MeshBasicMaterial({ color: i === 1 ? '#34d399' : '#38bdf8', transparent: true, opacity: 0.30, side: THREE.DoubleSide, depthWrite: false });
          const cur = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1.5), cMat);
          cur.position.set(bx + (i - 1) * 0.4, 4.75, bz - 0.5 + i * 0.45);
          g.add(cur);
          curtains.push({ mesh: cur, phase: i * 1.4 });
        }
        g.add(core, ring1, ring2);
        if (!isGhost) {
          const pl = new THREE.PointLight('#38bdf8', 3.6, 24);
          pl.position.set(bx, 3.0, bz + 0.8);
          g.add(pl);
          st.setpieceAnim = { kind: 'ice', core, ring1, ring2, curtains, studioRings, studioBeams, light: pl };
        }
        break;
      }

      case 'singularityRing': {
        // ⚡ Theme 6: Singularity Containment Ring — 3 spinning gyroscopic rings around a pulsing core
        const { studioRings, studioBeams } = addCenterpieceStudioFrame(g, bx, bz, isGhost, helpers, {
          baseCol: '#111827', trimCol: '#facc15', accentCol: '#facc15', ringCol2: '#38bdf8', beamCol: '#fef08a',
          pedRadius: 3.1, ringY: 2.9, ringR: 2.45, archH: 5.15, latheSegs: 28,
        });
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.76, 20, 16), G('#fef08a', 1.85));
        orb.position.set(bx, 2.9, bz);
        const r1 = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.10, 12, 32), G('#facc15', 1.5)); r1.position.set(bx, 2.9, bz);
        const r2 = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.09, 12, 32), G('#38bdf8', 1.4)); r2.position.set(bx, 2.9, bz);
        const r3 = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.08, 12, 32), G('#f43f5e', 1.35)); r3.position.set(bx, 2.9, bz);
        g.add(orb, r1, r2, r3);
        if (!isGhost) {
          const pl = new THREE.PointLight('#facc15', 3.8, 26);
          pl.position.set(bx, 2.9, bz + 0.9);
          g.add(pl);
          st.setpieceAnim = { kind: 'quantum', orb, r1, r2, r3, studioRings, studioBeams, light: pl };
        }
        break;
      }

      case 'volcanicConduit': {
        // 🌋 Theme 7: Magma Forge — glowing magma pillar & rising lava rings
        const { studioRings, studioBeams } = addCenterpieceStudioFrame(g, bx, bz, isGhost, helpers, {
          baseCol: '#2b1412', trimCol: '#475569', accentCol: '#f97316', ringCol2: '#ef4444', beamCol: '#f97316',
          pedRadius: 3.1, ringY: 2.85, ringR: 2.05, archH: 5.1, latheSegs: 16,
        });
        const pillar = cyl(0.68, 0.85, 4.35, G('#f97316', 1.8), 16); pillar.position.set(bx, 2.88, bz);
        const core = cyl(0.38, 0.48, 4.55, G('#fef08a', 2.0), 12); core.position.set(bx, 2.92, bz);
        const rings = [];
        for (let i = 0; i < 3; i++) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(1.48 + i * 0.22, 0.10, 10, 28), G(i % 2 ? '#facc15' : '#ef4444', 1.55));
          ring.rotation.x = Math.PI / 2;
          ring.position.set(bx, 1.4 + i * 1.2, bz);
          g.add(ring);
          rings.push({ mesh: ring, phase: i * 2.1, baseY: 1.4 + i * 1.2 });
        }
        g.add(pillar, core);
        if (!isGhost) {
          const pl = new THREE.PointLight('#f97316', 3.8, 25);
          pl.position.set(bx, 3.0, bz + 0.9);
          g.add(pl);
          st.setpieceAnim = { kind: 'magma', pillar, rings, studioRings, studioBeams, light: pl };
        }
        break;
      }

      case 'biolumeCanopy': {
        // 🍄 Theme 8: Biolume Grotto — giant glowing mushroom tree & floating spores
        const { studioRings, studioBeams } = addCenterpieceStudioFrame(g, bx, bz, isGhost, helpers, {
          baseCol: '#115e59', trimCol: '#5eead4', accentCol: '#2dd4bf', ringCol2: '#c084fc', beamCol: '#2dd4bf',
          pedRadius: 3.08, ringY: 2.75, ringR: 2.25, archH: 5.05, latheSegs: 24,
        });
        const stalk = cyl(0.42, 0.68, 2.75, M('#99f6e4', 0.45, 0.25), 14); stalk.position.set(bx, 1.9, bz);
        const gills = cyl(2.1, 0.48, 0.45, G('#2dd4bf', 1.45), 18); gills.position.set(bx, 3.28, bz);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(2.3, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), M('#0d9488', 0.4, 0.3));
        cap.scale.set(1, 0.68, 1);
        cap.position.set(bx, 3.38, bz);
        const capGroup = new THREE.Group();
        capGroup.position.set(bx, 3.38, bz);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const spot = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), G(i % 2 ? '#c084fc' : '#5eead4', 1.65));
          spot.position.set(Math.cos(a) * 1.42, 0.95, Math.sin(a) * 1.42);
          capGroup.add(spot);
        }
        const spores = new THREE.Group();
        spores.position.set(bx, 2.6, bz);
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          const sp = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), G(i % 2 ? '#5eead4' : '#e879f9', 1.85));
          sp.position.set(Math.cos(a) * (1.4 + (i % 3) * 0.45), (i % 4 - 1.5) * 0.6, Math.sin(a) * (1.4 + (i % 3) * 0.45));
          spores.add(sp);
        }
        g.add(stalk, gills, cap, capGroup, spores);
        if (!isGhost) {
          const pl = new THREE.PointLight('#2dd4bf', 3.6, 25);
          pl.position.set(bx, 3.2, bz + 0.9);
          g.add(pl);
          st.setpieceAnim = { kind: 'biolume', capGroup, spores, studioRings, studioBeams, light: pl };
        }
        break;
      }

      case 'grandOrrery': {
        // ⚙️ Theme 9: Clockwork Spire — giant meshing brass gears & orbiting planets
        const { studioRings, studioBeams } = addCenterpieceStudioFrame(g, bx, bz, isGhost, helpers, {
          baseCol: '#451a03', trimCol: '#f59e0b', accentCol: '#fbbf24', ringCol2: '#38bdf8', beamCol: '#fbbf24',
          pedRadius: 3.12, ringY: 3.25, ringR: 2.35, archH: 5.15, latheSegs: 24,
        });
        const gears = [];
        const mkGear = (rad, x, y, z, col, speed) => {
          const gg = new THREE.Group();
          gg.position.set(x, y, z);
          const disc = cyl(rad, rad, 0.16, B(col), 16);
          const hub = cyl(rad * 0.3, rad * 0.3, 0.24, G('#fef08a', 1.2), 12);
          gg.add(disc, hub);
          for (let t = 0; t < 8; t++) {
            const a = (t / 8) * Math.PI * 2;
            const tooth = box(0.24, 0.16, 0.24, B(col));
            tooth.position.set(Math.cos(a) * (rad + 0.08), 0, Math.sin(a) * (rad + 0.08));
            tooth.rotation.y = -a;
            gg.add(tooth);
          }
          g.add(gg);
          gears.push({ mesh: gg, speed });
        };
        mkGear(1.12, bx - 1.12, 0.85, bz + 0.15, '#d97706', 1.2);
        mkGear(0.92, bx + 1.02, 0.85, bz - 0.15, '#f59e0b', -1.45);
        mkGear(0.74, bx, 1.15, bz - 0.85, '#b45309', 1.8);

        const spire = cyl(0.18, 0.28, 2.4, B('#d97706'), 12); spire.position.set(bx, 1.85, bz);
        const sun = new THREE.Mesh(new THREE.SphereGeometry(0.58, 16, 14), G('#fbbf24', 1.9)); sun.position.set(bx, 3.25, bz);
        const orrery = new THREE.Group();
        orrery.position.set(bx, 3.25, bz);
        const pCols = ['#38bdf8', '#f43f5e', '#4ade80'];
        for (let i = 0; i < 3; i++) {
          const rad = 1.12 + i * 0.52;
          const track = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.035, 8, 32), B('#f59e0b'));
          track.rotation.x = Math.PI / 2;
          const arm = new THREE.Group();
          const planet = new THREE.Mesh(new THREE.SphereGeometry(0.20 + i * 0.04, 12, 10), G(pCols[i], 1.45));
          planet.position.set(rad, (i - 1) * 0.22, 0);
          arm.add(planet);
          orrery.add(track, arm);
          gears.push({ mesh: arm, speed: (1.5 - i * 0.35) * (i % 2 ? -1 : 1) });
        }
        g.add(spire, sun, orrery);
        if (!isGhost) {
          const pl = new THREE.PointLight('#fbbf24', 3.6, 25);
          pl.position.set(bx, 3.4, bz + 0.9);
          g.add(pl);
          st.setpieceAnim = { kind: 'clockwork', gears, sun, studioRings, studioBeams, light: pl };
        }
        break;
      }

      case 'mainframeCore': {
        // 🌐 Theme 10: Cyber Vault — hovering holographic cube matrix & rising data streams
        const { studioRings, studioBeams } = addCenterpieceStudioFrame(g, bx, bz, isGhost, helpers, {
          baseCol: '#0c192c', trimCol: '#38bdf8', accentCol: '#06b6d4', ringCol2: '#a855f7', beamCol: '#22d3ee',
          pedRadius: 3.1, ringY: 2.88, ringR: 2.2, archH: 5.15, latheSegs: 16,
        });
        const outerMat = isGhost ? ghostMat : new THREE.MeshBasicMaterial({ color: '#22d3ee', wireframe: true });
        const outerCube = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.9, 1.9), outerMat);
        outerCube.position.set(bx, 2.88, bz);
        const innerCube = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.95), G('#a855f7', 1.75));
        innerCube.position.set(bx, 2.88, bz);
        const subCubes = new THREE.Group();
        subCubes.position.set(bx, 2.88, bz);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const sc = box(0.30, 0.30, 0.30, G(i % 2 ? '#22d3ee' : '#4ade80', 1.55));
          sc.position.set(Math.cos(a) * 1.85, Math.sin(i * 1.5) * 0.72, Math.sin(a) * 1.85);
          subCubes.add(sc);
        }
        const streams = [];
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
          const sx = bx + Math.cos(a) * 2.25;
          const sz = bz + Math.sin(a) * 2.25;
          const pulse = box(0.28, 0.62, 0.28, G(i % 2 ? '#06b6d4' : '#4ade80', 1.8)); pulse.position.set(sx, 1.2, sz);
          g.add(pulse);
          streams.push({ mesh: pulse, phase: i * 1.5 });
        }
        g.add(outerCube, innerCube, subCubes);
        if (!isGhost) {
          const pl = new THREE.PointLight('#06b6d4', 3.8, 26);
          pl.position.set(bx, 3.0, bz + 1.0);
          g.add(pl);
          st.setpieceAnim = { kind: 'cyber', outerCube, innerCube, subCubes, streams, studioRings, studioBeams, light: pl };
        }
        break;
      }

      default: {
        const b0 = box(1.2, 1.2, 1.2, M('#64748b')); b0.position.set(bx, 0.6, bz); g.add(b0);
      }
    }
    return g;
  }

  // ---- Hot-swap mounted floor structures seamlessly when async .glb models finish loading ----
  function rebuildStructures() {
    if (st.mountedFloor < 0 || (!st.inPads && !st.embedded)) return;
    const th = activeTheme();
    while (builtGroup.children.length) builtGroup.remove(builtGroup.children[0]);
    while (ghostGroup.children.length) ghostGroup.remove(ghostGroup.children[0]);
    st.builtMeshes.clear();
    st.ghostMeshes.clear();
    st.spinners = [];
    st.stamps = [];
    st.furnaceLight = null;
    st.ladle = null;
    st.pourStream = null;
    st.moldGlow = null;
    st.setpieceAnim = null;

    for (const pad of th.pads) {
      if (st.owned.has(pad.id)) {
        const g = makeStructure(pad, false);
        builtGroup.add(g);
        st.builtMeshes.set(pad.id, { group: g, bornAt: 0 });
      }
    }
  }

  // ---- Build or sync all owned structures and unlocked buy pads for the active floor ----
  function syncScene(popId) {
    const th = activeTheme();
    const meta = st.themeMeta || PADS.floorMeta(st.floor);

    // Stream-swap floor 3D meshes cleanly whenever floor changes!
    if (st.mountedFloor !== st.floor) {
      clearFloorScene();
      buildBaseRoom(th, meta);
      st.mountedFloor = st.floor;
    }

    // 1. Mount any newly owned structures
    for (const pad of th.pads) {
      if (st.owned.has(pad.id) && !st.builtMeshes.has(pad.id)) {
        const g = makeStructure(pad, false);
        const bornAt = popId === pad.id ? performance.now() : 0;
        if (bornAt) g.scale.setScalar(0.05);
        builtGroup.add(g);
        st.builtMeshes.set(pad.id, { group: g, bornAt });
      }
      if (st.owned.has(pad.id) && st.ghostMeshes.has(pad.id)) {
        ghostGroup.remove(st.ghostMeshes.get(pad.id));
        st.ghostMeshes.delete(pad.id);
      }
    }
    for (const [id, entry] of st.builtMeshes) {
      if (!st.owned.has(id)) {
        builtGroup.remove(entry.group);
        st.builtMeshes.delete(id);
      }
    }

    // 2. Sync unlocked buy pads + edge-trigger protection for newly unlocked pads
    const unlocked = new Set(st.viewOnly ? [] : PADS.availablePads(st.owned, st.themeId).map((p) => p.id));
    for (const id of unlocked) {
      const pad = PADS.padById(id, st.themeId);
      const dist = Math.hypot(st.x - pad.pos[0], st.z - pad.pos[1]);
      if (!st.prevUnlocked.has(id) && dist < 1.85) st.blockedPads.add(id);
    }
    st.prevUnlocked = unlocked;

    for (const [id, pm] of st.padMeshes) {
      if (!unlocked.has(id)) {
        if (pm.label && pm.label.material) {
          if (pm.label.material.map) pm.label.material.map.dispose();
          pm.label.material.dispose();
        }
        padGroup.remove(pm.group);
        st.padMeshes.delete(id);
      }
    }

    for (const id of unlocked) {
      const pad = PADS.padById(id, st.themeId);
      const cost = PADS.padCost(pad, st.floor, st.trait);
      const affordable = st.cash + 1e-6 >= cost;
      const deltaTxt = describePadGain(pad);
      const perkTxt = describePadPerk(pad);
      const key = `${affordable ? 1 : 0}|${cost}|${deltaTxt}|${perkTxt}`;
      let pm = st.padMeshes.get(id);
      if (!pm) {
        const g = new THREE.Group();
        g.position.set(pad.pos[0], 0, pad.pos[1]);
        // Stepped studio anodized plinth + chunky raised 3D step-on button cap (zero z-fighting)
        const base = box(2.12, 0.06, 2.12, satin('#0f172a'));
        base.position.y = 0.03;
        const plate = box(1.66, 0.10, 1.66, accentGlow(affordable ? '#22c55e' : '#d97706', affordable ? 0.65 : 0.45));
        plate.position.y = 0.11;
        const cornerMat = brushed('#94a3b8');
        for (const cx of [-0.94, 0.94]) {
          for (const cz of [-0.94, 0.94]) {
            const cap = box(0.20, 0.08, 0.20, cornerMat);
            cap.position.set(cx, 0.04, cz);
            g.add(cap);
          }
        }
        const ring = new THREE.Mesh(new THREE.RingGeometry(1.04, 1.22, 32), glowDecal(affordable ? '#4ade80' : '#f59e0b', 1.1));
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.085;
        const beacon = cyl(0.52, 0.74, 2.1, new THREE.MeshBasicMaterial({ color: '#4ade80', transparent: true, opacity: 0.10, depthWrite: false, side: THREE.DoubleSide }), 20, true);
        beacon.position.y = 1.12;
        beacon.visible = affordable;
        const label = makePadLabel(pad, cost, affordable, deltaTxt, perkTxt);
        label.position.set(0, 1.80, 0);
        g.add(base, plate, ring, beacon, label);
        padGroup.add(g);
        pm = { group: g, plate, ring, beacon, label, lastKey: key, pad, cost };
        st.padMeshes.set(id, pm);
      } else if (pm.lastKey !== key) {
        pm.cost = cost;
        pm.plate.material.color.set(affordable ? '#22c55e' : '#d97706');
        if (pm.plate.material.emissive) pm.plate.material.emissive.set(affordable ? '#22c55e' : '#d97706');
        pm.ring.material.color.set(affordable ? '#4ade80' : '#f59e0b');
        pm.beacon.visible = affordable;
        pm.group.remove(pm.label);
        if (pm.label.material.map) pm.label.material.map.dispose();
        pm.label.material.dispose();
        pm.label = makePadLabel(pad, cost, affordable, deltaTxt, perkTxt);
        pm.label.position.set(0, 1.80, 0);
        pm.group.add(pm.label);
        pm.lastKey = key;
      }
    }

    // 3. Elevator glow state, hide cold outlines once built & sync 3D Robot Squad
    const elevCol = st.complete ? '#facc15' : (st.unlockedFloors > 1 ? '#38bdf8' : '#475569');
    for (const m of st.elevGlowMeshes) m.color.set(elevCol);
    for (const [k, g] of st.coldOutlines) g.visible = !st.owned.has(k);
    syncRobotSquad();
    syncKioskCapsules();
    syncTrophyCase();

    updateHud();
    renderFloorPicker();
  }

  function updateHud() {
    if (st.viewOnly) return;   /* FUN-I: a visitor's view of someone else's floor has no HUD */
    ensureHud();
    if (!st.hud) return;

    if (!st.inPads && !st.embedded) {
      st.hud.tip.classList.add('hidden');
      if (st.hud.nextEta) st.hud.nextEta.classList.add('hidden');
      st.hud.picker.classList.add('hidden');
      st.hud.roboBox.classList.add('hidden');
      if (st.hud.focusBox) {
        st.hud.focusBox.classList.add('hidden');
        st.hud.focusBox.classList.remove('modal-hidden');
      }
      return;
    }

    const modalUp = !!(ctx.modalOpen && ctx.modalOpen());
    if (st.hud.focusBox) st.hud.focusBox.classList.toggle('modal-hidden', modalUp);
    updateNextEta(modalUp);
    if (modalUp) {
      st.hud.tip.classList.add('hidden');
      return;
    }

    // Touch / proximity action button
    if (st.nearTrophy) {
      const tr = st.trophy;
      const icons = tr && Array.isArray(tr.mutations)
        ? tr.mutations.map((id) => (PADS.MUTATION_BY_ID[id] ? PADS.MUTATION_BY_ID[id].icon : '')).join('')
        : '';
      st.hud.actBtn.textContent = tr ? `🏆 Replay Trophy ${icons} ×${tr.mult} (E)` : '🏆 Lobby Trophy Case (E)';
      st.hud.actBtn.className = 'ph-btn elev';
      st.hud.actBtn.disabled = false;
      st.hud.tip.classList.remove('hidden');
    } else if (st.nearKiosk) {
      const rb = st.robots;
      const draftTag = rb && ((rb.pendingDraft && rb.pendingDraft.length) || rb.draftsAvailable > 0) ? ' · 🎴 Perk Draft!' : '';
      const eqTxt = rb ? ` (${rb.equipped.length}/${rb.slots})` : '';
      st.hud.actBtn.textContent = `🤖 Robot & Tower Kiosk${eqTxt}${draftTag}`;
      st.hud.actBtn.className = 'ph-btn robo';
      st.hud.actBtn.disabled = false;
      st.hud.tip.classList.remove('hidden');
    } else if (st.nearElev && st.complete && st.floor + 1 < st.unlockedFloors) {
      const nextMeta = PADS.floorMeta(st.floor + 1);
      const nextTh = PADS.THEMES[nextMeta.themeId];
      const nextTr = PADS.floorTrait ? PADS.floorTrait(st.floor + 1, st.traitSeed) : null;
      const trTag = nextTr ? ` · ${nextTr.icon} ${nextTr.short}` : '';
      st.hud.actBtn.textContent = `🛗 Ride Upstairs → Floor ${st.floor + 2} (${nextTh.icon} ${nextTh.name}${trTag})`;
      st.hud.actBtn.className = 'ph-btn elev';
      st.hud.actBtn.disabled = false;
      st.hud.tip.classList.remove('hidden');
    } else if (st.nearElev && st.unlockedFloors > 1) {
      st.hud.actBtn.textContent = '🛗 Elevator · Switch Floor';
      st.hud.actBtn.className = 'ph-btn elev';
      st.hud.actBtn.disabled = false;
      st.hud.tip.classList.remove('hidden');
    } else if (st.nearElev && st.complete) {
      st.hud.actBtn.textContent = '★ Floor Complete — Take Elevator Out';
      st.hud.actBtn.className = 'ph-btn elev';
      st.hud.actBtn.disabled = false;
      st.hud.tip.classList.remove('hidden');
    } else if (st.nearPad) {
      const p = st.nearPad;
      const cost = PADS.padCost(p, st.floor, st.trait);
      const can = st.cash + 1e-6 >= cost;
      st.hud.actBtn.textContent = (can ? 'Buy ' : 'Need $' + fmt(cost) + ' · ') + p.label + (can ? ' · $' + fmt(cost) : '');
      st.hud.actBtn.className = 'ph-btn buy';
      st.hud.actBtn.disabled = !can;
      st.hud.tip.classList.remove('hidden');
    } else {
      st.hud.tip.classList.add('hidden');
    }
  }

  function attemptBuy(id) {
    const now = performance.now();
    if (now - (st.buyInFlight.get(id) || 0) < 700) return;
    st.buyInFlight.set(id, now);
    send({ t: 'padMove', x: st.x, z: st.z });
    send({ t: 'padBuy', id });
  }

  // ---- Theme-specific moving items along the conveyor belt ----
  const ORE_GEOS = {
    rock: new THREE.DodecahedronGeometry(0.22, 0),
    crystal: new THREE.OctahedronGeometry(0.24, 0),
    token: new THREE.CylinderGeometry(0.22, 0.22, 0.09, 12),
    bloom: new THREE.DodecahedronGeometry(0.21, 1),
    ice: new THREE.IcosahedronGeometry(0.23, 0),
    orb: new THREE.SphereGeometry(0.20, 10, 8),
    lava: new THREE.DodecahedronGeometry(0.23, 0),
    spore: new THREE.SphereGeometry(0.21, 10, 8),
    gear: new THREE.CylinderGeometry(0.22, 0.22, 0.10, 8),
    cube: new THREE.BoxGeometry(0.30, 0.30, 0.30),
  };
  const STAGE1_GEO = new THREE.BoxGeometry(0.42, 0.16, 0.24);
  const oreMatsCache = new Map();
  function oreMatsFor(themeId) {
    if (oreMatsCache.has(themeId)) return oreMatsCache.get(themeId);
    const pal = (PADS.THEMES[themeId] || PADS.THEMES.foundry).palette;
    const entry = {
      geo: ORE_GEOS[pal.oreShape] || ORE_GEOS.rock,
      raw: std(pal.oreRaw, 0.65, 0.45),
      stage1: glow(pal.oreStage1, 1.7),
      stage2: glow(pal.oreStage2, 1.5),
    };
    oreMatsCache.set(themeId, entry);
    return entry;
  }

  const mutOreMats = {
    frozen: glow('#38bdf8', 1.85),
    molten: glow('#f97316', 1.95),
    prismatic: glow('#e879f9', 2.1),
  };
  const feverOreMat = glow('#fde047', 2.25);

  // FUN-H: the chosen CHOICE machine is easy to spot: a glow ring at its foot and its next item growing on top.
  // The other CHOICE machine idles a little smaller. Rebuilt only when floor, way or built machines change.
  // Finished products then fly over the machines into the collector (on a full floor the machines hide most of the belt).
  const wayGroup = new THREE.Group(); let wayKey = '', wayRing = null, wayItem = null, wayPads = null;
  const flights = [];
  function launchProduct(look, lane, lanes) {
    if (!wayItem || !st.way || flights.length >= 14) return;
    const mesh = new THREE.Mesh(wayItem.geometry, wayItem.material), z = lanes > 1 ? (lane - (lanes - 1) / 2) * 0.7 : 0;
    mesh.position.copy(wayItem.position); wayGroup.add(mesh);
    flights.push({ mesh, u: 0, z, size: 1.3 * look.size * (look.vary ? 0.55 + Math.random() * 0.95 : 1) });
  }
  function tickFlights(dt, t, look) {
    const x0 = wayItem.position.x, run = 7.6 - x0, v = 4.2 * (look.speed || 1) * (look.tick ? (t % look.tick < look.tick * 0.4 ? 2.5 : 0) : 1);
    for (let i = flights.length - 1; i >= 0; i--) {
      const o = flights[i]; o.u += (v * dt) / run;
      if (o.u >= 1) { wayGroup.remove(o.mesh); flights.splice(i, 1); continue; }
      const arc = Math.sin(o.u * Math.PI) * 0.5 + (look.bob ? Math.abs(Math.sin(o.u * 12)) * look.bob * 2 : 0);
      o.mesh.position.set(x0 + run * o.u, 4.1 - 1.1 * o.u * o.u + arc, wayItem.position.z + o.z);
      o.mesh.scale.setScalar(o.size * (look.grow ? 1 - look.grow * 0.6 * (1 - o.u) : 1));
      o.mesh.rotation.y += dt * (1 + (look.spin || 0));
    }
  }
  const WAY_LOOK0 = { size: 1, rate: 1, speed: 1 };
  function wayLook() { return (st.way && PADS.WAYS[st.themeId][st.way].look) || WAY_LOOK0; }
  function tickWay(dt, t, look) {
    const key = `${st.mountedFloor}:${st.themeId}:${st.way}:${st.builtMeshes.size}`;
    if (key !== wayKey) {
      wayKey = key;
      if (wayGroup.parent !== root) root.add(wayGroup);
      while (wayGroup.children.length) wayGroup.remove(wayGroup.children[0]);
      if (wayRing) wayRing.geometry.dispose();
      flights.length = 0;
      wayRing = wayItem = wayPads = null;
      if (!st.way) return;
      wayPads = activeTheme().pads.filter((p) => p.group === 'opening');
      if (st.way === 'b') wayPads.reverse();
      const at = wayPads[0].build.at, mats = oreMatsFor(st.themeId);
      if (!st.owned.has(wayPads[0].id)) { wayPads = null; return; }
      wayRing = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.06, 8, 40), mats.stage1);
      wayRing.rotation.x = Math.PI / 2; wayRing.position.set(at[0], 0.16, at[1]);
      wayItem = new THREE.Mesh(mats.geo, mats.stage1);
      wayItem.position.set(at[0], 4.3, at[1]);
      wayGroup.add(wayRing, wayItem);
    }
    wayGroup.visible = true;
    if (!wayItem) return;
    tickFlights(dt, t, look);
    const u = Math.min(1, st.oreSpawnAcc / Math.max(1, look.burst || 1));
    wayItem.scale.setScalar((0.35 + 0.65 * u) * (1.1 + look.size * 0.8));
    wayItem.rotation.y += dt * (0.6 + (look.spin || 0));
    wayRing.scale.setScalar(1 + 0.05 * Math.sin(t * 3));
    const on = st.builtMeshes.get(wayPads[0].id), off = st.builtMeshes.get(wayPads[1].id);
    if (on && !on.bornAt) on.group.scale.y = 1 + 0.05 * u;
    if (off && !off.bornAt) off.group.scale.y = 0.86;
  }

  function tickOres(dt, t) {
    const th = activeTheme();
    const bd = PADS.incomeBreakdown(st.owned, st.themeId, st.floor, activeExtraMult(), st.trait);
    if (!bd.belt || bd.rate <= 0) {
      wayGroup.visible = false;
      while (st.ores.length) { oreGroup.remove(st.ores.pop().mesh); }
      return;
    }
    // Prismatic shimmer hue cycle
    if (mutOreMats.prismatic && mutOreMats.prismatic.color && typeof t === 'number') {
      mutOreMats.prismatic.color.setHSL((t * 0.55) % 1, 0.92, 0.64);
      if (mutOreMats.prismatic.emissive) mutOreMats.prismatic.emissive.setHSL((t * 0.55) % 1, 0.92, 0.58);
    }
    // Rainbow Hyper-Fever golden/rainbow shimmer
    if (st.feverActive && feverOreMat && feverOreMat.color && typeof t === 'number') {
      const hue = (t * 0.85) % 1;
      feverOreMat.color.setHSL(hue, 0.96, 0.66);
      if (feverOreMat.emissive) feverOreMat.emissive.setHSL((hue + 0.08) % 1, 1.0, 0.56);
      feverOreMat.emissiveIntensity = 2.0 + Math.sin(t * 10) * 0.45;
    }

    const dropperXs = [];
    let hasTurbo = false, hasProc = false, hasUpgrader = false;
    for (const pad of th.pads) {
      if (!st.owned.has(pad.id)) continue;
      if (pad.kind === 'dropper' && pad.build && pad.build.at) dropperXs.push(pad.build.at[0]);
      if (pad.build && pad.build.kind === 'turboBelt') hasTurbo = true;
      if (pad.kind === 'furnace') hasProc = true;
      if (pad.kind === 'upgrader') hasUpgrader = true;
    }

    const mats = oreMatsFor(st.themeId);
    const effRate = bd.effectiveRate || bd.rate;
    const feverSpawnMult = (st.feverActive ? 1.5 : 1.0) * (st.focus === 'overdrive' ? 1.3 : 1.0);   // FUN-C: Overdrive belts run visibly hotter
    // FUN-H: the way decides how the belt looks (only looks: the server pays the same income either way)
    const look = wayLook(), lanes = look.lanes || 1, burst = look.burst || 1;
    const maxOres = (st.feverActive ? 26 : 18) + (look.rate > 1.5 ? 10 : 0);
    st.oreSpawnAcc = Math.min(burst + 2, st.oreSpawnAcc + dt * Math.min(5.0, effRate) * feverSpawnMult * look.rate);
    if (st.oreSpawnAcc >= burst) st.oreBurst = burst;
    tickWay(dt, t, look);
    while (st.oreBurst > 0 && st.oreSpawnAcc >= 1 && st.ores.length < maxOres && dropperXs.length) {
      const sx = burst > 1 ? dropperXs[0] + 0.62 * Math.floor((burst - st.oreBurst) / lanes) : dropperXs[Math.floor(Math.random() * dropperXs.length)];
      st.oreSpawnAcc -= 1; st.oreBurst -= 1;
      const lane = lanes > 1 ? (st.oreLane = ((st.oreLane || 0) + 1) % lanes) : 0;
      launchProduct(look, lane, lanes);
      if (st.ores.some((o) => o.lane === lane && Math.abs(o.x - sx) < (burst > 1 ? 0.4 : 0.7 * Math.min(1.5, look.size)))) continue;
      const mutLuck = st.trait && st.trait.effect && st.trait.effect.mutLuck ? st.trait.effect.mutLuck : 0;
      const mut = PADS.rollOreMutations ? PADS.rollOreMutations(st.themeId, undefined, mutLuck) : null;
      let initMat = st.feverActive ? feverOreMat : mats.raw;
      if (mut && mut.mutated) {
        initMat = mut.ids.includes('prismatic') ? mutOreMats.prismatic
          : mut.ids.includes('molten') ? mutOreMats.molten : mutOreMats.frozen;
      }
      const mesh = new THREE.Mesh(mats.geo, initMat);
      if (mut && mut.mutated) mesh.scale.setScalar(mut.ids.length >= 2 ? 1.32 : 1.18);
      else if (st.feverActive) mesh.scale.setScalar(1.12);
      const size = look.size * (look.vary ? 0.55 + Math.random() * 0.95 : 1), z = lanes > 1 ? (lane - (lanes - 1) / 2) * (0.8 / (lanes - 1)) : (Math.random() - 0.5) * 0.35 / Math.max(1, size);
      const y = 0.60 + 0.18 * size + (st.ores.length % 5) * 0.005;
      mesh.position.set(sx, y, z);
      oreGroup.add(mesh);
      st.ores.push({ mesh, x: sx, y, size, lane, stage1: false, stage2: false, mut, feverLit: st.feverActive });
    }
    const speed = (hasTurbo ? 3.8 : 2.5) * (1 + (bd.speedBonus || 0)) * (st.feverActive ? 2.0 : 1.0) * (look.speed || 1)
      * (look.tick ? (t % look.tick < look.tick * 0.4 ? 2.5 : 0) : 1);   // tick: stop-and-go like a clock
    for (let i = st.ores.length - 1; i >= 0; i--) {
      const o = st.ores[i];
      o.x += speed * dt;
      o.mesh.position.x = o.x;
      const grown = look.grow ? 1 - look.grow * 0.7 * Math.max(0, Math.min(1, (6 - o.x) / 13)) : 1;
      o.mesh.scale.setScalar(o.size * grown * (o.mut && o.mut.mutated ? (o.mut.ids.length >= 2 ? 1.32 : 1.18) : st.feverActive ? 1.12 : 1));
      o.mesh.position.y = o.y + (look.bob ? Math.abs(Math.sin(t * 5 + o.x * 2.2)) * look.bob : 0);
      if (look.spin) o.mesh.rotation.y += dt * look.spin;
      if ((o.mut && o.mut.mutated) || st.feverActive) o.mesh.rotation.y += dt * (st.feverActive ? 4.8 : 3.2);
      if (hasProc && !o.stage1 && o.x >= 0.2) {
        o.stage1 = true;
        if (st.themeId === 'foundry') o.mesh.geometry = STAGE1_GEO;
        if (!(o.mut && o.mut.mutated) && !st.feverActive) o.mesh.material = mats.stage1;
      }
      if (hasUpgrader && !o.stage2 && o.x >= 2.6) {
        o.stage2 = true;
        if (!(o.mut && o.mut.mutated) && !st.feverActive) o.mesh.material = mats.stage2;
      }
      // Sync golden/rainbow shimmer dynamically when Hyper-Fever toggles on/off
      if (!(o.mut && o.mut.mutated)) {
        if (st.feverActive && !o.feverLit) {
          o.mesh.material = feverOreMat;
          o.mesh.scale.setScalar(1.12);
          o.feverLit = true;
        } else if (!st.feverActive && o.feverLit) {
          o.mesh.material = o.stage2 ? mats.stage2 : (o.stage1 ? mats.stage1 : mats.raw);
          o.mesh.scale.setScalar(1.0);
          o.feverLit = false;
        }
      }
      if (o.x >= 7.1) {
        oreGroup.remove(o.mesh);
        st.ores.splice(i, 1);
        if (bd.collect) {
          for (const smp of st.stamps) smp.kick = 1;
          if (o.mut && o.mut.mutated) {
            const saleVal = Math.round(bd.oreValue * o.mut.mult);
            if (addFloat) {
              addFloat(
                root.position.x + 7.6, root.position.y + 2.9, root.position.z,
                `${o.mut.label} ×${o.mut.mult}! +$${fmt(saleVal)}`,
                o.mut.ids.length >= 2 ? '#fde047' : o.mut.color
              );
            }
            const pNow = performance.now();
            const isComboOrBest = o.mut.ids.length >= 2 || !st.trophy || saleVal > (st.trophy.value || 0);
            if (isComboOrBest || pNow - st.lastRareReportAt > 1500) {
              st.lastRareReportAt = pNow;
              send({ t: 'padRareOre', mutations: o.mut.ids });
            }
          } else if (addFloat && Math.random() < 0.55) {
            addFloat(root.position.x + 7.6, root.position.y + 2.6, root.position.z, `+$${fmt(Math.round(bd.oreValue * (st.focusMult || 1) / look.rate))}`, '#4ade80');
          }
        }
      }
    }
  }

  // ---- Enter / leave / server message handlers ----
  function enter(on) {
    st.inPads = !!on;
    if (on) {
      st.embedded = false;
      root.position.copy(PADS_ORIGIN);
    }
    root.visible = !!(st.inPads || st.embedded);
    if (on) {
      S.cam.yaw = 0;
      S.cam.pitch = -0.14;
      syncScene();
    } else if (!st.embedded) {
      st.nearPad = null;
      st.nearElev = false;
      st.nearKiosk = false;
      st.nearTrophy = false;
      st.floorPickerOpen = false;
      st.roboOpen = false;
      renderRobots();
      updateHud();
    }
  }

  function blockPadsUnderPlayer() {
    const th = activeTheme();
    for (const pad of th.pads) {
      if (Math.hypot(st.x - pad.pos[0], st.z - pad.pos[1]) < 2.1) {
        st.blockedPads.add(pad.id);
      }
    }
  }

  function notifyBreakpointHit(hit) {
    if (!hit) return;
    sfx('medal');
    if (hit === 'mastered') toast('👑 FLOOR 100% MASTERED! ×2.0 Mastered Breakpoint Active!', 'good');
    else if (hit === 'line') toast('⚙️ Floor Breakpoint: Full Production Line! ×1.5 Floor Value!', 'good');
    else if (hit === 'decor') toast('🎨 Floor Breakpoint: All Decor Built! ×1.35 Floor Value!', 'good');
  }

  function syncMutAndTrophy(m) {
    if (m.focusReady !== undefined) {   // FUN-C Floor Focus
      const wasReady = st.focusReady;
      st.focus = m.focus || null;
      st.focusReady = !!m.focusReady;
      st.focusMult = Number(m.focusMult) || 1;
      st.focusBelow = m.focusBelow || null;
      st.refocusCost = Number(m.refocusCost) || 0;
      if (st.way !== (m.way || null)) st.wayOpen = false;
      st.way = m.way || null;   // FUN-H
      st.wayNow = m.wayNow || null;
      if (m.focusSet || m.waySet) { sfx('medal'); setTimeout(() => sfx('gem'), 140); }
      else if (st.focusReady && !wasReady && !st.focus && !m.justEntered) toast('⚡ First sale! Pick this floor\'s FOCUS (right side): Steady, Overdrive or Supply Chain.', 'good');
      renderFocus();
    }
    if (m.breakpoints) st.breakpoints = m.breakpoints;
    if (Number.isInteger(m.traitSeed)) st.traitSeed = m.traitSeed;
    if (m.trait !== undefined) st.trait = m.trait;
    if (m.synergies) st.synergies = m.synergies;
    if (m.mutStats) {
      st.mutStats = m.mutStats;
      S.padMutStats = m.mutStats;
    }
    if (m.trophy !== undefined) {
      st.trophy = m.trophy;
      S.padTrophy = m.trophy;
      syncTrophyCase();
    }
    if (m.prestigeUnlocks) st.prestigeUnlocks = m.prestigeUnlocks;
    if (m.archetype !== undefined) st.archetype = m.archetype;
    if (m.challenge) st.challenge = m.challenge;
    if (m.challengeBonuses) st.challengeBonuses = m.challengeBonuses;
    if (Array.isArray(m.challengeCatalog)) st.challengeCatalog = m.challengeCatalog;
    if (Array.isArray(m.blueprints)) st.blueprints = m.blueprints;
    if (m.prestiged) st.selectedChallengeId = '';
  }

  function onMsg(m) {
    if (!m) return;
    if (m.t === 'padState') {
      st.enabled = !!m.enabled;
      if (!m.inPads && !m.embedded) {
        if (st.inPads) enter(false);
        return;
      }
      if (m.embedded) st.embedded = true;
      st.floor = Number.isInteger(m.floor) ? m.floor : 0;
      st.unlockedFloors = Number.isInteger(m.unlockedFloors) ? m.unlockedFloors : 1;
      st.maxFloors = Number.isInteger(m.maxFloors) ? m.maxFloors : (PADS.PRESTIGE_FLOORS || 50);
      st.prestige = Number.isInteger(m.prestige) ? m.prestige : 0;
      st.prestigeMult = typeof m.prestigeMult === 'number' ? m.prestigeMult : PADS.prestigeMult(st.prestige);
      st.canPrestige = !!m.canPrestige;
      st.autoBuild = !!m.autoBuild;
      st.autoBuildOn = !!m.autoBuildOn;
      if (Number.isInteger(m.skipFloors)) st.skipFloors = m.skipFloors;
      if (Number.isInteger(m.maxSkipFloors)) st.maxSkipFloors = m.maxSkipFloors;
      if (m.nextSkipCost !== undefined) st.nextSkipCost = m.nextSkipCost;
      st.themeId = m.theme || PADS.floorMeta(st.floor).themeId;
      st.themeMeta = m.themeMeta || PADS.floorMeta(st.floor);
      if (Array.isArray(m.floorSummaries)) st.floorSummaries = m.floorSummaries;
      st.cash = Number(m.cash) || 0;
      st.earned = Number(m.earned) || 0;
      st.income = Number(m.totalIncome != null ? m.totalIncome : m.income) || 0;
      st.floorIncome = Number(m.floorIncome != null ? m.floorIncome : st.income) || 0;
      st.owned = new Set(Array.isArray(m.owned) ? m.owned : []);
      st.complete = !!m.complete;
      syncMutAndTrophy(m);

      if (Array.isArray(m.bulkBought) && m.bulkBought.length > 0) {
        const hitSp = m.bulkBought.some((b) => b.isSetpiece);
        sfx(hitSp ? 'achievement' : 'buy');
        toast(`⚡ Bulk bought ${m.bulkBought.length} pad${m.bulkBought.length > 1 ? 's' : ''}!`, 'good');
        if (m.breakpointHit) notifyBreakpointHit(m.breakpointHit);
        if (m.unlockedNext) send({ t: 'roboState' });
      } else if (Array.isArray(m.bulkBought) && m.bulkBought.length === 0) {
        toast('Need more cash to buy the next pad on this floor.', 'info');
      }
      if (m.newTrophy && st.trophy) {
        const icons = (st.trophy.mutations || []).map((id) => (PADS.MUTATION_BY_ID[id] ? PADS.MUTATION_BY_ID[id].icon : '')).join('');
        toast(`🏆 New Lobby Trophy! ${icons} ×${st.trophy.mult} ($${fmt(Math.round(st.trophy.value))})`, 'good');
        sfx('medal');
      }

      if (m.justEntered || m.reset || m.floorChanged || m.prestiged) {
        st.x = typeof m.x === 'number' ? m.x : R.spawn[0];
        st.z = typeof m.z === 'number' ? m.z : R.spawn[1];
        st.blockedPads.clear();
        st.prevUnlocked.clear();
        st.prevAffordable.clear();
        st.buyInFlight.clear();
        st.pourActive = false;
        st.pourT = 0;
        st.floorPickerOpen = false;
        if (m.justEntered) send({ t: 'roboState' });
        blockPadsUnderPlayer();
        if (m.prestiged) {
          S.cam.yaw = 0;
          S.cam.pitch = -0.14;
          sfx('achievement');
          sfx('stomp');
        } else if (m.floorChanged) {
          S.cam.yaw = 0;
          S.cam.pitch = -0.14;
          const th = activeTheme();
          sfx('buy');
          const tr = st.trait;
          const trTxt = tr ? ` · ${tr.icon} ${tr.name} (${tr.short})` : '';
          toast(`${th.icon} Arrived at ${st.themeMeta.label}${trTxt}!`, 'good');
        }
      }
      if (m.autoBuildBought || m.floorSkipBought) sfx('achievement');
      if (m.embedded) {
        root.visible = true;
        syncScene();
      } else if (!st.inPads) {
        enter(true);
      } else {
        syncScene();
      }
      if (st.roboOpen) renderRobots();

      for (const pad of PADS.availablePads(st.owned, st.themeId)) {
        if (st.cash + 1e-6 >= PADS.padCost(pad, st.floor, st.trait)) st.prevAffordable.add(pad.id);
      }
    } else if (m.t === 'padGot') {
      if (Number.isInteger(m.floor)) st.floor = m.floor;
      if (Number.isInteger(m.unlockedFloors)) st.unlockedFloors = m.unlockedFloors;
      if (Number.isInteger(m.maxFloors)) st.maxFloors = m.maxFloors;
      if (Number.isInteger(m.prestige)) st.prestige = m.prestige;
      if (typeof m.prestigeMult === 'number') st.prestigeMult = m.prestigeMult;
      if (typeof m.canPrestige === 'boolean') st.canPrestige = m.canPrestige;
      if (typeof m.autoBuild === 'boolean') st.autoBuild = m.autoBuild;
      if (typeof m.autoBuildOn === 'boolean') st.autoBuildOn = m.autoBuildOn;
      if (Number.isInteger(m.skipFloors)) st.skipFloors = m.skipFloors;
      if (Number.isInteger(m.maxSkipFloors)) st.maxSkipFloors = m.maxSkipFloors;
      if (m.nextSkipCost !== undefined) st.nextSkipCost = m.nextSkipCost;
      if (m.theme) st.themeId = m.theme;
      if (m.themeMeta) st.themeMeta = m.themeMeta;
      if (Array.isArray(m.floorSummaries)) st.floorSummaries = m.floorSummaries;
      st.cash = Number(m.cash) || 0;
      st.earned = Number(m.earned) || 0;
      st.income = Number(m.totalIncome != null ? m.totalIncome : m.income) || 0;
      st.floorIncome = Number(m.floorIncome != null ? m.floorIncome : st.income) || 0;
      st.owned = new Set(Array.isArray(m.owned) ? m.owned : []);
      st.complete = !!m.complete;
      syncMutAndTrophy(m);
      st.buyInFlight.delete(m.id);
      const onActiveFloor = m.builtFloor == null || m.builtFloor === st.floor;
      syncScene(onActiveFloor ? m.id : null);

      if (m.breakpointHit) notifyBreakpointHit(m.breakpointHit);

      const pad = onActiveFloor ? PADS.padById(m.id, st.themeId) : null;
      if (pad) {
        spawnPadBuyJuice(pad, m.isSetpiece, m.autoBuilt);
        if (addFloat) {
          const prefix = m.autoBuilt ? '⚡ ' : '✓ ';
          addFloat(root.position.x + pad.pos[0], root.position.y + 2.2, root.position.z + pad.pos[1], `${prefix}${pad.label}`, m.isSetpiece ? '#facc15' : (m.autoBuilt ? '#38bdf8' : '#4ade80'));
        }
      }
      // Ascending musical combo chime for rapid pad-buying chains
      const nowBuy = performance.now();
      if (nowBuy - st.lastBuyAt > 5000) st.combo = Math.max(1, st.combo || 1);
      else st.combo = Math.min(20, (st.combo || 0) + 1);
      st.lastBuyAt = nowBuy;
      sfx('combo', { n: st.combo || 1 });
      if (m.isSetpiece) {
        if (onActiveFloor && st.themeId === 'foundry') {
          st.pourActive = true;
          st.pourT = 0.01;
        }
        sfx('achievement');
        sfx('stomp');
        const pal = activePalette();
        const builtF = m.builtFloor != null ? m.builtFloor : st.floor;
        const nextMeta = PADS.floorMeta(builtF + 1);
        const nextTh = PADS.THEMES[nextMeta.themeId];
        const msg = m.unlockedNext
          ? `${pal.setpieceToast} Ride the Elevator up to ${nextTh.icon} Floor ${builtF + 2}!`
          : pal.setpieceToast;
        toast(msg, 'good');
        if (m.unlockedNext) send({ t: 'roboState' });
      } else {
        sfx('buy');
      }
      if (st.roboOpen) renderRobots();
    } else if (m.t === 'roboState') {
      st.robots = m;
      if (typeof m.cash === 'number') st.cash = m.cash;
      renderRobots();
      syncRobotSquad();
      syncKioskCapsules();
      if ((st.inPads || st.embedded) && m.action) {
        sfx(m.action === 'merge' ? 'achievement' : 'buy');
        send({ t: 'padSync' });
      }
    }
  }

  // ---- Shared per-frame helpers (standalone + embedded real-tower floor) ----
  function tickPadsProximity(t) {
    let closest = null, bestD = Infinity;
    for (const [id, pm] of st.padMeshes) {
      const pad = pm.pad;
      const cost = pm.cost;
      const dist = Math.hypot(st.x - pad.pos[0], st.z - pad.pos[1]);
      const affordable = st.cash + 1e-6 >= cost;
      const wasAff = st.prevAffordable.has(id);

      if (affordable && !wasAff) {
        st.prevAffordable.add(id);
        if (dist < 1.85) st.blockedPads.add(id);
        syncScene();
      } else if (!affordable && wasAff) {
        st.prevAffordable.delete(id);
      }

      if (st.blockedPads.has(id) && dist > 1.95) st.blockedPads.delete(id);

      const pulse = 1 + Math.sin(t * 4.2 + pad.pos[0]) * 0.08;
      pm.ring.scale.set(pulse, pulse, 1);
      if (pm.beacon.visible) pm.beacon.material.opacity = 0.11 + Math.sin(t * 3.5) * 0.05;

      const wantGhost = dist < 5.2;
      let gm = st.ghostMeshes.get(id);
      if (wantGhost && !gm) {
        gm = makeStructure(pad, true);
        ghostGroup.add(gm);
        st.ghostMeshes.set(id, gm);
      } else if (!wantGhost && gm) {
        ghostGroup.remove(gm);
        st.ghostMeshes.delete(id);
      }

      if (dist < 2.5 && dist < bestD) { bestD = dist; closest = pad; }
      if (affordable && dist < 1.32 && !st.blockedPads.has(id) && !ctx.modalOpen()) {
        attemptBuy(id);
      }
    }
    st.nearPad = closest;
  }

  // ---- Juicy Pad-Buy Shockwave, Confetti Spark Burst & 3D Golden Mystery Orbs ----
  const SHOCKWAVE_RING_GEO = new THREE.RingGeometry(0.76, 1.0, 28);
  const SPARK_CUBE_GEO = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  const ORB_CORE_GEO = new THREE.IcosahedronGeometry(0.46, 0);
  const ORB_HALO_GEO = new THREE.TorusGeometry(0.76, 0.045, 8, 28);
  const ORB_BEAM_GEO = new THREE.CylinderGeometry(0.26, 0.56, 5.2, 16, 1, true);
  const CONFETTI_COLORS = ['#facc15', '#4ade80', '#38bdf8', '#f472b6', '#fb923c', '#a78bfa'];
  const GOLD_SPARK_COLORS = ['#fde047', '#facc15', '#f59e0b', '#fef08a', '#fbbf24'];

  function spawnShockwaveRing(x, z, color, maxRadius = 3.4, duration = 0.52) {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(SHOCKWAVE_RING_GEO, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.07, z);
    mesh.scale.setScalar(0.5);
    fxGroup.add(mesh);
    st.fxRings.push({ mesh, mat, age: 0, dur: duration, startR: 0.5, endR: maxRadius });
  }

  function spawnConfettiBurst(x, y, z, count = 14, palette = CONFETTI_COLORS) {
    for (let i = 0; i < count; i++) {
      const col = palette[i % palette.length];
      const mat = new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 1.0,
      });
      const mesh = new THREE.Mesh(SPARK_CUBE_GEO, mat);
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const spd = 1.8 + Math.random() * 2.8;
      mesh.position.set(
        x + (Math.random() - 0.5) * 0.4,
        y + Math.random() * 0.35,
        z + (Math.random() - 0.5) * 0.4
      );
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      fxGroup.add(mesh);
      st.fxSparks.push({
        mesh,
        mat,
        vx: Math.cos(ang) * spd,
        vy: 3.8 + Math.random() * 3.0,
        vz: Math.sin(ang) * spd,
        rx: (Math.random() - 0.5) * 14,
        ry: (Math.random() - 0.5) * 14,
        rz: (Math.random() - 0.5) * 14,
        age: 0,
        life: 0.85 + Math.random() * 0.35,
      });
    }
  }

  function spawnPadBuyJuice(pad, isSetpiece, autoBuilt) {
    if (!pad || !pad.pos) return;
    const x = pad.pos[0], z = pad.pos[1];
    const ringColor = isSetpiece ? '#facc15' : (st.feverActive ? '#fde047' : (autoBuilt ? '#38bdf8' : '#4ade80'));
    spawnShockwaveRing(x, z, ringColor, isSetpiece ? 4.4 : 3.4, isSetpiece ? 0.65 : 0.52);
    spawnConfettiBurst(x, 0.45, z, 14, isSetpiece ? GOLD_SPARK_COLORS : CONFETTI_COLORS);
  }

  function spawnGoldenOrb() {
    // Pick a random open floor spot in x ∈ [-8.5, 8.5], z ∈ [-6.5, 6.5], away from player & conveyor center
    let ox = 0, oz = 3.5;
    for (let tries = 0; tries < 14; tries++) {
      const cx = (Math.random() * 17) - 8.5;
      const cz = (Math.random() * 13) - 6.5;
      if (Math.hypot(cx - st.x, cz - st.z) < 2.2) continue;
      if (Math.abs(cz) < 1.35) continue;
      ox = cx;
      oz = cz;
      break;
    }
    const group = new THREE.Group();
    group.position.set(ox, 0, oz);

    const coreMat = new THREE.MeshStandardMaterial({
      color: '#fde047',
      emissive: '#f59e0b',
      emissiveIntensity: 1.65,
      metalness: 0.78,
      roughness: 0.14,
      flatShading: true,
    });
    const core = new THREE.Mesh(ORB_CORE_GEO, coreMat);
    core.position.y = 1.25;
    group.add(core);

    const haloMat = new THREE.MeshBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(ORB_HALO_GEO, haloMat);
    halo.position.y = 1.25;
    halo.rotation.x = Math.PI * 0.36;
    group.add(halo);

    const beamMat = new THREE.MeshBasicMaterial({
      color: '#facc15',
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(ORB_BEAM_GEO, beamMat);
    beam.position.y = 2.6;
    group.add(beam);

    fxGroup.add(group);
    st.goldenOrb = { group, core, halo, beam, coreMat, haloMat, beamMat, x: ox, z: oz, bornAt: performance.now() };
  }

  function popGoldenOrb() {
    const orb = st.goldenOrb;
    if (!orb) return;
    const ox = orb.x, oz = orb.z;
    fxGroup.remove(orb.group);
    if (orb.coreMat) orb.coreMat.dispose();
    if (orb.haloMat) orb.haloMat.dispose();
    if (orb.beamMat) orb.beamMat.dispose();
    st.goldenOrb = null;
    st.nextOrbIn = 25 + Math.random() * 15;

    spawnShockwaveRing(ox, oz, '#fde047', 3.8, 0.58);
    spawnConfettiBurst(ox, 1.1, oz, 18, GOLD_SPARK_COLORS);
    sfx('orbPop');
    if (addFloat) {
      addFloat(root.position.x + ox, root.position.y + 1.9, root.position.z + oz, '✨ GOLDEN ORB! +FEVER', '#fde047');
    }
    send({ t: 'feverOrbClaim' });
  }

  function tickFx(dt) {
    // Expanding floor shockwave rings (0.5 -> 3.4 m)
    for (let i = st.fxRings.length - 1; i >= 0; i--) {
      const r = st.fxRings[i];
      r.age += dt;
      const u = Math.min(1, r.age / r.dur);
      const ease = 1 - Math.pow(1 - u, 3);
      r.mesh.scale.setScalar(r.startR + (r.endR - r.startR) * ease);
      r.mat.opacity = 0.92 * (1 - u);
      if (u >= 1) {
        fxGroup.remove(r.mesh);
        r.mat.dispose();
        st.fxRings.splice(i, 1);
      }
    }
    // Bouncing glowing spark/confetti cubes
    for (let i = st.fxSparks.length - 1; i >= 0; i--) {
      const sp = st.fxSparks[i];
      sp.age += dt;
      if (sp.age >= sp.life) {
        fxGroup.remove(sp.mesh);
        sp.mat.dispose();
        st.fxSparks.splice(i, 1);
        continue;
      }
      sp.vy -= 14.5 * dt;
      sp.mesh.position.x += sp.vx * dt;
      sp.mesh.position.y += sp.vy * dt;
      sp.mesh.position.z += sp.vz * dt;
      if (sp.mesh.position.y <= 0.08) {
        sp.mesh.position.y = 0.08;
        sp.vy = Math.abs(sp.vy) * 0.48;
        sp.vx *= 0.72;
        sp.vz *= 0.72;
      }
      sp.mesh.rotation.x += sp.rx * dt;
      sp.mesh.rotation.y += sp.ry * dt;
      sp.mesh.rotation.z += sp.rz * dt;
      const rem = 1 - sp.age / sp.life;
      sp.mat.opacity = Math.min(1, rem * 1.4);
      sp.mesh.scale.setScalar(0.35 + rem * 0.85);
    }
  }

  function tickGoldenOrb(dt, t) {
    if (st.viewOnly) return;
    if (st.goldenOrb) {
      const orb = st.goldenOrb;
      const bob = Math.sin(t * 3.1) * 0.16;
      orb.core.position.y = 1.25 + bob;
      orb.core.rotation.y += dt * 1.9;
      orb.core.rotation.x += dt * 0.85;
      orb.halo.position.y = 1.25 + bob;
      orb.halo.rotation.z += dt * 2.4;
      orb.halo.rotation.y -= dt * 1.1;
      orb.beam.rotation.y += dt * 0.9;
      orb.beamMat.opacity = 0.16 + Math.sin(t * 4.0) * 0.06;
      if (Math.hypot(st.x - orb.x, st.z - orb.z) < 1.8) {
        popGoldenOrb();
      }
    } else if (st.owned.size >= 3) {
      st.nextOrbIn -= dt;
      if (st.nextOrbIn <= 0) {
        spawnGoldenOrb();
      }
    }
  }

  function tickAnims(dt, t) {
    // Elastic overshoot spring bounce-in for newly built structures (0.05 -> 1.18 -> 0.96 -> 1.0 over 0.42 s)
    const pNow = performance.now();
    for (const entry of st.builtMeshes.values()) {
      if (entry.bornAt) {
        const u = Math.min(1, (pNow - entry.bornAt) / 420);
        let s;
        if (u < 0.52) {
          const k = u / 0.52;
          const ease = 1 - Math.pow(1 - k, 3);
          s = 0.05 + ease * 1.13; // 0.05 -> 1.18
        } else if (u < 0.78) {
          const k = (u - 0.52) / 0.26;
          const ease = k * k * (3 - 2 * k);
          s = 1.18 - ease * 0.22; // 1.18 -> 0.96
        } else {
          const k = (u - 0.78) / 0.22;
          const ease = k * k * (3 - 2 * k);
          s = 0.96 + ease * 0.04; // 0.96 -> 1.0
        }
        entry.group.scale.setScalar(s);
        if (u >= 1) { entry.group.scale.setScalar(1); entry.bornAt = 0; }
      }
    }
    tickFx(dt);
    tickGoldenOrb(dt, t);
    // Machine & Set-Piece Animations
    for (const sp of st.spinners) sp.mesh.rotation[sp.axis] += sp.speed * dt;
    for (const smp of st.stamps) {
      if (smp.kick > 0) {
        smp.kick = Math.max(0, smp.kick - dt * 5.5);
        smp.mesh.position.y = smp.baseY - Math.sin(smp.kick * Math.PI) * 0.35;
      }
    }
    if (st.furnaceLight) st.furnaceLight.intensity = 3.0 + Math.sin(t * 11) * 0.35;
    if (st.pourActive && st.ladle && st.pourStream) {
      st.pourT += dt;
      const tilt = st.pourT < 1.2 ? (st.pourT / 1.2) * 0.55 : st.pourT < 3.6 ? 0.55 : Math.max(0, 0.55 * (1 - (st.pourT - 3.6) / 1.2));
      st.ladle.rotation.x = tilt;
      st.pourStream.visible = st.pourT > 0.7 && st.pourT < 3.9;
      if (st.pourT > 5.2) st.pourActive = false;
    }
    if (st.setpieceAnim) {
      const a = st.setpieceAnim;
      if (a.kind === 'crystal') {
        const s = 1 + Math.sin(t * 2.4) * 0.1;
        a.spire.scale.set(0.85 * s, 2.15 * s, 0.85 * s);
        a.spire.rotation.y += dt * 0.7;
        a.orbit.rotation.y -= dt * 1.2;
      } else if (a.kind === 'arcade') {
        for (const b of a.bars) {
          const h = 0.45 + Math.abs(Math.sin(t * 4.5 + b.phase)) * 1.25;
          b.mesh.scale.y = h;
          b.mesh.position.y = 0.65 + h * 1.1;
        }
        a.star.rotation.y += dt * 2.2;
        a.star.rotation.x += dt * 1.1;
      } else if (a.kind === 'garden') {
        a.motes.rotation.y += dt * 0.65;
        a.canopy.rotation.y += dt * 0.15;
      } else if (a.kind === 'ice') {
        a.core.rotation.y += dt * 0.9;
        a.ring1.rotation.z += dt * 1.1;
        a.ring1.rotation.x += dt * 0.5;
        a.ring2.rotation.y -= dt * 1.3;
        for (const c of a.curtains) {
          c.mesh.position.y = 4.75 + Math.sin(t * 2.1 + c.phase) * 0.18;
          c.mesh.rotation.y = Math.sin(t * 1.3 + c.phase) * 0.15;
        }
      } else if (a.kind === 'quantum') {
        a.r1.rotation.x += dt * 1.9; a.r1.rotation.y += dt * 1.2;
        a.r2.rotation.y -= dt * 1.6; a.r2.rotation.z += dt * 1.4;
        a.r3.rotation.z -= dt * 1.3; a.r3.rotation.x += dt * 0.9;
        a.orb.scale.setScalar(1 + Math.sin(t * 5.0) * 0.12);
      } else if (a.kind === 'magma') {
        const pulse = 1 + Math.sin(t * 4.2) * 0.08;
        a.pillar.scale.set(pulse, 1, pulse);
        for (const r of a.rings) {
          r.mesh.position.y = r.baseY + Math.sin(t * 2.6 + r.phase) * 0.25;
          r.mesh.rotation.z += dt * 1.1;
        }
      } else if (a.kind === 'biolume') {
        a.capGroup.rotation.y += dt * 0.35;
        a.spores.rotation.y -= dt * 0.65;
        a.spores.position.y = 2.6 + Math.sin(t * 1.8) * 0.22;
      } else if (a.kind === 'clockwork') {
        for (const gr of a.gears) gr.mesh.rotation.y += dt * gr.speed;
        a.sun.scale.setScalar(1 + Math.sin(t * 3.2) * 0.07);
      } else if (a.kind === 'cyber') {
        a.outerCube.rotation.x += dt * 0.65;
        a.outerCube.rotation.y += dt * 0.9;
        a.innerCube.rotation.y -= dt * 1.5;
        a.innerCube.rotation.z += dt * 1.1;
        a.subCubes.rotation.y += dt * 0.85;
        for (const strm of a.streams) {
          strm.mesh.position.y = 0.9 + ((t * 1.6 + strm.phase) % 3.6);
        }
      }
      // Studio centerpiece multi-axis counter-rotating energy rings & pulsing volumetric light beams (all 10 themes)
      if (a.studioRings) {
        for (const sr of a.studioRings) {
          sr.mesh.rotation.x += dt * sr.rx;
          sr.mesh.rotation.y += dt * sr.ry;
          sr.mesh.rotation.z += dt * sr.rz;
        }
      }
      if (a.studioBeams) {
        for (let bi = 0; bi < a.studioBeams.length; bi++) {
          const sb = a.studioBeams[bi];
          sb.mesh.rotation.y += dt * (bi === 0 ? 0.45 : -0.75);
          sb.mat.opacity = sb.baseOp * (0.78 + 0.22 * Math.sin(t * sb.speed + bi * 1.3));
        }
      }
    }

    // In-world Lobby Robot Conveyor Kiosk: miniature glowing robot capsules sliding across counter
    for (let i = 0; i < st.kioskCapsules.length; i++) {
      const c = st.kioskCapsules[i];
      c.u = (c.u + dt * 0.16) % 1;
      c.group.position.x = -1.02 + c.u * 2.04;
      c.group.position.y = 0.97 + Math.sin(t * 3.0 + i * 1.5) * 0.015;
      c.group.rotation.y = Math.sin(t * 1.4 + i) * 0.35;
    }

    // Physical 3D Hovering Robot Squad orbiting & beaming the active production line
    const lineActive = st.floorIncome > 0;
    for (let i = 0; i < st.robotSquad.length; i++) {
      const r = st.robotSquad[i];
      const bob = Math.sin(t * 2.4 + r.phase) * 0.18;
      const swayX = Math.sin(t * 0.85 + r.phase) * 0.45;
      const swayZ = Math.cos(t * 0.72 + r.phase) * 0.22;
      const velX = Math.cos(t * 0.85 + r.phase) * 0.38;
      r.group.position.set(r.baseX + swayX, r.baseY + bob, r.baseZ + swayZ);
      r.group.lookAt(r.baseX + swayX * 0.4, 0.75, 0);
      if (r.bodyPivot) {
        r.bodyPivot.rotation.z = -velX * 0.42; // smooth banking into horizontal drift
        r.bodyPivot.rotation.x = Math.sin(t * 2.4 + r.phase) * 0.08;
      }
      if (r.hoverRing) {
        const tp = 1 + Math.sin(t * 6.5 + r.phase) * 0.09;
        r.hoverRing.scale.set(tp, tp, 1);
      }
      if (r.hoverCore) {
        const cp = 0.92 + Math.sin(t * 7.2 + r.phase) * 0.14;
        r.hoverCore.scale.set(cp, cp, 1);
      }
      if (r.halo) r.halo.rotation.z += dt * 1.4;
      r.beam.visible = lineActive;
      if (lineActive) {
        const pulse = 0.10 + (Math.sin(t * 5.5 + r.phase) * 0.5 + 0.5) * (r.matchesFloor ? 0.18 : 0.08);
        r.beamMat.opacity = pulse;
      }
    }

    // B21 Part 2: Lobby Trophy Case rotation + 2.5s golden Replay Shipment showcase
    if (st.trophyOreMesh) {
      if (st.trophyReplayT > 0) {
        st.trophyReplayT = Math.max(0, st.trophyReplayT - dt);
        const u = 1 - st.trophyReplayT / 2.5;
        const lift = Math.sin(u * Math.PI) * 0.65;
        st.trophyOreMesh.position.y = 1.72 + lift;
        st.trophyOreMesh.rotation.y += dt * 7.5;
        st.trophyOreMesh.rotation.x = Math.sin(u * Math.PI * 3) * 0.35;
        const sc = 1.65 * (1 + Math.sin(u * Math.PI) * 0.35);
        st.trophyOreMesh.scale.setScalar(sc);
        if (st.trophyBeam) {
          st.trophyBeam.visible = true;
          st.trophyBeam.material.opacity = Math.sin(u * Math.PI) * 0.42;
          st.trophyBeam.rotation.y += dt * 3.0;
        }
        if (st.trophyLight) st.trophyLight.intensity = 1.4 + Math.sin(u * Math.PI) * 4.2;
      } else {
        st.trophyOreMesh.position.y = 1.72 + Math.sin(t * 2.2) * 0.08;
        st.trophyOreMesh.rotation.y += dt * 1.1;
        st.trophyOreMesh.rotation.x = 0;
        st.trophyOreMesh.scale.setScalar(st.trophy ? 1.65 : 1.2);
        if (st.trophyBeam) st.trophyBeam.visible = false;
        if (st.trophyLight) st.trophyLight.intensity = 1.4 + Math.sin(t * 3.0) * 0.2;
      }
      if (st.trophy && st.trophy.mutations && st.trophy.mutations.includes('prismatic') && st.trophyOreMesh.material && st.trophyOreMesh.material.color) {
        st.trophyOreMesh.material.color.setHSL((t * 0.45) % 1, 0.9, 0.62);
        if (st.trophyOreMesh.material.emissive) st.trophyOreMesh.material.emissive.setHSL((t * 0.45) % 1, 0.9, 0.55);
      }
    }
  }

  function tickSync(dt, now) {
    if (st.income > 0) {
      st.cash += st.income * dt;
      st.earned += st.income * dt;
    }
    if (now - st.lastMoveAt > 100) {
      st.lastMoveAt = now;
      send({ t: 'padMove', x: +st.x.toFixed(2), z: +st.z.toFixed(2) });
    }
    if (now - st.lastSyncAt > 4000) {
      st.lastSyncAt = now;
      send({ t: 'padSync' });
    }
    if (st.autoBuild && st.autoBuildOn && now - st.lastAutoStepAt >= 220) {
      st.lastAutoStepAt = now;
      send({ t: 'padAutoStep' });
    }
  }

  // ---- Per-frame update when S.inPads is true ----
  function update(dt, now, t) {
    if (!st.inPads) return;

    // 1. First-person movement inside the active floor
    const [fw, rt] = ctx.modalOpen() || ctx.typing() ? [0, 0] : moveFR();
    const len = Math.hypot(fw, rt);
    const spd = S.keys.shift ? 8.2 : 5.6;
    if (len > 0.01) {
      const sy = Math.sin(S.cam.yaw), cy = Math.cos(S.cam.yaw);
      const dx = (-sy * fw + cy * rt) / len * spd * dt;
      const dz = (-cy * fw - sy * rt) / len * spd * dt;
      st.x = Math.max(-R.W / 2 + 0.85, Math.min(R.W / 2 - 0.85, st.x + dx));
      st.z = Math.max(-R.D / 2 + 0.85, Math.min(R.D / 2 - 0.85, st.z + dz));
      if (footsteps && now - st.lastStep > 360) { st.lastStep = now; footsteps('metal'); }
    }
    camera.position.set(PADS_ORIGIN.x + st.x, 1.72, PADS_ORIGIN.z + st.z);
    camera.rotation.set(S.cam.pitch, S.cam.yaw, 0, 'YXZ');

    tickSync(dt, now);
    tickPadsProximity(t);
    st.nearElev = Math.hypot(st.x - R.elevator[0], st.z - (R.elevator[1] - 0.8)) < 2.4;
    st.nearKiosk = false;
    st.nearTrophy = false;
    tickAnims(dt, t);
    tickOres(dt, t);
    updateHud();
  }

  // Phase 6: mount the themed pad floor directly inside the player's real tower plot in the shared world
  function updateInTower(dt, now, t, foot, floorIdx, isInside) {
    if (!isInside || !foot) {
      if (st.embedded) {
        st.embedded = false;
        st.embedFloor = -1;
        root.visible = false;
        st.nearPad = null;
        st.nearElev = false;
        st.nearKiosk = false;
        st.nearTrophy = false;
        st.floorPickerOpen = false;
        st.roboOpen = false;
        renderRobots();
        updateHud();
        send({ t: 'padDetach' });
      }
      return;
    }
    // Real tower floor slab top surface is at f * FH + 0.10 (slab thickness = 0.20 centered at 0)
    const cx = foot.x0 + 12, cz = foot.y0 + 12, fy = (floorIdx || 0) * (window.G ? window.G.TOWER.FH : 6) + 0.10;
    root.position.set(cx, fy, cz);
    const lx = S.x - cx, lz = S.y - cz;
    if (!st.embedded || st.embedFloor !== floorIdx) {
      const wasStandalone = st.inPads;
      st.inPads = false;
      st.embedded = true;
      st.embedFloor = floorIdx;
      st.x = lx; st.z = lz;
      root.visible = true;
      if (wasStandalone || st.mountedFloor !== floorIdx) clearFloorScene();
      send({ t: 'padAttach', floor: floorIdx, x: +lx.toFixed(2), z: +lz.toFixed(2) });
      return;
    }
    // Sync player local coords from the real world movement (never override the real world camera!)
    st.x = lx;
    st.z = lz;

    tickSync(dt, now);
    tickPadsProximity(t);
    // Real tower elevator is at north-west corner (foot.elev.x + 1, foot.elev.y + 1) -> local (-10, -10)
    st.nearElev = Math.hypot(st.x - (-10), st.z - (-10)) < 2.8;
    st.nearKiosk = false;
    st.nearTrophy = false;
    tickAnims(dt, t);
    tickOres(dt, t);
    updateHud();
  }

  // 👀 FUN-I: a second createPads() instance (client.js visitPads) shows ANOTHER player's floor, read-only: v = { id, f, owned } from the
  // server's 'padView', or null to hide it. Only this one floor is mounted; no buy pads, HUD, prices or messages.
  function viewFloor(dt, t, foot, v) {
    st.viewOnly = true;
    if (!foot || !v) { if (st.embedded) { st.embedded = false; root.visible = false; st.viewKey = ''; clearFloorScene(); } return; }
    const place = v.id + ':' + v.f, key = place + ':' + v.owned.length;
    if (st.viewKey !== key) {
      if (st.viewPlace !== place || !st.embedded) clearFloorScene();
      st.viewPlace = place; st.viewKey = key; st.embedded = true; st.floor = v.f; st.themeMeta = PADS.floorMeta(v.f); st.themeId = st.themeMeta.themeId; st.owned = new Set(v.owned); st.x = st.z = 1e4;
      root.position.set(foot.x0 + 12, v.f * (window.G ? window.G.TOWER.FH : 6) + 0.10, foot.y0 + 12); root.visible = true; syncScene();
    }
    tickAnims(dt, t); tickOres(dt, t);
  }

  // Register async .glb hot-swap listener & start non-blocking preload
  glbListeners.add((key) => {
    if (key.startsWith('robot-')) {
      st.robotSquadKey = '';
      syncRobotSquad();
    } else if (key.startsWith('pad-')) {
      rebuildStructures();
    }
  });
  preloadAllPadGlbs();

  return {
    enter,
    onMsg,
    update,
    updateInTower,
    viewFloor,
    isOpen: () => st.inPads || st.embedded,
    state: () => {
      const th = activeTheme();
      const completion = th && th.pads.length ? Math.min(1, st.owned.size / th.pads.length) : 0;
      return {
        inPads: st.inPads, floor: st.floor, unlockedFloors: st.unlockedFloors, maxFloors: st.maxFloors,
        prestige: st.prestige, prestigeMult: st.prestigeMult, canPrestige: st.canPrestige,
        autoBuild: st.autoBuild, autoBuildOn: st.autoBuildOn, theme: st.themeId, themeId: st.themeId,
        completion, breakpoints: st.breakpoints || PADS.floorBreakpoints(st.owned, st.themeId),
        trait: st.trait, traitSeed: st.traitSeed, synergies: st.synergies,
        mutStats: st.mutStats, trophy: st.trophy,
        cash: st.cash, earned: st.earned, income: st.income, floorIncome: st.floorIncome,
        owned: [...st.owned], complete: st.complete, x: st.x, z: st.z,
        blocked: [...st.blockedPads], nearPad: st.nearPad ? st.nearPad.id : null,
        mountedFloor: st.mountedFloor,
        feverActive: st.feverActive, combo: st.combo,
      };
    },
    // one wallet: cash earned or spent elsewhere (crates, raids, quests) shows up on the pads right away
    syncCash: (c) => { if (Number.isFinite(c) && Math.abs(c - st.cash) > Math.max(1, st.income * 1.5)) st.cash = c; },
    setFever: (active, combo) => {
      st.feverActive = !!active;
      if (typeof combo === 'number' && Number.isFinite(combo)) st.combo = Math.max(0, combo);
    },
    setPos: (x, z) => { st.x = x; st.z = z; send({ t: 'padMove', x, z }); },
    gotoFloor: (floor) => send({ t: 'padGotoFloor', floor }),
    openRobotShop: (tab = 'robots') => { ensureHud(); st.kioskTab = tab; toggleRobots(true); },
  };
}
