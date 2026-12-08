/**
 * Performance budget check (docs/product/08_experience_and_brand.md §8.3; values in budgets.ts).
 * Headless Chromium with network and CPU throttling is a lab proxy for a mid/low-end Android
 * phone [GAP: not a real low-end Android phone]. `npm run test:budget` clears .budget/ and repeats
 * every test five times. Playwright gives each repeat its own worker, so every measurement is
 * appended to .budget/runs.jsonl and each worker rebuilds .budget/report.json from all of it:
 * after the last repeat, each row gives min / median / max over every run.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { budgets, mobileProfile } from '../budgets.ts';
import { kb, recordTransfers, sum } from './helpers.ts';

type Unit = 'bytes' | 'ms' | '';
const dir = join(import.meta.dirname, '..', '.budget');
const log = join(dir, 'runs.jsonl');
interface Line {
  name: string;
  value: number;
  budget: number | null;
  unit: Unit;
}
const append = (line: Line) => {
  mkdirSync(dir, { recursive: true });
  appendFileSync(log, JSON.stringify(line) + '\n');
};
const fmt = (n: number, unit: Unit) =>
  unit === 'bytes' ? kb(n) : unit === 'ms' ? `${Math.round(n)} ms` : n.toFixed(3);

/** A budgeted row: fails (softly) when this run is over budget. */
const record = (name: string, measured: number, budget: number, unit: Unit) => {
  append({ name, value: measured, budget, unit });
  expect
    .soft(measured, `${name}: ${fmt(measured, unit)} (budget ${fmt(budget, unit)})`)
    .toBeLessThanOrEqual(budget);
};
/** A reported row with no budget yet (a proposal, or attribution). */
const note = (name: string, measured: number, unit: Unit) => {
  append({ name, value: measured, budget: null, unit });
};

test.afterAll(() => {
  if (!existsSync(log)) return;
  const runs = new Map<string, { values: number[]; budget: number | null; unit: Unit }>();
  for (const text of readFileSync(log, 'utf8').split('\n')) {
    if (!text) continue;
    const { name, value, budget, unit } = JSON.parse(text) as Line;
    const row = runs.get(name) ?? { values: [], budget, unit };
    row.values.push(value);
    runs.set(name, row);
  }
  const report: Record<string, Record<string, string | number | boolean>> = {};
  for (const [name, { values, budget, unit }] of runs) {
    const s = [...values].sort((a, b) => a - b);
    const median =
      s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
    report[name] = {
      runs: s.length,
      min: fmt(s[0]!, unit),
      median: fmt(median, unit),
      max: fmt(s.at(-1)!, unit),
      budget: budget === null ? '(none)' : fmt(budget, unit),
      pass: budget === null ? true : s.at(-1)! <= budget,
    };
  }
  writeFileSync(join(dir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.table(report);
});

const settle = async (page: Page) => {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2500);
};

test('bytes on the wire: the page before interaction, and nothing more after it', async ({
  browser,
}) => {
  const idle = await browser.newContext({ viewport: mobileProfile.viewport });
  const i = recordTransfers(idle);
  const page1 = await idle.newPage();
  await page1.goto('/');
  await settle(page1);
  const before = await i.transfers();
  // the first scroll, then all the way through both motion sections
  await page1.mouse.wheel(0, 30);
  await settle(page1);
  const afterFirst = await i.transfers();
  await idle.close();

  const urls = new Set(before.map((t) => t.url));
  const added = afterFirst.filter((t) => !urls.has(t.url));
  const htmlCss = before.filter((t) => t.type === 'document' || t.type === 'stylesheet');
  const scripts = before.filter((t) => t.type === 'script');
  expect(
    before.filter((t) => /LadderScene|HeroScene|three/.test(t.url)),
    'no 3D code',
  ).toEqual([]);

  record('HTML + CSS (gzip)', sum(htmlCss), budgets.htmlAndCss, 'bytes');
  record('Everything before interaction', sum(before), budgets.initialPage, 'bytes');
  record('Page JS, all of it (gzip)', sum(scripts), budgets.pageJs, 'bytes');
  record(
    'JS loaded after the first interaction (gzip)',
    sum(added.filter((t) => t.type === 'script')),
    budgets.jsAfterInteraction,
    'bytes',
  );
});

interface Perf {
  lcp: number;
  cls: number;
  fcp: number;
  long: [number, number][];
}

const throttled = async (browser: Browser) => {
  const ctx = await browser.newContext({
    viewport: mobileProfile.viewport,
    isMobile: true,
    hasTouch: true,
  });
  await ctx.addInitScript(() => {
    const w = window as unknown as { __perf: Perf };
    w.__perf = { lcp: 0, cls: 0, long: [], fcp: 0 };
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) w.__perf.lcp = e.startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as (PerformanceEntry & {
        value: number;
        hadRecentInput: boolean;
      })[])
        if (!e.hadRecentInput) w.__perf.cls += e.value;
    }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) w.__perf.long.push([e.startTime, e.duration]);
    }).observe({ type: 'longtask', buffered: true });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries())
        if (e.name === 'first-contentful-paint') w.__perf.fcp = e.startTime;
    }).observe({ type: 'paint', buffered: true });
  });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: mobileProfile.rttMs,
    downloadThroughput: (mobileProfile.downloadKbps * 1024) / 8,
    uploadThroughput: (mobileProfile.uploadKbps * 1024) / 8,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: mobileProfile.cpuSlowdown });
  return { ctx, page };
};
const perfOf = (page: Page) => page.evaluate(() => (window as unknown as { __perf: Perf }).__perf);
const tbtOf = (long: [number, number][], from: number, to = Infinity) =>
  long.filter(([s]) => s >= from && s < to).reduce((t, [, d]) => t + Math.max(0, d - 50), 0);
