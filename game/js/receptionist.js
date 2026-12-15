/*
 * receptionist.js — the person behind each lobby's front desk, and the desk's
 * service bell.
 *
 * Five of the lobbies get a receptionist drawn here (the Orbital Deck's robot
 * and the Spirit Realm's ghost are lobby.js's own sprites):
 *   0 Condemned Lobby   – a skeleton in a moth-eaten vest
 *   1 Walk-up Offices   – a tired temp with a headset and a coffee mug
 *   2 Grand Hotel       – a concierge: mustache, red jacket, gold epaulettes
 *   3 Sky Tower         – a sleek receptionist with an earpiece and a tablet
 *   4 Penthouse Suites  – a butler with a silver tray (the champagne is lobby.js's)
 *
 * They're seen from the chest up: everything is drawn above `top`, the desk's
 * top edge, and the desk (drawn afterwards) hides the rest. They're small and
 * fixed in size, like the desk: a head 8 pixels square, shoulders 12 wide.
 *
 *   drawReceptionist(rect, { tier, cx, top, t, blink, look, breathe, talk, act, k, still, glance })
 *     rect    – rect(x, y, w, h, color), the same drawing call the lobby uses
 *     cx      – the middle of the desk where they stand (game pixels)
 *     top     – the desk's top edge
 *     blink   – eyes shut this frame
 *     look    – looking up (someone rang or clicked): the head lifts a pixel, eyes up
 *     breathe – breathing in: chest and head up a pixel
 *     talk    – mouth open this frame (they're speaking)
 *     act     – an idle move: 'clack' / 'nod' (skeleton), 'sip' / 'type' (temp),
 *               'bowtie' (concierge), 'tap' / 'ear' (Sky Tower), 'tray' (butler);
 *               k is how far through it they are, 0–1
 *     glance  – the temp eyeing the ringing phone (to their right)
 *     still   – reduced motion: no head or arm movement, only the eyes change
 *     hat     – a winter hat on (the season's; drawHat in atmosphere.js)
 *
 *   drawDeskBell(rect, { tier, x, top, ringing })  – a small service bell
 *     standing on the desk at x (5 pixels wide, 4 tall), its plunger down and a
 *     ring of sparks round it while `ringing`. Rusty in the Condemned Lobby,
 *     sleek in the Orbital Deck, brass everywhere else.
 */

const RECEPTIONIST_LOOKS = [
  { // a skeleton in a moth-eaten vest
    bone: '#e6dfc8', boneShade: '#b8ae94', dark: '#21180f', glow: '#ffb24a',
    vest: '#4a3526', vestShade: '#36261b', rib: '#d6cfb8', web: '#d8d4cc',
  },
  { // a tired temp
    skin: '#e2b48e', skinShade: '#c49470', hair: '#6a4a2c', hairLight: '#8a6440', eyes: '#2a2018',
    headset: '#26262a', mic: '#6a6a70', top: '#8a8578', topShade: '#6c685e', shirt: '#a8c4dc',
    mug: '#f2eee4', mugShade: '#c8c2b4', coffee: '#5a3a22', steam: '#e8e8e8', mouth: '#a8645a', keys: '#d8d2c0',
  },
  { // a concierge
    skin: '#ecc49c', skinShade: '#cfa27a', hair: '#241812', hairShine: '#4e3828', eyes: '#1e140e', mustache: '#3a2418',
    top: '#b42a38', topShade: '#82202a', gold: '#f0c84a', goldShade: '#b88a24', shirt: '#f6f1e6', bow: '#141014', glove: '#f6f2ea',
  },
  { // Sky Tower
    skin: '#c89874', skinShade: '#a67a58', hair: '#18181f', hairShine: '#44445e', eyes: '#141418', lips: '#a85a5a',
    top: '#1e2a3a', topShade: '#131b27', shirt: '#e6eef6', bud: '#5fd0ff', budGlow: '#d8f6ff',
    tablet: '#0c141c', screen: '#3fa8d8', screenHi: '#b8f0ff',
  },
  { // a butler
    skin: '#e8c4a2', skinShade: '#c9a280', hair: '#a8a8a8', hairDark: '#7c7c7c', eyes: '#2a2228', mouth: '#a87666',
    top: '#17131c', topShade: '#0c0a10', collar: '#f4f4f0', waistcoat: '#5c5660', bow: '#0c0a10', glove: '#f4f2ec',
    tray: '#c0c6d0', trayHi: '#f2f5fa', trayShade: '#8a92a0',
  },
];

