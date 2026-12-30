// YTA Studio: library, channel monitor, feed test, title check, sync and backup, settings. Seen on YouTube and the channel page: explore.js. Niche finder: finder.js. Similar videos and Keywords: research.js.
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n || 0).toLocaleString('en-US');
const short = shortNum;
const ago = t => {
  const m = Math.round((Date.now() - t) / 6e4), d = Math.round(m / 1440);
  return m < 60 ? `${Math.max(0, m)} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : d < 60 ? `${d} days ago`
    : d < 730 ? `${Math.round(d / 30.4)} months ago` : `${Math.floor(d / 365)} years ago`;
};
const send = m => chrome.runtime.sendMessage(m).catch(e => ({ ok: false, error: e.message }));
const videoUrl = v => (v.isShort ? 'https://www.youtube.com/shorts/' : 'https://www.youtube.com/watch?v=') + v.id;
function status(el, text, err) { el.textContent = text; el.classList.toggle('err', !!err); }

ytaFillIcons();

// ---------- pages ----------
const TABS = ['niche', 'similar', 'keywords', 'explore', 'channel', 'library', 'monitor', 'feed', 'title', 'backup', 'settings'];
let tab = 'library', channelId = '', cameFrom = 'library', cameLink = '#library'; // cameFrom, cameLink = the page a channel was opened from
const RESEARCH = ['niche', 'similar', 'keywords']; // pages about videos found by a search (nicheVideos in finder.js)
let pageLink = '#library';
// name = a page, "channel/<id>", "niche/<topic>", "similar/<video id>", or "keywords/<word>".
function showTab(name) {
  const [page, id = ''] = String(name).split('/'), before = tab;
  tab = TABS.includes(page) && (page !== 'channel' || /^UC[\w-]{22}$/.test(id)) ? page : 'library';
  if (tab === 'channel') { if (before !== 'channel') { cameFrom = before; cameLink = pageLink; } channelId = id; }
  for (const t of document.querySelectorAll('.tab')) t.hidden = t.id !== 'tab-' + tab;
  const hash = '#' + tab + (tab === 'channel' || (RESEARCH.includes(tab) && id) ? '/' + id : '');
  if (tab !== 'channel') pageLink = hash;
  if (location.hash !== hash) history.replaceState(null, '', hash);
  if (tab !== before || tab === 'channel' || RESEARCH.includes(tab)) { closeDetail(); scrollTo(0, 0); }
  if (tab === 'title') renderTitles();
  if (RESEARCH.includes(tab)) { let what = id; try { what = decodeURIComponent(id); } catch {} ({ niche: openNiche, similar: openSimilar, keywords: openKeywords })[tab](what); }
  if (tab === 'explore') openExplore();
  if (tab === 'channel') openChannel();
  renderNav();
}
// A folder is a page of the library, so its button is marked instead of "All saved". A channel belongs to where it was opened.
function renderNav() {
  const at = tab === 'channel' ? cameFrom : tab, folder = at === 'library' && libFolder !== null;
  for (const b of $('nav').querySelectorAll('[data-tab]')) b.classList.toggle('on', b.dataset.tab === at && !folder);
  for (const b of $('libFolders').children) b.classList.toggle('on', folder && folderKey(b.dataset.folder) === folderKey(libFolder));
  // In a narrow window the menu is one row: bring the open page into view.
  const nav = $('nav'), on = nav.querySelector('button.on');
  if (on && nav.scrollWidth > nav.clientWidth) nav.scrollLeft += on.getBoundingClientRect().left - nav.getBoundingClientRect().left - 16;
}
function setMini(on) { $('app').classList.toggle('mini', on); localStorage.setItem('yta-nav-mini', on ? '1' : '0'); }
$('navMini').onclick = () => setMini(!$('app').classList.contains('mini'));
setMini(localStorage.getItem('yta-nav-mini') === '1');
$('nav').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if ('folder' in b.dataset) openFolder(b.dataset.folder);
  else if (b.dataset.tab === 'library') openFolder(null);
  else if (b.dataset.tab) { showTab(b.dataset.tab); scrollTo(0, 0); }
});
function openFolder(name) {
  libFolder = name;
  showTab('library');
  scrollTo(0, 0);
  libReset();
}
window.addEventListener('hashchange', () => showTab(location.hash.slice(1)));

// Score and views per day, on every card.
const pills = (ratio, rate, meter) => (ratio != null ? `<span class="score ${ratioLevel(ratio)}" title="Views ÷ the channel's median">${ratioText(ratio)}</span>${meter ? scoreMeter(ratio) : ''}` : '')
  + (rate != null ? `<span class="rate" title="Average views per day since the upload">${short(rate)}/day</span>` : '');
// How far from the median: the tick is 1x, every sixth of the line is a doubling, from 0.25x to 16x.
function scoreMeter(ratio) {
  const at = Math.max(0, Math.min(1, (Math.log2(Math.max(ratio, .01)) + 2) / 6)) * 100, from = Math.min(at, 100 / 3);
  return `<i class="meter ${ratioLevel(ratio)}" aria-hidden="true"><u style="left:${from.toFixed(1)}%;width:${Math.abs(at - 100 / 3).toFixed(1)}%"></u></i>`;
}
// Bars of the logo, for a page that has nothing yet.
const START_ART = '<svg viewBox="0 0 116 84" aria-hidden="true"><g fill="var(--bar)"><rect x="4" y="52" width="14" height="28" rx="3"/><rect x="26" y="44" width="14" height="36" rx="3"/><rect x="70" y="56" width="14" height="24" rx="3"/><rect x="92" y="47" width="14" height="33" rx="3"/></g><rect x="48" y="6" width="14" height="74" rx="3" fill="var(--mark)"/><path d="M0 40h44M66 40h50" stroke="var(--ink)" stroke-width="2" stroke-dasharray="5 4"/></svg>';
const startBox = (title, text, more = '') => `<div class="start">${START_ART}<div><b>${title}</b><p>${text}</p>${more}</div></div>`;
const daysOld = (published, at = Date.now()) => published ? (at - published) / 864e5 : null;
const clock = s => { const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? `${h}:${String(m).padStart(2, '0')}` : m) + ':' + String(s % 60).padStart(2, '0'); };
const picture = (v, img) => `<span class="hthumb ${v.isShort ? 'short' : ''}" style="background-image:url('${thumbUrl(v, img)}')">${v.isShort ? '<em>Shorts</em>' : v.seconds ? `<em>${clock(v.seconds)}</em>` : ''}</span>`;
// A video in Library, Niche finder, Seen on YouTube, and on a channel page. The link is real, so a middle click or Ctrl+click opens the video in a new tab.
// lines = the lines under the title; save = with a button to save it, or a mark when it is saved.
function videoCard(v, { img, extra = '', lines, save, remove }) {
  const saved = save && isSaved(v.id);
  return `<div class="vid ${saved ? 'saved' : ''}" data-id="${v.id}"><a class="vlink" href="${videoUrl(v)}" target="_blank" title="${esc(`${v.title}\n${v.channel}`)}">${picture(v, img)}
      <span class="vmeta"><span class="pills">${pills(v.ratio, v.rate, true)}${extra}</span><span class="vtitle">${esc(v.title)}</span>${lines.filter(Boolean).map(l => `<span class="vsub">${l}</span>`).join('')}</span></a>
      ${save && !saved ? `<button class="quick" data-save="${v.id}" title="Save to library" aria-label="Save ${esc(v.title)}">${ytaIcon('library')}</button>` : ''}
      ${remove ? `<button class="quick del" data-unsave="${v.id}" title="Remove from library" aria-label="Remove ${esc(v.title)} from the library">${ytaIcon('trash')}</button>` : ''}</div>`;
}

// ================= FEED TEST =================
const MOCK_DEFAULT = { enabled: false, mark: false, slots: '2, 6, 10', channel: '', avatar: '', views: '', variants: [{ img: '', title: '', format: '16:9', duration: '' }] };
let mock = structuredClone(MOCK_DEFAULT);
let saveTimer, lastMock = '';
function saveMock() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    lastMock = JSON.stringify(mock);
    await chrome.storage.local.set({ mock });
    const n = mock.variants.filter(v => v.img).length;
    status($('feedStatus'), mock.enabled
      ? (n ? `On: ${n} variant${n === 1 ? '' : 's'}. Open YouTube tabs update right away.` : 'On, but no variant has an image yet.')
      : 'Test is off. Tick "Test on" to show it on YouTube.');
  }, 250);
}

function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image could not be read')); i.src = src; });
}
const fileToDataUrl = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });

async function processThumb(file) {
  const img = await loadImage(await fileToDataUrl(file));
  const portrait = img.naturalHeight > img.naturalWidth;
  const max = portrait ? { w: 720, h: 1280 } : { w: 1280, h: 720 };
  const k = Math.min(1, max.w / img.naturalWidth, max.h / img.naturalHeight);
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const data = c.toDataURL('image/jpeg', 0.9);
  return { data, format: portrait ? '9:16' : '16:9', info: `${img.naturalWidth}x${img.naturalHeight} · ${portrait ? '9:16 → Shorts shelf' : '16:9'} · ${Math.round(data.length * 0.75 / 1024)} KB` };
}

async function processAvatar(file) {
  const img = await loadImage(await fileToDataUrl(file));
  const c = document.createElement('canvas');
  c.width = c.height = 88;
  const s = Math.min(img.naturalWidth, img.naturalHeight);
  c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 88, 88);
  return c.toDataURL('image/jpeg', 0.9);
}

function renderVariants() {
  const box = $('variants');
  box.innerHTML = '';
  mock.variants.forEach((v, i) => {
    const el = document.createElement('div');
    el.className = 'variant';
    el.innerHTML = `
      <div class="vhead"><span class="tag">${'ABCDE'[i]}</span><span class="meta">${esc(v.info || (v.img ? v.format : 'no image yet'))}</span><span class="grow"></span>
        ${mock.variants.length > 1 ? '<button class="ghost small" data-del>remove</button>' : ''}</div>
      <div class="drop" tabindex="0">${v.img ? `<img src="${v.img}">` : 'Click, drop an image here, or paste (Ctrl+V)'}</div>
      <input type="file" accept="image/*">
      <input class="title" placeholder="Video title" value="${esc(v.title)}" maxlength="100">
      <input class="dur" placeholder="Duration (optional), e.g. 12:34" value="${esc(v.duration)}">`;
    const drop = el.querySelector('.drop'), file = el.querySelector('input[type=file]');
    const take = async f => {
      if (!f || !f.type.startsWith('image/')) return;
      try {
        const r = await processThumb(f);
        Object.assign(v, { img: r.data, format: r.format, info: r.info });
        renderVariants(); saveMock();
      } catch (e) { status($('feedStatus'), e.message, true); }
    };
    drop.onclick = () => file.click();
    file.onchange = () => take(file.files[0]);
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); take(e.dataTransfer.files[0]); };
    drop.onpaste = e => { const f = [...e.clipboardData.files][0]; if (f) { e.preventDefault(); e.stopPropagation(); take(f); } };
    el.querySelector('.title').oninput = e => { v.title = e.target.value; saveMock(); };
    el.querySelector('.dur').oninput = e => { v.duration = e.target.value.trim(); saveMock(); };
    el.querySelector('[data-del]')?.addEventListener('click', () => { mock.variants.splice(i, 1); renderVariants(); saveMock(); });
    box.appendChild(el);
  });
  $('addVariant').hidden = mock.variants.length >= 5;
}

// Paste an image anywhere on the feed tab -> goes to the first empty variant.
document.addEventListener('paste', async e => {
  if ($('tab-feed').hidden) return;
  const f = [...(e.clipboardData?.files || [])].find(x => x.type.startsWith('image/'));
  if (!f) return;
  let v = mock.variants.find(x => !x.img);
  if (!v && mock.variants.length < 5) { v = { img: '', title: '', format: '16:9', duration: '' }; mock.variants.push(v); }
  if (!v) return;
  const r = await processThumb(f);
  Object.assign(v, { img: r.data, format: r.format, info: r.info });
  renderVariants(); saveMock();
});

$('addVariant').onclick = () => { mock.variants.push({ img: '', title: '', format: '16:9', duration: '' }); renderVariants(); saveMock(); };
for (const [id, key] of [['mChannel', 'channel'], ['mViews', 'views'], ['mSlots', 'slots']]) {
  $(id).oninput = e => { mock[key] = e.target.value; saveMock(); };
}
$('mEnabled').onchange = e => { mock.enabled = e.target.checked; saveMock(); };
$('mMark').onchange = e => { mock.mark = e.target.checked; saveMock(); };
$('mAvatarFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; mock.avatar = await processAvatar(f); $('mAvatar').src = mock.avatar; saveMock(); };
$('mAvatarClear').onclick = () => { mock.avatar = ''; $('mAvatar').src = ''; $('mAvatarFile').value = ''; saveMock(); };
$('openHome').onclick = () => chrome.tabs.create({ url: 'https://www.youtube.com/' });
$('openSearch').onclick = () => {
  const q = $('mQuery').value.trim() || mock.variants.find(v => v.title)?.title || '';
  if (!q) return status($('feedStatus'), 'Enter a keyword first', true);
  chrome.tabs.create({ url: 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q) });
};
$('mQuery').onkeydown = e => { if (e.key === 'Enter') $('openSearch').click(); };

async function initFeed() {
  const { mock: m } = await chrome.storage.local.get('mock');
  if (m) mock = { ...structuredClone(MOCK_DEFAULT), ...m };
  if (!mock.variants?.length) mock.variants = structuredClone(MOCK_DEFAULT.variants);
  $('mChannel').value = mock.channel || '';
  $('mViews').value = mock.views || '';
  $('mSlots').value = mock.slots || '';
  $('mAvatar').src = mock.avatar || '';
  $('mEnabled').checked = !!mock.enabled;
  $('mMark').checked = !!mock.mark;
  renderVariants();
}
// Changed somewhere else (the popup switch, a sync from another browser): show it, unless it is this page's own save.
chrome.storage.onChanged.addListener((ch, area) => {
  if (area === 'local' && ch.mock?.newValue && JSON.stringify(ch.mock.newValue) !== lastMock) { clearTimeout(saveTimer); initFeed(); }
});

// ================= TITLE CHECK =================
// Sizes follow YouTube's layout as of December 2026 (approximate).
const LAYOUTS = [
  { key: 'home', name: 'Home (desktop)', card: 'v', w: 360, th: [360, 202], font: '500 16px', lh: 22, lines: 2, textW: 288, avatar: true },
  { key: 'search', name: 'Search results (desktop)', card: 'h', th: [360, 202], font: '400 18px', lh: 26, lines: 2, textW: 480, avatar: false },
  { key: 'side', name: 'Suggestions beside video', card: 'h', th: [168, 94], font: '500 14px', lh: 20, lines: 2, textW: 202, avatar: false },
  { key: 'mobile', name: 'Home (mobile)', card: 'v', w: 360, th: [360, 202], font: '500 15px', lh: 21, lines: 2, textW: 276, avatar: true, flat: true },
  { key: 'shorts', name: 'Shorts shelf (mobile)', card: 'v', w: 172, th: [172, 306], font: '500 14px', lh: 20, lines: 2, textW: 164, avatar: false, portrait: true }
];

const meas = document.createElement('div');
meas.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden;word-break:break-word;white-space:normal';
document.body.appendChild(meas);
function fits(text, L) {
  meas.style.font = `${L.font} YTRoboto`;
  meas.style.lineHeight = L.lh + 'px';
  meas.style.width = L.textW + 'px';
  meas.textContent = text;
  return meas.offsetHeight <= L.lh * L.lines + 1;
}
function visibleChars(chars, L) {
  if (fits(chars.join(''), L)) return chars.length;
  let lo = 0, hi = chars.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (fits(chars.slice(0, mid).join('').trimEnd() + '…', L)) lo = mid; else hi = mid - 1;
  }
  return lo;
}

function cardHtml(L, title, img, dark) {
  const bg = img ? `background-image:url('${img}')` : '';
  const th = `<div class="th" style="width:${L.th[0]}px;height:${L.th[1]}px;${bg};${L.flat ? 'border-radius:0' : ''}">${L.portrait ? '' : '<span class="dur">12:34</span>'}</div>`;
  const ttl = `<div class="ttl" style="font:${L.font} YTRoboto;line-height:${L.lh}px;-webkit-line-clamp:${L.lines};width:${L.textW}px">${esc(title)}</div>`;
  const chName = esc($('mChannel').value || 'Channel Name');
  const sub = L.portrait ? '<div class="sub">12K views</div>' : `<div class="sub">${chName}</div><div class="sub">12K views • 2 hours ago</div>`;
  const av = L.avatar ? `<div class="av" style="${mock.avatar ? `background-image:url('${mock.avatar}')` : ''}"></div>` : '';
  const body = L.card === 'h'
    ? `<div style="display:flex;gap:${L.key === 'side' ? 8 : 16}px">${th}<div>${ttl}${sub}</div></div>`
    : `<div style="width:${L.w}px">${th}<div style="display:flex;gap:12px;margin-top:10px">${av}<div>${ttl}${sub}</div></div></div>`;
  return `<div class="yt ${dark ? '' : 'light'}">${body}</div>`;
}

let titleTimer;
async function renderTitles() {
  await document.fonts.load('500 16px YTRoboto');
  const titles = $('titles').value.split('\n').map(t => t.trim()).filter(Boolean).slice(0, 5);
  const dark = $('dark').checked;
  const img16 = mock.variants.find(v => v.img && v.format !== '9:16')?.img || '';
  const img916 = mock.variants.find(v => v.img && v.format === '9:16')?.img || '';
  const out = [];
  if (!titles.length) out.push('<p class="empty">Type a title above.</p>');
  titles.forEach((t, i) => {
    const own = mock.variants[i]?.img ? mock.variants[i] : null;
    const imgH = own && own.format !== '9:16' ? own.img : img16;
    const imgV = own && own.format === '9:16' ? own.img : img916;
    const chars = Array.from(t);
    const checks = [];
    checks.push(chars.length > 100 ? ['bad', `${chars.length}/100: YouTube rejects titles over 100 characters`] : ['', `${chars.length}/100 characters`]);
    const res = LAYOUTS.map(L => ({ L, n: visibleChars(chars, L) }));
    const cutIn = res.filter(r => r.n < chars.length);
    checks.push(cutIn.length ? ['warn', `Cut off in: ${cutIn.map(r => r.L.name).join(', ')}`] : ['good', 'Fully visible in all layouts']);
    const caps = t.split(/\s+/).filter(w => /^[^a-z]*[A-Z]{3,}[^a-z]*$/.test(w)).length;
    if (caps >= 3) checks.push(['warn', `${caps} words in ALL CAPS`]);
    const emoji = (t.match(/\p{Extended_Pictographic}/gu) || []).length;
    if (emoji) checks.push(['', `${emoji} emoji`]);
    const tags = (t.match(/#[\p{L}\d_]+/gu) || []).length;
    if (tags) checks.push(['', `${tags} hashtag${tags === 1 ? '' : 's'} (shown as link text)`]);
    const minN = Math.min(...res.map(r => r.n));
    const sure = chars.slice(0, minN).join('').trimEnd();
    out.push(`<div class="trow"><h4>${titles.length > 1 ? 'Title ' + 'ABCDE'[i] + ': ' : ''}${esc(t)}</h4>
      <div class="checks">${checks.map(([c, s]) => `<span class="chip ${c}">${esc(s)}</span>`).join('')}</div>
      ${minN < chars.length ? `<p class="hint">Readable in all layouts: “${esc(sure)}…” (first ${minN} characters). Put the most important words here.</p>` : ''}
      <div class="layouts">${res.map(({ L, n }) => `<div class="lay"><span class="lname">${L.name}</span>
        ${cardHtml(L, t, L.portrait ? imgV : imgH, dark)}
        <span class="cut ${n < chars.length ? 'trim' : 'ok'}">${n < chars.length ? `✂ cut off after ${n} characters: “…${esc(chars.slice(Math.max(0, n - 18), n).join(''))}”` : '✓ fully visible'}</span></div>`).join('')}</div></div>`);
  });
  $('titleResults').innerHTML = out.join('');
}
$('titles').oninput = () => { clearTimeout(titleTimer); titleTimer = setTimeout(renderTitles, 150); localStorage.setItem('yta-titles', $('titles').value); };
$('dark').onchange = renderTitles;
$('fromVariants').onclick = () => { $('titles').value = mock.variants.map(v => v.title).filter(Boolean).join('\n'); $('titles').oninput(); };
$('titles').value = localStorage.getItem('yta-titles') || '';

// ================= CHANNEL MONITOR =================
const MON_DEFAULTS = { monThreshold: 3, monHours: 48, monInterval: 120, monNotify: true };

async function renderMonitor() {
  const { watch = [], hits = [], monState = {}, monLast = 0 } = await chrome.storage.local.get(['watch', 'hits', 'monState', 'monLast']);
  const unseen = hits.filter(h => !h.seen).length;
  $('unseen').hidden = !unseen;
  $('unseen').textContent = unseen;
  $('lastCheck').textContent = monLast ? 'Last check ' + ago(monLast) : 'Never checked';
  $('chCount').textContent = watch.length;

  const sorted = [...hits].sort((a, b) => (a.seen - b.seen) || (b.foundAt - a.foundAt));
  $('hits').innerHTML = sorted.length ? sorted.map(h => {
    const url = videoUrl(h);
    const thumb = `https://i.ytimg.com/vi/${h.id}/${h.isShort ? 'oar2' : 'mqdefault'}.jpg`;
    return `<div class="hit ${h.seen ? '' : 'new'}" data-id="${h.id}">
      <a class="hthumb ${h.isShort ? 'short' : ''}" href="${url}" target="_blank" aria-label="${esc(h.title)}" style="background-image:url('${thumb}')">${h.isShort ? '<em>Shorts</em>' : ''}</a>
      <div class="vmeta">
        <span class="pills">${pills(h.ratio, perDay(h.views, daysOld(h.published, h.updated || h.foundAt)), true)}</span>
        <a class="vtitle" href="${url}" target="_blank">${esc(h.title)}</a>
        <span class="vsub"><a href="#channel/${h.ch}">${esc(h.chTitle)}</a> · ${ago(h.published)}</span>
        <span class="vsub">${short(h.views)} views · median ${short(h.base)}</span>
        <div class="hbtn">
          <button class="small" data-act="ref">Save</button>
          <button class="small" data-act="thumb">Thumbnail</button>
          ${h.seen ? '' : '<button class="small ghost" data-act="seen" title="Mark as seen">Seen</button>'}
        </div>
      </div></div>`;
  }).join('') : '<p class="empty">No outliers yet. Add a channel, then click "Check now".</p>';

  $('channels').innerHTML = watch.length ? `<div class="tablebox"><table><tr><th></th><th>Channel</th><th>Video median</th><th>Shorts median</th><th>Uploads in time window</th><th>Checked</th><th></th></tr>
    ${watch.map(c => {
      const st = monState[c.id] || {};
      const recent = (st.recent || []).slice(0, 4).map(r => `<div>${r.ratio != null ? `<b>${r.ratio}x</b>` : '–'} ${esc(r.title.slice(0, 60))} <span class="hint">${short(r.views)} · ${Math.round(r.ageH)} h${r.isShort ? ' · S' : ''}</span></div>`).join('') || '<span class="hint">no new uploads</span>';
      return `<tr><td>${c.avatar ? `<img class="avatar" src="${esc(c.avatar)}">` : ''}</td>
        <td><a href="#channel/${c.id}">${esc(st.title || c.title)}</a><div class="hint">${esc(c.handle || c.id)}</div></td>
        <td>${st.medLong != null ? short(st.medLong) : '–'}</td><td>${st.medShort != null ? short(st.medShort) : '–'}</td>
        <td class="recent">${recent}</td>
        <td>${st.checked ? ago(st.checked) : '–'}${st.error ? `<div class="err">${esc(st.error)}</div>` : ''}</td>
        <td><button class="ghost small" data-rm="${c.id}">remove</button></td></tr>`;
    }).join('')}</table></div>` : '<p class="empty">No channels yet.</p>';
}

