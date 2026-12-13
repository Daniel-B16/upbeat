/*
 * elevator.js — draws the 8-bit building and moves the elevator car.
 *
 * The canvas is small, a couple of hundred "game pixels" across, and CSS
 * stretches it with `image-rendering: pixelated` for the chunky 8-bit look.
 * game.js picks its size to fill the screen (see resize() below); wider
 * screens simply show wider rooms with more furniture.
 * Everything is drawn with plain rectangles: no image files.
 *
 * How to use it (game.js does this):
 *   const elevator = createElevator(canvas, { onPass(floor) {}, onArrive(floor) {}, onDoors(opening) {} });
 *   elevator.goTo(12);   // close the doors, glide up to floor 12, open them again
 *   elevator.onceSettled(fn); // call fn when it has stopped and the doors are open
 *   elevator.closeDoors(fn);  // shut the doors where it stands and hold them shut; fn runs once they're shut
 *   elevator.openDoors(fn);   // let them open again (fn runs once they're open); a move still closes them first
 *   elevator.doorsShut();     // true once they're fully shut
 *   elevator.setMusic(true);  // the car's speakers send out music notes
 *   elevator.reset();    // back to the ground floor
 *
 * While the car is standing still its doors are open, so you can see inside:
 * a lit cabin with a speaker on each side, unless closeDoors() is holding them shut.
 */

// One colour palette per zone of the building (see TIERS in config.js).
const PALETTES = [
  { // 0 Condemned Lobby — grimy, rusty
    wall: '#4a4036', wallDark: '#3b322a', trim: '#5e5142', floor: '#2a221c', floorTop: '#5a4a3a',
    shaft: '#16120f', rail: '#3a2f26', light: '#d8c070', car: '#7a4b2a', carDark: '#4d2d17',
    carHi: '#9a6a3f', cable: '#5b4a3a', digit: '#d08a2a' },
  { // 1 Walk-up Offices — beige and fluorescent
    wall: '#cbbd94', wallDark: '#b0a27a', trim: '#8a7b5c', floor: '#6a6a66', floorTop: '#8c8c86',
    shaft: '#24211c', rail: '#4a4438', light: '#f4f4e8', car: '#8a6038', carDark: '#5c3d22',
    carHi: '#b0845a', cable: '#6a6a6a', digit: '#ffb43a' },
  { // 2 Grand Hotel — burgundy and brass
    wall: '#7a1f2c', wallDark: '#651824', trim: '#d6a83c', floor: '#9e1c2b', floorTop: '#d6a83c',
    shaft: '#1c0a0d', rail: '#5a3a1c', light: '#ffd98a', car: '#c99a36', carDark: '#8a6420',
    carHi: '#f0cf6a', cable: '#8a8a8a', digit: '#ffe08a' },
  { // 3 Sky Tower — glass and chrome
    wall: '#2f4c6c', wallDark: '#263f5a', trim: '#c4ccd4', floor: '#3a404a', floorTop: '#9aa4b0',
    shaft: '#0c141c', rail: '#56606c', light: '#e8f6ff', car: '#aeb9c2', carDark: '#6d7a86',
    carHi: '#e2eaf0', cable: '#9aa4b0', digit: '#5fd0ff' },
  { // 4 Penthouse Suites — purple and gold
    wall: '#2b1b3d', wallDark: '#22152f', trim: '#f0c040', floor: '#1b1025', floorTop: '#f0c040',
    shaft: '#08040c', rail: '#4a3a1a', light: '#fff2c0', car: '#e6b42c', carDark: '#a07818',
    carHi: '#fff0a0', cable: '#c0a050', digit: '#ffd34d' },
  { // 5 Orbital Deck — space and neon
    wall: '#05050f', wallDark: '#0a0a1c', trim: '#00f0ff', floor: '#101024', floorTop: '#ff3ad0',
    shaft: '#000000', rail: '#1a1a40', light: '#00f0ff', car: '#e8eef8', carDark: '#7a88a8',
    carHi: '#ffffff', cable: '#00f0ff', digit: '#ff3ad0' },
  { // 6 Spirit Realm — open sky, pastel light, made of music (the rest of its look is in spirit.js)
    wall: '#e9defc', wallDark: '#cdb8ff', trim: '#ffd66b', floor: '#fffaf3', floorTop: '#fffaf3',
    shaft: '#fff8ec', rail: '#e2c06a', light: '#ffd66b', car: '#fff8ec', carDark: '#d8ae58',
    carHi: '#fff2d6', cable: '#d2b162', digit: '#fff4d6' },
];

// A tiny 3×5 pixel font for floor numbers.
const GLYPHS = {
  0: ['111', '101', '101', '101', '111'], 1: ['010', '110', '010', '010', '111'],
  2: ['111', '001', '111', '100', '111'], 3: ['111', '001', '111', '001', '111'],
  4: ['101', '101', '111', '001', '001'], 5: ['111', '100', '111', '001', '111'],
  6: ['111', '100', '111', '101', '111'], 7: ['111', '001', '010', '010', '010'],
  8: ['111', '101', '111', '101', '111'], 9: ['111', '101', '111', '001', '111'],
  G: ['111', '100', '101', '101', '111'],
};

// Little pixel-art sprites. Each letter is a colour; "." is see-through.
const SPRITES = {
  plant: {
    rows: ['..g..g..', '.gGg.Gg.', 'gG.gGg.g', '.g.GG.g.', '..gGGg..', '...GG...',
      '..pppp..', '..PPPP..', '..pppp..', '..pppp..', '...pp...'],
    colors: { g: '#2f7a3a', G: '#5cc15e', p: '#9a5523', P: '#c97a3a' },
  },
  whitePlant: {
    rows: ['..g..g..', '.gGg.Gg.', 'gG.gGg.g', '.g.GG.g.', '..gGGg..', '...GG...',
      '..pppp..', '..PPPP..', '..pppp..', '..pppp..', '...pp...'],
    colors: { g: '#2f7a3a', G: '#5cc15e', p: '#c4ccd4', P: '#ffffff' },
  },
  palm: {
    rows: ['GG......GG', '.GGg..gGG.', '...GggG...', '..gG..Gg..', '.g..tt..g.', '....tt....',
      '....tt....', '....tt....', '....tt....', '....tt....', '....tt....', '..pppppp..',
      '..PPPPPP..', '...pppp...', '...pppp...', '...pppp...'],
    colors: { g: '#2f7a3a', G: '#5cc15e', t: '#7a5a2a', p: '#b8892a', P: '#e2b448' },
  },
  rat: {
    rows: ['....rr', 'trrrre', '..r..r'],
    colors: { r: '#6c6c6c', t: '#c08080', e: '#ff4040' },
  },
  robot: {
    rows: ['...a...', '..www..', '.wcccw.', '.wwwww.', '..www..', 'wwwwwww', 'w.www.w',
      '..w.w..', '..w.w..', '.ww.ww.'],
    colors: { a: '#ff3ad0', w: '#e8eef8', c: '#00f0ff' },
  },
  trophy: {
    rows: ['y.....y', 'yyyyyyy', '.yYYYy.', '..yYy..', '...y...', '...y...', '..yyy..',
      '.kkkkk.', '.kkkkk.'],
    colors: { y: '#f0c040', Y: '#fff0a0', k: '#3a2a10' },
  },
  ghost: {
    rows: ['..www..', '.wwwww.', 'wkwwwkw', 'wkwwwkw', 'wwwpwww', 'wwwwwww', 'wwwwwww', 'w.w.w.w'],
    colors: { w: '#f4f0ff', k: '#3a2a60', p: '#ffb0d8' },
  },
  crystal: {
    rows: ['...c...', '..cC..c', '..cCc.C', '.ccCccC', '.cCCcCc', 'ccCCccC', 'cCCCcCc', '.ccccc.'],
    colors: { c: '#7a5ad0', C: '#b8fff0' },
  },
  lantern: {
    rows: ['..y..', '.ooo.', 'oOOOo', 'oOOOo', 'oOOOo', '.ooo.', '..y..'],
    colors: { o: '#ff8ad0', O: '#ffd8f0', y: '#b8fff0' },
  },
  note: {
    rows: ['..cccc', '..c..c', '..c..c', '..c..c', 'ccc.cc', 'ccc.cc'],
    colors: { c: '#00f0ff' },
  },
};

