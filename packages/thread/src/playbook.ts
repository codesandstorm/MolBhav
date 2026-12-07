/**
 * S5 playbook: the situation in one line, my position, the planner's 2–4 ranked replies, a
 * two-level "if they do X, I reply Y" tree, what to trade, and my walk-away line.
 *
 * Pure and deterministic. Every price is the planner's own: your price P, the trade and step
 * counters (stepCounter, tradeCounter, rules S-1/S-2), the client's confirmed amount, or the
 * agreed price. Tree prices are built only with safePrice() against the AllowedNumbers of the
 * reply's own draft request (draftRequest/allowedFor), limits only with floorSafe(); a price
 * that cannot be proven safe turns the reply into a number-free ASK. The tree never prepares a
 * price cut with nothing asked back: lower prices come only as a TRADE.
 */
import {
  bi,
  explanation,
  mergeSets,
  type Bilingual,
  type ExplainedNumber,
  type Explanation,
  type ExplanationSet,
  type TraceInput,
} from '@molbhav/explain';
import { formatINR } from '@molbhav/engine';
import type { Move, Objection } from '@molbhav/analyser/labels';
import {
  allowedFor,
  draftRequest,
  fillTemplate,
  OPTION_COPY,
  planReplies,
  recommendedCondition,
  tradeCounter,
  FAMILY,
  type AdvancePct,
  type AllowedNumbers,
  type AllowedPrice,
  type ConditionId,
  type OptionKind,
  type DraftRequest,
  type Lang,
  type Plan,
  type PlanInput,
  type PlanOption,
  type Tone,
} from '@molbhav/planner';
import { floorSafe, safePrice, type FloorSafe } from './guards.ts';
import { DEFAULT_ADVANCE_PCT, explainClientView, viewOf } from './clientView.ts';
import { explainState, STATE_ID, trendText } from './state.ts';
import { explainUnderstanding, MOVE_ID } from './understand.ts';
import {
  CLIENT_RESPONSES,
  type ClientResponse,
  type Exchange,
  type GiveGet,
  type Playbook,
  type PlaybookInput,
  type PreparedReply,
  type ThreadState,
  type TreeNode,
} from './types.ts';

export const POSITION_ID = 'playbook.position';
export const SITUATION_ID = 'playbook.situation';
export const EXCHANGE_ID = 'playbook.exchange';
export const WALKAWAY_ID = 'playbook.walkaway';
export const replyId = (k: OptionKind) => `playbook.reply.${k}`;
export const treeId = (path: ClientResponse[]) => `playbook.tree.${path.join('.')}`;

const money = (x: bigint) => formatINR(x);

// ------------------------------------------------------------------ planner input

/** the planner's input from the thread: my last sent price is the quote, their amount is A */
export const planInputOf = (input: PlaybookInput, advancePct: AdvancePct): PlanInput => {
  const { ladder, state, understanding: u } = input;
  const mine = state.lastMyOffer;
  const mineUsable =
    mine !== null &&
    (mine.unit === null || mine.unit === 'unspecified' || mine.unit === ladder.unit);
  const theirs = state.offers.filter((o) => o.messageId === u.messageId).at(-1) ?? null;
  const manual = u.label === 'USER DECISION';
  return {
    ladder,
    deal: {
      quoteSent: mine !== null ? true : null,
      currentQuote: mineUsable ? mine.rupees : null,
    },
    client: {
      move: u.move,
      objection: u.objection,
      amount: u.amount,
      amountUnit: theirs?.unit ?? null,
      amountCurrency: u.amount === null ? null : 'INR',
      source: manual ? 'manual' : 'analyser',
      confidence: manual ? null : u.confidence,
    },
    prefs: { condition: null, advancePct, reducedEffort: null },
  };
};

// ------------------------------------------------------------------ wording

const MOVE_TEXT: Record<Move | 'NONE', Bilingual> = {
  PRICE_POSITION: bi('named a price', 'price bataya'),
  PUSHBACK: bi('pushed back on the price', 'price par aitraaz kiya'),
  CONCESSION: bi('moved on the price', 'price mein thoda move kiya'),
  INFO_REQUEST: bi('asked a question', 'sawaal poochha'),
  ACCEPT: bi('said yes', 'haan kaha'),
  OTHER: bi('wrote something not about price', 'price ke alawa kuch likha'),
  NONE: bi('wrote something the rules could not read', 'kuch likha jo rules samajh nahi paaye'),
};

const POSITION_TEXT: Record<Plan['position'], Bilingual> = {
  none: bi('', ''),
  below_floor: bi('below your floor', 'aapke floor se neeche'),
  floor_to_target: bi('between your floor and target', 'floor aur target ke beech'),
  target_to_price: bi('between your target and your price', 'target aur aapke price ke beech'),
  at_or_above_price: bi('at or above your price', 'aapke price ke barabar ya upar'),
};

