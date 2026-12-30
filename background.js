// YTA Tools: background service worker (MV3, Chromium).

const DEFAULTS = {
  folder: 'YTA',          // inside the Downloads folder
  perChannel: true,       // subfolder per channel name
  shortsPortrait: true,   // Shorts: try the 9:16 version (oar2) first
  hoverButton: true,      // ⬇ button on every thumbnail
  toolbar: true,          // toolbar on video/Shorts pages
  outlier: true,          // "x median" badge on a channel's Videos/Shorts tabs
  feedOutlier: true,      // the same badge on home, search, and suggested videos
  dim: 0,                 // fade videos below this outlier score on home, search, and suggested videos; 0 = off
  collect: true,          // keep the videos and channels YouTube shows, for "Seen on YouTube"
  theme: 'auto'           // Studio and popup: auto, light, or dark
};

const getSettings = () => chrome.storage.sync.get(DEFAULTS);

// ---------- util ----------
// A file or folder name that Chrome accepts. One bad character and it refuses the whole download ("Invalid filename"),
// including the invisible ones inside emoji such as 🤷‍♂️ and in Arabic or Hebrew titles.
const clean = (s, max = 100) =>
  String(s || '')
    .replace(/[\p{Cf}\p{Cs}\p{Noncharacter_Code_Point}]+/gu, '')
    .replace(/[\p{Cc}<>:"/\\|?*~]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .replace(/[\ud800-\udbff]$/, '') // half an emoji, cut by the limit
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .replace(/^(con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i, '$1_'); // reserved by Windows, refused everywhere

function buildPath(s, sub, channel, file) {
  const parts = String(s.folder || 'YTA').split(/[\\/]+/).map(p => clean(p, 60)).filter(Boolean);
  if (!parts.length) parts.push('YTA');
  parts.push(sub);
  if (channel) parts.push(clean(channel, 60) || 'other');
  parts.push(file);
  return parts.join('/');
}

function parseVideo(url) {
  try {
    const u = new URL(url);
    if (u.hostname === 'youtu.be') {
      const id = u.pathname.slice(1, 12);
      return /^[\w-]{11}$/.test(id) ? { id, isShort: false } : null;
    }
    let m = u.pathname.match(/^\/shorts\/([\w-]{11})/);
    if (m) return { id: m[1], isShort: true };
    m = u.pathname.match(/^\/(?:live|embed)\/([\w-]{11})/);
    if (m) return { id: m[1], isShort: false };
    const v = u.searchParams.get('v');
    if (v && /^[\w-]{11}$/.test(v)) return { id: v, isShort: false };
  } catch {}
  return null;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function oembed(id) {
  try {
    const r = await fetch('https://www.youtube.com/oembed?format=json&url=' +
      encodeURIComponent('https://www.youtube.com/watch?v=' + id));
    if (r.ok) { const j = await r.json(); return { title: j.title, channel: j.author_name }; }
  } catch {}
  return {};
}

const LONG = ['maxresdefault', 'sddefault', 'hqdefault', 'mqdefault'];
const SHORT = ['oar2', 'maxresdefault', 'sddefault', 'hqdefault'];

async function bestThumb(id, isShort, portrait) {
  for (const name of (isShort && portrait ? SHORT : LONG)) {
    const url = `https://i.ytimg.com/vi/${id}/${name}.jpg`;
    try {
      const r = await fetch(url, { method: 'HEAD', cache: 'no-store' });
      if (r.ok) return { url, name };
    } catch {}
  }
  return { url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, name: 'hqdefault' };
}

const RES_LABEL = { maxresdefault: 'maxres 1280x720', sddefault: 'SD 640x480', hqdefault: 'HQ 480x360', mqdefault: 'MQ 320x180', oar2: 'Shorts 9:16 360x640' };

const download = (url, filename) =>
  chrome.downloads.download({ url, filename, conflictAction: 'uniquify', saveAs: false });

// Chrome service workers have no URL.createObjectURL -> use a data URL.
// Firefox (event page) rejects data URLs in downloads -> use a blob URL.
async function downloadData(dataUrl, filename) {
  if (typeof URL.createObjectURL === 'function') {
    const blob = await (await fetch(dataUrl)).blob();
    const url = URL.createObjectURL(blob);
    try { return await download(url, filename); }
    finally { setTimeout(() => URL.revokeObjectURL(url), 60000); }
  }
  return download(dataUrl, filename);
}

const textToDataUrl = (text, mime) =>
  `data:${mime};charset=utf-8,` + encodeURIComponent(text);

// ---------- actions ----------
async function saveThumb({ id, isShort, title, channel }) {
  const s = await getSettings();
  if (!title || !channel) {
    const m = await oembed(id);
    title = title || m.title; channel = channel || m.channel;
  }
  const t = await bestThumb(id, isShort, s.shortsPortrait);
  const file = `${clean(title) || id} [${id}].jpg`;
  await download(t.url, buildPath(s, 'thumbnail', s.perChannel ? channel : '', file));
  return { ok: true, res: RES_LABEL[t.name] || t.name, title };
}

async function saveFrame({ id, dataUrl, time }) {
  const s = await getSettings();
  const m = await oembed(id);
  const sec = Math.floor(time || 0);
  const stamp = `${String(Math.floor(sec / 60)).padStart(2, '0')}m${String(sec % 60).padStart(2, '0')}s`;
  const file = `${clean(m.title, 80) || id} [${id}] ${stamp}.png`;
  await downloadData(dataUrl, buildPath(s, 'frame', s.perChannel ? m.channel : '', file));
  return { ok: true };
}

let bulkRunning = false, bulkStop = false, bulkLeft = 0;
async function saveBulk({ items, page }) {
  if (bulkRunning) return { ok: false, error: 'Another bulk download is still running.' };
  bulkRunning = true;
  bulkStop = false;
  const s = await getSettings();
  const folderName = clean(page, 60) || 'page';
  const rows = [['no', 'id', 'title', 'views', 'x_median', 'url', 'file']];
  let done = 0, failed = 0;
  try {
    for (const [i, it] of items.entries()) {
      if (bulkStop) break;
      bulkLeft = items.length - i;
      chrome.action.setBadgeText({ text: String(items.length - i) });
      chrome.action.setBadgeBackgroundColor({ color: '#c00' });
      const t = await bestThumb(it.id, it.isShort, s.shortsPortrait);
      let file = `${String(i + 1).padStart(3, '0')} ${clean(it.title, 90) || it.id} [${it.id}].jpg`;
      try {
        await download(t.url, buildPath(s, 'thumbnail', folderName, file));
        done++;
      } catch (e) { console.warn('failed', it.id, e); failed++; file = ''; }
      rows.push([i + 1, it.id, it.title || '', it.views ?? '', it.ratio ?? '',
        (it.isShort ? 'https://www.youtube.com/shorts/' : 'https://www.youtube.com/watch?v=') + it.id, file]);
      await sleep(150);
    }
    const csv = '﻿' + rows.map(r => r.map(v => {
      const x = String(v);
      return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x;
    }).join(',')).join('\r\n');
    await downloadData(textToDataUrl(csv, 'text/csv'), buildPath(s, 'thumbnail', folderName, '_list.csv'));
  } finally {
    bulkRunning = false;
    monBadge();
  }
  return { ok: true, done, failed, total: items.length, stopped: bulkStop };
}

async function saveText({ sub, id, title, channel, ext, text }) {
  const s = await getSettings();
  if (!title || !channel) {
    const m = await oembed(id);
    title = title || m.title; channel = channel || m.channel;
  }
  const file = `${clean(title, 90) || id} [${id}].${ext || 'md'}`;
  await downloadData(textToDataUrl(text, 'text/markdown'), buildPath(s, sub || 'text', s.perChannel ? channel : '', file));
  return { ok: true, file };
}

// Views, channel, and upload date from the watch page. The player data of Shorts has no view count.
// published: undefined = could not be read this time, null = this video is gone.
async function pageStats(id) {
  const html = await (await fetch(`https://www.youtube.com/watch?v=${id}&hl=en`, { credentials: 'include', signal: AbortSignal.timeout(15000) })).text();
  return {
    views: +(html.match(/"originalViewCount":"(\d+)"/)?.[1] || 0) || null,
    channelId: html.match(/"channelId":"(UC[\w-]{22})"/)?.[1] || '',
    published: Date.parse(html.match(/"(?:publishDate|uploadDate)":"([^"]+)"/)?.[1])
      || (/"playabilityStatus":\{"status":"ERROR"/.test(html) ? null : undefined)
  };
}

// Fallback when the on-page player can't be read: fetch the watch page (uses browser cookies).
async function fetchDetails(id) {
  const html = await (await fetch(`https://www.youtube.com/watch?v=${id}&hl=en`, { credentials: 'include' })).text();
  const m = html.match(/ytInitialPlayerResponse\s*=\s*(\{.+?\})\s*;\s*(?:var\s|<\/script)/s);
  if (!m) throw new Error('video data not found');
  const pr = JSON.parse(m[1]);
  if (!pr.videoDetails) throw new Error(pr.playabilityStatus?.reason || 'video data is empty');
  return pr;
}

const publishedOf = pr => {
  const mf = pr.microformat?.playerMicroformatRenderer || {};
  return Date.parse(mf.publishDate || mf.uploadDate) || undefined;
};

// ---------- messages from content script / popup ----------
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const run = {
    thumb: saveThumb,
    frame: saveFrame,
    bulk: saveBulk,
    bulkState: async () => ({ ok: true, left: bulkRunning ? bulkLeft : 0 }),
    bulkStop: async () => { bulkStop = true; return { ok: true }; },
    details: m => fetchDetails(m.id).then(pr => ({ ok: true, pr })),
    stats: m => pageStats(m.id).then(r => ({ ok: true, ...r })),
    oembed: m => oembed(m.id).then(r => ({ ok: true, ...r })),
    text: saveText,
    openStudio: m => chrome.tabs.create({ url: chrome.runtime.getURL('studio.html') + (m.tab ? '#' + m.tab : '') }).then(() => ({ ok: true })),
    // Where a file made by Studio should be saved (backup, library list).
    path: async m => ({ ok: true, path: buildPath(await getSettings(), m.sub, '', clean(m.file)) }),
    ...MON_HANDLERS,
    ...LIB_HANDLERS,
    ...SCORE_HANDLERS,
    ...NICHE_HANDLERS,
    ...SYNC_HANDLERS
  }[msg?.type];
  if (!run) return false;
  run(msg, sender).then(reply, e => reply({ ok: false, error: String(e?.message || e) }));
  return true;
});

// ---------- context menu ----------
function makeMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'yta-link', title: 'Download thumbnail (YTA)', contexts: ['link'],
      targetUrlPatterns: ['*://*.youtube.com/watch*', '*://*.youtube.com/shorts/*', '*://youtu.be/*']
    });
    chrome.contextMenus.create({
      id: 'yta-page', title: 'Download thumbnail of this video (YTA)', contexts: ['page', 'video'],
      documentUrlPatterns: ['*://*.youtube.com/watch*', '*://*.youtube.com/shorts/*']
    });
  });
}
chrome.runtime.onInstalled.addListener(makeMenus);
chrome.runtime.onStartup.addListener(makeMenus);

