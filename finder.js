// YTA Studio: the niche finder page, and what it shares with Similar videos and Keywords (research.js).
// Reads YouTube through the background (niche.js), counts here. Loaded after explore.js.

let niches = [], nicheOpenId = '', nicheRunning = null; // nicheRunning = { stop } while something is being read: one research at a time
let nicheSmall = +localStorage.getItem('yta-niche-small') || 50000, nicheShow = 'hits', nicheOrder = 'ratio', nicheSort = 'reach', nicheLimit = 40;
let nicheVideos = new Map(), nicheChannels = new Map(); // videos (as shown) and channels of the open research page, by id, for the details panel

const nicheLink = id => '#niche/' + encodeURIComponent(id);
const pct = x => Math.round(x * 100) + '%';
const nicheSay = (text, err) => status($('nfStatus'), text, err);
// Also when this browser refuses IndexedDB: the page then says so instead of staying empty.
async function readNiches() {
  try { niches = await nicheAll(); } catch (e) { nicheSay('The reports could not be read: ' + e.message, true); }
}
async function openNiche(id) {
  nicheOpenId = nicheId(id);
  nicheShow = 'hits'; nicheLimit = 40;
  await readNiches();
  renderNiche();
}
// By id, for the details panel and the save button.
function saveNiche(id) {
  const v = nicheVideos.get(id);
  return send({ type: 'refAdd', id, isShort: false, info: { title: v.title, channel: v.channel, channelId: v.channelId, views: v.views, ratio: v.ratio } });
}

// ---------- reading ----------
async function runNiches(text) {
  const list = [...new Map(text.split(/[,\n]+/).map(q => [nicheId(q), q.replace(/\s+/g, ' ').trim().slice(0, 80)]).filter(x => x[0])).values()].slice(0, 4);
  if (!list.length) return nicheSay('Type a topic first.', true);
  if (nicheRunning) return nicheSay('Something else is still being read. Wait for it, or stop it first.', true);
  const job = nicheRunning = { stop: false };
  nicheSay('');
  drawProgress('Starting...', 0);
  const problems = [];
  for (const [i, q] of list.entries()) {
    if (job.stop) break;
    try {
      const r = await researchNiche(q, job, (what, part) => drawProgress(`${list.length > 1 ? `${i + 1} of ${list.length}, ` : ''}${q}: ${what}`, (i + part) / list.length));
      if (r?.missed && !r.problem) problems.push(`${q}: ${r.missed}`);
      if (r?.problem) { problems.push(`${q}: ${r.problem}`); break; }
    } catch (e) { problems.push(`${q}: ${e.message}`); break; }
  }
  nicheRunning = null;
  drawProgress();
  await readNiches();
  nicheSay(problems.join('\n') || (job.stop ? 'Stopped.' : ''), !!problems.length);
  const done = niches.find(n => n.id === nicheId(list[0]));
  if (tab !== 'niche') return;
  // One topic: show its report. Several: show them side by side.
  if (list.length === 1 && done && nicheOpenId !== done.id) location.hash = nicheLink(done.id);
  else if (list.length > 1 && nicheOpenId) location.hash = '#niche';
  else renderNiche();
}
const ask = async m => { const r = await send(m); if (!r?.ok) throw new Error(r?.error || 'reload the extension'); return r; };

// Reads channels one after another until something goes wrong. -> { read: Map of id -> channel, problem }
async function readChannels(ids, job, progress) {
  const read = new Map();
  for (const [i, id] of ids.entries()) {
    if (job.stop) break;
    progress(`reading channel ${i + 1} of ${ids.length}`, i / ids.length);
    try {
      const { channel } = await ask({ type: 'nicheChannel', id });
      if (channel) read.set(id, channel);
    } catch (e) { return { read, problem: e.message }; }
  }
  return { read, problem: '' };
}

