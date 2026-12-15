/*
 * talk.js — what each lobby's receptionist says.
 *
 * Click the desk bell (or the receptionist) and they answer with a line from
 * their bank. They also speak up on their own, once each time it happens:
 * when the lobby has been renovated since your last visit, when it has
 * downsized (a lower last Daily), and on your very first visit.
 *
 * EDITING THE LINES
 * Each line is one or two bubble lines, each at most about 40 characters (the
 * tests check 40, with long numbers filled in). These words are filled in:
 *   {floor}    the floor your last Daily Ride reached      {when}  today / yesterday / last time
 *   {streak}   your daily streak, in days                  {next}  the floor that upgrades this lobby
 *   {nextName} the lobby that upgrade brings
 * (In capitals – {WHEN}, {NEXTNAME} – for the robot.) A line with `needs` is
 * only said when it makes sense:
 *   ride     you've ridden a Daily before            streak   a streak of 2 days or more
 *   done     today's Daily is done                   notDone  today's Daily isn't done yet
 *   next     there's a better lobby to reach         top      this is the best lobby there is
 * Ground rules: never mention today's songs, and never make anyone feel bad
 * about a streak (only celebrate one that's going).
 *
 * THE END OF A RIDE
 * The ride's results show the lobby of the zone it ended in (see showArrival in
 * game.js), and its receptionist greets you (ARRIVAL below): one of their
 * `hello`s, with {Where} filled in ("Floor 87" or "The ground floor"; {WHERE}
 * for the robot); then, after a Daily that upgrades your own lobby, `yours`;
 * after an Unlimited ride, `visiting` (it doesn't change your lobby).
 *
 * THE SEASONS
 * While a season that turns on 'lines' is on (SEASONS in config.js), each
 * receptionist also has its lines from SEASON_TALK[season key][zone], and
 * picks one of them a little more often than the rest. Keep them general:
 * the weather, the decorations, the cold; no religious holidays.
 */

