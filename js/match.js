/*
 * match.js — decides whether a guess is right.
 *
 * Players type all sorts of things: "the weeknd", "Weeknd", "weekend",
 * "synthpop", "Synth-Pop", "rap". These helpers squash text into a simple form and
 * allow a typo or two, so near-misses still count.
 *
 * Everything in this file is a "pure function": it takes values in and hands
 * values back, without touching the page. That makes it easy to test
 * (see tests/match.test.js).
 */

// Lowercase, strip accents and punctuation, and drop a leading "the".
//   "The Weeknd"  -> "weeknd"
//   "Beyoncé"     -> "beyonce"
//   "R&B"         -> "r and b"
//   "E=MC²"       -> "e mc2"
function normalize(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFKD').replace(/[̀-ͯ]/g, '') // é -> e, ö -> o
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')                             // n' -> n, don't -> dont
    .replace(/[^a-z0-9]+/g, ' ')                       // other punctuation -> space
    .trim()
    .replace(/^the /, '');
}

// Same as normalize, but with the spaces removed too, so
// "synth pop", "synth-pop" and "synthpop" all become "synthpop".
function compact(text) {
  return normalize(text).replace(/ /g, '');
}

// Remove anything in brackets: "Single Ladies (Put a Ring on It)" -> "Single Ladies"
function stripParens(text) {
  return String(text).replace(/\s*[([].*?[)\]]\s*/g, ' ').trim();
}

// How many single-letter edits turn `a` into `b`? ("weekend" -> "weeknd" is 1)
function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = row;
  }
  return prev[b.length];
}

