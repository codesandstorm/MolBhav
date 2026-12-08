import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { exampleOffers, heroLadder } from '../src/lib/example.ts';
import { disableWebGL, recordTransfers, unlabelledNumbers } from './helpers.ts';

const ladder = heroLadder();
const value = (id: string) => ladder.rungs.find((r) => r.id === id)?.value ?? '';
const OFFERS = exampleOffers();
const SHOTS = ['input', 'review', 'understand', 'playbook'];
/** Any request for the retired 3D ladder or its libraries. */
const THREE_D = /LadderScene|HeroScene|three|react-three|client\.[\w-]+\.js/;
const floor = (page: Page) => page.locator('[data-floor]');
const rupees = (t: string) => Number(t.replace(/[^\d]/g, ''));

/** Scrolls a section to progress p (0..1) of its scroll span. */
const scrollTo = (page: Page, sel: string, p: number) =>
  page.evaluate(
    ([sel, p]) => {
      const s = document.querySelector<HTMLElement>(sel as string)!;
      window.scrollTo(0, s.offsetTop + (s.offsetHeight - innerHeight) * (p as number));
    },
    [sel, p] as const,
  );
const floorTo = (page: Page, p: number) => scrollTo(page, '[data-floor]', p);

test.describe('showcase: text first and true copy', () => {
  test('headline, Hinglish line, the call to action and every number work with JavaScript off', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Know your floor. Name your price.',
    );
    await expect(page.locator('h1 em')).toHaveText('Name your price.');
    await expect(page.locator('.hinglish')).toHaveText('Apna rate, apni baat.');
    await expect(page.locator('.hinglish')).toHaveAttribute('lang', 'hi-Latn');
    // one primary button in the hero
    await expect(page.locator('.hero .button-primary')).toHaveCount(1);
    await expect(page.locator('.hero .button-primary')).toHaveText(/Open the app/);
    await expect(page.locator('.hero .button-primary')).toHaveAttribute(
      'href',
      'https://molbhav-app.pages.dev/',
    );
    // the one link for a demo: the app's built-in sample conversation
    await expect(page.getByRole('link', { name: 'Try the sample', exact: true })).toHaveAttribute(
      'href',
      'https://molbhav-app.pages.dev/#sample',
    );
    await expect(page.getByRole('link', { name: 'See how it works' })).toHaveAttribute(
      'href',
      '#how',
    );
    for (const r of ladder.rungs) await expect(page.getByText(r.value).first()).toBeVisible();
    // the floor section's final state is the static layout
    for (const o of OFFERS)
      await expect(page.locator('.floor-offer', { hasText: o.value })).toBeVisible();
    await expect(floor(page)).not.toHaveAttribute('data-motion', 'on');
    // the story is all there, at full brightness
    await expect(page.locator('.story-text')).toContainText(
      'Most freelancers name a number and hope.',
    );
    await expect(page.locator('[data-story]')).not.toHaveAttribute('data-motion', 'on');
    // how it works: each step shows its own screen
    await expect(page.locator('.how-shot img')).toHaveCount(4);
    for (const img of await page.locator('.how-shot img').all()) await expect(img).toBeVisible();
    expect(await unlabelledNumbers(page)).toEqual([]);
    await ctx.close();
  });

  test('every number is labelled: engine outputs as CALCULATION, the offers as FACT, made up', async ({
    page,
  }) => {
    await page.goto('/');
    expect(await unlabelledNumbers(page)).toEqual([]);
    const rungs = await page
      .locator('.floor-stage [data-label="CALCULATION"] strong')
      .allTextContents();
    expect(rungs).toEqual([value('opening'), value('target'), value('floor')]);
    await expect(page.locator('.floor-line-label')).toContainText(`Your floor ${value('floor')}`);
    const offers = await page.locator('.floor-offer[data-label="FACT"] strong').allTextContents();
    expect(offers).toEqual(OFFERS.map((o) => o.value));
    // below the floor they stop at it; above it they are worth a counter, and never above target
    for (const card of await page.locator('.floor-offer').all()) {
      const v = rupees((await card.locator('strong').textContent()) ?? '');
      if (v < rupees(value('floor'))) {
        await expect(card).toHaveClass(/is-below/);
        await expect(card).toContainText('Stops at your floor');
      } else {
        await expect(card).toHaveClass(/is-above/);
        await expect(card).toContainText('worth a counter');
        expect(v).toBeLessThan(rupees(value('target')));
      }
    }
    await expect(page.locator('.floor-offer.is-below')).not.toHaveCount(0);
    await expect(page.locator('.floor-offer.is-above')).not.toHaveCount(0);
    await expect(floor(page)).toContainText('Example (made up)');
    await expect(floor(page)).toContainText(
      'Nothing goes below your floor, and every number is explained.',
    );
  });

  test('no claim the register forbids, and the privacy claims match docs/privacy.md', async ({
    page,
  }) => {
    await page.goto('/');
    const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    for (const banned of [
      /backed by evidence/i,
      /market evidence/i,
      /sourced rate/i,
      /market data/i,
      /readiness/i,
      /\d+\s*%\s*ready/i,
      /win (better |your )?negotiations?/i,
      /AI[- ]powered/i,
      /role[- ]play/i,
      /good (morning|afternoon|evening)/i,
      /\b(research|use cases|team)\b/i,
      /creditworthy/i,
      /testimonial|trusted by|rated|\d[\d,]*\+? (users|freelancers|members)/i,
    ])
      expect(text, String(banned)).not.toMatch(banned);
    const claims = await page.locator('.trust-list dt').allTextContents();
    expect(claims.slice(0, 3)).toEqual([
      'The client’s chat is read on your device',
      'Only a structured brief is ever sent, and only if you opt in',
      'No accounts',
    ]);
    await expect(page.locator('.trust')).toContainText('never your floor');
    await expect(page.getByRole('link', { name: 'Read exactly what is sent' })).toHaveAttribute(
      'href',
      'https://github.com/codesandstorm/MolBhav/blob/main/docs/privacy.md',
    );
  });

  test('nav lists only what exists: How it works, Privacy, Open the app', async ({ page }) => {
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Main' });
    expect((await nav.getByRole('link').allTextContents()).map((t) => t.trim())).toEqual([
      'How it works',
      'Privacy',
      'Open the app',
    ]);
    await expect(page.locator('#how')).toHaveCount(1);
    await expect(page.locator('#privacy')).toHaveCount(1);
  });

  test('the full story is semantic HTML: one h1, the sections in the owner’s order', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toHaveCount(1);
    const h2 = (await page.getByRole('heading', { level: 2 }).allTextContents()).map((t) =>
      t.replace(/\s+/g, ' ').trim(),
    );
    expect(h2).toEqual([
      'Why a floor',
      'Let the offers fall. Your floor holds.',
      'How it works',
      'Four things, done on your phone',
      'Private by default',
      'Walk in knowing your floor.',
    ]);
    expect(await page.locator('.how-step h3').allTextContents()).toEqual([
      'Add the chat',
      'Check the amounts',
      'Understand their offer',
      'Get your playbook',
    ]);
    expect(await page.locator('.tile h3').allTextContents()).toEqual([
      'Read the chat',
      'Find your floor',
      'Plan the reply',
      'See their side',
    ]);
  });
});

