/*
 * itunes.js — gets each song's 30-second preview from Apple's free iTunes API
 * (no account or key needed). Docs: https://performance-partners.apple.com/search-api
 *
 * Every song in songs.js stores its iTunes ID, so we use Apple's *lookup*
 * service: one request fetches the previews for a whole ride at once.
 * (We used to *search* by artist and title, but Apple rate-limits searches
 * hard and starts answering "403 Forbidden", which broke the game.)
 * Search is still used as a backup for any song added without an itunesId.
 *
 * We use a technique called JSONP: instead of fetch(), we add a <script> tag
 * whose URL asks iTunes to wrap the results in a function call. It works even
 * when you open index.html straight from your computer.
 */
const ITunes = (() => {
  const cache = new Map(); // song id -> preview (or null if Apple has none)
  let counter = 0;

  function jsonp(url, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      const callbackName = `__upbeatItunes${Date.now()}_${counter++}`;
      const script = document.createElement('script');
      const timer = setTimeout(() => finish(new Error('iTunes took too long to answer')), timeoutMs);

      function finish(error, data) {
        clearTimeout(timer);
        window[callbackName] = () => {}; // ignore late replies
        script.remove();
        if (error) reject(error);
        else resolve(data);
      }

      window[callbackName] = (data) => finish(null, data);
      script.onerror = () => finish(new Error('Could not reach iTunes'));
      script.src = `${url}&callback=${callbackName}`;
      document.head.appendChild(script);
    });
  }

  // The "Listen on Apple Music" link. Previews come from the US store (CONFIG.store), so
  // Apple hands back a US link (music.apple.com/us/album/…?i=<track>). On geo.music.apple.com
  // the same path opens in the player's own country's store instead (Apple redirects it
  // to their storefront), and the song id stays on the end, so it's still that exact track.
  // Anything that isn't an Apple Music or iTunes link is left alone.
  function ownStoreLink(url) {
    try {
      const u = new URL(url);
      if (u.protocol !== 'https:' || !/^(music|itunes|geo\.music|geo\.itunes)\.apple\.com$/.test(u.hostname)) return url;
      u.hostname = 'geo.music.apple.com';
      return u.toString();
    } catch (e) {
      return url;
    }
  }

  function toPreview(result) {
    if (!result || !result.previewUrl) return null;
    return {
      previewUrl: result.previewUrl,
      // the cover: 600×600 for the recap (300×300 if that won't load: see coverFor() in game.js)
      artwork: (result.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
      artworkSmall: (result.artworkUrl100 || '').replace('100x100bb', '300x300bb'),
      link: ownStoreLink(result.trackViewUrl || ''),
    };
  }

  // One request for many songs: lookup?id=1,2,3
  async function lookupMany(songs) {
    const wanted = songs.filter((s) => s.itunesId && !cache.has(s.id));
    if (!wanted.length) return;
    const ids = wanted.map((s) => s.itunesId).join(',');
    const data = await jsonp(`https://itunes.apple.com/lookup?id=${ids}&entity=song&country=${CONFIG.store}`);
    const byTrack = new Map((data.results || []).map((r) => [r.trackId, r]));
    for (const song of wanted) cache.set(song.id, toPreview(byTrack.get(song.itunesId)));
  }

  // ---------- backup: search by artist + title (rate-limited by Apple) ----------
  const AVOID = ['remix', 'live', 'acoustic', 'karaoke', 'instrumental', 'sped up', 'slowed', 'version', 'cover', 'tribute', 'demo', 'edit'];

  function scoreResult(result, song) {
    const wantTitle = compact(stripParens(song.title));
    const gotTitle = compact(stripParens(result.trackName || ''));
    let score = 0;
    if (gotTitle === wantTitle) score += 10;
    else if (gotTitle.includes(wantTitle)) score += 4;
    else return -1;
    const gotArtist = compact(result.artistName || '');
    if (!song.artists.some((a) => gotArtist.includes(compact(a.name)))) return -1;
    score += 6;
    const text = `${result.trackName} ${result.collectionName}`.toLowerCase();
    for (const word of AVOID) {
      const asWord = new RegExp(`\\b${word}\\b`);
      if (asWord.test(text) && !asWord.test(song.title.toLowerCase())) score -= 5;
    }
    if (compact(result.collectionName || '').includes(compact(song.album))) score += 3;
    return score;
  }

  async function searchOne(song) {
    const term = `${song.artists[0].name} ${stripParens(song.title)}`;
    const data = await jsonp('https://itunes.apple.com/search'
      + `?term=${encodeURIComponent(term)}&media=music&entity=song&limit=15&country=${CONFIG.store}`);
    let best = null;
    let bestScore = -1;
    for (const result of data.results || []) {
      if (!result.previewUrl) continue;
      const score = scoreResult(result, song);
      if (score > bestScore) { best = result; bestScore = score; }
    }
    cache.set(song.id, toPreview(best));
  }

  // ---------- what the game calls ----------
  // Fetch previews for a list of songs ahead of time (one request for all of them).
  async function prefetch(songs) {
    await lookupMany(songs);
  }

  // Returns { previewUrl, artwork, artworkSmall, link } or null if no preview was found.
  async function findPreview(song) {
    if (!cache.has(song.id)) {
      if (song.itunesId) await lookupMany([song]);
      else await searchOne(song);
    }
    return cache.get(song.id) || null;
  }

  return { prefetch, findPreview, ownStoreLink };
})();
