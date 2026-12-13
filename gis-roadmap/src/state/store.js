// Minimal observable store.
export function createStore(initial) {
  let state = initial;
  const subs = new Set();
  return {
    get: () => state,
    set(patch) {
      state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
      for (const f of Array.from(subs)) f(state);
    },
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
  };
}
