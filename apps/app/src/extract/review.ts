/**
 * S3 review edits. Pure: each returns a new Thread. The gate is the contract's own
 * `amountsConfirmed()`: analysis continues only when every readable amount is confirmed.
 */
import { readAmount } from '@molbhav/analyser';
import { amountsConfirmed, type Sender, type Thread, type ThreadMessage } from '@molbhav/thread';
import { detectAmounts } from './amounts.ts';
import { userToggle } from './sender.ts';

export { amountsConfirmed };

const update = (t: Thread, id: string, f: (m: ThreadMessage) => ThreadMessage): Thread => ({
  messages: t.messages.map((m) => (m.id === id ? f(m) : m)),
});

/** Client/Me toggle: the user's choice is certain */
export const setSender = (t: Thread, id: string, sender: Sender): Thread =>
  update(t, id, (m) => ({ ...m, sender, senderGuess: userToggle(sender) }));

/**
 * The user corrected the text. It is now typed text: OCR flags no longer apply, and amounts
 * are read again. An amount the user had confirmed stays confirmed if the same value is
 * still at the same place.
 */
export const setText = (t: Thread, id: string, text: string): Thread =>
  update(t, id, (m) => {
    const amounts = detectAmounts(text).map((a) => {
      const was = m.amounts.find(
        (o) => o.confirmed && o.rupees === a.rupees && o.rupeesHigh === a.rupeesHigh,
      );
      return was ? { ...a, confirmed: true } : a;
    });
    return { ...m, text, lowSpans: [], amounts };
  });

/** confirm a detected amount as read */
export const confirmAmount = (t: Thread, id: string, index: number): Thread =>
  update(t, id, (m) => ({
    ...m,
    amounts: m.amounts.map((a, i) => (i === index ? { ...a, confirmed: true } : a)),
  }));

/**
 * The user typed the right amount ("45000", "45k", "₹1.2L"). Returns null when it cannot be
 * read as whole rupees, so the screen can say so.
 */
export const correctAmount = (
  t: Thread,
  id: string,
  index: number,
  typed: string,
): Thread | null => {
  const r = readAmount(/^\s*[\d.,]+\s*$/.test(typed) ? `₹${typed.trim()}` : typed);
  if (r.rupees === null || r.ambiguous) return null;
  const rupees = r.rupees.toString();
  const rupeesHigh = r.rupeesHigh === null ? null : r.rupeesHigh.toString();
  return update(t, id, (m) => ({
    ...m,
    amounts: m.amounts.map((a, i) =>
      i === index
        ? {
            ...a,
            rupees,
            rupeesHigh,
            unit: r.unit ?? a.unit,
            currency: r.currency ?? a.currency,
            confidence: 1,
            confirmed: true,
          }
        : a,
    ),
  }));
};

/** "this is not an amount" (a phone number read as one, a version number) */
export const dropAmount = (t: Thread, id: string, index: number): Thread =>
  update(t, id, (m) => ({ ...m, amounts: m.amounts.filter((_, i) => i !== index) }));

export const removeMessage = (t: Thread, id: string): Thread => ({
  messages: t.messages.filter((m) => m.id !== id),
});

/** how many readable amounts still wait for the user */
export const pendingAmounts = (t: Thread): number =>
  t.messages.reduce(
    (n, m) => n + m.amounts.filter((a) => !a.confirmed && a.rupees !== null).length,
    0,
  );
