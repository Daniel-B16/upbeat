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

// Turn a song from songs.js into the "slots" shown on the board.
// Each slot is one fact the player can find.
function buildSlots(song) {
  const slots = [];
  const people = (list) => list || [];

  people(song.artists).forEach((artist, i) => {
    slots.push({
      id: `artist-${i}`, cat: 'artist', display: artist.name,
      answers: [artist.name, ...people(artist.aliases)], floors: FLOORS.artist,
    });
  });

  people(song.featured).forEach((artist, i) => {
    slots.push({
      id: `featured-${i}`, cat: 'featured', display: artist.name,
      answers: [artist.name, ...people(artist.aliases)], floors: FLOORS.featured,
    });
  });

  slots.push({
    id: 'title', cat: 'title', display: song.title,
    answers: [song.title, stripParens(song.title), ...people(song.titleAliases)], floors: FLOORS.title,
  });

  // A few songs were only ever singles, so they have no album to guess.
  if (song.album) {
    slots.push({
      id: 'album', cat: 'album', display: song.album,
      answers: [song.album, stripParens(song.album), ...people(song.albumAliases)], floors: FLOORS.album,
    });
  }

  slots.push({ id: 'year', cat: 'year', display: String(song.year), floors: FLOORS.yearExact });

  const genres = people(song.genres);
  if (genres.length) {
    slots.push({
      id: 'genre', cat: 'genre', display: genres[0],
      answers: genreAnswers(genres), floors: FLOORS.genre,
    });
  }

  // Skip credits that are the performer: you already scored them as the artist.
  const performerNames = [...people(song.artists), ...people(song.featured)]
    .flatMap((p) => [p.name, ...people(p.aliases)]);
  people(song.credits)
    .filter((credit) => !matchesAny(credit.name, performerNames))
    .forEach((credit, i) => {
      slots.push({
        id: `credit-${i}`, cat: 'credit', display: credit.name, roles: credit.roles,
        answers: [credit.name, ...people(credit.aliases)], floors: FLOORS.credit,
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

// Does this guess fill this slot?
function slotMatches(guess, slot) {
  if (!slot.answers) return false;
  if (matchesAny(guess, slot.answers)) return true;
  // For songwriters and producers, a surname on its own is fine ("Antonoff"),
  // as long as it's at least 5 letters and spelled exactly.
  if (slot.cat === 'credit') {
    const g = compact(guess);
    return slot.answers.some((answer) => {
      const words = normalize(answer).split(' ');
      const last = words[words.length - 1];
      return words.length > 1 && last.length >= 5 && last === g;
    });
  }
  return false;
}

// How many floors a year guess earns. altYears count as exact.
function yearFloors(guessYear, song) {
  const years = [song.year, ...(song.altYears || [])];
  const off = Math.min(...years.map((y) => Math.abs(y - guessYear)));
  if (off === 0) return FLOORS.yearExact;
  if (off === 1) return FLOORS.yearOff1;
  if (off === 2) return FLOORS.yearOff2;
  return 0;
}

// "year 1999", "yr '99" -> 1999: a guess that says outright it's the year.
function explicitYear(guess) {
  const m = String(guess).trim().match(/^(?:year|yr)\b[\s:]*(.+)$/i);
  return m ? parseYear(m[1]) : null;
}

/*
 * Check one guess against the current round.
 *
 *   round = { song, slots, revealed: Set of slot ids, yearUsed: true/false }
 *
 * Returns what happened, without changing anything:
 *   hits             – ids of newly found slots
 *   already          – the guess matched something already found (worth nothing)
 *   year             – { guess, floors } if this was the round's one year guess
 *   yearAlreadyUsed  – it was a year, but they already spent their year guess
 *   miss             – nothing matched ("No match yet." There's no penalty.)
 *
 * Text is checked before years, so for a song called "1999" (or the album
 * "1989"), typing the number scores the title without using up the year
 * guess. To guess the year anyway, type "year 1999".
 */
function evaluateGuess(guess, round) {
  const result = { hits: [], already: false, year: null, yearAlreadyUsed: false, miss: false };

  const tryText = (text) => {
    let matched = false;
    for (const slot of round.slots) {
      if (slot.cat === 'year' || !slotMatches(text, slot)) continue;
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

  // 3. Is it a year?
  const year = parseYear(guess);
  if (year !== null) return tryYear(year);

  // 4. Maybe they named several things at once: "Max Martin and Shellback".
  const parts = splitGuess(guess);
  if (parts.length > 1) {
    for (const part of parts) tryText(part);
    if (result.hits.length || result.already) return result;
  }

  // 5. Nothing matched.
  result.miss = true;
  return result;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    normalize, compact, stripParens, levenshtein, isMatch, matchesAny, BROAD_GENRES, genreAnswers,
    parseYear, explicitYear, splitGuess, buildSlots, slotMatches, yearFloors, evaluateGuess,
  };
}
