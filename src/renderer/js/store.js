// Single source of truth for the renderer.
// Views read `state` and subscribe to changes; all mutations go through `actions`,
// which persist the document and schedule one re-render per frame.

import { api, pathKey, normPath, baseName } from './util.js';

export const state = {
  /** @type {{categories: any[], projects: any[], settings: any}} */
  data: null,
  filter: { type: 'all', id: null },
  query: '',
  /** pathKey -> { exists, kind, stack, git } */
  info: new Map(),
};

// ---------- subscription ----------

const listeners = new Set();
let frame = 0;

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notify() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    for (const fn of listeners) fn(state);
  });
}

function commit() {
  api.saveData(state.data).catch((err) => api.showError(`Could not save: ${err.message}`));
  notify();
}

// ---------- selectors ----------

export const categoryById = (id) => state.data.categories.find((c) => c.id === id) || null;
export const projectById = (id) => state.data.projects.find((p) => p.id === id) || null;
export const infoFor = (p) => state.info.get(pathKey(p.path));
export const isMissing = (p) => infoFor(p)?.exists === false;
export const hasPath = (path, exceptId = null) =>
  state.data.projects.some((p) => p.id !== exceptId && pathKey(p.path) === pathKey(path));

export function matchesFilter(p, filter = state.filter) {
  switch (filter.type) {
    case 'favorites': return p.favorite;
    case 'recent': return !!p.lastOpened;
    case 'uncategorized': return !categoryById(p.categoryId);
    case 'category': return p.categoryId === filter.id;
    default: return true;
  }
}

function searchText(p) {
  const info = infoFor(p);
  return [p.name, p.path, p.description, categoryById(p.categoryId)?.name, ...p.tags, ...(info?.stack || []), info?.git?.branch]
    .filter(Boolean).join('\n').toLowerCase();
}

/** Projects for the current view: filtered, searched (all words must match) and sorted. */
export function visibleProjects() {
  const words = state.query.toLowerCase().split(/\s+/).filter(Boolean);
  const list = state.data.projects.filter((p) => {
    if (!matchesFilter(p)) return false;
    if (!words.length) return true;
    const text = searchText(p);
    return words.every((w) => text.includes(w.replace(/^#/, '')));
  });

  const sort = state.filter.type === 'recent' ? 'opened' : state.data.settings.sort;
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
  const catIndex = (p) => {
    const i = state.data.categories.findIndex((c) => c.id === p.categoryId);
    return i < 0 ? Infinity : i;
  };
  const compare = {
    name: byName,
    opened: (a, b) => (b.lastOpened || 0) - (a.lastOpened || 0) || byName(a, b),
    added: (a, b) => (b.createdAt || 0) - (a.createdAt || 0) || byName(a, b),
    category: (a, b) => catIndex(a) - catIndex(b) || byName(a, b),
  }[sort] || byName;
  return list.sort(compare);
}

export function counts() {
  const { projects } = state.data;
  const byCategory = new Map();
  for (const p of projects) byCategory.set(p.categoryId, (byCategory.get(p.categoryId) || 0) + 1);
  return {
    all: projects.length,
    favorites: projects.filter((p) => p.favorite).length,
    recent: projects.filter((p) => p.lastOpened).length,
    uncategorized: projects.filter((p) => !categoryById(p.categoryId)).length,
    byCategory,
  };
}

// ---------- project info (exists / stack / git) ----------

export async function refreshInfo(projects = state.data.projects) {
  if (!projects.length) return;
  const infos = await api.inspect(projects.map((p) => p.path));
  projects.forEach((p, i) => state.info.set(pathKey(p.path), infos[i]));
  notify();
}

// ---------- actions ----------

function newProject(fields) {
  const path = normPath(fields.path);
  return {
    id: crypto.randomUUID(),
    name: fields.name?.trim() || baseName(path),
    path,
    categoryId: fields.categoryId ?? null,
    tags: fields.tags || [],
    description: fields.description || '',
    favorite: !!fields.favorite,
    createdAt: Date.now(),
    lastOpened: null,
    openCount: 0,
  };
}

export const actions = {
  load(doc) {
    state.data = doc;
    notify();
  },

  replaceData(doc) {
    state.data = doc;
    state.info.clear();
    if (state.filter.type === 'category' && !categoryById(state.filter.id)) state.filter = { type: 'all', id: null };
    commit();
    refreshInfo();
  },

  setFilter(type, id = null) {
    state.filter = { type, id };
    notify();
  },

  setQuery(query) {
    state.query = query;
    notify();
  },

  setSetting(key, value) {
    state.data.settings[key] = value;
    commit();
  },

  updateSettings(patch) {
    Object.assign(state.data.settings, patch);
    commit();
  },

  /** Add projects; skips paths already in the list. Returns the added projects. */
  addProjects(list) {
    const added = [];
    for (const fields of list) {
      if (!normPath(fields.path) || hasPath(fields.path) || added.some((p) => pathKey(p.path) === pathKey(fields.path))) continue;
      added.push(newProject(fields));
    }
    if (!added.length) return added;
    state.data.projects.push(...added);
    commit();
    refreshInfo(added);
    return added;
  },

  updateProject(id, patch) {
    const p = projectById(id);
    if (!p) return;
    const pathChanged = patch.path && pathKey(patch.path) !== pathKey(p.path);
    Object.assign(p, patch, patch.path ? { path: normPath(patch.path) } : {});
    commit();
    if (pathChanged) refreshInfo([p]);
  },

  /** Remove a project; returns a function that restores it (for Undo). */
  removeProject(id) {
    const index = state.data.projects.findIndex((p) => p.id === id);
    if (index < 0) return () => {};
    const [removed] = state.data.projects.splice(index, 1);
    commit();
    return () => {
      if (projectById(removed.id)) return;
      if (removed.categoryId && !categoryById(removed.categoryId)) removed.categoryId = null;
      state.data.projects.splice(Math.min(index, state.data.projects.length), 0, removed);
      commit();
    };
  },

  markOpened(id) {
    const p = projectById(id);
    if (!p) return;
    p.lastOpened = Date.now();
    p.openCount = (p.openCount || 0) + 1;
    commit();
  },

  addCategory({ name, color }) {
    const c = { id: crypto.randomUUID(), name: name.trim(), color };
    state.data.categories.push(c);
    commit();
    return c;
  },

  updateCategory(id, patch) {
    const c = categoryById(id);
    if (!c) return;
    Object.assign(c, patch);
    commit();
  },

  /** Delete a category (its projects become uncategorized); returns an Undo function. */
  deleteCategory(id) {
    const index = state.data.categories.findIndex((c) => c.id === id);
    if (index < 0) return () => {};
    const [removed] = state.data.categories.splice(index, 1);
    const members = state.data.projects.filter((p) => p.categoryId === id);
    for (const p of members) p.categoryId = null;
    if (state.filter.type === 'category' && state.filter.id === id) state.filter = { type: 'all', id: null };
    commit();
    return () => {
      if (categoryById(removed.id)) return;
      state.data.categories.splice(Math.min(index, state.data.categories.length), 0, removed);
      for (const p of members) if (projectById(p.id) && !p.categoryId) p.categoryId = removed.id;
      commit();
    };
  },

  /** Move category `id` so it sits at `toIndex`. */
  moveCategory(id, toIndex) {
    const arr = state.data.categories;
    const from = arr.findIndex((c) => c.id === id);
    if (from < 0) return;
    const [c] = arr.splice(from, 1);
    arr.splice(Math.max(0, Math.min(toIndex, arr.length)), 0, c);
    commit();
  },
};
