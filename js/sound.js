/*
 * sound.js — chiptune sound effects, made on the fly with the Web Audio API.
 * No sound files needed: each effect is a few beeps from a "square wave",
 * the same kind of tone old game consoles made.
 */
const Sfx = (() => {
  let ctx = null;
  let muted = false;
  let lastBlip = 0;

  // Browsers only allow sound after the player clicks something,
  // so the game calls init() from the Start button.
  function init() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!ctx && AudioCtx) ctx = new AudioCtx();
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }

  function tone(freq, start, duration, type = 'square', volume = 0.06) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t0 = ctx.currentTime + start;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  return {
    init,
    setMuted(value) { muted = value; },
    isMuted() { return muted; },

    // The elevator "ding". It sounds richer in the fancier parts of the building.
    ding(tier = 0) {
      if (tier === 0) {
        tone(1175, 0, 0.18, 'square', 0.05);
        tone(988, 0.1, 0.35, 'square', 0.04); // a slightly sour old bell
        return;
      }
      tone(1319, 0, 0.25);
      tone(1047, 0.12, 0.5);
      if (tier >= 3) tone(1568, 0.12, 0.5, 'triangle', 0.04);
      if (tier >= 5) tone(2093, 0.24, 0.6, 'triangle', 0.03);
      if (tier >= 6) { tone(2637, 0.36, 0.9, 'sine', 0.03); tone(3136, 0.5, 1.1, 'sine', 0.02); } // a heavenly shimmer
    },

    buzz() {
      tone(110, 0, 0.3, 'sawtooth', 0.06);
      tone(117, 0, 0.3, 'square', 0.03);
    },

    tick() { tone(880, 0, 0.05, 'square', 0.035); },

    // A tiny blip for each floor the elevator passes.
    blip(floor) {
      const now = performance.now();
      if (now - lastBlip < 45) return; // don't machine-gun on big jumps
      lastBlip = now;
      tone(330 + (floor % 12) * 40, 0, 0.04, 'square', 0.025);
    },

    fanfare() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.22));
      tone(1047, 0.36, 0.5, 'triangle', 0.05);
    },
  };
})();
