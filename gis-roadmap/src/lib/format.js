// Small formatting helpers (pure).

export const STATUS_LABELS = {
  'not-started': 'Not started',
  'in-progress': 'In progress',
  'completed': 'Completed',
  'already-know': 'Already know',
};

export const DIFFICULTY_LABELS = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };

export const ACCESS_LABELS = {
  'free': 'Free',
  'free-registration': 'Free (registration)',
  'freemium': 'Freemium',
  'paid': 'Paid',
  'license-required': 'License required',
  'unknown': 'Access unknown',
};

export const ECOSYSTEM_LABELS = {
  conceptual: 'Conceptual',
  'open-source': 'Open source',
  esri: 'Esri',
  commercial: 'Commercial',
  cloud: 'Cloud',
};

export function formatHours(range) {
  if (!range) return '';
  return range.min === range.max ? `${range.min} h` : `${range.min}–${range.max} h`;
}

export function formatWeeks(weeks) {
  if (!weeks) return '';
  return weeks.min === weeks.max ? `${weeks.min} wk` : `${weeks.min}–${weeks.max} wk`;
}

/** Valid weekly availability: finite number, 1..80. Anything else means "not provided". */
export function validWeeklyHours(v) {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 1 && n <= 80 ? n : null;
}

/** Round a total-hours range up to whole weeks for a given weekly availability. */
export function toWeeks(hours, weeklyHours) {
  const w = validWeeklyHours(weeklyHours);
  if (w === null || !hours) return null;
  return { min: Math.max(0, Math.ceil(hours.min / w)), max: Math.max(0, Math.ceil(hours.max / w)) };
}

export function addRange(a, b) {
  return { min: a.min + b.min, max: a.max + b.max };
}

/** HTML-escape for the few places that build strings; most UI uses textContent. */
export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Short relative-free date for display, e.g. "2026-12-11" stays as-is (no locale surprises). */
export function formatDate(iso) {
  return typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : '';
}
