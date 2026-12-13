/*
 * config.js — the knobs and dials of Upbeat.
 *
 * Want longer rounds, more songs, or different point values?
 * Change the numbers here. No other file needs to change.
 */

const CONFIG = {
  rounds: 5,          // songs per ride
  musicVolume: 0.5,   // default music volume (the slider, 0–1)
  effectsVolume: 0.7, // default sound-effects volume (0 = off); the mix itself is in mixer.js
  closeUpZoom: 2,   // during a song the building view zooms in on the car this much (a whole number: crisp pixels)
  residents: true,  // during a song, one or two people on the car's floor bob to the music (false: nobody about)
  readPause: 700,   // ms to read "Time's up!" (or cleared, or perfect) before the doors close; Close Doors closes at once
  shutPause: 500,   // ms the shut doors wait before the recap when a song banked nothing
  roundSeconds: 30,   // timer per song (iTunes previews are about 30 seconds long)
  paidConnections: 2, // how many connections per song earn floors
  store: 'US',        // which iTunes storefront to pull previews from
};

// How many floors each fact is worth, per song. Each kind pays once.
// The base facts make 4 + 6 + 3 + 2 + 8 + 3 + 5 + 12 + 12 = 55 floors. Songs with
// verified bonus data offer up to 5 more for another track from the album. Each song's own maximum is maxFloors() in match.js.
const FLOORS = {
  artist: 4,      // a main artist (naming one is enough)
  title: 6,       // the song's title
  genre: 3,       // its genre; broad ones like "pop" count
  country: 2,     // where the main artist is from (a band: where it formed)
  decade: 3,      // the one year guess lands in the right decade (2013 for a 2017 song)…
  yearExact: 8,   // …or is the exact year (one year guess per song; decades can't be guessed)
  album: 8,       // the album; for singles and title tracks, the record label
  connection: 12, // a featured artist, writer, producer, band member who played on
                  // the recording, a sample (its title or artist), a film/TV/game
                  // placement or the original performer of a cover: the first two pay
  trackHit: 2,    // another hit from the same album…
  trackDeep: 5,   // …or a deeper cut: 5 in all. Only your best album track counts
};

// The building gets nicer the higher you go.
// `from` is the first floor of each zone (landing exactly on it counts).
const TIERS = [
  { from: 0,   name: 'Condemned Lobby',  blurb: 'Flickering bulbs and rattling cables. Everyone starts here.' },
  { from: 10,  name: 'Walk-up Offices',  blurb: 'Beige walls and humming lights. You know your hits.' },
  { from: 25,  name: 'Grand Hotel',      blurb: 'Red carpet and brass buttons. A true fan.' },
  { from: 45,  name: 'Sky Tower',        blurb: 'Glass, chrome and clouds. You read the liner notes.' },
  { from: 70,  name: 'Penthouse Suites', blurb: 'Gold trim and city lights. Certified industry insider.' },
  { from: 100, name: 'Orbital Deck',     blurb: 'You rode the elevator into space. Pop royalty.' },
  { from: 150, name: 'Spirit Realm',     blurb: 'Past the stars, where every song lives forever. You have ascended.' },
];

// Seasons: decorations switched on between two dates (on the player's own clock).
//   key     – a short name, also used for the URL preview (?season=winter) and
//             for the receptionists' seasonal lines (SEASON_TALK in talk.js)
//   name    – what it's called
//   from/to – 'MM-DD', both days included; a season can run over New Year
//             (from after to), as the winter holidays do
//   turnsOn – what it switches on, any of:
//     'snow'   snow falling outside the windows (the zones with a view outside)
//     'lights' strings of coloured lights on the lobby's door frame and desk
//     'tree'   a small decorated tree in each lobby, styled per zone
//     'hats'   winter hats on the receptionists
//     'lines'  the receptionists' lines for the season (SEASON_TALK[key] in talk.js)
// The first season whose dates include today wins. To try one out on any day,
// add ?season=<key> to the address (?season=none: no season); ?time=morning,
// day, evening or night does the same for the time of day.
const SEASONS = [
  { key: 'winter', name: 'Winter holidays', from: '12-01', to: '01-01', turnsOn: ['snow', 'lights', 'tree', 'hats', 'lines'] },
];

// The time of day outside the windows, by the hour on the player's clock
// (each starts at its hour; night runs on past midnight). Day looks as the
// building always has.
const DAYTIMES = [
  { name: 'morning', from: 6 },    // a warm sunrise
  { name: 'day', from: 10 },
  { name: 'evening', from: 17 },   // sunset oranges
  { name: 'night', from: 20 },     // dark-blue sky, lit windows across the street
];

// Which zone (0–6) a floor belongs to.
function tierForFloor(floor) {
  let tier = 0;
  for (let i = 0; i < TIERS.length; i++) {
    if (floor >= TIERS[i].from) tier = i;
  }
  return tier;
}

// Elevators say "G" for the ground floor.
function floorLabel(floor) {
  return floor <= 0 ? 'G' : String(floor);
}

// Lets the Node.js tests in /tests load this file. Browsers ignore it.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CONFIG, FLOORS, TIERS, SEASONS, DAYTIMES, tierForFloor, floorLabel };
}
