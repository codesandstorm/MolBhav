import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { formatINR } from '@molbhav/engine';
import { heroLadder } from '../src/lib/example.ts';
import { disableWebGL, recordTransfers, unlabelledNumbers } from './helpers.ts';

const ladder = heroLadder();
const value = (id: string) => ladder.rungs.find((r) => r.id === id)?.value ?? '';
const OFFERS = [35000n, 30000n, 25000n].map(formatINR);
/** Any request for the retired 3D ladder or its libraries. */
const THREE_D = /LadderScene|HeroScene|three|react-three|client\.[\w-]+\.js/;
const floor = (page: Page) => page.locator('[data-floor]');

/** Scrolls THE FLOOR HOLDS to progress p (0..1) of its sticky span. */
const floorTo = (page: Page, p: number) =>
  page.evaluate((p) => {
    const s = document.querySelector<HTMLElement>('[data-floor]')!;
    scrollTo(0, s.offsetTop + (s.offsetHeight - innerHeight) * p);
  }, p);

test.describe('showcase: text first and true copy', () => {
  test('headline, Hinglish echo, both calls to action and every number work with JavaScript off', async ({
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
    await expect(page.getByRole('link', { name: 'Start a deal' })).toHaveAttribute('href', /app/);
    await expect(page.getByRole('link', { name: 'See how it works' })).toHaveAttribute(
      'href',
      '#how',
    );
    for (const r of ladder.rungs) await expect(page.getByText(r.value).first()).toBeVisible();
    // the floor section's final state is the static layout: offers resting on the line
    for (const o of OFFERS)
      await expect(page.locator('.floor-offer', { hasText: o })).toBeVisible();
    await expect(floor(page)).not.toHaveAttribute('data-motion', 'on');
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
    expect(offers).toEqual(OFFERS);
    // every offer in the picture is below the floor it stops at
    const rupees = (t: string) => Number(t.replace(/[^\d]/g, ''));
    for (const o of offers) expect(rupees(o)).toBeLessThan(rupees(value('floor')));
    await expect(floor(page)).toContainText('Example (made up)');
    await expect(floor(page)).toContainText(
      'Nothing goes below your floor, and every number is explained.',
    );
    const story = await page.locator('.steps [data-label] strong').allTextContents();
    expect(story).toEqual([value('floor'), value('target'), value('opening')]);
    await expect(page.locator('.story .room')).toContainText(ladder.roomPct);
  });

  test('no claim the register forbids, and everything unbuilt says Planned', async ({ page }) => {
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
      /testimonial|trusted by|\d[\d,]*\+? (users|freelancers)/i,
    ])
      expect(text, String(banned)).not.toMatch(banned);
    const pillar = page.locator('.pillar', { hasText: 'Practise before the call' });
    await expect(pillar.locator('.chip-planned')).toHaveText('Planned');
    for (const [step, planned] of [
      ['Prepare', false],
      ['Practise', true],
      ['Debrief', true],
    ] as const)
      await expect(
        page.locator('.how-step', { hasText: step }).locator('.chip-planned'),
      ).toHaveCount(planned ? 1 : 0);
    for (const p of ['Exact numbers', 'Every claim labelled', 'Private on your device'])
      await expect(page.locator('.pillar', { hasText: p }).locator('.chip-planned')).toHaveCount(0);
  });

  test('nav lists only what exists: How it works, Privacy, Try it', async ({ page }) => {
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Main' });
    expect((await nav.getByRole('link').allTextContents()).map((t) => t.trim())).toEqual([
      'How it works',
      'Privacy',
      'Try it',
    ]);
    await expect(page.locator('#how')).toHaveCount(1);
    await expect(page.locator('#privacy')).toHaveCount(1);
  });

  test('the full story is semantic HTML: headings in order, one h1', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(
      'Lowballs stop at your floor.',
    );
    for (const name of ['Floor', 'Target', 'Opening'])
      await expect(
        page.getByRole('heading', { level: 3, name: new RegExp(`^${name}`) }),
      ).toBeVisible();
  });
});

test.describe('showcase: the hero phones', () => {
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
    expect(info.map((i) => i.src)).toEqual([
      '/product/app-review-480.webp',
      '/product/app-ladder-480.webp',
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
    await expect(page.locator('[data-phones] .phones-note')).toContainText('Sample data');
    await expect(page.locator('[data-phones] .phones-note')).toContainText(
      'synthetic test screenshot',
    );
    for (const f of ['ladder', 'review', 'playbook'])
      for (const size of ['', '-480']) {
        const res = await page.request.get(`/product/app-${f}${size}.webp`);
        expect(res.headers()['content-type']).toContain('image/webp');
        expect((await res.body()).length, `${f}${size} under 80 KB`).toBeLessThan(80 * 1024);
      }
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
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await expect(phones).toHaveClass(/is-off/);
    await expect(page.locator('.phone-front .phone-body')).toHaveCSS(
      'animation-play-state',
      'paused',
    );
    await page.waitForTimeout(500);
    expect(await page.locator('canvas').count()).toBe(0);
    expect(rec.requests.map((r) => r.url()).filter((u) => THREE_D.test(u))).toEqual([]);
    await ctx.close();
  });
});

