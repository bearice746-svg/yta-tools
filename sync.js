// YTA Tools: sync through the user's own Google Drive (hidden app folder, scope drive.appdata).
// Drive holds one data file, plus one file per image named by its hash, so each image is uploaded once.
// Every item carries the time it last changed (t), and a removed item leaves a marker (del) for a while.
// Merging keeps the newer side of each item: browsers can sync in any order, nothing is lost when two
// sync at once (the next sync puts back what one overwrote), and a missing file never deletes anything.

const SYNC_FILE = 'yta-sync.json';
const SYNC_FORMAT = 1;
const SYNC_ALARM = 'yta-sync';
const SYNC_SECTIONS = ['refs', 'refimg', 'chans', 'watch', 'hits', 'settings', 'mock'];
const SYNC_KEEP_DELETED = 90 * 864e5; // a browser offline for longer may bring removed items back
const DRIVE_FILES = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

// JSON with sorted keys, so the same data always compares equal.
const syncKey = v => JSON.stringify(v, (_, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x);

async function syncHash(s) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return Array.from(d.subarray(0, 16), b => b.toString(16).padStart(2, '0')).join('');
}

async function syncPool(items, fn, n = 4) {
  const q = [...items];
  await Promise.all(Array.from({ length: n }, async () => { while (q.length) await fn(q.shift()); }));
}

async function syncSetState(s) {
  const { syncState } = await chrome.storage.local.get('syncState');
  await chrome.storage.local.set({ syncState: { ...syncState, ...s } });
}

// ---------- Google Drive ----------
async function drive(token, method, url, body, type) {
  const r = await fetch(url, {
    method, body, signal: AbortSignal.timeout(60000),
    headers: { Authorization: 'Bearer ' + token, ...(type ? { 'Content-Type': type } : {}) }
  });
  if (r.ok) return r;
  let msg = '';
  try { msg = (await r.json()).error?.message || ''; } catch {}
  if (r.status === 401) await chrome.storage.session.remove('syncTok');
  const e = new Error(`Google Drive ${r.status}${msg ? ': ' + msg : ''}`);
  e.status = r.status;
  throw e;
}

async function driveList(token) {
  const files = [];
  let page = '';
  do {
    const q = new URLSearchParams({ spaces: 'appDataFolder', pageSize: '1000', fields: 'nextPageToken,files(id,name,version,createdTime)' });
    if (page) q.set('pageToken', page);
    const j = await (await drive(token, 'GET', DRIVE_FILES + '?' + q)).json();
    files.push(...(j.files || []));
    page = j.nextPageToken;
  } while (page);
  return files;
}

const driveGet = async (token, id) => (await drive(token, 'GET', `${DRIVE_FILES}/${id}?alt=media`)).text();
const driveDelete = (token, id) => drive(token, 'DELETE', `${DRIVE_FILES}/${id}`);
const driveUpdate = async (token, id, body) =>
  (await drive(token, 'PATCH', `${DRIVE_UPLOAD}/${id}?uploadType=media&fields=id,version`, body, 'application/json; charset=UTF-8')).json();

