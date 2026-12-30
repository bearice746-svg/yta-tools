const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

// A script that is missing from the Firefox list only shows up as a broken add-on.
test('every script the extension uses is part of the Firefox build', () => {
  const m = JSON.parse(read('manifest.json'));
  const used = new Set([m.background.service_worker, m.action.default_popup, ...m.content_scripts.flatMap(c => [...c.js, ...(c.css || [])])]);
  for (const x of read('background.js').match(/importScripts\((.*?)\);/)[1].matchAll(/'([^']+)'/g)) used.add(x[1]);
  for (const page of ['popup.html', 'studio.html']) for (const x of read(page).matchAll(/(?:src|href)="([\w-]+\.(?:js|css))"/g)) used.add(x[1]);
  const list = read('build-firefox.js').match(/const FILES = \[([\s\S]*?)\];/)[1];
  for (const f of used) {
    assert.ok(fs.existsSync(path.join(root, f)), f + ' does not exist');
    assert.ok(list.includes(`'${f}'`), f + ' is not in build-firefox.js');
  }
});
