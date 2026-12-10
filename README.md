# Upbeat 🛗

**Guess the song. Ride the elevator.**

A hit song plays for 30 seconds. Type anything you know about it (the artist, the title, where they're from, a film it was in), one guess at a time. You don't say which kind of fact it is: Upbeat works that out. Every right answer banks floors, and when the song ends the elevator rides up with all of them. You start in a condemned lobby with flickering bulbs; know enough and you'll ride past the Orbital Deck into the Spirit Realm.

| Fact | Floors per song |
|---|---|
| Main artist | 4 |
| Song title | 6 |
| Genre: one of the song's genres (its listed ones, plus those in its current Wikipedia infobox and Apple's genre for the track), or a genre word that is part of one ("pop" or "pop music" for dance-pop, but not "rock" for grunge) | 3 |
| Main artist's country (where a band formed; where a solo act comes from) | 2 |
| Release year (one try per song: "2019", or "year 1999" if it could be mistaken for a title) | 8 for the exact year, 3 for another year in the same decade |
| Album or record label (either counts, one shared reward; only the label when the album shares the song's or artist's name, or was a soundtrack) | 8 |
| Connections: a writer, producer, featured artist, a band member who played on the recording, a sample (the sampled song or its artist), a film/TV/game placement, or the original singer of a cover | 12 each for the first two |
| Bonus, another song from the same album: a hit, or a deeper cut | 2 for a hit, 5 for a deeper cut; only your best one counts |

There is one year guess per song: the exact year earns 8, any other year in the same decade earns 3 (2013 for a 2017 song), and anything else earns nothing, even one year off across a decade line (2009 for 2010). Decades ("the 90s") can't be guessed: typing one asks for a specific year and doesn't use up the guess. Neither does a year that hasn't happened yet ("2031"), which is taken as a slip; "'35" means 1935. The recap says what you guessed and why it paid: "Guessed 2009 · Correct decade +3F · Released in 2003". Someone who wrote *and* produced the song is one connection, and so is a film series ("Twilight" and "Breaking Dawn" are the same connection on *It Will Rain*). A third connection is recognised but earns nothing. A sample is one connection whether you name the sampled song or its artist, and a band member who also wrote the song is one connection too. A perfect song is worth 55 floors, five of them 275, and every song in a ride can give all 55.

**Bonus answer**: on songs where it's been checked, another song from the same album adds up to 5 more, so a fully eligible song is worth 60. Album tracks pay your best: a hit (2) and then a lesser-known album track earns 3 more; a lesser-known one first earns all 5. Each song's own maximum comes from the answers it actually has (`maxFloors` in `match.js`), and Need an idea? only suggests answers that song accepts. The data is in `js/songs-bonus.js`, built by `tools/build-bonus.js`:

- **Album tracks** come from each album's standard track listing on Wikipedia (not deluxe editions, greatest-hits collections, live or remix albums, or various-artists soundtracks). A track is a **hit** if it spent at least 10 weeks on the Billboard Hot 100 and reached its top 40 (the chart history from [utdata/rwd-billboard-data](https://github.com/utdata/rwd-billboard-data)); anything else is a deeper cut. The song itself, versions of it ("… (Remix)", "… (Reprise)"), "Intro"/"Interlude" tracks and titles that would fill another answer are left out.
- **Band members** count when they were in the band when the song came out, by the dates on Wikidata or in the band's Wikipedia article, or when the song's Personnel section lists them.

Coverage today: another album track on 913 of the 1,030 songs, band members on 209, and 102 samples with their artists. Songs without the data simply don't offer that answer. `tools/bonus-report.json` lists what was left out and why, and `tools/README.md` explains how it was collected.

**Autocorrect** forgives obvious typos in longer names (one typo from 5 letters, two from 8, three from 13; two swapped letters are one typo), but not on short words, not in the first letter of a short name, and never when what you typed is itself a real answer word: a genre, country, instrument, language or a name from the song list. So "funk" won't count for punk, "jazz" isn't Jay-Z, and "soul" isn't the album *Sour*.

**Artist names** can be what people actually call them. A shared list, `js/artist-names.js`, holds nicknames keyed by artist name ("Gaga", "Kendrick", "Hov", "RiRi", "Posty"), so they work on every song by that artist and for the same person as a featured artist, writer or producer; a found artist still shows their full name. Nicknames shorter than 7 letters must be typed exactly ("Post" isn't "Posty"). A person (not a band) can also be named by surname alone, the same rule writers and producers use: spelled exactly, 5+ letters, and not a genre or country word ("Swift", "Bieber", but not "Dragons" for Imagine Dragons, "Mars" for Bruno Mars, or "Stallion" for Megan Thee Stallion). The same file sorts multi-word artists into bands, people, and people whose last word is a stage-name word; a test lists any new artist that isn't sorted yet. A nickname spelled exactly like the song's title or album names that instead ("Whitney" on a song from the album *Whitney*), and an exact surname beats a typo-close album ("McCartney" isn't *McCartney II*).

