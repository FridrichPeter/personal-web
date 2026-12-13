// Strict, dependency-free validation of the content files.
// Shared by the build-time checker (scripts/validate-content.js), the unit tests
// and — in a cheaper form — the browser (to show a readable error instead of a blank page).
//
// validateContent(content, options) -> { errors: Issue[], warnings: Issue[] }
//   Issue = { file, path, message }
// `content` has the shape produced by loadContent():
//   { lines, stations, resources, layout, goals, projects, datasets, meta }

import { buildPrereqMap, findCycle } from './graph.js';

export const LINE_IDS = ['M0', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6'];
export const DIFFICULTIES = ['beginner', 'intermediate', 'advanced'];
export const STATION_ECOSYSTEMS = ['conceptual', 'open-source', 'esri', 'commercial', 'cloud'];
export const ROLES = ['start-here', 'practice', 'reference', 'alternative'];
export const RESOURCE_TYPES = ['course', 'tutorial', 'book', 'documentation', 'video', 'dataset', 'article', 'interactive'];
export const ACCESS = ['free', 'free-registration', 'freemium', 'paid', 'license-required', 'unknown'];
export const VERIFICATIONS = ['verified', 'needs-review', 'broken', 'retired'];
export const STATUSES = ['not-started', 'in-progress', 'completed', 'already-know'];
export const LABEL_POSITIONS = ['top', 'bottom', 'left', 'right'];
export const ECOSYSTEM_PREFS = ['open-source-first', 'esri-inclusive', 'no-preference'];

const STATION_ID = /^(?:AI|[FADEUR])\d{2}$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TAG = /^[a-z0-9]+(?:[-.][a-z0-9]+)*$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const RESOURCE_ID = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const PATH_DATA = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]+$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const isStr = (v) => typeof v === 'string';
const isText = (v) => typeof v === 'string' && v.trim().length > 0;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => Number.isInteger(v);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Canonical form used for duplicate-URL detection. */
export function canonicalUrl(u) {
  try {
    const x = new URL(u);
    x.hash = '';
    let p = x.pathname;
    if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
    return x.protocol + '//' + x.host.toLowerCase() + p + x.search;
  } catch (e) {
    return String(u);
  }
}

