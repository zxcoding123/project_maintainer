// User-level operations shared by cards, menus, the palette and shortcuts.

import { api, plural } from './util.js';
import { state, actions, infoFor, refreshInfo, categoryById } from './store.js';
import { toast } from './toast.js';

function report(res, p) {
  if (res?.ok) return true;
  // The request may have come from the tray while the window is hidden:
  // bring it up so the "Locate…" prompt or error is actually seen.
  api.showWindow();
  if (res?.missing && p) {
    refreshInfo([p]);
    toast(`Can't find “${p.name}”. Was it moved?`, { tone: 'warn', action: { label: 'Locate…', run: () => locateProject(p) } });
  } else if (res?.error) {
    api.showError(res.error);
  }
  return false;
}

export async function openProject(p, { newWindow = false } = {}) {
  const res = await api.openProject(p.path, newWindow);
  if (!report(res, p)) return;
  actions.markOpened(p.id);
  toast(`Opening ${p.name} in VS Code…`);
}

export async function revealProject(p) {
  report(await api.revealProject(p.path), p);
}

export async function openTerminal(p) {
  report(await api.openTerminal(p.path), p);
}

export async function copyPath(p) {
  await navigator.clipboard.writeText(p.path);
  toast('Path copied to clipboard');
}

export async function openRepository(p) {
  const url = infoFor(p)?.git?.webUrl;
  if (url) report(await api.openUrl(url));
}

export function toggleFavorite(p) {
  actions.updateProject(p.id, { favorite: !p.favorite });
}

export function setCategory(p, categoryId) {
  actions.updateProject(p.id, { categoryId });
  const c = categoryById(categoryId);
  toast(c ? `Moved “${p.name}” to ${c.name}` : `“${p.name}” is now uncategorized`);
}

export function removeProject(p) {
  const undo = actions.removeProject(p.id);
  toast(`Removed “${p.name}”`, { action: { label: 'Undo', run: undo } });
}

export async function locateProject(p) {
  const parent = p.path.replace(/[\\/][^\\/]*$/, '');
  const [path] = await api.pickFolders({ defaultPath: parent });
  if (!path) return;
  actions.updateProject(p.id, { path });
  toast(`Updated location of “${p.name}”`);
}

export function deleteCategory(c) {
  const n = state.data.projects.filter((p) => p.categoryId === c.id).length;
  const undo = actions.deleteCategory(c.id);
  toast(`Deleted “${c.name}”${n ? ` · ${plural(n, 'project')} uncategorized` : ''}`, { action: { label: 'Undo', run: undo } });
}

export async function openCategory(c) {
  const list = state.data.projects.filter((p) => p.categoryId === c.id);
  if (!list.length) return;
  if (list.length > 4) {
    const ok = await api.confirm({
      message: `Open ${plural(list.length, 'project')} in VS Code?`,
      detail: 'Each project opens in its own window.',
      okLabel: 'Open all',
      type: 'question',
    });
    if (!ok) return;
  }
  let opened = 0;
  for (const p of list) {
    const res = await api.openProject(p.path, true);
    if (res.ok) { actions.markOpened(p.id); opened++; }
  }
  toast(`Opened ${plural(opened, 'project')} from ${c.name}`);
}
