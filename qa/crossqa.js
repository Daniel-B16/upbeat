// Cross-browser check of the sound mix: Chromium, Firefox, WebKit (Safari's
// engine) and WebKit emulating an iPhone. Uses a short test tone as the preview.
// Usage: node qa/crossqa.js <browser> [iphone]
const path = require('path');
const fs = require('fs');
const pw = require('playwright');
const mockLookup = require('./mock_lookup.js');
const [which, device] = process.argv.slice(2);
const ROOT = path.resolve(__dirname, '../game');
const label = device ? `${which} (${device})` : which;
const lines = [];
const log = (m) => { lines.push(m); console.log(m); };
let n = 0, bad = 0;
const check = (cond, m) => { if (cond) { n++; log(`✓ ${label}: ${m}`); } else { bad++; log(`✗ ${label}: ${m}`); } };

function wav() { // 2 s of a soft square wave
  const sr = 8000, len = sr * 2, b = Buffer.alloc(44 + len);
  b.write('RIFF', 0); b.writeUInt32LE(36 + len, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24);
  b.writeUInt32LE(sr, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(len, 40);
  for (let i = 0; i < len; i++) b[44 + i] = (Math.floor(i / 20) % 2) ? 150 : 106;
  return b;
}
const WAV = wav();
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const TAP = `(() => {
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest, ...rest) {
    if (dest instanceof AudioDestinationNode) { const c = this.context; if (!c.__meter) { c.__meter = c.createAnalyser(); c.__meter.fftSize = 2048; window.__ctx = c; } connect.call(this, c.__meter); }
    return connect.call(this, dest, ...rest);
  };
  window.__peak = (ms) => new Promise((done) => { let top = 0; const t = performance.now();
    const grab = () => { if (window.__ctx) { const d = new Float32Array(2048); window.__ctx.__meter.getFloatTimeDomainData(d); for (const v of d) top = Math.max(top, Math.abs(v)); }
      if (performance.now() - t < ms) setTimeout(grab, 25); else done(top); }; grab(); });
})();`;

(async () => {
  const type = pw[which];
  const browser = await type.launch(which === 'firefox' ? { firefoxUserPrefs: { 'media.autoplay.default': 0, 'media.autoplay.blocking_policy': 0 } } : which === 'chromium' ? { args: ['--autoplay-policy=no-user-gesture-required'] } : {});
  const errors = [];
  const open = async (init = '', extra = {}) => {
    const ctx = await browser.newContext({ ...(device ? pw.devices[device] : { viewport: { width: 1288, height: 800 } }), ...extra });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.route('https://itunes.apple.com/lookup**', mockLookup(p));
    await p.route('https://audio.test/**', (r) => r.fulfill({ contentType: 'audio/wav', body: WAV, headers: { 'Access-Control-Allow-Origin': '*' } }));
    await p.route('https://art.test/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
    await p.route('https://fonts.*/**', (r) => r.abort());
    await p.addInitScript(init + TAP);
    await p.goto('file://' + path.join(ROOT, 'index.html'));
    await p.waitForTimeout(1500);
    return p;
  };
  const enabled = (p) => p.waitForFunction(() => !document.getElementById('screen-round').hidden && !document.getElementById('guessInput').disabled, null, { timeout: 25000 });
  const set = (p, id, v) => p.evaluate(([id, v]) => { const s = document.getElementById(id); s.value = String(v); s.dispatchEvent(new Event('input', { bubbles: true })); }, [id, v]);
  const sliders = (p) => p.evaluate(() => [Number(document.getElementById('volume').value), Number(document.getElementById('sfxVolume').value)]);
  const tap = (p) => (device ? p.tap('#unlimitedBtn') : p.click('#unlimitedBtn'));
  try {
    // defaults, saving, one-time update
    let p = await open();
    const d = await sliders(p);
    check(d[0] === 0.5 && d[1] === 0.7, `defaults music 0.5, effects 0.7 (${d})`);
    await set(p, 'volume', 0.3); await set(p, 'sfxVolume', 0.2); await p.reload(); await p.waitForTimeout(800);
    const r = await sliders(p);
    check(r[0] === 0.3 && r[1] === 0.2, `both sliders come back after a reload (${r})`);
    await p.context().close();
    p = await open("if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', 1); localStorage.setItem('upbeat.volume', '0.8'); localStorage.setItem('upbeat.sfxMuted', 'true'); }");
    const m = await sliders(p);
    check(m[0] === 0.5 && m[1] === 0, `one-time update: saved 0.8 + effects Off → ${m}`);
    await p.context().close();

    // a ride
    p = await open();
    await p.evaluate(() => {
      window.__calls = [];
      for (const k of ['startSong', 'fadeOutSong']) { const f = Mixer[k]; Mixer[k] = (...a) => { __calls.push(k + '@' + Math.round(performance.now())); return f(...a); }; }
      const el = document.getElementById('music');
      for (const k of ['play', 'pause']) { const f = HTMLMediaElement.prototype[k]; el[k] = function () { __calls.push(k + '()@' + Math.round(performance.now()) + (this.src.startsWith('data:') ? '[silent]' : '')); return f.call(this); }; }
      for (const ev of ['play', 'pause', 'playing']) el.addEventListener(ev, () => __calls.push('ev:' + ev + '@' + Math.round(performance.now()) + ' paused=' + el.paused));
    });
    await tap(p); await enabled(p);
    const routed = await p.evaluate(() => Mixer.musicRouted());
    check(routed, 'the music plays through the Web Audio mix (so the slider works through the gain, iPhone included)');
    const fades = [];
    for (let i = 0; i < 14; i++) { fades.push(await p.evaluate(() => Mixer.levels().fade)); await p.waitForTimeout(100); }
    const clock = await p.evaluate(() => ({ state: Mixer.context().state, time: +Mixer.context().currentTime.toFixed(2) }));
    log(`  ${label}: audio context ${JSON.stringify(clock)}`);
    if (which === 'firefox') { // the CI machine's sound device can take a moment to start: wait for the clock, then judge the fade
      for (let i = 0; i < 12 && fades[fades.length - 1] < 0.99; i++) { fades.push(await p.evaluate(() => Mixer.levels().fade)); await p.waitForTimeout(100); }
    }
    check(fades[0] < 0.3 && fades[fades.length - 1] > 0.99 && fades.every((v, i) => !i || v >= fades[i - 1] - 1e-6), `fade-in rises to full (${fades.map((v) => v.toFixed(2)).join(' ')})`);
    const timer = await p.evaluate(() => document.getElementById('timerText').textContent);
    check(Number(timer) <= 29, `the timer is already counting during the fade-in (${timer})`);
    await p.waitForTimeout(800);
    const meas = await p.evaluate(() => Mixer.measurement());
    check(meas && meas.nudgeDb >= -6 && meas.nudgeDb <= 3, `loudness measured and nudged (${meas && meas.db && meas.db.toFixed(1)} dB → ${meas && meas.nudgeDb.toFixed(1)} dB)`);
    const loud = await p.evaluate(() => __peak(500));
    await set(p, 'volume', 0); await p.waitForTimeout(150);
    const quiet = await p.evaluate(() => __peak(600));
    check(loud > 0.005 && quiet === 0, `music at 0 is silent (peak ${loud.toFixed(3)} → ${quiet})`);
    await set(p, 'sfxVolume', 0);
    await p.evaluate(() => { Sfx.ding(6); Sfx.fanfare(); Sfx.buzz(); });
    const fx0 = await p.evaluate(() => __peak(700));
    check(fx0 === 0, `effects at 0 are silent (${fx0})`);
    await set(p, 'sfxVolume', 0.7); await p.evaluate(() => Sfx.ding(6));
    const fx = await p.evaluate(() => __peak(700));
    check(fx > 0.005, `effects at 70% are heard (peak ${fx.toFixed(3)})`);
    await set(p, 'volume', 0.5);
    await (device ? p.tap('#closeDoorsBtn') : p.click('#closeDoorsBtn'));
    await p.waitForSelector('#screen-summary:not([hidden])', { timeout: 20000 });
    await (device ? p.tap('#nextBtn') : p.click('#nextBtn')); await enabled(p);
    await p.waitForTimeout(350);
    await (device ? p.tap('#closeDoorsBtn') : p.click('#closeDoorsBtn'));
    const down = [];
    for (let i = 0; i < 10; i++) { down.push(await p.evaluate(() => Mixer.levels().fade)); await p.waitForTimeout(100); }
    check(down.every((v, i) => !i || v <= down[i - 1] + 1e-6) && down[down.length - 1] < 0.01, `Close Doors during the fade-in fades down smoothly (${down.map((v) => v.toFixed(2)).join(' ')})`);
    await p.waitForSelector('#screen-summary:not([hidden])', { timeout: 20000 });
    const pausedNow = await p.evaluate(() => [document.getElementById('music').paused, Math.round(performance.now())]);
    await p.waitForTimeout(700);
    const pausedLater = await p.evaluate(() => document.getElementById('music').paused);
    log(`  ${label}: paused at the recap ${JSON.stringify(pausedNow)}, 0.7 s later ${pausedLater}; mixer calls ${JSON.stringify(await p.evaluate(() => __calls))}`);
    check(pausedNow[0] || pausedLater, 'and the music is paused');
    await p.screenshot({ path: `out/${label.replace(/[^a-z0-9]+/gi, '-')}-recap.png` });
    await p.context().close();

    // no Web Audio
    p = await open('window.AudioContext = undefined; window.webkitAudioContext = undefined;');
    await tap(p); await enabled(p);
    await p.waitForTimeout(1500);
    const v = await p.evaluate(() => document.getElementById('music').volume);
    check(Math.abs(v - 0.5) < 0.01, `no Web Audio: the element fades in to the chosen volume (${v})`);
    await p.context().close();
  } catch (e) { bad++; log(`✗ ${label}: crashed: ${e.message.split('\n')[0]}`); }
  check(errors.length === 0, `no page errors ${errors.length ? JSON.stringify(errors.slice(0, 3)) : ''}`);
  log(`${label}: ${n} passed, ${bad} failed`);
  fs.appendFileSync('out/results.txt', lines.join('\n') + '\n');
  await browser.close();
})();
