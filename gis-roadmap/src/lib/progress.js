// Learner progress: pure functions + a tiny storage adapter.
// Progress lives only in the learner's browser (localStorage) and can be exported/imported as JSON.
// The progress schema version is independent of the content version (content-meta.json).

import { STATUSES, ECOSYSTEM_PREFS } from './schema.js';

export const PROGRESS_STORAGE_KEY = 'geospatial-metro:progress:v1';
export const PROGRESS_SCHEMA_VERSION = 1;
export const MAX_IMPORT_BYTES = 1024 * 1024; // 1 MB

const THEMES = ['dark', 'light', 'system'];
const VIEW_MODES = ['map', 'list'];
const GOAL_RE = /^[a-z][a-z-]{1,30}$/;

export function emptyProgress(contentVersion = '0.0.0') {
  return {
    schemaVersion: PROGRESS_SCHEMA_VERSION,
    contentVersion,
    stations: {},
    projectMilestones: {},
    // no default `view`: the Explore page then picks list on narrow screens and map on wide ones,
    // and only a learner's explicit choice is stored
    preferences: { theme: 'system' },
  };
}

function validTimestamp(v) {
  return typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));
}

/**
 * Turn untrusted data into a clean ProgressData.
 *  ctx: { stationIds:Set, milestoneIds:Set, contentVersion:string, now:string }
 *  strict (imports): structural problems are errors; lax (localStorage): bad entries are dropped.
 * Returns { data, errors:[], warnings:[] } — data is null when there are errors.
 */
export function sanitizeProgress(raw, ctx, strict = true) {
  const errors = [];
  const warnings = [];
  const fail = (m) => { errors.push(m); return { data: null, errors, warnings }; };
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return fail('The file does not contain a progress object.');
  if (!Number.isInteger(raw.schemaVersion)) return fail('Missing or invalid schemaVersion.');
  if (raw.schemaVersion > PROGRESS_SCHEMA_VERSION) return fail(`This progress file uses a newer format (version ${raw.schemaVersion}) than this app understands (version ${PROGRESS_SCHEMA_VERSION}).`);
  if (raw.schemaVersion < 1) return fail('Invalid schemaVersion.');
  // Future migrations go here: while (raw.schemaVersion < PROGRESS_SCHEMA_VERSION) raw = migrations[raw.schemaVersion](raw);

  const out = emptyProgress(ctx.contentVersion);
  if (typeof raw.contentVersion === 'string' && raw.contentVersion.length <= 40 && raw.contentVersion !== ctx.contentVersion) {
    warnings.push(`The file was saved with content version ${raw.contentVersion}; this app has ${ctx.contentVersion}. Unknown stations are ignored.`);
  }

  const st = raw.stations;
  if (st !== undefined && (st === null || typeof st !== 'object' || Array.isArray(st))) {
    if (strict) return fail('"stations" must be an object.');
  } else if (st) {
    let unknown = 0, dropped = 0;
    for (const key of Object.keys(st)) {
      if (!ctx.stationIds.has(key)) { unknown++; continue; }
      const entry = st[key];
      const okStatus = entry && typeof entry === 'object' && STATUSES.includes(entry.status);
      if (!okStatus) {
        if (strict) return fail(`Invalid status for station ${key}.`);
        dropped++; continue;
      }
      let at = entry.updatedAt;
      if (!validTimestamp(at)) {
        if (strict) return fail(`Invalid updatedAt for station ${key}.`);
        at = ctx.now;
      }
      if (entry.status !== 'not-started') out.stations[key] = { status: entry.status, updatedAt: new Date(at).toISOString() };
    }
    if (unknown) warnings.push(`${unknown} station id${unknown === 1 ? '' : 's'} not found in this version of the map ${unknown === 1 ? 'was' : 'were'} ignored.`);
    if (dropped) warnings.push(`${dropped} invalid entr${dropped === 1 ? 'y was' : 'ies were'} dropped.`);
  }

  const pm = raw.projectMilestones;
  if (pm !== undefined && (pm === null || typeof pm !== 'object' || Array.isArray(pm))) {
    if (strict) return fail('"projectMilestones" must be an object.');
  } else if (pm) {
    for (const key of Object.keys(pm)) {
      if (!ctx.milestoneIds.has(key)) continue;
      if (typeof pm[key] === 'boolean') { if (pm[key]) out.projectMilestones[key] = true; }
      else if (strict) return fail(`Invalid value for project milestone ${key}.`);
    }
  }

  const pref = raw.preferences;
  if (pref && typeof pref === 'object' && !Array.isArray(pref)) {
    if (THEMES.includes(pref.theme)) out.preferences.theme = pref.theme;
    if (VIEW_MODES.includes(pref.view)) out.preferences.view = pref.view;
    if (typeof pref.goal === 'string' && GOAL_RE.test(pref.goal)) out.preferences.goal = pref.goal;
    if (Number.isInteger(pref.weeklyHours) && pref.weeklyHours >= 1 && pref.weeklyHours <= 80) out.preferences.weeklyHours = pref.weeklyHours;
    if (typeof pref.ecosystem === 'string' && ECOSYSTEM_PREFS.includes(pref.ecosystem)) out.preferences.ecosystem = pref.ecosystem;
    if (typeof pref.startingPoint === 'string' && GOAL_RE.test(pref.startingPoint)) out.preferences.startingPoint = pref.startingPoint;
    if (Array.isArray(pref.skippedStationIds)) {
      const skipped = pref.skippedStationIds.filter((id) => typeof id === 'string' && ctx.stationIds.has(id));
      if (skipped.length) out.preferences.skippedStationIds = Array.from(new Set(skipped)).sort();
    }
    if (typeof pref.city === 'string') {
      const city = pref.city.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80);
      if (city) out.preferences.city = city;
    }
    if (typeof pref.showUnreviewed === 'boolean' && pref.showUnreviewed) out.preferences.showUnreviewed = true;
  } else if (pref !== undefined && strict) {
    return fail('"preferences" must be an object.');
  }
  return { data: out, errors, warnings };
}

