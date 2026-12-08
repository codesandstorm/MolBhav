import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page, type Request } from '@playwright/test';
import { layoutProblems, serious, seriousInEveryState, tabTo } from './helpers.ts';

/**
 * The S1–S7 flow: conversation in, playbook and checked draft out. Made-up conversations, not
 * gold (T1's synthetic fixtures replace them when T1 lands). Service workers are blocked here so
 * page.route can stand in for /v1/draft; privacy.spec.ts covers service-worker traffic.
 */
test.use({ serviceWorkers: 'block' });

const CONVO = [
  'Me: ZQXFLOW my quote is ₹45,000 for the bakery site.',
  'ZqxRahul: Too high bhai, budget is tight. Can you do 40k? Call 9811122233',
].join('\n');
const NEEDLES = ['ZQXFLOW', 'ZqxRahul', 'Too high bhai', 'budget is tight', '9811122233', 'bakery'];

/** the API Worker: the built app sends the opt-in brief there and nowhere else */
const WORKER = 'https://molbhav-worker.molbhav.workers.dev';
const SHOTS = process.env.MOLBHAV_SCREENS === '1';
const shotDir = join(import.meta.dirname, '..', '..', '..', 'docs', 'product', 'screens');
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  mkdirSync(shotDir, { recursive: true });
  const w = page.viewportSize()!.width;
  // from the top, so the sticky header sits where it belongs in the full-page image
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: join(shotDir, `${name}-${w}.png`), fullPage: true });
};

const toInput = async (page: Page) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Add a client conversation' }).click();
  await expect(page.getByRole('heading', { name: 'Add the conversation' })).toBeVisible();
};
const toReview = async (page: Page, text = CONVO) => {
  await toInput(page);
  await page.getByLabel('Or paste the messages').fill(text);
  await page.getByRole('button', { name: 'Read messages' }).click();
  await expect(page.getByRole('heading', { name: 'Check what was read' })).toBeVisible();
};
/** S3: confirm every amount the review asks about */
const confirmAll = async (page: Page) => {
  const confirm = page.getByRole('button', { name: 'Confirm', exact: true });
  while ((await confirm.count()) > 0) await confirm.first().click();
};
const toUnderstand = async (page: Page, text = CONVO) => {
  await toReview(page, text);
  await confirmAll(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByText('In short')).toBeVisible();
};
const toPlaybook = async (page: Page, text = CONVO) => {
  await toUnderstand(page, text);
  await page.getByRole('button', { name: 'Use the example deal' }).click();
  await page.getByRole('button', { name: 'See my playbook' }).click();
  await expect(page.getByRole('heading', { name: 'Your playbook' })).toBeVisible();
};
const openTree = (page: Page) =>
  page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
const toDraft = async (page: Page) => {
  await toPlaybook(page);
  await page.getByRole('button', { name: 'Draft this reply', disabled: false }).first().click();
  await expect(page.getByRole('heading', { name: 'Draft your reply' })).toBeVisible();
};
/** a 1×1 PNG: enough to start S2's on-device reading */
const screenshotFile = {
  name: 'chat.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  ),
};
/** S2 in progress: the OCR files are held back, so the reading state stays on screen */
const toReading = async (page: Page) => {
  await page.route('**/ocr/**', () => undefined);
  await toInput(page);
  await page.locator('input[type="file"]').setInputFiles(screenshotFile);
  await page.getByRole('button', { name: 'Read messages' }).click();
  await expect(page.getByText('Reading screenshot 1 of 1…')).toBeVisible();
  await expect(page.getByText('Step 2 of 7')).toBeAttached();
};

