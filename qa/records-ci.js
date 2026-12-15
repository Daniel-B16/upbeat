// Your records, in each engine: a few weeks of Daily history with gaps and an 8-day streak (a 7-day plaque),
// the receptionist's one-time line, the panel (skyline, stats, crate, plaques), hovering / tapping a building,
// Esc, a song collected in an Unlimited ride, and localStorage blocked.
// usage: node qa/records-ci.js <game> <webkit|firefox|chromium> [device]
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
const site = http.createServer((req, res) => {
  let pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = path.join(ROOT, pathname);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
const tag = `${ENGINE}${DEVICE ? '-' + DEVICE.replace(/\W+/g, '') : ''}`;
const ok = (m) => console.log(`✓ [${tag}] ${m}`);
const WAV = fs.readFileSync(path.join(__dirname, 'wav', 'dance128.wav'));
// 18 days of Daily rides (Daily #1 to #18) with two gaps, the last yesterday; an 8-day streak
const SEED = `(() => {
  if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
  const pad = (n) => String(n).padStart(2, '0');
  const key = (ago) => { const d = new Date(); d.setDate(d.getDate() - ago); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const dayNo = (k) => { const [y, m, d] = k.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000) - Math.round(Date.UTC(2026, 10, 26) / 86400000) + 1; };
  const floors = [12, 18, 9, 31, 26, 0, 44, 38, 52, 47, 61, 33, 72, 58, 80, 66, 91, 74];
  for (let ago = 18; ago >= 1; ago--) {
    if (ago === 13 || ago === 9) continue;
    const k = key(ago);
    localStorage.setItem('upbeat.daily.' + k, JSON.stringify({ status: 'done', day: dayNo(k), floor: floors[18 - ago], rounds: [] }));
  }
  localStorage.setItem('upbeat.streak', JSON.stringify({ last: key(1), count: 8 }));
  localStorage.setItem('upbeat.lobby.seen', JSON.stringify({ tier: 4 }));
})();`;
let browser; let base;
async function open(init = '') {
  const ctxOpts = DEVICE ? { ...pw.devices[DEVICE] } : { viewport: { width: 1280, height: 800 } };
  const ctx = await browser.newContext(ctxOpts);
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.route('https://itunes.apple.com/lookup**', async (route) => {
    const u = new URL(route.request().url());
    const ids = (u.searchParams.get('id') || '').split(',').map(Number);
    const cb = u.searchParams.get('callback');
    const songs = await p.evaluate(() => SONGS.map((s) => ({ id: s.id, itunesId: s.itunesId, a: s.artists[0].name, t: s.title })));
    const results = songs.filter((s) => ids.includes(s.itunesId)).map((s) => ({ wrapperType: 'track', trackId: s.itunesId, trackName: s.t, artistName: s.a, collectionName: s.t, previewUrl: `https://audio.test/${s.id}.wav`, artworkUrl100: `https://art.test/${s.id}/100x100bb.png`, trackViewUrl: `https://music.apple.com/us/album/${s.id}/1?i=${s.itunesId}` }));
    await route.fulfill({ contentType: 'text/javascript', body: `${cb}(${JSON.stringify({ resultCount: results.length, results })});` });
  });
  await p.route('https://audio.test/**', (r) => r.fulfill({ contentType: 'audio/wav', body: WAV, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await p.route('https://art.test/**', (r) => r.abort());
  if (init) await p.addInitScript(init);
  await p.goto(base + '?season=none');
  await p.waitForTimeout(1500);
  return p;
}
const bubble = (p) => p.evaluate(() => (document.getElementById('deskBubble').hidden ? '' : [...document.querySelectorAll('#deskBubbleText .desk-line')].map((s) => s.dataset.full || s.textContent).join(' / ')));

(async () => {
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${site.address().port}/`;
  browser = await pw[ENGINE].launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  fs.mkdirSync(OUT, { recursive: true });
  const fails = [];
  const step = async (name, fn) => { try { await fn(); ok(name); } catch (e) { fails.push(name); console.log(`✗ [${tag}] ${name}: ${e.message.split('\n')[0]}`); } };

  await step('a few weeks of history: the 7-day plaque, mentioned once; the panel: skyline, stats, crate, plaques; a building picked; Esc', async () => {
    const p = await open(SEED);
    assert.deepEqual(await p.evaluate(() => Records.plaques().map((x) => x.days)), [7]);
    const said = new Set();
    for (let t = 0; t < 40; t++) { const b = await bubble(p); if (b) said.add(b); await p.waitForTimeout(250); }
    assert.ok([...said].includes('Seven days straight. / We had a plaque made.'), JSON.stringify([...said]));
    await p.screenshot({ path: path.join(OUT, `records-${tag}-lobby.png`) });
    await p.click('#recordsBtn');
    await p.waitForTimeout(400);
    const info = await p.evaluate(() => ({
      tip: document.getElementById('skylineTip').textContent, w: document.getElementById('skylineCanvas').width,
      stats: [...document.querySelectorAll('#recStats dd')].map((d) => d.textContent), count: document.getElementById('crateCount').textContent,
      plaques: [...document.querySelectorAll('#plaqueList li')].map((li) => li.className), focus: document.activeElement.id,
      render: getComputedStyle(document.getElementById('skylineCanvas')).imageRendering,
    }));
    const dayAgo = (ago) => p.evaluate((ago) => { const d = new Date(); d.setDate(d.getDate() - ago); const pad = (n) => String(n).padStart(2, '0'); return Daily.dayNumber(d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())); }, ago);
    assert.equal(info.tip, `Daily #${await dayAgo(1)} · Floor 74 · Penthouse Suites`);
    assert.equal(info.w, 18 * 6 + 4);
    assert.deepEqual(info.stats, ['Floor 91', '8 days', '8 days', '16']);
    assert.match(info.count, /^0 of \d+ songs collected$/);
    assert.deepEqual(info.plaques, ['earned', 'not-yet', 'not-yet']);
    assert.equal(info.focus, 'recordsClose');
    await p.screenshot({ path: path.join(OUT, `records-${tag}-panel.png`) });
    // tap / click the first building
    const box = await p.evaluate(() => document.getElementById('skylineCanvas').getBoundingClientRect().toJSON());
    await p.evaluate(() => { document.getElementById('skylineScroll').scrollLeft = 0; });
    const b2 = await p.evaluate(() => document.getElementById('skylineCanvas').getBoundingClientRect().toJSON());
    if (DEVICE) await p.tap('#skylineCanvas', { position: { x: 6, y: 100 } }); else await p.click('#skylineCanvas', { position: { x: 6, y: 100 } });
    assert.equal(await p.textContent('#skylineTip'), `Daily #${await dayAgo(18)} · Floor 12 · Walk-up Offices`, JSON.stringify([box, b2]));
    await p.keyboard.press('Escape');
    await p.waitForTimeout(200);
    assert.equal(await p.isVisible('#recordsModal'), false);
    await p.reload(); await p.waitForTimeout(1500);
    let again = '';
    for (let t = 0; t < 24; t++) { again += await bubble(p); await p.waitForTimeout(250); }
    assert.ok(!/plaque/.test(again), 'mentioned only once');
    assert.equal(p.errors.length, 0, p.errors.join('; '));
    await p.context().close();
  });

  await step('an Unlimited ride: a song with its artist and title found goes in the crate (one with only the artist doesn\'t)', async () => {
    const p = await open();
    await p.evaluate(() => { CONFIG.rounds = 2; });
    await p.click('#unlimitedBtn');
    const ids = [];
    for (let i = 0; i < 2; i++) {
      await p.waitForFunction(() => !document.getElementById('guessInput').disabled, null, { timeout: 40000 });
      const id = await p.evaluate(() => decodeURIComponent((/audio\.test\/([^.]+)\.wav/.exec(document.getElementById('music').src) || [])[1]));
      ids.push(id);
      const words = await p.evaluate(({ id, n }) => { const s = SONGS.find((x) => x.id === id); return [s.artists[0].name, s.title].slice(0, n); }, { id, n: i === 0 ? 2 : 1 });
      for (const w of words) { await p.fill('#guessInput', w); await p.press('#guessInput', 'Enter'); await p.waitForTimeout(150); }
      if (!(await p.evaluate(() => document.getElementById('closeDoorsBtn').disabled))) await p.click('#closeDoorsBtn');
      await p.waitForSelector('#screen-summary:not([hidden])', { timeout: 40000 });
      await p.waitForTimeout(300);
      await p.click('#nextBtn');
    }
    await p.waitForSelector('#screen-final:not([hidden])', { timeout: 20000 });
    assert.deepEqual(await p.evaluate(() => Records.crate().map((e) => e.id)), [ids[0]]);
    await p.click('#homeBtn'); await p.waitForTimeout(600);
    await p.click('#recordsBtn'); await p.waitForTimeout(300);
    assert.match(await p.textContent('#crateCount'), /^1 of \d+ songs collected$/);
    assert.equal(p.errors.length, 0, p.errors.join('; '));
    await p.context().close();
  });

  await step('localStorage blocked: the panel shows a short note; the game still plays', async () => {
    const p = await open("Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });");
    await p.click('#recordsBtn'); await p.waitForTimeout(300);
    assert.equal(await p.isVisible('#recordsBlocked'), true);
    assert.equal(await p.isVisible('#recSkyline'), false);
    assert.equal(p.errors.length, 0, p.errors.join('; '));
    await p.context().close();
  });

  await browser.close(); site.close();
  console.log(fails.length ? `FAILED [${tag}]: ${fails.join(' | ')}` : `ALL OK [${tag}]`);
  process.exit(fails.length ? 1 : 0);
})();
