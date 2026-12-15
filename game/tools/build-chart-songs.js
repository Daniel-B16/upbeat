#!/usr/bin/env node
/*
 * build-chart-songs.js — turns collected chart data into js/songs-charts.js.
 *
 *   node tools/build-chart-songs.js upbeat-songs.json [upbeat-covers.json]
 *
 * The input file comes from tools/collect-chart-songs.js, which runs in a
 * browser (Wikipedia and Apple can't be reached from a plain Node script
 * on every network, but a browser tab always can). It holds, for every song
 * on Billboard's year-end Hot 100 charts:
 *   - the song's Wikipedia infobox (title, artist, album, release date,
 *     genres, writers, producers) and the start of its article,
 *   - how often the article was read lately (a popularity signal),
 *   - Wikidata facts about the performers (Apple Music ids, birth names),
 *   - the Apple Music tracks whose title matches.
 *
 * This script reads all that, picks the 1,000 best-known songs, and writes
 * them out in the same format as js/songs.js.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const TARGET = 1000;          // how many chart songs to keep
const OLDEST = 1980;          // nothing released before this
const MAX_CREDITS = 5;        // writers & producers per song
const MAX_GENRES = 6;
const MAX_ALIASES = 4;

// Songs we leave out on purpose.
const SKIP_ARTISTS = ['R. Kelly'];
const EXPLICIT_TITLE = /\b(fuck\w*|f\*+k|shit\w*|bitch\w*|nigg\w*|pussy|dick|cock)\b/i;

// ---------------------------------------------------------------- helpers ---

// Text squashed for comparing names: "Beyoncé" -> "beyonce", "R&B" -> "randb"
function key(text) {
  return String(text || '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/&/g, 'and').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, '');
}

// Title key used to match Apple tracks: drops "(feat. …)", "[Remix]", "- Remastered"
function titleKey(text) {
  return key(String(text || '').replace(/\s+-\s+.*$/, '').replace(/[([{][^)\]}]*[)\]}]/g, ' '));
}

function slug(text) {
  return String(text).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'song';
}

// Index just past the "}}" that closes the "{{" at `start`.
function closeBraces(s, start) {
  let depth = 0;
  for (let i = start; i < s.length - 1; i++) {
    if (s[i] === '{' && s[i + 1] === '{') { depth++; i++; } else if (s[i] === '}' && s[i + 1] === '}') {
      depth--; i++;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

// Split on `sep` (a regex for one character) but never inside [[links]] or {{templates}}.
function splitTop(s, sep) {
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
    if (curly <= 0 && square <= 0 && sep.test(s[k])) { out.push(cur); cur = ''; continue; }
    cur += s[k];
  }
  out.push(cur);
  return out;
}

// The fields of an infobox: "| artist = [[Drake]]" -> { artist: '[[Drake]]' }
function infoboxFields(infobox) {
  const parts = splitTop(infobox.slice(2, -2), /\|/);
  const fields = {};
  for (const part of parts.slice(1)) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const name = part.slice(0, eq).trim().toLowerCase();
    if (!(name in fields)) fields[name] = part.slice(eq + 1).trim();
  }
  return fields;
}

const LIST_TEMPLATES = /^(hlist|flatlist|flat list|plainlist|plain list|ubl|unbulleted list|ublist|bulleted list|blist|collapsible list|hidden|startflatlist|endflatlist|flatlist start|flatlist end|plainlist start|plainlist end|nowrap begin|nowrap end)$/;
const INLINE_TEMPLATES = /^(small|smaller|nowrap|nobr|big|nobold|noitalic|sc|smallcaps|nowrap|abbr|resize)$/;

// Replace templates with plain wikitext: lists become one item per line,
// {{small|x}} becomes x, {{Start date|2014|11|10}} becomes 2014-11-10,
// and everything else (citations, notes, audio samples…) disappears.
function unwrap(s) {
  let out = '';
  let i = 0;
  while (i < s.length) {
    if (s.startsWith('{{', i)) {
      const end = closeBraces(s, i);
      if (end < 0) { out += s.slice(i); break; }
      out += replaceTemplate(unwrap(s.slice(i + 2, end - 2)));
      i = end;
    } else {
      out += s[i];
      i++;
    }
  }
  return out;
}

function replaceTemplate(inner) {
  const parts = splitTop(inner, /\|/);
  const name = parts[0].trim().toLowerCase();
  const positional = parts.slice(1)
    .filter((p) => !/^\s*[a-z0-9_ -]+\s*=/i.test(p))
    .map((p) => p.trim()).filter(Boolean);
  if (LIST_TEMPLATES.test(name)) return `\n${positional.join('\n')}\n`;
  if (INLINE_TEMPLATES.test(name)) return positional.join(' ');
  if (name === 'lang') return positional[1] || '';
  if (/^lang-/.test(name)) return positional[0] || '';
  if (/^(start date|start date and age|release date|film date|dts)$/.test(name)) return positional.slice(0, 3).join('-');
  return '';
}

// Wikitext -> plain text: [[a|b]] -> b, [[a]] -> a, no bold/italics/HTML.
function plain(s) {
  return unwrap(String(s || ''))
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/'''?/g, '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ').trim();
}

// Remove "(…)" notes that sit outside links: "Psy (exec.)" -> "Psy"
function dropNotes(s) {
  let out = '';
  let square = 0;
  let paren = 0;
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2);
    if (two === '[[') { square++; if (!paren) out += two; i++; continue; }
    if (two === ']]') { square--; if (!paren) out += two; i++; continue; }
    if (!square && s[i] === '(') { paren++; continue; }
    if (!square && s[i] === ')' && paren) { paren--; continue; }
    if (!paren) out += s[i];
  }
  return out;
}

// One list item per entry: handles bullets, <br>, list templates and commas.
function items(text) {
  if (!text) return [];
  const t = unwrap(String(text).replace(/<!--[\s\S]*?(-->|$)/g, '')).replace(/<br\s*\/?>/gi, '\n');
  const out = [];
  for (const line of t.split('\n')) {
    const clean = line.replace(/^\s*[*#:;]+\s*/, '').trim();
    if (!clean) continue;
    for (const piece of splitTop(clean, /[,;·•]/)) {
      const p = piece.trim();
      if (p) out.push(p);
    }
  }
  return out;
}

