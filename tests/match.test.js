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
const newRound = (id) => M.startScoring(typeof id === 'string' ? song(id) : id);
const guess = (round, text) => M.scoreGuess(text, round);
const cats = (res) => res.found.map((f) => f.slot.cat);

// Play a song perfectly: name every fact and the exact year.
function perfectAnswers(round) {
  const answers = [];
  for (const slot of round.slots) {
    if (slot.cat === 'year') continue;
    if (slot.cat === 'link' && answers.filter((a) => a.link).length >= CONFIG.paidConnections) continue;
    // (the first answer you can type: "×" is Ed Sheeran's album, "Multiply" is how you type it)
    answers.push({ text: slot.answers.find((a) => M.compact(a)) || slot.answers[0], link: slot.cat === 'link' });
  }
  return [...answers.map((a) => a.text), `year ${round.song.year}`];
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

// ---------- the floor table ----------
test('the floors per fact match the table', () => {
  assert.deepEqual(
    [FLOORS.artist, FLOORS.title, FLOORS.genre, FLOORS.country, FLOORS.decade, FLOORS.yearExact, FLOORS.album, FLOORS.connection],
    [4, 6, 3, 2, 3, 8, 8, 12],
  );
  assert.equal(CONFIG.paidConnections, 2);
  assert.equal(M.PERFECT_FLOORS, 55);
});

test('the zones start at the agreed entry floors', () => {
  assert.deepEqual(TIERS.map((t) => [t.name, t.from]), [
    ['Condemned Lobby', 0], ['Walk-up Offices', 10], ['Grand Hotel', 25], ['Sky Tower', 45],
    ['Penthouse Suites', 70], ['Orbital Deck', 100], ['Spirit Realm', 150],
  ]);
});

test('landing exactly on a zone\'s entry floor opens that zone; one floor short does not', () => {
  for (const [i, t] of TIERS.entries()) {
    assert.equal(tierForFloor(t.from), i, `${t.name} opens on floor ${t.from}`);
    if (t.from > 0) assert.equal(tierForFloor(t.from - 1), i - 1, `floor ${t.from - 1} is still ${TIERS[i - 1].name}`);
  }
  assert.equal(TIERS[tierForFloor(150)].name, 'Spirit Realm');
  assert.equal(TIERS[tierForFloor(149)].name, 'Orbital Deck');
});

test('a perfect song is worth 4 + 6 + 3 + 2 + 8 + 8 + 12 + 12 = 55', () => {
  const parts = [FLOORS.artist, FLOORS.title, FLOORS.genre, FLOORS.country, FLOORS.album, FLOORS.yearExact, FLOORS.connection, FLOORS.connection];
  assert.equal(parts.reduce((a, b) => a + b, 0), 55);
});

test('outcome 1: artist plus title earns 10 floors', () => {
  const r = newRound('blinding-lights');
  assert.equal(guess(r, 'The Weeknd').gained + guess(r, 'Blinding Lights').gained, 10);
  assert.equal(r.floors, 10);
  assert.equal(TIERS[tierForFloor(10)].name, 'Walk-up Offices');
});

test('outcome 2: five perfect songs earn 275 floors', () => {
  const ride = ALL.filter(M.canBePerfect).slice(0, 5);
  let total = 0;
  for (const s of ride) {
    const r = newRound(s);
    for (const text of perfectAnswers(r)) guess(r, text);
    assert.equal(r.floors, 55, `${s.id}: a perfect song is 55 floors`);
    assert.ok(M.roundComplete(r), `${s.id}: and the song ends early`);
    total += r.floors;
  }
  assert.equal(total, 275);
});

test('outcome 3: 55 + 55 + 55 + 43 + 43 = 251 reaches the Spirit Realm', () => {
  const ride = ALL.filter(M.canBePerfect).slice(10, 15);
  const scores = ride.map((s, i) => {
    const r = newRound(s);
    let answers = perfectAnswers(r);
    // The last two songs: miss one connection (43 floors)
    if (i >= 3) answers = answers.filter((a) => a !== r.slots.find((slot) => slot.cat === 'link').answers[0]);
    for (const text of answers) guess(r, text);
    return r.floors;
  });
  assert.deepEqual(scores, [55, 55, 55, 43, 43]);
  const total = scores.reduce((a, b) => a + b, 0);
  assert.equal(total, 251);
  assert.equal(TIERS[tierForFloor(total)].name, 'Spirit Realm', 'by score alone');
  assert.equal(TIERS[tierForFloor(149)].name, 'Orbital Deck');
});

// ---------- guesses ----------
test('no category needed: any fact can be typed in the one box', () => {
  const r = newRound('shake-it-off');
  assert.deepEqual(cats(guess(r, 'taylor swift')), ['artist']);
  assert.deepEqual(cats(guess(r, '1989')), ['album'], '"1989" is the album, not a year guess');
  assert.equal(r.yearUsed, false);
  assert.equal(guess(r, '2014').year.floors, FLOORS.yearExact);
  assert.ok(guess(r, '2015').yearAlreadyUsed, 'only one year guess per song');
  assert.deepEqual(cats(guess(r, 'Martin')), ['link'], 'a surname alone works for people');
  assert.deepEqual(cats(guess(r, 'dance pop')), ['genre']);
  assert.ok(guess(r, 'pop').already, '"pop" is the same genre slot');
  assert.deepEqual(cats(guess(r, 'USA')), ['country']);
});

test('countries: common names, demonyms and typos', () => {
  const has = (countries, answer) => M.countryAnswers(countries).some((a) => M.isMatch(answer, a));
  for (const a of ['United States', 'USA', 'US', 'America', 'american', 'U.S.A.', 'United Staets']) assert.ok(has(['United States'], a), a);
  for (const a of ['UK', 'Britain', 'British', 'England', 'english', 'Scotland', 'Great Britain']) assert.ok(has(['United Kingdom'], a), a);
  assert.ok(has(['Canada'], 'Canadian'));
  assert.ok(has(['Barbados'], 'Bajan'));
  assert.ok(has(['Colombia'], 'Colombian'));
  assert.ok(has(['Puerto Rico'], 'Puerto Rican'));
  assert.ok(!has(['United States'], 'Canada'));
  assert.ok(M.slotMatches('Bajan', { cat: 'country', answers: M.countryAnswers(['Barbados']) }));
  const slot = { cat: 'country', answers: M.countryAnswers(['Australia']) };
  assert.ok(!M.slotMatches('Austria', slot), 'Austria is not a typo of Australia');
  assert.ok(M.slotMatches('Austrlia', slot), 'but Austrlia is');
});

test('a band is from where it formed; a solo act from where they come from', () => {
  assert.ok(song('mr-brightside') ? song('mr-brightside').country.includes('United States') : true);
  const r = newRound('rolling-in-the-deep');
  if (r.song.country) assert.deepEqual(cats(guess(r, 'England')), ['country']);
});

test('decades: "the 90s", "1990s", "nineties"', () => {
  for (const [text, decade] of [['the 90s', 1990], ['1990s', 1990], ["'90s", 1990], ['nineties', 1990], ['the 2010s', 2010],
    ['2000s', 2000], ['noughties', 2000], ['eighties', 1980], ['80s', 1980], ['the twenty tens', 2010]]) {
    assert.equal(M.parseDecade(text), decade, text);
  }
  assert.equal(M.parseDecade('1990'), null, 'a year is not a decade');
  assert.equal(M.parseDecade('Nineteen'), null);
});

test('one year guess: the exact year is 8, the same decade 3, anything else 0', () => {
  const r = newRound('blinding-lights'); // 2019
  assert.equal(guess(r, '2019').gained, FLOORS.yearExact);
  assert.ok(guess(r, '2018').yearAlreadyUsed, 'only one year guess');
  assert.equal(r.floors, 8);
  for (const [year, floors] of [[2013, 3], [2010, 3], [2018, 3], [2020, 0], [2021, 0], [2009, 0], [1999, 0]]) {
    const rr = newRound('blinding-lights');
    assert.equal(guess(rr, String(year)).gained, floors, String(year));
    assert.ok(rr.yearUsed);
  }
});

test('decades can’t be guessed: "the 2010s" asks for a year and doesn’t use the guess', () => {
  const r = newRound('blinding-lights');
  for (const text of ['the 2010s', '2010s', "the 10's", 'the 90s', 'nineties']) {
    const res = guess(r, text);
    assert.ok(res.decadeTyped, text);
    assert.equal(res.gained, 0, text);
  }
  assert.equal(r.yearUsed, false);
  assert.equal(r.floors, 0);
  assert.equal(guess(r, '2015').gained, FLOORS.decade, 'the year guess is still there');
});

test('connections: the first two pay 12 each, the rest are recognised for 0', () => {
  const s = {
    id: 'x', title: 'Song', artists: [{ name: 'Singer' }], year: 2015, genres: ['Pop'], album: 'Record', country: ['Canada'],
    credits: [{ name: 'Ann Writer', roles: ['writer'] }, { name: 'Bob Maker', roles: ['producer'] }, { name: 'Cy Third', roles: ['writer'] }],
  };
  const r = newRound(s);
  assert.equal(M.maxFloors(s), 55);
  assert.equal(guess(r, 'Ann Writer').gained, 12);
  assert.equal(guess(r, 'Bob Maker').gained, 12);
  const third = guess(r, 'Cy Third');
  assert.equal(third.found.length, 1, 'the third connection is found');
  assert.equal(third.gained, 0, 'but earns nothing');
});

test('a person who wrote and produced it counts once', () => {
  const s = {
    id: 'x', title: 'Song', artists: [{ name: 'Singer' }], year: 2015, genres: ['Pop'], album: 'Record', country: ['Canada'],
    credits: [{ name: 'Max Martin', roles: ['writer', 'producer'] }],
  };
  const links = M.buildSlots(s).filter((slot) => slot.cat === 'link');
  assert.equal(links.length, 1);
  assert.deepEqual(links[0].roles, ['writer', 'producer']);
  const r = newRound(s);
  assert.equal(guess(r, 'Max Martin').gained, 12);
  assert.ok(guess(r, 'Martin').already);
  assert.equal(M.maxFloors(s), 43, 'one connection short of 55');
});

test('"Twilight" and "Breaking Dawn" are one soundtrack connection on It Will Rain', () => {
  const r = newRound('it-will-rain');
  const film = r.slots.filter((slot) => slot.cat === 'link' && slot.roles.some((k) => /film/.test(k)));
  assert.equal(film.length, 1, 'one film connection');
  const first = guess(r, 'Twilight');
  assert.equal(first.found.length, 1);
  assert.equal(first.gained, 12);
  const second = guess(r, 'Breaking Dawn');
  assert.equal(second.gained, 0);
  assert.ok(second.already, 'the same connection');
  assert.ok(!r.slots.some((slot) => slot.cat === 'album' && !slot.isLabel), 'the soundtrack is not also the album');
  assert.equal(M.maxFloors(r.song), 55, 'a record label and a second connection make up the floors');
});

test('the album: a title track or a soundtrack gives way to the record label', () => {
  const s = { id: 'x', title: 'Starboy', artists: [{ name: 'The Weeknd' }], album: 'Starboy', label: ['XO', 'Republic Records'], year: 2016, genres: ['R&B'], credits: [] };
  const album = M.buildSlots(s).find((slot) => slot.cat === 'album');
  assert.ok(album.isLabel);
  assert.ok(M.slotMatches('Republic', album), 'Records can be left off');
  assert.ok(M.slotMatches('XO', album));
});

test('four misses, then a right answer, a repeat and a second year guess', () => {
  const r = newRound('blinding-lights');
  for (const wrong of ['Beyonce', 'Thriller', 'polka', 'Mozart']) {
    const res = guess(r, wrong);
    assert.ok(res.miss, `"${wrong}" is a miss`);
    assert.equal(res.found.length, 0);
  }
  const right = guess(r, 'the weeknd');
  assert.deepEqual(cats(right), ['artist'], 'still guessing after four misses');
  const repeat = guess(r, 'weeknd');
  assert.ok(repeat.already, 'a repeat is recognised');
  assert.equal(repeat.gained, 0, 'and earns nothing');
  assert.ok(!repeat.miss);
  const first = guess(r, '2017');
  assert.equal(first.year.guess, 2017, 'a wrong year still uses the one year guess');
  assert.equal(r.yearUsed, true);
  const second = guess(r, '2019');
  assert.ok(second.yearAlreadyUsed, 'second year guess: year guess used');
  assert.equal(second.year, null, 'it earns nothing, even though 2019 is right');
  assert.equal(second.gained, 0);
  assert.deepEqual(cats(guess(r, 'After Hours')), ['album'], 'other guesses stay open');
});

test('numbers check titles and albums before years', () => {
  const s = { id: 'x', title: '1999', artists: [{ name: 'Prince' }], album: '1999', label: ['Warner Bros. Records'], year: 1982, genres: ['Funk'], credits: [] };
  const r = newRound(s);
  assert.deepEqual(cats(guess(r, '1999')), ['title'], '"1999" is the title');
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
  assert.equal(guess(r, 'year 2019').gained, FLOORS.yearExact);
});

test('year scoring: exact, same decade, across a decade line, way off', () => {
  const s = song('blinding-lights');
  assert.equal(M.yearFloors(2019, s), FLOORS.yearExact);
  assert.equal(M.yearFloors(2011, s), FLOORS.decade);
  assert.equal(M.yearFloors(2020, s), 0, 'one year off but another decade');
  assert.equal(M.yearFloors(2005, s), 0);
  assert.equal(M.yearFloors(2003, song('toxic')), FLOORS.yearExact, 'altYears count as exact');
});

test('featured artists are connections; stripped titles count', () => {
  const r = newRound('uptown-funk');
  const res = guess(r, 'Bruno Mars');
  assert.deepEqual(cats(res), ['link']);
  assert.ok(res.found[0].slot.roles.includes('featured artist'));
  const r2 = newRound('single-ladies');
  assert.deepEqual(cats(guess(r2, 'single ladies')), ['title']);
  assert.equal(guess(r2, 'put a ring on it').found.length, 0); // already found = nothing new
});

test('a duo credited under one name ("Bloodshy & Avant") is one connection', () => {
  const r = newRound('toxic');
  const res = guess(r, 'Bloodshy & Avant');
  assert.equal(res.gained, 12);
});

// ---------- genres ----------
test('a broad genre counts: "pop" for a dance-pop song', () => {
  const r = newRound('shake-it-off');
  assert.deepEqual(guess(r, 'pop').hits, ['genre']);
});

test('genre words count when they are part of the genre: "pop" for dance-pop, "rock" for pop rock', () => {
  const has = (genres, answer) => Boolean(M.matchGenre(answer, genres));
  assert.ok(has(['Contemporary R&B'], 'R&B'));
  assert.ok(has(['Contemporary R&B'], 'rnb'));
  assert.ok(has(['Hip hop'], 'rap'), 'rap and hip hop are the same thing');
  assert.ok(has(['Pop rap'], 'rap'));
  assert.ok(has(['Pop rap'], 'Hip-Hop'));
  assert.ok(has(['Country pop'], 'country'));
  assert.ok(has(['Electropop'], 'pop'));
  assert.ok(has(['Synth-pop'], 'pop'));
  assert.ok(has(['K-pop'], 'pop'));
  assert.ok(has(['Pop punk'], 'punk'));
  assert.ok(has(['Electronic dance music'], 'EDM'));
  assert.ok(has(['Synth-pop'], 'synthpop'));
  assert.ok(has(['Contemporary R&B'], 'contemporary r and b'));
  assert.equal(M.matchGenre('pop', ['R&B', 'Dance-pop']), 'Dance-pop', 'it names the genre it matched');
});

test('a genre only under a broader umbrella does not count', () => {
  const has = (genres, answer) => Boolean(M.matchGenre(answer, genres));
  assert.ok(!has(['Grunge'], 'rock'), 'grunge is rock music, but "rock" is not its name');
  assert.ok(!has(['Trap'], 'hip hop'));
  assert.ok(!has(['Tropical house'], 'EDM'));
  assert.ok(!has(['Reggaeton'], 'latin'));
  assert.ok(!has(['Reggaeton'], 'reggae'), 'reggaeton is not reggae');
  assert.ok(!has(['Dancehall'], 'dance'), 'dancehall is not dance');
  assert.ok(!has(['R&B'], 'blues'), 'rhythm and blues is not blues');
  assert.ok(!has(['Hip hop'], 'pop'), 'hip hop is not pop');
  assert.ok(!has(['Soft rock'], 'pop'));
  assert.ok(!has(['Trap'], 'rap'), 'trap is not a typo of rap');
  assert.ok(!has(['Pop-punk'], 'funk'), 'funk is not a typo of punk');
  assert.ok(!has(['Funk'], 'punk'));
  assert.ok(!has(['House'], 'hop'), 'a piece of a word is not a genre');
});

test('a genre word does not also fill a different answer that looks like it', () => {
  const s = { id: 'x', title: 'Cake', artists: [{ name: 'DNCE' }], year: 2015, genres: ['Disco-pop'], credits: [] };
  const r = M.startScoring(s);
  assert.deepEqual(M.scoreGuess('dance', r).hits, [], '"dance" is not DNCE, and the song is disco-pop');
  assert.deepEqual(M.scoreGuess('pop', r).hits, ['genre']);
});

test('a song without an album or genres has no slot for them', () => {
  const s = { id: 'x', title: 'Song', artists: [{ name: 'Someone' }], year: 2001, genres: [], credits: [] };
  assert.deepEqual(M.buildSlots(s).map((slot) => slot.cat), ['artist', 'title', 'year']);
});

test('Taylor Swift is not a guessable credit on her own song', () => {
  const r = newRound('shake-it-off');
  const people = r.slots.filter((s) => s.cat === 'link' && s.person).map((s) => s.display);
  assert.deepEqual(people, ['Max Martin', 'Shellback']);
});

test('lists of names: every name that matches counts, no penalty for the rest', () => {
  const r = newRound('shake-it-off');
  const both = guess(r, 'Max Martin and Shellback');
  assert.equal(both.hits.length, 2);
  assert.equal(both.gained, 24);
  assert.equal(both.miss, false);
  const r2 = newRound('shake-it-off');
  const mixed = guess(r2, 'Max Martin & RedOne');
  assert.equal(mixed.hits.length, 1);
  assert.equal(mixed.miss, false);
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

test('the hand-made songs can each give all 55 floors', () => {
  for (const s of SONGS) assert.equal(M.maxFloors(s), 55, `${s.id}: only ${M.maxFloors(s)} floors`);
});

test('there are 1,000 chart hits, released 1980 or later', () => {
  assert.equal(CHART_SONGS.length, 1000);
  for (const s of CHART_SONGS) {
    assert.ok(s.year >= 1980, `${s.id}: released ${s.year}`);
    assert.ok(s.billboard && s.billboard.year >= 1980, `${s.id}: no Billboard year`);
  }
});

test('audit: every song in a ride can give 55 genuinely earnable floors', () => {
  const pool = ALL.filter((s) => !s.billboard || M.canBePerfect(s));
  assert.ok(pool.length >= 900, `only ${pool.length} songs can give 55 floors`);
  for (const s of pool) {
    const slots = M.buildSlots(s);
    const has = (cat) => slots.some((slot) => slot.cat === cat && slot.answers && slot.answers.length);
    for (const cat of ['artist', 'title', 'album', 'genre', 'country']) assert.ok(has(cat), `${s.id}: no ${cat}`);
    for (const slot of slots) {
      if (slot.answers) assert.ok(slot.answers.some((a) => M.compact(a)), `${s.id}: no way to type the ${slot.cat} ${slot.display}`);
    }
    const links = slots.filter((slot) => slot.cat === 'link');
    assert.ok(links.length >= 2, `${s.id}: ${links.length} connections`);
    // Play it perfectly: every answer must really earn its floors.
    const r = newRound(s);
    for (const text of perfectAnswers(r)) guess(r, text);
    assert.equal(r.floors, 55, `${s.id}: perfect play earned ${r.floors}`);
  }
});

// Songs where two answers really do sound alike: "Roses" featuring Rozes.
const SOUNDALIKES = new Set(['roses']);

test('no answer accidentally fills a different fact on the same song', () => {
  for (const s of ALL) {
    if (SOUNDALIKES.has(s.id)) continue;
    const slots = M.buildSlots(s).filter((slot) => slot.answers);
    for (const a of slots) {
      for (const answer of a.answers) {
        const res = M.evaluateGuess(answer, M.startScoring(s));
        const others = res.hits.filter((id) => id !== a.id);
        assert.deepEqual(others, [], `${s.id}: "${answer}" (${a.cat}) also fills ${others.join(', ')}`);
      }
    }
  }
});

// ---------- artist nicknames and surnames (js/artist-names.js) ----------
// Like the game: the song list's names are known words (so they aren't typo-corrected).
M.rememberSongs(ALL);
const { ARTIST_NAMES } = require('../js/artist-names.js');
// A song by this artist (as main artist), preferring a chart song (their aliases are legal names).
const songBy = (artist, pick = (s) => true) => {
  const all = ALL.filter((s) => s.artists.some((a) => M.compact(a.name) === M.compact(artist)) && pick(s));
  return all.find((s) => CHART_SONGS.includes(s)) || all[0];
};
const artistHit = (s, text) => { const r = M.startScoring(s); const res = M.scoreGuess(text, r); return { res, r, artist: res.found.some((f) => f.slot.cat === 'artist') }; };

test('nicknames and surnames count for the main artist, on every one of their songs', () => {
  for (const [artist, text] of [
    ['Lady Gaga', 'Gaga'], ['Kendrick Lamar', 'Kendrick'], ['Taylor Swift', 'Swift'], ['Justin Bieber', 'Bieber'],
    ['Ariana Grande', 'Ariana'], ['Ed Sheeran', 'Sheeran'], ['Bruno Mars', 'Bruno'], ['Beyoncé', 'Beyonce'],
    ['the Weeknd', 'Weeknd'], ['Post Malone', 'Posty'], ['Lil Uzi Vert', 'Uzi'], ['Billie Eilish', 'Billie'],
    ['Rihanna', 'RiRi'], ['Rihanna', 'Rih'], ['Kanye West', 'Yeezy'], ['Jay-Z', 'Hov'],
  ]) {
    const songs = ALL.filter((s) => s.artists.some((a) => M.compact(a.name) === M.compact(artist)));
    assert.ok(songs.length, artist);
    for (const s of songs) assert.ok(artistHit(s, text).artist, `"${text}" on ${s.title} (${artist})`);
  }
});

test('a found artist still shows their full name, whatever was typed', () => {
  const { res, r } = artistHit(songBy('Lady Gaga'), 'Gaga');
  assert.equal(res.found.find((f) => f.slot.cat === 'artist').slot.display, 'Lady Gaga');
  assert.equal(M.matchedAnswer('Gaga', r.slots.find((x) => x.cat === 'artist')), 'Lady Gaga');
});

test('a featured artist can be named by surname (or nickname) as a connection', () => {
  const s = ALL.find((x) => (x.featured || []).some((f) => f.name === 'Nicki Minaj'));
  const { res } = artistHit(s, 'Minaj');
  assert.ok(res.found.some((f) => f.slot.cat === 'link' && f.slot.display === 'Nicki Minaj'), `Minaj on ${s.title}`);
  const s2 = ALL.find((x) => (x.featured || []).some((f) => f.name === 'Jay-Z'));
  assert.ok(artistHit(s2, 'Hov').res.found.some((f) => f.slot.display === 'Jay-Z'), `Hov on ${s2.title}`);
});

test('writers still count by full name or surname alone ("Max Martin", "Martin")', () => {
  const made = { id: 'test-mm', title: 'Testing Song', year: 2010, artists: [{ name: 'Some Singer' }], genres: ['Pop'],
    credits: [{ name: 'Max Martin', roles: ['writer', 'producer'] }] };
  assert.ok(artistHit(made, 'Max Martin').res.found.some((f) => f.slot.display === 'Max Martin'));
  assert.ok(artistHit(made, 'Martin').res.found.some((f) => f.slot.display === 'Max Martin'));
});

test('accents don’t matter: Beyonce, Buble, Monae, Rose, Rosalia', () => {
  assert.ok(artistHit(songBy('Beyoncé'), 'Beyonce').artist);
  assert.ok(artistHit(songBy('Michael Bublé'), 'Buble').artist);
  const young = ALL.find((x) => (x.featured || []).some((f) => M.compact(f.name) === M.compact('Janelle Monáe')));
  assert.ok(artistHit(young, 'Monae').res.found.some((f) => M.compact(f.slot.display) === 'janellemonae'), 'featured surname without the accent');
  assert.ok(artistHit(songBy('Rosé'), 'Rose').res.found.length);
  const rosalia = { id: 'test-rosalia', title: 'Testing Song', year: 2018, artists: [{ name: 'Rosalía' }], genres: ['Flamenco'] };
  assert.ok(artistHit(rosalia, 'Rosalia').artist);
});

test('not counted: a surname on someone else’s song, a band’s last word, "Lil" alone, a 4-letter surname that isn’t listed', () => {
  assert.equal(artistHit(songBy('Billie Eilish'), 'Swift').artist, false, 'Swift on a Billie Eilish song');
  for (const [band, word] of [['Imagine Dragons', 'Dragons'], ['Linkin Park', 'Park'], ['Twenty One Pilots', 'Pilots'], ['Fall Out Boy', 'Boy']]) {
    const s = songBy(band);
    assert.ok(s, band);
    assert.equal(artistHit(s, word).res.found.length, 0, `${word} on ${s.title} (${band})`);
  }
  for (const artist of ['Lil Wayne', 'Lil Nas X', 'Lil Uzi Vert']) assert.equal(artistHit(songBy(artist), 'Lil').artist, false, `Lil for ${artist}`);
  for (const [artist, word] of [['Bruno Mars', 'Mars'], ['Charlie Puth', 'Puth'], ['Taio Cruz', 'Cruz']]) {
    assert.ok(!ARTIST_NAMES.nicknames[artist] || !ARTIST_NAMES.nicknames[artist].includes(word));
    assert.equal(artistHit(songBy(artist), word).artist, false, `${word} for ${artist}`);
  }
  // A stage name's last word isn't a surname: "Rapper", "Stallion", "Wonder"
  for (const [artist, word] of [['Chance the Rapper', 'Rapper'], ['Megan Thee Stallion', 'Stallion'], ['Stevie Wonder', 'Wonder']]) {
    const s = ALL.find((x) => [...x.artists, ...(x.featured || [])].some((a) => a.name === artist));
    if (s) assert.equal(artistHit(s, word).res.found.some((f) => f.slot.cat === 'artist' || f.slot.display === artist), false, `${word} for ${artist}`);
  }
});

test('short nicknames must be exact: "Post", "Miss", "Mary" and "Billy" are not typos of Posty, Missy, Mary J and Billie', () => {
  assert.ok(artistHit(songBy('Post Malone'), 'Posty').artist);
  assert.equal(artistHit(songBy('Post Malone'), 'Post').artist, false);
  assert.equal(artistHit(songBy('Missy Elliott'), 'Miss').artist, false);
  assert.equal(artistHit(songBy('Mary J. Blige'), 'Mary').artist, false);
  assert.equal(artistHit(songBy('Billie Eilish'), 'Billy').artist, false);
  // Longer nicknames keep the usual typo allowance.
  assert.ok(artistHit(songBy('Kendrick Lamar'), 'Kendrik').artist, 'Kendrik');
});

test('featured people keep their own surnames; featured bands and stage-name words don’t count', () => {
  const s = ALL.find((x) => x.title === 'Get Low' && (x.featured || []).some((f) => f.name === 'Ying Yang Twins'));
  if (s) assert.equal(artistHit(s, 'Twins').res.found.length, 0, 'Twins (Ying Yang Twins, a duo)');
  const wap = ALL.find((x) => x.title === 'WAP');
  assert.equal(artistHit(wap, 'Stallion').res.found.length, 0, 'Stallion');
  assert.ok(artistHit(wap, 'Megan').res.found.some((f) => f.slot.display === 'Megan Thee Stallion'), 'Megan');
  const turn = ALL.find((x) => (x.featured || []).some((f) => f.name === 'Nicki Minaj'));
  assert.ok(artistHit(turn, 'Nicki').res.found.some((f) => f.slot.display === 'Nicki Minaj'), 'Nicki');
});

test('a genre or country word is never a surname: it credits the genre or country instead', () => {
  M.SURNAME_PEOPLE.add(M.compact('Jamie House'));
  M.SURNAME_PEOPLE.add(M.compact('Ella Jamaica'));
  try {
    const made = { id: 'test-house', title: 'Testing Song', year: 2010, artists: [{ name: 'Jamie House' }], featured: [{ name: 'Ella Jamaica' }], genres: ['House'], country: ['Jamaica'] };
    const house = artistHit(made, 'House');
    assert.equal(house.artist, false);
    assert.deepEqual(house.res.found.map((f) => f.slot.cat), ['genre']);
    const ja = artistHit(made, 'Jamaica');
    assert.deepEqual(ja.res.found.map((f) => f.slot.cat), ['country']);
  } finally {
    M.SURNAME_PEOPLE.delete(M.compact('Jamie House'));
    M.SURNAME_PEOPLE.delete(M.compact('Ella Jamaica'));
  }
});

test('collisions: a nickname spelled exactly like the album names the album ("Whitney")', () => {
  const s = song('i-wanna-dance-with-somebody-who-loves-me');
  assert.deepEqual(artistHit(s, 'Whitney').res.found.map((f) => f.slot.cat), ['album']);
  assert.ok(artistHit(songBy('Whitney Houston', (x) => x.album !== 'Whitney'), 'Whitney').artist, 'still the artist on her other songs');
});

test('collisions: an exact surname beats a typo-close album ("McCartney" is the artist, not "McCartney II")', () => {
  const s = ALL.find((x) => x.album === 'McCartney II');
  assert.deepEqual(artistHit(s, 'McCartney').res.found.map((f) => f.slot.cat), ['artist']);
});

test('nicknames: every key is an artist in the song data; no nickname is a genre or country word', () => {
  const names = new Set(ALL.flatMap((s) => [...s.artists, ...(s.featured || []), ...(s.credits || [])].map((p) => M.compact(p.name))));
  for (const key of Object.keys(ARTIST_NAMES.nicknames)) assert.ok(names.has(M.compact(key)), `unknown artist: ${key}`);
  const terms = new Set([...M.GENRE_TERMS, ...Object.entries(M.COUNTRY_ALIASES).flat(2)].map((t) => M.compact(t)));
  for (const [artist, nicks] of Object.entries(ARTIST_NAMES.nicknames)) for (const n of nicks) assert.ok(!terms.has(M.compact(n)), `${n} (${artist})`);
});

test('every multi-word main or featured artist is sorted as a group, a person, or a person without a usable surname', () => {
  const sorted = new Set([...ARTIST_NAMES.groups, ...ARTIST_NAMES.people, ...ARTIST_NAMES.noSurname].map((n) => M.compact(n)));
  const missing = [...new Set(ALL.flatMap((s) => [...s.artists, ...(s.featured || [])].map((p) => p.name)))]
    .filter((n) => M.normalize(n).split(' ').length > 1 && !sorted.has(M.compact(n)));
  assert.deepEqual(missing, [], 'add these to js/artist-names.js (groups, people or noSurname)');
  for (const g of ARTIST_NAMES.groups) assert.ok(!ARTIST_NAMES.people.includes(g), g);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
