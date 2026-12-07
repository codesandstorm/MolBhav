import { describe, expect, it } from 'vitest';
import { formatINR } from '@molbhav/engine';
import { untraced, validateSet } from '@molbhav/explain';
import {
  ADVANCE_PCTS,
  checkDraft,
  fillTemplate,
  stepCounter,
  tradeCounter,
} from '@molbhav/planner';
import {
  buildPlaybook,
  CLIENT_RESPONSES,
  clientView,
  exchangeFor,
  playbookNumbers,
  replyRequest,
  summaryAllowed,
  threadState,
  treeNodes,
  understand,
  type PlaybookInput,
  type Thread,
} from '../src/index.ts';
import { amount, ladderOf, message } from './support.ts';

const ladder = ladderOf(); // floor 38,000 · target 45,600 · opening 52,500
const inputOf = (t: Thread): PlaybookInput => ({
  ladder,
  thread: t,
  state: threadState(t),
  understanding: understand(t).understanding,
});

const budget: Thread = {
  messages: [
    message('me', 'my price is 52,500', [amount(52500n)], 'm0'),
    message('client', 'budget is tight, this is too expensive', [], 'c1'),
  ],
};

describe('buildPlaybook on the 13 §3.6 example', () => {
  const input = inputOf(budget);
  const pb = buildPlaybook(input);

  it('position comes from the ladder', () => {
    expect(pb.position).toEqual({
      floor: 38000n,
      target: 45600n,
      opening: 52500n,
      explanationId: 'playbook.position',
    });
  });

  it('the plan is the planner’s, 2–4 ranked replies', () => {
    expect(pb.plan.options.length).toBeGreaterThanOrEqual(2);
    expect(pb.plan.options.length).toBeLessThanOrEqual(4);
    expect(pb.plan.yourPrice).toBe(52500n);
    expect(pb.plan.priceSource).toBe('quote');
  });

  it('the situation is one line in English and Roman Hinglish', () => {
    expect(pb.situation.en).toContain('₹52,500');
    expect(pb.situation.hi).toContain('₹52,500');
    for (const s of [pb.situation.en, pb.situation.hi]) expect(s).not.toContain('\n');
    expect(pb.situation.hi).not.toMatch(/[ऀ-ॿ]/);
  });

  it('the tree covers every response, two levels deep', () => {
    expect(pb.tree.map((n) => n.response)).toEqual([...CLIENT_RESPONSES]);
    for (const n of pb.tree) {
      expect(n.next.map((x) => x.response)).toEqual([...CLIENT_RESPONSES]);
      for (const m of n.next) expect(m.next).toEqual([]);
    }
    expect(treeNodes(pb.tree)).toHaveLength(20);
  });

  it('tree prices re-use the planner’s counters, and lower prices come only as a trade', () => {
    const P = 52500n;
    const T = 45600n;
    const s = ladder.step;
    // P and the trade counters chained from it (the root trade, then up to two more levels)
    const chain = [P];
    for (let i = 0; i < 3; i++) chain.push(tradeCounter(chain[i]!, T, s)!);
    expect(chain).toEqual([52500n, 50800n, 49500n, 48600n]);
    const allowedPrices = new Set(chain);
    expect(allowedPrices.has(stepCounter(P, T, s)!)).toBe(false); // the tree never steps
    for (const n of treeNodes(pb.tree)) {
      if (n.reply.price !== null) expect(allowedPrices.has(n.reply.price)).toBe(true);
      // below my price: a trade, or the confirmation (or follow-up) of a trade they accepted
      if (n.reply.price !== null && n.reply.price < P)
        expect(['TRADE', 'CONFIRM']).toContain(n.reply.kind);
    }
  });

  it('goes_silent holds the price: same price as the reply it follows up', () => {
    const top = pb.plan.options[0]!;
    const topPrice = top.figures.counter ?? top.figures.yourPrice;
    const silent = pb.tree.find((n) => n.response === 'goes_silent')!;
    expect(silent.reply.price).toBe(topPrice);
    for (const n of pb.tree) {
      const s2 = n.next.find((x) => x.response === 'goes_silent')!;
      if (n.reply.price !== null) expect(s2.reply.price).toBe(n.reply.price);
    }
  });

  it('accepts confirms the price on the table', () => {
    const acc = pb.tree.find((n) => n.response === 'accepts')!;
    expect(acc.reply.kind).toBe('CONFIRM');
  });

  it('every tree reply drafts cleanly in both languages and tones', () => {
    for (const n of treeNodes(pb.tree))
      for (const lang of ['en', 'hinglish'] as const)
        for (const tone of ['polite', 'firm'] as const) {
          const d = fillTemplate(replyRequest(n.reply, input, lang, tone));
          expect(d.ok).toBe(true);
          if (d.ok) expect(d.text).not.toContain(formatINR(38000n));
        }
  });

  it('the exchange follows the objection; advance shares come from ADVANCE_PCTS', () => {
    for (const g of [...pb.exchange.offer, ...pb.exchange.ask])
      if (g.kind === 'advance_pct') expect(ADVANCE_PCTS).toContain(g.pct);
    expect(exchangeFor('PAYMENT_TERMS', 50n).ask[0]!.kind).toBe('payment_terms');
    expect(exchangeFor('SCOPE', 50n).offer[0]!.kind).toBe('scope');
    expect(exchangeFor(null, 25n).ask[0]).toEqual({ kind: 'advance_pct', pct: 25n });
  });

  it('the walk-away is the floor, for the user only', () => {
    expect(pb.walkAway.price).toBe(38000n);
    expect(pb.walkAway.line.en).toContain('₹38,000');
    expect(pb.walkAway.line.en).toMatch(/^For you only/);
  });

  it('every explanation id resolves, the set is valid, and nothing on screen is untraced', () => {
    expect(validateSet(pb.explanations)).toEqual([]);
    expect(untraced(pb.explanations, playbookNumbers(pb, input.state))).toEqual([]);
    for (const id of [
      'playbook.situation',
      'playbook.position',
      'playbook.exchange',
      'playbook.walkaway',
      'thread.state',
      'analyser.move',
      'client.view',
      'playbook.tree.pushes_back.counters_lower',
      ...pb.plan.options.map((o) => `playbook.reply.${o.kind}`),
    ])
      expect(pb.explanations[id], id).toBeDefined();
  });
});

