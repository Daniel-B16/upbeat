/*
 * Tests for sharing and installing Upbeat: the link-preview tags and image in
 * index.html, the web app manifest and its icons, the iPhone meta tags, the
 * pixel font served from this site (no Google Fonts), no service worker, and the
 * Apple Music link that opens in the player's own country (js/itunes.js).
 * Run them with:   node tests/share.test.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`✓ ${name}`); } catch (err) { failed++; console.log(`✗ ${name}\n    ${err.message}`); }
}
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const html = read('index.html');
const SITE = `https://${read('CNAME').trim()}/`;
const head = html.slice(0, html.indexOf('</head>'));
const metas = [...head.matchAll(/<meta\s+([^>]*?)>/g)].map((m) => Object.fromEntries([...m[1].matchAll(/([\w:-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])));
const meta = (key, value) => metas.find((m) => m[key] === value);
const content = (key, value) => (meta(key, value) || {}).content;
const pngSize = (file) => { const b = fs.readFileSync(path.join(ROOT, file)); assert.equal(b.toString('latin1', 1, 4), 'PNG', `${file} is a PNG`); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

test('the site address comes from CNAME', () => {
  assert.match(SITE, /^https:\/\/[a-z0-9.-]+\/$/);
});

test('link previews: Open Graph and Twitter tags, with absolute URLs', () => {
  const title = 'Upbeat · the song-guessing elevator';
  const description = 'Hear a hit song, name what you know about it, and ride the elevator higher.';
  assert.equal(content('property', 'og:title'), title);
  assert.equal(content('property', 'og:description'), description);
  assert.equal(content('name', 'description'), description);
  assert.equal(content('property', 'og:type'), 'website');
  assert.equal(content('property', 'og:url'), SITE);
  assert.equal(content('property', 'og:image'), `${SITE}preview.png`);
  assert.equal(content('name', 'twitter:card'), 'summary_large_image');
  assert.equal(content('name', 'twitter:image'), `${SITE}preview.png`);
  assert.equal(content('name', 'twitter:title'), title);
  assert.equal(content('name', 'twitter:description'), description);
  assert.ok(content('property', 'og:image:alt') && content('name', 'twitter:image:alt'), 'the image has a description');
  assert.match(head, /<title>Upbeat · the song-guessing elevator<\/title>/);
});

test('the preview image is a 1200 x 630 PNG and its tags say so', () => {
  assert.deepEqual(pngSize('preview.png'), [1200, 630]);
  assert.equal(content('property', 'og:image:width'), '1200');
  assert.equal(content('property', 'og:image:height'), '630');
  assert.equal(content('property', 'og:image:type'), 'image/png');
  assert.ok(fs.statSync(path.join(ROOT, 'preview.png')).size < 600 * 1024, 'small enough for every chat app');
});

test('the manifest: name, short name, start URL, standalone, the lobby\'s colours, and three icons', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.name, 'Upbeat · the song-guessing elevator');
  assert.equal(m.short_name, 'Upbeat');
  assert.equal(m.display, 'standalone');
  assert.ok(m.start_url && m.scope);
  assert.equal(m.theme_color, '#14100c');
  assert.equal(m.background_color, '#14100c');
  assert.equal(content('name', 'theme-color'), m.theme_color);
  assert.match(read('css/style.css'), /--bg: #14100c/, 'the colour is the lobby\'s page colour');
  const want = [['192x192', 'any'], ['512x512', 'any'], ['512x512', 'maskable']];
  for (const [sizes, purpose] of want) {
    const icon = m.icons.find((i) => i.sizes === sizes && i.purpose === purpose);
    assert.ok(icon, `${sizes} ${purpose}`);
    assert.equal(icon.type, 'image/png');
    assert.deepEqual(pngSize(icon.src), sizes.split('x').map(Number), icon.src);
  }
  assert.match(head, /<link rel="manifest" href="manifest\.webmanifest">/);
});

test('the maskable icon keeps its design inside the central 80% (the safe circle)', () => {
  const { execFileSync } = require('node:child_process');
  const out = execFileSync('python3', ['-c', `
from PIL import Image
im = Image.open(${JSON.stringify(path.join(ROOT, 'icons/icon-maskable-512.png'))}).convert('RGBA')
bg = im.getpixel((0, 0))
w, h = im.size
worst = 0
for y in range(h):
    for x in range(w):
        if im.getpixel((x, y)) != bg:
            worst = max(worst, ((x + 0.5 - w / 2) ** 2 + (y + 0.5 - h / 2) ** 2) ** 0.5)
print(round(worst, 1), w * 0.4)
`], { encoding: 'utf8' }).trim().split(' ').map(Number);
  assert.ok(out[0] <= out[1], `farthest drawn pixel ${out[0]} from the middle; safe radius ${out[1]}`);
});

test('iPhone: Add to Home Screen opens it as an app, with a title, a status bar style and the touch icon', () => {
  assert.equal(content('name', 'apple-mobile-web-app-capable'), 'yes');
  assert.equal(content('name', 'mobile-web-app-capable'), 'yes');
  assert.equal(content('name', 'apple-mobile-web-app-title'), 'Upbeat');
  assert.equal(content('name', 'apple-mobile-web-app-status-bar-style'), 'black-translucent');
  assert.match(head, /rel="apple-touch-icon" href="apple-touch-icon\.png"/);
  assert.deepEqual(pngSize('apple-touch-icon.png'), [180, 180]);
});

test('full screen: the viewport covers the notch, and the layout keeps clear of it (safe-area insets)', () => {
  assert.match(content('name', 'viewport'), /viewport-fit=cover/);
  const css = read('css/style.css');
  for (const side of ['top', 'right', 'bottom', 'left']) assert.match(css, new RegExp(`--safe-${side[0]}: env\\(safe-area-inset-${side}, 0px\\)`));
  assert.match(css, /\.app \{[^}]*padding: max\(16px, var\(--safe-t\)\)/);
  assert.match(css, /body\.in-lobby \.app \{[^}]*var\(--safe-t\)/);
  assert.match(css, /body\.kb \.app \{[^}]*var\(--safe-t\)/);
  assert.match(css, /\.modal \{[^}]*var\(--safe-t\)/);
});

test('no service worker, and nothing that caches the game\'s files', () => {
  const files = ['index.html', ...fs.readdirSync(path.join(ROOT, 'js')).map((f) => `js/${f}`), 'css/style.css', 'manifest.webmanifest'];
  for (const f of files) {
    const text = read(f);
    assert.doesNotMatch(text, /serviceWorker|navigator\.serviceWorker|caches\.(open|match)|importScripts/, f);
  }
  for (const f of fs.readdirSync(ROOT)) assert.doesNotMatch(f, /^(sw|service-?worker).*\.js$/i, f);
});

test('the pixel font is served from this site (woff2, font-display swap, licence included); no Google Fonts', () => {
  const css = read('css/style.css');
  const face = css.match(/@font-face \{[^}]*\}/)[0];
  assert.match(face, /font-family: 'Press Start 2P'/);
  assert.match(face, /font-display: swap/);
  assert.match(face, /url\('\.\.\/fonts\/PressStart2P-Regular\.woff2'\) format\('woff2'\)/);
  const font = fs.readFileSync(path.join(ROOT, 'fonts/PressStart2P-Regular.woff2'));
  assert.equal(font.toString('latin1', 0, 4), 'wOF2');
  assert.ok(font.length > 10000 && font.length < 60000);
  assert.match(read('fonts/OFL.txt'), /SIL OPEN FONT LICENSE Version 1\.1/);
  assert.match(read('fonts/OFL.txt'), /Press Start 2P/);
  assert.match(head, /rel="preload" href="fonts\/PressStart2P-Regular\.woff2" as="font" type="font\/woff2" crossorigin/);
  for (const f of ['index.html', 'css/style.css', ...fs.readdirSync(path.join(ROOT, 'js')).filter((f) => !/^songs|artist/.test(f)).map((f) => `js/${f}`)]) {
    assert.doesNotMatch(read(f), /fonts\.googleapis|fonts\.gstatic|preconnect/, f);
  }
});

// ---------- Apple Music links ----------
function loadITunes() {
  const sandbox = { console, URL, Math, Map, Promise, Date, setTimeout, clearTimeout, document: {}, window: {} };
  vm.createContext(sandbox);
  vm.runInContext(`const CONFIG = { store: 'US' };\n${read('js/itunes.js')}\nthis.ITunes = ITunes;`, sandbox, { filename: 'itunes.js' });
  return sandbox.ITunes;
}
test('"Listen on Apple Music" uses Apple\'s geo link, so it opens in the player\'s own country; the track stays on the end', () => {
  const { ownStoreLink } = loadITunes();
  const us = 'https://music.apple.com/us/album/blinding-lights/1499378108?i=1499378112&uo=4';
  assert.equal(ownStoreLink(us), 'https://geo.music.apple.com/us/album/blinding-lights/1499378108?i=1499378112&uo=4');
  assert.equal(new URL(ownStoreLink(us)).searchParams.get('i'), '1499378112');
  assert.equal(ownStoreLink('https://itunes.apple.com/us/album/x/1?i=2'), 'https://geo.music.apple.com/us/album/x/1?i=2');
  assert.equal(ownStoreLink(ownStoreLink(us)), ownStoreLink(us), 'twice is the same as once');
});
test('anything that isn\'t an Apple Music link is left as it is (and no link stays no link)', () => {
  const { ownStoreLink } = loadITunes();
  for (const url of ['', 'https://m', 'https://example.com/us/album/x', 'http://music.apple.com/us/album/x', 'not a url', 'javascript:alert(1)']) assert.equal(ownStoreLink(url), url);
  assert.equal(ownStoreLink('https://music.apple.com.evil.test/us/album/x'), 'https://music.apple.com.evil.test/us/album/x');
});
test('previews still come from the US store', () => {
  assert.match(read('js/config.js'), /store: 'US'/);
  assert.match(read('js/itunes.js'), /country=\$\{CONFIG\.store\}/);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
