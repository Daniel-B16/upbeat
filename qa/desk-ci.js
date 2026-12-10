// The lobby receptionists: the bell and the speech bubble, in other engines.
// usage: node qa/desk-ci.js <game> <webkit|firefox|chromium> [device]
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
const DESKPOS = "// Where the desk bell and the receptionist are on the page, worked out the way lobby.js lays out the lobby.\nwindow.__deskpos = (tier) => {\n  const stage = document.getElementById('lobbyStage').getBoundingClientRect();\n  const width = document.documentElement.clientWidth;\n  const fit = chooseLobbyFit(stage.height, width);\n  const s = fit.scale;\n  const canvas = document.getElementById('lobbyCanvas').getBoundingClientRect();\n  const cx = Math.round((stage.left + window.scrollX + stage.width / 2) / s);\n  const floorY = Math.round((stage.top + window.scrollY + stage.height) / s);\n  const doorW = Math.round((fit.doorH * 0.7) / 2) * 2;\n  const deskX = cx + doorW / 2 + 14;\n  const page = (gx, gy) => ({ x: canvas.left + (gx + 0.5) * s, y: canvas.top + (gy + 0.5) * s });\n  return { scale: s, bell: page(deskX + 3, floorY - 15), person: page(deskX + (typeof RECEPTIONIST_AT === 'undefined' ? 16 : RECEPTIONIST_AT[tier]), floorY - 20), call: page(deskX - 7, floorY - fit.doorH / 2), desk: { x: canvas.left + deskX * s, y: canvas.top + (floorY - 32) * s, w: 34 * s, h: 32 * s } };\n};\n";
let n = 0;
const ok = (m) => { n++; console.log(`✓ [${tag}] ${m}`); };
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await pw[ENGINE].launch(ENGINE === 'firefox' ? { firefoxUserPrefs: { 'media.autoplay.default': 0, 'media.autoplay.block-webaudio': false } } : process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  for (const tier of ROOT.endsWith('live') ? [] : [0, 2, 5]) {
    const ctx = await browser.newContext(DEVICE ? { ...pw.devices[DEVICE], deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 800 } });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.route('https://itunes.apple.com/lookup**', mockLookup(p));
    await p.route('https://fonts.*/**', (r) => r.abort());
    await p.goto(base + `/index.html?lobby=${tier}`);
    await p.addStyleTag({ content: FONT_FIX });
    await p.waitForTimeout(4300);
    await p.addScriptTag({ content: DESKPOS });
    const at = await p.evaluate((t) => window.__deskpos(t), tier);
    await p.evaluate(() => { window.__ev = []; for (const k of ['pointerdown', 'touchstart', 'touchend', 'mousedown', 'click']) window.addEventListener(k, (e) => window.__ev.push(k + ':' + (e.target.id || e.target.tagName) + '@' + Math.round(e.clientX ?? (e.changedTouches && e.changedTouches[0].clientX)) + ',' + Math.round(e.clientY ?? (e.changedTouches && e.changedTouches[0].clientY))), true); });
    if (DEVICE) await p.touchscreen.tap(at.bell.x, at.bell.y); else await p.mouse.click(at.bell.x, at.bell.y);
    await p.waitForTimeout(2400);
    const rings = await p.evaluate(() => window.__ev.filter((e) => e.startsWith('click')).length);
    const b = await p.evaluate(() => {
      const el = document.getElementById('deskBubble');
      if (el.hidden) return null;
      const r = el.getBoundingClientRect();
      const hits = [...document.querySelectorAll('#dailyBtn, .menu-row .btn, #settingsBtn, #logoLink')].map((e) => e.getBoundingClientRect()).filter((q) => q.width && r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top).length;
      return { left: r.left, right: r.right, top: r.top, vw: document.documentElement.clientWidth, hits, live: document.getElementById('deskSays').textContent, text: el.textContent };
    });
    if (!b) {
      const info = await p.evaluate((a) => { const e = document.elementFromPoint(a.x, a.y); return { at: a, el: e && (e.id || e.tagName), events: window.__ev, scroll: [window.scrollX, window.scrollY], vv: window.visualViewport && [visualViewport.width, visualViewport.height, visualViewport.offsetTop, visualViewport.scale], inner: [innerWidth, innerHeight] }; }, at.bell);
      console.log(`[${tag}] debug lobby ${tier}: ${JSON.stringify(info)}`);
      fs.mkdirSync(OUT, { recursive: true });
      await p.screenshot({ path: `${OUT}/desk-${tag}-${tier}-fail.png` });
    }
    assert.ok(b, 'a bubble');
    assert.equal(b.hits, 0, 'covers a button');
    assert.ok(b.left >= 4 && b.right <= b.vw - 4 && b.top >= 0, JSON.stringify(b));
    assert.ok(b.live.length > 10, 'read out');
    fs.mkdirSync(OUT, { recursive: true });
    await p.screenshot({ path: `${OUT}/desk-${tag}-${tier}.png` });
    assert.deepEqual(errors, []);
    ok(`lobby ${tier}: (${rings} click events after the tap) the bell rings, "${b.text.slice(0, 40)}…" on screen, clear of the buttons, read out`);
    await ctx.close();
  }
  // the call button beside the elevator (the doors close when tapped), in this game
  {
    const ctx = await browser.newContext(DEVICE ? { ...pw.devices[DEVICE], deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 800 } });
    const p = await ctx.newPage();
    await p.route('https://itunes.apple.com/lookup**', mockLookup(p));
    await p.route('https://fonts.*/**', (r) => r.abort());
    await p.goto(base + '/index.html?lobby=1');
    await p.addStyleTag({ content: FONT_FIX });
    await p.waitForTimeout(4300);
    await p.evaluate(() => { window.__heard = []; const o = Sfx.lobby; Sfx.lobby = function (name) { window.__heard.push(name); return o.apply(this, arguments); }; });
    await p.addScriptTag({ content: DESKPOS });
    const at = await p.evaluate(() => window.__deskpos(1).call);
    await p.evaluate(() => { window.__ev = []; for (const k of ['pointerdown', 'touchstart', 'click']) window.addEventListener(k, (e) => window.__ev.push(k + ':' + (e.target.id || e.target.tagName)), true); });
    if (DEVICE) await p.touchscreen.tap(at.x, at.y); else await p.mouse.click(at.x, at.y);
    await p.waitForTimeout(600);
    await p.waitForTimeout(700);
    // a tap on a real button (settings) is still the button's
    const sb = await p.evaluate(() => { const r = document.getElementById('settingsBtn').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    if (DEVICE) await p.touchscreen.tap(sb.x, sb.y); else await p.mouse.click(sb.x, sb.y);
    await p.waitForTimeout(400);
    const heard = await p.evaluate(() => window.__heard.concat(['events: ' + window.__ev.join(' ')]));
    console.log(`[${tag}] ${ROOT.split('/').pop()}: tapping the call button → ${heard.join(', ') || 'nothing'}`);
    await ctx.close();
  }
  console.log(`[${tag}] ${n} checks passed`);
  await browser.close(); server.close();
})().catch((e) => { console.error(`[${tag}] FAIL:`, e.message); process.exit(1); });
