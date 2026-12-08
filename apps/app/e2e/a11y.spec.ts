import { expect, test } from '@playwright/test';
import { serious, seriousInEveryState, tabTo } from './helpers.ts';

/** Phase A screens. The S1–S7 flow is covered in flow.spec.ts. */
test('keyboard only: welcome → setup → ladder, with visible focus', async ({ page }) => {
  await page.goto('/');
  await tabTo(page, 'Start my deal');
  const outline = await page.evaluate(() => {
    const s = getComputedStyle(document.activeElement as Element);
    return { style: s.outlineStyle, width: s.outlineWidth };
  });
  expect(outline.style).not.toBe('none');
  expect(parseFloat(outline.width)).toBeGreaterThanOrEqual(2);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Your deal' })).toBeVisible();

  await tabTo(page, 'How long will this project take?');
  await page.keyboard.type('7');
  await tabTo(page, 'How many days can you bill in a month?');
  await page.keyboard.type('18');
  await tabTo(page, 'What do you need to earn in a month?');
  await page.keyboard.type('90000');
  await tabTo(page, 'Direct costs for this work');
  await page.keyboard.type('3000');
  await tabTo(page, 'Calculate my ladder');
  await page.keyboard.press('Enter');

  const h = page.getByRole('heading', { name: 'Your price ladder' });
  await expect(h).toBeVisible();
  await expect(h).toBeFocused();
  const ladder = page.getByRole('list', { name: 'Your price ladder' });
  await expect(ladder.getByText('₹38,000', { exact: true })).toBeVisible();
});

test('axe: no serious or critical violations on every Phase A screen', async ({ page }) => {
  test.setTimeout(180_000); // one axe run per hover and focus state: about 30 s locally
  await page.goto('/');
  expect(await seriousInEveryState(page)).toEqual([]);

  await page.getByRole('button', { name: 'Start my deal' }).click();
  await page.getByRole('button', { name: 'Calculate my ladder' }).click(); // shows an error
  await expect(page.getByRole('alert')).toBeVisible();
  expect(await seriousInEveryState(page)).toEqual([]);

  await page.getByRole('button', { name: 'MolBhav' }).click();
  await page.getByRole('button', { name: 'Try an example deal' }).click();
  // checked with the pointer still resting where the button was, as in the CI failure
  expect(await serious(page)).toEqual([]);
  await page.getByText('How we got this').click();
  expect(await serious(page)).toEqual([]);
  expect(await seriousInEveryState(page)).toEqual([]);

  await page.getByRole('button', { name: 'Evidence log' }).click();
  expect(await seriousInEveryState(page)).toEqual([]);

  await page.getByRole('button', { name: 'Settings and privacy' }).click();
  await page.getByRole('button', { name: 'Delete everything on this device' }).click();
  expect(await seriousInEveryState(page)).toEqual([]);
});
