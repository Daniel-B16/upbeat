/*
 * Tests for the Spirit Realm, floor 150 and up (js/spirit.js and how js/elevator.js
 * draws it): its palette and sky bands with their dither, accents that show on the
 * pale sky (never white or mint), open air with no walls and no stars, the realm
 * hidden behind its veil until a ride first crosses into it, the arrival (streaks
 * only on the approach, one flash, a quick one on the fast replay, a fade with
 * reduced motion), album covers that load safely or are left out, every moving
 * part inside its live box, and the lobby keeping the old look.
 * Run them with:   node tests/spirit.test.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const S = require('../js/spirit.js');

let passed = 0;
let failed = 0;
const tests = [];
function test(name, fn) { tests.push([name, fn]); }   // (run one after another at the end: some wait for pictures)

// ---------- spirit.js ----------
test('the palette: pearl, peach, rose, lilac, gold, the old mint, and soft lilac for outlines', () => {
  const { pearl, peach, rose, lilac, gold, mint, line } = S.SPIRIT;
  assert.deepEqual([pearl, peach, rose, lilac, gold, mint, line], ['#fff8ec', '#ffe2c6', '#ffb3cf', '#cdb8ff', '#ffd66b', '#b8fff0', '#9a88d0']);
  assert.equal(S.SPIRIT_BANDS[0][0], '#cdb8ff', 'lilac at the top');
  assert.equal(S.SPIRIT_BANDS[S.SPIRIT_BANDS.length - 1][0], '#fff0cf', 'pale gold at the bottom');
});

test('any colour turns into a gold, rose or lilac accent: never white or mint', () => {
  for (const c of ['#ffffff', '#b8fff0', '#9ff5d6', '#4ff0ff', '#8fd8ff', '#ffb466', '#ff7f90', '#ffd85a', '#000000', 'nonsense']) {
    const a = S.spiritAccent(c);
    assert.ok(S.SPIRIT_ACCENTS.includes(a), `${c} → ${a}`);
  }
  assert.equal(S.spiritAccent('#ff7f90'), S.SPIRIT.roseDeep);
  assert.equal(S.spiritAccent('#ffd85a'), S.SPIRIT.goldDeep);
  assert.equal(S.spiritAccent('#9ff5d6'), S.SPIRIT.lilacDeep);
});

test('a layer of sky: stepped bands top to bottom, a checkered dither where two meet, a cloud bank under it, every pixel painted', () => {
  const W = 40;
  const px = new Map();
  S.paintSpiritLayer((x, y, w, h, c) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i >= 0 && i < W) px.set(`${i},${j}`, c); }, W, 0);
  for (let y = 0; y < S.SPIRIT_LAYER; y++) for (let x = 0; x < W; x++) assert.ok(px.has(`${x},${y}`), `a hole at ${x},${y}`);
  let y = 0;
  for (let i = 0; i < S.SPIRIT_BANDS.length - 1; i++) {
    y += S.SPIRIT_BANDS[i][1];
    const [above, below] = [S.SPIRIT_BANDS[i][0], S.SPIRIT_BANDS[i + 1][0]];
    const rowA = [...Array(W)].map((_, x) => px.get(`${x},${y - 1}`));
    const rowB = [...Array(W)].map((_, x) => px.get(`${x},${y}`));
    assert.ok(rowA.every((c, x) => c === (x % 2 ? above : below)), 'checkered above the edge');
    assert.ok(rowB.every((c, x) => c === (x % 2 ? below : above)), 'and below it, in the opposite order (a checkerboard, not stripes)');
  }
});

// ---------- the building ----------
function recordingCanvas() {
  const calls = [];
  const images = [];
  const ctx = new Proxy({ fillStyle: '#000000', globalAlpha: 1 }, {
    get: (t, k) => {
      if (k === 'fillRect') return (x, y, w, h) => calls.push({ x, y, w, h, c: t.fillStyle, a: t.globalAlpha });
      if (k === 'drawImage') return (img, ...args) => images.push({ img, args });
      return k in t ? t[k] : () => {};
    },
    set: (t, k, v) => { t[k] = v; return true; },
  });
  return { canvas: { width: 300, height: 200, getContext: () => ctx }, calls, images };
}
// Offscreen pictures that accept drawing (so the floors are recorded and pictures kept, as in a browser).
// A picture can be made to refuse being read back (as a canvas with a foreign picture in it would).
let refuseReadBack = false;
class FakeCanvas {
  constructor(w, h) { this.width = w; this.height = h; }
  getContext() {
    return new Proxy({}, {
      get: (t, k) => (k === 'getImageData' ? () => { if (refuseReadBack) throw new Error('SecurityError'); return { data: [0, 0, 0, 0] }; } : k in t ? t[k] : () => {}),
      set: (t, k, v) => { t[k] = v; return true; },
    });
  }
}
// Pictures (album covers) that load, or fail, when their src is set
class FakeImage {
  set src(url) { this._src = url; setImmediate(() => (url.includes('fail') ? this.onerror && this.onerror() : this.onload && this.onload())); }
  get src() { return this._src; }
}

function makeBuilding({ reduceMotion = false, width = 197, height = 152, offscreen = true } = {}) {
  let frame = null;
  let now = 0;
  const beat = { source: 'music', presence: 0, level: 0, bass: 0, beat: 0, bar: 0, pulse: 0, bands: new Float32Array(7), locked: false };
  let seed = 7;
  const sandbox = {
    console, Number, String, Array, Object, Set, Map, JSON, Float32Array, Uint8Array, Error,
    Math: Object.create(Math, { random: { value: () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; } } }),
    performance: { now: () => now },
    requestAnimationFrame: (fn) => { frame = fn; return 1; },
    matchMedia: () => ({ matches: reduceMotion }),
    Beat: { update: () => beat },
    Image: FakeImage,
  };
  if (offscreen) sandbox.OffscreenCanvas = FakeCanvas;
  vm.createContext(sandbox);
  for (const file of ['config.js', 'avatar.js', 'residents.js', 'spirit.js', 'elevator.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8'), sandbox, { filename: file });
  const { canvas, calls, images } = recordingCanvas();
  const elevator = vm.runInContext('createElevator', sandbox)(canvas, {});
  elevator.resize(width, height);
  const drawn = [];
  const pictures = [];
  const run = (seconds, each) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      if (each) each(now / 1000);
      calls.length = 0; images.length = 0;
      now += 1000 / 60;
      frame(now);
      if (calls.length || images.length) { drawn.length = 0; drawn.push(...calls); pictures.length = 0; pictures.push(...images); }
    }
  };
  const arrive = (floor, fast = true) => { elevator.goTo(floor, fast); for (let i = 0; i < 900 && (i < 2 || elevator.isMoving()); i++) run(1 / 60); };
  return { elevator, beat, calls: drawn, pictures, run, arrive, W: width, H: height };
}
const BASE_Y = (H) => Math.round(H * 0.76);
const colours = (calls) => new Set(calls.map((c) => c.c));

test('open air: the Spirit Realm\'s floors have no walls (the old violet is gone) and its sky\'s bands are behind them', () => {
  const b = makeBuilding({ offscreen: false });
  b.arrive(175);
  b.run(0.2);
  const used = colours(b.calls);
  assert.ok(!used.has('#241540') && !used.has('#1c1033'), 'no violet walls');
  for (const [band] of S.SPIRIT_BANDS) assert.ok(used.has(band), `the ${band} band`);
  assert.ok(used.has(S.SPIRIT.plate), 'soft lilac number plates');
});

test('no stars up there: nothing white in the sky, and the speakers\' notes, a right answer\'s notes, the equalizer and the fireflies are gold, rose or lilac', () => {
  const b = makeBuilding({ offscreen: false });
  b.arrive(175);
  b.elevator.setMusic(true);
  Object.assign(b.beat, { presence: 1, level: 0.9, pulse: 1, beat: 0.05, bar: 3, bands: new Float32Array([0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3]) });
  b.elevator.cheer('#ffffff', 5);
  b.elevator.cheer('#9ff5d6', 3);
  b.run(0.6);
  const st = b.elevator.spiritState();
  assert.ok(st.notes.length > 0, 'notes came out');
  assert.ok(st.notes.every((c) => S.SPIRIT_ACCENTS.includes(c)), JSON.stringify(st.notes));
  // outside the car, nothing pure white or mint is drawn in a frame of the realm (decor may use the palette's mint)
  const carX = Math.round(b.W / 2 - 20) + 5;
  const carTop = BASE_Y(b.H) - 25;
  const outside = b.calls.filter((c) => !(c.x >= carX - 4 && c.x < carX + 34 && c.y >= carTop - 12 && c.y < BASE_Y(b.H) + 2));
  assert.ok(!outside.some((c) => c.c === '#ffffff'), 'no white');
  // the equalizer bars on the roof: accents only
  const eq = b.calls.filter((c) => c.w === 1 && c.x >= carX + 10 && c.x < carX + 20 && c.y < carTop - 1 && c.y > carTop - 8 && c.h >= 1 && c.h <= 5 && c.a === 1);
  assert.ok(eq.length >= 5 && eq.every((c) => S.SPIRIT_ACCENTS.includes(c.c)), JSON.stringify(eq.map((c) => c.c)));
});

test('notes still out from below the realm take its colours as the car goes up into it', () => {
  const b = makeBuilding({ offscreen: false });
  b.arrive(148);
  b.elevator.cheer('#ffffff', 5);   // (a right answer's notes come out while the doors are open)
  b.run(0.05);
  const below = b.elevator.spiritState().notes;
  assert.ok(below.some((c) => !S.SPIRIT_ACCENTS.includes(c)), `the Orbital Deck's own colours below it: ${JSON.stringify(below)}`);
  b.elevator.closeDoors(); b.run(0.6);
  b.elevator.goTo(151, true);
  for (let i = 0; i < 300 && !b.elevator.spiritState().done; i++) b.run(1 / 60);
  b.run(0.05);
  const st = b.elevator.spiritState();
  assert.ok(st.done && st.notes.length > 0, `crossed with ${st.notes.length} notes still out`);
  assert.ok(st.notes.every((c) => S.SPIRIT_ACCENTS.includes(c)), JSON.stringify(st.notes));
});

test('before a ride first crosses into it, the realm is veiled: dark, with stars, behind a shimmering veil', () => {
  const b = makeBuilding({ offscreen: false });
  b.arrive(147);
  b.run(0.2);
  const top = b.calls.filter((c) => c.y < 20);
  assert.ok(top.some((c) => c.c === '#05050f' && c.w >= b.W), 'dark up there');
  assert.ok(!colours(b.calls).has(S.SPIRIT_BANDS[1][0]) && !colours(b.calls).has(S.SPIRIT_BANDS[2][0]), 'no sky bands yet');
  assert.ok(b.calls.some((c) => c.c === S.SPIRIT.pearl && c.w === b.W && c.h === 3), 'the veil');
});

test('the arrival: streaks only on the way up to it, one flash as the car goes through, then light; not again that ride', () => {
  const b = makeBuilding({ offscreen: false });
  b.arrive(140);
  b.elevator.closeDoors(); b.run(0.6);
  // a climb that stops short of it: no streaks
  b.elevator.goTo(148);
  let streaks = 0;
  b.run(3, () => { streaks += b.calls.filter((c) => c.c === '#cfe4ff').length; });
  assert.equal(streaks, 0, 'no streaks when the climb stops below it');
  // a climb across it
  b.elevator.goTo(160);
  let approach = 0;
  let light = [];
  for (let i = 0; i < 400; i++) {
    b.run(1 / 60);
    const st = b.elevator.spiritState();
    if (!st.done) approach += b.calls.filter((c) => c.c === '#cfe4ff').length;
    const flash = b.calls.filter((c) => c.c === S.SPIRIT.pearl && c.x === 0 && c.y === 0 && c.w === b.W && c.h === b.H);
    light.push(flash.length ? flash[0].a : 0);
  }
  const st = b.elevator.spiritState();
  assert.ok(st.done && !st.quick);
  assert.ok(approach > 20, `${approach} streak pieces on the approach`);
  const peak = Math.max(...light);
  assert.ok(peak > 0.5 && peak <= 0.72, `a soft flash: peak ${peak}`);
  // never a strobe: once it starts falling it never rises again
  const fromPeak = light.slice(light.indexOf(peak));
  assert.ok(fromPeak.every((a, i) => i === 0 || a <= fromPeak[i - 1] + 1e-9), 'one swell, then down');
  assert.ok(colours(b.calls).has(S.SPIRIT_BANDS[0][0]) || colours(b.calls).has(S.SPIRIT_BANDS[2][0]), 'the light sky now');
  const at = st.at;
  b.elevator.goTo(170); b.run(2);
  assert.equal(b.elevator.spiritState().at, at, 'no second flash this ride');
  b.elevator.reset(); b.run(0.1);
  assert.equal(b.elevator.spiritState().done, false, 'a new ride: veiled again');
});

test('the fast replay: a quick flash (shorter, softer)', () => {
  const b = makeBuilding({ offscreen: false });
  b.elevator.goTo(172, true);
  const light = [];
  for (let i = 0; i < 300; i++) {
    b.run(1 / 60);
    const flash = b.calls.filter((c) => c.c === S.SPIRIT.pearl && c.x === 0 && c.y === 0 && c.w === b.W && c.h === b.H);
    light.push(flash.length ? flash[0].a : 0);
  }
  const st = b.elevator.spiritState();
  assert.ok(st.done && st.quick);
  assert.ok(b.elevator.climbingFast());
  const peak = Math.max(...light);
  const lit = light.filter((a) => a > 0.02).length;
  assert.ok(peak <= 0.5 && peak > 0.3, `peak ${peak}`);
  assert.ok(lit / 60 < 0.6, `${(lit / 60).toFixed(2)} s of light`);
});

test('reduced motion: no streaks and no flash, the realm fades in from dark', () => {
  const b = makeBuilding({ offscreen: false, reduceMotion: true });
  b.elevator.goTo(160);
  let streaks = 0;
  let flashes = 0;
  const fades = [];
  for (let i = 0; i < 200; i++) {
    b.run(1 / 60);
    streaks += b.calls.filter((c) => c.c === '#cfe4ff').length;
    flashes += b.calls.filter((c) => c.c === S.SPIRIT.pearl && c.x === 0 && c.y === 0 && c.w === b.W && c.h === b.H).length;
    if (b.elevator.spiritState().done) {
      const f = b.calls.find((c) => c.c === '#05050f' && c.w === b.W && c.y === -8);
      fades.push(f ? f.a : 0);
    }
  }
  assert.equal(streaks, 0);
  assert.equal(flashes, 0);
  assert.ok(fades[0] > 0.9 && fades[fades.length - 1] === 0, `${fades[0]} … ${fades[fades.length - 1]}`);
  assert.ok(fades.every((a, i) => i === 0 || a <= fades[i - 1] + 1e-9), 'it only ever gets lighter');
});

test('album covers: each song\'s floats in the sky once it loads (as a CORS image); one that fails, or can\'t be read back, is left out', async () => {
  const b = makeBuilding();
  b.arrive(170);
  b.elevator.addCover('https://is1-ssl.mzstatic.com/image/x/300x300bb.jpg');
  b.elevator.addCover('https://art.test/fail/300x300bb.jpg');
  await new Promise((r) => setImmediate(r));
  refuseReadBack = true;
  b.elevator.addCover('https://art.test/foreign/300x300bb.jpg');
  await new Promise((r) => setImmediate(r));
  refuseReadBack = false;
  assert.deepEqual([...b.elevator.spiritState().covers], [true, false, false]);
  b.run(0.2);
  assert.equal(b.pictures.filter((p) => p.img instanceof FakeCanvas && p.img.width === 10).length, 1, 'one cover drawn');
  for (let i = 0; i < 8; i++) b.elevator.addCover(`https://art.test/${i}/300x300bb.jpg`);
  assert.equal(b.elevator.spiritState().covers.length, 5, 'one per song: five at most');
  b.elevator.reset();
  assert.equal(b.elevator.spiritState().covers.length, 0, 'a new ride starts with none');
});

test('every moving part up there stays inside its live box (fireflies, harp strings, records, song spirits, the ghost)', () => {
  for (const [W, H] of [[150, 110], [197, 152], [300, 200]]) {
    const b = makeBuilding({ width: W, height: H });
    b.arrive(150);
    b.run(0.1);
    b.arrive(158);
    b.run(0.1);
    const times = Array.from({ length: 240 }, (_, i) => i * 0.0531);
    const states = [{}, { real: true, on: 1, level: 1, pulse: 1, beat: 0.1, bar: 3 }, { real: true, on: 0.4, level: 0.2, beat: 0.6, bar: 4, hurry: 1 }, { real: false, on: 1 }];
    const problems = b.elevator.checkLiveBoxes(times, states);
    assert.equal(problems.length, 0, `${W}x${H}: ${JSON.stringify(problems.slice(0, 2))}`);
  }
});

// ---------- the lobby keeps the old look ----------
test('the lobby keeps the Spirit Realm\'s old colours (its own copy); the other zones share the building\'s', () => {
  const sandbox = { console, Math, Number, String, Array, Object, Set, Map, JSON, performance: { now: () => 0 }, requestAnimationFrame: () => 1 };
  vm.createContext(sandbox);
  for (const file of ['config.js', 'avatar.js', 'spirit.js', 'elevator.js', 'receptionist.js', 'talk.js', 'lobby.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8'), sandbox, { filename: file });
  const { LOBBY_PALETTES, PALETTES } = vm.runInContext('({ LOBBY_PALETTES, PALETTES })', sandbox);
  assert.equal(LOBBY_PALETTES[6].wall, '#241540');
  assert.equal(LOBBY_PALETTES[6].digit, '#b8fff0');
  assert.notEqual(PALETTES[6].wall, '#241540');
  for (let t = 0; t < 6; t++) assert.equal(LOBBY_PALETTES[t], PALETTES[t]);
});

(async () => {
  for (const [name, fn] of tests) {
    try { await fn(); passed++; console.log(`✓ ${name}`); } catch (err) { failed++; console.log(`✗ ${name}\n    ${err.message}`); }
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exitCode = 1;
})();
