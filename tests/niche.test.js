const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load');
const FILES = ['views.js', 'monitor.js', 'db.js', 'folders.js', 'library.js', 'score.js', 'niche.js', 'auth.js', 'sync.js', 'background.js'];
const plain = x => JSON.parse(JSON.stringify(x));
const D = 864e5, NOW = 1e12, uc = i => 'UC' + String(i).padStart(22, 'x'), vid = i => String(i).padStart(11, 'v');

const card = (id, ch, views, age, o = {}) => ({ videoRenderer: { videoId: id, title: { runs: [{ text: o.title || 'Title ' + id }] }, ownerText: { runs: [{ text: 'Name', navigationEndpoint: { browseEndpoint: { browseId: ch } } }] },
  ...(views ? { viewCountText: o.live ? { runs: [{ text: views }, { text: ' watching' }] } : { simpleText: views } } : {}), ...(age ? { publishedTimeText: { simpleText: age } } : {}), lengthText: { simpleText: '1:02:03' },
  navigationEndpoint: { commandMetadata: { webCommandMetadata: { url: o.url || '/watch?v=' + id } } } } });
const page = items => `<script>var ytInitialData = ${JSON.stringify({ contents: { x: [{ y: items }] } })};</script>`;

test('search page: normal videos only', () => {
  const { parseSearchPage } = load(FILES, 'parseSearchPage');
  const list = plain(parseSearchPage(page([card(vid(1), uc(1), '1,234,567 views', '2 weeks ago'), card(vid(2), uc(1), 'No views', '5 minutes ago'), card(vid(3), uc(2), '12', '', { live: true }),
    card(vid(4), uc(2), '', ''), card(vid(5), uc(2), '9 views', '1 day ago', { url: '/shorts/' + vid(5) }), card(vid(1), uc(1), '1 view', '1 day ago'), { adSlotRenderer: { z: 1 } }]), NOW));
  assert.deepEqual(list.map(v => [v.id, v.ch, v.views, v.d, v.p]), [[vid(1), uc(1), 1234567, 3723, NOW - 14 * D], [vid(2), uc(1), 0, 3723, Math.round(NOW - 5 / 1440 * D)]]);
  assert.deepEqual(plain(parseSearchPage(page([]))), []);
  assert.equal(parseSearchPage('<html>robot check</html>'), null);
});

const v = (i, ch, views, days, o) => ({ id: vid(i), title: 'T', ch: uc(ch), channel: 'C' + ch, views, d: 60, at: NOW, p: NOW - days * D, in: ['month'], ...o });
const c = (i, subs, med) => ({ id: uc(i), title: 'C' + i, subs, med, n: 30 });

test('report: what counts as a small channel with a hit', () => {
  const { nicheStats } = load(FILES, 'nicheStats');
  const r = { off: [], channels: [c(1, 1000, 2000), c(2, 1000, 100), c(3, 49999, 9000), c(4, 5e6, 1000), c(5, null, 10), c(6, 10, null), c(7, 10, 10)],
    videos: [v(1, 1, 6000, 10), v(2, 2, 4999, 10), v(3, 3, 26900, 10), v(4, 4, 1e6, 10), v(5, 5, 1e5, 10), v(6, 6, 1e5, 10), v(7, 7, 1e5, 400), v(8, 8, 50000, 10)] };
  const s = plain(nicheStats(r));
  // 1: a hit. 2: under 5,000 views. 3: 2.99x. 4: large. 5: subscribers hidden. 6: too few uploads for a median. 7: only an old video. 8: not read.
  assert.deepEqual([s.won, s.small, s.hits.map(h => h.id)], [1, 3, [vid(1)]]);
  assert.equal(s.usual, 2000);
  assert.equal(s.videos.find(x => x.id === vid(8)).ratio, null);
  assert.equal(plain(nicheStats(r, 10000)).small, 2);
  assert.deepEqual([plain(nicheStats({ ...r, off: [uc(1)] })).won, plain(nicheStats({ ...r, off: [uc(1)] })).small], [0, 2]);
  assert.equal(s.data, 'little');
  // Chances: every other upload of small channels in the past year, not the one a search picked, an old one, or one without a date.
  const up = (i, views, days) => [vid(i), views, days ? NOW - days * D : 0], channels = [{ ...c(1, 1000, 2000), t: NOW, ups: [up(1, 6000, 10), up(20, 6000, 30), up(21, 100, 30), up(22, 9e5, 400), up(23, 9e5)] }, { ...c(4, 5e6, 10), t: NOW, ups: [up(30, 1e6, 5)] }];
  const s2 = plain(nicheStats({ off: [], channels, videos: [v(1, 1, 6000, 10), v(20, 1, 6000, 30, { in: ['upload'] }), v(4, 4, 1e6, 10)] }));
  assert.deepEqual([s2.made, s2.tries, s2.won, s2.hits.length, s2.fresh, s2.reach], [1, 2, 1, 2, 2, 0]);
});

