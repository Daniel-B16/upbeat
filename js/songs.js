/*
 * songs.js — the song pool.
 *
 * Each ride picks 5 random songs from this list. Every field below is something
 * a player can guess. Add `aliases` for anything people commonly type
 * differently: nicknames, real names, other spellings.
 *
 *   title / titleAliases  – the song name
 *   artists               – main artist(s):        [{ name, aliases }]
 *   featured              – featured artist(s):    [{ name, aliases }]   (optional)
 *   album / albumAliases  – the album the song is on
 *   year / altYears       – year the single came out; altYears also count as exact
 *                           (handy when the single and the album came out in different years)
 *   subgenres             – any of these counts; the first one is shown on the board
 *   credits               – songwriters & producers: [{ name, roles, aliases }]
 *                           Credits that ARE the performer (e.g. Taylor Swift on a
 *                           Taylor Swift song) aren't guessable — you already got
 *                           points for naming the artist.
 *
 * Accuracy note: these facts were put together from memory and should be
 * double-checked against a reliable source (album credits, Apple Music or
 * Wikipedia) before Upbeat goes public. Spot an error? Fix it right here.
 */

const SONGS = [
  {
    id: 'blinding-lights',
    title: 'Blinding Lights',
    artists: [{ name: 'The Weeknd', aliases: ['Abel Tesfaye', 'Abel'] }],
    album: 'After Hours',
    year: 2019,
    subgenres: ['Synth-pop', 'Synthwave', 'New wave', 'Electropop'],
    credits: [
      { name: 'The Weeknd', roles: ['writer', 'producer'] },
      { name: 'Max Martin', roles: ['writer', 'producer'], aliases: ['Martin Sandberg'] },
      { name: 'Oscar Holter', roles: ['writer', 'producer'] },
      { name: 'Ahmad Balshe', roles: ['writer'], aliases: ['Belly'] },
      { name: 'Jason Quenneville', roles: ['writer'], aliases: ['DaHeala', 'Da Heala'] },
    ],
  },
  {
    id: 'bad-guy',
    title: 'bad guy',
    artists: [{ name: 'Billie Eilish', aliases: ['Billie', 'Eilish', "Billie Eilish O'Connell"] }],
    album: 'When We All Fall Asleep, Where Do We Go?',
    albumAliases: ['When We All Fall Asleep', 'WWAFAWDWG'],
    year: 2019,
    subgenres: ['Electropop', 'Dark pop', 'Trap-pop', 'Alt-pop', 'Electronic', 'Minimalist pop'],
    credits: [
      { name: 'Billie Eilish', roles: ['writer'] },
      { name: "Finneas O'Connell", roles: ['writer', 'producer'], aliases: ['Finneas'] },
    ],
  },
  {
    id: 'levitating',
    title: 'Levitating',
    artists: [{ name: 'Dua Lipa', aliases: ['Dua', 'Lipa'] }],
    album: 'Future Nostalgia',
    year: 2020,
    subgenres: ['Disco-pop', 'Nu-disco', 'Disco', 'Dance-pop', 'Funk-pop'],
    credits: [
      { name: 'Dua Lipa', roles: ['writer'] },
      { name: 'Clarence Coffee Jr.', roles: ['writer'], aliases: ['Clarence Coffee'] },
      { name: 'Sarah Hudson', roles: ['writer'] },
      { name: 'Stephen Kozmeniuk', roles: ['writer', 'producer'], aliases: ['Koz'] },
    ],
  },
  {
    id: 'shake-it-off',
    title: 'Shake It Off',
    artists: [{ name: 'Taylor Swift', aliases: ['Taylor', 'Swift', 'T-Swift', 'Tay'] }],
    album: '1989',
    albumAliases: ["1989 (Taylor's Version)"],
    year: 2014,
    subgenres: ['Dance-pop', 'Bubblegum pop', 'Electropop', 'Teen pop'],
    credits: [
      { name: 'Taylor Swift', roles: ['writer'] },
      { name: 'Max Martin', roles: ['writer', 'producer'], aliases: ['Martin Sandberg'] },
      { name: 'Shellback', roles: ['writer', 'producer'], aliases: ['Karl Johan Schuster', 'Johan Schuster'] },
    ],
  },
  {
    id: 'rolling-in-the-deep',
    title: 'Rolling in the Deep',
    artists: [{ name: 'Adele', aliases: ['Adele Adkins', 'Adkins'] }],
    album: '21',
    year: 2010,
    altYears: [2011],
    subgenres: ['Soul', 'Soul-pop', 'Blue-eyed soul', 'Blues', 'Gospel'],
    credits: [
      { name: 'Adele', roles: ['writer'] },
      { name: 'Paul Epworth', roles: ['writer', 'producer'] },
    ],
  },
  {
    id: 'bad-romance',
    title: 'Bad Romance',
    artists: [{ name: 'Lady Gaga', aliases: ['Gaga', 'Stefani Germanotta', 'Mother Monster'] }],
    album: 'The Fame Monster',
    year: 2009,
    subgenres: ['Electropop', 'Dance-pop', 'Synth-pop', 'Electro-house', 'House'],
    credits: [
      { name: 'Lady Gaga', roles: ['writer', 'producer'] },
      { name: 'RedOne', roles: ['writer', 'producer'], aliases: ['Nadir Khayat', 'Red One'] },
    ],
  },
  {
    id: 'toxic',
    title: 'Toxic',
    artists: [{ name: 'Britney Spears', aliases: ['Britney', 'Spears', 'Brit'] }],
    album: 'In the Zone',
    year: 2004,
    altYears: [2003],
    subgenres: ['Dance-pop', 'Electropop', 'Techno-pop', 'Synth-pop', 'Electro'],
    credits: [
      { name: 'Cathy Dennis', roles: ['writer'] },
      { name: 'Christian Karlsson', roles: ['writer', 'producer'], aliases: ['Bloodshy', 'Bloodshy & Avant'] },
      { name: 'Pontus Winnberg', roles: ['writer', 'producer'], aliases: ['Avant', 'Bloodshy & Avant'] },
      { name: 'Henrik Jonback', roles: ['writer'] },
    ],
  },
  {
    id: 'firework',
    title: 'Firework',
    artists: [{ name: 'Katy Perry', aliases: ['Katy', 'Perry', 'Katheryn Hudson', 'Katy Hudson'] }],
    album: 'Teenage Dream',
    year: 2010,
    subgenres: ['Dance-pop', 'Electropop', 'Europop', 'Power pop'],
    credits: [
      { name: 'Katy Perry', roles: ['writer'] },
      { name: 'Mikkel S. Eriksen', roles: ['writer', 'producer'], aliases: ['Stargate', 'Mikkel Eriksen'] },
      { name: 'Tor Erik Hermansen', roles: ['writer', 'producer'], aliases: ['Stargate', 'Tor Hermansen'] },
      { name: 'Sandy Vee', roles: ['writer', 'producer'], aliases: ['Sandy Wilhelm'] },
      { name: 'Ester Dean', roles: ['writer'] },
    ],
  },
  {
    id: 'watermelon-sugar',
    title: 'Watermelon Sugar',
    artists: [{ name: 'Harry Styles', aliases: ['Harry', 'Styles'] }],
    album: 'Fine Line',
    year: 2019,
    altYears: [2020],
    subgenres: ['Pop rock', 'Soft rock', 'Funk rock', 'Funk-pop', 'Power pop', 'Psychedelic pop'],
    credits: [
      { name: 'Harry Styles', roles: ['writer'] },
      { name: 'Mitch Rowland', roles: ['writer'] },
      { name: 'Tyler Johnson', roles: ['writer', 'producer'] },
      { name: 'Kid Harpoon', roles: ['writer', 'producer'], aliases: ['Thomas Hull', 'Tom Hull'] },
    ],
  },
  {
    id: 'drivers-license',
    title: 'drivers license',
    titleAliases: ["driver's license", 'drivers licence', "driver's licence"],
    artists: [{ name: 'Olivia Rodrigo', aliases: ['Olivia', 'Rodrigo', 'Liv'] }],
    album: 'SOUR',
    year: 2021,
    subgenres: ['Pop ballad', 'Power ballad', 'Piano ballad', 'Ballad', 'Bedroom pop', 'Indie pop', 'Alt-pop'],
    credits: [
      { name: 'Olivia Rodrigo', roles: ['writer'] },
      { name: 'Dan Nigro', roles: ['writer', 'producer'], aliases: ['Daniel Nigro'] },
    ],
  },
  {
    id: 'flowers',
    title: 'Flowers',
    artists: [{ name: 'Miley Cyrus', aliases: ['Miley', 'Cyrus', 'Destiny Hope Cyrus'] }],
    album: 'Endless Summer Vacation',
    year: 2023,
    subgenres: ['Disco-pop', 'Disco', 'Funk-pop', 'Nu-disco', 'Dance-pop', 'Soft rock'],
    credits: [
      { name: 'Miley Cyrus', roles: ['writer'] },
      { name: 'Gregory Aldae Hein', roles: ['writer'], aliases: ['Gregory Hein', 'Greg Hein'] },
      { name: 'Michael Pollack', roles: ['writer'], aliases: ['Mike Pollack'] },
      { name: 'Kid Harpoon', roles: ['producer'], aliases: ['Thomas Hull', 'Tom Hull'] },
      { name: 'Tyler Johnson', roles: ['producer'] },
    ],
  },
  {
    id: 'espresso',
    title: 'Espresso',
    artists: [{ name: 'Sabrina Carpenter', aliases: ['Sabrina', 'Carpenter'] }],
    album: "Short n' Sweet",
    albumAliases: ['Short and Sweet'],
    year: 2024,
    subgenres: ['Synth-funk', 'Disco-pop', 'Dance-pop', 'Funk-pop', 'Nu-disco', 'Funk'],
    credits: [
      { name: 'Sabrina Carpenter', roles: ['writer'] },
      { name: 'Amy Allen', roles: ['writer'] },
      { name: 'Steph Jones', roles: ['writer'] },
      { name: 'Julian Bunetta', roles: ['writer', 'producer'] },
    ],
  },
  {
    id: 'call-me-maybe',
    title: 'Call Me Maybe',
    artists: [{ name: 'Carly Rae Jepsen', aliases: ['Carly Rae', 'Carly', 'Jepsen', 'CRJ'] }],
    album: 'Kiss',
    albumAliases: ['Curiosity'],
    year: 2011,
    altYears: [2012],
    subgenres: ['Bubblegum pop', 'Dance-pop', 'Teen pop', 'Electropop', 'Synth-pop'],
    credits: [
      { name: 'Carly Rae Jepsen', roles: ['writer'] },
      { name: 'Tavish Crowe', roles: ['writer'] },
      { name: 'Josh Ramsay', roles: ['writer', 'producer'], aliases: ['Joshua Ramsay'] },
    ],
  },
  {
    id: 'single-ladies',
    title: 'Single Ladies (Put a Ring on It)',
    titleAliases: ['Put a Ring on It'],
    artists: [{ name: 'Beyoncé', aliases: ['Beyonce Knowles', 'Queen Bey', 'Bey', 'Knowles'] }],
    album: 'I Am... Sasha Fierce',
    albumAliases: ['Sasha Fierce', 'I Am Sasha Fierce'],
    year: 2008,
    subgenres: ['Dance-pop', 'R&B', 'RnB', 'Contemporary R&B', 'Bounce'],
    credits: [
      { name: 'Beyoncé', roles: ['writer', 'producer'] },
      { name: 'Tricky Stewart', roles: ['writer', 'producer'], aliases: ['Christopher Stewart'] },
      { name: 'The-Dream', roles: ['writer', 'producer'], aliases: ['Terius Nash', 'The Dream'] },
      { name: 'Kuk Harrell', roles: ['writer'], aliases: ['Thaddis Harrell'] },
    ],
  },
  {
    id: 'umbrella',
    title: 'Umbrella',
    artists: [{ name: 'Rihanna', aliases: ['RiRi', 'Robyn Fenty', 'Robyn Rihanna Fenty', 'Fenty'] }],
    featured: [{ name: 'Jay-Z', aliases: ['Jay Z', 'Hov', 'Hova', 'Shawn Carter'] }],
    album: 'Good Girl Gone Bad',
    year: 2007,
    subgenres: ['R&B', 'RnB', 'Dance-pop', 'Pop rock', 'Contemporary R&B'],
    credits: [
      { name: 'The-Dream', roles: ['writer'], aliases: ['Terius Nash', 'The Dream'] },
      { name: 'Tricky Stewart', roles: ['writer', 'producer'], aliases: ['Christopher Stewart'] },
      { name: 'Kuk Harrell', roles: ['writer', 'producer'], aliases: ['Thaddis Harrell'] },
      { name: 'Jay-Z', roles: ['writer'] },
    ],
  },
  {
    id: 'dancing-queen',
    title: 'Dancing Queen',
    artists: [{ name: 'ABBA' }],
    album: 'Arrival',
    year: 1976,
    subgenres: ['Disco', 'Europop', 'Euro disco', 'Dance-pop', 'Schlager'],
    credits: [
      { name: 'Benny Andersson', roles: ['writer', 'producer'], aliases: ['Benny'] },
      { name: 'Björn Ulvaeus', roles: ['writer', 'producer'], aliases: ['Bjorn'] },
      { name: 'Stig Anderson', roles: ['writer'], aliases: ['Stikkan Anderson'] },
    ],
  },
  {
    id: 'billie-jean',
    title: 'Billie Jean',
    artists: [{ name: 'Michael Jackson', aliases: ['MJ', 'Jackson', 'King of Pop'] }],
    album: 'Thriller',
    year: 1983,
    altYears: [1982],
    subgenres: ['Post-disco', 'Dance-pop', 'Funk', 'R&B', 'RnB', 'Boogie', 'Disco'],
    credits: [
      { name: 'Michael Jackson', roles: ['writer', 'producer'] },
      { name: 'Quincy Jones', roles: ['producer'] },
    ],
  },
  {
    id: 'baby-one-more-time',
    title: '...Baby One More Time',
    artists: [{ name: 'Britney Spears', aliases: ['Britney', 'Spears', 'Brit'] }],
    album: '...Baby One More Time',
    year: 1998,
    altYears: [1999],
    subgenres: ['Teen pop', 'Dance-pop', 'Bubblegum pop', 'Pop rock'],
    credits: [
      { name: 'Max Martin', roles: ['writer', 'producer'], aliases: ['Martin Sandberg'] },
      { name: 'Rami Yacoub', roles: ['producer'], aliases: ['Rami'] },
    ],
  },
  {
    id: 'i-want-it-that-way',
    title: 'I Want It That Way',
    artists: [{ name: 'Backstreet Boys', aliases: ['BSB', 'Backstreet'] }],
    album: 'Millennium',
    year: 1999,
    subgenres: ['Teen pop', 'Pop ballad', 'Power ballad', 'Soft rock', 'Pop rock'],
    credits: [
      { name: 'Max Martin', roles: ['writer', 'producer'], aliases: ['Martin Sandberg'] },
      { name: 'Andreas Carlsson', roles: ['writer'] },
      { name: 'Kristian Lundin', roles: ['producer'] },
    ],
  },
  {
    id: 'anti-hero',
    title: 'Anti-Hero',
    artists: [{ name: 'Taylor Swift', aliases: ['Taylor', 'Swift', 'T-Swift', 'Tay'] }],
    album: 'Midnights',
    year: 2022,
    subgenres: ['Synth-pop', 'Electropop', 'Indie pop', 'Pop rock', 'Dream pop'],
    credits: [
      { name: 'Taylor Swift', roles: ['writer', 'producer'] },
      { name: 'Jack Antonoff', roles: ['writer', 'producer'] },
    ],
  },
  {
    id: 'as-it-was',
    title: 'As It Was',
    artists: [{ name: 'Harry Styles', aliases: ['Harry', 'Styles'] }],
    album: "Harry's House",
    year: 2022,
    subgenres: ['Synth-pop', 'New wave', 'Synth-rock', 'Indie pop', 'Electropop'],
    credits: [
      { name: 'Harry Styles', roles: ['writer'] },
      { name: 'Tyler Johnson', roles: ['writer', 'producer'] },
      { name: 'Kid Harpoon', roles: ['writer', 'producer'], aliases: ['Thomas Hull', 'Tom Hull'] },
    ],
  },
  {
    id: 'uptown-funk',
    title: 'Uptown Funk',
    artists: [{ name: 'Mark Ronson', aliases: ['Ronson'] }],
    featured: [{ name: 'Bruno Mars', aliases: ['Bruno', 'Peter Hernandez', 'Peter Gene Hernandez'] }],
    album: 'Uptown Special',
    year: 2014,
    altYears: [2015],
    subgenres: ['Funk', 'Funk-pop', 'Minneapolis sound', 'Boogie', 'Disco', 'Electro-funk', 'Soul'],
    credits: [
      { name: 'Mark Ronson', roles: ['writer', 'producer'] },
      { name: 'Bruno Mars', roles: ['writer', 'producer'] },
      { name: 'Philip Lawrence', roles: ['writer'], aliases: ['Phil Lawrence'] },
      { name: 'Jeff Bhasker', roles: ['writer', 'producer'] },
    ],
  },
  {
    id: 'someone-like-you',
    title: 'Someone Like You',
    artists: [{ name: 'Adele', aliases: ['Adele Adkins', 'Adkins'] }],
    album: '21',
    year: 2011,
    subgenres: ['Soul', 'Piano ballad', 'Pop ballad', 'Ballad', 'Soul-pop'],
    credits: [
      { name: 'Adele', roles: ['writer', 'producer'] },
      { name: 'Dan Wilson', roles: ['writer', 'producer'] },
    ],
  },
  {
    id: 'poker-face',
    title: 'Poker Face',
    artists: [{ name: 'Lady Gaga', aliases: ['Gaga', 'Stefani Germanotta', 'Mother Monster'] }],
    album: 'The Fame',
    year: 2008,
    subgenres: ['Electropop', 'Synth-pop', 'Dance-pop', 'Electro', 'Europop'],
    credits: [
      { name: 'Lady Gaga', roles: ['writer'] },
      { name: 'RedOne', roles: ['writer', 'producer'], aliases: ['Nadir Khayat', 'Red One'] },
    ],
  },
  {
    id: 'dynamite',
    title: 'Dynamite',
    artists: [{ name: 'BTS', aliases: ['Bangtan Boys', 'Bangtan', 'Bangtan Sonyeondan'] }],
    album: 'BE',
    albumAliases: ['BE (Deluxe Edition)'],
    year: 2020,
    subgenres: ['Disco-pop', 'Disco', 'Funk-pop', 'Nu-disco', 'K-pop', 'Dance-pop'],
    credits: [
      { name: 'David Stewart', roles: ['writer', 'producer'] },
      { name: 'Jessica Agombar', roles: ['writer', 'producer'] },
    ],
  },
  {
    id: 'roar',
    title: 'Roar',
    artists: [{ name: 'Katy Perry', aliases: ['Katy', 'Perry', 'Katheryn Hudson', 'Katy Hudson'] }],
    album: 'Prism',
    year: 2013,
    subgenres: ['Power pop', 'Pop rock', 'Dance-pop'],
    credits: [
      { name: 'Katy Perry', roles: ['writer'] },
      { name: 'Dr. Luke', roles: ['writer', 'producer'], aliases: ['Lukasz Gottwald', 'Doctor Luke'] },
      { name: 'Max Martin', roles: ['writer', 'producer'], aliases: ['Martin Sandberg'] },
      { name: 'Bonnie McKee', roles: ['writer'] },
      { name: 'Cirkut', roles: ['writer', 'producer'], aliases: ['Henry Walter'] },
    ],
  },
  {
    id: 'halo',
    title: 'Halo',
    artists: [{ name: 'Beyoncé', aliases: ['Beyonce Knowles', 'Queen Bey', 'Bey', 'Knowles'] }],
    album: 'I Am... Sasha Fierce',
    albumAliases: ['Sasha Fierce', 'I Am Sasha Fierce'],
    year: 2009,
    altYears: [2008],
    subgenres: ['Pop ballad', 'Power ballad', 'R&B', 'RnB', 'Soul', 'Ballad'],
    credits: [
      { name: 'Beyoncé', roles: ['writer', 'producer'] },
      { name: 'Ryan Tedder', roles: ['writer', 'producer'] },
      { name: 'Evan Bogart', roles: ['writer'] },
    ],
  },
  {
    id: 'since-u-been-gone',
    title: 'Since U Been Gone',
    titleAliases: ['Since You Been Gone', "Since You've Been Gone"],
    artists: [{ name: 'Kelly Clarkson', aliases: ['Kelly', 'Clarkson'] }],
    album: 'Breakaway',
    year: 2004,
    subgenres: ['Pop rock', 'Power pop', 'Pop punk', 'Alternative rock', 'Rock'],
    credits: [
      { name: 'Max Martin', roles: ['writer', 'producer'], aliases: ['Martin Sandberg'] },
      { name: 'Dr. Luke', roles: ['writer', 'producer'], aliases: ['Lukasz Gottwald', 'Doctor Luke'] },
    ],
  },
  {
    id: 'sorry',
    title: 'Sorry',
    artists: [{ name: 'Justin Bieber', aliases: ['Bieber', 'Justin', 'Biebs', 'JB'] }],
    album: 'Purpose',
    year: 2015,
    subgenres: ['Tropical house', 'Dancehall', 'Dancehall-pop', 'EDM', 'Electropop', 'Moombahton'],
    credits: [
      { name: 'Justin Bieber', roles: ['writer'] },
      { name: 'Julia Michaels', roles: ['writer'] },
      { name: 'Justin Tranter', roles: ['writer'] },
      { name: 'BloodPop', roles: ['writer', 'producer'], aliases: ['Michael Tucker', 'Blood', 'Blood Pop'] },
      { name: 'Skrillex', roles: ['writer', 'producer'], aliases: ['Sonny Moore'] },
    ],
  },
  {
    id: 'thank-u-next',
    title: 'thank u, next',
    titleAliases: ['Thank You Next'],
    artists: [{ name: 'Ariana Grande', aliases: ['Ariana', 'Ari', 'Grande'] }],
    album: 'thank u, next',
    year: 2018,
    altYears: [2019],
    subgenres: ['R&B', 'RnB', 'Pop R&B', 'Contemporary R&B', 'Trap-pop'],
    credits: [
      { name: 'Ariana Grande', roles: ['writer'] },
      { name: 'Victoria Monét', roles: ['writer'] },
      { name: 'Tayla Parx', roles: ['writer'], aliases: ['Taylor Parks'] },
      { name: 'Tommy Brown', roles: ['writer', 'producer'], aliases: ['TBHits'] },
      { name: 'Charles Anderson', roles: ['writer', 'producer'], aliases: ['Social House', 'Scootie'] },
      { name: 'Michael Foster', roles: ['writer', 'producer'], aliases: ['Social House', 'Mikey Foster'] },
    ],
  },
];

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { SONGS };
}
