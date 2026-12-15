/*
 * Tests for the building moving to the music (js/elevator.js with js/beat.js):
 * the rider and speakers follow the real beat, harder when it's louder; notes
 * come out on the beats; reduced motion keeps everything still but the light;
 * without Web Audio it's the old steady clock; when the song stops it settles.
 * Run them with:   node tests/vibe.test.js
 *
 * The elevator runs in a sandbox with a canvas that writes down what it's
 * asked to draw, a stand-in Beat (so the music state is set by the test), and
 * drawAvatar replaced by a spy that remembers how the rider was asked to dance.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (err) { failed++; console.log(`✗ ${name}\n    ${err.message}`); }
}

function recordingCanvas() {
  const calls = [];
  const ctx = new Proxy({ fillStyle: '#000000', globalAlpha: 1 }, {
    get: (t, k) => {
      if (k === 'fillRect') return (x, y, w, h) => calls.push({ x, y, w, h, c: t.fillStyle, a: t.globalAlpha });
      return k in t ? t[k] : () => {};
    },
    set: (t, k, v) => { t[k] = v; return true; },
  });
  return { canvas: { width: 300, height: 200, getContext: () => ctx }, calls };
}

function makeBuilding({ reduceMotion = false, webAudio = true } = {}) {
  let frame = null;
  let now = 0;
  const beat = { source: webAudio ? 'music' : 'clock', presence: 0, level: 0, bass: 0, beat: 0, bar: 0, pulse: 0, bands: new Float32Array(7), locked: false };
  const sandbox = {
    console, Number, String, Array, Object, Set, Map, JSON, Float32Array, Int16Array, Uint8Array, Float64Array,
    performance: { now: () => now },
    requestAnimationFrame: (fn) => { frame = fn; return 1; },
    matchMedia: () => ({ matches: reduceMotion }),
    Beat: { update: () => beat },
    randoms: 0,
  };
  sandbox.Math = Object.create(Math, { random: { value: () => { sandbox.randoms++; return Math.random(); } } });
  vm.createContext(sandbox);
  for (const file of ['config.js', 'avatar.js', 'spirit.js', 'elevator.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8'), sandbox, { filename: file });
  }
  const poses = [];
  sandbox.drawAvatar = (rect, opts) => poses.push({ pose: opts.pose, beat: opts.beat, bar: opts.bar, intensity: opts.intensity });
  const { canvas, calls } = recordingCanvas();
  const vibes = [];
  const elevator = vm.runInContext('createElevator', sandbox)(canvas, { onVibe: (v) => vibes.push({ real: v.real, on: v.on, hurry: v.hurry }) });
  elevator.resize(300, 200);
  // Run for `seconds` at 60 frames a second (the building draws about 30 of them);
  // `drawn` keeps what the last drawn frame drew.
  const drawn = [];
  const run = (seconds, each) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      if (each) each(now / 1000);
      calls.length = 0;
      now += 1000 / 60;
      frame(now);
      if (calls.length) { drawn.length = 0; drawn.push(...calls); }
    }
  };
  return { elevator, beat, poses, calls: drawn, vibes, run, sandbox };
}
const last = (a) => a[a.length - 1];
// The speaker cones (inside the car, the 2- or 4-pixel-wide rects in cone colours)
const cones = (calls) => calls.filter((c) => c.h === 2 && (c.w === 2 || c.w === 4) && /^#(6a6a6a|d8d8d8|ffffff|[89a-f][0-9a-f]{5})$/i.test(c.c) && c.y > 100 && c.y < 160);

test('with the music: the rider dances to its beat and bar, harder when it is louder', () => {
  const { elevator, beat, poses, run } = makeBuilding();
  elevator.setMusic(true);
  Object.assign(beat, { presence: 1, level: 0.2, beat: 0.1, bar: 7, pulse: 0.9 });
  run(0.5);
  const quiet = last(poses);
  assert.equal(quiet.pose, 'vibe');
  assert.equal(quiet.beat, 0.1);
  assert.equal(quiet.bar, 7);
  Object.assign(beat, { level: 1 });
  run(0.2);
  const loud = last(poses);
  assert.ok(loud.intensity > quiet.intensity + 0.4, `${quiet.intensity} → ${loud.intensity}`);
  assert.ok(loud.intensity > 0.9);
});

test('with the music: the speaker cones pump on the beat, pushed right out on a loud one', () => {
  const { elevator, beat, calls, run } = makeBuilding();
  elevator.setMusic(true);
  Object.assign(beat, { presence: 1, level: 1, pulse: 1 });
  run(0.2);
  const big = cones(calls);
  assert.ok(big.some((c) => c.w === 4), 'pushed out');
  Object.assign(beat, { pulse: 0 });
  run(0.2);
  assert.ok(cones(calls).every((c) => c.w === 2), 'at rest between beats');
});

test('reduced motion: the rider stands still and the cones never grow; only their colour follows the beat', () => {
  const { elevator, beat, poses, calls, run } = makeBuilding({ reduceMotion: true });
  elevator.setMusic(true);
  const colours = new Set();
  for (const [pulse, level, bar] of [[1, 1, 3], [0, 0.5, 4], [0.8, 0.9, 5], [0.2, 0.1, 6]]) {
    Object.assign(beat, { presence: 1, pulse, level, bar, beat: 1 - pulse });
    run(0.1);
    assert.equal(last(poses).pose, 'stand');
    assert.ok(cones(calls).every((c) => c.w === 2), 'never pushed out');
    cones(calls).forEach((c) => colours.add(c.c));
  }
  assert.ok(colours.size > 1, 'the cones still light up');
});

test('notes come out on the beats: one a beat, two when loud, every other beat when quiet', () => {
  // each new note uses Math.random five times (and nothing else in the building does, with music)
  const measure = (level) => {
    const { elevator, beat, run, sandbox } = makeBuilding();
    elevator.setMusic(true);
    Object.assign(beat, { presence: 1, level, pulse: 0, bar: 0 });
    run(0.3);
    sandbox.randoms = 0;
    for (let b = 1; b <= 8; b++) { beat.bar = b; run(1 / 15); }
    return sandbox.randoms / 5;
  };
  assert.equal(measure(0.5), 8, 'normal: one a beat');
  assert.equal(measure(0.9), 16, 'loud: two a beat');
  assert.equal(measure(0.1), 4, 'quiet: every other beat');
});

test('without Web Audio: the old steady clock, exactly as before', () => {
  const { elevator, poses, vibes, run } = makeBuilding({ webAudio: false });
  elevator.setMusic(true);
  run(1);
  const p = last(poses);
  assert.equal(p.pose, 'vibe');
  assert.equal(p.intensity, 0.5, 'the usual moves');
  assert.ok(vibes.every((v) => !v.real));
});

test('when the music stops, the building settles as the song fades instead of stopping dead', () => {
  const { elevator, beat, poses, vibes, run } = makeBuilding();
  elevator.setMusic(true);
  Object.assign(beat, { presence: 1, level: 0.8, bar: 3 });
  run(0.5);
  elevator.setMusic(false);
  // the tracker's presence falls over the fade
  run(0.9, (t) => { beat.presence = Math.max(0, beat.presence - 1 / 60 / 0.8); });
  const on = vibes.map((v) => v.on);
  const falling = on.slice(-25);
  assert.ok(falling.some((v) => v > 0.2 && v < 0.9), 'fades');
  assert.ok(last(on) < 0.05);
  run(0.3);
  assert.equal(last(poses).pose, 'stand');
  // and it won't jump back up if the tracker's presence wobbles after the song
  beat.presence = 0.8;
  run(0.2);
  assert.ok(last(vibes).on < 0.05);
});

test('the last five seconds: the lights turn (and stay) red-amber, then settle back after', () => {
  const { elevator, vibes, run } = makeBuilding();
  elevator.setMusic(true);
  run(0.2);
  elevator.setHurry(true);
  run(0.6);
  assert.equal(last(vibes).hurry, 1);
  elevator.setHurry(false);
  run(0.8);
  assert.equal(last(vibes).hurry, 0);
});

test('no music: no music state at all (the building as it always was)', () => {
  const { beat, poses, vibes, run } = makeBuilding();
  Object.assign(beat, { presence: 0 });
  run(0.5);
  assert.equal(last(poses).pose, 'stand');
  assert.ok(vibes.every((v) => v.on === 0 && v.hurry === 0));
});

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
