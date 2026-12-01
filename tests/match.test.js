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

// Play a song perfectly: name every fact, the decade and the year.
function perfectAnswers(round) {
  const answers = [];
  for (const slot of round.slots) {
    if (slot.cat === 'year') continue;
    if (slot.cat === 'link' && answers.filter((a) => a.link).length >= CONFIG.paidConnections) continue;
    // (the first answer you can type: "×" is Ed Sheeran's album, "Multiply" is how you type it)
    answers.push({ text: slot.answers.find((a) => M.compact(a)) || slot.answers[0], link: slot.cat === 'link' });
  }
  return [...answers.map((a) => a.text), `the ${Math.floor(round.song.year / 10) * 10}s`, `year ${round.song.year}`];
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

test('a perfect song is worth 4 + 6 + 3 + 2 + 8 + 3 + 5 + 12 + 12 = 55', () => {
  const parts = [FLOORS.artist, FLOORS.title, FLOORS.genre, FLOORS.country, FLOORS.album, FLOORS.decade, FLOORS.yearExact - FLOORS.decade, FLOORS.connection, FLOORS.connection];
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

test('the year pays its best award once: decade 3, then the exact year 5 more', () => {
  const r = newRound('blinding-lights'); // 2019
  const decade = guess(r, 'the 2010s');
  assert.equal(decade.gained, FLOORS.decade);
  assert.equal(r.yearUsed, false, 'a decade guess leaves the exact-year try');
  assert.ok(guess(r, '2010s').decadeAlreadyUsed, 'one decade guess per song');
  const year = guess(r, '2019');
  assert.equal(year.gained, 5, '5 more for the exact year');
  assert.equal(year.gained, FLOORS.yearExact - FLOORS.decade);
  assert.equal(r.yearCredit, FLOORS.yearExact);
  assert.equal(r.floors, 8, 'decade 3 + 5 = 8 in all');
});

test('the same best-award rule covers a near-miss year', () => {
  const r = newRound('blinding-lights'); // 2019
  assert.equal(guess(r, '2018').gained, 3, 'one year off: 3');
  assert.equal(guess(r, 'the 2010s').gained, 0, 'the decade adds nothing on top of a near miss');
  assert.equal(r.floors, 3);
  const r2 = newRound('blinding-lights');
  assert.equal(guess(r2, '2010s').gained, 3);
  assert.equal(guess(r2, '2020').gained, 0, 'a near miss after the decade adds nothing');
  const r3 = newRound('blinding-lights');
  assert.equal(guess(r3, '2019').gained, 8);
  assert.equal(guess(r3, '2010s').gained, 0, 'the decade after the exact year adds nothing');
  const r4 = newRound('blinding-lights');
  assert.equal(guess(r4, 'the 2000s').gained, 0, 'a wrong decade');
  assert.ok(r4.decadeUsed);
  assert.equal(guess(r4, '2019').gained, 8, 'still leaves the full year');
  const r5 = newRound('blinding-lights');
  assert.equal(guess(r5, '2017').gained, 3, 'two years off, but the right decade: 3');
  const r6 = newRound('blinding-lights');
  assert.equal(guess(r6, '2021').gained, 1, 'two years off in another decade: 1');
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

test('year scoring: exact, off by one, off by two, way off', () => {
  const s = song('blinding-lights');
  assert.equal(M.yearFloors(2019, s), FLOORS.yearExact);
  assert.equal(M.yearFloors(2020, s), FLOORS.decade);
  assert.equal(M.yearFloors(2021, s), FLOORS.yearOff2);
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

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
