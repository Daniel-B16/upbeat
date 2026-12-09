// The building following the music, in other engines (WebKit as on iPhones, Firefox):
// a made-up 128 BPM song played through the game's own mixer and analyser.
// usage: node qa/musicqa-ci.js <game> <webkit|firefox|chromium> [device]
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pw = require('playwright');
const mockLookup = require('./mock_lookup.js');
const { PNG, FONT_FIX } = require('./lib.js');
const ROOT = path.resolve(process.argv[2] || 'game');
const ENGINE = process.argv[3] || 'webkit';
const DEVICE = process.argv[4] || '';
const SONG = fs.readFileSync(path.join(__dirname, 'wav', 'dance128.wav'));
const beat = (p) => p.evaluate(() => { const s = Beat.state; return { source: s.source, locked: s.locked, bpm: +s.bpm.toFixed(1), presence: +s.presence.toFixed(2), level: +s.level.toFixed(2), hits: s.hits, bar: s.bar, latency: +s.latency.toFixed(3), vibing: document.getElementById('screen-round').classList.contains('vibing'), beatVar: document.getElementById('guessInput').style.getPropertyValue('--beat') }; });
const sceneHash = (p) => p.evaluate(() => { const c = document.getElementById('scene'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 7) h = (h * 31 + d[i]) | 0; return h; });
// the game served over http (as on the real site), not file://
const http = require('http');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await pw[ENGINE].launch(ENGINE === 'firefox' ? { firefoxUserPrefs: { 'media.autoplay.default': 0, 'media.autoplay.block-webaudio': false } } : {});
  const ctx = await browser.newContext(DEVICE ? { ...pw.devices[DEVICE], deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('https://itunes.apple.com/lookup**', mockLookup(p));
  await p.route('https://audio.test/**', (r) => r.fulfill({ contentType: 'audio/wav', body: SONG, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await p.route('https://art.test/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await p.route('https://fonts.*/**', (r) => r.abort());
  p.on('console', (m) => { if (/cross-origin|silence|CORS|AudioContext/i.test(m.text())) console.log('  console:', m.text()); });
  await p.goto(base + '/index.html');
  await p.addStyleTag({ content: FONT_FIX });
  await p.waitForTimeout(1500);
  const label = `${ENGINE}${DEVICE ? ' ' + DEVICE : ''}`;
  let n = 0; const ok = (m) => { n++; console.log(`✓ ${label}: ${m}`); };
  if (DEVICE) await p.tap('#unlimitedBtn'); else await p.click('#unlimitedBtn');
  await p.waitForFunction(() => !document.getElementById('guessInput').disabled, null, { timeout: 30000 });
  await p.waitForTimeout(6000);
  let s = await beat(p);
  console.log('  audio:', JSON.stringify(await p.evaluate(() => {
    const a = Mixer.musicAnalyser && Mixer.musicAnalyser(); const el = document.getElementById('music');
    let peak = null; if (a) { const w = new Float32Array(a.fftSize); a.getFloatTimeDomainData(w); peak = Math.max(...w.map(Math.abs)); }
    return { ctx: Mixer.context() && Mixer.context().state, routed: Mixer.musicRouted(), paused: el.paused, time: +el.currentTime.toFixed(2), src: el.src.slice(0, 40), peak };
  })));
  console.log(`  ${label}:`, JSON.stringify(s), 'baseLatency', await p.evaluate(() => Mixer.context() && Mixer.context().baseLatency), 'outputLatency', await p.evaluate(() => Mixer.context() && Mixer.context().outputLatency));
  assert.equal(s.source, 'music', 'listening through the analyser');
  assert.ok(s.hits > 10, `hears the kicks (${s.hits})`);
  assert.ok(s.locked && Math.abs(s.bpm - 128) < 3, `locked near 128: ${JSON.stringify(s)}`);
  assert.ok(s.vibing && s.presence > 0.9);
  ok(`listening, ${s.hits} kicks heard, locked at ${s.bpm} BPM, panel glowing`);
  const beats = []; for (let i = 0; i < 14; i++) { beats.push(+(await beat(p)).beatVar || 0); await p.waitForTimeout(35); }
  assert.ok(Math.max(...beats) > 0.4 && Math.min(...beats) < 0.3, `--beat ${beats}`);
  ok('the guess box glow rises and falls with the beat');
  const h1 = await sceneHash(p); await p.waitForTimeout(120); const h2 = await sceneHash(p);
  assert.notEqual(h1, h2); ok('the building moves');
  await p.evaluate(() => Mixer.setMusicVolume(0));
  const bar0 = (await beat(p)).bar; await p.waitForTimeout(1500); s = await beat(p);
  assert.ok(s.locked && s.bar > bar0 + 1, `volume 0: ${JSON.stringify(s)}`);
  ok('music volume 0: still moving');
  await p.evaluate(() => Mixer.setMusicVolume(0.5));
  if (DEVICE) await p.tap('#closeDoorsBtn'); else await p.click('#closeDoorsBtn');
  await p.waitForTimeout(1700);
  s = await beat(p);
  assert.ok(s.presence === 0 && !s.vibing, JSON.stringify(s));
  ok('Close Doors: settles to rest, panel back to normal');
  await p.screenshot({ path: `out/music-${ENGINE}${DEVICE ? '-' + DEVICE.replace(/\s/g, '') : ''}.png` });
  assert.deepEqual(errors, []);
  console.log(`${label}: ${n} checks, no page errors`);
  await browser.close();
  server.close();
})().catch((e) => { console.log(`FAIL ${ENGINE} ${DEVICE}: ${e.message}`); process.exit(1); });