const KIND_HI: Record<OptionKind, { name: string; meaning: string }> = {
  HOLD: {
    name: 'Apna price rakhiye',
    meaning: 'Price wahi rakhiye aur yaad dilaiye ki usmein kya cover hai. Koi naya number nahi.',
  },
  TRADE: {
    name: 'Trade: thoda kam, badle mein kuch',
    meaning:
      'Thoda kam price, lekin sirf tab jab woh aapki maangi cheez par haan kahein. Warna price wahi.',
  },
  STEP: {
    name: 'Ek step neeche aaiye',
    meaning: 'Bina kuch maange kam price. Yeh aapke target ya usse upar rehta hai.',
  },
  MEET: {
    name: 'Unka number maan lijiye',
    meaning: 'Unka diya price maan lijiye. Yeh aapke target ya usse upar hai.',
  },
  SCOPE: {
    name: 'Budget ke hisaab se scope kam kijiye',
    meaning: 'Kam kaam, kam paisa. Chhote kaam ka price aapka ladder nikaalta hai.',
  },
  DECLINE: {
    name: 'Politely mana kijiye, raasta khula rakhiye',
    meaning: 'Apna price kam kiye bina unka number mana kijiye, aur dobara baat ka raasta rakhiye.',
  },
  ASK: {
    name: 'Poochhiye unke liye kya zaroori hai',
    meaning: 'Move karne se pehle poochhiye ki unki taraf se kya fixed hai. Koi number nahi.',
  },
  ANSWER: {
    name: 'Unke sawaal ka jawab dijiye',
    meaning: 'Sawaal ka jawab, price ki baat ke bina.',
  },
  ANSWER_HOLD: {
    name: 'Jawab dijiye aur price rakhiye',
    meaning: 'Sawaal ka jawab dijiye aur apna price dohraiye.',
  },
  CONFIRM: {
    name: 'Likh kar confirm kijiye',
    meaning: 'Tay price, scope aur payment terms likh kar confirm kijiye.',
  },
  CLARIFY: {
    name: 'Saaf poochh lijiye',
    meaning: 'Unka matlab saaf nahi hai, isliye pehle poochh lijiye.',
  },
};

// ------------------------------------------------------------------ position, situation

const explainPosition = (input: PlaybookInput): Explanation => {
  const l = input.ladder;
  return explanation({
    id: POSITION_ID,
    label: 'CALCULATION',
    title: bi('Your position', 'Aapki position'),
    inputs: [
      { name: bi('Floor', 'Floor'), value: money(l.floor), label: 'CALCULATION' },
      { name: bi('Target', 'Target'), value: money(l.target), label: 'CALCULATION' },
      { name: bi('Opening', 'Opening'), value: money(l.opening), label: 'CALCULATION' },
      { name: bi('Rounding step', 'Rounding step'), value: money(l.step), label: 'CALCULATION' },
      { name: bi('Price unit', 'Price unit'), value: l.unit, label: 'USER DECISION' },
    ],
    formula: bi(
      'From your price ladder: the floor pays your monthly need for the time this work takes plus its costs; the target adds your margin; the opening is where you start. All three are rounded up to the step.',
      'Aapke price ladder se: floor is kaam ke time ke liye aapki monthly zaroorat aur kharche cover karta hai; target mein aapka margin judta hai; opening se shuruaat hoti hai. Teenon step tak upar round hote hain.',
    ),
    result: `floor ${money(l.floor)} · target ${money(l.target)} · opening ${money(l.opening)}`,
    plain: bi(
      'Below the floor you earn less than you need; the floor is for you only.',
      'Floor se neeche aapki zaroorat se kam kamai hoti hai; floor sirf aapke liye hai.',
    ),
    changers: [bi('Changing your ladder inputs', 'Ladder ke inputs badalna')],
  });
};

const situationOf = (input: PlaybookInput, plan: Plan): Bilingual => {
  const u = input.understanding;
  const mv = MOVE_TEXT[u.move ?? 'NONE'];
  const t = trendText(input.state.trend);
  const A = plan.clientPrice;
  const pos = POSITION_TEXT[plan.position];
  const amountEn = A === null ? '' : ` at ${money(A)}${pos.en ? `, ${pos.en}` : ''}`;
  const amountHi = A === null ? '' : ` (${money(A)}${pos.hi ? `, ${pos.hi}` : ''})`;
  return {
    en: `They ${mv.en}${amountEn}; your price is ${money(plan.yourPrice)}; the talk is ${t.en}.`,
    hi: `Client ne ${mv.hi}${amountHi}; aapka price ${money(plan.yourPrice)} hai; haal: ${t.hi}.`,
  };
};

