/**
 * STAND-IN for T2 (thread model and playbook, packages/thread/src/**). Replaced by T2's
 * `threadState`, understanding and `buildPlaybook` when they land on main; only flow/seams.ts
 * imports this file. Typed against the contract (@molbhav/thread types and guards), built on the
 * real planner, and deterministic.
 *
 * Every price the playbook holds goes through the contract's checked constructors: a prepared
 * reply's price is a SafePrice (≥ floor and in its AllowedNumbers), every limit and the walk-away
 * price is FloorSafe.
 */
import { bi, explanation, mergeSets, type Bilingual, type ExplanationSet } from '@molbhav/explain';
import { formatINR, type LadderChoices, type LadderOk } from '@molbhav/engine';
import type { Analysis, Move, Objection } from '@molbhav/analyser';
import {
  allowedFor,
  draftRequest,
  explainPlan,
  fillTemplate,
  planReplies,
  recommendedCondition,
  type DraftRequest,
  type Plan,
  type PlanInput,
  type PlanOption,
  type Preferences,
} from '@molbhav/planner';
import {
  CLIENT_RESPONSES,
  floorSafe,
  safePrice,
  type ClientResponse,
  type ClientView,
  type Exchange,
  type FloorSafe,
  type Offer,
  type Playbook,
  type PreparedReply,
  type Thread,
  type ThreadMessage,
  type ThreadState,
  type TreeNode,
  type Understanding,
} from '@molbhav/thread';
import { ID } from './standin-explain.ts';

// ------------------------------------------------------------------ S4: state and understanding

const offerOf = (m: ThreadMessage): Offer | null => {
  const ok = m.amounts.filter((a) => a.confirmed && a.rupees !== null && a.currency !== 'OTHER');
  const last = ok[ok.length - 1];
  if (!last?.rupees || !/^\d+$/.test(last.rupees) || BigInt(last.rupees) <= 0n) return null;
  return { messageId: m.id, by: m.sender, rupees: BigInt(last.rupees), unit: last.unit };
};

export const threadState = (t: Thread): ThreadState => {
  const offers = t.messages.map(offerOf).filter((o): o is Offer => o !== null);
  const lastClient = [...offers].reverse().find((o) => o.by === 'client') ?? null;
  const lastMine = [...offers].reverse().find((o) => o.by === 'me') ?? null;
  const gap = lastClient && lastMine ? lastMine.rupees - lastClient.rupees : null;
  const latest = [...t.messages].reverse().find((m) => m.sender === 'client') ?? null;
  return {
    offers,
    lastClientOffer: lastClient,
    lastMyOffer: lastMine,
    gap,
    lastMover: offers.length === 0 ? null : offers[offers.length - 1]!.by,
    rounds: offers.filter((o) => o.by === 'client').length,
    trend:
      offers.length === 0
        ? 'none'
        : !lastClient || !lastMine
          ? 'opening'
          : gap !== null && gap <= 0n
            ? 'agreed'
            : 'opening',
    latestClientMessageId: latest?.id ?? null,
    explanationId: 'thread.state',
  };
};

export const latestClientMessage = (t: Thread): ThreadMessage | null =>
  [...t.messages].reverse().find((m) => m.sender === 'client') ?? null;

export interface ReadOverrides {
  move: Move | null;
  objection: Objection | 'NONE' | null;
}

/** S4: the analysis of the latest client message, with the user's picks applied */
export const understand = (t: Thread, a: Analysis | null, o: ReadOverrides): Understanding => {
  const m = latestClientMessage(t);
  const offer = m ? offerOf(m) : null;
  return {
    messageId: m?.id ?? '',
    move: o.move ?? a?.move ?? null,
    objection: o.objection === 'NONE' ? null : (o.objection ?? a?.objection ?? null),
    amount: offer?.rupees ?? null,
    confidence: o.move !== null ? 1 : (a?.confidence ?? 0),
    label: o.move !== null ? 'USER DECISION' : 'ESTIMATE',
    explanationId: ID.move,
  };
};

