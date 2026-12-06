// Persistent storage for projects, categories and settings.
// The renderer owns the live state and sends whole documents here; this module
// validates them, writes them to disk (debounced + atomic) and keeps daily backups.

const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const SCHEMA_VERSION = 2;
const MAX_BACKUPS = 14;
const THEMES = ['system', 'light', 'dark'];
const VIEWS = ['grid', 'list'];
const SORTS = ['name', 'opened', 'added', 'category'];

const DEFAULT_SETTINGS = {
  reuseWindow: false,
  codePath: '',
  theme: 'system',
  globalShortcut: '',
  closeToTray: true,
  view: 'grid',
  sort: 'name',
};

function defaultDoc() {
  return {
    version: SCHEMA_VERSION,
    categories: [
      { id: 'cat-work', name: 'Work', color: '#3b82f6' },
      { id: 'cat-personal', name: 'Personal', color: '#22c55e' },
    ],
    projects: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

// ---------- Validation ----------

const str = (v, max = 2048) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v) => (Number.isFinite(v) ? v : null);
const oneOf = (v, list, fallback) => (list.includes(v) ? v : fallback);

/** Coerce anything into a valid document. Never throws. */
function sanitize(raw) {
  const doc = raw && typeof raw === 'object' ? raw : {};
  const seen = new Set();

  const categories = (Array.isArray(doc.categories) ? doc.categories : [])
    .filter((c) => c && typeof c.id === 'string' && c.id && !seen.has(c.id) && seen.add(c.id))
    .map((c) => ({
      id: str(c.id, 64),
      name: str(c.name, 80).trim() || 'Untitled',
      color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#64748b',
    }));
  const catIds = new Set(categories.map((c) => c.id));

  seen.clear();
  const projects = (Array.isArray(doc.projects) ? doc.projects : [])
    .filter((p) => p && typeof p.id === 'string' && p.id && str(p.path).trim() && !seen.has(p.id) && seen.add(p.id))
    .map((p) => ({
      id: str(p.id, 64),
      name: str(p.name, 200).trim() || path.basename(p.path),
      path: str(p.path).trim(),
      categoryId: catIds.has(p.categoryId) ? p.categoryId : null,
      tags: (Array.isArray(p.tags) ? p.tags : []).map((t) => str(t, 40).trim()).filter(Boolean).slice(0, 20),
      description: str(p.description, 2000),
      favorite: p.favorite === true,
      createdAt: num(p.createdAt) ?? Date.now(),
      lastOpened: num(p.lastOpened),
      openCount: Math.max(0, Math.floor(num(p.openCount) ?? 0)),
    }));

  const s = doc.settings && typeof doc.settings === 'object' ? doc.settings : {};
  const settings = {
    reuseWindow: s.reuseWindow === true,
    codePath: str(s.codePath, 1024),
    theme: oneOf(s.theme, THEMES, DEFAULT_SETTINGS.theme),
    globalShortcut: str(s.globalShortcut, 64),
    closeToTray: s.closeToTray !== false, // default on
    view: oneOf(s.view, VIEWS, DEFAULT_SETTINGS.view),
    sort: oneOf(s.sort, SORTS, DEFAULT_SETTINGS.sort),
  };

  return { version: SCHEMA_VERSION, categories, projects, settings };
}

// ---------- Store ----------

class Store extends EventEmitter {
  constructor() {
    super();
    this.file = path.join(app.getPath('userData'), 'projects.json');
    this.backupDir = path.join(app.getPath('userData'), 'backups');
    this.doc = null;
    this.timer = null;
    this.dirty = false;
  }

  load() {
    try {
      this.doc = sanitize(JSON.parse(fs.readFileSync(this.file, 'utf8')));
    } catch (err) {
      if (err.code !== 'ENOENT') {
        // Corrupt file: keep it for manual recovery, then start fresh.
        try { fs.copyFileSync(this.file, `${this.file}.corrupt-${Date.now()}`); } catch {}
      }
      this.doc = defaultDoc();
    }
    return this.doc;
  }

  get() {
    return this.doc ?? this.load();
  }

  /** Replace the document. Disk writes are debounced; call flush() on quit. */
  save(next) {
    this.doc = sanitize(next);
    this.dirty = true;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 300);
    this.emit('change', this.doc);
    return this.doc;
  }

  flush() {
    clearTimeout(this.timer);
    if (!this.dirty) return;
    this.dirty = false;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      this.backupOncePerDay();
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.doc, null, 2), 'utf8');
      fs.renameSync(tmp, this.file); // atomic replace: a crash never leaves a half-written file
    } catch (err) {
      this.dirty = true;
      this.emit('error', err);
    }
  }

  backupOncePerDay() {
    if (!fs.existsSync(this.file)) return;
    const stamp = new Date().toISOString().slice(0, 10);
    const target = path.join(this.backupDir, `projects-${stamp}.json`);
    if (fs.existsSync(target)) return;
    fs.mkdirSync(this.backupDir, { recursive: true });
    fs.copyFileSync(this.file, target);
    const old = fs.readdirSync(this.backupDir).filter((f) => /^projects-.*\.json$/.test(f)).sort().reverse();
    for (const f of old.slice(MAX_BACKUPS)) fs.rmSync(path.join(this.backupDir, f), { force: true });
  }

  exportTo(file) {
    fs.writeFileSync(file, JSON.stringify(this.get(), null, 2), 'utf8');
  }

  /** Read and validate a backup file without applying it. Throws on unreadable JSON. */
  readBackup(file) {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!raw || !Array.isArray(raw.projects)) throw new Error('This file is not a Project Maintainer backup.');
    return sanitize(raw);
  }
}

module.exports = { Store, sanitize };
