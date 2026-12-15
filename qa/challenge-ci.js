// Share text, share picture and Challenge a friend, in each engine:
//   the picture drawn and read back (600 × 600, the pixel font's letters), in a low zone and the Spirit Realm;
//   a real Unlimited ride: Share (phone profiles: the share sheet with the picture, or the text alone without
//   file sharing; desktop: copied, plus Save image), Challenge a friend → link;
//   a fresh browser opens the link: the lobby line, Take the challenge, the same songs in order, no Swap,
//   the VS screen with FRIEND, the verdict, a return challenge;
//   a broken link and an edited one: just the lobby, no error.
// usage: node qa/challenge-ci.js <game> <webkit|firefox|chromium> [device]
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
const PHONE = Boolean(DEVICE);
// The share sheet and the clipboard, stood in: they record what they were given
const STUBS = `
  window.__shares = []; window.__copied = []; window.__shareFiles = [];
  ${PHONE ? `navigator.share = async (d) => { window.__shareFiles = d.files || []; window.__shares.push({ text: d.text, url: d.url, files: (d.files || []).map((f) => ({ name: f.name, type: f.type, size: f.size })) }); };
  navigator.canShare = (d) => !(d && d.files && window.__canFiles === false);` : ''}
  try { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copied.push(t); }, readText: async () => '' }, configurable: true }); } catch (e) {}
`;
let browser; let base;
async function open(url = '') {
  const ctxOpts = DEVICE ? { ...pw.devices[DEVICE] } : { viewport: { width: 1280, height: 800 } };
  const ctx = await browser.newContext({ ...ctxOpts, acceptDownloads: true });
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.route('https://itunes.apple.com/lookup**', async (route) => {
    const u = new URL(route.request().url());
    const ids = (u.searchParams.get('id') || '').split(',').map(Number);
    const cb = u.searchParams.get('callback');
    const songs = await p.evaluate(() => SONGS.map((s) => ({ id: s.id, itunesId: s.itunesId, a: s.artists[0].name, t: s.title })));
    const results = songs.filter((s) => ids.includes(s.itunesId)).map((s) => ({ wrapperType: 'track', trackId: s.itunesId, trackName: s.t, artistName: s.a, collectionName: s.t, previewUrl: `https://audio.test/${s.id}.wav`, artworkUrl100: `https://art.test/${s.id}/100x100bb.png`, trackViewUrl: `https://music.apple.com/us/album/${s.id}/1440000000?i=${s.itunesId}&uo=4` }));
    await route.fulfill({ contentType: 'text/javascript', body: `${cb}(${JSON.stringify({ resultCount: results.length, results })});` });
  });
  await p.route('https://audio.test/**', (r) => r.fulfill({ contentType: 'audio/wav', body: WAV, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await p.route('https://art.test/**', (r) => r.abort());
  await p.addInitScript(STUBS);
  await p.goto(base + url);
  await p.waitForTimeout(1800);
  return p;
}
const SONG_IDS = ['blinding-lights', 'bad-guy', 'levitating', 'shake-it-off', 'rolling-in-the-deep'];
async function pin(p) {
  await p.evaluate((ids) => {
    const pick = (S) => [...ids.map((id) => S.find((x) => x.id === id)), ...S.filter((x) => !ids.includes(x.id))];
    const orig = Daily.ridePool;
    Daily.ridePool = (S) => pick(orig(S));
    window.__random = Math.random; Math.random = () => 0.99999;
  }, SONG_IDS);
}
async function ride(p, startSel, guesses) {
  await p.click(startSel);
  const played = [];
  for (let i = 0; i < guesses.length; i++) {
    await p.waitForFunction(() => !document.getElementById('guessInput').disabled, null, { timeout: 40000 });
    await p.evaluate(() => { if (window.__random) Math.random = window.__random; });
    const info = await p.evaluate(() => ({ id: decodeURIComponent((/audio\.test\/([^.]+)\.wav/.exec(document.getElementById('music').src) || [])[1] || ''), swapHidden: document.getElementById('swapBtn').hidden }));
    played.push(info);
    const words = await p.evaluate(({ id, n }) => { const s = SONGS.find((x) => x.id === id); return [s.artists[0].name, s.title, s.album].slice(0, n); }, { id: info.id, n: guesses[i] });
    for (const w of words) {
      await p.fill('#guessInput', w);
      await p.press('#guessInput', 'Enter');
      await p.waitForTimeout(150);
    }
    if (!(await p.evaluate(() => document.getElementById('closeDoorsBtn').disabled))) await p.click('#closeDoorsBtn');
    await p.waitForSelector('#screen-summary:not([hidden])', { timeout: 40000 });
    await p.waitForTimeout(300);
    await p.click('#nextBtn');
  }
  return played;
}
async function untilFinal(p) {
  for (let k = 0; k < 60; k++) {
    if (await p.isVisible('#screen-final')) return;
    if (await p.isVisible('#screen-compare') && /See your results/.test(await p.textContent('#compareNext'))) await p.click('#compareNext');
    await p.waitForTimeout(500);
  }
  throw new Error('no final screen');
}
async function savePicture(p, name) {
  const b64 = await p.evaluate(() => new Promise((resolve) => {
    const f = window.__shareFiles[0];
    if (!f) { resolve(null); return; }
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.readAsDataURL(f);
  }));
  if (b64) fs.writeFileSync(path.join(OUT, name), Buffer.from(b64, 'base64'));
  return Boolean(b64);
}

(async () => {
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${site.address().port}/`;
  browser = await pw[ENGINE].launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  fs.mkdirSync(OUT, { recursive: true });
  const fails = [];
  const step = async (name, fn) => { try { await fn(); ok(name); } catch (e) { fails.push(name); console.log(`✗ [${tag}] ${name}: ${e.message.split('\n')[0]}`); } };
  let link = null;

  await step('the share picture: 600 × 600, readable, the logo in the pixel font, a low zone and the Spirit Realm', async () => {
    const p = await open();
    for (const [name, r] of [['low', { mode: 'daily', day: 19, floor: 18, rounds: [4, 0, 10, 0, 4] }], ['spirit', { mode: 'unlimited', floor: 187, rounds: [41, 33, 55, 38, 20] }]]) {
      const out = await p.evaluate((r) => {
        const res = { ...r, rounds: r.rounds.map((f) => ({ floors: f })) };
        const c = ShareCard.draw(res, { rider: 'female' });
        return { url: c.toDataURL('image/png'), w: c.width, h: c.height, font: document.fonts.check("8px 'Press Start 2P'") };
      }, r);
      assert.equal(out.w, 600); assert.equal(out.h, 600); assert.ok(out.font, 'the pixel font is loaded');
      fs.writeFileSync(path.join(OUT, `card-${tag}-${name}.png`), Buffer.from(out.url.split(',')[1], 'base64'));
    }
    assert.equal(p.errors.length, 0, p.errors.join('; '));
    await p.context().close();
  });

  await step('an Unlimited ride: Share (two lines, the picture on phones), Save image (desktop), Challenge a friend', async () => {
    const p = await open();
    await pin(p);
    await ride(p, '#unlimitedBtn', [2, 1, 2, 0, 1]);
    await untilFinal(p);
    await p.waitForTimeout(1500);
    await p.click('#shareBtn');
    await p.waitForTimeout(400);
    const got = await p.evaluate(() => ({ shares: window.__shares, copied: window.__copied }));
    const sent = PHONE ? got.shares[0] : { text: got.copied[0] };
    assert.ok(sent && /^UPBEAT Unlimited 🛗 Floor \d+ · [A-Za-z -]+\n(⬆\d+ ?){5}$/.test(sent.text), JSON.stringify(got));
    if (PHONE) {
      assert.equal(sent.files.length, 1); assert.equal(sent.files[0].type, 'image/png');
      assert.ok(await savePicture(p, `shared-${tag}.png`));
      await p.evaluate(() => { window.__canFiles = false; });
      await p.click('#shareBtn');
      await p.waitForTimeout(400);
      const again = await p.evaluate(() => window.__shares[1]);
      assert.equal(again.files.length, 0, 'no file sharing: the text alone'); assert.equal(again.text, sent.text);
      assert.equal(await p.isVisible('#saveImgBtn'), false);
    } else {
      const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#saveImgBtn')]);
      const file = path.join(OUT, `saved-${tag}.png`);
      await dl.saveAs(file);
      const buf = fs.readFileSync(file);
      assert.equal(buf.readUInt32BE(16), 600); assert.equal(buf.readUInt32BE(20), 600);
      assert.match(dl.suggestedFilename(), /^upbeat-unlimited-floor-\d+\.png$/);
    }
    await p.click('#challengeFriendBtn');
    await p.waitForTimeout(400);
    const c = await p.evaluate(() => ({ shares: window.__shares, copied: window.__copied }));
    if (PHONE) { const s = c.shares[c.shares.length - 1]; assert.match(s.text, /^Can you beat floor \d+ on Upbeat\?$/); link = s.url; } else { const t = c.copied[c.copied.length - 1]; assert.match(t, /^Can you beat floor \d+ on Upbeat\?\nhttp/); link = t.split('\n')[1]; }
    assert.match(link, /\?c=[A-Za-z0-9_-]{40}$/);
    await p.screenshot({ path: path.join(OUT, `final-${tag}.png`) });
    assert.equal(p.errors.length, 0, p.errors.join('; '));
    await p.context().close();
  });

  await step('a fresh browser takes the challenge: the same songs in order, no Swap, FRIEND on the VS screen, a verdict, a return link', async () => {
    assert.ok(link, 'a link from the step before');
    const p = await open(link.replace(/^https?:\/\/[^/]+\//, ''));
    const offer = await p.evaluate(() => ({ shown: !document.getElementById('challengeOffer').hidden, line: document.getElementById('challengeLine').textContent }));
    assert.ok(offer.shown); assert.match(offer.line, /^A friend reached floor \d+\. Can you beat it\?$/);
    await p.screenshot({ path: path.join(OUT, `lobby-${tag}.png`) });
    const played = await ride(p, '#challengeBtn', [1, 2, 1, 1, 0]);
    assert.deepEqual(played.map((x) => x.id), SONG_IDS);
    assert.ok(played.every((x) => x.swapHidden), 'no Swap button');
    await p.waitForSelector('#screen-compare:not([hidden])', { timeout: 20000 });
    await p.waitForFunction(() => /See your results/.test(document.getElementById('compareNext').textContent), null, { timeout: 30000 });
    const vs = await p.evaluate(() => ({ title: document.getElementById('compareTitle').textContent, sub: document.getElementById('compareSub').textContent }));
    assert.match(vs.sub, /^Your friend: floor \d+ · You: floor \d+$/);
    await p.screenshot({ path: path.join(OUT, `vs-${tag}.png`) });
    await p.click('#compareNext');
    await p.waitForSelector('#screen-final:not([hidden])');
    await p.waitForTimeout(1200);
    const best = await p.textContent('#finalBest');
    assert.match(best, /^(You beat your friend by \d+ floors?!|\d+ floors? short of your friend|A tie with your friend!)$/);
    await p.click('#challengeFriendBtn');
    await p.waitForTimeout(400);
    const back = await p.evaluate(() => (window.__shares.length ? window.__shares[window.__shares.length - 1].url : (window.__copied[window.__copied.length - 1] || '').split('\n')[1]));
    assert.match(back, /\?c=[A-Za-z0-9_-]{40}$/);
    const ids = await p.evaluate((u) => Challenge.decode(new URL(u).searchParams.get('c'), SONGS, maxFloors).songs.map((s) => s.id), back);
    assert.deepEqual(ids, SONG_IDS);
    assert.equal(await p.evaluate(() => location.search), '', 'the address no longer offers it');
    ok(`   VS "${vs.title}" · final "${best}"`);
    assert.equal(p.errors.length, 0, p.errors.join('; '));
    await p.context().close();
  });

  await step('a broken link and an edited one: just the lobby, no error', async () => {
    const code = link ? new URL(link).searchParams.get('c') : 'x'.repeat(40);
    const edited = code.slice(0, 20) + (code[20] === 'A' ? 'B' : 'A') + code.slice(21);
    for (const q of ['?c=hello-world', `?c=${edited}`]) {
      const p = await open(q);
      const r = await p.evaluate(() => ({ offer: !document.getElementById('challengeOffer').hidden, err: document.getElementById('titleError').textContent, title: !document.getElementById('screen-title').hidden }));
      assert.deepEqual(r, { offer: false, err: '', title: true });
      assert.equal(p.errors.length, 0, p.errors.join('; '));
      await p.context().close();
    }
  });

  await browser.close(); site.close();
  console.log(fails.length ? `FAILED [${tag}]: ${fails.join(' | ')}` : `ALL OK [${tag}]`);
  process.exit(fails.length ? 1 : 0);
})();