const TALK = [
  { // 0 Condemned Lobby: a skeleton in a moth-eaten vest. Dry bone jokes.
    who: 'The skeleton at the desk',
    welcome: ['Oh! A visitor. Welcome to UPBEAT.', 'Press Play below to ride. I\'ll wait.'],
    renovated: ['Management has... un-renovated?', 'Welcome back to the Condemned Lobby.'],
    downsized: ['Ah, the old place. Mind the rats.', 'Downsizing builds character.'],
    lines: [
      { needs: 'ride', say: ['Floor {floor} {when}?', 'Even the rats were impressed.'] },
      { needs: 'streak', say: ['{streak} days running? Bold.', 'I haven\'t run since 1974.'] },
      { needs: 'done', say: ['Daily\'s done. Fancy an Unlimited?', 'I\'ll be here. Forever, probably.'] },
      { needs: 'notDone', say: ['Today\'s Daily Ride is waiting.', 'I\'d go, but my legs fell off.'] },
      { needs: 'next', say: ['Floor {next} gets this place fixed up.', 'I\'ll believe it when I see it.'] },
      { say: ['Name a songwriter or producer:', 'twelve floors. Bone-afide fact.'] },
      { say: ['One year guess per song.', 'I guessed 1974. Look at me now.'] },
      { say: ['Wrong guesses cost nothing.', 'Unlike this vest. Moths got it free.'] },
      { say: ['Don\'t know a song? Swap it.', 'One pass a ride, before you score.'] },
      { say: ['Close Doors ends a song early', 'and rides you up. Very efficient.'] },
      { say: ['Welcome to the Condemned Lobby.', 'Mind the rats. They bite. I don\'t.'] },
      { say: ['I\'d smile, but I already am.', 'Permanently.'] },
      { say: ['Sorry, I\'m a little stiff today.', 'Every day, really.'] },
      { say: ['Lost and found? That\'s me.', 'Mostly lost.'] },
      { say: ['This vest was a gift.', 'From the moths. To the moths.'] },
      { say: ['Nobody rings this bell.', 'That\'s why I\'m so thin.'] },
    ],
  },
  { // 1 Walk-up Offices: a tired temp with a headset and a coffee mug. Weary office humour.
    who: 'The temp at the desk',
    welcome: ['Hi. Welcome to UPBEAT, I guess.', 'Press Play below. I have forms.'],
    renovated: ['Management has renovated.', 'Welcome to the Walk-up Offices.'],
    downsized: ['Budget cuts: we\'ve moved down.', 'They took my good stapler.'],
    lines: [
      { needs: 'ride', say: ['Floor {floor} {when}. Nice.', 'I\'d file it, but the printer\'s jammed.'] },
      { needs: 'streak', say: ['{streak} days in a row? That\'s more', 'than I\'ve managed at this job.'] },
      { needs: 'done', say: ['Daily\'s done for today.', 'Unlimited ride? Don\'t let me stop you.'] },
      { needs: 'notDone', say: ['Today\'s Daily Ride is open.', 'Unlike the window. Painted shut.'] },
      { needs: 'next', say: ['Floor {next} on a Daily and we move', 'up to the {nextName}. Finally.'] },
      { say: ['Tip: songwriters and producers pay', '12 floors. Unlike this job.'] },
      { say: ['One year guess per song.', 'Like one coffee a day. Allegedly.'] },
      { say: ['Wrong answers are free. Type away.', 'Nobody\'s checking. Trust me.'] },
      { say: ['Stuck on a song? Swap it.', 'One pass a ride, before you score.'] },
      { say: ['Close Doors ends the song early.', 'I wish I had that button at 4:55.'] },
      { say: ['Can\'t talk, I\'m on hold.', 'Forty minutes of hold music. Again.'] },
      { say: ['The phone? I heard it.', 'I hear it in my sleep.'] },
      { say: ['This is my third coffee.', 'It\'s a quarter past nine.'] },
      { say: ['Sign in? We don\'t have a pen.', 'We had a pen. Someone took the pen.'] },
      { say: ['Walk-up Offices: like a walk-up,', 'but with more forms.'] },
      { say: ['I\'m a temp. Seven years now.', 'Very temporary.'] },
    ],
  },
  { // 2 Grand Hotel: a concierge. Formal.
    who: 'The concierge',
    welcome: ['Good evening, and welcome to UPBEAT.', 'Play is just below, when you\'re ready.'],
    renovated: ['Management has renovated.', 'Welcome to the Grand Hotel.'],
    downsized: ['We have scaled things back a touch.', 'The service remains impeccable.'],
    lines: [
      { needs: 'ride', say: ['Floor {floor} {when}, I understand.', 'Splendid work, if I may say so.'] },
      { needs: 'streak', say: ['{streak} days in a row. The hotel', 'is honoured by your loyalty.'] },
      { needs: 'done', say: ['Today\'s Daily is complete, I see.', 'Might I suggest an Unlimited ride?'] },
      { needs: 'notDone', say: ['Today\'s Daily Ride is ready', 'whenever you are. No rush.'] },
      { needs: 'next', say: ['Floor {next} on a Daily, and the', '{nextName} awaits. Quite the view.'] },
      { say: ['A tip, if I may: songwriters and', 'producers are worth 12 floors.'] },
      { say: ['One year guess per song, I\'m afraid.', 'House rules.'] },
      { say: ['Do guess freely. A miss costs', 'nothing at the Grand Hotel.'] },
      { say: ['Not to your taste? The Swap pass', 'changes it, before you score. Once.'] },
      { say: ['Finished early? Close Doors,', 'and the lift takes you up at once.'] },
      { say: ['Welcome to the Grand Hotel.', 'The piano plays itself. Don\'t ask.'] },
      { say: ['Your room is ready. Well,', 'your elevator is.'] },
      { say: ['The bow tie? Hand-tied, naturally.', 'Clip-ons are for the Offices.'] },
      { say: ['I polish this bell every morning.', 'Do ring it. It\'s why I\'m here.'] },
      { say: ['The waltz? Our pianist is shy.', 'Very shy. Invisible, in fact.'] },
      { say: ['Breakfast is served until ten.', 'There is no breakfast. Tradition.'] },
    ],
  },
  { // 3 Sky Tower: a sleek receptionist with an earpiece and a tablet. Corporate.
    who: 'The Sky Tower receptionist',
    welcome: ['Welcome to UPBEAT. Love that.', 'Play is just below. Let\'s action it.'],
    renovated: ['Management has renovated.', 'Welcome to Sky Tower. Badge, please.'],
    downsized: ['We\'ve right-sized the lobby.', 'Same energy, smaller footprint.'],
    lines: [
      { needs: 'ride', say: ['Floor {floor} {when}. Strong numbers.', 'Let\'s circle back and beat it.'] },
      { needs: 'streak', say: ['{streak}-day streak. Love that energy.', 'Very on-brand.'] },
      { needs: 'done', say: ['Daily: done. Great alignment.', 'Unlimited is open for blue-sky rides.'] },
      { needs: 'notDone', say: ['Today\'s Daily Ride is live.', 'Let\'s action that.'] },
      { needs: 'next', say: ['Hit floor {next} on a Daily and we', 'scale up to the {nextName}.'] },
      { say: ['Key insight: songwriters and', 'producers deliver 12 floors.'] },
      { say: ['One year guess per song.', 'A single source of truth.'] },
      { say: ['Misses cost nothing. Fail fast,', 'climb faster.'] },
      { say: ['Song not a fit? Swap it early.', 'One pass per ride. Be strategic.'] },
      { say: ['Close Doors to end a song early', 'and ride up. Very agile.'] },
      { say: ['Welcome to Sky Tower.', 'Visitor badges are fully digital.'] },
      { say: ['Please hold.', '...Sorry, that was my other ear.'] },
      { say: ['The view from here? Incredible.', 'I haven\'t looked up from this tablet.'] },
      { say: ['That helicopter? Board meeting.', 'They\'re circling back.'] },
      { say: ['Let\'s take this offline.', 'Kidding. Everything\'s online.'] },
      { say: ['I have a 3:30, a 3:35 and a 3:40.', 'But for you? Fully present.'] },
    ],
  },
  { // 4 Penthouse Suites: a butler with a silver tray. Posh.
    who: 'The butler',
    welcome: ['Welcome to UPBEAT. Do come in.', 'Play is just below, at your leisure.'],
    renovated: ['Management has renovated.', 'Welcome to the Penthouse Suites.'],
    downsized: ['We have moved to more modest rooms.', 'One adapts. One always adapts.'],
    lines: [
      { needs: 'ride', say: ['Floor {floor} {when}, I gather.', 'Most distinguished.'] },
      { needs: 'streak', say: ['{streak} days in succession.', 'One is impressed. Quietly.'] },
      { needs: 'done', say: ['Today\'s Daily is concluded.', 'An Unlimited ride, perhaps?'] },
      { needs: 'notDone', say: ['Today\'s Daily Ride awaits', 'at your leisure.'] },
      { needs: 'next', say: ['Floor {next} on a Daily, and', 'the {nextName} shall receive you.'] },
      { say: ['Songwriters and producers fetch', '12 floors. One does like a credit.'] },
      { say: ['One year guess per song.', 'One does not guess twice.'] },
      { say: ['Do guess freely. A miss costs', 'nothing. Unlike the champagne.'] },
      { say: ['A disagreeable song? Swap it,', 'before you score. Once per ride.'] },
      { say: ['Close Doors ends a song early.', 'Shall I ring for the lift?'] },
      { say: ['Welcome to the Penthouse Suites.', 'Do mind the cork.'] },
      { say: ['Champagne? It\'s always champagne.', 'One gave up offering water.'] },
      { say: ['The view is included.', 'The view is always included.'] },
      { say: ['I have served four dukes', 'and one rather loud drummer.'] },
      { say: ['The tray is silver. The polish', 'is my own recipe. Mostly elbow.'] },
      { say: ['Shall I draw you a bath?', 'No? Very good. The elevator, then.'] },
    ],
  },
  { // 5 Orbital Deck: the robot. Beepy.
    who: 'The robot receptionist',
    welcome: ['BEEP. WELCOME TO UPBEAT, HUMAN.', 'PRESS PLAY, BELOW. BOOP.'],
    renovated: ['MANAGEMENT HAS RENOVATED.', 'WELCOME TO THE ORBITAL DECK. BEEP.'],
    downsized: ['ORBIT LOWERED. LOBBY RESIZED.', 'MORALE: STILL HIGH. BEEP.'],
    lines: [
      { needs: 'ride', say: ['BEEP. FLOOR {floor} {WHEN}.', 'PERFORMANCE: EXCELLENT. BOOP.'] },
      { needs: 'streak', say: ['STREAK: {streak} DAYS.', 'HAPPINESS SUBROUTINE: ACTIVE.'] },
      { needs: 'done', say: ['DAILY RIDE: COMPLETE.', 'UNLIMITED RIDE: RECOMMENDED. BEEP.'] },
      { needs: 'notDone', say: ['TODAY\'S DAILY RIDE: READY.', 'PRESS PLAY, HUMAN. KINDLY.'] },
      { needs: 'next', say: ['FLOOR {next} ON A DAILY UNLOCKS', '{NEXTNAME}. BOOP BOOP.'] },
      { say: ['TIP: SONGWRITERS AND PRODUCERS', '= 12 FLOORS. MAXIMUM VALUE.'] },
      { say: ['YEAR GUESSES PER SONG: 1.', 'CALCULATE CAREFULLY. BEEP.'] },
      { say: ['WRONG GUESSES COST: 0 FLOORS.', 'ERRORS ARE DATA. BOOP.'] },
      { say: ['SWAP PASS: 1 PER RIDE.', 'USE BEFORE SCORING. BEEP.'] },
      { say: ['CLOSE DOORS = END SONG + ASCEND.', 'EFFICIENCY: 100%.'] },
      { say: ['WELCOME TO THE ORBITAL DECK.', 'OXYGEN LEVELS: NOMINAL. BEEP.'] },
      { say: ['I AM NOT A ROBOT.', '...BEEP.'] },
      { say: ['GRAVITY: OPTIONAL.', 'ELEVATOR: STILL REQUIRED.'] },
      { say: ['I HAVE CALCULATED YOUR MOOD.', 'RESULT: GROOVY.'] },
      { say: ['BOOP. THAT WAS A JOKE.', 'LAUGH TRACK: LOADING...'] },
      { say: ['DING DETECTED. HOW MAY I', 'BEEP YOU TODAY?'] },
    ],
  },
  { // 6 Spirit Realm: the ghost. Dreamy.
    who: 'The ghost at the desk',
    welcome: ['Welcome to UPBEAT...', 'Play is just below... whenever.'],
    renovated: ['Management has... ascended.', 'Welcome to the Spirit Realm...'],
    downsized: ['We\'ve drifted down a little...', 'it\'s all right. Clouds are clouds.'],
    lines: [
      { needs: 'ride', say: ['Floor {floor} {when}...', 'the clouds still hum about it.'] },
      { needs: 'streak', say: ['{streak} days in a row...', 'like stars, one after another.'] },
      { needs: 'done', say: ['Today\'s Daily has drifted past...', 'float a while in Unlimited?'] },
      { needs: 'notDone', say: ['Today\'s Daily Ride is waiting...', 'softly, like a song half heard.'] },
      { needs: 'top', say: ['There\'s nowhere higher than here...', 'only clouds, and songs.'] },
      { say: ['Songwriters and producers...', 'twelve floors, like twelve wishes.'] },
      { say: ['One year guess per song...', 'time is precious, even here.'] },
      { say: ['Misses cost nothing...', 'they just float away.'] },
      { say: ['A song that isn\'t yours?', 'Swap it, before you score... once.'] },
      { say: ['Close Doors, and drift up early...', 'the song will keep.'] },
      { say: ['Welcome to the Spirit Realm...', 'mind the clouds. They\'re soft.'] },
      { say: ['Ooooo...', 'sorry. Habit.'] },
      { say: ['I\'ve been here forever...', 'or since Tuesday. Hard to say.'] },
      { say: ['Do you hear the harp?', 'Nobody\'s playing it. Lovely.'] },
      { say: ['I see a song in your future...', 'the crystal ball says hum.'] },
      { say: ['Ring as often as you like...', 'the bell never quite stops.'] },
    ],
  },
];

