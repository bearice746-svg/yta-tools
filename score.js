// YTA Tools: median views of a channel, read from its public Videos, Shorts, or Live tab (latest uploads first).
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

let medQueue = Promise.resolve();
const medCached = async key => {
  const { chanMed = {} } = await chrome.storage.local.get('chanMed');
  const c = chanMed[key];
  return c && Date.now() - c.t < MED_TTL ? c : null;
};

// -> { m: median or null when there are too few videos, n: videos counted }, or { wait: ms } when it must not ask now.
async function chanMedian(path, tab) {
  if (!CHANNEL_PATH.test(path || '') || !Object.hasOwn(MED_TABS, tab)) throw new Error('unknown channel');
  const key = path.toLowerCase() + MED_TABS[tab];
  const hit = await medCached(key);
  if (hit) return hit;
  const p = medQueue.then(async () => {
    const again = await medCached(key); // another tab may have asked for the same channel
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
      const views = r.ok ? parseChannelViews(await r.text(), tab === 'shorts') : [];
      const res = { m: views.length >= 5 ? Math.round(monMedian(views)) : null, n: views.length, t: now };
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

const SCORE_HANDLERS = {
  // path = the channel link on the card ("@handle"); suggested videos have none, so look it up by video.
  async median({ id, path, tab = 'videos' }) {
    if (!path) {
      const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id), { credentials: 'omit', signal: AbortSignal.timeout(8000) });
      if (!r.ok) return { ok: true, m: null, n: 0 }; // e.g. embedding is turned off
      path = decodeURIComponent(new URL((await r.json()).author_url).pathname.slice(1));
    }
    return { ok: true, path, ...await chanMedian(path, tab) };
  }
};
