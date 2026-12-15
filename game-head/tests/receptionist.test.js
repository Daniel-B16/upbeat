/*
 * Pixel tests for the lobby receptionists and the desk bells (js/receptionist.js).
 * Run them with:   node tests/receptionist.test.js
 */
const assert = require('node:assert/strict');
const { RECEPTIONIST_LOOKS, DESK_BELLS, RECEPTIONIST_AT, drawReceptionist, drawDeskBell, butlerTray } = require('../js/receptionist.js');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`✓ ${name}`); } catch (err) { failed++; console.log(`✗ ${name}\n    ${err.message}`); }
}

// The desk stands at x = 100; its top edge is at 200.
const DESK_X = 100;
const TOP = 200;
const draw = (tier, opts = {}) => {
  const rects = [];
  drawReceptionist((x, y, w, h, color) => rects.push({ x, y, w, h, color }), { tier, cx: DESK_X + RECEPTIONIST_AT[tier], top: TOP, t: 0, ...opts });
  return rects;
};
// The finished picture, pixel by pixel (later rectangles cover earlier ones)
const pixels = (rects) => {
  const map = new Map();
  for (const r of rects) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) map.set(`${x},${y}`, r.color);
  return map;
};
const diff = (a, b) => {
  const keys = new Set([...a.keys(), ...b.keys()]);
  return [...keys].filter((k) => a.get(k) !== b.get(k));
};
const colours = (rects) => new Set(rects.map((r) => r.color));
const NAMES = ['skeleton', 'temp', 'concierge', 'Sky Tower', 'butler'];
const IDLE = [['clack', 'nod'], ['sip', 'type'], ['bowtie'], ['tap', 'ear'], ['tray']];

test('five new receptionists; the robot and the ghost stay lobby.js sprites', () => {
  assert.equal(RECEPTIONIST_LOOKS.length, 5);
  assert.equal(draw(5).length, 0);
  assert.equal(draw(6).length, 0);
});

test('each stands behind the desk: everything above its top edge, within its 32 pixels (clear of the rider, left of the elevator)', () => {
  for (let tier = 0; tier < 5; tier++) {
    for (const opts of [{}, { breathe: true }, { look: true }, { talk: true }, ...IDLE[tier].flatMap((act) => [0.1, 0.3, 0.5, 0.7, 0.9].map((k) => ({ act, k, t: k })))]) {
      for (const r of draw(tier, opts)) {
        assert.ok(r.y + r.h <= TOP, `${NAMES[tier]} ${JSON.stringify(opts)}: below the desk top at y ${r.y + r.h}`);
        assert.ok(r.x >= DESK_X - 1 && r.x + r.w <= DESK_X + 33, `${NAMES[tier]} ${JSON.stringify(opts)}: off the desk at x ${r.x}..${r.x + r.w}`);
        assert.ok(r.y >= TOP - 21, `${NAMES[tier]} ${JSON.stringify(opts)}: too tall (y ${r.y})`);
      }
    }
  }
});

test('they leave the bell\'s end of the desk free (its first 7 pixels), except for a hand resting on it', () => {
  for (let tier = 0; tier < 5; tier++) {
    const bellArea = draw(tier).filter((r) => r.x < DESK_X + 7 && r.y < TOP - 2);
    assert.equal(bellArea.length, 0, `${NAMES[tier]}: ${JSON.stringify(bellArea)}`);
  }
});

test('each has its look: the bones, the headset and mug, the red jacket and gold epaulettes, the earpiece and tablet, the silver tray', () => {
  const has = (tier, keys) => { const c = colours(draw(tier)); for (const k of keys) assert.ok(c.has(RECEPTIONIST_LOOKS[tier][k]), `${NAMES[tier]}: ${k}`); };
  has(0, ['bone', 'vest', 'glow', 'dark']);
  has(1, ['headset', 'mug', 'coffee', 'top', 'hair']);
  has(2, ['top', 'gold', 'mustache', 'bow', 'shirt']);
  has(3, ['bud', 'tablet', 'screen', 'top', 'hair']);
  has(4, ['tray', 'trayHi', 'top', 'collar', 'bow']);
});

test('blinking changes only the eyes (a few pixels, inside the head)', () => {
  for (let tier = 0; tier < 5; tier++) {
    const changed = diff(pixels(draw(tier)), pixels(draw(tier, { blink: true })));
    assert.ok(changed.length >= 2 && changed.length <= 6, `${NAMES[tier]}: ${changed.length} pixels`);
    for (const key of changed) { const [, y] = key.split(',').map(Number); assert.ok(y >= TOP - 18 && y <= TOP - 11, `${NAMES[tier]}: ${key}`); }
  }
});