// Each receptionist's lines for a season (see THE SEASONS above), by zone.
const SEASON_TALK = {
  winter: [
    [ // the skeleton
      ['Snowing again. I don\'t feel the cold.', 'No skin in the game.'],
      ['Our tree\'s a bit rusty.', 'We have a lot in common.'],
      ['Wrap up warm out there.', 'I\'m chilled to the bone. Always.'],
      ['Nice hat, eh? Found it in the walls.', 'Keeps my thoughts in.'],
    ],
    [ // the temp
      ['The plastic tree is back.', 'Same tinsel since before I started.'],
      ['Snow day? Not for temps.', 'Just more coffee.'],
      ['Office party\'s at four.', 'The snacks are crackers. Again.'],
      ['They gave us hats this year.', 'Instead of a bonus.'],
    ],
    [ // the concierge
      ['Season\'s greetings, dear guest.', 'Do mind the snow on the carpet.'],
      ['Hot cocoa in the lounge, of course.', 'Marshmallows on request.'],
      ['Our tree has gold baubles.', 'Well. Gold-coloured. Hotel rules.'],
      ['A knitted hat with the uniform?', 'Management insisted. Festive.'],
    ],
    [ // Sky Tower
      ['Snow at this altitude.', 'Very on-brand for winter.'],
      ['Love the tree. Minimal. Clean.', 'Very low-stakes festive.'],
      ['End-of-year wrap-up?', 'Mine\'s a scarf. Highly effective.'],
      ['Out of office until January.', 'Kidding. I live here now.'],
    ],
    [ // the butler
      ['It is snowing, I am told.', 'One has drawn the curtains.'],
      ['The tree is gilded, as is proper.', 'I polished every needle.'],
      ['Mulled something, perhaps?', 'It warms the fingers.'],
      ['The hat? Seasonal regulation.', 'One wears it with dignity.'],
    ],
    [ // the robot
      ['WINTER MODE: ON. HAT: ON.', 'FESTIVE LEVELS: OPTIMAL.'],
      ['SNOW OUTSIDE: 0 FLAKES.', 'WE ARE IN SPACE. BEEP.'],
      ['THE TREE IS NEON.', 'I DECORATED IT. BOOP.'],
      ['HAPPY HOLIDAYS, HUMAN.', 'WARMTH SETTING: MAXIMUM.'],
    ],
    [ // the ghost
      ['Snow... I remember snow...', 'it was soft, like this.'],
      ['Our tree glows on its own...', 'like everything up here.'],
      ['A hat, for a ghost...', 'it keeps the thoughts in.'],
      ['Warm wishes, from the clouds...', 'and from me.'],
    ],
  ],
};

