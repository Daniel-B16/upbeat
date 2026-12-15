/*
 * Tests for what the lobby receptionists say (js/talk.js).
 * Run them with:   node tests/talk.test.js
 */
const assert = require('node:assert/strict');
const { TALK, talkFits, fillTalk, talkKey, pickTalk } = require('../js/talk.js');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`✓ ${name}`); } catch (err) { failed++; console.log(`✗ ${name}\n    ${err.message}`); }
}

const WHO = ['skeleton', 'temp', 'concierge', 'Sky Tower', 'butler', 'robot', 'ghost'];
// the longest words the blanks can take
const LONG = { floor: 188, when: 'yesterday', streak: 365, next: 150, nextName: 'Penthouse Suites', dailyDone: true };
const NEW_PLAYER = { floor: null, when: 'last time', streak: 0, next: 10, nextName: 'Walk-up Offices', dailyDone: false };

test('seven receptionists, each with about 15 lines, a welcome, a renovation line and a downsizing line', () => {
  assert.equal(TALK.length, 7);
  TALK.forEach((t, i) => {
    assert.ok(t.lines.length >= 15 && t.lines.length <= 18, `${WHO[i]}: ${t.lines.length}`);
    for (const k of ['welcome', 'renovated', 'downsized']) assert.ok(Array.isArray(t[k]) && t[k].length >= 1, `${WHO[i]} ${k}`);
    assert.ok(t.who, `${WHO[i]}: a name for screen readers`);
  });
});

test('every bubble is one or two lines of at most 40 characters, even with long numbers filled in', () => {
  TALK.forEach((t, i) => {
    for (const say of [...t.lines.map((l) => l.say), t.welcome, t.renovated, t.downsized]) {
      assert.ok(say.length >= 1 && say.length <= 2, `${WHO[i]}: ${say}`);
      for (const line of fillTalk(say, LONG)) {
        assert.ok(line.length <= 40, `${WHO[i]}: "${line}" is ${line.length}`);
        assert.ok(!/[{}]/.test(line), `${WHO[i]}: a blank left in "${line}"`);
      }
    }
  });
});

test('each has lines about you (your last ride, your streak, today\'s Daily, the next upgrade) and every tip', () => {
  const tips = { connections: /songwriter|producer/i, year: /year guess/i, misses: /miss|wrong/i, swap: /swap/i, close: /close doors/i };
  TALK.forEach((t, i) => {
    const needs = new Set(t.lines.map((l) => l.needs).filter(Boolean));
    for (const n of ['ride', 'streak', 'notDone']) assert.ok(needs.has(n), `${WHO[i]}: ${n}`);
    assert.ok(needs.has('done') || i === 6, `${WHO[i]}: done`);
    assert.ok(needs.has('next') || needs.has('top'), `${WHO[i]}: the next lobby`);
    const all = t.lines.map((l) => l.say.join(' '));
    for (const [tip, re] of Object.entries(tips)) assert.ok(all.some((s) => re.test(s)), `${WHO[i]}: the ${tip} tip`);
  });
});

test('the robot speaks in capitals; the renovation lines welcome you to the new lobby', () => {
  for (const l of TALK[5].lines) for (const s of fillTalk(l.say, LONG)) assert.equal(s, s.toUpperCase());
  const names = ['Condemned Lobby', 'Walk-up Offices', 'Grand Hotel', 'Sky Tower', 'Penthouse Suites', 'ORBITAL DECK', 'Spirit Realm'];
  TALK.forEach((t, i) => assert.ok(t.renovated.join(' ').includes(names[i]), `${WHO[i]}`));
});

test('no line spoils a song, and streaks are only ever celebrated', () => {
  TALK.forEach((t, i) => {
    for (const l of t.lines) {
      const s = l.say.join(' ');
      assert.ok(!/\{(song|title|artist|album)\}/i.test(s), `${WHO[i]}: ${s}`);
      if (/streak|in a row|days running|in succession/i.test(s)) assert.equal(l.needs, 'streak', `${WHO[i]}: "${s}" is only said while a streak is going`);
      assert.ok(!/(lost|broke|broken|missed|forgot)\b.*(streak|day)/i.test(s), `${WHO[i]}: guilt in "${s}"`);
    }
  });
});

test('lines are only said when they make sense', () => {
  const said = new Set();
  for (let i = 0; i < 400; i++) {
    const pick = pickTalk(0, NEW_PLAYER, [], () => (i % 97) / 97);
    said.add(pick.say.join(' '));
  }
  for (const s of said) {
    assert.ok(!/rats were impressed|days running|Daily's done/.test(s), `a new player heard "${s}"`);
  }
  assert.ok(talkFits({ needs: 'top' }, { floor: 160, next: null }));
  assert.ok(!talkFits({ needs: 'top' }, { floor: null, next: null }));
  assert.ok(!talkFits({ needs: 'streak' }, { streak: 1 }));
});

test('no line repeats until the bank has cycled, and a new cycle never starts with the line just said', () => {
  const ctx = { ...LONG, dailyDone: false };
  for (let tier = 0; tier < 7; tier++) {
    const fitting = TALK[tier].lines.filter((l) => talkFits(l, ctx)).length;
    let recent = [];
    const seen = [];
    let seed = 1;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < fitting * 3; i++) {
      const pick = pickTalk(tier, ctx, recent, random);
      recent = pick.recent;
      seen.push(pick.key);
    }
    for (let c = 0; c < 3; c++) assert.equal(new Set(seen.slice(c * fitting, (c + 1) * fitting)).size, fitting, `${WHO[tier]} cycle ${c}`);
    for (let i = 1; i < seen.length; i++) assert.notEqual(seen[i], seen[i - 1], `${WHO[tier]}: the same line twice in a row`);
  }
});

test('the memory of recent lines is just a list of short keys (it goes in localStorage)', () => {
  const pick = pickTalk(2, LONG, []);
  assert.ok(Array.isArray(pick.recent) && pick.recent.every((k) => typeof k === 'string' && k.length < 10));
  assert.equal(JSON.stringify(JSON.parse(JSON.stringify(pick.recent))), JSON.stringify(pick.recent));
  assert.equal(talkKey(TALK[2].lines[0]), talkKey({ say: [...TALK[2].lines[0].say] }));
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