$('hits').addEventListener('click', async e => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const card = btn.closest('.hit'), id = card.dataset.id;
  const { hits = [] } = await chrome.storage.local.get('hits');
  const h = hits.find(x => x.id === id);
  if (!h) return;
  btn.disabled = true;
  if (btn.dataset.act === 'seen') await send({ type: 'monSeen', ids: [id] });
  else if (btn.dataset.act === 'thumb') {
    const r = await send({ type: 'thumb', id, isShort: h.isShort, title: h.title, channel: h.chTitle });
    btn.textContent = r?.ok ? '✓ ' + r.res : 'failed';
  } else if (btn.dataset.act === 'ref') {
    await navigator.clipboard.writeText(`ref: ${videoUrl(h)} outlier ${h.ratio}x channel median ${h.chTitle}`);
    const r = await send({ type: 'refAdd', id, isShort: h.isShort, info: { title: h.title, channel: h.chTitle, channelId: h.ch, views: h.views, ratio: h.ratio, published: h.published } });
    btn.textContent = r?.ok ? (r.updated ? '✓ already saved' : '✓ saved + copied') : 'not saved';
  }
  btn.disabled = false;
});
$('channels').addEventListener('click', async e => {
  const id = e.target.closest('button[data-rm]')?.dataset.rm;
  if (id && confirm('Stop monitoring this channel?')) await send({ type: 'monRemove', id });
});
$('seenAll').onclick = () => send({ type: 'monSeen' });
$('addBtn').onclick = async () => {
  const inputs = $('addInputs').value.split('\n').map(s => s.trim()).filter(Boolean);
  if (!inputs.length) return;
  $('addBtn').disabled = true;
  status($('addStatus'), `Looking up ${inputs.length} channel${inputs.length === 1 ? '' : 's'}...`);
  const r = await send({ type: 'monAdd', inputs });
  $('addBtn').disabled = false;
  if (!r?.ok) return status($('addStatus'), r?.error || 'failed', true);
  status($('addStatus'), [r.added.length ? 'Added: ' + r.added.join(', ') : '', ...r.failed].filter(Boolean).join('\n'), !r.added.length);
  if (r.added.length) $('addInputs').value = '';
};
$('runBtn').onclick = async () => {
  $('runBtn').disabled = true;
  $('runBtn').textContent = 'Checking...';
  const r = await send({ type: 'monRun' });
  $('runBtn').disabled = false;
  $('runBtn').textContent = 'Check now';
  status($('addStatus'), r?.ok ? `Channels checked: ${r.checked}, new outliers: ${r.fresh}${r.errors ? `, failed: ${r.errors}` : ''}.` : 'Failed: ' + r?.error, !r?.ok);
};

