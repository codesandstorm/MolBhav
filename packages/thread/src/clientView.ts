/**
 * The client's view panel: what the objection probably means to them (ESTIMATE), what a
 * reasonable client might accept (ESTIMATE), how to frame my offer (RECOMMENDATION), and a
 * short summary I can send. Fixed rules and templates, no model. The concern, acceptable and
 * framing lines hold no number at all; the summary states only prices from the top option's
 * allowed set, never the floor, and passes checkDraft or falls back to a number-free line.
 * Nothing here claims that an offer will work (18 §8).
 */
import { bi, explanation, type Bilingual, type ExplanationSet } from '@molbhav/explain';
import { formatINR } from '@molbhav/engine';
import type { Objection } from '@molbhav/analyser/labels';
import {
  checkDraft,
  PLANNER_IDS,
  type AdvancePct,
  type AllowedNumbers,
  type ConditionId,
  type LadderUnit,
  type Plan,
  type PlanOption,
} from '@molbhav/planner';
import { UNDERSTANDING_ID } from './understand.ts';
import type { ClientView, Playbook, Understanding } from './types.ts';

export const CLIENT_VIEW_ID = 'client.view';

/** the advance share the playbook asks for unless the user picks another (the app's default) */
export const DEFAULT_ADVANCE_PCT: AdvancePct = 50n;

type Key = Objection | 'NONE';

const CONCERN: Record<Key, Bilingual> = {
  BUDGET: bi(
    'They may have a fixed budget that is lower than your price.',
    'Shayad unka budget fixed hai aur aapke price se kam hai.',
  ),
  SCOPE: bi(
    'They may feel the price is high for the work they can see.',
    'Shayad unhe lagta hai ki jitna kaam dikh raha hai, uske hisaab se price zyada hai.',
  ),
  TIMELINE: bi(
    'They may be worried about the delivery date.',
    'Shayad unhe delivery date ki chinta hai.',
  ),
  PAYMENT_TERMS: bi(
    'Paying a large amount up front may feel risky to them.',
    'Shayad pehle hi bada amount dena unhe risky lagta hai.',
  ),
  TRUST: bi(
    'They may not yet be sure that you will deliver.',
    'Shayad unhe abhi pakka bharosa nahi hai ki kaam time par milega.',
  ),
  COMPETITOR: bi(
    'They may have, or say they have, a cheaper option. You cannot see that quote.',
    'Shayad unke paas sasta option hai, ya woh aisa keh rahe hain. Woh quote aap dekh nahi sakte.',
  ),
  NONE: bi(
    'No clear objection: they may be checking whether the price can move.',
    'Koi saaf objection nahi: shayad woh dekh rahe hain ki price kam ho sakta hai ya nahi.',
  ),
};

const ACCEPTABLE: Record<Key, Bilingual> = {
  BUDGET: bi(
    'A smaller scope at a price from your ladder, or a smaller step in return for an advance.',
    'Aapke ladder se price wala chhota scope, ya advance ke badle thoda kam price.',
  ),
  SCOPE: bi(
    'A clear list of what your price includes, or a smaller scope priced from your ladder.',
    'Aapke price mein kya shaamil hai uski saaf list, ya ladder se price wala chhota scope.',
  ),
  TIMELINE: bi(
    'A delivery plan with dates you can keep, at your price.',
    'Aapke price par, aisi delivery plan jiski dates aap nibha sakein.',
  ),
  PAYMENT_TERMS: bi(
    'Payment in milestones, each paid as that part of the work is delivered.',
    'Milestones mein payment, har part deliver hone par.',
  ),
  TRUST: bi(
    'Milestone payments and samples of your past work.',
    'Milestone payments aur aapke pichhle kaam ke samples.',
  ),
  COMPETITOR: bi(
    'A clear account of what your price covers. Do not match a price you have not seen.',
    'Aapke price mein kya cover hai, uska saaf hisaab. Jo price dekha nahi, use match mat kijiye.',
  ),
  NONE: bi(
    'Your price, explained, or a smaller step only in return for something.',
    'Aapka price, samjhaakar, ya kuch milne ke badle hi thoda kam price.',
  ),
};

