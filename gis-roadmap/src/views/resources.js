// Resources: the verified catalogue, filterable, with the stations that use each resource.

import { h, rebuild, extLink } from '../ui/dom.js';
import { resourceList, stationLink } from '../ui/panel.js';
import { ACCESS_LABELS, DIFFICULTY_LABELS } from '../lib/format.js';
import { normalizeText, tokenize } from '../lib/search.js';
import { RESOURCE_TYPES, DIFFICULTIES } from '../lib/schema.js';

export function mountResources(container, app) {
  const { index, content, store, actions } = app;
  const usedBy = new Map();
  for (const s of content.stations) for (const rr of s.resourceRefs) {
    if (!usedBy.has(rr.resourceId)) usedBy.set(rr.resourceId, []);
    usedBy.get(rr.resourceId).push({ stationId: s.id, role: rr.role });
  }
  const f = { q: '', type: '', difficulty: '', freeOnly: false, lineId: '' };

  const h1 = h('h1', { tabindex: '-1', class: 'view-title' }, 'Resources');
  const lede = h('p', { class: 'lede' }, 'Free-first learning material, chosen per station. Each entry shows who publishes it, what access it needs and when it was last checked. Only sources that have been checked are recommended.');
  const stationBox = h('section', { class: 'card station-resources' });
  const sel = (id, label, opts) => h('label', { class: 'field', for: id }, h('span', null, label),
    h('select', { id, onChange: (e) => { f[id.replace('rs-', '')] = e.target.value; render(); } }, h('option', { value: '' }, 'Any'), opts.map(([v, t]) => h('option', { value: v }, t))));
  const form = h('form', { class: 'filter-row', onSubmit: (e) => e.preventDefault(), role: 'search', 'aria-label': 'Filter resources' },
    h('label', { class: 'field grow', for: 'rs-q' }, h('span', null, 'Search'), h('input', { type: 'search', id: 'rs-q', placeholder: 'Title, publisher or topic', onInput: (e) => { f.q = e.target.value; render(); } })),
    sel('rs-lineId', 'Line', content.lines.map((l) => [l.id, `${l.id} ${l.shortName}`])),
    sel('rs-type', 'Type', RESOURCE_TYPES.map((t) => [t, t])),
    sel('rs-difficulty', 'Level', DIFFICULTIES.map((d) => [d, DIFFICULTY_LABELS[d]])),
    h('label', { class: 'check inline' }, h('input', { type: 'checkbox', onChange: (e) => { f.freeOnly = e.target.checked; render(); } }), 'Free to read only'));
  const status = h('p', { class: 'muted', 'aria-live': 'polite' });
  const list = h('div', { class: 'resource-catalogue' });
  const reviewToggle = h('p', { class: 'muted' });
  container.append(h1, lede, stationBox, form, status, list, reviewToggle);

  function matches(r) {
    if (f.type && r.type !== f.type) return false;
    if (f.difficulty && r.difficulty !== f.difficulty) return false;
    if (f.freeOnly && !(r.access === 'free' || r.access === 'free-registration')) return false;
    if (f.lineId && !(usedBy.get(r.id) || []).some((u) => index.stationById.get(u.stationId).lineIds.includes(f.lineId))) return false;
    if (f.q.trim()) {
      const hay = normalizeText([r.title, r.publisher, r.summary, r.tags.join(' ')].join(' '));
      if (!tokenize(f.q).every((t) => hay.includes(t))) return false;
    }
    return true;
  }

  function render() {
    const prefs = store.get().progress.preferences;
    const show = (r) => r.verification === 'verified' || (prefs.showUnreviewed && r.verification === 'needs-review');
    const all = content.resources.filter(matches);
    const visible = all.filter(show);
    const hidden = all.filter((r) => r.verification === 'needs-review').length;
    status.textContent = `${visible.length} resource${visible.length === 1 ? '' : 's'} shown.`;
    rebuild(list, (box) => {
      box.appendChild(h('ul', { class: 'resource-list wide' }, visible.map((r) => {
        const users = (usedBy.get(r.id) || []);
        return h('li', { class: `resource-card${r.verification !== 'verified' ? ' needs-review' : ''}` },
          h('div', { class: 'res-head' }, h('span', { class: 'chip' }, r.type), r.verification !== 'verified' ? h('span', { class: 'chip warn' }, 'Not yet reviewed') : null),
          h('div', { class: 'res-title' }, extLink(r.url, r.title)),
          h('div', { class: 'res-meta' }, `${r.publisher} · ${DIFFICULTY_LABELS[r.difficulty]} · ${ACCESS_LABELS[r.access]}`),
          h('p', { class: 'res-summary' }, r.summary),
          r.licenseNotes ? h('p', { class: 'res-note' }, h('strong', null, 'Licence: '), r.licenseNotes) : null,
          h('p', { class: 'res-used' }, 'Used at: ', users.map((u, i) => [i ? ', ' : '', stationLink(app, u.stationId, { withName: false })])));
      })));
      if (!visible.length) box.appendChild(h('p', { class: 'notice' }, 'No resource matches these filters.'));
    });
    clearChildren(reviewToggle);
    if (hidden && !prefs.showUnreviewed) reviewToggle.append(`${hidden} candidate source${hidden === 1 ? ' is' : 's are'} waiting for review and hidden. `, h('button', { type: 'button', class: 'link-btn', onClick: () => actions.setPrefs({ showUnreviewed: true }) }, 'Show them anyway'));
    if (prefs.showUnreviewed) reviewToggle.append('Showing unreviewed candidates, flagged on each card. ', h('button', { type: 'button', class: 'link-btn', onClick: () => actions.setPrefs({ showUnreviewed: false }) }, 'Hide them'));
  }
  function clearChildren(el) { while (el.firstChild) el.removeChild(el.firstChild); }

  function renderStation() {
    clearChildren(stationBox);
    const id = store.get().route.params.station;
    const s = id && index.stationById.get(id);
    stationBox.hidden = !s;
    if (!s) return;
    stationBox.append(h('h2', null, `For ${s.id} ${s.name}`),
      h('p', { class: 'muted' }, s.summary),
      resourceList(app, s.id),
      h('p', null, h('a', { href: `#/explore?station=${s.id}` }, 'Back to the station'), ' · ', h('a', { href: '#/resources' }, 'Show all resources')));
  }

  let lastKey = '';
  function update() {
    const st = store.get();
    const key = `${st.route.params.station || ''}|${st.progress.preferences.showUnreviewed ? 1 : 0}|${st.progress.preferences.ecosystem || ''}`;
    if (key !== lastKey) { lastKey = key; renderStation(); }
    render();
  }
  update();
  return { update, focusTitle: () => h1.focus({ preventScroll: true }), destroy() {} };
}
