/**
 * The showcase's product shots: three real app screens at phone size, all on the app's own
 * made-up example deal. ladder: the price ladder. reply: the reader with T1's synthetic test
 * fixture as the client message. options: the ways to answer it. Writes
 * public/product/app-<id>.webp and the manifest src/lib/product-shot.json (size, screen, the
 * fixture used and a hash of each screen's source files).
 * Not part of the site build. Re-run it whenever one of those app screens changes:
 *   npm run shots:product
 * That builds the app, serves it on a free local port (4174), takes the shot and stops the
 * server. Set APP=http://… to shoot an app that is already being served instead.
 * The WebP is encoded by the browser itself (canvas.toDataURL), so no image library is needed.
 */
import { chromium } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixtureMessage, REPLY_FIXTURE, SHOT_IDS, shotSourceHash, type ShotId } from './shot-source.ts';

const site = join(import.meta.dirname, '..');
const LIMIT_KB = 80;
const SMALL = 480; // px wide
const PORT = 4174;

let server: ChildProcess | null = null;
let APP = process.env.APP;
if (!APP) {
  // vite preview of the built app (npm run shots:product builds it first)
  server = spawn(`npx vite preview --port ${PORT} --strictPort`, {
    cwd: join(site, '..', 'app'),
    shell: true,
    stdio: 'ignore',
  });
  APP = `http://localhost:${PORT}/`;
  const until = Date.now() + 30_000;
  for (;;) {
    try {
      if ((await fetch(APP)).ok) break;
    } catch {
      /* not up yet */
    }
    if (Date.now() > until) throw new Error(`the app preview did not start on ${APP}`);
    await new Promise((r) => setTimeout(r, 250));
  }
}
const stop = () => {
  if (!server?.pid) return;
  // the preview runs under a shell: stop the whole process tree
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(server.pid), '/T', '/F']);
  else server.kill('SIGTERM');
};

try {
  const browser = await chromium.launch(process.env.CI ? {} : { channel: 'msedge' });
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 760 },
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
  });
  const page = await ctx.newPage();
  const enc = await ctx.newPage();
  const settle = async () => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.mouse.move(0, 0);
    await page.waitForTimeout(200);
  };
  // encode in the page: PNG → canvas → WebP
  const webp = async (png: Buffer, width = 0) => {
    const { data, w, h } = await enc.evaluate(
      async ([b64, width]) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = width || img.naturalWidth;
        c.height = Math.round((img.naturalHeight * c.width) / img.naturalWidth);
        const g = c.getContext('2d')!;
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, 0, 0, c.width, c.height);
        return { data: c.toDataURL('image/webp', 0.78), w: c.width, h: c.height };
      },
      [png.toString('base64'), width] as const,
    );
    if (!data.startsWith('data:image/webp')) throw new Error('this browser cannot encode WebP');
    return { bytes: Buffer.from(data.split(',')[1]!, 'base64'), w, h };
  };
  const pngs = {} as Record<ShotId, Buffer>;

  await page.goto(APP);
  await page.getByRole('button', { name: 'Try an example deal' }).click();
  await page.getByRole('heading', { name: 'Your price ladder' }).waitFor();
  await settle();
  pngs.ladder = await page.screenshot({ type: 'png' });

  await page.getByRole('button', { name: 'Read their reply' }).click();
  const box = page.getByLabel('Paste what your client said');
  await box.fill(fixtureMessage());
  await page.getByRole('radio', { name: 'yes' }).check();
  await page.getByRole('button', { name: 'Read it' }).click();
  await page.getByText('What the rules read').waitFor();
  // the message and the first lines of what was read, together
  await page
    .locator('label', { hasText: 'Paste what your client said' })
    .evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY - 88));
  await settle();
  pngs.reply = await page.screenshot({ type: 'png' });

  await page.getByRole('button', { name: 'See your options for this reply' }).click();
  await page.getByRole('heading', { name: 'Your options' }).waitFor();
  await page.evaluate(() => scrollTo(0, 0));
  await settle();
  pngs.options = await page.screenshot({ type: 'png' });

  mkdirSync(join(site, 'public', 'product'), { recursive: true });
  const shots = [];
  for (const id of SHOT_IDS) {
    const { bytes, w, h } = await webp(pngs[id]);
    if (bytes.length / 1024 > LIMIT_KB)
      throw new Error(`${id} shot is ${(bytes.length / 1024).toFixed(0)} KB (limit ${LIMIT_KB})`);
    writeFileSync(join(site, 'public', 'product', `app-${id}.webp`), bytes);
    // a smaller copy for phones drawn small (the hero's back phones, narrow screens)
    const small = await webp(pngs[id], SMALL);
    writeFileSync(join(site, 'public', 'product', `app-${id}-${SMALL}.webp`), small.bytes);
    shots.push({
      id,
      src: `/product/app-${id}.webp`,
      small: `/product/app-${id}-${SMALL}.webp`,
      width: w / 2,
      height: h / 2,
      fixture: id === 'ladder' ? null : REPLY_FIXTURE,
      sourceSha256: shotSourceHash(id),
    });
    console.log(
      `app-${id}.webp ${(bytes.length / 1024).toFixed(1)} KB, ${w}×${h}; ${SMALL} px ${(small.bytes.length / 1024).toFixed(1)} KB`,
    );
  }
  await browser.close();
  writeFileSync(
    join(site, 'src', 'lib', 'product-shot.json'),
    `${JSON.stringify({ shots }, null, 2)}\n`,
  );
} finally {
  stop();
}