const FRAMING: Record<string, Bilingual> = {
  TRADE: bi(
    'Present the lower price as a trade: it comes with what you ask back, and your full price stays for the full terms.',
    'Kam price ko trade ki tarah rakhiye: woh tabhi hai jab badle mein kuch mile, warna poora price hi rahega.',
  ),
  HOLD: bi(
    'Restate your price calmly and say what it covers. Do not apologise for it.',
    'Apna price shaanti se dohraiye aur bataiye ki ismein kya cover hai. Iske liye sorry mat boliye.',
  ),
  ANSWER_HOLD: bi(
    'Answer their question first, then restate your price.',
    'Pehle unke sawaal ka jawab dijiye, phir apna price dohraiye.',
  ),
  STEP: bi(
    'Make the step clearly for the same scope, and say it is your considered price.',
    'Saaf boliye ki yeh step isi scope ke liye hai, aur soch samajh kar diya gaya price hai.',
  ),
  MEET: bi(
    'Agree, and confirm the scope and payment terms in the same message.',
    'Haan boliye, aur usi message mein scope aur payment terms confirm kijiye.',
  ),
  SCOPE: bi(
    'Offer less work for less money, never the same work for less.',
    'Kam paise mein kam kaam offer kijiye, kabhi wahi kaam kam paise mein nahi.',
  ),
  DECLINE: bi(
    'Say no to their number politely and leave the door open for a smaller scope.',
    'Unke number ko politely mana kijiye aur chhote scope ke liye raasta khula rakhiye.',
  ),
  CONFIRM: bi(
    'Put the agreed price, scope and payment terms in writing before you start.',
    'Kaam shuru karne se pehle tay price, scope aur payment terms likh kar confirm kijiye.',
  ),
  ASK: bi(
    'Ask what is fixed on their side before you name any new number.',
    'Koi naya number dene se pehle poochhiye ki unki taraf se kya fixed hai.',
  ),
};
const framingFor = (kind: string): Bilingual => FRAMING[kind] ?? FRAMING.ASK!;

const COND_EN: Record<ConditionId, string> = {
  ADVANCE: '{advance_pct}% of the payment in advance',
  MILESTONES: 'payment in milestones as the work is delivered',
  SCOPE_REDUCE: 'a smaller scope, agreed in writing',
  TIMELINE: 'a longer timeline',
  PORTFOLIO: 'permission to show this work in my portfolio',
  REFERRAL: 'an introduction to someone who needs similar work',
};
const COND_HI: Record<ConditionId, string> = {
  ADVANCE: '{advance_pct}% advance payment',
  MILESTONES: 'har milestone par payment',
  SCOPE_REDUCE: 'thoda kam scope, likh kar tay',
  TIMELINE: 'thoda lamba timeline',
  PORTFOLIO: 'portfolio mein kaam dikhane ki permission',
  REFERRAL: 'kisi aur client se introduction',
};

const NO_NUMBER = bi(
  'Before we settle the price, could you tell me what matters most to you: the budget, the timeline or the scope?',
  'Price final karne se pehle bataiye, aapke liye sabse zaroori kya hai: budget, timeline ya scope?',
);

const PER: Record<LadderUnit, string> = { fixed: '', hour: ' per hour', month: ' per month' };

/** the summary templates, by the top option's kind; slots are filled from its allowed prices */
const SUMMARY: Record<string, Bilingual> = {
  HOLD: bi(
    'My price for this work is {your_price}. I am happy to go through what it covers.',
    'Is kaam ke liye mera price {your_price} hai. Ismein kya shaamil hai, woh samjhaane mein khushi hogi.',
  ),
  ANSWER_HOLD: bi(
    'My price for this work is {your_price}. I am happy to go through what it covers.',
    'Is kaam ke liye mera price {your_price} hai. Ismein kya shaamil hai, woh samjhaane mein khushi hogi.',
  ),
  TRADE: bi(
    'My price for this work is {your_price}. I can do {counter_price} if we agree on {condition}.',
    'Is kaam ke liye mera price {your_price} hai. Agar {condition} tay ho jaye, to {counter_price} ho sakta hai.',
  ),
  STEP: bi(
    'For this scope, I can offer {counter_price}.',
    'Is scope ke liye {counter_price} kar sakte hain.',
  ),
  MEET: bi(
    '{client_price} works for me for this scope.',
    'Is scope ke liye {client_price} theek hai.',
  ),
  CONFIRM: bi(
    'To confirm: {agreed_price} for the agreed scope.',
    'Confirm kar dete hain: tay scope ke liye {agreed_price}.',
  ),
  DECLINE: bi(
    'Thank you for the offer. I am not able to do this work at {client_price}, but I am glad to talk about a smaller scope.',
    'Offer ke liye thanks. {client_price} mein yeh kaam possible nahi hoga, lekin chhote scope par baat kar sakte hain.',
  ),
  SCOPE: bi(
    'The full scope is {your_price}. I can also suggest a smaller version that fits your budget.',
    'Poora scope {your_price} ka hai. Budget ke hisaab se chhota version bhi suggest kar sakte hain.',
  ),
};

