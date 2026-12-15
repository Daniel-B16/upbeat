/*
 * challenge.js — "Challenge a friend": an Unlimited ride's songs and floors,
 * packed into a short link (?c=…) that a friend opens to ride the same songs.
 *
 *   Challenge.encode(ids, floors) – the code for a link: the ride's song ids
 *                                   (in order) and the floors each one earned
 *   Challenge.decode(code, songs, maxFloors) – back to { songs, floors, total },
 *                                   or null if the code is broken or impossible
 *   Challenge.link(code, here)    – the link itself, on the site you're playing on
 *   Challenge.fromAddress(search, songs, maxFloors) – the challenge in a page
 *                                   address's ?c=, or null
 *   Challenge.shareLine(total), lobbyLine(total), verdict(mine, theirs) – the words
 *
 * The code is base64url (letters, digits, - and _) of a few bytes:
 *   1        version (1)
 *   1        how many songs (n, 1–10; a ride is 5)
 *   4 × n    each song: a 32-bit hash of its id (FNV-1a), so a link keeps
 *            working when songs are added or the list is reordered
 *   n        the floors each song earned (0–255; checked against the song's own maximum)
 *   2        the total (it must be the floors added up)
 *   1        a check byte (a hash of everything before it), so a typo or a cut-off link is caught
 * Five songs make 30 bytes: a 40-letter code. Anything that doesn't decode
 * cleanly (wrong length or version, a song this game doesn't have, the same
 * song twice, more floors than a song can give, a total that doesn't add up,
 * a wrong check byte) is ignored: the lobby opens as usual, with no error.
 * (A tests/challenge.test.js check makes sure no two songs share a hash.)
 */
const Challenge = (() => {
  const VERSION = 1;
  const MAX_SONGS = 10;

  // FNV-1a, 32 bits: a song id or a run of bytes to a number
  function fnv(values) {
    let h = 2166136261;
    for (const v of values) {
      h ^= v;
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  const songKey = (id) => fnv([...String(id)].map((ch) => ch.charCodeAt(0)));

  function toBase64Url(bytes) {
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromBase64Url(text) {
    const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    return Array.from(bin, (ch) => ch.charCodeAt(0));
  }

  function encode(ids, floors) {
    const n = ids.length;
    if (n < 1 || n > MAX_SONGS || floors.length !== n) throw new Error('A challenge needs 1–10 songs, each with its floors');
    const bytes = [VERSION, n];
    for (const id of ids) {
      const k = songKey(id);
      bytes.push((k >>> 24) & 255, (k >>> 16) & 255, (k >>> 8) & 255, k & 255);
    }
    let total = 0;
    for (const f of floors) {
      const v = Math.max(0, Math.min(255, Math.round(f)));
      bytes.push(v);
      total += v;
    }
    bytes.push((total >>> 8) & 255, total & 255);
    bytes.push(fnv(bytes) & 255);
    return toBase64Url(bytes);
  }

  // songs: every song the game knows (SONGS); maxFloors(song): what one can give at most (match.js)
  let keyed = null;   // { list, map }: the songs by hash, made once per song list
  function songsByKey(songs) {
    if (!keyed || keyed.list !== songs || keyed.size !== songs.length) {
      const map = new Map();
      for (const song of songs) map.set(songKey(song.id), song);
      keyed = { list: songs, size: songs.length, map };
    }
    return keyed.map;
  }
  function decode(code, songs, maxFloors) {
    try {
      const clean = /^[A-Za-z0-9_-]+/.exec(String(code || '').trim());   // (a chat app may add a full stop or a bracket after it)
      if (!clean || clean[0].length > 64) return null;
      const bytes = fromBase64Url(clean[0]);
      if (bytes.length < 2 || bytes[0] !== VERSION) return null;
      const n = bytes[1];
      if (n < 1 || n > MAX_SONGS || bytes.length !== 2 + 5 * n + 3) return null;
      if (fnv(bytes.slice(0, -1)) % 256 !== bytes[bytes.length - 1]) return null;
      const map = songsByKey(songs);
      const list = [];
      for (let i = 0; i < n; i++) {
        const at = 2 + 4 * i;
        const key = ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
        const song = map.get(key);
        if (!song || list.includes(song)) return null;
        list.push(song);
      }
      const floors = bytes.slice(2 + 4 * n, 2 + 5 * n);
      for (let i = 0; i < n; i++) {
        if (floors[i] > maxFloors(list[i])) return null;
      }
      const total = (bytes[2 + 5 * n] << 8) | bytes[3 + 5 * n];
      if (total !== floors.reduce((a, b) => a + b, 0)) return null;
      return { songs: list, floors, total, code: clean[0] };
    } catch (e) {
      return null;   // (not base64 at all, and the like)
    }
  }

  // The link: this page's address (the site you're playing on), with only ?c=
  function link(code, here) {
    const url = new URL(here);
    url.search = '';
    url.hash = '';
    url.searchParams.set('c', code);
    return url.toString();
  }

  function fromAddress(search, songs, maxFloors) {
    let code = null;
    try { code = new URLSearchParams(search || '').get('c'); } catch (e) { return null; }
    return code ? decode(code, songs, maxFloors) : null;
  }

  const floorWord = (n) => `${n} floor${n === 1 ? '' : 's'}`;
  const where = (total) => (total > 0 ? `floor ${total}` : 'the ground floor');
  const shareLine = (total) => `Can you beat ${where(total)} on Upbeat?`;
  const lobbyLine = (total) => (total > 0
    ? `A friend reached floor ${total}. Can you beat it?`
    : 'A friend stayed on the ground floor. Can you beat it?');
  // After the ride: { text, tone }
  function verdict(mine, theirs) {
    const diff = mine - theirs;
    if (diff > 0) return { text: `You beat your friend by ${floorWord(diff)}!`, tone: 'good' };
    if (diff < 0) return { text: `${floorWord(-diff)} short of your friend`, tone: 'bad' };
    return { text: 'A tie with your friend!', tone: 'good' };
  }

  return { VERSION, MAX_SONGS, songKey, encode, decode, link, fromAddress, shareLine, lobbyLine, verdict };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = { Challenge };
