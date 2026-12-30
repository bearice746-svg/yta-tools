const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load');
const FILES = ['views.js', 'monitor.js', 'db.js', 'folders.js', 'library.js', 'score.js', 'niche.js', 'auth.js', 'sync.js', 'background.js'];
const A = 'aaaaaaaaaaa', B = 'bbbbbbbbbbb', C = 'ccccccccccc';

async function library() {
  const x = load(FILES, 'LIB_HANDLERS, syncStamp, syncReadLocal, folderList, folderName');
  // C was saved by a version without folders.
  await x.storage.local.set({ refs: [{ id: A, title: 'A', note: 'n', folders: ['Ide'] }, { id: B, title: 'B', note: '', folders: [] }, { id: C, title: 'C', note: '' }], ['refimg:' + A]: 'x', ['refimg:' + B]: 'x' });
  const folders = () => Object.fromEntries(x.storage.local.data.refs.map(r => [r.title, r.folders]));
  return { ...x, h: x.LIB_HANDLERS, folders };
}

test('add to several folders, also videos saved before folders existed', async () => {
  const { h, folders } = await library();
  await h.refFolders({ ids: [A, C], add: ['  Thumbnail   bagus '] });
  assert.deepEqual(folders(), { A: ['Ide', 'Thumbnail bagus'], B: [], C: ['Thumbnail bagus'] });
});

test('upper and lower case are the same folder', async () => {
  const { h, folders, folderList, storage } = await library();
  await h.refFolders({ ids: [A, B], add: ['IDE'] });
  assert.deepEqual(folders(), { A: ['Ide'], B: ['Ide'], C: undefined });
  assert.equal(JSON.stringify(folderList(storage.local.data.refs)), '[{"name":"Ide","count":2}]');
});

test('move: out of one folder, into another; the note stays', async () => {
  const { h, folders, storage } = await library();
  await h.refFolders({ ids: [A], add: ['Januari'], remove: ['ide'] });
  assert.deepEqual(folders().A, ['Januari']);
  assert.equal(storage.local.data.refs[0].note, 'n');
});

test('rename, join, and delete a folder without losing videos', async () => {
  const { h, folders, storage } = await library();
  await h.folderRename({ from: 'Ide', to: 'IDE' });
  assert.deepEqual(folders().A, ['IDE']);
  await h.refFolders({ ids: [A, B], add: ['Dua'] });
  await h.folderRename({ from: 'IDE', to: 'dua' });
  assert.deepEqual(folders(), { A: ['Dua'], B: ['Dua'], C: undefined });
  await h.folderRename({ from: 'Dua', to: '' });
  assert.deepEqual(folders(), { A: [], B: [], C: undefined });
  assert.equal(storage.local.data.refs.length, 3);
});

test('remove several videos with their images', async () => {
  const { h, storage } = await library();
  await h.refRemove({ ids: [A, B] });
  assert.deepEqual(storage.local.data.refs.map(r => r.id), [C]);
  assert.deepEqual(Object.keys(storage.local.data), ['refs']);
});

test('a folder change is synced, and only for the video that changed', async () => {
  const { h, syncStamp, syncReadLocal } = await library();
  const shadow = {};
  syncStamp(shadow, (await syncReadLocal()).data, 1);
  await h.refFolders({ ids: [B], add: ['Baru'] });
  syncStamp(shadow, (await syncReadLocal()).data, 2);
  assert.deepEqual([A, B, C].map(id => shadow.refs[id].t), [1, 2, 1]);
});

test('restore keeps folders and drops anything that is not a name', async () => {
  const { h, storage } = await library();
  const id = 'ddddddddddd';
  await h.restore({ data: { refs: [{ id, title: 'D', savedAt: 1, folders: ['Ide', 'ide', 5, '', null, 'x'.repeat(99)] }, { id: A, title: 'A', folders: ['Lain'] }] } });
  const get = i => storage.local.data.refs.find(r => r.id === i).folders;
  assert.deepEqual(get(id), ['Ide', 'x'.repeat(40)]);
  assert.deepEqual(get(A), ['Ide']); // what is already here wins
});