// A random number generator that always gives the same numbers for the same
// seed, so each floor keeps its furniture as you scroll past it.
function seededRandom(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function reduceMotionQuery() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Small music notes for the car's speakers: ♪ and ♫
const NOTE_GLYPHS = [
  ['.cc', '.c.', 'cc.', 'cc.'],
  ['.cccc', '.c..c', 'cc.cc', 'cc.cc'],
  ['..cccc', '..c..c', '..c..c', '..c..c', 'ccc.cc', 'ccc.cc'],
];

// ---------- an animation loop that sleeps between drawings ----------
// tick(now) draws one frame (or decides not to) and returns how many
// milliseconds it wants to wait before the next call: 0 = the next display
// frame. Longer waits sleep on a timer, then wake on a display frame, so the
// page isn't woken 60 or 120 times a second for nothing. stop()/start() pause
// and resume it; while the tab is in the background it doesn't run at all, and
// onResume() (if given) is called when it starts again. wake() cuts a sleep
// short (something changed). lobby.js, compare.js and streak-fire.js use it too.
function createFrameLoop(tick, { onResume } = {}) {
  const hasTimer = typeof setTimeout === 'function';
  const hasDocument = typeof document !== 'undefined' && document && typeof document.addEventListener === 'function';
  const tabHidden = () => hasDocument && document.hidden === true;
  let running = false;
  let rafId = 0;
  let timer = null;
  function onFrame(now) {
    rafId = 0;
    if (!running || tabHidden()) return;
    later(tick(now));
  }
  function later(wait) {
    if (!running || tabHidden() || rafId || timer !== null) return;
    // Wake ~10 ms early on the timer, then wait for the next display frame.
    if (hasTimer && wait > 14) timer = setTimeout(() => { timer = null; later(0); }, wait - 10);
    else rafId = requestAnimationFrame(onFrame);
  }
  function cancel() {
    if (timer !== null) { clearTimeout(timer); timer = null; }
    if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
    rafId = 0;
  }
  if (hasDocument) {
    document.addEventListener('visibilitychange', () => {
      if (!running) return;
      if (tabHidden()) { cancel(); return; }
      if (onResume) onResume();
      later(0);
    });
  }
  return {
    start() {
      if (running) return;
      running = true;
      if (onResume) onResume();
      later(0);
    },
    stop() { running = false; cancel(); },
    wake() { if (!running || rafId) return; cancel(); later(0); },
    isRunning: () => running,
  };
}

// A colour, darkened: shade('#c99a36', 0.5) is half as bright.
// Two colours mixed: mix('#000000', '#ffffff', 0.5) is mid-grey. (Kept: the
// building asks for the same few mixes every frame.)
const MIXES = new Map();
function mix(a, b, t) {
  const k = t <= 0 ? 0 : t >= 1 ? 32 : Math.round(t * 32);   // 33 steps is plenty for pixels
  if (k === 0) return a;
  if (k === 32) return b;
  const key = a + b + k;
  let out = MIXES.get(key);
  if (!out) {
    const x = parseInt(a.slice(1), 16);
    const y = parseInt(b.slice(1), 16);
    const ch = (sh) => Math.round(((x >> sh) & 255) + ((((y >> sh) & 255) - ((x >> sh) & 255)) * k) / 32).toString(16).padStart(2, '0');
    out = `#${ch(16)}${ch(8)}${ch(0)}`;
    if (MIXES.size > 2000) MIXES.clear();
    MIXES.set(key, out);
  }
  return out;
}

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v) => Math.round(v * amount).toString(16).padStart(2, '0');
  return `#${ch(n >> 16)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
}

function createElevator(canvas, hooks = {}) {
  // The building is drawn in game pixels onto `screen`. Unzoomed, that's the
  // canvas itself (game-sized; the page scales it up, crisp). During the
  // close-up (see setCloseUp()) it's an offscreen picture instead, and present()
  // copies a crop of it around the car onto the canvas, which is then made
  // screen-sized, scaled up by a whole number with no smoothing. Without an
  // offscreen picture (the tests) it's always drawn straight onto the canvas.
  const view = canvas.getContext('2d');
  let screen = view;
  let buffer = null;
  let ctx = screen;   // where rect() draws: the offscreen picture, or a floor's still layer being recorded
  const FLOOR_H = 32;                  // height of one floor
  const SHAFT_W = 40;
  const CAR_W = 30;
  const CAR_H = 25;
  const SLOT_W = 40;                   // each piece of furniture gets this much room

  const floorCache = new Map();   // floor number -> its still layers and live parts (see drawFloor)
  const pictures = new Map();     // small pictures painted once (the Spirit Realm's sky, record, decor): see picture()
  const musicCache = new Map();   // the same with the parts that only move to the music (see live())
  const glimpseCache = new Map(); // the floors as the Ascension's glimpse of the Spirit Realm (see ascend())
  const glimpseMusic = new Map();
  const bandMasks = new Map();    // the dither patterns for the glimpse's edges
  // These depend on the canvas size, so layout() sets them (and resize() changes them).
  let W;        // canvas width in game pixels
  let H;        // canvas height in game pixels
  let BASE_Y;   // screen row where the car's floor sits
  let SHAFT_X;  // left edge of the shaft (always centred)
  let ROOM_R;   // where the right-hand room starts
  let CAR_X;
  let ROOMS;    // [[x0, x1], [x0, x1]]: the rooms left and right of the shaft
  function layout(width, height) {
    W = width;
    H = height;
    BASE_Y = Math.round(H * 0.76);
    SHAFT_X = Math.round(W / 2 - SHAFT_W / 2);
    ROOM_R = SHAFT_X + SHAFT_W;
    CAR_X = SHAFT_X + (SHAFT_W - CAR_W) / 2;
    ROOMS = [[0, SHAFT_X], [ROOM_R, W]];
    floorCache.clear(); // the floors are laid out again
    musicCache.clear();
    glimpseCache.clear();
    glimpseMusic.clear();
    bandMasks.clear();
    pictures.clear();
  }
  layout(canvas.width, canvas.height);

  const reduceMotion = reduceMotionQuery();

  let shown = 0;       // the floor the car is drawn at (fractional while moving)
  let target = 0;      // the floor it's heading to
  let lastWhole = 0;   // last whole floor we told the game about
  // A right answer: the car's ceiling light flashes in its colour (cheer()),
  // and a big one kicks the camera down a pixel or two for a moment (kick()).
  let flashColor = null;
  let flashAt = -10;
  let kickAt = -10;
  let kickPx = 0;
  const FLASH = 0.45;  // seconds the ceiling light takes to fade back
  const KICK = 0.15;   // seconds the camera takes to settle
  let time = 0;        // seconds since start, for flicker and twinkle
  let arriveGlow = 0;
  let topSpeed = 18;   // floors per second; faster when replaying a saved ride
  let lastFrame = performance.now();
  let doors = 1;       // 0 = shut, 1 = wide open
  const DOOR_TIME = reduceMotionQuery() ? 0.1 : 0.45; // seconds to open or close
  let settled = [];    // callbacks waiting for the car to stop with its doors open
  let held = false;    // closeDoors() is holding the doors shut while the car stands still
  let shutWaiting = [];// callbacks waiting for the doors to be fully shut
  // The start of a ride (see callDown()): the car comes down the shaft to the
  // ground floor, doors shut, while the songs load. It starts DESCENT.from
  // floors up and heads for DESCENT.wait; once the songs are in (callReady())
  // it carries on to the ground floor, quicker the further it has to go, so a
  // quick load means a quick arrival; there it dings and the doors open.
  // Floors per second: `speed` (at most) on the way to the wait floor, easing in;
  // after that 1.5 + `fast` per floor still to go.
  const DESCENT = { from: 8, wait: 3, speed: 5, fast: 4.5 };
  let descent = null;  // { ready: the songs are in } while the car comes down
  let doorMotion = 0;  // -1 closing, 1 opening, 0 still: the door sound plays once per movement
  let music = false;   // is a song playing? Then the speakers send out notes
  let notes = [];      // music notes floating out of the car: { x, y, vx, vy, age, glyph, color }
  let nextNote = 0;
  let rider = 'male';  // who's riding (see AVATAR_LOOKS in avatar.js)
  // The residents (residents.js): one or two people on the car's floor while it
  // stands there for a song (from the close-up until the car sets off again).
  // The Spirit Realm (spirit.js): its arrival, the first time a ride crosses its
  // first floor, and the album covers that float in its sky.
  let spiritDone = false;        // crossed into it this ride?
  let spiritAt = -10;            // when (the flash, or a fade to light with reduced motion)
  let spiritQuick = false;       // the fast replay: a quick version
  let covers = [];               // the covers of the songs played this ride: { picture } (null until loaded)
  let stringShimmer = 0;         // the car's golden strings shimmer while it moves (1), then settle
  let residentsCalled = false;   // a song has started where the car stands
  let residentsAt = null;        // the floor they're on (null: nobody about)
  let exclaimAt = -10;           // a big answer: a "!" over their heads for EXCLAIM seconds
  const EXCLAIM = 0.5;

  // The Ascension: a perfect song (every fact found). See ascend(). Seconds,
  // on its own clock (real time: it runs on through the freeze).
  const ASCEND = {
    freeze: 0.15,                 // everything holds still for a moment
    flashPeak: 0.45, flashUp: 0.06, flashDown: 0.6,   // a soft white flash: at its brightest, then gone (never a strobe)
    wipeIn: 0.45,                 // the glimpse of the Spirit Realm spreads out from the car…
    wipeOut: 0.5,                 // …and lifts away upward at the end
    length: 3.3,                  // the whole thing, freeze and all (the doors close then)
    fade: 0.4,                    // reduced motion: the glimpse fades in and out instead
    skip: 0.12,                   // a skip: everything fades out this fast
    band: 12,                     // the glimpse's dithered edge, in game pixels
    beamUp: 0.4,                  // the beam takes this long to reach the top
    rise: 2.2,                    // firefly notes rise from the car for this long
    trail: 1.6, trailFade: 0.4,   // the light trail under the car for the climb's first seconds
    gold: 0.6,                    // in the Spirit Realm: the gold glow over everything, at its brightest
    spin: 6,                      // …the record sun spinning this many times faster
    fireflies: 18,                // …and this many more fireflies
  };
  let asc = null;                 // { t: seconds in, spirit: in the realm already?, lit: past the freeze?, skipAt }
  let glimpsing = false;          // drawing the glimpse (everything in view as the Spirit Realm)
  let glimpseBuf = null;          // the glimpse, drawn in full, then copied in where it shows
  let bandBuf = null;             // a dithered edge of it
  let ascNotes = [];              // firefly notes rising up the beam: { x, y, vy, age, life, phase, glyph, color }
  let halo = false;               // the rider's halo (from the flash until the car sets off)
  let trailArmed = false;         // the next climb gets a light trail
  let trailAt = null;             // when that climb set off
  let trailSparks = [];           // sparkles falling away behind the car: { x, y, vy, age, color }
  let trailClock = 0;
  let sunExtra = 0;               // the record sun's extra turn (it spins faster in the Ascension)

  // ---------- moving to the music ----------
  // vibe: what the building moves to this frame. With Web Audio it comes from
  // the music itself (beat.js: its level, bands and beat, timed to what's
  // heard); without it, the old steady clock (the speakers pump at about 120
  // beats a minute, as they always did) and nothing else reacts.
  const vibe = {
    real: false,        // following the actual music (false: the old clock)
    on: 0,              // 0–1: how much is moving to music now (settles calmly to 0 when it stops)
    level: 0,           // 0–1 loudness, against this song's own loud parts
    bass: 0,
    beat: 0,            // 0–1 through the beat (0 = on it)
    bar: 0,             // counts the beats
    pulse: 0,           // 1 on the beat, dying away
    bands: new Float32Array(7),
    hurry: 0,           // 0–1: the last five seconds of a song
  };
  let hurrying = false;
  // The rider's moments during a song (see react()), and their headphones
  let reaction = null;     // { name, at }: plays for AVATAR_REACTIONS[name] seconds, then back to vibing
  let phones = 0;          // 0 round the neck … 1 on the ears
  let phonesOn = false;    // where they're heading
  const PHONES_TIME = 0.4; // seconds to lift them on (or lower them)
  // The close-up: the canvas's pixel scale (screen pixels per game pixel), and the zoom on top of it
  const CLOSE_UP = (typeof CONFIG !== 'undefined' && CONFIG.closeUpZoom) || 2;
  let pixel = 1;           // the canvas's own scale (set by resize())
  let closeUp = false;     // zoomed in on the car?
  let zoomScale = 1;       // screen pixels per game pixel right now (whole numbers only)
  let zoomStepAt = -1;     // when the zoom last stepped
  const ZOOM_STEP = 0.045; // seconds per step: a few frames, in whole-number steps
  let muffled = false;  // the music is outside the shut doors: the lights react less
  let muffle = 0;       // glides toward muffled (0–1)
  let onRaw = 0;        // how much is moving to the music, before the muffle
  let lastNoteBar = 0;
  const HURRY = '#ff4a1c';   // the lights' red-amber in the last five seconds
  function listen(now, dt) {
    const B = typeof Beat !== 'undefined' ? Beat.update(now) : null;
    vibe.real = Boolean(B && B.source === 'music');
    if (vibe.real) {
      // once the song stops, only settle (never rise again until the next one);
      // muffled behind the shut doors, the lights react at a little over half strength
      onRaw = music ? B.presence : Math.min(onRaw, B.presence);
      muffle = muffled ? Math.min(1, muffle + dt / 0.45) : Math.max(0, muffle - dt / 0.3);
      vibe.on = onRaw * (1 - 0.45 * muffle);
      vibe.level = B.level;
      vibe.bass = B.bass;
      vibe.beat = B.beat;
      vibe.bar = B.bar;
      vibe.pulse = B.pulse;
      vibe.bands.set(B.bands);
    } else {
      vibe.on = music ? 1 : 0;
      vibe.beat = (time * 2) % 1;
      vibe.bar = Math.floor(time * 2);
      vibe.pulse = music && vibe.beat < 0.3 ? 1 : 0;
      vibe.level = 0.5;
      vibe.bass = 0;
    }
    vibe.hurry = hurrying ? Math.min(1, vibe.hurry + dt / 0.4) : Math.max(0, vibe.hurry - dt / 0.6);
    if (hooks.onVibe) hooks.onVibe(vibe);
  }
  // Are the lights reacting right now? (Music through Web Audio, or the last five seconds.)
  const lightsReact = () => (vibe.real && vibe.on > 0.02) || vibe.hurry > 0;
  // How hard this beat hits the lights, 0–1
  const lightHit = () => (vibe.real ? vibe.on * vibe.pulse * (0.4 + 0.6 * vibe.level) : 0);
  // A light's colour now: brighter on the beat, red-amber in the last five seconds
  // (pulsing on each beat, or on the old clock without Web Audio).
  function lit(color, extra = 0) {
    let c = extra > 0 ? mix(color, '#ffffff', extra) : color;
    if (vibe.hurry > 0) c = mix(c, HURRY, vibe.hurry * (0.55 + 0.45 * (vibe.real ? vibe.pulse : (time * 2) % 1 < 0.3 ? 1 : 0)));
    return c;
  }

  // ---------- drawing helpers ----------
  function rect(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  // ---------- outside the windows (see atmosphere.js) ----------
  // The sky at this time of day (null by day: the windows' own colours), and
  // whether it's snowing. Without atmosphere.js: always day, no season.
  const atmos = () => (typeof Atmos !== 'undefined' ? Atmos.now() : null);
  const skyHere = () => { const a = atmos(); return a ? SKIES[a.time] || null : null; };
  const snowHere = () => { const a = atmos(); return Boolean(a && a.on.has('snow')); };
  const flakeColor = () => { const sky = skyHere(); return sky ? sky.flake : '#ffffff'; };
  // Snow falling in a window's glass (the box x, y, w, h), drawn where it sits
  // among the floor's pictures; skip(px, py): pixels it mustn't land on (a
  // board, a slat). With reduced motion the flakes hang still, part of the picture.
  // color: the flakes' (the sky's own by default); wide: a big pane (fewer flakes a pixel)
  function windowSnow(x, y, w, h, seed, skip = null, color = null, wide = false) {
    if (!snowHere()) return;
    const flakes = makeFlakes(w, h, seed, wide ? SNOW.perPixelsWide : SNOW.perPixels);
    if (!color) color = flakeColor();
    if (reduceMotion) { drawSnow(rect, flakes, x, y, w, h, 0, true, color, skip); return; }
    // (one colour for every flake: set once, so each flake is a bare fillRect)
    const flake = (fx, fy, fw, fh) => ctx.fillRect(fx, fy, fw, fh);
    live(() => { ctx.fillStyle = color; drawSnow(flake, flakes, x, y, w, h, time, false, color, skip); }, [x, y, w, h]);
  }
  // At night, a few lit windows across the street: dark blocks along the bottom
  // of the glass (x, y, w, h), each with a window or two lit.
  function acrossTheStreet(x, y, w, h, sky, seed) {
    if (!sky.lit) return;
    const rnd = seededRandom(seed);
    for (let bx = x; bx < x + w;) {
      const bw = Math.min(3 + Math.floor(rnd() * 4), x + w - bx);
      const bh = Math.min(h, 3 + Math.floor(rnd() * Math.max(1, h * 0.6)));
      rect(bx, y + h - bh, bw, bh, sky.far);
      if (rnd() < 0.55 && bh > 2) rect(bx + Math.floor(rnd() * bw), y + h - bh + 1 + Math.floor(rnd() * (bh - 2)), 1, 1, sky.lit[Math.floor(rnd() * sky.lit.length)]);
      bx += bw + 1;
    }
  }

  // On the canvas, a solid sprite is copied from a small picture of it made the
  // first time it's needed (one copy instead of a rectangle per pixel). While a
  // floor is being recorded, or when it's drawn see-through, it's drawn pixel by
  // pixel as before (a see-through copy would blend a shade differently).
  const spritePictures = {};
  function sprite(name, x, y) {
    if (ctx === screen && canCache && ctx.globalAlpha === 1) { // (see-through: per pixel, which blends a shade differently)
      let picture = spritePictures[name];
      if (!picture) {
        const { rows, colors } = SPRITES[name];
        picture = makeCanvas(Math.max(...rows.map((r) => r.length)), rows.length);
        const pctx = picture.getContext('2d');
        rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch !== '.') { pctx.fillStyle = colors[ch]; pctx.fillRect(c, r, 1, 1); } }));
        spritePictures[name] = picture;
      }
      ctx.drawImage(picture, Math.round(x), Math.round(y));
      return;
    }
    const { rows, colors } = SPRITES[name];
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < rows[r].length; c++) {
        const ch = rows[r][c];
        if (ch !== '.') rect(x + c, y + r, 1, 1, colors[ch]);
      }
    }
  }

  // Draw a sprite standing on the floor at height `floorY`.
  function spriteOnFloor(name, x, floorY) {
    sprite(name, x, floorY - SPRITES[name].rows.length);
  }

  function disc(cx, cy, r, color) {
    for (let dy = -r; dy <= r; dy++) {
      const half = Math.floor(Math.sqrt(r * r - dy * dy));
      rect(cx - half, cy + dy, half * 2 + 1, 1, color);
    }
  }

  function text(str, x, y, color) {
    ctx.fillStyle = color;
    let cx = Math.round(x);
    for (const ch of str) {
      const glyph = GLYPHS[ch];
      if (glyph) {
        for (let r = 0; r < 5; r++) {
          for (let c = 0; c < 3; c++) {
            if (glyph[r][c] === '1') ctx.fillRect(cx + c, Math.round(y) + r, 1, 1);
          }
        }
      }
      cx += 4;
    }
  }
  const textWidth = (str) => str.length * 4 - 1;

  // A strip h pixels tall whose height changes along x: yAt(x) for x0 <= x < x1.
  function ribbon(x0, x1, yAt, h, color) {
    let from = x0;
    let y = yAt(x0);
    for (let x = x0 + 1; x <= x1; x++) {
      const next = x < x1 ? yAt(x) : null;
      if (next !== y) {
        rect(from, y, x - from, h, color);
        from = x;
        y = next;
      }
    }
  }

  // ---------- wall patterns: the "wallpaper" of each zone ----------
  function wallPattern(tier, P, top, floorY, rnd, n = 0) {
    for (const [x0, x1] of ROOMS) {
      const w = x1 - x0;
      if (tier === 0) {
        for (let i = 0; i < Math.max(2, Math.round(w / 25)); i++) { // water stains
          rect(x0 + rnd() * (w - 10), top + 4 + rnd() * 14, 4 + rnd() * 6, 3 + rnd() * 4, P.wallDark);
        }
        let cx = x0 + 4 + rnd() * (w - 8); // a crack
        for (let y = top + 1; y < top + 9; y++) {
          rect(cx, y, 1, 1, '#2a221b');
          cx += rnd() < 0.5 ? -1 : 1;
        }
        for (let x = x0; x < x1; x += 6) { // broken skirting board
          if (rnd() > 0.3) rect(x, floorY - 2, 5, 2, P.trim);
        }
      } else if (tier === 1) {
        rect(x0, top, w, 1, P.trim);
        rect(x0, floorY - 9, w, 9, P.wallDark);
        rect(x0, floorY - 10, w, 1, P.trim);
      } else if (tier === 2) {
        for (let x = x0; x < x1; x += 4) rect(x, top + 2, 2, FLOOR_H - 5, P.wallDark);
        rect(x0, top, w, 2, P.trim);
        rect(x0, floorY - 8, w, 8, '#5a1520');
        rect(x0, floorY - 9, w, 1, P.trim);
      } else if (tier === 3) {
        const wy = top + 3;
        const wh = FLOOR_H - 12;
        const sky = skyHere();   // (null by day)
        rect(x0 + 2, wy, w - 4, wh, sky ? sky.high : '#6fbfe8');
        rect(x0 + 2, wy + wh - 6, w - 4, 6, sky ? sky.low : '#a9d8f2');
        const night = sky && sky.lit ? seededRandom(n * 61 + x0 * 7 + 3) : null;
        for (let bx = x0 + 3; bx < x1 - 8; bx += 12) { // distant skyline
          const bh = 2 + Math.floor(rnd() * 5);
          const sx = bx + rnd() * 4;
          rect(sx, wy + wh - bh, 5, bh, sky ? sky.far : '#8fb0c8');
          if (night && night() < 0.7) rect(Math.round(sx) + 1 + Math.floor(night() * 3), wy + wh - bh + Math.floor(night() * bh), 1, 1, sky.lit[Math.floor(night() * sky.lit.length)]);
        }
        const seed = rnd();
        const cloud = sky ? sky.cloud : '#ffffff';
        live(() => { // drifting cloud
          const cloudX = x0 + 2 + ((time * 3 + seed * 60) % (w - 10));
          rect(cloudX, wy + 4, 7, 2, cloud);
          rect(cloudX + 2, wy + 3, 3, 1, cloud);
        }, [x0 + 2, wy + 3, w - 3, 3]);
        windowSnow(x0 + 2, wy, w - 4, wh, n * 113 + x0 * 13 + 5, null, null, true);   // (the frames go over it; thinner: it's a lot of glass)
        for (let x = x0 + 2; x < x1 - 2; x += 12) rect(x, wy, 1, wh, P.trim);
        rect(x0 + 2, wy + wh, w - 4, 1, P.trim);
      } else if (tier === 4) {
        for (let x = x0 + 2; x < x1; x += 6) {
          for (let y = top + 3; y < floorY - 2; y += 6) rect(x, y, 1, 1, '#3a2650');
        }
        rect(x0, top, w, 1, P.trim);
        rect(x0, floorY - 1, w, 1, P.trim);
      } else if (tier === 5) {
        for (let i = 0; i < 10; i++) { // twinkling stars
          const sx = x0 + rnd() * w;
          const sy = top + 2 + rnd() * (FLOOR_H - 7);
          live(() => {
            const on = Math.sin(time * 3 + i * 1.7 + sx) > -0.3;
            rect(sx, sy, 1, 1, on ? (i % 3 ? '#ffffff' : '#00f0ff') : '#333355');
          }, [Math.round(sx), Math.round(sy), 1, 1]);
        }
        rect(x0, top, w, 1, P.trim);
      }
      // (the Spirit Realm has no walls: see paintFloor() and drawSpiritSky())
    }
  }

  // ---------- ceiling lights ----------
  function lights(tier, P, n, top) {
    const spots = [];
    for (const [x0, x1] of ROOMS) {
      const count = Math.max(1, Math.round((x1 - x0) / 48));
      for (let i = 0; i < count; i++) spots.push([x0, x1, Math.round(x0 + ((i + 0.5) * (x1 - x0)) / count)]);
    }
    for (const [x0, x1, cx] of spots) {
      // With music playing (Web Audio), each zone's lights move to it in their
      // own way, and in a song's last five seconds they all turn red-amber and
      // pulse on each beat. Otherwise they're exactly as they always were.
      if (tier === 0) {
        rect(cx, top, 1, 4, '#222222');
        live(() => {
          let color;
          if (vibe.real && vibe.on > 0.02) {
            // the bulbs stutter on the beat: a quick flicker just after each one
            const hit = lightHit();
            const stutter = !reduceMotion && hit > 0.35 && Math.floor(time * 24 + n) % 2 === 0;
            color = stutter ? '#5a5030' : mix(P.light, '#fff4c8', hit * 0.8);
          } else {
            const flicker = seededRandom(n * 31 + Math.floor(time * 8))() < 0.15;
            color = flicker ? '#5a5030' : P.light;
          }
          rect(cx - 1, top + 4, 3, 2, vibe.hurry > 0 ? lit(color) : color);
        }, [cx - 1, top + 4, 3, 2]);
      } else if (tier === 1) {
        rect(cx - 8, top + 1, 16, 1, '#8a8a80');
        rect(cx - 7, top + 2, 14, 1, P.light);
        live(() => { // the fluorescent tubes buzz brighter, with a glow under them
          if (!lightsReact()) return;
          const glow = vibe.real ? vibe.on * (0.3 * vibe.level + 0.55 * lightHit()) : 0;
          const buzz = !reduceMotion && vibe.real && vibe.on > 0.5 && Math.floor(time * 30) % 3 === 0 ? 0.1 * vibe.level : 0;
          const color = lit(P.light, glow + buzz);
          rect(cx - 7, top + 2, 14, 1, color);
          ctx.globalAlpha = Math.min(0.6, 0.15 + 0.5 * glow) * (vibe.real && vibe.on > 0.02 ? 1 : vibe.hurry);
          rect(cx - 6, top + 3, 12, 1, color);
          ctx.globalAlpha = 1;
        }, [cx - 7, top + 2, 14, 2], true);
      } else if (tier === 2) {
        const sconces = [Math.max(x0 + 2, cx - 16), Math.min(x1 - 4, cx + 14)];
        for (const sx of sconces) {
          rect(sx, top + 9, 2, 3, P.trim);
          rect(sx, top + 7, 2, 2, P.light);
        }
        live(() => { // the sconces glint on the beat
          if (!lightsReact()) return;
          const hit = lightHit();
          for (const sx of sconces) {
            rect(sx, top + 7, 2, 2, lit(P.light, hit * 0.7));
            if (hit > 0.45) rect(sx + (vibe.bar % 2), top + 6, 1, 1, lit('#ffffff'));
          }
        }, [Math.min(...sconces), top + 6, Math.max(...sconces) - Math.min(...sconces) + 2, 3], true);
      } else if (tier === 3) {
        rect(cx - 10, top + 1, 20, 1, P.light);
        live(() => { // the strip lights glow
          if (!lightsReact()) return;
          const glow = vibe.real ? vibe.on * (0.35 * vibe.level + 0.5 * lightHit()) : 0;
          const color = lit(P.light, glow);
          rect(cx - 10, top + 1, 20, 1, color);
          ctx.globalAlpha = Math.min(0.55, 0.12 + 0.45 * glow);
          rect(cx - 9, top + 2, 18, 1, color);
          ctx.globalAlpha = Math.min(0.3, 0.06 + 0.25 * glow);
          rect(cx - 8, top + 3, 16, 1, color);
          ctx.globalAlpha = 1;
        }, [cx - 10, top + 1, 20, 3], true);
      } else if (tier === 4) {
        rect(cx, top + 1, 1, 3, P.trim);
        rect(cx - 5, top + 4, 11, 1, P.trim);
        for (const dx of [-5, -2, 2, 5]) rect(cx + dx, top + 2, 1, 2, P.light);
        live(() => { // the chandelier's candles, red-amber at the end
          if (vibe.hurry <= 0) return;
          for (const dx of [-5, -2, 2, 5]) rect(cx + dx, top + 2, 1, 2, lit(P.light));
        }, [cx - 5, top + 2, 11, 2], true);
        live(() => { // it sparkles on the beat (more of it when it's loud)
          if (vibe.real && vibe.on > 0.02) {
            const hit = lightHit();
            const sparkle = hit > 0.4 ? '#ffffff' : P.light;
            rect(cx - 3, top + 5, 1, 1, lit(sparkle));
            rect(cx + 3, top + 5, 1, 1, lit(sparkle));
            if (hit > 0.6 && vibe.level > 0.6) { rect(cx - 1, top + 5, 1, 1, '#ffffff'); rect(cx + 1, top + 5, 1, 1, '#ffffff'); }
            return;
          }
          const sparkle = Math.sin(time * 5 + n) > 0.4 ? '#ffffff' : P.light;
          rect(cx - 3, top + 5, 1, 1, vibe.hurry > 0 ? lit(sparkle) : sparkle);
          rect(cx + 3, top + 5, 1, 1, vibe.hurry > 0 ? lit(sparkle) : sparkle);
        }, [cx - 3, top + 5, 7, 1]);
        rect(cx, top + 6, 1, 1, '#ffffff');
      } else if (tier === 5) {
        live(() => { // the neon pulses on the beat (with music) instead of its own slow wave
          let color;
          if (vibe.real && vibe.on > 0.02) {
            const hit = lightHit();
            color = reduceMotion ? mix(P.trim, '#ff3ad0', hit) : hit > 0.35 ? '#ff3ad0' : P.trim;
          } else color = Math.sin(time * 4 + n) > 0 ? P.trim : '#ff3ad0';
          rect(x0 + 2, top + 2, x1 - x0 - 4, 1, vibe.hurry > 0 ? lit(color) : color);
        }, [x0 + 2, top + 2, x1 - x0 - 4, 1]);
      }
      // (no ceiling lights in the open air of the Spirit Realm: its notes glow instead)
    }
  }

  // Some of the Grand Hotel's paintings are windows instead (every other one,
  // by floor and slot): gold-framed, red drapes tied back, a valance on top,
  // rooftops across the street.
  const hotelWindowAt = (n, x) => (n + Math.round(x / SLOT_W)) % 2 === 0;
  function hotelWindow(x, fy, P, n) {
    const wx = x + 3;              // the glass (where the painting was), 20 by 13
    const wy = fy - 25;
    const ww = 20;
    const wh = 13;
    const sky = skyHere();         // (null by day)
    rect(wx - 1, wy - 1, ww + 2, wh + 2, P.trim);
    rect(wx, wy, ww, 8, sky ? sky.high : '#8ec5e8');
    rect(wx, wy + 8, ww, wh - 8, sky ? sky.low : '#c6e6f6');
    const roofs = seededRandom(n * 7 + x);
    for (let bx = wx + 3; bx < wx + ww - 3;) {   // rooftops, lit at night
      const bw = 2 + Math.floor(roofs() * 3);
      const bh = 2 + Math.floor(roofs() * 4);
      rect(bx, wy + wh - bh, Math.min(bw, wx + ww - 3 - bx), bh, sky ? sky.far : '#8aa0b4');
      if (sky && sky.lit && roofs() < 0.6) rect(bx, wy + wh - bh + 1, 1, 1, sky.lit[0]);
      bx += bw + 1;
    }
    for (const dx of [0, ww - 4]) {   // the drapes
      rect(wx + dx, wy, 4, wh, '#b42a38');
      rect(wx + dx + (dx ? 0 : 3), wy + 2, 1, wh - 2, '#82202a');
      rect(wx + dx, wy + 7, 4, 1, P.trim);
    }
    rect(wx - 1, wy - 2, ww + 2, 3, '#b42a38');   // the valance and its gold fringe
    rect(wx - 1, wy + 1, ww + 2, 1, P.trim);
    rect(wx + ww / 2, wy + 2, 1, wh - 2, P.trim);
    windowSnow(wx + 4, wy + 2, ww - 8, wh - 2, n * 109 + x, (px) => px === wx + ww / 2);
  }

  // ---------- furniture: a few options per zone, picked at random per floor ----------
  const DECOR = [
    [ // 0 Condemned Lobby
      function boardedWindow(x, fy, P, rnd, n = 0) {
        const wx = x + 2;
        const wy = fy - 23;
        const sky = skyHere();
        rect(wx - 1, wy - 1, 18, 14, '#2a221b');
        rect(wx, wy, 16, 12, sky ? sky.gap : '#14141c');
        for (let i = 0; i < 16; i++) {
          rect(wx + i, wy + 2 + Math.floor(i * 0.45), 1, 2, '#7a5a34');
          rect(wx + i, wy + 9 - Math.floor(i * 0.45), 1, 2, '#6a4c2a');
        }
        // snow in the gaps between the boards
        const board = (px, py) => {
          const i = px - wx;
          const a = wy + 2 + Math.floor(i * 0.45);
          const b = wy + 9 - Math.floor(i * 0.45);
          return (py >= a && py < a + 2) || (py >= b && py < b + 2);
        };
        windowSnow(wx, wy, 16, 12, n * 101 + x, board);
      },
      function crates(x, fy) {
        const crate = (cx, cy, w, h) => {
          rect(cx, cy, w, h, '#3a2814');
          rect(cx + 1, cy + 1, w - 2, h - 2, '#6e4a26');
          for (let i = 1; i < w - 1; i++) rect(cx + i, cy + 1 + Math.floor((i - 1) * (h - 3) / (w - 3)), 1, 1, '#4a3018');
        };
        crate(x + 2, fy - 10, 12, 10);
        crate(x + 15, fy - 8, 10, 8);
        crate(x + 5, fy - 18, 9, 8);
      },
      function puddleAndRat(x, fy) {
        rect(x + 4, fy - 1, 14, 1, '#3c4652');
        rect(x + 6, fy - 2, 9, 1, '#46525e');
        spriteOnFloor('rat', x + 20, fy);
      },
    ],
    [ // 1 Walk-up Offices
      function blindsWindow(x, fy, P, rnd, n = 0) {
        const wx = x + 3;
        const wy = fy - 25;
        const sky = skyHere();
        rect(wx - 1, wy - 1, 20, 15, '#8a7b5c');
        if (sky) { rect(wx, wy, 18, 7, sky.high); rect(wx, wy + 7, 18, 6, sky.low); acrossTheStreet(wx, wy + 4, 18, 9, sky, n * 37 + x); }
        else rect(wx, wy, 18, 13, '#9fd3f0');
        for (let y = wy; y < wy + 9; y += 2) rect(wx, y, 18, 1, '#efe7cf');
        rect(wx + 15, wy, 1, 11, '#6a5f48');
        // snow between the slats and below them (not on the cord)
        windowSnow(wx, wy, 18, 13, n * 103 + x, (px, py) => (py < wy + 9 && (py - wy) % 2 === 0) || (px === wx + 15 && py < wy + 11));
      },
      function filingCabinet(x, fy) {
        rect(x + 6, fy - 15, 10, 15, '#5f6469');
        rect(x + 7, fy - 14, 8, 14, '#8a8f94');
        for (let i = 0; i < 3; i++) {
          rect(x + 7, fy - 14 + i * 5 + 4, 8, 1, '#5f6469');
          rect(x + 10, fy - 13 + i * 5, 2, 1, '#c8ccd0');
        }
      },
      function plantAndCooler(x, fy) {
        spriteOnFloor('plant', x + 2, fy);
        rect(x + 16, fy - 10, 7, 10, '#e4e4e0');
        rect(x + 17, fy - 7, 1, 1, '#3d6d99');
        rect(x + 17, fy - 15, 5, 5, '#7fc4f0');
      },
    ],
    [ // 2 Grand Hotel
      function painting(x, fy, P, rnd, n = 0) {
        if (hotelWindowAt(n, x)) { hotelWindow(x, fy, P, n); return; }
        const px = x + 3;
        const py = fy - 25;
        rect(px, py, 20, 13, '#d6a83c');
        rect(px + 2, py + 2, 16, 9, '#8ec5e8');
        rect(px + 2, py + 7, 16, 4, '#4a8a3a');
        rect(px + 13, py + 3, 2, 2, '#fff0a0');
      },
      function palm(x, fy) { spriteOnFloor('palm', x + 8, fy); },
      function roomDoor(x, fy, P, rnd, n) {
        const dx = x + 8;
        rect(dx - 1, fy - 21, 14, 21, P.trim);
        rect(dx, fy - 20, 12, 20, '#4a2010');
        rect(dx + 2, fy - 18, 8, 7, '#5a2a18');
        rect(dx + 2, fy - 9, 8, 7, '#5a2a18');
        rect(dx + 9, fy - 10, 2, 2, '#ffe08a');
        rect(dx + 3, fy - 24, 6, 2, P.trim);
      },
    ],
    [ // 3 Sky Tower
      function desk(x, fy) {
        rect(x + 2, fy - 9, 24, 2, '#d0d6dc');
        rect(x + 3, fy - 7, 1, 7, '#9aa4b0');
        rect(x + 24, fy - 7, 1, 7, '#9aa4b0');
        rect(x + 8, fy - 18, 11, 8, '#1a1f26');
        live(() => rect(x + 9, fy - 17, 9, 6, Math.sin(time * 2) > 0 ? '#5fd0ff' : '#4fc0ef'), [x + 9, fy - 17, 9, 6]); // the screen glows
        rect(x + 13, fy - 10, 2, 1, '#1a1f26');
      },
      function plant(x, fy) { spriteOnFloor('whitePlant', x + 10, fy); },
      function lounge(x, fy) {
        rect(x + 4, fy - 7, 10, 3, '#e86a4a');
        rect(x + 4, fy - 12, 3, 5, '#e86a4a');
        rect(x + 5, fy - 4, 1, 4, '#c4ccd4');
        rect(x + 12, fy - 4, 1, 4, '#c4ccd4');
        rect(x + 18, fy - 6, 6, 1, '#c4ccd4');
        rect(x + 20, fy - 5, 2, 5, '#9aa4b0');
      },
    ],
    [ // 4 Penthouse Suites
      function nightWindow(x, fy, P, rnd, n = 0) {
        const wx = x + 2;
        const wy = fy - 25;
        rect(wx - 1, wy - 1, 28, 18, P.trim);
        rect(wx, wy, 26, 16, '#141a3a');
        rect(wx + 20, wy + 2, 2, 2, '#fff6d0');
        let bx = wx;
        while (bx < wx + 26) {
          const bw = 3 + Math.floor(rnd() * 4);
          const bh = 5 + Math.floor(rnd() * 9);
          const w = Math.min(bw, wx + 26 - bx);
          rect(bx, wy + 16 - bh, w, bh, '#0a0c1e');
          for (let i = 0; i < 3; i++) {
            if (rnd() < 0.6) rect(bx + Math.floor(rnd() * w), wy + 16 - bh + 1 + Math.floor(rnd() * (bh - 2)), 1, 1, '#ffd34d');
          }
          bx += bw + 1;
        }
        windowSnow(wx, wy, 26, 16, n * 107 + x, null, '#dfe7ff');   // (always night up here)
      },
      function sofa(x, fy) {
        rect(x + 3, fy - 10, 24, 5, '#1f6f6f');
        rect(x + 3, fy - 5, 24, 3, '#2a8a8a');
        rect(x + 1, fy - 8, 3, 6, '#1f6f6f');
        rect(x + 26, fy - 8, 3, 6, '#1f6f6f');
        rect(x + 4, fy - 2, 1, 2, '#f0c040');
        rect(x + 25, fy - 2, 1, 2, '#f0c040');
      },
      function trophy(x, fy) {
        rect(x + 9, fy - 6, 11, 6, '#3a2650');
        rect(x + 9, fy - 6, 11, 1, '#f0c040');
        spriteOnFloor('trophy', x + 11, fy - 6);
      },
    ],
    [ // 5 Orbital Deck
      function porthole(x, fy) {
        const cx = x + 15;
        const cy = fy - 15;
        disc(cx, cy, 10, '#00f0ff');
        disc(cx, cy, 9, '#000010');
        disc(cx, cy, 5, '#3a7ad8');
        rect(cx - 3, cy - 2, 3, 2, '#3ac87a');
        rect(cx + 1, cy + 1, 2, 2, '#3ac87a');
        rect(cx - 8, cy, 17, 1, '#ff3ad0');
      },
      function robot(x, fy) { spriteOnFloor('robot', x + 12, fy); },
      function hologram(x, fy) {
        rect(x + 8, fy - 2, 12, 2, '#333366');
        live(() => {
          ctx.globalAlpha = 0.25 + 0.15 * Math.sin(time * 8);
          for (let i = 0; i < 12; i++) rect(x + 14 - Math.floor(i / 2), fy - 3 - i, 1 + Math.floor(i / 2) * 2, 1, '#00f0ff');
          ctx.globalAlpha = 1;
          sprite('note', x + 11, fy - 13 + Math.round(Math.sin(time * 2)));
        }, [x + 9, fy - 14, 11, 12]);
      },
    ],
    [ // 6 Spirit Realm: musical things floating over the clouds (spirit.js has their pictures)
      function harp(x, fy, P, rnd) { // a see-through harp that plays itself: its strings shimmer on the beat
        const hx = x + 5 + Math.floor(rnd() * 6);
        const strings = paintSpiritHarp(() => {}, hx, fy);   // (where its strings run)
        const seed = rnd();
        live(() => spiritHarp(hx, fy, strings, seed), [hx - 1, fy - 26, 19, 26]);
      },
      function saxophone(x, fy, P, rnd) { // a saxophone, floating
        const sx = x + 9 + Math.floor(rnd() * 8);
        const phase = rnd() * 6;
        live(() => {
          const bob = reduceMotion ? 0 : Math.round(2 * Math.sin(time * 1.3 + phase));
          spiritPicture('sax', sx, fy - 19 + bob);
        }, [sx, fy - 21, 8, 18]);
      },
      function records(x, fy, P, rnd) { // three small records, slowly spinning
        const list = [[x + 7, fy - 9, 5, SPIRIT.rose], [x + 16, fy - 19, 4, SPIRIT.gold], [x + 25, fy - 11, 5, SPIRIT.mint]];
        const phase = rnd() * 6;
        live(() => {
          list.forEach(([cx, cy, r, label], i) => {
            const bob = reduceMotion ? 0 : Math.round(Math.sin(time * 1.1 + phase + i * 2));
            const turn = reduceMotion ? 0 : ((time * (0.35 + 0.1 * i) + i / 3) % 1);
            spiritVinyl(cx, cy + bob, r, turn, label);
          });
        }, [x + 2, fy - 24, 29, 22]);
      },
      function songSpirits(x, fy, P, rnd) { // little song spirits: notes with faces, hopping on the beat
        const kinds = ['spiritRose', 'spiritGold', 'spiritMint'];
        const pair = [[x + 5, kinds[Math.floor(rnd() * 3)], 0], [x + 18, kinds[Math.floor(rnd() * 3)], 0.5]];
        const phase = rnd() * 6;
        live(() => {
          for (const [sx, kind, offset] of pair) {
            let hop = 0;
            if (!reduceMotion) {
              if (vibe.real && vibe.on > 0.1) { const b = (vibe.beat + offset) % 1; hop = b < 0.3 ? Math.round(2 * Math.sin((b / 0.3) * Math.PI)) : 0; }
              else if (!vibe.real && music) { const b = (time * 2 + offset) % 1; hop = b < 0.3 ? 1 : 0; }
              else hop = Math.round(Math.max(0, Math.sin(time * 1.7 + phase + offset * 6)));
            }
            const blink = (time + phase + offset * 3) % 3.3 < 0.14;
            spiritPicture(kind, sx, fy - 11 - hop, blink);
          }
        }, [x + 5, fy - 13, 22, 12]);
      },
    ],
  ];
  // The one ghost left in the Spirit Realm (a nod to its old look): on its first floor, in the left-hand room
  function spiritGhost(x, fy, P, rnd, n) {
    live(() => {
      ctx.globalAlpha = 0.8;
      spiritPicture('ghost', x + 12, fy - 14 + Math.round((reduceMotion ? 0 : 2) * Math.sin(time * 2 + n)));
      ctx.globalAlpha = 1;
    }, [x + 12, fy - 16, 7, 12]);
  }

  // The street entrance, only on the ground floor.
  function lobbyDoor(x, fy) {
    rect(x + 4, fy - 22, 24, 22, '#2a221b');
    rect(x + 5, fy - 21, 10, 21, '#1c2228');
    rect(x + 17, fy - 21, 10, 21, '#1c2228');
    rect(x + 6, fy - 20, 3, 6, '#2c3640');
    rect(x + 5, fy - 11, 10, 1, '#6a6a6a');
    rect(x + 17, fy - 11, 10, 1, '#6a6a6a');
  }

  // ---------- one floor of the building ----------
  // paintFloor() paints a whole floor. Its still parts (walls, wallpaper,
  // furniture, the slab, the shaft and the number plate) are drawn with rect()
  // as they are; anything that moves or changes with time is wrapped in
  // live(() => ...), and any random numbers it needs are drawn before that,
  // outside it, so every floor keeps the same furniture. See drawFloor() below.
  function paintFloor(n, bottom) {
    const top = bottom - FLOOR_H;
    const floorY = bottom - 3;

    if (n < 0) { // underground: dirt and the bottom of the shaft
      const rnd = seededRandom(1000 + n);
      rect(0, top, W, FLOOR_H, '#3b2a1c');
      for (let i = 0; i < 30; i++) rect(rnd() * W, top + rnd() * FLOOR_H, 1 + rnd() * 2, 1, rnd() < 0.5 ? '#2b1e14' : '#4f3a26');
      for (let i = 0; i < 3; i++) rect(rnd() * W, top + rnd() * FLOOR_H, 3, 2, '#5a5550');
      rect(SHAFT_X, top, SHAFT_W, FLOOR_H, '#0d0a08');
      if (n === -1) {
        for (let y = top + 6; y < top + 16; y += 2) rect(SHAFT_X + 17, y, 6, 1, '#555555');
        rect(SHAFT_X + 15, top + 16, 10, 2, '#444444');
      }
      return;
    }

    const tier = glimpsing ? 6 : tierForFloor(n);   // (the Ascension's glimpse: every floor as the Spirit Realm)
    const P = PALETTES[tier];
    const rnd = seededRandom(n * 9973 + 17);

    // Rooms either side of the shaft. The Spirit Realm has none: it's open air,
    // its sky drawn behind the floors (drawSpiritSky()), with notes drifting about
    // like fireflies.
    const spirit = tier === 6;
    if (spirit) spiritFireflies(top, rnd);
    else {
      for (const [x0, x1] of ROOMS) rect(x0, top, x1 - x0, FLOOR_H, P.wall);
      wallPattern(tier, P, top, floorY, rnd, n);
      lights(tier, P, n, top);
    }

    // Furniture: a row of "slots" in each room, each with a random piece
    // (never the same piece twice in a row). Wider screens get more slots.
    const options = DECOR[tier];
    const slots = [];
    for (let x = SHAFT_X - 8 - SLOT_W + 4; x >= 2; x -= SLOT_W) slots.push(x);          // left room
    for (let x = ROOM_R + 6; x + SLOT_W - 6 <= W; x += SLOT_W) slots.push(x);           // right room
    const streetDoor = Math.min(...slots);
    let previous = -1;
    const placed = [];   // (for the residents: where the furniture stands)
    for (const x of slots) {
      if (spirit && x === ROOM_R + 6) continue;   // (up there, open sky beside the column on the right: the record sun's)
      let pick = Math.floor(rnd() * options.length);
      if (pick === previous) pick = (pick + 1) % options.length;
      previous = pick;
      let piece = n === 0 && x === streetDoor && !glimpsing ? lobbyDoor : options[pick]; // the way in from the street
      if (spirit && n === spiritFloor() && x === SHAFT_X - 8 - SLOT_W + 4) piece = spiritGhost;   // the Spirit Realm's one ghost
      piece(x, floorY, P, rnd, n);
      placed.push({ x, piece });
    }

    // Floor slabs (in the Spirit Realm, a full, bright bank of cloud)
    for (const [x0, x1] of ROOMS) {
      if (spirit) { spiritCloudFloor(x0, x1, floorY, n); continue; }
      rect(x0, floorY, x1 - x0, 3, P.floor);
      rect(x0, floorY, x1 - x0, 1, P.floorTop);
    }

    if (!spirit) { // (in the Spirit Realm the shaft is a column of soft light, drawn with the sky)
      // The shaft: dark column with guide rails and a closed landing door
      rect(SHAFT_X, top, SHAFT_W, FLOOR_H, P.shaft);
      rect(SHAFT_X + 2, top, 1, FLOOR_H, P.rail);
      rect(SHAFT_X + SHAFT_W - 3, top, 1, FLOOR_H, P.rail);
      rect(CAR_X, floorY - CAR_H + 1, CAR_W, CAR_H - 1, P.wallDark);
      rect(CAR_X + CAR_W / 2, floorY - CAR_H + 1, 1, CAR_H - 1, P.shaft);
      rect(CAR_X - 2, floorY, CAR_W + 4, 1, P.floorTop);
    }

    // Floor number plate next to the shaft (soft lilac with pearl digits in the Spirit Realm)
    const label = floorLabel(n);
    const plateW = textWidth(label) + 4;
    const glowColor = spirit ? SPIRIT.goldDeep : P.digit;
    rect(SHAFT_X - plateW - 2, top + 3, plateW, 9, spirit ? SPIRIT.plate : '#000000');
    text(label, SHAFT_X - plateW, top + 5, P.digit);
    live(() => { // a faint glow on each beat
      const glow = vibe.real ? vibe.on * vibe.pulse : 0;
      if (glow < 0.05) return;
      text(label, SHAFT_X - plateW, top + 5, mix(P.digit, '#ffffff', 0.45 * glow));
      ctx.globalAlpha = 0.35 * glow;
      rect(SHAFT_X - plateW - 3, top + 2, plateW + 2, 1, glowColor);
      rect(SHAFT_X - plateW - 3, top + 12, plateW + 2, 1, glowColor);
      rect(SHAFT_X - plateW - 3, top + 3, 1, 9, glowColor);
      rect(SHAFT_X - 2, top + 3, 1, 9, glowColor);
      ctx.globalAlpha = 1;
    }, [SHAFT_X - plateW - 3, top + 2, plateW + 2, 11], true);

    // The residents: drawn last, on top, and only while the car stands at this floor for a song
    for (const spot of glimpsing ? [] : residentSpots(tier, n, floorY, placed)) {
      live(() => { if (residentsAt === n && shown >= target) drawResidentAt(spot, tier); }, [spot.x - 1, floorY - RESIDENT_REACH, spot.w + 2, RESIDENT_REACH]);
    }
  }

  // ---------- the residents ----------
  // Where they stand on floor n: at most one in each room, in the part the
  // close-up shows, as near the shaft as they can be with nothing in the way
  // (no furniture at their height, a few pixels clear of the shaft; the number
  // plate is above their heads, the rider inside the car). None where there's
  // no room, none in the Spirit Realm, and none at all with CONFIG.residents off.
  const residentsOn = () => typeof CONFIG !== 'undefined' && Boolean(CONFIG.residents) && typeof drawResident === 'function';
  // a piece of furniture -> the columns it fills from the floor up to a resident's
  // forehead (from its slot's x): a window whose sill is just at the top of their head is fine
  const footprints = new Map();
  function footprint(piece) {
    let cols = footprints.get(piece);
    if (cols) return cols;
    cols = new Set();
    const saved = [ctx, recording];
    recording = null;
    ctx = { fillStyle: '', globalAlpha: 1, fillRect(x, y, w, h) { if (y < 0 && y + h > -RESIDENT_H + 1) for (let c = x; c < x + w; c++) cols.add(c); } };
    try { piece(0, 0, PALETTES[0], seededRandom(1), 1); } finally { [ctx, recording] = saved; }
    footprints.set(piece, cols);
    return cols;
  }
  function residentSpots(tier, n, floorY, placed) {
    if (!residentsOn() || n < 0) return [];
    const kind = RESIDENT_FOR_TIER[tier];
    if (kind === null || kind === undefined) return [];
    const w = residentWidth(kind);
    const busy = new Set();
    for (const { x, piece } of placed) for (const c of footprint(piece)) busy.add(x + c);
    const clear = (x) => { for (let c = x - 1; c <= x + w; c++) if (busy.has(c)) return false; return true; };
    // the close-up's view (see present()): W / CLOSE_UP wide, the car where it was
    const ax = CAR_X + CAR_W / 2;
    const viewL = Math.ceil(ax - ax / CLOSE_UP) + 1;
    const viewR = Math.floor(ax - ax / CLOSE_UP + W / CLOSE_UP) - 1;
    const GAP = 3;   // pixels clear of the shaft
    const spots = [];
    for (let x = SHAFT_X - GAP - w; x >= Math.max(1, viewL); x--) {   // the left room, outward from the shaft
      if (clear(x)) { spots.push({ x, w, kind, flip: true, side: 0, look: n * 3 + 1 }); break; }
    }
    for (let x = ROOM_R + GAP; x + w <= Math.min(W - 1, viewR); x++) {   // the right room
      if (clear(x)) { spots.push({ x, w, kind, flip: false, side: 1, look: n * 3 + 5 }); break; }
    }
    lastSpots.set(n, spots.map((spot) => ({ x: spot.x, w: spot.w, side: spot.side, kind: spot.kind })));
    return spots.map((spot) => ({ ...spot, foot: floorY, seed: seededRandom(n * 31 + spot.side * 7 + 3)() }));
  }
  const lastSpots = new Map();   // (for the tests: where they stand on each floor drawn so far)
  // One resident, this frame: bobbing (left room) or stepping (right room) on
  // the beat while the music plays, more often when it's louder; standing calm
  // otherwise, with a blink now and then and the odd shift of weight. Reduced
  // motion: they only blink.
  function residentMove(spot) {
    if (reduceMotion) return 'stand';
    const strength = vibe.on * (0.35 + 0.65 * vibe.level);
    if (strength > 0.12) {
      const lag = spot.side ? 0.12 : 0;   // (the two never move quite together)
      let b = vibe.beat - lag;
      let bar = vibe.bar;
      if (b < 0) { b += 1; bar -= 1; }
      const every = strength > 0.4 ? 1 : 2;   // quieter: every other beat
      if (((bar % every) + every) % every) return 'stand';
      if (spot.side === 0) return b < 0.4 ? 'dip' : 'stand';
      return b < 0.5 ? (Math.floor(bar / every) % 2 ? 'left' : 'right') : 'stand';
    }
    const cycle = 6.5 + spot.seed * 4;
    const t = time + spot.seed * 20;
    if (t % cycle < 1.1) return Math.floor(t / cycle) % 2 ? 'left' : 'right';
    return 'stand';
  }
  function drawResidentAt(spot, tier) {
    const t = time + spot.seed * 9;
    drawResident(rect, {
      kind: spot.kind, x: spot.x, foot: spot.foot, look: spot.look, flip: spot.flip,
      frame: residentMove(spot),
      blink: t % (3.4 + spot.seed * 2.2) < 0.13,
      exclaim: time - exclaimAt < EXCLAIM ? RESIDENT_EXCLAIM[tier] : null,
    });
  }

  // ---------- the Spirit Realm (floor 150 and up; its colours and pictures are in spirit.js) ----------
  // Past the stars everything is light. There are no walls up here: one sky is
  // drawn behind all its floors (drawSpiritSky()), the floors are banks of cloud
  // with musical things floating over them, the shaft is a column of soft light
  // and the car hangs from golden harp strings.
  const spiritFloor = () => (typeof TIERS !== 'undefined' ? TIERS[TIERS.length - 1].from : 150);
  const SKY_PARALLAX = 0.35;   // the sky's bands scroll at this share of the floors' speed (for depth)

  // A small picture painted once into an offscreen canvas, then copied in:
  // paint(rect) draws it at (0, 0), w × h. See-through copies are fine here.
  // While a floor is being recorded or tested (ctx isn't the canvas), or with no
  // offscreen canvases at all, it's painted straight in instead.
  function picture(key, w, h, paint, x, y, sx = 0, sy = 0, sw = w, sh = h) {
    if (ctx === screen && canCache) {
      let p = pictures.get(key);
      if (!p) {
        p = makeCanvas(w, h);
        const pctx = p.getContext('2d');
        paint((px, py, pw, ph, color) => { pctx.fillStyle = color; pctx.fillRect(Math.round(px), Math.round(py), Math.round(pw), Math.round(ph)); });
        pictures.set(key, p);
      }
      if (sw > 0 && sh > 0) ctx.drawImage(p, sx, sy, sw, sh, Math.round(x), Math.round(y), sw, sh);
      return;
    }
    paint((px, py, pw, ph, color) => {
      // (only the part asked for)
      const x0 = Math.max(px, sx), y0 = Math.max(py, sy);
      const x1 = Math.min(px + pw, sx + sw), y1 = Math.min(py + ph, sy + sh);
      if (x1 > x0 && y1 > y0) rect(x + x0 - sx, y + y0 - sy, x1 - x0, y1 - y0, color);
    });
  }
  // One of spirit.js's little pictures (blink: eyes shut)
  function spiritPicture(name, x, y, blink = false) {
    const P = SPIRIT_PICTURES[name];
    const w = Math.max(...P.rows.map((r) => r.length));
    picture(`${name}:${blink ? 1 : 0}`, w, P.rows.length, (r) => {
      P.rows.forEach((row, ry) => [...row].forEach((ch, cx) => {
        if (ch === '.') return;
        r(cx, ry, 1, 1, P.colors[ch === 'e' && blink ? 'h' : ch]);
      }));
    }, x, y);
  }
  // A small spinning record (8 steps a turn)
  function spiritVinyl(cx, cy, r, turn, label) {
    const step = Math.floor(turn * 8) % 8;
    picture(`vinyl${r}${label}:${step}`, r * 2 + 1, r * 2 + 1, (p) => drawSpiritVinyl(p, r, r, r, step / 8, label), cx - r, cy - r);
  }
  // The see-through harp: its frame, then its strings, which shimmer in a ripple on
  // each beat (and now and then by themselves, as if someone were playing it)
  function spiritHarp(hx, fy, strings, seed) {
    ctx.globalAlpha = 0.72;
    picture('harp', 18, 27, (p) => paintSpiritHarp(p, 0, 26), hx, fy - 26);
    let phase = -1;   // where the ripple is across the strings (0 = first string)
    let strength = 0;
    if (vibe.real && vibe.on > 0.1) { phase = vibe.beat * 6; strength = vibe.on * (0.5 + 0.5 * vibe.level); }
    else if (!vibe.real && music) { phase = ((time * 2) % 1) * 6; strength = 0.8; }
    else { const t = (time + seed * 7) % 5; if (t < 1) { phase = t * 7; strength = 0.6; } }   // a glissando every few seconds
    strings.forEach(([sx, top, bottom], i) => {
      const s = strength * Math.max(0, 1 - Math.abs(phase - i) * 0.9);
      ctx.globalAlpha = 0.8;
      const color = s > 0.05 ? mix('#b5a4ec', SPIRIT.goldDeep, Math.min(1, s * 1.4)) : '#b5a4ec';
      const wobble = !reduceMotion && s > 0.5 && Math.floor(time * 30) % 2 ? 1 : 0;   // a plucked string quivers
      const mid = Math.round((top + bottom) / 2);
      rect(sx, top, 1, mid - top - 2, color);
      rect(sx + wobble, mid - 2, 1, 5, color);
      rect(sx, mid + 3, 1, bottom - mid - 2, color);
    });
    ctx.globalAlpha = 1;
  }
  // Glowing notes drifting about each room like fireflies (gold, rose and lilac),
  // glowing brighter on the beat. Reduced motion: they stay put and only glow.
  function spiritFireflies(top, rnd) {
    for (const [x0, x1] of ROOMS) {
      const w = x1 - x0;
      const count = Math.max(1, Math.round(w / 36));
      for (let i = 0; i < count; i++) {
        const fx = Math.round(x0 + 6 + rnd() * Math.max(1, w - 14));
        const fy = Math.round(top + 5 + rnd() * 10);
        const phase = rnd() * 6.28;
        const color = SPIRIT_ACCENTS[Math.floor(rnd() * 3)];
        live(() => {
          const drift = reduceMotion ? 0 : 1;
          const x = fx + Math.round(drift * 4 * Math.sin(time * 0.7 + phase));
          const y = fy + Math.round(drift * 2 * Math.sin(time * 1.1 + phase * 1.7));
          const hit = vibe.real && vibe.on > 0.02 ? lightHit() : 0;
          ctx.globalAlpha = Math.min(0.75, 0.2 + 0.12 * Math.sin(time * 2.3 + phase) + 0.45 * hit);
          rect(x - 1, y - 1, 5, 6, SPIRIT.gold);   // its glow
          ctx.globalAlpha = 1;
          const c = vibe.hurry > 0 ? lit(color) : color;
          NOTE_GLYPHS[0].forEach((row, r) => [...row].forEach((ch, k) => { if (ch === 'c') rect(x + k, y + r, 1, 1, c); }));
        }, [fx - 5, fy - 3, 13, 10]);
      }
    }
  }
  // The floor: a full, bright bank of cloud with puffs along its top, different on each floor
  function spiritCloudFloor(x0, x1, floorY, n) {
    rect(x0, floorY, x1 - x0, 3, SPIRIT.cloud);
    rect(x0, floorY + 2, x1 - x0, 1, SPIRIT.cloudShade);
    let i = 0;
    for (let x = x0 - 4 + ((n * 5) % 9); x < x1; x += 8 + ((n + i) % 3) * 2, i++) {
      const w = 7 + ((n * 3 + i * 5) % 5);
      const h = 2 + ((n + i * 2) % 3);
      const a = Math.max(x0, x);
      const b = Math.min(x1, x + w);
      if (b <= a) continue;
      rect(a, floorY - h, b - a, h, SPIRIT.cloud);
      const c = Math.max(x0, x + 1);
      const d = Math.min(x1, x + w - 1);
      if (d > c) rect(c, floorY - h - 1, d - c, 1, SPIRIT.cloud);
      if (x + w - 2 >= x0 && x + w - 2 < x1) rect(x + w - 2, floorY - h + 1, 1, h - 1, SPIRIT.cloudShade);
    }
  }

  // The sky behind every Spirit Realm floor in view (rows -8 … bottom: the bottom of
  // its first floor; the Orbital Deck below stays as it is). Back to front:
  //   the bands, a layer of sky repeated upward, scrolling slower than the floors
  //   (at the realm's first floor its pale gold sits just above the car's floor);
  //   the golden record, rising behind the building like a sun as you climb, turning,
  //   partly behind its clouds; slanted rays of light drifting across; two music
  //   staffs flowing in a gentle wave with notes riding them that step on the beat;
  //   the covers of the ride's songs; and the shaft's column of soft light.
  function drawSpiritSky(bottom) {
    const SF = spiritFloor();
    const C = SPIRIT_LAYER;
    // 1. the bands
    const scroll = BASE_Y + 1 - (C - SPIRIT_BANK) + (shown - SF) * FLOOR_H * SKY_PARALLAX;
    for (let y = Math.round(scroll - Math.ceil((scroll + 8) / C) * C); y < bottom; y += C) {
      picture('skyLayer', W, C, (p) => paintSpiritLayer(p, W, 0), 0, y, 0, 0, W, Math.min(C, bottom - y));
    }
    // 2. the record sun and the clouds in front of it
    const r = Math.max(11, Math.min(15, Math.round(W * 0.08)));   // (it fits between two cloud floors)
    const cx = ROOM_R + r + 6;
    const cy = BASE_Y - r + 2;   // risen just above the car's floor, its foot behind clouds
    const turn = reduceMotion ? 0.1 : (time / 10 + sunExtra) % 1;   // (faster in the Ascension: see sunExtra)
    const step = Math.floor(turn * 16) % 16;
    picture(`record${r}:${step}`, r * 2 + 3, r * 2 + 3, (p) => drawSpiritRecord(p, r + 1, r + 1, r, step / 16), cx - r - 1, cy - r - 1);
    picture(`sunClouds${r}`, r * 3 + 8, Math.round(r * 0.9) + 6, (p) => {
      const y = Math.round(r * 0.9) + 5;
      drawSpiritCloud(p, 0, y, Math.round(r * 1.3));
      drawSpiritCloud(p, Math.round(r * 0.9), y - 2, Math.round(r * 1.1));
      drawSpiritCloud(p, Math.round(r * 1.8), y + 1, Math.round(r * 1.2));
    }, cx - Math.round(r * 1.45), cy + Math.round(r * 0.25));
    // 3. rays of light, slanting and drifting slowly across
    const rayH = H + 16;
    const slant = 0.36;
    const rayW = Math.round(H * slant) + 14;
    ctx.globalAlpha = 0.32;
    for (const share of [0.08, 0.46, 0.83]) {
      const x = ((share * (W + rayW) + (reduceMotion ? 0 : time * 1.2)) % (W + rayW)) - rayW;
      picture(`ray${H}`, rayW, rayH, (p) => { for (let y = 0; y < rayH; y++) p(Math.round(y * slant), y, 12, 1, SPIRIT.pearl); }, x, -8, 0, 0, rayW, Math.max(0, Math.min(rayH, bottom + 8)));
    }
    ctx.globalAlpha = 1;
    // 4. the staffs, and the notes riding them
    const flow = reduceMotion ? 0 : time * 5;
    const wave = SPIRIT_STAFF_WAVE;
    const staffH = SPIRIT_STAFF_GAP * 4 + 7;
    STAFFS.forEach((above, k) => {
      const sy = BASE_Y - above;
      if (sy - 4 > bottom) return;
      picture(`staff${W}`, W + wave, staffH, (p) => {
        for (let x = 0; x < W + wave; x++) for (let l = 0; l < 5; l++) p(x, 3 + l * SPIRIT_STAFF_GAP + spiritStaffWave(x), 1, 1, SPIRIT.line);
      }, -((flow + k * 37) % wave), sy - 3, 0, 0, W + wave, staffH);
      for (let j = 0; j < 3; j++) {
        const nx = Math.round(((j * (W + 24)) / 3 + k * 29 - (reduceMotion ? 0 : flow) + 4 * (W + 24)) % (W + 24)) - 12;
        // which line or space: a little tune, one step on each beat while the music plays
        const beats = !reduceMotion && (vibe.real ? vibe.on > 0.1 : music) ? (vibe.real ? vibe.bar : Math.floor(time * 2)) : 0;
        const pitch = STAFF_TUNE[(beats + j * 3 + k * 5) % STAFF_TUNE.length];
        const ny = sy + SPIRIT_STAFF_GAP * 4 - Math.round(pitch * SPIRIT_STAFF_GAP / 2) + spiritStaffWave(nx + ((flow + k * 37) % wave)) - 5;
        spiritPicture(j % 2 ? 'staffNoteGold' : 'staffNote', nx - 1, ny);
      }
    });
    // 5. the covers of the songs played this ride, floating in the sky
    covers.forEach((cover, i) => {
      if (!cover.picture || i >= COVER_SPOTS.length) return;
      const [side, d, above] = COVER_SPOTS[i];
      const x = side < 0 ? SHAFT_X - d - 12 : ROOM_R + d;
      const y = BASE_Y - above + (reduceMotion ? 0 : Math.round(1.2 * Math.sin(time * 0.8 + i * 1.9)));
      if (y > bottom) return;
      rect(x, y, 12, 12, COVER_FRAMES[i % COVER_FRAMES.length]);
      if (ctx === screen) ctx.drawImage(cover.picture, x + 1, y + 1);
    });
    // 6. the shaft: a column of soft light
    ctx.globalAlpha = 0.45;
    rect(SHAFT_X, -8, SHAFT_W, bottom + 8, SPIRIT.pearl);
    ctx.globalAlpha = 0.3;
    rect(SHAFT_X + 7, -8, SHAFT_W - 14, bottom + 8, SPIRIT.pearl);
    ctx.globalAlpha = 1;
  }
  // The staffs: how far above the car's floor each one flows (one in the close-up, one higher up)
  const STAFFS = [56, 100];
  // The notes' little tune: steps between the staff's lines and spaces (0 = the bottom line)
  const STAFF_TUNE = [2, 3, 4, 5, 4, 3, 5, 6, 7, 6, 4, 2, 3, 5, 4, 1];
  // Where each cover floats: [side of the shaft, pixels from it, pixels above the car's floor]
  const COVER_SPOTS = [[-1, 12, 46], [1, 10, 62], [-1, 40, 80], [1, 44, 92], [-1, 22, 106]];
  const COVER_FRAMES = [SPIRIT.rose, '#a8d4f6', SPIRIT.mint, SPIRIT.gold, SPIRIT.lilac];

  // The arrival, the first time a ride crosses into the Spirit Realm: until then
  // it's hidden behind its veil, dark; as the car nears it on the climb, the stars
  // streak down past it; at its first floor a soft flash (never a strobe), and
  // the scene has flipped from dark to light. The fast replay gets a quick
  // version; with reduced motion, no streaks or flash: just a fade to light.
  function drawStreaks(lightBottom) {   // (it's dark below lightBottom: -Infinity while the realm is veiled)
    if (reduceMotion) return;
    const SF = spiritFloor();
    let a = 0;
    if (!spiritDone && target >= SF && shown < SF && shown < target) {
      const span = topSpeed > 18 ? 12 : 5;   // (the fast replay starts them sooner, so they're seen at all)
      a = Math.max(0, Math.min(1, (shown - (SF - span)) / span));
    } else if (spiritDone && time - spiritAt < 0.3) a = 1 - (time - spiritAt) / 0.3;
    if (a <= 0) return;
    const count = Math.round(W / 6);
    for (let i = 0; i < count; i++) {
      const rnd = seededRandom(i * 7 + 3);
      const x = Math.floor(rnd() * W);
      const speed = 260 + rnd() * 320;
      const len = Math.round(5 + a * (10 + rnd() * 16));
      const y = Math.round(((rnd() * (H + 60) + time * speed * (0.6 + a)) % (H + 60)) - 30);
      const from = Math.max(0, lightBottom);   // only where it's dark
      if (y + len <= from) continue;
      const top = Math.max(from, y);
      ctx.globalAlpha = 0.45 * a;
      rect(x, top, 1, y + len - top, '#cfe4ff');
      const head = Math.max(top, y + len - 4);
      ctx.globalAlpha = Math.min(1, 1.1 * a);
      rect(x, head, 1, y + len - head, '#ffffff');
    }
    ctx.globalAlpha = 1;
  }
  // Before a ride first reaches the Spirit Realm, all of it is hidden: dark, with
  // stars (they scroll with the floors)...
  function drawVeiledRealm(bottom, first, last) {
    rect(0, -8, W, bottom + 8, '#05050f');
    for (let n = Math.max(first, spiritFloor()); n <= last; n++) {
      const floorBottom = Math.round(BASE_Y + 3 + (shown - n) * FLOOR_H);
      const rnd = seededRandom(n * 13 + 5);
      for (let i = 0; i < Math.round(W / 22); i++) {
        const x = Math.floor(rnd() * W);
        const y = floorBottom - 2 - Math.floor(rnd() * (FLOOR_H - 3));
        const twinkle = Math.sin(time * 2.6 + i * 1.9 + n) > -0.2;
        if (y < bottom && twinkle) rect(x, y, 1, 1, i % 4 ? '#ffffff' : '#cdb8ff');
      }
    }
  }
  // ...and at its first floor a shimmering veil: pearl, rose and lilac light, with
  // threads of light that brighten and fade (still, with reduced motion).
  function drawVeil(y) {
    ctx.globalAlpha = 0.3;
    rect(0, y - 9, W, 3, SPIRIT.rose);
    ctx.globalAlpha = 0.45;
    rect(0, y - 6, W, 3, SPIRIT.lilac);
    ctx.globalAlpha = 0.9;
    rect(0, y - 3, W, 3, SPIRIT.pearl);
    ctx.globalAlpha = 0.35;
    rect(0, y, W, 2, SPIRIT.lilac);
    for (let i = 0, x = 2; x < W; x += 5, i++) {
      const a = 0.5 + 0.5 * Math.sin((reduceMotion ? 0 : time * 3) + i * 1.7);
      if (a < 0.2) continue;
      ctx.globalAlpha = 0.75 * a;
      rect(x, y - 8 - (i % 4), 1, 9 + (i % 4) * 2, i % 3 === 0 ? SPIRIT.mint : i % 3 === 1 ? SPIRIT.pearl : SPIRIT.rose);
    }
    ctx.globalAlpha = 1;
  }
  // The flash: the light from above grows as the car nears the veil, peaks as it
  // goes through (hiding the flip from dark to light) and fades away. One soft
  // swell, never flickering. (With reduced motion: none; see drawBuilding().)
  function drawArrivalLight() {
    if (reduceMotion) return;
    const quick = spiritDone ? spiritQuick : topSpeed > 18;
    const peak = quick ? 0.5 : 0.7;
    let a = 0;
    if (!spiritDone && target >= spiritFloor() && shown < spiritFloor() && shown < target) {
      const span = quick ? 12 : 5;
      a = 0.45 * peak * Math.pow(Math.max(0, (shown - (spiritFloor() - span)) / span), 3);
    } else if (spiritDone) {
      const t = time - spiritAt;
      const length = quick ? 0.35 : 0.9;
      if (t >= 0 && t < length) a = peak * Math.pow(1 - t / length, 2);
    }
    if (a <= 0.01) return;
    ctx.globalAlpha = a;
    rect(0, 0, W, H, SPIRIT.pearl);
    ctx.globalAlpha = 1;
  }

  // The cover of a song just played (its artwork URL), for the Spirit Realm's sky.
  // It's loaded with crossOrigin 'anonymous'; if that fails, or the picture can't
  // be read back (which would leave the canvas unreadable), it's simply left out.
  function addCover(url) {
    if (!url || covers.length >= COVER_SPOTS.length) return;
    const cover = { picture: null };
    covers.push(cover);
    if (typeof Image === 'undefined') return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const c = makeCanvas(10, 10);
      if (!c || !covers.includes(cover)) return;
      try {
        const cctx = c.getContext('2d');
        cctx.imageSmoothingEnabled = true;
        cctx.drawImage(img, 0, 0, 10, 10);
        cctx.getImageData(0, 0, 1, 1);   // throws if it would make the canvas unreadable
        cover.picture = c;
        loop.wake();
      } catch (e) { /* left out */ }
    };
    img.src = String(url).replace(/\/\d+x\d+bb\./, '/60x60bb.');
  }

  // ---------- the still parts of each floor, drawn once ----------
  // The first time a floor comes into view, paintFloor() is run once with
  // rect() writing into a list instead of the canvas. The still parts become a
  // small offscreen picture (a "layer"); the moving parts are kept as functions.
  // Each frame copies the layers in and runs the moving parts, which reproduces
  // the original exactly: a moving part is drawn after the still picture when
  // nothing still that comes after it in paintFloor() overlaps its box, and
  // between two layers (in its original place) when something does.
  // Only floors near the camera are kept; resize() empties the cache.
  // To add something animated to a floor, draw it with live(() => ..., [x, y, w, h]),
  // the box being everywhere it can ever draw: it then costs only its own drawing
  // each frame. Something that only moves to the music (a light reacting to the
  // beat) adds `true`: live(() => ..., box, true), and must draw nothing unless
  // lightsReact(). The pixel tests check every box (checkLiveBoxes).
  const CACHE_FLOORS = 16;        // (floorCache is declared at the top)
  const makeCanvas = (w, h) => {
    if (typeof document !== 'undefined' && document.createElement) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    }
    if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, h);
    return null;
  };
  const canCache = Boolean(makeCanvas(1, 1));
  let recording = null;           // the floor being recorded: still rectangles and moving parts, in order
  let recordingMusic = false;     // … with the parts that only move to the music?

  // A stand-in for the canvas while recording: it writes the rectangles down.
  const recorder = {
    fillStyle: '#000000',
    globalAlpha: 1,
    fillRect(x, y, w, h) {
      if (this.globalAlpha !== 1) throw new Error('see-through drawing belongs in live()');
      recording.push({ x: Math.min(x, x + w), y: Math.min(y, y + h), w: Math.abs(w), h: Math.abs(h), color: this.fillStyle });
    },
  };

  // musicOnly: a part that draws only while the lights move to the music (or in
  // a song's last five seconds), and nothing otherwise. Each floor is recorded
  // without these (exactly as it always was, in as few layers as before) and,
  // once the lights react, with them: the quiet building costs no more than it did.
  function live(fn, box, musicOnly = false) {
    if (!recording) { fn(); return; }  // drawing straight to the canvas: just draw it
    if (musicOnly && !recordingMusic) return;
    const [x, y, w, h] = box;
    recording.push({ fn, box: { x: Math.floor(x), y: Math.floor(y), w: Math.ceil(x + w) - Math.floor(x), h: Math.ceil(y + h) - Math.floor(y) } });
  }

  const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  // Record a floor drawn with its top at y = 0: a list of layers and moving parts.
  function recordFloor(n, withMusic = false) {
    const items = [];
    recording = items;
    recordingMusic = withMusic;
    ctx = recorder;
    recorder.globalAlpha = 1;
    try {
      paintFloor(n, FLOOR_H);
    } finally {
      ctx = screen;
      recording = null;
    }
    // Which moving parts can go on top of everything? Work back from the end:
    // a part can move up if nothing still after it, and no part after it that
    // has to stay where it is, touches its box.
    const stays = new Set();
    for (let i = items.length - 1; i >= 0; i--) {
      if (!items[i].fn) continue;
      for (let j = i + 1; j < items.length; j++) {
        const other = items[j];
        if ((!other.fn || stays.has(other)) && overlaps(items[i].box, other.fn ? other.box : other)) { stays.add(items[i]); break; }
      }
    }
    const layers = [];
    let still = [];
    const finish = () => { if (still.length) { const layer = makeLayer(still); if (layer) layers.push(layer); still = []; } };
    for (const item of items) {
      if (!item.fn) still.push(item);
      else if (stays.has(item)) { finish(); layers.push(item.fn); }
    }
    finish();
    for (const item of items) if (item.fn && !stays.has(item)) layers.push(item.fn);
    layers.parts = items.filter((item) => item.fn); // (for checkLiveBoxes)
    return layers;
  }

  // Paint still rectangles into one small offscreen picture.
  function makeLayer(rects) {
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
    for (const r of rects) {
      x0 = Math.min(x0, r.x); x1 = Math.max(x1, r.x + r.w);
      y0 = Math.min(y0, r.y); y1 = Math.max(y1, r.y + r.h);
    }
    x0 = Math.max(x0, 0); x1 = Math.min(x1, W);   // the canvas would cut off the rest anyway
    if (x1 <= x0 || y1 <= y0) return null;
    const picture = makeCanvas(x1 - x0, y1 - y0);
    const pctx = picture.getContext('2d');
    for (const r of rects) {
      pctx.fillStyle = r.color;
      pctx.fillRect(r.x - x0, r.y - y0, r.w, r.h);
    }
    return { picture, x: x0, y: y0 };
  }

  // For the tests: run every moving part of the floors in the cache at these
  // times and list any that drew outside its box.
  // `states`: music states to try each moving part in, e.g. { real: true, on: 1, pulse: 1 }.
  function checkLiveBoxes(times, states = [{}]) {
    const problems = [];
    const saved = time;
    const savedVibe = { ...vibe, bands: Float32Array.from(vibe.bands) };
    for (const state of states) {
    Object.assign(vibe, savedVibe, state);
    if (state.bands) vibe.bands = Float32Array.from(state.bands); else vibe.bands = Float32Array.from(savedVibe.bands);
    for (const n of new Set([...floorCache.keys(), ...musicCache.keys()])) {
      for (const part of recordFloor(n, true).parts) {
        const probe = {
          fillStyle: '', globalAlpha: 1,
          fillRect(x, y, w, h) {
            const r = { x: Math.min(x, x + w), y: Math.min(y, y + h), w: Math.abs(w), h: Math.abs(h) };
            const b = part.box;
            if (r.w && r.h && (r.x < b.x || r.y < b.y || r.x + r.w > b.x + b.w || r.y + r.h > b.y + b.h)) problems.push({ floor: n, box: b, drew: r, time });
          },
        };
        ctx = probe;
        try { for (const t of times) { time = t; part.fn(); } } finally { ctx = screen; }
      }
    }
    }
    time = saved;
    Object.assign(vibe, savedVibe);
    return problems;
  }

  function drawFloor(n, bottom) {
    const top = bottom - FLOOR_H;
    if (bottom < 0 || top > H) return;
    if (!canCache) { paintFloor(n, bottom); return; }
    const cache = glimpsing ? (lightsReact() ? glimpseMusic : glimpseCache) : lightsReact() ? musicCache : floorCache;
    let layers = cache.get(n);
    if (layers) cache.delete(n);   // (re-added below: the Map keeps the most recent last)
    else layers = recordFloor(n, cache === musicCache);
    cache.set(n, layers);
    if (cache.size > CACHE_FLOORS) cache.delete(cache.keys().next().value);
    for (const layer of layers) {
      if (typeof layer === 'function') {
        ctx.save();
        ctx.translate(0, top);
        layer();
        ctx.restore();
      } else {
        ctx.drawImage(layer.picture, layer.x, top + layer.y);
      }
    }
  }

  // ---------- the elevator car (it gets fancier too) ----------
  // The doors, shut. Each zone has its own pattern.
  function doorFace(tier, x, doorY, doorH) {
    const P = PALETTES[tier];
    rect(x + 3, doorY, 24, doorH, P.carHi);
    rect(x + 15, doorY, 1, doorH, P.carDark);
    if (tier === 0) { // rusty cage gate
      for (let i = 0; i < 8; i++) if (i !== 5) rect(x + 4 + i * 3, doorY, 1, doorH, P.carDark);
      rect(x + 3, doorY + 6, 24, 1, P.carDark);
      rect(x + 22, doorY + 3, 3, 2, '#4a2a12');
      rect(x + 5, doorY + 9, 2, 2, '#4a2a12');
    } else if (tier === 1) { // wood panels
      rect(x + 5, doorY + 2, 8, doorH - 4, P.car);
      rect(x + 18, doorY + 2, 8, doorH - 4, P.car);
    } else if (tier === 2) { // brass with diamonds
      for (const dx of [9, 21]) {
        rect(x + dx, doorY + 4, 1, 1, P.carDark);
        rect(x + dx - 1, doorY + 5, 3, 1, P.carDark);
        rect(x + dx, doorY + 6, 1, 1, P.carDark);
      }
    } else if (tier === 3) { // chrome with glass windows
      rect(x + 5, doorY + 2, 8, 6, '#7ec8f0');
      rect(x + 18, doorY + 2, 8, 6, '#7ec8f0');
      rect(x + 6, doorY + 3, 1, 2, '#ffffff');
      rect(x + 19, doorY + 3, 1, 2, '#ffffff');
    } else if (tier === 4) { // gold with sparkles
      for (let i = 0; i < 4; i++) {
        const on = Math.sin(time * 6 + i * 2) > 0.5;
        rect(x + 5 + i * 6, doorY + 3 + (i % 2) * 6, 1, 1, on ? '#ffffff' : P.car);
      }
    } else if (tier === 5) { // neon stripe
      rect(x + 5, doorY + 2, 20, 1, '#ff3ad0');
    } else if (tier === 6) { // pearl, a golden trim and a little golden note on each door
      rect(x + 3, doorY + 1, 24, 1, P.carDark);
      for (const dx of [8, 20]) {
        NOTE_GLYPHS[0].forEach((row, r) => [...row].forEach((ch, k) => { if (ch === 'c') rect(x + dx + k, doorY + 4 + r, 1, 1, SPIRIT.goldDeep); }));
      }
    }
  }

  // The speakers pump in time with the music (well, at about 120 beats a minute).
  const beat = () => music && (time * 2) % 1 < 0.3;

  // Inside the car: a lit cabin with a handrail and a speaker on each side.
  function cabin(tier, x, doorY, doorH) {
    const P = PALETTES[tier];
    const base = tier === 6 ? '#c8b8ff' : P.car;
    rect(x + 3, doorY, 24, doorH, shade(base, 0.45));
    rect(x + 3, doorY + doorH - 2, 24, 2, shade(base, 0.65));       // the floor
    rect(x + 3, doorY + 8, 24, 1, P.trim);                         // handrail
    const flash = flashColor ? Math.max(0, 1 - (time - flashAt) / FLASH) : 0;   // a right answer
    const ceiling = tier === 6 ? SPIRIT.pearl : '#ffffff';
    rect(x + 6, doorY, 18, 1, flash > 0 ? mix(ceiling, flashColor, flash) : ceiling);   // ceiling light
    ctx.globalAlpha = 0.18 + 0.32 * flash;
    rect(x + 4, doorY + 1, 22, doorH - 3, flash > 0 ? mix(P.light, flashColor, flash) : P.light);
    ctx.globalAlpha = 1;
    if (flash > 0.5) rect(x + 9, doorY + 1, 12, 1, flashColor);   // the light's glow on the ceiling
    if (vibe.real) {
      // The cones pump on the real beat, harder (bigger, brighter) on louder
      // passages. Reduced motion: brighter only, never bigger.
      const hit = vibe.on * vibe.pulse * (0.45 + 0.55 * vibe.level);
      for (const sx of [x + 4, x + 22]) {
        rect(sx, doorY + 2, 4, 5, '#141414');
        const cone = mix('#6a6a6a', '#ffffff', Math.min(1, hit * 1.1));
        if (!reduceMotion && hit > 0.62) rect(sx, doorY + 3, 4, 2, cone);   // pushed right out
        else rect(sx + 1, doorY + 3, 2, 2, cone);
        if (hit > 0.3) {
          const ring = hit > 0.55 ? P.digit : mix('#141414', P.digit, (hit - 0.3) / 0.25);
          rect(sx, doorY + 2, 4, 1, ring);
          rect(sx, doorY + 6, 4, 1, ring);
        }
        rect(sx + 1, doorY + 6, 2, 1, '#3a3a3a');
      }
    } else {
      const pump = beat();
      for (const sx of [x + 4, x + 22]) {
        rect(sx, doorY + 2, 4, 5, '#141414');
        rect(sx + 1, doorY + 3, 2, 2, pump ? '#d8d8d8' : '#6a6a6a'); // the cone moves
        if (pump) { rect(sx, doorY + 2, 4, 1, P.digit); rect(sx, doorY + 6, 4, 1, P.digit); }
        rect(sx + 1, doorY + 6, 2, 1, '#3a3a3a');
      }
    }
    // Your rider, between the speakers: vibing while the music plays (to its
    // real beat, bigger when it's louder). Reduced motion: standing still.
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 3, doorY, 24, doorH);
    ctx.clip();
    const dancing = !reduceMotion && (vibe.real ? vibe.on > 0.05 : music);
    // A reaction plays over the dancing (the newest one), then they go back to it.
    const r = reaction && time - reaction.at < AVATAR_REACTIONS[reaction.name] ? reaction : null;
    if (reaction && !r) reaction = null;
    const look = {
      kind: rider, x: x + 15, foot: doorY + doorH - 2, h: 11, t: time,
      pose: r ? r.name : dancing ? 'vibe' : 'stand',
      k: r ? (time - r.at) / AVATAR_REACTIONS[r.name] : 0,
      still: reduceMotion,
      phones,
      tense: hurrying,
      beat: vibe.real ? vibe.beat : (time * 2) % 1,
      bar: vibe.real ? vibe.bar : Math.floor(time * 2),
      intensity: vibe.real ? vibe.on * (0.2 + 0.8 * vibe.level) : 0.5,
    };
    drawAvatar(rect, look);
    ctx.restore();
    if (halo && doors > 0.35) riderHalo(look);   // (gone as the doors close over them)
  }

  // The Ascension: a little golden halo over the rider's head, just above it on
  // the doorway's top edge (the cabin is barely taller than they are), its ends
  // dipping down either side of their head. It follows their head as they
  // dance; a glint runs along it.
  function riderHalo(look) {
    let top = Infinity;
    let x0 = 0;
    let x1 = 0;
    drawAvatar((x, y, w, h) => {   // (drawn nowhere: just to find the top of their head)
      if (w <= 0 || h <= 0) return;
      if (y < top) { top = y; x0 = x; x1 = x + w; } else if (y === top) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + w); }
    }, look);
    if (top === Infinity) return;
    const left = Math.round((x0 + x1) / 2 - 3.5);
    const y = top - 1;
    rect(left, y, 7, 1, SPIRIT.goldDeep);
    rect(left + 1, y, 5, 1, SPIRIT.gold);
    rect(left - 1, y + 1, 1, 1, SPIRIT.goldDeep);
    rect(left + 7, y + 1, 1, 1, SPIRIT.goldDeep);
    if (!reduceMotion) rect(left + 1 + (Math.floor(time * 8) % 5), y, 1, 1, '#ffffff');
    else rect(left + 3, y, 1, 1, '#fff6d8');
  }

  function drawCar(tier, jitter) {
    const P = PALETTES[tier];
    const x = CAR_X + jitter;
    const y = BASE_Y - CAR_H;

    if (tier === 6) { // the cables are golden harp strings: they shimmer as the car passes
      for (const sx of [x + 7, x + 12, x + 17, x + 22]) {
        rect(sx, 0, 1, y - 2, P.cable);
        if (stringShimmer <= 0) continue;
        const bright = mix(P.cable, '#fff0b8', stringShimmer);
        if (reduceMotion) { rect(sx, 0, 1, y - 2, bright); continue; }   // brighter, nothing running along them
        for (let cy = Math.floor((time * 90 + sx * 5) % 7); cy < y - 3; cy += 7) rect(sx, cy, 1, 2, bright);
      }
      ctx.globalAlpha = 0.3; // a soft golden glow
      rect(x - 2, y - 1, CAR_W + 4, CAR_H + 2, SPIRIT.gold);
      ctx.globalAlpha = 1;
    } else {
      rect(x + 9, 0, 1, y - 2, P.cable);
      rect(x + CAR_W - 10, 0, 1, y - 2, P.cable);
    }
    rect(x + 7, y - 2, CAR_W - 14, 2, P.carDark);

    rect(x, y, CAR_W, CAR_H, P.carDark);
    rect(x + 1, y + 1, CAR_W - 2, CAR_H - 2, P.car);
    if (tier !== 6) rect(x + 1, y + 1, CAR_W - 2, 1, P.carHi);

    // Floor display inside the car
    rect(x + 7, y + 2, CAR_W - 14, 7, tier === 6 ? SPIRIT.plate : '#000000');
    const label = floorLabel(Math.round(shown));
    text(label, x + CAR_W / 2 - textWidth(label) / 2, y + 3, P.digit);
    if (tier !== 6) rect(x + 3, y + 3, 3, 3, arriveGlow > 0 ? '#7fff7f' : '#224422');

    // Doors: shut while moving, open while standing still. Each half slides sideways.
    const doorY = y + 10;
    const doorH = CAR_H - 11;
    if (doors <= 0) {
      doorFace(tier, x, doorY, doorH);
    } else {
      cabin(tier, x, doorY, doorH);
      const shift = Math.round(doors * 12);
      for (const dir of [-1, 1]) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 3, doorY, 24, doorH);
        ctx.clip();
        ctx.translate(dir * shift, 0);
        ctx.beginPath();
        ctx.rect(dir < 0 ? x + 3 : x + 15, doorY, 12, doorH);
        ctx.clip();
        doorFace(tier, x, doorY, doorH);
        ctx.restore();
      }
    }

    // A tiny equalizer on the roof while the music plays: five bars, low to
    // high, in the zone's display colour. Reduced motion: they glow brighter
    // and dimmer instead of growing.
    if (vibe.real && vibe.on > 0.02) {
      const B = vibe.bands;
      const bars = [B[0], (B[1] + B[2]) / 2, B[3], (B[4] + B[5]) / 2, B[6]];
      for (let i = 0; i < 5; i++) {
        const v = bars[i] * vibe.on;
        const bx = x + 10 + i * 2;
        const accent = tier === 6 ? SPIRIT_ACCENTS[i % 3] : null;   // on the pale sky: gold, rose, lilac
        if (reduceMotion) rect(bx, y - 4, 1, 2, accent ? mix(SPIRIT.line, accent, 0.3 + 0.7 * v) : mix(P.carDark, P.digit, 0.3 + 0.7 * v));
        else {
          const h = 1 + Math.round(v * 4);
          rect(bx, y - 2 - h, 1, h, accent || mix(P.carDark, P.digit, Math.min(1, vibe.on * 1.5)));
        }
      }
    }

    if (tier === 2) { // brass lamps on top
      rect(x + 4, y - 4, 2, 2, P.carHi);
      rect(x + CAR_W - 6, y - 4, 2, 2, P.carHi);
    } else if (tier === 5) { // space elevator: neon outline and thrusters
      rect(x - 1, y, 1, CAR_H, P.trim);
      rect(x + CAR_W, y, 1, CAR_H, P.trim);
      rect(x, y - 1, CAR_W, 1, P.trim);
      const flame = Math.sin(time * 30) > 0 ? '#ff3ad0' : '#ffb43a';
      rect(x + 6, BASE_Y, 3, 2, flame);
      rect(x + CAR_W - 9, BASE_Y, 3, 2, flame);
    } else if (tier === 6) { // the halo and sparkles (gold and rose: they have to show on the pale sky)
      const hy = y - 8 + Math.round(Math.sin(time * 2));
      rect(x + 10, hy, 10, 1, SPIRIT.goldDeep);
      rect(x + 8, hy + 1, 2, 1, SPIRIT.goldDeep);
      rect(x + 20, hy + 1, 2, 1, SPIRIT.goldDeep);
      rect(x + 10, hy + 2, 10, 1, SPIRIT.goldDeep);
      for (let i = 0; i < 4; i++) {
        if (Math.sin(time * 4 + i * 1.6) > 0.5) rect(x - 3 + (i % 2) * (CAR_W + 5), y + 4 + i * 5, 1, 1, i % 2 ? SPIRIT.roseDeep : SPIRIT.goldDeep);
      }
    }
  }

  // The notes floating out of the speakers, drawn on top of everything.
  function drawNotes() {
    const up = glimpsing || tierForFloor(Math.floor(shown + 1e-6)) === 6;
    for (const n of notes) {
      ctx.globalAlpha = Math.min(1, Math.max(0, 1.4 - n.age / 1.6));
      const glyph = NOTE_GLYPHS[n.glyph];
      const nx = Math.round(n.x + 2 * Math.sin(n.age * 4 + n.phase));
      const color = noteColor(n, up);
      glyph.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === 'c') rect(nx + c, Math.round(n.y) + r, 1, 1, color); }));
    }
    ctx.globalAlpha = 1;
  }
  // (up in the Spirit Realm, notes still out from below it take its colours too:
  // white and mint wouldn't show on its pale sky)
  const noteColor = (n, up) => (up ? spiritAccent(n.color) : n.color);

  // ---------- animation ----------
  function update(dt) {
    // the residents: about while the car stands where a song started; gone when it moves off
    // (and not drawn on a frame where it has just set off: see paintFloor())
    if (shown < target) { residentsAt = null; residentsCalled = false; }
    else if (residentsCalled) residentsAt = Math.round(shown);
    // the headphones go on or off over 0.4 s (at once with reduced motion)
    const want = phonesOn ? 1 : 0;
    if (phones !== want) phones = reduceMotion ? want : want > phones ? Math.min(1, phones + dt / PHONES_TIME) : Math.max(0, phones - dt / PHONES_TIME);
    // the close-up steps a whole screen pixel per game pixel at a time, toward where it's heading
    const wantScale = closeUp ? Math.round(pixel * CLOSE_UP) : pixel;
    if (zoomScale !== wantScale) {
      if (reduceMotion) zoomScale = wantScale;
      else if (time - zoomStepAt >= ZOOM_STEP) { zoomScale += Math.sign(wantScale - zoomScale); zoomStepAt = time; }
    }
    time += dt;
    if (arriveGlow > 0) arriveGlow -= dt;
    if (stringShimmer > 0) stringShimmer = Math.max(0, stringShimmer - dt / 0.7);
    updateNotes(dt);

    const run = (list) => list.forEach((fn) => fn());
    if (descent) { comeDown(dt, run); return; }
    if (held || shown < target) { // shut: held shut, or about to move
      if (doors > 0) {
        if (doorMotion !== -1 && hooks.onDoors) hooks.onDoors(false);
        doorMotion = -1;
        doors = Math.max(0, doors - dt / DOOR_TIME);
      }
      if (doors > 0) return;      // still closing
      doorMotion = 0;
      if (shutWaiting.length) { const waiting = shutWaiting; shutWaiting = []; run(waiting); }
      if (shown >= target) return; // held shut, standing still
    } else { // standing still: open up
      if (doors < 1) {
        if (doorMotion !== 1 && hooks.onDoors) hooks.onDoors(true);
        doorMotion = 1;
        doors = Math.min(1, doors + dt / DOOR_TIME);
      }
      if (doors >= 1) {
        doorMotion = 0;
        if (settled.length) { const waiting = settled; settled = []; run(waiting); }
      }
      return;
    }

    const remaining = target - shown;
    const speed = reduceMotion ? 200 : Math.min(topSpeed, 2.5 + remaining * 1.2); // floors per second
    const before = shown;
    shown = Math.min(target, shown + speed * dt);
    stringShimmer = 1;
    if (!spiritDone && before < spiritFloor() && shown >= spiritFloor()) { // into the Spirit Realm: the flash
      spiritDone = true;
      spiritAt = time;
      spiritQuick = topSpeed > 18;
    }

    const whole = Math.floor(shown + 1e-6);
    while (lastWhole < whole) {
      lastWhole++;
      if (hooks.onPass) hooks.onPass(lastWhole, target);
    }
    if (shown >= target) {
      arriveGlow = 0.8;
      if (hooks.onArrive) hooks.onArrive(target);
    }
  }

  // The loading arrival (see DESCENT): the doors stay shut while the car comes
  // down; the floors it passes are told to the game (onPassDown); on the ground
  // floor it arrives (onArrive: the ding) and the doors open.
  function comeDown(dt, run) {
    if (doors > 0) {   // (shut first, if they weren't)
      if (doorMotion !== -1 && hooks.onDoors) hooks.onDoors(false);
      doorMotion = -1;
      doors = Math.max(0, doors - dt / DOOR_TIME);
      if (doors > 0) return;
      doorMotion = 0;
    }
    const goal = descent.ready ? 0 : DESCENT.wait;
    if (shown > goal) {
      const left = shown - goal;
      const speed = reduceMotion ? 200 : descent.ready ? 1.5 + DESCENT.fast * left : Math.min(DESCENT.speed, 1.2 + 2.2 * left);
      shown = Math.max(goal, shown - speed * dt);
      stringShimmer = 1;
      const whole = Math.ceil(shown - 1e-6);
      while (lastWhole > whole) {
        lastWhole--;
        if (lastWhole > 0 && hooks.onPassDown) hooks.onPassDown(lastWhole);
      }
    }
    if (descent.ready && shown <= 0) {   // the ground floor: ding, and the doors open
      shown = 0;
      lastWhole = 0;
      descent = null;
      held = false;
      arriveGlow = 0.8;
      if (hooks.onArrive) hooks.onArrive(0);
    }
    if (shutWaiting.length && doors <= 0) { const waiting = shutWaiting; shutWaiting = []; run(waiting); }
  }

  // While music plays and the doors are open, each speaker sends out a note
  // every so often; the notes drift up and outward, then fade.
  function updateNotes(dt) {
    for (const n of notes) {
      n.age += dt;
      n.x += n.vx * dt;
      n.y += n.vy * dt;
    }
    notes = notes.filter((n) => n.age < 2.2);
    if (vibe.real) {
      // Following the music: notes come out on the beats (or the hits, before
      // the beat is found), more of them when it's loud, fewer when it's quiet.
      const beats = vibe.bar - lastNoteBar;
      lastNoteBar = vibe.bar;
      if (beats <= 0 || vibe.on < 0.5 || doors < 1) return;
      const count = vibe.level < 0.3 ? (vibe.bar % 2 ? 0 : 1) : vibe.level > 0.72 ? 2 : 1;
      for (let i = 0; i < count; i++) addNote();
      return;
    }
    if (!music || doors < 1 || time < nextNote) return;
    nextNote = time + 0.2 + Math.random() * 0.18;
    addNote();
  }
  function addNote(color = null, burst = false) {
    const tier = tierForFloor(Math.floor(shown + 1e-6));
    const P = PALETTES[tier];
    const left = notes.length % 2 === 0;
    const speed = burst ? 1.6 : 1;
    const y = BASE_Y - CAR_H + 12;
    notes.push({
      x: left ? CAR_X + 3 : CAR_X + CAR_W - 7,
      y,
      vx: (left ? -1 : 1) * (6 + Math.random() * 10) * speed,
      vy: -(9 + Math.random() * 8) * speed,
      age: 0,
      phase: Math.random() * 6,
      glyph: [0, 0, 1, 1, 2][Math.floor(Math.random() * 5)],
      color: color && Math.random() < 0.7 ? color : (tier === 6 ? SPIRIT_ACCENTS : [P.digit, '#ffffff', P.light])[Math.floor(Math.random() * 3)],
    });
  }

  // Copy the finished building onto the canvas, scaled up by whole screen pixels.
  // Zoomed in, the crop is anchored on the car: it stays where it is on the
  // canvas and everything around it grows (so the phone's strip, centred on
  // the car, and the "+N" that pops out of it still line up).
  // Switch between drawing straight onto the canvas and the scaled copy (a whole
  // picture's copy every frame costs time, so only while the view is zoomed).
  function useScaled(on) {
    if (on === (screen !== view) || !buffer) return;
    screen = on ? buffer.getContext('2d') : view;
    ctx = screen;
    canvas.width = on ? W * pixel : W;
    canvas.height = on ? H * pixel : H;
  }
  function present() {
    if (screen === view) return;
    const S = zoomScale;
    const ax = CAR_X + CAR_W / 2;
    const ay = BASE_Y - CAR_H / 2;
    const x0 = Math.round(ax - (ax * pixel) / S);
    const y0 = Math.round(ay - (ay * pixel) / S);
    const cw = Math.ceil(canvas.width / S);
    const ch = Math.ceil(canvas.height / S);
    view.imageSmoothingEnabled = false;
    // The part of the crop that's on the picture (Safari draws nothing for a
    // source rectangle that runs off its image), black where it runs off.
    const sx0 = Math.max(0, x0), sy0 = Math.max(0, y0);
    const sx1 = Math.min(W, x0 + cw), sy1 = Math.min(H, y0 + ch);
    if (sx0 !== x0 || sy0 !== y0 || sx1 !== x0 + cw || sy1 !== y0 + ch) {
      view.fillStyle = '#000000';
      view.fillRect(0, 0, canvas.width, canvas.height);
    }
    if (sx1 > sx0 && sy1 > sy0) view.drawImage(buffer, sx0, sy0, sx1 - sx0, sy1 - sy0, (sx0 - x0) * S, (sy0 - y0) * S, (sx1 - sx0) * S, (sy1 - sy0) * S);
  }

  function draw() {
    useScaled(zoomScale !== pixel);
    drawScene();
    drawAscension();
    present();
  }
  function drawScene() {
    rect(0, 0, W, H, '#000000');
    const k = time - kickAt;
    const kickY = k >= 0 && k < KICK ? Math.round(kickPx * (1 - k / KICK)) : 0;   // a big answer's kick
    if (kickY) { ctx.save(); ctx.translate(0, kickY); }
    drawBuilding();
    if (kickY) ctx.restore();
    drawArrivalLight();
  }
  function drawBuilding() {
    const moving = shown < target;
    const carTier = tierForFloor(Math.floor(shown + 1e-6));
    const jitter = moving && carTier === 0 ? Math.round(Math.sin(time * 70)) : 0; // the old car rattles
    const first = Math.floor(shown - (H - BASE_Y) / FLOOR_H) - 1;
    const last = Math.ceil(shown + BASE_Y / FLOOR_H) + 1;
    // the Spirit Realm's sky, behind its floors (down to the bottom of its first floor).
    // Until a ride first crosses into it, it's hidden: dark, with stars, behind a shimmering veil.
    const SF = spiritFloor();
    const skyBottom = Math.round(BASE_Y + 3 + (shown - SF) * FLOOR_H);
    const veiled = !spiritDone && shown < SF;
    if (skyBottom > -8) {
      if (veiled) drawVeiledRealm(Math.min(H + 8, skyBottom), first, last);
      else drawSpiritSky(Math.min(H + 8, skyBottom));
    }
    for (let n = first; n <= last; n++) {
      if (veiled && n >= SF) continue;
      drawFloor(n, Math.round(BASE_Y + 3 + (shown - n) * FLOOR_H));
    }
    if (veiled && skyBottom > -8 && skyBottom < H + 8) drawVeil(skyBottom);
    // reduced motion: no streaks or flash; the realm fades in from dark instead
    const fade = reduceMotion && spiritDone ? 1 - (time - spiritAt) / 1.2 : 0;
    if (fade > 0 && skyBottom > -8) {
      ctx.globalAlpha = fade;
      rect(0, -8, W, Math.min(H + 8, skyBottom) + 8, '#05050f');
      ctx.globalAlpha = 1;
    }
    drawStreaks(veiled ? -Infinity : skyBottom);
    drawCar(carTier, jitter);
    drawNotes();
  }

  // ---------- the Ascension: a perfect song ----------
  // For about three seconds between the last answer and the doors closing:
  //   a moment's freeze (everything holds still), then a soft white flash;
  //   a glimpse of the Spirit Realm: the view repaints itself in its look (sky
  //   bands, light rays, the record sun, the staffs, firefly notes, the car in
  //   pearl and gold), spreading out from the car behind a stepped dither and
  //   lifting away upward at the end. Already in the Spirit Realm, it grows
  //   brighter instead: a gold glow, the record sun spinning faster, more fireflies;
  //   the rider's halo and a little dance; a beam of light up the shaft from the
  //   car, with firefly notes rising up it;
  //   and then, on the climb, a light trail under the car for its first seconds.
  // Reduced motion: no freeze, flash, wipe, beam, rising notes or trail: the
  // Spirit Realm's colours fade in and out, and the halo shows.
  const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  const ascTime = () => (asc.skipAt === null ? asc.t : Math.min(asc.t, asc.skipAt));
  // How much of it shows (0–1): in, held, out (and a skip's quick fade on top)
  function ascEnvelope() {
    if (!asc) return 0;
    const t = ascTime();
    const start = reduceMotion ? 0 : ASCEND.freeze;
    const fadeIn = reduceMotion ? ASCEND.fade : ASCEND.wipeIn;
    const fadeOut = reduceMotion ? ASCEND.fade : ASCEND.wipeOut;
    let e = Math.max(0, Math.min(1, (t - start) / fadeIn, (ASCEND.length - t) / fadeOut));
    if (asc.skipAt !== null) e *= skipFade();
    return e;
  }
  const skipFade = () => (asc.skipAt === null ? 1 : Math.max(0, 1 - (asc.t - asc.skipAt) / ASCEND.skip));
  // The rows that can be seen right now (zoomed in, only the middle of the picture)
  function visibleRows() {
    if (zoomScale === pixel) return [0, H];
    const ay = BASE_Y - CAR_H / 2;
    const top = ay - (ay * pixel) / zoomScale;
    return [top, top + (H * pixel) / zoomScale];
  }
  // A dithered edge, `band` rows deep, in 2-pixel cells: 'below' fades out
  // downward (the glimpse is above it), 'above' fades out upward.
  function bandMask(kind) {
    const key = `${kind}${W}`;
    if (bandMasks.has(key)) return bandMasks.get(key);
    const D = ASCEND.band;
    const mask = makeCanvas(W, D);
    const m = mask.getContext('2d');
    m.fillStyle = '#000000';
    const rows = D / 2;
    for (let cy = 0; cy < rows; cy++) {
      const density = kind === 'below' ? 1 - (cy + 0.5) / rows : (cy + 0.5) / rows;
      for (let cx = 0; cx * 2 < W; cx++) if ((BAYER[cy % 4][cx % 4] + 0.5) / 16 < density) m.fillRect(cx * 2, cy * 2, 2, 2);
    }
    bandMasks.set(key, mask);
    return mask;
  }
  // Draw the whole view as the Spirit Realm into glimpseBuf.
  function drawGlimpse() {
    if (!glimpseBuf) glimpseBuf = makeCanvas(W, H);
    if (!glimpseBuf) return false;
    if (glimpseBuf.width !== W || glimpseBuf.height !== H) { glimpseBuf.width = W; glimpseBuf.height = H; }
    const g = glimpseBuf.getContext('2d');
    const saved = screen;
    screen = g;
    ctx = g;
    glimpsing = true;
    try {
      rect(0, 0, W, H, SPIRIT.pearl);
      drawSpiritSky(H + 8);
      const first = Math.floor(shown - (H - BASE_Y) / FLOOR_H) - 1;
      const last = Math.ceil(shown + BASE_Y / FLOOR_H) + 1;
      for (let n = Math.max(0, first); n <= last; n++) drawFloor(n, Math.round(BASE_Y + 3 + (shown - n) * FLOOR_H));   // (below ground: just sky)
      drawCar(6, 0);
      drawNotes();
    } finally {
      glimpsing = false;
      screen = saved;
      ctx = saved;
    }
    return true;
  }
  // Copy rows y0…y1 of the glimpse onto the picture
  function glimpseRows(y0, y1) {
    const a = Math.max(0, Math.floor(y0));
    const b = Math.min(H, Math.ceil(y1));
    if (b > a) screen.drawImage(glimpseBuf, 0, a, W, b - a, 0, a, W, b - a);
  }
  // …and its dithered edge, starting at row y
  function glimpseEdge(y, kind) {
    const D = ASCEND.band;
    const from = Math.max(0, y);
    const to = Math.min(H, y + D);
    if (to <= from) return;
    if (!bandBuf) bandBuf = makeCanvas(W, D);
    if (bandBuf.width !== W || bandBuf.height !== D) { bandBuf.width = W; bandBuf.height = D; }
    const b = bandBuf.getContext('2d');
    b.globalCompositeOperation = 'source-over';
    b.clearRect(0, 0, W, D);
    b.drawImage(glimpseBuf, 0, from, W, to - from, 0, from - y, W, to - from);   // (only rows on the picture: see present())
    b.globalCompositeOperation = 'destination-in';
    b.drawImage(bandMask(kind), 0, 0);
    b.globalCompositeOperation = 'source-over';
    screen.drawImage(bandBuf, 0, from - y, W, to - from, 0, from, W, to - from);
  }
  // Where the glimpse shows: { from, to } rows (edges dithered), or null
  function glimpseSpan() {
    const t = ascTime();
    const [vTop, vBottom] = visibleRows();
    const D = ASCEND.band;
    const mid = BASE_Y - CAR_H / 2;
    const step = (v) => Math.round(v / 2) * 2;    // stepped, 2 pixels at a time
    const inT = (t - ASCEND.freeze) / ASCEND.wipeIn;
    const outT = (t - (ASCEND.length - ASCEND.wipeOut)) / ASCEND.wipeOut;
    if (inT <= 0 || outT >= 1) return null;
    if (outT > 0) {   // lifting away: its bottom edge rises up past the top
      const bottom = vBottom + D - outT * (vBottom - vTop + 2 * D);
      return { from: -Infinity, to: step(bottom) };
    }
    const k = 1 - (1 - Math.min(1, inT)) ** 2;    // spreading out from the car, fast then settling
    return { from: step(mid - k * (mid - vTop + D)), to: step(mid + k * (vBottom - mid + D)) };
  }

  function drawAscension() {
    const trailing = trailAt !== null || trailSparks.length;
    if (!asc && !ascNotes.length && !trailing) return;
    if (asc && asc.lit) {
      const env = ascEnvelope();
      if (asc.spirit) {   // already up here: brighter, golder
        if (env > 0) {
          ctx.globalCompositeOperation = 'soft-light';   // golder (keeping its contrast)…
          ctx.globalAlpha = ASCEND.gold * env;
          rect(0, 0, W, H, '#ffc94a');
          ctx.globalCompositeOperation = 'screen';       // …and brighter
          ctx.globalAlpha = 0.2 * ASCEND.gold * env;
          rect(0, 0, W, H, '#fff2cc');
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = 1;
          extraFireflies(env);
        }
      } else if (env > 0 && drawGlimpse()) {
        if (reduceMotion) {   // a quick fade instead of the wipe
          screen.globalAlpha = env;
          glimpseRows(0, H);
          screen.globalAlpha = 1;
        } else {
          const span = glimpseSpan();
          if (span) {
            screen.globalAlpha = skipFade();
            glimpseRows(span.from, span.to);
            if (span.from > -Infinity) glimpseEdge(span.from - ASCEND.band, 'above');
            glimpseEdge(span.to, 'below');
            screen.globalAlpha = 1;
          }
        }
      }
    }
    if (trailing) drawTrail();
    if (asc && asc.lit && !reduceMotion) drawBeam();
    drawAscNotes();
    if (asc && asc.lit && !reduceMotion) {   // the flash, last, over everything
      const since = asc.t - ASCEND.freeze;
      const a = since < ASCEND.flashUp ? ASCEND.flashPeak * (since / ASCEND.flashUp)
        : ASCEND.flashPeak * Math.max(0, 1 - (since - ASCEND.flashUp) / ASCEND.flashDown) ** 1.6;
      if (a * skipFade() > 0.003) {
        ctx.globalAlpha = Math.min(1, a * skipFade());
        rect(0, 0, W, H, '#ffffff');
        ctx.globalAlpha = 1;
      }
    }
  }
  // The beam: a column of light shooting up the shaft from the car's roof,
  // with brighter bands running up it.
  function drawBeam() {
    const env = ascEnvelope();
    if (env <= 0) return;
    const since = ascTime() - ASCEND.freeze;
    const roof = BASE_Y - CAR_H - 1;
    const [vTop] = visibleRows();
    const reach = Math.min(1, Math.max(0, since / ASCEND.beamUp));
    const top = Math.round(roof - (1 - (1 - reach) ** 2) * (roof - vTop + 8));
    if (top >= roof) return;
    const mid = CAR_X + CAR_W / 2;
    const span = roof - top;
    ctx.globalAlpha = 0.3 * env;
    rect(mid - 8, top, 16, span, SPIRIT.gold);   // the glow
    ctx.globalAlpha = 0.45 * env;
    rect(mid - 4, top, 8, span, SPIRIT.gold);
    ctx.globalAlpha = 0.6 * env;
    rect(mid - 5, top, 1, span, SPIRIT.goldDeep);   // its edges (so it shows on the pale sky too)
    rect(mid + 4, top, 1, span, SPIRIT.goldDeep);
    ctx.globalAlpha = 0.75 * env;
    rect(mid - 2, top, 4, span, '#fffdf4');         // its bright heart
    ctx.globalAlpha = 0.9 * env;
    for (let y = roof - ((time * 60) % 9); y > top; y -= 9) rect(mid - 3, Math.round(y), 6, 2, '#ffffff');   // running up it
    ctx.globalAlpha = 1;
  }
  function addAscNote() {
    const mid = CAR_X + CAR_W / 2;
    ascNotes.push({
      x: mid - 7 + Math.random() * 12,
      y: BASE_Y - CAR_H - 4,
      vy: -(34 + Math.random() * 26),
      age: 0,
      life: 1.5 + Math.random() * 0.5,
      phase: Math.random() * 6.28,
      glyph: [0, 0, 1, 2][Math.floor(Math.random() * 4)],
      color: SPIRIT_ACCENTS[ascNotes.length % 3],
    });
  }
  function drawAscNotes() {
    const skip = asc ? skipFade() : 1;
    for (const n of ascNotes) {
      const a = skip * Math.min(1, n.age / 0.15, (n.life - n.age) / 0.4);
      if (a <= 0) continue;
      const x = Math.round(n.x + 3 * Math.sin(n.age * 5 + n.phase));
      const y = Math.round(n.y);
      ctx.globalAlpha = 0.45 * a;
      rect(x - 1, y - 1, 5, 6, SPIRIT.gold);   // its glow
      ctx.globalAlpha = a;
      NOTE_GLYPHS[n.glyph].forEach((row, r) => [...row].forEach((ch, c) => { if (ch === 'c') rect(x + c, y + r, 1, 1, n.color); }));
    }
    ctx.globalAlpha = 1;
  }
  // Up in the Spirit Realm: more firefly notes about the sky, glowing gold
  function extraFireflies(env) {
    const [vTop, vBottom] = visibleRows();
    const rnd = seededRandom(4242);
    for (let i = 0; i < ASCEND.fireflies; i++) {
      const fx = Math.round(rnd() * (W - 6));
      const fy = Math.round(vTop + 4 + rnd() * Math.max(1, vBottom - vTop - 14));
      const phase = rnd() * 6.28;
      if (fx > CAR_X - 8 && fx < CAR_X + CAR_W + 4 && fy > BASE_Y - CAR_H - 14 && fy < BASE_Y + 4) continue;   // (not over the car)
      const x = fx + (reduceMotion ? 0 : Math.round(5 * Math.sin(time * 0.9 + phase)));
      const y = fy + (reduceMotion ? 0 : Math.round(3 * Math.sin(time * 1.3 + phase * 1.7)));
      ctx.globalAlpha = env * (0.35 + 0.2 * Math.sin(time * 3 + phase));
      rect(x - 1, y - 1, 5, 6, SPIRIT.gold);
      ctx.globalAlpha = env;
      NOTE_GLYPHS[0].forEach((row, r) => [...row].forEach((ch, k) => { if (ch === 'c') rect(x + k, y + r, 1, 1, SPIRIT_ACCENTS[i % 3]); }));
    }
    ctx.globalAlpha = 1;
  }
  // The climb's light trail: a glow under the car, longer the faster it goes,
  // and sparkles falling away behind it.
  function drawTrail() {
    const tt = trailAt === null ? Infinity : time - trailAt;
    const a = tt < ASCEND.trail ? Math.min(1, tt / 0.15) : Math.max(0, 1 - (tt - ASCEND.trail) / ASCEND.trailFade);
    const up = tierForFloor(Math.floor(shown + 1e-6)) === 6;   // (on the pale sky, gold instead of pearl)
    if (a > 0 && shown < target) {
      const speed = Math.min(topSpeed, 2.5 + (target - shown) * 1.2);
      const length = Math.round(Math.min(H - BASE_Y + 8, 12 + speed * 2.4));
      const mid = CAR_X + CAR_W / 2;
      const steps = [0.55, 0.38, 0.22, 0.1];
      steps.forEach((s, i) => {
        const y0 = BASE_Y + Math.round((i * length) / steps.length);
        const h = Math.round(((i + 1) * length) / steps.length) - Math.round((i * length) / steps.length);
        ctx.globalAlpha = s * a;
        rect(mid - 9 + i, y0, 18 - i * 2, h, up ? SPIRIT.goldDeep : SPIRIT.gold);
        ctx.globalAlpha = Math.min(1, s * 1.5 * a);
        rect(mid - 2, y0, 4, h, up ? SPIRIT.gold : SPIRIT.pearl);
      });
    }
    for (const sp of trailSparks) {
      ctx.globalAlpha = Math.max(0, 1 - sp.age / 0.55);
      rect(Math.round(sp.x), Math.round(sp.y), 1, 1, up && sp.color === SPIRIT.pearl ? SPIRIT.goldDeep : sp.color);
    }
    ctx.globalAlpha = 1;
  }
  // Everything that moves on the Ascension's clock (after update(dt))
  function updateAscension(dt) {
    if (asc) {
      const env = ascEnvelope();
      if (asc.spirit && !reduceMotion) sunExtra += (dt * (ASCEND.spin - 1) * env) / 10;
      const since = asc.t - ASCEND.freeze;
      if (!reduceMotion && asc.skipAt === null && since >= 0 && since < ASCEND.rise) {
        asc.noteClock -= dt;
        while (asc.noteClock <= 0) { asc.noteClock += 0.09; addAscNote(); }
      }
      if (asc.t >= (asc.skipAt === null ? ASCEND.length : asc.skipAt + ASCEND.skip)) {
        if (asc.skipAt !== null) ascNotes = [];   // (faded out with everything else)
        asc = null;
      }
    }
    for (const n of ascNotes) { n.age += dt; n.y += n.vy * dt; }
    if (ascNotes.length) ascNotes = ascNotes.filter((n) => n.age < n.life);
    // the climb: the halo goes (the doors are shut), and the trail starts
    if (shown < target) {
      halo = false;
      if (trailArmed) { trailArmed = false; trailAt = time; trailClock = 0; }
    }
    if (trailAt !== null) {
      const tt = time - trailAt;
      if (tt < ASCEND.trail && shown < target) {
        trailClock -= dt;
        while (trailClock <= 0) {
          trailClock += 0.025;
          trailSparks.push({ x: CAR_X + 4 + Math.random() * (CAR_W - 8), y: BASE_Y + 1, vy: 50 + Math.random() * 70, age: 0, color: [SPIRIT.pearl, SPIRIT.gold, SPIRIT.goldDeep][Math.floor(Math.random() * 3)] });
        }
      }
      if (tt > ASCEND.trail + ASCEND.trailFade || shown >= target) trailAt = null;
    }
    for (const sp of trailSparks) { sp.age += dt; sp.y += sp.vy * dt; sp.x += (Math.random() - 0.5) * 0.6; }
    if (trailSparks.length) trailSparks = trailSparks.filter((sp) => sp.age < 0.55);
  }
  // Past the freeze: the flash, the halo and the dance
  function ascendLight() {
    asc.lit = true;
    halo = true;
    reaction = { name: 'celebrate', at: time };
  }

  // ---------- the loop ----------
  // About 30 frames a second while everything stands still (lights flicker,
  // notes float, the rider dances: all by the clock, so they move at the same
  // speed); every display frame while the car moves or its doors slide, so the
  // climb stays smooth. It doesn't run at all while the building is out of sight
  // (pause()) or the tab is in the background, and picks up where it was.
  const STILL_FPS = 30;
  let lastDraw = -Infinity;
  const motion = () => shown < target || doorMotion !== 0 || (!held && doors < 1) || (held && doors > 0)
    || zoomScale !== (closeUp ? Math.round(pixel * CLOSE_UP) : pixel) || (phones > 0 && phones < 1)
    || asc !== null || ascNotes.length > 0 || trailAt !== null || trailSparks.length > 0
    || (descent !== null && (shown > (descent.ready ? 0 : DESCENT.wait) || doors > 0));
  function frame(now) {
    if (!motion() && now - lastDraw < 1000 / STILL_FPS - 2) return 1000 / STILL_FPS - (now - lastDraw);
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    lastDraw = now;
    if (asc) {
      asc.t += dt;
      if (!asc.lit) {
        if (asc.t < ASCEND.freeze && asc.skipAt === null) return 0;   // the Ascension's freeze: everything holds still
        ascendLight();
      }
    }
    listen(now, dt);
    update(dt);
    updateAscension(dt);
    draw();
    return motion() ? 0 : 1000 / STILL_FPS;
  }
  const loop = createFrameLoop(frame, { onResume() { lastFrame = performance.now(); } });
  let pausedByGame = false;
  loop.start();

  return {
    __jump(f) { shown = target = f; lastWhole = Math.floor(f); },
    __climbing() { return shown < target; },
    goTo(floor, fast = false) {
      target = Math.max(target, floor);
      topSpeed = fast ? 90 : 18;
      loop.wake();
    },
    reset() {
      shown = 0; target = 0; lastWhole = 0; doors = 1; settled = []; notes = [];
      flashColor = null; kickAt = -10; muffled = false; muffle = 0;
      reaction = null; phones = 0; phonesOn = false; closeUp = false; zoomScale = pixel;
      held = false; shutWaiting = []; doorMotion = 0;
      residentsCalled = false; residentsAt = null; exclaimAt = -10;
      spiritDone = false; spiritAt = -10; covers = []; stringShimmer = 0;
      asc = null; ascNotes = []; halo = false; trailArmed = false; trailAt = null; trailSparks = []; sunExtra = 0;
      glimpseCache.clear(); glimpseMusic.clear();
      descent = null;
    },
    // The start of a ride, while its songs load: the car is DESCENT.from floors
    // up with its doors shut, and comes down (see DESCENT and comeDown()). With
    // reduced motion it's simply on the ground floor, doors shut.
    callDown() {
      const from = reduceMotion ? 0 : DESCENT.from;
      shown = from; target = 0; lastWhole = from;
      doors = 0; doorMotion = 0; held = true;
      descent = { ready: false };
      loop.wake();
    },
    // The songs are in: on down to the ground floor (straight away if it's
    // there already), a ding, and the doors open; fn runs once they're open.
    callReady(fn) {
      if (fn) settled.push(fn);
      if (descent) descent.ready = true;
      else held = false;
      loop.wake();
    },
    // Coming down? (for the game and the tests): null, or { floor, ready }
    descending: () => (descent ? { floor: shown, ready: descent.ready } : null),
    DESCENT,
    // Call fn once the car has stopped and its doors are open again.
    onceSettled(fn) { settled.push(fn); },
    // Close the doors where the car stands (with the door sound) and hold them
    // shut; fn runs once they're fully shut (straight away, next frame, if they already are).
    closeDoors(fn) { held = true; if (fn) shutWaiting.push(fn); loop.wake(); },
    // Stop holding them shut: a standing car opens up (with the door sound).
    // fn runs once they're open and the car has stopped.
    openDoors(fn) { held = false; if (fn) settled.push(fn); loop.wake(); },
    doorsShut() { return doors <= 0; },
    // How far down the canvas the middle of the car is (in game pixels): the
    // phone's short building strip is centred on it.
    carMiddle() { return BASE_Y - CAR_H / 2; },
    // The middle of the car, in game pixels (for things that pop out of it)
    carPoint() { return { x: CAR_X + CAR_W / 2, y: BASE_Y - CAR_H / 2 }; },
    // Where a point on the car is on the canvas right now, as a share of the
    // canvas's width and height, following the close-up: 'middle' (where it's
    // anchored: the same zoomed in or out) or 'top' (just above the car's roof, where a "+N" pops out
    // without covering the rider).
    carOnCanvas(where = 'middle') {
      const ax = CAR_X + CAR_W / 2;
      const ay = BASE_Y - CAR_H / 2;
      const gy = where === 'top' ? BASE_Y - CAR_H - 1 : ay;
      if (screen === view) return { x: ax / W, y: gy / H };
      const y0 = Math.round(ay - (ay * pixel) / zoomScale);
      return { x: ax / W, y: ((gy - y0) * zoomScale) / canvas.height };
    },
    // The rider's short moments during a song: 'pump', 'hop', 'shrug', 'watch',
    // 'scratch', 'celebrate', 'impressed' (see AVATAR_REACTIONS). The newest
    // one wins; each plays once, then they go back to vibing.
    react(name) {
      if (!AVATAR_REACTIONS[name]) return;
      reaction = { name, at: time };
      loop.wake();
    },
    reacting() { return reaction && time - reaction.at < AVATAR_REACTIONS[reaction.name] ? reaction.name : null; },
    // The rider's headphones: on the ears (true) or round the neck, over 0.4 s.
    setPhones(on) { phonesOn = Boolean(on); loop.wake(); },
    phones: () => phones,
    // The close-up on the car while a song plays (in and out in whole-number steps).
    setCloseUp(on) {
      if (closeUp !== Boolean(on)) zoomStepAt = time - ZOOM_STEP;   // (the first step comes on the next frame)
      closeUp = Boolean(on);
      if (closeUp) residentsCalled = true;   // a song starts here: the residents come out (see update())
      loop.wake();
    },
    zoom: () => zoomScale / pixel,
    // A right answer: the ceiling light flashes in `color` and the speakers puff
    // out a burst of notes (more for a bigger answer: notes = 2, 3 or 5). On a
    // big one (5) the residents on the floor show a quick "!".
    cheer(color, count = 2) {
      if (tierForFloor(Math.floor(shown + 1e-6)) === 6) color = spiritAccent(color);   // gold, rose or lilac on the pale sky
      flashColor = color;
      flashAt = time;
      if (count >= 5) exclaimAt = time;   // a big answer: a quick "!" over the residents' heads
      if (doors >= 1) for (let i = 0; i < count; i++) addNote(color, true);
      loop.wake();
    },
    // The Ascension: a perfect song (see the section above). It plays for
    // ASCEND.length seconds; the game closes the doors then. Returns that length.
    ascend() {
      const spirit = tierForFloor(Math.floor(shown + 1e-6)) === 6;
      asc = { t: 0, spirit, lit: false, skipAt: null, noteClock: 0 };
      ascNotes = [];
      trailArmed = !reduceMotion;
      lastFrame = performance.now();   // (its clock starts now)
      if (!spirit) drawGlimpse();   // (its floors are drawn once now, while everything holds still)
      if (reduceMotion) ascendLight();   // no freeze
      loop.wake();
      return ASCEND.length;
    },
    // Cut it short (a tap, click or key): it all fades out at once; the halo
    // stays, and the climb still gets its trail.
    ascendSkip() {
      if (!asc || asc.skipAt !== null) return;
      if (!asc.lit) ascendLight();
      asc.skipAt = asc.t;
      loop.wake();
    },
    ascending: () => asc !== null,
    ASCEND,
    // For the tests: where the Ascension is
    ascendState: () => ({
      on: asc !== null, t: asc ? asc.t : null, lit: Boolean(asc && asc.lit), spirit: asc ? asc.spirit : null,
      skipped: Boolean(asc && asc.skipAt !== null), envelope: ascEnvelope(), span: asc && !reduceMotion && !asc.spirit ? glimpseSpan() : null,
      halo, trail: trailArmed || trailAt !== null, notes: ascNotes.length, sparks: trailSparks.length, sunExtra, reaction: reaction ? reaction.name : null,
    }),
    // A big answer: the camera kicks down `px` game pixels and settles in
    // 0.15 s. Kicks close together don't add up to a shake; none with reduced motion.
    kick(px = 1) {
      if (reduceMotion || time - kickAt < 0.45) return;
      kickAt = time;
      kickPx = px;
      loop.wake();
    },
    setMusic(on) { music = on; },
    // The cover of a song just played (its artwork URL): it floats in the Spirit Realm's sky
    // for the rest of the ride (if it loads safely: see addCover()).
    addCover,
    // Is the car on the fast replay's climb? (Its zone stings are quick versions too.)
    climbingFast: () => topSpeed > 18,
    // The music is muffled (heard through the shut doors): the lights and the
    // equalizer react at a little over half strength.
    setMuffled(on) { muffled = Boolean(on); },
    // How many seconds a climb from here to `floor` takes once it sets off
    // (the same speeds as update(), stepped at 60 frames a second).
    rideTime(floor, fast = false) {
      let at = shown;
      let t = 0;
      const top = fast ? 90 : 18;
      while (at < floor && t < 60) {
        const speed = reduceMotion ? 200 : Math.min(top, 2.5 + (floor - at) * 1.2);
        at = Math.min(floor, at + speed / 60);
        t += 1 / 60;
      }
      return t;
    },
    // The last five seconds of a song: the lights turn red-amber and pulse on each beat.
    setHurry(on) { hurrying = Boolean(on); },
    setRider(kind) { rider = kind; },
    // Change the canvas size (in game pixels); the building re-lays itself out
    // (and is drawn again straight away: resizing clears the canvas).
    // `scale`: screen pixels per game pixel. The canvas itself is made that much
    // bigger, so the close-up can scale up by whole numbers in between.
    resize(width, height, scale = 1) {
      pixel = Math.max(1, Math.round(scale));
      if (!buffer && pixel > 1) buffer = makeCanvas(width, height);
      if (buffer) { buffer.width = width; buffer.height = height; }
      zoomScale = closeUp ? Math.round(pixel * CLOSE_UP) : pixel;   // (a resize lands straight on the right zoom)
      layout(width, height);
      screen = view; ctx = view;                                       // (useScaled() sets the canvas size)
      canvas.width = width;
      canvas.height = height;
      draw();
    },
    size: () => ({ width: W, height: H, pixel }),
    // Stop drawing while the building can't be seen (the lobby, the VS screen),
    // and start again where it left off. Nothing moves while it's paused.
    pause() { pausedByGame = true; loop.stop(); },
    resume() {
      if (!pausedByGame) return;
      pausedByGame = false;
      loop.start();
    },
    isPaused: () => pausedByGame,
    // Forget the floors' still pictures (call it if a zone's look changes).
    redrawScenery() { floorCache.clear(); musicCache.clear(); glimpseCache.clear(); glimpseMusic.clear(); },
    checkLiveBoxes,
    // For the tests: the Spirit Realm's arrival and covers
    spiritState: () => ({ done: spiritDone, at: spiritAt, quick: spiritQuick, time, covers: covers.map((c) => Boolean(c.picture)), notes: notes.map((n) => noteColor(n, tierForFloor(Math.floor(shown + 1e-6)) === 6)) }),
    // For the tests: where the residents stand on the car's floor right now ([] when nobody's about)
    residents() { return residentsAt === null ? [] : lastSpots.get(residentsAt) || []; },
    // Is the car moving, or are its doors on the way open or shut?
    isMoving() { return shown < target || doorMotion !== 0 || (!held && doors < 1); },
  };
}
