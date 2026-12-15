/*
 * Tests for sharing a ride and challenging a friend:
 *   the share text (share-card.js): two lines, no average and no link;
 *   the share picture's letters and layout (every zone's name, the mode line
 *   and the floors row fit, in letters the game has);
 *   the challenge link (challenge.js): short, round-trips, every song has its
 *   own hash, and anything broken or edited is turned away;
 *   the elevator's still picture (elevator.js still()) and the VS screen's
 *   FRIEND tag (compare.js).
 * The picture itself, the share sheet and the whole challenge loop need a real
 * browser: they're checked there, not here.
 * Run them with:   node tests/challenge.test.js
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

// The game's own scripts, as the page loads them (no DOM needed for these)
const sandbox = {
  console, Math, Number, String, Array, Object, Set, Map, JSON, Date, URL, URLSearchParams, btoa, atob,
  performance: { now: () => 0 }, requestAnimationFrame: () => 1,
};
vm.createContext(sandbox);
for (const file of ['config.js', 'songs.js', 'songs-charts.js', 'songs-bonus.js', 'daily.js', 'artist-names.js', 'match.js', 'challenge.js', 'avatar.js', 'spirit.js', 'elevator.js']) {
  vm.runInContext(js(file), sandbox, { filename: file });
}
// lobby.js's sign letters (the rest of lobby.js needs a page)
const signSrc = js('lobby.js');
vm.runInContext(signSrc.slice(signSrc.indexOf('const SIGN_GLYPHS'), signSrc.indexOf('// How wide a line of sign text is')), sandbox);
vm.runInContext(js('share-card.js'), sandbox, { filename: 'share-card.js' });
const { SONGS, TIERS, Challenge, ShareCard, maxFloors, Daily, SIGN_GLYPHS, GLYPHS } = vm.runInContext('({ SONGS, TIERS, Challenge, ShareCard, maxFloors, Daily, SIGN_GLYPHS, GLYPHS })', sandbox);
const pool = Daily.ridePool(SONGS);
const five = Array.from(pool.slice(100, 105), (s) => s.id);

// ---------- the share text ----------
const ride = (mode, floor, floors, extra = {}) => ({ mode, day: 19, floor, rounds: floors.map((f) => ({ title: 'A song', artist: 'Someone', floors: f })), ...extra });

test('Daily share text: two lines, no average, no link', () => {
  const text = ShareCard.text(ride('daily', 72, [8, 15, 5, 20, 24], { average: 45 }));
  assert.equal(text, 'UPBEAT Daily #19 🛗 Floor 72 · Penthouse Suites\n⬆8 ⬆15 ⬆5 ⬆20 ⬆24');
  assert.ok(!/average|http|playupbeat/i.test(text));
});

test('Unlimited share text: the same two lines, "Unlimited" for the ride', () => {
  assert.equal(ShareCard.text(ride('unlimited', 187, [41, 33, 55, 38, 20])), 'UPBEAT Unlimited 🛗 Floor 187 · Spirit Realm\n⬆41 ⬆33 ⬆55 ⬆38 ⬆20');
  assert.equal(ShareCard.text(ride('unlimited', 0, [0, 0, 0, 0, 0])), 'UPBEAT Unlimited 🛗 Floor G · Condemned Lobby\n⬆0 ⬆0 ⬆0 ⬆0 ⬆0');
});

test('no song titles in the share text (a Daily stays a surprise)', () => {
  const text = ShareCard.text({ mode: 'daily', day: 3, floor: 30, rounds: [{ title: 'Secret Song', artist: 'Hidden', floors: 30 }] });
  assert.ok(!/Secret|Hidden/.test(text));
});

test('the picture file names', () => {
  assert.equal(ShareCard.fileName(ride('daily', 72, [])), 'upbeat-daily-19.png');
  assert.equal(ShareCard.fileName(ride('unlimited', 87, [])), 'upbeat-unlimited-floor-87.png');
});

// ---------- the picture's letters and layout ----------
test('the picture has a letter for everything it writes', () => {
  const lines = [...TIERS.map((t) => t.name.toUpperCase()), 'DAILY #0123456789 · FLOOR G', 'UNLIMITED'];
  for (const line of lines) {
    for (const ch of line) {
      const known = ch === ' ' || ch === '#' || ch === '·' || (ch >= '0' && ch <= '9' ? GLYPHS[ch] : SIGN_GLYPHS[ch]);
      assert.ok(known, `no letter for "${ch}" in "${line}"`);
    }
  }
});

test('every zone\'s name fits the picture at double size; the mode line and the floors row fit too', () => {
  const W = ShareCard.GRID;
  for (const t of TIERS) assert.ok(ShareCard.lineWidth(t.name.toUpperCase()) * 2 <= W - 12, `${t.name} is too wide`);
  assert.ok(ShareCard.lineWidth('UNLIMITED · FLOOR 300') <= W - 12);
  assert.ok(ShareCard.lineWidth('DAILY #9999 · FLOOR 300') <= W - 12);
  // the widest floors row: five songs of 60 floors (the most one can give), at double size, 5 apart
  const row = 5 * ShareCard.lineWidth('^60') * 2 + 4 * 5 * 2;
  assert.ok(row <= W - 8, `the floors row is ${row} wide`);
});

test('a picture is 600 × 600, drawn crisp: whole-number scales', () => {
  assert.equal(ShareCard.SIZE, 600);
  assert.equal(ShareCard.GRID * ShareCard.SCALE, 600);
  assert.ok(Number.isInteger(ShareCard.SCALE));
  assert.ok(!/drawImage\([^)]*(artwork|cover)/i.test(js('share-card.js')), 'no album art is drawn into it');
});

// ---------- the challenge link ----------
test('every song has its own hash (so a link always names the right songs)', () => {
  const seen = new Map();
  for (const song of SONGS) {
    const k = Challenge.songKey(song.id);
    assert.ok(!seen.has(k) || seen.get(k) === song.id, `${song.id} and ${seen.get(k)} share a hash`);
    seen.set(k, song.id);
  }
});

test('a link round-trips: the same songs in the same order, each one\'s floors and the total', () => {
  const code = Challenge.encode(five, [8, 15, 5, 20, 24]);
  assert.match(code, /^[A-Za-z0-9_-]+$/);
  assert.equal(code.length, 40, 'five songs make a 40-letter code');
  const back = Challenge.decode(code, SONGS, maxFloors);
  assert.deepEqual(Array.from(back.songs, (s) => s.id), five);
  assert.deepEqual(Array.from(back.floors), [8, 15, 5, 20, 24]);
  assert.equal(back.total, 72);
  const link = Challenge.link(code, 'https://playupbeat.io/?season=winter#top');
  assert.equal(link, `https://playupbeat.io/?c=${code}`);
  assert.ok(link.length < 70, 'short');
  assert.equal(Challenge.fromAddress(new URL(link).search, SONGS, maxFloors).total, 72);
});

test('a link with all floors as high as the songs go is fine; a full stop after it is ignored', () => {
  const max = five.map((id) => maxFloors(SONGS.find((s) => s.id === id)));
  const code = Challenge.encode(five, max);
  assert.equal(Challenge.decode(code, SONGS, maxFloors).total, max.reduce((a, b) => a + b, 0));
  assert.ok(Challenge.decode(`${code}.`, SONGS, maxFloors));
  assert.ok(Challenge.decode(`${code})`, SONGS, maxFloors));
});

function fnv(values) { let h = 2166136261; for (const v of values) { h ^= v; h = Math.imul(h, 16777619); } return h >>> 0; }
const bytesOf = (code) => [...Buffer.from(code, 'base64url')];
const forge = (bytes) => Buffer.from([...bytes, fnv(bytes) & 255]).toString('base64url');   // an edit with the check byte fixed up

test('broken and edited links are turned away (null), never an error', () => {
  const code = Challenge.encode(five, [8, 15, 5, 20, 24]);
  const raw = bytesOf(code).slice(0, -1);
  const tooMany = raw.slice(); tooMany[22] = 99; tooMany[27] = (99 + 15 + 5 + 20 + 24) & 255; tooMany[26] = (99 + 15 + 5 + 20 + 24) >> 8;
  const badTotal = raw.slice(); badTotal[28] = 71;
  const changed = code.slice(0, 15) + (code[15] === 'Q' ? 'R' : 'Q') + code.slice(16);
  const bad = {
    'nothing': '', 'garbage': 'hello-world', 'not base64': '%%%%', 'cut short': code.slice(0, -4), 'too long': code + 'AAAA',
    'a letter changed': changed, 'impossible floors': forge(tooMany), 'a total that doesn\'t add up': forge(badTotal),
    'another version': forge([2, ...raw.slice(1)]), 'no songs': forge([1, 0, 0, 0]),
    'the same song twice': Challenge.encode([five[0], five[0], five[2], five[3], five[4]], [1, 2, 3, 4, 5]),
    'a song the game doesn\'t have': Challenge.encode(['no-such-song', ...five.slice(1)], [1, 2, 3, 4, 5]),
    'very long': 'A'.repeat(500),
  };
  for (const [name, c] of Object.entries(bad)) assert.equal(Challenge.decode(c, SONGS, maxFloors), null, name);
  assert.equal(Challenge.fromAddress('?season=winter', SONGS, maxFloors), null);
  assert.equal(Challenge.fromAddress('?c=', SONGS, maxFloors), null);
});

test('the words: the share line, the lobby line and how you did', () => {
  assert.equal(Challenge.shareLine(87), 'Can you beat floor 87 on Upbeat?');
  assert.equal(Challenge.shareLine(0), 'Can you beat the ground floor on Upbeat?');
  assert.equal(Challenge.lobbyLine(87), 'A friend reached floor 87. Can you beat it?');
  assert.equal(Challenge.verdict(92, 87).text, 'You beat your friend by 5 floors!');
  assert.equal(Challenge.verdict(88, 87).text, 'You beat your friend by 1 floor!');
  assert.equal(Challenge.verdict(80, 87).text, '7 floors short of your friend');
  assert.equal(Challenge.verdict(87, 87).text, 'A tie with your friend!');
  assert.equal(Challenge.verdict(80, 87).tone, 'bad');
});

// ---------- the elevator's still picture ----------
function fakeCanvas() {
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  return { width: 150, height: 109, getContext: () => ctx };
}
test('still(): the car stands at the floor, doors open; the Spirit Realm\'s sky shows from its first floor', () => {
  const createElevator = vm.runInContext('createElevator', sandbox);
  for (const [floor, spirit] of [[0, false], [72, false], [149, false], [150, true], [260, true]]) {
    const e = createElevator(fakeCanvas());
    e.still(floor);
    assert.equal(e.doorsShut(), false, `floor ${floor}: doors open`);
    assert.equal(e.isMoving(), false);
    assert.equal(e.spiritState().done, spirit, `floor ${floor}`);
    assert.deepEqual(Array.from(e.spiritState().covers), [], 'no covers (nothing from another site)');
  }
});

// ---------- the VS screen's tag ----------
test('the VS screen tags the left car AVG, or FRIEND after a challenge ride', () => {
  const asked = [];
  const box = { console, Math, Number, String, Array, Object, Set, Map, JSON, performance: { now: () => 0 }, requestAnimationFrame: () => 1 };
  vm.createContext(box);
  for (const file of ['config.js', 'spirit.js', 'elevator.js']) vm.runInContext(js(file), box);
  box.__asked = asked;
  vm.runInContext("const SIGN_GLYPHS = new Proxy({ ' ': ['0', '0', '0', '0', '0'] }, { get: (t, k) => { __asked.push(k); return t[k] || ['000', '000', '000', '000', '000']; } });", box);
  vm.runInContext(js('compare.js'), box);
  const calls = [];
  const ctx = { fillStyle: '', globalAlpha: 1, fillRect() { calls.push(1); } };
  const compare = vm.runInContext('createCompare', box)({ width: 200, height: 150, getContext: () => ctx });
  const letters = () => asked.splice(0).filter((k) => typeof k === 'string' && /^[A-Z]$/.test(k)).join('');
  // (the G of AVG is the floor display's own digit-font G, so only "AV" comes from the sign letters)
  compare.drawFrame({ center: 40, floorH: 20, spread: 1 }, 40, 46, true, 1);
  assert.match(letters(), /AV/);
  compare.play(42, 46, { label: 'FRIEND' });
  compare.stop();
  compare.drawFrame({ center: 44, floorH: 20, spread: 1 }, 42, 46, true, 1);
  const tags = letters();
  assert.match(tags, /FRIEND/);
  assert.doesNotMatch(tags, /AV/);
  compare.play(40, 46);   // a Daily ride again: back to AVG
  compare.stop();
  compare.drawFrame({ center: 44, floorH: 20, spread: 1 }, 40, 46, true, 1);
  assert.match(letters(), /AV/);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
