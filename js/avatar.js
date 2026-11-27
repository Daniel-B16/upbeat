/*
 * avatar.js — your rider: a little pixel person who travels with you.
 *
 * In the lobby they step out of the elevator when the doors open and lean on
 * the wall beside it (lobby.js). During a ride they stand in the car and,
 * while a song plays, vibe to it (elevator.js).
 *
 * The rider is drawn from rectangles worked out from their height, so the
 * same design works at 11 pixels tall (inside the car) and at 40 (in the
 * lobby). Two starting looks for now, picked on the title screen; one day
 * there'll be more to customise (see AVATAR_LOOKS).
 */

// The starting looks. Each colour is one part of the outfit.
const AVATAR_LOOKS = {
  male: {
    skin: '#d9a172', skinShade: '#b9805a',
    hair: '#3b2414', hairStyle: 'short',
    top: '#2f6fd0', topShade: '#22529c', topTrim: '#f2f2f2',   // a blue hoodie with white drawstrings
    legs: '#2c3348', legsShade: '#1f2536',                     // dark jeans
    shoes: '#f2f2f2', shoeShade: '#b8b8b8',
    phones: '#ff4d4d',                                         // red headphones
  },
  female: {
    skin: '#f0c39a', skinShade: '#d29f78',
    hair: '#a8441c', hairStyle: 'long',                        // long auburn hair
    top: '#e0508a', topShade: '#b13a6a', topTrim: '#ffd34d',   // a pink jacket, gold zip
    skirt: '#2d5ea8', skirtShade: '#21467e',                   // a denim skirt
    legs: '#3a2a52', legsShade: '#2a1e3c',                     // dark tights
    shoes: '#ffffff', shoeShade: '#c4c4c4',
    phones: '#2ee6c8',                                         // mint headphones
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
  const R = (px, py, w, hh, c) => { if (w > 0 && hh > 0) rect(px, py, w, hh, c); };

  // Proportions, from the height
  const headH = Math.max(3, Math.round(h * 0.27));
  const torsoH = Math.max(3, Math.round(h * 0.33));
  let legH = Math.max(2, h - headH - torsoH);
  const bodyW = 2 * Math.max(1, Math.round(h * 0.12)) + 1;   // always odd, so it has a middle
  const headW = bodyW;
  const legW = Math.max(1, Math.round(bodyW * 0.35));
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
  const drawLeg = (lx, lift, shadeIt) => {
    R(lx, hipY, legW, legH - shoeH - lift, shadeIt ? L.legsShade : L.legs);
    R(lx - (shadeIt ? 1 : 0), foot - shoeH - lift, legW + 1, shoeH, L.shoes);
    if (shoeH > 1) R(lx - (shadeIt ? 1 : 0), foot - 1 - lift, legW + 1, 1, L.shoeShade);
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
    R(shin, foot - shoeH, legW + 1, shoeH, L.shoeShade);
    const cross = shin + Math.max(1, Math.ceil(legW / 2)); // the left leg, crossed in front of it
    R(cross - legW, kneeY, legW, 1, L.legs);
    R(cross, kneeY, legW, foot - shoeH - kneeY - liftR, L.legs);
    R(cross, foot - shoeH - liftR, legW + 1, shoeH, L.shoes);
  } else {
    drawLeg(legLX, liftL, true);
    drawLeg(legRX, liftR, false);
  }
  if (L.skirt) { // a short skirt over the top of the legs
    const skirtH = Math.max(1, Math.round(legH * 0.35));
    R(x - half - 1 + bodyX + Math.round(footX / 2), hipY, bodyW + 2, skirtH, L.skirt);
    if (big) R(x - half - 1 + bodyX + Math.round(footX / 2), hipY + skirtH - 1, bodyW + 2, 1, L.skirtShade);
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
  R(bx, torsoY, bodyW, torsoH, L.top);
  if (big) {
    R(bx + bodyW - 1, torsoY + 1, 1, torsoH - 1, L.topShade);           // shading on one side
    if (L.hairStyle === 'short') {                                       // hoodie: drawstrings and a pocket
      R(x + bodyX - 2, torsoY + 1, 1, Math.max(2, Math.round(torsoH * 0.3)), L.topTrim);
      R(x + bodyX + 2, torsoY + 1, 1, Math.max(2, Math.round(torsoH * 0.3)), L.topTrim);
      R(bx + 2, torsoY + torsoH - Math.max(2, Math.round(torsoH * 0.3)), bodyW - 4, 1, L.topShade);
    } else {                                                             // jacket: a zip down the middle
      R(x + bodyX, torsoY + 1, 1, torsoH - 1, L.topTrim);
    }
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
  // face
  if (headW >= 5) {
    const ey = hy + Math.max(hairH + 1, Math.round(headH * 0.55));
    const blink = t % 4 > 3.85;
    const eyeH = blink ? 1 : Math.max(1, Math.round(headH / 9));
    const inset = Math.max(1, Math.round(headW * 0.25));
    const eyeDY = blink ? Math.max(0, Math.round(headH / 9) - 1) : 0;
    R(hx + inset, ey + eyeDY, 1, eyeH, '#1a1a1a');
    R(hx + headW - 1 - inset, ey + eyeDY, 1, eyeH, '#1a1a1a');
    if (headH >= 8) R(hx + Math.floor(headW / 2) - 1, ey + Math.max(2, Math.round(headH * 0.22)), 3, 1, '#a0524a'); // a smile
  }
  // headphones: a band over the head and a cup on each ear
  if (big) {
    R(hx, hy - 1, headW, 1, '#202020');
    const cupY = hy + Math.round(headH * 0.35);
    const cupH = Math.max(2, Math.round(headH * 0.4));
    R(hx - 2, cupY, 2, cupH, L.phones);
    R(hx + headW, cupY, 2, cupH, L.phones);
  } else {
    R(hx - 1, hy + 1, 1, 1, L.phones);
    R(hx + headW, hy + 1, 1, 1, L.phones);
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { AVATAR_LOOKS, AVATAR_KINDS, drawAvatar };
}
