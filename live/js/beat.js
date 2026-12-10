/*
 * beat.js — follows the music the player hears: how loud it is, its bass, mids
 * and highs, its kick and bass hits and, once it has found it, its beat.
 *
 * Every animation frame, Beat.update() reads the music analyser
 * (Mixer.musicAnalyser(), which hears the preview before any of the game's
 * gains, so the volume slider makes no difference) and fills in Beat.state:
 *
 *   source      'music' (listening to it), 'clock' (no Web Audio: elevator.js
 *               keeps its old steady 120 BPM) or 'none' (nothing to listen to)
 *   presence    0–1: rises as a song starts, settles calmly to 0 when it ends or
 *               stops. Anything that moves to the music is scaled by it.
 *   level       loudness 0–1, measured against this song's own loud parts, so a
 *               quiet song and a loud one both use the whole range
 *   bass, mid, high   how much is going on in each part of the spectrum, 0–1
 *   bands       7 of those, low to high (an equalizer's bars)
 *   locked      true once it has found the tempo and trusts it
 *   bpm, confidence (0–1)
 *   beat        where we are in the beat, 0–1 (0 = on it)
 *   bar         which beat: counts up by one each beat
 *   pulse       1 on each beat, dying away. Before it locks on (or when it
 *               loses the beat: no drums, a quiet bit), these three follow the
 *               hits themselves: `bar` counts hits and `pulse` flashes on each.
 *   hits        counts the kick/bass hits heard
 *   latency     seconds between the analyser hearing something and the player
 *               hearing it (outputLatency + baseLatency, where the browser says)
 *
 * Everything is timed to what the player hears, not to what the analyser has
 * just seen: over Bluetooth the sound can arrive a good fraction of a second
 * later, so the visuals wait for it instead of running ahead.
 *
 * Beat.nextBeatTime() is the next beat in AudioContext time: a sound started
 * at that time (on the same context, e.g. a sound effect) plays exactly on it.
 * null until the beat is found.
 *
 * How it works:
 *  - level: the RMS of the latest audio (dB), against a "loud" reference that
 *    jumps up with the song's peaks and sinks slowly in quiet parts.
 *  - hits (onsets): spectral flux in the low band (35–160 Hz: kick and bass),
 *    i.e. how much the bass has just got louder, against a threshold that
 *    follows the song (its recent average plus a margin). A hit's exact time
 *    is found in the raw audio, to a couple of milliseconds.
 *  - tempo: a few times a second, every tempo from 70 to 180 BPM is scored by
 *    how well the last 8 seconds of hits line up on its grid, on its eighths
 *    and on its sixteenths (running sums, so it costs little), with a mild
 *    preference for tempos near 115. Half-time hip-hop and ballads: when the
 *    slower grid has its hits on the beat and hardly any halfway between, it
 *    wins. Where the beats fall is wherever the hits line up, or the kicks and
 *    bass do, whichever fits better (off-beat hats can't drag it half a beat).
 *  - lock: three estimates in a row that agree, with enough kick/bass hits to
 *    trust. Then each new hit nudges the grid (and its tempo) a little toward
 *    itself, like a metronome being corrected. A different tempo only takes
 *    over once the hits stop fitting the old one (a 3-3-2 or dotted rhythm
 *    keeps suggesting tempos that aren't the beat); half or double takes three
 *    seconds of agreement.
 *  - confidence: how well the last few seconds of hits sit on the grid.
 *
 * Tried on 51 real previews from the pool (see the README): steady 4/4 songs
 * lock in about 3 seconds; songs without drums, or in 6/8, are the hard ones.
 *
 * createBeatTracker() is the part that does the listening; Beat wires it to
 * the game's analyser. The tests feed the tracker made-up songs.
 */
const BEAT_CFG = {
  minBpm: 70,
  maxBpm: 180,
  priorBpm: 115,        // tempos near this are slightly preferred…
  priorOctaves: 0.85,   // …this loosely (log-normal width, in octaves)
  window: 8,            // seconds of hits to find the tempo in
  every: 0.5,           // seconds between tempo estimates once locked (twice as often before)
  minHits: 5,           // hits needed before guessing a tempo
  lockAt: 0.4,          // confidence to lock on (three estimates in a row that agree)…
  unlockAt: 0.2,        // …and to let go (for a second and a half)
  keepFit: 0.4,         // while the hits still fit the beat this well, a different tempo can't take over
  refractory: 0.1,      // seconds: two hits can't be closer than this
  lowHz: [35, 160],     // kick and bass
  midHz: [200, 5000],   // other note starts (for songs without drums)
  bands: [40, 100, 250, 600, 1500, 3500, 8000, 16000],   // the 7 equalizer bands (edges, Hz)
  levelRange: 18,       // dB below the song's loud reference that reads as level 0
  bandRange: 26,        // the same for each band
  hiFall: 1.2,          // dB per second the loud reference sinks in quiet parts
  silenceDb: -62,       // quieter than this is silence
  maxLatency: 0.6,      // seconds: a sanity limit on what the browser reports
  displayLead: 0.012,   // seconds: a drawn frame reaches the screen about this much later
  // (tests can add onHit(time, isLow, flux, threshold), onFrame(time) and
  // onEstimate(time, bpm, confidence) to watch it work)
};

