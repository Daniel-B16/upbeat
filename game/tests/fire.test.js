/*
 * Tests for the Daily streak's flame (js/streak-fire.js).
 * Run them with:   node tests/fire.test.js
 */
const assert = require('node:assert/strict');
const { StreakFire, STREAK_FIRE } = require('../js/streak-fire.js');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (err) { failed++; console.log(`✗ ${name}\n    ${err.message}`); }
}

test('the flame climbs through the zones as the streak grows', () => {
  const zone = (days) => STREAK_FIRE[StreakFire.levelFor(days)].zone;
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 13, 14, 29, 30, 365].map(zone), [
    'Condemned Lobby', 'Walk-up Offices', 'Grand Hotel', 'Grand Hotel', 'Sky Tower', 'Sky Tower',
    'Penthouse Suites', 'Penthouse Suites', 'Orbital Deck', 'Orbital Deck', 'Spirit Realm', 'Spirit Realm']);
});

test('one flame per zone, in building order, each with four colours', () => {
  assert.equal(STREAK_FIRE.length, 7);
  for (let i = 1; i < STREAK_FIRE.length; i++) assert.ok(STREAK_FIRE[i].from > STREAK_FIRE[i - 1].from);
  for (const f of STREAK_FIRE) assert.equal(f.colors.length, 4);
});

test('each level makes a bigger canvas than the one before', () => {
  const sizes = [1, 2, 3, 5, 7, 14, 30].map((days) => { const c = { style: {}, dataset: {} }; StreakFire.draw(c, days); return [c.width, c.height]; });
  for (let i = 1; i < sizes.length; i++) assert.ok(sizes[i][0] > sizes[i - 1][0] && sizes[i][1] > sizes[i - 1][1], JSON.stringify(sizes));
});

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
