// YTA Tools: median views of a channel (and what its page says about it), read from its public Videos, Shorts, or Live tab (latest uploads first).
// Used for outlier badges in the feed and on channel tabs, and as a fallback for saved videos.
// Kind to YouTube: one request at a time, at most MED_PER_HOUR per hour, results kept for 3 days,
// and a 10-minute pause after an error. Requests are sent without your YouTube sign-in.

const MED_TTL = 3 * 864e5, MED_KEEP = 500, MED_PER_HOUR = 60, MED_GAP = 1000, MED_PAUSE = 6e5;
const MED_TABS = { videos: '|v', shorts: '|s', streams: '|l' };
const CHANNEL_PATH = /^(@[^/?#\s]+|channel\/UC[\w-]{22}|(c|user)\/[^/?#\s]+)$/;

const parseCount = (n, unit) => Math.round(parseFloat(n.replace(/,/g, '')) *
  ({ k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, b: 1e9, billion: 1e9 }[(unit || '').toLowerCase()] || 1));

// The first "N views" inside each video card of the page data.
function parseChannelViews(html, isShort) {
  const cards = html.split(isShort ? '"shortsLockupViewModel":{' : '"lockupViewModel":{').slice(1);
  return cards.map(c => {
    const m = c.match(/"([\d.,]+) ?(K|M|B|thousand|million|billion)? views?"/i);
    return m && parseCount(m[1], m[2]);
  }).filter(v => v != null);
}

// The same page also names the channel and lists its latest uploads: the collection behind "Seen on YouTube" grows from it,
// without asking YouTube for anything extra. null = the page looks different than expected.
function parseChannelPage(html, tab, now = Date.now()) {
  const json = html.match(/ytInitialData\s*=\s*(\{.*?\});<\/script>/s)?.[1];
  if (!json) return null;
  const data = JSON.parse(json), about = data.metadata?.channelMetadataRenderer;
  if (!CHANNEL_ID.test(about?.externalId || '')) return null;
  const num = (text, word) => { const m = text.match(new RegExp(`([\\d.,]+) ?(K|M|B|thousand|million|billion)? ${word}`, 'i')); return m ? parseCount(m[1], m[2]) : null; };
  const head = JSON.stringify(data.header || {}), k = KINDS[tab], videos = [];
  const add = (id, title, text, d) => {
    const views = /\bno views\b/i.test(text) ? 0 : num(text, 'views?\\b'), days = parseAge(text);
    if (VIDEO_ID.test(id || '') && title && views != null && !videos.some(v => v.id === id)) videos.push({ id, k, title, ch: about.externalId, views, d, at: now, ...(days != null ? { p: Math.round(now - days * 864e5) } : {}) });
  };
  (function walk(x) {
    if (!x || typeof x !== 'object') return;
    const v = x.lockupViewModel, s = x.shortsLockupViewModel;
    if (v) {
      const m = v.metadata?.lockupMetadataViewModel, rows = m?.metadata?.contentMetadataViewModel?.metadataRows || [];
      const time = JSON.stringify(v.contentImage || {}).match(/"text":"((?:\d+:)?\d+:\d\d)"/)?.[1];
      add(v.contentId, m?.title?.content, rows.flatMap(r => r.metadataParts || []).map(p => p.accessibilityLabel || p.text?.content || '').join('\n'),
        time ? time.split(':').reduce((a, n) => a * 60 + +n, 0) : null);
    } else if (s) add(s.entityId?.slice(-11), s.overlayMetadata?.primaryText?.content, JSON.stringify(s.overlayMetadata) + s.accessibilityText, null);
    else for (const y of Object.values(x)) walk(y);
  })(data.contents);
  let handle = about.vanityChannelUrl?.match(/\/(@[^/?#]+)/)?.[1] || '';
  try { handle = decodeURIComponent(handle); } catch {}
  return { videos, channel: { id: about.externalId, title: about.title || '', handle, avatar: about.avatar?.thumbnails?.[0]?.url || '',
    subs: num(head, 'subscribers?'), count: num(head, 'videos?\\b'), last: { [k]: videos.slice(0, 30).map(v => v.id) }, at: now } };
}

let medQueue = Promise.resolve();
const medCached = async key => {
  const { chanMed = {} } = await chrome.storage.local.get('chanMed');
  const c = chanMed[key];
  return c && Date.now() - c.t < MED_TTL ? c : null;
};

// -> { m: median or null when there are too few videos, n: videos counted, id, title, subs of the channel },
// or { wait: ms } when it must not ask now. fresh = read the page again even if it was read recently.
async function chanMedian(path, tab, { fresh = false, store = true } = {}) {
  if (!CHANNEL_PATH.test(path || '') || !Object.hasOwn(MED_TABS, tab)) throw new Error('unknown channel');
  const key = path.toLowerCase() + MED_TABS[tab];
  const hit = !fresh && await medCached(key);
  if (hit) return hit;
  const p = medQueue.then(async () => {
    const again = !fresh && await medCached(key); // another tab may have asked for the same channel
    if (again) return again;
    const now = Date.now();
    const { medLog = [], medPause = 0 } = await chrome.storage.session.get(['medLog', 'medPause']);
    const log = medLog.filter(t => now - t < 36e5);
    if (now < medPause) return { wait: medPause - now };
    if (log.length >= MED_PER_HOUR) return { wait: log[0] + 36e5 - now };
    await chrome.storage.session.set({ medLog: [...log, now] });
    try {
      // Without the header, a browser set to another language gets the page in that language, whatever hl says.
      const r = await fetch(`https://www.youtube.com/${path}/${tab}?hl=en`, { credentials: 'omit', headers: { 'Accept-Language': 'en' }, signal: AbortSignal.timeout(15000) });
      // 404 = this channel is gone; anything else is a reason to leave YouTube alone for a while.
      if (!r.ok && r.status !== 404) throw new Error('HTTP ' + r.status);
      const html = r.ok ? await r.text() : '', views = parseChannelViews(html, tab === 'shorts');
      const res = { m: views.length >= 5 ? Math.round(monMedian(views)) : null, n: views.length, t: now };
      // The median must keep working when this part of the page changes.
      try {
        const page = r.ok && parseChannelPage(html, tab);
        if (page) {
          const { id, title, subs } = page.channel;
          Object.assign(res, { id, title, subs });
          if (store === 'always' || (store && (await getSettings()).collect)) await dbAdd(page.videos, { ...page.channel, med: { [KINDS[tab]]: res.m } });
        }
      } catch (e) { console.warn('channel page not collected', e); }
      const { chanMed = {} } = await chrome.storage.local.get('chanMed');
      chanMed[key] = res;
      const keep = Object.entries(chanMed).sort((a, b) => b[1].t - a[1].t).slice(0, MED_KEEP);
      await chrome.storage.local.set({ chanMed: Object.fromEntries(keep) });
      return res;
    } catch {
      await chrome.storage.session.set({ medPause: Date.now() + MED_PAUSE });
      return { wait: MED_PAUSE };
    }
  });
  medQueue = p.then(() => monSleep(MED_GAP), () => {});
  return p;
}

// A new version may read the pages better, so don't keep what the old one found.
chrome.runtime.onInstalled.addListener(() => chrome.storage.local.remove('chanMed'));
// Collecting starts again: read the channels again too, or they would be missing for up to 3 days.
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'sync' && ch.collect?.newValue) chrome.storage.local.remove('chanMed'); });

const SCORE_HANDLERS = {
  // path = the channel link on the card ("@handle"); suggested videos have none, so look it up by video.
  async median({ id, path, tab = 'videos' }, sender) {
    if (!path) {
      const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id), { credentials: 'omit', signal: AbortSignal.timeout(8000) });
      if (!r.ok) return { ok: true, m: null, n: 0 }; // e.g. embedding is turned off
      path = decodeURIComponent(new URL((await r.json()).author_url).pathname.slice(1));
    }
    return { ok: true, path, ...await chanMedian(path, tab, { store: !sender?.tab?.incognito }) };
  },
  // Cards seen on YouTube, of channels whose median is known: [{ id, path, tab, title, views, days, d }]
  async seen({ items }, sender) {
    if (sender?.tab?.incognito || !(await getSettings()).collect) return { ok: true, added: 0 };
    const { chanMed = {} } = await chrome.storage.local.get('chanMed'), now = Date.now(), videos = [];
    for (const x of Array.isArray(items) ? items.slice(0, 200) : []) {
      const ch = Object.hasOwn(KINDS, x?.tab) && chanMed[String(x.path).toLowerCase() + MED_TABS[x.tab]]?.id;
      if (ch && VIDEO_ID.test(x.id) && x.title && x.views >= 0) videos.push({ id: x.id, k: KINDS[x.tab], title: String(x.title).slice(0, 200), ch, views: x.views,
        d: x.d > 0 ? x.d : null, at: now, ...(x.days >= 0 && x.days !== null ? { p: Math.round(now - x.days * 864e5) } : {}) });
    }
    if (videos.length) await dbAdd(videos);
    return { ok: true, added: videos.length };
  },
  // Studio's channel page: reads one tab of the channel now.
  async channelRead({ id, tab = 'videos', fresh = true }) {
    const r = await chanMedian('channel/' + id, tab, { fresh, store: 'always' }); // asked for, so also when collecting is off
    if (r.wait) throw new Error(`YouTube can't be asked right now, try again in ${Math.ceil(r.wait / 6e4)} min`);
    return { ok: true, ...r };
  },
  async dbClear() {
    await dbClear();
    await chrome.storage.local.remove('chanMed'); // so the channels you meet next are collected again
    return { ok: true };
  }
};
