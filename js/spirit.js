/*
 * spirit.js — the Spirit Realm, floor 150 and up: past the stars, everything is light.
 *
 * The Orbital Deck is the last dark place. Up here there are no walls: each
 * floor is a bank of cloud in an open sky of soft stepped bands (lilac high up,
 * through rose and peach to pale gold), with a golden record rising behind the
 * building like a sun, a music staff flowing across the sky, the covers of the
 * ride's songs floating by, and notes drifting like fireflies.
 *
 * This file holds the colours and the small pictures. elevator.js draws the
 * building with them (the sky, the floors, the car, the arrival), compare.js
 * the VS screen's sky above floor 150. The pictures are text: every letter is
 * a colour, "." is see-through.
 */
const SPIRIT = {
  // the palette
  pearl: '#fff8ec', peach: '#ffe2c6', rose: '#ffb3cf', lilac: '#cdb8ff', gold: '#ffd66b', mint: '#b8fff0',
  line: '#9a88d0',      // soft lilac: outlines and shadows instead of black
  // deeper tones of the same colours, for small things that have to show on the pale sky
  // (the speakers' notes, the equalizer, the beat lights, "+N"): never white or mint up here
  goldDeep: '#d9a23c', roseDeep: '#e2709f', lilacDeep: '#7660c8',
  plate: '#6e5bb8',     // the floor number plates and the car's display (pearl digits on it)
  digit: '#fff4d6',
  // clouds: tops, shading, undersides
  cloud: '#fffaf3', cloudShade: '#f1e8ff', cloudDeep: '#dccdf8',
  // the record sun
  record: '#f6d36e', groove: '#ddb352', label: '#f3a2c6', glint: '#fff6d8',
};

// The sky's stepped bands, top to bottom: [colour, height in pixels]. Where two
// meet there's a checkered dither. A layer of sky ends on a bank of cloud, and
// the building's sky repeats layer upon layer as you climb (heaven above heaven).
const SPIRIT_BANDS = [
  ['#cdb8ff', 40],   // lilac
  ['#e0c5f3', 22],   // lilac into rose
  ['#fbd6e3', 22],   // rose
  ['#ffe3c9', 22],   // peach
  ['#fff0cf', 14],   // pale gold
];
const SPIRIT_BANK = 10;   // the cloud bank under each layer of sky (pixels)
const SPIRIT_LAYER = SPIRIT_BANDS.reduce((h, [, b]) => h + b, 0) + SPIRIT_BANK;

// Gold, rose and lilac (the deep tones), for the small moving things on the pale sky
const SPIRIT_ACCENTS = [SPIRIT.goldDeep, SPIRIT.roseDeep, SPIRIT.lilacDeep];

// Any colour, turned into the nearest of the three accents (a right answer's
// colour, say, which may be white or mint): warm ones gold or rose, cool ones lilac.
function spiritAccent(color) {
  const m = /^#([0-9a-f]{6})$/i.exec(color || '');
  if (!m) return SPIRIT.goldDeep;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max - min < 24) return SPIRIT.lilacDeep;   // greys and whites
  let h;
  if (max === r) h = ((g - b) / (max - min) + 6) % 6;
  else if (max === g) h = (b - r) / (max - min) + 2;
  else h = (r - g) / (max - min) + 4;
  h *= 60;
  if (h < 20 || h >= 300) return SPIRIT.roseDeep;   // pinks and reds
  if (h < 75) return SPIRIT.goldDeep;               // oranges and yellows
  return SPIRIT.lilacDeep;                          // greens, mints, blues, violets
}

// The helpers below never ask for an empty rectangle (some canvases' rect()
// would draw a pixel anyway).
const spiritSafe = (rect) => (x, y, w, h, color) => { if (w > 0 && h > 0) rect(x, y, w, h, color); };

// Paint one layer of the sky's bands (SPIRIT_LAYER tall) from row y0, `width` wide,
// ending on its bank of cloud. rect(x, y, w, h, color) is the canvas's own pixel function.
function paintSpiritLayer(paint, width, y0) {
  const rect = spiritSafe(paint);
  let y = y0;
  SPIRIT_BANDS.forEach(([color, h]) => { rect(0, y, width, h, color); y += h; });
  // the checkered dither where two bands meet: on every other pixel the colour
  // from below pokes up into the last row above the edge, and the one from above
  // down into the first row below it, so the two rows alternate in opposite order
  y = y0;
  for (let i = 0; i < SPIRIT_BANDS.length - 1; i++) {
    y += SPIRIT_BANDS[i][1];
    const above = SPIRIT_BANDS[i][0];
    const below = SPIRIT_BANDS[i + 1][0];
    for (let x = 0; x < width; x += 2) {
      rect(x, y - 1, 1, 1, below);
      rect(x, y, 1, 1, above);
    }
  }
  // the cloud bank underneath, with puffs rising into the pale gold
  const bank = y0 + SPIRIT_LAYER - SPIRIT_BANK;
  rect(0, bank, width, 2, SPIRIT_BANDS[SPIRIT_BANDS.length - 1][0]);
  rect(0, bank + 2, width, SPIRIT_BANK - 2, SPIRIT.cloud);
  rect(0, bank + SPIRIT_BANK - 2, width, 2, SPIRIT.cloudShade);
  for (let x = -4, i = 0; x < width + 4; x += 9 + (i % 3) * 3, i++) {
    const w = 8 + (i % 4) * 3;
    const h = 3 + (i % 3);
    rect(x, bank + 2 - h, w, h, SPIRIT.cloud);
    rect(x + 1, bank + 1 - h, w - 2, 1, SPIRIT.cloud);
    rect(x + w - 2, bank + 3 - h, 2, h - 1, SPIRIT.cloudShade);
  }
  rect(0, bank + SPIRIT_BANK - 1, width, 1, SPIRIT.cloudDeep);
}

