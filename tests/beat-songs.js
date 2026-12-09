/*
 * Made-up songs for testing beat.js, and an imitation of the browser's music
 * analyser, so the tracker can be tested in Node, much faster than real time.
 *
 *   const { SONGS, render, frames } = require('./beat-songs.js');
 *   const audio = render(SONGS.dance128);            // Float32Array, 44.1 kHz mono
 *   for (const f of frames(audio)) tracker.analyse(f.t, f.spectrum, f.wave);
 *
 * Each song lists its real tempo and which tempos count as right (a hip-hop
 * song's half-time feel is right too).
 */
const RATE = 44100;

// ---------- instruments ----------
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
}
const noise = rng(7);
function add(out, start, length, fn) {
  const a = Math.max(0, Math.round(start * RATE));
  const b = Math.min(out.length, a + Math.round(length * RATE));
  for (let i = a; i < b; i++) out[i] += fn((i - a) / RATE);
}
const kick = (out, t, amp = 1) => {
  let phase = 0;
  let last = 0;
  add(out, t, 0.4, (x) => {
    const f = 48 + 90 * Math.exp(-x / 0.025);
    phase += (2 * Math.PI * f) / RATE;
    last = Math.sin(phase) * Math.exp(-x / 0.18) * amp * 0.9;
    return last + (x < 0.004 ? noise() * 0.3 * amp : 0);
  });
};
const snare = (out, t, amp = 1) => add(out, t, 0.25, (x) => (noise() * 0.45 * Math.exp(-x / 0.07) + Math.sin(2 * Math.PI * 185 * x) * 0.35 * Math.exp(-x / 0.04)) * amp);
let hp = 0;
const hat = (out, t, amp = 1) => add(out, t, 0.06, (x) => { const n = noise(); const v = n - hp; hp = n; return v * 0.12 * Math.exp(-x / 0.018) * amp; });
const bass = (out, t, len, f, amp = 1) => add(out, t, len, (x) => {
  const env = Math.min(1, x / 0.006) * Math.exp(-x / (len * 0.8));
  return (Math.sin(2 * Math.PI * f * x) + 0.3 * Math.sin(4 * Math.PI * f * x)) * 0.35 * env * amp;
});
const pad = (out, t, len, freqs, amp = 1) => add(out, t, len, (x) => {
  const env = Math.min(1, x / 0.3) * Math.min(1, (len - x) / 0.3);
  let v = 0;
  for (const f of freqs) v += Math.sin(2 * Math.PI * f * x) + 0.2 * Math.sin(6 * Math.PI * f * x);
  return v * 0.05 * env * amp;
});
const piano = (out, t, freqs, amp = 1) => add(out, t, 1.6, (x) => {
  let v = 0;
  for (const f of freqs) v += Math.sin(2 * Math.PI * f * x) * (1 + 0.5 * Math.sin(2 * Math.PI * 2 * f * x));
  return v * 0.09 * Math.exp(-x / 0.5) * Math.min(1, x / 0.003) * amp;
});

const CHORDS = [[220, 277, 330], [175, 220, 262], [262, 330, 392], [196, 247, 294]];
const ROOTS = [55, 43.65, 65.41, 49];

// A song: tempo, length, and what plays on which beat of a 4-beat bar.
function groove(out, { bpm, from = 0, to, kicks = [], snares = [], hats = 0, bassAt = null, pads = true, swing = 0, kickAmp = 1, snareAmp = 1, chordsEvery = 4, pianoBeats = null, pianoAmp = 1, rolls = false }) {
  const beat = 60 / bpm;
  const bar = 4 * beat;
  for (let b0 = from, n = 0; b0 < to - 1e-9; b0 += bar, n++) {
    const chord = CHORDS[Math.floor(n / (chordsEvery / 4)) % 4];
    const root = ROOTS[Math.floor(n / (chordsEvery / 4)) % 4];
    for (const k of kicks) if (b0 + k * beat < to) kick(out, b0 + k * beat, kickAmp);
    for (const s of snares) if (b0 + s * beat < to) snare(out, b0 + s * beat, snareAmp);
    if (hats) for (let h = 0; h < 4; h += 1 / hats) if (b0 + h * beat < to) hat(out, b0 + h * beat + (Math.round(h * hats) % 2 ? swing * beat / hats : 0), Math.round(h * hats) % 2 ? 0.7 : 1);
    if (rolls && n % 2 === 1) for (let r = 0; r < 6; r++) hat(out, b0 + 3 * beat + (r * beat) / 6, 0.8);
    if (bassAt) for (const [at, len] of bassAt) if (b0 + at * beat < to) bass(out, b0 + at * beat, len * beat, root);
    if (pads) pad(out, b0, Math.min(bar, to - b0), chord.map((f) => f / 2), 1);
    if (pianoBeats) for (const pb of pianoBeats) if (b0 + pb * beat < to) piano(out, b0 + pb * beat, pb === 0 ? chord.concat([root * 2]) : [chord[Math.round(pb * 2) % 3] * 2], pianoAmp);
  }
}

