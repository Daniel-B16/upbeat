/*
 * atmosphere.js — what's outside the windows, and the season's decorations.
 *
 * The time of day comes from the player's own clock (DAYTIMES in config.js):
 * morning puts a warm sunrise in the windows, evening sunset oranges, night a
 * dark-blue sky with a few lit windows across the street; day looks as the
 * building always has. It applies to the windows of the building and the
 * lobbies (the Condemned Lobby's gaps between the boards, the offices' blinds,
 * the Grand Hotel's windows and the Sky Tower's glass). The Penthouse is
 * always night, and the Orbital Deck and the Spirit Realm don't change.
 *
 * A season (SEASONS in config.js) switches decorations on between two dates.
 * The winter holidays bring snow falling outside the windows, strings of
 * coloured lights on the lobby's door frame and desk, a small decorated tree
 * in each lobby (in its zone's style) and winter hats on the receptionists
 * (and their lines for the season, in talk.js).
 *
 * Atmos.now() says what's on: { time, season, on: Set of what the season
 * turns on, key }. It changes on the hour (Atmos.watch(fn) is told when it
 * does). ?time=night and ?season=winter (or ?season=none) in the address
 * preview any time of day or season.
 *
 * The drawings here are shared by the building (elevator.js) and the lobby
 * (lobby.js), and are drawn with the same rect(x, y, w, h, color) call.
 */

// What the sky looks like through a window at each time of day. Day is null:
// each window keeps its own daytime colours.
//   high, low – the sky (top, near the horizon)    far   – buildings across the street
//   cloud     – a drifting cloud                    flake – snow seen against this sky
//   lit       – lit windows across the street (night)
//   gap       – the dim light between the Condemned Lobby's boards
const SKIES = {
  morning: { high: '#f2a487', low: '#ffd7a4', far: '#c08b7c', cloud: '#fff0df', flake: '#fff8f2', gap: '#4a3330' },
  day: null,
  evening: { high: '#de663d', low: '#ffb055', far: '#7a4253', cloud: '#ffcd9b', flake: '#fff0e2', gap: '#4c2618' },
  night: { high: '#111a3c', low: '#1b2952', far: '#090d22', cloud: '#2b375d', flake: '#dfe7ff', gap: '#0b1031', lit: ['#ffd34d', '#ffe8a0', '#ffc04a'] },
};
const DAY_FLAKE = '#ffffff';

// Snow: one flake per this many pixels of glass, how fast flakes fall (pixels a
// second, a random speed between) and how far they sway. With reduced motion
// they hang still.
// (perPixelsWide: the building's Sky Tower, glass wall to wall on every floor.)
const SNOW = { perPixels: 46, perPixelsWide: 85, fallMin: 4, fallMax: 8, sway: 1, swaySpeed: 1.1 };

// The lights strung round the lobby's door frame and along its desk: a bulb
// every `gap` pixels, in each zone's colours; each twinkles off for a moment
// now and then (not with reduced motion). The Condemned Lobby's string has a
// few dead bulbs.
const LIGHTS = {
  gap: 3,
  colors: ['#ff4b4b', '#4fe06c', '#ffd34d', '#4aa8ff'],
  zone: [
    ['#c8503c', '#6a9a4a', '#d8a84a', '#5a7ab0'],              // Condemned: dull, a few dead
    null, null, null,                                            // (the usual colours)
    ['#ffd34d', '#c86aff', '#fff2c0', '#ff6a8a'],                // Penthouse: gold and violet
    ['#00f0ff', '#ff3ad0', '#ffd34d', '#7aff6a'],                // Orbital: neon
    ['#ffd66b', '#ffb3cf', '#cdb8ff', '#b8fff0'],                // Spirit Realm: pastel
  ],
  dead: '#3a3028',
};

