// YTA Tools: library folders. A folder is just a name on each saved video or channel (refs[].folders, chans[].folders),
// so each can be in several folders, and a folder is there as long as something is in it. Used by the background, Studio, and content.js.

// Upper and lower case count as the same folder.
function folderKey(name) { return name.toLowerCase(); }
function folderName(s) { return Array.from(String(s ?? '').replace(/\s+/g, ' ').trim()).slice(0, 40).join('').trim(); }
function foldersOf(ref) { return Array.isArray(ref?.folders) ? ref.folders.filter(f => typeof f === 'string' && f) : []; }
function inFolder(ref, name) { return foldersOf(ref).some(f => folderKey(f) === folderKey(name)); }

// Every folder with the number of things in it. refs are newest first, so recently used folders come first.
function folderList(refs) {
  const all = new Map();
  for (const r of refs) for (const f of foldersOf(r)) {
    const x = all.get(folderKey(f));
    if (x) x.count++; else all.set(folderKey(f), { name: f, count: 1 });
  }
  return [...all.values()];
}

// The folders of one video after a change. known = folderList(), to keep the spelling a folder already has.
function folderChange(ref, add, remove, known) {
  const out = new Map(foldersOf(ref).map(f => [folderKey(f), f]));
  for (const f of remove) out.delete(folderKey(f));
  for (const f of add) if (!out.has(folderKey(f))) out.set(folderKey(f), known.find(k => folderKey(k.name) === folderKey(f))?.name || f);
  return [...out.values()].slice(0, 50);
}
