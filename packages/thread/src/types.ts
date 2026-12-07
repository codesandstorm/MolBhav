/**
 * @molbhav/thread: the conversation model shared by extraction (S1–S3), the playbook (S4–S5)
 * and the UI. Types only in this file; behaviour lives next to it and is tested.
 *
 * Privacy: a Thread holds client text. It lives in memory on the device and is never stored
 * or sent, except the user-approved text of the opt-in "Improve wording with AI" call.
 */
import type { Bilingual, EpistemicLabel, ExplanationSet } from '@molbhav/explain';
import type { Move, Objection, Unit as AmountUnit } from '@molbhav/analyser/labels';
import type {
  AdvancePct,
  AllowedNumbers,
  ConditionId,
  OptionKind,
  Plan,
  PlanLadder,
} from '@molbhav/planner';
import type { FloorSafe, SafePrice } from './guards.ts';

// ---------------------------------------------------------------- S1–S3: input and review

/** who wrote a message; 'me' is the freelancer (our user) */
export type Sender = 'client' | 'me';

export type InputSource = 'screenshot' | 'email' | 'text_file' | 'paste';

/** how the sender was decided */
export interface SenderGuess {
  sender: Sender;
  /** 0–1; below SENDER_SURE the bubble asks the user to check */
  confidence: number;
  /** a reason id, e.g. 'bubble_right', 'email_from_me', 'quote_header', 'user_toggle' */
  reason: string;
}

export const SENDER_SURE = 0.7;
/** OCR word confidence (0–100, tesseract scale) below which a span is flagged */
export const OCR_LOW = 70;

/** an amount found in a message, before and after the user confirms it */
export interface DetectedAmount {
  /** character span in `ThreadMessage.text` */
  start: number;
  end: number;
  /** whole rupees as a decimal string (JSON-safe); null when unreadable */
  rupees: string | null;
  rupeesHigh: string | null;
  unit: AmountUnit | null;
  currency: 'INR' | 'OTHER' | null;
  /** 0–1: parser certainty × OCR certainty of the digits (1 for typed or pasted text) */
  confidence: number;
  /** the OCR engine was unsure about at least one character of this span */
  ocrLow: boolean;
  /** the user confirmed or corrected it on the review screen: label USER DECISION */
  confirmed: boolean;
}

export interface ThreadMessage {
  id: string;
  sender: Sender;
  senderGuess: SenderGuess;
  text: string;
  /** ISO 8601 when known (email Date header, a time read from a screenshot); else null */
  at: string | null;
  source: InputSource;
  /** mean OCR confidence 0–100 for screenshots, null otherwise */
  ocrConfidence: number | null;
  /** spans of the text with low OCR confidence, for highlighting */
  lowSpans: { start: number; end: number }[];
  amounts: DetectedAmount[];
}

export interface Thread {
  messages: ThreadMessage[];
}

/** the review gate: analysis may continue only when this is true (S3) */
export const amountsConfirmed = (t: Thread): boolean =>
  t.messages.every((m) => m.amounts.every((a) => a.confirmed || a.rupees === null));

// ---------------------------------------------------------------- S4: thread state

export interface Offer {
  messageId: string;
  by: Sender;
  rupees: bigint;
  unit: AmountUnit | null;
}

/**
 * none: no prices yet · opening: only one side has a price · converging: the gap shrank in
 * the last round · stuck: the gap did not change over the last two rounds · diverging: the
 * gap grew · agreed: the last client offer meets or beats my last price
 */
export type Trend = 'none' | 'opening' | 'converging' | 'stuck' | 'diverging' | 'agreed';

export interface ThreadState {
  offers: Offer[];
  lastClientOffer: Offer | null;
  lastMyOffer: Offer | null;
  /** my last price − their last price, when both exist */
  gap: bigint | null;
  /** who changed their price last */
  lastMover: Sender | null;
  /** number of client→me exchanges that contained a price */
  rounds: number;
  trend: Trend;
  latestClientMessageId: string | null;
  explanationId: string;
}

/** the analysis of the latest client message, as S4 shows it */
export interface Understanding {
  messageId: string;
  move: Move | null;
  objection: Objection | null;
  amount: bigint | null;
  confidence: number;
  label: EpistemicLabel;
  explanationId: string;
}

// ---------------------------------------------------------------- S5: playbook

export const CLIENT_RESPONSES = [
  'accepts',
  'pushes_back',
  'counters_lower',
  'goes_silent',
] as const;
export type ClientResponse = (typeof CLIENT_RESPONSES)[number];

/** one prepared reply in the next-step tree */
export interface PreparedReply {
  kind: OptionKind;
  /** the price this reply states: proven ≥ floor and in `allowed`; null for replies without one */
  price: SafePrice | null;
  condition: ConditionId | null;
  /** the lowest price I accept at this point: proven ≥ floor (shown to me, never to the client) */
  limit: FloorSafe;
  /** every number a draft of this reply may contain (checkDraft's allowed set) */
  allowed: AllowedNumbers;
  explanationId: string;
}

/** "if the client then does X, I reply Y": two levels deep, deterministic */
export interface TreeNode {
  response: ClientResponse;
  reply: PreparedReply;
  next: TreeNode[];
}

export type GiveGet =
  | { kind: 'scope'; detail: Bilingual }
  | { kind: 'timeline'; detail: Bilingual }
  | { kind: 'advance_pct'; pct: AdvancePct }
  | { kind: 'payment_terms'; detail: Bilingual };

export interface Exchange {
  /** what I can offer */
  offer: GiveGet[];
  /** what I ask for in return */
  ask: GiveGet[];
  explanationId: string;
}

export interface Playbook {
  situation: Bilingual;
  position: { floor: bigint; target: bigint; opening: bigint; explanationId: string };
  /** 2–4 ranked next replies: the planner's options */
  plan: Plan;
  tree: TreeNode[];
  exchange: Exchange;
  /** for me only, never client-facing: the point at which I stop */
  walkAway: { price: FloorSafe; line: Bilingual; explanationId: string };
  explanations: ExplanationSet;
}

// ---------------------------------------------------------------- client's view panel

export interface ClientView {
  objection: Objection | null;
  /** the likely concern behind the objection: ESTIMATE */
  concern: Bilingual;
  /** what a reasonable client might accept: ESTIMATE, never a number below my floor */
  acceptable: Bilingual;
  /** my offer framed for the client: RECOMMENDATION */
  framing: Bilingual;
  /** a summary I can send; never contains the floor; passes checkDraft */
  clientSafeSummary: Bilingual;
  explanationId: string;
}

export interface PlaybookInput {
  ladder: PlanLadder;
  thread: Thread;
  state: ThreadState;
  understanding: Understanding;
}
