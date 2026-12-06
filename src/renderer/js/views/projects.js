import { $, $$, el, icon } from '../dom.js';
import { initials, timeAgo, plural, STACK_COLORS, isWorkspaceFile } from '../util.js';
import { state, actions, visibleProjects, matchesFilter, categoryById, infoFor, projectById } from '../store.js';
import { projectMenu } from '../menus.js';
import * as cmd from '../commands.js';
import { addProject, editProject } from '../dialogs/project.js';
import { importFolder } from '../dialogs/import.js';
import { editCategory } from '../dialogs/category.js';

const PROJECT_MIME = 'application/x-project-id';
let activeId = null; // roving tab stop

// ---------- card ----------

function badges(p, info) {
  const out = [];
  if (info?.exists === false) out.push(el('span', { class: 'badge warn', title: 'This path no longer exists' }, icon('alert'), 'Missing'));
  if (isWorkspaceFile(p.path)) out.push(el('span', { class: 'stack', style: { '--c': STACK_COLORS.Workspace } }, 'Workspace'));
  for (const s of info?.stack || []) out.push(el('span', { class: 'stack', style: { '--c': STACK_COLORS[s] } }, s));
  if (info?.git?.branch) out.push(el('span', { class: 'badge branch', title: 'Current git branch' }, icon('branch'), info.git.branch));
  for (const t of p.tags) out.push(el('span', { class: 'badge tag' }, `#${t}`));
  return out;
}

function projectCard(p) {
  const cat = categoryById(p.categoryId);
  const info = infoFor(p);
  const missing = info?.exists === false;
  const opened = timeAgo(p.lastOpened);

  const card = el('article', {
    class: `card${missing ? ' is-missing' : ''}${p.favorite ? ' is-favorite' : ''}`,
    tabindex: p.id === activeId ? '0' : '-1',
    draggable: 'true',
    'aria-label': `${p.name}${cat ? `, ${cat.name}` : ''}${missing ? ', missing' : ''}`,
    dataset: { id: p.id },
    style: { '--cat': cat?.color },
    ondblclick: (e) => { if (!e.target.closest('button')) missing ? cmd.locateProject(p) : cmd.openProject(p); },
    oncontextmenu: (e) => { e.preventDefault(); projectMenu(p); },
    onfocus: () => setActive(p.id),
    ondragstart: (e) => {
      e.dataTransfer.setData(PROJECT_MIME, p.id);
      e.dataTransfer.effectAllowed = 'move';
      card.classList.add('dragging');
    },
    ondragend: () => card.classList.remove('dragging'),
  },
  el('div', { class: 'avatar', 'aria-hidden': 'true' }, initials(p.name)),
  el('div', { class: 'card-heading' },
    el('h3', { class: 'card-title', title: p.name }, p.name),
    el('div', { class: 'card-path', title: p.path }, el('bdi', {}, p.path)),
  ),
  el('div', { class: 'card-tools' },
    el('button', {
      type: 'button',
      class: `icon-btn fav${p.favorite ? ' on' : ''}`,
      tabindex: '-1',
      'aria-pressed': String(p.favorite),
      'aria-label': 'Pin to favorites',
      title: p.favorite ? 'Unpin from favorites' : 'Pin to favorites',
      onclick: () => cmd.toggleFavorite(p),
    }, icon('star')),
    el('button', {
      type: 'button',
      class: 'icon-btn',
      tabindex: '-1',
      'aria-label': 'More actions',
      'aria-haspopup': 'menu',
      title: 'More actions',
      onclick: () => projectMenu(p),
    }, icon('more')),
  ),
  p.description ? el('p', { class: 'card-desc' }, p.description) : null,
  el('div', { class: 'card-badges' }, badges(p, info)),
  el('div', { class: 'card-foot' },
    el('span', { class: 'card-cat' },
      cat ? el('span', { class: 'chip' }, el('span', { class: 'dot' }), cat.name) : el('span', { class: 'chip muted' }, 'Uncategorized')),
    el('span', { class: 'card-time', title: p.lastOpened ? new Date(p.lastOpened).toLocaleString() : 'Never opened' },
      opened ? `Opened ${opened}` : 'Never opened'),
    missing
      ? el('button', { type: 'button', class: 'btn btn-warn btn-sm card-open', tabindex: '-1', onclick: () => cmd.locateProject(p) }, icon('locate'), 'Locate…')
      : el('button', { type: 'button', class: 'btn btn-primary btn-sm card-open', tabindex: '-1', onclick: () => cmd.openProject(p), title: 'Open in VS Code (Enter)' }, icon('code'), 'Open'),
  ));
  return card;
}

// ---------- keyboard ----------