// Four searches, then the channels behind the videos. What was found before (up to 2 weeks ago) stays in the sample, so reading again
// makes it larger; the same goes for a report that stopped halfway (partial).
async function researchNiche(q, job, progress) {
  const id = nicheId(q), old = niches.find(n => n.id === id), keep = Date.now() - 14 * 864e5, whens = Object.keys(NICHE_SEARCHES);
  const before = (old?.videos || []).filter(v => v.at > keep);
  let found = before, missed = '', fresh = 0;
  for (const [i, when] of whens.entries()) {
    if (job.stop) break;
    progress('searching YouTube', i / whens.length * .12);
    try {
      const { videos } = await ask({ type: 'nicheSearch', q, when });
      fresh += videos.length;
      found = nicheMerge(found, videos.map(v => ({ ...v, in: [when] })));
    } catch (e) { missed = `The search for "${when === 'any' ? 'any time' : 'this ' + when}" failed: ${e.message}`; }
  }
  if (!fresh) return { problem: missed || (job.stop ? '' : 'YouTube found no videos for this.') };
  // Channels with a video from the past year first: those are the ones that count.
  const recent = v => v.p && v.at - v.p < 366 * 864e5, had = new Map((old?.channels || []).map(c => [c.id, c])), all = new Set(found.map(v => v.ch));
  const ids = [...new Set([...found].sort((a, b) => !!recent(b) - !!recent(a)).map(v => v.ch))].filter(ch => !had.has(ch) || had.get(ch).t < Date.now() - 3 * 864e5).slice(0, NICHE_CHANNELS);
  const uploads = [], { read, problem } = await readChannels(ids, job, (text, part) => progress(text, .12 + .88 * part));
  for (const [ch, channel] of read) {
    uploads.push(...nicheUploads(channel, q));
    const { up = [], ...c } = channel;
    had.set(ch, { ...c, ups: up.map(v => [v.id, v.views, v.p || 0]) });
  }
  await nicheSave({ id, q, at: Date.now(), partial: !!problem || !!missed || job.stop, off: old?.off || [], videos: nicheMerge(found, uploads), channels: [...had.values()].filter(c => all.has(c.id)) });
  return { problem, missed };
}

// at = the page: nf (niche finder), sv (similar videos), kw (keywords)
function drawProgress(text, part, at = 'nf') {
  $(at + 'Progress').hidden = text === undefined;
  for (const p of ['nf', 'sv', 'kw']) $(p + 'Go').disabled = text !== undefined;
  if (text === undefined) return;
  $(at + 'Step').textContent = text;
  $(at + 'Bar').value = part;
}

// ---------- page ----------
function renderNiche() {
  const r = nicheOpenId && niches.find(n => n.id === nicheOpenId);
  if (nicheOpenId && !r && !nicheRunning) nicheSay('There is no report about this yet.');
  $('nfSmall').value = String(nicheSmall);
  $('nfSmall').parentElement.hidden = !niches.length;
  nicheVideos = new Map();
  nicheChannels = new Map((r?.channels || []).map(c => [c.id, c]));
  $('nfReport').innerHTML = r ? nicheReport(r) : nicheTable();
  if ($('nfSort')) $('nfSort').value = nicheOrder;
  renderSelection();
}