// ------------------------------------------------------------------ S5: the playbook

export interface PlaybookContext {
  ladder: LadderOk;
  /** which margins the user left at the suggested default (labels in the explanations) */
  ladderChoices: LadderChoices;
  thread: Thread;
  state: ThreadState;
  understanding: Understanding;
  quoteSent: boolean | null;
  currentQuote: bigint | null;
  prefs: Preferences;
  /** the S4 explanations (move, objection, amount) the playbook's explanations build on */
  understandingSet: ExplanationSet;
}

/** the planner input for a client move: only enumerated fields and confirmed numbers */
export const planInputOf = (
  c: PlaybookContext,
  client: { move: Move | null; objection: Objection | null; amount: bigint | null },
  manual: boolean,
): PlanInput => {
  const m = latestClientMessage(c.thread);
  const unit = m?.amounts.filter((a) => a.confirmed).at(-1)?.unit ?? null;
  return {
    ladder: c.ladder,
    deal: { quoteSent: c.quoteSent, currentQuote: c.currentQuote },
    client: {
      ...client,
      amountUnit: client.amount === null ? null : unit,
      amountCurrency: client.amount === null ? null : 'INR',
      source: manual ? 'manual' : 'analyser',
      confidence: manual ? null : c.understanding.confidence,
    },
    prefs: c.prefs,
  };
};

const draftable = (o: PlanOption) => !(o.kind === 'SCOPE' && o.figures.scope?.status !== 'ready');

const requestFor = (c: PlaybookContext, o: PlanOption, move: Move | null): DraftRequest =>
  draftRequest(
    o,
    {
      move,
      objection: c.understanding.objection,
      lang: 'en',
      tone: 'polite',
      unit: c.ladder.unit,
    },
    c.prefs.advancePct,
  );

const LIMIT: Record<ClientResponse, 'floor' | 'target'> = {
  accepts: 'target',
  pushes_back: 'target',
  counters_lower: 'floor',
  goes_silent: 'target',
};

const HYPO: Record<ClientResponse, Move> = {
  accepts: 'ACCEPT',
  pushes_back: 'PUSHBACK',
  counters_lower: 'PRICE_POSITION',
  goes_silent: 'OTHER',
};

const RESPONSE_WORDS: Record<ClientResponse, Bilingual> = {
  accepts: bi('They accept', 'Woh maan jaate hain'),
  pushes_back: bi('They push back', 'Woh aitraaz karte hain'),
  counters_lower: bi('They counter lower', 'Woh kam price bolte hain'),
  goes_silent: bi('They go silent', 'Woh chup ho jaate hain'),
};

const priceOf = (r: DraftRequest): bigint | null =>
  r.numbers.counter_price ??
  r.numbers.your_price ??
  r.numbers.agreed_price ??
  r.numbers.scope_price ??
  r.numbers.client_price ??
  null;

/** a prepared reply: the planner's first draftable option for a hypothetical client move */
const prepared = (
  c: PlaybookContext,
  response: ClientResponse,
  from: bigint,
  id: string,
): { reply: PreparedReply; at: bigint } => {
  const L = c.ladder;
  const amount =
    response === 'accepts' ? from : response === 'counters_lower' ? from - L.step : null;
  const plan = planReplies(
    planInputOf(
      c,
      {
        move: HYPO[response],
        objection: response === 'pushes_back' ? (c.understanding.objection ?? 'BUDGET') : null,
        amount: amount !== null && amount > 0n ? amount : null,
      },
      true,
    ),
  );
  const o = plan.options.find(draftable) ?? plan.options[0]!;
  const req = requestFor(c, o, HYPO[response]);
  const allowed = allowedFor(req);
  const p = priceOf(req);
  const price = p === null ? null : safePrice(p, L.floor, allowed, L.unit);
  // the lowest I accept here: the target or the floor, never above the price this reply states
  const wanted = LIMIT[response] === 'floor' ? L.floor : L.target;
  const limitRaw = price !== null && price < wanted ? price : wanted;
  // target ≥ floor, so the limit is always floor-safe; the fallback is the floor itself
  const limit: FloorSafe = floorSafe(limitRaw, L.floor) ?? floorSafe(L.floor, L.floor)!;
  return {
    reply: { kind: o.kind, price, condition: o.condition, limit, allowed, explanationId: id },
    at: price ?? from,
  };
};

