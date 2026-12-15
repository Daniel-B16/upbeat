/*
 * compare.js — the "how did you do vs. everyone?" animation after a daily ride.
 *
 * Two elevator shafts in one tower: AVG (today's average rider) on the left,
 * YOU on the right (after a challenge ride, a friend's link, the left car is
 * FRIEND instead, at the friend's floor). Both cars start on the ground floor
 * and rise together. The lower score stops first; then the other sets off
 * again, gently, while the camera zooms out to keep both in view, so you
 * watch the gap open up.
 *
 * Around the tower, the scenery changes with altitude to match each zone:
 * a smoggy street, office buildings, skyscraper tops and the sun, clouds,
 * a sea of clouds under the moon, space with Earth's horizon, and, past a
 * shimmering veil at the Spirit Realm's first floor, a bright sky of pastel
 * bands with a golden record for a sun and music staffs flowing across it
 * (spirit.js). Neighbouring zones blend into each other; the veil doesn't.
 *
 * The camera works like this: `center` is the floor in the middle of the
 * screen and `floorH` is how many pixels tall one floor is. Zooming out just
 * means shrinking floorH, so everything is drawn from those two numbers.
 *
 * Reuses PALETTES, GLYPHS, seededRandom (elevator.js), SIGN_GLYPHS (lobby.js)
 * and the Spirit Realm's colours and pictures (spirit.js).
 */