const num = n => short(Math.round(n)), likely = (range, f) => range ? `${f(range[0])} to ${f(range[1])}` : '', span = (range, f) => range ? `<small>${likely(range, f)}</small>` : '';
// A number and its likely range as a dot on a line. scale = [from, to] for the whole line, the same in every row of a column, so
// it shows whether ranges overlap. Views are drawn by doublings, or one big topic would flatten the rest.
function rangeLine(value, range, scale, log) {
  const f = log ? x => Math.log2(Math.max(x, 1)) : x => x, a = f(scale[0]), b = f(scale[1]), at = x => (Math.max(0, Math.min(1, b > a ? (f(x) - a) / (b - a) : .5)) * 100).toFixed(1);
  return `<i class="line" aria-hidden="true"><u style="left:${at(range[0])}%;width:${(at(range[1]) - at(range[0])).toFixed(1)}%"></u><b style="left:${at(value)}%"></b></i>`;
}
// The scale that fits every range of a column.
const scaleOf = list => { const all = list.filter(Boolean).flat(); return [Math.min(...all), Math.max(...all)]; };
const compared = (value, text, range, f, scale, log) => value == null ? '–' : `<b>${text}</b>${range ? rangeLine(value, range, scale, log) + span(range, f) : ''}`;
// All reports side by side, each number with the range it is likely in. Topics with too little data come last, whatever the sort.
function nicheTable() {
  if (!niches.length) return startBox('Is this topic worth making?', 'Type a topic you are thinking about. You get: how many views new videos on it get, how often small channels break through, how much the biggest channels take, and the videos behind every number.',
    `<div class="chips">${['ancient rome history', 'home espresso', 'budget travel japan'].map(t => `<button data-idea="${t}">${t}</button>`).join('')}</div>`);
  const rows = niches.map(r => ({ r, s: nicheStats(r, nicheSmall) })), val = { freshRate: s => s.freshRate, chance: s => s.chance, reach: s => s.reach, usual: s => s.usual, top3: s => s.top3 == null ? null : -s.top3 };
  rows.sort((a, b) => (a.s.data === 'little') - (b.s.data === 'little') || (nicheSort === 'at' ? b.r.at - a.r.at : (val[nicheSort](b.s) ?? -9) - (val[nicheSort](a.s) ?? -9)));
  const enough = rows.filter(x => x.s.data !== 'little'), scale = Object.fromEntries(['freshRange', 'range', 'reachRange', 'usualRange'].map(k => [k, scaleOf((enough.length ? enough : rows).map(x => x.s[k]))]));
  const th = (key, name, tip) => `<th class="n"><button data-nsort="${key}" class="${nicheSort === key ? 'on' : ''}" title="${tip}">${name}${nicheSort === key ? (key === 'top3' ? ' ↑' : ' ↓') : ''}</button></th>`;
  return `<h2>Your topics</h2><div class="tablebox"><table class="list"><thead><tr><th>Topic</th>${th('freshRate', 'New videos get', 'Median views per day of videos from the last 30 days')}${th('chance', 'Small channel uploads that hit', 'Of the uploads of small channels in this niche in the past year: 3x the channel median or more, with 5,000 views or more')}${th('reach', `Reach ${short(NICHE_REACH)} views`, 'Of the same uploads: how many got this many views')}${th('usual', 'Small channels usually get', 'Median views of their latest uploads')}${th('top3', 'Top 3 channels take', 'Their share of all views on the videos of the past year')}${th('at', 'Read', '')}<th></th></tr></thead><tbody>${
    rows.map(({ r, s }) => { const no = s.data === 'little'; return `<tr class="${no ? 'thin' : ''}"><td><a class="cell" href="${nicheLink(r.id)}"><span>${esc(r.q)}<small>${videos(s.topic)}, ${channels(r.channels.length)}${no ? ' · not enough data' : s.data === 'some' ? ' · small sample' : ''}${r.partial ? ' · stopped early' : ''}</small></span></a></td>
      <td class="n cmp">${compared(s.freshRate, num(s.freshRate) + '/day', s.freshRange, num, scale.freshRange, true)}</td><td class="n cmp">${compared(s.tries ? s.chance : null, pct(s.chance), s.range, pct, [0, scale.range[1]])}</td><td class="n cmp">${compared(s.tries ? s.reach : null, pct(s.reach), s.reachRange, pct, [0, scale.reachRange[1]])}</td><td class="n cmp">${compared(s.usual, num(s.usual) + ' views', s.usualRange, num, scale.usualRange, true)}</td><td class="n">${s.top3 != null ? pct(s.top3) : '–'}</td><td class="n">${ago(r.at)}</td>
      <td class="n"><button class="ghost small" data-ndel="${esc(r.id)}">Delete</button></td></tr>`; }).join('')}</tbody></table></div><p class="hint">The dot is the number, the line its likely range. Two topics whose lines overlap may be just as good.</p>`;
}

