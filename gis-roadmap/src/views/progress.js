// My Progress: statistics, export / import (merge or replace after a preview) and reset.

import { h, clear, nextId } from '../ui/dom.js';
import { progressStats, exportProgress, exportFileName, parseImportText, combineProgress, statusMap } from '../lib/progress.js';
import { STATUS_LABELS } from '../lib/format.js';
import { lineChip, stationLink } from '../ui/panel.js';

export function mountProgress(container, app) {
  const { index, content, store, actions } = app;
  const h1 = h('h1', { tabindex: '-1', class: 'view-title' }, 'My progress');
  const lede = h('p', { class: 'lede' }, 'Your progress is saved only in this browser. Export it to keep a backup or to move to another device.');
  const storageNote = h('div', { class: 'notice warn', hidden: true, role: 'status' }, 'Your browser is blocking local storage (for example in a private window), so progress will be lost when you close this tab. Use Export to keep a copy.');
  const overall = h('section', { class: 'card', 'aria-labelledby': 'pg-overall' });
  const lines = h('section', { 'aria-labelledby': 'pg-lines' });
  const byStatus = h('section', { 'aria-labelledby': 'pg-status' });
  const tools = h('section', { class: 'card', 'aria-labelledby': 'pg-tools' });
  const msg = h('div', { class: 'tool-msg', role: 'status', 'aria-live': 'polite' });
  const preview = h('div', { class: 'import-preview' });
  const resetBox = h('div', { class: 'reset-box' });

  const fileId = nextId('imp');
  const fileInput = h('input', { type: 'file', id: fileId, accept: 'application/json,.json', onChange: onFile });
  let pending = null;

  tools.append(h('h2', { id: 'pg-tools' }, 'Backup and restore'),
    h('p', null, h('button', { type: 'button', class: 'btn', onClick: doExport }, 'Export progress (JSON)')),
    h('div', { class: 'field' }, h('label', { for: fileId }, 'Import a progress file (max 1 MB)'), fileInput),
    msg, preview,
    h('h3', null, 'Start over'), resetBox);
  container.append(h1, lede, storageNote, overall, lines, byStatus, tools);

  function doExport() {
    const text = exportProgress(store.get().progress);
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: exportFileName() });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    msg.textContent = 'Exported. The file contains your station statuses, milestones and preferences — nothing else.';
  }

  function onFile(e) {
    const file = e.target.files && e.target.files[0];
    clear(preview); pending = null; msg.textContent = '';
    if (!file) return;
    if (file.size > 1024 * 1024) { msg.textContent = 'That file is larger than 1 MB, so it is not a progress export.'; return; }
    const reader = new FileReader();
    reader.onerror = () => { msg.textContent = 'The file could not be read.'; };
    reader.onload = () => {
      const res = parseImportText(String(reader.result), actions.importContext());
      if (!res.data) { msg.textContent = res.errors.join(' '); return; }
      pending = res.data;
      showPreview(res);
    };
    reader.readAsText(file);
  }

  function showPreview(res) {
    const cur = store.get().progress;
    const m = combineProgress(cur, res.data, 'merge').summary;
    const r = combineProgress(cur, res.data, 'replace').summary;
    clear(preview);
    preview.append(h('h3', null, 'Import preview'),
      res.warnings.length ? h('ul', { class: 'notice warn' }, res.warnings.map((w) => h('li', null, w))) : null,
      h('p', null, `The file contains ${Object.keys(res.data.stations).length} station statuses and ${Object.keys(res.data.projectMilestones).length} milestones.`),
      h('ul', null,
        h('li', null, h('strong', null, 'Merge: '), `${m.added} new, ${m.updated} updated by newer data, ${m.keptCurrent} kept because yours is newer, ${m.unchanged} unchanged. Nothing is deleted.`),
        h('li', null, h('strong', null, 'Replace: '), `${r.added} new, ${r.updated} changed, ${r.removed} of your current statuses removed.`)),
      h('div', { class: 'btn-row' },
        h('button', { type: 'button', class: 'btn primary', onClick: () => apply('merge') }, 'Merge into my progress'),
        h('button', { type: 'button', class: 'btn', onClick: () => apply('replace') }, 'Replace my progress'),
        h('button', { type: 'button', class: 'btn', onClick: () => { clear(preview); pending = null; fileInput.value = ''; } }, 'Cancel')));
  }
  function apply(mode) {
    if (!pending) return;
    const s = actions.importProgress(pending, mode);
    clear(preview); pending = null; fileInput.value = '';
    msg.textContent = mode === 'merge' ? `Merged: ${s.added} added, ${s.updated} updated.` : `Replaced: ${s.added} added, ${s.updated} changed, ${s.removed} removed.`;
  }

  function renderReset() {
    clear(resetBox);
    resetBox.append(h('button', { type: 'button', class: 'btn danger', onClick: () => {
      clear(resetBox);
      resetBox.append(h('p', { role: 'alert' }, 'This deletes all statuses, milestones and preferences stored in this browser. Export first if you might want them back.'),
        h('div', { class: 'btn-row' },
          h('button', { type: 'button', class: 'btn danger', onClick: () => { actions.resetProgress(); renderReset(); msg.textContent = 'Progress cleared.'; } }, 'Yes, delete my progress'),
          h('button', { type: 'button', class: 'btn', onClick: renderReset }, 'Cancel')));
    } }, 'Reset progress…'));
  }
  renderReset();

  function update() {
    const st = store.get();
    storageNote.hidden = st.storageOk;
    const stats = progressStats(index, st.progress);
    clear(overall);
    overall.append(h('h2', { id: 'pg-overall' }, 'Overall'),
      h('p', { class: 'big' }, `${stats.stations.done} of ${stats.stations.total} stations done`, stats.stations.inProgress ? ` · ${stats.stations.inProgress} in progress` : ''),
      h('progress', { max: String(stats.stations.total), value: String(stats.stations.done), 'aria-label': 'Stations done' }),
      h('p', { class: 'muted small' }, `Project milestones done: ${stats.milestones.done} of ${stats.milestones.total}. Shared stations count once and show up on every line that contains them.`));
    clear(lines);
    lines.append(h('h2', { id: 'pg-lines' }, 'By line (core stations)'),
      h('ul', { class: 'line-progress' }, stats.lines.map((ls) => {
        const l = index.lineById.get(ls.lineId);
        return h('li', { style: `--c: var(--line-${l.id})` }, h('div', { class: 'lp-head' }, lineChip(app, l.id), h('span', null, `${ls.coreDone} of ${ls.coreTotal} core stations`, ls.inProgress ? ` · ${ls.inProgress} in progress` : '')),
          h('progress', { max: String(ls.coreTotal), value: String(ls.coreDone), 'aria-label': `${l.name} core stations done` }));
      })));
    const sm = statusMap(st.progress);
    clear(byStatus);
    byStatus.append(h('h2', { id: 'pg-status' }, 'Your stations'));
    let any = false;
    for (const status of ['in-progress', 'completed', 'already-know']) {
      const ids = content.stations.filter((s) => sm[s.id] === status).map((s) => s.id);
      if (!ids.length) continue;
      any = true;
      byStatus.append(h('h3', null, `${STATUS_LABELS[status]} (${ids.length})`), h('ul', { class: 'link-list cols' }, ids.map((id) => h('li', null, stationLink(app, id)))));
    }
    if (!any) byStatus.append(h('p', { class: 'muted' }, 'Nothing yet. Open the map, pick a station and set your status.'), h('p', null, h('a', { class: 'btn', href: '#/explore' }, 'Explore the map')));
  }
  update();
  return { update, focusTitle: () => h1.focus({ preventScroll: true }), destroy() {} };
}
