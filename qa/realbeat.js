// Real song previews through the game's own mixer, beat tracker and building, in
// Google Chrome (which plays Apple's AAC previews).
//
//   node realbeat.js <gameDir> <outDir> lookup
//       finds each song's preview on Apple (one lookup for all of them, as the game
//       does per song) and writes <outDir>/previews.json; downloads the two previews a
//       "splice" song joins into /tmp/previews (never into outDir) and joins them
//   node realbeat.js <gameDir> <outDir> bpm <cpuRate> [ids…]
//       plays each preview to the end, calling Beat.update() 30 times a second like the
//       building does, with the CPU slowed <cpuRate>× (1 = not at all); writes
//       <outDir>/real-<rate>x.json (everything) and .txt (one line a song)
//   node realbeat.js <gameDir> <outDir> frames [ids…]
//       the building itself (elevator.js) in a zone, following a song: every frame it
//       draws in a few seconds goes to <outDir>/frames/<id>/, the beat state to .json
//
// The page loads the previews straight from Apple, exactly as the game does (Apple's
// server sends Access-Control-Allow-Origin: *, so the analyser can hear them). A spliced
// song, or a preview the page couldn't load itself, is served to the page with the same
// header. With LOCAL=<dir> nothing comes from the internet: <dir>/<id>.m4a instead.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
let pw;
try { pw = require('playwright'); } catch { pw = require('/opt/npm-tools/node_modules/playwright'); }

const [gameDir, outDir, mode = 'bpm', ...rest] = process.argv.slice(2);
const rate = mode === 'bpm' ? Number(rest.shift() || 1) : 1;
const shard = mode === 'hits' ? (rest.shift() || '0/1').split('/').map(Number) : [0, 1];
const only = rest;
const LOCAL = process.env.LOCAL || '';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const TMP = '/tmp/previews';
const SONGS = JSON.parse(fs.readFileSync(path.join(__dirname, 'real-songs.json'), 'utf8'))
  .concat(fs.existsSync(path.join(__dirname, 'extra-songs.json')) ? JSON.parse(fs.readFileSync(path.join(__dirname, 'extra-songs.json'), 'utf8')) : []);
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ---------- finding the previews ----------
async function lookup() {
  const found = {};
  const real = SONGS.filter((s) => s.itunesId);
  if (LOCAL) {
    for (const s of real) found[s.id] = `https://audio.test/${s.id}.m4a`;
  } else {
    for (let attempt = 0; attempt < 4 && Object.keys(found).length < real.length; attempt++) {
      try {
        const ids = real.filter((s) => !found[s.id]).map((s) => s.itunesId).join(',');
        const r = await fetch(`https://itunes.apple.com/lookup?id=${ids}&country=us&entity=song`);
        const j = await r.json();
        for (const x of j.results || []) {
          const s = real.find((q) => q.itunesId === x.trackId);
          if (s && x.previewUrl) found[s.id] = x.previewUrl;
        }
      } catch (e) { say('lookup failed:', e.message); }
      if (Object.keys(found).length < real.length) await sleep(5000);
    }
  }
  for (const s of real) if (!found[s.id]) say('no preview for', s.id);
  // the spliced songs: two previews joined at a point (stays in /tmp, never committed)
  for (const s of SONGS.filter((q) => q.splice)) {
    const [a, b, at] = s.splice;
    const files = [];
    for (const id of [a, b]) {
      const file = path.join(TMP, `${id}.m4a`);
      if (LOCAL) fs.copyFileSync(path.join(LOCAL, `${id}.m4a`), file);
      else fs.writeFileSync(file, Buffer.from(await (await fetch(found[id])).arrayBuffer()));
      files.push(file);
    }
    const out = path.join(TMP, `${s.id}.wav`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', files[0], '-i', files[1], '-filter_complex',
      `[0:a]atrim=0:${at},asetpts=PTS-STARTPTS[a];[1:a]atrim=0:${30 - at},asetpts=PTS-STARTPTS[b];[a][b]concat=n=2:v=0:a=1,aresample=44100`, '-ac', '2', out]);
    found[s.id] = `https://audio.test/${s.id}.wav`;
  }
  fs.writeFileSync(path.join(outDir, 'previews.json'), JSON.stringify(found, null, 1));
  say('previews:', Object.keys(found).length, 'of', SONGS.length);
}

// ---------- the page ----------
const PAGE = `<!doctype html><html><body style="margin:0;background:#111"><canvas id=scene></canvas>
${['config.js', 'avatar.js', 'elevator.js', 'mixer.js', 'beat.js'].map((f) => `<script src="https://page.test/js/${f}"></script>`).join('\n')}
</body></html>`;

