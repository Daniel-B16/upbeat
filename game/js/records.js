/*
 * records.js — your long-term records, kept quietly in this browser:
 *
 *   - your skyline: one building per Daily ride, from the saved Daily rides
 *     (localStorage "upbeat.daily.<date>", which game.js already keeps), with
 *     the stats under it (best Daily floor, current and best streak, rides);
 *   - the record crate: every song where you named both the artist and the
 *     title ("upbeat.crate": [{ id, at: date }], newest first), backfilled from
 *     the saved Daily rides and the gold records where that's certain (see backfill);
 *   - streak plaques: 7, 30 and 100 days in a row ("upbeat.plaques"), kept for
 *     good once earned, even if the streak later stops.
 *
 *   Records.available()            – can this browser keep them? (false: blocked)
 *   Records.dailies()              – the saved Daily rides, oldest first: [{ date, day, floor, rounds }]
 *   Records.skyline(dailies, today) – one slot per day from the first ride to today: [{ date, ride }]
 *   Records.stats(dailies, streak, today) – { best, rides, current, bestStreak }
 *   Records.crate() / collect(id, date) / backfill(dailies, gold, songs, artistOf)
 *   Records.plaques() / award(dailies, streak, today) / untold() / told(days)
 *   drawSkyline(canvas, slots, selected) – the pixel-art skyline (game pixels; CSS scales it up)
 *
 * Nothing here runs during a ride except collect(), which only writes.
 */
