// Boot: load content, validate, create the app, mount the router and the shell.

import { loadContent } from './lib/content.js';
import { validateContent } from './lib/schema.js';
import { parseHash } from './lib/route-url.js';
import { createApp, applyTheme, watchTheme } from './app.js';
import { h, clear } from './ui/dom.js';
import { mountExplore } from './views/explore.js';
import { mountRoute } from './views/route.js';
import { mountResources } from './views/resources.js';
import { mountProject } from './views/project.js';
import { mountProgress } from './views/progress.js';
import { mountAbout } from './views/about.js';

const VIEWS = { explore: mountExplore, route: mountRoute, resources: mountResources, project: mountProject, progress: mountProgress, about: mountAbout };
const TITLES = { explore: 'Explore', route: 'My Route', resources: 'Resources', project: 'Build a Project', progress: 'My Progress', about: 'About' };

function showFatal(root, title, details) {
  clear(root);
  root.appendChild(h('div', { class: 'notice error', role: 'alert' },
    h('h1', null, title),
    h('p', null, 'Please reload the page. If the problem continues, the site files may be incomplete.'),
    details ? h('pre', { class: 'small' }, Array.isArray(details) ? details.join('\n') : String(details)) : null,
    h('p', null, h('button', { type: 'button', class: 'btn', onClick: () => window.location.reload() }, 'Reload'))));
}

async function boot() {
  const root = document.getElementById('app');
  let content;
  try {
    content = await loadContent(new URL('content/', document.baseURI).href);
  } catch (e) {
    showFatal(root, 'The map data could not be loaded.', e.message);
    return;
  }
  const { errors } = validateContent(content);
  if (errors.length) {
    console.error('Content validation failed', errors);
    showFatal(root, 'The map data is not valid.', errors.slice(0, 5).map((x) => `${x.file} ${x.path}: ${x.message}`));
    return;
  }

  const app = createApp(content);
  window.__metro = { app }; // handy for tests/debugging; contains no secrets
  applyTheme(app);
  watchTheme(app);

  // header tools: theme selector
  const themeSel = h('select', { id: 'theme-select', 'aria-label': 'Colour theme', onChange: (e) => app.actions.setPrefs({ theme: e.target.value }) },
    h('option', { value: 'system' }, 'System'), h('option', { value: 'dark' }, 'Dark'), h('option', { value: 'light' }, 'Light'));
  document.getElementById('header-tools').appendChild(h('label', { class: 'theme-label' }, h('span', { class: 'sr-only' }, 'Theme'), themeSel));
  const syncTheme = () => { themeSel.value = app.store.get().progress.preferences.theme; };
  syncTheme();

  const banner = document.getElementById('preview-banner');
  if (content.meta.releaseStatus !== 'released') { banner.hidden = false; banner.textContent = content.meta.publicNotice; }
  document.getElementById('footer-version').textContent = `Content v${content.meta.contentVersion}`;

  let current = { name: null, inst: null };
  let first = true;
  const nav = Array.from(document.querySelectorAll('#main-nav a'));

  function render() {
    const st = app.store.get();
    const name = st.route.view;
    syncTheme();
    if (current.name !== name) {
      if (current.inst && current.inst.destroy) current.inst.destroy();
      const container = h('div', { class: `view view-${name}` });
      clear(root);
      root.appendChild(container);
      current = { name, inst: VIEWS[name](container, app), container };
      document.title = `${TITLES[name]} – The Geospatial Metro`;
      for (const a of nav) { if (a.dataset.view === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
      if (!first) {
        window.scrollTo(0, 0);
        if (current.inst.focusTitle) current.inst.focusTitle();
      }
      first = false;
    } else {
      current.inst.update();
    }
  }
  app.store.subscribe(render);
  window.addEventListener('hashchange', () => app.store.set({ route: parseHash(window.location.hash) }));
  render();
  document.documentElement.setAttribute('data-ready', 'true');
}

boot().catch((e) => {
  console.error(e);
  const root = document.getElementById('app');
  if (root) showFatal(root, 'Something went wrong while starting the map.', e && e.message);
});
