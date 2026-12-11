// The Ascension (a perfect song) and the gold records, in other engines; and the
// final screenshots, with the real font, in Chromium.
// usage: node qa/asc-ci.js <game> <webkit|firefox|chromium> [device]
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
let browser;
const WAV = fs.readFileSync(path.join(__dirname, 'wav', 'dance128.wav'));
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
async function open({ reduced = false, phone = false, query = '', init = '' } = {}) {
  const base = DEVICE ? { ...pw.devices[DEVICE] } : phone ? PHONE : { viewport: { width: 1280, height: 800 } };
  const ctx = await browser.newContext({ ...base, ...(reduced ? { reducedMotion: 'reduce' } : {}) });
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.touch = Boolean(DEVICE || phone);
  await p.route('https://itunes.apple.com/lookup**', mockLookup(p));
  await p.route('https://audio.test/**', (r) => r.fulfill({ body: WAV, contentType: 'audio/wav', headers: { 'Access-Control-Allow-Origin': '*' } }));
  await p.route('https://art.test/**', (r) => r.fulfill({ status: 404 }));
  if (init) await p.addInitScript(init);
  await p.goto(`http://127.0.0.1:${site.address().port}/index.html${query}`);
  await p.waitForTimeout(2500);
  return p;
}
const tapAt = (p, x, y) => (p.touch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y));

// A perfect song (so-what) starting on `floor`; shots at these seconds into the Ascension.
async function perfect({ floor, phone = false, reduced = false, skip = null, shots = null, label }) {
  const p = await open({ phone, reduced, init: `window.__startFloor = ${floor};` });
  await p.evaluate(() => {
    const orig = Daily.ridePool;
    Daily.ridePool = (S) => [S.find((x) => x.id === 'so-what'), ...orig(S).filter((x) => x.id !== 'so-what')];
    window.__random = Math.random; Math.random = () => 0.99999;
  });
  await p.click('#unlimitedBtn');
  await p.waitForFunction(() => !document.getElementById('guessInput').disabled, null, { timeout: 60000 });
  await p.evaluate(() => {
    Math.random = window.__random;
    window.__ev = [];
    const log = (k, ...a) => window.__ev.push([k, Math.round(performance.now()), ...a]);
    for (const k of ['ascension', 'ascensionStop', 'ding', 'fanfare']) { const o = Sfx[k]; Sfx[k] = function (...a) { log(k); return o.apply(this, a); }; }
    const echo = Mixer.echo; Mixer.echo = (on, o) => { log('echo', on, Boolean(o && o.cut)); return echo(on, o); };
    const cd = __el.closeDoors; __el.closeDoors = (fn) => { log('closeDoors'); return cd(fn); };
    const asc = __el.ascend; __el.ascend = () => { log('ascend'); return asc(); };
    new MutationObserver(() => { for (const l of document.querySelectorAll('.perfect-letter.in:not([data-t])')) { l.dataset.t = 1; log('letter', l.textContent); } })
      .observe(document.getElementById('sceneFx'), { subtree: true, attributes: true, childList: true });
  });
  await p.waitForTimeout(2500);
  const slots = await p.evaluate(() => buildSlots(SONGS.find((s) => s.id === 'so-what')).map((s) => s.answer || s.display || s.name || (s.answers && s.answers[0])));
  for (const g of [...new Set(slots.filter(Boolean)), '2008']) {
    await p.fill('#guessInput', String(g));
    await p.press('#guessInput', 'Enter');
    if (/PERFECT/.test(await p.textContent('#feedback'))) break;
    await p.waitForTimeout(250);
  }
  assert.match(await p.textContent('#feedback'), /PERFECT/);
  await p.waitForFunction(() => window.__ev.some((e) => e[0] === 'ascend'), null, { timeout: 5000, polling: 5 });
  const start = await p.evaluate(() => window.__ev.find((e) => e[0] === 'ascend')[1]);
  const since = async () => ((await p.evaluate(() => performance.now())) - start) / 1000;
  const taken = [];
  for (const at of shots || []) {
    while (await since() < at - 0.02) await p.waitForTimeout(10);
    const t = await since();
    const file = `${OUT}/asc-${label}-${String(taken.length).padStart(2, '0')}.png`;
    await p.locator('#sceneBox').screenshot({ path: file });
    taken.push({ at, t: +t.toFixed(2), file: path.basename(file) });
  }
  if (skip !== null) {
    while (await since() < skip) await p.waitForTimeout(10);
    const vp = p.viewportSize();
    await tapAt(p, vp.width / 2, vp.height / 3);
  }
  await p.waitForFunction(() => window.__ev.some((e) => e[0] === 'ding'), null, { timeout: 30000 });
  const ev = (await p.evaluate(() => window.__ev)).map((e) => [e[0], +((e[1] - start) / 1000).toFixed(2), ...e.slice(2)]);
  const gold = await p.evaluate(() => Gold.list().map((g) => g.title));
  const at = (k) => (ev.find((e) => e[0] === k) || [])[1];
  const letters = ev.filter((e) => e[0] === 'letter');
  assert.equal(letters.length, skip === null ? 7 : letters.length);
  assert.ok(!ev.some((e) => e[0] === 'fanfare'), 'no fanfare');
  assert.ok(ev.some((e) => e[0] === 'ascension'), 'the harp and choir');
  if (skip === null) {
    assert.ok(at('closeDoors') > 3.1 && at('closeDoors') < 3.6, `doors at ${at('closeDoors')}`);
    assert.ok(ev.some((e) => e[0] === 'echo' && e[2] === true) && ev.some((e) => e[0] === 'echo' && e[2] === false && !e[3]), 'echo in and out');
  } else {
    assert.ok(Math.abs(at('closeDoors') - skip) < 0.3, `skipped to the doors at ${at('closeDoors')}`);
    assert.ok(ev.some((e) => e[0] === 'echo' && e[3] === true), 'the echo cut');
  }
  assert.deepEqual(gold, ['So What']);
  assert.deepEqual(p.errors, []);
  fs.writeFileSync(`${OUT}/asc-${label}.json`, JSON.stringify({ ev, shots: taken }, null, 1));
  ok(`${label}: Ascension from floor ${floor}${phone ? ' (phone)' : ''}${reduced ? ' (reduced motion)' : ''}${skip !== null ? `, skipped at ${skip}s` : ''}: letters at ${letters.map((e) => e[1]).join(', ')}; doors at ${at('closeDoors')}s; a gold record saved; no errors`);
  await p.context().close();
}

