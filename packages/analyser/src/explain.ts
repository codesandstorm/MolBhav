/**
 * "Why this?" for a reading of a client message (sprint T3): which rules fired, with their
 * phrases and weights (Analysis.evidence), the top two scores and the margin, labelled ESTIMATE,
 * and what would change the reading, grounded in the rule table (rules.ts and
 * ml/gold/GUIDELINES.md tie-breaks J2, J5, J7).
 *
 * Privacy: the phrases are pieces of the client's message. The set lives in memory on the device,
 * like the Analysis it comes from; it is never stored, logged or sent (19_sprint_contract.md §4).
 * Pure: it reads the analysis and never changes it.
 */
import {
  bi,
  explanation,
  type Bilingual,
  type ExplainedNumber,
  type ExplanationSet,
  type TraceInput,
} from '@molbhav/explain';
import { groupIndian } from './format.ts';
import { LOW_CONFIDENCE, type Move, type Objection } from './labels.ts';
import type { Analysis, Evidence } from './rules.ts';

export const ANALYSER_IDS = {
  move: 'analyser.move',
  objection: 'analyser.objection',
  amount: 'analyser.amount',
} as const;

/** the tie-break order of rules.ts (GUIDELINES §1, J1), to name the runner-up as analyse() ranks it */
const MOVE_ORDER: readonly Move[] = [
  'ACCEPT',
  'CONCESSION',
  'PRICE_POSITION',
  'PUSHBACK',
  'INFO_REQUEST',
  'OTHER',
];

const MOVE_WORDS: Record<Move, Bilingual> = {
  PRICE_POSITION: bi('names or asks for a price', 'daam bata rahe hain ya pooch rahe hain'),
  PUSHBACK: bi('pushes back on your price', 'aapke daam par aitraaz kar rahe hain'),
  CONCESSION: bi('moves towards your price', 'aapke daam ki taraf aa rahe hain'),
  INFO_REQUEST: bi('asks about the work', 'kaam ke baare mein pooch rahe hain'),
  ACCEPT: bi('agrees', 'maan gaye hain'),
  OTHER: bi(
    'is not about price (thanks, a greeting, a delay)',
    'daam ki baat nahi (thanks, namaste, baad mein baat)',
  ),
};

const OBJECTION_WORDS: Record<Objection, Bilingual> = {
  BUDGET: bi('their budget', 'unka budget'),
  SCOPE: bi('how much work it is', 'kaam kitna hai'),
  TIMELINE: bi('time and deadlines', 'samay aur deadline'),
  PAYMENT_TERMS: bi('how and when they pay', 'payment kaise aur kab'),
  TRUST: bi('whether they can trust you', 'aap par bharosa'),
  COMPETITOR: bi('other freelancers or quotes', 'doosre freelancer ya quote'),
};

/** what would change a move reading, from the rule table and the tie-breaks */
const MOVE_CHANGERS: Record<Move | 'none', Bilingual[]> = {
  PRICE_POSITION: [
    bi(
      'A movement word next to their number ("we can stretch to", "go up to") would make this a CONCESSION (rule J5).',
      'Unke number ke saath "stretch kar sakte hain", "go up to" jaise shabd hote toh yeh CONCESSION hota (rule J5).',
    ),
    bi(
      'Without a number or a price question, complaint words such as "too high" would make it a PUSHBACK (rule J2).',
      'Number ya daam ka sawaal na hota, toh "too high" jaise shabd ise PUSHBACK bana dete (rule J2).',
    ),
  ],
  PUSHBACK: [
    bi(
      'A number of their own would make this a PRICE_POSITION: a complaint with a price on the table is a counter (rule J2).',
      'Agar woh apna number dete, toh yeh PRICE_POSITION hota: shikayat ke saath daam ek counter hai (rule J2).',
    ),
    bi(
      'Words that move towards you ("we can stretch", "chalo", "adjust kar lenge") would add CONCESSION weight.',
      'Aapki taraf aane wale shabd ("we can stretch", "chalo", "adjust kar lenge") CONCESSION ka weight badhate.',
    ),
  ],
  CONCESSION: [
    bi(
      'Without the movement words, a number on its own would read as a PRICE_POSITION (rule J5).',
      'Movement wale shabd na hote, toh akela number PRICE_POSITION padha jata (rule J5).',
    ),
    bi(
      'Words such as "only if", "provided" or "agar" mark the move as conditional.',
      '"only if", "provided" ya "agar" jaise shabd ise conditional bana dete hain.',
    ),
  ],
  ACCEPT: [
    bi(
      'If you had not sent a quote, a bare "ok" would read as OTHER: there is nothing to accept yet (rule J7).',
      'Agar aapne quote nahi bheja hota, toh sirf "ok" OTHER padha jata: abhi maanne ko kuch nahi (rule J7).',
    ),
    bi(
      'A "but" followed by another move ("ok, but too high") would outweigh a weak yes (rule J7).',
      '"but" ke baad koi aur baat ("ok, but too high") kamzor haan se bhaari padti (rule J7).',
    ),
  ],
  INFO_REQUEST: [
    bi(
      'A price question ("how much", "kitna lagega") would make this a PRICE_POSITION, not a question about the work.',
      'Daam ka sawaal ("how much", "kitna lagega") ise PRICE_POSITION banata, kaam ka sawaal nahi.',
    ),
  ],
  OTHER: [
    bi(
      'Any price, complaint or yes words would outweigh greetings and thanks, which weigh 1 or 2.',
      'Daam, shikayat ya haan ke shabd namaste aur thanks (weight 1 ya 2) se bhaari padte.',
    ),
  ],
  none: [
    bi(
      'No rule matched. Any phrase from the rule table (a price, "too high", "go ahead", a question) would give a reading.',
      'Koi rule match nahi hua. Rule table ka koi bhi phrase (daam, "too high", "go ahead", sawaal) reading deta.',
    ),
  ],
};

