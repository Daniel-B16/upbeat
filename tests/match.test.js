/*
 * Tests for the guess-checking logic and the song data.
 * Run them with:   node tests/match.test.js
 * (You need Node.js installed: https://nodejs.org)
 */
const assert = require('node:assert/strict');

// The game files expect CONFIG, FLOORS, etc. to be globals (like in the browser).
Object.assign(globalThis, require('../js/config.js'));
const { SONGS } = require('../js/songs.js');
const { CHART_SONGS } = require('../js/songs-charts.js');
const M = require('../js/match.js');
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

const song = (id) => ALL.find((s) => s.id === id);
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
  assert.deepEqual(guess(r, 'dance pop').hits, ['genre']);
  assert.ok(guess(r, 'pop').already, '"pop" is the same genre slot');
});

// ---------- genres ----------
test('a broad genre counts: "pop" for a dance-pop song', () => {
  const r = newRound('shake-it-off');
  assert.deepEqual(guess(r, 'pop').hits, ['genre']);
});

test('broad genres cover the usual ways of saying them', () => {
  const has = (genres, answer) => M.genreAnswers(genres).some((a) => M.isMatch(answer, a));
  assert.ok(has(['Contemporary R&B'], 'R&B'));
  assert.ok(has(['Contemporary R&B'], 'rnb'));
  assert.ok(has(['Trap'], 'hip hop'));
  assert.ok(has(['Pop rap'], 'rap'));
  assert.ok(has(['Pop rap'], 'Hip-Hop'));
  assert.ok(has(['Country pop'], 'country'));
  assert.ok(has(['Tropical house'], 'EDM'));
  assert.ok(has(['Reggaeton'], 'latin'));
  assert.ok(has(['Pop punk'], 'rock'));
});

test('a broad genre is dropped when it sounds like another answer', () => {
  const s = { id: 'x', title: 'Cake', artists: [{ name: 'DNCE' }], year: 2015, genres: ['Disco-pop'], credits: [] };
  const genre = M.buildSlots(s).find((slot) => slot.cat === 'genre');
  assert.ok(genre.answers.includes('Pop'));
  assert.ok(!genre.answers.includes('Dance'), '"Dance" would also match DNCE');
});

test('broad genres do not overreach', () => {
  const has = (genres, answer) => M.genreAnswers(genres).some((a) => M.isMatch(answer, a));
  assert.ok(!has(['Reggaeton'], 'reggae'), 'reggaeton is not reggae');
  assert.ok(!has(['Dancehall'], 'dance'), 'dancehall is not dance');
  assert.ok(!has(['R&B'], 'blues'), 'rhythm and blues is not blues');
  assert.ok(!has(['Hip hop'], 'pop'), 'hip hop is not pop');
  assert.ok(!has(['Soft rock'], 'pop'));
});

test('a song without an album or genres has no slot for them', () => {
  const s = { id: 'x', title: 'Song', artists: [{ name: 'Someone' }], year: 2001, genres: [], credits: [] };
  const cats = M.buildSlots(s).map((slot) => slot.cat);
  assert.deepEqual(cats, ['artist', 'title', 'year']);
});

test('Taylor Swift is not a guessable credit on her own song', () => {
  const r = newRound('shake-it-off');
  const credits = r.slots.filter((s) => s.cat === 'credit').map((s) => s.display);
  assert.deepEqual(credits, ['Max Martin', 'Shellback']);
});

test('lists of names: every name that matches counts, no penalty for the rest', () => {
  const r = newRound('shake-it-off');
  const both = guess(r, 'Max Martin and Shellback');
  assert.equal(both.hits.length, 2);
  assert.equal(both.miss, false);
  const r2 = newRound('shake-it-off');
  const mixed = guess(r2, 'Max Martin & RedOne');
  assert.equal(mixed.hits.length, 1);
  assert.equal(mixed.miss, false);
});

test('four misses, then a right answer, a repeat and a second year guess', () => {
  const r = newRound('blinding-lights');
  for (const wrong of ['Beyonce', 'Thriller', 'polka', 'Mozart']) {
    const res = guess(r, wrong);
    assert.ok(res.miss, `"${wrong}" is a miss`);
    assert.equal(res.hits.length, 0);
  }
  const right = guess(r, 'the weeknd');
  assert.deepEqual(right.hits, ['artist-0'], 'still guessing after four misses');
  const repeat = guess(r, 'weeknd');
  assert.ok(repeat.already, 'a repeat is recognised');
  assert.equal(repeat.hits.length, 0, 'and earns nothing');
  assert.ok(!repeat.miss);
  const first = guess(r, '2018');
  assert.equal(first.year.guess, 2018, 'a wrong year still uses the one year guess');
  assert.equal(r.yearUsed, true);
  const second = guess(r, '2019');
  assert.ok(second.yearAlreadyUsed, 'second year guess: year guess used');
  assert.equal(second.year, null, 'it earns nothing, even though 2019 is right');
  assert.deepEqual(guess(r, 'After Hours').hits, ['album'], 'other guesses stay open');
});

