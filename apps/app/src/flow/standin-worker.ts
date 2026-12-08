/**
 * STAND-IN for T4's Worker client (apps/worker/src/client.ts). Replaced by T4's client when it
 * lands on main; only flow/seams.ts imports this file.
 *
 * The opt-in "Improve wording with AI" call. Its body is the structured brief only: the option,
 * the move, the reason, the confirmed numbers, the language and the tone (a DraftRequest, which
 * has no free-text field). The client's message is never part of it. The UI shows `briefJson`
 * before sending, and sends exactly that string.
 */
import { isDraftRequest, type DraftRequest } from '@molbhav/planner';

export const DRAFT_PATH = '/v1/draft';

/** the brief as it is shown and sent: bigints as decimal strings, keys in a fixed order */
export const briefJson = (r: DraftRequest): string =>
  JSON.stringify(
    {
      option: r.kind,
      move: r.move,
      objection: r.objection,
      condition: r.condition,
      lang: r.lang,
      tone: r.tone,
      unit: r.unit,
      numbers: Object.fromEntries(
        Object.entries(r.numbers).map(([k, v]) => [k, (v as bigint).toString()]),
      ),
    },
    null,
    2,
  );

export type WordingResult =
  { ok: true; text: string } | { ok: false; reason: 'network' | 'bad_response' | 'invalid_brief' };

export const improveWording = async (
  r: DraftRequest,
  opts: { fetch?: typeof fetch; signal?: AbortSignal } = {},
): Promise<WordingResult> => {
  if (!isDraftRequest(r)) return { ok: false, reason: 'invalid_brief' };
  const f = opts.fetch ?? fetch;
  let res: Response;
  try {
    res = await f(DRAFT_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: briefJson(r),
      credentials: 'omit',
      ...(opts.signal ? { signal: opts.signal } : {}),
    });
  } catch {
    return { ok: false, reason: 'network' };
  }
  if (!res.ok) return { ok: false, reason: 'bad_response' };
  try {
    const j = (await res.json()) as unknown;
    const text = (j as { text?: unknown } | null)?.text;
    return typeof text === 'string' && text.trim() !== ''
      ? { ok: true, text }
      : { ok: false, reason: 'bad_response' };
  } catch {
    return { ok: false, reason: 'bad_response' };
  }
};
