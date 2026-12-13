// Interactive metro map (SVG). Pan/zoom with mouse, wheel, touch (pinch) and keyboard.
// Stations are real buttons (roving tabindex, arrow-key navigation); labels live in screen space so
// they stay legible at every zoom level and are culled by priority when they would collide.

import { h, clear } from './dom.js';
import { prerequisiteClosure } from '../lib/graph.js';
import { STATUS_LABELS, DIFFICULTY_LABELS } from '../lib/format.js';

const NODE_R = 9;
const LABEL_FONT = 12;
const LABEL_H = 16;
const MIN_K_FACTOR = 0.8;   // relative to the "fit" scale
const MAX_K = 3.2;

const labelW = (text) => Math.round(text.length * 6.5 + 8);
const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createMetroMap(app, { onSelect }) {
  const { content, index } = app;
  const layout = content.layout;
  const [, , VW, VH] = layout.viewBox;
  const nodeById = new Map(layout.nodes.map((n) => [n.stationId, n]));
  const lineById = index.lineById;

  let size = { w: 0, h: 0 };
  let T = { k: 1, tx: 0, ty: 0 };
  let fitK = 1;
  let view = { statuses: {}, selected: null, highlightLine: null, matches: null, focusId: null };
  let rafLabels = 0;
  let animFrame = 0;

  // ---- DOM -----------------------------------------------------------------------------
  const svg = h('svg:svg', {
    class: 'metro-svg', role: 'group', tabindex: '-1',
    'aria-label': `Metro map of ${content.stations.length} geospatial skills. Use the arrow keys to move between stations, Enter to open one, plus and minus to zoom.`,
    focusable: 'false',
  });
  const defs = h('svg:defs', null,
    h('svg:marker', { id: 'gm-arrow', viewBox: '0 0 10 10', refX: '8.5', refY: '5', markerWidth: '7', markerHeight: '7', orient: 'auto-start-reverse' },
      h('svg:path', { d: 'M0 0L10 5L0 10z', class: 'arrow-head' })));
  const viewport = h('svg:g', { class: 'viewport' });
  const gTracks = h('svg:g', { class: 'tracks' });
  const gEdges = h('svg:g', { class: 'edges' });
  const gEnd = h('svg:g', { class: 'endpoints' });
  const gStations = h('svg:g', { class: 'stations' });
  const gLabels = h('svg:g', { class: 'labels', 'aria-hidden': 'true' });
  viewport.append(gTracks, gEdges, gEnd, gStations);
  svg.append(defs, viewport, gLabels);

  const trackEls = [];
  for (const t of layout.tracks) {
    const g = h('svg:g', { class: 'track', 'data-line': t.lineId });
    for (const s of t.segments) g.appendChild(h('svg:path', { d: s.path, class: 'seg', 'data-from': s.from, 'data-to': s.to }));
    gTracks.appendChild(g);
    trackEls.push(g);
  }
  for (const e of layout.endpoints) {
    const l = lineById.get(e.lineId);
    gEnd.appendChild(h('svg:g', { class: 'endpoint', 'data-line': e.lineId, transform: `translate(${e.x} ${e.y})` },
      h('svg:title', null, `${l.name} — ${l.destination}`),
      h('svg:g', { class: 'st-inner' },
        h('svg:rect', { x: -26, y: -12, width: 52, height: 24, rx: 12, class: 'badge' }),
        h('svg:text', { x: 0, y: 4.5, 'text-anchor': 'middle', class: 'badge-text' }, e.lineId))));
  }

  const stationEls = new Map();
  const labelEls = new Map();
  const order = content.stations.slice().sort((a, b) => a.lineIds[0].localeCompare(b.lineIds[0]) || a.id.localeCompare(b.id));
  for (const s of order) {
    const n = nodeById.get(s.id);
    const inter = s.lineIds.length > 1;
    const r = inter ? NODE_R + Math.min(8, (s.lineIds.length - 1) * 2) : NODE_R - 1;
    const g = h('svg:g', {
      class: 'station' + (inter ? ' interchange' : ''), 'data-id': s.id, role: 'button', tabindex: '-1',
      transform: `translate(${n.x} ${n.y})`,
      'aria-label': `${s.id} ${s.name}. ${DIFFICULTY_LABELS[s.difficulty]}. ${inter ? 'Interchange of lines ' + s.lineIds.join(', ') : 'Line ' + s.lineIds[0]}.`,
    },
      h('svg:g', { class: 'st-inner' },
        h('svg:circle', { r: Math.max(r + 8, 16), class: 'hit' }),
        h('svg:circle', { r: r + 5, class: 'halo' }),
        h('svg:circle', { r, class: 'ring' }),
        h('svg:path', { class: 'half', d: `M0 ${-r + 2.2}A${r - 2.2} ${r - 2.2} 0 0 0 0 ${r - 2.2}z` }),
        h('svg:path', { class: 'check', d: `M${-r * 0.42} ${r * 0.02}L${-r * 0.1} ${r * 0.36}L${r * 0.48} ${-r * 0.34}` })));
    gStations.appendChild(g);
    stationEls.set(s.id, g);
    const lab = h('svg:text', { class: 'label', 'data-id': s.id }, s.shortLabel);
    gLabels.appendChild(lab);
    labelEls.set(s.id, lab);
  }
  let focusId = order[0].id;
  stationEls.get(focusId).setAttribute('tabindex', '0');

  const controls = h('div', { class: 'map-controls', role: 'group', 'aria-label': 'Map zoom' },
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Zoom in', onClick: () => zoomBy(1.35) }, '+'),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Zoom out', onClick: () => zoomBy(1 / 1.35) }, '−'),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Fit the whole map', onClick: () => fit(true) }, '⤢'));
  const el = h('div', { class: 'map-wrap' }, svg, controls);

  // ---- transform ---------------------------------------------------------------------
  function clampT(t) {
    const k = Math.min(MAX_K, Math.max(fitK * MIN_K_FACTOR, t.k));
    const margin = 80;
    const cw = VW * k, ch = VH * k;
    let tx = t.tx, ty = t.ty;
    tx = cw + 2 * margin <= size.w ? (size.w - cw) / 2 : Math.min(margin, Math.max(size.w - cw - margin, tx));
    ty = ch + 2 * margin <= size.h ? (size.h - ch) / 2 : Math.min(margin, Math.max(size.h - ch - margin, ty));
    return { k, tx, ty };
  }
  function applyT(next) {
    T = clampT(next);
    viewport.setAttribute('transform', `translate(${T.tx.toFixed(2)} ${T.ty.toFixed(2)}) scale(${T.k.toFixed(4)})`);
    const ss = Math.min(1.9, Math.max(0.85, Math.pow(T.k, -0.55)));
    svg.style.setProperty('--ss', ss.toFixed(3));
    scheduleLabels();
  }
  function fit(animate) {
    if (!size.w || !size.h) return;
    fitK = Math.min(size.w / VW, size.h / VH) * 0.96;
    const k = fitK;
    goTo({ k, tx: (size.w - VW * k) / 2, ty: (size.h - VH * k) / 2 }, animate);
  }
  function goTo(target, animate) {
    cancelAnimationFrame(animFrame);
    const to = clampT(target);
    if (!animate || reduceMotion()) { applyT(to); return; }
    const from = { ...T };
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / 260);
      const e = 1 - Math.pow(1 - p, 3);
      applyT({ k: from.k + (to.k - from.k) * e, tx: from.tx + (to.tx - from.tx) * e, ty: from.ty + (to.ty - from.ty) * e });
      if (p < 1) animFrame = requestAnimationFrame(step);
    };
    animFrame = requestAnimationFrame(step);
  }
  function zoomAbout(cx, cy, factor) {
    const k = Math.min(MAX_K, Math.max(fitK * MIN_K_FACTOR, T.k * factor));
    const f = k / T.k;
    applyT({ k, tx: cx - (cx - T.tx) * f, ty: cy - (cy - T.ty) * f });
  }
  function zoomBy(factor) { goTo(zoomTarget(size.w / 2, size.h / 2, factor), true); }
  function zoomTarget(cx, cy, factor) {
    const k = Math.min(MAX_K, Math.max(fitK * MIN_K_FACTOR, T.k * factor));
    const f = k / T.k;
    return { k, tx: cx - (cx - T.tx) * f, ty: cy - (cy - T.ty) * f };
  }
  let pendingFocus = null;
  function focusStation(id, { minZoom = 0.85 } = {}) {
    const n = nodeById.get(id);
    if (!n) return;
    if (!size.w) { pendingFocus = { id, minZoom }; return; }
    const k = Math.min(MAX_K, Math.max(T.k, fitK * 1.0, Math.min(minZoom, MAX_K)));
    goTo({ k, tx: size.w / 2 - n.x * k, ty: size.h / 2 - n.y * k }, true);
  }

  // ---- labels (screen space, priority-culled) -----------------------------------------
  function scheduleLabels() {
    if (rafLabels) return;
    rafLabels = requestAnimationFrame(() => { rafLabels = 0; layoutLabels(); });
  }
  function layoutLabels() {
    if (!size.w) return;
    const ss = parseFloat(svg.style.getPropertyValue('--ss')) || 1;
    // labels must not cover line-end badges or other stations, so those are fixed obstacles
    const placed = [];
    const unit = ss * T.k;
    for (const e of layout.endpoints) {
      placed.push({ x: T.k * e.x + T.tx - 26 * unit, y: T.k * e.y + T.ty - 12 * unit, w: 52 * unit, h: 24 * unit });
    }
    for (const n2 of layout.nodes) {
      const r2 = (NODE_R + (index.stationById.get(n2.stationId).lineIds.length > 1 ? 4 : 0)) * unit;
      placed.push({ x: T.k * n2.x + T.tx - r2, y: T.k * n2.y + T.ty - r2, w: 2 * r2, h: 2 * r2 });
    }
    const hit = (a, b) => !(a.x + a.w + 2 <= b.x || b.x + b.w + 2 <= a.x || a.y + a.h + 1 <= b.y || b.y + b.h + 1 <= a.y);
    const ids = layout.nodes.slice().sort((a, b) => {
      const pa = a.stationId === view.selected ? 0 : a.labelPriority, pb = b.stationId === view.selected ? 0 : b.labelPriority;
      return pa - pb || (a.stationId < b.stationId ? -1 : 1);
    });
    const dimSet = highlightSet();
    for (const n of ids) {
      const lab = labelEls.get(n.stationId);
      const s = index.stationById.get(n.stationId);
      const sx = T.k * n.x + T.tx, sy = T.k * n.y + T.ty;
      const isSel = n.stationId === view.selected;
      const r = (NODE_R + (s.lineIds.length > 1 ? 4 : 0)) * ss * T.k + 5;
      const w = labelW(s.shortLabel);
      const cands = [n.labelPosition, ...['top', 'bottom', 'right', 'left'].filter((p) => p !== n.labelPosition)];
      let chosen = null;
      if (sx > -20 && sx < size.w + 20 && sy > -20 && sy < size.h + 20) {
        for (const pos of cands) {
          let box;
          if (pos === 'top') box = { x: sx - w / 2, y: sy - r - LABEL_H, w, h: LABEL_H };
          else if (pos === 'bottom') box = { x: sx - w / 2, y: sy + r, w, h: LABEL_H };
          else if (pos === 'left') box = { x: sx - r - w, y: sy - LABEL_H / 2, w, h: LABEL_H };
          else box = { x: sx + r, y: sy - LABEL_H / 2, w, h: LABEL_H };
          if (box.x < 2 || box.y < 2 || box.x + box.w > size.w - 2 || box.y + box.h > size.h - 2) continue;
          if (placed.some((p) => hit(p, box))) continue;
          chosen = { pos, box };
          break;
        }
      }
      if (!chosen && !(isSel)) { lab.setAttribute('visibility', 'hidden'); continue; }
      if (!chosen) {
        const box = { x: sx - w / 2, y: sy - r - LABEL_H, w, h: LABEL_H };
        chosen = { pos: 'top', box };
      }
      placed.push(chosen.box);
      const { pos, box } = chosen;
      const anchor = pos === 'left' ? 'end' : pos === 'right' ? 'start' : 'middle';
      const tx = anchor === 'end' ? box.x + box.w - 4 : anchor === 'start' ? box.x + 4 : box.x + box.w / 2;
      lab.setAttribute('x', tx.toFixed(1));
      lab.setAttribute('y', (box.y + LABEL_H - 4).toFixed(1));
      lab.setAttribute('text-anchor', anchor);
      lab.setAttribute('visibility', 'visible');
      lab.classList.toggle('is-selected', isSel);
      lab.classList.toggle('is-dim', !!dimSet && !dimSet.has(n.stationId));
    }
  }

  // ---- state -> classes ---------------------------------------------------------------------
  let closure = new Set(), directPre = [], directDep = [];
  function highlightSet() {
    if (view.selected) return new Set([view.selected, ...closure, ...directDep]);
    if (view.highlightLine) return new Set(lineById.get(view.highlightLine).orderedStationIds);
    if (view.matches) return view.matches;
    return null;
  }
  function update(next) {
    const prevSel = view.selected;
    view = { ...view, ...next };
    if (view.selected !== prevSel || next.forceEdges) {
      closure = new Set(); directPre = []; directDep = [];
      if (view.selected && index.stationById.has(view.selected)) {
        closure = prerequisiteClosure(index.prereqs, [view.selected]);
        closure.delete(view.selected);
        directPre = index.prereqs.get(view.selected) || [];
        directDep = index.dependents.get(view.selected) || [];
      }
      drawEdges();
    }
    const dim = highlightSet();
    svg.classList.toggle('has-selection', !!view.selected);
    for (const [id, g] of stationEls) {
      const st = view.statuses[id] || 'not-started';
      g.setAttribute('data-status', st);
      g.classList.toggle('is-selected', id === view.selected);
      g.classList.toggle('is-prereq', closure.has(id));
      g.classList.toggle('is-dim', !!dim && !dim.has(id));
      const s = index.stationById.get(id);
      const interchange = s.lineIds.length > 1;
      g.setAttribute('aria-label', `${s.id} ${s.name}. ${DIFFICULTY_LABELS[s.difficulty]}. ${interchange ? 'Interchange of lines ' + s.lineIds.join(', ') : 'Line ' + s.lineIds[0]}. ${STATUS_LABELS[st]}.`);
      g.setAttribute('aria-pressed', id === view.selected ? 'true' : 'false');
    }
    for (const g of trackEls) {
      const lid = g.getAttribute('data-line');
      let dimmed = false;
      if (view.selected) dimmed = !index.stationById.get(view.selected).lineIds.includes(lid);
      else if (view.highlightLine) dimmed = lid !== view.highlightLine;
      g.classList.toggle('is-dim', dimmed);
    }
    for (const g of gEnd.children) {
      const lid = g.getAttribute('data-line');
      g.classList.toggle('is-dim', !!view.highlightLine && lid !== view.highlightLine);
    }
    scheduleLabels();
  }
  function drawEdges() {
    clear(gEdges);
    if (!view.selected) return;
    const sel = nodeById.get(view.selected);
    const curve = (a, b, cls, arrow) => {
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const off = Math.min(60, len * 0.18);
      const cx = (a.x + b.x) / 2 - (dy / len) * off, cy = (a.y + b.y) / 2 + (dx / len) * off;
      // stop short of the station rings
      const sa = 14 / len, sb = 16 / len;
      const p0 = { x: a.x + dx * sa, y: a.y + dy * sa }, p1 = { x: b.x - dx * sb, y: b.y - dy * sb };
      return h('svg:path', { d: `M${p0.x.toFixed(1)} ${p0.y.toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`, class: cls, 'marker-end': arrow ? 'url(#gm-arrow)' : null });
    };
    for (const p of directPre) { const n = nodeById.get(p); if (n) gEdges.appendChild(curve(n, sel, 'edge edge-pre', true)); }
    for (const d of directDep) { const n = nodeById.get(d); if (n) gEdges.appendChild(curve(sel, n, 'edge edge-dep', false)); }
  }

  // ---- interaction --------------------------------------------------------------------------
  const pointers = new Map();
  let drag = null, pinch = null, dragged = false;
  svg.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragged = false;
    if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, tx: T.tx, ty: T.ty, moved: false };
    if (pointers.size === 2) {
      const [a, b] = Array.from(pointers.values());
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: T.k };
      drag = null;
    }
  });
  svg.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const rect = svg.getBoundingClientRect();
    if (pinch && pointers.size === 2) {
      const [a, b] = Array.from(pointers.values());
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.d > 0) {
        const cx = (a.x + b.x) / 2 - rect.left, cy = (a.y + b.y) / 2 - rect.top;
        zoomAbout(cx, cy, (pinch.k * d / pinch.d) / T.k);
      }
      dragged = true;
      return;
    }
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 5) {
        drag.moved = true; dragged = true;
        try { svg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        svg.classList.add('is-panning');
      }
      if (drag.moved) applyT({ k: T.k, tx: drag.tx + dx, ty: drag.ty + dy });
    }
  });
  const endPointer = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) { drag = null; svg.classList.remove('is-panning'); }
    try { svg.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  };
  svg.addEventListener('pointerup', endPointer);
  svg.addEventListener('pointercancel', endPointer);
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = svg.getBoundingClientRect();
    zoomAbout(e.clientX - rect.left, e.clientY - rect.top, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)));
  }, { passive: false });
  svg.addEventListener('click', (e) => {
    if (dragged) { dragged = false; return; }
    const g = e.target.closest ? e.target.closest('.station') : null;
    if (g) { setFocus(g.getAttribute('data-id'), false); onSelect(g.getAttribute('data-id')); }
    else if (view.selected) onSelect(null);
  });

  function setFocus(id, focus = true) {
    if (!stationEls.has(id)) return;
    stationEls.get(focusId).setAttribute('tabindex', '-1');
    focusId = id;
    const g = stationEls.get(id);
    g.setAttribute('tabindex', '0');
    if (focus) g.focus({ preventScroll: true });
  }
  function neighbour(fromId, dir) {
    const a = nodeById.get(fromId);
    let best = null, bestScore = Infinity;
    for (const n of layout.nodes) {
      if (n.stationId === fromId) continue;
      const dx = n.x - a.x, dy = n.y - a.y;
      const along = dx * dir.x + dy * dir.y;
      if (along <= 1) continue;
      const across = Math.abs(dx * dir.y - dy * dir.x);
      if (across > along * 1.4) continue;
      const score = along + across * 1.5;
      if (score < bestScore) { bestScore = score; best = n.stationId; }
    }
    return best;
  }
  svg.addEventListener('keydown', (e) => {
    const g = e.target.closest ? e.target.closest('.station') : null;
    const dirs = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };
    if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onSelect(g.getAttribute('data-id')); return; }
    if (g && dirs[e.key]) {
      e.preventDefault();
      const next = neighbour(g.getAttribute('data-id'), dirs[e.key]);
      if (next) {
        setFocus(next);
        const n = nodeById.get(next);
        const sx = T.k * n.x + T.tx, sy = T.k * n.y + T.ty;
        if (sx < 40 || sy < 40 || sx > size.w - 40 || sy > size.h - 40) goTo({ k: T.k, tx: size.w / 2 - n.x * T.k, ty: size.h / 2 - n.y * T.k }, true);
      }
      return;
    }
    if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomBy(1.35); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomBy(1 / 1.35); }
    else if (e.key === '0') { e.preventDefault(); fit(true); }
    else if (e.key === 'Escape' && view.selected) { onSelect(null); }
  });

  // ---- sizing ---------------------------------------------------------------------------------------
  function resize() {
    const r = svg.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return;
    const first = size.w === 0;
    const wasFit = Math.abs(T.k - fitK) < 1e-3;
    size = { w: r.width, h: r.height };
    svg.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`);
    fitK = Math.min(size.w / VW, size.h / VH) * 0.96;
    if (first || wasFit) fit(false); else applyT(T);
    if (pendingFocus) { const p = pendingFocus; pendingFocus = null; focusStation(p.id, { minZoom: p.minZoom }); }
  }
  let ro = null;
  if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(() => resize()); ro.observe(el); }
  window.addEventListener('resize', resize);

  return {
    el, update, fit: () => fit(true), zoomBy, focusStation, resize,
    focusFirst: () => setFocus(view.selected || focusId),
    destroy() { if (ro) ro.disconnect(); window.removeEventListener('resize', resize); cancelAnimationFrame(animFrame); cancelAnimationFrame(rafLabels); },
    // for tests
    _debug: { transform: () => ({ ...T }), fitK: () => fitK },
  };
}
