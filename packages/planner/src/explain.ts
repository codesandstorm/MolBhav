/**
 * "Why this?" for a reply plan (sprint T3): your price (rules P-1 to P-3), the decision-table row,
 * and each option, with its rule id, reason, risk and figures with their formulas
 * (docs/product/18_planner_rules.md). Choices are RECOMMENDATION, figures CALCULATION, the user's
 * own inputs USER DECISION, the analyser's reading ESTIMATE. Figures link to the engine's
 * explanations (engine.floor, engine.target, engine.opening) through `because`.
 *
 * Counterfactuals re-run planReplies (or the engine) with one input changed; nothing is
 * estimated. Pure: it never changes the plan or its input.
 */
import {
  bi,
  explanation,
  mergeSets,
  type Bilingual,
  type Counterfactual,
  type EpistemicLabel,
  type ExplainedNumber,
  type ExplanationSet,
  type TraceInput,
} from '@molbhav/explain';
import {
  computeLadder,
  ENGINE_IDS,
  explainLadder,
  formatINR,
  ladderInputOf,
  type LadderChoices,
  type LadderOk,
} from '@molbhav/engine';
import { OPTION_COPY, REASONS } from './copy.ts';
import { planReplies } from './plan.ts';
import type { ConditionId, OptionKind, Plan, PlanInput, PlanOption, Position } from './types.ts';

export const PLANNER_IDS = {
  price: 'planner.price',
  row: 'planner.row',
  client: 'planner.client',
  option: (k: OptionKind) => `planner.option.${k}`,
} as const;

/** Roman Hinglish for every reason and risk in copy.ts (REASONS); a test keeps the keys in step */
export const REASONS_HI: Record<string, string> = {
  'reason.HOLD.default':
    'Aapka daam aapki apni ladder ke andar hai. Usme kya shaamil hai yeh dobara batane se baat kaam par rehti hai, discount par nahi.',
  'reason.HOLD.scope':
    'Unhe lagta hai kaam bahut hai. Kya shaamil hai yeh saaf batane se daam hilaaye bina jawab mil jata hai.',
  'reason.HOLD.competitor':
    'Doosra quote aap dekh nahi sakte. Kisme kya milta hai yeh milana, ek number match karne se zyada sahi hai.',
  'reason.HOLD.other':
    'Agar unka jawab daam ke baare mein nahi tha, toh daam badalne ki koi wajah nahi.',
  'reason.TRADE':
    'Jo bhi daam aap chhodte ho, uske badle aapki chuni hui cheez milti hai, aur daam target se upar rehta hai.',
  'reason.STEP':
    'Aapke daam se target ki taraf ek step, ladder ke step tak upar round. Yeh aapke concession room ke andar rehta hai.',
  'reason.MEET':
    'Unka number aapke target aur daam ke beech hai, toh haan kehne par bhi aap target ya usse upar rehte ho.',
  'reason.SCOPE':
    'Chhote kaam ka daam usi formula se aata hai jisse aapki ladder, toh uske peeche ka rate nahi girta.',
  'reason.DECLINE':
    'Unka number aapke floor se neeche hai: us daam par yeh kaam aapke samay ke hisaab se zaroorat se kam deta hai.',
  'reason.ASK':
    'Unse abhi koi saaf number nahi mila. Ek sawaal ka koi kharcha nahi, aur pata chalta hai aap kya trade kar sakte ho.',
  'reason.ANSWER':
    'Unhone kaam ke baare mein poocha, daam ke baare mein nahi. Jawab dene se baat aage badhti hai.',
  'reason.ANSWER_HOLD':
    'Jawab dekar daam dobara batane se jo number aapne diya tha woh table par rehta hai.',
  'reason.CONFIRM':
    'Woh maan gaye. Shartein abhi likh lene se dono ek hi baat par sehmat rehte ho.',
  'reason.CLARIFY':
    'Abhi ek chhota sawaal poochne se aap us baat ka jawab nahi doge jo unhone poochi hi nahi.',
  'risk.HOLD': 'Woh phir bhi mana kar sakte hain, ya wahi number dobara bhej sakte hain.',
  'risk.TRADE': 'Woh shart ke bina hi kam daam maang sakte hain.',
  'risk.STEP': 'Badle mein kuch na maangne par woh ek aur step maang sakte hain.',
  'risk.MEET': 'Unke number aur aapke daam ke beech ka farak aap chhod dete ho.',
  'risk.SCOPE': 'Kya chhoda ja raha hai, yeh likhit mein saaf tay karna hoga.',
  'risk.DECLINE': 'Woh kisi aur ke paas ja sakte hain.',
  'risk.ASK': 'Daam tak pahunchne mein ek round aur lagta hai.',
  'risk.ANSWER': 'Woh baad mein daam ka sawaal phir utha sakte hain.',
  'risk.ANSWER_HOLD': 'Woh daam par phir se aitraaz kar sakte hain.',
  'risk.CONFIRM': 'Bhejne se pehle check kariye ki shartein aapke quote se milti hain.',
  'risk.CLARIFY': 'Daam tak pahunchne mein ek round aur lagta hai.',
};

