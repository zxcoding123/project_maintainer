# Project Maintainer

A desktop app for keeping track of your projects, grouping them into categories, and opening them in Visual Studio Code with one click.

## Run

```sh
npm install
npm start          # run from source
npm run dist       # build dist/Project Maintainer Setup <version>.exe (installer) + a portable .exe
npm run icons      # re-render the PNG icons after editing src/assets/icon.svg
```

## Features

**Organize**
- Add folders or `.code-workspace` files, with a name, category, tags, notes and a favorite pin.
- Color-coded categories. Drag a card onto a category to move it, and drag categories to reorder them. Right-click a category (or use its ⋯) to rename it, recolor it, open all its projects, or delete it.
- Smart views: All, Favorites, Recently opened, Uncategorized.
- Grid or list layout. Sort by name, last opened, date added or category.
- Filter the current view by name, path, tag, notes, tech stack or git branch.

**Open fast**
- **System tray**: closing the window keeps the app running in the tray. Click the tray icon to show or hide the window. Right-click it for the quick switcher, new project, and your recent and favorite projects. Use **Quit** in that menu (or Ctrl+Q) to exit; turn this off in Settings.
- **Ctrl+K**: a quick switcher that fuzzy-searches every project. Enter opens it in VS Code, Ctrl+Enter opens a new window, Shift+Enter shows it in Explorer. It also runs commands ("New project", "Show category: …").
- An optional **global shortcut** (Settings) opens the switcher from anywhere in Windows.
- The **taskbar jump list** (right-click the app icon) lists your 8 most recent projects.
- The ⋯ menu or a right-click on a card gives: new window, Explorer, terminal, open the git repository in the browser, copy the path, move, edit, remove.

**Know your projects**
- Detects the tech stack (Node, TypeScript, React, Next.js, Python, Rust, Go, .NET, …) and the current git branch.
- Flags projects whose folder has moved and offers **Locate…** to fix the path.
- **Import** scans a folder and pre-selects the sub-folders that look like projects.
- Drag folders from File Explorer onto the window to add them.

**Safe**
- Removing a project or category can be undone from the notification.
- Daily automatic backups (last 14 days), plus Export and Restore in Settings.
- Removing a project never touches files on disk.

## Keyboard

| Keys | Action |
| --- | --- |
| Ctrl+K / Ctrl+P | Quick switcher |
| Ctrl+N | New project |
| Ctrl+Shift+N | New category |
| Ctrl+I | Import folder |
| Ctrl+F or / | Filter |
| Ctrl+, | Settings |
| Arrow keys | Move between projects |
| Enter / Ctrl+Enter | Open / open in new window |
| F2 | Edit project |
| S | Pin / unpin favorite |
| Delete | Remove (undoable) |
| Ctrl+Q | Quit (closing the window only hides it to the tray) |

## Architecture

```
src/
  main/              Electron main process
    index.js         app lifecycle, window, theme, global shortcut, jump list
    tray.js          system tray icon and its menu
    ipc.js           every renderer ↔ main channel in one place
    store.js         validated JSON storage, debounced atomic writes, daily backups
    launcher.js      VS Code / terminal / Explorer / browser launching
    inspector.js     tech-stack + git detection (filesystem reads only, no child processes)
  preload.js         the `window.api` bridge (context-isolated, sandboxed)
  renderer/
    index.html       markup, dialogs and the SVG icon sprite
    css/             base (tokens, controls), layout, components
    js/
      main.js        boot + wiring + shortcuts + drag & drop
      store.js       state, selectors and actions (single source of truth)
      commands.js    user-level operations shared by cards, menus and the palette
      palette.js     Ctrl+K quick switcher
      menus.js       native context menus
      views/         sidebar and project grid/list
      dialogs/       project, category, import and settings dialogs
```

Data lives in `%APPDATA%\Project Maintainer\projects.json`, with backups in the `backups` folder next to it. The exact path is shown in Settings.
