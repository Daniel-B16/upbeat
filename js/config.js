/*
 * config.js — the knobs and dials of Upbeat.
 *
 * Want longer rounds, more songs, or different point values?
 * Change the numbers here. No other file needs to change.
 */

const CONFIG = {
  rounds: 5,          // songs per ride
  roundSeconds: 30,   // timer per song (iTunes previews are about 30 seconds long)
  paidConnections: 2, // how many connections per song earn floors
  store: 'US',        // which iTunes storefront to pull previews from
};

// How many floors each fact is worth, per song. Each kind pays once.
// The base facts make 4 + 6 + 3 + 2 + 8 + 3 + 5 + 12 + 12 = 55 floors. Songs with
// verified bonus data offer up to 10 more: 5 for listening, 5 for another
// track from the album. Each song's own maximum is maxFloors() in match.js.
const FLOORS = {
  artist: 4,      // a main artist (naming one is enough)
  title: 6,       // the song's title
  genre: 3,       // its genre; broad ones like "pop" count
  country: 2,     // where the main artist is from (a band: where it formed)
  decade: 3,      // the right decade ("the 2010s"), one try per song…
  yearExact: 8,   // …or the exact year: 8 in all, so 5 more after the decade (one try per song)
  yearOff2: 1,    // a year guess two off (one off, or the right decade, earns the decade's 3)
  album: 8,       // the album; for singles and title tracks, the record label
  connection: 12, // a featured artist, writer, producer, band member or lead vocalist on
                  // the recording, a sample (its title or artist), a film/TV/game
                  // placement or the original performer of a cover: the first two pay
  listen: 5,      // something you can hear in the clip: a signature sound (a sax riff,
                  // whistling…) or a second language. One reward, whichever you name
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
  module.exports = { CONFIG, FLOORS, TIERS, tierForFloor, floorLabel };
}
