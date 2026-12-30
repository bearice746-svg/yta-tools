// Loads the extension's plain scripts into a sandbox with a fake "chrome" and a fake YouTube, so they can be tested in Node.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function area() {
  const data = {};
  return {
    data,
    async get(q) {
      if (q == null) return structuredClone(data);
      const out = typeof q === 'object' && !Array.isArray(q) ? { ...q } : {};
      for (const k of typeof q === 'string' ? [q] : Array.isArray(q) ? q : Object.keys(q)) if (k in data) out[k] = structuredClone(data[k]);
      return out;
    },
    async set(v) { Object.assign(data, structuredClone(v)); },
    async remove(k) { for (const x of [k].flat()) delete data[x]; }
  };
}

// names = [...files, 'names to return']; fetch(url) -> { status, body }
module.exports = function load(files, names, { fetch = () => ({ status: 404 }), refuse = () => false } = {}) {
  const event = { addListener() {} };
  const storage = { local: area(), sync: area(), session: area(), onChanged: event };
  const downloads = [], requests = [];
  const chrome = {
    storage,
    runtime: { onMessage: event, onInstalled: event, onStartup: event, getPlatformInfo: async () => ({}) },
    downloads: { async download(o) { if (refuse(o)) throw new Error('Invalid filename'); downloads.push(o); return downloads.length; } },
    action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
    alarms: { onAlarm: event, create() {}, clear() {} },
    contextMenus: { onClicked: event }, commands: { onCommand: event }, notifications: { onClicked: event, create() {} }
  };
  const ctx = vm.createContext({
    chrome, console, structuredClone, URLSearchParams, TextEncoder, crypto, Blob, AbortSignal, btoa,
    URL: class extends URL { static createObjectURL = undefined; }, // like a Chrome service worker
    setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 1)), clearTimeout,
    fetch: async (url, o = {}) => {
      requests.push(String(url));
      const r = fetch(String(url), o);
      return new Response(r.body ?? null, { status: r.status ?? 200 });
    }
  });
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f });
  return { ...vm.runInContext(`({ ${names} })`, ctx), storage, downloads, requests };
};
