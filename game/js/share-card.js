/*
 * share-card.js — what a finished ride is shared with: a line of text and a picture.
 *
 *   ShareCard.text(result)   – the share text, two lines, no link and no average:
 *                                UPBEAT Daily #19 🛗 Floor 72 · Penthouse Suites
 *                                ⬆8 ⬆15 ⬆5 ⬆20 ⬆24
 *                              ("UPBEAT Unlimited 🛗 Floor …" for an Unlimited ride)
 *   ShareCard.draw(result, { rider }) – the picture: a fresh 600 × 600 canvas
 *   ShareCard.fileName(result) – "upbeat-daily-19.png" / "upbeat-unlimited-floor-87.png"
 *
 * The picture is drawn in game pixels and scaled up by whole numbers with no
 * smoothing, so every pixel is crisp: the tower 4 times (150 game pixels
 * across, so the car and your rider read well), the sign and the plaque over
 * it 3 times (a 200 × 200 grid):
 *   - the UPBEAT sign at the top: the lobby sign's plaque (brass border, marquee
 *     bulbs), the word in the game's pixel font (Press Start 2P, read off the
 *     font a pixel at a time; the game's own sign letters if it isn't loaded)
 *     with the arrow for its A;
 *   - behind it, a slice of the tower drawn by elevator.js (still()): your car
 *     standing at the floor you reached, doors open, your rider inside, the
 *     zone's walls, rooms and floor numbers (the Spirit Realm's sky up there);
 *   - a plaque along the bottom: the zone's name, "DAILY #19 · FLOOR 72" (or
 *     "UNLIMITED · FLOOR 87"), and each song's floors in a row (⬆8 ⬆15 …, the
 *     arrow the logo's own), in the lobby sign's letters (lobby.js) and the
 *     floor-number digits (elevator.js).
 * No song titles (a Daily's songs stay a surprise), no link and no average.
 * Nothing from another site is drawn (no album covers), so the canvas can
 * always be read back as a PNG.
 */
