/*
 * Tests for the ride elevator's doors (js/elevator.js): they can close and open
 * where the car stands, stay shut while held, play the door sound once per
 * movement, and still close for a ride up and open on arrival.
 * Run them with:   node tests/elevator.test.js
 *
 * elevator.js draws on a canvas and animates with requestAnimationFrame, so the
 * test loads it into a sandbox with a do-nothing canvas and steps the frames by hand.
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

// A canvas whose 2D context accepts every call and draws nothing.
// `log` (optional) collects the camera's moves: translate() calls made by drawScene()
// itself (the whole scene), not by the parts it draws.
function fakeCanvas(log = null) {
  const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : k === 'translate' && log ? (x, y) => { if (/at drawScene \(/.test(new Error().stack.split('\n')[2])) log.push(y); } : () => {}),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  return { width: 300, height: 200, getContext: () => ctx };
}

// A fresh elevator in its own sandbox, with a clock we move ourselves.
function makeElevator({ reduceMotion = false } = {}) {
  let frame = null;
  let now = 0;
  const sandbox = {
    console, Math, Number, String, Array, Object, Set, Map, JSON,
    performance: { now: () => now },
    requestAnimationFrame: (fn) => { frame = fn; return 1; },
    matchMedia: () => ({ matches: reduceMotion }),
  };
  vm.createContext(sandbox);
  for (const file of ['config.js', 'avatar.js', 'spirit.js', 'elevator.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8'), sandbox, { filename: file });
  }
  const sounds = [];
  const events = [];
  const moves = [];
  const elevator = vm.runInContext('createElevator', sandbox)(fakeCanvas(moves), {
    onDoors: (opening) => sounds.push(opening ? 'open' : 'close'),
    onArrive: (floor) => events.push(`arrive ${floor}`),
  });
  elevator.resize(300, 200);
  // Run the animation for `seconds`, 60 frames a second.
  const run = (seconds) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) { now += 1000 / 60; frame(now); }
  };
  return { elevator, sounds, events, run, moves };
}

test('closeDoors shuts the doors where the car stands, with one door sound, and they stay shut', () => {
  const { elevator, sounds, run } = makeElevator();
  let shutAt = null;
  let t = 0;
  elevator.closeDoors(() => { shutAt = t; });
  for (; t < 3 && shutAt === null; t += 1 / 60) run(1 / 60);
  assert.ok(shutAt !== null && shutAt < 0.6, `shut after ${shutAt}s`);
  assert.equal(elevator.doorsShut(), true);
  run(2);
  assert.equal(elevator.doorsShut(), true, 'still shut two seconds later: held, not reopened');
  assert.equal(elevator.isMoving(), false, 'held shut and standing still is not "moving"');
  assert.deepEqual(sounds, ['close']);
});

test('openDoors opens them again, with the door sound, and calls back once open', () => {
  const { elevator, sounds, run } = makeElevator();
  elevator.closeDoors();
  run(1);
  let opened = false;
  elevator.openDoors(() => { opened = true; });
  run(1);
  assert.equal(opened, true);
  assert.equal(elevator.doorsShut(), false);
  assert.deepEqual(sounds, ['close', 'open']);
});

test('closing doors that are already shut calls back straight away, with no extra sound', () => {
  const { elevator, sounds, run } = makeElevator();
  elevator.closeDoors();
  run(1);
  let called = false;
  elevator.closeDoors(() => { called = true; });
  run(1 / 60);
  assert.equal(called, true);
  assert.deepEqual(sounds, ['close']);
});

test('opening doors that are already open does nothing (no sound)', () => {
  const { elevator, sounds, run } = makeElevator();
  elevator.openDoors();
  run(1);
  assert.deepEqual(sounds, []);
});

test('with the doors held shut, a ride up stays shut, arrives, then opens once released', () => {
  const { elevator, sounds, events, run } = makeElevator();
  elevator.closeDoors();
  run(1);
  let settled = false;
  elevator.goTo(6);
  elevator.openDoors(() => { settled = true; });
  run(0.2);
  assert.equal(elevator.doorsShut(), true, 'shut while riding');
  run(4);
  assert.deepEqual(events, ['arrive 6']);
  assert.equal(settled, true);
  assert.equal(elevator.doorsShut(), false);
  assert.deepEqual(sounds, ['close', 'open'], 'one close (at the press), one open (on arrival)');
});

test('goTo on its own still closes, rides and opens, as before', () => {
  const { elevator, sounds, events, run } = makeElevator();
  let settled = false;
  elevator.goTo(3);
  elevator.onceSettled(() => { settled = true; });
  run(4);
  assert.deepEqual(events, ['arrive 3']);
  assert.ok(settled);
  assert.deepEqual(sounds, ['close', 'open']);
});

test('reset lets go of the hold: the doors are open again', () => {
  const { elevator, run } = makeElevator();
  elevator.closeDoors();
  run(1);
  elevator.reset();
  run(1 / 60);
  assert.equal(elevator.doorsShut(), false);
});

test('with reduced motion the doors still close and open, just quickly', () => {
  const { elevator, sounds, run } = makeElevator({ reduceMotion: true });
  elevator.closeDoors();
  run(0.15);
  assert.equal(elevator.doorsShut(), true);
  elevator.openDoors();
  run(0.15);
  assert.equal(elevator.doorsShut(), false);
  assert.deepEqual(sounds, ['close', 'open']);
});

test('a big answer kicks the camera down for 0.15 s; kicks close together don\'t stack into a shake', () => {
  const { elevator, run, moves } = makeElevator();
  run(0.5);
  moves.length = 0;
  elevator.kick(2);
  run(0.3);
  assert.ok(moves.length > 0 && moves.length <= 10, `the kick lasts a few frames (${moves.length})`);
  assert.equal(Math.max(...moves), 2, 'two game pixels at most');
  assert.ok(moves.every((y) => y > 0), 'it only moves down');
  // three quick kicks: the first one only
  moves.length = 0;
  run(0.5);
  elevator.kick(2); run(0.1); elevator.kick(2); run(0.1); elevator.kick(2);
  run(0.5);
  assert.ok(moves.length <= 10, `no long shake (${moves.length} frames moved)`);
  // a while later, it can kick again
  moves.length = 0;
  elevator.kick(1);
  run(0.3);
  assert.ok(moves.length > 0 && Math.max(...moves) === 1, 'a later kick still lands');
});

test('no camera kick with reduced motion; the ceiling flash and notes still come', () => {
  const { elevator, run, moves } = makeElevator({ reduceMotion: true });
  run(0.5);
  elevator.cheer('#ffd85a', 5);
  elevator.kick(2);
  run(0.3);
  assert.equal(moves.length, 0);
});

test('carPoint is the middle of the car', () => {
  const { elevator } = makeElevator();
  const p = elevator.carPoint();
  assert.equal(p.y, elevator.carMiddle());
  assert.ok(p.x > 100 && p.x < 200, `in the middle of the 300-wide scene (${p.x})`);
});

test('the close-up: in and out in whole-number steps (2× by default), a cut with reduced motion', () => {
  const steps = (reduce) => {
    const { elevator, run } = makeElevator({ reduceMotion: reduce });
    elevator.resize(300, 200, 4);
    const seen = [];
    elevator.setCloseUp(true);
    for (let i = 0; i < 30; i++) { run(1 / 60); const z = elevator.zoom(); if (seen[seen.length - 1] !== z) seen.push(z); }
    elevator.setCloseUp(false);
    for (let i = 0; i < 30; i++) { run(1 / 60); const z = elevator.zoom(); if (seen[seen.length - 1] !== z) seen.push(z); }
    return seen;
  };
  assert.deepEqual(steps(false), [1.25, 1.5, 1.75, 2, 1.75, 1.5, 1.25, 1]);
  assert.deepEqual(steps(true), [2, 1]);
});

test('a resize lands straight on the right zoom; the "+N" point follows the close-up, the car\'s middle stays put', () => {
  const { elevator, run } = makeElevator();
  elevator.resize(300, 200, 3);
  const mid = elevator.carOnCanvas();
  elevator.setCloseUp(true);
  run(0.5);
  elevator.resize(240, 160, 2);
  assert.equal(elevator.zoom(), 2);
  assert.equal(JSON.stringify(elevator.carOnCanvas()), JSON.stringify({ x: elevator.carPoint().x / 240, y: elevator.carPoint().y / 160 }));
  assert.ok(mid.x > 0.45 && mid.x < 0.55);
});

test('reactions: the newest wins, each ends by itself; the headphones go on in 0.4 s', () => {
  const { elevator, run } = makeElevator();
  elevator.react('shrug');
  run(0.2);
  assert.equal(elevator.reacting(), 'shrug');
  elevator.react('pump');
  assert.equal(elevator.reacting(), 'pump');
  run(0.7);
  assert.equal(elevator.reacting(), null, 'never stuck');
  elevator.react('nonsense');
  assert.equal(elevator.reacting(), null);
  elevator.setPhones(true);
  run(0.2);
  assert.ok(elevator.phones() > 0.3 && elevator.phones() < 0.7, `${elevator.phones()}`);
  run(0.25);
  assert.equal(elevator.phones(), 1);
  elevator.setPhones(false);
  run(0.45);
  assert.equal(elevator.phones(), 0);
});

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