const Records = (() => {
  const MILESTONES = [7, 30, 100];
  const CRATE_MAX = 2000;
  const memory = {};   // (where localStorage is blocked: kept for this visit only)

  function storage() {
    try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; }
  }
  // Can this browser keep anything? (A private window or strict settings may block it.)
  function available() {
    const s = storage();
    if (!s) return false;
    try {
      s.setItem('upbeat.records.check', '1');
      s.removeItem('upbeat.records.check');
      return true;
    } catch (e) { return false; }
  }
  function read(key, fallback) {
    const s = storage();
    try {
      const raw = s ? s.getItem(`upbeat.${key}`) : null;
      if (raw !== null) return JSON.parse(raw);
    } catch (e) { /* blocked or not ours */ }
    return key in memory ? memory[key] : fallback;
  }
  function write(key, value) {
    memory[key] = value;
    const s = storage();
    try { if (s) s.setItem(`upbeat.${key}`, JSON.stringify(value)); } catch (e) { /* kept in memory */ }
  }

  // ---------- dates ----------
  const DATE = /^\d{4}-\d\d-\d\d$/;
  const toDays = (key) => { const [y, m, d] = key.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };
  const fromDays = (days) => new Date(days * 86400000).toISOString().slice(0, 10);

  // ---------- the Daily rides ----------
  // Every saved Daily ride (a ride left halfway counts too: it was that day's try).
  function dailies() {
    const s = storage();
    const out = [];
    try {
      if (!s) return out;
      for (let i = 0; i < s.length; i++) {
        const key = s.key(i);
        const m = key && /^upbeat\.daily\.(\d{4}-\d\d-\d\d)$/.exec(key);
        if (!m) continue;
        let v = null;
        try { v = JSON.parse(s.getItem(key)); } catch (e) { continue; }
        if (!v || typeof v !== 'object' || !Number.isFinite(v.floor)) continue;
        out.push({ date: m[1], day: Number.isFinite(v.day) ? v.day : null, floor: Math.max(0, Math.round(v.floor)), rounds: Array.isArray(v.rounds) ? v.rounds : [] });
      }
    } catch (e) { return []; }
    return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }

  // One slot per day from the first ride to today (yesterday, if today's isn't
  // ridden yet): { date, ride } with ride null for a day without one (an empty lot).
  function skyline(list, today) {
    if (!list.length) return [];
    const byDate = new Map(list.map((r) => [r.date, r]));
    const first = toDays(list[0].date);
    let last = toDays(today);
    if (!byDate.has(today)) last -= 1;
    last = Math.max(last, toDays(list[list.length - 1].date));
    const slots = [];
    for (let d = first; d <= last; d++) {
      const date = fromDays(d);
      slots.push({ date, ride: byDate.get(date) || null });
    }
    return slots;
  }

  // The longest run of days in a row with a Daily ride: { length, reached: { [days]: the date it got there } }
  function runs(list) {
    let best = 0;
    let run = 0;
    let prev = null;
    const reached = {};
    for (const r of list) {
      const d = toDays(r.date);
      run = prev !== null && d === prev + 1 ? run + 1 : prev === d ? run : 1;
      prev = d;
      best = Math.max(best, run);
      for (const m of MILESTONES) if (run >= m && !reached[m]) reached[m] = r.date;
    }
    return { length: best, reached };
  }

  // streak: what game.js keeps ("upbeat.streak": { last, count }); today: "YYYY-MM-DD"
  function currentStreak(streak, today) {
    if (!streak || !streak.last || !DATE.test(streak.last)) return 0;
    const ago = toDays(today) - toDays(streak.last);
    return ago === 0 || ago === 1 ? Math.max(0, streak.count | 0) : 0;
  }
  function stats(list, streak, today) {
    const current = currentStreak(streak, today);
    return {
      best: list.length ? Math.max(...list.map((r) => r.floor)) : null,
      rides: list.length,
      current,
      bestStreak: Math.max(runs(list).length, current),
    };
  }

  // ---------- the record crate ----------
  function crate() {
    const saved = read('crate', []);
    return Array.isArray(saved) ? saved.filter((e) => e && typeof e.id === 'string' && DATE.test(e.at || '')) : [];
  }
  // A song where you found the artist and the title. Returns true if it's new to the crate.
  function collect(id, date) {
    if (!id) return false;
    const list = crate();
    if (list.some((e) => e.id === id)) return false;
    write('crate', [{ id: String(id), at: date }, ...list].slice(0, CRATE_MAX));
    return true;
  }

  /*
   * Fill the crate from what's already saved. The saved Daily logs keep only
   * how many facts and floors each song got, not which facts, and nearly any
   * score could have come another way (the artist and title are 10 floors, and
   * so are the album and the country), so only songs where every fact was
   * found are certain: those go in (matched to the song list by title and
   * artist), with every gold record (a perfect song, Daily or Unlimited).
   * Returns how many were added.
   *   songs: SONGS; artistOf(song): the artist line the logs use (game.js artistLine)
   */
  function backfill(list, gold, songs, artistOf) {
    const have = new Set(crate().map((e) => e.id));
    const known = new Set(songs.map((s) => s.id));
    const found = [];
    const byTitle = new Map();
    for (const song of songs) {
      const k = String(song.title).toLowerCase();
      if (!byTitle.has(k)) byTitle.set(k, []);
      byTitle.get(k).push(song);
    }
    for (const ride of list) {
      for (const entry of ride.rounds) {
        if (!entry || typeof entry.title !== 'string' || !(entry.total > 0) || entry.found !== entry.total) continue;
        const song = (byTitle.get(entry.title.toLowerCase()) || []).find((s) => artistOf(s) === entry.artist);
        if (!song || have.has(song.id)) continue;
        found.push({ id: song.id, at: ride.date });
        have.add(song.id);
      }
    }
    for (const g of Array.isArray(gold) ? gold : []) {
      if (!g || !g.id || have.has(g.id) || !known.has(g.id)) continue;
      found.push({ id: g.id, at: DATE.test(g.date || '') ? g.date : '2026-01-01' });
      have.add(g.id);
    }
    if (!found.length) return 0;
    const merged = [...crate(), ...found].sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0));
    write('crate', merged.slice(0, CRATE_MAX));
    return found.length;
  }

  // ---------- streak plaques ----------
  function plaques() {
    const saved = read('plaques', []);
    return Array.isArray(saved) ? saved.filter((p) => p && MILESTONES.includes(p.days) && DATE.test(p.date || '')).sort((a, b) => a.days - b.days) : [];
  }
  // Hang any plaque a streak has earned (from the saved rides, and the streak
  // as game.js counts it). Plaques are never taken down. Returns the new ones.
  function award(list, streak, today) {
    const have = plaques();
    const run = runs(list);
    const current = currentStreak(streak, today);
    const added = [];
    for (const days of MILESTONES) {
      if (have.some((p) => p.days === days)) continue;
      const date = run.reached[days] || (current >= days ? (streak.last || today) : null);
      if (date) added.push({ days, date });
    }
    if (added.length) write('plaques', [...have, ...added].sort((a, b) => a.days - b.days));
    return added;
  }
  // The plaques the receptionist hasn't mentioned yet
  function untold() {
    const said = read('plaques.told', []);
    return plaques().filter((p) => !(Array.isArray(said) && said.includes(p.days)));
  }
  function told(days) {
    const said = read('plaques.told', []);
    const list = Array.isArray(said) ? said : [];
    write('plaques.told', [...new Set([...list, ...[].concat(days)])]);
  }

  return { MILESTONES, available, dailies, skyline, runs, stats, currentStreak, crate, collect, backfill, plaques, award, untold, told, toDays, fromDays };
})();

