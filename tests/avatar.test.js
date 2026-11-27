/*
 * Tests for your rider (js/avatar.js): both looks, every pose, at the sizes
 * the game draws them, stay in their space and use their own colours.
 * Run them with:   node tests/avatar.test.js
 */
const assert = require('node:assert/strict');
const { AVATAR_LOOKS, AVATAR_KINDS, drawAvatar } = require('../js/avatar.js');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (err) { failed++; console.log(`✗ ${name}\n    ${err.message}`); }
}

// Draw into a list of rectangles instead of a canvas.
function draw(opts) {
  const rects = [];
  drawAvatar((x, y, w, h, color) => rects.push({ x, y, w, h, color }), opts);
  return rects;
}
const POSES = [['stand', {}], ['walk', { t: 0 }], ['walk', { t: 0.13 }], ['lean', { t: 2 }], ['lean', { t: 0.2 }],
  ['vibe', { beat: 0.1, bar: 0 }], ['vibe', { beat: 0.6, bar: 1 }], ['vibe', { beat: 0.1, bar: 7 }]];

test('there are two starting riders, male and female, and they look different', () => {
  assert.deepEqual(AVATAR_KINDS, ['male', 'female']);
  const male = draw({ kind: 'male', x: 50, foot: 60, h: 40 }).map((r) => r.color).sort().join();
  const female = draw({ kind: 'female', x: 50, foot: 60, h: 40 }).map((r) => r.color).sort().join();
  assert.notEqual(male, female);
});

test('every pose fits inside the elevator car (24 × 14 pixels, rider 11 tall)', () => {
  for (const kind of AVATAR_KINDS) {
    for (const [pose, extra] of POSES) {
      for (const r of draw({ kind, x: 15, foot: 12, h: 11, pose, ...extra })) {
        assert.ok([r.x, r.y, r.w, r.h].every(Number.isFinite), `${kind} ${pose}: bad numbers`);
        assert.ok(r.x >= 3 && r.x + r.w <= 27, `${kind} ${pose}: sticks out sideways (${r.x}, ${r.w})`);
        assert.ok(r.y >= 0 && r.y + r.h <= 12, `${kind} ${pose}: too tall or below the floor (${r.y}, ${r.h})`);
      }
    }
  }
});

test('in the lobby, they stand on the floor and are as tall as asked', () => {
  for (const kind of AVATAR_KINDS) {
    for (const h of [24, 28, 40]) {
      for (const [pose, extra] of POSES) {
        const rects = draw({ kind, x: 100, foot: 200, h, pose, ...extra });
        const bottom = Math.max(...rects.map((r) => r.y + r.h));
        const top = Math.min(...rects.map((r) => r.y));
        assert.equal(bottom, 200, `${kind} ${pose} ${h}: feet on the floor`);
        if (pose !== 'vibe') assert.ok(200 - top <= h + 2 && 200 - top >= h - 3, `${kind} ${pose} ${h}: ${200 - top} tall`);
        const colors = new Set(Object.values(AVATAR_LOOKS[kind]).filter((c) => c.startsWith('#')));
        for (const r of rects) assert.ok(colors.has(r.color) || ['#1a1a1a', '#a0524a', '#202020'].includes(r.color), `${kind}: stray colour ${r.color}`);
      }
    }
  }
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