const treeFor = (c: PlaybookContext, from: bigint): { tree: TreeNode[]; set: ExplanationSet } => {
  const set: ExplanationSet = {};
  const node = (response: ClientResponse, at: bigint, parent: string, depth: number): TreeNode => {
    const id = `${parent}.${response}`;
    const p = prepared(c, response, at, id);
    const per = c.ladder.unit === 'hour' ? '/hour' : c.ladder.unit === 'month' ? '/month' : '';
    set[id] = explanation({
      id,
      label: 'RECOMMENDATION',
      title: bi(
        `${RESPONSE_WORDS[response].en}: your reply`,
        `${RESPONSE_WORDS[response].hi}: aapka jawab`,
      ),
      inputs: [
        {
          name: bi('Lowest you accept here', 'Yahan sabse kam'),
          value: `${formatINR(p.reply.limit)}${per}`,
          label: 'CALCULATION',
          from: LIMIT[response] === 'floor' ? ID.floor : ID.target,
        },
        ...(p.reply.price === null
          ? []
          : [
              {
                name: bi('Price in this reply', 'Is jawab ka price'),
                value: `${formatINR(p.reply.price)}${per}`,
                label: 'CALCULATION' as const,
              },
            ]),
      ],
      formula: bi(
        'The planner run again as if the client did this; its first option you can draft.',
        'Planner dobara chala, jaise client ne yeh kiya ho; pehla option jo draft ho sake.',
      ),
      result: p.reply.kind,
      plain: bi(
        'Prepared in advance, so you are not deciding under pressure.',
        'Pehle se taiyaar, taaki dabaav mein faisla na karna pade.',
      ),
      because: [LIMIT[response] === 'floor' ? ID.floor : ID.target],
      changers: [bi('Your ladder changes', 'Aapki ladder badle')],
    });
    const next =
      depth === 1 && (response === 'pushes_back' || response === 'counters_lower')
        ? (['accepts', 'counters_lower'] as const).map((r) => node(r, p.at, id, 2))
        : [];
    return { response, reply: p.reply, next };
  };
  return { tree: CLIENT_RESPONSES.map((r) => node(r, from, 'playbook.tree', 1)), set };
};

const exchangeFor = (c: PlaybookContext): Exchange => {
  const cond = recommendedCondition(c.understanding.objection);
  const ask: Exchange['ask'] =
    cond === 'ADVANCE'
      ? [
          { kind: 'advance_pct', pct: c.prefs.advancePct },
          { kind: 'payment_terms', detail: bi('Payment in milestones', 'Milestones mein payment') },
        ]
      : cond === 'MILESTONES'
        ? [
            {
              kind: 'payment_terms',
              detail: bi('Payment in milestones', 'Milestones mein payment'),
            },
            { kind: 'advance_pct', pct: c.prefs.advancePct },
          ]
        : [{ kind: 'advance_pct', pct: c.prefs.advancePct }];
  const offer: Exchange['offer'] =
    c.understanding.objection === 'TIMELINE'
      ? [
          { kind: 'timeline', detail: bi('A phased delivery date', 'Phases mein delivery') },
          { kind: 'scope', detail: bi('A smaller first version', 'Pehle chhota version') },
        ]
      : [
          { kind: 'scope', detail: bi('A smaller first version', 'Pehle chhota version') },
          { kind: 'timeline', detail: bi('A later delivery date', 'Thodi der se delivery') },
        ];
  return { offer, ask, explanationId: 'playbook.exchange' };
};