const explainSituation = (input: PlaybookInput, plan: Plan, s: Bilingual): Explanation =>
  explanation({
    id: SITUATION_ID,
    label: input.understanding.label === 'USER DECISION' ? 'CALCULATION' : 'ESTIMATE',
    title: bi('The situation', 'Abhi ki situation'),
    inputs: [
      {
        name: bi('What their message does', 'Unka message kya karta hai'),
        value: input.understanding.move ?? 'none',
        label: input.understanding.label,
        from: MOVE_ID,
      },
      {
        name: bi('Their amount', 'Unka amount'),
        value: plan.clientPrice === null ? 'none' : money(plan.clientPrice),
        label: 'USER DECISION',
        from: MOVE_ID,
      },
      {
        name: bi('Your price', 'Aapka price'),
        value: `${money(plan.yourPrice)} (${plan.priceSource})`,
        label: 'CALCULATION',
        from: POSITION_ID,
      },
      {
        name: bi('Trend', 'Trend'),
        value: input.state.trend,
        label: 'CALCULATION',
        from: STATE_ID,
      },
    ],
    formula: bi(
      'Your price is your last sent quote (or your target if that quote is below your floor, or your opening if none was sent). Their amount is placed against your floor, target and price.',
      'Aapka price aapka last bheja quote hai (quote floor se neeche ho to target, aur quote na bheja ho to opening). Unka amount aapke floor, target aur price se compare hota hai.',
    ),
    result: s.en,
    plain: bi(
      'One line on where things stand. The move is a guess you can correct.',
      'Ek line mein abhi ka haal. Move ek andaaza hai jise aap badal sakte hain.',
    ),
    because: [MOVE_ID, STATE_ID, POSITION_ID],
    changers: [
      bi('A new message from them', 'Unka naya message'),
      bi('Correcting their amount or the move', 'Unka amount ya move theek karna'),
    ],
  });

// ------------------------------------------------------------------ the planner's replies

const figureInputs = (o: PlanOption): TraceInput[] => {
  const f = o.figures;
  const out: TraceInput[] = [];
  const add = (
    en: string,
    hi: string,
    v: bigint | null,
    label: TraceInput['label'],
    from?: string,
  ) => {
    if (v !== null)
      out.push({ name: bi(en, hi), value: money(v), label, ...(from ? { from } : {}) });
  };
  add('Your price', 'Aapka price', f.yourPrice, 'CALCULATION', POSITION_ID);
  add('Counter', 'Counter', f.counter, 'CALCULATION');
  add('Step down', 'Kitna neeche', f.stepDown, 'CALCULATION');
  add('Their amount', 'Unka amount', f.clientPrice, 'USER DECISION', MOVE_ID);
  add('Agreed price', 'Tay price', f.agreed, 'CALCULATION');
  add(
    'Floor (for you only)',
    'Floor (sirf aapke liye)',
    f.floorReminder,
    'CALCULATION',
    POSITION_ID,
  );
  if (o.condition !== null)
    out.push({ name: bi('Asked back', 'Badle mein'), value: o.condition, label: 'RECOMMENDATION' });
  return out;
};

const optionPrice = (o: PlanOption): bigint | null =>
  o.figures.agreed ?? o.figures.counter ?? (o.allowed.length ? o.figures.yourPrice : null);

const explainReply = (o: PlanOption, plan: Plan, pi: PlanInput): Explanation => {
  const alt = (change: Bilingual, x: PlanInput) => {
    const r = planReplies(x).options.find((y) => y.kind === o.kind);
    return { change, result: r ? `rank ${r.rank}` : 'not offered' };
  };
  const counterfactuals = [];
  if (pi.client.objection !== null)
    counterfactuals.push(
      alt(bi('If they raised no objection', 'Agar koi objection na hota'), {
        ...pi,
        client: { ...pi.client, objection: null },
      }),
    );
  if (pi.client.amount !== null)
    counterfactuals.push(
      alt(bi('If they had named no amount', 'Agar unhone koi amount na bataya hota'), {
        ...pi,
        client: { ...pi.client, amount: null },
      }),
    );
  const p = optionPrice(o);
  return explanation({
    id: replyId(o.kind),
    label: 'RECOMMENDATION',
    title: bi(OPTION_COPY[o.kind].name, KIND_HI[o.kind].name),
    inputs: figureInputs(o),
    formula: bi(
      `Planner rule ${o.rule} (family ${FAMILY[o.kind]}), rank ${o.rank}. Counters come from your price and target only: a trade moves a quarter of the way, a step half way, both rounded up to the step and never below the floor.`,
      `Planner rule ${o.rule} (family ${FAMILY[o.kind]}), rank ${o.rank}. Counter sirf aapke price aur target se: trade chauthai raasta, step aadha raasta, dono step tak upar round, floor se kabhi neeche nahi.`,
    ),
    result: `#${o.rank} ${o.kind}${p === null ? '' : ` ${money(p)}`}${o.condition ? ` if ${o.condition}` : ''}`,
    plain: bi(OPTION_COPY[o.kind].meaning, KIND_HI[o.kind].meaning),
    because: [MOVE_ID, STATE_ID, POSITION_ID],
    counterfactuals,
    changers: [
      bi('Their amount or move', 'Unka amount ya move'),
      bi('Your sent quote', 'Aapka bheja quote'),
    ],
  });
};

// ------------------------------------------------------------------ the tree