function createBeatTracker(sampleRate = 44100, fftSize = 2048, cfg = BEAT_CFG) {
  const bins = fftSize / 2;
  const binHz = sampleRate / fftSize;
  const binOf = (hz) => Math.max(1, Math.min(bins - 1, Math.round(hz / binHz)));
  const lowA = binOf(cfg.lowHz[0]);
  const lowB = binOf(cfg.lowHz[1]);
  const midA = binOf(cfg.midHz[0]);
  const midB = binOf(cfg.midHz[1]);
  const BANDS = cfg.bands.length - 1;
  const bandA = new Int16Array(BANDS);
  const bandB = new Int16Array(BANDS);
  const bandStep = new Int16Array(BANDS);   // the wide bands are sampled, not summed bin by bin
  for (let b = 0; b < BANDS; b++) {
    bandA[b] = binOf(cfg.bands[b]);
    bandB[b] = Math.max(bandA[b], binOf(cfg.bands[b + 1]) - 1);
    bandStep[b] = Math.max(1, Math.floor((bandB[b] - bandA[b] + 1) / 24));
  }
  const pMin = 60 / cfg.maxBpm;
  const pMax = 60 / cfg.minBpm;
  // The window the analyser looked at ends at the audio time it was read; its
  // middle is half a window earlier. Spectral values describe that middle.
  const halfWindow = fftSize / 2 / sampleRate;

  // ---------- everything kept between frames (allocated once) ----------
  const prevDb = new Float32Array(bins);
  // The last ~90 ms of raw audio (each frame adds what's new since the last),
  // for timing hits to the millisecond even when one is confirmed a frame late.
  const RAW = 4096;
  const raw = new Float32Array(RAW);
  let rawEnd = -1;         // sample number (audio time × rate) just after the newest sample kept
  let rawFrom = 0;         // the oldest sample number that's continuous up to rawEnd
  const BLOCK = 64;
  const blockEnergy = new Float32Array(Math.ceil(RAW / BLOCK));

  // Hits (onsets): a ring of times, strengths and kinds (1 = kick/bass, 0 = mids), for the tempo.
  const HITS = 384;
  const hitT = new Float64Array(HITS);
  const hitS = new Float32Array(HITS);
  const hitLow = new Uint8Array(HITS);
  let hitCount = 0;   // total ever added (the ring holds the last HITS)

  // Note starts in the mids (songs without drums): only the latest is needed.
  // Heard-time queue of hits for the visuals (they show when the player hears them).
  const SHOW = 32;
  const showT = new Float64Array(SHOW);
  const showS = new Float32Array(SHOW);
  let showHead = 0; // next to write
  let showTail = 0; // next to show

  // Delay line for level and bands, so they're shown when heard.
  const DELAY = 96;
  const delT = new Float64Array(DELAY);
  const delLevel = new Float32Array(DELAY);
  const delBands = new Float32Array(DELAY * BANDS);
  let delHead = 0;
  let delCount = 0;

  // The tempo scan: for every whole BPM from 70 to 180, and its 2× and 4×
  // (eighths, sixteenths), the sum of the hits' positions round that tempo's
  // circle. Kept as running sums over two windows (the last 8 seconds and the
  // last 4): each hit is added once as it comes and taken off once as it leaves,
  // so a tempo estimate only reads them.
  const SCAN = cfg.maxBpm - cfg.minBpm + 1;
  const makeWindow = (seconds) => ({ seconds, re: new Float64Array(SCAN * 3), im: new Float64Array(SCAN * 3), w: 0, w2: 0, lows: 0, n: 0, tail: 0 });
  const longWin = makeWindow(cfg.window);
  const shortWin = makeWindow(cfg.window / 2);
  const scanScore = new Float64Array(SCAN);
  const priorOf = new Float64Array(SCAN);
  for (let k = 0; k < SCAN; k++) {
    const o = Math.log2((cfg.minBpm + k) / cfg.priorBpm) / cfg.priorOctaves;
    priorOf[k] = Math.exp(-0.5 * o * o);
  }

  const state = {
    source: 'none',
    presence: 0,
    level: 0,
    bass: 0,
    mid: 0,
    high: 0,
    bands: new Float32Array(BANDS),
    locked: false,
    bpm: 0,
    confidence: 0,
    beat: 0,
    bar: 0,
    pulse: 0,
    hits: 0,
    latency: 0,
    lockedAt: -1,   // seconds into the song when it first locked on (for checks)
  };

  let t0 = 0;              // audio time the song started
  let lastT = -1;          // audio time of the last analysed frame
  let levelHi = -40;       // the song's "loud" reference, dB
  const bandHi = new Float32Array(BANDS);
  const bandNow = new Float32Array(BANDS);   // 0–1, before the delay
  let levelNow = 0;
  let silentFor = 0;
  let fluxMean = 0;
  let fluxDev = 0;
  let midMean = 0;
  let midDev = 0;
  let lastFlux = 0;
  let lastMidFlux = 0;
  let midPendT = 0;
  let midPendFlux = 0;
  let midPendThreshold = 0;
  let midPending = false;
  let pendT = 0;           // a hit rising (confirmed when the flux turns down): its time,
  let pendFlux = 0;        // its flux so far,
  let pendThreshold = 0;   // and the threshold it beat
  let hasPending = false;
  let lastHitT = -10;
  let lastMidT = -10;
  let frames = 0;

  // The beat grid: beats at beatT + k * period (audio time).
  let period = 0.5;
  let beatT = 0;
  let locked = false;
  let agree = 0;           // estimates in a row that agree, before locking
  let candidateP = 0;
  let changeP = 0;         // a different tempo, seen in a row this many times
  let changeN = 0;
  let lowConf = 0;         // estimates in a row with poor confidence
  let nextEstimate = 0;
  let confidence = 0;

  // What's shown (heard time)
  let shownBar = 0;
  let lastBeatIndex = null;
  let lastShownHit = -10;
  let lastShownStrength = 0;
  let hitGap = 0.5;        // typical time between heard hits (seconds)
  let sway = 0;            // no hits at all: a slow sway that follows the level
  let presence = 0;
  let wanted = false;      // the game says a song is on (songStarted … songEnding)
  let release = 0.7;       // seconds to settle when it ends

  function reset(atTime) {
    t0 = atTime;
    lastT = -1;
    levelHi = -40;
    bandHi.fill(-60);
    bandNow.fill(0);
    levelNow = 0;
    silentFor = 0;
    fluxMean = 0; fluxDev = 0; midMean = 0; midDev = 0; lastFlux = 0; lastMidFlux = 0;
    hasPending = false; midPending = false;
    lastHitT = -10; lastMidT = -10;
    hitCount = 0;
    for (const win of [longWin, shortWin]) { win.re.fill(0); win.im.fill(0); win.w = 0; win.w2 = 0; win.lows = 0; win.n = 0; win.tail = 0; }
    showHead = 0; showTail = 0;
    delHead = 0; delCount = 0;
    prevDb.fill(-100);
    frames = 0;
    rawEnd = -1;
    period = 0.5; beatT = 0; locked = false; agree = 0; candidateP = 0; changeP = 0; changeN = 0; lowConf = 0;
    nextEstimate = 0; confidence = 0;
    lastBeatIndex = null; lastShownHit = -10; lastShownStrength = 0; hitGap = 0.5; sway = 0;
    state.locked = false; state.bpm = 0; state.confidence = 0; state.lockedAt = -1;
    state.level = 0; state.bass = 0; state.mid = 0; state.high = 0; state.bands.fill(0); state.pulse = 0;
  }

  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const wrap = (x, p) => x - Math.round(x / p) * p;   // into −p/2 … p/2

  // ---------- one frame of audio ----------
  // t: audio time the analyser was read at (the window ends there)
  // spectrum: dB per bin (analyser.getFloatFrequencyData); wave: the raw samples
  function analyse(t, spectrum, wave) {
    const dt = lastT < 0 ? 1 / 30 : Math.min(0.25, Math.max(0.001, t - lastT));
    lastT = t;
    frames++;
    const mid = t - halfWindow;   // the moment this frame describes

    // keep the raw audio that's new since the last frame
    const end = Math.round(t * sampleRate);
    const fresh = rawEnd < 0 ? wave.length : end - rawEnd;
    if (fresh > 0) {
      const take = Math.min(fresh, wave.length);
      if (rawEnd < 0 || fresh > wave.length) rawFrom = end - take;   // a gap: start again
      for (let i = wave.length - take; i < wave.length; i++) raw[(end - wave.length + i) & (RAW - 1)] = wave[i];
      rawEnd = end;
    }

    // Loudness
    let sum = 0;
    for (let i = 0; i < wave.length; i++) sum += wave[i] * wave[i];
    const db = 10 * Math.log10(sum / wave.length + 1e-12);
    const silent = db < cfg.silenceDb;
    silentFor = silent ? silentFor + dt : 0;
    if (!silent) {
      if (db > levelHi) levelHi = db; else levelHi = Math.max(db, levelHi - cfg.hiFall * dt);
    }
    levelNow = silent ? 0 : clamp01((db - (levelHi - cfg.levelRange)) / cfg.levelRange);

    // Bands: average power in each (dB), against each band's own loud reference
    for (let b = 0; b < BANDS; b++) {
      let p = 0;
      let n = 0;
      for (let k = bandA[b]; k <= bandB[b]; k += bandStep[b]) {
        const v = spectrum[k];
        if (v > -120) p += Math.pow(10, v / 10);
        n++;
      }
      const bdb = 10 * Math.log10(p / n + 1e-14);
      if (silent) { bandNow[b] = 0; continue; }
      if (bdb > bandHi[b]) bandHi[b] = bdb; else bandHi[b] = Math.max(bdb, bandHi[b] - cfg.hiFall * dt);
      bandNow[b] = clamp01((bdb - (bandHi[b] - cfg.bandRange)) / cfg.bandRange);
    }
    // into the delay line
    delT[delHead] = mid;
    delLevel[delHead] = levelNow;
    for (let b = 0; b < BANDS; b++) delBands[delHead * BANDS + b] = bandNow[b];
    delHead = (delHead + 1) % DELAY;
    if (delCount < DELAY) delCount++;

    // Spectral flux: how much the low band (and the mids) just got louder
    let flux = 0;
    for (let k = lowA; k <= lowB; k++) {
      const v = spectrum[k] < -100 ? -100 : spectrum[k];
      const d = v - prevDb[k];
      if (d > 0) flux += d;
      prevDb[k] = v;
    }
    flux /= lowB - lowA + 1;
    let midFlux = 0;
    for (let k = midA; k <= midB; k += 2) {
      const v = spectrum[k] < -100 ? -100 : spectrum[k];
      const d = v - prevDb[k];
      if (d > 0) midFlux += d;
      prevDb[k] = v;
    }
    midFlux /= (midB - midA) / 2 + 1;
    if (frames < 3 || silent) { lastFlux = 0; lastMidFlux = 0; hasPending = false; midPending = false; return; }

    // Adaptive thresholds: the recent average plus a margin
    const a = 1 - Math.exp(-dt / 1.5);
    const threshold = fluxMean + 1.5 * fluxDev + 0.35;
    const midThreshold = midMean + 1.8 * midDev + 0.3;

    // Peak picking: a hit is a rise above the threshold, confirmed when the flux turns down
    if (hasPending && flux <= pendFlux) {
      addHit(pendT, pendFlux, pendThreshold);
      hasPending = false;
    }
    if (flux > threshold && flux > lastFlux && t - lastHitT > cfg.refractory) {
      if (!hasPending) { pendT = hitTime(mid); pendThreshold = threshold; }
      pendFlux = flux;
      hasPending = true;
    }
    // the same for note starts in the mids (snares, chords): they help find the beat
    if (midPending && midFlux <= midPendFlux) {
      addMidHit(midPendT, midPendFlux, midPendThreshold);
      midPending = false;
    }
    if (midFlux > midThreshold && midFlux > lastMidFlux && mid - lastMidT > cfg.refractory) {
      if (!midPending) { midPendT = mid; midPendThreshold = midThreshold; }
      midPendFlux = midFlux;
      midPending = true;
    }
    lastMidFlux = midFlux;

    fluxMean += a * (flux - fluxMean);
    fluxDev += a * (Math.abs(flux - fluxMean) - fluxDev);
    midMean += a * (midFlux - midMean);
    midDev += a * (Math.abs(midFlux - midMean) - midDev);
    lastFlux = flux;

    if (cfg.onFrame) cfg.onFrame(t);   // (tests: the hits so far, then this, is everything the tempo logic sees)
    expire(longWin, t);
    expire(shortWin, t);
    if (t >= nextEstimate) {
      nextEstimate = t + (locked ? cfg.every : cfg.every / 2);
      estimate(t);
    }
  }

  // Add a hit to (sign 1) or take it off (−1) a window's running sums.
  function scan(win, i, sign) {
    const w = hitS[i] * sign;
    const t = hitT[i];
    for (let h = 0; h < 3; h++) {
      const mult = 1 << h;   // 1, 2, 4
      const a0 = (2 * Math.PI * t * mult * cfg.minBpm) / 60;
      const da = (2 * Math.PI * t * mult) / 60;
      let zr = Math.cos(a0) * w;
      let zi = Math.sin(a0) * w;
      const rr = Math.cos(da);
      const ri = Math.sin(da);
      const re = win.re;
      const im = win.im;
      for (let k = h * SCAN, end = k + SCAN; k < end; k++) {
        re[k] += zr;
        im[k] += zi;
        const nr = zr * rr - zi * ri;
        zi = zr * ri + zi * rr;
        zr = nr;
      }
    }
    win.w += w;
    win.w2 += hitS[i] * hitS[i] * sign;
    win.lows += hitLow[i] * sign;
    win.n += sign;
  }
  function expire(win, t) {
    if (win.tail < hitCount - HITS) win.tail = hitCount - HITS;   // (can't happen at real hit rates)
    while (win.tail < hitCount && hitT[win.tail % HITS] < t - win.seconds) {
      scan(win, win.tail % HITS, -1);
      win.tail++;
    }
    if (win.n === 0) { win.re.fill(0); win.im.fill(0); win.w = 0; win.w2 = 0; win.lows = 0; }   // (no drift)
  }
  function addToWindows(i) {
    scan(longWin, i, 1);
    scan(shortWin, i, 1);
  }

  // When exactly did the hit land? Low-pass the last ~90 ms of raw audio, follow
  // its envelope (it jumps at a hit and only slowly sinks between the waves of
  // a bass note), and find where the envelope jumped most, in 64-sample blocks
  // (~1.5 ms). Falls back to the frame's own time.
  const envFall = Math.exp(-1 / (sampleRate * 0.03));
  function hitTime(fallback) {
    const from = Math.max(rawFrom, rawEnd - RAW + 1);
    const blocks = Math.floor((rawEnd - from) / BLOCK);
    if (blocks < 4) return fallback;
    const start = rawEnd - blocks * BLOCK;
    const k = 1 - Math.exp(-2 * Math.PI * 140 / sampleRate);
    let y = 0;
    let env = 0;
    let best = -1;
    let bestRise = 0;
    let top = 0;
    for (let j = 0; j < blocks; j++) {
      const a = start + j * BLOCK;
      for (let n = a; n < a + BLOCK; n++) {
        y += k * (raw[n & (RAW - 1)] - y);
        const v = y < 0 ? -y : y;
        env = v > env ? v : env * envFall;
      }
      blockEnergy[j] = env;
      if (env > top) top = env;
      if (j > 2) {
        const rise = env - blockEnergy[j - 1];
        if (rise > bestRise) { bestRise = rise; best = j; }
      }
    }
    if (best < 0 || bestRise < 0.2 * top) return fallback;
    // the attack started where the envelope began climbing toward that jump
    while (best > 1 && blockEnergy[best - 1] - blockEnergy[best - 2] > 0.25 * bestRise) best--;
    return (start + (best - 1) * BLOCK) / sampleRate;
  }

  function addMidHit(time, flux, threshold) {
    if (cfg.onHit) cfg.onHit(time, 0, flux, threshold);
    lastMidT = time;
    const i = hitCount % HITS;
    hitT[i] = time;
    hitS[i] = 0.6 * Math.min(1, 0.35 + 0.65 * (flux - threshold) / (threshold + 1e-6));   // they count for a bit less
    hitLow[i] = 0;
    hitCount++;
    addToWindows(i);
  }

  function addHit(time, flux, threshold) {
    if (cfg.onHit) cfg.onHit(time, 1, flux, threshold);
    const strength = Math.min(1, 0.35 + 0.65 * (flux - threshold) / (threshold + 1e-6));
    const i = hitCount % HITS;
    hitT[i] = time;
    hitS[i] = strength;
    hitLow[i] = 1;
    hitCount++;
    addToWindows(i);
    lastHitT = time;
    showT[showHead % SHOW] = time;
    showS[showHead % SHOW] = strength;
    showHead++;
    if (showHead - showTail > SHOW) showTail = showHead - SHOW;
    if (locked) {
      // Nudge the grid toward the hit, if it's near a beat
      const e = wrap(time - beatT, period);
      if (Math.abs(e) < 0.2 * period) {
        const w = 0.25 * strength;
        beatT += w * e;
        period += 0.06 * w * e;
        if (period < pMin) period = pMin; else if (period > pMax) period = pMax;
      }
    }
  }

  // ---------- the tempo ----------
  // How well hits line up on a grid of period p: the length of the average of
  // their positions round a circle, 0 (scattered) to 1 (all on the grid).
  // Also sets fitPhase (where the grid's beats are) and fitOff (how much lands
  // halfway between beats, against how much lands on them).
  let fitPhase = 0;
  let fitOff = 0;
  const wrapAngle = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
  function lineUp(p, from, to) {
    let re = 0;
    let im = 0;
    let total = 0;
    for (let n = from; n < to; n++) {
      const i = n % HITS;
      const angle = (2 * Math.PI * hitT[i]) / p;
      re += hitS[i] * Math.cos(angle);
      im += hitS[i] * Math.sin(angle);
      total += hitS[i];
    }
    fitPhase = Math.atan2(im, re);
    let on = 0;
    let off = 0;
    for (let n = from; n < to; n++) {
      const i = n % HITS;
      const d = Math.abs(wrapAngle((2 * Math.PI * hitT[i]) / p - fitPhase));
      if (d < Math.PI / 5) on += hitS[i];
      else if (d > Math.PI - Math.PI / 5) off += hitS[i];
    }
    fitOff = off / (on + 1e-9);
    return total ? Math.sqrt(re * re + im * im) / total : 0;
  }

  // How sure a grid is: the share of the hits (by strength) that land on a
  // beat or halfway between two (within a tenth of a beat), against the 40%
  // scattered hits would manage, and only if more of them land on the beats
  // than halfway (so the grid isn't half a beat out).
  function gridFit(p, phaseT, from, to, since) {
    let on = 0;
    let off = 0;
    let lowOn = 0;
    let lowOff = 0;
    let total = 0;
    let count = 0;
    for (let c = from; c < to; c++) {
      const i = c % HITS;
      if (hitT[i] < since) continue;
      let x = (hitT[i] - phaseT) / p;
      x -= Math.floor(x);
      const d = x < 0.5 ? x : 1 - x;
      if (d < 0.1) { on += hitS[i]; if (hitLow[i]) lowOn += hitS[i]; }
      else if (Math.abs(x - 0.5) < 0.1) { off += hitS[i]; if (hitLow[i]) lowOff += hitS[i]; }
      total += hitS[i];
      count++;
    }
    if (count < 3 || total <= 0) return 0;
    const share = clamp01(((on + off) / total - 0.4) / 0.6);
    // Is the grid on the beat or half a beat out? The kicks and bass count
    // fully, the other hits half as much (hats on the off-beats are normal).
    const a = lowOn + 0.5 * (on - lowOn);
    const b = lowOff + 0.5 * (off - lowOff);
    return share * clamp01((a / (a + b + 1e-9) - 0.35) / 0.25);
  }

  // Where the beats are for a tempo: where all the hits line up, or where the
  // kicks and bass do, whichever fits the hits better. (A dance track's hats
  // on the off-beats can pull the first half a beat out; a hip-hop track's
  // syncopated 808 can pull the second.)
  function phaseOf(p, from) {
    let re = 0;
    let im = 0;
    let rk = 0;
    let ik = 0;
    for (let c = from; c < hitCount; c++) {
      const i = c % HITS;
      const a = (2 * Math.PI * hitT[i]) / p;
      const x = Math.cos(a);
      const y = Math.sin(a);
      re += hitS[i] * x;
      im += hitS[i] * y;
      const w = hitLow[i] ? hitS[i] : 0.3 * hitS[i];   // (the mids count a little, for songs with few low hits)
      rk += w * x;
      ik += w * y;
    }
    const all = (Math.atan2(im, re) / (2 * Math.PI)) * p;
    const kicks = (Math.atan2(ik, rk) / (2 * Math.PI)) * p;
    const fitAll = gridFit(p, all, from, hitCount, -Infinity);
    const fitKicks = gridFit(p, kicks, from, hitCount, -Infinity);
    phaseFit = Math.max(fitAll, fitKicks);
    return fitKicks > fitAll ? kicks : all;
  }
  let phaseFit = 0;   // (phaseOf: how well the hits fit the grid it chose)

  // The strength of the hits near every other beat of a grid of period p
  // (within a fifth of a beat): those near the even beats from phaseT go in
  // evenW, those near the odd ones in oddW.
  let evenW = 0;
  let oddW = 0;
  function weightNear(p, phaseT, from) {
    evenW = 0;
    oddW = 0;
    for (let c = from; c < hitCount; c++) {
      const i = c % HITS;
      let x = (hitT[i] - phaseT) / (2 * p);
      x -= Math.floor(x);
      if (x < 0.1 || x > 0.9) evenW += hitS[i];
      else if (Math.abs(x - 0.5) < 0.1) oddW += hitS[i];
    }
  }

  const inRange = (p) => p >= pMin * 0.999 && p <= pMax * 1.001;
  function estimate(t) {
    // The hits in the window (a shorter one while the hits stop fitting the
    // grid: the tempo may have changed, so the old hits shouldn't outvote the new)
    const recent = recentFit(t);
    const win = locked && recent < 0.5 ? shortWin : longWin;
    const span = win.seconds;
    const from = win.tail;
    const n = win.n;
    const lows = win.lows;
    const weight = win.w;
    if (lows < cfg.minHits || n < cfg.minHits || t - hitT[from % HITS] < 2 || weight <= 0) { settleConfidence(recent, t); return; }

    // Score every tempo: lined up on the beat, the eighths and the sixteenths,
    // against what scattered hits would score, × the tempo preference
    const random = Math.sqrt(Math.max(0, win.w2)) / weight;
    const re = win.re;
    const im = win.im;
    let bestK = 0;
    let bestScore = -1;
    for (let k = 0; k < SCAN; k++) {
      const c1 = Math.sqrt(re[k] * re[k] + im[k] * im[k]) / weight;
      const k2 = SCAN + k;
      const c2 = Math.sqrt(re[k2] * re[k2] + im[k2] * im[k2]) / weight;
      const k4 = 2 * SCAN + k;
      const c4 = Math.sqrt(re[k4] * re[k4] + im[k4] * im[k4]) / weight;
      const score = Math.max(0, c1 + 0.5 * c2 + 0.25 * c4 - 1.75 * random) * priorOf[k];
      scanScore[k] = score;
      if (score > bestScore) { bestScore = score; bestK = k; }
    }
    if (bestScore <= 0) { settleConfidence(recent, t); return; }
    // refine between whole BPMs (a parabola through the peak and its neighbours)
    let bpm = cfg.minBpm + bestK;
    if (bestK > 0 && bestK < SCAN - 1) {
      const l = scanScore[bestK - 1]; const c0 = scanScore[bestK]; const r = scanScore[bestK + 1];
      const den = l - 2 * c0 + r;
      if (den < 0) bpm += Math.max(-0.5, Math.min(0.5, (l - r) / (2 * den)));
    }
    let bestP = 60 / bpm;
    const p0 = bestP;
    let gridT = phaseOf(bestP, from);             // a beat of the estimated grid
    // 3. Which level is the beat? If the slower grid (half the tempo) has its
    //    hits on the beat and hardly any halfway between, it's the beat people
    //    nod to (half-time hip-hop, ballads). If this grid has as much halfway
    //    between as on the beat, the beat is twice as fast.
    if (inRange(bestP * 2)) {
      // The slower grid's beats are every other beat of this one: the even ones or the odd ones.
      const g = gridT;
      weightNear(bestP, g, from);
      const evenOn = evenW;
      const oddOn = oddW;
      const on = Math.max(evenOn, oddOn);
      const off = Math.min(evenOn, oddOn);
      const share = (on + off) / weight;   // how much of it all sits on this grid's beats
      // (a little stickier toward whichever it's already locked to, so it doesn't flip back and forth)
      const atSlow = locked && Math.abs(period / (bestP * 2) - 1) < 0.05;
      if (off < (atSlow ? 0.8 : 0.62) * on && share >= (atSlow ? 0.55 : 0.62)) {
        gridT = evenOn >= oddOn ? g : g + bestP;
        bestP *= 2;
      }
    } else if (inRange(bestP / 2)) {
      const bestFit = lineUp(bestP, from, hitCount);
      if (fitOff > 0.8) {
        const fastFit = lineUp(bestP / 2, from, hitCount);
        if (fastFit > 0.8 * bestFit) { bestP /= 2; gridT = phaseOf(bestP, from); }
      }
    }
    // 4. How sure: lined up, and enough kick/bass hits for this tempo (a song
    //    with no drums can't be trusted to keep a beat, however tidy its notes).
    //    The hits are counted over the time heard so far (early on, the window
    //    isn't full yet).
    const heard = Math.max(1, Math.min(span, t - t0));
    const drums = clamp01((lows / (heard / bestP) - 0.2) / 0.25);
    const conf = (bestP === p0 ? phaseFit : gridFit(bestP, gridT, from, hitCount, -Infinity)) * drums;

    if (cfg.onEstimate) cfg.onEstimate(t, 60 / bestP, conf);   // (tests)
    if (!locked) {
      if (conf >= cfg.lockAt && candidateP && Math.abs(bestP / candidateP - 1) < 0.04) agree++;
      else agree = conf >= cfg.lockAt ? 1 : 0;
      candidateP = bestP;
      confidence = Math.max(confidence * 0.6, conf * 0.8);
      if (agree >= 3) {
        locked = true;
        period = bestP;
        beatT = gridT + Math.round((t - gridT) / bestP) * bestP;
        confidence = conf;
        lowConf = 0;
        changeN = 0;
        if (state.lockedAt < 0) state.lockedAt = t - t0;
      }
    } else {
      const ratio = bestP / period;
      if (Math.abs(ratio - 1) < 0.04) {
        // the same tempo: blend it in, and pull the phase toward the estimate
        period += 0.2 * (bestP - period);
        beatT += 0.25 * wrap(gridT - beatT, period);
        changeN = 0;
      } else if (conf >= cfg.lockAt) {
        const related = Math.abs(ratio - 2) < 0.08 || Math.abs(ratio - 0.5) < 0.04;
        // A different tempo only takes over once the hits stop fitting this one
        // (a real change, or a wrong start): songs with a 3-3-2 or dotted rhythm
        // keep suggesting another tempo that isn't the beat.
        if (!related && recent >= cfg.keepFit) changeN = 0;
        else if (changeP && Math.abs(bestP / changeP - 1) < 0.04) changeN++; else changeN = 1;
        changeP = bestP;
        // a new tempo for a second or so (three seconds for half or double)
        if (changeN >= (related ? 6 : 3)) {
          period = bestP;
          beatT = gridT + Math.round((t - gridT) / bestP) * bestP;
          changeN = 0;
        }
      }
      confidence = 0.6 * confidence + 0.4 * recent * drums;
      lowConf = confidence < cfg.unlockAt ? lowConf + 1 : 0;
      if (lowConf >= 3) { locked = false; agree = 0; candidateP = 0; }
    }
    state.bpm = 60 / (locked ? period : bestP);
  }

  // Confidence while locked: how well the last 4 seconds of hits sit on the grid.
  function recentFit(t) {
    if (!locked) return 0;
    return gridFit(period, beatT, Math.max(0, hitCount - HITS), hitCount, t - 4);
  }
  function settleConfidence(recent, t) {
    if (locked) {
      confidence = 0.6 * confidence + 0.4 * recent;
      lowConf = confidence < cfg.unlockAt ? lowConf + 1 : 0;
      if (lowConf >= 3) { locked = false; agree = 0; candidateP = 0; }
    } else {
      confidence *= 0.7;
    }
  }

  // ---------- what's shown ----------
  // heard: the audio time the player is hearing now. dt: seconds since the last call.
  function present(heard, dt, playing) {
    // presence: up quickly when a song is on and sounding, down calmly otherwise
    const on = playing && wanted && silentFor < 0.4;
    presence = on ? Math.min(1, presence + dt / 0.35) : Math.max(0, presence - dt / release);
    state.presence = presence;

    // level and bands as heard (from the delay line), smoothed: quick up, slower down
    let idx = -1;
    for (let c = 0; c < delCount; c++) {
      const i = (delHead - 1 - c + DELAY) % DELAY;
      if (delT[i] <= heard) { idx = i; break; }
    }
    const targetLevel = idx >= 0 && on ? delLevel[idx] : 0;
    state.level += (targetLevel - state.level) * (1 - Math.exp(-dt / (targetLevel > state.level ? 0.05 : 0.25)));
    for (let b = 0; b < BANDS; b++) {
      const target = idx >= 0 && on ? delBands[idx * BANDS + b] : 0;
      const v = state.bands[b];
      state.bands[b] = v + (target - v) * (1 - Math.exp(-dt / (target > v ? 0.03 : 0.14)));
    }
    state.bass = (state.bands[0] + state.bands[1]) / 2;
    state.mid = (state.bands[2] + state.bands[3] + state.bands[4]) / 3;
    state.high = (state.bands[5] + state.bands[6]) / 2;

    // hits as heard
    while (showTail < showHead && showT[showTail % SHOW] <= heard) {
      const time = showT[showTail % SHOW];
      if (time - lastShownHit > 0.08) {
        const gap = time - lastShownHit;
        if (gap < 1.5) hitGap += 0.3 * (Math.min(1, Math.max(0.25, gap)) - hitGap);
        lastShownHit = time;
        lastShownStrength = showS[showTail % SHOW];
        state.hits++;
        if (!locked) { if (sway > 0.4) shownBar++; sway = 0; }   // (a wrap just before it already counted)
      }
      showTail++;
    }

    state.locked = locked;
    state.confidence = confidence;
    if (locked) {
      const x = (heard - beatT) / period;
      const index = Math.floor(x);
      if (lastBeatIndex === null) lastBeatIndex = index;
      if (index > lastBeatIndex) { shownBar += Math.min(4, index - lastBeatIndex); lastBeatIndex = index; }
      const phase = index < lastBeatIndex ? 0.999 : x - index;   // (a correction moved the grid back: wait)
      state.beat = phase;
      state.pulse = Math.exp(-(phase * period) / Math.min(0.16, 0.35 * period));
    } else {
      lastBeatIndex = null;
      // Follow the hits: each one starts a beat (and flashes the pulse), and the
      // beat runs on at the pace they've been coming. With no hits for a while
      // (no drums, a quiet bit), a slow sway that follows the level, stepped on
      // by any note starts in the mids. It never stands still while music plays.
      const since = heard - lastShownHit;
      if (since >= 1.2 && heard - lastMidT < 0.05 && sway > 0.5) { sway = 0; shownBar++; }
      sway += dt * (since < 1.2 ? 1 / Math.max(0.3, hitGap) : 0.25 + 0.6 * state.level);
      if (sway >= 1) { sway -= 1; shownBar++; }
      state.beat = sway;
      state.pulse = since < 1.2 ? lastShownStrength * Math.exp(-since / 0.15) : 0;
    }
    state.bar = shownBar;
    return state;
  }

  return {
    state,
    reset,
    analyse,
    present,
    start(atTime) { reset(atTime); wanted = true; release = 0.7; },
    end(seconds = 0.7) { wanted = false; release = Math.max(0.2, seconds); },
    // The next beat (audio time) after `now`, or null if the beat isn't known
    nextBeatTime(now) {
      if (!locked) return null;
      return beatT + Math.ceil((now - beatT + 1e-3) / period) * period;
    },
    debug: () => ({ period, beatT, locked, confidence, hits: hitCount, lockedAt: state.lockedAt }),
    // (tests) One frame of a song heard before, as the hits it found then
    // ([time, low, flux, threshold], from onHit): tries the tempo logic on
    // real songs without their audio.
    replay(t, hits) {
      lastT = t;
      frames++;
      for (const [time, low, flux, threshold] of hits) {
        if (low) addHit(time, flux, threshold); else addMidHit(time, flux, threshold);
      }
      expire(longWin, t);
      expire(shortWin, t);
      if (t >= nextEstimate) {
        nextEstimate = t + (locked ? cfg.every : cfg.every / 2);
        estimate(t);
      }
    },
  };
}

