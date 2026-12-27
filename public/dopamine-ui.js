// ⚡ Dopamine & Longevity HUD + Interactive Overlays (self-contained ES module)
// Injects its own scoped <style id="dopamineCss"> and mounts into #hud (or document.body).
// Handles: feverState, luckyState, luckySpinResult, masteryState, worldEventState, guildWarState.

const STYLE_ID = 'dopamineCss';
const WHEEL_SPIN_MS = 4200;
const DEFAULT_SLICES = [
  { label: 'Cash Burst', icon: '💵', color: '#22c55e', accent: '#86efac', rarity: 'common' },
  { label: '2× Income', icon: '⚡', color: '#3b82f6', accent: '#93c5fd', rarity: 'uncommon' },
  { label: 'Fever +50%', icon: '🔥', color: '#f97316', accent: '#fdba74', rarity: 'uncommon' },
  { label: 'Mystery Crate', icon: '🎁', color: '#a855f7', accent: '#d8b4fe', rarity: 'rare' },
  { label: 'Mega Cash', icon: '💰', color: '#eab308', accent: '#fef08a', rarity: 'rare' },
  { label: 'Spin Token', icon: '🎟️', color: '#06b6d4', accent: '#67e8f9', rarity: 'epic' },
  { label: 'Prestige Star', icon: '⭐', color: '#ec4899', accent: '#f9a8d4', rarity: 'legendary' },
  { label: 'JACKPOT!', icon: '💎', color: '#f59e0b', accent: '#fffbeb', rarity: 'jackpot', jackpot: true },
];

const CONFETTI_COLORS = ['#ffd452', '#ff4d6d', '#38bdf8', '#4ade80', '#c084fc', '#fb923c', '#f472b6', '#ffffff'];

