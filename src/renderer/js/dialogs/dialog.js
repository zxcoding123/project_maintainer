import { el } from '../dom.js';
import { state, categoryById } from '../store.js';

/**
 * Open a modal <dialog> and resolve with the value of the button that closed it
 * ('' when dismissed with Esc or a click outside).
 */
export function runDialog(dialog) {
  return new Promise((resolve) => {
    dialog.returnValue = '';
    dialog.addEventListener('close', () => {
      const value = dialog.returnValue;
      dialog.returnValue = '';
      resolve(value);
    }, { once: true });
    dialog.showModal();
  });
}

const NEW = '__new__';

/** Fill a <select> with categories plus "Uncategorized" and "New category…". */
export function fillCategorySelect(select, selectedId) {
  select.replaceChildren(
    el('option', { value: '' }, 'Uncategorized'),
    ...state.data.categories.map((c) => el('option', { value: c.id }, c.name)),
    el('option', { value: NEW }, '＋ New category…'),
  );
  select.value = categoryById(selectedId) ? selectedId : '';
  select.dataset.prev = select.value;

  if (!select.dataset.wired) {
    select.dataset.wired = '1';
    select.addEventListener('change', async () => {
      if (select.value !== NEW) { select.dataset.prev = select.value; return; }
      const { editCategory } = await import('./category.js');
      const c = await editCategory(null); // stacks on top of the open dialog
      fillCategorySelect(select, c ? c.id : select.dataset.prev);
    });
  }
}

export const selectedCategory = (select) => (select.value && select.value !== NEW ? select.value : null);
