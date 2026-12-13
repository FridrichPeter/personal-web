// Application state and actions (no DOM building here except the theme attribute).

import { createStore } from './state/store.js';
import { buildIndex } from './lib/content.js';
import { buildSearchIndex } from './lib/search.js';
import { parseHash, buildHash } from './lib/route-url.js';
import {
  loadProgress, saveProgress, clearProgress, setStationStatus, setMilestone, setPreferences,
  combineProgress, emptyProgress, statusMap,
} from './lib/progress.js';
import { STATUS_LABELS } from './lib/format.js';
import { announce } from './ui/dom.js';

function safeStorage() {
  try {
    const s = window.localStorage;
    const probe = '__gm_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch (e) {
    return null;
  }
}

export function createApp(content) {
  const index = buildIndex(content);
  const searchIndex = buildSearchIndex(index);
  const storage = safeStorage();
  const ctx = () => ({
    stationIds: new Set(content.stations.map((s) => s.id)),
    milestoneIds: new Set([...content.projects.milestones, ...content.projects.capstones].map((m) => m.id)),
    contentVersion: content.meta.contentVersion,
    now: new Date().toISOString(),
  });
  const loaded = loadProgress(storage, ctx());
  const store = createStore({
    route: parseHash(window.location.hash),
    progress: loaded.data,
    storageOk: !!storage,
    loadWarnings: loaded.warnings,
    ui: { listMode: null, query: '', filters: {}, highlightLine: null },
  });

  const persist = (progress) => {
    const ok = storage ? saveProgress(storage, progress) : false;
    if (ok !== store.get().storageOk) store.set({ storageOk: ok });
  };

  const actions = {
    navigate(view, params = {}, { replace = false } = {}) {
      const hash = buildHash(view, params);
      if (replace) {
        window.history.replaceState(null, '', hash);
        store.set({ route: parseHash(hash) });
      } else if (window.location.hash === hash) {
        store.set({ route: parseHash(hash) });
      } else {
        window.location.hash = hash;
      }
    },
    selectStation(id, { replace = false } = {}) {
      const r = store.get().route;
      const params = { ...r.params };
      if (id) params.station = id; else delete params.station;
      actions.navigate(r.view === 'resources' ? 'resources' : 'explore', params, { replace });
    },
    setStatus(stationId, status) {
      const s = index.stationById.get(stationId);
      if (!s) return;
      const progress = setStationStatus(store.get().progress, stationId, status, new Date().toISOString());
      store.set({ progress });
      persist(progress);
      announce(`${s.name}: ${STATUS_LABELS[status]}`);
    },
    setMilestone(id, done) {
      const progress = setMilestone(store.get().progress, id, done);
      store.set({ progress });
      persist(progress);
    },
    setPrefs(patch) {
      const progress = setPreferences(store.get().progress, patch);
      store.set({ progress });
      persist(progress);
    },
    setUi(patch) {
      store.set((st) => ({ ui: { ...st.ui, ...patch } }));
    },
    importProgress(data, mode) {
      const cur = store.get().progress;
      const { data: next, summary } = combineProgress(cur, data, mode);
      store.set({ progress: next });
      persist(next);
      return summary;
    },
    resetProgress() {
      const fresh = emptyProgress(content.meta.contentVersion);
      // keep presentation preferences (theme/view); everything about the learner is cleared
      fresh.preferences.theme = store.get().progress.preferences.theme;
      fresh.preferences.view = store.get().progress.preferences.view;
      store.set({ progress: fresh });
      if (storage) clearProgress(storage);
      persist(fresh);
    },
    importContext: ctx,
    statuses: () => statusMap(store.get().progress),
  };
  return { content, index, searchIndex, store, actions, storage };
}

// ---- theme ----------------------------------------------------------------------------------

const mq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;

export function resolveTheme(pref) {
  if (pref === 'dark' || pref === 'light') return pref;
  return mq && mq.matches ? 'light' : 'dark';
}

export function applyTheme(app) {
  const pref = app.store.get().progress.preferences.theme;
  const theme = resolveTheme(pref);
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.style.colorScheme = theme;
  for (const l of app.content.lines) {
    document.documentElement.style.setProperty(`--line-${l.id}`, theme === 'light' && l.colorLight ? l.colorLight : l.color);
  }
}

export function watchTheme(app) {
  let last = app.store.get().progress.preferences.theme;
  app.store.subscribe((st) => {
    if (st.progress.preferences.theme !== last) { last = st.progress.preferences.theme; applyTheme(app); }
  });
  if (mq) {
    const onChange = () => { if (app.store.get().progress.preferences.theme === 'system') applyTheme(app); };
    if (mq.addEventListener) mq.addEventListener('change', onChange); else if (mq.addListener) mq.addListener(onChange);
  }
}
