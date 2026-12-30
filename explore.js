// YTA Studio: Seen on YouTube (the collection of db.js) and the page of one channel. Loaded after studio.js, which owns the shared parts.

let exVideos = new Map(), exChannels = new Map(); // id -> video as shown (dbView), id -> channel
let exRaw = new Map(), exFacts = new Map();       // id -> video as stored, channel id -> what its latest uploads say
let watched = new Set();                          // ids of monitored channels

const channelUrl = c => 'https://www.youtube.com/' + (c.handle ? encodeURI(c.handle) : 'channel/' + c.id);
const KIND_NAME = { v: 'Videos', s: 'Shorts', l: 'Live' }, KIND_TAB = { v: 'videos', s: 'shorts', l: 'streams' };
// The kind a channel is judged by in tables: its videos, unless only its Shorts were read or it has too few videos.
const mainKind = c => c.med?.v || !c.med?.s ? 'v' : 's';

async function readCollection() {
  let all = { videos: [], channels: [] };
  try { all = await dbAll(); } catch (e) { status($('exStatus'), 'The collection could not be read: ' + e.message, true); }
  const { watch = [] } = await chrome.storage.local.get('watch');
  watched = new Set(watch.map(c => c.id));
  exChannels = new Map(all.channels.map(c => [c.id, c]));
  exRaw = new Map(all.videos.map(v => [v.id, v]));
  exVideos = new Map(all.videos.map(v => [v.id, dbView(v, exChannels.get(v.ch))]));
  exFacts = new Map(all.channels.map(c => [c.id, dbUploads(c, exRaw, mainKind(c))]));
}
const saveSeen = id => {
  const v = exVideos.get(id);
  return v ? send({ type: 'refAdd', id, isShort: v.isShort, info: { title: v.title, channel: v.channel, channelId: v.channelId, views: v.views, ratio: v.ratio } })
    : Promise.resolve({ ok: false, error: 'this video is no longer in the collection' });
};
// Saved, monitored, or collected something: show it on the page that is open.
function renderSeen() { if (tab === 'explore') renderExplore(); else if (tab === 'channel') renderChannel(); else if (tab === 'niche') renderNiche(); else if (tab === 'similar') renderSimilar(); else if (tab === 'keywords') renderKeywords(); }

// ================= EXPLORE =================
const EX_PAGE = 60;
const EX_SETS = { '': {}, small: { exScore: '3', exSubs: '50000' }, fresh: { exScore: '2', exRate: '1000', exAge: '30' } };
const EX_FILTERS = ['exScore', 'exRate', 'exSubs', 'exAge', 'exType'];
let exKind = 'videos', exLimit = EX_PAGE, exTable = localStorage.getItem('yta-ex-table') === '1', chanSort = 'hits';

async function openExplore() { await readCollection(); renderExplore(); }

const seenCard = v => videoCard(v, { save: true, lines: [esc(v.channel) + (v.subs != null ? ` · ${short(v.subs)} subs` : ''), `${short(v.views)} views${v.published ? ' · ' + ago(v.published) : ''}`] });
const saveButton = id => isSaved(id) ? '<span class="hint">Saved</span>' : `<button class="small" data-savechan="${id}">Save</button>`;

function videoTable(list, sort) {
  const th = (key, name) => `<th class="n"><button data-sort="${key}" class="${sort === key ? 'on' : ''}">${name}${sort === key ? (key === 'subs' ? ' ↑' : ' ↓') : ''}</button></th>`;
  return `<div class="tablebox"><table class="list"><thead><tr><th>Video</th>${th('ratio', 'Score')}${th('rate', 'Views/day')}${th('views', 'Views')}${th('subs', 'Subscribers')}${th('published', 'Uploaded')}<th></th></tr></thead><tbody>${list.map(v => `<tr data-id="${v.id}">
    <td><a class="vlink cell" href="${videoUrl(v)}" target="_blank">${picture(v)}<span>${esc(v.title)}<small>${esc(v.channel)}</small></span></a></td>
    <td class="n">${v.ratio != null ? pills(v.ratio) : '–'}</td><td class="n">${v.rate != null ? short(v.rate) : '–'}</td><td class="n">${short(v.views)}</td><td class="n">${v.subs != null ? short(v.subs) : '–'}</td><td class="n">${v.published ? ago(v.published) : '–'}</td>
    <td class="n">${isSaved(v.id) ? '<span class="hint">Saved</span>' : `<button class="small" data-save="${v.id}">Save</button>`}</td></tr>`).join('')}</tbody></table></div>`;
}

