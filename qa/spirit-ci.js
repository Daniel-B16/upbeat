// The Spirit Realm in other engines: covers from a real second origin (with CORS,
// without, and missing), songs on floors 160 and 200, a climb across 150 (one flash,
// one full sting), the fast replay (the quick versions) and reduced motion (no flash).
// usage: node qa/spirit-ci.js <game> <webkit|firefox|chromium> [device]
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
const site = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
// covers from another origin (another port): /cors/ with CORS, /plain/ without, /missing/ not there
const art = http.createServer((req, res) => {
  if (req.url.startsWith('/missing')) { res.writeHead(404); res.end(); return; }
  const headers = { 'Content-Type': 'image/png' };
  if (req.url.startsWith('/cors')) headers['Access-Control-Allow-Origin'] = '*';
  res.writeHead(200, headers); res.end(PNG);
});
const tag = `${ENGINE}${DEVICE ? '-' + DEVICE.replace(/\W+/g, '') : ''}`;
let n = 0;
const ok = (m) => { n++; console.log(`✓ [${tag}] ${m}`); };
const WATCH = `(() => {
  window.__stings = [];
  document.addEventListener('DOMContentLoaded', () => {
    const s = Sfx.sting; Sfx.sting = function (tier, o) { __stings.push({ tier, quick: Boolean(o && o.quick) }); return s.apply(this, arguments); };
  });
  // the scene's average brightness and the arrival's state, every frame for ms
  window.__watch = (ms) => new Promise((done) => {
    const out = []; const t0 = performance.now();
    const probe = document.createElement('canvas'); probe.width = 16; probe.height = 10;
    const pc = probe.getContext('2d');
    const tick = () => {
      const st = window.__el.spiritState();
      pc.drawImage(document.getElementById('scene'), 0, 0, 16, 10);
      const d = pc.getImageData(0, 0, 16, 10).data; let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
      out.push({ t: Math.round(performance.now() - t0), light: Math.round(sum / 480), done: st.done, since: +(st.time - st.at).toFixed(3) });
      if (performance.now() - t0 < ms) requestAnimationFrame(tick); else done(out);
    };
    requestAnimationFrame(tick);
  });
})();`;
let browser;
async function open({ floor = 0, reduced = false } = {}) {
  const ctx = await browser.newContext({ ...(DEVICE ? { ...pw.devices[DEVICE], deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 800 } }), ...(reduced ? { reducedMotion: 'reduce' } : {}) });
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.addInitScript(WATCH + `window.__startFloor = ${floor};`);
  await p.route('https://itunes.apple.com/lookup**', mockLookup(p));
  await p.route('https://audio.test/**', (r) => r.fulfill({ contentType: 'audio/wav', body: SONG, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await p.route('https://art.test/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await p.route('https://fonts.*/**', (r) => r.abort());
  await p.goto(`http://127.0.0.1:${site.address().port}/index.html`);
  await p.addStyleTag({ content: FONT_FIX });
  await p.waitForTimeout(1500);
  await p.evaluate(() => { const o = Daily.ridePool; Daily.ridePool = (S) => [S.find((x) => x.id === 'so-what'), ...o(S).filter((x) => x.id !== 'so-what')]; window.__r = Math.random; Math.random = () => 0.99999; });
  return p;
}
const press = (p, sel) => (DEVICE ? p.tap(sel) : p.click(sel));
async function startRide(p) {
  await press(p, '#unlimitedBtn');
  await p.waitForFunction(() => !document.getElementById('guessInput').disabled, null, { timeout: 40000 });
  await p.evaluate(() => { Math.random = window.__r; });
}
const say = async (p, g) => { await p.fill('#guessInput', g); await p.press('#guessInput', 'Enter'); await p.waitForTimeout(400); };
const readable = (p) => p.evaluate(() => { try { document.getElementById('scene').getContext('2d').getImageData(0, 0, 4, 4); return true; } catch (e) { return false; } });
const shot = async (p, name) => {
  const box = await p.evaluate(() => { const r = document.getElementById('sceneBox').getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; });
  await p.screenshot({ path: `${OUT}/spirit-${tag}-${name}.png`, clip: box });
};
(async () => {
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  await new Promise((r) => art.listen(0, '127.0.0.1', r));
  browser = await pw[ENGINE].launch(ENGINE === 'firefox' ? { firefoxUserPrefs: { 'media.autoplay.default': 0, 'media.autoplay.block-webaudio': false } } : process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] } : {});
  fs.mkdirSync(OUT, { recursive: true });
  // 1. songs on 160 and 200, with covers from another origin: with CORS it floats in the sky,
  // without CORS or missing it's left out, and the canvas can always be read back
  for (const floor of [160, 200]) {
    const p = await open({ floor });
    await startRide(p);
    const A = `http://127.0.0.1:${art.address().port}`;
    for (const u of [`${A}/cors/300x300bb.png`, `${A}/plain/300x300bb.png`, `${A}/missing/300x300bb.png`]) await p.evaluate((x) => window.__el.addCover(x), u);
    await p.waitForTimeout(2500);
    const covers = await p.evaluate(() => window.__el.spiritState().covers);
    assert.deepEqual(covers, [true, false, false], `covers ${JSON.stringify(covers)}`);
    assert.ok(await readable(p), 'the canvas stays readable');
    await shot(p, `song-${floor}`);
    assert.deepEqual(p.errors, []);
    ok(`a song on floor ${floor}: covers [CORS ✓, no CORS left out, missing left out], the canvas readable, no errors`);
    await p.context().close();
  }
  // 2. a climb from 140 across 150: dark before, one soft flash, light after; one full sting
  {
    const p = await open({ floor: 140 });
    await startRide(p);
    await p.waitForTimeout(1500);
    await say(p, 'Max Martin'); await say(p, 'Pink');
    const watch = p.evaluate(() => __watch(6000));
    await press(p, '#closeDoorsBtn');
    const frames = await watch;
    const st = await p.evaluate(() => ({ s: __el.spiritState(), stings: __stings }));
    assert.ok(st.s.done, 'crossed 150');
    const six = st.stings.filter((x) => x.tier === 6);
    assert.equal(six.length, 1, JSON.stringify(st.stings)); assert.equal(six[0].quick, false);
    const before = frames.filter((f) => !f.done), after = frames.filter((f) => f.done);
    const dark = Math.min(...before.slice(0, 5).map((f) => f.light));
    const flash = Math.max(...after.filter((f) => f.since < 0.3).map((f) => f.light));
    const settled = after.filter((f) => f.since > 1.2).map((f) => f.light);
    // the brightness rises once and settles: never back down to dark and up again (no strobe)
    let dips = 0; for (let i = 2; i < after.length; i++) if (after[i].light > after[i - 1].light + 40 && after[i - 1].light < after[i - 2].light - 40) dips++;
    assert.ok(before.length > 2 && after.length > 5, `${before.length} frames before, ${after.length} after`);
    assert.ok(settled.length && Math.min(...settled) > dark + 150, `light after (${settled[0]}) vs dark before (${dark})`);
    assert.equal(dips, 0, 'one swell, no flicker');
    await shot(p, 'after-climb');
    assert.deepEqual(p.errors, []);
    ok(`a climb across 150: ${before.length} frames on the approach (brightness ${dark}), the flash (${flash}), light after (${Math.round(settled.reduce((a, b) => a + b, 0) / settled.length)}), no flicker; one full Spirit Realm sting`);
    await p.context().close();
  }
  // 3. the fast replay of a finished daily (floor 172): the quick flash and quick sting
  {
    const p = await open({ floor: 0 });
    await p.evaluate(() => { const key = Daily.dateKey(); localStorage.setItem(`upbeat.daily.${key}`, JSON.stringify({ status: 'done', day: Daily.dayNumber(key), floor: 172, rounds: [] })); });
    await p.reload(); await p.addStyleTag({ content: FONT_FIX }); await p.waitForTimeout(1500);
    const watch = p.evaluate(() => __watch(3500));
    await press(p, '#dailyBtn');
    await watch;
    const st = await p.evaluate(() => ({ s: __el.spiritState(), stings: __stings }));
    assert.ok(st.s.done && st.s.quick, JSON.stringify(st.s));
    const sting = st.stings.find((x) => x.tier === 6);
    assert.ok(sting && sting.quick, JSON.stringify(st.stings));
    assert.deepEqual(p.errors, []);
    ok('the fast replay to 172 crosses 150: the quick flash and the quick sting');
    await p.context().close();
  }
  // 4. reduced motion: no flash, a fade from dark to light
  {
    const p = await open({ floor: 140, reduced: true });
    await startRide(p);
    await p.waitForTimeout(1200);
    await say(p, 'Max Martin');
    const watch = p.evaluate(() => __watch(5000));
    await press(p, '#closeDoorsBtn');
    const frames = await watch;
    const after = frames.filter((f) => f.done);
    assert.ok(after.length > 5, 'crossed');
    let ups = 0, downs = 0; for (let i = 1; i < after.length; i++) { if (after[i].light > after[i - 1].light + 3) ups++; if (after[i].light < after[i - 1].light - 25) downs++; }
    const peak = Math.max(...after.map((f) => f.light)), end = after[after.length - 1].light;
    assert.ok(peak - end < 40, `no flash: peak ${peak}, settled ${end}`);
    assert.deepEqual(p.errors, []);
    ok(`reduced motion: no flash (peak ${peak}, settled ${end}), the light fades in over ${ups} frames`);
    await p.context().close();
  }
  console.log(`[${tag}] ${n} checks passed`);
  await browser.close(); site.close(); art.close();
})().catch((e) => { console.log(`[${tag}] FAIL: ${e.message}`); process.exit(1); });
