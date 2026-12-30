// YTA Studio: Similar videos and Keywords. Loaded after finder.js, which owns the shared parts (readChannels, drawProgress, nicheVideos).

// Runs one research at a time. work(job, progress) -> text about what went wrong, or ''
async function research(at, say, work) {
  if (nicheRunning) return say('Something else is still being read. Wait for it, or stop it first.', true);
  const job = nicheRunning = { stop: false };
  say('');
  drawProgress('Starting...', 0, at);
  let problem = '';
  try { problem = await work(job, (text, part) => drawProgress(text[0].toUpperCase() + text.slice(1), part, at)) || ''; } catch (e) { problem = e.message; }
  nicheRunning = null;
  drawProgress(undefined, 0, at);
  if (at === 'sv' && tab === 'similar') renderSimilar();
  if (at === 'kw' && tab === 'keywords') renderKeywords();
  say(problem || (job.stop ? 'Stopped.' : ''), !!problem);
}
const foundCard = v => videoCard(v, { save: true, lines: [esc(v.channel) + (v.subs != null ? ` · ${short(v.subs)} subs` : ''), `${short(v.views)} views${v.published ? ' · ' + ago(v.published) : ''}`, lowNote(v)] });
const slim = map => [...map.values()].map(({ up, ...c }) => c);

