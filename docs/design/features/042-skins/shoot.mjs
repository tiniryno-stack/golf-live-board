// Screenshots of prototype.html (one PNG per frame, true size 393 × 852 at 2×).
//   cd docs/design/features/042-skins && node shoot.mjs
// Fonts come from Google Fonts: without network the frames fall back to the system font.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright'); // npm install first (or a global Playwright)
const dir = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = [
  ['enter', '01-enter-skin', 1500],
  ['enter-won', '02-enter-won', 300],
  ['turn-won', '03-turn-won-coins', 2450],
  ['turn-won', '04-turn-won', 6000],
  ['turn-carry', '05-turn-carries-coins', 2050],
  ['turn-carry', '06-turn-carries', 6200],
  ['matches', '07-matches', 300],
  ['board', '08-board', 1200],
];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1320, height: 1000 }, deviceScaleFactor: 2, colorScheme: 'dark' });
for (const [id, name, wait] of SHOTS) {
  await page.goto(`file://${path.join(dir, 'prototype.html')}`);
  await page.waitForTimeout(wait);
  await page.locator(`#f-${id} .ph`).screenshot({ path: path.join(dir, 'screenshots', `${name}.png`) });
  console.log(name);
}
await browser.close();
