// Station detail panel + shared small UI parts (line chips, status control, resource cards).

import { h, extLink, nextId } from './dom.js';
import { pickResources } from '../lib/planner.js';
import { STATUSES } from '../lib/schema.js';
import { STATUS_LABELS, DIFFICULTY_LABELS, ACCESS_LABELS, ECOSYSTEM_LABELS, formatHours } from '../lib/format.js';
import { datasetsOf } from '../lib/content.js';

export function lineChip(app, lineId, { suffix = '' } = {}) {
  const l = app.index.lineById.get(lineId);
  return h('span', { class: 'chip line-chip', style: `--c: var(--line-${lineId})`, title: l.name }, h('span', { class: 'dot', 'aria-hidden': 'true' }), `${lineId} ${l.shortName}`, suffix);
}

export function statusBadge(status) {
  return h('span', { class: `status-badge st-${status}` }, h('span', { class: 'st-icon', 'aria-hidden': 'true' }), STATUS_LABELS[status]);
}

export function stationLink(app, id, { withName = true } = {}) {
  const s = app.index.stationById.get(id);
  if (!s) return h('span', null, id);
  const st = app.store.get().progress.stations[id];
  return h('a', { class: 'station-link', href: `#/explore?station=${id}`, onClick: (e) => { e.preventDefault(); app.actions.selectStation(id); } },
    h('span', { class: 'id' }, id), withName ? ` ${s.name}` : '', st ? h('span', { class: 'sr-only' }, ` (${STATUS_LABELS[st.status]})`) : null);
}

export function statusControl(app, stationId) {
  const cur = (app.store.get().progress.stations[stationId] || {}).status || 'not-started';
  const name = nextId('status');
  return h('fieldset', { class: 'status-control' },
    h('legend', null, 'Your status'),
    h('div', { class: 'seg-radio' }, STATUSES.map((st) => {
      const id = nextId('st');
      return h('span', { class: 'seg-item' },
        h('input', { type: 'radio', name, id, value: st, checked: st === cur, onChange: () => app.actions.setStatus(stationId, st) }),
        h('label', { for: id, class: `st-${st}` }, STATUS_LABELS[st]));
    })));
}

export function resourceCard(app, item) {
  const r = item.resource;
  const roleLabel = { 'start-here': 'Start here', practice: 'Practice', reference: 'Reference', alternative: 'Alternative' }[item.role];
  return h('li', { class: `resource-card${item.needsReview ? ' needs-review' : ''}` },
    h('div', { class: 'res-head' },
      h('span', { class: `role role-${item.role}` }, roleLabel),
      item.needsReview ? h('span', { class: 'chip warn' }, 'Not yet reviewed') : null),
    h('div', { class: 'res-title' }, extLink(r.url, r.title)),
    h('div', { class: 'res-meta' }, `${r.publisher} · ${r.type} · ${r.difficulty} · ${ACCESS_LABELS[r.access]}${r.language && r.language !== 'en' ? ' · ' + r.language : ''}`),
    h('p', { class: 'res-summary' }, r.summary),
    item.lesson ? h('p', { class: 'res-lesson' }, 'Focus: ', item.lesson) : null,
    r.licenseNotes ? h('p', { class: 'res-note' }, h('strong', null, 'Licence: '), r.licenseNotes) : null);
}

export function resourceList(app, stationId) {
  const prefs = app.store.get().progress.preferences;
  const picked = pickResources(app.index, stationId, { ecosystem: prefs.ecosystem, includeUnverified: !!prefs.showUnreviewed });
  const box = h('div', { class: 'resources' });
  if (picked.empty) {
    box.appendChild(h('p', { class: 'notice' }, 'Resources for this station are still being reviewed. Nothing is recommended until a source has been checked.'));
  } else {
    box.appendChild(h('ul', { class: 'resource-list' }, picked.items.map((it) => resourceCard(app, it))));
  }
  if (picked.hiddenUnverified > 0) {
    box.appendChild(h('p', { class: 'muted' }, `${picked.hiddenUnverified} more candidate${picked.hiddenUnverified === 1 ? ' is' : 's are'} waiting for review and hidden. `,
      h('button', { type: 'button', class: 'link-btn', onClick: () => app.actions.setPrefs({ showUnreviewed: true }) }, 'Show unreviewed candidates')));
  }
  if (prefs.showUnreviewed) {
    box.appendChild(h('p', { class: 'muted' }, 'Unreviewed candidates are visible. ',
      h('button', { type: 'button', class: 'link-btn', onClick: () => app.actions.setPrefs({ showUnreviewed: false }) }, 'Hide them again')));
  }
  if (picked.unavailable > 0) box.appendChild(h('p', { class: 'muted' }, `${picked.unavailable} listed source${picked.unavailable === 1 ? ' is' : 's are'} currently unavailable and not recommended.`));
  return box;
}

