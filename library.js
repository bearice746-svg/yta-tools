// YTA Tools: saved ideas library (⭐ Save ref) and restoring a backup.
// storage.local "refs": [{ id, isShort, title, channel, views, ratio, note, savedAt, published, folders }], newest first.
// published = upload time; missing = not looked up yet (saved before 1.7.0), null = the video is gone.
// Each thumbnail is kept as it looked when saved, under its own key "refimg:<id>".

const VIDEO_ID = /^[\w-]{11}$/;
const CHANNEL_ID = /^UC[\w-]{22}$/;
const DATA_IMG = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;

// Shorts thumbnails can be large; a small copy is enough for the library and keeps backups small.
async function shrinkImage(blob) {
  try {
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, 320 / bmp.width);
    const c = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await c.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
  } catch { return blob; }
}

async function refImage(id, isShort) {
  for (const name of isShort ? ['oar2', 'mqdefault'] : ['mqdefault']) {
    try {
      const r = await fetch(`https://i.ytimg.com/vi/${id}/${name}.jpg`, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) continue;
      const blob = await r.blob();
      let bin = '';
      for (const b of new Uint8Array(await (isShort ? await shrinkImage(blob) : blob).arrayBuffer())) bin += String.fromCharCode(b);
      return 'data:image/jpeg;base64,' + btoa(bin);
    } catch {}
  }
  return '';
}

// Views ÷ the median of the channel's other recent uploads of the same kind. null = unknown.
async function refRatio({ id, isShort, channelId, views }) {
  if (!CHANNEL_ID.test(channelId || '') || !(views > 0)) return null;
  let med = 0;
  try {
    const { entries } = await monFeed(channelId);
    const kind = entries.find(e => e.id === id)?.isShort ?? isShort;
    const others = entries.filter(e => e.id !== id && e.isShort === kind).map(e => e.views);
    if (others.length >= 3) med = monMedian(others);
  } catch {}
  // The feed is down or lists too few: use the channel page.
  if (!med) med = (await chanMedian('channel/' + channelId, isShort ? 'shorts' : 'videos').catch(() => ({}))).m;
  return med > 0 ? Math.round(views / med * 100) / 100 : null;
}

// Fills in missing views and the ratio. Runs after saving, because this can be slow.
async function refFillIn(v) {
  if (!v.views || !v.channelId || v.published === undefined) {
    const p = await pageStats(v.id).catch(() => ({}));
    v = { ...v, views: v.views || p.views || null, channelId: v.channelId || p.channelId, published: v.published ?? p.published };
  }
  const ratio = v.ratio ?? await refRatio(v);
  await dataLock(async () => {
    const { refs = [] } = await chrome.storage.local.get('refs');
    const r = refs.find(x => x.id === v.id);
    if (!r) return;
    r.views ??= v.views;
    r.ratio ??= ratio;
    if (r.published === undefined && v.published !== undefined) r.published = v.published;
    await chrome.storage.local.set({ refs });
  });
}

async function refDetails(id) {
  try {
    const pr = await fetchDetails(id), d = pr.videoDetails;
    return { title: d.title, channel: d.author, channelId: d.channelId, views: +d.viewCount || null, published: publishedOf(pr) };
  } catch { return oembed(id); }
}

