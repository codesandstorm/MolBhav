/**
 * S4 understanding: the rule analyser on the latest client message. The move and objection are
 * an ESTIMATE; the amount is the one the user confirmed (USER DECISION). The analyser's own
 * explanations (T3) list the rules that fired and the score margin.
 */
import { analyse, ANALYSER_IDS, explainAnalysis, type Analysis } from '@molbhav/analyser';
import { bi, explanation, mergeSets, type ExplanationSet } from '@molbhav/explain';
import { formatINR } from '@molbhav/engine';
import { offerOf } from './state.ts';
import type { Thread, ThreadMessage, Understanding } from './types.ts';

export const UNDERSTANDING_ID = 'thread.understanding';

/**
 * Has the user sent a price before this message? true when a message of mine with a confirmed
 * price comes before it; false when I wrote before it but named no price; null when the thread
 * holds no message of mine before it (the screenshot may have cut it off).
 */
export const quoteSentBefore = (thread: Thread, messageId: string): boolean | null => {
  const idx = thread.messages.findIndex((m) => m.id === messageId);
  const before = thread.messages.slice(0, idx < 0 ? thread.messages.length : idx);
  const mine = before.filter((m) => m.sender === 'me');
  if (mine.some((m) => offerOf(m) !== null)) return true;
  return mine.length > 0 ? false : null;
};

const latestClient = (thread: Thread): ThreadMessage | null =>
  thread.messages.filter((m) => m.sender === 'client').at(-1) ?? null;

const runAnalysis = (thread: Thread, m: ThreadMessage | null): Analysis | null =>
  m === null ? null : analyse(m.text, { quoteSent: quoteSentBefore(thread, m.id) });

/** the latest client message, read by the rules; label ESTIMATE */
export const understand = (
  thread: Thread,
): { understanding: Understanding; explanations: ExplanationSet } => {
  const m = latestClient(thread);
  const a = runAnalysis(thread, m);
  const understanding: Understanding = {
    messageId: m?.id ?? '',
    move: a?.move ?? null,
    objection: a?.objection ?? null,
    amount: m === null ? null : (offerOf(m)?.rupees ?? null),
    confidence: a?.confidence ?? 0,
    label: 'ESTIMATE',
    explanationId: UNDERSTANDING_ID,
  };
  return { understanding, explanations: explainUnderstanding(thread, understanding) };
};

/**
 * The explanations for an understanding: the analyser's own set (`analyser.move`,
 * `analyser.objection`, `analyser.amount`, owned by packages/analyser, T3) plus the thread-level
 * `thread.understanding`, which adds what only the thread knows: the amount the user confirmed
 * and whether a quote was sent before. When the user picked the move by hand (USER DECISION),
 * the analyser's set still shows what the rules had suggested.
 */
export const explainUnderstanding = (thread: Thread, u: Understanding): ExplanationSet => {
  const m = thread.messages.find((x) => x.id === u.messageId) ?? null;
  const quoteSent = m === null ? null : quoteSentBefore(thread, m.id);
  const a = runAnalysis(thread, m) ?? analyse('', { quoteSent: null });
  const analyser = explainAnalysis(a, quoteSent);
  const e = explanation({
    id: UNDERSTANDING_ID,
    label: u.label,
    title: bi('What their latest message is doing', 'Unka latest message kya keh raha hai'),
    inputs: [
      {
        name: bi('Move', 'Move'),
        value: u.move ?? 'none',
        label: u.label,
        from: ANALYSER_IDS.move,
      },
      {
        name: bi('Objection', 'Objection'),
        value: u.objection ?? 'none',
        label: u.label,
        from: ANALYSER_IDS.objection,
      },
      {
        name: bi('Their amount, as you confirmed it', 'Unka amount, jaisa aapne confirm kiya'),
        value: u.amount === null ? 'none' : formatINR(u.amount),
        label: 'USER DECISION',
      },
      {
        name: bi('Quote sent before this message', 'Is message se pehle quote bheja'),
        value: quoteSent === null ? 'not known' : quoteSent ? 'yes' : 'no',
        label: 'FACT',
      },
    ],
    formula: bi(
      'The rules read their latest message; the amount is the one you confirmed on the review screen, not the rules’ reading.',
      'Rules unka latest message padhte hain; amount wahi hai jo aapne review screen par confirm kiya, rules ka andaaza nahi.',
    ),
    result: `${u.move ?? 'none'} · objection ${u.objection ?? 'none'} (margin ${u.confidence.toFixed(2)})`,
    plain: bi(
      u.label === 'USER DECISION'
        ? 'You picked this yourself; the rules’ suggestion is shown below it.'
        : 'This is a guess from fixed word rules. Check it; you can pick another one.',
      u.label === 'USER DECISION'
        ? 'Yeh aapne khud chuna; rules ka suggestion neeche dikhaya gaya hai.'
        : 'Yeh fixed word rules se ek andaaza hai. Check kijiye; aap doosra chun sakte hain.',
    ),
    because: [ANALYSER_IDS.move, ANALYSER_IDS.objection],
    changers: [
      bi('Picking the move yourself', 'Move khud chunna'),
      bi('Correcting their amount', 'Unka amount theek karna'),
    ],
  });
  return mergeSets(analyser, { [UNDERSTANDING_ID]: e });
};
