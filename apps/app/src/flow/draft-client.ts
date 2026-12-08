/**
 * The opt-in "Improve wording with AI" call, through T4's client (@molbhav/worker/client). The
 * body is the structured brief only (a DraftRequest has no free-text field); the client's message
 * is never part of it. The UI shows `briefJson` before sending: it is exactly the body T4's client
 * sends, JSON.stringify(briefPreview(r)).
 */
import { briefPreview, requestDraft, type DraftRequest } from '@molbhav/worker/client';

export const DRAFT_PATH = '/v1/draft';

/** the brief as it is shown, byte for byte the body that is sent */
export const briefJson = (r: DraftRequest): string => JSON.stringify(briefPreview(r));

export type WordingResult =
  | { ok: true; text: string }
  /** `draft` is the wording the device check refused, so the screen can say which numbers */
  | { ok: false; reason: string; draft?: string };

export const improveWording = async (
  r: DraftRequest,
  opts: { fetch?: typeof fetch; signal?: AbortSignal } = {},
): Promise<WordingResult> => {
  const f = opts.fetch ?? ((input, init) => fetch(input, init));
  let refused: string | undefined;
  const keepDraft: typeof fetch = async (input, init) => {
    const res = await f(input, init);
    try {
      const j = (await res.clone().json()) as { draft?: unknown } | null;
      if (typeof j?.draft === 'string') refused = j.draft;
    } catch {
      // not JSON: T4's client falls back to the template
    }
    return res;
  };
  const out = await requestDraft(DRAFT_PATH, r, {
    fetch: keepDraft,
    ...(opts.signal ? { signal: opts.signal } : {}),
  });
  if (out.ok) return { ok: true, text: out.text };
  return out.reason === 'device_check_failed' && refused !== undefined
    ? { ok: false, reason: out.reason, draft: refused }
    : { ok: false, reason: out.reason };
};