interface Prep {
  kind: OptionKind;
  /** the price this reply states */
  stated: bigint | null;
  /** a TRADE also restates the full price */
  restated: bigint | null;
  condition: ConditionId | null;
}
interface TreeState {
  /** my unconditional price on the table */
  full: bigint;
  last: Prep;
}

interface Ctx {
  input: PlaybookInput;
  plan: Plan;
  condition: ConditionId;
  advancePct: AdvancePct;
  /** memo of the draft check per distinct reply, local to one buildPlaybook call */
  sayable: Map<string, boolean>;
}

/** F-2: a client-facing price may equal the floor only when it is my sent quote or their number */
const faceOk = (c: Ctx, p: bigint): boolean => {
  const F = c.input.ladder.floor;
  return (
    p > F ||
    (p === F && c.plan.priceSource === 'quote' && p === c.plan.yourPrice) ||
    (p === F && p === c.plan.clientPrice)
  );
};

const optionShell = (
  kind: OptionKind,
  allowed: AllowedPrice[],
  condition: ConditionId | null,
): PlanOption => ({
  id: kind,
  kind,
  family: FAMILY[kind],
  rank: 0,
  rule: 'tree',
  reason: '',
  risk: '',
  conditional: kind === 'TRADE',
  unconditionalConcession: false,
  figures: {
    yourPrice: null,
    counter: null,
    stepDown: null,
    clientPrice: null,
    agreed: null,
    floorReminder: 0n,
    scope: null,
  },
  condition,
  allowed,
  slots: [],
});

const NO_NUMBERS: AllowedNumbers = { prices: [], percents: [] };

/** the lowest price I accept at this point: my target, or my price if lower; never below the floor */
const limitAt = (c: Ctx, full: bigint): FloorSafe => {
  const F = c.input.ladder.floor;
  const T = c.input.ladder.target;
  const want = full < T ? full : T;
  return floorSafe(want, F) ?? floorSafe(F, F)!;
};

/** a PreparedReply for a prep, proven safe, or null when it cannot be */
const prepare = (c: Ctx, p: Prep, full: bigint, id: string): PreparedReply | null => {
  const l = c.input.ladder;
  const limit = limitAt(c, full);
  if (p.stated === null)
    return {
      kind: p.kind,
      price: null,
      condition: null,
      limit,
      allowed: NO_NUMBERS,
      explanationId: id,
    };
  if (!faceOk(c, p.stated) || (p.restated !== null && !faceOk(c, p.restated))) return null;
  const slots: AllowedPrice[] =
    p.kind === 'TRADE'
      ? [
          { slot: 'counter_price', rupees: p.stated, unit: l.unit },
          { slot: 'your_price', rupees: p.restated ?? p.stated, unit: l.unit },
        ]
      : p.kind === 'CONFIRM'
        ? [{ slot: 'agreed_price', rupees: p.stated, unit: l.unit }]
        : p.kind === 'STEP'
          ? [{ slot: 'counter_price', rupees: p.stated, unit: l.unit }]
          : p.kind === 'MEET'
            ? [{ slot: 'client_price', rupees: p.stated, unit: l.unit }]
            : [{ slot: 'your_price', rupees: p.stated, unit: l.unit }];
  const ctx = {
    move: c.input.understanding.move,
    objection: c.input.understanding.objection,
    unit: l.unit,
    tone: 'polite' as const,
  };
  const opt = optionShell(p.kind, slots, p.kind === 'TRADE' ? p.condition : null);
  const req = draftRequest(opt, { ...ctx, lang: 'en' }, c.advancePct);
  const allowed = allowedFor(req);
  const price = safePrice(p.stated, l.floor, allowed, l.unit);
  if (price === null) return null;
  // the reply must be sayable: its template drafts pass checkDraft in both languages
  // (checked once per distinct reply; the tree repeats replies)
  const key = `${p.kind}|${p.stated}|${p.restated}|${p.condition}`;
  let sayable = c.sayable.get(key);
  if (sayable === undefined) {
    sayable =
      fillTemplate(req).ok &&
      fillTemplate(draftRequest(opt, { ...ctx, lang: 'hinglish' }, c.advancePct)).ok;
    c.sayable.set(key, sayable);
  }
  if (!sayable) return null;
  return {
    kind: p.kind,
    price,
    condition: p.kind === 'TRADE' ? p.condition : null,
    limit,
    allowed,
    explanationId: id,
  };
};

/**
 * The S6 draft request for a prepared tree reply, so the app can draft it with fillTemplate (and
 * check it with checkDraft) like any planner option. Only the reply's own allowed numbers go in.
 */
