/**
 * Typed client for the opt-in "Improve wording with AI" call (for T6). It sends only the
 * structured brief, the planner's DraftRequest, and re-checks any returned text on the device
 * with checkDraft against allowedFor(brief): a failure, an error or any non-draft answer gives
 * { fallback: "template" }, and the app shows its template draft.
 *
 * Show the user `briefPreview(request)` (exactly the JSON body) before they confirm.
 */
import { allowedFor, checkDraft, type DraftRequest } from '@molbhav/planner';
import { toWire, type WireBrief } from './brief.ts';

export type { WireBrief } from './brief.ts';
export type { DraftRequest } from '@molbhav/planner';

export type DraftResult =
  | { ok: true; text: string; provider: string }
  | { ok: false; fallback: 'template'; reason: string };

/** exactly the body the client will send */
export const briefPreview = (r: DraftRequest): WireBrief => toWire(r);

export const requestDraft = async (
  endpoint: string,
  r: DraftRequest,
  opts: { fetch?: typeof fetch; signal?: AbortSignal } = {},
): Promise<DraftResult> => {
  const doFetch = opts.fetch ?? fetch;
  const fallback = (reason: string): DraftResult => ({ ok: false, fallback: 'template', reason });
  let body: unknown;
  try {
    const res = await doFetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(toWire(r)),
      credentials: 'omit',
      ...(opts.signal ? { signal: opts.signal } : {}),
    });
    if (!res.ok) return fallback(`http_${res.status}`);
    body = await res.json();
  } catch {
    return fallback('network');
  }
  if (typeof body !== 'object' || body === null) return fallback('bad_response');
  const b = body as Record<string, unknown>;
  if (typeof b.draft !== 'string')
    return fallback(typeof b.reason === 'string' ? b.reason : 'no_draft');
  if (!checkDraft(b.draft, allowedFor(r)).ok) return fallback('device_check_failed');
  return { ok: true, text: b.draft, provider: typeof b.provider === 'string' ? b.provider : '' };
};