async function initMonitor() {
  const s = await chrome.storage.sync.get(MON_DEFAULTS);
  for (const k of ['monThreshold', 'monHours', 'monInterval']) {
    $(k).value = s[k];
    $(k).onchange = () => { const v = +$(k).value; if (v > 0) chrome.storage.sync.set({ [k]: v }); };
  }
  $('monNotify').checked = s.monNotify;
  $('monNotify').onchange = () => chrome.storage.sync.set({ monNotify: $('monNotify').checked });
  renderMonitor();
}
chrome.storage.onChanged.addListener((ch, area) => {
  if (area === 'local' && (ch.hits || ch.watch || ch.monState || ch.monLast)) renderMonitor();
});

// ================= LIBRARY =================
const LIB_PAGE = 60;
let refs = [], chans = [], refNow = {}, libLimit = LIB_PAGE, libRun = 0;
let libFolder = null; // null = all, '' = videos without a folder, otherwise the folder's name
let libKind = '';
let selecting = false, gallery = localStorage.getItem('yta-lib-gallery') === '1';
let openId = null; // id of the video in the details panel
const selected = new Set();
const videos = n => `${n} video${n === 1 ? '' : 's'}`;
const channels = n => `${n} channel${n === 1 ? '' : 's'}`;
const isSaved = id => refs.some(r => r.id === id) || chans.some(c => c.id === id);
const libItem = id => refs.find(r => r.id === id) || chans.find(c => c.id === id);
const chanId = r => r.channelId || refNow[r.id]?.ch || '';
const STATUS = { '': 'New idea', planned: 'Planned', made: 'Made' };
// How much the views grew since the video was saved, in percent. null = not looked up yet.
const gain = r => { const n = refNow[r.id]; return n?.v > 0 && r.views > 0 && n.t > r.savedAt ? Math.round((n.v / r.views - 1) * 100) : null; };
const rate = r => perDay(r.views, daysOld(r.published, r.savedAt)); // as it was when saved, like the views
const thumbUrl = (r, img) => img || `https://i.ytimg.com/vi/${r.id}/mqdefault.jpg`;

