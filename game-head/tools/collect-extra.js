/*
 * collect-extra.js — facts beyond the infobox: country, label, connections.
 *
 * Every song in a ride must be able to give 45 floors (see FLOORS in
 * js/config.js), which takes a country for the main artist, an album or a
 * record label, and two connections. This browser script gathers, for each
 * song's Wikipedia article:
 *
 *   - the record label from each infobox (the album equivalent when the
 *     album shares the song's or the artist's name, or is a soundtrack),
 *   - songs it samples or interpolates ("samples [[Song]] by [[Artist]]"),
 *   - films, shows and games it was used in (sentences like "featured in
 *     ''[[Stranger Things]]''"),
 *   - from Wikidata: which of those links are films, TV series or video
 *     games, and where each main artist is from (a band's country of
 *     origin or formation; a person's birthplace and citizenship).
 *
 * build-chart-songs.js decides what counts: it drops live performances on
 * talk shows, covers, parodies and "the video was inspired by…".
 *
 * To run it: open any page on en.wikipedia.org (or playupbeat.io), open
 * the developer console, paste
 *
 *   window.PAGES = <a JSON list of article names, or { id: article name }>;
 *
 * then paste this whole file and press Enter. It takes about a second per
 * song. When it's done, click the yellow button to download
 * upbeat-extra.json, and build with it:
 *
 *   node tools/build-chart-songs.js upbeat-songs.json upbeat-covers.json upbeat-extra.json
 *
 * (A second pass, for songs that were still short of 45, can be given
 * after the first; its facts are added to the first file's.)
 */