test.describe('showcase: the hero', () => {
  test('three real app screens, sized, labelled as sample data, alt text without numbers', async ({
    page,
  }) => {
    await page.goto('/');
    const imgs = page.locator('[data-phones] img');
    await expect(imgs).toHaveCount(3);
    const info = await imgs.evaluateAll((els) =>
      els.map((e) => ({
        src: e.getAttribute('src'),
        srcset: e.getAttribute('srcset'),
        loading: e.getAttribute('loading'),
        w: Number(e.getAttribute('width')),
        h: Number(e.getAttribute('height')),
        alt: e.getAttribute('alt') ?? '',
      })),
    );
    // the client's chat, the offer pulled out of it, and the plan
    expect(info.map((i) => i.src)).toEqual([
      '/product/app-review-480.webp',
      '/product/app-understand-480.webp',
      '/product/app-playbook-480.webp',
    ]);
    expect(info.map((i) => i.loading)).toEqual(['lazy', 'eager', 'lazy']);
    for (const i of info) {
      expect(i.srcset).toMatch(/480w, .+ 780w$/);
      expect(i.w).toBeGreaterThan(0);
      expect(i.h).toBeGreaterThan(0);
      expect(i.alt.length).toBeGreaterThan(20);
      expect(i.alt).not.toMatch(/[\d₹]/);
    }
    await expect(page.locator('.phones-note')).toContainText('Sample data');
    await expect(page.locator('.phones-note')).toContainText('synthetic test screenshot');
    for (const f of SHOTS)
      for (const size of ['', '-480']) {
        const res = await page.request.get(`/product/app-${f}${size}.webp`);
        expect(res.headers()['content-type']).toContain('image/webp');
        expect((await res.body()).length, `${f}${size} under 80 KB`).toBeLessThan(80 * 1024);
      }
    // the gold floor line runs behind the phones
    const z = await page.evaluate(() => ({
      line: getComputedStyle(document.querySelector('.hero-floor')!).zIndex,
      phones: getComputedStyle(document.querySelector('[data-phones]')!).zIndex,
    }));
    expect(Number(z.line)).toBeLessThan(Number(z.phones));
  });

  test('parallax follows the scroll; the float pauses off screen; nothing is 3D', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const rec = recordTransfers(ctx);
    const page = await ctx.newPage();
    await page.goto('/');
    const phones = page.locator('[data-phones]');
    await expect(page.locator('.phone-front .phone-body')).toHaveCSS('animation-name', 'mb-float');
    await page.mouse.wheel(0, 400);
    await expect
      .poll(() => phones.evaluate((e) => Number(e.style.getPropertyValue('--p'))))
      .toBeGreaterThan(0);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(phones).toHaveClass(/is-off/);
    await expect(page.locator('.phone-front .phone-body')).toHaveCSS(
      'animation-play-state',
      'paused',
    );
    await page.waitForTimeout(500);
    expect(rec.requests.map((r) => r.url()).filter((u) => THREE_D.test(u))).toEqual([]);
    await ctx.close();
  });

  test('background: no video files, so the dust fallback; it starts after load, never under reduced motion', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.goto('/');
    await expect(page.locator('video')).toHaveCount(0);
    const dust = page.locator('canvas[data-dust]');
    await expect(dust).toHaveAttribute('aria-hidden', 'true');
    // sized to its box once running (an untouched canvas stays 300 × 150)
    await expect
      .poll(() =>
        dust.evaluate((c: HTMLCanvasElement) => c.width === c.clientWidth || c.width > 300),
      )
      .toBe(true);
    // never the largest paint
    const lcp = await page.evaluate(
      () =>
        new Promise<string>((done) =>
          new PerformanceObserver((l) => {
            const e = l.getEntries().at(-1) as PerformanceEntry & { element?: Element };
            done(e.element?.tagName ?? '');
          }).observe({ type: 'largest-contentful-paint', buffered: true }),
        ),
    );
    expect(lcp).not.toBe('CANVAS');
    expect(lcp).not.toBe('VIDEO');
    await ctx.close();

    const calm = await browser.newContext({ reducedMotion: 'reduce' });
    const still = await calm.newPage();
    await still.goto('/');
    await still.waitForLoadState('load');
    await still.waitForTimeout(500);
    expect(
      await still.locator('canvas[data-dust]').evaluate((c: HTMLCanvasElement) => c.width),
    ).toBe(300);
    await calm.close();
  });
});

