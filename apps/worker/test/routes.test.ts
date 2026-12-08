import { describe, expect, it } from 'vitest';
import worker, { VERSION, createHandler, type Env } from '../src/index.ts';
import { MAX_BODY_BYTES, parseBrief, toWire } from '../src/brief.ts';
import { RateLimiter } from '../src/ratelimit.ts';

const URL_BASE = 'https://worker.test';
const SITE = 'https://app.test';
const env: Env = { SITE_ORIGIN: SITE };
// no AI binding: a valid brief can only get the fallback; logs are dropped; no rate limit here
const h = createHandler({ log: () => {}, limiter: new RateLimiter(1_000_000) });
const handle = (req: Request) => h(req, env);
const SENTINEL = 'CLIENT_MESSAGE_SENTINEL mera budget sirf 20000 hai';

const brief = {
  kind: 'HOLD',
  move: 'PUSHBACK',
  objection: 'BUDGET',
  lang: 'en',
  tone: 'polite',
  condition: null,
  unit: 'fixed',
  numbers: { your_price: '52500' },
};

const post = (body: unknown, headers: Record<string, string> = {}, raw = false) =>
  handle(
    new Request(`${URL_BASE}/v1/draft`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: SITE, ...headers },
      body: raw ? (body as string) : JSON.stringify(body),
    }),
  );

describe('routes', () => {
  it('GET /health answers ok and the version', async () => {
    const res = await worker.fetch(new Request(`${URL_BASE}/health`), env);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^application\/json/);
    expect(await res.json()).toEqual({ ok: true, version: VERSION });
  });

  it('anything else is 404, and a wrong method is 405', async () => {
    for (const path of ['/', '/v1', '/v1/draft/', '/health/x', '/v2/draft'])
      expect((await handle(new Request(`${URL_BASE}${path}`))).status).toBe(404);
    expect((await handle(new Request(`${URL_BASE}/health`, { method: 'POST' }))).status).toBe(405);
    expect(
      (await handle(new Request(`${URL_BASE}/v1/draft`, { headers: { origin: SITE } }))).status,
    ).toBe(405);
  });
});

describe('POST /v1/draft: input', () => {
  it('a valid brief with no provider gets the template fallback', async () => {
    const res = await post(brief);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ fallback: 'template', reason: 'provider_unavailable' });
  });

  it('rejects free text, unknown keys, non-enum strings and bad numbers', async () => {
    const bad: unknown[] = [
      { ...brief, message: SENTINEL },
      { ...brief, note: '' },
      { ...brief, kind: SENTINEL },
      { ...brief, move: 'pushback' },
      { ...brief, lang: 'hi' },
      { ...brief, tone: 'rude' },
      { ...brief, condition: SENTINEL },
      { ...brief, unit: 'day' },
      { ...brief, numbers: { your_price: 52500 } },
      { ...brief, numbers: { your_price: '052500' } },
      { ...brief, numbers: { your_price: '-1' } },
      { ...brief, numbers: { your_price: '0' } },
      { ...brief, numbers: { your_price: '52,500' } },
      { ...brief, numbers: { your_price: '1e5' } },
      { ...brief, numbers: { your_price: '1234567890123' } },
      { ...brief, numbers: { floor: '38000' } },
      { ...brief, numbers: { note: SENTINEL } },
      { ...brief, numbers: ['52500'] },
      [],
      null,
      SENTINEL,
      42,
    ];
    for (const b of bad) {
      const res = await post(b);
      expect(res.status, JSON.stringify(b)).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid_brief' });
    }
  });

  it('rejects broken JSON, a wrong content type and an oversize body', async () => {
    expect((await post('{"kind":', {}, true)).status).toBe(400);
    expect((await post(SENTINEL, {}, true)).status).toBe(400);
    expect((await post(brief, { 'content-type': 'text/plain' })).status).toBe(415);
    const big = { ...brief, pad: 'x'.repeat(MAX_BODY_BYTES) };
    expect((await post(big)).status).toBe(413);
  });

  it('the wire form round-trips through parseBrief', () => {
    const r = parseBrief(brief);
    expect(r?.numbers.your_price).toBe(52500n);
    expect(toWire(r!)).toEqual(brief);
  });
});