// Channels with what their latest uploads say. Used by Explore and the library; numbers not read yet are "–".
const chanValue = (c, key) => ({ subs: c.subs, med: c.med?.[mainKind(c)], ...exFacts.get(c.id) })[key] ?? -1;
function channelTable(list, save = true) {
  const th = (key, name, tip) => `<th class="n"><button data-chansort="${key}" class="${chanSort === key ? 'on' : ''}" title="${tip}">${name}${chanSort === key ? ' ↓' : ''}</button></th>`;
  return `<div class="tablebox"><table class="list"><thead><tr><th>Channel</th>${th('hits', 'Hits 3x+', 'Of its latest uploads, how many reached 3x its median')}${th('best', 'Best score', 'The best of its latest uploads')}${th('subs', 'Subscribers', '')}${th('med', 'Median views', 'Of its latest uploads')}${th('perMonth', 'Uploads/month', 'Estimated from its latest uploads')}<th>Latest uploads</th>${save ? '<th></th>' : ''}</tr></thead><tbody>${
    [...list].sort((a, b) => chanValue(b, chanSort) - chanValue(a, chanSort)).map(c => {
      const f = exFacts.get(c.id), last = f?.list || [], max = Math.max(1, ...last.map(v => v.views)), med = c.med?.[mainKind(c)];
      return `<tr><td><a class="cell" href="#channel/${c.id}">${avatar(c)}<span>${esc(c.title)}<small>${esc(c.handle || '')}${mainKind(c) === 's' ? ' · Shorts' : ''}</small></span></a></td>
        <td class="n">${f && med ? `<b>${f.hits}</b> of ${f.list.length}` : '–'}</td><td class="n">${f?.best ? pills(f.best) : '–'}</td><td class="n">${c.subs != null ? short(c.subs) : '–'}</td><td class="n">${med ? short(med) : '–'}</td>
        <td class="n">${f?.perMonth ? perMonth(f.perMonth) : '–'}</td><td><span class="spark" aria-hidden="true">${last.map(v => `<u class="${v.ratio >= 3 ? 'h' : ''}" style="height:${Math.max(4, v.views / max * 100)}%"></u>`).join('')}</span></td>${save ? `<td class="n">${saveButton(c.id)}</td>` : ''}</tr>`;
    }).join('')}</tbody></table></div>`;
}
const perMonth = n => n < 1 ? '<1' : String(Math.round(n));

function exFilter() {
  const n = id => +$(id).value || 0;
  return { score: n('exScore'), rate: n('exRate'), subs: n('exSubs'), age: n('exAge'), type: $('exType').value, q: $('exSearch').value.trim() };
}
function renderExplore() {
  const f = exFilter(), isV = exKind === 'videos', sort = $('exSort').value;
  for (const b of $('exKinds').querySelectorAll('button')) b.classList.toggle('on', b.dataset.kind === exKind);
  for (const id of ['exSets', 'exScore', 'exRate', 'exAge', 'exType', 'exSort', 'exView']) $(id).hidden = !isV;
  for (const b of $('exSets').children) b.classList.toggle('on', EX_FILTERS.every(id => $(id).value === (EX_SETS[b.dataset.set][id] || '')));
  $('exView').innerHTML = ytaIcon(exTable ? 'cards' : 'rows');
  $('exView').title = $('exView').ariaLabel = exTable ? 'Show as cards' : 'Show as a table';
  markFilters();

  let list;
  if (isV) {
    const val = v => v[sort] ?? (sort === 'subs' ? Infinity : -1);
    list = [...exVideos.values()].filter(v => dbMatch(v, f)).sort((a, b) => sort === 'subs' ? val(a) - val(b) || (b.ratio ?? -1) - (a.ratio ?? -1) : val(b) - val(a));
  } else {
    const q = f.q.toLowerCase();
    list = [...exChannels.values()].filter(c => (!f.subs || (c.subs != null && c.subs < f.subs)) && (!q || `${c.title}\n${c.handle}`.toLowerCase().includes(q)))
      .sort((a, b) => chanValue(b, chanSort) - chanValue(a, chanSort));
  }
  const shown = list.slice(0, exLimit), total = isV ? exVideos.size : exChannels.size, name = isV ? videos : channels;
  $('exCount').textContent = !total ? '' : list.length === total ? name(total) : `${fmt(list.length)} of ${name(total)}`;
  $('exList').innerHTML = shown.length ? (isV ? (exTable ? videoTable(shown, sort) : `<div class="grid">${shown.map(seenCard).join('')}</div>`) : channelTable(shown))
    : `<p class="empty">${total ? 'Nothing matches these filters.' : 'Nothing collected yet. Browse YouTube as usual: when a video gets its outlier badge, it and the latest uploads of its channel show up here.'}</p>`;
  $('exMore').hidden = list.length <= exLimit;
  $('exMore').textContent = `Show more (${fmt(list.length - shown.length)} left)`;
  renderSelection();
}
const exReset = () => { exLimit = EX_PAGE; renderExplore(); };
$('exSearch').oninput = exReset;
for (const id of [...EX_FILTERS, 'exSort']) $(id).onchange = exReset;
$('exKinds').onclick = e => { const b = e.target.closest('button'); if (b) { exKind = b.dataset.kind; closeDetail(); exReset(); } };
$('exSets').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  for (const id of EX_FILTERS) $(id).value = EX_SETS[b.dataset.set][id] || '';
  exReset();
};
$('exView').onclick = () => { exTable = !exTable; localStorage.setItem('yta-ex-table', exTable ? '1' : '0'); renderExplore(); };
$('exMore').onclick = () => { exLimit += EX_PAGE; renderExplore(); };
// Buttons in the tables, wherever they are.
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-sort], [data-chansort], [data-savechan]');
  if (!b) return;
  if (b.dataset.sort) { $('exSort').value = b.dataset.sort; return exReset(); }
  if (b.dataset.chansort) { chanSort = b.dataset.chansort; return tab === 'library' ? renderLibrary() : renderSeen(); }
  b.disabled = true;
  const r = await send({ type: 'chanSave', id: b.dataset.savechan });
  b.disabled = false;
  if (!r?.ok) alert('Not saved: ' + (r?.error || 'reload the extension'));
});
// Back from a YouTube tab: show what was collected there.
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !['explore', 'channel', 'library'].includes(tab)) return;
  const before = exRaw.size + ' ' + exChannels.size;
  await readCollection();
  if (before !== exRaw.size + ' ' + exChannels.size) tab === 'library' ? renderLibrary() : renderSeen();
});

