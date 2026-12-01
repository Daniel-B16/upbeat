/*
 * Tests for the bonus answers (album tracks, band members and samples) and the stricter autocorrect. Run with:  node tests/bonus.test.js
 */
const assert = require('node:assert/strict');
Object.assign(globalThis, require('../js/config.js'));
const { SONGS } = require('../js/songs.js');
const { CHART_SONGS } = require('../js/songs-charts.js');
const { SONG_BONUS } = require('../js/songs-bonus.js');
const M = require('../js/match.js');

const ALL = [...SONGS, ...CHART_SONGS];
for (const s of ALL) if (SONG_BONUS[s.id]) s.bonus = SONG_BONUS[s.id];
M.rememberSongs(ALL);

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (err) { failed++; console.log(`✗ ${name}\n    ${err.message.split('\n').join('\n    ')}`); }
}

// A made-up song with every kind of bonus answer.
const BAND = {
  id: 'test-band-song', title: 'Night Drive', artists: [{ name: 'The Lanterns' }], album: 'Neon Harbour', year: 2014,
  genres: ['Synth-pop', 'Indie rock'], country: ['Canada'],
  credits: [{ name: 'Mara Quill', roles: ['writer'] }, { name: 'Dev Okafor', roles: ['producer'] }],
  links: [{ kind: 'sample', name: 'Golden Hour Blues', by: 'Otis Fairweather' }],
  bonus: {
    members: [{ name: 'Mara Quill', role: 'member' }, { name: 'Jonah Pike', role: 'member', aliases: ['Jonah'] }],
    tracks: { hit: ['Paper Moons'], deep: ['Lighthouse Static', 'Slow Tide'] },
  },
};
const round = (song) => M.startScoring(song);
const say = (r, text) => M.scoreGuess(text, r);

test('another album track: a hit then a deeper cut pays 2, then 3 more', () => {
  const r = round(BAND);
  const hit = say(r, 'Paper Moons');
  assert.deepEqual(hit.found.map((f) => [f.slot.cat, f.slot.tier, f.floors]), [['track', 'hit', 2]]);
  assert.equal(hit.gained, 2);
  const deep = say(r, 'lighthouse static');
  assert.deepEqual(deep.found.map((f) => [f.slot.tier, f.floors]), [['deep', 3]]);
  assert.equal(deep.gained, 3, 'the feedback adds the 3 floors actually earned');
  const another = say(r, 'Slow Tide');
  assert.equal(another.gained, 0, 'a second deep cut adds nothing');
  assert.equal(another.found.length, 1, 'but it is recognised');
  assert.equal(r.floors, 5);
});

test('a deeper cut guessed first earns all 5, and a hit after it adds nothing', () => {
  const r = round(BAND);
  assert.equal(say(r, 'Slow Tide').gained, 5);
  const hit = say(r, 'Paper Moons');
  assert.equal(hit.gained, 0);
  assert.equal(hit.found[0].floors, 0);
});

test('two guesses for the same sample: the song title and its artist earn one connection', () => {
  const r = round(BAND);
  const title = say(r, 'Golden Hour Blues');
  assert.equal(title.gained, FLOORS.connection);
  const artist = say(r, 'Otis Fairweather');
  assert.equal(artist.gained, 0);
  assert.ok(artist.already, 'it is the same sample');
  const r2 = round(BAND);
  assert.equal(say(r2, 'Otis Fairweather').gained, FLOORS.connection, 'the artist alone works too');
  assert.equal(say(r2, 'golden hour blues').gained, 0);
});

test('a person with overlapping credits (band member and writer) is one connection', () => {
  const links = M.buildSlots(BAND).filter((s) => s.cat === 'link');
  const mara = links.filter((s) => s.answers.includes('Mara Quill'));
  assert.equal(mara.length, 1);
  assert.deepEqual(mara[0].roles.sort(), ['band member', 'writer']);
  const r = round(BAND);
  assert.equal(say(r, 'Mara Quill').gained, FLOORS.connection);
  assert.equal(say(r, 'Mara Quill').gained, 0);
  assert.equal(say(r, 'Jonah Pike').gained, FLOORS.connection, 'another member is a second connection');
  assert.equal(say(r, 'Dev Okafor').gained, 0, 'only two connections pay');
});