/** Parse the text of an uploaded file. Enforces the size limit before parsing. */
export function parseImportText(text, ctx) {
  if (typeof text !== 'string') return { data: null, errors: ['Could not read the file.'], warnings: [] };
  const bytes = typeof TextEncoder === 'function' ? new TextEncoder().encode(text).length : text.length;
  if (bytes > MAX_IMPORT_BYTES) return { data: null, errors: ['The file is larger than 1 MB, so it is not a progress export.'], warnings: [] };
  let raw;
  try { raw = JSON.parse(text); } catch (e) { return { data: null, errors: ['The file is not valid JSON.'], warnings: [] }; }
  return sanitizeProgress(raw, ctx, true);
}

export function exportProgress(progress, nowIso) {
  const body = { ...progress, exportedAt: nowIso || new Date().toISOString() };
  return JSON.stringify(body, null, 2) + '\n';
}

export function exportFileName(nowIso) {
  return `geospatial-metro-progress-${(nowIso || new Date().toISOString()).slice(0, 10)}.json`;
}

/** Immutable status update. 'not-started' removes the entry. */
export function setStationStatus(progress, stationId, status, nowIso) {
  const stations = { ...progress.stations };
  if (status === 'not-started') delete stations[stationId];
  else stations[stationId] = { status, updatedAt: nowIso };
  return { ...progress, stations };
}

export function setMilestone(progress, id, done) {
  const projectMilestones = { ...progress.projectMilestones };
  if (done) projectMilestones[id] = true; else delete projectMilestones[id];
  return { ...progress, projectMilestones };
}

export function setPreferences(progress, patch) {
  const preferences = { ...progress.preferences };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0) || v === false) delete preferences[k];
    else preferences[k] = v;
  }
  return { ...progress, preferences };
}

