import { $ } from '../dom.js';
import { api, baseName, normPath, debounce, isWorkspaceFile } from '../util.js';
import { state, actions, hasPath } from '../store.js';
import { toast } from '../toast.js';
import { runDialog, fillCategorySelect, selectedCategory } from './dialog.js';

const dlg = () => $('#project-dialog');
let editingId = null;

// ---------- live path status ----------

const status = (text, tone = '') => {
  const s = $('#pf-path-status');
  s.textContent = text;
  s.dataset.tone = tone;
};

const checkPath = debounce(async () => {
  const path = normPath($('#pf-path').value);
  if (!path) return status('');
  if (hasPath(path, editingId)) return status('This location is already in your list.', 'error');
  const [info] = await api.inspect([path]);
  if (normPath($('#pf-path').value) !== path) return; // user kept typing
  if (!info.exists) return status('Folder not found. You can still save it.', 'warn');
  if (info.kind === 'workspace') return status('VS Code workspace file', 'ok');
  const bits = [...info.stack];
  if (info.git?.branch) bits.push(`git: ${info.git.branch}`);
  status(bits.length ? `Folder found · ${bits.join(' · ')}` : 'Folder found', 'ok');
}, 200);

function setPath(p) {
  $('#pf-path').value = p;
  if ($('#pf-name').dataset.auto === 'true' || !$('#pf-name').value) {
    $('#pf-name').value = baseName(p);
    $('#pf-name').dataset.auto = 'true';
  }
  checkPath();
}

export function wireProjectDialog() {
  $('#pf-browse').addEventListener('click', async () => {
    const current = normPath($('#pf-path').value);
    const [p] = await api.pickFolders({ defaultPath: current || undefined });
    if (p) setPath(p);
  });
  $('#pf-browse-ws').addEventListener('click', async () => {
    const p = await api.pickWorkspace();
    if (p) setPath(p);
  });
  $('#pf-path').addEventListener('input', () => {
    if ($('#pf-name').dataset.auto === 'true') $('#pf-name').value = baseName($('#pf-path').value);
    checkPath();
  });
  $('#pf-name').addEventListener('input', () => { $('#pf-name').dataset.auto = 'false'; });
}

// ---------- open ----------

async function showProjectDialog(project, isEdit) {
  editingId = isEdit ? project.id : null;
  $('#project-form').reset();
  $('#project-dialog-title').textContent = isEdit ? 'Edit project' : 'New project';
  $('#pf-submit').textContent = isEdit ? 'Save changes' : 'Add project';
  $('#pf-path').value = project.path || '';
  $('#pf-name').value = project.name || '';
  $('#pf-tags').value = (project.tags || []).join(', ');
  $('#pf-description').value = project.description || '';
  $('#pf-favorite').checked = !!project.favorite;
  $('#pf-name').dataset.auto = String(!project.name || project.name === baseName(project.path || ''));
  fillCategorySelect($('#pf-category'), project.categoryId ?? null);
  status('');
  if (project.path) checkPath();

  for (;;) {
    if (await runDialog(dlg()) !== 'save') return null;
    const path = normPath($('#pf-path').value);
    if (hasPath(path, editingId)) {
      await api.showError(`That location is already in your list:\n${path}`);
      continue; // reopen with the input intact
    }
    return {
      path,
      name: $('#pf-name').value.trim() || baseName(path),
      categoryId: selectedCategory($('#pf-category')),
      tags: [...new Set($('#pf-tags').value.split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean))],
      description: $('#pf-description').value.trim(),
      favorite: $('#pf-favorite').checked,
    };
  }
}

const currentCategory = () => (state.filter.type === 'category' ? state.filter.id : null);

export async function addProject(defaults = {}) {
  const values = await showProjectDialog({
    categoryId: currentCategory(),
    favorite: state.filter.type === 'favorites',
    ...defaults,
  }, false);
  if (!values) return;
  const [p] = actions.addProjects([values]);
  if (p) toast(`Added “${p.name}”${isWorkspaceFile(p.path) ? ' (workspace)' : ''}`);
}

export async function editProject(p) {
  const values = await showProjectDialog(p, true);
  if (values) actions.updateProject(p.id, values);
}

/** Add many paths at once (drag & drop / multi-select), skipping duplicates. */
export function addPaths(paths, categoryId = currentCategory()) {
  const added = actions.addProjects(paths.map((path) => ({ path, categoryId })));
  const skipped = paths.length - added.length;
  if (!added.length) {
    toast(skipped ? 'Those projects are already in your list' : 'Nothing to add');
    return;
  }
  toast(`Added ${added.length === 1 ? `“${added[0].name}”` : `${added.length} projects`}${skipped ? ` · ${skipped} already in list` : ''}`);
}
