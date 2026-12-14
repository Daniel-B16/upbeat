/*
 * Tests for the atmosphere around the songs: the time of day outside the
 * windows and the seasons (js/atmosphere.js, SEASONS and DAYTIMES in
 * js/config.js), how the building and the lobby draw them (js/elevator.js,
 * js/lobby.js, js/receptionist.js), the receptionists' seasonal lines
 * (js/talk.js), and the zones' ambience and elevator music (js/ambience.js).
 * Run them with:   node tests/atmosphere.test.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`✓ ${name}`); } catch (err) { failed++; console.log(`✗ ${name}\n    ${err.message}`); }
}
const js = (file) => fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8');

// atmosphere.js (with config.js) in a sandbox, the address's query being `search`
function loadAtmos(search = '') {
  const sandbox = { console, Math, Number, String, Array, Object, Set, Map, JSON, Date, URLSearchParams, location: { search }, setTimeout: () => 0, clearTimeout: () => {} };
  vm.createContext(sandbox);
  vm.runInContext(js('config.js'), sandbox, { filename: 'config.js' });
  vm.runInContext(js('atmosphere.js'), sandbox, { filename: 'atmosphere.js' });
  return { sandbox, get: (expr) => vm.runInContext(expr, sandbox) };
}
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min);

// ---------- the time of day and the seasons ----------
test('the time of day by the hour: morning 6–10, day 10–17, evening 17–20, night 20–6', () => {
  const { get } = loadAtmos();
  const daytimeAt = get('daytimeAt');
  const cases = [[0, 0, 'night'], [5, 59, 'night'], [6, 0, 'morning'], [9, 59, 'morning'], [10, 0, 'day'], [16, 59, 'day'], [17, 0, 'evening'], [19, 59, 'evening'], [20, 0, 'night'], [23, 59, 'night']];
  for (const [h, m, want] of cases) assert.equal(daytimeAt(at(2026, 6, 1, h, m)), want, `${h}:${m}`);
});

test('the winter holidays run from December 1 to January 1, both included, over New Year', () => {
  const { get } = loadAtmos();
  const seasonAt = get('seasonAt');
  const SEASONS = get('SEASONS');
  assert.equal(SEASONS.length, 1);
  assert.deepEqual(Object.keys(SEASONS[0]).sort(), ['from', 'key', 'name', 'to', 'turnsOn']);
  for (const [m, d] of [[12, 1], [12, 24], [12, 31], [1, 1]]) assert.equal(seasonAt(at(2026, m, d)).key, 'winter', `${m}/${d}`);
  for (const [m, d] of [[11, 30], [1, 2], [6, 15]]) assert.equal(seasonAt(at(2026, m, d)), null, `${m}/${d}`);
  assert.deepEqual([...SEASONS[0].turnsOn].sort(), ['hats', 'lights', 'lines', 'snow', 'tree']);
  // a season inside one year works too (for the next ones added)
  const spring = [{ key: 'spring', from: '03-20', to: '06-20', turnsOn: [] }];
  assert.equal(seasonAt(at(2026, 3, 20), spring).key, 'spring');
  assert.equal(seasonAt(at(2026, 6, 21), spring), null);
});

test('?time= and ?season= preview any time and season; ?season=none turns it off; anything else is ignored', () => {
  const night = loadAtmos('?time=night&season=winter').get('Atmos.now()');
  assert.equal(night.time, 'night');
  assert.equal(night.season.key, 'winter');
  assert.ok(night.on.has('snow') && night.on.has('tree'));
  const off = loadAtmos('?season=none').get('Atmos.now()');
  assert.equal(off.season, null);
  assert.equal(off.on.size, 0);
  const junk = loadAtmos('?time=teatime&season=monsoon');
  const real = junk.get('Atmos.at(new Date())');
  const now = junk.get('Atmos.now()');
  assert.equal(now.time, real.time);
  assert.equal(now.key, real.key);
  assert.notEqual(now.time, 'teatime');
});

test('watchers are told when the time or the season changes, and only then', () => {
  const { get } = loadAtmos('?time=day&season=none');
  const seen = [];
  get('Atmos').watch((s) => seen.push(s.key));
  assert.equal(get('Atmos').set('day', null), false);
  assert.equal(get('Atmos').set('evening', null), true);
  assert.equal(get('Atmos').set('evening', 'winter'), true);
  assert.deepEqual(seen, ['evening|', 'evening|winter']);
});

// ---------- the building ----------
function recordingCanvas() {
  const calls = [];
  const ctx = new Proxy({ fillStyle: '#000000', globalAlpha: 1 }, {
    get: (t, k) => {
      if (k === 'fillRect') return (x, y, w, h) => calls.push({ x, y, w, h, c: t.fillStyle, a: t.globalAlpha });
      return k in t ? t[k] : () => {};
    },
    set: (t, k, v) => { t[k] = v; return true; },
  });
  return { canvas: { width: 300, height: 200, getContext: () => ctx }, calls };
}
class FakeOffscreen {
  constructor(w, h) { this.width = w; this.height = h; }
  getContext() { return new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } }); }
}
// search: the preview (null: no atmosphere.js at all)
function makeBuilding({ search = null, reduceMotion = false, offscreen = false, width = 190, height = 150 } = {}) {
  let frame = null;
  let now = 0;
  const beat = { source: 'music', presence: 0, level: 0, bass: 0, beat: 0, bar: 0, pulse: 0, bands: new Float32Array(7), locked: false };
  let seed = 7;
  const sandbox = {
    console, Number, String, Array, Object, Set, Map, JSON, Float32Array, Uint8Array, Date, URLSearchParams,
    Math: Object.create(Math, { random: { value: () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; } } }),
    performance: { now: () => now },
    requestAnimationFrame: (fn) => { frame = fn; return 1; },
    matchMedia: () => ({ matches: reduceMotion }),
    Beat: { update: () => beat },
    location: { search: search || '' },
    setTimeout: () => 0, clearTimeout: () => {},
  };
  if (offscreen) sandbox.OffscreenCanvas = FakeOffscreen;
  vm.createContext(sandbox);
  const files = ['config.js', 'avatar.js', 'residents.js', 'spirit.js', ...(search === null ? [] : ['atmosphere.js']), 'elevator.js'];
  for (const file of files) vm.runInContext(js(file), sandbox, { filename: file });
  const { canvas, calls } = recordingCanvas();
  const elevator = vm.runInContext('createElevator', sandbox)(canvas, {});
  elevator.resize(width, height);
  const drawn = [];
  const run = (seconds) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      calls.length = 0;
      now += 1000 / 60;
      frame(now);
      if (calls.length) { drawn.length = 0; drawn.push(...calls); }
    }
  };
  const arrive = (floor) => { elevator.goTo(floor, true); for (let i = 0; i < 900 && (i < 2 || elevator.isMoving()); i++) run(1 / 60); };
  return { elevator, calls: drawn, run, arrive, sandbox };
}
const FLOORS = [3, 14, 31, 52, 77, 110, 160];   // one in each zone

test('by day with no season, the building draws exactly what it draws without atmosphere.js (every zone)', () => {
  for (const floor of FLOORS) {
    const without = makeBuilding({ search: null });
    const day = makeBuilding({ search: '?time=day&season=none' });
    without.arrive(floor); day.arrive(floor);
    without.run(0.5); day.run(0.5);
    assert.equal(JSON.stringify(day.calls), JSON.stringify(without.calls), `floor ${floor}`);
  }
});

test('morning, evening and night change only the windows\' colours (and night adds lit windows); the Penthouse, Orbital Deck and Spirit Realm stay as they are', () => {
  const colours = (calls) => new Set(calls.map((c) => c.c));
  for (const floor of FLOORS) {
    const day = makeBuilding({ search: '?time=day&season=none' });
    day.arrive(floor); day.run(0.3);
    for (const time of ['morning', 'evening', 'night']) {
      const b = makeBuilding({ search: `?time=${time}&season=none` });
      b.arrive(floor); b.run(0.3);
      const sky = vm.runInContext('SKIES', b.sandbox)[time];
      const changed = JSON.stringify(b.calls) !== JSON.stringify(day.calls);
      if (floor >= 70) assert.equal(changed, false, `floor ${floor} ${time}: unchanged`);
      else {
        assert.ok(changed, `floor ${floor} ${time}: the windows change`);
        const used = colours(b.calls);
        assert.ok([sky.high, sky.low, sky.gap].some((c) => used.has(c)), `floor ${floor} ${time}: the sky's colours`);
        if (time === 'night' && floor >= 10) assert.ok(sky.lit.some((c) => used.has(c)), `floor ${floor}: lit windows across the street`);
      }
    }
  }
});

test('winter: snow falls in the windows of the zones with a view outside (not the Orbital Deck or the Spirit Realm), and moves', () => {
  for (const floor of FLOORS) {
    const b = makeBuilding({ search: '?time=night&season=winter' });
    b.arrive(floor); b.run(0.2);
    const flakes = (calls) => calls.filter((c) => c.c === vm.runInContext('SKIES', b.sandbox).night.flake || c.c === '#dfe7ff').map((c) => `${c.x},${c.y}`).join(' ');
    const first = flakes(b.calls);
    b.run(0.6);
    const later = flakes(b.calls);
    if (floor >= 100) assert.equal(first, '', `floor ${floor}: no snow`);
    else { assert.ok(first.length > 0, `floor ${floor}: snow`); assert.notEqual(first, later, `floor ${floor}: it falls`); }
  }
});

test('the snow stays inside its windows (its live boxes), and nothing else moves outside its box', () => {
  for (const [W, H] of [[150, 110], [197, 152], [260, 200]]) {
    for (const floor of [3, 14, 31, 52, 77]) {
      const b = makeBuilding({ search: '?time=night&season=winter', offscreen: true, width: W, height: H });
      b.arrive(floor); b.run(0.2);
      const times = Array.from({ length: 400 }, (_, i) => i * 0.0731);
      const problems = b.elevator.checkLiveBoxes(times, [{}]);
      assert.equal(problems.length, 0, `${W}x${H} floor ${floor}: ${JSON.stringify(problems.slice(0, 2))}`);
    }
  }
});

test('reduced motion: the flakes hang still (part of the still picture)', () => {
  for (const floor of [3, 52]) {
    const b = makeBuilding({ search: '?time=day&season=winter', reduceMotion: true });
    b.arrive(floor); b.run(0.2);
    const white = (calls) => calls.filter((c) => c.c === '#ffffff' && c.w <= 2 && c.h <= 2).map((c) => `${c.x},${c.y}`).join(' ');
    const first = white(b.calls);
    b.run(1.5);
    assert.ok(first.length > 0, 'there is snow');
    assert.equal(white(b.calls), first, `floor ${floor}: the same flakes in the same places`);
  }
});

test('the Grand Hotel: some of its paintings are windows (gold frame, red drapes), by day too', () => {
  const b = makeBuilding({ search: '?time=day&season=none', width: 260, height: 200 });
  b.arrive(31); b.run(0.3);
  const used = new Set(b.calls.map((c) => c.c));
  assert.ok(used.has('#c6e6f6') && used.has('#b42a38'), 'a window\'s sky and drapes');
  assert.ok(used.has('#4a8a3a'), 'and still a painting or two');
});

// ---------- the lobby ----------
function makeLobby({ search = '?time=night&season=winter', reduce = false, tier = 2, size = [360, 225, 4], doorH = 56 } = {}) {
  const rec = recordingCanvas();
  rec.canvas.style = {};
  let seed = 11;
  const sandbox = { console, Math: Object.create(Math, { random: { value: () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; } } }), Number, String, Array, Object, Set, Map, JSON, Float32Array, Date, URLSearchParams, location: { search }, performance: { now: () => 0 },
    requestAnimationFrame: () => 1, setTimeout: () => 0, clearTimeout: () => {}, matchMedia: () => ({ matches: reduce }) };
  vm.createContext(sandbox);
  for (const file of ['config.js', 'avatar.js', 'spirit.js', 'atmosphere.js', 'elevator.js', 'receptionist.js', 'talk.js']) vm.runInContext(js(file), sandbox, { filename: file });
  let src = js('lobby.js');
  const anchor = '\n  return {\n    // cssWidth/cssHeight';
  assert.ok(src.includes(anchor));
  src = src.replace(anchor, `\n  globalThis.__ldbg = { set(o) { if ('time' in o) time = o.time; if ('doorPos' in o) { doorPos = o.doorPos; doorGoal = o.doorPos; } }, draw, geometry };` + anchor);
  vm.runInContext(src, sandbox, { filename: 'lobby.js' });
  const lobby = vm.runInContext('createLobby', sandbox)(rec.canvas, {});
  const dbg = vm.runInContext('__ldbg', sandbox);
  lobby.layout(size[0] * size[2], size[1] * size[2], size[2], { cx: size[0] * size[2] / 2, floorY: Math.round(size[1] * 0.75) * size[2], doorH, sign: true });
  lobby.setTier(tier);
  const frame = (t) => { dbg.set({ time: t, doorPos: 1 }); rec.calls.length = 0; dbg.draw(); return rec.calls.slice(); };
  return { lobby, frame, geo: () => dbg.geometry(), sandbox };
}

test('winter in the lobby: a tree on the floor between the elevator and the desk, under the call button, in every zone and size', () => {
  for (let tier = 0; tier < 7; tier++) {
    for (const doorH of [36, 44, 56, 70]) {
      const off = makeLobby({ search: '?time=day&season=none', tier, doorH });
      const on = makeLobby({ search: '?time=day&season=winter', tier, doorH });
      const { cx, floorY, doorW } = on.geo();
      const tree = vm.runInContext('TREES', on.sandbox)[tier];
      const calls = on.frame(3.2);
      const near = (c) => c.x >= cx + doorW / 2 + 4 && c.x < cx + doorW / 2 + 14 && c.y >= floorY - 16 && c.y < floorY && c.w <= 9;   // (not the desk's top)
      const leaves = calls.filter((c) => (c.c === tree.leaf || c.c === tree.leafHi) && near(c));
      assert.ok(leaves.length > 4, `zone ${tier} doors ${doorH}: the tree`);
      for (const c of leaves) {
        assert.ok(c.x >= cx + doorW / 2 + 4 && c.x + c.w <= cx + doorW / 2 + 13, `zone ${tier}: between the door frame and the desk (${c.x})`);
        assert.ok(c.y + c.h <= floorY && c.y > floorY - doorH / 2 + 4, `zone ${tier} doors ${doorH}: on the floor, under the call button (${c.y})`);
      }
      const before = off.frame(3.2).filter((c) => (c.c === tree.leaf || c.c === tree.leafHi) && near(c));
      assert.ok(before.length <= 1, `zone ${tier}: no tree out of season (${JSON.stringify(before)})`);
    }
  }
});

test('winter in the lobby: lights round the door frame and along the desk, twinkling (steady with reduced motion)', () => {
  for (let tier = 0; tier < 7; tier++) {
    const on = makeLobby({ tier });
    const { cx, floorY, doorW, doorH } = on.geo();
    const LIGHTS = vm.runInContext('LIGHTS', on.sandbox);
    const colors = LIGHTS.zone[tier] || LIGHTS.colors;
    const { cx: gx, floorY: gy, doorW: gw, doorH: gh } = on.geo();
    const spots = new Set([...on.sandbox.framePoints(gx - gw / 2, gy - gh, gw, gh), ...on.sandbox.deskPoints(gx + gw / 2 + 14, gy)].map(([x, y]) => `${x},${y}`));
    const bulbs = (calls) => calls.filter((c) => c.w === 1 && c.h === 1 && spots.has(`${c.x},${c.y}`) && (colors.includes(c.c) || c.c === LIGHTS.dead || colors.some((k) => c.c === on.sandbox.shadeColor(k, 0.5) || c.c === on.sandbox.shadeColor(k, 0.35))));
    const frames = [0.3, 1.7, 2.9, 4.4, 6.1].map((t) => bulbs(on.frame(t)));
    const x0 = cx - doorW / 2;
    const onFrame = frames[0].filter((c) => (c.x === x0 - 2 || c.x === x0 + doorW + 1) && c.y >= floorY - doorH - 2 && c.y < floorY);
    assert.ok(onFrame.length >= 10, `zone ${tier}: bulbs up both sides of the frame (${onFrame.length})`);
    assert.ok(frames[0].some((c) => c.y === floorY - 11 || c.y === floorY - 10), `zone ${tier}: and along the desk`);
    const twinkles = [0.3, 1.7, 2.9, 4.4, 6.1, 7.7, 9.2].map((t) => bulbs(on.frame(t)).map((c) => `${c.x},${c.y},${c.c}`).join(' '));
    assert.ok(new Set(twinkles).size > 1, `zone ${tier}: they twinkle`);
    const still = makeLobby({ tier, reduce: true });
    const steady = [0.3, 1.7, 2.9, 4.4].map((t) => bulbs(still.frame(t)).map((c) => `${c.x},${c.y},${c.c}`).join(' '));
    assert.equal(new Set(steady).size, 1, `zone ${tier}: steady with reduced motion`);
  }
});

test('winter in the lobby: a hat on every receptionist, the robot\'s antenna through its top; the speech bubble moves up to clear it', () => {
  for (let tier = 0; tier < 7; tier++) {
    const on = makeLobby({ tier, search: '?time=day&season=winter' });
    const off = makeLobby({ tier, search: '?time=day&season=none' });
    const hat = vm.runInContext('HATS', on.sandbox)[tier];
    const calls = on.frame(2.2);
    assert.ok(calls.some((c) => c.c === hat.knit) && calls.some((c) => c.c === hat.cuff), `zone ${tier}: the hat`);
    assert.equal(off.lobby.receptionistAt().y - on.lobby.receptionistAt().y, vm.runInContext('HAT_RISE', on.sandbox), `zone ${tier}: the bubble clears the hat`);
  }
});

test('a hat changes only the rows from four above the head to the head\'s second row', () => {
  const R = require('../js/receptionist.js');
  const sandbox = { Math, Number };
  vm.createContext(sandbox);
  vm.runInContext(js('atmosphere.js').replace(/const Atmos = [\s\S]*?\n}\)\(\);\n/, ''), sandbox);
  global.drawHat = vm.runInContext('drawHat', sandbox);
  for (let tier = 0; tier <= 4; tier++) {
    const draw = (hat) => { const m = new Map(); R.drawReceptionist((x, y, w, h, c) => { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) m.set(`${xx},${yy}`, c); }, { tier, cx: 50, top: 100, hat }); return m; };
    const a = draw(false);
    const b = draw(true);
    const headTop = 100 - 17;
    for (const k of new Set([...a.keys(), ...b.keys()])) {
      if (a.get(k) === b.get(k)) continue;
      const y = +k.split(',')[1];
      assert.ok(y >= headTop - 4 && y <= headTop + 1, `zone ${tier}: only the hat's rows (${k})`);
    }
  }
  delete global.drawHat;
});

test('out of season the lobby draws exactly what it drew before (by day)', () => {
  // no atmosphere.js at all, against it loaded by day with no season
  for (let tier = 0; tier < 7; tier++) {
    const on = makeLobby({ tier, search: '?time=day&season=none' });
    const rec = recordingCanvas();
    rec.canvas.style = {};
    let seed = 11;
    const sandbox = { console, Math: Object.create(Math, { random: { value: () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; } } }), Number, String, Array, Object, Set, Map, JSON, Float32Array, performance: { now: () => 0 }, requestAnimationFrame: () => 1, setTimeout: () => 0, clearTimeout: () => {}, matchMedia: () => ({ matches: false }) };
    vm.createContext(sandbox);
    for (const file of ['config.js', 'avatar.js', 'spirit.js', 'elevator.js', 'receptionist.js', 'talk.js']) vm.runInContext(js(file), sandbox, { filename: file });
    const src = js('lobby.js').replace('\n  return {\n    // cssWidth/cssHeight', `\n  globalThis.__ldbg = { set(o) { if ('time' in o) time = o.time; if ('doorPos' in o) { doorPos = o.doorPos; doorGoal = o.doorPos; } }, draw };\n  return {\n    // cssWidth/cssHeight`);
    vm.runInContext(src, sandbox, { filename: 'lobby.js' });
    const plain = vm.runInContext('createLobby', sandbox)(rec.canvas, {});
    plain.layout(1440, 900, 4, { cx: 720, floorY: Math.round(225 * 0.75) * 4, doorH: 56, sign: true });
    plain.setTier(tier);
    const dbg = vm.runInContext('__ldbg', sandbox);
    for (const t of [0.4, 3.3, 7.9]) {
      dbg.set({ time: t, doorPos: 1 }); rec.calls.length = 0; dbg.draw();
      assert.equal(JSON.stringify(on.frame(t)), JSON.stringify(rec.calls), `zone ${tier} at ${t}`);
    }
  }
});

// ---------- the receptionists' seasonal lines ----------
const T = require('../js/talk.js');
test('each receptionist has a few winter lines, each bubble line within 40 characters; the robot in capitals', () => {
  assert.equal(T.SEASON_TALK.winter.length, 7);
  T.SEASON_TALK.winter.forEach((lines, tier) => {
    assert.ok(lines.length >= 3, `zone ${tier}`);
    for (const say of lines) {
      assert.ok(say.length === 2, `zone ${tier}: two bubble lines`);
      for (const l of say) assert.ok(l.length <= 40, `zone ${tier}: "${l}" is ${l.length}`);
      if (tier === 5) for (const l of say) assert.equal(l, l.toUpperCase());
    }
  });
});

test('in season, the seasonal lines come up (each before the bank repeats); out of season, never', () => {
  const ctx = { floor: 12, streak: 0, dailyDone: false, next: 25, nextName: 'Grand Hotel', when: 'today' };
  for (let tier = 0; tier < 7; tier++) {
    const winter = new Set(T.SEASON_TALK.winter[tier].map((s) => s.join('|')));
    let recent = [];
    let seed = 3;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const said = [];
    for (let i = 0; i < 12; i++) { const p = T.pickTalk(tier, { ...ctx, season: 'winter' }, recent, random); recent = p.recent; said.push(p.say.join('|')); }
    const heard = said.filter((s) => winter.has(s));
    assert.ok(heard.length >= 3, `zone ${tier}: winter lines heard in 12 rings (${heard.length})`);
    recent = [];
    for (let i = 0; i < 30; i++) { const p = T.pickTalk(tier, ctx, recent, random); recent = p.recent; assert.ok(!winter.has(p.say.join('|')), `zone ${tier}: not out of season`); }
  }
});

// ---------- the ambience and the elevator music ----------
const { AMBIENCE, DUCK_FOR, Ambience } = require('../js/ambience.js');
const P = Ambience.parts;
test('every zone has its bed (two loops that drift apart: the mix repeats only after minutes) and its own tune', () => {
  assert.equal(P.BEDS.length, 7);
  assert.equal(P.TUNES.length, 7);
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  P.BEDS.forEach((bed, tier) => {
    assert.notEqual(bed.bed, bed.events, `zone ${tier}`);
    const lcm = (bed.bed * bed.events) / gcd(bed.bed, bed.events);
    assert.ok(lcm >= 200, `zone ${tier}: repeats after ${lcm} s`);
  });
  assert.equal(new Set(P.TUNES.map((t) => t.style)).size, 7, 'a different style in each zone');
});

test('each tune runs 30 to 60 seconds before it repeats', () => {
  P.TUNES.forEach((t, tier) => {
    const len = P.tuneLength(t);
    assert.ok(len >= 30 && len <= 60, `zone ${tier}: ${len.toFixed(1)} s`);
  });
});

test('the melodies keep to the key: scale notes, chord notes on each bar\'s first beat, a long last note', () => {
  P.TUNES.forEach((t, tier) => {
    const { melody, chordAt } = P.composeTune(t);
    assert.ok(melody.length >= 30, `zone ${tier}: ${melody.length} notes`);
    const scale = P.SCALES[t.scale];
    for (const [m, beat] of melody) {
      const bar = Math.floor(beat / t.beats);
      const [root, kind] = chordAt(bar);
      const chordPcs = P.CHORDS[kind].map((s) => (t.key + root + s) % 12);
      const inScale = scale.includes(((m - t.key) % 12 + 12) % 12);
      assert.ok(inScale || chordPcs.includes(m % 12), `zone ${tier}: note ${m} at beat ${beat}`);
      if (beat % t.beats === 0) assert.ok(chordPcs.includes(m % 12), `zone ${tier}: a chord note at bar ${bar}'s start (${m})`);
    }
    const last = melody[melody.length - 1];
    assert.equal(last[2], t.beats, `zone ${tier}: a whole bar`);
    assert.ok(Math.min(...melody.map((n) => n[0])) >= t.range[0] && Math.max(...melody.map((n) => n[0])) <= t.range[1], `zone ${tier}: in range`);
  });
});

test('the levels: the music well under the lobby\'s own sounds, the beds under the music, the duck a little dip', () => {
  assert.ok(AMBIENCE.musicDb <= -40 && AMBIENCE.musicDb >= -50);
  assert.ok(AMBIENCE.bedDb <= AMBIENCE.musicDb - 10);
  assert.ok(AMBIENCE.duckDb < 0 && AMBIENCE.duckDb >= -9);
  assert.ok(AMBIENCE.fade >= 0.8 && AMBIENCE.fade <= 1.2, 'fades of about a second');
  for (const name of ['voice', 'bell', 'ding']) assert.ok(DUCK_FOR[name] > 0);
});

test('Settings has an Elevator music switch (on to start with); the scripts load in order', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /<p class="set-name">Elevator music<\/p>\s*<button class="btn btn-small" id="liftMusicBtn" type="button" aria-pressed="true">On<\/button>/);
  const order = [...html.matchAll(/<script src="js\/([a-z-]+)\.js"><\/script>/g)].map((m) => m[1]);
  assert.ok(order.indexOf('ambience') > order.indexOf('sound') && order.indexOf('ambience') < order.indexOf('game'));
  assert.ok(order.indexOf('atmosphere') < order.indexOf('elevator') && order.indexOf('atmosphere') > order.indexOf('config'));
  const game = js('game.js');
  assert.match(game, /store\.get\('elevatorMusic', true\)/);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