/** Plain { id: status } map for the planner and filters. */
export function statusMap(progress) {
  const m = {};
  for (const [id, v] of Object.entries(progress.stations)) m[id] = v.status;
  return m;
}

export function isDone(status) { return status === 'completed' || status === 'already-know'; }

/**
 * Per-line and overall statistics. Station status is stored once per canonical station,
 * so a shared station (e.g. E03) counts on every line that contains it.
 */
export function progressStats(index, progress) {
  const sm = statusMap(progress);
  const lines = index.content.lines.map((l) => {
    const core = l.coreStationIds;
    const done = core.filter((id) => isDone(sm[id])).length;
    const inProgress = core.filter((id) => sm[id] === 'in-progress').length;
    return { lineId: l.id, coreTotal: core.length, coreDone: done, inProgress, percent: core.length ? Math.round((done / core.length) * 100) : 0 };
  });
  const all = index.content.stations;
  const doneAll = all.filter((s) => isDone(sm[s.id])).length;
  return {
    lines,
    stations: { total: all.length, done: doneAll, inProgress: all.filter((s) => sm[s.id] === 'in-progress').length, remaining: all.length - doneAll },
    milestones: { done: Object.keys(progress.projectMilestones).length, total: index.content.projects.milestones.length + index.content.projects.capstones.length },
  };
}

/**
 * Combine two progress objects.
 *  mode 'merge'   : per station the more recent updatedAt wins; milestones are OR-ed; current preferences are kept.
 *  mode 'replace' : the incoming data replaces everything.
 * Returns { data, summary:{ added, updated, unchanged, keptCurrent, removed } }.
 */
export function combineProgress(current, incoming, mode) {
  const summary = { added: 0, updated: 0, unchanged: 0, keptCurrent: 0, removed: 0 };
  if (mode === 'replace') {
    for (const id of Object.keys(current.stations)) if (!incoming.stations[id]) summary.removed++;
    for (const [id, v] of Object.entries(incoming.stations)) {
      const cur = current.stations[id];
      if (!cur) summary.added++;
      else if (cur.status !== v.status) summary.updated++;
      else summary.unchanged++;
    }
    return { data: { ...incoming, contentVersion: current.contentVersion }, summary };
  }
  const stations = { ...current.stations };
  for (const [id, v] of Object.entries(incoming.stations)) {
    const cur = stations[id];
    if (!cur) { stations[id] = v; summary.added++; continue; }
    if (cur.status === v.status) { summary.unchanged++; continue; }
    if (Date.parse(v.updatedAt) > Date.parse(cur.updatedAt)) { stations[id] = v; summary.updated++; }
    else summary.keptCurrent++;
  }
  const projectMilestones = { ...current.projectMilestones, ...incoming.projectMilestones };
  return { data: { ...current, stations, projectMilestones }, summary };
}

// ---- storage adapter -----------------------------------------------------------------------

/** Load from a Storage-like object. Never throws; returns empty progress when anything is wrong. */
export function loadProgress(storage, ctx) {
  try {
    const text = storage && storage.getItem(PROGRESS_STORAGE_KEY);
    if (!text) return { data: emptyProgress(ctx.contentVersion), source: 'empty', warnings: [] };
    if (text.length > MAX_IMPORT_BYTES) throw new Error('too large');
    const res = sanitizeProgress(JSON.parse(text), ctx, false);
    if (!res.data) return { data: emptyProgress(ctx.contentVersion), source: 'invalid', warnings: res.errors };
    return { data: res.data, source: 'storage', warnings: res.warnings };
  } catch (e) {
    return { data: emptyProgress(ctx.contentVersion), source: 'unavailable', warnings: [] };
  }
}

/** Returns true when saved. Never throws (private mode, quota, blocked storage). */
export function saveProgress(storage, progress) {
  try {
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
    return true;
  } catch (e) {
    return false;
  }
}

export function clearProgress(storage) {
  try { storage.removeItem(PROGRESS_STORAGE_KEY); return true; } catch (e) { return false; }
}
