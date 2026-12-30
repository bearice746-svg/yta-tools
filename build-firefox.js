// Builds the Firefox version from the same source files: node build-firefox.js
// Output: dist/firefox/ (load it via about:debugging) and dist/yta-tools-firefox-v<version>.zip
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = __dirname;
const dist = path.join(root, 'dist');
const out = path.join(dist, 'firefox');
const FILES = ['background.js', 'monitor.js', 'db.js', 'folders.js', 'library.js', 'score.js', 'niche.js', 'auth.js', 'sync.js', 'views.js', 'icons.js', 'theme.js', 'content.js', 'content.css', 'page.js', 'popup.html', 'popup.css', 'popup.js',
  'studio.html', 'studio.css', 'studio.js', 'explore.js', 'finder.js', 'research.js', 'fonts', 'icons', 'LICENSE'];

const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
// Firefox runs MV3 backgrounds as an event page, not a service worker.
manifest.background = { scripts: ['views.js', 'monitor.js', 'db.js', 'folders.js', 'library.js', 'score.js', 'niche.js', 'auth.js', 'sync.js', 'background.js'] };
// "key" pins the Chrome extension ID (the Google sign-in redirect depends on it); Firefox uses the gecko id below.
delete manifest.key;
manifest.browser_specific_settings = {
  gecko: {
    id: 'yta-tools@bearice746-svg.github.io', // permanent: changing it makes Firefox treat this as a new add-on
    strict_min_version: '140.0',
    data_collection_permissions: { required: ['none'] }
  }
};

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of FILES) fs.cpSync(path.join(root, f), path.join(out, f), { recursive: true });
// The shortcut settings live somewhere else in Firefox.
const page = path.join(out, 'studio.html');
const html = fs.readFileSync(page, 'utf8');
const hint = 'Change them at chrome://extensions/shortcuts';
if (!html.includes(hint)) throw new Error('shortcut hint not found in studio.html');
fs.writeFileSync(page, html.replace(hint, 'Change them in about:addons → gear icon → Manage Extension Shortcuts'));
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

// manifest.json must sit at the top level of the ZIP.
const zip = path.join(dist, `yta-tools-firefox-v${manifest.version}.zip`);
fs.rmSync(zip, { force: true });
const names = fs.readdirSync(out);
const r = process.platform === 'win32'
  ? spawnSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-cf', zip, ...names], { cwd: out, stdio: 'inherit' })
  : spawnSync('zip', ['-qr', zip, ...names], { cwd: out, stdio: 'inherit' });
if (r.status !== 0) throw new Error('could not create the ZIP');
console.log('Built', path.relative(root, out), 'and', path.relative(root, zip));