export const replyRequest = (
  reply: PreparedReply,
  input: Pick<PlaybookInput, 'ladder' | 'understanding'>,
  lang: Lang,
  tone: Tone,
): DraftRequest => {
  const numbers: DraftRequest['numbers'] = {};
  const p = reply.price;
  if (p !== null) {
    const other = reply.allowed.prices.find((x) => x.rupees !== p)?.rupees ?? p;
    if (reply.kind === 'TRADE') {
      numbers.counter_price = p;
      numbers.your_price = other;
    } else if (reply.kind === 'CONFIRM') numbers.agreed_price = p;
    else if (reply.kind === 'STEP') numbers.counter_price = p;
    else if (reply.kind === 'MEET') numbers.client_price = p;
    else numbers.your_price = p;
  }
  const pct = reply.allowed.percents[0];
  if (pct !== undefined) numbers.advance_pct = pct;
  return {
    kind: reply.kind,
    move: input.understanding.move,
    objection: input.understanding.objection,
    lang,
    tone,
    condition: reply.kind === 'TRADE' ? reply.condition : null,
    unit: input.ladder.unit,
    numbers,
  };
};

const ask = (c: Ctx, full: bigint, id: string): PreparedReply => ({
  kind: 'ASK',
  price: null,
  condition: null,
  limit: limitAt(c, full),
  allowed: NO_NUMBERS,
  explanationId: id,
});

/** the tree's starting point: my top reply */
const rootOf = (plan: Plan): TreeState => {
  const o = plan.options[0];
  const P = plan.yourPrice;
  if (o === undefined)
    return { full: P, last: { kind: 'ASK', stated: null, restated: null, condition: null } };
  const f = o.figures;
  switch (o.kind) {
    case 'TRADE':
      return {
        full: f.yourPrice ?? P,
        last: {
          kind: 'TRADE',
          stated: f.counter,
          restated: f.yourPrice ?? P,
          condition: o.condition,
        },
      };
    case 'HOLD':
    case 'ANSWER_HOLD':
      return {
        full: f.yourPrice ?? P,
        last: { kind: o.kind, stated: f.yourPrice ?? P, restated: null, condition: null },
      };
    case 'STEP':
    case 'MEET':
      return {
        full: f.counter ?? P,
        last: { kind: o.kind, stated: f.counter, restated: null, condition: null },
      };
    case 'CONFIRM':
      return {
        full: f.agreed ?? P,
        last: { kind: 'CONFIRM', stated: f.agreed, restated: null, condition: null },
      };
    default:
      // SCOPE prices a different (smaller) job; DECLINE, ASK, ANSWER, CLARIFY state no price of mine
      return { full: P, last: { kind: o.kind, stated: null, restated: null, condition: null } };
  }
};

type Rule =
  'accept_confirm' | 'trade' | 'deeper_trade' | 'hold' | 'follow_up_same' | 'follow_up_hold';

/** the deterministic step: the client does `r`, I prepare this */
const respond = (
  c: Ctx,
  s: TreeState,
  r: ClientResponse,
): { prep: Prep; full: bigint; rule: Rule } => {
  const { target: T, step, floor: F } = c.input.ladder;
  const hold: Prep = { kind: 'HOLD', stated: s.full, restated: null, condition: null };
  const trade = (from: bigint): Prep | null => {
    const tc = tradeCounter(from, T, step);
    return tc !== null && tc > F
      ? { kind: 'TRADE', stated: tc, restated: s.full, condition: c.condition }
      : null;
  };
  switch (r) {
    case 'accepts': {
      const agreed = s.last.kind === 'TRADE' && s.last.stated !== null ? s.last.stated : s.full;
      return {
        prep: { kind: 'CONFIRM', stated: agreed, restated: null, condition: null },
        full: agreed,
        rule: 'accept_confirm',
      };
    }
    case 'pushes_back': {
      const t = s.last.kind === 'TRADE' ? null : trade(s.full);
      return t
        ? { prep: t, full: s.full, rule: 'trade' }
        : { prep: hold, full: s.full, rule: 'hold' };
    }
    case 'counters_lower': {
      const from = s.last.kind === 'TRADE' && s.last.stated !== null ? s.last.stated : s.full;
      const t = trade(from);
      return t
        ? { prep: t, full: s.full, rule: from === s.full ? 'trade' : 'deeper_trade' }
        : { prep: hold, full: s.full, rule: 'hold' };
    }
    case 'goes_silent':
      return s.last.stated !== null
        ? { prep: s.last, full: s.full, rule: 'follow_up_same' }
        : { prep: hold, full: s.full, rule: 'follow_up_hold' };
  }
};

const RESPONSE_TEXT: Record<ClientResponse, Bilingual> = {
  accepts: bi('If they accept', 'Agar woh maan jaayein'),
  pushes_back: bi('If they push back without a number', 'Agar woh bina number ke aitraaz karein'),
  counters_lower: bi('If they counter with a lower number', 'Agar woh kam number bolein'),
  goes_silent: bi('If they go quiet', 'Agar woh chup ho jaayein'),
};

