// YTA Tools: light or dark for Studio and the popup. Loaded in <head>, before anything is drawn, so it reads a copy
// of the setting that is available right away. The setting itself is in storage.sync ("theme": auto, light, dark).
(() => {
  const apply = t => {
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
    else delete document.documentElement.dataset.theme;
    try { localStorage.setItem('yta-theme', t); } catch {}
  };
  try { apply(localStorage.getItem('yta-theme') || 'auto'); } catch {}
  chrome.storage.sync.get({ theme: 'auto' }).then(s => apply(s.theme));
  chrome.storage.onChanged.addListener((ch, area) => { if (area === 'sync' && ch.theme) apply(ch.theme.newValue || 'auto'); });
})();
