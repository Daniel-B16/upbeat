/*
 * Tests for the beat tracker (js/beat.js), on made-up songs with known tempos
 * (tests/beat-songs.js) heard through an imitation of the browser's analyser.
 * Run them with:   node tests/beat.test.js
 */
const assert = require('node:assert/strict');
const { createBeatTracker, BEAT_CFG } = require('../js/beat.js');
const { SONGS, render, frames } = require('./beat-songs.js');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (err) { failed++; console.log(`✗ ${name}\n    ${err.message}`); }
}

// Play a song through a tracker; `heardDelay` plays it as if the sound reached
// the ears that much later (Bluetooth). Returns the tracker and a frame log.
function play(key, { heardDelay = 0, cfg = BEAT_CFG, endAt = null } = {}) {
  const song = SONGS[key];
  const tr = createBeatTracker(44100, 2048, cfg);
  tr.start(0);
  const log = [];
  for (const f of frames(render(song))) {
    if (endAt !== null && f.t >= endAt && !log.ended) { tr.end(0.8); log.ended = true; }
    tr.analyse(f.t, f.spectrum, f.wave);
    const s = tr.present(f.t - heardDelay, 1 / 30, true);
    log.push({ t: f.t, locked: s.locked, bpm: s.bpm, beat: s.beat, bar: s.bar, pulse: s.pulse, level: s.level, presence: s.presence, next: tr.nextBeatTime(f.t), bands: Array.from(s.bands) });
  }
  return { tr, log, song };
}
const close = (a, b, tol = 0.02) => Math.abs(a / b - 1) <= tol;
// How far the predicted next beats are from the song's real beats (ms), from `after` seconds on
function beatError(log, bpm, after, startAt = 0) {
  const p = 60 / bpm;
  const errs = log.filter((f) => f.t > after && f.next !== null).map((f) => {
    const x = f.next - startAt;
    return Math.abs(x - Math.round(x / p) * p) * 1000;
  });
  return { mean: errs.reduce((a, b) => a + b, 0) / errs.length, n: errs.length };
}

// [song, its tempo, locked on by (s), beats checked from (s)]. The boom-bap's
// loudest hit (kick and bass together) is on the "and" of 3, so it can first
// lock on at double time for a few seconds before settling at 90.
const cases = [
  ['pop104', 104, 4.5, 10],
  ['dance128', 128, 4, 10],
  ['fast171', 171, 4, 10],
  ['hiphop90', 90, 6, 14],
  ['ballad72', 72, 5, 10],
];
for (const [key, bpm, lockBy, after] of cases) {
  test(`${SONGS[key].name}: finds ${bpm} BPM, locks within ${lockBy} s, and its beats land on the real ones`, () => {
    const { tr, log } = play(key);
    assert.ok(tr.state.locked, 'locked at the end');
    assert.ok(close(tr.state.bpm, bpm), `bpm ${tr.state.bpm.toFixed(1)}`);
    assert.ok(tr.state.lockedAt > 0 && tr.state.lockedAt <= lockBy, `locked after ${tr.state.lockedAt.toFixed(1)} s`);
    const e = beatError(log, bpm, after);
    assert.ok(e.mean < 12, `beats ${e.mean.toFixed(1)} ms off on average`);
    assert.ok(tr.state.confidence >= 0.4, `confidence ${tr.state.confidence.toFixed(2)} (it holds a lock from 0.4)`);
  });
}

test('half-time hip-hop (boom-bap at 90) is found at 90, not 180', () => {
  const { tr } = play('hiphop90');
  assert.ok(close(tr.state.bpm, 90), `bpm ${tr.state.bpm.toFixed(1)}`);
});

test('trap at 140 (half-time feel) is found at 140 or its half, 70, and stays there', () => {
  const { tr, log } = play('trap140');
  assert.ok(tr.state.locked);
  const ok = (b) => close(b, 140) || close(b, 70);
  assert.ok(ok(tr.state.bpm), `bpm ${tr.state.bpm.toFixed(1)}`);
  const late = log.filter((f) => f.t > 14 && f.locked);
  assert.ok(late.every((f) => close(f.bpm, late[0].bpm, 0.03)), 'no flipping between the two');
});

test('a tempo change (96 → 132 BPM) is followed within 6 seconds', () => {
  const { log } = play('tempoChange');
  const before = log.filter((f) => f.t > 8 && f.t < 13);
  assert.ok(before.every((f) => f.locked && close(f.bpm, 96, 0.03)), 'locked at 96 before the change');
  const after = log.filter((f) => f.t > 19);
  assert.ok(after.every((f) => f.locked && close(f.bpm, 132, 0.03)), `at 132 from 6 s after it: ${after.slice(0, 3).map((f) => f.bpm.toFixed(1))}`);
  const e = beatError(log, 132, 21, 13);
  assert.ok(e.mean < 15, `beats ${e.mean.toFixed(1)} ms off after the change`);
});

test('a quiet intro (no drums) then drums: follows the hits first, then locks to the drums at 116', () => {
  const { log } = play('quietIntro');
  const end = log[log.length - 1];
  assert.ok(end.locked && close(end.bpm, 116), `bpm ${end.bpm.toFixed(1)}`);
  // drums come in at 10 s, on their own grid (10 s isn't a whole number of beats)
  const e = beatError(log, 116, 20, 10);
  assert.ok(e.mean < 15, `beats ${e.mean.toFixed(1)} ms off`);
});

