// YTA Tools: monitor reference channels through YouTube RSS (no API key).
// The RSS feed lists the last 15 uploads + views. New videos (age <= monHours) whose views are
// >= monThreshold x the median of older uploads of the same kind (Shorts vs Shorts, videos vs videos)
// are recorded as "outliers" and trigger a notification.

const MON_DEFAULTS = { monThreshold: 3, monHours: 48, monInterval: 120, monNotify: true };
const MON_ALARM = 'yta-monitor';

const monSleep = ms => new Promise(r => setTimeout(r, ms));
const monMedian = arr => {
  const s = [...arr].sort((a, b) => a - b), n = s.length;
  return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0;
};
const xmlText = s => String(s || '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');

// Everything that changes watch, hits, monState or refs goes through this queue: read, change and
// write without network requests in between, so two actions can't overwrite each other.
let dataQueue = Promise.resolve();
function dataLock(fn) {
  const p = dataQueue.then(fn);
  dataQueue = p.catch(() => {});
  return p;
}

async function monLoad() {
  const { watch = [], hits = [], monState = {}, monLast = 0 } =
    await chrome.storage.local.get(['watch', 'hits', 'monState', 'monLast']);
  const s = await chrome.storage.sync.get(MON_DEFAULTS);
  return { watch, hits, monState, monLast, s };
}

// ---------- find a channel from @handle / channel link / video link / ID ----------
async function monResolve(input) {
  input = String(input || '').trim();
  if (!input) throw new Error('empty');
  if (/^UC[\w-]{22}$/.test(input)) return monChannelInfo(input);
  let url;
  if (/^@[\w.\-]+$/.test(input)) url = 'https://www.youtube.com/' + input;
  else {
    if (!/^https?:\/\//i.test(input)) input = 'https://' + input;
    const u = new URL(input);
    if (!/(^|\.)(youtube\.com|youtu\.be)$/.test(u.hostname)) throw new Error('not a YouTube link');
    const v = parseVideo(u.href);
    if (v) {
      const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + v.id));
      if (!r.ok) throw new Error('video not found');
      url = (await r.json()).author_url;
    } else {
      const m = u.pathname.match(/^\/channel\/(UC[\w-]{22})/);
      if (m) return monChannelInfo(m[1]);
      const parts = u.pathname.split('/').filter(Boolean);
      if (!parts.length) throw new Error('channel link not recognized');
      const n = /^(c|user)$/.test(parts[0]) ? 2 : 1;
      url = 'https://www.youtube.com/' + parts.slice(0, n).join('/');
    }
  }
  const html = await (await fetch(url + '?hl=en')).text();
  const id = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/)?.[1]
    || html.match(/"externalId":"(UC[\w-]{22})"/)?.[1];
  if (!id) throw new Error('channel not found');
  return monChannelInfo(id, html);
}

async function monChannelInfo(id, html) {
  if (!html) html = await (await fetch(`https://www.youtube.com/channel/${id}?hl=en`)).text();
  const meta = p => xmlText(html.match(new RegExp(`<meta property="og:${p}" content="([^"]*)"`))?.[1] || '');
  const handle = html.match(/"vanityChannelUrl":"https?:\/\/www\.youtube\.com\/(@[^"]+)"/)?.[1] || '';
  return { id, title: meta('title') || id, avatar: meta('image'), handle, added: Date.now() };
}

// ---------- read RSS ----------
function monParseFeed(xml) {
  const [head, ...rest] = xml.split('<entry>');
  const title = xmlText(head.match(/<title>([\s\S]*?)<\/title>/)?.[1]);
  const entries = rest.map(e => {
    const id = e.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/)?.[1];
    const link = e.match(/<link rel="alternate" href="([^"]+)"/)?.[1] || '';
    return id && {
      id,
      title: xmlText(e.match(/<title>([\s\S]*?)<\/title>/)?.[1]),
      published: Date.parse(e.match(/<published>([^<]+)<\/published>/)?.[1]),
      views: +(e.match(/<media:statistics views="(\d+)"/)?.[1] || 0),
      isShort: link.includes('/shorts/')
    };
  }).filter(Boolean);
  return { title, entries };
}

// The feed sometimes answers 503 and works again a few seconds later, so try up to 3 times.
async function monFeed(channelId) {
  for (let left = 2; ; left--) {
    await chrome.runtime.getPlatformInfo(); // keeps Chrome from stopping the service worker during a long check
    try {
      const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error('RSS HTTP ' + r.status);
      return monParseFeed(await r.text());
    } catch (e) {
      if (!left) throw e;
      await monSleep(left === 2 ? 1000 : 3000);
    }
  }
}

async function monCheckChannel(ch, s, now) {
  const { title, entries } = await monFeed(ch.id);
  const state = { checked: now, title: title || ch.title, count: entries.length, recent: [], error: '' };
  const found = [];
  for (const isShort of [false, true]) {
    const group = entries.filter(e => e.isShort === isShort);
    let pool = group.filter(e => (now - e.published) / 36e5 > s.monHours);
    if (pool.length < 3) pool = group;
    state[isShort ? 'medShort' : 'medLong'] = group.length ? Math.round(monMedian(pool.map(e => e.views))) : null;
    for (const e of group) {
      const ageH = (now - e.published) / 36e5;
      if (ageH > s.monHours) continue;
      const base = monMedian(pool.filter(x => x !== e).map(x => x.views));
      const ratio = base > 0 ? e.views / base : null;
      const item = { ...e, ageH: Math.round(ageH * 10) / 10, ratio: ratio && Math.round(ratio * 100) / 100, base: Math.round(base) };
      state.recent.push(item);
      if (ratio != null && ratio >= s.monThreshold) found.push(item);
    }
  }
  state.recent.sort((a, b) => b.published - a.published);
  return { state, found };
}

