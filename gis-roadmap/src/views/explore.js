// Explore: the metro map (or an accessible list), search, filters, line legend and station details.

import { h, clear } from '../ui/dom.js';
import { createMetroMap } from '../ui/map.js';
import { stationDetail, lineChip, statusBadge } from '../ui/panel.js';
import { searchStations, filterStations } from '../lib/search.js';
import { statusMap, progressStats } from '../lib/progress.js';
import { DIFFICULTY_LABELS, ECOSYSTEM_LABELS, STATUS_LABELS, formatHours } from '../lib/format.js';
import { STATUSES, DIFFICULTIES, STATION_ECOSYSTEMS } from '../lib/schema.js';

const isNarrow = () => window.matchMedia && window.matchMedia('(max-width: 720px)').matches;

export function mountExplore(container, app) {
  const { index, content, store, actions, searchIndex } = app;
  let map = null;
  let lastPanelKey = null;
  let mode = null;

  // ---- static structure ------------------------------------------------------------------
  const h1 = h('h1', { tabindex: '-1', class: 'view-title' }, 'Explore the map');
  const intro = h('p', { class: 'lede compact' }, 'Every station is a skill, every line a career direction. Big circles are interchanges: skills shared between lines.');

  const searchInput = h('input', {
    type: 'search', id: 'station-search', class: 'search-input', placeholder: 'Search skills, e.g. SQL, NDVI, PostGIS…', autocomplete: 'off',
    'aria-describedby': 'search-status', onInput: (e) => actions.setUi({ query: e.target.value }),
    onKeydown: (e) => {
      if (e.key === 'Escape' && searchInput.value) { searchInput.value = ''; actions.setUi({ query: '' }); }
      if (e.key === 'Enter') { const first = resultsBox.querySelector('button'); if (first) first.click(); }
    },
  });
  const searchStatus = h('p', { id: 'search-status', class: 'sr-only', 'aria-live': 'polite' });
  const resultsBox = h('ul', { class: 'search-results', id: 'search-results', 'aria-label': 'Search results' });

  const selects = {};
  const mkSelect = (key, label, options) => {
    const sel = h('select', { id: `f-${key}`, onChange: (e) => { const v = e.target.value; actions.setUi({ filters: { ...store.get().ui.filters, [key]: v || undefined } }); } },
      h('option', { value: '' }, 'Any'), options.map(([v, t]) => h('option', { value: v }, t)));
    selects[key] = sel;
    return h('label', { class: 'field', for: `f-${key}` }, h('span', null, label), sel);
  };
  const filtersBox = h('details', { class: 'filters' },
    h('summary', null, 'Filters'),
    h('div', { class: 'filter-grid' },
      mkSelect('lineId', 'Line', content.lines.map((l) => [l.id, `${l.id} ${l.name}`])),
      mkSelect('difficulty', 'Level', DIFFICULTIES.map((d) => [d, DIFFICULTY_LABELS[d]])),
      mkSelect('ecosystem', 'Ecosystem', STATION_ECOSYSTEMS.map((d) => [d, ECOSYSTEM_LABELS[d]])),
      mkSelect('status', 'My status', STATUSES.map((d) => [d, STATUS_LABELS[d]])),
      mkSelect('priority', 'Importance', [['core', 'Core'], ['optional', 'Optional']]),
      h('button', { type: 'button', class: 'btn', onClick: () => { for (const s of Object.values(selects)) s.value = ''; actions.setUi({ filters: {}, query: '' }); searchInput.value = ''; } }, 'Clear filters and search')));

  const modeMap = h('button', { type: 'button', class: 'seg-btn', onClick: () => setMode('map') }, 'Map');
  const modeList = h('button', { type: 'button', class: 'seg-btn', onClick: () => setMode('list') }, 'List');
  const modeToggle = h('div', { class: 'seg-toggle', role: 'group', 'aria-label': 'View' }, modeMap, modeList);

  const legend = h('div', { class: 'legend', role: 'group', 'aria-label': 'Lines: choose one to highlight it' });
  const statusLegend = h('ul', { class: 'status-legend', 'aria-label': 'Station status symbols' },
    ['not-started', 'in-progress', 'completed', 'already-know'].map((s) => h('li', null, statusIcon(s), STATUS_LABELS[s])),
    h('li', null, h('svg:svg', { class: 'legend-icon', viewBox: '-12 -12 24 24', 'aria-hidden': 'true' }, h('svg:circle', { r: 9, class: 'lg-ring lg-inter' })), 'Interchange (shared skill)'));

  const mapSlot = h('div', { class: 'map-slot' });
  const listSlot = h('div', { class: 'list-slot' });
  const detail = h('aside', { class: 'detail-col', 'aria-label': 'Station details' });
  const main = h('div', { class: 'explore-main' }, h('div', { class: 'map-col' }, mapSlot, listSlot), detail);

  container.append(h('div', { class: 'explore-head' }, h1, intro),
    h('div', { class: 'explore-bar' },
      h('div', { class: 'search-box' }, h('label', { for: 'station-search', class: 'sr-only' }, 'Search skills'), searchInput, searchStatus),
      modeToggle, filtersBox),
    resultsBox, legend, main, statusLegend);

  function statusIcon(st) {
    return h('svg:svg', { class: 'legend-icon', viewBox: '-12 -12 24 24', 'aria-hidden': 'true' },
      h('svg:circle', { r: 8, class: `lg-ring lg-${st}` }),
      st === 'in-progress' ? h('svg:path', { d: 'M0 -5.8A5.8 5.8 0 0 0 0 5.8z', class: 'lg-half' }) : null,
      st === 'completed' || st === 'already-know' ? h('svg:path', { d: 'M-3.4 0.2L-0.8 2.9L3.8 -2.7', class: `lg-check lg-check-${st}` }) : null);
  }

  // ---- helpers ------------------------------------------------------------------------------
  function currentMode() {
    const st = store.get();
    return st.ui.listMode || st.progress.preferences.view || (isNarrow() ? 'list' : 'map');
  }
  function setMode(m) {
    actions.setUi({ listMode: m });
    actions.setPrefs({ view: m });
  }
  function selectedId() {
    const id = store.get().route.params.station;
    return id && index.stationById.has(id) ? id : null;
  }
  function highlightLine() {
    const l = store.get().route.params.line;
    return l && index.lineById.has(l) ? l : null;
  }
  function matchSet() {
    const { ui, progress } = store.get();
    const hasFilters = Object.values(ui.filters).some(Boolean);
    const q = (ui.query || '').trim();
    if (!hasFilters && !q) return null;
    let stations = content.stations;
    if (q) {
      const found = new Map(searchStations(searchIndex, q).map((r) => [r.id, r.score]));
      stations = stations.filter((s) => found.has(s.id));
    }
    if (hasFilters) stations = filterStations(index, stations, ui.filters, statusMap(progress));
    return new Set(stations.map((s) => s.id));
  }

  function renderLegend() {
    const sel = highlightLine();
    const stats = progressStats(index, store.get().progress);
    clear(legend);
    for (const l of content.lines) {
      const ls = stats.lines.find((x) => x.lineId === l.id);
      legend.appendChild(h('button', {
        type: 'button', class: 'legend-btn', style: `--c: var(--line-${l.id})`, 'aria-pressed': sel === l.id ? 'true' : 'false',
        title: l.destination,
        onClick: () => {
          const r = store.get().route;
          const params = { ...r.params };
          if (sel === l.id) delete params.line; else params.line = l.id;
          actions.navigate('explore', params, { replace: true });
        },
      }, h('span', { class: 'dot', 'aria-hidden': 'true' }), h('span', { class: 'lg-name' }, `${l.id} ${l.shortName}`), h('span', { class: 'lg-prog' }, `${ls.coreDone}/${ls.coreTotal}`),
      h('span', { class: 'sr-only' }, ` core stations completed`)));
    }
  }

  function renderResults(matches) {
    const q = (store.get().ui.query || '').trim();
    clear(resultsBox);
    if (!q) { searchStatus.textContent = ''; resultsBox.hidden = true; return; }
    const found = searchStations(searchIndex, q);
    const subset = matches ? found.filter((r) => matches.has(r.id)) : found;
    searchStatus.textContent = `${subset.length} result${subset.length === 1 ? '' : 's'}`;
    resultsBox.hidden = false;
    if (!subset.length) { resultsBox.appendChild(h('li', { class: 'muted' }, 'No skill matches. Try a tool name, a task or a station id such as E03.')); return; }
    for (const r of subset.slice(0, 8)) {
      const s = index.stationById.get(r.id);
      resultsBox.appendChild(h('li', null, h('button', { type: 'button', class: 'result-btn', onClick: () => { actions.selectStation(s.id); if (map) map.focusStation(s.id); } },
        h('span', { class: 'id' }, s.id), ' ', h('strong', null, s.name), h('span', { class: 'muted' }, ` — ${s.lineIds.join(', ')}`))));
    }
    if (subset.length > 8) resultsBox.appendChild(h('li', { class: 'muted' }, `+${subset.length - 8} more (highlighted on the map / in the list)`));
  }

  function renderList(matches, selected) {
    clear(listSlot);
    const statuses = statusMap(store.get().progress);
    const hl = highlightLine();
    for (const l of content.lines) {
      if (hl && l.id !== hl) continue;
      const rows = l.orderedStationIds.filter((id) => !matches || matches.has(id));
      if (!rows.length) continue;
      const core = new Set(l.coreStationIds);
      listSlot.appendChild(h('section', { class: 'list-line', style: `--c: var(--line-${l.id})`, 'aria-labelledby': `ll-${l.id}` },
        h('h2', { id: `ll-${l.id}` }, h('span', { class: 'dot', 'aria-hidden': 'true' }), `${l.id} — ${l.name}`),
        h('p', { class: 'muted' }, l.description),
        h('ol', { class: 'station-list' }, rows.map((id) => {
          const s = index.stationById.get(id);
          const st = statuses[id] || 'not-started';
          return h('li', null, h('button', { type: 'button', class: `station-row${id === selected ? ' is-selected' : ''}`, 'aria-pressed': id === selected ? 'true' : 'false', onClick: () => actions.selectStation(id) },
            h('span', { class: `st-dot st-${st}`, 'aria-hidden': 'true' }),
            h('span', { class: 'id' }, id), h('span', { class: 'nm' }, s.name),
            h('span', { class: 'meta' }, core.has(id) ? 'core' : 'optional', s.lineIds.length > 1 ? ' · shared' : '', ` · ${formatHours(s.effortHours)}`),
            h('span', { class: 'sr-only' }, `, ${STATUS_LABELS[st]}`)));
        }))));
    }
    if (!listSlot.firstChild) listSlot.appendChild(h('p', { class: 'notice' }, 'No stations match the current search and filters.'));
  }

  function renderDetail(selected, force) {
    const prefs = store.get().progress.preferences;
    const key = `${selected}|${prefs.showUnreviewed ? 1 : 0}|${prefs.ecosystem || ''}`;
    if (!force && key === lastPanelKey) { syncPanelStatus(selected); return; }
    const hadFocusInside = detail.contains(document.activeElement);
    lastPanelKey = key;
    clear(detail);
    detail.classList.toggle('open', !!selected);
    document.body.classList.toggle('sheet-open', !!selected && isNarrow());
    if (!selected) {
      detail.appendChild(h('div', { class: 'detail-empty' },
        h('h2', null, 'Station details'),
        h('p', null, 'Select a station on the map or in the list to see what it needs, where to learn it and a practice challenge.'),
        h('p', { class: 'muted' }, 'Tip: with the map focused, use the arrow keys to move between stations and Enter to open one.')));
      return;
    }
    detail.appendChild(stationDetail(app, selected, { headingLevel: 2, onClose: () => { actions.selectStation(null); if (map) map.focusFirst(); } }));
    detail.scrollTop = 0;
    if (hadFocusInside || userSelected) {
      const hd = detail.querySelector('h2');
      if (hd) hd.focus({ preventScroll: true });
    }
    userSelected = false;
  }
  let userSelected = false;
  function syncPanelStatus(selected) {
    if (!selected) return;
    const cur = (store.get().progress.stations[selected] || {}).status || 'not-started';
    for (const input of detail.querySelectorAll('.status-control input')) input.checked = input.value === cur;
    const badge = detail.querySelector('.sd-head .status-badge');
    if (badge) badge.replaceWith(statusBadge(cur));
  }

  function ensureSlots() {
    const m = currentMode();
    if (m === mode) return;
    mode = m;
    modeMap.setAttribute('aria-pressed', m === 'map' ? 'true' : 'false');
    modeList.setAttribute('aria-pressed', m === 'list' ? 'true' : 'false');
    mapSlot.hidden = m !== 'map';
    listSlot.hidden = m !== 'list';
    main.classList.toggle('mode-list', m === 'list');
    if (m === 'map' && !map) {
      map = createMetroMap(app, { onSelect: (id) => { userSelected = !!id; actions.selectStation(id); } });
      mapSlot.appendChild(map.el);
    }
    if (m === 'map' && map) requestAnimationFrame(() => map.resize());
  }

  let lastSelected;
  function update() {
    ensureSlots();
    const st = store.get();
    const selected = selectedId();
    const matches = matchSet();
    const hl = highlightLine();
    // sync control values with state (e.g. after "clear" or deep links)
    for (const [k, sel] of Object.entries(selects)) { const v = st.ui.filters[k] || ''; if (sel.value !== v) sel.value = v; }
    if (searchInput.value !== (st.ui.query || '')) searchInput.value = st.ui.query || '';
    renderLegend();
    renderResults(matches);
    if (mode === 'map' && map) map.update({ statuses: statusMap(st.progress), selected, highlightLine: hl, matches });
    if (mode === 'list') renderList(matches, selected);
    renderDetail(selected, false);
    if (selected && selected !== lastSelected && mode === 'map' && map && !userSelected) map.focusStation(selected, { minZoom: 0.8 });
    lastSelected = selected;
  }

  update();
  return {
    update,
    focusTitle: () => h1.focus({ preventScroll: true }),
    destroy() { if (map) map.destroy(); document.body.classList.remove('sheet-open'); },
  };
}
