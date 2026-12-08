/**
 * Privacy, derived data: nothing that comes from the client's message text leaves the device or
 * is stored, except the opt-in brief. "Derived" covers the text itself, its distinctive words and
 * numbers, and what the analyser reads out of it: every rule phrase it matched and the words read
 * as a price (the Why drawer shows these, so they exist in memory).
 *
 * Checked through the whole flow, S1 → S7, and after the opt-in "Improve wording" call:
 * - every request: URL, headers and body (the one POST allowed is /v1/draft, and its body must be
 *   exactly the brief the user saw, with no free text);
 * - every IndexedDB database and object store, localStorage, sessionStorage, and Cache Storage
 *   request URLs.
 * Service workers are blocked so page.route can stand in for /v1/draft (privacy.spec.ts covers
 * service-worker traffic).
 */
import { expect, test, type Page, type Request } from '@playwright/test';
import { analyse, explainAnalysis } from '@molbhav/analyser';

test.use({ serviceWorkers: 'block' });

const ME = 'Me: QWZMARK my quote is ₹45,000 for the florist site.';
const CLIENT = 'QwzPriya: Too high yaar, budget is tight. Can you do 40k? Ping 9822233344';
const CONVO = `${ME}\n${CLIENT}`;
const CLIENT_TEXT = CLIENT.slice(CLIENT.indexOf(':') + 1).trim();

/** what the analyser derives from the client's text: the phrases it matched and the price words */
const derived = (): string[] => {
  const a = analyse(CLIENT_TEXT);
  const set = explainAnalysis(a);
  const phrases = a.evidence.map((e) => e.phrase);
  // the explanation quotes the phrases and the price words inside "…"
  const quoted = Object.values(set).flatMap((e) =>
    [...e.inputs.map((i) => `${i.name.en} ${i.value}`)].flatMap((s) =>
      [...s.matchAll(/"([^"]+)"/g)].map((m) => m[1]!),
    ),
  );
  return [...phrases, ...quoted];
};

const NEEDLES = [
  // the text and its distinctive pieces
  CLIENT_TEXT,
  'QwzPriya',
  'QWZMARK',
  'florist',
  '9822233344',
  'Too high yaar',
  'budget is tight',
  ...derived(),
]
  .map((s) => s.trim())
  // short fragments (a lone "40k", "do") could match unrelated bytes; the long ones are specific
  .filter((s) => s.length >= 5);

const uniq = [...new Set(NEEDLES)];

const toDraft = async (page: Page) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Add a client conversation' }).click();
  await page.getByLabel('Or paste the messages').fill(CONVO);
  await page.getByRole('button', { name: 'Read messages' }).click();
  await expect(page.getByRole('heading', { name: 'Check what was read' })).toBeVisible();
  const confirm = page.getByRole('button', { name: 'Confirm', exact: true });
  while ((await confirm.count()) > 0) await confirm.first().click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByText('In short')).toBeVisible();
  // open every Why drawer on the reading, so the derived explanation is built and shown
  const whys = page.getByRole('button', { name: /^Why/ });
  for (let i = 0; i < (await whys.count()); i++) {
    await whys.nth(i).click();
    await page.keyboard.press('Escape');
  }
  await page.getByRole('button', { name: 'Use the example deal' }).click();
  await page.getByRole('button', { name: 'See my playbook' }).click();
  await expect(page.getByRole('heading', { name: 'Your playbook' })).toBeVisible();
  await page.getByRole('button', { name: 'Draft this reply', disabled: false }).first().click();
  await expect(page.getByRole('heading', { name: 'Draft your reply' })).toBeVisible();
};

/** every IndexedDB store, localStorage, sessionStorage and the Cache Storage request URLs */
const everythingStored = (page: Page) =>
  page.evaluate(async () => {
    const out: string[] = [JSON.stringify(localStorage), JSON.stringify(sessionStorage)];
    const big = (_: string, v: unknown) => (typeof v === 'bigint' ? `${v}` : v);
    for (const info of await indexedDB.databases()) {
      if (!info.name) continue;
      const db = await new Promise<IDBDatabase>((res, rej) => {
        const r = indexedDB.open(info.name!);
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
      for (const store of Array.from(db.objectStoreNames)) {
        const rows = await new Promise<unknown[]>((res, rej) => {
          const g = db.transaction(store).objectStore(store).getAll();
          g.onsuccess = () => res(g.result);
          g.onerror = () => rej(g.error);
        });
        out.push(`${info.name}/${store}:${JSON.stringify(rows, big)}`);
      }
      db.close();
    }
    for (const key of await caches.keys()) {
      const c = await caches.open(key);
      out.push(...(await c.keys()).map((r) => r.url));
    }
    return out.join('\n');
  });

test('nothing derived from the client text is stored or sent, except the opt-in brief', async ({
  page,
  context,
  baseURL,
}) => {
  expect(uniq.length, 'the analyser derived phrases to look for').toBeGreaterThan(8);
  expect(
    derived().some((d) => CLIENT_TEXT.toLowerCase().includes(d.toLowerCase())),
    'derived phrases come from the client text',
  ).toBe(true);

  const seen: Request[] = [];
  context.on('request', (r) => seen.push(r));
  await page.route('**/v1/draft', (r) =>
    r.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ draft: 'Sure, happy to talk.', provider: 'test' }),
    }),
  );

  const origin = new URL(baseURL!).origin;
  const check = async (rs: Request[], brief: string | null) => {
    for (const r of rs) {
      const isBrief = r.method() === 'POST' && new URL(r.url()).pathname === '/v1/draft';
      if (!isBrief) {
        expect(new URL(r.url()).origin, r.url()).toBe(origin);
        expect(r.method(), r.url()).toBe('GET');
      } else {
        expect(r.postData(), 'the POST body is exactly the brief shown').toBe(brief);
        expect(new URL(r.url()).origin, 'the brief goes only to the API Worker').toBe(
          'https://molbhav-worker.molbhav.workers.dev',
        );
      }
      const where = [decodeURIComponent(r.url()), JSON.stringify(await r.allHeaders())];
      if (!isBrief) where.push(r.postData() ?? '');
      for (const n of uniq)
        for (const w of where) expect(w.includes(n), `${r.url()} carries "${n}"`).toBe(false);
    }
  };

  await toDraft(page);
  await page.waitForLoadState('networkidle');
  await check(seen, null);
  expect(seen.filter((r) => r.method() === 'POST')).toEqual([]);
  let stored = await everythingStored(page);
  for (const n of uniq) expect(stored.includes(n), `storage holds "${n}"`).toBe(false);

  // the opt-in: the brief is enumerated fields and confirmed numbers only
  await page.getByRole('button', { name: 'Improve wording with AI' }).click();
  const shown = (await page.locator('[data-brief]').textContent())!;
  for (const n of uniq) expect(shown.includes(n), `the brief carries "${n}"`).toBe(false);
  const posted = page.waitForRequest((r) => r.method() === 'POST');
  await page.getByRole('button', { name: 'Send this brief' }).click();
  await posted;
  await expect(page.getByText('The new wording passed the number check.')).toBeVisible();
  await page.waitForLoadState('networkidle');

  await check(seen, shown);
  expect(seen.filter((r) => r.method() === 'POST')).toHaveLength(1);
  stored = await everythingStored(page);
  for (const n of uniq)
    expect(stored.includes(n), `storage holds "${n}" after the opt-in`).toBe(false);
});