const MOVE_EN: Record<Move, string> = {
  PRICE_POSITION: 'named a price',
  PUSHBACK: 'pushed back on your price',
  CONCESSION: 'moved towards you',
  INFO_REQUEST: 'asked for information',
  ACCEPT: 'agreed',
  OTHER: 'replied',
};
const MOVE_HI: Record<Move, string> = {
  PRICE_POSITION: 'ek price bataya',
  PUSHBACK: 'aapke price par aitraaz kiya',
  CONCESSION: 'aapki taraf aaye',
  INFO_REQUEST: 'jaankari maangi',
  ACCEPT: 'maan gaye',
  OTHER: 'jawab diya',
};

const situationOf = (u: Understanding): Bilingual => {
  const en = u.move ? MOVE_EN[u.move] : 'replied, and the move is not clear';
  const hi = u.move ? MOVE_HI[u.move] : 'jawab diya, move saaf nahi';
  const amt = u.amount === null ? null : formatINR(u.amount);
  return bi(
    `They ${en}${amt ? ` at ${amt}` : ''}${u.objection ? `; their reason: ${u.objection.toLowerCase().replace('_', ' ')}` : ''}.`,
    `Unhone ${hi}${amt ? ` (${amt})` : ''}${u.objection ? `; wajah: ${u.objection.toLowerCase().replace('_', ' ')}` : ''}.`,
  );
};

export interface BuiltPlaybook {
  playbook: Playbook;
  clientView: ClientView;
}