// ================= SIMILAR VIDEOS =================
let similars = [], similarId = '', similarShow = '', similarSort = 'ratio';
const svSay = (text, err) => status($('svStatus'), text, err);
async function readSimilars() {
  try { similars = await nicheAll('similar'); } catch (e) { svSay('The results could not be read: ' + e.message, true); }
}
async function openSimilar(id) {
  similarId = VIDEO_ID.test(id) ? id : '';
  similarShow = '';
  await readSimilars();
  renderSimilar();
  // Opened from a video: that was the question, so start.
  if (similarId && !similars.some(s => s.id === similarId)) runSimilar(similarId);
}
function runSimilar(id) {
  return research('sv', svSay, async (job, progress) => {
    progress('reading the video', 0);
    const { video } = await ask({ type: 'videoInfo', id }), q = similarQuery(video.title);
    let found = [], missed = '';
    for (const [i, when] of ['any', 'year'].entries()) {
      if (job.stop) return '';
      progress('searching YouTube', .05 + i * .07);
      try { found = nicheMerge(found, (await ask({ type: 'nicheSearch', q, when })).videos.map(v => ({ ...v, in: [when] }))); } catch (e) { missed = e.message; }
    }
    const videos = similarRank(video.title, found.filter(v => v.id !== id));
    if (!videos.length) return missed || 'YouTube found nothing similar.';
    const ids = [...new Set([...(CHANNEL_ID.test(video.ch) ? [video.ch] : []), ...videos.map(v => v.ch)])];
    const { read, problem } = await readChannels(ids, job, (text, part) => progress(text, .2 + .8 * part));
    await nicheSave({ ...video, at: Date.now(), partial: !!(missed || problem || job.stop), videos, channels: slim(read) }, 'similar');
    await readSimilars();
    return problem || missed;
  });
}
function renderSimilar() {
  const r = similars.find(s => s.id === similarId);
  nicheVideos = new Map();
  nicheChannels = new Map((r?.channels || []).map(c => [c.id, c]));
  if (!r) {
    $('svReport').innerHTML = similars.length ? `<h2>Earlier</h2><div class="tablebox"><table class="list"><tbody>${similars.map(s => `<tr><td><a class="cell" href="#similar/${s.id}">${picture({ id: s.id })}<span>${esc(s.title)}<small>${esc(s.channel)} · ${videos(s.videos.length)} found ${ago(s.at)}</small></span></a></td><td class="n"><button class="ghost small" data-svdel="${s.id}">Delete</button></td></tr>`).join('')}</tbody></table></div>`
      : similarId ? '' : startBox('What else worked on this idea?', 'Paste the link of a video that did well. You also get here from the details of any video in Studio, and from the research panel on YouTube.');
    return renderSelection();
  }
  const all = r.videos.map(v => ({ ...nicheView(v, nicheChannels.get(v.ch)), alike: v.alike, hit: nicheHit(v.views, nicheChannels.get(v.ch)?.med) })), own = nicheView({ ...r, in: [] }, nicheChannels.get(r.ch));
  nicheVideos = new Map([...all, own].map(v => [v.id, v]));
  const lists = { year: all.filter(v => v.days != null && v.days < 366), small: all.filter(v => v.subs != null && v.subs < nicheSmall), all };
  // Only the past year first, when there is enough of it: an old video had years to collect views.
  const show = similarShow || (lists.year.length >= 8 ? 'year' : 'all'), scored = lists.year.filter(v => v.ratio != null), hits = scored.filter(v => v.hit).length;
  // By score: real hits first, or a channel with 5 views per video would lead with 400.
  const list = [...lists[show]].sort((a, b) => (similarSort === 'ratio' ? b.hit - a.hit : 0) || (b[similarSort] ?? -1) - (a[similarSort] ?? -1));
  $('svReport').innerHTML = `<div class="crumb"><a href="#similar">Similar videos</a> / ${esc(r.title)}</div>
    <div class="source"><a href="${videoUrl(r)}" target="_blank" aria-label="Open on YouTube">${picture({ id: r.id })}</a><div><h2>${esc(r.title)}</h2><span class="vsub">${esc(r.channel)}${own.subs != null ? ` · ${short(own.subs)} subs` : ''}${r.views != null ? ` · ${short(r.views)} views` : ''}${r.p ? ' · ' + ago(r.p) : ''}</span><div class="pills">${r.views != null ? pills(own.ratio, own.rate, true) : ''}</div></div>
      <span class="grow"></span><button data-svagain ${nicheRunning ? 'disabled' : ''}>Look again</button></div>
    <section class="card verdict"><b>${scored.length ? `${hits} of the ${scored.length} similar videos from the past year became a hit.` : 'No similar video from the past year has a score.'}</b>
      <p class="hint">A hit: ${NICHE_HIT}x its channel's median or more, and ${fmt(NICHE_HIT_VIEWS)} views or more. A search mostly shows videos that did well, so this says which versions of the idea worked, not how likely yours is to work.${r.partial ? ' It stopped early, so some have no score.' : ''}</p></section>
    <div class="bar"><span class="chips">${[['year', 'Past year'], ['small', `Channels under ${short(nicheSmall)}`], ['all', 'All']].map(([k, n]) => `<button data-svshow="${k}" class="${k === show ? 'on' : ''}">${n} (${lists[k].length})</button>`).join('')}</span><span class="grow"></span>
      <button data-svcopy>Copy titles</button><select id="svSort" aria-label="Sort"><option value="ratio">Highest score</option><option value="alike">Most alike</option><option value="rate">Most views per day</option><option value="views">Most views</option><option value="published">Newest upload</option></select></div>
    <div class="grid">${list.map(foundCard).join('') || '<p class="empty">None.</p>'}</div>`;
  $('svSort').value = similarSort;
  renderSelection();
}
$('svForm').onsubmit = e => {
  e.preventDefault();
  const text = $('svLink').value.trim(), id = text.match(/(?:v=|youtu\.be\/|\/shorts\/|\/live\/|\/embed\/)([\w-]{11})(?![\w-])/)?.[1] || (VIDEO_ID.test(text) ? text : '');
  if (!id) return svSay('Paste the link of a YouTube video.', true);
  $('svLink').value = '';
  if (location.hash === '#similar/' + id) runSimilar(id); else location.hash = '#similar/' + id;
};
$('svReport').addEventListener('change', e => { if (e.target.id === 'svSort') { similarSort = e.target.value; renderSimilar(); } });
$('svReport').addEventListener('click', async e => {
  const b = e.target.closest('button'), d = b?.dataset;
  if (!b) return;
  if (d.svshow) { similarShow = d.svshow; renderSimilar(); }
  else if ('svagain' in d) runSimilar(similarId);
  else if ('svcopy' in d) {
    const shown = [...$('svReport').querySelectorAll('.vid')].map(x => nicheVideos.get(x.dataset.id));
    await navigator.clipboard.writeText(shown.map(v => `- ${v.title} (${v.channel}, ${v.ratio != null ? ratioText(v.ratio) + ', ' : ''}${short(v.views)} views)`).join('\n'));
    svSay(`${shown.length} titles copied.`);
  } else if (d.svdel) { await nicheDelete(d.svdel, 'similar'); await readSimilars(); renderSimilar(); }
});

