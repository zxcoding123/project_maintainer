const { app, BrowserWindow, nativeTheme, globalShortcut, shell } = require('electron');
const path = require('node:path');
const { Store } = require('./store');
const { registerIpc } = require('./ipc');
const { AppTray } = require('./tray');

const ASSETS = path.join(__dirname, '..', 'assets');
const OPEN_ARG = '--open-project=';

const TITLEBAR = {
  dark: { color: '#0f1115', symbolColor: '#c9ced8' },
  light: { color: '#eef0f4', symbolColor: '#2a2f3a' },
};

let mainWindow = null;
let store = null;
let pendingCommand = null;
let currentShortcut = '';
let tray = null;
let isQuitting = false;

function quitApp() {
  isQuitting = true;
  app.quit();
}

// ---------- Launch arguments (taskbar jump list) ----------

function commandFromArgv(argv) {
  const arg = argv.find((a) => a.startsWith(OPEN_ARG));
  return arg ? { type: 'open', id: arg.slice(OPEN_ARG.length) } : null;
}

function sendCommand(cmd) {
  if (mainWindow && !mainWindow.webContents.isLoading()) mainWindow.webContents.send('app:command', cmd);
  else pendingCommand = cmd;
}

// ---------- Window ----------

function titleBarColors() {
  return nativeTheme.shouldUseDarkColors ? TITLEBAR.dark : TITLEBAR.light;
}

function createWindow({ show = true } = {}) {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 820,
    minHeight: 540,
    show: false,
    title: 'Project Maintainer',
    icon: path.join(ASSETS, 'icon.png'),
    backgroundColor: titleBarColors().color,
    titleBarStyle: 'hidden',
    titleBarOverlay: { ...titleBarColors(), height: 44 },
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  mainWindow.once('ready-to-show', () => { if (show) mainWindow.show(); });

  // Never navigate away from the app or spawn extra Electron windows.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (e) => e.preventDefault());

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.control && !input.shift && input.key.toLowerCase() === 'q') {
      event.preventDefault();
      quitApp();
      return;
    }
    if (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) {
      mainWindow.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  // Closing the window hides it to the tray (unless turned off in Settings).
  mainWindow.on('close', (e) => {
    if (isQuitting || !tray || !store.get().settings.closeToTray) return;
    e.preventDefault();
    mainWindow.hide();
    tray.notifyHiddenOnce();
  });

  // Never block Windows sign-out / shutdown by hiding instead of closing.
  mainWindow.on('query-session-end', () => { isQuitting = true; });
  mainWindow.on('session-end', () => { isQuitting = true; store.flush(); });

  mainWindow.on('closed', () => { mainWindow = null; });
}

function showWindow() {
  if (!mainWindow) return createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function toggleWindow() {
  if (mainWindow?.isVisible() && mainWindow.isFocused()) mainWindow.hide();
  else showWindow();
}

// ---------- Theme ----------

function applyTheme(theme) {
  nativeTheme.themeSource = ['light', 'dark'].includes(theme) ? theme : 'system';
  return nativeTheme.shouldUseDarkColors;
}

nativeTheme.on('updated', () => {
  if (!mainWindow) return;
  const colors = titleBarColors();
  mainWindow.setTitleBarOverlay?.({ ...colors, height: 44 });
  mainWindow.setBackgroundColor(colors.color);
});

// ---------- Global shortcut ----------

function setGlobalShortcut(accel) {
  if (currentShortcut) globalShortcut.unregister(currentShortcut);
  currentShortcut = '';
  if (!accel) return { ok: true };
  try {
    const ok = globalShortcut.register(accel, () => {
      showWindow();
      sendCommand({ type: 'palette' });
    });
    if (!ok) return { ok: false, error: `“${accel}” is already used by another app.` };
    currentShortcut = accel;
    return { ok: true };
  } catch {
    return { ok: false, error: `“${accel}” is not a valid shortcut.` };
  }
}

// ---------- Taskbar jump list (Windows) ----------

let jumpListKey = '';
function updateJumpList(doc) {
  if (process.platform !== 'win32') return;
  const recent = doc.projects
    .filter((p) => p.lastOpened)
    .sort((a, b) => b.lastOpened - a.lastOpened)
    .slice(0, 8);
  const key = recent.map((p) => `${p.id}:${p.name}`).join('|');
  if (key === jumpListKey) return;
  jumpListKey = key;

  // In development the exe is electron.exe and needs the app path as first argument.
  const prefix = process.defaultApp ? `"${app.getAppPath()}" ` : '';
  try {
    app.setJumpList(recent.length ? [{
      type: 'custom',
      name: 'Recent projects',
      items: recent.map((p) => ({
        type: 'task',
        title: p.name,
        description: `Open ${p.path} in VS Code`,
        program: process.execPath,
        args: `${prefix}${OPEN_ARG}${p.id}`,
        iconPath: process.execPath,
        iconIndex: 0,
      })),
    }] : null);
  } catch {}
}

// ---------- Lifecycle ----------

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  pendingCommand = commandFromArgv(process.argv);

  app.on('second-instance', (_e, argv) => {
    const cmd = commandFromArgv(argv);
    if (cmd) sendCommand(cmd); // jump list: just open the project, don't steal focus
    else showWindow();
  });

  app.whenReady().then(() => {
    store = new Store();
    const doc = store.load();
    applyTheme(doc.settings.theme);
    store.on('change', updateJumpList);
    updateJumpList(doc);

    registerIpc({
      store,
      getWindow: () => mainWindow,
      showWindow,
      applyTheme,
      setGlobalShortcut,
      consumeLaunchCommand: () => { const c = pendingCommand; pendingCommand = null; return c; },
    });

    if (doc.settings.globalShortcut) setGlobalShortcut(doc.settings.globalShortcut);

    tray = new AppTray({ store, showWindow, toggleWindow, sendCommand, quit: quitApp });

    // Started by "launch at login": stay in the tray.
    const startHidden = process.argv.includes('--hidden');
    createWindow({ show: !startHidden });

    app.on('activate', () => { if (!mainWindow) createWindow(); });
  });

  app.on('before-quit', () => {
    isQuitting = true; // let the window close for real (tray Quit, OS shutdown, updates)
    store?.flush();
  });
  app.on('quit', () => tray?.destroy());
  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.on('window-all-closed', () => {
    store?.flush();
    if (process.platform !== 'darwin') app.quit();
  });
}
