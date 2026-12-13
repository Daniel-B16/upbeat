// The atmosphere around the songs, in each engine: the zones' ambience and
// elevator music (made with OfflineAudioContext, played, ducked, switched off,
// at effects 0, through a ride), the time of day and the season (drawn without
// errors), and the screenshots with the real font in Chromium.
// usage: node qa/atmos-ci.js <game> <webkit|firefox|chromium> [device]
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
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
let browser;
async function open(opts = {}) {
  const base = DEVICE ? { ...pw.devices[DEVICE] } : opts.phone ? PHONE : { viewport: { width: 1280, height: 800 } };
  const ctx = await browser.newContext({ ...base, ...(opts.reduced ? { reducedMotion: 'reduce' } : {}) });
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.touch = Boolean(DEVICE || opts.phone);
  await p.route('https://itunes.apple.com/lookup**', async (route) => {
    if (opts.lookupDelay) await new Promise((r) => setTimeout(r, opts.lookupDelay));
    const url = new URL(route.request().url());
    const ids = (url.searchParams.get('id') || '').split(',').map(Number);
    const cb = url.searchParams.get('callback');
    const songs = await p.evaluate(() => SONGS.map((s) => ({ id: s.id, itunesId: s.itunesId, a: s.artists[0].name, t: s.title, al: s.album })));
    const results = songs.filter((s) => ids.includes(s.itunesId)).map((s) => ({ wrapperType: 'track', trackId: s.itunesId, trackName: s.t, artistName: s.a, collectionName: s.al,
      previewUrl: `https://audio.test/${s.id}.wav`, artworkUrl100: `https://art.test/${s.id}/100x100bb.png`, trackViewUrl: 'https://music.apple.com/x' }));
    await route.fulfill({ contentType: 'text/javascript', body: `${cb}(${JSON.stringify({ resultCount: results.length, results })});` });
  });
  await p.route('https://audio.test/**', (r) => r.fulfill({ body: WAV, contentType: 'audio/wav', headers: { 'Access-Control-Allow-Origin': '*' } }));
  await p.route('https://art.test/**', (r) => r.fulfill({ status: 404, body: '' }));
  if (opts.init) await p.addInitScript(opts.init);
  await p.goto(`http://127.0.0.1:${site.address().port}/index.html${opts.query || ''}`);
  await p.waitForTimeout(opts.wait || 2500);
  return p;
}
const shot = (p, name) => p.screenshot({ path: `${OUT}/${tag}-${name}.png` });
const state = (p) => p.evaluate(() => Ambience.state());
const brief = (s) => `bed ${s.bed ? s.bed.tier + (s.bed.sounding ? '' : '…') : '-'} / music ${s.music ? s.music.tier + (s.music.sounding ? '' : '…') : '-'}`;
const unlock = async (p) => { if (p.touch) await p.touchscreen.tap(5, 300); else await p.mouse.click(5, 300); };
const waitFor = async (p, fn, arg, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await p.evaluate(fn, arg)) return true; await p.waitForTimeout(150); } return false; };

// Every zone's sounds made in this engine (OfflineAudioContext at 22050 Hz), how long each takes
async function making() {
  const p = await open({ query: '?lobby=0' });
  await unlock(p);
  const res = await p.evaluate(async () => {
    const out = [];
    for (let t = 0; t < 7; t++) for (const kind of ['bed', 'music']) {
      const t0 = performance.now();
      const bufs = await Ambience.make(kind, t);
      let peak = 0;
      for (const b of bufs) { const d = b.getChannelData(0); for (let i = 0; i < d.length; i += 7) peak = Math.max(peak, Math.abs(d[i])); }
      out.push({ k: `${kind}${t}`, ms: Math.round(performance.now() - t0), secs: bufs.map((b) => +b.duration.toFixed(1)), rate: bufs[0].sampleRate, peak: +peak.toFixed(3) });
    }
    return out;
  });
  for (const r of res) { assert.ok(r.peak > 0.0005 && r.peak < 0.5, `${r.k} has sound (${r.peak})`); assert.ok(r.secs.every((s) => s >= 11), `${r.k} lengths ${r.secs}`); }
  assert.deepEqual(p.errors, []);
  ok(`every zone's sounds made: ${res.map((r) => `${r.k} ${r.ms} ms`).join(', ')} (at ${res[0].rate} Hz)`);
  await p.context().close();
}

