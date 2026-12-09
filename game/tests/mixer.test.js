/*
 * Tests for the sound mix (js/mixer.js) that don't need a browser: the
 * loudness nudge, and the fallback for browsers without Web Audio (the
 * <audio> element's own volume, with stepped fades).
 * Run them with:   node tests/mixer.test.js
 * (The Web Audio side is checked in a real browser: see tools/README.md.)
 */
const assert = require('node:assert/strict');

// No Web Audio here: the mixer must fall back to the element's volume.
global.window = {};
global.navigator = {};
global.performance = { now: () => Date.now() };
const { Mixer, MIX } = require('../js/mixer.js');

let passed = 0;
let failed = 0;
const queue = [];
function test(name, fn) { queue.push([name, fn]); }

test('songs are nudged toward the target, never more than −6 dB down or +3 dB up', () => {
  assert.equal(MIX.minNudgeDb, -6);
  assert.equal(MIX.maxNudgeDb, 3);
  assert.equal(Mixer.nudgeFor(MIX.targetDb), 0);
  assert.equal(Mixer.nudgeFor(MIX.targetDb + 2), -2);   // a bit loud: down 2
  assert.equal(Mixer.nudgeFor(MIX.targetDb - 2), 2);    // a bit quiet: up 2
  assert.equal(Mixer.nudgeFor(-4), -6);                  // very loud: only down 6
  assert.equal(Mixer.nudgeFor(-40), 3);                  // very quiet: only up 3
});

test('fades are about 1.2 s in and 0.8 s out', () => {
  assert.equal(MIX.fadeIn, 1.2);
  assert.equal(MIX.fadeOut, 0.8);
});

test('without Web Audio: the element volume follows the music slider', () => {
  const el = { volume: 1 };
  assert.equal(Mixer.attachMusic(el), false);
  assert.equal(Mixer.musicRouted(), false);
  assert.equal(Mixer.effectsInput(), null, 'no effects channel, so effects stay silent');
  Mixer.setMusicVolume(0.4);
  assert.equal(el.volume, 0.4);
  Mixer.setMusicVolume(0);
  assert.equal(el.volume, 0);
  Mixer.setMusicVolume(0.5);
  assert.equal(el.volume, 0.5);
});

test('without Web Audio: a song fades in from silence to the slider volume, and fades out', async () => {
  const el = { volume: 1 };
  Mixer.attachMusic(el);
  Mixer.setMusicVolume(0.5);
  Mixer.startSong();
  assert.equal(el.volume, 0, 'starts silent');
  await new Promise((r) => setTimeout(r, 600));
  assert.ok(el.volume > 0.1 && el.volume < 0.45, `halfway: ${el.volume}`);
  await new Promise((r) => setTimeout(r, 900));
  assert.ok(Math.abs(el.volume - 0.5) < 1e-9, `full: ${el.volume}`);
  let paused = false;
  Mixer.fadeOutSong(() => { paused = true; });
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(el.volume, 0);
  assert.equal(paused, true);
});

test('a new song cancels the last song’s fade-out, so it isn’t paused', async () => {
  const el = { volume: 1 };
  Mixer.attachMusic(el);
  let paused = false;
  Mixer.fadeOutSong(() => { paused = true; });
  await new Promise((r) => setTimeout(r, 200));
  Mixer.startSong();
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(paused, false);
  assert.ok(Math.abs(el.volume - 0.5) < 1e-9);
});

(async () => {
  for (const [name, fn] of queue) {
    try { await fn(); passed++; } catch (err) { failed++; console.log(`✗ ${name}\n    ${err.message}`); }
  }
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
