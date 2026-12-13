// Learning-path planner: a static, offline algorithm (no network, no AI calls).
//
// For a goal (= one career line) it takes the line's core stations, adds the transitive
// closure of their HARD prerequisites (which may live on other lines), and orders the result
// with a stable topological sort. Ties are broken by the goal's configured route preference
// and then by station id. A station that is not listed in the route preference inherits the
// rank of its earliest-ranked dependent, so foundations come before the thing that needs them.
//
// The route is an editable recommendation. Times are rough hands-on ranges, not promises.

import { prerequisiteClosure, stableTopologicalSort } from './graph.js';
import { addRange, toWeeks, validWeeklyHours } from './format.js';

const ZERO = { min: 0, max: 0 };

export function isDoneStatus(status) {
  return status === 'completed' || status === 'already-know';
}

function sumHours(index, ids) {
  return ids.reduce((acc, id) => {
    const s = index.stationById.get(id);
    return s ? addRange(acc, s.effortHours) : acc;
  }, ZERO);
}

function effectiveRanks(index, required, preference) {
  const own = new Map(preference.map((id, i) => [id, i]));
  const memo = new Map();
  const rank = (id) => {
    if (memo.has(id)) return memo.get(id);
    memo.set(id, Number.MAX_SAFE_INTEGER); // guards against cycles in malformed data
    let r = own.has(id) ? own.get(id) : Number.MAX_SAFE_INTEGER;
    for (const d of index.dependents.get(id) || []) if (required.has(d)) r = Math.min(r, rank(d));
    memo.set(id, r);
    return r;
  };
  for (const id of required) rank(id);
  return rank;
}

export function isProprietary(station) {
  return station.ecosystem.includes('esri') || station.ecosystem.includes('commercial');
}

/**
 * options:
 *   goalId        id from goals.json
 *   statuses      { [stationId]: 'in-progress'|'completed'|'already-know'|... } (progress.stations simplified)
 *   skipped       iterable of station ids the learner chose to skip
 *   ecosystem     'open-source-first' | 'esri-inclusive' | 'no-preference'
 *   weeklyHours   optional number (ignored unless 1..80)
 */