function datasetItem(app, d) {
  const prov = d.provider && d.provider.url ? extLink(d.provider.url, d.provider.name) : null;
  const files = (d.files || []).filter((f) => /^datasets\/[A-Za-z0-9_./-]+$/.test(f));
  return h('li', null, h('strong', null, d.name), d.kind === 'synthetic' ? ' (synthetic, bundled with this project)' : '', ' — ', d.summary,
    prov ? h('span', null, ' Source: ', prov, '.') : null,
    h('details', { class: 'ds-details' }, h('summary', null, 'Terms, attribution and files'),
      h('p', null, h('strong', null, 'Terms: '), d.terms),
      d.attribution ? h('p', null, h('strong', null, 'Attribution: '), d.attribution) : null,
      d.accessNotes ? h('p', null, h('strong', null, 'Access: '), d.accessNotes) : null,
      d.caveats && d.caveats.length ? h('ul', null, d.caveats.map((c) => h('li', null, c))) : null,
      files.length ? h('ul', { class: 'file-list' }, files.map((f) => h('li', null, h('a', { href: f, download: '' }, f.replace(/^datasets\//, ''))))) : null));
}

export function stationDetail(app, stationId, { headingLevel = 2, onClose } = {}) {
  const { index } = app;
  const s = index.stationById.get(stationId);
  if (!s) return h('p', null, 'Unknown station.');
  const H = `h${headingLevel}`;
  const H3 = `h${Math.min(6, headingLevel + 1)}`;
  const st = (app.store.get().progress.stations[stationId] || {}).status || 'not-started';
  const root = h('article', { class: 'station-detail', 'aria-labelledby': `sd-${stationId}` });
  root.appendChild(h('header', { class: 'sd-head' },
    h('div', { class: 'sd-title-row' },
      h(H, { id: `sd-${stationId}`, tabindex: '-1' }, h('span', { class: 'id' }, s.id), ' ', s.name),
      onClose ? h('button', { type: 'button', class: 'icon-btn close-btn', 'aria-label': 'Close details', onClick: onClose }, '×') : null),
    h('div', { class: 'chips' }, s.lineIds.map((l) => {
      const core = index.coreOn.get(s.id), opt = index.optionalOn.get(s.id);
      return lineChip(app, l, { suffix: core && core.has(l) ? ' · core' : opt && opt.has(l) ? ' · optional' : '' });
    })),
    h('div', { class: 'chips' },
      h('span', { class: 'chip' }, DIFFICULTY_LABELS[s.difficulty]),
      h('span', { class: 'chip', title: 'Rough hands-on learning time, not a promise' }, `≈ ${formatHours(s.effortHours)}`),
      s.ecosystem.map((e) => h('span', { class: `chip eco-${e}` }, ECOSYSTEM_LABELS[e])),
      statusBadge(st))));
  root.appendChild(statusControl(app, stationId));
  root.appendChild(h('p', { class: 'sd-summary' }, s.summary));
  root.appendChild(h(H3, null, 'Why it matters'));
  root.appendChild(h('p', null, s.whyItMatters));
  root.appendChild(h(H3, null, 'After this station you can'));
  root.appendChild(h('ul', null, s.objectives.map((o) => h('li', null, o))));

  const pre = s.prerequisites;
  root.appendChild(h(H3, null, 'Prerequisites'));
  root.appendChild(pre.length
    ? h('ul', { class: 'link-list' }, pre.map((p) => h('li', null, stationLink(app, p), index.stationById.get(p).lineIds[0] !== s.lineIds[0] && !s.lineIds.includes(index.stationById.get(p).lineIds[0]) ? h('span', { class: 'muted' }, ` (line ${index.stationById.get(p).lineIds[0]})`) : null)))
    : h('p', { class: 'muted' }, 'None — you can start here.'));
  if (s.recommendedBackground.length) {
    root.appendChild(h(H3, null, 'Helpful background (not required)'));
    root.appendChild(h('ul', { class: 'link-list' }, s.recommendedBackground.map((p) => h('li', null, stationLink(app, p)))));
  }
  const deps = index.dependents.get(s.id) || [];
  if (deps.length) {
    root.appendChild(h(H3, null, 'Unlocks'));
    root.appendChild(h('ul', { class: 'link-list' }, deps.map((p) => h('li', null, stationLink(app, p)))));
  }

  root.appendChild(h(H3, null, 'Where to learn'));
  root.appendChild(resourceList(app, stationId));

  const c = s.challenge;
  root.appendChild(h(H3, null, 'Practice challenge'));
  root.appendChild(h('div', { class: 'challenge' },
    h('p', null, h('strong', null, c.title)),
    h('p', null, c.instructions),
    h('p', { class: 'sub' }, 'Deliverables'), h('ul', null, c.deliverables.map((x) => h('li', null, x))),
    h('p', { class: 'sub' }, 'Self-check'), h('ul', null, c.successCriteria.map((x) => h('li', null, x))),
    c.datasetIds.length ? h('p', { class: 'sub' }, 'Data') : null,
    c.datasetIds.length ? h('ul', null, datasetsOf(index, s).map((d) => datasetItem(app, d))) : null));

  if (s.fieldNote && s.fieldNote.status === 'approved') {
    root.appendChild(h(H3, null, 'Field note'));
    root.appendChild(h('blockquote', { class: 'field-note' }, s.fieldNote.text, s.fieldNote.author ? h('footer', null, '— ', s.fieldNote.author) : null));
  }
  root.appendChild(h('p', { class: 'muted small' }, 'Time estimates are rough hands-on ranges for a motivated learner, not promises.'));
  return root;
}
