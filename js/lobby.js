/*
 * lobby.js — the hotel lobby drawn behind the title screen.
 *
 * It's a front view: elevator doors in the middle, a sign above them
 * naming the lobby, a reception desk, and furniture repeating off to each side.
 * There's one look for each zone of the building (see TIERS in
 * config.js). game.js picks the look from your most recent daily ride:
 * climb higher and your lobby gets renovated.
 *
 * Every time you walk into the lobby the elevator arrives: a ding, and the
 * doors slide open and stay open. The call button beside it (or the UPBEAT
 * logo) closes them, and opens them again. Then, every so often,
 * something happens that fits the zone (see FEATURES below): a rat scurries
 * through the condemned lobby, the Grand Hotel's piano plays a waltz…
 * You can also click things: clicking the zone's special thing (the piano, the
 * phone, the champagne…) sets it off right away. game.js turns page clicks
 * into lobby coordinates and calls lobby.poke(x, y).
 * The lobby doesn't make sounds itself: it calls onSound(name), and game.js
 * passes that on to sound.js.
 *
 * When the doors open, your rider (avatar.js) steps out of the elevator and
 * leans on the wall to its left.
 *
 * Behind the front desk stands the zone's receptionist (receptionist.js; the
 * Orbital Deck's robot and the Spirit Realm's ghost are sprites here). They
 * blink, breathe and do a little something now and then (IDLE_MOVES below).
 * The desk has a service bell: clicking it or the receptionist rings it, they
 * look up, and the lobby calls onTalk() so game.js can have them say something
 * (it shows the words in a speech bubble over the page; see say()).
 *
 * The page decides where the elevator stands and how big it is (game.js
 * measures the stage on the page and calls layout()); chooseLobbyFit() below
 * works out the pixel size and door height that make the most of the room.
 *
 * The Spirit Realm's lobby is bright, like the ride up there (see spirit.js,
 * whose colours and little pictures it shares): pearl and cream walls with
 * gold trim, a faint music staff, arched windows onto the sky, clouds for a
 * floor, and a harp that plays itself (its surprise).
 *
 * Like elevator.js, it draws tiny pixels and lets CSS scale them up.
 * It reuses PALETTES, SPRITES, GLYPHS, seededRandom and shade from elevator.js.
 */

const LOBBY_PALETTES = typeof PALETTES === 'undefined' ? [] : PALETTES;

// The lobby elevator's doors: how long after the ding they start opening,
// and how long they take to slide open or shut (seconds).
const LOBBY_DOORS = { afterDing: 0.45, slide: 0.7 };

// Your rider getting out of the lift, in seconds after the doors are open:
// a moment inside, a step forward, then a walk over to the wall.
const RIDER_OUT = { wait: 0.45, step: 0.35, turn: 0.18, quarter: 0.5, front: 0.5, settle: 1.0, speed: 16 /* pixels a second */ };

// What each receptionist does now and then while they wait (seconds each):
// the skeleton's jaw clacks or it nods off (and a cobweb appears), the temp
// sips coffee or types, the concierge straightens his bow tie, Sky Tower taps
// the tablet or touches the earpiece, the butler settles the tray.
const IDLE_MOVES = [
  [['clack', 0.6, 3], ['nod', 7, 1]],
  [['sip', 1.6, 1], ['type', 2.4, 1]],
  [['bowtie', 1.8, 1]],
  [['tap', 1.0, 2], ['ear', 1.4, 1]],
  [['tray', 1.2, 1]],
  [], [],
];
// Clicks on the bell or the receptionist closer together than this are ignored (seconds).
const DESK_RING_GAP = 0.6;

// How dark the carpet gets (0 to 1) behind the page's buttons (see quietCarpet).
const QUIET_CARPET = 0.68;

// Each zone's surprise: the sound it plays and how long it lasts (seconds).
// `width` is the lobby's width in game pixels, for things that cross the room.
const FEATURES = [
  { sound: 'rat', length: (width) => (width + 30) / 50 },        // a rat bolts out of the crates (see ratRun)
  { sound: 'phone', length: () => 3.2 },                          // the desk phone rings
  { sound: 'piano', length: () => 5.8 },                          // the piano plays a waltz
  { sound: 'helicopter', length: (width) => (width + 60) / 55 },  // a helicopter flies past the windows
  { sound: 'champagne', length: () => 3.6 },                      // a bottle of champagne pops
  { sound: 'robot', length: () => 2.6 },                          // the robot receptionist chirps
  { sound: 'harp', length: () => 3.6 },                           // the harp plays itself, notes rising from it (see lobbyHarp)
];

// Extra colours the lobby needs on top of each zone's palette.
const LOBBY_LOOK = [
  { ceiling: '#221c17', floorA: '#3a322a', floorB: '#2c251f', sign: '#1c1713', letters: '#d08a2a' },
  { ceiling: '#e6e0cf', floorA: '#6e6e68', floorB: '#64645f', sign: '#2c4f70', letters: '#f4f0e2' },
  { ceiling: '#3e0d15', floorA: '#e8dcc0', floorB: '#7a1f2c', sign: '#2a0a10', letters: '#ffd98a' },
  { ceiling: '#e8eef4', floorA: '#3a404a', floorB: '#424954', sign: '#0c141c', letters: '#5fd0ff' },
  { ceiling: '#120a1a', floorA: '#140c1c', floorB: '#1b1226', sign: '#08040c', letters: '#ffd34d' },
  { ceiling: '#05050f', floorA: '#101024', floorB: '#15152e', sign: '#000000', letters: '#ff3ad0' },
  { ceiling: '#fff1dc', floorA: '#efe5fb', floorB: '#fffaf3', sign: '#fff8ec', letters: '#6e5bb8' },
];

// The Spirit Realm lobby's own colours, on top of spirit.js's SPIRIT.
const SPIRIT_LOBBY = {
  // the wall, from the ceiling down: brightest under the lamps, warming towards the gold dado rail
  bands: ['#fffdf7', '#fffaf1', '#fff6e8', '#fff2e0'],
  wainscot: '#ffe8d3', panel: '#f4d2bb',
  column: '#fffbf4', columnShade: '#ece0f6',
  sky: ['#d6c6ff', '#efcdee', '#ffdcdc', '#ffe9cf', '#fff3d6'],   // through the windows: lilac at the top to pale gold
  quiet: '#857b9f',            // the patch behind the page's buttons: a soft lilac-grey, not a dark shade
  string: '#b9a8ee',           // the harp's strings at rest
  aura: '#e9ddff',             // the ghost's glow
  page: '#fff8ec', writing: '#cdb8ff', cover: '#e2709f',   // the guest book
  bookGlow: '#ffe7a3',
};
// A firefly note: the tiny note (2 by 3) the door frame's and the harp's fireflies are drawn with.
const FIREFLY_NOTE = ['.n', '.n', 'nn'];
// The harp's surprise follows its sound (sound.js's lobby.harp): fifteen notes
// sweeping up, one every 75 ms, then a high chord that rings from 1.2 s.
const HARP_SWEEP = { notes: 15, gap: 0.075, ring: 1.2, strings: 8, fireflies: 9 };


// Pixel letters for the sign above the elevator. Most are 3 pixels wide;
// M, N and W need a little more room to stay readable.
const SIGN_GLYPHS = {
  A: ['010', '101', '111', '101', '101'], B: ['110', '101', '110', '101', '110'],
  C: ['011', '100', '100', '100', '011'], D: ['110', '101', '101', '101', '110'],
  E: ['111', '100', '110', '100', '111'], F: ['111', '100', '110', '100', '100'],
  G: ['011', '100', '101', '101', '011'], H: ['101', '101', '111', '101', '101'],
  I: ['111', '010', '010', '010', '111'], J: ['001', '001', '001', '101', '010'],
  K: ['101', '101', '110', '101', '101'], L: ['100', '100', '100', '100', '111'],
  M: ['10001', '11011', '10101', '10001', '10001'], N: ['1001', '1101', '1011', '1001', '1001'],
  O: ['111', '101', '101', '101', '111'], P: ['111', '101', '111', '100', '100'],
  Q: ['111', '101', '101', '111', '001'], R: ['110', '101', '110', '101', '101'],
  S: ['011', '100', '111', '001', '110'], T: ['111', '010', '010', '010', '010'],
  U: ['101', '101', '101', '101', '111'], V: ['101', '101', '101', '101', '010'],
  W: ['10001', '10001', '10101', '11011', '10001'], X: ['101', '101', '010', '101', '101'],
  Y: ['101', '101', '010', '010', '010'], Z: ['111', '001', '010', '100', '111'],
  '-': ['000', '000', '111', '000', '000'], ' ': ['00', '00', '00', '00', '00'],
};

// How wide a line of sign text is, in pixels.
function signWidth(text) {
  return [...text].reduce((w, ch) => w + (SIGN_GLYPHS[ch] || SIGN_GLYPHS[' '])[0].length + 1, 0) - 1;
}

// Above the elevator doors the lobby draws the floor display (14 game pixels
// with its gap) and, on top of that, the zone's sign (33 in all).
const LOBBY_ABOVE_DOORS = { display: 14, sign: 33 };

/*
 * How big to draw the lobby, given the room the page leaves for it.
 *   room  – CSS pixels from the top of the stage down to the floor line
 *   width – the page width, in CSS pixels
 * Returns { scale, doorH, sign }: CSS pixels per game pixel (bigger = chunkier
 * art), how tall the doors are in game pixels, and whether the zone's sign
 * fits above them. It takes whichever combination gives the tallest elevator,
 * with strong credit for keeping the sign: the plaque names the lobby, so it
 * is only dropped when keeping it would shrink the doors a lot.
 */
const SIGN_CREDIT = 64; // CSS pixels of door height the sign is worth
function chooseLobbyFit(room, width) {
  // Phones need smaller pixels so the desk beside the elevator stays on screen.
  const maxScale = width >= 760 ? 4 : Math.max(2, Math.min(3, Math.floor(width / 112)));
  let best = null;
  for (let scale = maxScale; scale >= 2; scale--) {
    for (const sign of [true, false]) {
      const above = sign ? LOBBY_ABOVE_DOORS.sign : LOBBY_ABOVE_DOORS.display;
      const doorH = Math.min(56, Math.floor(room / scale) - above - 2);
      if (doorH < 30) continue;
      const score = doorH * scale + (sign ? SIGN_CREDIT : 0);
      if (!best || score > best.score) best = { scale, doorH, sign, score };
    }
  }
  if (best) return { scale: best.scale, doorH: best.doorH, sign: best.sign };
  return { scale: 2, doorH: Math.max(20, Math.floor(room / 2) - LOBBY_ABOVE_DOORS.display - 2), sign: false };
}

// The gold records (see gold.js): the newest GOLD.shown hang on the wall, each
// GOLD.size pixels square, GOLD.pitch apart, at most GOLD.perRow in a row; a
// "+N" plaque counts the rest.
const GOLD = { size: 9, pitch: 12, shown: 10, perRow: 3 };
// Their frames, in each lobby's style: the frame, its corners (and the nail it
// hangs from), the backing behind the record, and the plaque's lettering.
const GOLD_FRAMES = [
  { frame: '#5e4630', edge: '#3e2e20', back: '#2a221b', text: '#d9b26a' },   // Condemned: rough old wood (hung a bit crooked)
  { frame: '#3a3a3a', edge: '#6a6a6a', back: '#e8e6dc', text: '#2a2a2a' },   // Walk-Up Offices: a plain black certificate frame
  { frame: '#d6a83c', edge: '#8a6020', back: '#6a1420', text: '#ffe08a' },   // Grand Hotel: gilt, on red velvet
  { frame: '#aeb9c2', edge: '#e2eaf0', back: '#1c2a36', text: '#e2eaf0' },   // Sky Tower: brushed steel, on dark glass
  { frame: '#111111', edge: '#f0c040', back: '#1a0f24', text: '#f0c040' },   // Penthouse Suites: black lacquer with gold
  { frame: '#00f0ff', edge: '#ff3ad0', back: '#0a0a1c', text: '#00f0ff' },   // Orbital Deck: neon
  { frame: '#fff8ec', edge: '#d9a23c', back: '#cdb8ff', text: '#6e5bb8' },   // Spirit Realm: pearl and gold, on lilac
];
const GOLD_LABEL = { daily: '#d23c3c', unlimited: '#3c6ad2' };   // the label in the middle: a Daily's red, an Unlimited's blue
const PLUS_GLYPH = ['000', '010', '111', '010', '000'];
// Streak plaques (see records.js): 7, 30 and 100 days in a row, each a small
// plaque on the wall in the gold records' frame style, with a little flame and
// the number of days. They hang where the wall is free once the gold records
// have their places (the records never move for them).
const PLAQUE = { h: 9, flame: ['010', '011', '111', '111', '010'] };
const PLAQUE_FLAME = ['#c0703a', '#e0702a', '#ffb040', '#ff9a3a', '#ff9a3a', '#ff3ad0', '#ff8fb3'];
const plaqueWidth = (days) => 7 + String(days).length * 4;
// The record crate (see records.js): a small crate of records on the floor by
// the desk, in each lobby's style; the more songs collected, the more sleeves
// stick up out of it (none, then 1 at 1 song, 2 at 25, 3 at 100, 4 at 300).
const CRATE = { w: 11, h: 8, sleeves: [1, 25, 100, 300] };
const CRATE_LOOK = [
  { side: '#2e1f10', face: '#6e4a26', slat: '#4a3018' },                     // Condemned: a battered wooden crate
  { side: '#1a3a5c', face: '#3a6ea8', slat: '#2a5688', holes: '#1a3a5c' },   // Walk-up Offices: a blue plastic milk crate
  { side: '#3a1a10', face: '#6a3420', slat: '#4a2416', trim: '#d6a83c' },    // Grand Hotel: mahogany, brass corners
  { side: '#6d7a86', face: '#c4d4e0', slat: '#9aa4b0', trim: '#e8f6ff' },    // Sky Tower: a clear acrylic bin
  { side: '#0a0610', face: '#3a2552', slat: '#2b1b3d', trim: '#f0c040', rim: true },   // Penthouse Suites: aubergine lacquer, a gold rim
  { side: '#0a0a1c', face: '#1a1a40', slat: '#24244e', trim: '#00f0ff' },    // Orbital Deck: a neon-edged case
  { side: '#d9a23c', face: '#fff8ec', slat: '#e9defc', trim: '#ffd66b' },    // Spirit Realm: pearl and gold
];
const CRATE_SLEEVES = [
  ['#7a4a3a', '#4a5a6a', '#8a7a4a', '#4a6a4a'],   // (dusty)
  ['#d04848', '#4a8ae0', '#e0b030', '#3a9a5a'],
  ['#c0283a', '#2a5a9a', '#e0b030', '#2a7a4a'],
  ['#e86a4a', '#3a8ad8', '#f0d050', '#4ab08a'],
  ['#8a3ad0', '#c0283a', '#f0c040', '#2a8a8a'],
  ['#ff3ad0', '#00f0ff', '#ffd34d', '#7aff6a'],
  ['#ffb3cf', '#cdb8ff', '#ffd66b', '#b8fff0'],
];

