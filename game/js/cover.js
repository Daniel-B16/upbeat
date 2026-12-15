/*
 * cover.js — the recap's cover colour and its spinning record (see showSummary
 * in game.js).
 *
 * Cover.mainColour(rgba) picks a cover's main colour from a small copy of it
 * (game.js draws the artwork into a 24×24 canvas, when Apple's server allows
 * reading it back): the colour covering the most of it, with colourful ones
 * counted a little more, so a big splash of colour beats a slightly bigger
 * patch of grey. Cover.tint(colour, panel) turns that colour into the recap
 * panel's border and accents, every one readable: the button's text black or
 * white (whichever reads better, the button nudged lighter or darker until it
 * reads well), and the accent text lightened or darkened until it reads on the
 * panel (contrast 4.5:1 or more, as WCAG asks of small text).
 *
 * Cover.drawRecord(canvas, size, label) draws a pixel-art vinyl record,
 * `size` pixels across, RECORD_FRAMES times one under the other: the grooves
 * and the shine stay put while its label (in the cover's colour) turns, frame
 * by frame. CSS steps through the frames (a slow spin) and scales it up with
 * crisp pixels.
 */

const RECORD_FRAMES = 16;

const Cover = (() => {
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const hex = ([r, g, b]) => `#${[r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('')}`;
  function parse(text) {   // '#rgb', '#rrggbb' or 'rgb(r, g, b)' → [r, g, b] (null if neither)
    const s = String(text || '').trim();
    let m = /^#([0-9a-f]{3})$/i.exec(s);
    if (m) return [...m[1]].map((c) => parseInt(c + c, 16));
    m = /^#([0-9a-f]{6})$/i.exec(s);
    if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
    m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(s);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
  }
  // WCAG relative luminance and contrast ratio
  function luminance([r, g, b]) {
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }
  function contrast(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  }
  const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));   // (whole numbers: as it will be shown)
  const chroma = ([r, g, b]) => (Math.max(r, g, b) - Math.min(r, g, b)) / 255;

  // The main colour of a cover from its pixels (RGBA, 0–255, like ImageData.data).
  // Colours are sorted into 512 boxes (8 levels a channel); the box covering the
  // most wins, each pixel counting 1 + 1.5 × its colourfulness; the answer is
  // the average of the pixels in it. Null for an empty or see-through picture.
  function mainColour(data) {
    const boxes = new Map();
    for (let i = 0; i + 3 < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      const rgb = [data[i], data[i + 1], data[i + 2]];
      const key = ((rgb[0] >> 5) << 6) | ((rgb[1] >> 5) << 3) | (rgb[2] >> 5);
      const box = boxes.get(key) || { n: 0, score: 0, r: 0, g: 0, b: 0 };
      box.n++;
      box.score += 1 + 1.5 * chroma(rgb);
      box.r += rgb[0]; box.g += rgb[1]; box.b += rgb[2];
      boxes.set(key, box);
    }
    let best = null;
    for (const box of boxes.values()) if (!best || box.score > best.score) best = box;
    return best ? [best.r / best.n, best.g / best.n, best.b / best.n].map(Math.round) : null;
  }

  // Mix `colour` toward black or white, a little at a time, until it reaches
  // `ratio` against `against` (or as far as it goes).
  function readable(colour, against, ratio, toward) {
    let c = colour;
    for (let k = 0; k <= 1.0001 && contrast(c, against) < ratio; k += 0.05) c = mix(colour, toward, k);
    return c;
  }

  // The recap panel's colours from the cover's: { cover, accent, onAccent, accentText }
  // (CSS colours). `panel`: the panel's background (any CSS colour).
  function tint(colour, panel) {
    const bg = parse(panel) || [40, 34, 28];
    const dark = [17, 17, 17];
    const light = [255, 255, 255];
    // the button: its own colour, with black or white text, nudged until they read well
    let accent = colour;
    let on = contrast(accent, light) >= contrast(accent, dark) ? light : dark;
    if (contrast(accent, on) < 4.5) accent = readable(colour, on, 4.5, on === light ? [0, 0, 0] : [255, 255, 255]);
    // words in the cover's colour on the panel: lighter on a dark panel, darker on a light one
    const panelDark = luminance(bg) < 0.25;
    const text = readable(colour, bg, 4.5, panelDark ? [255, 255, 255] : [0, 0, 0]);
    return { cover: hex(colour), accent: hex(accent), onAccent: hex(on), accentText: hex(text) };
  }

  // A pixel-art record, `size` pixels across, in RECORD_FRAMES frames one under
  // the other (see the top of this file). label: its label's colour (CSS).
  function drawRecord(canvas, size, label) {
    canvas.width = size;
    canvas.height = size * RECORD_FRAMES;
    const g = canvas.getContext('2d');
    const img = g.createImageData(size, size * RECORD_FRAMES);
    const lab = parse(label) || [200, 160, 60];
    const print = luminance(lab) > 0.3 ? mix(lab, [0, 0, 0], 0.45) : mix(lab, [255, 255, 255], 0.5);   // the label's printing
    const edge = mix(lab, [0, 0, 0], 0.3);
    const c = (size - 1) / 2;
    const R = size / 2;          // the record
    const RL = size * 0.21;      // its label
    for (let f = 0; f < RECORD_FRAMES; f++) {
      const turn = (f / RECORD_FRAMES) * Math.PI * 2;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const dx = x - c;
          const dy = y - c;
          const d = Math.hypot(dx, dy);
          let col = null;
          if (d > R - 0.1) col = null;
          else if (d > R - 1.1) col = [8, 8, 10];                      // its edge
          else if (d < 1.2) col = null;                                 // the hole
          else if (d < RL) {                                            // the label, turning
            const a = Math.atan2(dy, dx) - turn;
            const lx = d * Math.cos(a);
            const ly = d * Math.sin(a);
            col = d > RL - 1 ? edge : lab;
            if ((Math.abs(ly + 2.4) < 0.75 && lx > -RL + 2.5 && lx < RL - 2.5) || (Math.abs(ly - 2.6) < 0.75 && lx > 0 && lx < RL - 3)) col = print;   // a line and a half of print
          } else {                                                      // the grooves, with a shine that stays put
            const ring = Math.floor(d) % 3 === 0 && d < R - 2 && d > RL + 1;
            col = ring ? [36, 36, 40] : [20, 20, 24];
            const a = Math.atan2(dy, dx);
            const shine = Math.abs(Math.sin(a - Math.PI * 0.25)) > 0.93 && d > RL + 2 && d < R - 2;
            if (shine) col = ring ? [120, 120, 128] : [70, 70, 78];
          }
          if (!col) continue;
          const i = ((f * size + y) * size + x) * 4;
          img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; img.data[i + 3] = 255;
        }
      }
    }
    g.putImageData(img, 0, 0);
    return canvas;
  }

  return { mainColour, tint, contrast, luminance, parse, hex, drawRecord };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = { Cover, RECORD_FRAMES };