// Does a line make sense right now? (see `needs` above)
function talkFits(line, ctx) {
  switch (line.needs) {
    case undefined: return true;
    case 'ride': return ctx.floor !== null && ctx.floor !== undefined;
    case 'streak': return ctx.streak >= 2;
    case 'done': return Boolean(ctx.dailyDone);
    case 'notDone': return !ctx.dailyDone;
    case 'next': return ctx.next !== null && ctx.next !== undefined;
    case 'top': return (ctx.next === null || ctx.next === undefined) && ctx.floor !== null && ctx.floor !== undefined;
    default: return false;
  }
}

// What each receptionist says when a ride ends in their lobby (see THE END OF A RIDE above).
const ARRIVAL = [
  { // 0 the skeleton
    hello: [['{Where}! Welcome to the', 'Condemned Lobby. Mind the rats.'], ['{Where}? Not bad for', 'somebody with all their skin on.']],
    yours: 'This is your lobby now. Condolences.',
    visiting: 'Just visiting? Smart. Very smart.',
  },
  { // 1 the temp
    hello: [['{Where}. Welcome to the', 'Walk-up Offices. Sign in, I guess.'], ['{Where}. Nice.', 'I\'d stand up, but my shift\'s not over.']],
    yours: 'This is your lobby now. Congrats?',
    visiting: 'Just visiting? Visitor badges ran out.',
  },
  { // 2 the concierge
    hello: [['{Where}! Welcome to', 'the Grand Hotel.'], ['{Where}, splendid.', 'The Grand Hotel is delighted.']],
    yours: 'This is your lobby now. Welcome home.',
    visiting: 'Just visiting? Do enjoy your stay.',
  },
  { // 3 the Sky Tower receptionist
    hello: [['{Where}. Welcome to Sky Tower.', 'Love the energy.'], ['{Where}! Huge.', 'Welcome to Sky Tower. Let\'s sync.']],
    yours: 'This is your lobby now. Big win.',
    visiting: 'Just visiting? Grab a guest badge.',
  },
  { // 4 the butler
    hello: [['{Where}. Welcome to', 'the Penthouse Suites.'], ['{Where}. How very good.', 'Welcome to the Penthouse Suites.']],
    yours: 'This is your lobby now. Very good.',
    visiting: 'Just visiting? Make yourself at home.',
  },
  { // 5 the robot
    hello: [['{WHERE}. WELCOME TO', 'THE ORBITAL DECK. BEEP.'], ['{WHERE}! ALTITUDE: EXCELLENT.', 'WELCOME ABOARD, HUMAN.']],
    yours: 'THIS IS YOUR LOBBY NOW. BOOP.',
    visiting: 'VISITOR DETECTED. ENJOY ORBIT.',
  },
  { // 6 the ghost
    hello: [['{Where}... welcome to', 'the Spirit Realm...'], ['{Where}... you made it...', 'welcome to the Spirit Realm...']],
    yours: 'This is your lobby now... forever...',
    visiting: 'Just visiting...? Stay a while...',
  },
];

