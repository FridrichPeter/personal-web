// Content loading + derived indexes. `buildIndex` is pure; `loadContent` needs fetch (browser only).

import { buildPrereqMap, buildDependentMap } from './graph.js';

export const CONTENT_FILES = {
  lines: 'lines.json',
  stations: 'stations.json',
  resources: 'resources.json',
  layout: 'map-layout.json',
  goals: 'goals.json',
  projects: 'projects.json',
  datasets: 'datasets.json',
  meta: 'content-meta.json',
};

/** Fetch every content file relative to `baseUrl` (a string ending in '/'). */
export async function loadContent(baseUrl, fetchFn = (typeof fetch === 'function' ? fetch : null)) {
  if (!fetchFn) throw new Error('fetch is not available');
  const entries = await Promise.all(Object.entries(CONTENT_FILES).map(async ([key, file]) => {
    const res = await fetchFn(baseUrl + file, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`Could not load ${file} (HTTP ${res.status})`);
    return [key, await res.json()];
  }));
  return Object.fromEntries(entries);
}

/** Derived lookup structures used by the planner, search and UI. */
export function buildIndex(content) {
  const stationById = new Map(content.stations.map((s) => [s.id, s]));
  const lineById = new Map(content.lines.map((l) => [l.id, l]));
  const resourceById = new Map(content.resources.map((r) => [r.id, r]));
  const datasetById = new Map(content.datasets.map((d) => [d.id, d]));
  const goalById = new Map(content.goals.goals.map((g) => [g.id, g]));
  const prereqs = buildPrereqMap(content.stations);
  const dependents = buildDependentMap(prereqs);
  const coreOn = new Map(); // stationId -> Set(lineId)
  const optionalOn = new Map();
  for (const l of content.lines) {
    for (const id of l.coreStationIds) { if (!coreOn.has(id)) coreOn.set(id, new Set()); coreOn.get(id).add(l.id); }
    for (const id of l.optionalStationIds) { if (!optionalOn.has(id)) optionalOn.set(id, new Set()); optionalOn.get(id).add(l.id); }
  }
  const slugToId = new Map(content.stations.map((s) => [s.slug, s.id]));
  return { content, stationById, lineById, resourceById, datasetById, goalById, prereqs, dependents, coreOn, optionalOn, slugToId };
}

/** Lines (objects) a station belongs to; primary line first. */
export function linesOf(index, stationId) {
  const s = index.stationById.get(stationId);
  if (!s) return [];
  return s.lineIds.map((id) => index.lineById.get(id)).filter(Boolean);
}

/** True for stations that appear on more than one line (transfers/interchanges). */
export function isInterchange(index, stationId) {
  const s = index.stationById.get(stationId);
  return !!s && s.lineIds.length > 1;
}

/** Datasets referenced by a station challenge, resolved to catalog objects. */
export function datasetsOf(index, station) {
  return (station.challenge.datasetIds || []).map((id) => index.datasetById.get(id)).filter(Boolean);
}
