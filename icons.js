// YTA Tools: line icons, drawn the same on every system. Used by content.js, Studio, and the popup.
const YTA_ICONS = {
  library: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  monitor: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  feed: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="14" width="8" height="6" rx="2"/><rect x="14" y="14" width="7" height="6" rx="2"/>',
  title: '<path d="M5 6h14M12 6v13M9 19h6"/>',
  sync: '<path d="M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  folder: '<path d="M3 6h6l2 2h10v11H3z"/>',
  none: '<path d="M3 6h6l2 2h10v11H3zM9 13.5h6"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 5 5"/>',
  download: '<path d="M12 4v11m-5-4 5 5 5-5M5 20h14"/>',
  frame: '<path d="M4 8h4l2-3h4l2 3h4v11H4z"/><circle cx="12" cy="13" r="3.2"/>',
  info: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 9h6M9 13h6M9 17h3"/>',
  transcript: '<path d="M4 6h16M4 11h16M4 16h10"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 5V4H4v12h1"/>',
  open: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  explore: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1-4 4-6 8-6s7 2 8 6"/>',
  video: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10.5 9 4.5 3-4.5 3z"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  cards: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  similar: '<rect x="3" y="8" width="13" height="11" rx="2"/><path d="M7 5h12a2 2 0 0 1 2 2v8"/>',
  words: '<path d="M12.5 4H20v7.5L11.5 20 4 12.5z"/><circle cx="16" cy="8" r="1.2"/>',
  rows: '<path d="M4 6h16M4 12h16M4 18h16"/>'
};
function ytaIcon(name) {
  return `<svg class="yta-i" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${YTA_ICONS[name]}</svg>`;
}
// Only for the extension's own pages: <i data-icon="name"></i> in their HTML.
function ytaFillIcons() {
  for (const e of document.querySelectorAll('i[data-icon]')) e.innerHTML = e.dataset.icon === 'logo' ? YTA_LOGO : ytaIcon(e.dataset.icon);
}

// The logo: uploads around the median of a channel, and the one that broke away.
const YTA_LOGO = '<svg class="yta-mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#c8f542"/><g fill="#131a00"><rect x="6" y="19" width="5" height="7" rx="1"/><rect x="13.5" y="6" width="5" height="20" rx="1"/><rect x="21" y="17" width="5" height="9" rx="1"/></g><path d="M4 15h7.5M20.5 15H28" stroke="#131a00" stroke-width="2" stroke-dasharray="3 1.6"/></svg>';