const LIB_HANDLERS = {
  // info = what the caller already knows: { title, channel, channelId, views, ratio, published }
  async refAdd({ id, isShort, note, info }) {
    if (!VIDEO_ID.test(id || '')) throw new Error('not a YouTube video');
    // Already saved: only the note changes; title, views and thumbnail stay as they were when saved.
    const update = refs => {
      const old = refs.find(r => r.id === id);
      if (old && note !== undefined) old.note = note;
      return !!old;
    };
    const known = await dataLock(async () => {
      const { refs = [] } = await chrome.storage.local.get('refs');
      if (!update(refs)) return false;
      await chrome.storage.local.set({ refs });
      return true;
    });
    if (known) return { ok: true, updated: true };

    const d = info?.title ? info : await refDetails(id);
    if (!d.title) throw new Error('could not read video data');
    const img = await refImage(id, isShort);
    const updated = await dataLock(async () => {
      const { refs = [] } = await chrome.storage.local.get('refs');
      const updated = update(refs);
      if (!updated) refs.unshift({ id, isShort: !!isShort, title: d.title, channel: d.channel || '', views: d.views ?? null, ratio: d.ratio ?? null, note: note || '', savedAt: Date.now(), ...(d.published ? { published: d.published } : {}) });
      await chrome.storage.local.set(!updated && img ? { refs, ['refimg:' + id]: img } : { refs });
      return updated;
    });
    if (!updated && (d.ratio == null || !d.published)) refFillIn({ ...d, id, isShort });
    return { ok: true, updated };
  },
  // Studio's "Add by link": a video link or ID, and optionally a folder to put it in.
  async refLink({ link, folder }) {
    const text = String(link || '').trim();
    let v = VIDEO_ID.test(text) ? { id: text, isShort: false } : null;
    if (!v) try {
      const u = new URL(/^https?:\/\//i.test(text) ? text : 'https://' + text);
      if (/(^|\.)(youtube\.com|youtu\.be)$/.test(u.hostname)) v = parseVideo(u.href);
    } catch {}
    if (!v) throw new Error('not a YouTube video link');
    const r = await LIB_HANDLERS.refAdd(v);
    if (folderName(folder)) await LIB_HANDLERS.refFolders({ ids: [v.id], add: [folder] });
    return { ...r, id: v.id };
  },
  // Looks up the upload date of videos saved before 1.7.0. Stops when YouTube can't be read; a later call tries again.
  async refDates({ ids }) {
    const found = {};
    let stopped = false;
    for (const id of ids.filter(id => VIDEO_ID.test(id)).slice(0, 5)) {
      const { published } = await pageStats(id).catch(() => ({}));
      if (published === undefined) { stopped = true; break; }
      found[id] = published;
      await sleep(700);
    }
    if (Object.keys(found).length) await dataLock(async () => {
      const { refs = [] } = await chrome.storage.local.get('refs');
      for (const r of refs) if (r.published === undefined && Object.hasOwn(found, r.id)) r.published = found[r.id];
      await chrome.storage.local.set({ refs });
    });
    return { ok: true, stopped };
  },
  refNote: ({ id, note }) => dataLock(async () => {
    const { refs = [] } = await chrome.storage.local.get('refs');
    const r = refs.find(x => x.id === id);
    if (!r) throw new Error('this video is no longer in the library');
    r.note = String(note || '');
    await chrome.storage.local.set({ refs });
    return { ok: true };
  }),
  refRemove: ({ ids }) => dataLock(async () => {
    const { refs = [] } = await chrome.storage.local.get('refs');
    await chrome.storage.local.set({ refs: refs.filter(r => !ids.includes(r.id)) });
    await chrome.storage.local.remove(ids.map(id => 'refimg:' + id));
    return { ok: true };
  }),
  // Puts videos in folders and takes them out of others.
  refFolders: ({ ids, add = [], remove = [] }) => dataLock(async () => {
    const { refs = [] } = await chrome.storage.local.get('refs');
    const names = add.map(folderName).filter(Boolean), known = folderList(refs);
    const hit = refs.filter(r => ids.includes(r.id));
    if (!hit.length) throw new Error('this video is no longer in the library');
    for (const r of hit) r.folders = folderChange(r, names, remove, known);
    await chrome.storage.local.set({ refs });
    return { ok: true, count: hit.length };
  }),
  // to = '' removes the folder; its videos stay in the library. Renaming to an existing folder joins the two.
  folderRename: ({ from, to }) => dataLock(async () => {
    const { refs = [] } = await chrome.storage.local.get('refs');
    const name = folderName(to), known = folderList(refs).filter(k => folderKey(k.name) !== folderKey(from));
    for (const r of refs) if (inFolder(r, from)) r.folders = folderChange(r, name ? [name] : [], [from], known);
    await chrome.storage.local.set({ refs });
    return { ok: true };
  }),

  // Adds what is missing and never deletes: on a conflict, what is already in this browser wins.
  // Only settings are replaced. The file may come from anywhere, so every field is checked.
  async restore({ data }) {
    const str = (v, max = 300) => typeof v === 'string' ? v.slice(0, max) : '';
    const num = v => Number.isFinite(v) ? v : null;
    const list = v => Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : [];
    const img = v => typeof v === 'string' && DATA_IMG.test(v) ? v : '';

    const settings = {};
    for (const [k, def] of Object.entries({ ...DEFAULTS, ...MON_DEFAULTS })) {
      const v = data.settings?.[k];
      if (typeof v !== typeof def || (typeof v === 'number' && !(v > 0)) || v === '') continue;
      settings[k] = typeof v === 'string' ? v.slice(0, 200) : v;
    }
    const channels = list(data.watch).filter(c => CHANNEL_ID.test(c.id)).map(c => ({
      id: c.id, title: str(c.title) || c.id, avatar: /^https:\/\//.test(c.avatar) ? str(c.avatar, 500) : '',
      handle: /^@[^\s/?#]+$/.test(c.handle) ? str(c.handle, 100) : '', added: num(c.added) || Date.now()
    }));
    const newHits = list(data.hits).filter(h => VIDEO_ID.test(h.id) && CHANNEL_ID.test(h.ch) && num(h.ratio) !== null).map(h => ({
      seen: !!h.seen, foundAt: num(h.foundAt) || Date.now(), id: h.id, ch: h.ch, chTitle: str(h.chTitle), title: str(h.title),
      views: num(h.views) || 0, ratio: h.ratio, base: num(h.base) || 0, published: num(h.published) || Date.now(), isShort: !!h.isShort, updated: num(h.updated) || 0
    }));
    const newRefs = list(data.refs).filter(r => VIDEO_ID.test(r.id)).map(r => ({
      id: r.id, isShort: !!r.isShort, title: str(r.title) || r.id, channel: str(r.channel), views: num(r.views), ratio: num(r.ratio),
      note: str(r.note, 5000), savedAt: num(r.savedAt) || Date.now(), ...(num(r.published) ? { published: r.published } : {}),
      folders: folderChange(null, foldersOf(r).map(folderName).filter(Boolean), [], [])
    }));
    const m = data.mock || {};
    const variants = list(m.variants).slice(0, 5).map(v => ({
      img: img(v.img), title: str(v.title, 100), format: v.format === '9:16' ? '9:16' : '16:9', duration: str(v.duration, 12), info: str(v.info, 100)
    }));

    const merge = (cur, add) => {
      const ids = new Set(cur.map(x => x.id)), out = [...cur];
      for (const x of add) if (!ids.has(x.id)) { ids.add(x.id); out.push(x); }
      return out;
    };
    const res = await dataLock(async () => {
      const { watch = [], hits = [], refs = [], mock } = await chrome.storage.local.get(['watch', 'hits', 'refs', 'mock']);
      const w = merge(watch, channels);
      const h = merge(hits, newHits.filter(x => w.some(c => c.id === x.ch))).sort((a, b) => b.foundAt - a.foundAt).slice(0, 300);
      const r = merge(refs, newRefs).sort((a, b) => b.savedAt - a.savedAt);
      const set = { watch: w, hits: h, refs: r };
      const feed = variants.some(v => v.img) && !(mock?.variants || []).some(v => v.img);
      if (feed) set.mock = { enabled: !!m.enabled, mark: !!m.mark, slots: str(m.slots, 50), channel: str(m.channel, 100), avatar: img(m.avatar), views: str(m.views, 50), variants };
      await chrome.storage.local.set(set);
      return { ok: true, channels: w.length - watch.length, refs: r.length - refs.length, feed };
    });
    await chrome.storage.sync.set(settings);
    await monSchedule();
    await monBadge();
    if (res.channels) monRun(); // fills in the medians; no need to wait
    return res;
  }
};