test('keyboard only: S1 → S7, with the Why drawer and focus kept in view', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await tabTo(page, 'Add a client conversation');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Add the conversation' })).toBeFocused();
  await tabTo(page, 'Or paste the messages');
  await page.keyboard.type('Me: my quote is 45k.');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Rahul: Too high. Can you do 40k?');
  await tabTo(page, 'Read messages');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Check what was read' })).toBeFocused();
  for (let i = 0; i < 2; i++) {
    await tabTo(page, 'Confirm');
    await page.keyboard.press('Enter');
  }
  await tabTo(page, 'Continue');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'What they’re saying' })).toBeFocused();
  await expect(page.getByText('In short')).toBeVisible();
  await tabTo(page, 'Use the example deal');
  await page.keyboard.press('Enter');
  await tabTo(page, 'See my playbook');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Your playbook' })).toBeFocused();
  await tabTo(page, 'Why this? Floor (for you only)');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Close' })).toBeFocused();
  await expect(page.getByText('Step 6 of 7')).toBeAttached();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Why this? Floor (for you only)' })).toBeFocused();
  await tabTo(page, 'Draft this reply');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Draft your reply' })).toBeFocused();
  await expect(page.getByText('Step 7 of 7')).toBeVisible();
  await tabTo(page, 'Copy the draft');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toBeVisible();
});

test('axe: every flow screen and state, no serious or critical issues', async ({ page }) => {
  test.setTimeout(600_000);
  // S1: empty, then a file it cannot read
  await toInput(page);
  expect(await seriousInEveryState(page)).toEqual([]);
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') });
  await expect(page.getByRole('alert')).toBeVisible();
  expect(await serious(page)).toEqual([]);
  // S2: reading a screenshot on the device
  await toReading(page);
  expect(await seriousInEveryState(page)).toEqual([]);
  await page.unroute('**/ocr/**');
  // S3: review, and an amount error
  await toReview(page);
  expect(await seriousInEveryState(page)).toEqual([]);
  await page.getByRole('button', { name: 'Correct it' }).last().click();
  await page.getByLabel('The right amount, in rupees').fill('lots');
  await page.getByRole('button', { name: 'Save amount' }).click();
  await expect(page.getByText(/whole rupees/)).toBeVisible();
  expect(await serious(page)).toEqual([]);
  // S4: no ladder; low confidence; a pick
  await toUnderstand(page);
  expect(await seriousInEveryState(page)).toEqual([]);
  await toUnderstand(page, 'asdf qwer');
  expect(await serious(page)).toEqual([]);
  await page.getByRole('radio', { name: 'Pushes back on the price' }).check({ force: true });
  expect(await serious(page)).toEqual([]);
  // S5, tree open
  await toPlaybook(page);
  await openTree(page);
  expect(await seriousInEveryState(page)).toEqual([]);
  // S6: the drawer, in both languages
  await page.getByRole('button', { name: 'Why this? Floor (for you only)' }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { level: 2 })).toBeVisible();
  expect(await serious(page)).toEqual([]);
  await page.getByRole('button', { name: 'Close' }).click();
  // S7: a template draft, a failed check, the AI brief, a rejected and an accepted wording
  await page.getByRole('button', { name: 'Draft this reply', disabled: false }).first().click();
  await expect(page.getByRole('heading', { name: 'Draft your reply' })).toBeVisible();
  expect(await seriousInEveryState(page)).toEqual([]);
  const template = await page.getByLabel('Your draft').inputValue();
  await page.getByLabel('Your draft').fill('Or maybe 42k, plus GST.');
  await expect(page.locator('.draft-fail')).toBeVisible();
  expect(await serious(page)).toEqual([]);
  await page.getByLabel('Your draft').fill(template);
  await page.getByRole('button', { name: 'Improve wording with AI' }).click();
  expect(await serious(page)).toEqual([]);
  let reply = 'Okay, ₹41,234 then.';
  await page.route('**/v1/draft', (r) =>
    r.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ draft: reply, provider: 'test' }),
    }),
  );
  await page.getByRole('button', { name: 'Send this brief' }).click();
  await expect(page.getByText(/was not used/)).toBeVisible();
  expect(await serious(page)).toEqual([]);
  reply = `${template} Thank you!`;
  await page.getByRole('button', { name: 'Improve wording with AI' }).click();
  await page.getByRole('button', { name: 'Send this brief' }).click();
  await expect(page.getByText('The new wording passed the number check.')).toBeVisible();
  expect(await seriousInEveryState(page)).toEqual([]);
});