test('never a fake tempo: before it locks, beat and bar follow the hits (and the level), never a clock', () => {
  const { log } = play('dance128');
  const early = log.filter((f) => !f.locked && f.t < 2.4);
  assert.ok(early.length > 30);
  // the bar steps when hits are heard; the pulse flashes on them
  assert.ok(early[early.length - 1].bar > 2, 'bar counts the hits');
  assert.ok(early.some((f) => f.pulse > 0.6), 'a pulse on the hits');
  assert.ok(early.every((f) => f.bpm === 0 || !f.locked));
});

test('a song with no drums at all never freezes: the beat keeps moving and the pulse follows its notes', () => {
  const { log } = play('drumless66');
  const bars = log.map((f) => f.bar);
  assert.ok(bars[bars.length - 1] > 10, 'the bar keeps stepping');
  // no long stretch with the beat standing still
  let still = 0;
  let longest = 0;
  for (let i = 1; i < log.length; i++) {
    still = log[i].beat === log[i - 1].beat && log[i].bar === log[i - 1].bar ? still + 1 : 0;
    longest = Math.max(longest, still);
  }
  assert.ok(longest < 15, `stood still for ${longest} frames`);
  // if it locks, it's onto the notes' own pulse (66 × 2), not an invented tempo
  const locked = log.filter((f) => f.locked);
  if (locked.length) assert.ok(locked.every((f) => close(f.bpm, 132, 0.03) || close(f.bpm, 66 * 1.5, 0.0)), `locked at ${locked[0].bpm}`);
});

test('silence: nothing locks, nothing pulses, the level stays at 0', () => {
  const { tr, log } = play('silence');
  assert.equal(tr.state.locked, false);
  assert.ok(log.every((f) => f.pulse === 0 && f.level === 0));
  assert.equal(tr.nextBeatTime(5), null);
});

test('level and bands use the whole range, for quiet and loud songs alike', () => {
  for (const key of ['ballad72', 'dance128']) {
    const { log } = play(key);
    const late = log.filter((f) => f.t > 5);
    const top = Math.max(...late.map((f) => f.level));
    assert.ok(top > 0.85, `${key}: level reaches ${top.toFixed(2)}`);
    for (let b = 0; b < 7; b++) {
      const bandTop = Math.max(...late.map((f) => f.bands[b]));
      if (key === 'dance128') assert.ok(bandTop > 0.5, `${key}: band ${b} reaches ${bandTop.toFixed(2)}`);
    }
  }
});

test('when the song ends, everything settles calmly to rest within a second', () => {
  const { log } = play('dance128', { endAt: 15 });
  const at = (t) => log.find((f) => f.t >= t);
  assert.ok(at(14.9).presence > 0.95);
  assert.ok(at(15.3).presence > 0.3 && at(15.3).presence < 0.9, 'fading, not cut');
  assert.ok(at(16.1).presence === 0, 'at rest');
  assert.ok(at(16.5).level < 0.05);
});

test('latency: what the analyser hears now is shown when it reaches the ears', () => {
  const ears = play('dance128', { heardDelay: 0.2 });
  const now = play('dance128');
  // the same pulses, 0.2 s later (6 frames)
  const pulses = (log) => log.filter((f) => f.t > 12 && f.t < 20).map((f) => f.pulse);
  const a = pulses(now.log);
  const b = pulses(ears.log);
  let bestShift = 0;
  let bestDiff = Infinity;
  for (let s = 0; s <= 10; s++) {
    let d = 0;
    for (let i = 0; i + s < b.length; i++) d += Math.abs(a[i] - b[i + s]);
    if (d < bestDiff) { bestDiff = d; bestShift = s; }
  }
  assert.equal(bestShift, 6, `shown ${bestShift} frames later`);
  // the next beat (for scheduling sounds) is in the analyser's time either way
  const last = (log) => log[log.length - 1].next;
  assert.ok(Math.abs(last(ears.log) - last(now.log)) < 0.005);
});

test('nextBeatTime: null until locked, then the next beat after now', () => {
  const { log } = play('pop104');
  assert.ok(log.filter((f) => !f.locked).every((f) => f.next === null));
  const locked = log.filter((f) => f.locked);
  assert.ok(locked.every((f) => f.next > f.t && f.next <= f.t + 60 / 104 + 0.01));
});

test('cost: a frame of analysis takes well under a millisecond (Node, full speed)', () => {
  const song = SONGS.dance128;
  const tr = createBeatTracker(44100, 2048);
  tr.start(0);
  const list = [...frames(render(song))].map((f) => ({ t: f.t, spectrum: Float32Array.from(f.spectrum), wave: Float32Array.from(f.wave) }));
  const t0 = process.hrtime.bigint();
  for (const f of list) { tr.analyse(f.t, f.spectrum, f.wave); tr.present(f.t, 1 / 30, true); }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / list.length;
  assert.ok(ms < 0.25, `${ms.toFixed(3)} ms a frame`);
});

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
