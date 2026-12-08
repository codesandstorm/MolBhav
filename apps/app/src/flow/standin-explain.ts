/**
 * S4 explanations. The analyser's read comes from T3's explainAnalysis; this file adds only what
 * the user decided in the flow (a move or reason they picked, the amount they confirmed on the
 * review screen), which T2's thread explanations will own when T2 lands.
 */
import { bi, explanation, type ExplanationSet } from '@molbhav/explain';
import { formatINR } from '@molbhav/engine';
import { explainAnalysis, type Analysis } from '@molbhav/analyser';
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

const MOVE_WORDS: Record<string, { en: string; hi: string }> = {
  PRICE_POSITION: bi('names a price or asks for one', 'price bata rahe hain ya pooch rahe hain'),
  PUSHBACK: bi('pushes back on the price', 'price par aitraaz kar rahe hain'),
  CONCESSION: bi('moves towards you', 'aapki taraf aa rahe hain'),
  INFO_REQUEST: bi('asks for information', 'jaankari maang rahe hain'),
  ACCEPT: bi('agrees', 'maan gaye'),
  OTHER: bi('does something else', 'kuch aur keh rahe hain'),
};

/** the analyser's read of the latest client message, or the user's own pick */
const userExplanations = (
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

/** T3's analyser explanations, with the user's own picks and confirmed amount on top */
export const understandingExplanations = (
  u: Understanding,
  a: Analysis | null,
  objectionPicked: boolean,
  quoteSent: boolean | null = null,
): ExplanationSet => {
  const base = a ? explainAnalysis(a, quoteSent) : {};
  const mine = userExplanations(u, a, objectionPicked);
  const out: ExplanationSet = { ...base };
  if (!a || u.label === 'USER DECISION') out[ID.move] = mine[ID.move]!;
  if (!a || objectionPicked) out[ID.objection] = mine[ID.objection]!;
  const amount = mine[ID.amount];
  if (amount) out[ID.amount] = amount;
  return out;
};
