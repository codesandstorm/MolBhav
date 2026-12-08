/**
 * The structured brief: the only body POST /v1/draft accepts (docs/product/19_sprint_contract.md
 * §4). It is the planner's DraftRequest on the wire: enumerated fields, plus the confirmed numbers
 * as decimal digit strings (JSON has no bigint). There is no free-text field, so the client's
 * message cannot be sent: any unknown key, any string outside an enum, and any number that is
 * not a plain positive integer rejects the whole brief.
 */
import { NUMBER_SLOTS, isDraftRequest, type DraftRequest, type NumberSlot } from '@molbhav/planner';

/** The JSON form of a DraftRequest: the same keys, numbers as digit strings. */
export type WireBrief = Omit<DraftRequest, 'numbers'> & {
  numbers: Partial<Record<NumberSlot, string>>;
};

/** the largest body /v1/draft reads; a full brief is about 250 bytes */
export const MAX_BODY_BYTES = 1024;

/** a positive whole number, no sign, no leading zero, at most 12 digits (below ₹1 lakh crore) */
const DIGITS = /^[1-9][0-9]{0,11}$/;

const isPlainObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

/**
 * Parse a decoded JSON value into a DraftRequest, or null. The final gate is the planner's own
 * isDraftRequest (exact keys, enum values, positive bigints), so the Worker and the device
 * accept exactly the same requests.
 */
export const parseBrief = (x: unknown): DraftRequest | null => {
  if (!isPlainObject(x)) return null;
  const n = x.numbers;
  if (!isPlainObject(n)) return null;
  const numbers: Partial<Record<NumberSlot, bigint>> = {};
  for (const [k, v] of Object.entries(n)) {
    if (!(NUMBER_SLOTS as readonly string[]).includes(k)) return null;
    if (typeof v !== 'string' || !DIGITS.test(v)) return null;
    numbers[k as NumberSlot] = BigInt(v);
  }
  const candidate: unknown = { ...x, numbers };
  return isDraftRequest(candidate) ? candidate : null;
};

/** The wire form of a DraftRequest, for the client helper and tests. */
export const toWire = (r: DraftRequest): WireBrief => {
  const numbers: Partial<Record<NumberSlot, string>> = {};
  for (const k of NUMBER_SLOTS) {
    const v = r.numbers[k];
    if (v !== undefined) numbers[k] = v.toString();
  }
  return { ...r, numbers };
};
