/*
 * compare.js — the "how did you do vs. everyone?" animation after a daily ride.
 *
 * Two elevator shafts side by side: AVG (today's average rider) on the left,
 * YOU on the right. Both cars start level at the average floor, zoomed in.
 * Then your car rides up or down to your floor while the camera zooms out,
 * ending on a wide shot of both shafts.
 *
 * The camera works like this: `center` is the floor in the middle of the
 * screen and `floorH` is how many pixels tall one floor is. Zooming out just
 * means shrinking floorH, so everything is drawn from those two numbers.
 *
 * Reuses PALETTES and GLYPHS (elevator.js) and SIGN_GLYPHS (lobby.js).
 */
function createCompare(canvas) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;   // 200
  const H = canvas.height;  // 150
  const MID = W / 2;
  const ZOOMED_IN = 32;     // pixels per floor at the start
  const reduceMotion = typeof matchMedia === 'function'
    && matchMedia('(prefers-reduced-motion: reduce)').matches;

  let runId = 0;        // each play() gets a new id; older loops notice and stop
  let lastPassed = null;
  const stars = Array.from({ length: 40 }, (_, i) => {
    const r = seededRandom(i * 7 + 3);
    return [r() * W, r() * H];
  });

  // ---------- helpers ----------
  function rect(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  }
  function glyphFor(ch) { return GLYPHS[ch] || SIGN_GLYPHS[ch] || SIGN_GLYPHS[' ']; }
  function textWidth(str) {
    return [...str].reduce((w, ch) => w + glyphFor(ch)[0].length + 1, 0) - 1;
  }
  function text(str, x, y, color) {
    ctx.fillStyle = color;
    let cx = Math.round(x);
    for (const ch of str) {
      const g = glyphFor(ch);
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < g[r].length; c++) if (g[r][c] === '1') ctx.fillRect(cx + c, Math.round(y) + r, 1, 1);
      }
      cx += g[0].length + 1;
    }
  }
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const lerp = (a, b, t) => a + (b - a) * t;

  // ---------- one frame ----------
  // cam = { center, floorH, spread }  avg/you = floor of each car
  function draw(cam, avg, you, showGap) {
    const yOf = (floor) => H / 2 - (floor - cam.center) * cam.floorH; // top of that floor's slab
    const spread = cam.spread;                       // 1 = zoomed in, smaller = zoomed out
    const buildingHalf = 84 * spread;
    const shaftW = 34 * spread;
    const shafts = [MID - 26 * spread, MID + 26 * spread]; // centres: AVG, YOU

    // Night sky beside the building
    rect(0, 0, W, H, '#0a0a18');
    for (const [sx, sy] of stars) rect(sx, sy, 1, 1, '#4a4a7a');

    // Floors: one coloured band each, in the colours of its zone
    const top = Math.floor(cam.center + H / 2 / cam.floorH) + 1;
    const bottom = Math.max(0, Math.floor(cam.center - H / 2 / cam.floorH) - 1);
    for (let n = bottom; n <= top; n++) {
      const P = PALETTES[tierForFloor(n)];
      const y = yOf(n + 1);
      rect(MID - buildingHalf, y, buildingHalf * 2, cam.floorH + 1, P.wall);
      if (cam.floorH >= 3) rect(MID - buildingHalf, yOf(n) - 1, buildingHalf * 2, 1, P.floorTop);
      if (cam.floorH >= 12) { // floor number plate between the shafts
        const label = floorLabel(n);
        const w = textWidth(label) + 4;
        rect(MID - w / 2, y + 3, w, 8, '#000000');
        text(label, MID - w / 2 + 2, y + 4, P.digit);
      }
    }
    // Zone boundary lines stay visible even when zoomed far out
    for (let t = 1; t < TIERS.length; t++) {
      const y = yOf(TIERS[t].from);
      if (y > -2 && y < H + 2) rect(MID - buildingHalf, y, buildingHalf * 2, 1, PALETTES[t].trim);
    }
    // The ground
    const groundY = yOf(0);
    if (groundY < H) {
      rect(0, groundY, W, H - groundY, '#3b2a1c');
      rect(0, groundY, W, 1, '#5a4a3a');
    }

    // Shafts
    for (const sx of shafts) {
      rect(sx - shaftW / 2, 0, shaftW, Math.min(H, groundY), '#08080f');
      rect(sx - shaftW / 2 + 1, 0, 1, Math.min(H, groundY), '#2a2a3a');
      rect(sx + shaftW / 2 - 2, 0, 1, Math.min(H, groundY), '#2a2a3a');
    }

    // How far apart the two cars are: a dotted line between the shafts
    if (showGap && Math.abs(you - avg) >= 0.5) {
      const y1 = yOf(avg);
      const y2 = yOf(you);
      const color = you > avg ? '#7fff9f' : '#ff8a8a';
      for (let y = Math.min(y1, y2); y < Math.max(y1, y2); y += 3) rect(MID, y, 1, 1, color);
      rect(MID - 3, y1, 7, 1, '#cccccc');
      rect(MID - 3, y2, 7, 1, color);
    }

    // The two cars, then their name tags
    const cars = [
      { x: shafts[0], floor: avg, label: `AVG ${Math.round(avg)}`, body: '#8a8f9a', dark: '#4a4e58', hi: '#c4c8d0', tag: '#c4c8d0' },
      { x: shafts[1], floor: you, label: `YOU ${Math.round(you)}`, tier: tierForFloor(Math.round(you)) },
    ];
    for (const car of cars) {
      const P = car.tier !== undefined ? PALETTES[car.tier] : null;
      const body = P ? P.car : car.body;
      const dark = P ? P.carDark : car.dark;
      const hi = P ? P.carHi : car.hi;
      const ch = Math.max(7, cam.floorH * 0.78);
      const cw = Math.max(9, shaftW * 0.72);
      const x = car.x - cw / 2;
      const y = yOf(car.floor) - ch;
      rect(car.x, 0, 1, Math.max(0, y), P ? P.cable : '#5a5e68'); // cable
      rect(x, y, cw, ch, dark);
      rect(x + 1, y + 1, cw - 2, ch - 2, body);
      rect(x + 2, y + Math.max(2, ch * 0.3), cw - 4, ch - Math.max(3, ch * 0.3) - 1, hi);
      rect(car.x, y + Math.max(2, ch * 0.3), 1, ch - Math.max(3, ch * 0.3) - 1, dark);
      car.top = y;
      car.color = P ? P.digit : car.tag;
    }
    for (const car of cars) {
      const w = textWidth(car.label) + 4;
      const ty = Math.max(1, Math.min(H - 9, car.top - 10));
      rect(car.x - w / 2, ty, w, 8, '#000000');
      text(car.label, car.x - w / 2 + 2, ty + 1, car.color);
    }
  }

  /*
   * Play the animation. onUpdate(phase, shownFloor) lets the page update its
   * text; onDone() is called once the camera has settled.
   */
  function play(avg, you, { onDone, onPass } = {}) {
    const myRun = ++runId;
    lastPassed = Math.round(avg);
    const diff = you - avg;
    const hold = reduceMotion ? 0.2 : 1.2;                       // seconds zoomed in at the start
    const move = reduceMotion ? 0.3 : Math.min(4.5, Math.max(1.6, 1.2 + Math.abs(diff) * 0.03));
    // Final shot: fit the gap between the cars, leaving room above the higher
    // car for the car itself and its name tag (TOP px) and a little below (BOTTOM px).
    const TOP = 24;
    const BOTTOM = 8;
    const endFloorH = Math.min(18, (H - TOP - BOTTOM) / Math.max(1, Math.abs(diff)));
    const start = performance.now();
    let finished = false;

    function frame(now) {
      if (myRun !== runId) return;
      const t = (now - start) / 1000;
      const p = Math.min(1, Math.max(0, (t - hold) / move));
      const e = ease(p);
      const youNow = avg + diff * e;
      const floorH = lerp(ZOOMED_IN, endFloorH, ease(Math.min(1, p * 1.15)));
      // Keep the midpoint of the two cars a little below the screen's centre,
      // since cars and tags stick up above their floor line.
      const nudge = ((TOP - BOTTOM) / 2) / floorH;
      const cam = {
        center: (avg + youNow) / 2 + nudge,
        floorH,
        spread: Math.max(0.55, Math.min(1, floorH / ZOOMED_IN + 0.25)),
      };
      draw(cam, avg, youNow, p > 0);

      const passed = Math.round(youNow);
      if (passed !== lastPassed) {
        lastPassed = passed;
        if (onPass) onPass(passed);
      }
      if (p >= 1 && !finished) {
        finished = true;
        if (onDone) onDone();
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  return {
    play,
    stop() { runId++; },
  };
}
