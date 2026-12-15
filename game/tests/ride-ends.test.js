/*
 * Tests for the start, the recap and the end of a ride:
 *   the loading arrival (elevator.js callDown/callReady): the car comes down
 *   the shaft to the ground floor while the songs load, never keeping them waiting;
 *   the recap's cover (cover.js: its main colour, readable accents, the
 *   spinning record) and Apple's bigger artwork (itunes.js);
 *   the end of a ride in the lobby it reached (talk.js arrivalTalk, lobby.js
 *   arrive({ riderOut })), and the recap's soft music settings (mixer.js MIX).
 * The rest (the reveal's look, the music, the final screen) is checked in real
 * browsers: see tools/README.md.
 * Run them with:   node tests/ride-ends.test.js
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
const js = (file) => fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8');

// ---------- the loading arrival ----------
function fakeCanvas() {
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  return { width: 300, height: 200, getContext: () => ctx };
}
function makeElevator({ reduceMotion = false } = {}) {
  let frame = null;
  let now = 0;
  const heard = { down: [], arrive: [], doors: [] };
  const sandbox = {
    console, Math, Number, String, Array, Object, Set, Map, JSON,
    performance: { now: () => now },
    requestAnimationFrame: (fn) => { frame = fn; return 1; },
    matchMedia: () => ({ matches: reduceMotion }),
  };
  vm.createContext(sandbox);
  for (const file of ['config.js', 'avatar.js', 'spirit.js', 'elevator.js']) vm.runInContext(js(file), sandbox, { filename: file });
  const elevator = vm.runInContext('createElevator', sandbox)(fakeCanvas(), {
    onPassDown: (f) => heard.down.push(f),
    onArrive: (f) => heard.arrive.push(f),
    onDoors: (open) => heard.doors.push(open),
  });
  elevator.resize(300, 200);
  const run = (seconds) => { for (let i = 0; i < Math.round(seconds * 60); i++) { now += 1000 / 60; frame(now); } };
  return { elevator, run, heard };
}

test('loading: the car starts a few floors up, doors shut, and comes down to wait a few floors up', () => {
  const { elevator, run, heard } = makeElevator();
  elevator.reset();
  elevator.callDown();
  const D = elevator.DESCENT;
  assert.equal(elevator.descending().floor, D.from);
  assert.equal(elevator.doorsShut(), true);
  run(1);
  assert.ok(elevator.descending().floor < D.from && elevator.descending().floor > D.wait, 'on its way down');
  run(10);   // a slow load: it waits there, doors shut, for as long as it takes
  assert.equal(elevator.descending().floor, D.wait);
  assert.equal(elevator.descending().ready, false);
  assert.equal(elevator.doorsShut(), true);
  assert.deepEqual(Array.from(heard.down), [7, 6, 5, 4, 3].filter((f) => f < D.from && f >= D.wait), 'the floors it passed, counting down');
  assert.deepEqual(Array.from(heard.arrive), [], 'no ding yet');
});

test('the songs are in: on down to the ground floor quickly, a ding, and the doors open', () => {
  const { elevator, run, heard } = makeElevator();
  elevator.callDown();
  run(6);
  let opened = 0;
  elevator.callReady(() => opened++);
  let t = 0;
  while (elevator.descending() && t < 3) { run(0.05); t += 0.05; }
  assert.ok(t <= 0.8, `from the wait floor in ${t.toFixed(2)} s`);
  assert.deepEqual(Array.from(heard.arrive), [0], 'one ding, on the ground floor');
  assert.deepEqual(Array.from(heard.down).slice(-2), [2, 1]);
  run(1);
  assert.equal(elevator.doorsShut(), false);
  assert.equal(opened, 1, 'and then the round can carry on');
  assert.ok(heard.doors.includes(true), 'the doors open (with their sound)');
});

test('a quick load: ready before it reaches the wait floor, it carries straight on (never waiting)', () => {
  const { elevator, run, heard } = makeElevator();
  elevator.callDown();
  run(0.2);
  elevator.callReady();
  let t = 0;
  while (elevator.descending() && t < 3) { run(0.05); t += 0.05; }
  assert.ok(t <= 1.0, `arrived ${t.toFixed(2)} s after the songs were in`);
  assert.deepEqual(Array.from(heard.arrive), [0]);
});

test('the doors stay shut until the car is down, even if the song asks for them sooner', () => {
  const { elevator, run } = makeElevator();
  elevator.callDown();
  run(0.3);
  elevator.callReady();
  elevator.openDoors();   // (the music started before the car got down)
  run(0.1);
  assert.equal(elevator.doorsShut(), true);
  run(2);
  assert.equal(elevator.doorsShut(), false);
});

test('reduced motion: the car is simply on the ground floor, doors shut, and opens when the songs are in', () => {
  const { elevator, run, heard } = makeElevator({ reduceMotion: true });
  elevator.callDown();
  assert.equal(elevator.descending().floor, 0);
  run(2);
  assert.equal(elevator.doorsShut(), true);
  elevator.callReady();
  run(1);
  assert.equal(elevator.descending(), null);
  assert.equal(elevator.doorsShut(), false);
  assert.deepEqual(Array.from(heard.arrive), [0]);
  assert.deepEqual(Array.from(heard.down), []);
});

test('a loading error (reset) leaves no descent behind; a climb still works after', () => {
  const { elevator, run, heard } = makeElevator();
  elevator.callDown();
  run(0.5);
  elevator.reset();
  assert.equal(elevator.descending(), null);
  elevator.goTo(5);
  run(5);
  assert.deepEqual(Array.from(heard.arrive), [5]);
});

// ---------- the recap's cover ----------
const { Cover, RECORD_FRAMES } = require('../js/cover.js');
const pixels = (parts) => {   // [[rgb, count], ...] → RGBA
  const out = [];
  for (const [rgb, n, a = 255] of parts) for (let i = 0; i < n; i++) out.push(rgb[0], rgb[1], rgb[2], a);
  return out;
};

test('the main colour: what covers the most of it (colourful counting a little more), averaged', () => {
  assert.deepEqual(Array.from(Cover.mainColour(pixels([[[250, 110, 20], 300], [[230, 20, 150], 200], [[0, 220, 230], 76]]))), [250, 110, 20]);
  // a splash of colour beats a slightly bigger patch of grey…
  assert.deepEqual(Array.from(Cover.mainColour(pixels([[[128, 128, 128], 260], [[20, 90, 220], 200]]))), [20, 90, 220]);
  // …but not a much bigger one
  assert.deepEqual(Array.from(Cover.mainColour(pixels([[[128, 128, 128], 500], [[20, 90, 220], 150]]))), [128, 128, 128]);
  // close shades count together (and are averaged)
  assert.deepEqual(Array.from(Cover.mainColour(pixels([[[200, 40, 40], 100], [[210, 50, 50], 100], [[30, 30, 200], 150]]))), [205, 45, 45]);
  // see-through pixels don't count; nothing at all: null
  assert.deepEqual(Array.from(Cover.mainColour(pixels([[[0, 255, 0], 900, 0], [[255, 0, 0], 10]]))), [255, 0, 0]);
  assert.equal(Cover.mainColour([]), null);
});

test('the panel in the cover\'s colour stays readable: any colour, every zone\'s panel', () => {
  const panels = ['#2e2620', '#d6cba8', '#5e1823', '#1e3a56', '#28163a', '#07071a', '#1e1238'];
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const colours = [[0, 0, 0], [255, 255, 255], [128, 128, 128], [255, 0, 0], [0, 0, 255], [255, 255, 0], [118, 118, 118]];
  for (let i = 0; i < 300; i++) colours.push([rnd() * 255, rnd() * 255, rnd() * 255].map(Math.round));
  for (const colour of colours) {
    for (const panel of panels) {
      const t = Cover.tint(colour, panel);
      assert.equal(t.cover, Cover.hex(colour), 'the border: the cover\'s own colour');
      const button = Cover.contrast(Cover.parse(t.accent), Cover.parse(t.onAccent));
      const words = Cover.contrast(Cover.parse(t.accentText), Cover.parse(panel));
      assert.ok(button >= 4.5, `button ${t.accent}/${t.onAccent}: ${button.toFixed(2)}`);
      assert.ok(words >= 4.5, `text ${t.accentText} on ${panel}: ${words.toFixed(2)}`);
    }
  }
  assert.deepEqual(Cover.parse('rgb(46, 38, 32)'), [46, 38, 32]);
  assert.deepEqual(Cover.parse('#fff'), [255, 255, 255]);
});

function imageCanvas() {
  let data = null;
  let w = 0;
  const canvas = {
    width: 0, height: 0,
    getContext: () => ({
      createImageData: (cw, ch) => { w = cw; return { data: new Uint8ClampedArray(cw * ch * 4), width: cw, height: ch }; },
      putImageData: (img) => { data = img.data; },
    }),
  };
  return { canvas, px: (x, y) => Array.from(data.slice((y * w + x) * 4, (y * w + x) * 4 + 4)) };
}

test('the record: pixel art in 16 frames; only its label turns; the hole and the corners see through', () => {
  const { canvas, px } = imageCanvas();
  const size = 40;
  Cover.drawRecord(canvas, size, '#ff6e14');
  assert.equal(RECORD_FRAMES, 16);
  assert.equal(canvas.width, size);
  assert.equal(canvas.height, size * RECORD_FRAMES);
  const c = (size - 1) / 2;
  const RL = size * 0.21;
  let labelChanges = 0;
  for (let f = 1; f < RECORD_FRAMES; f++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const a = px(x, y);
        const b = px(x, f * size + y);
        const d = Math.hypot(x - c, y - c);
        if (d >= RL) assert.deepEqual(b, a, `the grooves and shine stay put (${x},${y}, frame ${f})`);
        else if (a.join() !== b.join()) labelChanges++;
      }
    }
  }
  assert.ok(labelChanges > 30, 'the label turns');
  assert.equal(px(0, 0)[3], 0, 'outside the record: see-through');
  assert.equal(px(Math.round(c), Math.round(c))[3], 0, 'the hole');
  assert.deepEqual(px(Math.round(c + RL - 3), Math.round(c + 0.5)).slice(0, 3).length, 3);
  const label = px(Math.round(c - 1), Math.round(c + RL * 0.6));
  assert.ok([[255, 110, 20], Cover.parse('#b34d0e')].some((rgb) => Math.abs(label[0] - rgb[0]) < 80), 'the label in the cover\'s colour');
});

test('Apple\'s artwork: 600×600 for the recap, with 300×300 to fall back on', () => {
  const scripts = [];
  const sandbox = {
    console, Math, Number, String, Array, Object, Set, Map, Promise, JSON, Date, setTimeout: () => 0, clearTimeout: () => {},
    CONFIG: { store: 'us' },
    document: { createElement: () => ({ remove() {} }), head: { appendChild: (s) => scripts.push(s) } },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${js('itunes.js')}\nthis.ITunes = ITunes;`, sandbox, { filename: 'itunes.js' });
  const song = { id: 'x', itunesId: 42, title: 'X', artists: [{ name: 'Y' }] };
  const found = sandbox.ITunes.findPreview(song);
  const cb = /callback=([\w]+)/.exec(scripts[0].src)[1];
  sandbox[cb]({ results: [{ trackId: 42, previewUrl: 'https://p/x.m4a', artworkUrl100: 'https://is1.mzstatic.com/image/thumb/a/100x100bb.jpg', trackViewUrl: 'https://m' }] });
  return found.then((p) => {
    assert.equal(p.artwork, 'https://is1.mzstatic.com/image/thumb/a/600x600bb.jpg');
    assert.equal(p.artworkSmall, 'https://is1.mzstatic.com/image/thumb/a/300x300bb.jpg');
  });
});

// ---------- the end of a ride ----------
const { arrivalTalk, ARRIVAL, TALK } = require('../js/talk.js');

test('the receptionist greets the ride: the floor and their lobby; a Daily upgrade, or just visiting', () => {
  assert.equal(ARRIVAL.length, TALK.length, 'one for each receptionist');
  const first = () => 0;
  assert.deepEqual(arrivalTalk(4, 87, 'upgrade', first), ['Floor 87. Welcome to', 'the Penthouse Suites.', 'This is your lobby now. Very good.']);
  assert.deepEqual(arrivalTalk(2, 40, 'visiting', first), ['Floor 40! Welcome to', 'the Grand Hotel.', 'Just visiting? Do enjoy your stay.']);
  assert.deepEqual(arrivalTalk(0, 0, '', first), ['The ground floor! Welcome to the', 'Condemned Lobby. Mind the rats.']);
  assert.ok(arrivalTalk(5, 120, 'upgrade', first).every((l) => l === l.toUpperCase()), 'the robot in capitals');
  for (let t = 0; t < ARRIVAL.length; t++) {
    for (const floor of [0, 7, 1234]) {
      for (const how of ['upgrade', 'visiting', '']) {
        for (const r of [0, 0.99]) {
          const say = arrivalTalk(t, floor, how, () => r);
          assert.equal(say.length, how ? 3 : 2);
          for (const line of say) assert.ok(line.length <= 40, `${line} (${line.length})`);
        }
      }
    }
  }
});

test('the lobby at the end of a ride (reduced motion): the rider is already out', () => {
  const sandbox = { console, Math, Number, String, Array, Object, Set, Map, JSON, Float32Array, performance: { now: () => 0 },
    requestAnimationFrame: () => 1, setTimeout: () => 0, clearTimeout: () => {}, matchMedia: () => ({ matches: false }) };
  vm.createContext(sandbox);
  for (const file of ['config.js', 'avatar.js', 'spirit.js', 'elevator.js', 'receptionist.js', 'lobby.js']) vm.runInContext(js(file), sandbox, { filename: file });
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const lobby = vm.runInContext('createLobby', sandbox)({ width: 0, height: 0, style: {}, getContext: () => ctx }, {});
  lobby.layout(800, 600, 4, { cx: 400, floorY: 480, doorH: 56, sign: true, top: 8 });
  lobby.arrive();
  assert.equal(lobby.riderSettled(), false, 'normally they step out');
  lobby.arrive({ riderOut: true });
  assert.equal(lobby.riderSettled(), true);
});

test('the recap\'s soft music: about a quarter of the music volume, in over a second, out over half', () => {
  const sandbox = { console, Math, Number, Object, Array, Float32Array, window: {}, navigator: {}, performance: { now: () => 0 }, setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {} };
  vm.createContext(sandbox);
  vm.runInContext(`${js('mixer.js')}\nthis.MIX = MIX;`, sandbox);
  const { MIX } = sandbox;
  assert.equal(MIX.recapLevel, 0.25);
  assert.equal(MIX.recapIn, 1);
  assert.equal(MIX.recapOut, 0.5);
});

// (the artwork test is asynchronous)
setTimeout(() => {
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}, 50);
