/*
 * collect-covers.js — the second, smaller collecting step.
 *
 * Some chart hits were cover versions ("I Will Always Love You" by Whitney
 * Houston, first recorded by Dolly Parton). The song's Wikipedia article
 * starts with the original, so the hit version's facts sit in a later
 * infobox. And a few songs have no genre on Wikipedia at all.
 *
 * build-chart-songs.js lists both in covers-todo.json. To fill them in:
 * open any web page, open the developer console, paste the line
 *
 *   window.TODO = <the contents of covers-todo.json>;
 *
 * then paste this whole file and press Enter. It downloads upbeat-covers.json;
 * build again with both files:
 *
 *   node tools/build-chart-songs.js upbeat-songs.json upbeat-covers.json
 *
 * If a "cover" turns out to be a mix-up in the chart table (two songs in one
 * row, say), add its page name to "notCovers" in upbeat-covers.json.
 */
(async () => {
  const { covers, noGenre } = window.TODO;
  const API = 'https://en.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*&';
  const HDR = { 'Api-User-Agent': 'UpbeatSongCollector/1.0 (https://playupbeat.io)' };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&/g, 'and').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, '');
  const tkey = (s) => key(String(s || '').replace(/\s+-\s+.*$/, '').replace(/[([{][^)\]}]*[)\]}]/g, ' '));
  const plain = (s) => String(s || '').replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\{\{[^{}]*\}\}/g, '').replace(/'''?/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  const KEEP = /^(name|artists?|album|from album|released|published|recorded|genres?|writers?|songwriters?|writer\(s\)|lyricists?|composers?|producers?|producer\(s\))$/;

  function jsonp(url) {
    return new Promise((resolve, reject) => {
      const cb = `__jp${Math.random().toString(36).slice(2)}`;
      const s = document.createElement('script');
      const timer = setTimeout(() => { cleanup(); reject(new Error('timeout')); }, 30000);
      function cleanup() { clearTimeout(timer); delete window[cb]; s.remove(); }
      window[cb] = (data) => { cleanup(); resolve(data); };
      s.onerror = () => { cleanup(); reject(new Error('script error')); };
      s.src = `${url}&callback=${cb}`;
      document.head.appendChild(s);
    });
  }

  function infoboxes(wt) {
    const out = [];
    let from = 0;
    for (;;) {
      const rel = wt.slice(from).search(/\{\{\s*Infobox (song|single|musical composition)/i);
      if (rel < 0) break;
      const start = from + rel;
      let depth = 0;
      let end = -1;
      for (let i = start; i < wt.length - 1; i++) {
        if (wt[i] === '{' && wt[i + 1] === '{') { depth++; i++; } else if (wt[i] === '}' && wt[i + 1] === '}') {
          depth--; i++;
          if (depth === 0) { end = i + 1; break; }
        }
      }
      if (end < 0) break;
      out.push(wt.slice(start, end));
      from = end;
    }
    return out;
  }

  function fields(box) {
    const parts = [];
    let cur = '';
    let curly = 0;
    let square = 0;
    const body = box.slice(2, -2);
    for (let k = 0; k < body.length; k++) {
      const two = body.slice(k, k + 2);
      if (two === '{{') { curly++; cur += two; k++; continue; }
      if (two === '}}') { curly--; cur += two; k++; continue; }
      if (two === '[[') { square++; cur += two; k++; continue; }
      if (two === ']]') { square--; cur += two; k++; continue; }
      if (!curly && !square && body[k] === '|') { parts.push(cur); cur = ''; continue; }
      cur += body[k];
    }
    parts.push(cur);
    const f = {};
    for (const p of parts.slice(1)) {
      const eq = p.indexOf('=');
      if (eq > 0 && !(p.slice(0, eq).trim().toLowerCase() in f)) f[p.slice(0, eq).trim().toLowerCase()] = p.slice(eq + 1).trim();
    }
    return f;
  }

  const out = { notCovers: [], coverInfoboxes: {}, coverTracks: {}, appleGenres: {} };
  for (const [page, chartArtist] of covers) {
    console.log(`cover: ${page} (${chartArtist})`);
    const artist = chartArtist.split(/\s+(?:&|and)\s+|,/)[0].trim();
    const r = await fetch(`${API}action=parse&prop=wikitext|links&redirects=1&page=${encodeURIComponent(page)}`, { headers: HDR }).then((x) => x.json()).catch(() => null);
    if (!r || !r.parse) continue;
    let text = r.parse.wikitext.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*\/>/gi, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '');
    let box = infoboxes(text).find((b) => { const f = fields(b); return key(plain(f.artist || f.artists)).includes(key(artist)); });
    // Some famous covers have an article of their own: {{Main|… (Whitney Houston recording)}}
    const main = !box && text.match(/\{\{\s*Main\|([^}|]*(?:recording|version|song)\))/i);
    if (main) {
      const m = await fetch(`${API}action=parse&prop=wikitext&section=0&redirects=1&page=${encodeURIComponent(main[1])}`, { headers: HDR }).then((x) => x.json()).catch(() => null);
      if (m && m.parse) { text = m.parse.wikitext.replace(/<ref[^>]*\/>/gi, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, ''); box = infoboxes(text)[0]; }
    }
    if (!box) continue;
    const f = fields(box);
    out.coverInfoboxes[page] = `{{Infobox song\n${Object.entries(f).filter(([k]) => KEEP.test(k)).map(([k, v]) => `| ${k} = ${v}`).join('\n')}\n}}`;
    const title = plain(f.name).replace(/^["“]+|["”]+$/g, '') || page.replace(/\s*\([^)]*\)\s*$/, '');
    try {
      const s = await jsonp(`https://itunes.apple.com/search?term=${encodeURIComponent(`${artist} ${title}`.slice(0, 100))}&entity=song&limit=25&country=US`);
      out.coverTracks[page] = s.results
        .filter((x) => x.wrapperType === 'track' && x.previewUrl && tkey(x.trackName) === tkey(title) && key(x.artistName).includes(key(artist).slice(0, 6)))
        .slice(0, 3)
        .map((x) => [x.trackId, x.trackName, x.artistName, x.collectionName, x.trackExplicitness[0], (x.releaseDate || '').slice(0, 10)]);
    } catch (e) { /* no tracks for this one */ }
    await sleep(3500);
  }
  if (noGenre.length) {
    const g = await jsonp(`https://itunes.apple.com/lookup?id=${noGenre.join(',')}&country=US`);
    for (const x of g.results) out.appleGenres[x.trackId] = x.primaryGenreName;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' }));
  a.download = 'upbeat-covers.json';
  document.body.appendChild(a);
  a.click();
  console.log('done: upbeat-covers.json downloaded');
})();