// ================= ONE CHANNEL =================
let chKind = 'v', chSort = 'ratio', chBusy = '';
function chanSay(text, err) { const el = $('chStatus'); if (el) status(el, text, err); }

async function openChannel() {
  chKind = ''; chSort = 'ratio';
  const id = channelId;
  $('tab-channel').replaceChildren();
  await readCollection();
  if (id !== channelId || tab !== 'channel') return;
  const c = exChannels.get(id);
  chKind = c ? mainKind(c) : 'v';
  renderChannel();
  if (!c?.last?.[chKind]) readChannel(chKind);
}
// Reads one tab of the channel from YouTube.
async function readChannel(kind) {
  const id = channelId;
  if (chBusy) return;
  chBusy = id;
  renderChannel();
  chanSay(`Reading its latest ${KIND_NAME[kind].toLowerCase()} from YouTube...`);
  const r = await send({ type: 'channelRead', id, tab: KIND_TAB[kind] });
  chBusy = '';
  await readCollection();
  if (id !== channelId || tab !== 'channel') return;
  renderChannel();
  chanSay(!r?.ok ? 'Not read: ' + (r?.error || 'reload the extension') : exChannels.get(id)?.last?.[kind] ? '' : 'This channel could not be read. It may be gone.', !r?.ok || !exChannels.get(id)?.last?.[kind]);
}

