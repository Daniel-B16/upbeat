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
function rememberTerms(words) { for (const w of words) if (compact(w)) TERMS.add(compact(w)); }
// The song list's genres and people (game.js and the tests call this once).
function rememberSongs(songs) {
  for (const song of songs) {
    rememberTerms(song.genres || []);
    for (const p of [...(song.artists || []), ...(song.featured || []), ...(song.credits || [])]) {
      for (const n of [p.name, ...(p.aliases || [])]) if (compact(n)) NAMES.add(compact(n));
    }
  }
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
  // A typo rarely changes the first letter, unless it's a long name.
  if (a.length < 8 && g[0] !== a[0]) return false;
  return typoDistance(g, a) <= allowedTypos(a.length);
}

function matchesAny(guess, answers) {
  return answers.some((answer) => isMatch(guess, answer));
}

// "2019" -> 2019, "'98" -> 1998, anything else -> null
function parseYear(guess) {
  const text = String(guess).trim();
  if (/^(19|20)\d\d$/.test(text)) return Number(text);
  const short = text.match(/^['’`](\d\d)$/);
  if (short) {
    const n = Number(short[1]);
    return n > 40 ? 1900 + n : 2000 + n;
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
  const g = normalize(guess);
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
/*
 * Listening answers: a signature sound you can hear in the clip, or a second
 * language sung or spoken in it. The song list stores the plain name
 * ("Saxophone", "Spanish"); these are the other natural ways to say it.
 */
const SOUND_NAMES = {
  Saxophone: ['sax', 'saxophone', 'saxophones', 'alto sax', 'tenor sax'],
  Whistling: ['whistling', 'whistle', 'whistled', 'whistles'],
  'Talk box': ['talk box', 'talkbox'],
  Harmonica: ['harmonica', 'mouth harp', 'blues harp'],
  Accordion: ['accordion'],
  Bagpipes: ['bagpipes', 'bagpipe'],
  Banjo: ['banjo'],
  Ukulele: ['ukulele', 'uke'],
  Sitar: ['sitar'],
  'Steel drums': ['steel drums', 'steel drum', 'steelpan', 'steel pan'],
  Marimba: ['marimba'],
  Xylophone: ['xylophone'],
  Flute: ['flute', 'flutes'],
  Horns: ['horns', 'horn', 'horn section', 'brass', 'brass section', 'trumpet', 'trumpets'],
  Violin: ['violin', 'violins', 'fiddle'],
  Strings: ['strings', 'string section', 'violins'],
  Harp: ['harp'],
  Choir: ['choir', 'gospel choir'],
  Theremin: ['theremin'],
  Yodeling: ['yodeling', 'yodelling', 'yodel'],
  Beatboxing: ['beatboxing', 'beatbox'],
  Scratching: ['scratching', 'scratches', 'record scratch', 'record scratching', 'turntable scratching', 'turntables', 'dj scratching'],
  Mandolin: ['mandolin'],
  Glockenspiel: ['glockenspiel'],
  'Sleigh bells': ['sleigh bells', 'jingle bells'],
  Cowbell: ['cowbell'],
  Didgeridoo: ['didgeridoo'],
  Bells: ['bells', 'church bells'],
};
const LANGUAGE_NAMES = {
  Spanish: ['spanish', 'espanol', 'castellano', 'spanglish'],
  English: ['english', 'ingles', 'spanglish'],
  Portuguese: ['portuguese', 'portugues'],
  French: ['french', 'francais'],
  Italian: ['italian', 'italiano'],
  German: ['german', 'deutsch'],
  Korean: ['korean', 'hangugeo'],
  Japanese: ['japanese', 'nihongo'],
  Hindi: ['hindi'],
  Punjabi: ['punjabi'],
  Arabic: ['arabic'],
  Hebrew: ['hebrew'],
  Yoruba: ['yoruba'],
  Swahili: ['swahili'],
  Zulu: ['zulu', 'isizulu'],
  Tagalog: ['tagalog', 'filipino'],
  'Jamaican Patois': ['patois', 'jamaican patois', 'patwa'],
  'Haitian Creole': ['haitian creole', 'kreyol', 'creole'],
  Greek: ['greek'],
  Russian: ['russian'],
  Mandarin: ['mandarin', 'chinese'],
  Albanian: ['albanian'],
};
// Words around the answer that don't change it: "the sax riff", "sung in Spanish".
const LISTEN_FILLER = /\b(the|a|an|some|that|this|its|riff|riffs|solo|solos|line|lines|hook|intro|outro|sound|sounds|part|parts|break|bit|bits|playing|played|on|with|lead|in|sung|singing|rapped|rapping|rap|lyrics|lyric|verse|verses|language|words|vocals?|spoken|chorus)\b/g;
const listenWords = (guess) => normalize(guess).replace(LISTEN_FILLER, ' ').replace(/\s+/g, ' ').trim();
const listenAnswers = (item) => (item.kind === 'language' ? LANGUAGE_NAMES[item.name] : SOUND_NAMES[item.name]) || [item.name];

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
  member: 'band member', vocalist: 'lead vocalist',
};

// Album tracks that can't be guessed: "Intro", "Interlude", "Skit #2"…
const GENERIC_TRACK = /^(intro|outro|interlude|skit|prelude|reprise|untitled|hidden track|bonus track|segue|introduction|overture|coda|epilogue|prologue|(intro|outro|interlude|skit)\s*\d*|[ivx]+|\d+)$/;

/*
 * Turn a song from songs.js into the "slots": the facts there are to find.
 * Each base fact (artist, title, genre, country, album, year) pays once;
 * connections (featured artists, writers, producers, band members or lead
 * vocalists on the recording, samples, film/TV placements, the original
 * performer of a cover) pay for the first two found.
 *
 * Songs with verified bonus data (song.bonus, from songs-bonus.js) also get:
 *   listen – signature sounds or second languages heard in the clip: one 5F
 *            reward, whichever is named first
 *   track  – other songs from the same album: a hit is 2F, a deeper cut 5F;
 *            only the best one found counts
 * buildSlots(song, { bonus: false }) leaves the bonus data out.
 */
function buildSlots(song, { bonus = true } = {}) {
  const slots = [];
  const list = (x) => x || [];
  const key = (text) => compact(stripParens(text || ''));
  const extra = (bonus && song.bonus) || {};

  // Naming any one main artist counts.
  const artists = list(song.artists);
  slots.push({
    id: 'artist', cat: 'artist', display: artists.map((a) => a.name).join(' & '),
    answers: artists.flatMap((a) => [a.name, ...list(a.aliases)]), floors: FLOORS.artist,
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
    || sounds(artists.flatMap((a) => [a.name, ...list(a.aliases)])));
  if (song.album && !soundtrack && !overlaps) {
    slots.push({
      id: 'album', cat: 'album', display: song.album,
      answers: [song.album, stripParens(song.album), ...list(song.albumAliases)], floors: FLOORS.album,
    });
  } else if (list(song.label).length) {
    slots.push({
      id: 'album', cat: 'album', display: `${song.label[0]} (record label)`, isLabel: true,
      answers: song.label.flatMap((l) => [l, l.replace(/\s+(records|recordings|music( group)?|entertainment|label)$/i, '')]),
      floors: FLOORS.album,
    });
  }

  slots.push({ id: 'year', cat: 'year', display: String(song.year) });

  const genres = list(song.genres);
  if (genres.length) {
    slots.push({ id: 'genre', cat: 'genre', display: genres[0], genres, answers: genreAnswers(genres), floors: FLOORS.genre });
  }

  const countries = list(song.country);
  if (countries.length) {
    slots.push({ id: 'country', cat: 'country', display: countries[0], answers: countryAnswers(countries), floors: FLOORS.country });
  }

  // Connections. One person who both wrote and produced it (or played on it
  // and wrote it) is one connection.
  const performers = [...artists, ...list(song.featured)].flatMap((p) => [p.name, ...list(p.aliases)]);
  const connections = [];
  const connect = (name, aliases, kind, more = {}) => {
    const answers = [name, ...list(aliases)];
    const same = connections.find((c) => answers.some((a) => c.answers.some((b) => key(a) === key(b))));
    if (same) {
      if (!same.kinds.includes(kind)) same.kinds.push(kind);
      same.answers.push(...answers.filter((a) => !same.answers.includes(a)));
      if (more.person) same.person = true;
      return;
    }
    connections.push({ display: name, answers, kinds: [kind], ...more });
  };
  list(song.featured).forEach((f) => connect(f.name, f.aliases, 'featured', { person: true }));
  list(song.credits)
    .filter((c) => !matchesAny(c.name, performers))
    .forEach((c) => c.roles.forEach((role) => connect(c.name, c.aliases, role, { person: true })));
  // Band members and lead vocalists who performed on the recording.
  list(extra.members)
    .filter((m) => !matchesAny(m.name, performers))
    .forEach((m) => connect(m.name, m.aliases, m.role === 'vocalist' ? 'vocalist' : 'member', { person: true }));
  // A sample is one connection, whether you name the sampled song or its artist.
  const samples = extra.samples || list(song.links).filter((l) => l.kind === 'sample');
  samples.forEach((l) => {
    const by = l.by ? ` (${l.by})` : '';
    connect(`${l.name}${by}`, [l.name, stripParens(l.name), ...(l.by ? [l.by] : []), ...list(l.aliases), ...list(l.byAliases)].filter((a, i, all) => a && all.indexOf(a) === i), 'sample');
  });
  list(song.links).filter((l) => l.kind !== 'sample').forEach((l) => {
    connect(l.name, [...shortNames(l.name), ...list(l.aliases)], l.kind, { person: l.kind === 'original' });
  });
  if (soundtrack) connect(song.album, [...shortNames(song.album), ...list(song.albumAliases)], 'film');
  // A connection that sounds like the song, album or artist ("Endless Love",
  // the film, for the song "Endless Love") would be a free second answer.
  const base = slots.filter((slot) => slot.answers);
  const clashes = (answer) => base.some((slot) => slotMatches(answer, slot));
  const kept = connections.filter((c) => !clashes(c.display) && !clashes(stripParens(c.display)));
  kept.forEach((c) => { c.answers = c.answers.filter((a) => !clashes(a)); });
  kept.filter((c) => c.answers.length).forEach((c, i) => {
    slots.push({
      id: `link-${i}`, cat: 'link', display: c.display, person: Boolean(c.person), kinds: c.kinds,
      roles: c.kinds.map((k) => CONNECTION_KINDS[k] || k), answers: c.answers, floors: FLOORS.connection,
    });
  });

  // Listening: what you can hear in this clip. One reward for any of them.
  const named = slots.filter((slot) => slot.answers);
  list(extra.listen).forEach((item, i) => {
    // (A language can share its word with the country: evaluateGuess takes turns.)
    const answers = listenAnswers(item).filter((a) => !named.some((slot) => !(item.kind === 'language' && slot.cat === 'country') && slotMatches(a, slot)));
    if (!answers.length) return;
    slots.push({
      id: `listen-${i}`, cat: 'listen', kind: item.kind, display: item.name,
      answers, floors: FLOORS.listen,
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
// connections, and (with bonus data) listening and its best album track.
function maxFloors(song, options) {
  const slots = buildSlots(song, options);
  const base = slots.filter((s) => s.floors && ['artist', 'title', 'album', 'genre', 'country'].includes(s.cat)).reduce((sum, s) => sum + s.floors, 0);
  const links = Math.min(CONFIG.paidConnections, slots.filter((s) => s.cat === 'link').length);
  const listen = slots.some((s) => s.cat === 'listen') ? FLOORS.listen : 0;
  const track = Math.max(0, ...slots.filter((s) => s.cat === 'track').map((s) => s.floors));
  return base + FLOORS.yearExact + links * FLOORS.connection + listen + track;
}

// What a song with every base fact is worth: 55 floors. Bonus answers can add up to 10.
const PERFECT_FLOORS = FLOORS.artist + FLOORS.title + FLOORS.album + FLOORS.genre + FLOORS.country
  + FLOORS.yearExact + CONFIG.paidConnections * FLOORS.connection;
const BONUS_FLOORS = FLOORS.listen + FLOORS.trackDeep;

// Songs that can give all 55 base floors. Rides use only these (the 30
// hand-made songs always count, so rides before the chart hits arrived never
// change). Bonus data is left out, so adding it never changes a Daily Ride.
function canBePerfect(song) {
  return maxFloors(song, { bonus: false }) === PERFECT_FLOORS;
}

// Every country name we know, so "Austria" isn't taken as a typo of "Australia".
const ALL_COUNTRY_WORDS = new Set(Object.entries(COUNTRY_ALIASES).flat(2).map((c) => compact(c)));
rememberTerms([...GENRE_TERMS, ...ALL_COUNTRY_WORDS, ...Object.values(SOUND_NAMES).flat(), ...Object.values(LANGUAGE_NAMES).flat()]);

// Does this guess fill this slot?
function slotMatches(guess, slot) {
  return Boolean(matchedAnswer(guess, slot));
}

// What this guess matched in this slot (the genre it named, say), or null.
function matchedAnswer(guess, slot) {
  if (!slot.answers) return null;
  const found = slot.display || String(guess);
  if (slot.cat === 'genre') return matchGenre(guess, slot.genres || slot.answers);
  if (slot.cat === 'listen') {
    const g = listenWords(guess);
    return slot.answers.some((a) => isMatch(g, a)) ? found : null;
  }
  if (slot.cat === 'country' && ALL_COUNTRY_WORDS.has(compact(guess))) {
    return slot.answers.some((a) => compact(a) === compact(guess)) ? found : null;
  }
  if (matchesAny(guess, slot.answers)) return found;
  // For people (writers, producers…), a surname on its own is fine
  // ("Antonoff"), as long as it's at least 5 letters, spelled exactly, and
  // not a word that means something else ("House").
  if (slot.person && !TERMS.has(compact(guess))) {
    const g = compact(guess);
    const hit = slot.answers.some((answer) => {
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
  if (slot.cat === 'listen') return slot.answers.some((a) => compact(a) === compact(listenWords(guess)));
  return slot.answers.some((a) => compact(a) === compact(guess));
}

const decadeOf = (year) => Math.floor(year / 10) * 10;

// The best a year guess can earn: 6 for the exact year; 3 for one year off
// or for the right decade; 1 for two years off. altYears count as exact.
function yearFloors(guessYear, song) {
  const years = [song.year, ...(song.altYears || [])];
  const off = Math.min(...years.map((y) => Math.abs(y - guessYear)));
  if (off === 0) return FLOORS.yearExact;
  if (off === 1 || years.some((y) => decadeOf(y) === decadeOf(guessYear))) return FLOORS.decade;
  if (off === 2) return FLOORS.yearOff2;
  return 0;
}

// Is the song from this decade (1990 for the 1990s)?
function decadeMatches(decade, song) {
  return [song.year, ...(song.altYears || [])].some((y) => decadeOf(y) === decade);
}

// "year 1999", "yr '99" -> 1999: a guess that says outright it's the year.
function explicitYear(guess) {
  const m = String(guess).trim().match(/^(?:year|yr)\b[\s:]*(.+)$/i);
  return m ? parseYear(m[1]) : null;
}

// "the 90s", "1990s", "'90s", "nineties" -> 1990. Anything else -> null.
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
  if (short) { const d = Number(short[1]) * 10; return d >= 50 ? 1900 + d : 2000 + d; }
  return null;
}

/*
 * Check one guess against the current round.
 *
 *   round = { song, slots, revealed: Set of slot ids, yearUsed, decadeUsed }
 *
 * Returns what happened, without changing anything:
 *   hits             – ids of newly found slots
 *   shown            – for each of them, what the guess matched (the genre it named…)
 *   already          – the guess matched something already found (worth nothing)
 *   alreadySlots     – which found slots it matched
 *   year             – { guess, floors } if this was the round's one year guess
 *                      (floors = the best that guess is worth; see yearFloors)
 *   yearAlreadyUsed  – it was a year, but they already spent their year guess
 *   decade           – { guess, right } if this was the round's one decade guess
 *   decadeAlreadyUsed
 *   miss             – nothing matched ("No match yet." There's no penalty.)
 *
 * Text is checked before years, so for a song called "1999" (or the album
 * "1989"), typing the number scores the title without using up the year
 * guess. To guess the year anyway, type "year 1999".
 */
function evaluateGuess(guess, round) {
  const result = {
    hits: [], shown: {}, already: false, alreadySlots: [], year: null, yearAlreadyUsed: false,
    decade: null, decadeAlreadyUsed: false, miss: false,
  };

  const tryText = (text) => {
    let matched = false;
    let slots = round.slots.filter((slot) => slot.cat !== 'year' && slotMatches(text, slot));
    // Spelled exactly right beats close: "Randy DeBarge" is Randy, not also Bunny DeBarge.
    const exact = slots.filter((slot) => exactlyMatches(text, slot));
    if (exact.length) slots = exact;
    // One word, two facts ("Spanish": a Spanish artist singing a Spanish verse):
    // it names the country first, and the language next time.
    const country = slots.find((slot) => slot.cat === 'country');
    if (country && slots.some((slot) => slot.cat === 'listen')) {
      slots = slots.filter((slot) => slot.cat !== (round.revealed.has(country.id) ? 'country' : 'listen'));
    }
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
    if (round.yearUsed) result.yearAlreadyUsed = true;
    else result.year = { guess: year, floors: yearFloors(year, round.song) };
    return result;
  };

  // 1. "year 1999": they're definitely guessing the year.
  const stated = explicitYear(guess);
  if (stated !== null) return tryYear(stated);

  // 2. Does the whole guess match a fact (including number titles like "1999")?
  if (tryText(guess)) return result;

  // 3. A decade? ("the 2010s")
  const decade = parseDecade(guess);
  if (decade !== null) {
    if (round.decadeUsed) result.decadeAlreadyUsed = true;
    else result.decade = { guess: decade, right: decadeMatches(decade, round.song) };
    return result;
  }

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
    yearUsed: false, yearGuess: null, decadeUsed: false, decadeGuess: null,
    yearCredit: 0,      // floors earned for when it came out (decade 3, exact year 8)
    linksPaid: 0,       // connections that earned floors (only the first two do)
    listenPaid: false,  // the listening reward is earned once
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
 * The year pays its best award once: the decade earns 3, a later exact
 * year adds 3 more; a near-miss year (1 off) is worth the same as the decade.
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
    } else if (slot.cat === 'listen') {
      floors = round.listenPaid ? 0 : FLOORS.listen;
      round.listenPaid = true;
    } else if (slot.cat === 'track') {
      // Only the best album track counts: a hit then a deeper cut is 2, then 3 more.
      floors = Math.max(0, slot.floors - round.trackCredit);
      round.trackCredit = Math.max(round.trackCredit, slot.floors);
    }
    round.paid[id] = floors;
    found.push({ slot, floors, shown: round.shown[id] });
    gained += floors;
  }
  const raiseYearCredit = (to) => {
    const added = Math.max(0, to - round.yearCredit);
    round.yearCredit = Math.max(round.yearCredit, to);
    return added;
  };
  if (result.year) {
    round.yearUsed = true;
    round.yearGuess = result.year.guess;
    result.year.added = raiseYearCredit(result.year.floors);
    gained += result.year.added;
  }
  if (result.decade) {
    round.decadeUsed = true;
    round.decadeGuess = result.decade.guess;
    result.decade.added = result.decade.right ? raiseYearCredit(FLOORS.decade) : 0;
    gained += result.decade.added;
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
  const listenDone = round.listenPaid || !open('listen');
  const bestTrack = Math.max(0, ...round.slots.filter((s) => s.cat === 'track').map((s) => s.floors));
  const tracksDone = round.trackCredit >= bestTrack;
  const yearDone = round.yearUsed && (round.decadeUsed || round.yearCredit >= FLOORS.decade);
  return baseDone && linksDone && listenDone && tracksDone && yearDone;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    normalize, compact, stripParens, levenshtein, typoDistance, allowedTypos, isMatch, matchesAny, genreAnswers, matchGenre,
    GENRE_TERMS, SOUND_NAMES, LANGUAGE_NAMES, listenWords, rememberSongs, rememberTerms,
    COUNTRY_ALIASES, countryAnswers, shortNames, parseYear, explicitYear, parseDecade, decadeMatches,
    splitGuess, buildSlots, maxFloors, slotMatches, matchedAnswer, exactlyMatches, yearFloors, evaluateGuess,
    startScoring, scoreGuess, roundComplete, PERFECT_FLOORS, BONUS_FLOORS, canBePerfect,
  };
}
