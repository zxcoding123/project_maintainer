import { $ } from '../dom.js';
import { api, plural } from '../util.js';
import { state, actions } from '../store.js';
import { toast } from '../toast.js';
import { runDialog } from './dialog.js';

const DEFAULT_SHORTCUT = 'Control+Alt+P';

function setStatus(id, text, tone = '') {
  const s = $(id);
  s.textContent = text;
  s.dataset.tone = tone;
}

async function updateDetected() {
  const custom = $('#sf-codepath').value.trim();
  const found = await api.detectCode(custom);
  if (found) setStatus('#sf-detected', `Using ${found}`, 'ok');
  else if (custom) setStatus('#sf-detected', 'That file does not exist.', 'error');
  else setStatus('#sf-detected', 'Not found. The `code` command on PATH will be used.', 'warn');
}

export function wireSettingsDialog() {
  $('#sf-codepath').addEventListener('input', updateDetected);
  $('#sf-browse').addEventListener('click', async () => {
    const p = await api.pickExecutable();
    if (p) { $('#sf-codepath').value = p; updateDetected(); }
  });
  $('#sf-shortcut-on').addEventListener('change', (e) => {
    $('#sf-shortcut').disabled = !e.target.checked;
    if (e.target.checked && !$('#sf-shortcut').value) $('#sf-shortcut').value = DEFAULT_SHORTCUT;
  });

  // Theme previews live while the dialog is open.
  $('#settings-form').addEventListener('change', (e) => {
    if (e.target.name === 'theme') api.setTheme(e.target.value);
  });

  $('#sf-export').addEventListener('click', async () => {
    const res = await api.exportData();
    if (res.ok) toast('Exported your projects');
  });
  $('#sf-restore').addEventListener('click', async () => {
    const res = await api.readBackup();
    if (!res.ok) { if (res.error) api.showError(res.error); return; }
    const ok = await api.confirm({
      message: `Replace your current list with this backup?`,
      detail: `The backup has ${plural(res.doc.projects.length, 'project')} and ${res.doc.categories.length} ${res.doc.categories.length === 1 ? 'category' : 'categories'}. Your current list is kept in today's automatic backup.`,
      okLabel: 'Restore',
    });
    if (!ok) return;
    actions.replaceData(res.doc);
    api.setShortcut(res.doc.settings.globalShortcut);
    $('#settings-dialog').close();
    toast('Backup restored');
  });
  $('#sf-open-folder').addEventListener('click', () => api.openDataFolder());
}

export async function openSettings() {
  const s = state.data.settings;
  const form = $('#settings-form');
  form.elements.theme.value = s.theme;
  $('#sf-reuse').checked = s.reuseWindow;
  $('#sf-tray').checked = s.closeToTray;
  $('#sf-codepath').value = s.codePath;
  $('#sf-shortcut-on').checked = !!s.globalShortcut;
  $('#sf-shortcut').value = s.globalShortcut;
  $('#sf-shortcut').disabled = !s.globalShortcut;
  setStatus('#sf-shortcut-status', 'Use names like Control, Alt, Shift and a key, e.g. Control+Alt+P.');
  $('#sf-login').checked = await api.getLoginItem();
  $('#sf-datapath').textContent = await api.dataLocation();
  $('#sf-version').textContent = `Version ${await api.version()}`;
  updateDetected();

  for (;;) {
    const result = await runDialog($('#settings-dialog'));
    if (result !== 'save') {
      api.setTheme(state.data.settings.theme); // undo the live preview
      return;
    }

    const shortcut = $('#sf-shortcut-on').checked ? $('#sf-shortcut').value.trim() : '';
    if (shortcut !== s.globalShortcut) {
      const res = await api.setShortcut(shortcut);
      if (!res.ok) {
        setStatus('#sf-shortcut-status', res.error, 'error');
        await api.setShortcut(s.globalShortcut); // restore the previous one
        continue; // reopen so the user can fix it
      }
    }

    await api.setLoginItem($('#sf-login').checked);
    actions.updateSettings({
      theme: form.elements.theme.value,
      reuseWindow: $('#sf-reuse').checked,
      closeToTray: $('#sf-tray').checked,
      codePath: $('#sf-codepath').value.trim(),
      globalShortcut: shortcut,
    });
    api.setTheme(form.elements.theme.value);
    toast('Settings saved');
    return;
  }
}
