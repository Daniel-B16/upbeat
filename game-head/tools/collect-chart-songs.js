/*
 * collect-chart-songs.js — gathers the raw facts behind js/songs-charts.js.
 *
 * How to run it: open any web page (playupbeat.io works), open the browser's
 * developer console, paste this whole file in and press Enter. It takes
 * about half an hour, prints its progress, and finally downloads
 * upbeat-songs.json. Then run:
 *
 *   node tools/build-chart-songs.js ~/Downloads/upbeat-songs.json
 *
 * Why a browser? Wikipedia, Wikidata and Apple all allow requests from web
 * pages, and a browser tab works on any network.
 *
 * What it collects:
 *   A. every song on Billboard's year-end Hot 100 (top 48 of each year from
 *      2000 on, top 10 of each year 1980–1999, plus this year's top-ten
 *      hits) and the infobox + opening of each song's Wikipedia article
 *   B. the artist column of each chart, recent page views (popularity), and
 *      the Wikidata ids of all performers
 *   D. from Wikidata: performers' Apple Music artist ids, birth names and
 *      other names; songs' Apple Music track ids
 *   E. from Apple: each performer's 200 most popular songs, keeping only
 *      tracks whose title matches one of our songs
 *
 * Be gentle: requests are spaced out, and Apple allows only about 20 a minute.
 */
