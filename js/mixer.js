/*
 * mixer.js — one sound mix for the whole game.
 *
 * Music and sound effects share one Web Audio context:
 *
 *   <audio> preview ─► analyser ─► level ─► fade ─┬─► dry ────► muffle ─► music volume ─┐
 *                     (measures)  (evens out  (in/out) │             ▲   (lowpass   (slider)  ├─► master ─► limiter ─► speakers
 *                                                      └─► echo ─────┘    + gain)              │
 *                                                       (off unless a perfect song)            │
 *   sound effects ──────────────────────────────────────────────────────► effects volume ──┘
 *                                                                             (slider)
 *
 * - The analyser sits before everything else, so it hears the preview as it
 *   was mastered. It measures each song's loudness in its first moments so the
 *   "level" gain can nudge loud and quiet previews toward one target, and it's
 *   there for anything else that wants to listen to the music (see
 *   Mixer.musicAnalyser(): a later change can use it to make the building
 *   react to the beat).
 * - The muffle is a lowpass filter and a gain, wide open (no effect) normally.
 *   Mixer.muffle(amount, seconds) closes it: the music sounds as if it's
 *   outside the elevator, through its shut doors (used at the end of a song).
 *   Mixer.fadeTo(level, seconds, then) fades the music to any level over any
 *   time: the ride at the end of a song fades it out over the climb.
 * - The echo is a send, silent normally. Mixer.echo(true) opens it for a
 *   perfect song's Ascension: the music gets a big echo tail, repeats bouncing
 *   left and right on the beat (three-quarters of one when the beat is locked),
 *   each a little thinner than the last as a highpass in the loop rises, as if
 *   the music were floating up and away; the music itself dips a few dB under
 *   it (the "dry" gain, otherwise 1). Mixer.echo(false) mixes it back out
 *   and lets the tail ring away; { cut: true } stops it dead (a skip). The
 *   echo goes back in before the muffle, so its tail is muffled and faded with
 *   the music as the doors close.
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
  // The end of a song: the music heard from inside the elevator, its doors shut.
  muffleHz: 600,        // the lowpass, fully muffled
  muffleDb: -6,         // and the level drop, fully muffled
  openHz: 20000,        // the lowpass wide open (no effect)
  rideEndLevel: 0,      // where the music ends up when the car arrives (0: silence, then it stops)
  rideMinFade: 1,       // seconds: a short climb still fades over at least this long
  emptyFade: 1,         // seconds: with nothing banked, the fade after the doors shut
  recapLevel: 0.25,     // the song again, softly, under the recap (a share of the music volume)…
  recapIn: 1,           // …faded in over this many seconds once the doors are open (unmuffled)…
  recapOut: 0.5,        // …and out over this many when Next is pressed, before the next song fades in
  // The Ascension's echo (see echo()): how loud the send and the repeats are,
  // how much each repeat feeds the next, the repeats' spacing without a beat
  // (seconds) or with one (in beats), the loop's highpass (rising from…to over
  // `rise` seconds, so each repeat is thinner) and lowpass (soft repeats), how
  // wide the repeats bounce (−1…1), how far the music itself dips under them
  // (dB), and the fades in and out (seconds).
  echo: { send: 1, wet: 1, feedback: 0.6, time: 0.375, beats: 0.75, minTime: 0.18, maxTime: 0.9,
    highpassFrom: 120, highpassTo: 700, rise: 3, lowpass: 7000, spread: 0.7, duckDb: -5, fadeIn: 0.08, fadeOut: 0.8, cut: 0.025 },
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
  let muffleFilter = null;
  let muffleGain = null;
  let echoNodes = null;   // the echo send (see buildEcho), once the music is routed
  let dryGain = null;     // the music itself, past the echo's send (it dips a little while the echo plays)
  let echoOn = false;
  let echoUsed = false;   // on since it was last cut (its tail may still be ringing)
  let echoTimer = null;
  let muffled = 0;        // 0 open … 1 fully muffled (where the last muffle() is heading)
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
      muffleFilter = ctx.createBiquadFilter();
      muffleFilter.type = 'lowpass';
      muffleFilter.Q.value = 0.7;
      muffleFilter.frequency.value = openHz();
      muffleGain = ctx.createGain();
      musicBus = ctx.createGain();
      musicBus.gain.value = musicVolume;
      ctx.createMediaElementSource(el).connect(analyser);
      dryGain = ctx.createGain();
      analyser.connect(levelGain).connect(fadeGain).connect(dryGain).connect(muffleFilter).connect(muffleGain).connect(musicBus).connect(master);
      try { echoNodes = buildEcho(); } catch (err) { echoNodes = null; }   // (no echo is no loss)
      el.volume = 1;
      routed = true;
    } catch (err) {
      routed = false; // fall back to the element's own volume
      analyser = null;
      applyFallback();
    }
    return routed;
  }

  // ---------- the Ascension's echo ----------
  // A ping-pong delay: the send feeds a left delay, which feeds a right one,
  // which feeds the left again, each repeat a little quieter (feedback) and
  // thinner (the highpass), out through the return into the muffle.
  function buildEcho() {
    const E = MIX.echo;
    const send = ctx.createGain();
    send.gain.value = 0;
    const back = ctx.createGain();       // the return
    back.gain.value = E.wet;
    const sides = [-E.spread, E.spread].map((pan) => {
      const delay = ctx.createDelay(1.5);
      delay.delayTime.value = E.time;
      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = E.highpassFrom;
      highpass.Q.value = 0.5;
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = E.lowpass;
      lowpass.Q.value = 0.5;
      const feedback = ctx.createGain();
      feedback.gain.value = E.feedback;
      delay.connect(highpass).connect(lowpass);
      const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (panner) { panner.pan.value = pan; lowpass.connect(panner).connect(back); } else lowpass.connect(back);
      lowpass.connect(feedback);
      return { delay, highpass, feedback };
    });
    fadeGain.connect(send);
    send.connect(sides[0].delay);
    sides[0].feedback.connect(sides[1].delay);   // left → right
    sides[1].feedback.connect(sides[0].delay);   // right → left
    back.connect(muffleFilter);
    return { send, back, sides };
  }

  // The echo on (a perfect song's Ascension) or off. Options:
  //   beat – seconds per beat when the beat is locked (repeats land on it), else null
  //   cut  – with on = false: stop the echo dead, tail and all (a skip)
  // Without Web Audio it does nothing.
  function echo(on, { beat = null, cut = false } = {}) {
    if (!routed || !echoNodes) { echoOn = false; return false; }
    const E = MIX.echo;
    const { send, back, sides } = echoNodes;
    const now = ctx.currentTime;
    clearTimeout(echoTimer);
    if (on) {
      const time = clamp(beat ? beat * E.beats : E.time, E.minTime, E.maxTime);
      for (const side of sides) {
        side.delay.delayTime.cancelScheduledValues(now);
        side.delay.delayTime.setValueAtTime(time, now);
        side.feedback.gain.cancelScheduledValues(now);
        side.feedback.gain.setValueAtTime(E.feedback, now);
        const hp = side.highpass.frequency;
        hp.cancelScheduledValues(now);
        hp.setValueAtTime(E.highpassFrom, now);
        hp.exponentialRampToValueAtTime(E.highpassTo, now + E.rise);   // thinner and thinner: floating up
      }
      back.gain.cancelScheduledValues(now);
      back.gain.setValueAtTime(E.wet, now);
      glide(send.gain, E.send, E.fadeIn);
      glide(dryGain.gain, dbToGain(E.duckDb), E.fadeIn * 3);
      echoOn = true;
      echoUsed = true;
      return true;
    }
    echoOn = false;
    if (!cut) {   // mixed back out: no more goes in, and the tail rings away (muffled with the music)
      glide(send.gain, 0, E.fadeOut);
      glide(dryGain.gain, 1, E.fadeOut);
      return true;
    }
    glide(dryGain.gain, 1, E.cut);
    echoUsed = false;
    // stopped dead: the send, the return and the loop all to silence at once, then
    // set back up (quietly) for next time once whatever was in the loop has gone
    for (const param of [send.gain, back.gain, ...sides.map((s) => s.feedback.gain)]) glide(param, 0, E.cut);
    echoTimer = setTimeout(() => {
      if (echoOn) return;
      const t = ctx.currentTime;
      for (const side of sides) { side.feedback.gain.cancelScheduledValues(t); side.feedback.gain.setValueAtTime(E.feedback, t); }
      back.gain.cancelScheduledValues(t);
      back.gain.setValueAtTime(E.wet, t);
    }, (sides[0].delay.delayTime.value * 2 + 0.15) * 1000);
    return true;
  }

  // Hold an AudioParam where it is right now, so a new ramp starts from there.
  // (A ramp runs from the previous event, so there must be one now: without it,
  // a ramp after a long quiet spell would start from that spell's beginning
  // and arrive almost at once.)
  function hold(param) {
    const now = ctx.currentTime;
    const v = param.value;
    if (param.cancelAndHoldAtTime) {
      param.cancelAndHoldAtTime(now);
      try { param.setValueAtTime(v, now); return; } catch (e) { /* below */ }
    }
    // No cancelAndHoldAtTime (Firefox); or the value now was refused after
    // the hold (seen once in Chrome, holding a fade-out under way): take
    // everything off instead.
    clearParam(param);
    param.setValueAtTime(v, now);
  }
  // Take every change off an AudioParam, so a new value can be set now.
  // (Not a value curve under way in Firefox: see fadeTo.)
  function clearParam(param) {
    param.cancelScheduledValues(0);
  }
  // Glide a gain to a value; quick by default, so slider moves don't click.
  function glide(param, value, seconds = 0.03) {
    hold(param);
    param.linearRampToValueAtTime(value, ctx.currentTime + seconds);
  }

  // The lowpass wide open: as high as it goes (below half the sample rate).
  const openHz = () => Math.min(MIX.openHz, ctx.sampleRate / 2 - 100);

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
    muffle(0, 0);                                     // …and clear (not muffled)
    if (echoUsed) echo(false, { cut: true });          // …and no echo tail left over
    clearParam(fadeGain.gain);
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

  // ---------- the end of a song: muffled, then faded over the ride ----------
  // Muffle the music (0: open, 1: as if through the shut doors), gliding there
  // over `seconds`. Without Web Audio it does nothing.
  function muffle(amount, seconds = 0.45) {
    muffled = clamp(Number(amount) || 0, 0, 1);
    if (!routed) return;
    const hz = openHz() * Math.pow(MIX.muffleHz / openHz(), muffled);
    const gain = dbToGain(MIX.muffleDb * muffled);
    const now = ctx.currentTime;
    if (seconds <= 0) {
      for (const [param, v] of [[muffleFilter.frequency, hz], [muffleGain.gain, gain]]) { param.cancelScheduledValues(now); param.setValueAtTime(v, now); }
      return;
    }
    if (muffled > 0) hold(fadeGain.gain);   // a song still fading in stops rising: it's outside now
    hold(muffleFilter.frequency);
    muffleFilter.frequency.exponentialRampToValueAtTime(hz, now + seconds);   // even steps to the ear
    glide(muffleGain.gain, gain, seconds);
  }

  // Fade the music to `level` (0–1 of its normal loudness) over `seconds`,
  // then `then()`. Fading down, the level eases off evenly to the ear (not a
  // straight line, which sounds like nothing happens until the very end).
  // A new song (or another fade) cancels it.
  function fadeTo(level, seconds, then) {
    const mine = ++song;
    clearInterval(measureTimer);
    const done = () => { if (mine === song && then) then(); };
    level = clamp(level, 0, 1);
    seconds = Math.max(0.02, seconds);
    if (!routed) { fallbackRamp(level, seconds, done); return; }
    const param = fadeGain.gain;
    hold(param);
    const from = param.value;
    const start = ctx.currentTime + 0.005;
    if (level < from) {
      const steps = Math.max(8, Math.round(seconds * 30));
      const curve = new Float32Array(steps + 1);
      for (let i = 0; i <= steps; i++) { const x = 1 - i / steps; curve[i] = level + (from - level) * x * x; }
      if (param.cancelAndHoldAtTime && param.setValueCurveAtTime) param.setValueCurveAtTime(curve, start, seconds);
      // (Firefox can't cut a value curve short once it has begun, and refuses
      // any new value until it ends: there, the same shape in short straight steps)
      else for (let i = 1; i <= steps; i++) param.linearRampToValueAtTime(curve[i], start + seconds * (i / steps));
    } else {
      param.linearRampToValueAtTime(level, start + seconds);
    }
    setTimeout(done, seconds * 1000 + 10);
  }

  return {
    unlock,
    muffle,
    echo,
    echoing: () => echoOn,
    fadeTo,
    muffled: () => muffled,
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
    levels: () => (routed ? { level: levelGain.gain.value, fade: fadeGain.gain.value, music: musicBus.gain.value, effects: effectsBus.gain.value, lowpass: muffleFilter.frequency.value, muffle: muffleGain.gain.value, dry: dryGain.gain.value,
      echo: echoNodes ? { send: echoNodes.send.gain.value, wet: echoNodes.back.gain.value, time: echoNodes.sides[0].delay.delayTime.value, feedback: echoNodes.sides[0].feedback.gain.value } : null }
      : { fade: fallbackFade, music: musicVolume, effects: effectsVolume, element: musicEl ? musicEl.volume : null }),
    nudgeFor,
    MIX,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = { Mixer, MIX };
