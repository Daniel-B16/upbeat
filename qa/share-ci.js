// Sharing and installing, in each engine: the page, its manifest and icons, the pixel font from our own
// site (normal, slow, blocked), the logo arrow's alignment once it loads, the notch (safe-area) CSS
// understood, the title lobby and the first song of a ride, and the Apple Music link.
// usage: node qa/share-ci.js <game> <webkit|firefox|chromium> [device]
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const pw = require('playwright');
const ROOT = path.resolve(process.argv[2] || 'game');
const ENGINE = process.argv[3] || 'webkit';
const DEVICE = process.argv[4] || '';
const OUT = path.resolve('out');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
let slowFont = 0;
const site = http.createServer((req, res) => {
  let pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = path.join(ROOT, pathname);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  const send = () => { res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res); };
  if (file.endsWith('.woff2') && slowFont) setTimeout(send, slowFont); else send();
});
const tag = `${process.env.TAGX || ''}${ENGINE}${DEVICE ? '-' + DEVICE.replace(/\W+/g, '') : ''}`;
const ok = (m) => console.log(`✓ [${tag}] ${m}`);
const WAV = fs.readFileSync(path.join(__dirname, 'wav', 'dance128.wav'));
let browser; let base;
async function open(extra = {}) {
  const ctxOpts = DEVICE ? { ...pw.devices[DEVICE] } : { viewport: { width: 1280, height: 800 } };
  const ctx = await browser.newContext({ ...ctxOpts, ...(extra.locale ? { locale: extra.locale } : {}) });
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.route('https://itunes.apple.com/lookup**', async (route) => {
    const url = new URL(route.request().url());
    const ids = (url.searchParams.get('id') || '').split(',').map(Number);
    const cb = url.searchParams.get('callback');
    const songs = await p.evaluate(() => SONGS.map((s) => ({ id: s.id, itunesId: s.itunesId, a: s.artists[0].name, t: s.title })));
    const results = songs.filter((s) => ids.includes(s.itunesId)).map((s) => ({ wrapperType: 'track', trackId: s.itunesId, trackName: s.t, artistName: s.a, collectionName: s.t, previewUrl: `https://audio.test/${s.id}.wav`, artworkUrl100: `https://art.test/${s.id}/100x100bb.png`, trackViewUrl: `https://music.apple.com/us/album/${s.id}/1440000000?i=${s.itunesId}&uo=4` }));
    await route.fulfill({ contentType: 'text/javascript', body: `${cb}(${JSON.stringify({ resultCount: results.length, results })});` });
  });
  await p.route('https://audio.test/**', (r) => r.fulfill({ contentType: 'audio/wav', body: WAV, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await p.route('https://art.test/**', (r) => r.abort());
  await p.route('https://geo.music.apple.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<title>ok</title>' }));
  return p;
}
const arrow = (p) => p.evaluate(() => {
  const a = document.querySelector('.logo-arrow'); const spans = [...a.parentElement.querySelectorAll('span')];
  const A = a.getBoundingClientRect(); const E = spans[3].getBoundingClientRect(); const T = spans[4].getBoundingClientRect();
  return { w: +A.width.toFixed(1), h: +A.height.toFixed(1), gapE: +(A.left - E.right).toFixed(1), gapT: +(T.left - A.right).toFixed(1), status: [...document.fonts].map((f) => f.status).join(',') };
});

(async () => {
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${site.address().port}/`;
  browser = await pw[ENGINE].launch();
  fs.mkdirSync(OUT, { recursive: true });
  const fails = [];
  const step = async (name, fn) => { try { await fn(); ok(name); } catch (e) { fails.push(name); console.log(`✗ [${tag}] ${name}: ${e.message.split('\n')[0]}`); } };

  // the page, manifest, icons, no outside requests
  await step('page, manifest and icons load; nothing is fetched from outside the site', async () => {
    const p = await open();
    const outside = [];
    p.on('request', (r) => { const u = new URL(r.url()); if (u.hostname !== '127.0.0.1' && !/apple\.com$|\.test$/.test(u.hostname)) outside.push(r.url()); });
    await p.goto(base); await p.waitForTimeout(2500);
    assert.deepEqual(outside, []);
    assert.equal(p.errors.length, 0, p.errors.join('; '));
    const m = await (await p.request.get(base + 'manifest.webmanifest')).json();
    assert.equal(m.short_name, 'Upbeat'); assert.equal(m.display, 'standalone');
    for (const i of m.icons) assert.equal((await p.request.get(base + i.src)).status(), 200, i.src);
    assert.equal((await p.request.get(base + 'preview.png')).status(), 200);
    assert.equal((await p.request.get(base + 'apple-touch-icon.png')).status(), 200);
    const tags = await p.evaluate(() => ({ viewport: document.querySelector('meta[name=viewport]').content, og: document.querySelector('meta[property="og:image"]').content, capable: document.querySelector('meta[name=apple-mobile-web-app-capable]').content }));
    assert.match(tags.viewport, /viewport-fit=cover/); assert.equal(tags.capable, 'yes');
    await p.close();
  });

  await step('the pixel font loads from the site and the logo arrow is aligned to it', async () => {
    const p = await open();
    await p.goto(base); await p.waitForTimeout(2500);
    const a = await arrow(p);
    await p.screenshot({ path: path.join(OUT, `share-${tag}-title.png`) });
    assert.match(a.status, /loaded/); assert.ok(await p.evaluate(() => document.fonts.check("12px 'Press Start 2P'")));
    assert.ok(a.w > 20 && Math.abs(a.w - a.h) < 4, JSON.stringify(a));
    assert.ok(Math.abs(a.gapE) < 4 && a.gapT > -1 && a.gapT < 8, JSON.stringify(a));
    await p.screenshot({ path: path.join(OUT, `share-${tag}-title.png`) });
    ok(`   arrow ${JSON.stringify(a)}`);
    await p.close();
  });

  await step('a slow font: the page shows at once in the fallback, then swaps and the arrow re-aligns', async () => {
    slowFont = 3500;
    const p = await open();
    await p.goto(base, { waitUntil: 'commit' }); await p.waitForTimeout(1500);
    const early = await arrow(p);
    assert.doesNotMatch(early.status, /^loaded/, JSON.stringify(early));
    assert.ok(await p.isVisible('#dailyBtn'), 'the Play button is there while the font loads');
    await p.waitForTimeout(6000);
    const late = await arrow(p);
    slowFont = 0;
    assert.match(late.status, /loaded/);
    assert.ok(late.w > early.w, `re-aligned: ${early.w} -> ${late.w}`);
    assert.ok(Math.abs(late.w - late.h) < 4 && Math.abs(late.gapE) < 4, JSON.stringify(late));
    assert.equal(p.errors.length, 0, p.errors.join('; '));
    await p.close();
  });

  await step('a blocked font: the game still works in the fallback', async () => {
    const p = await open();
    await p.route('**/*.woff2', (r) => r.abort());
    await p.goto(base); await p.waitForTimeout(2500);
    assert.ok(await p.isVisible('#dailyBtn'));
    const a = await arrow(p);
    assert.ok(a.w > 10, JSON.stringify(a));
    assert.equal(p.errors.length, 0, p.errors.join('; '));
    await p.screenshot({ path: path.join(OUT, `share-${tag}-fontblocked.png`) });
    await p.close();
  });

  await step('the notch CSS is understood (env(safe-area-inset-*) inside max()); nothing moves where the insets are 0', async () => {
    const p = await open();
    await p.goto(base); await p.waitForTimeout(1500);
    const r = await p.evaluate(() => ({ supports: CSS.supports('padding-top', 'max(16px, env(safe-area-inset-top, 0px))'), app: getComputedStyle(document.querySelector('.app')).paddingTop, sw: document.documentElement.scrollWidth, iw: innerWidth }));
    assert.ok(r.supports, JSON.stringify(r)); assert.ok(parseFloat(r.app) <= 16, JSON.stringify(r)); assert.ok(r.sw <= r.iw + 1, JSON.stringify(r));
    await p.close();
  });

  await step('a ride starts (Unlimited), the song plays, and "Listen on Apple Music" is the geo link with the track id', async () => {
    const p = await open({ locale: 'fr-FR' });
    await p.goto(base); await p.waitForTimeout(1500);
    await p.evaluate(() => { window.__random = Math.random; });
    await p.click('#unlimitedBtn');
    await p.waitForFunction(() => !document.getElementById('guessInput').disabled, null, { timeout: 40000 });
    await p.screenshot({ path: path.join(OUT, `share-${tag}-round.png`) });
    await p.click('#closeDoorsBtn');
    await p.waitForSelector('#screen-summary:not([hidden])', { timeout: 40000 });
    const href = await p.getAttribute('#sumLink', 'href');
    const track = await p.evaluate(() => SONGS.find((s) => s.title === document.getElementById('sumTitle').textContent).itunesId);
    const u = new URL(href);
    assert.equal(u.hostname, 'geo.music.apple.com'); assert.equal(u.searchParams.get('i'), String(track));
    assert.equal(p.errors.length, 0, p.errors.join('; '));
    await p.close();
  });

  await browser.close(); site.close();
  console.log(fails.length ? `FAILED [${tag}]: ${fails.join(' | ')}` : `ALL OK [${tag}]`);
  process.exit(fails.length ? 1 : 0);
})();