// ---------- run all ----------
let monRunning = null;
function monRun(onlyId) {
  if (monRunning && !onlyId) return monRunning;
  const p = (async () => {
    const { watch: toCheck, s } = await monLoad();
    const now = Date.now();
    const results = new Map(); // channel id -> { state, found } or { error }
    for (const ch of toCheck) {
      if (onlyId && ch.id !== onlyId) continue;
      try { results.set(ch.id, await monCheckChannel(ch, s, now)); }
      catch (e) { results.set(ch.id, { error: String(e.message || e) }); }
      await monSleep(300);
    }
    const errors = [...results.values()].filter(r => r.error).length;
    // The check takes a while: merge into the current data, so channels added or removed
    // and outliers marked as seen in the meantime are kept.
    const fresh = await dataLock(async () => {
      const { watch, hits, monState } = await monLoad();
      const byId = new Map(hits.map(h => [h.id, h]));
      const added = [];
      for (const ch of watch) {
        const r = results.get(ch.id);
        if (!r) continue;
        if (r.error) { monState[ch.id] = { ...(monState[ch.id] || {}), checked: now, error: r.error }; continue; }
        monState[ch.id] = r.state;
        if (r.state.title) ch.title = r.state.title;
        for (const f of r.found) {
          const old = byId.get(f.id);
          const h = { ...(old || { seen: false, foundAt: now }), id: f.id, ch: ch.id, chTitle: r.state.title,
            title: f.title, views: f.views, ratio: f.ratio, base: f.base, published: f.published, isShort: f.isShort, updated: now };
          if (!old) added.push(h);
          byId.set(f.id, h);
        }
      }
      const list = [...byId.values()].sort((a, b) => b.foundAt - a.foundAt).slice(0, 300);
      await chrome.storage.local.set({ watch, hits: list, monState, monLast: now });
      return added;
    });
    await monBadge();
    if (s.monNotify) for (const h of fresh.slice(0, 5)) {
      chrome.notifications.create('yta-hit-' + h.id, {
        type: 'basic', iconUrl: 'icons/128.png',
        title: `Outlier ${h.ratio}x: ${h.chTitle}`,
        message: `${h.title}\n${h.views.toLocaleString('en-US')} views, ${Math.round((now - h.published) / 36e5)} h${h.isShort ? ' (Shorts)' : ''}`,
        priority: 1
      });
    }
    return { ok: true, checked: results.size, fresh: fresh.length, errors };
  })();
  if (!onlyId) monRunning = p.finally(() => { monRunning = null; });
  return p;
}

async function monBadge() {
  const { hits = [] } = await chrome.storage.local.get('hits');
  const n = hits.filter(h => !h.seen).length;
  await chrome.action.setBadgeBackgroundColor({ color: '#d93025' });
  await chrome.action.setBadgeText({ text: n ? String(n) : '' });
}

async function monSchedule() {
  const { watch = [] } = await chrome.storage.local.get('watch');
  const s = await chrome.storage.sync.get(MON_DEFAULTS);
  await chrome.alarms.clear(MON_ALARM);
  if (watch.length) chrome.alarms.create(MON_ALARM, { delayInMinutes: 1, periodInMinutes: Math.max(15, +s.monInterval || 120) });
}

// ---------- messages ----------
const MON_HANDLERS = {
  async monAdd({ inputs }) {
    const added = [], failed = [];
    for (const input of inputs) {
      try {
        const ch = await monResolve(input);
        const isNew = await dataLock(async () => {
          const { watch } = await monLoad();
          if (watch.some(w => w.id === ch.id)) return false;
          await chrome.storage.local.set({ watch: [...watch, ch] });
          return true;
        });
        if (isNew) added.push(ch);
        else failed.push(`${input}: already monitored`);
      } catch (e) { failed.push(`${input}: ${e.message}`); }
    }
    for (const ch of added) await monRun(ch.id);
    await monSchedule();
    return { ok: true, added: added.map(c => c.title), failed };
  },
  async monRemove({ id }) {
    await dataLock(async () => {
      const { watch, monState, hits } = await monLoad();
      delete monState[id];
      await chrome.storage.local.set({ watch: watch.filter(w => w.id !== id), monState, hits: hits.filter(h => h.ch !== id) });
    });
    await monSchedule();
    await monBadge();
    return { ok: true };
  },
  monRun: () => monRun(),
  async monSeen({ ids }) {
    await dataLock(async () => {
      const { hits } = await monLoad();
      for (const h of hits) if (!ids || ids.includes(h.id)) h.seen = true;
      await chrome.storage.local.set({ hits });
    });
    await monBadge();
    return { ok: true };
  }
};

chrome.alarms.onAlarm.addListener(a => { if (a.name === MON_ALARM) monRun(); });
chrome.runtime.onInstalled.addListener(() => { monSchedule(); monBadge(); });
chrome.runtime.onStartup.addListener(() => { monSchedule(); monBadge(); });
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'sync' && ch.monInterval) monSchedule(); });
chrome.notifications.onClicked.addListener(async nid => {
  if (!nid.startsWith('yta-hit-')) return;
  const id = nid.slice(8);
  const { hits = [] } = await chrome.storage.local.get('hits');
  const h = hits.find(x => x.id === id);
  chrome.tabs.create({ url: (h?.isShort ? 'https://www.youtube.com/shorts/' : 'https://www.youtube.com/watch?v=') + id });
  await MON_HANDLERS.monSeen({ ids: [id] });
  chrome.notifications.clear(nid);
});
