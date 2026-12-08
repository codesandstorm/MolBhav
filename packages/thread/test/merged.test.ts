/**
 * The playbook's explanation set merged with T3's sets: the engine's (explainLadder), the
 * planner's (explainPlan) and the analyser's (explainAnalysis). One id, one explanation: the
 * playbook re-uses T3's ids (planner.option.<KIND>, engine.*, analyser.*) instead of defining
 * its own copies, so mergeSets accepts the union and validateSet finds nothing.
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { analyse, explainAnalysis } from '@molbhav/analyser';
import { explainLadder } from '@molbhav/engine';
import { mergeSets, validateSet } from '@molbhav/explain';
import { explainPlan } from '@molbhav/planner';
import {
  buildPlaybook,
  DEFAULT_ADVANCE_PCT,
  planInputOf,
  quoteSentBefore,
  threadState,
  understand,
  type PlaybookInput,
} from '../src/index.ts';
import { amount, ladderArb, ladderOf, message, threadArb } from './support.ts';

const t3Sets = (i: PlaybookInput, ladder: Parameters<typeof explainLadder>[0]) => {
  const pb = buildPlaybook(i);
  const m = i.thread.messages.find((x) => x.id === i.understanding.messageId);
  const analysis = analyse(m?.text ?? '', {
    quoteSent: m ? quoteSentBefore(i.thread, m.id) : null,
  });
  return {
    pb,
    sets: [
      explainLadder(ladder),
      explainPlan(pb.plan, planInputOf(i, DEFAULT_ADVANCE_PCT)),
      explainAnalysis(analysis, m ? quoteSentBefore(i.thread, m.id) : null),
    ],
  };
};

describe('playbook set merged with the engine, planner and analyser sets (T3)', () => {
  it('on the 13 §3.6 example', () => {
    const ladder = ladderOf();
    const thread = {
      messages: [
        message('me', 'my price is 52,500', [amount(52500n)], 'm0'),
        message('client', 'too expensive, can you do 40k?', [amount(40000n)], 'c1'),
      ],
    };
    const i: PlaybookInput = {
      ladder,
      thread,
      state: threadState(thread),
      understanding: understand(thread).understanding,
    };
    const { pb, sets } = t3Sets(i, ladder);
    const all = mergeSets(pb.explanations, ...sets);
    expect(validateSet(all)).toEqual([]);
    // the planner's option explanations are T3's, not copies
    for (const o of pb.plan.options)
      expect(pb.explanations[`planner.option.${o.kind}`]).toEqual(
        sets[1]![`planner.option.${o.kind}`],
      );
    expect(Object.keys(pb.explanations).some((k) => k.startsWith('playbook.reply.'))).toBe(false);
    expect(pb.explanations['playbook.position']!.because).toEqual([
      'engine.floor',
      'engine.target',
      'engine.opening',
    ]);
  });

  it('on random ladders and threads (1,000 runs)', () => {
    fc.assert(
      fc.property(
        ladderArb.chain((ladder) => threadArb(ladder).map((thread) => ({ ladder, thread }))),
        ({ ladder, thread }) => {
          const i: PlaybookInput = {
            ladder,
            thread,
            state: threadState(thread),
            understanding: understand(thread).understanding,
          };
          const { pb, sets } = t3Sets(i, ladder);
          expect(validateSet(mergeSets(pb.explanations, ...sets))).toEqual([]);
        },
      ),
      { numRuns: 1000 },
    );
  }, 300_000);
});