// A 1-pixel ring (the outline of a disc), with no gaps.
function spiritRing(paint, cx, cy, r, color) {
  const rect = spiritSafe(paint);
  const half = (rr, dy) => (Math.abs(dy) > rr ? -1 : Math.floor(Math.sqrt((rr + 0.4) * (rr + 0.4) - dy * dy)));
  for (let dy = -r; dy <= r; dy++) {
    const outer = half(r, dy);
    const inner = half(r - 1, dy);
    if (inner < 0) { rect(cx - outer, cy + dy, outer * 2 + 1, 1, color); continue; }
    rect(cx - outer, cy + dy, outer - inner, 1, color);
    rect(cx + inner + 1, cy + dy, outer - inner, 1, color);
  }
}
function spiritDisc(paint, cx, cy, r, color) {
  const rect = spiritSafe(paint);
  for (let dy = -r; dy <= r; dy++) {
    const half = Math.floor(Math.sqrt((r + 0.4) * (r + 0.4) - dy * dy));
    rect(cx - half, cy + dy, half * 2 + 1, 1, color);
  }
}

// The golden record that rises behind the building like a sun: grooves, a rose
// label, and a glint that goes round as it turns (`turn`: 0–1 is one turn).
function drawSpiritRecord(paint, cx, cy, r, turn) {
  const rect = spiritSafe(paint);
  spiritDisc(rect, cx, cy, r, SPIRIT.record);
  for (let g = r - 3; g > r * 0.4; g -= 3) spiritRing(rect, cx, cy, g, SPIRIT.groove);
  const lr = Math.max(2, Math.round(r * 0.32));
  spiritDisc(rect, cx, cy, lr, SPIRIT.label);
  rect(cx, cy, 1, 1, SPIRIT.pearl);   // the spindle hole
  // the glint: a short bright arc out on the grooves
  const a = turn * Math.PI * 2;
  for (let k = -2; k <= 2; k++) {
    const t = a + k * 0.09;
    for (const f of [0.62, 0.78]) rect(Math.round(cx + Math.cos(t) * r * f), Math.round(cy + Math.sin(t) * r * f), 1, 1, SPIRIT.glint);
  }
  // and a mark on the label, so the turning shows close up
  rect(Math.round(cx + Math.cos(a + Math.PI) * (lr - 1)), Math.round(cy + Math.sin(a + Math.PI) * (lr - 1)), 1, 1, SPIRIT.groove);
}

// A small record floating over the clouds (soft lilac vinyl, a coloured label), turning.
function drawSpiritVinyl(paint, cx, cy, r, turn, label) {
  const rect = spiritSafe(paint);
  spiritDisc(rect, cx, cy, r, SPIRIT.line);
  spiritRing(rect, cx, cy, r - 2, '#b0a0ea');
  spiritDisc(rect, cx, cy, Math.max(1, Math.round(r * 0.4)), label);
  rect(cx, cy, 1, 1, SPIRIT.pearl);
  const a = turn * Math.PI * 2;
  rect(Math.round(cx + Math.cos(a) * (r - 1)), Math.round(cy + Math.sin(a) * (r - 1)), 1, 1, SPIRIT.cloudShade);
  rect(Math.round(cx + Math.cos(a + 0.5) * (r - 1)), Math.round(cy + Math.sin(a + 0.5) * (r - 1)), 1, 1, '#a898e0');
}

// A puffy cloud, `w` wide, sitting on row y (its flat underside).
function drawSpiritCloud(paint, x, y, w) {
  const rect = spiritSafe(paint);
  const h = Math.max(3, Math.round(w / 4));
  rect(x, y - 2, w, 2, SPIRIT.cloudShade);
  rect(x + 1, y - h, w - 2, h - 2, SPIRIT.cloud);
  rect(x + Math.round(w * 0.2), y - h - 2, Math.round(w * 0.35), 3, SPIRIT.cloud);
  rect(x + Math.round(w * 0.5), y - h - 1, Math.round(w * 0.3), 2, SPIRIT.cloud);
  rect(x + 1, y - 1, w - 2, 1, SPIRIT.cloudDeep);
}

