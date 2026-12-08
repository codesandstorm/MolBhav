#!/usr/bin/env node
/**
 * Smoke test for a deployed MolBhav (docs/product/16_deploy.md §9).
 *
 *   node scripts/smoke-deployed.mjs --app <url> [--worker <url>] [--site <url>]
 *
 * Checks, against the live URLs:
 * - app: the page loads with the security headers in apps/app/public/_headers, hashed assets
 *   are immutable and the service worker is no-cache;
 * - app: the ladder computes in a real browser (Playwright: fill the setup, see the floor),
 *   with no CSP violation and no request to another origin except the Worker;
 * - app: the OCR worker (found by following the lazy chunks) loads tesseract, its wasm and the
 *   English data and reads a synthetic image, under the live CSP (skipped before track T1);
 * - site (optional): the page loads with its security headers;
 * - worker (optional): GET /health is OK; POST /v1/draft rejects bad input with a 4xx; CORS
 *   answers only the app origin, never `*` or a foreign origin.
 *
 * Sends no client text anywhere: the only bodies posted are deliberately invalid probes.
 * Exits 1 when any check fails. Skipped checks print SKIP and do not fail the run.
 */
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const strip = (u) => (u ? u.replace(/\/+$/, '') : u);
const APP = strip(arg('app'));
const WORKER = strip(arg('worker'));
const SITE = strip(arg('site'));
if (!APP) {
  console.error(
    'usage: node scripts/smoke-deployed.mjs --app <url> [--worker <url>] [--site <url>]',
  );
  process.exit(2);
}
const FOREIGN = 'https://smoke-probe.invalid';

let failed = 0;
const pass = (name, detail = '') => console.log(`PASS ${name}${detail ? ` (${detail})` : ''}`);
const fail = (name, detail) => {
  failed += 1;
  console.log(`FAIL ${name}: ${detail}`);
};
const skip = (name, why) => console.log(`SKIP ${name}: ${why}`);
const check = async (name, fn) => {
  try {
    const detail = await fn();
    pass(name, detail);
  } catch (e) {
    fail(name, e instanceof Error ? e.message : String(e));
  }
};
const expect = (ok, msg) => {
  if (!ok) throw new Error(msg);
};

/** Security headers both Pages projects must send on the document. */
const checkDocHeaders = (h, extra = []) => {
  const csp = h.get('content-security-policy') ?? '';
  expect(csp, 'no Content-Security-Policy header');
  expect(!/unsafe-inline/.test(csp), `CSP allows 'unsafe-inline': ${csp}`);
  expect(!/(?<!wasm-)unsafe-eval/.test(csp), `CSP allows 'unsafe-eval': ${csp}`);
  for (const d of ["default-src 'self'", "object-src 'none'", "frame-ancestors 'none'", ...extra])
    expect(csp.includes(d), `CSP lacks ${d}`);
  expect(h.get('x-content-type-options') === 'nosniff', 'X-Content-Type-Options is not nosniff');
  expect(h.get('referrer-policy') === 'no-referrer', 'Referrer-Policy is not no-referrer');
  expect(
    /camera=\(\)/.test(h.get('permissions-policy') ?? ''),
    'Permissions-Policy lacks camera=()',
  );
  expect(
    h.get('cache-control') === 'no-cache',
    `document Cache-Control: ${h.get('cache-control')}`,
  );
  return csp;
};

// ---------- app: headers ----------
let appHtml = '';
await check('app headers', async () => {
  const res = await fetch(`${APP}/`);
  expect(res.ok, `GET / → ${res.status}`);
  const csp = checkDocHeaders(res.headers, ["manifest-src 'self'"]);
  appHtml = await res.text();
  if (WORKER) {
    const origin = new URL(WORKER).origin;
    expect(csp.includes(origin), `connect-src does not allow the Worker origin ${origin}`);
  }
  const asset = /src="(\/assets\/[^"]+\.js)"/.exec(appHtml)?.[1];
  expect(asset, 'no /assets/*.js script in the page');
  const a = await fetch(`${APP}${asset}`);
  expect(
    a.headers.get('cache-control') === 'public, max-age=31536000, immutable',
    `${asset} Cache-Control: ${a.headers.get('cache-control')}`,
  );
  const sw = await fetch(`${APP}/sw.js`);
  expect(sw.ok && sw.headers.get('cache-control') === 'no-cache', 'sw.js missing or cached');
  return `${res.status}, CSP + 4 headers, ${asset} immutable, sw.js no-cache`;
});

