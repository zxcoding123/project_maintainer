import { $, $$, el, icon } from '../dom.js';
import { state, actions, counts, projectById } from '../store.js';
import { categoryMenu } from '../menus.js';
import * as cmd from '../commands.js';
import { toast } from '../toast.js';

const PROJECT_MIME = 'application/x-project-id';
const CATEGORY_MIME = 'application/x-category-id';

/** Let `target` accept project cards dropped on it. */
export function acceptProjectDrop(target, apply) {
  target.addEventListener('dragover', (e) => {
    if (!e.dataTransfer.types.includes(PROJECT_MIME)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    target.classList.add('drop-into');
  });
  target.addEventListener('dragleave', () => target.classList.remove('drop-into'));
  target.addEventListener('drop', (e) => {
    target.classList.remove('drop-into');
    const p = projectById(e.dataTransfer.getData(PROJECT_MIME));
    if (!p) return;
    e.preventDefault();
    e.stopPropagation();
    apply(p);
  });
}

export function wireSidebar() {
  $$('#smart-filters .nav-item').forEach((btn) => {
    btn.addEventListener('click', () => actions.setFilter(btn.dataset.filter));
  });
  acceptProjectDrop($('[data-filter="uncategorized"]'), (p) => cmd.setCategory(p, null));
  acceptProjectDrop($('[data-filter="favorites"]'), (p) => {
    if (!p.favorite) cmd.toggleFavorite(p);
    toast(`Pinned “${p.name}” to favorites`);
  });
}

function categoryItem(c, count, current) {
  const btn = el('button', {
    type: 'button',
    class: 'nav-item',
    draggable: 'true',
    'aria-current': current ? 'true' : null,
    style: { '--cat': c.color },
    onclick: () => actions.setFilter('category', c.id),
    oncontextmenu: (e) => { e.preventDefault(); categoryMenu(c); },
    ondragstart: (e) => {
      e.dataTransfer.setData(CATEGORY_MIME, c.id);
      e.dataTransfer.effectAllowed = 'move';
    },
  },
  el('span', { class: 'dot', 'aria-hidden': 'true' }),
  el('span', { class: 'nav-label' }, c.name),
  el('span', { class: 'count' }, count ? String(count) : ''));

  const more = el('button', {
    type: 'button',
    class: 'nav-more icon-btn',
    'aria-label': `${c.name} options`,
    'aria-haspopup': 'menu',
    onclick: () => categoryMenu(c),
  }, icon('more'));

  // Projects dropped here move into the category.
  acceptProjectDrop(btn, (p) => cmd.setCategory(p, c.id));

  // Categories dropped here reorder the list (above / below by pointer position).
  btn.addEventListener('dragover', (e) => {
    if (!e.dataTransfer.types.includes(CATEGORY_MIME)) return;
    e.preventDefault();
    const below = e.offsetY > btn.offsetHeight / 2;
    btn.classList.toggle('drop-below', below);
    btn.classList.toggle('drop-above', !below);
  });
  btn.addEventListener('dragleave', () => btn.classList.remove('drop-above', 'drop-below'));
  btn.addEventListener('drop', (e) => {
    const id = e.dataTransfer.getData(CATEGORY_MIME);
    const below = btn.classList.contains('drop-below');
    btn.classList.remove('drop-above', 'drop-below');
    if (!id || id === c.id) return;
    e.preventDefault();
    const cats = state.data.categories;
    const from = cats.findIndex((x) => x.id === id);
    let to = cats.indexOf(c) + (below ? 1 : 0);
    if (from < to) to--;
    actions.moveCategory(id, to);
  });

  return el('li', { class: 'cat-item' }, btn, more);
}

export function renderSidebar() {
  const n = counts();
  for (const key of ['all', 'favorites', 'recent', 'uncategorized']) {
    $(`[data-count="${key}"]`).textContent = n[key] || '';
  }
  $$('#smart-filters .nav-item').forEach((btn) => {
    if (state.filter.type === btn.dataset.filter) btn.setAttribute('aria-current', 'true');
    else btn.removeAttribute('aria-current');
  });

  const cats = state.data.categories;
  $('#category-list').replaceChildren(...cats.map((c) =>
    categoryItem(c, n.byCategory.get(c.id) || 0, state.filter.type === 'category' && state.filter.id === c.id)));
  $('#category-hint').hidden = cats.length > 0;
}