async function driveCreate(token, name, body, type) {
  const b = 'yta-' + crypto.randomUUID();
  const meta = JSON.stringify({ name, parents: ['appDataFolder'] });
  const payload = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: ${type}\r\n\r\n${body}\r\n--${b}--`;
  return (await drive(token, 'POST', `${DRIVE_UPLOAD}?uploadType=multipart&fields=id,version`, payload, 'multipart/related; boundary=' + b)).json();
}

// ---------- data ----------
// This browser's data as id → value per section, with every image replaced by its hash (imgs: hash → image).
async function syncReadLocal() {
  const all = await chrome.storage.local.get(null);
  const settings = await chrome.storage.sync.get({ ...DEFAULTS, ...MON_DEFAULTS });
  const imgs = {};
  const img = async v => {
    if (typeof v !== 'string' || !DATA_IMG.test(v)) return '';
    const h = await syncHash(v);
    imgs[h] = v;
    return h;
  };
  const byId = list => Object.fromEntries((Array.isArray(list) ? list : []).filter(x => x?.id).map(x => [x.id, x]));
  const refimg = {};
  for (const k in all) if (k.startsWith('refimg:')) { const h = await img(all[k]); if (h) refimg[k.slice(7)] = h; }
  const mock = {};
  if (all.mock) mock.mock = {
    ...all.mock, avatar: await img(all.mock.avatar),
    variants: await Promise.all((all.mock.variants || []).map(async v => ({ ...v, img: await img(v.img) })))
  };
  return { data: { refs: byId(all.refs), refimg, chans: byId(all.chans), watch: byId(all.watch), hits: byId(all.hits), settings, mock }, imgs };
}

// Records what changed here since the last sync: new or changed items get time t, removed ones a marker.
function syncStamp(shadow, local, t) {
  for (const s of SYNC_SECTIONS) {
    const sh = shadow[s] ||= {}, cur = local[s];
    for (const id in cur) if (!sh[id] || sh[id].del || syncKey(sh[id].d) !== syncKey(cur[id])) sh[id] = { t, d: cur[id] };
    for (const id in sh) if (!sh[id].del && !Object.hasOwn(cur, id)) sh[id] = { t, del: true };
  }
}

// Per item, the newer side wins (a tie goes to b). Markers older than cutoff are dropped.
function syncMerge(a, b, cutoff) {
  const out = {};
  for (const s of SYNC_SECTIONS) {
    const A = a[s] || {}, B = b[s] || {}, o = out[s] = {};
    for (const id of new Set([...Object.keys(A), ...Object.keys(B)])) {
      const x = A[id], y = B[id];
      let e = !x ? y : !y ? x : x.t > y.t ? x : y;
      // Seen stays seen: one browser marked an outlier as seen while another refreshed its views.
      if (s === 'hits' && !e.del && (x?.d?.seen || y?.d?.seen) && !e.d.seen) e = { t: e.t, d: { ...e.d, seen: true } };
      if (e.del && e.t < cutoff) continue;
      o[id] = e;
    }
  }
  return out;
}

// The Drive file could have been changed by anything: keep only entries that look right.
function syncParse(text) {
  let doc = null;
  try { doc = JSON.parse(text); } catch {}
  if (doc?.app !== 'yta-tools') return {}; // damaged: the next upload replaces it, and nothing gets deleted
  if (doc.format > SYNC_FORMAT) throw new Error('another browser has a newer YTA Tools, update this one first');
  const defs = { ...DEFAULTS, ...MON_DEFAULTS };
  const ok = {
    refs: (id, d) => VIDEO_ID.test(id) && d.id === id,
    refimg: (id, d) => VIDEO_ID.test(id) && /^[0-9a-f]{32}$/.test(d),
    chans: (id, d) => CHANNEL_ID.test(id) && d.id === id,
    watch: (id, d) => CHANNEL_ID.test(id) && d.id === id,
    hits: (id, d) => VIDEO_ID.test(id) && d.id === id && CHANNEL_ID.test(d.ch),
    settings: (id, d) => Object.hasOwn(defs, id) && typeof d === typeof defs[id],
    mock: (id, d) => id === 'mock' && typeof d === 'object' && Array.isArray(d.variants)
  };
  const out = {};
  for (const s of SYNC_SECTIONS) {
    out[s] = {};
    for (const [id, e] of Object.entries(doc.data?.[s] || {})) {
      if (!e || !Number.isFinite(e.t)) continue;
      if (e.del === true) out[s][id] = { t: e.t, del: true };
      else if (e.d != null && !Array.isArray(e.d) && ok[s](id, e.d)) out[s][id] = { t: e.t, d: e.d };
    }
  }
  return out;
}

const syncLive = m => Object.fromEntries(SYNC_SECTIONS.map(s =>
  [s, Object.fromEntries(Object.entries(m[s] || {}).filter(([, e]) => !e.del).map(([id, e]) => [id, e.d]))]));

function syncImagesUsed(live) {
  const m = live.mock.mock;
  return new Set([...Object.values(live.refimg), ...(m ? [m.avatar, ...(m.variants || []).map(v => v.img)] : [])].filter(Boolean));
}

// Writes the merged data into this browser. Gives up (false) if something changed here during the sync.
function syncApply(next, imgs, seen) {
  return dataLock(async () => {
    const { data: now } = await syncReadLocal();
    if (syncKey(now) !== syncKey(seen)) return false;
    const set = {}, remove = [];
    const watch = Object.values(next.watch).sort((a, b) => (a.added || 0) - (b.added || 0));
    const channels = new Set(watch.map(c => c.id));
    if (syncKey(next.watch) !== syncKey(seen.watch)) set.watch = watch;
    if (set.watch || syncKey(next.hits) !== syncKey(seen.hits))
      set.hits = Object.values(next.hits).filter(h => channels.has(h.ch)).sort((a, b) => b.foundAt - a.foundAt).slice(0, 300);
    if (syncKey(next.refs) !== syncKey(seen.refs)) set.refs = Object.values(next.refs).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
    if (syncKey(next.chans) !== syncKey(seen.chans)) set.chans = Object.values(next.chans).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
    for (const id in seen.refimg) if (!Object.hasOwn(next.refimg, id)) remove.push('refimg:' + id);
    for (const [id, h] of Object.entries(next.refimg)) if (seen.refimg[id] !== h && imgs[h]) set['refimg:' + id] = imgs[h];
    if (syncKey(next.mock) !== syncKey(seen.mock)) {
      const m = next.mock.mock;
      if (m) set.mock = { ...m, avatar: imgs[m.avatar] || '', variants: (m.variants || []).map(v => ({ ...v, img: imgs[v.img] || '' })) };
      else remove.push('mock');
    }
    if (Object.keys(set).length) await chrome.storage.local.set(set);
    if (remove.length) await chrome.storage.local.remove(remove);
    const settings = {};
    for (const [k, v] of Object.entries(next.settings)) if (seen.settings[k] !== v) settings[k] = v;
    if (Object.keys(settings).length) await chrome.storage.sync.set(settings);
    return { watch: !!set.watch, hits: !!set.hits };
  });
}

// One round: download, merge, write here, upload. false = this browser's data changed meanwhile, run again.
async function syncPass(account) {
  const token = await syncToken(false);
  const files = await driveList(token);
  const { syncShadow: old } = await chrome.storage.local.get('syncShadow');
  // First sync with this account: what is here counts as older than what is in Drive (t = 0), so a new
  // browser takes the settings and feed test from Drive, while libraries and channels are combined.
  const fresh = old?.account !== account.email;
  const { data: local, imgs } = await syncReadLocal();
  const shadow = fresh ? {} : structuredClone(old.data);
  syncStamp(shadow, local, fresh ? 0 : Date.now());

  // Two browsers syncing for the first time at once can each create the data file: read all, keep one.
  const dataFiles = files.filter(f => f.name === SYNC_FILE).sort((a, b) => Date.parse(a.createdTime) - Date.parse(b.createdTime));
  let remote = {};
  if (!fresh && dataFiles.length === 1 && dataFiles[0].version === old.version) remote = old.data; // unchanged since the last sync
  else for (const f of dataFiles) remote = syncMerge(remote, syncParse(await driveGet(token, f.id)), 0);

  const merged = syncMerge(shadow, remote, Date.now() - SYNC_KEEP_DELETED);
  const next = syncLive(merged), used = syncImagesUsed(next);
  const onDrive = new Map(files.filter(f => f.name.startsWith('img-')).map(f => [f.name.slice(4), f]));

  const get = [...used].filter(h => !imgs[h] && onDrive.has(h));
  let n = 0;
  await syncPool(get, async h => {
    await syncSetState({ busy: `Downloading images ${++n}/${get.length}...`, at: Date.now() });
    const v = await driveGet(token, onDrive.get(h).id).catch(() => '');
    if (DATA_IMG.test(v) && await syncHash(v) === h) imgs[h] = v;
  });

  let changed = null;
  if (syncKey(next) !== syncKey(local)) {
    changed = await syncApply(next, imgs, local);
    if (!changed) return false;
  }

  const put = [...used].filter(h => !onDrive.has(h) && imgs[h]);
  n = 0;
  await syncPool(put, async h => {
    await syncSetState({ busy: `Uploading images ${++n}/${put.length}...`, at: Date.now() });
    await driveCreate(token, 'img-' + h, imgs[h], 'text/plain');
  });

  let version = dataFiles[0]?.version;
  if (dataFiles.length !== 1 || syncKey(merged) !== syncKey(remote)) {
    const body = JSON.stringify({ app: 'yta-tools', format: SYNC_FORMAT, data: merged });
    version = (dataFiles[0] ? await driveUpdate(token, dataFiles[0].id, body) : await driveCreate(token, SYNC_FILE, body, 'application/json; charset=UTF-8')).version;
    for (const f of dataFiles.slice(1)) await driveDelete(token, f.id).catch(() => {});
  }
  await chrome.storage.local.set({ syncShadow: { account: account.email, version, data: merged } });

  // Images nothing uses anymore. Only older ones: another browser may be uploading the data that uses a new one.
  for (const [h, f] of onDrive) if (!used.has(h) && Date.now() - Date.parse(f.createdTime) > 864e5) await driveDelete(token, f.id).catch(() => {});
  if (changed?.watch) await monSchedule();
  if (changed?.hits) await monBadge();
  return true;
}

async function syncOnce() {
  const { syncAccount } = await chrome.storage.local.get('syncAccount');
  if (!syncAccount || !SYNC_CLIENT_ID) return { ok: false, error: 'signed out' };
  await syncSetState({ busy: 'Syncing...', at: Date.now() });
  try {
    let done = false;
    for (let i = 0; i < 4 && !done; i++) {
      try { done = await syncPass(syncAccount); }
      catch (e) { if (e.status !== 401 || i) throw e; } // the access ran out early: renew it once
    }
    await syncSetState({ busy: '', last: Date.now(), error: '', needSignIn: false });
    return { ok: true };
  } catch (e) {
    const error = String(e?.message || e), needSignIn = e instanceof SyncSignedOut;
    await syncSetState({ busy: '', error, needSignIn });
    return { ok: false, error, needSignIn };
  }
}

let syncBusy = null, syncAgain = false;
function syncRun() {
  if (syncBusy) { syncAgain = true; return syncBusy; }
  syncBusy = (async () => {
    let r;
    do { syncAgain = false; r = await syncOnce(); } while (syncAgain && r.ok);
    return r;
  })().finally(() => { syncBusy = null; });
  return syncBusy;
}

let syncTimer;
function syncSoon() { clearTimeout(syncTimer); syncTimer = setTimeout(syncRun, 4000); }

async function syncSchedule() {
  const { syncAccount } = await chrome.storage.local.get('syncAccount');
  if (syncAccount && SYNC_CLIENT_ID) await chrome.alarms.create(SYNC_ALARM, { delayInMinutes: 30, periodInMinutes: 30 });
  else await chrome.alarms.clear(SYNC_ALARM);
}

// ---------- messages and triggers ----------
const SYNC_HANDLERS = {
  // Studio calls this after signing in, when it opens, and from the "Sync now" button.
  async syncNow() { await syncSchedule(); return syncRun(); },
  async syncSignOut() {
    await googleSignOut();
    await syncSchedule();
    return { ok: true };
  }
};

const SYNC_LOCAL_KEYS = ['refs', 'chans', 'watch', 'hits', 'mock'];
chrome.storage.onChanged.addListener((ch, area) => {
  const keys = Object.keys(ch);
  if (area === 'local' ? keys.some(k => SYNC_LOCAL_KEYS.includes(k) || k.startsWith('refimg:'))
    : area === 'sync' && keys.some(k => Object.hasOwn(DEFAULTS, k) || Object.hasOwn(MON_DEFAULTS, k))) syncSoon();
});
chrome.alarms.onAlarm.addListener(a => { if (a.name === SYNC_ALARM) syncRun(); });
chrome.runtime.onStartup.addListener(() => { syncSchedule(); syncRun(); });
chrome.runtime.onInstalled.addListener(() => syncSchedule());