test('breathing and looking up lift the head a pixel; every idle move shows', () => {
  for (let tier = 0; tier < 5; tier++) {
    const top = (o) => Math.min(...draw(tier, o).filter((r) => r.y < TOP - 9).map((r) => r.y));
    assert.equal(top({ breathe: true }), top({}) - 1, `${NAMES[tier]} breathing`);
    assert.equal(top({ look: true }), top({}) - 1, `${NAMES[tier]} looking up`);
    for (const act of IDLE[tier]) {
      const moved = [0.2, 0.4, 0.6, 0.8].some((k) => diff(pixels(draw(tier)), pixels(draw(tier, { act, k, t: k * 3 }))).length > 0);
      assert.ok(moved, `${NAMES[tier]}: ${act}`);
    }
  }
});

test('reduced motion: no idle moves, no breathing, no lifting; looking up is the eyes only', () => {
  for (let tier = 0; tier < 5; tier++) {
    const idle = pixels(draw(tier, { still: true }));
    for (const act of IDLE[tier]) for (const k of [0.3, 0.6]) assert.equal(diff(idle, pixels(draw(tier, { act, k, still: true, breathe: true }))).length, 0, `${NAMES[tier]} ${act}`);
    // (the eyes, and the butler's eyebrows with them: the face, nothing else)
    const look = diff(idle, pixels(draw(tier, { look: true, still: true })));
    assert.ok(look.length > 0 && look.length <= 12, `${NAMES[tier]}: the eyes look up (${look.length})`);
    for (const key of look) { const [, y] = key.split(',').map(Number); assert.ok(y >= TOP - 16 && y <= TOP - 12, `${NAMES[tier]}: ${key} is not on the face`); }
  }
});

test('the skeleton nods off and a cobweb appears; its jaw clacks', () => {
  const L = RECEPTIONIST_LOOKS[0];
  assert.ok(!colours(draw(0, { act: 'nod', k: 0.2 })).has(L.web), 'no web yet');
  assert.ok(colours(draw(0, { act: 'nod', k: 0.8 })).has(L.web), 'a web');
  assert.ok(!colours(draw(0, { act: 'nod', k: 0.5 })).has(L.glow), 'eyes dark while dozing');
  assert.ok(diff(pixels(draw(0)), pixels(draw(0, { act: 'clack', k: 0.1 }))).length > 0, 'jaw');
});

test('the temp glances at the ringing phone (to their right) and lifts the mug to sip', () => {
  const eyes = (o) => draw(1, o).filter((r) => r.color === RECEPTIONIST_LOOKS[1].eyes && r.w === 1).map((r) => r.x);
  assert.deepEqual(eyes({ glance: true }), eyes({}).map((x) => x + 1));
  const mugY = (o) => Math.min(...draw(1, o).filter((r) => r.color === RECEPTIONIST_LOOKS[1].mug).map((r) => r.y));
  assert.ok(mugY({ act: 'sip', k: 0.5 }) <= mugY({}) - 5, 'the mug comes up to the mouth');
});

test('the butler\'s tray is where lobby.js stands the bottle', () => {
  const tray = butlerTray(DESK_X + RECEPTIONIST_AT[4], TOP);
  const silver = draw(4).filter((r) => r.color === RECEPTIONIST_LOOKS[4].tray);
  assert.ok(silver.some((r) => r.x === tray.x && r.y === tray.y && r.w >= 7));
});

test('a desk bell on every desk: 5 wide, rusty in the Condemned Lobby, sleek in the Orbital Deck, crystal in the Spirit Realm, brass elsewhere; rung, the plunger goes down and it sparks', () => {
  assert.equal(DESK_BELLS.length, 7);
  for (let tier = 0; tier < 7; tier++) {
    const rest = []; const rung = [];
    drawDeskBell((x, y, w, h, color) => rest.push({ x, y, w, h, color }), { tier, x: 10, top: 50 });
    drawDeskBell((x, y, w, h, color) => rung.push({ x, y, w, h, color }), { tier, x: 10, top: 50, ringing: true });
    for (const r of rest) assert.ok(r.x >= 10 && r.x + r.w <= 15 && r.y >= 45 && r.y + r.h <= 50, `zone ${tier}: ${JSON.stringify(r)}`);
    assert.ok(rung.length > rest.length + 3, `zone ${tier}: sparks`);
    const knob = (rects) => Math.min(...rects.filter((r) => r.color === DESK_BELLS[tier].knob).map((r) => r.y));
    assert.equal(knob(rung), knob(rest) + 2, `zone ${tier}: the plunger pressed`);
  }
  assert.ok(DESK_BELLS[0].rust, 'rusty');
  assert.ok(DESK_BELLS[5].glow, 'sleek');
  assert.ok(DESK_BELLS[6].crystal, 'crystal');
  // the crystal bell shows on the Spirit Realm's pale wall: no dark parts, and sparks that aren't pale
  const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
  assert.ok(lum(DESK_BELLS[6].base) > 0.35 && lum(DESK_BELLS[6].spark) < 0.75, JSON.stringify(DESK_BELLS[6]));
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
