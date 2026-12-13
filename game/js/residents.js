/*
 * residents.js — the people who live on the car's floor during a song.
 *
 * While a song plays, one or two of them stand in the rooms beside the shaft
 * (elevator.js places them where the close-up shows them and nothing is in
 * the way) and bob to the music. Each zone has its own kind, drawn here in
 * pixels about the rider's car size:
 *   Condemned Lobby   a janitor with a mop
 *   Walk-up Offices   an office worker with a coffee
 *   Grand Hotel       a bellhop with a suitcase
 *   Sky Tower         a businessperson on the phone
 *   Penthouse Suites  a party guest with a glass of fizz
 *   Orbital Deck      an astronaut
 *   Spirit Realm      nobody (for now)
 *
 * Each one is three small pictures, as text: `upper` (head, body and arms,
 * and whatever they hold), `legs`, and `ground` (something standing on the
 * floor beside them, like the mop or the suitcase, that stays put when they
 * move). Every letter is a colour from `colors` (or from one of `looks`,
 * which vary the skin and hair from floor to floor); "." is see-through.
 * `e` marks the eyes (they blink). The pictures face the room's far wall with
 * whatever they hold on their right; elevator.js mirrors them in the left room
 * so it's always on the side away from the shaft.
 *
 * Moves (`frame`): 'stand'; 'dip' (knees bend, everything above the legs a
 * pixel lower: the bob); 'left' and 'right' (everything above the legs a pixel
 * to that side: the step). They only ever move by a pixel.
 *
 * To switch the residents off, set CONFIG.residents to false (config.js).
 */

const RESIDENT_H = 11;   // rows, shoes to the top of the head (or hat)
// The "!" over their head on a big answer: its colour in each zone (red on the light
// office walls and the Sky Tower's pale windows, yellow on the dark walls)
const RESIDENT_EXCLAIM = ['#ffe14a', '#e0202e', '#ffe14a', '#e0202e', '#ffe14a', '#ffe14a'];

const RESIDENT_SKINS = [
  { s: '#f0c39a', S: '#d29f78' },
  { s: '#d9a172', S: '#b9805a' },
  { s: '#a86a42', S: '#8a5232' },
  { s: '#6e4226', S: '#57331c' },
];
const RESIDENT_HAIRS = ['#3b2414', '#1c1612', '#a8441c', '#d8b060', '#6a6a72'];
// 8 looks: skin and hair, mixed
const RESIDENT_LOOKS = [[0, 2], [2, 1], [1, 0], [3, 1], [0, 3], [2, 4], [1, 1], [3, 0]].map(([s, h]) => ({ ...RESIDENT_SKINS[s], h: RESIDENT_HAIRS[h] }));

