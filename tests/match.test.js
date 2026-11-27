/*
 * Tests for the guess-checking logic and the song data.
 * Run them with:   node tests/match.test.js
 * (You need Node.js installed: https://nodejs.org)
 */
const assert = require('node:assert/strict');

// The game files expect CONFIG, FLOORS, etc. to be globals (like in the browser).
Object.assign(globalThis, require('../js/config.js'));
const { SONGS } = require('../js/songs.js');
const M = require('../js/match.js');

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

const song = (id) => SONGS.find((s) => s.id === id);
function newRound(id) {
  const s = song(id);
  return { song: s, slots: M.buildSlots(s), revealed: new Set(), yearUsed: false };
}
function guess(round, text) {
  const res = M.evaluateGuess(text, round);
  res.hits.forEach((h) => round.revealed.add(h));
  if (res.year) round.yearUsed = true;
  return res;
}

// ---------- text helpers ----------
test('normalize strips case, accents, punctuation and a leading "the"', () => {
  assert.equal(M.normalize('The Weeknd'), 'weeknd');
  assert.equal(M.normalize('Beyoncé'), 'beyonce');
  assert.equal(M.normalize("Short n' Sweet"), 'short n sweet');
  assert.equal(M.normalize('...Baby One More Time'), 'baby one more time');
});

test('compact treats synth-pop, synth pop and synthpop the same', () => {
  assert.equal(M.compact('Synth-pop'), M.compact('synth pop'));
  assert.equal(M.compact('synthpop'), M.compact('Synth-Pop'));
});

test('typos are forgiven on longer answers', () => {
  assert.ok(M.isMatch('the weekend', 'The Weeknd'));
  assert.ok(M.isMatch('blinding light', 'Blinding Lights'));
  assert.ok(!M.isMatch('MJ', 'MK'));
  assert.ok(!M.isMatch('1988', '1989'));
});

test('parseYear reads years', () => {
  assert.equal(M.parseYear('2019'), 2019);
  assert.equal(M.parseYear("'98"), 1998);
  assert.equal(M.parseYear("'21"), 2021);
  assert.equal(M.parseYear('21'), null);
  assert.equal(M.parseYear('banana'), null);
});

// ---------- guesses ----------
test('Shake It Off: artist, album "1989", year and credits', () => {
  const r = newRound('shake-it-off');
  assert.deepEqual(guess(r, 'taylor swift').hits, ['artist-0']);
  assert.deepEqual(guess(r, '1989').hits, ['album'], '"1989" is the album, not a year guess');
  assert.equal(r.yearUsed, false);
  const y = guess(r, '2014');
  assert.equal(y.year.floors, FLOORS.yearExact);
  assert.ok(guess(r, '2015').yearAlreadyUsed, 'only one year guess per song');
  assert.equal(guess(r, 'Martin').hits.length, 1, 'surname alone works for credits');
  assert.equal(guess(r, 'dance pop').hits[0], 'subgenre');
  assert.ok(guess(r, 'pop').popHint);
});

test('Taylor Swift is not a guessable credit on her own song', () => {
  const r = newRound('shake-it-off');
  const credits = r.slots.filter((s) => s.cat === 'credit').map((s) => s.display);
  assert.deepEqual(credits, ['Max Martin', 'Shellback']);
});

test('lists of names: hits count, a wrong name costs a strike', () => {
  const r = newRound('shake-it-off');
  const both = guess(r, 'Max Martin and Shellback');
  assert.equal(both.hits.length, 2);
  assert.equal(both.strike, false);
  const r2 = newRound('shake-it-off');
  const mixed = guess(r2, 'Max Martin & RedOne');
  assert.equal(mixed.hits.length, 1);
  assert.equal(mixed.strike, true);
});

test('wrong guesses are strikes, repeats are not', () => {
  const r = newRound('blinding-lights');
  assert.ok(guess(r, 'Beyonce').strike);
  guess(r, 'the weeknd');
  const again = guess(r, 'weeknd');
  assert.ok(again.already);
  assert.ok(!again.strike);
});

test('year scoring: exact, off by one, off by two, way off', () => {
  const s = song('blinding-lights');
  assert.equal(M.yearFloors(2019, s), FLOORS.yearExact);
  assert.equal(M.yearFloors(2020, s), FLOORS.yearOff1);
  assert.equal(M.yearFloors(2017, s), FLOORS.yearOff2);
  assert.equal(M.yearFloors(2005, s), 0);
  assert.equal(M.yearFloors(2003, song('toxic')), FLOORS.yearExact, 'altYears count as exact');
});

test('featured artists and stripped titles', () => {
  const r = newRound('uptown-funk');
  assert.deepEqual(guess(r, 'Bruno Mars').hits, ['featured-0']);
  const r2 = newRound('single-ladies');
  assert.deepEqual(guess(r2, 'single ladies').hits, ['title']);
  assert.deepEqual(guess(r2, 'put a ring on it').hits, []); // already found = no new hit
});

test('duos: "Bloodshy & Avant" finds both producers', () => {
  const r = newRound('toxic');
  assert.equal(guess(r, 'Bloodshy & Avant').hits.length, 2);
});

// ---------- song data sanity checks ----------
test('every song has the required fields', () => {
  const ids = new Set();
  for (const s of SONGS) {
    const where = `song "${s.id}"`;
    assert.ok(s.id && !ids.has(s.id), `${where}: missing or duplicate id`);
    ids.add(s.id);
    assert.ok(s.title, `${where}: no title`);
    assert.ok(s.artists && s.artists.length, `${where}: no artists`);
    assert.ok(s.album, `${where}: no album`);
    assert.ok(Number.isInteger(s.year) && s.year > 1900, `${where}: bad year`);
    assert.ok(s.subgenres && s.subgenres.length, `${where}: no subgenres`);
    assert.ok(s.credits && s.credits.length, `${where}: no credits`);
    for (const c of s.credits) assert.ok(c.roles && c.roles.length, `${where}: credit ${c.name} has no roles`);
  }
});

test('every song has at least one guessable songwriter/producer', () => {
  for (const s of SONGS) {
    const credits = M.buildSlots(s).filter((slot) => slot.cat === 'credit');
    assert.ok(credits.length > 0, `${s.id} has no guessable credits`);
  }
});

test('no answer accidentally matches a different slot on the same song', () => {
  for (const s of SONGS) {
    const slots = M.buildSlots(s).filter((slot) => slot.answers);
    for (const a of slots) {
      for (const answer of a.answers) {
        for (const b of slots) {
          if (a === b) continue;
          // A title track (song and album share a name) is allowed.
          const titleTrack = ['title', 'album'].includes(a.cat) && ['title', 'album'].includes(b.cat);
          // Duos credited under one name are allowed (e.g. "Stargate").
          const sharedAlias = a.cat === 'credit' && b.cat === 'credit';
          if (titleTrack || sharedAlias) continue;
          assert.ok(!M.slotMatches(answer, b),
            `${s.id}: "${answer}" (${a.cat}) also matches ${b.cat} "${b.display}"`);
        }
      }
    }
  }
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
