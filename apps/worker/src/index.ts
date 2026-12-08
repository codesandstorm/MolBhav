/**
 * MolBhav API Worker (track T4). Routes:
 * - GET /health → { ok: true, version }
 * - POST /v1/draft → validates the structured brief (brief.ts); the skeleton answers
 *   { fallback: "template" } without calling a model, so the app uses its template draft
 * - anything else → 404
 *
 * Request content is never logged.
 */
import { MAX_BODY_BYTES, parseBrief } from './brief.ts';

export const VERSION = '0.1.0';

/** the bindings and vars in wrangler.toml */
export interface Env {
  AI?: unknown;
  SITE_ORIGIN?: string;
  PROVIDER?: string;
  MODEL?: string;
  DAILY_NEURON_BUDGET?: string;
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

const error = (status: number, code: string) => json({ error: code }, status);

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

const draft = async (req: Request): Promise<Response> => {
  const type = req.headers.get('content-type') ?? '';
  if (!/^application\/json(\s*;\s*charset=utf-8)?$/i.test(type.trim()))
    return error(415, 'unsupported_media_type');
  const bytes = await readLimited(req, MAX_BODY_BYTES);
  if (bytes === null) return error(413, 'too_large');
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return error(400, 'invalid_json');
  }
  const brief = parseBrief(value);
  if (brief === null) return error(400, 'invalid_brief');
  return json({ fallback: 'template' });
};

export const handle = async (req: Request): Promise<Response> => {
  const { pathname } = new URL(req.url);
  if (pathname === '/health') {
    if (req.method !== 'GET') return error(405, 'method_not_allowed');
    return json({ ok: true, version: VERSION });
  }
  if (pathname === '/v1/draft') {
    if (req.method !== 'POST') return error(405, 'method_not_allowed');
    return draft(req);
  }
  return error(404, 'not_found');
};

export default {
  fetch: (req: Request): Promise<Response> => handle(req),
};
