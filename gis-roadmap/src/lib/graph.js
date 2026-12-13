// Prerequisite graph helpers. Pure functions, no DOM, no Node-only APIs
// (shared by the browser app, the content validator and the unit tests).

/** Build a Map id -> array of hard prerequisite ids from a stations array. */
export function buildPrereqMap(stations) {
  const map = new Map();
  for (const s of stations) map.set(s.id, Array.isArray(s.prerequisites) ? s.prerequisites.slice() : []);
  return map;
}

/** Invert a prerequisite map: id -> ids that directly depend on it. */
export function buildDependentMap(prereqs) {
  const dep = new Map();
  for (const id of prereqs.keys()) dep.set(id, []);
  for (const [id, list] of prereqs) {
    for (const p of list) {
      if (!dep.has(p)) dep.set(p, []);
      dep.get(p).push(id);
    }
  }
  for (const list of dep.values()) list.sort();
  return dep;
}

/**
 * Detect a cycle. Returns null when the graph is a DAG, otherwise the ids of
 * one cycle in order (first id repeated at the end). Unknown ids are ignored
 * here; reference integrity is checked elsewhere.
 */
export function findCycle(prereqs) {
  const WHITE = 0, GREY = 1, BLACK = 2;
  const color = new Map();
  for (const id of prereqs.keys()) color.set(id, WHITE);
  const ids = Array.from(prereqs.keys()).sort();
  for (const root of ids) {
    if (color.get(root) !== WHITE) continue;
    // iterative DFS so that a very deep (malformed) chain cannot overflow the stack
    const stack = [{ id: root, i: 0 }];
    const path = [root];
    color.set(root, GREY);
    while (stack.length) {
      const frame = stack[stack.length - 1];
      const next = prereqs.get(frame.id) || [];
      if (frame.i >= next.length) {
        color.set(frame.id, BLACK);
        stack.pop();
        path.pop();
        continue;
      }
      const child = next[frame.i++];
      if (!prereqs.has(child)) continue;
      const c = color.get(child);
      if (c === GREY) {
        const start = path.indexOf(child);
        return path.slice(start).concat(child);
      }
      if (c === WHITE) {
        color.set(child, GREY);
        stack.push({ id: child, i: 0 });
        path.push(child);
      }
    }
  }
  return null;
}

/** Transitive closure over hard prerequisites, including the start ids. Unknown ids are skipped. */
export function prerequisiteClosure(prereqs, startIds) {
  const seen = new Set();
  const stack = [];
  for (const id of startIds) if (prereqs.has(id) && !seen.has(id)) { seen.add(id); stack.push(id); }
  while (stack.length) {
    const id = stack.pop();
    for (const p of prereqs.get(id) || []) {
      if (prereqs.has(p) && !seen.has(p)) { seen.add(p); stack.push(p); }
    }
  }
  return seen;
}

/**
 * Stable topological sort of `ids` (a subset of the graph).
 * Prerequisites outside the subset are ignored. At every step the available node
 * with the lowest (rank, id) is emitted; rank(id) is a number (lower = earlier).
 * Throws on a cycle so malformed data can never produce a silently wrong route.
 */
export function stableTopologicalSort(ids, prereqs, rank = () => 0) {
  const subset = new Set(ids);
  const remaining = new Set(subset);
  const done = new Set();
  const out = [];
  const key = (id) => { const r = rank(id); return Number.isFinite(r) ? r : Number.MAX_SAFE_INTEGER; };
  while (remaining.size) {
    let best = null, bestKey = null;
    for (const id of remaining) {
      const ready = (prereqs.get(id) || []).every((p) => !subset.has(p) || done.has(p));
      if (!ready) continue;
      const k = key(id);
      if (best === null || k < bestKey || (k === bestKey && id < best)) { best = id; bestKey = k; }
    }
    if (best === null) throw new Error('Prerequisite cycle among: ' + Array.from(remaining).sort().join(', '));
    remaining.delete(best);
    done.add(best);
    out.push(best);
  }
  return out;
}