const NAME_HI: Record<OptionKind, string> = {
  HOLD: 'Apna daam rakho',
  TRADE: 'Trade: chhota step, badle mein kuch',
  STEP: 'Ek step neeche aao',
  MEET: 'Unka number maan lo',
  SCOPE: 'Budget ke hisaab se kaam kam karo',
  DECLINE: 'Vinamrata se mana karo, darwaza khula rakho',
  ASK: 'Poochho unke liye kya zaroori hai',
  ANSWER: 'Unke sawaal ka jawab do',
  ANSWER_HOLD: 'Jawab do, aur daam dobara batao',
  CONFIRM: 'Deal likhit mein confirm karo',
  CLARIFY: 'Poochho unka matlab kya hai',
};

const CONDITION_BI: Record<ConditionId, Bilingual> = {
  ADVANCE: bi('Part of the payment in advance', 'Payment ka kuch hissa advance mein'),
  MILESTONES: bi(
    'Payment in milestones as work is delivered',
    'Kaam ke saath milestones mein payment',
  ),
  SCOPE_REDUCE: bi('A smaller scope', 'Chhota scope'),
  TIMELINE: bi('A longer timeline', 'Lamba timeline'),
  PORTFOLIO: bi(
    'Permission to show the work, with a short testimonial',
    'Kaam dikhane ki ijaazat, chhote testimonial ke saath',
  ),
  REFERRAL: bi(
    'An introduction to someone who needs similar work',
    'Kisi aise se milwana jise aisa kaam chahiye',
  ),
};

const POSITION_BI: Record<Position, Bilingual> = {
  none: bi('no usable amount', 'koi kaam ka amount nahi'),
  below_floor: bi('below your floor', 'aapke floor se neeche'),
  floor_to_target: bi('between your floor and target', 'floor aur target ke beech'),
  target_to_price: bi('between your target and your price', 'target aur aapke daam ke beech'),
  at_or_above_price: bi('at or above your price', 'aapke daam par ya usse upar'),
};

const ROW_BI: Record<string, Bilingual> = {
  'L-1': bi(
    'L-1: the reading is missing or its margin is below 0.50, so the options are general and safe, and their amount is not used',
    'L-1: reading nahi hai ya margin 0.50 se kam hai, isliye options aam aur surakshit hain, aur unka amount use nahi hota',
  ),
  'M-1': bi(
    'M-1: a price move with their amount at or above your price',
    'M-1: daam ki baat, unka amount aapke daam par ya upar',
  ),
  'M-2': bi(
    'M-2: a price move with their amount between your target and your price',
    'M-2: daam ki baat, unka amount target aur aapke daam ke beech',
  ),
  'M-3': bi(
    'M-3: a price move with their amount between your floor and target',
    'M-3: daam ki baat, unka amount floor aur target ke beech',
  ),
  'M-4': bi(
    'M-4: a price move with their amount below your floor',
    'M-4: daam ki baat, unka amount floor se neeche',
  ),
  'M-5': bi(
    'M-5: a price move with no usable amount',
    'M-5: daam ki baat, koi kaam ka amount nahi',
  ),
  'M-6': bi('M-6: they asked about the work', 'M-6: unhone kaam ke baare mein poocha'),
  'M-7': bi('M-7: they agreed, with no lower amount', 'M-7: woh maan gaye, kam amount ke bina'),
  'M-8': bi('M-8: their reply is not about price', 'M-8: unka jawab daam ke baare mein nahi'),
};