const RULE_TEXT: Record<Rule | 'ask', Bilingual> = {
  accept_confirm: bi(
    'Confirm the price they accepted, in writing, with scope and payment terms.',
    'Jo price unhone maana, use scope aur payment terms ke saath likh kar confirm kijiye.',
  ),
  trade: bi(
    'Offer a smaller step only in return for something: a quarter of the way from your price to your target, rounded up to the step.',
    'Sirf badle mein kuch milne par chhota step: aapke price se target tak ka chauthai raasta, step tak upar round.',
  ),
  deeper_trade: bi(
    'Trade again from your last conditional price, still asking the same thing back; your full price stays for the full terms.',
    'Apne last conditional price se dobara trade, badle mein wahi maang; poore terms ke liye poora price wahi.',
  ),
  hold: bi(
    'Keep your price and restate what it covers; no further step is open above your floor without something back.',
    'Apna price rakhiye aur bataiye usmein kya cover hai; badle mein kuch liye bina floor se upar aur step nahi bacha.',
  ),
  follow_up_same: bi(
    'Send a short follow-up with the same offer and the same price. No new number.',
    'Wahi offer aur wahi price ke saath chhota follow-up bhejiye. Koi naya number nahi.',
  ),
  follow_up_hold: bi(
    'Send a short follow-up that restates your price. No new number.',
    'Chhota follow-up bhejiye jo aapka price dohraye. Koi naya number nahi.',
  ),
  ask: bi(
    'No price can be stated safely here, so ask what matters to them instead.',
    'Yahan koi price safely nahi bola ja sakta, isliye poochhiye ki unke liye kya zaroori hai.',
  ),
};

const explainNode = (
  c: Ctx,
  path: ClientResponse[],
  parentId: string,
  before: bigint,
  reply: PreparedReply,
  rule: Rule | 'ask',
): Explanation => {
  const id = treeId(path);
  const r = path[path.length - 1]!;
  const inputs: TraceInput[] = [
    {
      name: bi('Your price on the table', 'Table par aapka price'),
      value: money(before),
      label: 'CALCULATION',
      from: parentId,
    },
    { name: bi('Their response', 'Unka response'), value: r, label: 'ESTIMATE' },
    {
      name: bi('Your target', 'Aapka target'),
      value: money(c.input.ladder.target),
      label: 'CALCULATION',
      from: POSITION_ID,
    },
    {
      name: bi('Lowest you accept here', 'Yahan sabse kam jo aap maanenge'),
      value: money(reply.limit),
      label: 'CALCULATION',
      from: POSITION_ID,
    },
  ];
  if (reply.price !== null)
    inputs.push({
      name: bi('Price this reply states', 'Is reply ka price'),
      value: money(reply.price),
      label: 'CALCULATION',
    });
  if (reply.condition !== null)
    inputs.push({
      name: bi('Asked back', 'Badle mein'),
      value: reply.condition,
      label: 'RECOMMENDATION',
      from: EXCHANGE_ID,
    });
  return explanation({
    id,
    label: 'RECOMMENDATION',
    title: bi(
      path
        .map((x, i) => (i === 0 ? RESPONSE_TEXT[x].en : RESPONSE_TEXT[x].en.replace(/^If/, 'if')))
        .join(', then '),
      path
        .map((x, i) =>
          i === 0 ? RESPONSE_TEXT[x].hi : RESPONSE_TEXT[x].hi.replace(/^Agar/, 'agar'),
        )
        .join(', phir '),
    ),
    inputs,
    formula: RULE_TEXT[rule],
    result: `${reply.kind}${reply.price === null ? '' : ` ${money(reply.price)}`}${reply.condition ? ` if ${reply.condition}` : ''} · limit ${money(reply.limit)}`,
    plain: bi(
      `Prepared in advance; you decide. ${OPTION_COPY[reply.kind].meaning}`,
      `Pehle se taiyaar; faisla aapka. ${KIND_HI[reply.kind].meaning}`,
    ),
    because: [parentId, POSITION_ID],
    changers: [bi('What they actually say', 'Woh asal mein kya kehte hain')],
  });
};

const buildTree = (c: Ctx): { tree: TreeNode[]; explanations: ExplanationSet } => {
  const set: ExplanationSet = {};
  const top = c.plan.options[0];
  const rootId = top ? replyId(top.kind) : POSITION_ID;
  const node = (
    s: TreeState,
    path: ClientResponse[],
    parentId: string,
    depth: number,
  ): TreeNode => {
    const r = path[path.length - 1]!;
    const id = treeId(path);
    const step = respond(c, s, r);
    let reply = prepare(c, step.prep, step.full, id);
    let rule: Rule | 'ask' = step.rule;
    let next: TreeState = { full: step.full, last: step.prep };
    if (reply === null) {
      reply = ask(c, step.full, id);
      rule = 'ask';
      next = { full: s.full, last: { kind: 'ASK', stated: null, restated: null, condition: null } };
    }
    set[id] = explainNode(c, path, parentId, s.full, reply, rule);
    return {
      response: r,
      reply,
      next: depth < 2 ? CLIENT_RESPONSES.map((r2) => node(next, [...path, r2], id, depth + 1)) : [],
    };
  };
  const root = rootOf(c.plan);
  return { tree: CLIENT_RESPONSES.map((r) => node(root, [r], rootId, 1)), explanations: set };
};

