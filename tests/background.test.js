const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load');
const FILES = ['views.js', 'monitor.js', 'db.js', 'folders.js', 'library.js', 'score.js', 'niche.js', 'auth.js', 'sync.js', 'background.js'];

// What Chrome refuses in a file or folder name (base/i18n/file_util_icu.cc).
const REFUSED = /[\p{Cc}\p{Cf}\p{Cs}\p{Noncharacter_Code_Point}"*:<>?\\|]|(^|\/)[\s.~]|[\s.~](\/|$)|(^|\/)(con|prn|aux|nul|com\d|lpt\d)(\.|\/|$)/iu;
const cards = (key, views) => views.map(v => `"${key}":{"title":"x","label":"${v} views"}`).join(',');

test('file names: only characters Chrome accepts', () => {
  const { clean } = load(FILES, 'clean');
  for (const s of ['Reaksi 🤷‍♂️ lucu', 'Final 🏴󠁧󠁢󠁥󠁮󠁧󠁿 vs Spain', '\u200fمرحبا\u200f', 'a'.repeat(99) + '🔥 end', 'soft\u00adhyphen', 'AUX', 'con.txt', '..a/b:c?..', 'x\u0085y'])
    assert.doesNotMatch(clean(s), REFUSED, JSON.stringify(s));
  assert.equal(clean('Judul biasa 🔥 (Official) #1'), 'Judul biasa 🔥 (Official) #1');
  assert.equal(clean('Reaksi 🤷‍♂️ lucu'), 'Reaksi 🤷♂️ lucu');
  assert.equal(clean('Auxiliary'), 'Auxiliary');
  assert.equal(clean('\u200b'), '');
});

test('bulk download: the list is saved, and a failed video is not listed as a file', async () => {
  const { saveBulk, downloads } = load(FILES, 'saveBulk', { fetch: () => ({ status: 200 }), refuse: o => o.filename.includes('bbbbbbbbbbb') });
  const items = [
    { id: 'aaaaaaaaaaa', title: 'a'.repeat(89) + '🔥 end', views: 10, ratio: 1 },
    { id: 'bbbbbbbbbbb', title: 'refused', views: 20, ratio: 2 }
  ];
  const r = await saveBulk({ items, page: 'Channel - videos' });
  assert.deepEqual({ ...r }, { ok: true, done: 1, failed: 1, total: 2, stopped: false });
  const csv = decodeURIComponent(downloads.at(-1).url.split(',').slice(1).join(','));
  assert.match(downloads.at(-1).filename, /_list\.csv$/);
  assert.match(csv, /aaaaaaaaaaa,.*\.jpg/);
  assert.match(csv, /watch\?v=bbbbbbbbbbb,$/);
});

test('channel median: each tab has its own, and it is asked once', async () => {
  const { SCORE_HANDLERS: h, requests } = load(FILES, 'SCORE_HANDLERS', {
    fetch: url => ({ body: url.includes('/shorts') ? cards('shortsLockupViewModel', ['1K', '2K', '3K', '4K', '5K'])
      : url.includes('/streams') ? cards('lockupViewModel', ['10', '20']) : cards('lockupViewModel', ['1M', '2M', '3M', '4M', '5.5M']) })
  });
  assert.equal((await h.median({ path: '@a', tab: 'videos' })).m, 3e6);
  assert.equal((await h.median({ path: '@A' })).m, 3e6);
  assert.equal((await h.median({ path: '@a', tab: 'shorts' })).m, 3000);
  assert.equal((await h.median({ path: '@a', tab: 'streams' })).m, null); // too few to compare with
  assert.equal(requests.length, 3);
  await assert.rejects(h.median({ path: '@a', tab: 'about' }));
});

test('channel median: asks for English, also when the browser is set to another language', async () => {
  const { SCORE_HANDLERS: h } = load(FILES, 'SCORE_HANDLERS', {
    fetch: (url, o) => ({ body: new Headers(o.headers).get('Accept-Language') === 'en' ? cards('lockupViewModel', ['1M', '2M', '3M', '4M', '5M']) : '"lockupViewModel":{"label":"4 juta x ditonton"}' })
  });
  assert.equal((await h.median({ path: '@a' })).m, 3e6);
});

test('channel median: pauses after an error from YouTube', async () => {
  const { SCORE_HANDLERS: h, requests } = load(FILES, 'SCORE_HANDLERS', { fetch: () => ({ status: 429 }) });
  assert.ok((await h.median({ path: '@a' })).wait > 0);
  assert.ok((await h.median({ path: '@b' })).wait > 0);
  assert.equal(requests.length, 1);
});

test('saving from a thumbnail: looks up the details, and never touches an existing note', async () => {
  const pr = { videoDetails: { title: 'Judul', author: 'Channel', channelId: 'UC' + 'x'.repeat(22), viewCount: '1234' } };
  const { LIB_HANDLERS: h, storage } = load(FILES, 'LIB_HANDLERS', {
    fetch: url => url.includes('/watch') ? { body: `<script>var ytInitialPlayerResponse = ${JSON.stringify(pr)};</script>` } : { status: 404 }
  });
  assert.equal((await h.refAdd({ id: 'aaaaaaaaaaa', isShort: false })).updated, false);
  const [r] = storage.local.data.refs;
  assert.deepEqual([r.title, r.channel, r.views, r.note], ['Judul', 'Channel', 1234, '']);
  await h.refNote({ id: 'aaaaaaaaaaa', note: 'bagus' });
  assert.equal((await h.refAdd({ id: 'aaaaaaaaaaa', isShort: false })).updated, true);
  assert.equal(storage.local.data.refs[0].note, 'bagus');
  assert.equal(storage.local.data.refs.length, 1);
});

test('monitor: a new video far above the older ones is an outlier', async () => {
  const now = Date.now(), entry = (id, h, views) => `<entry><yt:videoId>${id.padEnd(11, '_')}</yt:videoId><title>${id}</title>
    <link rel="alternate" href="https://www.youtube.com/watch?v=${id}"/><published>${new Date(now - h * 36e5).toISOString()}</published><media:statistics views="${views}"/></entry>`;
  const { monCheckChannel } = load(FILES, 'monCheckChannel', {
    fetch: () => ({ body: '<title>Ch</title>' + entry('new', 20, 50000) + entry('calm', 30, 9000) + [1, 2, 3, 4].map(i => entry('old' + i, 24 * 10 * i, 10000)).join('') })
  });
  const { found } = await monCheckChannel({ id: 'UC' }, { monHours: 48, monThreshold: 3 }, now);
  assert.deepEqual(Array.from(found, f => [f.title, f.ratio]), [['new', 5]]);
});

test('sync: the newer side wins, and a removal is kept', () => {
  const { syncMerge } = load(FILES, 'syncMerge');
  const m = syncMerge({ refs: { a: { t: 2, d: 'new' }, b: { t: 1, d: 'x' } } }, { refs: { a: { t: 1, d: 'old' }, b: { t: 3, del: true }, c: { t: 1, d: 'c' } } }, 0);
  assert.equal(JSON.stringify(m.refs), JSON.stringify({ a: { t: 2, d: 'new' }, b: { t: 3, del: true }, c: { t: 1, d: 'c' } }));
});
