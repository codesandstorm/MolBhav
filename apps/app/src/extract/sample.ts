/**
 * "Try a sample conversation": a built-in, invented WhatsApp-style chat, read by the same
 * text path as a paste. No upload, no OCR and no network: the demo works offline.
 * Every name, message and amount here is made up for the demo.
 */
import { extract, type ExtractResult } from './extract.ts';

export const SAMPLE_CHAT = [
  '03/12/2026, 10:02 - Client: Hi! Saw your portfolio, really liked the cafe branding work.',
  '03/12/2026, 10:03 - Client: We are opening a small bakery next month. Need a logo and a basic brand kit.',
  '03/12/2026, 10:15 - Me: Thank you! Happy to help. What do you need in the brand kit, and by when?',
  '03/12/2026, 10:21 - Client: Logo, colours, menu card and Instagram templates. Launch is in 3 weeks.',
  '03/12/2026, 10:40 - Me: Got it. Let me work out the scope and send you a proper quote.',
  '03/12/2026, 11:05 - Client: Bhai budget thoda tight hai. Can you do the whole thing for ₹30,000? Another designer quoted less.',
].join('\n');

/** True when the app was opened with the sample deep link (…/#sample or ?sample). */
export const wantsSample = (loc: Pick<Location, 'hash' | 'search'> = location): boolean =>
  loc.hash === '#sample' || new URLSearchParams(loc.search).has('sample');

export const readSample = (): Promise<ExtractResult> =>
  extract({ files: [], paste: SAMPLE_CHAT, identity: {}, hindi: false });