const lowNote = v => v.low && v.ratio >= NICHE_HIT ? `<span class="warn" title="With so few views per video, one share or an ad already gives a huge score">Check it: the channel usually gets under ${NICHE_LOW} views</span>` : '';
// What the numbers say, in words. Says nothing it can't back up.
function nicheVerdict(s) {
  if (s.data === 'little' && s.judged >= 15 && s.small < s.judged * .3) return `Only ${s.small} of the ${s.judged} channels YouTube shows for this topic are small. That is too few to judge their chances, and a sign that larger channels fill it.`;
  if (s.data === 'little') return `Not enough data to judge this topic: ${fmt(s.small)} small channel${s.small === 1 ? '' : 's'} and ${fmt(s.fresh)} new video${s.fresh === 1 ? '' : 's'} found. Try broader words.`;
  const often = !s.made ? `None of the ${fmt(s.tries)} other uploads of small channels in this niche became a hit` : `About 1 in ${Math.round(1 / s.chance)} uploads of small channels in this niche becomes a hit, and ${pct(s.reach)} reach ${short(NICHE_REACH)} views`;
  return `${often}. ${s.usual != null ? `Their normal video gets about ${num(s.usual)} views.` : ''} ${s.won ? `${s.won} of the ${s.small} small channels had a hit in the past year.` : ''}`;
}
function nicheReport(r) {
  const s = nicheStats(r, nicheSmall), tile = (value, name, note, at, range, f, log) => `<div><b>${value}</b><span>${name}</span>${range && at != null ? `<span class="range" title="Likely between these two">${f(range[0])}${rangeLine(at, range, range, log)}${f(range[1])}</span>` : ''}${note ? `<small>${note}</small>` : ''}</div>`, under = short(nicheSmall);
  nicheVideos = new Map(s.videos.map(v => [v.id, v]));
  const on = s.videos.filter(v => !v.off && v.topic), lists = { hits: s.hits, fresh: on.filter(v => v.days != null && v.days <= 31), all: on };
  const list = [...lists[nicheShow]].sort((a, b) => (b[nicheOrder] ?? -1) - (a[nicheOrder] ?? -1)), ideas = nicheIdeas(on, r.q), off = new Set(r.off);
  const best = {}, count = {};
  for (const v of s.videos) { count[v.channelId] = (count[v.channelId] || 0) + 1; if (v.days < 366) best[v.channelId] = Math.max(best[v.channelId] || 0, v.ratio || 0); }
  const unread = new Set(r.videos.map(v => v.ch)).size - r.channels.length;
  return `<div class="crumb"><a href="#niche">Your topics</a> / ${esc(r.q)}</div>
    <div class="head"><h2>${esc(r.q)}</h2><button data-nagain="${esc(r.q)}" ${nicheRunning ? 'disabled' : ''}>Read again</button><button class="ghost" data-ndel="${esc(r.id)}">Delete</button></div>
    <p class="hint">${videos(s.topic)} about it from ${channels(new Set(r.videos.map(v => v.ch)).size)}, read ${ago(r.at)}.${unread > 0 ? ` ${channels(unread)} ${unread === 1 ? 'was' : 'were'} not read${r.partial ? ' because it stopped early' : ''}, so ${unread === 1 ? 'it has' : 'they have'} no score.` : ''}</p>
    <section class="card verdict"><b>${nicheVerdict(s)}</b>${s.data === 'some' ? `<p class="hint">Small sample: take these numbers as a hint. Read it again another day to add to it.</p>` : ''}</section>
    <div class="tiles four">
      ${tile(s.freshRate != null ? num(s.freshRate) + '/day' : '–', 'New videos get', `from ${videos(s.fresh)} of the last 30 days`, s.freshRate, s.freshRange, num, true)}
      ${tile(s.tries ? pct(s.chance) : '–', 'Small channel uploads that hit', `${fmt(s.made)} of ${fmt(s.tries)} in the past year`, s.chance, s.range, pct)}
      ${tile(s.usual != null ? num(s.usual) + ' views' : '–', 'Small channels usually get', `from ${channels(s.small)}`, s.usual, s.usualRange, num, true)}
      ${tile(s.top3 != null ? pct(s.top3) : '–', 'Top 3 channels take', `of the views on the past year's videos, ${channels(s.channels)}`)}
    </div>
    ${ideas.length ? `<h2>Often in these titles</h2><p class="hint">Phrases at least 3 of these channels use. Click one to look into it next.</p><div class="chips ideas">${ideas.map(i => `<button data-idea="${esc(i.text)}" title="${i.channels} channels use it${i.rate != null ? `, median ${short(Math.round(i.rate))} views a day` : ''}">${esc(i.text)} <small>${i.channels}</small></button>`).join('')}</div>` : ''}
    <h2>The videos behind it</h2>
    <div class="bar"><span class="chips" id="nfShow">${[['hits', 'Hits by small channels'], ['fresh', 'Last 30 days'], ['all', 'All']].map(([k, n]) => `<button data-nshow="${k}" class="${k === nicheShow ? 'on' : ''}">${n} (${lists[k].length})</button>`).join('')}</span><span class="grow"></span>
      <select id="nfSort" aria-label="Sort"><option value="ratio">Highest score</option><option value="rate">Most views per day</option><option value="views">Most views</option><option value="published">Newest upload</option></select></div>
    <div class="grid">${list.slice(0, nicheLimit).map(v => videoCard(v, { save: true, lines: [esc(v.channel) + (v.subs != null ? ` · ${short(v.subs)} subs` : ''), `${short(v.views)} views${v.published ? ' · ' + ago(v.published) : ''}`,
      !v.topic ? '<span title="If this channel is mostly about other things, leave it out below">About something else</span>' : '',
      lowNote(v)] })).join('') || `<p class="empty">${nicheShow === 'hits' ? `No channel under ${under} subscribers had a video at ${NICHE_HIT}x or more with ${fmt(NICHE_HIT_VIEWS)} views in the past year.` : 'None.'}</p>`}</div>
    ${list.length > nicheLimit ? `<p><button data-nmore>Show more (${list.length - nicheLimit} left)</button></p>` : ''}
    <h2>The channels</h2><p class="hint">Leave out a channel that has nothing to do with the topic, and the numbers above are counted again.</p>
    <div class="tablebox"><table class="list"><thead><tr><th>Channel</th><th class="n">Subscribers</th><th class="n">Usual views</th><th class="n">Best score here</th><th class="n">Videos here</th><th></th></tr></thead><tbody>${
      [...r.channels].sort((a, b) => (best[b.id] || 0) - (best[a.id] || 0)).map(c => `<tr class="${off.has(c.id) ? 'thin' : ''}"><td><a class="cell" href="#channel/${c.id}">${avatar(c)}<span>${esc(c.title)}<small>${esc(c.handle || '')}</small></span></a></td>
        <td class="n">${c.subs != null ? short(c.subs) : '–'}</td><td class="n">${c.med != null ? short(c.med) : '–'}</td><td class="n">${best[c.id] ? pills(best[c.id]) : '–'}</td><td class="n">${count[c.id] || 0}</td><td class="n"><button class="small" data-noff="${c.id}">${off.has(c.id) ? 'Put back' : 'Leave out'}</button></td></tr>`).join('')}</tbody></table></div>
    <details class="card"><summary>How this is counted</summary><ul>
      <li>YouTube is searched without your account or cookies, with its own filters: this week, this month, this year, and any time. What you watch has no effect. Your country and the language of the topic still do.</li>
      <li>Searches mostly show videos that did well, and different ones each time. So the chances are counted on everything else these small channels uploaded in the past year (up to 30 each), the failed ones too, and not on the videos the search picked. Channels that never show up in a search are still missing, so the real chances are somewhat lower.</li>
      <li>A hit is a video from the past year with ${NICHE_HIT}x the channel's median views or more, and ${fmt(NICHE_HIT_VIEWS)} views or more. That share is much the same in many niches, so compare how many uploads reach ${short(NICHE_REACH)} views too. Shorts and live streams are not counted.</li>
      <li>"Likely" is the range the real number falls in 9 times out of 10, if these uploads and channels are typical for the topic. A small sample makes it wide. Read again adds to the sample: what was found in the last 2 weeks is kept.</li>
      <li>Views per day is an estimate, because YouTube only says "2 weeks ago".</li></ul></details>`;
}

// ---------- events ----------
$('nfForm').onsubmit = e => { e.preventDefault(); runNiches($('nfTopic').value); };
for (const p of ['nf', 'sv', 'kw']) $(p + 'Stop').onclick = () => { if (nicheRunning) { nicheRunning.stop = true; $(p + 'Step').textContent = 'Stopping...'; } };
$('nfSmall').onchange = e => { nicheSmall = +e.target.value; localStorage.setItem('yta-niche-small', nicheSmall); renderNiche(); };
$('nfReport').addEventListener('change', e => { if (e.target.id === 'nfSort') { nicheOrder = e.target.value; renderNiche(); } });
$('nfReport').addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.nsort) { nicheSort = d.nsort; renderNiche(); }
  else if (d.nshow) { nicheShow = d.nshow; nicheLimit = 40; renderNiche(); }
  else if ('nmore' in d) { nicheLimit += 40; renderNiche(); }
  else if (d.nagain) runNiches(d.nagain.replace(/,/g, ' '));
  else if (d.idea) { $('nfTopic').value = d.idea; $('nfTopic').focus(); scrollTo(0, 0); }
  else if (d.noff) {
    const r = niches.find(n => n.id === nicheOpenId);
    r.off = r.off.includes(d.noff) ? r.off.filter(x => x !== d.noff) : [...r.off, d.noff];
    renderNiche();
    await nicheSave(r).catch(err => nicheSay('Not kept: ' + err.message, true));
  } else if (d.ndel) {
    const r = niches.find(n => n.id === d.ndel);
    if (!r || !confirm(`Delete the report about "${r.q}"?`)) return;
    await nicheDelete(r.id);
    if (nicheOpenId) location.hash = '#niche'; else { await readNiches(); renderNiche(); }
  }
});
window.addEventListener('beforeunload', e => { if (nicheRunning) e.preventDefault(); });
