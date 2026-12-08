/**
 * "Why this?" for a reply plan (sprint T3): the set is valid, every number a plan shows has an
 * explanation, only the five labels are used, figures match the plan, and explaining never
 * changes the plan or its input.
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { computeLadder, type LadderOk } from '@molbhav/engine';
import { MOVES, OBJECTIONS } from '@molbhav/analyser/labels';
import { LABELS, chain, untraced, validateSet, type ExplanationSet } from '@molbhav/explain';
import { planReplies } from '../src/plan.ts';
import { REASONS } from '../src/copy.ts';
import { explainPlan, planNumbers, REASONS_HI } from '../src/explain.ts';
import { CONDITIONS, type PlanInput } from '../src/types.ts';
import { ladderOf, mk } from './support.ts';

const RUNS = 400;

const ladderArb: fc.Arbitrary<LadderOk> = fc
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

const inputArb: fc.Arbitrary<PlanInput> = ladderArb.chain((l) =>
  fc
    .record({
      move: fc.constantFrom(null, ...MOVES),
      objection: fc.constantFrom(null, ...OBJECTIONS),
      amount: fc.oneof(
        fc.constant(null),
        fc.bigInt({ min: 1n, max: l.floor }),
        fc.bigInt({ min: l.floor, max: l.opening }),
        fc.constant(l.target),
        fc.bigInt({ min: l.opening, max: l.opening * 2n }),
      ),
      unit: fc.constantFrom(l.unit, 'unspecified' as const, null, 'day' as const),
      currency: fc.constantFrom('INR' as const, 'OTHER' as const),
      source: fc.constantFrom('analyser' as const, 'manual' as const),
      confidence: fc.constantFrom(0, 0.3, 0.6, 0.9),
      quote: fc.oneof(fc.constant(null), fc.bigInt({ min: 1n, max: l.opening * 2n })),
      condition: fc.constantFrom(null, ...CONDITIONS),
      advancePct: fc.constantFrom(25n as const, 50n as const),
      reducedEffort: fc.constantFrom(null, '1', '0.5', 'abc', '9999'),
    })
    .map((o) => mk({ ladder: l, ...o })),
);

const labelsOf = (s: ExplanationSet): string[] =>
  Object.values(s).flatMap((e) => [e.label, ...e.inputs.map((i) => i.label)]);
const json = (x: unknown) =>
  JSON.stringify(x, (_k, v: unknown) => (typeof v === 'bigint' ? `${v}n` : v));

describe('explainPlan: properties', () => {
  it('validateSet is empty, every number is traced, labels are the five', () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const plan = planReplies(input);
        const s = explainPlan(plan, input);
        expect(validateSet(s)).toEqual([]);
        expect(untraced(s, planNumbers(plan, input))).toEqual([]);
        for (const l of labelsOf(s)) expect(LABELS).toContain(l);
        for (const o of plan.options) {
          const e = s[`planner.option.${o.kind}`]!;
          expect(e.label).toBe('RECOMMENDATION');
          expect(e.formula.en).toMatch(/^[A-Z]-\d: /);
        }
        expect(s['planner.row']!.label).toBe('RECOMMENDATION');
      }),
      { numRuns: RUNS },
    );
  });

  it('explaining never changes the plan or its input (deep-equal before and after)', () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const inBefore = json(input);
        const plan = planReplies(input);
        const planBefore = json(plan);
        explainPlan(plan, input);
        planNumbers(plan, input);
        expect(json(input)).toBe(inBefore);
        expect(json(plan)).toBe(planBefore);
        expect(plan).toEqual(planReplies(input));
      }),
      { numRuns: RUNS },
    );
  });

  it('option figures in the explanation are the plan’s own', () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const plan = planReplies(input);
        const s = explainPlan(plan, input);
        expect(s['planner.price']!.result).toContain(planNumbers(plan, input)[0]!.display);
        for (const n of planNumbers(plan, input))
          if (n.explanationId.startsWith('planner.option.') && n.display.startsWith('₹'))
            expect(JSON.stringify(s[n.explanationId])).toContain(n.display.replace(/\/.*/, ''));
      }),
      { numRuns: RUNS },
    );
  });
});

describe('explainPlan: examples', () => {
  it('TRADE shows its formula, inputs and links to the engine target', () => {
    const input = mk({ move: 'PUSHBACK' });
    const plan = planReplies(input);
    const s = explainPlan(plan, input);
    const t = s['planner.option.TRADE']!;
    expect(t.formula.en).toContain('ceil_s((3P + T) / 4)');
    // P = ₹52,500, T = ₹45,600, s = ₹100 → (157,500 + 45,600) / 4 = 50,775 → ₹50,800
    expect(t.result).toBe('₹50,800 (−₹1,700)');
    expect(t.because).toContain('engine.target');
    expect(t.inputs.find((i) => i.name.en === 'What you ask back')!.label).toBe('RECOMMENDATION');
    expect(chain(s, 'planner.option.TRADE').map((e) => e.id)).toContain('engine.floor');
  });

  it('P-3: no quote, the price is the opening; a counterfactual quote re-runs the plan', () => {
    const input = mk();
    const s = explainPlan(planReplies(input), input);
    const p = s['planner.price']!;
    expect(p.formula.en.startsWith('P-3')).toBe(true);
    expect(p.result).toBe('₹52,500');
    expect(p.counterfactuals[0]!.result).toBe('₹45,600');
  });

  it('a user-picked condition is a USER DECISION', () => {
    const input = mk({ condition: 'TIMELINE' });
    const s = explainPlan(planReplies(input), input);
    expect(
      s['planner.option.TRADE']!.inputs.find((i) => i.name.en === 'What you ask back')!.label,
    ).toBe('USER DECISION');
  });

  it('DECLINE shows A and the floor to the user', () => {
    const input = mk({ move: 'PRICE_POSITION', amount: 20000n });
    const plan = planReplies(input);
    const s = explainPlan(plan, input);
    expect(plan.row).toBe('M-4');
    expect(s['planner.option.DECLINE']!.result).toBe('₹20,000');
    expect(s['planner.option.DECLINE']!.because).toContain('engine.floor');
    expect(s['planner.row']!.counterfactuals[0]!.change.en).toBe('If they had named no amount');
  });

  it('SCOPE re-priced: shows F′, T′, O′ from the engine', () => {
    const input = mk({ move: 'PRICE_POSITION', amount: 20000n, reducedEffort: '3' });
    const s = explainPlan(planReplies(input), input);
    const sc = s['planner.option.SCOPE']!;
    const small = ladderOf({
      ...{ u: 'fixed', eu: 'day', K: '18', M: '90000', C: '3000', t: '20', a: '15' },
      e: '3',
    });
    expect(sc.inputs.map((i) => i.value)).toContain(`₹${small.floor.toLocaleString('en-IN')}`);
  });

  it('every reason and risk has a Hinglish version', () => {
    expect(Object.keys(REASONS_HI).sort()).toEqual(Object.keys(REASONS).sort());
    for (const v of Object.values(REASONS_HI)) expect(v).not.toMatch(/[ऀ-ॿ]/);
  });

  it('a ladder that is not the engine’s own output is rejected, not explained wrongly', () => {
    const input = mk();
    const bad = {
      ...input,
      ladder: { ...input.ladder, trace: undefined, ok: undefined, floor: 1n },
    };
    expect(() => explainPlan(planReplies(input), bad as unknown as PlanInput)).toThrow();
  });
});