function setActive(id) {
  if (activeId === id) return;
  activeId = id;
  $$('#project-view .card').forEach((c) => { c.tabIndex = c.dataset.id === id ? 0 : -1; });
}

function columns(cards) {
  if (state.data.settings.view === 'list' || cards.length < 2) return 1;
  const top = cards[0].offsetTop;
  const n = cards.findIndex((c) => c.offsetTop !== top);
  return n < 0 ? cards.length : n;
}

function onKeydown(e) {
  const card = e.target.closest?.('.card');
  if (!card || e.target !== card) return;
  const p = projectById(card.dataset.id);
  if (!p) return;
  const cards = $$('#project-view .card');
  const i = cards.indexOf(card);
  const cols = columns(cards);
  const move = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols, Home: -Infinity, End: Infinity }[e.key];

  if (move !== undefined) {
    e.preventDefault();
    const next = cards[Math.max(0, Math.min(cards.length - 1, i + move))];
    next?.focus();
    next?.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter') {
    e.preventDefault();
    cmd.openProject(p, { newWindow: e.ctrlKey });
  } else if (e.key === 'Delete') {
    e.preventDefault();
    const neighbour = cards[i + 1] || cards[i - 1];
    cmd.removeProject(p);
    if (neighbour) requestAnimationFrame(() => $(`.card[data-id="${neighbour.dataset.id}"]`)?.focus());
  } else if (e.key === 'F2') {
    e.preventDefault();
    editProject(p);
  } else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.altKey) {
    cmd.toggleFavorite(p);
  }
}

export function wireProjectView() {
  $('#project-view').addEventListener('keydown', onKeydown);
}

// ---------- empty state ----------

function renderEmpty(list) {
  const empty = $('#empty-state');
  empty.hidden = list.length > 0;
  if (list.length) return;

  const f = state.filter;
  const btn = (label, iconName, onclick, primary = false) =>
    el('button', { type: 'button', class: `btn${primary ? ' btn-primary' : ''}`, onclick }, icon(iconName), label);
  let title; let text; let buttons = [];

  if (!state.data.projects.length) {
    title = 'Welcome to Project Maintainer';
    text = 'Add your first project, import a whole folder of projects, or drag folders from File Explorer onto this window.';
    buttons = [btn('New project', 'plus', () => addProject(), true), btn('Import a folder', 'download', importFolder)];
  } else if (state.query) {
    title = 'No matches';
    text = `Nothing in this view matches “${state.query}”.`;
    buttons = [btn('Clear filter', 'x', () => { $('#filter').value = ''; actions.setQuery(''); })];
  } else if (f.type === 'category') {
    const c = categoryById(f.id);
    title = `${c?.name ?? 'This category'} is empty`;
    text = 'Add a project here, or drag project cards onto the category in the sidebar.';
    buttons = [btn('New project', 'plus', () => addProject({ categoryId: f.id }), true), btn('Rename category', 'tag', () => editCategory(c))];
  } else if (f.type === 'favorites') {
    title = 'No favorites yet';
    text = 'Pin the projects you use most with the star on their card.';
  } else if (f.type === 'recent') {
    title = 'Nothing opened yet';
    text = 'Projects you open from here will show up in this list.';
  } else {
    title = 'All sorted';
    text = 'Every project belongs to a category.';
  }
  $('#empty-title').textContent = title;
  $('#empty-text').textContent = text;
  $('#empty-actions').replaceChildren(...buttons);
}

// ---------- render ----------

export function renderProjects() {
  const f = state.filter;
  const list = visibleProjects();
  const cat = f.type === 'category' ? categoryById(f.id) : null;

  $('#view-title').textContent = {
    all: 'All projects', favorites: 'Favorites', recent: 'Recently opened', uncategorized: 'Uncategorized',
  }[f.type] ?? cat?.name ?? 'Projects';
  $('#view-dot').hidden = !cat;
  if (cat) $('#view-dot').style.setProperty('--cat', cat.color);
  const total = state.data.projects.filter((p) => matchesFilter(p)).length;
  $('#view-count').textContent = state.query ? `${list.length} of ${plural(total, 'project')}` : plural(list.length, 'project');
  $('#sort').disabled = f.type === 'recent';

  if (!list.some((p) => p.id === activeId)) activeId = list[0]?.id ?? null;
  const view = $('#project-view');
  view.className = `projects ${state.data.settings.view}`;
  const hadFocus = view.contains(document.activeElement) ? document.activeElement.closest('.card')?.dataset.id : null;
  view.replaceChildren(...list.map(projectCard));
  if (hadFocus) view.querySelector(`.card[data-id="${hadFocus}"]`)?.focus({ preventScroll: true });
  renderEmpty(list);
}
