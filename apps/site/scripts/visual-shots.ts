/**
 * Review screenshots of the T8 sections for the owner (docs/design/screens/, not part of CI).
 * Serve the build first, then:
 *   node scripts/serve.mjs 4190
 *   node scripts/visual-shots.ts http://localhost:4190
 * JPEG at quality 78. Each width gets the hero, THE FLOOR HOLDS mid-fall and settled, and the
 * same section with reduced motion (the static layout).
 */
import { chromium, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const base = process.argv[2] ?? 'http://localhost:4190';
const out = join(import.meta.dirname, '..', '..', '..', 'docs', 'design', 'screens');
mkdirSync(out, { recursive: true });

const floorAt = async (page: Page, p: number) => {
  await page.evaluate((p) => {
    const s = document.querySelector<HTMLElement>('[data-floor]')!;
    scrollTo(0, s.offsetTop + (s.offsetHeight - innerHeight) * p);
  }, p);
};

const browser = await chromium.launch(process.env.CI ? {} : { channel: 'msedge' });
for (const [w, h] of [
  [360, 740],
  [1280, 800],
] as const) {
  for (const reduced of [false, true]) {
    const ctx = await browser.newContext({
      viewport: { width: w, height: h },
      deviceScaleFactor: w === 360 ? 2 : 1,
      reducedMotion: reduced ? 'reduce' : 'no-preference',
    });
    const page = await ctx.newPage();
    await page.goto(base + '/');
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts.ready);
    const shot = (name: string) =>
      page.screenshot({ path: join(out, `${name}-${w}.jpg`), type: 'jpeg', quality: 78 });
    if (!reduced) {
      await shot('hero');
      if (w === 360) {
        await page.evaluate(() =>
          scrollTo(0, document.querySelector<HTMLElement>('[data-phones]')!.offsetTop - 24),
        );
        await page.waitForTimeout(600);
        await shot('hero-phones');
      }
      // walk in, so each card is released by the scroll, then catch one mid-fall
      for (const p of [0.05, 0.12, 0.2, 0.3, 0.38]) {
        await floorAt(page, p);
        await page.waitForTimeout(120);
      }
      await page.waitForTimeout(150);
      await shot('floor-falling');
      await floorAt(page, 0.92);
      await page.waitForTimeout(1800);
      await shot('floor-settled');
    } else {
      await page.locator('[data-floor]').scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      await shot('floor-reduced-motion');
    }
    await ctx.close();
  }
}
// a short recording at 360 px: the hero, then THE FLOOR HOLDS from the line drawing to the
// rungs lighting (Playwright video, WebM)
{
  const ctx = await browser.newContext({
    viewport: { width: 360, height: 740 },
    recordVideo: { dir: out, size: { width: 360, height: 740 } },
  });
  const page = await ctx.newPage();
  await page.goto(base + '/');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1200);
  for (let i = 0; i < 12; i++) {
    await page.mouse.wheel(0, 60);
    await page.waitForTimeout(60);
  }
  for (let p = 0; p <= 1.0001; p += 0.02) {
    await floorAt(page, p);
    await page.waitForTimeout(70);
  }
  await page.waitForTimeout(1500);
  const video = page.video();
  await ctx.close();
  if (video) {
    const { renameSync } = await import('node:fs');
    renameSync(await video.path(), join(out, 'floor-holds-360.webm'));
  }
}
await browser.close();
console.log(`screens in ${out}`);