const OBJECTION_CHANGERS: Bilingual[] = [
  bi(
    'Words about money ("budget", "afford", "tight") point to BUDGET; "fiverr", "other quotes" to COMPETITOR; "just a simple site" to SCOPE; "urgent", "deadline" to TIMELINE; "advance", "milestones" to PAYMENT_TERMS; "portfolio", "guarantee" to TRUST.',
    'Paise ke shabd ("budget", "afford", "tight") BUDGET; "fiverr", "other quotes" COMPETITOR; "just a simple site" SCOPE; "urgent", "deadline" TIMELINE; "advance", "milestones" PAYMENT_TERMS; "portfolio", "guarantee" TRUST ki taraf le jaate.',
  ),
];

const fmt2 = (x: number): string => x.toFixed(2);

const evidenceInput = (e: Evidence): TraceInput => ({
  name: bi(
    `Rule ${e.rule} found "${e.phrase}" (for ${e.supports})`,
    `Rule ${e.rule} ko "${e.phrase}" mila (${e.supports} ke liye)`,
  ),
  value: `+${e.weight}`,
  label: 'FACT',
});

/** scores ranked as analyse() ranks them: by score, then by the tie-break order */
const ranked = (scores: Record<Move, number>): Move[] =>
  [...MOVE_ORDER].sort(
    (a, b) => scores[b] - scores[a] || MOVE_ORDER.indexOf(a) - MOVE_ORDER.indexOf(b),
  );

/**
 * The analysis as an ExplanationSet: analyser.move, analyser.objection and analyser.amount, all
 * ESTIMATE. `quoteSent` is the deal state the analysis was run with, when the caller knows it.
 */