// ------------------------------------------------------------------ exchange

const scope = (en: string, hi: string): GiveGet => ({ kind: 'scope', detail: bi(en, hi) });
const timeline = (en: string, hi: string): GiveGet => ({ kind: 'timeline', detail: bi(en, hi) });
const terms = (en: string, hi: string): GiveGet => ({ kind: 'payment_terms', detail: bi(en, hi) });
const advance = (pct: AdvancePct): GiveGet => ({ kind: 'advance_pct', pct });

/** what to offer and what to ask, from the objection, following recommendedCondition (O-3) */
export const exchangeFor = (
  objection: Objection | null,
  advancePct: AdvancePct,
): Omit<Exchange, 'explanationId'> => {
  const cond = recommendedCondition(objection);
  if (cond === 'MILESTONES')
    return {
      offer: [
        terms(
          'Payment in milestones, each paid as that part is delivered',
          'Milestones mein payment, har part deliver hone par',
        ),
        advance(25n),
      ],
      ask: [
        terms(
          'Each milestone is paid before the next part starts',
          'Agla part shuru hone se pehle pichhla milestone paid ho',
        ),
        scope(
          'The milestones and what each one includes, in writing',
          'Milestones aur har ek mein kya shaamil hai, likh kar',
        ),
      ],
    };
  if (cond === 'SCOPE_REDUCE')
    return {
      offer: [
        scope(
          'A smaller version that fits their budget, priced from your ladder',
          'Unke budget mein chhota version, aapke ladder se priced',
        ),
      ],
      ask: [
        scope(
          'Agreement in writing on what is in and what is out',
          'Kya shaamil hai aur kya nahi, likh kar tay',
        ),
        advance(advancePct),
      ],
    };
  const offer: GiveGet[] =
    objection === 'BUDGET'
      ? [
          scope(
            'A smaller version that fits their budget, priced from your ladder',
            'Unke budget mein chhota version, aapke ladder se priced',
          ),
          timeline(
            'A later delivery date, if that helps them',
            'Agar unhe theek lage to baad ki delivery date',
          ),
        ]
      : objection === 'TIMELINE'
        ? [
            timeline(
              'A delivery plan with dates you can keep',
              'Aisi delivery plan jiski dates aap nibha sakein',
            ),
          ]
        : objection === 'COMPETITOR'
          ? [
              scope(
                'A clear list of what your price includes',
                'Aapke price mein kya shaamil hai uski saaf list',
              ),
            ]
          : [
              timeline(
                'Some flexibility on the delivery date',
                'Delivery date par thodi flexibility',
              ),
            ];
  return {
    offer,
    ask: [advance(advancePct), terms('The rest paid on delivery', 'Baaki payment delivery par')],
  };
};

const giveGetText = (g: GiveGet): string =>
  g.kind === 'advance_pct' ? `advance ${g.pct}%` : g.kind;

const explainExchange = (
  u: PlaybookInput['understanding'],
  ex: Omit<Exchange, 'explanationId'>,
  advancePct: AdvancePct,
): Explanation => {
  const altObjection: Objection =
    recommendedCondition(u.objection) === 'MILESTONES' ? 'BUDGET' : 'PAYMENT_TERMS';
  const alt = exchangeFor(altObjection, advancePct);
  return explanation({
    id: EXCHANGE_ID,
    label: 'RECOMMENDATION',
    title: bi('What to trade', 'Kya lein, kya dein'),
    inputs: [
      {
        name: bi('Their objection', 'Unka objection'),
        value: u.objection ?? 'none',
        label: u.label,
        from: MOVE_ID,
      },
      {
        name: bi('Recommended return', 'Suggested badla'),
        value: recommendedCondition(u.objection),
        label: 'RECOMMENDATION',
      },
      {
        name: bi('Advance share', 'Advance share'),
        value: `${advancePct}%`,
        label: 'USER DECISION',
      },
    ],
    formula: bi(
      'The planner’s rule O-3: payment terms or trust → milestones; scope → a smaller scope; anything else → part of the payment in advance. What you offer answers their likely concern; what you ask protects you.',
      'Planner ka rule O-3: payment terms ya trust → milestones; scope → chhota scope; baaki sab → payment ka kuch hissa advance. Jo aap dete hain woh unki chinta ka jawab hai; jo aap maangte hain woh aapki suraksha.',
    ),
    result: `offer ${ex.offer.map(giveGetText).join(', ')} · ask ${ex.ask.map(giveGetText).join(', ')}`,
    plain: bi(
      'Give something only when you get something back. You choose what to ask.',
      'Kuch tabhi dijiye jab badle mein kuch mile. Kya maangna hai, aap chuniye.',
    ),
    because: [MOVE_ID],
    counterfactuals: [
      {
        change: bi(
          `If their objection were ${altObjection}`,
          `Agar unka objection ${altObjection} hota`,
        ),
        result: `ask ${alt.ask.map(giveGetText).join(', ')}`,
      },
    ],
    changers: [
      bi('A different objection', 'Koi aur objection'),
      bi('The return you pick yourself', 'Jo badla aap khud chunein'),
    ],
  });
};

