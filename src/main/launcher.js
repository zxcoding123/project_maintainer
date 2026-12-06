// Launching external things: VS Code, terminals, Explorer, the browser.

const { shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const isWin = process.platform === 'win32';

function findCodeExecutable(customPath) {
  if (customPath && fs.existsSync(customPath)) return customPath;
  const candidates = [];
  if (isWin) {
    const { LOCALAPPDATA, ProgramFiles } = process.env;
    const pf86 = process.env['ProgramFiles(x86)'];
    if (LOCALAPPDATA) candidates.push(path.join(LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'Code.exe'));
    if (ProgramFiles) candidates.push(path.join(ProgramFiles, 'Microsoft VS Code', 'Code.exe'));
    if (pf86) candidates.push(path.join(pf86, 'Microsoft VS Code', 'Code.exe'));
    if (LOCALAPPDATA) candidates.push(path.join(LOCALAPPDATA, 'Programs', 'Microsoft VS Code Insiders', 'Code - Insiders.exe'));
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code');
  } else {
    candidates.push('/usr/bin/code', '/snap/bin/code');
  }
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function detached(cmd, args, opts = {}) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE; // would make Code.exe behave like plain node
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true, env, ...opts });
  child.on('error', () => {});
  child.unref();
}

function openInVSCode(target, { newWindow = false, reuseWindow = false, codePath = '' } = {}) {
  if (!fs.existsSync(target)) return { ok: false, error: `Path not found:\n${target}`, missing: true };
  const args = [newWindow ? '--new-window' : reuseWindow ? '--reuse-window' : null, target].filter(Boolean);
  try {
    const exe = findCodeExecutable(codePath);
    if (exe) detached(exe, args);
    else if (isWin) detached('code', args.map((a) => `"${a}"`), { shell: true }); // `code` on PATH
    else detached('code', args);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: `Could not launch VS Code: ${err.message}` };
  }
}

function openTerminal(target) {
  if (!fs.existsSync(target)) return { ok: false, error: `Path not found:\n${target}`, missing: true };
  const cwd = fs.statSync(target).isDirectory() ? target : path.dirname(target);
  try {
    if (isWin) detached('cmd.exe', ['/c', 'start', '', 'powershell.exe', '-NoExit'], { cwd });
    else if (process.platform === 'darwin') detached('open', ['-a', 'Terminal', cwd]);
    else detached('x-terminal-emulator', [], { cwd });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function reveal(target) {
  if (!fs.existsSync(target)) return { ok: false, error: `Path not found:\n${target}`, missing: true };
  if (fs.statSync(target).isDirectory()) {
    const err = await shell.openPath(target);
    return err ? { ok: false, error: err } : { ok: true };
  }
  shell.showItemInFolder(target);
  return { ok: true };
}

async function openUrl(url) {
  if (!/^https:\/\//i.test(url)) return { ok: false, error: 'Only https links can be opened.' };
  await shell.openExternal(url);
  return { ok: true };
}

module.exports = { findCodeExecutable, openInVSCode, openTerminal, reveal, openUrl };