// Next to the video you are working on, or above the list.
function libSay(text, err) {
  const el = openId && $('detStatus') || $('libStatus');
  for (const x of [$('libStatus'), $('detStatus')]) if (x && x !== el) status(x, '');
  status(el, text, err);
}

function libList() {
  const q = $('libSearch').value.trim().toLowerCase(), key = $('libSort').value, channel = $('libChannel').value, min = +$('libMin').value, state = $('libState').value;
  const val = r => (key === 'perDay' ? rate(r) : key === 'gain' ? gain(r) : r[key]) ?? -1;
  if (libKind === 'channel') return [];
  return refs
    .filter(r => (!libKind || r.isShort === (libKind === 'short')) && (!channel || r.channel === channel) && (!min || r.ratio >= min) && (!state || (r.status || 'new') === state)
      && (libFolder === null || (libFolder ? inFolder(r, libFolder) : !foldersOf(r).length))
      && (!q || `${r.title}\n${r.channel}\n${r.note}\n${foldersOf(r).join('\n')}`.toLowerCase().includes(q)))
    .sort((a, b) => val(b) - val(a));
}
// Saved channels: hidden by the filters that only make sense for videos.
function libChanList() {
  const q = $('libSearch').value.trim().toLowerCase();
  if (selecting || (libKind && libKind !== 'channel') || (!libKind && ($('libMin').value || $('libState').value || $('libChannel').value))) return [];
  return chans.filter(c => (libFolder === null || (libFolder ? inFolder(c, libFolder) : !foldersOf(c).length))
    && (!q || `${c.title}\n${c.handle}\n${c.note}\n${foldersOf(c).join('\n')}`.toLowerCase().includes(q)));
}
// What the buttons work on: the selected videos, or everything the filters show.
const libPicked = () => selecting && selected.size ? libList().filter(r => selected.has(r.id)) : libList();

// Folders in the menu, channel list, and folder suggestions.
function renderLibFilters() {
  const all = [...refs, ...chans], list = folderList(all).sort((a, b) => a.name.localeCompare(b.name));
  if (libFolder && !list.some(f => folderKey(f.name) === folderKey(libFolder))) libFolder = null;
  const none = all.filter(r => !foldersOf(r).length).length;
  $('libAll').textContent = all.length || '';
  if (libFolder === '' && !(none && list.length)) libFolder = null;
  const item = (icon, folder, name, n) => `<button data-folder="${esc(folder)}" title="${esc(name)}">${ytaIcon(icon)}<span>${esc(name)}</span><small>${n}</small></button>`;
  $('libFolders').innerHTML = list.map(f => item('folder', f.name, f.name, f.count)).join('') + (list.length && none ? item('none', '', 'No folder', none) : '');
  $('folderNames').innerHTML = list.map(f => `<option value="${esc(f.name)}">`).join('');
  $('libTitle').textContent = libFolder === null ? 'Library' : libFolder || 'No folder';
  $('folderActs').hidden = !libFolder;
  for (const b of $('libKinds').querySelectorAll('button')) b.classList.toggle('on', b.dataset.kind === libKind);
  for (const id of ['libState', 'libMin', 'libChannel']) $(id).hidden = libKind === 'channel';
  $('libSort').hidden = $('libSelect').hidden = $('libView').hidden = libKind === 'channel';
  renderNav();

  const count = {}, before = $('libChannel').value;
  for (const r of refs) if (r.channel) count[r.channel] = (count[r.channel] || 0) + 1;
  $('libChannel').innerHTML = '<option value="">All channels</option>' + Object.keys(count).sort((a, b) => a.localeCompare(b))
    .map(c => `<option value="${esc(c)}">${esc(c)} (${count[c]})</option>`).join('');
  $('libChannel').value = Object.hasOwn(count, before) ? before : '';
  markFilters();
}
// A filter that is set looks different from one that is not.
function markFilters() { for (const s of document.querySelectorAll('.bar select:not([id$=Sort])')) s.classList.toggle('on', !!s.value); }

function renderSelection() {
  $('libBar').hidden = !selecting;
  $('library').classList.toggle('selecting', selecting);
  $('libSelect').textContent = selecting ? 'Done selecting' : 'Select';
  $('selCount').textContent = `${selected.size} selected`;
  for (const id of ['selAdd', 'selMove', 'selOut', 'selThumbs', 'selRemove']) $(id).disabled = !selected.size;
  $('selMove').hidden = $('selOut').hidden = !libFolder;
  $('selOut').textContent = `Take out of "${libFolder}"`;
  for (const c of $('library').querySelectorAll('.vid')) c.classList.toggle('sel', selecting && selected.has(c.dataset.id));
  for (const c of document.querySelectorAll('.vid[data-id], tr[data-id]')) c.classList.toggle('cur', c.dataset.id === openId);
}

