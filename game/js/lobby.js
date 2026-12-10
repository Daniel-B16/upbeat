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
 * Like elevator.js, it draws tiny pixels and lets CSS scale them up.
 * It reuses PALETTES (with its own copy of the Spirit Realm's old colours: LOBBY_PALETTES),
 * SPRITES, GLYPHS, seededRandom and shade from elevator.js.
 */

// The lobby keeps the Spirit Realm's old look for now (a violet sky with aurora
// ribbons): the building's palette for that zone changed (see spirit.js), so the
// lobby has its own copy of the old one. The other zones share the building's.
const LOBBY_PALETTES = typeof PALETTES === 'undefined' ? [] : PALETTES.map((P, tier) => (tier !== 6 ? P : {
  wall: '#241540', wallDark: '#1c1033', trim: '#b8fff0', floor: '#cfc8f0', floorTop: '#ffffff',
  shaft: '#120a24', rail: '#3a2a60', light: '#c8fff4', car: '#efeaff', carDark: '#9a88d0',
  carHi: '#ffffff', cable: '#b8fff0', digit: '#b8fff0',
}));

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
  { sound: 'harp', length: () => 3.6 },                           // a harp and rising sparkles
];

// Extra colours the lobby needs on top of each zone's palette.
const LOBBY_LOOK = [
  { ceiling: '#221c17', floorA: '#3a322a', floorB: '#2c251f', sign: '#1c1713', letters: '#d08a2a' },
  { ceiling: '#e6e0cf', floorA: '#6e6e68', floorB: '#64645f', sign: '#2c4f70', letters: '#f4f0e2' },
  { ceiling: '#3e0d15', floorA: '#e8dcc0', floorB: '#7a1f2c', sign: '#2a0a10', letters: '#ffd98a' },
  { ceiling: '#e8eef4', floorA: '#3a404a', floorB: '#424954', sign: '#0c141c', letters: '#5fd0ff' },
  { ceiling: '#120a1a', floorA: '#140c1c', floorB: '#1b1226', sign: '#08040c', letters: '#ffd34d' },
  { ceiling: '#05050f', floorA: '#101024', floorB: '#15152e', sign: '#000000', letters: '#ff3ad0' },
  { ceiling: '#120a24', floorA: '#6f62a8', floorB: '#8d80c4', sign: '#120a24', letters: '#b8fff0' },
];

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