const RESIDENTS = [
  { // 0 Condemned Lobby: the janitor (a work cap, grey-blue coveralls with a name patch, a mop)
    name: 'janitor',
    upper: [
      '.ooooo..',
      'okkkkko.',
      '.seses..',
      '.osSso..',
      'oocccoo.',
      'odcccdo.',
      'odcwcds.',
      'oscccoo.',
    ],
    legs: [
      'oocococ.',
      '.ococo..',
      'offoffo.',
    ],
    ground: [
      '.......m',
      '.......m',
      '.......m',
      '.......m',
      '.......m',
      '.......m',
      '.......m',
      '.......m',
      '.......m',
      '......MM.',
      '......MNM',
    ],
    colors: { o: '#2a1c14', k: '#5e6e4e', e: '#1d130d', c: '#6f8090', d: '#56646f', w: '#e8e4d8', f: '#3a2a1e', m: '#9a7a4a', M: '#cfc6ae', N: '#a39a84' },
  },
  { // 1 Walk-up Offices: the office worker (white shirt, blue tie, grey slacks, a paper cup of coffee)
    name: 'office worker',
    upper: [
      '.ooooo..',
      '.ohhho..',
      '.seses..',
      '.osSso..',
      'oowtwoo.',
      'oWwtwWo.',
      'oWwtwWsu',
      'oswtwoou',
    ],
    legs: [
      'oopopoo.',
      '.opopo..',
      'offoffo.',
    ],
    ground: [],
    colors: { o: '#2a1c14', e: '#1d130d', w: '#f4f1ea', W: '#cfc9bd', t: '#2f5aa8', p: '#4a4e58', f: '#2a2420', u: '#f4efe2' },
  },
  { // 2 Grand Hotel: the bellhop (a red pillbox hat with a gold band, red jacket, gold buttons, a suitcase)
    name: 'bellhop',
    upper: [
      '..ooo...',
      '.oyyyo..',
      '.seses..',
      '.osSso..',
      'oorgroo.',
      'oRrgrRo.',
      'oRrgrRs.',
      'osrrroo.',
    ],
    legs: [
      'oopopoo.',
      '.opopo..',
      'offoffo.',
    ],
    ground: [
      '........',
      '........',
      '........',
      '........',
      '........',
      '........',
      '........',
      '.......bb.',
      '......BBBB',
      '......BbbB',
      '......BBBB',
    ],
    colors: { o: '#2a1c14', y: '#c42a36', e: '#1d130d', r: '#c42a36', R: '#9a1e2a', g: '#f0c84a', p: '#26222a', f: '#141016', b: '#5a3418', B: '#8a5a2e' },
  },
  { // 3 Sky Tower: the businessperson (navy suit, white shirt, a phone to the ear)
    name: 'businessperson',
    upper: [
      '.ooooo..',
      '.ohhho..',
      '.sesebs.',
      '.osSsoN.',
      'oonwnoN.',
      'oNnwnoo.',
      'oNnwnNo.',
      'osnnnoo.',
    ],
    legs: [
      'oopopoo.',
      '.opopo..',
      'offoffo.',
    ],
    ground: [],
    colors: { o: '#2a1c14', e: '#1d130d', b: '#101418', n: '#2c3a5c', N: '#222c46', w: '#f2f4f6', p: '#262c3c', f: '#121418' },
  },
  { // 4 Penthouse Suites: the party guest (a sequinned dress, a glass of fizz held up)
    name: 'party guest',
    upper: [
      '.ooooo..',
      'ohhhhho.',
      'hsesesh.',
      'hosSsohl',
      'hogggohs',
      'oGgygGo.',
      'oGgggGo.',
      'osgygoo.',
    ],
    legs: [
      'oogggoo.',
      '.osoSo..',
      'offoffo.',
    ],
    ground: [],
    colors: { o: '#2a1c14', e: '#1d130d', g: '#b8287e', G: '#8e1e62', y: '#ffd34d', l: '#f6e7a0', f: '#f0c040' },
  },
  { // 5 Orbital Deck: the astronaut (a round white helmet with a dark visor, a white suit, an orange patch)
    name: 'astronaut',
    upper: [
      '.ooooo..',
      'oWvvvWo.',
      'oWeveWo.',
      'oWWWWWo.',
      'ooWxWoo.',
      'oCWWWCo.',
      'oCWWWCo.',
      'oGWWWGo.',
    ],
    legs: [
      'ooWoWoo.',
      '.oWoWo..',
      'oggoggo.',
    ],
    ground: [],
    colors: { o: '#1a1c24', W: '#eef2f6', C: '#c4ccd8', v: '#1a2a4a', e: '#7fe0ff', x: '#ff8a2a', G: '#9aa4b4', g: '#7a8494' },
    // the visor's glint stands in for the eyes: it blinks off now and then
    blinkAs: 'v',
  },
];

// Which kind lives in each zone (null: nobody)
const RESIDENT_FOR_TIER = [0, 1, 2, 3, 4, 5, null];

