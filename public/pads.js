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

  const st = {
    inPads: false,
    enabled: false,
    floor: 0,
    unlockedFloors: 1,
    maxFloors: PADS.PRESTIGE_FLOORS || 50,
    prestige: 0,
    prestigeMult: 1,
    canPrestige: false,
    autoBuild: false,
    autoBuildOn: false,
    lastAutoStepAt: 0,
    prestigeConfirmOpen: false,
    themeId: 'foundry',
    themeMeta: PADS.floorMeta(0),
    floorSummaries: [],
    cash: PADS.START_CASH,
    earned: 0,
    income: 0,        // total income across all built floors (matches server settlement)
    floorIncome: 0,   // current floor income
    owned: new Set(),
    complete: false,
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
    elevGlowMeshes: [],
    furnaceLight: null,
    hallLights: [],
    spinners: [],
    stamps: [],
    ladle: null,
    pourStream: null,
    moldGlow: null,
    setpieceAnim: null, // theme-specific setpiece animation handles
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
      #padsHud{position:fixed;top:max(10px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:15;
        display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px;max-width:min(95vw,760px);
        background:rgba(15,23,42,.90);border:1px solid rgba(249,115,22,.45);border-radius:14px;padding:8px 12px;
        color:#f8fafc;font:600 13px/1.25 Inter,system-ui,sans-serif;box-shadow:0 8px 26px rgba(0,0,0,.45);backdrop-filter:blur(6px)}
      #padsHud.hidden{display:none}
      #padsHud .ph-stat{display:flex;align-items:center;gap:6px;white-space:nowrap}
      #padsHud .ph-title{font-weight:800;color:#f8fafc}
      #padsHud .ph-tier{background:rgba(251,191,36,.22);border:1px solid #fbbf24;color:#fde68a;border-radius:6px;padding:1px 6px;font-size:11px;font-weight:800}
      #padsHud .ph-cash{color:#4ade80;font-weight:800;font-size:15px}
      #padsHud .ph-inc{color:#fbbf24;font-weight:700}
      #padsHud .ph-prog{color:#cbd5e1;font-size:12px}
      #padsHud .ph-btn{min-height:44px;padding:0 12px;border-radius:10px;border:1px solid rgba(255,255,255,.18);
        background:rgba(30,41,59,.92);color:#f8fafc;font:700 13px Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap}
      #padsHud .ph-btn:hover{background:rgba(51,65,85,.95)}
      #padsHud .ph-btn.buy{background:linear-gradient(135deg,#16a34a,#22c55e);border-color:#86efac;color:#052e16}
      #padsHud .ph-btn.buy:disabled{background:rgba(120,53,15,.75);border-color:#f59e0b;color:#fde68a;cursor:default}
      #padsHud .ph-btn.elev{background:linear-gradient(135deg,#d97706,#f59e0b);border-color:#fde047;color:#1c1917}
      #padsHud .ph-btn.prestige{background:linear-gradient(135deg,#7c3aed,#db2777);border-color:#f9a8d4;color:#fff}
      #padsHud .ph-btn.prestige:disabled{background:rgba(30,41,59,.7);border-color:rgba(148,163,184,.25);color:#64748b;cursor:default}
      #padsHud .ph-btn.auto-on{background:linear-gradient(135deg,#0284c7,#06b6d4);border-color:#67e8f9;color:#082f49}
      #padsHud .ph-btn.danger{background:rgba(127,29,29,.85);border-color:rgba(248,113,113,.5)}
      #padsHud .ph-pres{background:rgba(168,85,247,.25);border:1px solid #c084fc;color:#e9d5ff;border-radius:6px;padding:1px 6px;font-size:11px;font-weight:800}
      #padsPrestige{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);z-index:20;
        width:min(92vw,420px);background:rgba(15,23,42,.97);border:2px solid #c084fc;border-radius:16px;padding:16px;
        color:#f8fafc;font:600 13px/1.45 Inter,system-ui,sans-serif;box-shadow:0 20px 50px rgba(0,0,0,.7);backdrop-filter:blur(8px)}
      #padsPrestige.hidden{display:none}
      #padsPrestige .pp-title{font-size:17px;font-weight:800;color:#f5d0fe;margin-bottom:8px}
      #padsPrestige .pp-box{background:rgba(30,41,59,.85);border:1px solid rgba(192,132,252,.35);border-radius:10px;padding:10px;margin:8px 0}
      #padsPrestige .pp-keep{color:#86efac}
      #padsPrestige .pp-reset{color:#fca5a5}
      #padsPrestige .pp-acts{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}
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
      @media (max-width:640px){#padsHud{padding:6px 8px;gap:6px;font-size:12px}#padsHud .ph-btn{padding:0 10px;font-size:12px}#padsTip{bottom:172px}}
    `;
    document.head.appendChild(s);
  }

  function ensureHud() {
    if (st.hud) return;
    ensureCss();
    const titleEl = el('span', { class: 'ph-title' }, '🏭 Floor 1 · The Foundry');
    const tierEl = el('span', { class: 'ph-tier', style: 'display:none' }, 'Tier 2');
    const presEl = el('span', { class: 'ph-pres', style: 'display:none' }, '🌟 P1');
    const progEl = el('span', { class: 'ph-prog' }, '0/24 pads');
    const cashEl = el('span', { class: 'ph-cash' }, '$100');
    const incEl = el('span', { class: 'ph-inc' }, '+$0/s');
    const floorsBtn = el('button', {
      class: 'ph-btn elev',
      style: 'display:none',
      title: 'Switch between unlocked floors',
      onclick: () => { st.roboOpen = false; st.prestigeConfirmOpen = false; renderRobots(); renderPrestigeConfirm(); toggleFloorPicker(); },
    }, '🛗 Floors');
    const roboBtn = el('button', {
      class: 'ph-btn',
      style: 'border-color:rgba(56,189,248,.55);color:#bae6fd',
      title: 'Tower-Wide Robot Team & Lobby Conveyor',
      onclick: () => { st.prestigeConfirmOpen = false; renderPrestigeConfirm(); toggleRobots(); },
    }, '🤖 Robots');
    const autoBtn = el('button', {
      class: 'ph-btn',
      title: 'Auto-Build cascades previously owned pads after Prestige (survives Prestige!)',
      onclick: () => {
        if (!st.autoBuild) send({ t: 'padBuyAutoBuild' });
        else send({ t: 'padToggleAutoBuild' });
      },
    }, `⚡ Auto-Build ($${fmt(PADS.AUTOBUILD_COST)})`);
    const prestigeBtn = el('button', {
      class: 'ph-btn prestige',
      disabled: true,
      title: `Complete ${PADS.PRESTIGE_MIN_FLOORS} floors to Prestige (+${PADS.PRESTIGE_FLOORS} max floors & +50% permanent income)`,
      onclick: () => {
        if (!st.canPrestige) return;
        st.floorPickerOpen = false; st.roboOpen = false;
        renderFloorPicker(); renderRobots();
        st.prestigeConfirmOpen = !st.prestigeConfirmOpen;
        renderPrestigeConfirm();
      },
    }, '🌟 Prestige (+50 Floors)');
    const resetBtn = el('button', { class: 'ph-btn', title: 'Reset Pad Tower to Floor 1 ($100)', onclick: () => { st.floorPickerOpen = false; st.roboOpen = false; st.prestigeConfirmOpen = false; renderRobots(); renderPrestigeConfirm(); send({ t: 'padReset' }); } }, '↺ Reset');
    const exitBtn = el('button', { class: 'ph-btn danger', title: 'Return to world', onclick: () => { st.floorPickerOpen = false; st.roboOpen = false; st.prestigeConfirmOpen = false; renderRobots(); renderPrestigeConfirm(); send({ t: 'padLeave' }); } }, '🚪 Exit');
    const bar = el('div', { id: 'padsHud', class: 'hidden' },
      el('span', { class: 'ph-stat' }, titleEl, tierEl, presEl, progEl),
      el('span', { class: 'ph-stat' }, cashEl, incEl),
      roboBtn, autoBtn, prestigeBtn, floorsBtn, resetBtn, exitBtn
    );
    const actBtn = el('button', { class: 'ph-btn buy', onclick: () => onTapAction() }, 'Buy');
    const tip = el('div', { id: 'padsTip', class: 'hidden' }, actBtn);
    const picker = el('div', { id: 'padsFloors', class: 'hidden' });
    const roboBox = el('div', { id: 'padsRobots', class: 'hidden' });
    const prestigeBox = el('div', { id: 'padsPrestige', class: 'hidden' });
    document.body.append(bar, tip, picker, roboBox, prestigeBox);
    st.hud = { bar, titleEl, tierEl, presEl, cashEl, incEl, progEl, roboBtn, autoBtn, prestigeBtn, floorsBtn, exitBtn, tip, actBtn, picker, roboBox, prestigeBox };
  }

  function renderPrestigeConfirm() {
    if (!st.hud || !st.hud.prestigeBox) return;
    const boxEl = st.hud.prestigeBox;
    if (!st.inPads || !st.prestigeConfirmOpen || !st.canPrestige) {
      boxEl.classList.add('hidden');
      return;
    }
    const nextP = st.prestige + 1;
    const nextMult = PADS.prestigeMult(nextP);
    const nextMax = st.maxFloors + PADS.PRESTIGE_FLOORS;
    boxEl.innerHTML = '';
    boxEl.append(
      el('div', { class: 'pp-title' }, `🌟 Prestige ${st.prestige} → ${nextP}`),
      el('div', { class: 'pp-box' },
        el('div', {}, `✨ Permanent Income Multiplier: ×${st.prestigeMult.toFixed(1)} → ×${nextMult.toFixed(1)} (+50%)`),
        el('div', {}, `🏢 Max Tower Height: ${st.maxFloors} → ${nextMax} Floors (+${PADS.PRESTIGE_FLOORS} Floors)`),
      ),
      el('div', { class: 'pp-box' },
        el('div', { class: 'pp-keep' }, '✓ Survives Prestige: 🤖 Robot Team, ⚡ Auto-Build, & remembered pad blueprint'),
        el('div', { class: 'pp-reset' }, '↺ Resets: Tower floors back to Floor 1 & $100 starting cash'),
      ),
      el('div', { class: 'pp-acts' },
        el('button', { class: 'ph-btn', onclick: () => { st.prestigeConfirmOpen = false; renderPrestigeConfirm(); } }, 'Cancel'),
        el('button', {
          class: 'ph-btn prestige',
          onclick: () => { st.prestigeConfirmOpen = false; renderPrestigeConfirm(); send({ t: 'padPrestige' }); },
        }, '🌟 Confirm Prestige')
      )
    );
    boxEl.classList.remove('hidden');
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
    if (rb && st.hud.roboBtn) {
      const m = rb.mults && rb.mults[st.themeId] ? rb.mults[st.themeId] : 1;
      const pct = Math.round((m - 1) * 100);
      st.hud.roboBtn.textContent = `🤖 ${rb.equipped.length}/${rb.slots}` + (pct > 0 ? ` (+${pct}%)` : '');
    }
    const boxEl = st.hud.roboBox;
    if (!st.inPads || !st.roboOpen || !RMOD) {
      boxEl.classList.add('hidden');
      return;
    }
    boxEl.innerHTML = '';
    const closeBtn = el('button', { class: 'ph-btn', style: 'min-height:36px;padding:0 10px', onclick: () => toggleRobots(false) }, '✕');
    const slotsTxt = rb ? `${rb.equipped.length}/${rb.slots} equipped (max ${RMOD.MAX_SLOTS})` : 'Loading…';
    boxEl.append(el('div', { class: 'rb-hdr' },
      el('div', {}, el('b', { style: 'font-size:15px' }, '🤖 Tower-Wide Robot Team'), el('div', { class: 'rb-meta' }, `${slotsTxt} · Survives Prestige`)),
      closeBtn
    ));
    if (!rb) { boxEl.classList.remove('hidden'); return; }

    // Live Lobby Robot Conveyor
    boxEl.append(el('div', { class: 'rb-sec' }, '🏭 Live Lobby Robot Conveyor'));
    const conv = el('div', { class: 'rb-conv' });
    for (const o of rb.conveyor || []) {
      const def = RMOD.BY_ID[o.id];
      const rar = RMOD.RARITIES[o.rarity] || RMOD.RARITIES.common;
      const can = st.cash + 1e-6 >= o.cost;
      const boostTxt = def.scope === 'all' ? `+${Math.round(def.boost * 100)}% All Floors` : `+${Math.round(def.boost * 100)}% ${def.scope}`;
      const buyB = el('button', {
        class: 'ph-btn buy',
        style: 'min-height:38px;margin-top:auto;font-size:12px',
        disabled: !can,
        onclick: () => send({ t: 'roboBuy', cid: o.cid }),
      }, `$${fmt(o.cost)}`);
      conv.append(el('div', { class: 'rb-card', style: `border-color:${rar.color}` },
        el('div', { class: 'rb-name', style: `color:${rar.color}` }, `${rar.icon} ${def.name}`),
        el('div', { class: 'rb-meta' }, `${rar.label} · ${boostTxt}`),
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
        grid.append(el('div', { class: 'rb-chip' + (eqSet.has(inst.uid) ? ' eq' : ''), style: `border-color:${rar.color}` },
          el('div', { class: 'rb-name', style: `color:${rar.color}` }, `${def.name} ${stars}`),
          el('div', { class: 'rb-meta' }, `${eqSet.has(inst.uid) ? '✓ Equipped · ' : ''}+${pct}% ${def.scope === 'all' ? 'All' : def.scope}`)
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
    if (!st.inPads || !st.floorPickerOpen || st.unlockedFloors <= 1) {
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
          el('span', { class: 'pf-sub' }, `${f.ownedCount}/${f.padCount} pads · +$${fmt(f.income)}/s`)
        ),
        el('span', { style: 'font-weight:800;color:' + (isCur ? '#4ade80' : '#fbbf24') }, isCur ? 'HERE' : 'RIDE →')
      );
      boxEl.append(row);
    }
    boxEl.classList.remove('hidden');
  }

  function onTapAction() {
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
      const cost = PADS.padCost(pad, st.floor);
      if (st.cash + 1e-6 >= cost) attemptBuy(pad.id);
      else toast(`Need $${fmt(cost)} for ${pad.label}`, 'err');
    }
  }

  // ---- Floating readable sprite label for pads ----
  function makePadLabel(pad, cost, affordable, deltaTxt) {
    const c = document.createElement('canvas');
    c.width = 320; c.height = 128;
    const g = c.getContext('2d');
    const bg = affordable ? 'rgba(6, 78, 59, 0.92)' : 'rgba(69, 26, 3, 0.90)';
    const bd = affordable ? '#4ade80' : '#f59e0b';
    g.fillStyle = bg;
    g.strokeStyle = bd;
    g.lineWidth = 5;
    roundRect(g, 6, 6, 308, 116, 18);
    g.fill(); g.stroke();

    const tag = pad.group === 'opening' ? 'CHOICE · ' : pad.kind === 'setpiece' ? '★ FINAL · ' : '';
    g.textAlign = 'center';
    g.fillStyle = '#f8fafc';
    g.font = 'bold 20px Inter, system-ui, sans-serif';
    g.fillText((tag + pad.label).slice(0, 26), 160, 40);

    g.fillStyle = affordable ? '#86efac' : '#fde68a';
    g.font = '800 30px Inter, system-ui, sans-serif';
    g.fillText('$' + fmt(cost), 160, 80);

    g.fillStyle = '#e2e8f0';
    g.font = '600 18px Inter, system-ui, sans-serif';
    g.fillText(deltaTxt, 160, 108);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(2.3, 0.92, 1);
    return sp;
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }

  function describePadGain(pad) {
    const th = activeTheme();
    if (pad === th.pads[0]) return 'Starts production stream';
    if (pad === th.pads[1]) return 'Moves items to collector';
    if (pad === th.pads[2]) {
      const startRate = PADS.income([th.pads[0].id, th.pads[1].id, th.pads[2].id], st.themeId, st.floor);
      return `Starts sales (+$${fmt(startRate)}/s)`;
    }
    const d = PADS.padDelta(st.owned, pad.id, st.themeId, st.floor);
    if (d.dPerSec > 0 && d.pct > 0) return `+$${fmt(d.dPerSec)}/s (+${d.pct}%)`;
    if (pad.effect.valueMult) return `×${pad.effect.valueMult} item value`;
    if (pad.effect.rate) return `+${pad.effect.rate}/s output`;
    if (pad.effect.decorMult) return `+${Math.round(pad.effect.decorMult * 100)}% floor value`;
    if (pad.effect.setpieceMult) return `×${pad.effect.setpieceMult} floor + Next Floor ★`;
    return pad.desc.slice(0, 26);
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
    st.pourActive = false;
    st.pourT = 0;
    st.mountedFloor = -1;
  }

  // ---- Base themed hall (empty shell + cold outlines + elevator + Tier 2+ accent trim) ----
  function buildBaseRoom(th, meta) {
    const pal = th.palette || PADS.THEMES.foundry.palette;

    if (!st.embedded) {
      const floorMat = std(pal.floor, 0.85, 0.15);
      const floor = box(R.W, 0.4, R.D, floorMat);
      floor.position.set(0, -0.2, 0);
      roomGroup.add(floor);

      const wallMat = std(pal.wall, 0.82, 0.25);
      const nWall = box(R.W + 0.6, R.H, 0.5, wallMat); nWall.position.set(0, R.H / 2, -R.D / 2 - 0.25); roomGroup.add(nWall);
      const sWall = box(R.W + 0.6, R.H, 0.5, wallMat); sWall.position.set(0, R.H / 2, R.D / 2 + 0.25); roomGroup.add(sWall);
      const wWall = box(0.5, R.H, R.D, wallMat); wWall.position.set(-R.W / 2 - 0.25, R.H / 2, 0); roomGroup.add(wWall);
      const eWall = box(0.5, R.H, R.D, wallMat); eWall.position.set(R.W / 2 + 0.25, R.H / 2, 0); roomGroup.add(eWall);
      const ceil = box(R.W + 0.6, 0.35, R.D + 0.6, std(pal.ceil, 0.9, 0.2)); ceil.position.set(0, R.H + 0.175, 0); roomGroup.add(ceil);
    }

    // Tier 2+ richer accent trim bands along upper perimeter (cleanly offset from walls: zero z-fighting!)
    if (meta && meta.tier >= 2) {
      const trimMat = glow(meta.tint || '#fbbf24', 1.2);
      const tN = box(R.W - 0.8, 0.18, 0.12, trimMat); tN.position.set(0, R.H - 0.48, -R.D / 2 + 0.12);
      const tS = box(R.W - 0.8, 0.18, 0.12, trimMat); tS.position.set(0, R.H - 0.48, R.D / 2 - 0.12);
      const tW = box(0.12, 0.18, R.D - 0.8, trimMat); tW.position.set(-R.W / 2 + 0.12, R.H - 0.48, 0);
      const tE = box(0.12, 0.18, R.D - 0.8, trimMat); tE.position.set(R.W / 2 - 0.12, R.H - 0.48, 0);
      roomGroup.add(tN, tS, tW, tE);
    }

    // Cold outlines of key future stations (dynamically read from theme pads; hidden once built -> zero z-fighting!)
    const coldOutline = (key, x, z, w, d, col) => {
      const m = glowDecal(col, 0.45);
      const t = 0.08;
      const g = new THREE.Group();
      const s1 = new THREE.Mesh(new THREE.PlaneGeometry(w, t), m); s1.rotation.x = -Math.PI / 2; s1.position.set(x, 0.025, z - d / 2);
      const s2 = new THREE.Mesh(new THREE.PlaneGeometry(w, t), m); s2.rotation.x = -Math.PI / 2; s2.position.set(x, 0.025, z + d / 2);
      const s3 = new THREE.Mesh(new THREE.PlaneGeometry(t, d - t * 2), m); s3.rotation.x = -Math.PI / 2; s3.position.set(x - w / 2, 0.025, z);
      const s4 = new THREE.Mesh(new THREE.PlaneGeometry(t, d - t * 2), m); s4.rotation.x = -Math.PI / 2; s4.position.set(x + w / 2, 0.025, z);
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
      const frameMat = std(meta && meta.tier >= 2 ? '#64748b' : '#475569', 0.5, 0.6);
      const doorMat = std('#334155', 0.4, 0.7);
      const eL = box(0.35, 3.4, 0.6, frameMat); eL.position.set(-1.35, 1.7, 0);
      const eR = box(0.35, 3.4, 0.6, frameMat); eR.position.set(1.35, 1.7, 0);
      const eT = box(3.05, 0.4, 0.6, frameMat); eT.position.set(0, 3.4, 0);
      const dL = box(1.12, 3.1, 0.18, doorMat); dL.position.set(-0.58, 1.55, 0.12);
      const dR = box(1.12, 3.1, 0.18, doorMat); dR.position.set(0.58, 1.55, 0.12);
      const trimMat = glow('#475569', 0.4);
      const trim = box(2.8, 0.16, 0.16, trimMat); trim.position.set(0, 3.65, -0.22);
      const elevMat = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.2), glowDecal('#475569', 0.35));
      elevMat.rotation.x = -Math.PI / 2; elevMat.position.set(0, 0.03, -0.95);
      elevG.add(eL, eR, eT, dL, dR, trim, elevMat);
      roomGroup.add(elevG);
      st.elevGlowMeshes = [trim.material, elevMat.material];
    } else {
      st.elevGlowMeshes = [];
    }

    // Base ambient hall lights tinted to the active theme
    const baseL1 = new THREE.PointLight(pal.lightBase, 1.35, 26); baseL1.position.set(-5, 5.4, 2);
    const baseL2 = new THREE.PointLight(pal.lightBase, 1.35, 26); baseL2.position.set(5, 5.4, -2);
    roomGroup.add(baseL1, baseL2);
    st.hallLights = [baseL1, baseL2];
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
    const M = (col, r = 0.55, m = 0.45) => (isGhost ? ghostMat : std(col, r, m));
    const G = (col, i = 1.1) => (isGhost ? ghostMat : glow(col, i));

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
        const base = box(1.6, 0.4, 1.5, M('#334155', 0.6, 0.5));
        base.position.set(ax, 0.2, az);
        const leg1 = box(0.22, 2.2, 0.22, M('#475569', 0.5, 0.6)); leg1.position.set(ax - 0.62, 1.1, az - 0.55);
        const leg2 = box(0.22, 2.2, 0.22, M('#475569', 0.5, 0.6)); leg2.position.set(ax + 0.62, 1.1, az - 0.55);
        const head = box(1.5, 0.7, 1.4, M(b.color || th.accent, 0.45, 0.55)); head.position.set(ax, 2.15, az);
        const chute = cyl(0.32, 0.22, 0.55, M('#1e293b', 0.4, 0.7), 10); chute.position.set(ax, 1.58, az);
        const ring = cyl(0.36, 0.36, 0.08, G(b.color || th.accent, 1.15), 12); ring.position.set(ax, 1.82, az);
        g.add(base, leg1, leg2, head, chute, ring);
        if (b.prop) addProp(b.prop, ax, 2.45, az, { h: 1.0 });
        break;
      }
      case 'belt': {
        const len = b.len || 15.2;
        const deck = box(len, 0.38, 1.32, M('#1e293b', 0.7, 0.4)); deck.position.set(ax, 0.36, az);
        const railN = box(len, 0.14, 0.1, M(pal.rail, 0.45, 0.5)); railN.position.set(ax, 0.60, az - 0.64);
        const railS = box(len, 0.14, 0.1, M(pal.rail, 0.45, 0.5)); railS.position.set(ax, 0.60, az + 0.64);
        const strip = box(len - 0.2, 0.05, 1.08, M('#0f172a', 0.85, 0.2)); strip.position.set(ax, 0.57, az);
        g.add(deck, railN, railS, strip);
        for (let sx = -len / 2 + 0.8; sx <= len / 2 - 0.8; sx += 2.2) {
          const leg = box(0.18, 0.36, 1.2, M('#475569', 0.6, 0.5));
          leg.position.set(ax + sx, 0.18, az);
          g.add(leg);
        }
        break;
      }
      case 'turboBelt': {
        for (let sx = -6.0; sx <= 6.0; sx += 3.0) {
          const cog = cyl(0.28, 0.28, 0.14, G(pal.stripe, 1.1), 8);
          cog.rotation.x = Math.PI / 2;
          cog.position.set(sx, 0.42, 0.74);
          g.add(cog);
          if (!isGhost) st.spinners.push({ mesh: cog, axis: 'y', speed: 4.5 });
        }
        break;
      }
      case 'collector': {
        const body = box(2.0, 2.1, 2.0, M('#1e293b', 0.5, 0.6)); body.position.set(ax, 1.05, az);
        const mouth = box(0.25, 0.9, 1.2, G(b.color || '#22c55e', 1.3)); mouth.position.set(ax - 1.02, 0.85, az);
        const stamp = box(1.2, 0.35, 1.2, M('#facc15', 0.35, 0.65)); stamp.position.set(ax, 2.25, az);
        g.add(body, mouth, stamp);
        if (!isGhost) st.stamps.push({ mesh: stamp, baseY: 2.25, kick: 0 });
        if (b.prop) addProp(b.prop, ax + 0.2, 2.1, az, { h: 1.1 });
        break;
      }
      case 'furnace': {
        // Theme-adapted central processor / furnace straddling the conveyor belt
        const fCol = b.color || pal.furnaceGlow;
        const archN = box(2.2, 2.8, 0.48, M('#334155', 0.65, 0.55)); archN.position.set(ax, 1.4, az - 0.98);
        const pilL = box(0.42, 2.8, 0.48, M('#334155', 0.65, 0.55)); pilL.position.set(ax - 0.89, 1.4, az + 0.98);
        const pilR = box(0.42, 2.8, 0.48, M('#334155', 0.65, 0.55)); pilR.position.set(ax + 0.89, 1.4, az + 0.98);
        const sill = box(1.36, 0.62, 0.48, M('#334155', 0.65, 0.55)); sill.position.set(ax, 0.31, az + 0.98);
        const lint = box(1.36, 0.55, 0.48, M('#334155', 0.65, 0.55)); lint.position.set(ax, 2.52, az + 0.98);
        const roof = box(2.5, 0.85, 2.55, M('#475569', 0.55, 0.6)); roof.position.set(ax, 2.95, az);
        const stack = cyl(0.45, 0.62, 2.1, M('#334155', 0.6, 0.55), 10); stack.position.set(ax, 4.35, az);
        const core = box(1.32, 1.45, 1.45, G(fCol, 1.9)); core.position.set(ax, 1.5, az + 0.12);
        g.add(archN, pilL, pilR, sill, lint, roof, stack, core);
        if (!isGhost) {
          const fl = new THREE.PointLight(fCol, 3.4, 18);
          fl.position.set(ax, 2.0, az + 1.2);
          g.add(fl);
          st.furnaceLight = fl;
        }
        break;
      }
      case 'upgrader':
      case 'upgraderSide': {
        const col = b.color || th.accent;
        const pL = box(0.35, 2.1, 0.35, M('#334155', 0.5, 0.6)); pL.position.set(ax, 1.05, az - 0.82);
        const pR = box(0.35, 2.1, 0.35, M('#334155', 0.5, 0.6)); pR.position.set(ax, 1.05, az + 0.82);
        const top = box(1.25, 0.45, 2.05, M(col, 0.4, 0.6)); top.position.set(ax, 2.2, az);
        const beam = box(0.28, 1.3, 1.25, G(col, 1.3)); beam.position.set(ax, 1.3, az);
        g.add(pL, pR, top, beam);
        if (b.prop) addProp(b.prop, ax, 2.42, az, { h: 0.95 });
        break;
      }
      case 'wallsN': {
        for (let i = -9; i <= 9; i += 3) {
          const pil = box(0.45, R.H - 0.2, 0.38, M('#334155', 0.55, 0.6));
          pil.position.set(i, (R.H - 0.2) / 2, -R.D / 2 + 0.22);
          g.add(pil);
        }
        const stripe = box(R.W - 0.6, 0.26, 0.14, G(pal.stripe, 0.95));
        stripe.position.set(0, 3.6, -R.D / 2 + 0.18);
        g.add(stripe);
        break;
      }
      case 'wallsSide': {
        for (const sx of [-1, 1]) {
          for (let iz = -8; iz <= 8; iz += 4) {
            const pil = box(0.38, R.H - 0.2, 0.45, M('#334155', 0.55, 0.6));
            pil.position.set(sx * (R.W / 2 - 0.22), (R.H - 0.2) / 2, iz);
            g.add(pil);
          }
          const rail = box(0.14, 0.22, R.D - 1.2, G(pal.sideRail || pal.stripe, 0.8));
          rail.position.set(sx * (R.W / 2 - 0.16), 3.6, 0);
          g.add(rail);
        }
        break;
      }
      case 'lights': {
        for (const lx of [-6, 0, 6]) {
          for (const lz of [-4.5, 4.5]) {
            const lamp = box(1.6, 0.18, 0.55, G(pal.lamp, 1.6));
            lamp.position.set(lx, R.H - 0.18, lz);
            g.add(lamp);
          }
        }
        if (!isGhost) {
          const warm = new THREE.PointLight(pal.lightWarm, 2.5, 30);
          warm.position.set(0, 5.4, 1.0);
          g.add(warm);
        }
        break;
      }
      case 'markings': {
        const hMat = isGhost ? ghostMat : decal(std(pal.marking, 0.7, 0.2));
        for (const mz of [2.1, -2.1]) {
          const line = new THREE.Mesh(new THREE.PlaneGeometry(17.2, 0.22), hMat);
          line.rotation.x = -Math.PI / 2;
          line.position.set(0, 0.032, mz);
          g.add(line);
        }
        break;
      }
      case 'exhaust': {
        for (const ex of [-9.4, 9.4]) {
          const stack = cyl(0.55, 0.7, 5.2, M('#475569', 0.55, 0.6), 12);
          stack.position.set(ex, 2.6, -8.8);
          const fan = box(0.95, 0.1, 0.22, G(pal.stripe, 1.0));
          fan.position.set(ex, 5.28, -8.8);
          g.add(stack, fan);
          if (!isGhost) st.spinners.push({ mesh: fan, axis: 'y', speed: 3.2 });
        }
        break;
      }
      case 'pipes': {
        for (const pz of [-4.8, 4.8]) {
          const pipe = cyl(0.24, 0.24, R.W - 1.2, M(pal.pipe, 0.4, 0.75), 10);
          pipe.rotation.z = Math.PI / 2;
          pipe.position.set(0, R.H - 0.75, pz);
          g.add(pipe);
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
        const plinth = box(6.2, 0.55, 2.8, M('#1e293b', 0.6, 0.6)); plinth.position.set(bx, 0.275, bz);
        const mold = box(3.6, 0.42, 1.5, M('#334155', 0.5, 0.7)); mold.position.set(bx, 0.72, bz + 0.15);
        const moldLiquid = box(3.1, 0.12, 1.05, G('#ff7a00', isGhost ? 0.5 : 1.9)); moldLiquid.position.set(bx, 0.94, bz + 0.15);
        const colL = box(0.55, 4.8, 0.55, M('#475569', 0.5, 0.65)); colL.position.set(bx - 2.6, 2.4, bz - 0.6);
        const colR = box(0.55, 4.8, 0.55, M('#475569', 0.5, 0.65)); colR.position.set(bx + 2.6, 2.4, bz - 0.6);
        const beam = box(6.0, 0.5, 0.7, M('#f59e0b', 0.45, 0.6)); beam.position.set(bx, 4.85, bz - 0.6);

        const ladlePivot = new THREE.Group();
        ladlePivot.position.set(bx, 3.65, bz - 0.15);
        const pot = cyl(0.92, 0.75, 1.35, M('#334155', 0.45, 0.75), 14);
        const topGlow = cyl(0.84, 0.84, 0.14, G('#ff9500', 2.0), 14); topGlow.position.y = 0.64;
        ladlePivot.add(pot, topGlow);

        const stream = cyl(0.16, 0.24, 2.5, G('#ffae00', 2.4), 10);
        stream.position.set(bx, 2.15, bz + 0.15);
        if (!isGhost) stream.visible = false;

        g.add(plinth, mold, moldLiquid, colL, colR, beam, ladlePivot, stream);
        if (!isGhost) {
          const cl = new THREE.PointLight('#ff7a00', 4.5, 22);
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
        const base = cyl(2.6, 2.9, 0.55, M('#1e1b4b', 0.5, 0.6), 8); base.position.set(bx, 0.275, bz);
        const ring = cyl(2.1, 2.1, 0.14, G('#c084fc', 1.6), 16); ring.position.set(bx, 0.62, bz);
        const spire = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), G('#a855f7', 2.0));
        spire.scale.set(0.85, 2.15, 0.85);
        spire.position.set(bx, 2.7, bz);
        const orbit = new THREE.Group();
        orbit.position.set(bx, 2.8, bz);
        for (let i = 0; i < 4; i++) {
          const ang = (i / 4) * Math.PI * 2;
          const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), G(i % 2 ? '#22d3ee' : '#e879f9', 1.8));
          shard.scale.set(0.7, 1.6, 0.7);
          shard.position.set(Math.cos(ang) * 1.9, (i % 2 ? 0.35 : -0.35), Math.sin(ang) * 1.9);
          orbit.add(shard);
        }
        // Glass chamber pillars
        for (let i = 0; i < 4; i++) {
          const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
          const post = box(0.24, 4.6, 0.24, M('#6d28d9', 0.4, 0.7));
          post.position.set(bx + Math.cos(ang) * 2.25, 2.55, bz + Math.sin(ang) * 2.25);
          g.add(post);
        }
        const cap = cyl(2.3, 2.5, 0.35, M('#312e81', 0.45, 0.65), 8); cap.position.set(bx, 5.0, bz);
        g.add(base, ring, spire, orbit, cap);
        if (!isGhost) {
          const pl = new THREE.PointLight('#c084fc', 4.5, 24);
          pl.position.set(bx, 3.0, bz + 0.8);
          g.add(pl);
          st.setpieceAnim = { kind: 'crystal', spire, orbit, light: pl };
        }
        break;
      }

      case 'holoStage': {
        // 🕹️ Theme 3: Holo-Stage Equalizer — pulsing neon equalizer bars & spinning holo-star
        const bx = ax, bz = az;
        const deck = box(6.2, 0.5, 2.8, M('#0f172a', 0.45, 0.6)); deck.position.set(bx, 0.25, bz);
        const trim = box(6.3, 0.14, 2.9, G('#ec4899', 1.5)); trim.position.set(bx, 0.56, bz);
        const bars = [];
        const cols = ['#ec4899', '#f43f5e', '#facc15', '#22d3ee', '#a855f7'];
        for (let i = 0; i < 9; i++) {
          const bar = box(0.45, 2.2, 0.45, G(cols[i % cols.length], 1.8));
          bar.position.set(bx + (i - 4) * 0.62, 1.75, bz - 0.5);
          g.add(bar);
          bars.push({ mesh: bar, phase: i * 0.75 });
        }
        const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), G('#facc15', 2.2));
        star.position.set(bx, 4.35, bz + 0.2);
        const archL = box(0.35, 4.8, 0.35, M('#1e1b4b', 0.4, 0.7)); archL.position.set(bx - 2.9, 2.65, bz - 0.8);
        const archR = box(0.35, 4.8, 0.35, M('#1e1b4b', 0.4, 0.7)); archR.position.set(bx + 2.9, 2.65, bz - 0.8);
        const archT = box(6.2, 0.38, 0.45, G('#22d3ee', 1.4)); archT.position.set(bx, 5.15, bz - 0.8);
        g.add(deck, trim, star, archL, archR, archT);
        if (!isGhost) {
          const pl = new THREE.PointLight('#ec4899', 4.5, 24);
          pl.position.set(bx, 3.0, bz + 1.0);
          g.add(pl);
          st.setpieceAnim = { kind: 'arcade', bars, star, light: pl };
        }
        break;
      }

      case 'glassConservatory': {
        // 🌿 Theme 4: Floating Glass Conservatory — lush greenery & sunlit glass dome + pollen motes
        const bx = ax, bz = az;
        const plinth = cyl(2.8, 3.0, 0.55, M('#475569', 0.7, 0.2), 12); plinth.position.set(bx, 0.275, bz);
        const lawn = cyl(2.55, 2.55, 0.14, M('#16a34a', 0.85, 0.05), 12); lawn.position.set(bx, 0.62, bz);
        const trunk = cyl(0.28, 0.42, 2.1, M('#78350f', 0.85, 0.1), 8); trunk.position.set(bx, 1.7, bz);
        const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45, 1), M('#22c55e', 0.7, 0.1));
        canopy.position.set(bx, 3.1, bz);
        const domeMat = isGhost ? ghostMat : new THREE.MeshStandardMaterial({ color: '#bae6fd', transparent: true, opacity: 0.24, roughness: 0.1, metalness: 0.2, depthWrite: false });
        const dome = new THREE.Mesh(new THREE.SphereGeometry(2.65, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
        dome.position.set(bx, 0.68, bz);
        const motes = new THREE.Group();
        motes.position.set(bx, 2.6, bz);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const m = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), G('#fef08a', 2.2));
          m.position.set(Math.cos(a) * 1.7, Math.sin(i * 1.7) * 0.6, Math.sin(a) * 1.7);
          motes.add(m);
        }
        g.add(plinth, lawn, trunk, canopy, dome, motes);
        if (!isGhost) {
          const pl = new THREE.PointLight('#fef08a', 4.2, 24);
          pl.position.set(bx, 4.2, bz + 0.6);
          g.add(pl);
          st.setpieceAnim = { kind: 'garden', canopy, motes, light: pl };
        }
        break;
      }

      case 'auroraCore': {
        // ❄️ Theme 5: Aurora Cryo-Core — frosted crystal core & waving aurora beams
        const bx = ax, bz = az;
        const base = cyl(2.6, 2.9, 0.55, M('#0f2942', 0.4, 0.6), 6); base.position.set(bx, 0.275, bz);
        const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 0), G('#38bdf8', 2.0));
        core.position.set(bx, 2.4, bz);
        const ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.12, 10, 24), G('#67e8f9', 1.6));
        ring1.position.set(bx, 2.4, bz);
        const ring2 = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.09, 10, 24), G('#2dd4bf', 1.5));
        ring2.position.set(bx, 2.4, bz);
        ring2.rotation.x = Math.PI / 3;
        const curtains = [];
        for (let i = 0; i < 3; i++) {
          const cMat = isGhost ? ghostMat : new THREE.MeshBasicMaterial({ color: i === 1 ? '#34d399' : '#38bdf8', transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false });
          const cur = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1.5), cMat);
          cur.position.set(bx + (i - 1) * 0.4, 4.75, bz - 0.5 + i * 0.45);
          g.add(cur);
          curtains.push({ mesh: cur, phase: i * 1.4 });
        }
        g.add(base, core, ring1, ring2);
        if (!isGhost) {
          const pl = new THREE.PointLight('#38bdf8', 4.5, 24);
          pl.position.set(bx, 3.0, bz + 0.8);
          g.add(pl);
          st.setpieceAnim = { kind: 'ice', core, ring1, ring2, curtains, light: pl };
        }
        break;
      }

      case 'singularityRing': {
        // ⚡ Theme 6: Singularity Containment Ring — 3 spinning gyroscopic rings around a pulsing core
        const bx = ax, bz = az;
        const plinth = box(6.0, 0.55, 2.8, M('#111827', 0.45, 0.7)); plinth.position.set(bx, 0.275, bz);
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.75, 16, 14), G('#fef08a', 2.4));
        orb.position.set(bx, 2.85, bz);
        const r1 = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.11, 10, 28), G('#facc15', 1.9)); r1.position.set(bx, 2.85, bz);
        const r2 = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.10, 10, 28), G('#38bdf8', 1.8)); r2.position.set(bx, 2.85, bz);
        const r3 = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.09, 10, 28), G('#f43f5e', 1.7)); r3.position.set(bx, 2.85, bz);
        const pilL = box(0.45, 4.6, 0.6, M('#1e293b', 0.4, 0.75)); pilL.position.set(bx - 2.65, 2.55, bz);
        const pilR = box(0.45, 4.6, 0.6, M('#1e293b', 0.4, 0.75)); pilR.position.set(bx + 2.65, 2.55, bz);
        g.add(plinth, orb, r1, r2, r3, pilL, pilR);
        if (!isGhost) {
          const pl = new THREE.PointLight('#facc15', 4.8, 26);
          pl.position.set(bx, 2.9, bz + 0.9);
          g.add(pl);
          st.setpieceAnim = { kind: 'quantum', orb, r1, r2, r3, light: pl };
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
      const cost = PADS.padCost(pad, st.floor);
      const affordable = st.cash + 1e-6 >= cost;
      const deltaTxt = describePadGain(pad);
      const key = `${affordable ? 1 : 0}|${cost}|${deltaTxt}`;
      let pm = st.padMeshes.get(id);
      if (!pm) {
        const g = new THREE.Group();
        g.position.set(pad.pos[0], 0, pad.pos[1]);
        const plate = box(1.85, 0.06, 1.85, std(affordable ? '#16a34a' : '#b45309', 0.45, 0.35));
        plate.position.y = 0.04;
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.15, 24), glowDecal(affordable ? '#4ade80' : '#f59e0b', 1.2));
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.078;
        const beacon = cyl(0.55, 0.72, 2.2, new THREE.MeshBasicMaterial({ color: '#4ade80', transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide }), 16, true);
        beacon.position.y = 1.15;
        beacon.visible = affordable;
        const label = makePadLabel(pad, cost, affordable, deltaTxt);
        label.position.set(0, 1.75, 0);
        g.add(plate, ring, beacon, label);
        padGroup.add(g);
        pm = { group: g, plate, ring, beacon, label, lastKey: key, pad, cost };
        st.padMeshes.set(id, pm);
      } else if (pm.lastKey !== key) {
        pm.cost = cost;
        pm.plate.material.color.set(affordable ? '#16a34a' : '#b45309');
        pm.ring.material.color.set(affordable ? '#4ade80' : '#f59e0b');
        pm.beacon.visible = affordable;
        pm.group.remove(pm.label);
        if (pm.label.material.map) pm.label.material.map.dispose();
        pm.label.material.dispose();
        pm.label = makePadLabel(pad, cost, affordable, deltaTxt);
        pm.label.position.set(0, 1.75, 0);
        pm.group.add(pm.label);
        pm.lastKey = key;
      }
    }

    // 3. Elevator glow state & hide cold outlines once built
    const elevCol = st.complete ? '#facc15' : (st.unlockedFloors > 1 ? '#38bdf8' : '#475569');
    for (const m of st.elevGlowMeshes) m.color.set(elevCol);
    for (const [k, g] of st.coldOutlines) g.visible = !st.owned.has(k);

    updateHud();
    renderFloorPicker();
  }

  function updateHud() {
    ensureHud();
    if (!st.hud) return;
    const th = activeTheme();
    const pal = activePalette();
    const meta = st.themeMeta || PADS.floorMeta(st.floor);

    const activeVis = st.inPads || st.embedded;
    // Top prototype bar removed per user feedback (no top menu / reset / auto-build clutter)
    st.hud.bar.classList.add('hidden');
    if (!activeVis) {
      st.hud.tip.classList.add('hidden');
      st.hud.picker.classList.add('hidden');
      if (st.hud.prestigeBox) st.hud.prestigeBox.classList.add('hidden');
      return;
    }

    if (st.hud.exitBtn) st.hud.exitBtn.style.display = st.embedded ? 'none' : '';
    st.hud.titleEl.textContent = `${th.icon} Floor ${st.floor + 1} · ${th.name}`;
    if (meta.tier > 1) {
      st.hud.tierEl.textContent = `Tier ${meta.tier}`;
      st.hud.tierEl.style.display = '';
    } else {
      st.hud.tierEl.style.display = 'none';
    }
    if (st.prestige > 0) {
      st.hud.presEl.textContent = `🌟 P${st.prestige} (×${st.prestigeMult.toFixed(1)})`;
      st.hud.presEl.style.display = '';
    } else {
      st.hud.presEl.style.display = 'none';
    }
    st.hud.cashEl.textContent = '$' + fmt(Math.floor(st.cash));
    st.hud.incEl.textContent = '+$' + fmt(st.income) + '/s';
    st.hud.progEl.textContent = `${st.owned.size}/${th.pads.length} pads` + (st.complete ? ' ★' : '');

    // Auto-Build button
    if (!st.autoBuild) {
      const canAuto = st.cash + 1e-6 >= PADS.AUTOBUILD_COST;
      st.hud.autoBtn.textContent = `⚡ Auto-Build ($${fmt(PADS.AUTOBUILD_COST)})`;
      st.hud.autoBtn.className = 'ph-btn' + (canAuto ? ' buy' : '');
      st.hud.autoBtn.disabled = false;
    } else {
      st.hud.autoBtn.textContent = st.autoBuildOn ? '⚡ Auto: ON' : '⚡ Auto: OFF';
      st.hud.autoBtn.className = 'ph-btn' + (st.autoBuildOn ? ' auto-on' : '');
      st.hud.autoBtn.disabled = false;
    }

    // Prestige button
    st.hud.prestigeBtn.disabled = !st.canPrestige;
    st.hud.prestigeBtn.textContent = st.canPrestige
      ? `🌟 Prestige (+${PADS.PRESTIGE_FLOORS} Floors)`
      : `🌟 Prestige (${Math.max(0, st.unlockedFloors - 1)}/${PADS.PRESTIGE_MIN_FLOORS})`;

    // Show Elevator Floor Switcher button once Floor 2+ is unlocked
    if (st.unlockedFloors > 1) {
      st.hud.floorsBtn.style.display = '';
      st.hud.floorsBtn.textContent = `🛗 Floors (${st.floor + 1}/${st.unlockedFloors})`;
    } else {
      st.hud.floorsBtn.style.display = 'none';
    }

    // Touch / proximity action button
    if (st.nearElev && st.complete && st.floor + 1 < st.unlockedFloors) {
      const nextMeta = PADS.floorMeta(st.floor + 1);
      const nextTh = PADS.THEMES[nextMeta.themeId];
      st.hud.actBtn.textContent = `🛗 Ride Upstairs → Floor ${st.floor + 2} (${nextTh.icon} ${nextTh.name})`;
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
      const cost = PADS.padCost(p, st.floor);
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

  function tickOres(dt) {
    const th = activeTheme();
    const bd = PADS.incomeBreakdown(st.owned, st.themeId, st.floor);
    if (!bd.belt || bd.rate <= 0) {
      while (st.ores.length) { oreGroup.remove(st.ores.pop().mesh); }
      return;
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
    st.oreSpawnAcc += dt * Math.min(4.5, bd.rate);
    while (st.oreSpawnAcc >= 1 && st.ores.length < 18 && dropperXs.length) {
      st.oreSpawnAcc -= 1;
      const sx = dropperXs[Math.floor(Math.random() * dropperXs.length)];
      if (st.ores.some((o) => Math.abs(o.x - sx) < 0.7)) continue;
      const mesh = new THREE.Mesh(mats.geo, mats.raw);
      mesh.position.set(sx, 0.78 + (st.ores.length % 5) * 0.005, (Math.random() - 0.5) * 0.35);
      oreGroup.add(mesh);
      st.ores.push({ mesh, x: sx, stage1: false, stage2: false });
    }
    const speed = hasTurbo ? 3.8 : 2.5;
    for (let i = st.ores.length - 1; i >= 0; i--) {
      const o = st.ores[i];
      o.x += speed * dt;
      o.mesh.position.x = o.x;
      if (hasProc && !o.stage1 && o.x >= 0.2) {
        o.stage1 = true;
        if (st.themeId === 'foundry') o.mesh.geometry = STAGE1_GEO;
        o.mesh.material = mats.stage1;
      }
      if (hasUpgrader && !o.stage2 && o.x >= 2.6) {
        o.stage2 = true;
        o.mesh.material = mats.stage2;
      }
      if (o.x >= 7.1) {
        oreGroup.remove(o.mesh);
        st.ores.splice(i, 1);
        if (bd.collect) {
          for (const smp of st.stamps) smp.kick = 1;
          if (addFloat && Math.random() < 0.55) {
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
      st.floorPickerOpen = false;
      st.roboOpen = false;
      st.prestigeConfirmOpen = false;
      renderRobots();
      renderPrestigeConfirm();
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
      st.themeId = m.theme || PADS.floorMeta(st.floor).themeId;
      st.themeMeta = m.themeMeta || PADS.floorMeta(st.floor);
      if (Array.isArray(m.floorSummaries)) st.floorSummaries = m.floorSummaries;
      st.cash = Number(m.cash) || 0;
      st.earned = Number(m.earned) || 0;
      st.income = Number(m.totalIncome != null ? m.totalIncome : m.income) || 0;
      st.floorIncome = Number(m.floorIncome != null ? m.floorIncome : st.income) || 0;
      st.owned = new Set(Array.isArray(m.owned) ? m.owned : []);
      st.complete = !!m.complete;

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
        st.prestigeConfirmOpen = false;
        renderPrestigeConfirm();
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
          toast(`${th.icon} Arrived at ${st.themeMeta.label}!`, 'good');
        }
      }
      if (m.autoBuildBought) sfx('achievement');
      if (m.embedded) {
        root.visible = true;
        syncScene();
      } else if (!st.inPads) {
        enter(true);
      } else {
        syncScene();
      }

      for (const pad of PADS.availablePads(st.owned, st.themeId)) {
        if (st.cash + 1e-6 >= PADS.padCost(pad, st.floor)) st.prevAffordable.add(pad.id);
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
      if (m.theme) st.themeId = m.theme;
      if (m.themeMeta) st.themeMeta = m.themeMeta;
      if (Array.isArray(m.floorSummaries)) st.floorSummaries = m.floorSummaries;
      st.cash = Number(m.cash) || 0;
      st.earned = Number(m.earned) || 0;
      st.income = Number(m.totalIncome != null ? m.totalIncome : m.income) || 0;
      st.floorIncome = Number(m.floorIncome != null ? m.floorIncome : st.income) || 0;
      st.owned = new Set(Array.isArray(m.owned) ? m.owned : []);
      st.complete = !!m.complete;
      st.buyInFlight.delete(m.id);
      const onActiveFloor = m.builtFloor == null || m.builtFloor === st.floor;
      syncScene(onActiveFloor ? m.id : null);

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
      } else {
        sfx('buy');
      }
    } else if (m.t === 'roboState') {
      st.robots = m;
      if (typeof m.cash === 'number') st.cash = m.cash;
      renderRobots();
      if (st.inPads && (m.bought || m.merged || m.equippedChanged)) {
        sfx(m.merged ? 'achievement' : 'buy');
        send({ t: 'padSync' });
      }
    }
  }

  // ---- Per-frame update when S.inPads is true ----
  function update(dt, now, t) {
    if (!st.inPads) return;

    // 1. Client-side smooth income interpolation (exact same combined formula as server)
    if (st.income > 0) {
      st.cash += st.income * dt;
      st.earned += st.income * dt;
    }

    // 2. First-person movement inside the active floor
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

    if (now - st.lastMoveAt > 100) {
      st.lastMoveAt = now;
      send({ t: 'padMove', x: +st.x.toFixed(2), z: +st.z.toFixed(2) });
    }
    if (now - st.lastSyncAt > 4000) {
      st.lastSyncAt = now;
      send({ t: 'padSync' });
    }
    // Phase 5: Auto-Build visible cascade (~220ms pace so pads pop in one by one with bounce & chimes!)
    if (st.autoBuild && st.autoBuildOn && now - st.lastAutoStepAt >= 220) {
      st.lastAutoStepAt = now;
      send({ t: 'padAutoStep' });
    }

    // 3. Pad proximity, ghost preview, affordability refresh & edge-triggered walk-over buying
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
    st.nearElev = Math.hypot(st.x - R.elevator[0], st.z - (R.elevator[1] - 0.8)) < 2.4;

    // 4. Pop-in elastic bounce animation for newly built structures
    const pNow = performance.now();
    for (const entry of st.builtMeshes.values()) {
      if (entry.bornAt) {
        const u = Math.min(1, (pNow - entry.bornAt) / 420);
        const s = u < 0.72 ? 0.05 + (u / 0.72) * 1.07 : 1.12 - ((u - 0.72) / 0.28) * 0.12;
        entry.group.scale.setScalar(s);
        if (u >= 1) { entry.group.scale.setScalar(1); entry.bornAt = 0; }
      }
    }

    // 5. Machine & Set-Piece Animations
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
        const ps = 1 + Math.sin(t * 5.0) * 0.12;
        a.orb.scale.setScalar(ps);
      }
    }

    // 6. Live ore/item flow along the belt
    tickOres(dt);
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
        st.floorPickerOpen = false;
        st.roboOpen = false;
        st.prestigeConfirmOpen = false;
        renderRobots();
        renderPrestigeConfirm();
        updateHud();
        send({ t: 'padDetach' });
      }
      return;
    }
    const cx = foot.x0 + 12, cz = foot.y0 + 12, fy = (floorIdx || 0) * (window.G ? window.G.TOWER.FH : 6);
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

    // 1. Income interpolation + server sync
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
    if (st.autoBuild && st.autoBuildOn && now - st.lastAutoAt >= 220) {
      st.lastAutoAt = now;
      send({ t: 'padAutoStep' });
    }

    // 2. Pad proximity, ghost preview, affordability refresh & edge-triggered walk-over buying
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
    // Real tower elevator is at north-west corner (foot.elev.x + 1, foot.elev.y + 1) -> local (-10, -10)
    st.nearElev = Math.hypot(st.x - (-10), st.z - (-10)) < 2.8;

    // 3. Pop-in bounce, machine/set-piece animations & moving ores
    const pNow = performance.now();
    for (const entry of st.builtMeshes.values()) {
      if (entry.bornAt) {
        const u = Math.min(1, (pNow - entry.bornAt) / 420);
        const s = u < 0.72 ? 0.05 + (u / 0.72) * 1.07 : 1.12 - ((u - 0.72) / 0.28) * 0.12;
        entry.group.scale.setScalar(s);
        if (u >= 1) { entry.group.scale.setScalar(1); entry.bornAt = 0; }
      }
    }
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
      if (a.kind === 'crystal') { const s = 1 + Math.sin(t * 2.4) * 0.1; a.spire.scale.set(0.85 * s, 2.15 * s, 0.85 * s); a.spire.rotation.y += dt * 0.7; a.orbit.rotation.y -= dt * 1.2; }
      else if (a.kind === 'arcade') { for (const b of a.bars) { const h = 0.45 + Math.abs(Math.sin(t * 4.5 + b.phase)) * 1.25; b.mesh.scale.y = h; b.mesh.position.y = 0.65 + h * 1.1; } a.star.rotation.y += dt * 2.2; a.star.rotation.x += dt * 1.1; }
      else if (a.kind === 'garden') { a.motes.rotation.y += dt * 0.65; a.canopy.rotation.y += dt * 0.15; }
      else if (a.kind === 'ice') { a.core.rotation.y += dt * 0.9; a.ring1.rotation.z += dt * 1.1; a.ring1.rotation.x += dt * 0.5; a.ring2.rotation.y -= dt * 1.3; for (const c of a.curtains) { c.mesh.position.y = 4.75 + Math.sin(t * 2.1 + c.phase) * 0.18; c.mesh.rotation.y = Math.sin(t * 1.3 + c.phase) * 0.15; } }
      else if (a.kind === 'quantum') { a.r1.rotation.x += dt * 1.9; a.r1.rotation.y += dt * 1.2; a.r2.rotation.y -= dt * 1.6; a.r2.rotation.z += dt * 1.4; a.r3.rotation.z -= dt * 1.3; a.r3.rotation.x += dt * 0.9; a.orb.scale.setScalar(1 + Math.sin(t * 5.0) * 0.12); }
    }
    tickOres(dt);
    updateHud();
  }

  return {
    enter,
    onMsg,
    update,
    updateInTower,
    isOpen: () => st.inPads || st.embedded,
    state: () => ({
      inPads: st.inPads, floor: st.floor, unlockedFloors: st.unlockedFloors, maxFloors: st.maxFloors,
      prestige: st.prestige, prestigeMult: st.prestigeMult, canPrestige: st.canPrestige,
      autoBuild: st.autoBuild, autoBuildOn: st.autoBuildOn, theme: st.themeId,
      cash: st.cash, earned: st.earned, income: st.income, floorIncome: st.floorIncome,
      owned: [...st.owned], complete: st.complete, x: st.x, z: st.z,
      blocked: [...st.blockedPads], nearPad: st.nearPad ? st.nearPad.id : null,
      mountedFloor: st.mountedFloor,
    }),
    setPos: (x, z) => { st.x = x; st.z = z; send({ t: 'padMove', x, z }); },
    gotoFloor: (floor) => send({ t: 'padGotoFloor', floor }),
  };
}
