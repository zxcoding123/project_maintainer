// Renders src/assets/icon.svg to PNGs (window icon + installer/exe icon).
// Run with: npm run icons
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const svg = fs.readFileSync(path.join(root, 'src', 'assets', 'icon.svg'), 'utf8');

app.whenReady().then(async () => {
  const size = 512;
  const win = new BrowserWindow({
    show: false,
    width: size,
    height: size,
    transparent: true,
    frame: false,
    useContentSize: true,
    webPreferences: { offscreen: true },
  });
  const html = `<html><body style="margin:0;background:transparent">
    <img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" width="${size}" height="${size}">
  </body></html>`;
  await win.loadURL(`data:text/html;base64,${Buffer.from(html).toString('base64')}`);
  await new Promise((r) => setTimeout(r, 300));
  const image = (await win.capturePage()).resize({ width: size, height: size, quality: 'best' });

  fs.mkdirSync(path.join(root, 'build'), { recursive: true });
  fs.writeFileSync(path.join(root, 'build', 'icon.png'), image.toPNG());
  fs.writeFileSync(path.join(root, 'src', 'assets', 'icon.png'), image.resize({ width: 256, height: 256, quality: 'best' }).toPNG());
  console.log('Icons written to build/icon.png and src/assets/icon.png');
  app.quit();
});
