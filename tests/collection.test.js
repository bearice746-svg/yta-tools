const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load');
const FILES = ['views.js', 'monitor.js', 'db.js', 'folders.js', 'library.js', 'score.js', 'niche.js', 'auth.js', 'sync.js', 'background.js'];
const plain = x => JSON.parse(JSON.stringify(x));
const UC = 'UC' + 'x'.repeat(22), OTHER = 'UC' + 'y'.repeat(22), A = 'aaaaaaaaaaa', B = 'bbbbbbbbbbb', C = 'ccccccccccc', D = 864e5;

const lockup = (id, title, views, age, time) => ({ lockupViewModel: { contentId: id, contentImage: { badge: { text: time } }, metadata: { lockupMetadataViewModel: { title: { content: title },
  metadata: { contentMetadataViewModel: { metadataRows: [{ metadataParts: [{ text: { content: 'x' }, accessibilityLabel: views }, { text: { content: 'y' }, accessibilityLabel: age }] }] } } } } } });
const short = (id, title, views) => ({ shortsLockupViewModel: { entityId: 'shorts-shelf-item-' + id, accessibilityText: `${title}, ${views} - play Short`, overlayMetadata: { primaryText: { content: title }, secondRow: { metadataParts: [{ text: { content: views } }] } } } });
const channelPage = (items, head = '21.5 million subscribers, 1.8K videos') => `<script>var ytInitialData = ${JSON.stringify({
  header: { pageHeaderRenderer: { x: { accessibilityLabel: head } } }, contents: { a: [{ b: items }] },
  metadata: { channelMetadataRenderer: { externalId: UC, title: 'Kanal', vanityChannelUrl: 'http://www.youtube.com/@kanal', avatar: { thumbnails: [{ url: 'https://yt3.googleusercontent.com/a' }] } } }
})};</script>`;

test('channel page: names the channel and lists its uploads', () => {
  const { parseChannelPage } = load(FILES, 'parseChannelPage'), now = 1e12;
  const { channel, videos } = plain(parseChannelPage(channelPage([lockup(A, '5 views ago', '11 million views', '3 weeks ago', '1:02:03'), lockup(B, 'Live', '1,234 views', 'Streamed 2 days ago', '9:59'),
    lockup(C, 'Soon', '12 waiting', '', ''), lockup(A, 'twice', '1 view', '1 day ago', '0:01')]), 'videos', now));
  assert.deepEqual(channel, { id: UC, title: 'Kanal', handle: '@kanal', avatar: 'https://yt3.googleusercontent.com/a', subs: 21.5e6, count: 1800, last: { v: [A, B] }, at: now });
  assert.deepEqual(videos, [{ id: A, k: 'v', title: '5 views ago', ch: UC, views: 11e6, d: 3723, at: now, p: now - 21 * D }, { id: B, k: 'v', title: 'Live', ch: UC, views: 1234, d: 599, at: now, p: now - 2 * D }]);
});

test('channel page: Shorts have no age, a channel with one video, and a page that looks different', () => {
  const { parseChannelPage: parse } = load(FILES, 'parseChannelPage');
  const r = plain(parse(channelPage([short(A, 'Santa', '1.4M views'), short(B, 'None', 'No views')], '6.78 million subscribers, 1 video'), 'shorts', 5));
  assert.deepEqual([r.channel.subs, r.channel.count, r.channel.last], [6.78e6, 1, { s: [A, B] }]);
  assert.deepEqual(r.videos.map(v => [v.views, v.k, 'p' in v]), [[1.4e6, 's', false], [0, 's', false]]);
  assert.equal(parse('<html>', 'videos'), null);
  assert.equal(parse('<script>var ytInitialData = {"contents":{}};</script>', 'videos'), null);
});

