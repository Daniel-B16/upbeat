/*
 * mixer.js — one sound mix for the whole game.
 *
 * Music and sound effects share one Web Audio context:
 *
 *   <audio> preview ─► analyser ─► level ─► fade ─► music volume ─┐
 *                     (measures)  (evens out  (in/out)  (slider)  ├─► master ─► limiter ─► speakers
 *   sound effects ─────────────────────────────► effects volume ──┘
 *                                                  (slider)
 *
 * - The analyser sits before everything else, so it hears the preview as it
 *   was mastered. It measures each song's loudness in its first moments so the
 *   "level" gain can nudge loud and quiet previews toward one target, and it's
 *   there for anything else that wants to listen to the music (see
 *   Mixer.musicAnalyser(): a later change can use it to make the building
 *   react to the beat).
 * - The limiter is a gentle DynamicsCompressor: it only leans on peaks, so
 *   music and effects together can't stack up into something harsh.
 * - Without Web Audio (or if the preview can't be routed), the <audio>
 *   element's own volume is used instead, with the same fades done in steps.
 *
 * Browsers only start audio after a tap, so the game calls Mixer.unlock()
 * from one.
 */
const MIX = {
  fadeIn: 1.2,          // seconds: each song fades in from silence
  fadeOut: 0.8,         // seconds: and fades out when it ends
  measureFrom: 0.15,    // seconds into a song before measuring starts
  measureFor: 1.5,      // seconds of it to measure
  targetDb: -16,        // the loudness (average level, dBFS) every song is nudged toward
  minNudgeDb: -6,       // never turned down more than this…
  maxNudgeDb: 3,        // …or up more than this
  nudgeSmooth: 0.4,     // seconds: how gently the nudge is applied (a time constant)
  silenceDb: -50,       // quieter moments than this don't count toward a song's loudness
  master: 0.9,
  // The limiter: gentle, just catching peaks.
  limiter: { threshold: -10, knee: 12, ratio: 4, attack: 0.004, release: 0.25 },
};