const KIND_CHANGERS: Record<OptionKind, Bilingual[]> = {
  HOLD: [
    bi(
      'A new quote from you, or a client amount below your target.',
      'Aapka naya quote, ya target se neeche client ka amount.',
    ),
  ],
  TRADE: [
    bi(
      'Your target and your price set the counter; a different return changes what you ask back.',
      'Aapka target aur daam counter tay karte hain; alag return se badle mein maangi cheez badalti hai.',
    ),
    bi(
      'Their amount, if it sits between the trade step and your price, becomes the counter.',
      'Unka amount agar trade step aur aapke daam ke beech ho, toh wahi counter banta hai.',
    ),
  ],
  STEP: [
    bi(
      'Your target and your price set the step; their amount above it would make MEET apply instead.',
      'Aapka target aur daam step tay karte hain; unka amount usse upar ho toh MEET lagta hai.',
    ),
  ],
  MEET: [
    bi(
      'Their amount: below your target, this option is not offered.',
      'Unka amount: target se neeche ho toh yeh option nahi milta.',
    ),
  ],
  SCOPE: [
    bi(
      'The smaller effort you type: the engine re-prices it with the same formula.',
      'Jo chhota effort aap likhte ho: engine usi formula se naya daam nikalta hai.',
    ),
  ],
  DECLINE: [
    bi(
      'Their amount: at or above your floor, the plan offers other options.',
      'Unka amount: floor ya usse upar ho toh plan doosre options deta hai.',
    ),
  ],
  ASK: [
    bi(
      'A clear amount from them gives price options instead.',
      'Unka saaf amount mile toh daam wale options milte hain.',
    ),
  ],
  ANSWER: [
    bi(
      'A price question from them gives price options instead.',
      'Unka daam wala sawaal ho toh daam wale options milte hain.',
    ),
  ],
  ANSWER_HOLD: [
    bi(
      'A price question from them gives price options instead.',
      'Unka daam wala sawaal ho toh daam wale options milte hain.',
    ),
  ],
  CONFIRM: [
    bi(
      'A lower amount from them turns this into a counter offer.',
      'Unka kam amount ise counter offer bana deta hai.',
    ),
  ],
  CLARIFY: [
    bi(
      'A clear reply from them gives options for what they meant.',
      'Unka saaf jawab mile toh uske hisaab se options milte hain.',
    ),
  ],
};

/** the engine set for the plan's ladder: its own trace, or the engine re-run on its inputs */
const engineSet = (input: PlanInput, choices: LadderChoices): ExplanationSet => {
  const l = input.ladder;
  const asOk = l as Partial<LadderOk>;
  if (asOk.ok === true && Array.isArray(asOk.trace)) return explainLadder(l as LadderOk, choices);
  const r = computeLadder(ladderInputOf(l.inputs));
  if (
    !r.ok ||
    r.floor !== l.floor ||
    r.target !== l.target ||
    r.opening !== l.opening ||
    r.step !== l.step
  )
    throw new Error('plan ladder does not match the engine on its inputs');
  return explainLadder(r, choices);
};

const kindsOf = (p: Plan) => `${p.row}: ${p.options.map((o) => o.kind).join(', ')}`;

export interface ExplainPlanOptions {
  /** passed to explainLadder: margins left at the recommended default */
  ladder?: LadderChoices;
}

