/*
 * avatar.js — your rider: a little pixel person who travels with you.
 *
 * In the lobby they step out of the elevator when the doors open and lean on
 * the wall beside it (lobby.js). During a ride they stand in the car and,
 * while a song plays, vibe to it (elevator.js).
 *
 * The rider is drawn from rectangles worked out from their height, so the
 * same design works at 11 pixels tall (inside the car) and at 40 (in the
 * lobby). Two starting looks for now, picked in Settings; one day there'll be
 * more to customise (see AVATAR_LOOKS).
 */

// The Record Shop Regular: someone who stopped at a record shop on the way
// home and has just stepped into the elevator. Both riders share this outfit
// (a faded walnut chore jacket worn open over a cream tee, dark washed jeans,
// understated sneakers with light soles, headphones resting round the neck),
// and are told apart by their hair and silhouette. Each colour is one part.
const RECORD_SHOP = {
  top: '#9a7752', topShade: '#7d5e3f',          // the faded walnut jacket (its left sleeve and right edge in shade)
  tee: '#f1e6cc', teeShade: '#d8c8a4',          // warm cream T-shirt
  legs: '#4f6491', legsShade: '#43578a', legsHi: '#6e86b6',   // dark washed jeans, a lighter fade down one leg
  shoes: '#8b8579', sole: '#f3ecda',            // grey canvas sneakers, light soles
  cups: '#4b4a4f', cupsShade: '#34343a', cupsHi: '#a29a8c',   // soft graphite ear cups, a warm-grey highlight
  eyes: '#1d130d',
  outline: '#2a1c14',                           // a thin dark-brown edge (set to null for none)
};

// The two starting riders. Only skin and hair are their own; the rest is the shared outfit.
const AVATAR_LOOKS = {
  male: {
    ...RECORD_SHOP,
    skin: '#d9a172', skinShade: '#b9805a',
    hair: '#3b2414', hairStyle: 'short',          // short, with a little quiff
  },
  female: {
    ...RECORD_SHOP,
    skin: '#f0c39a', skinShade: '#d29f78',
    hair: '#a8441c', hairStyle: 'long',           // long auburn hair; a cropped jacket and slimmer legs
  },
};
const AVATAR_KINDS = Object.keys(AVATAR_LOOKS);

/*
 * Draw a rider.
 *   rect(x, y, w, h, color) – the canvas's own pixel-drawing function
 *   kind  – 'male' or 'female'
 *   x     – the column their middle stands on
 *   foot  – the row just below their shoes
 *   h     – how tall they are, in pixels
 *   pose  – 'stand', 'walk', 'lean' (on a wall to their left) or 'vibe'
 *   t     – seconds, for blinking and the walk cycle
 *   beat  – for 'vibe': where we are in the beat, 0–1 (0 = on the beat)
 *   bar   – for 'vibe': which beat it is, so moves can alternate
 */
