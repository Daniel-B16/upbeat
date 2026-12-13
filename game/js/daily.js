/*
 * daily.js — picks the same 5 songs for everyone on a given day.
 *
 * There's no server, so how does everyone get the same songs? Every player's
 * browser runs the same recipe: turn today's date into a number (a "seed"),
 * and use that seed to shuffle the song list. Same date, same seed, same
 * shuffle, same songs. A new day starts at midnight in the player's own
 * time zone, like Wordle.
 *
 * The songs are dealt out in "cycles": with 1,030 songs and 5 per day, every
 * song is used once over 206 days before anything repeats.
 */
const Daily = (() => {
  const FIRST_DAY = '2026-11-26'; // Daily ride #1

  // Today's date as "YYYY-MM-DD" in the player's time zone.
  function dateKey(date = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  // "2026-11-26" -> days since 1970, counted in whole days (no clocks or time zones).
  function toDays(key) {
    const [y, m, d] = key.split('-').map(Number);
    return Math.round(Date.UTC(y, m - 1, d) / 86400000);
  }

  function fromDays(days) {
    return new Date(days * 86400000).toISOString().slice(0, 10);
  }

  // Which daily ride this is: #1 on FIRST_DAY, #2 the day after, and so on.
  function dayNumber(key) {
    return toDays(key) - toDays(FIRST_DAY) + 1;
  }

  // Move a date key forward or back: shiftKey("2026-12-31", 1) -> "2027-01-01"
  function shiftKey(key, days) {
    return fromDays(toDays(key) + days);
  }

  // Turn text into a 32-bit number (FNV-1a hash).
  function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  // A repeatable random number generator (mulberry32).
  function randomFrom(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /*
   * The song pool grew on this day: the 30 hand-made songs were joined by
   * 1,000 chart hits. Earlier rides keep using only the original 30, so a ride
   * that already happened (or is happening today) never changes its songs.
   * Chart hits are the songs with a `billboard` field. game.js passes in
   * ridePool(SONGS): the songs that could give all 55 floors that day.
   */
  const BIG_POOL_DAY = '2026-11-28';

  /*
   * The chart hits left out of rides because they couldn't give all 55 floors
   * on BIG_POOL_DAY. Frozen: any change to the pool would reshuffle every
   * Daily Ride, so songs that later become complete (bonus answers, a
   * stricter typo rule) still stay out. tests/daily.test.js checks that every
   * song in the pool can still give 55.
   */
  const LEFT_OUT = new Set([
    'again', 'all-about-that-bass', 'all-i-want-for-christmas-is-you', 'all-you-wanted',
    'another-day-in-paradise', 'aperture', 'astronaut-in-the-ocean', 'attention', 'baby-got-back', 'babydoll',
    'back-to-friends', 'bartender', 'beat-it', 'beautiful', 'birds-of-a-feather', 'boys-a-liar-pt-2',
    'careless-whisper', 'coming-up', 'crank-that-soulja-boy', 'dance-monkey', 'dirt-off-your-shoulder',
    'dont-let-me-get-me', 'dracula', 'drift-away', 'drops-of-jupiter', 'easy-on-me', 'end-of-beginning',
    'endless-love', 'everything-i-wanted', 'faith', 'fallin', 'funkytown', 'gangnam-style',
    'get-the-party-started', 'ghostbusters', 'golden', 'good-as-hell', 'happy', 'heat-waves', 'hello', 'hero',
    'hey-ya', 'hit-em-up-style-oops', 'honeybee', 'hot-girl-bummer', 'i-can-do-it-with-a-broken-heart',
    'i-dont-want-to-wait', 'i-love-you-always-forever', 'i-remember-everything', 'i-wanna-love-you',
    'if-i-aint-got-you', 'im-n-luv-wit-a-stripper', 'im-yours', 'is-it-over-now', 'jack-and-diane',
    'jessies-girl', 'just-a-lil-bit', 'just-like-a-pill', 'kiss-kiss', 'let-it-rock', 'lips-of-an-angel',
    'locked-up', 'lonely-no-more', 'love-song', 'love-story', 'lovegame', 'me-and-u', 'mine', 'need-to-know',
    'numb', 'obsession-no-es-amor', 'omg', 'our-song', 'party-all-the-time', 'perfect', 'picture',
    'pink-pony-club', 'pink-skies', 'pumped-up-kicks', 'right-thurr', 'rockstar', 'roses', 'royals',
    'running-up-that-hill', 'sad', 'sailor-song', 'set-fire-to-the-rain', 'so-sick', 'soak-up-the-sun',
    'something-in-the-orange', 'south-side', 'stick-season', 'summer', 'sure-thing', 'take-me-to-church',
    'talk', 'team', 'the-first-cut-is-the-deepest', 'the-great-divide', 'the-way-it-is', 'titi-me-pregunto',
    'toosie-slide', 'traitor', 'unbelievable', 'underneath-the-tree', 'undressed', 'vampire',
    'waiting-on-the-world-to-change', 'wake-me-up-before-you-go-go', 'when-doves-cry',
    'when-you-gonna-give-it-up-to-me', 'wildflower', 'womanizer', 'you-need-to-calm-down',
    'your-body-is-a-wonderland', 'youre-still-the-one',
  ]);
  // The songs rides use: the hand-made ones and the complete chart hits.
  const ridePool = (songs) => songs.filter((s) => !s.billboard || !LEFT_OUT.has(s.id));

  /*
   * All songs, reordered for the given day. The first `perDay` are that day's
   * ride; the rest follow as backups in case a preview won't load.
   */
  function songOrder(key, songs, perDay = 5) {
    const bigPool = key >= BIG_POOL_DAY; // "YYYY-MM-DD" text sorts like dates
    const pool = bigPool ? songs : songs.filter((s) => !s.billboard);
    // Sort by id first, so the order in songs.js doesn't matter.
    const ids = pool.map((s) => s.id).sort();
    const daysPerCycle = Math.max(1, Math.floor(ids.length / perDay));
    const index = bigPool ? toDays(key) - toDays(BIG_POOL_DAY) : dayNumber(key) - 1;
    const cycle = Math.floor(index / daysPerCycle);
    const slot = ((index % daysPerCycle) + daysPerCycle) % daysPerCycle;

    const random = randomFrom(hash(`${bigPool ? 'upbeat-big' : 'upbeat'}-cycle-${cycle}`));
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }

    const start = slot * perDay;
    const ordered = ids.slice(start).concat(ids.slice(0, start));
    const byId = new Map(pool.map((s) => [s.id, s]));
    return ordered.map((id) => byId.get(id));
  }

  /*
   * The Swap song pass: the predetermined alternates for one slot of the
   * day's ride, best first (the rest are backups in case a preview won't
   * load). They come from the far end of the day's order, which rides never
   * reach, and each slot has its own: slot 0 gets the last song, slot 1 the
   * one before it, and so on, five apart. So everyone who swaps the same
   * slot on the same day gets the same song.
   */
  function swapOrder(key, songs, slot, perDay = 5, backups = 3) {
    const order = songOrder(key, songs, perDay);
    const out = [];
    for (let i = order.length - 1 - slot; i >= perDay * 2 && out.length <= backups; i -= perDay) out.push(order[i]);
    return out;
  }

  /*
   * PLACEHOLDER: today's "average" floor across all players.
   * There's no server collecting scores yet, so this is a made-up number
   * between 30 and 60, picked from the date so every player sees the same one.
   * Replace this with the real average once scores are collected.
   */
  function averageFloor(key) {
    const random = randomFrom(hash(`upbeat-average-${key}`));
    return 30 + Math.floor(random() * 31);
  }

  // "4h 12m" until the next daily ride (midnight, local time).
  function timeUntilNext(now = new Date()) {
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    const minutes = Math.max(1, Math.ceil((midnight - now) / 60000));
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  }

  return { FIRST_DAY, BIG_POOL_DAY, ridePool, dateKey, dayNumber, shiftKey, songOrder, swapOrder, averageFloor, timeUntilNext };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { Daily };
}