async function newPage(browser) {
  const ctx = await browser.newContext({ viewport: { width: 400, height: 300 } });
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.route('https://page.test/**', (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === '/') return r.fulfill({ body: PAGE, contentType: 'text/html' });
    return r.fulfill({ body: fs.readFileSync(path.join(gameDir, u.pathname)), contentType: 'text/javascript' });
  });
  // a spliced song, a local file, or a preview fetched here: served with CORS, like Apple
  await p.route('https://audio.test/**', (r) => {
    const name = new URL(r.request().url()).pathname.slice(1);
    const file = fs.existsSync(path.join(TMP, name)) ? path.join(TMP, name) : path.join(LOCAL, name);
    r.fulfill({ body: fs.readFileSync(file), contentType: name.endsWith('.wav') ? 'audio/wav' : 'audio/mp4', headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await p.goto('https://page.test/');
  return p;
}

// Start the song as the game does: the element routed through the mix, then
// Mixer.startSong() and Beat.songStarted() once it plays.
const START = `async (src) => {
  const el = new Audio();
  el.crossOrigin = 'anonymous';
  el.preload = 'auto';
  document.body.appendChild(el);
  Mixer.unlock();
  const routed = Mixer.attachMusic(el);
  window.__est = [];
  BEAT_CFG.onEstimate = (t, bpm, conf) => window.__est.push([t, bpm, conf]);
  el.src = src;
  try { await Promise.race([el.play(), new Promise((_, no) => setTimeout(() => no(new Error('timed out')), 15000))]); }
  catch (e) { return { error: 'play: ' + e.message + (el.error ? ' (media error ' + el.error.code + ')' : '') }; }
  Mixer.startSong();
  Beat.songStarted();
  window.__el = el;
  window.__t0 = Mixer.context().currentTime;
  return { routed };
}`;

async function start(p, song, src) {
  let r = await p.evaluate(`(${START})(${JSON.stringify(src)})`);
  let via = src.startsWith('https://audio.test/') ? (LOCAL ? 'local file' : 'joined here') : 'straight from Apple';
  if (r.error && !src.startsWith('https://audio.test/')) {
    // the page couldn't get it itself: fetch it here and hand it over (with CORS)
    say(song.id, r.error, '— fetching it here instead');
    const file = path.join(TMP, `${song.id}.m4a`);
    fs.writeFileSync(file, Buffer.from(await (await fetch(src)).arrayBuffer()));
    await p.reload();
    r = await p.evaluate(`(${START})(${JSON.stringify(`https://audio.test/${song.id}.m4a`)})`);
    via = 'fetched by the test, served with CORS';
  }
  return { ...r, via };
}

// ---------- tempo and lock-on, song by song ----------
function summarise(song, res) {
  const rows = res.log;   // [t, locked, bpm, conf, hits, level, presence, pulse, bar, cost]
  const segs = [];
  let cur = null;
  for (const [t, locked, bpm] of rows) {
    if (locked && cur && Math.abs(bpm / cur.bpm - 1) < 0.04 && t - cur.to < 1.2) { cur.to = t; cur.sum += bpm; cur.n++; cur.bpm = cur.sum / cur.n; }
    else if (locked) { cur = { from: t, to: t, sum: bpm, n: 1, bpm }; segs.push(cur); }
  }
  const tempos = segs.filter((s) => s.to - s.from >= 1).map((s) => ({ from: +s.from.toFixed(1), to: +s.to.toFixed(1), bpm: +s.bpm.toFixed(1) }));
  const after = rows.filter((r) => res.lockedAt >= 0 && r[0] >= res.lockedAt);
  const lockedShare = after.length ? after.filter((r) => r[1]).length / after.length : 0;
  const firstHit = (rows.find((r) => r[4] > 0) || [null])[0];
  const costs = rows.map((r) => r[9]).sort((a, b) => a - b);
  const main = tempos.slice().sort((a, b) => (b.to - b.from) - (a.to - a.from))[0] || null;
  const moving = new Set(rows.filter((r) => r[0] > 1).map((r) => r[8])).size;   // distinct beat counts: never frozen
  return {
    id: song.id, title: song.title, artist: song.artist, kind: song.kind, via: res.via, routed: res.routed,
    lockedAt: res.lockedAt >= 0 ? +res.lockedAt.toFixed(1) : null,
    tempos, mainBpm: main ? main.bpm : null, lockedShare: +lockedShare.toFixed(2), firstHit,
    beatsCounted: moving, seconds: rows.length ? rows[rows.length - 1][0] : 0,
    costMedian: costs[costs.length >> 1], costP95: costs[Math.floor(costs.length * 0.95)],
    latency: res.latency, errors: res.errors,
  };
}

async function bpmRun() {
  const previews = JSON.parse(fs.readFileSync(path.join(outDir, 'previews.json'), 'utf8'));
  const browser = await pw.chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const all = [];
  const lines = [];
  for (const song of SONGS) {
    if (only.length ? !only.includes(song.id) : song.extra) continue;
    if (!previews[song.id]) { lines.push(`${song.title}: no preview`); continue; }
    const p = await newPage(browser);
    const cdp = await p.context().newCDPSession(p);
    if (rate > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    const st = await start(p, song, previews[song.id]);
    if (st.error) { lines.push(`${song.title}: ${st.error}`); say(song.id, st.error); await p.context().close(); continue; }
    const res = await p.evaluate(() => new Promise((done) => {
      const el = window.__el;
      const ctx = Mixer.context();
      const t0 = window.__t0;
      const log = [];
      let lastDraw = 0;
      const stop = setTimeout(finish, 45000);
      function finish() {
        clearTimeout(stop);
        const s = Beat.state;
        done({ source: s.source, lockedAt: s.lockedAt, latency: s.latency, duration: el.duration,
          est: window.__est.map(([t, b, c]) => [+(t - t0).toFixed(2), +b.toFixed(1), +c.toFixed(2)]), log });
      }
      function frame(now) {
        if (el.ended || el.error || (el.duration && el.currentTime > el.duration - 0.15)) return finish();
        if (now - lastDraw >= 1000 / 30 - 2) {          // 30 frames a second, like the building
          lastDraw = now;
          const a = performance.now();
          const s = Beat.update(now);
          const cost = performance.now() - a;
          log.push([+(ctx.currentTime - t0).toFixed(3), s.locked ? 1 : 0, +s.bpm.toFixed(2), +s.confidence.toFixed(3), s.hits,
            +s.level.toFixed(3), +s.presence.toFixed(3), +s.pulse.toFixed(3), s.bar, +cost.toFixed(3)]);
        }
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }));
    res.via = st.via; res.routed = st.routed; res.errors = p.errors;
    const sum = summarise(song, res);
    all.push({ ...sum, est: res.est, log: res.log });
    const tempos = sum.tempos.map((t) => `${t.bpm} (${t.from}–${t.to}s)`).join(' → ') || 'never locked';
    const line = `${song.title} [${song.kind}]: ${tempos}; locked after ${sum.lockedAt ?? '–'}s, locked ${Math.round(sum.lockedShare * 100)}% of the time after; first hit ${sum.firstHit ?? '–'}s; ${sum.beatsCounted} beats/hits counted; update() median ${sum.costMedian}ms; ${st.via}${st.routed ? '' : ' NOT ROUTED'} ${res.source}${p.errors.length ? ' ERRORS ' + p.errors.join(' | ') : ''}`;
    lines.push(line);
    say(`${rate}x`, line);
    await p.context().close();
  }
  fs.writeFileSync(path.join(outDir, `real-${rate}x.json`), JSON.stringify(all));
  fs.writeFileSync(path.join(outDir, `real-${rate}x.txt`), lines.join('\n') + '\n');
  await browser.close();
}

// ---------- every hit heard, frame by frame (to try the tempo logic on real songs, offline) ----------
async function hitsRun() {
  const previews = JSON.parse(fs.readFileSync(path.join(outDir, 'previews.json'), 'utf8'));
  const browser = await pw.chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const all = [];
  const songs = SONGS.filter((s, i) => i % shard[1] === shard[0] && (!only.length || only.includes(s.id)));
  for (const song of songs) {
    if (!previews[song.id]) continue;
    const p = await newPage(browser);
    // everything the tempo logic sees, in order: hits, then a frame's time
    await p.evaluate(() => {
      window.__events = [];
      BEAT_CFG.onFrame = (t) => window.__events.push(['f', t]);
      BEAT_CFG.onHit = (time, low, flux, threshold) => window.__events.push(['h', time, low, flux, threshold]);
    });
    const st = await start(p, song, previews[song.id]);
    if (st.error) { say(song.id, st.error); await p.context().close(); continue; }
    const res = await p.evaluate(() => new Promise((done) => {
      const el = window.__el;
      const ctx = Mixer.context();
      const t0 = window.__t0;
      const log = [];
      let lastDraw = 0;
      const stop = setTimeout(finish, 45000);
      function finish() {
        clearTimeout(stop);
        const s = Beat.state;
        done({ t0, lockedAt: s.lockedAt, events: window.__events, est: window.__est, log });
      }
      function frame(now) {
        if (el.ended || el.error || (el.duration && el.currentTime > el.duration - 0.15)) return finish();
        if (now - lastDraw >= 1000 / 30 - 2) {
          lastDraw = now;
          const s = Beat.update(now);
          log.push([+(ctx.currentTime - t0).toFixed(3), s.locked ? 1 : 0, +s.bpm.toFixed(2)]);
        }
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }));
    all.push({ id: song.id, title: song.title, artist: song.artist, year: song.year, kind: song.kind, via: st.via, routed: st.routed, errors: p.errors, ...res });
    say('hits', song.id, res.events.filter((e) => e[0] === 'h').length, 'hits, locked at', res.lockedAt.toFixed(1));
    await p.context().close();
  }
  fs.writeFileSync(path.join(outDir, `hits-${shard[0]}.json`), JSON.stringify(all));
  await browser.close();
}

// ---------- the building following a song ----------
// floor: where the car waits (a zone); clips: [from, seconds, hurry?] of the preview
const FRAME_SONGS = [
  { id: 'blinding-lights', floor: 102, clips: [[9, 4]] },
  { id: 'stay-with-me', floor: 27, clips: [[20, 5]] },
  { id: 'hotline-bling', floor: 72, clips: [[16, 4.5]] },
  { id: 'humble', floor: 47, clips: [[9, 4.5]] },
  { id: 'someone-like-you', floor: 152, clips: [[9, 4.5]] },
  { id: 'titanium', floor: 2, clips: [[9, 4], [24.6, 3, true]] },
];
// (FRAMES=id,id… films only those)
async function framesRun() {
  const previews = JSON.parse(fs.readFileSync(path.join(outDir, 'previews.json'), 'utf8'));
  const browser = await pw.chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  for (const f of FRAME_SONGS) {
    if (only.length && !only.includes(f.id)) continue;
    if (process.env.FRAMES && !process.env.FRAMES.split(',').includes(f.id)) continue;
    const song = SONGS.find((s) => s.id === f.id);
    if (!previews[f.id]) continue;
    const p = await newPage(browser);
    // the building, the size of the game's on a laptop, waiting at the floor with its doors open
    await p.evaluate(async (floor) => {
      const c = document.getElementById('scene');
      c.width = 220; c.height = 150;
      window.__elevator = createElevator(c, {});
      window.__elevator.resize(220, 150);
      window.__elevator.goTo(floor, true);
      await new Promise((r) => window.__elevator.onceSettled(r));
    }, f.floor);
    const st = await start(p, song, previews[f.id]);
    if (st.error) { say(f.id, st.error); await p.context().close(); continue; }
    const shots = await p.evaluate((clips) => new Promise((done) => {
      const el = window.__el;
      const elevator = window.__elevator;
      elevator.setMusic(true);
      const c = document.getElementById('scene');
      const shots = [];
      let last = '';
      const end = Math.max(...clips.map(([from, len]) => from + len));
      const hurried = new Set();
      function grab() {
        const t = el.currentTime;
        clips.forEach(([from, , hurry], i) => { if (hurry && t >= from - 0.6 && !hurried.has(i)) { hurried.add(i); elevator.setHurry(true); } });
        const i = clips.findIndex(([from, len]) => t >= from && t < from + len);
        if (i >= 0) {
          const url = c.toDataURL();
          if (url !== last) {   // a newly drawn frame
            last = url;
            const s = Beat.state;
            shots.push({ clip: i, t: +t.toFixed(3), url, locked: s.locked, bpm: +s.bpm.toFixed(1), beat: +s.beat.toFixed(3), bar: s.bar, pulse: +s.pulse.toFixed(3), level: +s.level.toFixed(3), presence: +s.presence.toFixed(3), carMiddle: elevator.carMiddle() });
          }
        }
        if (t >= end || el.ended) return done(shots);
        requestAnimationFrame(grab);
      }
      requestAnimationFrame(grab);
    }), f.clips);
    const dir = path.join(outDir, 'frames', f.id);
    fs.mkdirSync(dir, { recursive: true });
    shots.forEach((s, n) => {
      fs.writeFileSync(path.join(dir, `${s.clip}-${String(n).padStart(3, '0')}.png`), Buffer.from(s.url.split(',')[1], 'base64'));
      delete s.url;
    });
    fs.writeFileSync(path.join(outDir, 'frames', `${f.id}.json`), JSON.stringify({ ...f, title: song.title, via: st.via, routed: st.routed, errors: p.errors, shots }));
    say('frames', f.id, shots.length, 'frames', st.via, p.errors.join(' | '));
    await p.context().close();
  }
  await browser.close();
}

(async () => {
  if (mode === 'lookup') await lookup();
  else if (mode === 'bpm') await bpmRun();
  else if (mode === 'frames') await framesRun();
  else if (mode === 'hits') await hitsRun();
  else throw new Error('mode: lookup, bpm or frames');
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