const Mixer = (() => {
  let ctx = null;
  let master = null;
  let limiter = null;
  let effectsBus = null;
  let musicBus = null;    // the music volume slider
  let fadeGain = null;
  let levelGain = null;
  let analyser = null;
  let musicEl = null;     // the <audio> element, once routed (or tried)
  let routed = false;     // true when the music plays through the mix

  let musicVolume = 0.5;
  let effectsVolume = 0.7;
  let fallbackFade = 1;   // without Web Audio: the fade, applied to the element's volume
  let fallbackTimer = null;
  let song = 0;           // bumps for each song, so stale fades and measurements stop
  let measured = null;    // { db, nudgeDb } for the current song, once measured
  let measureTimer = null;

  const AudioCtx = () => (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) || null;
  const dbToGain = (db) => Math.pow(10, db / 20);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  // How far to nudge a song measured at `db`: toward the target, within the limits.
  const nudgeFor = (db) => clamp(MIX.targetDb - db, MIX.minNudgeDb, MIX.maxNudgeDb);

  // Make (or wake) the one audio context. Call from a tap or key press.
  function unlock() {
    const Ctx = AudioCtx();
    if (!ctx && Ctx) {
      try {
        // Keep playing with the ringer switch on silent (iPhone, Safari 17+).
        if (navigator.audioSession) navigator.audioSession.type = 'playback';
        ctx = new Ctx();
        limiter = ctx.createDynamicsCompressor();
        const L = MIX.limiter;
        limiter.threshold.value = L.threshold;
        limiter.knee.value = L.knee;
        limiter.ratio.value = L.ratio;
        limiter.attack.value = L.attack;
        limiter.release.value = L.release;
        master = ctx.createGain();
        master.gain.value = MIX.master;
        master.connect(limiter).connect(ctx.destination);
        effectsBus = ctx.createGain();
        effectsBus.gain.value = effectsVolume;
        effectsBus.connect(master);
      } catch (err) {
        ctx = null;
      }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  // Route the <audio> element through the mix (once; an element can only be routed once).
  function attachMusic(el) {
    if (musicEl === el) return routed;
    musicEl = el;
    if (!unlock()) { applyFallback(); return false; }
    try {
      analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.6;
      levelGain = ctx.createGain();
      fadeGain = ctx.createGain();
      fadeGain.gain.value = 0;
      musicBus = ctx.createGain();
      musicBus.gain.value = musicVolume;
      ctx.createMediaElementSource(el).connect(analyser);
      analyser.connect(levelGain).connect(fadeGain).connect(musicBus).connect(master);
      el.volume = 1;
      routed = true;
    } catch (err) {
      routed = false; // fall back to the element's own volume
      analyser = null;
      applyFallback();
    }
    return routed;
  }

  // Hold an AudioParam where it is right now, so a new ramp starts from there.
  function hold(param) {
    const now = ctx.currentTime;
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
    else { const v = param.value; param.cancelScheduledValues(now); param.setValueAtTime(v, now); }
  }
  // Glide a gain to a value; quick by default, so slider moves don't click.
  function glide(param, value, seconds = 0.03) {
    hold(param);
    param.linearRampToValueAtTime(value, ctx.currentTime + seconds);
  }

  function applyFallback() {
    if (musicEl && !routed) musicEl.volume = clamp(musicVolume * fallbackFade, 0, 1);
  }
  function fallbackRamp(to, seconds, then) {
    clearInterval(fallbackTimer);
    const from = fallbackFade;
    const steps = Math.max(1, Math.round(seconds / 0.05));
    let i = 0;
    fallbackTimer = setInterval(() => {
      i++;
      fallbackFade = from + (to - from) * (i / steps);
      applyFallback();
      if (i >= steps) { clearInterval(fallbackTimer); if (then) then(); }
    }, 50);
  }

  // ---------- each song: fade in, measure, nudge ----------
  // Call as the song starts playing.
  function startSong() {
    const mine = ++song;
    clearInterval(measureTimer);
    measured = null;
    if (!routed) {
      fallbackFade = 0;
      applyFallback();
      fallbackRamp(1, MIX.fadeIn);
      return;
    }
    const now = ctx.currentTime;
    levelGain.gain.cancelScheduledValues(now);
    levelGain.gain.setValueAtTime(1, now);            // every song starts un-nudged
    fadeGain.gain.cancelScheduledValues(now);
    fadeGain.gain.setValueAtTime(0, now);
    fadeGain.gain.linearRampToValueAtTime(1, now + MIX.fadeIn);
    // Measure the preview's own level (before any gain) for a moment, then nudge it.
    const frame = new Float32Array(analyser.fftSize);
    const squares = [];
    const started = performance.now();
    measureTimer = setInterval(() => {
      if (mine !== song) { clearInterval(measureTimer); return; }
      const t = (performance.now() - started) / 1000;
      if (t < MIX.measureFrom) return;
      analyser.getFloatTimeDomainData(frame);
      let sum = 0;
      for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
      const meanSquare = sum / frame.length;
      if (10 * Math.log10(meanSquare || 1e-12) > MIX.silenceDb) squares.push(meanSquare);
      if (t >= MIX.measureFrom + MIX.measureFor) {
        clearInterval(measureTimer);
        if (!squares.length) { measured = { db: null, nudgeDb: 0 }; return; }
        const db = 10 * Math.log10(squares.reduce((a, b) => a + b, 0) / squares.length);
        const nudgeDb = nudgeFor(db);
        measured = { db, nudgeDb };
        hold(levelGain.gain);
        levelGain.gain.setTargetAtTime(dbToGain(nudgeDb), ctx.currentTime, MIX.nudgeSmooth);
      }
    }, 50);
  }

  // Fade the music out, then `then()` (the game pauses it). A new song cancels it.
  function fadeOutSong(then) {
    const mine = ++song;
    clearInterval(measureTimer);
    const done = () => { if (mine === song && then) then(); };
    if (!routed) { fallbackRamp(0, MIX.fadeOut, done); return; }
    hold(fadeGain.gain);
    fadeGain.gain.linearRampToValueAtTime(0, ctx.currentTime + MIX.fadeOut);
    setTimeout(done, MIX.fadeOut * 1000);
  }

  return {
    unlock,
    attachMusic,
    startSong,
    fadeOutSong,
    context: () => ctx,
    // Where sound effects connect (null without Web Audio).
    effectsInput: () => (unlock(), effectsBus),
    musicRouted: () => routed,
    setMusicVolume(v) {
      musicVolume = clamp(Number(v) || 0, 0, 1);
      if (routed) glide(musicBus.gain, musicVolume); else applyFallback();
    },
    setEffectsVolume(v) {
      effectsVolume = clamp(Number(v) || 0, 0, 1);
      if (effectsBus) glide(effectsBus.gain, effectsVolume);
    },
    musicVolume: () => musicVolume,
    effectsVolume: () => effectsVolume,
    // The music as the preview delivers it, before any of the game's gains.
    // Reusable: anything that wants to follow the music (a beat, a level meter) reads it.
    musicAnalyser: () => analyser,
    // The current song's loudness measurement: { db, nudgeDb }, or null until measured.
    measurement: () => measured,
    // For checks: the gains in the music chain right now.
    levels: () => (routed ? { level: levelGain.gain.value, fade: fadeGain.gain.value, music: musicBus.gain.value, effects: effectsBus.gain.value }
      : { fade: fallbackFade, music: musicVolume, effects: effectsVolume, element: musicEl ? musicEl.volume : null }),
    nudgeFor,
    MIX,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = { Mixer, MIX };
