/**
 * Property tests for the thread package, on random ladders and random threads (made-up client
 * texts, amounts below, at and above the floor, unconfirmed, non-rupee and unreadable ones,
 * sometimes a move picked by hand). 1,000 runs each.
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { formatINR, type LadderOk } from '@molbhav/engine';
import { untraced, validateSet, type Bilingual, type ExplanationSet } from '@molbhav/explain';
import { checkDraft, fillTemplate } from '@molbhav/planner';
import {
  buildPlaybook,
  clientView,
  playbookNumbers,
  replyRequest,
  safePrice,
  summaryAllowed,
  threadState,
  treeNodes,
  understand,
  type PlaybookInput,
} from '../src/index.ts';
import { applyOverride, ladderArb, overrideArb, threadArb } from './support.ts';

const RUNS = 1000;

const inputArb: fc.Arbitrary<PlaybookInput> = ladderArb.chain((ladder: LadderOk) =>
  fc.record({ thread: threadArb(ladder), o: overrideArb }).map(({ thread, o }) => ({
    ladder,
    thread,
    state: threadState(thread),
    understanding: applyOverride(understand(thread).understanding, o),
  })),
);

const prop = (name: string, f: (i: PlaybookInput) => void) =>
  it(name, () => fc.assert(fc.property(inputArb, f), { numRuns: RUNS }), 300_000);

/** money and plain numbers a text states (percentages are the advance share) */
const statedPrices = (text: string) =>
  checkDraft(text, { prices: [], percents: [] })
    .found.filter((f) => f.kind !== 'percent' && f.value !== null)
    .map((f) => f.value!);

const allHi = (set: ExplanationSet): string[] =>
  Object.values(set).flatMap((e) => [
    e.title.hi,
    e.formula.hi,
    e.plain.hi,
    ...e.inputs.map((i) => i.name.hi),
    ...e.changers.map((c) => c.hi),
    ...e.counterfactuals.map((c) => c.change.hi),
  ]);

describe('thread properties (1,000 runs each)', () => {
  prop('no price or limit in the tree is ever below the floor; walk-away is the floor', (i) => {
    const pb = buildPlaybook(i);
    const F = i.ladder.floor;
    for (const n of treeNodes(pb.tree)) {
      expect(n.reply.limit >= F).toBe(true);
      if (n.reply.price !== null) expect(n.reply.price >= F).toBe(true);
    }
    expect(pb.walkAway.price).toBe(F);
  });

  prop('every prepared reply: floor ≤ limit ≤ the price it states', (i) => {
    const pb = buildPlaybook(i);
    const F = i.ladder.floor;
    const nodes = treeNodes(pb.tree);
    expect(nodes.length).toBeGreaterThan(0);
    for (const n of nodes) {
      const { limit, price } = n.reply;
      expect(limit >= F, `${n.response}: limit ${limit} below floor ${F}`).toBe(true);
      if (price !== null)
        expect(limit <= price, `${n.response}: limit ${limit} above stated ${price}`).toBe(true);
    }
  });

  prop('every tree price is in its own allowed set, in the ladder unit', (i) => {
    const pb = buildPlaybook(i);
    for (const n of treeNodes(pb.tree)) {
      const p = n.reply.price;
      if (p === null) continue;
      expect(safePrice(p, i.ladder.floor, n.reply.allowed, i.ladder.unit)).toBe(p);
      expect(n.reply.allowed.prices.every((x) => x.unit === i.ladder.unit)).toBe(true);
    }
  });

  prop('no invented numbers: every client-facing text passes checkDraft', (i) => {
    const pb = buildPlaybook(i);
    // each distinct reply once: the tree repeats replies, and drafting is the slow part
    const seen = new Set<string>();
    for (const n of treeNodes(pb.tree)) {
      const key = `${n.reply.kind}|${n.reply.price}|${n.reply.condition}|${n.reply.allowed.prices.map((x) => x.rupees).join(',')}`;
      if (seen.has(key)) continue;
      seen.add(key);
      for (const lang of ['en', 'hinglish'] as const)
        for (const tone of ['polite', 'firm'] as const) {
          const d = fillTemplate(replyRequest(n.reply, i, lang, tone));
          expect(d.ok).toBe(true);
          if (d.ok) expect(checkDraft(d.text, n.reply.allowed).ok).toBe(true);
        }
    }
    const v = clientView(i.understanding, pb);
    const top = pb.plan.options[0]!;
    const allowed = summaryAllowed(top, 50n);
    for (const s of [v.clientSafeSummary.en, v.clientSafeSummary.hi])
      expect(checkDraft(s, allowed).ok).toBe(true);
    const none = { prices: [], percents: [] };
    for (const b of [v.concern, v.acceptable, v.framing] as Bilingual[])
      for (const s of [b.en, b.hi]) expect(checkDraft(s, none).ok).toBe(true);
  });

  prop('the client-safe summary never contains the floor', (i) => {
    const pb = buildPlaybook(i);
    const v = clientView(i.understanding, pb);
    const F = i.ladder.floor;
    for (const s of [v.clientSafeSummary.en, v.clientSafeSummary.hi]) {
      expect(statedPrices(s)).not.toContain(F);
      expect(s).not.toContain(formatINR(F));
    }
  });

  prop('determinism: the same input gives a deep-equal output', (i) => {
    const a = buildPlaybook(i);
    // a fresh copy of everything but the ladder (structuredClone would drop the engine's
    // Rational class, which explainLadder calls methods on; the ladder is never mutated)
    const b = buildPlaybook({ ...structuredClone({ ...i, ladder: null }), ladder: i.ladder });
    expect(b).toEqual(a);
    expect(clientView(i.understanding, b)).toEqual(clientView(i.understanding, a));
    expect(threadState(i.thread)).toEqual(i.state);
    expect(understand(i.thread)).toEqual(understand(structuredClone(i.thread)));
  });

  prop('validateSet and untraced are empty; every id the playbook shows resolves', (i) => {
    const pb = buildPlaybook(i);
    expect(validateSet(pb.explanations)).toEqual([]);
    expect(untraced(pb.explanations, playbookNumbers(pb, i.state))).toEqual([]);
    const ids = [
      pb.position.explanationId,
      pb.exchange.explanationId,
      pb.walkAway.explanationId,
      i.state.explanationId,
      i.understanding.explanationId,
      clientView(i.understanding, pb).explanationId,
      ...treeNodes(pb.tree).map((n) => n.reply.explanationId),
      ...pb.plan.options.map((o) => `planner.option.${o.kind}`),
      'playbook.situation',
    ];
    for (const id of ids) expect(pb.explanations[id], id).toBeDefined();
  });

  prop('Hinglish is Roman script only', (i) => {
    const pb = buildPlaybook(i);
    const v = clientView(i.understanding, pb);
    const hi = [
      pb.situation.hi,
      pb.walkAway.line.hi,
      v.concern.hi,
      v.acceptable.hi,
      v.framing.hi,
      v.clientSafeSummary.hi,
      ...allHi(pb.explanations),
    ];
    for (const s of hi)
      expect(s).not.toMatch(/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u);
  });
});
