// The end of a song (muffled music, the climb's fade, stings), in other engines.
// usage: node qa/climb-ci.js <game> <webkit|firefox|chromium> [device]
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
  const t0 = performance.now(); const T = () => Math.round(performance.now() - t0);
  const ev = window.__ev = [];
  for (const name of ['sting', 'ding', 'doors', 'blip']) { const o = Sfx[name]; Sfx[name] = function (...a) { ev.push({ k: name, t: T(), a: a[0] }); return o.apply(this, a); }; }
  const f = Mixer.fadeTo; Mixer.fadeTo = (...a) => { ev.push({ k: 'fadeTo', t: T(), a: a[1] }); return f(...a); };
  const S = window.__s = []; const music = document.getElementById('music');
  setInterval(() => { const L = Mixer.levels(); S.push({ t: T(), fade: L.fade, lowpass: L.lowpass, muffle: L.muffle, paused: music.paused }); }, 25);
};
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
  await p.evaluate(() => {
    const orig = Daily.ridePool;
    Daily.ridePool = (S) => [S.find((x) => x.id === 'so-what'), ...orig(S).filter((x) => x.id !== 'so-what')];
    window.__random = Math.random; Math.random = () => 0.99999;
  });
  if (DEVICE) await p.tap('#unlimitedBtn'); else await p.click('#unlimitedBtn');
  await p.waitForFunction(() => !document.getElementById('guessInput').disabled, null, { timeout: 30000 });
  await p.evaluate(() => { Math.random = window.__random; });
  await p.evaluate(WATCH);
  await p.waitForTimeout(2500);
  const routed = await p.evaluate(() => Mixer.musicRouted());
  for (const g of ['Pink', 'So What', 'Funhouse', 'Max Martin']) { await p.fill('#guessInput', g); await p.press('#guessInput', 'Enter'); await p.waitForTimeout(300); }
  if (DEVICE) await p.tap('#closeDoorsBtn'); else await p.click('#closeDoorsBtn');
  await p.waitForSelector('#screen-summary:not([hidden])', { timeout: 30000 });
  await p.waitForTimeout(1000);
  const E = await p.evaluate(() => window.__ev); const S = await p.evaluate(() => window.__s);
  const doors = E.find((e) => e.k === 'doors' && e.a === false); const fade = E.find((e) => e.k === 'fadeTo'); const ding = E.filter((e) => e.k === 'ding').pop();
  const near = (t) => S.reduce((a, s) => (Math.abs(s.t - t) < Math.abs(a.t - t) ? s : a));
  const gaps = S.slice(1).map((x, i) => x.t - S[i].t);
  console.log(`[${tag}] samples: ${S.length}, longest gap ${Math.max(...gaps)} ms; doors ${doors.t}, fade ${fade.t} (+${Math.round(fade.a * 1000)}), ding ${ding.t}`);
  const before = near(doors.t - 30), shut = near(doors.t + 620), half = near(fade.t + fade.a * 500), arrive = near(ding.t);
  assert.ok(routed, 'music through Web Audio');
  assert.ok(before.lowpass > 15000 && before.fade > 0.97 && !before.paused, JSON.stringify(before));
  assert.ok(Math.abs(shut.lowpass - 600) < 20 && Math.abs(shut.muffle - 0.501) < 0.02, JSON.stringify(shut));
  assert.ok(half.fade > 0.1 && half.fade < 0.45, JSON.stringify(half));
  assert.ok(arrive.fade < 0.04 && Math.abs(fade.t + fade.a * 1000 - ding.t) < 150, JSON.stringify(arrive));
  const stop = S.find((s) => s.t > ding.t && s.paused);
  assert.ok(stop && stop.t - ding.t < 250, 'paused on arrival');
  const stings = E.filter((e) => e.k === 'sting').map((e) => e.a);
  assert.deepEqual(stings, [1, 2]);
  ok(`Close Doors after 34 floors: open before (${Math.round(before.lowpass)} Hz), muffled with the doors (${Math.round(shut.lowpass)} Hz, ${(20 * Math.log10(shut.muffle)).toFixed(1)} dB), fading over the ${fade.a.toFixed(2)} s climb (half way ${half.fade.toFixed(2)}), silent at the ding (${arrive.fade.toFixed(3)}), paused ${stop.t - ding.t} ms later; stings ${stings}`);
  if (DEVICE) await p.tap('#nextBtn'); else await p.click('#nextBtn');
  await p.waitForFunction(() => !document.getElementById('guessInput').disabled, null, { timeout: 30000 });
  await p.waitForTimeout(1600);
  const L = await p.evaluate(() => ({ ...Mixer.levels(), paused: document.getElementById('music').paused }));
  assert.ok(L.lowpass > 15000 && L.fade > 0.97 && L.muffle > 0.99 && !L.paused, JSON.stringify(L));
  ok('the next song: clear, faded in, playing');
  assert.deepEqual(errors, []);
  console.log(`[${tag}] ${n} checks passed`);
  await browser.close(); server.close();
})().catch((e) => { console.error(`[${tag}] FAIL:`, e.message); process.exit(1); });