/*
 * The skyline, drawn in game pixels (the page shows it 2× bigger, crisp):
 * one slot of SKYLINE.slot pixels per day, a building on each Daily ride, its
 * height by its floor (the tallest reaching SKYLINE.tallest pixels), coloured
 * in its zone's style; an empty lot (a little fence) on a day without one.
 * `selected`: the slot picked out (a thin light outline and a marker over it).
 * Nothing moves: it's drawn once each time something changes.
 */
const SKYLINE = { slot: 6, width: 5, height: 60, ground: 53, tallest: 44, pad: 2 };
const SKYLINE_LOOK = [
  { body: '#6e5f4c', shade: '#4a4036', roof: '#3b322a', lit: '#d8c070', dark: '#2a221c' },   // Condemned Lobby: grimy, half the bulbs out
  { body: '#cbbd94', shade: '#b0a27a', roof: '#8a7b5c', lit: '#f4f4e8', dark: '#8c8c86' },   // Walk-up Offices: beige
  { body: '#8a2433', shade: '#651824', roof: '#d6a83c', lit: '#ffd98a', dark: '#4a1018' },   // Grand Hotel: burgundy and brass
  { body: '#3a6088', shade: '#263f5a', roof: '#c4ccd4', lit: '#e8f6ff', dark: '#2f4c6c' },   // Sky Tower: glass
  { body: '#3a2552', shade: '#22152f', roof: '#f0c040', lit: '#fff2c0', dark: '#1b1025' },   // Penthouse Suites: purple and gold
  { body: '#1e1e4a', shade: '#101024', roof: '#00f0ff', lit: '#ff3ad0', dark: '#2a2a5a', edge: '#00f0ff' },   // Orbital Deck: neon on dark
  { body: '#e9defc', shade: '#cdb8ff', roof: '#ffd66b', lit: '#fff8ec', dark: '#d8c8f8' },   // Spirit Realm: pearl and gold
];
function skylineSize(count) {
  return { w: Math.max(1, count) * SKYLINE.slot + SKYLINE.pad * 2, h: SKYLINE.height };
}
function drawSkyline(canvas, slots, selected = -1) {
  const { w, h } = skylineSize(slots.length);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const g = canvas.getContext('2d');
  const rect = (x, y, rw, rh, color) => { g.fillStyle = color; g.fillRect(x, y, rw, rh); };
  // the sky: dusk, in four stepped bands, a few stars up top
  const bands = ['#1c1630', '#241b3a', '#2e2142', '#3a2848'];
  const bandH = Math.ceil(SKYLINE.ground / bands.length);
  bands.forEach((c, i) => rect(0, i * bandH, w, bandH, c));
  for (let x = 3; x < w; x += 7) {
    const y = (x * 37) % 23;
    if ((x * 13) % 5 < 2) rect(x, 2 + y % 16, 1, 1, (x % 3) ? '#6a5a8a' : '#b8a8d8');
  }
  // the street
  rect(0, SKYLINE.ground, w, 1, '#4a3c30');
  rect(0, SKYLINE.ground + 1, w, h - SKYLINE.ground - 1, '#1a1410');
  for (let x = 1; x < w; x += 6) rect(x, SKYLINE.ground + 4, 3, 1, '#3a3026');   // dashes down its middle
  const tallest = Math.max(1, ...slots.map((s) => (s.ride ? s.ride.floor : 0)));
  slots.forEach((s, i) => {
    const x = SKYLINE.pad + i * SKYLINE.slot;
    if (!s.ride) {   // an empty lot: a patch of dirt and a low fence
      rect(x, SKYLINE.ground, SKYLINE.width, 1, '#2e241a');
      rect(x, SKYLINE.ground - 2, 1, 2, '#5a4a3a');
      rect(x + 2, SKYLINE.ground - 2, 1, 2, '#5a4a3a');
      rect(x + 4, SKYLINE.ground - 2, 1, 2, '#5a4a3a');
      rect(x, SKYLINE.ground - 2, SKYLINE.width, 1, '#5a4a3a');
      return;
    }
    const tier = tierForFloor(s.ride.floor);
    const look = SKYLINE_LOOK[tier];
    const bh = Math.max(2, Math.round((s.ride.floor / tallest) * SKYLINE.tallest));
    const top = SKYLINE.ground - bh;
    rect(x, top, SKYLINE.width, bh, look.body);
    rect(x + SKYLINE.width - 1, top, 1, bh, look.shade);   // its shaded side
    rect(x, top, SKYLINE.width, 1, look.roof);              // the roof line
    if (look.edge) { rect(x, top, 1, bh, look.edge); }      // (the Orbital Deck's neon edge)
    // windows: two a row, every third row, some lit (the same ones every time)
    for (let y = top + 2; y < SKYLINE.ground - 1; y += 3) {
      for (const wx of [1, 3]) {
        const on = ((s.ride.day || i) * 7 + y * 3 + wx * 5) % 9 > 2;
        rect(x + wx, y, 1, 1, on ? look.lit : look.dark);
      }
    }
    if (tier === 6) rect(x + 2, top - 2, 1, 2, '#ffd66b');   // a golden spire on the Spirit Realm's
    else if (tier >= 3 && bh > 10) rect(x + 2, top - 1, 1, 1, look.roof);   // an antenna on the tall ones
  });
  if (selected >= 0 && selected < slots.length && slots[selected].ride) {   // the one picked out
    const s = slots[selected];
    const x = SKYLINE.pad + selected * SKYLINE.slot;
    const bh = Math.max(2, Math.round((s.ride.floor / tallest) * SKYLINE.tallest));
    const top = SKYLINE.ground - bh - (tierForFloor(s.ride.floor) === 6 ? 2 : 0);
    g.fillStyle = '#ffe08a';
    g.fillRect(x - 1, top - 1, SKYLINE.width + 2, 1);
    g.fillRect(x - 1, top - 1, 1, SKYLINE.ground - top + 1);
    g.fillRect(x + SKYLINE.width, top - 1, 1, SKYLINE.ground - top + 1);
    g.fillRect(x + 1, Math.max(0, top - 5), 3, 1);   // a little marker over it
    g.fillRect(x + 2, Math.max(0, top - 4), 1, 1);
  }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { Records, drawSkyline, skylineSize, SKYLINE, SKYLINE_LOOK };
