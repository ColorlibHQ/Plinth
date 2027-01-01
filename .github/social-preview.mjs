/**
 * Generates .github/social-preview.png — the image GitHub shows when this repo is
 * shared on social, in chat and in search previews.
 *
 * The card is the theme's own first screen: one product on a turning plinth, in front of
 * the color that belongs to it.
 *
 * 1280x640 at deviceScaleFactor 1. Do not render at 2x: GitHub caps the upload at 1MB
 * and the extra pixels buy nothing at this display size.
 *
 * There is no API for uploading it. Settings -> General -> Social preview, in a browser.
 *
 * Playwright is not a dependency of a Shopify theme, so point at an install elsewhere, and at
 * the folder with the demo shop's pictures:
 *
 *   PLAYWRIGHT_PATH="/path/to/playwright-core/index.js" PICTURES="/path/to/plinth-pictures" \
 *     node .github/social-preview.mjs
 */

import { writeFileSync, unlinkSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const pw = await import(process.env.PLAYWRIGHT_PATH || 'playwright');
const { chromium } = pw.chromium ? pw : pw.default;

const html = `<!doctype html><meta charset="utf-8">
<style>
  @import url('https://fonts.googleapis.com/css2?family=Dela+Gothic+One&family=Mona+Sans:wght@400;500&display=swap');
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { width: 1280px; height: 640px; overflow: hidden; position: relative; color: #17211c; background: #ffc629;
         font-family: 'Mona Sans', -apple-system, "Helvetica Neue", Arial, sans-serif; }
  .body { position: absolute; left: 72px; top: 68px; width: 720px; }
  .kicker { font-size: 27px; font-weight: 500; }
  h1 { font-family: 'Dela Gothic One', sans-serif; font-weight: 400; font-size: 178px; line-height: 1; letter-spacing: -.04em; margin: 22px 0 34px -8px; }
  p { font-size: 29px; line-height: 1.38; max-width: 560px; }
  .by { position: absolute; left: 72px; bottom: 60px; font-size: 20px; }
  .plinth { position: absolute; left: 776px; top: 518px; width: 440px; height: 86px; border-radius: 50%; background: #ffdf83;
            box-shadow: 0 10px 0 #dbae2a, 0 20px 0 #dbae2a, 0 30px 0 #dbae2a, 0 62px 34px rgb(23 33 28 / .2); }
  .plinth svg { position: absolute; left: 0; top: -177px; width: 440px; height: 440px; transform: scaleY(.195); }
  .plinth circle { fill: none; stroke: #17211c; stroke-opacity: .75; stroke-width: 9; stroke-dasharray: 1.6 9.4; }
  .plinth::after { content: ''; position: absolute; inset: 16px 92px; border-radius: 50%; background: radial-gradient(closest-side, rgb(23 33 28 / .5) 60%, transparent); }
  img { position: absolute; left: 770px; top: 14px; height: 572px; }
</style>
<div class="plinth"><svg viewBox="0 0 440 440"><circle cx="220" cy="220" r="210"/></svg></div>
<img src="${pathToFileURL(join(process.env.PICTURES, 'turn-fir-00.webp'))}" alt="">
<div class="body">
  <div class="kicker">Free Shopify theme</div>
  <h1>Plinth</h1>
  <p>For shops with one product. Customers turn it, take it apart and pick a color.</p>
</div>
<div class="by">Colorlib</div>`;

const tmp = join(here, '.social-preview.tmp.html');
writeFileSync(tmp, html);

const browser = await chromium.launch({ channel: process.env.CHANNEL });
const page = await browser.newPage({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 1 });
await page.goto('file://' + tmp, { waitUntil: 'load' });
// Resolves to a FontFaceSet, which cannot cross the bridge — await it inside the page.
await page.evaluate(async () => { await document.fonts.ready; });
await page.waitForTimeout(400);
await page.screenshot({ path: join(here, 'social-preview.png') });
await browser.close();
unlinkSync(tmp);

console.log('wrote .github/social-preview.png (1280x640)');