/** the numbers the summary of an option may state: its prices and, for an advance, the share */
export const summaryAllowed = (o: PlanOption, advancePct: bigint): AllowedNumbers => ({
  prices: o.allowed.map((a) => ({ rupees: a.rupees, unit: a.unit })),
  percents: o.kind === 'TRADE' && o.condition === 'ADVANCE' ? [advancePct] : [],
});

const fill = (
  tpl: string,
  o: PlanOption,
  cond: Record<ConditionId, string>,
  advancePct: bigint,
): string | null => {
  let text = tpl;
  if (text.includes('{condition}')) {
    if (o.condition === null) return null;
    text = text.replace('{condition}', cond[o.condition]);
  }
  let missing = false;
  text = text.replace(/\{([a-z_]+)\}/g, (_, slot: string) => {
    if (slot === 'advance_pct') return advancePct.toString();
    const p = o.allowed.find((a) => a.slot === slot);
    if (p === undefined) {
      missing = true;
      return '';
    }
    return formatINR(p.rupees) + PER[p.unit];
  });
  return missing ? null : text;
};

/**
 * A summary I can send, from the top option. Falls back to a number-free question when the
 * option states no price, when any stated price is the floor, or when a filled line fails
 * checkDraft (fail closed).
 */
export const clientSafeSummary = (plan: Plan, floor: bigint, advancePct: bigint): Bilingual => {
  const o = plan.options[0];
  if (o === undefined) return NO_NUMBER;
  const tpl = SUMMARY[o.kind];
  if (tpl === undefined) return NO_NUMBER;
  if (o.allowed.some((a) => a.rupees === floor)) return NO_NUMBER;
  const en = fill(tpl.en, o, COND_EN, advancePct);
  const hi = fill(tpl.hi, o, COND_HI, advancePct);
  if (en === null || hi === null) return NO_NUMBER;
  const allowed = summaryAllowed(o, advancePct);
  if (!checkDraft(en, allowed).ok || !checkDraft(hi, allowed).ok) return NO_NUMBER;
  return { en, hi };
};

const keyOf = (o: Objection | null): Key => o ?? 'NONE';

/** the view, from the understanding and a built plan (shared by clientView and buildPlaybook) */
export const viewOf = (
  u: Understanding,
  plan: Plan,
  floor: bigint,
  advancePct: bigint,
): ClientView => ({
  objection: u.objection,
  concern: CONCERN[keyOf(u.objection)],
  acceptable: ACCEPTABLE[keyOf(u.objection)],
  framing: framingFor(plan.options[0]?.kind ?? 'ASK'),
  clientSafeSummary: clientSafeSummary(plan, floor, advancePct),
  explanationId: CLIENT_VIEW_ID,
});

/** the `client.view` explanation */
export const explainClientView = (
  u: Understanding,
  plan: Plan,
  view: ClientView,
): ExplanationSet => {
  const top = plan.options[0];
  const replyId = top ? PLANNER_IDS.option(top.kind) : null;
  const e = explanation({
    id: CLIENT_VIEW_ID,
    label: 'ESTIMATE',
    title: bi('How it may look from their side', 'Unki taraf se yeh kaisa dikh sakta hai'),
    inputs: [
      {
        name: bi('Their objection', 'Unka objection'),
        value: u.objection ?? 'none',
        label: u.label,
        from: UNDERSTANDING_ID,
      },
      ...(top && replyId
        ? [
            {
              name: bi('Your top reply', 'Aapka top reply'),
              value: top.kind,
              label: 'RECOMMENDATION' as const,
              from: replyId,
            },
          ]
        : []),
    ],
    formula: bi(
      'A fixed table per objection gives the likely concern and what a reasonable client might accept; the framing follows your top reply. The summary states only that reply’s own prices, never your floor, and passes the number check.',
      'Har objection ke liye ek fixed table se likely concern aur reasonable client kya maan sakta hai, woh aata hai; framing aapke top reply se. Summary mein sirf usi reply ke prices hain, floor kabhi nahi, aur woh number check pass karti hai.',
    ),
    result: `${view.objection ?? 'none'} → ${top?.kind ?? 'ASK'}`,
    plain: bi(
      'A guess at their side of the deal, from fixed rules. It does not say what they will do.',
      'Fixed rules se unki taraf ka ek andaaza. Yeh nahi batata ki woh kya karenge.',
    ),
    because: [UNDERSTANDING_ID, ...(replyId ? [replyId] : [])],
    changers: [
      bi('A different objection', 'Koi aur objection'),
      bi('Choosing another reply', 'Doosra reply chunna'),
    ],
  });
  return { [CLIENT_VIEW_ID]: e };
};

/** the client's view for an understanding and a built playbook */
export const clientView = (understanding: Understanding, playbook: Playbook): ClientView =>
  viewOf(understanding, playbook.plan, playbook.position.floor, DEFAULT_ADVANCE_PCT);