function renderChannel() {
  const id = channelId, saved = chans.find(c => c.id === id), c = { id, title: 'Channel', ...saved, ...exChannels.get(id) };
  const box = $('tab-channel'), up = dbUploads(c, exRaw, chKind), med = c.med?.[chKind], n = up?.list.length || 0;
  const said = $('chStatus'), old = said && box.dataset.id === id ? [said.textContent, said.classList.contains('err')] : ['', false];
  const typing = document.activeElement?.id === 'chNote' ? document.activeElement.selectionStart : null;
  const tile = (value, name) => `<div><b>${value}</b><span>${name}</span></div>`;
  const list = [...exVideos.values()].filter(v => v.channelId === id && exRaw.get(v.id).k === chKind).sort((a, b) => (b[chSort] ?? -1) - (a[chSort] ?? -1));
  const what = KIND_NAME[chKind] === 'Live' ? 'live streams' : KIND_NAME[chKind] === 'Shorts' ? 'Shorts' : 'videos';
  const back = { niche: 'Niche finder', similar: 'Similar videos', keywords: 'Keywords', explore: 'Seen on YouTube', library: 'Library', monitor: 'Channel monitor' }[cameFrom] || 'Library';
  box.dataset.id = id;
  box.innerHTML = `<div class="crumb"><a href="${back === 'Library' ? '#library' : cameLink}">${back}</a> / ${esc(c.title)}</div>
    <div class="chead">${avatar(c)}<div><h1>${esc(c.title)}</h1><span class="vsub">${[esc(c.handle || ''), c.count != null && `${short(c.count)} uploads`, c.at && `read ${ago(c.at)}`].filter(Boolean).join(' · ')}</span></div>
      <button data-ch="save" class="${saved ? '' : 'pri'}">${saved ? 'Remove from library' : 'Save channel'}</button><button data-ch="monitor">${watched.has(id) ? 'Stop monitoring' : 'Monitor'}</button>
      <button data-ch="read" ${chBusy ? 'disabled' : ''}>Refresh</button><a class="btn" href="${channelUrl(c)}/videos" target="_blank">Open on YouTube</a></div>
    <div id="chStatus" class="status"></div>
    <div class="tabs" id="chKinds">${Object.entries(KIND_NAME).map(([k, name]) => `<button data-kind="${k}" class="${k === chKind ? 'on' : ''}">${name}</button>`).join('')}</div>
    <div class="tiles four">${tile(c.subs != null ? short(c.subs) : '–', 'Subscribers')}${tile(med ? short(med) : '–', 'Median views')}${tile(up && med ? `${up.hits} of ${n}` : '–', 'Uploads at 3x or more')}${tile(up?.perMonth ? perMonth(up.perMonth) : '–', 'Uploads per month')}</div>
    ${n ? `<section class="card"><h3>${!med ? `Its latest ${n} ${what}` : up.hits ? `${up.hits} of its latest ${n} ${what} reached 3x or more` : `None of its latest ${n} ${what} reached 3x`}</h3>
      <p class="hint">Views, oldest to newest.${med ? ` The dashed line is the median, ${short(med)}.` + ' The coloured bars reached 3x the median or more.' : ' Too few uploads for a median.'} Click a bar for the details.</p><div class="plot" id="plot"></div></section>` : up ? `<p class="empty">This channel has no ${what}.</p>` : ''}
    ${saved ? `<section class="card"><h3>In your library</h3>${folderChips(saved, 'chFolder')}<textarea id="chNote" rows="2" placeholder="Why is it interesting?" aria-label="Note">${esc(typed?.id === id ? typed.note : saved.note)}</textarea></section>` : ''}
    ${list.length ? `<div class="bar"><b>${videos(list.length).replace(/videos?$/, what)} collected</b><span class="grow"></span><select id="chSort" aria-label="Sort"><option value="ratio">Highest score</option><option value="rate">Most views per day</option><option value="views">Most views</option><option value="published">Newest upload</option></select></div>
    <div class="grid">${list.slice(0, EX_PAGE).map(seenCard).join('')}</div>` : ''}`;
  status($('chStatus'), ...old);
  if ($('chSort')) $('chSort').value = chSort;
  if (typing != null && $('chNote')) { $('chNote').focus(); $('chNote').setSelectionRange(typing, typing); }
  drawPlot(up?.list || [], med);
  renderSelection();
}