test('a fully eligible song is worth 60 floors: 55 plus 5 for a deeper cut from the album', () => {
  assert.equal(M.maxFloors(BAND), 60);
  assert.equal(M.PERFECT_FLOORS + M.BONUS_FLOORS, 60);
  const onlyHits = { ...BAND, bonus: { ...BAND.bonus, tracks: { hit: ['Paper Moons'] } } };
  assert.equal(M.maxFloors(onlyHits), 57, 'only hits on the album: 2 for the album track');
  assert.ok(M.canBePerfect(BAND), 'base 55 still decides whether a song can be in rides');
});

test('a song without verified bonus data offers no bonus answers', () => {
  const plain = { ...BAND, bonus: undefined, links: [] };
  const slots = M.buildSlots(plain);
  assert.ok(!slots.some((s) => s.cat === 'track'));
  assert.equal(M.maxFloors(plain), M.PERFECT_FLOORS);
  const r = round(plain);
  assert.equal(say(r, 'Paper Moons').gained, 0);
});

test('a perfect round with bonuses completes the round', () => {
  const r = round(BAND);
  for (const g of ['The Lanterns', 'Night Drive', 'Neon Harbour', 'synth-pop', 'Canada', 'Mara Quill', 'Jonah Pike', 'Slow Tide']) say(r, g);
  say(r, 'the 2010s'); say(r, '2014');
  assert.equal(r.floors, 60);
  assert.ok(M.roundComplete(r));
});

test('the round also ends when only a lesser bonus is left', () => {
  const r = round(BAND);
  for (const g of ['The Lanterns', 'Night Drive', 'Neon Harbour', 'synth-pop', 'Canada', 'Mara Quill', 'Jonah Pike', 'Lighthouse Static']) say(r, g);
  say(r, '2013');
  say(r, 'the 2010s');
  assert.ok(M.roundComplete(r), 'year missed, everything else found');
});

test('album tracks that are the song itself, a version of it, or a word we know are left out', () => {
  const song = { ...BAND, bonus: { tracks: { deep: ['Night Drive (Reprise)', 'Night Drive', 'Intro', 'Interlude', 'Canada', 'Pop', 'Neon Harbour', 'The Lanterns', '1999', 'Harbour Lights'] } } };
  const tracks = M.buildSlots(song).filter((s) => s.cat === 'track').map((s) => s.display);
  assert.deepEqual(tracks, ['Harbour Lights']);
});

// ---------- the stricter autocorrect ----------
test('obvious typos still count', () => {
  assert.ok(M.isMatch('the weekend', 'The Weeknd'));
  assert.ok(M.isMatch('Beyonse', 'Beyoncé'));
  assert.ok(M.isMatch('Rihana', 'Rihanna'));
  assert.ok(M.isMatch('Beyocne', 'Beyoncé'), 'two swapped letters are one typo');
  assert.ok(M.isMatch('Blinding Light', 'Blinding Lights'));
  assert.ok(M.isMatch('Max Martn', 'Max Martin'));
  assert.ok(M.isMatch('Arianna Grande', 'Ariana Grande'));
});

test('a different word is not "corrected" into an answer', () => {
  assert.ok(!M.isMatch('funk', 'Punk'));
  assert.ok(!M.isMatch('jazz', 'Jay-Z'));
  assert.ok(!M.isMatch('soul', 'Sour'));
  assert.ok(!M.isMatch('metal', 'Petal'));
  assert.ok(!M.isMatch('blues', 'Blue'));
  assert.ok(!M.isMatch('dance', 'DNCE'));
  assert.ok(!M.isMatch('punk', 'Pink'));
  assert.ok(!M.isMatch('Petal', 'Metal'), 'a typo rarely changes the first letter of a short word');
  const house = { cat: 'link', person: true, display: 'Social House', answers: ['Social House'] };
  assert.ok(!M.slotMatches('house', house), 'a genre word is not a surname');
});

test('the genre the guess matched is the one shown: "pop" on an R&B and dance-pop song shows Dance-pop', () => {
  const song = { ...BAND, genres: ['R&B', 'Dance-pop'] };
  const r = round(song);
  const res = say(r, 'pop');
  assert.deepEqual(res.found.map((f) => [f.slot.cat, f.shown]), [['genre', 'Dance-pop']]);
  assert.equal(say(round(song), 'rock').gained, 0, 'and a genre the song does not have earns nothing');
});