test('collection: a later look keeps the best upload date and never loses the title', () => {
  const { dbVideo, dbChannel } = load(FILES, 'dbVideo, dbChannel');
  const v = plain(dbVideo({ id: A, title: 'T', views: 5, p: 100, d: 60, at: 1 }, { id: A, title: '', views: 9, p: 90, d: null, at: 2 }));
  assert.deepEqual(v, { id: A, title: 'T', views: 9, p: 90, d: 60, at: 2 });
  assert.equal(dbVideo({ id: A, title: 'T', p: 80 }, { id: A, title: 'T', p: 90 }).p, 80);
  assert.equal('p' in dbVideo(undefined, { id: A, title: 'T' }), false);
  const c = plain(dbChannel({ id: UC, subs: 7, med: { v: 10 }, last: { v: [A] } }, { id: UC, subs: null, med: { s: 3 }, last: { s: [B] } }));
  assert.deepEqual([c.subs, c.med, c.last], [7, { v: 10, s: 3 }, { v: [A], s: [B] }]);
});

test('collection: score and views per day, and nothing invented when they are unknown', () => {
  const { dbView, dbUploads } = load(FILES, 'dbView, dbUploads'), at = 100 * D;
  const c = { id: UC, title: 'K', subs: 5, med: { v: 100, s: null }, last: { v: ['1', '2', '3', '4', 'gone'] } };
  assert.deepEqual([dbView({ k: 'v', views: 350, at, p: at - 7 * D }, c)].map(v => [v.ratio, v.rate, v.isShort])[0], [3.5, 50, false]);
  assert.deepEqual([dbView({ k: 's', views: 350, at }, c)].map(v => [v.ratio, v.rate, v.isShort])[0], [null, null, true]);
  assert.equal(dbView({ k: 'v', views: 350, at }, undefined).ratio, null);
  const by = new Map([[1, 400], [2, 100], [3, 90], [4, 300]].map(([i, views]) => [String(i), { id: String(i), k: 'v', views, at, p: at - i * 10 * D }]));
  const u = dbUploads(c, by, 'v');
  assert.deepEqual([u.list.map(v => v.id).join(''), u.hits, u.best, Math.round(u.perMonth * 10) / 10], ['4321', 2, 4, 3]);
  assert.equal(dbUploads(c, by, 's'), null);
});

test('explore: filters, and a video whose number is unknown never passes a filter on it', () => {
  const { dbMatch } = load(FILES, 'dbMatch'), now = 100 * D;
  const v = { title: 'Roman Roads', channel: 'Kanal', ratio: 3, rate: 1000, subs: 49999, published: now - 30 * D, isShort: false };
  const none = { title: 'x', channel: 'y', ratio: null, rate: null, subs: null, published: null, isShort: true };
  for (const [f, a, b] of [[{}, true, true], [{ score: 3 }, true, false], [{ score: 3.1 }, false, false], [{ rate: 1000 }, true, false], [{ subs: 50000 }, true, false], [{ subs: 49999 }, false, false],
    [{ age: 30 }, true, false], [{ age: 29 }, false, false], [{ type: 'short' }, false, true], [{ type: 'video' }, true, false], [{ q: 'ROMAN' }, true, false], [{ q: 'kanal' }, true, false]])
    assert.deepEqual([dbMatch(v, f, now), dbMatch(none, f, now)].map(Boolean), [a, b], JSON.stringify(f));
});

test('median: also tells which channel it is, and private windows and "off" collect nothing', async () => {
  const added = [], body = channelPage([1, 2, 3, 4, 5].map(i => lockup(String(i).repeat(11), 'V' + i, i + 'K views', '1 day ago', '1:00')));
  const x = load(FILES, '{ h: SCORE_HANDLERS, stub: f => { dbAdd = f; } }'.slice(2, -2), { fetch: () => ({ body }) });
  x.stub(async (videos, channel) => { added.push([videos.length, channel && plain(channel.med)]); });
  assert.deepEqual(plain(await x.h.median({ path: '@a' }, { tab: { incognito: true } })).id, UC);
  assert.equal(added.length, 0);
  await x.h.median({ path: '@b' }, { tab: {} });
  assert.deepEqual(added, [[5, { v: 3000 }]]);
  const card = { id: A, path: '@B', tab: 'videos', title: 'Lama', views: 9000, days: 400, d: 61 };
  assert.equal((await x.h.seen({ items: [card, { ...card, path: '@unknown' }, { ...card, id: 'x' }, { ...card, tab: 'about' }, null] }, {})).added, 1);
  assert.equal((await x.h.seen({ items: [card] }, { tab: { incognito: true } })).added, 0);
  await x.storage.sync.set({ collect: false });
  assert.equal((await x.h.seen({ items: [card] }, {})).added, 0);
  assert.equal(added.length, 2);
});