/**
 * The plan as an ExplanationSet: planner.price, planner.row, planner.client (when the client
 * named an amount), one planner.option.<KIND> per option, merged with the engine's set.
 */
export const explainPlan = (
  plan: Plan,
  input: PlanInput,
  opts: ExplainPlanOptions = {},
): ExplanationSet => {
  const l = input.ladder;
  const per = l.unit === 'hour' ? '/hour' : l.unit === 'month' ? '/month' : '';
  const money = (n: bigint) => formatINR(n) + per;
  const eng = engineSet(input, opts.ladder ?? {});
  const set: ExplanationSet = {};
  const P = plan.yourPrice;
  const c = input.client;

  const rung = (id: string, en: string, hi: string): TraceInput => ({
    name: bi(en, hi),
    value: eng[id]!.result,
    label: 'CALCULATION',
    from: id,
  });
  const floorIn = rung(ENGINE_IDS.floor, 'Your floor', 'Aapka floor');
  const targetIn = rung(ENGINE_IDS.target, 'Your target', 'Aapka target');
  const openingIn = rung(ENGINE_IDS.opening, 'Your opening', 'Aapka opening');
  const stepIn: TraceInput = {
    name: bi('Rounding step (s)', 'Rounding step (s)'),
    value: formatINR(l.step),
    label: 'FACT',
  };

  // ---- the client's amount, as the user confirmed it
  if (c.amount !== null) {
    set[PLANNER_IDS.client] = explanation({
      id: PLANNER_IDS.client,
      label: 'USER DECISION',
      title: bi("The client's amount", 'Client ka amount'),
      inputs: [
        {
          name: bi('Amount you confirmed', 'Aapka confirm kiya amount'),
          value: formatINR(c.amount),
          label: 'USER DECISION',
        },
        { name: bi('Unit', 'Unit'), value: c.amountUnit ?? 'not stated', label: 'USER DECISION' },
        {
          name: bi('Currency', 'Currency'),
          value: c.amountCurrency ?? 'not stated',
          label: 'USER DECISION',
        },
      ],
      formula: bi(
        'used as typed when it is in rupees and in the ladder’s unit (no unit: read in the ladder’s unit); otherwise not compared (rules U-0 to U-3, C-1)',
        'rupaye mein aur ladder ki unit mein ho toh jaisa likha waisa (unit na ho toh ladder ki unit); warna compare nahi hota (rules U-0 se U-3, C-1)',
      ),
      result: plan.clientPrice === null ? 'not used' : money(plan.clientPrice),
      plain:
        plan.clientPrice === null
          ? bi(
              'Their amount is shown but not compared with your ladder.',
              'Unka amount dikhaya gaya hai, par ladder se compare nahi hota.',
            )
          : bi(
              'This is the number the plan compares with your ladder. You confirmed it.',
              'Yahi number plan aapki ladder se compare karta hai. Aapne ise confirm kiya.',
            ),
    });
  }
  const clientIn: TraceInput | null =
    plan.clientPrice === null
      ? null
      : {
          name: bi("Client's amount (A)", 'Client ka amount (A)'),
          value: money(plan.clientPrice),
          label: 'USER DECISION',
          from: PLANNER_IDS.client,
        };

  // ---- your price, P-1 to P-3
  const q = input.deal.currentQuote;
  const priceRule =
    plan.priceSource === 'quote'
      ? bi(
          'P-1: your current quote, because it is at or above your floor',
          'P-1: aapka abhi ka quote, kyunki woh floor par ya upar hai',
        )
      : plan.priceSource === 'target'
        ? bi(
            'P-2: your quote is below your floor, so the options start from your target',
            'P-2: aapka quote floor se neeche hai, isliye options target se shuru hote hain',
          )
        : bi(
            'P-3: no quote yet, so the options start from your opening',
            'P-3: abhi koi quote nahi, isliye options opening se shuru hote hain',
          );
  const priceInputs: TraceInput[] = [];
  if (q !== null)
    priceInputs.push({
      name: bi('Your current quote', 'Aapka abhi ka quote'),
      value: money(q),
      label: 'USER DECISION',
    });
  priceInputs.push(floorIn, plan.priceSource === 'target' ? targetIn : openingIn);
  const priceLabel: EpistemicLabel = plan.priceSource === 'quote' ? 'USER DECISION' : 'CALCULATION';
  const priceCf: Counterfactual[] = [];
  const rerun = (patch: (i: PlanInput) => PlanInput): Plan => planReplies(patch(input));
  if (q === null) {
    const alt = rerun((i) => ({ ...i, deal: { quoteSent: true, currentQuote: l.target } }));
    priceCf.push({
      change: bi(
        `If you had quoted your target (${money(l.target)})`,
        `Agar aapne target (${money(l.target)}) quote kiya hota`,
      ),
      result: money(alt.yourPrice),
    });
  } else {
    const alt = rerun((i) => ({ ...i, deal: { ...i.deal, currentQuote: null } }));
    priceCf.push({
      change: bi('If you had not set a quote', 'Agar aapne quote set nahi kiya hota'),
      result: money(alt.yourPrice),
    });
  }
  set[PLANNER_IDS.price] = explanation({
    id: PLANNER_IDS.price,
    label: priceLabel,
    title: bi('Your price (where the options start)', 'Aapka daam (options yahan se shuru)'),
    inputs: priceInputs,
    formula: priceRule,
    result: money(P),
    plain: bi(
      'Every option is measured from this price. It is never below your floor.',
      'Har option isi daam se naapa jata hai. Yeh kabhi aapke floor se neeche nahi.',
    ),
    because: [
      ENGINE_IDS.floor,
      plan.priceSource === 'target' ? ENGINE_IDS.target : ENGINE_IDS.opening,
    ],
    counterfactuals: priceCf,
    changers: [
      bi(
        'Setting or changing your current quote (rules P-1, P-2).',
        'Apna abhi ka quote set ya badalna (rules P-1, P-2).',
      ),
    ],
  });
  const priceIn: TraceInput = {
    name: bi('Your price (P)', 'Aapka daam (P)'),
    value: money(P),
    label: priceLabel,
    from: PLANNER_IDS.price,
  };

  // ---- the row
  const moveLabel: EpistemicLabel = c.source === 'manual' ? 'USER DECISION' : 'ESTIMATE';
  const rowInputs: TraceInput[] = [
    {
      name: bi('What their message is doing', 'Unka message kya keh raha hai'),
      value: c.move ?? 'no reading',
      label: moveLabel,
    },
  ];
  if (c.source === 'analyser' && c.confidence !== null)
    rowInputs.push({
      name: bi('Reading margin', 'Reading ka margin'),
      value: c.confidence.toFixed(2),
      label: 'ESTIMATE',
    });
  if (c.objection !== null)
    rowInputs.push({ name: bi('Objection', 'Objection'), value: c.objection, label: moveLabel });
  if (clientIn) rowInputs.push(clientIn);
  rowInputs.push(priceIn, floorIn, targetIn, {
    name: bi('Where their amount sits', 'Unka amount kahan hai'),
    value: plan.position.replace(/_/g, ' '),
    label: 'CALCULATION',
  });
  const rowCf: Counterfactual[] = [];
  const asAmount =
    (a: bigint | null) =>
    (i: PlanInput): PlanInput => ({
      ...i,
      client: {
        ...i.client,
        amount: a,
        amountUnit: a === null ? null : l.unit,
        amountCurrency: a === null ? null : 'INR',
      },
    });
  if (c.amount !== null) {
    rowCf.push({
      change: bi('If they had named no amount', 'Agar unhone koi amount nahi bataya hota'),
      result: kindsOf(rerun(asAmount(null))),
    });
  } else {
    rowCf.push({
      change: bi(
        `If they had offered your target (${money(l.target)})`,
        `Agar woh aapka target (${money(l.target)}) dete`,
      ),
      result: kindsOf(rerun(asAmount(l.target))),
    });
  }
  if (c.amount === null || c.amount < P)
    rowCf.push({
      change: bi(
        `If they had offered your price (${money(P)})`,
        `Agar woh aapka daam (${money(P)}) dete`,
      ),
      result: kindsOf(rerun(asAmount(P))),
    });
  set[PLANNER_IDS.row] = explanation({
    id: PLANNER_IDS.row,
    label: 'RECOMMENDATION',
    title: bi('Why these options', 'Yeh options kyun'),
    inputs: rowInputs,
    formula: ROW_BI[plan.row] ?? bi(plan.row, plan.row),
    result: kindsOf(plan),
    plain: bi(
      `Their amount is ${POSITION_BI[plan.position].en}, so the decision table picks row ${plan.row}. The options say what each one does, not what it will achieve; you decide.`,
      `Unka amount ${POSITION_BI[plan.position].hi} hai, isliye decision table row ${plan.row} chunti hai. Options batate hain ki har ek kya karta hai, kya nateeja dega yeh nahi; faisla aapka.`,
    ),
    because: [
      PLANNER_IDS.price,
      ENGINE_IDS.floor,
      ENGINE_IDS.target,
      ...(set[PLANNER_IDS.client] ? [PLANNER_IDS.client] : []),
    ],
    counterfactuals: rowCf,
    changers: [
      bi(
        'Picking what their message means yourself, if the reading is wrong.',
        'Reading galat ho toh unka matlab khud chunna.',
      ),
      bi(
        'Correcting their amount, its unit or its currency.',
        'Unka amount, unit ya currency sahi karna.',
      ),
      bi('Setting your current quote.', 'Apna abhi ka quote set karna.'),
    ],
  });

  // ---- options
  for (const o of plan.options)
    set[PLANNER_IDS.option(o.kind)] = explainOption(o, plan, input, {
      money,
      priceIn,
      targetIn,
      floorIn,
      stepIn,
      clientIn,
      eng,
    });
  return mergeSets(eng, set);
};

