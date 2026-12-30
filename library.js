// YTA Tools: library of saved videos and channels, and restoring a backup.
// storage.local "refs": [{ id, isShort, title, channel, channelId, views, ratio, note, savedAt, published, folders, status }], newest first.
// published = upload time; missing = not looked up yet (saved before 1.7.0), null = the video is gone.
// status = '' (new idea), 'planned', or 'made'.
// "chans": saved channels [{ id, title, handle, avatar, subs, note, savedAt, folders }], newest first.
// "refNow": { video id: { v: views, t: when, ch: channel id } }, looked up again later to compare with the views when saved.
// It stays in this browser: inside refs, every look-up would count as a change and could undo an edit made elsewhere.
// Each thumbnail is kept as it looked when saved, under its own key "refimg:<id>".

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

const REF_STATUS = ['', 'planned', 'made'];
const libLoad = async () => {
  const { refs = [], chans = [] } = await chrome.storage.local.get(['refs', 'chans']);
  return { refs, chans, all: [...refs, ...chans] };
};
// Writes only the list that has one of these ids, so the other one doesn't count as changed.
const libStore = ({ refs, chans }, ids) => chrome.storage.local.set({
  ...(ids.some(id => VIDEO_ID.test(id)) ? { refs } : {}), ...(ids.some(id => CHANNEL_ID.test(id)) ? { chans } : {})
});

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
    if (v.channelId) r.channelId ??= v.channelId;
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
      if (!updated) refs.unshift({ id, isShort: !!isShort, title: d.title, channel: d.channel || '', views: d.views ?? null, ratio: d.ratio ?? null, note: note || '', savedAt: Date.now(),
        ...(d.published ? { published: d.published } : {}), ...(CHANNEL_ID.test(d.channelId || '') ? { channelId: d.channelId } : {}) });
      await chrome.storage.local.set(!updated && img ? { refs, ['refimg:' + id]: img } : { refs });
      return updated;
    });
    if (!updated && (d.ratio == null || !d.published)) refFillIn({ ...d, id, isShort });
    return { ok: true, updated };
  },
  // Saves a channel. What the collection knows about it is enough; otherwise its page is read once.
  async chanSave({ id, info }) {
    if (!CHANNEL_ID.test(id || '')) throw new Error('not a YouTube channel');
    const c = info || await dbGetChannel(id).catch(() => null) || await monChannelInfo(id);
    return dataLock(async () => {
      const { chans } = await libLoad();
      if (chans.some(x => x.id === id)) return { ok: true, updated: true };
      chans.unshift({ id, title: c.title || id, handle: c.handle || '', avatar: c.avatar || '', subs: c.subs ?? null, note: '', savedAt: Date.now() });
      await chrome.storage.local.set({ chans });
      return { ok: true, updated: false };
    });
  },
  // Studio's "Add by link": a video or channel link or ID, and optionally a folder to put it in.
  async refLink({ link, folder }) {
    const text = String(link || '').trim();
    let v = VIDEO_ID.test(text) ? { id: text, isShort: false } : null;
    if (!v) try {
      const u = new URL(/^https?:\/\//i.test(text) ? text : 'https://' + text);
      if (/(^|\.)(youtube\.com|youtu\.be)$/.test(u.hostname)) v = parseVideo(u.href);
    } catch {}
    if (!v) v = await monResolve(text).catch(e => { throw new Error(/^(not a|channel)/.test(e.message) ? e.message : 'not a YouTube video or channel link'); });
    const r = v.title ? await LIB_HANDLERS.chanSave({ id: v.id, info: v }) : await LIB_HANDLERS.refAdd(v);
    if (folderName(folder)) await LIB_HANDLERS.refFolders({ ids: [v.id], add: [folder] });
    return { ...r, id: v.id };
  },
  // Views of saved videos today, and the upload date of those saved before 1.7.0.
  // Stops when YouTube can't be read; a later call tries again.
  async refCheck({ ids }) {
    const found = {};
    let stopped = false;
    for (const id of ids.filter(id => VIDEO_ID.test(id)).slice(0, 5)) {
      const s = await pageStats(id).catch(() => ({}));
      if (s.published === undefined) { stopped = true; break; }
      found[id] = s;
      await sleep(700);
    }
    if (Object.keys(found).length) await dataLock(async () => {
      const { refs = [], refNow = {} } = await chrome.storage.local.get(['refs', 'refNow']);
      let dated = false;
      for (const r of refs) if (Object.hasOwn(found, r.id)) {
        const s = found[r.id];
        refNow[r.id] = { v: s.views, t: Date.now(), ch: s.channelId };
        if (r.published === undefined) { r.published = s.published; dated = true; }
      }
      await chrome.storage.local.set(dated ? { refs, refNow } : { refNow });
    });
    return { ok: true, stopped };
  },
  // From here on, ids can be saved videos and saved channels.
  refNote: ({ id, note }) => dataLock(async () => {
    const lib = await libLoad(), r = lib.all.find(x => x.id === id);
    if (!r) throw new Error('this is no longer in the library');
    r.note = String(note || '');
    await libStore(lib, [id]);
    return { ok: true };
  }),
  refStatus: ({ ids, status }) => dataLock(async () => {
    if (!REF_STATUS.includes(status)) throw new Error('unknown status');
    const { refs } = await libLoad();
    for (const r of refs) if (ids.includes(r.id)) r.status = status;
    await chrome.storage.local.set({ refs });
    return { ok: true };
  }),
  // removed = what refPutBack needs to undo this. The thumbnails are not in it: Studio keeps those itself.
  refRemove: ({ ids }) => dataLock(async () => {
    const { refs, chans } = await libLoad(), { refNow = {} } = await chrome.storage.local.get('refNow');
    const keep = x => !ids.includes(x.id), gone = x => !keep(x);
    const removed = { refs: refs.filter(gone), chans: chans.filter(gone), refNow: Object.fromEntries(Object.entries(refNow).filter(([id]) => ids.includes(id))) };
    await libStore({ refs: refs.filter(keep), chans: chans.filter(keep) }, ids);
    if (ids.some(id => Object.hasOwn(refNow, id))) {
      for (const id of ids) delete refNow[id];
      await chrome.storage.local.set({ refNow });
    }
    await chrome.storage.local.remove(ids.map(id => 'refimg:' + id));
    return { ok: true, removed };
  }),
  // Undoes refRemove. What was saved again in the meantime stays as it is now.
  refPutBack: ({ removed }) => dataLock(async () => {
    const { refs, chans } = await libLoad(), { refNow = {} } = await chrome.storage.local.get('refNow');
    const join = (cur, add) => [...cur, ...add.filter(x => !cur.some(y => y.id === x.id))].sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
    await chrome.storage.local.set({
      ...(removed.refs.length ? { refs: join(refs, removed.refs), refNow: { ...removed.refNow, ...refNow } } : {}),
      ...(removed.chans.length ? { chans: join(chans, removed.chans) } : {})
    });
    return { ok: true };
  }),
  // Puts videos and channels in folders and takes them out of others.
  refFolders: ({ ids, add = [], remove = [] }) => dataLock(async () => {
    const lib = await libLoad();
    const names = add.map(folderName).filter(Boolean), known = folderList(lib.all);
    const hit = lib.all.filter(r => ids.includes(r.id));
    if (!hit.length) throw new Error('this is no longer in the library');
    for (const r of hit) r.folders = folderChange(r, names, remove, known);
    await libStore(lib, ids);
    return { ok: true, count: hit.length };
  }),
  // to = '' removes the folder; what is in it stays in the library. Renaming to an existing folder joins the two.
  folderRename: ({ from, to }) => dataLock(async () => {
    const lib = await libLoad();
    const name = folderName(to), known = folderList(lib.all).filter(k => folderKey(k.name) !== folderKey(from));
    const hit = lib.all.filter(r => inFolder(r, from));
    for (const r of hit) r.folders = folderChange(r, name ? [name] : [], [from], known);
    await libStore(lib, hit.map(r => r.id));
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
      if (typeof v !== typeof def || (typeof v === 'number' && !(v > 0 || v === def)) || v === '') continue;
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
      ...(CHANNEL_ID.test(r.channelId) ? { channelId: r.channelId } : {}), ...(REF_STATUS.includes(r.status) && r.status ? { status: r.status } : {}),
      folders: folderChange(null, foldersOf(r).map(folderName).filter(Boolean), [], [])
    }));
    const newChans = list(data.chans).filter(c => CHANNEL_ID.test(c.id)).map(c => ({
      id: c.id, title: str(c.title) || c.id, handle: /^@[^\s/?#]+$/.test(c.handle) ? str(c.handle, 100) : '', avatar: /^https:\/\//.test(c.avatar) ? str(c.avatar, 500) : '',
      subs: num(c.subs), note: str(c.note, 5000), savedAt: num(c.savedAt) || Date.now(), folders: folderChange(null, foldersOf(c).map(folderName).filter(Boolean), [], [])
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
      const { watch = [], hits = [], refs = [], chans = [], mock } = await chrome.storage.local.get(['watch', 'hits', 'refs', 'chans', 'mock']);
      const w = merge(watch, channels);
      const h = merge(hits, newHits.filter(x => w.some(c => c.id === x.ch))).sort((a, b) => b.foundAt - a.foundAt).slice(0, 300);
      const r = merge(refs, newRefs).sort((a, b) => b.savedAt - a.savedAt);
      const c = merge(chans, newChans).sort((a, b) => b.savedAt - a.savedAt);
      const set = { watch: w, hits: h, refs: r, chans: c };
      const feed = variants.some(v => v.img) && !(mock?.variants || []).some(v => v.img);
      if (feed) set.mock = { enabled: !!m.enabled, mark: !!m.mark, slots: str(m.slots, 50), channel: str(m.channel, 100), avatar: img(m.avatar), views: str(m.views, 50), variants };
      await chrome.storage.local.set(set);
      return { ok: true, channels: w.length - watch.length, refs: r.length - refs.length, chans: c.length - chans.length, feed };
    });
    await chrome.storage.sync.set(settings);
    await monSchedule();
    await monBadge();
    if (res.channels) monRun(); // fills in the medians; no need to wait
    return res;
  }
};
