// System tray icon: keeps the app reachable while its window is hidden.

const { Tray, Menu, nativeImage, app } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const ICON = path.join(__dirname, '..', 'assets', 'icon.png');
const RECENT_LIMIT = 10;

function trayImage() {
  const source = nativeImage.createFromPath(ICON);
  const image = nativeImage.createEmpty();
  // Provide 1x and 2x so the icon stays crisp on high-DPI displays.
  for (const [scaleFactor, size] of [[1, 16], [1.5, 24], [2, 32]]) {
    image.addRepresentation({ scaleFactor, width: size, height: size, buffer: source.resize({ width: size, height: size, quality: 'best' }).toPNG() });
  }
  return image;
}

class AppTray {
  /**
   * @param {{ store, showWindow: () => void, toggleWindow: () => void, sendCommand: (cmd) => void, quit: () => void }} deps
   */
  constructor(deps) {
    this.deps = deps;
    this.tray = new Tray(trayImage());
    this.tray.setToolTip('Project Maintainer');
    this.tray.on('click', () => deps.toggleWindow());
    this.menuKey = null;
    this.update(deps.store.get());
    deps.store.on('change', (doc) => this.update(doc));
  }

  update(doc) {
    const recent = doc.projects
      .filter((p) => p.lastOpened)
      .sort((a, b) => b.lastOpened - a.lastOpened)
      .slice(0, RECENT_LIMIT);
    const favorites = doc.projects
      .filter((p) => p.favorite)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

    // Rebuild only when something visible in the menu changed.
    const key = JSON.stringify([recent.map((p) => [p.id, p.name]), favorites.map((p) => [p.id, p.name])]);
    if (key === this.menuKey) return;
    this.menuKey = key;

    const { showWindow, sendCommand, quit } = this.deps;
    const item = (p) => ({ label: p.name.replace(/&/g, '&&'), click: () => sendCommand({ type: 'open', id: p.id }) });
    const empty = (label) => [{ label, enabled: false }];

    this.tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Open Project Maintainer', click: showWindow },
      { label: 'Quick switcher…', click: () => { showWindow(); sendCommand({ type: 'palette' }); } },
      { label: 'New project…', click: () => { showWindow(); sendCommand({ type: 'add' }); } },
      { type: 'separator' },
      { label: 'Recent projects', submenu: recent.length ? recent.map(item) : empty('Nothing opened yet') },
      { label: 'Favorites', submenu: favorites.length ? favorites.map(item) : empty('No favorites yet') },
      { type: 'separator' },
      { label: 'Quit Project Maintainer', click: quit },
    ]));
  }

  /** Tell the user (once per install) that the app is still running in the tray. */
  notifyHiddenOnce() {
    const marker = path.join(app.getPath('userData'), '.tray-hint-shown');
    if (fs.existsSync(marker) || process.platform !== 'win32') return;
    try { fs.writeFileSync(marker, ''); } catch {}
    this.tray.displayBalloon({
      iconType: 'info',
      title: 'Project Maintainer is still running',
      content: 'Click the tray icon to open it again, or right-click for recent projects. You can change this in Settings.',
    });
  }

  destroy() {
    this.tray?.destroy();
    this.tray = null;
  }
}

module.exports = { AppTray };