// ---------- the game's listener ----------
const Beat = (() => {
  let tracker = null;
  let analyser = null;
  let spectrum = null;
  let wave = null;
  let lastNow = 0;
  let latency = 0;
  const off = { source: 'none', presence: 0, level: 0, bass: 0, mid: 0, high: 0, bands: new Float32Array(7), locked: false, bpm: 0, confidence: 0, beat: 0, bar: 0, pulse: 0, hits: 0, latency: 0, lockedAt: -1 };
  let wantedSong = false;
  let pendingStart = false;
  let endSeconds = 0;
  let pendingEnd = false;

  const hasMixer = () => typeof Mixer !== 'undefined' && Mixer;

  // How long until what the analyser hears reaches the player (seconds).
  function measureLatency(ctx, now) {
    let lat = 0;
    let known = false;
    if (Number.isFinite(ctx.outputLatency) && ctx.outputLatency > 0) { lat += ctx.outputLatency; known = true; }
    if (Number.isFinite(ctx.baseLatency) && ctx.baseLatency > 0) lat += ctx.baseLatency;
    if (!known && typeof ctx.getOutputTimestamp === 'function') {
      // Where the speakers are right now, from the browser's own timestamp
      const ts = ctx.getOutputTimestamp();
      if (ts && ts.contextTime > 0 && ts.performanceTime > 0) {
        const est = ctx.currentTime - (ts.contextTime + (now - ts.performanceTime) / 1000);
        if (est > 0 && est < BEAT_CFG.maxLatency) lat = Math.max(lat, est);
      }
    }
    return Math.min(BEAT_CFG.maxLatency, lat);
  }

  function update(now = (typeof performance !== 'undefined' ? performance.now() : Date.now())) {
    const dt = lastNow ? Math.min(0.25, Math.max(0, (now - lastNow) / 1000)) : 1 / 30;
    lastNow = now;
    const mixer = hasMixer();
    const a = mixer && mixer.musicRouted() ? mixer.musicAnalyser() : null;
    if (!a) {
      off.source = mixer ? 'clock' : 'none';   // no Web Audio, or the preview couldn't be routed
      return off;
    }
    const ctx = a.context;
    if (a !== analyser) {
      analyser = a;
      tracker = createBeatTracker(ctx.sampleRate, a.fftSize);
      spectrum = new Float32Array(a.frequencyBinCount);
      wave = new Float32Array(a.fftSize);
    }
    if (pendingStart) { tracker.start(ctx.currentTime); pendingStart = false; }
    if (pendingEnd) { tracker.end(endSeconds); pendingEnd = false; }
    const s = tracker.state;
    s.source = 'music';
    const t = ctx.currentTime;
    const listening = wantedSong || s.presence > 0;
    if (listening && ctx.state === 'running' && t > 0) {
      a.getFloatFrequencyData(spectrum);
      a.getFloatTimeDomainData(wave);
      tracker.analyse(t, spectrum, wave);
    }
    const target = measureLatency(ctx, now);
    latency += (target - latency) * (latency ? 0.1 : 1);
    s.latency = latency;
    tracker.present(t - latency + BEAT_CFG.displayLead, dt, listening && ctx.state === 'running');
    return s;
  }

  return {
    update,
    get state() { return tracker && analyser ? tracker.state : off; },
    // game.js: a song starts playing (after Mixer.startSong()) …
    songStarted() { wantedSong = true; pendingStart = true; pendingEnd = false; },
    // … or is ending (fading out over `seconds`), or stopped
    songEnding(seconds = 0.8) { wantedSong = false; pendingEnd = true; endSeconds = seconds; },
    // The next beat in AudioContext time (a sound started then lands on it), or null
    nextBeatTime() {
      if (!tracker || !analyser) return null;
      return tracker.nextBeatTime(analyser.context.currentTime);
    },
    // Seconds from now until the next beat is heard, or null
    secondsToNextBeat() {
      const t = this.nextBeatTime();
      return t === null ? null : Math.max(0, t - analyser.context.currentTime);
    },
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = { createBeatTracker, Beat, BEAT_CFG };