function notifyTab(tabId, text, error) {
  if (tabId != null) chrome.tabs.sendMessage(tabId, { type: 'toast', text, error }).catch(() => {});
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const v = parseVideo(info.menuItemId === 'yta-link' ? info.linkUrl : (info.pageUrl || tab?.url));
  if (!v) return notifyTab(tab?.id, 'This link is not a YouTube video', true);
  const r = await saveThumb(v).catch(e => ({ ok: false, error: e.message }));
  notifyTab(tab?.id, r.ok ? `Thumbnail saved (${r.res})` : 'Failed: ' + r.error, !r.ok);
});

// ---------- keyboard shortcuts ----------
chrome.commands.onCommand.addListener(async cmd => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  if (cmd === 'thumb') {
    const v = parseVideo(tab.url || '');
    if (!v) return notifyTab(tab.id, 'Open a video or Shorts page first', true);
    const r = await saveThumb(v).catch(e => ({ ok: false, error: e.message }));
    notifyTab(tab.id, r.ok ? `Thumbnail saved (${r.res})` : 'Failed: ' + r.error, !r.ok);
  } else if (cmd === 'frame') {
    chrome.tabs.sendMessage(tab.id, { type: 'grabFrame' }).catch(() => {});
  }
});

// Channel monitor, collection, library, channel medians, niche finder, sync (Chrome: the service worker loads them via importScripts; Firefox: via the manifest scripts list).
if (typeof importScripts === 'function' && typeof MON_HANDLERS === 'undefined') importScripts('views.js', 'monitor.js', 'db.js', 'folders.js', 'library.js', 'score.js', 'niche.js', 'auth.js', 'sync.js');