for (const width of [360, 768, 1280]) {
  test(`at ${width} px: no sideways scroll, 44 px targets, no fades, on every flow screen`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 800 });
    await toInput(page);
    expect(await layoutProblems(page)).toEqual([]);
    await shot(page, 's1-input');
    await toReading(page);
    expect(await layoutProblems(page)).toEqual([]);
    await shot(page, 's2-extracting');
    // Back while reading cancels: the late result never opens the review
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByRole('button', { name: 'Add a client conversation' })).toBeVisible();
    await page.unroute('**/ocr/**');
    await toReview(page);
    expect(await layoutProblems(page)).toEqual([]);
    await shot(page, 's3-review');
    await confirmAll(page);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByText('In short')).toBeVisible();
    expect(await layoutProblems(page)).toEqual([]);
    await shot(page, 's4-understand');
    await page.getByRole('button', { name: 'Use the example deal' }).click();
    await page.getByRole('button', { name: 'See my playbook' }).click();
    await expect(page.getByRole('heading', { name: 'Your playbook' })).toBeVisible();
    await openTree(page);
    expect(await layoutProblems(page)).toEqual([]);
    await shot(page, 's5-playbook');
    await page.getByRole('button', { name: 'Why this? Floor (for you only)' }).click();
    await expect(page.getByRole('dialog').getByRole('heading', { level: 2 })).toBeVisible();
    expect(await layoutProblems(page)).toEqual([]);
    await shot(page, 's6-why');
    await page.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Draft this reply', disabled: false }).first().click();
    await expect(page.getByRole('heading', { name: 'Draft your reply' })).toBeVisible();
    await page.getByRole('button', { name: 'Improve wording with AI' }).click();
    expect(await layoutProblems(page)).toEqual([]);
    await shot(page, 's7-draft');
  });
}

test('privacy: no request carries the conversation; the opt-in sends exactly the shown brief', async ({
  page,
  context,
  baseURL,
}) => {
  const seen: Request[] = [];
  context.on('request', (r) => seen.push(r));
  const workers: string[] = [];
  page.on('worker', (w) => workers.push(w.url()));

  await toDraft(page);
  const origin = new URL(baseURL!).origin;
  const check = async (rs: Request[]) => {
    for (const r of rs) {
      // the one cross-origin request allowed is the opt-in brief, to the API Worker only
      const brief = r.method() === 'POST' && new URL(r.url()).pathname === '/v1/draft';
      expect(new URL(r.url()).origin, r.url()).toBe(brief ? WORKER : origin);
      const body = r.postData() ?? '';
      const url = decodeURIComponent(r.url());
      const headers = JSON.stringify(await r.allHeaders());
      for (const n of NEEDLES) {
        expect(body.includes(n), `body of ${r.url()} contains ${n}`).toBe(false);
        expect(url.includes(n), `URL ${r.url()} contains ${n}`).toBe(false);
        expect(headers.includes(n), `headers of ${r.url()} contain ${n}`).toBe(false);
      }
    }
  };
  await page.waitForLoadState('networkidle');
  expect(workers.length, 'the analyser ran in a Web Worker').toBeGreaterThan(0);
  expect(seen.length).toBeGreaterThan(0);
  for (const r of seen) expect(r.method(), r.url()).toBe('GET');
  await check(seen);

  // nothing is stored but the deal and the user's own draft
  const stored = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const open = indexedDB.open('molbhav');
        open.onsuccess = () => {
          const all = open.result.transaction('deals').objectStore('deals').getAll();
          all.onsuccess = () => {
            const s = JSON.stringify(all.result, (_, v) => (typeof v === 'bigint' ? `${v}` : v));
            open.result.close();
            resolve(s + JSON.stringify(localStorage));
          };
        };
      }),
  );
  for (const n of NEEDLES) expect(stored.includes(n), `storage contains ${n}`).toBe(false);

  // the opt-in: shown first, sent only on confirm, body equal to what was shown
  await page.route('**/v1/draft', (r) =>
    r.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ draft: 'Sure.', provider: 'test' }),
    }),
  );
  await page.getByRole('button', { name: 'Improve wording with AI' }).click();
  const shown = (await page.locator('[data-brief]').textContent())!;
  expect(seen.filter((r) => r.method() === 'POST')).toEqual([]);
  const posted = page.waitForRequest((r) => r.method() === 'POST');
  await page.getByRole('button', { name: 'Send this brief' }).click();
  const post = await posted;
  expect(post.url()).toBe(`${WORKER}/v1/draft`);
  expect(post.postData()).toBe(shown);
  expect(Object.keys(JSON.parse(shown) as object)).toEqual([
    'kind',
    'move',
    'objection',
    'lang',
    'tone',
    'condition',
    'unit',
    'numbers',
  ]);
  await expect(page.getByText('The new wording passed the number check.')).toBeVisible();
  await check(seen);
  expect(seen.filter((r) => r.method() === 'POST')).toHaveLength(1);
});

