const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load');
const FILES = ['views.js', 'monitor.js', 'db.js', 'folders.js', 'library.js', 'score.js', 'niche.js', 'auth.js', 'sync.js', 'background.js'];
const A = 'aaaaaaaaaaa', B = 'bbbbbbbbbbb', C = 'ccccccccccc';
const DAY = '2026-12-01T10:00:00-08:00';

const page = (id, mf = { publishDate: DAY }) => `<script>var ytInitialPlayerResponse = ${JSON.stringify({
  playabilityStatus: { status: 'OK' }, videoDetails: { title: 'Judul ' + id, author: 'Channel', channelId: 'UC' + 'x'.repeat(22), viewCount: '1234' },
  microformat: { playerMicroformatRenderer: mf }
})};</script>`;
const lib = fetch => { const x = load(FILES, 'LIB_HANDLERS', { fetch }); return { ...x, h: x.LIB_HANDLERS, refs: () => x.storage.local.data.refs || [] }; };
const youtube = url => url.includes('/watch') ? { body: page(url.match(/v=([\w-]{11})/)[1]) } : { status: 404 };

test('add by link: every kind of video link, and the folder', async () => {
  const { h, refs } = lib(youtube);
  assert.equal((await h.refLink({ link: ` https://youtu.be/${A}?t=3 `, folder: ' Ide ' })).id, A);
  await h.refLink({ link: `youtube.com/shorts/${B}`, folder: 'ide' });
  await h.refLink({ link: C });
  assert.deepEqual(refs().map(r => [r.id, r.isShort, r.folders]), [[C, false, undefined], [B, true, ['Ide']], [A, false, ['Ide']]]);
  assert.equal(refs()[2].published, Date.parse(DAY));
});

test('add by link: an already saved video only gets the folder', async () => {
  const { h, refs } = lib(youtube);
  await h.refLink({ link: A });
  await h.refNote({ id: A, note: 'bagus' });
  assert.equal((await h.refLink({ link: `https://www.youtube.com/watch?v=${A}`, folder: 'Ide' })).updated, true);
  assert.deepEqual(refs().map(r => [r.note, r.folders]), [['bagus', ['Ide']]]);
});

test('add by link: refuses anything that is not a YouTube video', async () => {
  const { h, refs } = lib(() => ({ status: 404 }));
  for (const link of ['', 'halo', `https://example.com/watch?v=${A}`, `https://notyoutube.com/watch?v=${A}`, 'https://www.youtube.com/@mkbhd', 'https://', A]) await assert.rejects(h.refLink({ link }), link);
  assert.equal(refs().length, 0);
});

test('upload dates of older saves: filled in once, a removed video is not asked again', async () => {
  const gone = '<script>var ytInitialPlayerResponse = {"playabilityStatus":{"status":"ERROR","reason":"Video unavailable"}};</script>';
  const { h, refs, storage } = lib(url => url.includes(B) ? { body: gone } : youtube(url));
  await storage.local.set({ refs: [{ id: A, note: 'n' }, { id: B }, { id: C, published: 5 }] });
  assert.equal((await h.refCheck({ ids: [A, B, C] })).stopped, false);
  assert.deepEqual(refs(), [{ id: A, note: 'n', published: Date.parse(DAY) }, { id: B, published: null }, { id: C, published: 5 }]);
});

test('upload dates: stops when YouTube refuses, and leaves the rest for later', async () => {
  const { h, refs, storage, requests } = lib(() => ({ body: '<script>var ytInitialPlayerResponse = {"playabilityStatus":{"status":"LOGIN_REQUIRED"}};</script>' }));
  await storage.local.set({ refs: [{ id: A }, { id: B }] });
  assert.equal((await h.refCheck({ ids: [A, B] })).stopped, true);
  assert.deepEqual(refs(), [{ id: A }, { id: B }]);
  assert.equal(requests.length, 1);
});

test('restore keeps upload dates, and an old backup leaves them to be looked up', async () => {
  const { h, refs } = lib();
  await h.restore({ data: { refs: [{ id: A, title: 'A', savedAt: 2, published: 5 }, { id: B, title: 'B', savedAt: 1 }], settings: { theme: 'light' } } });
  assert.deepEqual(refs().map(r => ['published' in r, r.published]), [[true, 5], [false, undefined]]);
});

test('undo a removal: everything comes back in its old place, and only what was removed is touched', async () => {
  const { h, storage } = lib();
  const before = {
    refs: [{ id: A, savedAt: 3 }, { id: B, savedAt: 2, note: 'n', folders: ['Ide'], status: 'made', ratio: 4 }, { id: C, savedAt: 1 }],
    refNow: { [A]: { v: 1, t: 1 }, [B]: { v: 9, t: 2 } }
  };
  await storage.local.set({ ...before, ['refimg:' + B]: 'x' });
  const { removed } = await h.refRemove({ ids: [B] });
  assert.deepEqual(storage.local.data, { refs: [before.refs[0], before.refs[2]], refNow: { [A]: { v: 1, t: 1 } } });
  await h.refPutBack({ removed });
  assert.deepEqual(storage.local.data, before);
});

test('undo a removal: a video saved again in the meantime stays as it is now', async () => {
  const { h, refs, storage } = lib();
  await storage.local.set({ refs: [{ id: A, savedAt: 1, note: 'old' }, { id: B, savedAt: 0 }] });
  const { removed } = await h.refRemove({ ids: [A, B] });
  await storage.local.set({ refs: [{ id: A, savedAt: 5, note: 'new' }] });
  await h.refPutBack({ removed });
  assert.deepEqual(refs(), [{ id: A, savedAt: 5, note: 'new' }, { id: B, savedAt: 0 }]);
});
