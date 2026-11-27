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

// Longer answers are allowed more typos.
function allowedTypos(length) {
  if (length <= 3) return 0;
  if (length <= 6) return 1;
  if (length <= 11) return 2;
  return 3;
}

// Is this guess close enough to this answer?
function isMatch(guess, answer) {
  const g = compact(guess);
  const a = compact(answer);
  if (!g || !a) return false;
  if (g === a) return true;
  // Numbers must be exact, so "1988" doesn't count as the album "1989".
  if (/^\d+$/.test(g) || /^\d+$/.test(a)) return false;
  return levenshtein(g, a) <= allowedTypos(a.length);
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
 * Broad genres. Wikipedia-style genre lists are very specific ("dance-pop",
 * "contemporary R&B", "trap"), but a player might just say "pop", "R&B" or
 * "rap". Each broad genre below counts whenever one of the song's genres
 * fits its pattern (tested against the normalized genre, so "R&B" reads as
 * "r and b" and "Hip-hop" as "hip hop").
 */
const BROAD_GENRES = [
  { name: 'Pop', test: /pop/ },
  { name: 'Rock', test: /rock|grunge|punk|metal|\bemo\b/ },
  { name: 'Hip hop', test: /hip hop|\brap|trap|drill|crunk|grime|hyphy|boom bap|g funk|gangsta/, aliases: ['Rap'] },
  { name: 'R&B', test: /\br and b\b|rhythm and blues|new jack swing|quiet storm/, aliases: ['RnB', 'Rhythm and blues'] },
  { name: 'Country', test: /country/ },
  { name: 'Dance', test: /dance(?!hall)|\bedm\b|house|eurodance|hi nrg/ },
  { name: 'Electronic', test: /electro|\bedm\b|house|techno|trance|dubstep|drum and bass|synthwave/, aliases: ['EDM'] },
  { name: 'Latin', test: /latin|reggaeton|bachata|salsa|cumbia|dembow|corrido|regional mexican|merengue/ },
  { name: 'Reggae', test: /\breggae\b|dancehall/ },
  { name: 'Soul', test: /soul/ },
  { name: 'Funk', test: /funk/ },
  { name: 'Disco', test: /disco/ },
  { name: 'Folk', test: /folk/ },
  { name: 'Alternative', test: /alternative|\balt\b/ },
  { name: 'Indie', test: /indie/ },
  { name: 'Punk', test: /punk/ },
  { name: 'Metal', test: /metal/ },
  { name: 'Jazz', test: /jazz/ },
  { name: 'Blues', test: /(^|[^d] )blues/ },
  { name: 'Gospel', test: /gospel|christian/ },
  { name: 'Ballad', test: /ballad/ },
  { name: 'Afrobeats', test: /afro/ },
  { name: 'Christmas', test: /christmas|holiday/ },
];

// Every answer that fills the genre slot: the song's own genres plus the
// broad genres they belong to. ["Dance-pop", "R&B"] -> also "Pop", "R&B", "RnB"…
function genreAnswers(genres) {
  const answers = genres.slice();
  const has = (name) => answers.some((a) => compact(a) === compact(name));
  for (const broad of BROAD_GENRES) {
    if (!genres.some((g) => broad.test.test(normalize(g)))) continue;
    for (const name of [broad.name, ...(broad.aliases || [])]) if (!has(name)) answers.push(name);
  }
  return answers;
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
};

// Turn a song from songs.js into the "slots": the facts there are to find.
// Each base fact (artist, title, genre, country, album, year) pays once;
// connections (featured artists, writers, producers, samples, film/TV
// placements, the original performer of a cover) pay for the first two found.
function buildSlots(song) {
  const slots = [];
  const list = (x) => x || [];
  const key = (text) => compact(stripParens(text || ''));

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
    slots.push({ id: 'genre', cat: 'genre', display: genres[0], answers: genreAnswers(genres), floors: FLOORS.genre });
  }

  const countries = list(song.country);
  if (countries.length) {
    slots.push({ id: 'country', cat: 'country', display: countries[0], answers: countryAnswers(countries), floors: FLOORS.country });
  }

  // Connections. One person who both wrote and produced it is one connection.
  const performers = [...artists, ...list(song.featured)].flatMap((p) => [p.name, ...list(p.aliases)]);
  const connections = [];
  const connect = (name, aliases, kind, extra = {}) => {
    const answers = [name, ...list(aliases)];
    const same = connections.find((c) => answers.some((a) => c.answers.some((b) => key(a) === key(b))));
    if (same) {
      if (!same.kinds.includes(kind)) same.kinds.push(kind);
      same.answers.push(...answers.filter((a) => !same.answers.includes(a)));
      return;
    }
    connections.push({ display: name, answers, kinds: [kind], ...extra });
  };
  list(song.featured).forEach((f) => connect(f.name, f.aliases, 'featured', { person: true }));
  list(song.credits)
    .filter((c) => !matchesAny(c.name, performers))
    .forEach((c) => c.roles.forEach((role) => connect(c.name, c.aliases, role, { person: true })));
  list(song.links).forEach((l) => {
    const by = l.by ? ` (${l.by})` : '';
    if (l.kind === 'sample') connect(`${l.name}${by}`, [l.name, ...(l.by ? [l.by] : []), ...list(l.aliases)], 'sample');
    else connect(l.name, [...shortNames(l.name), ...list(l.aliases)], l.kind, { person: l.kind === 'original' });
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
      id: `link-${i}`, cat: 'link', display: c.display, person: Boolean(c.person),
      roles: c.kinds.map((k) => CONNECTION_KINDS[k] || k), answers: c.answers, floors: FLOORS.connection,
    });
  });

  // A broad genre that sounds like another answer ("Dance" and the band DNCE)
  // would fill two slots with one guess, so that song doesn't get it.
  const genreSlot = slots.find((slot) => slot.cat === 'genre');
  if (genreSlot) {
    const others = slots.filter((slot) => slot.answers && slot !== genreSlot);
    genreSlot.answers = genreSlot.answers.filter((answer) => genres.includes(answer)
      || !others.some((other) => slotMatches(answer, other) || other.answers.some((a) => isMatch(a, answer))));
  }

  return slots;
}

