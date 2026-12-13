// Build a Project: portfolio milestones P01–P07 and one capstone per line. Progress is stored locally.

import { h } from '../ui/dom.js';
import { stationLink, lineChip } from '../ui/panel.js';

export function mountProject(container, app) {
  const { index, content, store, actions } = app;
  const proj = content.projects;
  const h1 = h('h1', { tabindex: '-1', class: 'view-title' }, 'Build a project');
  const lede = h('p', { class: 'lede' }, 'Learn by building one portfolio project, step by step. Choose any area you care about — a city, a valley, a coastline. No location access, accounts or live data calls are needed.');

  const cityInput = h('input', { type: 'text', id: 'pj-city', maxlength: '80', autocomplete: 'off', placeholder: 'e.g. my home town or a region (optional)', onInput: (e) => actions.setPrefs({ city: e.target.value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 80).trim() || undefined }) });
  const cityBox = h('div', { class: 'card' },
    h('div', { class: 'field' }, h('label', { for: 'pj-city' }, 'Your area of interest'), cityInput,
      h('p', { class: 'muted small' }, 'Stored only in this browser. Use rural regions too. If local data is missing, use the bundled synthetic fixtures or a public alternative.')),
    h('p', { class: 'muted small' }, proj.notes));
  const summary = h('p', { class: 'muted', 'aria-live': 'polite' });
  const milestoneList = h('ol', { class: 'milestones' });
  const capList = h('ul', { class: 'milestones capstones' });
  container.append(h1, lede, cityBox, summary,
    h('h2', null, 'Portfolio milestones'), milestoneList,
    h('h2', null, 'Capstone for your line'), h('p', { class: 'muted' }, 'A capstone closes a line. You do not need to become a full-stack developer to finish one.'), capList);

  function stationNote(m) {
    const ids = m.stationIds.map((id) => stationLink(app, id, { withName: false }));
    const joined = ids.flatMap((x, i) => (i ? [m.stationMode === 'any' ? ' or ' : ', ', x] : [x]));
    return h('p', { class: 'muted small' }, m.stationMode === 'any' ? 'Stations (any one): ' : 'Stations: ', joined);
  }
  function card(m, done, kind) {
    const cid = `ms-${m.id}`;
    return h('li', { class: `milestone card${done ? ' done' : ''}${m.optional ? ' optional' : ''}` },
      h('div', { class: 'ms-head' },
        h('input', { type: 'checkbox', id: cid, checked: !!done, onChange: (e) => actions.setMilestone(m.id, e.target.checked) }),
        h('label', { for: cid }, h('span', { class: 'id' }, m.id), ' ', h('strong', null, m.title), m.optional ? h('span', { class: 'chip small' }, 'optional branch') : null, kind === 'cap' ? lineChip(app, m.lineId) : null)),
      h('p', null, m.summary),
      stationNote(m),
      h('details', null, h('summary', null, 'Deliverables and self-check'),
        h('p', { class: 'sub' }, 'Deliverables'), h('ul', null, m.deliverables.map((x) => h('li', null, x))),
        h('p', { class: 'sub' }, kind === 'cap' ? 'Success criteria' : 'Self-check'), h('ul', null, (kind === 'cap' ? m.successCriteria : m.selfCheck).map((x) => h('li', null, x))),
        m.datasetIds.length ? h('p', { class: 'muted small' }, 'Data: ', m.datasetIds.map((d) => (index.datasetById.get(d) || { name: d }).name).join(', ')) : null));
  }

  function update() {
    const prefs = store.get().progress.preferences;
    const done = store.get().progress.projectMilestones;
    if (document.activeElement !== cityInput) cityInput.value = prefs.city || '';
    const total = proj.milestones.filter((m) => !m.optional).length;
    const have = proj.milestones.filter((m) => !m.optional && done[m.id]).length;
    summary.textContent = `${have} of ${total} core milestones done${prefs.city ? ` for ${prefs.city}` : ''}.`;
    const focusedId = document.activeElement && document.activeElement.id;
    milestoneList.textContent = '';
    for (const m of proj.milestones) milestoneList.appendChild(card(m, done[m.id], 'ms'));
    capList.textContent = '';
    const goal = prefs.goal && index.goalById.get(prefs.goal);
    const caps = proj.capstones.slice().sort((a, b) => (goal ? (b.id === goal.capstoneId) - (a.id === goal.capstoneId) : 0) || (a.id < b.id ? -1 : 1));
    for (const c of caps) capList.appendChild(card(c, done[c.id], 'cap'));
    if (focusedId && focusedId.startsWith('ms-')) { const el = document.getElementById(focusedId); if (el) el.focus({ preventScroll: true }); }
  }
  update();
  return { update, focusTitle: () => h1.focus({ preventScroll: true }), destroy() {} };
}