Your rider is male or female, both dressed as **The Record Shop Regular** (a faded walnut chore jacket worn open over a cream tee, dark washed jeans, light-soled sneakers, and headphones resting round the neck; hair and silhouette tell them apart): open **Settings** in the lobby footer and press **Change rider** to swap (it's remembered, and you see the change in the lobby behind the panel). When you arrive, the elevator doors open and they step out, turn to the left and walk (in side view, with a proper stride and swinging arms) to the elevator's frame, then slowly turn back round to face you and settle against it, standing tall; during a ride they're in the car with you, dancing whenever a song plays (more ways to customise them are planned). In the lobby the headphones stay round their neck.

**The rider during a song.** When the music starts, the building view closes in on the car (2×, `CONFIG.closeUpZoom`; the rooms either side of it stay partly in view) and the rider lifts their headphones onto their ears (0.4 s). Then they react, each move playing once before they go back to vibing (the newest wins, and none can get stuck):

- a right answer: a fist pump; a big one (8 floors or more), a little hop and a pump (in the car, where the ceiling is just above their headphones, a tuck jump: both feet off the floor). It lands with the right-answer chime, on the beat if the chime waited for one;
- a miss: a friendly shrug with the head tipped, at most once every 1.5 s, so spamming guesses isn't constant shrugging;
- 5 seconds left: one glance at the wrist, then a quicker, tighter vibe until the end;
- Swap: they scratch their head as the song changes;
- a perfect song: a short celebration dance (a pose of its own, `'celebrate'`, so a later effect can call it);
- arriving in a new zone after a climb: as the doors open, they look round the new floor, pointing left and right, then both fists up.

When the doors start closing, they lower the headphones and the view steps back out (a whole pixel scale at a time, a few frames), so the climb looks as before. The close-up is made by copying the finished building onto the canvas scaled up by a whole number with smoothing off, cropped around the car and anchored on it (the car stays in the same place on screen, so the phone's strip, centred on it, and the "+N" that pops out above its roof still line up); the floor cache is untouched. With reduced motion the close-up cuts straight in and out, the headphones go on at once, and the reactions are still poses with no hops.

**The residents.** While a song plays, one or two people stand in the rooms beside the shaft on the car's floor, in the part the close-up shows: at most one a room, as near the shaft as they can stand with no furniture in the way, below the floor's number plate and clear of the shaft (some floors have room for only one). Each zone has its own kind, about the rider's size: a janitor with a mop (Condemned Lobby), an office worker with a coffee (Walk-up Offices), a bellhop with a suitcase (Grand Hotel), a businessperson on the phone (Sky Tower), a party guest with a glass of fizz (Penthouse Suites) and an astronaut (Orbital Deck); nobody in the Spirit Realm for now. Their skin and hair vary from floor to floor, and in the left-hand room they're mirrored so what they hold is away from the shaft. They come out when the song starts and are gone once the car sets off; no other floor has anyone. With the music, the one on the left bobs (knees bend a pixel) and the one on the right steps side to side, both on the beat, a little apart, and only every other beat when the music is quiet; without it they stand calmly, blinking, with the odd shift of weight. On a big answer only, a quick "!" pops over their heads for half a second (red on the pale office walls and Sky Tower windows, yellow elsewhere). With reduced motion they only blink (the "!" still shows). To switch them all off, set `residents: false` in `js/config.js`: the building then draws exactly what it drew before. The people are drawn in `js/residents.js` (each one is three small text pictures, easy to edit); `elevator.js` places and moves them.

**The Spirit Realm (floor 150 and up).** The Orbital Deck is the last dark place; past the stars, everything is light, warm, soft and made of music (`js/spirit.js` has its colours and little pictures). Its palette is pearl, peach, rose, lilac and gold, the old mint, and a soft lilac (`#9a88d0`) for outlines and shadows instead of black. There are no walls: one sky sits behind all its floors, stepped bands from lilac at the top through rose and peach to pale gold, with a checkered dither where they meet and a bank of cloud under each layer, scrolling at about a third of the floors' speed as you climb. Slanted rays of light drift across it; a golden record (grooves, a rose label) has risen behind the building like a sun, slowly turning, its foot behind clouds; two five-line music staffs flow across in a gentle wave, with notes riding them that step to the next line or space on every beat; the covers of the songs already played this ride float in it as tiny 10-pixel portraits (loaded as CORS images; one that won't load that way is simply left out, so the canvas can always be read back); and glowing notes drift about like fireflies (gold, rose and lilac), brighter on the beat. Each floor is a full, bright bank of cloud with musical things floating over it: a see-through harp that plays itself (its strings shimmer in a ripple on each beat), a saxophone, slowly spinning records, little song spirits (notes with faces, hopping on the beat), and, on the realm's first floor only, the one ghost left from its old look. The right-hand side of the column stays open sky for the record sun. The shaft is a column of soft light, and the car, pearl and gold with its halo, hangs from golden harp strings that shimmer as it passes. Anything that has to show on the pale sky (the speakers' notes, even those still floating up from below it, the equalizer, the "+N", a right answer's notes) is gold, rose or lilac, never white or mint; the number plates are soft lilac with pearl digits.

Until a ride first crosses into it, the realm is hidden behind a shimmering veil, dark with stars. As the car nears floor 150 on the climb, the stars streak down past it and the light from above grows; as it goes through, one soft flash (never a strobe) hides the flip, and everything is light. A choir-like swell with a harp sweep plays instead of the old Spirit Realm sting (the banner stays). The fast replay of a finished daily gets a quick version of both; with reduced motion there are no streaks or flash, and the realm just fades in from dark. Up here the elevator's arrival ding is a soft chord strummed on a harp instead of the bell, and during a song **a ringing chord** builds under the music: each right answer adds its note to a soft, quiet chord that keeps ringing (`Sfx.padFade` and friends in `sound.js`). Its notes are the right-answer bells' own pentatonic ones (C D E G A), each always in the same place in an open stack of fifths (C4 G4 D5 A5 E6), so all five, the most it holds, never crowd into a muddy cluster; each is two pure sines a hair apart that bloom in after the bell. All five together sit about 20 dB under the music; the chord dips with the music as the doors shut, fades away with it over the climb, and is gone before the arrival strum. The climb's blips are the same as everywhere.

A guess that matches nothing gives the answer box a light shake. Each kind of answer also has its own colour theme, borrowed from a zone of the building, with a small effect when it lands: country is Condemned Lobby (a flickering bulb), genre and a same-decade year are Walk-up Offices (a fluorescent tube stuttering on), the artist is Grand Hotel (a brass glint), the song title is Sky Tower (a drifting cloud), the album and exact year are Penthouse Suites (rising bubbles) and connections are Orbital Deck (a starry night-sky background, a neon scan line, a burst of sparkles and a shake of the answer box). Penthouse answers also get art-deco gilding and a twinkle. Album tracks follow the same idea by points: a hit (2) is Condemned Lobby and a lesser-known album track (5) is Grand Hotel. The recap uses the same colours. See the `th-*` rules in `css/style.css` and `ANSWER_THEME` in `js/game.js`.

Misses cost nothing: keep guessing until the time runs out, or press **Close Doors** when you're done. Don't know a song at all? Each ride has one **Swap song** pass, usable while the song hasn't earned a floor: another song takes its place with a fresh 30 seconds and a fresh year guess, and everything else in the ride stays as it was. In the Daily ride, everyone who swaps the same song gets the same replacement (`Daily.swapOrder`); in Unlimited it's a random song you haven't had this ride. Stuck? **Need an idea?** points you at a kind of fact you haven't found. After each song, the recap shows your floors and one interesting fact you missed, then the main button (**Next song**, or **See where you landed** after the fifth). Under it, **See all possible answers** starts collapsed for every song and opens downward, so the button never moves. Five songs per ride, drawn from songs that can each give all 55 base floors (the list is frozen in `daily.js`, so new data never reshuffles a Daily Ride): 30 written by hand, plus the biggest hits from Billboard's year-end charts, mostly from 2000 to today, with only the most famous from the '80s and '90s.

| Zone | Starts at floor |
|---|---|
| Condemned Lobby | 0 |
| Walk-up Offices | 10 |
| Grand Hotel | 25 |
| Sky Tower | 45 |
| Penthouse Suites | 70 |
| Orbital Deck | 100 |
| Spirit Realm | 150 |

## Two ways to ride

- **Daily ride**: the same five songs for everyone, one try per day (leaving halfway still counts). It builds a streak, shown on the result screen with a flickering 8-bit flame that grows and takes a higher zone's colours as the streak gets longer (1 day Condemned Lobby, 2 Walk-up Offices, 3 Grand Hotel, 5 Sky Tower, 7 Penthouse Suites, 14 Orbital Deck, 30 Spirit Realm; `js/streak-fire.js`). It has its own share text, so friends can compare floors. A new ride unlocks at midnight in your own time zone.
- **Unlimited ride**: five random songs, as many times as you like. It never uses today's daily songs, so it can't spoil them.

After a daily ride, two elevators side by side show how you did against **today's average rider**: both start on the ground floor and race up, the camera zooming out as the gap opens, past scenery that changes with altitude (city, clouds, space…, and above floor 150, past a shimmering veil where the stars stop, the Spirit Realm's bright bands with its record sun, music staffs and floating islands). The picture takes the building's place in the big scene area while that screen is up (the headline and the Skip / See your results button stay in the panel; on phones the scene box gets taller meanwhile). Like the building, it is drawn in whole-number pixel scales and fills its box, and it is laid out for whatever size that box is, so a wider window shows more sky and more buildings, not a stretched picture. Clouds drift across the full width at every zoom (zooming only makes them smaller): a pale, slow far layer behind the tower and a bigger, faster near layer in front of it, always behind the cars and their tags. *(For now the average is a placeholder: a made-up floor between 30 and 60, the same for everyone each day, until Upbeat collects real scores. See `Daily.averageFloor` in `js/daily.js`.)*

