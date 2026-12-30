// YTA Tools: popup. Actions for the open video and page, and the way into Studio.
const $ = id => document.getElementById(id);

function parseVideo(url) {
  try {
    const u = new URL(url);
    if (u.hostname === 'youtu.be') { const id = u.pathname.slice(1, 12); return /^[\w-]{11}$/.test(id) ? { id, isShort: false } : null; }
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

function status(text, ok = true) {
  const s = $('status');
  s.textContent = text;
  s.className = ok ? 'ok' : 'err';
}

ytaFillIcons();

const toTab = (tabId, msg) => chrome.tabs.sendMessage(tabId, msg)
  .catch(() => ({ ok: false, error: 'Reload the YouTube tab (F5), then try again.' }));

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url || '';
  const isYT = /^https:\/\/www\.youtube\.com\//.test(url);
  const v = parseVideo(url);

  $('notyt').hidden = isYT;
  $('bulkBtn').hidden = !isYT;
  $('video').hidden = !v;
  $('watchBtn').hidden = !v && !/^https:\/\/www\.youtube\.com\/(@[^/]+|channel\/UC[\w-]{22}|c\/[^/]+|user\/[^/]+)/.test(url);

  // studio status
  let { mock, hits = [], refs = [], chans = [] } = await chrome.storage.local.get(['mock', 'hits', 'refs', 'chans']);
  const nVar = (mock?.variants || []).filter(x => x.img).length;
  $('mockOn').checked = !!mock?.enabled;
  const mockTitle = () => { $('mockState').title = $('mockOn').checked ? `On: ${nVar} test thumbnail${nVar === 1 ? '' : 's'} in the feed` : 'Show test thumbnails in the feed'; };
  mockTitle();
  $('monState').textContent = hits.filter(h => !h.seen).length || '';
  const drawCount = () => { $('libState').textContent = refs.length + chans.length || ''; };
  drawCount();
  $('mockOn').onchange = async () => {
    const { mock: m } = await chrome.storage.local.get('mock');
    if (!m || !(m.variants || []).some(x => x.img)) {
      $('mockOn').checked = false;
      return status('No test thumbnail yet. Open Studio → Feed test.', false);
    }
    await chrome.storage.local.set({ mock: { ...m, enabled: $('mockOn').checked } });
    mockTitle();
  };
  document.querySelectorAll('[data-studio]').forEach(b => b.onclick = () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('studio.html#' + b.dataset.studio) });
    window.close();
  });

  // The open video: its numbers, and its folders. Folders picked before saving are used when it is saved.
  const saved = () => refs.find(r => r.id === v?.id), picked = new Set();
  function drawVideo() {
    const ref = saved(), all = folderList([...refs, ...chans]);
    const names = [...all.map(f => f.name), ...[...picked].filter(p => !all.some(f => folderKey(f.name) === folderKey(p)))];
    const on = n => ref ? inFolder(ref, n) : picked.has(n);
    $('refLabel').textContent = ref ? 'Saved' : 'Save';
    $('refLabel').parentElement.classList.toggle('saved', !!ref);
    const input = document.createElement('input');
    input.placeholder = 'New folder';
    input.maxLength = 40;
    input.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing && folderName(input.value)) pickFolder(folderName(input.value), true); };
    $('folders').replaceChildren(...names.sort((a, b) => on(b) - on(a)).slice(0, 12).map(n => {
      const b = document.createElement('button');
      b.textContent = n;
      b.classList.toggle('on', on(n));
      b.setAttribute('aria-pressed', on(n));
      b.onclick = () => pickFolder(n, !on(n));
      return b;
    }), input);
  }
  async function pickFolder(name, on) {
    name = folderList([...refs, ...chans]).find(f => folderKey(f.name) === folderKey(name))?.name || name;
    if (!saved()) { on ? picked.add(name) : picked.delete(name); return drawVideo(); }
    const r = await chrome.runtime.sendMessage({ type: 'refFolders', ids: [v.id], [on ? 'add' : 'remove']: [name] });
    r?.ok ? status(on ? `Added to "${name}"` : `Taken out of "${name}"`) : status('Folder not changed: ' + r?.error, false);
  }
  if (v) {
    if (saved()) $('why').value = saved().note;
    drawVideo();
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== 'local' || (!ch.refs && !ch.chans)) return;
      if (ch.refs) refs = ch.refs.newValue || [];
      if (ch.chans) chans = ch.chans.newValue || [];
      drawCount();
      drawVideo();
    });
    $('prev').src = `https://i.ytimg.com/vi/${v.id}/${v.isShort ? 'oar2' : 'mqdefault'}.jpg`;
    const pill = (text, cls, title) => { const p = document.createElement('span'); p.className = 'pill ' + cls; p.textContent = text; p.title = title; return p; };
    toTab(tab.id, { type: 'videoStats' }).then(async r => {
      if (!r?.ok || !r.title) r = await chrome.runtime.sendMessage({ type: 'oembed', id: v.id });
      $('vtitle').textContent = r?.title || v.id;
      $('vchannel').textContent = r?.channel || '';
      $('pills').replaceChildren(...[
        r?.ratio && pill(ratioText(r.ratio), ratioLevel(r.ratio), r.tip),
        r?.rate != null && pill(shortNum(r.rate) + '/day', '', 'Average views per day since the upload'),
        r?.views && pill(shortNum(r.views) + ' views', '', r.views.toLocaleString('en-US'))
      ].filter(Boolean));
    });
  }

  document.body.addEventListener('click', async e => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    btn.disabled = true;
    try {
      if (act === 'thumb') {
        status('Downloading...');
        const r = await chrome.runtime.sendMessage({ type: 'thumb', ...v });
        r?.ok ? status(`Saved (${r.res})`) : status('Failed: ' + r?.error, false);
      } else if (act === 'frame') {
        const r = await toTab(tab.id, { type: 'grabFrame' });
        r?.ok ? status('Frame saved') : status(r?.error || 'Could not grab the frame', false);
      } else if (act === 'info') {
        status('Reading video data...');
        const r = await toTab(tab.id, { type: 'getInfo' });
        if (!r?.ok) return status(r?.error || 'Failed', false);
        await navigator.clipboard.writeText(r.text);
        const tags = (r.text.match(/^- Tags \((\d+)\)/m) || [])[1];
        status(`Copied (Markdown, ${tags ?? 0} tags)`);
      } else if (act === 'ref') {
        const link = v.isShort ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}`;
        await navigator.clipboard.writeText(`ref: ${link} ${$('why').value.trim()}`.trim());
        status('Copied. Saving to library...');
        const r = await toTab(tab.id, { type: 'saveRef', note: $('why').value.trim() });
        if (r?.ok && picked.size) {
          await chrome.runtime.sendMessage({ type: 'refFolders', ids: [v.id], add: [...picked] });
          picked.clear();
        }
        r?.ok ? status(r.updated ? 'Already in library, note updated + copied' : 'Saved to library + copied')
          : status('Copied, but not saved to library: ' + (r?.error || 'reload the extension, then press F5 on YouTube'), false);
      } else if (act === 'tx') {
        status('Getting transcript...');
        const r = await toTab(tab.id, { type: 'getTranscript' });
        if (!r?.ok) return status(r?.error || 'Failed', false);
        await navigator.clipboard.writeText(r.text);
        status(`Transcript saved + copied (${r.count} lines, ${r.words.toLocaleString('en-US')} words)`);
      } else if (act === 'watchch') {
        status('Adding to monitored channels...');
        const r = await chrome.runtime.sendMessage({ type: 'monAdd', inputs: [url] });
        if (!r?.ok) return status(r?.error || 'Failed', false);
        r.added.length ? status('Monitoring: ' + r.added.join(', ')) : status(r.failed.join('; ') || 'Failed', false);
      } else if (act === 'bulk') {
        const c = await toTab(tab.id, { type: 'collect' });
        if (!c?.items) return status(c?.error || 'Could not read the page', false);
        if (!c.items.length) return status('No video thumbnails on this page', false);
        if (btn.dataset.armed !== String(c.items.length)) {
          btn.dataset.armed = String(c.items.length);
          btn.querySelector('span').textContent = `Click again: ${c.items.length} thumbnail${c.items.length === 1 ? '' : 's'}`;
          return status(`Folder: ${c.page}`);
        }
        delete btn.dataset.armed;
        btn.querySelector('span').textContent = 'All thumbnails';
        status(`Downloading ${c.items.length} thumbnail${c.items.length === 1 ? '' : 's'}... (you can close this popup; the icon shows how many are left)`);
        $('bulkStop').hidden = false;
        const r = await chrome.runtime.sendMessage({ type: 'bulk', ...c });
        $('bulkStop').hidden = true;
        r?.ok ? status(`${r.stopped ? 'Stopped' : 'Done'}: ${r.done}/${r.total} + _list.csv${r.failed ? ` (${r.failed} failed)` : ''}`) : status('Failed: ' + r?.error, false);
      }
    } catch (err) {
      status(String(err.message || err), false);
    } finally {
      btn.disabled = false;
    }
  });

  // bulk download: can be stopped, also after the popup was closed and opened again
  $('bulkStop').onclick = async () => {
    $('bulkStop').hidden = true;
    await chrome.runtime.sendMessage({ type: 'bulkStop' });
    status('Stopping...');
  };
  chrome.runtime.sendMessage({ type: 'bulkState' }).then(r => {
    if (!r?.left) return;
    $('bulkStop').hidden = false;
    status(`Bulk download running, ${r.left} left`);
  }, () => {});

})();