export function isValidIsoDate(s) {
  if (!isStr(s) || !ISO_DATE.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function validateContent(content, options = {}) {
  const errors = [];
  const warnings = [];
  const today = options.today || new Date().toISOString().slice(0, 10);
  const err = (file, path, message) => errors.push({ file, path, message });
  const warn = (file, path, message) => warnings.push({ file, path, message });
  const need = (cond, file, path, message) => { if (!cond) err(file, path, message); return !!cond; };

  const { lines, stations, resources, layout, goals, projects, datasets, meta } = content || {};
  for (const [name, v] of [['lines', lines], ['stations', stations], ['resources', resources], ['datasets', datasets]]) {
    if (!Array.isArray(v)) { err(name + '.json', '', 'must be an array'); }
  }
  if (!isObj(layout)) err('map-layout.json', '', 'must be an object');
  if (!isObj(goals)) err('goals.json', '', 'must be an object');
  if (!isObj(projects)) err('projects.json', '', 'must be an object');
  if (!isObj(meta)) err('content-meta.json', '', 'must be an object');
  if (errors.length) return { errors, warnings };

  // ---- datasets ------------------------------------------------------------
  const datasetIds = new Set();
  datasets.forEach((d, i) => {
    const p = `[${i}]`;
    if (!need(isObj(d), 'datasets.json', p, 'must be an object')) return;
    need(isText(d.id), 'datasets.json', p + '.id', 'id required');
    need(!datasetIds.has(d.id), 'datasets.json', p + '.id', 'duplicate dataset id ' + d.id);
    datasetIds.add(d.id);
    need(isText(d.name), 'datasets.json', p + '.name', 'name required');
    need(['external', 'synthetic'].includes(d.kind), 'datasets.json', p + '.kind', 'kind must be external|synthetic');
    need(isText(d.summary), 'datasets.json', p + '.summary', 'summary required');
    need(isText(d.terms), 'datasets.json', p + '.terms', 'terms required');
    if (d.provider !== undefined) {
      need(isObj(d.provider) && isText(d.provider.name) && isStr(d.provider.url) && d.provider.url.startsWith('https://'),
        'datasets.json', p + '.provider', 'provider needs name and an https url');
    }
    if (d.kind === 'external') need(isObj(d.provider) || d.id === 'local-open-data', 'datasets.json', p + '.provider', 'external dataset needs a provider (except learner-chosen portals)');
    if (d.kind === 'synthetic') need(Array.isArray(d.files) && d.files.length > 0, 'datasets.json', p + '.files', 'synthetic dataset must list its files');
    need(['bundled', 'link-only'].includes(d.distribution), 'datasets.json', p + '.distribution', 'distribution must be bundled|link-only');
  });

  // ---- resources -----------------------------------------------------------
  const resourceById = new Map();
  const urlOwner = new Map();
  resources.forEach((r, i) => {
    const p = `[${i}]`;
    if (!need(isObj(r), 'resources.json', p, 'must be an object')) return;
    if (!need(isText(r.id) && RESOURCE_ID.test(r.id), 'resources.json', p + '.id', 'id must match ' + RESOURCE_ID)) return;
    need(!resourceById.has(r.id), 'resources.json', p + '.id', 'duplicate resource id ' + r.id);
    resourceById.set(r.id, r);
    const at = (f) => `${r.id}.${f}`;
    need(isText(r.title), 'resources.json', at('title'), 'title required');
    need(isText(r.publisher), 'resources.json', at('publisher'), 'publisher required');
    if (need(isStr(r.url), 'resources.json', at('url'), 'url required')) {
      let ok = false;
      try { ok = new URL(r.url).protocol === 'https:'; } catch (e) { ok = false; }
      need(ok, 'resources.json', at('url'), 'url must be a valid https URL');
      const c = canonicalUrl(r.url);
      if (urlOwner.has(c)) err('resources.json', at('url'), `duplicate canonical URL (already used by ${urlOwner.get(c)}); reuse one resource record`);
      else urlOwner.set(c, r.id);
    }
    need(RESOURCE_TYPES.includes(r.type), 'resources.json', at('type'), 'invalid type');
    need(DIFFICULTIES.includes(r.difficulty), 'resources.json', at('difficulty'), 'invalid difficulty');
    need(ACCESS.includes(r.access), 'resources.json', at('access'), 'invalid access');
    need(isText(r.language), 'resources.json', at('language'), 'language required');
    need(isText(r.summary), 'resources.json', at('summary'), 'summary required');
    need(Array.isArray(r.tags) && r.tags.every(isText), 'resources.json', at('tags'), 'tags must be an array of strings');
    need(Array.isArray(r.ecosystem) && r.ecosystem.every(isText), 'resources.json', at('ecosystem'), 'ecosystem must be an array');
    need(VERIFICATIONS.includes(r.verification), 'resources.json', at('verification'), 'invalid verification');
    if (r.lastVerified !== undefined) {
      if (need(isValidIsoDate(r.lastVerified), 'resources.json', at('lastVerified'), 'lastVerified must be a real YYYY-MM-DD date')) {
        need(r.lastVerified <= today, 'resources.json', at('lastVerified'), 'lastVerified is in the future');
      }
    }
    if (r.verification === 'verified') need(isValidIsoDate(r.lastVerified), 'resources.json', at('lastVerified'), 'verified resources need a real lastVerified date');
    for (const f of ['accessNotes', 'licenseNotes']) if (r[f] !== undefined) need(isText(r[f]), 'resources.json', at(f), f + ' must be non-empty text when present');
    if (r.lessonUrl !== undefined) {
      let ok = false;
      try { ok = new URL(r.lessonUrl).protocol === 'https:'; } catch (e) { ok = false; }
      need(ok, 'resources.json', at('lessonUrl'), 'lessonUrl must be https');
    }
  });

  // ---- stations ------------------------------------------------------------
  const stationById = new Map();
  const slugOwner = new Map();
  stations.forEach((s, i) => {
    const p = `[${i}]`;
    if (!need(isObj(s), 'stations.json', p, 'must be an object')) return;
    if (!need(isText(s.id) && STATION_ID.test(s.id), 'stations.json', p + '.id', 'invalid station id ' + s.id)) return;
    need(!stationById.has(s.id), 'stations.json', p + '.id', 'duplicate station id ' + s.id);
    stationById.set(s.id, s);
  });
  const lineById = new Map();
  lines.forEach((l, i) => {
    if (isObj(l) && isText(l.id)) lineById.set(l.id, l);
  });

  stations.forEach((s) => {
    if (!isObj(s) || !stationById.has(s.id) || stationById.get(s.id) !== s) return;
    const at = (f) => `${s.id}.${f}`;
    const F = 'stations.json';
    if (need(isText(s.slug) && SLUG.test(s.slug), F, at('slug'), 'slug must be kebab-case')) {
      if (slugOwner.has(s.slug)) err(F, at('slug'), `duplicate slug (also ${slugOwner.get(s.slug)})`);
      else slugOwner.set(s.slug, s.id);
    }
    need(isText(s.name), F, at('name'), 'name required');
    need(isText(s.shortLabel) && s.shortLabel.length <= 16, F, at('shortLabel'), 'shortLabel required, max 16 characters');
    need(isText(s.summary) && s.summary.length <= 240, F, at('summary'), 'summary required, max 240 characters');
    need(LINE_IDS.includes(s.primaryLineId), F, at('primaryLineId'), 'invalid primaryLineId');
    need(Array.isArray(s.lineIds) && s.lineIds.length > 0 && s.lineIds.every((l) => LINE_IDS.includes(l)), F, at('lineIds'), 'lineIds must be a non-empty array of line ids');
    need(DIFFICULTIES.includes(s.difficulty), F, at('difficulty'), 'invalid difficulty');
    need(Array.isArray(s.tags) && s.tags.length >= 2 && s.tags.length <= 8 && s.tags.every((t) => isText(t) && TAG.test(t)), F, at('tags'), 'tags: 2–8 lowercase kebab-case strings');
    need(Array.isArray(s.aliases) && s.aliases.every(isText), F, at('aliases'), 'aliases must be an array of strings');
    need(Array.isArray(s.ecosystem) && s.ecosystem.length > 0 && s.ecosystem.every((e) => STATION_ECOSYSTEMS.includes(e)), F, at('ecosystem'), 'ecosystem must use ' + STATION_ECOSYSTEMS.join('|'));
    for (const f of ['prerequisites', 'recommendedBackground']) {
      if (!need(Array.isArray(s[f]), F, at(f), f + ' must be an array')) continue;
      const seen = new Set();
      for (const ref of s[f]) {
        need(stationById.has(ref), F, at(f), `unknown station id ${ref}`);
        need(ref !== s.id, F, at(f), 'station cannot reference itself');
        need(!seen.has(ref), F, at(f), `duplicate reference ${ref}`);
        seen.add(ref);
      }
    }
    if (Array.isArray(s.prerequisites) && Array.isArray(s.recommendedBackground)) {
      for (const b of s.recommendedBackground) need(!s.prerequisites.includes(b), F, at('recommendedBackground'), `${b} is already a hard prerequisite`);
    }
    if (need(isObj(s.effortHours) && isNum(s.effortHours.min) && isNum(s.effortHours.max), F, at('effortHours'), 'effortHours {min,max} numbers required')) {
      need(s.effortHours.min > 0 && s.effortHours.max >= s.effortHours.min && s.effortHours.max <= 200, F, at('effortHours'), 'effort range must satisfy 0 < min <= max <= 200');
    }
    need(isText(s.whyItMatters), F, at('whyItMatters'), 'whyItMatters required');
    need(Array.isArray(s.objectives) && s.objectives.length >= 3 && s.objectives.length <= 6 && s.objectives.every(isText), F, at('objectives'), '3–6 objectives required');

    if (need(Array.isArray(s.resourceRefs) && s.resourceRefs.length > 0, F, at('resourceRefs'), 'at least one resource reference required')) {
      const seen = new Set();
      let starts = 0;
      s.resourceRefs.forEach((rr) => {
        if (!need(isObj(rr), F, at('resourceRefs'), 'must be objects')) return;
        need(resourceById.has(rr.resourceId), F, at('resourceRefs'), `unknown resource ${rr.resourceId}`);
        need(ROLES.includes(rr.role), F, at('resourceRefs'), `invalid role ${rr.role}`);
        need(!seen.has(rr.resourceId), F, at('resourceRefs'), `duplicate resource ${rr.resourceId}`);
        seen.add(rr.resourceId);
        if (rr.role === 'start-here') starts++;
        if (rr.lesson !== undefined) need(isText(rr.lesson), F, at('resourceRefs'), 'lesson must be non-empty text when present');
      });
      need(starts === 1, F, at('resourceRefs'), `exactly one start-here resource required (found ${starts})`);
    }

    const c = s.challenge;
    if (need(isObj(c), F, at('challenge'), 'challenge required')) {
      need(isText(c.title), F, at('challenge.title'), 'title required');
      need(isText(c.instructions), F, at('challenge.instructions'), 'instructions required');
      need(Array.isArray(c.deliverables) && c.deliverables.length >= 1 && c.deliverables.every(isText), F, at('challenge.deliverables'), 'deliverables required');
      need(Array.isArray(c.successCriteria) && c.successCriteria.length >= 2 && c.successCriteria.every(isText), F, at('challenge.successCriteria'), 'at least 2 success criteria required');
      if (need(Array.isArray(c.datasetIds), F, at('challenge.datasetIds'), 'datasetIds must be an array')) {
        for (const d of c.datasetIds) need(datasetIds.has(d), F, at('challenge.datasetIds'), `unknown dataset ${d}`);
      }
    }
    if (s.fieldNote !== undefined) {
      if (need(isObj(s.fieldNote), F, at('fieldNote'), 'must be an object')) {
        need(isText(s.fieldNote.text), F, at('fieldNote.text'), 'text required');
        need(['draft', 'approved'].includes(s.fieldNote.status), F, at('fieldNote.status'), 'status must be draft|approved');
        if (s.fieldNote.author !== undefined) need(isText(s.fieldNote.author), F, at('fieldNote.author'), 'author must be text');
      }
    }
    for (const bad of ['TODO', 'TBD', 'lorem', 'Lorem']) {
      if (JSON.stringify(s).includes(bad)) err(F, at(''), `contains placeholder text "${bad}"`);
    }
  });

  // DAG
  const prereqs = buildPrereqMap(stations.filter((s) => isObj(s)));
  const cycle = findCycle(prereqs);
  if (cycle) err('stations.json', cycle[0], 'prerequisite cycle: ' + cycle.join(' -> '));

  // ---- lines ---------------------------------------------------------------
  const memberships = new Map();
  need(lines.length === LINE_IDS.length && LINE_IDS.every((id) => lineById.has(id)), 'lines.json', '', 'must contain exactly lines ' + LINE_IDS.join(', '));
  lines.forEach((l) => {
    if (!isObj(l) || !LINE_IDS.includes(l.id)) return;
    const F = 'lines.json';
    const at = (f) => `${l.id}.${f}`;
    need(isText(l.name), F, at('name'), 'name required');
    need(isText(l.shortName), F, at('shortName'), 'shortName required');
    need(isStr(l.color) && COLOR.test(l.color), F, at('color'), 'color must be #rrggbb');
    if (l.colorLight !== undefined) need(isStr(l.colorLight) && COLOR.test(l.colorLight), F, at('colorLight'), 'colorLight must be #rrggbb');
    need(isText(l.description), F, at('description'), 'description required');
    need(isText(l.destination), F, at('destination'), 'destination required');
    const arrays = ['orderedStationIds', 'coreStationIds', 'optionalStationIds'];
    if (!arrays.every((f) => need(Array.isArray(l[f]), F, at(f), f + ' must be an array'))) return;
    const ordered = l.orderedStationIds;
    need(new Set(ordered).size === ordered.length, F, at('orderedStationIds'), 'duplicate station in line sequence');
    for (const id of ordered) {
      need(stationById.has(id), F, at('orderedStationIds'), `unknown station ${id}`);
      if (!memberships.has(id)) memberships.set(id, []);
      memberships.get(id).push(l.id);
    }
    const core = new Set(l.coreStationIds), opt = new Set(l.optionalStationIds);
    need(core.size === l.coreStationIds.length && opt.size === l.optionalStationIds.length, F, at('coreStationIds'), 'duplicate ids in core/optional');
    for (const id of core) need(!opt.has(id), F, at('coreStationIds'), `${id} is both core and optional`);
    for (const id of ordered) need(core.has(id) || opt.has(id), F, at('orderedStationIds'), `${id} is neither core nor optional`);
    for (const id of [...core, ...opt]) need(ordered.includes(id), F, at('coreStationIds'), `${id} in core/optional but not in the line sequence`);
    if (l.id === 'M0') need(ordered[0] === 'F01', F, at('orderedStationIds'), 'M0 must start with F01');
    else need(ordered[0] === 'F08', F, at('orderedStationIds'), 'every line except M0 must start at the F08 interchange');
    for (const id of ordered) {
      const st = stationById.get(id);
      if (st && st.primaryLineId === l.id && !core.has(id) && !opt.has(id)) err(F, at('orderedStationIds'), `${id} missing from core/optional`);
    }
  });
  // each station: primary line contains it; lineIds equal the line sequences' membership
  stations.forEach((s) => {
    if (!isObj(s) || !stationById.has(s.id)) return;
    const m = memberships.get(s.id) || [];
    need(m.length > 0, 'lines.json', s.id, 'station is not on any line');
    if (Array.isArray(s.lineIds)) {
      need([...s.lineIds].sort().join() === [...m].sort().join(), 'stations.json', `${s.id}.lineIds`, `lineIds (${s.lineIds.join(',')}) must equal the lines that list it (${m.join(',')})`);
      need(s.lineIds[0] === s.primaryLineId, 'stations.json', `${s.id}.lineIds`, 'primary line must come first');
    }
    need(m.includes(s.primaryLineId), 'lines.json', s.id, `primary line ${s.primaryLineId} does not list the station`);
  });

  // ---- layout --------------------------------------------------------------
  validateLayout(layout, { lines, stationById, err, need });

  // ---- goals ---------------------------------------------------------------
  if (need(Array.isArray(goals.goals) && goals.goals.length === 6, 'goals.json', 'goals', 'exactly six goals required')) {
    const gids = new Set();
    goals.goals.forEach((g) => {
      const at = (f) => `${g && g.id}.${f}`;
      if (!need(isObj(g) && isText(g.id), 'goals.json', 'goals', 'goal needs an id')) return;
      need(!gids.has(g.id), 'goals.json', at('id'), 'duplicate goal');
      gids.add(g.id);
      need(isText(g.name) && isText(g.tagline) && isText(g.description), 'goals.json', at('name'), 'name, tagline, description required');
      need(lineById.has(g.lineId) && g.lineId !== 'M0', 'goals.json', at('lineId'), 'lineId must be M1..M6');
      need(Array.isArray(g.routePreference) && g.routePreference.every((id) => stationById.has(id)), 'goals.json', at('routePreference'), 'routePreference must list known stations');
    });
    need(new Set(goals.goals.map((g) => g.lineId)).size === goals.goals.length, 'goals.json', 'goals', 'each goal needs a distinct line');
  }
  if (need(Array.isArray(goals.startingPoints) && goals.startingPoints.length > 0, 'goals.json', 'startingPoints', 'startingPoints required')) {
    goals.startingPoints.forEach((sp) => {
      need(isObj(sp) && isText(sp.id) && isText(sp.name) && Array.isArray(sp.suggestedKnownStationIds) && sp.suggestedKnownStationIds.every((id) => stationById.has(id)), 'goals.json', `startingPoints.${sp && sp.id}`, 'invalid starting point');
    });
  }
  need(Array.isArray(goals.weeklyHoursOptions) && goals.weeklyHoursOptions.every((n) => isInt(n) && n > 0 && n <= 80), 'goals.json', 'weeklyHoursOptions', 'weeklyHoursOptions must be positive integers');
  need(Array.isArray(goals.ecosystems) && goals.ecosystems.map((e) => e.id).join() === ECOSYSTEM_PREFS.join(), 'goals.json', 'ecosystems', 'ecosystems must be ' + ECOSYSTEM_PREFS.join(', '));

  // ---- projects ------------------------------------------------------------
  const projectIds = new Set();
  const checkProject = (p, kind) => {
    const at = (f) => `${p && p.id}.${f}`;
    if (!need(isObj(p) && isText(p.id), 'projects.json', kind, 'entry needs an id')) return;
    need(!projectIds.has(p.id), 'projects.json', at('id'), 'duplicate project id');
    projectIds.add(p.id);
    need(isText(p.title) && isText(p.summary), 'projects.json', at('title'), 'title and summary required');
    need(Array.isArray(p.stationIds) && p.stationIds.length > 0 && p.stationIds.every((id) => stationById.has(id)), 'projects.json', at('stationIds'), 'stationIds must be known stations');
    need(Array.isArray(p.deliverables) && p.deliverables.length > 0 && p.deliverables.every(isText), 'projects.json', at('deliverables'), 'deliverables required');
    need(Array.isArray(p.datasetIds) && p.datasetIds.every((d) => datasetIds.has(d)), 'projects.json', at('datasetIds'), 'datasetIds must be known datasets');
  };
  if (need(Array.isArray(projects.milestones), 'projects.json', 'milestones', 'milestones required')) {
    projects.milestones.forEach((m) => {
      checkProject(m, 'milestones');
      need(isObj(m) && ['all', 'any'].includes(m.stationMode), 'projects.json', `${m && m.id}.stationMode`, 'stationMode must be all|any');
      need(isObj(m) && typeof m.optional === 'boolean', 'projects.json', `${m && m.id}.optional`, 'optional must be boolean');
      need(isObj(m) && Array.isArray(m.selfCheck) && m.selfCheck.length > 0, 'projects.json', `${m && m.id}.selfCheck`, 'selfCheck required');
    });
  }
  if (need(Array.isArray(projects.capstones), 'projects.json', 'capstones', 'capstones required')) {
    projects.capstones.forEach((c) => {
      checkProject(c, 'capstones');
      need(isObj(c) && lineById.has(c.lineId), 'projects.json', `${c && c.id}.lineId`, 'capstone needs a line');
      need(isObj(c) && Array.isArray(c.successCriteria) && c.successCriteria.length > 0, 'projects.json', `${c && c.id}.successCriteria`, 'successCriteria required');
    });
    need(new Set(projects.capstones.map((c) => c.lineId)).size === LINE_IDS.length, 'projects.json', 'capstones', 'one capstone per line required');
  }
  if (goals && Array.isArray(goals.goals) && Array.isArray(projects.capstones)) {
    for (const g of goals.goals) if (isObj(g)) need(projects.capstones.some((c) => c.id === g.capstoneId), 'goals.json', `${g.id}.capstoneId`, 'unknown capstone ' + g.capstoneId);
  }

  // ---- meta ----------------------------------------------------------------
  need(isText(meta.contentVersion) && /^\d+\.\d+\.\d+$/.test(meta.contentVersion), 'content-meta.json', 'contentVersion', 'contentVersion must be semver');
  need(isInt(meta.progressSchemaVersion) && meta.progressSchemaVersion >= 1, 'content-meta.json', 'progressSchemaVersion', 'progressSchemaVersion must be an integer >= 1');
  need(isValidIsoDate(meta.lastUpdated), 'content-meta.json', 'lastUpdated', 'lastUpdated must be a real date');
  need(['draft', 'released'].includes(meta.releaseStatus), 'content-meta.json', 'releaseStatus', 'releaseStatus must be draft|released');
  need(isText(meta.title) && isText(meta.tagline), 'content-meta.json', 'title', 'title and tagline required');

  // ---- editorial warnings ----------------------------------------------------
  // informational only; the release gate (releaseGate) reports the blocking details
  for (const s of stations) {
    if (!isObj(s) || !Array.isArray(s.resourceRefs)) continue;
    const used = s.resourceRefs.map((rr) => resourceById.get(rr.resourceId)).filter(Boolean);
    if (used.length && !used.some((r) => r.verification === 'verified')) warn('stations.json', s.id, 'no verified resource yet (see release gate)');
  }
  return { errors, warnings };
}

function validateLayout(layout, { lines, stationById, err, need }) {
  const F = 'map-layout.json';
  need(isInt(layout.version) && layout.version >= 1, F, 'version', 'version must be a positive integer');
  const vb = layout.viewBox;
  if (!need(Array.isArray(vb) && vb.length === 4 && vb.every(isNum) && vb[2] > 0 && vb[3] > 0, F, 'viewBox', 'viewBox must be [x,y,w,h] with positive size')) return;
  const [vx, vy, vw, vh] = vb;
  const nodeIds = new Set();
  if (need(Array.isArray(layout.nodes), F, 'nodes', 'nodes must be an array')) {
    layout.nodes.forEach((n) => {
      const at = `nodes.${n && n.stationId}`;
      if (!need(isObj(n) && stationById.has(n.stationId), F, at, 'node references unknown station')) return;
      need(!nodeIds.has(n.stationId), F, at, 'duplicate node (one canonical node per station)');
      nodeIds.add(n.stationId);
      need(isNum(n.x) && isNum(n.y) && n.x >= vx && n.x <= vx + vw && n.y >= vy && n.y <= vy + vh, F, at, 'node coordinates must be inside the viewBox');
      need(LABEL_POSITIONS.includes(n.labelPosition), F, at, 'invalid labelPosition');
      need(isInt(n.labelPriority) && n.labelPriority >= 1 && n.labelPriority <= 5, F, at, 'labelPriority must be an integer 1..5');
    });
    for (const id of stationById.keys()) need(nodeIds.has(id), F, 'nodes.' + id, 'station has no layout node');
  }
  // minimal node spacing (visual quality gate)
  if (Array.isArray(layout.nodes)) {
    for (let i = 0; i < layout.nodes.length; i++) for (let j = i + 1; j < layout.nodes.length; j++) {
      const a = layout.nodes[i], b = layout.nodes[j];
      if (isObj(a) && isObj(b) && isNum(a.x) && isNum(b.x) && Math.hypot(a.x - b.x, a.y - b.y) < 14) err(F, `nodes.${a.stationId}`, `node is closer than 14 units to ${b.stationId}`);
    }
  }
  if (need(Array.isArray(layout.tracks), F, 'tracks', 'tracks must be an array')) {
    const byLine = new Map();
    layout.tracks.forEach((t) => { if (isObj(t)) byLine.set(t.lineId, t); });
    for (const l of lines) {
      if (!isObj(l)) continue;
      const t = byLine.get(l.id);
      if (!need(t && Array.isArray(t.segments), F, `tracks.${l.id}`, 'line has no track')) continue;
      const have = new Set();
      t.segments.forEach((sg) => {
        if (!need(isObj(sg) && isStr(sg.path) && PATH_DATA.test(sg.path) && /^\s*M/.test(sg.path), F, `tracks.${l.id}`, 'segment needs a valid SVG path starting with M')) return;
        have.add(sg.from + '>' + sg.to);
      });
      const seq = l.orderedStationIds || [];
      for (let i = 0; i + 1 < seq.length; i++) need(have.has(seq[i] + '>' + seq[i + 1]), F, `tracks.${l.id}`, `missing segment ${seq[i]} -> ${seq[i + 1]}`);
      need(t.segments.length === Math.max(0, seq.length - 1), F, `tracks.${l.id}`, 'segment count must equal consecutive pairs of the line sequence');
    }
  }
  if (need(Array.isArray(layout.endpoints), F, 'endpoints', 'endpoints must be an array')) {
    const seen = new Set();
    layout.endpoints.forEach((e) => {
      need(isObj(e) && LINE_IDS.includes(e.lineId) && isNum(e.x) && isNum(e.y) && isText(e.label), F, `endpoints.${e && e.lineId}`, 'endpoint needs lineId, x, y, label');
      if (isObj(e)) { need(!seen.has(e.lineId), F, `endpoints.${e.lineId}`, 'duplicate endpoint'); seen.add(e.lineId); }
    });
    for (const id of LINE_IDS) need(seen.has(id), F, `endpoints.${id}`, 'line has no labelled endpoint');
  }
}

/**
 * Release gate (spec 8.2 rule 7): every core station must have at least one relevant,
 * verified, free resource. Returns { ok, missing: [{stationId, lineIds, reason}] }.
 */
export function releaseGate(content) {
  const { lines, stations, resources } = content;
  const resById = new Map(resources.map((r) => [r.id, r]));
  const core = new Map();
  for (const l of lines) for (const id of l.coreStationIds) { if (!core.has(id)) core.set(id, []); core.get(id).push(l.id); }
  const missing = [];
  for (const s of stations) {
    if (!core.has(s.id)) continue;
    const refs = (s.resourceRefs || []).map((rr) => resById.get(rr.resourceId)).filter(Boolean);
    const good = refs.filter((r) => r.verification === 'verified' && (r.access === 'free' || r.access === 'free-registration'));
    if (!good.length) {
      const reason = refs.length === 0 ? 'no resources' : refs.every((r) => r.verification !== 'verified') ? 'no verified resource' : 'verified resources are not free';
      missing.push({ stationId: s.id, lineIds: core.get(s.id), reason });
    }
  }
  return { ok: missing.length === 0, missing };
}