const ShareCard = (() => {
  const GRID = 200;       // the sign and plaque's game pixels across (and down)…
  const SCALE = 3;        // …at 3 screen pixels each: 600 × 600
  const SIZE = GRID * SCALE;
  const TOWER_SCALE = 4;  // the tower at 4 screen pixels to a game pixel:
  const TOWER_W = SIZE / TOWER_SCALE;   // 150 across
  const TOWER_H = 109;    // and 109 down: its car stands on row 83 (elevator.js puts the floor at 76%), 332 screen pixels down
  const BAND = 136;       // where the bottom plaque starts (408 screen pixels down)

  // ---------- the text ----------
  function text(result) {
    const tier = tierForFloor(result.floor);
    const label = result.mode === 'daily' ? `Daily #${result.day}` : 'Unlimited';
    const climbs = result.rounds.map((entry) => `⬆${entry.floors}`).join(' ');
    return `UPBEAT ${label} 🛗 Floor ${floorLabel(result.floor)} · ${TIERS[tier].name}${climbs ? `\n${climbs}` : ''}`;
  }

  function fileName(result) {
    return result.mode === 'daily' ? `upbeat-daily-${result.day}.png` : `upbeat-unlimited-floor-${Math.max(0, result.floor)}.png`;
  }

  // ---------- small pixel letters ----------
  // The lobby sign's letters (lobby.js), the floor-number digits (elevator.js),
  // and three more for the bottom plaque (^ is the up arrow).
  const EXTRA = {
    '#': ['01010', '11111', '01010', '11111', '01010'],
    '·': ['0', '0', '1', '0', '0'],
    '^': ['00100', '00100', '01110', '01110', '11111'],   // ⬆: the logo's arrow, 5 rows tall
  };
  function glyph(ch) {
    if (EXTRA[ch]) return EXTRA[ch];
    if (ch >= '0' && ch <= '9') return GLYPHS[ch];
    return SIGN_GLYPHS[ch] || SIGN_GLYPHS[' '];
  }
  function lineWidth(str) {
    return [...str].reduce((w, ch) => w + glyph(ch)[0].length + 1, 0) - 1;
  }
  function drawLine(g, str, x, y, size, color, shadow) {
    let cx = x;
    for (const ch of str) {
      const rows = glyph(ch);
      for (const [dx, dy, c] of shadow ? [[1, 1, shadow], [0, 0, color]] : [[0, 0, color]]) {
        g.fillStyle = c;
        rows.forEach((row, r) => [...row].forEach((bit, k) => {
          if (bit === '1') g.fillRect(cx + k * size + dx, y + r * size + dy, size, size);
        }));
      }
      cx += (rows[0].length + 1) * size;
    }
  }
  const centred = (str, size) => Math.round((GRID - lineWidth(str) * size) / 2);

  // ---------- the word UPBEAT, a font pixel at a time ----------
  // Press Start 2P at 8px puts one font pixel on one canvas pixel; each letter
  // is read back off a scratch canvas. Its capitals are 7 × 7. If the font
  // isn't loaded (or reads back oddly), the lobby sign's 3 × 5 letters stand in.
  const ARROW = ['0001000', '0001000', '0011100', '0011100', '0111110', '0111110', '1111111'];   // the logo's "A" (index.html)
  let logoLetters = null;
  function fontLetters() {
    if (logoLetters) return logoLetters;
    const out = {};
    try {
      if (typeof document === 'undefined' || !document.fonts || !document.fonts.check("8px 'Press Start 2P'")) return null;
      const c = document.createElement('canvas');
      c.width = 16;
      c.height = 16;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.font = "8px 'Press Start 2P'";
      g.textBaseline = 'top';
      for (const ch of 'UPBET') {
        g.clearRect(0, 0, 16, 16);
        g.fillStyle = '#000';
        g.fillText(ch, 4, 4);
        const data = g.getImageData(0, 0, 16, 16).data;
        const on = (x, y) => data[(y * 16 + x) * 4 + 3] >= 128;
        let x0 = 16, y0 = 16, x1 = -1, y1 = -1;
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (on(x, y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        if (x1 - x0 !== 6 || y1 - y0 !== 6) return null;   // not the 7 × 7 capital it should be
        const rows = [];
        for (let y = y0; y <= y1; y++) { let row = ''; for (let x = x0; x <= x1; x++) row += on(x, y) ? '1' : '0'; rows.push(row); }
        out[ch] = rows;
      }
    } catch (e) {
      return null;
    }
    logoLetters = out;
    return out;
  }

  // The UPBEAT sign, its top edge at row y. Returns where the plaque is: { x, y, w, h }.
  function drawSign(g, y) {
    const font = fontLetters();
    const size = font ? 3 : 4;   // game pixels per letter pixel: 7 × 3 = 21 tall in the pixel font; 5 × 4 = 20 in the sign letters
    const letters = ['U', 'P', 'B', 'E', 'A', 'T'].map((ch) => (ch === 'A' ? ARROW : font ? font[ch] : SIGN_GLYPHS[ch]));
    const scaleOf = (rows) => (rows === ARROW ? 3 : size);   // (the arrow is always 7 × 3 = 21 tall)
    // Between letters: the font's own blank column and a little letter-spacing,
    // as on the lobby sign; after the arrow only the spacing (game.js
    // alignLogoArrow sets it one font pixel tighter than a real "A").
    const gapAfter = (rows) => (rows === ARROW ? 2 : 4);
    const widths = letters.map((rows) => rows[0].length * scaleOf(rows));
    const word = widths.reduce((a, b) => a + b, 0) + letters.slice(0, -1).reduce((sum, rows) => sum + gapAfter(rows), 0);
    const wordH = 21;
    const padX = 10;
    const w = word + padX * 2 + 6;
    const h = wordH + 24;
    const x = Math.round((GRID - w) / 2);
    // the plaque: a dark edge, a brass border, a deep line inside it, then the dark face
    g.fillStyle = 'rgba(0, 0, 0, 0.45)';
    g.fillRect(x + 2, y + 2, w, h);              // its shadow on the wall
    g.fillStyle = '#050302';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#b8871f';
    g.fillRect(x + 1, y + 1, w - 2, h - 2);
    g.fillStyle = '#3a2808';
    g.fillRect(x + 2, y + 2, w - 4, h - 4);
    g.fillStyle = '#0b0805';
    g.fillRect(x + 3, y + 3, w - 6, h - 6);
    // marquee bulbs along the top and bottom
    for (let bx = x + 7; bx + 2 <= x + w - 6; bx += 4) {
      g.fillStyle = (bx - x) % 8 === 3 ? '#ffe08a' : '#7a5410';
      g.fillRect(bx, y + 6, 2, 2);
      g.fillRect(bx, y + h - 8, 2, 2);
    }
    // the word, gold with its deep-gold shadow and a glow round it (the glow is
    // the gold mixed into the sign's face, so overlaps don't add up)
    let cx = x + 3 + padX;
    const top = y + 12;
    letters.forEach((rows, i) => {
      const s = scaleOf(rows);
      const ly = top + wordH - rows.length * s;   // (letters stand on one line)
      for (const [grow, dx, dy, color] of [[1, 0, 0, '#4f360c'], [0, 1, 1, '#7a4a06'], [0, 0, 0, '#ffc23a']]) {
        g.fillStyle = color;
        rows.forEach((row, r) => [...row].forEach((bit, k) => {
          if (bit === '1') g.fillRect(cx + k * s + dx - grow, ly + r * s + dy - grow, s + 2 * grow, s + 2 * grow);
        }));
      }
      g.fillStyle = '#ffe08a';   // a lit top edge on each letter
      rows.forEach((row, r) => [...row].forEach((bit, k) => {
        if (bit === '1' && (r === 0 || rows[r - 1][k] !== '1')) g.fillRect(cx + k * s, ly + r * s, s, 1);
      }));
      cx += widths[i] + gapAfter(rows);
    });
    return { x, y, w, h };
  }

  // ---------- the tower slice ----------
  let tower = null;   // one still elevator (elevator.js), drawn again for each picture
  function drawTower(floor, rider) {
    if (!tower) {
      const canvas = document.createElement('canvas');
      canvas.width = TOWER_W;
      canvas.height = TOWER_H;
      tower = { canvas, building: createElevator(canvas) };
    }
    tower.building.redrawScenery();   // (the season may have changed since the last one)
    tower.building.setRider(rider || 'male');
    tower.building.still(floor);
    return tower.canvas;
  }

  // ---------- the picture ----------
  function draw(result, { rider } = {}) {
    const floor = Math.max(0, result.floor || 0);
    const tier = tierForFloor(floor);
    const P = PALETTES[tier];
    const spirit = tier === 6;
    // the sign and the plaque, over the tower (see-through elsewhere)
    const small = document.createElement('canvas');
    small.width = GRID;
    small.height = GRID;
    const g = small.getContext('2d');

    drawSign(g, 7);

    // the bottom plaque: the zone's trim along its top edge
    const ink = spirit ? '#2b1f5e' : '#0b0805';
    g.fillStyle = '#050302';
    g.fillRect(0, BAND, GRID, GRID - BAND);
    g.fillStyle = P.trim;
    g.fillRect(0, BAND + 1, GRID, 2);
    g.fillStyle = shadeOf(P.trim);
    g.fillRect(0, BAND + 3, GRID, 1);
    g.fillStyle = ink;
    g.fillRect(0, BAND + 4, GRID, GRID - BAND - 4);

    const zone = TIERS[tier].name.toUpperCase();
    const zoneSize = lineWidth(zone) * 2 <= GRID - 12 ? 2 : 1;
    const accent = spirit ? '#ffd66b' : P.digit;
    drawLine(g, zone, centred(zone, zoneSize), BAND + 11, zoneSize, accent, '#000000');

    const mode = `${result.mode === 'daily' ? `DAILY #${result.day}` : 'UNLIMITED'} · FLOOR ${floorLabel(floor)}`;
    drawLine(g, mode, centred(mode, 1), BAND + 27, 1, '#f6ecd2');

    // each song's floors: ⬆8 ⬆15 ⬆5 …, the arrows in the zone's colour
    const climbs = (result.rounds || []).map((entry) => String(Math.max(0, entry.floors | 0)));
    if (climbs.length) {
      const size = 2;
      const parts = climbs.map((n) => `^${n}`);
      const width = parts.reduce((w, part) => w + lineWidth(part) * size, 0) + (parts.length - 1) * 5 * size;
      let x = Math.round((GRID - width) / 2);
      const y = BAND + 40;
      for (const part of parts) {
        drawLine(g, '^', x, y, size, accent, '#000000');
        const arrowW = (lineWidth('^') + 1) * size;
        drawLine(g, part.slice(1), x + arrowW, y, size, '#f6ecd2', '#000000');
        x += lineWidth(part) * size + 5 * size;
      }
    }

    // the tower scaled up 4 times, the rest 3 times, crisp
    const out = document.createElement('canvas');
    out.width = SIZE;
    out.height = SIZE;
    const o = out.getContext('2d');
    o.imageSmoothingEnabled = false;
    o.fillStyle = '#000000';
    o.fillRect(0, 0, SIZE, SIZE);
    o.drawImage(drawTower(floor, rider), 0, 0, TOWER_W * TOWER_SCALE, TOWER_H * TOWER_SCALE);
    o.drawImage(small, 0, 0, SIZE, SIZE);
    return out;
  }
  function shadeOf(hex) {
    const n = parseInt(hex.slice(1), 16);
    const f = (v) => Math.round(v * 0.55);
    return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
  }

  // The picture as a PNG (a Blob), or null if the browser can't make one
  function toBlob(canvas) {
    return new Promise((resolve) => {
      try { canvas.toBlob((blob) => resolve(blob || null), 'image/png'); } catch (e) { resolve(null); }
    });
  }

  return { GRID, SCALE, SIZE, text, fileName, draw, toBlob, lineWidth };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = { ShareCard };