async function renderLibrary() {
  const run = ++libRun;
  renderLibFilters();
  const list = libList(), shown = list.slice(0, libLimit);
  // Never act on videos the filters hide.
  const ids = new Set(list.map(r => r.id));
  for (const id of selected) if (!ids.has(id)) selected.delete(id);
  const imgs = await chrome.storage.local.get(shown.map(r => 'refimg:' + r.id));
  if (run !== libRun) return; // a newer render has started
  $('library').classList.toggle('gallery', gallery);
  $('libView').textContent = gallery ? 'Details' : 'Gallery';
  const saved = libChanList(), n = refs.length + chans.length, shownN = list.length + saved.length;
  $('libCount').textContent = n ? (shownN === n ? `${n} saved` : `${shownN} of ${n} saved`) : '';
  $('library').innerHTML = shown.map(r => {
    const g = gain(r), subs = exChannels.get(chanId(r))?.subs;
    return videoCard({ ...r, rate: rate(r) }, { img: imgs['refimg:' + r.id], remove: true,
      extra: g >= 5 ? `<span class="pill up" title="Views since you saved it">+${fmt(g)}%</span>` : '',
      lines: [esc(r.channel) + (subs != null ? ` · ${short(subs)} subs` : ''), (r.views != null ? short(r.views) + ' views · ' : '') + `saved ${ago(r.savedAt)}`,
        r.status && `<span class="st ${r.status}">${STATUS[r.status]}</span>`] });
  }).join('') || (saved.length ? '' : `<p class="empty">${n ? 'Nothing saved matches.' : 'Nothing saved yet. Point at a video on YouTube and click the save button, save one from the Niche finder, or use Add by link.'}</p>`);
  $('libChans').innerHTML = saved.length ? (libKind ? '' : '<h2>Channels</h2>') + channelTable(saved.map(c => ({ ...c, ...exChannels.get(c.id) })), false) : '';
  $('libMore').hidden = list.length <= libLimit;
  $('libMore').textContent = `Show more (${list.length - shown.length} left)`;
  renderSelection();
}

function libReset() { libLimit = LIB_PAGE; return renderLibrary(); }
$('libSearch').oninput = libReset;
for (const id of ['libSort', 'libChannel', 'libMin', 'libState']) $(id).onchange = libReset;
$('libKinds').onclick = e => { const b = e.target.closest('button'); if (b) { libKind = b.dataset.kind; if (libKind === 'channel') setSelecting(false); libReset(); } };
$('libMore').onclick = () => { libLimit += LIB_PAGE; renderLibrary(); };
$('libView').onclick = () => { gallery = !gallery; localStorage.setItem('yta-lib-gallery', gallery ? '1' : '0'); renderLibrary(); };
// The Export menu closes after a choice or a click elsewhere.
document.addEventListener('click', e => { for (const m of document.querySelectorAll('details.menu[open]')) if (!e.target.closest('summary')) m.open = false; });

// ---------- folders ----------
async function setFolders(ids, add, remove, done) {
  const r = await send({ type: 'refFolders', ids, add, remove });
  libSay(r?.ok ? done : 'Folder not changed: ' + (r?.error || 'reload the extension'), !r?.ok);
  return !!r?.ok;
}
$('folderActs').addEventListener('click', async e => {
  const b = e.target.closest('button'), from = libFolder;
  if (!b || !from) return;
  if ('rename' in b.dataset) {
    const to = folderName(prompt('New name for this folder:', from) ?? '');
    if (!to || to === from) return;
    if (folderKey(to) !== folderKey(from) && folderList([...refs, ...chans]).some(f => folderKey(f.name) === folderKey(to)) && !confirm(`"${to}" already exists. Put everything from "${from}" in it?`)) return;
    const r = await send({ type: 'folderRename', from, to });
    if (r?.ok) { await readLibrary(); libFolder = to; await libReset(); renderDetail(); }
    return libSay(r?.ok ? 'Folder renamed.' : 'Not renamed: ' + (r?.error || 'reload the extension'), !r?.ok);
  }
  if (!confirm(`Delete the folder "${from}"? What is in it stays in the library.`)) return;
  const r = await send({ type: 'folderRename', from, to: '' });
  libSay(r?.ok ? 'Folder deleted. What was in it is still in the library.' : 'Not deleted: ' + (r?.error || 'reload the extension'), !r?.ok);
});
// A folder exists as long as a video is in it, so a new one starts with choosing its videos.
$('newFolder').onclick = async () => {
  const name = folderName(prompt('Name of the new folder:') ?? '');
  if (!name) return;
  const old = folderList([...refs, ...chans]).find(f => folderKey(f.name) === folderKey(name));
  if (old) return openFolder(old.name);
  openFolder(null);
  if (libKind === 'channel') libKind = '';
  if (!refs.length) return libSay('Save a video first, then put it in the folder.', true);
  setSelecting(true);
  $('selFolder').value = name;
  libSay(`Click the videos for "${name}", then "Add to folder".`);
};

// ---------- remove, with undo ----------
const UNDO_TIME = 10000;
let undo = null, undoTimer; // undo = { removed (from refRemove), imgs: { storage key: thumbnail } }
async function removeVideos(ids) {
  await flushNote(); // a note that is still being typed comes back too
  const imgs = await chrome.storage.local.get(ids.map(id => 'refimg:' + id));
  const r = await send({ type: 'refRemove', ids });
  if (!r?.ok) return libSay('Not removed: ' + (r?.error || 'reload the extension'), true);
  libSay('');
  if (!r.removed?.refs.length) return;
  // Removed one more while Undo is still there: it brings back all of them.
  undo = {
    removed: { refs: [...(undo?.removed.refs || []), ...r.removed.refs], chans: [], refNow: { ...undo?.removed.refNow, ...r.removed.refNow } },
    imgs: { ...undo?.imgs, ...imgs }
  };
  showUndo();
}
function showUndo(error) {
  const list = undo.removed.refs;
  $('undo').innerHTML = `<div><span>${esc(error || (list.length === 1 ? `Removed "${list[0].title}"` : `${videos(list.length)} removed`))}</span><button>Undo</button></div>`;
  waitUndo();
}
function waitUndo() { clearTimeout(undoTimer); undoTimer = setTimeout(hideUndo, UNDO_TIME); }
function hideUndo() { clearTimeout(undoTimer); undo = null; $('undo').replaceChildren(); }
// It stays while the pointer or the keyboard is on it.
for (const e of ['pointerenter', 'focusin']) $('undo').addEventListener(e, () => clearTimeout(undoTimer));
for (const e of ['pointerleave', 'focusout']) $('undo').addEventListener(e, () => { if (undo) waitUndo(); });
$('undo').addEventListener('click', async e => {
  if (!e.target.closest('button') || !undo) return;
  const was = undo;
  hideUndo();
  let error = '';
  try {
    await chrome.storage.local.set(was.imgs); // first, so the cards are drawn with their thumbnails
    const r = await send({ type: 'refPutBack', removed: was.removed });
    if (!r?.ok) error = r?.error || 'reload the extension';
  } catch (err) { error = err.message; }
  if (!error) return libSay(`${videos(was.removed.refs.length)} put back.`);
  if (undo) return libSay('Not put back: ' + error, true); // something else was removed meanwhile
  undo = was;
  showUndo('Not put back: ' + error);
});

// ---------- several at once ----------
function setSelecting(on) {
  selecting = on;
  selected.clear();
  if (on) closeDetail(); else $('selFolder').value = '';
  renderSelection();
}
$('libSelect').onclick = () => { setSelecting(!selecting); libSay(''); };
$('selAll').onclick = () => {
  const list = libList(), all = list.every(r => selected.has(r.id));
  for (const r of list) all ? selected.delete(r.id) : selected.add(r.id);
  renderSelection();
};
async function selToFolder(move) {
  const name = folderName($('selFolder').value), ids = [...selected];
  if (!name) { libSay('Type a folder name first.', true); return $('selFolder').focus(); }
  const out = move && folderKey(name) !== folderKey(libFolder) ? [libFolder] : [];
  if (await setFolders(ids, [name], out, `${videos(ids.length)} ${move ? 'moved' : 'added'} to "${name}".`)) $('selFolder').value = '';
}
$('selAdd').onclick = () => selToFolder(false);
$('selMove').onclick = () => selToFolder(true);
$('selFolder').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing && selected.size) selToFolder(false); };
$('selOut').onclick = () => setFolders([...selected], [], [libFolder], `${videos(selected.size)} taken out of "${libFolder}".`);
$('selRemove').onclick = async () => {
  const ids = [...selected];
  if (ids.length > 1 && !confirm(`Remove ${videos(ids.length)} from the library, with their notes?`)) return;
  await removeVideos(ids);
};
$('selThumbs').onclick = async () => {
  const items = libPicked().map(({ id, isShort, title, views, ratio }) => ({ id, isShort, title, views, ratio }));
  libSay(`Downloading ${items.length} thumbnail${items.length === 1 ? '' : 's'}... (to stop, open the YTA Tools popup)`);
  const r = await send({ type: 'bulk', items, page: 'Library' + (libFolder ? ' - ' + libFolder : '') });
  libSay(r?.ok ? `${r.stopped ? 'Stopped' : 'Done'}: ${r.done}/${r.total} + _list.csv${r.failed ? ` (${r.failed} failed)` : ''}` : 'Failed: ' + r?.error, !r?.ok);
};
// A click opens the details, or selects the video while selecting. Ctrl, Shift, and Cmd keep their browser meaning.
document.addEventListener('click', async e => {
  const save = e.target.closest('[data-save]');
  if (save) {
    e.preventDefault();
    save.disabled = true;
    const r = await saveUnsaved(save.dataset.save);
    save.disabled = false;
    if (!r?.ok) alert('Not saved: ' + (r?.error || 'reload the extension'));
    return;
  }
  const del = e.target.closest('[data-unsave]');
  if (del) {
    del.disabled = true;
    await removeVideos([del.dataset.unsave]);
    del.disabled = false;
    return;
  }
  const link = e.target.closest('.vlink'), id = link?.closest('[data-id]').dataset.id, picking = selecting && tab === 'library';
  if (!id || (!picking && (e.ctrlKey || e.metaKey || e.shiftKey))) return;
  e.preventDefault();
  if (!picking) return id === openId ? closeDetail() : openDetail(id);
  selected.has(id) ? selected.delete(id) : selected.add(id);
  renderSelection();
});