// The most floors a song can give: every base fact, the exact year, and two connections.
function maxFloors(song) {
  const slots = buildSlots(song);
  const base = slots.filter((s) => s.floors && s.cat !== 'link').reduce((sum, s) => sum + s.floors, 0);
  const links = Math.min(CONFIG.paidConnections, slots.filter((s) => s.cat === 'link').length);
  return base + FLOORS.yearExact + links * FLOORS.connection;
}

// What a song with every kind of fact is worth: 45 floors.
const PERFECT_FLOORS = FLOORS.artist + FLOORS.title + FLOORS.album + FLOORS.genre + FLOORS.country
  + FLOORS.yearExact + CONFIG.paidConnections * FLOORS.connection;

// Songs that can give all 45 floors. Rides use only these (the 30 hand-made
// songs always count, so rides before the chart hits arrived never change).
function canBePerfect(song) {
  return maxFloors(song) === PERFECT_FLOORS;
}

// Every country name we know, so "Austria" isn't taken as a typo of "Australia".
const ALL_COUNTRY_WORDS = new Set(Object.entries(COUNTRY_ALIASES).flat(2).map((c) => compact(c)));

// Does this guess fill this slot?
function slotMatches(guess, slot) {
  if (!slot.answers) return false;
  if (slot.cat === 'country' && ALL_COUNTRY_WORDS.has(compact(guess))) {
    return slot.answers.some((a) => compact(a) === compact(guess));
  }
  if (matchesAny(guess, slot.answers)) return true;
  // For people (writers, producers…), a surname on its own is fine
  // ("Antonoff"), as long as it's at least 5 letters and spelled exactly.
  if (slot.person) {
    const g = compact(guess);
    return slot.answers.some((answer) => {
      const words = normalize(answer).split(' ');
      const last = words[words.length - 1];
      return words.length > 1 && last.length >= 5 && last === g;
    });
  }
  return false;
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
 *   already          – the guess matched something already found (worth nothing)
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
    hits: [], already: false, year: null, yearAlreadyUsed: false, decade: null, decadeAlreadyUsed: false, miss: false,
  };

  const tryText = (text) => {
    let matched = false;
    let slots = round.slots.filter((slot) => slot.cat !== 'year' && slotMatches(text, slot));
    // Spelled exactly right beats close: "Randy DeBarge" is Randy, not also Bunny DeBarge.
    const exact = slots.filter((slot) => slot.answers.some((a) => compact(a) === compact(text)));
    if (exact.length) slots = exact;
    for (const slot of slots) {
      matched = true;
      if (round.revealed.has(slot.id)) result.already = true;
      else if (!result.hits.includes(slot.id)) result.hits.push(slot.id);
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
    yearCredit: 0, // floors earned for when it came out (decade 3, exact year 6)
    linksPaid: 0,  // connections that earned floors (only the first two do)
    paid: {},      // floors each found fact earned, by slot id
    floors: 0,
  };
}

/*
 * Apply one guess to a round (changing it) and work out the floors earned.
 * Returns everything evaluateGuess does, plus:
 *   found  – [{ slot, floors }] for each fact found by this guess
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
    let floors = slot.floors;
    if (slot.cat === 'link') {
      floors = round.linksPaid < CONFIG.paidConnections ? FLOORS.connection : 0;
      if (floors) round.linksPaid++;
    }
    round.paid[id] = floors;
    found.push({ slot, floors });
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
  const allFound = round.slots.every((s) => s.cat === 'year' || round.revealed.has(s.id));
  return allFound && round.yearUsed && (round.decadeUsed || round.yearCredit >= FLOORS.decade);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    normalize, compact, stripParens, levenshtein, isMatch, matchesAny, BROAD_GENRES, genreAnswers,
    COUNTRY_ALIASES, countryAnswers, shortNames, parseYear, explicitYear, parseDecade, decadeMatches,
    splitGuess, buildSlots, maxFloors, slotMatches, yearFloors, evaluateGuess, startScoring, scoreGuess, roundComplete, PERFECT_FLOORS, canBePerfect,
  };
}