const records = (k) => [['Blinding Lights', 'The Weeknd'], ['So What', 'P!nk'], ['Umbrella', 'Rihanna feat. JAY-Z'], ['Hey Ya!', 'OutKast'], ['Toxic', 'Britney Spears'], ['Crazy in Love', 'Beyoncé feat. JAY-Z'], ['bad guy', 'Billie Eilish'], ['Levitating', 'Dua Lipa'], ['Shake It Off', 'Taylor Swift'], ['Uptown Funk', 'Mark Ronson feat. Bruno Mars'], ['Rolling in the Deep', 'Adele'], ['Halo', 'Beyoncé'], ["Hips Don't Lie", 'Shakira'], ['Yeah!', 'Usher'], ['Wannabe', 'Spice Girls']]
  .slice(0, k).map(([title, artist], i) => ({ id: `s${i}`, title, artist, date: '2026-12-11', mode: i % 3 ? 'unlimited' : 'daily' }));
async function wall({ tier, count, phone = false, shot = true, click = true }) {
  const p = await open({ phone, query: `?lobby=${tier}`, init: `try { localStorage.setItem('upbeat.gold', ${JSON.stringify(JSON.stringify(records(count)))}); } catch (e) {}` });
  await p.waitForTimeout(4500);   // the doors open and the rider steps out
  const places = await p.evaluate(() => window.__lobby.goldPlaces());
  assert.equal(places.filter((x) => x.name !== 'goldMore').length > 0, true);
  const name = `${phone || DEVICE ? 'phone' : 'desktop'}-${tier}-${count}`;
  if (shot) await p.screenshot({ path: `${OUT}/gold-${tag}-${name}.png` });
  let said = '';
  if (click) {
    const pt = await p.evaluate((sp) => { const c = document.getElementById('lobbyCanvas'); const r = c.getBoundingClientRect(); const k = r.width / c.width; return { x: r.left + (sp.x + sp.w / 2) * k, y: r.top + (sp.y + sp.h / 2) * k }; }, places[0]);
    const hit = await p.evaluate((pt) => { const e = document.elementFromPoint(pt.x, pt.y); return e ? `${e.tagName}#${e.id}.${e.className}` + (e.closest('button, a, input, select, textarea, label, .panel, .topbar, .footer, .modal') ? ' (ignored: ' + e.closest('button, a, input, select, textarea, label, .panel, .topbar, .footer, .modal').className + ')' : '') : null; }, pt);
    await p.evaluate(() => { window.__clicks = []; document.addEventListener('click', (e) => window.__clicks.push([e.clientX, e.clientY, e.target.tagName + '#' + e.target.id]), true); });
    await tapAt(p, pt.x, pt.y);
    await p.waitForFunction(() => /would be proud\./i.test(document.getElementById('deskBubbleText').textContent), null, { timeout: 8000 }).catch(() => {});   // (typed out: slower in some engines here)
    said = await p.evaluate(() => document.getElementById('deskBubbleText').textContent);
    console.log(`  [${tag}] the bubble says: ${JSON.stringify(said)}`);
    if (!said) console.log(`  [${tag}] diagnostics: point ${JSON.stringify(pt)} hits ${hit}; clicks ${JSON.stringify(await p.evaluate(() => window.__clicks))}; lobby says ${await p.evaluate((sp) => window.__lobby.hotspotAt(sp.x + sp.w / 2, sp.y + sp.h / 2), places[0])}; errors ${JSON.stringify(p.errors)}`);
    assert.match(said, /gold for 'blinding lights'\.\s*the weeknd would be proud\./i);
    if (shot) await p.screenshot({ path: `${OUT}/gold-${tag}-${name}-click.png` });
  }
  assert.deepEqual(p.errors, []);
  ok(`lobby ${tier}, ${count} records${phone ? ' (phone)' : ''}: ${places.length} on the wall${said ? `; clicked: "${said}"` : ''}; no errors`);
  await p.context().close();
}

