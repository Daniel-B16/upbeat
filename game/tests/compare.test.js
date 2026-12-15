/*
 * Tests for the "you vs. today's average" picture (js/compare.js): it works at any
 * canvas size, buildings and stars reach both edges at every zoom level, clouds
 * spread across the whole width whatever the zoom (the near layer in front of the
 * tower but behind the cars and their tags), and a resize lays everything out again.
 * Run them with:   node tests/compare.test.js
 *
 * The picture is drawn on a canvas, so the test gives it a canvas that just writes
 * down every rectangle it is asked to fill, then looks at that list.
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

const sandbox = { console, Math, Number, String, Array, Object, Set, Map, JSON, performance: { now: () => 0 }, requestAnimationFrame: () => 1 };
vm.createContext(sandbox);
for (const file of ['config.js', 'spirit.js', 'elevator.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8'), sandbox, { filename: file });
vm.runInContext("const SIGN_GLYPHS = { ' ': ['0', '0', '0', '0', '0'] };", sandbox); // (lobby.js's sign font isn't needed here)
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'compare.js'), 'utf8'), sandbox, { filename: 'compare.js' });
const { TIERS, PALETTES } = vm.runInContext('({ TIERS, PALETTES })', sandbox);
const createCompare = vm.runInContext('createCompare', sandbox);
const Z = (zone) => TIERS[zone].from;

// A canvas that records each fillRect: its colour, opacity and where.
function recorder(width, height) {
  const calls = [];
  const ctx = { fillStyle: '', globalAlpha: 1, fillRect(x, y, w, h) { calls.push({ style: this.fillStyle, alpha: this.globalAlpha, x, y, w, h }); } };
  return { canvas: { width, height, getContext: () => ctx }, calls };
}
function frame(width, height, cam, avg, you, time = 12) {
  const { canvas, calls } = recorder(width, height);
  const compare = createCompare(canvas);
  compare.drawFrame(cam, avg, you, true, time);
  return calls;
}
const FAR = 0.7;   // the far clouds' opacity
const NEAR = 0.92; // the near clouds' opacity
const WIDTHS = [120, 181, 200, 236, 320, 480];
const SPREADS = [0.5, 0.75, 1];

test('buildings reach both edges at every zoom level and width', () => {
  for (const W of WIDTHS) for (const spread of SPREADS) {
    const calls = frame(W, 150, { center: 12, floorH: 10, spread }, 12, 20);
    const bodies = calls.filter((c) => ['#3c4a5c', '#465265', '#343f4e', '#525d6d', '#5b5048'].includes(c.style) && c.h > 6);
    assert.ok(bodies.length > 0, `no buildings at W=${W} spread=${spread}`);
    const left = Math.min(...bodies.map((c) => c.x));
    const right = Math.max(...bodies.map((c) => c.x + c.w));
    assert.ok(left <= 12, `W=${W} spread=${spread}: nothing within 12px of the left edge (starts at ${left})`);
    assert.ok(right >= W - 12, `W=${W} spread=${spread}: nothing within 12px of the right edge (ends at ${right})`);
  }
});

test('stars reach both edges at every zoom level and width', () => {
  for (const W of WIDTHS) for (const spread of SPREADS) {
    const calls = frame(W, 150, { center: 125, floorH: 5, spread }, 100, 150, 0.3);
    const stars = calls.filter((c) => c.w === 1 && c.h === 1 && ['#9fb0e0', '#ffffff', '#e8d8ff'].includes(c.style));
    assert.ok(stars.length > 20, `only ${stars.length} stars at W=${W}`);
    assert.ok(Math.min(...stars.map((c) => c.x)) <= W * 0.1, `W=${W} spread=${spread}: no stars near the left edge`);
    assert.ok(Math.max(...stars.map((c) => c.x)) >= W * 0.9, `W=${W} spread=${spread}: no stars near the right edge`);
  }
});

// The middle of each cloud's flat underside: unaffected by how big the cloud is drawn.
// (y is the cloud's own centre line: the underside sits about a quarter of its width below it)
const cloudCentres = (calls, alpha) => calls.filter((c) => c.alpha === alpha && c.h === 2).map((c) => ({ x: c.x + c.w / 2, y: c.y - c.w / 4 + 1 }));

test('clouds spread across the whole width at every zoom, and zooming only changes their size', () => {
  const view = { center: 57, floorH: 7 }; // the Sky Tower, zoomed out
  for (const W of WIDTHS) {
    const byZoom = SPREADS.map((spread) => frame(W, 190, { ...view, spread }, 40, 69));
    for (const [alpha, layer] of [[FAR, 'far'], [NEAR, 'near']]) {
      const xs = byZoom.map((calls) => cloudCentres(calls, alpha));
      for (const list of xs) {
        assert.ok(list.length >= 3, `${layer}: only ${list.length} clouds at W=${W}`);
        assert.ok(Math.min(...list.map((c) => c.x)) <= W * 0.25, `${layer} clouds don't reach the left side at W=${W}`);
        assert.ok(Math.max(...list.map((c) => c.x)) >= W * 0.75, `${layer} clouds don't reach the right side at W=${W}`);
      }
      // the same clouds sit in the same places at every zoom (only their size differs)
      for (const other of xs.slice(1)) {
        let compared = 0;
        for (const a of xs[0]) {
          const same = other.filter((b) => Math.abs(b.y - a.y) <= 1.5);
          if (!same.length) continue; // (not on screen at that zoom)
          compared++;
          assert.ok(same.some((b) => Math.abs(b.x - a.x) <= 1.5), `${layer} cloud moved sideways with zoom at W=${W}`);
        }
        assert.ok(compared >= 2, `${layer}: too few clouds to compare`);
      }
    }
  }
});

test('clouds wrap off one edge and back in at the other, over time', () => {
  const W = 200;
  const seen = [];
  for (let t = 0; t < 400; t += 10) {
    const calls = frame(W, 190, { center: 57, floorH: 7, spread: 0.5 }, 40, 69, t);
    seen.push(...cloudCentres(calls, NEAR).map((c) => c.x));
  }
  assert.ok(Math.min(...seen) < 0 && Math.max(...seen) > W, 'near clouds should drift past both edges');
  assert.ok(seen.every((x) => x > -60 && x < W + 60), 'near clouds should wrap soon after leaving');
});

test('clouds stay in the Sky Tower part of the sky', () => {
  const cam = { center: 57, floorH: 7, spread: 1 };
  const calls = frame(200, 190, cam, 40, 69);
  const yOf = (floor) => 190 / 2 - (floor - cam.center) * cam.floorH;
  for (const c of calls.filter((c) => (c.alpha === FAR || c.alpha === NEAR) && c.h === 2)) {
    assert.ok(c.y <= yOf(Z(3)) + 30 && c.y >= yOf(Z(4)) - 30, `a cloud at y=${c.y} is outside the Sky Tower (${yOf(Z(4))}..${yOf(Z(3))})`);
  }
});

test('far clouds are behind the tower; near clouds are in front of it but behind the cars, their tags and the gap line', () => {
  const calls = frame(200, 190, { center: 57, floorH: 7, spread: 0.8 }, 40, 69);
  const index = (fn, from = 0) => calls.findIndex((c, i) => i >= from && fn(c));
  const lastIndex = (fn) => calls.length - 1 - [...calls].reverse().findIndex(fn);
  const towerWall = index((c) => c.style === PALETTES[3].wall);
  const firstFar = index((c) => c.alpha === FAR);
  const lastFar = lastIndex((c) => c.alpha === FAR);
  const firstNear = index((c) => c.alpha === NEAR);
  const lastNear = lastIndex((c) => c.alpha === NEAR);
  const gapLine = index((c) => c.style === '#7fff9f');
  const avgCar = index((c) => c.style === '#4a4e58'); // the AVG car's frame colour
  const tagPlate = index((c) => c.style === '#000000' && c.h === 8 && c.w < 60);
  assert.ok(firstFar >= 0 && firstNear >= 0 && towerWall >= 0 && avgCar >= 0 && gapLine >= 0 && tagPlate >= 0, 'missing pieces');
  assert.ok(lastFar < towerWall, 'far clouds should be drawn before the tower');
  assert.ok(firstNear > towerWall, 'near clouds should be drawn after the tower');
  assert.ok(lastNear < gapLine && lastNear < avgCar && lastNear < tagPlate, 'near clouds must not cover the gap line, cars or tags');
});

test('far clouds are smaller than near ones', () => {
  const calls = frame(236, 190, { center: 57, floorH: 7, spread: 1 }, 40, 69);
  const widest = (alpha) => Math.max(...calls.filter((c) => c.alpha === alpha && c.h === 2).map((c) => c.w));
  assert.ok(widest(FAR) < widest(NEAR), `${widest(FAR)} vs ${widest(NEAR)}`);
});

test('the sun and moon keep their place across the picture whatever the zoom, and never sit on the tower', () => {
  for (const W of WIDTHS) {
    const sunX = [];
    for (const spread of SPREADS) {
      const calls = frame(W, 150, { center: (Z(2) + Z(3)) / 2, floorH: 8, spread }, 30, 40);
      const sun = calls.filter((c) => c.style === '#ffe9a0');
      assert.ok(sun.length > 0, 'sun missing');
      const x = Math.min(...sun.map((c) => c.x)) + 8;
      sunX.push(x);
      assert.ok(x - 8 > W / 2 + 50 * spread, `sun on the tower at W=${W} spread=${spread}`);
    }
    assert.ok(Math.abs(sunX[0] - sunX[2]) <= 0.3 * W / 2, `the sun squeezed in with zoom at W=${W}: ${sunX}`);
  }
});

test('resize lays the picture out again at the new size', () => {
  const { canvas, calls } = recorder(200, 150);
  const compare = createCompare(canvas);
  compare.resize(300, 220);
  assert.deepEqual([canvas.width, canvas.height], [300, 220]);
  compare.drawFrame({ center: 57, floorH: 7, spread: 1 }, 40, 69, true, 5);
  // the sky comes first: full-width bands (rows of one colour are filled together) covering every row
  const sky = [];
  for (const c of calls) { if (c.x === 0 && c.w === 300) sky.push(c); else break; }
  let row = 0;
  for (const band of sky) { assert.equal(band.y, row, 'the sky bands follow on from each other'); row += band.h; }
  assert.equal(row, 220, 'the sky should cover every row of the new canvas');
  const ys = calls.map((c) => c.y + c.h);
  assert.ok(Math.max(...ys.slice(0, 220)) <= 220);
  // and the same size again changes nothing
  compare.resize(300, 220);
  assert.deepEqual([canvas.width, canvas.height], [300, 220]);
});

test('every zone draws at every size without errors (0 floors, equal scores, Spirit Realm)', () => {
  for (const W of [120, 200, 480]) for (const H of [120, 190, 260]) {
    for (const [avg, you] of [[40, 0], [0, 0], [45, 45], [45, 46], [30, 69], [60, 20], [50, 230], [230, 230]]) {
      const hi = Math.max(avg, you);
      for (const center of [0, hi / 2, hi]) {
        for (const spread of SPREADS) frame(W, H, { center, floorH: Math.max(2, (H - 34) / Math.max(1, hi)), spread }, avg, you);
      }
    }
  }
});

test('the Spirit Realm: a shimmering veil at its first floor, the stars stop below it, and above it bright bands, the record sun, music staffs and the islands in its colours', () => {
  const SP = vm.runInContext('SPIRIT', sandbox);
  for (const W of [181, 295, 480]) {
    const H = 222;
    const cam = { center: 160, floorH: 3, spread: 0.6 };
    const yOf = (floor) => H / 2 - (floor - cam.center) * cam.floorH;
    const veil = yOf(Z(6));
    const calls = frame(W, H, cam, 45, 230, 3);
    const stars = calls.filter((c) => c.w === 1 && c.h === 1 && ['#9fb0e0', '#ffffff', '#e8d8ff'].includes(c.style));
    assert.ok(stars.length > 10, 'stars below the veil');
    assert.ok(stars.every((c) => c.y >= Math.round(veil) - 1), `a star above the veil at W=${W}`);   // (one right at it is under the veil)
    assert.ok(calls.some((c) => c.style === SP.pearl && c.w === W && Math.abs(c.y - (veil - 1)) <= 1), 'the veil');
    // the sky above the veil: the stepped bands, not violet
    const sky = calls.filter((c) => c.x === 0 && c.w === W && c.y + c.h <= veil - 8);   // (the veil's own glow is just above it)
    assert.ok(sky.length && sky.every((c) => ['#fff0cf', '#ffe3c9', '#fbd6e3', '#e0c5f3', '#cdb8ff'].includes(c.style)), JSON.stringify([...new Set(sky.map((c) => c.style))]));
    assert.ok(calls.some((c) => c.style === SP.record), 'the record sun');
    assert.ok(calls.filter((c) => c.style === SP.line && c.h === 1).length > 20, 'staffs');
    assert.ok(calls.some((c) => c.style === SP.mint && c.w === 16), 'islands with mint grass');
    assert.ok(!calls.some((c) => c.style === '#7ad08a'), 'not the old green');
  }
});

test('the tower is made of light above the veil (no dark shafts up there)', () => {
  const H = 222;
  const cam = { center: 160, floorH: 3, spread: 0.6 };
  const veil = H / 2 - (Z(6) - cam.center) * cam.floorH;
  const calls = frame(295, H, cam, 45, 230, 3);
  const darkShafts = calls.filter((c) => c.style === '#08080f');
  assert.ok(darkShafts.length && darkShafts.every((c) => c.y >= Math.round(veil) - 1), 'dark shafts only below the veil');
  assert.ok(calls.some((c) => c.style === '#fff4ec' && c.y === 0), 'light shafts above it');
});

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
