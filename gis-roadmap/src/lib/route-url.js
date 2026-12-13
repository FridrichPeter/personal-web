// Hash routing: "#/explore?station=E03&line=M3". Pure parse/build, no DOM.
// Unknown views fall back to "explore"; unknown/invalid params are dropped by sanitizeParams.

export const VIEWS = ['explore', 'route', 'resources', 'project', 'progress', 'about'];
export const DEFAULT_VIEW = 'explore';

const PARAM_PATTERNS = {
  station: /^(?:AI|[FADEUR])\d{2}$/,
  line: /^M[0-6]$/,
  goal: /^[a-z][a-z-]{1,30}$/,
  q: /^.{0,80}$/,
  view: /^(?:map|list)$/,
  start: /^[a-z][a-z-]{1,30}$/,
  eco: /^(?:open-source-first|esri-inclusive|no-preference)$/,
  hours: /^\d{1,2}$/,
  milestone: /^(?:P0[1-7]|CAP-M[0-6])$/,
};

export function parseHash(hash) {
  let h = typeof hash === 'string' ? hash : '';
  if (h.startsWith('#')) h = h.slice(1);
  if (h.startsWith('/')) h = h.slice(1);
  const qi = h.indexOf('?');
  const path = qi === -1 ? h : h.slice(0, qi);
  const query = qi === -1 ? '' : h.slice(qi + 1);
  const view = VIEWS.includes(path.replace(/\/+$/, '')) ? path.replace(/\/+$/, '') : DEFAULT_VIEW;
  const params = {};
  if (query) {
    for (const part of query.split('&')) {
      if (!part) continue;
      const eq = part.indexOf('=');
      const rawKey = eq === -1 ? part : part.slice(0, eq);
      const rawVal = eq === -1 ? '' : part.slice(eq + 1);
      let key, val;
      try { key = decodeURIComponent(rawKey); val = decodeURIComponent(rawVal.replace(/\+/g, ' ')); } catch (e) { continue; }
      if (Object.prototype.hasOwnProperty.call(PARAM_PATTERNS, key) && PARAM_PATTERNS[key].test(val) && !(key in params)) params[key] = val;
    }
  }
  return { view, params, known: VIEWS.includes(path.replace(/\/+$/, '')) };
}

export function buildHash(view, params = {}) {
  const v = VIEWS.includes(view) ? view : DEFAULT_VIEW;
  const parts = [];
  for (const key of Object.keys(PARAM_PATTERNS)) {
    const val = params[key];
    if (val === undefined || val === null || val === '') continue;
    if (!PARAM_PATTERNS[key].test(String(val))) continue;
    parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(val)));
  }
  return '#/' + v + (parts.length ? '?' + parts.join('&') : '');
}