const SONGS = {
  pop104: {
    name: 'Pop, 104 BPM', bpm: 104, right: [104], seconds: 26,
    make: (o, s) => groove(o, { bpm: 104, to: s, kicks: [0, 2, 2.5], snares: [1, 3], hats: 2, bassAt: [[0, 0.5], [0.5, 0.5], [1, 0.5], [1.5, 0.5], [2, 0.5], [2.5, 0.5], [3, 0.5], [3.5, 0.5]] }),
  },
  dance128: {
    name: 'Dance, 128 BPM, four on the floor', bpm: 128, right: [128], seconds: 26,
    make: (o, s) => groove(o, { bpm: 128, to: s, kicks: [0, 1, 2, 3], snares: [1, 3], hats: 2, bassAt: [[0.5, 0.4], [1.5, 0.4], [2.5, 0.4], [3.5, 0.4]] }),
  },
  fast171: {
    name: 'Fast synth-pop, 171 BPM', bpm: 171, right: [171], seconds: 26,
    make: (o, s) => groove(o, { bpm: 171, to: s, kicks: [0, 1, 2, 3], snares: [1, 3], hats: 2, bassAt: [[0, 1], [1, 1], [2, 1], [3, 1]] }),
  },
  hiphop90: {
    name: 'Boom-bap hip-hop, 90 BPM', bpm: 90, right: [90], seconds: 26,
    make: (o, s) => groove(o, { bpm: 90, to: s, kicks: [0, 0.75, 2.5], snares: [1, 3], hats: 2, swing: 0.15, bassAt: [[0, 0.7], [2.5, 1]] }),
  },
  trap140: {
    name: 'Trap, 140 BPM (half-time feel, 70)', bpm: 140, right: [70, 140], seconds: 26,
    make: (o, s) => groove(o, { bpm: 140, to: s, kicks: [0, 1.5, 3.5], snares: [2], hats: 4, rolls: true, bassAt: [[0, 1.4], [1.5, 2], [3.5, 0.5]] }),
  },
  ballad72: {
    name: 'Slow ballad, 72 BPM', bpm: 72, right: [72], seconds: 26,
    make: (o, s) => groove(o, { bpm: 72, to: s, kicks: [0, 2], snares: [1, 3], kickAmp: 0.6, snareAmp: 0.35, hats: 0, bassAt: [[0, 2], [2, 2]], pianoBeats: [0, 1, 2, 3], pads: true }),
  },
  quietIntro: {
    name: 'Quiet piano intro (10 s), then drums at 116 BPM', bpm: 116, right: [116], seconds: 26, drumsFrom: 10,
    make: (o, s) => {
      groove(o, { bpm: 116, to: 10, pianoBeats: [0, 2], pianoAmp: 0.5, pads: true });
      groove(o, { bpm: 116, from: 10, to: s, kicks: [0, 2, 2.5], snares: [1, 3], hats: 2, bassAt: [[0, 1], [1, 1], [2, 1], [3, 1]] });
    },
  },
  tempoChange: {
    name: 'Tempo change: 96 BPM, then 132 BPM from 13 s', bpm: 132, right: [132], seconds: 28, changeAt: 13, before: 96,
    make: (o, s) => {
      groove(o, { bpm: 96, to: 13, kicks: [0, 1, 2, 3], snares: [1, 3], hats: 2, bassAt: [[0.5, 0.4], [1.5, 0.4], [2.5, 0.4], [3.5, 0.4]] });
      groove(o, { bpm: 132, from: 13, to: s, kicks: [0, 1, 2, 3], snares: [1, 3], hats: 2, bassAt: [[0.5, 0.4], [1.5, 0.4], [2.5, 0.4], [3.5, 0.4]] });
    },
  },
  drumless66: {
    name: 'Piano only, no drums, 66 BPM', bpm: 66, right: null, seconds: 26,
    make: (o, s) => groove(o, { bpm: 66, to: s, pianoBeats: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], pianoAmp: 0.6, pads: false, bassAt: [[0, 4]] }),
  },
  silence: { name: 'Silence', bpm: 0, right: null, seconds: 8, make: () => {} },
};

function render(song) {
  const out = new Float32Array(Math.round(song.seconds * RATE));
  song.make(out, song.seconds);
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  if (peak > 0) for (let i = 0; i < out.length; i++) out[i] *= 0.7 / peak;
  return out;
}

// ---------- the analyser, imitated ----------
// Like the browser's AnalyserNode (fftSize 2048, smoothing 0.6): a Blackman
// window over the last 2048 samples, an FFT, magnitudes smoothed with the
// previous reading, then dB. Read at 30 frames a second (a little jitter), at
// audio times that move in 128-sample steps, as in the browser.
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k); const wi = Math.sin(ang * k);
        const ur = re[i + k]; const ui = im[i + k];
        const vr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi;
        const vi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr;
        re[i + k] = ur + vr; im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
      }
    }
  }
}
function* frames(audio, { fps = 30, fftSize = 2048, smoothing = 0.6, jitter = 0.004, startAt = 0 } = {}) {
  const N = fftSize;
  const win = new Float64Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / N) + 0.08 * Math.cos((4 * Math.PI * i) / N);
  const smooth = new Float64Array(N / 2);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const spectrum = new Float32Array(N / 2);
  const wave = new Float32Array(N);
  const r = rng(99);
  for (let k = 1; ; k++) {
    const wall = k / fps + r() * jitter;
    const end = Math.floor((wall * RATE) / 128) * 128;    // audio moves in 128-sample blocks
    if (end > audio.length) return;
    for (let i = 0; i < N; i++) { const j = end - N + i; wave[i] = j >= 0 ? audio[j] : 0; re[i] = wave[i] * win[i]; im[i] = 0; }
    fft(re, im);
    for (let b = 0; b < N / 2; b++) {
      const mag = Math.sqrt(re[b] * re[b] + im[b] * im[b]) / N;
      smooth[b] = smoothing * smooth[b] + (1 - smoothing) * mag;
      spectrum[b] = 20 * Math.log10(smooth[b] || 1e-12);
    }
    yield { t: startAt + end / RATE, spectrum, wave };
  }
}

module.exports = { SONGS, render, frames, RATE };
