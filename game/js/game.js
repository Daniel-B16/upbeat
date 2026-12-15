/*
 * game.js — runs a ride of Upbeat.
 *
 * The flow:  title → loading → round (×5, each followed by a summary) → final
 *
 * Two modes:
 *   daily     – the same 5 songs for everyone, once a day (picked by daily.js)
 *   unlimited – 5 random songs, as many rides as you like
 *
 * This file picks the songs, plays the music, runs the timer, checks guesses
 * (using match.js), tells the elevator where to go (elevator.js), and updates
 * everything on the page.
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const SCREENS = ['title', 'loading', 'round', 'summary', 'compare', 'final'];
  const CATEGORY_ORDER = ['artist', 'title', 'album', 'year', 'genre', 'country', 'link', 'track'];
  const CATEGORY_NAMES = {
    artist: 'Artist', title: 'Song', album: 'Album or label', year: 'Year', genre: 'Genre',
    country: 'Country', link: 'Connections', track: 'Album track',
  };
  // Each kind of answer has a colour theme borrowed from a zone of the building:
  // the more it pays, the higher the zone (see the th-* rules in style.css).
  const ANSWER_THEME = {
    country: 'condemned',                       // Condemned Lobby
    genre: 'offices', yearClose: 'offices', // Walk-up Offices
    artist: 'grand',                            // Grand Hotel
    title: 'sky',                               // Sky Tower
    album: 'penthouse', yearExact: 'penthouse', // Penthouse Suites
    link: 'orbital',                            // Orbital Deck
    trackHit: 'condemned', trackDeep: 'grand',  // album tracks: a hit 2F, a lesser-known one 5F
  };
  // The colour of each theme, for things drawn or coloured in code (the "+N",
  // the car's ceiling light): bright versions of the zones'.
  const THEME_COLOURS = {
    condemned: '#ffb466', offices: '#9ff5d6', grand: '#ff7f90',
    sky: '#8fd8ff', penthouse: '#ffd85a', orbital: '#4ff0ff',
  };
  const themeOf = (slot) => (slot.cat === 'track' ? (slot.tier === 'hit' ? ANSWER_THEME.trackHit : ANSWER_THEME.trackDeep) : ANSWER_THEME[slot.cat]);
  // How a found fact is labelled in the list: "Connection (writer)", "Lesser-known album track"…
  function answerLabel(slot) {
    if (slot.cat === 'link') return `Connection (${slot.roles.join(' & ')})`;
    if (slot.cat === 'track') return slot.tier === 'hit' ? 'Album track (hit)' : 'Lesser-known album track';
    return CATEGORY_NAMES[slot.cat];
  }
  // A found fact's own label and text: the album or the record label, the
  // country and (on a collaboration) whose country it is.
  function foundAs(slot, shown) {
    const what = shown || slot.display;
    if (slot.cat === 'album') return { name: (slot.labels || []).includes(what) && what !== slot.album ? 'Record label' : 'Album', what };
    if (slot.cat === 'country' && slot.countryBy && slot.countryBy[what]) return { name: 'Country', what: `${what} · ${slot.countryBy[what]}` };
    return { name: answerLabel(slot), what };
  }
  // Why a date guess earned what it did, for the live list and the recap.
  function dateLine(round) {
    const song = round.song;
    if (round.yearGuess === null || round.yearGuess === undefined) return null;
    const reason = yearReason(round.yearGuess, song);
    const parts = [`Guessed ${round.yearGuess}`, `${reason}${round.yearCredit ? ` +${round.yearCredit}F` : ''}`];
    if (round.yearCredit !== FLOORS.yearExact) parts.push(`Released in ${song.year}`);
    return parts.join(' · ');
  }
  // A silent sound, played on the Start click so phones allow music later.
  const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

  const music = $('music');
  let currentRider = 'male'; // 'male' or 'female' (see avatar.js)
  let panelOpener = null;    // what had focus when a lobby panel opened, so it gets focus back

  // Everything that changes during a ride lives here.
  const state = {
    mode: 'daily',  // 'daily' or 'unlimited'
    dayKey: '',     // today's date, e.g. "2026-11-26"
    dayNumber: 0,   // which daily ride this is (#1, #2, …)
    result: null,   // the finished ride shown on the final screen
    rounds: [],     // the songs for this ride: [{ song, preview }]
    spares: [],     // backups in case a preview won't play
    index: 0,       // which round we're on
    floor: 0,       // floors earned so far
    tier: 0,        // which zone the page is styled as
    round: null,    // details of the current round (see startRound)
    log: [],        // results of finished rounds
    timer: null,
    timeLeft: 0,
    lastTick: null,
    playing: false, // true while the clock is running
    inRide: false,  // true from Start until the final screen
    rideId: 0,      // changes when a ride starts or is abandoned, so stale timers do nothing
    pool: [],       // the songs rides can use (worth all 55 floors)
    rideSongs: new Set(), // ids of every song in this ride, spares included, so none repeats
    swapPool: [],   // Unlimited: where a swapped-in song comes from
    swapUsed: false, // one Swap song pass per ride
    swapping: false, // true while the swapped-in song is loading
    challenge: null, // a challenge ride: the friend's link (challenge.js): { songs, floors, total, code }
  };
  // A friend's challenge from the page's address (?c=…), offered in the lobby
  // until it's been ridden to the end. A broken or edited link is ignored.
  let pendingChallenge = null;

  const elevator = createElevator($('scene'), {
    onPass: onFloorPass,
    onPassDown: onFloorPassDown,
    onArrive: onFloorArrive,
    onDoors: (opening) => Sfx.doors(opening),
    onVibe: panelVibe,
  });
  // A lobby's sounds (its surprise, the bell, the ding…) play over the elevator
  // music, which dips a little under them (see ambience.js).
  const lobbySound = (name, tier, data) => {
    Sfx.lobby(name, tier, data);
    if (typeof Ambience !== 'undefined') Ambience.duck(name);
  };
  const lobby = createLobby($('lobbyCanvas'), {
    onSound: lobbySound,
    onTalk: () => deskTalk(),   // the desk bell rang: the receptionist answers
    onGold: (which, what) => goldSays(which, what),   // a gold record on the wall, clicked
    onCrate: () => onCrateClick(),   // the record crate by the desk, clicked
  });
  // The end of a ride: the lobby of the zone it ended in, in the building's place (see showArrival)
  const arrival = createLobby($('arrivalCanvas'), {
    onSound: lobbySound,
    onTalk: () => deskTalk(),
    onGold: (which, what) => goldSays(which, what),
  });
  const compare = createCompare($('compareCanvas'));

  // While a song plays (and Web Audio can hear it), the panel moves with it a
  // little: the timer bar throbs with the bass and the guess box glows faintly
  // on each beat (style.css, from --bass and --beat). Off otherwise.
  // Each value goes on the one element that uses it (so only that element is
  // restyled), in steps of 1/32, and only when it has changed.
  let panelVibing = false;
  let shownBass = -1;
  let shownBeat = -1;
  function panelVibe(vibe) {
    const on = vibe.real && vibe.on > 0.01;
    if (on !== panelVibing) { panelVibing = on; $('screen-round').classList.toggle('vibing', on); }
    if (!on) return;
    const bass = Math.round(vibe.bass * vibe.on * 32) / 32;
    const beat = Math.round(vibe.pulse * vibe.on * 32) / 32;
    if (bass !== shownBass) { shownBass = bass; $('timer').style.setProperty('--bass', bass); }
    if (beat !== shownBeat) { shownBeat = beat; $('guessInput').style.setProperty('--beat', beat); }
  }

  // ---------- small helpers ----------
  function el(tag, className, textContent) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    // textContent (not innerHTML) so typed guesses can never inject HTML
    if (textContent !== undefined) node.textContent = textContent;
    return node;
  }

  function showScreen(name) {
    for (const s of SCREENS) $(`screen-${s}`).hidden = s !== name;
    const wasArrival = document.body.classList.contains('in-arrival');
    if (name !== 'final') hideArrival();
    if (name === 'title') enterLobby();
    else leaveLobby();
    if (name !== 'summary') untintPanel();   // (the recap's cover colours)
    if (name !== 'compare') compare.stop();
    // While the comparison is up, its picture takes the building's place (see style.css)
    const was = document.body.classList.contains('in-compare');
    document.body.classList.toggle('in-compare', name === 'compare');
    if (name === 'compare') sizeCompare();
    else if (was || wasArrival) sizeScene(); // the box may have been taller; refit the building to it
    // The building only draws while it can be seen (not in the lobby, not behind the VS picture)
    if (name === 'title' || name === 'compare') elevator.pause();
    else elevator.resume();
    if (name !== 'loading' && name !== 'round') dropKeyboard();
    fitKeyboard();
    soundScene();
  }

  // ---------- the sound around the songs (ambience.js) ----------
  // Each zone's background sound plays in the lobby, on the loading screen
  // (the building's ground floor, where the car is coming down to) and in the
  // lobby a ride ends in; the elevator music only in a lobby. Nothing under a
  // song or the recap.
  function soundScene() {
    if (typeof Ambience === 'undefined') return;
    const body = document.body.classList;
    let bed = null;
    let music = null;
    if (body.contains('in-lobby')) bed = music = Number(document.body.dataset.tier) || 0;
    else if (body.contains('in-arrival')) bed = music = arrivalTier;
    else if (!$('screen-loading').hidden) bed = tierForFloor(0);
    Ambience.scene({ bed, music });
  }
  // The first click or key press unlocks sound (browsers keep a page silent until then).
  function unlockSound() {
    Sfx.init();
    if (typeof Ambience !== 'undefined') Ambience.refresh();
  }

  function setFeedback(message, tone) {
    const box = $('feedback');
    box.textContent = message;
    box.className = `feedback ${tone || ''}`;
  }

  function shuffle(list) {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  // localStorage can be blocked (private browsing), so never let it crash the game.
  const store = {
    get(key, fallback) {
      try {
        const value = localStorage.getItem(`upbeat.${key}`);
        return value === null ? fallback : JSON.parse(value);
      } catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(`upbeat.${key}`, JSON.stringify(value)); } catch (e) { /* ignore */ }
    },
  };

  function artistLine(song) {
    const main = song.artists.map((a) => a.name).join(' & ');
    const feat = (song.featured || []).map((a) => a.name).join(' & ');
    return feat ? `${main} feat. ${feat}` : main;
  }

  // ---------- elevator & building ----------
  function onFloorPass(floor, target) {
    $('floorNum').textContent = floorLabel(floor);
    Sfx.blip(floor, { target });
    followRide();
    const tier = tierForFloor(floor);
    if (tier > state.tier) {
      state.tier = tier;
      applyTier(tier);
      showBanner(`Now entering: ${TIERS[tier].name}`);
      Sfx.sting(tier, { quick: elevator.climbingFast() });   // a second of the new zone's lobby surprise (quicker on the fast replay)
    }
  }

  // The car coming down to the ground floor at the start of a ride (see callDown in elevator.js)
  function onFloorPassDown(floor) {
    $('floorNum').textContent = floorLabel(floor);
    Sfx.blip(floor);
  }

  function onFloorArrive(floor) {
    $('floorNum').textContent = floorLabel(floor);
    $('indicator').setAttribute('aria-label', `Floor ${floorLabel(floor)}`);
    $('indicator').classList.remove('moving', 'down');
    Sfx.ding(state.tier);
  }

  function applyTier(tier) {
    document.body.dataset.tier = String(tier);
    $('tierName').textContent = TIERS[tier].name;
  }

  function showBanner(message) {
    const banner = el('div', 'banner', message);
    $('sceneFx').appendChild(banner);
    setTimeout(() => banner.remove(), 2800);
  }

  // ---------- a right answer is an event ----------
  // Each right answer (with floors) chimes, sends its "+N" out of the car to the floor display,
  // flashes the car's ceiling light with a puff of notes, and a big one kicks
  // the camera. If the beat is a quarter of a second away or less, all of it
  // lands on that beat; otherwise right away. Misses and repeats stay quiet.
  let answerStep = 0;       // the song's answers so far: each chime starts a step higher
  let pendingAnswers = [];  // visuals waiting for their beat: { timer, run, due (performance.now() time) }
  const answerSize = (a) => (a.big ? 'big' : a.floors >= 5 ? 'medium' : 'small');

  function celebrate(answers) {
    if (!answers.length) return;
    const toBeat = Beat.secondsToNextBeat();
    const wait = toBeat !== null && toBeat <= 0.25 ? toBeat : 0;
    // the visuals land when the beat is heard (the sound already does)
    const heard = Math.min(Beat.state.latency || 0, 0.5);
    answers.forEach((a, i) => {
      const stagger = i * 0.12;   // two facts from one guess: one after the other
      Sfx.chime(answerSize(a), answerStep++, state.tier, wait + stagger);
      const item = { timer: 0, run: () => answerVisuals(a), due: performance.now() + (wait + heard + stagger) * 1000 };
      item.timer = setTimeout(() => {
        pendingAnswers = pendingAnswers.filter((x) => x !== item);
        item.run();
      }, (wait + heard + stagger) * 1000);
      pendingAnswers.push(item);
    });
  }
  // Show any that are still waiting now (the song is ending), or drop them (a new song).
  function settleAnswers(show) {
    for (const item of pendingAnswers) { clearTimeout(item.timer); if (show) item.run(); }
    pendingAnswers = [];
  }

  function answerVisuals(a) {
    const color = THEME_COLOURS[a.theme] || '#ffffff';
    flyPoints(a, color);
    elevator.cheer(color, { small: 2, medium: 3, big: 5 }[answerSize(a)]);
    elevator.react(a.floors >= 8 ? 'hop' : 'pump');   // with the chime (on the beat, if it waited for one)
    if (a.floors >= 8) elevator.kick(a.floors >= 12 ? 2 : 1);
  }

  // "+N" pops out of the car and flies to the floor display in the header (or,
  // when that's out of sight, the banked counter), which bumps when it lands.
  // Quick answers each get their own lane, so they don't run together: while
  // one hangs at the car, the next pops out a lane lower, below it. Everything
  // flies up, so the higher one leaves first and nothing crosses a "+N" still
  // waiting to go. Reduced motion: it fades in and out where it is, at the car.
  const LANE_GAP = 36;                    // px between lanes (a big "+N" is about 30 px tall)
  const laneLeaves = [0, 0, 0, 0];        // when each lane's "+N" sets off from the car (performance.now())
  function pickLane() {
    const now = performance.now();
    let lowest = -1;   // the lowest lane with a "+N" still at the car
    laneLeaves.forEach((t, i) => { if (t > now) lowest = i; });
    const lane = Math.min(lowest + 1, laneLeaves.length - 1);
    laneLeaves[lane] = now + 470;   // it pops and hangs for the first 40% of its flight
    return lane;
  }
  const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function flyPoints(a, color) {
    const pop = el('div', `fly-pts size-${answerSize(a)}`, `+${a.floors}`);
    pop.style.color = state.tier === 6 ? spiritAccent(color) : color;   // up there: gold, rose or lilac on the pale sky
    const from = carOnPage() || centreOf($('banked'));
    if (!from) return;
    const lane = pickLane();
    const x = Math.round(from.x);
    const y = Math.round(from.y - 6 + lane * LANE_GAP);
    pop.style.left = `${x}px`;
    pop.style.top = `${y}px`;
    $('flyLayer').appendChild(pop);
    const done = () => pop.remove();
    const centred = 'translate(-50%, -50%)';
    if (!pop.animate) { setTimeout(done, 1000); return; }
    if (reduceMotion) {
      pop.animate([{ opacity: 0, transform: centred }, { opacity: 1, transform: centred, offset: 0.15 },
        { opacity: 1, transform: centred, offset: 0.7 }, { opacity: 0, transform: centred }], { duration: 1100 }).onfinish = done;
      return;
    }
    const target = flyTarget();
    const dx = target ? Math.round(target.x - x) : 0;
    const dy = target ? Math.round(target.y - y) : -60;
    pop.animate([
      { opacity: 0, transform: `${centred} scale(0.4)` },
      { opacity: 1, transform: `${centred} translateY(-10px) scale(1.2)`, offset: 0.14, easing: 'steps(3)' },
      { opacity: 1, transform: `${centred} translateY(-12px) scale(1)`, offset: 0.4, easing: 'ease-in' },
      { opacity: 1, transform: `${centred} translate(${dx}px, ${dy}px) scale(0.6)`, offset: 0.9 },
      { opacity: 0, transform: `${centred} translate(${dx}px, ${dy}px) scale(0.5)` },
    ], { duration: 1150 }).onfinish = () => {
      done();
      if (target) bump(target.el);
    };
  }
  function centreOf(node) {
    const r = node && node.getBoundingClientRect();
    if (!r || !r.width || !r.height) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, el: node, r };
  }
  function onScreen(c) {
    return c && c.r.bottom > 0 && c.r.top < window.innerHeight && c.r.right > 0 && c.r.left < window.innerWidth;
  }
  // The top of the car on the page (null when the building isn't showing)
  function carOnPage() {
    const scene = $('scene');
    const r = scene.getBoundingClientRect();
    if (!r.width || !r.height || !scene.width) return null;
    const p = elevator.carOnCanvas('top');   // (above the car's roof, following the close-up: the rider stays in view)
    const at = { x: r.left + p.x * r.width, y: r.top + p.y * r.height };
    const box = $('sceneBox').getBoundingClientRect();   // (the phone strip shows only part of the canvas)
    if (at.y < box.top || at.y > box.bottom) return null;
    return at;
  }
  function flyTarget() {
    const indicator = centreOf($('indicator'));
    if (onScreen(indicator)) return indicator;
    const banked = centreOf($('banked'));
    return onScreen(banked) ? banked : null;
  }
  function bump(node) {
    node.classList.remove('bump');
    void node.offsetWidth;   // (so it can bump again)
    node.classList.add('bump');
  }

  // Right answers are banked during the song; the elevator only rides up
  // when the song ends (see rideUp), carrying everything you earned.
  function award(floors) {
    if (floors <= 0) return;
    state.floor += floors; // (round.floors is kept by scoreGuess in match.js)
    showBanked();
  }

  function showBanked() {
    const banked = $('banked');
    banked.textContent = `+${state.round.floors}F`;
    banked.classList.toggle('some', state.round.floors > 0);
    banked.classList.remove('bump');
    void banked.offsetWidth; // restart the bump animation
    if (state.round.floors > 0) banked.classList.add('bump');
  }

  // The doors are shut at the end of a song: with floors banked, the car rides
  // up to the new floor, dings and opens, then `done` runs; with nothing banked
  // it stays put with the doors shut, and `done` runs after a short pause.
  function rideUp(done) {
    const climbing = state.round.floors > 0 || elevator.isMoving();
    // The music outside fades with the climb, gone as the car arrives (at least
    // a second on a short one); with nothing banked, over a second.
    endSongMusic(climbing ? Math.max(elevator.rideTime(state.floor), MIX.rideMinFade) : MIX.emptyFade, climbing ? state.floor : null);
    if (climbing) {
      $('indicator').classList.add('moving');
      const fromTier = state.tier;
      elevator.goTo(state.floor);
      // doors stay shut for the ride, then open on arrival; in a new zone, the rider looks around, impressed
      elevator.openDoors(() => { if (state.tier > fromTier) elevator.react('impressed'); done(); });
    } else {
      setTimeout(done, CONFIG.shutPause);
    }
  }

  // ---------- music ----------
  /*
   * The music plays through the game's one mix (js/mixer.js): Phones (iPhone
   * Safari above all) ignore an audio element's own volume, so the music goes
   * through Web Audio and the slider sets a gain there. Apple's preview server
   * allows this (it sends Access-Control-Allow-Origin: *), which is why the
   * element asks for the preview with crossOrigin = 'anonymous'. Without Web
   * Audio, the mixer falls back to the element's own volume.
   */
  // Called from a tap (browsers only start audio then).
  function routeMusic() {
    Mixer.unlock();
    Mixer.attachMusic(music);
  }

  // Does the game want the preview playing right now? Some browsers (seen in
  // WebKit, Safari's engine) can start a paused <audio> again on their own a
  // moment after pause(); when the game doesn't want music, it pauses it again.
  let musicWanted = false;
  function startMusic() { musicWanted = true; return music.play(); }
  function stopMusic() { musicWanted = false; music.pause(); }

  function unlockAudio() {
    routeMusic();
    music.src = SILENT_WAV;
    const attempt = startMusic();
    if (attempt) attempt.then(() => { if (music.src === SILENT_WAV) stopMusic(); }).catch(() => {});
  }

  function playMusic() {
    music.loop = true;
    routeMusic(); // the volume carries from song to song
    const attempt = startMusic();
    if (!attempt) { Mixer.startSong(); Beat.songStarted(); beginTimer(); return; }
    attempt.then(() => {
      $('tapToPlay').hidden = true;
      Mixer.startSong();   // fades in from silence and evens out its loudness; the timer starts as before
      Beat.songStarted();  // the building starts listening for its beat
      beginTimer();
    }).catch((err) => {
      if (err && err.name === 'NotAllowedError') {
        // The browser wants a fresh tap before it will play sound.
        $('tapToPlay').hidden = false;
        setFeedback('Tap “Play music” to start the song.', 'info');
      } else {
        onAudioError();
      }
    });
  }

  function onAudioError() {
    if (state.playing || $('screen-round').hidden || state.round.audioFailed) return;
    state.round.audioFailed = true; // the error can arrive twice; only react once
    if (state.spares.length) {
      setFeedback('That preview wouldn’t load. Swapping in another song…', 'info');
      const old = state.rounds[state.index];
      const spare = state.spares.shift();
      // (in a challenge ride the spare stands in for the link's song, and the recap says so)
      state.rounds[state.index] = !state.challenge ? spare
        : { ...spare, standIn: old.standIn || { slot: state.index, title: old.song.title, artist: artistLine(old.song), reason: 'preview' } };
      startRound(state.index);
    } else {
      setFeedback('Couldn’t load the music. Guess blind!', 'bad');
      beginTimer();
    }
  }

  /*
   * The end of a song, heard from inside the elevator. The music keeps playing
   * through the read pause; as the doors close it's muffled (muffleMusic: a
   * lowpass down to 600 Hz and 6 dB quieter, as if outside the shut doors);
   * then it fades over the climb (endSongMusic) and stops as the car arrives.
   * MIX.rideEndLevel is where it fades to: above 0, it would keep playing
   * quietly under the recap. Without Web Audio: the plain fade-out, at once.
   */
  const muffledEnding = () => Mixer.musicRouted();
  function muffleMusic() {
    if (!muffledEnding() || !musicWanted) return;
    Mixer.muffle(1, 0.45);           // as the doors slide shut (they take 0.45 s)
    Sfx.padMuffle(0.45);             // the Spirit Realm's ringing chord dips with it
    elevator.setMuffled(true);       // the lights react at a little over half strength
  }
  let rideFade = null;   // the fade over the end-of-song climb: { round, target, endsAt }
  function endSongMusic(seconds, target = null) {
    Sfx.padFade(seconds);            // the Spirit Realm's ringing chord fades away with the music
    if (!muffledEnding() || !musicWanted) return;
    Beat.songEnding(seconds);        // the building settles as the music fades
    elevator.setMusic(false);
    rideFade = { round: state.round, target, endsAt: 0 };
    fadeRide(seconds);
  }
  function fadeRide(seconds) {
    const { round } = rideFade;
    rideFade.endsAt = performance.now() + seconds * 1000;
    Mixer.fadeTo(MIX.rideEndLevel, seconds, () => {
      // (not if the next song has started meanwhile)
      if (state.round === round && !state.playing && MIX.rideEndLevel <= 0) stopMusic();
    });
  }
  // On the climb: the fade follows the car. A slow device can fall behind
  // the planned climb; then the fade is stretched so it still ends as the car arrives.
  function followRide() {
    if (!rideFade || rideFade.target === null || rideFade.round !== state.round || state.playing) return;
    const left = elevator.rideTime(rideFade.target);
    const planned = (rideFade.endsAt - performance.now()) / 1000;
    if (left - planned > 0.1) fadeRide(left);
  }

  // A smooth fade, then pause. If the next song starts first, it isn't paused.
  function fadeOutMusic() {
    musicWanted = false;   // it's ending: don't let it restart while it fades
    Sfx.padFade(MIX.fadeOut);
    Beat.songEnding(MIX.fadeOut);   // the building settles down as it fades
    Mixer.fadeOutSong(() => stopMusic());
  }

  // ---------- starting a ride ----------
  // Daily ride: one try per day. If today's is already done, show its result.
  function startDaily() {
    const key = Daily.dateKey();
    const saved = store.get(`daily.${key}`, null);
    if (saved) showDailyResult(key, saved);
    else startGame('daily');
  }

  async function startGame(mode, challenge = null) {
    holdKeyboard(); // (during the tap, before the songs load)
    Sfx.init();
    unlockAudio();
    setStartButtonsDisabled(true);
    resetRide();
    state.inRide = true;
    const rideId = ++state.rideId;
    state.mode = mode;
    state.challenge = mode === 'unlimited' && challenge ? challenge : null;
    updateSwapButton();   // (no Swap pass in a challenge ride)
    state.dayKey = Daily.dateKey();
    state.dayNumber = Daily.dayNumber(state.dayKey);
    state.homeTier = homeLobbyTier();   // (before this ride counts: does it upgrade your lobby?)
    showScreen('loading');
    callElevator();   // the car comes down to the ground floor while the songs load
    try {
      // Only songs worth the full 55 base floors go in rides (daily.js keeps the list fixed).
      const pool = Daily.ridePool(SONGS);
      const dailyOrder = Daily.songOrder(state.dayKey, pool, CONFIG.rounds);
      let candidates;
      if (mode === 'daily') {
        candidates = dailyOrder; // everyone gets the same songs, in the same order
      } else {
        // Keep today's daily songs out of unlimited rides, so they stay a surprise.
        const todays = new Set(dailyOrder.slice(0, CONFIG.rounds).map((s) => s.id));
        candidates = shuffle(pool.filter((s) => !todays.has(s.id)));
      }
      const count = state.challenge ? state.challenge.songs.length : CONFIG.rounds;
      const picked = state.challenge
        ? await pickChallengeSongs(state.challenge, pool, dailyOrder)
        : await pickSongs(candidates, CONFIG.rounds + 1); // +1 spare
      if (rideId !== state.rideId) return; // they went back to the lobby while we were loading
      if (!picked.length) throw new Error('No previews found');
      state.rounds = picked.slice(0, count);
      state.spares = picked.slice(count);
      state.pool = pool;
      state.rideSongs = new Set(picked.map((p) => p.song.id));
      // Unlimited swaps draw an unused song (never one of today's daily songs either).
      const todays = new Set(dailyOrder.slice(0, CONFIG.rounds).map((s) => s.id));
      state.swapPool = mode === 'daily' ? [] : shuffle(pool.filter((s) => !todays.has(s.id) && !state.rideSongs.has(s.id)));
      if (!state.challenge) prefetchSwaps();   // (a challenge ride has no swaps)
      // Save the daily ride as soon as it starts: leaving halfway still counts as your try.
      if (mode === 'daily') saveDaily('playing');
      elevator.callReady();   // on down to the ground floor: a ding, and the doors open
      startRound(0);
    } catch (err) {
      state.inRide = false;
      elevator.reset();
      groundIndicator();
      showScreen('title');
      $('titleError').textContent = 'Couldn’t reach the song service. Check your internet connection and try again.';
    } finally {
      setStartButtonsDisabled(false);
    }
  }

  // The start of a ride: the car comes down the shaft, its floor counting down,
  // while the songs load (never longer: see callDown/callReady in elevator.js).
  function callElevator() {
    elevator.callDown();
    const from = elevator.descending().floor;
    $('floorNum').textContent = floorLabel(Math.round(from));
    if (from > 0) $('indicator').classList.add('moving', 'down');
  }
  // The header's floor display back on G, still (the car is back on the ground floor)
  function groundIndicator() {
    $('floorNum').textContent = floorLabel(0);
    $('indicator').setAttribute('aria-label', 'Floor G');
    $('indicator').classList.remove('moving', 'down');
  }

  function setStartButtonsDisabled(disabled) {
    for (const id of ['dailyBtn', 'unlimitedBtn', 'againBtn', 'challengeBtn']) $(id).disabled = disabled;
  }

  function resetRide() {
    state.swapUsed = false;
    state.swapping = false;
    state.floor = 0;
    state.tier = 0;
    state.log = [];
    state.index = 0;
    elevator.reset();
    applyTier(0);
    $('floorNum').textContent = floorLabel(0);
    $('indicator').setAttribute('aria-label', 'Floor G');
  }

  // Find previews for the first `count` candidates, moving down the list if some are missing.
  async function pickSongs(candidates, count) {
    const pool = candidates.slice();
    const picked = [];
    // One request to Apple for this ride's songs (plus a few backups).
    try { await ITunes.prefetch(pool.slice(0, count + 4)); } catch (e) { /* findPreview retries below */ }
    while (picked.length < count && pool.length) {
      const batch = pool.splice(0, count - picked.length);
      const found = await Promise.all(batch.map((song) =>
        ITunes.findPreview(song).then((preview) => (preview ? { song, preview } : null)).catch(() => null)));
      found.forEach((item) => { if (item) picked.push(item); });
      $('loadingDetail').textContent = `Found ${picked.length} of ${count} songs`;
    }
    return picked;
  }

  // A challenge ride: the link's songs, in its order, plus a spare. A song
  // with no preview here is replaced by a stand-in from the pool, and so is one
  // of today's Daily songs if you haven't ridden today's Daily yet (it stays a
  // surprise); the recap says so. Stand-ins and the spare are never today's
  // Daily songs or the link's own. Nothing at all to play: [] (the usual error).
  async function pickChallengeSongs(challenge, pool, dailyOrder) {
    const todays = new Set(dailyOrder.slice(0, CONFIG.rounds).map((s) => s.id));
    const dailyDone = Boolean(store.get(`daily.${Daily.dateKey()}`, null));
    const keep = new Set(challenge.songs.map((s) => s.id));
    const backups = shuffle(pool.filter((s) => !todays.has(s.id) && !keep.has(s.id)));
    const total = challenge.songs.length + 1;
    try { await ITunes.prefetch([...challenge.songs, ...backups.slice(0, 4)]); } catch (e) { /* findPreview retries below */ }
    const spoiler = (song) => !dailyDone && todays.has(song.id);
    const found = await Promise.all(challenge.songs.map((song) => (spoiler(song)
      ? null
      : ITunes.findPreview(song).then((preview) => (preview ? { song, preview } : null)).catch(() => null))));
    let next = 0;
    async function backup() {
      while (next < backups.length) {
        const song = backups[next++];
        const preview = await ITunes.findPreview(song).catch(() => null);
        if (preview) return { song, preview };
      }
      return null;
    }
    const picked = [];
    for (let i = 0; i < challenge.songs.length; i++) {
      const song = challenge.songs[i];
      if (found[i]) { picked.push(found[i]); continue; }
      const stand = await backup();
      if (!stand) return [];
      picked.push({ ...stand, standIn: { slot: i, title: song.title, artist: artistLine(song), reason: spoiler(song) ? 'daily' : 'preview' } });
      $('loadingDetail').textContent = `Found ${picked.length} of ${total} songs`;
    }
    const spare = await backup();
    if (spare) picked.push(spare);
    $('loadingDetail').textContent = `Found ${picked.length} of ${total} songs`;
    return picked;
  }

  // ---------- a round ----------
  function startRound(index) {
    state.index = index;
    stopAscension();
    Sfx.padStop();   // each song's ringing chord starts from nothing
    const { song, preview, swapped, standIn } = state.rounds[index];
    state.round = {
      ...startScoring(song), // the facts to find and what's been found (match.js)
      preview,
      swapped: Boolean(swapped), // brought in with the Swap song pass
      standIn: standIn || null,  // a challenge ride: standing in for the link's song (see pickChallengeSongs)
      fresh: new Set(),      // just-found slots, for the flip animation
      hint: 0,               // which idea "Need an idea?" offers next
    };
    const prefix = state.mode === 'daily' ? `Daily #${state.dayNumber} · ` : '';
    $('roundLabel').textContent = `${prefix}Song ${index + 1}/${state.rounds.length}`;
    showBanked();
    $('foundList').textContent = '';
    settleAnswers(false);
    elevator.setMuffled(false);
    answerStep = 0;   // each song's chimes climb from the bottom of the scale
    renderYearStatus();
    setTimer(CONFIG.roundSeconds);
    $('timer').classList.remove('low');
    elevator.setHurry(false);
    $('guessInput').value = '';
    $('guessInput').disabled = true;
    $('tapToPlay').hidden = true;
    setFeedback('Listen…', 'info');
    updateSwapButton();
    $('closeDoorsBtn').disabled = false;
    showScreen('round');
    coverFor(preview);   // (for the recap)
    music.src = preview.previewUrl;
    playMusic();
  }

  function beginTimer(seconds = CONFIG.roundSeconds) {
    if (state.playing) return;
    state.playing = true;
    state.timeLeft = seconds;
    state.lastTick = null;
    if (seconds === CONFIG.roundSeconds) state.hurried = false;   // (a fresh song: the wrist glance can come again)
    elevator.openDoors();   // the doors open (if the last song shut them) as the music starts
    elevator.setPhones(true);    // the rider puts their headphones on
    elevator.setCloseUp(true);   // and the view closes in on the car
    const input = $('guessInput');
    input.disabled = false;
    $('keyboardKeeper').value = ''; // anything typed before the music started doesn't count
    input.focus();                  // (on phones the keyboard is already up: it stays)
    if (state.round.swapped && seconds === CONFIG.roundSeconds) {
      setFeedback('Swapped! A fresh song and a fresh 30 seconds. Type one fact and press Enter.', 'info');
    } else if (!$('feedback').classList.contains('bad')) {
      setFeedback('Type one fact and press Enter. Misses cost nothing.', 'info');
    }

    let last = performance.now();
    state.lastInput = last;   // (the quiet spell for the hint nudge starts with the song)
    nudgeHint(false);
    state.timer = setInterval(() => {
      const now = performance.now();
      state.timeLeft -= (now - last) / 1000;
      last = now;
      const left = Math.max(0, state.timeLeft);
      setTimer(left);
      // quiet for HINT_NUDGE_AFTER seconds: the hint button pulses (not in the last 5, where the hurry is)
      nudgeHint(left > 5 && (now - state.lastInput) / 1000 >= HINT_NUDGE_AFTER);
      if (left <= 5) {
        $('timer').classList.add('low');
        if (!state.hurried) { state.hurried = true; elevator.react('watch'); }   // a glance at the wrist
        elevator.setHurry(true);   // the building's lights turn red-amber and pulse on each beat
        const second = Math.ceil(left);
        if (second > 0 && second !== state.lastTick) {
          state.lastTick = second;
          Sfx.tick();
        }
      }
      if (left <= 0) endRound('time');
    }, 100);
  }

  // The "Need an idea?" button pulses gently (in the zone's colour) after this many
  // quiet seconds in a song; typing or pressing it stops it, and it can come back.
  const HINT_NUDGE_AFTER = 8;
  function nudgeHint(on) {
    const btn = $('hintBtn');
    if (btn.classList.contains('nudge') !== on) btn.classList.toggle('nudge', on);
  }
  function typed() { state.lastInput = performance.now(); nudgeHint(false); }

  function setTimer(secondsLeft) {
    $('timerFill').style.width = `${(secondsLeft / CONFIG.roundSeconds) * 100}%`;
    $('timerText').textContent = String(Math.ceil(secondsLeft));
  }

  function onGuess(event) {
    event.preventDefault();
    if (!state.playing) return;
    const input = $('guessInput');
    const guess = input.value.trim();
    input.value = '';
    input.focus(); // keep typing: one fact per Enter
    if (!guess) return;

    const round = state.round;
    const result = scoreGuess(guess, round);
    const facts = [];

    for (const { slot, floors, shown } of result.found) {
      const { name, what } = foundAs(slot, shown);
      addDiscovery(name, what, floors, floors ? '' : 'close', themeOf(slot));
      let note = '';
      if (!floors && slot.cat === 'link') note = ' (your two connections are already paid)';
      if (!floors && slot.cat === 'track') note = ' (you already have an album track worth as much)';
      if (floors && slot.cat === 'track' && floors < slot.floors) note = ` (a lesser-known album track: ${floors} more)`;
      facts.push(`${name}: ${what}${note}`);
    }

    let yearNote = '';
    let missed = false;   // a guess that matched nothing (a wrong year counts)
    if (result.year) {
      const { guess: y, floors: worth, added } = result.year;
      if (worth === FLOORS.yearExact) {
        addDiscovery('Year', String(y), added, '', ANSWER_THEME.yearExact);
        facts.push(`Year: ${y}`);
      } else if (worth > 0) {
        addDiscovery('Year', `${y} · correct decade`, added, 'close', ANSWER_THEME.yearClose);
        yearNote = `Year guess used: ${y} isn’t exact, but it’s the right decade (+${added}F).`;
      } else {
        yearNote = `Year guess used: it isn’t ${y}.`; // a missed year stays secret until the recap
        missed = true;
      }
    }

    if (result.found.length || (result.year && result.year.floors > 0)) buzz(); // a right answer (never a miss)
    // The answers that earned floors, each with the floor it takes you to
    const answers = [];
    let reach = state.floor;
    for (const { slot, floors } of result.found) {
      if (floors <= 0) continue;
      reach += floors;
      answers.push({ floors, floor: reach, theme: themeOf(slot), big: slot.cat === 'link' });
    }
    if (result.year && result.year.added > 0) {
      reach += result.year.added;
      const exact = result.year.floors === FLOORS.yearExact;
      answers.push({ floors: result.year.added, floor: reach, theme: exact ? ANSWER_THEME.yearExact : ANSWER_THEME.yearClose, big: exact });
    }
    award(result.gained);
    celebrate(answers);
    renderYearStatus();
    updateSwapButton(); // the pass is gone once this song has earned floors

    // Tell the player what happened
    if (result.gained > 0 || facts.length) {
      const parts = [facts.join(' + '), yearNote.replace(/\.$/, '')].filter(Boolean);
      setFeedback(`${result.gained > 0 ? 'DING! ' : ''}${parts.join(' · ')}. +${result.gained}F banked`, result.gained > 0 ? 'good' : 'info');
    } else if (yearNote) {
      setFeedback(`${yearNote} Keep guessing other facts.`, 'info');
    } else if (result.futureYear) {
      setFeedback(`${result.futureYear}${result.futureYear % 10 === 0 && !/^\d{4}$/.test(guess.trim()) ? 's' : ''} hasn’t happened yet. Try again: that didn’t use your guess.`, 'info');
      missed = true;
    } else if (result.yearAlreadyUsed) {
      setFeedback('Year guess used. Keep guessing other facts.', 'info');
    } else if (result.decadeTyped) {
      setFeedback(round.yearUsed
        ? 'Year guess used. Keep guessing other facts.'
        : `Guess one specific year, like 1994: the exact year earns ${FLOORS.yearExact}F, a year in the right decade ${FLOORS.decade}F. That didn’t use your guess.`, 'info');
    } else if (result.already) {
      const again = round.slots.find((s) => result.alreadySlots.includes(s.id));
      const sample = again && again.cat === 'link' && again.kinds.includes('sample');
      setFeedback(sample ? `That’s the same sample: ${again.display}. Already found. +0F` : 'Already found that one. +0F', 'info');
    } else {
      setFeedback('No match yet.', 'quiet');
      missed = true;
    }
    if (missed && !result.gained) {
      shakeInput();
      // a friendly shrug, at most every 1.5 s (spamming guesses doesn't turn into constant shrugging)
      if (performance.now() - lastShrug >= 1500) { lastShrug = performance.now(); elevator.react('shrug'); }
    }
    else if (result.found.some(({ slot }) => ANSWER_THEME[slot.cat] === 'orbital')) shakeInput();   // a connection: shake plus sparkle

    if (roundComplete(round)) endRound(round.floors >= maxFloors(round.song) ? 'perfect' : 'cleared');
  }

  let lastShrug = -Infinity;

  // A light shake of the answer box: that guess matched nothing.
  function shakeInput() {
    const input = $('guessInput');
    input.classList.remove('shake');
    void input.offsetWidth;   // so it can shake again straight away
    input.classList.add('shake');
  }

  // A found fact appears at the top of the list, with the floors it banked.
  function addDiscovery(category, answer, floors, tone, theme) {
    const item = el('li', `pop${tone ? ` ${tone}` : ''}${theme ? ` th-${theme}` : ''}`);
    const what = el('span');
    what.append(el('span', 'cat', category), document.createTextNode(answer));
    item.append(what, el('span', 'pts', `+${floors}F`));
    $('foundList').prepend(item);
    $('foundList').scrollTop = 0; // (on a phone with the keyboard up, the list scrolls: show the newest)
  }

  // One year guess per song.
  function renderYearStatus() {
    const { yearUsed } = state.round;
    $('yearStatus').textContent = yearUsed ? 'Year guess used' : 'Year: 1 try';
    $('yearStatus').classList.toggle('used', yearUsed);
  }

  // "Need an idea?": point at a kind of fact still out there (it never gives the answer).
  const IDEAS = {
    artist: () => 'Who’s performing it? Name the artist.',
    title: () => 'What’s the song called?',
    album: (n, f, slot) => (slot && slot.isLabel ? 'Which record label put it out?'
      : slot && slot.labels && slot.labels.length ? 'Which album is it from, or which record label put it out? Either one counts.' : 'Which album is it from?'),
    genre: () => 'What genre is it? A word from its genre counts: “pop” for dance-pop.',
    country: () => 'Which country is the artist from?',
    link: (n, f, slot, open) => `Name a connection: ${linkIdea(open)}.`,
    track: (n, f, slot, open) => (open.some((s) => s.tier === 'deep')
      ? 'Name another song from the same album. A hit is worth 2F, a lesser-known album track 5F.'
      : 'Name another hit from the same album.'),
    year: () => `What year did it come out? You get one try: the exact year earns ${FLOORS.yearExact}F, a year in the right decade ${FLOORS.decade}F.`,
  };
  // The kinds of connection this song still has, in words: only ones it really has.
  function linkIdea(open) {
    const kinds = new Set(open.flatMap((s) => s.kinds));
    const parts = [];
    const people = ['writer', 'producer'].filter((k) => kinds.has(k));
    if (people.length) parts.push(`a ${people.join(' or ')}`);
    if (kinds.has('featured')) parts.push('a featured artist');
    if (kinds.has('member')) parts.push('a band member who played on it');
    if (kinds.has('sample')) parts.push('the song it samples (or that song’s artist)');
    const places = ['film', 'tv', 'game'].filter((k) => kinds.has(k)).map((k) => ({ film: 'film', tv: 'show', game: 'game' })[k]);
    if (places.length) parts.push(`a ${places.join(' or ')} it was in`);
    if (kinds.has('original')) parts.push('who sang it first');
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} or ${parts[parts.length - 1]}` : parts[0] || 'someone involved';
  }

  function onHint() {
    const round = state.round;
    if (!round || !state.playing) return;
    typed();
    const open = CATEGORY_ORDER.filter((cat) => {
      if (cat === 'year') return !round.yearUsed;
      if (cat === 'link' && round.linksPaid >= CONFIG.paidConnections) return false;
      if (cat === 'track') return round.slots.some((s) => s.cat === 'track' && !round.revealed.has(s.id) && s.floors > round.trackCredit);
      return round.slots.some((s) => s.cat === cat && !round.revealed.has(s.id));
    });
    if (!open.length) setFeedback('You’ve found everything!', 'info');
    else {
      const cat = open[round.hint++ % open.length];
      const ofCat = round.slots.filter((s) => s.cat === cat);
      const left = ofCat.filter((s) => !round.revealed.has(s.id));
      setFeedback(`Idea: ${IDEAS[cat](left.length, ofCat.length - left.length, ofCat[0], left)}`, 'info');
    }
    $('guessInput').focus();
  }

  // ---------- your rider ----------
  function setRider(kind) {
    currentRider = AVATAR_KINDS.includes(kind) ? kind : 'male';
    lobby.setRider(currentRider);
    arrival.setRider(currentRider);
    elevator.setRider(currentRider);
    $('riderName').textContent = currentRider.charAt(0).toUpperCase() + currentRider.slice(1);
  }

  // The Change rider button in Settings: the next look in the list.
  function onChangeRider() {
    const next = AVATAR_KINDS[(AVATAR_KINDS.indexOf(currentRider) + 1) % AVATAR_KINDS.length];
    store.set('rider', next);
    setRider(next);
    $('riderNow').textContent = `Your rider is now ${next}.`;
  }

  // ---------- the Swap song pass ----------
  // One per ride, while the current song hasn't earned a floor. The new song
  // takes the same slot with a fresh 30 seconds and a fresh year attempt.
  function canSwap() {
    const round = state.round;
    return Boolean(state.inRide && !state.challenge && round && !round.over && round.floors === 0 && !state.swapUsed && !state.swapping);
  }

  function updateSwapButton() {
    const button = $('swapBtn');
    button.hidden = Boolean(state.challenge);   // a challenge ride: the same songs for both of you, no swaps
    button.disabled = !canSwap();
    button.textContent = state.swapUsed ? 'Swap used' : 'Swap song (1 pass)';
    button.title = state.swapUsed
      ? 'You’ve used this ride’s swap.'
      : 'Don’t know this one? Swap it for another song, once per ride, before it earns any floors.';
  }

  // Songs a swap could bring in for this slot, best first.
  function swapCandidates(slot) {
    const list = state.mode === 'daily'
      // Everyone who swaps this slot today gets the same song.
      ? Daily.swapOrder(state.dayKey, state.pool, slot, CONFIG.rounds)
      : state.swapPool.slice(0, 8);
    return list.filter((song) => !state.rideSongs.has(song.id));
  }

  // Look up the likely swaps ahead of time, so a swap starts straight away.
  function prefetchSwaps() {
    const songs = state.mode === 'daily'
      ? state.rounds.map((r, slot) => swapCandidates(slot)[0]).filter(Boolean)
      : swapCandidates(0).slice(0, 3);
    ITunes.prefetch(songs).catch(() => {});
  }

  async function findSwap(slot) {
    for (const song of swapCandidates(slot)) {
      const preview = await ITunes.findPreview(song).catch(() => null);
      if (preview) return { song, preview };
    }
    return null;
  }

  async function onSwap() {
    if (!canSwap()) return;
    holdKeyboard(); // the guess box is about to be disabled: keep the keyboard up meanwhile
    const round = state.round;
    const rideId = state.rideId;
    const wasPlaying = state.playing;
    const timeLeft = state.timeLeft;
    state.swapping = true;
    state.playing = false;
    clearInterval(state.timer);
    nudgeHint(false);
    stopMusic();
    Sfx.padStop();
    elevator.react('scratch');   // the rider scratches their head as the song changes
    $('guessInput').disabled = true;
    $('tapToPlay').hidden = true;
    updateSwapButton();
    setFeedback('Swapping in another song…', 'info');

    const alt = await findSwap(state.index);
    if (rideId !== state.rideId || state.round !== round) return; // they left the ride meanwhile
    state.swapping = false;
    if (!alt) {
      // Nothing to swap to: the pass isn't used, and this song carries on.
      setFeedback('Couldn’t load another song, so this one stays. Keep guessing!', 'bad');
      updateSwapButton();
      if (wasPlaying) {
        startMusic().catch(() => {});
        beginTimer(timeLeft);
      } else {
        playMusic();
      }
      return;
    }
    state.swapUsed = true;
    state.rideSongs.add(alt.song.id);
    state.rounds[state.index] = { ...alt, swapped: true };
    Sfx.ding(state.tier);
    startRound(state.index);
  }

  function endRound(reason) {
    if (!state.playing) return;
    state.playing = false;
    state.round.over = true;
    updateSwapButton();
    $('closeDoorsBtn').disabled = true;   // the song is over: no second press
    clearInterval(state.timer);
    nudgeHint(false);
    $('guessInput').disabled = true;
    $('tapToPlay').hidden = true;
    const round = state.round;
    const perfect = reason === 'perfect';
    if (!perfect) settleAnswers(true);   // an answer waiting for its beat lands now, before the ride
    // (a perfect song's last answer lands on its beat as usual: the Ascension follows it)

    if (perfect) {
      setFeedback(`PERFECT! All ${round.floors} floors found.`, 'good');
      Gold.add({ id: round.song.id, title: round.song.title, artist: artistLine(round.song), mode: state.mode });   // a gold record for the lobby wall
    } else if (reason === 'cleared') {
      setFeedback('Board cleared! Doors closing…', 'good');
    } else if (reason === 'time') {
      setFeedback('Time’s up! Doors closing…', 'info');
    } else {
      setFeedback('Doors closing…', 'info');
    }

    const { found: foundCount, total } = factCount(round);
    state.log.push({
      title: round.song.title, artist: artistLine(round.song),
      floors: round.floors, found: foundCount, total, swapped: Boolean(round.swapped),
      // Unlimited rides keep each song's id, for "Challenge a friend" (a Daily's saved record is unchanged)
      ...(state.mode === 'unlimited' ? { id: round.song.id } : {}),
      ...(round.standIn ? { standIn: true } : {}),
    });
    // The record crate: a song where you named the artist and the title (quietly: nothing shows during a ride)
    if (round.revealed.has('artist') && round.revealed.has('title')) Records.collect(round.song.id, Daily.dateKey());
    elevator.addCover(round.preview && round.preview.artwork);   // it floats in the Spirit Realm's sky from now on
    if (state.mode === 'daily') saveDaily('playing');
    if (!muffledEnding()) {          // without Web Audio: faded out now, as before
      fadeOutMusic();
      elevator.setMusic(false);
    }
    elevator.setHurry(false);
    // The doors close: straight away for Close Doors; otherwise after a moment
    // to read the message. Once they're shut, up we go with everything banked.
    const rideId = state.rideId;
    let ended = performance.now();
    const shut = () => {
      if (rideId !== state.rideId) return;
      if (perfect) ended = performance.now() - CONFIG.readPause;   // (the Ascension doesn't shorten what comes after)
      muffleMusic();                 // the music is outside now
      elevator.setPhones(false);     // the rider lowers their headphones
      elevator.setCloseUp(false);    // and the view steps back out for the climb
      elevator.closeDoors(() => {
        if (rideId !== state.rideId) return;
        rideUp(() => {
          if (rideId !== state.rideId) return;
          if (round.floors <= 0) { showSummary(); return; }
          const wait = Math.max(400, 1600 - (performance.now() - ended)); // at least as long as before
          setTimeout(() => { if (rideId === state.rideId) showSummary(); }, wait);
        });
      });
    };
    if (reason === 'skip') shut();
    else if (perfect) startAscension(shut);   // about three seconds, then the doors
    else setTimeout(shut, CONFIG.readPause);
  }

  // ---------- the Ascension: a perfect song ----------
  // Every fact found: a rare moment before the doors close. The last answer's
  // chime lands as usual, then: everything holds still for a split second; a
  // soft flash; for about three seconds a glimpse of the Spirit Realm (or, up
  // there already, the realm made brighter), the rider's halo and a little
  // dance, a beam of light up the shaft (elevator.ascend()); the music floats
  // up into a big echo (Mixer.echo), a harp and a soft choir play
  // (Sfx.ascension), and PERFECT drops in letter by letter, on the beat
  // (evenly spaced without one). Then the doors close as usual, the echo mixed
  // back out and its tail muffled with the music, and the climb sets off with a
  // light trail. A tap, click or key press skips straight to the doors (the
  // echo cut off). Reduced motion: no freeze, flash, wipe or beam; the realm's
  // colours fade in and out, the word appears all at once.
  const ASCENSION_WORD = 'PERFECT';
  let ascension = null;   // { timers, word, onInput, onResize, shut }

  // How many ms until the last answer still waiting for its beat shows
  function answersLandIn() {
    const now = performance.now();
    return pendingAnswers.reduce((most, item) => Math.max(most, item.due - now), 0);
  }
  // The letters' spacing: on the beat (halved until the word fits in about 2.2 s), or evenly
  function letterStep(period) {
    if (!period) return 0.28;
    let step = period;
    while (step * (ASCENSION_WORD.length - 1) > 2.2) step /= 2;
    return step;
  }

  function startAscension(shut) {
    stopAscension();
    const A = elevator.ASCEND;
    const freeze = reduceMotion ? 0 : A.freeze;
    const B = Beat.state;
    const period = B.locked && B.bpm ? 60 / B.bpm : null;
    const heard = Math.min(B.latency || 0, 0.5);
    // the flash: once the last answer has landed (and a moment to see it)…
    let flash = answersLandIn() / 1000 + 0.12 + freeze;
    // …on the next beat as it's heard, when the beat is locked (unless that's a long way off)
    const toBeat = period ? Beat.secondsToNextBeat() : null;
    if (toBeat !== null) {
      let at = toBeat + heard;
      while (at < flash) at += period;
      if (at - flash <= Math.min(0.6, period)) flash = at;
    }
    const start = flash - freeze;
    const step = letterStep(period);
    const timers = [];
    const after = (seconds, fn) => timers.push(setTimeout(fn, Math.max(0, seconds * 1000)));
    const word = el('div', 'perfect-word');
    word.setAttribute('aria-hidden', 'true');
    const letters = [...ASCENSION_WORD].map((ch) => word.appendChild(el('span', 'perfect-letter', ch)));
    const onInput = (e) => {
      if (e.type === 'keydown' && (e.repeat || ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key))) return;
      finishAscension(true);
    };
    const onResize = () => { if (word.isConnected) placeWord(word); };   // (the phone's keyboard going away moves the scene)
    ascension = { timers, word, onInput, onResize, shut };
    window.addEventListener('resize', onResize);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);
    // (listening from after this event: the key that found the last fact isn't a skip)
    after(0, () => {
      document.addEventListener('pointerdown', onInput, true);
      document.addEventListener('keydown', onInput, true);
    });
    after(start, () => {
      Sfx.ascension({ at: Math.max(0, freeze - heard) });   // (heard with the flash)
      elevator.ascend();
      document.body.classList.add('ascending');
      freezePage(freeze);
    });
    after(flash - heard, () => Mixer.echo(true, { beat: period }));
    after(flash, () => {
      $('sceneFx').appendChild(word);
      placeWord(word);
      if (reduceMotion) letters.forEach((l) => l.classList.add('in'));
    });
    if (!reduceMotion) letters.forEach((l, i) => after(flash + i * step, () => l.classList.add('in')));
    after(start + A.length, () => finishAscension(false));
  }

  // Over: the doors close. skipped: cut short by a tap, click or key.
  function finishAscension(skipped) {
    const a = ascension;
    if (!a) return;
    stopAscension({ skipped, keepWord: true });
    if (skipped) {
      settleAnswers(true);         // (an answer still waiting for its beat lands now)
      Mixer.echo(false, { cut: true });
    } else {
      Mixer.echo(false);           // mixed back out: its tail rings on, muffled, as the doors close
    }
    hideWord(a.word, skipped ? 0.12 : 0.4);
    a.shut();
  }
  // Stop it where it is (also when a ride is left or the next song starts).
  function stopAscension({ skipped = true, keepWord = false } = {}) {
    const a = ascension;
    if (!a) return;
    ascension = null;
    a.timers.forEach(clearTimeout);
    document.removeEventListener('pointerdown', a.onInput, true);
    document.removeEventListener('keydown', a.onInput, true);
    window.removeEventListener('resize', a.onResize);
    if (window.visualViewport) window.visualViewport.removeEventListener('resize', a.onResize);
    document.body.classList.remove('ascending');
    if (skipped) {
      elevator.ascendSkip();
      Sfx.ascensionStop();
    }
    if (!keepWord) { a.word.remove(); Mixer.echo(false, { cut: true }); }
  }
  // "PERFECT", over the scene: above the car, in the part of the building that shows
  function placeWord(word) {
    const box = $('sceneBox').getBoundingClientRect();
    const canvas = $('scene').getBoundingClientRect();
    if (!canvas.width || !box.width) return;
    const p = elevator.carOnCanvas('top');
    const top = Math.max(box.top, canvas.top);
    const carTop = canvas.top + p.y * canvas.height;
    const size = Math.round(Math.min(34, Math.max(14, Math.min(canvas.width, box.width) / 11)));
    word.style.fontSize = `${size}px`;
    const y = Math.max(top + 6, top + (carTop - top) * 0.42 - size / 2);
    const half = (size * ASCENSION_WORD.length * 1.1) / 2;
    const x = Math.min(Math.max(canvas.left + p.x * canvas.width, box.left + half + 4), box.right - half - 4);
    word.style.top = `${Math.round(y - box.top)}px`;
    word.style.left = `${Math.round(x - box.left)}px`;
  }
  function hideWord(word, seconds) {
    if (!word.isConnected) return;
    word.style.transitionDuration = `${seconds}s`;
    word.classList.add('out');
    setTimeout(() => word.remove(), seconds * 1000 + 50);
  }
  // The freeze: the page's own animations (the "+N" on its way) hold still too
  function freezePage(seconds) {
    if (!seconds || !document.getAnimations) return;
    const held = document.getAnimations().filter((anim) => anim.playState === 'running');
    held.forEach((anim) => anim.pause());
    setTimeout(() => held.forEach((anim) => { if (anim.playState === 'paused') anim.play(); }), seconds * 1000);
  }

  // How many of the song's facts you found. Every accepted connection counts
  // as a fact (only two pay), and all the album tracks count as one.
  function factCount(round) {
    const hasTracks = round.slots.some((s) => s.cat === 'track');
    const total = round.slots.filter((s) => s.cat !== 'track').length + (hasTracks ? 1 : 0);
    const found = [...round.revealed].filter((id) => !/^track-/.test(id)).length
      + (round.yearCredit > 0 ? 1 : 0) + (round.trackCredit > 0 ? 1 : 0);
    return { found, total };
  }

  // ---------- the board of facts ----------
  function renderBoard(container, round, revealAll) {
    container.textContent = '';
    for (const cat of CATEGORY_ORDER) {
      const slots = round.slots.filter((s) => s.cat === cat);
      if (!slots.length) continue;
      const row = el('div', 'row');
      const tiles = el('div', 'tiles');
      if (cat === 'link') {
        // Connections: every accepted answer, as tiles like the other facts (found ones lit, the rest dimmed).
        const credited = Math.min(round.linksPaid, CONFIG.paidConnections);
        row.append(el('div', 'row-label', `Connections credited: ${credited}/${CONFIG.paidConnections}`), tiles);
        const shown = revealAll ? slots : slots.filter((s) => round.revealed.has(s.id));
        for (const slot of shown) tiles.appendChild(renderTile(slot, round, revealAll));
        container.appendChild(row);
        continue;
      }
      row.append(el('div', 'row-label', CATEGORY_NAMES[cat]), tiles);
      for (const slot of boardSlots(cat, slots, round, revealAll)) tiles.appendChild(renderTile(slot, round, revealAll));
      container.appendChild(row);
    }
  }

  // Album tracks can have many answers: the board shows the ones you found,
  // or (when it's all revealed) the best one you missed.
  function boardSlots(cat, slots, round, revealAll) {
    if (cat !== 'track') return slots;
    const found = slots.filter((s) => round.revealed.has(s.id));
    const best = Math.max(...slots.map((s) => s.floors));
    if (round.trackCredit >= best || !revealAll) return found.length ? found : [slots.find((s) => s.floors === best)];
    const example = slots.find((s) => s.floors === best && !round.revealed.has(s.id));
    return [...found, { ...example, display: `${example.display} (${example.tier === 'hit' ? 'a hit' : 'a lesser-known album track'})` }];
  }

  function renderTile(slot, round, revealAll) {
    const tile = el('div', 'tile');
    if (round.fresh.has(slot.id) && !revealAll) tile.classList.add('pop');

    if (slot.cat === 'year') {
      const credit = round.yearCredit;
      if (revealAll) {
        // The recap says what was guessed and why it earned what it did.
        const line = dateLine(round) || `No date guess · Released in ${round.song.year}`;
        tile.classList.add(credit === FLOORS.yearExact ? 'found' : credit > 0 ? 'close' : 'missed');
        if (credit) tile.classList.add(`th-${credit === FLOORS.yearExact ? ANSWER_THEME.yearExact : ANSWER_THEME.yearClose}`);
        tile.append(el('span', 'ans', line), el('span', 'pts', credit ? `+${credit}F` : `${FLOORS.yearExact}F`));
        return tile;
      }
      if (credit === FLOORS.yearExact) {
        tile.classList.add('found', `th-${ANSWER_THEME.yearExact}`);
        tile.append(el('span', 'ans', slot.display), el('span', 'pts', `+${credit}F`));
      } else if (credit > 0) {
        tile.classList.add('close', `th-${ANSWER_THEME.yearClose}`);
        tile.append(el('span', 'ans', revealAll ? slot.display : `${decadeLabel(round.song.year)}`), el('span', 'pts', `+${credit}F`));
      } else if (revealAll) {
        tile.classList.add('missed');
        tile.append(el('span', 'ans', slot.display), el('span', 'pts', `${FLOORS.yearExact}F`));
      } else {
        tile.append(el('span', 'q', '????'), el('span', 'pts', `${FLOORS.yearExact}F`));
      }
      return tile;
    }

    const found = round.revealed.has(slot.id);
    const roles = slot.roles ? ` (${slot.roles.join(', ')})` : '';
    if (found) {
      const paid = round.paid[slot.id] !== undefined ? round.paid[slot.id] : slot.floors;
      tile.classList.add('found');
      if (themeOf(slot)) tile.classList.add(`th-${themeOf(slot)}`);
      const as = foundAs(slot, round.shown && round.shown[slot.id]);
      const shown = slot.cat === 'album' ? `${as.what} (${as.name.toLowerCase()})` : as.what;
      const tier = slot.cat === 'track' ? ` (${slot.tier === 'hit' ? 'hit' : 'lesser-known album track'})` : '';
      tile.append(el('span', 'ans', shown + tier + (revealAll ? roles : '')), el('span', 'pts', `+${paid}F`));
    } else if (revealAll) {
      tile.classList.add('missed');
      const answer = slot.cat === 'album'
        ? [slot.album && `${slot.album} (album)`, ...(slot.labels || []).slice(0, 2).map((l) => `${l} (record label)`)].filter(Boolean).join(' or ')
        : slot.display + roles;
      tile.append(el('span', 'ans', answer), el('span', 'pts', `${slot.floors}F`));
    } else {
      tile.append(el('span', 'q', '???'), el('span', 'pts', `${slot.floors}F`));
    }
    return tile;
  }

  // ---------- between rounds ----------
  // One fact you didn't find, picked to be interesting: who wrote it beats
  // which album it's on, which beats the genre…
  function missedFact(round) {
    const missed = (cat) => round.slots.filter((s) => s.cat === cat && !round.revealed.has(s.id));
    const link = missed('link')[0];
    if (link) {
      const kinds = link.roles.join(' and ');
      return `You missed: ${link.display} (${kinds}).`;
    }
    const album = missed('album')[0];
    if (album) return album.isLabel ? `You missed: it came out on ${album.display.replace(' (record label)', '')}.` : `You missed: it’s from the album ${album.display}.`;
    const country = missed('country')[0];
    if (country) return `You missed: the artist is from ${country.display}.`;
    if (round.yearCredit < FLOORS.yearExact) return `You missed: it came out in ${round.song.year}.`;
    const genre = missed('genre')[0];
    if (genre) return `You missed: it’s ${genre.display.toLowerCase()}.`;
    const title = missed('title')[0];
    if (title) return `You missed: the song is “${title.display}”.`;
    const artist = missed('artist')[0];
    if (artist) return `You missed: it’s by ${artist.display}.`;
    return 'You found every fact. Nice!';
  }

  const decadeLabel = (year) => `${Math.floor(year / 10) * 10}s`;

  function showSummary() {
    const round = state.round;
    $('sumArt').alt = `${round.song.album || round.song.title} cover art`;
    $('sumTitle').textContent = round.song.title;
    $('sumArtist').textContent = artistLine(round.song);
    const facts = factCount(round);
    $('sumFloors').textContent = `+${round.floors} floors · you found ${facts.found} of its ${facts.total} facts · now on floor ${floorLabel(state.floor)}`;
    $('sumMissed').textContent = missedFact(round);
    $('sumStandIn').hidden = !round.standIn;
    $('sumStandIn').textContent = standInLine(round.standIn);
    renderBoard($('sumBoard'), round, true);
    $('sumAnswers').open = false;   // collapsed again for every song
    const link = $('sumLink');
    link.hidden = !round.preview.link;
    link.href = round.preview.link || '#';
    const last = state.index + 1 >= state.rounds.length;
    $('nextBtn').textContent = last ? 'See where you landed ▶' : 'Next song ▶';
    showScreen('summary');
    $('nextBtn').focus();
    revealCover(round);
    startRecapMusic();
  }

  // A challenge ride's stand-in, in the recap. A song from today's Daily isn't
  // named (it would give the Daily away).
  function standInLine(standIn) {
    if (!standIn) return '';
    const which = `the challenge’s song ${standIn.slot + 1}`;
    return standIn.reason === 'daily'
      ? `A stand-in: ${which} is in today’s Daily Ride, so this one took its place (no spoilers).`
      : `A stand-in: ${which}, “${standIn.title}” by ${standIn.artist}, wouldn’t play here, so this one took its place.`;
  }

  // Next song (or See where you landed): the recap's music fades out first.
  let leavingRecap = false;
  function onNext() {
    if (leavingRecap) return;
    const more = state.index + 1 < state.rounds.length;
    if (more) holdKeyboard();   // (during the tap: see holdKeyboard)
    const rideId = state.rideId;
    leavingRecap = true;
    endRecapMusic(() => {
      leavingRecap = false;
      if (rideId !== state.rideId || $('screen-summary').hidden) return;
      if (more) startRound(state.index + 1);
      else showFinal();
    });
  }

  // ---------- the recap: a reveal ----------
  // The cover (600×600 from Apple, or 300×300 if that won't load) slides in,
  // then its record slides halfway out from behind it and spins slowly: pixel
  // art, its label in the cover's main colour (cover.js). The panel's border
  // and accents take that colour too, kept readable. Reading the colour needs
  // the artwork loaded with crossOrigin = 'anonymous'; if Apple's server won't
  // allow that, the cover is loaded plainly and the panel keeps its colours.
  // Each cover starts loading when its song starts, so it's there for the recap.
  let coverCors = true;   // (until a cover loads only without it)
  let revealing = null;
  function loadImage(url, cors) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      if (cors) img.crossOrigin = 'anonymous';
      const timer = setTimeout(() => { img.onload = img.onerror = null; reject(new Error('slow')); }, 8000);
      img.onload = () => { clearTimeout(timer); resolve(img); };
      img.onerror = () => { clearTimeout(timer); reject(new Error('failed')); };
      img.src = url;
    });
  }
  // The cover for a preview, once: { url, cors, colour } (colour: [r, g, b] or null), or null.
  function coverFor(preview) {
    if (!preview || !preview.artwork) return Promise.resolve(null);
    if (!preview.coverLoad) {
      preview.coverLoad = (async () => {
        const urls = [...new Set([preview.artwork, preview.artworkSmall].filter(Boolean))];
        for (const cors of coverCors ? [true, false] : [false]) {
          for (const url of urls) {
            const img = await loadImage(url, cors).catch(() => null);
            if (!img) continue;
            if (!cors) coverCors = false;   // it only loads plainly: don't ask again this visit
            return { url, cors, colour: cors ? coverColour(img) : null };
          }
        }
        return null;
      })();
    }
    return preview.coverLoad;
  }
  function coverColour(img) {
    try {
      const c = document.createElement('canvas');
      c.width = 24;
      c.height = 24;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, 24, 24);
      return Cover.mainColour(g.getImageData(0, 0, 24, 24).data);   // (throws if the picture can't be read)
    } catch (e) {
      return null;
    }
  }
  function drawRecordIn(box, colour) {
    const size = Number(getComputedStyle(box).getPropertyValue('--disc-px')) || 40;
    const canvas = box.querySelector('canvas') || box.appendChild(el('canvas'));
    Cover.drawRecord(canvas, size, colour);
  }
  function revealCover(round) {
    const sleeve = $('sumSleeve');
    const art = $('sumArt');
    const mine = {};
    revealing = mine;
    sleeve.classList.remove('reveal', 'no-cover');
    art.hidden = true;
    untintPanel();
    drawRecordIn($('sumRecord'), getComputedStyle(document.body).getPropertyValue('--accent').trim());
    const show = (cover) => {
      if (revealing !== mine || $('screen-summary').hidden) return;
      if (cover) {
        art.crossOrigin = cover.cors ? 'anonymous' : null;
        art.src = cover.url;
        art.hidden = false;
        if (cover.colour) {
          tintPanel(cover.colour);
          drawRecordIn($('sumRecord'), Cover.hex(cover.colour));
        }
      } else {
        sleeve.classList.add('no-cover');   // no picture: the record on its own
      }
      void sleeve.offsetWidth;   // (so the slide starts over)
      sleeve.classList.add('reveal');
    };
    coverFor(round.preview).then(show, () => show(null));
  }
  function tintPanel(colour) {
    const panel = document.querySelector('.panel');
    const t = Cover.tint(colour, getComputedStyle(document.body).getPropertyValue('--panel'));
    panel.style.setProperty('--cover', t.cover);
    panel.style.setProperty('--accent', t.accent);
    panel.style.setProperty('--on-accent', t.onAccent);
    panel.style.setProperty('--accent-text', t.accentText);
    panel.classList.add('cover-tint');
  }
  function untintPanel() {
    const panel = document.querySelector('.panel');
    if (!panel.classList.contains('cover-tint')) return;
    panel.classList.remove('cover-tint');
    for (const name of ['--cover', '--accent', '--on-accent', '--accent-text']) panel.style.removeProperty(name);
  }

  // ---------- the recap's music ----------
  // Once the doors are open (or the shut doors have waited, with nothing
  // banked), the song comes back, unmuffled, softly (MIX.recapLevel of the
  // music volume), faded in over MIX.recapIn seconds; it plays under the recap
  // until Next, then fades out over MIX.recapOut.
  let recapMusic = null;   // { round } while it plays
  function startRecapMusic() {
    const round = state.round;
    if (round.audioFailed || !music.src || music.src === SILENT_WAV) return;
    recapMusic = { round };
    try {
      Mixer.muffle(0, MIX.recapIn);
      const attempt = startMusic();
      Mixer.fadeTo(MIX.recapLevel, MIX.recapIn);
      if (attempt) attempt.catch(() => { if (recapMusic && recapMusic.round === round) { recapMusic = null; musicWanted = false; } });
    } catch (e) {
      // (the music under the recap is a nicety: if it can't play, the recap goes on in silence)
      recapMusic = null;
      stopMusic();
    }
  }
  function endRecapMusic(then) {
    if (!recapMusic) { then(); return; }
    recapMusic = null;
    try { Mixer.fadeTo(0, MIX.recapOut); } catch (e) { /* stopped below */ }
    setTimeout(() => { if (!state.playing) stopMusic(); then(); }, MIX.recapOut * 1000 + 20);
  }

  // ---------- end of the ride ----------
  function showFinal() {
    state.inRide = false;
    const result = { mode: state.mode, day: state.dayNumber, floor: state.floor, rounds: state.log, fresh: true };
    if (state.mode === 'daily') {
      saveDaily('done');
      bumpStreak(state.dayKey);
      result.average = Daily.averageFloor(state.dayKey);
      showCompare(result); // daily rides compare you with everyone first
      return;
    }
    if (state.challenge) {
      // a challenge ride: the friend's elevator against yours first (the VS screen, FRIEND for AVG)
      result.friend = state.challenge.total;
      finishChallenge(state.challenge);
      showCompare(result);
      return;
    }
    renderFinal(result);
    Sfx.fanfare();
  }

  // ---------- you vs. today's average (daily rides) ----------
  function compareHeadline(result) {
    const diff = result.floor - result.average;
    const floors = (n) => `${n} floor${n === 1 ? '' : 's'}`;
    if (diff > 0) return { text: `▲ ${floors(diff)} above today's average!`, tone: 'good' };
    if (diff < 0) return { text: `▼ ${floors(-diff)} below today's average`, tone: 'bad' };
    return { text: 'Right on today’s average!', tone: 'good' };
  }

  // After a challenge ride the same screen races your friend's elevator (FRIEND) against yours.
  function friendHeadline(result) {
    const v = Challenge.verdict(result.floor, result.friend);
    const mark = result.floor > result.friend ? '▲ ' : result.floor < result.friend ? '▼ ' : '';
    return { text: mark + v.text, tone: v.tone };
  }

  function showCompare(result) {
    state.result = result;
    const friend = result.friend !== undefined;
    const theirs = friend ? result.friend : result.average;
    showScreen('compare');
    const title = $('compareTitle');
    title.textContent = friend ? 'Your friend vs. you' : 'Today’s average vs. you';
    title.className = 'compare-title';
    $('compareCanvas').setAttribute('aria-label', friend ? 'Two elevators: your friend and you' : 'Two elevators: today\'s average rider and you');
    $('compareSub').textContent = 'Both elevators start on the ground floor…';
    $('compareNext').textContent = 'Skip ▶';
    $('compareNext').focus();
    compare.play(theirs, result.floor, {
      label: friend ? 'FRIEND' : 'AVG',
      // the blips' tune resolves on each arrival: the lower car's, then the leader's
      onPass: (floor) => Sfx.blip(floor, { target: floor <= Math.min(theirs, result.floor) ? Math.min(theirs, result.floor) : Math.max(theirs, result.floor) }),
      onArrive: (who, floor) => {
        if (who === 'avg') {
          $('compareSub').textContent = friend ? `Your friend stopped at floor ${floorLabel(floor)}.` : `Today’s average rider stopped at floor ${floor}.`;
          Sfx.ding(2);
        } else {
          $('compareSub').textContent = `You stopped at floor ${floorLabel(floor)}.`;
          Sfx.ding(tierForFloor(floor));
        }
      },
      onDone: () => {
        const headline = friend ? friendHeadline(result) : compareHeadline(result);
        title.textContent = headline.text;
        title.className = `compare-title ${headline.tone}`;
        $('compareSub').textContent = friend
          ? `Your friend: floor ${floorLabel(theirs)} · You: floor ${floorLabel(result.floor)}`
          : `Average: floor ${result.average} · You: floor ${result.floor}`;
        $('compareNext').textContent = 'See your results ▶';
        if (result.floor > theirs) Sfx.fanfare();
      },
    });
  }

  function leaveCompare() {
    compare.stop();
    renderFinal(state.result);
  }

  // Save today's daily ride in this browser, so it can only be played once.
  function saveDaily(status) {
    store.set(`daily.${state.dayKey}`, {
      status, day: state.dayNumber, floor: state.floor, rounds: state.log,
    });
  }

  // Coming back to a finished daily: show the result (in the lobby it reached).
  function showDailyResult(key, saved) {
    if (saved.status !== 'done') { // they left halfway through: that was their try
      saved.status = 'done';
      store.set(`daily.${key}`, saved);
      bumpStreak(key);
    }
    Sfx.init();
    resetRide();
    // (the result's lobby stands in the building's place: the floor and the zone's colours, straight away)
    state.floor = saved.floor;
    state.tier = tierForFloor(saved.floor);
    applyTier(state.tier);
    $('floorNum').textContent = floorLabel(saved.floor);
    $('indicator').setAttribute('aria-label', `Floor ${floorLabel(saved.floor)}`);
    renderFinal({ mode: 'daily', day: saved.day, floor: saved.floor, rounds: saved.rounds });
  }

  // A streak counts the days in a row you've ridden the daily.
  function bumpStreak(key) {
    const streak = store.get('streak', { last: null, count: 0 });
    if (streak.last === key) return;
    streak.count = streak.last === Daily.shiftKey(key, -1) ? streak.count + 1 : 1;
    streak.last = key;
    store.set('streak', streak);
    awardPlaques();   // 7, 30 or 100 days in a row: a plaque for the lobby wall
  }

  function currentStreak() {
    const streak = store.get('streak', { last: null, count: 0 });
    const today = Daily.dateKey();
    const alive = streak.last === today || streak.last === Daily.shiftKey(today, -1);
    return alive ? streak.count : 0;
  }

  function renderFinal(result) {
    state.result = result;
    const daily = result.mode === 'daily';
    const tier = tierForFloor(result.floor);
    $('finalMode').textContent = daily ? `Daily ride #${result.day}` : 'Unlimited ride';
    $('finalFloor').textContent = result.floor > 0 ? `Floor ${result.floor}` : 'The ground floor';
    $('finalTier').textContent = TIERS[tier].name;
    $('finalBlurb').textContent = TIERS[tier].blurb;

    const list = $('finalRounds');
    list.textContent = '';
    for (const entry of result.rounds) {
      const item = el('li');
      item.append(
        el('span', 'fr-song', `${entry.swapped || entry.standIn ? '🔄 ' : ''}${entry.title} · ${entry.artist}`),
        el('span', 'fr-pts', `+${entry.floors}F · found ${entry.found} of ${entry.total} facts`));
      list.appendChild(item);
    }
    if (!result.rounds.length) list.appendChild(el('li', 'muted', 'You left before finishing a song.'));

    if (daily && result.average === undefined) result.average = Daily.averageFloor(Daily.dateKey());
    const friend = !daily && result.friend !== undefined;
    $('compareAgainBtn').hidden = !daily && !friend;
    $('compareAgainBtn').textContent = friend ? 'vs. friend' : 'vs. average';
    if (daily) {
      const days = currentStreak();
      // The streak's flame grows and changes colour with its length (js/streak-fire.js).
      const fire = el('canvas', 'streak-fire');
      fire.setAttribute('aria-hidden', 'true');
      $('finalBest').replaceChildren(fire, el('span', '', `${days}-day streak · ${compareHeadline(result).text.replace(/^[▲▼] /, '')}`));
      StreakFire.draw(fire, days);
      $('finalNext').textContent = `Next daily ride in ${Daily.timeUntilNext()}`;
      $('againBtn').textContent = 'Unlimited ride ▶';
    } else {
      // (worked out once per ride, so coming back from "vs. friend" doesn't change it)
      if (result.bestLine === undefined) {
        const best = store.get('best', 0);
        if (result.floor > best) {
          store.set('best', result.floor);
          result.bestLine = best > 0 ? `New personal best! (old best: floor ${best})` : 'New personal best!';
        } else {
          result.bestLine = `Your best unlimited ride: floor ${best}`;
        }
      }
      // A challenge ride: how you did against your friend first, then your best
      $('finalBest').textContent = friend ? Challenge.verdict(result.floor, result.friend).text : result.bestLine;
      $('finalNext').textContent = friend ? result.bestLine : '';
      $('againBtn').textContent = 'Ride again ▶';
    }
    // Share (the picture and two lines), Save image (desktop), and Challenge a friend (Unlimited)
    $('saveImgBtn').hidden = touchScreen.matches;
    $('challengeFriendBtn').hidden = daily || !result.rounds.length || result.rounds.some((r) => !r.id);
    for (const id of ['shareBtn', 'saveImgBtn', 'challengeFriendBtn']) $(id).textContent = BUTTON_TEXT[id];
    $('shareText').hidden = true;
    showScreen('final');
    showArrival(result);
    prepareSharePicture(result);
  }

  // ---------- the end of a ride: the lobby you reached ----------
  // The scene shows the lobby of the zone the ride ended in (lobby.js, sized
  // to the scene box at a whole-number pixel scale): the elevator dings, the
  // doors open, your rider steps out (already out, with reduced motion), and
  // the receptionist greets the ride (arrivalTalk in talk.js): after a Daily
  // that upgrades your lobby, "This is your lobby now"; after an Unlimited
  // ride, just visiting. The bell, the receptionist, the zone's surprise and
  // the gold records all work here too. The building is back for the next ride.
  let arrivalTier = 0;
  let arrivalTimer = 0;
  function showArrival(result) {
    const tier = tierForFloor(result.floor);
    arrivalTier = tier;
    document.body.classList.add('in-arrival');
    elevator.pause();
    hideDeskBubble();
    arrival.setTier(tier);
    arrival.setRider(currentRider);
    arrival.setDisplay(result.floor > 0 ? String(result.floor) : 'G');
    arrival.setGold(Gold.list());
    sizeArrival();
    arrival.start();
    arrival.arrive({ riderOut: reduceMotionQuery() });
    soundScene();
    // the greeting, once per ride's results: as the rider steps out
    clearTimeout(arrivalTimer);
    if (result.greeted) return;
    result.greeted = true;
    const fresh = state.result === result && result.fresh;
    const how = !fresh ? '' : result.mode === 'daily' ? (tier > (state.homeTier || 0) ? 'upgrade' : '') : 'visiting';
    if (how === 'upgrade') deskRemember('lobby.seen', { tier });   // (the lobby won't announce it again)
    arrivalTimer = setTimeout(() => {
      if (document.body.classList.contains('in-arrival')) showDeskBubble(tier, arrivalTalk(tier, result.floor, how), DESK_SHOW + 1500);
    }, reduceMotionQuery() ? 600 : 1900);
  }
  function hideArrival() {
    if (!document.body.classList.contains('in-arrival')) return;
    document.body.classList.remove('in-arrival', 'arrival-hover');
    clearTimeout(arrivalTimer);
    arrival.stop();
    hideDeskBubble();
    Sfx.hush('lobby');
    soundScene();
  }
  // The lobby fills the scene box: its floor about four-fifths of the way down,
  // the elevator (and its sign, if it fits) above, at a whole-number pixel scale.
  function sizeArrival() {
    if (!document.body.classList.contains('in-arrival')) return;
    const box = $('sceneBox').getBoundingClientRect();
    if (!box.width || !box.height) return;
    const BORDER = 8;
    const fit = chooseLobbyFit(Math.floor((box.height - BORDER) * 0.8) - 4, box.width - BORDER);
    const scale = fit.scale;
    const w = Math.floor((box.width - BORDER) / scale);
    const h = Math.floor((box.height - BORDER) / scale);
    arrival.layout(w * scale, h * scale, scale, {
      cx: Math.floor(w / 2) * scale,
      floorY: Math.round(h * 0.8) * scale,
      doorH: fit.doorH,
      sign: fit.sign,
      top: 2 * scale,
    });
    placeDeskBubble();
  }
  // Clicks and taps on it, in its own pixels
  function arrivalPoint(event) {
    const canvas = $('arrivalCanvas');
    const box = canvas.getBoundingClientRect();
    const scale = (box.width - 8) / canvas.width;   // (inside its 4px border)
    return { x: (event.clientX - box.left - 4) / scale, y: (event.clientY - box.top - 4) / scale };
  }
  function onArrivalClick(event) {
    const p = arrivalPoint(event);
    arrival.poke(p.x, p.y);
  }
  function onArrivalHover(event) {
    const p = arrivalPoint(event);
    document.body.classList.toggle('arrival-hover', Boolean(arrival.hotspotAt(p.x, p.y)));
  }
  // (Mobile Safari: see onLobbyTouchStart; a tap on something clickable is handled here)
  let arrivalTouch = null;
  function onArrivalTouchStart(event) {
    const t = event.touches.length === 1 ? event.touches[0] : null;
    arrivalTouch = t ? { x: t.clientX, y: t.clientY, at: event.timeStamp } : null;
  }
  function onArrivalTouchEnd(event) {
    const start = arrivalTouch;
    arrivalTouch = null;
    const t = event.changedTouches[0];
    if (!start || !t || event.touches.length) return;
    if (Math.hypot(t.clientX - start.x, t.clientY - start.y) > 10 || event.timeStamp - start.at > 700) return;
    const p = arrivalPoint(t);
    if (!arrival.hotspotAt(p.x, p.y)) return;
    event.preventDefault();
    Sfx.init();
    arrival.poke(p.x, p.y);
  }

  // Two lines, no link and no average (share-card.js)
  function shareText() {
    return ShareCard.text(state.result);
  }

  // ---------- title screen ----------
  function updateTitle() {
    const key = Daily.dateKey();
    const day = Daily.dayNumber(key);
    const saved = store.get(`daily.${key}`, null);
    // Once today's ride is done, the big button opens the saved result instead.
    $('dailyLabel').textContent = saved ? 'View today’s result' : `Play Daily Ride #${day}`;
    $('dailyArrow').toggleAttribute('hidden', Boolean(saved)); // (an SVG has no .hidden property)
    $('titleError').textContent = '';
    // A friend's challenge (?c=…): a line and a button over the Daily one
    $('challengeOffer').hidden = !pendingChallenge;
    if (pendingChallenge) $('challengeLine').textContent = Challenge.lobbyLine(pendingChallenge.total);

    const last = lastDailyRide();
    const tier = last ? tierForFloor(last.floor) : 0;
    const next = TIERS[tier + 1];
    let line = last
      ? `This is the ${lobbyName(tier)}, earned on Daily #${last.day} (floor ${last.floor}).`
      : 'This is the Condemned Lobby. Ride the Daily Ride to start fixing this place up.';
    if (last && next) line += ` Reach floor ${next.from} on a Daily Ride to upgrade to ${next.name}.`;
    if (last && !next) line += ' It doesn’t get any better than this.';
    $('lobbyLine').textContent = line;
  }

  function goHome() {
    showScreen('title');
  }

  // ---------- the lobby (title screen) ----------
  // Your most recent daily ride decides how fancy the lobby is.
  function lastDailyRide() {
    let latest = null;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('upbeat.daily.') && (!latest || key > latest)) latest = key;
      }
    } catch (e) { return null; }
    return latest ? store.get(latest.slice('upbeat.'.length), null) : null;
  }

  // The lobby your rides have earned: your most recent Daily's zone (the Condemned Lobby before any)
  function homeLobbyTier() {
    const last = lastDailyRide();
    return last ? tierForFloor(last.floor) : 0;
  }

  function lobbyName(tier) {
    return tier === 0 ? TIERS[0].name : `${TIERS[tier].name} lobby`;
  }

  // For tests (and the curious): ?lobby=0…6 shows that lobby, whatever your rides.
  function forcedLobby() {
    const m = /[?&]lobby=(\d)\b/.exec(location.search);
    return m && TIERS[Number(m[1])] ? Number(m[1]) : null;
  }

  function enterLobby() {
    const last = lastDailyRide();
    const forced = forcedLobby();
    const tier = forced !== null ? forced : last ? tierForFloor(last.floor) : 0;
    document.body.classList.add('in-lobby');
    document.body.dataset.tier = String(tier);
    $('tierName').textContent = lobbyName(tier);
    $('logoLink').setAttribute('aria-label', 'UPBEAT: open or close the elevator doors');
    // The lobby elevator shows the floor your last daily ride reached ("G" if you haven't ridden one).
    lobby.setDisplay(last ? String(last.floor) : 'G');
    lobby.setTier(tier);
    lobby.setGold(Gold.list());   // every perfect song, on the wall
    lobby.setPlaques(Records.plaques().map((p) => p.days));   // the streak plaques beside them
    lobby.setCrate(crateSize());   // and the record crate by the desk
    moveSoundControls(true);
    updateTitle();     // fill in the buttons first, so the stage has its final size
    alignLogoArrow();  // the sign's letters are much bigger than the header logo's
    layoutLobby();
    lobby.start();
    lobby.arrive(); // ding! the doors open to greet you, and stay open
    deskNews(tier, last, forced !== null);
  }

  function leaveLobby() {
    if (!document.body.classList.contains('in-lobby')) return;
    closePanels({ focus: false });
    document.body.classList.remove('in-lobby', 'lobby-hover');
    moveSoundControls(false);
    $('logoLink').setAttribute('aria-label', 'Upbeat: back to the lobby');
    lobby.stop();
    hideDeskBubble();
    clearTimeout(deskNewsTimer);
    Sfx.hush('lobby'); // stop the piano (or the phone…) mid-tune
    applyTier(state.tier);
    alignLogoArrow();  // back to the small header logo
    sizeScene();       // the building wasn't measurable while the lobby hid it
  }

  // Size the lobby picture to the page and stand the elevator on the stage:
  // the empty space between the sign and the menu (see .lobby-stage in the CSS).
  function layoutLobby() {
    if (!document.body.classList.contains('in-lobby')) return;
    const wrap = $('lobbyBg');
    wrap.style.height = '0px';
    const width = document.documentElement.clientWidth;
    const height = Math.max(window.innerHeight, document.querySelector('.app').offsetHeight);
    wrap.style.height = `${height}px`;
    const stage = $('lobbyStage').getBoundingClientRect();
    const fit = chooseLobbyFit(stage.height, width);
    // The carpet gets quieter from the top of the Play button to the bottom of the buttons under it.
    const play = $('dailyBtn').getBoundingClientRect();
    const rowBottom = document.querySelector('.menu-row').getBoundingClientRect().bottom;
    lobby.layout(width, height, fit.scale, {
      cx: stage.left + window.scrollX + stage.width / 2,
      floorY: stage.top + window.scrollY + stage.height, // the floor starts where the stage ends
      doorH: fit.doorH,
      sign: fit.sign,
      quiet: { from: play.top + window.scrollY, to: rowBottom + window.scrollY },
      top: stage.top + window.scrollY,   // (the gold records hang below the words above the elevator)
    });
  }

  // In the lobby the music and sound-effects volume sliders live behind the
  // Settings button; during a ride they're back in the footer.
  function moveSoundControls(toSettings) {
    const into = $(toSettings ? 'settingsAudio' : 'footerAudio');
    if ($('musicCtl').parentNode !== into) into.append($('musicCtl'), $('sfxCtl'));
  }

  // ---------- the receptionist's speech bubble ----------
  // Ring the desk bell (or click the receptionist) and they say a line from
  // their bank in talk.js, in a bubble over the page: typed out with a few
  // soft voice blips, up for about 4 seconds or until the next ring, and read
  // out to screen readers. They also speak up on their own (deskNews).
  const deskMemory = {};   // the same as localStorage, for when it's blocked
  let deskTimer = 0;
  let deskNewsTimer = 0;
  let deskTyping = 0;
  let deskTier = 0;
  const DESK_SHOW = 4000;   // ms the words stay up once they're all out

  // What the receptionist knows about you (see `needs` in talk.js).
  function talkContext(tier) {
    const last = lastDailyRide();
    const key = Daily.dateKey();
    const ago = last ? Daily.dayNumber(key) - last.day : null;
    const next = TIERS[tier + 1];
    return {
      floor: last ? last.floor : null,
      when: ago === 0 ? 'today' : ago === 1 ? 'yesterday' : 'last time',
      streak: currentStreak(),
      dailyDone: Boolean(store.get(`daily.${key}`, null)),
      next: next ? next.from : null,
      nextName: next ? next.name : null,
      season: seasonLines(),
    };
  }
  // The season whose lines the receptionists have on (see SEASONS in config.js), or null.
  function seasonLines() {
    if (typeof Atmos === 'undefined') return null;
    const now = Atmos.now();
    return now.season && now.on.has('lines') ? now.season.key : null;
  }
  // A remembered value that still works when localStorage is blocked.
  function deskRecall(key, fallback) {
    const saved = store.get(key, undefined);
    return saved !== undefined ? saved : key in deskMemory ? deskMemory[key] : fallback;
  }
  function deskRemember(key, value) {
    deskMemory[key] = value;
    store.set(key, value);
  }

  // Who's at the desk right now: the title lobby's receptionist, or (at the end
  // of a ride) the one in the scene box. { lobby, canvas, tier, inset, box }
  function speaker() {
    if (document.body.classList.contains('in-arrival')) return { lobby: arrival, canvas: $('arrivalCanvas'), tier: arrivalTier, inset: 4, box: $('sceneBox') };
    return { lobby, canvas: $('lobbyCanvas'), tier: Number(document.body.dataset.tier || 0), inset: 0, box: null };
  }

  // The bell rang: a line from the bank, not repeated until the bank has cycled.
  function deskTalk() {
    const tier = speaker().tier;
    const key = `talk.recent.${tier}`;
    const pick = pickTalk(tier, talkContext(tier), deskRecall(key, []));
    deskRemember(key, pick.recent);
    showDeskBubble(tier, pick.say);
  }

  // A gold record clicked (or the "+N" plaque beside them): which song it was.
  function goldSays(which, what) {
    const tier = speaker().tier;
    showDeskBubble(tier, which === 'more' ? goldMoreTalk(what, tier) : goldTalk(what, tier));
  }

  // Speaking up unprompted, once each: renovated since your last visit,
  // downsized (a lower last Daily), or your very first visit.
  function deskNews(tier, last, forced) {
    clearTimeout(deskNewsTimer);
    if (forced) return;   // (a lobby shown with ?lobby= isn't yours)
    const seen = deskRecall('lobby.seen', null);
    deskRemember('lobby.seen', { tier });
    let say = null;
    if (!seen) say = last ? null : TALK[tier].welcome;   // (riders from before there were receptionists get no welcome)
    else if (tier > seen.tier) say = TALK[tier].renovated;
    else if (tier < seen.tier) say = TALK[tier].downsized;
    // A new streak plaque on the wall: mentioned once (the biggest, if more went up at once), after any other news
    const plaque = Records.untold().pop();
    const lines = [say, plaque ? plaqueTalk(plaque.days, tier) : null].filter(Boolean);
    if (!lines.length) return;
    // once the doors have opened and your rider is stepping out
    const speak = (i) => {
      deskNewsTimer = setTimeout(() => {
        if (!document.body.classList.contains('in-lobby')) return;
        showDeskBubble(tier, lines[i], DESK_SHOW + 1000);
        if (plaque && lines[i] !== say) Records.told(Records.plaques().map((p) => p.days));
        if (i + 1 < lines.length) speak(i + 1);
      }, i === 0 ? 1900 : lines[i - 1].join('').length * 28 + DESK_SHOW + 1400);
    };
    speak(0);
  }

  function showDeskBubble(tier, lines, stay = DESK_SHOW) {
    const bubble = $('deskBubble');
    const text = $('deskBubbleText');
    clearTimeout(deskTimer);
    clearInterval(deskTyping);
    deskTier = tier;
    bubble.hidden = false;
    // fill it in whole first, so it can be measured and placed; then type it out
    text.replaceChildren(...lines.map((line) => el('span', 'desk-line', line)));
    placeDeskBubble();
    // screen readers hear the whole line (cleared first, so a repeat is read again)
    const live = $('deskSays');
    live.textContent = '';
    setTimeout(() => { live.textContent = `${TALK[tier].who}: ${lines.join(' ')}`; }, 30);
    const spans = [...text.children];
    const total = lines.reduce((a, l) => a + l.length, 0);
    const typeMs = 28;
    const reduce = reduceMotionQuery();
    speaker().lobby.say(reduce ? 1 : (total * typeMs) / 1000 + 0.2);
    // a few soft blips per line, in their voice
    lines.forEach((line, i) => {
      const at = reduce ? i * 350 : lines.slice(0, i).reduce((a, l) => a + l.length, 0) * typeMs;
      const blips = Math.min(4, Math.max(2, Math.round(line.length / 9)));
      for (let b = 0; b < blips; b++) setTimeout(() => { if (!bubble.hidden && deskTier === tier) lobbySound('voice', tier); }, at + b * (reduce ? 80 : Math.max(70, (line.length * typeMs) / blips)));
    });
    if (reduce) {
      spans.forEach((span) => span.classList.add('shown'));
    } else {
      spans.forEach((span) => { span.dataset.full = span.textContent; span.textContent = ''; span.classList.add('shown'); });
      let typed = 0;
      deskTyping = setInterval(() => {
        typed++;
        let left = typed;
        for (const span of spans) {
          const full = span.dataset.full;
          span.textContent = full.slice(0, Math.max(0, left));
          left -= full.length;
        }
        if (typed >= total) clearInterval(deskTyping);
      }, typeMs);
    }
    deskTimer = setTimeout(hideDeskBubble, (reduce ? 0 : total * typeMs) + stay);
  }

  function hideDeskBubble() {
    clearTimeout(deskTimer);
    clearInterval(deskTyping);
    $('deskBubble').hidden = true;
  }

  // Above the receptionist's head, its tail pointing down at them. Never over
  // the page's buttons: if that spot would cover one (a short or narrow
  // screen), the bubble tries beside them instead, and failing that, wherever
  // covers the least.
  function placeDeskBubble() {
    const bubble = $('deskBubble');
    if (bubble.hidden) return;
    const who = speaker();
    const canvas = who.canvas;
    const box = canvas.getBoundingClientRect();
    if (!box.width || !canvas.width) return;
    const scale = (box.width - 2 * who.inset) / canvas.width;
    const head = who.lobby.receptionistAt();
    const hx = box.left + who.inset + head.x * scale;          // (viewport pixels)
    const hy = box.top + who.inset + head.y * scale;
    bubble.style.left = '0px';
    bubble.style.top = '0px';
    const w = bubble.offsetWidth;
    const h = bubble.offsetHeight;
    // in the title lobby: anywhere on the page but over its buttons; at the end of a ride: inside the scene
    const area = who.box ? who.box.getBoundingClientRect() : { left: 0, right: document.documentElement.clientWidth, top: 0 };
    const avoid = who.box ? [] : [...document.querySelectorAll('#dailyBtn, .menu-row .btn, #settingsBtn, #recordsBtn, #challengeBtn, #logoLink')]
      .map((b) => b.getBoundingClientRect()).filter((r) => r.width && r.height);
    const gap = 14;   // room for the tail
    const vw = area.right;
    const clampX = (x) => Math.max(area.left + 8, Math.min(vw - w - 8, x));
    const tries = [
      { side: 'above', x: clampX(hx - 34), y: hy - h - gap },        // leaning away from the elevator
      { side: 'above', x: clampX(hx - w / 2), y: hy - h - gap },
      { side: 'above', x: clampX(hx - w + 28), y: hy - h - gap },
      { side: 'left', x: hx - 12 * scale - w - gap, y: hy + 4 * scale - h / 2 },
      { side: 'above', x: clampX(hx - w / 2), y: hy - h - gap - 60 },
    ];
    const overlap = (t) => avoid.reduce((sum, r) => {
      const ox = Math.max(0, Math.min(t.x + w, r.right) - Math.max(t.x, r.left));
      const oy = Math.max(0, Math.min(t.y + h, r.bottom) - Math.max(t.y, r.top));
      return sum + ox * oy;
    }, 0) + (t.x < area.left + 4 || t.x + w > vw - 4 || t.y < Math.max(4, area.top + 4) ? 1e6 : 0);
    const best = tries.reduce((a, t) => (overlap(t) < overlap(a) ? t : a));
    bubble.dataset.side = best.side;
    bubble.style.left = `${Math.round(best.x + window.scrollX)}px`;
    bubble.style.top = `${Math.round(best.y + window.scrollY)}px`;
    // the tail points at their head
    const tail = best.side === 'above' ? Math.max(12, Math.min(w - 22, hx - best.x - 5)) : Math.max(10, Math.min(h - 20, hy + 4 * scale - best.y - 5));
    bubble.style.setProperty('--tail', `${Math.round(tail)}px`);
  }

  // ---------- clicking things in the lobby ----------
  // The lobby picture sits behind the page, so clicks land on the page.
  // Clicks on empty parts of the page are passed on to the lobby (the call
  // button, the piano…); clicks on buttons, links and the panel are not.
  function lobbyPoint(event) {
    if (!document.body.classList.contains('in-lobby')) return null;
    if (event.target.closest('button, a, input, select, textarea, label, .panel, .topbar, .footer, .modal')) return null;
    const canvas = $('lobbyCanvas');
    const box = canvas.getBoundingClientRect();
    const scale = box.width / canvas.width;
    return { x: (event.clientX - box.left) / scale, y: (event.clientY - box.top) / scale };
  }

  function onLobbyClick(event) {
    if (event.target.closest('#deskBubble')) { hideDeskBubble(); return; }   // a click on the bubble puts it away
    const point = lobbyPoint(event);
    if (point) lobby.poke(point.x, point.y);
  }

  // Taps. Mobile Safari only turns a tap into a click on things that look
  // clickable, and the lobby's open floor doesn't, so the call button, the desk
  // bell and the surprises would never hear a tap. A quick tap on one of them is
  // handled here instead, and the click that follows (in browsers that send one)
  // is cancelled so it isn't handled twice. Taps anywhere else are left alone.
  let lobbyTouch = null;
  function onLobbyTouchStart(event) {
    const t = event.touches.length === 1 ? event.touches[0] : null;
    lobbyTouch = t ? { x: t.clientX, y: t.clientY, at: event.timeStamp } : null;
  }
  function onLobbyTouchEnd(event) {
    const start = lobbyTouch;
    lobbyTouch = null;
    const t = event.changedTouches[0];
    if (!start || !t || event.touches.length) return;
    if (Math.hypot(t.clientX - start.x, t.clientY - start.y) > 10 || event.timeStamp - start.at > 700) return; // a swipe or a long press
    const tap = { target: event.target, clientX: t.clientX, clientY: t.clientY };
    if (!tap.target.closest) return;
    if (tap.target.closest('#deskBubble')) { event.preventDefault(); hideDeskBubble(); return; }
    const point = lobbyPoint(tap);
    if (!point || !lobby.hotspotAt(point.x, point.y)) return;
    event.preventDefault();
    unlockSound();   // (a tap's touchend may unlock sound, where its touchstart can't)
    lobby.poke(point.x, point.y);
  }

  // Show a pointing hand over things you can click.
  function onLobbyHover(event) {
    const point = lobbyPoint(event);
    document.body.classList.toggle('lobby-hover', Boolean(point && lobby.hotspotAt(point.x, point.y)));
  }

  // ---------- How to Play ----------
  // The floor table and the zone list come straight from the game's own numbers
  // (config.js), so they can't drift from the rules.
  function buildHowPanel() {
    const rows = [
      ['Artist', `${FLOORS.artist}F`],
      ['Song title', `${FLOORS.title}F`],
      ['Genre (“pop” counts for dance-pop)', `${FLOORS.genre}F`],
      ['Artist’s country', `${FLOORS.country}F`],
      ['Album, or record label', `${FLOORS.album}F`],
      ['Release year: a year in the right decade', `${FLOORS.decade}F`],
      ['Release year: the exact year', `${FLOORS.yearExact}F`],
      [`Connections (your first ${CONFIG.paidConnections})`, `${FLOORS.connection}F each`],
      [`Bonus: another song from the album (a hit ${FLOORS.trackHit}F, a lesser-known album track ${FLOORS.trackDeep}F)`, `${FLOORS.trackDeep}F`],
      ['A perfect song, without and with the bonus', `${PERFECT_FLOORS}F / ${PERFECT_FLOORS + BONUS_FLOORS}F`],
    ];
    const list = $('howFloors');
    list.textContent = '';
    for (const [name, value] of rows) {
      const row = el('div');
      row.append(el('dt', '', name), el('dd', '', value));
      list.appendChild(row);
    }
    const zones = TIERS.filter((tier) => tier.from > 0).map((tier) => `${tier.name} ${tier.from}`);
    $('howZones').textContent = `Your floors add up over the ride. The zones start at floor: ${zones.join(', ')}.`;
  }

  // The two lobby panels, How to Play and Settings, open and close the same
  // way: nothing behind them can be tabbed to, Tab stays inside, Esc or a click
  // outside closes them, and focus goes back to the button that opened them.
  const PANELS = {
    how: { modal: 'howModal', first: 'howGotIt', opener: 'howBtn' },
    settings: { modal: 'settingsModal', first: 'settingsClose', opener: 'settingsBtn' },
    records: { modal: 'recordsModal', first: 'recordsClose', opener: 'recordsBtn' },
  };

  function openPanel(name, { section = null } = {}) {
    const panel = PANELS[name];
    if (openPanelName()) return;
    panelOpener = document.activeElement;
    if (name === 'how') {
      $('howMore').open = false;   // Floor rewards starts collapsed every time
      $('howBody').scrollTop = 0;
    }
    $(panel.modal).hidden = false;
    if (name === 'records') renderRecords(section);   // (filled in once it's showing, so it can be measured)
    document.querySelector('.app').inert = true; // nothing behind the panel can be tabbed to
    $(panel.first).focus({ preventScroll: Boolean(section) });
  }

  function openPanelName() {
    return Object.keys(PANELS).find((name) => !$(PANELS[name].modal).hidden) || null;
  }

  // Close whichever panel is open. Focus goes back to its button, unless a ride is starting.
  function closePanels({ focus = true } = {}) {
    const name = openPanelName();
    if (!name) return;
    $(PANELS[name].modal).hidden = true;
    document.querySelector('.app').inert = false;
    if (focus) (panelOpener && document.contains(panelOpener) ? panelOpener : $(PANELS[name].opener)).focus();
    panelOpener = null;
  }

  // Keep Tab inside the open panel.
  function trapPanelFocus(event) {
    const name = openPanelName();
    if (event.key !== 'Tab' || !name) return;
    const order = [...$(PANELS[name].modal).querySelectorAll('button, input, summary, [tabindex="0"]')].filter((node) => !node.disabled && node.offsetParent !== null);
    if (!order.length) return;
    const at = order.indexOf(document.activeElement);
    const next = event.shiftKey ? (at <= 0 ? order.length - 1 : at - 1) : (at < 0 || at === order.length - 1 ? 0 : at + 1);
    event.preventDefault();
    order[next].focus();
  }

  // ---------- your records (records.js) ----------
  // Your skyline of Daily rides, the record crate and the streak plaques. Kept
  // quietly: they show only in the lobby (the panel, the crate by the desk and
  // the plaques on the wall), never during a ride.
  let ridePoolIds = null;
  function crateSize() {
    if (!ridePoolIds) ridePoolIds = new Set(Daily.ridePool(SONGS).map((s) => s.id));
    return Records.crate().filter((e) => ridePoolIds.has(e.id)).length;
  }
  // Hang any streak plaque earned (from the saved Daily rides and the streak)
  function awardPlaques() {
    try { Records.award(Records.dailies(), store.get('streak', null), Daily.dateKey()); } catch (e) { /* (a record is a nicety) */ }
  }
  // On load: songs already saved go in the crate (where it can be worked out), and any plaque already earned goes up.
  function catchUpRecords() {
    try { Records.backfill(Records.dailies(), Gold.list(), SONGS, artistLine); } catch (e) { /* the crate simply starts from here */ }
    awardPlaques();
  }

  const monthDay = (key) => {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };
  const days = (n) => `${n} day${n === 1 ? '' : 's'}`;
  let skyline = { slots: [], selected: -1, scale: 2 };

  function renderRecords(section) {
    const ok = Records.available();
    $('recordsBlocked').hidden = ok;
    for (const id of ['recSkyline', 'recCrate', 'recPlaques']) $(id).hidden = !ok;
    if (!ok) return;
    // the skyline
    const list = Records.dailies();
    const today = Daily.dateKey();
    skyline.slots = Records.skyline(list, today);
    let latest = -1;
    skyline.slots.forEach((s, i) => { if (s.ride) latest = i; });
    skyline.selected = latest;
    $('skylineEmpty').hidden = list.length > 0;
    $('skylineScroll').hidden = list.length === 0;
    drawSkylineNow();
    const scroller = $('skylineScroll');
    scroller.scrollLeft = scroller.scrollWidth;   // the latest days in view
    const st = Records.stats(list, store.get('streak', null), today);
    $('statBest').textContent = st.best === null ? '–' : `Floor ${floorLabel(st.best)}`;
    $('statStreak').textContent = st.current > 0 ? days(st.current) : '–';
    $('statBestStreak').textContent = st.bestStreak > 0 ? days(st.bestStreak) : '–';
    $('statRides').textContent = String(st.rides);
    // the crate: the songs it holds, newest first
    const pool = ridePoolIds || new Set(Daily.ridePool(SONGS).map((s) => s.id));
    ridePoolIds = pool;
    const byId = new Map(SONGS.map((s) => [s.id, s]));
    const songs = Records.crate().map((e) => byId.get(e.id)).filter((song) => song && pool.has(song.id));
    $('crateCount').textContent = `${songs.length} of ${pool.size} songs collected`;
    $('crateEmpty').hidden = songs.length > 0;
    $('crateList').replaceChildren(...songs.map((song) => {
      const li = el('li');
      li.append(el('span', 'crate-title', song.title), el('span', 'crate-artist', ` · ${artistLine(song)}`));
      return li;
    }));
    $('crateList').scrollTop = 0;
    // the plaques: the ones earned, and outlines for the ones still to come
    const earned = new Map(Records.plaques().map((p) => [p.days, p]));
    $('plaqueList').replaceChildren(...Records.MILESTONES.map((n) => {
      const p = earned.get(n);
      const li = el('li', p ? 'earned' : 'not-yet');
      li.append(el('span', 'plaque-days', String(n)), el('span', '', 'days in a row'));
      if (p) li.append(el('span', 'plaque-when', monthDay(p.date)));
      li.setAttribute('aria-label', p ? `${n} days in a row: earned ${monthDay(p.date)}` : `${n} days in a row: not yet`);
      return li;
    }));
    $('recordsBody').scrollTop = 0;
    if (section === 'crate') $('recCrate').scrollIntoView({ block: 'start' });
  }

  function drawSkylineNow() {
    const canvas = $('skylineCanvas');
    drawSkyline(canvas, skyline.slots, skyline.selected);
    canvas.style.width = `${canvas.width * skyline.scale}px`;
    canvas.style.height = `${canvas.height * skyline.scale}px`;
    const s = skyline.slots[skyline.selected];
    $('skylineTip').textContent = s && s.ride ? skylineLabel(s.ride) : '';
  }
  // "Daily #19 · Floor 72 · Penthouse Suites"
  function skylineLabel(ride) {
    const day = ride.day || Daily.dayNumber(ride.date);
    return `Daily #${day} · Floor ${floorLabel(ride.floor)} · ${TIERS[tierForFloor(ride.floor)].name}`;
  }
  // Which day's slot a point on the skyline is over (or -1)
  function skylineSlot(event) {
    const canvas = $('skylineCanvas');
    const box = canvas.getBoundingClientRect();
    const x = (event.clientX - box.left) / (box.width / canvas.width) - SKYLINE.pad;
    const i = Math.floor(x / SKYLINE.slot);
    return i >= 0 && i < skyline.slots.length ? i : -1;
  }
  function pickSkyline(i, { scroll = false } = {}) {
    if (i < 0 || !skyline.slots[i] || !skyline.slots[i].ride || i === skyline.selected) return;
    skyline.selected = i;
    drawSkylineNow();
    if (scroll) {   // keep the picked building in view
      const scroller = $('skylineScroll');
      const x = (SKYLINE.pad + i * SKYLINE.slot) * skyline.scale;
      if (x < scroller.scrollLeft + 8) scroller.scrollLeft = x - 24;
      else if (x > scroller.scrollLeft + scroller.clientWidth - 24) scroller.scrollLeft = x - scroller.clientWidth + 40;
    }
  }
  function setupRecords() {
    const canvas = $('skylineCanvas');
    canvas.addEventListener('mousemove', (e) => pickSkyline(skylineSlot(e)));
    canvas.addEventListener('click', (e) => pickSkyline(skylineSlot(e)));
    $('skylineScroll').addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      const rides = skyline.slots.map((s, i) => (s.ride ? i : -1)).filter((i) => i >= 0);
      if (!rides.length) return;
      const at = rides.indexOf(skyline.selected);
      const next = e.key === 'Home' ? rides[0] : e.key === 'End' ? rides[rides.length - 1]
        : rides[Math.max(0, Math.min(rides.length - 1, at + (e.key === 'ArrowLeft' ? -1 : 1)))];
      pickSkyline(next, { scroll: true });
    });
  }

  // The crate by the desk, clicked: your records open at the crate, and the receptionist says how many
  function onCrateClick() {
    unlockSound();
    const tier = speaker().tier;
    openPanel('records', { section: 'crate' });
    showDeskBubble(tier, crateTalk(Records.available() ? crateSize() : 0, tier));
  }

  // ---------- leaving a ride early (UPBEAT logo) ----------
  function onLogoClick(event) {
    event.preventDefault();
    // Already in the lobby? Then the logo works the elevator doors, like the call button.
    if (!$('screen-title').hidden) { unlockSound(); lobby.toggleDoors(); return; }
    const midRide = state.inRide && $('screen-final').hidden && $('screen-title').hidden;
    if (!midRide) { goHome(); return; }
    const leavingDaily = state.mode === 'daily' && store.get(`daily.${state.dayKey}`, null);
    $('leaveText').textContent = leavingDaily
      ? 'Leave this ride? It’s your daily try: you keep the floors from songs you finished, but you can’t ride today’s daily again.'
      : 'Leave this ride? Your progress on it won’t be saved.';
    $('leaveModal').hidden = false;
    $('leaveStay').focus();
  }

  function closeLeaveModal() {
    $('leaveModal').hidden = true;
  }

  function abandonRide() {
    closeLeaveModal();
    state.rideId++; // cancels loading and pending screen changes
    state.inRide = false;
    state.playing = false;
    clearInterval(state.timer);
    nudgeHint(false);
    stopAscension();
    recapMusic = null;
    stopMusic();
    Sfx.padStop();
    Sfx.hush('sting');
    elevator.setPhones(false);
    elevator.setCloseUp(false);
    elevator.setMusic(false);
    if (state.mode === 'daily') {
      const saved = store.get(`daily.${state.dayKey}`, null);
      if (saved && saved.status !== 'done') {
        saved.status = 'done';
        store.set(`daily.${state.dayKey}`, saved);
        bumpStreak(state.dayKey);
      }
    }
    elevator.reset();
    groundIndicator();
    setStartButtonsDisabled(false);
    goHome();
  }

  // ---------- sharing ----------
  const BUTTON_TEXT = { shareBtn: 'Share', saveImgBtn: 'Save image', challengeFriendBtn: 'Challenge a friend' };
  function flashButton(id, text) {
    const button = $(id);
    button.textContent = text;
    clearTimeout(button.flashTimer);
    button.flashTimer = setTimeout(() => { button.textContent = BUTTON_TEXT[id]; }, 1500);
  }
  // Phones: the share sheet (cancelling it is fine). Desktop, phones without a
  // share sheet, or a share that fails another way: copy the text instead, or
  // failing that show it, selected, to copy by hand.
  async function shareOrCopy(data, copyText, buttonId) {
    if (touchScreen.matches && typeof navigator.share === 'function') {
      try {
        await navigator.share(data);
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(copyText);
      flashButton(buttonId, 'Copied!');
    } catch (e) {
      const box = $('shareText');
      box.hidden = false;
      box.value = copyText;
      box.select();
    }
  }

  // The share picture (share-card.js), made as the final screen opens so that
  // Share can hand it straight to the share sheet: Safari only shares during
  // the tap itself, with no waiting in between.
  let sharePicture = null;   // { result, canvas, blob, file } (blob and file once the PNG is made)
  function prepareSharePicture(result) {
    if (sharePicture && sharePicture.result === result) return;
    const mine = { result, canvas: null, blob: null, file: null };
    sharePicture = mine;
    setTimeout(() => {
      if (sharePicture !== mine) return;
      try { mine.canvas = ShareCard.draw(result, { rider: currentRider }); } catch (e) { return; }
      ShareCard.toBlob(mine.canvas).then((blob) => {
        if (!blob || sharePicture !== mine) return;
        mine.blob = blob;
        try { mine.file = new File([blob], ShareCard.fileName(result), { type: 'image/png' }); } catch (e) { mine.file = null; }
      });
    }, 60);
  }
  const readyPicture = () => (sharePicture && sharePicture.result === state.result ? sharePicture : null);

  // Share: the two lines, and on phones that can share files, the picture with them.
  function onShare() {
    const message = shareText();
    const pic = readyPicture();
    const file = pic && pic.file;
    const withPicture = Boolean(file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file], text: message }));
    shareOrCopy(withPicture ? { files: [file], text: message } : { text: message }, message, 'shareBtn');
  }

  // Save image (desktop): the picture as a PNG download
  function onSaveImage() {
    const result = state.result;
    const pic = readyPicture();
    const save = (blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = ShareCard.fileName(result);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      flashButton('saveImgBtn', 'Saved!');
    };
    if (pic && pic.blob) { save(pic.blob); return; }
    let canvas = pic && pic.canvas;
    try { if (!canvas) canvas = ShareCard.draw(result, { rider: currentRider }); } catch (e) { return; }
    ShareCard.toBlob(canvas).then(save);
  }

  // Challenge a friend (Unlimited rides): a link with this ride's songs and floors (challenge.js)
  function onChallengeFriend() {
    const result = state.result;
    if (!result || !result.rounds.length || result.rounds.some((r) => !r.id)) return;
    const floors = result.rounds.map((r) => r.floors);
    const code = Challenge.encode(result.rounds.map((r) => r.id), floors);
    const url = Challenge.link(code, location.href);
    const line = Challenge.shareLine(floors.reduce((a, b) => a + b, 0));
    shareOrCopy({ text: line, url }, `${line}\n${url}`, 'challengeFriendBtn');
  }

  // ---------- a friend's challenge, from the link ----------
  function readChallenge() {
    let search = '';
    try { search = location.search; } catch (e) { return; }
    if (!/[?&]c=/.test(search)) return;
    pendingChallenge = Challenge.fromAddress(search, SONGS, (song) => maxFloors(song));
    if (!pendingChallenge) dropChallengeFromAddress();   // broken or edited: just the lobby, no error
  }
  // Take ?c= off the address (anything else there stays)
  function dropChallengeFromAddress() {
    try {
      const url = new URL(location.href);
      if (!url.searchParams.has('c')) return;
      url.searchParams.delete('c');
      history.replaceState(history.state, '', url.toString());
    } catch (e) { /* (a file: page, an old browser: the address just stays) */ }
  }
  // Ridden to the end: it's no longer offered (open the link again to replay it)
  function finishChallenge(challenge) {
    if (pendingChallenge && pendingChallenge.code === challenge.code) {
      pendingChallenge = null;
      dropChallengeFromAddress();
    }
  }
  function takeChallenge() {
    if (pendingChallenge) startGame('unlimited', pendingChallenge);
  }

  // ---------- settings ----------
  function setupSettings() {
    upgradeSettings();
    // Vibration on/off: only on phones that can vibrate (Android; iPhones can't).
    if (canVibrate) {
      const button = $('vibeBtn');
      const show = () => { button.textContent = vibration ? 'On' : 'Off'; button.setAttribute('aria-pressed', String(vibration)); };
      $('vibeRow').hidden = false;
      $('settingsBox').classList.add('with-vibe');
      show();
      button.addEventListener('click', () => {
        vibration = !vibration;
        store.set('vibration', vibration);
        show();
        buzz(); // a sample tap when it's switched on
      });
    }
    // Two volume sliders: music and sound effects (0 = off). Both save as you slide.
    for (const [id, key, fallback, apply] of [
      ['volume', 'volume', CONFIG.musicVolume, (v) => Mixer.setMusicVolume(v)],
      ['sfxVolume', 'sfxVolume', CONFIG.effectsVolume, (v) => Mixer.setEffectsVolume(v)],
    ]) {
      const slider = $(id);
      slider.value = store.get(key, fallback);
      apply(Number(slider.value));
      slider.addEventListener('input', () => {
        unlockSound();
        apply(Number(slider.value));
        store.set(key, Number(slider.value));
        if (typeof Ambience !== 'undefined') Ambience.refresh();   // (at 0 the ambience stops altogether)
      });
    }
    // Elevator music in the lobby: on or off (on unless switched off), remembered.
    const liftMusic = $('liftMusicBtn');
    const showLiftMusic = (on) => { liftMusic.textContent = on ? 'On' : 'Off'; liftMusic.setAttribute('aria-pressed', String(on)); };
    const musicOn = store.get('elevatorMusic', true) !== false;
    showLiftMusic(musicOn);
    if (typeof Ambience !== 'undefined') Ambience.setMusicOn(musicOn);
    liftMusic.addEventListener('click', () => {
      const on = !(store.get('elevatorMusic', true) !== false);
      store.set('elevatorMusic', on);
      showLiftMusic(on);
      unlockSound();
      if (typeof Ambience !== 'undefined') Ambience.setMusicOn(on);
    });
  }

  // A one-time update to saved sound settings when the mix changed (settings
  // version 2): players still on the old 80% music default get the new default,
  // and anyone who had effects switched Off gets the effects slider at 0.
  // Everything else they chose stays. It runs once: the version is saved.
  const SETTINGS_VERSION = 2;
  function upgradeSettings() {
    if (store.get('settingsVersion', 1) >= SETTINGS_VERSION) return;
    if (store.get('volume', null) === 0.8) store.set('volume', CONFIG.musicVolume);
    if (store.get('sfxMuted', false) === true) store.set('sfxVolume', 0);
    store.set('settingsVersion', SETTINGS_VERSION);
  }

  // ---------- sizing the building to fill its box ----------
  // The building is drawn in big chunky "game pixels". Pick a whole-number
  // scale (so every game pixel is the same size and stays crisp), then make
  // the canvas as many game pixels as fit in the box.
  function sizeScene() {
    if (document.body.classList.contains('kb')) { fitStrip(); return; }
    const canvas = $('scene');
    canvas.style.left = '';
    canvas.style.top = '';
    const box = $('sceneBox').getBoundingClientRect();
    if (!box.width || !box.height) return;
    // Aim for about 150 game pixels of height (a bit under 5 floors), so the
    // elevator is big. Fewer game pixels = bigger pixels = more zoomed in.
    const scale = Math.max(2, Math.floor(box.height / 150));
    const width = Math.max(100, Math.floor(box.width / scale));
    const height = Math.max(100, Math.floor(box.height / scale));
    elevator.resize(width, height, scale);   // (the canvas is made `scale` times bigger: the close-up scales up from there)
    canvas.style.width = `${width * scale}px`;
    canvas.style.height = `${height * scale}px`;
  }

  // The comparison fills the same box the building does, with the same whole-number
  // pixel scale. Its canvas has a 4px border, so the picture inside is a whole
  // number of pixels too (no blurry in-between sizes).
  function sizeCompare() {
    if (!document.body.classList.contains('in-compare')) return;
    const box = $('sceneBox').getBoundingClientRect();
    if (!box.width || !box.height) return;
    const BORDER = 8;
    // About 150 game pixels tall, like the building, but never so big that fewer
    // than 120 game pixels fit across (the tower needs the room).
    const scale = Math.max(1, Math.min(Math.floor(box.height / 150), Math.floor((box.width - BORDER) / 120)));
    const width = Math.max(100, Math.floor((box.width - BORDER) / scale));
    const height = Math.max(100, Math.floor((box.height - BORDER) / scale));
    compare.resize(width, height);
    const canvas = $('compareCanvas');
    canvas.style.width = `${width * scale}px`;   // (content-box: the border is added around this)
    canvas.style.height = `${height * scale}px`;
  }

  // ---------- phones: the keyboard during a song ----------
  // iPhone Safari opens the keyboard only when a text box gets focus during a tap.
  // When a song is started (Start, Next song, Ride again, Swap, Play music) the guess
  // box is still disabled or on a hidden screen, so the tap focuses a hidden stand-in
  // box instead; when the music starts, beginTimer() moves focus to the guess box and
  // the keyboard stays up (it does when focus moves from one text box to another).
  // Anything typed into the stand-in is thrown away. Desktop (a mouse) skips all this.
  const touchScreen = matchMedia('(pointer: coarse)');
  function holdKeyboard() {
    if (!touchScreen.matches) return;
    const keeper = $('keyboardKeeper');
    keeper.value = '';
    if (document.activeElement !== keeper) keeper.focus({ preventScroll: true });
  }
  function dropKeyboard() {
    const keeper = $('keyboardKeeper');
    keeper.value = '';
    if (document.activeElement === keeper) keeper.blur();
  }

  // Vibration: a short tap on right answers, on phones that can (Android; iPhones can't).
  const canVibrate = typeof navigator.vibrate === 'function' && touchScreen.matches;
  let vibration = store.get('vibration', true) !== false;
  function buzz() {
    if (!canVibrate || !vibration) return;
    try { navigator.vibrate(15); } catch (e) { /* not allowed right now: no matter */ }
  }

  // While the keyboard is up during a song on a phone, the page shrinks to the
  // visible area above it (visualViewport): a short strip of the building centred
  // on the car with the timer and banked floors over it, the guess box, the latest
  // message and the buttons, then the found facts (newest first), which scroll.
  // On its side, the strip goes on the left. Everything goes back when the keyboard
  // closes. style.css has the layout (body.kb); this measures and places things.
  const phoneScreen = matchMedia('(pointer: coarse) and (max-width: 760px), (pointer: coarse) and (max-height: 500px)');
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const fullHeights = {};   // the visible height with no keyboard, per screen width (it changes when the phone turns)
  function fitKeyboard() {
    const vv = window.visualViewport;
    if (!vv) return;
    const body = document.body;
    const app = document.querySelector('.app');
    const width = Math.round(window.innerWidth);
    const active = document.activeElement;
    const typing = active === $('guessInput') || active === $('keyboardKeeper');
    if (!typing) fullHeights[width] = Math.max(fullHeights[width] || 0, vv.height);
    const full = Math.max(fullHeights[width] || 0, document.documentElement.clientHeight);
    const onSong = !$('screen-round').hidden || !$('screen-loading').hidden;
    const was = body.classList.contains('kb');
    // It comes on when a text box has focus and the visible area has shrunk. It goes
    // off only when the visible area grows back, not the moment focus leaves the box:
    // tapping a button moves focus before its click lands, while the keyboard is
    // still sliding away, and the layout mustn't jump under the finger.
    const shrunk = Math.abs(vv.scale - 1) < 0.05 && full - vv.height > 120;
    const open = phoneScreen.matches && onSong && shrunk && (typing || was);
    if (!open) {
      if (was) {
        body.classList.remove('kb', 'kb-side', 'kb-nostrip');
        sizeScene();
      }
      return;
    }
    const side = vv.width > vv.height * 1.3;
    const strip = side ? clamp(Math.round(vv.width * 0.32), 140, 280) : clamp(Math.round(vv.height - 215), 0, 170);
    body.classList.add('kb');
    body.classList.toggle('kb-side', side);
    body.classList.toggle('kb-nostrip', !side && strip < 84);
    app.style.setProperty('--vv-top', `${Math.round(vv.offsetTop)}px`);
    app.style.setProperty('--vv-h', `${Math.round(vv.height)}px`);
    app.style.setProperty('--strip', `${strip}px`);
    fitStrip();
  }

  // The building strip: the canvas at the phone's usual scale (2), bigger than the
  // strip, placed so the car sits in the middle. The timer and banked floors are
  // laid over the strip, so they get its position too.
  function fitStrip() {
    const body = document.body;
    if (!body.classList.contains('kb') || body.classList.contains('kb-nostrip')) return;
    const app = document.querySelector('.app');
    const box = $('sceneBox').getBoundingClientRect();
    const frame = app.getBoundingClientRect();
    const BORDER = 4;
    const innerW = box.width - BORDER * 2;
    const innerH = box.height - BORDER * 2;
    if (innerW <= 0 || innerH <= 0) return;
    const scale = 2;
    const width = Math.ceil(innerW / scale);
    const height = Math.max(110, Math.ceil(innerH / scale) * 2);
    const canvas = $('scene');
    const now = elevator.size();
    if (now.width !== width || now.height !== height || now.pixel !== scale) elevator.resize(width, height, scale);
    canvas.style.width = `${width * scale}px`;
    canvas.style.height = `${height * scale}px`;
    canvas.style.left = `${Math.floor((innerW - width * scale) / 2)}px`;
    canvas.style.top = `${Math.round(innerH / 2 - elevator.carMiddle() * scale)}px`;
    for (const [key, value] of [['x', box.left - frame.left], ['y', box.top - frame.top], ['w', box.width], ['h', box.height]]) {
      app.style.setProperty(`--strip-${key}`, `${Math.round(value)}px`);
    }
  }

  function setupPhone() {
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', fitKeyboard);
      vv.addEventListener('scroll', fitKeyboard);   // iPhone can slide the visible area down
    }
    document.addEventListener('focusin', fitKeyboard);
    document.addEventListener('focusout', () => setTimeout(fitKeyboard, 0)); // (focus may be moving to another box)
    // Tapping Need an idea?, Swap or Play music shouldn't close the keyboard first.
    for (const id of ['hintBtn', 'swapBtn', 'tapToPlay']) {
      $(id).addEventListener('mousedown', (event) => {
        if (touchScreen.matches && (document.activeElement === $('guessInput') || document.activeElement === $('keyboardKeeper'))) event.preventDefault();
      });
    }
    fitKeyboard();
  }

  // ---------- the logo's triangle ----------
  // The triangle replaces the "A" in UPBEAT. To match the letters exactly in
  // whatever font and size is showing, measure a real "A" and copy its size,
  // where it sits on the line, and the space around it.
  function alignLogoArrow() {
    const arrow = document.querySelector('.logo-arrow');
    if (!arrow) return;
    const style = getComputedStyle(arrow.parentElement);
    const ruler = document.createElement('canvas').getContext('2d');
    ruler.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const a = ruler.measureText('A');
    if (!a.actualBoundingBoxAscent) return; // older browser: keep the CSS sizes
    const left = a.actualBoundingBoxLeft;                 // usually 0 or negative
    const inkWidth = a.actualBoundingBoxRight + left;
    const inkHeight = a.actualBoundingBoxAscent + a.actualBoundingBoxDescent;
    const spacing = parseFloat(style.letterSpacing) || 0;
    arrow.style.width = `${inkWidth}px`;
    arrow.style.height = `${inkHeight}px`;
    arrow.style.verticalAlign = `${-a.actualBoundingBoxDescent}px`; // bottom of the A's ink
    arrow.style.marginLeft = `${-left}px`;
    // One font pixel (1/8 em) tighter than a real "A": the triangle's sloped
    // sides leave more empty space than a letter does, so the T looked far away.
    const fontPixel = parseFloat(style.fontSize) / 8;
    arrow.style.marginRight = `${a.width - inkWidth + left + spacing - fontPixel}px`;
  }

  // ---------- wire up the buttons ----------
  function init() {
    rememberSongs(SONGS); // genres and names in the song list are never "corrected" into other answers
    // Browsers keep a page silent until you click or press a key.
    // Unlock sound on the first one, wherever it is, so the lobby can play.
    document.addEventListener('pointerdown', unlockSound);
    document.addEventListener('keydown', unlockSound);
    document.addEventListener('click', unlockSound);   // (iPhones unlock sound on a tap's end, not its start)
    setupSettings();
    setupPhone();
    sizeScene();
    readChallenge();   // (before the lobby fills in its buttons)
    catchUpRecords();  // (the crate and plaques from what's already saved, before the lobby hangs them)
    setupRecords();
    showScreen('title');
    // The season (atmosphere.js): when it changes (at midnight), the building's
    // floors are painted afresh; the lobbies pick it up on their next frame.
    if (typeof Atmos !== 'undefined') Atmos.watch(() => elevator.redrawScenery());

    $('dailyBtn').addEventListener('click', startDaily);
    $('unlimitedBtn').addEventListener('click', () => startGame('unlimited'));
    $('againBtn').addEventListener('click', () => startGame('unlimited'));
    $('homeBtn').addEventListener('click', goHome);
    $('compareNext').addEventListener('click', leaveCompare);
    $('compareAgainBtn').addEventListener('click', () => showCompare(state.result));
    $('logoLink').addEventListener('click', onLogoClick);
    document.addEventListener('click', onLobbyClick);
    document.addEventListener('mousemove', onLobbyHover);
    $('arrivalCanvas').addEventListener('click', onArrivalClick);
    $('arrivalCanvas').addEventListener('mousemove', onArrivalHover);
    $('arrivalCanvas').addEventListener('touchstart', onArrivalTouchStart, { passive: true });
    $('arrivalCanvas').addEventListener('touchend', onArrivalTouchEnd, { passive: false });
    document.addEventListener('touchstart', onLobbyTouchStart, { passive: true });
    document.addEventListener('touchend', onLobbyTouchEnd, { passive: false });
    $('leaveGo').addEventListener('click', abandonRide);
    $('leaveStay').addEventListener('click', closeLeaveModal);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('leaveModal').hidden) closeLeaveModal();
      if (e.key === 'Escape') closePanels();
      trapPanelFocus(e);
    });
    $('howBtn').addEventListener('click', () => openPanel('how'));
    $('settingsBtn').addEventListener('click', () => openPanel('settings'));
    $('recordsBtn').addEventListener('click', () => openPanel('records'));
    for (const id of ['howGotIt', 'settingsClose', 'recordsClose']) $(id).addEventListener('click', () => closePanels());
    for (const { modal } of Object.values(PANELS)) {
      $(modal).addEventListener('click', (e) => { if (e.target === $(modal)) closePanels(); }); // a click outside the panel
    }
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { fitKeyboard(); sizeScene(); sizeCompare(); sizeArrival(); layoutLobby(); placeDeskBubble(); }, 120);
    });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => { alignLogoArrow(); sizeScene(); sizeCompare(); layoutLobby(); placeDeskBubble(); });   // (a late font moves things: the receptionist's bubble too)
    }
    alignLogoArrow();
    window.addEventListener('resize', alignLogoArrow);
    // Keep the countdowns fresh (and roll over to the new daily at midnight).
    setInterval(() => {
      if (!$('screen-title').hidden) updateTitle();
      if (!$('screen-final').hidden && state.result && state.result.mode === 'daily') {
        $('finalNext').textContent = `Next daily ride in ${Daily.timeUntilNext()}`;
      }
    }, 20000);
    $('guessForm').addEventListener('submit', onGuess);
    $('nextBtn').addEventListener('click', onNext);
    $('closeDoorsBtn').addEventListener('click', () => endRound('skip'));
    $('hintBtn').addEventListener('click', onHint);
    // Your rider: male or female, remembered in this browser.
    setRider(store.get('rider', 'male'));
    $('riderBtn').addEventListener('click', onChangeRider);
    buildHowPanel();
    // If anything changes the stage's size (a wrapped line, a late font), stand the elevator in its new spot.
    if (window.ResizeObserver) {
      let queued = false;
      new ResizeObserver(() => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; layoutLobby(); });
      }).observe($('lobbyStage'));
    }
    $('swapBtn').addEventListener('click', onSwap);
    $('tapToPlay').addEventListener('click', () => { holdKeyboard(); playMusic(); });
    $('shareBtn').addEventListener('click', onShare);
    $('saveImgBtn').addEventListener('click', onSaveImage);
    $('challengeFriendBtn').addEventListener('click', onChallengeFriend);
    $('challengeBtn').addEventListener('click', takeChallenge);
    for (const type of ['input', 'keydown']) $('guessInput').addEventListener(type, typed);   // (any key counts as typing)
    $('guessInput').addEventListener('animationend', (e) => e.target.classList.remove('shake'));
    music.addEventListener('error', () => {
      if (music.src && music.src !== SILENT_WAV) onAudioError();
    });
    // The elevator's speakers send out notes while a song is playing.
    music.addEventListener('playing', () => elevator.setMusic(music.src !== SILENT_WAV && state.inRide));
    music.addEventListener('pause', () => elevator.setMusic(false));
    music.addEventListener('play', () => { if (!musicWanted) music.pause(); });   // see startMusic()
  }

  init();
})();
