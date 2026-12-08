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
    out.connect(gain).connect(Mixer.effectsInput());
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
    src.connect(shape).connect(gain).connect(Mixer.effectsInput());
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + duration + 0.05);
    remember(src);
  }

  // A note number (60 = middle C) to a frequency in Hz.
  const hz = (note) => 440 * Math.pow(2, (note - 69) / 12);

  // ---------- the lobby: the elevator arriving and each zone's surprise ----------
  const lobby = {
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

  return {
    init,
    // Effects are off when their volume slider is at 0 (see Mixer.setEffectsVolume).
    isMuted() { return Mixer.effectsVolume() <= 0; },

    // The elevator "ding". It sounds richer in the fancier parts of the building.
    ding(tier = 0) {
      if (tier === 0) {
        tone(1175, 0, 0.18, 'square', 0.045, { soften: 3000 });
        tone(988, 0.1, 0.35, 'square', 0.035, { soften: 3000 }); // a slightly sour old bell
        return;
      }
      tone(1319, 0, 0.25, 'square', 0.05, { soften: 3500 });
      tone(1047, 0.12, 0.5, 'square', 0.05, { soften: 3500 });
      if (tier >= 3) tone(1568, 0.12, 0.5, 'triangle', 0.04);
      if (tier >= 5) tone(2093, 0.24, 0.6, 'triangle', 0.03);
      if (tier >= 6) { tone(2637, 0.36, 0.9, 'sine', 0.03); tone(3136, 0.5, 1.1, 'sine', 0.02); } // a heavenly shimmer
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
      else if (lobby[name]) lobby[name](data);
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
    blip(floor) {
      const now = performance.now();
      if (now - lastBlip < 45) return; // don't machine-gun on big jumps
      blipRun = now - lastBlip < 250 ? blipRun + 1 : 0;
      lastBlip = now;
      const ease = Math.max(0.5, 1 - blipRun * 0.03);
      tone(330 + (floor % 12) * 40, 0, 0.04, 'triangle', 0.028 * ease);
    },

    fanfare() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.22, 'square', 0.05, { soften: 4000 }));
      tone(1047, 0.36, 0.5, 'triangle', 0.05);
    },
  };
})();
