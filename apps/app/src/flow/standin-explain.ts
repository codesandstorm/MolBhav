/**
 * STAND-IN for T3 (explainability: packages/engine|analyser|planner/src/explain.ts). Replaced by
 * T3's explanation builders when they land on main; only flow/seams.ts imports this file.
 *
 * Deterministic: every explanation comes from the engine's trace, the analyser's output or the
 * planner's option, and every counterfactual re-runs the same code with one input changed.
 */
import { bi, explanation, type ExplanationSet } from '@molbhav/explain';
import { computeLadder, formatINR, type LadderInput, type LadderOk } from '@molbhav/engine';
import type { Analysis } from '@molbhav/analyser';
import { OPTION_COPY, REASONS, type Plan } from '@molbhav/planner';
import type { Understanding } from '@molbhav/thread';

export const ID = {
  floor: 'engine.floor',
  target: 'engine.target',
  opening: 'engine.opening',
  move: 'analyser.move',
  objection: 'analyser.objection',
  amount: 'thread.amount',
  option: (kind: string) => `planner.option.${kind}`,
} as const;

const per = (r: LadderOk) => (r.unit === 'hour' ? '/hour' : r.unit === 'month' ? '/month' : '');

/** re-run the engine with one input changed; null when the input cannot be changed that way */
const rerun = (input: LadderInput, patch: Partial<LadderInput>): LadderOk | null => {
  const r = computeLadder({ ...input, ...patch });
  return r.ok ? r : null;
};

const plus = (s: unknown, d: number): string | null => {
  const n = Number(String(s ?? '').replace(/[,\s₹]/g, ''));
  return Number.isFinite(n) && n + d > 0 ? String(n + d) : null;
};

/** the three rungs: inputs from the engine's own trace; counterfactuals by re-running it */
export const ladderExplanations = (r: LadderOk, input: LadderInput): ExplanationSet => {
  const p = per(r);
  const inputs = r.trace.map((s) => ({
    name: bi(s.expression, s.expression),
    value: s.result,
    label: s.label,
  }));
  const moreNeed = plus(input.M, 10000);
  const moreDays = plus(input.K, 2);
  const cf = (pick: (x: LadderOk) => bigint) =>
    [
      moreNeed && {
        change: bi(
          'If you needed ₹10,000 more a month',
          'Agar aapko mahine mein ₹10,000 zyada chahiye',
        ),
        r: rerun(input, { M: moreNeed }),
      },
      moreDays && {
        change: bi(
          'If you could bill 2 more days (or hours) a month',
          'Agar aap mahine mein 2 din (ya ghante) zyada bill kar sakein',
        ),
        r: rerun(input, { K: moreDays }),
      },
    ]
      .filter((x): x is { change: { en: string; hi: string }; r: LadderOk } => Boolean(x && x.r))
      .map((x) => ({ change: x.change, result: `${formatINR(pick(x.r))}${p}` }));
  return {
    [ID.floor]: explanation({
      id: ID.floor,
      label: 'CALCULATION',
      title: bi('Your floor', 'Aapka floor'),
      inputs,
      formula: bi(
        'What you need to earn and your costs, spread over the time this work takes, plus your buffer, rounded up to the ladder step',
        'Aapki zaroorat aur kharcha, is kaam ke samay par baanta, buffer ke saath, ladder step tak upar round kiya',
      ),
      result: `${formatINR(r.floor)}${p}`,
      plain: bi(
        'Below this price the work pays less than you need for the time it takes.',
        'Is price se neeche kaam aapki zaroorat se kam deta hai.',
      ),
      counterfactuals: cf((x) => x.floor),
      changers: [
        bi('Your monthly need or costs change', 'Aapki mahine ki zaroorat ya kharcha badle'),
        bi('The work takes more or less time', 'Kaam mein zyada ya kam samay lage'),
      ],
    }),
    [ID.target]: explanation({
      id: ID.target,
      label: 'CALCULATION',
      title: bi('Your target', 'Aapka target'),
      inputs: [
        {
          name: bi('Your floor', 'Aapka floor'),
          value: `${formatINR(r.floor)}${p}`,
          label: 'CALCULATION',
          from: ID.floor,
        },
        {
          name: bi('Target margin', 'Target margin'),
          value: `${r.inputs.t}%`,
          label: 'USER DECISION',
        },
      ],
      formula: bi(
        'Floor plus your target margin, rounded up to the ladder step',
        'Floor plus target margin, ladder step tak upar round kiya',
      ),
      result: `${formatINR(r.target)}${p}`,
      plain: bi('What you aim to settle at.', 'Jis price par aap deal karna chahte hain.'),
      because: [ID.floor],
      counterfactuals: cf((x) => x.target),
      changers: [bi('You change your target margin', 'Aap target margin badlein')],
    }),
    [ID.opening]: explanation({
      id: ID.opening,
      label: 'CALCULATION',
      title: bi('Your opening', 'Aapka opening'),
      inputs: [
        {
          name: bi('Your target', 'Aapka target'),
          value: `${formatINR(r.target)}${p}`,
          label: 'CALCULATION',
          from: ID.target,
        },
        {
          name: bi('Opening room', 'Opening room'),
          value: `${r.inputs.a}%`,
          label: 'USER DECISION',
        },
      ],
      formula: bi(
        'Target plus your opening room, rounded up to the ladder step',
        'Target plus opening room, ladder step tak upar round kiya',
      ),
      result: `${formatINR(r.opening)}${p}`,
      plain: bi(
        'Where you start, so you have room to come down and still reach your target.',
        'Yahan se shuru karein, taaki neeche aakar bhi target tak pahunch sakein.',
      ),
      because: [ID.target],
      counterfactuals: cf((x) => x.opening),
      changers: [bi('You change your opening room', 'Aap opening room badlein')],
    }),
  };
};

