// YTA Tools: the collection behind "Seen on YouTube": videos and channels YouTube showed while you browsed.
// IndexedDB "yta", only in this browser (not synced, not in backups). Used by the background (writes) and Studio (reads).
// videos:   { id, k, title, ch, views, p, d, at }  k = kind: v (video), s (Shorts), l (live); ch = channel id;
//           p = upload time, estimated from "3 weeks ago" (missing on Shorts); d = seconds; at = when the views were read
// channels: { id, title, handle, avatar, subs, count, med: { v, s, l }, last: { v, s, l }, at }
//           med = median views per kind, null = too few uploads; last = ids of the latest uploads, newest first

const VIDEO_ID = /^[\w-]{11}$/;
const CHANNEL_ID = /^UC[\w-]{22}$/;
const DB_MAX = 20000; // videos kept; the ones not seen for the longest time go first
const KINDS = { videos: 'v', shorts: 's', streams: 'l' };

// YouTube rounds ages down, so every estimate is at or after the real upload: the earliest one is the closest.
function dbVideo(old, v) {
  const p = Math.min(old?.p ?? Infinity, v.p ?? Infinity);
  const out = { ...old, ...v, title: v.title || old?.title || '', d: v.d ?? old?.d ?? null };
  if (Number.isFinite(p)) out.p = p; else delete out.p;
  return out;
}
function dbChannel(old, c) {
  return { ...old, ...c, subs: c.subs ?? old?.subs ?? null, count: c.count ?? old?.count ?? null,
    avatar: c.avatar || old?.avatar || '', handle: c.handle || old?.handle || '', med: { ...old?.med, ...c.med }, last: { ...old?.last, ...c.last } };
}
// A video as Studio shows it. ratio and rate are null when they can't be known.
function dbView(v, c) {
  const med = c?.med?.[v.k];
  return { id: v.id, isShort: v.k === 's', live: v.k === 'l', title: v.title, channel: c?.title || '', channelId: v.ch, subs: c?.subs ?? null,
    views: v.views, published: v.p ?? null, seconds: v.d, ratio: med > 0 ? Math.round(v.views / med * 100) / 100 : null,
    rate: v.p && v.views > 0 ? Math.round(v.views / Math.max(1, (v.at - v.p) / 864e5)) : null, at: v.at };
}
// Does a video pass the filters of "Seen on YouTube"? 0 or '' = any. f = { score, rate, subs (below), age (days), type, q }
function dbMatch(v, f, now = Date.now()) {
  return (!f.score || v.ratio >= f.score) && (!f.rate || v.rate >= f.rate) && (!f.subs || (v.subs !== null && v.subs < f.subs))
    && (!f.age || (v.published !== null && now - v.published <= f.age * 864e5)) && (!f.type || (f.type === 'short') === v.isShort)
    && (!f.q || `${v.title}\n${v.channel}`.toLowerCase().includes(f.q.toLowerCase()));
}
// The latest uploads of one kind, oldest first, and what they say about the channel. null = not read yet.
function dbUploads(c, byId, k) {
  if (!c?.last?.[k]) return null;
  const list = c.last[k].map(id => byId.get(id)).filter(Boolean).map(v => dbView(v, c)).reverse();
  const dated = list.filter(v => v.published), hits = list.filter(v => v.ratio >= 3).length;
  const days = dated.length > 3 ? (dated.at(-1).published - dated[0].published) / 864e5 : 0;
  return { list, hits, best: list.length ? Math.max(...list.map(v => v.ratio || 0)) || null : null,
    perMonth: days >= 1 ? (dated.length - 1) / days * 30.4 : null };
}

let dbOpen = null;
function dbConnect() {
  return dbOpen ??= new Promise((ok, no) => {
    const r = indexedDB.open('yta', 1);
    r.onupgradeneeded = () => {
      const v = r.result.createObjectStore('videos', { keyPath: 'id' });
      v.createIndex('at', 'at');
      r.result.createObjectStore('channels', { keyPath: 'id' });
    };
    r.onsuccess = () => {
      r.result.onclose = r.result.onversionchange = () => { r.result.close(); dbOpen = null; };
      ok(r.result);
    };
    r.onerror = () => { dbOpen = null; no(r.error); };
  });
}
// fn gets the two stores; resolves when everything is written. Reading and changing in one transaction can't clash.
async function dbRun(mode, fn) {
  const t = (await dbConnect()).transaction(['videos', 'channels'], mode);
  return new Promise((ok, no) => {
    let out;
    t.oncomplete = () => ok(out);
    t.onerror = t.onabort = () => no(t.error || new Error('the collection could not be used'));
    out = fn(t.objectStore('videos'), t.objectStore('channels'));
  });
}

async function dbAdd(videos, channel) {
  await dbRun('readwrite', (vs, cs) => {
    const put = (store, x, merge) => { store.get(x.id).onsuccess = e => store.put(merge(e.target.result, x)); };
    for (const v of videos) put(vs, v, dbVideo);
    if (channel) put(cs, channel, dbChannel);
    vs.count().onsuccess = e => {
      let extra = e.target.result - DB_MAX;
      // A bit more than needed, so this doesn't run on every page.
      if (extra <= 0) return;
      extra += 500;
      vs.index('at').openCursor().onsuccess = e => {
        const c = e.target.result;
        if (c && extra-- > 0) { c.delete(); c.continue(); }
      };
    };
  });
}
async function dbAll() {
  const r = await dbRun('readonly', (vs, cs) => [vs.getAll(), cs.getAll()]);
  return { videos: r[0].result, channels: r[1].result };
}
async function dbGetChannel(id) {
  const r = await dbRun('readonly', (_, cs) => cs.get(id));
  return r.result;
}
const dbClear = () => dbRun('readwrite', (vs, cs) => { vs.clear(); cs.clear(); });