// ================= KEYWORDS =================
let keywords = [], kwId = '', kwShow = 'all', kwFind = '', kwOpen = '', kwSort = 'small';
const kwPicked = new Set();
const kwSay = (text, err) => status($('kwStatus'), text, err), kwLink = id => '#keywords/' + encodeURIComponent(id);
async function readKeywords() {
  try { keywords = await nicheAll('keywords'); } catch (e) { kwSay('The lists could not be read: ' + e.message, true); }
}
async function openKeywords(id) {
  kwId = nicheId(id);
  kwShow = 'all'; kwFind = ''; kwOpen = '';
  kwPicked.clear();
  await readKeywords();
  renderKeywords();
}
$('kwForm').onsubmit = async e => {
  e.preventDefault();
  const seed = nicheId($('kwSeed').value);
  if (!seed) return kwSay('Type a word or phrase first.', true);
  // Straight from the click: browsers only show the question then. It is not shown again once allowed.
  const allowed = await chrome.permissions.request({ origins: [KW_HOST] }).catch(() => false);
  await research('kw', kwSay, async (job, progress) => {
    const old = keywords.find(k => k.id === seed), words = new Map([[seed, { t: seed, top: true }]]), list = kwQueries(seed);
    let problem = allowed ? '' : 'Without that permission YouTube\'s suggestions can\'t be read. You can still look into the phrase you typed.';
    if (allowed) for (const [i, q] of list.entries()) {
      if (job.stop) break;
      progress(`asking for suggestions, ${words.size} so far`, i / list.length);
      try {
        for (const t of (await ask({ type: 'kwSuggest', q })).words) if (!words.has(t) && nicheAbout(t, seed)) words.set(t, { t, top: i === 0 });
      } catch (err) { problem = err.message; break; }
      await new Promise(r => setTimeout(r, 150));
    }
    // Not read to the end: keep what an earlier time found. Keywords that were looked into always stay.
    const keep = problem || job.stop ? old?.words || [] : Object.keys(old?.checks || {}).map(t => ({ t, top: false }));
    for (const w of keep) if (!words.has(w.t)) words.set(w.t, w);
    if (!problem && !job.stop && words.size === 1) problem = 'YouTube suggests nothing for this. Try fewer or other words.';
    await nicheSave({ id: seed, q: seed, at: Date.now(), words: [...words.values()], checks: old?.checks || {} }, 'keywords');
    await readKeywords();
    $('kwSeed').value = '';
    if (tab === 'keywords') { if (kwId === seed) renderKeywords(); else location.hash = kwLink(seed); }
    return problem;
  });
};
function checkKeywords(list) {
  const id = kwId;
  return research('kw', kwSay, async (job, progress) => {
    for (const [i, word] of list.entries()) {
      if (job.stop) return '';
      const step = (text, part) => progress(`${list.length > 1 ? `${i + 1} of ${list.length}, ` : ''}${word}: ${text}`, (i + part) / list.length);
      step('searching YouTube', 0);
      const { videos } = await ask({ type: 'nicheSearch', q: word, when: 'any' });
      const { read, problem } = await readChannels([...new Set(videos.map(v => v.ch))], job, (text, part) => step(text, .1 + .9 * part));
      const k = keywords.find(x => x.id === id);
      // Stopped halfway through the channels: a count of a part would mislead.
      if (problem || job.stop || !k) return problem;
      k.checks[word] = { at: Date.now(), videos, channels: slim(read) };
      kwPicked.delete(word);
      await nicheSave(k, 'keywords');
      if (tab === 'keywords' && kwId === id) renderKeywords();
    }
  });
}
function renderKeywords() {
  const k = keywords.find(x => x.id === kwId), box = $('kwReport'), typing = document.activeElement?.id === 'kwFind' ? document.activeElement.selectionStart : null, scroll = box.querySelector('.words')?.scrollTop || 0;
  nicheVideos = new Map();
  nicheChannels = new Map();
  if (!k) {
    box.innerHTML = keywords.length ? `<h2>Earlier</h2><div class="tablebox"><table class="list"><tbody>${keywords.map(x => `<tr><td><a class="cell" href="${kwLink(x.id)}"><span>${esc(x.q)}<small>${fmt(x.words.length)} keywords, ${Object.keys(x.checks).length} looked into · ${ago(x.at)}</small></span></a></td><td class="n"><button class="ghost small" data-kwdel="${esc(x.id)}">Delete</button></td></tr>`).join('')}</tbody></table></div>`
      : startBox('What do people type?', 'Type a word from your niche. You get the phrases YouTube suggests for it, and can look into the ones you like.');
    return renderSelection();
  }
  const checked = k.words.filter(w => k.checks[w.t]).map(w => ({ w: w.t, at: k.checks[w.t].at, s: kwStats(k.checks[w.t], w.t, nicheSmall) }));
  const val = { rate: s => s.rate, small: s => s.read ? s.small / s.read : null, named: s => s.n ? -s.named / s.n : null, year: s => s.n ? s.year / s.n : null };
  checked.sort((a, b) => (val[kwSort](b.s) ?? -9) - (val[kwSort](a.s) ?? -9));
  const rates = scaleOf(checked.map(c => c.s.rateRange)), of = (n, all) => `<b>${n}</b> of ${all}<i class="of" aria-hidden="true">${Array.from({ length: Math.min(all, 40) }, (_, i) => `<u class="${i < n ? 'y' : ''}"></u>`).join('')}</i>`;
  const th = (key, name, tip) => `<th class="n"><button data-kwsort="${key}" class="${kwSort === key ? 'on' : ''}" title="${tip}">${name}${kwSort === key ? (key === 'named' ? ' ↑' : ' ↓') : ''}</button></th>`;
  const q = kwFind.toLowerCase(), kinds = { all: () => true, top: w => w.top, ask: w => KW_ASK.test(w.t) }, shown = k.words.filter(w => kinds[kwShow](w) && w.t.includes(q));
  const open = kwOpen && k.checks[kwOpen] ? checked.find(c => c.w === kwOpen) : null;
  if (open) { nicheVideos = new Map(open.s.videos.map(v => [v.id, v])); nicheChannels = new Map(k.checks[kwOpen].channels.map(c => [c.id, c])); }
  box.innerHTML = `<div class="crumb"><a href="#keywords">Keywords</a> / ${esc(k.q)}</div>
    <div class="head"><h2>${esc(k.q)}</h2><span class="hint">${fmt(k.words.length)} keywords, read ${ago(k.at)}</span></div>
    ${checked.length ? `<div class="tablebox"><table class="list"><thead><tr><th>Looked into</th>${th('small', 'From small channels', `Of the videos YouTube shows for it, how many come from channels under ${short(nicheSmall)} subscribers`)}${th('rate', 'Videos shown get', 'Median views per day')}${th('named', 'Say it in the title', 'How many have every word of the keyword in the title. Few = hardly anyone aims at it')}${th('year', 'From the past year', 'Few = mostly old videos, so a fresh one may be welcome')}<th></th></tr></thead><tbody>${
      checked.map(({ w, s, at }) => `<tr class="${w === kwOpen ? 'cur' : ''}"><td><button class="ghost name" data-kwopen="${esc(w)}" aria-expanded="${w === kwOpen}" title="Looked up ${ago(at)}. Click to see the videos">${esc(w)}</button></td>
        <td class="n">${s.read ? of(s.small, s.read) : '–'}${s.best != null ? `<small>best: ${short(s.best)} views</small>` : ''}</td><td class="n cmp">${s.rate != null ? compared(s.rate, num(s.rate) + '/day', s.rateRange, num, rates, true) : '–'}</td><td class="n">${of(s.named, s.n)}</td><td class="n">${of(s.year, s.n)}</td>
        <td class="n"><button class="small" data-kwniche="${esc(w)}">Research niche</button></td></tr>`).join('')}</tbody></table></div>
      <p class="hint">From one search per keyword, without your account. YouTube changes these results all the time, so small differences mean nothing. It doesn't say how often people search for something, so neither can this.</p>` : ''}
    ${open ? `<h2>What YouTube shows for "${esc(kwOpen)}"</h2><div class="grid">${open.s.videos.map(foundCard).join('')}</div>` : ''}
    <h2>All suggestions</h2>
    <div class="bar"><label class="find"><i data-icon="search"></i><input id="kwFind" placeholder="Filter" aria-label="Filter keywords" value="${esc(kwFind)}"></label><span class="chips">${[['all', 'All'], ['top', 'Suggested first'], ['ask', 'Questions']].map(([x, n]) => `<button data-kwshow="${x}" class="${x === kwShow ? 'on' : ''}">${n}</button>`).join('')}</span><span class="grow"></span>
      <button data-kwcopy>Copy list</button><button class="pri" data-kwcheck ${kwPicked.size && !nicheRunning ? '' : 'disabled'}>Look into ${kwPicked.size || 'selected'}</button></div>
    <p class="hint">Pick up to ${KW_CHECK}. Each takes about 15 seconds.</p>
    <div class="chips words">${shown.map(w => `<button data-kw="${esc(w.t)}" class="${k.checks[w.t] ? 'done' : ''}" aria-pressed="${kwPicked.has(w.t)}">${esc(w.t)}</button>`).join('') || '<p class="empty">None.</p>'}</div>`;
  for (const i of box.querySelectorAll('i[data-icon]')) i.innerHTML = ytaIcon(i.dataset.icon);
  box.querySelector('.words').scrollTop = scroll;
  if (typing != null) { $('kwFind').focus(); $('kwFind').setSelectionRange(typing, typing); }
  renderSelection();
}
$('kwReport').addEventListener('input', e => { if (e.target.id === 'kwFind') { kwFind = e.target.value; renderKeywords(); } });
$('kwReport').addEventListener('click', async e => {
  const b = e.target.closest('button'), d = b?.dataset;
  if (!b) return;
  if (d.kw) {
    if (kwPicked.has(d.kw)) kwPicked.delete(d.kw);
    else if (kwPicked.size >= KW_CHECK) return kwSay(`Up to ${KW_CHECK} at once.`, true);
    else kwPicked.add(d.kw);
    kwSay('');
    renderKeywords();
  } else if (d.kwshow) { kwShow = d.kwshow; renderKeywords(); }
  else if (d.kwsort) { kwSort = d.kwsort; renderKeywords(); }
  else if (d.kwopen) { closeDetail(); kwOpen = kwOpen === d.kwopen ? '' : d.kwopen; renderKeywords(); }
  else if ('kwcheck' in d) checkKeywords([...kwPicked]);
  else if ('kwcopy' in d) {
    const list = [...$('kwReport').querySelectorAll('[data-kw]')].map(x => x.dataset.kw);
    await navigator.clipboard.writeText(list.join('\n'));
    kwSay(`${list.length} keywords copied.`);
  } else if (d.kwniche) { $('nfTopic').value = d.kwniche; location.hash = '#niche'; }
  else if (d.kwdel) {
    const x = keywords.find(y => y.id === d.kwdel);
    if (Object.keys(x.checks).length && !confirm(`Delete "${x.q}" and what was looked into?`)) return;
    await nicheDelete(x.id, 'keywords'); await readKeywords(); renderKeywords();
  }
});
