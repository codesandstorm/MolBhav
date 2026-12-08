/**
 * S4 thread state: the offers on the table, the gap, who moved last and the trend. Pure and
 * deterministic; every price comes from an amount the user confirmed on the review screen
 * (USER DECISION). Unconfirmed amounts, unreadable amounts and non-rupee amounts are ignored.
 */
import { bi, explanation, type ExplanationSet } from '@molbhav/explain';
import { formatINR } from '@molbhav/engine';
import type { Offer, Sender, Thread, ThreadMessage, ThreadState, Trend } from './types.ts';

export const STATE_ID = 'thread.state';

/**
 * The offer a message makes: its last confirmed rupee amount (a message such as "not 30k, my
 * budget is 25k" ends on the price it puts forward). Null when it has none.
 */
export const offerOf = (m: ThreadMessage): Offer | null => {
  const usable = m.amounts.filter(
    (a) => a.confirmed && a.rupees !== null && a.currency !== 'OTHER',
  );
  const last = usable[usable.length - 1];
  if (last === undefined || last.rupees === null || !/^[0-9]+$/.test(last.rupees)) return null;
  const rupees = BigInt(last.rupees);
  if (rupees <= 0n) return null;
  return { messageId: m.id, by: m.sender, rupees, unit: last.unit };
};

/**
 * The gap (my price − their price) after every offer, from the first offer at which both sides
 * have a price. One point per offer, so a price repeated by either side shows as no change.
 */
const gapPoints = (offers: Offer[]): bigint[] => {
  const out: bigint[] = [];
  let mine: bigint | null = null;
  let theirs: bigint | null = null;
  for (const o of offers) {
    if (o.by === 'me') mine = o.rupees;
    else theirs = o.rupees;
    if (mine !== null && theirs !== null) out.push(mine - theirs);
  }
  return out;
};

const cmp = (a: bigint, b: bigint): -1 | 0 | 1 => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The trend, from the gap points:
 * - none: no prices; opening: only one side has a price, or both have stated one price and
 *   nothing has moved yet;
 * - agreed: the last client offer meets or beats my last price;
 * - converging / diverging: the gap shrank / grew in the last round;
 * - stuck: the gap did not change over the last two rounds (or over the only round there is).
 *   A single unchanged round after a change keeps the trend of that change.
 */
export const trendOf = (
  offers: Offer[],
  lastClient: Offer | null,
  lastMine: Offer | null,
): Trend => {
  if (offers.length === 0) return 'none';
  if (lastClient === null || lastMine === null) return 'opening';
  if (lastClient.rupees >= lastMine.rupees) return 'agreed';
  const g = gapPoints(offers);
  if (g.length < 2) return 'opening';
  const n = g.length;
  const last = cmp(g[n - 1]!, g[n - 2]!);
  if (last < 0) return 'converging';
  if (last > 0) return 'diverging';
  if (n === 2) return 'stuck';
  const before = cmp(g[n - 2]!, g[n - 3]!);
  return before < 0 ? 'converging' : before > 0 ? 'diverging' : 'stuck';
};

/** who changed their price last: an offer counts when it differs from that side's previous one */
const lastMoverOf = (offers: Offer[]): Sender | null => {
  const prev: Partial<Record<Sender, bigint>> = {};
  let mover: Sender | null = null;
  for (const o of offers) {
    if (prev[o.by] !== o.rupees) mover = o.by;
    prev[o.by] = o.rupees;
  }
  return mover;
};

/** client→me exchanges that contained a price: a run of client offers answered by my offer */
const roundsOf = (offers: Offer[]): number => {
  let rounds = 0;
  for (let i = 1; i < offers.length; i++)
    if (offers[i]!.by === 'me' && offers[i - 1]!.by === 'client') rounds++;
  return rounds;
};

export const threadState = (thread: Thread): ThreadState => {
  const offers = thread.messages.map(offerOf).filter((o): o is Offer => o !== null);
  const lastBy = (s: Sender) => offers.filter((o) => o.by === s).at(-1) ?? null;
  const lastClientOffer = lastBy('client');
  const lastMyOffer = lastBy('me');
  const latestClient = thread.messages.filter((m) => m.sender === 'client').at(-1) ?? null;
  return {
    offers,
    lastClientOffer,
    lastMyOffer,
    gap: lastClientOffer && lastMyOffer ? lastMyOffer.rupees - lastClientOffer.rupees : null,
    lastMover: lastMoverOf(offers),
    rounds: roundsOf(offers),
    trend: trendOf(offers, lastClientOffer, lastMyOffer),
    latestClientMessageId: latestClient?.id ?? null,
    explanationId: STATE_ID,
  };
};

