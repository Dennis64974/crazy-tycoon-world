// =====================================================================
// 🎨 Icons: one hand-drawn SVG set (24x24, filled glyphs, made for this game: no licence strings attached)
// =====================================================================
// Emoji drew every label in a different art style and read as "web page". This module swaps the emoji it knows for
// these icons wherever the HUD, menus and login screen show text (a MutationObserver: nothing else has to change).
// Players' chat lines, inputs, <option>s and canvases are left alone. Unknown emoji stay as they are.
// Add an icon: [emoji, colour, svg inner (24x24, fill = currentColor unless a part sets its own)].
const DARK = 'rgba(0,0,0,.28)';
const STAR = 'M12 2.4l2.95 6.02 6.63.93-4.8 4.66 1.14 6.6L12 17.5l-5.92 3.11 1.14-6.6-4.8-4.66 6.63-.93z';
const COIN = `<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="6.6" fill="${DARK}"/><path d="M12.9 7.2v1.1c1.2.2 2.1.8 2.5 1.8l-1.6.7c-.3-.6-.9-.9-1.8-.9-.9 0-1.4.3-1.4.8 0 .6.6.8 1.9 1.1 1.9.4 3.1 1 3.1 2.6 0 1.3-1 2.2-2.7 2.4v1.1h-1.6v-1.1c-1.4-.2-2.4-.9-2.8-2l1.6-.7c.3.7 1 1.1 2 1.1s1.6-.3 1.6-.9c0-.5-.5-.8-1.9-1.1-1.8-.4-3-.9-3-2.5 0-1.2.9-2.1 2.5-2.3V7.2z" fill="#fff8dc"/>`;
const ICONS = [
  ['⚡', '#facc15', '<path d="M13.6 1.8 4.2 13.6h6.1l-1.1 8.6 9.6-12.3h-6.2z"/>'],
  ['⭐', '#fbbf24', `<path d="${STAR}"/>`],
  ['🌟', '#fde047', `<path d="${STAR}"/><path d="M12 6.6l1.5 3.1 3.4.5-2.5 2.4.6 3.4L12 14.4 9 16l.6-3.4-2.5-2.4 3.4-.5z" fill="#fff7c2"/>`],
  ['✨', '#fde68a', '<path d="M10 2.5c.6 4.3 2.2 5.9 6.5 6.5-4.3.6-5.9 2.2-6.5 6.5-.6-4.3-2.2-5.9-6.5-6.5 4.3-.6 5.9-2.2 6.5-6.5zM18 13c.4 2.4 1.2 3.2 3.6 3.6-2.4.4-3.2 1.2-3.6 3.6-.4-2.4-1.2-3.2-3.6-3.6 2.4-.4 3.2-1.2 3.6-3.6z"/>'],
  ['⛏️', '#cbd5e1', '<path d="M15.3 7.3l1.4 1.4L5.2 20.2a1 1 0 0 1-1.4-1.4z" fill="#b45309"/><path d="M2.5 8.2C6.3 3.6 12.3 2 18.2 3.4l2.4 2.4c1.4 5.9-.2 11.9-4.8 15.7 1.3-4.5 1.2-8.7-.5-12.1l-1.4-1.4C10.5 6.3 7 6.2 2.5 8.2z"/>'],
  ['💠', '#38bdf8', '<path d="M12 1.8 21.2 12 12 22.2 2.8 12z"/><path d="M12 6.4 16.6 12 12 17.6 7.4 12z" fill="#bae6fd"/>'],
  ['💎', '#67e8f9', '<path d="M6.5 3.5h11l4 5.5L12 21.5 2.5 9z"/><path d="M2.5 9h19M8.6 9 12 21.5 15.4 9 12 3.5z" fill="none" stroke="#0e7490" stroke-width="1.1" stroke-linejoin="round" opacity=".55"/>'],
  ['🔥', '#fb923c', '<path d="M12.3 1.8c.6 3.2 4.9 5.5 5.9 9.6 1.2 4.9-2.1 10.8-6.6 10.8-4.1 0-7.1-3.1-7.1-7.1 0-3 1.6-4.8 3.1-6.4.1 1.8.8 3 2 3.5-.6-4.2.7-7.6 2.7-10.4z"/><path d="M12.2 12.3c2.4 1.7 3.3 3.5 3.1 5.3-.2 1.8-1.6 3-3.4 3-1.9 0-3.3-1.3-3.3-3.1 0-1.6 1.2-2.6 2.2-3.6.2.8.6 1.3 1.2 1.5-.3-1.2-.2-2.2.2-3.1z" fill="#fde047"/>'],
  ['🔒', '#94a3b8', '<path d="M7.5 10V7.6a4.5 4.5 0 0 1 9 0V10h-2.2V7.6a2.3 2.3 0 0 0-4.6 0V10z"/><rect x="4.5" y="10" width="15" height="11.5" rx="2.6"/><path d="M12 13.4a1.7 1.7 0 0 1 .9 3.1v2h-1.8v-2a1.7 1.7 0 0 1 .9-3.1z" fill="' + DARK + '"/>'],
  ['🔑', '#fbbf24', '<circle cx="7.5" cy="12" r="5.3"/><circle cx="7.5" cy="12" r="2" fill="' + DARK + '"/><path d="M11.5 10.6h10.2v2.8h-1.9v2.8h-2.6v-2.8h-1.6v2.2h-2.6v-2.2h-1.5z"/>'],
  ['🔩', '#a8b3c4', '<path d="M7.2 2.5h9.6l3 5.2-3 5.2H7.2l-3-5.2z"/><circle cx="12" cy="7.7" r="2.2" fill="' + DARK + '"/><path d="M10.2 12.9h3.6v8.6l-1.8 1.4-1.8-1.4z"/><path d="M10.2 15.2l3.6-1M10.2 17.8l3.6-1M10.2 20.4l3.6-1" stroke="' + DARK + '" stroke-width="1"/>'],
  ['💰', '#facc15', '<path d="M9 2.8h6l-1.7 3.4h-2.6z"/><path d="M10.4 6.6h3.2c4.3 2.1 7.4 6.2 7.4 10.1 0 3.2-2.4 4.8-9 4.8s-9-1.6-9-4.8c0-3.9 3.1-8 7.4-10.1z"/><path d="M12.8 10.2v.8c.9.2 1.5.6 1.8 1.3l-1.2.5c-.2-.4-.6-.6-1.2-.6-.6 0-1 .2-1 .6 0 .4.4.6 1.3.8 1.4.3 2.2.8 2.2 1.9 0 1-.7 1.6-1.9 1.8v.8h-1.2v-.8c-1-.2-1.7-.7-2-1.5l1.2-.5c.2.5.7.8 1.4.8.7 0 1.1-.2 1.1-.6s-.4-.6-1.4-.8c-1.3-.3-2.1-.7-2.1-1.8 0-.9.6-1.5 1.8-1.7v-.8z" fill="#7c5a03"/>'],
  ['💵', '#4ade80', '<rect x="1.8" y="5.5" width="20.4" height="13" rx="2.2"/><circle cx="12" cy="12" r="3.3" fill="' + DARK + '"/><circle cx="5.4" cy="12" r="1.2" fill="' + DARK + '"/><circle cx="18.6" cy="12" r="1.2" fill="' + DARK + '"/>'],
  ['💲', '#4ade80', '<path d="M13.4 2.5v2.1c2 .3 3.5 1.3 4.2 2.9l-2.5 1.2c-.5-1-1.5-1.5-2.9-1.5-1.5 0-2.3.5-2.3 1.3 0 .9.9 1.3 3 1.8 3 .7 5 1.7 5 4.3 0 2.1-1.6 3.6-4.5 3.9v2.1h-2.6v-2.1c-2.3-.3-4-1.5-4.6-3.3l2.6-1.1c.4 1.1 1.6 1.8 3.3 1.8 1.6 0 2.6-.5 2.6-1.4 0-.8-.8-1.2-3.1-1.8-2.9-.6-4.9-1.5-4.9-4.1 0-2 1.5-3.4 4.1-3.8V2.5z"/>'],
  ['🪙', '#fbbf24', COIN],
  ['🎁', '#f472b6', '<rect x="2.5" y="8" width="19" height="4.6" rx="1.2"/><rect x="4" y="12.6" width="16" height="9" rx="1.4"/><path d="M10.6 8h2.8v13.6h-2.8z" fill="#fde047"/><path d="M12 8C9.6 4.2 5.8 3.9 6.1 6.2 6.3 7.8 9.7 8 12 8c2.3 0 5.7-.2 5.9-1.8.3-2.3-3.5-2-5.9 1.8z" fill="#fde047"/>'],
  ['📦', '#d4a15a', '<path d="M12 1.8 21.5 6.6v10.8L12 22.2l-9.5-4.8V6.6z"/><path d="M2.5 6.6 12 11.4l9.5-4.8M12 11.4v10.8" fill="none" stroke="' + DARK + '" stroke-width="1.3"/><path d="M7 4.3l9.5 4.8v3.4l-2 1v-3.4L5 5.3z" fill="#f5deb3" opacity=".75"/>'],
  ['🏆', '#fbbf24', '<path d="M6.5 2.5h11V9a5.5 5.5 0 0 1-11 0z"/><path d="M6.5 4.5H3.2c0 3.4 1.4 5.4 4 5.8M17.5 4.5h3.3c0 3.4-1.4 5.4-4 5.8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10.7 14.2h2.6v3.6h-2.6z"/><rect x="7" y="17.6" width="10" height="3.9" rx="1"/>'],
  ['🏅', '#fbbf24', '<path d="M7 1.8h4l2 5.4-3.2 2.2zM17 1.8h-4l-2 5.4 3.2 2.2z" fill="#60a5fa"/><circle cx="12" cy="15" r="6.8"/><path d="M12 10.6l1.3 2.7 2.9.4-2.1 2 .5 2.9-2.6-1.4-2.6 1.4.5-2.9-2.1-2 2.9-.4z" fill="#fff4c2"/>'],
  ['👑', '#fbbf24', '<path d="M2.5 7.5l5 4.2L12 4l4.5 7.7 5-4.2-2 11.5h-15z"/><rect x="4.5" y="19.5" width="15" height="2.5" rx="1"/>'],
  ['🛡️', '#60a5fa', '<path d="M12 1.8 20.5 5v6.2c0 5.3-3.6 9.3-8.5 11-4.9-1.7-8.5-5.7-8.5-11V5z"/><path d="M12 4.4v15.6c-3.5-1.5-6-4.6-6-8.6V6.7z" fill="#fff" opacity=".22"/>'],
  ['⚔️', '#e2e8f0', '<path d="M3 2.5h3.4l9.8 9.8-1.7 1.7-1.7 1.7L3 5.9zM21 2.5h-3.4L7.8 12.3l3.4 3.4L21 5.9z"/><path d="M5.2 14.6l4.2 4.2-1.6 1.6-1.1-1.1-2.6 2.6-1.6-1.6 2.6-2.6-1.1-1.1zM18.8 14.6l-4.2 4.2 1.6 1.6 1.1-1.1 2.6 2.6 1.6-1.6-2.6-2.6 1.1-1.1z" fill="#b45309"/>'],
  ['🗡️', '#e2e8f0', '<path d="M21.5 2.5v3.4l-9.8 9.8-3.4-3.4 9.8-9.8z"/><path d="M5.2 11.6l7.2 7.2-1.6 1.6-1.1-1.1-3.6 3.6-1.6-1.6 3.6-3.6-1.1-1.1z" fill="#b45309"/>'],
  ['🎯', '#f87171', '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6.8" fill="#fff"/><circle cx="12" cy="12" r="3.6"/>'],
  ['⏱️', '#e2e8f0', '<rect x="9.5" y="1.5" width="5" height="2.4" rx="1"/><circle cx="12" cy="13.5" r="8.5"/><circle cx="12" cy="13.5" r="6.3" fill="' + DARK + '"/><path d="M11.1 8.6h1.8v5.6l-3.6 2.1-.9-1.5 2.7-1.6z" fill="#fff"/>'],
  ['⏳', '#fbbf24', '<path d="M5 2h14v2.5h-1.2c0 3.5-2.5 5.6-4.3 7.5 1.8 1.9 4.3 4 4.3 7.5H19V22H5v-2.5h1.2c0-3.5 2.5-5.6 4.3-7.5C8.7 10.1 6.2 8 6.2 4.5H5z"/><path d="M8.6 19.5c.3-2 1.7-3.4 3.4-4.6 1.7 1.2 3.1 2.6 3.4 4.6z" fill="#fff7c2"/>'],
  ['🛒', '#5eead4', '<path d="M1.8 3h3.4l.8 2.6h15.2l-2.5 8.6H8.4l.6 2H19v2.4H7.2L4.4 5.4H1.8z"/><circle cx="8.8" cy="20.6" r="1.8"/><circle cx="17.2" cy="20.6" r="1.8"/>'],
  ['🚀', '#e2e8f0', '<path d="M20.8 3.2c-4.8-.3-9 1.8-11.8 6.3L6.2 9.3 3 12.5l4 1 3.5 3.5 1 4 3.2-3.2-.2-2.8c4.5-2.8 6.6-7 6.3-11.8z"/><circle cx="15.2" cy="8.8" r="1.9" fill="#38bdf8"/><path d="M6.6 15.4c-1.9.4-3.4 2.3-3.8 5.8 3.5-.4 5.4-1.9 5.8-3.8z" fill="#fb923c"/>'],
  ['📈', '#4ade80', '<path d="M2.5 3h2.2v16.3h16.8v2.2h-19z" opacity=".55"/><path d="M5.5 16.5l4.5-5 3.3 3 5-6.2-2-.1.1-2.2h5.6v5.6l-2.2.1-.1-2.1-6.3 7.8-3.3-3-3 3.3z"/>'],
  ['🚪', '#d4a15a', '<path d="M5 2.5h12.5v19H5z"/><rect x="7.2" y="4.6" width="8.2" height="6.4" rx=".8" fill="' + DARK + '"/><rect x="7.2" y="12.6" width="8.2" height="6.8" rx=".8" fill="' + DARK + '"/><circle cx="14.3" cy="12" r="1.1" fill="#fde047"/><path d="M3 20.5h18v1.8H3z"/>'],
  ['⬆️', '#4ade80', '<path d="M12 2.5l8.5 9h-5.4v10h-6.2v-10H3.5z"/>'],
  ['⏫', '#4ade80', '<path d="M12 1.5l7.5 7.6h-15zM12 9.8l7.5 7.6h-4.6v5.1H9.1v-5.1H4.5z"/>'],
  ['🗺️', '#34d399', '<path d="M2 5.2 8 3l8 2.4 6-2.2v15.6L16 21l-8-2.4-6 2.2z"/><path d="M8 3v15.6M16 5.4V21" stroke="' + DARK + '" stroke-width="1.4"/><path d="M10.4 9.6l1.6 1.6 1.6-1.6 1 1-1.6 1.6 1.6 1.6-1 1-1.6-1.6-1.6 1.6-1-1 1.6-1.6-1.6-1.6z" fill="#f87171"/>'],
  ['🌍', '#38bdf8', '<circle cx="12" cy="12" r="10"/><path d="M5.2 6.2c1.8.3 2.6 1.6 2.2 3.1-.4 1.3.8 2 2 2.4 1.5.5 1.4 2.2.6 3.6-.6 1-.4 2.7.2 4.6A10 10 0 0 1 4 7.3zM13.5 2.2c-.5 1.4.3 2.6 1.8 3 1.6.4 2.2 1.8 1.4 3-.8 1.3.2 2.7 1.9 2.6 1.1-.1 2.2.4 3.3 1.3A10 10 0 0 0 13.5 2.2zM15.6 15c1.5-.6 3-.3 3.9.6A10 10 0 0 1 15 21.3c-.6-2.2-.8-5.4.6-6.3z" fill="#4ade80"/>'],
  ['🧭', '#e2e8f0', '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="7.8" fill="' + DARK + '"/><path d="M15.9 8.1 13.3 13.3 8.1 15.9l2.6-5.2z" fill="#fff"/><path d="M15.9 8.1l-2.6 5.2-2.6-2.6z" fill="#f87171"/>'],
  ['⚠️', '#fbbf24', '<path d="M10.3 3.2a2 2 0 0 1 3.4 0l8.6 15.4a2 2 0 0 1-1.7 3H3.4a2 2 0 0 1-1.7-3z"/><path d="M10.8 8.4h2.4l-.4 6.8h-1.6zM12 16.6a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8z" fill="#422006"/>'],
  ['❤️', '#f43f5e', '<path d="M12 21.2C5.2 16.6 2 13.1 2 8.9 2 5.8 4.4 3.5 7.3 3.5c2 0 3.6 1 4.7 2.7 1.1-1.7 2.7-2.7 4.7-2.7 2.9 0 5.3 2.3 5.3 5.4 0 4.2-3.2 7.7-10 12.3z"/>'],
  ['🛠️', '#cbd5e1', '<path d="M14.8 2.2a5.6 5.6 0 0 0-5.4 7.3l-7 7a2.4 2.4 0 0 0 3.4 3.4l7-7a5.6 5.6 0 0 0 7.3-5.4l-3.3 3.3-3.1-.6-.6-3.1z"/>'],
  ['📜', '#e9d5a1', '<rect x="5" y="3" width="14" height="18" rx="1.2"/><rect x="3" y="1.8" width="18" height="3.6" rx="1.8" fill="#c8a96a"/><rect x="3" y="18.6" width="18" height="3.6" rx="1.8" fill="#c8a96a"/><path d="M8 9h8M8 12h8M8 15h5" stroke="#8a6d3b" stroke-width="1.5" stroke-linecap="round"/>'],
  ['📋', '#cbd5e1', '<rect x="4" y="3.5" width="16" height="18.5" rx="2.2"/><rect x="8" y="1.8" width="8" height="4" rx="1.2" fill="#94a3b8"/><path d="M7.5 10h9M7.5 13.5h9M7.5 17h6" stroke="' + DARK + '" stroke-width="1.6" stroke-linecap="round"/>'],
  ['✅', '#22c55e', '<rect x="2.5" y="2.5" width="19" height="19" rx="4"/><path d="M6.6 12.3l3.6 3.6 7.2-7.6" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>'],
  ['✔️', '#4ade80', '<path d="M4 12.5l5 5L20 6.3" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>'],
  ['❌', '#f87171', '<path d="M5 5l14 14M19 5 5 19" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/>'],
  ['🏗️', '#fbbf24', '<path d="M3 21.5V8h2.4v13.5zM5.4 3h2.4v18.5H5.4z" opacity=".85"/><path d="M4 3.4h17v2.4H4z"/><path d="M17.5 5.8v5" stroke="currentColor" stroke-width="1.2"/><rect x="15.4" y="10.8" width="4.2" height="3.4" rx=".6"/><path d="M5.6 5.8l2.2 2.4" stroke="' + DARK + '" stroke-width="1.2"/><path d="M10.5 21.5V15h3v6.5z"/>'],
  ['🏙️', '#93c5fd', '<path d="M2.5 21.5V10l5-2.4v13.9zM9 21.5V3.5l6.5 2.2v15.8zM17 21.5V9.5h4.5v12z"/><path d="M11 7.5h2.5M11 10.5h2.5M11 13.5h2.5M11 16.5h2.5M4.3 12.5h1.5M4.3 15.5h1.5M18.5 12.5H20M18.5 15.5H20" stroke="#1e3a5f" stroke-width="1.3"/>'],
  ['🏭', '#94a3b8', '<path d="M2 21.5V11l5.5-3.5V11L13 7.5V11l5.5-3.5V2.5h3.5v19z"/><rect x="5" y="14.5" width="3" height="3" rx=".5" fill="#fde047"/><rect x="10.5" y="14.5" width="3" height="3" rx=".5" fill="#fde047"/><rect x="16" y="14.5" width="3" height="3" rx=".5" fill="#fde047"/>'],
  ['🏠', '#fb923c', '<path d="M12 2.5 22 11h-2.7v10.5H4.7V11H2z"/><rect x="9.6" y="14" width="4.8" height="7.5" rx=".6" fill="' + DARK + '"/>'],
  ['🎨', '#f9a8d4', '<path d="M12 2.2C6.4 2.2 2 6.2 2 11.4c0 5 4.2 9.6 9.2 9.6 1.8 0 2.3-1.3 1.6-2.6-.8-1.5.2-3 1.8-3h2.6c3 0 4.8-2.3 4.8-5C22 5.6 17.6 2.2 12 2.2z"/><circle cx="7" cy="11" r="1.7" fill="#f87171"/><circle cx="9.5" cy="6.8" r="1.7" fill="#fbbf24"/><circle cx="14.5" cy="6.6" r="1.7" fill="#4ade80"/><circle cx="17.6" cy="10.4" r="1.7" fill="#60a5fa"/>'],
  ['🎒', '#f87171', '<path d="M9 2.5h6v2.6h-1.7V4.2h-2.6v.9H9z"/><path d="M5.2 9.5a4.4 4.4 0 0 1 4.4-4.4h4.8a4.4 4.4 0 0 1 4.4 4.4v10.2a2 2 0 0 1-2 2H7.2a2 2 0 0 1-2-2z"/><rect x="8" y="13" width="8" height="5.5" rx="1.4" fill="' + DARK + '"/>'],
  ['🕳️', '#64748b', '<ellipse cx="12" cy="13.5" rx="10" ry="6"/><ellipse cx="12" cy="13.8" rx="7.2" ry="3.9" fill="#0f172a"/>'],
  ['🔫', '#94a3b8', '<path d="M2 6.8h18.5l1.5 1.6v3H11.6l-1 1.5h-1.4l.8 1.2-1.8 6.4H4.3L6 12.2 2 11.4z"/><path d="M10.6 12.9c.2 1.6 1.6 2.3 3 1.9l.3-1.4" fill="none" stroke="currentColor" stroke-width="1.4"/><rect x="15" y="5.2" width="3" height="1.6" rx=".5"/>'],
  ['🎣', '#38bdf8', '<path d="M3.2 21.8 18.2 2.6l1.5 1.2L4.7 23z" fill="#b45309"/><path d="M18.9 3.2c1.6 3.4 1.9 7.4 1.9 11.3" fill="none" stroke="#e2e8f0" stroke-width="1"/><path d="M20.8 14.5v3.4a2 2 0 0 1-4 0v-1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'],
  ['🌾', '#facc15', '<path d="M11.2 22V9.5h1.6V22z" fill="#a3e635"/><path d="M12 2c1.3 1.3 1.3 3.2 0 4.5-1.3-1.3-1.3-3.2 0-4.5zM12 6.8c1.8-.6 3.5.2 4.1 2-1.8.6-3.5-.2-4.1-2zM12 6.8c-1.8-.6-3.5.2-4.1 2 1.8.6 3.5-.2 4.1-2zM12 10.6c1.8-.6 3.5.2 4.1 2-1.8.6-3.5-.2-4.1-2zM12 10.6c-1.8-.6-3.5.2-4.1 2 1.8.6 3.5-.2 4.1-2zM12 14.4c1.8-.6 3.5.2 4.1 2-1.8.6-3.5-.2-4.1-2zM12 14.4c-1.8-.6-3.5.2-4.1 2 1.8.6 3.5-.2 4.1-2z"/>'],
  ['🎰', '#f472b6', '<rect x="2.5" y="5" width="16" height="16.5" rx="2.4"/><rect x="4.8" y="8.6" width="11.4" height="6.4" rx="1" fill="#fff"/><path d="M8.6 8.6v6.4M12.4 8.6v6.4" stroke="#f472b6" stroke-width="1"/><path d="M6 10.6h1.6v2.4H6zM9.8 10.6h1.6v2.4H9.8zM13.6 10.6h1.6v2.4h-1.6z" fill="#e11d48"/><path d="M18.5 9h2.2V5" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="20.7" cy="4" r="1.7" fill="#fbbf24"/>'],
  ['🎲', '#f8fafc', '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8" cy="8" r="1.7" fill="#334155"/><circle cx="16" cy="8" r="1.7" fill="#334155"/><circle cx="12" cy="12" r="1.7" fill="#334155"/><circle cx="8" cy="16" r="1.7" fill="#334155"/><circle cx="16" cy="16" r="1.7" fill="#334155"/>'],
  ['🏃', '#5eead4', '<circle cx="15" cy="3.8" r="2.3"/><path d="M10.5 7.4l4.4-.6 2 3.8 3.4 1.3-.7 1.9-4.3-1.6-1.2-2-1.4 3.6 3 2.5-.8 6.2h-2.2l.6-5-3.3-2.6-1.6 3.4-5.1.7-.3-2 4-.6 2.6-6.4-1.7.4-1.4 2.8-1.9-.9z"/>'],
  ['🐾', '#f9a8d4', '<ellipse cx="12" cy="16.5" rx="5" ry="4.5"/><ellipse cx="5" cy="10.5" rx="2.2" ry="2.8"/><ellipse cx="19" cy="10.5" rx="2.2" ry="2.8"/><ellipse cx="9" cy="5.5" rx="2.2" ry="2.9"/><ellipse cx="15" cy="5.5" rx="2.2" ry="2.9"/>'],
  ['🔮', '#c084fc', '<circle cx="12" cy="10.5" r="8"/><path d="M8.4 7.4a4.4 4.4 0 0 1 4-2.4" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".7"/><path d="M5.5 18.5h13l1.5 3.5H4z" fill="#a16207"/>'],
  ['👾', '#a78bfa', '<path d="M5 3h2.5v2.4H10v2.4h4V5.4h2.5V3H19v4.8h2.5v7.4H19V18h-2.4v3h-2.4v-3H9.8v3H7.4v-3H5v-2.8H2.5V7.8H5z"/><path d="M7.4 10.2h2.4v2.4H7.4zM14.2 10.2h2.4v2.4h-2.4z" fill="#1e1b4b"/>'],
  ['📰', '#e2e8f0', '<path d="M3 4h15v14.5a2 2 0 0 0 2 2H5a2 2 0 0 1-2-2z"/><path d="M18 8h3v10.5a1.5 1.5 0 0 1-3 0z" opacity=".7"/><rect x="5.5" y="6.5" width="10" height="4" rx=".6" fill="' + DARK + '"/><path d="M5.5 13.5h10M5.5 16.5h7" stroke="' + DARK + '" stroke-width="1.5" stroke-linecap="round"/>'],
  ['💌', '#f472b6', '<rect x="2" y="5" width="20" height="14.5" rx="2.4"/><path d="M2.8 6.2 12 13l9.2-6.8" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round" opacity=".7"/><path d="M12 18.3c-2.4-1.6-3.5-2.8-3.5-4.2a1.8 1.8 0 0 1 3.5-.7 1.8 1.8 0 0 1 3.5.7c0 1.4-1.1 2.6-3.5 4.2z" fill="#fff"/>'],
  ['⚙️', '#94a3b8', '<path d="M10.3 2h3.4l.5 2.6 1.9.8 2.2-1.5 2.4 2.4-1.5 2.2.8 1.9 2.6.5v3.4l-2.6.5-.8 1.9 1.5 2.2-2.4 2.4-2.2-1.5-1.9.8-.5 2.6h-3.4l-.5-2.6-1.9-.8-2.2 1.5-2.4-2.4 1.5-2.2-.8-1.9L2 13.7v-3.4l2.6-.5.8-1.9-1.5-2.2 2.4-2.4 2.2 1.5 1.9-.8z"/><circle cx="12" cy="12" r="3.3" fill="' + DARK + '"/>'],
  ['🧍', '#7dd3fc', '<circle cx="12" cy="4.4" r="2.8"/><path d="M8 8.4h8a1.6 1.6 0 0 1 1.6 1.6v5.4h-2.4V22h-2.4v-6.4h-1.6V22H8.8v-6.6H6.4V10A1.6 1.6 0 0 1 8 8.4z"/>'],
  ['👤', '#7dd3fc', '<circle cx="12" cy="7.6" r="4.6"/><path d="M3.5 21.5c.4-4.6 3.9-7.6 8.5-7.6s8.1 3 8.5 7.6z"/>'],
  ['🏪', '#5eead4', '<path d="M3 3h18l1.5 5.4a2.6 2.6 0 0 1-5 1 2.6 2.6 0 0 1-5 0 2.6 2.6 0 0 1-5 0 2.6 2.6 0 0 1-5-1z"/><path d="M4 11.5h16V21H4z" opacity=".8"/><rect x="9.6" y="14" width="4.8" height="7" rx=".5" fill="' + DARK + '"/>'],
  ['🏛️', '#e2e8f0', '<path d="M12 1.8 22 7.2v1.6H2V7.2z"/><path d="M4 10.4h2.6v7.8H4zM8.5 10.4h2.6v7.8H8.5zM12.9 10.4h2.6v7.8h-2.6zM17.4 10.4H20v7.8h-2.6z"/><path d="M2.5 19.6h19V22h-19z"/>'],
  ['📱', '#94a3b8', '<rect x="6" y="1.8" width="12" height="20.4" rx="2.6"/><rect x="7.8" y="4.4" width="8.4" height="13.6" rx=".8" fill="#38bdf8"/><circle cx="12" cy="20" r="1" fill="' + DARK + '"/>'],
  ['🔔', '#fbbf24', '<path d="M12 2.2a1.6 1.6 0 0 1 1.6 1.6v.6c3 .8 4.9 3.4 4.9 6.6v4.2l2 2.6v1H3.5v-1l2-2.6V11c0-3.2 1.9-5.8 4.9-6.6v-.6A1.6 1.6 0 0 1 12 2.2z"/><path d="M9.4 20.2h5.2a2.6 2.6 0 0 1-5.2 0z"/>'],
  ['💥', '#fb923c', '<path d="M12 1.5l2.1 5.5 5.2-3-1.8 5.6 5.5 1-4.6 3.4 3.9 4.2-5.8-.6-.2 5.9-4.3-4-4.3 4-.2-5.9-5.8.6 3.9-4.2L1 10.6l5.5-1-1.8-5.6 5.2 3z"/><path d="M12 7.6l1.2 2.8 2.9-.8-1.6 2.6 2.4 1.7-3 .4.1 3-2-2.2-2 2.2.1-3-3-.4 2.4-1.7-1.6-2.6 2.9.8z" fill="#fde047"/>'],
  ['☢️', '#facc15', '<circle cx="12" cy="12" r="10"/><path d="M12 12 8.6 6.1a6.8 6.8 0 0 1 6.8 0zM12 12l6.8 0a6.8 6.8 0 0 1-3.4 5.9zM12 12l-3.4 5.9A6.8 6.8 0 0 1 5.2 12z" fill="#1c1917"/><circle cx="12" cy="12" r="1.8" fill="#1c1917"/>'],
  ['🎟️', '#f472b6', '<path d="M2 7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v2.4a2.6 2.6 0 0 0 0 5.2V17a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-2.4a2.6 2.6 0 0 0 0-5.2z"/><path d="M15 5.5v13" stroke="#fff" stroke-width="1.4" stroke-dasharray="1.6 1.6" opacity=".7"/>'],
  ['📷', '#cbd5e1', '<path d="M8.4 3.5h7.2l1.5 2.6h2.6A2.3 2.3 0 0 1 22 8.4v10.3A2.3 2.3 0 0 1 19.7 21H4.3A2.3 2.3 0 0 1 2 18.7V8.4a2.3 2.3 0 0 1 2.3-2.3h2.6z"/><circle cx="12" cy="13.3" r="4.6" fill="#334155"/><circle cx="12" cy="13.3" r="2.6" fill="#38bdf8"/>'],
  ['🚩', '#f87171', '<path d="M4 2h2.2v20H4z" fill="#cbd5e1"/><path d="M6.2 3h13.3l-3 4.8 3 4.8H6.2z"/>'],
  ['🔆', '#fde047', '<circle cx="12" cy="12" r="5"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'],
  ['☀️', '#fbbf24', '<circle cx="12" cy="12" r="5"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'],
  ['🌙', '#c7d2fe', '<path d="M15.8 2.8A9.6 9.6 0 1 0 21.2 16 7.8 7.8 0 0 1 15.8 2.8z"/>'],
  ['🎉', '#f472b6', '<path d="M2.5 21.5 8 6.5l9.5 9.5z"/><path d="M13 3.5c.8 1.6.6 3-.6 4.2M17 7c1.6-.6 3-.2 4 1M15.5 2.5l.7 1.4M20.5 4l-1.4.8M19.5 12.5l1.5.4" fill="none" stroke="#fde047" stroke-width="1.6" stroke-linecap="round"/><path d="M6 12l5 5M4.8 15.4l3.4 3.4" stroke="#fde047" stroke-width="1.4"/>'],
  ['🔄', '#38bdf8', '<path d="M19.6 8.4A8.3 8.3 0 0 0 4.4 9l2.3.7a5.9 5.9 0 0 1 10.6-.5L15 10.6h6.5V4.1z"/><path d="M4.4 15.6A8.3 8.3 0 0 0 19.6 15l-2.3-.7a5.9 5.9 0 0 1-10.6.5L9 13.4H2.5v6.5z"/>'],
  ['➕', '#4ade80', '<path d="M10.5 3.5h3v7h7v3h-7v7h-3v-7h-7v-3h7z"/>'],
  ['🌱', '#4ade80', '<path d="M11.1 22v-8.4h1.8V22z" fill="#65a30d"/><path d="M12 14C12 8.6 8.6 5.6 3 5.8 3 11 6.4 14 12 14zM12.6 12.4c.2-5 3.2-8 8.4-8.2.1 5-3 8.2-8.4 8.2z"/>'],
  ['🌲', '#22c55e', '<path d="M12 1.5 18 9h-2.6l3.8 5h-2.8L20 19H4l3.6-5H4.8l3.8-5H6z"/><path d="M10.6 19h2.8v3.5h-2.8z" fill="#92400e"/>'],
  ['🐔', '#f8fafc', '<path d="M9 4.6c0-1.6 1.2-2.6 2.6-2.6 1.1 0 2 .6 2.4 1.5.5-.3 1.2-.2 1.6.3-.4.2-.7.6-.7 1.1v3.4c2.6.1 4.6-.9 6.1-3-.3 6.7-3 11-8 12.3V20h2v1.6H9.6V20h1.6v-2.4C6.7 17 4 14 4 10.4c0-1.8 1.4-3.2 3.2-3.2.7 0 1.3.2 1.8.6z"/><path d="M9 4.6 6.4 5.2 8.9 6z" fill="#f59e0b"/><circle cx="10.8" cy="4.4" r=".8" fill="#1c1917"/><path d="M11.4 1.6c.4-.9 1.6-1 2.2-.2" fill="none" stroke="#ef4444" stroke-width="1.4"/>'],
  ['🐚', '#fda4af', '<path d="M12 2.5 21 17c-2.6 3-5.6 4.5-9 4.5S5.6 20 3 17z"/><path d="M12 2.5v19M12 2.5l-4.5 18M12 2.5l4.5 18" stroke="' + DARK + '" stroke-width="1.1"/>'],
  ['🧗', '#fb923c', '<circle cx="14.5" cy="4" r="2.3"/><path d="M12 7.2l4-.4 1.8 3.8 3.4-2.2 1 1.6-4.8 3.2-2-2.4-1.4 3.4 2.4 3.2-1.2 5.6h-2.2l1-4.8-2.6-3-2 3.6-4.6.8L4.6 18l3.6-.6 2.6-5.4-1.6.2-2 2.6-1.6-1.2z"/>'],
  ['🚜', '#4ade80', '<path d="M3 13.5V9.6h4V4h7l2.2 5.6h4.3v5H3z"/><rect x="9" y="5.6" width="3.6" height="3.8" rx=".5" fill="#bae6fd"/><circle cx="7" cy="17" r="4.5" fill="#334155"/><circle cx="7" cy="17" r="1.8" fill="#94a3b8"/><circle cx="18.2" cy="18.2" r="3.2" fill="#334155"/><circle cx="18.2" cy="18.2" r="1.2" fill="#94a3b8"/>'],
  ['🚚', '#60a5fa', '<path d="M1.5 5h12.5v11H1.5zM14 8.5h4.6l3.9 4.2V16H14z"/><path d="M15.6 9.8h2.4l2.2 2.4h-4.6z" fill="#bae6fd"/><circle cx="6" cy="17.4" r="2.6" fill="#334155"/><circle cx="17.8" cy="17.4" r="2.6" fill="#334155"/>'],
  ['👷', '#fbbf24', '<path d="M4 11.5a8 8 0 0 1 16 0h1.5v2.4h-19v-2.4z"/><path d="M10.8 3.6h2.4v5.4h-2.4z" fill="#f59e0b"/><path d="M6.6 14.4h10.8a5.4 5.4 0 0 1-10.8 0z" fill="#fcd9b6"/><path d="M5 22c.5-2.6 3.4-4 7-4s6.5 1.4 7 4z" fill="#fb923c"/>'],
  ['🔱', '#fbbf24', '<path d="M10.8 22V10.2H7.4c-2.6 0-4-2-4-4.6V2.5l2.2 2.4V6c0 1 .6 1.8 1.6 1.8h3.6V4.6L9.2 3 12 .5 14.8 3l-1.6 1.6v3.2h3.6c1 0 1.6-.8 1.6-1.8V4.9l2.2-2.4v3.1c0 2.6-1.4 4.6-4 4.6h-3.4V22z"/>'],
  ['🌋', '#fb923c', '<path d="M8.4 7.5h7.2L22 21.5H2z" fill="#78716c"/><path d="M8.4 7.5h7.2l-1.4 3.4-1.2-1.4-1.4 2.2-1.2-1.6-1.2 1.4z"/><path d="M9.8 2.5c.8 1 .8 2.2 0 3.2M14.2 2.5c.8 1 .8 2.2 0 3.2M12 1.5c.8 1.2.8 2.6 0 4" fill="none" stroke="#a8a29e" stroke-width="1.3" stroke-linecap="round"/>'],
  ['🖥️', '#94a3b8', '<rect x="2" y="3" width="20" height="13.5" rx="2"/><rect x="4" y="5" width="16" height="9.5" rx=".8" fill="#38bdf8"/><path d="M9.6 16.5h4.8l.8 3.5H8.8z"/><rect x="6.5" y="19.6" width="11" height="2" rx="1"/>'],
  ['🎪', '#f87171', '<path d="M12 2 21.5 9.5v1.6H2.5V9.5z"/><path d="M4 11.1h16v10.4H4z" fill="#fef2f2"/><path d="M7.5 11.1v10.4M12 11.1v10.4M16.5 11.1v10.4" stroke="currentColor" stroke-width="2"/><path d="M12 2V.5" stroke="currentColor" stroke-width="1.4"/>'],
  ['🛣️', '#94a3b8', '<path d="M8.5 2h7l6 20h-19z"/><path d="M12 4v3M12 10v3.4M12 16.6v4" stroke="#fde047" stroke-width="1.8"/>'],
  ['🎮', '#a78bfa', '<path d="M7 6.5h10c3.1 0 5 2.6 5.3 6.4.3 4-1 6.6-3.1 6.6-1.6 0-2.4-1.4-3.6-3H8.4c-1.2 1.6-2 3-3.6 3-2.1 0-3.4-2.6-3.1-6.6C2 9.1 3.9 6.5 7 6.5z"/><path d="M6.6 10.2h1.6v1.6h1.6v1.6H8.2V15H6.6v-1.6H5v-1.6h1.6z" fill="#1e1b4b"/><circle cx="16.4" cy="11" r="1.1" fill="#1e1b4b"/><circle cx="18.2" cy="13.2" r="1.1" fill="#1e1b4b"/>'],
  ['🏁', '#e2e8f0', '<path d="M4 2h2v20H4z"/><path d="M6 3h14v10H6z"/><path d="M6 3h3.5v2.5H6zM13 3h3.5v2.5H13zM9.5 5.5H13V8H9.5zM16.5 5.5H20V8h-3.5zM6 8h3.5v2.5H6zM13 8h3.5v2.5H13zM9.5 10.5H13V13H9.5zM16.5 10.5H20V13h-3.5z" fill="#1e293b"/>'],
];
const MAP = new Map();
for (const [e, col, inner] of ICONS) {
  const svg = `<svg class="ico" viewBox="0 0 24 24" fill="currentColor" style="color:${col}" aria-hidden="true">${inner}</svg>`;
  MAP.set(e, svg); MAP.set(e.replace(/️/g, ''), svg);   /* with and without the emoji variation selector */
}
const keys = [...MAP.keys()].sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
const RE = new RegExp('(' + keys.join('|') + ')\\uFE0F?', 'gu');
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'OPTION', 'SELECT', 'CANVAS', 'svg', 'TITLE', 'KBD']);
const tpl = document.createElement('template');
function iconOf(e) { tpl.innerHTML = MAP.get(e) || MAP.get(e.replace(/️/g, '')); return tpl.content.firstChild; }
function skipNode(n) {
  for (let p = n.parentNode; p && p !== document.body; p = p.parentNode) { if (SKIP.has(p.nodeName) || p.id === 'chatLog' || (p.dataset && p.dataset.noIcons !== undefined)) return true; }
  return false;
}
function doText(t) {
  const s = t.nodeValue; if (!s || !RE.test(s)) return; RE.lastIndex = 0;
  if (!t.parentNode || skipNode(t)) return;
  const frag = document.createDocumentFragment(); let last = 0;
  for (const m of s.matchAll(RE)) { if (m.index > last) frag.append(s.slice(last, m.index)); frag.append(iconOf(m[1])); last = m.index + m[0].length; }
  if (last < s.length) frag.append(s.slice(last));
  t.parentNode.replaceChild(frag, t);
}
function walk(root) {
  if (root.nodeType === 3) return doText(root);
  if (root.nodeType !== 1 || SKIP.has(root.nodeName) || root.id === 'chatLog') return;
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), list = [];
  for (let n = tw.nextNode(); n; n = tw.nextNode()) list.push(n);
  for (const n of list) doText(n);
}
export function iconize(root = document.body) { walk(root); }
export function iconSvg(emoji) { return MAP.get(emoji) || MAP.get(emoji.replace(/️/g, '')) || ''; }
export const ICON_LIST = ICONS.map((i) => i[0]);
const obs = new MutationObserver((muts) => {
  for (const m of muts) {
    if (m.type === 'characterData') doText(m.target);
    else for (const n of m.addedNodes) walk(n);
  }
});
walk(document.body);
obs.observe(document.body, { childList: true, subtree: true, characterData: true });
window.__icons = { iconize, iconSvg, ICON_LIST };
