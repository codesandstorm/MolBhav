/**
 * S4 understanding: the rule analyser on the latest client message. The move and objection are
 * an ESTIMATE; the amount is the one the user confirmed (USER DECISION). The explanation lists
 * the rules that fired and their weights, never the client's words: client text stays out of
 * every explanation (privacy, 19 §4).
 */
import { analyse, type Analysis } from '@molbhav/analyser';
import { bi, explanation, type ExplanationSet, type TraceInput } from '@molbhav/explain';
import { formatINR } from '@molbhav/engine';
import { offerOf } from './state.ts';
import type { Thread, ThreadMessage, Understanding } from './types.ts';

export const MOVE_ID = 'analyser.move';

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
    explanationId: MOVE_ID,
  };
  return { understanding, explanations: explainUnderstanding(thread, understanding) };
};

const margin = (x: number) => x.toFixed(2);

/**
 * The `analyser.move` explanation for an understanding. When the user picked the move by hand
 * (label USER DECISION) the rules are still listed, as what the analyser had suggested.
 */
export const explainUnderstanding = (thread: Thread, u: Understanding): ExplanationSet => {
  const m = thread.messages.find((x) => x.id === u.messageId) ?? null;
  const a = runAnalysis(thread, m);
  const quoteSent = m === null ? null : quoteSentBefore(thread, m.id);
  const inputs: TraceInput[] = (a?.evidence ?? []).map((e) => ({
    name: bi(`Rule ${e.rule}`, `Rule ${e.rule}`),
    value: `${e.supports} +${e.weight}`,
    label: 'ESTIMATE',
  }));
  inputs.push(
    {
      name: bi('Score margin (top two moves)', 'Score margin (top do moves)'),
      value: margin(a?.confidence ?? 0),
      label: 'CALCULATION',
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
  );
  const counterfactuals = [];
  if (m !== null) {
    const flipped = quoteSent === true ? false : true;
    const alt = analyse(m.text, { quoteSent: flipped });
    counterfactuals.push({
      change: bi(
        flipped ? 'If you had already sent a quote' : 'If you had not sent a quote yet',
        flipped ? 'Agar aapne quote bhej diya hota' : 'Agar aapne abhi quote nahi bheja hota',
      ),
      result: `${alt.move ?? 'none'} (margin ${margin(alt.confidence)})`,
    });
  }
  const e = explanation({
    id: MOVE_ID,
    label: u.label,
    title: bi('What their latest message is doing', 'Unka latest message kya keh raha hai'),
    inputs,
    formula: bi(
      'Each rule that matches adds its weight to one move or objection. The move with the highest score wins; the margin between the top two scores is the confidence.',
      'Har matching rule apna weight kisi move ya objection ko deta hai. Sabse zyada score wala move jeet-ta hai; top do scores ka margin hi confidence hai.',
    ),
    result: `${u.move ?? 'none'} · objection ${u.objection ?? 'none'} (margin ${margin(u.confidence)})`,
    plain: bi(
      u.move === null
        ? 'No rule matched clearly, so pick what their message is doing yourself.'
        : 'This is a guess from fixed word rules. Check it; you can pick another one.',
      u.move === null
        ? 'Koi rule saaf match nahi hua, isliye message ka matlab khud chuniye.'
        : 'Yeh fixed word rules se ek andaaza hai. Check kijiye; aap doosra chun sakte hain.',
    ),
    counterfactuals,
    changers: [
      bi('Picking the move yourself', 'Move khud chunna'),
      bi('Correcting their amount', 'Unka amount theek karna'),
    ],
  });
  return { [MOVE_ID]: e };
};
