/*
 * songs.js — the song pool.
 *
 * Each ride picks 5 random songs from this list. Every field below is something
 * a player can guess. Add `aliases` for anything people commonly type
 * differently: nicknames, real names, other spellings.
 *
 *   itunesId              – the song's ID in Apple's catalogue, used to fetch its
 *                           30-second preview (find one by looking the song up on
 *                           music.apple.com: it's the number at the end of the link)
 *   title / titleAliases  – the song name
 *   artists               – main artist(s):        [{ name, aliases }]
 *   featured              – featured artist(s):    [{ name, aliases }]   (optional)
 *   album / albumAliases  – the album the song is on
 *   year / altYears       – year the single came out; altYears also count as exact
 *                           (handy when the single and the album came out in different years)
 *   genres                – any of these counts, and so do the broad genres they
 *                           belong to ("Dance-pop" also accepts "Pop"; see match.js).
 *                           The first one is shown on the board.
 *   credits               – songwriters & producers: [{ name, roles, aliases }]
 *                           Credits that ARE the performer (e.g. Taylor Swift on a
 *                           Taylor Swift song) aren't guessable — you already got
 *                           points for naming the artist.
 *   country               – where the main artist is from (a band: where it formed;
 *                           a solo act: where they come from). The first is shown.
 *   label                 – record labels. Guessable instead of the album when the
 *                           album shares the song's or the artist's name.
 *   links                 – more connections: [{ kind, name, by, aliases }], kind is
 *                           film, tv, game, sample or original (the first singer of
 *                           a cover). With the credits and featured artists, every
 *                           song needs at least two connections to be worth 45 floors.
 *
 * These 30 songs were written by hand. The other 1,000 live in
 * songs-charts.js, which is generated from Billboard's year-end charts and
 * Wikipedia (see tools/README.md).
 *
 * Accuracy note: the facts below were put together from memory, then
 * checked against Wikipedia in November 2026 (years, albums and main credits
 * match; a few minor co-writers are left out). Countries, labels and links
 * come from Wikipedia and Wikidata; the placements were checked against
 * news coverage. Spot an error? Fix it right here.
 */

