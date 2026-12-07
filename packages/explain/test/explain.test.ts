import { describe, expect, it } from 'vitest';
import {
  bi,
  chain,
  explanation,
  LABELS,
  mergeSets,
  untraced,
  validateSet,
  type ExplanationSet,
} from '../src/index.ts';

const floor = explanation({
  id: 'engine.floor',
  label: 'CALCULATION',
  title: bi('Your floor', 'Aapka floor'),
  inputs: [
    { name: bi('Monthly need', 'Mahine ki zaroorat'), value: '₹90,000', label: 'USER DECISION' },
  ],
  formula: bi('need × days ÷ capacity + costs', 'zaroorat × din ÷ capacity + kharche'),
  result: '₹38,000',
  plain: bi('Below this you lose money.', 'Isse neeche aapka nuksaan hai.'),
});
const target = explanation({
  id: 'engine.target',
  label: 'CALCULATION',
  title: bi('Your target', 'Aapka target'),
  inputs: [
    { name: bi('Floor', 'Floor'), value: '₹38,000', label: 'CALCULATION', from: 'engine.floor' },
  ],
  formula: bi('floor × (1 + margin)', 'floor × (1 + margin)'),
  result: '₹45,600',
  plain: bi('The price you aim for.', 'Jis price ka aap lakshya rakhte hain.'),
  because: ['engine.floor'],
});
const set: ExplanationSet = { [floor.id]: floor, [target.id]: target };

describe('explain: the shared trace format', () => {
  it('has exactly the five epistemic labels', () => {
    expect([...LABELS]).toEqual([
      'FACT',
      'CALCULATION',
      'ESTIMATE',
      'USER DECISION',
      'RECOMMENDATION',
    ]);
  });

  it('a well-formed set has no problems', () => {
    expect(validateSet(set)).toEqual([]);
  });

  it('finds a missing reference, an empty translation and a bad label', () => {
    const bad: ExplanationSet = {
      x: explanation({
        id: 'x',
        label: 'GUESS' as never,
        title: bi('Title', ''),
        inputs: [],
        formula: bi('f', 'f'),
        result: '1',
        plain: bi('p', 'p'),
        because: ['nowhere'],
      }),
    };
    expect(validateSet(bad)).toEqual([
      { id: 'x', problem: 'bad_label', field: 'label' },
      { id: 'x', problem: 'empty_text', field: 'title' },
      { id: 'x', problem: 'missing_ref', ref: 'nowhere' },
    ]);
  });

  it('finds an id that does not match its key, and a cycle', () => {
    const a = { ...floor, id: 'a', because: ['b'] };
    const b = { ...floor, id: 'b', because: ['a'] };
    const problems = validateSet({ a, b, c: { ...floor, id: 'z' } });
    expect(problems).toContainEqual({ id: 'c', problem: 'id_mismatch' });
    expect(problems.filter((p) => p.problem === 'cycle').length).toBeGreaterThan(0);
  });

  it('chain lists an explanation, then what it builds on, each once', () => {
    expect(chain(set, 'engine.target').map((e) => e.id)).toEqual(['engine.target', 'engine.floor']);
    expect(chain(set, 'missing')).toEqual([]);
  });

  it('merging refuses two different explanations under one id', () => {
    expect(mergeSets(set, { [floor.id]: floor })).toEqual(set);
    expect(() => mergeSets(set, { [floor.id]: { ...floor, result: '₹1' } })).toThrow(
      /engine.floor/,
    );
  });

  it('untraced returns numbers whose explanation is missing', () => {
    const shown = [
      {
        value: 38000n,
        display: '₹38,000',
        label: 'CALCULATION' as const,
        explanationId: 'engine.floor',
      },
      { value: 1n, display: '₹1', label: 'CALCULATION' as const, explanationId: 'nowhere' },
    ];
    expect(untraced(set, shown).map((n) => n.explanationId)).toEqual(['nowhere']);
  });
});
