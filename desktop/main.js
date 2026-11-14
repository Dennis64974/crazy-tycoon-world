// Crazy Tycoon World desktop client: a window onto the live game server. Game updates arrive by themselves
// (the server pushes new client files), so this exe never needs updating for game changes.
// Override the server with:  CrazyTycoonWorld.exe --server=http://localhost:3001
const { app, BrowserWindow, shell, Menu } = require('electron');

const arg = process.argv.find((a) => a.startsWith('--server='));
const SERVER = (arg ? arg.slice(9) : process.env.CT_SERVER) || 'https://crazy-tycoon.duckdns.org';
const ORIGIN = new URL(SERVER).origin;

app.commandLine.appendSwitch('ignore-gpu-blocklist');          // use the real GPU for three.js even on older drivers
app.commandLine.appendSwitch('enable-gpu-rasterization');

function createWindow() {
  const win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 960, minHeight: 600, backgroundColor: '#0b1220', title: 'Crazy Tycoon World',
    autoHideMenuBar: true, show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  // links that leave the game open in the normal browser
  win.webContents.setWindowOpenHandler(({ url }) => { if (!url.startsWith(ORIGIN)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(ORIGIN)) { e.preventDefault(); shell.openExternal(url); } });
  // F11 full screen, Ctrl+R reload, Ctrl+Shift+I dev tools (handy for bug reports), Ctrl +/- zoom
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    else if (input.control && input.key.toLowerCase() === 'r') { win.webContents.reload(); e.preventDefault(); }
    else if (input.control && input.shift && input.key.toLowerCase() === 'i') { win.webContents.toggleDevTools(); e.preventDefault(); }
    else if (input.control && (input.key === '=' || input.key === '+')) { win.webContents.setZoomLevel(win.webContents.getZoomLevel() + 0.5); e.preventDefault(); }
    else if (input.control && input.key === '-') { win.webContents.setZoomLevel(win.webContents.getZoomLevel() - 0.5); e.preventDefault(); }
    else if (input.control && input.key === '0') { win.webContents.setZoomLevel(0); e.preventDefault(); }
  });
  // no connection: show a friendly page with a retry button instead of a blank window
  win.webContents.on('did-fail-load', (e, code, desc, url, isMain) => {
    if (!isMain || code === -3) return;
    const html = `<body style="background:#0b1220;color:#e2e8f0;font-family:sans-serif;display:grid;place-items:center;height:100vh;margin:0">
      <div style="text-align:center"><h1>🏙️ Crazy Tycoon World</h1><p>Can't reach the game server (${desc}).</p>
      <button style="font-size:18px;padding:10px 24px;border-radius:10px;border:0;background:#22c55e;color:#04120a;cursor:pointer" onclick="location.href='${SERVER}'">Try again</button></div></body>`;
    win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  });
  win.loadURL(SERVER);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
}
