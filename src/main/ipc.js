// All renderer <-> main communication. Every channel is listed here so the
// surface the renderer can reach is easy to audit.

const { ipcMain, dialog, Menu, BrowserWindow, app, shell, globalShortcut } = require('electron');
const path = require('node:path');
const launcher = require('./launcher');
const inspector = require('./inspector');

function registerIpc({ store, getWindow, showWindow, applyTheme, setGlobalShortcut, consumeLaunchCommand }) {
  const win = () => getWindow();
  const handle = (channel, fn) => ipcMain.handle(channel, (_e, ...args) => fn(...args));

  // ----- data -----
  handle('data:load', () => store.get());
  handle('data:save', (doc) => { store.save(doc); return true; });
  handle('data:location', () => store.file);
  handle('data:openFolder', () => shell.openPath(path.dirname(store.file)));

  handle('data:export', async () => {
    const stamp = new Date().toISOString().slice(0, 10);
    const res = await dialog.showSaveDialog(win(), {
      title: 'Export projects',
      defaultPath: path.join(app.getPath('documents'), `project-maintainer-${stamp}.json`),
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false };
    store.flush();
    store.exportTo(res.filePath);
    return { ok: true, path: res.filePath };
  });

  handle('data:readBackup', async () => {
    const res = await dialog.showOpenDialog(win(), {
      title: 'Restore from backup',
      defaultPath: store.backupDir,
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (res.canceled) return { ok: false };
    try {
      return { ok: true, doc: store.readBackup(res.filePaths[0]) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  // ----- native dialogs -----
  handle('dialog:pickFolders', async ({ multiple = false, defaultPath } = {}) => {
    const res = await dialog.showOpenDialog(win(), {
      title: multiple ? 'Select project folders' : 'Select a folder',
      defaultPath,
      properties: ['openDirectory', ...(multiple ? ['multiSelections'] : [])],
    });
    return res.canceled ? [] : res.filePaths;
  });

  handle('dialog:pickWorkspace', async () => {
    const res = await dialog.showOpenDialog(win(), {
      title: 'Select a VS Code workspace file',
      properties: ['openFile'],
      filters: [{ name: 'VS Code Workspace', extensions: ['code-workspace'] }],
    });
    return res.canceled ? null : res.filePaths[0];
  });

  handle('dialog:pickExecutable', async () => {
    const res = await dialog.showOpenDialog(win(), {
      title: 'Locate VS Code',
      properties: ['openFile'],
      filters: process.platform === 'win32' ? [{ name: 'Executable', extensions: ['exe'] }] : [],
    });
    return res.canceled ? null : res.filePaths[0];
  });

  handle('dialog:confirm', async ({ message, detail, okLabel = 'OK', type = 'warning' }) => {
    const res = await dialog.showMessageBox(win(), {
      type, message, detail, noLink: true,
      buttons: [okLabel, 'Cancel'], defaultId: 1, cancelId: 1,
    });
    return res.response === 0;
  });

  handle('dialog:error', (message) => dialog.showMessageBox(win(), { type: 'error', message, buttons: ['OK'] }));

  // ----- filesystem / inspection -----
  handle('fs:inspect', (paths) => inspector.inspectMany(Array.isArray(paths) ? paths : []));
  handle('fs:scanFolder', (root) => inspector.scanFolder(root));
  handle('fs:classify', (paths) => inspector.classify(Array.isArray(paths) ? paths : []));

  // ----- launching -----
  handle('code:detect', (customPath) => launcher.findCodeExecutable(customPath));
  handle('project:open', (target, newWindow) => {
    const { reuseWindow, codePath } = store.get().settings;
    return launcher.openInVSCode(target, { newWindow, reuseWindow, codePath });
  });
  handle('project:reveal', (target) => launcher.reveal(target));
  handle('project:terminal', (target) => launcher.openTerminal(target));
  handle('shell:openUrl', (url) => launcher.openUrl(url));

  // ----- app -----
  handle('app:showWindow', () => { showWindow(); });
  handle('app:setTheme', (theme) => applyTheme(theme));
  handle('app:setShortcut', (accel) => setGlobalShortcut(accel));
  handle('app:shortcutRegistered', (accel) => !!accel && globalShortcut.isRegistered(accel));
  handle('app:getLoginItem', () => app.getLoginItemSettings().openAtLogin);
  handle('app:setLoginItem', (enabled) => {
    app.setLoginItemSettings({ openAtLogin: !!enabled, args: ['--hidden'] });
    return app.getLoginItemSettings().openAtLogin;
  });
  handle('app:consumeLaunchCommand', () => consumeLaunchCommand());
  handle('app:version', () => app.getVersion());

  // ----- native menus -----
  // The renderer passes a template of {label, action, ...}; the chosen action
  // comes back as a 'menu:action' event.
  ipcMain.handle('menu:popup', (event, template) => {
    const build = (items) => items.map((item) => {
      if (item.type === 'separator') return { type: 'separator' };
      const out = {
        label: item.label,
        enabled: item.enabled !== false,
        accelerator: item.accelerator,
        registerAccelerator: false,
      };
      if (item.checked !== undefined) { out.type = 'checkbox'; out.checked = item.checked; }
      if (item.submenu) out.submenu = build(item.submenu);
      else out.click = () => event.sender.send('menu:action', item.action);
      return out;
    });
    Menu.buildFromTemplate(build(template)).popup({ window: BrowserWindow.fromWebContents(event.sender) });
  });
}

module.exports = { registerIpc };
