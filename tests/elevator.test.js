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
function fakeCanvas() {
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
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
  for (const file of ['config.js', 'avatar.js', 'elevator.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8'), sandbox, { filename: file });
  }
  const sounds = [];
  const events = [];
  const elevator = vm.runInContext('createElevator', sandbox)(fakeCanvas(), {
    onDoors: (opening) => sounds.push(opening ? 'open' : 'close'),
    onArrive: (floor) => events.push(`arrive ${floor}`),
  });
  elevator.resize(300, 200);
  // Run the animation for `seconds`, 60 frames a second.
  const run = (seconds) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) { now += 1000 / 60; frame(now); }
  };
  return { elevator, sounds, events, run };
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

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
