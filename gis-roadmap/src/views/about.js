// About: purpose, method, content policy, privacy and credits.

import { h, extLink } from '../ui/dom.js';
import { releaseGate } from '../lib/schema.js';

export function mountAbout(container, app) {
  const { content } = app;
  const meta = content.meta;
  const gate = releaseGate(content);
  const verified = content.resources.filter((r) => r.verification === 'verified').length;
  const h1 = h('h1', { tabindex: '-1', class: 'view-title' }, 'About The Geospatial Metro');
  container.append(h1,
    h('p', { class: 'lede' }, `${meta.tagline} A free, static learning map for geospatial careers: stations are skills, lines are career directions and transfers are skills shared between them.`),
    meta.releaseStatus !== 'released' ? h('div', { class: 'notice' }, h('strong', null, 'Preview. '), meta.publicNotice) : null,
    h('h2', null, 'How to use it'),
    h('ul', null,
      h('li', null, h('strong', null, 'Explore'), ' the map or list, search for a skill, and open a station for prerequisites, learning resources and a practice challenge.'),
      h('li', null, h('strong', null, 'My Route'), ' turns a goal and your starting point into an ordered list, including prerequisites that live on other lines.'),
      h('li', null, h('strong', null, 'Resources'), ' is the catalogue behind the stations; only checked sources are recommended.'),
      h('li', null, h('strong', null, 'Build a Project'), ' gives you a portfolio path with deliverables and self-checks.'),
      h('li', null, h('strong', null, 'My Progress'), ' stays in your browser; export it to keep a backup.')),
    h('h2', null, 'How routes are built'),
    h('p', null, 'Each station lists only its hard prerequisites, the concepts you really need first. Routes take the core stations of a line, add every hard prerequisite (even from other lines), and order them with a stable topological sort. Line order on the map is a suggestion for display, not a strict chain. Optional stations stay optional unless a later station in your route needs them; the route then says so.'),
    h('p', null, 'Time ranges are rough hands-on estimates for a motivated learner, not completion promises. Routes are recommendations, not guarantees about any job.'),
    h('h2', null, 'Resources and honesty about checking'),
    h('p', null, `Every resource has a status: verified, needs review, broken or retired. Only verified resources are recommended. “Verified” means a person or process actually opened the page, confirmed publisher, relevance and access conditions, and recorded the date. Today ${verified} of ${content.resources.length} catalogue entries are verified. Where ${gate.ok ? 'every' : 'some'} core station ${gate.ok ? 'has a verified free resource.' : 'still lacks a verified free resource, the map says so instead of showing a substitute.'}`),
    h('p', null, 'Free means free to read. Software licences, accounts or compute can still cost money; those limits are listed on each resource. ArcGIS products, Google Earth Engine commercial use and cloud services are never treated as universally free.'),
    h('h2', null, 'Practice data'),
    h('p', null, 'Challenges use public datasets that you download from their providers (OpenStreetMap extracts, Natural Earth, Sentinel, Landsat or your local open-data portal) and small synthetic fixtures with deliberate defects and known answers. The synthetic utility model is a simplified teaching model, not any vendor data model and not real infrastructure.'),
    h('h2', null, 'Privacy'),
    h('p', null, 'No accounts, no analytics, no cookies, no remote fonts and no calls to external services. Your progress, preferences and optional area name live in this browser’s local storage. Exported files contain only that data.'),
    h('h2', null, 'Version'),
    h('dl', { class: 'facts' },
      h('div', null, h('dt', null, 'Content version'), h('dd', null, meta.contentVersion)),
      h('div', null, h('dt', null, 'Last content update'), h('dd', null, meta.lastUpdated)),
      h('div', null, h('dt', null, 'Release status'), h('dd', null, meta.releaseStatus))),
    h('p', null, 'Created by ', extLink(meta.author.url, meta.author.name), '.'));
  return { update() {}, focusTitle: () => h1.focus({ preventScroll: true }), destroy() {} };
}
