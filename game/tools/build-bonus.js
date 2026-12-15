/*
 * build-bonus.js — builds js/songs-bonus.js: the bonus answers for each song,
 * from raw facts collected by tools/collect-wiki.mjs and tools/audio.py (see
 * tools/README.md):
 *
 *   tracks  – other songs from the same original album (its standard track
 *             listing on Wikipedia), each tagged "hit" or "deep": a hit spent
 *             at least 10 weeks on the Billboard Hot 100 and reached its top 40
 *   members – band members on the recording: in the band
 *             at the time, by Wikidata's or Wikipedia's dates
 *   samples – each sample with its artist, so either name counts
 *
 *   node tools/build-bonus.js <data folder> <hot-100-current.csv>
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const W = require('./wikitext.js');
const { CONFIG, FLOORS } = require('../js/config.js');
Object.assign(globalThis, { CONFIG, FLOORS });
const M = require('../js/match.js');
const { SONGS } = require('../js/songs.js');
const { CHART_SONGS } = require('../js/songs-charts.js');

const [dataDir = 'data', hotCsv = 'hot-100-current.csv'] = process.argv.slice(2);
const read = (name) => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dataDir, `${name}.json.gz`))));
const ALL = [...SONGS, ...CHART_SONGS];
M.rememberSongs(ALL);
const key = (t) => M.compact(M.stripParens(String(t || '')));

// ---------- Billboard Hot 100 ----------
// The benchmark for "hit": at least 10 weeks on the chart and a top-40 peak.
function hot100(file) {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const head = lines.shift().split(',');
  const col = (name) => head.indexOf(name);
  const [ti, pi, pk, wk] = [col('title'), col('performer'), col('peak_pos'), col('wks_on_chart')];
  const byTitle = new Map();
  for (const line of lines) {
    if (!line) continue;
    const f = []; let cur = ''; let q = false;
    for (const ch of line) { if (ch === '"') q = !q; else if (ch === ',' && !q) { f.push(cur); cur = ''; } else cur += ch; }
    f.push(cur);
    const k = key(f[ti]);
    const entry = byTitle.get(k) || [];
    let e = entry.find((x) => x.performer === f[pi]);
    if (!e) { e = { performer: f[pi], peak: 999, weeks: 0 }; entry.push(e); byTitle.set(k, entry); }
    e.peak = Math.min(e.peak, Number(f[pk]) || 999);
    e.weeks = Math.max(e.weeks, Number(f[wk]) || 0);
  }
  return byTitle;
}


// ---------- album tracks ----------
const NOT_STANDARD = /deluxe|bonus|reissue|re-issue|anniversary|expanded|japan|target|walmart|itunes|special edition|limited|platinum|remaster|collector|super|exclusive|extended|reloaded|repackage|tour edition|international|european|australian|\buk\b|\bus\b|edition|version|re-?release|disc two|disc 2|remix|\bep\b|collection|live|appendix/i;
const STANDARD = /standard|original|side (one|two|three|four|a|b|c|d)|disc (one|1)\b|track ?listing$|tracklist$|^[^–—-]*[–—-]\s*(cd|lp|vinyl|digital|cassette)\b/i;

// Each track's note in its listing ("featuring…", "Sweet Fantasy Dub Mix"), by title.
const NOTES = new Map();

// The standard edition's track titles from an album article, in order.
function standardTracks(text) {
  text = String(text).replace(/<!--[\s\S]*?-->/g, '');
  const section = W.sectionWithSubs(text, /^track ?list(ing)?s?( and formats)?$/i) || text;
  const lists = W.templates(section, /track[ _]?listing|tracklist/).map((t) => {
    const p = W.params(t.body);
    const titles = Object.keys(p).filter((k) => /^title\d+$/.test(k)).sort((a, b) => Number(a.slice(5)) - Number(b.slice(5)))
      .map((k) => { const t = cleanTitle(p[k]); if (t) NOTES.set(t, W.plain(p[`note${k.slice(5)}`] || '')); return t; }).filter(Boolean);
    return { head: W.plain(p.headline || '').replace(/''/g, ''), titles };
  });
  // The standard edition: lists with no heading, or headed "Standard edition",
  // "Side one", "Disc one"… (several sides or discs all count).
  let picked = lists.filter((x) => !x.head || STANDARD.test(x.head));
  if (!picked.length && lists.length && !NOT_STANDARD.test(lists[0].head)) picked = [lists[0]];
  if (picked.length) return [...new Set(picked.flatMap((x) => x.titles))];
  // Older articles: a numbered list of "Title" – length
  const sec = W.sectionWithSubs(text, /^(track ?list(ing)?s?)$/i);
  if (!sec) return [];
  const out = [];
  for (const line of sec.split('\n')) {
    if (/^=.*=$/.test(line.trim()) && out.length && NOT_STANDARD.test(line) && !STANDARD.test(line)) break;
    const m = line.match(/^#\s*(.*)$/);
    if (!m) continue;
    const q = m[1].match(/"([^"]+)"|“([^”]+)”/);
    if (q) out.push(cleanTitle(q[1] || q[2]));
  }
  return out.filter(Boolean);
}
function cleanTitle(raw) {
  let t = W.plain(raw).replace(/^["“”]+|["“”]+$/g, '').trim();
  t = t.replace(/\s*\((?:feat\.?|featuring|ft\.?|with)\s[^)]*\)\s*$/i, '').replace(/\s*\[(?:feat\.?|featuring)[^\]]*\]\s*$/i, '');
  return t.trim();
}
const VERSION = /\b(remix|mix|version|edit|reprise|acoustic|live|demo|instrumental|a cappella|acapella|stripped|extended|radio|sped up|slowed|interlude|intro|outro|remaster(ed)?|mono|stereo|rework|pt\.?|part)\b/i;

// Is this track the song itself, or a version of it?
function isVersionOf(track, song) {
  const names = [song.title, M.stripParens(song.title), ...(song.titleAliases || [])].map(key);
  const k = key(track);
  if (names.includes(k)) return true;
  // "Daydream Interlude" with the note "Fantasy Sweet Dub Mix" is a remix of "Fantasy".
  const note = M.normalize(NOTES.get(track) || '');
  if (VERSION.test(note) && names.some((n) => n.length >= 3 && M.compact(note).includes(n))) return true;
  const full = M.compact(track);
  return names.some((n) => n && full.startsWith(n) && VERSION.test(track.slice(M.stripParens(song.title).length)));
}

// Is this album a greatest-hits collection, a live or remix album, or a various-artists soundtrack?
function albumKind(text) {
  const box = W.infobox(text);
  const type = W.plain(box.type || '').toLowerCase();
  const artist = W.plain(box.artist || '').toLowerCase();
  if (/compilation|greatest|hits|live|remix|box set/.test(type)) return { ok: false, why: `type: ${type}` };
  if (/various/.test(artist)) return { ok: false, why: 'various artists' };
  return { ok: true, type, artist };
}

// Billboard spells some names its own way: "Ke$ha", "P!nk", "T.I.".
const chartName = (text) => ` ${M.normalize(String(text).replace(/\$/g, 's').replace(/([a-z])!([a-z])/gi, '$1i$2').replace(/\./g, ''))} `;
function trackTier(title, song, hits) {
  const entries = hits.get(key(title)) || [];
  const names = [...song.artists, ...(song.featured || [])].flatMap((a) => [a.name, ...(a.aliases || [])]).map(chartName).filter((n) => n.trim().length >= 2);
  const mine = entries.filter((e) => names.some((n) => chartName(e.performer).includes(n)));
  const best = mine.reduce((b, e) => ({ peak: Math.min(b.peak, e.peak), weeks: Math.max(b.weeks, e.weeks) }), { peak: 999, weeks: 0 });
  return { tier: best.peak <= 40 && best.weeks >= 10 ? 'hit' : 'deep', peak: best.peak === 999 ? null : best.peak, weeks: best.weeks };
}

// ---------- band members ----------
const yearOf = (snak) => { const t = snak?.datavalue?.value?.time; return t ? Number(t.slice(1, 5)) : null; };
const qid = (snak) => snak?.datavalue?.value?.id || null;
const HUMAN = 'Q5';

// Year ranges like (1994–present), (1994–2006, 2010–present), (since 2012)
function rangesIn(text) {
  const out = [];
  for (const m of String(text).matchAll(/((?:19|20)\d\d)\s*(?:–|-|—|to)\s*((?:19|20)\d\d|present|now)/gi)) {
    out.push([Number(m[1]), /present|now/i.test(m[2]) ? 9999 : Number(m[2])]);
  }
  for (const m of String(text).matchAll(/\b(?:since|from)\s+((?:19|20)\d\d)/gi)) out.push([Number(m[1]), 9999]);
  if (!out.length) for (const m of String(text).matchAll(/\(((?:19|20)\d\d)\)/g)) out.push([Number(m[1]), Number(m[1])]);
  return out;
}

// Members listed with their years in a band's Wikipedia article.
function wikipediaMembers(text) {
  const out = [];
  const sec = W.sectionWithSubs(text, /^(band )?members$|^(group )?members$|^line-?ups?$|^personnel$/i);
  if (!sec) return out;
  for (const line of sec.split('\n')) {
    if (!/^\*/.test(line)) continue;
    const l = W.links(line)[0];
    if (!l) continue;
    const rest = line.slice(line.indexOf(']]') + 2);
    // Touring, session and hiatus years aren't membership.
    const member = W.plain(rest).split(';').filter((part) => !/touring|session|hiatus|guest|fill(ed)? in|substitut|live member/i.test(part)).join(';');
    out.push({ title: l.target, name: W.plain(l.label), ranges: rangesIn(member), roles: W.plain(rest).toLowerCase() });
  }
  return out;
}