// Each zone's sounds made in a page of its own, one at a time, saying how it went (a crash is caught)
async function oneByOne() {
  for (const kind of ['bed', 'music']) for (let t = 0; t < 7; t++) {
    const p = await open({ query: '?lobby=0', wait: 1200 });
    let crashed = false;
    p.on('crash', () => { crashed = true; });
    await unlock(p);
    let res;
    try {
      res = await p.evaluate(async ([kind, t]) => {
        const t0 = performance.now();
        const bufs = await Ambience.make(kind, t);
        return `${Math.round(performance.now() - t0)} ms, ${bufs.map((b) => b.duration.toFixed(1) + ' s at ' + b.sampleRate).join(' + ')}`;
      }, [kind, t]);
    } catch (e) { res = `FAILED (${crashed ? 'crash' : e.message.split('\n')[0]})`; }
    console.log(`  [${tag}] ${kind}${t}: ${res}${p.errors.length ? ' errors ' + p.errors.join(' | ') : ''}`);
    await p.context().close().catch(() => {});
  }
}

// The lobby: bed and music; the bell ducks the music; Settings off/on; effects 0 and back; a ride; the final lobby
async function flow({ tier = 3, phone = false, stay = 0 } = {}) {
  const p = await open({ query: `?lobby=${tier}`, phone, lookupDelay: 2200 });
  const t0 = Date.now();
  const step = (m) => { if (process.env.DIAG) console.log(`    [${tag}] ${((Date.now() - t0) / 1000).toFixed(1)} s: ${m}`); };
  p.on('crash', () => step('CRASH'));
  p.on('console', (m) => { if (process.env.DIAG && m.type() !== 'log') step(`console ${m.type()}: ${m.text().slice(0, 120)}`); });
  await unlock(p);
  step('unlocked');
  assert.ok(await waitFor(p, () => { const s = Ambience.state(); return s.bed && s.bed.sounding && s.music && s.music.sounding && s.music.gain > 0.9; }, null, 20000), `bed and music in the lobby: ${brief(await state(p))}`);
  if (stay) await p.waitForTimeout(stay * 1000);   // (long enough for every loop to come round)
  let s = await state(p);
  step(`bed and music: ${brief(s)}`);
  assert.equal(s.bed.tier, tier); assert.equal(s.music.tier, tier);
  await p.evaluate(() => window.__lobby.ring());
  step('rang');
  await p.waitForTimeout(450);
  const ducked = (await state(p)).music.duck;
  assert.ok(ducked < 0.6, `the bell ducks the music (${ducked})`);
  // (it stays down while the receptionist answers, or a surprise plays, then comes back)
  await waitFor(p, () => Ambience.state().music && Ambience.state().music.duck > 0.95, null, 10000);
  const back = (await state(p)).music.duck;
  assert.ok(back > 0.95, `and it comes back (${back})`);
  step('duck back');
  await p.click('#settingsBtn');
  await p.click('#liftMusicBtn');
  await p.waitForTimeout(400);
  s = await state(p);
  step('music off');
  assert.equal(s.music, null, 'music off');
  assert.ok(s.bed, 'the bed stays');
  assert.equal(await p.textContent('#liftMusicBtn'), 'Off');
  await p.click('#liftMusicBtn');
  assert.ok(await waitFor(p, () => { const s = Ambience.state(); return s.music && s.music.sounding; }), 'music back on');
  step('music on');
  await p.evaluate(() => { const el = document.getElementById('sfxVolume'); el.value = 0; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await p.waitForTimeout(400);
  s = await state(p);
  assert.ok(!s.bed && !s.music, `effects at 0: nothing (${brief(s)})`);
  step('effects 0');
  await p.evaluate(() => { const el = document.getElementById('sfxVolume'); el.value = 0.7; el.dispatchEvent(new Event('input', { bubbles: true })); });
  assert.ok(await waitFor(p, () => { const s = Ambience.state(); return s.bed && s.bed.sounding && s.music && s.music.sounding; }), 'and back at 0.7');
  step('effects back');
  await p.click('#settingsClose');
  // a ride: the loading screen has the ground floor's bed and no music; a song and its recap have neither
  await p.evaluate(() => { CONFIG.rounds = 1; window.__random = Math.random; Math.random = () => 0.99999; });
  await p.click('#unlimitedBtn');
  step('ride started');
  await p.waitForTimeout(900);
  s = await state(p);
  assert.ok(s.bed && s.bed.tier === 0 && !s.music, `loading: the ground floor's bed only (${brief(s)})`);
  await p.waitForFunction(() => { const m = document.getElementById('music'); return m && !m.paused && !document.getElementById('screen-round').hidden; }, null, { timeout: 40000 });
  await p.waitForTimeout(200);
  s = await state(p);
  step('song');
  assert.ok(!s.bed && !s.music, `a song: nothing (${brief(s)})`);
  await p.click('#closeDoorsBtn');
  await p.waitForSelector('#screen-summary:not([hidden])', { timeout: 30000 });
  s = await state(p);
  assert.ok(!s.bed && !s.music, `the recap: nothing (${brief(s)})`);
  await p.click('#nextBtn');
  await p.waitForSelector('#screen-final:not([hidden])', { timeout: 30000 });
  step('final');
  assert.ok(await waitFor(p, () => { const s = Ambience.state(); return s.bed && s.bed.sounding && s.music && s.music.sounding; }, null, 20000), 'the final lobby: bed and music');
  s = await state(p);
  await p.click('#homeBtn');
  await p.waitForTimeout(600);
  const home = await state(p);
  assert.equal(home.bed.tier, tier);
  assert.deepEqual(p.errors, []);
  ok(`lobby ${tier}${phone ? ' (phone)' : ''}: bed and music, the bell ducks (${ducked}) and back (${back}), Settings off and on, effects 0 silent, loading bed 0 only, song and recap silent, final lobby ${brief(s)}, home again ${brief(home)}`);
  await p.context().close();
}

// The lobby at a time of day and season: drawn without errors; the winter things on screen
async function looks({ times = ['morning', 'day', 'evening', 'night'], seasons = ['none', 'winter'], phone = false, reduced = false, shots = false } = {}) {
  const seen = [];
  for (const season of seasons) for (const time of times) for (let tier = 0; tier < 7; tier++) {
    const p = await open({ query: `?lobby=${tier}&time=${time}&season=${season}`, phone, reduced, wait: 3600 });
    const atm = await p.evaluate(() => Atmos.now().key);
    assert.equal(atm, `${time}|${season === 'none' ? '' : season}`);
    if (shots) await shot(p, `lobby-${phone ? 'phone' : 'desk'}-${time}-${season}-${tier}`);
    assert.deepEqual(p.errors, [], `${time} ${season} ${tier}`);
    seen.push(`${tier}`);
    await p.context().close();
  }
  ok(`lobbies drawn at ${times.join('/')} × ${seasons.join('/')}${phone ? ' (phone)' : ''}${reduced ? ' (reduced motion)' : ''}, no errors (${seen.length})`);
}

(async () => {
  await new Promise((r) => site.listen(0, r));
  const launch = ENGINE === 'chromium' ? pw.chromium : ENGINE === 'firefox' ? pw.firefox : pw.webkit;
  browser = await launch.launch(ENGINE === 'chromium' ? { args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox'], ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) } : {});
  fs.mkdirSync(OUT, { recursive: true });
  const run = async (name, fn) => { try { await fn(); } catch (e) { console.log(`✗ [${tag}] ${name}: ${e.message.split('\n')[0]}`); } };
  if (process.env.DIAG) {
    for (let t = 0; t < 7; t++) await run(`flow ${t}`, () => flow({ tier: t, stay: 36, phone: Boolean(DEVICE) }));
  } else if (process.env.ONLY) {
    await run(process.env.ONLY, { making, flow: () => flow({ tier: 3 }), looks: () => looks({ times: ['night'], seasons: ['winter'], shots: true }) }[process.env.ONLY]);
  } else if (ENGINE === 'chromium') {
    await run('making', making);
    await run('flow', () => flow({ tier: 3 }));
    await run('winter lobbies (shots)', () => looks({ times: ['night', 'day'], seasons: ['winter'], shots: true }));
    await run('winter lobbies on a phone (shots)', () => looks({ times: ['night'], seasons: ['winter'], phone: true, shots: true }));
    await run('times of day (shots)', () => looks({ times: ['morning', 'evening', 'night'], seasons: ['none'], shots: true }));
  } else if (ENGINE === 'firefox') {
    await run('making', making);
    await run('flow', () => flow({ tier: 2 }));
    await run('looks', () => looks({ times: ['morning', 'night'], seasons: ['none', 'winter'] }));
  } else if (!DEVICE) {
    await run('making', making);
    await run('flow', () => flow({ tier: 5 }));
    await run('looks', () => looks({ times: ['evening', 'night'], seasons: ['winter'], reduced: true }));
  } else {
    await run('flow', () => flow({ tier: 1, phone: true }));
    await run('looks', () => looks({ times: ['day'], seasons: ['winter'], shots: true }));
  }
  console.log(`[${tag}] ${n} checks passed`);
  await browser.close();
  site.close();
})();