const residentWidth = (kind) => {
  const R = RESIDENTS[kind];
  return Math.max(...R.upper.map((r) => r.length), ...R.legs.map((r) => r.length), ...R.ground.map((r) => r.length));
};

/*
 * Draw a resident.
 *   rect(x, y, w, h, color) – the canvas's own pixel-drawing function
 *   kind  – index into RESIDENTS (RESIDENT_FOR_TIER[tier])
 *   x     – their picture's left column (it's residentWidth(kind) wide)
 *   foot  – the row just below their shoes (the floor)
 *   look  – which of the 8 skin-and-hair looks (any whole number)
 *   flip  – mirrored (in the left-hand room: what they hold is on their left)
 *   frame – 'stand', 'dip', 'left' or 'right'
 *   blink – eyes shut
 *   exclaim – a "!" over their head, in this colour
 */
function drawResident(rect, { kind, x, foot, look = 0, flip = false, frame = 'stand', blink = false, exclaim = null }) {
  const P = residentPicture(kind, ((look % RESIDENT_LOOKS.length) + RESIDENT_LOOKS.length) % RESIDENT_LOOKS.length, flip, blink);
  const top = foot - RESIDENT_H;
  for (const [r, c, w, color] of P.ground) rect(x + c, foot - P.groundRows + r, w, 1, color);
  const dy = frame === 'dip' ? 1 : 0;
  const dx = frame === 'left' ? -1 : frame === 'right' ? 1 : 0;
  // the legs: on a dip the knees bend (the top leg row is hidden under the body)
  for (const [r, c, w, color] of P.legs) if (!(dy && r === 0)) rect(x + c, top + P.upperRows + r, w, 1, color);
  for (const [r, c, w, color] of P.upper) rect(x + dx + c, top + r + dy, w, 1, color);
  // "!": a two-pixel bar and a dot, a row clear of the top of the head
  if (exclaim) {
    const cx = x + (flip ? P.width - 1 - 3 : 3);
    rect(cx, top - 5, 1, 2, exclaim);
    rect(cx, top - 2, 1, 1, exclaim);
  }
}

// Each picture, worked out once: runs of a colour along each row, [row, column, width, colour]
// (mirrored when flipped), so a frame is only a handful of rectangles.
const residentPictures = new Map();
function residentPicture(kind, look, flip, blink) {
  const key = `${kind}|${look}|${flip ? 1 : 0}|${blink ? 1 : 0}`;
  let P = residentPictures.get(key);
  if (P) return P;
  const R = RESIDENTS[kind];
  const L = RESIDENT_LOOKS[look];
  const W = residentWidth(kind);
  const colorOf = (ch) => R.colors[ch === 'e' && blink ? R.blinkAs || 's' : ch] || L[ch === 'e' && blink ? R.blinkAs || 's' : ch];
  const runs = (rows) => {
    const out = [];
    rows.forEach((str, r) => {
      const cells = [...str.padEnd(W, '.')];
      if (flip) cells.reverse();
      let run = null;
      let from = 0;
      for (let c = 0; c <= cells.length; c++) {
        const color = c < cells.length && cells[c] !== '.' ? colorOf(cells[c]) : null;
        if (color !== run) {
          if (run) out.push([r, from, c - from, run]);
          run = color;
          from = c;
        }
      }
    });
    return out;
  };
  P = { width: W, upperRows: R.upper.length, groundRows: R.ground.length, upper: runs(R.upper), legs: runs(R.legs), ground: runs(R.ground) };
  residentPictures.set(key, P);
  return P;
}

// Where a resident's "!" can reach above `foot` (for elevator.js's box): 5 rows over the head.
const RESIDENT_REACH = RESIDENT_H + 5;

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { RESIDENTS, RESIDENT_FOR_TIER, RESIDENT_H, RESIDENT_REACH, RESIDENT_EXCLAIM, RESIDENT_LOOKS, residentWidth, drawResident };
}