// Like levenshtein, but swapping two neighbouring letters ("Beyocne") is one typo.
function typoDistance(a, b) {
  if (a === b) return 0;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

// Longer answers are allowed more typos. Short words get none: one letter
// changes too much of them ("Funk" isn't a typo of "Punk").
function allowedTypos(length) {
  if (length <= 4) return 0;
  if (length <= 7) return 1;
  if (length <= 12) return 2;
  return 3;
}

/*
 * Words that are answers in their own right: genres, countries, instruments,
 * languages and the names in the song list. A guess that is one of them is
 * taken as meant, never "corrected" into a different answer: "Jazz" isn't a
 * typo of Jay-Z, "Soul" isn't the album Sour, "Metal" isn't "Petal".
 * TERMS (everything but people's names) also can't stand in for a surname.
 */
const TERMS = new Set();
const NAMES = new Set();

/*
 * The names players call artists (js/artist-names.js): nicknames, and which
 * multi-word artists are people (whose surname counts on its own) rather
 * than bands. Looked up by compact name, so "Beyoncé"/"Beyonce" and
 * "the Weeknd"/"The Weeknd" are the same artist.
 */
const ARTIST_INFO = typeof ARTIST_NAMES !== 'undefined' ? ARTIST_NAMES
  : (typeof require === 'function' ? require('./artist-names.js').ARTIST_NAMES : { nicknames: {}, groups: [], people: [], noSurname: [] });
const NICKNAMES = new Map(Object.entries(ARTIST_INFO.nicknames).map(([name, nicks]) => [compact(name), nicks]));
const SURNAME_PEOPLE = new Set(ARTIST_INFO.people.map((n) => compact(n)));
// An artist's nicknames, from the shared list.
const nicknamesOf = (name) => NICKNAMES.get(compact(name)) || [];
// A nickname shorter than 7 letters must be typed exactly: one typo away
// from "Posty" or "Missy" is a different word ("Post", "Miss").
const shortNickname = (n) => compact(n).length < 7;
// The surname a person can be named by on its own: the last word of their
// name, if they're listed as a person (not a band, not a stage-name word),
// 5+ letters and not a genre/country/instrument word. Else null.
function surnameOf(name) {
  if (!SURNAME_PEOPLE.has(compact(name))) return null;
  const words = normalize(name).split(' ');
  const last = words[words.length - 1];
  return words.length > 1 && last.length >= 5 && !TERMS.has(last) ? last : null;
}
function rememberTerms(words) { for (const w of words) if (compact(w)) TERMS.add(compact(w)); }
// The song list's genres and people (game.js and the tests call this once).
function rememberSongs(songs) {
  for (const song of songs) {
    rememberTerms(song.genres || []);
    for (const p of [...(song.artists || []), ...(song.featured || []), ...(song.credits || [])]) {
      for (const n of [p.name, ...(p.aliases || [])]) if (compact(n)) NAMES.add(compact(n));
    }
  }
  // Nicknames are names too: "Hov" is taken as meant, not corrected into something else.
  for (const nicks of NICKNAMES.values()) for (const n of nicks) if (compact(n)) NAMES.add(compact(n));
}
const isKnownWord = (text) => TERMS.has(compact(text)) || NAMES.has(compact(text));

// Is this guess close enough to this answer?
function isMatch(guess, answer) {
  const g = compact(guess);
  const a = compact(answer);
  if (!g || !a) return false;
  if (g === a) return true;
  // Numbers must be exact, so "1988" doesn't count as the album "1989".
  if (/^\d+$/.test(g) || /^\d+$/.test(a)) return false;
  if (isKnownWord(g)) return false;
  // Two known words ("psychedelic rock") aren't a typo of two others ("Psychedelic rap").
  const words = normalize(guess).split(' ');
  if (words.length > 1 && words.every((w) => TERMS.has(w))) return false;
  // A typo rarely changes the first letter, unless it's a long name.
  if (a.length < 8 && g[0] !== a[0]) return false;
  return typoDistance(g, a) <= allowedTypos(a.length);
}

function matchesAny(guess, answers) {
  return answers.some((answer) => isMatch(guess, answer));
}

// "2019" -> 2019, "'98" -> 1998, anything else -> null
// This year: a year after it is impossible (songs can't come from the future).
function currentYear() {
  return new Date().getFullYear();
}

// "2019" -> 2019, "'98" -> 1998, "'35" -> 1935 (a short year is the latest one
// that isn't in the future), anything else -> null
function parseYear(guess) {
  const text = String(guess).trim();
  if (/^(19|20)\d\d$/.test(text)) return Number(text);
  const short = text.match(/^['’`](\d\d)$/);
  if (short) {
    const n = Number(short[1]);
    return 2000 + n <= currentYear() ? 2000 + n : 1900 + n;
  }
  return null;
}

// "Max Martin and Shellback" -> ["Max Martin", "Shellback"] (at most 3 parts)
function splitGuess(guess) {
  return String(guess)
    .split(/\s*(?:,|&|\+|\/|\band\b|\bfeat\b\.?|\bft\b\.?|\bfeaturing\b|\bwith\b)\s*/i)
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 3);
}

/*
 * Genres. A guess counts when it names one of the song's genres, allowing a
 * typo on longer names, or when it's a genre word that is part of one:
 * "pop" for "Dance-pop" or "Electropop", "rock" for "Pop rock", "R&B" for
 * "Contemporary R&B". A genre that only sits under a broader umbrella doesn't
 * share the guess's word, so it doesn't count: "rock" isn't "Grunge", "latin"
 * isn't "Reggaeton". The board shows the genre the guess actually matched.
 */
const GENRE_TERMS = [
  'pop', 'rock', 'rap', 'hip hop', 'r&b', 'rnb', 'rhythm and blues', 'soul', 'funk', 'punk', 'jazz', 'blues', 'metal',
  'house', 'disco', 'dance', 'country', 'folk', 'indie', 'alternative', 'emo', 'grunge', 'trap', 'drill', 'techno',
  'trance', 'reggae', 'ska', 'latin', 'gospel', 'swing', 'salsa', 'bachata', 'reggaeton', 'afrobeats', 'afrobeat',
  'dubstep', 'electronic', 'electronica', 'electro', 'edm', 'grime', 'garage', 'dancehall', 'soca', 'cumbia', 'merengue',
  'opera', 'classical', 'ambient', 'new wave', 'synthpop', 'synthwave', 'industrial', 'hardcore', 'bluegrass', 'americana',
  'christian', 'christmas', 'holiday', 'ballad', 'crunk', 'hyperpop', 'kpop', 'jpop', 'britpop', 'eurodance', 'motown',
  'doo wop', 'shoegaze', 'rockabilly', 'psychedelic', 'glam', 'soft rock', 'hard rock', 'heavy metal', 'teen pop',
  'dance pop', 'pop rock', 'pop punk', 'neo soul', 'new jack swing', 'quiet storm', 'corrido', 'afropop', 'amapiano',
  'moombahton', 'dembow', 'chillwave', 'lo fi', 'lofi', 'vaporwave', 'drum and bass', 'dub', 'big band', 'easy listening',
];
// Ways of saying the same genre: "rap" is hip hop, "RnB" is R&B.
const GENRE_SAME = [
  ['rap', 'hip hop'], ['r and b', 'rnb', 'rhythm and blues'], ['edm', 'electronic dance music'],
  ['christmas', 'holiday', 'christmas music', 'holiday music'], ['kpop', 'k pop'], ['jpop', 'j pop'],
];
// Endings that make a compound genre from a genre word: "electro" + "pop".
const GENRE_TAILS = new Set(['pop', 'core', 'wave', 'step', 'tronica', 'gaze']);

// Does a genre word or phrase sit inside this genre's name?
function genreHasWords(words, genre) {
  const parts = normalize(genre).split(' ');
  for (let i = 0; i + words.length <= parts.length; i++) {
    if (words.every((w, k) => parts[i + k] === w)) return true;
  }
  if (words.length === 1) { // a compound word: "pop" in "electropop", "electro" in "electropop"
    const [w] = words;
    return parts.some((p) => p !== w && ((p.endsWith(w) && p.length - w.length >= 3) || (p.startsWith(w) && GENRE_TAILS.has(p.slice(w.length)))));
  }
  return false;
}

// Which of the song's genres does this guess name? (null if none)
function matchGenre(guess, genres) {
  // "pop music" is "pop" (unless "… music" is the genre's own name, like "Christmas music")
  const plain = normalize(guess);
  const g = genres.some((genre) => compact(genre) === compact(plain)) ? plain : plain.replace(/ music$/, '');
  if (!g) return null;
  const same = GENRE_SAME.find((group) => group.includes(g)) || [g];
  for (const variant of same) { // spelled out (allowing a typo on a long name)
    const hit = genres.find((genre) => compact(genre) === compact(variant)) || genres.find((genre) => isMatch(variant, genre));
    if (hit) return hit;
  }
  if (!same.some((v) => TERMS.has(compact(v)))) return null; // only real genre words reach inside a name
  for (const variant of same) {
    const hit = genres.find((genre) => genreHasWords(variant.split(' '), genre));
    if (hit) return hit;
  }
  return null;
}

// Kept for older code and tests: the genres plus their other names.
function genreAnswers(genres) {
  const out = genres.slice();
  for (const group of GENRE_SAME) {
    if (genres.some((genre) => group.some((v) => compact(v) === compact(genre)))) out.push(...group.filter((v) => !out.includes(v)));
  }
  return out;
}

/*
 * Countries, and the other ways people say them. A guess for the main
 * artist's country can be the country's name, a short form or the
 * nationality: "USA", "America", "American" all mean the United States.
 */
const COUNTRY_ALIASES = {
  'United States': ['United States of America', 'USA', 'US', 'U.S.', 'U.S.A.', 'America', 'American', 'the States'],
  'United Kingdom': ['UK', 'U.K.', 'Britain', 'Great Britain', 'British', 'England', 'English', 'Scotland', 'Scottish', 'Wales', 'Welsh', 'Northern Ireland'],
  Canada: ['Canadian'], Australia: ['Australian', 'Aussie'], 'New Zealand': ['NZ', 'Kiwi'], Ireland: ['Irish', 'Republic of Ireland'],
  Barbados: ['Barbadian', 'Bajan'], Jamaica: ['Jamaican'], 'Trinidad and Tobago': ['Trinidad', 'Trinidadian'],
  'Puerto Rico': ['Puerto Rican', 'PR'], Mexico: ['Mexican'], Colombia: ['Colombian'], Cuba: ['Cuban'], 'Dominican Republic': ['Dominican'],
  Panama: ['Panamanian'], Venezuela: ['Venezuelan'], Brazil: ['Brazilian'], Argentina: ['Argentine', 'Argentinian'], Spain: ['Spanish'],
  France: ['French'], Germany: ['German'], Sweden: ['Swedish'], Norway: ['Norwegian'], Denmark: ['Danish'], Netherlands: ['Dutch', 'Holland'],
  Belgium: ['Belgian'], Italy: ['Italian'], Iceland: ['Icelandic'], Finland: ['Finnish'], Switzerland: ['Swiss'], Austria: ['Austrian'],
  'South Korea': ['Korea', 'Korean', 'Republic of Korea'], Japan: ['Japanese'], India: ['Indian'], Nigeria: ['Nigerian'],
  'South Africa': ['South African'], Ghana: ['Ghanaian'], Kosovo: ['Kosovan'], Albania: ['Albanian'], Israel: ['Israeli'],
  Portugal: ['Portuguese'], Russia: ['Russian'], Poland: ['Polish'], Romania: ['Romanian'], Greece: ['Greek'], Haiti: ['Haitian'],
  Lebanon: ['Lebanese'], Philippines: ['Filipino', 'Philippine'], China: ['Chinese'], Taiwan: ['Taiwanese'], Morocco: ['Moroccan'],
};
function countryAnswers(countries) {
  const out = [];
  for (const c of countries) out.push(c, ...(COUNTRY_ALIASES[c] || []));
  return out;
}

// Songs whose album is a film or show's soundtrack ("Furious 7: Original
// Motion Picture Soundtrack"): the album doubles as a film connection.
const SOUNDTRACK = /soundtrack|motion picture|music from (?:and inspired by )?the|original score|music from/i;

// Ways people shorten a film or album name:
// "The Twilight Saga: Breaking Dawn – Part 1" -> "Twilight Saga", "Twilight", "Breaking Dawn"
function shortNames(name) {
  const out = [];
  const parts = stripParens(name).split(/\s*(?::|–|—|\s-\s)\s*/).map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    if (/^(part \w+|original motion picture soundtrack|music from .*|soundtrack|the album|original soundtrack.*|deluxe.*)$/i.test(part)) continue;
    out.push(part);
    const saga = part.match(/^(?:the\s+)?(.+?)\s+saga$/i);
    if (saga) out.push(saga[1]);
  }
  return out;
}

const CONNECTION_KINDS = {
  featured: 'featured artist', writer: 'writer', producer: 'producer', film: 'film', tv: 'TV',
  game: 'video game', sample: 'sample', original: 'original performer',
  member: 'band member',
};

// Album tracks that can't be guessed: "Intro", "Interlude", "Skit #2"…
const GENERIC_TRACK = /^(intro|outro|interlude|skit|prelude|reprise|untitled|hidden track|bonus track|segue|introduction|overture|coda|epilogue|prologue|(intro|outro|interlude|skit)\s*\d*|[ivx]+|\d+)$/;

/*
 * Turn a song from songs.js into the "slots": the facts there are to find.
 * Each base fact (artist, title, genre, country, album, year) pays once;
 * connections (featured artists, writers, producers, band members who
 * played on the recording, samples, film/TV placements, the original
 * performer of a cover) pay for the first two found.
 *
 * Songs with verified bonus data (song.bonus, from songs-bonus.js) also get:
 *   track  – other songs from the same album: a hit is 2F, a deeper cut 5F;
 *            only the best one found counts
 * buildSlots(song, { bonus: false }) leaves the bonus data out.
 */
function buildSlots(song, { bonus = true } = {}) {
  const slots = [];
  const list = (x) => x || [];
  const key = (text) => compact(stripParens(text || ''));
  const extra = (bonus && song.bonus) || {};

  // A person's names: their own, the song's aliases for them, and their
  // nicknames from the shared list (js/artist-names.js).
  const namesOf = (p) => [p.name, ...list(p.aliases), ...nicknamesOf(p.name)].filter((n, i, all) => all.indexOf(n) === i);
  const surnamesOf = (people) => people.map((p) => surnameOf(p.name)).filter(Boolean);

  // Naming any one main artist counts: a name, a nickname, or (for a person,
  // not a band) their surname alone.
  const artists = list(song.artists);
  const ownArtistNames = artists.flatMap((a) => [a.name, ...list(a.aliases)]);
  slots.push({
    id: 'artist', cat: 'artist', display: artists.map((a) => a.name).join(' & '),
    answers: artists.flatMap(namesOf), surnames: surnamesOf(artists), floors: FLOORS.artist,
    exactOnly: artists.flatMap((a) => nicknamesOf(a.name)).filter((n) => shortNickname(n) && !ownArtistNames.some((o) => key(o) === key(n))),
  });

  slots.push({
    id: 'title', cat: 'title', display: song.title,
    answers: [song.title, stripParens(song.title), ...list(song.titleAliases)], floors: FLOORS.title,
  });

  // The album, unless it's the song's own name or the artist's (a title track
  // or a self-titled album would be a free extra answer), or the song was
  // only ever a single. Then the record label is worth the same instead.
  const soundtrack = song.album && SOUNDTRACK.test(song.album);
  // (Close counts: "Chicago 16" by Chicago is one typo-forgiven guess away from the band.)
  const albumNames = song.album ? [song.album, stripParens(song.album), ...list(song.albumAliases)] : [];
  const sounds = (names) => names.some((n) => albumNames.some((a) => key(a) === key(n) || isMatch(n, a) || isMatch(a, n)));
  const overlaps = song.album && (sounds([song.title, stripParens(song.title), ...list(song.titleAliases)])
    || sounds(artists.flatMap((a) => [a.name, ...list(a.aliases)])));   // the song's own names: a nickname never removes the album
  // Either the album or the record label earns this one 8F reward.
  const albumAnswers = song.album && !soundtrack && !overlaps ? [song.album, stripParens(song.album), ...list(song.albumAliases)] : [];
  const named = slots.slice();
  const labels = list(song.label).filter((l) => !named.some((slot) => slotMatches(l, slot)));
  const labelAnswers = labels.flatMap((l) => {
    const base = l.replace(/\s+(records|recordings|music( group)?|entertainment|label)$/i, '');
    return [l, base, `${base} Records`, `${base} Recordings`];
  }).filter((a, i, all) => all.indexOf(a) === i && !named.some((slot) => slotMatches(a, slot)));
  if (albumAnswers.length || labelAnswers.length) {
    slots.push({
      id: 'album', cat: 'album', floors: FLOORS.album,
      display: albumAnswers.length ? song.album : labels[0], album: albumAnswers.length ? song.album : null, labels,
      isLabel: !albumAnswers.length, answers: [...albumAnswers, ...labelAnswers], albumAnswers, labelAnswers,
    });
  }

  // A nickname spelled exactly like this song's title or album names that
  // instead ("Whitney" is the album Whitney on a Whitney Houston song).
  const own = new Set(artists.flatMap((a) => [a.name, ...list(a.aliases)]).map(key));
  const taken = new Set(slots.filter((x) => x.cat === 'title' || x.cat === 'album').flatMap((x) => x.answers).map(key));
  slots[0].answers = slots[0].answers.filter((a) => own.has(key(a)) || !taken.has(key(a)));

  slots.push({ id: 'year', cat: 'year', display: String(song.year) });

  const genres = [...list(song.genres), ...list(extra.genres)];
  if (genres.length) {
    slots.push({ id: 'genre', cat: 'genre', display: genres[0], genres, answers: genreAnswers(genres), floors: FLOORS.genre });
  }

  const countries = list(song.country);
  if (countries.length) {
    slots.push({
      id: 'country', cat: 'country', display: countries[0], countries, countryBy: extra.countryBy || {},
      answers: countryAnswers(countries), floors: FLOORS.country,
    });
  }

  // Connections. One person who both wrote and produced it (or played on it
  // and wrote it) is one connection.
  const performers = [...artists, ...list(song.featured)].flatMap(namesOf);
  const connections = [];
  // A connection's answers: its names plus the artist's nicknames. The
  // surname rule (`person`) only looks at the song's own names for them
  // (`ownNames`), never at nicknames ("Mother Monster" doesn't make "Monster" a surname).
  const connect = (name, aliases, kind, more = {}) => {
    const ownNames = [name, ...list(aliases)].filter((a, i, all) => all.indexOf(a) === i);
    const nicks = nicknamesOf(name).filter((n) => !ownNames.some((a) => key(a) === key(n)));
    const answers = [...ownNames, ...nicks];
    const strict = nicks.filter(shortNickname);
    const same = connections.find((c) => answers.some((a) => c.answers.some((b) => key(a) === key(b))));
    if (same) {
      if (!same.kinds.includes(kind)) same.kinds.push(kind);
      same.answers.push(...answers.filter((a) => !same.answers.includes(a)));
      same.ownNames.push(...ownNames.filter((a) => !same.ownNames.includes(a)));
      same.exactOnly.push(...strict);
      if (more.person) same.person = true;
      if (more.surnames) same.surnames = [...list(same.surnames), ...more.surnames];
      return;
    }
    connections.push({ display: name, answers, ownNames, exactOnly: strict, kinds: [kind], ...more });
  };
  // Featured artists who are people: their surname counts, as for the main
  // artist, and (as for writers) any surname in the song's own names for them.
  // A band's last word, or a stage-name word ("Stallion"), doesn't.
  list(song.featured).forEach((f) => connect(f.name, f.aliases, 'featured', { surnames: surnamesOf([f]), person: Boolean(surnameOf(f.name)) || SURNAME_PEOPLE.has(compact(f.name)) }));
  // Writers, producers and band members are people: any of their surnames counts (5+ letters, exact).
  list(extra.credits || song.credits)
    .filter((c) => !matchesAny(c.name, performers))
    .forEach((c) => c.roles.forEach((role) => connect(c.name, c.aliases, role, { person: true })));
  // Band members who performed on the recording.
  list(extra.members)
    .filter((m) => !matchesAny(m.name, performers))
    .forEach((m) => connect(m.name, m.aliases, 'member', { person: true }));
  // A sample is one connection, whether you name the sampled song or its artist.
  const samples = extra.samples || list(song.links).filter((l) => l.kind === 'sample');
  samples.forEach((l) => {
    const by = l.by ? ` (${l.by})` : '';
    connect(`${l.name}${by}`, [l.name, stripParens(l.name), ...(l.by ? [l.by] : []), ...list(l.aliases), ...list(l.byAliases)].filter((a, i, all) => a && all.indexOf(a) === i), 'sample');
  });
  list(extra.links || song.links).filter((l) => l.kind !== 'sample').forEach((l) => {
    connect(l.name, [...shortNames(l.name), ...list(l.aliases)], l.kind, { person: l.kind === 'original' });
  });
  if (soundtrack) connect(song.album, [...shortNames(song.album), ...list(song.albumAliases)], 'film');
  // A connection that sounds like the song, album or artist ("Endless Love",
  // the film, for the song "Endless Love") would be a free second answer.
  // (A record label that is also a person, like will.i.am, stays a connection: the label answer goes.)
  const base = slots.filter((slot) => slot.answers).map((slot) => (slot.cat === 'album' && slot.labels
    ? { ...slot, labels: null, answers: slot.albumAnswers } : slot));
  const clashes = (answer) => base.some((slot) => (slot.cat === 'album' && !slot.answers.length ? false : slotMatches(answer, slot)));
  const kept = connections.filter((c) => !clashes(c.display) && !clashes(stripParens(c.display)));
  kept.forEach((c) => {
    c.answers = c.answers.filter((a) => !clashes(a));
    c.ownNames = c.ownNames.filter((a) => c.answers.includes(a));   // the surname rule only reads names that survived
  });
  const albumSlot = slots.find((slot) => slot.cat === 'album' && slot.labels);
  if (albumSlot) {
    const others = slots.filter((o) => o !== albumSlot && o.answers);
    albumSlot.labelAnswers = albumSlot.labelAnswers.filter((a) => !kept.some((c) => c.answers.some((b) => isMatch(a, b) || isMatch(b, a)))
      && !others.some((o) => slotMatches(a, o)));
    albumSlot.answers = [...albumSlot.albumAnswers, ...albumSlot.labelAnswers];
    albumSlot.labels = albumSlot.labels.filter((l) => matchesAny(l, albumSlot.labelAnswers));
    if (!albumSlot.album) albumSlot.display = albumSlot.labels[0];
    if (!albumSlot.answers.length) slots.splice(slots.indexOf(albumSlot), 1);
  }
  kept.filter((c) => c.answers.length).forEach((c, i) => {
    slots.push({
      id: `link-${i}`, cat: 'link', display: c.display, person: Boolean(c.person), kinds: c.kinds, surnames: c.surnames || [],
      ownNames: c.ownNames, exactOnly: c.exactOnly || [],
      roles: c.kinds.map((k) => CONNECTION_KINDS[k] || k), answers: c.answers, floors: FLOORS.connection,
    });
  });

  // Other songs from the same album. Not this song or a version of it, nothing
  // that sounds like another answer, and nothing that's just a word we know
  // ("Intro", a genre, a country, a year).
  const others = slots.filter((slot) => slot.answers);
  // (stored as { hit: [...], deep: [...] }: names, or { name, aliases })
  const tracks = extra.tracks || {};
  const asTrack = (tier) => (t) => (typeof t === 'string' ? { name: t, tier } : { ...t, tier });
  [...list(tracks.hit).map(asTrack('hit')), ...list(tracks.deep).map(asTrack('deep'))].forEach((t, i) => {
    const plain = stripParens(t.name);
    const answers = [t.name, plain, ...list(t.aliases)].filter((a, k, all) => all.indexOf(a) === k);
    if (!compact(plain) || GENERIC_TRACK.test(normalize(plain)) || TERMS.has(compact(plain)) || parseYear(plain) || parseDecade(plain)) return;
    if (answers.some((a) => others.some((slot) => slotMatches(a, slot) || slot.answers.some((b) => isMatch(b, a))))) return;
    slots.push({
      id: `track-${i}`, cat: 'track', tier: t.tier === 'hit' ? 'hit' : 'deep', display: t.name,
      answers, floors: t.tier === 'hit' ? FLOORS.trackHit : FLOORS.trackDeep,
    });
  });

  return slots;
}

// The most floors a song can give: every base fact, the exact year, two
// connections, and (with bonus data) its best album track.
function maxFloors(song, options) {
  const slots = buildSlots(song, options);
  const base = slots.filter((s) => s.floors && ['artist', 'title', 'album', 'genre', 'country'].includes(s.cat)).reduce((sum, s) => sum + s.floors, 0);
  const links = Math.min(CONFIG.paidConnections, slots.filter((s) => s.cat === 'link').length);
  const track = Math.max(0, ...slots.filter((s) => s.cat === 'track').map((s) => s.floors));
  return base + FLOORS.yearExact + links * FLOORS.connection + track;
}

// What a song with every base fact is worth: 55 floors. An album track can add up to 5.
const PERFECT_FLOORS = FLOORS.artist + FLOORS.title + FLOORS.album + FLOORS.genre + FLOORS.country
  + FLOORS.yearExact + CONFIG.paidConnections * FLOORS.connection;
const BONUS_FLOORS = FLOORS.trackDeep;

// Songs that can give all 55 base floors. Rides use only these (the 30
// hand-made songs always count, so rides before the chart hits arrived never
// change). Bonus data is left out, so adding it never changes a Daily Ride.
function canBePerfect(song) {
  return maxFloors(song, { bonus: false }) === PERFECT_FLOORS;
}

// Every country name we know, so "Austria" isn't taken as a typo of "Australia".
const ALL_COUNTRY_WORDS = new Set(Object.entries(COUNTRY_ALIASES).flat(2).map((c) => compact(c)));
rememberTerms([...GENRE_TERMS, ...ALL_COUNTRY_WORDS]);

// Does this guess fill this slot?
function slotMatches(guess, slot) {
  return Boolean(matchedAnswer(guess, slot));
}

// What this guess matched in this slot (the genre it named, say), or null.
function matchedAnswer(guess, slot) {
  if (!slot.answers) return null;
  const found = slot.display || String(guess);
  if (slot.cat === 'genre') return matchGenre(guess, slot.genres || slot.answers);
  if (slot.cat === 'country') {
    // Which of the artists' countries it named ("USA" -> "United States")
    const exactOnly = ALL_COUNTRY_WORDS.has(compact(guess));
    if (!slot.countries) return slot.answers.some((a) => (exactOnly ? compact(a) === compact(guess) : isMatch(guess, a))) ? found : null;
    const hit = slot.countries.find((c) => countryAnswers([c]).some((a) => (exactOnly ? compact(a) === compact(guess) : isMatch(guess, a))));
    return hit || null;
  }
  if (slot.cat === 'album' && slot.labels) {
    if (matchesAny(guess, slot.albumAnswers)) return slot.album;
    const label = slot.labels.find((l) => matchesAny(guess, slot.labelAnswers.filter((a) => compact(a).startsWith(compact(l.replace(/\s+(records|recordings|music( group)?|entertainment|label)$/i, ''))))));
    return label || (matchesAny(guess, slot.labelAnswers) ? slot.labels[0] : null);
  }
  if (slot.exactOnly && slot.exactOnly.length) {
    const strict = new Set(slot.exactOnly.map((n) => compact(n)));
    if (slot.answers.some((a) => (strict.has(compact(a)) ? compact(a) === compact(guess) : isMatch(guess, a)))) return found;
  } else if (matchesAny(guess, slot.answers)) return found;
  // A performer who's a person (not a band) can be named by surname alone:
  // exact, 5+ letters, not a genre/country word ("Swift", "Bieber").
  if (slot.surnames && slot.surnames.includes(compact(guess)) && !TERMS.has(compact(guess))) return found;
  // For people (writers, producers…), a surname on its own is fine
  // ("Antonoff"), as long as it's at least 5 letters, spelled exactly, and
  // not a word that means something else ("House").
  if (slot.person && !TERMS.has(compact(guess))) {
    const g = compact(guess);
    const hit = (slot.ownNames || slot.answers).some((answer) => {
      const words = normalize(answer).split(' ');
      const last = words[words.length - 1];
      return words.length > 1 && last.length >= 5 && last === g;
    });
    if (hit) return found;
  }
  return null;
}

// Did the guess name this slot's answer exactly (no typo, no partial name)?
function exactlyMatches(guess, slot) {
  if (slot.cat === 'genre') {
    const hit = matchGenre(guess, slot.genres || slot.answers);
    const g = normalize(guess);
    const same = GENRE_SAME.find((group) => group.includes(g)) || [g];
    return Boolean(hit) && same.some((v) => compact(v) === compact(hit));
  }
  // A performer's surname, spelled exactly, names them exactly ("McCartney" is
  // Paul McCartney, not a typo of the album "McCartney II").
  if ((slot.surnames || []).includes(compact(guess))) return true;
  return slot.answers.some((a) => compact(a) === compact(guess));
}

const decadeOf = (year) => Math.floor(year / 10) * 10;

// What the one year guess earns: 8 for the exact year, 3 for another year in
// the same decade (2013 for a 2017 song), nothing otherwise. altYears count as exact.
function yearFloors(guessYear, song) {
  const years = [song.year, ...(song.altYears || [])];
  if (years.includes(guessYear)) return FLOORS.yearExact;
  if (years.some((y) => decadeOf(y) === decadeOf(guessYear))) return FLOORS.decade;
  return 0;
}

// "year 1999", "yr '99" -> 1999: a guess that says outright it's the year.
function explicitYear(guess) {
  const m = String(guess).trim().match(/^(?:year|yr)\b[\s:]*(.+)$/i);
  return m ? parseYear(m[1]) : null;
}

// "the 90s", "1990s", "'90s", "nineties" -> 1990. Anything else -> null.
// Decades can't be guessed: this only spots one so the game can ask for a year.
const DECADE_WORDS = {
  sixties: 1960, seventies: 1970, eighties: 1980, nineties: 1990,
  noughties: 2000, aughts: 2000, 'two thousands': 2000, 'twenty tens': 2010, 'twenty twenties': 2020,
};
function parseDecade(guess) {
  const text = normalize(String(guess).replace(/[’`]/g, "'")).replace(/^(the|in the) /, '');
  if (DECADE_WORDS[text]) return DECADE_WORDS[text];
  const full = text.match(/^((?:19|20)\d)0 ?s$/);
  if (full) return Number(full[1]) * 10;
  const short = text.match(/^(\d)0 ?s$/);
  // "the 30s" is the 1930s: the 2030s haven't happened yet.
  if (short) { const d = Number(short[1]) * 10; return 2000 + d <= currentYear() ? 2000 + d : 1900 + d; }
  return null;
}

// Why a year guess earned what it did, in words.
function yearReason(guessYear, song) {
  const years = [song.year, ...(song.altYears || [])];
  if (years.includes(guessYear)) return 'Exact year';
  if (years.some((y) => decadeOf(y) === decadeOf(guessYear))) return 'Correct decade';
  return 'No credit';
}

/*
 * Check one guess against the current round.
 *
 *   round = { song, slots, revealed: Set of slot ids, yearUsed }
 *
 * Returns what happened, without changing anything:
 *   hits             – ids of newly found slots
 *   shown            – for each of them, what the guess matched (the genre it named…)
 *   already          – the guess matched something already found (worth nothing)
 *   alreadySlots     – which found slots it matched
 *   year             – { guess, floors } if this was the round's one year guess
 *                      (floors = the best that guess is worth; see yearFloors)
 *   yearAlreadyUsed  – it was a year, but they already spent their year guess
 *   futureYear       – a year that hasn't happened yet (doesn't use the guess)
 *   decadeTyped      – they typed a decade ("the 90s"); only years can be guessed,
 *                      so it doesn't use the guess either
 *   miss             – nothing matched ("No match yet." There's no penalty.)
 *
 * Text is checked before years, so for a song called "1999" (or the album
 * "1989"), typing the number scores the title without using up the year
 * guess. To guess the year anyway, type "year 1999".
 */
function evaluateGuess(guess, round) {
  const result = {
    hits: [], shown: {}, already: false, alreadySlots: [], year: null, yearAlreadyUsed: false, futureYear: null,
    decadeTyped: null, miss: false,
  };

  const tryText = (text) => {
    let matched = false;
    let slots = round.slots.filter((slot) => slot.cat !== 'year' && slotMatches(text, slot));
    // Spelled exactly right beats close: "Randy DeBarge" is Randy, not also Bunny DeBarge.
    const exact = slots.filter((slot) => exactlyMatches(text, slot));
    if (exact.length) slots = exact;
    for (const slot of slots) {
      matched = true;
      if (round.revealed.has(slot.id)) {
        result.already = true;
        if (!result.alreadySlots.includes(slot.id)) result.alreadySlots.push(slot.id);
      } else if (!result.hits.includes(slot.id)) {
        result.hits.push(slot.id);
        result.shown[slot.id] = matchedAnswer(text, slot) || slot.display;
      }
    }
    return matched;
  };
  const tryYear = (year) => {
    // A year that hasn't happened yet is a slip: it doesn't use up the guess.
    if (year > currentYear()) { result.futureYear = year; return result; }
    if (round.yearUsed) result.yearAlreadyUsed = true;
    else result.year = { guess: year, floors: yearFloors(year, round.song) };
    return result;
  };

  // 1. "year 1999": they're definitely guessing the year.
  const stated = explicitYear(guess);
  if (stated !== null) return tryYear(stated);

  // 2. Does the whole guess match a fact (including number titles like "1999")?
  if (tryText(guess)) return result;

  // 3. A decade ("the 2010s")? Those can't be guessed: ask for a year instead.
  const decade = parseDecade(guess);
  if (decade !== null) { result.decadeTyped = decade; return result; }

  // 4. A year?
  const year = parseYear(guess);
  if (year !== null) return tryYear(year);

  // 5. Maybe they named several things at once: "Max Martin and Shellback".
  const parts = splitGuess(guess);
  if (parts.length > 1) {
    for (const part of parts) tryText(part);
    if (result.hits.length || result.already) return result;
  }

  // 6. Nothing matched.
  result.miss = true;
  return result;
}

// A fresh round for a song: nothing found yet.
function startScoring(song) {
  return {
    song, slots: buildSlots(song), revealed: new Set(),
    yearUsed: false, yearGuess: null,
    yearCredit: 0,      // floors earned for the year guess (same decade 3, exact year 8)
    linksPaid: 0,       // connections that earned floors (only the first two do)
    trackCredit: 0,     // best album track so far: 2 for a hit, 5 for a deeper cut
    paid: {},           // floors each found fact earned, by slot id
    shown: {},          // what each found fact was named as (the genre the guess matched)
    floors: 0,
  };
}

/*
 * Apply one guess to a round (changing it) and work out the floors earned.
 * Returns everything evaluateGuess does, plus:
 *   found  – [{ slot, floors, shown }] for each fact found by this guess
 *   gained – floors earned by this guess
 * There is one year guess: the exact year earns 8, another year in the same decade 3.
 */
function scoreGuess(guess, round) {
  const result = evaluateGuess(guess, round);
  const found = [];
  let gained = 0;
  for (const id of result.hits) {
    const slot = round.slots.find((s) => s.id === id);
    round.revealed.add(id);
    round.shown[id] = result.shown[id] || slot.display;
    let floors = slot.floors;
    if (slot.cat === 'link') {
      floors = round.linksPaid < CONFIG.paidConnections ? FLOORS.connection : 0;
      if (floors) round.linksPaid++;
    } else if (slot.cat === 'track') {
      // Only the best album track counts: a hit then a deeper cut is 2, then 3 more.
      floors = Math.max(0, slot.floors - round.trackCredit);
      round.trackCredit = Math.max(round.trackCredit, slot.floors);
    }
    round.paid[id] = floors;
    found.push({ slot, floors, shown: round.shown[id] });
    gained += floors;
  }
  if (result.year) {
    round.yearUsed = true;
    round.yearGuess = result.year.guess;
    round.yearCredit = result.year.floors;
    result.year.added = result.year.floors;
    gained += result.year.added;
  }
  round.floors += gained;
  return { ...result, found, gained };
}

// Is there nothing left worth floors on this song?
function roundComplete(round) {
  if (round.floors >= maxFloors(round.song)) return true;
  const open = (cat) => round.slots.some((s) => s.cat === cat && !round.revealed.has(s.id));
  const baseDone = round.slots.every((s) => !['artist', 'title', 'album', 'genre', 'country'].includes(s.cat) || round.revealed.has(s.id));
  const linksDone = round.linksPaid >= CONFIG.paidConnections || !open('link');
  const bestTrack = Math.max(0, ...round.slots.filter((s) => s.cat === 'track').map((s) => s.floors));
  const tracksDone = round.trackCredit >= bestTrack;
  const yearDone = round.yearUsed;
  return baseDone && linksDone && tracksDone && yearDone;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    normalize, compact, stripParens, levenshtein, currentYear, yearReason, typoDistance, allowedTypos, isMatch, matchesAny, genreAnswers, matchGenre,
    GENRE_TERMS, rememberSongs, rememberTerms, nicknamesOf, surnameOf, SURNAME_PEOPLE,
    COUNTRY_ALIASES, countryAnswers, shortNames, parseYear, explicitYear, parseDecade,
    splitGuess, buildSlots, maxFloors, slotMatches, matchedAnswer, exactlyMatches, yearFloors, evaluateGuess,
    startScoring, scoreGuess, roundComplete, PERFECT_FLOORS, BONUS_FLOORS, canBePerfect,
  };
}
