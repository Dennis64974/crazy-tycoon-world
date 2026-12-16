// 🏭 TOWER PAD REWORK — client 3D multi-theme room, pad visuals, walk-over buying,
// floor streaming & elevator switcher (Phase 1 + Phase 2 behind PADS_PROTO=1).
// Mirrors public/parkour.js & public/purr.js: self-contained module wired into client.js.
import * as THREE from 'three';
import { prop } from './models.js';

export const PADS_ORIGIN = new THREE.Vector3(4000, 0, 4000);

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
      .ph-btn{min-height:44px;padding:0 12px;border-radius:10px;border:1px solid rgba(255,255,255,.18);
        background:rgba(30,41,59,.92);color:#f8fafc;font:700 13px Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap}
      .ph-btn:hover{background:rgba(51,65,85,.95)}
      .ph-btn.buy{background:linear-gradient(135deg,#16a34a,#22c55e);border-color:#86efac;color:#052e16}
      .ph-btn.buy:disabled{background:rgba(120,53,15,.75);border-color:#f59e0b;color:#fde68a;cursor:default}
      .ph-btn.elev{background:linear-gradient(135deg,#d97706,#f59e0b);border-color:#fde047;color:#1c1917}
      .ph-btn.robo{background:linear-gradient(135deg,#0284c7,#38bdf8);border-color:#bae6fd;color:#082f49}
      #padsTip{position:fixed;bottom:max(78px,calc(env(safe-area-inset-bottom) + 64px));left:50%;transform:translateX(-50%);
        z-index:15;display:flex;align-items:center;gap:8px;max-width:92vw}
      #padsTip.hidden{display:none}
      #padsFloors{position:fixed;top:max(74px,calc(env(safe-area-inset-top) + 66px));left:50%;transform:translateX(-50%);
        z-index:16;width:min(92vw,360px);max-height:58vh;overflow-y:auto;
        background:rgba(15,23,42,.95);border:1px solid rgba(148,163,184,.35);border-radius:14px;padding:10px;
        color:#f8fafc;font:600 13px/1.3 Inter,system-ui,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.55);backdrop-filter:blur(8px)}
      #padsFloors.hidden{display:none}
      #padsFloors .pf-hdr{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;font-weight:800;font-size:14px}
      #padsFloors .pf-row{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;
        min-height:44px;padding:8px 10px;margin-bottom:6px;border-radius:10px;border:1px solid rgba(255,255,255,.12);
        background:rgba(30,41,59,.85);color:#f8fafc;cursor:pointer;text-align:left;font:600 13px Inter,system-ui,sans-serif}
      #padsFloors .pf-row:hover{background:rgba(51,65,85,.95)}
      #padsFloors .pf-row.active{border-color:#4ade80;background:rgba(20,83,45,.55)}
      #padsFloors .pf-sub{font-size:11px;color:#cbd5e1;display:block}
      #padsRobots{position:fixed;top:max(74px,calc(env(safe-area-inset-top) + 66px));left:50%;transform:translateX(-50%);
        z-index:16;width:min(94vw,540px);max-height:72vh;overflow-y:auto;
        background:rgba(15,23,42,.96);border:1px solid rgba(56,189,248,.45);border-radius:16px;padding:12px;
        color:#f8fafc;font:600 13px/1.3 Inter,system-ui,sans-serif;box-shadow:0 16px 40px rgba(0,0,0,.6);backdrop-filter:blur(8px)}
      #padsRobots.hidden{display:none}
      #padsRobots .rb-hdr{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}
      #padsRobots .rb-sec{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#94a3b8;margin:10px 0 6px}
      #padsRobots .rb-conv{display:grid;grid-template-columns:repeat(auto-fit,minmax(112px,1fr));gap:8px}
      #padsRobots .rb-card{background:rgba(30,41,59,.9);border:2px solid #475569;border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:4px}
      #padsRobots .rb-name{font-weight:800;font-size:12px;line-height:1.2}
      #padsRobots .rb-meta{font-size:11px;color:#cbd5e1}
      #padsRobots .rb-actions{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}
      #padsRobots .rb-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:6px}
      #padsRobots .rb-chip{background:rgba(30,41,59,.85);border:1.5px solid #475569;border-radius:10px;padding:6px 8px;font-size:11px}
      #padsRobots .rb-chip.eq{box-shadow:0 0 0 1px #4ade80 inset;background:rgba(20,83,45,.45)}
      #padsRobots .rb-tabs{display:flex;gap:6px;margin-bottom:10px}
      #padsRobots .rb-tab{flex:1;min-height:38px;border-radius:10px;border:1px solid rgba(148,163,184,.28);background:rgba(30,41,59,.75);color:#cbd5e1;font:700 12px Inter,system-ui,sans-serif;cursor:pointer}
      #padsRobots .rb-tab.active{background:linear-gradient(135deg,#0284c7,#0ea5e9);border-color:#7dd3fc;color:#082f49}
      #padsRobots .rb-draft{background:rgba(30,27,75,.72);border:1.5px solid rgba(168,85,247,.55);border-radius:12px;padding:10px;margin-bottom:10px}
      #padsRobots .rb-perk-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(136px,1fr));gap:8px;margin-top:8px}
      #padsRobots .rb-perk-card{background:rgba(15,23,42,.92);border:2px solid #a855f7;border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:4px}
      #padsRobots .rb-badges{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}
      #padsRobots .rb-badge{background:rgba(30,41,59,.92);border:1px solid rgba(148,163,184,.35);border-radius:999px;padding:3px 8px;font-size:11px;color:#e2e8f0}
      #padsRobots .rb-upg-card{background:rgba(30,41,59,.88);border:1.5px solid rgba(148,163,184,.28);border-radius:12px;padding:10px;margin-bottom:8px;display:flex;flex-direction:column;gap:6px}
      #padsRobots .rb-upg-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
      #padsRobots .rb-stat-bar{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-bottom:10px}
      #padsRobots .rb-stat{background:rgba(30,41,59,.75);border:1px solid rgba(148,163,184,.22);border-radius:10px;padding:7px 9px;font-size:12px}
      .bp-row{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
      .bp-pip{padding:4px 8px;border-radius:999px;font-size:11px;font-weight:700;background:rgba(15,23,42,.85);border:1px solid rgba(148,163,184,.3);color:#94a3b8}
      .bp-pip.on{background:rgba(20,83,45,.65);border-color:#4ade80;color:#86efac}
      .bp-pip.gold.on{background:rgba(113,63,18,.75);border-color:#facc15;color:#fef08a}
      #padsRobots .pd-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:6px;margin-top:6px}
      #padsRobots .pd-opt{background:rgba(15,23,42,.88);border:1.5px solid rgba(148,163,184,.3);border-radius:10px;padding:7px 8px;text-align:left;color:#f8fafc;cursor:pointer;display:flex;flex-direction:column;gap:3px;font:600 11px/1.25 Inter,system-ui,sans-serif}
      #padsRobots .pd-opt:hover{border-color:rgba(148,163,184,.65)}
      #padsRobots .pd-opt.on{border-color:#4ade80;background:rgba(20,83,45,.5)}
      #padsRobots .pd-opt.done{border-color:#facc15}
      #padsRobots .pd-opt:disabled{opacity:.48;cursor:default}
      #padsRobots .pd-row{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;padding:6px 8px;border-radius:8px;background:rgba(15,23,42,.8);border:1px solid rgba(148,163,184,.22);margin-top:5px}
      #padsRobots .pd-inp{flex:1;min-width:140px;min-height:34px;padding:4px 8px;border-radius:8px;border:1px solid rgba(148,163,184,.35);background:rgba(15,23,42,.92);color:#f8fafc;font:600 12px Inter,system-ui,sans-serif}
      .pf-bp{display:inline-flex;gap:3px;margin-left:6px;font-size:11px;opacity:.9}
      .pf-bp span{opacity:.25}
      .pf-bp span.on{opacity:1}
      .pf-trait{display:inline-flex;align-items:center;gap:3px;margin-left:6px;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:700;background:rgba(15,23,42,.88);border:1px solid rgba(148,163,184,.4);color:#e2e8f0;vertical-align:middle}
      @media (max-width:640px){.ph-btn{padding:0 10px;font-size:12px}#padsTip{bottom:172px}}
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
    const picker = el('div', { id: 'padsFloors', class: 'hidden' });
    const roboBox = el('div', { id: 'padsRobots', class: 'hidden' });
    document.body.append(tip, picker, roboBox);
    st.hud = { tip, actBtn, picker, roboBox };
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
        el('div', { class: 'rb-stat' }, el('div', { class: 'rb-meta' }, 'Tower Cash'), el('b', { style: 'color:#4ade80' }, `$${fmt(st.cash)}`)),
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
      conv.append(el('div', { class: 'rb-card', style: `border-color:${rar.color}` },
        el('div', { class: 'rb-name', style: `color:${rar.color}` }, `${def.icon || rar.icon} ${def.name}`),
        el('div', { class: 'rb-meta' }, `${rar.name} · ${boostTxt}`),
        buyB
      ));
    }
    boxEl.append(conv);

    // Action row: Equip Best, Merge All, Unlock Slot
    const merges = RMOD.findMergeable(rb.inv || []);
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
        grid.append(el('div', { class: 'rb-chip' + (eqSet.has(inst.uid) ? ' eq' : ''), style: `border-color:${rar.color}` },
          el('div', { class: 'rb-name', style: `color:${rar.color}` }, `${def.icon || ''} ${def.name} ${stars}`),
          el('div', { class: 'rb-meta' }, `${eqSet.has(inst.uid) ? '✓ Equipped · ' : ''}+${pct}% ${scopeLabel}`)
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
          el('span', { class: 'pf-sub' }, `${f.ownedCount}/${f.padCount} pads · +$${fmt(f.income)}/s${tr ? ` · ${tr.icon} ${tr.name}` : ''}`)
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
    g.fillText((tag + pad.label).slice(0, 28), 220, 48);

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
      return `Starts sales (+$${fmt(startRate)}/s)`;
    }
    const d = PADS.padDelta(st.owned, pad.id, st.themeId, st.floor, em, st.trait);
    if (d.dPerSec > 0 && d.pct > 0) return `+$${fmt(d.dPerSec)}/s (+${d.pct}%)`;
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
    const key = activeBots.map((b) => `${b.inst.uid}:${b.inst.id}:${b.inst.tier}`).join('|') + '@' + st.themeId;
    if (key === st.robotSquadKey) return;
    st.robotSquadKey = key;

    while (robotSquadGroup.children.length) robotSquadGroup.remove(robotSquadGroup.children[0]);
    st.robotSquad = [];

    const count = activeBots.length;
    if (!count) return;

    for (let i = 0; i < count; i++) {
      const { inst, def } = activeBots[i];
      const rar = RMOD.RARITIES[def.rarity] || RMOD.RARITIES.common;
      const matchesFloor = def.theme === 'all' || def.theme === st.themeId;
      const tier = inst.tier || 1;

      const botG = new THREE.Group();

      // Sleek studio capsule chassis tinted by rarity
      const hull = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 2), satin(rar.color));
      hull.scale.set(1.0, 1.15, 0.92);
      const collar = cyl(0.28, 0.30, 0.10, brushed('#334155'), 16);
      collar.position.y = -0.18;

      // Clean dark face plate + glowing visor strip
      const face = box(0.38, 0.16, 0.14, matte('#0f172a'));
      face.position.set(0, 0.08, 0.24);
      const visor = box(0.30, 0.06, 0.04, accentGlow(matchesFloor ? '#e0f2fe' : '#94a3b8', matchesFloor ? 1.55 : 0.9));
      visor.position.set(0, 0.08, 0.31);

      // Twin floating stabilizer pods
      const podL = box(0.10, 0.26, 0.16, brushed('#475569')); podL.position.set(-0.36, -0.02, 0);
      const podR = box(0.10, 0.26, 0.16, brushed('#475569')); podR.position.set(0.36, -0.02, 0);

      // Underside hover thruster ring
      const hoverRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.032, 8, 20), accentGlow(rar.color, 1.15));
      hoverRing.rotation.x = Math.PI / 2;
      hoverRing.position.y = -0.34;

      botG.add(hull, collar, face, visor, podL, podR, hoverRing);

      // Tier 2 / Tier 3 visual prestige accents
      let halo = null;
      if (tier >= 2) {
        halo = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.028, 8, 24), accentGlow(tier >= 3 ? '#facc15' : '#fde68a', 1.35));
        halo.rotation.x = Math.PI / 2;
        halo.position.y = 0.42;
        botG.add(halo);
      }
      if (tier >= 3) {
        const crownL = new THREE.Mesh(new THREE.OctahedronGeometry(0.10, 0), accentGlow('#facc15', 1.6));
        crownL.position.set(-0.44, 0.42, 0);
        const crownR = new THREE.Mesh(new THREE.OctahedronGeometry(0.10, 0), accentGlow('#facc15', 1.6));
        crownR.position.set(0.44, 0.42, 0);
        botG.add(crownL, crownR);
      }

      // Subtle pulsing work beam oriented toward the conveyor production line
      const beamMat = new THREE.MeshBasicMaterial({
        color: rar.color,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.14, 2.0, 10, 1, true), beamMat);
      beam.position.set(0, -1.35, 0);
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

    // In-world 3D Robot Conveyor Kiosk (south-west corner)
    buildRobotKiosk();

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
        // Stepped beveled plinth + brushed twin gantry + anodized head
        const foot = box(1.74, 0.16, 1.64, M('#1e293b', 0.42, 0.52)); foot.position.set(ax, 0.08, az);
        const plinth = box(1.52, 0.24, 1.42, M('#334155', 0.36, 0.58)); plinth.position.set(ax, 0.28, az);
        const leg1 = box(0.20, 2.05, 0.20, B('#64748b')); leg1.position.set(ax - 0.58, 1.22, az - 0.52);
        const leg2 = box(0.20, 2.05, 0.20, B('#64748b')); leg2.position.set(ax + 0.58, 1.22, az - 0.52);
        const brace = box(1.26, 0.12, 0.12, B('#475569')); brace.position.set(ax, 1.35, az - 0.52);
        const head = box(1.52, 0.62, 1.42, M(b.color || th.accent, 0.32, 0.55)); head.position.set(ax, 2.12, az);
        const headCap = box(1.38, 0.10, 1.28, B('#94a3b8')); headCap.position.set(ax, 2.48, az);
        const chute = cyl(0.32, 0.20, 0.52, B('#1e293b'), 14); chute.position.set(ax, 1.56, az);
        const ring = cyl(0.36, 0.36, 0.07, G(b.color || th.accent, 1.05), 16); ring.position.set(ax, 1.82, az);
        g.add(foot, plinth, leg1, leg2, brace, head, headCap, chute, ring);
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
        const plinth = box(2.24, 0.18, 2.24, M('#0f172a', 0.4, 0.55)); plinth.position.set(ax, 0.09, az);
        const body = box(1.98, 1.94, 1.98, M('#1e293b', 0.34, 0.62)); body.position.set(ax, 1.15, az);
        const topTrim = box(2.08, 0.12, 2.08, B('#64748b')); topTrim.position.set(ax, 2.12, az);
        const mouthFrame = box(0.20, 1.04, 1.34, B('#475569')); mouthFrame.position.set(ax - 1.02, 0.88, az);
        const mouth = box(0.14, 0.84, 1.14, G(b.color || '#22c55e', 1.15)); mouth.position.set(ax - 1.08, 0.88, az);
        const rod = cyl(0.16, 0.16, 0.45, B('#cbd5e1'), 12); rod.position.set(ax, 2.38, az);
        const stamp = box(1.24, 0.28, 1.24, M('#facc15', 0.28, 0.68)); stamp.position.set(ax, 2.32, az);
        g.add(plinth, body, topTrim, mouthFrame, mouth, rod, stamp);
        if (!isGhost) st.stamps.push({ mesh: stamp, baseY: 2.32, kick: 0 });
        if (b.prop) addProp(b.prop, ax + 0.2, 2.22, az, { h: 1.05 });
        break;
      }
      case 'furnace': {
        // Theme-adapted central processor / furnace straddling the conveyor belt
        const fCol = b.color || pal.furnaceGlow;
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

      // =====================================================================
      // 6 DISTINCT ANIMATED SET PIECES
      // =====================================================================
      case 'castingBay': {
        // 🏭 Theme 1: Molten Casting Bay
        const bx = ax, bz = az;
        const foot = box(6.5, 0.20, 3.1, M('#0f172a', 0.42, 0.55)); foot.position.set(bx, 0.10, bz);
        const plinth = box(6.1, 0.38, 2.75, M('#1e293b', 0.36, 0.62)); plinth.position.set(bx, 0.39, bz);
        const rim = box(6.2, 0.08, 2.85, B('#64748b')); rim.position.set(bx, 0.60, bz);
        const mold = box(3.6, 0.40, 1.5, M('#334155', 0.35, 0.68)); mold.position.set(bx, 0.84, bz + 0.15);
        const moldLiquid = box(3.1, 0.10, 1.05, G('#ff7a00', isGhost ? 0.5 : 1.55)); moldLiquid.position.set(bx, 1.06, bz + 0.15);
        const colL = box(0.52, 4.75, 0.52, B('#475569')); colL.position.set(bx - 2.6, 2.55, bz - 0.6);
        const colR = box(0.52, 4.75, 0.52, B('#475569')); colR.position.set(bx + 2.6, 2.55, bz - 0.6);
        const beam = box(6.0, 0.48, 0.68, M('#f59e0b', 0.32, 0.62)); beam.position.set(bx, 4.92, bz - 0.6);
        const beamTrim = box(6.1, 0.08, 0.74, B('#cbd5e1')); beamTrim.position.set(bx, 5.18, bz - 0.6);

        const ladlePivot = new THREE.Group();
        ladlePivot.position.set(bx, 3.65, bz - 0.15);
        const pot = cyl(0.92, 0.75, 1.35, M('#334155', 0.34, 0.72), 18);
        const potBand = cyl(0.95, 0.95, 0.14, B('#94a3b8'), 18); potBand.position.y = 0.22;
        const topGlow = cyl(0.84, 0.84, 0.12, G('#ff9500', 1.65), 18); topGlow.position.y = 0.64;
        ladlePivot.add(pot, potBand, topGlow);

        const stream = cyl(0.16, 0.24, 2.5, G('#ffae00', 1.95), 12);
        stream.position.set(bx, 2.15, bz + 0.15);
        if (!isGhost) stream.visible = false;

        g.add(foot, plinth, rim, mold, moldLiquid, colL, colR, beam, beamTrim, ladlePivot, stream);
        if (!isGhost) {
          const cl = new THREE.PointLight('#ff7a00', 3.6, 22);
          cl.position.set(bx, 2.6, bz + 0.6);
          g.add(cl);
          st.ladle = ladlePivot;
          st.pourStream = stream;
          st.moldGlow = moldLiquid;
        }
        break;
      }

      case 'resonatorChamber': {
        // 💎 Theme 2: Prismatic Resonator Chamber — growing/pulsing amethyst crystal spire + orbiting shards
        const bx = ax, bz = az;
        const foot = cyl(2.95, 3.15, 0.22, M('#0f172a', 0.4, 0.55), 12); foot.position.set(bx, 0.11, bz);
        const base = cyl(2.55, 2.8, 0.38, M('#1e1b4b', 0.34, 0.62), 12); base.position.set(bx, 0.41, bz);
        const ring = cyl(2.15, 2.15, 0.12, G('#c084fc', 1.35), 24); ring.position.set(bx, 0.66, bz);
        const spire = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), G('#a855f7', 1.6));
        spire.scale.set(0.85, 2.15, 0.85);
        spire.position.set(bx, 2.75, bz);
        const orbit = new THREE.Group();
        orbit.position.set(bx, 2.85, bz);
        for (let i = 0; i < 4; i++) {
          const ang = (i / 4) * Math.PI * 2;
          const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), G(i % 2 ? '#22d3ee' : '#e879f9', 1.5));
          shard.scale.set(0.7, 1.6, 0.7);
          shard.position.set(Math.cos(ang) * 1.9, (i % 2 ? 0.35 : -0.35), Math.sin(ang) * 1.9);
          orbit.add(shard);
        }
        for (let i = 0; i < 4; i++) {
          const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
          const post = box(0.22, 4.5, 0.22, B('#6d28d9'));
          post.position.set(bx + Math.cos(ang) * 2.25, 2.6, bz + Math.sin(ang) * 2.25);
          g.add(post);
        }
        const cap = cyl(2.3, 2.5, 0.32, M('#312e81', 0.34, 0.65), 12); cap.position.set(bx, 5.0, bz);
        const capRim = cyl(2.48, 2.48, 0.08, B('#c4b5fd'), 12); capRim.position.set(bx, 5.18, bz);
        g.add(foot, base, ring, spire, orbit, cap, capRim);
        if (!isGhost) {
          const pl = new THREE.PointLight('#c084fc', 3.6, 24);
          pl.position.set(bx, 3.0, bz + 0.8);
          g.add(pl);
          st.setpieceAnim = { kind: 'crystal', spire, orbit, light: pl };
        }
        break;
      }

      case 'holoStage': {
        // 🕹️ Theme 3: Holo-Stage Equalizer — pulsing neon equalizer bars & spinning holo-star
        const bx = ax, bz = az;
        const foot = box(6.5, 0.18, 3.1, M('#090d1a', 0.42, 0.55)); foot.position.set(bx, 0.09, bz);
        const deck = box(6.15, 0.36, 2.75, M('#0f172a', 0.34, 0.62)); deck.position.set(bx, 0.36, bz);
        const trim = box(6.28, 0.10, 2.88, G('#ec4899', 1.25)); trim.position.set(bx, 0.58, bz);
        const bars = [];
        const cols = ['#ec4899', '#f43f5e', '#facc15', '#22d3ee', '#a855f7'];
        for (let i = 0; i < 9; i++) {
          const bar = box(0.44, 2.2, 0.44, G(cols[i % cols.length], 1.45));
          bar.position.set(bx + (i - 4) * 0.62, 1.75, bz - 0.5);
          g.add(bar);
          bars.push({ mesh: bar, phase: i * 0.75 });
        }
        const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.66, 0), G('#facc15', 1.75));
        star.position.set(bx, 4.35, bz + 0.2);
        const archL = box(0.34, 4.8, 0.34, B('#312e81')); archL.position.set(bx - 2.9, 2.68, bz - 0.8);
        const archR = box(0.34, 4.8, 0.34, B('#312e81')); archR.position.set(bx + 2.9, 2.68, bz - 0.8);
        const archT = box(6.2, 0.36, 0.44, G('#22d3ee', 1.2)); archT.position.set(bx, 5.15, bz - 0.8);
        g.add(foot, deck, trim, star, archL, archR, archT);
        if (!isGhost) {
          const pl = new THREE.PointLight('#ec4899', 3.6, 24);
          pl.position.set(bx, 3.0, bz + 1.0);
          g.add(pl);
          st.setpieceAnim = { kind: 'arcade', bars, star, light: pl };
        }
        break;
      }

      case 'glassConservatory': {
        // 🌿 Theme 4: Floating Glass Conservatory — lush greenery & sunlit glass dome + pollen motes
        const bx = ax, bz = az;
        const foot = cyl(3.05, 3.22, 0.22, M('#334155', 0.5, 0.35), 18); foot.position.set(bx, 0.11, bz);
        const plinth = cyl(2.75, 2.95, 0.38, M('#475569', 0.45, 0.35), 18); plinth.position.set(bx, 0.41, bz);
        const brassRim = cyl(2.82, 2.82, 0.08, B('#d97706'), 18); brassRim.position.set(bx, 0.62, bz);
        const lawn = cyl(2.55, 2.55, 0.12, M('#16a34a', 0.78, 0.06), 18); lawn.position.set(bx, 0.66, bz);
        const trunk = cyl(0.26, 0.40, 2.1, M('#78350f', 0.82, 0.08), 10); trunk.position.set(bx, 1.72, bz);
        const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45, 1), M('#22c55e', 0.65, 0.1));
        canopy.position.set(bx, 3.12, bz);
        const domeMat = isGhost ? ghostMat : new THREE.MeshStandardMaterial({ color: '#bae6fd', transparent: true, opacity: 0.22, roughness: 0.08, metalness: 0.22, depthWrite: false });
        const dome = new THREE.Mesh(new THREE.SphereGeometry(2.65, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
        dome.position.set(bx, 0.68, bz);
        const motes = new THREE.Group();
        motes.position.set(bx, 2.6, bz);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const m = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), G('#fef08a', 1.8));
          m.position.set(Math.cos(a) * 1.7, Math.sin(i * 1.7) * 0.6, Math.sin(a) * 1.7);
          motes.add(m);
        }
        g.add(foot, plinth, brassRim, lawn, trunk, canopy, dome, motes);
        if (!isGhost) {
          const pl = new THREE.PointLight('#fef08a', 3.5, 24);
          pl.position.set(bx, 4.2, bz + 0.6);
          g.add(pl);
          st.setpieceAnim = { kind: 'garden', canopy, motes, light: pl };
        }
        break;
      }

      case 'auroraCore': {
        // ❄️ Theme 5: Aurora Cryo-Core — frosted crystal core & waving aurora beams
        const bx = ax, bz = az;
        const foot = cyl(2.95, 3.15, 0.22, M('#082032', 0.35, 0.6), 8); foot.position.set(bx, 0.11, bz);
        const base = cyl(2.55, 2.82, 0.38, M('#0f2942', 0.30, 0.65), 8); base.position.set(bx, 0.41, bz);
        const rim = cyl(2.62, 2.62, 0.08, B('#7dd3fc'), 8); rim.position.set(bx, 0.62, bz);
        const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 0), G('#38bdf8', 1.65));
        core.position.set(bx, 2.45, bz);
        const ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.11, 12, 28), G('#67e8f9', 1.35));
        ring1.position.set(bx, 2.45, bz);
        const ring2 = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.085, 12, 28), G('#2dd4bf', 1.25));
        ring2.position.set(bx, 2.45, bz);
        ring2.rotation.x = Math.PI / 3;
        const curtains = [];
        for (let i = 0; i < 3; i++) {
          const cMat = isGhost ? ghostMat : new THREE.MeshBasicMaterial({ color: i === 1 ? '#34d399' : '#38bdf8', transparent: true, opacity: 0.30, side: THREE.DoubleSide, depthWrite: false });
          const cur = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1.5), cMat);
          cur.position.set(bx + (i - 1) * 0.4, 4.75, bz - 0.5 + i * 0.45);
          g.add(cur);
          curtains.push({ mesh: cur, phase: i * 1.4 });
        }
        g.add(foot, base, rim, core, ring1, ring2);
        if (!isGhost) {
          const pl = new THREE.PointLight('#38bdf8', 3.6, 24);
          pl.position.set(bx, 3.0, bz + 0.8);
          g.add(pl);
          st.setpieceAnim = { kind: 'ice', core, ring1, ring2, curtains, light: pl };
        }
        break;
      }

      case 'singularityRing': {
        // ⚡ Theme 6: Singularity Containment Ring — 3 spinning gyroscopic rings around a pulsing core
        const bx = ax, bz = az;
        const foot = box(6.35, 0.20, 3.1, M('#090d16', 0.4, 0.65)); foot.position.set(bx, 0.10, bz);
        const plinth = box(5.95, 0.38, 2.75, M('#111827', 0.32, 0.72)); plinth.position.set(bx, 0.39, bz);
        const rim = box(6.05, 0.08, 2.85, B('#facc15')); rim.position.set(bx, 0.60, bz);
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 16), G('#fef08a', 1.85));
        orb.position.set(bx, 2.88, bz);
        const r1 = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.10, 12, 32), G('#facc15', 1.5)); r1.position.set(bx, 2.88, bz);
        const r2 = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.09, 12, 32), G('#38bdf8', 1.4)); r2.position.set(bx, 2.88, bz);
        const r3 = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.08, 12, 32), G('#f43f5e', 1.35)); r3.position.set(bx, 2.88, bz);
        const pilL = box(0.42, 4.6, 0.56, B('#334155')); pilL.position.set(bx - 2.65, 2.62, bz);
        const pilR = box(0.42, 4.6, 0.56, B('#334155')); pilR.position.set(bx + 2.65, 2.62, bz);
        g.add(foot, plinth, rim, orb, r1, r2, r3, pilL, pilR);
        if (!isGhost) {
          const pl = new THREE.PointLight('#facc15', 3.8, 26);
          pl.position.set(bx, 2.9, bz + 0.9);
          g.add(pl);
          st.setpieceAnim = { kind: 'quantum', orb, r1, r2, r3, light: pl };
        }
        break;
      }

      case 'volcanicConduit': {
        // 🌋 Theme 7: Magma Forge — glowing magma pillar & rising lava rings
        const bx = ax, bz = az;
        const foot = cyl(3.0, 3.25, 0.24, M('#1c0d0c', 0.5, 0.4), 8); foot.position.set(bx, 0.12, bz);
        const plinth = cyl(2.6, 2.85, 0.42, M('#2b1412', 0.42, 0.52), 8); plinth.position.set(bx, 0.44, bz);
        const rim = cyl(2.68, 2.68, 0.09, G('#ef4444', 1.2), 16); rim.position.set(bx, 0.68, bz);
        const pillar = cyl(0.68, 0.85, 4.4, G('#f97316', 1.8), 16); pillar.position.set(bx, 2.88, bz);
        const core = cyl(0.38, 0.48, 4.6, G('#fef08a', 2.0), 12); core.position.set(bx, 2.92, bz);
        const rings = [];
        for (let i = 0; i < 3; i++) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(1.55 + i * 0.25, 0.11, 10, 28), G(i % 2 ? '#facc15' : '#ef4444', 1.55));
          ring.rotation.x = Math.PI / 2;
          ring.position.set(bx, 1.4 + i * 1.2, bz);
          g.add(ring);
          rings.push({ mesh: ring, phase: i * 2.1, baseY: 1.4 + i * 1.2 });
        }
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
          const pylon = box(0.42, 4.5, 0.42, M('#1f2937', 0.4, 0.65));
          pylon.position.set(bx + Math.cos(a) * 2.35, 2.55, bz + Math.sin(a) * 2.35);
          const tip = box(0.28, 0.35, 0.28, G('#f97316', 1.4));
          tip.position.set(bx + Math.cos(a) * 2.35, 4.95, bz + Math.sin(a) * 2.35);
          g.add(pylon, tip);
        }
        g.add(foot, plinth, rim, pillar, core);
        if (!isGhost) {
          const pl = new THREE.PointLight('#f97316', 3.8, 25);
          pl.position.set(bx, 3.0, bz + 0.9);
          g.add(pl);
          st.setpieceAnim = { kind: 'magma', pillar, rings, light: pl };
        }
        break;
      }

      case 'biolumeCanopy': {
        // 🍄 Theme 8: Biolume Grotto — giant glowing mushroom tree & floating spores
        const bx = ax, bz = az;
        const foot = cyl(3.0, 3.2, 0.22, M('#0b2022', 0.65, 0.2), 14); foot.position.set(bx, 0.11, bz);
        const moss = cyl(2.7, 2.9, 0.34, M('#115e59', 0.72, 0.15), 14); moss.position.set(bx, 0.38, bz);
        const stalk = cyl(0.42, 0.68, 2.8, M('#99f6e4', 0.45, 0.25), 14); stalk.position.set(bx, 1.85, bz);
        const gills = cyl(2.15, 0.48, 0.45, G('#2dd4bf', 1.45), 18); gills.position.set(bx, 3.25, bz);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(2.35, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), M('#0d9488', 0.4, 0.3));
        cap.scale.set(1, 0.68, 1);
        cap.position.set(bx, 3.35, bz);
        // Glowing spots on the giant mushroom cap
        const capGroup = new THREE.Group();
        capGroup.position.set(bx, 3.35, bz);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const spot = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), G(i % 2 ? '#c084fc' : '#5eead4', 1.65));
          spot.position.set(Math.cos(a) * 1.45, 0.95, Math.sin(a) * 1.45);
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
        g.add(foot, moss, stalk, gills, cap, capGroup, spores);
        if (!isGhost) {
          const pl = new THREE.PointLight('#2dd4bf', 3.6, 25);
          pl.position.set(bx, 3.2, bz + 0.9);
          g.add(pl);
          st.setpieceAnim = { kind: 'biolume', capGroup, spores, light: pl };
        }
        break;
      }

      case 'grandOrrery': {
        // ⚙️ Theme 9: Clockwork Spire — giant meshing brass gears & orbiting planets
        const bx = ax, bz = az;
        const foot = cyl(3.05, 3.22, 0.22, M('#1c130b', 0.45, 0.5), 16); foot.position.set(bx, 0.11, bz);
        const plinth = cyl(2.7, 2.9, 0.40, M('#451a03', 0.38, 0.6), 16); plinth.position.set(bx, 0.42, bz);
        const brassRim = cyl(2.78, 2.78, 0.10, B('#f59e0b'), 16); brassRim.position.set(bx, 0.65, bz);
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
        mkGear(1.15, bx - 1.15, 0.85, bz + 0.15, '#d97706', 1.2);
        mkGear(0.95, bx + 1.05, 0.85, bz - 0.15, '#f59e0b', -1.45);
        mkGear(0.75, bx, 1.15, bz - 0.85, '#b45309', 1.8);

        const spire = cyl(0.18, 0.28, 2.4, B('#d97706'), 12); spire.position.set(bx, 1.85, bz);
        const sun = new THREE.Mesh(new THREE.SphereGeometry(0.58, 16, 14), G('#fbbf24', 1.9)); sun.position.set(bx, 3.25, bz);
        const orrery = new THREE.Group();
        orrery.position.set(bx, 3.25, bz);
        const pCols = ['#38bdf8', '#f43f5e', '#4ade80'];
        for (let i = 0; i < 3; i++) {
          const rad = 1.15 + i * 0.55;
          const track = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.035, 8, 32), B('#f59e0b'));
          track.rotation.x = Math.PI / 2;
          const arm = new THREE.Group();
          const planet = new THREE.Mesh(new THREE.SphereGeometry(0.20 + i * 0.04, 12, 10), G(pCols[i], 1.45));
          planet.position.set(rad, (i - 1) * 0.22, 0);
          arm.add(planet);
          orrery.add(track, arm);
          gears.push({ mesh: arm, speed: (1.5 - i * 0.35) * (i % 2 ? -1 : 1) });
        }
        g.add(foot, plinth, brassRim, spire, sun, orrery);
        if (!isGhost) {
          const pl = new THREE.PointLight('#fbbf24', 3.6, 25);
          pl.position.set(bx, 3.4, bz + 0.9);
          g.add(pl);
          st.setpieceAnim = { kind: 'clockwork', gears, sun, light: pl };
        }
        break;
      }

      case 'mainframeCore': {
        // 🌐 Theme 10: Cyber Vault — hovering holographic cube matrix & rising data streams
        const bx = ax, bz = az;
        const foot = box(6.3, 0.20, 3.1, M('#050b14', 0.38, 0.65)); foot.position.set(bx, 0.10, bz);
        const plinth = box(5.9, 0.36, 2.75, M('#0c192c', 0.30, 0.72)); plinth.position.set(bx, 0.38, bz);
        const rim = box(6.0, 0.08, 2.85, G('#06b6d4', 1.35)); rim.position.set(bx, 0.59, bz);
        const outerMat = isGhost ? ghostMat : new THREE.MeshBasicMaterial({ color: '#22d3ee', wireframe: true });
        const outerCube = new THREE.Mesh(new THREE.BoxGeometry(1.95, 1.95, 1.95), outerMat);
        outerCube.position.set(bx, 2.85, bz);
        const innerCube = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.95), G('#a855f7', 1.75));
        innerCube.position.set(bx, 2.85, bz);
        const subCubes = new THREE.Group();
        subCubes.position.set(bx, 2.85, bz);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const sc = box(0.32, 0.32, 0.32, G(i % 2 ? '#22d3ee' : '#4ade80', 1.55));
          sc.position.set(Math.cos(a) * 1.95, Math.sin(i * 1.5) * 0.75, Math.sin(a) * 1.95);
          subCubes.add(sc);
        }
        const streams = [];
        for (let i = 0; i < 4; i++) {
          const sx = bx + (i < 2 ? -2.45 : 2.45);
          const sz = bz + (i % 2 === 0 ? -0.85 : 0.85);
          const col = box(0.24, 4.4, 0.24, M('#0f172a', 0.3, 0.7)); col.position.set(sx, 2.55, sz);
          const pulse = box(0.30, 0.65, 0.30, G(i % 2 ? '#06b6d4' : '#4ade80', 1.8)); pulse.position.set(sx, 1.2, sz);
          g.add(col, pulse);
          streams.push({ mesh: pulse, phase: i * 1.5 });
        }
        g.add(foot, plinth, rim, outerCube, innerCube, subCubes);
        if (!isGhost) {
          const pl = new THREE.PointLight('#06b6d4', 3.8, 26);
          pl.position.set(bx, 3.0, bz + 1.0);
          g.add(pl);
          st.setpieceAnim = { kind: 'cyber', outerCube, innerCube, subCubes, streams, light: pl };
        }
        break;
      }

      default: {
        const b0 = box(1.2, 1.2, 1.2, M('#64748b')); b0.position.set(ax, 0.6, az); g.add(b0);
      }
    }
    return g;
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
    const unlocked = new Set(PADS.availablePads(st.owned, st.themeId).map((p) => p.id));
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
    ensureHud();
    if (!st.hud) return;

    if (!st.inPads && !st.embedded) {
      st.hud.tip.classList.add('hidden');
      st.hud.picker.classList.add('hidden');
      st.hud.roboBox.classList.add('hidden');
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

  function tickOres(dt, t) {
    const th = activeTheme();
    const bd = PADS.incomeBreakdown(st.owned, st.themeId, st.floor, activeExtraMult(), st.trait);
    if (!bd.belt || bd.rate <= 0) {
      while (st.ores.length) { oreGroup.remove(st.ores.pop().mesh); }
      return;
    }
    // Prismatic shimmer hue cycle
    if (mutOreMats.prismatic && mutOreMats.prismatic.color && typeof t === 'number') {
      mutOreMats.prismatic.color.setHSL((t * 0.55) % 1, 0.92, 0.64);
      if (mutOreMats.prismatic.emissive) mutOreMats.prismatic.emissive.setHSL((t * 0.55) % 1, 0.92, 0.58);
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
    st.oreSpawnAcc += dt * Math.min(5.0, effRate);
    while (st.oreSpawnAcc >= 1 && st.ores.length < 18 && dropperXs.length) {
      st.oreSpawnAcc -= 1;
      const sx = dropperXs[Math.floor(Math.random() * dropperXs.length)];
      if (st.ores.some((o) => Math.abs(o.x - sx) < 0.7)) continue;
      const mutLuck = st.trait && st.trait.effect && st.trait.effect.mutLuck ? st.trait.effect.mutLuck : 0;
      const mut = PADS.rollOreMutations ? PADS.rollOreMutations(st.themeId, undefined, mutLuck) : null;
      let initMat = mats.raw;
      if (mut && mut.mutated) {
        initMat = mut.ids.includes('prismatic') ? mutOreMats.prismatic
          : mut.ids.includes('molten') ? mutOreMats.molten : mutOreMats.frozen;
      }
      const mesh = new THREE.Mesh(mats.geo, initMat);
      if (mut && mut.mutated) mesh.scale.setScalar(mut.ids.length >= 2 ? 1.32 : 1.18);
      mesh.position.set(sx, 0.78 + (st.ores.length % 5) * 0.005, (Math.random() - 0.5) * 0.35);
      oreGroup.add(mesh);
      st.ores.push({ mesh, x: sx, stage1: false, stage2: false, mut });
    }
    const speed = (hasTurbo ? 3.8 : 2.5) * (1 + (bd.speedBonus || 0));
    for (let i = st.ores.length - 1; i >= 0; i--) {
      const o = st.ores[i];
      o.x += speed * dt;
      o.mesh.position.x = o.x;
      if (o.mut && o.mut.mutated) o.mesh.rotation.y += dt * 3.2;
      if (hasProc && !o.stage1 && o.x >= 0.2) {
        o.stage1 = true;
        if (st.themeId === 'foundry') o.mesh.geometry = STAGE1_GEO;
        if (!(o.mut && o.mut.mutated)) o.mesh.material = mats.stage1;
      }
      if (hasUpgrader && !o.stage2 && o.x >= 2.6) {
        o.stage2 = true;
        if (!(o.mut && o.mut.mutated)) o.mesh.material = mats.stage2;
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
            addFloat(root.position.x + 7.6, root.position.y + 2.6, root.position.z, `+$${fmt(Math.round(bd.oreValue))}`, '#4ade80');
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
      if (pad && addFloat) {
        const prefix = m.autoBuilt ? '⚡ ' : '✓ ';
        addFloat(root.position.x + pad.pos[0], root.position.y + 2.2, root.position.z + pad.pos[1], `${prefix}${pad.label}`, m.isSetpiece ? '#facc15' : (m.autoBuilt ? '#38bdf8' : '#4ade80'));
      }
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

  function tickAnims(dt, t) {
    // Pop-in elastic bounce animation for newly built structures
    const pNow = performance.now();
    for (const entry of st.builtMeshes.values()) {
      if (entry.bornAt) {
        const u = Math.min(1, (pNow - entry.bornAt) / 420);
        const s = u < 0.72 ? 0.05 + (u / 0.72) * 1.07 : 1.12 - ((u - 0.72) / 0.28) * 0.12;
        entry.group.scale.setScalar(s);
        if (u >= 1) { entry.group.scale.setScalar(1); entry.bornAt = 0; }
      }
    }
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
      r.group.position.set(r.baseX + swayX, r.baseY + bob, r.baseZ + swayZ);
      r.group.lookAt(r.baseX + swayX * 0.4, 0.75, 0);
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
    st.nearKiosk = Math.hypot(st.x - KIOSK_POS[0], st.z - (KIOSK_POS[1] - 0.85)) < 2.6;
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
    st.nearKiosk = Math.hypot(st.x - KIOSK_POS[0], st.z - (KIOSK_POS[1] - 0.85)) < 2.6;
    st.nearTrophy = false;
    tickAnims(dt, t);
    tickOres(dt, t);
    updateHud();
  }

  return {
    enter,
    onMsg,
    update,
    updateInTower,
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
      };
    },
    setPos: (x, z) => { st.x = x; st.z = z; send({ t: 'padMove', x, z }); },
    gotoFloor: (floor) => send({ t: 'padGotoFloor', floor }),
    openRobotShop: (tab = 'robots') => { ensureHud(); st.kioskTab = tab; toggleRobots(true); },
  };
}
