// Right answers as events, in other engines (WebKit as on iPhones, Firefox).
// usage: node qa/answers-ci.js <game> <webkit|firefox|chromium> [device]
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const pw = require('playwright');
const mockLookup = require('./mock_lookup.js');
const { PNG, FONT_FIX } = require('./lib.js');
const KB = require('./kbsim.js');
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
  const ev = window.__ev = [];
  for (const name of ['chime', 'lightOff', 'ding']) {
    const orig = Sfx[name];
    Sfx[name] = (...args) => { ev.push({ k: name, args, next: Beat.nextBeatTime(), ctx: Mixer.unlock().currentTime }); return orig.apply(Sfx, args); };
  }
  const fly = window.__fly = [];
  const sample = () => {
    for (const el of document.querySelectorAll('.fly-pts')) { const r = el.getBoundingClientRect(); fly.push({ text: el.textContent, x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height }); }
    requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);
};
const buttons = (p) => p.evaluate(() => [...document.querySelectorAll('#floorButtons .fbtn')].map((b) => ({ floor: b.textContent, lit: b.classList.contains('lit'), hidden: b.hidden })));
const events = (p, k) => p.evaluate((k) => window.__ev.filter((e) => e.k === k), k);
const say = async (p, g, wait = 0) => { await p.fill('#guessInput', g); await p.press('#guessInput', 'Enter'); if (wait) await p.waitForTimeout(wait); return p.textContent('#feedback'); };
const centre = (p, id) => p.evaluate((id) => { const r = document.getElementById(id).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, id);

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await pw[ENGINE].launch(ENGINE === 'firefox' ? { firefoxUserPrefs: { 'media.autoplay.default': 0, 'media.autoplay.block-webaudio': false } } : process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ['--autoplay-policy=no-user-gesture-required'] } : {});
  for (const motion of ['no-preference', 'reduce']) {
    const ctx = await browser.newContext({ ...(DEVICE ? { ...pw.devices[DEVICE], deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 800 } }), reducedMotion: motion });
    if (DEVICE) await ctx.addInitScript(KB);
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
    await p.evaluate(() => {
      const orig = Daily.ridePool;
      Daily.ridePool = (S) => [S.find((x) => x.id === 'so-what'), ...orig(S).filter((x) => x.id !== 'so-what')];
      window.__random = Math.random; Math.random = () => 0.99999;
    });
    if (DEVICE) await p.tap('#unlimitedBtn'); else await p.click('#unlimitedBtn');
    await p.waitForFunction(() => !document.getElementById('guessInput').disabled, null, { timeout: 30000 });
    await p.evaluate(() => { Math.random = window.__random; });
    if (DEVICE) { await p.tap('#guessInput'); await p.waitForTimeout(600); }
    await p.waitForTimeout(4500);
    const locked = await p.evaluate(() => Beat.state.locked);
    const s = await p.evaluate(() => SONGS.find((x) => x.id === 'so-what'));
    for (const g of [s.country[0], s.title, String(s.year), 'zzqx blorp', 'Max Martin and Shellback', s.title]) await say(p, g, 700);
    await p.waitForTimeout(1500);
    const chimes = await events(p, 'chime');
    assert.deepEqual(chimes.map((c) => c.args[0]), ['small', 'medium', 'big', 'big', 'big'], JSON.stringify(chimes.map((c) => c.args)));
    assert.deepEqual(chimes.map((c) => c.args[1]), [0, 1, 2, 3, 4]);
    // the second fact of "Max Martin and Shellback" follows the first by 0.12 s
    const waits = chimes.map((c, i) => c.args[3] - (i === 4 ? 0.12 : 0));
    chimes.forEach((c, i) => { assert.ok(waits[i] <= 0.25 + 1e-9, `wait ${waits[i]}`); if (waits[i] > 1e-9) assert.ok(Math.abs(c.ctx + waits[i] - c.next) < 0.003, `on the beat ${c.ctx + waits[i]} ${c.next}`); });
    ok(`${motion}: beat ${locked ? 'locked' : 'NOT locked'}; 5 chimes (small, medium, big ×3), steps 0–4, waits ${waits.map((w) => w.toFixed(2)).join(' ')} s (on the beat when > 0; Shellback 0.12 s after Max Martin); the miss and the repeat silent`);
    const btn = await buttons(p);
    assert.equal(btn.length, 5); assert.ok(btn.every((b) => b.lit));
    ok(`${motion}: 5 lit buttons ${btn.map((b) => b.floor).join(' ')}${btn.some((b) => b.hidden) ? ` (${btn.filter((b) => !b.hidden).length} shown, the rest in "+N more")` : ''}`);
    const fly = await p.evaluate(() => window.__fly);
    const kb = await p.evaluate(() => document.body.classList.contains('kb'));
    const target = await centre(p, kb ? 'banked' : 'indicator');
    const eights = fly.filter((f) => f.text === '+8');
    const travel = Math.hypot(eights[0].x - eights[eights.length - 1].x, eights[0].y - eights[eights.length - 1].y);
    if (motion === 'reduce') {
      assert.ok(travel < 2, `stays put (${travel})`);
      ok('reduced motion: the "+N" fades in place at the car');
    } else {
      const end = eights[eights.length - 1];
      assert.ok(Math.hypot(end.x - target.x, end.y - target.y) < 40, `lands on the ${kb ? 'banked counter' : 'floor display'} ${JSON.stringify(end)} ${JSON.stringify(target)}`);
      ok(`the "+8" flew ${Math.round(travel)} px to the ${kb ? 'banked counter (keyboard up)' : 'header floor display'}`);
    }
    if (motion === 'no-preference') {
      fs.mkdirSync(OUT, { recursive: true });
      await p.screenshot({ path: `${OUT}/answers-${tag}.png` });
      if (DEVICE) await p.evaluate(() => document.activeElement.blur());
      if (DEVICE) await p.tap('#closeDoorsBtn'); else await p.click('#closeDoorsBtn');
      await p.waitForFunction(() => window.__ev.some((e) => e.k === 'ding'), null, { timeout: 30000 });
      await p.waitForTimeout(400);
      const after = await buttons(p);
      const offs = await events(p, 'lightOff');
      assert.ok(after.every((b) => !b.lit), JSON.stringify(after));
      assert.equal(offs.length, 4);
      ok('the climb: all 5 buttons went dark, 4 soft chimes and the arrival ding');
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  }
  console.log(`[${tag}] ${n} checks passed`);
  await browser.close(); server.close();
})().catch((e) => { console.error(`[${tag}] FAIL:`, e.message); process.exit(1); });
