/*
 * sound.js — chiptune sound effects, made on the fly with the Web Audio API.
 * No sound files needed: each effect is a few beeps from a "square wave",
 * the same kind of tone old game consoles made, plus a little "noise"
 * (random hiss, shaped by a filter) for whooshes, pops and fizz.
 *
 * Every sound goes into the mix's effects channel (js/mixer.js), which has
 * its own volume slider and shares the master volume and limiter with the
 * music. The levels below are set so effects sit under the music at the
 * default volumes; the frequent ones (floor blips, the countdown tick) are
 * the softest.
 */
const Sfx = (() => {
  let ctx = null;
  let lastBlip = 0;
  let blipRun = 0;      // how many blips in a row (a big climb), so they can soften
  let noiseBuffer = null;
  // Sounds can belong to a group (the lobby's sounds do), so a whole group
  // can be stopped at once: leaving the lobby cuts off the piano mid-tune.
  const groups = {};
  let currentGroup = null;
  let output = null;          // where new sounds go: the effects channel, or (the Ascension's) a gain of their own
  let ascensionBus = null;    // the Ascension's own gain, so a skip can fade it out instead of clicking off

  // Browsers only allow sound after the player clicks something,
  // so the game calls init() on the first click or key press.
  function init() {
    ctx = Mixer.unlock();
  }
  // Silent (and nothing built) when the effects slider is at 0 or there's no Web Audio.
  const off = () => !ctx || Mixer.effectsVolume() <= 0;

  function remember(node) {
    if (!currentGroup) return;
    const set = groups[currentGroup] || (groups[currentGroup] = new Set());
    set.add(node);
    node.onended = () => set.delete(node);
  }

  // One note. `to` slides the pitch (a "boop" that bends up or down);
  // `attack` fades the note in instead of starting it with a click;
  // `soften` passes it through a low-pass filter at that frequency, taking
  // the buzzy edge off a square wave while keeping its chiptune character.
  function tone(freq, start, duration, type = 'square', volume = 0.06, { to, attack = 0, soften } = {}) {
    if (off()) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t0 = ctx.currentTime + start;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + duration);
    // Always a tiny ramp in (3 ms at least), so no note starts with a click.
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + Math.max(attack, 0.003));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(duration, attack + 0.01));
    let out = osc;
    if (soften) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = soften;
      lp.Q.value = 0.5;
      out = osc.connect(lp);
    }
    out.connect(gain).connect(output || Mixer.effectsInput());
    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
    remember(osc);
  }

  // A burst of hiss through a filter. A low filter gives a rumble or thump,
  // a high one gives fizz; sliding the filter (`to`) makes a whoosh.
  function noise(start, duration, volume, { freq = 1000, to, q = 1, filter = 'bandpass', attack = 0.005 } = {}) {
    if (off()) return;
    if (!noiseBuffer) {
      noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    const shape = ctx.createBiquadFilter();
    shape.type = filter;
    shape.Q.value = q;
    const gain = ctx.createGain();
    const t0 = ctx.currentTime + start;
    shape.frequency.setValueAtTime(freq, t0);
    if (to) shape.frequency.exponentialRampToValueAtTime(to, t0 + duration);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(shape).connect(gain).connect(output || Mixer.effectsInput());
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + duration + 0.05);
    remember(src);
  }

  // A note number (60 = middle C) to a frequency in Hz.
  const hz = (note) => 440 * Math.pow(2, (note - 69) / 12);
  // The Ascension's sound (see ascension()): the choir's chord [note, level],
  // how long it holds and swells in, and the harp's notes and their spacing.
  const ASCENSION = { choir: [[48, 0.8], [60, 1], [64, 0.85], [67, 0.9], [72, 0.75], [76, 0.6]], hold: 2.8, swell: 0.6, harp: 13, gap: 0.055 };
  // The Spirit Realm's arrival chord, strummed low to high (see ding()).
  const HARP_STRUM = [48, 55, 62, 64, 67, 72];

  // ---------- the lobby: the elevator arriving and each zone's surprise ----------
  // The front desk's service bell, in each zone's flavour: [pitch, ring time, voice]
  const DESK_BELL = [
    [1480, 0.35, 'rusty'], [1760, 0.7, 'brass'], [1568, 1.1, 'grand'], [2093, 0.8, 'clean'],
    [1976, 1.3, 'bright'], [2349, 0.6, 'synth'], [1568, 1.9, 'crystal'],
  ];
  // Each receptionist's voice: a few soft blips per line as the words appear.
  // [wave, low pitch, high pitch, length, level]
  const DESK_VOICE = [
    ['square', 150, 210, 0.05, 0.012],     // the skeleton: hollow, woody clacks
    ['triangle', 260, 290, 0.06, 0.03],    // the temp: flat, a bit tired
    ['triangle', 300, 420, 0.07, 0.03],    // the concierge: warm and lilting
    ['sine', 520, 620, 0.045, 0.03],       // Sky Tower: crisp
    ['triangle', 210, 260, 0.08, 0.03],    // the butler: low and measured
    ['square', 900, 1500, 0.04, 0.012],    // the robot: beeps
    ['sine', 560, 720, 0.16, 0.014],       // the ghost: airy and soft (a breathy "hoo", see voice())
  ];

  const lobby = {
    // A gold record on the wall, clicked: a little "tink" of gold.
    goldTap() {
      tone(hz(96), 0, 0.3, 'sine', 0.016);
      tone(hz(103), 0.05, 0.35, 'sine', 0.01);
      tone(hz(108), 0.1, 0.25, 'triangle', 0.004, { soften: 5000 });
    },
    // The desk bell: a struck bell with a shimmer (rusty: dull and short;
    // Orbital: a synth ping; Spirit Realm: a crystal chime). The plunger's click first.
    bell(data, tier = 1) {
      const [f, ring, kind] = DESK_BELL[tier] || DESK_BELL[1];
      if (kind === 'crystal') {
        // A crystal bell: a light tap of glass on glass, then a pure high note
        // with a glass's out-of-tune overtones, two sines a hair apart so it
        // shimmers as it rings away, and a softer chime a fifth above.
        noise(0, 0.008, 0.012, { freq: 7000, filter: 'highpass' });
        tone(f, 0.004, ring, 'sine', 0.03);
        tone(f * 1.0017, 0.006, ring, 'sine', 0.018);
        tone(f * 2.32, 0.004, ring * 0.45, 'sine', 0.008);
        tone(f * 4.15, 0.004, ring * 0.18, 'sine', 0.004);
        tone(f * 1.5, 0.15, ring * 0.75, 'sine', 0.013);
        tone(f * 1.5 * 2.32, 0.15, ring * 0.3, 'sine', 0.003);
        return;
      }
      noise(0, 0.015, 0.03, { freq: 3000, filter: 'highpass' });
      if (kind === 'synth') {
        tone(f, 0.005, ring, 'square', 0.014, { soften: 3000 });
        tone(f * 1.5, 0.005, ring * 0.7, 'sine', 0.012);
        return;
      }
      if (kind === 'rusty') {
        tone(f, 0.005, ring, 'triangle', 0.035);
        tone(f * 1.37, 0.005, ring * 0.5, 'sine', 0.012);     // out of tune
        noise(0.005, 0.12, 0.02, { freq: f, q: 3 });           // a rattle
        return;
      }
      tone(f, 0.005, ring, 'sine', 0.045);
      tone(f * 2.76, 0.005, ring * 0.4, 'sine', 0.012);        // a bell's bright overtone
      tone(f * 5.4, 0.005, ring * 0.15, 'sine', kind === 'bright' ? 0.01 : 0.005);
      if (kind === 'grand' || kind === 'glass') tone(f * 1.002, 0.01, ring, 'sine', 0.02);   // a slow shimmer
    },
    // One blip of a receptionist's voice (a few per line as the words appear).
    voice(data, tier = 1) {
      const [type, lo, hi, len, vol] = DESK_VOICE[tier] || DESK_VOICE[1];
      const f = lo + Math.random() * (hi - lo);
      if (tier === 0) noise(0, 0.03, 0.02, { freq: 900, q: 6 });   // the clack of a jaw
      if (tier === 6) {
        // the ghost: a soft "hoo" that swells in and drifts up, in a whisper of breath
        tone(f, 0, len, 'sine', vol, { attack: len * 0.45, to: f * 1.05 });
        noise(0, len * 0.9, vol * 0.3, { freq: f * 3, q: 1.4, attack: len * 0.45 });
        return;
      }
      tone(f, 0, len, type, vol, { soften: type === 'square' ? 1800 : undefined });
    },
    // The doors slide open: a soft mechanical whoosh and a low motor hum.
    doorOpen() {
      noise(0, 0.75, 0.05, { freq: 350, to: 1400, q: 0.8, attack: 0.15 });
      tone(70, 0, 0.7, 'triangle', 0.05, { to: 90, attack: 0.1 });
    },
    // ...and close again, ending in a gentle thud (a soft bump, not a slam).
    doorClose() {
      noise(0, 0.7, 0.05, { freq: 1400, to: 350, q: 0.8, attack: 0.1 });
      tone(90, 0, 0.65, 'triangle', 0.05, { to: 70, attack: 0.1 });
      tone(110, 0.68, 0.18, 'sine', 0.04, { to: 45, attack: 0.012 });
      noise(0.68, 0.08, 0.02, { freq: 220, filter: 'lowpass', attack: 0.01 });
    },

    // Condemned Lobby: a rat scurries across the floor, squeaking.
    rat(duration = 5) {
      const squeak = (at) => {
        tone(2600, at, 0.07, 'sine', 0.04, { to: 3400 });
        tone(3000, at + 0.1, 0.06, 'sine', 0.035, { to: 3800 });
      };
      squeak(0.4);
      squeak(duration * 0.45);
      squeak(duration * 0.45 + 0.35);
      for (let t = 0.3; t < duration - 0.3; t += 0.11) noise(t, 0.03, 0.012, { freq: 4000, q: 2 }); // tiny paws
    },

    // Walk-up Offices: the desk phone rings twice. Nobody answers.
    phone() {
      for (const start of [0, 0.6, 2, 2.6]) {
        for (let t = 0; t < 0.4; t += 0.05) {
          tone(1150, start + t, 0.025, 'square', 0.025);
          tone(1450, start + t + 0.025, 0.025, 'square', 0.025);
        }
      }
    },

    // Grand Hotel: the grand piano plays a little waltz by itself.
    piano() {
      const beat = 0.27;
      const melody = [ // [note, beat, length in beats]
        [76, 0, 1], [79, 1, 1], [84, 2, 1], [83, 3, 2], [79, 5, 1],
        [77, 6, 1], [81, 7, 1], [86, 8, 1], [84, 9, 2], [81, 11, 1],
        [79, 12, 1], [76, 13, 1], [72, 14, 1], [74, 15, 1], [71, 16, 1], [72, 17, 3],
      ];
      for (const [note, at, len] of melody) {
        tone(hz(note), at * beat, len * beat * 1.6, 'triangle', 0.07);
        tone(hz(note + 12), at * beat, len * beat * 0.8, 'sine', 0.012); // a little sparkle on top
      }
      // Oom-pah-pah: a low note on each bar's first beat, chord notes on the other two.
      const bass = [[48, 0], [55, 1], [55, 2], [43, 3], [50, 4], [50, 5], [50, 6], [57, 7], [57, 8],
        [45, 9], [52, 10], [52, 11], [48, 12], [55, 13], [55, 14], [43, 15], [50, 16], [48, 17]];
      for (const [note, at] of bass) {
        const last = at === 17;
        tone(hz(note), at * beat, beat * (last ? 3 : 1.2), 'triangle', at % 3 === 0 ? 0.045 : 0.025);
      }
    },

    // Sky Tower: a helicopter chops past the windows.
    helicopter(duration = 6) {
      const step = 0.075;
      for (let t = 0; t < duration; t += step) {
        const near = Math.sin(Math.PI * t / duration); // loudest as it passes
        noise(t, 0.06, 0.004 + 0.05 * near * near, { freq: 160 + 40 * near, filter: 'lowpass', q: 2 });
      }
      tone(220, 0, duration, 'sawtooth', 0.004, { to: 180, attack: duration / 2 });
    },

    // Penthouse Suites: a bottle of champagne pops, fizzes, and two glasses clink.
    champagne() {
      noise(0.6, 0.05, 0.05, { freq: 2500, filter: 'highpass' });
      tone(900, 0.6, 0.08, 'sine', 0.06, { to: 250 });
      noise(0.65, 1.6, 0.025, { freq: 6000, q: 0.7, attack: 0.05 });
      tone(2637, 2.3, 0.9, 'triangle', 0.035);
      tone(3136, 2.32, 0.8, 'sine', 0.025);
    },

    // Orbital Deck: the robot receptionist chirps hello.
    robot() {
      let at = 0;
      for (let i = 0; i < 10; i++) {
        const from = 500 + Math.random() * 1500;
        const to = from * (Math.random() < 0.5 ? 0.6 : 1.7);
        const len = 0.05 + Math.random() * 0.09;
        tone(from, at, len, Math.random() < 0.5 ? 'square' : 'sine', 0.03, { to });
        at += len + 0.03 + (i === 4 ? 0.25 : 0);
      }
    },

    // Spirit Realm: a harp sweeps upward and the air shimmers.
    harp() {
      const scale = [0, 2, 4, 7, 9];
      for (let i = 0; i < 15; i++) {
        const note = 60 + 12 * Math.floor(i / 5) + scale[i % 5];
        tone(hz(note), i * 0.075, 1.6, 'triangle', 0.035);
        tone(hz(note + 12), i * 0.075, 0.6, 'sine', 0.01);
      }
      for (const note of [84, 88, 91, 96]) tone(hz(note), 1.2, 2, 'sine', 0.012, { attack: 0.6 });
    },
  };

  // ---------- the climb's scale ----------
  
  // ---------- zone stings: about a second of each zone's lobby surprise ----------
  const stings = {
    // Walk-up Offices: a quick double ring of the desk phone
    1() {
      for (const start of [0, 0.5]) {
        for (let t = 0; t < 0.36; t += 0.05) {
          tone(1150, start + t, 0.025, 'square', 0.04, { soften: 4000 });
          tone(1450, start + t + 0.025, 0.025, 'square', 0.04, { soften: 4000 });
        }
      }
    },
    // Grand Hotel: the waltz's opening flourish (E G C' B), with its oom-pah-pah
    2() {
      const beat = 0.22;
      for (const [note, at, len] of [[76, 0, 1], [79, 1, 1], [84, 2, 1], [83, 3, 2.5]]) {
        tone(hz(note), at * beat, len * beat * 1.6, 'triangle', 0.032);
        tone(hz(note + 12), at * beat, len * beat * 0.8, 'sine', 0.006);
      }
      for (const [note, at] of [[48, 0], [55, 1], [55, 2], [43, 3]]) tone(hz(note), at * beat, beat * (at === 3 ? 2.5 : 1.2), 'triangle', at % 3 === 0 ? 0.021 : 0.011);
    },
    // Sky Tower: a helicopter whooshes past the car
    3() {
      const len = 1.3;
      for (let t = 0; t < len; t += 0.07) {
        const near = Math.sin(Math.PI * t / len);
        noise(t, 0.055, 0.01 + 0.12 * near * near, { freq: 160 + 60 * near, filter: 'lowpass', q: 2 });
      }
      noise(0, len, 0.04, { freq: 500, to: 2200, q: 0.7, attack: len * 0.5 });   // the air it pushes past
      tone(230, 0, len, 'sawtooth', 0.008, { to: 170, attack: len / 2 });
    },
    // Penthouse Suites: a champagne pop, a little fizz and a clink
    4() {
      noise(0, 0.05, 0.035, { freq: 2500, filter: 'highpass' });
      tone(900, 0, 0.08, 'sine', 0.04, { to: 250 });
      noise(0.05, 0.6, 0.014, { freq: 6000, q: 0.7, attack: 0.05 });
      tone(2637, 0.5, 0.7, 'triangle', 0.024);
      tone(3136, 0.52, 0.6, 'sine', 0.016);
    },
    // Orbital Deck: the robot receptionist's chirp (always the same one)
    5() {
      let at = 0;
      for (const [from, to, len, type] of [[900, 1500, 0.08, 'square'], [1600, 950, 0.06, 'sine'], [700, 1200, 0.1, 'square'], [1800, 1100, 0.07, 'sine'], [1100, 1900, 0.12, 'sine']]) {
        tone(from, at, len, type, 0.035, { to, soften: type === 'square' ? 3500 : undefined });
        at += len + 0.04;
      }
    },
    // Spirit Realm: a choir-like swell (an "aah" chord: each voice two sines a
    // hair apart, so they shimmer, with a soft reed on top) and a harp sweep up
    // through it. The fast replay gets a quick version.
    6({ quick = false } = {}) {
      const swell = quick ? 0.12 : 0.5;
      const length = quick ? 0.6 : 1.75;
      for (const [note, level] of [[60, 1], [67, 0.9], [72, 0.8], [76, 0.75], [79, 0.6]]) {
        const f = hz(note);
        tone(f, 0, length, 'sine', 0.0085 * level, { attack: swell });
        tone(f * 1.0035, 0.02, length, 'sine', 0.0075 * level, { attack: swell });
        tone(f * 2, 0.04, length * 0.9, 'triangle', 0.0022 * level, { attack: swell, soften: 1600 });
      }
      const scale = [0, 2, 4, 7, 9];
      const notes = quick ? 6 : 11;
      const from = quick ? 0.05 : 0.22;
      const gap = quick ? 0.03 : 0.05;
      for (let i = 0; i < notes; i++) {
        const note = 72 + 12 * Math.floor(i / 5) + scale[i % 5];
        tone(hz(note), from + i * gap, quick ? 0.45 : 0.85, 'triangle', 0.02);
        tone(hz(note + 12), from + i * gap, quick ? 0.25 : 0.4, 'sine', 0.005);
      }
    },
  };

  // ---------- the right-answer bell ----------
  let recentChimes = [];   // AudioContext times of the latest chimes
  // Step n of a major pentatonic scale from C5 (C D E G A, then the next octave up)
  const PENTA = [0, 2, 4, 7, 9];
  const pentatonic = (n) => 523.25 * 2 ** ((PENTA[n % 5] + 12 * Math.floor(n / 5)) / 12);
  // One struck bell note at `freq`, in the zone's voice.
  function bell(freq, start, volume, tier) {
    if (tier === 0) {
      // a slightly rusty bell: out-of-tune overtones, a beat between two fundamentals, a scrape
      tone(freq, start, 0.45, 'sine', volume);
      tone(freq * 1.013, start, 0.4, 'sine', volume * 0.5);
      tone(freq * 2.13, start, 0.22, 'sine', volume * 0.35);
      tone(freq * 2.92, start, 0.12, 'triangle', volume * 0.22, { soften: 3000 });
      noise(start, 0.03, volume * 0.5, { freq: freq * 3, q: 4 });
    } else if (tier <= 4) {
      // warmer and brassier the higher the zone: longer ring, and a soft brass edge
      const ring = 0.5 + 0.08 * tier;
      tone(freq, start, ring, 'sine', volume);
      tone(freq * 2, start, ring * 0.6, 'sine', volume * 0.3);
      tone(freq * 3, start, ring * 0.35, 'triangle', volume * 0.12);
      tone(freq, start, ring * 0.45, 'square', volume * 0.09 * tier, { soften: 1100 + 350 * tier, attack: 0.006 });
    } else if (tier === 5) {
      // a synth bell: detuned saws through a soft filter, a sine an octave up
      tone(freq, start, 0.35, 'sawtooth', volume * 0.45, { soften: 2600 });
      tone(freq * 1.008, start, 0.35, 'sawtooth', volume * 0.35, { soften: 2600 });
      tone(freq * 2, start, 0.28, 'sine', volume * 0.4);
    } else {
      // a harp: a plucked string that dies away quickly, with its first overtones
      tone(freq, start, 0.55, 'triangle', volume * 0.9);
      tone(freq * 2, start, 0.3, 'sine', volume * 0.3);
      tone(freq * 3, start, 0.18, 'sine', volume * 0.12);
    }
  }

  // ---------- the Spirit Realm's ringing chord ----------
  // During a song up there, each right answer adds its note to a soft chord that
  // keeps ringing quietly under the music, and fades away with the music when
  // the song ends (game.js calls padFade then). Its notes are the right-answer
  // bell's pentatonic ones (C D E G A), each always in the same place in an open
  // stack of fifths, C4 G4 D5 A5 E6, so even all five never crowd into a
  // cluster: at most five notes, no two closer than a fifth. Each note is two
  // sines a hair apart (a slow shimmer, nothing buzzy), blooming in after its
  // bell, the higher ones softer.
  const PAD = {
    notes: [60, 74, 88, 67, 81],        // by scale step (C, D, E, G, A): its place in the stack
    levels: [1, 0.72, 0.5, 0.86, 0.6],   // (softer the higher they sit)
    level: 0.007,                        // a note's level: all five together sit about 20 dB under the music
    swell: 1.4,                          // seconds for a note to bloom in
  };
  let pad = null;   // the chord ringing now: { bus, level, voices: Map(scale step -> its two oscillators) }
  function padNote(step, at = 0) {
    if (off()) return;
    const k = ((step % 5) + 5) % 5;
    const now = ctx.currentTime;
    if (!pad) {
      const bus = ctx.createGain();
      bus.gain.setValueAtTime(1, now);
      bus.connect(Mixer.effectsInput());
      pad = { bus, level: 1, voices: new Map() };
    }
    if (pad.voices.has(k)) return;   // that note is already ringing
    const f = hz(PAD.notes[k]);
    const t0 = now + at;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(PAD.level * PAD.levels[k], t0 + PAD.swell);
    gain.connect(pad.bus);
    const oscs = [f, f * 1.0012].map((freq) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      osc.connect(gain);
      osc.start(t0);
      return osc;
    });
    pad.voices.set(k, oscs);
  }
  // Glide the chord's level to `to` over `seconds` (0 to fade it away, which also stops it).
  function padTo(to, seconds) {
    if (!pad || !ctx) return;
    const { bus, voices, level } = pad;
    const p = bus.gain;
    const now = ctx.currentTime;
    if (p.cancelScheduledValues) p.cancelScheduledValues(now);
    seconds = Math.max(0.02, seconds);
    if (to <= 0 && p.setValueCurveAtTime) {
      // eased like the music's own fade (Mixer.fadeTo): even steps to the ear
      const steps = Math.max(8, Math.round(seconds * 30));
      const curve = new Float32Array(steps + 1);
      for (let i = 0; i <= steps; i++) { const x = 1 - i / steps; curve[i] = level * x * x; }
      p.setValueCurveAtTime(curve, now + 0.005, seconds);
    } else {
      p.setValueAtTime(level, now);
      p.linearRampToValueAtTime(Math.max(0, to), now + seconds);
    }
    if (to > 0) { pad.level = to; return; }
    for (const oscs of voices.values()) for (const osc of oscs) osc.stop(now + seconds + 0.1);
    pad = null;
  }

  return {
    init,
    // Effects are off when their volume slider is at 0 (see Mixer.setEffectsVolume).
    isMuted() { return Mixer.effectsVolume() <= 0; },

    // The elevator "ding". It sounds richer in the fancier parts of the building;
    // in the Spirit Realm it's a soft chord strummed on a harp instead.
    ding(tier = 0) {
      if (tier >= 6) {
        // an open C chord with an added D (C G D E G C, low to high), strummed
        // upward, each string a plucked triangle with a faint octave above it
        HARP_STRUM.forEach((note, i) => {
          const at = i * 0.045;
          tone(hz(note), at, 1.9 - i * 0.12, 'triangle', 0.03 - i * 0.002);
          tone(hz(note + 12), at, 0.5, 'sine', 0.006);
        });
        tone(hz(84), 0.3, 1.6, 'sine', 0.007, { attack: 0.2 });   // and a breath of air on top
        return;
      }
      if (tier === 0) {
        tone(1175, 0, 0.18, 'square', 0.045, { soften: 3000 });
        tone(988, 0.1, 0.35, 'square', 0.035, { soften: 3000 }); // a slightly sour old bell
        return;
      }
      tone(1319, 0, 0.25, 'square', 0.05, { soften: 3500 });
      tone(1047, 0.12, 0.5, 'square', 0.05, { soften: 3500 });
      if (tier >= 3) tone(1568, 0.12, 0.5, 'triangle', 0.04);
      if (tier >= 5) tone(2093, 0.24, 0.6, 'triangle', 0.03);
    },

    // Elevator doors sliding open (true) or shut (false).
    doors(opening) {
      if (opening) lobby.doorOpen();
      else lobby.doorClose();
    },

    // Play one of the lobby's sounds by name ("doorOpen", "piano", ...).
    lobby(name, tier, data) {
      currentGroup = 'lobby';
      if (name === 'ding') this.ding(tier);
      else if (lobby[name]) lobby[name](data, tier);
      currentGroup = null;
    },

    // Stop every sound in a group right away.
    hush(group) {
      for (const node of groups[group] || []) {
        try { node.stop(); } catch (e) { /* already stopped */ }
      }
      if (groups[group]) groups[group].clear();
    },

    // A wrong guess: still a buzz, with the rasp filtered down.
    buzz() {
      tone(110, 0, 0.3, 'sawtooth', 0.05, { soften: 1400 });
      tone(117, 0, 0.3, 'square', 0.025, { soften: 1400 });
    },

    // The countdown tick: a filtered square, so it clicks without stabbing.
    tick() { tone(880, 0, 0.05, 'square', 0.036, { soften: 1800 }); },

    // A tiny blip for each floor the elevator passes: a triangle wave (the soft
    // chiptune voice). On a big climb they come thick and fast, so each one in a
    // row is a little quieter than the last, down to half: they can't pile up.
    // (The second argument, the climb's target, is accepted and not used.)
    blip(floor) {
      const now = performance.now();
      if (now - lastBlip < 45) return; // don't machine-gun on big jumps
      blipRun = now - lastBlip < 250 ? blipRun + 1 : 0;
      lastBlip = now;
      const ease = Math.max(0.5, 1 - blipRun * 0.03);
      tone(330 + (floor % 12) * 40, 0, 0.04, 'triangle', 0.028 * ease);
    },

    // A right answer: a short bell, bigger the more it's worth: 'small' one
    // note, 'medium' two, 'big' a bright little chord. `step` counts the
    // song's answers so far: each starts one step higher on a pentatonic scale
    // (no note in it can clash badly with whatever key the song is in), so a
    // good song builds a rising tune. It sits a few dB under the arrival ding,
    // which comes once a song. The bell follows the zone: rusty in the
    // Condemned Lobby, warmer and brassier higher up, a synth in the Orbital
    // Deck, a harp in the Spirit Realm. `at`: seconds from now (to land on a
    // beat). Several close together are each a little quieter, so they can't
    // pile up into something loud.
    chime(size = 'small', step = 0, tier = 0, at = 0) {
      if (off()) return;
      const now = ctx.currentTime;
      recentChimes = recentChimes.filter((t) => t > now - 0.6);
      const crowd = recentChimes.length;
      recentChimes.push(now + at);
      const level = 1 / (1 + 0.35 * crowd);
      const s = Math.min(step, 10);
      const notes = size === 'big' ? [s, s + 2, s + 4] : size === 'medium' ? [s, s + 3] : [s];
      notes.forEach((n, i) => {
        // the chord rings together (a harp strums it); the two notes of a medium one follow each other
        const t = at + (size === 'big' ? (tier >= 6 ? i * 0.035 : 0) : i * 0.09);
        bell(pentatonic(n), t, (size === 'big' ? 0.026 : 0.036) * level * (tier === 5 ? 1.8 : tier >= 6 ? 1.3 : 1), tier);
      });
      if (size === 'big') tone(pentatonic(s) * 2, at + 0.02, 0.5, 'sine', 0.01 * level, { attack: 0.01 }); // a little sparkle on top
      if (tier >= 6) padNote(s, at);   // and in the Spirit Realm, its note joins the ringing chord
    },

    // The Spirit Realm's ringing chord (see padNote): it fades away with the
    // music at the end of a song (`seconds`, the music's own fade), dips with
    // the music as the doors shut (-6 dB, like Mixer.muffle), and stops when a
    // ride is left or a new song starts.
    padFade(seconds) { padTo(0, seconds); },
    padMuffle(seconds = 0.45) { padTo(0.5, seconds); },
    padStop() { padTo(0, 0.25); },
    padNotes() { return pad ? [...pad.voices.keys()] : []; },   // which scale steps are ringing (for tests)

    // Entering a new zone on the climb: a short, quiet sting made from that
    // zone's lobby surprise. A new one cuts off the last (a climb can cross two).
    // { quick: true } on the fast replay (the Spirit Realm's is shorter then).
    sting(tier, options = {}) {
      this.hush('sting');
      if (!stings[tier]) return;
      currentGroup = 'sting';
      stings[tier](options);
      currentGroup = null;
    },

    // The Ascension (a perfect song, see game.js): a breath of air rising, a
    // harp sweeping up two and a half octaves and a soft choir chord (an
    // "aah": each voice two sines a hair apart, so they shimmer, with a quiet
    // reed an octave up) swelling under it, then a high glint at the top.
    // About 2.8 s, starting `at` seconds from now. It has a gain of its own, so
    // ascensionStop() (a skip) can fade it out quickly instead of clicking off.
    ascension({ at = 0 } = {}) {
      this.ascensionStop(0);
      if (off()) return;
      const bus = ctx.createGain();
      bus.gain.value = 1;
      bus.connect(Mixer.effectsInput());
      ascensionBus = bus;
      currentGroup = 'ascension';
      output = bus;
      try {
        noise(at, 1.3, 0.008, { freq: 700, to: 7000, q: 0.6, attack: 0.5 });   // air, rising
        for (const [note, level] of ASCENSION.choir) {
          const f = hz(note);
          tone(f, at, ASCENSION.hold, 'sine', 0.0095 * level, { attack: ASCENSION.swell });
          tone(f * 1.0035, at + 0.03, ASCENSION.hold, 'sine', 0.0085 * level, { attack: ASCENSION.swell });
          tone(f * 2, at + 0.06, ASCENSION.hold * 0.85, 'triangle', 0.0024 * level, { attack: ASCENSION.swell, soften: 1600 });
        }
        const scale = [0, 2, 4, 7, 9];
        for (let i = 0; i < ASCENSION.harp; i++) {
          const note = 60 + 12 * Math.floor(i / 5) + scale[i % 5];
          const start = at + 0.08 + i * ASCENSION.gap;
          tone(hz(note), start, 1.1, 'triangle', 0.019);
          tone(hz(note + 12), start, 0.45, 'sine', 0.005);
        }
        const top = at + 0.08 + ASCENSION.harp * ASCENSION.gap + 0.05;
        tone(hz(96), top, 1.2, 'sine', 0.012);          // the glint at the top
        tone(hz(96) * 1.0019, top + 0.01, 1.2, 'sine', 0.008);
        tone(hz(103), top + 0.12, 0.9, 'sine', 0.006);
      } finally {
        output = null;
        currentGroup = null;
      }
    },
    // Cut the Ascension's sounds short (a skip): faded out over `fade` seconds.
    ascensionStop(fade = 0.08) {
      const bus = ascensionBus;
      ascensionBus = null;
      if (!bus || !ctx) { this.hush('ascension'); return; }
      const t = ctx.currentTime;
      bus.gain.cancelScheduledValues(t);
      bus.gain.setValueAtTime(bus.gain.value, t);
      bus.gain.linearRampToValueAtTime(0, t + fade);
      const done = () => { this.hush('ascension'); bus.disconnect(); };
      if (fade <= 0) done();
      else setTimeout(done, (fade + 0.04) * 1000);
    },

    fanfare() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.22, 'square', 0.05, { soften: 4000 }));
      tone(1047, 0.36, 0.5, 'triangle', 0.05);
    },
  };
})();
