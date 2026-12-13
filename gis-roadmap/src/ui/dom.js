// Tiny DOM builder. Text is always inserted with text nodes (never innerHTML), so content
// from JSON files can never inject markup.

const SVG_NS = 'http://www.w3.org/2000/svg';

export function h(tag, attrs, ...children) {
  const svg = tag.startsWith('svg:');
  const el = svg ? document.createElementNS(SVG_NS, tag.slice(4)) : document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.setAttribute('class', v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children) {
    if (c === undefined || c === null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else if (c instanceof Node) el.appendChild(c);
    else el.appendChild(document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

/** Only https links (and same-page hashes) are ever rendered as hrefs. */
export function safeHref(url) {
  try {
    const u = new URL(url, document.baseURI);
    if (u.protocol === 'https:') return u.href;
  } catch (e) { /* fall through */ }
  return null;
}

/** External link: opens in a new tab, no referrer, readable name. */
export function extLink(url, text, attrs = {}) {
  const href = safeHref(url);
  if (!href) return h('span', null, text);
  return h('a', { href, target: '_blank', rel: 'noopener noreferrer', ...attrs }, text, h('span', { class: 'sr-only' }, ' (opens in a new tab)'));
}

let uid = 0;
export const nextId = (prefix = 'id') => `${prefix}-${++uid}`;

/** Visually hidden live region announcements. */
export function announce(message) {
  const region = document.getElementById('live-region');
  if (!region) return;
  region.textContent = '';
  setTimeout(() => { region.textContent = message; }, 30);
}

/**
 * Rebuild `container` with `fn(container)` while keeping keyboard focus on the element
 * that carries the same data-fk (focus key), so re-rendering after an action does not lose focus.
 */
export function rebuild(container, fn) {
  const active = document.activeElement;
  const key = active && container.contains(active) ? active.getAttribute('data-fk') : null;
  clear(container);
  fn(container);
  if (key) {
    const again = Array.from(container.querySelectorAll('[data-fk]')).find((e) => e.getAttribute('data-fk') === key);
    if (again) again.focus({ preventScroll: true });
  }
}