// The bell on each zone's desk: dome, its shade and highlight, the plunger, the base.
const DESK_BELLS = [
  { dome: '#8a5a32', shade: '#5e3a20', hi: '#b8844c', knob: '#6e4626', base: '#4a3020', spark: '#d8a060', rust: '#7a3a1e' },  // rusty
  { dome: '#d8a838', shade: '#a87a20', hi: '#fff0a0', knob: '#b88a2a', base: '#6a5232', spark: '#fff2b0' },
  { dome: '#e8b83c', shade: '#b0841e', hi: '#fff4b8', knob: '#c8962c', base: '#5a2a18', spark: '#fff4c0' },
  { dome: '#d8a838', shade: '#a87a20', hi: '#fff0a0', knob: '#b88a2a', base: '#3a404a', spark: '#d8f6ff' },
  { dome: '#e8b83c', shade: '#b0841e', hi: '#fff4b8', knob: '#c8962c', base: '#2a1a34', spark: '#fff4c0' },
  { dome: '#1a1a2e', shade: '#0a0a18', hi: '#00f0ff', knob: '#ff3ad0', base: '#05050f', spark: '#00f0ff', glow: '#00f0ff' },  // sleek
  { dome: '#e6f4ff', shade: '#9a88d0', hi: '#ffffff', knob: '#b8fff0', base: '#d9a23c', spark: '#d9a23c', crystal: '#cdb8ff' },  // crystal
];

// Where each receptionist stands along the 32-pixel desk (from its left end):
// the bell takes the end nearest the elevator, the zone's props the far end.
const RECEPTIONIST_AT = [16, 15, 16, 16, 14, 15, 16];

function drawDeskBell(rect, { tier, x, top, ringing = false }) {
  const B = DESK_BELLS[tier] || DESK_BELLS[1];
  const press = ringing ? 1 : 0;
  rect(x, top - 1, 5, 1, B.base);                       // the base plate
  rect(x + 1, top - 3, 3, 2, B.dome);                   // the dome
  rect(x, top - 2, 1, 1, B.dome);
  rect(x + 4, top - 2, 1, 1, B.shade);
  rect(x + 3, top - 3, 1, 2, B.shade);
  rect(x + 1, top - 3, 1, 1, B.hi);                     // its shine
  if (B.rust) { rect(x + 2, top - 2, 1, 1, B.rust); rect(x + 4, top - 2, 1, 1, B.rust); }   // rust spots
  if (B.glow) rect(x, top - 1, 5, 1, B.glow);           // a lit edge round the base
  if (B.crystal) rect(x + 2, top - 2, 1, 1, B.crystal); // a facet catching the light
  rect(x + 2, top - 4 + press, 1, 1, B.knob);           // the plunger
  if (!press) rect(x + 2, top - 5, 1, 1, B.knob);
  if (ringing) {                                        // a little ring of sparks
    for (const [dx, dy] of [[-2, -4], [-1, -6], [5, -6], [6, -4], [2, -7]]) rect(x + dx, top + dy, 1, 1, B.spark);
  }
}