test('report: views per day of new videos, share of the biggest three, and how much data there is', () => {
  const { nicheStats } = load(FILES, 'nicheStats');
  const videos = Array.from({ length: 30 }, (_, i) => v(i, i % 20, 1000 * (i + 1), 10)), channels = Array.from({ length: 20 }, (_, i) => c(i, 100, 1000));
  const s = plain(nicheStats({ off: [], videos: [...videos, v(99, 1, 1e9, 3000)], channels }));
  assert.deepEqual([s.fresh, s.freshRate, s.freshRange, s.data], [30, 1550, [1100, 2000], 'little']);
  assert.equal(Math.round(s.top3 * 1000), Math.round((10000 + 30000 + 9000 + 29000 + 8000 + 28000) / 465000 * 1000));
  const none = plain(nicheStats({ off: [], videos: [], channels: [] }));
  assert.deepEqual([none.freshRate, none.usual, none.top3, none.range, none.data], [null, null, null, null, 'little']);
});

test('range: wide with few channels, and never outside 0 to 1', () => {
  const { nicheRange } = load(FILES, 'nicheRange'), r = (k, n) => plain(nicheRange(k, n)).map(x => Math.round(x * 100));
  assert.deepEqual(r(5, 23), [11, 38]);
  assert.deepEqual(r(0, 5), [0, 35]);
  assert.deepEqual(r(5, 5), [65, 100]);
});

test('range of uploads: one channel with many hits makes it wide, and it never changes by itself', () => {
  const { nicheShareRange } = load(FILES, 'nicheShareRange'), r = l => plain(nicheShareRange(l)), wide = ([a, b]) => b - a;
  const even = Array.from({ length: 20 }, () => [2, 20]), one = Array.from({ length: 20 }, (_, i) => [i ? 0 : 40, 20]);
  assert.deepEqual(r(even), [.1, .1]);
  assert.ok(wide(r(one)) > .15);
  assert.deepEqual(r(one), r(one));
  assert.equal(nicheShareRange([[1, 9], [0, 9]]), null);
  assert.deepEqual(r(Array.from({ length: 10 }, () => [0, 30])).map(x => Math.round(x * 100)), [0, 21]);
});

test('one topic: which titles are about it, and the same video found several times', () => {
  const { nicheAbout, nicheUploads, nicheMerge, nicheMedRange } = load(FILES, 'nicheAbout, nicheUploads, nicheMerge, nicheMedRange');
  const yes = (t, q) => nicheAbout(t, q);
  assert.deepEqual([yes('How ancient Romans slept', 'ancient roman history'), yes('My history degree', 'ancient roman history'), yes('Resep Ayam!', 'resep masakan'), yes('Any title', 'the of'), yes('Gromanic', 'roman')], [true, false, true, false, false]);
  const ups = plain(nicheUploads({ id: 'c', title: 'C', med: 2000, up: [{ id: '1', title: 'Roman roads', views: 1 }, { id: '2', title: 'Cats', views: 6000 }, { id: '3', title: 'Cats', views: 5999 }] }, 'roman')).map(v => [v.id, v.in[0]]);
  assert.deepEqual(ups, [['1', 'channel'], ['2', 'upload']]);
  const m = plain(nicheMerge([{ id: 'a', title: 'T', channel: 'C', views: 5, at: 10, p: 4, in: ['week'] }], [{ id: 'a', title: 'T', channel: '', views: 9, at: 20, p: 6, in: ['channel'] }, { id: 'b', at: 1, in: ['any'] }]));
  assert.deepEqual(m, [{ id: 'a', title: 'T', channel: 'C', views: 9, at: 20, p: 4, in: ['week', 'channel'] }, { id: 'b', at: 1, in: ['any'] }]);
  assert.equal(nicheMedRange([1, 2, 3]), null);
});

test('ideas: phrases of 3 channels or more, not the topic, no filler', () => {
  const { nicheIdeas } = load(FILES, 'nicheIdeas');
  const t = (ch, title, rate) => ({ channelId: uc(ch), title, rate });
  const out = plain(nicheIdeas([t(1, 'The Fall of Rome: ancient Rome history', 10), t(2, 'Why the FALL OF ROME happened', 30), t(3, 'Fall of Rome, explained 2,000 years', 20), t(1, '3,000 years', 1), t(2, '1,000 years', 1), t(3, 'Daily life', 1), t(3, 'Daily life', 1), t(3, 'Daily life', 1)], 'ancient rome history'));
  assert.deepEqual(out, [{ text: 'fall of rome', channels: 3, rate: 20 }]);
});

