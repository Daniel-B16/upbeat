/*
 * Tests for the climb's sounds (js/sound.js): the floor blips play a rising
 * C major tune that ends on B so the ding's C resolves it, stays in hearing
 * range on any climb, still rises on a fast replay; the lit buttons going
 * dark ring C major chord tones; each zone has a short sting, and a new one
 * cuts off the last.
 * Run them with:   node tests/sound.test.js
 *
 * sound.js makes its notes with Web Audio, so the test gives it a pretend
 * audio context that writes down every oscillator: its pitch, start, length, level.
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

function makeSfx() {
  let now = 10000;        // performance.now(), ms
  const notes = [];       // every oscillator: { freq, start, end, vol, stopped }
  const param = (rec, key) => ({
    value: 0,
    setValueAtTime(v) { if (rec && key && rec[key] === undefined) rec[key] = v; },
    exponentialRampToValueAtTime(v) { if (rec && key === 'vol0') rec.vol = Math.max(rec.vol || 0, v); },
    linearRampToValueAtTime() {},
  });
  const node = () => ({ connect: (n) => n, disconnect() {} });
  const ctx = {
    currentTime: 0,
    sampleRate: 48000,
    createOscillator() {
      const rec = { };
      // its level: the loudest its gain is set to (the gain is connected after it's set)
      Object.defineProperty(rec, 'vol', { enumerable: true, get: () => (rec.gainNode ? rec.gainNode.__max : 0) });
      const osc = { ...node(), type: 'sine', frequency: param(rec, 'freq'), start(t) { rec.start = t; }, set onended(fn) {} };
      osc.stop = (t) => { if (rec.end === undefined) rec.end = t; else rec.stopped = true; };
      osc.connect = (n) => { if ('__max' in n) rec.gainNode = n; else n.__from = rec; return n; };
      notes.push(rec);
      return osc;
    },
    createGain() {
      const g = { ...node(), __max: 0 };
      g.gain = { ...param(), exponentialRampToValueAtTime(v) { g.__max = Math.max(g.__max, v); }, setValueAtTime() {} };
      g.connect = (n) => n;
      return g;
    },
    // a filter between an oscillator and its gain passes the oscillator on
    createBiquadFilter() { const f = { ...node(), type: '', Q: param(), frequency: param() }; f.connect = (n) => { if (f.__from && '__max' in n) f.__from.gainNode = n; return n; }; return f; },
    createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n) }),
    createBufferSource() { return { ...node(), connect: (n) => n, start() {}, stop() {}, set onended(fn) {} }; },
  };
  // the filter passes on to the gain: let an oscillator reach its gain through it
  const sandbox = {
    console, Math, Number, Array, Object, Set, Map, Float32Array,
    performance: { now: () => now },
    Mixer: { unlock: () => ctx, effectsVolume: () => 0.7, effectsInput: () => node() },
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'sound.js'), 'utf8') + '\nthis.Sfx = Sfx;', sandbox, { filename: 'sound.js' });
  const Sfx = sandbox.Sfx;
  Sfx.init();
  return { Sfx, notes, advance: (ms) => { now += ms; }, at: () => now };
}

// The note a blip plays: the pitch class of its loudest part (0 = C … 11 = B)
const pitchClass = (f) => ((Math.round(12 * Math.log2(f / 261.63)) % 12) + 12) % 12;
const C_MAJOR = [0, 2, 4, 5, 7, 9, 11];
// Each blip is a few octaves of one note; group the oscillators made in one call.
function blips(sfx, calls) {
  const out = [];
  for (const [floor, target, wait] of calls) {
    const before = sfx.notes.length;
    sfx.Sfx.blip(floor, { target });
    const made = sfx.notes.slice(before);
    if (made.length) {
      const loudest = made.reduce((a, b) => ((b.vol || 0) > (a.vol || 0) ? b : a));
      out.push({ floor, pcs: [...new Set(made.map((m) => pitchClass(m.freq)))], loud: loudest.freq, freqs: made.map((m) => m.freq), level: Math.sqrt(made.reduce((a, m) => a + m.vol * m.vol, 0)) });
    }
    sfx.advance(wait);
  }
  return out;
}
// A climb from `from` to `to` at the elevator's speeds (fast: the replay)
function climb(from, to, fast = false) {
  const calls = [];
  let at = from;
  let last = from;
  while (at < to) {
    const speed = Math.min(fast ? 90 : 18, 2.5 + (to - at) * 1.2);
    at = Math.min(to, at + speed / 60);
    const whole = Math.floor(at + 1e-6);
    while (last < whole) { last++; calls.push([last, to, 0]); }
    if (calls.length) calls[calls.length - 1][2] += 1000 / 60;
  }
  return calls;
}
// how many scale steps from one note to the next, taking the short way round (−3…+3)
const step = (a, b) => { let d = C_MAJOR.indexOf(b) - C_MAJOR.indexOf(a); if (d > 3) d -= 7; if (d < -3) d += 7; return d; };

test('a small climb: each floor the next note up C major, the floor you stop on is B (the ding resolves it to C)', () => {
  const sfx = makeSfx();
  const played = blips(sfx, climb(5, 9));
  assert.equal(played.length, 4);
  for (const b of played) { assert.equal(b.pcs.length, 1, 'one note in a few octaves'); assert.ok(C_MAJOR.includes(b.pcs[0])); }
  assert.deepEqual(played.map((b) => b.pcs[0]), [5, 7, 9, 11]);   // F G A B
});

test('a big climb (0 → 55): one step up per floor all the way, ending on B, never out of hearing range', () => {
  const sfx = makeSfx();
  const played = blips(sfx, climb(0, 55));
  assert.equal(played.length, 55, 'every floor blips at the normal speed');
  for (let i = 1; i < played.length; i++) assert.equal(step(played[i - 1].pcs[0], played[i].pcs[0]), 1, `floor ${played[i].floor}`);
  assert.equal(played[played.length - 1].pcs[0], 11);
  const all = played.flatMap((b) => b.freqs);
  assert.ok(Math.min(...all) > 120 && Math.max(...all) < 4200, `${Math.min(...all)}–${Math.max(...all)} Hz`);
  const loud = played.map((b) => b.loud);
  assert.ok(Math.max(...loud) < 1000 && Math.min(...loud) > 240, `loudest part ${Math.min(...loud)}–${Math.max(...loud)} Hz`);
  assert.ok(loud[loud.length - 1] > loud[loud.length - 16] * 1.5, 'brighter over the last floors');
});

test('the fast replay (0 → 90 at 90 floors a second): still one step up per blip, ending on B', () => {
  const sfx = makeSfx();
  const played = blips(sfx, climb(0, 90, true));
  assert.ok(played.length >= 25 && played.length < 90, `${played.length} blips (the 45 ms guard skips floors)`);
  let catchUps = 0;
  for (let i = 1; i < played.length; i++) { const d = step(played[i - 1].pcs[0], played[i].pcs[0]); assert.ok(d >= 0 && d <= 2, `floor ${played[i].floor}: ${d}`); if (d !== 1) catchUps++; }
  assert.ok(catchUps <= 3, `at most three skipped or repeated notes where it slows down (${catchUps})`);
  assert.equal(played[played.length - 1].pcs[0], 11);
});

test('blips on a fast climb get quieter, down to half (they can\'t pile up)', () => {
  const sfx = makeSfx();
  const played = blips(sfx, climb(0, 90, true));
  const levels = played.map((b) => b.level);
  assert.ok(Math.abs(levels[0] - 0.028) < 0.001, `a blip is as loud as before (${levels[0]})`);
  assert.ok(levels.every((v) => v <= 0.0281), 'never louder');
  assert.ok(Math.abs(Math.min(...levels) - 0.014) < 0.001, `down to half in the rush (${Math.min(...levels)})`);
});

test('the lit buttons going dark ring up a C major chord: C, E, G, C…', () => {
  const sfx = makeSfx();
  const pcs = [];
  for (let i = 0; i < 5; i++) { const before = sfx.notes.length; sfx.Sfx.lightOff(); pcs.push(pitchClass(sfx.notes[before].freq)); sfx.advance(300); }
  assert.deepEqual(pcs, [0, 4, 7, 0, 4]);
});

test('each zone has a short sting (Offices to Spirit Realm), and a new one cuts off the last', () => {
  const sfx = makeSfx();
  for (let tier = 1; tier <= 6; tier++) {
    const before = sfx.notes.length;
    sfx.Sfx.sting(tier);
    const made = sfx.notes.slice(before);
    assert.ok(made.length > 0, `zone ${tier}`);
    const end = Math.max(...made.map((m) => m.end));
    assert.ok(end <= 1.6, `zone ${tier} lasts ${end.toFixed(2)} s`);
  }
  const before = sfx.notes.length;
  sfx.Sfx.sting(2);
  const piano = sfx.notes.slice(before);
  sfx.Sfx.sting(3);
  assert.ok(piano.every((n) => n.stopped), 'the waltz flourish is cut off by the helicopter');
});

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