for (const entry of ['button', 'deep link'] as const)
  test(`demo safety (${entry}): the sample conversation runs S1 → S7 offline, wording falls back quietly`, async ({
    page,
    context,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const requests: string[] = [];
    await page.goto(entry === 'button' ? '/' : '/#sample');
    await page.waitForLoadState('networkidle');
    // from here on there is no network at all: the page and its assets are already loaded
    await context.setOffline(true);
    page.on('request', (r) => requests.push(r.url()));
    if (entry === 'button')
      await page.getByRole('button', { name: 'Try a sample conversation' }).click();
    await expect(page.getByRole('heading', { name: 'Check what was read' })).toBeVisible();
    await expect(page.locator('[data-sample]')).toContainText('Sample data');
    await expect(page.getByText('₹30,000').first()).toBeVisible();
    expect(new URL(page.url()).hash).toBe('');
    await confirmAll(page);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByText('In short')).toBeVisible();
    await page.getByRole('button', { name: 'See my playbook' }).click();
    await expect(page.getByRole('heading', { name: 'Your playbook' })).toBeVisible();
    await page.getByRole('button', { name: 'Draft this reply', disabled: false }).first().click();
    await expect(page.getByRole('heading', { name: 'Draft your reply' })).toBeVisible();
    const template = await page.getByLabel('Your draft').inputValue();
    expect(template.length).toBeGreaterThan(20);
    await page.getByRole('button', { name: 'Improve wording with AI' }).click();
    await page.getByRole('button', { name: 'Send this brief' }).click();
    await expect(page.getByText(/Offline wording/)).toBeVisible({ timeout: 15_000 });
    expect(await page.getByLabel('Your draft').inputValue()).toBe(template);
    await expect(page.getByRole('alert')).toHaveCount(0);
    // no OCR was loaded and nothing went to another site
    // (a font subset drawn for the first time may be asked for from this site; offline it falls back)
    const origin = new URL(page.url()).origin;
    expect(
      requests.filter(
        (u) =>
          /ocr|tesseract|traineddata/i.test(u) ||
          (new URL(u).origin !== origin && u !== `${WORKER}/v1/draft`),
      ),
    ).toEqual([]);
    expect(errors).toEqual([]);
  });

test('S1 says plainly that the chat is read on the device', async ({ page }) => {
  await toInput(page);
  await expect(page.locator('.privacy-line')).toHaveText(
    'Your chat is read on this device only. It is never uploaded or stored.',
  );
});