test('reading YouTube: a page without results is asked for once more', async () => {
  let n = 0;
  const x = load(FILES, 'NICHE_HANDLERS', { fetch: () => ({ body: ++n === 1 || n > 2 ? '<script>var ytInitialData = {"responseContext":{}};</script>' : page([card(vid(1), uc(1), '5 views', '1 day ago')]) }) });
  assert.equal((await x.NICHE_HANDLERS.nicheSearch({ q: 'x', when: 'month' })).videos.length, 1);
  await assert.rejects(x.NICHE_HANDLERS.nicheSearch({ q: 'x', when: 'month' }), /page without results/);
  assert.equal(n, 4);
});

test('reading YouTube: without sign-in, a pause after an error, and a limit per hour', async () => {
  let status = 200;
  const seen = [], x = load(FILES, 'NICHE_HANDLERS, NICHE_SEARCH_PER_HOUR', { fetch: (u, o) => { seen.push([u, o.credentials]); return { status, body: page([card(vid(1), uc(1), '5 views', '1 day ago')]) }; } });
  assert.equal((await x.NICHE_HANDLERS.nicheSearch({ q: '  Kopi  Rumahan ', when: 'month' })).videos.length, 1);
  assert.match(seen[0][0], /search_query=kopi\+rumahan&sp=EgQIBBAB/);
  assert.equal(seen[0][1], 'omit');
  await assert.rejects(x.NICHE_HANDLERS.nicheSearch({ q: 'x', when: 'toString' }), /nothing to search/);
  status = 429;
  await assert.rejects(x.NICHE_HANDLERS.nicheSearch({ q: 'x', when: 'week' }), /HTTP 429/);
  status = 200;
  await assert.rejects(x.NICHE_HANDLERS.nicheSearch({ q: 'x', when: 'week' }), /did not answer a moment ago/);
  assert.equal(seen.length, 2);
  await x.storage.session.set({ medPause: 0, nicheSearchLog: Array(x.NICHE_SEARCH_PER_HOUR).fill(Date.now()) });
  await assert.rejects(x.NICHE_HANDLERS.nicheSearch({ q: 'x', when: 'week' }), /enough for this hour/);
});

test('similar: what is searched, and only videos that share a word with the title', () => {
  const { similarQuery, similarRank } = load(FILES, 'similarQuery, similarRank');
  assert.equal(similarQuery('What Romans Did 😱 | #history #fyp (Worse!)'), 'What Romans Did Worse');
  const r = plain(similarRank('What Ancient Romans Did for Fun', [{ id: 1, title: 'A Roman day, ANCIENT style' }, { id: 2, title: 'What did they do' }, { id: 3, title: 'Funny cats' }, { id: 4, title: 'The roman way' }]));
  assert.deepEqual(r.map(v => [v.id, v.alike]), [[1, 2], [3, 1], [4, 1]]);
});

test('keywords: suggestions, questions, and what one search says', () => {
  const { parseSuggest, kwQueries, KW_ASK, kwStats } = load(FILES, 'parseSuggest, kwQueries, KW_ASK, kwStats');
  assert.deepEqual(plain(parseSuggest('window.google.ac.h(["a",[["Rome  Food",0],["caf\\u00e9",0,[512]]],{"q":1}])')), ['rome food', 'café']);
  assert.deepEqual(plain(parseSuggest('<html>')), []);
  assert.deepEqual([kwQueries('rome').length, kwQueries('rome')[0], kwQueries('rome').at(-1)], [34, 'rome', 'rome z']);
  assert.deepEqual(['cara buat roti', 'how rome fell', 'whatever', 'caramel'].map(x => KW_ASK.test(x)), [true, true, false, false]);
  const s = plain(kwStats({ channels: [c(1, 100, 50), c(2, 9e6, 50), c(3, null, 50)], videos: [v(1, 1, 700, 7, { title: 'Roman Foods' }), v(2, 2, 1000, 1, { title: 'Food' }), v(3, 3, 10, 700, { title: 'food of the romans' }), v(4, 4, 10, 1)] }, 'the roman food'));
  assert.deepEqual([s.n, s.read, s.small, s.best, s.named, s.year], [4, 2, 1, 700, 2, 3]);
});
