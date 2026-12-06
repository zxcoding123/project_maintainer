// Native (OS) context menus. Each menu item carries an action key; the main
// process sends the chosen key back and we run the stored handler.

import { api, plural } from './util.js';
import { state, actions, categoryById, infoFor, isMissing } from './store.js';
import * as cmd from './commands.js';
import { editProject, addProject } from './dialogs/project.js';
import { editCategory } from './dialogs/category.js';

let handlers = new Map();

api.onMenuAction((key) => {
  const run = handlers.get(key);
  handlers = new Map();
  run?.();
});

function popup(items) {
  handlers = new Map();
  let n = 0;
  const convert = (list) => list.map((item) => {
    if (item.type === 'separator') return item;
    const out = { label: item.label, enabled: item.enabled, checked: item.checked, accelerator: item.accelerator };
    if (item.submenu) out.submenu = convert(item.submenu);
    else {
      const key = `a${n++}`;
      handlers.set(key, item.run);
      out.action = key;
    }
    return out;
  });
  api.popupMenu(convert(items.filter(Boolean)));
}

const sep = { type: 'separator' };

export function projectMenu(p) {
  const missing = isMissing(p);
  const webUrl = infoFor(p)?.git?.webUrl;
  popup([
    { label: 'Open in VS Code', accelerator: 'Enter', run: () => cmd.openProject(p), enabled: !missing },
    { label: 'Open in new window', accelerator: 'Ctrl+Enter', run: () => cmd.openProject(p, { newWindow: true }), enabled: !missing },
    sep,
    { label: 'Show in File Explorer', run: () => cmd.revealProject(p), enabled: !missing },
    { label: 'Open terminal here', run: () => cmd.openTerminal(p), enabled: !missing },
    webUrl ? { label: 'Open repository in browser', run: () => cmd.openRepository(p) } : null,
    { label: 'Copy path', run: () => cmd.copyPath(p) },
    missing ? { label: 'Locate folder…', run: () => cmd.locateProject(p) } : null,
    sep,
    { label: p.favorite ? 'Unpin from favorites' : 'Pin to favorites', run: () => cmd.toggleFavorite(p) },
    {
      label: 'Move to category',
      submenu: [
        { label: 'Uncategorized', checked: !categoryById(p.categoryId), run: () => cmd.setCategory(p, null) },
        ...(state.data.categories.length ? [sep] : []),
        ...state.data.categories.map((c) => ({ label: c.name, checked: p.categoryId === c.id, run: () => cmd.setCategory(p, c.id) })),
        sep,
        { label: 'New category…', run: async () => { const c = await editCategory(null); if (c) cmd.setCategory(p, c.id); } },
      ],
    },
    { label: 'Edit…', accelerator: 'F2', run: () => editProject(p) },
    sep,
    { label: 'Remove from list', accelerator: 'Delete', run: () => cmd.removeProject(p) },
  ]);
}

export function categoryMenu(c) {
  const cats = state.data.categories;
  const idx = cats.indexOf(c);
  const n = state.data.projects.filter((p) => p.categoryId === c.id).length;
  popup([
    { label: 'New project in this category…', run: () => addProject({ categoryId: c.id }) },
    { label: n ? `Open all ${plural(n, 'project')}` : 'Open all projects', enabled: n > 0, run: () => cmd.openCategory(c) },
    sep,
    { label: 'Rename or recolor…', run: () => editCategory(c) },
    { label: 'Move up', enabled: idx > 0, run: () => moveCategoryBy(c, -1) },
    { label: 'Move down', enabled: idx < cats.length - 1, run: () => moveCategoryBy(c, 1) },
    sep,
    { label: 'Delete category', run: () => cmd.deleteCategory(c) },
  ]);
}

function moveCategoryBy(c, delta) {
  actions.moveCategory(c.id, state.data.categories.indexOf(c) + delta);
}
