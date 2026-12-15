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

function makeSfx({ source, effects = 0.7, random } = {}) {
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
      const osc = { ...node(), frequency: param(rec, 'freq'), start(t) { rec.start = t; }, set onended(fn) {} };
      Object.defineProperty(osc, 'type', { get: () => rec.type || 'sine', set: (v) => { rec.type = v; } });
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
    console, Math: random ? Object.assign(Object.create(Math), { random }) : Math, Number, Array, Object, Set, Map, Float32Array,
    performance: { now: () => now },
    Mixer: { unlock: () => ctx, effectsVolume: () => effects, effectsInput: () => node() },
  };
  vm.createContext(sandbox);
  vm.runInContext((source || fs.readFileSync(path.join(__dirname, '..', 'js', 'sound.js'), 'utf8')) + '\nthis.Sfx = Sfx;', sandbox, { filename: 'sound.js' });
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

// ---------- the Spirit Realm: the lobby and the ride's sounds ----------
// The sounds sound.js made before these changes (the last commit), to check the other zones' are untouched.
const before = (() => { try { return require('node:child_process').execSync('git show HEAD:js/sound.js', { cwd: path.join(__dirname, '..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { return null; } })();
const seeded = () => { let x = 7; return () => { x = (x * 16807) % 2147483647; return x / 2147483647; }; };
const played = (sfx, fn) => { const from = sfx.notes.length; fn(sfx.Sfx); return sfx.notes.slice(from).map((n) => ({ freq: n.freq, start: n.start, end: n.end, vol: n.vol, type: n.type })); };

test('the other zones\' dings, desk bells, voices and right-answer bells are exactly what they were', () => {
  if (!before || !before.includes('const Sfx')) { console.log('  (skipped: no earlier sound.js to compare with)'); return; }
  for (let tier = 0; tier <= 5; tier++) {
    const now = makeSfx({ random: seeded() });
    const old = makeSfx({ source: before, random: seeded() });
    for (const [name, fn] of [['ding', (S) => S.ding(tier)], ['bell', (S) => S.lobby('bell', tier)], ['voice', (S) => S.lobby('voice', tier)],
      ['chime', (S) => { S.chime('small', 0, tier); S.chime('medium', 3, tier, 0.2); S.chime('big', 6, tier, 0.4); }]]) {
      assert.deepEqual(played(now, fn), played(old, fn), `zone ${tier}: the ${name}`);
    }
  }
});

test('arriving in the Spirit Realm: a soft chord strummed on a harp (plucked triangles, low to high), not the bell with its shimmer', () => {
  const sfx = makeSfx();
  const notes = played(sfx, (S) => S.ding(6));
  assert.ok(!notes.some((n) => n.type === 'square'), 'no bell');
  const strings = notes.filter((n) => n.type === 'triangle').sort((a, b) => a.start - b.start);
  assert.ok(strings.length >= 5, `${strings.length} strings`);
  for (let i = 1; i < strings.length; i++) {
    assert.ok(strings[i].freq > strings[i - 1].freq, 'strummed upward');
    const gap = strings[i].start - strings[i - 1].start;
    assert.ok(gap >= 0.025 && gap <= 0.07, `a strum, not a block chord (${gap.toFixed(3)} s apart)`);
  }
  assert.ok(Math.max(...notes.map((n) => n.end)) < 2.5, 'about two seconds');
  assert.ok(Math.max(...notes.map((n) => n.vol)) <= 0.035, 'soft');
});

test('the Spirit Realm\'s desk bell is a crystal chime (pure sines with a glass\'s overtones, a second chime a fifth up); the ghost\'s voice is airy and soft', () => {
  const sfx = makeSfx({ random: seeded() });
  const bell = played(sfx, (S) => S.lobby('bell', 6));
  assert.ok(bell.length >= 5 && bell.every((n) => n.type === 'sine'), JSON.stringify(bell.map((n) => n.type)));
  const f = Math.min(...bell.map((n) => n.freq));
  assert.ok(bell.some((n) => Math.abs(n.freq / f - 2.32) < 0.01), 'a glass overtone');
  assert.ok(bell.some((n) => Math.abs(n.freq / f - 1.5) < 0.01 && n.start > 0.1), 'a second chime, a fifth up');
  assert.ok(Math.max(...bell.map((n) => n.end)) > 1.5, 'it rings');
  const voice = played(sfx, (S) => S.lobby('voice', 6));
  assert.equal(voice.length, 1);
  assert.equal(voice[0].type, 'sine');
  assert.ok(voice[0].vol <= 0.015, `soft (${voice[0].vol})`);
  // (and softer than the ghost's old voice, a 0.022 sine)
});

test('the ringing chord: each right answer in a Spirit Realm song adds its note (at most five, in an open stack of fifths), quietly; other zones get none', () => {
  const sfx = makeSfx();
  const ring = (S) => Array.from(S.padNotes());   // (a plain array of this realm)
  played(sfx, (S) => S.chime('small', 0, 5));
  assert.deepEqual(ring(sfx.Sfx), [], 'not in the Orbital Deck');
  const added = [];
  for (let step = 0; step < 7; step++) added.push(played(sfx, (S) => S.chime(step % 3 ? 'small' : 'big', step, 6, 0.1)));
  assert.deepEqual(ring(sfx.Sfx).sort(), [0, 1, 2, 3, 4], 'all five scale steps, once each');
  const pad = added.flat().filter((n) => n.end === undefined);   // the chord's notes ring on (no end yet)
  assert.equal(pad.length, 10, 'five notes, two sines each');
  assert.ok(pad.every((n) => n.type === 'sine'), 'pure sines');
  const notes = [...new Set(pad.map((n) => Math.round(12 * Math.log2(n.freq / 440) + 69)))].sort((a, b) => a - b);
  assert.deepEqual(notes, [60, 67, 74, 81, 88], 'C4 G4 D5 A5 E6: no two closer than a fifth');
  // each note a fraction of a right-answer bell, and all five together quieter than one bell
  // (a note is two sines through one gain: about that gain's level, RMS); the higher ones softer
  const bellLevel = Math.max(...added[1].filter((n) => n.end !== undefined).map((n) => n.vol));
  for (const n of pad) assert.ok(n.vol <= bellLevel * 0.3, `${n.vol} vs a bell's ${bellLevel}`);
  const voices = [...new Set(pad.map((n) => n.vol))];
  const chord = Math.sqrt(voices.reduce((a, v) => a + v * v, 0));
  assert.ok(chord < (bellLevel / Math.SQRT2) * 0.8, `the whole chord ${chord.toFixed(4)} vs a bell ${(bellLevel / Math.SQRT2).toFixed(4)} (RMS)`);
  const levelOf = (midi) => Math.max(...pad.filter((n) => Math.round(12 * Math.log2(n.freq / 440) + 69) === midi).map((n) => n.vol));
  assert.ok(levelOf(88) < levelOf(60), 'the top softer than the bottom');
  // the 6th and 7th answers repeat scale steps already ringing: nothing new
  assert.equal(added[5].filter((n) => n.end === undefined).length + added[6].filter((n) => n.end === undefined).length, 0);
});

test('the ringing chord fades away with the music at the end of the song, and stops for a new song; with effects off there is none', () => {
  const sfx = makeSfx();
  played(sfx, (S) => { S.chime('small', 0, 6); S.chime('small', 1, 6); });
  const pad = sfx.notes.filter((n) => n.end === undefined);
  assert.equal(pad.length, 4);
  sfx.Sfx.padMuffle(0.45);
  assert.ok(pad.every((n) => n.end === undefined), 'dipping as the doors shut doesn\'t stop it');
  sfx.Sfx.padFade(3.2);   // the music fades over a 3.2 s climb
  assert.ok(pad.every((n) => Math.abs(n.end - 3.3) < 0.01), `gone as the fade ends: ${pad.map((n) => n.end)}`);
  assert.deepEqual(Array.from(sfx.Sfx.padNotes()), []);
  // a new chord, stopped quickly when the next song starts
  played(sfx, (S) => S.chime('small', 2, 6));
  const next = sfx.notes.filter((n) => n.end === undefined);
  sfx.Sfx.padStop();
  assert.ok(next.length === 2 && next.every((n) => n.end <= 0.4), 'stopped');
  const off = makeSfx({ effects: 0 });
  played(off, (S) => { S.chime('big', 0, 6); S.ding(6); S.lobby('bell', 6); });
  assert.equal(off.notes.length, 0, 'silent with effects at 0');
  assert.deepEqual(Array.from(off.Sfx.padNotes()), []);
});

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
