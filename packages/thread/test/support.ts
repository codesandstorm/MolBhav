import fc from 'fast-check';
import { computeLadder, type LadderOk } from '@molbhav/engine';
import { MOVES, OBJECTIONS, type Unit } from '@molbhav/analyser/labels';
import type { DetectedAmount, Sender, Thread, ThreadMessage, Understanding } from '../src/index.ts';

/** the illustration in 13 §3.6: floor ₹38,000, target ₹45,600, opening ₹52,500 (made up) */
export const EXAMPLE = {
  u: 'fixed',
  eu: 'day',
  e: '7',
  K: '18',
  M: '90000',
  C: '3000',
  t: '20',
  a: '15',
} as const;

export const ladderOf = (x: Record<string, string> = EXAMPLE): LadderOk => {
  const r = computeLadder(x);
  if (!r.ok) throw new Error(`fixture ladder invalid: ${r.error}`);
  return r;
};

export const amount = (
  rupees: bigint | null,
  over: Partial<DetectedAmount> = {},
): DetectedAmount => ({
  start: 0,
  end: 1,
  rupees: rupees === null ? null : rupees.toString(),
  rupeesHigh: null,
  unit: null,
  currency: 'INR',
  confidence: 1,
  ocrLow: false,
  confirmed: true,
  ...over,
});

let n = 0;
export const message = (
  sender: Sender,
  text: string,
  amounts: DetectedAmount[] = [],
  id?: string,
): ThreadMessage => ({
  id: id ?? `m${++n}`,
  sender,
  senderGuess: { sender, confidence: 1, reason: 'user_toggle' },
  text,
  at: null,
  source: 'paste',
  ocrConfidence: null,
  lowSpans: [],
  amounts,
});

/** a thread from [sender, price or null] pairs; ids m0, m1, … */
export const threadOf = (...steps: [Sender, bigint | null, string?][]): Thread => ({
  messages: steps.map(([s, p, text], i) =>
    message(s, text ?? (p === null ? 'hmm' : `price ${p}`), p === null ? [] : [amount(p)], `m${i}`),
  ),
});

// ------------------------------------------------------------------ arbitraries

export const ladderArb: fc.Arbitrary<LadderOk> = fc
  .record({
    u: fc.constantFrom('fixed', 'month', 'hour'),
    e: fc.integer({ min: 1, max: 400 }),
    K: fc.integer({ min: 1, max: 31 }),
    M: fc.integer({ min: 1000, max: 2_000_000 }),
    C: fc.integer({ min: 0, max: 200_000 }),
    b: fc.integer({ min: 0, max: 50 }),
    t: fc.integer({ min: 0, max: 100 }),
    a: fc.integer({ min: 0, max: 100 }),
  })
  .map(({ u, e, K, M, C, b, t, a }) => {
    const hour = u === 'hour';
    const KK = hour ? K * 8 : K;
    const ee = u === 'month' ? Math.min(e, KK) : e;
    return computeLadder({
      u,
      eu: hour ? 'hour' : 'day',
      e: String(ee),
      K: String(KK),
      M: String(M),
      C: String(C),
      b: String(b),
      t: String(t),
      a: String(a),
    });
  })
  .filter((r): r is LadderOk => r.ok);

/** prices around the ladder: below, at and above the floor, on the rungs, above the opening */
export const priceArb = (l: LadderOk) =>
  fc.oneof(
    fc.bigInt({ min: 1n, max: l.floor > 1n ? l.floor - 1n : 1n }),
    fc.constant(l.floor),
    fc.bigInt({ min: l.floor, max: l.opening }),
    fc.constant(l.target),
    fc.constant(l.opening),
    fc.bigInt({ min: l.opening, max: l.opening * 3n }),
  );

/** client messages the rules read in different ways (made up) */
export const CLIENT_TEXTS = [
  'can you do it for less?',
  'budget is tight, this is too expensive',
  'another freelancer quoted less',
  'ok deal, lets go ahead',
  'can we pay in milestones?',
  'what exactly is included?',
  'we need it by next week',
  'thoda kam karo please',
  'theek hai, done',
  'hmm',
  'that is a lot for such a small job',
  'is it possible to pay after delivery?',
];

const amountArb = (l: LadderOk): fc.Arbitrary<DetectedAmount> =>
  fc
    .record({
      p: fc.option(priceArb(l), { nil: null }),
      unit: fc.constantFrom<Unit | null>(null, null, 'unspecified', l.unit, 'day'),
      currency: fc.constantFrom<'INR' | 'OTHER' | null>('INR', 'INR', 'INR', 'OTHER', null),
      confirmed: fc.boolean(),
    })
    .map(({ p, unit, currency, confirmed }) => amount(p, { unit, currency, confirmed }));

export const threadArb = (l: LadderOk): fc.Arbitrary<Thread> =>
  fc
    .array(
      fc.record({
        sender: fc.constantFrom<Sender>('client', 'me'),
        text: fc.constantFrom(...CLIENT_TEXTS),
        amounts: fc.array(amountArb(l), { maxLength: 2 }),
      }),
      { minLength: 1, maxLength: 6 },
    )
    .map((ms) => ({
      messages: ms.map((m, i) => message(m.sender, m.text, m.amounts, `m${i}`)),
    }));

/** sometimes the user picks the move by hand (USER DECISION) */
export const overrideArb = fc.option(
  fc.record({
    move: fc.option(fc.constantFrom(...MOVES), { nil: null }),
    objection: fc.option(fc.constantFrom(...OBJECTIONS), { nil: null }),
  }),
  { nil: null },
);

export const applyOverride = (
  u: Understanding,
  o: { move: Understanding['move']; objection: Understanding['objection'] } | null,
): Understanding => (o === null ? u : { ...u, ...o, label: 'USER DECISION' });