(async () => {
  const API = 'https://en.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*&';
  const HDR = { 'Api-User-Agent': 'UpbeatSongCollector/1.0 (https://playupbeat.io)' };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const list = Array.isArray(window.PAGES) ? window.PAGES.map((p) => [p, p]) : Object.entries(window.PAGES);

  async function getJSON(url, opts) {
    let wait = 1500;
    for (let a = 0; a < 6; a++) {
      try {
        const r = await fetch(url, opts);
        if (r.status === 429 || r.status >= 500) throw new Error(`http ${r.status}`);
        return await r.json();
      } catch (e) { await sleep(wait); wait *= 2; }
    }
    return null;
  }
  const sparql = (q) => getJSON(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q)}`,
    { headers: { Accept: 'application/sparql-results+json' } });

  const strip = (wt) => wt.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<ref[^>]*\/>/gi, ' ').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, ' ');
  const plain = (s) => String(s || '').replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\{\{[^{}]*\}\}/g, '').replace(/'{2,}/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  // [[Target|Shown]] -> [Target, Shown]
  const links = (s) => [...String(s || '').matchAll(/\[\[([^\]|#]+)(?:\|([^\]]+))?\]\]/g)].map((m) => [m[1].trim(), (m[2] || m[1]).trim()]);

  // Each infobox with where it starts: [[start, text], …]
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
      out.push([start, wt.slice(start, end)]);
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

  // "samples [[Song]] by [[Artist]]" (but not "is sampled in", which is the other way round)
  const SAMPLE = /\b(?:samples?|sampling|sampled|interpolates?|interpolating|interpolated)\b[^.[]{0,40}?["“]?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]["”]?(?:[^.[]{0,30}?\bby\s+\[\[([^\]|]+)(?:\|([^\]]+))?\]\])?/gi;
  // A sentence (or list item) that might place the song in a film, show or game
  const PLACE = /\b(featured (in|on|during)|used (in|on|for|during|over)|appears? (in|on)|appeared (in|on)|soundtracks?|episodes?|scenes?|trailers?|(opening|end|closing) (credits|titles|sequence)|montage|played (in|during|over|at)|plays (in|during|over)|heard (in|during)|included (in|on)|in popular culture)\b/i;

  function analyse(wt) {
    const text = strip(wt);
    const boxes = infoboxes(text);
    const res = { boxes: [], samples: [], media: [] };
    for (const [, b] of boxes) {
      const f = fields(b);
      res.boxes.push({ artist: links(f.artist || f.artists), label: plain(f.label).slice(0, 160), labelLinks: links(f.label).map((l) => l[1]).slice(0, 4) });
    }
    let body = text;
    for (const [start, b] of [...boxes].reverse()) body = body.slice(0, start) + body.slice(start + b.length);
    body = body.replace(/\{\|[\s\S]*?\|\}/g, ' '); // tables
    for (const s of body.split(/\n|(?<=[.!?])\s+(?=[A-Z"'[])/)) {
      for (const m of s.matchAll(SAMPLE)) {
        if (res.samples.length >= 4) break;
        if (/\b(is|was|were|been|be)\s+$/i.test(s.slice(Math.max(0, m.index - 12), m.index))) continue;
        res.samples.push({ song: [m[1].trim(), (m[2] || m[1]).trim()], artist: m[3] ? [m[3].trim(), (m[4] || m[3]).trim()] : null, text: plain(s).slice(0, 220) });
      }
      if (!PLACE.test(s)) continue;
      for (const m of s.matchAll(/''\[\[([^\]|]+)(?:\|([^\]]+))?\]\]''/g)) {
        if (/album|\bEP\b|mixtape|magazine|newspaper/i.test(s.slice(Math.max(0, m.index - 40), m.index))) continue;
        if (res.media.length < 40 && !res.media.some((o) => o.target === m[1].trim())) {
          res.media.push({ target: m[1].trim(), shown: plain(m[2] || m[1]), text: plain(s).slice(0, 220) });
        }
      }
    }
    return res;
  }

  const X = { pages: {}, targets: {}, works: {}, countries: {} };
  for (let i = 0; i < list.length; i++) {
    const [id, page] = list[i];
    console.log(`${i + 1}/${list.length} ${page}`);
    const j = await getJSON(`${API}action=parse&prop=wikitext&redirects=1&page=${encodeURIComponent(page)}`, { headers: HDR });
    if (!j || !j.parse) { X.pages[id] = { error: 'not found' }; continue; }
    X.pages[id] = { title: j.parse.title, ...analyse(j.parse.wikitext) };
    await sleep(250);
  }

  // 1. Wikipedia link targets -> Wikidata ids
  const targets = new Set();
  for (const p of Object.values(X.pages)) {
    for (const b of p.boxes || []) for (const [t] of b.artist) targets.add(t);
    for (const m of p.media || []) targets.add(m.target);
  }
  const names = [...targets];
  for (let i = 0; i < names.length; i += 50) {
    console.log(`Wikidata ids ${i}/${names.length}`);
    const batch = names.slice(i, i + 50);
    const j = await getJSON(`${API}action=query&prop=pageprops&ppprop=wikibase_item&redirects=1&titles=${encodeURIComponent(batch.join('|'))}`, { headers: HDR });
    if (!j || !j.query) continue;
    const map = new Map(batch.map((t) => [t, t]));
    for (const n of j.query.normalized || []) for (const [k, v] of map) if (v === n.from) map.set(k, n.to);
    for (const r of j.query.redirects || []) for (const [k, v] of map) if (v === r.from) map.set(k, r.to);
    const byTitle = new Map((j.query.pages || []).map((p) => [p.title, p]));
    for (const [k, v] of map) { const p = byTitle.get(v); X.targets[k] = p && p.pageprops ? p.pageprops.wikibase_item : null; }
    await sleep(150);
  }

  // 2. Which of the linked works are films, TV series or video games
  const KINDS = { Q11424: 'film', Q5398426: 'tv', Q15416: 'tv', Q7889: 'game', Q21191270: 'tv', Q1259759: 'tv', Q506240: 'film', Q24862: 'film' };
  const works = [...new Set(Object.values(X.pages).flatMap((p) => (p.media || []).map((m) => X.targets[m.target]).filter(Boolean)))];
  for (let i = 0; i < works.length; i += 40) {
    console.log(`kinds of work ${i}/${works.length}`);
    const j = await sparql(`SELECT ?item ?kind WHERE { VALUES ?item { ${works.slice(i, i + 40).map((q) => `wd:${q}`).join(' ')} }
      VALUES ?kind { ${Object.keys(KINDS).map((q) => `wd:${q}`).join(' ')} } ?item wdt:P31/wdt:P279* ?kind . }`);
    if (j) for (const b of j.results.bindings) X.works[b.item.value.split('/').pop()] = KINDS[b.kind.value.split('/').pop()];
    await sleep(600);
  }

  // 3. Where each main artist is from
  const artists = [...new Set(Object.values(X.pages).flatMap((p) => (p.boxes || []).flatMap((b) => b.artist.map(([t]) => X.targets[t]))).filter(Boolean))];
  for (let i = 0; i < artists.length; i += 60) {
    console.log(`countries ${i}/${artists.length}`);
    const j = await sparql(`SELECT ?item ?human ?origin ?formCountry ?birthCountry ?cit WHERE { VALUES ?item { ${artists.slice(i, i + 60).map((q) => `wd:${q}`).join(' ')} }
      OPTIONAL { ?item wdt:P31 wd:Q5 . BIND(1 AS ?human) }
      OPTIONAL { ?item wdt:P495 ?o . ?o rdfs:label ?origin FILTER(LANG(?origin) = "en") }
      OPTIONAL { ?item wdt:P740 ?f . ?f wdt:P17 ?fc . ?fc rdfs:label ?formCountry FILTER(LANG(?formCountry) = "en") }
      OPTIONAL { ?item wdt:P19 ?b . ?b wdt:P17 ?bc . ?bc rdfs:label ?birthCountry FILTER(LANG(?birthCountry) = "en") }
      OPTIONAL { ?item wdt:P27 ?c . ?c rdfs:label ?cit FILTER(LANG(?cit) = "en") } }`);
    if (!j) continue;
    for (const b of j.results.bindings) {
      const qid = b.item.value.split('/').pop();
      const e = X.countries[qid] || (X.countries[qid] = { human: false, origin: [], formed: [], born: [], citizen: [] });
      if (b.human) e.human = true;
      const add = (arr, v) => { if (v && !arr.includes(v.value)) arr.push(v.value); };
      add(e.origin, b.origin); add(e.formed, b.formCountry); add(e.born, b.birthCountry); add(e.citizen, b.cit);
    }
    await sleep(600);
  }

  // A real click is needed for the download, so offer a button.
  const json = JSON.stringify({ collected: new Date().toISOString(), ...X });
  const button = document.createElement('button');
  button.textContent = 'Save upbeat-extra.json';
  button.style.cssText = 'position:fixed;left:20px;top:20px;z-index:99999;padding:20px;font-size:20px;background:#ff0;color:#000';
  button.onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = 'upbeat-extra.json';
    document.body.appendChild(a);
    a.click();
  };
  document.body.appendChild(button);
  console.log('done: click the yellow button to save upbeat-extra.json');
})();