// ---------- the same rules on real songs ----------
const real = (id) => { const s = ALL.find((x) => x.id === id); assert.ok(s, id); return s; };

test('Blinding Lights: "Save Your Tears" (a hit) then "Snowchild" (a deeper cut) is 2, then 3 more', () => {
  const r = round(real('blinding-lights'));
  assert.deepEqual(say(r, 'Save Your Tears').found.map((f) => [f.slot.tier, f.floors]), [['hit', 2]]);
  assert.deepEqual(say(r, 'snowchild').found.map((f) => [f.slot.tier, f.floors]), [['deep', 3]]);
  assert.equal(say(r, 'Blinding Lights').found[0].slot.cat, 'title', 'the song itself is the title, not an album track');
});

test('Fantasy: "Genius of Love" and "Tom Tom Club" are the same sample, credited once', () => {
  const r = round(real('fantasy'));
  assert.equal(say(r, 'Genius of Love').gained, FLOORS.connection);
  const again = say(r, 'Tom Tom Club');
  assert.equal(again.gained, 0);
  assert.ok(again.already);
});

test('This Love: Adam Levine wrote it and played on it, and is one connection', () => {
  const links = M.buildSlots(real('this-love')).filter((s) => s.cat === 'link' && s.answers.includes('Adam Levine'));
  assert.equal(links.length, 1);
  assert.deepEqual(links[0].roles.sort(), ['band member', 'writer']);
  const r = round(real('this-love'));
  assert.equal(say(r, 'Adam Levine').gained, FLOORS.connection);
  assert.equal(say(r, 'Levine').gained, 0, 'his surname is the same connection');
  assert.equal(say(r, 'James Valentine').gained, FLOORS.connection, 'another member is a second connection');
});

test('a real song with no verified album-track data offers none, and its maximum is its base', () => {
  const song = real('endless-love');
  assert.ok(!song.bonus || !song.bonus.tracks);
  assert.ok(!M.buildSlots(song).some((s) => s.cat === 'track'));
  assert.equal(M.maxFloors(song), M.maxFloors(song, { bonus: false }));
});

// ---------- the catalogue's bonus data ----------
test('every song’s bonus data is well formed and its maximum adds up', () => {
  for (const song of ALL) {
    const b = song.bonus;
    const max = M.maxFloors(song);
    assert.ok(max <= M.PERFECT_FLOORS + M.BONUS_FLOORS, song.id);
    if (!b) continue;
    for (const m of b.members || []) assert.ok(m.role === 'member' && m.name, `${song.id}: member ${m.name}`);
    for (const t of [...(b.tracks?.hit || []), ...(b.tracks?.deep || [])]) {
      assert.ok(M.compact(M.stripParens(t)) !== M.compact(M.stripParens(song.title)), `${song.id}: ${t} is the song itself`);
    }
  }
});

test('no bonus answer can be filled by the same guess as a base answer', () => {
  for (const song of ALL.filter((s) => s.bonus)) {
    const slots = M.buildSlots(song);
    const base = slots.filter((s) => ['artist', 'title', 'album', 'genre', 'country'].includes(s.cat));
    for (const slot of slots.filter((s) => s.cat === 'track')) {
      const others = base;
      for (const a of slot.answers) assert.ok(!others.some((b) => M.slotMatches(a, b)), `${song.id}: "${a}" also fills ${others.find((b) => M.slotMatches(a, b))?.cat}`);
    }
  }
});

test('typing any bonus answer exactly as shown finds it (every song)', () => {
  for (const song of ALL.filter((s) => s.bonus)) {
    for (const slot of M.buildSlots(song).filter((s) => s.cat === 'track' || (s.cat === 'link' && s.kinds.some((k) => ['member', 'sample'].includes(k))))) {
      const r = M.startScoring(song);
      const typed = slot.display.replace(/ \(.*\)$/, '');
      let res = M.scoreGuess(typed, r);
      assert.ok(res.hits.includes(slot.id), `${song.id}: typing "${typed}" should find ${slot.cat} ${slot.display} (got ${res.hits.join(', ') || 'nothing'})`);
    }
  }
});

