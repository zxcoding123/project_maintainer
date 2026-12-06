import { $, $$ } from './dom.js';
import { api } from './util.js';
import { state, actions, subscribe, refreshInfo, projectById } from './store.js';
import { toast } from './toast.js';
import * as cmd from './commands.js';
import { renderSidebar, wireSidebar } from './views/sidebar.js';
import { renderProjects, wireProjectView } from './views/projects.js';
import { wirePalette, openPalette } from './palette.js';
import { wireProjectDialog, addProject, addPaths } from './dialogs/project.js';
import { wireImportDialog, importFolder } from './dialogs/import.js';
import { wireSettingsDialog, openSettings } from './dialogs/settings.js';
import { editCategory } from './dialogs/category.js';

// ---------- toolbar ----------

function wireToolbar() {
  $('#sidebar-add-btn').addEventListener('click', () => addProject());
  $('#add-category-btn').addEventListener('click', () => editCategory(null));
  $('#settings-btn').addEventListener('click', openSettings);
  $('#import-btn').addEventListener('click', importFolder);

  const filter = $('#filter');
  filter.addEventListener('input', () => actions.setQuery(filter.value));
  filter.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && filter.value) { e.preventDefault(); filter.value = ''; actions.setQuery(''); }
    if (e.key === 'ArrowDown' || e.key === 'Enter') {
      const first = $('#project-view .card');
      if (!first) return;
      e.preventDefault();
      if (e.key === 'Enter') cmd.openProject(projectById(first.dataset.id));
      else first.focus();
    }
  });

  const sort = $('#sort');
  sort.addEventListener('change', () => actions.setSetting('sort', sort.value));

  $$('input[name="view"]').forEach((r) => r.addEventListener('change', () => actions.setSetting('view', r.value)));
}

function syncToolbar() {
  const { sort, view } = state.data.settings;
  $('#sort').value = sort;
  $$('input[name="view"]').forEach((r) => { r.checked = r.value === view; });
}

// ---------- keyboard shortcuts ----------

function wireShortcuts() {
  document.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    if (e.ctrlKey && (key === 'k' || key === 'p')) { e.preventDefault(); openPalette(); return; }
    if ($('dialog[open]')) return;
    if (e.ctrlKey && !e.shiftKey && key === 'n') { e.preventDefault(); addProject(); }
    else if (e.ctrlKey && e.shiftKey && key === 'n') { e.preventDefault(); editCategory(null); }
    else if (e.ctrlKey && key === 'f') { e.preventDefault(); $('#filter').focus(); $('#filter').select(); }
    else if (e.ctrlKey && key === ',') { e.preventDefault(); openSettings(); }
    else if (e.ctrlKey && key === 'i') { e.preventDefault(); importFolder(); }
    else if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) {
      e.preventDefault();
      $('#filter').focus();
    }
  });
}

// ---------- drag folders in from Explorer ----------

function wireFileDrop() {
  const overlay = $('#drop-overlay');
  let depth = 0;
  const isFiles = (e) => e.dataTransfer?.types.includes('Files');
  const hide = () => { depth = 0; overlay.hidden = true; };

  window.addEventListener('dragenter', (e) => { if (isFiles(e)) { depth++; overlay.hidden = false; } });
  window.addEventListener('dragleave', (e) => { if (isFiles(e) && --depth <= 0) hide(); });
  window.addEventListener('dragover', (e) => { if (isFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  window.addEventListener('drop', async (e) => {
    if (!isFiles(e)) return;
    e.preventDefault();
    hide();
    const paths = [...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean);
    const kinds = await api.classify(paths);
    const usable = paths.filter((_, i) => kinds[i] === 'folder' || kinds[i] === 'workspace');
    if (usable.length) addPaths(usable);
    else toast('Drop folders or .code-workspace files to add them', { tone: 'warn' });
  });
}

// ---------- commands from the main process ----------

function handleCommand(c) {
  if (!c) return;
  if (c.type === 'palette') openPalette();
  if (c.type === 'add') addProject();
  if (c.type === 'open') {
    const p = projectById(c.id);
    if (p) cmd.openProject(p);
  }
}

// ---------- boot ----------

async function init() {
  actions.load(await api.loadData());

  wireToolbar();
  wireSidebar();
  wireProjectView();
  wirePalette();
  wireProjectDialog();
  wireImportDialog();
  wireSettingsDialog();
  wireShortcuts();
  wireFileDrop();

  subscribe(() => {
    syncToolbar();
    renderSidebar();
    renderProjects();
  });

  await refreshInfo();
  api.onCommand(handleCommand);
  handleCommand(await api.consumeLaunchCommand());

  // Folders can move or switch branches while we're in the background.
  let lastRefresh = Date.now();
  window.addEventListener('focus', () => {
    if (Date.now() - lastRefresh < 3000) return;
    lastRefresh = Date.now();
    refreshInfo();
  });
}

init();
