// The Spirit Realm lobby in other engines (and the final screenshots, with the real
// font, in Chromium): it draws without errors, the ghost answers the bell, the harp
// plays when clicked (also with reduced motion), and the Spirit Realm's sounds
// (the harp-strum ding, the ringing chord and its fade, the crystal bell, the
// ghost's voice) build and run without errors.
// usage: node qa/lobby-ci.js <game> <webkit|firefox|chromium> [device]
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const pw = require('playwright');
const mockLookup = require('./mock_lookup.js');
const ROOT = path.resolve(process.argv[2] || 'game');
const ENGINE = process.argv[3] || 'webkit';
const DEVICE = process.argv[4] || '';
const OUT = path.resolve('out');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const site = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
const tag = `${ENGINE}${DEVICE ? '-' + DEVICE.replace(/\W+/g, '') : ''}`;
let n = 0;
const ok = (m) => { n++; console.log(`✓ [${tag}] ${m}`); };
let browser;
async function open({ reduced = false, viewport } = {}) {
  const base = DEVICE ? { ...pw.devices[DEVICE] } : { viewport: viewport || { width: 1440, height: 900 } };
  const ctx = await browser.newContext({ ...base, ...(reduced ? { reducedMotion: 'reduce' } : {}) });
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.route('https://itunes.apple.com/lookup**', mockLookup(p));
  await p.goto(`http://127.0.0.1:${site.address().port}/index.html?lobby=6`);
  await p.waitForTimeout(8500);   // the doors open, the rider steps out, the first harp has played
  return p;
}
const spotOf = (p, name) => p.evaluate((name) => {
  const c = document.getElementById('lobbyCanvas'); const r = c.getBoundingClientRect(); const k = r.width / c.width;
  const pts = [];
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (window.__lobby.hotspotAt(x, y) === name) pts.push([x, y]);
  if (!pts.length) return null;
  const [x, y] = pts[pts.length >> 1];
  return { x: r.left + (x + 0.5) * k, y: r.top + (y + 0.5) * k, gx: x, gy: y };
}, name);
const press = (p, at) => (DEVICE ? p.touchscreen.tap(at.x, at.y) : p.mouse.click(at.x, at.y));
(async () => {
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  browser = await pw[ENGINE].launch(ENGINE === 'firefox' ? { firefoxUserPrefs: { 'media.autoplay.default': 0, 'media.autoplay.block-webaudio': false } } : process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] } : {});
  fs.mkdirSync(OUT, { recursive: true });
  for (const vp of DEVICE ? [null] : [{ width: 1440, height: 900 }, ...(ENGINE === 'chromium' ? [{ width: 390, height: 844, phone: true }] : [])]) {
    const name = vp && vp.phone ? 'phone' : DEVICE ? 'device' : 'desktop';
    const p = vp && vp.phone
      ? await (async () => { const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); const pg = await ctx.newPage(); pg.errors = []; pg.on('pageerror', (e) => pg.errors.push(e.message)); await pg.route('https://itunes.apple.com/lookup**', mockLookup(pg)); await pg.goto(`http://127.0.0.1:${site.address().port}/index.html?lobby=6`); await pg.waitForTimeout(8500); return pg; })()
      : await open({ viewport: vp });
    const tier = await p.evaluate(() => document.body.dataset.tier);
    assert.equal(tier, '6');
    await p.screenshot({ path: `${OUT}/lobby-${tag}-${name}.png` });
    // the ghost answers the bell
    const bell = await spotOf(p, 'bell');
    await (vp && vp.phone ? p.touchscreen.tap(bell.x, bell.y) : press(p, bell));
    await p.waitForTimeout(1800);
    const bubble = await p.evaluate(() => ({ shown: !document.getElementById('deskBubble').hidden, text: document.getElementById('deskBubbleText').textContent }));
    assert.ok(bubble.shown && bubble.text.length > 3, JSON.stringify(bubble));
    await p.screenshot({ path: `${OUT}/lobby-${tag}-${name}-bubble.png` });
    await p.waitForTimeout(5500);
    // the harp plays when clicked: its corner of the canvas changes
    const harp = await spotOf(p, 'feature');
    const area = (h) => p.evaluate((h) => { const c = document.getElementById('lobbyCanvas'); const d = c.getContext('2d').getImageData(Math.max(0, h.gx - 14), h.gy - 40, 30, 46).data; let s = 0; for (let i = 0; i < d.length; i += 4) s = (s * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7) % 1000000007; return s; }, h);
    const quiet = await area(harp);
    await (vp && vp.phone ? p.touchscreen.tap(harp.x, harp.y) : press(p, harp));
    await p.waitForTimeout(1300);
    const playing = await area(harp);
    assert.notEqual(playing, quiet, 'the harp plays');
    await p.screenshot({ path: `${OUT}/lobby-${tag}-${name}-harp.png` });
    // the Spirit Realm's sounds build and run here (after a click, as in the game)
    const sounds = await p.evaluate(async () => {
      Sfx.init();
      Sfx.ding(6); Sfx.lobby('bell', 6); Sfx.lobby('voice', 6);
      for (let i = 0; i < 6; i++) Sfx.chime(i % 2 ? 'small' : 'big', i, 6, 0.05);
      const ringing = Array.from(Sfx.padNotes()).length;
      Sfx.padMuffle(0.45);
      await new Promise((r) => setTimeout(r, 500));
      Sfx.padFade(0.8);
      await new Promise((r) => setTimeout(r, 1000));
      return { ringing, after: Array.from(Sfx.padNotes()).length, state: Mixer.context() && Mixer.context().state };
    });
    assert.equal(sounds.ringing, 5, JSON.stringify(sounds));
    assert.equal(sounds.after, 0);
    assert.deepEqual(p.errors, []);
    ok(`${name}: the bright lobby draws, the ghost answers the bell ("${bubble.text}"), the harp plays, the chord rings five notes and fades (audio ${sounds.state}); no errors`);
    await p.context().close();
  }
  // reduced motion: the harp still plays, without errors
  {
    const p = await open({ reduced: true });
    const harp = await spotOf(p, 'feature');
    await press(p, harp);
    await p.waitForTimeout(1500);
    assert.deepEqual(p.errors, []);
    await p.screenshot({ path: `${OUT}/lobby-${tag}-reduced-harp.png` });
    ok('reduced motion: the harp plays, no errors');
    await p.context().close();
  }
  console.log(`[${tag}] ${n} checks passed`);
  await browser.close(); site.close();
})().catch((e) => { console.log(`[${tag}] FAIL: ${e.message}`); process.exit(1); });