// The greeting at the end of a ride: an array of bubble lines.
// floor: where it ended. how: 'upgrade' (a Daily that upgrades your lobby),
// 'visiting' (an Unlimited ride), or anything else (just the hello).
function arrivalTalk(tier, floor, how, random = Math.random) {
  const bank = ARRIVAL[tier] || ARRIVAL[0];
  const hello = bank.hello[Math.floor(random() * bank.hello.length) % bank.hello.length];
  const where = floor > 0 ? `Floor ${floor}` : 'The ground floor';
  const say = hello.map((line) => line.replace('{Where}', where).replace('{WHERE}', where.toUpperCase()));
  if (how === 'upgrade') say.push(bank.yours);
  else if (how === 'visiting') say.push(bank.visiting);
  return say;
}

// A line's words, with the blanks filled in: an array of one or two strings.
function fillTalk(say, ctx) {
  const words = {
    floor: ctx.floor, when: ctx.when, streak: ctx.streak, next: ctx.next, nextName: ctx.nextName,
    WHEN: String(ctx.when || '').toUpperCase(), NEXTNAME: String(ctx.nextName || '').toUpperCase(),
  };
  return say.map((text) => text.replace(/\{(\w+)\}/g, (m, key) => (words[key] === undefined || words[key] === null ? m : String(words[key]))));
}