test('numbers check titles and albums before years', () => {
  const s = { id: 'x', title: '1999', artists: [{ name: 'Prince' }], album: 'Purple Rain', year: 1982, genres: ['Funk'], credits: [] };
  const r = { song: s, slots: M.buildSlots(s), revealed: new Set(), yearUsed: false };
  assert.deepEqual(guess(r, '1999').hits, ['title'], '"1999" is the title');
  assert.equal(r.yearUsed, false, 'and the year guess is still unused');
  const stated = guess(r, 'year 1999');
  assert.equal(stated.year.guess, 1999, '"year 1999" is a year guess');
  assert.equal(stated.year.floors, 0, '(a wrong one: it came out in 1982)');
  assert.equal(r.yearUsed, true);
});

test('"year 2019" and "yr \'19" are explicit year guesses', () => {
  assert.equal(M.explicitYear('year 2019'), 2019);
  assert.equal(M.explicitYear("Yr '19"), 2019);
  assert.equal(M.explicitYear('year: 1985'), 1985);
  assert.equal(M.explicitYear('2019'), null);
  assert.equal(M.explicitYear('Yearbook'), null);
  const r = newRound('blinding-lights');
  assert.equal(guess(r, 'year 2019').year.floors, FLOORS.yearExact);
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
  const tracks = new Set();
  for (const s of ALL) {
    const where = `song "${s.id}"`;
    assert.ok(s.id && !ids.has(s.id), `${where}: missing or duplicate id`);
    ids.add(s.id);
    assert.ok(Number.isInteger(s.itunesId) && !tracks.has(s.itunesId), `${where}: missing or duplicate itunesId`);
    tracks.add(s.itunesId);
    assert.ok(s.title, `${where}: no title`);
    assert.ok(s.artists && s.artists.length, `${where}: no artists`);
    for (const a of [...s.artists, ...(s.featured || [])]) assert.ok(a.name, `${where}: an artist has no name`);
    assert.ok(Number.isInteger(s.year) && s.year >= 1950 && s.year <= 2026, `${where}: bad year ${s.year}`);
    assert.ok(Array.isArray(s.genres), `${where}: no genres list`);
    assert.ok(Array.isArray(s.credits), `${where}: no credits list`);
    for (const c of s.credits) {
      assert.ok(c.name, `${where}: a credit has no name`);
      assert.ok(c.roles && c.roles.length && c.roles.every((r) => r === 'writer' || r === 'producer'),
        `${where}: credit ${c.name} has bad roles`);
    }
  }
});

test('the hand-made songs are complete', () => {
  for (const s of SONGS) {
    assert.ok(s.album, `${s.id}: no album`);
    assert.ok(s.genres.length, `${s.id}: no genres`);
    assert.ok(M.buildSlots(s).some((slot) => slot.cat === 'credit'), `${s.id} has no guessable credits`);
  }
});

test('there are 1,000 chart hits, released 1980 or later', () => {
  assert.equal(CHART_SONGS.length, 1000);
  for (const s of CHART_SONGS) {
    assert.ok(s.year >= 1980, `${s.id}: released ${s.year}`);
    assert.ok(s.billboard && s.billboard.year >= 1980, `${s.id}: no Billboard year`);
  }
});

test('almost every chart hit has an album, a genre and a credit to find', () => {
  const missing = (test) => CHART_SONGS.filter((s) => !test(s)).length;
  assert.ok(missing((s) => s.album) <= 50, `${missing((s) => s.album)} songs have no album`);
  assert.ok(missing((s) => s.genres.length) <= 20, `${missing((s) => s.genres.length)} songs have no genre`);
  const noCredit = missing((s) => M.buildSlots(s).some((slot) => slot.cat === 'credit'));
  assert.ok(noCredit <= 60, `${noCredit} songs have no guessable credit`);
});

// Songs where two answers really do sound alike: "Roses" featuring Rozes.
const SOUNDALIKES = new Set(['roses']);

test('no answer accidentally matches a different slot on the same song', () => {
  for (const s of ALL) {
    if (SOUNDALIKES.has(s.id)) continue;
    const slots = M.buildSlots(s).filter((slot) => slot.answers);
    for (const a of slots) {
      for (const answer of a.answers) {
        for (const b of slots) {
          if (a === b) continue;
          // A title track (song and album share a name) is allowed.
          const titleTrack = ['title', 'album'].includes(a.cat) && ['title', 'album'].includes(b.cat);
          // So is a self-titled album ("Whitney Houston" by Whitney Houston).
          const selfTitled = ['artist', 'featured', 'album'].includes(a.cat) && ['artist', 'featured', 'album'].includes(b.cat)
            && [a.cat, b.cat].includes('album');
          // Duos credited under one name are allowed (e.g. "Stargate").
          const sharedAlias = a.cat === 'credit' && b.cat === 'credit';
          if (titleTrack || selfTitled || sharedAlias) continue;
          assert.ok(!M.slotMatches(answer, b),
            `${s.id}: "${answer}" (${a.cat}) also matches ${b.cat} "${b.display}"`);
        }
      }
    }
  }
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