describe('clientView', () => {
  it('summarises the top reply without the floor, and passes checkDraft', () => {
    const input = inputOf(budget);
    const pb = buildPlaybook(input);
    const v = clientView(input.understanding, pb);
    const allowed = summaryAllowed(pb.plan.options[0]!, 50n);
    for (const s of [v.clientSafeSummary.en, v.clientSafeSummary.hi]) {
      expect(checkDraft(s, allowed).ok).toBe(true);
      expect(s).not.toContain('38,000');
    }
    expect(v.clientSafeSummary.en).toContain('₹52,500');
    expect(v.explanationId).toBe('client.view');
    expect(pb.explanations['client.view']!.label).toBe('ESTIMATE');
  });

  it('falls back to a number-free line when the top reply would state the floor', () => {
    // my sent quote is exactly the floor, so the top reply would restate it
    const t: Thread = {
      messages: [
        message('me', 'my price is 38,000', [amount(38000n)], 'm0'),
        message('client', 'too expensive', [], 'c1'),
      ],
    };
    const input = inputOf(t);
    const pb = buildPlaybook(input);
    const v = clientView(input.understanding, pb);
    expect(v.clientSafeSummary.en).not.toMatch(/[0-9]/);
    expect(checkDraft(v.clientSafeSummary.hi, { prices: [], percents: [] }).ok).toBe(true);
    // the tree may still state my own sent quote; every node stays at or above the floor
    for (const n of treeNodes(pb.tree)) expect(n.reply.limit >= 38000n).toBe(true);
  });

  it('concern, acceptable and framing hold no number, in Roman script only', () => {
    const input = inputOf(budget);
    const v = clientView(input.understanding, buildPlaybook(input));
    for (const b of [v.concern, v.acceptable, v.framing])
      for (const s of [b.en, b.hi]) {
        expect(checkDraft(s, { prices: [], percents: [] }).ok).toBe(true);
        expect(s).not.toMatch(/[ऀ-ॿ]/);
      }
  });
});