// ------------------------------------------------------------------ walk-away

const walkAwayLine = (F: bigint): Bilingual =>
  bi(
    `For you only: if they will not pay at least ${money(F)}, thank them and step away. Below this the work pays less than you need.`,
    `Sirf aapke liye: agar woh kam se kam ${money(F)} bhi nahi dete, to shukriya bolkar aage badhiye. Isse neeche yeh kaam aapki zaroorat se kam deta hai.`,
  );

const explainWalkAway = (F: bigint): Explanation =>
  explanation({
    id: WALKAWAY_ID,
    label: 'RECOMMENDATION',
    title: bi('Your walk-away point', 'Aapka walk-away point'),
    inputs: [
      { name: bi('Floor', 'Floor'), value: money(F), label: 'CALCULATION', from: POSITION_ID },
    ],
    formula: bi('Walk-away = your floor.', 'Walk-away = aapka floor.'),
    result: money(F),
    plain: bi(
      'This number is for you only. It never goes into a message to the client.',
      'Yeh number sirf aapke liye hai. Client ke message mein kabhi nahi jaata.',
    ),
    because: [POSITION_ID],
    changers: [bi('Changing your ladder inputs', 'Ladder ke inputs badalna')],
  });

// ------------------------------------------------------------------ the playbook

export const buildPlaybook = (input: PlaybookInput): Playbook => {
  const advancePct = DEFAULT_ADVANCE_PCT;
  const pi = planInputOf(input, advancePct);
  const plan = planReplies(pi);
  const F = input.ladder.floor;
  const c: Ctx = {
    input,
    plan,
    condition: recommendedCondition(input.understanding.objection),
    advancePct,
    sayable: new Map(),
  };
  const situation = situationOf(input, plan);
  const { tree, explanations: treeSet } = buildTree(c);
  const ex = exchangeFor(input.understanding.objection, advancePct);
  const view = viewOf(input.understanding, plan, F, advancePct);
  const own: ExplanationSet = {};
  for (const e of [
    explainPosition(input),
    explainSituation(input, plan, situation),
    ...plan.options.map((o) => explainReply(o, plan, pi)),
    explainExchange(input.understanding, ex, advancePct),
    explainWalkAway(F),
  ])
    own[e.id] = e;
  const explanations = mergeSets(
    explainState(input.thread, input.state),
    explainUnderstanding(input.thread, input.understanding),
    own,
    treeSet,
    explainClientView(input.understanding, plan, view),
  );
  return {
    situation,
    position: {
      floor: F,
      target: input.ladder.target,
      opening: input.ladder.opening,
      explanationId: POSITION_ID,
    },
    plan,
    tree,
    exchange: { ...ex, explanationId: EXCHANGE_ID },
    walkAway: { price: floorSafe(F, F)!, line: walkAwayLine(F), explanationId: WALKAWAY_ID },
    explanations,
  };
};

/** every tree node, depth first */
export const treeNodes = (tree: TreeNode[]): TreeNode[] =>
  tree.flatMap((n) => [n, ...treeNodes(n.next)]);

/** every number the playbook screen shows, tied to its explanation (for untraced()) */
export const playbookNumbers = (pb: Playbook, state: ThreadState): ExplainedNumber[] => {
  const out: ExplainedNumber[] = [];
  const add = (value: bigint | null, label: ExplainedNumber['label'], explanationId: string) => {
    if (value !== null) out.push({ value, display: money(value), label, explanationId });
  };
  for (const o of state.offers) add(o.rupees, 'USER DECISION', STATE_ID);
  add(state.gap, 'CALCULATION', STATE_ID);
  add(pb.position.floor, 'CALCULATION', pb.position.explanationId);
  add(pb.position.target, 'CALCULATION', pb.position.explanationId);
  add(pb.position.opening, 'CALCULATION', pb.position.explanationId);
  for (const o of pb.plan.options) {
    const f = o.figures;
    for (const v of [f.yourPrice, f.counter, f.stepDown, f.agreed, f.floorReminder])
      add(v, 'CALCULATION', replyId(o.kind));
    add(f.clientPrice, 'USER DECISION', replyId(o.kind));
  }
  for (const n of treeNodes(pb.tree)) {
    add(n.reply.price, 'CALCULATION', n.reply.explanationId);
    add(n.reply.limit, 'CALCULATION', n.reply.explanationId);
  }
  for (const g of [...pb.exchange.offer, ...pb.exchange.ask])
    if (g.kind === 'advance_pct') add(g.pct, 'RECOMMENDATION', pb.exchange.explanationId);
  add(pb.walkAway.price, 'CALCULATION', pb.walkAway.explanationId);
  return out;
};
