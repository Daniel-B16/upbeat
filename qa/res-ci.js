// The residents in other engines: a song on floor 12 (two office workers) and 72 (two party guests).
// usage: node qa/res-ci.js <game> <webkit|firefox|chromium> [device]
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const pw = require('playwright');
const mockLookup = require('./mock_lookup.js');
const { PNG, FONT_FIX } = require('./lib.js');
const ROOT = path.resolve(process.argv[2] || 'game');
const ENGINE = process.argv[3] || 'webkit';
const DEVICE = process.argv[4] || '';
const OUT = path.resolve('out');
const SONG = fs.readFileSync(path.join(__dirname, 'wav', 'dance128.wav'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
const tag = `${ENGINE}${DEVICE ? '-' + DEVICE.replace(/\W+/g, '') : ''}`;
let n = 0;
const ok = (m) => { n++; console.log(`✓ [${tag}] ${m}`); };
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await pw[ENGINE].launch(ENGINE === 'firefox' ? { firefoxUserPrefs: { 'media.autoplay.default': 0, 'media.autoplay.block-webaudio': false } } : process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ['--autoplay-policy=no-user-gesture-required'] } : {});
  fs.mkdirSync(OUT, { recursive: true });
  for (const floor of [12, 72]) {
    const ctx = await browser.newContext(DEVICE ? { ...pw.devices[DEVICE], deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 800 } });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.addInitScript(`window.__startFloor = ${floor}; window.__res = []; document.addEventListener('DOMContentLoaded', () => { const real = window.drawResident; window.drawResident = function (rect, o) { __res.push({ frame: o.frame, flip: o.flip, ex: o.exclaim, kind: o.kind }); return real.apply(this, arguments); }; });`);
    await p.route('https://itunes.apple.com/lookup**', mockLookup(p));
    await p.route('https://audio.test/**', (r) => r.fulfill({ contentType: 'audio/wav', body: SONG, headers: { 'Access-Control-Allow-Origin': '*' } }));
    await p.route('https://art.test/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
    await p.route('https://fonts.*/**', (r) => r.abort());
    await p.goto(base + '/index.html');
    await p.addStyleTag({ content: FONT_FIX });
    await p.waitForTimeout(1500);
    await p.evaluate(() => { const o = Daily.ridePool; Daily.ridePool = (S) => [S.find((x) => x.id === 'so-what'), ...o(S).filter((x) => x.id !== 'so-what')]; window.__r = Math.random; Math.random = () => 0.99999; });
    if (DEVICE) await p.tap('#unlimitedBtn'); else await p.click('#unlimitedBtn');
    await p.waitForFunction(() => !document.getElementById('guessInput').disabled, null, { timeout: 30000 });
    await p.evaluate(() => { Math.random = window.__r; });
    await p.waitForTimeout(3000);
    const spots = await p.evaluate(() => window.__el.residents());
    const R = await p.evaluate(() => __res.slice(-60));
    assert.ok(spots.length >= 1 && R.length > 10, `floor ${floor}: ${spots.length} spots, ${R.length} drawn`);
    const frames = [...new Set(R.map((r) => r.frame))].sort();
    await p.fill('#guessInput', 'Max Martin'); await p.press('#guessInput', 'Enter');
    await p.waitForTimeout(200);
    const ex = await p.evaluate(() => __res.slice(-6).some((r) => r.ex));
    const box = await p.evaluate(() => { const r = document.getElementById('sceneBox').getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; });
    await p.screenshot({ path: `${OUT}/res-${tag}-${floor}.png`, clip: box });
    assert.ok(ex, 'the "!" on a big answer');
    assert.deepEqual(errors, []);
    ok(`floor ${floor}: ${spots.length} resident(s) (kind ${R[0].kind}), frames ${frames.join('/')}, the "!" on a big answer, no errors`);
    await ctx.close();
  }
  console.log(`[${tag}] ${n} checks passed`);
  await browser.close(); server.close();
})().catch((e) => { console.log(`[${tag}] FAIL: ${e.message}`); process.exit(1); });
