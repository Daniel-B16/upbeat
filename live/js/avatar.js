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
  watch: '#d9b24a',                             // a small gold wristwatch (seen when they glance at it)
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
 *   pose  – 'stand', 'walk', 'lean' (on a wall to their left) or 'vibe', or
 *           one of the short reactions during a song (see AVATAR_REACTIONS):
 *           'pump' (a fist pump), 'hop' (a hop and fist pump), 'shrug' (a
 *           friendly shrug and head tilt), 'watch' (a glance at the wrist),
 *           'scratch' (scratching their head), 'celebrate' (a little dance) and
 *           'impressed' (looking around, wide-eyed). `k` is how far through it
 *           they are, 0–1; each starts and ends close to standing.
 *   k     – a reaction's progress, 0–1
 *   phones – the headphones: 0 = resting round the neck, 1 = on the ears,
 *           in between = on the way (hands holding them)
 *   tense – for 'vibe': the last seconds of a song: a quicker, tighter nod
 *   still – reduced motion: reactions become small pose changes, no hops or wiggles
 *   facing – 'front' (the default), or 'left' / 'right' for a side view: they walk
 *            with a proper stride and lean straight back against a wall behind them
 *   quarter – side view only: a three-quarter turn, on the way round to face front
 *   settle – 'lean' only: 0 = just arrived at the wall, 1 = fully relaxed against it
 *   phase – side-view walk only: where we are in the stride, in radians (one full
 *           turn = two steps); it follows t when it isn't given
 *   t     – seconds, for blinking and the walk cycle
 *   beat  – for 'vibe': where we are in the beat, 0–1 (0 = on the beat)
 *   bar   – for 'vibe': which beat it is, so moves can alternate
 *   intensity – for 'vibe': how hard they dance, 0–1 (the music's loudness).
 *           0.5 (the default) is the usual moves; quieter, they just nod
 *           along; louder, they sink lower on the beat and throw both hands up more.
 */
// How long each reaction lasts, in seconds (the car plays one, then goes back to vibing).
const AVATAR_REACTIONS = { pump: 0.55, hop: 0.7, shrug: 0.8, watch: 0.9, scratch: 1.1, celebrate: 1.6, impressed: 1.4 };

function drawAvatar(rect, { kind = 'male', x, foot, h, pose = 'stand', t = 0, beat = 0, bar = 0, intensity = 0.5, facing = 'front', phase, quarter = false, settle = 1, k = 0, phones = 0, tense = false, still = false }) {
  const L = AVATAR_LOOKS[kind] || AVATAR_LOOKS.male;
  if (facing === 'left' || facing === 'right') return drawSide(rect, L, { x, foot, h, pose, t, phase, quarter, dir: facing === 'left' ? -1 : 1 });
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
  let hop = 0;        // the whole rider off the ground (a jump)
  let look = 0;       // eyes to the left (-1) or right (1)
  let wide = false;   // eyes wide open (impressed)
  let scratchY = 0;   // the scratching hand's wiggle
  const step = (n) => Math.min(n - 1, Math.floor(Math.max(0, Math.min(0.999, k)) * n));   // which of n equal steps

  if (pose === 'walk') {
    const step = Math.floor(t * 8) % 2;
    if (step) liftL = 1; else liftR = 1;
    bend = step;                             // a little bob each step
    armL = step ? 'swing' : 'down';
    armR = step ? 'down' : 'swing';
  } else if (pose === 'lean') {
    // Facing us, standing tall, shoulder to the wall: they relax into it (settle 0 → 1):
    // knees ease, the arms fold, the head dips and comes back up. No tilt, so the legs stay natural.
    const k = Math.max(0, Math.min(1, settle));
    bend = k > 0.35 ? 1 : 0;
    if (k > 0.55) { armL = 'folded'; armR = 'folded'; crossed = false; }
    if (k > 0.35 && k < 0.8) headY = 1;
    if (k >= 1 && t % 5 < 1.2 && Math.floor(t * 6) % 2) liftR = 1;   // tapping a foot
    if (k >= 1 && t % 7 > 6) headY = 1;                                // a little nod now and then
  } else if (pose === 'pump') {
    // A fist pump: the fist comes up to the shoulder, punches up, comes back, punches again.
    const s = step(4);
    armR = still ? 'up' : ['fist', 'up', 'fist', 'up'][s];
    headY = s % 2 ? 0 : 1;
    if (still) headY = 0;
  } else if (pose === 'hop') {
    // A big one: a little hop with both fists up, then a pump on landing.
    const s = step(5);
    if (!still) hop = s === 1 ? (h >= 20 ? 3 : 2) : s === 2 ? 1 : 0;
    bend = !still && (s === 0 || s === 3) ? 1 : 0;
    armL = still ? 'up' : ['fist', 'up', 'up', 'fist', 'up'][s];
    armR = still ? 'up' : ['fist', 'up', 'up', 'up', 'fist'][s];
  } else if (pose === 'shrug') {
    // A friendly shrug: palms out, shoulders up, head tipped to one side.
    const s = step(4);
    const on = still || (s >= 1 && s <= 2);
    if (on) { armL = 'shrug'; armR = 'shrug'; headX = 1; }
  } else if (pose === 'watch') {
    // A quick glance at the wrist: the left forearm comes across, the head dips to look.
    const s = step(4);
    if (still || (s >= 1 && s <= 2)) { armL = 'watch'; headY = 1; headX = -1; look = -1; }
  } else if (pose === 'scratch') {
    // Scratching their head: right hand up on top, a little wiggle, head tilted.
    const s = step(6);
    if (still || (s >= 1 && s <= 4)) { armR = 'head'; headX = -1; scratchY = still ? 0 : Math.floor(t * 12) % 2; }
  } else if (pose === 'celebrate') {
    // A little dance: side to side with the arms going up in turn, a hop at the end of each phrase.
    const s = step(8);
    if (still) { armL = 'up'; armR = 'up'; } else {
      bodyX = [-1, 0, 1, 0, -1, 0, 1, 0][s];
      headX = bodyX;
      armL = ['up', 'down', 'fist', 'up', 'up', 'down', 'fist', 'up'][s];
      armR = ['fist', 'up', 'up', 'up', 'fist', 'up', 'up', 'up'][s];
      hop = s === 3 || s === 7 ? (h >= 20 ? 2 : 1) : 0;
      bend = s % 2 === 0 ? 1 : 0;
    }
  } else if (pose === 'impressed') {
    // Arriving somewhere new: a look left, a look right, then eyes wide.
    // Each look comes with a point at the room, so it reads even at car size (no eyes there).
    const s = step(4);
    wide = true;
    if (still) { armL = 'fist'; armR = 'fist'; } else {
      look = [-1, 1, 0, 0][s];
      headX = look;
      if (s === 0) armL = 'point';
      else if (s === 1) armR = 'point';
      else { armL = 'fist'; armR = 'fist'; }   // then both fists up: "nice!"
    }
  } else if (pose === 'vibe' && tense) {
    // The last seconds: a quick, tight nod on every half beat; the arms stay in.
    headY = (beat * 2) % 1 < 0.4 ? 1 : 0;
    bend = beat < 0.25 && intensity >= 0.15 ? 1 : 0;
  } else if (pose === 'vibe') {
    const onBeat = beat < 0.35;
    headY = onBeat ? 1 : 0;                                       // nodding along
    if (intensity >= 0.15) {
      bend = onBeat ? (intensity > 0.8 && h >= 11 ? 2 : 1) : 0;   // bouncing at the knees (lower when it's loud)
      if (intensity >= 0.3) {
        bodyX = bar % 4 === 1 ? 1 : bar % 4 === 3 ? -1 : 0;       // swaying side to side
        headX = bodyX;
        if (bar % 2) armL = 'up'; else armR = 'up';               // a hand in the air, then the other
        if (bar % 8 >= 6 || (intensity > 0.75 && bar % 4 >= 2)) { armL = 'up'; armR = 'up'; }  // both, for the big moments
      }
    }
  } else if (t % 6 > 5.85) {
    headY = 0;                                                    // (standing still: just blinking)
  }

  // A hop lifts the whole rider (the outline still stops at the floor line below
  // them). Small (in the car, whose ceiling is just above their headphones) it's
  // a tuck jump instead: both feet leave the floor and the head stays where it is.
  const ground = foot;
  if (hop && h < 20) { liftL = Math.max(liftL, hop); liftR = Math.max(liftR, hop); hop = 0; }
  foot -= hop;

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

  // ---- the head's place (the arms can reach up to it) ----
  const hairH = Math.max(1, Math.round(headH * 0.32));

  // ---- the headphones: where the cups are, round the neck (0) or on the ears (1) ----
  const p = Math.max(0, Math.min(1, phones));
  const gap = bodyW >= 7 ? 3 : 1;                                     // cream between the cups, round the neck
  const cupW = bodyW >= 11 ? 3 : bodyW >= 7 ? 2 : 1;
  const cupH = bodyW >= 5 ? Math.max(2, Math.round(torsoH * 0.3)) : 1;
  const earH = bodyW >= 5 ? Math.max(2, Math.round(headH * 0.45)) : 2;   // on the ears: a little taller
  const cupInset = Math.max(0, (bodyW - gap) / 2 - cupW);
  const neckCups = [bx + cupInset, bx + bodyW - cupInset - cupW];
  const earY = hy + Math.max(hairH, Math.round((headH - earH) / 2));
  const earCups = [hx - cupW, hx + headW];
  const cupsAt = neckCups.map((nx, i) => Math.round(nx + (earCups[i] - nx) * p));
  const cupY = Math.round(torsoY + (earY - torsoY) * p);
  const cupHere = Math.round(cupH + (earH - cupH) * p);
  const moving = p > 0 && p < 1;                                      // the hands are holding them

  // ---- arms ----
  const armLen = torsoH + Math.max(0, Math.round(h * 0.04));
  const handH = Math.max(1, Math.round(h / 20));
  const arm = (side, how) => {
    const ax = side < 0 ? bx - armW : bx + bodyW;
    if (how === 'folded') return;
    if (how === 'hold') { // holding a cup of the headphones, on the way up or down
      const cx = side < 0 ? cupsAt[0] - armW : cupsAt[1] + cupW;
      const hand = Math.min(cupY + Math.floor(cupHere / 2), torsoY + 1);
      R(cx, hand + handH, armW, Math.max(1, torsoY + 2 - hand - handH), L.top);
      R(cx, hand, armW, handH, L.skin);
      return;
    }
    if (how === 'fist') { // bent up: the fist by the shoulder, ready to punch
      const upLen = Math.max(1, Math.round(armLen * 0.4));
      R(ax, torsoY - upLen + handH, armW, upLen, L.top);
      R(ax - (side < 0 ? 1 : 0), torsoY - upLen, armW + 1, handH + (h >= 20 ? 1 : 0), L.skin);
      return;
    }
    if (how === 'point') { // the arm straight out to the side at shoulder height, pointing
      const reach = Math.max(2, Math.round(armLen * 0.7));
      const ay = torsoY + 1;
      R(side < 0 ? ax - reach + armW : ax, ay, reach, armW, L.top);
      R(side < 0 ? ax - reach + armW - handH : ax + reach, ay, handH, armW, L.skin);
      return;
    }
    if (how === 'shrug') { // elbows in, forearms out, palms up at the waist
      const elbow = torsoY + Math.round(armLen * 0.5);
      R(ax, torsoY + 1, armW, elbow - torsoY - 1, L.top);
      R(ax + side, elbow - handH, armW, handH + 1, L.top);
      R(ax + side * 2, elbow - handH - 1, armW, handH, L.skin);
      return;
    }
    if (how === 'watch') { // the forearm across the chest, the wrist up toward the face
      const elbow = torsoY + Math.round(armLen * 0.55);
      R(ax, torsoY + 1, armW, elbow - torsoY, L.topShade);
      const reach = Math.max(2, half + 1);
      R(ax, elbow - 1, reach, Math.max(1, handH), L.top);
      R(ax + reach, elbow - 1 - (h >= 20 ? 1 : 0), Math.max(1, armW), handH + (h >= 20 ? 1 : 0), L.skin);
      if (h >= 20) R(ax + reach - 1, elbow - 1, 1, 1, L.watch);   // the watch
      return;
    }
    if (how === 'head') { // the hand on top of the head (scratching it)
      const handX = side < 0 ? hx - armW + 1 : hx + headW - 1;
      const handY = hy - 1 + scratchY;
      R(ax, handY + handH, armW, torsoY + 2 - handY - handH, L.top);
      R(Math.min(ax, handX), handY, Math.abs(ax - handX) + armW, handH, L.skin);
      return;
    }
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
  if (moving) { armL = 'hold'; armR = 'hold'; }   // both hands on the headphones while they move
  // A raised arm (up, a fist, on the head, pointing) is drawn last, in front of the head and the ear cups.
  const raised = (how) => ['up', 'fist', 'head', 'point'].includes(how);
  if (!raised(armL)) arm(-1, armL);
  if (!raised(armR)) arm(1, armR);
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
    const blink = !wide && t % 4 > 3.85;
    const tall = headH >= 8 ? 2 : 1;
    const eyeH = blink ? 1 : tall + (wide && headH >= 8 ? 1 : 0);
    const inset = Math.max(1, Math.round(headW * 0.25));
    const eyeDY = blink ? tall - 1 : wide && headH >= 8 ? -1 : 0;
    R(hx + inset + look, ey + eyeDY, 1, eyeH, L.eyes);
    R(hx + headW - 1 - inset + look, ey + eyeDY, 1, eyeH, L.eyes);
  }

  // ---- the headphones ----
  // Round the neck: two soft graphite ear cups sit just inside the open jacket
  // collar, a warm-grey highlight on each, with a strip of cream tee between them.
  // On the ears: a cup either side of the head and the band over the top. Even at
  // 11 pixels tall each cup has a light top pixel, so they read against the hair.
  if (p >= 0.75) R(hx, hy - 1, headW, 1, L.cups);                         // the band over the top of the head
  for (const cx of cupsAt) {
    R(cx, cupY, cupW, cupHere, L.cups);
    if (cupW >= 2 && cupHere >= 3) R(cx, cupY + cupHere - 1, cupW, 1, L.cupsShade);   // a darker lower edge, so they look round
    if (cupW >= 2 && cupHere >= 2) R(cx, cupY, 1, 1, L.cupsHi);                       // a small highlight, top corner
    else if (p > 0 && cupHere >= 2) R(cx, cupY, cupW, 1, L.cupsHi);                   // tiny: the top pixel light
  }
  if (p >= 0.75 && h >= 20) R(hx + 1, hy - 1, Math.max(1, headW - 2), 1, L.cupsShade);   // the band, padded

  if (raised(armL)) arm(-1, armL);
  if (raised(armR)) arm(1, armR);

  // ---- put it on the canvas: a thin dark edge underneath, then every part in order ----
  if (L.outline) {
    for (const [px, py, w, hh] of parts) {
      const bottom = Math.min(py + hh + 1, hop ? ground : foot);      // never below the floor
      if (bottom > py - 1) rect(px - 1, py - 1, w + 2, bottom - (py - 1), L.outline);
    }
  }
  for (const [px, py, w, hh, c] of parts) rect(px, py, w, hh, c);
}

// ---- the side view -------------------------------------------------------------------
// Everything is worked out facing right (u grows toward the front), then flipped for 'left'.
function sideShape(h, quarter) {
  const headH = Math.max(3, Math.round(h * 0.27));
  const torsoH = Math.max(3, Math.round(h * 0.33));
  const legH = Math.max(2, h - headH - torsoH);
  const bodyW = 2 * Math.max(1, Math.round(h * 0.12)) + 1;
  const D = Math.max(3, Math.round(bodyW * (quarter ? 0.84 : 0.62)));          // how deep the body is, front to back
  return { headH, torsoH, legH, bodyW, D, tb: -Math.floor(D / 2) };
}
// How far their back reaches behind the middle column (so a wall can be touched exactly).
function avatarBackReach(h) {
  return -sideShape(h).tb;
}

// Facing us, how far their right side (arm and its outline) reaches from the middle column.
function avatarFrontReach(h) {
  const bodyW = 2 * Math.max(1, Math.round(h * 0.12)) + 1;
  return Math.floor(bodyW / 2) + 1 + Math.max(1, Math.round(h / 22)) + 1;
}

// How far the body moves in one full walking cycle (two steps), so feet don't slide.
function avatarStride(h) {
  const { legH } = sideShape(h);
  return 4 * Math.max(1, Math.round((legH - Math.max(1, Math.round(h / 18))) * 0.34));
}

function drawSide(rect, L, { x, foot, h, pose, t, phase, quarter, dir }) {
  const parts = [];
  // u: how far in front of the middle column (back is negative), w: width
  const R = (u, py, w, hh, c) => { if (w > 0 && hh > 0) parts.push([dir > 0 ? x + u : x - u - w, py, w, hh, c]); };
  const { headH, torsoH, D, tb } = sideShape(h, quarter);
  let legH = sideShape(h).legH;
  const headW = 2 * Math.max(1, Math.round(h * 0.12)) + 1;
  const legW = Math.max(1, Math.round(headW * 0.35) - (L.hairStyle === 'long' && headW >= 9 ? 1 : 0));
  const armW = Math.max(1, Math.round(h / 22));
  const shoeH = Math.max(1, Math.round(h / 18));
  const big = h >= 20;
  const lean = pose === 'lean';
  const walk = pose === 'walk';

  // The stride: legs swing about the hip, the body dips a pixel as the legs spread.
  const A = Math.max(1, Math.round((legH - shoeH) * 0.34));           // how far a foot swings
  const ph = phase !== undefined ? phase : t * Math.PI * 2;
  const swing = (p) => (walk ? Math.round(A * Math.sin(p)) : 0);
  const liftOf = (p) => (walk && Math.cos(p) > 0 ? Math.round(Math.max(1, legH * 0.16) * Math.cos(p)) : 0);
  const dip = walk && big && Math.abs(Math.sin(ph)) > 0.82 ? 1 : 0;
  legH -= dip;
  let headY = 0;
  let tap = 0;
  if (lean) {
    if (t % 5 < 1.2 && Math.floor(t * 3) % 2) tap = 1;                 // tapping a foot
    if (t % 7 > 6.2) headY = 1;                                        // a little nod now and then
  }

  const hipY = foot - legH;
  const torsoY = hipY - torsoH;
  const lu = tb + Math.floor((D - legW) / 2);                          // where the legs hang from
  const kneeY = hipY + Math.floor((legH - shoeH) / 2);
  const leg = (o, lift, shade) => {
    const c = shade ? L.legsShade : L.legs;
    R(lu + Math.round(o / 2), hipY, legW, kneeY - hipY, c);                          // thigh
    const sh = lu + o - (lift > 0 ? 1 : 0);                                           // shin: knee bends when lifted
    R(sh, kneeY, legW, Math.max(1, foot - shoeH - lift - kneeY), c);
    const sy = foot - shoeH - lift;                                                   // sneaker, toe forward
    if (shoeH > 1) { R(sh, sy, legW + 2, shoeH - 1, L.shoes); R(sh, sy + shoeH - 1, legW + 2, 1, L.sole); }
    else R(sh, sy, legW + 2, 1, L.sole);
  };

  // ---- the far arm and leg, behind the body ----
  const armLen = torsoH + Math.max(0, Math.round(h * 0.04));
  const handH = Math.max(1, Math.round(h / 20));
  const armA = Math.max(1, A);
  const au = tb + Math.floor((D - armW) / 2);
  const arm = (s, c) => {                                                // a hanging arm swung s pixels forward
    const upper = Math.max(1, Math.round((armLen - handH) / 2));
    R(au + Math.round(s / 2), torsoY + 1, armW, upper, c);
    R(au + s, torsoY + 1 + upper, armW, armLen - handH - 1 - upper, c);
    R(au + s, torsoY + armLen - handH, armW, handH, L.skin);
  };
  if (lean) {
    leg(0, 0, true);                                                      // far foot planted under them
  } else {
    leg(swing(ph + Math.PI), liftOf(ph + Math.PI), true);
    if (walk) arm(Math.round(armA * Math.sin(ph)), L.top);          // far arm swings with the near leg
  }

  // ---- hair behind the head, then the torso ----
  const hb = lean ? tb : tb - Math.floor((headW - D) / 2) + (walk && big ? 1 : 0);   // head sits over the shoulders, a touch forward
  const hy = torsoY - headH + headY + (dip && big ? 0 : 0);
  if (L.hairStyle === 'long') {
    const fall = Math.max(1, Math.round(headH * 0.6));
    const out = lean ? 0 : 1;                                          // leaning, the hair rests on the wall instead of through it
    R(hb - out, hy + 1, Math.ceil(headW * 0.6) + out, headH - 1 + fall, L.hair);
  }
  R(tb, torsoY, D, torsoH, L.tee);
  const front = D >= 5 && quarter ? 2 : D >= 4 ? 1 : 0;                                          // a strip of cream tee down the front
  const jackH = L.hairStyle === 'long' && big ? torsoH - 1 : torsoH;
  R(tb, torsoY, D - front, jackH, L.top);
  R(tb, torsoY, 1, jackH, L.topShade);                                  // shading on the back
  if (big) R(tb, torsoY + jackH - 1, D - front, 1, L.topShade);          // a flat, boxy hem
  if (big && torsoH >= 9) R(tb + 1, torsoY + jackH - 4, Math.max(1, D - 3), 2, L.topShade);   // the pocket
  // the headphones: the near ear cup resting at the collar
  const cupW = headW >= 11 ? 2 : 1;
  const cupH = headW >= 5 ? Math.max(2, Math.round(torsoH * 0.3)) : 1;
  R(tb + D - front - cupW - (D >= 6 ? 1 : 0), torsoY, cupW, cupH, L.cups);
  if (cupW >= 2 && cupH >= 2) R(tb + D - front - cupW - (D >= 6 ? 1 : 0), torsoY, 1, 1, L.cupsHi);

  // ---- the near leg and arm ----
  if (lean) {
    const ahead = Math.max(2, Math.round(legW * 1.5));                    // the near foot a little in front, crossed over
    leg(ahead, tap, false);
    // arms folded across the chest: the upper arm hangs, the forearm crosses to the front
    const upper = Math.max(1, Math.round(torsoH * 0.4));
    R(au, torsoY + 1, armW, upper, L.top);
    const fy = torsoY + 1 + Math.max(0, upper - 1);
    R(au, fy, D - (au - tb) + 1, Math.max(1, Math.round(torsoH * 0.22)), L.topShade);
    R(tb + D, fy, 1, Math.max(1, Math.round(torsoH * 0.22)), L.skin);   // the hand
  } else {
    leg(swing(ph), liftOf(ph), false);
  }

  // ---- head ----
  R(hb, hy, headW, headH, L.skin);
  R(hb, hy + headH - 1, headW, 1, L.skinShade);                       // chin shadow
  const hairH = Math.max(1, Math.round(headH * 0.32));
  R(hb, hy, headW, hairH, L.hair);
  const backHair = Math.max(1, Math.round(headW * 0.45));
  R(hb, hy, backHair, Math.max(hairH, Math.round(headH * 0.62)), L.hair);   // hair over the back of the head and ear
  if (L.hairStyle === 'short') {
    if (big) R(hb + headW - 3, hy - 1, 3, 1, L.hair);                    // a little quiff
  } else if (big) {
    R(hb + headW - 2, hy + hairH, 2, 1, L.hair);                         // a side fringe
  }
  if (headW >= 5) {                                                   // one tall dot eye, and no mouth
    const ey = hy + Math.max(hairH + 1, Math.round(headH * 0.55));
    const blink = t % 4 > 3.85;
    const tall = headH >= 8 ? 2 : 1;
    const eyeH = blink ? 1 : tall;
    const eyeY = ey + (blink ? tall - 1 : 0);
    R(hb + headW - 2, eyeY, 1, eyeH, L.eyes);
    if (quarter) R(hb + headW - (headW >= 7 ? 5 : 4), eyeY, 1, eyeH, L.eyes);   // the far eye comes into view
    else if (big) R(hb + headW, ey + 1, 1, 1, L.skin);                           // the tip of a nose
  }
  // the near arm, over the body
  if (!lean) arm(-Math.round(armA * Math.sin(ph)), L.topShade);

  // ---- onto the canvas: a thin dark edge, then every part in order ----
  if (L.outline) {
    for (const [px, py, w, hh] of parts) {
      const bottom = Math.min(py + hh + 1, foot);
      if (bottom > py - 1) rect(px - 1, py - 1, w + 2, bottom - (py - 1), L.outline);
    }
  }
  for (const [px, py, w, hh, c] of parts) rect(px, py, w, hh, c);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { AVATAR_LOOKS, AVATAR_KINDS, AVATAR_REACTIONS, drawAvatar, avatarBackReach, avatarStride, avatarFrontReach };
}