const money = (x: bigint | null) => (x === null ? 'none' : formatINR(x));
const signed = (x: bigint) => (x < 0n ? `−${formatINR(-x)}` : formatINR(x));

const TREND_TEXT: Record<Trend, { en: string; hi: string }> = {
  none: { en: 'no prices yet', hi: 'abhi tak koi price nahi' },
  opening: { en: 'opening: nothing has moved yet', hi: 'shuruaat: abhi kuch nahi badla' },
  converging: { en: 'converging: the gap shrank', hi: 'gap kam ho raha hai' },
  stuck: { en: 'stuck: the gap has not changed', hi: 'atka hua: gap nahi badla' },
  diverging: { en: 'diverging: the gap grew', hi: 'gap badh raha hai' },
  agreed: {
    en: 'agreed: their offer meets your price',
    hi: 'agreed: unka offer aapke price tak pahunch gaya',
  },
};
export const trendText = (t: Trend) => TREND_TEXT[t];

/** a copy of the thread with the last client offer set to `rupees` (for the counterfactual) */
const withLastClientOffer = (thread: Thread, id: string, rupees: bigint): Thread => ({
  messages: thread.messages.map((m) => {
    if (m.id !== id) return m;
    let last = -1;
    m.amounts.forEach((x, i) => {
      if (x.confirmed && x.rupees !== null && x.currency !== 'OTHER') last = i;
    });
    return {
      ...m,
      amounts: m.amounts.map((a, i) => (i === last ? { ...a, rupees: rupees.toString() } : a)),
    };
  }),
});

/** the `thread.state` explanation; the counterfactual re-runs threadState on a changed thread */
export const explainState = (thread: Thread, s: ThreadState): ExplanationSet => {
  const counterfactuals = [];
  if (s.lastClientOffer && s.lastMyOffer && s.trend !== 'agreed') {
    const alt = threadState(
      withLastClientOffer(thread, s.lastClientOffer.messageId, s.lastMyOffer.rupees),
    );
    counterfactuals.push({
      change: bi(
        `If their last offer were ${formatINR(s.lastMyOffer.rupees)} (your last price)`,
        `Agar unka last offer ${formatINR(s.lastMyOffer.rupees)} hota (aapka last price)`,
      ),
      result: alt.trend,
    });
  }
  const e = explanation({
    id: STATE_ID,
    label: 'CALCULATION',
    title: bi('Where the price talk stands', 'Price ki baat kahan tak pahunchi'),
    inputs: [
      {
        name: bi('Their last offer', 'Unka last offer'),
        value: money(s.lastClientOffer?.rupees ?? null),
        label: 'USER DECISION',
      },
      {
        name: bi('Your last price', 'Aapka last price'),
        value: money(s.lastMyOffer?.rupees ?? null),
        label: 'USER DECISION',
      },
      {
        name: bi('Prices on the table', 'Table par prices'),
        value: s.offers.map((o) => `${o.by}: ${formatINR(o.rupees)}`).join(' → ') || 'none',
        label: 'USER DECISION',
      },
    ],
    formula: bi(
      'Offers come only from amounts you confirmed, in message order. Gap = your last price − their last offer. The trend compares the gap after each offer with the one before.',
      'Offers sirf aapke confirm kiye amounts se, message ke order mein. Gap = aapka last price − unka last offer. Trend har offer ke baad ka gap pichhle gap se compare karta hai.',
    ),
    result: `${s.trend}${s.gap === null ? '' : ` · gap ${signed(s.gap)}`} · rounds ${s.rounds}`,
    plain: bi(`The talk is ${TREND_TEXT[s.trend].en}.`, `Baat ka haal: ${TREND_TEXT[s.trend].hi}.`),
    counterfactuals,
    changers: [
      bi('A new offer from either side', 'Kisi bhi taraf se naya offer'),
      bi('Correcting an amount on the review screen', 'Review screen par amount theek karna'),
    ],
  });
  return { [STATE_ID]: e };
};