interface Ctx {
  money: (n: bigint) => string;
  priceIn: TraceInput;
  targetIn: TraceInput;
  floorIn: TraceInput;
  stepIn: TraceInput;
  clientIn: TraceInput | null;
  eng: ExplanationSet;
}

const explainOption = (o: PlanOption, plan: Plan, input: PlanInput, x: Ctx) => {
  const f = o.figures;
  const inputs: TraceInput[] = [];
  const because: string[] = [PLANNER_IDS.row];
  let formula: Bilingual;
  let result: string;
  const usesP = f.yourPrice !== null;
  if (usesP) because.push(PLANNER_IDS.price);
  const ruleOf: Record<OptionKind, string> = {
    HOLD: 'A-1',
    TRADE: 'S-2',
    STEP: 'S-1',
    MEET: 'S-4',
    SCOPE: 'D-1',
    DECLINE: 'E-1',
    ASK: 'Q-0',
    ANSWER: 'Q-0',
    CLARIFY: 'Q-0',
    ANSWER_HOLD: 'Q-1',
    CONFIRM: 'Q-2',
  };
  const id = ruleOf[o.kind];
  switch (o.kind) {
    case 'HOLD':
    case 'ANSWER_HOLD':
      inputs.push(x.priceIn);
      formula = bi(
        `${id}: keep your price P, no new number`,
        `${id}: apna daam P rakho, koi naya number nahi`,
      );
      result = x.money(f.yourPrice!);
      break;
    case 'TRADE': {
      inputs.push(x.priceIn, x.targetIn, x.stepIn);
      because.push(ENGINE_IDS.target);
      const ownA = f.clientPrice !== null && f.counter === f.clientPrice;
      if (ownA && x.clientIn) {
        inputs.push(x.clientIn);
        because.push(PLANNER_IDS.client);
      }
      const cond = o.condition!;
      inputs.push({
        name: bi('What you ask back', 'Badle mein kya maangte ho'),
        value: CONDITION_BI[cond].en,
        label: input.prefs.condition === null ? 'RECOMMENDATION' : 'USER DECISION',
      });
      if (cond === 'ADVANCE')
        inputs.push({
          name: bi('Advance share', 'Advance ka hissa'),
          value: `${input.prefs.advancePct}%`,
          label: 'USER DECISION',
        });
      formula = ownA
        ? bi(
            `${id}: TRADE = ceil_s((3P + T) / 4), a quarter of the way from P to T, rounded up to s; their own amount A is used instead because it sits between that and P`,
            `${id}: TRADE = ceil_s((3P + T) / 4), P se T ki taraf ek chauthai, s tak upar round; unka apna amount A use hota hai kyunki woh uske aur P ke beech hai`,
          )
        : bi(
            `${id}: TRADE = ceil_s((3P + T) / 4), a quarter of the way from P to T, rounded up to s; only with what you ask back`,
            `${id}: TRADE = ceil_s((3P + T) / 4), P se T ki taraf ek chauthai, s tak upar round; sirf badle wali shart ke saath`,
          );
      result = `${x.money(f.counter!)} (−${formatINR(f.stepDown!)})`;
      break;
    }
    case 'STEP':
      inputs.push(x.priceIn, x.targetIn, x.stepIn);
      because.push(ENGINE_IDS.target);
      formula = bi(
        `${id}: STEP = ceil_s((P + T) / 2), the midpoint of P and T, rounded up to s, so never below T`,
        `${id}: STEP = ceil_s((P + T) / 2), P aur T ka beech, s tak upar round, isliye T se kabhi neeche nahi`,
      );
      result = `${x.money(f.counter!)} (−${formatINR(f.stepDown!)})`;
      break;
    case 'MEET':
      inputs.push(x.clientIn!, x.priceIn, x.targetIn);
      because.push(PLANNER_IDS.client, ENGINE_IDS.target);
      formula = bi(`${id}: MEET = A, allowed when T ≤ A < P`, `${id}: MEET = A, jab T ≤ A < P`);
      result = `${x.money(f.counter!)} (−${formatINR(f.stepDown!)})`;
      break;
    case 'SCOPE': {
      inputs.push(x.priceIn);
      if (x.clientIn) {
        inputs.push(x.clientIn);
        because.push(PLANNER_IDS.client);
      }
      const s = f.scope!;
      formula = bi(
        `${id}: re-run the engine with the smaller effort (everything else unchanged) → F′, T′, O′; price = A if T′ ≤ A ≤ O′, else T′, else O′; never at or below F′ unless it is A`,
        `${id}: chhote effort par engine dobara chalao (baaki sab wahi) → F′, T′, O′; daam = A agar T′ ≤ A ≤ O′, warna T′, warna O′; F′ ya usse neeche kabhi nahi, jab tak woh A na ho`,
      );
      if (s.status === 'ready') {
        const u = input.ladder.inputs.eu === 'hour' ? 'hours' : 'days';
        inputs.push(
          {
            name: bi('Smaller effort you typed', 'Aapka likha chhota effort'),
            value: `${s.figures.effort} ${u}`,
            label: 'USER DECISION',
          },
          {
            name: bi('Floor of the smaller job (F′)', 'Chhote kaam ka floor (F′)'),
            value: x.money(s.figures.floor),
            label: 'CALCULATION',
          },
          {
            name: bi('Target of the smaller job (T′)', 'Chhote kaam ka target (T′)'),
            value: x.money(s.figures.target),
            label: 'CALCULATION',
          },
          {
            name: bi('Opening of the smaller job (O′)', 'Chhote kaam ka opening (O′)'),
            value: x.money(s.figures.opening),
            label: 'CALCULATION',
          },
        );
        result = x.money(s.figures.price);
      } else if (s.status === 'needs_effort') result = 'needs the smaller effort';
      else result = `no price (${s.error.replace(/_/g, ' ')})`;
      break;
    }
    case 'DECLINE':
      inputs.push(x.clientIn!, x.floorIn);
      because.push(PLANNER_IDS.client, ENGINE_IDS.floor);
      formula = bi(
        `${id}: A < F, so turn their number down; the draft quotes only A, never your floor`,
        `${id}: A < F, isliye unka number mana karo; draft mein sirf A, aapka floor kabhi nahi`,
      );
      result = x.money(f.clientPrice!);
      break;
    case 'CONFIRM':
      inputs.push(x.priceIn);
      if (x.clientIn) {
        inputs.push(x.clientIn);
        because.push(PLANNER_IDS.client);
      }
      formula = bi(
        `${id}: agreed price = A when A ≥ P, else P`,
        `${id}: tay daam = A agar A ≥ P, warna P`,
      );
      result = x.money(f.agreed!);
      break;
    case 'ASK':
    case 'ANSWER':
    case 'CLARIFY':
      formula = bi(`${id}: a reply with no number`, `${id}: bina number ka jawab`);
      result = 'no price in this reply';
      break;
  }
  return explanation({
    id: PLANNER_IDS.option(o.kind),
    label: 'RECOMMENDATION',
    title: bi(
      `Option ${o.rank}: ${OPTION_COPY[o.kind].name}`,
      `Option ${o.rank}: ${NAME_HI[o.kind]}`,
    ),
    inputs,
    formula,
    result,
    plain: bi(
      `${REASONS[o.reason]} Risk: ${REASONS[o.risk]}`,
      `${REASONS_HI[o.reason]} Risk: ${REASONS_HI[o.risk]}`,
    ),
    because: [...new Set(because)],
    changers: [
      ...KIND_CHANGERS[o.kind],
      ...(o.kind === 'TRADE' && input.prefs.condition === null
        ? [
            bi(
              'Picking a different return yourself (rule O-3 recommended this one).',
              'Khud alag return chunna (rule O-3 ne yeh suggest kiya).',
            ),
          ]
        : []),
    ],
  });
};