// ---------- details of one video ----------
let typed = null, noteTimer; // typed = a note that is not saved yet: { id, note }
async function flushNote() {
  clearTimeout(noteTimer);
  if (!typed) return;
  const { id, note } = typed;
  typed = null;
  if ((libItem(id)?.note ?? '') === note.trim()) return;
  const r = await send({ type: 'refNote', id, note: note.trim() });
  (tab === 'channel' && id === channelId ? chanSay : libSay)(r?.ok ? 'Note saved.' : 'Note not saved: ' + r?.error, !r?.ok);
}
window.addEventListener('pagehide', flushNote);

function openDetail(id) {
  flushNote();
  openId = id;
  libSay('');
  renderDetail();
  renderSelection();
  $('det').scrollTop = 0;
  const r = refs.find(r => r.id === id);
  if (r && (r.published === undefined || Date.now() - (refNow[id]?.t || 0) > 36e5)) send({ type: 'refCheck', ids: [id] });
}
function closeDetail() {
  if (!openId) return;
  flushNote();
  openId = null;
  renderDetail();
  renderSelection();
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('linkDlg').open && e.target.id !== 'detFolder') closeDetail(); });

const avatar = c => c?.avatar ? `<img class="avatar" src="${esc(c.avatar)}" alt="" referrerpolicy="no-referrer">` : `<span class="avatar">${ytaIcon('person')}</span>`;
const folderChips = (r, id) => `<div class="infold">${foldersOf(r).map(f => `<button class="pill" data-out="${esc(f)}" title="Take out of this folder">${esc(f)}${ytaIcon('close')}</button>`).join('')}<input id="${id}" list="folderNames" placeholder="Add to folder" maxlength="40" aria-label="Add to folder"></div>`;
// A video that is not in the library: from the page that is open.
const unsaved = id => RESEARCH.includes(tab) ? nicheVideos.get(id) : exVideos.get(id);
const saveUnsaved = id => RESEARCH.includes(tab) ? saveNiche(id) : saveSeen(id);
async function renderDetail() {
  const ref = refs.find(x => x.id === openId), r = ref || unsaved(openId), box = $('det');
  if (!r) openId = null;
  $('app').classList.toggle('open', !!r);
  box.hidden = !r;
  if (!r) return box.replaceChildren();
  const img = (await chrome.storage.local.get('refimg:' + r.id))['refimg:' + r.id];
  if (openId !== r.id) return;
  const said = $('detStatus'), old = said && box.dataset.id === r.id ? [said.textContent, said.classList.contains('err')] : null;
  const typing = document.activeElement?.id === 'detNote' && box.dataset.id === r.id ? document.activeElement.selectionStart : null;
  const tile = (value, name, cls = '') => `<div class="${cls}"><b>${value}</b><span>${name}</span></div>`;
  const act = (a, icon, name) => `<button data-act="${a}">${ytaIcon(icon)}${name}</button>`;
  const ch = chanId(r), c = (RESEARCH.includes(tab) && nicheChannels.get(ch)) || exChannels.get(ch) || chans.find(x => x.id === ch), now = refNow[r.id], perDayNow = ref ? rate(r) : r.rate;
  box.dataset.id = r.id;
  box.innerHTML = `<button class="x" data-act="close" aria-label="Close">${ytaIcon('close')}</button>
    <a class="dlink" href="${videoUrl(r)}" target="_blank" aria-label="Open on YouTube">${picture(r, img)}</a>
    <h2>${esc(r.title)}</h2>
    ${ch ? `<a class="chline" href="#channel/${ch}">${avatar(c)}<span>${esc(r.channel || c?.title)}<small>${c?.subs != null ? short(c.subs) + ' subscribers' : 'Open channel'}</small></span></a>` : `<span class="vsub">${esc(r.channel)}</span>`}
    <div class="tiles">
      ${tile(r.ratio != null ? ratioText(r.ratio) : '–', 'Outlier score', r.ratio != null ? ratioLevel(r.ratio) : '')}${tile(perDayNow != null ? short(perDayNow) : '–', 'Views per day')}
      ${tile(r.views != null ? short(r.views) : '–', ref ? 'Views when saved' : 'Views')}${tile(r.published ? ago(r.published).replace(' ago', '') : '–', 'Since the upload')}
    </div>
    ${ref ? `${now?.v && r.views ? `<h3>Views since you saved it, ${ago(r.savedAt)}</h3>
    <div class="then">${[['When saved', r.views], ['Now', now.v]].map(([n, v]) => `<div><span>${n}</span><i><u style="width:${v / Math.max(now.v, r.views) * 100}%"></u></i><b>${short(v)}</b></div>`).join('')}</div>` : ''}
    <h3>Idea status</h3>
    <div class="seg">${Object.entries(STATUS).map(([k, n]) => `<button data-status="${k}" class="${(r.status || '') === k ? 'on' : ''}" aria-pressed="${(r.status || '') === k}">${n}</button>`).join('')}</div>
    <h3>Folders</h3>
    ${folderChips(r, 'detFolder')}
    <h3>Why it works</h3>
    <textarea id="detNote" placeholder="Why is it interesting?" aria-label="Note">${esc(typed?.id === r.id ? typed.note : r.note)}</textarea>` : `<button class="pri wide" data-act="save">Save to library</button>`}
    <div id="detStatus" class="status"></div>
    <h3>Next step</h3>
    <div class="acts">${act('feed', 'feed', 'Use in feed test')}${act('title', 'title', 'Check title')}${act('similar', 'search', 'Similar videos')}${act('monitor', 'monitor', 'Monitor channel')}${act('thumb', 'download', 'Thumbnail')}${act('copy', 'copy', ref ? 'Copy link + note' : 'Copy link')}</div>
    ${ref ? '<button class="ghost rm" data-act="remove">Remove from library</button>' : ''}`;
  if (old) status($('detStatus'), ...old);
  if (typing != null) { $('detNote').focus(); $('detNote').setSelectionRange(typing, typing); }
}
$('det').addEventListener('input', e => {
  if (e.target.id !== 'detNote') return;
  typed = { id: openId, note: e.target.value };
  clearTimeout(noteTimer);
  noteTimer = setTimeout(flushNote, 800);
});
async function detailFolder(input) {
  const name = folderName(input.value);
  input.value = '';
  if (name && openId) await setFolders([openId], [name], [], `Added to "${name}".`);
}
$('det').addEventListener('change', e => { if (e.target.id === 'detNote') flushNote(); else if (e.target.id === 'detFolder') detailFolder(e.target); });
$('det').addEventListener('keydown', e => {
  if (e.target.id !== 'detFolder' || e.isComposing) return;
  if (e.key === 'Enter') detailFolder(e.target);
  if (e.key === 'Escape') { e.target.value = ''; e.target.blur(); }
});
$('det').addEventListener('click', async e => {
  const btn = e.target.closest('button'), r = refs.find(x => x.id === openId) || unsaved(openId);
  if (!btn || !r) return;
  await flushNote();
  if ('status' in btn.dataset) {
    const res = await send({ type: 'refStatus', ids: [r.id], status: btn.dataset.status });
    return res?.ok || libSay('Status not changed: ' + (res?.error || 'reload the extension'), true);
  }
  if (btn.dataset.out) return setFolders([r.id], [], [btn.dataset.out], `Taken out of "${btn.dataset.out}".`);
  const act = btn.dataset.act;
  if (act === 'close') return closeDetail();
  if (act === 'similar') { location.hash = '#similar/' + r.id; return; }
  if (act === 'save') {
    btn.disabled = true;
    const res = await saveUnsaved(r.id);
    btn.disabled = false;
    return libSay(res?.ok ? 'Saved to your library.' : 'Not saved: ' + (res?.error || 'reload the extension'), !res?.ok);
  }
  if (act === 'copy') {
    const note = $('detNote')?.value.trim();
    await navigator.clipboard.writeText(note === undefined ? videoUrl(r) : `ref: ${videoUrl(r)} ${note}`.trim());
    return libSay(note === undefined ? 'Link copied.' : 'Link + note copied.');
  }
  if (act === 'remove') return removeVideos([r.id]);
  if (act === 'title') {
    const lines = $('titles').value.split('\n').filter(t => t.trim() && t.trim() !== r.title);
    $('titles').value = [r.title, ...lines].join('\n');
    $('titles').oninput();
    showTab('title');
    return scrollTo(0, 0);
  }
  btn.disabled = true;
  try {
    if (act === 'thumb') {
      const res = await send({ type: 'thumb', id: r.id, isShort: r.isShort, title: r.title, channel: r.channel });
      libSay(res?.ok ? `Thumbnail saved (${res.res}).` : 'Failed: ' + (res?.error || 'reload the extension'), !res?.ok);
    } else if (act === 'monitor') {
      libSay('Adding the channel...');
      const res = await send({ type: 'monAdd', inputs: [videoUrl(r)] });
      const known = /already monitored/.test(res?.failed?.[0] || '');
      libSay(!res?.ok ? 'Failed: ' + res?.error : res.added.length ? 'Now monitoring ' + res.added.join(', ') + '.' : known ? 'This channel is already monitored.' : res.failed.join('\n'), !res?.ok || (!res.added.length && !known));
    } else if (act === 'feed') await toFeedTest(r);
  } catch (err) { libSay('Failed: ' + err.message, true); }
  btn.disabled = false;
});

