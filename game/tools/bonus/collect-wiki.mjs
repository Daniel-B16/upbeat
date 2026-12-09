// Runs on a GitHub Actions runner (it has internet). Collects raw facts for the
// bonus answers: song/album/artist wikitext, Wikidata members, iTunes tracks.
import fs from 'node:fs';
import zlib from 'node:zlib';

const UA = 'UpBeatBonusCollector/1.0 (https://playupbeat.io; github.com/Daniel-B16/upbeat)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, tries = 6) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA } });
      if (res.status === 429 || res.status >= 500) { await sleep(2000 * (i + 1)); continue; }
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return await res.json();
    } catch (e) { if (i === tries - 1) throw e; await sleep(1500 * (i + 1)); }
  }
}
const WP = 'https://en.wikipedia.org/w/api.php';
const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

// Wikitext for many pages (follows redirects). Returns { requestedTitle: { title, text, qid } }
async function wikitexts(titles, label) {
  const out = {};
  const uniq = [...new Set(titles.filter(Boolean))];
  let n = 0;
  for (const group of chunk(uniq, 20)) {
    let cont = {};
    const pages = {};
    const map = {};
    for (;;) {
      const params = new URLSearchParams({
        action: 'query', format: 'json', formatversion: '2', redirects: '1', maxlag: '5',
        prop: 'revisions|pageprops', rvprop: 'content', rvslots: 'main', ppprop: 'wikibase_item', titles: group.join('|'), ...cont,
      });
      const j = await get(`${WP}?${params}`);
      for (const r of [...(j.query?.normalized || []), ...(j.query?.redirects || [])]) map[r.from] = r.to;
      for (const p of j.query?.pages || []) {
        const prev = pages[p.title] || {};
        pages[p.title] = { title: p.title, missing: Boolean(p.missing), qid: p.pageprops?.wikibase_item || prev.qid || null,
          text: p.revisions?.[0]?.slots?.main?.content || prev.text || null };
      }
      if (j.continue) cont = j.continue; else break;
    }
    for (const t of group) {
      let to = t; for (let k = 0; k < 4 && map[to]; k++) to = map[to];
      out[t] = pages[to] || { title: to, missing: true };
    }
    n += group.length;
    if (n % 200 < 20) console.log(label, n, '/', uniq.length);
    await sleep(300);
  }
  return out;
}
async function search(q) {
  const params = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', list: 'search', srsearch: q, srlimit: '5' });
  const j = await get(`${WP}?${params}`);
  return (j.query?.search || []).map((s) => s.title);
}

// Pull a parameter out of the first infobox (rough but fine for album/artist fields).
function infoboxParam(text, name) {
  if (!text) return null;
  const m = text.match(new RegExp(`\\|\\s*${name}\\s*=([^\\n]*(?:\\n(?!\\s*\\|)[^\\n]*)*)`, 'i'));
  return m ? m[1] : null;
}
const links = (s) => [...String(s || '').matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g)].map((m) => ({ target: m[1].trim(), label: (m[2] || m[1]).trim() }));
const squash = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, '');

const songs = JSON.parse(fs.readFileSync('tools/bonus/songs-min.json', 'utf8'));
const save = (name, data) => fs.writeFileSync(`out/${name}.json.gz`, zlib.gzipSync(JSON.stringify(data)));
fs.mkdirSync('out', { recursive: true });

// 1. Song articles
const songPages = await wikitexts(songs.map((s) => s.page), 'songs');
save('songs-wiki', songPages);

// 2. Album and artist articles, from each song's infobox
const albumOf = {}; const artistsOf = {};
for (const s of songs) {
  const page = songPages[s.page];
  const text = page?.text || '';
  const albumField = infoboxParam(text, 'album') || infoboxParam(text, 'from_album') || '';
  const al = links(albumField).map((l) => l.target);
  albumOf[s.id] = al.length ? al[0] : null;
  artistsOf[s.id] = links(infoboxParam(text, 'artist') || '').map((l) => l.target);
}
// albums without a link: search
for (const s of songs) {
  if (albumOf[s.id] || !s.album) continue;
  try {
    const hits = await search(`"${s.album}" ${s.artists[0]} album`);
    albumOf[s.id] = hits.find((h) => squash(h).startsWith(squash(s.album))) || null;
    albumOf[s.id + ':searched'] = hits;
  } catch (e) { console.log('search failed', s.id, e.message); }
  await sleep(200);
}
const albumPages = await wikitexts(Object.entries(albumOf).filter(([k]) => !k.includes(':')).map(([, v]) => v), 'albums');
save('albums-wiki', { albumOf, pages: albumPages });
const artistTitles = [...new Set(Object.values(artistsOf).flat())];
const artistPages = await wikitexts(artistTitles, 'artists');
save('artists-wiki', { artistsOf, pages: artistPages });

