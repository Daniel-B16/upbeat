// Phones during a song, with a pretend keyboard (kbsim.js) that follows iPhone's rules.
// Runs as iPhone 13 and Pixel 7 (Chrome's engine here; WebKit runs in CI).
// usage: node kb/phoneqa.js <root> [chromium|webkit] [outdir]
const assert = require('node:assert/strict');
const path = require('path');
const pw = require('playwright');
const mockLookup = require('./mock_lookup.js');
const { WAV, PNG, FONT_FIX } = require('./lib.js');
const KB = require('./kbsim.js');
const ROOT = require('path').resolve(process.argv[2] || '/home/claude/upbeat');
const ENGINE = process.argv[3] || 'chromium';
const OUT = process.argv[4] || '/home/claude/qa/lobby2/kb';
const local = ENGINE === 'chromium' && !process.env.CI && require('fs').existsSync('/usr/bin/google-chrome');

const EXTRA = ({ vibrate, share, blockPlay }) => `(() => {
  window.__vib = []; window.__shares = [];
  ${vibrate ? "navigator.vibrate = (ms) => { window.__vib.push(ms); return true; };" : "try { delete Navigator.prototype.vibrate; } catch (e) {} Object.defineProperty(navigator, 'vibrate', { value: undefined, configurable: true });"}
  navigator.share = (data) => { window.__shares.push(data); return window.__shareMode === 'cancel' ? Promise.reject(new DOMException('cancelled', 'AbortError')) : Promise.resolve(); };
  ${blockPlay ? `const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    if (String(this.src).includes('audio.test') && !window.__allowPlay) return Promise.reject(new DOMException('needs a tap', 'NotAllowedError'));
    return play.call(this);
  };
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#tapToPlay')) window.__allowPlay = true; }, true);` : ''}
})();`;

async function open(browser, device, opts = {}) {
  const d = pw.devices[device];
  const ctx = await browser.newContext({ ...d, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) page.errors.push('console: ' + m.text()); });
  await page.route('https://itunes.apple.com/lookup**', mockLookup(page));
  await page.route('https://audio.test/**', (r) => r.fulfill({ contentType: 'audio/wav', body: WAV, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await page.route('https://art.test/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await page.route('https://fonts.*/**', (r) => (local ? r.abort() : r.continue()));
  await page.addInitScript(KB);
  // the keyboard takes 45% of the screen (screen height, not the browser's visible height)
  await page.addInitScript(`window.__kb.frac = ${(0.55 * d.screen.height / d.viewport.height).toFixed(3)};`);
  await page.addInitScript(EXTRA(opts));
  if (opts.storage) await page.addInitScript(`for (const [k, v] of ${JSON.stringify(Object.entries(opts.storage))}) localStorage.setItem(k, v);`);
  await page.goto('file://' + path.join(ROOT, 'index.html'));
  if (local) await page.addStyleTag({ content: FONT_FIX });
  await page.waitForTimeout(1500);
  page.device = device;
  return page;
}

// What's on screen while the keyboard is up
const look = (p) => p.evaluate(() => {
  const vv = visualViewport, top = vv.offsetTop, bottom = top + vv.height;
  const box = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, h: r.height, shown: r.height > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden' }; };
  const inView = (b) => b && b.shown && b.top >= top - 0.5 && b.bottom <= bottom + 0.5 && b.left >= -0.5 && b.right <= innerWidth + 0.5;
  const canvas = document.getElementById('scene'), strip = box('#sceneBox');
  const scaleY = canvas.getBoundingClientRect().height / canvas.height;
  const car = canvas.getBoundingClientRect().top + (Math.round(canvas.height * 0.76) - 12.5) * scaleY;
  const parts = { strip: '#sceneBox', songLine: '.round-head', banked: '#banked', timer: '.timer-row', guess: '#guessInput', go: '.guess-form .btn', feedback: '#feedback', latest: '#foundList li:first-child', closeDoors: '#closeDoorsBtn', swap: '#swapBtn' };
  const visible = {}; for (const [k, s] of Object.entries(parts)) visible[k] = inView(box(s));
  return {
    kb: __kb.open, refused: __kb.refused.slice(), opened: __kb.opened.slice(), log: __kb.log.slice(),
    body: document.body.className, active: document.activeElement && document.activeElement.id,
    vvH: Math.round(vv.height), visible, carOff: strip && strip.shown ? Math.round(car - (strip.top + strip.h / 2)) : null,
    sideScroll: document.documentElement.scrollWidth > innerWidth + 1,
    guessValue: document.getElementById('guessInput').value, keeperValue: document.getElementById('keyboardKeeper').value,
    inputFont: getComputedStyle(document.getElementById('guessInput')).fontSize, enterkey: document.getElementById('guessInput').getAttribute('enterkeyhint'),
  };
});
const playing = (p) => p.waitForFunction(() => !document.getElementById('guessInput').disabled && !document.getElementById('screen-round').hidden, null, { timeout: 20000 });
const recap = (p) => p.waitForSelector('#screen-summary:not([hidden])', { timeout: 20000 });
const keyOk = (s, label, { latest = false } = {}) => {
  assert.ok(s.kb, `${label}: keyboard should be up`);
  assert.equal(s.active, 'guessInput', `${label}: the cursor should be in the guess box`);
  assert.deepEqual(s.refused, [], `${label}: a focus() outside a tap (wouldn't open an iPhone keyboard)`);
  assert.ok(/\bkb\b/.test(s.body), `${label}: phone song layout on`);
  const need = ['songLine', 'banked', 'timer', 'guess', 'go', 'feedback', 'closeDoors', ...(latest ? ['latest'] : [])];
  if (!/kb-nostrip/.test(s.body)) need.push('strip');
  for (const k of need) assert.ok(s.visible[k], `${label}: ${k} should be above the keyboard (${JSON.stringify(s.visible)})`);
  if (!/kb-nostrip/.test(s.body)) assert.ok(Math.abs(s.carOff) <= 3, `${label}: car should be centred in the strip (off by ${s.carOff}px)`);
  assert.ok(!s.sideScroll, `${label}: no sideways scroll`);
};
const guess = async (p, text) => { await p.keyboard.type(text); await p.keyboard.press('Enter'); await p.waitForTimeout(200); };
// The song playing now (the mock's preview URLs carry the song's id)
const nowPlaying = (p) => p.evaluate(() => {
  const audio = [...document.querySelectorAll('audio')].find((a) => /audio\.test\//.test(a.src)) || (window.Mixer && null);
  const src = audio ? audio.src : [...performance.getEntriesByType('resource')].map((e) => e.name).filter((n) => n.includes('audio.test')).pop();
  const id = src && decodeURIComponent(src.split('/').pop().replace(/\.wav$/, ''));
  const song = SONGS.find((s) => String(s.id) === id);
  return song ? { artist: song.artists[0].name, title: song.title } : null;
});

(async () => {
  const browser = local ? await pw.chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] })
    : await pw[ENGINE].launch(ENGINE === 'chromium' ? { args: ['--autoplay-policy=no-user-gesture-required'] } : {});
  let n = 0; const ok = (m) => { n++; console.log('✓', m); };
  const devices = ENGINE === 'webkit' ? ['iPhone 13'] : ['iPhone 13', 'Pixel 7'];
  for (const device of devices) {
    const android = device.startsWith('Pixel');
    const tag = device.replace(' ', '');
    // ---- Daily: first song, early typing, guesses, Close Doors, recap, Next song, final, share
    {
      const p = await open(browser, device, { vibrate: android });
      await p.tap('#dailyBtn');
      // typing on the loading screen goes nowhere
      await p.waitForTimeout(50);
      let s = await look(p);
      assert.ok(s.kb && s.active === 'keyboardKeeper', `${device}: keyboard up on the tap (${JSON.stringify(s)})`);
      await p.keyboard.type('early'); await p.keyboard.press('Enter');
      await playing(p); await p.waitForTimeout(300);
      s = await look(p);
      keyOk(s, `${device} daily song 1`);
      assert.equal(s.guessValue, ''); assert.equal(s.keeperValue, '');
      assert.equal(await p.locator('#foundList li').count(), 0, 'typing before the music counted nothing');
      assert.equal(s.inputFont, '16px'); assert.equal(s.enterkey, 'go');
      ok(`${device}: Daily song 1: keyboard opened on the Play tap (never a focus outside a tap), cursor in the guess box, early typing thrown away, 16px box, return key "Go"`);
      const song = await nowPlaying(p);
      assert.ok(song, 'which song is playing');
      await guess(p, song.artist); await guess(p, 'zzzz qqqq'); await guess(p, song.title);
      s = await look(p); keyOk(s, `${device} after guesses`, { latest: true });
      const vib = await p.evaluate(() => window.__vib);
      if (android) {
        const facts = await p.locator('#foundList li').count();
        assert.ok(facts >= 1 && vib.length === facts && vib.every((ms) => ms === 15), `vibrations ${JSON.stringify(vib)} for ${facts} facts`);
        ok(`${device}: a 15 ms vibration for each of the ${facts} right answers (${vib.length}), none for the miss`);
      } else assert.deepEqual(vib, []);
      await p.keyboard.type('Taylor Sw'); // half typed: shows the 16px text in the box
      await p.waitForTimeout(500);
      await p.screenshot({ path: `${OUT}/${ENGINE}-${tag}-song-kb.png`, clip: { x: 0, y: 0, width: pw.devices[device].viewport.width, height: s.vvH } });
      ok(`${device}: with the keyboard up, the strip (car centred), song line, banked floors, timer, guess box, Go, message, latest fact and Close Doors are all above it (${s.vvH}px visible)`);
      // iPhone sometimes slides the visible area down: the page follows
      await p.fill('#guessInput', '');
      await p.evaluate(() => { __kb.offsetTop = 37; visualViewport.dispatchEvent(new Event('scroll')); });
      await p.waitForTimeout(100);
      s = await look(p); keyOk(s, `${device} with the visible area slid down`);
      await p.evaluate(() => { __kb.offsetTop = 0; visualViewport.dispatchEvent(new Event('scroll')); });
      ok(`${device}: still fits when the visible area slides down 37px`);
      // Close Doors: the keyboard goes, the normal layout comes back for the recap
      await p.tap('#closeDoorsBtn');
      await recap(p); await p.waitForTimeout(400);
      s = await look(p);
      assert.ok(!s.kb && !/\bkb\b/.test(s.body), `${device}: keyboard closed at the recap`);
      const normal = await p.evaluate(() => { const c = document.getElementById('scene'); return [c.style.top, c.style.left, getComputedStyle(c).position, document.querySelector('.topbar').offsetHeight > 0, document.querySelector('.footer').offsetHeight > 0]; });
      assert.deepEqual(normal, ['', '', 'static', true, true]);
      await p.screenshot({ path: `${OUT}/${ENGINE}-${tag}-recap.png` });
      ok(`${device}: Close Doors closes the keyboard; the recap is the normal phone layout (building, header and footer back)`);
      // Next song: keyboard opens on that tap
      for (let r = 1; r < 5; r++) {
        await p.tap('#nextBtn'); await playing(p); await p.waitForTimeout(250);
        s = await look(p); keyOk(s, `${device} next song ${r + 1}`);
        if (r === 1) ok(`${device}: Next song opens the keyboard on the tap, cursor in the guess box`);
        await p.tap('#closeDoorsBtn'); await recap(p); await p.waitForTimeout(200);
      }
      await p.tap('#nextBtn');
      await p.waitForSelector('#screen-compare:not([hidden])'); await p.tap('#compareNext');
      await p.waitForSelector('#screen-final:not([hidden])'); await p.waitForTimeout(300);
      s = await look(p); assert.ok(!s.kb && !/\bkb\b/.test(s.body));
      await p.screenshot({ path: `${OUT}/${ENGINE}-${tag}-final.png` });
      await p.tap('#shareBtn'); await p.waitForTimeout(200);
      let shares = await p.evaluate(() => window.__shares);
      assert.equal(shares.length, 1); assert.ok(/^UPBEAT Daily #\d+/.test(shares[0].text) && /\nfile:|https?:|⬆/.test(shares[0].text), JSON.stringify(shares[0]));
      assert.equal(await p.textContent('#shareBtn'), 'Share');
      await p.evaluate(() => { window.__shareMode = 'cancel'; });
      await p.tap('#shareBtn'); await p.waitForTimeout(200);
      assert.equal(await p.evaluate(() => document.getElementById('shareText').hidden), true, 'cancelling is not an error');
      assert.deepEqual(p.errors, []);
      ok(`${device}: final screen without the keyboard; Share opens the share sheet with the share text; cancelling it shows nothing`);
      await p.context().close();
    }
    // ---- Unlimited: first song, Swap, rotate, Ride again
    {
      const p = await open(browser, device, { vibrate: android });
      await p.tap('#unlimitedBtn'); await playing(p); await p.waitForTimeout(300);
      let s = await look(p); keyOk(s, `${device} unlimited song 1`);
      ok(`${device}: Unlimited song 1: keyboard opened on the tap`);
      await p.keyboard.type('half typed');
      await p.tap('#swapBtn');
      await p.waitForFunction(() => document.getElementById('swapBtn').textContent === 'Swap used' && !document.getElementById('guessInput').disabled, null, { timeout: 20000 });
      await p.waitForTimeout(300);
      s = await look(p); keyOk(s, `${device} after swap`);
      assert.ok(!s.log.some((l) => l.startsWith('close')), `${device}: the keyboard never closed during the swap (${s.log})`);
      assert.equal(s.guessValue, '');
      ok(`${device}: Swap keeps the keyboard up the whole time; the new song starts with the cursor in an empty guess box`);
      // turn the phone
      const d = pw.devices[device];
      await p.setViewportSize({ width: d.viewport.height, height: d.viewport.width });
      await p.waitForTimeout(500);
      s = await look(p);
      assert.ok(s.kb && /kb-side/.test(s.body), `${device} landscape: ${s.body}`);
      for (const k of ['strip', 'timer', 'guess', 'go', 'banked', 'closeDoors']) assert.ok(s.visible[k], `${device} landscape: ${k} visible ${JSON.stringify(s.visible)}`);
      assert.ok(Math.abs(s.carOff) <= 3 && !s.sideScroll);
      await p.screenshot({ path: `${OUT}/${ENGINE}-${tag}-landscape-kb.png`, clip: { x: 0, y: 0, width: d.viewport.height, height: s.vvH } });
      const sideH = s.vvH;
      await p.setViewportSize(d.viewport); await p.waitForTimeout(500);
      s = await look(p); keyOk(s, `${device} turned back`);
      ok(`${device}: turning the phone with the keyboard up: the strip moves to the left and it all fits in ${sideH}px, and back`);
      // keyboard closed by the player (Android back button / iPhone "done"): layout goes back mid-song
      await p.evaluate(() => document.activeElement.blur()); await p.waitForTimeout(500);
      s = await look(p); assert.ok(!s.kb && !/\bkb\b/.test(s.body));
      await p.tap('#guessInput'); await p.waitForTimeout(300);
      s = await look(p); keyOk(s, `${device} tap the box again`);
      ok(`${device}: closing the keyboard mid-song brings the normal layout back; tapping the box brings the song layout back`);
      for (let r = 0; r < 5; r++) {
        if (r) { await p.tap('#nextBtn'); await playing(p); }
        await p.tap('#closeDoorsBtn'); await recap(p);
      }
      await p.tap('#nextBtn'); await p.waitForSelector('#screen-final:not([hidden])'); await p.waitForTimeout(300);
      await p.tap('#againBtn'); await playing(p); await p.waitForTimeout(300);
      s = await look(p); keyOk(s, `${device} ride again`);
      assert.deepEqual(p.errors, []);
      ok(`${device}: Ride again opens the keyboard on the tap`);
      await p.context().close();
    }
    // ---- "Play music" fallback
    {
      const p = await open(browser, device, { vibrate: android, blockPlay: true });
      await p.tap('#unlimitedBtn');
      await p.waitForSelector('#tapToPlay:not([hidden])', { timeout: 20000 });
      await p.evaluate(() => document.activeElement.blur()); await p.waitForTimeout(500); // (the player has put the keyboard away)
      let s = await look(p); assert.ok(!s.kb);
      await p.tap('#tapToPlay'); await playing(p); await p.waitForTimeout(300);
      s = await look(p); keyOk(s, `${device} play music`);
      assert.deepEqual(p.errors, []);
      ok(`${device}: "Play music" starts the song and opens the keyboard on that tap`);
      await p.context().close();
    }
    // ---- Settings: vibration
    {
      const p = await open(browser, device, { vibrate: android });
      await p.tap('#settingsBtn'); await p.waitForTimeout(300);
      const row = await p.evaluate(() => ({ hidden: document.getElementById('vibeRow').hidden, text: document.getElementById('vibeBtn').textContent }));
      if (android) {
        assert.deepEqual(row, { hidden: false, text: 'On' });
        await p.screenshot({ path: `${OUT}/${ENGINE}-${tag}-settings.png` });
        await p.tap('#vibeBtn');
        assert.equal(await p.textContent('#vibeBtn'), 'Off');
        await p.reload(); await p.waitForTimeout(1200);
        await p.tap('#settingsBtn'); await p.waitForTimeout(200);
        assert.equal(await p.textContent('#vibeBtn'), 'Off', 'remembered');
        await p.tap('#settingsClose');
        await p.tap('#unlimitedBtn'); await playing(p);
        await guess(p, 'pop'); await guess(p, 'usa');
        assert.ok(await p.locator('#foundList li').count() >= 1);
        assert.deepEqual(await p.evaluate(() => window.__vib), [], 'no vibration when off');
        ok(`${device}: Settings shows Vibration (On by default); Off is remembered and stops the taps`);
      } else {
        assert.equal(row.hidden, true);
        ok(`${device}: no Vibration setting (iPhone can't vibrate)`);
      }
      await p.context().close();
    }
  }
  console.log(n, 'checks'); await browser.close();
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
