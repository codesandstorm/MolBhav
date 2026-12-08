/**
 * Server-side check of a model's wording (fail closed). The model only suggests wording: its
 * text is accepted only when
 * - checkDraft finds no number outside the brief's allowed numbers (allowedFor(brief));
 * - it carries exactly the same numbers as the template draft, none dropped;
 * - every "[your edit: …]" placeholder of the template is still there, word for word;
 * - it has no unfilled slot and is at most MAX_DRAFT_CHARS long.
 * The app runs checkDraft again before it shows the text.
 */
import { EDIT_MARK, allowedFor, checkDraft, type DraftRequest } from '@molbhav/planner';

export const MAX_DRAFT_CHARS = 800;

const approvedValues = (r: ReturnType<typeof checkDraft>): string =>
  [...new Set(r.found.filter((f) => f.ok).map((f) => `${f.kind}:${String(f.value)}`))]
    .sort()
    .join('|');

const placeholders = (text: string): string[] => {
  const out: string[] = [];
  let at = text.indexOf(EDIT_MARK);
  while (at !== -1) {
    const end = text.indexOf(']', at);
    out.push(end === -1 ? text.slice(at) : text.slice(at, end + 1));
    at = text.indexOf(EDIT_MARK, at + EDIT_MARK.length);
  }
  return out;
};

export type WordingVerdict =
  | { ok: true; text: string }
  | { ok: false; why: 'empty' | 'too_long' | 'numbers' | 'dropped_number' | 'placeholder' };

export const checkWording = (
  raw: string,
  template: string,
  brief: DraftRequest,
): WordingVerdict => {
  const text = raw.trim();
  if (text.length === 0) return { ok: false, why: 'empty' };
  if (text.length > MAX_DRAFT_CHARS) return { ok: false, why: 'too_long' };
  if (/[{}]/.test(text)) return { ok: false, why: 'placeholder' };
  const allowed = allowedFor(brief);
  const check = checkDraft(text, allowed);
  if (!check.ok) return { ok: false, why: 'numbers' };
  if (approvedValues(check) !== approvedValues(checkDraft(template, allowed)))
    return { ok: false, why: 'dropped_number' };
  const want = placeholders(template);
  const got = placeholders(text);
  if (want.length !== got.length || want.some((p) => !text.includes(p)))
    return { ok: false, why: 'placeholder' };
  return { ok: true, text };
};