/** The numbers a plan shows, each tied to its explanation. `untraced` on these must be empty. */
export const planNumbers = (plan: Plan, input: PlanInput): ExplainedNumber[] => {
  const per =
    input.ladder.unit === 'hour' ? '/hour' : input.ladder.unit === 'month' ? '/month' : '';
  const n = (value: bigint, label: EpistemicLabel, explanationId: string): ExplainedNumber => ({
    value,
    display: formatINR(value) + per,
    label,
    explanationId,
  });
  const priceLabel: EpistemicLabel = plan.priceSource === 'quote' ? 'USER DECISION' : 'CALCULATION';
  const out: ExplainedNumber[] = [n(plan.yourPrice, priceLabel, PLANNER_IDS.price)];
  if (plan.clientPrice !== null) out.push(n(plan.clientPrice, 'USER DECISION', PLANNER_IDS.client));
  for (const o of plan.options) {
    const id = PLANNER_IDS.option(o.kind);
    const f = o.figures;
    if (f.yourPrice !== null) out.push(n(f.yourPrice, priceLabel, PLANNER_IDS.price));
    if (f.counter !== null) out.push(n(f.counter, 'CALCULATION', id));
    if (f.stepDown !== null) out.push(n(f.stepDown, 'CALCULATION', id));
    if (f.clientPrice !== null) out.push(n(f.clientPrice, 'USER DECISION', PLANNER_IDS.client));
    if (f.agreed !== null) out.push(n(f.agreed, 'CALCULATION', id));
    out.push(n(f.floorReminder, 'CALCULATION', ENGINE_IDS.floor));
    if (f.scope?.status === 'ready')
      for (const v of [
        f.scope.figures.floor,
        f.scope.figures.target,
        f.scope.figures.opening,
        f.scope.figures.price,
      ])
        out.push(n(v, 'CALCULATION', id));
    if (o.kind === 'TRADE' && o.condition === 'ADVANCE')
      out.push({
        value: input.prefs.advancePct,
        display: `${input.prefs.advancePct}%`,
        label: 'USER DECISION',
        explanationId: id,
      });
  }
  return out;
};
