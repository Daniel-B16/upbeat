/*
 * match.js — decides whether a guess is right.
 *
 * Players type all sorts of things: "the weeknd", "Weeknd", "weekend",
 * "synthpop", "Synth-Pop". These helpers squash text into a simple form and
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
function normalize(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // é -> e, ö -> o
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

  slots.push({
    id: 'album', cat: 'album', display: song.album,
    answers: [song.album, stripParens(song.album), ...people(song.albumAliases)], floors: FLOORS.album,
  });

  slots.push({ id: 'year', cat: 'year', display: String(song.year), floors: FLOORS.yearExact });

  slots.push({
    id: 'subgenre', cat: 'subgenre', display: song.subgenres[0],
    answers: song.subgenres.slice(), floors: FLOORS.subgenre,
  });

  // Skip credits that are the performer: you already scored them as the artist.
  const performerNames = [...people(song.artists), ...people(song.featured)]
    .flatMap((p) => [p.name, ...people(p.aliases)]);
  song.credits
    .filter((credit) => !matchesAny(credit.name, performerNames))
    .forEach((credit, i) => {
      slots.push({
        id: `credit-${i}`, cat: 'credit', display: credit.name, roles: credit.roles,
        answers: [credit.name, ...people(credit.aliases)], floors: FLOORS.credit,
      });
    });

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

/*
 * Check one guess against the current round.
 *
 *   round = { song, slots, revealed: Set of slot ids, yearUsed: true/false }
 *
 * Returns what happened, without changing anything:
 *   hits             – ids of newly found slots
 *   already          – the guess matched something already found
 *   year             – { guess, floors } if this was the round's year guess
 *   yearAlreadyUsed  – they already spent their one year guess
 *   popHint          – they typed "pop" (true of every song here!)
 *   strike           – this guess costs a strike
 */
function evaluateGuess(guess, round) {
  const result = { hits: [], already: false, year: null, yearAlreadyUsed: false, popHint: false, strike: false };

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

  // 1. Does the whole guess match something on the board?
  if (tryText(guess)) return result;

  // 2. Is it a year?
  const year = parseYear(guess);
  if (year !== null) {
    if (round.yearUsed) result.yearAlreadyUsed = true;
    else result.year = { guess: year, floors: yearFloors(year, round.song) };
    return result;
  }

  // 3. Everything in this game is pop, so nudge them toward a sub-genre.
  if (compact(guess) === 'pop') {
    result.popHint = true;
    return result;
  }

  // 4. Maybe they named several things at once: "Max Martin and Shellback".
  const parts = splitGuess(guess);
  if (parts.length > 1) {
    let anyMiss = false;
    let anyHit = false;
    for (const part of parts) {
      if (tryText(part)) anyHit = true;
      else anyMiss = true;
    }
    if (anyHit) {
      result.strike = anyMiss; // a wrong name in the list still costs a strike
      return result;
    }
  }

  // 5. Nothing matched.
  result.strike = true;
  return result;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    normalize, compact, stripParens, levenshtein, isMatch, matchesAny,
    parseYear, splitGuess, buildSlots, slotMatches, yearFloors, evaluateGuess,
  };
}
