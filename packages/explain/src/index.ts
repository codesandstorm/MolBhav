/**
 * @molbhav/explain: the shared trace format behind every "Why this?" drawer (sprint S6).
 *
 * Every number or recommendation the app shows carries an `explanationId`. The id points into
 * an `ExplanationSet` built by deterministic code (engine, analyser, planner, thread). An
 * explanation is inputs → formula → result, in plain English and Roman Hinglish, each part
 * with one of the five epistemic labels. Nothing in this package calls a model or a network.
 */

export const LABELS = [
  'FACT',
  'CALCULATION',
  'ESTIMATE',
  'USER DECISION',
  'RECOMMENDATION',
] as const;
export type EpistemicLabel = (typeof LABELS)[number];

/** UI languages: English and Roman-script Hinglish */
export const LANGS = ['en', 'hi'] as const;
export type Lang = (typeof LANGS)[number];

/** one string in both languages; `hi` is Roman Hinglish, never Devanagari */
export interface Bilingual {
  en: string;
  hi: string;
}

export const bi = (en: string, hi: string): Bilingual => ({ en, hi });

/** one input to an explanation, with where it came from */
export interface TraceInput {
  name: Bilingual;
  /** formatted for display, e.g. "₹90,000" or "18 days" */
  value: string;
  label: EpistemicLabel;
  /** the explanation that produced this input, when it is itself derived */
  from?: string;
}

/** "if X were different, the result would be Y", computed by running the same code again */
export interface Counterfactual {
  change: Bilingual;
  /** the result under that change, formatted; computed, never guessed */
  result: string;
}

export interface Explanation {
  /** stable and unique within a set, e.g. "engine.floor", "analyser.move", "planner.option.TRADE" */
  id: string;
  /** the label of the result */
  label: EpistemicLabel;
  title: Bilingual;
  inputs: TraceInput[];
  /** how the inputs became the result, in words (may contain symbols such as ⌈ ⌉) */
  formula: Bilingual;
  /** the result as displayed, e.g. "₹38,000" or "PUSHBACK (margin 0.67)" */
  result: string;
  /** one plain sentence for a first-time freelancer */
  plain: Bilingual;
  /** ids of explanations this one builds on */
  because: string[];
  counterfactuals: Counterfactual[];
  /** what would change this advice; empty for pure calculations */
  changers: Bilingual[];
}

export type ExplanationSet = Record<string, Explanation>;

/** A number as the UI shows it, tied to the explanation that produced it. */
export interface ExplainedNumber {
  value: bigint;
  display: string;
  label: EpistemicLabel;
  explanationId: string;
}

export const explanation = (
  e: Omit<Explanation, 'because' | 'counterfactuals' | 'changers'> &
    Partial<Pick<Explanation, 'because' | 'counterfactuals' | 'changers'>>,
): Explanation => ({ because: [], counterfactuals: [], changers: [], ...e });

/** merge sets; a repeated id must be identical, so two producers cannot disagree silently */
export const mergeSets = (...sets: ExplanationSet[]): ExplanationSet => {
  const out: ExplanationSet = {};
  for (const s of sets)
    for (const [id, e] of Object.entries(s)) {
      const prev = out[id];
      if (prev && JSON.stringify(prev) !== JSON.stringify(e))
        throw new Error(`explanation ${id} defined twice with different content`);
      out[id] = e;
    }
  return out;
};

export type ExplainProblem =
  | { id: string; problem: 'id_mismatch' }
  | { id: string; problem: 'empty_text'; field: string }
  | { id: string; problem: 'bad_label'; field: string }
  | { id: string; problem: 'missing_ref'; ref: string }
  | { id: string; problem: 'cycle' };

const LABEL_SET = new Set<string>(LABELS);
const blank = (b: Bilingual) => b.en.trim() === '' || b.hi.trim() === '';

/** checks a set: ids match keys, every text exists in both languages, labels are valid,
 *  every reference resolves, and the `because` graph has no cycle */
export const validateSet = (set: ExplanationSet): ExplainProblem[] => {
  const out: ExplainProblem[] = [];
  for (const [key, e] of Object.entries(set)) {
    if (e.id !== key) out.push({ id: key, problem: 'id_mismatch' });
    if (!LABEL_SET.has(e.label)) out.push({ id: key, problem: 'bad_label', field: 'label' });
    for (const [field, b] of [
      ['title', e.title],
      ['formula', e.formula],
      ['plain', e.plain],
    ] as const)
      if (blank(b)) out.push({ id: key, problem: 'empty_text', field });
    if (e.result.trim() === '') out.push({ id: key, problem: 'empty_text', field: 'result' });
    e.inputs.forEach((i, n) => {
      if (!LABEL_SET.has(i.label))
        out.push({ id: key, problem: 'bad_label', field: `inputs[${n}]` });
      if (blank(i.name)) out.push({ id: key, problem: 'empty_text', field: `inputs[${n}].name` });
      if (i.from !== undefined && !(i.from in set))
        out.push({ id: key, problem: 'missing_ref', ref: i.from });
    });
    e.changers.forEach((c, n) => {
      if (blank(c)) out.push({ id: key, problem: 'empty_text', field: `changers[${n}]` });
    });
    e.counterfactuals.forEach((c, n) => {
      if (blank(c.change))
        out.push({ id: key, problem: 'empty_text', field: `counterfactuals[${n}]` });
    });
    for (const ref of e.because)
      if (!(ref in set)) out.push({ id: key, problem: 'missing_ref', ref });
  }
  // cycle check over `because`
  const state = new Map<string, 1 | 2>();
  const visit = (id: string): boolean => {
    const s = state.get(id);
    if (s === 2) return false;
    if (s === 1) return true;
    state.set(id, 1);
    const cyc = (set[id]?.because ?? []).some((r) => r in set && visit(r));
    state.set(id, 2);
    return cyc;
  };
  for (const id of Object.keys(set)) if (visit(id)) out.push({ id, problem: 'cycle' });
  return out;
};

/** the ids an explanation depends on, itself first, each once (for the drawer's "show working") */
export const chain = (set: ExplanationSet, id: string): Explanation[] => {
  const seen = new Set<string>();
  const out: Explanation[] = [];
  const walk = (x: string) => {
    if (seen.has(x)) return;
    seen.add(x);
    const e = set[x];
    if (!e) return;
    out.push(e);
    e.because.forEach(walk);
  };
  walk(id);
  return out;
};

/** every explained number must point at an explanation in the set; returns the dangling ones */
export const untraced = (set: ExplanationSet, numbers: ExplainedNumber[]): ExplainedNumber[] =>
  numbers.filter((n) => !(n.explanationId in set));
