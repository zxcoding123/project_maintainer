const { contextBridge, ipcRenderer, webUtils } = require('electron');

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('api', {
  platform: process.platform,

  // data
  loadData: () => invoke('data:load'),
  saveData: (doc) => invoke('data:save', doc),
  dataLocation: () => invoke('data:location'),
  openDataFolder: () => invoke('data:openFolder'),
  exportData: () => invoke('data:export'),
  readBackup: () => invoke('data:readBackup'),

  // native dialogs
  pickFolders: (opts) => invoke('dialog:pickFolders', opts),
  pickWorkspace: () => invoke('dialog:pickWorkspace'),
  pickExecutable: () => invoke('dialog:pickExecutable'),
  confirm: (opts) => invoke('dialog:confirm', opts),
  showError: (message) => invoke('dialog:error', message),

  // filesystem
  inspect: (paths) => invoke('fs:inspect', paths),
  scanFolder: (root) => invoke('fs:scanFolder', root),
  classify: (paths) => invoke('fs:classify', paths),
  pathForFile: (file) => webUtils.getPathForFile(file),

  // launching
  detectCode: (customPath) => invoke('code:detect', customPath),
  openProject: (path, newWindow = false) => invoke('project:open', path, newWindow),
  revealProject: (path) => invoke('project:reveal', path),
  openTerminal: (path) => invoke('project:terminal', path),
  openUrl: (url) => invoke('shell:openUrl', url),

  // app
  showWindow: () => invoke('app:showWindow'),
  setTheme: (theme) => invoke('app:setTheme', theme),
  setShortcut: (accel) => invoke('app:setShortcut', accel),
  getLoginItem: () => invoke('app:getLoginItem'),
  setLoginItem: (enabled) => invoke('app:setLoginItem', enabled),
  consumeLaunchCommand: () => invoke('app:consumeLaunchCommand'),
  version: () => invoke('app:version'),
  onCommand: (cb) => ipcRenderer.on('app:command', (_e, cmd) => cb(cmd)),

  // native menus
  popupMenu: (template) => invoke('menu:popup', template),
  onMenuAction: (cb) => ipcRenderer.on('menu:action', (_e, action) => cb(action)),
});