const SONGS = [
  {
    id: 'blinding-lights',
    itunesId: 1499378607,
    title: 'Blinding Lights',
    artists: [{ name: 'The Weeknd', aliases: ['Abel Tesfaye', 'Abel'] }],
    album: 'After Hours',
    year: 2019,
    genres: ['Synth-pop', 'Synthwave', 'New wave', 'Electropop'],
    country: ['Canada'],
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
    itunesId: 1450695739,
    title: 'bad guy',
    artists: [{ name: 'Billie Eilish', aliases: ['Billie', 'Eilish', "Billie Eilish O'Connell"] }],
    album: 'When We All Fall Asleep, Where Do We Go?',
    albumAliases: ['When We All Fall Asleep', 'WWAFAWDWG'],
    year: 2019,
    genres: ['Electropop', 'Dark pop', 'Trap-pop', 'Alt-pop', 'Electronic', 'Minimalist pop'],
    country: ['United States'],
    links: [{ kind: 'film', name: 'Brightburn' }],
    credits: [
      { name: 'Billie Eilish', roles: ['writer'] },
      { name: "Finneas O'Connell", roles: ['writer', 'producer'], aliases: ['Finneas'] },
    ],
  },
  {
    id: 'levitating',
    itunesId: 1551179407,
    title: 'Levitating',
    artists: [{ name: 'Dua Lipa', aliases: ['Dua', 'Lipa'] }],
    album: 'Future Nostalgia',
    year: 2020,
    genres: ['Disco-pop', 'Nu-disco', 'Disco', 'Dance-pop', 'Funk-pop'],
    country: ['United Kingdom', 'Albania', 'Kosovo'],
    credits: [
      { name: 'Dua Lipa', roles: ['writer'] },
      { name: 'Clarence Coffee Jr.', roles: ['writer'], aliases: ['Clarence Coffee'] },
      { name: 'Sarah Hudson', roles: ['writer'] },
      { name: 'Stephen Kozmeniuk', roles: ['writer', 'producer'], aliases: ['Koz'] },
    ],
  },
  {
    id: 'shake-it-off',
    itunesId: 1440936016,
    title: 'Shake It Off',
    artists: [{ name: 'Taylor Swift', aliases: ['Taylor', 'Swift', 'T-Swift', 'Tay'] }],
    album: '1989',
    albumAliases: ["1989 (Taylor's Version)"],
    year: 2014,
    genres: ['Dance-pop', 'Bubblegum pop', 'Electropop', 'Teen pop'],
    country: ['United States'],
    credits: [
      { name: 'Taylor Swift', roles: ['writer'] },
      { name: 'Max Martin', roles: ['writer', 'producer'], aliases: ['Martin Sandberg'] },
      { name: 'Shellback', roles: ['writer', 'producer'], aliases: ['Karl Johan Schuster', 'Johan Schuster'] },
    ],
  },
  {
    id: 'rolling-in-the-deep',
    itunesId: 1544491233,
    title: 'Rolling in the Deep',
    artists: [{ name: 'Adele', aliases: ['Adele Adkins', 'Adkins'] }],
    album: '21',
    year: 2010,
    altYears: [2011],
    genres: ['Soul', 'Soul-pop', 'Blue-eyed soul', 'Blues', 'Gospel'],
    country: ['United Kingdom'],
    links: [{ kind: 'film', name: 'I Am Number Four' }],
    credits: [
      { name: 'Adele', roles: ['writer'] },
      { name: 'Paul Epworth', roles: ['writer', 'producer'] },
    ],
  },
  {
    id: 'bad-romance',
    itunesId: 1476095084,
    title: 'Bad Romance',
    artists: [{ name: 'Lady Gaga', aliases: ['Gaga', 'Stefani Germanotta', 'Mother Monster'] }],
    album: 'The Fame Monster',
    year: 2009,
    genres: ['Electropop', 'Dance-pop', 'Synth-pop', 'Electro-house', 'House'],
    country: ['United States'],
    links: [{ kind: 'game', name: 'Just Dance 2015', aliases: ['Just Dance'] }],
    credits: [
      { name: 'Lady Gaga', roles: ['writer', 'producer'] },
      { name: 'RedOne', roles: ['writer', 'producer'], aliases: ['Nadir Khayat', 'Red One'] },
    ],
  },
  {
    id: 'toxic',
    itunesId: 251948354,
    title: 'Toxic',
    artists: [{ name: 'Britney Spears', aliases: ['Britney', 'Spears', 'Brit'] }],
    album: 'In the Zone',
    year: 2004,
    altYears: [2003],
    genres: ['Dance-pop', 'Electropop', 'Techno-pop', 'Synth-pop', 'Electro'],
    country: ['United States'],
    links: [{ kind: 'sample', name: 'Tere Mere Beech Mein', by: 'Laxmikant–Pyarelal', aliases: ['Laxmikant Pyarelal'] }],
    credits: [
      { name: 'Cathy Dennis', roles: ['writer'] },
      { name: 'Christian Karlsson', roles: ['writer', 'producer'], aliases: ['Bloodshy', 'Bloodshy & Avant'] },
      { name: 'Pontus Winnberg', roles: ['writer', 'producer'], aliases: ['Avant', 'Bloodshy & Avant'] },
      { name: 'Henrik Jonback', roles: ['writer'] },
    ],
  },
  {
    id: 'firework',
    itunesId: 716192625,
    title: 'Firework',
    artists: [{ name: 'Katy Perry', aliases: ['Katy', 'Perry', 'Katheryn Hudson', 'Katy Hudson'] }],
    album: 'Teenage Dream',
    year: 2010,
    genres: ['Dance-pop', 'Electropop', 'Europop', 'Power pop'],
    country: ['United States'],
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
    itunesId: 1485802967,
    title: 'Watermelon Sugar',
    artists: [{ name: 'Harry Styles', aliases: ['Harry', 'Styles'] }],
    album: 'Fine Line',
    year: 2019,
    altYears: [2020],
    genres: ['Pop rock', 'Soft rock', 'Funk rock', 'Funk-pop', 'Power pop', 'Psychedelic pop'],
    country: ['United Kingdom'],
    credits: [
      { name: 'Harry Styles', roles: ['writer'] },
      { name: 'Mitch Rowland', roles: ['writer'] },
      { name: 'Tyler Johnson', roles: ['writer', 'producer'] },
      { name: 'Kid Harpoon', roles: ['writer', 'producer'], aliases: ['Thomas Hull', 'Tom Hull'] },
    ],
  },
  {
    id: 'drivers-license',
    itunesId: 1560735424,
    title: 'drivers license',
    titleAliases: ["driver's license", 'drivers licence', "driver's licence"],
    artists: [{ name: 'Olivia Rodrigo', aliases: ['Olivia', 'Rodrigo', 'Liv'] }],
    album: 'SOUR',
    year: 2021,
    genres: ['Pop ballad', 'Power ballad', 'Piano ballad', 'Ballad', 'Bedroom pop', 'Indie pop', 'Alt-pop'],
    country: ['United States'],
    links: [{ kind: 'tv', name: 'The Summer I Turned Pretty' }],
    credits: [
      { name: 'Olivia Rodrigo', roles: ['writer'] },
      { name: 'Dan Nigro', roles: ['writer', 'producer'], aliases: ['Daniel Nigro'] },
    ],
  },
  {
    id: 'flowers',
    itunesId: 1702906535,
    title: 'Flowers',
    artists: [{ name: 'Miley Cyrus', aliases: ['Miley', 'Cyrus', 'Destiny Hope Cyrus'] }],
    album: 'Endless Summer Vacation',
    year: 2023,
    genres: ['Disco-pop', 'Disco', 'Funk-pop', 'Nu-disco', 'Dance-pop', 'Soft rock'],
    country: ['United States'],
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
    itunesId: 1750307362,
    title: 'Espresso',
    artists: [{ name: 'Sabrina Carpenter', aliases: ['Sabrina', 'Carpenter'] }],
    album: "Short n' Sweet",
    albumAliases: ['Short and Sweet'],
    year: 2024,
    genres: ['Synth-funk', 'Disco-pop', 'Dance-pop', 'Funk-pop', 'Nu-disco', 'Funk'],
    country: ['United States'],
    credits: [
      { name: 'Sabrina Carpenter', roles: ['writer'] },
      { name: 'Amy Allen', roles: ['writer'] },
      { name: 'Steph Jones', roles: ['writer'] },
      { name: 'Julian Bunetta', roles: ['writer', 'producer'] },
    ],
  },
  {
    id: 'call-me-maybe',
    itunesId: 1442997912,
    title: 'Call Me Maybe',
    artists: [{ name: 'Carly Rae Jepsen', aliases: ['Carly Rae', 'Carly', 'Jepsen', 'CRJ'] }],
    album: 'Kiss',
    albumAliases: ['Curiosity'],
    year: 2011,
    altYears: [2012],
    genres: ['Bubblegum pop', 'Dance-pop', 'Teen pop', 'Electropop', 'Synth-pop'],
    country: ['Canada'],
    credits: [
      { name: 'Carly Rae Jepsen', roles: ['writer'] },
      { name: 'Tavish Crowe', roles: ['writer'] },
      { name: 'Josh Ramsay', roles: ['writer', 'producer'], aliases: ['Joshua Ramsay'] },
    ],
  },
  {
    id: 'single-ladies',
    itunesId: 296016899,
    title: 'Single Ladies (Put a Ring on It)',
    titleAliases: ['Put a Ring on It'],
    artists: [{ name: 'Beyoncé', aliases: ['Beyonce Knowles', 'Queen Bey', 'Bey', 'Knowles'] }],
    album: 'I Am... Sasha Fierce',
    albumAliases: ['Sasha Fierce', 'I Am Sasha Fierce'],
    year: 2008,
    genres: ['Dance-pop', 'R&B', 'RnB', 'Contemporary R&B', 'Bounce'],
    country: ['United States'],
    credits: [
      { name: 'Beyoncé', roles: ['writer', 'producer'] },
      { name: 'Tricky Stewart', roles: ['writer', 'producer'], aliases: ['Christopher Stewart'] },
      { name: 'The-Dream', roles: ['writer', 'producer'], aliases: ['Terius Nash', 'The Dream'] },
      { name: 'Kuk Harrell', roles: ['writer'], aliases: ['Thaddis Harrell'] },
    ],
  },
  {
    id: 'umbrella',
    itunesId: 1441154437,
    title: 'Umbrella',
    artists: [{ name: 'Rihanna', aliases: ['RiRi', 'Robyn Fenty', 'Robyn Rihanna Fenty', 'Fenty'] }],
    featured: [{ name: 'Jay-Z', aliases: ['Jay Z', 'Hov', 'Hova', 'Shawn Carter'] }],
    album: 'Good Girl Gone Bad',
    year: 2007,
    genres: ['R&B', 'RnB', 'Dance-pop', 'Pop rock', 'Contemporary R&B'],
    country: ['Barbados'],
    credits: [
      { name: 'The-Dream', roles: ['writer'], aliases: ['Terius Nash', 'The Dream'] },
      { name: 'Tricky Stewart', roles: ['writer', 'producer'], aliases: ['Christopher Stewart'] },
      { name: 'Kuk Harrell', roles: ['writer', 'producer'], aliases: ['Thaddis Harrell'] },
      { name: 'Jay-Z', roles: ['writer'] },
    ],
  },
  {
    id: 'dancing-queen',
    itunesId: 1440820267,
    title: 'Dancing Queen',
    artists: [{ name: 'ABBA' }],
    album: 'Arrival',
    year: 1976,
    genres: ['Disco', 'Europop', 'Euro disco', 'Dance-pop', 'Schlager'],
    country: ['Sweden'],
    credits: [
      { name: 'Benny Andersson', roles: ['writer', 'producer'], aliases: ['Benny'] },
      { name: 'Björn Ulvaeus', roles: ['writer', 'producer'], aliases: ['Bjorn'] },
      { name: 'Stig Anderson', roles: ['writer'], aliases: ['Stikkan Anderson'] },
    ],
  },
  {
    id: 'billie-jean',
    itunesId: 269573364,
    title: 'Billie Jean',
    artists: [{ name: 'Michael Jackson', aliases: ['MJ', 'Jackson', 'King of Pop'] }],
    album: 'Thriller',
    year: 1983,
    altYears: [1982],
    genres: ['Post-disco', 'Dance-pop', 'Funk', 'R&B', 'RnB', 'Boogie', 'Disco'],
    country: ['United States'],
    links: [{ kind: 'game', name: 'Grand Theft Auto: Vice City', aliases: ['GTA Vice City', 'Vice City'] }],
    credits: [
      { name: 'Michael Jackson', roles: ['writer', 'producer'] },
      { name: 'Quincy Jones', roles: ['producer'] },
    ],
  },
  {
    id: 'baby-one-more-time',
    itunesId: 268284600,
    title: '...Baby One More Time',
    artists: [{ name: 'Britney Spears', aliases: ['Britney', 'Spears', 'Brit'] }],
    album: '...Baby One More Time',
    year: 1998,
    altYears: [1999],
    genres: ['Teen pop', 'Dance-pop', 'Bubblegum pop', 'Pop rock'],
    country: ['United States'],
    label: ['Jive Records'],
    credits: [
      { name: 'Max Martin', roles: ['writer', 'producer'], aliases: ['Martin Sandberg'] },
      { name: 'Rami Yacoub', roles: ['producer'], aliases: ['Rami'] },
    ],
  },
  {
    id: 'i-want-it-that-way',
    itunesId: 283567164,
    title: 'I Want It That Way',
    artists: [{ name: 'Backstreet Boys', aliases: ['BSB', 'Backstreet'] }],
    album: 'Millennium',
    year: 1999,
    genres: ['Teen pop', 'Pop ballad', 'Power ballad', 'Soft rock', 'Pop rock'],
    country: ['United States'],
    credits: [
      { name: 'Max Martin', roles: ['writer', 'producer'], aliases: ['Martin Sandberg'] },
      { name: 'Andreas Carlsson', roles: ['writer'] },
      { name: 'Kristian Lundin', roles: ['producer'] },
    ],
  },
  {
    id: 'anti-hero',
    itunesId: 1650841515,
    title: 'Anti-Hero',
    artists: [{ name: 'Taylor Swift', aliases: ['Taylor', 'Swift', 'T-Swift', 'Tay'] }],
    album: 'Midnights',
    year: 2022,
    genres: ['Synth-pop', 'Electropop', 'Indie pop', 'Pop rock', 'Dream pop'],
    country: ['United States'],
    links: [{ kind: 'tv', name: 'You', aliases: ['You (TV series)'] }],
    credits: [
      { name: 'Taylor Swift', roles: ['writer', 'producer'] },
      { name: 'Jack Antonoff', roles: ['writer', 'producer'] },
    ],
  },
  {
    id: 'as-it-was',
    itunesId: 1615585008,
    title: 'As It Was',
    artists: [{ name: 'Harry Styles', aliases: ['Harry', 'Styles'] }],
    album: "Harry's House",
    year: 2022,
    genres: ['Synth-pop', 'New wave', 'Synth-rock', 'Indie pop', 'Electropop'],
    country: ['United Kingdom'],
    credits: [
      { name: 'Harry Styles', roles: ['writer'] },
      { name: 'Tyler Johnson', roles: ['writer', 'producer'] },
      { name: 'Kid Harpoon', roles: ['writer', 'producer'], aliases: ['Thomas Hull', 'Tom Hull'] },
    ],
  },
  {
    id: 'uptown-funk',
    itunesId: 943946671,
    title: 'Uptown Funk',
    artists: [{ name: 'Mark Ronson', aliases: ['Ronson'] }],
    featured: [{ name: 'Bruno Mars', aliases: ['Bruno', 'Peter Hernandez', 'Peter Gene Hernandez'] }],
    album: 'Uptown Special',
    year: 2014,
    altYears: [2015],
    genres: ['Funk', 'Funk-pop', 'Minneapolis sound', 'Boogie', 'Disco', 'Electro-funk', 'Soul'],
    country: ['United Kingdom', 'United States'],
    credits: [
      { name: 'Mark Ronson', roles: ['writer', 'producer'] },
      { name: 'Bruno Mars', roles: ['writer', 'producer'] },
      { name: 'Philip Lawrence', roles: ['writer'], aliases: ['Phil Lawrence'] },
      { name: 'Jeff Bhasker', roles: ['writer', 'producer'] },
    ],
  },
  {
    id: 'someone-like-you',
    itunesId: 1544491998,
    title: 'Someone Like You',
    artists: [{ name: 'Adele', aliases: ['Adele Adkins', 'Adkins'] }],
    album: '21',
    year: 2011,
    genres: ['Soul', 'Piano ballad', 'Pop ballad', 'Ballad', 'Soul-pop'],
    country: ['United Kingdom'],
    links: [{ kind: 'tv', name: 'Saturday Night Live', aliases: ['SNL'] }],
    credits: [
      { name: 'Adele', roles: ['writer', 'producer'] },
      { name: 'Dan Wilson', roles: ['writer', 'producer'] },
    ],
  },
  {
    id: 'poker-face',
    itunesId: 1440818665,
    title: 'Poker Face',
    artists: [{ name: 'Lady Gaga', aliases: ['Gaga', 'Stefani Germanotta', 'Mother Monster'] }],
    album: 'The Fame',
    year: 2008,
    genres: ['Electropop', 'Synth-pop', 'Dance-pop', 'Electro', 'Europop'],
    country: ['United States'],
    links: [{ kind: 'tv', name: 'South Park' }],
    credits: [
      { name: 'Lady Gaga', roles: ['writer'] },
      { name: 'RedOne', roles: ['writer', 'producer'], aliases: ['Nadir Khayat', 'Red One'] },
    ],
  },
  {
    id: 'dynamite',
    itunesId: 1596532400,
    title: 'Dynamite',
    artists: [{ name: 'BTS', aliases: ['Bangtan Boys', 'Bangtan', 'Bangtan Sonyeondan'] }],
    album: 'BE',
    albumAliases: ['BE (Deluxe Edition)'],
    year: 2020,
    genres: ['Disco-pop', 'Disco', 'Funk-pop', 'Nu-disco', 'K-pop', 'Dance-pop'],
    country: ['South Korea'],
    credits: [
      { name: 'David Stewart', roles: ['writer', 'producer'] },
      { name: 'Jessica Agombar', roles: ['writer', 'producer'] },
    ],
  },
  {
    id: 'roar',
    itunesId: 1440871461,
    title: 'Roar',
    artists: [{ name: 'Katy Perry', aliases: ['Katy', 'Perry', 'Katheryn Hudson', 'Katy Hudson'] }],
    album: 'Prism',
    year: 2013,
    genres: ['Power pop', 'Pop rock', 'Dance-pop'],
    country: ['United States'],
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
    itunesId: 296016893,
    title: 'Halo',
    artists: [{ name: 'Beyoncé', aliases: ['Beyonce Knowles', 'Queen Bey', 'Bey', 'Knowles'] }],
    album: 'I Am... Sasha Fierce',
    albumAliases: ['Sasha Fierce', 'I Am Sasha Fierce'],
    year: 2009,
    altYears: [2008],
    genres: ['Pop ballad', 'Power ballad', 'R&B', 'RnB', 'Soul', 'Ballad'],
    country: ['United States'],
    credits: [
      { name: 'Beyoncé', roles: ['writer', 'producer'] },
      { name: 'Ryan Tedder', roles: ['writer', 'producer'] },
      { name: 'Evan Bogart', roles: ['writer'] },
    ],
  },
  {
    id: 'since-u-been-gone',
    itunesId: 275765380,
    title: 'Since U Been Gone',
    titleAliases: ['Since You Been Gone', "Since You've Been Gone"],
    artists: [{ name: 'Kelly Clarkson', aliases: ['Kelly', 'Clarkson'] }],
    album: 'Breakaway',
    year: 2004,
    genres: ['Pop rock', 'Power pop', 'Pop punk', 'Alternative rock', 'Rock'],
    country: ['United States'],
    credits: [
      { name: 'Max Martin', roles: ['writer', 'producer'], aliases: ['Martin Sandberg'] },
      { name: 'Dr. Luke', roles: ['writer', 'producer'], aliases: ['Lukasz Gottwald', 'Doctor Luke'] },
    ],
  },
  {
    id: 'sorry',
    itunesId: 1440826320,
    title: 'Sorry',
    artists: [{ name: 'Justin Bieber', aliases: ['Bieber', 'Justin', 'Biebs', 'JB'] }],
    album: 'Purpose',
    year: 2015,
    genres: ['Tropical house', 'Dancehall', 'Dancehall-pop', 'EDM', 'Electropop', 'Moombahton'],
    country: ['Canada'],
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
    itunesId: 1450330686,
    title: 'thank u, next',
    titleAliases: ['Thank You Next'],
    artists: [{ name: 'Ariana Grande', aliases: ['Ariana', 'Ari', 'Grande'] }],
    album: 'thank u, next',
    year: 2018,
    altYears: [2019],
    genres: ['R&B', 'RnB', 'Pop R&B', 'Contemporary R&B', 'Trap-pop'],
    country: ['United States'],
    label: ['Republic Records'],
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