test('channels in the library: saved once, share folders with videos, sync and restore', async () => {
  const x = load(FILES, 'h: LIB_HANDLERS, syncReadLocal, syncParse'), { h, storage } = x, data = storage.local.data;
  const info = { title: 'Kanal', handle: '@kanal', avatar: 'https://a', subs: 5 };
  await storage.local.set({ refs: [{ id: A, note: '', folders: ['Ide'] }], refNow: { [A]: { v: 1 } } });
  assert.equal((await h.chanSave({ id: UC, info })).updated, false);
  assert.equal((await h.chanSave({ id: UC, info })).updated, true);
  await assert.rejects(h.chanSave({ id: A, info }));
  await h.refFolders({ ids: [UC], add: ['ide'] });
  await h.refNote({ id: UC, note: 'n' });
  assert.deepEqual([data.chans.length, data.chans[0].folders, data.chans[0].note], [1, ['Ide'], 'n']);
  await h.folderRename({ from: 'IDE', to: 'Baru' });
  assert.deepEqual([data.refs[0].folders, data.chans[0].folders], [['Baru'], ['Baru']]);
  const local = plain((await x.syncReadLocal()).data);
  assert.equal(local.chans[UC].title, 'Kanal');
  const back = plain(x.syncParse(JSON.stringify({ app: 'yta-tools', format: 1, data: { chans: { [UC]: { t: 1, d: local.chans[UC] }, bad: { t: 1, d: { id: 'bad' } } } } })));
  assert.deepEqual(Object.keys(back.chans), [UC]);
  await h.restore({ data: { chans: [{ ...data.chans[0], id: OTHER, avatar: 'javascript:x' }, { id: 'no' }], refs: [{ id: B, title: 'b', status: 'made', channelId: UC }, { id: C, title: 'c', status: 'hacked' }], settings: { dim: 0 } } });
  assert.deepEqual(data.chans.map(c => [c.id, c.avatar]).sort(), [[UC, 'https://a'], [OTHER, '']]);
  assert.deepEqual(data.refs.filter(r => r.id !== A).map(r => [r.id, r.status, r.channelId]).sort(), [[B, 'made', UC], [C, undefined, undefined]]);
  await h.refStatus({ ids: [A], status: 'planned' });
  await assert.rejects(h.refStatus({ ids: [A], status: 'x' }));
  assert.equal(data.refs.find(r => r.id === A).status, 'planned');
  await h.refRemove({ ids: [A, UC] });
  assert.deepEqual([data.refs.some(r => r.id === A), data.chans.length, data.refNow], [false, 1, {}]);
});

test('views now: kept apart from the saved video, so a look-up is not an edit', async () => {
  const page = `<script>"originalViewCount":"900" "channelId":"${UC}" "publishDate":"2026-12-01T10:00:00-08:00"</script>`;
  const { h, storage } = load(FILES, 'h: LIB_HANDLERS', { fetch: () => ({ body: page }) });
  const ref = { id: A, views: 100, note: 'n', published: 5 };
  await storage.local.set({ refs: [ref] });
  await h.refCheck({ ids: [A] });
  assert.deepEqual(storage.local.data.refs, [ref]);
  assert.deepEqual([storage.local.data.refNow[A].v, storage.local.data.refNow[A].ch], [900, UC]);
});

test('a file written by an older version, without saved channels, deletes none of them', () => {
  const { syncMerge, syncParse, syncLive, syncStamp } = load(FILES, 'syncMerge, syncParse, syncLive, syncStamp');
  const id = 'UC' + 'x'.repeat(22), empty = { refs: {}, refimg: {}, watch: {}, hits: {}, settings: {}, mock: {} }, mine = {};
  syncStamp(mine, { ...empty, chans: { [id]: { id, title: 'K' } } }, 10);
  const old = syncParse(JSON.stringify({ app: 'yta-tools', format: 1, data: empty }));
  for (const merged of [syncMerge(old, mine, 0), syncMerge(mine, old, 0)]) assert.equal(syncLive(merged).chans[id]?.title, 'K');
});
