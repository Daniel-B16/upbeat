/*
 * Tests for your rider (js/avatar.js): both looks, every pose, at the sizes
 * the game draws them, stay in their space and use their own colours.
 * Run them with:   node tests/avatar.test.js
 */
const assert = require('node:assert/strict');
const { AVATAR_LOOKS, AVATAR_KINDS, drawAvatar, avatarBackReach, avatarStride } = require('../js/avatar.js');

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
  const shape = (kind) => JSON.stringify(draw({ kind, x: 50, foot: 60, h: 40 }));
  assert.notEqual(shape('male'), shape('female'));
  assert.notEqual(AVATAR_LOOKS.male.hairStyle, AVATAR_LOOKS.female.hairStyle);
  assert.notEqual(AVATAR_LOOKS.male.hair, AVATAR_LOOKS.female.hair);
});

test('both riders wear the same Record Shop Regular outfit: walnut jacket, cream tee, dark jeans, light-soled sneakers', () => {
  const { male, female } = AVATAR_LOOKS;
  for (const part of ['top', 'topShade', 'tee', 'legs', 'legsShade', 'legsHi', 'shoes', 'sole', 'cups', 'cupsShade', 'cupsHi', 'outline']) {
    assert.ok(male[part] && male[part] === female[part], `${part} is shared`);
  }
  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const [r, g, b] = hex(male.top);
  assert.ok(r > g && g > b && r < 190 && r - b < 90, 'the jacket is a faded walnut brown, not a bright colour');
  const lum = (c) => hex(c).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  assert.ok(lum(male.tee) > 220 && lum(male.sole) > 220, 'cream tee and light soles');
  assert.ok(lum(male.legs) < 110, 'dark jeans');
  // none of the old saturated outfits is left anywhere
  for (const old of ['#2f6fd0', '#e0508a', '#ff4d4d', '#2ee6c8', '#ffd34d']) {
    for (const kind of AVATAR_KINDS) assert.ok(!Object.values(AVATAR_LOOKS[kind]).includes(old), `${kind}: old colour ${old}`);
  }
});

test('headphones rest round the neck: two graphite cups on the collar with cream tee showing between them', () => {
  for (const kind of AVATAR_KINDS) {
    const L = AVATAR_LOOKS[kind];
    for (const h of [11, 14, 17, 20, 24, 28, 32, 36, 40]) {
      const rects = draw({ kind, x: 60, foot: 100, h, pose: 'stand' });
      const cups = rects.filter((r) => r.color === L.cups);
      assert.equal(cups.length, 2, `${kind} ${h}: two ear cups`);
      const [left, right] = cups.sort((p, q) => p.x - q.x);
      assert.equal(left.y, right.y, `${kind} ${h}: cups level`);
      assert.equal(left.w, right.w);
      const gap = right.x - (left.x + left.w);
      assert.ok(gap >= 1, `${kind} ${h}: ${gap}px of tee between the cups`);
      assert.equal(60.5 - (left.x + left.w / 2), (right.x + right.w / 2) - 60.5, `${kind} ${h}: cups symmetric about the middle`);
      const tee = rects.find((r) => r.color === L.tee && r.w > 1);
      assert.ok(tee && tee.x <= left.x + left.w && tee.x + tee.w >= right.x, `${kind} ${h}: cream tee under and between the cups`);
      assert.ok(h < 24 || rects.some((r) => r.color === L.cupsHi), `${kind} ${h}: warm-grey highlight on the cups`);
      const jacket = rects.filter((r) => r.color === L.top);
      assert.ok(jacket.length >= 2 && jacket.some((r) => r.x <= left.x) && jacket.some((r) => r.x + r.w >= right.x + right.w), `${kind} ${h}: jacket either side`);
    }
  }
});

test('no mouth: the face is two dot eyes only', () => {
  for (const kind of AVATAR_KINDS) {
    const L = AVATAR_LOOKS[kind];
    for (const h of [20, 28, 40]) {
      const rects = draw({ kind, x: 60, foot: 100, h, pose: 'stand', t: 0 });
      const eyes = rects.filter((r) => r.color === L.eyes);
      assert.equal(eyes.length, 2, `${kind} ${h}: two eyes`);
      assert.ok(eyes.every((r) => r.w === 1), 'dot eyes');
      assert.ok(!rects.some((r) => r.color === '#a0524a'), 'no mouth colour');
    }
  }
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
        for (const r of rects) assert.ok(colors.has(r.color), `${kind}: stray colour ${r.color}`);
      }
    }
  }
});

test('side view: facing left puts the eye and nose on the left, and a lean touches the wall behind exactly', () => {
  for (const kind of AVATAR_KINDS) {
    for (const h of [20, 24, 28, 32, 40]) {
      const left = draw({ kind, x: 60, foot: 100, h, facing: 'left', pose: 'walk', phase: 0.3 });
      const right = draw({ kind, x: 60, foot: 100, h, facing: 'right', pose: 'walk', phase: 0.3 });
      const eyes = (rs) => rs.filter((r) => r.color === AVATAR_LOOKS[kind].eyes);
      assert.ok(eyes(left).every((e) => e.x < 60) && eyes(right).every((e) => e.x >= 60), `${kind} ${h}: eye on the facing side`);
      assert.equal(eyes(left).length, 1, 'one eye in profile');
      // leaning, facing left: nothing sticks out behind the back (to the right) past the wall
      const lean = draw({ kind, x: 60, foot: 100, h, facing: 'left', pose: 'lean', t: 2 });
      const back = Math.max(...lean.filter((r) => r.color !== AVATAR_LOOKS[kind].outline).map((r) => r.x + r.w));
      assert.equal(back, 60 + avatarBackReach(h), `${kind} ${h}: back just touches the wall`);
    }
  }
});

test('side view: the leaning rider stands straight (head over hips) and the walk keeps feet on the floor', () => {
  for (const h of [24, 32, 40]) {
    const lean = draw({ x: 60, foot: 100, h, facing: 'left', pose: 'lean', t: 2 });
    const skin = lean.filter((r) => r.color === AVATAR_LOOKS.male.skin);
    const head = skin.sort((a, b) => a.y - b.y)[0];
    const jeans = lean.filter((r) => r.color === AVATAR_LOOKS.male.legsShade || r.color === AVATAR_LOOKS.male.legs);
    const hipMid = jeans.reduce((a, r) => a + r.x + r.w / 2, 0) / jeans.length;
    assert.ok(Math.abs(head.x + head.w / 2 - hipMid) <= Math.ceil(h / 10), `${h}: head over the hips`);
    for (let i = 0; i < 16; i++) {
      const rs = draw({ x: 60, foot: 100, h, facing: 'left', pose: 'walk', phase: (i / 16) * Math.PI * 2 });
      assert.ok(Math.max(...rs.map((r) => r.y + r.h)) <= 100, 'nothing below the floor');
      assert.ok(Math.min(...rs.map((r) => r.y)) >= 100 - h - 2, 'within their height');
    }
  }
  assert.ok(avatarStride(32) >= 4);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
