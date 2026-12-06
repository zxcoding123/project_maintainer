// Reads lightweight facts about a project folder: whether it exists, its tech
// stack (from marker files) and git branch / remote. Pure filesystem reads, no
// child processes, so it stays fast for hundreds of projects.

const fs = require('node:fs/promises');
const path = require('node:path');

const MARKERS = {
  'package.json': 'Node.js',
  'tsconfig.json': 'TypeScript',
  'deno.json': 'Deno',
  'pyproject.toml': 'Python',
  'requirements.txt': 'Python',
  'Pipfile': 'Python',
  'setup.py': 'Python',
  'Cargo.toml': 'Rust',
  'go.mod': 'Go',
  'pom.xml': 'Java',
  'build.gradle': 'Java',
  'build.gradle.kts': 'Kotlin',
  'composer.json': 'PHP',
  'Gemfile': 'Ruby',
  'pubspec.yaml': 'Flutter',
  'CMakeLists.txt': 'C/C++',
  'Makefile': 'Make',
  'Dockerfile': 'Docker',
  'docker-compose.yml': 'Docker',
  'compose.yaml': 'Docker',
};

const FRAMEWORKS = [
  ['next', 'Next.js'], ['nuxt', 'Nuxt'], ['@angular/core', 'Angular'], ['svelte', 'Svelte'],
  ['vue', 'Vue'], ['react', 'React'], ['electron', 'Electron'], ['express', 'Express'],
  ['@nestjs/core', 'NestJS'], ['vite', 'Vite'], ['typescript', 'TypeScript'],
];

async function readText(file) {
  try { return await fs.readFile(file, 'utf8'); } catch { return null; }
}

async function detectStack(dir, names) {
  const stack = new Set();
  for (const name of names) {
    if (MARKERS[name]) stack.add(MARKERS[name]);
    if (/\.(csproj|sln|fsproj)$/i.test(name)) stack.add('.NET');
  }
  if (names.includes('package.json')) {
    try {
      const pkg = JSON.parse(await readText(path.join(dir, 'package.json')));
      const deps = { ...pkg.dependencies, ...pkg.devDependencies };
      let added = 0;
      for (const [dep, label] of FRAMEWORKS) {
        if (deps[dep] && added < 2 && !stack.has(label)) { stack.add(label); added++; }
      }
    } catch {}
  }
  // "Node.js" is noise when a more specific JS framework was found.
  if (stack.size > 1 && [...stack].some((s) => ['Next.js', 'Nuxt', 'Angular', 'Svelte', 'Vue', 'React', 'Electron', 'NestJS'].includes(s))) {
    stack.delete('Node.js');
  }
  return [...stack].slice(0, 4);
}

function toWebUrl(remote) {
  if (!remote) return null;
  let url = remote.trim();
  const ssh = url.match(/^(?:ssh:\/\/)?git@([^:/]+)[:/](.+?)(?:\.git)?\/?$/);
  if (ssh) url = `https://${ssh[1]}/${ssh[2]}`;
  else if (/^https?:\/\//.test(url)) url = url.replace(/^http:/, 'https:').replace(/\/\/[^@/]+@/, '//').replace(/\.git\/?$/, '');
  else return null;
  return url;
}

async function detectGit(dir) {
  let gitDir = path.join(dir, '.git');
  try {
    const stat = await fs.stat(gitDir);
    if (stat.isFile()) {
      // worktree / submodule: ".git" is a file pointing at the real git dir
      const m = (await readText(gitDir))?.match(/gitdir:\s*(.+)/);
      if (!m) return null;
      gitDir = path.resolve(dir, m[1].trim());
    }
  } catch {
    return null;
  }
  const head = (await readText(path.join(gitDir, 'HEAD')))?.trim() || '';
  const branch = head.startsWith('ref:') ? head.replace(/^ref:\s*refs\/heads\//, '') : head.slice(0, 7) || null;

  // For worktrees the config lives in the common dir.
  const commonDir = (await readText(path.join(gitDir, 'commondir')))?.trim();
  const config = await readText(path.join(commonDir ? path.resolve(gitDir, commonDir) : gitDir, 'config'));
  const remote = config?.match(/\[remote "origin"\][^[]*?url\s*=\s*(.+)/)?.[1]?.trim() || null;
  return { branch, webUrl: toWebUrl(remote) };
}

async function inspect(target) {
  try {
    const stat = await fs.stat(target);
    if (!stat.isDirectory()) {
      return { exists: true, kind: 'workspace', stack: [], git: null };
    }
    const names = await fs.readdir(target);
    const [stack, git] = await Promise.all([detectStack(target, names), detectGit(target)]);
    return { exists: true, kind: 'folder', stack, git };
  } catch {
    return { exists: false, kind: null, stack: [], git: null };
  }
}

async function inspectMany(paths) {
  return Promise.all(paths.map(inspect));
}

async function scanFolder(root) {
  const SKIP = new Set(['node_modules', '__pycache__', 'venv', 'dist', 'build', 'out', 'target', 'bin', 'obj']);
  try {
    const entries = await fs.readdir(root, { withFileTypes: true });
    return entries
      .filter((d) => d.isDirectory() && !d.name.startsWith('.') && !d.name.startsWith('$') && !SKIP.has(d.name))
      .map((d) => path.join(root, d.name))
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }));
  } catch {
    return [];
  }
}

async function classify(paths) {
  return Promise.all(paths.map(async (p) => {
    try {
      const s = await fs.stat(p);
      if (s.isDirectory()) return 'folder';
      if (/\.code-workspace$/i.test(p)) return 'workspace';
      return 'file';
    } catch {
      return null;
    }
  }));
}

module.exports = { inspect, inspectMany, scanFolder, classify, toWebUrl };