test.describe('showcase: the story', () => {
  test('words brighten with the scroll by a colour step, all of them by the end', async ({
    page,
  }) => {
    await page.goto('/');
    const story = page.locator('[data-story]');
    await expect(story).toHaveAttribute('data-motion', 'on');
    const words = await page.locator('.story .w').count();
    expect(words).toBeGreaterThan(40);
    await scrollTo(page, '[data-story]', 0);
    const early = await page.locator('.story .w.is-lit').count();
    expect(early).toBeLessThan(words);
    for (let p = 0; p <= 1.5; p += 0.1) {
      await scrollTo(page, '[data-story]', p);
      await page.waitForTimeout(60);
    }
    await page.evaluate(() =>
      window.scrollTo(0, document.querySelector<HTMLElement>('[data-floor]')!.offsetTop),
    );
    await page.evaluate(() => window.scrollBy(0, -innerHeight * 0.3));
    await expect(page.locator('.story .w.is-lit')).toHaveCount(words);
    // a colour change, not a fade: every word is fully opaque
    const opacities = await page
      .locator('.story .w')
      .evaluateAll((els) => els.map((e) => getComputedStyle(e).opacity));
    expect(new Set(opacities)).toEqual(new Set(['1']));
  });
});

test.describe('showcase: the floor holds', () => {
  test('offers fall, stop at the floor in every frame, settle and dim; rungs light; scrolling back undoes it', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(floor(page)).toHaveAttribute('data-motion', 'on');
    // sample every frame: no card's bottom edge ever goes below the floor line
    await page.evaluate(() => {
      const w = window as unknown as { __worst: number; __frames: number };
      w.__worst = -Infinity;
      w.__frames = 0;
      const line = document.querySelector<HTMLElement>('[data-floor-line]')!;
      const cards = [...document.querySelectorAll<HTMLElement>('[data-offer]')];
      const tick = () => {
        for (const c of cards) {
          // the card's untilted box in the stage: its layout box moved by its translate
          const m = new DOMMatrix(getComputedStyle(c).transform);
          const bottom = c.offsetTop + c.offsetHeight + m.m42;
          w.__worst = Math.max(w.__worst, bottom - line.offsetTop);
        }
        w.__frames++;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    for (let p = 0; p <= 1.0001; p += 0.05) {
      await floorTo(page, p);
      await page.waitForTimeout(80);
    }
    await expect(page.locator('[data-offer].is-down')).toHaveCount(3, { timeout: 5000 });
    await expect(page.locator('[data-rung="target"]')).toHaveClass(/is-lit/);
    await expect(page.locator('[data-rung="opening"]')).toHaveClass(/is-lit/);
    // below the floor: dimmed by colour, never by opacity
    for (const c of await page.locator('.floor-offer').all())
      await expect(c).toHaveCSS('opacity', '1');
    const { worst, frames } = await page.evaluate(() => {
      const w = window as unknown as { __worst: number; __frames: number };
      return { worst: w.__worst, frames: w.__frames };
    });
    expect(frames).toBeGreaterThan(30);
    expect(worst, 'a card crossed the floor line').toBeLessThanOrEqual(0.5);
    await floorTo(page, 0);
    await expect(page.locator('[data-offer].is-down')).toHaveCount(0, { timeout: 5000 });
    await expect(page.locator('[data-rung].is-lit')).toHaveCount(0);
  });

  test('reduced motion: the static composed layout, no motion anywhere, nothing hidden', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      reducedMotion: 'reduce',
      viewport: { width: 1280, height: 800 },
    });
    const page = await ctx.newPage();
    await page.goto('/');
    await page.keyboard.press('Tab');
    await page.mouse.wheel(0, 3000);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(1000);
    await page.locator('[data-floor]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    await expect(floor(page)).not.toHaveAttribute('data-motion', 'on');
    for (const card of await page.locator('[data-offer]').all())
      expect(await card.evaluate((e) => (e as HTMLElement).style.transform)).toBe('');
    await expect(page.locator('.phone-front .phone-body')).toHaveCSS('animation-name', 'none');
    expect(
      await page.locator('[data-phones]').evaluate((e) => e.style.getPropertyValue('--p')),
    ).toBe('');
    for (const o of OFFERS)
      await expect(page.locator('.floor-offer', { hasText: o.value })).toBeVisible();
    // story: every word bright; how it works: every step's own screen, no sticky phone
    await expect(page.locator('[data-story]')).not.toHaveAttribute('data-motion', 'on');
    await expect(page.locator('.how-phone')).toBeHidden();
    for (const img of await page.locator('.how-shot img').all()) {
      await img.scrollIntoViewIfNeeded();
      await expect(img).toBeVisible();
    }
    await ctx.close();
  });

  test('without WebGL: everything works the same (nothing needs it)', async ({ browser }) => {
    const ctx = await browser.newContext();
    await disableWebGL(ctx);
    const errors: string[] = [];
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await expect(floor(page)).toHaveAttribute('data-motion', 'on');
    for (let p = 0; p <= 1.0001; p += 0.1) {
      await floorTo(page, p);
      await page.waitForTimeout(80);
    }
    await expect(page.locator('[data-offer].is-down')).toHaveCount(3, { timeout: 5000 });
    for (const r of ladder.rungs) await expect(page.getByText(r.value).first()).toBeAttached();
    expect(errors).toEqual([]);
    await ctx.close();
  });
});

