import { $, el } from '../dom.js';
import { COLORS } from '../util.js';
import { state, actions } from '../store.js';
import { runDialog } from './dialog.js';

const dlg = () => $('#category-dialog');

function renderSwatches(selected) {
  $('#cf-swatches').replaceChildren(
    ...COLORS.map((color, i) => el('input', {
      type: 'radio',
      name: 'color',
      value: color,
      class: 'swatch',
      'aria-label': `Color ${i + 1}`,
      style: { '--sw': color },
      checked: color === selected,
    })),
  );
}

/** Create (c = null) or edit a category. Resolves with the category, or null if cancelled. */
export async function editCategory(c) {
  $('#category-form').reset();
  $('#category-dialog-title').textContent = c ? 'Edit category' : 'New category';
  $('#cf-submit').textContent = c ? 'Save' : 'Create';
  $('#cf-name').value = c?.name || '';
  const used = new Set(state.data.categories.map((x) => x.color));
  renderSwatches(c?.color || COLORS.find((x) => !used.has(x)) || COLORS[0]);

  if (await runDialog(dlg()) !== 'save') return null;
  const name = $('#cf-name').value.trim();
  if (!name) return null;
  const color = $('#category-form').elements.color.value || COLORS[0];
  if (c) {
    actions.updateCategory(c.id, { name, color });
    return c;
  }
  return actions.addCategory({ name, color });
}
