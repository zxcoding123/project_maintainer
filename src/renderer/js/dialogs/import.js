import { $, $$, el } from '../dom.js';
import { api, baseName, plural, STACK_COLORS } from '../util.js';
import { state, hasPath } from '../store.js';
import { runDialog, fillCategorySelect, selectedCategory } from './dialog.js';
import { addPaths } from './project.js';

function updateSummary() {
  const boxes = $$('#import-list input:not(:disabled)');
  const n = boxes.filter((b) => b.checked).length;
  $('#import-summary').textContent = `${n} of ${boxes.length} selected`;
  $('#import-all').checked = n > 0 && n === boxes.length;
  $('#import-all').indeterminate = n > 0 && n < boxes.length;
  $('#import-submit').disabled = n === 0;
  $('#import-submit').textContent = n ? `Import ${plural(n, 'project')}` : 'Import';
}

export function wireImportDialog() {
  $('#import-all').addEventListener('change', (e) => {
    $$('#import-list input:not(:disabled)').forEach((i) => { i.checked = e.target.checked; });
    updateSummary();
  });
  $('#import-list').addEventListener('change', updateSummary);
}

export async function importFolder() {
  const [root] = await api.pickFolders();
  if (!root) return;
  const dirs = await api.scanFolder(root);
  if (!dirs.length) {
    api.showError('That folder has no sub-folders to import.');
    return;
  }
  const infos = await api.inspect(dirs);
  // Pre-select folders that look like projects (git repo or known stack).
  const looksLikeProject = infos.map((i) => !!i.git || i.stack.length > 0);
  const anyDetected = looksLikeProject.some(Boolean);

  $('#import-root').textContent = root;
  fillCategorySelect($('#import-category'), state.filter.type === 'category' ? state.filter.id : null);
  $('#import-list').replaceChildren(...dirs.map((d, i) => {
    const exists = hasPath(d);
    const info = infos[i];
    return el('li', {},
      el('label', { class: exists ? 'is-added' : '' },
        el('input', { type: 'checkbox', value: d, checked: !exists && (!anyDetected || looksLikeProject[i]), disabled: exists }),
        el('span', { class: 'import-name' }, baseName(d)),
        el('span', { class: 'import-meta' },
          exists ? el('span', { class: 'muted' }, 'already added') : null,
          ...info.stack.slice(0, 3).map((s) => el('span', { class: 'stack', style: { '--c': STACK_COLORS[s] } }, s)),
          info.git ? el('span', { class: 'stack', style: { '--c': '#f05033' } }, 'git') : null,
        ),
      ));
  }));
  updateSummary();

  if (await runDialog($('#import-dialog')) !== 'save') return;
  const chosen = $$('#import-list input:checked:not(:disabled)').map((i) => i.value);
  if (chosen.length) addPaths(chosen, selectedCategory($('#import-category')));
}