// The music staff's gentle wave: how far row y of a staff line moves at column x.
// It repeats every SPIRIT_STAFF_WAVE pixels, so a picture of it can slide sideways forever.
const SPIRIT_STAFF_WAVE = 128;
const spiritStaffWave = (x) => Math.round(3 * Math.sin((x / SPIRIT_STAFF_WAVE) * Math.PI * 2));
const SPIRIT_STAFF_GAP = 3;   // pixels between the staff's five lines

// Little pictures (see the top of the file)
const SPIRIT_PICTURES = {
  // a note riding the staff, head on its line, stem up
  staffNote: { rows: ['..n', '..n', '..n', '..n', 'nnn', 'nn.'], colors: { n: SPIRIT.lilacDeep } },
  staffNoteGold: { rows: ['..n', '..n', '..n', '..n', 'nnn', 'nn.'], colors: { n: SPIRIT.goldDeep } },
  // a floating saxophone, gold with deep gold keys
  sax: {
    rows: [
      'k.......',
      '.kg.....',
      '..gg....',
      '...gG...',
      '...gGd..',
      '...gG...',
      '...gGd..',
      '...gG...',
      '...gGd..',
      '...gG.oo',
      '...gG.gG',
      '...gGgGG',
      '....gGG.',
      '.....g..',
    ],
    colors: { k: SPIRIT.line, g: SPIRIT.gold, G: SPIRIT.goldDeep, d: '#b8862a', o: SPIRIT.goldDeep },
  },
  // song spirits: little notes with faces (a round head, a stem and a flag), in rose,
  // gold and mint, and the same with their eyes shut
  spiritRose: { rows: ['.....lff.', '.....l.ff', '.....l..f', '.....l...', '..oooo...', '.ohhhho..', 'ohehheho.', 'ohhmmhho.', '.ohhhho..', '..oooo...'], colors: { o: SPIRIT.line, l: SPIRIT.line, h: SPIRIT.rose, f: SPIRIT.roseDeep, e: '#4a3a7a', m: SPIRIT.roseDeep } },
  spiritGold: { rows: ['.....lff.', '.....l.ff', '.....l..f', '.....l...', '..oooo...', '.ohhhho..', 'ohehheho.', 'ohhmmhho.', '.ohhhho..', '..oooo...'], colors: { o: SPIRIT.line, l: SPIRIT.line, h: SPIRIT.gold, f: SPIRIT.goldDeep, e: '#4a3a7a', m: SPIRIT.goldDeep } },
  spiritMint: { rows: ['.....lff.', '.....l.ff', '.....l..f', '.....l...', '..oooo...', '.ohhhho..', 'ohehheho.', 'ohhmmhho.', '.ohhhho..', '..oooo...'], colors: { o: SPIRIT.line, l: SPIRIT.line, h: SPIRIT.mint, f: '#5fc8b0', e: '#4a3a7a', m: '#5fc8b0' } },
  // the one ghost left up here, a nod to the old Spirit Realm
  ghost: {
    rows: ['..www..', '.wwwww.', 'wkwwwkw', 'wkwwwkw', 'wwwpwww', 'wwwwwww', 'wwwwwww', 'w.w.w.w'],
    colors: { w: '#f6f0ff', k: SPIRIT.lilacDeep, p: SPIRIT.rose },
  },
};

// The see-through harp's frame (its strings are drawn separately, so they can
// shimmer): a crowned pillar at the front, a swan neck curving along the top,
// the sound box slanting up the back. 17 wide, 24 tall, standing on row fy.
// Returns where each string runs: [x, top, bottom].
function paintSpiritHarp(paint, x, fy) {
  const rect = spiritSafe(paint);
  const neck = (c) => fy - 23 + Math.round(2.2 * Math.sin(((c - 2) / 14) * Math.PI * 1.5));   // the swan neck's curve
  const box = (c) => Math.round(fy - 3 - (c - 3) * (16 / 13));                                // the sound box's slant
  rect(x + 1, fy - 23, 2, 21, SPIRIT.goldDeep);              // the pillar
  rect(x, fy - 25, 4, 2, SPIRIT.gold);                       // its crown
  rect(x + 1, fy - 26, 2, 1, SPIRIT.gold);
  rect(x, fy - 2, 7, 2, SPIRIT.goldDeep);                    // its foot
  for (let c = 3; c <= 16; c++) rect(x + c, neck(c), 1, 2, SPIRIT.gold);     // the neck
  for (let c = 3; c <= 15; c++) rect(x + c, box(c), 2, 2, SPIRIT.gold);      // the sound box
  rect(x + 15, neck(15) + 1, 2, box(15) - neck(15), SPIRIT.goldDeep);
  const strings = [];
  for (let c = 4; c <= 14; c += 2) strings.push([x + c, neck(c) + 2, box(c) - 1]);
  return strings;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    SPIRIT, SPIRIT_BANDS, SPIRIT_BANK, SPIRIT_LAYER, SPIRIT_ACCENTS, SPIRIT_STAFF_WAVE, SPIRIT_STAFF_GAP, SPIRIT_PICTURES,
    spiritAccent, paintSpiritLayer, spiritRing, spiritDisc, drawSpiritRecord, drawSpiritVinyl, drawSpiritCloud, spiritStaffWave, paintSpiritHarp,
  };
}
