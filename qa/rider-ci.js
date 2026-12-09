// The rider's close-up and reactions, in other engines.
// usage: node qa/rider-ci.js <game> <webkit|firefox|chromium> [device]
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
const WATCH = () => {
  window.__poses = [];
  const orig = window.drawAvatar;
  window.drawAvatar = function (rect, o) { if (o && o.h === 11) { const l = __poses[__poses.length - 1]; if (!l || l.pose !== o.pose || l.phones !== +(o.phones || 0).toFixed(1)) __poses.push({ pose: o.pose, phones: +(o.phones || 0).toFixed(1) }); } return orig.apply(this, arguments); };
};
const look = (p) => p.evaluate(() => {
  const c = document.getElementById('scene'); const r = c.getBoundingClientRect();
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let lit = 0;
  for (let i = 0; i < d.length; i += 4 * 97) if (d[i] + d[i + 1] + d[i + 2] > 30) lit++;
  return { w: c.width, css: Math.round(r.width), lit: lit / (d.length / (4 * 97)) };
});
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await pw[ENGINE].launch(ENGINE === 'firefox' ? { firefoxUserPrefs: { 'media.autoplay.default': 0, 'media.autoplay.block-webaudio': false } } : process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ['--autoplay-policy=no-user-gesture-required'] } : {});
  const ctx = await browser.newContext(DEVICE ? { ...pw.devices[DEVICE], deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('https://itunes.apple.com/lookup**', mockLookup(p));
  await p.route('https://audio.test/**', (r) => r.fulfill({ contentType: 'audio/wav', body: SONG, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await p.route('https://art.test/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await p.route('https://fonts.*/**', (r) => r.abort());
  await p.goto(base + '/index.html');
  await p.addStyleTag({ content: FONT_FIX });
  await p.waitForTimeout(1500);
  await p.evaluate(WATCH);
  const before = await look(p);
  await p.evaluate(() => { const o = Daily.ridePool; Daily.ridePool = (S) => [S.find((x) => x.id === 'so-what'), ...o(S).filter((x) => x.id !== 'so-what')]; window.__r = Math.random; Math.random = () => 0.99999; });
  if (DEVICE) await p.tap('#unlimitedBtn'); else await p.click('#unlimitedBtn');
  await p.waitForFunction(() => !document.getElementById('guessInput').disabled, null, { timeout: 30000 });
  await p.evaluate(() => { Math.random = window.__r; });
  await p.waitForTimeout(1500);
  const zoomed = await look(p);
  assert.ok(zoomed.w === zoomed.css && zoomed.lit > 0.5, JSON.stringify(zoomed));
  let P = await p.evaluate(() => window.__poses);
  assert.ok(P.some((x) => x.phones > 0 && x.phones < 1) && P[P.length - 1].phones === 1, JSON.stringify(P));
  fs.mkdirSync(OUT, { recursive: true });
  await p.screenshot({ path: `${OUT}/rider-${tag}.png` });
  ok(`close-up: the canvas is drawn at screen size (${zoomed.w} px) and the building fills it (${Math.round(zoomed.lit * 100)}% lit); headphones went on`);
  for (const g of ['Max Martin', 'zzz nope', 'Pink']) { await p.fill('#guessInput', g); await p.press('#guessInput', 'Enter'); await p.waitForTimeout(700); }
  P = await p.evaluate(() => window.__poses);
  for (const pose of ['hop', 'shrug', 'pump']) assert.ok(P.some((x) => x.pose === pose), pose);
  ok('reactions: hop (12F), shrug (miss), pump (4F)');
  if (DEVICE) await p.tap('#closeDoorsBtn'); else await p.click('#closeDoorsBtn');
  await p.waitForTimeout(700);
  const out = await look(p);
  assert.ok(out.w < out.css && out.lit > 0.5, JSON.stringify(out));
  ok(`doors closing: zoomed out (back to a game-sized canvas, ${out.w} px)`);
  await p.waitForSelector('#screen-summary:not([hidden])', { timeout: 30000 });
  assert.deepEqual(errors, []);
  console.log(`[${tag}] ${n} checks passed`);
  await browser.close(); server.close();
})().catch((e) => { console.error(`[${tag}] FAIL:`, e.message); process.exit(1); });
