// Quick switcher (Ctrl+K): fuzzy-search projects, jump to categories, run commands.
// Pattern: input[role=combobox] + ul[role=listbox] with aria-activedescendant.

import { $, el, icon } from './dom.js';
import { fuzzyScore, initials, timeAgo } from './util.js';
import { state, actions, categoryById, isMissing } from './store.js';
import * as cmd from './commands.js';
import { addProject } from './dialogs/project.js';
import { importFolder } from './dialogs/import.js';
import { editCategory } from './dialogs/category.js';
import { openSettings } from './dialogs/settings.js';

const LIMIT = 60;
let items = [];
let active = 0;

const dlg = () => $('#palette');
const input = () => $('#palette-input');

function commandItems() {
  const go = (label, type, id) => ({ kind: 'command', label, icon: 'layers', run: () => actions.setFilter(type, id) });
  return [
    { kind: 'command', label: 'New project…', icon: 'plus', hint: 'Ctrl+N', run: () => addProject() },
    { kind: 'command', label: 'Import projects from a folder…', icon: 'download', run: importFolder },
    { kind: 'command', label: 'New category…', icon: 'tag', run: () => editCategory(null) },
    { kind: 'command', label: 'Settings', icon: 'settings', hint: 'Ctrl+,', run: openSettings },
    go('Show all projects', 'all'),
    go('Show favorites', 'favorites'),
    go('Show recently opened', 'recent'),
    go('Show uncategorized', 'uncategorized'),
    ...state.data.categories.map((c) => ({ ...go(`Show category: ${c.name}`, 'category', c.id), color: c.color })),
  ];
}

function search(q) {
  const projects = state.data.projects;
  if (!q.trim()) {
    const recent = [...projects].sort((a, b) => (b.lastOpened || 0) - (a.lastOpened || 0) || a.name.localeCompare(b.name));
    return [
      ...recent.slice(0, LIMIT).map((p) => ({ kind: 'project', p })),
      ...commandItems().slice(0, 4),
    ];
  }
  const scoredProjects = projects.map((p) => {
    const cat = categoryById(p.categoryId)?.name;
    const score = Math.max(
      fuzzyScore(q, p.name) * 3,
      p.path.toLowerCase().includes(q.toLowerCase()) ? fuzzyScore(q, p.path) : -1, // paths: exact substring only
      fuzzyScore(q, p.tags.join(' ')) * 2,
      cat ? fuzzyScore(q, cat) : -1,
    );
    if (score <= 0) return { score: -1 };
    return { kind: 'project', p, score: score + (p.favorite ? 5 : 0) + (p.lastOpened ? 2 : 0) };
  }).filter((x) => x.score > 0);
  const scoredCommands = commandItems()
    .map((c) => ({ ...c, score: fuzzyScore(q, c.label) }))
    .filter((c) => c.score > 0);
  scoredProjects.sort((a, b) => b.score - a.score);
  scoredCommands.sort((a, b) => b.score - a.score);
  return [...scoredProjects.slice(0, LIMIT), ...scoredCommands.slice(0, 8)];
}

function renderItem(item, i) {
  const id = `pal-${i}`;
  const selected = i === active;
  const common = {
    id,
    role: 'option',
    'aria-selected': String(selected),
    class: `pal-item${selected ? ' active' : ''}`,
    onpointermove: () => { if (active !== i) setActive(i); },
    onclick: (e) => run(item, { newWindow: e.ctrlKey }),
  };
  if (item.kind === 'project') {
    const { p } = item;
    const cat = categoryById(p.categoryId);
    const missing = isMissing(p);
    return el('li', common,
      el('span', { class: 'avatar sm', style: { '--cat': cat?.color }, 'aria-hidden': 'true' }, initials(p.name)),
      el('span', { class: 'pal-text' },
        el('span', { class: 'pal-label' }, p.name, p.favorite ? icon('star', 'pal-star') : null),
        el('span', { class: 'pal-sub' }, el('bdi', {}, p.path))),
      missing ? el('span', { class: 'badge warn' }, 'Missing') : null,
      cat ? el('span', { class: 'chip', style: { '--cat': cat.color } }, el('span', { class: 'dot' }), cat.name) : null,
      el('span', { class: 'pal-hint' }, p.lastOpened ? timeAgo(p.lastOpened) : ''),
    );
  }
  return el('li', common,
    el('span', { class: 'pal-icon', style: { '--cat': item.color } }, item.color ? el('span', { class: 'dot' }) : icon(item.icon)),
    el('span', { class: 'pal-text' }, el('span', { class: 'pal-label' }, item.label)),
    item.hint ? el('kbd', {}, item.hint) : null,
  );
}

function render() {
  const list = $('#palette-list');
  if (!items.length) {
    list.replaceChildren(el('li', { class: 'pal-empty', role: 'presentation' }, 'No matching projects or commands'));
    input().removeAttribute('aria-activedescendant');
    return;
  }
  const firstCommand = items.findIndex((x) => x.kind === 'command');
  const nodes = [];
  items.forEach((item, i) => {
    if (i === 0 && item.kind === 'project') nodes.push(el('li', { class: 'pal-group', role: 'presentation' }, input().value ? 'Projects' : 'Recent projects'));
    if (i === firstCommand) nodes.push(el('li', { class: 'pal-group', role: 'presentation' }, 'Commands'));
    nodes.push(renderItem(item, i));
  });
  list.replaceChildren(...nodes);
  input().setAttribute('aria-activedescendant', `pal-${active}`);
  $(`#pal-${active}`)?.scrollIntoView({ block: 'nearest' });
}

function setActive(i) {
  active = (i + items.length) % items.length;
  render();
}

function run(item, { newWindow = false, reveal = false } = {}) {
  dlg().close();
  if (item.kind === 'project') {
    if (reveal) cmd.revealProject(item.p);
    else if (isMissing(item.p)) cmd.locateProject(item.p);
    else cmd.openProject(item.p, { newWindow });
  } else {
    item.run();
  }
}

export function wirePalette() {
  input().addEventListener('input', () => {
    items = search(input().value);
    active = 0;
    render();
  });
  input().addEventListener('keydown', (e) => {
    if (!items.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
    else if (e.key === 'PageDown') { e.preventDefault(); setActive(Math.min(items.length - 1, active + 8)); }
    else if (e.key === 'PageUp') { e.preventDefault(); setActive(Math.max(0, active - 8)); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      run(items[active], { newWindow: e.ctrlKey, reveal: e.shiftKey });
    }
  });
  $('#palette-trigger').addEventListener('click', openPalette);
}

export function openPalette() {
  const d = dlg();
  if (d.open) { input().select(); return; }
  // Close any other modal first so the palette is never stacked under it.
  document.querySelectorAll('dialog[open]').forEach((x) => x.close());
  input().value = '';
  items = search('');
  active = 0;
  render();
  d.showModal();
}