(async () => {
  const U = (window.__up = { status: 'starting', log: [] });
  const API = 'https://en.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*&';
  const HDR = { 'Api-User-Agent': 'UpbeatSongCollector/1.0 (https://playupbeat.io)' };
  const THIS_YEAR = new Date().getFullYear();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (text) => { U.status = text; console.log(text); };

  async function getJSON(url, opts) {
    let wait = 1500;
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        const r = await fetch(url, opts);
        if (r.status === 429 || r.status >= 500) throw new Error(`http ${r.status}`);
        return await r.json();
      } catch (e) {
        await sleep(wait);
        wait *= 2;
      }
    }
    return null;
  }

  // Apple's search API only answers as JSONP (a <script> tag with a callback).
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

  const strip = (s) => s.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*\/>/gi, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '');

  function findTemplate(wt, re) {
    const m = wt.search(re);
    if (m < 0) return null;
    let depth = 0;
    for (let i = m; i < wt.length - 1; i++) {
      if (wt[i] === '{' && wt[i + 1] === '{') { depth++; i++; } else if (wt[i] === '}' && wt[i + 1] === '}') {
        depth--; i++;
        if (depth === 0) return [m, i + 1];
      }
    }
    return null;
  }

  function splitTop(s, sepChar) {
    const out = [];
    let cur = '';
    let curly = 0;
    let square = 0;
    for (let k = 0; k < s.length; k++) {
      const two = s.slice(k, k + 2);
      if (two === '{{') { curly++; cur += two; k++; continue; }
      if (two === '}}') { curly--; cur += two; k++; continue; }
      if (two === '[[') { square++; cur += two; k++; continue; }
      if (two === ']]') { square--; cur += two; k++; continue; }
      if (!curly && !square && s[k] === sepChar) { out.push(cur); cur = ''; continue; }
      cur += s[k];
    }
    out.push(cur);
    return out;
  }

  function fields(infobox) {
    const f = {};
    for (const p of splitTop(infobox.slice(2, -2), '|').slice(1)) {
      const eq = p.indexOf('=');
      if (eq < 0) continue;
      const k = p.slice(0, eq).trim().toLowerCase();
      if (!(k in f)) f[k] = p.slice(eq + 1).trim();
    }
    return f;
  }

  const linkTargets = (text) => [...String(text || '').matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)].map((m) => m[1].trim());
  const plain = (s) => String(s || '').replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\{\{\s*(?:nowrap|nobr|small)\s*\|([^{}]*)\}\}/gi, '$1').replace(/\{\{[^{}]*\}\}/g, '').replace(/'''?/g, '')
    .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  const tkey = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\s+-\s+.*$/, '').replace(/[([{][^)\]}]*[)\]}]/g, ' ').replace(/&/g, ' and ').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, '');

  // ---------- A. the charts and each song's article ----------
  const candidates = [];
  const rows = {};
  const songLink = /"\s*\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]\s*"?/;
  for (let y = 1980; y < THIS_YEAR; y++) {
    say(`A: chart ${y}`);
    const j = await getJSON(`${API}action=parse&prop=wikitext&page=${encodeURIComponent(`Billboard Year-End Hot 100 singles of ${y}`)}`, { headers: HDR });
    if (!j || !j.parse) { U.log.push(`chart ${y} missing`); continue; }
    const take = y < 2000 ? 10 : 48;
    for (const row of strip(j.parse.wikitext).split(/\n\|-/)) {
      const rank = row.match(/(?:^|\n)\s*[|!]\s*(?:scope="row"\s*\|\s*)?(\d{1,3})\s*(?:\|\||\n|$)/);
      const song = row.match(songLink);
      if (!rank || !song) continue;
      const page = song[1].trim();
      let rest = row.slice(song.index + song[0].length).replace(/^[^|\n]*?(\|\||\n\s*\|)/, '');
      rows[`${y}|${page}`] = rest.split(/\|\||\n\s*\|/)[0].trim();
      if (Number(rank[1]) <= take) candidates.push({ rank: Number(rank[1]), page, shown: (song[2] || song[1]).trim(), chartYear: y });
    }
    await sleep(150);
  }
  {
    const j = await getJSON(`${API}action=parse&prop=wikitext&page=${encodeURIComponent(`List of Billboard Hot 100 top-ten singles in ${THIS_YEAR}`)}`, { headers: HDR });
    if (j && j.parse) {
      const body = j.parse.wikitext.slice(j.parse.wikitext.indexOf('{|'));
      let n = 0;
      for (const m of body.matchAll(/"\s*\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g)) {
        candidates.push({ rank: ++n, page: m[1].trim(), shown: (m[2] || m[1]).trim(), chartYear: THIS_YEAR });
      }
    }
  }
  const pageNames = [...new Set(candidates.map((c) => c.page))];

  const pages = {};
  {
    const queue = pageNames.slice();
    let done = 0;
    const worker = async (n) => {
      await sleep(n * 300);
      while (queue.length) {
        const page = queue.shift();
        const j = await getJSON(`${API}action=parse&prop=wikitext|properties&section=0&redirects=1&page=${encodeURIComponent(page)}`, { headers: HDR });
        if (!j) pages[page] = { error: 'network' };
        else if (j.error) pages[page] = { error: j.error.code };
        else {
          const wt = strip(j.parse.wikitext);
          const props = j.parse.properties || {};
          const qid = (Array.isArray(props) ? (props.find((p) => p.name === 'wikibase_item') || {}).value : props.wikibase_item) || null;
          const span = findTemplate(wt, /\{\{\s*Infobox (song|single|musical composition)/i);
          pages[page] = span
            ? { title: j.parse.title, qid, infobox: wt.slice(span[0], span[1]), lead: wt.slice(span[1]).replace(/^\s*(\{\{[^{}]*\}\}\s*)*/, '').slice(0, 1500) }
            : { error: 'no infobox', title: j.parse.title, qid };
        }
        say(`A: articles ${++done}/${pageNames.length}`);
        await sleep(100);
      }
    };
    await Promise.all([worker(0), worker(1), worker(2)]);
  }

  // ---------- B. page views and performers ----------
  const views = {};
  const titles = [...new Set(Object.values(pages).filter((p) => p.title).map((p) => p.title))];
  for (let i = 0; i < titles.length; i += 50) {
    say(`B: page views ${i}/${titles.length}`);
    const batch = titles.slice(i, i + 50);
    let cont = '';
    for (let guard = 0; guard < 10; guard++) {
      const j = await getJSON(`${API}action=query&prop=pageviews&pvipdays=60&titles=${encodeURIComponent(batch.join('|'))}${cont}`, { headers: HDR });
      if (!j || !j.query) break;
      for (const p of j.query.pages || []) {
        if (p.pageviews) views[p.title] = (views[p.title] || 0) + Object.values(p.pageviews).reduce((a, n) => a + (n || 0), 0);
      }
      if (!(j.continue && j.continue.pvipcontinue)) break;
      cont = `&pvipcontinue=${encodeURIComponent(j.continue.pvipcontinue)}&continue=${encodeURIComponent(j.continue.continue || '')}`;
    }
    await sleep(150);
  }

  const targets = new Set();
  for (const p of Object.values(pages)) if (p.infobox) { const f = fields(p.infobox); linkTargets(f.artist || f.artists).forEach((t) => targets.add(t)); }
  for (const r of Object.values(rows)) linkTargets(r).forEach((t) => targets.add(t));
  const people = {};
  const targetList = [...targets];
  for (let i = 0; i < targetList.length; i += 50) {
    say(`B: performers ${i}/${targetList.length}`);
    const batch = targetList.slice(i, i + 50);
    const j = await getJSON(`${API}action=query&prop=pageprops&ppprop=wikibase_item&redirects=1&titles=${encodeURIComponent(batch.join('|'))}`, { headers: HDR });
    if (!j || !j.query) continue;
    const map = new Map(batch.map((t) => [t, t]));
    for (const n of j.query.normalized || []) for (const [k, v] of map) if (v === n.from) map.set(k, n.to);
    for (const r of j.query.redirects || []) for (const [k, v] of map) if (v === r.from) map.set(k, r.to);
    const byTitle = new Map((j.query.pages || []).map((p) => [p.title, p]));
    for (const [k, v] of map) {
      const p = byTitle.get(v);
      people[k] = { title: v, qid: p && p.pageprops ? p.pageprops.wikibase_item : null };
    }
    await sleep(150);
  }

  // ---------- D. Wikidata ----------
  const sparql = (query) => getJSON(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`, { headers: { Accept: 'application/sparql-results+json' } });
  const wd = {};
  const qids = [...new Set(Object.values(people).map((p) => p.qid).filter(Boolean))];
  for (let i = 0; i < qids.length; i += 120) {
    say(`D: Wikidata performers ${i}/${qids.length}`);
    const j = await sparql(`SELECT ?item ?apple ?birth ?alias ?label WHERE { VALUES ?item { ${qids.slice(i, i + 120).map((q) => `wd:${q}`).join(' ')} }
      OPTIONAL { ?item wdt:P2850 ?apple } OPTIONAL { ?item wdt:P1477 ?birth }
      OPTIONAL { ?item rdfs:label ?label FILTER(LANG(?label) = "en") }
      OPTIONAL { ?item skos:altLabel ?alias FILTER(LANG(?alias) = "en") } }`);
    if (!j) continue;
    for (const b of j.results.bindings) {
      const id = b.item.value.split('/').pop();
      const e = wd[id] || (wd[id] = { apple: [], birth: [], aliases: [], label: null });
      if (b.apple && !e.apple.includes(b.apple.value)) e.apple.push(b.apple.value);
      if (b.birth && !e.birth.includes(b.birth.value)) e.birth.push(b.birth.value);
      if (b.alias && !e.aliases.includes(b.alias.value)) e.aliases.push(b.alias.value);
      if (b.label) e.label = b.label.value;
    }
    await sleep(500);
  }
  const songWd = {};
  const songQ = [...new Set(Object.values(pages).map((p) => p.qid).filter(Boolean))];
  for (let i = 0; i < songQ.length; i += 150) {
    say(`D: Wikidata songs ${i}/${songQ.length}`);
    const j = await sparql(`SELECT ?item ?track WHERE { VALUES ?item { ${songQ.slice(i, i + 150).map((q) => `wd:${q}`).join(' ')} } ?item wdt:P10110 ?track }`);
    if (!j) continue;
    for (const b of j.results.bindings) (songWd[b.item.value.split('/').pop()] || (songWd[b.item.value.split('/').pop()] = [])).push(b.track.value);
    await sleep(500);
  }

  // ---------- E. Apple tracks ----------
  const shownOf = new Map(candidates.map((c) => [c.page, c.shown]));
  const tracks = {};
  const keysOf = {};
  const index = new Map();
  const keep = (x, how) => ({
    id: x.trackId, name: x.trackName, artist: x.artistName, artistId: x.artistId, album: x.collectionName,
    albumId: x.collectionId, albumArtist: x.collectionArtistName || null, explicit: x.trackExplicitness,
    preview: !!x.previewUrl, date: (x.releaseDate || '').slice(0, 10), ms: x.trackTimeMillis, how,
  });
  const add = (page, x, how) => { if (!tracks[page].some((t) => t.id === x.trackId)) tracks[page].push(keep(x, how)); };
  for (const [page, p] of Object.entries(pages)) {
    if (!p.infobox) continue;
    const f = fields(p.infobox);
    keysOf[page] = [...new Set([plain(f.name).replace(/^["“]+|["”]+$/g, ''), shownOf.get(page), page.replace(/\s*\([^)]*\)\s*$/, '')].map(tkey).filter(Boolean))];
    tracks[page] = [];
    const links = linkTargets(f.artist || f.artists);
    for (const c of candidates) if (c.page === page && rows[`${c.chartYear}|${page}`]) links.push(...linkTargets(rows[`${c.chartYear}|${page}`]));
    for (const t of links) {
      const e = people[t] && people[t].qid && wd[people[t].qid];
      for (const a of (e && e.apple) || []) {
        if (!index.has(a)) index.set(a, new Set());
        index.get(a).add(page);
      }
    }
  }
  const wdTracks = [];
  for (const [page, p] of Object.entries(pages)) for (const t of (p.qid && songWd[p.qid]) || []) if (tracks[page]) wdTracks.push([page, t]);
  for (let i = 0; i < wdTracks.length; i += 150) {
    say(`E: Apple tracks from Wikidata ${i}/${wdTracks.length}`);
    const batch = wdTracks.slice(i, i + 150);
    try {
      const j = await jsonp(`https://itunes.apple.com/lookup?id=${batch.map((b) => b[1]).join(',')}&country=US`);
      const byId = new Map(j.results.map((x) => [String(x.trackId), x]));
      for (const [page, t] of batch) if (byId.has(String(t))) add(page, byId.get(String(t)), 'wikidata');
    } catch (e) { U.log.push(`wikidata tracks ${i}: ${e}`); }
    await sleep(3500);
  }
  const batches = [];
  const artists = [...index.keys()];
  for (let i = 0; i < artists.length; i += 10) batches.push(artists.slice(i, i + 10));
  const total = batches.length;
  let done = 0;
  const worker = async (n) => {
    await sleep(n * 1200);
    while (batches.length) {
      const batch = batches.shift();
      let j = null;
      for (let attempt = 0; attempt < 4 && !j; attempt++) {
        try { j = await jsonp(`https://itunes.apple.com/lookup?id=${batch.join(',')}&entity=song&limit=200&country=US`); } catch (e) { await sleep(15000 * (attempt + 1)); }
      }
      if (j) {
        let cur = null;
        for (const x of j.results) {
          if (x.wrapperType === 'artist') { cur = String(x.artistId); continue; }
          if (x.wrapperType !== 'track' || !cur) continue;
          const k = tkey(x.trackName);
          for (const page of index.get(cur) || []) if (keysOf[page].includes(k)) add(page, x, 'artist');
        }
      } else U.log.push(`apple batch failed: ${batch}`);
      say(`E: Apple ${++done}/${total}`);
      await sleep(3500);
    }
  };
  await Promise.all([worker(0), worker(1), worker(2)]);

  // Some performers have no Apple id on Wikidata: search for those songs by name.
  const missing = Object.keys(tracks).filter((page) => !tracks[page].length);
  for (const [i, page] of missing.entries()) {
    say(`E: searching Apple ${i + 1}/${missing.length}`);
    const f = fields(pages[page].infobox);
    const artist = plain(f.artist || f.artists).split(/\s+(?:featuring|feat\.?|ft\.?|and|&|with|x)\s+|,/i)[0].trim();
    const title = plain(f.name).replace(/^["“]+|["”]+$/g, '') || page.replace(/\s*\([^)]*\)\s*$/, '');
    try {
      const j = await jsonp(`https://itunes.apple.com/search?term=${encodeURIComponent(`${artist} ${title}`.slice(0, 100))}&entity=song&limit=25&country=US`);
      for (const x of j.results) if (x.wrapperType === 'track' && keysOf[page].includes(tkey(x.trackName))) add(page, x, 'search');
    } catch (e) { U.log.push(`search ${page}: ${e}`); }
    await sleep(3500);
  }

  // ---------- save ----------
  // Keep only what the build script needs, so the file stays a few MB.
  const KEEP = /^(name|artists?|album|from album|released|published|recorded|genres?|writers?|songwriters?|writer\(s\)|lyricists?|composers?|producers?|producer\(s\)|type)$/;
  const pageSet = new Set(candidates.map((c) => c.page));
  const slim = {};
  const used = new Set();
  for (const [page, p] of Object.entries(pages)) {
    if (!p.infobox) { slim[page] = p; continue; }
    const f = fields(p.infobox);
    const kept = Object.entries(f).filter(([k]) => KEEP.test(k)).map(([k, v]) => `| ${k} = ${v}`).join('\n');
    slim[page] = { title: p.title, qid: p.qid, infobox: `{{Infobox song\n${kept}\n}}`, lead: p.lead.slice(0, 600) };
    linkTargets(f.artist || f.artists).forEach((t) => used.add(t));
  }
  const slimRows = {};
  for (const [k, v] of Object.entries(rows)) {
    if (pageSet.has(k.slice(k.indexOf('|') + 1))) { slimRows[k] = v; linkTargets(v).forEach((t) => used.add(t)); }
  }
  const slimPeople = {};
  const slimWd = {};
  for (const t of used) {
    if (!people[t]) continue;
    slimPeople[t] = people[t];
    if (people[t].qid && wd[people[t].qid]) slimWd[people[t].qid] = wd[people[t].qid];
  }
  const slimTracks = {};
  for (const [page, list] of Object.entries(tracks)) {
    slimTracks[page] = list.slice(0, 15).map(({ id, name, artist, artistId, album, albumArtist, explicit, preview, date, how }) => ({ id, name, artist, artistId, album, albumArtist, explicit, preview, date, how }));
  }
  const data = { collected: new Date().toISOString(), candidates, rows: slimRows, pages: slim, views, people: slimPeople, wd: slimWd, tracks: slimTracks };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  a.download = 'upbeat-songs.json';
  document.body.appendChild(a);
  a.click();
  say('done: upbeat-songs.json downloaded');
})();
