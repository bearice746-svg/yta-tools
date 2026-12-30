// YTA Tools: niche finder, similar videos, and keywords. Searches YouTube for a topic without your YouTube sign-in or cookies, reads the channels it finds,
// and works out how the topic does. The background reads YouTube (NICHE_HANDLERS); Studio counts and keeps the reports.
// Reports are apart from the "Seen on YouTube" collection (db.js): nothing you watched gets into them.
// report: { id, q, at, partial, off: [channel ids left out], videos: [{ id, title, ch, channel, views, p, d, at, in: [where it was found] }],
//           channels: [{ id, title, handle, avatar, subs, med, n, t, ups: [[id, views, upload time or 0]] }] }
//           med = median views of its latest n uploads, null = too few
// in: week, month, year, any = by that search; channel = an upload about the topic, from the channel's page; upload = a hit of the
// channel about something else (only shown as proof, not part of the topic).
// Searches show the videos that did well, and different ones every time. So chances are counted on the other uploads of the
// channels (ups), whether they did well or not, and never on a video that a search picked.

const NICHE_SEARCHES = { week: 'EgQIAxAB', month: 'EgQIBBAB', year: 'EgQIBRAB', any: 'EgIQAQ==' }; // YouTube's own filters: uploaded this ..., videos only
const NICHE_CHANNELS = 60, NICHE_PER_HOUR = 260, NICHE_GAP = 450, NICHE_KEEP = 100;
const NICHE_SEARCH_PER_HOUR = 32, NICHE_SEARCH_GAP = 1500; // YouTube turns searches away much sooner than channel pages
const NICHE_HIT = 3, NICHE_HIT_VIEWS = 5000; // a hit: 3x the channel's median, and 5,000 views or more
const NICHE_REACH = 10000;                   // also counted: how many uploads get this many views, whatever the channel's median
const NICHE_LOW = 300;                       // a median below this makes any score huge

const KW_HOST = 'https://suggestqueries-clients6.youtube.com/*'; // YouTube's search suggestions; asked for when Keywords is first used
const KW_CHECK = 8; // keywords looked up at once: one search each, plus the channels it shows

const nicheId = q => String(q || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 80);