function createCompare(canvas) {
  const ctx = canvas.getContext('2d');
  // The canvas can be any size (game.js fits it to the scene box and calls
  // resize()). Everything is laid out from W and H, so a wider canvas shows
  // more sky and more buildings instead of stretching them.
  let W = canvas.width;
  let H = canvas.height;
  let MID = W / 2;
  const ZOOMED_IN = 32;     // pixels per floor at the start
  const TOP = 24;           // room kept above the higher car for it and its tag
  const BOTTOM = 10;        // room kept below the lower car
  const reduceMotion = typeof matchMedia === 'function'
    && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let runId = 0;            // each play() gets a new id; older loops notice and stop

  // Sky colour behind each zone (blended where zones meet)
  const SKY = [
    [90, 74, 72],    // 0 Condemned Lobby: smoggy dusk at street level
    [156, 200, 232], // 1 Walk-up Offices: daytime city sky
    [106, 174, 224], // 2 Grand Hotel: clear sky among the skyscraper tops
    [191, 227, 247], // 3 Sky Tower: bright, hazy, cloud level
    [32, 58, 128],   // 4 Penthouse Suites: deep blue above the clouds
    [5, 5, 15],      // 5 Orbital Deck: space
    [5, 5, 15],      // 6 Spirit Realm: (its bright bands are painted above the veil: see spiritBands)
  ];
  // The Spirit Realm's bands above the veil, from the bottom up: [floors above its first floor, colour]
  // (spirit.js's SPIRIT_BANDS: pale gold just above the veil, lilac high up)
  const spiritBands = [[0, '#fff0cf'], [8, '#ffe3c9'], [20, '#fbd6e3'], [34, '#e0c5f3'], [50, '#cdb8ff']];
  const STAFF_P = 180;                  // a music staff's wave repeats every 180 pixels
  const STAFF_K = (2 * Math.PI) / STAFF_P;

  // ---------- scenery (positions in floors, "world" pixels or fractions of the width) ----------
  // layout() makes it all from one seed for the current canvas size, and runs
  // again whenever the canvas is resized. Stars and clouds keep their positions
  // as fractions of the width, so they always reach both edges.
  const Z = (zone) => TIERS[zone].from;   // the scenery follows the zones' floors (config.js)
  const CLOUD_FAR_MARGIN = 26;   // how far past each edge a cloud goes before it wraps round
  const CLOUD_NEAR_MARGIN = 44;
  let neighbours = []; // office blocks and skyscrapers beside the tower
  let farClouds = [];  // small, pale and slow, behind the tower
  let nearClouds = []; // bigger and faster, drifting in front of the tower
  let stars = [];
  let islands = [];
  let staffs = [];
  function layout() {
    pictures.clear();
    const rand = seededRandom(2026);
    const wide = Math.max(0.8, W / 200);   // 1 at the original 200 pixels wide
    neighbours = [];
    for (const side of [-1, 1]) {
      let offset = 5;
      // keep going until the zoomed-out view (half size) is filled out to the edge
      while (offset < W + 60) {
        const width = 14 + Math.floor(rand() * 16);
        const height = offset < 45 ? Math.round(28 + rand() * 30) : Math.round(6 + rand() * 30); // in floors
        const colors = ['#3c4a5c', '#465265', '#343f4e', '#525d6d', '#5b5048'];
        neighbours.push({ side, offset, width, height, color: colors[Math.floor(rand() * colors.length)], seed: Math.floor(rand() * 1e6) });
        offset += width + 3 + Math.floor(rand() * 6);
      }
    }
    const cloudFloor = () => Z(3) + 1 + rand() * (Z(4) - Z(3) - 2); // always in the Sky Tower's sky
    farClouds = Array.from({ length: Math.round(26 * wide) }, () => ({
      floor: cloudFloor(), x: rand(), size: 5 + rand() * 8, speed: 0.25 + rand() * 0.5,
    }));
    nearClouds = Array.from({ length: Math.max(6, Math.round(12 * wide)) }, () => ({
      floor: cloudFloor(), x: rand(), size: 15 + rand() * 9, speed: 1.3 + rand() * 0.9,
    }));
    stars = Array.from({ length: Math.round(220 * W / 200) }, () => {
      const z = rand();
      const floor = z < 0.15 ? Z(4) + 6 + rand() * (Z(5) - Z(4) - 6) : z < 0.7 ? Z(5) + rand() * (Z(6) - Z(5)) : Z(6) + rand() * 160;
      return { floor, x: rand(), phase: rand() * 6 };
    });
    staffs = [[Z(6) + 14, 0.7], [Z(6) + 36, -0.5], [Z(6) + 62, 0.4], [Z(6) + 92, -0.6]];   // [floor, how fast its wave flows]
    const count = clamp(Math.round(W / 70), 3, 6); // a few more floating islands on a wide canvas
    islands = Array.from({ length: count }, (_, k) => ({
      floor: Z(6) + 18 + k * (50 / (count - 1)), side: k % 2 ? 1 : -1, out: 0.62 + rand() * 0.3,
    }));
  }

  // ---------- helpers ----------
  function rect(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  }
  function disc(cx, cy, r, color) {
    for (let dy = -r; dy <= r; dy++) {
      const half = Math.floor(Math.sqrt(r * r - dy * dy));
      rect(cx - half, cy + dy, half * 2 + 1, 1, color);
    }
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
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;

  // ---------- clouds ----------
  // A cloud's place across the picture never depends on the zoom: it drifts
  // sideways over the full width plus a margin on each side, wraps off one
  // edge and comes back in at the other. Zooming out only makes it smaller.
  const CLOUD_FAR = ['#f2f9fe', '#e6f1fa', '#d6e7f4'];   // palest: top, right puff, underside
  const CLOUD_NEAR = ['#ffffff', '#f0f8ff', '#dfeef8'];
  function drawClouds(list, cam, time, yOf, visible, margin, alpha, colors) {
    const span = W + margin * 2;
    ctx.globalAlpha = alpha;
    for (const c of list) {
      const y = yOf(c.floor);
      if (!visible(y)) continue;
      const x = ((c.x * span + time * c.speed * 4) % span) - margin;
      const s = Math.max(3, Math.round(c.size * Math.max(0.6, cam.spread) / 2));
      disc(x, y, s, colors[0]);
      disc(x - s, y + 1, Math.max(2, s - 2), colors[0]);
      disc(x + s, y + 1, Math.max(2, s - 1), colors[1]);
      rect(x - s * 2, y + s - 1, s * 4, 2, colors[2]);
    }
    ctx.globalAlpha = 1;
  }

  // ---------- the sky ----------
  // The sky blends between the zones' colours row by row. Rows of the same
  // colour are filled together, and while the camera stands still (after the
  // climb) the finished sky is kept as a picture and copied in each frame.
  const makeCanvas = (w, h) => {
    if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, h);
    if (typeof document !== 'undefined' && document.createElement) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    }
    return null;
  };
  let sky = { key: '', picture: null };
  function paintSky(target, cam, yOf) {
    const blend = clamp(cam.floorH * 1.5, 4, 40);
    const veil = yOf(Z(6));
    const band = (y) => { // above the veil: the Spirit Realm's stepped bands, by height
      const floor = cam.center + (H / 2 - y) / cam.floorH - Z(6);
      let c = spiritBands[0][1];
      for (const [from, color] of spiritBands) if (floor >= from) c = color;
      return c;
    };
    let from = 0;
    let color = null;
    for (let y = 0; y <= H; y++) {
      let c = null;
      if (y < H && y < veil) c = band(y + 0.5);
      else if (y < H) {
        let v = 0;
        for (let t = 1; t < TIERS.length - 1; t++) v += clamp((yOf(TIERS[t].from) - y) / (2 * blend) + 0.5, 0, 1);
        const lo = Math.floor(v);
        c = rgb(mix(SKY[lo], SKY[Math.min(SKY.length - 1, lo + 1)], v - lo));
      }
      if (c !== color) {
        if (color !== null) { target.fillStyle = color; target.fillRect(0, from, W, y - from); }
        color = c;
        from = y;
      }
    }
    // a checkered dither where two bands meet (two rows, every other pixel,
    // offset by one on the second): one ready-made strip per edge
    for (let i = 1; i < spiritBands.length; i++) {
      const y = Math.round(yOf(Z(6) + spiritBands[i][0]));
      if (y < 1 || y >= Math.min(H, veil) - 1) continue;
      const above = spiritBands[i][1];
      const below = spiritBands[i - 1][1];
      const strip = cached(`dither:${i}:${W}`, W, 2, (paint) => checker(paint, 0, W, above, below));
      if (strip) target.drawImage(strip, 0, y - 1);
      else checker((x, yy, w, h, c) => { target.fillStyle = c; target.fillRect(x, yy + y - 1, w, h); }, 0, W, above, below);
    }
  }
  // the dither's two rows (the bands themselves are already there): on every
  // other pixel the colour from below pokes up into the last row above the edge,
  // and the one from above down into the first row below it, so the two rows
  // alternate in opposite order, a checkerboard
  function checker(paint, y, width, above, below) {
    for (let x = 0; x < width; x += 2) {
      paint(x, y, 1, 1, below);
      paint(x, y + 1, 1, 1, above);
    }
  }
  // Small pictures painted once and kept (cleared when the size changes); null
  // where no offscreen canvas can be made, and the caller paints directly instead.
  const pictures = new Map();
  function cached(key, w, h, paint) {
    if (pictures.has(key)) return pictures.get(key);
    const c = makeCanvas(w, h);
    if (c) {
      const g = c.getContext('2d');
      paint((x, y, pw, ph, color) => { g.fillStyle = color; g.fillRect(x, y, pw, ph); });
    }
    pictures.set(key, c);
    return c;
  }
  function drawSky(cam, yOf) {
    const key = `${W}x${H}:${cam.center}:${cam.floorH}`;
    if (key === sky.key && !sky.picture) {   // the same camera twice in a row: keep a picture
      sky.picture = makeCanvas(W, H);
      if (sky.picture) paintSky(sky.picture.getContext('2d'), cam, yOf);
    }
    if (key !== sky.key) sky = { key, picture: null };
    if (sky.picture) ctx.drawImage(sky.picture, 0, 0);
    else paintSky(ctx, cam, yOf);
  }

  // Many 1-pixel-wide columns in a row at the same height are filled as one
  // rectangle (they never overlap, so it looks the same). ys[x] is each
  // column's top; the strip is h tall.
  function columns(ys, h, color) {
    let from = 0;
    for (let x = 1; x <= ys.length; x++) {
      if (x === ys.length || Math.round(ys[x]) !== Math.round(ys[from])) {
        rect(from, ys[from], x - from, h, color);
        from = x;
      }
    }
  }

  // ---------- one frame ----------
  // cam = { center, floorH, spread }; avg/you = floor each car is at; time in seconds
  let leftName = 'AVG';     // the left car's tag: AVG (today's average) or FRIEND (a challenge: see play())
  function draw(cam, avg, you, showGap, time) {
    const yOf = (floor) => H / 2 - (floor - cam.center) * cam.floorH; // top of that floor's slab
    const spread = cam.spread;                       // 1 = zoomed in, smaller = zoomed out
    const towerHalf = 50 * spread;
    const shaftW = 34 * spread;
    const shafts = [MID - 25 * spread, MID + 25 * spread]; // centres: AVG, YOU
    const visible = (y, pad = 20) => y > -pad && y < H + pad;

    // 1. Sky, blending smoothly between zones
    drawSky(cam, yOf);

    // 2. Stars (above the clouds, in space and in the Spirit Realm)
    for (const s of stars) {
      if (s.floor >= Z(6)) continue;   // the stars stop below the Spirit Realm's veil
      const y = yOf(s.floor);
      if (!visible(y, 0)) continue;
      const on = Math.sin(time * 2.5 + s.phase) > -0.3;
      const dim = s.floor < Z(5);
      if (on) rect(Math.floor(s.x * W), y, 1, 1, dim ? '#9fb0e0' : s.floor >= Z(6) ? '#e8d8ff' : '#ffffff');
    }

    // 3. The sun among the skyscraper tops, the moon above the clouds
    // They sit a set share of the way to the edge, wherever the camera is,
    // but never on the tower itself.
    const half = W / 2;
    const outside = (share, clear) => Math.max(share * half, towerHalf + clear);
    const sunX = MID + outside(0.78, 14);
    const sunY = yOf((Z(2) + Z(3)) / 2);
    if (visible(sunY)) {
      disc(sunX, sunY, 8, '#ffe9a0');
      disc(sunX, sunY, 6, '#fff6c8');
    }
    const moonX = MID - outside(0.76, 12);
    const moonY = yOf(Z(4) + 0.55 * (Z(5) - Z(4)));
    if (visible(moonY)) {
      disc(moonX, moonY, 6, '#f4f0d8');
      rect(moonX - 2, moonY - 2, 2, 2, '#d8d2b8');
      rect(moonX + 2, moonY + 1, 2, 1, '#d8d2b8');
    }

    // 4. Earth's curved horizon where space begins
    const earthY = yOf(Z(5));
    if (visible(earthY, 40)) {
      const arc = Array.from({ length: W }, (_, x) => earthY + 3 + (x - MID) * (x - MID) / 800); // the same curve whatever the width
      columns(arc, 2, '#5fb0ff');
      columns(arc.map((y) => y - 1), 1, '#c8ecff');
    }

    // 5. Spirit Realm: the shimmering veil at its first floor, then above it the
    //    record sun, music staffs flowing across the sky, and the floating islands
    const veilY = yOf(Z(6));
    if (visible(veilY, 12)) {
      ctx.globalAlpha = 0.3;
      rect(0, veilY - 7, W, 3, SPIRIT.rose);
      ctx.globalAlpha = 0.45;
      rect(0, veilY - 4, W, 3, SPIRIT.lilac);
      ctx.globalAlpha = 0.4;
      rect(0, veilY + 3, W, 3, SPIRIT.lilac);
      ctx.globalAlpha = 0.92;
      rect(0, veilY - 1, W, 4, SPIRIT.pearl);
      for (let i = 0, x = 2; x < W; x += 6, i++) { // its shimmer: threads of light that brighten and fade
        const a = 0.5 + 0.5 * Math.sin(time * (reduceMotion ? 0 : 3) + i * 1.7);
        if (a < 0.2) continue;
        ctx.globalAlpha = 0.7 * a;
        rect(x, veilY - 5 - (i % 4), 1, 10 + (i % 4) * 2, i % 3 === 0 ? SPIRIT.mint : i % 3 === 1 ? SPIRIT.pearl : SPIRIT.rose);
      }
      ctx.globalAlpha = 1;
    }
    const recordX = MID + outside(0.74, 16);
    const recordY = yOf(Z(6) + 24);
    if (visible(recordY, 14)) {
      // (16 steps a turn, each painted once and kept)
      const step = reduceMotion ? 1 : Math.floor(((time / 10) % 1) * 16);
      const sun = cached(`record:${step}`, 19, 19, (paint) => drawSpiritRecord(paint, 9, 9, 9, step / 16));
      if (sun) ctx.drawImage(sun, Math.round(recordX) - 9, Math.round(recordY) - 9);
      else drawSpiritRecord(rect, Math.round(recordX), Math.round(recordY), 9, step / 16);
      drawSpiritCloud(rect, Math.round(recordX - 14), Math.round(recordY + 8), 14);
      drawSpiritCloud(rect, Math.round(recordX - 2), Math.round(recordY + 9), 12);
    }
    for (const [floor, speed] of staffs) {
      const base = yOf(floor);
      if (!visible(base, 20)) continue;
      // the five lines' wave repeats every STAFF_P pixels: one ready-made stretch
      // of it, slid along and laid end to end
      const shift = (time * speed) / STAFF_K;                    // how far the wave has flowed (pixels)
      const wave = (x) => base + 3 * Math.sin((x + shift) * STAFF_K);
      const tile = cached('staff', STAFF_P, 7 + 4 * SPIRIT_STAFF_GAP, (paint) => {
        for (let x = 0; x < STAFF_P; x++) for (let l = 0; l < 5; l++) paint(x, 3 + Math.round(3 * Math.sin(x * STAFF_K)) + l * SPIRIT_STAFF_GAP, 1, 1, SPIRIT.line);
      });
      ctx.globalAlpha = 0.75;
      if (tile) {
        const top = Math.round(base) - 3;
        for (let x = -(((Math.round(shift) % STAFF_P) + STAFF_P) % STAFF_P); x < W; x += STAFF_P) ctx.drawImage(tile, x, top);
      } else {
        const ys = Array.from({ length: W }, (_, x) => wave(x));
        for (let l = 0; l < 5; l++) columns(ys.map((y) => y + l * SPIRIT_STAFF_GAP), 1, SPIRIT.line);
      }
      ctx.globalAlpha = 1;
      for (let j = 0; j < 3; j++) { // notes riding it
        const nx = Math.round(((j * W) / 3 + time * 8 * Math.sign(speed) + 3 * W) % W);
        const pos = (j * 3 + floor) % 9;                        // on a line or in a space, top to bottom
        const head = Math.round(wave(nx) + (pos * SPIRIT_STAFF_GAP) / 2) - 1;
        const c = j % 2 ? SPIRIT.goldDeep : SPIRIT.lilacDeep;
        rect(nx + 2, head - 4, 1, 5, c);
        rect(nx, head, 3, 2, c);
      }
    }
    for (const { floor, side, out } of islands) {
      const y = yOf(floor) + Math.round(Math.sin(time + floor));
      if (!visible(y)) continue;
      const x = MID + side * outside(out, 16);
      rect(x - 8, y, 16, 3, SPIRIT.mint);          // mint grass
      rect(x - 8, y, 16, 1, '#e4fff8');
      rect(x - 6, y + 3, 12, 2, SPIRIT.lilac);     // lilac rock
      rect(x - 3, y + 5, 6, 2, SPIRIT.line);
      disc(x + 2, y - 4, 2, SPIRIT.rose);          // a rose flower
      rect(x + 2, y - 4, 1, 1, SPIRIT.gold);
    }

    // 6. Clouds drifting past the Sky Tower: the far layer, behind the tower
    //    (the near layer is drawn in front of it, further down)
    drawClouds(farClouds, cam, time, yOf, visible, CLOUD_FAR_MARGIN, 0.7, CLOUD_FAR);
    // ...and the sea of clouds below the penthouses
    const seaY = yOf(Z(4));
    if (visible(seaY, 30)) {
      for (let x = -6; x < W + 6; x += 9) {
        const bump = 4 + ((x * 7) % 4);
        disc(x, seaY - 1 + Math.round(Math.sin(x * 0.3 + time * 0.5)), bump, '#ffffff');
      }
      rect(0, seaY, W, Math.max(2, 3 * cam.floorH), '#eef6fc');
    }

    // 7. Neighbouring office blocks and skyscrapers, standing on the street
    const groundY = yOf(0);
    for (const b of neighbours) {
      const w = b.width * spread;
      const x0 = b.side < 0 ? MID - towerHalf - (b.offset + b.width) * spread : MID + towerHalf + b.offset * spread;
      if (x0 > W || x0 + w < 0) continue;
      const topY = yOf(b.height);
      if (topY > H || groundY < 0) continue;
      rect(x0, topY, w, groundY - topY, b.color);
      rect(x0, topY, w, 1, '#6d7890');
      if (cam.floorH >= 3) { // lit windows, one row per floor
        const first = Math.max(0, Math.floor(cam.center - H / 2 / cam.floorH) - 1);
        const last = Math.min(b.height - 1, Math.ceil(cam.center + H / 2 / cam.floorH) + 1);
        for (let f = first; f <= last; f++) {
          const wy = yOf(f + 1) + cam.floorH * 0.35;
          let col = 0;
          for (let wx = x0 + 2; wx < x0 + w - 2; wx += 4, col++) {
            const lit = Math.sin(b.seed + f * 12.9 + col * 78.2) > 0.1;
            rect(wx, wy, 2, Math.max(1, cam.floorH * 0.3), lit ? '#ffd877' : '#26303c');
          }
        }
      }
    }

    // 8. The street and the ground
    if (groundY < H) {
      rect(0, groundY, W, H - groundY, '#2b2522');
      rect(0, groundY, W, 2, '#6a6560');
      for (let x = 2; x < W; x += 12) rect(x, groundY + 6, 6, 1, '#8a8070');
      for (const side of [-1, 1]) { // street lamps beside the tower
        const lx = MID + side * (towerHalf + 4 * spread);
        rect(lx, groundY - cam.floorH * 1.4, 1, cam.floorH * 1.4, '#3a3a3a');
        rect(lx - 1, groundY - cam.floorH * 1.4 - 1, 3, 2, '#ffd877');
      }
    }

    // 9. The tower: one band per floor in its zone's colours
    const topFloor = Math.floor(cam.center + H / 2 / cam.floorH) + 1;
    const bottomFloor = Math.max(0, Math.floor(cam.center - H / 2 / cam.floorH) - 1);
    for (let n = bottomFloor; n <= topFloor; n++) {
      const P = PALETTES[tierForFloor(n)];
      const y = yOf(n + 1);
      rect(MID - towerHalf, y, towerHalf * 2, cam.floorH + 1, P.wall);
      if (cam.floorH >= 3) rect(MID - towerHalf, yOf(n) - 1, towerHalf * 2, 1, P.floorTop);
      if (cam.floorH >= 12) {
        const label = floorLabel(n);
        const w = textWidth(label) + 4;
        rect(MID - w / 2, y + 3, w, 8, tierForFloor(n) === 6 ? SPIRIT.plate : '#000000');
        text(label, MID - w / 2 + 2, y + 4, P.digit);
      }
    }
    for (let t = 1; t < TIERS.length; t++) { // zone boundaries stay visible when zoomed out
      const y = yOf(TIERS[t].from);
      if (visible(y, 2)) rect(MID - towerHalf, y, towerHalf * 2, 1, PALETTES[t].trim);
    }
    const towerBottom = Math.min(H, groundY);
    const lightTo = clamp(Math.round(veilY), 0, towerBottom);   // above the veil the tower is made of light
    if (lightTo > 0) {
      rect(MID - towerHalf - 1, 0, 1, lightTo, SPIRIT.line);
      rect(MID + towerHalf, 0, 1, lightTo, SPIRIT.line);
    }
    if (towerBottom > lightTo) {
      rect(MID - towerHalf - 1, lightTo, 1, towerBottom - lightTo, '#1a1a1a');
      rect(MID + towerHalf, lightTo, 1, towerBottom - lightTo, '#1a1a1a');
    }

    // 10. Shafts (columns of soft light with golden strings above the veil)
    for (const sx of shafts) {
      if (towerBottom > lightTo) {
        rect(sx - shaftW / 2, lightTo, shaftW, towerBottom - lightTo, '#08080f');
        rect(sx - shaftW / 2 + 1, lightTo, 1, towerBottom - lightTo, '#2a2a3a');
        rect(sx + shaftW / 2 - 2, lightTo, 1, towerBottom - lightTo, '#2a2a3a');
      }
      if (lightTo > 0) {
        rect(sx - shaftW / 2, 0, shaftW, lightTo, '#fff4ec');
        rect(sx - shaftW / 2 + 1, 0, 1, lightTo, SPIRIT.goldDeep);
        rect(sx + shaftW / 2 - 2, 0, 1, lightTo, SPIRIT.goldDeep);
      }
    }

    // 10b. The near clouds, in front of the tower and its shafts but behind the
    //      gap line, the cars and their tags, so those are never hidden
    drawClouds(nearClouds, cam, time, yOf, visible, CLOUD_NEAR_MARGIN, 0.92, CLOUD_NEAR);

    // 11. How far apart the two cars are: a dotted line between the shafts
    if (showGap && Math.abs(you - avg) >= 0.5) {
      const y1 = yOf(avg);
      const y2 = yOf(you);
      const color = you > avg ? '#7fff9f' : '#ff8a8a';
      for (let y = Math.min(y1, y2); y < Math.max(y1, y2); y += 3) rect(MID, y, 1, 1, color);
      rect(MID - 3, y1, 7, 1, '#cccccc');
      rect(MID - 3, y2, 7, 1, color);
    }

    // 12. The two cars, then their name tags
    const cars = [
      { x: shafts[0], floor: avg, label: `${leftName} ${floorLabel(Math.round(avg))}`, body: '#8a8f9a', dark: '#4a4e58', hi: '#c4c8d0', tag: '#c4c8d0' },
      { x: shafts[1], floor: you, label: `YOU ${floorLabel(Math.round(you))}`, tier: tierForFloor(Math.round(you)) },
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
      rect(car.x - w / 2, ty, w, 8, car.tier === 6 ? SPIRIT.plate : '#000000');
      text(car.label, car.x - w / 2 + 2, ty + 1, car.color);
    }
  }

  /*
   * Play the animation from the ground floor.
   *   onPass(floor)        – the leading car passed a floor (for blips)
   *   onArrive(who, floor) – 'avg' or 'you' reached its floor
   *   onDone()             – both have arrived and the camera has settled
   *   label                – the left car's tag: 'AVG' (the default) or 'FRIEND' (a challenge ride)
   */
  function play(avg, you, { onDone, onPass, onArrive, label = 'AVG' } = {}) {
    const myRun = ++runId;
    leftName = label;
    const lower = Math.max(0, Math.min(avg, you));
    const higher = Math.max(avg, you, 0);
    const gap = higher - lower;
    // The ride has two parts. First both cars climb together to the lower
    // score and stop there. Then the leader sets off again, slowly at first,
    // so you can watch the gap open instead of seeing a car jump away.
    // Bigger gaps get more time, but not in proportion (that would drag).
    const hold = reduceMotion ? 0.2 : 0.9;                                          // on the ground
    const together = lower <= 0 ? 0 : reduceMotion ? 0.4 : clamp(1.4 + lower * 0.012, 1.6, 3.2); // climb side by side
    const pause = gap > 0 ? (reduceMotion ? 0.1 : 0.35) : 0;                         // the lower car lands
    const apart = gap > 0 ? (reduceMotion ? 0.4 : clamp(1.3 + 0.9 * Math.log2(1 + gap / 3), 1.5, 5.5)) : 0;
    const total = together + pause + apart;
    const start = performance.now();
    let lastPassed = 0;
    let avgArrived = avg <= 0;
    let youArrived = you <= 0;
    let finished = false;
    let lastDrawn = -Infinity;
    const STILL_FPS = 30;

    // Every display frame while the cars climb (smooth, and a blip for each floor
    // passed); about 30 a second before they set off and once they've arrived.
    function frame(now) {
      if (myRun !== runId) { loop.stop(); return 0; }
      const t = (now - start) / 1000 - hold;
      const climbing = t > 0 && t < total;
      if (!climbing && now - lastDrawn < 1000 / STILL_FPS - 2) return 1000 / STILL_FPS - (now - lastDrawn);
      lastDrawn = now;
      const p1 = clamp(t / together, 0, 1);                   // part one: side by side
      const p2 = apart ? clamp((t - together - pause) / apart, 0, 1) : 1; // part two: pulling away
      const shared = lower * ease(p1);
      const leader = shared + gap * ease(p2);
      const a = avg >= you ? leader : shared;
      const y = you > avg ? leader : shared;
      const lo = Math.min(a, y);
      const hi = Math.max(a, y);
      const p = clamp(t / total, 0, 1);
      // Zoom out just enough to keep both cars (and their tags) on screen
      const floorH = Math.min(ZOOMED_IN - 12 * ease(p), (H - TOP - BOTTOM) / Math.max(1, hi - lo));
      const cam = {
        center: (lo + hi) / 2 + ((TOP - BOTTOM) / 2) / floorH,
        floorH,
        spread: clamp(floorH / ZOOMED_IN + 0.3, 0.5, 1),
      };
      draw(cam, a, y, p > 0, now / 1000);

      const leading = Math.floor(hi);
      if (leading !== lastPassed) {
        lastPassed = leading;
        if (onPass) onPass(leading);
      }
      if (!avgArrived && a >= avg) { avgArrived = true; if (onArrive) onArrive('avg', avg); }
      if (!youArrived && y >= you) { youArrived = true; if (onArrive) onArrive('you', you); }
      if (p >= 1 && !finished) {
        finished = true;
        if (onDone) onDone();
      }
      return climbing ? 0 : 1000 / STILL_FPS;
    }
    if (current) current.stop();
    const loop = createFrameLoop(frame);
    current = loop;
    loop.start();
  }
  let current = null; // the running animation's loop

  // Change the canvas size (in game pixels) and lay the scenery out again.
  // Safe in the middle of an animation: the next frame draws at the new size.
  function resize(width, height) {
    if (width === canvas.width && height === canvas.height) return;
    canvas.width = width;   // (this clears the canvas; the running loop repaints next frame)
    canvas.height = height;
    W = width;
    H = height;
    MID = W / 2;
    layout();
  }

  layout();
  return {
    play,
    resize,
    drawFrame: draw, // one still frame from a camera { center, floorH, spread } (used by the tests)
    stop() { runId++; if (current) { current.stop(); current = null; } },
  };
}