test.describe('showcase: the floor holds', () => {
  test('offers fall, stop at the floor in every frame, stack, fade; rungs light; scrolling back undoes it', async ({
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

  test('reduced motion: the static composed layout, no motion anywhere, scroll stays native', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce' });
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
      await expect(page.locator('.floor-offer', { hasText: o })).toBeVisible();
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

test.describe('showcase: keyboard, touch and accessibility', () => {
  test('keyboard walk-through: skip link, nav, calls to action, all with visible focus', async ({
    page,
  }) => {
    await page.goto('/');
    const order: string[] = [];
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      const info = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return {
          text: (el.innerText || el.getAttribute('aria-label') || '').trim(),
          ring: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2,
          onScreen: r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight,
          inStage: Boolean(el.closest('[data-phones], [data-floor]')),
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
      'Try it',
      'Start a deal',
      'See how it works',
      'Try the price ladder', // the real app section
      'Try the price ladder', // how it works
      'How it works',
      'Privacy',
      'Try it',
    ]);
    await page.keyboard.press('Shift+Tab');
    for (let i = 0; i < 10; i++) await page.keyboard.press('Shift+Tab');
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
      [
        ...document.querySelectorAll(
          '[data-phones], [data-phones] *, [data-floor], [data-floor] *',
        ),
      ].map((e) => getComputedStyle(e).touchAction),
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

  for (const width of [360, 1280])
    test(`axe: no serious or critical violations at ${width} px, at the top and with the floor settled`, async ({
      browser,
    }) => {
      const ctx = await browser.newContext({ viewport: { width, height: 800 } });
      const page = await ctx.newPage();
      await page.goto('/');
      const check = async () => {
        // Sections fade in when scrolled to; axe scrolls while it measures, which can catch a
        // section mid-fade. Check every section as a visitor sees it once it is on screen.
        await page.evaluate(() =>
          document.querySelectorAll('[data-reveal]').forEach((e) => e.classList.add('is-in')),
        );
        await page.waitForFunction(() =>
          [...document.querySelectorAll('[data-reveal]')].every(
            (e) => getComputedStyle(e).opacity === '1',
          ),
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
      await page.waitForTimeout(800); // the settled cards' fade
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
    await page.mouse.wheel(0, 6000);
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

test.describe('showcase: product shot, icons, reveals', () => {
  test('the real app shot: same-origin, lazy, sized, captioned as sample data', async ({
    page,
  }) => {
    await page.goto('/');
    const img = page.locator('.device img');
    await expect(img).toHaveAttribute('loading', 'lazy');
    await expect(img).toHaveAttribute('src', /^\/product\/.+\.webp$/);
    await expect(img).toHaveAttribute('srcset', /480w, .+ 780w$/);
    expect(Number(await img.getAttribute('width'))).toBeGreaterThan(0);
    expect(Number(await img.getAttribute('height'))).toBeGreaterThan(0);
    await expect(page.locator('.device-wrap figcaption')).toHaveText('The real app. Sample data');
  });

  test('one icon set: four inline SVGs on a 24 px grid with one stroke weight', async ({
    page,
  }) => {
    await page.goto('/');
    const icons = await page.locator('.pillar svg.icon').evaluateAll((els) =>
      els.map((e) => ({
        box: e.getAttribute('viewBox'),
        stroke: e.getAttribute('stroke-width'),
        hidden: e.getAttribute('aria-hidden'),
      })),
    );
    expect(icons).toHaveLength(4);
    for (const i of icons) expect(i).toEqual({ box: '0 0 24 24', stroke: '1.6', hidden: 'true' });
  });

  test('reveals: a rise only until scrolled to, never a fade, and none under reduced motion', async ({
    browser,
  }) => {
    const moving = await browser.newPage();
    await moving.goto('/');
    // offset before it is scrolled to, but never faded: text keeps full contrast in every frame
    await expect(moving.locator('.why')).not.toHaveCSS('transform', 'none');
    await expect(moving.locator('.why')).toHaveCSS('opacity', '1');
    await moving.locator('.why').scrollIntoViewIfNeeded();
    await expect(moving.locator('.why')).toHaveCSS('transform', 'none');
    await expect(moving.locator('.why')).toHaveCSS('opacity', '1');
    await moving.close();

    const ctx = await browser.newContext({ reducedMotion: 'reduce' });
    const still = await ctx.newPage();
    await still.goto('/');
    for (const sel of ['.product', '.why', '.how', '.trust', '.foot']) {
      await expect(still.locator(sel)).toHaveCSS('opacity', '1');
      await expect(still.locator(sel)).toHaveCSS('transform', 'none');
    }
    await ctx.close();
  });
});