// 3. Sampled songs: pages linked where the song article names its samples
const sampleTargets = new Set();
for (const s of songs) {
  const smp = (s.links || []).filter((l) => l.kind === 'sample');
  if (!smp.length) continue;
  const text = songPages[s.page]?.text || '';
  for (const l of links(text)) {
    if (smp.some((x) => squash(x.name) && (squash(l.label) === squash(x.name) || squash(l.target) === squash(x.name)))) sampleTargets.add(l.target);
  }
}
const samplePages = await wikitexts([...sampleTargets], 'samples');
for (const p of Object.values(samplePages)) if (p.text) p.text = p.text.slice(0, 6000);
save('samples-wiki', samplePages);

// 4. Wikidata: artists (members with dates) and the members themselves
async function entities(ids) {
  const out = {};
  for (const group of chunk([...new Set(ids.filter(Boolean))], 50)) {
    const params = new URLSearchParams({ action: 'wbgetentities', format: 'json', ids: group.join('|'), props: 'labels|aliases|claims|sitelinks', languages: 'en', sitefilter: 'enwiki' });
    const j = await get(`https://www.wikidata.org/w/api.php?${params}`);
    for (const [id, e] of Object.entries(j.entities || {})) {
      const keep = {}; for (const p of ['P31', 'P527', 'P463', 'P150', 'P361', 'P1327', 'P175', 'P86', 'P676', 'P407', 'P495', 'P1303']) if (e.claims?.[p]) keep[p] = e.claims[p];
      out[id] = { id, label: e.labels?.en?.value, aliases: (e.aliases?.en || []).map((a) => a.value), enwiki: e.sitelinks?.enwiki?.title, claims: keep };
    }
    await sleep(300);
  }
  return out;
}
const artistQ = Object.values(artistPages).map((p) => p.qid);
const songQ = Object.values(songPages).map((p) => p.qid);
const ents = await entities([...artistQ, ...songQ]);
const memberIds = [];
for (const e of Object.values(ents)) for (const c of e.claims.P527 || []) memberIds.push(c.mainsnak?.datavalue?.value?.id);
for (const e of Object.values(ents)) for (const p of ['P175', 'P86', 'P676']) for (const c of e.claims[p] || []) memberIds.push(c.mainsnak?.datavalue?.value?.id);
Object.assign(ents, await entities(memberIds.filter((id) => !ents[id])));
save('wikidata', ents);

// 5. iTunes: the preview tracks and their albums' track lists
const it = {};
for (const group of chunk(songs.filter((s) => s.itunesId).map((s) => s.itunesId), 150)) {
  const j = await get(`https://itunes.apple.com/lookup?id=${group.join(',')}&entity=song&country=US`);
  for (const r of j.results || []) if (r.trackId) it[r.trackId] = r;
  await sleep(1500);
}
const collections = {};
for (const group of chunk([...new Set(Object.values(it).map((r) => r.collectionId).filter(Boolean))], 8)) {
  try {
    const j = await get(`https://itunes.apple.com/lookup?id=${group.join(',')}&entity=song&country=US&limit=200`);
    for (const r of j.results || []) {
      const c = (collections[r.collectionId] ||= { tracks: [] });
      if (r.wrapperType === 'collection') Object.assign(c, { name: r.collectionName, artist: r.artistName, count: r.trackCount, type: r.collectionType });
      else if (r.wrapperType === 'track') c.tracks.push({ n: r.trackNumber, d: r.discNumber, name: r.trackName, artist: r.artistName });
    }
  } catch (e) { console.log('collection lookup failed', e.message); }
  await sleep(1500);
}
save('itunes', { tracks: it, collections });
console.log('done');
