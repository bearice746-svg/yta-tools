// YTA Tools: content script on youtube.com
(() => {
  if (window.__ytaContent) return;
  window.__ytaContent = true;

  const DEFAULTS = { folder: 'YTA', perChannel: true, shortsPortrait: true, hoverButton: true, toolbar: true, outlier: true, feedOutlier: true, dim: 0, collect: true };
  let S = { ...DEFAULTS };
  chrome.storage.sync.get(DEFAULTS).then(v => { S = v; refresh(); });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area === 'local') {
      if (ch.mock) { MOCK = ch.mock.newValue || null; clearMock(); applyMock(); }
      if (ch.refs || ch.chans) loadSaved();
      return;
    }
    for (const k in ch) if (k in S) S[k] = ch[k].newValue;
    if (!S.hoverButton) document.querySelectorAll('.yta-dl, .yta-star').forEach(e => e.remove());
    refresh();
  });

  // ---------- util ----------
  const send = m => chrome.runtime.sendMessage(m).catch(e => ({ ok: false, error: e.message }));

  function parseVideo(url) {
    try {
      const u = new URL(url, location.href);
      if (u.hostname === 'youtu.be') {
        const id = u.pathname.slice(1, 12);
        return /^[\w-]{11}$/.test(id) ? { id, isShort: false } : null;
      }
      if (!/(^|\.)youtube\.com$/.test(u.hostname)) return null;
      let m = u.pathname.match(/^\/shorts\/([\w-]{11})/);
      if (m) return { id: m[1], isShort: true };
      m = u.pathname.match(/^\/live\/([\w-]{11})/);
      if (m) return { id: m[1], isShort: false };
      const v = u.pathname === '/watch' && u.searchParams.get('v');
      if (v && /^[\w-]{11}$/.test(v)) return { id: v, isShort: false };
    } catch {}
    return null;
  }

  const videoUrl = v => v.isShort ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}`;

  let toastTimer;
  function toast(text, error) {
    let t = document.getElementById('yta-toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'yta-toast';
      document.body.appendChild(t);
    }
    t.textContent = text;
    t.classList.toggle('err', !!error);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), error ? 4000 : 2500);
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch {}
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }

  const isVisible = el => el.getClientRects().length > 0;
  // Don't force position:relative on elements YouTube already positions (e.g. absolute in search results).
  function makeHost(el, cls = 'yta-host') {
    el.classList.add(cls);
    if (getComputedStyle(el).position === 'static') el.classList.add('yta-rel');
  }

  // ---------- 1. download thumbnail ----------
  async function doThumb(v, btn) {
    btn?.classList.add('busy');
    const r = await send({ type: 'thumb', ...v });
    btn?.classList.remove('busy');
    if (r?.ok) {
      toast(`Thumbnail saved (${r.res})`);
      if (btn) { btn.classList.add('done'); setTimeout(() => btn.classList.remove('done'), 1500); }
    } else toast('Failed: ' + (r?.error || 'no response, reload the tab'), true);
  }

  // Which videos and channels are in the Studio library, to show it on the save buttons.
  let savedIds = new Set(), savedRefs = []; // savedRefs: only the id, folders, and note of each
  async function loadSaved() {
    const { refs = [], chans = [] } = await chrome.storage.local.get(['refs', 'chans']);
    savedRefs = [...refs, ...chans].map(r => ({ id: r.id, folders: foldersOf(r), note: r.note || '' }));
    savedIds = new Set(savedRefs.map(r => r.id));
    drawFolders();
    drawSaved();
  }
  loadSaved();

  // Saves a video without opening it. The background looks up its title, channel, and views.
  async function doStar(v, btn) {
    if (savedIds.has(v.id)) return openFolders(v.id, 'In your library');
    if (btn.classList.contains('busy')) return;
    closeFolders(); // still open for the previous video: a folder picked now would go to the wrong one
    btn.classList.add('busy');
    const r = await send({ type: 'refAdd', ...v });
    btn.classList.remove('busy');
    if (!r?.ok) return toast('Not saved to library: ' + (r?.error || 'no response, reload the tab'), true);
    savedIds.add(v.id);
    markStar(btn);
    openFolders(v.id, 'Saved to library');
  }

  // Small panel after saving: write why it is interesting, put it in a folder, or do nothing and it closes by itself.
  // link = also copy "ref: <link> <reason>" when the note is saved (the Save button on a video page).
  let folderFor = null, folderTimer;
  const noteField = () => document.querySelector('#yta-folders .yta-note');
  function openFolders(id, text, link = '') {
    if (folderFor && folderFor !== id) closeFolders();
    folderFor = id;
    let p = document.getElementById('yta-folders');
    if (!p) {
      p = document.createElement('div');
      p.id = 'yta-folders';
      p.innerHTML = `<div class="yta-fhead"></div><input class="yta-note" placeholder="Why is it interesting?" maxlength="5000">
        <div class="yta-fchips"></div><input class="yta-fnew" placeholder="New folder, then Enter" maxlength="40">`;
      const add = p.querySelector('.yta-fnew'), note = p.querySelector('.yta-note');
      p.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (b) setFolder(b.dataset.name, !b.classList.contains('on'));
      });
      // Typing here must not trigger YouTube's shortcuts (k = pause, f = full screen).
      for (const type of ['keydown', 'keyup', 'keypress']) p.addEventListener(type, e => {
        e.stopPropagation();
        if (type !== 'keydown' || e.isComposing) return;
        if (e.key === 'Escape') closeFolders();
        if (e.key === 'Enter' && e.target === add && folderName(add.value)) { setFolder(folderName(add.value), true); add.value = ''; }
        if (e.key === 'Enter' && e.target === note) { saveNote(true); note.blur(); }
      });
      note.addEventListener('change', () => saveNote());
      p.addEventListener('mouseenter', () => clearTimeout(folderTimer));
      p.addEventListener('mouseleave', closeFoldersSoon);
      p.addEventListener('focusout', closeFoldersSoon);
      document.body.appendChild(p);
    }
    p.dataset.link = link;
    p.querySelector('.yta-fhead').textContent = text;
    p.querySelector('.yta-fnew').value = '';
    const note = noteField();
    note.value = note.dataset.saved = savedRefs.find(r => r.id === id)?.note || '';
    drawFolders();
    if (link) note.focus();
    closeFoldersSoon();
  }
  async function saveNote(enter) {
    const f = noteField(), id = folderFor;
    if (!f || !id) return;
    const note = f.value.trim(), link = f.parentElement.dataset.link;
    if (note === f.dataset.saved.trim()) return;
    f.dataset.saved = note;
    const copied = enter && link && await copy(`ref: ${link} ${note}`.trim());
    const r = await send({ type: 'refNote', id, note });
    toast(r?.ok ? 'Note saved' + (copied ? ' + copied' : '') : 'Note not saved: ' + (r?.error || 'no response, reload the tab'), !r?.ok);
  }
  function closeFolders() {
    clearTimeout(folderTimer);
    saveNote(); // what was typed is never lost
    folderFor = null;
    document.getElementById('yta-folders')?.remove();
  }
  function closeFoldersSoon() {
    clearTimeout(folderTimer);
    folderTimer = setTimeout(() => {
      const p = document.getElementById('yta-folders');
      if (p && !p.matches(':hover') && !p.contains(document.activeElement)) closeFolders();
    }, 6000);
  }
  function drawFolders() {
    const box = document.querySelector('#yta-folders .yta-fchips');
    if (!box || !folderFor) return;
    const ref = savedRefs.find(r => r.id === folderFor), all = folderList(savedRefs);
    // The folders it is in, then the ones used most recently.
    const list = [...all.filter(f => inFolder(ref, f.name)), ...all.filter(f => !inFolder(ref, f.name))].slice(0, 12);
    box.replaceChildren(...list.map(f => {
      const b = document.createElement('button');
      b.dataset.name = f.name;
      b.textContent = (inFolder(ref, f.name) ? '✓ ' : '') + f.name;
      b.classList.toggle('on', inFolder(ref, f.name));
      return b;
    }));
  }
  async function setFolder(name, on) {
    const r = await send({ type: 'refFolders', ids: [folderFor], [on ? 'add' : 'remove']: [name] });
    if (!r?.ok) toast('Folder not changed: ' + (r?.error || 'no response, reload the tab'), true);
    closeFoldersSoon();
  }

  // YouTube reuses cards for other videos, so look at the link again each time.
  function markStar(b) {
    const saved = savedIds.has(parseVideo(b.closest('a[href]')?.href || '')?.id);
    b.classList.toggle('saved', saved);
    b.title = saved ? 'In your library (YTA)' : 'Save to library (YTA)';
  }

  // The download and save buttons appear when hovering any thumbnail (home, search, channel, suggestions, Shorts).
  const MEDIA = 'img, video, yt-image, yt-thumbnail-view-model';
  document.addEventListener('mouseover', e => {
    if (!S.hoverButton) return;
    const a = e.target.closest?.('a[href]');
    if (!a) return;
    const star = a.querySelector(':scope > .yta-star');
    if (star) return markStar(star);
    if (!parseVideo(a.href) || !a.querySelector(MEDIA)) return;
    // The video preview that covers a thumbnail (home, search) is a link without a height of its own. Making it
    // position:relative would collapse the video inside.
    const flat = !a.offsetHeight && a.querySelector('video');
    const r = (flat || a).getBoundingClientRect();
    if (r.width < 100 || r.height < 56) return;
    if (flat) a.classList.add('yta-host'); else makeHost(a);
    for (const [cls, icon] of [['yta-dl', 'download'], ['yta-star', 'library']]) {
      const b = document.createElement('div');
      b.className = cls;
      b.setAttribute('role', 'button');
      b.innerHTML = ytaIcon(icon);
      a.appendChild(b);
      if (cls === 'yta-star') markStar(b); else b.title = 'Download thumbnail (YTA)';
    }
  }, { passive: true });

  // Catch clicks on the buttons before YouTube can open the video.
  for (const type of ['click', 'auxclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup']) {
    window.addEventListener(type, e => {
      const b = e.target.closest?.('.yta-dl, .yta-star');
      if (!b) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (type === 'click') {
        const v = parseVideo(b.closest('a[href]')?.href || '');
        if (v) (b.classList.contains('yta-star') ? doStar : doThumb)(v, b);
      }
    }, true);
  }

  // ---------- 2. save frame ----------
  function activeVideo() {
    let best = null, area = 0;
    for (const v of document.querySelectorAll('video')) {
      if (!v.videoWidth || v.readyState < 2) continue;
      const r = v.getBoundingClientRect();
      const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
      const h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
      if (w * h > area) { area = w * h; best = v; }
    }
    return best;
  }

  async function grabFrame() {
    const v = parseVideo(location.href);
    if (!v) { toast('Open a video or Shorts page first', true); return { ok: false }; }
    const vid = activeVideo();
    if (!vid) { toast('Video has not loaded yet', true); return { ok: false }; }
    const c = document.createElement('canvas');
    c.width = vid.videoWidth;
    c.height = vid.videoHeight;
    let dataUrl;
    try {
      c.getContext('2d').drawImage(vid, 0, 0);
      dataUrl = c.toDataURL('image/png');
    } catch (e) {
      toast('Could not grab the frame: ' + e.message, true);
      return { ok: false };
    }
    const r = await send({ type: 'frame', id: v.id, dataUrl, time: vid.currentTime });
    toast(r?.ok ? `Frame saved ${c.width}x${c.height}` : 'Failed: ' + r?.error, !r?.ok);
    return r;
  }

  // ---------- 3. info + tags ----------
  function pagePR(id) {
    return new Promise(res => {
      const nonce = Math.random().toString(36).slice(2);
      const on = e => {
        if (e.source !== window || e.data?.src !== 'yta-page' || e.data.nonce !== nonce) return;
        window.removeEventListener('message', on);
        clearTimeout(t);
        res(e.data.pr);
      };
      const t = setTimeout(() => { window.removeEventListener('message', on); res(null); }, 1500);
      window.addEventListener('message', on);
      window.postMessage({ src: 'yta-content', type: 'getPR', id, nonce }, '*');
    });
  }

  const fmtNum = n => Number(n || 0).toLocaleString('en-US');
  function fmtDur(s) {
    s = +s || 0;
    const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return (h ? `${h}:${String(m).padStart(2, '0')}` : m) + ':' + String(x).padStart(2, '0');
  }

  async function videoData(id) {
    const pr = await pagePR(id);
    if (pr) return pr;
    const r = await send({ type: 'details', id });
    if (!r?.ok) throw new Error(r?.error || 'could not read video data');
    return r.pr;
  }
  const publishedOf = mf => Date.parse(mf?.publishDate || mf?.uploadDate) || undefined;

  async function infoText() {
    const v = parseVideo(location.href);
    if (!v) throw new Error('Open a video or Shorts page first');
    const pr = await videoData(v.id);
    const d = pr.videoDetails, mf = pr.microformat?.playerMicroformatRenderer || {};
    const views = +d.viewCount || (await send({ type: 'stats', id: v.id }))?.views || null;
    const pub = (mf.publishDate || mf.uploadDate || '').slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    const days = pub ? Math.max(1, Math.round((Date.now() - new Date(pub)) / 864e5)) : null;
    const tags = d.keywords || [];
    return [
      `## ${d.title}`,
      '',
      `- Link: ${videoUrl(v)}`,
      `- Channel: ${d.author}${mf.ownerProfileUrl ? ` (${mf.ownerProfileUrl})` : ''}`,
      `- Format: ${v.isShort ? 'Shorts' : 'Video'} · ${fmtDur(d.lengthSeconds)}`,
      `- Upload: ${pub || '?'}${days ? ` (${days} day${days === 1 ? '' : 's'} ago)` : ''}`,
      `- Views: ${views ? fmtNum(views) : '?'} as of ${today}${views && days ? ` (~${fmtNum(Math.round(views / days))}/day)` : ''}`,
      mf.category ? `- Category: ${mf.category}` : null,
      `- Tags (${tags.length}): ${tags.join(', ') || '(none)'}`,
      `- Thumbnail: https://i.ytimg.com/vi/${d.videoId}/maxresdefault.jpg`,
      '',
      '### Description',
      '',
      d.shortDescription || '(empty)'
    ].filter(x => x !== null).join('\n');
  }

  async function copyInfo() {
    try {
      const ok = await copy(await infoText());
      toast(ok ? 'Info + tags copied (Markdown)' : 'Could not copy', !ok);
    } catch (e) { toast(e.message, true); }
  }

  // ---------- 4. ref: save to the Studio library + copy "ref: <link> <reason>" ----------
  async function saveRef(note) {
    const v = parseVideo(location.href);
    if (!v) return { ok: false, error: 'Open a video or Shorts page first' };
    const pr = await pagePR(v.id), d = pr?.videoDetails;
    const info = d && { title: d.title, channel: d.author, channelId: d.channelId, views: +d.viewCount || null, published: publishedOf(pr.microformat?.playerMicroformatRenderer) };
    return send({ type: 'refAdd', ...v, note, info });
  }

  async function refClick(btn) {
    const v = parseVideo(location.href);
    if (!v) return toast('Open a video or Shorts page first', true);
    const link = videoUrl(v), copied = await copy(`ref: ${link} ${savedRefs.find(r => r.id === v.id)?.note || ''}`.trim());
    btn?.classList.add('busy');
    const r = await saveRef();
    btn?.classList.remove('busy');
    if (!r?.ok) return toast('Not saved to library: ' + (r?.error || 'no response, reload the tab'), true);
    openFolders(v.id, (r.updated ? 'In your library' : 'Saved to library') + (copied ? ', link copied' : ''), link);
  }

  // ---------- 5. outlier badges on a channel's Videos/Shorts/Live tabs ----------
  const GRID_RE = /^\/(@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)\/(videos|shorts|streams)\/?$/;
  const ITEM_SEL = 'ytd-rich-item-renderer, ytd-grid-video-renderer, ytd-reel-item-renderer';
  const BOX_SEL = ITEM_SEL + ', ytd-video-renderer, ytd-compact-video-renderer, ytd-playlist-video-renderer, yt-lockup-view-model, ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2';

  // The visible text is sometimes just "49M"; the word "views" is in the aria-label ("49 million views").
  function viewText(el) {
    const labels = [...el.querySelectorAll('[aria-label]')].map(n => n.getAttribute('aria-label')).filter(x => x.length < 200);
    return (el.innerText || '') + '\n' + labels.join('\n');
  }

  const median = arr => {
    const s = [...arr].sort((a, b) => a - b), n = s.length;
    return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0;
  };

  function thumbAnchor(box) {
    for (const a of box.querySelectorAll('a[href]')) if (parseVideo(a.href) && a.querySelector(MEDIA)) return a;
    return null;
  }

  function cardTitle(box, a) {
    const t = box?.querySelector('#video-title, h3 a[title], h3, .yt-lockup-metadata-view-model__title, [class*="MetadataTitle"]');
    return (t?.getAttribute('title') || t?.textContent || a.getAttribute('aria-label') || a.title || '').replace(/\s+/g, ' ').trim();
  }

  // Cards of channels whose median is known go to the collection behind "Seen on YouTube": each once per page load, a few seconds apart.
  const noted = new Set();
  let toNote = [], noteLater = 0;
  function noteCard(card) {
    if (!S.collect || noted.has(card.id) || !card.path) return;
    noted.add(card.id);
    const time = card.text.match(/(?:^|\n)[ \t]*((?:\d{1,2}[:.])?\d{1,2}[:.]\d\d)[ \t]*(?=\n|$)/)?.[1];
    toNote.push({ id: card.id, path: card.path, tab: card.tab, title: cardTitle(card.el, card.a), views: card.views, days: card.days, d: time ? time.split(/[:.]/).reduce((x, n) => x * 60 + +n, 0) : null });
    noteLater ||= setTimeout(() => { noteLater = 0; send({ type: 'seen', items: toNote.splice(0, 200) }); }, 4000);
  }

  const clearBadges = () => document.querySelectorAll('.yta-badge').forEach(b => b.remove());

  // days = how old the card says the video is, or null.
  // dim = also fade the card when its score is below the chosen one (content.css does it, so it goes away with the badge).
  function setBadge(a, v, med, source, id, days, dim) {
    const r = v / med, rate = perDay(v, days);
    let b = a.querySelector(':scope > .yta-badge');
    if (!b) { b = document.createElement('div'); makeHost(a); a.appendChild(b); }
    // Only write when different, so the MutationObserver doesn't trigger endless rescans.
    const cls = 'yta-badge ' + ratioLevel(r) + (dim && S.dim > 0 && r < S.dim ? ' yta-dim' : '');
    const txt = ratioText(r) + (rate != null ? ` ${shortNum(rate)}/day` : '');
    const tip = `${fmtNum(v)} views, median of ${source} = ${fmtNum(Math.round(med))}` + (rate != null ? `\nAbout ${fmtNum(rate)} views per day since the upload` : '');
    if (b.className !== cls) b.className = cls;
    if (b.textContent !== txt) {
      const x = document.createElement('b');
      x.textContent = ratioText(r);
      b.replaceChildren(x, txt.slice(x.textContent.length));
    }
    if (b.title !== tip) b.title = tip;
    if (b.dataset.id !== id) b.dataset.id = id;
  }

  // YouTube reuses cards for other videos: drop badges that belong to the previous one, also off screen.
  function dropOldBadges() {
    for (const b of document.querySelectorAll('.yta-badge')) {
      if (parseVideo(b.closest('a[href]')?.href || '')?.id !== b.dataset.id) b.remove();
    }
  }

  const medians = new Map(); // "@handle", "@handle/shorts", or video id -> { m, n, path, id, subs }
  let feedWait = 0;

  const medOf = r => r?.ok ? { m: r.m, n: r.n, path: r.path, id: r.id, subs: r.subs } : { m: null, n: 0 };
  // The median of a channel's latest uploads of one kind (videos, shorts, streams): the same number everywhere.
  // null = unknown (too few uploads), undefined = YouTube can't be asked right now.
  const medAsked = new Map();
  async function channelMedian(path, tab) {
    const key = tab === 'videos' ? path : `${path}/${tab}`;
    if (!medians.has(key) && !medAsked.has(key)) {
      if (Date.now() < feedWait) return undefined;
      medAsked.set(key, send({ type: 'median', path, tab }).then(r => {
        medAsked.delete(key);
        if (r?.wait) feedWait = Date.now() + r.wait;
        else medians.set(key, medOf(r));
      }));
    }
    await medAsked.get(key);
    const med = medians.get(key);
    return med ? (med.m ? { ...med, what: { videos: 'videos', shorts: 'Shorts', streams: 'live streams' }[tab] } : null) : undefined;
  }
  const channelInfo = (path, tab) => medians.get(tab === 'videos' ? path : `${path}/${tab}`);
  async function gridMedian() {
    const g = location.pathname.match(GRID_RE);
    if (!g) return null;
    let path = g[1];
    try { path = decodeURIComponent(path); } catch {}
    return channelMedian(path, g[2]);
  }

  async function scanOutliers() {
    if (!GRID_RE.test(location.pathname)) return scanFeed();
    if (!S.outlier) return clearBadges();
    const page = location.pathname;
    const latest = await gridMedian();
    if (location.pathname !== page || !S.outlier) return;
    dropOldBadges();
    const data = [];
    for (const el of document.querySelectorAll(ITEM_SEL)) {
      if (!isVisible(el)) continue;
      const text = viewText(el), v = parseViews(text);
      if (v != null) data.push({ el, v, text, days: parseAge(text) });
    }
    // Without it, compare with the videos on screen. Sorted by Popular that median is too high, but it is all there is.
    if (!latest && data.length < 6) return;
    const med = latest?.m || median(data.map(d => d.v)) || 1;
    const source = latest ? `the channel's ${latest.n} latest ${latest.what}` : `${data.length} visible videos`;
    for (const { el, v, text, days } of data) {
      const a = thumbAnchor(el);
      if (!a) continue;
      const { id } = parseVideo(a.href);
      setBadge(a, v, med, source, id, days);
      if (latest && !el.hasAttribute('data-yta-mock')) noteCard({ el, a, id, text, views: v, days, path: latest.path, tab: location.pathname.match(GRID_RE)[2] });
    }
  }

  // Home, search, suggestions, subscriptions: every card is another channel, so the background looks up
  // each channel's median. Only for cards on screen, one at a time.
  const FEED_SEL = 'ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, #secondary yt-lockup-view-model';
  const feedOk = () => S.feedOutlier && (['/', '/results', '/watch'].includes(location.pathname) || location.pathname.startsWith('/feed/'));
  let feedBusy = false;

  function feedCards() {
    dropOldBadges();
    const cards = [];
    for (const el of document.querySelectorAll(FEED_SEL)) {
      const box = el.getBoundingClientRect();
      if (!box.width || box.bottom < 0 || box.top > innerHeight) continue;
      const a = thumbAnchor(el), v = a && parseVideo(a.href);
      if (!v || v.isShort) continue;
      const text = el.hasAttribute('data-yta-mock') ? '' : viewText(el), views = parseViews(text);
      if (views == null) { a.querySelector(':scope > .yta-badge')?.remove(); continue; }
      const link = el.querySelector('a[href^="/@"], a[href^="/channel/UC"], a[href^="/c/"], a[href^="/user/"]')?.getAttribute('href') || '';
      let path = link.match(/^\/(@[^/?#]+|(?:channel|c|user)\/[^/?#]+)/)?.[1] || '';
      try { path = decodeURIComponent(path); } catch {}
      cards.push({ el, a, text, id: v.id, views, days: parseAge(text), path, key: path || v.id });
    }
    return cards;
  }

  async function scanFeed() {
    if (!feedOk()) return clearBadges();
    if (feedBusy) return;
    feedBusy = true;
    try {
      while (feedOk() && !document.hidden) {
        let next = null;
        for (const c of feedCards()) { // read the page again each time: the user keeps scrolling
          const med = medians.get(c.key);
          if (med?.m) {
            setBadge(c.a, c.views, med.m, `the channel's ${med.n} latest videos`, c.id, c.days, true);
            noteCard({ ...c, path: med.path, tab: 'videos' });
          } else if (!med) next ??= c;
        }
        if (!next || Date.now() < feedWait) break;
        const r = await send({ type: 'median', id: next.id, path: next.path });
        if (r?.wait) { feedWait = Date.now() + r.wait; break; }
        const med = medOf(r);
        medians.set(next.key, med);
        if (r?.path) medians.set(r.path, med);
      }
    } finally { feedBusy = false; }
  }

  // Not a debounce: on video pages something changes all the time, so that would never fire.
  let feedTimer = 0;
  function feedSoon() {
    if (feedTimer || !feedOk()) return;
    feedTimer = setTimeout(() => { feedTimer = 0; if (!GRID_RE.test(location.pathname)) scanFeed(); }, 1000);
  }
  window.addEventListener('scroll', feedSoon, { passive: true });
  document.addEventListener('visibilitychange', feedSoon);

  // ---------- 6. collect videos on the page (for bulk download) ----------
  function pageName() {
    let t = document.title.replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube$/, '').trim();
    const g = location.pathname.match(GRID_RE);
    if (g) t += ' - ' + g[2];
    return t || 'YouTube';
  }

  async function collect() {
    const latest = await gridMedian();
    const seen = new Set(), items = [];
    for (const a of document.querySelectorAll('a[href]')) {
      const v = parseVideo(a.href);
      if (!v || seen.has(v.id) || !a.querySelector(MEDIA) || !isVisible(a)) continue;
      if (a.closest('ytd-video-preview, #video-preview, ytd-miniplayer, #yta-bar')) continue;
      seen.add(v.id);
      const box = a.closest(BOX_SEL);
      items.push({ ...v, title: cardTitle(box, a), views: box ? parseViews(viewText(box)) : null });
    }
    if (GRID_RE.test(location.pathname)) {
      const med = latest?.m || median(items.filter(i => i.views != null).map(i => i.views));
      if (med) for (const i of items) if (i.views != null) i.ratio = +(i.views / med).toFixed(2);
    }
    return { items, page: pageName() };
  }

  // ---------- 7. transcript (via YouTube's "Show transcript" panel) ----------
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function waitFor(fn, ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) { const r = fn(); if (r) return r; await sleep(250); }
    return null;
  }
  const SEG_SEL = 'transcript-segment-view-model, ytd-transcript-segment-renderer';
  const transcriptPanel = () => document.querySelector(SEG_SEL)?.closest('ytd-engagement-panel-section-list-renderer') || null;
  const panelOpen = p => !!p && /EXPANDED/.test(p.getAttribute('visibility') || '') && isVisible(p);
  const segSig = p => {
    const s = p ? [...p.querySelectorAll(SEG_SEL)] : [];
    return s.length + '|' + s.slice(0, 3).map(x => x.textContent).join('|') + '|' + (s.at(-1)?.textContent || '');
  };

  function readSegments(panel) {
    const first = panel.querySelector(SEG_SEL);
    const scope = first.closest('yt-section-list-renderer, ytd-transcript-segment-list-renderer, #segments-container') || panel;
    const rows = [];
    for (const el of scope.querySelectorAll(SEG_SEL + ', timeline-chapter-view-model, ytd-transcript-section-header-renderer')) {
      if (el.matches(SEG_SEL)) {
        const ts = (el.querySelector('.ytwTranscriptSegmentViewModelTimestamp, .segment-timestamp')?.textContent || '').trim();
        const tx = (el.querySelector('.ytAttributedStringHost, .segment-text, yt-formatted-string')?.textContent || '').replace(/\s+/g, ' ').trim();
        if (tx) rows.push({ ts, tx });
      } else {
        const h = (el.innerText || '').split('\n').map(x => x.trim()).filter(Boolean)[0];
        if (h && !/^\d+:\d+/.test(h)) rows.push({ chapter: h });
        else if (h) rows.push({ chapter: (el.innerText || '').split('\n').map(x => x.trim()).filter(Boolean).find(x => !/^\d+:\d+(:\d+)?$/.test(x)) || h });
      }
    }
    return rows;
  }

  let tCache = null;
  async function getTranscript() {
    const v = parseVideo(location.href);
    if (!v) throw new Error('Open a video page first');
    if (v.isShort) throw new Error('YouTube has no transcript panel for Shorts');
    if (tCache?.id === v.id) return tCache;
    const before = transcriptPanel();
    const wasOpen = panelOpen(before);
    const sigBefore = segSig(before);
    let btn = document.querySelector('ytd-video-description-transcript-section-renderer button');
    if (!btn) {
      document.querySelector('ytd-watch-metadata #description-inline-expander #expand, ytd-text-inline-expander #expand, #description #expand')?.click();
      btn = await waitFor(() => document.querySelector('ytd-video-description-transcript-section-renderer button'), 3000);
    }
    if (!btn) throw new Error('This video has no transcript (no "Show transcript" button)');
    btn.click();
    let panel = await waitFor(() => { const p = transcriptPanel(); return panelOpen(p) ? p : null; }, 12000);
    if (!panel) throw new Error('The transcript did not load, try again');
    // The panel may still hold the previous video's transcript (navigation without reload): wait for it to change.
    if (segSig(panel) === sigBefore) await waitFor(() => segSig(transcriptPanel()) !== sigBefore, sigBefore.startsWith('0|') ? 2500 : 6000);
    panel = transcriptPanel();
    let n = -1;
    for (let i = 0; i < 10; i++) { const c = panel.querySelectorAll(SEG_SEL).length; if (c === n) break; n = c; await sleep(400); }
    const rows = readSegments(panel);
    if (!wasOpen) panel.querySelector('#visibility-button button, button[aria-label="Close"]')?.click();
    if (!rows.some(r => r.tx)) throw new Error('The transcript is empty');

    const pr = await pagePR(v.id);
    const d = pr?.videoDetails || {};
    const meta = d.title ? { title: d.title, channel: d.author } : await send({ type: 'oembed', id: v.id });
    const lang = (panel.querySelector('[aria-label*="language" i], yt-sort-filter-sub-menu-renderer')?.innerText || '').trim().split('\n')[0];
    const timed = rows.map(r => r.chapter ? `\n### ${r.chapter}\n` : `[${r.ts}] ${r.tx}`).join('\n').replace(/^\n+/, '');
    const paras = [];
    let cur = '';
    for (const r of rows) {
      if (r.chapter) { if (cur) paras.push(cur.trim()); paras.push(`### ${r.chapter}`); cur = ''; continue; }
      cur += r.tx + ' ';
      if (cur.length > 600 && /[.?!]["')\]]?\s*$/.test(cur)) { paras.push(cur.trim()); cur = ''; }
    }
    if (cur) paras.push(cur.trim());
    const count = rows.filter(r => r.tx).length;
    const words = rows.reduce((a, r) => a + (r.tx ? r.tx.split(/\s+/).length : 0), 0);
    const md = [
      `# Transcript: ${meta.title || v.id}`,
      '',
      `- Link: ${videoUrl(v)}`,
      `- Channel: ${meta.channel || '?'}`,
      d.lengthSeconds ? `- Duration: ${fmtDur(d.lengthSeconds)}` : null,
      lang ? `- Transcript language: ${lang}` : null,
      `- ${count} lines, ${words.toLocaleString('en-US')} words, retrieved ${new Date().toISOString().slice(0, 10)}`,
      '',
      '## With timestamps',
      '',
      timed,
      '',
      '## Plain text',
      '',
      paras.join('\n\n'),
      ''
    ].filter(x => x !== null).join('\n');
    tCache = { id: v.id, md, count, words, title: meta.title, channel: meta.channel, saved: false };
    return tCache;
  }

  async function saveTranscript() {
    const t = await getTranscript();
    if (!t.saved) {
      const r = await send({ type: 'text', sub: 'transcript', id: t.id, title: t.title, channel: t.channel, ext: 'md', text: t.md });
      if (!r?.ok) throw new Error('Could not save: ' + (r?.error || ''));
      t.saved = true;
    }
    return t;
  }

  async function transcriptClick(btn) {
    const cached = tCache && tCache.id === parseVideo(location.href)?.id;
    btn?.classList.add('busy');
    if (!cached) toast('Getting transcript...');
    try {
      const t = await saveTranscript();
      const ok = await copy(t.md);
      toast(ok ? `Transcript saved + copied (${t.count} lines, ${t.words.toLocaleString('en-US')} words)`
        : 'Transcript saved to Downloads. Click Transcript again to copy it.', false);
    } catch (e) { toast(e.message, true); }
    btn?.classList.remove('busy');
  }

  // ---------- 8. test thumbnails in the feed ----------
  // Data from Studio (chrome.storage.local "mock"): { enabled, mark, slots, channel, avatar, views, variants:[{img,title,format,duration}] }
  let MOCK = null;
  const mockTargets = new Map();
  chrome.storage.local.get('mock').then(r => { MOCK = r.mock || null; applyMock(); });

  const mockPageOk = () => ['/', '/results', '/watch'].includes(location.pathname) ||
    location.pathname.startsWith('/feed/') || GRID_RE.test(location.pathname);

  function mockCandidates(portrait) {
    const okEl = el => isVisible(el) && thumbAnchor(el)?.querySelector('img') && !el.closest('ytd-miniplayer, ytd-video-preview, #yta-bar');
    if (portrait) return [...document.querySelectorAll('ytm-shorts-lockup-view-model')].filter(okEl);
    return [...document.querySelectorAll('ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, #secondary yt-lockup-view-model')]
      .filter(el => !el.querySelector('ytm-shorts-lockup-view-model') && okEl(el));
  }

  function setOn(host, node, key, value) {
    if (!node || value == null) return;
    host.__ytaOrig = host.__ytaOrig || [];
    const get = () => key.startsWith('@') ? node.getAttribute(key.slice(1)) : node[key];
    if (!host.__ytaOrig.some(o => o.node === node && o.key === key)) host.__ytaOrig.push({ node, key, value: get() });
    if (get() === value) return;
    if (key.startsWith('@')) node.setAttribute(key.slice(1), value); else node[key] = value;
  }

  function restoreMock(el) {
    for (const o of (el.__ytaOrig || []).reverse()) {
      if (o.key.startsWith('@')) { o.value == null ? o.node.removeAttribute(o.key.slice(1)) : o.node.setAttribute(o.key.slice(1), o.value); }
      else o.node[o.key] = o.value;
    }
    el.__ytaOrig = null;
    el.__ytaObs?.disconnect();
    el.__ytaObs = null;
    (el.__ytaAdded || []).forEach(n => n.remove());
    (el.__ytaHosts || []).forEach(n => n.classList.remove('yta-ov-host', 'yta-r169', 'yta-r916', ...(n.classList.contains('yta-host') ? [] : ['yta-rel'])));
    el.__ytaAdded = el.__ytaHosts = null;
    el.removeAttribute('data-yta-mock');
    el.classList.remove('yta-mock-mark');
  }

  function clearMock() {
    for (const el of mockTargets.values()) restoreMock(el);
    mockTargets.clear();
  }

  // The test image is a layer on top of the original image. YouTube often resets
  // the original's src, so the original image is never touched.
  function overlayImg(host, base, src, kind, ratioCls) {
    if (!base || !src) return;
    // Attach to the fixed-size box (not the direct wrapper, which can be smaller before the image loads).
    const parent = kind === 'thumb'
      ? (base.closest('yt-thumbnail-view-model') || base.closest('a[href]') || base.parentElement)
      : (base.closest('yt-img-shadow') || base.parentElement);
    if (!parent || !host.contains(parent)) return;
    let ov = parent.querySelector(':scope > img.yta-ov');
    if (!ov) {
      ov = document.createElement('img');
      ov.className = 'yta-ov yta-ov-' + kind;
      ov.alt = '';
      makeHost(parent, 'yta-ov-host');
      if (ratioCls && getComputedStyle(parent).position !== 'absolute') parent.classList.add(ratioCls);
      let child = base;
      while (child.parentElement !== parent) child = child.parentElement;
      child.after(ov);
      if (kind === 'thumb') {
        // Match the original thumbnail's rounded corners.
        for (let n = base; n && n !== parent.parentElement; n = n.parentElement) {
          const r = getComputedStyle(n).borderTopLeftRadius;
          if (r && r !== '0px') { ov.style.borderRadius = r; break; }
        }
      }
      (host.__ytaAdded = host.__ytaAdded || []).push(ov);
      (host.__ytaHosts = host.__ytaHosts || []).push(parent);
    }
    if (ov.getAttribute('src') !== src) ov.setAttribute('src', src);
  }

  function firstMatch(root, sels) {
    for (const s of sels) { const n = root.querySelector(s); if (n) return n; }
    return null;
  }

  function paintMock(el, va, label) {
    const a = thumbAnchor(el);
    overlayImg(el, a?.querySelector('img'), va.img, 'thumb', va.format === '9:16' ? 'yta-r916' : 'yta-r169');
    // Music videos have an icon div before the time, so look for the text element first.
    if (va.duration && a) setOn(el, firstMatch(a, ['.ytBadgeShapeText', 'badge-shape div:not(.ytBadgeShapeIcon)', '#text.ytd-thumbnail-overlay-time-status-renderer']), 'textContent', va.duration);
    if (va.title) {
      // Priority order: deepest text element first, so YouTube's font styling still applies.
      const t = firstMatch(el, ['#video-title yt-formatted-string', 'yt-formatted-string#video-title',
        'a[class*="MetadataViewModelTitle"] span', '[class*="MetadataTitle"] a span', 'h3 a span', '#video-title', 'h3 a', 'h3']);
      setOn(el, t, 'textContent', va.title);
      for (const n of el.querySelectorAll('#video-title, h3[title], a[class*="MetadataViewModelTitle"], [class*="MetadataTitle"] a')) {
        if (n.hasAttribute('title')) setOn(el, n, '@title', va.title);
        if (n.hasAttribute('aria-label')) setOn(el, n, '@aria-label', va.title);
      }
    }
    if (MOCK.channel) {
      for (const n of el.querySelectorAll('ytd-channel-name #text')) {
        setOn(el, n.querySelector('a') || n, 'textContent', MOCK.channel);
        if (n.hasAttribute('title')) setOn(el, n, '@title', MOCK.channel);
      }
      const rows = el.querySelectorAll('yt-content-metadata-view-model [class*="MetadataRow"]');
      if (rows.length >= 2) {
        const c = rows[0].querySelector('a') || rows[0].querySelector('[class*="MetadataText"]');
        setOn(el, c, 'textContent', MOCK.channel);
      }
    }
    if (MOCK.avatar) for (const i of el.querySelectorAll('#channel-thumbnail img, #avatar-link img, yt-avatar-shape img, yt-decorated-avatar-view-model img')) {
      if (!i.classList.contains('yta-ov')) overlayImg(el, i, MOCK.avatar, 'avatar');
    }
    if (MOCK.views) {
      const viewsRe = /view|ditonton/i;
      const span = [...el.querySelectorAll('yt-content-metadata-view-model [aria-label]')].find(n => viewsRe.test(n.getAttribute('aria-label')))
        || el.querySelector('#metadata-line span.inline-metadata-item')
        || el.querySelector('[class*="SubheadPartText"]');
      setOn(el, span, 'textContent', MOCK.views);
    }
    el.setAttribute('data-yta-mock', label);
    el.classList.toggle('yta-mock-mark', !!MOCK.mark);
    // Watch this card itself: if YouTube redraws its contents, reapply as soon as possible.
    if (!el.__ytaObs) {
      el.__ytaObs = new MutationObserver(() => { clearTimeout(mockTimer); mockTimer = setTimeout(applyMock, 120); });
      el.__ytaObs.observe(el, { childList: true, subtree: true, characterData: true });
    }
  }

  function applyMock() {
    const variants = (MOCK?.variants || []).filter(v => v.img);
    if (!MOCK?.enabled || !variants.length || !mockPageOk()) { if (mockTargets.size) clearMock(); return; }
    const slots = String(MOCK.slots || '2,6,10').split(/[^\d]+/).map(Number).filter(n => n > 0);
    if (!slots.length) slots.push(2);
    const lists = {};
    variants.forEach((va, i) => {
      const label = 'ABCDE'[i];
      let el = mockTargets.get(i);
      if (!el || !el.isConnected || !isVisible(el)) {
        if (el) restoreMock(el);
        mockTargets.delete(i);
        const portrait = va.format === '9:16';
        const list = lists[portrait] = lists[portrait] || mockCandidates(portrait);
        let k = (slots[i] ?? slots[slots.length - 1] + 4 * (i - slots.length + 1)) - 1;
        const taken = new Set(mockTargets.values());
        while (k < list.length && taken.has(list[k])) k++;
        if (k >= list.length) k = list.findIndex(x => !taken.has(x));
        el = list[k];
        if (!el) return;
        mockTargets.set(i, el);
      }
      paintMock(el, va, label);
    });
  }

  // Test thumbnails can't be clicked and don't play the original video's preview.
  for (const type of ['click', 'auxclick', 'mousedown', 'pointerdown', 'mouseup', 'pointerup']) {
    window.addEventListener(type, e => {
      const m = e.target.closest?.('[data-yta-mock]');
      if (!m || e.target.closest('.yta-dl, .yta-star')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (type === 'click') toast(`This is test thumbnail ${m.getAttribute('data-yta-mock')} (YTA)`);
    }, true);
  }
  for (const type of ['mouseover', 'mouseenter', 'pointerover', 'pointerenter', 'mousemove', 'pointermove']) {
    window.addEventListener(type, e => { if (e.target.closest?.('[data-yta-mock]')) e.stopImmediatePropagation(); }, true);
  }

  // ---------- research panel on video pages (a row of buttons on Shorts) ----------
  // Numbers of the open video. Shorts: only for the popup (more = true), because it takes an extra page load.
  async function videoStats(v, more) {
    const pr = more ? await videoData(v.id) : await pagePR(v.id);
    if (!pr) return null; // the player has not loaded this video yet
    const d = pr.videoDetails, mf = pr.microformat?.playerMicroformatRenderer || {};
    const views = +d.viewCount || (more && (await send({ type: 'stats', id: v.id }))?.views) || null;
    const published = publishedOf(mf);
    let path = mf.ownerProfileUrl?.match(/youtube\.com\/(@[^/?#]+)/)?.[1] || 'channel/' + d.channelId;
    try { path = decodeURIComponent(path); } catch {}
    const tab = v.isShort ? 'shorts' : 'videos', med = await channelMedian(path, tab);
    return { channelId: d.channelId, subs: channelInfo(path, tab)?.subs ?? null,
      title: d.title, channel: d.author, views, rate: perDay(views, published ? (Date.now() - published) / 864e5 : null),
      med: med?.m || null, ratio: views && med?.m ? views / med.m : null, later: med === undefined, tip: med ? `Median of the channel's ${med.n} latest ${med.what}` : '' };
  }

  let panel = null; // { id, tries, busy, next, stats } of the video the panel shows
  function drawPanel(bar) {
    const s = panel?.stats, set = (sel, text, title = '') => {
      const e = bar.querySelector(sel);
      if (e.textContent !== text) e.textContent = text;
      if (e.title !== title) e.title = title;
    };
    const none = !s ? '' : s.later ? 'YouTube can\'t be asked for this channel right now, trying again later' : s.med ? '' : 'Too few uploads to compare with';
    set('.yta-ch b', s?.channel || '');
    set('.yta-ch span', s?.subs != null ? `${shortNum(s.subs)} subscribers` : '');
    set('[data-n=ratio]', s?.ratio ? ratioText(s.ratio) : '–', s?.tip || none);
    set('[data-n=rate]', s?.rate != null ? shortNum(s.rate) : '–', 'Average since the upload');
    set('[data-n=views]', s?.views ? shortNum(s.views) : '–', s?.views ? fmtNum(s.views) : '');
    set('[data-n=med]', s?.med ? shortNum(s.med) : '–', s?.tip || none);
    const box = bar.querySelector('[data-n=ratio]').parentElement, cls = s?.ratio ? ratioLevel(s.ratio) : '';
    if (box.className !== cls) box.className = cls;
  }
  async function fillPanel(v, bar) {
    if (panel?.id !== v.id) { panel = { id: v.id, tries: 0, next: 0 }; drawPanel(bar); }
    const p = panel;
    if (p.busy || Date.now() < p.next || document.hidden) return;
    p.busy = true;
    // The player usually has the data within a few seconds. If not, load it separately, once.
    const last = ++p.tries > 6;
    const s = await videoStats(v, last).catch(() => null);
    p.busy = false;
    if (s) p.stats = s;
    p.next = s?.later ? Math.max(feedWait, Date.now() + 6e4) : s || last ? Infinity : 0;
    if (panel === p) { drawPanel(bar); drawSaved(); }
  }
  async function chanClick(btn) {
    const id = panel?.stats?.channelId;
    if (!id) return;
    if (savedIds.has(id)) return openFolders(id, 'Channel in your library');
    closeFolders();
    btn.classList.add('busy');
    const r = await send({ type: 'chanSave', id });
    btn.classList.remove('busy');
    if (!r?.ok) return toast('Channel not saved: ' + (r?.error || 'no response, reload the tab'), true);
    openFolders(id, 'Channel saved to library');
  }
  const DIM = [[0, 'Off'], [1.5, '1.5x'], [2, '2x'], [3, '3x']];
  function drawDim(bar) {
    const box = bar.querySelector('.yta-dimrow'), show = S.feedOutlier;
    if (box.hidden === show) box.hidden = !show;
    for (const b of box.querySelectorAll('button')) if (b.classList.contains('on') !== (+b.dataset.dim === S.dim)) b.classList.toggle('on', +b.dataset.dim === S.dim);
  }

  // The save buttons show whether this video and its channel are in the library.
  function drawSaved() {
    const c = document.querySelector('#yta-bar .yta-chan'), ch = panel?.stats?.channelId;
    if (c) {
      const saved = savedIds.has(ch), text = saved ? 'Channel saved' : 'Save channel';
      if (c.hidden !== !ch) c.hidden = !ch;
      if (c.textContent !== text) c.textContent = text;
      if (c.classList.contains('on') !== saved) c.classList.toggle('on', saved);
    }
    const b = document.querySelector('#yta-bar [data-act=ref]');
    if (!b) return;
    const saved = savedIds.has(parseVideo(location.href)?.id);
    if (b.classList.contains('saved') !== saved) b.classList.toggle('saved', saved);
    if (b.lastChild.textContent !== (saved ? 'Saved' : 'Save')) b.lastChild.textContent = saved ? 'Saved' : 'Save';
  }

  function ensureBar() {
    const v = parseVideo(location.href);
    let bar = document.getElementById('yta-bar');
    if (!v || !S.toolbar) { bar?.remove(); return; }
    if (!bar) {
      const tile = (n, name) => `<div><b data-n="${n}">–</b><span>${name}</span></div>`;
      const button = (act, icon, name, title) => `<button data-act="${act}" title="${title}">${ytaIcon(icon)}<span>${name}</span></button>`;
      bar = document.createElement('div');
      bar.id = 'yta-bar';
      bar.innerHTML = `
        <div class="yta-head"><button class="yta-logo" title="YTA Tools: hide or show" aria-label="YTA Tools: hide or show">${YTA_LOGO}</button><span class="yta-ch"><b></b><span></span></span><button class="yta-chan" hidden></button></div>
        <div class="yta-tiles">${tile('ratio', 'Outlier score')}${tile('rate', 'Views per day')}${tile('views', 'Views')}${tile('med', 'Channel median')}</div>
        <div class="yta-acts">${button('ref', 'library', 'Save', "Save to the Studio library + copy 'ref: link reason'")}${button('thumb', 'download', 'Thumb', 'Download the highest-resolution thumbnail (Alt+Shift+D)')
          }${button('frame', 'frame', 'Frame', 'Save the current frame as PNG (Alt+Shift+G)')}${button('info', 'info', 'Info', 'Copy title, tags, description, views (Markdown)')
          }${button('tx', 'transcript', 'Transcript', 'Get transcript: save .md + copy')}${button('similar', 'search', 'Similar', 'Find similar videos in Studio')}</div>
        <div class="yta-dimrow" title="Fades videos below this outlier score on home, search, and suggested videos">Dim below ${DIM.map(([n, t]) => `<button data-dim="${n}">${t}</button>`).join('')}</div>`;
      if (sessionStorage.getItem('yta-bar-min') === '1') bar.classList.add('min');
      bar.addEventListener('click', e => {
        if (e.target.closest('.yta-logo')) {
          bar.classList.toggle('min');
          sessionStorage.setItem('yta-bar-min', bar.classList.contains('min') ? '1' : '0');
          return ensureBar();
        }
        const btn = e.target.closest('button'), act = btn?.dataset.act;
        if (btn?.classList.contains('yta-chan')) return chanClick(btn);
        if (btn?.dataset.dim) return chrome.storage.sync.set({ dim: +btn.dataset.dim }).catch(() => toast('Not saved, try again in a minute', true));
        const cur = parseVideo(location.href);
        if (!act || !cur) return;
        if (act === 'thumb') doThumb(cur, btn);
        else if (act === 'frame') grabFrame();
        else if (act === 'info') copyInfo();
        else if (act === 'ref') refClick(btn);
        else if (act === 'tx') transcriptClick(btn);
        else if (act === 'similar') send({ type: 'openStudio', tab: 'similar/' + cur.id });
      });
      panel = null;
    }
    // Dock it at the top of the right sidebar on a watch page; fall back to floating (Shorts, or page not ready yet).
    const anchor = v.isShort ? null : document.querySelector('ytd-watch-flexy:not([hidden]) #secondary-inner');
    if (anchor) {
      bar.classList.add('docked');
      if (anchor.firstElementChild !== bar) anchor.prepend(bar);
      if (!bar.classList.contains('min')) fillPanel(v, bar);
    } else {
      bar.classList.remove('docked');
      if (bar.parentElement !== document.body) document.body.appendChild(bar);
    }
    drawDim(bar);
    drawSaved();
  }

  // ---------- messages from background / popup ----------
  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (m?.type === 'toast') toast(m.text, m.error);
    else if (m?.type === 'grabFrame') { grabFrame().then(reply); return true; }
    else if (m?.type === 'getInfo') {
      infoText().then(text => reply({ ok: true, text }), e => reply({ ok: false, error: e.message }));
      return true;
    }
    else if (m?.type === 'videoStats') {
      const v = parseVideo(location.href);
      (v ? videoStats(v, true) : Promise.reject(new Error('Open a video first'))).then(r => reply({ ok: true, ...r }), e => reply({ ok: false, error: e.message }));
      return true;
    }
    else if (m?.type === 'saveRef') { saveRef(m.note).then(reply); return true; }
    else if (m?.type === 'collect') { collect().then(reply, e => reply({ ok: false, error: e.message })); return true; }
    else if (m?.type === 'getTranscript') {
      saveTranscript().then(t => reply({ ok: true, text: t.md, count: t.count, words: t.words }), e => reply({ ok: false, error: e.message }));
      return true;
    }
    else if (m?.type === 'mockStatus') reply({ ok: true, shown: mockTargets.size, page: mockPageOk() });
  });

  // ---------- triggers ----------
  let scanTimer, mockTimer;
  function refresh() {
    ensureBar();
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scanOutliers, 600);
    if (MOCK?.enabled) { clearMock(); clearTimeout(mockTimer); mockTimer = setTimeout(applyMock, 1200); }
  }
  let lastHref = location.href;
  setInterval(() => {
    if (location.href !== lastHref) { lastHref = location.href; clearBadges(); refresh(); }
    else ensureBar(); // keep the toolbar docked below the player as YouTube rebuilds the page
  }, 800);
  new MutationObserver(() => {
    if (MOCK?.enabled) { clearTimeout(mockTimer); mockTimer = setTimeout(applyMock, 400); }
    if (!GRID_RE.test(location.pathname)) return feedSoon();
    if (!S.outlier) return;
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scanOutliers, 900);
  }).observe(document.documentElement, { childList: true, subtree: true });
  refresh();
})();
