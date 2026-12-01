/*
 * listening-candidates.js — lists the clips where a signature sound or a
 * second language is likely, for review. A candidate needs two kinds of
 * evidence:
 *   1. the song's Wikipedia article mentions the sound or the language, and
 *   2. the preview clip itself: the sound-event model (PANNs, AudioSet
 *      classes) hears that instrument for at least 2 seconds, or Whisper
 *      hears a passage in that language.
 * Two sound models were run on every clip: PANNs (per second, tools/audio.py)
 * and the Audio Spectrogram Transformer (5-second windows, tools/audio2.py).
 * Each candidate is then checked by reading the clip's transcript or the
 * detections, and the decisions go in tools/listening.json.
 *
 *   node tools/listening-candidates.js <data folder>
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const W = require('./wikitext.js');

// Sound name in the game -> AudioSet classes that hear it, and words in an article that mention it.
const SOUNDS = {
  Saxophone: { classes: ['Saxophone'], words: /saxophon|\bsax\b|\bsaxes\b/i },
  Whistling: { classes: ['Whistling'], words: /whistl/i },
  'Talk box': { classes: ['Synthetic singing'], words: /talk ?box/i },
  Harmonica: { classes: ['Harmonica'], words: /harmonica/i },
  Accordion: { classes: ['Accordion'], words: /accordion/i },
  Bagpipes: { classes: ['Bagpipes'], words: /bagpipe/i },
  Banjo: { classes: ['Banjo'], words: /banjo/i },
  Ukulele: { classes: ['Ukulele'], words: /ukulele/i },
  Sitar: { classes: ['Sitar'], words: /sitar/i },
  'Steel drums': { classes: ['Steelpan'], words: /steel ?(drum|pan)/i },
  Marimba: { classes: ['Marimba, xylophone'], words: /marimba/i },
  Xylophone: { classes: ['Marimba, xylophone'], words: /xylophone/i },
  Flute: { classes: ['Flute'], words: /\bflutes?\b/i },
  Horns: { classes: ['Trumpet', 'Brass instrument', 'Trombone'], words: /trumpet|horn section|\bhorns\b|\bbrass\b/i },
  Violin: { classes: ['Violin, fiddle'], words: /violin|fiddle/i },
  Strings: { classes: ['String section'], words: /string section|\bstrings\b/i },
  Harp: { classes: ['Harp'], words: /\bharps?\b(?!sichord)/i },
  Choir: { classes: ['Choir'], words: /\bchoir/i },
  Theremin: { classes: ['Theremin'], words: /theremin/i },
  Yodeling: { classes: ['Yodeling'], words: /yodel/i },
  Beatboxing: { classes: ['Beatboxing'], words: /beat ?box/i },
  Scratching: { classes: ['Scratching (performance technique)'], words: /scratch/i },
  Mandolin: { classes: ['Mandolin'], words: /mandolin/i },
  Glockenspiel: { classes: ['Glockenspiel'], words: /glockenspiel/i },
  'Sleigh bells': { classes: ['Jingle bell'], words: /sleigh ?bells?|jingle bells?/i },
  Cowbell: { classes: ['Cowbell'], words: /cowbell/i },
  Didgeridoo: { classes: ['Didgeridoo'], words: /didgeridoo/i },
  Bells: { classes: ['Church bell', 'Bell'], words: /church bells?|\bbells\b/i },
};
const LANGS = {
  es: 'Spanish', en: 'English', pt: 'Portuguese', fr: 'French', it: 'Italian', de: 'German', ko: 'Korean', ja: 'Japanese',
  hi: 'Hindi', pa: 'Punjabi', ar: 'Arabic', he: 'Hebrew', yo: 'Yoruba', sw: 'Swahili', zu: 'Zulu', tl: 'Tagalog',
  ht: 'Haitian Creole', el: 'Greek', ru: 'Russian', zh: 'Mandarin', sq: 'Albanian',
};

function seconds(series, min) { return (series || []).filter((v) => v >= min).length; }

function main() {
  const dir = process.argv[2] || 'data';
  const read = (name) => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, `${name}.json.gz`))));
  const songsWiki = read('songs-wiki');
  const songs = JSON.parse(fs.readFileSync(path.join(dir, 'songs-min.json'), 'utf8'));
  const audio = {};
  for (const f of fs.readdirSync(dir).filter((f) => /^audio-\d+\.json$/.test(f))) Object.assign(audio, JSON.parse(fs.readFileSync(path.join(dir, f))));
  const out = [];
  for (const s of songs) {
    const a = audio[s.id];
    if (!a || a.error) continue;
    const text = W.plain(songsWiki[s.page]?.text || '');
    for (const [name, def] of Object.entries(SOUNDS)) {
      const mentioned = def.words.test(text);
      const heard = Math.max(...def.classes.map((c) => seconds(a.sed?.[c], 30)));
      const peak = Math.max(0, ...def.classes.flatMap((c) => a.sed?.[c] || []));
      if (mentioned && heard >= 1) {
        const m = text.match(new RegExp(`[^.]*${def.words.source}[^.]*\\.`, 'i'));
        out.push({ id: s.id, kind: 'sound', name, heard, peak, said: m ? m[0].trim().slice(0, 240) : '' });
      }
    }
    const langs = new Map();
    for (const w of a.windows || []) {
      if (w.p >= 0.5 && w.text && w.text.split(/\s+/).length >= 3) langs.set(w.lang, (langs.get(w.lang) || []).concat(w));
    }
    if (langs.size >= 2 || (a.whole && langs.size && ![...langs.keys()].includes(a.whole.lang))) {
      out.push({ id: s.id, kind: 'language', whole: a.whole, windows: (a.windows || []).map((w) => ({ start: w.start, lang: w.lang, p: w.p, text: w.text })) });
    }
  }
  return out;
}
module.exports = { SOUNDS, LANGS };
if (require.main === module) console.log(JSON.stringify(main(), null, 1));
