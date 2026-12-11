/*
 * Tests for the gold records (js/gold.js, js/lobby.js, js/talk.js): every
 * perfect song is remembered (in localStorage, or in memory when that's
 * blocked) and hangs on every lobby's wall as a little framed gold record,
 * newest first, up to 10, with a "+N" plaque for the rest, clear of the sign,
 * the elevator, the rider and what stands beside them, and the desk, on every
 * screen size; a click makes the receptionist say which song it was.
 * Run them with:   node tests/gold.test.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (err) { failed++; console.log(`✗ ${name}\n    ${err.message}`); }
}

// gold.js in a sandbox with a localStorage of our choosing (or one that throws)
function makeGold(storage) {
  const sandbox = { console, Math, Number, String, Array, Object, JSON, Date };
  if (storage === 'blocked') Object.defineProperty(sandbox, 'localStorage', { get() { throw new Error('SecurityError'); } });
  else if (storage) sandbox.localStorage = storage;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'gold.js'), 'utf8'), sandbox, { filename: 'gold.js' });
  return vm.runInContext('Gold', sandbox);
}
function memoryStorage(init = {}) {
  const data = { ...init };
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } };
}

test('a perfect song is remembered: newest first, with its date and mode, kept in localStorage', () => {
  const store = memoryStorage();
  const Gold = makeGold(store);
  assert.deepEqual(Array.from(Gold.list()), []);
  Gold.add({ id: 'a', title: 'So What', artist: 'P!nk', mode: 'unlimited' });
  Gold.add({ id: 'b', title: 'Blinding Lights', artist: 'The Weeknd', mode: 'daily', extra: 'dropped' });
  const list = Gold.list();
  assert.deepEqual(Array.from(list, (g) => g.title), ['Blinding Lights', 'So What']);
  assert.deepEqual(Object.keys(list[0]).sort(), ['artist', 'date', 'id', 'mode', 'title']);
  assert.match(list[0].date, /^\d{4}-\d\d-\d\d$/);
  assert.equal(list[0].mode, 'daily');
  assert.equal(list[1].mode, 'unlimited');
  // kept between visits
  assert.deepEqual(Array.from(makeGold(store).list(), (g) => g.id), ['b', 'a']);
  assert.ok(JSON.parse(store.data['upbeat.gold']).length === 2);
});

test('the same song played perfectly twice is two records (each one was earned)', () => {
  const Gold = makeGold(memoryStorage());
  Gold.add({ id: 'a', title: 'So What', artist: 'P!nk', mode: 'daily' });
  Gold.add({ id: 'a', title: 'So What', artist: 'P!nk', mode: 'unlimited' });
  assert.equal(Gold.list().length, 2);
});

test('localStorage blocked (or full): kept in memory for this visit, nothing thrown', () => {
  const Gold = makeGold('blocked');
  assert.deepEqual(Array.from(Gold.list()), []);
  Gold.add({ id: 'a', title: 'Toxic', artist: 'Britney Spears', mode: 'daily' });
  assert.deepEqual(Array.from(Gold.list(), (g) => g.title), ['Toxic']);
  const full = memoryStorage();
  full.setItem = () => { throw new Error('QuotaExceededError'); };
  const G2 = makeGold(full);
  G2.add({ id: 'b', title: 'Halo', artist: 'Beyoncé', mode: 'unlimited' });
  assert.deepEqual(Array.from(G2.list(), (g) => g.title), ['Halo']);
  const none = makeGold(null);   // (no localStorage at all)
  none.add({ id: 'c', title: 'Hey Ya!', artist: 'OutKast', mode: 'daily' });
  assert.equal(none.list().length, 1);
});

test('whatever is in storage, only well-formed records come back; a list of them is capped', () => {
  const bad = memoryStorage({ 'upbeat.gold': '{not json' });
  assert.deepEqual(Array.from(makeGold(bad).list()), []);
  const mixed = memoryStorage({ 'upbeat.gold': JSON.stringify([{ title: 'Ok', artist: 'A', mode: 'weird', date: 'yesterday' }, null, 5, { title: '' }, { artist: 'no title' }]) });
  const list = makeGold(mixed).list();
  assert.equal(list.length, 1);
  assert.equal(list[0].mode, 'unlimited');
  assert.match(list[0].date, /^\d{4}-\d\d-\d\d$/);
  const Gold = makeGold(memoryStorage());
  for (let i = 0; i < Gold.MAX + 5; i++) Gold.add({ id: `s${i}`, title: `Song ${i}`, artist: 'A', mode: 'daily' });
  assert.equal(Gold.list().length, Gold.MAX);
  assert.equal(Gold.list()[0].title, `Song ${Gold.MAX + 4}`);
});

// ---------- what the receptionist says ----------
const { TALK, goldTalk, goldMoreTalk } = require('../js/talk.js');

test('a clicked record: "Gold for \'<title>\'. <artist> would be proud." (the robot in capitals)', () => {
  assert.deepEqual(goldTalk({ title: 'Blinding Lights', artist: 'The Weeknd' }, 0), ["Gold for 'Blinding Lights'.", 'The Weeknd would be proud.']);
  assert.deepEqual(goldTalk({ title: 'Blinding Lights', artist: 'The Weeknd' }, 5), ["GOLD FOR 'BLINDING LIGHTS'.", 'THE WEEKND WOULD BE PROUD.']);
  assert.deepEqual(goldTalk({ title: 'Umbrella', artist: 'Rihanna feat. JAY-Z' }, 2)[1], 'Rihanna would be proud.', 'featured artists left off');
  assert.deepEqual(goldMoreTalk(5, 3), ['5 more gold records', "in the back. You've been busy."]);
  assert.deepEqual(goldMoreTalk(1, 3)[0], '1 more gold record');
});

test('every bubble line fits (40 characters), however long the title or name', () => {
  const long = { title: 'Supercalifragilisticexpialidocious (Extended Club Remix)', artist: 'The Extraordinarily Long-Named Orchestra and Choir' };
  for (let t = 0; t < TALK.length; t++) {
    for (const line of [...goldTalk(long, t), ...goldMoreTalk(290, t), ...goldTalk({ title: 'X', artist: '' }, t)]) assert.ok(line.length <= 40, `${line} (${line.length})`);
  }
});

// ---------- on the lobby wall ----------
function recordingCanvas() {
  const calls = [];
  const ctx = new Proxy({ fillStyle: '#000000', globalAlpha: 1 }, {
    get: (t, k) => {
      if (k === 'fillRect') return (x, y, w, h) => calls.push({ x, y, w, h, c: t.fillStyle, a: t.globalAlpha });
      return k in t ? t[k] : () => {};
    },
    set: (t, k, v) => { t[k] = v; return true; },
  });
  return { canvas: { width: 300, height: 200, getContext: () => ctx, style: {} }, calls };
}
// Real layouts (from the page) at four screen sizes: [cssWidth, cssHeight, scale, where]
const SIZES = {
  desktop: [1440, 900, 4, { cx: 720, floorY: 600, doorH: 56, sign: true, quiet: { from: 680, to: 824 }, top: 181.25 }],
  laptop: [1280, 640, 3, { cx: 640, floorY: 416.09375, doorH: 52, sign: true, quiet: { from: 452.890625, to: 570 }, top: 154.375 }],
  phone: [375, 667, 3, { cx: 187.5, floorY: 440.25, doorH: 55, sign: true, quiet: { from: 482.984375, to: 601 }, top: 168.234375 }],
  small: [320, 568, 2, { cx: 160, floorY: 288, doorH: 46, sign: false, quiet: { from: 312, to: 488 }, top: 162.171875 }],
};
function makeLobby({ tier = 0, size = 'desktop', onGold, source } = {}) {
  const rec = recordingCanvas();
  let seed = 12345;   // (the same "random" idle moves every time)
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const sandbox = { console, Math: Object.assign(Object.create(Math), { random }), Number, String, Array, Object, Set, Map, JSON, Float32Array, performance: { now: () => 0 },
    requestAnimationFrame: () => 1, setTimeout: () => 0, clearTimeout: () => {}, matchMedia: () => ({ matches: false }) };
  vm.createContext(sandbox);
  for (const file of ['config.js', 'avatar.js', 'spirit.js', 'elevator.js', 'receptionist.js', 'talk.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8'), sandbox, { filename: file });
  let src = source || fs.readFileSync(path.join(__dirname, '..', 'js', 'lobby.js'), 'utf8');
  const anchor = '\n  return {\n    // cssWidth/cssHeight';
  assert.ok(src.includes(anchor));
  src = src.replace(anchor, '\n  globalThis.__ldbg = { set(o) { time = o.time; doorPos = 1; doorGoal = 1; riderT = -1; riderDone = Boolean(o.riderDone); feature = null; }, draw, spots: () => spots, geometry };' + anchor);
  vm.runInContext(src, sandbox, { filename: 'lobby.js' });
  const sounds = [];
  const lobby = vm.runInContext('createLobby', sandbox)(rec.canvas, { onGold, onSound: (name) => sounds.push(name) });
  const dbg = vm.runInContext('__ldbg', sandbox);
  const [w, h, scale, where] = SIZES[size];
  lobby.layout(w, h, scale, where);
  lobby.setTier(tier);
  const frame = (t = 3.21, o = {}) => { dbg.set({ time: t, ...o }); rec.calls.length = 0; dbg.draw(); return rec.calls.slice(); };
  return { lobby, dbg, frame, sounds, sandbox };
}
const records = (n) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, title: `Song ${i}`, artist: `Artist ${i}`, date: '2026-12-11', mode: i % 2 ? 'unlimited' : 'daily' }));
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('with no gold records, every lobby draws exactly as before', () => {
  const before = require('node:child_process').execSync('git show HEAD:js/lobby.js', { cwd: path.join(__dirname, '..') }).toString();
  if (before.includes('goldRecords')) return;   // (already committed: nothing to compare against)
  for (const size of ['desktop', 'phone']) {
    for (let t = 0; t < 7; t++) {
      const a = makeLobby({ tier: t, size, source: before }).frame(2.5, { riderDone: true });
      const b = makeLobby({ tier: t, size }).frame(2.5, { riderDone: true });
      assert.deepEqual(b, a, `lobby ${t} (${size})`);
    }
  }
});

test('1, 5 and 15 records in every lobby and size: up to 10, newest nearest the elevator, a "+N" plaque for the rest', () => {
  for (const size of Object.keys(SIZES)) {
    for (let t = 0; t < 7; t++) {
      for (const n of [1, 5, 15]) {
        const { lobby, frame } = makeLobby({ tier: t, size });
        lobby.setGold(records(n));
        frame();
        const places = lobby.goldPlaces();
        const shown = places.filter((p) => p.name !== 'goldMore');
        const more = places.some((p) => p.name === 'goldMore');
        if (n <= 5) assert.equal(shown.length, n, `${n} in lobby ${t} (${size})`);
        else {
          assert.ok(shown.length <= 10, `${shown.length} of ${n} in lobby ${t} (${size})`);
          assert.ok(more, `a plaque in lobby ${t} (${size})`);
        }
        if (n === 15) assert.ok(shown.length >= { desktop: 10, laptop: 10, phone: 7, small: 6 }[size], `room for most of them: ${shown.length} in lobby ${t} (${size})`);
        assert.deepEqual(shown.map((p) => p.name), shown.map((_, i) => `gold${i}`));
        for (const a of places) for (const b of places) if (a !== b) assert.ok(!overlaps(a, b), `${a.name} and ${b.name} overlap in lobby ${t} (${size})`);
      }
    }
  }
});

test('they keep clear of the sign, the elevator, the rider and what stands beside them, the desk, and the words above', () => {
  for (const size of Object.keys(SIZES)) {
    for (let t = 0; t < 7; t++) {
      const { lobby, dbg, frame } = makeLobby({ tier: t, size });
      lobby.setGold(records(15));
      const calls = frame(3.21, { riderDone: true });
      const { cx, floorY, doorH, doorW } = dbg.geometry();
      const [, , scale, where] = SIZES[size];
      const doorTop = floorY - doorH;
      const places = lobby.goldPlaces().map((p) => ({ x: p.x + 1, y: p.y + 1, w: p.w - 2, h: p.h - 2, name: p.name }));   // (their click areas have a pixel's margin)
      const keep = [
        { x: cx - doorW / 2 - 6, y: doorTop - 14, w: doorW + 16, h: doorH + 14, what: 'the elevator, its frame, display and button' },
        { x: cx - doorW / 2 - Math.round(doorH * 0.72 * 0.45) - 30, y: floorY - Math.round(doorH * 0.72) - 2, w: Math.round(doorH * 0.72 * 0.45) + 30, h: doorH, what: 'the rider and what stands beside them' },
        { x: cx + doorW / 2 + 12, y: floorY - 28, w: 36, h: 28, what: 'the desk and the receptionist' },
        { x: 0, y: 0, w: 2000, h: Math.ceil(where.top / scale), what: 'the words above the elevator' },
      ];
      if (where.sign) {   // the sign, as drawn
        const sign = calls.find((c) => c.y === doorTop - 33 && c.h === 17 && c.a === 1);
        assert.ok(sign, `the sign in lobby ${t} (${size})`);
        keep.push({ x: sign.x - 1, y: sign.y - 1, w: sign.w + 2, h: 19, what: 'the sign' });
      }
      for (const sp of dbg.spots()) if (['desk', 'bell', 'button'].includes(sp.name)) keep.push({ ...sp, what: sp.name });
      for (const p of places) for (const k of keep) assert.ok(!overlaps(p, k), `${p.name} over ${k.what} in lobby ${t} (${size}): ${JSON.stringify(p)} ${JSON.stringify(k)}`);
    }
  }
});

test('each lobby frames them in its own style; a Daily\'s label is red, an Unlimited\'s blue', () => {
  const frames = new Set();
  for (let t = 0; t < 7; t++) {
    const { lobby, frame, sandbox } = makeLobby({ tier: t });
    lobby.setGold(records(2));
    const calls = frame();
    const F = vm.runInContext('GOLD_FRAMES', sandbox)[t];
    const L = vm.runInContext('GOLD_LABEL', sandbox);
    const [a, b] = lobby.goldPlaces();
    const inside = (p) => calls.filter((c) => c.x >= p.x && c.y >= p.y && c.x + c.w <= p.x + p.w && c.y + c.h <= p.y + p.h);
    assert.ok(inside(a).some((c) => c.c === F.frame && c.w === 9 && c.h === 9), `framed in lobby ${t}`);
    assert.ok(inside(a).some((c) => c.c === L.daily), 'the newest (a Daily): red label');
    assert.ok(inside(b).some((c) => c.c === L.unlimited), 'then an Unlimited: blue label');
    frames.add(F.frame);
  }
  assert.equal(frames.size, 7, 'seven different frames');
});

test('a click on a record: it glints, and the game is told which song (the plaque: how many more)', () => {
  const told = [];
  const { lobby, frame, sounds } = makeLobby({ tier: 3, onGold: (which, what) => told.push([which, what]) });
  lobby.setGold(records(15));
  frame();
  const places = lobby.goldPlaces();
  const centre = (p) => [p.x + p.w / 2, p.y + p.h / 2];
  assert.equal(lobby.hotspotAt(...centre(places[0])), 'gold0', 'in front of the Sky Tower\'s glass');
  assert.equal(lobby.poke(...centre(places[2])), true);
  assert.equal(told[0][0], 2);
  assert.equal(told[0][1].title, 'Song 2');
  assert.ok(sounds.includes('goldTap'));
  const plaque = places.find((p) => p.name === 'goldMore');
  lobby.poke(...centre(plaque));
  assert.deepEqual(told[1], ['more', 15 - (places.length - 1)]);
});
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
