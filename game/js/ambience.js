/*
 * ambience.js — sound around the songs: each zone's background sound, and
 * the elevator music in the lobby.
 *
 * ZONE AMBIENCE: a very quiet bed of sound in the lobby, on the loading
 * screen and in the lobby a ride ends in (never under a song or the recap):
 *   Condemned Lobby – water dripping, a buzzing bulb
 *   Walk-up Offices – the air conditioning's hum, distant typing
 *   Grand Hotel     – a murmuring lobby, the odd clink of glasses
 *   Sky Tower       – wind against the glass
 *   Penthouse       – a distant city
 *   Orbital Deck    – a space station's hum, soft beeps
 *   Spirit Realm    – a soft, airy choir
 * Each is two loops of different lengths (a steady bed and its events), so the
 * mix only repeats after minutes.
 *
 * ELEVATOR MUSIC: a soft chiptune loop in the lobby (the title lobby and the
 * one a ride ends in), different in each zone, each 34 to 54 seconds before it
 * repeats: a slightly out-of-tune music box, soft-rock muzak, lounge piano,
 * smooth jazz, a lounge groove, synth arpeggios, a harp over a pad. The
 * melodies are made up here (no real song). It ducks a little while the
 * receptionist talks or the zone's surprise plays, can be switched off in
 * Settings, and fades out as a ride starts.
 *
 * Both go through the effects channel (so its slider sets their volume, and
 * at 0 they stop altogether). Nothing is built per frame: each zone's sound is
 * made once, in the background (an OfflineAudioContext), into a few seconds
 * of audio that loop seamlessly; playing it is a looping buffer, which costs
 * next to nothing. The last few zones' sounds are kept.
 *
 *   Ambience.scene({ bed, music })   which zone's bed and music should play now (null: none)
 *   Ambience.setMusicOn(on)          the Settings switch
 *   Ambience.refresh()               after sound unlocks or the effects volume changes
 *   Ambience.duck(name)              a lobby sound is playing (the music dips)
 */

const AMBIENCE = {
  rate: 22050,       // samples a second they're made at (plenty for soft sounds)
  fade: 1,           // seconds: fading in, out, and across from one zone to the next
  // How loud, at the effects channel's input (before its slider): the beds'
  // steady part (RMS, as heard: see heardRms) and their events (peak), and
  // the music (RMS, as heard). The lobby's own sounds (a surprise, the
  // receptionist, the bell, the ding) peak about 8 dB over the music, and
  // the beds are another 10 dB under it.
  bedDb: -54,
  eventsPeakDb: -34,
  musicDb: -43.5,
  duckDb: -6,        // the music under a receptionist's line or a zone's surprise…
  duckIn: 0.12,      // …dipping this fast (seconds)…
  duckOut: 0.9,      // …and coming back this slowly once it's over
  keep: 4,           // zones' sounds kept ready (each a few MB)
  musicWait: 1500,   // ms a tune not made yet waits before it's made (the lobby's arrival first)
};

// How long each lobby sound holds the music down (seconds); anything else 3.
const DUCK_FOR = { voice: 0.5, bell: 1.1, goldTap: 0.8, ding: 1.4, doorOpen: 1, doorClose: 1 };