// A short, steady name for a line (to remember which ones were said lately).
function talkKey(line) {
  let h = 5381;
  for (const ch of line.say.join('|')) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
  return h.toString(36);
}

/*
 * Pick what the receptionist of `tier` says next.
 *   ctx    – what the game knows (see `needs` and the blanks above); ctx.season:
 *            the key of a season whose lines are on (see THE SEASONS), if any
 *   recent – the keys of the lines said since the bank last cycled
 *   random – a random number source (for tests)
 * Returns { say: [lines], key, recent: the new list }. A line isn't repeated
 * until every line that fits right now has been said; then the bank starts
 * over (never with the line just said).
 */
function pickTalk(tier, ctx, recent = [], random = Math.random) {
  const bank = TALK[tier] || TALK[0];
  const season = (ctx.season && SEASON_TALK[ctx.season] && SEASON_TALK[ctx.season][tier]) || [];
  const seasonal = season.map((say) => ({ say, seasonal: true }));
  const fits = [...bank.lines.filter((line) => talkFits(line, ctx)), ...seasonal];
  const keys = new Set(recent);
  let fresh = fits.filter((line) => !keys.has(talkKey(line)));
  // a season's lines come up a little more often than the rest (until each has been said)
  const freshSeasonal = fresh.filter((line) => line.seasonal);
  if (freshSeasonal.length && random() < 0.35) fresh = freshSeasonal;
  let kept = recent.slice();
  if (!fresh.length) {   // all said: start over (but not with the last one)
    const last = recent[recent.length - 1];
    fresh = fits.filter((line) => talkKey(line) !== last);
    if (!fresh.length) fresh = fits;
    kept = [];
  }
  const line = fresh[Math.floor(random() * fresh.length) % fresh.length];
  const key = talkKey(line);
  kept.push(key);
  return { say: fillTalk(line.say, ctx), key, recent: kept };
}

