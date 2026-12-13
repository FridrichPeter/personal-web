// My Route: short optional wizard + a computed, editable learning route.

import { h, rebuild, nextId } from '../ui/dom.js';
import { planRoute } from '../lib/planner.js';
import { statusMap } from '../lib/progress.js';
import { STATUS_LABELS, formatHours, formatWeeks, validWeeklyHours } from '../lib/format.js';
import { STATUSES } from '../lib/schema.js';
import { stationLink, lineChip } from '../ui/panel.js';

export function mountRoute(container, app) {
  const { index, content, store, actions } = app;
  const h1 = h('h1', { tabindex: '-1', class: 'view-title' }, 'My route');
  const lede = h('p', { class: 'lede' }, 'Answer as much or as little as you like — everything is optional and stays in your browser. The route is a recommendation you can change at any time.');

  // ---- wizard (built once so typing keeps focus) --------------------------------------------------
  const goalSel = h('select', { id: 'rt-goal', onChange: (e) => setGoal(e.target.value) },
    h('option', { value: '' }, 'Just exploring — no goal yet'),
    content.goals.goals.map((g) => h('option', { value: g.id }, `${g.name} — ${g.tagline}`)));
  const startGroup = radioGroup('rt-start', 'Where are you starting from?', content.goals.startingPoints.map((s) => [s.id, s.name, s.description]), (v) => { actions.setPrefs({ startingPoint: v }); });
  const ecoGroup = radioGroup('rt-eco', 'Tool preference', content.goals.ecosystems.map((e) => [e.id, e.name]), (v) => actions.setPrefs({ ecosystem: v === 'no-preference' ? undefined : v }));
  const hoursInput = h('input', { type: 'number', id: 'rt-hours', min: '1', max: '80', step: '1', inputmode: 'numeric', 'aria-describedby': 'rt-hours-help', onInput: (e) => onHours(e.target.value) });
  const hoursHelp = h('p', { id: 'rt-hours-help', class: 'muted small', 'aria-live': 'polite' }, 'Optional. Used only to turn hours into a rough number of weeks.');
  const hoursQuick = h('div', { class: 'quick' }, content.goals.weeklyHoursOptions.map((n) => h('button', { type: 'button', class: 'btn small', onClick: () => { hoursInput.value = String(n); onHours(String(n)); } }, `${n} h`)));
  const suggestBox = h('div', { class: 'suggest', 'aria-live': 'polite' });

  const wizard = h('form', { class: 'wizard card', onSubmit: (e) => e.preventDefault(), 'aria-label': 'Route options' },
    h('div', { class: 'wizard-grid' },
      h('div', null, startGroup.el, suggestBox),
      h('div', null,
        h('div', { class: 'field' }, h('label', { for: 'rt-goal' }, 'Where do you want to go?'), goalSel),
        h('div', { class: 'field' }, h('label', { for: 'rt-hours' }, 'Hours per week you can study'), hoursInput, hoursQuick, hoursHelp),
        ecoGroup.el)));

  const result = h('div', { class: 'route-result', 'aria-live': 'off' });
  container.append(h1, lede, wizard, result);

  function onHours(raw) {
    const v = raw === '' ? null : validWeeklyHours(raw);
    if (raw !== '' && v === null) {
      // never keep showing a week estimate that belongs to a different (earlier) number
      hoursHelp.textContent = 'Please enter a whole number of hours between 1 and 80, or leave it empty.';
      hoursHelp.classList.add('error');
      if (store.get().progress.preferences.weeklyHours) actions.setPrefs({ weeklyHours: undefined });
      return;
    }
    hoursHelp.classList.remove('error');
    hoursHelp.textContent = 'Optional. Used only to turn hours into a rough number of weeks.';
    actions.setPrefs({ weeklyHours: v === null ? undefined : Math.round(v) });
  }
  function setGoal(v) {
    actions.setPrefs({ goal: v || undefined });
    actions.navigate('route', v ? { goal: v } : {}, { replace: true });
  }
  function radioGroup(name, legend, options, onChange) {
    const inputs = [];
    const el = h('fieldset', { class: 'radio-group' }, h('legend', null, legend),
      options.map(([value, label, desc]) => {
        const id = nextId(name);
        const input = h('input', { type: 'radio', name, id, value, onChange: () => onChange(value) });
        inputs.push(input);
        return h('div', { class: 'radio' }, input, h('label', { for: id }, h('span', null, label), desc ? h('span', { class: 'muted small' }, ` — ${desc}`) : null));
      }));
    return { el, set: (v) => { for (const i of inputs) i.checked = i.value === v; } };
  }

  // ---- reading state --------------------------------------------------------------------------------
  function activeGoal() {
    const st = store.get();
    const g = st.route.params.goal || st.progress.preferences.goal;
    return g && index.goalById.has(g) ? g : '';
  }

  let suggestKey = null;
  function renderSuggestions() {
    const st = store.get();
    const sp = content.goals.startingPoints.find((s) => s.id === st.progress.preferences.startingPoint);
    const sm = statusMap(st.progress);
    const todo = sp ? sp.suggestedKnownStationIds.filter((id) => !(sm[id] === 'completed' || sm[id] === 'already-know')) : [];
    const key = (sp ? sp.id : '') + ':' + todo.join(',');
    if (key === suggestKey) return; // keep the learner's ticks while they edit other fields
    suggestKey = key;
    suggestBox.textContent = '';
    if (!sp || !sp.suggestedKnownStationIds.length) return;
    if (!todo.length) { suggestBox.appendChild(h('p', { class: 'muted small' }, 'You have already confirmed the skills suggested for this starting point.')); return; }
    const boxes = todo.map((id) => { const cid = nextId('sg'); return { id, cid, input: h('input', { type: 'checkbox', id: cid, checked: true }) }; });
    suggestBox.append(
      h('p', null, h('strong', null, 'Skills people with this background often already have.'), ' Tick only what you really know — nothing is marked until you confirm.'),
      h('ul', { class: 'check-list' }, boxes.map((b) => h('li', null, b.input, h('label', { for: b.cid }, `${b.id} ${index.stationById.get(b.id).name}`)))),
      h('button', { type: 'button', class: 'btn', onClick: () => { for (const b of boxes) if (b.input.checked) actions.setStatus(b.id, 'already-know'); } }, 'Mark ticked skills as “Already know”'));
  }

  function stepRow(step, plan, n) {
    const s = index.stationById.get(step.stationId);
    const st = (store.get().progress.stations[step.stationId] || {}).status || 'not-started';
    const skipped = step.status === 'skipped';
    const sel = h('select', { 'aria-label': `Status of ${s.name}`, 'data-fk': `st-${s.id}`, onChange: (e) => actions.setStatus(s.id, e.target.value) },
      STATUSES.map((v) => h('option', { value: v, selected: v === st }, STATUS_LABELS[v])));
    return h('li', { class: `route-step ${step.status}${step.kind === 'core' ? ' core' : ''}`, value: n },
      h('div', { class: 'rs-main' },
        h('div', { class: 'rs-title' }, stationLink(app, s.id), step.interchange ? h('span', { class: 'chip small' }, 'shared') : null,
          step.proprietary ? h('span', { class: 'chip warn small', title: 'Uses proprietary software that needs a licence' }, 'proprietary tool') : null,
          !step.onGoalLine ? h('span', { class: 'chip small' }, `from ${s.primaryLineId}`) : null),
        h('p', { class: 'muted small' }, step.reason, ` ≈ ${formatHours(s.effortHours)}.`)),
      h('div', { class: 'rs-actions' }, sel,
        step.optionalOnLine || step.kind === 'prerequisite' ? h('button', { type: 'button', class: 'btn small', 'data-fk': `skip-${s.id}`, 'aria-pressed': skipped ? 'true' : 'false', onClick: () => toggleSkip(s.id) }, skipped ? 'Unskip' : 'Skip') : null));
  }
  function toggleSkip(id) {
    const cur = new Set(store.get().progress.preferences.skippedStationIds || []);
    if (cur.has(id)) cur.delete(id); else cur.add(id);
    actions.setPrefs({ skippedStationIds: Array.from(cur).sort() });
  }

  function renderResult() {
    const st = store.get();
    const goalId = activeGoal();
    rebuild(result, (box) => {
      if (!goalId) {
        box.appendChild(h('div', { class: 'card' }, h('h2', null, 'Pick a direction to see your route'),
          h('p', null, 'Choose a goal above. You will get an ordered list of skills, including the prerequisites that sit on other lines, with rough time ranges and learning resources.'),
          h('p', null, 'Prefer to wander? ', h('a', { href: '#/explore' }, 'Open the full map'), '.')));
        return;
      }
      const prefs = st.progress.preferences;
      const plan = planRoute(index, { goalId, statuses: statusMap(st.progress), skipped: prefs.skippedStationIds || [], ecosystem: prefs.ecosystem, weeklyHours: prefs.weeklyHours });
      if (plan.error) { box.appendChild(h('p', { class: 'notice error' }, plan.error)); return; }
      const todoCount = plan.steps.filter((s) => s.status === 'todo').length;
      const first = plan.firstUnmet ? index.stationById.get(plan.firstUnmet) : null;
      box.appendChild(h('section', { class: 'card route-summary', 'aria-labelledby': 'rs-h' },
        h('h2', { id: 'rs-h' }, plan.goal.name),
        h('p', null, lineChip(app, plan.line.id), ' ', plan.line.destination),
        h('dl', { class: 'facts' },
          h('div', null, h('dt', null, 'Stations left on the route'), h('dd', null, `${todoCount} of ${plan.steps.length}`)),
          h('div', null, h('dt', null, 'Rough hands-on time'), h('dd', null, plan.effort.route.max ? `${formatHours(plan.effort.route)}` : 'Done')),
          h('div', null, h('dt', null, 'Optional extras'), h('dd', null, plan.effort.optional.max ? `${formatHours(plan.effort.optional)}` : 'None left')),
          plan.weeks ? h('div', null, h('dt', null, `At ${plan.weeks.weeklyHours} h per week`), h('dd', null, `${formatWeeks(plan.weeks.route)} for the route; ${formatWeeks(plan.weeks.withOptional)} with optional extras`)) : null),
        h('p', { class: 'muted small' }, 'Estimates are rough hands-on ranges, not completion promises. Week figures are rounded up.'),
        first ? h('p', { class: 'next-step' }, h('strong', null, 'Next stop: '), stationLink(app, first.id), ' — ', h('a', { href: `#/resources?station=${first.id}` }, 'find learning material')) : h('p', { class: 'next-step' }, h('strong', null, 'You have covered everything on this route.'), ' Consider the optional stations or another line.')));

      if (plan.warnings.length) {
        const skippedW = plan.warnings.filter((w) => w.type === 'skipped-prerequisite');
        const propW = plan.warnings.filter((w) => w.type === 'proprietary');
        if (skippedW.length) box.appendChild(h('div', { class: 'notice warn' }, h('strong', null, 'Heads-up: '), skippedW.map((w) => `${w.stationId} builds on ${w.prerequisiteId}, which you skipped.`).join(' ')));
        if (propW.length && prefs.ecosystem === 'open-source-first') box.appendChild(h('div', { class: 'notice' }, h('strong', null, 'Proprietary tools on this route: '), propW.map((w) => w.stationId).join(', '), '. They need a vendor licence. Optional ones can be skipped; core ones teach concepts that open-source tools only partly mirror.'));
      }

      box.appendChild(h('section', { 'aria-labelledby': 'rs-steps' },
        h('h2', { id: 'rs-steps' }, 'Your route, in order'),
        h('p', { class: 'muted' }, 'Hard prerequisites always come first. Stations marked “from …” belong to another line but are needed on this one.'),
        h('ol', { class: 'route-steps' }, plan.steps.map((s, i) => stepRow(s, plan, i + 1)))));

      if (plan.optional.length) {
        box.appendChild(h('section', { 'aria-labelledby': 'rs-opt' }, h('h2', { id: 'rs-opt' }, 'Optional stations on this line'),
          h('ul', { class: 'route-steps optional' }, plan.optional.map((o) => {
            const s = index.stationById.get(o.stationId);
            const cur = (st.progress.stations[s.id] || {}).status || 'not-started';
            return h('li', { class: `route-step ${o.status}` }, h('div', { class: 'rs-main' }, h('div', { class: 'rs-title' }, stationLink(app, s.id), o.proprietary ? h('span', { class: 'chip warn small' }, 'proprietary tool') : null), h('p', { class: 'muted small' }, `${s.summary} ≈ ${formatHours(s.effortHours)}.`)),
              h('div', { class: 'rs-actions' }, h('select', { 'aria-label': `Status of ${s.name}`, 'data-fk': `st-${s.id}`, onChange: (e) => actions.setStatus(s.id, e.target.value) }, STATUSES.map((v) => h('option', { value: v, selected: v === cur }, STATUS_LABELS[v]))),
                h('button', { type: 'button', class: 'btn small', 'data-fk': `skip-${s.id}`, 'aria-pressed': o.status === 'skipped' ? 'true' : 'false', onClick: () => toggleSkip(s.id) }, o.status === 'skipped' ? 'Unskip' : 'Skip')));
          }))));
      }

      const sharedList = plan.transfers.filter((t) => t.otherLineIds.length);
      box.appendChild(h('section', { 'aria-labelledby': 'rs-tr' }, h('h2', { id: 'rs-tr' }, 'Transfers: where this route overlaps other lines'),
        h('p', { class: 'muted' }, 'Skills you learn here also count on these lines, because shared stations are single stops on the map.'),
        h('ul', { class: 'crossover' }, plan.crossover.filter((c) => c.coveredCore > 0).sort((a, b) => b.coveredCore / b.totalCore - a.coveredCore / a.totalCore).map((c) => {
          const l = index.lineById.get(c.lineId);
          return h('li', null, lineChip(app, c.lineId), ` ${c.coveredCore} of ${c.totalCore} core stations are already on your route`);
        })),
        sharedList.length ? h('p', { class: 'muted small' }, 'Interchanges on your route: ', sharedList.map((t) => t.stationId).join(', '), '.') : null));

      const caps = index.content.projects.capstones.find((c) => c.id === plan.projects.capstoneId);
      box.appendChild(h('section', { class: 'card', 'aria-labelledby': 'rs-pr' }, h('h2', { id: 'rs-pr' }, 'Project to build along the way'),
        h('p', null, 'Suggested milestones: ', plan.projects.milestones.join(', ') || '—', caps ? ` · Capstone: ${caps.title}` : '', '.'),
        h('p', null, h('a', { class: 'btn', href: '#/project' }, 'Open Build a Project'),
          ' ', h('button', { type: 'button', class: 'btn', onClick: () => window.print() }, 'Print this route'))));
    });
  }

  function update() {
    const st = store.get();
    const prefs = st.progress.preferences;
    goalSel.value = activeGoal();
    startGroup.set(prefs.startingPoint || '');
    ecoGroup.set(prefs.ecosystem || 'no-preference');
    if (document.activeElement !== hoursInput) hoursInput.value = prefs.weeklyHours ? String(prefs.weeklyHours) : '';
    renderSuggestions();
    renderResult();
  }
  update();
  return { update, focusTitle: () => h1.focus({ preventScroll: true }), destroy() {} };
}
