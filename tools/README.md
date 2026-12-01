# Tools: how the 1,000 chart hits were made

`js/songs-charts.js` isn't written by hand. It's generated in three steps.

## 1. Collect the raw facts (in a browser)

`collect-chart-songs.js` gathers everything from public sources:

- **Billboard's year-end Hot 100**, as listed on Wikipedia: the top 48 songs of every year from 2000 on, the top 10 of each year from 1980 to 1999, and this year's top-ten hits.
- **Each song's Wikipedia article**: the infobox (title, artist, album, release date, genres, writers, producers) and the first lines of the article.
- **Wikipedia page views** from the last 60 days, as a measure of how well-known a song is today.
- **Wikidata**: each performer's Apple Music id, birth name and other names.
- **Apple's iTunes API**: each performer's most popular tracks, to find the song's 30-second preview.

To run it, open any web page, open the browser's developer console, paste the whole file in and press Enter. After about half an hour it downloads `upbeat-songs.json`.

## 2. Build the song list (with Node)

```
node tools/build-chart-songs.js ~/Downloads/upbeat-songs.json
```

`build-chart-songs.js` reads the raw facts and:

1. pulls the facts out of each infobox (handling Wikipedia's lists, links and templates),
2. drops songs released before 1980, songs already in `js/songs.js`, songs without a preview, and a few with explicit titles,
3. leaves out credits that are the performer (you already score them as the artist) and, when there are plenty of well-known names, the obscure sample credits,
4. picks the Apple track that best matches the hit version (the album version, the clean version when there is one, not a live take),
5. keeps the 1,000 best-known songs. Songs from before 2000 only make it if they're about as well-known as the top 12% of the modern hits,
6. drops nicknames and genres that would make one guess fill two answers ("Dance" on a song by DNCE),
7. writes `js/songs-charts.js`.

## 3. Fill in cover versions and missing genres

Some hits were covers: Wikipedia's article on "I Will Always Love You" starts with Dolly Parton's original, not Whitney Houston's hit. Step 2 skips those and lists them, with any songs that have no genre, in `covers-todo.json`. `collect-covers.js` (another browser script; instructions at its top) fetches the hit version's facts and Apple's genre for those songs into `upbeat-covers.json`. Then build again with both files:

```
node tools/build-chart-songs.js ~/Downloads/upbeat-songs.json ~/Downloads/upbeat-covers.json
```

## 4. Country, record label and connections

Every song in a ride must be able to give all 45 floors: it needs the main artist's country, an album (or the record label, when the album shares the song's or artist's name, or is a soundtrack) and at least two connections (writers, producers, featured artists, samples, films/shows/games it was used in, or the original singer of a cover). `collect-extra.js` (a browser script; instructions at its top) reads each song's Wikipedia article and Wikidata for the label, samples, placements and where the artist is from, into `upbeat-extra.json`. Build with all three files:

```
node tools/build-chart-songs.js ~/Downloads/upbeat-songs.json ~/Downloads/upbeat-covers.json ~/Downloads/upbeat-extra.json --report
```

The build keeps only real placements (not talk-show performances, covers by a TV cast, parodies or videos "inspired by" a film), prefers songs that can give 45 floors, and lists the rest in `build-report.json` under `short`. Rides skip those songs. The hand-made songs in `js/songs.js` get the same facts written by hand (`handMade` in the report has what Wikipedia says about them).

Finally, run the tests (`node tests/match.test.js`) to catch answers that clash and songs that can't give 45 floors.

## 5. Bonus answers (album tracks, band members, samples, listening)

`js/songs-bonus.js` holds each song's bonus answers. It's built in two steps.

**Collect** (on GitHub's runners, which can reach Wikipedia and Apple): `tools/bonus/collect.yml` is a GitHub Actions workflow. Put it in `.github/workflows/` on a temporary branch with `tools/bonus/` and push; it runs

- `collect-wiki.mjs`: every song's Wikipedia article (from `tools/bonus/songs-min.json`), its album's and artist's articles, the articles of the songs it samples, Wikidata for band members (with their dates), and Apple's track and album data;
- `audio.py` (16 jobs in parallel): downloads the exact 30-second preview the game plays (US store) and runs PANNs sound-event detection (AudioSet classes, per second) and Whisper (medium) on overlapping 10-second windows (language and transcript);
- and commits the results to the branch as `out/`. `collect-audio2.yml` / `audio2.py` is a second listening pass with the Audio Spectrogram Transformer (5-second windows).

The Billboard Hot 100 history comes from [utdata/rwd-billboard-data](https://github.com/utdata/rwd-billboard-data) (`data-out/hot-100-current.csv`).

**Build** (with Node):

```
node tools/build-bonus.js <folder with out/ and songs-min.json> <hot-100-current.csv>
```

It writes `js/songs-bonus.js` and `tools/bonus-report.json` (what was left out and why, and coverage). What it does:

- **Album tracks**: the album article's *standard* track listing (not deluxe, bonus or regional editions). Left out: songs whose album is a greatest-hits collection, a live or remix album, a various-artists soundtrack, or another artist's album (a cover's article can describe the original's album); and the article must list the song itself, so it's the right album. The song, versions of it ("… (Remix)", a track whose note says it's a remix of the song), "Intro"/"Interlude"/"(Skit)"/"(Dialogue)" tracks are dropped; `match.js` also drops titles that would fill another answer. **Hit** = at least 10 weeks on the Billboard Hot 100 and a top-40 peak (by title and performer); everything else is a deeper cut. Billboard is the benchmark for every song, so a big hit outside the US that never charted there counts as a deeper cut.
- **Band members**: for a band (Wikidata "has part"), the members on the recording: listed in the song's Personnel section, or in the band when the song came out (joined before that year and left after it, by the band article's member list with every stint, or Wikidata for current members), or every member of a band whose line-up never changed. The band's namesake ("Daryl Hall" in Hall & Oates) is left out. `members-reviewed.json` adds performers checked by hand (uncredited lead vocalists like Aloe Blacc on "Wake Me Up").
- **Samples**: `samples-reviewed.json`, every sample link checked against the song's article: only what this recording samples or interpolates (not songs that later sampled it, remixes, covers or a sample of a sample), each with the sampled recording's artist.
- **Listening**: `listening.json`, every listening answer with its verdict and evidence. A language counts only when the clip's transcript shows a full sung or spoken line in it (read by hand; Whisper's language labels alone mislabel English as Korean, for example), and never the song's main language. A sound counts only when the song's article names it and a sound model hears it in the clip (`listening-candidates.js` lists the candidates). The models are much better at sleigh bells than at a sax in a dense mix, so many famous sounds aren't in their clip or couldn't be confirmed; a talk box can't be checked at all.

## Found a wrong fact?

Fix it on Wikipedia (that helps everyone), or add a hand-written entry to `js/songs.js`. Hand-written songs are never overwritten.
