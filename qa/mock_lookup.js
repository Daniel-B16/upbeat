// Playwright route handler that mocks iTunes /lookup?id=1,2,3 using SONGS' itunesId.
module.exports = (page) => async (route) => {
  const url = new URL(route.request().url());
  const ids = (url.searchParams.get('id') || '').split(',').map(Number);
  const cb = url.searchParams.get('callback');
  const songs = await page.evaluate(() => SONGS.map((s) => ({ id: s.id, itunesId: s.itunesId, a: s.artists[0].name, t: s.title, al: s.album })));
  const results = songs.filter((s) => ids.includes(s.itunesId)).map((s) => ({
    wrapperType: 'track', trackId: s.itunesId, trackName: s.t, artistName: s.a, collectionName: s.al,
    previewUrl: `https://audio.test/${s.id}.wav`, artworkUrl100: 'https://art.test/100x100bb.png', trackViewUrl: 'https://music.apple.com/x',
  }));
  globalThis.__lookupCalls = (globalThis.__lookupCalls || 0) + 1;
  await route.fulfill({ contentType: 'text/javascript', body: `${cb}(${JSON.stringify({ resultCount: results.length, results })});` });
};
