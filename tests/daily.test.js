/*
 * Tests for the daily ride picker.
 * Run them with:   node tests/daily.test.js
 */
const assert = require('node:assert/strict');
Object.assign(globalThis, require('../js/config.js'));
const { SONGS } = require('../js/songs.js');
const { CHART_SONGS } = require('../js/songs-charts.js');
const { Daily } = require('../js/daily.js');
const ALL = [...SONGS, ...CHART_SONGS];

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    failed++;
    console.log(`✗ ${name}\n    ${err.message.split('\n').join('\n    ')}`);
  }
}

const today = (key) => Daily.songOrder(key, ALL, CONFIG.rounds).slice(0, CONFIG.rounds).map((s) => s.id);
const BIG = Daily.BIG_POOL_DAY;

test('the first day is Daily #1', () => {
  assert.equal(Daily.dayNumber(Daily.FIRST_DAY), 1);
  assert.equal(Daily.dayNumber('2026-11-27'), 2);
  assert.equal(Daily.dayNumber('2027-01-01'), 37);
});

test('dateKey uses the local date', () => {
  assert.equal(Daily.dateKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('shiftKey crosses months, years and leap days', () => {
  assert.equal(Daily.shiftKey('2026-12-31', 1), '2027-01-01');
  assert.equal(Daily.shiftKey('2027-03-01', -1), '2027-02-28');
  assert.equal(Daily.shiftKey('2028-02-28', 1), '2028-02-29');
});

test('the same day always gives the same songs', () => {
  assert.deepEqual(today('2026-12-03'), today('2026-12-03'));
});

test('the order still includes every song (spares come after the first 5)', () => {
  const order = Daily.songOrder('2026-12-03', ALL, CONFIG.rounds);
  assert.equal(order.length, ALL.length);
  assert.equal(new Set(order.map((s) => s.id)).size, ALL.length);
});

test('rides before the chart hits arrived keep their songs', () => {
  // These are the rides the game gave out before the pool grew.
  assert.deepEqual(today('2026-11-26'), ['dancing-queen', 'shake-it-off', 'single-ladies', 'espresso', 'firework']);
  assert.deepEqual(today('2026-11-27'), ['umbrella', 'levitating', 'bad-romance', 'toxic', 'someone-like-you']);
  const order = Daily.songOrder('2026-11-27', ALL, CONFIG.rounds);
  assert.ok(order.every((s) => !s.billboard), 'only the 30 hand-made songs, spares included');
});

test(`from ${BIG}, the chart hits are in the daily ride`, () => {
  const seen = new Set();
  for (let i = 0; i < 30; i++) today(Daily.shiftKey(BIG, i)).forEach((id) => seen.add(id));
  const charts = [...seen].filter((id) => CHART_SONGS.some((s) => s.id === id));
  assert.ok(charts.length > 100, `only ${charts.length} chart hits in a month`);
});

test('no song repeats within a cycle of days', () => {
  const check = (start, pool) => {
    const daysPerCycle = Math.floor(pool.length / CONFIG.rounds);
    const seen = new Set();
    for (let i = 0; i < daysPerCycle; i++) {
      for (const id of today(Daily.shiftKey(start, i))) {
        assert.ok(!seen.has(id), `${id} repeats on day ${i + 1} after ${start}`);
        seen.add(id);
      }
    }
  };
  check(Daily.FIRST_DAY, SONGS.slice(0, 10)); // the first two days, before the big pool
  check(BIG, ALL);
});

test('consecutive days differ, across many weeks', () => {
  for (let i = 0; i < 400; i++) {
    const a = today(Daily.shiftKey(Daily.FIRST_DAY, i)).join();
    const b = today(Daily.shiftKey(Daily.FIRST_DAY, i + 1)).join();
    assert.notEqual(a, b);
  }
});

test('the order of the song files does not change the daily pick', () => {
  const reversed = ALL.slice().reverse();
  assert.deepEqual(
    Daily.songOrder('2026-12-10', reversed, 5).slice(0, 5).map((s) => s.id),
    today('2026-12-10'));
});

test('dates before launch still work', () => {
  assert.equal(today('2026-01-01').length, CONFIG.rounds);
});

test('the placeholder average is 30–60 and the same all day', () => {
  const seen = new Set();
  for (let i = 0; i < 400; i++) {
    const key = Daily.shiftKey(Daily.FIRST_DAY, i);
    const avg = Daily.averageFloor(key);
    assert.ok(Number.isInteger(avg) && avg >= 30 && avg <= 60, `${key}: ${avg}`);
    assert.equal(avg, Daily.averageFloor(key));
    seen.add(avg);
  }
  assert.ok(seen.size > 20, 'averages vary from day to day');
});

test('countdown text', () => {
  assert.equal(Daily.timeUntilNext(new Date(2026, 10, 26, 19, 48)), '4h 12m');
  assert.equal(Daily.timeUntilNext(new Date(2026, 10, 26, 23, 30)), '30m');
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
