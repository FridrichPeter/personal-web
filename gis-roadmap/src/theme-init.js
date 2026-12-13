// Runs before first paint: apply the saved theme to avoid a flash. Never throws.
(function () {
  try {
    var pref = 'system';
    try {
      var raw = window.localStorage.getItem('geospatial-metro:progress:v1');
      if (raw) { var p = JSON.parse(raw); if (p && p.preferences && /^(dark|light|system)$/.test(p.preferences.theme)) pref = p.preferences.theme; }
    } catch (e) { /* storage unavailable */ }
    var light = pref === 'light' || (pref === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches);
    document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark');
  } catch (e) { /* keep default dark */ }
})();
