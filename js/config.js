/*
 * config.js — the knobs and dials of Upbeat.
 *
 * Want longer rounds, more songs, or different point values?
 * Change the numbers here. No other file needs to change.
 */

const CONFIG = {
  rounds: 5,          // songs per ride
  roundSeconds: 30,   // timer per song (iTunes previews are about 30 seconds long)
  maxStrikes: 3,      // wrong guesses before the doors close
  perfectBonus: 5,    // extra floors for finding every fact on a song
  store: 'US',        // which iTunes storefront to pull previews from
};

// How many floors each kind of correct guess is worth.
// The deeper the knowledge, the higher you climb.
const FLOORS = {
  artist: 2,
  featured: 3,
  title: 4,
  album: 5,
  subgenre: 5,
  credit: 7,      // each songwriter or producer you name
  yearExact: 6,   // you only get ONE year guess per song
  yearOff1: 3,
  yearOff2: 1,
};

// The building gets nicer the higher you go.
// `from` is the first floor of each zone.
const TIERS = [
  { from: 0,   name: 'Condemned Lobby',  blurb: 'Flickering bulbs and rattling cables. Everyone starts here.' },
  { from: 10,  name: 'Walk-up Offices',  blurb: 'Beige walls and humming lights. You know your hits.' },
  { from: 30,  name: 'Grand Hotel',      blurb: 'Red carpet and brass buttons. A true fan.' },
  { from: 60,  name: 'Sky Tower',        blurb: 'Glass, chrome and clouds. You read the liner notes.' },
  { from: 100, name: 'Penthouse Suites', blurb: 'Gold trim and city lights. Certified industry insider.' },
  { from: 150, name: 'Orbital Deck',     blurb: 'You rode the elevator into space. Pop royalty.' },
  { from: 200, name: 'Spirit Realm',     blurb: 'Past the stars, where every song lives forever. You have ascended.' },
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
