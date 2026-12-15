/*
 * Tests for your records (js/records.js, js/lobby.js, js/talk.js):
 *   the skyline's days (one per Daily ride, empty lots for the gaps) and its
 *   stats (best floor, current and best streak, rides), from the saved Daily
 *   rides; the record crate (no repeats, newest first, backfilled only where
 *   it's certain: perfect songs and gold records); the streak plaques (7, 30,
 *   100, earned from the history or the streak, never taken down, mentioned
 *   once); localStorage blocked; the receptionist's lines; and in every lobby,
 *   at four screen sizes, the crate by the desk and the plaques on the wall
 *   clear of everything else (with nothing set, every lobby draws as before).
 * The panel itself and the whole flow are checked in real browsers.
 * Run them with:   node tests/records.test.js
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

function memoryStorage(init = {}) {
  const data = { ...init };
  return {
    data,
    get length() { return Object.keys(data).length; },
    key: (i) => Object.keys(data)[i] || null,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
  };
}
// records.js in a sandbox with a localStorage of our choosing ('blocked': one that throws)
function makeRecords(storage) {
  const sandbox = { console, Math, Number, String, Array, Object, Set, Map, JSON, Date };
  if (storage === 'blocked') Object.defineProperty(sandbox, 'localStorage', { get() { throw new Error('SecurityError'); } });
  else if (storage) sandbox.localStorage = storage;
  vm.createContext(sandbox);
  vm.runInContext(js('config.js'), sandbox);
  vm.runInContext(js('records.js'), sandbox, { filename: 'records.js' });
  return vm.runInContext('Records', sandbox);
}
const daily = (floor, day, rounds = []) => JSON.stringify({ status: 'done', day, floor, rounds });
const plain = (x) => JSON.parse(JSON.stringify(x));

// ---------- the skyline and its stats ----------
test('the saved Daily rides, oldest first; anything else in storage is left alone', () => {
  const store = memoryStorage({
    'upbeat.daily.2026-12-03': daily(40, 8), 'upbeat.daily.2026-12-01': daily(12, 6), 'upbeat.daily.2026-12-02': '{broken',
    'upbeat.daily.nope': daily(1, 1), 'upbeat.gold': '[]', 'upbeat.daily.2026-12-04': JSON.stringify({ status: 'playing', day: 9, floor: 3, rounds: [] }),
  });
  const list = makeRecords(store).dailies();
  assert.deepEqual(plain(list.map((r) => [r.date, r.floor, r.day])), [['2026-12-01', 12, 6], ['2026-12-03', 40, 8], ['2026-12-04', 3, 9]]);
});

test('one slot a day from the first ride: empty lots for the gaps; today only once it\'s ridden', () => {
  const R = makeRecords(memoryStorage());
  const list = [{ date: '2026-12-01', floor: 10 }, { date: '2026-12-02', floor: 20 }, { date: '2026-12-05', floor: 30 }];
  const slots = R.skyline(list, '2026-12-08');
  assert.deepEqual(plain(slots.map((s) => [s.date, s.ride ? s.ride.floor : null])),
    [['2026-12-01', 10], ['2026-12-02', 20], ['2026-12-03', null], ['2026-12-04', null], ['2026-12-05', 30], ['2026-12-06', null], ['2026-12-07', null]]);
  assert.equal(R.skyline([...list, { date: '2026-12-08', floor: 5 }], '2026-12-08').at(-1).date, '2026-12-08');
  assert.deepEqual(plain(R.skyline([], '2026-12-08')), []);
  // over a month boundary and a long history
  const long = Array.from({ length: 140 }, (_, i) => ({ date: R.fromDays(R.toDays('2026-07-01') + i), floor: i }));
  assert.equal(R.skyline(long, '2026-11-17').length, 140);
});

test('the stats: best Daily floor, current streak (alive today or yesterday), best streak, rides', () => {
  const R = makeRecords(memoryStorage());
  const list = ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-05', '2026-11-06'].map((date, i) => ({ date, floor: [10, 72, 30, 5, 44][i] }));
  assert.deepEqual(plain(R.stats(list, { last: '2026-11-06', count: 2 }, '2026-11-07')), { best: 72, rides: 5, current: 2, bestStreak: 3 });
  assert.equal(R.stats(list, { last: '2026-11-06', count: 2 }, '2026-11-09').current, 0, 'a streak that stopped shows as none');
  assert.equal(R.stats(list, { last: '2026-11-06', count: 12 }, '2026-11-06').bestStreak, 12, 'the streak as the game counts it');
  assert.deepEqual(plain(R.stats([], null, '2026-11-07')), { best: null, rides: 0, current: 0, bestStreak: 0 });
});

// ---------- the record crate ----------
test('collecting: no repeats, newest first, kept in localStorage', () => {
  const store = memoryStorage();
  const R = makeRecords(store);
  assert.equal(R.collect('toxic', '2026-12-01'), true);
  assert.equal(R.collect('hey-ya', '2026-12-02'), true);
  assert.equal(R.collect('toxic', '2026-12-03'), false);
  assert.deepEqual(plain(R.crate().map((e) => e.id)), ['hey-ya', 'toxic']);
  assert.deepEqual(plain(makeRecords(store).crate().map((e) => e.id)), ['hey-ya', 'toxic'], 'kept between visits');
});

const SONGS = [
  { id: 'blinding-lights', title: 'Blinding Lights', artists: [{ name: 'The Weeknd' }] },
  { id: 'levitating', title: 'Levitating', artists: [{ name: 'Dua Lipa' }], featured: [{ name: 'DaBaby' }] },
  { id: 'bad-guy', title: 'bad guy', artists: [{ name: 'Billie Eilish' }] },
];
const artistOf = (s) => (s.featured ? `${s.artists[0].name} feat. ${s.featured[0].name}` : s.artists[0].name);
test('the backfill: only what\'s certain (every fact found, or a gold record), matched by title and artist; run again, nothing doubles', () => {
  const store = memoryStorage();
  const R = makeRecords(store);
  const list = [
    { date: '2026-11-30', rounds: [
      { title: 'Blinding Lights', artist: 'The Weeknd', floors: 55, found: 11, total: 11 },        // perfect: certain
      { title: 'Levitating', artist: 'Dua Lipa feat. DaBaby', floors: 10, found: 2, total: 10 },   // artist and title, or album and country: not certain
      { title: 'Unknown Song', artist: 'Nobody', floors: 55, found: 9, total: 9 },                  // not in the song list
      { title: 'Blinding Lights', artist: 'Someone Else', floors: 55, found: 11, total: 11 },       // another artist's song of that name
    ] },
  ];
  const gold = [{ id: 'bad-guy', date: '2026-12-02' }, { id: 'gone-song', date: '2026-12-03' }, null];
  assert.equal(R.backfill(list, gold, SONGS, artistOf), 2);
  assert.deepEqual(plain(R.crate()), [{ id: 'bad-guy', at: '2026-12-02' }, { id: 'blinding-lights', at: '2026-11-30' }]);
  assert.equal(R.backfill(list, gold, SONGS, artistOf), 0);
  assert.equal(R.crate().length, 2);
});

// ---------- streak plaques ----------
const days = (from, n) => Array.from({ length: n }, (_, i) => ({ date: new Date(Date.UTC(2026, 6, 1 + from + i)).toISOString().slice(0, 10), floor: 30 }));
test('plaques: earned from the history (the day the run got there) and from the streak; never taken down', () => {
  const store = memoryStorage();
  const R = makeRecords(store);
  assert.deepEqual(plain(R.award(days(0, 6), { last: '2026-07-06', count: 6 }, '2026-07-07')), []);
  assert.deepEqual(plain(R.award(days(0, 7), { last: '2026-07-07', count: 7 }, '2026-07-07')), [{ days: 7, date: '2026-07-07' }]);
  // a break, then a long run later: 30 and 100, each dated when the run reached it
  const later = [...days(0, 7), ...days(20, 105)];
  assert.deepEqual(plain(R.award(later, { last: '2026-11-12', count: 105 }, '2026-11-12').map((p) => [p.days, p.date])), [[30, '2026-08-19'], [100, '2026-10-28']]);
  // the streak stops: the plaques stay
  R.award(later, { last: '2026-11-12', count: 105 }, '2026-12-20');
  assert.deepEqual(plain(R.plaques().map((p) => p.days)), [7, 30, 100]);
  assert.deepEqual(plain(makeRecords(store).plaques().map((p) => p.days)), [7, 30, 100], 'kept between visits');
  // a streak the game counted (its rides from before this browser kept them)
  const R2 = makeRecords(memoryStorage());
  assert.deepEqual(plain(R2.award([], { last: '2026-12-01', count: 31 }, '2026-12-02').map((p) => p.days)), [7, 30]);
});

test('each plaque is mentioned once: untold, then told', () => {
  const R = makeRecords(memoryStorage());
  R.award(days(0, 31), { last: '2026-07-31', count: 31 }, '2026-07-31');
  assert.deepEqual(plain(R.untold().map((p) => p.days)), [7, 30]);
  R.told([7, 30]);
  assert.deepEqual(plain(R.untold()), []);
  R.award(days(0, 100), { last: '2026-10-08', count: 100 }, '2026-10-08');
  assert.deepEqual(plain(R.untold().map((p) => p.days)), [100]);
});

// ---------- blocked ----------
test('localStorage blocked: not available, nothing thrown, kept in memory for this visit', () => {
  const R = makeRecords('blocked');
  assert.equal(R.available(), false);
  assert.deepEqual(plain(R.dailies()), []);
  assert.equal(R.collect('toxic', '2026-12-01'), true);
  assert.deepEqual(plain(R.crate().map((e) => e.id)), ['toxic']);
  assert.deepEqual(plain(R.award([], { last: '2026-12-01', count: 8 }, '2026-12-01').map((p) => p.days)), [7]);
  const full = memoryStorage();
  full.setItem = () => { throw new Error('QuotaExceededError'); };
  assert.equal(makeRecords(full).available(), false);
  assert.equal(makeRecords(memoryStorage()).available(), true);
});

// ---------- the receptionist ----------
const talk = (() => {
  const sandbox = { console, Math, Number, String, Array, Object, Set, Map, JSON };
  vm.createContext(sandbox);
  vm.runInContext(js('config.js'), sandbox);
  vm.runInContext(js('talk.js'), sandbox);
  return vm.runInContext('({ crateTalk, plaqueTalk, TALK })', sandbox);
})();
test('the crate and plaque lines: within 40 characters, the robot in capitals, nothing about a streak stopping', () => {
  for (let t = 0; t < 7; t++) {
    for (const n of [0, 1, 87, 9999]) for (const line of talk.crateTalk(n, t)) assert.ok(line.length <= 40, `${line} (${line.length})`);
    for (const d of [7, 30, 100]) {
      const lines = talk.plaqueTalk(d, t);
      for (const line of lines) assert.ok(line.length <= 40 && !/lost|broke|miss|again|shame|sorry/i.test(line), line);
      if (t === 5) assert.equal(lines.join(), lines.join().toUpperCase());
    }
  }
  assert.deepEqual(plain(talk.plaqueTalk(30, 2)), ['Thirty days straight.', 'We had a plaque made.']);
  assert.match(talk.crateTalk(1, 2)[0], /^1 record in/);
  assert.match(talk.crateTalk(87, 2)[0], /^87 records in/);
  assert.match(talk.crateTalk(0, 0).join(' '), /artist and title/);
});

// ---------- in the lobby ----------
function recordingCanvas() {
  const calls = [];
  const ctx = new Proxy({ fillStyle: '#000000', globalAlpha: 1 }, {
    get: (t, k) => (k === 'fillRect' ? (x, y, w, h) => calls.push({ x, y, w, h, c: t.fillStyle, a: t.globalAlpha }) : k in t ? t[k] : () => {}),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  return { canvas: { width: 300, height: 200, getContext: () => ctx, style: {} }, calls };
}
// Real layouts (from the page): [cssWidth, cssHeight, scale, where]
const SIZES = {
  desktop: [1440, 900, 4, { cx: 720, floorY: 600, doorH: 56, sign: true, quiet: { from: 680, to: 824 }, top: 181.25 }],
  laptop: [1280, 640, 3, { cx: 640, floorY: 416.09375, doorH: 52, sign: true, quiet: { from: 452.890625, to: 570 }, top: 154.375 }],
  phone: [375, 667, 3, { cx: 187.5, floorY: 440.25, doorH: 55, sign: true, quiet: { from: 482.984375, to: 601 }, top: 168.234375 }],
  small: [320, 568, 2, { cx: 160, floorY: 288, doorH: 46, sign: false, quiet: { from: 312, to: 488 }, top: 162.171875 }],
};
function makeLobby({ tier = 0, size = 'desktop', onCrate } = {}) {
  const rec = recordingCanvas();
  let seed = 12345;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const sandbox = { console, Math: Object.assign(Object.create(Math), { random }), Number, String, Array, Object, Set, Map, JSON, Float32Array, performance: { now: () => 0 },
    requestAnimationFrame: () => 1, setTimeout: () => 0, clearTimeout: () => {}, matchMedia: () => ({ matches: false }) };
  vm.createContext(sandbox);
  for (const file of ['config.js', 'avatar.js', 'spirit.js', 'elevator.js', 'receptionist.js', 'talk.js']) vm.runInContext(js(file), sandbox, { filename: file });
  let src = js('lobby.js');
  const anchor = '\n  return {\n    // cssWidth/cssHeight';
  assert.ok(src.includes(anchor));
  src = src.replace(anchor, '\n  globalThis.__ldbg = { set(o) { time = o.time; doorPos = 1; doorGoal = 1; riderT = -1; riderDone = Boolean(o.riderDone); feature = null; }, draw };' + anchor);
  vm.runInContext(src, sandbox, { filename: 'lobby.js' });
  const lobby = vm.runInContext('createLobby', sandbox)(rec.canvas, { onCrate, onSound: () => {} });
  const dbg = vm.runInContext('__ldbg', sandbox);
  const [w, h, scale, where] = SIZES[size];
  lobby.layout(w, h, scale, where);
  lobby.setTier(tier);
  const frame = (o = {}) => { dbg.set({ time: 3.21, riderDone: true, ...o }); rec.calls.length = 0; dbg.draw(); return rec.calls.slice(); };
  return { lobby, frame };
}
const hit = (a, b, gap = 1) => a && b && a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
const gold = (n) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, title: `Song ${i}`, artist: 'X', mode: i % 2 ? 'daily' : 'unlimited' }));

test('with no crate and no plaques set (the end of a ride, or before this change), every lobby draws exactly as it did', () => {
  for (let t = 0; t < 7; t++) {
    const a = makeLobby({ tier: t });
    a.lobby.setGold(gold(3));
    const before = JSON.stringify(a.frame());
    a.lobby.setCrate(null);
    a.lobby.setPlaques([]);
    assert.equal(JSON.stringify(a.frame()), before, `lobby ${t}`);
  }
});

test('the crate by the desk and the plaques on the wall: in every lobby, at every size, clear of everything else', () => {
  for (const size of Object.keys(SIZES)) {
    for (let t = 0; t < 7; t++) {
      for (const g of [0, 4, 15]) {
        const { lobby, frame } = makeLobby({ tier: t, size });
        lobby.setGold(gold(g));
        lobby.setPlaques([7, 30, 100]);
        lobby.setCrate(150);
        frame();
        const P = lobby.places();
        const tag = `lobby ${t} (${size}, ${g} gold)`;
        assert.ok(P.crate, `a crate in ${tag}`);
        assert.ok(P.crate.x >= 0 && P.crate.x + P.crate.w <= P.W, `the crate on the canvas in ${tag}`);
        const things = { bell: P.bell, receptionist: P.receptionist, rider: P.rider, elevator: P.elevator, sign: P.sign };
        for (const [k, box] of Object.entries(things)) assert.ok(!hit(P.crate, box), `the crate over the ${k} in ${tag}`);
        if (!P.crate.against) assert.ok(!hit(P.crate, P.desk, 0), `the crate over the desk in ${tag}`);
        for (const f of P.furniture) assert.ok(!hit(P.crate, f, 0), `the crate over furniture in ${tag}`);
        if (size !== 'small') assert.equal(P.plaques.length, 3, `all three plaques in ${tag}`);
        assert.ok(P.plaques.length >= 1, `a plaque in ${tag}`);
        for (const q of P.plaques) {
          for (const [k, box] of Object.entries({ ...things, desk: P.desk, crate: P.crate })) assert.ok(!hit(q, box), `plaque ${q.days} over the ${k} in ${tag}`);
          for (const gb of P.gold) assert.ok(!hit(q, gb), `plaque ${q.days} over a gold record in ${tag}`);
          for (const q2 of P.plaques) if (q2 !== q) assert.ok(!hit(q, q2), `plaques over each other in ${tag}`);
          assert.ok(q.x >= 0 && q.x + q.w <= P.W && q.y >= Math.floor(SIZES[size][3].top / SIZES[size][2]), `plaque ${q.days} on the wall in ${tag}`);
        }
      }
    }
  }
});

test('the gold records hang exactly where they did when the plaques fit beside them; on a full phone wall they fold into "+N"', () => {
  for (let t = 0; t < 7; t++) {
    const a = makeLobby({ tier: t, size: 'desktop' });
    a.lobby.setGold(gold(15));
    a.frame();
    const before = JSON.stringify(a.lobby.goldPlaces());
    a.lobby.setPlaques([7, 30, 100]);
    a.frame();
    assert.equal(JSON.stringify(a.lobby.goldPlaces()), before, `lobby ${t}`);
  }
  const b = makeLobby({ tier: 1, size: 'phone' });
  b.lobby.setGold(gold(15));
  b.frame();
  const full = b.lobby.goldPlaces().length;
  b.lobby.setPlaques([7, 30, 100]);
  b.frame();
  assert.ok(b.lobby.goldPlaces().length < full && b.lobby.goldPlaces().some((p) => p.name === 'goldMore'), 'some fold into the "+N" plaque');
});

test('the crate\'s sleeves grow with the collection; clicking it opens your records', () => {
  const counts = [];
  for (const n of [0, 1, 25, 100, 300]) {
    const { lobby, frame } = makeLobby({ tier: 2 });
    lobby.setCrate(n);
    const calls = frame();
    const c = lobby.places().crate;
    counts.push(calls.filter((r) => r.y < c.y + 3 && r.x >= c.x && r.x < c.x + c.w && r.w === 2).length);
  }
  assert.deepEqual(counts.map((n) => n - counts[0]), [0, 1, 2, 3, 4]);   // (two-pixel-wide sleeves over the crate's top)
  let opened = 0;
  const { lobby, frame } = makeLobby({ tier: 4, onCrate: () => opened++ });
  lobby.setCrate(12);
  frame();
  const c = lobby.places().crate;
  assert.equal(lobby.hotspotAt(c.x + 5, c.y + 6), 'crate');
  lobby.poke(c.x + 5, c.y + 6);
  assert.equal(opened, 1);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