Click the **UPBEAT** logo any time to return to the lobby (mid-ride, it asks first). In the lobby, the big sign opens and closes the elevator doors.

## Your lobby

The title screen is a hotel lobby. A compact lit **UPBEAT** sign, framed in gold and centred above the elevator, is the first thing you see. Straight under it, over the scene, is one line: "Listen to five songs. Type what you know to climb higher." The elevator stands open below with your rider and the zone's plaque and floor display. On the carpet in front of it are the controls, with no panel behind them: one big gold **Play Daily Ride #N** button, and under it two quieter buttons, **Unlimited Ride** and **How to Play**. A strip of clear floor (about one button height on a desktop, less on a short screen) separates the elevator from the Play button, and the carpet darkens behind the buttons so they read in every zone. Once you've finished today's daily, the big button becomes **View today's result** and opens your saved result. **How to Play** opens three short paragraphs and a **Got it** button that fit a phone screen without scrolling. Under them, **Floor rewards** starts collapsed; opening it shows the floor table, the zones and how to upgrade your lobby, all built from `config.js` so they always match the game. There is no stats line on the lobby: your streak is on the Daily result screen and your best Unlimited ride is on the Unlimited result screen. One small **Settings** button in the footer opens a panel with **Change rider** and two volume sliders, **Music volume** (default 50%) and **Sound effects** (default 70%; all the way left turns effects off), all remembered, so the rider and the elevator stay in view with no sign floating beside them. Settings and How to Play both close back to the same lobby (Close or Got it, Esc or a click outside) without starting a ride. The iTunes credit stays in the footer, next to Settings. During a ride the same two sliders sit in the footer instead. The lobby fits one screen with no scrolling from a desktop down to a small phone: the lobby shrinks its pixels to give the elevator room, and drops the zone's plaque only when the room is really tight (`chooseLobbyFit` in `js/lobby.js`).

