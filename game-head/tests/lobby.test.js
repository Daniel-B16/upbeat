/*
 * Tests for the lobby (js/lobby.js and index.html): how big the lobby picture
 * is drawn for the room the page leaves it, and that the opening screen
 * keeps its exact copy and controls.
 * Run them with:   node tests/lobby.test.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chooseLobbyFit, LOBBY_ABOVE_DOORS } = require('../js/lobby.js');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (err) { failed++; console.log(`✗ ${name}\n    ${err.message}`); }
}

const WIDTHS = [320, 360, 375, 414, 768, 800, 1024, 1280, 1440, 1920];
const ROOMS = [100, 120, 150, 190, 230, 270, 320, 380, 440, 500];

test('a roomy desktop gets the chunkiest pixels, the tallest doors and the zone sign', () => {
  assert.deepEqual(chooseLobbyFit(400, 1440), { scale: 4, doorH: 56, sign: true });
  assert.deepEqual(chooseLobbyFit(500, 1920), { scale: 4, doorH: 56, sign: true });
});

test('phones never get the biggest pixels, and the narrowest keep the whole desk in view', () => {
  for (const room of ROOMS) {
    for (const width of [360, 375, 414]) assert.ok(chooseLobbyFit(room, width).scale <= 3, `${width}x${room}`);
    assert.equal(chooseLobbyFit(room, 320).scale, 2, `320x${room}`);
  }
});

test('whatever the room, the elevator and its signs fit inside it', () => {
  for (const width of WIDTHS) {
    for (const room of ROOMS.filter((r) => r >= 120)) {
      const { scale, doorH, sign } = chooseLobbyFit(room, width);
      const above = sign ? LOBBY_ABOVE_DOORS.sign : LOBBY_ABOVE_DOORS.display;
      assert.ok((doorH + above) * scale <= room, `${width}x${room}: ${doorH}+${above} game px at ${scale}x is taller than the room`);
      assert.ok(doorH >= 20 && doorH <= 56, `${width}x${room}: door height ${doorH}`);
      assert.ok([2, 3, 4].includes(scale));
    }
  }
});

test('more room never makes the doors noticeably shorter (a few pixels, when the zone sign fits back in)', () => {
  for (const width of WIDTHS) {
    let last = 0;
    for (const room of [120, 150, 190, 230, 270, 320, 380, 440]) {
      const { scale, doorH } = chooseLobbyFit(room, width);
      assert.ok(doorH * scale >= last - 15, `${width}: room ${room} gave ${doorH * scale}px doors after ${last}px`);
      last = doorH * scale;
    }
  }
});

test('the zone plaque stays whenever the doors can still be a decent size (a short laptop, a phone)', () => {
  for (const [room, width] of [[219, 1288], [248, 1366], [257, 375], [226, 360], [245, 944]]) {
    const fit = chooseLobbyFit(room, width);
    assert.equal(fit.sign, true, `${width}: room ${room}`);
    assert.ok(fit.doorH * fit.scale >= 100, `${width}: room ${room} gave ${fit.doorH * fit.scale}px doors`);
  }
});

test('a really tight room still gets a usable elevator (the zone sign is the first thing to go)', () => {
  const tight = chooseLobbyFit(100, 1366);
  assert.equal(tight.sign, false);
  assert.ok(tight.doorH * tight.scale >= 60);
  const tiny = chooseLobbyFit(60, 375); // nothing fits well: still returns something drawable
  assert.ok(tiny.doorH >= 20 && tiny.scale === 2 && !tiny.sign);
});

// ---------- the opening screen's copy and controls ----------
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const text = (fragment) => fragment.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const idOf = (id) => {
  const m = html.match(new RegExp(`<([a-z0-9]+)[^>]*\\bid="${id}"[^>]*>([\\s\\S]*?)</\\1>`));
  return m ? text(m[2]) : null;
};

test('the line under the sign says exactly the agreed words, once', () => {
  assert.equal(idOf('lobbyPitch'), 'Listen to five songs. Type what you know to climb higher.');
  const outsideHow = html.slice(0, html.indexOf('id="howModal"')) + html.slice(html.indexOf('<!-- crossorigin:'));
  assert.equal(outsideHow.split('Type what you know to climb higher').length - 1, 1);
});

test('the sign holds only the wordmark: the instruction is outside it', () => {
  const header = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
  assert.ok(!header.includes('lobbyPitch'));
});

test('the old opening paragraph and scoring table are gone from the lobby', () => {
  assert.ok(!html.includes('points-table'));
  assert.ok(!html.includes('A hit song plays for 30 seconds'));
  assert.ok(!html.includes('data-rider'));
});

test('the lobby has Daily (primary), Unlimited, How to Play and one Settings button, and no stats or status lines', () => {
  assert.equal(idOf('dailyLabel'), 'Play Daily Ride');
  for (const gone of ['dailyStatus', 'dailyNext', 'bestLine', 'howRecord', 'lobbyStats']) assert.ok(!html.includes(`id="${gone}"`), gone);
  assert.ok(!html.includes('rider-btn'), 'no floating Change rider sign');
  assert.equal(idOf('unlimitedBtn'), 'Unlimited Ride');
  assert.equal(idOf('howBtn'), 'How to Play');
  assert.equal(idOf('settingsBtn'), 'Settings');
  assert.match(html, /id="howModal" role="dialog" aria-modal="true" aria-labelledby="howTitle" hidden/);
});

test('Settings is a dialog holding Change rider, Music volume and Sound effects; the footer keeps the iTunes credit', () => {
  assert.match(html, /id="settingsModal" role="dialog" aria-modal="true" aria-labelledby="settingsTitle" hidden/);
  const modal = html.slice(html.indexOf('id="settingsModal"'));
  assert.ok(modal.includes('id="riderBtn"') && idOf('riderBtn') === 'Change rider', 'Change rider is in Settings');
  assert.ok(modal.indexOf('id="riderBtn"') < modal.indexOf('id="settingsAudio"'), 'rider row comes before the sound controls');
  assert.ok(!html.slice(0, html.indexOf('id="settingsModal"')).includes('id="riderBtn"'), 'and not anywhere in the lobby above it');
  assert.equal(idOf('settingsClose'), 'Close');
  // the sound controls are one set (moved into Settings in the lobby): long labels for Settings, short ones in a ride
  assert.equal(html.split('id="volume"').length - 1, 1);
  assert.equal(html.split('id="sfxVolume"').length - 1, 1);
  assert.equal(html.split('id="sfxBtn"').length - 1, 0, 'the old On/Off button is gone');
  assert.equal(idOf('musicCtl'), 'Music Music volume');
  assert.match(idOf('sfxCtl'), /^Effects Sound effects/);
  assert.match(html, /id="volume" min="0" max="1" step="0.05" value="0.5"/, 'music slider defaults to 50%');
  assert.match(html, /id="sfxVolume" min="0" max="1" step="0.05" value="0.7"/, 'effects slider defaults to 70%');
  assert.match(html, /<p class="small muted credit-line">Song previews provided courtesy of iTunes\.<\/p>/);
});

test('How to Play opens with the short instructions, then Floor rewards collapsed', () => {
  const how = html.slice(html.indexOf('id="howModal"'), html.indexOf('<!-- crossorigin:'));
  const quick = text(how.slice(how.indexOf('class="how-quick"'), how.indexOf('<button class="btn btn-big how-got"')).replace(/^[^>]*>/, ''));
  assert.equal(quick, 'Listen to five songs. You have 30 seconds per song to type what you know and climb floors. '
    + 'Know the artist? Type their name and submit. Then try another fact about the same song, like its title, genre, or even a movie it appeared in. '
    + 'You get one year guess per song.');
  assert.match(how, />Got it</);
  assert.match(how, /<details class="how-more" id="howMore">\s*<summary>Floor rewards<\/summary>/, 'collapsed: no open attribute');
  assert.ok(!/Recognize the artist/.test(how), 'the old highlighted example is gone');
});

test('the receptionist\'s speech bubble, and a polite live region that reads it out', () => {
  assert.match(html, /<div class="desk-bubble" id="deskBubble" aria-hidden="true" hidden><p class="desk-bubble-text" id="deskBubbleText"><\/p><\/div>/);
  assert.match(html, /<p class="sr-only" id="deskSays" role="status" aria-live="polite"><\/p>/);
  const order = ['js/avatar.js', 'js/elevator.js', 'js/receptionist.js', 'js/talk.js', 'js/lobby.js', 'js/game.js'].map((src) => html.indexOf(`src="${src}"`));
  assert.ok(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])), `scripts in order: ${order}`);
});

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
