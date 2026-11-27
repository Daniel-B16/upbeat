/*
 * itunes.js — finds a 30-second preview for each song using Apple's free
 * iTunes Search API (no account or key needed).
 *
 * Docs: https://performance-partners.apple.com/search-api
 *
 * We use a technique called JSONP: instead of fetch(), we add a <script> tag
 * whose URL asks iTunes to wrap the results in a function call. It works even
 * when you open index.html straight from your computer.
 *
 * Apple limits the API to roughly 20 searches a minute, so results are
 * remembered for the rest of your visit.
 */
const ITunes = (() => {
  const cache = new Map();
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

  // Versions we'd rather not play: remixes, live recordings, karaoke, etc.
  const AVOID = ['remix', 'live', 'acoustic', 'karaoke', 'instrumental', 'sped up', 'slowed', 'version', 'cover', 'tribute', 'demo', 'edit'];

  // Give each search result a score; the highest score wins.
  function scoreResult(result, song) {
    const wantTitle = compact(stripParens(song.title));
    const gotTitle = compact(stripParens(result.trackName || ''));
    let score = 0;
    if (gotTitle === wantTitle) score += 10;
    else if (gotTitle.includes(wantTitle)) score += 4;
    else return -1; // wrong song

    const gotArtist = compact(result.artistName || '');
    if (!song.artists.some((a) => gotArtist.includes(compact(a.name)))) return -1; // wrong artist
    score += 6;

    const text = `${result.trackName} ${result.collectionName}`.toLowerCase();
    const songTitle = song.title.toLowerCase();
    for (const word of AVOID) {
      const asWord = new RegExp(`\\b${word}\\b`); // "edit" shouldn't match "Edition"
      if (asWord.test(text) && !asWord.test(songTitle)) score -= 5;
    }
    if (compact(result.collectionName || '').includes(compact(song.album))) score += 3;
    return score;
  }

  // Returns { previewUrl, artwork, link } or null if no preview was found.
  async function findPreview(song) {
    if (cache.has(song.id)) return cache.get(song.id);

    const term = `${song.artists[0].name} ${stripParens(song.title)}`;
    const url = 'https://itunes.apple.com/search'
      + `?term=${encodeURIComponent(term)}&media=music&entity=song&limit=15&country=${CONFIG.store}`;
    const data = await jsonp(url);

    let best = null;
    let bestScore = -1;
    for (const result of data.results || []) {
      if (!result.previewUrl) continue;
      const score = scoreResult(result, song);
      if (score > bestScore) {
        best = result;
        bestScore = score;
      }
    }

    const preview = best && {
      previewUrl: best.previewUrl,
      artwork: (best.artworkUrl100 || '').replace('100x100bb', '300x300bb'),
      link: best.trackViewUrl || '',
    };
    cache.set(song.id, preview);
    return preview;
  }

  return { findPreview };
})();