The lobby has seven looks, one for each zone of the building, from a condemned lobby with a rusty cage elevator, through an orbital space station, up to the Spirit Realm. Which one you get depends on how high your most recent daily ride climbed, so a great daily earns you a renovation.

Each time you walk in, the elevator dings and its doors slide open to greet you, and they stay open. Click the button beside the elevator, or the **UPBEAT** logo, to close them; click again to open them. Hang around and each lobby has its own surprise: a rat scurries through the condemned lobby, the office phone rings (nobody answers), the Grand Hotel's piano plays a waltz by itself, a helicopter flies past the Sky Tower's windows, champagne pops in the Penthouse, the Orbital Deck's robot receptionist chirps hello, and a harp beside the Spirit Realm's elevator plays itself (each string jumps and glows gold as the harp sound's sweep reaches it, then a few firefly notes rise from it as the high chord rings; with reduced motion the strings only light up and the notes glow where they hang). Don't want to wait? Click them: the crates (where the rat hides), the phone, the piano, a Sky Tower window, the champagne, the harp, or the receptionist.

**The Spirit Realm's lobby** is as bright as the ride up there: pearl and cream walls lit from above (stepped bands with a checkered dither, little gold lamps), a gold dado rail and slim pearl columns, a faint music staff flowing across the wall, arched gold windows onto the realm's sky (a floating island with a blossom tree, or the golden record rising like a sun over the clouds), a floor of full, bright cloud banks drifting slowly with a path of soft gold light from the elevator, and the ride's musical things for furniture (a saxophone, spinning records, song spirits). The elevator's frame has a gentle gold glow with firefly notes (gold, lilac and rose) drifting up beside it, its doors carry gold notes, and the sign is a pearl plaque with lilac letters. The ghost receptionist glows softly against the light wall, with a glowing guest book whose pages turn now and then, and a crystal bell that rings with a crystal chime; its voice blips are airy and soft. The page's own text gets dark lilac with a pearl glow (the line under the sign) or a soft lilac backing (the buttons, the footer) in this lobby only, and the patch behind the buttons is a soft lilac-grey. With reduced motion the clouds, the staff and the fireflies hold still (only brightness changes) and no pages turn. (Browsers stay silent until you click or press a key, so the very first ding after opening the page may be quiet.)

**The front desk.** Every lobby has someone behind its desk, seen from the chest up: a skeleton in a moth-eaten vest (Condemned Lobby; its jaw clacks, and now and then it nods off and a cobweb appears), a tired temp with a headset and a coffee mug (Walk-up Offices; sips, types, and when the phone rings glances at it and pointedly doesn't answer), a mustached concierge in a red jacket with gold epaulettes (Grand Hotel; straightens his bow tie), a sleek receptionist with an earpiece and a tablet (Sky Tower; taps the tablet, touches the earpiece), a butler with a silver tray (Penthouse Suites; the champagne bottle stands on his tray, and he's the one who pops it), the robot (Orbital Deck) and the ghost (Spirit Realm). They all blink and breathe, and look up when someone rings. Each desk has a bell at the elevator end (brass; rusty in the Condemned Lobby, sleek in the Orbital Deck, crystal in the Spirit Realm): click or tap it, or the receptionist, and it dings with a sound of its zone and they answer in a speech bubble, a line or two in their own voice, typed out with little voice blips and read out to screen readers. Rings closer together than 0.6 s are ignored, and one bubble shows at a time (about 4 s, or until the next ring; tap it to put it away). The bubble sits above the receptionist with its tail pointing at them, and moves wherever it fits so it never covers the Play buttons, Settings or the logo. What they say: about you (your streak, your last daily floor, whether today's daily is done, the floor that earns the next lobby), tips (connections pay the most, one year guess per song, the Swap pass, Close Doors, misses cost nothing) and small talk, about 16 lines each, with no repeats until a character has said them all (remembered in this browser). Three lines are said once, unprompted, when you walk in: a welcome on your very first visit that points you at Play, the news when your lobby is renovated, and an apology when it's downsized. With reduced motion they only blink and the text appears at once; with sound effects off the bell is silent but the bubble still shows. The lines live in `js/talk.js`: edit them there (each line is two parts of at most 40 characters, and `{floor}`, `{streak}`, `{next}`, `{nextName}` and `{when}` are filled in). To see any lobby without earning it, open the game with `?lobby=0` to `?lobby=6` on the address (nothing is remembered and nothing is said unprompted in that mode).

## On a phone

Most daily players are on phones, so a song works a little differently there (desktop is unchanged; this is all in `js/game.js` under "phones", with the layout in `css/style.css`):

- **The keyboard opens on the tap that starts a song** (Play, Unlimited Ride, Next song, Ride again, Swap, Play music), with the cursor in the guess box. iPhone only opens the keyboard when a text box gets focus during a tap, and the guess box is still disabled (or on another screen) then, so the tap focuses a hidden stand-in box (`#keyboardKeeper`); when the music starts, focus moves to the guess box and the keyboard stays up. Anything typed before the music starts is thrown away. Tapping **Need an idea?** or **Swap** doesn't close the keyboard.
- **No zoom:** the guess box is 16px on touch screens (iPhone zooms into anything smaller). The pixel font is drawn on an 8px grid, so 16px is one of its sharpest sizes. The return key says **Go**.
- **While the keyboard is up**, the page fits the visible area above it (`visualViewport`): a strip of the building centred on the car, with the song line, banked floors and timer over it; the guess box; the latest message; the buttons; then what you've found, newest first, which scrolls. With the phone on its side, the strip moves to the left; on a very short screen it's dropped. When the keyboard closes (Close Doors, the recap, the final screen) the normal layout comes back.
- **Share** opens the phone's share sheet with the same text (cancelling it is fine); desktop copies to the clipboard as before, and so do phones without a share sheet.
- **Vibration:** a short tap (15 ms) for each right answer, nothing on a miss, on phones that can (Android; iPhones can't). Settings has a **Vibration** on/off switch on those phones only, on by default.

## Play it on your computer

1. Download this folder (on GitHub: the green **Code** button, then **Download ZIP**, then unzip it).
2. Double-click `index.html`. It opens in your browser. No installing anything.

You need an internet connection, because the song previews stream from iTunes.

## How the code is organised

Plain HTML, CSS and JavaScript. No frameworks and no build step, so every line you read is a line the browser runs.

| File | What it does |
|---|---|
| `index.html` | The page: every screen (title, round, summary, final) and the order the scripts load in |
| `css/style.css` | The 8-bit look, plus seven colour themes that switch as you climb |
| `js/config.js` | **Start here.** Rounds, timer, point values, and the building's zones |
| `js/songs.js` | The 30 hand-made songs, and what each guessable fact means |
| `js/songs-charts.js` | The 1,000 chart hits, generated from Wikipedia (don't edit by hand) |
| `js/songs-bonus.js` | Bonus answers for each song (album tracks, band members, samples), generated by `tools/build-bonus.js` |
| `js/daily.js` | Picks the same five songs for everyone each day (and today's placeholder average), with no server |
| `js/match.js` | Decides if a guess is right (typos, "the", accents, years, lists of names) |
| `js/artist-names.js` | The names players call artists: nicknames, and which artists are people (whose surname counts) or bands |
| `js/itunes.js` | Finds each song's 30-second preview with Apple's free iTunes Search API |
| `js/mixer.js` | The one sound mix: music and effects channels, master volume and a gentle limiter; each song fades in, and its loudness is measured and evened out (see **Sound** below) |
| `js/beat.js` | Follows the music the player hears (loudness, bass/mid/treble, kick hits, tempo and beat) so the building can move to it (see **Moving to the music** below) |
| `js/sound.js` | Chiptune sound effects made in code, with no audio files (dings, doors, the lobby piano…); they play through the mix's effects channel |
| `js/elevator.js` | Draws the building and the elevator on a tiny 144×192 canvas |
| `js/avatar.js` | Your rider (male or female, in the shared Record Shop Regular outfit): steps out of the lobby elevator and leans on the wall, then vibes in the car while a song plays, headphones on, with short reactions (`AVATAR_REACTIONS`) |
| `js/residents.js` | The people on the car's floor during a song, one kind per zone (janitor, office worker, bellhop, businessperson, party guest, astronaut), drawn from small text pictures, with their bob, step, blink and "!" |
| `js/spirit.js` | The Spirit Realm's look (floor 150 and up): its palette, the sky's stepped bands, the record sun, the music staff's wave, and its little pictures (the saxophone, song spirits, the harp, the ghost); `elevator.js` draws the building with them, `lobby.js` the bright lobby and `compare.js` the VS screen's sky above 150 |
| `js/lobby.js` | Draws the hotel lobby behind the title screen, in seven styles, with the arriving elevator and each lobby's surprise; also works out how big to draw it for the room the page leaves |
| `js/receptionist.js` | The five drawn receptionists (skeleton, temp, concierge, Sky Tower receptionist, butler) with their blinks, breathing and idle moves, and the desk bells |
| `js/talk.js` | Everything the receptionists say, per lobby, and how a line is picked (no repeats until all are said) |
| `js/compare.js` | The two-elevator "you vs. today's average" animation after a daily ride (any canvas size; `resize()` lays the scenery out again) |
| `js/streak-fire.js` | The Daily streak's animated flame, sized and coloured by streak length |
| `js/game.js` | Runs the game: rounds, the timer, your discoveries, the recap board, and the screens |
| `tests/match.test.js` | Automatic checks for the guess logic and the song data |
| `tests/bonus.test.js` | Automatic checks for the album tracks, band members and samples, the stricter autocorrect and the bonus data |
| `tests/daily.test.js` | Automatic checks for the daily song picker |
| `tests/avatar.test.js` | Automatic checks that your rider fits in the car and stands on the floor in every pose and reaction, wears the headphones round the neck or on the ears (band, a cup each side) at every size, holds them on the way, and that each reaction reads at car size |
| `tests/mixer.test.js` | Automatic checks of the loudness nudge limits and the no-Web-Audio fallback (fades on the element's volume) |
| `tests/sound.test.js` | Automatic checks of the climb's sounds: the classic blips and their softening each zone's short sting cutting off the last; the Spirit Realm's harp-strum ding, crystal desk bell and airy ghost voice; the ringing chord (at most five notes in an open stack of fifths, quiet, fading with the music, none with effects off); and every other zone's dings, bells, voices and chimes exactly as before |
| `tests/elevator.test.js` | Automatic checks that the ride elevator's doors close and open where the car stands, stay shut while held, and still close for a ride up; and that a big answer's camera kick is short, doesn't stack, and is off with reduced motion; the close-up steps in and out in whole numbers (a cut with reduced motion), and the rider's reactions end by themselves |
| `tests/fire.test.js` | Automatic checks that the streak flame climbs the zones and grows |
| `tests/beat.test.js` | Automatic checks of the beat tracker on made-up songs (`tests/beat-songs.js`: pop, dance, a fast one, boom-bap, trap, a ballad, a quiet intro, a tempo change, no drums, silence): the tempo, how fast it locks on, where the beats land, the delay for Bluetooth, the cost |
| `tests/vibe.test.js` | Automatic checks of the building moving to the music: the rider and speakers on the beat, notes on the beats, reduced motion, no Web Audio, settling when the song stops |
| `tests/lobby.test.js` | Automatic checks for how the lobby is sized to the screen and that the opening copy, the Settings dialog, the controls and the speech bubble are in place |
| `tests/spirit.test.js` | Automatic checks of the Spirit Realm: its palette and sky bands with their dither, accents that show on the pale sky (never white or mint), open air (no walls, no stars), the veil before the first crossing, the arrival (streaks only on the way up, one soft flash, a quick one on the fast replay, a fade with reduced motion), covers that load safely or are left out, every moving part inside its live box, and the bright lobby: pearl walls with no stars or dark sky, the windows and the staff, drifting cloud banks (still with reduced motion), the lilac-grey patch behind the buttons, the sign and doors, the harp plucked in order with its sound and its few firefly notes, and the glowing ghost with its turning guest book |
| `tests/residents.test.js` | Automatic checks that each resident stands on the floor at the rider's size, blinks with only the eyes, bobs and steps by one pixel, mirrors in the left room; and that in the building they're only on the car's floor while it stands there for a song, in the close-up's view and clear of the shaft and the plate, move on the beat (not in unison), only blink with reduced motion, show the "!" only on a big answer, stay inside their live boxes, and change nothing with `CONFIG.residents` off |
| `tests/receptionist.test.js` | Automatic checks that each receptionist fits behind the desk and leaves the bell free, blinks with only the eyes, breathes and looks up, shows each idle move, keeps still with reduced motion, and that the bells differ by zone |
| `tests/talk.test.js` | Automatic checks of the lines: about 16 per character, none over 40 characters even with long numbers filled in, no daily spoilers or guilt-tripping, and no repeats until every line has been said |
| `tools/` | The scripts that collected the chart hits (see `tools/README.md`) |

### Follow one round through the code

1. **Daily ride** or **Unlimited ride** is clicked → `startGame()` in `game.js`. For a daily ride, `Daily.songOrder()` in `daily.js` turns today's date into the same song list everyone gets; then `pickSongs()` asks `itunes.js` for previews.
2. `startRound()` turns the song into hidden "slots" (the facts to find) with `buildSlots()` from `match.js`, then plays the music.
3. Each time you press Enter → `onGuess()` → `scoreGuess()` in `match.js` decides what you found and what it's worth (the year's best award, the two paid connections). Titles and albums are checked before years, so "1999" can score a song called 1999 without using up your year guess.
4. Right answers call `award()`, which banks the floors (you'll see the total next to the song number), and `celebrate()`, which makes each one an event (see **A right answer** below). While the song plays, the elevator waits with its doors open and its speakers sending out music notes.
5. Time runs out, you press Close Doors, or you find everything → `endRound()`: the doors close (`elevator.closeDoors()`, with the door sound), at once for Close Doors and after a short pause (`CONFIG.readPause`) otherwise, so "Time's up!" can be read. Close Doors is then disabled for that song. Once they're shut, `rideUp()`: with floors banked, the elevator `goTo()`s the new floor and the doors open on arrival; with nothing banked, it stays put with the doors shut and the recap follows after `CONFIG.shutPause`. The next song opens the doors (`elevator.openDoors()`) as its music starts. As it passes each floor, `onFloorPass()` checks whether you've reached a new zone and re-themes the page. Then `showSummary()`.

### Drawing (and keeping it cheap)

The building, the lobby and the VS picture are drawn with lots of small rectangles, so they're careful not to draw more than they need (`js/elevator.js`, `js/lobby.js`, `js/compare.js`):

- **Only what can be seen, only as often as needed.** `createFrameLoop` (in `elevator.js`) runs each animation and sleeps between drawings instead of waking every display frame; nothing runs while the tab is in the background. The building runs at about 30 frames a second while it stands still and at full speed while the car moves or its doors slide; `game.js` calls `elevator.pause()` in the lobby and behind the VS picture and `elevator.resume()` after, and it carries on where it was. The VS picture also runs at full speed only while the cars climb. The lobby keeps its own pace (about 12, or 25 while something moves). Everything moves by the clock, so speeds are the same at any frame rate.
- **Still parts drawn once.** The first time a floor comes into view, its still parts (walls, wallpaper, furniture, slab, shaft, number plate) are painted into small offscreen pictures; after that each frame copies them in and draws only the moving parts on top. In `paintFloor()`, anything that moves is wrapped in `live(() => ..., [x, y, w, h])`, the box being everywhere it can ever draw, with any random numbers drawn just before it. **To add an animated thing to a floor** (a light on the beat, a new character), do the same: it then costs only its own drawing. The lobby keeps its wall and floor as pictures in the zones where they don't move, and the VS screen keeps its sky while the camera stands still.
- **Moving only with the music.** A part that moves only to the music (the zone lights reacting to the beat, the number plates' glow) is `live(() => ..., box, true)` and draws nothing otherwise. Each floor is recorded without those parts (exactly the picture it always was) and, once the lights react, with them; so the building costs no more than before while no music plays.
- **Pixel for pixel the same.** Moving parts go on top of the still picture only where nothing still covers their box; otherwise they're drawn between two pictures, in their original place. See-through things are always drawn as before. `checkLiveBoxes()` lets a test confirm every moving part stays in its box.

### Sound

Music and sound effects share one Web Audio mix (`js/mixer.js`):

```
<audio> preview → analyser → level → fade → muffle → music volume ─┐
sound effects ─────────────────────────────────────→ effects volume ─┴→ master → limiter → speakers
```

- **Two sliders.** Music (default 50%) and Sound effects (default 70%; 0 is off). Both save. A one-time update (settings version 2) moved players still on the old 80% music default to 50% and turned the old effects Off switch into the slider at 0; anything else they'd chosen stayed.
- **Fades.** Each song fades in from silence over 1.2 s (the timer starts as before) and fades out over 0.8 s with smooth gain ramps.
- **Evening out loudness.** iTunes previews are mastered at very different levels (about 9 dB apart). The analyser measures each preview's average level in its first 1.5 s and nudges it toward −16 dB, by no more than −6 dB down or +3 dB up, glided in so it can't be heard; it resets for each song. The analyser sits before every gain, so it hears the preview as mastered: `Mixer.musicAnalyser()` is there for anything else that wants to follow the music (say, a building that reacts to the beat).
- **The ride at the end of a song** sounds as if the music is still playing outside the elevator. The song keeps playing (it loops) through the read pause; as the doors close, `Mixer.muffle(1, 0.45)` sweeps a lowpass down to 600 Hz and drops the music 6 dB, in step with the doors; on the climb it stays muffled and `Mixer.fadeTo(level, seconds, then)` fades it over the ride (`elevator.rideTime()` says how long the climb will take), silent as the car dings (a short climb still fades over at least a second). With nothing banked, it fades over a second once the doors are shut. `MIX.rideEndLevel` (0) is where it fades to: above 0, it would keep playing quietly under the recap. `Beat.songEnding()` is called as the fade starts, so the building settles with it; while it's muffled the lights and the roof equalizer react at a little over half strength, and the speakers send out no notes (the doors are shut). The next song starts clear. **Without Web Audio** it's the plain fade-out at the end of the song, as before. *(Fixed along the way: a fade or a slider move that came long after the last one used to jump most of the way at once, because a Web Audio ramp starts from the previous change; the mixer now marks where it starts.)*
- **The floor blips** are the classic ones: a pitch for each floor, repeating every 12 floors, softening on long climbs.
- **Zone stings.** Entering a new zone on the climb plays about a second of that zone's lobby surprise, quieter (`Sfx.sting(tier)`): the office phone's double ring, the hotel waltz's opening flourish, a helicopter whooshing past, a champagne pop and clink, the robot's chirp, a short harp sweep. They're their own sound group (`'sting'`), so leaving the lobby doesn't hush them, and a new one cuts off the last. The banner stays; the PERFECT fanfare is unchanged.
- **Limiter.** A gentle DynamicsCompressor on the master catches peaks, so music and effects can't stack up into something harsh.
- **Effects levels** are set to sit under the music at the default volumes (the right-answer chime too: it's a bell, not a fanfare). The frequent ones are the softest: floor blips are soft triangle waves (a few octaves of one note) that get quieter over a long climb (down to half), and the countdown tick is a filtered square wave.
- **Without Web Audio** (or if a preview can't be routed), the `<audio>` element's own volume is used, with the same fades in small steps. iPhones ignore that volume, which is why the mix normally goes through Web Audio (Apple's preview server allows it with CORS).

### A right answer

Each right answer that earns floors (in `game.js`, under "a right answer is an event"; misses, repeats and "already found" stay quiet, as before):

- **A chime** (`Sfx.chime(size, step, tier, at)` in `sound.js`, through the effects channel): one note for a small answer (2–4 floors), two for a medium one (5–8: the song, the album, a deep cut), a bright little chord for a big one (a connection, 12, or the exact year, 8). Each answer in a song starts one step higher on a pentatonic scale, so a good song plays a rising tune; it starts again at the bottom each song. The bell follows the zone: slightly rusty in the Condemned Lobby, warmer and brassier higher up, a synth bell in the Orbital Deck, a harp in the Spirit Realm (where each answer's note also joins the ringing chord, see the Spirit Realm above). Several close together each get a little quieter.
- **On the beat.** If the beat is locked and the next one is 0.25 s away or less (`Beat.secondsToNextBeat()`), the chime is scheduled on it (`Beat.nextBeatTime()`) and the visuals wait for it too (plus the output latency, so they land when it's heard). Otherwise everything happens at once. Nothing waits longer than 0.25 s, and the song ending or Close Doors lands any answer still waiting straight away.
- **"+N" flies from the car** (`elevator.carPoint()`, converted to page pixels) to the floor display in the header, which bumps when it lands; when the header is hidden (phone, keyboard up), to the banked counter. Its colour is the answer's, bigger answers get bigger text, and quick answers each pop out a lane lower than the ones still waiting, so they don't overlap (they fly off top first).
- **The car reacts** (`elevator.cheer(colour, notes)`): its ceiling light flashes in the answer's colour and the speakers puff out a burst of notes (more for bigger answers). An answer of 8 floors or more also kicks the camera down a game pixel or two for 0.15 s (`elevator.kick(px)`); kicks closer than 0.45 s apart don't add up into a shake.
- **Reduced motion:** no camera kick and no flying: the "+N" fades in and out at the car. The chime and the buttons stay. **Effects volume 0:** silent, everything else as above.

### Moving to the music

While a song plays, the building follows the real music (`js/beat.js`, read by `elevator.js` every frame it draws):

- **What it hears.** `Beat.update()` reads the music analyser (before every gain, so the volume slider, even at 0, changes nothing) and fills in `Beat.state`: `level` (loudness 0–1, against this song's own loud parts), `bass`/`mid`/`high` and 7 `bands`, the kick and bass `hits`, and once it has the tempo, `locked`, `bpm`, `confidence`, `beat` (0–1 through the beat), `bar` (counts beats) and `pulse` (1 on each beat, dying away). Before it locks on, or when it loses the beat (no drums, a quiet bit), `bar` and `pulse` follow the hits themselves, so nothing freezes and nothing pretends a tempo. When the song fades or stops, `presence` settles calmly to 0 and everything with it.
- **How.** Hits are sudden rises in the bass (35–160 Hz) and, counting less, the mids, against thresholds that follow the song; each hit's time is found in the raw audio to a couple of milliseconds. A few times a second every tempo from 70 to 180 BPM is scored by how well the last 8 seconds of hits line up on it (and on its eighths and sixteenths), with a mild preference for tempos near 115; a half-time feel picks the slower tempo. Three estimates that agree lock it on; after that each hit nudges the beat like a hand on a metronome. A different tempo takes over only once the hits stop fitting the old one.
- **Timed to what's heard.** The visuals run behind the analyser by the browser's `outputLatency` + `baseLatency` (a Bluetooth headset can add a good fraction of a second), so they land when the sound reaches the ears.
- **`Beat.nextBeatTime()`** gives the next beat in AudioContext time (or null): a sound effect started then lands on the beat.
- **What moves.** The speakers pump on the beat (harder when it's loud); notes come out on the beats (two when it's loud, every other beat when it's quiet); the rider dances to the beat and bar, bigger when it's loud (`drawAvatar`'s `intensity`); each zone's lights react in their own way (Condemned bulbs stutter, office tubes buzz brighter, hotel sconces glint, Sky Tower strips glow, the Penthouse chandelier sparkles, the Orbital neon pulses; in the Spirit Realm the firefly notes glow, the harps' strings shimmer and the staffs' notes step); the floor number plates glow faintly on each beat; a 5-bar equalizer in the zone's colour sits on the car's roof, above the floor number. In the panel the timer bar brightens with the bass and the guess box glows faintly on the beat (only light, outside the text). In a song's last five seconds the lights turn red-amber and pulse on each beat; the countdown ticks are unchanged.
- **Reduced motion:** only brightness and colour change (no pumping, bouncing or dancing). **Without Web Audio:** the old steady 120 BPM clock, exactly as before. **No music** (the lobby, between songs): exactly as before.
- **Cost** (CPU slowed 4×): reading the analyser ≈ 0.15 ms a frame, the listening itself ≈ 0.02 ms, plus ≈ 0.3–0.7 ms on the two to four frames a second that re-estimate the tempo.
- **On real songs.** 51 previews from the pool were played through it in Chrome: steady 4/4 songs lock on in about 3 seconds at the right tempo. The hard ones: songs without drums (a piano ballad gives a wandering guess), 6/8 and 12/8 songs (*Perfect* reads 95, the figure Spotify gives, not its 63 felt pulse), dancehall's 3-3-2 rhythm (*Shape of You* can drift to 72), and half-time hip-hop, which often reads at double (*HUMBLE.* 150, *Lose Yourself* 171: still on every beat, twice per felt beat).

## Good first changes to try

- Make rounds shorter: in `js/config.js`, change `roundSeconds: 30` to `20`.
- Make connections worth more: change `connection: 12` in `FLOORS` (and the 55 in the tests).
- Add a song: copy one of the entries in `js/songs.js`, change the facts, then run the tests (below) to catch mistakes.
- Restyle a zone: find `body[data-tier="2"]` in `css/style.css` and change its colours.

## Run the tests

If you have [Node.js](https://nodejs.org) installed:

```
node tests/match.test.js
node tests/bonus.test.js
node tests/daily.test.js
node tests/avatar.test.js
node tests/lobby.test.js
node tests/receptionist.test.js
node tests/residents.test.js
node tests/spirit.test.js
node tests/talk.test.js
node tests/compare.test.js
node tests/fire.test.js
node tests/elevator.test.js
node tests/mixer.test.js
node tests/beat.test.js
node tests/vibe.test.js
node tests/sound.test.js
```

They check the guess logic, that no song's answers accidentally match each other (for example, a nickname that's also an album title), and that the daily picker gives everyone the same songs without repeats.

## Put it online (free)

This repo can be hosted on **GitHub Pages**: on GitHub, open **Settings → Pages**, set **Source** to *Deploy from a branch*, pick `main` and `/ (root)`, and save. After a minute it's live at `https://<your-username>.github.io/upbeat/`.

## ⚠️ Before Upbeat goes fully public: music rights

The 30-second previews come from Apple's iTunes Search API. That's fine for building and testing, but Apple's terms say previews are meant to promote music sales, not to power entertainment. Before a real public launch, Upbeat needs a properly licensed music source. This is the biggest non-code task on the road to launch.

The song facts come from Wikipedia (the 30 hand-made songs were checked against it too), which is usually right but not always.

## Ideas for later

- A building for each genre (hip-hop, rock, country…)
- Hints that cost floors
- A leaderboard (this needs a small server)
- Doors that slide open between songs

## Credits

Song previews provided courtesy of iTunes. Chart hits and song facts from [Wikipedia](https://en.wikipedia.org) (CC BY-SA) and [Wikidata](https://www.wikidata.org). Pixel font: [Press Start 2P](https://fonts.google.com/specimen/Press+Start+2P) by CodeMan38 (SIL Open Font License). 
