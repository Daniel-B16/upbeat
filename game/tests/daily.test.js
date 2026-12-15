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

// ---------- the Swap song pass ----------
Object.assign(globalThis, { FLOORS, CONFIG });
const M = require('../js/match.js');
M.rememberSongs(ALL);
const POOL = Daily.ridePool(ALL); // what game.js passes in

test('the ride pool is frozen: every song in it can still give all 55 base floors', () => {
  assert.equal(POOL.length, 914);
  for (const song of POOL) assert.ok(M.canBePerfect(song), `${song.id} can give 55`);
  // Rides already handed out stay exactly the same.
  const ride = (key) => Daily.songOrder(key, POOL, CONFIG.rounds).slice(0, CONFIG.rounds).map((s) => s.id);
  assert.deepEqual(ride('2026-11-28'), ['dani-california', 'turn-me-on-david-guetta', 'love-in-this-club', 'airplanes', 'come-and-get-it']);
  assert.deepEqual(ride('2026-11-30'), ['closer-the-chainsmokers', 'walk-like-an-egyptian', 'my-house', 'we-are-young', 'wild-ones']);
});

const days = (from, n) => Array.from({ length: n }, (_, i) => Daily.shiftKey(from, i));

test('Daily swaps: the same slot on the same day always gets the same alternate', () => {
  for (const key of ['2026-11-27', BIG, '2027-03-14']) {
    for (let slot = 0; slot < CONFIG.rounds; slot++) {
      const a = Daily.swapOrder(key, POOL, slot).map((s) => s.id);
      const b = Daily.swapOrder(key, POOL.slice().reverse(), slot).map((s) => s.id);
      assert.ok(a.length >= 2, `${key} slot ${slot}: an alternate and a backup`);
      assert.deepEqual(a, b, 'and it does not depend on the order of the song list');
    }
  }
});

test('Daily swaps never repeat a track in the ride (or each other)', () => {
  for (const key of [...days('2026-11-26', 40), ...days(BIG, 400)]) {
    const order = Daily.songOrder(key, POOL, CONFIG.rounds);
    // The ride, its spare and a few more in case previews are missing
    const ride = new Set(order.slice(0, CONFIG.rounds * 2).map((s) => s.id));
    const firsts = new Set();
    for (let slot = 0; slot < CONFIG.rounds; slot++) {
      const alts = Daily.swapOrder(key, POOL, slot);
      for (const alt of alts) assert.ok(!ride.has(alt.id), `${key} slot ${slot}: ${alt.id} is already in the ride`);
      assert.equal(new Set(alts.map((s) => s.id)).size, alts.length, `${key} slot ${slot}: backups repeat`);
      firsts.add(alts[0].id);
    }
    assert.equal(firsts.size, CONFIG.rounds, `${key}: every slot has its own alternate`);
  }
});

test('Daily swaps come from songs worth 55 floors', () => {
  for (const key of days(BIG, 30)) {
    for (let slot = 0; slot < CONFIG.rounds; slot++) {
      for (const alt of Daily.swapOrder(key, POOL, slot)) assert.equal(M.maxFloors(alt), 55, alt.id);
    }
  }
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
