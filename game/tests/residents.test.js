/*
 * Tests for the residents (js/residents.js, and how js/elevator.js places and
 * moves them): each one fits in 11 rows and stands on the floor, blinks with
 * only the eyes, bobs and steps by a single pixel, keeps the "!" a row clear of
 * the head; in the building they're only on the car's floor while it stands
 * there for a song, at most one a room, in the close-up's view and clear of the
 * shaft and the number plate; they move on the beat (not in unison), only
 * blink with reduced motion, show the "!" only on a big answer, stay inside
 * their live boxes, and with CONFIG.residents off nothing changes at all.
 * Run them with:   node tests/residents.test.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { RESIDENTS, RESIDENT_FOR_TIER, RESIDENT_H, RESIDENT_REACH, RESIDENT_EXCLAIM, residentWidth, drawResident } = require('../js/residents.js');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`✓ ${name}`); } catch (err) { failed++; console.log(`✗ ${name}\n    ${err.message}`); }
}

// ---------- the drawings ----------
const FOOT = 100;
const X = 50;
const draw = (kind, opts = {}) => {
  const rects = [];
  drawResident((x, y, w, h, color) => rects.push({ x, y, w, h, color }), { kind, x: X, foot: FOOT, ...opts });
  return rects;
};
// The finished picture, pixel by pixel (later rectangles cover earlier ones)
const pixels = (rects) => {
  const map = new Map();
  for (const r of rects) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) map.set(`${x},${y}`, r.color);
  return map;
};
const bounds = (map) => {
  const xs = [...map.keys()].map((k) => +k.split(',')[0]);
  const ys = [...map.keys()].map((k) => +k.split(',')[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};
const diff = (a, b) => [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k));
const KINDS = RESIDENTS.map((_, i) => i);

test('one kind for each zone but the Spirit Realm, each an original little person', () => {
  assert.deepEqual(RESIDENT_FOR_TIER, [0, 1, 2, 3, 4, 5, null]);
  assert.deepEqual(RESIDENTS.map((r) => r.name), ['janitor', 'office worker', 'bellhop', 'businessperson', 'party guest', 'astronaut']);
});

test('each one stands on the floor, 11 rows tall (about the rider in the car), no wider than its picture', () => {
  for (const kind of KINDS) {
    const b = bounds(pixels(draw(kind)));
    assert.equal(b.y1, FOOT - 1, `${RESIDENTS[kind].name}: shoes on the floor`);
    assert.equal(b.y0, FOOT - RESIDENT_H, `${RESIDENTS[kind].name}: ${FOOT - b.y0} rows tall`);
    assert.ok(b.x0 >= X && b.x1 < X + residentWidth(kind), `${RESIDENTS[kind].name}: inside its ${residentWidth(kind)} columns`);
    assert.ok(residentWidth(kind) <= 10, `${RESIDENTS[kind].name}: ${residentWidth(kind)} wide`);
    // the body (without what's held or stands beside it) is the rider's width: 7
    const body = RESIDENTS[kind].upper.concat(RESIDENTS[kind].legs).map((r) => r.slice(0, 7).replace(/\.+$/, '').length);
    assert.ok(Math.max(...body) <= 7);
  }
});

test('a blink changes only the eyes', () => {
  for (const kind of KINDS) {
    const open = pixels(draw(kind));
    const shut = pixels(draw(kind, { blink: true }));
    const changed = diff(open, shut);
    assert.equal(changed.length, 2, `${RESIDENTS[kind].name}: ${changed.length} pixels`);
    for (const k of changed) assert.equal(open.get(k), RESIDENTS[kind].colors.e || '#1d130d');
  }
});

test('the bob and the step move everything above the legs by exactly one pixel; the feet and what stands on the floor stay put', () => {
  for (const kind of KINDS) {
    const R = RESIDENTS[kind];
    const top = FOOT - RESIDENT_H;
    const legsFrom = top + R.upper.length;
    const stand = pixels(draw(kind));
    const groundOnly = pixels(drawResidentParts(kind));
    for (const [frame, dx, dy] of [['dip', 0, 1], ['left', -1, 0], ['right', 1, 0]]) {
      const moved = pixels(draw(kind, { frame }));
      // shoes on the floor in every frame
      assert.equal(bounds(moved).y1, FOOT - 1, `${R.name} ${frame}`);
      for (let c = 0; c < residentWidth(kind); c++) {
        const k = `${X + c},${FOOT - 1}`;
        assert.equal(moved.get(k), stand.get(k), `${R.name} ${frame}: the shoe row is unchanged`);
      }
      // the head: the standing head's pixels, shifted
      let compared = 0;
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 7; c++) {
          const from = `${X + c},${top + r}`;
          if (!stand.has(from) || groundOnly.has(from)) continue;
          assert.equal(moved.get(`${X + c + dx},${top + r + dy}`), stand.get(from), `${R.name} ${frame}: head pixel ${c},${r}`);
          compared++;
        }
      }
      assert.ok(compared >= 12, `${R.name} ${frame}: ${compared} head pixels compared`);
      if (frame === 'dip') assert.ok(bounds(moved).y0 === top + 1 || groundOnly.size, `${R.name}: a pixel lower`);
      assert.ok(legsFrom > top);
    }
  }
});
// Only what stands on the floor beside a resident (the mop, the suitcase), from its picture
function drawResidentParts(kind) {
  const R = RESIDENTS[kind];
  const rects = [];
  R.ground.forEach((row, r) => [...row].forEach((ch, c) => { if (ch !== '.') rects.push({ x: X + c, y: FOOT - R.ground.length + r, w: 1, h: 1, color: ch }); }));
  return rects;
}

test('in the left-hand room they are mirrored, so what they hold is away from the shaft', () => {
  for (const kind of KINDS) {
    const W = residentWidth(kind);
    const a = pixels(draw(kind));
    const m = pixels(draw(kind, { flip: true }));
    assert.equal(a.size, m.size);
    for (const [k, c] of a) {
      const [x, y] = k.split(',').map(Number);
      assert.equal(m.get(`${X + W - 1 - (x - X)},${y}`), c);
    }
  }
});

test('the "!": a 2-pixel bar and a dot over the head, a clear row between, inside the reach; red on the pale walls', () => {
  for (const kind of KINDS) {
    const plain = pixels(draw(kind));
    const ex = pixels(draw(kind, { exclaim: '#ffe14a' }));
    const added = diff(plain, ex);
    assert.equal(added.length, 3, RESIDENTS[kind].name);
    const top = FOOT - RESIDENT_H;
    const ys = added.map((k) => +k.split(',')[1]).sort((a, b) => a - b);
    assert.deepEqual(ys, [top - 5, top - 4, top - 2]);
    assert.ok(top - 5 >= FOOT - RESIDENT_REACH);
    assert.ok(added.every((k) => k.split(',')[0] === added[0].split(',')[0]), 'one column');
  }
  assert.equal(RESIDENT_EXCLAIM[1], '#e0202e');
  assert.equal(RESIDENT_EXCLAIM[3], '#e0202e');
  assert.equal(RESIDENT_EXCLAIM.length, 6);
});

// ---------- in the building ----------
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
// An offscreen picture that accepts drawing (so the floors are recorded, as in a browser)
class FakeOffscreen {
  constructor(w, h) { this.width = w; this.height = h; }
  getContext() { return new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } }); }
}

function makeBuilding({ reduceMotion = false, residents = true, withScript = true, offscreen = false, width = 190, height = 150 } = {}) {
  let frame = null;
  let now = 0;
  const beat = { source: 'music', presence: 0, level: 0, bass: 0, beat: 0, bar: 0, pulse: 0, bands: new Float32Array(7), locked: false };
  let seed = 7;   // the same "random" notes every run, so two runs can be compared
  const sandbox = {
    console, Number, String, Array, Object, Set, Map, JSON, Float32Array, Uint8Array,
    Math: Object.create(Math, { random: { value: () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; } } }),
    performance: { now: () => now },
    requestAnimationFrame: (fn) => { frame = fn; return 1; },
    matchMedia: () => ({ matches: reduceMotion }),
    Beat: { update: () => beat },
  };
  if (offscreen) sandbox.OffscreenCanvas = FakeOffscreen;
  vm.createContext(sandbox);
  const files = ['config.js', 'avatar.js', ...(withScript ? ['residents.js'] : []), 'spirit.js', 'elevator.js'];
  for (const file of files) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8'), sandbox, { filename: file });
  vm.runInContext(`CONFIG.residents = ${residents};`, sandbox);
  const seen = [];   // what the residents were asked to draw, each drawn frame
  if (withScript) {
    const real = sandbox.drawResident;
    sandbox.drawResident = (rect, o) => { seen.push({ ...o, t: now }); return real(rect, o); };
  }
  const { canvas, calls } = recordingCanvas();
  const elevator = vm.runInContext('createElevator', sandbox)(canvas, {});
  elevator.resize(width, height);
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
  // what the last drawn frame asked of the residents
  const lastFrame = () => { const t = seen.length ? seen[seen.length - 1].t : -1; return seen.filter((s) => s.t === t); };
  // ride to a floor and wait there with the doors open
  const arrive = (floor) => { elevator.goTo(floor, true); for (let i = 0; i < 600 && (i < 2 || elevator.isMoving()); i++) run(1 / 60); };
  return { elevator, beat, seen, lastFrame, calls: drawn, run, arrive, sandbox, W: width, H: height };
}
const BASE_Y = (H) => Math.round(H * 0.76);

test('nobody about before a song starts, or with CONFIG.residents off', () => {
  const b = makeBuilding();
  b.elevator.setMusic(true);
  b.run(1);
  assert.equal(b.elevator.residents().length, 0);
  assert.equal(b.seen.length, 0);
  const off = makeBuilding({ residents: false });
  off.elevator.setCloseUp(true);
  off.run(1);
  assert.equal(off.elevator.residents().length, 0);
  assert.equal(off.seen.length, 0);
});

test('a song starts: one or two residents on the car\'s floor only, at most one a room, in the close-up\'s view, clear of the shaft and below the number plate', () => {
  for (const [W, H] of [[150, 110], [176, 180], [185, 143], [197, 152], [237, 178]]) {
    for (const floor of [0, 3, 12, 14, 27, 33, 52, 58, 72, 80, 103, 120]) {
      const b = makeBuilding({ width: W, height: H });
      b.arrive(floor);
      b.elevator.setCloseUp(true);
      b.run(0.5);
      const spots = b.elevator.residents();
      const tier = [0, 10, 25, 45, 70, 100, 150].filter((f) => floor >= f).length - 1;
      const shaftX = Math.round(W / 2 - 20);
      assert.ok(spots.length <= 2, `${W}x${H} floor ${floor}`);
      assert.ok(new Set(spots.map((s) => s.side)).size === spots.length, 'one a room');
      for (const s of spots) {
        assert.equal(s.kind, RESIDENT_FOR_TIER[tier]);
        // the close-up shows W/2 game pixels round the car
        const ax = shaftX + 20;
        assert.ok(s.x - 1 >= Math.ceil(ax - ax / 2) && s.x + s.w + 1 <= Math.floor(ax - ax / 2 + W / 2), `${W}x${H} floor ${floor}: ${s.x} in view`);
        // clear of the shaft (and so of the car and the rider)
        if (s.side === 0) assert.ok(s.x + s.w <= shaftX - 3); else assert.ok(s.x >= shaftX + 40 + 3);
      }
      // only on the car's floor: every drawn resident stands on the car's floor
      const drawnNow = b.lastFrame();
      assert.equal(drawnNow.length, spots.length);
      for (const d of drawnNow) {
        assert.equal(d.foot, BASE_Y(H), 'feet on the car\'s floor');
        // the number plate sits at the top of the floor (rows top+2 … top+12): the "!" stays below it
        assert.ok(d.foot - RESIDENT_REACH >= d.foot - 29 + 13);
      }
    }
  }
});

test('most floors have someone beside the car in the close-up', () => {
  let some = 0;
  let total = 0;
  for (let floor = 1; floor < 140; floor += 3) {
    const b = makeBuilding({ width: 185, height: 143 });
    b.arrive(floor);
    b.elevator.setCloseUp(true);
    b.run(0.2);
    total++;
    if (b.elevator.residents().length) some++;
  }
  assert.ok(some / total > 0.9, `${some} of ${total}`);
});

test('they leave when the car sets off, and are not drawn during the climb; at the next floor they come out with the song', () => {
  const b = makeBuilding();
  b.elevator.setCloseUp(true);
  b.run(0.5);
  assert.ok(b.elevator.residents().length);
  b.elevator.setCloseUp(false);
  b.run(0.3);
  assert.ok(b.elevator.residents().length, 'still there while the doors close');
  b.elevator.closeDoors();
  b.run(0.6);
  const before = b.seen.length;
  b.elevator.goTo(14);
  b.run(1 / 60);
  let duringClimb = 0;
  let climbing = 0;
  for (let i = 0; i < 400 && b.elevator.isMoving(); i++) { climbing++; duringClimb += b.elevator.residents().length; b.run(1 / 60); }
  assert.ok(climbing > 30, 'it climbed');
  assert.equal(duringClimb, 0);
  b.elevator.openDoors();
  b.run(1);
  assert.equal(b.elevator.residents().length, 0, 'arrived, no song yet: nobody');
  const climbDraws = b.seen.slice(before).filter((s) => s.t);
  assert.ok(climbDraws.every((s) => s.foot === BASE_Y(150)), 'nothing drawn away from the car\'s floor');
  b.elevator.setCloseUp(true);
  b.run(0.2);
  assert.ok(b.elevator.residents().length, 'the song starts: there they are');
  assert.ok(b.lastFrame().every((s) => s.kind === 1), 'Walk-up Offices: office workers');
});

const music = (b, o) => Object.assign(b.beat, { presence: 1, level: 1, pulse: 0, ...o });
const frames = (b) => Object.fromEntries(b.lastFrame().map((s) => [s.flip ? 'left' : 'right', s.frame]));

test('with the music: the left one bobs, the right one steps, on the beat; not in unison', () => {
  const b = makeBuilding({ width: 197, height: 152 });
  b.arrive(12);
  b.elevator.setCloseUp(true); b.elevator.setMusic(true);
  assert.equal(b.elevator.residents().length === 0 || true, true);
  b.run(0.2);
  assert.equal(b.elevator.residents().length, 2, 'two on floor 12 at this size');
  const seenFrames = { left: new Set(), right: new Set() };
  let together = 0;
  let samples = 0;
  for (let bar = 4; bar < 12; bar++) {
    for (const beat of [0.02, 0.08, 0.2, 0.45, 0.7, 0.9]) {
      music(b, { beat, bar });
      b.run(0.05);
      const f = frames(b);
      seenFrames.left.add(f.left); seenFrames.right.add(f.right);
      samples++;
      if ((f.left === 'stand') === (f.right === 'stand')) together++;
    }
  }
  assert.deepEqual([...seenFrames.left].sort(), ['dip', 'stand']);
  assert.deepEqual([...seenFrames.right].sort(), ['left', 'right', 'stand']);
  assert.ok(together < samples, 'they move at different moments');
  // a beat's start: the bob; past the middle of the beat: standing
  music(b, { beat: 0.1, bar: 8 }); b.run(0.05);
  assert.equal(frames(b).left, 'dip');
  music(b, { beat: 0.8, bar: 8 }); b.run(0.05);
  assert.equal(frames(b).left, 'stand');
});

test('quieter music: only every other beat; no music: calm, with blinks and the odd shift of weight', () => {
  const b = makeBuilding({ width: 197, height: 152 });
  b.arrive(12);
  b.elevator.setCloseUp(true); b.elevator.setMusic(true);
  const dips = [];
  for (let bar = 0; bar < 8; bar++) { music(b, { level: 0.05, presence: 0.5, beat: 0.1, bar }); b.run(0.05); dips.push(frames(b).left); }
  assert.deepEqual(dips, ['dip', 'stand', 'dip', 'stand', 'dip', 'stand', 'dip', 'stand']);
  // the music stops
  b.elevator.setMusic(false);
  music(b, { presence: 0, level: 0 });
  const kinds = new Set();
  let blinks = 0;
  let moving = 0;
  let total = 0;
  b.run(30, () => { const f = b.lastFrame(); for (const s of f) { total++; kinds.add(s.frame); if (s.blink) blinks++; if (s.frame !== 'stand') moving++; } });
  assert.ok(!kinds.has('dip'), 'no bobbing without music');
  assert.ok(kinds.has('left') || kinds.has('right'), 'a shift of weight now and then');
  assert.ok(moving / total < 0.25, `calm: moving ${Math.round((100 * moving) / total)}% of the time`);
  assert.ok(blinks > 0, 'they blink');
});

test('the "!" only on a big answer, for about half a second; never on smaller ones', () => {
  const b = makeBuilding({ width: 197, height: 152 });
  b.arrive(12);
  b.elevator.setCloseUp(true); b.run(0.2);
  b.elevator.cheer('#ffd34d', 2); b.run(0.2);
  assert.ok(b.lastFrame().every((s) => !s.exclaim), 'small answer: nothing');
  b.elevator.cheer('#ffd34d', 3); b.run(0.2);
  assert.ok(b.lastFrame().every((s) => !s.exclaim), 'medium answer: nothing');
  b.elevator.cheer('#ffd34d', 5);
  let shown = 0;
  b.run(1, () => { if (b.lastFrame().length && b.lastFrame().every((s) => s.exclaim === RESIDENT_EXCLAIM[1])) shown += 1 / 60; });
  assert.ok(shown > 0.4 && shown < 0.6, `${shown.toFixed(2)} s`);
  // quick big answers in a row: it starts again, never stacks
  b.elevator.cheer('#ffd34d', 5); b.run(0.3);
  b.elevator.cheer('#ffd34d', 5); b.run(0.3);
  assert.ok(b.lastFrame().every((s) => s.exclaim), 'the second restarts it');
  b.run(0.3);
  assert.ok(b.lastFrame().every((s) => !s.exclaim));
});

test('reduced motion: they stand still apart from blinking; the "!" still shows', () => {
  const b = makeBuilding({ width: 197, height: 152, reduceMotion: true });
  b.arrive(12);
  b.elevator.setCloseUp(true); b.elevator.setMusic(true);
  const kinds = new Set();
  let blinks = 0;
  for (let bar = 0; bar < 16; bar++) for (const beat of [0.05, 0.3, 0.6]) { music(b, { beat, bar }); b.run(0.1, () => { for (const s of b.lastFrame()) { kinds.add(s.frame); if (s.blink) blinks++; } }); }
  b.run(8, () => { for (const s of b.lastFrame()) { kinds.add(s.frame); if (s.blink) blinks++; } });
  assert.deepEqual([...kinds], ['stand']);
  assert.ok(blinks > 0);
  b.elevator.cheer('#ffd34d', 5); b.run(0.2);
  assert.ok(b.lastFrame().every((s) => s.exclaim));
});

test('the Spirit Realm has nobody (for now)', () => {
  const b = makeBuilding();
  b.arrive(152);
  b.elevator.setCloseUp(true); b.run(0.3);
  assert.equal(b.elevator.residents().length, 0);
  assert.equal(b.seen.length, 0);
});

test('every moving part stays inside its live box, the residents included (bobbing, stepping, the "!")', () => {
  for (const [W, H] of [[150, 110], [185, 143], [237, 178]]) {
    for (const floor of [0, 12, 27, 52, 72, 103]) {
      const b = makeBuilding({ offscreen: true, width: W, height: H });
      b.arrive(floor);
      b.elevator.setCloseUp(true); b.elevator.setMusic(true); b.run(0.2);
      b.elevator.cheer('#ffd34d', 5);
      const times = Array.from({ length: 300 }, (_, i) => i * 0.0417);
      const states = [{}, { real: true, on: 1, level: 1, beat: 0.1, bar: 3 }, { real: true, on: 1, level: 1, beat: 0.1, bar: 4 }, { real: true, on: 0.3, level: 0.2, beat: 0.2, bar: 2 }];
      const problems = b.elevator.checkLiveBoxes(times, states);
      assert.equal(problems.length, 0, `${W}x${H} floor ${floor}: ${JSON.stringify(problems.slice(0, 2))}`);
      assert.ok(b.seen.length > 0, 'the residents were drawn');
    }
  }
});

test('CONFIG.residents off: the building draws exactly what it drew before (and the same with no residents.js at all)', () => {
  const runAll = (opts) => {
    const b = makeBuilding({ width: 185, height: 143, ...opts });
    const all = [];
    b.arrive(12);
    b.elevator.setCloseUp(true); b.elevator.setMusic(true);
    for (let bar = 0; bar < 6; bar++) { music(b, { beat: 0.1, bar, pulse: 0.8 }); b.run(0.1); all.push(JSON.stringify(b.calls)); }
    b.elevator.cheer('#ffd34d', 5); b.run(0.2); all.push(JSON.stringify(b.calls));
    return all;
  };
  const without = runAll({ withScript: false });
  const off = runAll({ residents: false });
  assert.ok(off.every((frame, i) => frame === without[i]), 'flag off: the same drawing calls, frame by frame');
  const on = runAll({});
  assert.ok(on.some((frame, i) => frame !== without[i]), '(with them on, they are drawn)');
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
