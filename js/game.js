/*
 * game.js — runs a ride of Upbeat.
 *
 * The flow:  title → loading → round (×5, each followed by a summary) → final
 *
 * This file picks the songs, plays the music, runs the timer, checks guesses
 * (using match.js), tells the elevator where to go (elevator.js), and updates
 * everything on the page.
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const SCREENS = ['title', 'loading', 'round', 'summary', 'final'];
  const CATEGORY_ORDER = ['artist', 'featured', 'title', 'album', 'year', 'subgenre', 'credit'];
  const CATEGORY_NAMES = {
    artist: 'Artist', featured: 'Featuring', title: 'Song', album: 'Album',
    year: 'Year', subgenre: 'Sub-genre', credit: 'Writers & producers',
  };
  // A silent sound, played on the Start click so phones allow music later.
  const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

  const music = $('music');

  // Everything that changes during a ride lives here.
  const state = {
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
  };

  const elevator = createElevator($('scene'), {
    onPass: onFloorPass,
    onArrive: onFloorArrive,
  });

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
  function onFloorPass(floor) {
    $('floorNum').textContent = floorLabel(floor);
    Sfx.blip(floor);
    const tier = tierForFloor(floor);
    if (tier > state.tier) {
      state.tier = tier;
      applyTier(tier);
      showBanner(`Now entering: ${TIERS[tier].name}`);
      Sfx.fanfare();
    }
  }

  function onFloorArrive(floor) {
    $('floorNum').textContent = floorLabel(floor);
    $('indicator').setAttribute('aria-label', `Floor ${floorLabel(floor)}`);
    $('indicator').classList.remove('moving');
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

  function floatPoints(message) {
    const pop = el('div', 'float-pts', message);
    $('sceneFx').appendChild(pop);
    setTimeout(() => pop.remove(), 1200);
  }

  function award(floors) {
    if (floors <= 0) return;
    state.floor += floors;
    state.round.floors += floors;
    $('indicator').classList.add('moving');
    elevator.goTo(state.floor);
    floatPoints(`+${floors}`);
  }

  // ---------- music ----------
  function unlockAudio() {
    music.src = SILENT_WAV;
    const attempt = music.play();
    if (attempt) attempt.then(() => { if (music.src === SILENT_WAV) music.pause(); }).catch(() => {});
  }

  function playMusic() {
    music.loop = true;
    music.volume = Number($('volume').value);
    const attempt = music.play();
    if (!attempt) { beginTimer(); return; }
    attempt.then(() => {
      $('tapToPlay').hidden = true;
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
      state.rounds[state.index] = state.spares.shift();
      startRound(state.index);
    } else {
      setFeedback('Couldn’t load the music. Guess blind!', 'bad');
      beginTimer();
    }
  }

  function fadeOutMusic() {
    const start = music.volume;
    let step = 0;
    const fade = setInterval(() => {
      step++;
      music.volume = Math.max(0, start * (1 - step / 10));
      if (step >= 10) {
        clearInterval(fade);
        music.pause();
        music.volume = start;
      }
    }, 80);
  }

  // ---------- starting a ride ----------
  async function startGame() {
    Sfx.init();
    unlockAudio();
    $('startBtn').disabled = true;
    resetRide();
    showScreen('loading');
    try {
      const picked = await pickSongs(CONFIG.rounds + 1); // +1 spare
      if (!picked.length) throw new Error('No previews found');
      state.rounds = picked.slice(0, CONFIG.rounds);
      state.spares = picked.slice(CONFIG.rounds);
      startRound(0);
    } catch (err) {
      showScreen('title');
      $('bestLine').textContent = 'Couldn’t reach the song service. Check your internet connection and try again.';
    } finally {
      $('startBtn').disabled = false;
    }
  }

  function resetRide() {
    state.floor = 0;
    state.tier = 0;
    state.log = [];
    state.index = 0;
    elevator.reset();
    applyTier(0);
    $('floorNum').textContent = floorLabel(0);
    $('indicator').setAttribute('aria-label', 'Floor G');
  }

  // Find previews for `count` random songs, trying more if some are missing.
  async function pickSongs(count) {
    const pool = shuffle(SONGS);
    const picked = [];
    while (picked.length < count && pool.length) {
      const batch = pool.splice(0, count - picked.length);
      const found = await Promise.all(batch.map((song) =>
        ITunes.findPreview(song).then((preview) => (preview ? { song, preview } : null)).catch(() => null)));
      found.forEach((item) => { if (item) picked.push(item); });
      $('loadingDetail').textContent = `Found ${picked.length} of ${count} songs`;
    }
    return picked;
  }

  // ---------- a round ----------
  function startRound(index) {
    state.index = index;
    const { song, preview } = state.rounds[index];
    state.round = {
      song, preview,
      slots: buildSlots(song),
      revealed: new Set(),
      fresh: new Set(),     // just-found slots, for the flip animation
      yearUsed: false,
      yearGuess: null,
      yearFloors: 0,
      strikes: 0,
      floors: 0,
    };
    $('roundLabel').textContent = `Song ${index + 1}/${state.rounds.length}`;
    renderStrikes();
    renderBoard($('board'), state.round, false);
    setTimer(CONFIG.roundSeconds);
    $('timer').classList.remove('low');
    $('guessInput').value = '';
    $('guessInput').disabled = true;
    $('tapToPlay').hidden = true;
    setFeedback('Listen…', 'info');
    showScreen('round');
    music.src = preview.previewUrl;
    playMusic();
  }

  function beginTimer() {
    if (state.playing) return;
    state.playing = true;
    state.timeLeft = CONFIG.roundSeconds;
    state.lastTick = null;
    const input = $('guessInput');
    input.disabled = false;
    input.focus();
    if (!$('feedback').classList.contains('bad')) setFeedback('Type a guess and press Enter.', 'info');

    let last = performance.now();
    state.timer = setInterval(() => {
      const now = performance.now();
      state.timeLeft -= (now - last) / 1000;
      last = now;
      const left = Math.max(0, state.timeLeft);
      setTimer(left);
      if (left <= 5) {
        $('timer').classList.add('low');
        const second = Math.ceil(left);
        if (second > 0 && second !== state.lastTick) {
          state.lastTick = second;
          Sfx.tick();
        }
      }
      if (left <= 0) endRound('time');
    }, 100);
  }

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
    if (!guess) return;

    const round = state.round;
    const result = evaluateGuess(guess, round);
    const found = [];
    let gained = 0;
    round.fresh = new Set(result.hits);

    for (const id of result.hits) {
      const slot = round.slots.find((s) => s.id === id);
      round.revealed.add(id);
      gained += slot.floors;
      found.push(`${CATEGORY_NAMES[slot.cat]}: ${slot.display}`);
    }

    let yearNote = '';
    if (result.year) {
      round.yearUsed = true;
      round.yearGuess = result.year.guess;
      round.yearFloors = result.year.floors;
      round.fresh.add('year');
      gained += result.year.floors;
      const years = [round.song.year, ...(round.song.altYears || [])];
      const off = Math.min(...years.map((y) => Math.abs(y - result.year.guess)));
      if (result.year.floors === FLOORS.yearExact) yearNote = `Year: ${result.year.guess}, spot on!`;
      else if (result.year.floors > 0) yearNote = `Close! It's ${round.song.year} (you were ${off} off).`;
      else yearNote = `Not quite. It's ${round.song.year}.`;
    }

    award(gained);

    if (result.strike) {
      round.strikes++;
      renderStrikes();
      Sfx.buzz();
      input.classList.remove('shake');
      void input.offsetWidth; // restart the shake animation
      input.classList.add('shake');
    }

    // Tell the player what happened
    const pieces = [...found, yearNote].filter(Boolean);
    if (pieces.length) {
      const extra = result.strike ? ` …but part of that missed. Strike ${round.strikes}/${CONFIG.maxStrikes}` : '';
      const tone = gained > 0 ? (result.strike ? 'warn' : 'good') : 'bad';
      setFeedback(`${gained > 0 ? 'DING! ' : ''}${pieces.join(' · ')}${gained > 0 ? ` +${gained}F` : ''}${extra}`, tone);
    } else if (result.already) {
      setFeedback('You already got that one!', 'info');
    } else if (result.yearAlreadyUsed) {
      setFeedback('You only get one year guess per song.', 'info');
    } else if (result.popHint) {
      setFeedback('Everything here is pop! Try a sub-genre, like “synth-pop”.', 'info');
    } else if (result.strike) {
      setFeedback(`BZZT! “${guess}” isn’t on the board. Strike ${round.strikes}/${CONFIG.maxStrikes}`, 'bad');
    }

    renderBoard($('board'), round, false);

    const textSlots = round.slots.filter((s) => s.cat !== 'year');
    const boardCleared = textSlots.every((s) => round.revealed.has(s.id)) && round.yearUsed;
    if (round.strikes >= CONFIG.maxStrikes) endRound('strikes');
    else if (boardCleared) endRound(round.yearFloors === FLOORS.yearExact ? 'perfect' : 'cleared');
  }

  function endRound(reason) {
    if (!state.playing) return;
    state.playing = false;
    clearInterval(state.timer);
    $('guessInput').disabled = true;
    $('tapToPlay').hidden = true;
    const round = state.round;

    if (reason === 'perfect') {
      award(CONFIG.perfectBonus);
      setFeedback(`PERFECT! Every fact found. Bonus +${CONFIG.perfectBonus}F`, 'good');
      Sfx.fanfare();
    } else if (reason === 'cleared') {
      setFeedback('Board cleared! Doors closing…', 'good');
    } else if (reason === 'strikes') {
      setFeedback('Three strikes. The elevator jammed!', 'bad');
    } else if (reason === 'time') {
      setFeedback('Time’s up! Doors closing…', 'info');
    } else {
      setFeedback('Doors closing…', 'info');
    }

    const total = round.slots.length;
    const foundCount = round.revealed.size + (round.yearFloors > 0 ? 1 : 0);
    state.log.push({ song: round.song, floors: round.floors, found: foundCount, total });
    fadeOutMusic();
    setTimeout(showSummary, 1600);
  }

  // ---------- the board of facts ----------
  function renderStrikes() {
    const lights = $('strikes').children;
    for (let i = 0; i < lights.length; i++) lights[i].classList.toggle('on', i < state.round.strikes);
  }

  function renderBoard(container, round, revealAll) {
    container.textContent = '';
    for (const cat of CATEGORY_ORDER) {
      const slots = round.slots.filter((s) => s.cat === cat);
      if (!slots.length) continue;
      const row = el('div', 'row');
      const tiles = el('div', 'tiles');
      row.append(el('div', 'row-label', CATEGORY_NAMES[cat]), tiles);
      for (const slot of slots) tiles.appendChild(renderTile(slot, round, revealAll));
      container.appendChild(row);
    }
  }

  function renderTile(slot, round, revealAll) {
    const tile = el('div', 'tile');
    if (round.fresh.has(slot.id) && !revealAll) tile.classList.add('pop');

    if (slot.cat === 'year') {
      if (round.yearUsed) {
        const exact = round.yearFloors === FLOORS.yearExact;
        tile.classList.add(exact ? 'found' : round.yearFloors > 0 ? 'close' : 'wrong');
        tile.append(
          el('span', 'ans', exact ? slot.display : `${round.yearGuess} → ${slot.display}`),
          el('span', 'pts', `+${round.yearFloors}F`));
      } else if (revealAll) {
        tile.classList.add('missed');
        tile.append(el('span', 'ans', slot.display), el('span', 'pts', `${FLOORS.yearExact}F`));
      } else {
        tile.append(el('span', 'q', '????'), el('span', 'pts', `${FLOORS.yearExact}F · 1 try`));
      }
      return tile;
    }

    const found = round.revealed.has(slot.id);
    const roles = slot.roles ? ` (${slot.roles.join(', ')})` : '';
    if (found) {
      tile.classList.add('found');
      tile.append(el('span', 'ans', slot.display + (revealAll ? roles : '')), el('span', 'pts', `+${slot.floors}F`));
    } else if (revealAll) {
      tile.classList.add('missed');
      tile.append(el('span', 'ans', slot.display + roles), el('span', 'pts', `${slot.floors}F`));
    } else {
      tile.append(el('span', 'q', '???'), el('span', 'pts', `${slot.floors}F`));
    }
    return tile;
  }

  // ---------- between rounds ----------
  function showSummary() {
    const round = state.round;
    const art = $('sumArt');
    art.hidden = !round.preview.artwork;
    art.src = round.preview.artwork || '';
    art.alt = `${round.song.album} cover art`;
    $('sumTitle').textContent = round.song.title;
    $('sumArtist').textContent = artistLine(round.song);
    $('sumFloors').textContent = `+${round.floors} floors · now on floor ${floorLabel(state.floor)}`;
    renderBoard($('sumBoard'), round, true);
    const link = $('sumLink');
    link.hidden = !round.preview.link;
    link.href = round.preview.link || '#';
    const last = state.index + 1 >= state.rounds.length;
    $('nextBtn').textContent = last ? 'See where you landed ▶' : 'Next song ▶';
    showScreen('summary');
    $('nextBtn').focus();
  }

  function onNext() {
    if (state.index + 1 < state.rounds.length) startRound(state.index + 1);
    else showFinal();
  }

  // ---------- end of the ride ----------
  function showFinal() {
    const tier = tierForFloor(state.floor);
    $('finalFloor').textContent = state.floor > 0 ? `Floor ${state.floor}` : 'The ground floor';
    $('finalTier').textContent = TIERS[tier].name;
    $('finalBlurb').textContent = TIERS[tier].blurb;

    const list = $('finalRounds');
    list.textContent = '';
    for (const entry of state.log) {
      const item = el('li');
      item.append(
        el('span', 'fr-song', `${entry.song.title} · ${artistLine(entry.song)}`),
        el('span', 'fr-pts', `+${entry.floors}F (${entry.found}/${entry.total})`));
      list.appendChild(item);
    }

    const best = store.get('best', 0);
    if (state.floor > best) {
      store.set('best', state.floor);
      $('finalBest').textContent = best > 0 ? `New personal best! (old best: floor ${best})` : 'New personal best!';
    } else {
      $('finalBest').textContent = `Your best: floor ${best}`;
    }
    $('shareText').hidden = true;
    showScreen('final');
    Sfx.fanfare();
  }

  function shareText() {
    const tier = tierForFloor(state.floor);
    const climbs = state.log.map((entry) => `⬆${entry.floors}`).join(' ');
    const url = location.protocol.startsWith('http') ? `\n${location.href}` : '';
    return `UPBEAT 🛗 Floor ${floorLabel(state.floor)} · ${TIERS[tier].name}\n${climbs}${url}`;
  }

  async function onShare() {
    const message = shareText();
    const button = $('shareBtn');
    try {
      await navigator.clipboard.writeText(message);
      button.textContent = 'Copied!';
      setTimeout(() => { button.textContent = 'Share'; }, 1500);
    } catch (e) {
      const box = $('shareText');
      box.hidden = false;
      box.value = message;
      box.select();
    }
  }

  // ---------- settings ----------
  function setupSettings() {
    const volume = $('volume');
    volume.value = store.get('volume', 0.8);
    volume.addEventListener('input', () => {
      music.volume = Number(volume.value);
      store.set('volume', Number(volume.value));
    });

    const sfxButton = $('sfxBtn');
    const updateSfx = () => {
      const muted = Sfx.isMuted();
      sfxButton.textContent = muted ? 'SFX: Off' : 'SFX: On';
      sfxButton.setAttribute('aria-pressed', String(muted));
    };
    Sfx.setMuted(store.get('sfxMuted', false));
    updateSfx();
    sfxButton.addEventListener('click', () => {
      Sfx.init();
      Sfx.setMuted(!Sfx.isMuted());
      store.set('sfxMuted', Sfx.isMuted());
      updateSfx();
    });
  }

  // ---------- wire up the buttons ----------
  function init() {
    setupSettings();
    const best = store.get('best', 0);
    if (best > 0) $('bestLine').textContent = `Your best ride: floor ${best}`;

    $('startBtn').addEventListener('click', startGame);
    $('againBtn').addEventListener('click', startGame);
    $('guessForm').addEventListener('submit', onGuess);
    $('nextBtn').addEventListener('click', onNext);
    $('closeDoorsBtn').addEventListener('click', () => endRound('skip'));
    $('tapToPlay').addEventListener('click', playMusic);
    $('shareBtn').addEventListener('click', onShare);
    $('guessInput').addEventListener('animationend', (e) => e.target.classList.remove('shake'));
    music.addEventListener('error', () => {
      if (music.src && music.src !== SILENT_WAV) onAudioError();
    });
  }

  init();
})();
