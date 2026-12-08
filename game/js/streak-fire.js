/*
 * The Daily streak's flame: a little flickering 8-bit fire drawn on a canvas.
 * The longer the streak, the bigger the flame and the higher the zone its
 * colours come from, from a dim Condemned Lobby ember to Spirit Realm aurora.
 *
 *   StreakFire.levelFor(days)        -> which zone's flame (0–6)
 *   StreakFire.draw(canvas, days)    -> starts the flame on that canvas
 */
const STREAK_FIRE = [
  // from: the streak length (days) that reaches this flame.
  // colours, outside to inside: edge, body, inner, core.
  { from: 1,  zone: 'Condemned Lobby',  colors: ['#5a3418', '#a8601e', '#d08a2a', '#f0c070'] },  // a dim, smoky ember
  { from: 2,  zone: 'Walk-up Offices',  colors: ['#8a2e1e', '#c4503a', '#ffb43a', '#fff2c0'] },  // a plain orange fire
  { from: 3,  zone: 'Grand Hotel',      colors: ['#7a1f2c', '#c8452e', '#e2b448', '#ffe6a8'] },  // burgundy and brass
  { from: 5,  zone: 'Sky Tower',        colors: ['#1e3a56', '#2d78b0', '#5fd0ff', '#e8f8ff'] },  // a blue gas flame
  { from: 7,  zone: 'Penthouse Suites', colors: ['#3d2256', '#a0428c', '#ffd34d', '#fffbe0'] },  // velvet and gold
  { from: 14, zone: 'Orbital Deck',     colors: ['#5a0a7a', '#ff3ad0', '#00e5ff', '#eafcff'] },  // neon in space
  { from: 30, zone: 'Spirit Realm',     colors: ['#3a2a8a', '#8a6cff', '#7affd4', '#f4f0ff'] },  // violet and aurora
];

const StreakFire = (() => {
  const levelFor = (days) => {
    let level = 0;
    STREAK_FIRE.forEach((f, i) => { if (days >= f.from) level = i; });
    return level;
  };

  // Flame size in game pixels: it grows a little with every zone.
  const sizeFor = (level) => ({ w: 9 + level * 2, h: 11 + level * 3 });

  const running = new WeakMap();   // canvas -> its animation, so a redraw replaces the old one

  function draw(canvas, days) {
    const level = levelFor(days);
    const { w, h } = sizeFor(level);
    const colors = STREAK_FIRE[level].colors;
    const scale = 2;               // CSS pixels per flame pixel
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = `${w * scale}px`;
    canvas.style.height = `${h * scale}px`;
    canvas.dataset.level = String(level);
    canvas.title = `${STREAK_FIRE[level].zone} flame`;
    const ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return level;
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const mid = (w - 1) / 2;

    function frame(t) {
      ctx.clearRect(0, 0, w, h);
      for (let x = 0; x < w; x++) {
        const side = Math.abs(x - mid) / (mid + 1);                 // 0 in the middle, near 1 at the edges
        // Each column's height flickers on its own; the middle burns tallest.
        const flicker = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 9 + x * 1.7) * Math.sin(t * 5.3 + x * 0.9);
        const tall = Math.max(1, Math.round(h * (1 - side * side) * (0.72 + 0.28 * flicker)));
        for (let y = 0; y < tall; y++) {
          const up = y / tall;                                       // 0 at the base, 1 at this column's tip
          const heat = (1 - up) * (1 - side);
          const c = heat > 0.62 ? 3 : heat > 0.38 ? 2 : heat > 0.16 ? 1 : 0;
          ctx.fillStyle = colors[c];
          ctx.fillRect(x, h - 1 - y, 1, 1);
        }
      }
      // A spark or two rising off the top on the bigger flames.
      if (!still && level >= 2) {
        for (let i = 0; i < Math.min(level - 1, 3); i++) {
          const life = (t * 0.9 + i / 3) % 1;
          const sx = Math.round(mid + Math.sin(t * 2 + i * 2.1) * (w / 4));
          const sy = Math.round((h * 0.45) * (1 - life));
          ctx.globalAlpha = 1 - life;
          ctx.fillStyle = colors[2];
          ctx.fillRect(sx, sy, 1, 1);
          ctx.globalAlpha = 1;
        }
      }
    }

    const old = running.get(canvas);
    if (old) cancelAnimationFrame(old.id);
    if (still || typeof requestAnimationFrame !== 'function') { frame(0); return level; }
    const anim = { id: 0 };
    const tick = (ms) => {
      if (!canvas.isConnected) return;                              // gone from the page: stop
      if (canvas.offsetParent !== null) frame(ms / 1000);           // only draw while it can be seen
      anim.id = requestAnimationFrame(tick);
    };
    anim.id = requestAnimationFrame(tick);
    running.set(canvas, anim);
    return level;
  }

  return { levelFor, draw, LEVELS: STREAK_FIRE };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = { StreakFire, STREAK_FIRE };