// Names in an infobox member list: links, or plain names one per line or comma.
function memberList(field) {
  const text = String(field).replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*\/>|<ref[^>]*>[\s\S]*?<\/ref>/gi, '');
  const out = W.links(text).filter((l) => !/^(file|image|category):/i.test(l.target)).map((l) => ({ target: l.target, label: W.plain(l.label) }));
  const rest = text.replace(/\[\[[^\]]*\]\]/g, '\n').replace(/\{\{\s*(?:hlist|flatlist|plainlist|ubl|unbulleted list|nowrap)\s*\|?/gi, '\n').replace(/[{}]/g, '');
  for (const part of rest.split(/\n|<br\s*\/?>|\*|\||,/)) {
    const name = W.plain(part).replace(/\(.*?\)/g, '').trim();
    if (name && name.length > 2 && name.length < 40 && !/=/.test(part) && /[A-Za-z]/.test(name)) out.push({ target: name, label: name });
  }
  return out;
}

// Personnel listed in a song's article: [{ title, name, roles }]
function personnel(text) {
  const out = [];
  const sec = W.sectionWithSubs(text, /^(personnel|credits and personnel|personnel and credits|musicians)$/i);
  if (!sec) return out;
  for (const line of sec.split('\n')) {
    if (!/^\*/.test(line)) continue;
    const body = line.replace(/^\*+\s*/, '');
    const cut = body.search(/\s[–—-]\s|:\s/);
    const who = cut > 0 ? body.slice(0, cut) : body;
    const l = W.links(who)[0];
    const name = W.plain(who);
    const roles = cut > 0 ? W.plain(body.slice(cut)).replace(/^[–—:-]\s*/, '').toLowerCase() : '';
    if (name && name.length < 50 && roles) out.push({ title: l ? l.target : null, name, roles });
  }
  return out;
}

module.exports = { hot100, standardTracks, cleanTitle, isVersionOf, albumKind, trackTier, key, wikipediaMembers, personnel, rangesIn, yearOf, qid, HUMAN };


// ---------- putting it together ----------
function buildTracks(data, hits, report) {
  const out = {};
  for (const song of ALL) {
    const albumTitle = data.albums.albumOf[song.id];
    const why = (reason) => { report.tracks.skipped[reason] = (report.tracks.skipped[reason] || 0) + 1; report.tracks.why[song.id] = reason; };
    if (!song.album) { why('no album (a single)'); continue; }
    const page = albumTitle && data.albums.pages[albumTitle];
    if (!page || !page.text) { why('no album article'); continue; }
    const kind = albumKind(page.text);
    if (!kind.ok) { why(`not an original album (${kind.why})`); continue; }
    // It must be this artist's album: a cover's article can describe the original
    // singer's album, and a film soundtrack can belong to its composer.
    const albumBy = chartName(kind.artist);
    if (!song.artists.flatMap((a) => [a.name, ...(a.aliases || [])]).some((n) => albumBy.includes(chartName(n)))) {
      why('album by another artist (a cover or a soundtrack)'); continue;
    }
    const titles = standardTracks(page.text);
    if (!titles.length) { why('no standard track listing found'); continue; }
    // The article must be the right album: this song is on its track listing.
    const all = W.templates(page.text.replace(/<!--[\s\S]*?-->/g, ''), /track[ _]?listing|tracklist/).flatMap((t) => Object.entries(W.params(t.body)).filter(([k]) => /^title\d+$/.test(k)).map(([, v]) => cleanTitle(v)));
    if (![...titles, ...all].some((t) => isVersionOf(t, song))) { why('song not on the album’s track listing'); continue; }
    // Not the song itself or a version of it; not "Intro", "(Skit)" or "(Dialogue)" tracks.
    const others = titles.filter((t) => !isVersionOf(t, song) && M.compact(t).length >= 1
      && !/\((dialogue|skit)\)/i.test(t) && !/^(intro|outro|interlude|skit|prelude|reprise|untitled|hidden track)\b\s*\d*$/i.test(M.stripParens(t).trim()));
    const tracks = { hit: [], deep: [] };
    for (const t of others) {
      const tier = trackTier(t, song, hits);
      tracks[tier.tier].push(t);
    }
    if (!tracks.hit.length && !tracks.deep.length) { why('no other tracks'); continue; }
    out[song.id] = { album: page.title, tracks };
  }
  return out;
}
module.exports.buildTracks = buildTracks;

// Band members on each song.
function buildMembers(data, report) {
  const out = {};
  const { artistsOf, pages: artistPages } = data.artists;
  const wd = data.wikidata;
  const label = (q) => wd[q]?.label || (wd[q]?.enwiki || '').replace(/\s*\(.*\)$/, '');
  const isHuman = (q) => (wd[q]?.claims?.P31 || []).some((c) => qid(c.mainsnak) === HUMAN);
  const range = (c) => ({ from: yearOf(c.qualifiers?.P580?.[0]), to: yearOf(c.qualifiers?.P582?.[0]) });
  for (const song of ALL) {
    const songPage = data.songs[data.pageOf[song.id]];
    const text = songPage?.text || '';
    const box = W.infobox(text);
    // credit names -> the article they link to ("Andrew Taggart" -> "Drew Taggart")
    const creditLinks = W.links([box.writer, box.writers, box.producer, box.producers, box.songwriter, box.songwriters].join(' '));
    const people = personnel(text);
    const mainNames = song.artists.map((a) => M.compact(a.name));
    const bandTitles = (artistsOf[song.id] || []).filter((t) => {
      const p = artistPages[t];
      const names = [t, p?.title, label(p?.qid)].filter(Boolean).map((x) => M.compact(x.replace(/\s*\(.*\)$/, '')));
      return names.some((n) => mainNames.includes(n));
    });
    const members = [];
    for (const t of bandTitles) {
      const page = artistPages[t];
      const band = wd[page?.qid];
      if (!band) continue;
      const wpMembers = wikipediaMembers(page.text || '');
      const bandBox = W.infobox(page.text || '');
      const current = memberList(bandBox.current_members || bandBox.members || '');
      const past = memberList(bandBox.past_members || '');
      const found = new Map();
      // A group that never changed its line-up (no past members, no dates anywhere): every member is on every song.
      // (A duo is always both of them, even once it's split up and both are "past members".)
      const stable = (!past.length && current.length >= 2 && current.length <= 8) || (!current.length && past.length === 2);
      const lineup = current.length ? current : past;
      for (const c of band.claims.P527 || []) {
        const q = qid(c.mainsnak);
        if (!q || !isHuman(q)) continue;
        const m = found.get(q) || { q, ranges: [] };
        const r = range(c); if (r.from) m.ranges.push([r.from, r.to || 9999]);
        found.set(q, m);
      }
      if (!found.size && stable) for (const l of lineup) found.set(`wp:${l.target}`, { q: `wp:${l.target}`, ranges: [], wpName: W.plain(l.label), wpTitle: l.target });
      for (const [q, m] of found) {
        for (const c of wd[q]?.claims?.P463 || []) {
          if (qid(c.mainsnak) !== band.id) continue;
          const r = range(c); if (r.from) m.ranges.push([r.from, r.to || 9999]);
        }
        const wp = wpMembers.find((x) => x.title === wd[q]?.enwiki || M.compact(x.name) === M.compact(label(q)));
        if (wp) { m.wpRanges = wp.ranges; m.wpRoles = wp.roles; }
        // A Wikidata membership with no end date only counts for current members.
        const isCurrent = current.some((l) => l.target === wd[q]?.enwiki || M.compact(l.label) === M.compact(label(q)));
        // Past members' Wikidata dates often merge several stints into one, so
        // for them only the band article's own member list (with years) counts.
        // The band article's own list (with every stint) beats Wikidata's single range.
        m.ranges = (m.wpRanges || []).length ? m.wpRanges : (isCurrent ? m.ranges : []);
      }
      const starts = [...found.values()].flatMap((m) => m.ranges.map((r) => r[0]));
      const bandStart = starts.length ? Math.min(...starts) : null;
      // On the recording? The song's personnel says so, or the dates do.
      const listed = (m) => people.some((p) => (p.title && p.title === (wd[m.q]?.enwiki || m.wpTitle)) || M.compact(p.name) === M.compact(m.wpName || label(m.q)));
      const personnelBand = [...found.values()].filter(listed).length >= 2;
      for (const m of found.values()) {
        let on;
        if (listed(m)) on = 'personnel';
        else if (personnelBand) on = null; // the song's personnel names the band's players: only them
        else if (!m.ranges.length && stable && lineup.some((l) => l.target === (wd[m.q]?.enwiki || m.wpTitle) || M.compact(l.label) === M.compact(label(m.q)) || (wd[m.q]?.aliases || []).some((a) => M.compact(a) === M.compact(l.label)))) on = 'stable line-up';
        else {
          const y = song.year;
          // In the band before the song came out and still in it after (a member who
          // joined or left that same year might not be on it, unless they founded it).
          const covers = m.ranges.some(([a, b]) => a <= y && b > y && (a < y || a === bandStart));
          const against = m.ranges.length && !covers;
          on = covers && !against ? 'dates' : null;
        }
        if (!on) continue;
        const enwiki = wd[m.q]?.enwiki || m.wpTitle;
        let name = (m.wpName && !wd[m.q] ? m.wpName : label(m.q)).replace(/\s+/g, ' ').trim();
        // The band's namesake ("Daryl Hall" in Hall & Oates, "Jon Bon Jovi") is too close to the artist.
        const bandWords = M.normalize(song.artists.map((a) => a.name).join(' ')).split(' ');
        const words = M.normalize(name).split(' ');
        if (words.length > 1 ? words.slice(1).some((w) => w.length >= 4 && bandWords.includes(w)) : bandWords.includes(words[0])) continue;
        if (!name || name.length < 2) continue;
        const aliases = new Set([...(wd[m.q]?.aliases || [])]);
        for (const l of creditLinks) if (l.target === enwiki) aliases.add(W.plain(l.label));
        for (const p of people) if (p.title && p.title === enwiki) aliases.add(p.name);
        if (enwiki) aliases.add(enwiki.replace(/\s*\(.*\)$/, ''));
        // 'James "J.T." Taylor' is also "James Taylor" and "J.T. Taylor"
        const nick = name.match(/^(.*?)\s*["“]([^"”]+)["”]\s*(.*)$/);
        if (nick) { aliases.add(`${nick[1]} ${nick[3]}`.trim()); if (nick[3]) aliases.add(`${nick[2]} ${nick[3]}`); name = `${nick[2]} ${nick[3]}`.trim(); }
        aliases.delete(name);
        const share = (a) => M.normalize(a).split(' ').some((w) => w.length >= 3 && [name, enwiki || ''].some((n) => M.normalize(n).split(' ').includes(w)));
        const ok = [...aliases].filter((a) => a.includes(' ') && !/[()"“”,]/.test(a) && /^[\p{Script=Latin}\s.'’-]+$/u.test(a) && a.length <= 30 && share(a) && !M.isMatch(a, song.title));
        members.push({ name, role: 'member', aliases: ok.slice(0, 4), how: on });
      }
    }
    if (members.length) out[song.id] = members;
  }
  return out;
}
module.exports.buildMembers = buildMembers;

// Each sample with its artist (from the sampled song's own article), so either name counts.
function buildSamples(data, report) {
  const out = {};
  const squash = (x) => M.compact(M.stripParens(String(x || '')));
  const missing = [];
  for (const song of ALL) {
    const samples = (song.links || []).filter((l) => l.kind === 'sample');
    if (!samples.length) continue;
    const text = data.songs[data.pageOf[song.id]]?.text || '';
    const list = samples.map((l) => {
      if (l.by) return { name: l.name, by: l.by, ...(l.aliases ? { aliases: l.aliases } : {}) };
      const target = W.links(text).find((x) => squash(x.label) === squash(l.name) || squash(x.target) === squash(l.name));
      const page = target && data.samples[target.target];
      const box = W.infobox(page?.text || '');
      const by = W.plain(box.artist || '').replace(/\s+(featuring|feat\.|with|and his|&).*$/i, '').trim();
      // The infobox must describe a song or single (not a film or a person).
      const isSong = /\{\{\s*infobox (song|single)/i.test(page?.text || '');
      if (!by || !isSong || by.length > 40) { missing.push(`${song.id}: ${l.name}`); return { name: l.name, ...(l.aliases ? { aliases: l.aliases } : {}) }; }
      return { name: l.name, by, ...(l.aliases ? { aliases: l.aliases } : {}), found: target.target };
    });
    out[song.id] = list;
  }
  report.samplesWithoutArtist = missing;
  return out;
}
module.exports.buildSamples = buildSamples;

// ---------- genres and countries ----------
const GENRE_WORDS = new Set([...M.GENRE_TERMS, ...ALL.flatMap((s) => s.genres || [])].flatMap((g) => M.normalize(g).split(' ')));
// Genres named in the current infobox (citations and stray words left out).
function infoboxGenres(text) {
  const raw = W.infobox(text || '').genre || '';
  const names = [...W.links(raw).map((l) => W.plain(l.label)), ...W.plain(raw.replace(/<ref[\s\S]*?(\/>|<\/ref>)/g, '').replace(/\[\[[^\]]*\]\]/g, '|').replace(/\{\{[^}]*\}\}/g, '|')).split(/[|,*•·]/)];
  return names.map((g) => g.replace(/\(.*?\)/g, '').trim()).filter((g) => g && g.length < 30 && M.normalize(g).split(' ').every((w) => GENRE_WORDS.has(w)))
    .map((g) => g.charAt(0).toUpperCase() + g.slice(1));
}
// Apple's genre for the preview track, in the game's words.
const APPLE = { 'Pop': 'Pop', 'R&B/Soul': 'R&B', 'Contemporary R&B': 'Contemporary R&B', 'Hip-Hop/Rap': 'Hip hop', 'Hip-Hop': 'Hip hop', 'Rap': 'Hip hop',
  'Rock': 'Rock', 'Hard Rock': 'Hard rock', 'Alternative': 'Alternative', 'Country': 'Country', 'Dance': 'Dance', 'Electronic': 'Electronic',
  'K-Pop': 'K-pop', 'Pop Latino': 'Latin pop', 'Latin': 'Latin', 'Reggae': 'Reggae', 'Afrobeats': 'Afrobeats', 'House': 'House', 'Folk': 'Folk',
  'Indie Pop': 'Indie pop', 'Indie Rock': 'Indie rock', 'Disco': 'Disco', 'Pop/Rock': 'Pop rock', 'Dirty South': 'Southern hip hop' };
const appleGenre = (track) => (track && APPLE[track.primaryGenreName]) || null;

// For each of the song's countries, the main artist from there (by their article's origin or birthplace).
function countryOwners(song, data) {
  const out = {};
  const pages = (data.artists.artistsOf[song.id] || []).map((t) => data.artists.pages[t]).filter((p) => p && p.text);
  for (const country of song.country) {
    const words = M.countryAnswers([country]).filter((w) => w.length > 2 || /\./.test(w));
    for (const a of song.artists) {
      const page = pages.find((p) => [a.name, ...(a.aliases || [])].some((n) => M.compact(p.title.replace(/\s*\(.*\)$/, '')) === M.compact(n)));
      if (!page) continue;
      const box = W.infobox(page.text);
      const place = W.plain([box.origin, box.birth_place, box.location].filter(Boolean).join(' '));
      if (words.some((w) => new RegExp(`(^|[^A-Za-z])${w.replace(/[.]/g, '\\.')}($|[^A-Za-z])`).test(place))) { out[country] = a.name; break; }
    }
  }
  return out;
}

// ---------- main ----------
function main() {
  const read = (name) => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dataDir, `${name}.json.gz`))));
  const here = (name) => path.join(__dirname, name);
  const songsMin = JSON.parse(fs.readFileSync(path.join(dataDir, 'songs-min.json'), 'utf8'));
  const data = {
    songs: read('songs-wiki'), albums: read('albums-wiki'), artists: read('artists-wiki'), wikidata: read('wikidata'),
    samples: read('samples-wiki'), pageOf: Object.fromEntries(songsMin.map((s) => [s.id, s.page])),
  };
  const report = { tracks: { skipped: {}, why: {} } };
  const tracks = buildTracks(data, hot100(hotCsv), report);
  const members = buildMembers(data, report);
  const reviewedMembers = JSON.parse(fs.readFileSync(here('members-reviewed.json'), 'utf8'));
  const samples = JSON.parse(fs.readFileSync(here('samples-reviewed.json'), 'utf8'));
  const fixes = JSON.parse(fs.readFileSync(here('song-fixes.json'), 'utf8'));
  const itunes = read('itunes');
  const out = {};
  for (const song of ALL) {
    const b = {};
    const fix = fixes[song.id] || {};
    // Corrected credits and placements (same person under two names becomes one entry).
    if (fix.credits || fix.merge || fix.drop) {
      let credits = (fix.credits || song.credits || []).map((c) => ({ ...c, roles: [...c.roles], aliases: [...(c.aliases || [])] }));
      credits = credits.filter((c) => !(fix.drop || []).includes(c.name));
      for (const [keep, other] of fix.merge || []) {
        const k = credits.find((c) => c.name === keep); const o = credits.find((c) => c.name === other);
        if (!k || !o) throw new Error(`${song.id}: can't merge ${keep} and ${other}`);
        for (const r of o.roles) if (!k.roles.includes(r)) k.roles.push(r);
        k.aliases = [...new Set([...k.aliases, o.name, ...o.aliases])];
        credits = credits.filter((c) => c !== o);
      }
      b.credits = credits.map((c) => ({ name: c.name, roles: c.roles, ...(c.aliases.length ? { aliases: c.aliases } : {}) }));
    }
    if (fix.links) b.links = fix.links;
    // Other verified genres: the song's current Wikipedia infobox, Apple's genre, and hand checks.
    const extraGenres = [...(fix.genres || []), ...infoboxGenres(data.songs[data.pageOf[song.id]]?.text), appleGenre(itunes.tracks[song.itunesId])]
      .filter(Boolean).filter((g, i, all) => all.findIndex((x) => M.compact(x) === M.compact(g)) === i)
      .filter((g) => !(song.genres || []).some((h) => M.compact(h) === M.compact(g)));
    if (extraGenres.length) b.genres = extraGenres;
    // On a collaboration, which artist each country belongs to.
    if (song.artists.length > 1 && (song.country || []).length) {
      const by = countryOwners(song, data);
      if (Object.keys(by).length) b.countryBy = by;
    }
    if (tracks[song.id]) b.tracks = tracks[song.id].tracks;
    const ms = [...(members[song.id] || [])];
    for (const m of reviewedMembers[song.id] || []) if (!ms.some((x) => M.compact(x.name) === M.compact(m.name))) ms.push(m);
    if (ms.length) b.members = ms.map(({ name, aliases, role }) => ({ name, ...(aliases && aliases.length ? { aliases } : {}), role }));
    if (samples[song.id]) b.samples = samples[song.id];
    if (Object.keys(b).length) out[song.id] = b;
  }
  const lines = Object.entries(out).map(([id, b]) => `  ${JSON.stringify(id)}: ${JSON.stringify(b)},`);
  const js = `/*
 * songs-bonus.js — bonus answers for each song, generated by tools/build-bonus.js.
 * Don't edit by hand (see tools/README.md). For each song id:
 *
 *   tracks  – other songs from the same original album (standard edition, from
 *             its Wikipedia article): "hit" if it spent at least 10 weeks on the
 *             Billboard Hot 100 and reached its top 40, otherwise "deep"
 *   members – band members who performed on the recording
 *   samples – what the recording samples or interpolates, with the sampled
 *             recording's artist (replaces the sample links in the song list)
 *
 * Songs without an entry (or without one of these) simply don't offer that answer.
 */

const SONG_BONUS = {
${lines.join('\n')}
};

// Attach each song's bonus answers (match.js reads song.bonus).
if (typeof SONGS !== 'undefined') for (const s of SONGS) if (SONG_BONUS[s.id]) s.bonus = SONG_BONUS[s.id];

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { SONG_BONUS };
}
`;
  fs.writeFileSync(path.join(__dirname, '..', 'js', 'songs-bonus.js'), js);
  // Coverage
  const count = (f) => ALL.filter((s) => f(out[s.id] || {})).length;
  report.coverage = {
    songs: ALL.length,
    albumTracks: count((b) => b.tracks), albumTracksWithDeepCut: count((b) => b.tracks && b.tracks.deep.length),
    members: count((b) => (b.members || []).length),
    samples: count((b) => (b.samples || []).length), samplesWithArtist: count((b) => (b.samples || []).some((x) => x.by)),
  };
  delete report.tracks.why;
  fs.writeFileSync(path.join(__dirname, 'bonus-report.json'), `${JSON.stringify(report, null, 1)}\n`);
  console.log(report.coverage);
}
if (require.main === module) main();
