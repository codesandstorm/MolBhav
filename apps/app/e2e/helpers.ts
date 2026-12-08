import { expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/** Shared e2e helpers: axe in every state, keyboard navigation and the layout checks. */
export const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * Wait until no CSS animation or transition is running or pending, then two frames, so axe
 * never reads a half-faded or half-moved frame (the CI color-contrast failure came from a
 * rung caught mid-fade). Times out (fails) rather than skipping if something never settles.
 */
export const settled = async (page: Page) => {
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          await document.fonts.ready;
          return document.getAnimations().filter((a) => a.pending || a.playState === 'running')
            .length;
        }),
      { timeout: 5_000 },
    )
    .toBe(0);
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null)))),
  );
};

export const serious = async (page: Page) => {
  await settled(page);
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return r.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
};

/**
 * axe in every pointer and focus state of the current screen: pointer parked at (0, 0); the
 * pointer over each rung and each button (hover); keyboard focus on each focusable element,
 * reached with Tab so :focus-visible applies. Returns every serious/critical violation with
 * the state it appeared in. Hover and focus never click, so the screen does not change.
 */
export const seriousInEveryState = async (page: Page) => {
  const out: string[] = [];
  const note = (state: string, v: string[]) => out.push(...v.map((x) => `[${state}] ${x}`));

  await page.mouse.move(0, 0);
  note('pointer parked at 0,0', await serious(page));

  const hoverables = page.locator('.rung, button');
  const n = await hoverables.count();
  let hovered = 0;
  for (let i = 0; i < n; i++) {
    const el = hoverables.nth(i);
    if (!(await el.isVisible())) continue;
    const name = await el.evaluate(
      (e) =>
        `${e.tagName.toLowerCase()}.${e.className} "${(e.textContent ?? '').trim().slice(0, 24)}"`,
    );
    await el.hover();
    hovered++;
    note(`hover ${name}`, await serious(page));
  }
  expect(hovered, 'the pointer visited at least one element').toBeGreaterThan(0);
  await page.mouse.move(0, 0);

  // keyboard focus on every focusable element, in tab order, until focus wraps
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const seen = new Set<string>();
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab');
    const key = await page.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return '';
      const all = [...document.querySelectorAll('*')];
      return `${e.tagName.toLowerCase()}#${all.indexOf(e)} "${(e.textContent ?? (e as HTMLInputElement).value ?? '').trim().slice(0, 24)}"`;
    });
    if (key === '' || seen.has(key)) break;
    seen.add(key);
    note(`focus ${key}`, await serious(page));
  }
  expect(seen.size, 'Tab reached at least one element').toBeGreaterThan(0);
  return out;
};

/** Press Tab until the focused element has the given accessible label/text (max 40 presses). */
export const tabTo = async (page: Page, name: string) => {
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const label = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el) return '';
      const id = el.getAttribute('id');
      const viaFor = id
        ? document.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent
        : null;
      // a radio sits inside its label
      const wrapping = el.closest('label')?.textContent;
      return (viaFor ?? wrapping ?? el.getAttribute('aria-label') ?? el.textContent ?? '').trim();
    });
    if (label === name) return;
  }
  throw new Error(`could not reach "${name}" with Tab`);
};

/** no sideways scroll, controls at least 44 px tall, no fades (15 §7) */
export const layoutProblems = (page: Page) =>
  page.evaluate(() => {
    const bad: string[] = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > doc.clientWidth)
      bad.push(`sideways scroll ${doc.scrollWidth} > ${doc.clientWidth}`);
    const controls = document.querySelectorAll<HTMLElement>(
      'main button, main select, main input:not([type="radio"]), main .choice-option, main textarea, main summary',
    );
    for (const c of controls) {
      // a checkbox inside its label is tapped through the label: measure the label
      const wrap =
        c instanceof HTMLInputElement && c.type === 'checkbox' ? c.closest('label') : null;
      const r = (wrap ?? c).getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue; // not shown
      // clipped to nothing and out of the tab order (a file input opened by its button)
      if (c.classList.contains('visually-hidden') && c.tabIndex < 0) continue;
      if (r.height < 44)
        bad.push(
          `${c.tagName.toLowerCase()} "${(c.textContent ?? '').trim().slice(0, 30)}" is ${r.height.toFixed(0)} px tall`,
        );
    }
    for (const a of document.getAnimations()) {
      const effect = a.effect as KeyframeEffect | null;
      if ((effect?.getKeyframes() ?? []).some((k) => 'opacity' in k))
        bad.push(`an animation fades ${String((effect?.target as Element | null)?.className)}`);
    }
    return bad;
  });