test.describe('showcase: how it works and the tiles', () => {
  test('one sticky phone: the step in the middle of the screen slides its screen in', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.goto('/');
    await expect(page.locator('.how-phone')).toBeVisible();
    await expect(page.locator('.how-shot').first()).toBeHidden();
    await expect(page.locator('[data-how-strip] img')).toHaveCount(4);
    const strip = page.locator('[data-how-strip]');
    for (const [i, step] of (await page.locator('[data-step]').all()).entries()) {
      await step.evaluate((e) => {
        const h3 = e.querySelector('h3')!.getBoundingClientRect();
        window.scrollBy(0, h3.top - innerHeight / 2);
      });
      await expect(step).toHaveClass(/is-active/);
      await expect
        .poll(() => strip.evaluate((e) => (e as HTMLElement).style.transform))
        .toBe(`translate3d(0px, ${-25 * i}%, 0px)`);
    }
    await ctx.close();
  });

  test('four tiles, each with its own glow and an original line illustration', async ({ page }) => {
    await page.goto('/');
    const tiles = page.locator('.tile');
    await expect(tiles).toHaveCount(4);
    const looks = await tiles.evaluateAll((els) =>
      els.map((e) => ({
        bg: getComputedStyle(e).backgroundImage,
        box: e.querySelector('svg')?.getAttribute('viewBox'),
        stroke: e.querySelector('svg')?.getAttribute('stroke-width'),
        hidden: e.querySelector('svg')?.getAttribute('aria-hidden'),
      })),
    );
    expect(new Set(looks.map((l) => l.bg)).size).toBe(4);
    for (const l of looks)
      expect({ box: l.box, stroke: l.stroke, hidden: l.hidden }).toEqual({
        box: '0 0 120 80',
        stroke: '1.6',
        hidden: 'true',
      });
  });
});