// ---------- app: the ladder in a browser ----------
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const violations = [];
  const errors = [];
  const foreign = [];
  const allowed = [new URL(APP).origin, ...(WORKER ? [new URL(WORKER).origin] : [])];
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) violations.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  // context-wide, so requests from the OCR Worker and tesseract's nested worker count too
  context.on('request', (r) => {
    const u = r.url();
    if (/^https?:/.test(u) && !allowed.includes(new URL(u).origin)) foreign.push(u);
  });

  await check('app ladder computes', async () => {
    await page.goto(`${APP}/`);
    await page.getByRole('button', { name: 'Start my deal' }).click();
    await page.getByLabel('How long will this project take?').fill('7');
    await page.getByLabel('How many days can you bill in a month?').fill('18');
    await page.getByLabel('What do you need to earn in a month?').fill('90000');
    await page.getByLabel('Direct costs for this work').fill('3000');
    await page.getByRole('button', { name: 'Calculate my ladder' }).click();
    const heading = page.getByRole('heading', { name: 'Your price ladder' });
    await heading.waitFor({ timeout: 15000 });
    const text = await page.locator('body').innerText();
    expect(/floor/i.test(text), 'ladder screen does not mention the floor');
    const rupees = text.match(/₹\s?[\d,]+/g) ?? [];
    expect(rupees.length >= 3, `expected the rung prices, saw ${rupees.length} ₹ amounts`);
    expect(violations.length === 0, `CSP violations: ${violations.join(' | ')}`);
    expect(errors.length === 0, `page errors: ${errors.join(' | ')}`);
    expect(foreign.length === 0, `requests to other origins: ${foreign.join(', ')}`);
    return `floor shown, ${rupees.slice(0, 3).join(' / ')}`;
  });

  // ---------- app: OCR worker (track T1) ----------
  // The OCR Worker is referenced from a lazy chunk, not from the entry script, so follow every
  // /assets/*.js the bundle references until the worker file turns up.
  const seen = new Set();
  const queue = [...appHtml.matchAll(/src="\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
  let ocrUrl;
  while (queue.length && !ocrUrl && seen.size < 100) {
    const b = queue.shift();
    if (seen.has(b)) continue;
    seen.add(b);
    const js = await (await fetch(`${APP}/${b}`)).text();
    // chunks name each other as `assets/x.js` or, for lazy imports, `./x.js` (same folder)
    for (const m of js.matchAll(/(?:assets\/|\.\/)([\w.-]+\.js)/g)) {
      const u = `assets/${m[1]}`;
      if (/^assets\/ocr\.worker[\w.-]*\.js$/.test(u)) ocrUrl = u;
      else if (!seen.has(u)) queue.push(u);
    }
  }
  if (!ocrUrl) {
    skip('app OCR worker runs', `no ocr.worker in ${seen.size} chunks (track T1 not landed)`);
  } else {
    await check('app OCR worker runs', async () => {
      const before = { violations: violations.length, foreign: foreign.length };
      // Start the Worker exactly as the app does and give it a synthetic image (drawn here, no
      // client text): this loads tesseract, its wasm core and the English data from /ocr/
      // under the live CSP, and recognises one line.
      const outcome = await page.evaluate(
        async (u) => {
          const canvas = new globalThis.OffscreenCanvas(480, 80);
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, 480, 80);
          ctx.fillStyle = '#000';
          ctx.font = '40px sans-serif';
          ctx.fillText('Budget 45000', 16, 55);
          const image = await canvas.convertToBlob({ type: 'image/png' });
          return new Promise((resolve) => {
            const w = new globalThis.Worker(u, { type: 'module' });
            const t = setTimeout(() => (w.terminate(), resolve({ type: 'timeout' })), 120000);
            const end = (r) => (clearTimeout(t), w.terminate(), resolve(r));
            w.onerror = (e) => end({ type: 'error', message: e.message });
            w.onmessage = (e) => {
              if (e.data?.type === 'done') end({ type: 'done', page: JSON.stringify(e.data.page) });
              else if (e.data?.type === 'error') end({ type: 'error', message: e.data.message });
            };
            w.postMessage({ id: 1, image, hindi: false });
          });
        },
        new URL(ocrUrl, `${APP}/`).href,
      );
      expect(outcome.type === 'done', `OCR ${outcome.type}: ${outcome.message ?? ''}`);
      expect(/45000/.test(outcome.page), 'OCR finished but did not read the number 45000');
      const v = violations.slice(before.violations);
      const f = foreign.slice(before.foreign);
      expect(v.length === 0, `CSP violations: ${v.join(' | ')}`);
      expect(f.length === 0, `requests to other origins: ${f.join(', ')}`);
      return `${ocrUrl} read "45000" from a synthetic image, no CSP violation, same-origin only`;
    });
  }
} finally {
  await browser.close();
}

// ---------- site ----------
if (SITE) {
  await check('site headers', async () => {
    const res = await fetch(`${SITE}/`);
    expect(res.ok, `GET / → ${res.status}`);
    checkDocHeaders(res.headers);
    return `${res.status}, CSP + 4 headers`;
  });
} else skip('site headers', 'no --site given');

// ---------- worker ----------
if (!WORKER) {
  skip('worker /health', 'no --worker given');
  skip('worker /v1/draft rejects bad input', 'no --worker given');
  skip('worker CORS locked', 'no --worker given');
} else {
  const appOrigin = new URL(APP).origin;
  await check('worker /health', async () => {
    const res = await fetch(`${WORKER}/health`);
    expect(res.status === 200, `GET /health → ${res.status}`);
    return `${res.status} ${(await res.text()).slice(0, 80)}`;
  });
  await check('worker /v1/draft rejects bad input', async () => {
    const probes = [
      ['empty object', '{}'],
      ['not JSON', 'not json'],
      ['free text field', JSON.stringify({ message: 'probe', move: 'NOPE' })],
    ];
    const seen = [];
    for (const [name, body] of probes) {
      const res = await fetch(`${WORKER}/v1/draft`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: appOrigin },
        body,
      });
      expect(res.status >= 400 && res.status < 500, `${name} → ${res.status}`);
      seen.push(res.status);
    }
    return `4xx for all probes: ${seen.join(', ')}`;
  });
  await check('worker CORS locked', async () => {
    const pre = (origin) =>
      fetch(`${WORKER}/v1/draft`, {
        method: 'OPTIONS',
        headers: {
          origin,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type',
        },
      });
    const bad = await pre(FOREIGN);
    const badAllow = bad.headers.get('access-control-allow-origin');
    expect(badAllow !== '*' && badAllow !== FOREIGN, `foreign origin allowed: ${badAllow}`);
    const good = await pre(appOrigin);
    const goodAllow = good.headers.get('access-control-allow-origin');
    expect(goodAllow === appOrigin, `app origin not allowed (got ${goodAllow})`);
    return `app origin allowed, foreign origin refused (${bad.status})`;
  });
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