function drawAvatar(rect, { kind = 'male', x, foot, h, pose = 'stand', t = 0, beat = 0, bar = 0 }) {
  const L = AVATAR_LOOKS[kind] || AVATAR_LOOKS.male;
  const parts = [];   // everything drawn, in order: the outline goes under all of it
  const R = (px, py, w, hh, c) => { if (w > 0 && hh > 0) parts.push([px, py, w, hh, c]); };

  // Proportions, from the height
  const headH = Math.max(3, Math.round(h * 0.27));
  const torsoH = Math.max(3, Math.round(h * 0.33));
  let legH = Math.max(2, h - headH - torsoH);
  const bodyW = 2 * Math.max(1, Math.round(h * 0.12)) + 1;   // always odd, so it has a middle
  const headW = bodyW;
  const legW = Math.max(1, Math.round(bodyW * 0.35) - (L.hairStyle === 'long' && bodyW >= 9 ? 1 : 0));
  const armW = Math.max(1, Math.round(h / 22));
  const shoeH = Math.max(1, Math.round(h / 18));
  const big = h >= 20;   // room for eyes, zips and headphones
  const half = Math.floor(bodyW / 2);

  // How the pose moves each part (pixels): body leaning, knees bending, head nodding…
  let bodyX = 0;      // torso and head, sideways
  let headX = 0;      // head, extra sideways
  let headY = 0;      // head, extra down (a nod)
  let bend = 0;       // knees: the body sinks this much
  let liftL = 0;      // a foot off the ground
  let liftR = 0;
  let armL = 'down';  // 'down', 'up', 'swing' or 'folded'
  let armR = 'down';
  let footX = 0;      // feet, sideways (leaning: they stand out from the wall)
  let crossed = false;

  if (pose === 'walk') {
    const step = Math.floor(t * 8) % 2;
    if (step) liftL = 1; else liftR = 1;
    bend = step;                             // a little bob each step
    armL = step ? 'swing' : 'down';
    armR = step ? 'down' : 'swing';
  } else if (pose === 'lean') {
    const tilt = Math.max(1, Math.round(h * 0.06));
    footX = tilt;
    bodyX = -tilt;
    crossed = true;
    armL = 'folded';
    armR = 'folded';
    if (t % 5 < 1.2 && Math.floor(t * 6) % 2) liftR = 1;          // tapping a foot
    if (t % 7 > 6) headY = 1;                                     // a little nod now and then
  } else if (pose === 'vibe') {
    const onBeat = beat < 0.35;
    bend = onBeat ? 1 : 0;                                        // bouncing at the knees
    headY = onBeat ? 1 : 0;                                       // nodding along
    bodyX = bar % 4 === 1 ? 1 : bar % 4 === 3 ? -1 : 0;           // swaying side to side
    headX = bodyX;
    if (bar % 2) armL = 'up'; else armR = 'up';                   // a hand in the air, then the other
    if (bar % 8 >= 6) { armL = 'up'; armR = 'up'; }               // both, for the big moment
  } else if (t % 6 > 5.85) {
    headY = 0;                                                    // (standing still: just blinking)
  }

  // ---- legs and shoes ----
  legH -= bend;
  const hipY = foot - legH;
  const legLX = x - half + footX + (bodyW - (legW * 2 + 1) > 0 ? Math.floor((bodyW - legW * 2 - 1) / 2) : 0);
  const legRX = legLX + legW + 1;
  // A sneaker: grey canvas on top, a light sole under it (one light pixel when it's tiny).
  const shoe = (sx, sy, w) => {
    if (shoeH > 1) { R(sx, sy, w, shoeH - 1, L.shoes); R(sx, sy + shoeH - 1, w, 1, L.sole); }
    else R(sx, sy, w, 1, L.sole);
  };
  const drawLeg = (lx, lift, shadeIt) => {
    R(lx, hipY, legW, legH - shoeH - lift, shadeIt ? L.legsShade : L.legs);
    if (!shadeIt && legW >= 3 && big) R(lx, hipY, 1, legH - shoeH - lift, L.legsHi);   // the fade on the lit leg
    shoe(lx - (shadeIt ? 1 : 0), foot - shoeH - lift, legW + 1);
  };
  if (crossed) {
    // Leaning: the legs angle out from the wall, and the left ankle crosses over the right.
    const base = legLX - footX;                       // where the legs would stand straight
    const kneeY = hipY + Math.floor((legH - shoeH) / 2);
    const thigh = base + Math.round(footX / 2);
    R(thigh, hipY, legW, kneeY - hipY, L.legsShade);
    R(thigh + legW + 1, hipY, legW, kneeY - hipY, L.legs);
    const shin = base + legW + 1 + footX;              // the right leg, planted
    R(shin, kneeY, legW, foot - shoeH - kneeY, L.legsShade);
    shoe(shin, foot - shoeH, legW + 1);
    const cross = shin + Math.max(1, Math.ceil(legW / 2)); // the left leg, crossed in front of it
    R(cross - legW, kneeY, legW, 1, L.legs);
    R(cross, kneeY, legW, foot - shoeH - kneeY - liftR, L.legs);
    shoe(cross, foot - shoeH - liftR, legW + 1);
  } else {
    drawLeg(legLX, liftL, true);
    drawLeg(legRX, liftR, false);
  }

  // ---- torso ----
  const bx = x - half + bodyX;
  const torsoY = hipY - torsoH;
  const hx = x - Math.floor(headW / 2) + bodyX + headX;
  const hy = torsoY - headH + headY;
  if (L.hairStyle === 'long') { // hair falling down behind the shoulders
    const fall = Math.max(1, Math.round(headH * 0.6));
    R(hx - 1, hy + 1, headW + 2, headH - 1 + fall, L.hair);
  }
  // The tee, then the open jacket: a panel down each side, the tee showing between.
  // The long-haired rider's jacket is cropped a row short, so her tee hem peeks out.
  const panel = bodyW >= 11 ? 3 : bodyW >= 9 ? 2 : 1;
  const jackH = L.hairStyle === 'long' && big ? torsoH - 1 : torsoH;
  R(bx, torsoY, bodyW, torsoH, L.tee);
  if (big) R(bx + panel, torsoY + torsoH - 1, bodyW - panel * 2, 1, L.teeShade);   // the tee's hem, in shade
  R(bx, torsoY, panel, jackH, L.top);
  R(bx + bodyW - panel, torsoY, panel, jackH, L.top);
  R(bx + bodyW - 1, torsoY, 1, jackH, L.topShade);                       // shading on one side
  if (big) R(bx, torsoY + jackH - 1, panel, 1, L.topShade);               // a flat, boxy hem
  if (big && torsoH >= 9) {                                              // patch pockets
    R(bx, torsoY + jackH - 4, panel, 2, L.topShade);
    R(bx + bodyW - panel, torsoY + jackH - 4, panel, 2, L.topShade);
  }

  // ---- arms ----
  const armLen = torsoH + Math.max(0, Math.round(h * 0.04));
  const handH = Math.max(1, Math.round(h / 20));
  const arm = (side, how) => {
    const ax = side < 0 ? bx - armW : bx + bodyW;
    if (how === 'folded') return;
    if (how === 'up') { // straight up in the air
      const upLen = Math.max(2, Math.round(armLen * 0.8));
      R(ax, torsoY - upLen + handH, armW, upLen, L.top);
      R(ax, torsoY - upLen, armW, handH, L.skin);
      return;
    }
    const lift = how === 'swing' ? 1 : 0;
    R(ax, torsoY + 1 - lift, armW, armLen - handH - 1, side < 0 ? L.topShade : L.top);
    R(ax, torsoY + armLen - handH - lift, armW, handH, L.skin);
  };
  arm(-1, armL);
  arm(1, armR);
  if (armL === 'folded') { // arms crossed over the chest
    const fy = torsoY + Math.round(torsoH * 0.45);
    const fh = Math.max(1, Math.round(torsoH * 0.25));
    R(bx - armW, fy, bodyW + armW * 2, fh, L.topShade);
    R(bx - armW, fy, armW, fh, L.skin);
    R(bx + bodyW, fy, armW, fh, L.skin);
  }

  // ---- head ----
  R(hx, hy, headW, headH, L.skin);
  R(hx, hy + headH - 1, headW, 1, L.skinShade);                       // chin shadow
  // hair on top
  const hairH = Math.max(1, Math.round(headH * 0.32));
  R(hx, hy, headW, hairH, L.hair);
  if (L.hairStyle === 'short') {
    R(hx - (big ? 1 : 0), hy, 1, Math.round(headH * 0.5), L.hair);    // sideburns
    R(hx + headW - (big ? 0 : 1), hy, 1, Math.round(headH * 0.5), L.hair);
    if (big) R(hx + 1, hy - 1, Math.ceil(headW / 2), 1, L.hair);        // a little quiff
  } else {
    R(hx - 1, hy, headW + 2, hairH, L.hair);
    if (big) R(hx + Math.floor(headW / 2), hy + hairH, Math.ceil(headW / 2), 1, L.hair); // a side fringe
  }
  // face: two tall dot eyes and no mouth
  if (headW >= 5) {
    const ey = hy + Math.max(hairH + 1, Math.round(headH * 0.55));
    const blink = t % 4 > 3.85;
    const tall = headH >= 8 ? 2 : 1;
    const eyeH = blink ? 1 : tall;
    const inset = Math.max(1, Math.round(headW * 0.25));
    const eyeDY = blink ? tall - 1 : 0;
    R(hx + inset, ey + eyeDY, 1, eyeH, L.eyes);
    R(hx + headW - 1 - inset, ey + eyeDY, 1, eyeH, L.eyes);
  }

  // ---- the headphones, resting round the neck ----
  // Two soft graphite ear cups sit just inside the open jacket collar, a warm-grey
  // highlight on each, with a strip of cream tee left showing between them.
  const gap = bodyW >= 7 ? 3 : 1;                                     // cream between the cups
  const cupW = bodyW >= 11 ? 3 : bodyW >= 7 ? 2 : 1;
  const cupH = bodyW >= 5 ? Math.max(2, Math.round(torsoH * 0.3)) : 1;
  const cupInset = Math.max(0, (bodyW - gap) / 2 - cupW);
  for (const cx of [bx + cupInset, bx + bodyW - cupInset - cupW]) {
    R(cx, torsoY, cupW, cupH, L.cups);
    if (cupW >= 2 && cupH >= 3) R(cx, torsoY + cupH - 1, cupW, 1, L.cupsShade);   // a darker lower edge, so they look round
    if (cupW >= 2 && cupH >= 2) R(cx, torsoY, 1, 1, L.cupsHi);                    // a small highlight, top corner
  }

  // ---- put it on the canvas: a thin dark edge underneath, then every part in order ----
  if (L.outline) {
    for (const [px, py, w, hh] of parts) {
      const bottom = Math.min(py + hh + 1, foot);                     // never below the floor
      if (bottom > py - 1) rect(px - 1, py - 1, w + 2, bottom - (py - 1), L.outline);
    }
  }
  for (const [px, py, w, hh, c] of parts) rect(px, py, w, hh, c);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { AVATAR_LOOKS, AVATAR_KINDS, drawAvatar };
}