function drawReceptionist(rect, { tier, cx, top, t = 0, blink = false, look = false, breathe = false, talk = false, act = null, k = 0, still = false, glance = false, hat = false }) {
  const L = RECEPTIONIST_LOOKS[tier];
  if (!L) return;
  const R = (x, y, w, h, c) => { if (w > 0 && h > 0) rect(Math.round(x), Math.round(y), Math.round(w), Math.round(h), c); };
  const moves = !still;
  const lift = (moves && breathe ? 1 : 0) + (moves && look ? 1 : 0);
  const steps = (n) => Math.min(n - 1, Math.floor(Math.max(0, Math.min(0.999, k)) * n));
  // a move's middle part: a little settling in at each end
  const during = (from = 0.15, to = 0.85) => k >= from && k < to;

  // The skeleton nods off: the head drops and tips, the eyes go dark
  const nodding = tier === 0 && act === 'nod' && moves && during(0.08, 0.96);
  let hx = cx - 4;                                     // the head's left edge (8 wide)
  let headTop = top - 17 - lift + (nodding ? 1 : 0);
  if (nodding) hx += 1;
  const bx = cx - 6;                                   // the shoulders' left edge (12 wide)
  const chestTop = top - 8 - (moves && breathe ? 1 : 0);
  const eyeRow = headTop + 4 - (look ? 1 : 0);
  const shut = blink || nodding;
  // The season's winter hat goes on last, over everything (see atmosphere.js)
  const wearHat = () => { if (hat && typeof drawHat === 'function') drawHat(R, hx, headTop, tier); };
  // the temp eyes the ringing phone, off to their right
  const eyeShift = glance ? 1 : 0;

  // ---- the head: 8 by 8, corners rounded ----
  const head = (skin, shade) => {
    R(hx + 1, headTop, 6, 1, skin);
    R(hx, headTop + 1, 8, 6, skin);
    R(hx + 1, headTop + 7, 6, 1, skin);
    if (shade) { R(hx + 7, headTop + 2, 1, 4, shade); R(hx + 6, headTop + 7, 1, 1, shade); }
  };
  const eyes = (color, skin) => {
    if (shut) { R(hx + 1, eyeRow + (look ? 1 : 0), 2, 1, skin); R(hx + 5, eyeRow + (look ? 1 : 0), 2, 1, skin); return; }
    R(hx + 2 + eyeShift, eyeRow, 1, 1, color);
    R(hx + 5 + eyeShift, eyeRow, 1, 1, color);
  };
  // ---- the shoulders and chest, behind the desk: 12 wide ----
  const chest = (color, shade) => {
    R(bx + 1, chestTop, 10, 1, color);                 // shoulders, rounded
    R(bx, chestTop + 1, 12, top - chestTop - 1, color);
    if (shade) R(bx + 11, chestTop + 1, 1, top - chestTop - 1, shade);
  };

  if (tier === 0) {
    // ---- the skeleton ----
    const clack = act === 'clack' && moves && steps(4) % 2 === 0;
    const jawDrop = (talk && moves) || clack ? 1 : 0;
    // neck and collarbones, the vest with its moth holes, ribs showing down the open front
    R(cx - 1, headTop + 8, 2, chestTop - headTop - 8, L.bone);
    chest(L.vest, L.vestShade);
    R(bx + 4, chestTop, 4, top - chestTop, L.dark);
    for (let y = chestTop + 1; y < top; y += 2) R(bx + 4, y, 4, 1, L.rib);
    R(cx - 1, chestTop, 2, top - chestTop, L.bone);      // the breastbone
    R(bx + 1, chestTop, 3, 1, L.bone); R(bx + 8, chestTop, 3, 1, L.bone);   // collarbones over the vest
    for (const [dx, dy] of [[1, 3], [10, 5], [2, 6], [9, 2]]) if (chestTop + dy < top) R(bx + dx, chestTop + dy, 1, 1, L.dark);   // moth holes
    // bony hands on the desk
    R(bx - 1, top - 1, 2, 1, L.bone); R(bx + 11, top - 1, 2, 1, L.bone);
    // the skull
    R(hx + 1, headTop, 6, 1, L.bone);
    R(hx, headTop + 1, 8, 4, L.bone);
    R(hx + 7, headTop + 1, 1, 4, L.boneShade);
    R(hx + 1, headTop + 5, 6, 1, L.bone);                // cheekbones
    R(hx + 1, headTop + 2, 2, 2, L.dark); R(hx + 5, headTop + 2, 2, 2, L.dark);   // eye sockets
    if (!shut) { R(hx + 2, headTop + 3 - (look ? 1 : 0), 1, 1, L.glow); R(hx + 5, headTop + 3 - (look ? 1 : 0), 1, 1, L.glow); }
    R(hx + 3, headTop + 4, 2, 1, L.dark);                // the nose
    R(hx + 2, headTop + 6, 4, 1, L.bone);                // top teeth
    R(hx + 3, headTop + 6, 1, 1, L.boneShade);
    if (jawDrop) R(hx + 2, headTop + 7, 4, 1, L.dark);   // mouth open
    R(hx + 2, headTop + 7 + jawDrop, 4, 1, L.bone);      // the jaw
    R(hx + 4, headTop + 7 + jawDrop, 1, 1, L.boneShade);
    if (nodding && k > 0.3) {                            // a cobweb spun while they doze
      const n = Math.min(4, Math.floor((k - 0.3) * 12));
      const web = [[-1, -1], [-2, -2], [0, -2], [-2, 0], [-3, -3], [1, -3], [-3, 1]];
      for (let i = 0; i < Math.min(web.length, 3 + n); i++) R(hx + web[i][0], headTop + web[i][1], 1, 1, L.web);
    }
    wearHat(); return;
  }

  // The others: a person. Neck, then the body, then the head on top.
  const skin = L.skin;
  R(cx - 1, headTop + 8, 2, Math.max(1, chestTop - headTop - 8), L.skinShade);

  if (tier === 1) {
    // ---- the temp: grey cardigan over a blue shirt, headset, coffee mug ----
    chest(L.top, L.topShade);
    R(bx + 4, chestTop, 4, 2, L.shirt); R(bx + 5, chestTop + 2, 2, 2, L.shirt);
    head(skin, L.skinShade);
    R(hx + 1, headTop, 6, 2, L.hair); R(hx, headTop + 1, 8, 1, L.hair);    // messy hair
    R(hx + 1, headTop + 2, 3, 1, L.hair); R(hx, headTop + 2, 1, 2, L.hair); R(hx + 7, headTop + 2, 1, 2, L.hair);
    R(hx + 2, headTop - 1, 1, 1, L.hairLight); R(hx + 6, headTop - 1, 1, 1, L.hair);   // tufts sticking up
    eyes(L.eyes, skin);
    if (!shut) { R(hx + 2, eyeRow + 1, 1, 1, L.skinShade); R(hx + 5, eyeRow + 1, 1, 1, L.skinShade); }   // bags under the eyes
    R(hx + 3, headTop + 6, 2, 1, talk && moves ? L.eyes : L.mouth);
    // the headset: band over the top, an ear cup, the mic swung round to the mouth
    R(hx + 1, headTop - 1, 6, 1, L.headset);
    R(hx - 1, headTop + 3, 1, 3, L.headset);
    R(hx, headTop + 5, 1, 1, L.headset); R(hx + 1, headTop + 6, 1, 1, L.mic);
    // hands: the mug (right of the picture, their left) and typing on the keys
    const sipK = act === 'sip' && moves ? k : -1;
    const up = sipK >= 0 ? (sipK < 0.2 ? Math.round(sipK / 0.2 * 6) : sipK > 0.8 ? Math.round((1 - sipK) / 0.2 * 6) : 6) : 0;
    const mx = bx + 11 - (up >= 5 ? 2 : 0);
    const my = top - 4 - up;
    R(mx, my, 3, 3, L.mug); R(mx + 3, my + 1, 1, 1, L.mug); R(mx + 2, my, 1, 3, L.mugShade);
    R(mx, my, 3, 1, L.coffee);
    R(mx - 1, my + 2, 1, 1, skin);                       // fingers round it
    if (up === 0 && moves && Math.floor(t * 1.5) % 3 === 0) R(mx + 1, my - 2, 1, 1, L.steam);
    const typing = act === 'type' && moves ? Math.floor(t * 8) % 2 : 0;
    R(cx - 4, top - 1, 6, 1, L.keys);                    // a keyboard on the desk
    R(cx - 5 + typing, top - 2, 2, 1, skin);
    R(cx - 1 - typing, top - 2, 2, 1, skin);
    wearHat(); return;
  }

  if (tier === 2) {
    // ---- the concierge: red jacket, gold epaulettes, white shirt, black bow tie ----
    chest(L.top, L.topShade);
    R(bx + 5, chestTop, 2, top - chestTop, L.shirt);
    R(bx + 4, chestTop, 1, 2, L.shirt); R(bx + 7, chestTop, 1, 2, L.shirt);
    R(bx + 5, chestTop + 4, 1, 1, L.gold); R(bx + 6, chestTop + 6, 1, 1, L.gold);   // buttons
    R(bx, chestTop, 3, 1, L.gold); R(bx + 9, chestTop, 3, 1, L.gold);              // epaulettes
    R(bx, chestTop + 1, 1, 1, L.goldShade); R(bx + 2, chestTop + 1, 1, 1, L.goldShade);
    R(bx + 9, chestTop + 1, 1, 1, L.goldShade); R(bx + 11, chestTop + 1, 1, 1, L.goldShade);
    // the bow tie; straightening it, one wing droops, a gloved hand sets it right
    const fixing = act === 'bowtie' && moves && during(0.1, 0.9);
    const droop = fixing && k < 0.55 ? 1 : 0;
    R(cx - 2, chestTop, 2, 2, L.bow); R(cx + 1, chestTop + droop, 2, 2, L.bow); R(cx, chestTop, 1, 1, L.bow);
    if (fixing) { R(cx + 2, chestTop - 1 + droop, 2, 2, L.glove); R(cx + 3, chestTop + 1, 2, top - chestTop - 1, L.topShade); }
    head(skin, L.skinShade);
    R(hx + 1, headTop, 6, 1, L.hair); R(hx, headTop + 1, 8, 1, L.hair); R(hx, headTop + 2, 1, 2, L.hair); R(hx + 7, headTop + 2, 1, 1, L.hair);
    R(hx + 2, headTop + 1, 2, 1, L.hairShine);           // slicked, a side parting
    eyes(L.eyes, skin);
    // a handlebar mustache: it twitches when they talk
    const tw = talk && moves ? 1 : 0;
    R(hx + 2, headTop + 5 + tw, 4, 1, L.mustache);
    R(hx + 1, headTop + 4 + tw, 1, 1, L.mustache); R(hx + 6, headTop + 4 + tw, 1, 1, L.mustache);
    if (tw) R(hx + 3, headTop + 7, 2, 1, L.eyes);
    // gloved hands folded on the desk (unless one is at the bow tie)
    R(cx - 3, top - 1, 3, 1, L.glove); if (!fixing) R(cx, top - 1, 3, 1, L.glove);
    wearHat(); return;
  }

  if (tier === 3) {
    // ---- Sky Tower: dark suit, a sleek bob, an earpiece, a tablet ----
    chest(L.top, L.topShade);
    R(bx + 4, chestTop, 4, 2, L.shirt); R(bx + 5, chestTop + 2, 2, 1, L.shirt);
    head(skin, L.skinShade);
    R(hx + 1, headTop, 6, 1, L.hair); R(hx, headTop + 1, 8, 2, L.hair);     // the bob, swept across
    R(hx, headTop + 3, 1, 4, L.hair); R(hx + 7, headTop + 3, 1, 4, L.hair);
    R(hx + 1, headTop + 2, 3, 1, L.hair);
    R(hx + 2, headTop, 3, 1, L.hairShine);
    eyes(L.eyes, skin);
    R(hx + 3, headTop + 6, 2, 1, talk && moves ? L.eyes : L.lips);
    // the earpiece (it glows while they touch it) and a curl of wire
    const ear = act === 'ear' && moves && during(0.1, 0.9);
    R(hx + 7, headTop + 4, 1, 1, ear ? L.budGlow : L.bud);
    R(hx + 8, headTop + 5, 1, 2, L.topShade);
    if (ear) { R(hx + 8, headTop + 4, 2, 2, skin); R(hx + 9, headTop + 6, 1, chestTop - headTop - 6, L.top); }
    // the tablet, held at the chest; tapping it, the screen changes
    const tapping = act === 'tap' && moves && during(0.1, 0.9);
    R(cx - 3, top - 5, 7, 5, L.tablet);
    R(cx - 2, top - 4, 5, 3, L.screen);
    R(cx - 2 + (tapping ? steps(4) % 3 : 0), top - 4, 2, 1, L.screenHi);
    R(cx - 4, top - 3, 1, 2, skin); if (!ear) R(cx + 4, top - 3, 1, 2, skin);
    if (tapping) R(cx + (steps(4) % 2), top - 3 - (steps(4) % 2), 1, 1, skin);   // a fingertip on the glass
    wearHat(); return;
  }

  if (tier === 4) {
    // ---- the butler: tailcoat, wing collar, grey waistcoat; a silver tray in one hand ----
    chest(L.top, L.topShade);
    R(bx + 4, chestTop, 4, top - chestTop, L.waistcoat);
    R(bx + 4, chestTop, 1, 2, L.collar); R(bx + 7, chestTop, 1, 2, L.collar);
    R(cx - 1, chestTop, 2, 1, L.bow);
    head(skin, L.skinShade);
    R(hx + 1, headTop, 6, 1, skin);                      // bald on top, grey at the sides
    R(hx, headTop + 1, 1, 4, L.hair); R(hx + 7, headTop + 1, 1, 4, L.hair);
    R(hx + 1, headTop + 1, 1, 2, L.hairDark); R(hx + 6, headTop + 1, 1, 2, L.hairDark);
    R(hx + 1, eyeRow - 1, 2, 1, L.hair); R(hx + 5, eyeRow - 2, 2, 1, L.hair);   // eyebrows (one raised, of course)
    eyes(L.eyes, skin);
    R(hx + 3, headTop + 6, 2, 1, talk && moves ? L.eyes : L.mouth);
    // the tray, held flat at shoulder height (a little adjustment now and then);
    // lobby.js stands the champagne bottle on it
    const adjust = act === 'tray' && moves && during(0.2, 0.6) ? 1 : 0;
    const ty = top - 7 - adjust;
    R(cx + 2, ty, 9, 1, L.tray); R(cx + 2, ty, 3, 1, L.trayHi); R(cx + 2, ty + 1, 9, 1, L.trayShade);
    R(cx + 5, ty + 2, 2, 1, L.glove);                    // the gloved hand under it
    R(cx + 5, ty + 3, 2, top - ty - 3, L.top);
    R(cx - 5, top - 1, 3, 1, L.glove);                   // the other hand on the desk
  }

  wearHat();
}

// Where the butler's tray is (for lobby.js's champagne bottle): its left end and top row.
function butlerTray(cx, top, { act = null, k = 0, still = false } = {}) {
  const adjust = act === 'tray' && !still && k >= 0.2 && k < 0.6 ? 1 : 0;
  return { x: cx + 2, y: top - 7 - adjust };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { RECEPTIONIST_LOOKS, DESK_BELLS, RECEPTIONIST_AT, drawReceptionist, drawDeskBell, butlerTray };
}
