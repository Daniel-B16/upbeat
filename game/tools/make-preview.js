#!/usr/bin/env node
/*
 * make-preview.js — makes preview.png, the 1200 x 630 picture a shared link shows
 * (the og:image / twitter:image in index.html).
 *
 * It's drawn by the game's own code: the Grand Hotel lobby from js/lobby.js (the
 * elevator, the receptionist and your rider), at 5 screen pixels to a game pixel,
 * and the UPBEAT logo set in the pixel font with the same CSS as the game's (the font
 * at 80px is 10 screen pixels to a font pixel, a whole 2 game pixels). Nothing is
 * seasonal: the winter decorations are switched off so the picture is always right.
 *
 * Needs Playwright and Chrome:   node tools/make-preview.js [out.png]
 *   CHROME=/path/to/chrome   (default: /usr/bin/google-chrome)
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = require(path.join(process.env.NODE_PATH || '/opt/npm-tools/node_modules', 'playwright')); }

const W = 1200, H = 630, SCALE = 5;
const TIER = 2;            // the Grand Hotel
const ELEVATOR_X = 860;    // the middle of the elevator doors, in screen pixels
const FLOOR_Y = 500;       // where the floor starts (a multiple of SCALE)

const scripts = ['config.js', 'avatar.js', 'residents.js', 'spirit.js', 'atmosphere.js', 'elevator.js', 'receptionist.js', 'talk.js', 'gold.js', 'lobby.js'];

(async () => {
  const out = path.resolve(process.argv[2] || path.join(ROOT, 'preview.png'));
  const browser = await playwright.chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => { console.error('page error:', e.message); process.exitCode = 1; });
  const fontUrl = 'file://' + path.join(ROOT, 'fonts', 'PressStart2P-Regular.woff2');
  const html = `<!doctype html><meta charset="utf-8">
<style>
  @font-face { font-family: 'Press Start 2P'; src: url('${fontUrl}') format('woff2'); }
  html, body { margin: 0; background: #1c0a0f; overflow: hidden; }
  #c { position: absolute; left: 0; top: 0; image-rendering: pixelated; }
  /* the hotel's sign, in the game's colours (body.in-lobby[data-tier="2"]): gold letters on a dark plaque with a gold rim */
  .plaque { position: absolute; left: 30px; top: 70px; width: 680px; box-sizing: border-box; padding: 34px 0 30px; text-align: center;
            background: #2a0a10; border: 10px solid #e2b448; box-shadow: inset 0 0 0 10px #050302, 10px 10px 0 rgba(0,0,0,.45);
            font-family: 'Press Start 2P', monospace; color: #e2b448; }
  .logo { margin: 0; font-size: 80px; line-height: 1; letter-spacing: 10px; text-shadow: 10px 10px 0 #050302; white-space: nowrap; padding-left: 10px; }
  .logo span { display: inline-block; }
  .logo-arrow { display: inline-block; fill: currentColor; filter: drop-shadow(10px 10px 0 #050302); }
  .tag { margin: 34px 0 0; font-size: 24px; line-height: 1; color: #fdf2d0; letter-spacing: 0; text-transform: none; }
</style>
<canvas id="c"></canvas>
<div class="plaque">
  <h1 class="logo"><span>U</span><span>P</span><span>B</span><span>E</span><svg class="logo-arrow" viewBox="0 0 7 7" preserveAspectRatio="none" shape-rendering="crispEdges"><rect x="3" y="0" width="1" height="2"/><rect x="2" y="2" width="3" height="2"/><rect x="1" y="4" width="5" height="2"/><rect x="0" y="6" width="7" height="1"/></svg><span>T</span></h1>
  <p class="tag">the song-guessing elevator</p>
</div>`;
  const file = path.join(require('os').tmpdir(), `upbeat-preview-${process.pid}.html`);
  fs.writeFileSync(file, html);   // (a file: page, so it may load the font from disk)
  await page.goto('file://' + file);
  for (const s of scripts) await page.addScriptTag({ path: path.join(ROOT, 'js', s) });
  await page.evaluate(async ({ tier, cx, floorY, scale, W, H }) => {
    await document.fonts.load("80px 'Press Start 2P'");
    Atmos.set(null);   // no season
    const canvas = document.getElementById('c');
    const lobby = createLobby(canvas, {});
    lobby.setTier(tier);
    lobby.setRider('female');
    lobby.layout(W, H, scale, { cx, floorY, doorH: 56, sign: true });
    lobby.arrive({ riderOut: true });
    // The arrow stands in for the A, sized to a real "A" exactly as alignLogoArrow() in game.js does
    const arrow = document.querySelector('.logo-arrow');
    const style = getComputedStyle(arrow.parentElement);
    const ruler = document.createElement('canvas').getContext('2d');
    ruler.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const a = ruler.measureText('A');
    const left = a.actualBoundingBoxLeft;
    const inkWidth = a.actualBoundingBoxRight + left;
    arrow.style.width = `${inkWidth}px`;
    arrow.style.height = `${a.actualBoundingBoxAscent + a.actualBoundingBoxDescent}px`;
    arrow.style.verticalAlign = `${-a.actualBoundingBoxDescent}px`;
    arrow.style.marginLeft = `${-left}px`;
    arrow.style.marginRight = `${a.width - inkWidth + left + (parseFloat(style.letterSpacing) || 0) - parseFloat(style.fontSize) / 8}px`;
  }, { tier: TIER, cx: ELEVATOR_X, floorY: FLOOR_Y, scale: SCALE, W, H });
  await page.waitForTimeout(3500);   // the doors open, the rider settles in
  await page.screenshot({ path: out, clip: { x: 0, y: 0, width: W, height: H } });
  await browser.close();
  fs.unlinkSync(file);
  console.log('wrote', out, `${W}x${H}`);
})();