export const explainAnalysis = (a: Analysis, quoteSent: boolean | null = null): ExplanationSet => {
  const set: ExplanationSet = {};
  const order = ranked(a.scores);
  const top = order[0]!;
  const second = order[1]!;
  const topScore = a.scores[top];
  const secondScore = a.scores[second];

  // ---- move
  const moveEvidence = a.evidence.filter((e) => e.supports === a.move);
  const condEvidence = a.evidence.filter((e) => e.supports === 'conditional');
  const moveInputs: TraceInput[] = [...moveEvidence.map(evidenceInput)];
  if (a.move !== null) {
    moveInputs.push(
      {
        name: bi(`Score for ${top}`, `${top} ka score`),
        value: String(topScore),
        label: 'CALCULATION',
      },
      {
        name: bi(`Next score (${second})`, `Agla score (${second})`),
        value: String(secondScore),
        label: 'CALCULATION',
      },
    );
  }
  if (a.anchorOrCounter !== null || quoteSent !== null) {
    const sent = quoteSent ?? a.anchorOrCounter === 'COUNTER';
    moveInputs.push({
      name: bi('Have you sent a quote?', 'Kya aapne quote bheja hai?'),
      value: sent ? 'yes' : 'no',
      label: 'USER DECISION',
    });
  }
  if (a.conditional === true) moveInputs.push(...condEvidence.map(evidenceInput));
  const need =
    topScore - secondScore + (MOVE_ORDER.indexOf(second) < MOVE_ORDER.indexOf(top) ? 0 : 1);
  const moveChangers = [...MOVE_CHANGERS[a.move ?? 'none']];
  if (a.move !== null && secondScore > 0)
    moveChangers.push(
      bi(
        `${need} more points of ${second} evidence would make this ${second} instead.`,
        `${second} ke ${need} aur points hote toh yeh ${second} padha jata.`,
      ),
    );
  if (a.move !== null && a.confidence < LOW_CONFIDENCE)
    moveChangers.push(
      bi(
        `The margin is below ${fmt2(LOW_CONFIDENCE)}, so the app asks you to pick what they meant; your pick replaces this reading.`,
        `Margin ${fmt2(LOW_CONFIDENCE)} se kam hai, isliye app aapse poochta hai; aapka chunaav is reading ki jagah lega.`,
      ),
    );
  set[ANALYSER_IDS.move] = explanation({
    id: ANALYSER_IDS.move,
    label: 'ESTIMATE',
    title: bi('What their message is doing', 'Unka message kya keh raha hai'),
    inputs: moveInputs,
    formula: bi(
      'each rule that fires adds its weight to one move (each rule once); the highest score wins, ties go by the fixed order ACCEPT, CONCESSION, PRICE_POSITION, PUSHBACK, INFO_REQUEST, OTHER; margin = (top − next) ÷ (top + 1)',
      'har rule jo match ho, ek move mein apna weight jodta hai (har rule ek baar); sabse zyada score jeetta hai, barabari mein fixed order ACCEPT, CONCESSION, PRICE_POSITION, PUSHBACK, INFO_REQUEST, OTHER; margin = (top − agla) ÷ (top + 1)',
    ),
    result: a.move === null ? 'no reading' : `${a.move} (margin ${fmt2(a.confidence)})`,
    plain:
      a.move === null
        ? bi(
            'No rule matched, so there is no reading. Pick what they meant yourself.',
            'Koi rule match nahi hua, isliye koi reading nahi. Aap khud chuniye unka matlab.',
          )
        : bi(
            `This looks like the client ${MOVE_WORDS[a.move].en}. It is a guess from fixed word rules, not a fact: check it.`,
            `Lagta hai client ${MOVE_WORDS[a.move].hi}. Yeh fixed word rules se andaaza hai, fact nahi: check kar lijiye.`,
          ),
    changers: moveChangers,
  });

  // ---- objection
  const objEvidence = a.evidence.filter((e) => e.supports === a.objection);
  const objScore = objEvidence.reduce((s, e) => s + e.weight, 0);
  set[ANALYSER_IDS.objection] = explanation({
    id: ANALYSER_IDS.objection,
    label: 'ESTIMATE',
    title: bi('What is holding them back', 'Unhe kya rok raha hai'),
    inputs:
      a.objection === null
        ? []
        : [
            ...objEvidence.map(evidenceInput),
            {
              name: bi(`Score for ${a.objection}`, `${a.objection} ka score`),
              value: String(objScore),
              label: 'CALCULATION',
            },
          ],
    formula: bi(
      'each objection rule that fires adds its weight; the highest wins, ties go by the order BUDGET, COMPETITOR, SCOPE, TIMELINE, PAYMENT_TERMS, TRUST; margin = (top − next) ÷ (top + 1)',
      'har objection rule apna weight jodta hai; sabse zyada jeetta hai, barabari mein order BUDGET, COMPETITOR, SCOPE, TIMELINE, PAYMENT_TERMS, TRUST; margin = (top − agla) ÷ (top + 1)',
    ),
    result:
      a.objection === null
        ? 'no objection found'
        : `${a.objection} (margin ${fmt2(a.objectionConfidence)})`,
    plain:
      a.objection === null
        ? bi(
            'No objection words were found in their message.',
            'Unke message mein koi objection wale shabd nahi mile.',
          )
        : bi(
            `Their message mentions ${OBJECTION_WORDS[a.objection].en}. A guess from word rules: check it.`,
            `Unke message mein ${OBJECTION_WORDS[a.objection].hi} ki baat hai. Word rules se andaaza: check kar lijiye.`,
          ),
    changers: OBJECTION_CHANGERS,
  });

  // ---- amount
  const am = a.amount;
  const amountInputs: TraceInput[] = [];
  if (am.span !== null)
    amountInputs.push({
      name: bi('Words read as their price', 'Jo shabd unka daam padhe gaye'),
      value: `"${am.span.text}"`,
      label: 'FACT',
    });
  if (am.unit !== null)
    amountInputs.push({ name: bi('Unit', 'Unit'), value: am.unit, label: 'ESTIMATE' });
  if (am.currency !== null)
    amountInputs.push({ name: bi('Currency', 'Currency'), value: am.currency, label: 'ESTIMATE' });
  for (const f of am.flags)
    amountInputs.push({ name: bi('Unclear because', 'Saaf nahi kyunki'), value: f, label: 'FACT' });
  const rupees = (n: bigint) => `₹${groupIndian(n.toString())}`;
  const amountResult =
    am.rupees !== null
      ? am.rupeesHigh !== null
        ? `${rupees(am.rupees)} to ${rupees(am.rupeesHigh)}`
        : rupees(am.rupees)
      : am.span !== null
        ? 'unclear'
        : 'no amount';
  set[ANALYSER_IDS.amount] = explanation({
    id: ANALYSER_IDS.amount,
    label: 'ESTIMATE',
    title: bi('The price in their message', 'Unke message mein daam'),
    inputs: amountInputs,
    formula: bi(
      'read ₹, Rs, 45k, 1.5L, "tees hazaar" and number words as exact rupees; skip counts, dates, times, percentages and phone numbers; their own new price wins over your quote; anything unsure is marked unclear, never guessed',
      '₹, Rs, 45k, 1.5L, "tees hazaar" aur number words ko exact rupaye padho; ginti, date, time, percent aur phone number chhodo; unka naya daam aapke quote se pehle; jo pakka na ho woh unclear, andaaza nahi',
    ),
    result: am.ambiguous && am.rupees !== null ? `${amountResult} (unclear)` : amountResult,
    plain:
      am.rupees === null
        ? bi(
            'No exact price was read. If they named one, type it on the next step.',
            'Koi pakka daam nahi padha gaya. Agar unhone bataya hai, toh agle step mein likhiye.',
          )
        : bi(
            'This is what the app read. You confirm or correct it on the next step; your number is the one the plan uses.',
            'App ne yeh padha. Agle step mein aap ise confirm ya sahi kariye; plan aapka number use karta hai.',
          ),
    changers: [
      bi(
        'A currency mark or a scale ("₹", "Rs", "k", "lakh", "hazaar") makes a bare number readable as a price.',
        'Currency ya scale ("₹", "Rs", "k", "lakh", "hazaar") ek akele number ko daam bana deta hai.',
      ),
      bi(
        'Two different prices, a hedge ("around", "~"), paise or another currency make it unclear.',
        'Do alag daam, andaaza ("around", "~"), paise ya doosri currency ise unclear banate hain.',
      ),
    ],
  });
  return set;
};

/** The numbers a reading shows (margins and the amount), each tied to its explanation. */
export const analysisNumbers = (a: Analysis): ExplainedNumber[] => {
  const hundredths = (x: number) => BigInt(Math.round(x * 100));
  const out: ExplainedNumber[] = [];
  if (a.move !== null)
    out.push({
      value: hundredths(a.confidence),
      display: fmt2(a.confidence),
      label: 'ESTIMATE',
      explanationId: ANALYSER_IDS.move,
    });
  if (a.objection !== null)
    out.push({
      value: hundredths(a.objectionConfidence),
      display: fmt2(a.objectionConfidence),
      label: 'ESTIMATE',
      explanationId: ANALYSER_IDS.objection,
    });
  if (a.amount.rupees !== null)
    out.push({
      value: a.amount.rupees,
      display: `₹${groupIndian(a.amount.rupees.toString())}`,
      label: 'ESTIMATE',
      explanationId: ANALYSER_IDS.amount,
    });
  if (a.amount.rupeesHigh !== null)
    out.push({
      value: a.amount.rupeesHigh,
      display: `₹${groupIndian(a.amount.rupeesHigh.toString())}`,
      label: 'ESTIMATE',
      explanationId: ANALYSER_IDS.amount,
    });
  return out;
};