function createLobby(canvas, { onSound, onTalk, onGold, onCrate } = {}) {
  const screen = canvas.getContext('2d');
  let ctx = screen;   // where rect() draws: the canvas, or one of the kept pictures below
  let W = 0;
  let H = 0;
  let tier = 0;
  let spotAt = { cx: 50, floorY: 100, doorH: 40, sign: true }; // where the elevator stands, in game pixels (see layout)
  let pixel = 4;                 // CSS pixels per game pixel
  let display = 'G';  // what the floor display above the elevator shows
  let time = 0;
  let running = false;
  let lastFrame = 0;
  let doorPos = 0;               // how far open the doors are: 0 = shut, 1 = open
  let doorGoal = 0;              // where they're heading: 0 or 1
  let openAt = Infinity;         // when to start opening (just after a ding)
  let feature = null;            // the zone's surprise, while it's happening: { start, length }
  let nextFeature = Infinity;    // when the next surprise is due
  let riderKind = 'male';        // which rider (see AVATAR_LOOKS)
  let riderT = -1;               // seconds since they started getting out (-1: still waiting for the doors)
  let riderDone = false;         // true once they're leaning on the wall
  // The receptionist
  let ringAt = -10;              // when the desk bell was last rung (or they were clicked)
  let talkUntil = -10;           // they're speaking (their mouth moves) until then
  let idle = null;               // an idle move in progress: { name, start, length }
  let nextIdle = 4;              // when the next one is due
  let gold = [];                 // the gold records, newest first (see setGold)
  let goldShown = 0;             // how many of them hang on the wall right now
  let goldGlint = { which: null, at: -10 };   // the one last clicked glints
  let plaqueDays = [];           // the streak plaques earned: [7, 30, 100] (see setPlaques)
  let crateCount = null;         // songs in the record crate (null: no crate in this lobby; see setCrate)
  let placed = {};               // where things stand this frame, for checks (see places())
  let pageTurnAt = -10;          // the Spirit Realm's guest book: when a page last started turning
  let nextPageTurn = 6;          // and when the next one is due
  const blinkPhase = Math.random() * 4;
  const reduced = () => (typeof reduceMotionQuery === 'function' ? reduceMotionQuery() : false);

  const sound = (name, data) => { if (onSound) onSound(name, tier, data); };
  const smooth = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

  // How far open the elevator doors are: 0 = shut, 1 = wide open.
  const doorsOpen = () => smooth(doorPos);

  // Ding, then the doors slide open, and they stay open.
  function openDoors() {
    sound('ding');
    openAt = time + LOBBY_DOORS.afterDing;
  }
  function closeDoors() {
    openAt = Infinity;
    if (doorGoal === 0 && doorPos === 0) return;
    doorGoal = 0;
    sound('doorClose');
  }
  const doorsOpenOrOpening = () => doorGoal === 1 || openAt !== Infinity;

  // Seconds since the zone's surprise started, or -1 if nothing is happening.
  const featureTime = () => (feature ? time - feature.start : -1);

  // Things you can click, collected while drawing: [{ name, x, y, w, h }]
  // ("button" is the call button, "feature" is the zone's special thing).
  let spots = [];
  let pressedAt = -100; // when the call button was last pressed, to light it up
  let atDesk = false;   // spots on the front desk (its bell, its phone…) come first: they sit in front of the wall's
  function spot(name, x, y, w, h, margin = 2, front = atDesk) {
    spots.push({ name, x: x - margin, y: y - margin, w: w + margin * 2, h: h + margin * 2, front });
  }

  function startFeature() {
    const f = FEATURES[tier];
    feature = { start: time, length: f.length(W) };
    if (tier === 0 && ratCrates !== null) {
      // The rat rustles in the crates, then bolts out left or right, at random.
      feature.dir = Math.random() < 0.5 ? -1 : 1;
      const from = ratCrates + 2;   // the gap between the two bottom crates
      feature.length = RAT_RUN.rustle + (feature.dir > 0 ? W - from + 10 : from + 10) / RAT_RUN.speed;
    }
    sound(f.sound, feature.length);
    nextFeature = time + feature.length + 14 + Math.random() * 10; // then again in 14–24 seconds
  }

  // ---------- drawing helpers ----------
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function rect(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }
  function sprite(name, x, y) {
    const { rows, colors } = SPRITES[name];
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < rows[r].length; c++) {
        if (rows[r][c] !== '.') rect(x + c, y + r, 1, 1, colors[rows[r][c]]);
      }
    }
  }
  const onFloor = (name, x, fy) => sprite(name, x, fy - SPRITES[name].rows.length);
  // A sprite drawn in a single colour (a gold music note, say)
  function silhouette(name, x, y, color) {
    SPRITES[name].rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch !== '.') rect(x + c, y + r, 1, 1, color); }));
  }
  function disc(cx, cy, r, color) {
    for (let dy = -r; dy <= r; dy++) {
      const half = Math.floor(Math.sqrt(r * r - dy * dy));
      rect(cx - half, cy + dy, half * 2 + 1, 1, color);
    }
  }

  // ---------- the season (see atmosphere.js) ----------
  // What the season has switched on. Without atmosphere.js: no season.
  const atmos = () => (typeof Atmos !== 'undefined' ? Atmos.now() : null);
  const seasonHas = (what) => { const a = atmos(); return Boolean(a && a.on.has(what)); };
  // Snow in a window (the box x, y, w, h): its flakes are made once per window.
  const flakeSets = new Map();
  function windowSnow(x, y, w, h, color = null, skip = null, wide = false) {
    if (!seasonHas('snow')) return;
    const key = `${x},${y},${w},${h}`;
    let flakes = flakeSets.get(key);
    if (!flakes) { flakes = makeFlakes(w, h, x * 31 + y * 7 + w + tier * 1009, wide ? SNOW.perPixelsWide : SNOW.perPixels); flakeSets.set(key, flakes); }
    ctx.fillStyle = color || SNOW.color;   // (one colour: set once, each flake a bare fillRect)
    drawSnow(flakeRect, flakes, x, y, w, h, time, reduced(), null, skip);
  }
  const flakeRect = (x, y, w, h) => ctx.fillRect(x, y, w, h);
  // see-through drawing (the Spirit Realm tree's glow)
  function glow(x, y, w, h, color, alpha) {
    ctx.globalAlpha = alpha;
    rect(x, y, w, h, color);
    ctx.globalAlpha = 1;
  }
  // ---------- still pictures ----------
  // The wall and the floor don't move in most zones, so each is painted once into
  // a picture the size of the canvas and copied in after that (again whenever
  // the zone, the size or the elevator's place changes). Only solid colours go
  // in a picture, so the copy matches drawing it afresh pixel for pixel.
  const makeCanvas = (w, h) => {
    if (typeof document === 'undefined' || !document.createElement) return null;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };
  // Each picture covers only its own rows, y0 to y1 (the wall is above the
  // floor line, the floor below it), so it copies no empty space.
  const stills = {};   // 'wall' or 'floor' -> { key, picture, y0 }
  function still(kind, key, y0, y1, paint) {
    let kept = stills[kind];
    if (!kept || kept.key !== key) {
      const picture = y1 > y0 ? makeCanvas(W, y1 - y0) : null;
      if (!picture) { paint(); return; }
      ctx = picture.getContext('2d');
      ctx.translate(0, -y0);
      try { paint(); } finally { ctx = screen; }
      kept = stills[kind] = { key, picture, y0 };
    }
    ctx.drawImage(kept.picture, 0, kept.y0);
  }
  // A strip `thick` pixels tall whose height changes along the canvas: columns
  // next to each other at the same height are filled together (they never
  // overlap, so it looks the same, see-through or not).
  function ribbon(yAt, thick, color) {
    let from = 0;
    let y = Math.round(yAt(0));
    for (let x = 1; x <= W; x++) {
      const next = x < W ? Math.round(yAt(x)) : null;
      if (next !== y) { rect(from, y, x - from, thick, color); from = x; y = next; }
    }
  }
  // One stretch of a row of the Spirit Realm's cloud floor, `period` pixels long
  // (the row repeats it): a body of cloud with three round tops, a bright edge on
  // each, shaded soft lilac underneath. Three kinds (v), painted once as pictures.
  const CLOUD_ROW = { period: 48, height: 16, step: 8 };
  function paintCloudRow(v, ox, oy) {
    const P = CLOUD_ROW.period;
    const tops = [[4 + v * 3, 5], [20 + v * 5, 6 - (v % 2)], [35 + v * 2, 4 + (v % 2)]];
    // (each top is drawn a period to the left and right too, so the stretches join up seamlessly)
    const each = (fn) => { for (const shift of [-P, 0, P]) for (const [mx, r] of tops) fn(ox + mx + shift, r); };
    each((x, r) => disc(x, oy + 8, r, SPIRIT.cloudShade));   // the shade, a pixel lower
    rect(ox, oy + 9, P, 6, SPIRIT.cloudShade);
    each((x, r) => disc(x, oy + 7, r, SPIRIT.cloud));
    rect(ox, oy + 8, P, 4, SPIRIT.cloud);
    each((x, r) => rect(x - 1, oy + 7 - r, 3, 1, '#ffffff'));
    rect(ox, oy + 14, P, 1, SPIRIT.cloudDeep);
  }
  const cloudRows = [];
  function cloudRow(v, x, y) {
    if (cloudRows[v] === undefined) {
      const picture = makeCanvas(CLOUD_ROW.period, CLOUD_ROW.height);
      if (picture) {
        ctx = picture.getContext('2d');
        // (only its own columns land in the picture: the tops drawn a period away fall off its edges)
        try { paintCloudRow(v, 0, 0); } finally { ctx = screen; }
      }
      cloudRows[v] = picture;
    }
    if (!cloudRows[v]) {
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, CLOUD_ROW.period, CLOUD_ROW.height); ctx.clip();
      paintCloudRow(v, x, y);
      ctx.restore();
      return;
    }
    ctx.drawImage(cloudRows[v], x, y);
  }

  // ---------- the Spirit Realm's pieces ----------
  // One of spirit.js's little pictures (SPIRIT_PICTURES), drawn at x, y.
  function spiritPic(name, x, y) {
    const { rows, colors } = SPIRIT_PICTURES[name];
    rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch !== '.') rect(x + c, y + r, 1, 1, colors[ch]); }));
  }
  // A picture with a 1-pixel outline round it in `color` (so it shows on a pale wall).
  function outlined(pic, x, y, color) {
    const { rows, colors } = pic;
    const filled = (r, c) => r >= 0 && r < rows.length && c >= 0 && c < rows[r].length && rows[r][c] !== '.';
    for (let r = -1; r <= rows.length; r++) {
      for (let c = -1; c <= rows[0].length; c++) {
        if (!filled(r, c) && (filled(r - 1, c) || filled(r + 1, c) || filled(r, c - 1) || filled(r, c + 1))) rect(x + c, y + r, 1, 1, color);
      }
    }
    rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch !== '.') rect(x + c, y + r, 1, 1, colors[ch]); }));
  }
  // The rows of an arch-topped shape: a box `w` wide and `h` tall whose top is a
  // half circle. Returns [y, x, width] for each row.
  function archRows(x, top, w, h) {
    const r = w / 2;
    const out = [];
    for (let y = 0; y < h; y++) {
      const dy = r - y - 0.5;
      const half = y < r ? Math.sqrt(Math.max(0, r * r - dy * dy)) : r;
      const span = Math.max(1, Math.round(half * 2));
      out.push([top + y, Math.round(x + r - span / 2), span]);
    }
    return out;
  }
  // Where a Spirit Realm window sits on the wall above x: its outer box.
  function spiritWindow(x, top, floorY) {
    const w = 24;
    const h = clamp(Math.round((floorY - top) * 0.3), 26, 40);
    return { x: x - w / 2, top: top + 9, w, h };
  }
  // What's seen through it (it moves, so it's drawn every frame, inside the glass):
  // a little floating island with a blossom tree, or the golden record rising
  // like a sun over the clouds, slowly turning.
  function spiritWindowView(x, top, floorY, variant) {
    const win = spiritWindow(x, top, floorY);
    const still = reduced();
    const inner = { x: win.x + 1, y: win.top + 1, w: win.w - 2, h: win.h - 1 };
    ctx.save();
    ctx.beginPath();
    ctx.rect(inner.x, inner.y + inner.w / 2, inner.w, inner.h - inner.w / 2);   // (the straight part of the glass…
    ctx.arc(inner.x + inner.w / 2, inner.y + inner.w / 2, inner.w / 2, Math.PI, 0); // …and its round top)
    ctx.clip();
    const bottom = win.top + win.h;
    if (variant % 2) { // the floating island
      const iy = Math.round(win.top + win.h * 0.52 + (still ? 0 : 1.5 * Math.sin(time * 1.2 + x)));
      rect(x - 7, iy, 14, 2, '#8fe3c2');
      rect(x - 7, iy, 14, 1, SPIRIT.mint);
      rect(x - 6, iy + 2, 12, 2, '#b9a6ec');
      rect(x - 4, iy + 4, 8, 2, SPIRIT.line);
      rect(x - 1, iy + 6, 2, 1, SPIRIT.line);
      rect(x + 2, iy - 5, 1, 5, SPIRIT.goldDeep);               // a little tree
      disc(x + 2, iy - 7, 3, SPIRIT.rose);
      rect(x + 1, iy - 8, 1, 1, SPIRIT.roseDeep);
      rect(x + 3, iy - 6, 1, 1, SPIRIT.goldDeep);
      ctx.globalAlpha = 0.6;                                   // and a tiny waterfall off its edge
      rect(x - 6, iy + 2, 1, 7 + (still ? 0 : Math.round(Math.sin(time * 4))), '#ffffff');
      ctx.globalAlpha = 1;
      drawSpiritCloud(rect, x - 11, bottom - 1, 9);
    } else { // the record sun over the clouds (16 steps a turn, each painted once and kept)
      const step = still ? 2 : Math.floor(((time / 10) % 1) * 16);
      if (recordSuns[step] === undefined) {
        recordSuns[step] = makeCanvas(15, 15);
        if (recordSuns[step]) {
          ctx = recordSuns[step].getContext('2d');
          try { drawSpiritRecord(rect, 7, 7, 7, step / 16); } finally { ctx = screen; }   // (the screen keeps its clip: only the picture was drawn into)
        }
      }
      if (recordSuns[step]) ctx.drawImage(recordSuns[step], Math.round(x) - 7, bottom - 14);
      else drawSpiritRecord(rect, Math.round(x), bottom - 7, 7, step / 16);
      drawSpiritCloud(rect, x - 12, bottom, 13);
      drawSpiritCloud(rect, x, bottom + 1, 12);
    }
    ctx.restore();
  }
  // The faint music staff flowing across the upper wall, as in the ride: five
  // soft lilac lines in a gentle wave (still with reduced motion), and a few
  // notes riding it, stepping from line to space every so often.
  let staffTile = null;   // one wavelength of the five lines, painted once
  const recordSuns = [];  // the windows' record sun at each of its 16 turning steps
  function spiritStaff(floorY, ceilH) {
    const P = SPIRIT_STAFF_WAVE;
    const gap = SPIRIT_STAFF_GAP;
    const base = ceilH + Math.round((floorY - ceilH) * 0.42);
    const shift = reduced() ? 0 : Math.round(time * 4) % P;
    const wave = (x) => base + spiritStaffWave(x + shift);
    if (staffTile === null) {
      staffTile = makeCanvas(P, 7 + 4 * gap) || false;
      if (staffTile) {
        ctx = staffTile.getContext('2d');
        try { for (let x = 0; x < P; x++) for (let l = 0; l < 5; l++) rect(x, 3 + spiritStaffWave(x) + l * gap, 1, 1, SPIRIT.line); } finally { ctx = screen; }
      }
    }
    ctx.globalAlpha = 0.32;
    if (staffTile) {
      for (let x = -shift; x < W; x += P) ctx.drawImage(staffTile, x, base - 3);
    } else {
      for (let l = 0; l < 5; l++) ribbon((x) => wave(x) + l * gap, 1, SPIRIT.line);
    }
    ctx.globalAlpha = 0.7;
    const step = reduced() ? 0 : Math.floor(time / 0.8);
    for (let x = 14, j = 0; x < W; x += 37, j++) { // a note now and then along it
      const pos = (j * 3 + step + (j % 2) * 2) % 9;   // on a line or in a space
      const head = wave(x) + Math.round((pos * gap) / 2) - 1;
      spiritPic(j % 3 === 1 ? 'staffNoteGold' : 'staffNote', x, head - 4);
    }
    ctx.globalAlpha = 1;
  }

  // Draw a line of sign text. colorFor(i) picks each letter's colour.
  function signText(str, x, y, colorFor) {
    let cx = x;
    [...str].forEach((ch, i) => {
      const glyph = SIGN_GLYPHS[ch] || SIGN_GLYPHS[' '];
      const color = colorFor(i);
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < glyph[r].length; c++) if (glyph[r][c] === '1') rect(cx + c, y + r, 1, 1, color);
      }
      cx += glyph[0].length + 1;
    });
  }

  // ---------- the wall ----------
  function wall(P, L, floorY, ceilH) {
    rect(0, 0, W, floorY, P.wall);
    const rnd = seededRandom(tier * 101 + 7);
    if (tier === 0) {
      for (let i = 0; i < W / 6; i++) rect(rnd() * W, ceilH + rnd() * (floorY - ceilH - 8), 3 + rnd() * 7, 2 + rnd() * 5, P.wallDark);
      for (let i = 0; i < W / 25; i++) {
        let x = rnd() * W;
        for (let y = ceilH; y < ceilH + 6 + rnd() * 14; y++) { rect(x, y, 1, 1, '#2a221b'); x += rnd() < 0.5 ? -1 : 1; }
      }
      rect(0, floorY - 10, W, 10, P.wallDark);
    } else if (tier === 1) {
      rect(0, floorY - 14, W, 14, P.wallDark);
      rect(0, floorY - 15, W, 1, P.trim);
    } else if (tier === 2) {
      for (let x = 0; x < W; x += 4) rect(x, ceilH, 2, floorY - ceilH, P.wallDark);
      rect(0, floorY - 14, W, 14, '#5a1520');
      rect(0, floorY - 15, W, 1, P.trim);
      rect(0, ceilH, W, 2, P.trim);
    } else if (tier === 4) {
      for (let x = 2; x < W; x += 6) for (let y = ceilH + 3; y < floorY - 2; y += 6) rect(x, y, 1, 1, '#3a2650');
      rect(0, ceilH, W, 1, P.trim);
    } else if (tier === 5) {
      for (let i = 0; i < W * floorY / 90; i++) {
        const x = rnd() * W;
        const y = ceilH + rnd() * (floorY - ceilH);
        const on = Math.sin(time * 3 + i * 1.3) > -0.4;
        rect(x, y, 1, 1, on ? (i % 4 ? '#ffffff' : '#00f0ff') : '#222244');
      }
      rect(0, ceilH + 1, W, 1, P.trim);
    } else if (tier === 6) { // Spirit Realm: pearl and cream, lit from above, with a gold dado rail
      const dado = floorY - 15;
      const bands = SPIRIT_LOBBY.bands;
      const step = (dado - ceilH) / bands.length;
      bands.forEach((color, i) => rect(0, ceilH + Math.round(i * step), W, Math.round((i + 1) * step) - Math.round(i * step), color));
      for (let i = 1; i < bands.length; i++) { // a checkered dither where they meet
        const y = ceilH + Math.round(i * step);
        for (let x = 0; x < W; x += 2) { rect(x, y - 1, 1, 1, bands[i]); rect(x, y, 1, 1, bands[i - 1]); }
      }
      rect(0, dado, W, 1, SPIRIT.gold);
      rect(0, dado + 1, W, 1, SPIRIT.goldDeep);
      rect(0, dado + 2, W, floorY - dado - 2, SPIRIT_LOBBY.wainscot);
      for (let x = 7; x < W; x += 16) rect(x, dado + 4, 1, floorY - dado - 8, SPIRIT_LOBBY.panel);   // its panels
      rect(0, floorY - 4, W, 1, SPIRIT_LOBBY.panel);
    }
    if (tier !== 6) rect(0, floorY - 2, W, 2, tier === 0 ? '#2a221b' : P.trim); // skirting board (the Spirit Realm's clouds come up to its wall)
  }

  // A window, painting or porthole on the wall, centred at x.
  function wallFeature(x, top, floorY, variant) {
    const P = LOBBY_PALETTES[tier];
    const h = floorY - top;
    if (tier === 0) {
      const wx = x - 10;
      const wy = top + 6;
      rect(wx - 1, wy - 1, 22, 16, '#2a221b');
      rect(wx, wy, 20, 14, '#14141c');
      windowSnow(wx, wy, 20, 14);   // (the boards go over it)
      for (let i = 0; i < 20; i++) {
        rect(wx + i, wy + 3 + Math.floor(i * 0.4), 1, 2, '#7a5a34');
        rect(wx + i, wy + 10 - Math.floor(i * 0.4), 1, 2, '#6a4c2a');
      }
    } else if (tier === 1) {
      if (variant % 2) { // notice board
        rect(x - 9, top + 7, 18, 12, '#8a6038');
        rect(x - 8, top + 8, 16, 10, '#c09a64');
        rect(x - 6, top + 9, 5, 4, '#ffffff');
        rect(x + 1, top + 11, 5, 5, '#ffe08a');
      } else { // window with blinds
        rect(x - 11, top + 5, 22, 16, P.trim);
        rect(x - 10, top + 6, 20, 14, '#9fd3f0');
        windowSnow(x - 10, top + 6, 20, 14);   // (the blinds go over it)
        for (let y = top + 6; y < top + 16; y += 2) rect(x - 10, y, 20, 1, '#efe7cf');
      }
    } else if (tier === 2) {
      if (variant % 2) { // pair of sconces
        for (const dx of [-8, 6]) { rect(x + dx, top + 12, 2, 4, P.trim); rect(x + dx, top + 9, 2, 3, P.light); }
      } else if (variant % 4 === 2) { // a window: gold frame, red drapes tied back, a valance, rooftops across the street
        const wx = x - 10;
        const wy = top + 6;
        const ww = 20;
        const wh = 16;
        rect(wx - 1, wy - 1, ww + 2, wh + 2, P.trim);
        rect(wx, wy, ww, 9, '#8ec5e8');
        rect(wx, wy + 9, ww, wh - 9, '#c6e6f6');
        const roofs = seededRandom(x * 5 + 2);
        for (let bx = wx + 3; bx < wx + ww - 3;) {
          const bw = 2 + Math.floor(roofs() * 3);
          const bh = 2 + Math.floor(roofs() * 5);
          rect(bx, wy + wh - bh, Math.min(bw, wx + ww - 3 - bx), bh, '#8aa0b4');
          bx += bw + 1;
        }
        windowSnow(wx + 4, wy + 2, ww - 8, wh - 2, null, (px) => px === wx + ww / 2);
        for (const dx of [0, ww - 4]) {   // the drapes
          rect(wx + dx, wy, 4, wh, '#b42a38');
          rect(wx + dx + (dx ? 0 : 3), wy + 2, 1, wh - 2, '#82202a');
          rect(wx + dx, wy + 9, 4, 1, P.trim);
        }
        rect(wx - 1, wy - 2, ww + 2, 3, '#b42a38');   // the valance and its gold fringe
        rect(wx - 1, wy + 1, ww + 2, 1, P.trim);
        rect(wx + ww / 2, wy + 2, 1, wh - 2, P.trim);
        rect(wx - 2, wy + wh + 1, ww + 4, 1, P.trim);   // the sill
      } else { // painting
        rect(x - 11, top + 5, 22, 15, P.trim);
        rect(x - 9, top + 7, 18, 11, '#8ec5e8');
        rect(x - 9, top + 13, 18, 5, '#4a8a3a');
        rect(x + 3, top + 8, 3, 3, '#fff0a0');
      }
    } else if (tier === 3) { // floor-to-ceiling glass
      const wx = x - 20;
      const wh = h - 6;
      rect(wx, top + 2, 40, wh, '#6fbfe8');
      rect(wx, top + 2 + wh * 0.6, 40, wh * 0.4, '#a9d8f2');
      const rnd = seededRandom(x * 7);
      for (let i = 0; i < 5; i++) {
        const bh = 3 + Math.floor(rnd() * 10);
        rect(wx + 2 + i * 8, top + 2 + wh - bh, 5, bh, '#8fb0c8');
      }
      const cloudX = wx + ((time * 3 + x) % 34);
      rect(cloudX, top + 8, 8, 2, '#ffffff');
      rect(cloudX + 2, top + 7, 4, 1, '#ffffff');
      spot('feature', wx, top + 2, 40, wh, 0); // click a window to call the helicopter
      const ft = featureTime();
      if (ft >= 0) { // the helicopter, seen only through the glass
        ctx.save();
        ctx.beginPath();
        ctx.rect(wx, top + 2, 40, wh);
        ctx.clip();
        helicopter(Math.round(-24 + ft * 55), Math.max(top + 6, floorY - 46) + Math.round(Math.sin(ft * 3)));
        ctx.restore();
      }
      windowSnow(wx, top + 2, 40, wh, null, null, true);
      rect(x, top + 2, 1, wh, P.trim);
      rect(wx, top + 2, 40, 1, P.trim);
    } else if (tier === 4) { // tall night window
      const wx = x - 18;
      const wh = h - 8;
      rect(wx - 1, top + 3, 38, wh + 2, P.trim);
      rect(wx, top + 4, 36, wh, '#141a3a');
      rect(wx + 27, top + 7, 3, 3, '#fff6d0');
      const rnd = seededRandom(x * 13);
      let bx = wx;
      while (bx < wx + 36) {
        const bw = 3 + Math.floor(rnd() * 4);
        const bh = 6 + Math.floor(rnd() * (wh - 10));
        const w = Math.min(bw, wx + 36 - bx);
        rect(bx, top + 4 + wh - bh, w, bh, '#0a0c1e');
        for (let i = 0; i < 4; i++) {
          if (rnd() < 0.6) rect(bx + Math.floor(rnd() * w), top + 5 + wh - bh + Math.floor(rnd() * (bh - 2)), 1, 1, '#ffd34d');
        }
        bx += bw + 1;
      }
      windowSnow(wx, top + 4, 36, wh, '#dfe7ff');   // (always night up here)
    } else if (tier === 6) { // an arched window onto the Spirit Realm's sky (what's in it: spiritWindowView)
      const win = spiritWindow(x, top, floorY);
      archRows(win.x - 1, win.top - 1, win.w + 2, win.h + 2).forEach(([y, x0, w]) => rect(x0, y, w, 1, SPIRIT.goldDeep));
      archRows(win.x, win.top, win.w, win.h).forEach(([y, x0, w]) => rect(x0, y, w, 1, SPIRIT.gold));
      const sky = archRows(win.x + 1, win.top + 1, win.w - 2, win.h - 1);
      sky.forEach(([y, x0, w], i) => rect(x0, y, w, 1, SPIRIT_LOBBY.sky[Math.min(4, Math.floor((i * 5) / sky.length))]));
      rect(win.x - 2, win.top + win.h, win.w + 4, 2, SPIRIT.gold);             // the sill
      rect(win.x - 2, win.top + win.h + 2, win.w + 4, 1, SPIRIT.goldDeep);
    } else { // porthole with a planet
      const cy = top + Math.min(20, h / 2);
      disc(x, cy, 12, P.trim);
      disc(x, cy, 11, '#000010');
      disc(x + 2, cy + 1, 6, variant % 2 ? '#c86a3a' : '#3a7ad8');
      rect(x - 1, cy - 1, 3, 2, variant % 2 ? '#e89a5a' : '#3ac87a');
      rect(x - 9, cy + 1, 19, 1, '#ff3ad0');
    }
  }

  // ---------- ceiling lights ----------
  function light(x, ceilH) {
    const P = LOBBY_PALETTES[tier];
    if (tier === 0) {
      const off = seededRandom(x * 31 + Math.floor(time * 8))() < 0.15;
      rect(x, ceilH, 1, 6, '#222222');
      rect(x - 1, ceilH + 6, 3, 2, off ? '#5a5030' : P.light);
    } else if (tier === 1) {
      rect(x - 10, ceilH - 2, 20, 2, P.light);
    } else if (tier === 2 || tier === 4) { // chandeliers
      const sparkle = Math.sin(time * 5 + x) > 0.3 ? '#ffffff' : P.light;
      rect(x, ceilH, 1, 4, P.trim);
      rect(x - 6, ceilH + 4, 13, 1, P.trim);
      rect(x - 4, ceilH + 6, 9, 1, P.trim);
      for (const dx of [-6, -3, 0, 3, 6]) rect(x + dx, ceilH + 2, 1, 2, P.light);
      rect(x - 2, ceilH + 7, 1, 1, sparkle);
      rect(x + 2, ceilH + 7, 1, 1, sparkle);
      rect(x, ceilH + 8, 1, 1, '#ffffff');
    } else if (tier === 3) {
      rect(x - 3, ceilH - 1, 6, 1, P.light);
    } else if (tier === 5) {
      const c = Math.sin(time * 4 + x) > 0 ? '#00f0ff' : '#ff3ad0';
      rect(x - 6, ceilH + 2, 12, 1, c);
    } else { // Spirit Realm: a little gold lamp, its soft light falling on the wall below
      const glow = 0.24 + (reduced() ? 0 : 0.05 * Math.sin(time * 1.3 + x));
      ctx.globalAlpha = glow * 0.55;
      disc(x, ceilH + 6, 5, SPIRIT.gold);
      ctx.globalAlpha = glow;
      disc(x, ceilH + 5, 3, '#ffeeb8');
      ctx.globalAlpha = 1;
      rect(x, ceilH, 1, 2, SPIRIT.goldDeep);       // its rod
      rect(x - 2, ceilH + 2, 5, 1, SPIRIT.gold);   // the shade
      rect(x - 2, ceilH + 3, 5, 1, SPIRIT.goldDeep);
      rect(x - 1, ceilH + 4, 3, 1, '#fffbe8');     // the bulb
    }
  }

  // ---------- furniture standing on the floor ----------
  function floorItem(x, fy, variant, shake = null) {
    const v = variant % 3;
    if (tier === 0) {
      if (v === 0) { // crates (shake: how each one jiggles while a rat is inside; see ratShake)
        const crates = [[x - 10, fy - 10, 12, 10], [x + 3, fy - 8, 10, 8], [x - 7, fy - 18, 9, 8]];
        for (const [i, [bx, by, w, h]] of crates.entries()) {
          const [dx, dy] = shake ? shake(i) : [0, 0];
          const cx = bx + dx;
          const cy = by + dy;
          rect(cx, cy, w, h, '#3a2814');
          rect(cx + 1, cy + 1, w - 2, h - 2, '#6e4a26');
          rect(cx + 1, cy + Math.floor(h / 2), w - 2, 1, '#4a3018');
        }
      } else if (v === 1) { // puddle and rat
        rect(x - 8, fy, 16, 1, '#3c4652');
        onFloor('rat', x + 6, fy);
      } else { // tipped-over chair
        rect(x - 6, fy - 3, 12, 3, '#5a4632');
        rect(x + 4, fy - 9, 2, 7, '#5a4632');
      }
    } else if (tier === 1) {
      if (v === 0) onFloor('plant', x - 4, fy);
      else if (v === 1) { rect(x - 3, fy - 10, 7, 10, '#e4e4e0'); rect(x - 2, fy - 15, 5, 5, '#7fc4f0'); }
      else { rect(x - 10, fy - 6, 20, 2, '#8a6038'); rect(x - 9, fy - 4, 1, 4, '#5c3d22'); rect(x + 8, fy - 4, 1, 4, '#5c3d22'); }
    } else if (tier === 2) {
      if (v === 0) onFloor('palm', x - 5, fy);
      else if (v === 1) { // luggage cart
        rect(x - 8, fy - 2, 16, 1, '#d6a83c');
        rect(x - 8, fy - 18, 1, 16, '#d6a83c');
        rect(x + 7, fy - 18, 1, 16, '#d6a83c');
        rect(x - 8, fy - 19, 16, 1, '#d6a83c');
        rect(x - 6, fy - 9, 7, 7, '#3d6d99');
        rect(x + 1, fy - 12, 5, 10, '#8a3a2a');
        rect(x - 6, fy - 1, 2, 1, '#222');
        rect(x + 4, fy - 1, 2, 1, '#222');
      } else { // armchair
        rect(x - 6, fy - 12, 12, 6, '#a8202e');
        rect(x - 7, fy - 7, 14, 4, '#c8303e');
        rect(x - 6, fy - 3, 1, 3, '#d6a83c');
        rect(x + 5, fy - 3, 1, 3, '#d6a83c');
      }
    } else if (tier === 3) {
      if (v === 0) onFloor('whitePlant', x - 4, fy);
      else if (v === 1) { rect(x - 5, fy - 7, 10, 3, '#e86a4a'); rect(x - 5, fy - 12, 3, 5, '#e86a4a'); rect(x - 4, fy - 4, 1, 4, '#c4ccd4'); rect(x + 3, fy - 4, 1, 4, '#c4ccd4'); }
      else { rect(x - 10, fy - 5, 20, 2, '#c4ccd4'); rect(x - 8, fy - 3, 1, 3, '#9aa4b0'); rect(x + 7, fy - 3, 1, 3, '#9aa4b0'); }
    } else if (tier === 4) {
      if (v === 0) { // sofa
        rect(x - 12, fy - 10, 24, 5, '#1f6f6f');
        rect(x - 12, fy - 5, 24, 3, '#2a8a8a');
        rect(x - 14, fy - 8, 3, 6, '#1f6f6f');
        rect(x + 11, fy - 8, 3, 6, '#1f6f6f');
        rect(x - 11, fy - 2, 1, 2, '#f0c040');
        rect(x + 10, fy - 2, 1, 2, '#f0c040');
      } else if (v === 1) { rect(x - 5, fy - 6, 11, 6, '#3a2650'); rect(x - 5, fy - 6, 11, 1, '#f0c040'); onFloor('trophy', x - 3, fy - 6); }
      else { // grand piano
        rect(x - 10, fy - 10, 20, 5, '#0a0a0a');
        rect(x - 10, fy - 6, 14, 1, '#ffffff');
        rect(x - 9, fy - 5, 1, 5, '#0a0a0a');
        rect(x + 8, fy - 5, 1, 5, '#0a0a0a');
        rect(x + 4, fy - 15, 6, 5, '#141414');
      }
    } else if (tier === 6) { // musical things floating over the clouds, as in the ride up here
      const still = reduced();
      const bob = (speed, phase) => (still ? 0 : Math.round(Math.sin(time * speed + x + phase)));
      if (v === 0) { // a saxophone
        rect(x - 3, fy - 1, 7, 1, SPIRIT.cloudDeep);   // its shadow on the clouds
        spiritPic('sax', x - 4, fy - 19 + bob(1.3, 0));
      } else if (v === 1) { // two records, slowly turning
        rect(x - 9, fy - 1, 9, 1, SPIRIT.cloudDeep);
        rect(x + 3, fy - 1, 7, 1, SPIRIT.cloudDeep);
        const turn = still ? 0.15 : (time / 6) % 1;
        drawSpiritVinyl(rect, x - 5, fy - 11 + bob(1.1, 0), 6, turn, SPIRIT.rose);
        drawSpiritVinyl(rect, x + 7, fy - 20 + bob(1.1, 2), 5, (turn + 0.4) % 1, SPIRIT.gold);
      } else { // a song spirit, hopping now and then, with a little shadow
        const kind = ['spiritRose', 'spiritGold', 'spiritMint'][Math.abs(Math.round(x / 48)) % 3];
        const phase = (time * 0.9 + x * 0.37) % 2.4;
        const hop = still || phase > 0.5 ? 0 : Math.round(3 * Math.sin((phase / 0.5) * Math.PI));
        rect(x - 3, fy - 1, 7, 1, SPIRIT.cloudDeep);
        spiritPic(kind, x - 4, fy - 12 - hop);
      }
    } else {
      if (v === 0) onFloor('robot', x - 3, fy);
      else if (v === 1) { // hologram
        rect(x - 6, fy - 2, 12, 2, '#333366');
        ctx.globalAlpha = 0.25 + 0.15 * Math.sin(time * 8 + x);
        for (let i = 0; i < 12; i++) rect(x - Math.floor(i / 2), fy - 3 - i, 1 + Math.floor(i / 2) * 2, 1, '#00f0ff');
        ctx.globalAlpha = 1;
        sprite('note', x - 3, fy - 13 + Math.round(Math.sin(time * 2 + x)));
      } else onFloor('whitePlant', x - 4, fy);
    }
  }

  function pillar(x, ceilH, floorY) {
    const P = LOBBY_PALETTES[tier];
    const h = floorY - ceilH;
    if (tier === 0) { rect(x - 3, ceilH, 6, h, '#5a5046'); rect(x - 3, ceilH, 1, h, '#6a6056'); rect(x + 1, ceilH + h * 0.4, 2, 3, '#3a322a'); }
    else if (tier === 1) { rect(x - 2, ceilH, 4, h, P.wallDark); }
    else if (tier === 2) { rect(x - 3, ceilH, 6, h, '#e8dcc0'); rect(x - 4, ceilH, 8, 2, P.trim); rect(x - 4, floorY - 3, 8, 3, P.trim); rect(x - 1, ceilH + 2, 1, h - 5, '#d0c4a8'); }
    else if (tier === 3) { rect(x - 2, ceilH, 4, h, '#c4ccd4'); rect(x - 1, ceilH, 1, h, '#ffffff'); }
    else if (tier === 4) { rect(x - 2, ceilH, 4, h, P.trim); rect(x - 1, ceilH, 1, h, '#fff0a0'); }
    else if (tier === 5) { rect(x - 1, ceilH, 2, h, Math.sin(time * 3 + x) > 0 ? '#00f0ff' : '#5ae8ff'); }
    else { // Spirit Realm: a slim pearl column, gold at its head and foot
      const foot = floorY - 15;   // (it stands on the dado rail)
      rect(x - 2, ceilH, 4, foot - ceilH, SPIRIT_LOBBY.column);
      rect(x + 1, ceilH, 1, foot - ceilH, SPIRIT_LOBBY.columnShade);
      rect(x - 3, ceilH, 6, 2, SPIRIT.gold);
      rect(x - 3, ceilH + 2, 6, 1, SPIRIT.goldDeep);
      rect(x - 3, foot - 3, 6, 3, SPIRIT.gold);
      rect(x - 3, foot - 3, 6, 1, SPIRIT.goldDeep);
    }
  }

  // ---------- the floor ----------
  function floor(L, floorY, cx, doorW) {
    rect(0, floorY, W, H - floorY, L.floorA);
    const rnd = seededRandom(tier * 37 + 3);
    if (tier === 0 || tier === 2) { // checker tiles
      const size = tier === 0 ? 6 : 8;
      for (let y = floorY; y < H; y += size) {
        for (let x = 0; x < W; x += size) {
          if (((x + y) / size) % 2 < 1) rect(x, y, size, size, L.floorB);
          if (tier === 0 && rnd() < 0.05) rect(x + 1, y + 1, size - 2, size - 2, '#16120f'); // missing tile
        }
      }
    } else if (tier === 1) {
      for (let i = 0; i < W * (H - floorY) / 12; i++) rect(rnd() * W, floorY + rnd() * (H - floorY), 1, 1, L.floorB);
    } else if (tier === 3) {
      for (let y = floorY + 3; y < H; y += 5) rect(0, y, W, 1, L.floorB);
    } else if (tier === 4) {
      for (let x = 0; x < W; x += 12) rect(x, floorY, 1, H - floorY, '#3a2a10');
      for (let y = floorY + 8; y < H; y += 10) rect(0, y, W, 1, '#3a2a10');
    } else if (tier === 6) { // a floor of full, bright clouds: banks of it, row after row, drifting slowly
      const still = reduced();
      const P = CLOUD_ROW.period;
      for (let y = floorY - 4, row = 0; y < H; y += CLOUD_ROW.step, row++) {
        const drift = still ? 0 : (((time * 2 * (row % 2 ? 1 : -1)) % P) + P) % P;
        for (let x = drift - P; x < W; x += P) cloudRow(row % 3, Math.round(x), y);
      }
      ctx.globalAlpha = 0.38; // a path of soft gold light from the elevator
      for (let y = floorY; y < H; y++) {
        const half = doorW / 2 + 1 + (y - floorY) * 0.45;
        rect(cx - half, y, half * 2, 1, SPIRIT.gold);
      }
      ctx.globalAlpha = 1;
    } else {
      for (let x = 0; x < W; x += 14) rect(x, floorY, 1, H - floorY, '#1a1a40');
      for (let y = floorY + 10; y < H; y += 12) rect(0, y, W, 1, '#1a1a40');
      rect(0, floorY, W, 1, '#ff3ad0');
    }
    if (tier === 2 || tier === 4) { // a carpet runner from the elevator to you
      const color = tier === 2 ? '#9e1c2b' : '#4a1f6a';
      for (let y = floorY; y < H; y++) {
        const half = doorW / 2 + 2 + (y - floorY) * 0.5;
        rect(cx - half, y, half * 2, 1, color);
        rect(cx - half, y, 1, 1, '#d6a83c');
        rect(cx + half - 1, y, 1, 1, '#d6a83c');
      }
    }
  }

  // ---------- a quieter patch of carpet for the buttons ----------
  // The page's buttons stand on the carpet in front of the elevator. Busy
  // tiles make their labels hard to read, so from the top of the Play button
  // the floor fades towards a dark shade of itself (in steps, like everything else here).
  function quietCarpet(L) {
    const { from, to } = spotAt.quiet || {};
    if (from === undefined || from >= H) return;
    // (on the Spirit Realm's bright clouds, a soft lilac-grey rather than a dark shade)
    const dark = tier === 6 ? SPIRIT_LOBBY.quiet : shade(L.floorA, 0.18);
    const band = 2;
    const span = Math.max(8, to - from);
    for (let y = Math.max(0, Math.round(from)); y < H; y += band) {
      ctx.globalAlpha = QUIET_CARPET * Math.min(1, (y - from + band) / span);
      rect(0, y, W, band, dark);
    }
    ctx.globalAlpha = 1;
  }

  // ---------- the elevator, the sign and the front desk ----------
  // The frame around the doors (and, up in the Spirit Realm, its glow).
  function doorFrame(x, y, doorW, doorH) {
    const P = LOBBY_PALETTES[tier];
    if (tier === 6) { // a gentle gold glow round it, and a fine deep-gold edge so it shows on the pale wall
      ctx.globalAlpha = 0.26 + 0.06 * Math.sin(time * 2);
      rect(x - 6, y - 6, doorW + 12, doorH + 6, SPIRIT.gold);
      ctx.globalAlpha = 1;
      rect(x - 4, y - 4, doorW + 8, doorH + 4, SPIRIT.goldDeep);
    }
    rect(x - 3, y - 3, doorW + 6, doorH + 3, tier === 0 ? '#5e5142' : P.trim);
    if (tier === 5) {
      rect(x - 4, y - 4, 1, doorH + 4, P.trim);
      rect(x + doorW + 3, y - 4, 1, doorH + 4, P.trim);
    }
    if (tier === 6) { // firefly notes drifting up beside it (with reduced motion they stay put and glow)
      const still = reduced();
      for (let i = 0; i < 6; i++) {
        const sy = y + doorH - (still ? (i * 9 + 5) % doorH : (time * 8 + i * 9) % doorH);
        const sx = i % 2 ? x - 7 : x + doorW + 5;
        firefly(sx, Math.round(sy) - 2, i, 0.6 + 0.4 * Math.sin(time * 2.4 + i * 1.9));
      }
    }
  }
  // One firefly note: a tiny note in a deep colour (gold, lilac or rose by `which`)
  // with a soft glow of its pastel round it, `bright` (0 to 1) as strong as it shines.
  function firefly(x, y, which, bright = 1) {
    const deep = SPIRIT_ACCENTS[which % 3];
    const soft = [SPIRIT.gold, SPIRIT.lilac, SPIRIT.rose][which % 3];
    const a = ctx.globalAlpha;
    ctx.globalAlpha = a * 0.45 * bright;
    rect(x - 1, y, 4, 3, soft);
    rect(x, y - 1, 2, 5, soft);
    ctx.globalAlpha = a * (0.45 + 0.55 * bright);
    FIREFLY_NOTE.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === 'n') rect(x + c, y + r, 1, 1, deep); }));
    ctx.globalAlpha = a;
  }

  // The doors themselves, shut. When they open, this is drawn twice, once
  // for each half, slid apart (see elevatorDoors).
  function doorFace(x, y, doorW, doorH, cx) {
    const P = LOBBY_PALETTES[tier];
    rect(x, y, doorW, doorH, P.carHi);
    rect(cx, y, 1, doorH, P.carDark);
    if (tier === 0) {
      for (let i = 2; i < doorW; i += 3) if (i !== 11) rect(x + i, y, 1, doorH, P.carDark);
      rect(x, y + Math.floor(doorH / 2), doorW, 1, P.carDark);
      rect(x + 3, y + 5, 3, 2, '#4a2a12');
    } else if (tier === 1) {
      rect(x + 2, y + 3, doorW / 2 - 4, doorH - 6, P.car);
      rect(cx + 2, y + 3, doorW / 2 - 4, doorH - 6, P.car);
    } else if (tier === 2) {
      for (const dx of [-doorW / 4, doorW / 4]) {
        rect(cx + dx, y + doorH / 2 - 2, 1, 1, P.carDark);
        rect(cx + dx - 1, y + doorH / 2 - 1, 3, 1, P.carDark);
        rect(cx + dx, y + doorH / 2, 1, 1, P.carDark);
      }
    } else if (tier === 3) {
      rect(x + 2, y + 3, doorW / 2 - 4, doorH / 3, '#7ec8f0');
      rect(cx + 2, y + 3, doorW / 2 - 4, doorH / 3, '#7ec8f0');
    } else if (tier === 4) {
      for (let i = 0; i < 5; i++) {
        const on = Math.sin(time * 6 + i * 2) > 0.5;
        rect(x + 3 + i * (doorW - 6) / 4, y + 4 + (i % 2) * 10, 1, 1, on ? '#ffffff' : P.car);
      }
    } else if (tier === 5) {
      rect(x + 2, y + doorH / 2, doorW - 4, 1, '#ff3ad0');
    } else if (tier === 6) { // a gold note on each door
      for (const nx of [x + doorW / 4 - 3, cx + doorW / 4 - 3]) silhouette('note', Math.round(nx), y + Math.round(doorH * 0.38), SPIRIT.goldDeep);
    }
  }

  // Inside the elevator car, seen when the doors open: a lit box with a
  // handrail, darker than the doors so you can tell they've opened.
  function carInside(x, y, doorW, doorH) {
    const P = LOBBY_PALETTES[tier];
    const base = P.car;
    // (the Spirit Realm's car is soft lilac inside, lighter than the others but still darker than its pearl doors)
    const tone = tier === 6 ? ['#cfc0f2', '#c2b1ec', '#b6a4e6', '#a996e0', '#e4daf9'] : [0.45, 0.35, 0.3, 0.25, 0.6].map((k) => shade(base, k));
    rect(x, y, doorW, doorH, tone[0]);                               // back wall
    for (let px = x + 6; px < x + doorW - 5; px += 6) rect(px, y + 4, 1, doorH - 8, tone[1]); // panels
    rect(x, y, 3, doorH, tone[2]);                                   // side walls
    rect(x + doorW - 3, y, 3, doorH, tone[2]);
    rect(x, y, doorW, 2, tone[3]);                                   // ceiling
    rect(x, y + doorH - 3, doorW, 3, tone[4]);                       // the car's floor
    rect(x + 3, y + Math.round(doorH * 0.55), doorW - 6, 1, P.trim); // handrail
    const bulbOn = tier !== 0 || Math.sin(time * 23) > -0.6;        // the old car's bulb flickers
    rect(x + 5, y + 2, doorW - 10, 1, bulbOn ? '#ffffff' : '#5a5030');
    if (!bulbOn) return;
    for (let row = 0; row < doorH - 5; row++) { // light fading down from the ceiling
      ctx.globalAlpha = 0.3 * (1 - row / (doorH - 5));
      rect(x + 3, y + 3 + row, doorW - 6, 1, P.light);
    }
    ctx.globalAlpha = 1;
  }

  function elevatorDoors(cx, floorY, doorW, doorH) {
    const P = LOBBY_PALETTES[tier];
    const x = cx - doorW / 2;
    const y = floorY - doorH;
    doorFrame(x, y, doorW, doorH);
    const open = doorsOpen();
    if (open <= 0) {
      doorFace(x, y, doorW, doorH, cx);
    } else {
      carInside(x, y, doorW, doorH);
      const rider = riderT >= 0 || riderDone ? riderPlace(cx, floorY, doorW, doorH) : null;
      if (rider && rider.inside) { // still in the car: stays inside the doorway
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, doorW, doorH);
        ctx.clip();
        drawRider(rider);
        ctx.restore();
      }
      // Light from the car spills onto the lobby floor.
      ctx.globalAlpha = 0.16 * open;
      for (let row = 0; row < 10; row++) {
        const half = (doorW / 2) * open + row * 1.5;
        rect(cx - half, floorY + row, half * 2, 1, P.light);
      }
      ctx.globalAlpha = 1;
      // Each half of the door slides sideways into the wall.
      const shift = Math.round(open * doorW / 2);
      for (const dir of [-1, 1]) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, doorW, doorH);      // nothing shows outside the doorway...
        ctx.clip();
        ctx.translate(dir * shift, 0);
        ctx.beginPath();
        ctx.rect(dir < 0 ? x : cx, y, doorW / 2, doorH); // ...and each half keeps its own side
        ctx.clip();
        doorFace(x, y, doorW, doorH, cx);
        ctx.restore();
      }
    }

    // Floor display above the doors: the floor your last daily ride reached
    const digitsWidth = display.length * 4 - 1;
    const boxW = digitsWidth + 9;
    const boxX = Math.round(cx - boxW / 2);
    rect(boxX, y - 13, boxW, 9, tier === 6 ? SPIRIT.plate : '#000000');
    if (tier === 6) rect(boxX + 2, y - 10, 2, 2, Math.sin(time * 3) > 0 ? SPIRIT.gold : '#9c8ad6');
    else rect(boxX + 2, y - 10, 2, 2, Math.sin(time * 3) > 0 ? '#7fff7f' : '#224422');
    ctx.fillStyle = P.digit;
    [...display].forEach((ch, i) => {
      GLYPHS[ch].forEach((row, r) => [...row].forEach((bit, c) => {
        if (bit === '1') ctx.fillRect(boxX + 6 + i * 4 + c, y - 11 + r, 1, 1);
      }));
    });

    // Call button: click it to open or close the doors
    const pressed = time - pressedAt < 0.4;
    rect(x + doorW + 5, y + doorH / 2 - 4, 4, 8, tier === 0 ? '#5e5142' : P.trim);
    rect(x + doorW + 6, y + doorH / 2 - 2, 2, 2, pressed ? '#ffffff' : Math.sin(time * 2) > 0 ? '#ffd34d' : '#6a5a20');
    spot('button', x + doorW + 5, y + doorH / 2 - 4, 4, 8, 3);
    if (seasonHas('lights')) drawLights(rect, framePoints(x, y, doorW, doorH), tier, time, reduced());   // the season's lights, on the frame
  }

  // The season's tree: on the floor between the elevator and the desk (always
  // in view, even on the narrowest phone), short enough to stay under the call button.
  function seasonTree(cx, floorY, doorW, doorH) {
    if (!seasonHas('tree')) return;
    const h = Math.max(10, Math.min(15, Math.floor(doorH / 2) - 5));
    drawTree(rect, glow, cx + doorW / 2 + 4, floorY, tier, time, reduced(), h);
  }

  // The sign above the elevator names the lobby, e.g. GRAND HOTEL / LOBBY.
  const signLines = () => [TIERS[tier].name.toUpperCase().replace(/ LOBBY$/, ''), 'LOBBY'];
  const signSize = () => Math.max(...signLines().map(signWidth)) + 8;   // the sign's width
  function lobbySign(cx, doorTop) {
    const L = LOBBY_LOOK[tier];
    const lines = signLines();
    const width = signSize();
    const top = doorTop - 33;
    if (tier === 6) { // a pearl plaque in a gold frame, with a soft lilac shadow under it
      rect(cx - width / 2 - 1, top - 1, width + 2, 19, SPIRIT.goldDeep);
      rect(cx - width / 2, top + 18, width, 1, SPIRIT_LOBBY.columnShade);
    }
    rect(cx - width / 2, top, width, 17, L.sign);
    rect(cx - width / 2, top, width, 1, LOBBY_PALETTES[tier].trim);
    lines.forEach((line, row) => {
      const y = top + 3 + row * 7;
      signText(line, Math.round(cx - signWidth(line) / 2), y, (i) => {
        // In the condemned lobby a couple of letters have burned out.
        if (tier === 0 && row === 0 && (i === 3 || (i === 6 && Math.sin(time * 9) > 0.6))) return '#3a2a1a';
        if (tier === 0 && row === 1 && i === 2) return '#3a2a1a';
        return L.letters;
      });
    });
  }

  // ---------- each zone's surprise ----------
  // Sky Tower: a little red helicopter (only seen through the windows).
  function helicopter(hx, hy) {
    const blade = Math.floor(time * 20) % 2 ? 13 : 5;
    rect(hx + 6 - Math.floor(blade / 2), hy, blade, 1, '#2a2a2a'); // spinning rotor
    rect(hx + 6, hy + 1, 1, 1, '#2a2a2a');
    rect(hx + 2, hy + 2, 8, 4, '#d84a3a');                          // cabin
    rect(hx + 7, hy + 3, 3, 2, '#bfe6ff');                          // windscreen
    rect(hx - 6, hy + 3, 8, 1, '#d84a3a');                          // tail
    rect(hx - 7, hy + 2 + (Math.floor(time * 20) % 2), 1, 2, '#2a2a2a');
    rect(hx + 3, hy + 6, 1, 1, '#2a2a2a');
    rect(hx + 8, hy + 6, 1, 1, '#2a2a2a');
    rect(hx + 1, hy + 7, 10, 1, '#2a2a2a');                         // skids
  }

  // Condemned Lobby: a big grey rat bolting out of the crates beside the elevator.
  const RAT_RUN = { rustle: 0.5, speed: 50 };   // seconds rustling unseen, then pixels a second
  let ratCrates = null;                        // where the crates are (x), set while drawing
  const RAT = {
    body: ['.......pp..', '..ggggggggg.', 'tggggggggKgn', '..ggggggggg.'],
    legs: [['...g....g...', '.....g....g.'], ['....g....g..', '...g....g...']],
    colors: { g: '#a8a8a8', t: '#d89090', p: '#ffb0b0', K: '#ff3030', n: '#ffb0b0' },
  };
  // Drawn before the crates, so it starts hidden behind them and runs out from behind.
  function runningRat(floorY, crates) {
    const ft = featureTime();
    if (ft < RAT_RUN.rustle) return;   // still rustling about inside
    const dir = feature.dir || 1;
    const run = ft - RAT_RUN.rustle;
    const width = 12;
    const x = Math.round(crates + 2 - width / 2 + dir * run * RAT_RUN.speed);   // left edge of the rat
    const step = Math.floor(run * 14) % 2;
    const rows = [...RAT.body, RAT.legs[step][0]];
    const top = floorY - rows.length - step;
    // The sprite faces right; running left, it's mirrored.
    rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch !== '.') rect(dir > 0 ? x + c : x + width - 1 - c, top + r, 1, 1, RAT.colors[ch]); }));
    ctx.globalAlpha = 0.5; // dust kicked up behind it
    const tail = dir > 0 ? x : x + width - 1;
    if (run > 0.15) for (let i = 1; i <= 3; i++) rect(tail - dir * i * 3, floorY - 1 - ((i + step) % 2), 1, 1, '#8a7a66');
    ctx.globalAlpha = 1;
  }
  // All three crates jiggle lightly while the rat rustles inside, each a little
  // out of step with the others, settling as it bursts out. Returns null when still,
  // or a function giving crate i's nudge in pixels: [dx, dy].
  function ratShake() {
    const ft = featureTime();
    const end = RAT_RUN.rustle + 0.2;
    if (tier !== 0 || ft < 0 || ft > end) return null;
    return (i) => {
      const beat = Math.floor(ft * 14 + i * 1.7);                // each crate on its own beat
      const strength = ft > RAT_RUN.rustle ? 0.5 : 1;             // calmer once the rat is out
      const bump = (beat % 3 === 0) && strength === 1;
      if (i === 2) return [beat % 2 ? 1 : 0, bump ? -1 : 0];      // the top crate, sitting loose, hops a little
      return [(beat + i) % 4 === 0 ? (i ? 1 : -1) : 0, bump && (beat + i) % 2 ? -1 : 0];
    };
  }

  // Grand Hotel: a grand piano that plays itself, notes drifting up.
  function grandPiano(x, fy) {
    spot('feature', x - 11, fy - 20, 22, 20);
    const wood = '#140c0a';
    for (let i = 0; i < 15; i++) rect(x - 9 + i, fy - 12 - Math.floor(i * 0.5), 1, Math.floor(i * 0.5) + 1, '#2a1a14'); // the raised lid
    for (let i = 0; i < 15; i++) rect(x - 9 + i, fy - 12 - Math.floor(i * 0.5), 1, 1, '#4a3428');
    rect(x - 11, fy - 11, 22, 4, wood);                            // body
    rect(x + 8, fy - 12, 3, 1, wood);
    rect(x - 11, fy - 7, 13, 2, '#f4efe0');                        // keys
    for (const k of [1, 3, 6, 8, 10]) rect(x - 11 + k, fy - 7, 1, 1, wood);
    rect(x - 10, fy - 5, 1, 5, wood);                              // legs
    rect(x + 9, fy - 5, 1, 5, wood);
    rect(x - 1, fy - 3, 1, 3, '#d6a83c');                          // pedals
    rect(x - 9, fy - 3, 6, 1, '#7a1f2c');                          // bench
    rect(x - 9, fy - 2, 1, 2, '#5a1520');
    rect(x - 4, fy - 2, 1, 2, '#5a1520');
    const ft = featureTime();
    if (ft < 0 || ft > 5) return;
    const beat = Math.floor(ft / 0.27);
    for (let i = 0; i < 2; i++) rect(x - 11 + ((beat * 5 + i * 7) % 13), fy - 6, 1, 1, '#ffd98a'); // keys going down
    for (let i = 0; i < 7; i++) {
      const age = ft - i * 0.65;
      if (age < 0 || age > 2) continue;
      ctx.globalAlpha = 1 - age / 2;
      silhouette('note', x - 8 + (i % 3) * 6 + Math.round(2 * Math.sin(age * 3 + i)), Math.round(fy - 20 - age * 9), '#ffd98a');
    }
    ctx.globalAlpha = 1;
  }

  // Walk-up Offices: the desk phone. It rings in two pairs of bursts.
  function deskPhone(px, top) {
    spot('feature', px - 2, top - 7, 11, 7, 3);
    const ft = featureTime();
    const ringing = ft >= 0 && [[0, 0.4], [0.6, 1], [2, 2.4], [2.6, 3]].some(([a, b]) => ft >= a && ft < b);
    const jiggle = ringing ? Math.floor(time * 24) % 2 : 0;
    rect(px, top - 3, 7, 3, '#2a2a2a');
    rect(px + 2, top - 2, 3, 1, '#6a6a6a');
    rect(px - 1, top - 4 - jiggle, 9, 1, '#1a1a1a');
    rect(px - 1, top - 5 - jiggle, 2, 1, '#1a1a1a');
    rect(px + 6, top - 5 - jiggle, 2, 1, '#1a1a1a');
    if (ringing) {
      for (const [dx, dy] of [[-3, -6], [-4, -4], [9, -6], [10, -4]]) rect(px + dx, top + dy, 1, 1, '#ffe08a');
    }
  }

  // Penthouse Suites: champagne. The bottle stands on the butler's tray; when
  // it's time, the butler lifts it, a thumb on the cork, it shakes, the cork
  // flies, and the two flutes on the desk fizz and clink.
  function champagne(x, top, tray) {
    spot('feature', x + 19, top - 20, 10, 20, 1);
    const ft = featureTime();
    const shaking = ft >= 0 && ft < 0.6;
    const lifted = ft >= 0 && ft < 1.6 ? 2 : 0;
    const bx = tray.x + 4 + (shaking ? Math.floor(time * 30) % 2 : 0);
    const by = tray.y - 8 - lifted;               // the bottle's shoulders
    for (const gx of [x + 22, x + 26]) { // two flutes, on the desk
      rect(gx, top - 3, 1, 3, '#d8e8f0');
      rect(gx - 1, top - 4, 3, 1, '#d8e8f0');
      rect(gx - 1, top - 8, 3, 4, '#d8e8f0');
      rect(gx - 1, top - 7, 3, 3, '#f0d060');
    }
    rect(bx, by, 3, 8, '#1f4a2a');
    rect(bx, by, 1, 8, '#4f8a5a');
    rect(bx + 1, by - 3, 1, 3, '#1f4a2a');
    rect(bx, by + 3, 3, 2, '#f4efe0');
    if (shaking) rect(bx - 1, by - 2, 1, 2, '#f4f2ec');   // the butler's thumb on the cork
    if (ft < 0 || ft < 0.6) { rect(bx + 1, by - 4, 1, 1, '#f0c040'); return; } // the cork, still in
    const t = ft - 0.6;
    if (t < 1.4) rect(bx + 1 + t * 22, by - 4 - 45 * t + 32 * t * t, 2, 1, '#c8a060'); // cork flying
    if (t < 1) for (let i = 0; i < 6; i++) { // foam
      rect(bx + 1 + ((i * 7 + Math.floor(time * 20)) % 3) - 1, by - 5 - ((i * 5 + Math.floor(time * 30)) % 5), 1, 1, '#ffffff');
    }
    for (let i = 0; i < 10; i++) { // bubbles rising from the glasses
      const age = t - 0.2 - i * 0.22;
      if (age < 0 || age > 1.2) continue;
      rect(x + 21 + (i % 2) * 4 + (i % 3), top - 8 - age * 8, 1, 1, '#fff6c0');
    }
    if (ft > 2.3 && ft < 2.8) { // clink!
      rect(x + 24, top - 11, 1, 3, '#ffffff');
      rect(x + 23, top - 10, 3, 1, '#ffffff');
    }
  }

  // Spirit Realm: a harp standing beside the elevator, gold, 20 pixels wide and
  // 34 tall, with eight strings, longest by its pillar. Its surprise follows the
  // harp sound note for note: fifteen notes sweep up the strings, one every 75 ms,
  // each string jumping and glowing as it's plucked; then, as the high chord rings
  // from 1.2 s, the whole harp glows, and nine firefly notes rise from it.
  // With reduced motion the strings only light up, and the notes glow where they hang.
  // `x` is its middle, `fy` the floor.
  const harpNeck = (x0, fy, c) => fy - 31 + Math.round(2.5 * Math.sin(((c - 3) / 16) * Math.PI * 1.5));
  const harpBox = (x0, fy, c) => Math.round(fy - 3 - (c - 3) * (22 / 15));
  function lobbyHarp(x, fy) {
    const x0 = x - 10;
    spot('feature', x0 - 1, fy - 35, 23, 35);
    const ft = featureTime();
    const still = reduced();
    // the glow round it while the chord rings
    const ring = ft < HARP_SWEEP.ring ? 0 : Math.max(0, Math.min(1, (ft - HARP_SWEEP.ring) / 0.5) * Math.min(1, (3.5 - ft) / 1.2));
    if (ring > 0) { // a soft round glow behind it
      ctx.globalAlpha = 0.14 * ring;
      disc(x0 + 10, fy - 17, 17, SPIRIT.gold);
      ctx.globalAlpha = 0.18 * ring;
      disc(x0 + 10, fy - 17, 12, '#ffe9a8');
      ctx.globalAlpha = 1;
    }
    // the strings, behind the frame; a plucked one jumps a pixel (in its middle) and glows gold
    for (let s = 0; s < HARP_SWEEP.strings; s++) {
      const c = 4 + s * 2;
      const top = harpNeck(x0, fy, c) + 2;
      const bottom = harpBox(x0, fy, c) - 1;
      const len = bottom - top;
      if (len < 2) continue;
      const age = harpPluck(ft, s);
      const b = age < 0 ? 0 : Math.max(0, 1 - age / 0.5);   // how bright it still is
      const lit = Math.max(b, ring * 0.5);
      if (lit > 0) {
        ctx.globalAlpha = 0.5 * lit;
        rect(x0 + c - 1, top, 3, len, '#ffe9a8');
        ctx.globalAlpha = 1;
      }
      const color = b > 0.55 ? SPIRIT.goldDeep : b > 0.15 || ring > 0.6 ? '#e2b85c' : SPIRIT_LOBBY.string;
      const jump = !still && b > 0.2 ? (Math.floor(time * 30) % 2 ? 1 : -1) : 0;
      const third = Math.round(len / 3);
      rect(x0 + c, top, 1, third, color);
      rect(x0 + c + jump, top + third, 1, len - 2 * third, color);
      rect(x0 + c, bottom - third, 1, third, color);
    }
    // the frame: the pillar with its crown and foot, the curved neck, the slanting sound box
    rect(x0 + 1, fy - 31, 2, 29, SPIRIT.goldDeep);
    rect(x0 + 1, fy - 31, 1, 29, SPIRIT.gold);
    rect(x0, fy - 33, 4, 2, SPIRIT.gold);
    rect(x0 + 1, fy - 34, 2, 1, SPIRIT.goldDeep);
    rect(x0 - 1, fy - 2, 9, 2, SPIRIT.goldDeep);
    rect(x0, fy - 2, 7, 1, SPIRIT.gold);
    for (let c = 3; c <= 19; c++) {
      const ny = harpNeck(x0, fy, c);
      rect(x0 + c, ny, 1, 1, SPIRIT.goldDeep);
      rect(x0 + c, ny + 1, 1, 1, SPIRIT.gold);
    }
    for (let c = 3; c <= 18; c++) {
      const by = harpBox(x0, fy, c);
      rect(x0 + c, by, 2, 1, SPIRIT.gold);
      rect(x0 + c, by + 1, 2, 1, SPIRIT.goldDeep);
    }
    rect(x0 + 19, harpNeck(x0, fy, 19) + 1, 1, harpBox(x0, fy, 19) - harpNeck(x0, fy, 19), SPIRIT.goldDeep);
    // the firefly notes rising from it
    if (ft < 0) return;
    for (let j = 0; j < HARP_SWEEP.fireflies; j++) {
      const age = ft - (0.15 + j * 0.27);
      if (age < 0 || age > 2.2) continue;
      const bright = Math.min(1, age / 0.25) * Math.min(1, (2.2 - age) / 0.6);
      const startX = x0 + 4 + ((j * 5) % 15);
      if (still) { // they hang where they'd be halfway up, and glow and fade there
        firefly(startX, fy - 38 - (j % 3) * 4, j, bright);
      } else {
        firefly(Math.round(startX + 2 * Math.sin(age * 3 + j)), Math.round(harpNeck(x0, fy, 4 + ((j * 5) % 15)) - age * 13), j, bright);
      }
    }
  }
  // Seconds since string `s` was last plucked in the sweep (-1 if it hasn't been yet).
  function harpPluck(ft, s) {
    if (ft < 0) return -1;
    let last = -1;
    for (let i = 0; i < HARP_SWEEP.notes; i++) {
      const at = i * HARP_SWEEP.gap;
      if (at > ft) break;
      if (Math.round((i * (HARP_SWEEP.strings - 1)) / (HARP_SWEEP.notes - 1)) === s) last = ft - at;
    }
    return last;
  }

  // The Spirit Realm's guest book, open on the desk (bx: its left edge, top: the
  // desk's top), its pages glowing softly. Now and then a page turns: it lifts
  // on the right, stands up at the spine and settles on the left (not with
  // reduced motion: then the glow only breathes).
  const PAGE_TURN = 0.6;   // seconds
  function guestBook(bx, top) {
    ctx.globalAlpha = 0.35 + 0.1 * Math.sin(time * 1.7);
    rect(bx, top - 6, 9, 5, SPIRIT_LOBBY.bookGlow);
    rect(bx + 1, top - 7, 7, 1, SPIRIT_LOBBY.bookGlow);
    rect(bx - 1, top - 5, 1, 3, SPIRIT_LOBBY.bookGlow);
    rect(bx + 9, top - 5, 1, 3, SPIRIT_LOBBY.bookGlow);
    ctx.globalAlpha = 1;
    rect(bx, top - 1, 9, 1, SPIRIT_LOBBY.cover);              // the cover, under the pages
    rect(bx, top - 3, 4, 2, SPIRIT_LOBBY.page);               // the left page and the right
    rect(bx + 5, top - 3, 4, 2, SPIRIT_LOBBY.page);
    rect(bx + 4, top - 3, 1, 3, SPIRIT.goldDeep);             // the spine
    for (const [dx, dy, w] of [[1, -3, 2], [0, -2, 3], [6, -3, 2], [5, -2, 3]]) rect(bx + dx, top + dy, w, 1, SPIRIT_LOBBY.writing);
    const k = (time - pageTurnAt) / PAGE_TURN;
    if (k < 0 || k >= 1) return;
    const page = (px, py, w, h) => { rect(px, py, w, h, SPIRIT_LOBBY.page); rect(px, py + h, w, 1, SPIRIT.line); };
    if (k < 0.33) page(bx + 5, top - 4, 4, 1);            // lifting on the right
    else if (k < 0.66) { rect(bx + 4, top - 7, 1, 4, SPIRIT_LOBBY.page); rect(bx + 5, top - 7, 1, 4, SPIRIT.line); }   // upright at the spine
    else page(bx, top - 4, 4, 1);                          // settling on the left
  }

  // ---------- the front desk and its receptionist ----------
  // An idle move now and then (none with reduced motion); a click wakes them.
  function idleMoves() {
    if (idle && time - idle.start >= idle.length) idle = null;
    if (idle || time < nextIdle) return;
    const moves = IDLE_MOVES[tier];
    if (!moves.length || reduced()) { nextIdle = time + 5; return; }
    let pick = Math.random() * moves.reduce((a, m) => a + m[2], 0);
    const [name, length] = moves.find((m) => (pick -= m[2]) < 0) || moves[0];
    idle = { name, start: time, length };
    nextIdle = time + length + (tier === 0 ? 2.5 : 3.5) + Math.random() * 4;
  }
  // What the receptionist is doing this frame (shared by every kind of receptionist).
  function deskMood() {
    const still = reduced();
    const ring = time - ringAt;
    let act = idle ? idle.name : null;
    let k = idle ? (time - idle.start) / idle.length : 0;
    // The temp and the ringing desk phone: a glance at it, a pointed sip, not answering.
    const ft = tier === 1 ? featureTime() : -1;
    const glance = ft >= 0 && ((ft >= 0.1 && ft < 0.9) || (ft >= 2.1 && ft < 2.6));
    if (ft >= 1.0 && ft < 2.0 && !still) { act = 'sip'; k = (ft - 1.0) / 1.0; }
    return {
      still,
      blink: (time + blinkPhase) % 4.2 < 0.13,
      breathe: !still && Math.sin(time * Math.PI * 2 / 3.6 + blinkPhase) > 0.55,
      look: ring >= 0 && ring < 0.8,
      talk: time < talkUntil && !still && Math.floor(time * 8) % 2 === 0,
      act, k, glance,
    };
  }

  function frontDesk(x, floorY) {
    const P = LOBBY_PALETTES[tier];
    const body = ['#5a4632', '#8a6038', '#5a2a18', '#e2eaf0', '#1a0f24', '#0a0a1c', SPIRIT.lilac][tier];
    const top = ['#6a5642', '#b0845a', '#d6a83c', '#aeb9c2', '#f0c040', '#00f0ff', SPIRIT.gold][tier];
    const deskTop = floorY - 13;
    const at = x + RECEPTIONIST_AT[tier];
    const mood = deskMood();
    atDesk = true;
    // the bell first, so a click on it isn't taken for the receptionist
    spot('bell', x, deskTop - 6, 7, 6, 2);
    const hat = seasonHas('hats');
    if (tier <= 4) drawReceptionist(rect, { tier, cx: at, top: deskTop, t: time, ...mood, hat });
    if (tier === 5) { // the robot, who chirps hello now and then (and pops up when you ring)
      const ft = featureTime();
      const talking = ft >= 0 && ft < 2.4;
      const hop = talking ? 4 + (Math.floor(ft * 7) % 2) * 2 : mood.look && !mood.still ? 3 : 0; // pops up from behind the desk
      const ry = floorY - 6 - hop - SPRITES.robot.rows.length;
      sprite('robot', x + 12, ry);
      if (mood.blink) rect(x + 14, ry + 2, 3, 1, '#e8eef8');                 // its visor blinks too
      if (hat) drawRobotHat(rect, x + 12, ry);                               // (its antenna pokes out through the top)
      const antenna = talking || mood.talk || time < talkUntil ? ['#ff3ad0', '#00f0ff', '#ffd34d'][Math.floor(time * 8) % 3] : mood.breathe ? '#ff9ae8' : null;
      if (antenna) rect(x + 15, hat ? ry - 4 : ry, 1, 1, antenna);
      if (talking && time >= talkUntil) {   // its old wordless bubble (real words replace it while it speaks)
        rect(x + 19, floorY - 28, 13, 7, '#e8eef8');
        rect(x + 20, floorY - 21, 2, 1, '#e8eef8');
        rect(x + 19, floorY - 20, 1, 1, '#e8eef8');
        for (let i = 0; i < 5; i++) {
          if ((Math.floor(ft * 6) + i * 3) % 4) rect(x + 21 + i * 2, floorY - 26 + (i % 2) * 2, 1, 1, '#00a8c0');
        }
      }
    }
    if (tier === 6) { // the ghost receptionist, glowing softly against the light wall (it floats up a little when you ring)
      const gx = x + 13;
      const gy = floorY - 19 + (mood.still ? 0 : Math.round(Math.sin(time * 2))) - (mood.look && !mood.still ? 2 : 0);
      const glow = 0.5 + 0.12 * Math.sin(time * 2.2) + (time < talkUntil ? 0.15 : 0);
      ctx.globalAlpha = glow * 0.45;
      disc(gx + 3, gy + 4, 7, SPIRIT.lilac);
      ctx.globalAlpha = glow;
      disc(gx + 3, gy + 4, 5, SPIRIT_LOBBY.aura);
      ctx.globalAlpha = 1;
      outlined(SPIRIT_PICTURES.ghost, gx, gy, SPIRIT.line);   // a soft lilac outline, then the ghost
      const body = SPIRIT_PICTURES.ghost.colors.w;
      if (mood.blink) { rect(gx + 1, gy + 2, 1, 2, body); rect(gx + 5, gy + 2, 1, 2, body); }
      if (mood.talk) rect(gx + 3, gy + 5, 1, 1, SPIRIT.lilacDeep);
      if (hat) drawGhostHat(rect, gx, gy);
    }
    if (tier === 4) champagne(x, deskTop, butlerTray(at, deskTop, mood));
    rect(x, floorY - 12, 32, 12, body);
    rect(x - 1, floorY - 13, 34, 2, top);
    if (tier === 0) { rect(x + 6, floorY - 9, 4, 1, '#3a2a1a'); rect(x + 20, floorY - 6, 6, 1, '#3a2a1a'); }
    if (tier === 1) deskPhone(x + 24, deskTop);
    if (tier === 2) { // the guest book, and the brass trim
      rect(x + 22, deskTop - 2, 8, 2, '#f4efe0'); rect(x + 25, deskTop - 2, 1, 2, '#c8b890'); rect(x + 27, deskTop - 1, 1, 2, '#b42a38');
      rect(x + 2, floorY - 9, 28, 1, P.trim);
    }
    if (tier === 3) { rect(x + 24, deskTop - 7, 7, 6, '#1a1f26'); rect(x + 25, deskTop - 6, 5, 4, '#5fd0ff'); rect(x + 27, deskTop - 1, 1, 1, '#1a1f26'); }
    if (tier === 4) { rect(x + 30, deskTop - 6, 1, 6, P.trim); rect(x + 29, deskTop - 8, 3, 2, '#fff2c0'); }   // a little lamp
    if (tier === 5) rect(x + 2, floorY - 5, 28, 1, '#ff3ad0');
    if (tier === 6) { // a lilac desk with a gold top, and the glowing guest book
      rect(x, floorY - 11, 32, 1, '#e2d6ff');
      rect(x + 2, floorY - 8, 28, 1, '#b7a4f0');
      rect(x + 2, floorY - 3, 28, 1, '#b7a4f0');
      rect(x - 1, floorY - 12, 34, 1, SPIRIT.goldDeep);
      guestBook(x + 22, deskTop);
    }
    if (seasonHas('lights')) drawLights(rect, deskPoints(x, floorY), tier, time + 7, reduced());   // the season's lights along its front
    drawDeskBell(rect, { tier, x: x + 1, top: deskTop, ringing: time - ringAt >= 0 && time - ringAt < 0.35 });
    // the receptionist themselves (the robot and the ghost also set off their surprise)
    spot('desk', at - 7, deskTop - 20, 14, 20, 1);
    atDesk = false;
  }

  // ---------- the gold records ----------
  // Every perfect song hangs on the wall as a little gold record, framed in
  // this lobby's style (GOLD_FRAMES): the newest nearest the elevator, up to
  // GOLD.shown, and a "+N" plaque when there are more (or when this screen has
  // room for fewer). They hang in the open wall between the page's words above
  // (spotAt.top) and the furniture below, on a grid either side of the
  // elevator, never over its sign, frame or display, your rider, the piano /
  // harp / crates beside it, the desk and its receptionist, or a column.
  // The open wall: where a frame of w × h can hang (free), and the rows and
  // edges the gold records line up on. null if there's no room at all.
  function wallGrid(cx, floorY, doorW, doorH, bay) {
    const { size, pitch } = GOLD;
    const top = Math.max(4, Math.ceil(spotAt.top) + 3);
    const bottom = floorY - 30;                          // (the tallest furniture stays below this)
    if (bottom - top < size) return null;
    const doorTop = floorY - doorH;
    const keep = [
      { x0: cx - doorW / 2 - 10, x1: cx + doorW / 2 + 12, y0: doorTop - 16, y1: floorY },   // the elevator: its frame, display and button
      { x0: Math.min(cx - doorW / 2 - 18 - riderRoom(doorH), 11) - 15, x1: cx - doorW / 2, y0: floorY - Math.max(Math.round(doorH * 0.72), 36) - 5, y1: floorY },  // your rider and what's beside them
      { x0: cx + doorW / 2 + 10, x1: cx + doorW / 2 + 50, y0: floorY - 30, y1: floorY },   // the desk and its receptionist
    ];
    if (spotAt.sign) keep.push({ x0: cx - signSize() / 2 - 3, x1: cx + signSize() / 2 + 3, y0: doorTop - 36, y1: doorTop - 12 });   // its sign
    const columns = [];
    const ceilH = 6;
    for (let k = -Math.ceil(W / bay) - 1; k <= Math.ceil(W / bay) + 1; k++) {
      const px = cx + (k + 0.5) * bay;
      if (tier !== 3 && Math.abs(px - cx) > doorW / 2 + 14) columns.push(px);   // (the Sky Tower's are glass, not columns)
      // the pictures, windows and portholes up the wall (the tall windows of the Sky Tower and
      // the Penthouse fill the wall: the records hang in front of the glass)
      const bx = cx + k * bay;
      if (k === 0) continue;
      if (tier <= 2) keep.push({ x0: bx - 11, x1: bx + 11, y0: ceilH + 5, y1: ceilH + 21 });
      else if (tier === 5) { const cy = ceilH + Math.min(20, (floorY - ceilH) / 2); keep.push({ x0: bx - 13, x1: bx + 13, y0: cy - 13, y1: cy + 13 }); }
      else if (tier === 6) { const h = clamp(Math.round((floorY - ceilH) * 0.3), 26, 40); keep.push({ x0: bx - 14, x1: bx + 14, y0: ceilH + 8, y1: ceilH + 9 + h + 3 }); }
    }
    const free = (x, y, w = size, h = size) => x >= 1 && x + w <= W - 1 && y >= top && y + h <= bottom
      && !keep.some((b) => x < b.x1 + 1 && x + w > b.x0 - 1 && y < b.y1 && y + h > b.y0 - 1)
      && !columns.some((px) => x < px + 4 && x + w > px - 4);
    // Tidy blocks either side of the elevator: rows from about the height of
    // the doors' top up the wall (not lower: the receptionist's bubble goes
    // there), each at most GOLD.perRow across, out from the elevator; the
    // newest on the left, then the right, and so on.
    const eyeY = clamp(floorY - doorH + 4 - Math.round(size / 2), top, bottom - size);
    const rows = [];
    for (let y = eyeY; y >= top; y -= pitch) rows.push(y);
    // (on one grid, so the columns line up: a row beside the sign starts further out)
    const leftEdge = cx - doorW / 2 - 12 - size;
    const rightEdge = cx + doorW / 2 + 14;
    return { free, rows, leftEdge, rightEdge };
  }
  function goldSpots(grid) {
    if (!grid) return [];
    const { size, pitch } = GOLD;
    const { free, rows, leftEdge, rightEdge } = grid;
    const side = (dir) => {
      const list = [];
      for (const y of rows) {
        let across = 0;
        for (let i = 0; across < GOLD.perRow; i++) {
          const x = Math.round(dir < 0 ? leftEdge - i * pitch : rightEdge + i * pitch);
          if (x + size < 0 || x > W) break;
          if (free(x, y)) { list.push({ x, y }); across++; } else if (across) break;   // (side by side: none across a column)
        }
      }
      return list;
    };
    const L = side(-1);
    const Rt = side(1);
    const cells = [];
    for (let i = 0; i < Math.max(L.length, Rt.length); i++) {
      if (L[i]) cells.push(L[i]);
      if (Rt[i]) cells.push(Rt[i]);
    }
    return cells;
  }
  // Which of the cells the gold records take: all of them if they fit;
  // otherwise as many as fit, with the "+N" plaque in the last spot. `limit`:
  // the most cells they may take (no limit unless the streak plaques need room).
  // Returns { cells, shown, more: the "+N" plaque's box or null, taken: their boxes }.
  function goldPlan(cells, limit = Infinity) {
    const fits = Math.min(cells.length, GOLD.shown + 1, limit);
    const shown = gold.length <= fits && gold.length <= GOLD.shown ? gold.length : Math.max(0, Math.min(GOLD.shown, fits - 1));
    const taken = cells.slice(0, shown).map((c) => ({ x: c.x, y: c.y - 1, w: GOLD.size, h: GOLD.size + 2 }));
    let more = null;
    if (gold.length > shown && cells[shown]) {
      const w = `+${Math.min(gold.length - shown, 999)}`.length * 4 + 3;
      more = { x: cells[shown].x + Math.round((GOLD.size - w) / 2), y: cells[shown].y + 1, w, h: 7 };
      taken.push(more);
    }
    return { cells, shown, more, taken };
  }
  function goldRecords(plan) {
    const { cells, shown } = plan;
    const F = GOLD_FRAMES[tier];
    goldShown = shown;
    for (let i = 0; i < shown; i++) {
      const c = cells[i];
      const y = c.y + (tier === 0 && i % 2 ? 1 : 0);   // (the Condemned Lobby's hang a bit crooked)
      goldRecord(c.x, y, F, gold[i], goldGlint.which === i ? time - goldGlint.at : -1);
      spot(`gold${i}`, c.x, y, GOLD.size, GOLD.size, 1, true);   // (in front of a window behind it)
    }
    if (plan.more) goldPlaque(cells[shown], F, gold.length - shown);
  }

  // ---------- the streak plaques ----------
  // Each in turn takes the first free stretch of wall along the records' rows
  // (2 pixels clear of the gold records, each other and the receptionist's
  // head): the right of the elevator first, then the left, outwards.
  // Returns their boxes (fewer than asked for if the wall is full).
  function plaquePlan(grid, taken, head) {
    const boxes = [];
    const clear = (b) => ![...taken, ...boxes, head].some((t) => b.x < t.x + t.w + 2 && b.x + b.w + 2 > t.x && b.y - 1 < t.y + t.h + 2 && b.y + b.h + 2 > t.y);
    for (const days of plaqueDays) {
      const w = plaqueWidth(days);
      let at = null;
      for (const y of grid.rows) {
        for (const dir of [1, -1]) {
          for (let i = 0; i < 400 && !at; i++) {
            const x = dir > 0 ? grid.rightEdge + i : grid.leftEdge + GOLD.size - w - i;
            if (x < 1 || x + w > W - 1) break;
            const box = { x, y, w, h: PLAQUE.h, days };
            if (grid.free(x, y - 1, w, PLAQUE.h + 1) && clear(box)) at = box;   // (and its nail)
          }
          if (at) break;
        }
        if (at) break;
      }
      if (at) boxes.push(at);
    }
    return boxes;
  }
  // The gold records and the streak plaques on the wall. The records hang as
  // they always do; if the plaques then find no room (a narrow phone with a
  // full wall), the records give up one spot at a time (folding into their
  // "+N" count) until the plaques fit, or there are no records left to fold.
  function wallFrames(cx, floorY, doorW, doorH, bay) {
    const grid = wallGrid(cx, floorY, doorW, doorH, bay);
    placed.plaques = [];
    if (!grid) { goldShown = 0; return; }
    const cells = gold.length ? goldSpots(grid) : [];
    const deskX = cx + doorW / 2 + 14;
    const hat = seasonHas('hats') ? HAT_RISE : 0;
    const headTop = floorY - 13 - (tier === 5 ? 12 : tier === 6 ? 10 : 18) - hat;
    const head = { x: deskX + RECEPTIONIST_AT[tier] - 7, y: headTop, w: 14, h: floorY - 13 - headTop };
    let plan = goldPlan(cells);
    let boxes = plaqueDays.length ? plaquePlan(grid, plan.taken, head) : [];
    while (boxes.length < plaqueDays.length && plan.shown > 0) {
      plan = goldPlan(cells, plan.shown + (plan.more ? 1 : 0) - 1);
      boxes = plaquePlan(grid, plan.taken, head);
    }
    if (gold.length) goldRecords(plan);
    else goldShown = 0;
    const F = GOLD_FRAMES[tier];
    for (const box of boxes) {
      streakPlaque(box, F, box.days);
      placed.plaques.push({ ...box, y: box.y - 1, h: PLAQUE.h + 1 });
    }
  }
  function streakPlaque(b, F, days) {
    const label = String(days);
    rect(b.x + Math.floor(b.w / 2), b.y - 1, 1, 1, F.edge);   // the nail
    rect(b.x, b.y, b.w, PLAQUE.h, F.frame);
    rect(b.x + 1, b.y + 1, b.w - 2, PLAQUE.h - 2, F.back);
    for (const [dx, dy] of [[0, 0], [b.w - 1, 0], [0, PLAQUE.h - 1], [b.w - 1, PLAQUE.h - 1]]) rect(b.x + dx, b.y + dy, 1, 1, F.edge);
    PLAQUE.flame.forEach((row, r) => [...row].forEach((bit, k) => { if (bit === '1') rect(b.x + 2 + k, b.y + 2 + r, 1, 1, PLAQUE_FLAME[tier]); }));
    [...label].forEach((ch, i) => GLYPHS[ch].forEach((row, r) => [...row].forEach((bit, k) => {
      if (bit === '1') rect(b.x + 6 + i * 4 + k, b.y + 2 + r, 1, 1, F.text);
    })));
  }

  // ---------- the record crate ----------
  // On the floor just right of the desk if there's room (clear of the
  // furniture further along); on a narrow screen, against the desk's front at
  // its right end, below the desk top, so the bell and the receptionist stay
  // clear. Nowhere to stand: not drawn.
  function cratePlace(deskX, floorY, items) {
    const h = CRATE.h + 3;   // (with its sleeves)
    const clearOf = (x) => items.every((bx) => Math.abs(bx - (x + CRATE.w / 2)) >= 15 + CRATE.w / 2);
    let x = deskX + 35;
    if (x + CRATE.w <= W - 1 && clearOf(x)) return { x, y: floorY - h, w: CRATE.w, h, against: false };
    x = Math.min(deskX + 31 - CRATE.w, W - 1 - CRATE.w);
    if (x >= deskX + 10) return { x, y: floorY - h, w: CRATE.w, h, against: true };
    return null;
  }
  function recordCrate(b, floorY) {
    const L = CRATE_LOOK[tier];
    const n = CRATE.sleeves.filter((at) => crateCount >= at).length;
    const top = floorY - CRATE.h;
    // the sleeves standing in it, poking out of the top (behind its front)
    for (let i = 0; i < n; i++) {
      const sh = i % 2 ? 2 : 3;
      rect(b.x + 1 + i * 2 + (4 - n), top - sh, 2, sh + 1, CRATE_SLEEVES[tier][i % 4]);
      rect(b.x + 1 + i * 2 + (4 - n), top - sh, 1, 1, '#f4ecd8');   // a pale corner of the record inside
    }
    rect(b.x, top, CRATE.w, CRATE.h, L.side);
    rect(b.x + 1, top + 1, CRATE.w - 2, CRATE.h - 2, L.face);
    rect(b.x + 1, top + Math.floor(CRATE.h / 2), CRATE.w - 2, 1, L.slat);
    if (L.holes) for (let hx = b.x + 2; hx < b.x + CRATE.w - 2; hx += 2) { rect(hx, top + 2, 1, 1, L.holes); rect(hx, top + 5, 1, 1, L.holes); }
    if (tier === 0) { rect(b.x + 3, top + 1, 1, CRATE.h - 2, L.slat); rect(b.x + CRATE.w - 1, top + 2, 1, 1, '#1a120a'); }   // a board, and a broken corner
    if (L.trim) for (const [dx, dy] of [[0, 0], [CRATE.w - 1, 0], [0, CRATE.h - 1], [CRATE.w - 1, CRATE.h - 1]]) rect(b.x + dx, top + dy, 1, 1, L.trim);
    if (tier === 5 || L.rim) { rect(b.x, top, CRATE.w, 1, L.trim); }   // a neon (or gold) top edge
    if (tier === 6) { rect(b.x, top, CRATE.w, 1, L.trim); rect(b.x + 2, floorY, CRATE.w - 4, 1, SPIRIT.cloudDeep); }   // a gold rim, its shadow on the clouds
    spot('crate', b.x, b.y, b.w, b.h, 2, true);
  }
  function goldRecord(x, y, F, entry, glint) {
    const S = GOLD.size;
    rect(x + 4, y - 1, 1, 1, F.edge);                     // the nail it hangs from
    rect(x, y, S, S, F.frame);
    rect(x + 1, y + 1, S - 2, S - 2, F.back);
    for (const [dx, dy] of [[0, 0], [S - 1, 0], [0, S - 1], [S - 1, S - 1]]) rect(x + dx, y + dy, 1, 1, F.edge);
    // the record: gold, a groove round it, its label (a Daily's red, an Unlimited's blue)
    disc(x + 4, y + 4, 3, SPIRIT.record);
    for (const [dx, dy] of [[2, 4], [6, 4], [4, 2], [4, 6]]) rect(x + dx, y + dy, 1, 1, SPIRIT.groove);
    rect(x + 4, y + 4, 1, 1, GOLD_LABEL[entry.mode] || GOLD_LABEL.unlimited);
    rect(x + 3, y + 2, 1, 1, SPIRIT.glint);
    if (glint >= 0 && glint < 0.7) { // clicked: a sparkle (with reduced motion it just shines brighter)
      const k = 1 - glint / 0.7;
      ctx.globalAlpha = k;
      if (reduced()) rect(x + 1, y + 1, S - 2, S - 2, '#fff6d8');
      else {
        const r = 1 + Math.round(glint * 4);
        rect(x + 6, y + 2 - r, 1, 2 * r + 1, '#ffffff');
        rect(x + 6 - r, y + 2, 2 * r + 1, 1, '#ffffff');
      }
      ctx.globalAlpha = 1;
    }
  }
  function goldPlaque(c, F, count) {
    const label = `+${Math.min(count, 999)}`;
    const w = label.length * 4 + 3;
    const x = c.x + Math.round((GOLD.size - w) / 2);
    rect(x, c.y + 1, w, 7, F.frame);
    rect(x + 1, c.y + 2, w - 2, 5, F.back);
    [...label].forEach((ch, i) => {
      const glyph = ch === '+' ? PLUS_GLYPH : GLYPHS[ch];
      glyph.forEach((row, r) => [...row].forEach((bit, k) => { if (bit === '1') rect(x + 2 + i * 4 + k, c.y + 2 + r, 1, 1, F.text); }));
    });
    spot('goldMore', x, c.y + 1, w, 7, 1, true);
  }

  // ---------- your rider ----------
  // Where they are and what they're doing, from how long they've been getting out.
  function riderPlace(cx, floorY, doorW, doorH) {
    const h = Math.round(doorH * 0.72);
    const insideY = floorY - 2;            // standing on the car's floor
    const outY = floorY + 1;               // a step forward, onto the lobby floor
    // They end up facing us, upright, shoulder just touching the elevator's frame.
    const wallX = cx - doorW / 2 - 3 - avatarFrontReach(h);
    const t = riderT;
    const leaning = (settle) => ({ h, x: wallX, foot: outY, pose: 'lean', settle, inside: false });
    if (riderDone) return leaning(1);
    if (t < RIDER_OUT.wait) return { h, x: cx, foot: insideY, pose: 'stand', inside: true };
    const stepT = t - RIDER_OUT.wait;
    if (stepT < RIDER_OUT.step) {      // a step forward out of the car, facing us
      return { h, x: cx, foot: Math.round(insideY + (outY - insideY) * (stepT / RIDER_OUT.step)), pose: 'walk', inside: stepT < RIDER_OUT.step / 2 };
    }
    const turnT = stepT - RIDER_OUT.step;
    if (turnT < RIDER_OUT.turn) return { h, x: cx, foot: outY, pose: 'stand', inside: false };   // a beat to turn
    // Then off to the left in side view. Whole strides, so they arrive with their feet together.
    const dist = cx - wallX;
    const stride = avatarStride(h);
    const cycles = Math.max(1, Math.round(dist / stride));
    const walkT = turnT - RIDER_OUT.turn;
    const walked = walkT * RIDER_OUT.speed;
    if (walked < dist) {
      return { h, x: Math.round(cx - walked), foot: outY, pose: 'walk', facing: 'left', phase: (walked / dist) * cycles * Math.PI * 2, inside: false };
    }
    // At the wall they turn back round to face us, slowly (a three-quarter turn, then front), and lean.
    const arrived = walkT - dist / RIDER_OUT.speed;
    const at = { h, x: wallX, foot: outY, pose: 'stand', inside: false };
    if (arrived < RIDER_OUT.quarter) return { ...at, facing: 'left', quarter: true };
    const settleT = arrived - RIDER_OUT.quarter;
    if (settleT < RIDER_OUT.front) return at;
    const k = (settleT - RIDER_OUT.front) / RIDER_OUT.settle;
    if (k >= 1) { riderDone = true; return leaning(1); }
    return leaning(k);
  }
  // How much room to leave beside the elevator for them to lean.
  const riderRoom = (doorH) => Math.round(doorH * 0.72 * 0.45) + 2;

  function drawRider(place) {
    drawAvatar(rect, { kind: riderKind, x: place.x, foot: place.foot, h: place.h, pose: place.pose, facing: place.facing, phase: place.phase, quarter: place.quarter, settle: place.settle, t: time });
  }

  // Where the elevator stands, in game pixels: its middle, the floor line, and the doors' size.
  function geometry() {
    const cx = Math.round(spotAt.cx);
    const floorY = clamp(Math.round(spotAt.floorY), 20, H - 8);
    const doorH = spotAt.doorH;
    return { cx, floorY, doorH, doorW: Math.round((doorH * 0.7) / 2) * 2 };
  }

  // ---------- the whole scene ----------
  function draw() {
    spots = [];
    placed = {};
    const P = LOBBY_PALETTES[tier];
    const L = LOBBY_LOOK[tier];
    const { cx, floorY, doorH, doorW } = geometry();
    const ceilH = 6;
    const bay = 48;
    const keepClearL = cx - doorW / 2 - 34 - riderRoom(doorH);
    const keepClearR = cx + doorW / 2 + 52;

    const reach = Math.ceil(W / bay) + 1;
    const decorate = () => {
      for (let k = -reach; k <= reach; k++) {
        const bx = cx + k * bay;
        // Wall decorations can sit right beside the elevator; only the doors need clear wall.
        if (k !== 0) wallFeature(bx, ceilH, floorY, Math.abs(k));
        const px = cx + (k + 0.5) * bay;
        if (Math.abs(px - cx) > doorW / 2 + 14) pillar(px, ceilH, floorY);
      }
    };
    if (tier === 6) {
      // The Spirit Realm: the wall, then the staff flowing across it, then the
      // windows' frames and the columns in front (both kept as pictures), then
      // what's seen through the windows.
      const key = [W, H, floorY, ceilH, cx, doorW].join();
      still('wall', `6,${key}`, 0, floorY, () => wall(P, L, floorY, ceilH));
      spiritStaff(floorY, ceilH);
      still('wallFront', `6,${key}`, 0, floorY, decorate);
      for (let k = -reach; k <= reach; k++) if (k !== 0) spiritWindowView(cx + k * bay, ceilH, floorY, Math.abs(k));
    } else {
      if (tier <= 4) still('wall', [tier, W, H, floorY, ceilH].join(), 0, floorY, () => wall(P, L, floorY, ceilH)); // (5 twinkles)
      else wall(P, L, floorY, ceilH);
      decorate();
    }
    rect(0, 0, W, ceilH, L.ceiling);
    if (tier === 6) { rect(0, ceilH - 2, W, 1, SPIRIT.gold); rect(0, ceilH - 1, W, 1, SPIRIT.goldDeep); }
    if (tier === 1) for (let x = 0; x < W; x += 12) rect(x, 0, 1, ceilH, '#c8c2b0');
    if (tier === 0) rect(0, 3, W, 2, '#3a3530'); // an exposed pipe
    for (let k = -reach; k <= reach; k++) if (k !== 0) light(cx + k * bay, ceilH);
    if (gold.length || plaqueDays.length) wallFrames(cx, floorY, doorW, doorH, bay);
    else placed.plaques = [];

    if (tier !== 6) still('floor', [tier, W, H, floorY, cx, doorW].join(), floorY, H, () => floor(L, floorY, cx, doorW)); // (6 drifts)
    else floor(L, floorY, cx, doorW);
    quietCarpet(L);
    const items = [];   // the furniture's middles (the crate keeps clear of them)
    for (let k = -reach; k <= reach; k++) {
      const bx = cx + k * bay;
      if (k !== 0 && (bx < keepClearL - 16 || bx > keepClearR + 16)) { floorItem(bx, floorY, Math.abs(k) + (k < 0 ? 1 : 0)); items.push(bx); }
    }

    elevatorDoors(cx, floorY, doorW, doorH);
    seasonTree(cx, floorY, doorW, doorH);
    if (spotAt.sign) lobbySign(cx, floorY - doorH);
    // Something beside the elevator: in the Grand Hotel, the piano.
    // (moved out a little to leave room for your rider to lean on the wall)
    const beside = cx - doorW / 2 - 18 - riderRoom(doorH);
    if (tier === 0) { ratCrates = beside; runningRat(floorY, beside); }   // behind the crates it hides in
    if (tier === 2) grandPiano(beside, floorY);
    else if (tier === 6) lobbyHarp(Math.max(beside, 11), floorY);   // (on a narrow phone it moves in a little to stay in view)
    else floorItem(beside, floorY, tier >= 5 ? 1 : 0, tier === 0 ? ratShake() : null);
    if (tier === 0) spot('feature', beside - 10, floorY - 18, 23, 18); // the rat hides in these crates
    frontDesk(cx + doorW / 2 + 14, floorY);
    const deskX = cx + doorW / 2 + 14;
    const crate = crateCount === null ? null : cratePlace(deskX, floorY, items);
    if (crate) recordCrate(crate, floorY);
    let rider = null;
    if (riderT >= 0 || riderDone) {
      rider = riderPlace(cx, floorY, doorW, doorH);
      if (!rider.inside) drawRider(rider);
    }
    // where things stand, for checks (game pixels)
    const doorTop = floorY - doorH;
    Object.assign(placed, {
      W, H, crate,
      gold: spots.filter((sp) => sp.name.startsWith('gold')).map(({ x, y, w, h }) => ({ x, y, w, h })),
      desk: { x: deskX - 1, y: floorY - 13, w: 34, h: 13 },
      bell: { x: deskX, y: floorY - 13 - 5, w: 6, h: 5 },
      receptionist: (() => { const top = floorY - 13 - (tier === 5 ? 12 : tier === 6 ? 10 : 18) - (seasonHas('hats') ? HAT_RISE : 0); return { x: deskX + RECEPTIONIST_AT[tier] - 7, y: top, w: 14, h: floorY - 13 - top }; })(),
      elevator: { x: cx - doorW / 2 - 4, y: doorTop - 14, w: doorW + 14, h: doorH + 14 },
      sign: spotAt.sign ? { x: cx - signSize() / 2 - 1, y: doorTop - 34, w: signSize() + 2, h: 20 } : null,
      rider: rider && !rider.inside ? { x: rider.x - avatarBackReach(rider.h) - 1, y: rider.foot - rider.h, w: avatarBackReach(rider.h) + avatarFrontReach(rider.h) + 2, h: rider.h } : null,
      furniture: [...items, beside].map((bx) => ({ x: bx - 14, y: floorY - 20, w: 28, h: 20 })),
      tree: seasonHas('tree') ? { x: cx + doorW / 2 + 4, y: floorY - 15, w: 9, h: 15 } : null,
    });
  }

  // Sounds and surprises that are due between the last frame and this one.
  function events(before) {
    if (time >= openAt) {
      openAt = Infinity;
      doorGoal = 1;
      sound('doorOpen');
    }
    // Your rider waits for the doors to be fully open, then gets out.
    if (!riderDone && riderT >= 0 && (doorPos >= 1 || riderT > RIDER_OUT.wait)) riderT += time - before;
    const step = (time - before) / LOBBY_DOORS.slide;
    doorPos = doorGoal ? Math.min(1, doorPos + step) : Math.max(0, doorPos - step);
    if (feature && time - feature.start > feature.length) feature = null;
    if (!feature && time >= nextFeature) startFeature();
    idleMoves();
    // the Spirit Realm's guest book: a page turns now and then (not with reduced motion)
    if (tier === 6 && time >= nextPageTurn) {
      if (!reduced()) pageTurnAt = time;
      nextPageTurn = time + 6 + Math.random() * 6;
    }
  }

  // ~12 frames a second is plenty for 8-bit, but moving doors and
  // surprises get ~25 so they glide instead of jumping. Between drawings the
  // loop sleeps (createFrameLoop in elevator.js) instead of waking every frame.
  const busy = () => feature || openAt !== Infinity || doorPos !== doorGoal || (riderT >= 0 && !riderDone)
    || idle || time < talkUntil || time - ringAt < 1 || time - pageTurnAt < PAGE_TURN || time - goldGlint.at < 0.7;
  function frame(now) {
    if (!running) return 0;
    if (now - lastFrame > (busy() ? 38 : 80)) {
      const before = time;
      time += Math.min(0.2, (now - lastFrame) / 1000);
      lastFrame = now;
      events(before);
      if (W && H) draw();
    }
    return (busy() ? 38 : 80) - (now - lastFrame);
  }
  const loop = createFrameLoop(frame);

  return {
    // cssWidth/cssHeight: size of the area to cover. scale: CSS pixels per game
    // pixel. where: the elevator's spot, in CSS pixels: { cx: its middle,
    // floorY: where the floor starts, doorH: door height in game pixels,
    // sign: whether the zone's sign fits above it, quiet: where the buttons
    // stand, { from, to } } (see chooseLobbyFit and quietCarpet).
    layout(cssWidth, cssHeight, scale, where) {
      pixel = scale;
      W = Math.ceil(cssWidth / scale);
      H = Math.ceil(cssHeight / scale);
      canvas.width = W;
      canvas.height = H;
      canvas.style.width = `${W * scale}px`;
      canvas.style.height = `${H * scale}px`;
      // where.quiet (optional): the CSS-pixel rows where the buttons start and where they end
      const quiet = where.quiet ? { from: where.quiet.from / scale, to: where.quiet.to / scale } : null;
      // where.top (optional): the CSS-pixel row where the page's words above the elevator end (the gold records hang below it)
      spotAt = { cx: where.cx / scale, floorY: where.floorY / scale, doorH: where.doorH, sign: where.sign !== false, quiet, top: where.top === undefined ? 0 : where.top / scale };
      flakeSets.clear();
      draw();
    },
    setTier(t) { tier = t; if (W && H) draw(); },
    // The streak plaques earned (see records.js): [7, 30, 100], or [].
    setPlaques(list) { plaqueDays = Array.isArray(list) ? list.filter((d) => [7, 30, 100].includes(d)).sort((a, b) => a - b) : []; if (W && H) draw(); },
    // How many songs are in the record crate (null: this lobby has no crate, as at the end of a ride).
    setCrate(count) { crateCount = count === null || count === undefined ? null : Math.max(0, count | 0); if (W && H) draw(); },
    // Where things stand right now, in game pixels (for checks): the crate, the
    // plaques, the gold records, the desk, its bell and receptionist, the
    // elevator and its sign, your rider, the furniture and the season's tree.
    places() { return JSON.parse(JSON.stringify(placed)); },
    // The gold records to hang, newest first (see gold.js): [{ title, artist, mode, … }].
    setGold(list) { gold = Array.isArray(list) ? list.slice() : []; goldGlint = { which: null, at: -10 }; if (W && H) draw(); },
    // Where they hang right now, for checks: [{ x, y, w, h, name }] in game pixels.
    goldPlaces() { return spots.filter((sp) => sp.name.startsWith('gold')).map(({ x, y, w, h, name }) => ({ x, y, w, h, name })); },
    // Which rider steps out: 'male' or 'female' (see AVATAR_LOOKS).
    setRider(kind) { riderKind = kind; if (W && H) draw(); },
    // Is your rider leaning on the wall yet? (for tests)
    riderSettled() { return riderDone; },
    // Text for the floor display above the elevator: digits or "G".
    setDisplay(text) { display = String(text); if (W && H) draw(); },
    start() {
      if (running) return;
      running = true;
      lastFrame = performance.now();
      loop.start();
    },
    stop() { running = false; loop.stop(); },
    // What's clickable at this point (in game pixels): "button", "feature" or null.
    hotspotAt(x, y) {
      const inside = (sp) => x >= sp.x && x < sp.x + sp.w && y >= sp.y && y < sp.y + sp.h;
      const hit = spots.find((sp) => sp.front && inside(sp)) || spots.find(inside);
      return hit ? hit.name : null;
    },
    // A click at this point. Returns true if it hit something.
    poke(x, y) {
      const what = this.hotspotAt(x, y);
      if (what === 'button') {
        this.toggleDoors();
      } else if (what === 'feature' && !feature) {
        startFeature();
      } else if (what === 'bell' || what === 'desk') {
        this.ring(what);
      } else if (what === 'crate') {   // the record crate: your records open at the crate
        sound('goldTap');
        if (onCrate) onCrate(crateCount);
      } else if (what && what.startsWith('gold')) {   // a gold record (or the plaque): the receptionist says which
        const which = what === 'goldMore' ? 'more' : Number(what.slice(4));
        goldGlint = { which, at: time };
        sound('goldTap');
        if (onGold) onGold(which, which === 'more' ? gold.length - goldShown : gold[which]);
      }
      if (what && W && H) draw();
      loop.wake(); // (a surprise may have started: it runs at the faster pace)
      return Boolean(what);
    },
    // The desk bell: rung by a click on it or on the receptionist. It dings,
    // they look up (waking from any doze), and onTalk() is told so they can
    // answer. Clicks closer together than DESK_RING_GAP are ignored.
    // Returns true if it rang.
    ring(what = 'bell') {
      if (time - ringAt < DESK_RING_GAP) return false;
      ringAt = time;
      idle = null;
      nextIdle = time + 4;
      sound('bell');
      if (what === 'desk' && (tier === 5 || tier === 6) && !feature) startFeature();   // the robot chirps, the ghost's harp plays
      if (onTalk) onTalk(what);
      if (W && H) draw();
      loop.wake();
      return true;
    },
    // They're speaking for this many seconds (their mouth moves; the robot's
    // wordless bubble gives way to the real one).
    say(seconds) {
      talkUntil = time + seconds;
      loop.wake();
    },
    // Where the receptionist's head is, in game pixels: { x: its middle, y: its top }.
    receptionistAt() {
      const { cx, floorY, doorW } = geometry();
      const x = cx + doorW / 2 + 14;
      const hat = seasonHas('hats') ? HAT_RISE : 0;   // (a winter hat stands above the head)
      return { x: x + RECEPTIONIST_AT[tier], y: floorY - 13 - (tier === 5 ? 6 : tier === 6 ? 8 : 18) - hat };
    },
    // Open the doors if they're shut, shut them if they're open
    // (the call button and the UPBEAT logo both do this).
    toggleDoors() {
      pressedAt = time;
      if (doorsOpenOrOpening()) closeDoors();
      else openDoors();
      if (W && H) draw();
      loop.wake();
    },
    // You've just walked in: the elevator arrives with a ding and its doors
    // open and stay open. The zone's first surprise comes soon after.
    // { riderOut: true }: your rider is already out, leaning on the wall
    // (the end of a ride, with reduced motion).
    arrive({ riderOut = false } = {}) {
      riderT = riderOut ? -1 : 0;   // they'll step out once the doors are open
      riderDone = riderOut;
      doorPos = 0;
      doorGoal = 0;
      feature = null;
      nextFeature = time + 3.5;
      talkUntil = -10;
      idle = null;
      nextIdle = time + 5 + Math.random() * 3;
      openDoors();
      if (W && H) draw();
      loop.wake();
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { chooseLobbyFit, LOBBY_ABOVE_DOORS };
}