test.describe('showcase: keyboard, touch and accessibility', () => {
  test('keyboard walk-through: skip link, nav, calls to action, all with visible focus', async ({
    page,
  }) => {
    await page.goto('/');
    const order: string[] = [];
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press('Tab');
      const info = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return {
          text: (el.innerText || el.getAttribute('aria-label') || '').trim(),
          ring: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2,
          onScreen: r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight,
          inStage: Boolean(el.closest('.hero-visual, [data-floor], .how-phone')),
        };
      });
      expect(info.ring, `focus ring on ${info.text}`).toBe(true);
      expect(info.onScreen, `${info.text} visible when focused`).toBe(true);
      expect(info.inStage, 'nothing in the pictures takes focus').toBe(false);
      order.push(info.text);
    }
    expect(order).toEqual([
      'Skip to content',
      'MolBhav',
      'How it works',
      'Privacy',
      'Open the app',
      'Open the app',
      'Try the sample',
      'See how it works',
      'Read exactly what is sent',
      'Open the app', // the final call to action
      'Or try the sample conversation',
      'How it works',
      'Privacy',
      'Open the app',
    ]);
    for (let i = 0; i < 13; i++) await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter'); // the skip link
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('main');
  });

  test('360 px wide: no horizontal scroll, touch scrolling is not trapped', async ({ browser }) => {
    const ctx = await browser.newContext({
      viewport: { width: 360, height: 740 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await ctx.newPage();
    await page.goto('/');
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(2000);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
    const touch = await page.evaluate(() =>
      [...document.querySelectorAll('main, main *')].map((e) => getComputedStyle(e).touchAction),
    );
    expect(touch.filter((t) => t === 'none')).toEqual([]);
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('a, button')]
        .map((e) => ({
          t: (e as HTMLElement).innerText.trim(),
          h: e.getBoundingClientRect().height,
        }))
        .filter((x) => x.h > 0 && x.h < 44 && x.t !== 'Skip to content'),
    );
    expect(small, 'touch targets are at least 44 px tall').toEqual([]);
    await ctx.close();
  });

  test('768 and 1280 px, with and without motion: no horizontal scroll, every step screen in view', async ({
    browser,
  }) => {
    for (const [width, height] of [
      [768, 1024],
      [1280, 800],
    ] as const)
      for (const reducedMotion of ['no-preference', 'reduce'] as const) {
        const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion });
        const page = await ctx.newPage();
        await page.goto('/');
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await page.waitForTimeout(300);
        const tag = `${width} px, ${reducedMotion}`;
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
          tag,
        ).toBeLessThanOrEqual(width);
        // either the sticky phone or every step's own screen, never neither
        const sticky = await page.locator('.how-phone').isVisible();
        const shots = await page.locator('.how-shot').evaluateAll((els) =>
          els.map((e) => {
            const r = e.getBoundingClientRect();
            return r.width > 0 && r.right <= innerWidth;
          }),
        );
        expect(sticky || shots.every(Boolean), tag).toBe(true);
        expect(sticky && reducedMotion === 'reduce', tag).toBe(false);
        await ctx.close();
      }
  });

  for (const width of [360, 1280])
    test(`axe: no serious or critical violations at ${width} px, at the top and with the floor settled`, async ({
      browser,
    }) => {
      const ctx = await browser.newContext({ viewport: { width, height: 800 } });
      const page = await ctx.newPage();
      await page.goto('/');
      const check = async () => {
        // sections rise in when scrolled to; check each as a visitor sees it once on screen
        await page.evaluate(() =>
          document.querySelectorAll('[data-reveal]').forEach((e) => e.classList.add('is-in')),
        );
        const r = await new AxeBuilder({ page }).analyze();
        return r.violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`);
      };
      expect(await check()).toEqual([]);
      for (let p = 0; p <= 1.0001; p += 0.1) {
        await floorTo(page, p);
        await page.waitForTimeout(80);
      }
      await expect(page.locator('[data-offer].is-down')).toHaveCount(3, { timeout: 5000 });
      await page.waitForTimeout(800);
      expect(await check()).toEqual([]);
      await ctx.close();
    });
});

test.describe('privacy', () => {
  test('every request is same-origin and read-only, and nothing 3D is requested', async ({
    browser,
  }) => {
    const ctx = await browser.newContext();
    const rec = recordTransfers(ctx);
    const page = await ctx.newPage();
    await page.goto('/');
    await page.mouse.wheel(0, 9000);
    await page.waitForTimeout(1500);
    const origin = new URL(page.url()).origin;
    const foreign = rec.requests
      .map((r) => ({ url: r.url(), method: r.method() }))
      .filter((r) => !r.url.startsWith('data:') && !r.url.startsWith('blob:'))
      .filter((r) => new URL(r.url).origin !== origin || r.method !== 'GET');
    expect(foreign).toEqual([]);
    expect(rec.requests.map((r) => r.url()).filter((u) => THREE_D.test(u))).toEqual([]);
    await ctx.close();
  });
});

test.describe('showcase: reveals', () => {
  test('a rise only until scrolled to, never a fade, and none under reduced motion', async ({
    browser,
  }) => {
    const moving = await browser.newPage();
    await moving.goto('/');
    const tiles = moving.locator('.features');
    // offset before it is scrolled to, but never faded: text keeps full contrast in every frame
    await expect(tiles).not.toHaveCSS('transform', 'none');
    await expect(tiles).toHaveCSS('opacity', '1');
    await tiles.scrollIntoViewIfNeeded();
    await expect(tiles).toHaveCSS('transform', 'none');
    await expect(tiles).toHaveCSS('opacity', '1');
    await moving.close();

    const ctx = await browser.newContext({ reducedMotion: 'reduce' });
    const still = await ctx.newPage();
    await still.goto('/');
    for (const sel of ['.features', '.trust', '.foot']) {
      await expect(still.locator(sel)).toHaveCSS('opacity', '1');
      await expect(still.locator(sel)).toHaveCSS('transform', 'none');
    }
    await ctx.close();
  });
});

test.describe('sharing and install', () => {
  test('title, favicon, touch icon and an Open Graph preview that the site serves', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('MolBhav: know your floor, name your price');
    const og = await page.locator('meta[property="og:image"]').getAttribute('content');
    expect(og).toBe('https://molbhav-es8.pages.dev/og.png');
    for (const [path, type] of [
      ['/og.png', 'image/png'],
      ['/icon.svg', 'image/svg+xml'],
      ['/apple-touch-icon.png', 'image/png'],
    ] as const) {
      const res = await page.request.get(path);
      expect(res.ok(), path).toBe(true);
      expect(res.headers()['content-type'], path).toContain(type);
    }
  });
});
