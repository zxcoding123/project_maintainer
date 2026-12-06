import { $, el, icon } from './dom.js';

const MAX = 3;

/**
 * Show a short notification.
 * @param {string} message
 * @param {{ action?: { label: string, run: () => void }, tone?: 'info'|'warn', duration?: number }} [opts]
 */
export function toast(message, { action, tone = 'info', duration } = {}) {
  const host = $('#toasts');
  const ms = duration ?? (action ? 6000 : 2800);
  let timer;

  const dismiss = () => {
    clearTimeout(timer);
    node.classList.add('leaving');
    node.addEventListener('transitionend', () => node.remove(), { once: true });
    setTimeout(() => node.remove(), 400);
  };
  const arm = () => { clearTimeout(timer); timer = setTimeout(dismiss, ms); };

  const node = el('div', { class: `toast ${tone}`, onmouseenter: () => clearTimeout(timer), onmouseleave: arm },
    tone === 'warn' ? icon('alert') : null,
    el('span', { class: 'toast-msg' }, message),
    action ? el('button', { type: 'button', class: 'toast-action', onclick: () => { dismiss(); action.run(); } }, action.label) : null,
    el('button', { type: 'button', class: 'toast-close', 'aria-label': 'Dismiss', onclick: dismiss }, icon('x')),
  );

  host.append(node);
  while (host.children.length > MAX) host.firstElementChild.remove();
  arm();
}