// ---------- the reported bugs, on the songs named in the report ----------
test('genres: "pop music" is "pop", R&B counts on Cuff It, 3F once, and the matched genre is shown', () => {
  let r = round(real('rather-be'));
  assert.deepEqual(say(r, 'pop music').found.map((f) => [f.slot.cat, f.shown, f.floors]), [['genre', 'Dance-pop', 3]]);
  assert.equal(say(r, 'house').gained, 0, 'the genre pays once');
  r = round(real('cuff-it'));
  assert.deepEqual(say(r, 'R&B').found.map((f) => [f.slot.cat, f.shown, f.floors]), [['genre', 'R&B', 3]]);
  assert.ok(say(r, 'disco').already);
  for (const id of ['rather-be', 'ms-jackson']) {
    for (const g of ['psychedelic rock', 'rock', 'funk', 'punk', 'metal', 'jazz', 'blues', 'country', 'trap', 'reggae', 'latin']) {
      assert.deepEqual(say(round(real(id)), g).found.map((f) => f.shown), [], `${id}: "${g}" matched something`);
    }
  }
  assert.deepEqual(say(round(real('ms-jackson')), 'pop').found, [], 'Ms. Jackson is not pop');
});

test('album or record label: either earns the one 8F reward, labelled for what it was', () => {
  let r = round(real('slow-jamz'));
  assert.deepEqual(say(r, 'Atlantic Records').found.map((f) => [f.slot.cat, f.shown, f.floors]), [['album', 'Atlantic', 8]]);
  assert.ok(say(r, 'Kamikaze').already, 'the album is the same reward');
  r = round(real('fight-song'));
  assert.deepEqual(say(r, 'Columbia Records').found.map((f) => [f.slot.cat, f.shown, f.floors]), [['album', 'Columbia', 8]]);
  r = round(real('fight-song'));
  assert.deepEqual(say(r, 'Wildfire').found.map((f) => [f.shown, f.floors]), [['Wildfire', 8]]);
});

test('connections: Jon Levine produced Fight Song; The Middle was in Guitar Hero World Tour; Jay-Z is Shawn Carter', () => {
  let r = round(real('fight-song'));
  assert.deepEqual(say(r, 'Jon Levine').found.map((f) => [f.slot.display, f.slot.roles.join(), f.floors]), [['Jon Levine', 'producer', 12]]);
  r = round(real('the-middle'));
  assert.equal(say(r, 'Never Been Kissed').gained, 0);
  assert.deepEqual(say(r, 'Guitar Hero World Tour').found.map((f) => [f.slot.roles.join(), f.floors]), [['video game', 12]]);
  r = round(real('coming-home'));
  assert.equal(say(r, 'Shawn Carter').gained, 12);
  assert.ok(say(r, 'Jay-Z').already, 'either name, once');
});

test('dates: 2009 on Slow Jamz is the right decade (3F); "the 30s" is the 1930s; a future year doesn’t use the guess', () => {
  let r = round(real('slow-jamz'));
  const res = say(r, '2009');
  assert.deepEqual([res.year.floors, res.gained, M.yearReason(2009, real('slow-jamz'))], [3, 3, 'Correct decade']);
  r = round(real('slow-jamz'));
  assert.equal(say(r, 'the 30s').decade.guess, 1930);
  r = round(real('slow-jamz'));
  const future = say(r, '2031');
  assert.equal(future.futureYear, 2031);
  assert.equal(r.yearUsed, false, 'the year guess is still there');
  assert.equal(say(r, 'the 2040s').futureYear, 2040);
  assert.equal(r.decadeUsed, false);
  assert.equal(say(r, '2003').gained, 8, 'the exact year is 8F in all');
});

test('countries: USA on Turn Down for What is the United States, Lil Jon’s country, once', () => {
  const r = round(real('turn-down-for-what'));
  const res = say(r, 'USA');
  assert.deepEqual(res.found.map((f) => [f.slot.cat, f.shown, f.floors]), [['country', 'United States', 2]]);
  assert.equal(res.found[0].slot.countryBy['United States'], 'Lil Jon');
  assert.ok(say(r, 'France').already, 'country credit pays once');
});

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
