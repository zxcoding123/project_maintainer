export const api = window.api;
export const isWin = api.platform === 'win32';

export const COLORS = [
  '#3b82f6', '#22c55e', '#f97316', '#a855f7', '#ef4444', '#14b8a6',
  '#eab308', '#ec4899', '#64748b', '#6366f1', '#84cc16', '#06b6d4',
];

export const STACK_COLORS = {
  'Node.js': '#5fa04e', TypeScript: '#3178c6', Deno: '#70ffaf', Python: '#3776ab', Rust: '#dea584',
  Go: '#00add8', Java: '#e76f00', Kotlin: '#a97bff', '.NET': '#7c5cff', PHP: '#777bb4', Ruby: '#cc342d',
  Flutter: '#02569b', 'C/C++': '#659ad2', Make: '#6d8086', Docker: '#2496ed', React: '#61dafb',
  'Next.js': '#a1a1aa', Nuxt: '#00dc82', Vue: '#42b883', Svelte: '#ff3e00', Angular: '#dd0031',
  Electron: '#47848f', Express: '#a1a1aa', NestJS: '#e0234e', Vite: '#646cff', Workspace: '#8b5cf6',
};

export function normPath(p) {
  let out = String(p || '').trim().replace(/^"(.*)"$/, '$1').replace(/[\\/]+$/, '');
  if (/^[a-zA-Z]:$/.test(out)) out += '\\';
  return out;
}

export const pathKey = (p) => (isWin ? normPath(p).replaceAll('/', '\\').toLowerCase() : normPath(p));

export const baseName = (p) =>
  normPath(p).split(/[\\/]/).pop().replace(/\.code-workspace$/i, '') || normPath(p);

export const isWorkspaceFile = (p) => /\.code-workspace$/i.test(p || '');

export function initials(name) {
  const words = String(name).replace(/[_\-.]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim().split(/\s+/);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2);
  return letters.toUpperCase();
}

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
export function timeAgo(ts) {
  if (!ts) return null;
  const diff = (ts - Date.now()) / 1000;
  const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [unit, secs] of units) {
    if (Math.abs(diff) >= secs) return rtf.format(Math.round(diff / secs), unit);
  }
  return 'just now';
}

export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

/**
 * Fuzzy score of `query` against `text` (higher is better, -1 = no match).
 * Rewards contiguous runs and matches at word starts.
 */
export function fuzzyScore(query, text) {
  const q = query.toLowerCase();
  const t = String(text || '').toLowerCase();
  if (!q) return 0;
  const direct = t.indexOf(q);
  if (direct >= 0) return 1000 - direct * 2 + (direct === 0 || /[\s\-_\\/.]/.test(t[direct - 1]) ? 200 : 0);
  let score = 0;
  let from = 0;
  let prev = -2;
  for (const ch of q) {
    if (ch === ' ') continue;
    const i = t.indexOf(ch, from);
    if (i < 0) return -1;
    score += i === prev + 1 ? 8 : 1;
    if (i === 0 || /[\s\-_\\/.]/.test(t[i - 1])) score += 6;
    prev = i;
    from = i + 1;
  }
  // Reject matches where the letters are scattered all over the text.
  return score >= q.replaceAll(' ', '').length * 5 ? score : -1;
}