export function planRoute(index, options) {
  const goal = index.goalById.get(options.goalId);
  if (!goal) return { error: `Unknown goal "${options.goalId}"` };
  const line = index.lineById.get(goal.lineId);
  const statuses = options.statuses || {};
  const skipped = new Set(options.skipped || []);
  const ecosystem = options.ecosystem || 'no-preference';

  const coreSet = new Set(line.coreStationIds);
  const optionalOnLine = new Set(line.optionalStationIds);
  const required = prerequisiteClosure(index.prereqs, line.coreStationIds);
  const rank = effectiveRanks(index, required, goal.routePreference);
  const order = stableTopologicalSort(required, index.prereqs, rank);

  const steps = order.map((id) => {
    const s = index.stationById.get(id);
    const requiredBy = (index.dependents.get(id) || []).filter((d) => required.has(d));
    const known = isDoneStatus(statuses[id]);
    const status = known ? 'known' : skipped.has(id) ? 'skipped' : 'todo';
    const isCore = coreSet.has(id);
    let reason;
    if (isCore) reason = `Core station of the ${line.name} line.`;
    else if (optionalOnLine.has(id)) reason = `Optional on this line, but required before ${requiredBy.join(', ')}.`;
    else reason = `Required before ${requiredBy.join(', ')}` + (s.lineIds.includes(line.id) ? '.' : ` (from the ${index.lineById.get(s.primaryLineId).name} line).`);
    return {
      stationId: id,
      kind: isCore ? 'core' : 'prerequisite',
      status,
      inProgress: statuses[id] === 'in-progress',
      requiredBy,
      onGoalLine: s.lineIds.includes(line.id),
      optionalOnLine: optionalOnLine.has(id),
      interchange: s.lineIds.length > 1,
      proprietary: isProprietary(s),
      reason,
    };
  });

  const warnings = [];
  for (const st of steps) {
    if (st.status !== 'todo') continue;
    for (const p of index.prereqs.get(st.stationId) || []) {
      const ps = steps.find((x) => x.stationId === p);
      if (ps && ps.status === 'skipped') warnings.push({ type: 'skipped-prerequisite', stationId: st.stationId, prerequisiteId: p });
    }
  }
  if (ecosystem === 'open-source-first') {
    for (const st of steps) if (st.proprietary && st.status === 'todo') warnings.push({ type: 'proprietary', stationId: st.stationId });
  }

  const todoIds = steps.filter((s) => s.status === 'todo').map((s) => s.stationId);
  const optionalIds = line.optionalStationIds.filter((id) => !required.has(id));
  const optional = optionalIds.map((id) => {
    const s = index.stationById.get(id);
    const known = isDoneStatus(statuses[id]);
    return { stationId: id, status: known ? 'known' : skipped.has(id) ? 'skipped' : 'todo', proprietary: isProprietary(s), interchange: s.lineIds.length > 1 };
  });
  const optionalTodo = optional.filter((o) => o.status === 'todo').map((o) => o.stationId);

  const effort = { route: sumHours(index, todoIds), optional: sumHours(index, optionalTodo) };
  const hours = validWeeklyHours(options.weeklyHours);
  const weeks = hours === null ? null : {
    weeklyHours: hours,
    route: toWeeks(effort.route, hours),
    withOptional: toWeeks(addRange(effort.route, effort.optional), hours),
  };

  const transfers = steps.filter((s) => s.interchange).map((s) => ({
    stationId: s.stationId,
    otherLineIds: index.stationById.get(s.stationId).lineIds.filter((l) => l !== line.id),
  }));
  const crossover = index.content.lines.filter((l) => l.id !== line.id && l.id !== 'M0').map((l) => ({
    lineId: l.id,
    coveredCore: l.coreStationIds.filter((id) => required.has(id)).length,
    totalCore: l.coreStationIds.length,
  }));

  const milestones = index.content.projects.milestones
    .filter((m) => m.stationIds.some((id) => required.has(id)))
    .map((m) => m.id);

  const done = steps.filter((s) => s.status === 'known').length;
  return {
    goal, line, steps, optional, warnings, transfers, crossover,
    firstUnmet: todoIds.length ? todoIds[0] : null,
    effort, weeks,
    projects: { milestones, capstoneId: goal.capstoneId },
    progress: { done, total: steps.length },
  };
}

const ROLE_RANK = { 'start-here': 0, practice: 1, reference: 2, alternative: 3 };

export function isOpenResource(r) {
  return (r.access === 'free' || r.access === 'free-registration') && !r.ecosystem.includes('esri') && !r.ecosystem.includes('commercial');
}

/**
 * Resources for a station. Unverified ones are hidden by default (they are flagged, never silently
 * recommended); broken/retired ones are never returned as recommendations.
 */
export function pickResources(index, stationId, options = {}) {
  const station = index.stationById.get(stationId);
  if (!station) return { items: [], primary: null, hiddenUnverified: 0, unavailable: 0, empty: true };
  const ecosystem = options.ecosystem || 'no-preference';
  const refs = station.resourceRefs
    .map((rr) => ({ ...rr, resource: index.resourceById.get(rr.resourceId) }))
    .filter((x) => x.resource);
  const verified = refs.filter((x) => x.resource.verification === 'verified');
  const pending = refs.filter((x) => x.resource.verification === 'needs-review');
  const unavailable = refs.filter((x) => x.resource.verification === 'broken' || x.resource.verification === 'retired').length;
  const visible = (options.includeUnverified ? verified.concat(pending) : verified).map((x) => ({ ...x, needsReview: x.resource.verification !== 'verified' }));
  const key = (x) => [x.needsReview ? 1 : 0, ecosystem === 'open-source-first' && !isOpenResource(x.resource) ? 1 : 0, ROLE_RANK[x.role] ?? 9];
  visible.sort((a, b) => {
    const ka = key(a), kb = key(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
    return a.resourceId < b.resourceId ? -1 : 1;
  });
  return {
    items: visible,
    primary: visible[0] || null,
    hiddenUnverified: options.includeUnverified ? 0 : pending.length,
    unavailable,
    empty: visible.length === 0,
  };
}
