/*
 * Tests for the climb's sounds (js/sound.js): the classic floor blips, which
 * soften on a fast climb; each zone has a short sting, and a new one cuts
 * off the last.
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
test('the floor blips are the classic ones: a pitch per floor, repeating every 12 floors', () => {
  const sfx = makeSfx();
  const freqs = [];
  for (const floor of [1, 2, 13]) { const before = sfx.notes.length; sfx.Sfx.blip(floor); freqs.push(sfx.notes[before].freq); sfx.advance(300); }
  assert.deepEqual(freqs, [370, 410, 370]);
});

test('blips on a fast climb get quieter, down to half (they can\'t pile up)', () => {
  const sfx = makeSfx();
  const vols = [];
  for (let floor = 1; floor <= 40; floor++) { const before = sfx.notes.length; sfx.Sfx.blip(floor); if (sfx.notes.length > before) vols.push(sfx.notes[before].vol); sfx.advance(50); }
  assert.ok(Math.abs(vols[0] - 0.028) < 1e-6 && Math.abs(Math.min(...vols) - 0.014) < 1e-6, `${vols[0]} → ${Math.min(...vols)}`);
});

test('each zone has a short sting (Offices to Spirit Realm, its choir and harp quicker on the fast replay), and a new one cuts off the last', () => {
  const sfx = makeSfx();
  for (let tier = 1; tier <= 6; tier++) {
    const before = sfx.notes.length;
    sfx.Sfx.sting(tier);
    const made = sfx.notes.slice(before);
    assert.ok(made.length > 0, `zone ${tier}`);
    const end = Math.max(...made.map((m) => m.end));
    assert.ok(end <= (tier === 6 ? 2 : 1.6), `zone ${tier} lasts ${end.toFixed(2)} s`);   // (the Spirit Realm's choir swells a little longer)
  }
  // the Spirit Realm's on the fast replay: a quick version
  const quickFrom = sfx.notes.length;
  sfx.Sfx.sting(6, { quick: true });
  const quick = sfx.notes.slice(quickFrom);
  assert.ok(quick.length > 0 && Math.max(...quick.map((m) => m.end)) <= 0.8, 'quick choir and harp');
  const before = sfx.notes.length;
  sfx.Sfx.sting(2);
  const piano = sfx.notes.slice(before);
  sfx.Sfx.sting(3);
  assert.ok(piano.every((n) => n.stopped), 'the waltz flourish is cut off by the helicopter');
});

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
