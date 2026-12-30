const DEFAULTS = { folder: 'YTA', perChannel: true, shortsPortrait: true, hoverButton: true, toolbar: true, outlier: true, feedOutlier: true };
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

const toTab = (tabId, msg) => chrome.tabs.sendMessage(tabId, msg)
  .catch(() => ({ ok: false, error: 'Reload the YouTube tab (F5), then try again.' }));

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url || '';
  const isYT = /^https:\/\/www\.youtube\.com\//.test(url);
  const v = parseVideo(url);

  $('notyt').hidden = isYT;
  $('page').hidden = !isYT;
  $('video').hidden = !v;
  $('watchPage').hidden = !/^https:\/\/www\.youtube\.com\/(@[^/]+|channel\/UC[\w-]{22}|c\/[^/]+|user\/[^/]+)/.test(url);

  // studio status
  const { mock, hits = [] } = await chrome.storage.local.get(['mock', 'hits']);
  const nVar = (mock?.variants || []).filter(x => x.img).length;
  $('mockOn').checked = !!mock?.enabled;
  $('mockState').textContent = mock?.enabled ? `on, ${nVar} variant${nVar === 1 ? '' : 's'}` : '';
  const unseen = hits.filter(h => !h.seen).length;
  $('monState').textContent = unseen ? `${unseen} new outlier${unseen === 1 ? '' : 's'}` : '';
  $('mockOn').onchange = async () => {
    const { mock: m } = await chrome.storage.local.get('mock');
    if (!m || !(m.variants || []).some(x => x.img)) {
      $('mockOn').checked = false;
      return status('No test thumbnail yet. Open Studio → Feed test.', false);
    }
    await chrome.storage.local.set({ mock: { ...m, enabled: $('mockOn').checked } });
    $('mockState').textContent = $('mockOn').checked ? `on, ${nVar} variant${nVar === 1 ? '' : 's'}` : '';
  };
  document.querySelectorAll('[data-studio]').forEach(b => b.onclick = () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('studio.html#' + b.dataset.studio) });
    window.close();
  });

  if (v) {
    const { refs = [] } = await chrome.storage.local.get('refs');
    const saved = refs.find(r => r.id === v.id);
    if (saved) $('why').value = saved.note;
    $('prev').src = `https://i.ytimg.com/vi/${v.id}/${v.isShort ? 'oar2' : 'hqdefault'}.jpg`;
    if (v.isShort) $('prev').style.aspectRatio = '9/16';
    if (v.isShort) $('prev').style.maxHeight = '260px';
    chrome.runtime.sendMessage({ type: 'oembed', id: v.id }).then(r => {
      $('vtitle').textContent = r?.title ? `${r.title} · ${r.channel}` : v.id;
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
          btn.textContent = `Click again: download ${c.items.length} thumbnail${c.items.length === 1 ? '' : 's'}`;
          return status(`Folder: ${c.page}`);
        }
        delete btn.dataset.armed;
        btn.textContent = '⬇ Download all thumbnails on page';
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

  // settings
  const s = await chrome.storage.sync.get(DEFAULTS);
  $('folder').value = s.folder;
  for (const k of ['perChannel', 'shortsPortrait', 'hoverButton', 'toolbar', 'outlier', 'feedOutlier']) {
    $(k).checked = s[k];
    $(k).addEventListener('change', () => chrome.storage.sync.set({ [k]: $(k).checked }));
  }
  $('folder').addEventListener('change', () =>
    chrome.storage.sync.set({ folder: $('folder').value.trim() || 'YTA' }));
})();