function defaultFmt(n) {
  const v = Number(n) || 0;
  const abs = Math.abs(v);
  if (abs >= 1e15) return '$' + (v / 1e15).toFixed(2) + 'Qa';
  if (abs >= 1e12) return '$' + (v / 1e12).toFixed(2) + 'T';
  if (abs >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
  if (abs >= 1e6) return '$' + (v / 1e6).toFixed(2) + 'M';
  if (abs >= 1e3) return '$' + (v / 1e3).toFixed(1) + 'K';
  return '$' + Math.floor(v);
}

function fmtDur(sec) {
  const s = Math.max(0, Math.ceil(Number(sec) || 0));
  if (s >= 3600) {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }
  if (s >= 60) {
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}m ${String(r).padStart(2, '0')}s`;
  }
  return `${s}s`;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseSliceEmoji(rawName, fallbackIcon) {
  const str = String(rawName || '').trim();
  if (!str) return { icon: fallbackIcon || '🎁', text: '' };
  const m = str.match(/^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*(.*)$/u);
  if (m) return { icon: m[1], text: (m[2] || '').trim() };
  return { icon: fallbackIcon || '🎁', text: str };
}

function shadeHex(hex, factor) {
  const clean = String(hex || '').replace('#', '');
  if (clean.length !== 6) return hex || '#1e3a8a';
  const r = clamp(Math.round(parseInt(clean.slice(0, 2), 16) * factor), 0, 255);
  const g = clamp(Math.round(parseInt(clean.slice(2, 4), 16) * factor), 0, 255);
  const b = clamp(Math.round(parseInt(clean.slice(4, 6), 16) * factor), 0, 255);
  return `rgb(${r}, ${g}, ${b})`;
}

function injectStyles() {
  if (typeof document === 'undefined') return null;
  const existing = document.getElementById(STYLE_ID);
  if (existing) return existing;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
/* ===== Dopamine & Longevity HUD (scoped #dop*) ===== */
#dopDock {
  position: fixed;
  top: 14px;
  right: 316px;
  z-index: 6;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 7px;
  pointer-events: none;
  max-width: min(296px, calc(100vw - 586px));
}
#dopDock > * { pointer-events: auto; }

/* 🔥 Hyper-Fever & Combo Pill */
#dopFeverPill {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 196px;
  max-width: 274px;
  padding: 8px 12px;
  border-radius: 14px;
  background: var(--panel, rgba(14, 22, 36, 0.86));
  border: 1px solid rgba(251, 146, 60, 0.45);
  backdrop-filter: blur(12px) saturate(1.25);
  box-shadow: 0 8px 24px rgba(4, 10, 20, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.14);
  color: var(--text, #f1f5f9);
  font-family: var(--font, system-ui, sans-serif);
  transition: transform 0.2s ease, border-color 0.25s ease, box-shadow 0.25s ease;
}
#dopFeverPill.hidden { display: none !important; }
#dopFeverPill.combo-flash {
  border-color: #fde047;
  box-shadow: 0 0 22px rgba(253, 224, 71, 0.45), 0 8px 24px rgba(4, 10, 20, 0.38);
}
#dopFeverPill .df-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.02em;
  white-space: nowrap;
}
#dopFeverPill .df-mult {
  display: inline-block;
  font-family: var(--display, system-ui, sans-serif);
  font-size: 14px;
  color: #fde047;
  text-shadow: 0 0 10px rgba(253, 224, 71, 0.45);
  transform-origin: left center;
}
#dopFeverPill .df-mult.pop {
  animation: dopPop 0.34s cubic-bezier(0.22, 1.45, 0.36, 1);
}
@keyframes dopPop {
  0% { transform: scale(1); }
  36% { transform: scale(1.26) rotate(-2deg); filter: brightness(1.35); }
  70% { transform: scale(0.95) rotate(1deg); }
  100% { transform: scale(1) rotate(0deg); }
}
#dopFeverPill .df-meta {
  font-size: 11px;
  font-weight: 700;
  color: var(--muted, #9eb0c6);
  font-variant-numeric: tabular-nums;
}
#dopFeverPill .df-track {
  position: relative;
  height: 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  overflow: hidden;
  box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.45);
}
#dopFeverPill .df-fill {
  height: 100%;
  width: 0%;
  border-radius: 999px;
  background: linear-gradient(90deg, #f97316, #facc15, #fef08a);
  box-shadow: 0 0 10px rgba(250, 204, 21, 0.6);
  transition: width 0.22s ease-out;
}
#dopFeverPill.fever-on {
  border: 1.5px solid rgba(255, 255, 255, 0.85);
  background: linear-gradient(125deg, rgba(24, 12, 42, 0.94), rgba(45, 16, 62, 0.94));
  color: #fff;
  box-shadow: 0 0 26px rgba(244, 114, 182, 0.7), 0 0 44px rgba(56, 189, 248, 0.42), inset 0 0 18px rgba(253, 224, 71, 0.2);
  animation: dopFeverPulse 0.95s ease-in-out infinite alternate;
}
#dopFeverPill.fever-on .df-mult {
  padding: 1px 7px;
  border-radius: 999px;
  background: linear-gradient(90deg, #ff0080, #ff8c00, #fde047, #22c55e, #38bdf8, #a855f7, #ff0080);
  background-size: 260% 100%;
  color: #fff;
  font-size: 12.5px;
  letter-spacing: 0.04em;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.75);
  animation: dopRainbowFlow 2s linear infinite;
}
#dopFeverPill.fever-on .df-meta {
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(253, 224, 71, 0.2);
  border: 1px solid rgba(253, 224, 71, 0.65);
  color: #fef08a;
  font-weight: 800;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7);
}
#dopFeverPill.fever-on .df-track {
  height: 9px;
  background: rgba(0, 0, 0, 0.45);
  border: 1px solid rgba(255, 255, 255, 0.22);
}
#dopFeverPill.fever-on .df-fill {
  background: linear-gradient(90deg, #ff0080, #ff8c00, #ffd452, #22c55e, #38bdf8, #c084fc, #ff0080);
  background-size: 280% 100%;
  box-shadow: 0 0 14px rgba(255, 255, 255, 0.85), 0 0 22px rgba(244, 114, 182, 0.75);
  animation: dopRainbowFlow 1.6s linear infinite;
}
@keyframes dopRainbowFlow {
  0% { background-position: 0% 50%; }
  100% { background-position: 280% 50%; }
}
@keyframes dopFeverPulse {
  from { transform: scale(1); }
  to { transform: scale(1.03); }
}

/* Rainbow Screen-Edge Vignette during Hyper-Fever */
#dopFeverVignette {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 4;
  opacity: 0;
  transition: opacity 0.45s ease;
}
#dopFeverVignette.active {
  opacity: 1;
  animation: dopVignetteHue 3.2s linear infinite;
  box-shadow:
    inset 0 0 65px 10px rgba(255, 0, 128, 0.28),
    inset 0 0 120px 18px rgba(56, 189, 248, 0.20),
    inset 0 0 24px 3px rgba(255, 212, 82, 0.32);
}
@keyframes dopVignetteHue {
  0% { filter: hue-rotate(0deg); }
  100% { filter: hue-rotate(360deg); }
}

/* ☄️ Live World Event Chip + Guild War Chip */
#dopEventChip, #dopGuildWarChip {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 11px;
  border-radius: 999px;
  background: var(--panel, rgba(14, 22, 36, 0.84));
  border: 1px solid rgba(56, 189, 248, 0.36);
  backdrop-filter: blur(12px);
  box-shadow: 0 6px 20px rgba(4, 10, 20, 0.34);
  color: var(--text, #f1f5f9);
  font: 600 12px var(--font, system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
  max-width: 100%;
}
#dopEventChip.hidden, #dopGuildWarChip.hidden { display: none !important; }
#dopEventChip.active {
  border-color: rgba(255, 212, 82, 0.72);
  background: linear-gradient(135deg, rgba(24, 34, 58, 0.92), rgba(58, 34, 72, 0.88));
  box-shadow: 0 0 20px rgba(255, 212, 82, 0.26);
}
#dopEventChip .de-txt, #dopGuildWarChip .dg-txt {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
#dopEventChip .de-btn {
  flex-shrink: 0;
  border: none;
  border-radius: 999px;
  padding: 4px 10px;
  font: 800 11px var(--display, system-ui, sans-serif);
  cursor: pointer;
  background: linear-gradient(180deg, #fde047, #f59e0b);
  color: #1c1300;
  box-shadow: 0 0 12px rgba(250, 204, 21, 0.5);
  transition: transform 0.1s ease, filter 0.15s ease;
}
#dopEventChip .de-btn:hover { filter: brightness(1.1); transform: translateY(-1px); }
#dopEventChip .de-btn:active { transform: translateY(1px); }
#dopGuildWarChip {
  border-color: rgba(244, 63, 94, 0.5);
  background: linear-gradient(135deg, rgba(45, 16, 30, 0.88), rgba(17, 24, 39, 0.88));
}

/* 🎰 Compact Spin Trigger Button */
#dopSpinBtn {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 13px;
  border-radius: 999px;
  background: var(--panel, rgba(14, 22, 36, 0.86));
  border: 1px solid var(--border, rgba(214, 232, 248, 0.18));
  color: var(--text, #f1f5f9);
  font: 700 13px var(--display, system-ui, sans-serif);
  cursor: pointer;
  backdrop-filter: blur(10px);
  box-shadow: 0 6px 18px rgba(4, 10, 20, 0.34);
  transition: transform 0.12s ease, box-shadow 0.2s ease, border-color 0.2s ease;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
#dopSpinBtn.hidden { display: none !important; }
#dopSpinBtn:hover { transform: translateY(-1px); border-color: var(--gold, #ffd452); }
#dopSpinBtn.ready {
  background: linear-gradient(135deg, #fef08a, #f59e0b 62%, #fb923c);
  border-color: #fffbeb;
  color: #1c1300;
  font-weight: 800;
  box-shadow: 0 0 22px rgba(250, 204, 21, 0.78), 0 4px 14px rgba(0, 0, 0, 0.38);
  animation: dopGoldGlow 1.3s ease-in-out infinite alternate;
}
#dopSpinBtn.ready::before {
  content: '';
  position: absolute;
  inset: -4px;
  border-radius: 999px;
  border: 2px solid rgba(253, 224, 71, 0.85);
  pointer-events: none;
  animation: dopHaloPulse 1.6s cubic-bezier(0.2, 0.8, 0.4, 1) infinite;
}
@keyframes dopHaloPulse {
  0% { transform: scale(0.98); opacity: 0.9; }
  100% { transform: scale(1.18, 1.42); opacity: 0; }
}
@keyframes dopGoldGlow {
  from { box-shadow: 0 0 14px rgba(250, 204, 21, 0.55), 0 4px 12px rgba(0, 0, 0, 0.3); transform: scale(1); }
  to { box-shadow: 0 0 28px rgba(253, 224, 71, 0.95), 0 6px 18px rgba(0, 0, 0, 0.35); transform: scale(1.04); }
}

/* 📈 "Next Big Unlock" Mini-Bar (bottom-center above toolbar / touch controls) */
#dopNextBar {
  position: fixed;
  left: 50%;
  bottom: 84px;
  transform: translateX(-50%);
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 11px;
  border-radius: 999px;
  background: rgba(11, 18, 32, 0.84);
  border: 1px solid rgba(214, 232, 248, 0.18);
  backdrop-filter: blur(12px);
  box-shadow: 0 6px 20px rgba(4, 10, 20, 0.38);
  color: var(--text, #f1f5f9);
  font: 600 12px var(--font, system-ui, sans-serif);
  pointer-events: none;
  max-width: min(460px, calc(100vw - 520px));
  white-space: nowrap;
  transition: opacity 0.18s ease;
}
#dopNextBar.hidden { display: none !important; }
#dopNextBar .dn-lv {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  border-radius: 999px;
  background: linear-gradient(135deg, #a78bfa, #6366f1);
  border: 1px solid rgba(224, 231, 255, 0.35);
  color: #fff;
  font: 800 11px var(--display, system-ui, sans-serif);
  flex-shrink: 0;
  pointer-events: auto;
  cursor: pointer;
  box-shadow: 0 2px 10px rgba(99, 102, 241, 0.45);
  transition: transform 0.12s ease, filter 0.15s ease;
}
#dopNextBar .dn-lv:hover { filter: brightness(1.12); transform: translateY(-1px); }
#dopNextBar .dn-lv:active { transform: translateY(0); }
#dopNextBar .dn-lv.open {
  box-shadow: 0 0 0 2px rgba(253, 224, 71, 0.85), 0 0 14px rgba(167, 139, 250, 0.7);
}

/* 🏆 Clickable Mastery & Active-Buffs Popover */
#dopMasteryPop {
  position: fixed;
  left: 50%;
  bottom: 126px;
  transform: translateX(-50%);
  z-index: 38;
  width: min(352px, calc(100vw - 24px));
  padding: 14px 15px 13px;
  border-radius: 18px;
  background: radial-gradient(circle at 20% 0%, rgba(167, 139, 250, 0.18), transparent 55%), rgba(12, 20, 36, 0.94);
  border: 1.5px solid rgba(167, 139, 250, 0.45);
  backdrop-filter: blur(16px) saturate(1.25);
  box-shadow: 0 18px 48px rgba(2, 6, 18, 0.68), 0 0 26px rgba(139, 92, 246, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.12);
  color: var(--text, #f1f5f9);
  font-family: var(--font, system-ui, sans-serif);
  animation: dopPopIn 0.18s cubic-bezier(0.2, 1.3, 0.4, 1);
}
#dopMasteryPop.hidden { display: none !important; }
@keyframes dopPopIn {
  from { opacity: 0; transform: translateX(-50%) translateY(8px) scale(0.96); }
  to { opacity: 1; transform: translateX(-50%) translateY(0) scale(1); }
}
#dopMasteryPop .dmp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
#dopMasteryPop .dmp-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
#dopMasteryPop .dmp-lv {
  font: 800 16px var(--display, system-ui, sans-serif);
  color: #fff;
  display: flex;
  align-items: center;
  gap: 6px;
}
#dopMasteryPop .dmp-rank {
  display: inline-block;
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(167, 139, 250, 0.2);
  border: 1px solid rgba(196, 181, 253, 0.4);
  color: #e9d5ff;
  font: 700 10.5px var(--font, system-ui, sans-serif);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 170px;
}
#dopMasteryPop .dmp-close {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.15);
  background: rgba(255, 255, 255, 0.07);
  color: #cbd5e1;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
#dopMasteryPop .dmp-close:hover { background: rgba(255, 255, 255, 0.18); color: #fff; }
#dopMasteryPop .dmp-xp-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11.5px;
  color: #cbd5e1;
  margin-bottom: 4px;
  font-variant-numeric: tabular-nums;
}
#dopMasteryPop .dmp-track {
  height: 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  overflow: hidden;
  margin-bottom: 9px;
}
#dopMasteryPop .dmp-fill {
  height: 100%;
  width: 0%;
  border-radius: 999px;
  background: linear-gradient(90deg, #38bdf8, #a78bfa, #f0abfc);
  box-shadow: 0 0 10px rgba(167, 139, 250, 0.6);
  transition: width 0.25s ease-out;
}
#dopMasteryPop .dmp-boost {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 10px;
  border-radius: 10px;
  background: rgba(74, 222, 128, 0.1);
  border: 1px solid rgba(74, 222, 128, 0.35);
  font-size: 12px;
  margin-bottom: 8px;
}
#dopMasteryPop .dmp-boost b { color: #4ade80; font-family: var(--display, system-ui, sans-serif); font-size: 13.5px; }
#dopMasteryPop .dmp-claim-all {
  width: 100%;
  padding: 8px 12px;
  margin-bottom: 9px;
  border-radius: 11px;
  border: 1.5px solid #fef08a;
  background: linear-gradient(180deg, #fde047, #f59e0b);
  color: #1c1300;
  font: 800 13px var(--display, system-ui, sans-serif);
  cursor: pointer;
  box-shadow: 0 3px 0 #b45309, 0 0 16px rgba(250, 204, 21, 0.45);
  transition: transform 0.08s ease, filter 0.15s ease;
}
#dopMasteryPop .dmp-claim-all:hover { filter: brightness(1.07); }
#dopMasteryPop .dmp-claim-all:active { transform: translateY(1px); }
#dopMasteryPop .dmp-claim-all.hidden { display: none !important; }
#dopMasteryPop .dmp-sec {
  padding-top: 8px;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
#dopMasteryPop .dmp-sec-lbl {
  font-size: 10.5px;
  font-weight: 800;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: #94a3b8;
}
#dopMasteryPop .dmp-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  color: #e2e8f0;
  font-variant-numeric: tabular-nums;
}
#dopMasteryPop .dmp-acts {
  display: flex;
  gap: 6px;
  margin-top: 2px;
}
#dopMasteryPop .dmp-btn {
  flex: 1;
  padding: 6px 10px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.08);
  color: #f8fafc;
  font: 700 12px var(--display, system-ui, sans-serif);
  cursor: pointer;
  transition: filter 0.12s ease, border-color 0.15s ease;
}
#dopMasteryPop .dmp-btn:hover { filter: brightness(1.14); border-color: #fde047; }
#dopMasteryPop .dmp-btn.gold {
  background: linear-gradient(135deg, #fde047, #f59e0b);
  border-color: #fef08a;
  color: #1c1300;
  font-weight: 800;
}
#dopMasteryPop .dmp-btn.good {
  background: linear-gradient(135deg, #4ade80, #16a34a);
  border-color: #bbf7d0;
  color: #052e16;
  font-weight: 800;
}
#dopMasteryPop .dmp-btn.hidden { display: none !important; }
#dopNextBar .dn-label {
  overflow: hidden;
  text-overflow: ellipsis;
  color: #e2e8f0;
  max-width: 190px;
}
#dopNextBar .dn-track {
  width: 84px;
  height: 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  overflow: hidden;
  flex-shrink: 0;
}
#dopNextBar .dn-fill {
  height: 100%;
  width: 0%;
  border-radius: 999px;
  background: linear-gradient(90deg, #38bdf8, #a78bfa, #f0abfc);
  transition: width 0.25s ease-out;
}
#dopNextBar .dn-pct {
  font-size: 11px;
  font-weight: 700;
  color: #bae6fd;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}
#dopNextBar .dn-claim {
  pointer-events: auto;
  border: 1px solid #fef08a;
  border-radius: 999px;
  padding: 3px 9px;
  background: linear-gradient(180deg, #fde047, #f59e0b);
  color: #1c1300;
  font: 800 11px var(--display, system-ui, sans-serif);
  cursor: pointer;
  flex-shrink: 0;
  box-shadow: 0 0 14px rgba(250, 204, 21, 0.7);
  animation: dopClaimPulse 0.9s ease-in-out infinite alternate;
}
#dopNextBar .dn-claim.hidden { display: none !important; }
@keyframes dopClaimPulse {
  from { transform: scale(1); }
  to { transform: scale(1.08); }
}

/* 🏆 Mastery Level-Up Fanfare Banner */
#dopMasteryBanner {
  position: fixed;
  top: 22px;
  left: 50%;
  transform: translate(-50%, -140%);
  z-index: 46;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 12px 26px;
  border-radius: 18px;
  background: linear-gradient(135deg, rgba(30, 20, 4, 0.95), rgba(66, 38, 6, 0.94) 50%, rgba(24, 16, 4, 0.96));
  border: 2px solid #fde047;
  box-shadow: 0 14px 40px rgba(0, 0, 0, 0.55), 0 0 34px rgba(250, 204, 21, 0.55);
  color: #fef9c3;
  text-align: center;
  opacity: 0;
  transition: transform 0.42s cubic-bezier(0.2, 1.4, 0.4, 1), opacity 0.32s ease;
  max-width: min(440px, calc(100vw - 28px));
}
#dopMasteryBanner.show {
  transform: translate(-50%, 0);
  opacity: 1;
}
#dopMasteryBanner .dm-kicker {
  font: 800 11px var(--display, system-ui, sans-serif);
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #fde047;
}
#dopMasteryBanner .dm-title {
  font: 800 22px var(--display, system-ui, sans-serif);
  color: #fff;
  text-shadow: 0 2px 12px rgba(250, 204, 21, 0.65);
}
#dopMasteryBanner .dm-sub {
  font: 700 13px var(--font, system-ui, sans-serif);
  color: #86efac;
}

/* 🎰 Lucky Spin Wheel Modal */
#dopWheelModal {
  position: fixed;
  inset: 0;
  z-index: 42;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(5, 10, 20, 0.72);
  backdrop-filter: blur(8px);
  padding: 16px;
}
#dopWheelModal.hidden { display: none !important; }
#dopWheelModal .dw-card {
  position: relative;
  width: min(440px, 100%);
  max-height: calc(100dvh - 32px);
  overflow-y: auto;
  border-radius: 22px;
  padding: 20px 20px 18px;
  background: radial-gradient(circle at 50% 0%, rgba(250, 204, 21, 0.14), transparent 55%), linear-gradient(180deg, #162238, #0c1424);
  border: 1.5px solid rgba(250, 204, 21, 0.42);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65), 0 0 40px rgba(250, 204, 21, 0.16);
  text-align: center;
  color: var(--text, #f1f5f9);
}
#dopWheelModal .dw-close {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.08);
  color: #e2e8f0;
  font-size: 16px;
  font-weight: 800;
  cursor: pointer;
  display: grid;
  place-items: center;
}
#dopWheelModal .dw-close:hover { background: rgba(255, 255, 255, 0.18); color: #fff; }
#dopWheelModal .dw-title {
  margin: 0;
  font: 700 22px var(--display, system-ui, sans-serif);
  color: #fde047;
  text-shadow: 0 0 18px rgba(253, 224, 71, 0.35);
}
#dopWheelModal .dw-sub {
  margin: 4px 0 8px;
  font-size: 12px;
  color: var(--muted, #9eb0c6);
  font-variant-numeric: tabular-nums;
}
#dopWheelModal .dw-pity {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 12px;
  margin-bottom: 10px;
  border-radius: 999px;
  background: rgba(250, 204, 21, 0.12);
  border: 1px solid rgba(250, 204, 21, 0.42);
  color: #fef08a;
  font: 700 11.5px var(--font, system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
}
#dopWheelModal .dw-pity.hot {
  background: linear-gradient(90deg, rgba(250, 204, 21, 0.28), rgba(244, 114, 182, 0.25));
  border-color: #fde047;
  box-shadow: 0 0 14px rgba(250, 204, 21, 0.45);
}
#dopWheelModal .dw-pity-track {
  width: 64px;
  height: 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.14);
  overflow: hidden;
}
#dopWheelModal .dw-pity-fill {
  height: 100%;
  width: 0%;
  border-radius: 999px;
  background: linear-gradient(90deg, #f59e0b, #fde047, #fef9c3);
  transition: width 0.25s ease-out;
}
#dopWheelModal .dw-session-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 0 0 10px;
}
#dopWheelModal .dw-session-row.hidden { display: none !important; }
#dopWheelModal .dw-session-btn {
  width: 100%;
  padding: 8px 12px;
  border-radius: 12px;
  border: 1.5px solid #bbf7d0;
  background: linear-gradient(135deg, #4ade80, #16a34a);
  color: #052e16;
  font: 800 13px var(--display, system-ui, sans-serif);
  cursor: pointer;
  box-shadow: 0 3px 0 #15803d, 0 0 18px rgba(74, 222, 128, 0.45);
  transition: transform 0.08s ease, filter 0.15s ease;
}
#dopWheelModal .dw-session-btn:hover { filter: brightness(1.08); }
#dopWheelModal .dw-session-btn:active { transform: translateY(1px); }
#dopWheelModal .dw-session-chip {
  font-size: 11.5px;
  color: #94a3b8;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
  padding: 4px 10px;
  border-radius: 999px;
  font-variant-numeric: tabular-nums;
}
#dopWheelModal .dw-stage {
  position: relative;
  width: 316px;
  height: 316px;
  margin: 0 auto 12px;
  display: grid;
  place-items: center;
}
#dopWheelCanvas {
  width: 316px;
  height: 316px;
  display: block;
}
#dopWheelModal .dw-result {
  min-height: 44px;
  margin: 4px 0 12px;
  padding: 8px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  font-size: 13px;
}
#dopWheelModal .dw-result.win {
  background: linear-gradient(135deg, rgba(250, 204, 21, 0.2), rgba(74, 222, 128, 0.14));
  border-color: rgba(250, 204, 21, 0.72);
  box-shadow: 0 0 22px rgba(250, 204, 21, 0.25);
}
#dopWheelModal .dw-result.jackpot {
  background: linear-gradient(135deg, rgba(244, 114, 182, 0.28), rgba(250, 204, 21, 0.28));
  border-color: #fde047;
  box-shadow: 0 0 32px rgba(250, 204, 21, 0.5);
}
#dopWheelModal .dw-res-main {
  font: 800 16px var(--display, system-ui, sans-serif);
  color: #fff;
}
#dopWheelModal .dw-res-sub {
  font-size: 12px;
  color: #cbd5e1;
}
#dopWheelModal .dw-spin-btn {
  width: 100%;
  padding: 12px 16px;
  border-radius: 14px;
  border: 1.5px solid #fef08a;
  background: linear-gradient(180deg, #fde047, #f59e0b);
  color: #1c1300;
  font: 800 16px var(--display, system-ui, sans-serif);
  letter-spacing: 0.04em;
  cursor: pointer;
  box-shadow: 0 4px 0 #b45309, 0 10px 24px rgba(245, 158, 11, 0.38);
  transition: transform 0.08s ease, filter 0.15s ease;
}
#dopWheelModal .dw-spin-btn:hover:not(:disabled) { filter: brightness(1.07); }
#dopWheelModal .dw-spin-btn:active:not(:disabled) { transform: translateY(2px); box-shadow: 0 2px 0 #b45309; }
#dopWheelModal .dw-spin-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
  background: rgba(148, 163, 184, 0.22);
  border-color: rgba(148, 163, 184, 0.32);
  color: #cbd5e1;
  box-shadow: none;
}

/* Full-screen Confetti Overlay */
#dopConfetti {
  position: fixed;
  inset: 0;
  width: 100vw;
  height: 100vh;
  pointer-events: none;
  z-index: 48;
  display: none;
}

/* Hide NextBar & MasteryPop whenever any modal or toolbar popover is open */
body:has(#modal:not(.hidden)) #dopNextBar,
body:has(#modal:not(.hidden)) #dopMasteryPop,
body:has(.modal:not(.hidden)) #dopNextBar,
body:has(.modal:not(.hidden)) #dopMasteryPop,
body:has(.tb-travel.open) #dopNextBar,
body:has(.tb-travel.open) #dopMasteryPop,
body:has(#tbPop.open) #dopNextBar,
body:has(#tbPop.open) #dopMasteryPop,
body:has(#dopWheelModal:not(.hidden)) #dopNextBar,
body:has(#dopWheelModal:not(.hidden)) #dopMasteryPop {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}

/* Mobile & Touch Responsiveness */
@media (max-width: 1100px) {
  #dopDock {
    right: 12px;
    top: 14px;
    max-width: min(260px, calc(100vw - 274px));
  }
  #dopNextBar {
    max-width: min(440px, calc(100vw - 24px));
  }
}
@media (max-width: 680px), (pointer: coarse) {
  #dopDock {
    right: max(8px, env(safe-area-inset-right));
    top: 52px;
    gap: 5px;
    max-width: min(204px, calc(100vw - 16px));
  }
  #dopFeverPill {
    min-width: 144px;
    padding: 5px 8px;
    border-radius: 11px;
  }
  #dopFeverPill .df-mult { font-size: 12.5px; }
  #dopFeverPill .df-meta { font-size: 10.5px; }
  #dopEventChip, #dopGuildWarChip {
    padding: 4px 8px;
    font-size: 11px;
    gap: 5px;
  }
  #dopSpinBtn {
    padding: 5px 10px;
    font-size: 11.5px;
    min-height: 34px;
  }
  #dopNextBar {
    bottom: 134px;
    padding: 4px 8px;
    gap: 6px;
    font-size: 11px;
    max-width: calc(100vw - 16px);
  }
  #dopMasteryPop {
    bottom: 172px;
    width: min(332px, calc(100vw - 16px));
    padding: 12px 13px;
  }
  #dopNextBar .dn-track { width: 52px; }
  #dopNextBar .dn-label { max-width: 108px; }
  #dopWheelModal .dw-stage,
  #dopWheelCanvas {
    width: 264px;
    height: 264px;
  }
}
body.touch #dopNextBar { bottom: 140px; }
body.touch #dopMasteryPop { bottom: 178px; }
@media (orientation: landscape) and (max-height: 520px) {
  #dopDock { top: 44px; transform: scale(0.84); transform-origin: top right; }
  #dopNextBar { bottom: 68px; transform: translateX(-50%) scale(0.88); }
  #dopMasteryPop { bottom: 104px; max-height: calc(100dvh - 116px); overflow-y: auto; }
  #dopWheelModal .dw-stage,
  #dopWheelCanvas { width: 224px; height: 224px; }
}
@media (prefers-reduced-motion: reduce) {
  #dopFeverPill.fever-on,
  #dopFeverPill.fever-on .df-mult,
  #dopFeverPill.fever-on .df-fill,
  #dopFeverPill .df-mult.pop,
  #dopFeverVignette.active,
  #dopSpinBtn.ready,
  #dopSpinBtn.ready::before,
  #dopNextBar .dn-claim { animation: none !important; }
  #dopMasteryBanner { transition: opacity 0.2s ease; }
}
`;
  document.head.appendChild(style);
  return style;
}

/**
 * Create and mount the Dopamine & Longevity HUD + Interactive Overlays.
 * @param {object} ctx - { send, toast, sfx, fmt }
 */
export function createDopamineUI(ctx = {}) {
  const send = typeof ctx.send === 'function' ? ctx.send : () => {};
  const toast = typeof ctx.toast === 'function' ? ctx.toast : () => {};
  const sfx = typeof ctx.sfx === 'function' ? ctx.sfx : () => {};
  const fmt = typeof ctx.fmt === 'function' ? ctx.fmt : defaultFmt;

  const playSfx = (name, ...args) => {
    try { sfx(name, ...args); } catch (_) {}
  };

  injectStyles();
  const hudRoot = document.getElementById('hud') || document.body;

  // ── Internal State ──────────────────────────────────────────────────────────
  const state = {
    fever: {
      seen: false,
      combo: 0,
      mult: 1,
      feverMult: 3,
      charge: 0,
      active: false,
      endsAt: 0,
      durationSec: 45,
    },
    lucky: {
      seen: false,
      slices: DEFAULT_SLICES.map((s) => ({ ...s })),
      tokens: 0,
      freeReady: false,
      nextFreeAt: 0,
      pity: 0,
      pityAt: 12,
      sessionClaimable: false,
      sessionNextAt: 0,
      sessionLabel: '',
      spinning: false,
      awaitingResult: false,
      waitTimeout: null,
    },
    mastery: {
      seen: false,
      level: 1,
      title: '',
      xp: 0,
      xpNeeded: 100,
      pct: 0,
      globalBonusPct: 0,
      claimable: 0,
      nextUnlock: '',
      popOpen: false,
    },
    nextGoal: null, // Optional override from setNextGoal(goal)
    worldEvent: {
      seen: false,
      active: false,
      id: '',
      name: '',
      icon: '☄️',
      endsAt: 0,
      nextAt: 0,
      goalCur: 0,
      goalMax: 0,
      canCollect: false,
      canClaim: false,
      collected: false,
      claimed: false,
    },
    guildWar: {
      seen: false,
      active: false,
      label: '',
      endsAt: 0,
      scoreA: 0,
      scoreB: 0,
      myGuild: '',
      oppGuild: '',
    },
  };

  // ── Wheel Animation State ───────────────────────────────────────────────────
  const wheel = {
    open: false,
    angle: 0, // radians; 0 means slice 0 starts at 0 rad
    startAngle: 0,
    targetAngle: 0,
    startTime: 0,
    duration: WHEEL_SPIN_MS,
    animating: false,
    pendingResult: null,
    lastSliceIdx: -1,
    needleKick: 0,
    ledPhase: 0,
  };

  // ── Confetti Particle System ────────────────────────────────────────────────
  const confetti = {
    particles: [],
    rafId: 0,
    lastT: 0,
  };

  // ── DOM Construction ────────────────────────────────────────────────────────
  const dock = document.createElement('div');
  dock.id = 'dopDock';

  // 1) 🔥 Hyper-Fever & Combo Pill
  const feverPill = document.createElement('div');
  feverPill.id = 'dopFeverPill';
  feverPill.className = 'hidden';
  feverPill.innerHTML = `
    <div class="df-top">
      <span class="df-mult" id="dopFeverMult">🔥 ×1.0 COMBO</span>
      <span class="df-meta" id="dopFeverMeta">0%</span>
    </div>
    <div class="df-track"><div class="df-fill" id="dopFeverFill"></div></div>
  `;
  dock.appendChild(feverPill);

  // 2) ☄️ Live World Event Chip
  const eventChip = document.createElement('div');
  eventChip.id = 'dopEventChip';
  eventChip.className = 'hidden';
  eventChip.innerHTML = `
    <span class="de-txt" id="dopEventTxt">☄️ World Event</span>
    <button type="button" class="de-btn hidden" id="dopEventBtn">✨ Collect</button>
  `;
  dock.appendChild(eventChip);

  // 2b) ⚔️ Guild War Chip (shown only during active guild war)
  const guildWarChip = document.createElement('div');
  guildWarChip.id = 'dopGuildWarChip';
  guildWarChip.className = 'hidden';
  guildWarChip.innerHTML = `<span class="dg-txt" id="dopGuildWarTxt">⚔️ Guild War</span>`;
  dock.appendChild(guildWarChip);

  // 3) 🎰 Lucky Spin Trigger Button
  const spinBtn = document.createElement('button');
  spinBtn.id = 'dopSpinBtn';
  spinBtn.type = 'button';
  spinBtn.className = 'hidden';
  spinBtn.textContent = '🎰 Spin';
  dock.appendChild(spinBtn);

  hudRoot.appendChild(dock);

  // 4) Rainbow Screen-Edge Vignette
  const vignette = document.createElement('div');
  vignette.id = 'dopFeverVignette';
  hudRoot.appendChild(vignette);

  // 5) 📈 "Next Big Unlock" Mini-Bar
  const nextBar = document.createElement('div');
  nextBar.id = 'dopNextBar';
  nextBar.className = 'hidden';
  nextBar.innerHTML = `
    <span class="dn-lv" id="dopNextLv" title="Mastery Level">🏆 Lv 1</span>
    <span class="dn-label" id="dopNextLabel">Next Unlock</span>
    <div class="dn-track"><div class="dn-fill" id="dopNextFill"></div></div>
    <span class="dn-pct" id="dopNextPct">0%</span>
    <button type="button" class="dn-claim hidden" id="dopMasteryClaimBtn">🎁 Claim</button>
  `;
  hudRoot.appendChild(nextBar);

  // 5b) 🏆 Clickable Mastery & Active-Buffs Popover
  const masteryPop = document.createElement('div');
  masteryPop.id = 'dopMasteryPop';
  masteryPop.className = 'hidden';
  masteryPop.setAttribute('role', 'dialog');
  masteryPop.setAttribute('aria-label', 'Mastery & Active Buffs');
  masteryPop.innerHTML = `
    <div class="dmp-head">
      <div class="dmp-title-wrap">
        <div class="dmp-lv">
          <span id="dopPopLv">🏆 Mastery Lv 1</span>
          <span class="dmp-rank" id="dopPopTitle">Tower Novice</span>
        </div>
      </div>
      <button type="button" class="dmp-close" id="dopPopClose" aria-label="Close">✕</button>
    </div>
    <div class="dmp-xp-row">
      <span id="dopPopXpTxt">0 / 100 XP</span>
      <span id="dopPopXpPct">0%</span>
    </div>
    <div class="dmp-track"><div class="dmp-fill" id="dopPopXpFill"></div></div>
    <div class="dmp-boost">
      <span>⚡ Permanent Global Boost</span>
      <b id="dopPopBoost">+0%</b>
    </div>
    <button type="button" class="dmp-claim-all hidden" id="dopPopClaimAll">🎁 Claim All Chests</button>
    <div class="dmp-sec">
      <div class="dmp-sec-lbl">🎰 Active Session Drops & Spins</div>
      <div class="dmp-row">
        <span id="dopPopSpinTxt">🎰 Free Spin</span>
        <b id="dopPopTokTxt">🎟️ 0 Tokens</b>
      </div>
      <div class="dmp-row" id="dopPopSessRow">
        <span id="dopPopSessTxt">⏱️ Session Gift: Playing...</span>
      </div>
      <div class="dmp-acts">
        <button type="button" class="dmp-btn good hidden" id="dopPopSessClaim">🎁 Claim Session Gift</button>
        <button type="button" class="dmp-btn gold" id="dopPopOpenWheel">🎰 Spin Wheel</button>
      </div>
    </div>
  `;
  hudRoot.appendChild(masteryPop);

  // 6) 🏆 Mastery Level-Up Fanfare Toast
  const masteryBanner = document.createElement('div');
  masteryBanner.id = 'dopMasteryBanner';
  masteryBanner.innerHTML = `
    <div class="dm-kicker">MASTERY RANK UP</div>
    <div class="dm-title" id="dopMasteryTitle">🏆 MASTERY LEVEL 2!</div>
    <div class="dm-sub" id="dopMasterySub">+3% Global Income</div>
  `;
  document.body.appendChild(masteryBanner);

  // 7) 🎰 Animated Canvas Lucky Spin Wheel Modal
  const wheelModal = document.createElement('div');
  wheelModal.id = 'dopWheelModal';
  wheelModal.className = 'hidden';
  wheelModal.innerHTML = `
    <div class="dw-card" role="dialog" aria-modal="true" aria-label="Lucky Spin Wheel">
      <button type="button" class="dw-close" id="dopWheelClose" aria-label="Close">✕</button>
      <h2 class="dw-title">🎰 Lucky Spin Wheel</h2>
      <div class="dw-sub" id="dopWheelSub">Free spin every 15 min · Spin Tokens always ready!</div>
      <div class="dw-pity" id="dopWheelPity">
        <span id="dopWheelPityTxt">👑 Jackpot Pity: 0 / 12</span>
        <div class="dw-pity-track"><div class="dw-pity-fill" id="dopWheelPityFill"></div></div>
      </div>
      <div class="dw-session-row hidden" id="dopWheelSessRow">
        <button type="button" class="dw-session-btn hidden" id="dopWheelSessBtn">🎁 Claim Session Gift!</button>
        <span class="dw-session-chip hidden" id="dopWheelSessChip">⏱️ Next Session Drop: --</span>
      </div>
      <div class="dw-stage">
        <canvas id="dopWheelCanvas" width="316" height="316"></canvas>
      </div>
      <div class="dw-result" id="dopWheelResult">
        <div class="dw-res-main">Spin to win cash, boosts, crates & Jackpots!</div>
        <div class="dw-res-sub">Server-verified prize roll</div>
      </div>
      <button type="button" class="dw-spin-btn" id="dopWheelGo">🎰 SPIN NOW!</button>
    </div>
  `;
  document.body.appendChild(wheelModal);

  // 8) Full-Screen Confetti Canvas
  const confettiCanvas = document.createElement('canvas');
  confettiCanvas.id = 'dopConfetti';
  document.body.appendChild(confettiCanvas);

  // ── Cached Element Refs ─────────────────────────────────────────────────────
  const elFeverMult = feverPill.querySelector('#dopFeverMult');
  const elFeverMeta = feverPill.querySelector('#dopFeverMeta');
  const elFeverFill = feverPill.querySelector('#dopFeverFill');
  const elEventTxt = eventChip.querySelector('#dopEventTxt');
  const elEventBtn = eventChip.querySelector('#dopEventBtn');
  const elGuildWarTxt = guildWarChip.querySelector('#dopGuildWarTxt');
  const elNextLv = nextBar.querySelector('#dopNextLv');
  const elNextLabel = nextBar.querySelector('#dopNextLabel');
  const elNextFill = nextBar.querySelector('#dopNextFill');
  const elNextPct = nextBar.querySelector('#dopNextPct');
  const elMasteryClaimBtn = nextBar.querySelector('#dopMasteryClaimBtn');
  const elPopLv = masteryPop.querySelector('#dopPopLv');
  const elPopTitle = masteryPop.querySelector('#dopPopTitle');
  const elPopClose = masteryPop.querySelector('#dopPopClose');
  const elPopXpTxt = masteryPop.querySelector('#dopPopXpTxt');
  const elPopXpPct = masteryPop.querySelector('#dopPopXpPct');
  const elPopXpFill = masteryPop.querySelector('#dopPopXpFill');
  const elPopBoost = masteryPop.querySelector('#dopPopBoost');
  const elPopClaimAll = masteryPop.querySelector('#dopPopClaimAll');
  const elPopSpinTxt = masteryPop.querySelector('#dopPopSpinTxt');
  const elPopTokTxt = masteryPop.querySelector('#dopPopTokTxt');
  const elPopSessRow = masteryPop.querySelector('#dopPopSessRow');
  const elPopSessTxt = masteryPop.querySelector('#dopPopSessTxt');
  const elPopSessClaim = masteryPop.querySelector('#dopPopSessClaim');
  const elPopOpenWheel = masteryPop.querySelector('#dopPopOpenWheel');
  const elMasteryTitle = masteryBanner.querySelector('#dopMasteryTitle');
  const elMasterySub = masteryBanner.querySelector('#dopMasterySub');
  const elWheelClose = wheelModal.querySelector('#dopWheelClose');
  const elWheelSub = wheelModal.querySelector('#dopWheelSub');
  const elWheelPity = wheelModal.querySelector('#dopWheelPity');
  const elWheelPityTxt = wheelModal.querySelector('#dopWheelPityTxt');
  const elWheelPityFill = wheelModal.querySelector('#dopWheelPityFill');
  const elWheelSessRow = wheelModal.querySelector('#dopWheelSessRow');
  const elWheelSessBtn = wheelModal.querySelector('#dopWheelSessBtn');
  const elWheelSessChip = wheelModal.querySelector('#dopWheelSessChip');
  const elWheelCanvas = wheelModal.querySelector('#dopWheelCanvas');
  const elWheelResult = wheelModal.querySelector('#dopWheelResult');
  const elWheelGo = wheelModal.querySelector('#dopWheelGo');

  let masteryBannerTimer = null;
  let comboFlashTimer = null;
  let destroyed = false;

  // ── Confetti Engine ─────────────────────────────────────────────────────────
  function spawnConfetti(count = 90, originX = 0.5, originY = 0.42) {
    if (destroyed || typeof window === 'undefined') return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    confettiCanvas.width = Math.floor(w * dpr);
    confettiCanvas.height = Math.floor(h * dpr);
    confettiCanvas.style.display = 'block';

    const cx = w * originX;
    const cy = h * originY;
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.65;
      const spd = 240 + Math.random() * 520;
      confetti.particles.push({
        x: cx + (Math.random() - 0.5) * 40,
        y: cy + (Math.random() - 0.5) * 20,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 120,
        size: 6 + Math.random() * 7,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 12,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        life: 1.6 + Math.random() * 1.1,
        age: 0,
        shape: i % 3,
      });
    }
    if (!confetti.rafId) {
      confetti.lastT = performance.now();
      confetti.rafId = requestAnimationFrame(stepConfetti);
    }
  }

  function stepConfetti(now) {
    confetti.rafId = 0;
    if (destroyed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - confetti.lastT) / 1000));
    confetti.lastT = now;

    const ctx2d = confettiCanvas.getContext('2d');
    if (!ctx2d) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = confettiCanvas.width / dpr;
    const h = confettiCanvas.height / dpr;

    ctx2d.save();
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx2d.clearRect(0, 0, w, h);

    const alive = [];
    for (let i = 0; i < confetti.particles.length; i++) {
      const p = confetti.particles[i];
      p.age += dt;
      if (p.age >= p.life || p.y > h + 40) continue;
      p.vy += 880 * dt;
      p.vx *= Math.pow(0.985, dt * 60);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;

      const alpha = p.age > p.life * 0.72 ? clamp(1 - (p.age - p.life * 0.72) / (p.life * 0.28), 0, 1) : 1;
      ctx2d.save();
      ctx2d.globalAlpha = alpha;
      ctx2d.translate(p.x, p.y);
      ctx2d.rotate(p.rot);
      ctx2d.fillStyle = p.color;
      if (p.shape === 0) {
        ctx2d.fillRect(-p.size * 0.6, -p.size * 0.32, p.size * 1.2, p.size * 0.64);
      } else if (p.shape === 1) {
        ctx2d.beginPath();
        ctx2d.arc(0, 0, p.size * 0.42, 0, Math.PI * 2);
        ctx2d.fill();
      } else {
        ctx2d.beginPath();
        ctx2d.moveTo(0, -p.size * 0.55);
        ctx2d.lineTo(p.size * 0.5, p.size * 0.45);
        ctx2d.lineTo(-p.size * 0.5, p.size * 0.45);
        ctx2d.closePath();
        ctx2d.fill();
      }
      ctx2d.restore();
      alive.push(p);
    }
    ctx2d.restore();
    confetti.particles = alive;

    if (alive.length > 0) {
      confetti.rafId = requestAnimationFrame(stepConfetti);
    } else {
      confettiCanvas.style.display = 'none';
    }
  }

  // ── Mastery Level-Up Fanfare ────────────────────────────────────────────────
  function showMasteryFanfare(level, bonusText) {
    elMasteryTitle.textContent = `🏆 MASTERY LEVEL ${level}!`;
    elMasterySub.textContent = bonusText || '+3% Global Income';
    masteryBanner.classList.add('show');
    playSfx('levelUp');
    spawnConfetti(105, 0.5, 0.16);
    if (masteryBannerTimer) clearTimeout(masteryBannerTimer);
    masteryBannerTimer = setTimeout(() => {
      masteryBanner.classList.remove('show');
      masteryBannerTimer = null;
    }, 4500);
  }

  // ── Render Helpers ──────────────────────────────────────────────────────────
  function triggerComboPop() {
    elFeverMult.classList.remove('pop');
    void elFeverMult.offsetWidth;
    elFeverMult.classList.add('pop');
    feverPill.classList.add('combo-flash');
    if (comboFlashTimer) clearTimeout(comboFlashTimer);
    comboFlashTimer = setTimeout(() => {
      feverPill.classList.remove('combo-flash');
      comboFlashTimer = null;
    }, 340);
  }

  function renderFever(now) {
    const f = state.fever;
    const feverRem = f.active && f.endsAt > 0 ? Math.max(0, (f.endsAt - now) / 1000) : 0;
    const isFever = Boolean(f.active && (f.endsAt === 0 || feverRem > 0));

    if (f.active && f.endsAt > 0 && feverRem <= 0) {
      f.active = false;
    }

    vignette.classList.toggle('active', isFever);

    if (!f.seen && !isFever && f.combo <= 0 && f.charge <= 0) {
      feverPill.classList.add('hidden');
      return;
    }
    feverPill.classList.remove('hidden');
    feverPill.classList.toggle('fever-on', isFever);

    if (isFever) {
      const mStr = `×${(Number(f.feverMult) || 3).toFixed(1)}`;
      elFeverMult.textContent = `🔥 ${mStr} FEVER`;
      elFeverMeta.textContent = f.endsAt > 0 ? `⏱ ${fmtDur(feverRem)}` : 'ACTIVE!';
      const pct = f.endsAt > 0 && f.durationSec > 0 ? clamp((feverRem / f.durationSec) * 100, 0, 100) : 100;
      elFeverFill.style.width = `${pct.toFixed(1)}%`;
    } else {
      const multStr = `×${(Number(f.mult) || 1).toFixed(1)}`;
      const comboPart = f.combo > 0 ? ` (${f.combo})` : '';
      elFeverMult.textContent = `🔥 ${multStr} COMBO${comboPart}`;
      const pct = clamp(Number(f.charge) || 0, 0, 100);
      elFeverMeta.textContent = `${Math.round(pct)}%`;
      elFeverFill.style.width = `${pct.toFixed(1)}%`;
    }
  }

  function renderMasteryPop(now) {
    if (!state.mastery.popOpen || destroyed) return;
    const m = state.mastery;
    const l = state.lucky;
    const tNow = now || Date.now();

    elPopLv.textContent = `🏆 Mastery Lv ${m.level}`;
    elPopTitle.textContent = m.title || (m.level >= 25 ? 'Tycoon Legend' : m.level >= 10 ? 'Skyline Mogul' : m.level >= 5 ? 'Rising Builder' : 'Tower Novice');
    elPopXpTxt.textContent = `${Math.floor(m.xp).toLocaleString()} / ${Math.floor(m.xpNeeded).toLocaleString()} XP`;
    const xpPct = clamp(m.pct, 0, 100);
    elPopXpPct.textContent = `${Math.round(xpPct)}%`;
    elPopXpFill.style.width = `${xpPct.toFixed(1)}%`;
    elPopBoost.textContent = `+${Math.round(m.globalBonusPct)}% Income`;

    const hasClaim = m.claimable > 0;
    elPopClaimAll.classList.toggle('hidden', !hasClaim);
    if (hasClaim) {
      elPopClaimAll.textContent = m.claimable > 1
        ? `🎁 Claim All Chests (${m.claimable})`
        : '🎁 Claim Mastery Chest';
    }

    const freeReady = l.freeReady || (l.nextFreeAt > 0 && tNow >= l.nextFreeAt);
    const remFree = !freeReady && l.nextFreeAt > 0 ? Math.max(0, (l.nextFreeAt - tNow) / 1000) : 0;
    elPopSpinTxt.textContent = freeReady
      ? '🎰 Free Spin: READY!'
      : (remFree > 0 ? `🎰 Free Spin: ${fmtDur(remFree)}` : '🎰 Lucky Spin Wheel');
    elPopTokTxt.textContent = `🎟️ ${l.tokens} Token${l.tokens === 1 ? '' : 's'}`;

    const sessRem = l.sessionNextAt > 0 ? Math.max(0, (l.sessionNextAt - tNow) / 1000) : 0;
    if (l.sessionClaimable) {
      elPopSessRow.classList.remove('hidden');
      elPopSessTxt.textContent = `🎁 ${l.sessionLabel || 'Active Session Gift'} is READY!`;
      elPopSessClaim.classList.remove('hidden');
    } else if (sessRem > 0) {
      elPopSessRow.classList.remove('hidden');
      elPopSessTxt.textContent = `⏱️ Next Session Gift: ${fmtDur(sessRem)}`;
      elPopSessClaim.classList.add('hidden');
    } else {
      elPopSessRow.classList.add('hidden');
      elPopSessClaim.classList.add('hidden');
    }
  }

  function setMasteryPopOpen(open) {
    const next = Boolean(open);
    state.mastery.popOpen = next;
    masteryPop.classList.toggle('hidden', !next);
    elNextLv.classList.toggle('open', next);
    if (next) renderMasteryPop(Date.now());
  }

  function renderNextBar() {
    const m = state.mastery;
    const g = state.nextGoal;

    if (!m.seen && !g) {
      nextBar.classList.add('hidden');
      if (m.popOpen) setMasteryPopOpen(false);
      return;
    }
    nextBar.classList.remove('hidden');

    elNextLv.textContent = `🏆 Lv ${m.level}`;
    elNextLv.title = m.globalBonusPct > 0
      ? `Mastery Lv ${m.level} (+${Math.round(m.globalBonusPct)}% Global Income) — Click for details`
      : `Mastery Lv ${m.level} — Click for details`;

    let label = m.nextUnlock || `Mastery Lv ${m.level + 1}`;
    let pct = clamp(m.pct, 0, 100);

    if (g) {
      if (typeof g === 'string') {
        label = g;
      } else {
        const icon = g.icon ? `${g.icon} ` : '';
        label = `${icon}${g.label || g.name || g.title || label}`;
        if (typeof g.pct === 'number') {
          pct = clamp(g.pct, 0, 100);
        } else if (typeof g.progress === 'number') {
          pct = clamp(g.progress <= 1 ? g.progress * 100 : g.progress, 0, 100);
        } else if (typeof g.current === 'number' && typeof g.target === 'number' && g.target > 0) {
          pct = clamp((g.current / g.target) * 100, 0, 100);
        }
      }
    }

    elNextLabel.textContent = label;
    elNextFill.style.width = `${pct.toFixed(1)}%`;
    elNextPct.textContent = `${Math.round(pct)}%`;

    const hasClaim = m.claimable > 0;
    elMasteryClaimBtn.classList.toggle('hidden', !hasClaim);
    if (hasClaim) {
      elMasteryClaimBtn.textContent = m.claimable > 1 ? `🎁 Claim (${m.claimable})` : '🎁 Claim';
    }
    if (m.popOpen) renderMasteryPop(Date.now());
  }

  function renderWorldEvent(now) {
    const ev = state.worldEvent;
    if (!ev.seen) {
      eventChip.classList.add('hidden');
      return;
    }

    const remSec = ev.endsAt > 0 ? Math.max(0, (ev.endsAt - now) / 1000) : 0;
    const isActive = ev.active && (ev.endsAt === 0 || remSec > 0);
    if (ev.active && ev.endsAt > 0 && remSec <= 0) {
      ev.active = false;
    }

    eventChip.classList.remove('hidden');
    eventChip.classList.toggle('active', isActive);

    if (isActive) {
      const parts = [`${ev.icon || '☄️'} ${ev.name || 'World Event'}`];
      if (ev.endsAt > 0) parts.push(fmtDur(remSec));
      if (ev.goalMax > 0) parts.push(`Server Goal ${ev.goalCur}/${ev.goalMax}`);
      elEventTxt.textContent = parts.join(' · ');

      if (ev.canClaim && !ev.claimed) {
        elEventBtn.classList.remove('hidden');
        elEventBtn.textContent = '🎁 Claim Bonus';
        elEventBtn.dataset.mode = 'claim';
      } else if (ev.canCollect && !ev.collected) {
        elEventBtn.classList.remove('hidden');
        elEventBtn.textContent = '✨ Collect';
        elEventBtn.dataset.mode = 'collect';
      } else {
        elEventBtn.classList.add('hidden');
      }
    } else {
      const nextRem = ev.nextAt > 0 ? Math.max(0, (ev.nextAt - now) / 1000) : 0;
      elEventTxt.textContent = nextRem > 0
        ? `☄️ Next Event · ${fmtDur(nextRem)}`
        : '☄️ World Event Soon';
      elEventBtn.classList.add('hidden');
    }
  }

  function renderGuildWar(now) {
    const gw = state.guildWar;
    if (!gw.seen || !gw.active) {
      guildWarChip.classList.add('hidden');
      return;
    }
    const remSec = gw.endsAt > 0 ? Math.max(0, (gw.endsAt - now) / 1000) : 0;
    if (gw.endsAt > 0 && remSec <= 0) {
      gw.active = false;
      guildWarChip.classList.add('hidden');
      return;
    }
    guildWarChip.classList.remove('hidden');
    const title = gw.label || (gw.myGuild && gw.oppGuild ? `${gw.myGuild} vs ${gw.oppGuild}` : 'Guild War');
    const score = (gw.scoreA || gw.scoreB) ? ` · ${gw.scoreA}–${gw.scoreB}` : '';
    const timer = gw.endsAt > 0 ? ` · ${fmtDur(remSec)}` : '';
    elGuildWarTxt.textContent = `⚔️ ${title}${score}${timer}`;
  }

  function getAvailableSpins(now) {
    const l = state.lucky;
    const freeReady = l.freeReady || (l.nextFreeAt > 0 && now >= l.nextFreeAt);
    return (freeReady ? 1 : 0) + Math.max(0, l.tokens);
  }

  function renderSpinControls(now) {
    const l = state.lucky;
    if (!l.seen) {
      spinBtn.classList.add('hidden');
      return;
    }
    spinBtn.classList.remove('hidden');
    const freeReady = l.freeReady || (l.nextFreeAt > 0 && now >= l.nextFreeAt);
    const count = getAvailableSpins(now);
    const remFree = !freeReady && l.nextFreeAt > 0 ? Math.max(0, (l.nextFreeAt - now) / 1000) : 0;

    spinBtn.classList.toggle('ready', count > 0);
    if (freeReady) {
      spinBtn.textContent = l.tokens > 0
        ? `🎰 FREE SPIN READY! (+${l.tokens})`
        : '🎰 FREE SPIN READY!';
    } else if (l.tokens > 0) {
      spinBtn.textContent = `🎰 SPIN READY (${l.tokens})`;
    } else if (remFree > 0) {
      spinBtn.textContent = `🎰 ${fmtDur(remFree)}`;
    } else {
      spinBtn.textContent = '🎰 Spin';
    }

    if (wheel.open) {
      if (freeReady) {
        elWheelSub.textContent = l.tokens > 0
          ? `Free 15-min Spin READY + ${l.tokens} Spin Token${l.tokens === 1 ? '' : 's'}!`
          : 'Free 15-min Spin READY!';
      } else if (remFree > 0) {
        elWheelSub.textContent = l.tokens > 0
          ? `${l.tokens} Spin Token${l.tokens === 1 ? '' : 's'} ready · Next free spin in ${fmtDur(remFree)}`
          : `Next free spin in ${fmtDur(remFree)}`;
      } else {
        elWheelSub.textContent = l.tokens > 0
          ? `${l.tokens} Spin Token${l.tokens === 1 ? '' : 's'} ready!`
          : 'Free spin every 15 min · Earn tokens from quests & events';
      }

      // Jackpot Pity Pill
      const pityMax = Math.max(1, l.pityAt || 12);
      const pityCur = clamp(l.pity || 0, 0, pityMax);
      const pityPct = clamp((pityCur / pityMax) * 100, 0, 100);
      elWheelPityTxt.textContent = pityCur >= pityMax - 1
        ? `👑 Jackpot Pity: ${pityCur} / ${pityMax} · NEXT SPIN GUARANTEED!`
        : `👑 Jackpot Pity: ${pityCur} / ${pityMax}`;
      elWheelPityFill.style.width = `${pityPct.toFixed(1)}%`;
      elWheelPity.classList.toggle('hot', pityCur >= pityMax - 2);

      // Active-Play Session Drop inside wheel modal
      const sessRem = l.sessionNextAt > 0 ? Math.max(0, (l.sessionNextAt - now) / 1000) : 0;
      if (l.sessionClaimable) {
        elWheelSessRow.classList.remove('hidden');
        elWheelSessBtn.classList.remove('hidden');
        elWheelSessBtn.textContent = `🎁 Claim ${l.sessionLabel || 'Session Drop'}!`;
        elWheelSessChip.classList.add('hidden');
      } else if (sessRem > 0) {
        elWheelSessRow.classList.remove('hidden');
        elWheelSessBtn.classList.add('hidden');
        elWheelSessChip.classList.remove('hidden');
        elWheelSessChip.textContent = `⏱️ Next Session Drop: ${fmtDur(sessRem)}`;
      } else {
        elWheelSessRow.classList.add('hidden');
      }

      const busy = wheel.animating || l.awaitingResult;
      elWheelGo.disabled = busy || count <= 0;
      if (busy) {
        elWheelGo.textContent = '🎡 SPINNING...';
      } else if (freeReady) {
        elWheelGo.textContent = '🎰 FREE SPIN!';
      } else if (l.tokens > 0) {
        elWheelGo.textContent = `🎟️ SPIN WITH TOKEN (${l.tokens})`;
      } else {
        elWheelGo.textContent = remFree > 0 ? `⏳ Free Spin in ${fmtDur(remFree)}` : '⏳ No Spins Ready';
      }
    }
  }

  // ── High-DPI Canvas Roulette Wheel ──────────────────────────────────────────
  function sliceIndexAtPointer(angle, count) {
    // Pointer is at top (-PI / 2). A slice i occupies [angle + i*arc, angle + (i+1)*arc).
    const arc = (Math.PI * 2) / count;
    const rel = (((-Math.PI / 2 - angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    return Math.floor(rel / arc) % count;
  }

  function drawWheel(now) {
    if (!wheel.open || destroyed) return;
    const canvas = elWheelCanvas;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) return;

    const cssSize = canvas.clientWidth || 316;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = Math.max(180, Math.round(cssSize * dpr));
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px;
      canvas.height = px;
    }

    const size = px / dpr;
    const cx = size / 2;
    const cy = size / 2;
    const outerR = size * 0.455;
    const wheelR = size * 0.41;
    const slices = state.lucky.slices.length ? state.lucky.slices : DEFAULT_SLICES;
    const count = slices.length;
    const arc = (Math.PI * 2) / count;

    ctx2d.save();
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx2d.clearRect(0, 0, size, size);

    // Outer ambient glow
    const glow = ctx2d.createRadialGradient(cx, cy, wheelR * 0.78, cx, cy, outerR * 1.1);
    glow.addColorStop(0, 'rgba(250, 204, 21, 0.34)');
    glow.addColorStop(0.7, 'rgba(245, 158, 11, 0.14)');
    glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx2d.fillStyle = glow;
    ctx2d.beginPath();
    ctx2d.arc(cx, cy, outerR * 1.1, 0, Math.PI * 2);
    ctx2d.fill();

    // Brushed metallic gold outer bezel rim
    const rimGrad = ctx2d.createLinearGradient(cx - outerR * 0.6, cy - outerR, cx + outerR * 0.6, cy + outerR);
    rimGrad.addColorStop(0, '#fffbeb');
    rimGrad.addColorStop(0.22, '#fde047');
    rimGrad.addColorStop(0.52, '#d97706');
    rimGrad.addColorStop(0.82, '#92400e');
    rimGrad.addColorStop(1, '#fde68a');
    ctx2d.fillStyle = rimGrad;
    ctx2d.beginPath();
    ctx2d.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx2d.fill();

    // Inner recessed bezel shadow ring
    ctx2d.beginPath();
    ctx2d.arc(cx, cy, wheelR + 3, 0, Math.PI * 2);
    ctx2d.strokeStyle = 'rgba(28, 19, 0, 0.78)';
    ctx2d.lineWidth = 4;
    ctx2d.stroke();

    // Alternating gleaming gold rim studs + 16 chasing LED bulbs around bezel
    const rimMidR = (outerR + wheelR) * 0.505;
    const bulbs = 16;
    const blinkStep = Math.floor(now / (wheel.animating ? 85 : 300));
    for (let i = 0; i < bulbs * 2; i++) {
      const a = (i / (bulbs * 2)) * Math.PI * 2;
      const bx = cx + Math.cos(a) * rimMidR;
      const by = cy + Math.sin(a) * rimMidR;
      if (i % 2 === 1) {
        // Gleaming 3D gold rim stud
        const studR = size * 0.011;
        const studGrad = ctx2d.createRadialGradient(bx - studR * 0.35, by - studR * 0.35, 0.5, bx, by, studR);
        studGrad.addColorStop(0, '#ffffff');
        studGrad.addColorStop(0.45, '#fde047');
        studGrad.addColorStop(1, '#78350f');
        ctx2d.shadowBlur = 0;
        ctx2d.beginPath();
        ctx2d.arc(bx, by, studR, 0, Math.PI * 2);
        ctx2d.fillStyle = studGrad;
        ctx2d.fill();
      } else {
        // Chasing LED bulb
        const bulbIdx = i >> 1;
        const lit = (bulbIdx + blinkStep) % 2 === 0;
        const bulbR = size * 0.0145;
        ctx2d.beginPath();
        ctx2d.arc(bx, by, bulbR, 0, Math.PI * 2);
        ctx2d.fillStyle = lit ? '#fffbeb' : '#78350f';
        if (lit) {
          ctx2d.shadowColor = '#fde047';
          ctx2d.shadowBlur = 9;
        } else {
          ctx2d.shadowBlur = 0;
        }
        ctx2d.fill();
      }
    }
    ctx2d.shadowBlur = 0;

    // Draw slices with radial metallic shading
    ctx2d.save();
    ctx2d.translate(cx, cy);
    ctx2d.rotate(wheel.angle);

    for (let i = 0; i < count; i++) {
      const sl = slices[i];
      const a0 = i * arc;
      const a1 = a0 + arc;
      const mid = a0 + arc / 2;
      const baseColor = sl.color || '#3b82f6';

      const sGrad = ctx2d.createRadialGradient(0, 0, wheelR * 0.08, 0, 0, wheelR);
      sGrad.addColorStop(0, sl.jackpot ? '#fffbeb' : (sl.accent || shadeHex(baseColor, 1.38)));
      sGrad.addColorStop(0.24, sl.jackpot ? '#fde047' : baseColor);
      sGrad.addColorStop(0.74, baseColor);
      sGrad.addColorStop(1, shadeHex(baseColor, 0.58));

      ctx2d.beginPath();
      ctx2d.moveTo(0, 0);
      ctx2d.arc(0, 0, wheelR, a0, a1);
      ctx2d.closePath();
      ctx2d.fillStyle = sGrad;
      ctx2d.fill();

      // Metallic specular wedge sheen
      const sheenGrad = ctx2d.createLinearGradient(
        Math.cos(a0) * wheelR * 0.55, Math.sin(a0) * wheelR * 0.55,
        Math.cos(a1) * wheelR * 0.55, Math.sin(a1) * wheelR * 0.55
      );
      sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
      sheenGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.03)');
      sheenGrad.addColorStop(1, 'rgba(0, 0, 0, 0.16)');
      ctx2d.fillStyle = sheenGrad;
      ctx2d.fill();

      // Crisp metallic divider spoke
      ctx2d.strokeStyle = sl.jackpot ? '#fef08a' : 'rgba(255, 248, 220, 0.42)';
      ctx2d.lineWidth = sl.jackpot ? 2.4 : 1.6;
      ctx2d.stroke();

      // Slice Icon + Text
      ctx2d.save();
      ctx2d.rotate(mid);
      ctx2d.textAlign = 'right';
      ctx2d.textBaseline = 'middle';

      const icon = sl.icon || '🎁';
      ctx2d.font = `700 ${Math.round(size * 0.062)}px system-ui, sans-serif`;
      ctx2d.fillStyle = '#ffffff';
      ctx2d.shadowColor = 'rgba(0,0,0,0.72)';
      ctx2d.shadowBlur = 4;
      ctx2d.fillText(icon, wheelR * 0.91, 0);

      const label = String(sl.short || sl.label || `Prize ${i + 1}`).slice(0, 12);
      ctx2d.font = `800 ${Math.round(size * 0.035)}px Inter, system-ui, sans-serif`;
      ctx2d.fillStyle = sl.jackpot ? '#fef08a' : '#ffffff';
      ctx2d.fillText(label, wheelR * 0.70, 0);
      ctx2d.restore();
    }

    // Subtle glass dome highlight over wheel face
    const domeGrad = ctx2d.createRadialGradient(-wheelR * 0.25, -wheelR * 0.28, wheelR * 0.05, 0, 0, wheelR);
    domeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    domeGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
    domeGrad.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
    ctx2d.beginPath();
    ctx2d.arc(0, 0, wheelR, 0, Math.PI * 2);
    ctx2d.fillStyle = domeGrad;
    ctx2d.fill();

    // Crisp glowing center hub cap
    const hubR = size * 0.102;
    const hubAura = ctx2d.createRadialGradient(0, 0, hubR * 0.5, 0, 0, hubR * 1.55);
    hubAura.addColorStop(0, 'rgba(253, 224, 71, 0.55)');
    hubAura.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx2d.beginPath();
    ctx2d.arc(0, 0, hubR * 1.55, 0, Math.PI * 2);
    ctx2d.fillStyle = hubAura;
    ctx2d.fill();

    const hubGrad = ctx2d.createRadialGradient(-hubR * 0.32, -hubR * 0.34, 1.5, 0, 0, hubR);
    hubGrad.addColorStop(0, '#ffffff');
    hubGrad.addColorStop(0.28, '#fef08a');
    hubGrad.addColorStop(0.66, '#f59e0b');
    hubGrad.addColorStop(1, '#78350f');
    ctx2d.beginPath();
    ctx2d.arc(0, 0, hubR, 0, Math.PI * 2);
    ctx2d.fillStyle = hubGrad;
    ctx2d.fill();
    ctx2d.lineWidth = 2.6;
    ctx2d.strokeStyle = '#fffbeb';
    ctx2d.stroke();

    // Inner hub bevel ring
    ctx2d.beginPath();
    ctx2d.arc(0, 0, hubR * 0.74, 0, Math.PI * 2);
    ctx2d.strokeStyle = 'rgba(120, 53, 15, 0.45)';
    ctx2d.lineWidth = 1.4;
    ctx2d.stroke();

    ctx2d.fillStyle = '#1c1300';
    ctx2d.font = `800 ${Math.round(size * 0.056)}px system-ui, sans-serif`;
    ctx2d.textAlign = 'center';
    ctx2d.textBaseline = 'middle';
    ctx2d.fillText('★', 0, 1);

    ctx2d.restore();

    // Springy Top Pointer Needle
    const kick = wheel.needleKick;
    wheel.needleKick *= 0.82;
    if (Math.abs(wheel.needleKick) < 0.004) wheel.needleKick = 0;

    ctx2d.save();
    ctx2d.translate(cx, cy - outerR + 3);
    ctx2d.rotate(kick);
    ctx2d.beginPath();
    ctx2d.moveTo(0, size * 0.095);
    ctx2d.lineTo(-size * 0.044, -size * 0.015);
    ctx2d.lineTo(size * 0.044, -size * 0.015);
    ctx2d.closePath();
    ctx2d.fillStyle = '#ef4444';
    ctx2d.shadowColor = 'rgba(0,0,0,0.6)';
    ctx2d.shadowBlur = 8;
    ctx2d.fill();
    ctx2d.lineWidth = 2;
    ctx2d.strokeStyle = '#fef08a';
    ctx2d.stroke();

    ctx2d.beginPath();
    ctx2d.arc(0, 0, size * 0.018, 0, Math.PI * 2);
    ctx2d.fillStyle = '#fef08a';
    ctx2d.fill();
    ctx2d.restore();

    ctx2d.restore();
  }

  function startWheelSpin(resultMsg) {
    const slices = state.lucky.slices.length ? state.lucky.slices : DEFAULT_SLICES;
    const count = slices.length;
    const arc = (Math.PI * 2) / count;
    const idx = clamp(Math.floor(Number(resultMsg.sliceIndex) || 0), 0, count - 1);

    // Angle needed so slice `idx` center sits under top pointer (-PI / 2):
    // angle + (idx + 0.5) * arc ≡ -PI / 2 (mod 2PI)
    const jitter = (Math.random() - 0.5) * arc * 0.44;
    const desiredMod = (((-Math.PI / 2 - (idx + 0.5) * arc + jitter) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const curMod = ((wheel.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    let delta = desiredMod - curMod;
    if (delta < 0) delta += Math.PI * 2;

    const fullTurns = (6 + Math.floor(Math.random() * 2)) * Math.PI * 2;
    wheel.startAngle = wheel.angle;
    wheel.targetAngle = wheel.angle + fullTurns + delta;
    wheel.startTime = performance.now();
    wheel.duration = WHEEL_SPIN_MS;
    wheel.animating = true;
    wheel.pendingResult = resultMsg;
    wheel.lastSliceIdx = sliceIndexAtPointer(wheel.angle, count);

    elWheelResult.className = 'dw-result';
    elWheelResult.innerHTML = `
      <div class="dw-res-main">🎡 Good luck!</div>
      <div class="dw-res-sub">Spinning the Lucky Wheel...</div>
    `;
  }

  function finishWheelSpin() {
    const res = wheel.pendingResult || {};
    wheel.animating = false;
    wheel.pendingResult = null;
    state.lucky.awaitingResult = false;
    state.lucky.spinning = false;

    const slices = state.lucky.slices.length ? state.lucky.slices : DEFAULT_SLICES;
    const idx = clamp(Math.floor(Number(res.sliceIndex) || 0), 0, slices.length - 1);
    const sl = slices[idx] || {};

    const isJackpot = Boolean(
      res.jackpot || res.isJackpot || sl.jackpot ||
      res.rarity === 'jackpot' || res.rarity === 'mythic' || res.rarity === 'legendary'
    );

    const rewardText = res.rewardText || res.label || res.text ||
      (typeof res.cash === 'number' && res.cash > 0 ? `${fmt(res.cash)} Cash!` : `${sl.icon || '🎉'} ${sl.label || 'Reward!'}`);
    const subText = res.detail || res.sub || (isJackpot ? '💎 MEGA JACKPOT HIT!' : 'Added to your account!');

    elWheelResult.className = `dw-result ${isJackpot ? 'jackpot' : 'win'}`;
    elWheelResult.innerHTML = `
      <div class="dw-res-main">${isJackpot ? '💎' : '🎉'} ${esc(rewardText)}</div>
      <div class="dw-res-sub">${esc(subText)}</div>
    `;

    playSfx(isJackpot ? 'jackpot' : 'wheelWin');
    spawnConfetti(isJackpot ? 150 : 95, 0.5, 0.45);
    toast(`🎰 Lucky Spin: ${rewardText}`, 'good');
    renderSpinControls(Date.now());
  }

  // ── Modal Open / Close ──────────────────────────────────────────────────────
  function openWheel() {
    if (destroyed) return;
    wheel.open = true;
    wheelModal.classList.remove('hidden');
    playSfx('click');
    renderSpinControls(Date.now());
    drawWheel(performance.now());
  }

  function closeWheel() {
    if (destroyed) return;
    wheel.open = false;
    wheelModal.classList.add('hidden');
  }

  // ── Event Listeners ─────────────────────────────────────────────────────────
  const onSpinBtnClick = () => {
    if (state.mastery.popOpen) setMasteryPopOpen(false);
    openWheel();
  };
  const onWheelCloseClick = () => closeWheel();
  const onWheelBackdropClick = (e) => {
    if (e.target === wheelModal) closeWheel();
  };
  const onWheelGoClick = () => {
    if (wheel.animating || state.lucky.awaitingResult) return;
    if (getAvailableSpins(Date.now()) <= 0) return;
    state.lucky.awaitingResult = true;
    state.lucky.spinning = true;
    playSfx('click');
    renderSpinControls(Date.now());
    send({ t: 'luckySpin' });
    if (state.lucky.waitTimeout) clearTimeout(state.lucky.waitTimeout);
    state.lucky.waitTimeout = setTimeout(() => {
      if (state.lucky.awaitingResult && !wheel.animating) {
        state.lucky.awaitingResult = false;
        state.lucky.spinning = false;
        renderSpinControls(Date.now());
      }
    }, 6000);
  };
  const onMasteryClaimClick = () => {
    playSfx('click');
    send({ t: 'masteryClaim' });
  };
  const onNextLvClick = (e) => {
    e.stopPropagation();
    playSfx('click');
    setMasteryPopOpen(!state.mastery.popOpen);
  };
  const onPopCloseClick = () => {
    playSfx('click');
    setMasteryPopOpen(false);
  };
  const onPopOpenWheelClick = () => {
    setMasteryPopOpen(false);
    openWheel();
  };
  const onSessionClaimClick = () => {
    playSfx('click');
    send({ t: 'luckyClaimSession' });
  };
  const onDocClickOutside = (e) => {
    if (!state.mastery.popOpen) return;
    if (masteryPop.contains(e.target) || elNextLv.contains(e.target)) return;
    setMasteryPopOpen(false);
  };
  const onEventBtnClick = () => {
    playSfx('click');
    const mode = elEventBtn.dataset.mode;
    if (mode === 'claim') {
      send({ t: 'worldEventClaim', eventId: state.worldEvent.id || undefined });
    } else {
      send({ t: 'worldEventCollect', eventId: state.worldEvent.id || undefined });
    }
  };
  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      if (wheel.open) closeWheel();
      else if (state.mastery.popOpen) setMasteryPopOpen(false);
    }
  };

  spinBtn.addEventListener('click', onSpinBtnClick);
  elWheelClose.addEventListener('click', onWheelCloseClick);
  wheelModal.addEventListener('click', onWheelBackdropClick);
  elWheelGo.addEventListener('click', onWheelGoClick);
  elMasteryClaimBtn.addEventListener('click', onMasteryClaimClick);
  elNextLv.addEventListener('click', onNextLvClick);
  elPopClose.addEventListener('click', onPopCloseClick);
  elPopClaimAll.addEventListener('click', onMasteryClaimClick);
  elPopOpenWheel.addEventListener('click', onPopOpenWheelClick);
  elPopSessClaim.addEventListener('click', onSessionClaimClick);
  elWheelSessBtn.addEventListener('click', onSessionClaimClick);
  document.addEventListener('click', onDocClickOutside);
  elEventBtn.addEventListener('click', onEventBtnClick);
  window.addEventListener('keydown', onKeyDown);

  // ── Message Dispatcher ──────────────────────────────────────────────────────
  function normalizeSlices(raw) {
    if (!Array.isArray(raw) || raw.length < 2) return null;
    return raw.map((item, i) => {
      const def = DEFAULT_SLICES[i % DEFAULT_SLICES.length];
      if (typeof item === 'string') {
        const parsed = parseSliceEmoji(item, def.icon);
        return { ...def, icon: parsed.icon, label: parsed.text || item, short: parsed.text || item };
      }
      const rawLabel = item.short || item.shortLabel || item.label || item.name || def.label;
      const parsed = parseSliceEmoji(rawLabel, item.icon || item.emoji || def.icon);
      const cleanLabel = parsed.text || item.label || item.name || def.label;
      return {
        label: item.label || item.name || def.label,
        short: cleanLabel,
        icon: item.icon || item.emoji || parsed.icon || def.icon,
        color: item.color || def.color,
        accent: item.accent || def.accent,
        rarity: item.rarity || def.rarity,
        jackpot: Boolean(item.jackpot || item.isJackpot || item.rarity === 'jackpot'),
      };
    });
  }

  function onMsg(m) {
    if (!m || typeof m !== 'object' || destroyed) return false;
    const now = Date.now();

    switch (m.t) {
      case 'feverState': {
        const f = state.fever;
        const wasActive = f.active;
        const prevCombo = f.combo;
        f.seen = true;
        if (m.combo !== undefined) f.combo = Math.max(0, Number(m.combo) || 0);
        else if (m.count !== undefined) f.combo = Math.max(0, Number(m.count) || 0);
        else if (m.streak !== undefined) f.combo = Math.max(0, Number(m.streak) || 0);

        if (m.mult !== undefined) f.mult = Number(m.mult) || 1;
        else if (m.comboMult !== undefined) f.mult = Number(m.comboMult) || 1;
        else if (m.multiplier !== undefined) f.mult = Number(m.multiplier) || 1;

        if (m.feverMult !== undefined) f.feverMult = Number(m.feverMult) || 3;

        const rawCharge = m.charge ?? m.fever ?? m.meter ?? m.pct ?? m.progress;
        if (rawCharge !== undefined) {
          const maxC = Number(m.chargeMax ?? m.maxCharge ?? 100) || 100;
          f.charge = maxC === 1 ? clamp(Number(rawCharge) * 100, 0, 100) : clamp((Number(rawCharge) / maxC) * 100, 0, 100);
        }

        const nextActive = Boolean(m.active ?? m.feverActive ?? m.isFever ?? m.hyper ?? false);
        f.active = nextActive;

        if (m.durationSec !== undefined) f.durationSec = Math.max(1, Number(m.durationSec) || 45);
        if (m.endsAt !== undefined || m.feverEndsAt !== undefined || m.until !== undefined) {
          f.endsAt = Number(m.endsAt ?? m.feverEndsAt ?? m.until) || 0;
        } else if (m.remainingMs !== undefined) {
          f.endsAt = now + Math.max(0, Number(m.remainingMs) || 0);
        } else if (m.remainingSec !== undefined || m.remSec !== undefined || m.timeLeft !== undefined) {
          const sec = Number(m.remainingSec ?? m.remSec ?? m.timeLeft) || 0;
          f.endsAt = sec > 0 ? now + sec * 1000 : 0;
        } else if (!nextActive) {
          f.endsAt = 0;
        }

        if (nextActive && !wasActive) {
          playSfx('jackpot');
          spawnConfetti(60, 0.82, 0.18);
          toast(`🔥 HYPER-FEVER ACTIVATED! ×${f.feverMult.toFixed(1)} Income!`, 'good');
        }
        renderFever(now);
        if (f.combo > prevCombo && f.combo > 0) {
          triggerComboPop();
        }
        return true;
      }

      case 'luckyState': {
        const l = state.lucky;
        l.seen = true;
        const parsed = normalizeSlices(m.slices || m.wheel || m.prizes);
        if (parsed) l.slices = parsed;

        if (m.tokens !== undefined) l.tokens = Math.max(0, Math.floor(Number(m.tokens) || 0));
        else if (m.spinTokens !== undefined) l.tokens = Math.max(0, Math.floor(Number(m.spinTokens) || 0));

        if (m.freeReady !== undefined) l.freeReady = Boolean(m.freeReady);
        else if (m.canFreeSpin !== undefined) l.freeReady = Boolean(m.canFreeSpin);

        if (m.nextFreeAt !== undefined || m.freeAt !== undefined) {
          l.nextFreeAt = Number(m.nextFreeAt ?? m.freeAt) || 0;
          if (m.freeReady === undefined && m.canFreeSpin === undefined) {
            l.freeReady = l.nextFreeAt <= now;
          }
        } else if (m.freeSpinInMs !== undefined) {
          const ms = Math.max(0, Number(m.freeSpinInMs) || 0);
          l.nextFreeAt = ms > 0 ? now + ms : 0;
          if (m.freeReady === undefined && m.canFreeSpin === undefined) l.freeReady = ms <= 0;
        } else if (m.nextFreeSec !== undefined || m.cooldownSec !== undefined) {
          const sec = Math.max(0, Number(m.nextFreeSec ?? m.cooldownSec) || 0);
          l.nextFreeAt = sec > 0 ? now + sec * 1000 : 0;
          l.freeReady = sec <= 0;
        }

        if (m.pity !== undefined || m.pityCount !== undefined) {
          l.pity = Math.max(0, Math.floor(Number(m.pity ?? m.pityCount) || 0));
        }
        if (m.pityAt !== undefined || m.pityMax !== undefined) {
          l.pityAt = Math.max(1, Math.floor(Number(m.pityAt ?? m.pityMax) || 12));
        }

        if (m.sessionClaimable !== undefined || m.sessionDropReady !== undefined) {
          l.sessionClaimable = Boolean(m.sessionClaimable ?? m.sessionDropReady);
        }
        if (m.sessionNextMs !== undefined || m.sessionDropInMs !== undefined) {
          const ms = Math.max(0, Number(m.sessionNextMs ?? m.sessionDropInMs) || 0);
          l.sessionNextAt = ms > 0 ? now + ms : 0;
        } else if (m.sessionNextAt !== undefined) {
          l.sessionNextAt = Number(m.sessionNextAt) || 0;
        }
        if (m.sessionLabel !== undefined || m.sessionDropLabel !== undefined) {
          l.sessionLabel = String(m.sessionLabel ?? m.sessionDropLabel ?? '');
        }

        renderSpinControls(now);
        if (state.mastery.popOpen) renderMasteryPop(now);
        if (wheel.open && !wheel.animating) drawWheel(performance.now());
        return true;
      }

      case 'luckySpinResult': {
        const l = state.lucky;
        l.seen = true;
        if (l.waitTimeout) {
          clearTimeout(l.waitTimeout);
          l.waitTimeout = null;
        }
        if (m.error || m.ok === false) {
          l.awaitingResult = false;
          l.spinning = false;
          toast(m.error || 'Spin unavailable right now.', 'err');
          renderSpinControls(now);
          return true;
        }
        if (m.tokens !== undefined) l.tokens = Math.max(0, Math.floor(Number(m.tokens) || 0));
        if (m.freeReady !== undefined) l.freeReady = Boolean(m.freeReady);
        if (m.nextFreeAt !== undefined) l.nextFreeAt = Number(m.nextFreeAt) || 0;
        else if (m.freeSpinInMs !== undefined) l.nextFreeAt = Math.max(0, Number(m.freeSpinInMs) || 0) > 0 ? now + Number(m.freeSpinInMs) : 0;
        else if (m.nextFreeSec !== undefined) l.nextFreeAt = now + Math.max(0, Number(m.nextFreeSec) || 0) * 1000;
        if (m.pity !== undefined) l.pity = Math.max(0, Math.floor(Number(m.pity) || 0));
        if (m.pityAt !== undefined) l.pityAt = Math.max(1, Math.floor(Number(m.pityAt) || 12));

        if (!wheel.open) openWheel();
        startWheelSpin(m);
        renderSpinControls(now);
        return true;
      }

      case 'masteryState': {
        const ms = state.mastery;
        const prevLevel = ms.level;
        const wasSeen = ms.seen;
        ms.seen = true;

        const newLevel = Math.max(1, Math.floor(Number(m.level ?? m.lv ?? m.masteryLevel ?? ms.level) || 1));
        ms.level = newLevel;
        if (m.equippedTitle || m.title) {
          ms.title = String(m.equippedTitle || m.title);
        } else if (Array.isArray(m.unlockedTitles) && m.unlockedTitles.length > 0 && !ms.title) {
          ms.title = String(m.unlockedTitles[m.unlockedTitles.length - 1]);
        }

        if (m.xp !== undefined) ms.xp = Math.max(0, Number(m.xp) || 0);
        if (m.xpNeeded !== undefined || m.nextXp !== undefined || m.maxXp !== undefined) {
          ms.xpNeeded = Math.max(1, Number(m.xpNeeded ?? m.nextXp ?? m.maxXp) || 100);
        }
        if (m.pct !== undefined || m.progress !== undefined) {
          const p = Number(m.pct ?? m.progress) || 0;
          ms.pct = clamp(p <= 1 && m.pct === undefined ? p * 100 : p, 0, 100);
        } else {
          ms.pct = clamp((ms.xp / Math.max(1, ms.xpNeeded)) * 100, 0, 100);
        }

        if (m.globalBonusPct !== undefined) ms.globalBonusPct = Number(m.globalBonusPct) || 0;
        else if (m.incomeBonusPct !== undefined) ms.globalBonusPct = Number(m.incomeBonusPct) || 0;
        else if (m.bonusPct !== undefined) ms.globalBonusPct = Number(m.bonusPct) || 0;
        else if (m.mult !== undefined) ms.globalBonusPct = Math.max(0, Math.round((Number(m.mult) - 1) * 100));

        const rawClaim = m.claimable ?? m.unclaimedCount ?? m.unclaimed ?? m.chestsReady ?? m.pendingClaims;
        if (rawClaim !== undefined) {
          ms.claimable = typeof rawClaim === 'boolean' ? (rawClaim ? 1 : 0) : Math.max(0, Math.floor(Number(rawClaim) || 0));
        } else if (Array.isArray(m.unclaimedLevels)) {
          ms.claimable = m.unclaimedLevels.length;
        }

        if (m.nextUnlock !== undefined) {
          ms.nextUnlock = typeof m.nextUnlock === 'string'
            ? m.nextUnlock
            : (m.nextUnlock?.label || m.nextUnlock?.name || '');
        } else if (m.nextGoal && typeof m.nextGoal === 'object') {
          ms.nextUnlock = m.nextGoal.label || m.nextGoal.name || m.nextGoal.title || ms.nextUnlock;
        } else if (m.nextMilestone && typeof m.nextMilestone === 'object') {
          ms.nextUnlock = `${m.nextMilestone.icon ? m.nextMilestone.icon + ' ' : ''}${m.nextMilestone.name || m.nextMilestone.title || ''} (Lv ${m.nextMilestone.lv})`.trim();
        }

        const didLevelUp = (wasSeen && newLevel > prevLevel)
          || m.leveledUp === true
          || (Array.isArray(m.leveledUp) && m.leveledUp.length > 0);
        if (didLevelUp) {
          const inc = m.levelBonusText || (m.bonusDeltaPct ? `+${m.bonusDeltaPct}% Global Income` : `+${Math.round(ms.globalBonusPct)}% Total Global Income`);
          showMasteryFanfare(newLevel, inc);
        }

        renderNextBar();
        return true;
      }

      case 'worldEventState': {
        const ev = state.worldEvent;
        ev.seen = true;
        ev.active = Boolean(m.active ?? m.running ?? (m.event && m.event.active) ?? false);
        const src = m.event && typeof m.event === 'object' ? { ...m, ...m.event } : m;

        ev.id = String(src.id || src.eventId || '');
        ev.name = String(src.name || src.title || 'World Event');
        ev.icon = String(src.icon || src.emoji || '☄️');

        if (src.endsAt !== undefined) ev.endsAt = Number(src.endsAt) || 0;
        else if (src.remainingSec !== undefined || src.remSec !== undefined) {
          const sec = Math.max(0, Number(src.remainingSec ?? src.remSec) || 0);
          ev.endsAt = sec > 0 ? now + sec * 1000 : 0;
        } else if (!ev.active) {
          ev.endsAt = 0;
        }

        if (src.nextAt !== undefined) ev.nextAt = Number(src.nextAt) || 0;
        else if (src.nextInSec !== undefined) {
          const sec = Math.max(0, Number(src.nextInSec) || 0);
          ev.nextAt = sec > 0 ? now + sec * 1000 : 0;
        }

        ev.goalCur = Math.max(0, Math.floor(Number(src.goalCur ?? src.progress ?? src.serverProgress ?? 0) || 0));
        ev.goalMax = Math.max(0, Math.floor(Number(src.goalMax ?? src.goal ?? src.serverGoal ?? 0) || 0));
        ev.canCollect = Boolean(src.canCollect ?? src.collectable ?? false);
        ev.canClaim = Boolean(src.canClaim ?? src.claimable ?? src.bonusReady ?? false);
        ev.collected = Boolean(src.collected ?? false);
        ev.claimed = Boolean(src.claimed ?? false);

        renderWorldEvent(now);
        return true;
      }

      case 'guildWarState': {
        const gw = state.guildWar;
        gw.seen = true;
        gw.active = Boolean(m.active ?? m.inWar ?? false);
        gw.label = String(m.label || m.title || '');
        gw.myGuild = String(m.myGuild || m.guildA || '');
        gw.oppGuild = String(m.oppGuild || m.guildB || '');
        gw.scoreA = Math.floor(Number(m.scoreA ?? m.myScore ?? 0) || 0);
        gw.scoreB = Math.floor(Number(m.scoreB ?? m.oppScore ?? 0) || 0);
        if (m.endsAt !== undefined) gw.endsAt = Number(m.endsAt) || 0;
        else if (m.remainingSec !== undefined || m.remSec !== undefined) {
          const sec = Math.max(0, Number(m.remainingSec ?? m.remSec) || 0);
          gw.endsAt = sec > 0 ? now + sec * 1000 : 0;
        }
        renderGuildWar(now);
        return true;
      }

      default:
        return false;
    }
  }

  // ── Per-Frame / Periodic Tick ───────────────────────────────────────────────
  let lastHudTick = 0;

  function tick(now) {
    if (destroyed) return;
    const wallNow = typeof now === 'number' && now > 1e11 ? now : Date.now();
    const perfNow = performance.now();

    // Smooth wheel deceleration animation (cubic ease-out over 4.2s)
    if (wheel.open) {
      if (wheel.animating) {
        const elapsed = perfNow - wheel.startTime;
        const t = clamp(elapsed / wheel.duration, 0, 1);
        const eased = 1 - Math.pow(1 - t, 3);
        wheel.angle = wheel.startAngle + (wheel.targetAngle - wheel.startAngle) * eased;

        const count = (state.lucky.slices.length || DEFAULT_SLICES.length);
        const curIdx = sliceIndexAtPointer(wheel.angle, count);
        if (curIdx !== wheel.lastSliceIdx) {
          wheel.lastSliceIdx = curIdx;
          wheel.needleKick = -0.34;
          playSfx('wheelTick');
        }
        drawWheel(perfNow);

        if (t >= 1) {
          wheel.angle = wheel.targetAngle;
          drawWheel(perfNow);
          finishWheelSpin();
        }
      } else {
        // Gentle LED twinkle while modal is open
        drawWheel(perfNow);
      }
    }

    // Throttle DOM timer updates to ~4 Hz
    if (wallNow - lastHudTick >= 250) {
      lastHudTick = wallNow;
      renderFever(wallNow);
      renderWorldEvent(wallNow);
      renderGuildWar(wallNow);
      renderSpinControls(wallNow);
      if (state.mastery.popOpen) {
        const modalOpen = Boolean(
          document.querySelector('#modal:not(.hidden), .modal:not(.hidden), .tb-travel.open, #tbPop.open')
        );
        if (modalOpen || wheel.open) setMasteryPopOpen(false);
        else renderMasteryPop(wallNow);
      }
    }
  }

  function setNextGoal(goal) {
    state.nextGoal = goal || null;
    renderNextBar();
  }

  function isFeverActive() {
    const f = state.fever;
    if (!f.active) return false;
    if (f.endsAt > 0 && Date.now() >= f.endsAt) return false;
    return true;
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (masteryBannerTimer) clearTimeout(masteryBannerTimer);
    if (comboFlashTimer) clearTimeout(comboFlashTimer);
    if (state.lucky.waitTimeout) clearTimeout(state.lucky.waitTimeout);
    if (confetti.rafId) cancelAnimationFrame(confetti.rafId);

    spinBtn.removeEventListener('click', onSpinBtnClick);
    elWheelClose.removeEventListener('click', onWheelCloseClick);
    wheelModal.removeEventListener('click', onWheelBackdropClick);
    elWheelGo.removeEventListener('click', onWheelGoClick);
    elMasteryClaimBtn.removeEventListener('click', onMasteryClaimClick);
    elNextLv.removeEventListener('click', onNextLvClick);
    elPopClose.removeEventListener('click', onPopCloseClick);
    elPopClaimAll.removeEventListener('click', onMasteryClaimClick);
    elPopOpenWheel.removeEventListener('click', onPopOpenWheelClick);
    elPopSessClaim.removeEventListener('click', onSessionClaimClick);
    elWheelSessBtn.removeEventListener('click', onSessionClaimClick);
    document.removeEventListener('click', onDocClickOutside);
    elEventBtn.removeEventListener('click', onEventBtnClick);
    window.removeEventListener('keydown', onKeyDown);

    dock.remove();
    vignette.remove();
    nextBar.remove();
    masteryPop.remove();
    masteryBanner.remove();
    wheelModal.remove();
    confettiCanvas.remove();
  }

  return {
    onMsg,
    tick,
    openWheel,
    closeWheel,
    setNextGoal,
    isFeverActive,
    destroy,
  };
}