/*
 * A gold record on the lobby wall, clicked (see gold.js): whichever
 * receptionist is at the desk says which song it was, e.g.
 * "Gold for 'Blinding Lights'. The Weeknd would be proud." Long titles and
 * names are shortened to keep each bubble line within 40 characters, and
 * featured artists are left off. The robot says it in capitals.
 */
function goldTalk(entry, tier = 0) {
  const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
  const title = cut(String(entry.title || '').trim(), 28);
  const artist = cut(String(entry.artist || '').split(/\s+(?:feat\.?|ft\.?|featuring|with)\s+/i)[0].trim(), 23);
  const say = [`Gold for '${title}'.`, artist ? `${artist} would be proud.` : 'Someone would be proud.'];
  return tier === 5 ? say.map((line) => line.toUpperCase()) : say;
}
// And the little "+N" plaque beside them: how many more there are.
function goldMoreTalk(count, tier = 0) {
  const say = [`${count} more gold record${count === 1 ? '' : 's'}`, 'in the back. You\'ve been busy.'];
  return tier === 5 ? say.map((line) => line.toUpperCase()) : say;
}

/*
 * The record crate by the desk, clicked (see records.js): one remark about how
 * many songs are in it, in each receptionist's voice ({n}: "87 records" or
 * "1 record"; the robot says it in capitals). An empty crate gets a hint instead.
 */
const CRATE_TALK = [
  { some: ['{n} in the crate.', 'I keep the dust off. Mostly.'], none: ['An empty crate. Like my ribcage.', 'Name an artist and title to start.'] },
  { some: ['{n} in the crate.', 'Not my job to alphabetize them.'], none: ['The crate\'s empty.', 'An artist and a title fills it.'] },
  { some: ['{n} in your crate.', 'Splendid taste, if I may say.'], none: ['Your crate awaits its first record.', 'An artist and a title will do.'] },
  { some: ['{n} collected. Huge.', 'Love that for you.'], none: ['Crate\'s at zero. Big upside.', 'Artist plus title. Let\'s go.'] },
  { some: ['{n} in your crate.', 'I have dusted each one.'], none: ['The crate is empty, I\'m afraid.', 'An artist and a title begin it.'] },
  { some: ['CRATE CONTENTS: {n}.', 'COLLECTION STATUS: GROWING.'], none: ['CRATE CONTENTS: ZERO.', 'INPUT ARTIST AND TITLE.'] },
  { some: ['{n} in the crate...', 'every song lives forever here...'], none: ['The crate is empty... for now...', 'an artist and a title...'] },
];
function crateTalk(count, tier = 0) {
  const bank = CRATE_TALK[tier] || CRATE_TALK[0];
  if (!(count > 0)) return bank.none.slice();
  const n = `${count} record${count === 1 ? '' : 's'}`;
  return bank.some.map((line) => line.replace('{n}', tier === 5 ? n.toUpperCase() : n));
}

/*
 * A streak plaque has just gone up on the wall (see records.js): the next
 * time you're in the lobby, the receptionist mentions it, once. Only ever
 * about the streak you had: nothing about one that has stopped since.
 */
const PLAQUE_WORDS = { 7: 'Seven', 30: 'Thirty', 100: 'A hundred' };
function plaqueTalk(days, tier = 0) {
  const say = [`${PLAQUE_WORDS[days] || days} days straight.`, 'We had a plaque made.'];
  if (tier === 5) return say.map((line) => line.toUpperCase());
  if (tier === 6) return [say[0].replace(/\.$/, '...'), 'we had a plaque made...'];
  return say;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { TALK, ARRIVAL, SEASON_TALK, CRATE_TALK, arrivalTalk, talkFits, fillTalk, talkKey, pickTalk, goldTalk, goldMoreTalk, crateTalk, plaqueTalk };
}
