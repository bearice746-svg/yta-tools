// YTA Studio: feed test, title check, channel monitor.
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n || 0).toLocaleString('en-US');
const short = n => n >= 1e9 ? (n / 1e9).toFixed(1).replace(/\.0$/, '') + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : String(n || 0);
const ago = t => {
  const m = Math.round((Date.now() - t) / 6e4);
  return m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};
const send = m => chrome.runtime.sendMessage(m).catch(e => ({ ok: false, error: e.message }));
function status(el, text, err) { el.textContent = text; el.classList.toggle('err', !!err); }

// ---------- tabs ----------
function showTab(name) {
  if (!['feed', 'title', 'monitor'].includes(name)) name = 'feed';
  for (const b of document.querySelectorAll('nav button')) b.classList.toggle('on', b.dataset.tab === name);
  for (const t of document.querySelectorAll('.tab')) t.hidden = t.id !== 'tab-' + name;
  if (location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
  if (name === 'title') renderTitles();
}
document.querySelector('nav').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (b) showTab(b.dataset.tab); });
window.addEventListener('hashchange', () => showTab(location.hash.slice(1)));

// ================= FEED TEST =================
const MOCK_DEFAULT = { enabled: false, mark: false, slots: '2, 6, 10', channel: '', avatar: '', views: '', variants: [{ img: '', title: '', format: '16:9', duration: '' }] };
let mock = structuredClone(MOCK_DEFAULT);
let saveTimer;
function saveMock() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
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
    const url = (h.isShort ? 'https://www.youtube.com/shorts/' : 'https://www.youtube.com/watch?v=') + h.id;
    const thumb = `https://i.ytimg.com/vi/${h.id}/${h.isShort ? 'oar2' : 'mqdefault'}.jpg`;
    return `<div class="hit ${h.seen ? '' : 'new'}" data-id="${h.id}">
      <a class="hthumb ${h.isShort ? 'short' : ''}" href="${url}" target="_blank" style="background-image:url('${thumb}')"><span class="ratio">${h.ratio}x</span></a>
      <div class="hbody">
        <a class="htitle" href="${url}" target="_blank">${esc(h.title)}</a>
        <span class="hmeta">${esc(h.chTitle)} · ${h.isShort ? 'Shorts' : 'Video'}</span>
        <span class="hmeta">${fmt(h.views)} views · ${ago(h.published).replace(' ago', '')} · median ${short(h.base)}</span>
        <div class="hbtn">
          ${h.seen ? '' : '<button class="small" data-act="seen">Mark as seen</button>'}
          <button class="small ghost" data-act="thumb">⬇ Thumbnail</button>
          <button class="small ghost" data-act="ref">⭐ Copy ref</button>
        </div>
      </div></div>`;
  }).join('') : '<p class="empty">No outliers yet. Add a channel, then click "Check now".</p>';

  $('channels').innerHTML = watch.length ? `<table><tr><th></th><th>Channel</th><th>Video median</th><th>Shorts median</th><th>Uploads in time window</th><th>Checked</th><th></th></tr>
    ${watch.map(c => {
      const st = monState[c.id] || {};
      const recent = (st.recent || []).slice(0, 4).map(r => `<div>${r.ratio != null ? `<b>${r.ratio}x</b>` : '–'} ${esc(r.title.slice(0, 60))} <span class="hint">${short(r.views)} · ${Math.round(r.ageH)} h${r.isShort ? ' · S' : ''}</span></div>`).join('') || '<span class="hint">no new uploads</span>';
      return `<tr><td>${c.avatar ? `<img class="avatar" src="${esc(c.avatar)}">` : ''}</td>
        <td><a href="https://www.youtube.com/${c.handle ? esc(c.handle) : 'channel/' + c.id}/videos" target="_blank">${esc(st.title || c.title)}</a><div class="hint">${esc(c.handle || c.id)}</div></td>
        <td>${st.medLong != null ? short(st.medLong) : '–'}</td><td>${st.medShort != null ? short(st.medShort) : '–'}</td>
        <td class="recent">${recent}</td>
        <td>${st.checked ? ago(st.checked) : '–'}${st.error ? `<div class="err">${esc(st.error)}</div>` : ''}</td>
        <td><button class="ghost small" data-rm="${c.id}">remove</button></td></tr>`;
    }).join('')}</table>` : '<p class="empty">No channels yet.</p>';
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
    const url = (h.isShort ? 'https://www.youtube.com/shorts/' : 'https://www.youtube.com/watch?v=') + id;
    await navigator.clipboard.writeText(`ref: ${url} outlier ${h.ratio}x channel median ${h.chTitle}`);
    btn.textContent = '✓ copied';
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

// ---------- start ----------
(async () => {
  await initFeed();
  await initMonitor();
  showTab(location.hash.slice(1));
})();