const longTotal = (long: [number, number][], from: number, to: number) =>
  long.filter(([s]) => s >= from && s < to).reduce((t, [, d]) => t + d, 0);

test('lab vitals, throttled mobile: load, then scrolling through the hero and the floor', async ({
  browser,
}) => {
  const { ctx, page } = await throttled(browser);
  await page.goto('/', { waitUntil: 'load' });
  await page.waitForLoadState('networkidle', { timeout: 60_000 });
  await page.waitForTimeout(4000);
  const pre = await perfOf(page);
  record('LCP (lab, throttled)', pre.lcp, budgets.lcpMs, 'ms');
  record('CLS before interaction', pre.cls, budgets.cls, '');
  record('TBT before interaction (lab, throttled)', tbtOf(pre.long, pre.fcp), budgets.tbtMs, 'ms');

  // scroll from the top to the end of THE FLOOR HOLDS in wheel steps, as a visitor would
  const end = await page.evaluate(() => {
    const s = document.querySelector<HTMLElement>('[data-floor]')!;
    return s.offsetTop + s.offsetHeight;
  });
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number[] };
    w.__frames = [];
    const raf = (t: number) => {
      w.__frames.push(t);
      requestAnimationFrame(raf);
    };
    requestAnimationFrame(raf);
  });
  const t0 = await page.evaluate(() => performance.now());
  const steps = 60;
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, end / steps);
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(1500); // the last card settles
  const t1 = await page.evaluate(() => performance.now());
  const post = await perfOf(page);
  record(
    'TBT while scrolling the hero and the floor (lab, throttled)',
    tbtOf(post.long, t0, t1),
    budgets.tbtScrollMs,
    'ms',
  );
  note('(detail) long-task total while scrolling', longTotal(post.long, t0, t1), 'ms');
  record('CLS after scrolling through', post.cls, budgets.cls, '');
  const frames = await page.evaluate(
    ([a, b]) =>
      (window as unknown as { __frames: number[] }).__frames.filter((t) => t >= a && t < b),
    [t0, t1] as const,
  );
  note(
    '(detail) frames per second while scrolling [headless Chromium, not a real phone]',
    (frames.length * 1000) / (t1 - t0),
    '',
  );
  await expect(page.locator('[data-offer].is-down')).toHaveCount(3);
  await ctx.close();
});