// Puts a saved video in the first free variant of the feed test, with its thumbnail as large as YouTube has it.
async function toFeedTest(r) {
  let v = mock.variants.find(x => !x.img && !x.title);
  if (!v && mock.variants.length >= 5) return libSay('The feed test already has 5 variants. Remove one there first.', true);
  libSay('Loading its thumbnail...');
  let blob = null;
  for (const name of r.isShort ? ['oar2', 'maxresdefault', 'mqdefault'] : ['maxresdefault', 'mqdefault']) {
    try {
      const res = await fetch(`https://i.ytimg.com/vi/${r.id}/${name}.jpg`, { signal: AbortSignal.timeout(6000) });
      if (res.ok) { blob = await res.blob(); break; }
    } catch { break; } // no connection, or too slow: use the saved copy
  }
  if (!blob) {
    const img = (await chrome.storage.local.get('refimg:' + r.id))['refimg:' + r.id];
    if (!img) return libSay('Its thumbnail could not be loaded.', true);
    blob = await (await fetch(img)).blob();
  }
  const p = await processThumb(blob);
  if (!v) mock.variants.push(v = {});
  Object.assign(v, { img: p.data, format: p.format, info: p.info, title: r.title.slice(0, 100), duration: '' });
  renderVariants();
  saveMock();
  showTab('feed');
  scrollTo(0, 0);
}

// ---------- add by link ----------
$('libAdd').onclick = () => {
  $('linkFolder').value = libFolder || '';
  status($('linkStatus'), '');
  $('linkDlg').showModal();
};
$('linkClose').onclick = () => $('linkDlg').close();
$('linkGo').onclick = async () => {
  const links = [...new Set($('linkText').value.split(/\s+/).filter(Boolean))], folder = folderName($('linkFolder').value);
  if (!links.length) return status($('linkStatus'), 'Paste a link first.', true);
  $('linkGo').disabled = true;
  let added = 0, known = 0;
  const failed = [];
  for (const [i, link] of links.entries()) {
    status($('linkStatus'), `Adding ${i + 1}/${links.length}...`);
    const r = await send({ type: 'refLink', link, folder });
    if (!r?.ok) failed.push([link, r?.error || 'reload the extension']);
    else if (r.updated) known++; else added++;
  }
  $('linkGo').disabled = false;
  $('linkText').value = failed.map(f => f[0]).join('\n'); // what is left can be corrected and tried again
  const text = [added && `${added} added${folder ? ` to "${folder}"` : ''}.`, known && `${known} already in the library.`, ...failed.map(f => `${f[0]}: ${f[1]}`)].filter(Boolean).join('\n');
  status($('linkStatus'), text, !!failed.length);
  if (!failed.length) { $('linkDlg').close(); libSay(text); }
};

// Looks up today's views of saved videos (and missing upload dates): 20 each time Studio opens, at most once a day per video,
// the ones not looked up for the longest time first.
async function checkSaved() {
  for (let left = 20; left > 0; left -= 5) {
    const seen = r => r.published === undefined ? -1 : refNow[r.id]?.t || 0;
    const ids = refs.filter(r => r.published !== null && Date.now() - seen(r) > 864e5).sort((a, b) => seen(a) - seen(b)).slice(0, 5).map(r => r.id);
    if (!ids.length) return;
    const r = await send({ type: 'refCheck', ids });
    if (!r?.ok || r.stopped) return;
    await readLibrary();
    await renderLibrary();
  }
}

async function saveFile(sub, file, text, mime) {
  const { path } = await send({ type: 'path', sub, file });
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  try { await chrome.downloads.download({ url, filename: path, conflictAction: 'uniquify', saveAs: false }); }
  finally { setTimeout(() => URL.revokeObjectURL(url), 60000); }
  return path;
}
const today = () => new Date().toLocaleDateString('sv'); // YYYY-MM-DD, local time

$('libMd').onclick = async () => {
  const list = libPicked(), saved = libChanList();
  if (!list.length && !saved.length) return libSay('Nothing to copy.', true);
  const line = s => s.replace(/\s+/g, ' ').trim();
  await navigator.clipboard.writeText([...list.map(r => {
    const facts = [r.channel, r.ratio != null && `${r.ratio}x median`, r.views != null && `${fmt(r.views)} views`, rate(r) != null && `${fmt(rate(r))}/day`].filter(Boolean).join(', ');
    return `- [${line(r.title).replace(/[\[\]\\]/g, '\\$&')}](${videoUrl(r)}) (${facts})${r.note ? ': ' + line(r.note) : ''}`;
  }), ...saved.map(c => `- [${line(c.title).replace(/[\[\]\\]/g, '\\$&')}](${channelUrl(c)}) (channel${c.subs != null ? `, ${fmt(c.subs)} subscribers` : ''})${c.note ? ': ' + line(c.note) : ''}`)].join('\n'));
  libSay(`Copied ${[list.length && videos(list.length), saved.length && channels(saved.length)].filter(Boolean).join(' and ')} as Markdown.`);
};
$('libCsv').onclick = async () => {
  const list = libPicked(), saved = libChanList();
  if (!list.length && !saved.length) return libSay('Nothing to export.', true);
  const rows = [['saved', 'title', 'channel', 'type', 'views', 'x_median', 'folders', 'note', 'url', 'uploaded', 'views_per_day', 'status', 'views_now', 'subscribers'],
    ...list.map(r => [new Date(r.savedAt).toLocaleDateString('sv'), r.title, r.channel, r.isShort ? 'Shorts' : 'Video', r.views ?? '', r.ratio ?? '', foldersOf(r).join('; '), r.note, videoUrl(r),
      r.published ? new Date(r.published).toLocaleDateString('sv') : '', rate(r) ?? '', STATUS[r.status || ''], refNow[r.id]?.v ?? '', '']),
    ...saved.map(c => [new Date(c.savedAt).toLocaleDateString('sv'), c.title, c.title, 'Channel', '', '', foldersOf(c).join('; '), c.note, channelUrl(c), '', '', '', '', c.subs ?? ''])];
  const csv = '\ufeff' + rows.map(r => r.map(v => /[",\r\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : v).join(',')).join('\r\n');
  try { libSay('Saved to Downloads/' + await saveFile('library', `yta-library-${today()}.csv`, csv, 'text/csv')); }
  catch (e) { libSay('Failed: ' + e.message, true); }
};

chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== 'local' || !(ch.refs || ch.chans || ch.refNow)) return;
  const sum = () => JSON.stringify([...refs, ...chans].map(({ note, ...r }) => r)) + JSON.stringify(refNow), before = sum();
  if (ch.refs) refs = ch.refs.newValue || [];
  if (ch.chans) chans = ch.chans.newValue || [];
  if (ch.refNow) refNow = ch.refNow.newValue || {};
  if (sum() !== before) { renderLibrary(); renderDetail(); return renderSeen(); }
  // Only a note changed: don't redraw, or a click right after typing would miss its button.
  for (const [id, t] of [[openId, $('detNote')], [channelId, $('chNote')]]) {
    const r = libItem(id);
    if (r && t && t !== document.activeElement && typed?.id !== id) t.value = r.note;
  }
});

async function readLibrary() { ({ refs = [], chans = [], refNow = {} } = await chrome.storage.local.get(['refs', 'chans', 'refNow'])); }
async function initLibrary() {
  await readLibrary();
  await readCollection();
  renderLibrary();
}