function createLobby(canvas, { onSound, onTalk } = {}) {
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
  function spot(name, x, y, w, h, margin = 2) {
    spots.push({ name, x: x - margin, y: y - margin, w: w + margin * 2, h: h + margin * 2, front: atDesk });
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
  // One puff of the Spirit Realm's cloud floor, as a small picture (solid colours only).
  const puffs = {};
  function puff(x, y, color) {
    let picture = puffs[color];
    if (picture === undefined) {
      picture = makeCanvas(9, 9);
      if (picture) {
        ctx = picture.getContext('2d');
        try { disc(4, 4, 4, color); rect(2, 0, 4, 1, '#b4a8e6'); } finally { ctx = screen; }
      }
      puffs[color] = picture;
    }
    if (!picture) { disc(x, y, 4, color); rect(x - 2, y - 4, 4, 1, '#b4a8e6'); return; }
    ctx.drawImage(picture, Math.round(x) - 4, Math.round(y) - 4);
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
    } else if (tier === 6) { // Spirit Realm: a violet sky with aurora ribbons
      const midY = ceilH + (floorY - ceilH) * 0.35;
      rect(0, midY, W, (floorY - ceilH) * 0.4, '#2c1a4e');
      for (let i = 0; i < W * floorY / 160; i++) {
        const on = Math.sin(time * 2 + i * 1.7) > 0;
        const x = rnd() * W;
        const y = ceilH + rnd() * (floorY - ceilH - 10);
        if (on) rect(x, y, 1, 1, '#ffffff');
      }
      ctx.globalAlpha = 0.5;
      const ribbons = [[0.18, '#3fcf9f', 3, 0.7], [0.3, '#7affd4', 2, -0.5], [0.45, '#e07ac8', 2, 0.4]];
      for (const [at, color, thick, speed] of ribbons) {
        const base = ceilH + (floorY - ceilH) * at;
        ribbon((x) => base + 5 * Math.sin(x * 0.06 + time * speed) + 2 * Math.sin(x * 0.17 - time), thick, color);
      }
      ctx.globalAlpha = 1;
    }
    rect(0, floorY - 2, W, 2, tier === 0 ? '#2a221b' : P.trim); // skirting board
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
        for (let y = top + 6; y < top + 16; y += 2) rect(x - 10, y, 20, 1, '#efe7cf');
      }
    } else if (tier === 2) {
      if (variant % 2) { // pair of sconces
        for (const dx of [-8, 6]) { rect(x + dx, top + 12, 2, 4, P.trim); rect(x + dx, top + 9, 2, 3, P.light); }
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
    } else if (tier === 6) {
      const cy = top + Math.min(20, h / 2);
      if (variant % 2) { // a little floating island with a tree
        const iy = cy + Math.round(2 * Math.sin(time * 1.2 + x));
        rect(x - 9, iy, 18, 3, '#7ad08a');
        rect(x - 7, iy + 3, 14, 2, '#6a4a7a');
        rect(x - 4, iy + 5, 8, 2, '#4a3460');
        rect(x - 1, iy + 7, 2, 1, '#4a3460');
        rect(x + 2, iy - 6, 1, 6, '#6a4a3a');
        disc(x + 2, iy - 8, 3, '#ff9ad8');
        ctx.globalAlpha = 0.5;
        rect(x - 6, iy + 3, 1, 8 + Math.round(Math.sin(time * 4)), '#b8fff0'); // a tiny waterfall
        ctx.globalAlpha = 1;
      } else { // a glowing spirit portal
        ctx.globalAlpha = 0.35;
        disc(x, cy, 13, '#b8fff0');
        ctx.globalAlpha = 1;
        disc(x, cy, 11, '#b8fff0');
        disc(x, cy, 9, '#3a1f6a');
        disc(x, cy, 5, '#5a2f9a');
        const a = time * 2;
        rect(x + Math.round(7 * Math.cos(a)), cy + Math.round(7 * Math.sin(a)), 1, 1, '#ffffff');
        rect(x + Math.round(4 * Math.cos(-a * 1.5)), cy + Math.round(4 * Math.sin(-a * 1.5)), 1, 1, '#ff9ad8');
      }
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
    } else { // floating will-o'-the-wisps
      for (const [dx, phase] of [[-7, 0], [6, 2]]) {
        const wy = ceilH + 5 + Math.round(2 * Math.sin(time * 1.6 + phase + x));
        ctx.globalAlpha = 0.35;
        rect(x + dx - 1, wy - 1, 4, 4, P.light);
        ctx.globalAlpha = 1;
        rect(x + dx, wy, 2, 2, '#ffffff');
      }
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
    } else if (tier === 6) {
      if (v === 0) { // a friendly ghost
        ctx.globalAlpha = 0.85;
        sprite('ghost', x - 3, fy - 12 + Math.round(2 * Math.sin(time * 2 + x)));
        ctx.globalAlpha = 1;
        rect(x - 3, fy - 1, 7, 1, '#9a88d0');
      } else if (v === 1) {
        onFloor('crystal', x - 8, fy);
        onFloor('crystal', x + 1, fy);
        if (Math.sin(time * 3 + x) > 0.6) rect(x + 4, fy - 6, 1, 1, '#ffffff');
      } else {
        sprite('lantern', x - 7, fy - 22 + Math.round(Math.sin(time * 1.5 + x)));
        sprite('lantern', x + 3, fy - 14 + Math.round(Math.sin(time * 1.5 + x + 2)));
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
    else { // a soft beam of light
      ctx.globalAlpha = 0.18 + 0.06 * Math.sin(time * 2 + x);
      rect(x - 4, ceilH, 8, h, P.trim);
      ctx.globalAlpha = 0.4;
      rect(x - 1, ceilH, 2, h, '#ffffff');
      ctx.globalAlpha = 1;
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
    } else if (tier === 6) { // a floor of soft clouds, drifting slowly
      for (let y = floorY + 2, row = 0; y < H + 4; y += 7, row++) {
        const drift = (time * (row % 2 ? 2 : -2)) % 16;
        for (let x = -16 + (row % 2) * 8 + drift; x < W + 16; x += 16) puff(x, y, L.floorB);
      }
      ctx.globalAlpha = 0.35; // a glowing path from the elevator
      for (let y = floorY; y < H; y++) {
        const half = doorW / 2 + 1 + (y - floorY) * 0.45;
        rect(cx - half, y, half * 2, 1, '#b8fff0');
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
    const dark = shade(L.floorA, 0.18);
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
    if (tier === 6) {
      ctx.globalAlpha = 0.3 + 0.1 * Math.sin(time * 2);
      rect(x - 6, y - 6, doorW + 12, doorH + 6, P.trim);
      ctx.globalAlpha = 1;
    }
    rect(x - 3, y - 3, doorW + 6, doorH + 3, tier === 0 ? '#5e5142' : P.trim);
    if (tier === 5) {
      rect(x - 4, y - 4, 1, doorH + 4, P.trim);
      rect(x + doorW + 3, y - 4, 1, doorH + 4, P.trim);
    }
    if (tier === 6) {
      for (let i = 0; i < 6; i++) { // drifting sparkles
        const sy = y + doorH - ((time * 8 + i * 9) % doorH);
        const sx = i % 2 ? x - 5 : x + doorW + 4;
        rect(sx, sy, 1, 1, '#ffffff');
      }
    }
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
    }
  }

  // Inside the elevator car, seen when the doors open: a lit box with a
  // handrail, darker than the doors so you can tell they've opened.
  function carInside(x, y, doorW, doorH) {
    const P = LOBBY_PALETTES[tier];
    const base = tier === 6 ? '#c8b8ff' : P.car;
    rect(x, y, doorW, doorH, shade(base, 0.45));                   // back wall
    for (let px = x + 6; px < x + doorW - 5; px += 6) rect(px, y + 4, 1, doorH - 8, shade(base, 0.35)); // panels
    rect(x, y, 3, doorH, shade(base, 0.3));                         // side walls
    rect(x + doorW - 3, y, 3, doorH, shade(base, 0.3));
    rect(x, y, doorW, 2, shade(base, 0.25));                        // ceiling
    rect(x, y + doorH - 3, doorW, 3, shade(base, 0.6));             // the car's floor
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
    rect(boxX, y - 13, boxW, 9, '#000000');
    rect(boxX + 2, y - 10, 2, 2, Math.sin(time * 3) > 0 ? '#7fff7f' : '#224422');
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
  }

  // The sign above the elevator names the lobby, e.g. GRAND HOTEL / LOBBY.
  function lobbySign(cx, doorTop) {
    const L = LOBBY_LOOK[tier];
    const name = TIERS[tier].name.toUpperCase().replace(/ LOBBY$/, '');
    const lines = [name, 'LOBBY'];
    const width = Math.max(...lines.map(signWidth)) + 8;
    const top = doorTop - 33;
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

  // Spirit Realm: sparkles drift up out of the clouds, all over the room.
  function risingSparkles(floorY) {
    const ft = featureTime();
    if (ft < 0) return;
    const colors = ['#b8fff0', '#ff9ad8', '#ffffff'];
    for (let i = 0; i < 48; i++) {
      const age = ft - (i * 0.37) % 1.6;
      if (age < 0 || age > 2) continue;
      ctx.globalAlpha = 1 - age / 2;
      const sx = ((i * 61) % 97) / 97 * W + 3 * Math.sin(age * 2 + i);
      const sy = floorY + 6 - age * 30;
      rect(sx, sy, 1, 1, colors[i % 3]);
      if (i % 2 === 0) { rect(sx - 1, sy, 3, 1, colors[i % 3]); rect(sx, sy - 1, 1, 3, colors[i % 3]); }
    }
    ctx.globalAlpha = 1;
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
    const body = ['#5a4632', '#8a6038', '#5a2a18', '#e2eaf0', '#1a0f24', '#0a0a1c', '#2a1a4a'][tier];
    const top = ['#6a5642', '#b0845a', '#d6a83c', '#aeb9c2', '#f0c040', '#00f0ff', '#b8fff0'][tier];
    const deskTop = floorY - 13;
    const at = x + RECEPTIONIST_AT[tier];
    const mood = deskMood();
    atDesk = true;
    // the bell first, so a click on it isn't taken for the receptionist
    spot('bell', x, deskTop - 6, 7, 6, 2);
    if (tier <= 4) drawReceptionist(rect, { tier, cx: at, top: deskTop, t: time, ...mood });
    if (tier === 5) { // the robot, who chirps hello now and then (and pops up when you ring)
      const ft = featureTime();
      const talking = ft >= 0 && ft < 2.4;
      const hop = talking ? 4 + (Math.floor(ft * 7) % 2) * 2 : mood.look && !mood.still ? 3 : 0; // pops up from behind the desk
      const ry = floorY - 6 - hop - SPRITES.robot.rows.length;
      sprite('robot', x + 12, ry);
      if (mood.blink) rect(x + 14, ry + 2, 3, 1, '#e8eef8');                 // its visor blinks too
      const antenna = talking || mood.talk || time < talkUntil ? ['#ff3ad0', '#00f0ff', '#ffd34d'][Math.floor(time * 8) % 3] : mood.breathe ? '#ff9ae8' : null;
      if (antenna) rect(x + 15, ry, 1, 1, antenna);
      if (talking && time >= talkUntil) {   // its old wordless bubble (real words replace it while it speaks)
        rect(x + 19, floorY - 28, 13, 7, '#e8eef8');
        rect(x + 20, floorY - 21, 2, 1, '#e8eef8');
        rect(x + 19, floorY - 20, 1, 1, '#e8eef8');
        for (let i = 0; i < 5; i++) {
          if ((Math.floor(ft * 6) + i * 3) % 4) rect(x + 21 + i * 2, floorY - 26 + (i % 2) * 2, 1, 1, '#00a8c0');
        }
      }
    }
    if (tier === 6) { // a ghostly receptionist (floats up a little when you ring)
      const gy = floorY - 19 + (mood.still ? 0 : Math.round(Math.sin(time * 2))) - (mood.look && !mood.still ? 2 : 0);
      ctx.globalAlpha = 0.85;
      sprite('ghost', x + 13, gy);
      if (mood.blink) { rect(x + 14, gy + 2, 1, 2, '#f4f0ff'); rect(x + 18, gy + 2, 1, 2, '#f4f0ff'); }
      if (mood.talk) rect(x + 16, gy + 5, 1, 1, '#3a2a60');
      ctx.globalAlpha = 1;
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
    if (tier === 6) { disc(x + 27, floorY - 16, 2, '#b8fff0'); rect(x + 26, floorY - 17, 1, 1, '#ffffff'); } // crystal ball
    drawDeskBell(rect, { tier, x: x + 1, top: deskTop, ringing: time - ringAt >= 0 && time - ringAt < 0.35 });
    // the receptionist themselves (the robot and the ghost also set off their surprise)
    spot('desk', at - 7, deskTop - 20, 14, 20, 1);
    atDesk = false;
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
    const P = LOBBY_PALETTES[tier];
    const L = LOBBY_LOOK[tier];
    const { cx, floorY, doorH, doorW } = geometry();
    const ceilH = 6;
    const bay = 48;
    const keepClearL = cx - doorW / 2 - 34 - riderRoom(doorH);
    const keepClearR = cx + doorW / 2 + 52;

    if (tier <= 4) still('wall', [tier, W, H, floorY, ceilH].join(), 0, floorY, () => wall(P, L, floorY, ceilH)); // (5 and 6 twinkle)
    else wall(P, L, floorY, ceilH);
    const reach = Math.ceil(W / bay) + 1;
    for (let k = -reach; k <= reach; k++) {
      const bx = cx + k * bay;
      // Wall decorations can sit right beside the elevator; only the doors need clear wall.
      if (k !== 0) wallFeature(bx, ceilH, floorY, Math.abs(k));
      const px = cx + (k + 0.5) * bay;
      if (Math.abs(px - cx) > doorW / 2 + 14) pillar(px, ceilH, floorY);
    }
    rect(0, 0, W, ceilH, L.ceiling);
    if (tier === 1) for (let x = 0; x < W; x += 12) rect(x, 0, 1, ceilH, '#c8c2b0');
    if (tier === 0) rect(0, 3, W, 2, '#3a3530'); // an exposed pipe
    for (let k = -reach; k <= reach; k++) if (k !== 0) light(cx + k * bay, ceilH);

    if (tier !== 6) still('floor', [tier, W, H, floorY, cx, doorW].join(), floorY, H, () => floor(L, floorY, cx, doorW)); // (6 drifts)
    else floor(L, floorY, cx, doorW);
    quietCarpet(L);
    for (let k = -reach; k <= reach; k++) {
      const bx = cx + k * bay;
      if (k !== 0 && (bx < keepClearL - 16 || bx > keepClearR + 16)) floorItem(bx, floorY, Math.abs(k) + (k < 0 ? 1 : 0));
    }

    if (tier === 6) risingSparkles(floorY);
    elevatorDoors(cx, floorY, doorW, doorH);
    if (spotAt.sign) lobbySign(cx, floorY - doorH);
    // Something beside the elevator: in the Grand Hotel, the piano.
    // (moved out a little to leave room for your rider to lean on the wall)
    const beside = cx - doorW / 2 - 18 - riderRoom(doorH);
    if (tier === 0) { ratCrates = beside; runningRat(floorY, beside); }   // behind the crates it hides in
    if (tier === 2) grandPiano(beside, floorY);
    else floorItem(beside, floorY, tier >= 5 ? 1 : 0, tier === 0 ? ratShake() : null);
    if (tier === 0) spot('feature', beside - 10, floorY - 18, 23, 18); // the rat hides in these crates
    frontDesk(cx + doorW / 2 + 14, floorY);
    if (riderT >= 0 || riderDone) {
      const rider = riderPlace(cx, floorY, doorW, doorH);
      if (!rider.inside) drawRider(rider);
    }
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
  }

  // ~12 frames a second is plenty for 8-bit, but moving doors and
  // surprises get ~25 so they glide instead of jumping. Between drawings the
  // loop sleeps (createFrameLoop in elevator.js) instead of waking every frame.
  const busy = () => feature || openAt !== Infinity || doorPos !== doorGoal || (riderT >= 0 && !riderDone)
    || idle || time < talkUntil || time - ringAt < 1;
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
      spotAt = { cx: where.cx / scale, floorY: where.floorY / scale, doorH: where.doorH, sign: where.sign !== false, quiet };
      draw();
    },
    setTier(t) { tier = t; if (W && H) draw(); },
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
      return { x: x + RECEPTIONIST_AT[tier], y: floorY - 13 - (tier === 5 ? 6 : tier === 6 ? 8 : 18) };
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
    arrive() {
      riderT = 0;          // they'll step out once the doors are open
      riderDone = false;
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