const MOVE_WORDS: Record<string, { en: string; hi: string }> = {
  PRICE_POSITION: bi('names a price or asks for one', 'price bata rahe hain ya pooch rahe hain'),
  PUSHBACK: bi('pushes back on the price', 'price par aitraaz kar rahe hain'),
  CONCESSION: bi('moves towards you', 'aapki taraf aa rahe hain'),
  INFO_REQUEST: bi('asks for information', 'jaankari maang rahe hain'),
  ACCEPT: bi('agrees', 'maan gaye'),
  OTHER: bi('does something else', 'kuch aur keh rahe hain'),
};

/** the analyser's read of the latest client message, or the user's own pick */
export const understandingExplanations = (
  u: Understanding,
  a: Analysis | null,
  objectionPicked: boolean,
): ExplanationSet => {
  const evidence = (a?.evidence ?? []).map((e) => ({
    name: bi(`Words matched: rule ${e.rule}`, `Mile shabd: rule ${e.rule}`),
    value: e.supports,
    label: 'FACT' as const,
  }));
  const picked = u.label === 'USER DECISION';
  const set: ExplanationSet = {
    [ID.move]: explanation({
      id: ID.move,
      label: picked ? 'USER DECISION' : 'ESTIMATE',
      title: bi('What they are doing', 'Woh kya kar rahe hain'),
      inputs: picked ? [] : evidence,
      formula: picked
        ? bi('You picked this yourself.', 'Yeh aapne khud chuna.')
        : bi(
            'Rules on your device score each kind of move from the words in the message; the highest score wins. Confidence is the gap to the next best.',
            'Device par rules message ke shabdon se har move ko score karte hain; sabse zyada score jeet-ta hai. Confidence agle best se fark hai.',
          ),
      result: u.move ? MOVE_WORDS[u.move]!.en : 'not clear',
      plain: picked
        ? bi('You told MolBhav what they meant.', 'Aapne MolBhav ko bataya unka matlab.')
        : bi(
            'Read by rules on your device; it may be wrong. Pick it yourself if it is.',
            'Device par rules se padha; galat ho sakta hai. Galat ho to khud chunein.',
          ),
      changers: [bi('You pick a different move', 'Aap koi aur move chunein')],
    }),
    [ID.objection]: explanation({
      id: ID.objection,
      label: objectionPicked ? 'USER DECISION' : 'ESTIMATE',
      title: bi('Their reason', 'Unki wajah'),
      inputs: objectionPicked ? [] : evidence,
      formula: objectionPicked
        ? bi('You picked this yourself.', 'Yeh aapne khud chuna.')
        : bi(
            'Rules on your device look for words about budget, scope, timeline, payment, trust or another quote.',
            'Device par rules budget, scope, timeline, payment, trust ya doosre quote ke shabd dhoondte hain.',
          ),
      result: u.objection ?? 'none given',
      plain: bi(
        'The reason shapes what you ask back for in a trade.',
        'Wajah se tay hota hai ki trade mein aap kya maangein.',
      ),
      changers: [bi('You pick a different reason', 'Aap koi aur wajah chunein')],
    }),
  };
  if (u.amount !== null)
    set[ID.amount] = explanation({
      id: ID.amount,
      label: 'USER DECISION',
      title: bi('Their number', 'Unka number'),
      inputs: [],
      formula: bi(
        'Found in their message and confirmed by you on the review screen.',
        'Unke message mein mila aur review screen par aapne confirm kiya.',
      ),
      result: formatINR(u.amount),
      plain: bi('The price they put forward.', 'Jo price unhone rakha.'),
      changers: [bi('You correct the amount', 'Aap amount sahi karein')],
    });
  return set;
};

/** one explanation per option, built on the read and the ladder */
export const planExplanations = (plan: Plan, r: LadderOk, u: Understanding): ExplanationSet => {
  const out: ExplanationSet = {};
  for (const o of plan.options) {
    const id = ID.option(o.kind);
    const fig = o.figures.counter ?? o.figures.yourPrice ?? o.figures.agreed;
    out[id] = explanation({
      id,
      label: 'RECOMMENDATION',
      title: bi(OPTION_COPY[o.kind].name, OPTION_COPY[o.kind].name),
      inputs: [
        {
          name: bi('What they are doing', 'Woh kya kar rahe hain'),
          value: u.move ?? '—',
          label: u.label,
          from: ID.move,
        },
        {
          name: bi('Your target', 'Aapka target'),
          value: `${formatINR(r.target)}${per(r)}`,
          label: 'CALCULATION',
          from: ID.target,
        },
        ...(fig === null
          ? []
          : [
              {
                name: bi('Price in this reply', 'Is reply ka price'),
                value: `${formatINR(fig)}${per(r)}`,
                label: 'CALCULATION' as const,
              },
            ]),
      ],
      formula: bi(
        `Planner rule ${o.rule}, ranked ${o.rank} of ${plan.options.length}`,
        `Planner rule ${o.rule}, ${plan.options.length} mein se ${o.rank}`,
      ),
      result: OPTION_COPY[o.kind].name,
      plain: bi(REASONS[o.reason] ?? o.reason, REASONS[o.reason] ?? o.reason),
      because: [ID.move, ID.target],
      changers: [
        bi('They name a different price', 'Woh koi aur price batayein'),
        bi('You pick a different move', 'Aap koi aur move chunein'),
      ],
    });
  }
  return out;
};