// "[[Shellback (record producer)|Karl Johan Schuster]]" ->
//   { name: 'Shellback', alias: 'Karl Johan Schuster', linked: true }
function person(item) {
  const raw = String(item || '');
  const note = (raw.match(/\(([^)]*)\)/) || [])[1] || '';
  // Executive producers aren't real credits, and remix credits belong to another version.
  if (/\bexec|remix/i.test(note)) return null;
  const s = dropNotes(raw).trim();
  const link = s.match(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/);
  let name;
  let alias = null;
  if (link) {
    name = link[1].replace(/&nbsp;/g, ' ').replace(/\s*\([^)]*\)\s*$/, '').trim();
    const shown = plain(link[2] || '');
    if (shown && key(shown) !== key(name)) alias = shown;
  } else {
    name = plain(s);
  }
  name = name.replace(/^["“”]+|["“”]+$/g, '').trim();
  if (!name || name.length > 50 || /^(various|various artists|n\/a|unknown|none|uncredited|tba)$/i.test(name)) return null;
  if (/[[\]{}=|]/.test(name)) return null;
  return { name, alias, linked: !!link, target: link ? link[1].trim() : null };
}

// "[[Mark Ronson]] featuring [[Bruno Mars]]" -> { main: [Mark Ronson], featured: [Bruno Mars] }
function parseArtists(text) {
  let s = unwrap(String(text || '').replace(/<!--[\s\S]*?(-->|$)/g, '')).replace(/<br\s*\/?>/gi, ', ').replace(/\n\s*[*#]*\s*/g, ', ');
  const links = [];
  s = s.replace(/\[\[[^\]]*\]\]/g, (m) => { links.push(m); return `\u0001${links.length - 1}\u0002`; });
  s = s.replace(/\(\s*(?:featuring|feat\.?|ft\.?|with)\s+([^)]*)\)/gi, ' featuring $1 ');
  s = s.replace(/\([^()]*\)/g, ' ').replace(/"/g, ' ');
  const [mainPart, ...featParts] = s.split(/\s+(?:featuring|feat\.?|ft\.?|with special guests?)\s+/i);
  const pieces = (part) => part
    .split(/\s*,\s*|\s+(?:and|&|x|×|vs\.?|with|presents|\+|\/)\s+/i)
    .map((p) => p.replace(/\u0001(\d+)\u0002/g, (_, n) => links[n]).trim())
    .filter(Boolean);
  const unique = (list) => list.filter((p, i) => list.findIndex((q) => key(q.name) === key(p.name)) === i);
  return {
    main: unique(pieces(mainPart || '').map(person).filter(Boolean)),
    featured: unique(featParts.flatMap(pieces).map(person).filter(Boolean)),
  };
}

function firstYear(text) {
  const m = plain(text).match(/\b(19[5-9]\d|20[0-2]\d)\b/);
  return m ? Number(m[1]) : null;
}

// The album named in the article's first sentences:
// "…from her fourth studio album, ''[[Lover (album)|Lover]]'' (2019)."
function leadAlbum(lead) {
  const text = unwrap(String(lead || ''));
  const m = text.match(/\b(?:album|EP|extended play|mixtape|soundtrack)\b[^.\n]{0,80}?''\s*(?:\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|([^'[\]]{1,60}))\s*''/i);
  if (!m) return '';
  return plain(m[2] || m[1] || m[3] || '').replace(/\s*\((?:album|EP|mixtape|soundtrack)[^)]*\)$/i, '').trim();
}

// Album titles that are only a symbol, and how people say them.
// Artists whose names can't be typed: how people say them, and who they are
// (so their own writing credits aren't counted as extra connections).
const SYMBOL_ARTISTS = { '¥$': ['Ye and Ty Dolla Sign', 'YS', 'Kanye West', 'Ye', 'Ty Dolla Sign', 'Tyrone Griffin Jr.'] };
const SYMBOL_ALBUMS = { '+': ['Plus'], '×': ['Multiply', 'x'], '÷': ['Divide'], '=': ['Equals'], '-': ['Subtract'], '?': ['Question Mark'] };

function cleanAlbum(text) {
  const name = plain(text).replace(/^["“]+|["”]+$/g, '').replace(/\s*\((?:album|EP|mixtape|soundtrack)\)$/i, '').trim();
  if (SYMBOL_ALBUMS[name]) return name;
  if (!name || !key(name) || /^(non-album|none|n\/a|single|standalone)/i.test(name) || name.length > 80) return '';
  return name;
}

// The album field can name several albums ("[[Happy Nation]] and [[The Sign]]"):
// the first one is the answer shown, the others count too.
function parseAlbums(text) {
  let first = items(text)[0] || '';
  if (first.split('[[').length > first.split(']]').length) first += ']]'; // a link cut short
  const links = [...first.matchAll(/\[\[[^\]]+\]\]/g)].map((m) => cleanAlbum(m[0])).filter(Boolean);
  if (links.length > 1) return { album: links[0], aliases: links.slice(1) };
  return { album: cleanAlbum(links[0] || first), aliases: [] };
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function cleanGenres(text) {
  const out = [];
  for (const item of items(text)) {
    let g = plain(dropNotes(item)).replace(/\s*music$/i, '').replace(/^["']+|["']+$/g, '').trim();
    if (!g || g.length > 30 || /[[\]{}=]/.test(g)) continue;
    g = capitalize(g);
    if (!out.some((x) => key(x) === key(g))) out.push(g);
  }
  return out.slice(0, MAX_GENRES);
}

// ------------------------------------------------------------- the songs ---

function field(fields, ...names) {
  for (const n of names) if (fields[n]) return fields[n];
  return '';
}

function albumFacts(f, info) {
  const found = parseAlbums(field(f, 'album', 'from album'));
  if (!found.album) found.album = cleanAlbum(leadAlbum(info.lead));
  const aliases = [...(SYMBOL_ALBUMS[found.album] || []), ...found.aliases];
  // "Furious 7: Original Motion Picture Soundtrack" can be called "Furious 7"
  const short = found.album.split(/:\s|\s[–—-]\s/)[0].trim();
  if (short !== found.album && key(short).length >= 3) aliases.push(short);
  return { album: found.album, albumAliases: aliases };
}

function parseSong(page, info, raw) {
  const f = infoboxFields(info.infobox);
  const meta = raw.pageMeta[page];
  const title = plain(field(f, 'name')).replace(/^["“]+|["”]+$/g, '').trim() || meta.shown;
  const artists = parseArtists(field(f, 'artist', 'artists'));

  // Chart credits sometimes add a featured artist the original didn't have
  // (the hit version was a remix: "Old Town Road" with Billy Ray Cyrus).
  const chartFeatured = [];
  let otherVersion = null;
  for (const [year] of meta.charts) {
    const row = raw.rows[`${year}|${page}`];
    if (!row) continue;
    const chart = parseArtists(row);
    // The chart hit was someone else's version of this song (a cover)?
    const infoboxPeople = [...artists.main, ...artists.featured];
    // Every performer the chart row links to, even inside brackets:
    // "Dionne and Friends ([[Dionne Warwick]], [[Elton John]] …)"
    const rowPeople = [...chart.main, ...[...row.matchAll(/\[\[[^\]]+\]\]/g)].map((m) => person(m[0])).filter(Boolean)];
    if (chart.main.length && !rowPeople.some((p) => infoboxPeople.some((q) => samePerson(p, q, raw) || sameWords(p, q)))) {
      otherVersion = chart.main.map((p) => p.alias || p.name).join(' & ');
      continue;
    }
    for (const p of [...chart.main, ...chart.featured]) {
      const known = [...artists.main, ...artists.featured, ...chartFeatured].some((q) => samePerson(p, q, raw));
      if (!known) chartFeatured.push(p);
    }
  }

  const isMain = (p) => artists.main.some((q) => samePerson(p, q, raw));
  return {
    page,
    otherVersion,
    title,
    titleKeys: [title, meta.shown, page.replace(/\s*\([^)]*\)\s*$/, '')].map(titleKey).filter(Boolean),
    main: artists.main,
    featured: [...artists.featured, ...chartFeatured].filter((p) => !isMain(p)),
    chartFeatured,
    ...albumFacts(f, info),
    year: firstYear(field(f, 'released', 'published')) || firstYear(field(f, 'recorded')),
    genres: cleanGenres(field(f, 'genre', 'genres')),
    writers: ['writer', 'writers', 'songwriter', 'songwriters', 'writer(s)', 'composer', 'composers', 'lyricist', 'lyricists']
      .flatMap((name) => items(f[name] || '')),
    producers: items(field(f, 'producer', 'producers', 'producer(s)')),
  };
}

// "The Black Eyed Peas" vs "Black Eyed Peas", "Beyoncé Knowles" vs "Beyoncé":
// the same performer if they link to the same Wikidata item or share a name.
function nameKey(text) {
  return key(String(text || '').replace(/&nbsp;/g, ' ').replace(/^\s*the\s+/i, ''));
}
function qidOf(p, raw) {
  const person = (p.target && raw.people[p.target]) || raw.people[p.name] || raw.people[raw.linkNames[key(p.name)]];
  return person ? person.qid : null;
}
// "Daryl Hall" is part of "Hall & Oates"
function sameWords(a, b) {
  const wb = new Set([b.name, b.alias].filter(Boolean).flatMap(words));
  const wa = [a.name, a.alias].filter(Boolean).map(words);
  return wa.some((w) => w.length > 1 && wb.has(w[w.length - 1]) && w[w.length - 1].length > 3);
}

function samePerson(a, b, raw) {
  const qa = qidOf(a, raw);
  const qb = qidOf(b, raw);
  if (qa && qb && qa === qb) return true;
  return [a.name, a.alias].some((x) => x && [b.name, b.alias].some((y) => y && nameKey(x) === nameKey(y)));
}

// Everyone who performs on the song, with every name they go by.
function performerNames(song, raw) {
  const names = [];
  for (const p of [...song.main, ...song.featured]) {
    names.push(p.name);
    if (p.alias) names.push(p.alias);
    const wd = wikidataFor(p.name, raw);
    if (wd) names.push(...wd.birth, ...wd.aliases, ...(wd.label ? [wd.label] : []));
  }
  return names.filter(Boolean);
}

function wikidataFor(name, raw) {
  const person = raw.people[name] || raw.people[raw.linkNames[key(name)]];
  return person && person.qid ? raw.wd[person.qid] || null : null;
}

// Words of a name, squashed: "Beyoncé Giselle Knowles" -> ['beyonce', 'giselle', 'knowles']
function words(name) {
  return String(name).split(/\s+/).map(key).filter(Boolean);
}

// Is this credited name one of the performers? Catches stage names, real
// names and shortened real names ("Abel Tesfaye" vs "Abel Makkonen Tesfaye").
// A band member on the band's song ("Redfoo" on an LMFAO song) is still a
// fair credit, so only the performer's own names count.
function isPerformer(name, performerList) {
  const k = key(name);
  const w = words(name);
  return performerList.some((full) => {
    if (key(full) === k || nameKey(full) === nameKey(name)) return true;
    // A surname on its own ("Bieber" on a Justin Bieber song)
    if (w.length === 1 && words(full).length >= 2 && words(full).slice(-1)[0] === w[0]) return true;
    // A band's leader credited by full name ("Carlos Santana" on a Santana song)
    if (w.length >= 2 && words(full).length === 1 && w[w.length - 1] === key(full)) return true;
    const fw = words(full);
    return w.length >= 2 && fw.length > w.length && fw[0] === w[0] && fw[fw.length - 1] === w[w.length - 1];
  });
}

function buildCredits(song, raw) {
  const performers = performerNames(song, raw);
  const credits = [];
  const add = (item, role) => {
    const p = person(item);
    if (!p) return;
    const keys = [key(p.name), p.alias && key(p.alias)].filter(Boolean);
    if (isPerformer(p.name, performers) || (p.alias && isPerformer(p.alias, performers))) return;
    // The same person listed twice: "Adam Yaron" as writer, "Yaron" as producer
    const surname = (a, b) => words(a).length === 1 && words(b).length > 1 && words(b).slice(-1)[0] === key(a);
    const same = credits.find((c) => keys.includes(key(c.name)) || (c.alias && keys.includes(key(c.alias)))
      || surname(p.name, c.name) || surname(c.name, p.name));
    if (same) {
      if (!same.roles.includes(role)) same.roles.push(role);
      if (p.linked && !same.linked) Object.assign(same, { name: p.name, alias: p.alias || same.alias, linked: true });
      return;
    }
    credits.push({ ...p, roles: [role] });
  };
  song.writers.forEach((w) => add(w, 'writer'));
  song.producers.forEach((w) => add(w, 'producer'));
  // Long hip-hop credit lists are full of sample writers nobody could guess.
  // When there are enough well-known (linked) names, keep only those.
  const linked = credits.filter((c) => c.linked);
  const list = linked.length >= 2 ? linked : credits;
  return list.slice(0, MAX_CREDITS).map((c) => {
    const out = { name: c.name, roles: c.roles };
    if (c.alias) out.aliases = [c.alias];
    return out;
  });
}

// Performers are shown the way the song credits them ("Puff Daddy"), and the
// name of their Wikipedia article ("Sean Combs") counts too.
function artistEntry(p, raw) {
  const shown = p.alias && p.alias.length <= 40 ? p.alias : p.name;
  const aliases = [];
  const addAlias = (a) => {
    if (!a || a.length < 2 || a.length > 40 || /[()[\]]/.test(a)) return;
    if (key(a) === key(shown) || aliases.some((x) => key(x) === key(a))) return;
    aliases.push(a);
  };
  addAlias(p.name);
  (SYMBOL_ARTISTS[shown] || []).forEach(addAlias);
  const wd = wikidataFor(p.name, raw);
  if (wd) {
    wd.birth.forEach(addAlias);
    // Wikidata also lists nicknames ("Queen B", "Meathead"): keep only other
    // spellings of the same name, i.e. ones sharing a word with a known name.
    const known = new Set([shown, p.name, ...wd.birth].flatMap(words));
    wd.aliases
      .filter((a) => /^[\p{L}\p{N} .'&!$*-]+$/u.test(a) && words(a).some((w) => known.has(w)))
      .forEach(addAlias);
  }
  const out = { name: shown };
  if (aliases.length) out.aliases = aliases.slice(0, MAX_ALIASES);
  return out;
}

// --------------------------------------------------------- Apple tracks ---

const COMPILATION = /\b(hits|best of|greatest|collection|now that|essential|anthology|playlist|ultimate|gold|very best|love songs|platinum|number ones|#1s|duets|karaoke|workout|party|throwback|summer|christmas hits|in concert|live at|live from|unplugged)\b/i;
const NOT_ORIGINAL = /\b(remix|remixed|mix|live|acoustic|instrumental|karaoke|sped up|slowed|demo|a ?cappella|re-?recorded|cover|tribute|orchestral|piano version|extended|version|edit|rework|reprise|mashup|medley)\b/i;

function chooseTrack(song, cands, appleMain) {
  const wantedFeat = song.chartFeatured.map((p) => key(p.name));
  let best = null;
  for (const c of cands) {
    if (!c.preview) continue;
    if (!song.titleKeys.includes(titleKey(c.name)) && c.how !== 'wikidata') continue;
    const byArtist = song.main.some((p) => [p.name, p.alias].filter(Boolean)
      .some((n) => key(c.artist).includes(key(n)) || key(n).includes(key(c.artist))));
    // Tracks found by a text search could be a cover by someone else.
    if (c.how === 'search' && !byArtist) continue;
    let score = 0;
    const extra = c.name.replace(/\((?:feat|with)\.?[^)]*\)|\[(?:feat|with)\.?[^\]]*\]/gi, '');
    const hasFeat = wantedFeat.length && wantedFeat.some((k) => key(c.name + ' ' + c.artist).includes(k));
    if (NOT_ORIGINAL.test(extra) && !/taylor.?s version/i.test(extra)) score -= 3;
    if (/taylor.?s version/i.test(extra)) score -= 1.5;
    if (hasFeat) score += 4;
    if (song.album && titleKey(c.album) === titleKey(song.album)) score += 3;
    else if (COMPILATION.test(c.album) || /various/i.test(c.albumArtist || '')) score -= 2;
    if (appleMain.includes(String(c.artistId))) score += 2;
    else if (byArtist) score += 1;
    if (c.explicit === 'explicit') score -= 1.5;
    if (c.how === 'wikidata') score += 0.5;
    const year = Number((c.date || '').slice(0, 4));
    if (year && song.year) score -= Math.min(2, Math.max(0, year - song.year) * 0.1);
    if (!best || score > best.score) best = { ...c, score };
  }
  return best;
}

// --------------------------------------------------------- clashes ---

// Use the game's own matching rules to find answers that would fill two
// slots with one guess, and drop the extra names that cause it.
Object.assign(globalThis, require(path.join(ROOT, 'js/config.js')));
const M = require(path.join(ROOT, 'js/match.js'));

function declash(song) {
  // Would `answer` (belonging to the slot that `isOwn` picks out) also fill another slot?
  const clashes = (answer, isOwn) => M.buildSlots(song)
    .filter((slot) => slot.answers && !isOwn(slot))
    .some((slot) => M.slotMatches(answer, slot));
  const holds = (name) => (slot) => slot.answers.some((a) => key(a) === key(name));
  song.genres = song.genres.filter((g) => !clashes(g, (slot) => slot.cat === 'genre'));
  for (const list of [song.artists, song.featured, song.credits]) {
    for (const p of list) {
      if (!p.aliases) continue;
      p.aliases = p.aliases.filter((a) => !clashes(a, holds(p.name)));
      if (!p.aliases.length) delete p.aliases;
    }
  }
  if (song.albumAliases) song.albumAliases = song.albumAliases.filter((a) => !clashes(a, (slot) => slot.cat === 'album'));
}

// ------------------------------------------------------------------ main ---

function indexMore(raw, dir) {
  if (!raw.more || raw.more.byTitle) return;
  raw.more.byTitle = {};
  // The collector keyed pages by song id; data/pages.json says which article each id is.
  const idsFile = path.join(dir || '.', 'pages.json');
  const ids = fs.existsSync(idsFile) ? JSON.parse(fs.readFileSync(idsFile, 'utf8')) : {};
  // (Keys are song ids in the first pass and article names in later ones.)
  for (const [id, entry] of Object.entries(raw.more.pages)) {
    for (const name of [entry.title, ids[id] || id]) if (name) raw.more.byTitle[name] = entry;
  }
}

function load(file) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  raw.pageMeta = {};
  for (const c of raw.candidates) {
    const m = raw.pageMeta[c.page] || (raw.pageMeta[c.page] = { shown: c.shown, charts: [] });
    m.charts.push([c.chartYear, c.rank]);
  }
  for (const m of Object.values(raw.pageMeta)) m.charts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  raw.linkNames = {};
  for (const t of Object.keys(raw.people)) raw.linkNames[key(t.replace(/\s*\([^)]*\)\s*$/, ''))] = t;
  return raw;
}

function existingSongs() {
  const { SONGS } = require(path.join(ROOT, 'js/songs.js'));
  return SONGS;
}

// ------------------------------------------------- country, label, links ---

// Wikidata's names for some countries, shortened to what people say.
const COUNTRY_NAMES = {
  'Kingdom of the Netherlands': 'Netherlands', 'Kingdom of Denmark': 'Denmark', "People's Republic of China": 'China',
  'Republic of Ireland': 'Ireland', 'United Kingdom of Great Britain and Ireland': 'United Kingdom', 'Kingdom of Great Britain': 'United Kingdom',
  'England': 'United Kingdom', 'Scotland': 'United Kingdom', 'Wales': 'United Kingdom', 'Northern Ireland': 'United Kingdom',
  'United States of America': 'United States', 'Republic of Korea': 'South Korea', 'Korea': 'South Korea',
};
const countryName = (c) => COUNTRY_NAMES[c] || c;
// A placement: the recording was used in a film, show or game. Not a live
// performance on a talk show, a cover by the cast, or a video that pays homage.
const PLACED = /\b(featured (in|on|during)|used (in|on|for|during|over)|appears? (in|on)|appeared (in|on)|soundtracks?|episodes?|scenes?|trailers?|(opening|end|closing) (credits|titles|sequence)|montage|played (in|during|over|at)|plays (in|during|over)|heard (in|during)|included (in|on))\b/i;
const REVERSE_SAMPLE = /\b(samples?|sampled|sampling|interpolates?|interpolated|interpolating) (this|the) (song|track|single|record)\b|\bsampled (by|in|on)\b/i;
// Shows where songs are performed or covered, not placed.
const STAGE_SHOWS = /making the video|youtube rewind|total request live|top of the pops|saturday night live|ellen|tonight show|late show|late night|kimmel|good morning america|^today$|idol|the voice|x factor|got talent|dancing with the stars|lip sync battle|^glee$|unplugged|grammy|awards|super bowl|night football|^wogan$|^106 & park$|^the view$|soul train|american bandstand|^sunrise$|^duets$|graham norton|jonathan ross|jools holland|letterman|conan|leno|oprah|corden|colbert|fallon|daily show|strictly come|eurovision|kelly clarkson show|wendy williams/i;
const NOT_PLACED = /\b(perform\w*|sang|sung|sings|live|appearance|debut\w*|parod\w*|spoof\w*|based on|inspired|homage|tribute|referenc\w*|cover\w*|mash-?up|music video|lip[- ]sync\w*|talk show|chat show|interview\w*|reminiscent|recall\w*|evok\w*|resembl\w*|compar\w*|allud\w*|nod to|imagery|aesthetic|reviewer|critic\w*)\b/i;

// Facts from upbeat-extra.json: where the main artist is from, the record
// label, and connections beyond the credits (samples, film/TV placements,
// the original performer of a cover).
function moreFacts(titles, s, raw, original) {
  const more = raw.more;
  const out = {};
  if (!more) return out;
  const entry = titles.map((t) => more.byTitle[t]).find(Boolean);
  if (!entry || entry.error) return out;
  const qid = (p) => (p.target && (more.targets[p.target] || (raw.people[p.target] || {}).qid)) || qidOf(p, raw);

  // Country: where a band formed, where a solo act was born (citizenship counts too).
  const countries = [];
  for (const p of s.main) {
    const c = more.countries[qid(p)];
    if (!c) continue;
    // A solo act born abroad (Zach Bryan, born on a base in Japan) is from
    // the country they're a citizen of; their birthplace still counts.
    const home = c.born.filter((b) => c.citizen.map(countryName).includes(countryName(b)));
    const first = c.human ? [...home, ...c.citizen, ...c.origin] : [...c.origin, ...c.formed];
    for (const name of [...first, ...c.citizen, ...c.formed, ...c.born].map(countryName)) {
      if (!countries.includes(name)) countries.push(name);
    }
  }
  if (countries.length) out.country = countries.slice(0, 4);

  // The record label, from the infobox of this version of the song.
  const box = entry.boxes.find((b) => b.artist.some(([t]) => s.main.some((p) => p.target === t))) || entry.boxes[0];
  if (box) {
    let labels = box.labelLinks.map((l) => plain(l)).filter(Boolean);
    if (!labels.length && box.label) labels = box.label.split(/\s*[*•,·]\s*|\s{2,}/).map((l) => l.trim()).filter((l) => l && l.length < 40);
    labels = labels.filter((l, i) => labels.findIndex((m) => key(m) === key(l)) === i && !/^(various|independent)$/i.test(l));
    if (labels.length) out.label = labels.slice(0, 3);
  }

  // Connections: samples, then film/TV/game placements, then the original artist.
  const links = [];
  const known = new Set([s.title, s.album, ...s.main.map((p) => p.name)].map(key));
  for (const sm of entry.samples) {
    // "Drake samples this song on his…" is the other way round.
    if (REVERSE_SAMPLE.test(sm.text) || /\b(would have|could have|wished|instead of|rather than|(did ?n[o']t|does ?n[o']t|not) (sample|interpolate))\b/i.test(sm.text)) continue;
    const name = plain(sm.song[1]);
    if (!key(name) || known.has(key(name)) || links.some((l) => key(l.name) === key(name))) continue;
    const link = { kind: 'sample', name };
    // (Not "by the American [[industrial rock]] band…": that's a genre, not who.)
    if (sm.artist && !/\b(rock|pop|hip hop|rap|soul|funk|jazz|r&b|disco|country|electronic|house|metal|punk|reggae|music|band|group|singer|musician|rapper)\b/i.test(sm.artist[1])) link.by = plain(sm.artist[1]);
    links.push(link);
  }
  let media = 0;
  for (const m of entry.media) {
    // Only placements: the song was used in it, not a parody or a video "based on" it.
    if (!PLACED.test(m.text) || NOT_PLACED.test(m.text) || STAGE_SHOWS.test(m.target) || STAGE_SHOWS.test(m.shown || '')) continue;
    const kind = more.works[more.targets[m.target]];
    const name = m.shown || m.target.replace(/\s*\([^)]*\)\s*$/, '');
    if (!kind || !key(name) || known.has(key(name)) || links.some((l) => key(l.name) === key(name)) || media >= 3) continue;
    links.push({ kind, name });
    media++;
  }
  if (original) links.push({ kind: 'original', name: original.alias || original.name });
  if (links.length) out.links = links.slice(0, 5);
  return out;
}

// Apple's genre names, in the words the game uses (null: not a genre to guess)
const APPLE_GENRES = {
  'Hip-Hop/Rap': 'Hip hop', 'Hip-Hop': 'Hip hop', Rap: 'Hip hop', 'R&B/Soul': 'R&B', Pop: 'Pop', Rock: 'Rock',
  'Hard Rock': 'Hard rock', Alternative: 'Alternative', Dance: 'Dance', Country: 'Country', 'Pop/Rock': 'Pop rock',
  'Indie Rock': 'Indie rock', Electronic: 'Electronic', Latin: 'Latin', 'K-Pop': 'K-pop', Reggae: 'Reggae',
};

function build(raw) {
  const extra = { notCovers: [], coverInfoboxes: {}, coverTracks: {}, appleGenres: {}, ...(raw.extra || {}) };
  const existing = existingSongs();
  const existingKeys = new Set(existing.map((s) => `${titleKey(s.title)}|${key(s.artists[0].name)}`));
  const usedIds = new Set(existing.map((s) => s.id));
  const usedTracks = new Set(existing.map((s) => String(s.itunesId)));
  const report = { skipped: {}, kept: [] };
  const skip = (why, page) => { (report.skipped[why] = report.skipped[why] || []).push(page); };

  const songs = [];
  for (const [page, info] of Object.entries(raw.pages)) {
    if (!info.infobox) { skip('no infobox', page); continue; }
    let s = parseSong(page, info, raw);
    let original = null; // for a cover: who recorded it first
    if (s.otherVersion && !extra.notCovers.includes(page)) {
      original = s.main[0];
      // The chart hit was someone else's version (a cover). Its facts live in
      // a later infobox of the article, collected by collect-covers.js.
      const cover = extra.coverInfoboxes[page];
      if (!cover) { skip('cover version', `${page}|${s.otherVersion}`); continue; }
      s = parseSong(page, { ...info, infobox: cover, lead: '' }, raw);
      if (s.otherVersion) { skip('cover version', `${page}|${s.otherVersion}`); continue; }
    }
    if (!s.main.length) { skip('no artist', page); continue; }
    if (!s.year) { skip('no year', page); continue; }
    if (!key(s.title)) { skip('untypeable title', page); continue; }
    if (s.year < OLDEST) { skip('before 1980', page); continue; }
    if (EXPLICIT_TITLE.test(s.title)) { skip('explicit title', page); continue; }
    if (s.main.some((p) => SKIP_ARTISTS.includes(p.name))) { skip('skipped artist', page); continue; }
    if (existingKeys.has(`${titleKey(s.title)}|${key(s.main[0].name)}`)) {
      skip('already in songs.js', page);
      // The same facts for the hand-made songs, to copy into songs.js by hand.
      (report.handMade = report.handMade || {})[s.title] = moreFacts([page, info.title], s, raw, original);
      continue;
    }

    const appleMain = [];
    for (const p of s.main) { const wd = wikidataFor(p.name, raw); if (wd) appleMain.push(...wd.apple); }
    const coverTracks = (extra.coverTracks[page] || []).map(([id, name, artist, album, explicit, date]) => ({
      id, name, artist, album, explicit: explicit === 'e' ? 'explicit' : 'notExplicit', preview: true, date, how: 'search',
    }));
    const track = chooseTrack(s, [...(raw.tracks[page] || []), ...coverTracks], appleMain);
    if (!track) { skip('no Apple preview', page); continue; }
    if (usedTracks.has(String(track.id))) { skip('duplicate track', page); continue; }

    const meta = raw.pageMeta[page];
    const yearEnd = meta.charts.filter(([y]) => y <= 2025);
    const bestChart = yearEnd.slice().sort((a, b) => a[1] - b[1])[0];
    const firstChartYear = meta.charts[0][0];
    const views = raw.views[info.title] || 0;

    const song = {
      title: s.title,
      artists: s.main.map((p) => artistEntry(p, raw)),
      featured: s.featured.map((p) => artistEntry(p, raw)),
      album: s.album,
      albumAliases: s.albumAliases.filter((a) => key(a) !== key(s.album)),
      year: s.year,
      genres: s.genres,
      credits: buildCredits(s, raw),
      itunesId: track.id,
      billboard: bestChart ? { year: bestChart[0], rank: bestChart[1] } : { year: firstChartYear },
      _views: views,
      _page: page,
      _track: track,
      _old: s.year < 2000,
    };
    if (firstChartYear === s.year + 1) song.altYears = [firstChartYear];
    Object.assign(song, moreFacts([page, info.title], s, raw, original));
    // No genres on Wikipedia? Fall back on Apple's genre for the track.
    if (!song.genres.length && APPLE_GENRES[extra.appleGenres[track.id]]) song.genres = [APPLE_GENRES[extra.appleGenres[track.id]]];
    usedTracks.add(String(track.id));
    songs.push(song);
  }

  // Popularity: recent Wikipedia readers, with a nudge for the biggest chart hits.
  const score = (s) => Math.log10(s._views + 10) + (s.billboard.rank ? (s.billboard.rank <= 10 ? 0.25 : 0) + (s.billboard.rank === 1 ? 0.25 : 0) : 0.1);
  songs.forEach((s) => { s._score = score(s); });
  const modern = songs.filter((s) => !s._old).sort((a, b) => b._score - a._score);
  const old = songs.filter((s) => s._old).sort((a, b) => b._score - a._score);
  // Songs from before 2000 only make it if they're about as famous as the
  // top 12% of the modern hits.
  const bar = modern.length ? modern[Math.floor(modern.length * 0.12)]._score : Infinity;
  const famousOld = old.filter((s) => s._score >= bar);
  // Every song in a ride must be able to give all 45 floors (see FLOORS in
  // config.js), so songs missing a fact only make it if there aren't
  // enough complete ones.
  const perfect = M.maxFloors.bind(null);
  songs.forEach((s) => { declash(s); s._max = perfect(s); });
  const full = (s) => s._max === M.PERFECT_FLOORS;
  const ranked = [...famousOld, ...modern].sort((a, b) => (full(b) - full(a)) || (b._score - a._score));
  const picked = ranked.slice(0, TARGET);
  report.short = picked.filter((s) => !full(s)).map((s) => s._page);
  report.bar = bar;
  report.oldTotal = old.length;
  report.oldKept = picked.filter((s) => s._old).length;
  report.notPickedPages = songs.filter((s) => !picked.includes(s)).map((s) => s._page);
  report.notPicked = songs.filter((s) => !picked.includes(s)).map((s) => `${s.title} — ${s.artists[0].name} (${s.year}, ${s._views})`);


  // Stable ids
  for (const s of picked.sort((a, b) => a.billboard.year - b.billboard.year || (a.billboard.rank || 999) - (b.billboard.rank || 999))) {
    let id = slug(s.title);
    if (usedIds.has(id)) id = `${id}-${slug(s.artists[0].name)}`;
    let n = 2;
    while (usedIds.has(id)) id = `${slug(s.title)}-${n++}`;
    usedIds.add(id);
    s.id = id;
  }
  report.kept = picked;
  return report;
}

// ---------------------------------------------------------------- output ---

function q(text) {
  return `'${String(text).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}
function people(list) {
  return `[${list.map((p) => `{ name: ${q(p.name)}${p.aliases ? `, aliases: [${p.aliases.map(q).join(', ')}]` : ''} }`).join(', ')}]`;
}
function creditList(list) {
  return `[${list.map((c) => `{ name: ${q(c.name)}, roles: [${c.roles.map(q).join(', ')}]${c.aliases ? `, aliases: [${c.aliases.map(q).join(', ')}]` : ''} }`).join(', ')}]`;
}
function songLine(s) {
  const parts = [
    `id: ${q(s.id)}`,
    `itunesId: ${s.itunesId}`,
    `title: ${q(s.title)}`,
    `artists: ${people(s.artists)}`,
  ];
  if (s.featured.length) parts.push(`featured: ${people(s.featured)}`);
  if (s.album) parts.push(`album: ${q(s.album)}`);
  if (s.album && s.albumAliases.length) parts.push(`albumAliases: [${s.albumAliases.map(q).join(', ')}]`);
  parts.push(`year: ${s.year}`);
  if (s.altYears) parts.push(`altYears: [${s.altYears.join(', ')}]`);
  parts.push(`genres: [${s.genres.map(q).join(', ')}]`);
  parts.push(`credits: ${creditList(s.credits)}`);
  if (s.country) parts.push(`country: [${s.country.map(q).join(', ')}]`);
  if (s.label) parts.push(`label: [${s.label.map(q).join(', ')}]`);
  if (s.links) parts.push(`links: [${s.links.map((l) => `{ kind: ${q(l.kind)}, name: ${q(l.name)}${l.by ? `, by: ${q(l.by)}` : ''} }`).join(', ')}]`);
  parts.push(`billboard: { year: ${s.billboard.year}${s.billboard.rank ? `, rank: ${s.billboard.rank}` : ''} }`);
  return `  { ${parts.join(', ')} },`;
}

function write(report, raw) {
  const list = report.kept.slice().sort((a, b) => a.billboard.year - b.billboard.year || (a.billboard.rank || 999) - (b.billboard.rank || 999) || a.id.localeCompare(b.id));
  const header = `/*
 * songs-charts.js — ${list.length} chart hits, generated by tools/build-chart-songs.js.
 * Don't edit by hand: fix the facts on Wikipedia or in the build script and
 * regenerate (see tools/README.md). Same format as songs.js, plus:
 *
 *   billboard – where the song placed on Billboard's year-end Hot 100
 *               ({ year, rank }); songs from ${new Date(raw.collected).getFullYear()} have only a year,
 *               because they were picked from that year's top-ten hits before
 *               the year-end chart came out.
 *
 * Facts come from each song's Wikipedia article (CC BY-SA), collected
 * ${String(raw.collected).slice(0, 10)}. Songs are listed by chart year and rank.
 */
`;
  const body = `const CHART_SONGS = [\n${list.map(songLine).join('\n')}\n];\n`;
  const footer = `
// Add the chart hits to the main song list (songs.js loads first).
if (typeof SONGS !== 'undefined') SONGS.push(...CHART_SONGS);

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CHART_SONGS };
}
`;
  fs.writeFileSync(path.join(ROOT, 'js/songs-charts.js'), header + '\n' + body + footer);
  return list.length;
}

if (require.main === module) {
  const file = process.argv[2];
  if (!file) {
    console.log('usage: node tools/build-chart-songs.js upbeat-songs.json');
    process.exit(1);
  }
  const raw = load(file);
  // Optional: upbeat-covers.json (collect-covers.js) and upbeat-extra.json (collect-extra.js)
  for (const extraFile of process.argv.slice(3).filter((a) => !a.startsWith('--'))) {
    const data = JSON.parse(fs.readFileSync(extraFile, 'utf8'));
    if (data.countries) {
      // upbeat-extra.json; a later one (a second pass) adds to and overrides the first
      raw.moreDir = raw.moreDir || path.dirname(extraFile);
      raw.more = raw.more
        ? {
          pages: { ...raw.more.pages, ...data.pages },
          targets: { ...raw.more.targets, ...data.targets },
          works: { ...raw.more.works, ...data.works },
          countries: { ...raw.more.countries, ...data.countries },
        }
        : data;
    } else raw.extra = data;
  }
  indexMore(raw, raw.moreDir);
  const report = build(raw);
  const count = write(report, raw);
  console.log(`wrote ${count} songs to js/songs-charts.js`);
  for (const [why, pages] of Object.entries(report.skipped)) console.log(`  skipped (${why}): ${pages.length}`);
  console.log(`  pre-2000 songs: ${report.oldKept} of ${report.oldTotal} kept`);
  const covers = (report.skipped['cover version'] || []).map((c) => c.split('|'));
  const noGenre = report.kept.filter((s) => !s.genres.length).map((s) => s.itunesId);
  if (covers.length || noGenre.length) {
    fs.writeFileSync(path.join(process.cwd(), 'covers-todo.json'), JSON.stringify({ covers, noGenre }));
    console.log(`  ${covers.length} cover versions and ${noGenre.length} songs without a genre: see covers-todo.json and tools/collect-covers.js`);
  }
  if (process.argv.includes('--report')) {
    fs.writeFileSync(path.join(process.cwd(), 'build-report.json'), JSON.stringify(report, null, 1));
  }
}

module.exports = { key, titleKey, unwrap, plain, items, person, parseArtists, leadAlbum, cleanGenres, infoboxFields, firstYear, chooseTrack };