const Ambience = (() => {
  // ---------- the building blocks ----------
  function random(seed) {
    let a = (Math.floor(seed) * 2654435761 + 1013904223) >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // Noise, white, pink or brown, `seconds` long.
  function noiseOf(c, seconds, color, rnd) {
    const n = Math.ceil(seconds * c.sampleRate);
    const buffer = c.createBuffer(1, n, c.sampleRate);
    const d = buffer.getChannelData(0);
    let b0 = 0; let b1 = 0; let b2 = 0; let last = 0;
    for (let i = 0; i < n; i++) {
      const w = rnd() * 2 - 1;
      if (color === 'pink') {
        b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
      } else if (color === 'brown') {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else d[i] = w;
    }
    return buffer;
  }
  function noiseSource(c, buffer, t = 0, dur = null) {
    const s = c.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    s.start(t, 0);
    if (dur !== null) s.stop(t + dur);
    return s;
  }
  const filter = (c, type, freq, q = 0.7) => { const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f; };
  const gainOf = (c, v) => { const g = c.createGain(); g.gain.value = v; return g; };
  // A note: oscillator(s) through an envelope, attack then an exponential decay.
  // opts: type, vol, attack, decay (to silence), hold (sustain before decaying),
  // detune (cents), vibrato { rate, cents, delay }, wave (a PeriodicWave)
  function note(c, out, freq, t, { type = 'sine', vol = 0.2, attack = 0.005, decay = 0.5, hold = 0, detune = 0, vibrato = null, wave = null } = {}) {
    const o = c.createOscillator();
    if (wave) o.setPeriodicWave(wave); else o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    if (vibrato) {
      // drawn as a curve on the pitch (an oscillator wired into another's pitch hangs some browsers)
      const length = attack + hold + decay;
      const steps = Math.max(4, Math.round(length * 40));
      const curve = new Float32Array(steps);
      const delay = vibrato.delay || 0.15;
      for (let i = 0; i < steps; i++) {
        const at = (i / (steps - 1)) * length;
        curve[i] = detune + vibrato.cents * Math.min(1, at / delay) * Math.sin(2 * Math.PI * vibrato.rate * at);
      }
      o.detune.setValueCurveAtTime(curve, t, length);
    }
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    if (hold > 0) g.gain.setValueAtTime(vol, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + decay);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + attack + hold + decay + 0.05);
  }
  // One key click: a few milliseconds of noise between a highpass and a
  // lowpass (one-pole each), dying away over `decay` seconds.
  function clickOf(c, highpass, lowpass, decay, rnd) {
    const n = Math.ceil((decay + 0.005) * c.sampleRate);
    const out = new Float32Array(n);
    const hp = Math.exp(-2 * Math.PI * highpass / c.sampleRate);
    const lp = 1 - Math.exp(-2 * Math.PI * Math.min(lowpass, c.sampleRate * 0.45) / c.sampleRate);
    let prev = 0; let h = 0; let l = 0;
    for (let i = 0; i < n; i++) {
      const w = rnd() * 2 - 1;
      h = hp * (h + w - prev);
      prev = w;
      l += lp * (h - l);
      const t = i / c.sampleRate;
      out[i] = l * Math.min(1, t / 0.002) * Math.exp(-t / (decay / 4)) * 3;
    }
    return out;
  }
  // A slow wander for a gain or a frequency: random steps every `step` seconds,
  // between lo and hi, over `seconds` (and back to where it started at the end,
  // so a crossfaded loop meets itself).
  function wander(param, rnd, seconds, step, lo, hi) {
    const first = lo + rnd() * (hi - lo);
    param.setValueAtTime(first, 0);
    for (let t = step; t < seconds - step; t += step * (0.7 + rnd() * 0.6)) param.linearRampToValueAtTime(lo + rnd() * (hi - lo), t);
    param.linearRampToValueAtTime(first, seconds);
  }
  // A little room: a reverb whose sound decays over `seconds`.
  function room(c, seconds, rnd, wet = 0.25) {
    const n = Math.ceil(seconds * c.sampleRate);
    const ir = c.createBuffer(1, n, c.sampleRate);
    const d = ir.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (rnd() * 2 - 1) * Math.pow(1 - i / n, 3);
    const conv = c.createConvolver();
    conv.normalize = true;
    conv.buffer = ir;
    const send = gainOf(c, wet);
    send.connect(conv);
    return { send, out: conv };
  }

  // ---------- the zones' beds ----------
  // Each: bed (seconds the steady part takes to repeat), events (the same for
  // its events: a different length, so the two drift apart), build(c, [bedOut,
  // eventsOut], rnd), and an optional trim (dB) for each. The steady parts'
  // tones are whole numbers of hertz (and their wobbles whole cycles in the
  // loop), so the loop meets itself in tune.
  const BEDS = [
    { // 0 Condemned Lobby: water dripping, a buzzing bulb, the old building's rumble
      bed: 11, events: 23,
      build(c, [bed, events], rnd) {
        const rumble = noiseSource(c, noiseOf(c, 4, 'brown', rnd));
        rumble.connect(filter(c, 'lowpass', 220)).connect(gainOf(c, 0.3)).connect(bed);
        // the bulb: a 120 Hz buzz with its harmonics, which stutters now and then
        const buzz = c.createOscillator();
        buzz.type = 'sawtooth';
        buzz.frequency.value = 120;
        const bp = filter(c, 'bandpass', 360, 1.5);
        const level = gainOf(c, 0);
        buzz.connect(bp).connect(level).connect(bed);
        buzz.start(0);
        const L = 11;
        level.gain.setValueAtTime(0.05, 0);
        for (let t = 0.5; t < L - 1; t += 0.8 + rnd() * 2.5) {   // a stutter: off and on, quickly
          const n = 1 + Math.floor(rnd() * 3);
          for (let k = 0; k < n; k++) {
            level.gain.setValueAtTime(0.008, t + k * 0.09);
            level.gain.setValueAtTime(0.05, t + k * 0.09 + 0.045);
          }
        }
        // drips: a plip that bends down, now and then two together, with a faint echo off the walls
        const echo = c.createDelay(1);
        echo.delayTime.value = 0.19;
        const fb = gainOf(c, 0.25);
        echo.connect(fb).connect(echo);
        echo.connect(gainOf(c, 0.5)).connect(events);
        const drip = (t, pitch, vol) => {
          const o = c.createOscillator();
          o.frequency.setValueAtTime(pitch, t);
          o.frequency.exponentialRampToValueAtTime(pitch * 0.55, t + 0.06);
          const g = c.createGain();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(vol, t + 0.003);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
          o.connect(g);
          g.connect(events);
          g.connect(echo);
          o.start(t);
          o.stop(t + 0.15);
        };
        for (let t = 0.3; t < 23; t += 0.7 + rnd() * 2.6) {
          drip(t, 1300 + rnd() * 900, 0.5 + rnd() * 0.5);
          if (rnd() < 0.25) drip(t + 0.18 + rnd() * 0.2, 1500 + rnd() * 700, 0.3);
        }
      },
    },
    { // 1 Walk-up Offices: the air conditioning's hum, distant typing
      bed: 13, events: 29, eventsTrim: -6,
      build(c, [bed, events], rnd) {
        const air = noiseSource(c, noiseOf(c, 5, 'pink', rnd));
        const lp = filter(c, 'lowpass', 420, 0.5);
        wander(lp.frequency, rnd, 13, 2.5, 330, 520);
        air.connect(lp).connect(gainOf(c, 0.7)).connect(bed);
        for (const [f, v] of [[60, 0.05], [120, 0.04], [180, 0.025], [240, 0.01]]) {   // the hum
          const o = c.createOscillator();
          o.frequency.value = f;
          o.connect(gainOf(c, v)).connect(bed);
          o.start(0);
        }
        // typing, two desks away: bursts of soft key clicks, a space bar now and
        // then; written straight into one buffer (a few hundred clicks as audio
        // nodes are slow to make in some browsers)
        const keys = [[2600, 9000, 0.025], [3200, 9000, 0.022], [2200, 7000, 0.028], [700, 2600, 0.05]].map(([hp, lp, decay]) => clickOf(c, hp, lp, decay, rnd));
        const typing = c.createBuffer(1, Math.ceil(32 * c.sampleRate), c.sampleRate);
        const d = typing.getChannelData(0);
        for (let t = 0.5; t < 29;) {
          const n = 6 + Math.floor(rnd() * 26);
          for (let k = 0; k < n; k++) {
            const space = rnd() < 0.12;
            const key = space ? keys[3] : keys[Math.floor(rnd() * 3)];
            const vol = space ? 0.35 : 0.22 + rnd() * 0.15;
            const at = Math.round(t * c.sampleRate);
            for (let i = 0; i < key.length && at + i < d.length; i++) d[at + i] += key[i] * vol;
            t += 0.09 + rnd() * 0.08 + (rnd() < 0.1 ? 0.25 : 0);
          }
          t += 1.5 + rnd() * 4.5;
        }
        const src = c.createBufferSource();
        src.buffer = typing;
        src.connect(filter(c, 'lowpass', 3200, 0.5)).connect(events);
        src.start(0);
      },
    },
    { // 2 Grand Hotel: a murmuring lobby, the odd clink of glasses
      bed: 17, events: 26, trim: 1,
      build(c, [bed, events], rnd) {
        const murmur = noiseOf(c, 5, 'pink', rnd);
        const L = 17;
        const mix = filter(c, 'lowpass', 1600, 0.5);
        mix.connect(bed);
        for (let v = 0; v < 6; v++) {   // six voices at once, talking in phrases
          const s = noiseSource(c, murmur);
          const formant = filter(c, 'bandpass', 380 + rnd() * 600, 3 + rnd() * 3);
          const g = gainOf(c, 0);
          s.connect(formant).connect(g).connect(mix);
          g.gain.setValueAtTime(0.0001, 0);
          let t = rnd() * 0.6;
          while (t < L + 2) {   // syllables in a phrase, then a pause (on past the loop's end: it blends into the start)
            const syllables = 4 + Math.floor(rnd() * 9);
            for (let k = 0; k < syllables; k++) {
              const peak = 0.25 + rnd() * 0.5;
              g.gain.linearRampToValueAtTime(peak, t + 0.06);
              g.gain.linearRampToValueAtTime(peak * 0.2, t + 0.15 + rnd() * 0.1);
              formant.frequency.linearRampToValueAtTime(350 + rnd() * 700, t + 0.1);
              t += 0.17 + rnd() * 0.12;
            }
            g.gain.linearRampToValueAtTime(0.0001, t + 0.1);
            t += 0.4 + rnd() * 1.8;
          }
        }
        // a glass clink: two bright, slightly out-of-tune partials, rung once or twice (a toast)
        const reverb = room(c, 1.4, rnd, 0.35);
        reverb.out.connect(events);
        const clink = (t, f, vol) => {
          for (const [ratio, v, d] of [[1, 1, 0.35], [2.71, 0.5, 0.18], [4.1, 0.2, 0.08]]) {
            note(c, events, f * ratio, t, { vol: vol * v, attack: 0.002, decay: d });
            note(c, reverb.send, f * ratio, t, { vol: vol * v, attack: 0.002, decay: d });
          }
        };
        for (let t = 1.2; t < 26; t += 3.5 + rnd() * 7) {
          clink(t, 2600 + rnd() * 900, 0.5 + rnd() * 0.4);
          if (rnd() < 0.4) clink(t + 0.12 + rnd() * 0.1, 2800 + rnd() * 900, 0.4);
        }
      },
    },
    { // 3 Sky Tower: wind against the glass, whistling now and then
      bed: 19, events: 31, eventsMode: 'add', eventsTrim: -8,
      build(c, [bed, events], rnd) {
        const L = 19;
        const air = noiseOf(c, 6, 'white', rnd);
        const body = noiseSource(c, air);
        const bp = filter(c, 'bandpass', 500, 0.6);
        wander(bp.frequency, rnd, L, 2.2, 320, 820);
        const level = gainOf(c, 0.3);
        wander(level.gain, rnd, L, 1.6, 0.15, 0.55);
        body.connect(bp).connect(filter(c, 'lowpass', 1800)).connect(level).connect(bed);
        const whistle = noiseSource(c, air);
        const narrow = filter(c, 'bandpass', 1500, 14);
        wander(narrow.frequency, rnd, L, 3, 1250, 1900);
        const wl = gainOf(c, 0.08);
        wander(wl.gain, rnd, L, 2.4, 0.0, 0.16);
        whistle.connect(narrow).connect(wl).connect(bed);
        // gusts: a swell of wind, every so often
        for (let t = 1; t < 31; t += 4 + rnd() * 7) {
          const s = c.createBufferSource();
          s.buffer = air;
          const f = filter(c, 'bandpass', 400 + rnd() * 300, 0.8);
          f.frequency.linearRampToValueAtTime(700 + rnd() * 500, t + 1.5);
          const g = gainOf(c, 0);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.6, t + 1.2 + rnd());
          g.gain.linearRampToValueAtTime(0.0001, t + 3 + rnd() * 1.5);
          s.connect(f).connect(g).connect(events);
          s.start(t, rnd() * 2);
          s.stop(t + 5);
        }
      },
    },
    { // 4 Penthouse Suites: a distant city (traffic, far below), the odd car horn
      bed: 14, events: 27, eventsTrim: -10,
      build(c, [bed, events], rnd) {
        const L = 14;
        const traffic = noiseSource(c, noiseOf(c, 5, 'brown', rnd));
        const lp = filter(c, 'lowpass', 260, 0.6);
        const level = gainOf(c, 0.5);
        wander(level.gain, rnd, L, 2.5, 0.3, 0.7);
        traffic.connect(lp).connect(level).connect(bed);
        const hiss = noiseSource(c, noiseOf(c, 3, 'pink', rnd));
        hiss.connect(filter(c, 'bandpass', 900, 0.4)).connect(gainOf(c, 0.12)).connect(bed);
        // horns, far away: two short tones, muffled
        const far = filter(c, 'lowpass', 1000, 0.5);
        far.connect(events);
        for (let t = 2; t < 27; t += 5 + rnd() * 8) {
          const f = 330 + rnd() * 160;
          const n = 1 + Math.floor(rnd() * 2);
          for (let k = 0; k < n; k++) {
            note(c, far, f, t + k * 0.28, { type: 'square', vol: 0.3, attack: 0.02, hold: 0.12 + rnd() * 0.1, decay: 0.1 });
            note(c, far, f * 1.26, t + k * 0.28, { type: 'square', vol: 0.18, attack: 0.02, hold: 0.12, decay: 0.1 });
          }
        }
      },
    },
    { // 5 Orbital Deck: a space station's hum and air, soft beeps
      bed: 16, events: 25, eventsTrim: -9,
      build(c, [bed, events], rnd) {
        const L = 16;
        for (const [f, v] of [[110, 0.08], [110.5, 0.02], [165, 0.04], [220, 0.025], [330, 0.008]]) {   // (110.5: a slow beat, 0.5 Hz, whole cycles in 16 s)
          const o = c.createOscillator();
          o.frequency.value = f;
          o.connect(gainOf(c, v)).connect(bed);
          o.start(0);
        }
        const vent = noiseSource(c, noiseOf(c, 4, 'pink', rnd));
        const bp = filter(c, 'bandpass', 650, 0.7);
        wander(bp.frequency, rnd, L, 4, 500, 800);
        vent.connect(bp).connect(gainOf(c, 0.25)).connect(bed);
        // beeps: one, two or three, now and then a rising pair
        for (let t = 1; t < 25; t += 3 + rnd() * 6) {
          const n = 1 + Math.floor(rnd() * 3);
          const f = 1100 + Math.floor(rnd() * 5) * 220;
          for (let k = 0; k < n; k++) note(c, events, f * (rnd() < 0.3 ? 1.5 : 1) * (n === 2 && k ? 1.25 : 1), t + k * 0.14, { vol: 0.5, attack: 0.004, hold: 0.05, decay: 0.08 });
        }
      },
    },
    { // 6 Spirit Realm: a soft, airy choir ("aah", an added-ninth chord, swelling gently) and its breath
      bed: 16, events: 21, eventsMode: 'xfade', trim: 2, eventsTrim: -14,
      build(c, [bed, events], rnd) {
        const L = 16;
        // C3 G3 C4 E4 G4 D5, each two voices a hair apart; every frequency a whole
        // number of cycles in 16 s (a multiple of 1/16 Hz), so the loop's blend is in tune
        const q = (f) => Math.round(f * L) / L;
        const formant = filter(c, 'lowpass', 1400, 0.6);
        formant.connect(bed);
        [48, 55, 60, 64, 67, 74].forEach((m, i) => {
          for (const spread of [-1, 1]) {
            const o = c.createOscillator();
            o.frequency.value = q(mtof(m) * (1 + spread * 0.0022));
            const g = gainOf(c, 0);
            const swell = c.createOscillator();   // each voice swells on its own (a whole number of swells per loop)
            swell.frequency.value = (1 + (i % 3)) / L;
            const depth = gainOf(c, 0.04);
            swell.connect(depth).connect(g.gain);
            g.gain.value = 0.06 - i * 0.006;
            o.connect(g).connect(formant);
            o.start(0);
            swell.start(0);
          }
        });
        // the breath: noise through an "aah" (two formants), drifting
        const breath = noiseSource(c, noiseOf(c, 4, 'pink', rnd));
        for (const [f, qq, v] of [[720, 5, 0.6], [1150, 6, 0.4]]) {
          const bp = filter(c, 'bandpass', f, qq);
          wander(bp.frequency, rnd, 21, 3, f * 0.92, f * 1.08);
          breath.connect(bp).connect(gainOf(c, v)).connect(events);
        }
      },
    },
  ];

  // ---------- the elevator music ----------
  // Each zone's tune: tempo, beats a bar, its chords (one a bar, as [semitones
  // above the key, kind]), the key, a style (how it's played) and a seed for
  // its made-up melody. A tune is the chords played through, with a melody in
  // four phrases (A, A again with a new ending, B, then A with a long last
  // note, turning round to the start).
  const CHORDS = {
    maj: [0, 4, 7], min: [0, 3, 7], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], dom7: [0, 4, 7, 10], m7b5: [0, 3, 6, 10],
    sus2: [0, 2, 7], add9: [0, 4, 7, 14], six: [0, 4, 7, 9], m9: [0, 3, 7, 10, 14], maj9: [0, 4, 7, 11, 14],
  };
  const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], pent: [0, 2, 4, 7, 9] };
  const TUNES = [
    { // 0 Condemned: a slightly out-of-tune music box, a waltz in A minor
      style: 'musicBox', bpm: 76, beats: 3, key: 69, scale: 'minor', seed: 11, range: [81, 96], trim: -3,   // (the skeleton's lobby is a quiet one)
      chords: [[0, 'min'], [5, 'min'], [7, 'maj'], [0, 'min'], [-4, 'maj'], [5, 'min'], [7, 'dom7'], [0, 'min']],
      bars: 24,
    },
    { // 1 Offices: soft-rock muzak in F
      style: 'muzak', bpm: 92, beats: 4, key: 65, scale: 'major', seed: 23, range: [69, 84],
      chords: [[0, 'maj7'], [-3, 'm7'], [5, 'maj7'], [7, 'six'], [0, 'maj7'], [2, 'm7'], [5, 'maj7'], [7, 'dom7']],
      bars: 16,
    },
    { // 2 Grand Hotel: lounge piano, swung, in B flat
      style: 'piano', bpm: 84, beats: 4, key: 58, scale: 'major', seed: 37, range: [70, 86], swing: 0.64,
      chords: [[2, 'm7'], [7, 'dom7'], [0, 'maj7'], [9, 'dom7'], [2, 'm7'], [7, 'dom7'], [0, 'six'], [0, 'six']],
      bars: 16,
    },
    { // 3 Sky Tower: smooth jazz in D
      style: 'smooth', bpm: 86, beats: 4, key: 62, scale: 'major', seed: 41, range: [66, 81],
      chords: [[0, 'maj9'], [-3, 'm9'], [-7, 'maj7'], [-3, 'm7'], [2, 'm9'], [7, 'sus2'], [0, 'maj9'], [7, 'dom7']],
      bars: 16,
    },
    { // 4 Penthouse: a lounge groove (a gentle bossa) in G
      style: 'bossa', bpm: 98, beats: 4, key: 67, scale: 'major', seed: 53, range: [71, 86],
      chords: [[2, 'm7'], [7, 'dom7'], [0, 'maj7'], [5, 'maj7'], [-1, 'm7b5'], [4, 'dom7'], [-3, 'm7'], [-3, 'm7']],
      bars: 16,
    },
    { // 5 Orbital: synth arpeggios in E minor
      style: 'arp', bpm: 112, beats: 4, key: 64, scale: 'dorian', seed: 67, range: [76, 91], trim: -2,
      chords: [[0, 'min'], [-4, 'maj'], [3, 'maj'], [-2, 'maj'], [0, 'min'], [-4, 'maj7'], [5, 'min'], [-2, 'sus2']],
      bars: 16,
    },
    { // 6 Spirit Realm: a harp over a soft pad, in C
      style: 'harp', bpm: 70, beats: 4, key: 60, scale: 'pent', seed: 79, range: [72, 88],
      chords: [[0, 'add9'], [-3, 'm7'], [5, 'maj7'], [7, 'sus2'], [0, 'add9'], [4, 'm7'], [5, 'maj9'], [7, 'sus2']],
      bars: 16,
    },
  ];

  // A tune's notes: { melody: [[midi, beat, beats]], chordAt(bar) }
  function composeTune(spec) {
    const rnd = random(spec.seed * 7919);
    const scale = SCALES[spec.scale];
    const bar = spec.beats;
    const chordAt = (b) => spec.chords[b % spec.chords.length];
    const tonesOf = (b) => { const [root, kind] = chordAt(b); return CHORDS[kind].map((s) => (spec.key + root + s) % 12); };
    const inScale = (m) => scale.includes(((m - spec.key) % 12 + 12) % 12);
    const [lo, hi] = spec.range;
    const steps = [];   // the scale's notes in range
    for (let m = lo; m <= hi; m++) if (inScale(m)) steps.push(m);
    const nearestChordTone = (m, b) => {
      const tones = tonesOf(b);
      let best = m; let dist = 99;
      for (let d = -4; d <= 4; d++) if (tones.includes(((m + d) % 12 + 12) % 12) && m + d >= lo && m + d <= hi && Math.abs(d) < dist) { best = m + d; dist = Math.abs(d); }
      return best;
    };
    const rhythms = bar === 3
      ? [[1, 1, 1], [2, 1], [1.5, 0.5, 1], [1, 2], [3]]
      : [[1, 1, 1, 1], [1.5, 0.5, 1, 1], [2, 1, 1], [1, 1, 2], [0.5, 0.5, 1, 2], [1, 0.5, 0.5, 2], [2, 2], [1.5, 1.5, 1]];
    let at = Math.floor(steps.length / 2);
    // one bar of melody over bar b: its rhythm, a step-wise walk, chord tones on the strong beats
    function barOf(b, cadence = null, pool = rhythms) {
      const rhythm = cadence ? (bar === 3 ? [2, 1] : [1, 1, 2]).slice(0, cadence === 'end' ? 1 : 3) : pool[Math.floor(rnd() * pool.length)];
      const notes = [];
      let beat = 0;
      rhythm.forEach((len, i) => {
        const move = [-2, -1, -1, 0, 1, 1, 2, 3, -3][Math.floor(rnd() * 9)];
        at = Math.max(0, Math.min(steps.length - 1, at + move));
        let m = steps[at];
        if (beat === 0 || (bar === 4 && beat === 2) || i === rhythm.length - 1) m = nearestChordTone(m, b);
        at = Math.max(0, steps.indexOf(m) >= 0 ? steps.indexOf(m) : at);
        notes.push([m, beat, cadence === 'end' ? bar : len]);
        beat += len;
      });
      return notes;
    }
    const phrase = Math.max(4, Math.floor(spec.bars / 4));
    const A = []; const B = [];
    for (let i = 0; i < phrase; i++) A.push(barOf(i, i === phrase - 1 ? 'half' : null));
    const melody = [];
    const place = (bars, from) => bars.forEach((notes, i) => notes.forEach(([m, beat, len]) => melody.push([beat === 0 ? nearestChordTone(m, from + i) : m, (from + i) * bar + beat, len])));
    place(A, 0);                                                           // A
    const A2 = A.slice(0, phrase - 1).concat([barOf(phrase * 2 - 1, 'half')]);
    place(A2, phrase);                                                     // A, a new ending
    at = Math.min(steps.length - 1, at + 2);
    for (let i = 0; i < phrase; i++) B.push(barOf(phrase * 2 + i, i === phrase - 1 ? 'half' : null, rhythms.slice(2)));
    place(B, phrase * 2);                                                  // B, a little higher
    const A3 = A.slice(0, phrase - 1).concat([barOf(phrase * 4 - 1, 'end')]);
    place(A3, phrase * 3);                                                 // A, ending on a long note (the turnaround back to the start)
    return { melody, chordAt, tonesOf };
  }

  // How long a tune takes to come round again, in seconds.
  const tuneLength = (spec) => spec.bars * spec.beats * (60 / spec.bpm);
  // Play a tune into an offline context (see TUNES): the melody, the chords and
  // the rhythm section, in the zone's style.
  function playTune(c, out, spec, beat, rnd) {
    const { melody, chordAt } = composeTune(spec);
    const B = spec.beats;
    const bars = spec.bars;
    const swingAt = (b) => { if (!spec.swing) return b * beat; const whole = Math.floor(b); const frac = b - whole; return (whole + (frac === 0.5 ? spec.swing : frac)) * beat; };
    const chordNotes = (bar, octave) => { const [root, kind] = chordAt(bar); return CHORDS[kind].map((s) => spec.key + root + s + 12 * octave); };
    const rootOf = (bar, octave) => spec.key + chordAt(bar)[0] + 12 * octave;
    const verb = room(c, spec.style === 'piano' ? 1.8 : 1.3, rnd, spec.style === 'piano' ? 0.32 : 0.22);
    verb.out.connect(out);
    const bus = gainOf(c, 1);
    bus.connect(out);
    bus.connect(verb.send);
    const lowpass = (f) => { const l = filter(c, 'lowpass', f, 0.5); l.connect(bus); return l; };
    const waves = {};
    const pulse = (duty) => {   // a pulse wave (chiptune), from its harmonics (made once per width)
      if (waves[duty]) return waves[duty];
      const n = 24;
      const real = new Float32Array(n);
      const imag = new Float32Array(n);
      for (let k = 1; k < n; k++) real[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
      return (waves[duty] = c.createPeriodicWave(real, imag));
    };
    // The drums' noisy hits, each made once as a short sample (filtered and
    // shaped here), so a hit is just that sample played at a volume.
    const hit = (seconds, attack, highpass, lowpass) => {
      const n = Math.ceil(seconds * c.sampleRate);
      const buffer = c.createBuffer(1, n, c.sampleRate);
      const d = buffer.getChannelData(0);
      const hp = Math.exp(-2 * Math.PI * highpass / c.sampleRate);
      const lp = 1 - Math.exp(-2 * Math.PI * lowpass / c.sampleRate);
      let prevIn = 0; let hpOut = 0; let lpOut = 0;
      for (let i = 0; i < n; i++) {
        const w = rnd() * 2 - 1;
        hpOut = hp * (hpOut + w - prevIn);
        prevIn = w;
        lpOut += lp * (hpOut - lpOut);
        const at = i / c.sampleRate;
        const env = at < attack ? at / attack : Math.pow(1 - (at - attack) / (seconds - attack), 3);
        d[i] = lpOut * env * 2.5;
      }
      return buffer;
    };
    const play = (buffer, at, vol) => {
      const s = c.createBufferSource();
      s.buffer = buffer;
      const g = gainOf(c, vol);
      s.connect(g).connect(bus);
      s.start(at);
    };
    const kit = { snare: hit(0.14, 0.002, 900, 4000), hat: hit(0.035, 0.001, 6000, 10000), rim: hit(0.025, 0.001, 2500, 5000), shaker: hit(0.06, 0.012, 4500, 9000) };
    const t = (b) => swingAt(b);
    const style = spec.style;

    // the melody's voice
    const leadOut = lowpass({ musicBox: 5000, muzak: 2200, piano: 4200, smooth: 2000, bossa: 2600, arp: 2800, harp: 4000 }[style]);
    const lead = {
      musicBox: (m, at) => {
        const detune = (rnd() - 0.5) * 30;   // each note a little out of tune
        note(c, leadOut, mtof(m), at, { vol: 0.22, attack: 0.002, decay: 1.6, detune });
        note(c, leadOut, mtof(m) * 2.01, at, { vol: 0.05, attack: 0.002, decay: 0.35, detune });
        note(c, leadOut, mtof(m) * 5.9, at, { vol: 0.02, attack: 0.001, decay: 0.05 });
      },
      muzak: (m, at, d) => note(c, leadOut, mtof(m), at, { wave: pulse(0.25), vol: 0.09, attack: 0.02, hold: Math.max(0.05, d * 0.7), decay: 0.25, vibrato: { rate: 5, cents: 8, delay: 0.25 } }),
      piano: (m, at) => { note(c, leadOut, mtof(m), at, { type: 'triangle', vol: 0.2, attack: 0.004, decay: 1.4 }); note(c, leadOut, mtof(m) * 2, at, { vol: 0.05, attack: 0.003, decay: 0.5 }); },
      smooth: (m, at, d) => note(c, leadOut, mtof(m), at, { wave: pulse(0.18), vol: 0.1, attack: 0.06, hold: Math.max(0.08, d * 0.8), decay: 0.3, vibrato: { rate: 5.5, cents: 14, delay: 0.2 } }),
      bossa: (m, at, d) => note(c, leadOut, mtof(m), at, { type: 'sine', vol: 0.16, attack: 0.05, hold: Math.max(0.06, d * 0.75), decay: 0.25, vibrato: { rate: 5, cents: 10, delay: 0.25 } }),
      arp: (m, at, d) => note(c, leadOut, mtof(m), at, { type: 'square', vol: 0.05, attack: 0.01, hold: Math.max(0.05, d * 0.6), decay: 0.2 }),
      harp: (m, at) => { note(c, leadOut, mtof(m), at, { type: 'triangle', vol: 0.2, attack: 0.003, decay: 1.8 }); note(c, leadOut, mtof(m + 12), at, { vol: 0.04, attack: 0.003, decay: 0.6 }); },
    }[style];
    // (the arpeggios' melody only plays in its B part and the last phrase; the harp's is sparse)
    melody.forEach(([m, b, d]) => {
      if (style === 'arp' && b < bars * B * 0.5) return;
      if (style === 'harp' && d < 1 && rnd() < 0.5) return;
      lead(m, t(b), d * beat);
    });

    const drums = { kick: (at, v = 0.5) => {
      const o = c.createOscillator();
      o.frequency.setValueAtTime(110, at);
      o.frequency.exponentialRampToValueAtTime(48, at + 0.12);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(v, at + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.25);
      o.connect(g).connect(bus);
      o.start(at); o.stop(at + 0.3);
    },
    snare: (at, v = 0.12) => play(kit.snare, at, v),
    hat: (at, v = 0.04) => play(kit.hat, at, v),
    rim: (at, v = 0.12) => play(kit.rim, at, v),
    shaker: (at, v = 0.03) => play(kit.shaker, at, v) };

    const bassOut = lowpass(900);
    const bass = (m, at, d, vol = 0.22) => note(c, bassOut, mtof(m), at, { type: 'triangle', vol, attack: 0.01, hold: Math.max(0.04, d * 0.6), decay: 0.15 });
    const keysOut = lowpass(2400);
    const chordHit = (notes, at, { vol = 0.05, decay = 0.6, type = 'triangle', attack = 0.01 } = {}) => notes.forEach((m) => note(c, keysOut, mtof(m), at, { type, vol, attack, decay }));

    for (let bar = 0; bar < bars; bar++) {
      const b0 = bar * B;
      const chord3 = chordNotes(bar, 0).slice(0, 4);
      if (style === 'musicBox') {   // the waltz: a low note, then two chord notes
        const box = (m, at) => { const detune = (rnd() - 0.5) * 34; note(c, leadOut, mtof(m), at, { vol: 0.1, attack: 0.002, decay: 1.1, detune }); };
        box(rootOf(bar, 0), t(b0));
        box(chord3[1] + 12, t(b0 + 1));
        box(chord3[2] + 12, t(b0 + 2));
      } else if (style === 'muzak') {
        bass(rootOf(bar, -2), t(b0), beat * 1.5);
        bass(rootOf(bar, -2) + 7, t(b0 + 2), beat);
        bass(rootOf(bar, -2) + 12, t(b0 + 3.5), beat * 0.5, 0.15);
        chordHit(chord3.map((m) => m - 12 + 12), t(b0 + 1), { vol: 0.035, decay: 0.4 });
        chordHit(chord3.map((m) => m), t(b0 + 3), { vol: 0.035, decay: 0.4 });
        drums.kick(t(b0), 0.35); drums.kick(t(b0 + 2), 0.3);
        drums.snare(t(b0 + 1), 0.06); drums.snare(t(b0 + 3), 0.06);
        for (let h = 0; h < 8; h++) drums.hat(t(b0 + h / 2), h % 2 ? 0.02 : 0.03);
      } else if (style === 'piano') {   // a stride-ish left hand: the root, then the chord on 2 and 4
        const lh = (m, at, vol) => note(c, leadOut, mtof(m), at, { type: 'triangle', vol, attack: 0.004, decay: 1.1 });
        lh(rootOf(bar, -2), t(b0), 0.16);
        lh(rootOf(bar, -2) + 7, t(b0 + 2), 0.12);
        for (const at of [1, 3]) chordNotes(bar, -1).slice(1, 4).forEach((m) => lh(m, t(b0 + at), 0.05));
      } else if (style === 'smooth') {   // a soft pad, a syncopated bass, brushes and a rim
        chordNotes(bar, 0).forEach((m) => note(c, keysOut, mtof(m - 12), t(b0), { type: 'sine', vol: 0.04, attack: 0.4, hold: B * beat - 0.6, decay: 0.5 }));
        bass(rootOf(bar, -2), t(b0), beat);
        bass(rootOf(bar, -2), t(b0 + 1.5), beat * 0.5, 0.16);
        bass(rootOf(bar, -2) + 7, t(b0 + 2.5), beat * 0.5, 0.18);
        drums.kick(t(b0), 0.3); drums.kick(t(b0 + 2.5), 0.2);
        drums.rim(t(b0 + 1), 0.07); drums.rim(t(b0 + 3), 0.07);
        for (let h = 0; h < 8; h++) drums.shaker(t(b0 + h / 2), h % 2 ? 0.02 : 0.03);
      } else if (style === 'bossa') {   // the bossa's bass and guitar, a shaker
        const root = rootOf(bar, -2);
        bass(root, t(b0), beat * 1.2); bass(root + 7, t(b0 + 1.5), beat * 0.4, 0.15);
        bass(root + 7, t(b0 + 2), beat * 1.2); bass(root, t(b0 + 3.5), beat * 0.4, 0.15);
        for (const at of [0, 0.75, 1.5, 2.5, 3.25]) chordHit(chordNotes(bar, -1).slice(1), t(b0 + at), { vol: 0.03, decay: 0.25, type: 'triangle' });
        for (let h = 0; h < 16; h++) drums.shaker(t(b0 + h / 4), h % 4 === 2 ? 0.025 : 0.014);
        for (const at of bar % 2 ? [0.5, 2, 3] : [0, 1.5, 3]) drums.rim(t(b0 + at), 0.05);
      } else if (style === 'arp') {   // sixteenths up and down the chord, a soft pad and bass under it
        const tones = [...chordNotes(bar, 0), ...chordNotes(bar, 1)];
        const order = [0, 1, 2, 3, 4, 3, 2, 1].map((i) => tones[Math.min(i, tones.length - 1)]);
        for (let s = 0; s < 16; s++) note(c, keysOut, mtof(order[s % order.length]), t(b0 + s / 4), { wave: pulse(0.125), vol: 0.035, attack: 0.003, decay: 0.16 });
        chordNotes(bar, -1).forEach((m) => note(c, keysOut, mtof(m), t(b0), { type: 'sawtooth', vol: 0.012, attack: 0.3, hold: B * beat - 0.5, decay: 0.4 }));
        for (let e = 0; e < 8; e++) bass(rootOf(bar, -2), t(b0 + e / 2), beat * 0.4, e % 2 ? 0.1 : 0.15);
        drums.kick(t(b0), 0.2); drums.kick(t(b0 + 2), 0.15);
      } else if (style === 'harp') {   // the harp, rolling up the chord, over a soft pad
        const tones = [...chordNotes(bar, -1), ...chordNotes(bar, 0)];
        for (let e = 0; e < 8; e++) {
          const m = tones[e % tones.length];
          note(c, leadOut, mtof(m), t(b0 + e / 2), { type: 'triangle', vol: 0.06 - (e % 4) * 0.006, attack: 0.003, decay: 1.4 });
        }
        chordNotes(bar, 0).forEach((m) => { note(c, keysOut, mtof(m), t(b0), { type: 'sine', vol: 0.025, attack: 1.2, hold: B * beat - 1.4, decay: 0.8 }); note(c, keysOut, mtof(m) * 1.003, t(b0), { type: 'sine', vol: 0.02, attack: 1.4, hold: B * beat - 1.6, decay: 0.8 }); });
      }
    }
  }

  // ---------- making and playing ----------
  const api = (() => {
    let ctx = null;            // the mix's audio context, once sound is unlocked
    let out = null;            // everything here goes through this, into the effects channel
    let musicOn = true;
    let want = { bed: null, music: null };
    const playing = { bed: null, music: null };   // { tier, gain, duck?, sources }
    const made = new Map();    // 'bed3' / 'music3' -> Promise of [AudioBuffer] (most recent last)
    let duckUntil = 0;

    const OfflineCtx = () => (typeof window !== 'undefined' && (window.OfflineAudioContext || window.webkitOfflineAudioContext)) || null;
    const dbToGain = (db) => Math.pow(10, db / 20);

    // ---------- making a zone's sound ----------
    // Render `build` into one channel per layer, then turn each into a seamless
    // loop of its own length: 'exact' (it already repeats: only tones whose
    // cycles fit the length), 'xfade' (its end blends into its start) or 'add'
    // (what rings on past the end is added to the start), and set its level.
    function make(layers, build, seed) {
      const Offline = OfflineCtx();
      if (!Offline) return Promise.reject(new Error('no offline audio'));
      const rate = AMBIENCE.rate;
      const tail = 3;
      const seconds = Math.max(...layers.map((l) => l.len)) + tail;
      let c;
      try { c = new Offline(layers.length, Math.ceil(seconds * rate), rate); } catch (e) { c = new Offline(layers.length, Math.ceil(seconds * 44100), 44100); }
      const merge = layers.length > 1 ? c.createChannelMerger(layers.length) : null;
      if (merge) merge.connect(c.destination);
      const outs = layers.map((_, i) => {
        const g = c.createGain();
        // (a highpass at 90 Hz: no rumble or deep hum that phones can't play and headphones make too much of)
        const hp = filter(c, 'highpass', 90, 0.7);
        g.connect(hp);
        if (merge) hp.connect(merge, 0, i); else hp.connect(c.destination);
        return g;
      });
      build(c, outs, random(seed));
      return render(c).then((buffer) => layers.map((layer, i) => loop(buffer.getChannelData(i), buffer.sampleRate, layer)));
    }
    // One at a time: a zone's sound waits for the one being made before it.
    let queue = Promise.resolve();
    function render(c) {
      const job = queue.then(() => new Promise((resolve, reject) => {
        c.oncomplete = (e) => resolve(e.renderedBuffer);
        const p = c.startRendering();
        if (p && p.then) p.then(resolve, reject);
      }));
      queue = job.catch(() => {});
      return job;
    }
    function loop(data, rate, { len, mode, peakDb, rmsDb }) {
      const n = Math.round(len * rate);
      let bad = 0;
      for (let i = 0; i < data.length; i++) if (!Number.isFinite(data[i])) { data[i] = 0; bad++; }   // (a browser's slip: never pass on NaN)
      if (bad && typeof console !== 'undefined') console.warn(`ambience: ${bad} bad samples made silent`);
      const outData = new Float32Array(n);
      outData.set(data.subarray(0, n));
      if (mode === 'xfade') {
        const x = Math.min(Math.round(1.5 * rate), Math.floor(n / 4));
        for (let i = 0; i < x; i++) {
          const a = (i / x) * Math.PI / 2;
          outData[i] = data[i] * Math.sin(a) + data[n + i] * Math.cos(a);
        }
      } else if (mode === 'add') {
        for (let i = 0; n + i < data.length && i < n; i++) outData[i] += data[n + i];
      }
      // its level: RMS for the steady parts and the music, peak for events. The
      // RMS is measured as the ear hears it, roughly: low rumble and hum count
      // for less (a highpass at 300 Hz first), so a deep bed isn't turned up
      // until it's loud.
      let peak = 0;
      for (let i = 0; i < n; i++) { const v = Math.abs(outData[i]); if (v > peak) peak = v; }
      const rms = heardRms(outData, rate);
      const scale = peakDb !== undefined ? (peak > 0 ? dbToGain(peakDb) / peak : 0) : rms > 0 ? dbToGain(rmsDb) / rms : 0;
      for (let i = 0; i < n; i++) outData[i] *= scale;
      const buffer = (ctx || { createBuffer: (ch, len, r) => new AudioBuffer({ numberOfChannels: ch, length: len, sampleRate: r }) }).createBuffer(1, n, rate);
      if (buffer.copyToChannel) buffer.copyToChannel(outData, 0); else buffer.getChannelData(0).set(outData);
      return buffer;
    }
    // RMS through a 300 Hz highpass (RBJ biquad), a rough stand-in for how loud it sounds
    function heardRms(data, rate) {
      const w = 2 * Math.PI * 300 / rate;
      const alpha = Math.sin(w) / (2 * Math.SQRT1_2);
      const cos = Math.cos(w);
      const a0 = 1 + alpha;
      const b0 = (1 + cos) / 2 / a0; const b1 = -(1 + cos) / a0; const b2 = b0;
      const a1 = (-2 * cos) / a0; const a2 = (1 - alpha) / a0;
      let x1 = 0; let x2 = 0; let y1 = 0; let y2 = 0; let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const x = data[i];
        const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1; x1 = x; y2 = y1; y1 = y;
        sum += y * y;
      }
      return Math.sqrt(sum / data.length);
    }
    // A zone's sound, made once (and kept, with the last few others)
    function sound(kind, tier) {
      const key = `${kind}${tier}`;
      let p = made.get(key);
      if (p) { made.delete(key); made.set(key, p); return p; }
      const spec = kind === 'bed' ? BEDS[tier] : TUNES[tier];
      if (!spec) return Promise.reject(new Error('no such sound'));
      p = kind === 'bed'
        ? make([{ len: spec.bed, mode: spec.bedMode || 'xfade', rmsDb: AMBIENCE.bedDb + (spec.trim || 0) }, { len: spec.events, mode: spec.eventsMode || 'add', peakDb: AMBIENCE.eventsPeakDb + (spec.eventsTrim || 0) }], spec.build, tier * 17 + 3)
        : make([{ len: tuneLength(spec), mode: 'add', rmsDb: AMBIENCE.musicDb + (spec.trim || 0) }], (c, [o], rnd) => playTune(c, o, spec, 60 / spec.bpm, rnd), spec.seed);
      p.catch(() => made.delete(key));
      made.set(key, p);
      while (made.size > AMBIENCE.keep * 2) made.delete(made.keys().next().value);
      return p;
    }

    // ---------- playing ----------
    function ready() {
      return ctx && out && typeof Mixer !== 'undefined' && Mixer.effectsVolume() > 0;
    }
    function start(kind, tier) {
      const g = ctx.createGain();
      g.gain.value = 0;
      let duckGain = null;
      if (kind === 'music') { duckGain = ctx.createGain(); g.connect(duckGain).connect(out); } else g.connect(out);
      const slot = { tier, gain: g, duck: duckGain, sources: [], dead: false };
      playing[kind] = slot;
      // (a tune not made yet waits a moment, so making it doesn't trip up the lobby's arrival)
      const wait = kind === 'music' && !made.has(`${kind}${tier}`) ? AMBIENCE.musicWait : 0;
      new Promise((resolve) => setTimeout(resolve, wait)).then(() => (slot.dead ? Promise.reject(new Error('gone')) : sound(kind, tier))).then((buffers) => {
        if (slot.dead || playing[kind] !== slot) return;
        const t = ctx.currentTime + 0.03;
        slot.sources = buffers.map((buffer) => {
          const s = ctx.createBufferSource();
          s.buffer = buffer;
          s.loop = true;
          s.connect(g);
          s.start(t, kind === 'bed' ? Math.random() * buffer.duration : 0);   // (the music starts at its beginning)
          return s;
        });
        ramp(g.gain, 1, AMBIENCE.fade, t);
      }).catch(() => { /* no sound for this zone: silence */ });
    }
    function stop(kind, seconds = AMBIENCE.fade) {
      const slot = playing[kind];
      if (!slot) return;
      playing[kind] = null;
      slot.dead = true;
      ramp(slot.gain.gain, 0, seconds);
      setTimeout(() => {
        for (const s of slot.sources) { try { s.stop(); } catch (e) { /* done */ } s.disconnect(); }
        slot.gain.disconnect();
        if (slot.duck) slot.duck.disconnect();
      }, (seconds + 0.15) * 1000);
    }
    // A gain gliding in a straight line from where it is now (no value curves:
    // Firefox can't cut those short, see Mixer).
    function ramp(param, value, seconds, at = ctx.currentTime) {
      const now = ctx.currentTime;
      const v = param.value;
      param.cancelScheduledValues(0);
      param.setValueAtTime(v, now);
      if (at > now) param.setValueAtTime(v, at);
      param.linearRampToValueAtTime(value, Math.max(at, now) + seconds);
    }
    function apply() {
      if (!ready()) {
        if (ctx) { stop('bed', 0.2); stop('music', 0.2); }
        return;
      }
      const bed = want.bed;
      const music = musicOn ? want.music : null;
      if ((playing.bed ? playing.bed.tier : null) !== bed) { stop('bed'); if (bed !== null) start('bed', bed); }
      if ((playing.music ? playing.music.tier : null) !== music) { stop('music'); if (music !== null) start('music', music); }
    }

    return {
      // Which zone's bed and music should be playing now (a tier, or null for none).
      scene({ bed = null, music = null } = {}) {
        want = { bed, music };
        apply();
      },
      // After sound unlocks (the first click or key) or the effects slider moves.
      refresh() {
        if (!ctx && typeof Mixer !== 'undefined') {
          ctx = Mixer.unlock() || null;
          if (ctx) { out = ctx.createGain(); out.connect(Mixer.effectsInput()); }
        }
        apply();
      },
      setMusicOn(on) { musicOn = Boolean(on); apply(); },
      musicOn: () => musicOn,
      // A lobby sound (by name): the music dips under it for a moment.
      duck(name) {
        const slot = playing.music;
        if (!slot || !slot.duck || !ctx) return;
        const now = ctx.currentTime;
        const hold = DUCK_FOR[name] !== undefined ? DUCK_FOR[name] : 3;
        const p = slot.duck.gain;
        if (now >= duckUntil) ramp(p, dbToGain(AMBIENCE.duckDb), AMBIENCE.duckIn);
        duckUntil = Math.max(duckUntil, now + hold);
        p.cancelScheduledValues(0);
        p.setValueAtTime(p.value, now);
        p.linearRampToValueAtTime(dbToGain(AMBIENCE.duckDb), now + AMBIENCE.duckIn);
        p.setValueAtTime(dbToGain(AMBIENCE.duckDb), duckUntil);
        p.linearRampToValueAtTime(1, duckUntil + AMBIENCE.duckOut);
      },
      // For checks: what's playing, and its gains.
      state() {
        const g = (slot) => (slot ? { tier: slot.tier, gain: +slot.gain.gain.value.toFixed(3), duck: slot.duck ? +slot.duck.gain.value.toFixed(3) : null, sounding: slot.sources.length > 0 } : null);
        return { bed: g(playing.bed), music: g(playing.music), want: { ...want }, musicOn };
      },
      // For checks: a zone's sound as AudioBuffers ('bed' or 'music').
      make: (kind, tier) => sound(kind, tier),
    };
    })();

  api.parts = { BEDS, TUNES, CHORDS, SCALES, composeTune, tuneLength };   // (for checks)
  return api;
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { AMBIENCE, DUCK_FOR, Ambience };
}