// One bar per upload. With a median the scale is in "x median", otherwise only the bars are drawn.
function drawPlot(list, med) {
  const box = $('plot');
  if (!box || !box.clientWidth) return;
  const W = box.clientWidth, H = 240, left = med ? 44 : 0, bottom = 24, top = med ? 22 : 14, unit = med || Math.max(1, ...list.map(v => v.views));
  const max = Math.max(1.2, ...list.map(v => v.views / unit)) * 1.05, w = (W - left) / list.length, y = r => top + (H - bottom - top) * (1 - r / max);
  const step = [1, 2, 3, 5, 10, 20, 50, 100, 200, 500, 1000].find(s => max / s <= 5) || Math.ceil(max / 5);
  let grid = '';
  if (med) for (let r = step; r < max; r += step) grid += `<line x1="${left}" x2="${W}" y1="${y(r)}" y2="${y(r)}"/><text x="${left - 8}" y="${y(r) + 4}" text-anchor="end">${r}x</text>`;
  const age = v => v?.published ? ago(v.published) : '', bw = Math.max(2, Math.min(22, w - 2));
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="Views of the latest uploads">${grid}<line x1="${left}" x2="${W}" y1="${H - bottom}" y2="${H - bottom}"/>${list.map((v, i) => {
    const x = left + i * w, r = v.views / unit;
    return `<g tabindex="0" role="button" data-i="${i}" aria-label="${esc(v.title)}, ${short(v.views)} views${v.ratio != null ? ', ' + ratioText(v.ratio) : ''}"><rect class="hit" x="${x}" y="0" width="${w}" height="${H - bottom}"/><rect class="b ${v.ratio >= 3 ? 'h' : ''}" x="${x + (w - bw) / 2}" y="${Math.min(y(r), H - bottom - 2)}" width="${bw}" height="${Math.max(2, H - bottom - y(r))}" rx="2"/>${v.ratio >= 3 && w > 26 ? `<text class="v" x="${x + w / 2}" y="${Math.max(12, y(r) - 6)}" text-anchor="middle">${ratioText(v.ratio)}</text>` : ''}</g>`;
  }).join('')}${med ? `<line class="m" x1="${left}" x2="${W}" y1="${y(1)}" y2="${y(1)}"/>` : ''}
    <text x="${left}" y="${H - 6}">${age(list[0]) || 'oldest'}</text><text x="${W}" y="${H - 6}" text-anchor="end">${age(list.at(-1)) || 'newest'}</text></svg><div class="tip" hidden></div>`;
  const tip = box.querySelector('.tip'), at = e => e.target.closest?.('g[data-i]');
  const show = e => {
    const g = at(e);
    if (!g) return;
    const i = +g.dataset.i, v = list[i], x = left + (i + .5) * w;
    tip.innerHTML = `<b>${v.ratio != null ? ratioText(v.ratio) + ' · ' : ''}${short(v.views)} views</b>${esc(v.title)}${age(v) ? `<br>${age(v)}` : ''}`;
    tip.hidden = false;
    tip.style.left = Math.max(0, Math.min(W - 220, x > W / 2 ? x - 232 : x + 12)) + 'px';
  };
  const open = e => { const g = at(e); if (g) openDetail(list[+g.dataset.i].id); };
  box.onpointerover = box.onfocusin = show;
  box.onpointerleave = box.onfocusout = () => { tip.hidden = true; };
  box.onclick = open;
  box.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e); } };
}
let plotWidth = 0;
new ResizeObserver(() => {
  const w = $('plot')?.clientWidth || 0;
  if (!w || w === plotWidth) return;
  plotWidth = w;
  const c = exChannels.get(channelId);
  if (c) drawPlot(dbUploads(c, exRaw, chKind)?.list || [], c.med?.[chKind]);
}).observe($('tab-channel'));

$('tab-channel').addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b) return;
  const id = channelId, act = b.dataset.ch;
  if (b.dataset.out) return chanFolder([], [b.dataset.out]);
  if (b.dataset.kind) {
    chKind = b.dataset.kind;
    renderChannel();
    chanSay('');
    if (!exChannels.get(id)?.last?.[chKind]) readChannel(chKind);
    return;
  }
  if (!act) return;
  if (act === 'read') return readChannel(chKind);
  await flushNote();
  const saved = chans.find(c => c.id === id);
  if (act === 'save' && saved && (saved.note || foldersOf(saved).length) && !confirm('Remove this channel from the library, with its note and folders?')) return;
  if (act === 'monitor' && watched.has(id) && !confirm('Stop monitoring this channel?')) return;
  b.disabled = true;
  if (act === 'monitor' && !watched.has(id)) chanSay('Adding the channel...');
  const r = await send(act === 'save' ? (saved ? { type: 'refRemove', ids: [id] } : { type: 'chanSave', id })
    : watched.has(id) ? { type: 'monRemove', id } : { type: 'monAdd', inputs: [id] });
  b.disabled = false;
  const failed = !r?.ok ? r?.error || 'reload the extension' : act === 'monitor' && r.failed?.length ? r.failed[0] : '';
  if (act === 'monitor') { await readCollection(); renderSeen(); }
  chanSay(failed ? 'Failed: ' + failed : act === 'save' ? (saved ? 'Removed from your library.' : 'Saved to your library.') : watched.has(id) ? 'Now monitoring this channel.' : 'No longer monitored.', !!failed);
});
async function chanFolder(add, remove) {
  const r = await send({ type: 'refFolders', ids: [channelId], add, remove });
  chanSay(r?.ok ? (add.length ? `Added to "${add[0]}".` : `Taken out of "${remove[0]}".`) : 'Folder not changed: ' + (r?.error || 'reload the extension'), !r?.ok);
}
$('tab-channel').addEventListener('input', e => {
  if (e.target.id !== 'chNote') return;
  typed = { id: channelId, note: e.target.value };
  clearTimeout(noteTimer);
  noteTimer = setTimeout(flushNote, 800);
});
$('tab-channel').addEventListener('change', e => {
  if (e.target.id === 'chSort') { chSort = e.target.value; renderChannel(); }
  else if (e.target.id === 'chNote') flushNote();
  else if (e.target.id === 'chFolder') { const name = folderName(e.target.value); e.target.value = ''; if (name) chanFolder([name], []); }
});
