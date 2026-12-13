// The start, the recap and the end of a ride, in other engines; and the final
// screenshots, with the real font, in Chromium.
// usage: node qa/ends-ci.js <game> <webkit|firefox|chromium> [device]
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const pw = require('playwright');
const ROOT = path.resolve(process.argv[2] || 'game');
const ENGINE = process.argv[3] || 'webkit';
const DEVICE = process.argv[4] || '';
const OUT = path.resolve('out');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.wav': 'audio/wav' };
const site = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
const tag = `${ENGINE}${DEVICE ? '-' + DEVICE.replace(/\W+/g, '') : ''}`;
let n = 0;
const ok = (m) => { n++; console.log(`✓ [${tag}] ${m}`); };
const WAV = fs.readFileSync(path.join(__dirname, 'wav', 'dance128.wav'));
const COVERS = Object.fromEntries(['light', 'dark', 'colourful', 'grey', 'green'].map((k) => [k, fs.readFileSync(path.join(__dirname, 'covers', `cover-${k}.png`))]));
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
let browser;
// opts: phone, reduced, init, lookupDelay, lookupFail, cover(id) → { png | failAll }
async function open(opts = {}) {
  const base = DEVICE ? { ...pw.devices[DEVICE] } : opts.phone ? PHONE : { viewport: { width: 1280, height: 800 } };
  const ctx = await browser.newContext({ ...base, ...(opts.reduced ? { reducedMotion: 'reduce' } : {}) });
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.touch = Boolean(DEVICE || opts.phone);
  await p.route('https://itunes.apple.com/lookup**', async (route) => {
    if (opts.lookupDelay) await new Promise((r) => setTimeout(r, opts.lookupDelay));
    if (opts.lookupFail === 'status') { await route.fulfill({ status: 503, contentType: 'text/plain', body: '' }); return; }
    if (opts.lookupFail) { await route.abort(); return; }
    const url = new URL(route.request().url());
    const ids = (url.searchParams.get('id') || '').split(',').map(Number);
    const cb = url.searchParams.get('callback');
    const songs = await p.evaluate(() => SONGS.map((s) => ({ id: s.id, itunesId: s.itunesId, a: s.artists[0].name, t: s.title, al: s.album })));
    const results = songs.filter((s) => ids.includes(s.itunesId)).map((s) => ({ wrapperType: 'track', trackId: s.itunesId, trackName: s.t, artistName: s.a, collectionName: s.al,
      previewUrl: `https://audio.test/${s.id}.wav`, artworkUrl100: `https://art.test/${s.id}/100x100bb.png`, trackViewUrl: 'https://music.apple.com/x' }));
    await route.fulfill({ contentType: 'text/javascript', body: `${cb}(${JSON.stringify({ resultCount: results.length, results })});` });
  });
  await p.route('https://audio.test/**', (r) => r.fulfill({ body: WAV, contentType: 'audio/wav', headers: { 'Access-Control-Allow-Origin': '*' } }));
  await p.route('https://art.test/**', (r) => {
    const m = /art\.test\/([^/]+)\//.exec(r.request().url());
    const c = (opts.cover && opts.cover(m ? m[1] : '')) || { png: COVERS.colourful };
    if (c.failAll) return r.fulfill({ status: 404, body: '' });
    return r.fulfill({ body: c.png, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  if (opts.init) await p.addInitScript(opts.init);
  await p.goto(`http://127.0.0.1:${site.address().port}/index.html${opts.query || ''}`);
  await p.waitForTimeout(2200);
  return p;
}
const tapAt = (p, x, y) => (p.touch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y));
const shot = (p, name) => p.screenshot({ path: `${OUT}/${tag}-${name}.png` });
async function pin(p, ids, mode = 'daily') {
  await p.evaluate(({ ids, mode }) => {
    const pick = (S) => [...ids.map((id) => S.find((x) => x.id === id)), ...S.filter((x) => !ids.includes(x.id))];
    const orig = Daily.ridePool;
    Daily.ridePool = (S) => pick(orig(S));
    // (an Unlimited ride leaves out today's Daily songs: keep these out of it)
    Daily.songOrder = mode === 'daily' ? (key, pool) => pick(pool) : (key, pool) => pool.filter((x) => !ids.includes(x.id));
    window.__random = Math.random; Math.random = () => 0.99999;
  }, { ids, mode });
}
async function playing(p) {
  await p.waitForFunction(() => !document.getElementById('guessInput').disabled, null, { timeout: 60000 });
  await p.evaluate(() => { if (window.__random) Math.random = window.__random; });
}
const answers = (p, id) => p.evaluate((id) => buildSlots(SONGS.find((s) => s.id === id)).map((s) => s.answer || s.display || s.name || (s.answers && s.answers[0])).filter(Boolean), id);
async function guess(p, words) {
  for (const g of words) { await p.fill('#guessInput', String(g)); await p.press('#guessInput', 'Enter'); await p.waitForTimeout(150); if (await p.evaluate(() => document.getElementById('guessInput').disabled)) break; }
}
async function toFinal(p, mode) {
  if (mode === 'daily') {
    await p.waitForSelector('#screen-compare:not([hidden])', { timeout: 20000 });
    await p.waitForTimeout(400);
    await p.click('#compareNext');
    await p.waitForTimeout(400);
    if (await p.isVisible('#screen-compare')) await p.click('#compareNext');
  }
  await p.waitForSelector('#screen-final:not([hidden])', { timeout: 20000 });
}

// The loading arrival: a slow load; frames of the scene (Chromium: the strip)
async function loading({ delay = 2200, frames = null, fail = false } = {}) {
  // (fail: true = the connection fails; 'status' = Apple answers with an error)
  const p = await open({ lookupDelay: delay, lookupFail: fail });
  await pin(p, ['blinding-lights'], 'unlimited');
  if (fail) await p.evaluate(() => { window.__js = []; const t0 = performance.now(); const add = Node.prototype.appendChild; Node.prototype.appendChild = function (el) { if (el && el.tagName === 'SCRIPT' && /itunes/.test(el.src)) { const t = () => Math.round(performance.now() - t0); el.addEventListener('error', () => window.__js.push('error@' + t())); el.addEventListener('load', () => window.__js.push('load@' + t())); window.__js.push('ask@' + t()); } return add.call(this, el); }; });
  await p.evaluate(() => { window.__ev = []; const t0 = performance.now(); const log = (k) => window.__ev.push([k, Math.round(performance.now() - t0)]); const d = Sfx.ding; Sfx.ding = (...a) => { log('ding'); return d.apply(Sfx, a); }; const b = Sfx.blip; Sfx.blip = (f, o) => { log('blip ' + f); return b.call(Sfx, f, o); }; });
  const start = Date.now();
  await p.click('#unlimitedBtn');
  const taken = [];
  for (const at of frames || []) {
    while ((Date.now() - start) / 1000 < at) await p.waitForTimeout(10);
    const t = (Date.now() - start) / 1000;
    await p.locator('.layout').screenshot({ path: `${OUT}/${tag}-loading-${String(taken.length).padStart(2, '0')}.png` });
    taken.push({ at, t: +t.toFixed(2), floor: await p.evaluate(() => (__el.descending() ? +__el.descending().floor.toFixed(1) : 0)), num: await p.textContent('#floorNum') });
  }
  let failInfo = '';
  if (fail) {
    await p.waitForTimeout(250);
    const waiting = await p.evaluate(() => ({ d: __el.descending(), shut: __el.doorsShut(), num: document.getElementById('floorNum').textContent }));
    const t0 = Date.now();
    await p.waitForFunction(() => !document.getElementById('screen-title').hidden, null, { timeout: 40000 }).catch(async (e) => {
      throw new Error(`not back after 43 s; Apple asked/answered: ${(await p.evaluate(() => window.__js)).slice(0, 14).join(' ')}; panel: ${await p.textContent('#loadingDetail')}`);
    });
    failInfo += ` [Apple: ${(await p.evaluate(() => window.__js)).slice(0, 8).join(' ')}]`;
    failInfo = ` (at 0.25 s: floor ${waiting.d ? waiting.d.floor.toFixed(1) : '-'}, display ${waiting.num}, doors ${waiting.shut ? 'shut' : 'open'}; back at the lobby ${((Date.now() - start) / 1000).toFixed(1)} s after the click; then: car at ${await p.evaluate(() => (__el.descending() ? 'descending' : 'G'))}, display ${await p.textContent('#floorNum')})`;
    await p.waitForTimeout(300);
  } else await p.waitForTimeout(delay + 2500);
  const ev = await p.evaluate(() => window.__ev);
  if (fail) {
    assert.equal(await p.isVisible('#screen-title'), true, 'back to the lobby');
    assert.match(await p.textContent('#titleError'), /Couldn/);
  } else {
    assert.ok(ev.some((e) => e[0] === 'ding'), 'a ding on the ground floor');
    assert.ok(ev.filter((e) => e[0].startsWith('blip')).length >= 6, 'counting down');
    assert.equal(await p.evaluate(() => __el.doorsShut()), false, 'the doors open');
  }
  assert.deepEqual(p.errors, []);
  fs.writeFileSync(`${OUT}/${tag}-loading.json`, JSON.stringify({ ev, taken }, null, 1));
  ok(fail ? `a loading failure: back to the lobby with the error, no errors${failInfo}` : `the loading arrival (${delay} ms load): ${ev.map((e) => `${e[0]}@${e[1]}`).join(' ')}`);
  await p.context().close();
}

// A ride; recaps with covers; the final screen in the lobby reached.
async function ride({ mode = 'unlimited', songs = 2, covers = ['colourful', 'light', 'dark'], phone = false, reduced = false, home = null, recapShots = false, finalShot = false, start = 0 } = {}) {
  const ids = ['blinding-lights', 'umbrella', 'toxic', 'levitating', 'halo'].slice(0, songs);
  let init = `window.__startFloor = ${start};`;
  if (home !== null) init += `localStorage.setItem('upbeat.daily.2026-11-01', JSON.stringify({ status: 'done', day: 300, floor: ${home}, rounds: [] }));localStorage.setItem('upbeat.lobby.seen', JSON.stringify({ tier: ${home >= 15 ? 1 : 0} }));`;
  init += "localStorage.setItem('upbeat.gold', JSON.stringify([{id:'a',title:'Blinding Lights',artist:'The Weeknd',date:'2026-12-11',mode:'daily'},{id:'b',title:'Toxic',artist:'Britney Spears',date:'2026-12-10',mode:'unlimited'},{id:'c',title:'Halo',artist:'Beyoncé',date:'2026-12-09',mode:'daily'}]));";
  const p = await open({ phone, reduced, init, cover: (id) => { const k = covers[ids.indexOf(id)] || 'colourful'; return k === 'fail' ? { failAll: true } : { png: COVERS[k] }; } });
  await pin(p, ids, mode);
  await p.evaluate((n) => { CONFIG.rounds = n; }, songs);
  await p.click(mode === 'daily' ? '#dailyBtn' : '#unlimitedBtn');
  const recaps = [];
  for (let i = 0; i < songs; i++) {
    await playing(p);
    const id = await p.evaluate(() => document.getElementById('roundLabel').textContent);
    const want = ids[i];
    if (i !== 1) await guess(p, (await answers(p, want)).slice(0, 3));
    if (!(await p.evaluate(() => document.getElementById('guessInput').disabled))) await p.click('#closeDoorsBtn');
    await p.waitForSelector('#screen-summary:not([hidden])', { timeout: 40000 });
    const series = [];
    for (let k = 0; k < 6; k++) { series.push(await p.evaluate(() => +Mixer.levels().fade.toFixed(2))); await p.waitForTimeout(280); }
    if (ENGINE === 'firefox') console.log(`  [${tag}] recap ${i + 1} fade every 0.28 s: ${series.join(' ')}${await p.evaluate(() => (window.__recapErr ? ' ERROR ' + window.__recapErr : ''))}`);
    const r = await p.evaluate(() => { const panel = document.querySelector('.panel'); return { title: document.getElementById('sumTitle').textContent, tint: panel.classList.contains('cover-tint') ? panel.style.getPropertyValue('--cover') : null, sleeve: document.getElementById('sumSleeve').className, music: !document.getElementById('music').paused, fade: +Mixer.levels().fade.toFixed(2), err: window.__recapErr || null }; });
    recaps.push(r);
    if (recapShots) await shot(p, `recap-${covers[i]}`);
    await p.click('#nextBtn');
  }
  await toFinal(p, mode);
  // the greeting, typed out in full
  await p.waitForFunction(() => { const b = document.getElementById('deskBubble'); const spans = [...document.querySelectorAll('#deskBubbleText .desk-line')]; return !b.hidden && spans.length && spans.every((s) => !s.dataset.full || s.textContent === s.dataset.full); }, null, { timeout: 12000 });
  await p.waitForTimeout(300);
  const fin = await p.evaluate(() => ({ arrival: document.body.classList.contains('in-arrival'), said: document.getElementById('deskBubble').hidden ? '' : document.getElementById('deskBubbleText').textContent, rider: window.__arrival.riderSettled() }));
  if (finalShot) await shot(p, `final-${mode}${phone || DEVICE ? '-phone' : ''}`);
  // a gold record in the final lobby: the receptionist names it
  const gold = await p.evaluate(() => { const g = window.__arrival.goldPlaces()[0]; if (!g) return null; const c = document.getElementById('arrivalCanvas'); const r = c.getBoundingClientRect(); const k = (r.width - 8) / c.width; return { x: r.left + 4 + (g.x + g.w / 2) * k, y: r.top + 4 + (g.y + g.h / 2) * k }; });
  let named = '';
  if (gold) {
    await p.waitForTimeout(6000);
    await tapAt(p, gold.x, gold.y);
    await p.waitForFunction(() => /would be proud/i.test(document.getElementById('deskBubbleText').textContent), null, { timeout: 8000 }).catch(() => {});
    named = await p.evaluate(() => document.getElementById('deskBubbleText').textContent);
  }
  await p.click('#againBtn');
  await p.waitForTimeout(600);
  const back = await p.evaluate(() => ({ arrival: document.body.classList.contains('in-arrival'), scene: getComputedStyle(document.getElementById('scene')).display }));
  // checks
  recaps.forEach((r, i) => {
    assert.equal(r.err, null, `the recap music ran (${r.err})`);
    assert.equal(r.music, true, `music under recap ${i + 1}`);
    assert.ok(Math.abs(r.fade - 0.25) < 0.03, `at a quarter (${r.fade})`);
    if (covers[i] === 'fail') assert.match(r.sleeve, /no-cover/); else assert.ok(r.tint, `tinted (${covers[i]})`);
  });
  assert.equal(fin.arrival, true);
  assert.match(fin.said, mode === 'daily' && home !== null ? /your lobby now|YOUR LOBBY NOW/ : mode === 'daily' ? /./ : /visiting|VISITOR/i);
  if (reduced) assert.equal(fin.rider, true, 'reduced motion: the rider already out');
  if (gold) assert.match(named, /would be proud/i);
  assert.deepEqual(back, { arrival: false, scene: 'block' }, 'the building is back for the next ride');
  assert.deepEqual(p.errors, []);
  ok(`${mode} ride (${songs} songs${phone ? ', phone' : ''}${reduced ? ', reduced motion' : ''}): recaps ${recaps.map((r) => `${r.title} ${r.tint || r.sleeve.replace('sum-sleeve ', '')} ♪${r.fade}`).join(' | ')}; final: "${fin.said}"; gold: "${named}"; building back; no errors`);
  await p.context().close();
}

async function audioClock() {
  // Does this browser's audio clock run here (a sound card)? And does a gain's value follow a ramp?
  const p = await open();
  const r = await p.evaluate(async () => {
    const c = new AudioContext(); try { await c.resume(); } catch (e) {}
    const g = c.createGain(); g.connect(c.destination);
    const o = c.createOscillator(); o.connect(g); o.start();
    const t0 = c.currentTime; g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(1, t0 + 0.4);
    await new Promise((r) => setTimeout(r, 800));
    const out = { state: c.state, ran: +(c.currentTime - t0).toFixed(2), value: +g.gain.value.toFixed(2), sampleRate: c.sampleRate };
    // a value curve under way, then cancel (from now / from 0) and set a value now
    for (const from of ['now', 'zero']) {
      const h = c.createGain(); h.connect(c.destination);
      const t = c.currentTime; h.gain.setValueAtTime(0.5, t);
      h.gain.setValueCurveAtTime(new Float32Array([0.5, 0.3, 0.1, 0]), t + 0.005, 1);
      await new Promise((r) => setTimeout(r, 450));
      const now = c.currentTime; const v = h.gain.value;
      try { h.gain.cancelScheduledValues(from === 'now' ? now : 0); h.gain.setValueAtTime(v, now); h.gain.linearRampToValueAtTime(0.25, now + 1); out[from] = 'ok ' + v.toFixed(2); } catch (e) { out[from] = e.name + ': ' + e.message.slice(0, 140); }
    }
    return out;
  });
  console.log(`  [${tag}] audio clock: ${JSON.stringify(r)}`);
  await p.context().close();
}

async function appleArtwork() {
  // Does Apple's artwork server allow reading covers back (CORS)? One real song.
  try {
    const res = await fetch('https://itunes.apple.com/lookup?id=1488408568&entity=song&country=us');
    const data = await res.json();
    const url = data.results[0].artworkUrl100.replace('100x100bb', '600x600bb');
    const art = await fetch(url, { headers: { Origin: 'https://playupbeat.io' } });
    console.log(`  Apple artwork (${url.replace(/^https:\/\/([^/]+).*/, '$1')}): ${art.status}, ${art.headers.get('content-type')}, access-control-allow-origin: ${art.headers.get('access-control-allow-origin')}`);
  } catch (e) { console.log('  Apple artwork check failed:', e.message); }
}

(async () => {
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  browser = await pw[ENGINE].launch(ENGINE === 'firefox' ? { firefoxUserPrefs: { 'media.autoplay.default': 0, 'media.autoplay.block-webaudio': false } }
    : ENGINE === 'chromium' ? { args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) } : {});
  fs.mkdirSync(OUT, { recursive: true });
  const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
  const run = async (name, fn) => { if (only && !only.test(name)) return; try { await fn(); } catch (e) { console.log(`✗ [${tag}] ${name}: ${e.message.split('\n').slice(0, 6).join(' ')}`); } };
  if (ENGINE === 'chromium' && !DEVICE) {
    await run('apple', appleArtwork);
    await run('loading strip', () => loading({ delay: 2200, frames: [0.15, 0.5, 0.9, 1.3, 1.8, 2.3, 2.45, 2.6, 2.75, 2.95, 3.3, 3.9] }));
    await run('loading fail', () => loading({ fail: true, delay: 0 }));
    await run('loading fail (an error answer)', () => loading({ fail: 'status', delay: 0 }));
    await run('recap shots', () => ride({ mode: 'unlimited', songs: 3, covers: ['colourful', 'light', 'dark'], recapShots: true }));
    await run('final daily desktop', () => ride({ mode: 'daily', songs: 2, covers: ['green', 'fail'], home: 20, start: 72, finalShot: true }));
    await run('final daily phone', () => ride({ mode: 'daily', songs: 2, covers: ['colourful', 'grey'], home: 20, start: 72, phone: true, finalShot: true }));
    await run('final unlimited spirit', () => ride({ mode: 'unlimited', songs: 2, covers: ['light', 'dark'], start: 160, finalShot: true }));
  } else if (ENGINE === 'firefox') {
    await run('audio clock', audioClock);
    await run('loading', () => loading({ delay: 1500 }));
    await run('loading fail', () => loading({ fail: true, delay: 0 }));
    await run('loading fail (an error answer)', () => loading({ fail: 'status', delay: 0 }));
    await run('daily ride', () => ride({ mode: 'daily', songs: 5, covers: ['colourful', 'light', 'dark', 'fail', 'green'], home: 20, start: 3 }));
  } else if (!DEVICE) {   // webkit desktop
    await run('loading', () => loading({ delay: 1500 }));
    await run('loading fail', () => loading({ fail: true, delay: 0 }));
    await run('unlimited ride', () => ride({ mode: 'unlimited', songs: 5, covers: ['dark', 'colourful', 'fail', 'light', 'green'], start: 160 }));
    await run('reduced', () => ride({ mode: 'daily', songs: 2, covers: ['light', 'dark'], reduced: true, start: 40 }));
  } else {   // iPhone
    await run('loading', () => loading({ delay: 1500 }));
    await run('daily ride', () => ride({ mode: 'daily', songs: 3, covers: ['green', 'fail', 'colourful'], home: 20, start: 72 }));
  }
  console.log(`[${tag}] ${n} checks passed`);
  await browser.close(); site.close();
})().catch((e) => { console.log(`[${tag}] FAIL: ${e.message}`); process.exit(1); });
