/**
 * Cost of the THE FLOOR HOLDS spike on the lab mobile profile of budget.spec.ts
 * (360 × 740, 4× CPU, 150 ms RTT, 1.6 Mbps). Serve the build first:
 *   node scripts/serve.mjs 4190
 *   node scripts/measure-floor-spike.ts http://localhost:4190 5
 * For each run: LCP, CLS and TBT before interaction, then a scripted scroll through the
 * section (wheel steps every 100 ms) with TBT, long tasks and rendered frames during it.
 * The same scroll with prefers-reduced-motion is the no-motion reference.
 */
import { chromium, type Browser } from '@playwright/test';
import { mobileProfile } from '../budgets.ts';

const base = process.argv[2] ?? 'http://localhost:4190';
const runs = Number(process.argv[3] ?? 5);
type Long = [number, number];

const once = async (browser: Browser, reduced: boolean) => {
  const ctx = await browser.newContext({
    viewport: mobileProfile.viewport,
    isMobile: true,
    hasTouch: true,
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  });
  await ctx.addInitScript(() => {
    const w = window as unknown as {
      __p: { lcp: number; cls: number; fcp: number; long: Long[]; frames: number[] };
    };
    w.__p = { lcp: 0, cls: 0, fcp: 0, long: [], frames: [] };
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) w.__p.lcp = e.startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as (PerformanceEntry & {
        value: number;
        hadRecentInput: boolean;
      })[])
        if (!e.hadRecentInput) w.__p.cls += e.value;
    }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) w.__p.long.push([e.startTime, e.duration]);
    }).observe({ type: 'longtask', buffered: true });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries())
        if (e.name === 'first-contentful-paint') w.__p.fcp = e.startTime;
    }).observe({ type: 'paint', buffered: true });
    const raf = (t: number) => {
      w.__p.frames.push(t);
      requestAnimationFrame(raf);
    };
    requestAnimationFrame(raf);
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
  const scripts: number[] = [];
  page.on('response', async (r) => {
    if (r.request().resourceType() === 'script')
      scripts.push((await r.request().sizes()).responseBodySize);
  });
  await page.goto(`${base}/spike/floor/`, { waitUntil: 'load' });
  await page.waitForLoadState('networkidle', { timeout: 60_000 });
  await page.waitForTimeout(4000);
  type P = { lcp: number; cls: number; fcp: number; long: Long[]; frames: number[] };
  const get = () => page.evaluate(() => (window as unknown as { __p: P }).__p);
  const pre = await get();
  const tbt = (l: Long[], a: number, b = Infinity) =>
    l.filter(([s]) => s >= a && s < b).reduce((t, [, d]) => t + Math.max(0, d - 50), 0);

  // scroll from the section's top to its end, in wheel steps
  const span = await page.evaluate(() => {
    const s = document.querySelector<HTMLElement>('[data-floor]')!;
    scrollTo(0, s.offsetTop - innerHeight * 0.5);
    return s.offsetHeight + innerHeight * 0.5;
  });
  await page.waitForTimeout(500);
  const t0 = await page.evaluate(() => performance.now());
  const steps = 60;
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, span / steps);
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(1500); // let the last card settle
  const t1 = await page.evaluate(() => performance.now());
  const post = await get();
  const frames = post.frames.filter((t) => t >= t0 && t < t1);
  const gaps = frames.slice(1).map((t, i) => t - frames[i]!);
  gaps.sort((a, b) => a - b);
  const down = await page.locator('[data-offer].is-down').count();
  await ctx.close();
  return {
    lcp: pre.lcp,
    cls: post.cls,
    tbtBefore: tbt(pre.long, pre.fcp),
    tbtScroll: tbt(post.long, t0, t1),
    longScroll: post.long.filter(([s]) => s >= t0 && s < t1).length,
    fps: (frames.length * 1000) / (t1 - t0),
    p95FrameMs: gaps[Math.floor(gaps.length * 0.95)] ?? 0,
    jsBytes: scripts.reduce((a, b) => a + b, 0),
    cardsDown: down,
  };
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
};

const browser = await chromium.launch();
for (const reduced of [false, true]) {
  const all = [];
  for (let i = 0; i < runs; i++) all.push(await once(browser, reduced));
  const row: Record<string, string> = {};
  for (const k of Object.keys(all[0]!) as (keyof (typeof all)[0])[]) {
    const v = all.map((r) => r[k]);
    row[k] =
      `${median(v).toFixed(k === 'cls' ? 3 : 0)} [${Math.min(...v).toFixed(k === 'cls' ? 3 : 0)}–${Math.max(...v).toFixed(k === 'cls' ? 3 : 0)}]`;
  }
  console.log(reduced ? 'reduced motion (reference):' : 'motion on:', JSON.stringify(row));
}
await browser.close();