// ---------- reading YouTube (background) ----------
// The normal videos on a search page, in order. Shorts, live and planned streams, and ads are left out. null = not a search page.
function parseSearchPage(html, now = Date.now()) {
  const json = html.match(/ytInitialData\s*=\s*(\{.*?\});<\/script>/s)?.[1];
  if (!json) return null;
  const data = JSON.parse(json), out = [];
  if (!data.contents) return null;
  const text = x => x?.simpleText ?? x?.content ?? (x?.runs || []).map(r => r.text).join('');
  const add = (id, title, ch, channel, views, age, time, url) => {
    const m = String(views).match(/^([\d.,]+) ?(K|M|B|thousand|million|billion)? views?$/i), n = /^no views$/i.test(views) ? 0 : m ? parseCount(m[1], m[2]) : null, days = parseAge(age);
    if (!VIDEO_ID.test(id || '') || !CHANNEL_ID.test(ch || '') || !title || n == null || /^\/shorts\//.test(url || '') || out.some(v => v.id === id)) return;
    out.push({ id, title: title.slice(0, 200), ch, channel: channel || '', views: n, at: now,
      d: /^[\d:]+$/.test(time || '') ? time.split(':').reduce((a, x) => a * 60 + +x, 0) : null, ...(days != null ? { p: Math.round(now - days * 864e5) } : {}) });
  };
  (function walk(x) {
    if (!x || typeof x !== 'object') return;
    const v = x.videoRenderer, l = x.lockupViewModel;
    if (v) {
      const by = (v.ownerText || v.longBylineText)?.runs?.[0];
      add(v.videoId, text(v.title), by?.navigationEndpoint?.browseEndpoint?.browseId, by?.text, text(v.viewCountText), text(v.publishedTimeText), text(v.lengthText), v.navigationEndpoint?.commandMetadata?.webCommandMetadata?.url);
    } else if (l) { // the newer kind of card, already used on channel pages
      const m = l.metadata?.lockupMetadataViewModel, s = JSON.stringify(m || {});
      const parts = (m?.metadata?.contentMetadataViewModel?.metadataRows || []).flatMap(r => r.metadataParts || []).map(p => p.accessibilityLabel || p.text?.content || '');
      add(l.contentId, text(m?.title), s.match(/"browseId":"(UC[\w-]{22})"/)?.[1], parts[0], parts.find(p => /\bviews?$/i.test(p)) || '', parts.find(p => / ago$/i.test(p)) || '',
        JSON.stringify(l.contentImage || {}).match(/"text":"((?:\d+:)?\d+:\d\d)"/)?.[1]);
    } else for (const y of Object.values(x)) walk(y);
  })(data.contents);
  return out;
}

// window.google.ac.h(["rome",[["rome history",0],...]]) -> the suggestions
function parseSuggest(text) {
  try { return JSON.parse(text.slice(text.indexOf('(') + 1, text.lastIndexOf(')')))[1].map(x => nicheId(Array.isArray(x) ? x[0] : x)).filter(Boolean); } catch { return []; }
}

// One page at a time, in the same queue as the badges and with the same pause after an error. -> the page, or '' when it is gone (404)
function nicheFetch(url, search) {
  const p = medQueue.then(async () => {
    const now = Date.now(), key = search ? 'nicheSearchLog' : 'nicheLog', s = await chrome.storage.session.get([key, 'medPause']), medPause = s.medPause || 0;
    const log = (s[key] || []).filter(t => now - t < 36e5), min = ms => `${Math.max(1, Math.ceil(ms / 6e4))} min`;
    if (now < medPause) throw new Error(`YouTube did not answer a moment ago. Try again in ${min(medPause - now)}.`);
    if (log.length >= (search ? NICHE_SEARCH_PER_HOUR : NICHE_PER_HOUR)) throw new Error(`That is enough for this hour, to go easy on YouTube. Try again in ${min(log[0] + 36e5 - now)}.`);
    await chrome.storage.session.set({ [key]: [...log, now] });
    try {
      const r = await fetch(url, { credentials: 'omit', headers: { 'Accept-Language': 'en' }, signal: AbortSignal.timeout(15000) });
      if (!r.ok && r.status !== 404) throw new Error('HTTP ' + r.status);
      const html = r.ok ? await r.text() : '';
      if (search && !html.includes('ytInitialData')) throw new Error('no search page');
      return html;
    } catch (e) {
      // "Failed to fetch" is also what a browser says when YouTube sends the request to its robot check.
      await chrome.storage.session.set({ medPause: Date.now() + MED_PAUSE });
      throw new Error(`YouTube did not answer (${e.message}). It may want fewer requests for a while. Try again in 10 min.`);
    }
  });
  medQueue = p.then(() => monSleep(search ? NICHE_SEARCH_GAP : NICHE_GAP), () => {});
  return p;
}

const NICHE_HANDLERS = {
  async nicheSearch({ q, when }) {
    q = String(q || '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 120);
    if (!q || !Object.hasOwn(NICHE_SEARCHES, when)) throw new Error('nothing to search for');
    if (when === 'week') nicheTidy().catch(() => {});
    const read = async () => parseSearchPage(await nicheFetch('https://www.youtube.com/results?' + new URLSearchParams({ search_query: q, sp: NICHE_SEARCHES[when], hl: 'en', persist_hl: '1' }), true));
    let videos = await read();
    // After many searches in a row YouTube now and then sends a page without results: wait a little, and ask once more.
    if (!videos) { await monSleep(5000); videos = await read(); }
    if (!videos) throw new Error('YouTube sent a page without results.');
    return { ok: true, videos };
  },
  async videoInfo({ id }) {
    if (!VIDEO_ID.test(id || '')) throw new Error('not a YouTube video');
    const d = await refDetails(id);
    if (!d?.title) throw new Error('this video could not be read');
    return { ok: true, video: { id, title: d.title, channel: d.channel || '', ch: d.channelId || '', views: d.views ?? null, at: Date.now(), ...(d.published ? { p: d.published } : {}) } };
  },
  // What YouTube suggests while someone types q, in its order.
  async kwSuggest({ q }) {
    const r = await fetch('https://suggestqueries-clients6.youtube.com/complete/search?' + new URLSearchParams({ client: 'youtube', ds: 'yt', gs_ri: 'youtube', hl: 'en', ie: 'utf-8', oe: 'utf-8', q: String(q).slice(0, 100) }),
      { credentials: 'omit', signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('YouTube gave no suggestions (HTTP ' + r.status + ')');
    return { ok: true, words: parseSuggest(await r.text()) };
  },
  // channel: null = gone, or its page could not be read. Read again after 3 days.
  async nicheChannel({ id }) {
    if (!CHANNEL_ID.test(id || '')) throw new Error('unknown channel');
    const known = await nicheRun('channels', 'readonly', s => s.get(id));
    if (known && Date.now() - known.t < MED_TTL) return { ok: true, channel: known, cached: true };
    const page = parseChannelPage(await nicheFetch(`https://www.youtube.com/channel/${id}/videos?hl=en`), 'videos');
    if (!page) return { ok: true, channel: null };
    const { title, handle, avatar, subs } = page.channel, views = page.videos.slice(0, 30).map(v => v.views);
    // up = its latest uploads, so the ones about a topic can be picked later
    const channel = { id, title, handle, avatar, subs, med: views.length >= 5 ? Math.round(monMedian(views)) : null, n: views.length, t: Date.now(),
      up: page.videos.slice(0, 30).map(({ id, title, views, p, d, at }) => ({ id, title, views, d, at, ...(p ? { p } : {}) })) };
    await nicheRun('channels', 'readwrite', s => s.put(channel));
    return { ok: true, channel };
  }
};

// ---------- counting ----------
const nicheMedian = a => { const s = a.filter(x => x != null).sort((x, y) => x - y), i = s.length >> 1; return !s.length ? null : s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };
// k of n says little when n is small: the share it could really be, 9 times out of 10 (Wilson).
function nicheRange(k, n) {
  if (!n) return null;
  const z = 1.645, p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), w = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [Math.max(0, (c - w) / d), Math.min(1, (c + w) / d)];
}
// The same for uploads, where those of one channel do well or badly together: 30 uploads of one channel are not 30 separate proofs.
// So it draws the channels again and again (always the same draws, so a number doesn't change by itself) and looks how far the share moves.
// list = [[hits, uploads] per channel]
function nicheShareRange(list) {
  list = list.filter(x => x[1]);
  if (list.length < 6) return null;
  if (!list.some(x => x[0])) return [0, nicheRange(0, list.length)[1]];
  let seed = 7;
  const shares = Array.from({ length: 600 }, () => {
    let k = 0, n = 0;
    for (let i = 0; i < list.length; i++) { seed = seed * 48271 % 2147483647; const x = list[seed % list.length]; k += x[0]; n += x[1]; }
    return k / n;
  }).sort((a, b) => a - b);
  return [shares[30], shares[569]];
}
// The middle value of so few and so different numbers moves a lot: where the real one is, 9 times out of 10. null = too few to say.
function nicheMedRange(a) {
  const s = a.filter(x => x != null).sort((x, y) => x - y), w = .822 * Math.sqrt(s.length);
  return s.length < 6 ? null : [s[Math.max(0, Math.floor(s.length / 2 - w))], s[Math.min(s.length - 1, Math.ceil(s.length / 2 + w) - 1)]];
}
// Is a title about the topic? Half of the topic's words must start a word in it ("roman" also finds "Romans").
function nicheAbout(title, q) {
  const words = nicheId(q).split(/[^\p{L}\p{M}\p{N}]+/u).filter(w => w && !NICHE_STOP.has(w)).map(w => w.length > 4 ? w.replace(/s$/, '') : w), t = String(title).toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u);
  return words.length > 0 && words.filter(w => t.some(x => x.startsWith(w))).length >= Math.ceil(words.length / 2);
}
// Puts what was found into one list per video. Ages are rounded down, so the earliest upload time is the closest; the latest look has the views.
function nicheMerge(...lists) {
  const all = new Map();
  for (const v of lists.flat()) {
    const x = all.get(v.id), p = Math.min(x?.p ?? Infinity, v.p ?? Infinity), y = !x ? v : x.at > v.at ? { ...v, ...x } : { ...x, ...v, channel: v.channel || x.channel };
    const out = { ...y, in: [...new Set([...(x?.in || []), ...(v.in || [])])] };
    if (Number.isFinite(p)) out.p = p; else delete out.p;
    all.set(v.id, out);
  }
  return [...all.values()];
}
const nicheHit = (views, med) => med > 0 && views >= NICHE_HIT * med && views >= NICHE_HIT_VIEWS;
const nicheUploads = (c, q) => (c.up || []).map(v => ({ ...v, ch: c.id, channel: c.title, in: [nicheAbout(v.title, q) ? 'channel' : 'upload'] })).filter(v => v.in[0] === 'channel' || nicheHit(v.views, c.med));
// A found video as Studio shows it. c = its channel, or undefined when it was not read.
const nicheView = (v, c) => ({ ...dbView({ ...v, k: 'v' }, { title: c?.title || v.channel, subs: c?.subs, med: { v: c?.med } }), low: c?.med != null && c.med < NICHE_LOW, days: v.p ? (v.at - v.p) / 864e5 : null });

// ---------- similar videos ----------
// What to search for: the title without emoji, hashtags, and signs.
const similarQuery = title => String(title).replace(/#\S+/g, ' ').replace(/[^\p{L}\p{M}\p{N}'’\s]+/gu, ' ').replace(/\s+/g, ' ').trim();
// Keeps the videos that share a word with the title, and counts how many (alike). A search for a long title also brings videos about nothing of it.
function similarRank(title, videos) {
  const words = [...new Set(similarQuery(title).toLowerCase().split(' ').filter(w => w.length > 2 && !NICHE_STOP.has(w)).map(w => w.length > 4 ? w.replace(/s$/, '') : w))];
  return videos.map(v => { const t = similarQuery(v.title).toLowerCase().split(' '); return { ...v, alike: words.filter(w => t.some(x => x.startsWith(w))).length }; }).filter(v => v.alike > 0);
}

// ---------- keywords ----------
const KW_ASK = /^(how|why|what|when|where|who|which|is|are|can|does|do|did|will|should|cara|bagaimana|gimana|kenapa|mengapa|apa|apakah|siapa|kapan|dimana|berapa)\b/i;
// What to type to get more suggestions: the word itself, questions, and the word followed by each letter.
const kwQueries = seed => [seed, ...['how to', 'why', 'what', 'best', 'cara', 'kenapa', 'apa itu'].map(p => `${p} ${seed}`), ...'abcdefghijklmnopqrstuvwxyz'].map(x => x.length === 1 ? `${seed} ${x}` : x);
// check = { videos, channels } of one search for the keyword. Only videos whose channel was read count for "small".
function kwStats(check, word, small = 50000) {
  const byId = new Map(check.channels.map(c => [c.id, c])), videos = check.videos.map(v => nicheView(v, byId.get(v.ch)));
  const words = nicheId(word).split(/[^\p{L}\p{M}\p{N}]+/u).filter(w => w && !NICHE_STOP.has(w)), rates = videos.filter(v => v.rate != null).map(v => v.rate);
  const read = videos.filter(v => v.subs != null), own = read.filter(v => v.subs < small);
  const named = videos.filter(v => { const t = v.title.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u); return words.every(w => t.some(x => x.startsWith(w))); }).length;
  return { videos, n: videos.length, rate: nicheMedian(rates), rateRange: nicheMedRange(rates), read: read.length, small: own.length, best: own.length ? Math.max(...own.map(v => v.views)) : null, named,
    year: videos.filter(v => v.days != null && v.days < 366).length };
}

// ---------- niche report ----------
// small = a channel is small below this many subscribers. A channel that was not read, or hides its subscribers, is never counted as small.
function nicheStats(r, small = 50000) {
  const off = new Set(r.off), byId = new Map(r.channels.map(c => [c.id, c]));
  const videos = r.videos.map(v => ({ ...nicheView(v, byId.get(v.ch)), off: off.has(v.ch), topic: v.in.some(x => x !== 'upload') }));
  const on = videos.filter(v => !v.off && v.topic), fresh = on.filter(v => v.days != null && v.days <= 31), year = on.filter(v => v.days != null && v.days < 366);
  const isSmall = c => c?.subs != null && c.subs < small;
  // Only the past year: an old video had years to collect views, so its score says little.
  const hits = videos.filter(v => !v.off && v.days != null && v.days < 366 && nicheHit(v.views, byId.get(v.channelId)?.med) && isSmall(byId.get(v.channelId))).sort((a, b) => b.ratio - a.ratio);
  const inYear = new Set(year.map(v => v.channelId)), smallOnes = r.channels.filter(c => isSmall(c) && c.med != null && !off.has(c.id) && inYear.has(c.id));
  const picked = new Set(r.videos.filter(v => v.in.some(x => Object.hasOwn(NICHE_SEARCHES, x))).map(v => v.id));
  const each = smallOnes.map(c => {
    const ups = (c.ups || []).filter(([id, , p]) => p && c.t - p < 366 * 864e5 && !picked.has(id));
    return [ups.filter(u => nicheHit(u[1], c.med)).length, ups.length, ups.filter(u => u[1] >= NICHE_REACH).length];
  });
  const add = i => each.reduce((a, x) => a + x[i], 0), made = add(0), tries = add(1), reached = add(2);
  const won = new Set(hits.map(v => v.channelId)).size, sum = {}, total = year.reduce((a, v) => a + v.views, 0);
  for (const v of year) sum[v.channelId] = (sum[v.channelId] || 0) + v.views;
  const top = Object.values(sum).sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0);
  const rates = fresh.map(v => v.rate ?? 0), usual = smallOnes.map(c => c.med);
  return { videos, topic: videos.filter(v => v.topic).length, fresh: fresh.length, freshRate: nicheMedian(rates), freshRange: nicheMedRange(rates), hits, tries, made, chance: tries ? made / tries : null, range: nicheShareRange(each), reach: tries ? reached / tries : null, reachRange: nicheShareRange(each.map(x => [x[2], x[1]])),
    small: smallOnes.length, judged: r.channels.filter(c => c.subs != null && !off.has(c.id) && inYear.has(c.id)).length, won, usual: nicheMedian(usual), usualRange: nicheMedRange(usual), top3: total ? top / total : null, channels: Object.keys(sum).length,
    data: smallOnes.length >= 12 && fresh.length >= 25 && tries >= 150 ? 'good' : smallOnes.length >= 6 && fresh.length >= 12 && tries >= 40 ? 'some' : 'little' };
}

// Phrases of 2 or 3 words that several channels use in their titles and that are not the topic itself.
const NICHE_STOP = new Set(('a an and are as at be by for from has have how i in is it its my of on or our s so t than that the their them they this to vs was we were what when where which who why will with you your not no do does did can all more most ' +
  'ada adalah aku atau bagi bisa buat dalam dan dari dengan di gak ini itu jadi juga kalau kamu karena ke kita lagi mau nya oleh pada saat saja sama sampai satu sudah tapi tidak untuk yang ya video official full new part episode ep').split(' '));
function nicheIdeas(videos, q, max = 14) {
  const topic = new Set(nicheId(q).split(' ')), found = new Map();
  for (const v of videos) {
    const seen = new Set();
    // A phrase does not run across punctuation.
    for (const bit of v.title.toLowerCase().split(/[^\p{L}\p{M}\p{N}'’\s]+/u)) {
      const w = bit.split(/\s+/).map(x => x.replace(/^['’]+|['’]+$/g, '')).filter(Boolean);
      for (let i = 0; i < w.length; i++) for (const n of [2, 3]) {
        const x = w.slice(i, i + n);
        if (x.length < n || NICHE_STOP.has(x[0]) || NICHE_STOP.has(x.at(-1)) || /^\d+$/.test(x[0]) || /^\d+$/.test(x.at(-1)) || x.every(y => topic.has(y))) continue;
        seen.add(x.join(' '));
      }
    }
    for (const s of seen) { const f = found.get(s) || { text: s, ch: new Set(), rates: [] }; f.ch.add(v.channelId); f.rates.push(v.rate); found.set(s, f); }
  }
  const list = [...found.values()].filter(f => f.ch.size >= 3).map(f => ({ text: f.text, channels: f.ch.size, rate: nicheMedian(f.rates) })).sort((a, b) => b.channels - a.channels || b.text.length - a.text.length);
  // "fall of rome" makes "of rome" and "fall of" pointless unless more channels use those.
  return list.filter(f => !list.some(g => g !== f && g.channels >= f.channels && g.text.length > f.text.length && ` ${g.text} `.includes(` ${f.text} `))).slice(0, max);
}

// ---------- reports, only in this browser ----------
let nicheOpen = null;
function nicheConnect() {
  return nicheOpen ??= new Promise((ok, no) => {
    const r = indexedDB.open('yta-niche', 2);
    // similar: { id, title, channel, ch, views, p, at, partial, videos, channels }; keywords: { id, q, at, words: [{ t, top }], checks: { word: { at, videos, channels } } }
    r.onupgradeneeded = () => { for (const s of ['reports', 'channels', 'similar', 'keywords']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); };
    r.onsuccess = () => { r.result.onclose = r.result.onversionchange = () => { r.result.close(); nicheOpen = null; }; ok(r.result); };
    r.onerror = () => { nicheOpen = null; no(r.error); };
  });
}
async function nicheRun(store, mode, fn) {
  const t = (await nicheConnect()).transaction(store, mode);
  return new Promise((ok, no) => {
    const q = fn(t.objectStore(store));
    t.oncomplete = () => ok(q?.result);
    t.onerror = t.onabort = () => no(t.error || new Error('the reports could not be used'));
  });
}
// store = reports, similar, or keywords; the newest NICHE_KEEP of each are kept
const nicheAll = async (store = 'reports') => (await nicheRun(store, 'readonly', s => s.getAll())).sort((a, b) => b.at - a.at);
async function nicheSave(r, store = 'reports') {
  await nicheRun(store, 'readwrite', s => s.put(r));
  for (const old of (await nicheAll(store)).slice(NICHE_KEEP)) await nicheDelete(old.id, store);
}
const nicheDelete = (id, store = 'reports') => nicheRun(store, 'readwrite', s => s.delete(id));
// Channel numbers older than 3 days are read again anyway.
const nicheTidy = () => nicheRun('channels', 'readwrite', s => { s.openCursor().onsuccess = e => { const c = e.target.result; if (c) { if (Date.now() - c.value.t > MED_TTL) c.delete(); c.continue(); } }; });
