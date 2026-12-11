/*
 * Tests for the Ascension: a perfect song's rare moment before the doors close
 * (js/elevator.js ascend(), the echo in js/mixer.js, the harp and choir in
 * js/sound.js). The look itself is checked in a real browser (frame strips:
 * see tools/README.md); here, its timing and states, reduced motion, a skip,
 * the echo's wiring and levels, and silence at effects volume 0.
 * Run them with:   node tests/ascension.test.js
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
const js = (file) => fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8');

// ---------- the building ----------
function fakeCanvas() {
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  return { width: 300, height: 200, getContext: () => ctx };
}
function makeElevator({ reduceMotion = false } = {}) {
  let frame = null;
  let now = 0;
  const sandbox = {
    console, Math, Number, String, Array, Object, Set, Map, JSON,
    performance: { now: () => now },
    requestAnimationFrame: (fn) => { frame = fn; return 1; },
    matchMedia: () => ({ matches: reduceMotion }),
  };
  vm.createContext(sandbox);
  for (const file of ['config.js', 'avatar.js', 'spirit.js', 'elevator.js']) vm.runInContext(js(file), sandbox, { filename: file });
  const elevator = vm.runInContext('createElevator', sandbox)(fakeCanvas(), {});
  elevator.resize(300, 200);
  const run = (seconds) => { for (let i = 0; i < Math.round(seconds * 60); i++) { now += 1000 / 60; frame(now); } };
  return { elevator, run };
}
// Ride up to `floor` and stand there, doors open
function standAt(e, floor) {
  e.elevator.goTo(floor, true);
  e.run(8);
}

test('it lasts about three seconds: a freeze (nothing moves), then the flash, the halo and the dance', () => {
  const e = makeElevator();
  const { elevator, run } = e;
  standAt(e, 12);
  const A = elevator.ASCEND;
  assert.ok(A.length >= 2.8 && A.length <= 3.6, `${A.length} s`);
  assert.equal(A.freeze, 0.15);
  assert.equal(elevator.ascend(), A.length);
  const t0 = elevator.spiritState().time;
  run(0.1);
  let s = elevator.ascendState();
  assert.equal(s.lit, false, 'still frozen');
  assert.equal(elevator.spiritState().time, t0, 'nothing moved during the freeze');
  run(0.1);
  s = elevator.ascendState();
  assert.equal(s.lit, true);
  assert.equal(s.halo, true);
  assert.equal(s.reaction, 'celebrate');
  assert.equal(s.spirit, false, 'below the Spirit Realm: a glimpse of it');
  assert.ok(elevator.spiritState().time > t0, 'and then everything moves again');
  run(A.length);
  assert.equal(elevator.ascendState().on, false, 'over by itself');
  assert.equal(elevator.ascendState().halo, true, 'the halo stays until the car sets off');
});

test('the glimpse spreads out from the car with a dithered edge, holds, then lifts away upward', () => {
  const e = makeElevator();
  standAt(e, 3);
  e.elevator.ascend();
  const spans = [];
  for (let i = 0; i < 205; i++) { e.run(1 / 60); spans.push({ t: e.elevator.ascendState().t, span: e.elevator.ascendState().span, env: e.elevator.ascendState().envelope }); }
  const car = e.elevator.carMiddle();
  const spreading = spans.filter((x) => x.span && x.span.from > -Infinity && x.t < 0.5);
  assert.ok(spreading.length > 5);
  assert.ok(spreading.every((x) => x.span.from <= car + 1 && x.span.to >= car - 1), 'always around the car');
  for (let i = 1; i < spreading.length; i++) assert.ok(spreading[i].span.to - spreading[i].span.from >= spreading[i - 1].span.to - spreading[i - 1].span.from, 'growing');
  assert.ok(spreading.every((x) => x.span.from % 2 === 0 && x.span.to % 2 === 0), 'in steps of 2 pixels');
  const held = spans.filter((x) => x.t > 1 && x.t < 2.5);
  assert.ok(held.every((x) => x.env === 1));
  const lifting = spans.filter((x) => x.span && x.span.from === -Infinity);
  assert.ok(lifting.length > 5, 'then it lifts away');
  for (let i = 1; i < lifting.length; i++) assert.ok(lifting[i].span.to <= lifting[i - 1].span.to, 'upward');
});

test('in the Spirit Realm it grows brighter instead: the record sun spins faster', () => {
  const e = makeElevator();
  standAt(e, 160);
  e.elevator.ascend();
  e.run(0.3);
  const s = e.elevator.ascendState();
  assert.equal(s.spirit, true);
  assert.equal(s.span, null, 'no glimpse: already there');
  e.run(3);
  const extra = e.elevator.ascendState().sunExtra;
  assert.ok(extra > 0.8, `the sun's extra turn: ${extra} (normally a third of a turn in that time)`);
});

test('firefly notes rise up the beam; the climb after it gets a light trail, and the halo goes', () => {
  const e = makeElevator();
  standAt(e, 3);
  e.elevator.ascend();
  e.run(1);
  assert.ok(e.elevator.ascendState().notes > 5, 'notes rising');
  e.run(2.5);
  assert.equal(e.elevator.ascendState().trail, true, 'waiting for the climb');
  e.elevator.closeDoors(() => e.elevator.goTo(40));
  e.run(0.6);
  e.elevator.openDoors();
  e.run(0.3);
  const s = e.elevator.ascendState();
  assert.equal(s.halo, false);
  assert.ok(s.sparks > 3, `sparkles behind the car: ${s.sparks}`);
  e.run(4);
  assert.equal(e.elevator.ascendState().trail, false, 'just the first part of the climb');
  assert.equal(e.elevator.ascendState().sparks, 0);
});

test('a skip: everything fades out at once (in about a tenth of a second); the halo stays', () => {
  const e = makeElevator();
  standAt(e, 3);
  e.elevator.ascend();
  e.run(1);
  e.elevator.ascendSkip();
  assert.equal(e.elevator.ascendState().skipped, true);
  e.run(0.06);
  assert.ok(e.elevator.ascendState().envelope < 0.6 && e.elevator.ascendState().envelope > 0);
  e.run(0.1);
  assert.equal(e.elevator.ascendState().on, false);
  assert.equal(e.elevator.ascendState().notes, 0);
  assert.equal(e.elevator.ascendState().halo, true);
  // skipped during the freeze: lit at once, then gone
  const f = makeElevator();
  standAt(f, 3);
  f.elevator.ascend();
  f.run(0.05);
  f.elevator.ascendSkip();
  f.run(0.2);
  assert.equal(f.elevator.ascendState().on, false);
  assert.equal(f.elevator.ascendState().halo, true);
});

test('reduced motion: no freeze, wipe, rising notes or trail; the realm\'s colours fade in and out; the halo shows', () => {
  const e = makeElevator({ reduceMotion: true });
  standAt(e, 3);
  e.elevator.ascend();
  let s = e.elevator.ascendState();
  assert.equal(s.lit, true, 'no freeze');
  assert.equal(s.halo, true);
  assert.equal(s.trail, false, 'no trail on the climb');
  e.run(0.2);
  s = e.elevator.ascendState();
  assert.equal(s.span, null, 'no wipe');
  assert.ok(s.envelope > 0.3 && s.envelope < 0.7, `fading in: ${s.envelope}`);
  e.run(1);
  assert.equal(e.elevator.ascendState().envelope, 1);
  assert.equal(e.elevator.ascendState().notes, 0, 'no notes rising');
  e.run(3);
  assert.equal(e.elevator.ascendState().on, false);
});

test('a new ride clears it all', () => {
  const e = makeElevator();
  standAt(e, 3);
  e.elevator.ascend();
  e.run(1);
  e.elevator.reset();
  const s = e.elevator.ascendState();
  assert.deepEqual([s.on, s.halo, s.trail, s.notes, s.sunExtra], [false, false, false, 0, 0]);
});

// ---------- the echo ----------
// A Web Audio stand-in: every node remembers what it's connected to, every
// AudioParam its value as of `currentTime`, following its ramps.
function fakeAudio() {
  const nodes = [];
  const ctx = { currentTime: 0, sampleRate: 48000, state: 'running', destination: { kind: 'destination', connect() {} }, resume: () => Promise.resolve() };
  const param = (v) => {
    const p = { events: [{ t: 0, v, ramp: null }], set value(x) { this.events = [{ t: ctx.currentTime, v: x, ramp: null }]; } };
    Object.defineProperty(p, 'value', {
      get() {   // where it is now, following its ramps
        const now = ctx.currentTime;
        let cur = p.events[0].v;
        for (let i = 1; i < p.events.length; i++) {
          const e = p.events[i];
          if (e.t <= now) { cur = e.v; continue; }
          if (e.ramp) { const prev = p.events[i - 1]; cur = prev.v + (e.v - prev.v) * ((now - prev.t) / (e.t - prev.t)); }
          break;
        }
        return cur;
      },
      set(x) { p.events = [{ t: ctx.currentTime, v: x, ramp: null }]; },
    });
    p.cancelScheduledValues = (t) => { p.events = p.events.filter((e, i) => i === 0 || e.t < t); };
    p.cancelAndHoldAtTime = (t) => { const v = p.value; p.events = p.events.filter((e, i) => i === 0 || e.t < t); p.events.push({ t, v, ramp: null }); };
    p.setValueAtTime = (x, t) => { p.events.push({ t, v: x, ramp: null }); };
    p.linearRampToValueAtTime = (x, t) => { p.events.push({ t, v: x, ramp: 'linear' }); };
    p.exponentialRampToValueAtTime = (x, t) => { p.events.push({ t, v: x, ramp: 'exp' }); };
    p.setTargetAtTime = () => {};
    p.setValueCurveAtTime = () => {};
    return p;
  };
  const make = (kind, params = {}) => {
    const n = { kind, outs: [], ...params, connect(to) { n.outs.push(to); return to; }, disconnect() { n.outs = []; } };
    nodes.push(n);
    return n;
  };
  Object.assign(ctx, {
    createGain: () => make('gain', { gain: param(1) }),
    createDynamicsCompressor: () => make('compressor', { threshold: param(0), knee: param(0), ratio: param(1), attack: param(0), release: param(0) }),
    createAnalyser: () => make('analyser', { fftSize: 2048, getFloatTimeDomainData() {} }),
    createBiquadFilter: () => make('filter', { type: 'lowpass', frequency: param(350), Q: param(1) }),
    createDelay: (max) => make('delay', { max, delayTime: param(0) }),
    createStereoPanner: () => make('panner', { pan: param(0) }),
    createMediaElementSource: () => make('element'),
  });
  return { ctx, nodes };
}
function makeMixer() {
  const audio = fakeAudio();
  const timers = [];
  const sandbox = {
    console, Math, Number, Object, Array, Float32Array, JSON,
    window: { AudioContext: function () { return audio.ctx; } },
    navigator: {},
    performance: { now: () => audio.ctx.currentTime * 1000 },
    setTimeout: (fn, ms) => { timers.push({ fn, at: audio.ctx.currentTime + ms / 1000 }); return timers.length; },
    clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].fn = null; },
    setInterval: () => 0, clearInterval: () => {},
  };
  vm.createContext(sandbox);
  vm.runInContext(`${js('mixer.js')}\nthis.Mixer = Mixer; this.MIX = MIX;`, sandbox, { filename: 'mixer.js' });
  const { Mixer, MIX } = sandbox;
  Mixer.attachMusic({ volume: 1 });
  Mixer.startSong();
  const at = (t) => {   // move the clock on, running timers that come due
    audio.ctx.currentTime = t;
    for (const tm of timers) if (tm.fn && tm.at <= t) { const fn = tm.fn; tm.fn = null; fn(); }
  };
  return { Mixer, MIX, audio, at };
}

test('the echo: a send off the music (after its fade), bouncing left and right, back in before the muffle', () => {
  const { audio } = makeMixer();
  const delays = audio.nodes.filter((n) => n.kind === 'delay');
  assert.equal(delays.length, 2, 'two delays (left and right)');
  const panners = audio.nodes.filter((n) => n.kind === 'panner');
  assert.deepEqual(panners.map((p) => Math.sign(p.pan.value)), [-1, 1]);
  const muffle = audio.nodes.find((n) => n.kind === 'filter' && n.type === 'lowpass' && n.frequency.value > 10000);
  const into = (target) => audio.nodes.filter((n) => n.outs.includes(target));
  const intoMuffle = into(muffle);
  assert.equal(intoMuffle.length, 2, 'the music and the echo both go into the muffle');
  // each delay feeds the other (through its filters and feedback gain)
  const reaches = (from, to, seen = new Set()) => from === to || (!seen.has(from) && (seen.add(from), (from.outs || []).some((n) => reaches(n, to, seen))));
  assert.ok(delays[0].outs.length && reaches(delays[0].outs[0], delays[1]) && reaches(delays[1].outs[0], delays[0]), 'a ping-pong loop');
});

test('echo on: in on the beat (three quarters of one apart), the repeats thinning as they go; the music dips a little', () => {
  const { Mixer, MIX, audio, at } = makeMixer();
  at(5);
  assert.equal(Mixer.levels().echo.send, 0, 'off until the Ascension');
  assert.equal(Mixer.levels().dry, 1);
  assert.equal(Mixer.echo(true, { beat: 0.5 }), true);
  assert.equal(Mixer.echoing(), true);
  at(5 + MIX.echo.fadeIn + 0.01);
  assert.equal(Mixer.levels().echo.send, MIX.echo.send);
  assert.equal(Mixer.levels().echo.time, 0.375, 'three quarters of a 0.5 s beat');
  at(5.5);
  assert.ok(Math.abs(Mixer.levels().dry - 10 ** (MIX.echo.duckDb / 20)) < 1e-6);
  const hp = audio.nodes.filter((n) => n.kind === 'filter' && n.type === 'highpass');
  assert.equal(hp.length, 2);
  assert.ok(hp.every((f) => f.frequency.events.some((e) => e.ramp === 'exp' && e.v === MIX.echo.highpassTo)), 'the highpass rises');
  // no beat: the default spacing
  Mixer.echo(true, { beat: null });
  assert.equal(Mixer.levels().echo.time, MIX.echo.time);
});

test('echo off: mixed back out over the doors closing (the tail rings on); cut: silent at once, then set up again', () => {
  const { Mixer, MIX, at } = makeMixer();
  at(5);
  Mixer.echo(true, { beat: 0.5 });
  at(8);
  Mixer.echo(false);
  assert.equal(Mixer.echoing(), false);
  at(8 + MIX.echo.fadeOut / 2);
  assert.ok(Mixer.levels().echo.send > 0.1 && Mixer.levels().echo.send < 0.9, 'fading out');
  assert.equal(Mixer.levels().echo.wet, MIX.echo.wet, 'the tail still comes back');
  at(8 + MIX.echo.fadeOut + 0.01);
  assert.equal(Mixer.levels().echo.send, 0);
  assert.equal(Mixer.levels().dry, 1);
  // a skip: everything to silence in 25 ms, the loop emptied
  Mixer.echo(true, { beat: 0.5 });
  at(9);
  Mixer.echo(false, { cut: true });
  at(9 + MIX.echo.cut + 0.001);
  const l = Mixer.levels();
  assert.deepEqual([l.echo.send, l.echo.wet, l.echo.feedback, l.dry], [0, 0, 0, 1]);
  at(11);
  assert.deepEqual([Mixer.levels().echo.wet, Mixer.levels().echo.feedback], [MIX.echo.wet, MIX.echo.feedback], 'ready for next time');
});

test('a new song cuts any echo tail that\'s left', () => {
  const { Mixer, at } = makeMixer();
  at(5);
  Mixer.echo(true, { beat: 0.5 });
  at(7);
  Mixer.echo(false);
  at(7.5);
  Mixer.startSong();
  at(7.6);
  assert.deepEqual([Mixer.levels().echo.send, Mixer.levels().echo.wet], [0, 0]);
});

test('without Web Audio there is no echo, and asking for one does nothing', () => {
  const sandbox = { console, Math, Number, Object, Array, Float32Array, window: {}, navigator: {}, performance: { now: () => 0 }, setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {} };
  vm.createContext(sandbox);
  vm.runInContext(`${js('mixer.js')}\nthis.Mixer = Mixer;`, sandbox);
  sandbox.Mixer.attachMusic({ volume: 1 });
  assert.equal(sandbox.Mixer.echo(true), false);
  assert.equal(sandbox.Mixer.echo(false, { cut: true }), false);
});

// ---------- the harp and the choir ----------
function makeSfx(effects = 0.7) {
  const audio = fakeAudio();
  const oscs = [];
  audio.ctx.createOscillator = () => {
    const o = { kind: 'osc', type: 'sine', outs: [], frequency: { setValueAtTime(v) { o.freq = v; }, exponentialRampToValueAtTime() {} }, connect(n) { o.outs.push(n); return n; }, start(t) { o.start = t; }, stop(t) { o.stop = t; }, disconnect() {} };
    oscs.push(o);
    return o;
  };
  audio.ctx.createBuffer = (c, n) => ({ getChannelData: () => new Float32Array(n) });
  audio.ctx.createBufferSource = () => ({ connect: (n) => n, start() {}, stop() {}, set onended(fn) {} });
  const fx = { kind: 'effects', connect() {} };
  const sandbox = { console, Math, Number, Array, Object, Set, Map, Float32Array, performance: { now: () => 0 }, setTimeout: (fn) => fn(),
    Mixer: { unlock: () => audio.ctx, effectsVolume: () => effects, effectsInput: () => fx } };
  vm.createContext(sandbox);
  vm.runInContext(`${js('sound.js')}\nthis.Sfx = Sfx;`, sandbox, { filename: 'sound.js' });
  sandbox.Sfx.init();
  return { Sfx: sandbox.Sfx, oscs, audio, fx };
}

test('the Ascension\'s sound: a harp sweeping up and a soft choir chord, through a gain of its own into the effects', () => {
  const { Sfx, oscs, audio, fx } = makeSfx();
  Sfx.ascension({ at: 0.15 });
  assert.ok(oscs.length > 25, `${oscs.length} notes`);
  assert.ok(oscs.every((o) => o.start >= 0.15), 'it starts with the flash');
  const bus = audio.nodes.find((n) => n.kind === 'gain' && n.outs.includes(fx));
  assert.ok(bus, 'its own gain, into the effects channel');
  const harp = oscs.filter((o) => o.type === 'triangle' && Math.abs(o.stop - o.start - 1.15) < 0.01);
  const starts = harp.map((o) => o.start);
  assert.ok(harp.length >= 10, 'a harp sweep');
  for (let i = 1; i < harp.length; i++) assert.ok(harp[i].freq > harp[i - 1].freq && starts[i] > starts[i - 1], 'rising, note after note');
  const end = Math.max(...oscs.map((o) => o.stop));
  assert.ok(end > 2.5 && end < 3.6, `about the Ascension's length: ${end}`);
});

test('skipped: it fades out fast (no click); at effects volume 0 it\'s silent; the old fanfare is still there for the results', () => {
  const { Sfx, oscs, audio, fx } = makeSfx();
  Sfx.ascension();
  const bus = audio.nodes.find((n) => n.kind === 'gain' && n.outs.includes(fx));
  audio.ctx.currentTime = 1;
  Sfx.ascensionStop();
  assert.ok(bus.gain.events.some((e) => e.ramp === 'linear' && e.v === 0 && e.t <= 1.1), 'a quick fade');
  assert.ok(oscs.length > 0);
  const quiet = makeSfx(0);
  quiet.Sfx.ascension();
  assert.equal(quiet.oscs.length, 0, 'silent');
  assert.equal(typeof Sfx.fanfare, 'function');
});

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
