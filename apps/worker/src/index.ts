/**
 * MolBhav API Worker (track T4). Routes:
 * - GET /health → { ok: true, version }
 * - OPTIONS /v1/draft → CORS preflight, only for SITE_ORIGIN
 * - POST /v1/draft → a structured brief in (brief.ts), a checked wording suggestion out:
 *   { draft, provider } when the model's text passes the server-side check (wording.ts), and
 *   otherwise { fallback: "template", reason }, so the app shows its template draft
 * - anything else → 404
 *
 * Order on POST: origin → rate limit → content type → body size → brief → template draft →
 * provider and price → budget → model call with a timeout → wording check.
 *
 * Logging: one line per request with the route, status, outcome code and duration. Never the
 * body, the brief, the prompt, the model's text, the IP or any header.
 */
import { fillTemplate } from '@molbhav/planner';
import { MAX_BODY_BYTES, parseBrief } from './brief.ts';
import { Budget, estimateInputTokens, neurons, parseBudget, priceOf } from './budget.ts';
import type { Env } from './env.ts';
import { promptFor } from './prompt.ts';
import { MAX_OUTPUT_TOKENS, selectProvider, type Provider } from './provider.ts';
import { RateLimiter, allowed, clientKey } from './ratelimit.ts';
import { checkWording } from './wording.ts';

export type { Env } from './env.ts';

export const VERSION = '0.2.0';

/** how long the Worker waits for the model before answering with the fallback */
export const MODEL_TIMEOUT_MS = 8000;

export type FallbackReason =
  | 'no_template'
  | 'provider_unavailable'
  | 'budget_exhausted'
  | 'model_error'
  | 'timeout'
  | 'check_failed';

export interface LogLine {
  route: string;
  status: number;
  outcome: string;
  ms: number;
}

export interface Deps {
  budget?: Budget;
  limiter?: RateLimiter;
  /** replaces selectProvider(env), for tests */
  provider?: Provider | null;
  timeoutMs?: number;
  clock?: () => number;
  log?: (line: LogLine) => void;
}

const json = (body: unknown, status: number, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...headers,
    },
  });

/** Read at most `max` bytes of the body; null when it is longer. */
export const readLimited = async (req: Request, max: number): Promise<Uint8Array | null> => {
  const declared = req.headers.get('content-length');
  if (declared !== null && !(/^[0-9]+$/.test(declared) && declared.length <= 9)) return null;
  if (declared !== null && BigInt(declared) > BigInt(max)) return null;
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
};

class Timeout extends Error {}

const withTimeout = <T>(work: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> => {
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      ctrl.abort();
      reject(new Timeout());
    }, ms);
  });
  return Promise.race([work(ctrl.signal), expired]).finally(() => clearTimeout(timer));
};

export const createHandler = (deps: Deps = {}) => {
  const clock = deps.clock ?? Date.now;
  const limiter = deps.limiter ?? new RateLimiter(undefined, undefined, clock);
  const timeoutMs = deps.timeoutMs ?? MODEL_TIMEOUT_MS;
  const log = deps.log ?? ((line: LogLine) => console.log(JSON.stringify(line)));
  let budget = deps.budget ?? null;

  const draft = async (
    req: Request,
    env: Env,
    cors: Record<string, string>,
  ): Promise<[Response, string]> => {
    const fail = (status: number, code: string): [Response, string] => [
      json({ error: code }, status, cors),
      code,
    ];
    const fallback = (reason: FallbackReason): [Response, string] => [
      json({ fallback: 'template', reason }, 200, cors),
      `fallback_${reason}`,
    ];

    if (!(await allowed(limiter, env.RATE_LIMITER, clientKey(req))))
      return [
        json({ error: 'rate_limited' }, 429, { ...cors, 'retry-after': '60' }),
        'rate_limited',
      ];
    const type = (req.headers.get('content-type') ?? '').trim();
    if (!/^application\/json(\s*;\s*charset=utf-8)?$/i.test(type))
      return fail(415, 'unsupported_media_type');
    const bytes = await readLimited(req, MAX_BODY_BYTES);
    if (bytes === null) return fail(413, 'too_large');
    let value: unknown;
    try {
      value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
      return fail(400, 'invalid_json');
    }
    const brief = parseBrief(value);
    if (brief === null) return fail(400, 'invalid_brief');

    const template = fillTemplate(brief);
    if (!template.ok) return fallback('no_template');
    const provider = deps.provider !== undefined ? deps.provider : selectProvider(env);
    const price = priceOf(env.MODEL ?? '');
    if (provider === null || price === null) return fallback('provider_unavailable');

    budget ??= new Budget(parseBudget(env.DAILY_NEURON_BUDGET), clock);
    const messages = promptFor(brief, template);
    const chars = messages.reduce((n, m) => n + m.content.length, 0);
    const inputEstimate = estimateInputTokens(chars);
    const reserved = neurons(price, inputEstimate, MAX_OUTPUT_TOKENS);
    if (!budget.reserve(reserved)) return fallback('budget_exhausted');

    let text: string;
    try {
      const out = await withTimeout(
        (signal) => provider.draft({ messages, maxOutputTokens: MAX_OUTPUT_TOKENS }, signal),
        timeoutMs,
      );
      if (out.usage)
        budget.settle(reserved, neurons(price, out.usage.inputTokens, out.usage.outputTokens));
      text = out.text;
    } catch (e) {
      return fallback(e instanceof Timeout ? 'timeout' : 'model_error');
    }
    const verdict = checkWording(text, template.text, brief);
    if (!verdict.ok) return fallback('check_failed');
    return [json({ draft: verdict.text, provider: provider.name }, 200, cors), 'draft'];
  };

  return async (req: Request, env: Env): Promise<Response> => {
    const started = clock();
    const { pathname } = new URL(req.url);
    let res: Response;
    let outcome: string;
    const origin = req.headers.get('origin');
    const site = env.SITE_ORIGIN ?? '';
    const cors: Record<string, string> =
      origin !== null && site !== '' && origin === site
        ? { 'access-control-allow-origin': site, vary: 'Origin' }
        : { vary: 'Origin' };

    if (pathname === '/health') {
      [res, outcome] =
        req.method === 'GET'
          ? [json({ ok: true, version: VERSION }, 200), 'ok']
          : [json({ error: 'method_not_allowed' }, 405), 'method_not_allowed'];
    } else if (pathname === '/v1/draft') {
      if (origin === null || origin !== site || site === '') {
        [res, outcome] = [json({ error: 'forbidden_origin' }, 403, cors), 'forbidden_origin'];
      } else if (req.method === 'OPTIONS') {
        res = new Response(null, {
          status: 204,
          headers: {
            ...cors,
            'access-control-allow-methods': 'POST',
            'access-control-allow-headers': 'content-type',
            'access-control-max-age': '600',
          },
        });
        outcome = 'preflight';
      } else if (req.method === 'POST') {
        [res, outcome] = await draft(req, env, cors);
      } else {
        [res, outcome] = [json({ error: 'method_not_allowed' }, 405, cors), 'method_not_allowed'];
      }
    } else {
      [res, outcome] = [json({ error: 'not_found' }, 404), 'not_found'];
    }
    log({
      route: pathname === '/health' || pathname === '/v1/draft' ? pathname : 'other',
      status: res.status,
      outcome,
      ms: clock() - started,
    });
    return res;
  };
};

/** the deployed handler: one budget and one rate limiter per isolate */
export const handle = createHandler();

export default {
  fetch: (req: Request, env: Env): Promise<Response> => handle(req, env),
};