/** S5: the playbook and the client's view, all deterministic */
export const buildPlaybook = (c: PlaybookContext): BuiltPlaybook => {
  const L = c.ladder;
  const u = c.understanding;
  const planInput = planInputOf(
    c,
    { move: u.move, objection: u.objection, amount: u.amount },
    u.label === 'USER DECISION',
  );
  const plan: Plan = planReplies(planInput);
  const { tree, set: treeSet } = treeFor(c, plan.yourPrice);
  const walkPrice = floorSafe(L.floor, L.floor)!;
  const per = L.unit === 'hour' ? '/hour' : L.unit === 'month' ? '/month' : '';
  const floorText = `${formatINR(L.floor)}${per}`;
  const exchange = exchangeFor(c);
  const top = plan.options.find(draftable) ?? plan.options[0]!;
  const summary = (lang: 'en' | 'hinglish') => {
    const d = fillTemplate({ ...requestFor(c, top, u.move), lang });
    return d.ok ? d.text : '';
  };
  const OBJ_CONCERN: Record<string, Bilingual> = {
    BUDGET: bi(
      'Their budget may be fixed for this quarter.',
      'Unka budget shayad is quarter ke liye fixed hai.',
    ),
    SCOPE: bi(
      'They may think the work is smaller than it is.',
      'Unhe shayad kaam chhota lagta hai.',
    ),
    TIMELINE: bi('They may need it sooner than your plan.', 'Unhe shayad jaldi chahiye.'),
    PAYMENT_TERMS: bi(
      'They may not want to pay much up front.',
      'Woh shayad pehle zyada nahi dena chahte.',
    ),
    TRUST: bi('They may not know your work yet.', 'Woh shayad aapka kaam abhi nahi jaante.'),
    COMPETITOR: bi('They may have a cheaper quote in hand.', 'Unke paas shayad sasta quote hai.'),
  };
  const clientView: ClientView = {
    objection: u.objection,
    concern: u.objection
      ? OBJ_CONCERN[u.objection]!
      : bi('They want a fair price and little risk.', 'Unhe sahi price aur kam risk chahiye.'),
    acceptable: bi(
      `Likely a price near your target of ${formatINR(L.target)}${per}, with something they value in return.`,
      `Shayad aapke target ${formatINR(L.target)}${per} ke paas, badle mein kuch kaam ki cheez ke saath.`,
    ),
    framing: bi(
      'Show what the price covers, then offer a choice instead of a discount.',
      'Pehle batayein price mein kya hai, phir discount ke bajaye ek choice dein.',
    ),
    clientSafeSummary: bi(summary('en'), summary('hinglish')),
    explanationId: 'playbook.clientview',
  };
  const own: ExplanationSet = {
    'playbook.position': explanation({
      id: 'playbook.position',
      label: 'CALCULATION',
      title: bi('Your position', 'Aapki position'),
      inputs: [
        { name: bi('Floor', 'Floor'), value: floorText, label: 'CALCULATION', from: ID.floor },
        {
          name: bi('Target', 'Target'),
          value: `${formatINR(L.target)}${per}`,
          label: 'CALCULATION',
          from: ID.target,
        },
        {
          name: bi('Opening', 'Opening'),
          value: `${formatINR(L.opening)}${per}`,
          label: 'CALCULATION',
          from: ID.opening,
        },
      ],
      formula: bi('From your price ladder.', 'Aapki price ladder se.'),
      result: `${formatINR(plan.yourPrice)}${per}`,
      plain: bi('Where you stand before you reply.', 'Jawab se pehle aap kahan khade hain.'),
      because: [ID.floor, ID.target, ID.opening],
    }),
    'playbook.walkaway': explanation({
      id: 'playbook.walkaway',
      label: 'RECOMMENDATION',
      title: bi('Your walk-away line', 'Aapki walk-away line'),
      inputs: [
        { name: bi('Floor', 'Floor'), value: floorText, label: 'CALCULATION', from: ID.floor },
      ],
      formula: bi('Your walk-away price is your floor.', 'Walk-away price aapka floor hai.'),
      result: floorText,
      plain: bi(
        'Below your floor the work costs you money. For you only: never sent to the client.',
        'Floor se neeche kaam aapko nuksaan deta hai. Sirf aapke liye: client ko kabhi nahi.',
      ),
      because: [ID.floor],
      changers: [bi('Your ladder changes', 'Aapki ladder badle')],
    }),
    'playbook.exchange': explanation({
      id: 'playbook.exchange',
      label: 'RECOMMENDATION',
      title: bi('Offer and ask in exchange', 'Badle mein dein aur maangein'),
      inputs: [
        {
          name: bi('Their reason', 'Unki wajah'),
          value: u.objection ?? '—',
          label: u.label === 'USER DECISION' ? 'USER DECISION' : 'ESTIMATE',
          from: ID.objection,
        },
      ],
      formula: bi(
        'The return the planner recommends for this reason (rule O-3), and what you can give without lowering your rate.',
        'Is wajah ke liye planner ka recommended return (rule O-3), aur jo aap rate ghataye bina de sakte hain.',
      ),
      result: recommendedCondition(u.objection),
      plain: bi(
        'Never give a price without getting something back.',
        'Kuch liye bina price kam na karein.',
      ),
      because: [ID.objection],
    }),
    'playbook.clientview': explanation({
      id: 'playbook.clientview',
      label: 'ESTIMATE',
      title: bi('The client’s view', 'Client ka nazariya'),
      inputs: [
        {
          name: bi('Their reason', 'Unki wajah'),
          value: u.objection ?? '—',
          label: 'ESTIMATE',
          from: ID.objection,
        },
      ],
      formula: bi(
        'A fixed note per reason; the summary is your top reply’s template, checked for numbers.',
        'Har wajah ke liye ek note; summary aapke top reply ka template hai, numbers check kiye hue.',
      ),
      result: u.objection ?? 'none',
      plain: bi(
        'A guess at how they see it, to help you frame your reply.',
        'Woh kaise dekhte hain, iska andaaza.',
      ),
      because: [ID.objection],
    }),
  };
  return {
    playbook: {
      situation: situationOf(u),
      position: {
        floor: L.floor,
        target: L.target,
        opening: L.opening,
        explanationId: 'playbook.position',
      },
      plan,
      tree,
      exchange,
      walkAway: {
        price: walkPrice,
        line: bi(
          `If they will not come up to ${floorText}, thank them and step away.`,
          `Agar woh ${floorText} tak nahi aate, shukriya bolkar alag ho jaayein.`,
        ),
        explanationId: 'playbook.walkaway',
      },
      explanations: mergeSets(
        c.understandingSet,
        explainPlan(plan, planInput, { ladder: c.ladderChoices }),
        treeSet,
        own,
      ),
    },
    clientView,
  };
};