// The winter hats on the receptionists: knit, cuff, pompom (per zone).
const HATS = [
  { knit: '#7a3a32', cuff: '#a89a88', pom: '#c8bca8' },   // the skeleton: an old, faded one
  { knit: '#3d6fb0', cuff: '#e8e2d2', pom: '#e8e2d2' },   // the temp
  { knit: '#c0283a', cuff: '#f6f1e6', pom: '#ffffff' },   // the concierge
  { knit: '#5a6a7c', cuff: '#c4ccd4', pom: '#e2eaf0' },   // Sky Tower
  { knit: '#4a2a6a', cuff: '#f0c040', pom: '#fff0a0' },   // the butler: purple and gold
  { knit: '#ff3ad0', cuff: '#00f0ff', pom: '#00f0ff' },   // the robot: neon
  { knit: '#cdb8ff', cuff: '#fff8ec', pom: '#ffd66b' },   // the ghost: lilac and pearl
];
const HAT_RISE = 4;   // rows a hat (pompom included) stands above the head's top

// A small random number source (the same numbers for the same seed).
function atmosRandom(seed) {
  let a = (Math.floor(seed) * 2654435761) >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The time of day at a moment (see DAYTIMES): night runs on past midnight.
function daytimeAt(date, table = typeof DAYTIMES !== 'undefined' ? DAYTIMES : []) {
  if (!table.length) return 'day';
  const hour = date.getHours();
  let name = table[table.length - 1].name;
  for (const d of table) if (hour >= d.from) name = d.name;
  return name;
}

// The season on a day (see SEASONS), or null. 'MM-DD' strings compare in date order.
function seasonAt(date, seasons = typeof SEASONS !== 'undefined' ? SEASONS : []) {
  const pad = (n) => String(n).padStart(2, '0');
  const day = `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  for (const s of seasons) {
    const inside = s.from <= s.to ? day >= s.from && day <= s.to : day >= s.from || day <= s.to;
    if (inside) return s;
  }
  return null;
}

const Atmos = (() => {
  // ?time= and ?season= preview a time of day or a season (for testing)
  const preview = { time: null, season: undefined };
  try {
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
    const time = q && q.get('time');
    if (time && typeof DAYTIMES !== 'undefined' && DAYTIMES.some((d) => d.name === time)) preview.time = time;
    const season = q && q.get('season');
    if (season === 'none') preview.season = null;
    else if (season && typeof SEASONS !== 'undefined') {
      const found = SEASONS.find((s) => s.key === season);
      if (found) preview.season = found;
    }
  } catch (e) { /* no preview */ }

  function compute(date = new Date()) {
    const time = preview.time || daytimeAt(date);
    const season = preview.season !== undefined ? preview.season : seasonAt(date);
    const on = new Set(season ? season.turnsOn : []);
    return { time, season, on, key: `${time}|${season ? season.key : ''}` };
  }
  let state = compute();
  const listeners = [];
  let timer = null;
  function check() {
    const next = compute();
    if (next.key === state.key) return false;
    state = next;
    for (const fn of listeners) fn(state);
    return true;
  }
  // Look again just after each hour turns (and when the tab comes back: a laptop may have slept).
  function schedule() {
    if (typeof setTimeout !== 'function') return;
    clearTimeout(timer);
    const now = new Date();
    const wait = (60 - now.getMinutes()) * 60000 - now.getSeconds() * 1000 - now.getMilliseconds() + 1500;
    timer = setTimeout(() => { check(); schedule(); }, Math.max(1000, wait));
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { check(); schedule(); } });
  }
  return {
    now: () => state,
    // fn(state) whenever the time of day or the season changes
    watch(fn) { listeners.push(fn); if (timer === null) schedule(); },
    check,
    // For tests: what it would be at a given moment (previews included).
    at: compute,
    // For tests: set it outright (time, season key or null), telling the watchers.
    set(time, seasonKey) {
      if (time !== undefined) preview.time = time;
      if (seasonKey !== undefined) preview.season = seasonKey === null || typeof SEASONS === 'undefined' ? null : (SEASONS.find((s) => s.key === seasonKey) || null);
      return check();
    },
  };
})();

// The sky for this time of day (null by day: the window's own colours).
function skyNow() {
  return SKIES[Atmos.now().time] || null;
}
function snowing() { return Atmos.now().on.has('snow'); }
function flakeColor() { const sky = skyNow(); return sky ? sky.flake : DAY_FLAKE; }

// ---------- snow ----------
// The flakes for a window of w by h pixels: where each starts, how fast it
// falls and its sway (drawn once, so a frame only moves them).
function makeFlakes(w, h, seed, perPixels = SNOW.perPixels) {
  const rnd = atmosRandom(seed);
  const n = Math.max(1, Math.round((w * h) / perPixels));
  const flakes = [];
  for (let i = 0; i < n; i++) {
    flakes.push({ x: rnd() * w, y: rnd() * h, fall: SNOW.fallMin + rnd() * (SNOW.fallMax - SNOW.fallMin), phase: rnd() * 6.28, big: rnd() < 0.05 });
  }
  return flakes;
}
// Draw them inside the box x, y, w, h at time t (wrapping round, so they never
// leave it). still: reduced motion (they hang where they started). skip(px, py):
// pixels they mustn't land on (a board, a slat), optional.
function drawSnow(rect, flakes, x, y, w, h, t, still, color, skip = null) {
  for (const f of flakes) {
    const sway = still ? 0 : Math.round(Math.sin(t * SNOW.swaySpeed + f.phase) * SNOW.sway);
    const fx = x + ((((Math.floor(f.x) + sway) % w) + w) % w);
    const fy = y + Math.floor(still ? f.y : (f.y + t * f.fall) % h);
    if (skip && skip(fx, fy)) continue;
    const big = f.big && fx + 1 < x + w && fy + 1 < y + h && !(skip && (skip(fx + 1, fy) || skip(fx, fy + 1) || skip(fx + 1, fy + 1)));
    rect(fx, fy, big ? 2 : 1, big ? 2 : 1, color);
  }
}

// ---------- the lights ----------
// Bulbs at these points, in the zone's colours, each off for a moment now and
// then (steady with reduced motion).
function drawLights(rect, points, tier, t, still) {
  const colors = LIGHTS.zone[tier] || LIGHTS.colors;
  points.forEach(([px, py], i) => {
    const dead = tier === 0 && (i * 7) % 11 === 3;
    let color = dead ? LIGHTS.dead : colors[i % colors.length];
    if (!dead && !still) {
      const blink = Math.sin(t * 1.7 + i * 2.39) + Math.sin(t * 0.61 + i * 1.13);
      if (blink > 1.55) color = shadeColor(color, tier === 5 ? 0.35 : 0.5);   // a twinkle: dimmed for a moment
    }
    rect(px, py, 1, 1, color);
  });
}
// The points along the lobby's door frame (its top and sides, on the frame) and
// along the desk's front edge, a bulb every LIGHTS.gap pixels.
function framePoints(x, y, doorW, doorH) {
  const pts = [];
  for (let py = y + doorH - 2; py > y - 2; py -= LIGHTS.gap) pts.push([x - 2, py]);
  for (let px = x - 2; px <= x + doorW + 1; px += LIGHTS.gap) pts.push([px, y - 2]);
  for (let py = y - 2 + LIGHTS.gap; py < y + doorH - 1; py += LIGHTS.gap) pts.push([x + doorW + 1, py]);
  return pts;
}
function deskPoints(x, floorY) {
  const pts = [];
  for (let i = 0, px = x + 1; px < x + 32; px += LIGHTS.gap, i++) pts.push([px, floorY - 11 + (i % 2)]);   // a gentle swag
  return pts;
}
// A colour, darkened (amount 0..1 of its brightness kept).
function shadeColor(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.max(0, Math.min(255, Math.round(v * amount)));
  return `#${((1 << 24) | (c(n >> 16) << 16) | (c((n >> 8) & 255) << 8) | c(n & 255)).toString(16).slice(1)}`;
}

// ---------- the tree ----------
// A small decorated tree standing on the floor at floorY, its left edge at x:
// 9 pixels wide, `h` tall (15 at most, pot included). Each zone has its own:
// a rusty one in a bucket (Condemned), a plastic office tree with tinsel, the
// hotel's classic one with red and gold baubles, a white Sky Tower one with ice
// blue, a gold Penthouse tree, a neon outline in the Orbital Deck and a soft
// glowing one in the Spirit Realm. No star on top (a snowflake sparkle).
// glow(x, y, w, h, color, alpha): see-through drawing (the Spirit Realm's glow, the neon's halo).
const TREES = [
  { leaf: '#3e5634', leafHi: '#56703f', pot: '#6a5a4a', potHi: '#8a7a64', balls: ['#8a4a22', '#b86a2a', '#7a6a5a'], tinsel: '#9a7a4a', top: '#b8a070' },   // rusty
  { leaf: '#2f9a44', leafHi: '#56c45e', pot: '#c8bca0', potHi: '#e8e0c8', balls: ['#e04848', '#4a8ae0', '#ffd34d'], tinsel: '#dfe6ee', top: '#ffffff' },   // office plastic
  { leaf: '#1f6a34', leafHi: '#2f8a44', pot: '#b42a38', potHi: '#d6a83c', balls: ['#e0283a', '#f0c84a', '#e0283a'], tinsel: '#f0c84a', top: '#ffe08a' },   // classic
  { leaf: '#dce8f0', leafHi: '#ffffff', pot: '#8a96a4', potHi: '#c4ccd4', balls: ['#5fd0ff', '#3a8ad8', '#bfefff'], tinsel: '#9fdcff', top: '#e8f6ff' },   // white and ice
  { leaf: '#c99a26', leafHi: '#ffe27a', pot: '#2b1b3d', potHi: '#f0c040', balls: ['#8a3ad0', '#fff6d0', '#c86aff'], tinsel: '#fff0a0', top: '#fff6d0' },   // gold
  { leaf: '#00f0ff', leafHi: '#b8ffff', pot: '#1a1a40', potHi: '#ff3ad0', balls: ['#ff3ad0', '#ffd34d', '#7aff6a'], tinsel: '#ff3ad0', top: '#ffffff' },   // neon (an outline)
  { leaf: '#b8fff0', leafHi: '#fff8ec', pot: '#d9a23c', potHi: '#ffd66b', balls: ['#ffb3cf', '#cdb8ff', '#ffd66b'], tinsel: '#ffd66b', top: '#fff6d8' },   // glowing
];
function drawTree(rect, glow, x, floorY, tier, t, still, h = 15) {
  const T = TREES[tier] || TREES[2];
  const potH = 3;
  const top = floorY - h;
  const rows = h - potH - 2;               // the branches (the topper above, the pot below)
  if (tier === 6 && glow) {                // a soft glow round it
    const a = still ? 0.22 : 0.18 + 0.06 * Math.sin(t * 2.2);
    glow(x - 2, top - 1, 13, h - potH + 2, '#fff2c0', a);
    glow(x - 1, top + 1, 11, h - potH - 1, SPIRIT_GLOW, a * 0.8);
  }
  // the pot (a bucket in the Condemned Lobby, a stand in the Orbital Deck)
  rect(x + 2, floorY - potH, 5, potH, T.pot);
  rect(x + 2, floorY - potH, 5, 1, T.potHi);
  if (tier === 0) rect(x + 6, floorY - 2, 1, 1, '#4a3a2a');   // a dent in the bucket
  rect(x + 4, floorY - potH - 1, 1, 1, tier === 5 ? T.leaf : '#5a3a1e');   // the trunk
  // the branches: a triangle in tiers, widest at the bottom
  const bottom = floorY - potH - 1;        // its lowest row
  for (let r = 0; r < rows; r++) {
    const y = bottom - r;
    const k = rows - 1 - r;                 // 0 at the tip
    let half = Math.min(4, Math.floor(k * 0.55) + (k % 3 === 2 ? 0 : 1) - (k === 0 ? 1 : 0));
    if (tier === 0 && r % 4 === 1) half = Math.max(0, half - 1);        // sparse, a bit bare
    const lean = tier === 0 && r > rows / 2 ? 1 : 0;                      // and leaning
    if (tier === 5) {                       // the neon one is an outline
      rect(x + 4 - half + lean, y, 1, 1, T.leaf);
      if (half) rect(x + 4 + half + lean, y, 1, 1, T.leaf);
      if (r === 0) rect(x + 4 - half, y, half * 2 + 1, 1, T.leaf);
      continue;
    }
    rect(x + 4 - half + lean, y, half * 2 + 1, 1, T.leaf);
    if (half > 0) rect(x + 4 - half + lean, y, 1, 1, T.leafHi);         // the light from the left
  }
  // tinsel: a few diagonal glints
  for (let r = 2; r < rows - 1; r += 4) {
    const k = rows - 1 - r;
    const half = Math.min(4, Math.floor(k * 0.55) + 1);
    for (let i = -half + 1; i < half; i += 2) rect(x + 4 + i, bottom - r - (i > 0 ? 1 : 0), 1, 1, T.tinsel);
  }
  // baubles: a few, in the zone's colours (they glint in turn, not with reduced motion)
  const spots = [[2, 2], [6, 3], [4, 5], [1, 6], [7, 7], [3, 8], [5, 10]];
  spots.forEach(([bx, by], i) => {
    if (by >= rows - 1) return;
    const k = rows - 1 - by;
    const half = Math.min(4, Math.floor(k * 0.55) + 1);
    if (Math.abs(bx - 4) > half) return;
    let color = T.balls[i % T.balls.length];
    if (!still && Math.sin(t * 1.3 + i * 1.9) > 0.92) color = '#ffffff';
    rect(x + bx, bottom - by, 1, 1, color);
  });
  // the topper: a little snowflake sparkle (no star)
  const tipY = bottom - rows;
  const sparkle = still ? 1 : 0.6 + 0.4 * Math.sin(t * 2.6);
  rect(x + 4, tipY - 1, 1, 3, T.top);
  rect(x + 3, tipY, 3, 1, T.top);
  if (sparkle > 0.85) { rect(x + 2, tipY - 2, 1, 1, T.top); rect(x + 6, tipY - 2, 1, 1, T.top); }
}
const SPIRIT_GLOW = '#ffe2c6';

// ---------- the winter hats ----------
// A knit hat with a cuff and a pompom on an 8-pixel head whose left edge is hx
// and top row is headTop (the receptionists' heads; see receptionist.js).
function drawHat(rect, hx, headTop, tier) {
  const H = HATS[tier] || HATS[2];
  rect(hx + 3, headTop - 4, 2, 2, H.pom);
  rect(hx + 2, headTop - 2, 4, 1, H.knit);
  rect(hx + 1, headTop - 1, 6, 1, H.knit);
  rect(hx, headTop, 8, 1, H.knit);
  rect(hx + 2, headTop - 1, 1, 1, shadeColor(H.knit, 0.8));   // the knit's ribs
  rect(hx + 5, headTop - 1, 1, 1, shadeColor(H.knit, 0.8));
  rect(hx, headTop + 1, 8, 1, H.cuff);
}
// The robot's (its head is narrower; its antenna pokes out through the top,
// tipped in its usual magenta) and the ghost's: x, y are the sprite's top left.
function drawRobotHat(rect, x, y) {
  const H = HATS[5];
  rect(x + 3, y - 4, 1, 1, '#ff3ad0');
  rect(x + 3, y - 3, 1, 2, '#e8eef8');
  rect(x + 2, y - 1, 3, 1, H.knit);
  rect(x + 1, y, 5, 1, H.knit);
  rect(x + 1, y + 1, 5, 1, H.cuff);
}
function drawGhostHat(rect, x, y) {
  const H = HATS[6];
  rect(x + 3, y - 4, 1, 1, H.pom);
  rect(x + 2, y - 3, 3, 1, H.knit);
  rect(x + 3, y - 3, 1, 1, H.pom);
  rect(x + 1, y - 2, 5, 1, H.knit);
  rect(x + 1, y - 1, 5, 1, H.knit);
  rect(x + 1, y, 5, 1, H.cuff);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    SKIES, SNOW, LIGHTS, HATS, HAT_RISE, TREES, Atmos, daytimeAt, seasonAt, skyNow, snowing, flakeColor,
    makeFlakes, drawSnow, drawLights, framePoints, deskPoints, drawTree, drawHat, drawRobotHat, drawGhostHat, atmosRandom, shadeColor,
  };
}