(async () => {
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  browser = await pw[ENGINE].launch(ENGINE === 'firefox' ? { firefoxUserPrefs: { 'media.autoplay.default': 0, 'media.autoplay.block-webaudio': false } }
    : ENGINE === 'chromium' ? { args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) } : {});
  fs.mkdirSync(OUT, { recursive: true });
  const STRIP = [-0.12, 0.06, 0.2, 0.32, 0.5, 1.2, 2.2, 2.95, 3.12, 3.6, 4.1];
  const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
  const run = async (name, fn) => { if (only && !only.test(name)) return; try { await fn(); } catch (e) { console.log(`✗ [${tag}] ${name}: ${e.message.split('\n').slice(0, 6).join(' ')}`); } };
  if (ENGINE === 'chromium' && !DEVICE) {
    await run('low', () => perfect({ floor: 3, shots: STRIP, label: 'low-desktop' }));
    await run('spirit', () => perfect({ floor: 160, shots: STRIP, label: 'spirit-desktop' }));
    await run('orbital', () => perfect({ floor: 120, shots: [1.2], label: 'orbital-desktop' }));
    await run('low phone', () => perfect({ floor: 3, phone: true, shots: STRIP, label: 'low-phone' }));
    await run('spirit phone', () => perfect({ floor: 160, phone: true, shots: STRIP, label: 'spirit-phone' }));
    for (let t = 0; t < 7; t++) await run(`wall ${t}`, () => wall({ tier: t, count: t % 3 === 0 ? 15 : t % 3 === 1 ? 5 : 1 }));
    for (let t = 0; t < 7; t++) await run(`wall ${t} phone`, () => wall({ tier: t, count: 15, phone: true }));
    await run('wall 2 desktop 15', () => wall({ tier: 2, count: 15 }));
    await run('wall 6 desktop 15', () => wall({ tier: 6, count: 15 }));
  } else if (ENGINE === 'firefox') {
    await run('low', () => perfect({ floor: 3, label: `low-${tag}`, shots: [1.2] }));
    await run('skip', () => perfect({ floor: 3, skip: 1.0, label: `skip-${tag}` }));
    await run('wall', () => wall({ tier: 3, count: 15 }));
  } else if (!DEVICE) {   // webkit desktop
    await run('spirit', () => perfect({ floor: 160, label: `spirit-${tag}`, shots: [1.2] }));
    await run('reduced', () => perfect({ floor: 3, reduced: true, label: `reduced-${tag}`, shots: [1.2] }));
    await run('wall', () => wall({ tier: 6, count: 15 }));
  } else {   // iPhone
    await run('low', () => perfect({ floor: 3, label: `low-${tag}`, shots: [1.2] }));
    await run('tap skip', () => perfect({ floor: 3, skip: 1.0, label: `skip-${tag}` }));
    await run('wall', () => wall({ tier: 0, count: 15 }));
  }
  console.log(`[${tag}] ${n} checks passed`);
  await browser.close(); site.close();
})().catch((e) => { console.log(`[${tag}] FAIL: ${e.message}`); process.exit(1); });