// ================= BACKUP =================
const BACKUP_FORMAT = 1;

$('backupBtn').onclick = async () => {
  $('backupBtn').disabled = true;
  try {
    const all = await chrome.storage.local.get(null);
    const images = {};
    for (const k in all) if (k.startsWith('refimg:')) images[k.slice(7)] = all[k];
    const file = {
      app: 'yta-tools', format: BACKUP_FORMAT, version: chrome.runtime.getManifest().version, savedAt: new Date().toISOString(),
      settings: await chrome.storage.sync.get(null), titles: $('titles').value,
      watch: all.watch || [], hits: all.hits || [], refs: all.refs || [], chans: all.chans || [], mock, images
    };
    const path = await saveFile('backup', `yta-backup-${today()}.json`, JSON.stringify(file), 'application/json');
    status($('backupStatus'), `Saved to Downloads/${path} (${file.refs.length} saved video${file.refs.length === 1 ? '' : 's'}, ${channels(file.chans.length)} saved, ${file.watch.length} monitored).`);
  } catch (e) { status($('backupStatus'), 'Failed: ' + e.message, true); }
  $('backupBtn').disabled = false;
};

$('restoreBtn').onclick = () => $('restoreFile').click();
$('restoreFile').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  $('restoreBtn').disabled = true;
  try {
    let data = null;
    try { data = JSON.parse(await f.text()); } catch {}
    if (data?.app !== 'yta-tools') throw new Error('this is not a YTA Tools backup file');
    if (data.format !== BACKUP_FORMAT) throw new Error('this backup was made by a newer version of YTA Tools, update the extension first');
    status($('backupStatus'), 'Restoring...');
    clearTimeout(saveTimer);
    await chrome.storage.local.set({ mock });
    // Thumbnails go straight to storage: together they can be too big for one message.
    const have = new Set(refs.map(r => r.id));
    for (const r of Array.isArray(data.refs) ? data.refs : []) {
      const img = data.images?.[r?.id];
      if (/^[\w-]{11}$/.test(r?.id) && !have.has(r.id) && /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(img)) await chrome.storage.local.set({ ['refimg:' + r.id]: img });
    }
    const { settings, watch, hits, refs: saved, chans: savedChans, mock: feed } = data;
    const r = await send({ type: 'restore', data: { settings, watch, hits, refs: saved, chans: savedChans, mock: feed } });
    if (!r?.ok) throw new Error(r?.error || 'no response');
    if (!$('titles').value && typeof data.titles === 'string') { $('titles').value = data.titles; $('titles').oninput(); }
    await initFeed();
    await initMonitor();
    status($('backupStatus'), `Restored: ${r.refs} saved video${r.refs === 1 ? '' : 's'}, ${channels(r.chans)} in the library, ${r.channels} monitored, settings${r.feed ? ', feed test variants' : ''}. Anything already here was kept.`);
  } catch (err) { status($('backupStatus'), 'Not restored: ' + err.message, true); }
  $('restoreBtn').disabled = false;
};

// ================= SYNC =================
const SYNC_BUSY_MAX = 3 * 6e4; // a sync "running" longer than this was cut off (browser closed meanwhile)

async function renderSync() {
  const mini = text => { $('syncMini').textContent = text; };
  if (!SYNC_CLIENT_ID) { $('syncCard').hidden = true; return; }
  const { syncAccount: a, syncState: s = {} } = await chrome.storage.local.get(['syncAccount', 'syncState']);
  const busy = !!s.busy && Date.now() - (s.at || 0) < SYNC_BUSY_MAX;
  $('syncOut').hidden = !!a;
  $('syncOn').hidden = !a;
  if (!a) return mini('Sync & backup');
  const last = s.last ? 'Synced ' + (Date.now() - s.last < 6e4 ? 'just now' : ago(s.last)) : 'Not synced yet';
  mini(busy ? 'Syncing...' : s.needSignIn ? 'Sync: sign in again' : s.error ? 'Sync failed' : last);
  $('syncWho').textContent = 'Signed in as ' + a.email;
  $('syncNowBtn').textContent = s.needSignIn ? 'Sign in again' : 'Sync now';
  $('syncNowBtn').disabled = busy;
  status($('syncStatus'), busy ? s.busy
    : s.needSignIn ? 'Google wants you to sign in again before syncing.'
    : s.error ? 'Last sync failed: ' + s.error
    : last + '.',
  !busy && !!(s.needSignIn || s.error));
}

async function syncAndReload() {
  const r = await send({ type: 'syncNow' });
  await renderSync();
  if (r?.ok) await initMonitor(); // the monitor settings; the rest follows storage changes by itself
}

async function signIn() {
  status($('syncStatus'), 'Waiting for Google...');
  try { await googleSignIn(); return true; }
  catch (e) { status($('syncStatus'), 'Not signed in: ' + e.message, true); return false; }
}

$('syncIn').onclick = async () => {
  $('syncIn').disabled = true;
  const ok = await signIn();
  $('syncIn').disabled = false;
  if (!ok) return;
  await renderSync();
  await syncAndReload();
};
$('syncNowBtn').onclick = async () => {
  const { syncState: s = {} } = await chrome.storage.local.get('syncState');
  if (s.needSignIn && !await signIn()) return;
  $('syncNowBtn').disabled = true;
  await syncAndReload();
};
$('syncOffBtn').onclick = async () => {
  if (!confirm('Sign out of sync? Your data stays in this browser and in your Google Drive.')) return;
  await send({ type: 'syncSignOut' });
  await renderSync();
  status($('syncStatus'), 'Signed out. Your data stays in this browser and in your Google Drive.');
};
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && (ch.syncState || ch.syncAccount)) renderSync(); });
setInterval(renderSync, 30000);

// ================= SETTINGS =================
const OPTIONS = { theme: 'auto', folder: 'YTA', perChannel: true, shortsPortrait: true, hoverButton: true, toolbar: true, outlier: true, feedOutlier: true, dim: 0, collect: true };
async function renderSettings() {
  const s = await chrome.storage.sync.get(OPTIONS);
  $('optTheme').value = s.theme;
  $('optDim').value = String(s.dim);
  $('exSize').textContent = `Now ${fmt(exVideos.size)} videos (up to ${fmt(DB_MAX)}) and ${fmt(exChannels.size)} channels.`;
  if (document.activeElement !== $('optFolder')) $('optFolder').value = s.folder;
  for (const b of document.querySelectorAll('[data-opt]')) b.checked = s[b.dataset.opt];
}
async function setOption(key, value) {
  try { await chrome.storage.sync.set({ [key]: value }); status($('optStatus'), 'Saved.'); }
  catch (e) { status($('optStatus'), 'Not saved: ' + e.message, true); }
}
$('optTheme').onchange = e => setOption('theme', e.target.value);
$('optDim').onchange = e => setOption('dim', +e.target.value);
$('exClear').onclick = async () => {
  if (!confirm('Empty the collection? Your library stays as it is, and collecting starts again as you browse.')) return;
  const r = await send({ type: 'dbClear' });
  await readCollection();
  renderSettings();
  status($('optStatus'), r?.ok ? 'The collection is empty.' : 'Not emptied: ' + (r?.error || 'reload the extension'), !r?.ok);
};
$('optFolder').onchange = e => { e.target.value = e.target.value.trim() || 'YTA'; setOption('folder', e.target.value); };
for (const b of document.querySelectorAll('[data-opt]')) b.onchange = () => setOption(b.dataset.opt, b.checked);
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'sync' && Object.keys(ch).some(k => k in OPTIONS)) renderSettings(); });

// ---------- updated on disk, but not reloaded ----------
// This page is read from disk right away, while the background keeps running the old code until a reload.
async function checkStale() {
  const [r, disk] = await Promise.all([
    send({ type: 'path', sub: 'backup', file: 'x' }),
    fetch('manifest.json', { cache: 'no-store' }).then(x => x.json()).catch(() => null)
  ]);
  $('stale').hidden = !!r?.ok && (!disk || disk.version === chrome.runtime.getManifest().version);
}
$('reloadExt').onclick = () => chrome.runtime.reload();

// ---------- start ----------
checkStale();
// Not before explore.js has loaded.
document.addEventListener('DOMContentLoaded', async () => {
  await initFeed();
  await initMonitor();
  await initLibrary();
  showTab(location.hash.slice(1));
  renderSettings();
  await renderSync();
  // Fetch what other browsers changed since the last sync.
  const { syncAccount } = await chrome.storage.local.get('syncAccount');
  if (syncAccount && SYNC_CLIENT_ID) await syncAndReload();
  checkSaved(); // after the sync: missing upload dates are written to the library, and must not outdate an edit made elsewhere
});
