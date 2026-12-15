/*
 * Tests for the Spirit Realm, floor 150 and up (js/spirit.js and how js/elevator.js
 * draws it): its palette and sky bands with their dither, accents that show on the
 * pale sky (never white or mint), open air with no walls and no stars, the realm
 * hidden behind its veil until a ride first crosses into it, the arrival (streaks
 * only on the approach, one flash, a quick one on the fast replay, a fade with
 * reduced motion), album covers that load safely or are left out, every moving
 * part inside its live box, and the bright lobby: its walls, windows, staff and
 * cloud floor, the harp that plays itself, the glowing ghost and its guest book.
 * Run them with:   node tests/spirit.test.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const S = require('../js/spirit.js');

let passed = 0;
let failed = 0;
const tests = [];
function test(name, fn) { tests.push([name, fn]); }   // (run one after another at the end: some wait for pictures)

// ---------- spirit.js ----------
test('the palette: pearl, peach, rose, lilac, gold, the old mint, and soft lilac for outlines', () => {
  const { pearl, peach, rose, lilac, gold, mint, line } = S.SPIRIT;
  assert.deepEqual([pearl, peach, rose, lilac, gold, mint, line], ['#fff8ec', '#ffe2c6', '#ffb3cf', '#cdb8ff', '#ffd66b', '#b8fff0', '#9a88d0']);
  assert.equal(S.SPIRIT_BANDS[0][0], '#cdb8ff', 'lilac at the top');
  assert.equal(S.SPIRIT_BANDS[S.SPIRIT_BANDS.length - 1][0], '#fff0cf', 'pale gold at the bottom');
});

test('any colour turns into a gold, rose or lilac accent: never white or mint', () => {
  for (const c of ['#ffffff', '#b8fff0', '#9ff5d6', '#4ff0ff', '#8fd8ff', '#ffb466', '#ff7f90', '#ffd85a', '#000000', 'nonsense']) {
    const a = S.spiritAccent(c);
    assert.ok(S.SPIRIT_ACCENTS.includes(a), `${c} → ${a}`);
  }
  assert.equal(S.spiritAccent('#ff7f90'), S.SPIRIT.roseDeep);
  assert.equal(S.spiritAccent('#ffd85a'), S.SPIRIT.goldDeep);
  assert.equal(S.spiritAccent('#9ff5d6'), S.SPIRIT.lilacDeep);
});

test('a layer of sky: stepped bands top to bottom, a checkered dither where two meet, a cloud bank under it, every pixel painted', () => {
  const W = 40;
  const px = new Map();
  S.paintSpiritLayer((x, y, w, h, c) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i >= 0 && i < W) px.set(`${i},${j}`, c); }, W, 0);
  for (let y = 0; y < S.SPIRIT_LAYER; y++) for (let x = 0; x < W; x++) assert.ok(px.has(`${x},${y}`), `a hole at ${x},${y}`);
  let y = 0;
  for (let i = 0; i < S.SPIRIT_BANDS.length - 1; i++) {
    y += S.SPIRIT_BANDS[i][1];
    const [above, below] = [S.SPIRIT_BANDS[i][0], S.SPIRIT_BANDS[i + 1][0]];
    const rowA = [...Array(W)].map((_, x) => px.get(`${x},${y - 1}`));
    const rowB = [...Array(W)].map((_, x) => px.get(`${x},${y}`));
    assert.ok(rowA.every((c, x) => c === (x % 2 ? above : below)), 'checkered above the edge');
    assert.ok(rowB.every((c, x) => c === (x % 2 ? below : above)), 'and below it, in the opposite order (a checkerboard, not stripes)');
  }
});

// ---------- the building ----------
function recordingCanvas() {
  const calls = [];
  const images = [];
  const ctx = new Proxy({ fillStyle: '#000000', globalAlpha: 1 }, {
    get: (t, k) => {
      if (k === 'fillRect') return (x, y, w, h) => calls.push({ x, y, w, h, c: t.fillStyle, a: t.globalAlpha });
      if (k === 'drawImage') return (img, ...args) => images.push({ img, args });
      return k in t ? t[k] : () => {};
    },
    set: (t, k, v) => { t[k] = v; return true; },
  });
  return { canvas: { width: 300, height: 200, getContext: () => ctx }, calls, images };
}
// Offscreen pictures that accept drawing (so the floors are recorded and pictures kept, as in a browser).
// A picture can be made to refuse being read back (as a canvas with a foreign picture in it would).
let refuseReadBack = false;
class FakeCanvas {
  constructor(w, h) { this.width = w; this.height = h; }
  getContext() {
    return new Proxy({}, {
      get: (t, k) => (k === 'getImageData' ? () => { if (refuseReadBack) throw new Error('SecurityError'); return { data: [0, 0, 0, 0] }; } : k in t ? t[k] : () => {}),
      set: (t, k, v) => { t[k] = v; return true; },
    });
  }
}
// Pictures (album covers) that load, or fail, when their src is set
class FakeImage {
  set src(url) { this._src = url; setImmediate(() => (url.includes('fail') ? this.onerror && this.onerror() : this.onload && this.onload())); }
  get src() { return this._src; }
}

function makeBuilding({ reduceMotion = false, width = 197, height = 152, offscreen = true } = {}) {
  let frame = null;
  let now = 0;
  const beat = { source: 'music', presence: 0, level: 0, bass: 0, beat: 0, bar: 0, pulse: 0, bands: new Float32Array(7), locked: false };
  let seed = 7;
  const sandbox = {
    console, Number, String, Array, Object, Set, Map, JSON, Float32Array, Uint8Array, Error,
    Math: Object.create(Math, { random: { value: () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; } } }),
    performance: { now: () => now },
    requestAnimationFrame: (fn) => { frame = fn; return 1; },
    matchMedia: () => ({ matches: reduceMotion }),
    Beat: { update: () => beat },
    Image: FakeImage,
  };
  if (offscreen) sandbox.OffscreenCanvas = FakeCanvas;
  vm.createContext(sandbox);
  for (const file of ['config.js', 'avatar.js', 'residents.js', 'spirit.js', 'elevator.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8'), sandbox, { filename: file });
  const { canvas, calls, images } = recordingCanvas();
  const elevator = vm.runInContext('createElevator', sandbox)(canvas, {});
  elevator.resize(width, height);
  const drawn = [];
  const pictures = [];
  const run = (seconds, each) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      if (each) each(now / 1000);
      calls.length = 0; images.length = 0;
      now += 1000 / 60;
      frame(now);
      if (calls.length || images.length) { drawn.length = 0; drawn.push(...calls); pictures.length = 0; pictures.push(...images); }
    }
  };
  const arrive = (floor, fast = true) => { elevator.goTo(floor, fast); for (let i = 0; i < 900 && (i < 2 || elevator.isMoving()); i++) run(1 / 60); };
  return { elevator, beat, calls: drawn, pictures, run, arrive, W: width, H: height };
}
const BASE_Y = (H) => Math.round(H * 0.76);
const colours = (calls) => new Set(calls.map((c) => c.c));

test('open air: the Spirit Realm\'s floors have no walls (the old violet is gone) and its sky\'s bands are behind them', () => {
  const b = makeBuilding({ offscreen: false });
  b.arrive(175);
  b.run(0.2);
  const used = colours(b.calls);
  assert.ok(!used.has('#241540') && !used.has('#1c1033'), 'no violet walls');
  for (const [band] of S.SPIRIT_BANDS) assert.ok(used.has(band), `the ${band} band`);
  assert.ok(used.has(S.SPIRIT.plate), 'soft lilac number plates');
});

test('no stars up there: nothing white in the sky, and the speakers\' notes, a right answer\'s notes, the equalizer and the fireflies are gold, rose or lilac', () => {
  const b = makeBuilding({ offscreen: false });
  b.arrive(175);
  b.elevator.setMusic(true);
  Object.assign(b.beat, { presence: 1, level: 0.9, pulse: 1, beat: 0.05, bar: 3, bands: new Float32Array([0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3]) });
  b.elevator.cheer('#ffffff', 5);
  b.elevator.cheer('#9ff5d6', 3);
  b.run(0.6);
  const st = b.elevator.spiritState();
  assert.ok(st.notes.length > 0, 'notes came out');
  assert.ok(st.notes.every((c) => S.SPIRIT_ACCENTS.includes(c)), JSON.stringify(st.notes));
  // outside the car, nothing pure white or mint is drawn in a frame of the realm (decor may use the palette's mint)
  const carX = Math.round(b.W / 2 - 20) + 5;
  const carTop = BASE_Y(b.H) - 25;
  const outside = b.calls.filter((c) => !(c.x >= carX - 4 && c.x < carX + 34 && c.y >= carTop - 12 && c.y < BASE_Y(b.H) + 2));
  assert.ok(!outside.some((c) => c.c === '#ffffff'), 'no white');
  // the equalizer bars on the roof: accents only
  const eq = b.calls.filter((c) => c.w === 1 && c.x >= carX + 10 && c.x < carX + 20 && c.y < carTop - 1 && c.y > carTop - 8 && c.h >= 1 && c.h <= 5 && c.a === 1);
  assert.ok(eq.length >= 5 && eq.every((c) => S.SPIRIT_ACCENTS.includes(c.c)), JSON.stringify(eq.map((c) => c.c)));
});

test('notes still out from below the realm take its colours as the car goes up into it', () => {
  const b = makeBuilding({ offscreen: false });
  b.arrive(148);
  b.elevator.cheer('#ffffff', 5);   // (a right answer's notes come out while the doors are open)
  b.run(0.05);
  const below = b.elevator.spiritState().notes;
  assert.ok(below.some((c) => !S.SPIRIT_ACCENTS.includes(c)), `the Orbital Deck's own colours below it: ${JSON.stringify(below)}`);
  b.elevator.closeDoors(); b.run(0.6);
  b.elevator.goTo(151, true);
  for (let i = 0; i < 300 && !b.elevator.spiritState().done; i++) b.run(1 / 60);
  b.run(0.05);
  const st = b.elevator.spiritState();
  assert.ok(st.done && st.notes.length > 0, `crossed with ${st.notes.length} notes still out`);
  assert.ok(st.notes.every((c) => S.SPIRIT_ACCENTS.includes(c)), JSON.stringify(st.notes));
});

test('before a ride first crosses into it, the realm is veiled: dark, with stars, behind a shimmering veil', () => {
  const b = makeBuilding({ offscreen: false });
  b.arrive(147);
  b.run(0.2);
  const top = b.calls.filter((c) => c.y < 20);
  assert.ok(top.some((c) => c.c === '#05050f' && c.w >= b.W), 'dark up there');
  assert.ok(!colours(b.calls).has(S.SPIRIT_BANDS[1][0]) && !colours(b.calls).has(S.SPIRIT_BANDS[2][0]), 'no sky bands yet');
  assert.ok(b.calls.some((c) => c.c === S.SPIRIT.pearl && c.w === b.W && c.h === 3), 'the veil');
});

test('the arrival: streaks only on the way up to it, one flash as the car goes through, then light; not again that ride', () => {
  const b = makeBuilding({ offscreen: false });
  b.arrive(140);
  b.elevator.closeDoors(); b.run(0.6);
  // a climb that stops short of it: no streaks
  b.elevator.goTo(148);
  let streaks = 0;
  b.run(3, () => { streaks += b.calls.filter((c) => c.c === '#cfe4ff').length; });
  assert.equal(streaks, 0, 'no streaks when the climb stops below it');
  // a climb across it
  b.elevator.goTo(160);
  let approach = 0;
  let light = [];
  for (let i = 0; i < 400; i++) {
    b.run(1 / 60);
    const st = b.elevator.spiritState();
    if (!st.done) approach += b.calls.filter((c) => c.c === '#cfe4ff').length;
    const flash = b.calls.filter((c) => c.c === S.SPIRIT.pearl && c.x === 0 && c.y === 0 && c.w === b.W && c.h === b.H);
    light.push(flash.length ? flash[0].a : 0);
  }
  const st = b.elevator.spiritState();
  assert.ok(st.done && !st.quick);
  assert.ok(approach > 20, `${approach} streak pieces on the approach`);
  const peak = Math.max(...light);
  assert.ok(peak > 0.5 && peak <= 0.72, `a soft flash: peak ${peak}`);
  // never a strobe: once it starts falling it never rises again
  const fromPeak = light.slice(light.indexOf(peak));
  assert.ok(fromPeak.every((a, i) => i === 0 || a <= fromPeak[i - 1] + 1e-9), 'one swell, then down');
  assert.ok(colours(b.calls).has(S.SPIRIT_BANDS[0][0]) || colours(b.calls).has(S.SPIRIT_BANDS[2][0]), 'the light sky now');
  const at = st.at;
  b.elevator.goTo(170); b.run(2);
  assert.equal(b.elevator.spiritState().at, at, 'no second flash this ride');
  b.elevator.reset(); b.run(0.1);
  assert.equal(b.elevator.spiritState().done, false, 'a new ride: veiled again');
});

test('the fast replay: a quick flash (shorter, softer)', () => {
  const b = makeBuilding({ offscreen: false });
  b.elevator.goTo(172, true);
  const light = [];
  for (let i = 0; i < 300; i++) {
    b.run(1 / 60);
    const flash = b.calls.filter((c) => c.c === S.SPIRIT.pearl && c.x === 0 && c.y === 0 && c.w === b.W && c.h === b.H);
    light.push(flash.length ? flash[0].a : 0);
  }
  const st = b.elevator.spiritState();
  assert.ok(st.done && st.quick);
  assert.ok(b.elevator.climbingFast());
  const peak = Math.max(...light);
  const lit = light.filter((a) => a > 0.02).length;
  assert.ok(peak <= 0.5 && peak > 0.3, `peak ${peak}`);
  assert.ok(lit / 60 < 0.6, `${(lit / 60).toFixed(2)} s of light`);
});

test('reduced motion: no streaks and no flash, the realm fades in from dark', () => {
  const b = makeBuilding({ offscreen: false, reduceMotion: true });
  b.elevator.goTo(160);
  let streaks = 0;
  let flashes = 0;
  const fades = [];
  for (let i = 0; i < 200; i++) {
    b.run(1 / 60);
    streaks += b.calls.filter((c) => c.c === '#cfe4ff').length;
    flashes += b.calls.filter((c) => c.c === S.SPIRIT.pearl && c.x === 0 && c.y === 0 && c.w === b.W && c.h === b.H).length;
    if (b.elevator.spiritState().done) {
      const f = b.calls.find((c) => c.c === '#05050f' && c.w === b.W && c.y === -8);
      fades.push(f ? f.a : 0);
    }
  }
  assert.equal(streaks, 0);
  assert.equal(flashes, 0);
  assert.ok(fades[0] > 0.9 && fades[fades.length - 1] === 0, `${fades[0]} … ${fades[fades.length - 1]}`);
  assert.ok(fades.every((a, i) => i === 0 || a <= fades[i - 1] + 1e-9), 'it only ever gets lighter');
});

test('album covers: each song\'s floats in the sky once it loads (as a CORS image); one that fails, or can\'t be read back, is left out', async () => {
  const b = makeBuilding();
  b.arrive(170);
  b.elevator.addCover('https://is1-ssl.mzstatic.com/image/x/300x300bb.jpg');
  b.elevator.addCover('https://art.test/fail/300x300bb.jpg');
  await new Promise((r) => setImmediate(r));
  refuseReadBack = true;
  b.elevator.addCover('https://art.test/foreign/300x300bb.jpg');
  await new Promise((r) => setImmediate(r));
  refuseReadBack = false;
  assert.deepEqual([...b.elevator.spiritState().covers], [true, false, false]);
  b.run(0.2);
  assert.equal(b.pictures.filter((p) => p.img instanceof FakeCanvas && p.img.width === 10).length, 1, 'one cover drawn');
  for (let i = 0; i < 8; i++) b.elevator.addCover(`https://art.test/${i}/300x300bb.jpg`);
  assert.equal(b.elevator.spiritState().covers.length, 5, 'one per song: five at most');
  b.elevator.reset();
  assert.equal(b.elevator.spiritState().covers.length, 0, 'a new ride starts with none');
});

test('every moving part up there stays inside its live box (fireflies, harp strings, records, song spirits, the ghost)', () => {
  for (const [W, H] of [[150, 110], [197, 152], [300, 200]]) {
    const b = makeBuilding({ width: W, height: H });
    b.arrive(150);
    b.run(0.1);
    b.arrive(158);
    b.run(0.1);
    const times = Array.from({ length: 240 }, (_, i) => i * 0.0531);
    const states = [{}, { real: true, on: 1, level: 1, pulse: 1, beat: 0.1, bar: 3 }, { real: true, on: 0.4, level: 0.2, beat: 0.6, bar: 4, hurry: 1 }, { real: false, on: 1 }];
    const problems = b.elevator.checkLiveBoxes(times, states);
    assert.equal(problems.length, 0, `${W}x${H}: ${JSON.stringify(problems.slice(0, 2))}`);
  }
});

// ---------- the lobby ----------
// lobby.js in a sandbox, drawing into a recording canvas, with a hook to set its
// clock and state (like the pixel snapshots do).
function makeLobby({ reduce = false, tier = 6, size = [360, 225, 4], where = { cx: 720, floorY: 592, doorH: 56, sign: true, quiet: { from: 680, to: 830 } } } = {}) {
  const rec = recordingCanvas();
  rec.canvas.style = {};
  const sandbox = { console, Math, Number, String, Array, Object, Set, Map, JSON, Float32Array, performance: { now: () => 0 },
    requestAnimationFrame: () => 1, setTimeout: () => 0, clearTimeout: () => {}, matchMedia: () => ({ matches: reduce }) };
  vm.createContext(sandbox);
  for (const file of ['config.js', 'avatar.js', 'spirit.js', 'elevator.js', 'receptionist.js', 'talk.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8'), sandbox, { filename: file });
  let src = fs.readFileSync(path.join(__dirname, '..', 'js', 'lobby.js'), 'utf8');
  const anchor = '\n  return {\n    // cssWidth/cssHeight';
  assert.ok(src.includes(anchor));
  src = src.replace(anchor, `\n  globalThis.__ldbg = { set(o) { if ('time' in o) time = o.time; if ('doorPos' in o) { doorPos = o.doorPos; doorGoal = o.doorPos; } if ('riderT' in o) riderT = o.riderT; if ('riderDone' in o) riderDone = o.riderDone; if ('feature' in o) feature = o.feature; }, draw, events, startFeature, pageTurnAt: () => pageTurnAt, geometry };` + anchor);
  vm.runInContext(src, sandbox, { filename: 'lobby.js' });
  const lobby = vm.runInContext('createLobby', sandbox)(rec.canvas, {});
  const dbg = vm.runInContext('__ldbg', sandbox);
  const consts = vm.runInContext('({ LOBBY_PALETTES, PALETTES, SPIRIT_LOBBY, LOBBY_LOOK, HARP_SWEEP, FIREFLY_NOTE })', sandbox);
  lobby.layout(size[0] * size[2], size[1] * size[2], size[2], where);
  lobby.setTier(tier);
  // one frame at time t (doors open, no rider unless asked): the fillRects it made
  const frame = (t, o = {}) => {
    dbg.set({ time: t, doorPos: 1, riderT: -1, riderDone: false, ...o });
    rec.calls.length = 0;
    dbg.draw();
    return rec.calls.slice();
  };
  return { lobby, dbg, frame, ...consts, geo: () => dbg.geometry() };
}
const lum = (hex) => { const n = parseInt(String(hex).slice(1), 16); if (Number.isNaN(n)) return 1; return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };

test('the lobby shares the building\'s bright Spirit Realm colours (no old copy left)', () => {
  const { LOBBY_PALETTES, PALETTES } = makeLobby();
  for (let t = 0; t < 7; t++) assert.equal(LOBBY_PALETTES[t], PALETTES[t]);
  assert.equal(PALETTES[6].trim, S.SPIRIT.gold);
});

test('the bright lobby: pearl and cream walls lit from above, gold trim, no stars, nothing dark on the wall', () => {
  const { frame, geo, SPIRIT_LOBBY } = makeLobby();
  const { floorY, cx, doorW } = geo();
  const calls = frame(9.81);
  const wall = calls.filter((c) => c.y < floorY - 2 && c.a === 1);
  for (const band of SPIRIT_LOBBY.bands) assert.ok(wall.some((c) => c.c === band && c.w > 100), `the band ${band}`);
  assert.ok(wall.some((c) => c.c === S.SPIRIT.gold && c.w > 100) && wall.some((c) => c.c === S.SPIRIT.goldDeep && c.w > 100), 'a gold dado rail');
  const stars = wall.filter((c) => c.w === 1 && c.h === 1 && c.c === '#ffffff' && (c.x < cx - doorW / 2 - 8 || c.x > cx + doorW / 2 + 50));
  assert.equal(stars.length, 0, `no stars: ${JSON.stringify(stars.slice(0, 3))}`);
  for (const old of ['#241540', '#2c1a4e', '#120a24', '#3a1f6a', '#5a2f9a', '#3fcf9f', '#7affd4']) assert.ok(!calls.some((c) => c.c === old), `the old ${old} is gone`);
  // nothing near-black anywhere outside the doorway (outlines and shadows are soft lilac)
  const outside = calls.filter((c) => c.a > 0.5 && (c.x + c.w <= cx - doorW / 2 - 4 || c.x >= cx + doorW / 2 + 4));
  const darkest = outside.reduce((m, c) => (lum(c.c) < lum(m.c) ? c : m), { c: '#ffffff' });
  assert.ok(lum(darkest.c) >= lum('#4a3a7a') - 0.001, `darkest outside the doors: ${JSON.stringify(darkest)}`);
});

test('the windows: the floating island and the golden record over clouds (no portal); a faint staff across the wall', () => {
  const { frame } = makeLobby();
  const calls = frame(9.81);
  assert.ok(calls.some((c) => c.c === S.SPIRIT.record), 'the record sun');
  assert.ok(calls.some((c) => c.c === S.SPIRIT.label), 'its rose label');
  assert.ok(calls.some((c) => c.c === S.SPIRIT.mint), 'the island');
  assert.ok(calls.some((c) => c.c === S.SPIRIT.cloud), 'clouds');
  const staff = calls.filter((c) => c.c === S.SPIRIT.line && c.a > 0.2 && c.a < 0.5);
  assert.ok(staff.length > 50, `the staff's lines (${staff.length})`);
});

test('the cloud floor drifts and the path from the elevator is soft gold; with reduced motion the clouds hold still', () => {
  for (const reduce of [false, true]) {
    const { frame, geo } = makeLobby({ reduce });
    const { floorY } = geo();
    const clouds = (t) => frame(t).filter((c) => c.y > floorY + 4 && c.c === S.SPIRIT.cloud).map((c) => `${c.x},${c.y},${c.w}`).join(' ');
    if (reduce) assert.equal(clouds(5), clouds(6.5), 'still');
    else assert.notEqual(clouds(5), clouds(6.5), 'drifting');
    assert.ok(frame(5).some((c) => c.y >= floorY && c.c === S.SPIRIT.gold && c.a > 0.2 && c.a < 0.6), 'a soft gold path');
  }
});

test('the patch behind the page\'s buttons is a soft lilac-grey, not a dark shade', () => {
  const { frame, SPIRIT_LOBBY } = makeLobby();
  const patch = frame(3).filter((c) => c.y >= 170 && c.w >= 300);
  assert.ok(patch.some((c) => c.c === SPIRIT_LOBBY.quiet), JSON.stringify(patch.slice(-3)));
  assert.ok(lum(SPIRIT_LOBBY.quiet) > 0.18, 'lilac-grey, not dark');
});

test('the sign: a pearl plaque in a gold frame with lilac letters; the doors pearl with gold notes; fireflies by the frame, none white', () => {
  const { frame, geo, LOBBY_LOOK } = makeLobby();
  const { floorY, doorH, cx, doorW } = geo();
  const calls = frame(9.81, { doorPos: 0 });
  const signTop = floorY - doorH - 33;
  assert.ok(calls.some((c) => c.y === signTop && c.c === LOBBY_LOOK[6].sign && c.h === 17), 'the pearl plaque');
  assert.ok(calls.filter((c) => c.c === LOBBY_LOOK[6].letters && c.y > signTop && c.y < signTop + 17).length > 20, 'its lilac letters');
  const doors = calls.filter((c) => c.x >= cx - doorW / 2 && c.x < cx + doorW / 2 && c.y > floorY - doorH && c.y < floorY);
  assert.ok(doors.some((c) => c.c === S.SPIRIT.goldDeep), 'gold notes on the doors');
  const beside = calls.filter((c) => c.y > floorY - doorH && c.y < floorY - 4
    && ((c.x < cx - doorW / 2 - 4 && c.x > cx - doorW / 2 - 10) || (c.x > cx + doorW / 2 + 3 && c.x < cx + doorW / 2 + 9)));
  assert.ok(beside.some((c) => S.SPIRIT_ACCENTS.includes(c.c)), 'firefly notes');
  assert.ok(!beside.some((c) => c.c === '#ffffff'), 'no white sparkles');
});

test('the harp stands beside the elevator and is the surprise: a click starts it; its strings are plucked in order, in time with the harp sound', () => {
  const { lobby, dbg, frame, geo, HARP_SWEEP } = makeLobby();
  const { cx, floorY, doorW } = geo();
  frame(20);
  // somewhere left of the elevator, clear of the doors, a click on it sets it off
  let hit = null;
  for (let x = 0; x < cx - doorW / 2 && !hit; x++) for (let y = floorY - 30; y < floorY; y++) if (lobby.hotspotAt(x, y) === 'feature') { hit = [x, y]; break; }
  assert.ok(hit, 'the harp is clickable');
  dbg.set({ time: 20 });
  assert.ok(lobby.poke(hit[0], hit[1]), 'the click lands');
  // each of the sweep's notes lights a string gold just after it's played: lower notes further left
  const lit = [];   // the string glowing brightest just after each note: the one it plucked
  for (let i = 0; i < HARP_SWEEP.notes; i++) {
    const calls = frame(20 + i * HARP_SWEEP.gap + 0.02);
    const glows = calls.filter((c) => c.c === '#ffe9a8' && c.w === 3 && c.x < cx - doorW / 2);
    const top = glows.reduce((m, c) => (!m || c.a > m.a ? c : m), null);
    lit.push(top ? top.x + 1 : null);
  }
  assert.ok(lit.every((x) => x !== null), JSON.stringify(lit));
  for (let i = 1; i < lit.length; i++) assert.ok(lit[i] >= lit[i - 1] - 1, `the sweep goes up the strings: ${JSON.stringify(lit)}`);
  assert.ok(lit[lit.length - 1] - lit[0] >= 10, 'from the long strings to the short ones');
});

test('the harp\'s firefly notes: fewer than the old 48 sparkles, gold, lilac and rose; with reduced motion strings don\'t jump and the notes stay put', () => {
  for (const reduce of [false, true]) {
    const { lobby, dbg, frame, geo, HARP_SWEEP, FIREFLY_NOTE } = makeLobby({ reduce });
    const { cx, floorY, doorW } = geo();
    frame(20);
    let hit = null;
    for (let x = 0; x < cx - doorW / 2 && !hit; x++) for (let y = floorY - 30; y < floorY; y++) if (lobby.hotspotAt(x, y) === 'feature') { hit = [x, y]; break; }
    dbg.set({ time: 20 });
    lobby.poke(hit[0], hit[1]);
    const harpX = [];
    for (let x = 0; x < cx; x++) if (lobby.hotspotAt(x, floorY - 10) === 'feature') harpX.push(x);
    const [x0, x1] = [Math.min(...harpX), Math.max(...harpX)];
    // (above the harp's crown, below the staff)
    const notes = (t) => frame(t).filter((c) => S.SPIRIT_ACCENTS.includes(c.c) && c.a > 0 && c.y < floorY - 35 && c.y > floorY - 60 && c.x >= x0 - 4 && c.x <= x1 + 4);
    let most = 0;
    for (let t = 20; t < 23.4; t += 0.1) most = Math.max(most, notes(t).length);
    const perNote = FIREFLY_NOTE.join('').split('').filter((ch) => ch === 'n').length;
    assert.ok(most > 0 && most / perNote <= HARP_SWEEP.fireflies, `${most / perNote} notes at most`);
    assert.ok(HARP_SWEEP.fireflies < 48);
    if (reduce) {
      const at = (t) => notes(t).map((c) => `${c.x},${c.y}`).sort().join(' ');
      assert.equal(at(21.5), at(21.7), 'the notes hang still (only their brightness changes)');
      const strings = frame(20.2).filter((c) => c.w === 1 && c.h > 2 && c.x < cx - doorW / 2 && c.y > floorY - 34 && (c.c === S.SPIRIT.goldDeep || c.c === '#e2b85c'));
      const xs = new Set(strings.map((c) => c.x));
      assert.ok(xs.size > 0 && xs.size <= HARP_SWEEP.strings, `no jumps: ${[...xs]}`);
    }
  }
});

test('the ghost receptionist glows against the light wall (a soft halo, a lilac outline); its guest book\'s pages turn now and then, not with reduced motion', () => {
  for (const reduce of [false, true]) {
    const { dbg, frame, SPIRIT_LOBBY } = makeLobby({ reduce });
    const calls = frame(9.81);
    assert.ok(calls.some((c) => c.c === SPIRIT_LOBBY.aura && c.a < 1) && calls.some((c) => c.c === S.SPIRIT.lilac && c.a < 1), 'its glow');
    assert.ok(calls.filter((c) => c.c === S.SPIRIT.line && c.a === 1 && c.w === 1 && c.h === 1).length > 15, 'its outline');
    assert.ok(calls.some((c) => c.c === SPIRIT_LOBBY.page) && calls.some((c) => c.c === SPIRIT_LOBBY.cover), 'the guest book');
    dbg.set({ time: 30 });
    dbg.events(29.9);
    if (reduce) assert.ok(dbg.pageTurnAt() < 0, 'no page turns');
    else assert.ok(Math.abs(dbg.pageTurnAt() - 30) < 1e-9, 'a page turns');
  }
});

(async () => {
  for (const [name, fn] of tests) {
    try { await fn(); passed++; console.log(`✓ ${name}`); } catch (err) { failed++; console.log(`✗ ${name}\n    ${err.message}`); }
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exitCode = 1;
})();
