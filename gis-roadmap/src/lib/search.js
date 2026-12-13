// Diacritic- and case-tolerant search plus filters over stations (pure, offline).

const EXTRA_FOLD = { 'ł': 'l', 'đ': 'd', 'ø': 'o', 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'ı': 'i', 'þ': 'th' };

/** Lowercase, strip diacritics (á→a, ž→z, ł→l …), turn punctuation into spaces. */
export function normalizeText(input) {
  let s = String(input == null ? '' : input).toLowerCase();
  s = s.replace(/[łđøßæœıþ]/g, (c) => EXTRA_FOLD[c]);
  s = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
  s = s.replace(/[^a-z0-9+#]+/g, ' ').trim();
  return s;
}

export function tokenize(input) {
  const n = normalizeText(input);
  return n ? n.split(' ') : [];
}

/** Pre-normalise the searchable text of every station once. */
export function buildSearchIndex(index) {
  const entries = [];
  for (const s of index.content.stations) {
    const lineNames = s.lineIds.map((id) => index.lineById.get(id).name).join(' ');
    entries.push({
      id: s.id,
      idN: normalizeText(s.id),
      name: normalizeText(s.name + ' ' + s.shortLabel),
      aliases: normalizeText(s.aliases.join(' ')),
      tags: normalizeText(s.tags.join(' ')),
      summary: normalizeText(s.summary + ' ' + s.whyItMatters),
      objectives: normalizeText(s.objectives.join(' ')),
      lines: normalizeText(lineNames + ' ' + s.lineIds.join(' ')),
    });
  }
  return entries;
}

function wordPrefix(haystack, token) {
  // true when some word in `haystack` starts with token
  return (' ' + haystack).includes(' ' + token);
}

function scoreToken(e, t) {
  if (e.idN === t) return 100;
  let best = 0;
  const hit = (field, weightWord, weightSub) => {
    if (!field) return;
    if (wordPrefix(field, t)) best = Math.max(best, weightWord);
    else if (t.length >= 3 && field.includes(t)) best = Math.max(best, weightSub);
  };
  hit(e.name, 40, 20);
  hit(e.aliases, 35, 18);
  hit(e.tags, 25, 12);
  hit(e.lines, 15, 6);
  hit(e.summary, 8, 3);
  hit(e.objectives, 4, 2);
  if (e.idN.startsWith(t) && t.length >= 2) best = Math.max(best, 30);
  return best;
}

/**
 * Returns [{ id, score }] best first. Every query token has to match somewhere (AND);
 * an empty query returns an empty array (callers show the unfiltered list instead).
 */
export function searchStations(searchIndex, query) {
  const tokens = tokenize(query);
  if (!tokens.length) return [];
  const out = [];
  for (const e of searchIndex) {
    let total = 0, ok = true;
    for (const t of tokens) {
      const sc = scoreToken(e, t);
      if (sc === 0) { ok = false; break; }
      total += sc;
    }
    if (ok) out.push({ id: e.id, score: total });
  }
  out.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  return out;
}

/**
 * filters: { lineId, difficulty, ecosystem, status, priority: 'core'|'optional' }  (all optional)
 * `statuses` maps station id -> status (missing = 'not-started').
 */
export function filterStations(index, stations, filters = {}, statuses = {}) {
  return stations.filter((s) => {
    if (filters.lineId && !s.lineIds.includes(filters.lineId)) return false;
    if (filters.difficulty && s.difficulty !== filters.difficulty) return false;
    if (filters.ecosystem && !s.ecosystem.includes(filters.ecosystem)) return false;
    if (filters.status && (statuses[s.id] || 'not-started') !== filters.status) return false;
    if (filters.priority) {
      const set = filters.priority === 'core' ? index.coreOn : index.optionalOn;
      const lines = set.get(s.id);
      if (!lines || (filters.lineId ? !lines.has(filters.lineId) : lines.size === 0)) return false;
    }
    return true;
  });
}
